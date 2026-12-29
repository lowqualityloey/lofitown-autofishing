'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'panel.js'), 'utf8');
const T = require('../src/timing.js');
const TTL = 24 * 60 * 60 * 1000;
const CAP = Number((src.match(/var TROPHY_CAP = (\d+);/) || [])[1]);
assert.ok(Number.isFinite(CAP) && CAP > 0, 'panel.js declares TROPHY_CAP');

function retentionHelpers() {
  const start = src.indexOf('/** Kept cards live in their own store');
  // Locate the comment regardless of the checkout's line endings (core.autocrlf gives CRLF).
  const end = src.lastIndexOf('/**', src.indexOf('Run one IndexedDB readwrite operation'));
  assert.ok(start > 0 && end > start, 'retention helpers have stable sentinels');
  const sandbox = {
    TROPHY_TTL_MS: TTL,
    TROPHY_CAP: CAP,
    TROPHY_GROUP_CAP: 3,
    TROPHY_SMALL_CAPTURE_W: 320,
    isProtectedTrophyRow: (row) => row && (row.rarity === 'Legendary' || row.rarity === 'Secret' ||
      row.rarity === 'Halloween' || row.rarity === 'Christmas' || !!row.shiny || !!row.golden),
  };
  vm.runInNewContext(src.slice(start, end) + '\nthis.api = { trophyEvictionRank, trophyEvictionOrder, trophyGroupKey, trophyCaptureWidth, isSmallOldTrophy, trophyPrunePlan, trophyRetention, trophySpan, trophyRetentionText };', sandbox);
  return sandbox.api;
}

function row(id, at, extra) {
  return Object.assign({ id, at, species: id, rarity: 'Epic', blob: {} }, extra || {});
}

test('retention reports headroom, nearest expiry and missing screenshots', () => {
  const { trophyRetention, trophyRetentionText } = retentionHelpers();
  const now = 1_800_000_000_000;
  const rows = [
    row('oldest', now - 23 * 3600_000, { species: 'Sardine' }),
    row('new', now - 60_000, { species: 'Tuna', blob: null }),
  ];
  const info = trophyRetention(rows, now);
  assert.equal(info.total, 2);
  assert.equal(info.cap, CAP);
  assert.equal(info.slots, CAP - 2);
  assert.equal(info.missing, 1);
  assert.equal(info.nextExpiryAt, now + 3600_000);
  assert.equal(info.evictAt, null, 'there is no eviction while the store has headroom');
  const text = trophyRetentionText(info, now);
  assert.match(text, new RegExp('^2/' + CAP + ' saved'));
  assert.match(text, new RegExp('\\b' + (CAP - 2) + ' slots left'));
  assert.match(text, /oldest expires in 1h/);
  assert.match(text, /1 missing/);
});

test('a clipped capture is a fallback, not a missing screenshot', () => {
  const { trophyRetention, trophyRetentionText } = retentionHelpers();
  const now = 1_800_000_000_000;
  const info = trophyRetention([
    row('clipped', now - 60_000, { blob: null, captureClipped: true, captureMeta: { clipped: true } }),
  ], now);
  assert.equal(info.total, 1);
  assert.equal(info.missing, 0, 'the deliberate species-art fallback is not an alarm');
  assert.doesNotMatch(trophyRetentionText(info, now), /missing/);
});

test('retention names the next eviction at the hard cap and prefers ordinary cards', () => {
  const { trophyRetention } = retentionHelpers();
  const now = 1_800_000_000_000;
  const rows = [row('legendary', now - 60_000, { rarity: 'Legendary' })];
  for (let i = 0; i < CAP - 1; i++) rows.push(row('card' + i, now - 1000 - i * 1000, { rarity: 'Epic' }));
  const info = trophyRetention(rows, now);
  assert.equal(info.total, CAP);
  assert.equal(info.slots, 0);
  assert.equal(info.evictAt.id, 'card' + (CAP - 2), 'the oldest ordinary card evicts before the newest Legendary');
  assert.match(trophyRetentionTextFor(info, now), new RegExp('next capture evicts card' + (CAP - 2)));
});

function trophyRetentionTextFor(info, now) {
  return retentionHelpers().trophyRetentionText(info, now);
}

test('retention predicts a duplicate trim instead of naming a card that survives it', () => {
  const { trophyRetention, trophyRetentionText } = retentionHelpers();
  const now = 1_800_000_000_000;
  const rows = [
    row('old-epic', now - 20 * 3600_000, { rarity: 'Epic', species: 'Sardine' }),
    row('legendary', now - 600_000, { rarity: 'Legendary', species: 'Nessie' }),
  ];
  for (let i = 0; i < CAP - 2; i++) {
    rows.push(row('chr' + i, now - (CAP - 2 - i) * 60_000, { rarity: 'Christmas', species: 'Fish-Deer' }));
  }
  assert.equal(rows.length, CAP);
  const info = trophyRetention(rows, now);
  assert.equal(info.evictAt.id, 'chr0', 'the oldest copy in the group the trim thins is named');
  assert.equal(info.evictAt.species, 'Fish-Deer');
  assert.doesNotMatch(trophyRetentionText(info, now), /Sardine|Nessie/, 'a card the plan keeps is never named');
});

test('expiry pruning only deletes cards in the target profile', () => {
  const { trophyPrunePlan } = retentionHelpers();
  const now = 1_800_000_000_000;
  const rows = [
    row('main-expired', now - 25 * 3600_000, { profile: 'default' }),
    row('main-fresh', now - 60_000, { profile: 'default' }),
    row('alt-expired', now - 25 * 3600_000, { profile: 'alt' }),
    row('alt-undated', undefined, { profile: 'alt' }),
    row('alt-fresh', now - 60_000, { profile: 'alt' }),
  ];

  const mainPlan = trophyPrunePlan(rows, 'default', now);
  assert.deepEqual(Array.from(mainPlan.remove), ['main-expired'],
    'a default-profile prune leaves expired and undated alt records alone');
  assert.deepEqual(Array.from(mainPlan.kept).map((r) => r.id), ['main-fresh'],
    'the pruner returns only the active profile');

  const altPlan = trophyPrunePlan(rows, 'alt', now);
  assert.deepEqual(Array.from(altPlan.remove), ['alt-expired', 'alt-undated'],
    'pruning alt deletes only alt expired and undated records');
  assert.deepEqual(Array.from(altPlan.kept).map((r) => r.id), ['alt-fresh'],
    'the default-profile records stay untouched');
});

test('the 24h store retention tracks expiry and eviction without kept cards', () => {
  const { trophyRetention, trophyEvictionOrder } = retentionHelpers();
  const now = 1_800_000_000_000;
  const rows = [
    row('legendary', now - 23 * 3600_000, { rarity: 'Secret' }),
    row('ordinary', now - 100, { rarity: 'Epic' }),
  ];
  const info = trophyRetention(rows, now);
  assert.equal(info.total, 2);
  assert.equal(info.nextExpiryAt, now - 23 * 3600_000 + TTL, 'every rolling card has a 24h catch-time deadline');
  assert.equal(trophyEvictionOrder(rows[0], rows[1]) > 0, true, 'a protected card sorts behind an ordinary card');

  const full = rows.slice();
  for (let i = 0; i < CAP - 2; i++) full.push(row('fill' + i, now - 1000 - i * 1000));
  assert.equal(trophyRetention(full, now).evictAt.id, 'fill' + (CAP - 3), 'the oldest ordinary card is the next victim');
});

test('a new Epic survives a store already full of protected event duplicates', () => {
  // Live 3.9.79: 36 Christmas copies plus four kept cards filled the whole store. The newcomer is
  // an ordinary Epic, so the old ordering sorted it first and deleted it in the same write.
  const { trophyPrunePlan } = retentionHelpers();
  const now = 1_800_000_000_000;
  const rows = [];
  for (let i = 0; i < CAP - 4; i++) {
    rows.push(row('chr' + i, now - (CAP - i) * 60_000, { rarity: 'Christmas', species: 'Fish-Deer' }));
  }
  rows.push(row('protected-secret', now - 4 * 3600_000, { rarity: 'Secret' }));
  rows.push(row('protected-common', now - 3 * 3600_000, { rarity: 'Common', shiny: true }));
  rows.push(row('protected-rare', now - 2 * 3600_000, { rarity: 'Rare', shiny: true }));
  rows.push(row('protected-uncommon', now - 3600_000, { rarity: 'Uncommon', shiny: true }));
  assert.equal(rows.length, CAP);

  const incoming = row('incoming', now - 1000, { species: 'Whale Shark', rarity: 'Epic' });
  const plan = trophyPrunePlan(rows.concat(incoming), 'default', now, 'incoming');
  assert.ok(plan.kept.some((r) => r.id === 'incoming'), 'the Epic that just triggered the write is kept');
  assert.ok(!plan.remove.includes('incoming'), 'a capture never evicts itself');
  assert.equal(plan.kept.length, 8, 'duplicates thin to three and the four protected cards stay');
  // Array.from keeps the comparison in the host realm: a vm array has a different prototype.
  const chr = Array.from(plan.kept).filter((r) => r.rarity === 'Christmas');
  assert.equal(chr.length, 3, 'one event species keeps three copies, not the whole store');
  assert.deepEqual(chr.map((r) => r.id).sort(), ['chr' + (CAP - 7), 'chr' + (CAP - 6), 'chr' + (CAP - 5)], 'the newest copies survive');
  assert.equal(plan.remove.length, CAP - 7, 'the older duplicate copies are removed');
});

test('duplicates are only thinned when the store is actually over the cap', () => {
  const { trophyPrunePlan } = retentionHelpers();
  const now = 1_800_000_000_000;
  const rows = [];
  for (let i = 0; i < CAP; i++) {
    rows.push(row('chr' + i, now - (CAP - i) * 60_000, { rarity: 'Christmas', species: 'Pinecone Fish' }));
  }
  const plan = trophyPrunePlan(rows, 'default', now);
  assert.deepEqual(Array.from(plan.remove), [], 'opening the viewer deletes nothing at exactly the cap');
  assert.equal(plan.kept.length, CAP);
});

test('at the cap the oldest ordinary card goes, never the card being saved', () => {
  const { trophyPrunePlan } = retentionHelpers();
  const now = 1_800_000_000_000;
  const rows = [];
  for (let i = 0; i < CAP - 1; i++) {
    rows.push(row('epic' + i, now - (CAP - 1 - i) * 60_000, { rarity: 'Epic', species: 'Fish' + i }));
  }
  rows.push(row('legendary', now - 60_000, { rarity: 'Legendary', species: 'Nessie' }));
  const incoming = row('fresh-epic', now, { rarity: 'Epic', species: 'Betta' });
  const plan = trophyPrunePlan(rows.concat(incoming), 'default', now, 'fresh-epic');
  assert.equal(plan.remove.length, 1);
  assert.deepEqual(Array.from(plan.remove), ['epic0'], 'the oldest ordinary card makes room');
  assert.ok(plan.kept.some((r) => r.id === 'fresh-epic' && r.rarity === 'Epic'));
});

test('duplicate thinning removes the oldest copy when the store is over the cap', () => {
  const { trophyPrunePlan } = retentionHelpers();
  const now = 1_800_000_000_000;
  const rows = [];
  for (let i = 0; i < CAP - 4; i++) {
    rows.push(row('epic' + i, now - (CAP - 4 - i) * 60_000, { rarity: 'Epic', species: 'Fish' + i }));
  }
  rows.push(row('dup-1', now - 4 * 3600_000, { rarity: 'Christmas', species: 'Fish-Deer' }));
  rows.push(row('dup-2', now - 3 * 3600_000, { rarity: 'Christmas', species: 'Fish-Deer' }));
  rows.push(row('dup-3', now - 2 * 3600_000, { rarity: 'Christmas', species: 'Fish-Deer' }));
  rows.push(row('dup-4', now - 3600_000, { rarity: 'Christmas', species: 'Fish-Deer' }));
  const incoming = row('incoming', now, { rarity: 'Epic', species: 'Betta' });
  assert.equal(rows.length + 1, CAP + 1, 'the store is one over the cap');

  const plan = trophyPrunePlan(rows.concat(incoming), 'default', now, 'incoming');
  assert.deepEqual(Array.from(plan.remove), ['dup-1'], 'the oldest copy goes so the group thins');
  assert.equal(plan.kept.length, CAP, 'the hard cap still lands the store on ' + CAP);
  assert.equal(Array.from(plan.kept).filter((r) => r.species === 'Fish-Deer').length, 3,
    'the group thins to its cap');
});

test('old small captures are flagged by PNG width, never 480 px capped cards', () => {
  const { isSmallOldTrophy, trophyCaptureWidth } = retentionHelpers();
  const oldSmall = row('old', 1, { captureMeta: { output: { w: 203, h: 254 } } });
  const oldEncoded = row('old2', 1, { captureMeta: { encoded: { w: 208, h: 320 } } });
  const settled = row('settled', 1, { captureMeta: { encoded: { w: 357, h: 446 } } });
  const capped = row('capped', 1, { captureMeta: { encoded: { w: 480, h: 600 } } });
  assert.equal(trophyCaptureWidth(oldSmall), 203, 'output width is the fallback width');
  assert.equal(trophyCaptureWidth(oldEncoded), 208, 'encoded width wins when present');
  assert.equal(isSmallOldTrophy(oldSmall), true, '203 px old PNG is small');
  assert.equal(isSmallOldTrophy(oldEncoded), true, '208 px old PNG is small');
  assert.equal(isSmallOldTrophy(settled), false, 'settled 357 px PNG is not small');
  assert.equal(isSmallOldTrophy(capped), false, '480 px capped card is not small');
  assert.equal(isSmallOldTrophy(row('no-meta', 1)), false, 'no recorded width is not flagged');
  assert.equal(isSmallOldTrophy(row('clipped', 1, { blob: null, captureClipped: true, captureMeta: { output: { w: 200 } } })), false);
});

test('a fresh complete capture replaces an old small unkept copy below the cap', () => {
  const { trophyPrunePlan } = retentionHelpers();
  const now = 1_800_000_000_000;
  const oldSmall = row('secret-old', now - 3600_000, {
    species: 'Black Seadevil', rarity: 'Secret', blob: {},
    captureMeta: { output: { w: 203, h: 254 } },
  });
  const otherFish = row('tuna', now - 3600_000, { species: 'Tuna', rarity: 'Common' });
  const incoming = row('secret-new', now, {
    species: 'Black Seadevil', rarity: 'Secret', blob: {},
    captureMeta: { encoded: { w: 480, h: 600 } },
  });
  const plan = trophyPrunePlan([oldSmall, otherFish, incoming], 'default', now, 'secret-new');
  assert.deepEqual(Array.from(plan.remove), ['secret-old'], 'only the old small same-group copy is replaced, below the cap');
  assert.deepEqual(Array.from(plan.kept).map((r) => r.id).sort(), ['secret-new', 'tuna']);
});

test('old small replacement never removes other-group, other-profile, or fallback cards', () => {
  const { trophyPrunePlan } = retentionHelpers();
  const now = 1_800_000_000_000;
  const meta = { output: { w: 208, h: 260 } };
  const shinyOld = row('shiny-old', now - 3600_000, { species: 'Black Seadevil', rarity: 'Secret', shiny: true, captureMeta: meta });
  const goldenOld = row('golden-old', now - 3600_000, { species: 'Black Seadevil', rarity: 'Secret', golden: true, captureMeta: meta });
  const otherRarity = row('epic-old', now - 3600_000, { species: 'Black Seadevil', rarity: 'Epic', captureMeta: meta });
  const altProfile = row('alt-old', now - 3600_000, { species: 'Black Seadevil', rarity: 'Secret', profile: 'alt', captureMeta: meta });
  const ordinaryOld = row('plain-old', now - 3600_000, { species: 'Black Seadevil', rarity: 'Secret', captureMeta: meta });
  const incoming = row('new', now, { species: 'Black Seadevil', rarity: 'Secret', blob: {}, captureMeta: { encoded: { w: 357, h: 446 } } });
  const rows = [shinyOld, goldenOld, otherRarity, altProfile, ordinaryOld, incoming];

  const plan = trophyPrunePlan(rows, 'default', now, 'new');
  assert.deepEqual(Array.from(plan.remove), ['plain-old'], 'only the matching small copy is replaced');
  assert.ok(plan.kept.some((r) => r.id === 'shiny-old'), 'variant must match');
  assert.ok(plan.kept.some((r) => r.id === 'golden-old'), 'golden variant must match');
  assert.ok(plan.kept.some((r) => r.id === 'epic-old'), 'rarity must match');
  assert.ok(!Array.from(plan.remove).includes('alt-old'), 'other profile is untouched');
  assert.ok(!plan.kept.some((r) => r.id === 'alt-old'), 'other profile records are out of this profile plan');

  const fallback = row('fallback', now, { species: 'Black Seadevil', rarity: 'Secret', blob: {}, captureFallback: 'inner-not-settled', captureMeta: { encoded: { w: 357, h: 446 } } });
  const clipped = row('clipped-new', now, { species: 'Black Seadevil', rarity: 'Secret', blob: {}, captureClipped: true });
  const noBlob = row('no-blob', now, { species: 'Black Seadevil', rarity: 'Secret', blob: null });
  const stillOld = row('old-still', now - 3600_000, { species: 'Black Seadevil', rarity: 'Secret', captureMeta: meta });
  for (const bad of [fallback, clipped, noBlob]) {
    const p = trophyPrunePlan([stillOld, bad], 'default', now, bad.id);
    assert.deepEqual(Array.from(p.remove), [], bad.id + ' must not replace the old small copy');
  }
  const smallNew = row('small-new', now, { species: 'Black Seadevil', rarity: 'Secret', blob: {}, captureMeta: { encoded: { w: 258, h: 322 } } });
  const pSmall = trophyPrunePlan([stillOld, smallNew], 'default', now, 'small-new');
  assert.deepEqual(Array.from(pSmall.remove), [], 'a small newcomer does not replace another small card');
});

test('old small replacement still obeys the card cap and the save limit', () => {
  const { trophyPrunePlan } = retentionHelpers();
  const now = 1_800_000_000_000;
  const rows = [];
  for (let i = 0; i < CAP; i++) {
    rows.push(row('fill' + i, now - (CAP - i) * 60_000, { species: 'Fish' + i, rarity: 'Epic' }));
  }
  rows[0] = row('old-small', now - 3600_000, { species: 'Black Seadevil', rarity: 'Secret', captureMeta: { output: { w: 203 } } });
  const incoming = row('new-secret', now, { species: 'Black Seadevil', rarity: 'Secret', blob: {}, captureMeta: { encoded: { w: 480, h: 600 } } });
  const plan = trophyPrunePlan(rows.concat(incoming), 'default', now, 'new-secret');
  assert.equal(plan.kept.length, CAP, 'the hard cap still lands on ' + CAP);
  assert.ok(!Array.from(plan.remove).includes('new-secret'), 'the new capture survives');
  assert.ok(!plan.kept.some((r) => r.id === 'old-small'), 'the old small copy is replaced');
});

test('a capture that joins a full group evicts an older copy, not itself', () => {
  const { trophyPrunePlan } = retentionHelpers();
  const now = 1_800_000_000_000;
  const rows = [];
  for (let i = 0; i < CAP - 3; i++) {
    rows.push(row('epic' + i, now - (CAP - 3 - i) * 60_000, { rarity: 'Epic', species: 'Fish' + i }));
  }
  rows.push(row('dup-oldest', now - 4 * 3600_000, { rarity: 'Christmas', species: 'Fish-Deer' }));
  rows.push(row('dup-mid', now - 3 * 3600_000, { rarity: 'Christmas', species: 'Fish-Deer' }));
  rows.push(row('dup-new', now - 2 * 3600_000, { rarity: 'Christmas', species: 'Fish-Deer' }));
  const incoming = row('incoming', now, { rarity: 'Christmas', species: 'Fish-Deer' });

  const plan = trophyPrunePlan(rows.concat(incoming), 'default', now, 'incoming');
  assert.deepEqual(Array.from(plan.remove), ['dup-oldest'], 'the oldest existing copy goes');
  assert.ok(plan.kept.some((r) => r.id === 'incoming'), 'the newcomer is never its own victim');
  assert.equal(plan.kept.length, CAP, 'the store lands on the cap');
  assert.equal(Array.from(plan.kept).filter((r) => r.species === 'Fish-Deer').length, 3,
    'the newcomer shares the group cap with the older copies');
});

test('a capture that joins a full group thins the oldest existing copy only', () => {
  const { trophyPrunePlan } = retentionHelpers();
  const now = 1_800_000_000_000;
  const rows = [];
  for (let i = 0; i < CAP - 3; i++) {
    rows.push(row('epic' + i, now - (CAP - 3 - i) * 60_000, { rarity: 'Epic', species: 'Fish' + i }));
  }
  rows.push(row('dup-oldest', now - 4 * 3600_000, { rarity: 'Christmas', species: 'Fish-Deer' }));
  rows.push(row('dup-mid', now - 3 * 3600_000, { rarity: 'Christmas', species: 'Fish-Deer' }));
  rows.push(row('dup-new', now - 2 * 3600_000, { rarity: 'Christmas', species: 'Fish-Deer' }));
  const incoming = row('incoming', now, { rarity: 'Christmas', species: 'Fish-Deer' });

  const plan = trophyPrunePlan(rows.concat(incoming), 'default', now, 'incoming');
  assert.deepEqual(Array.from(plan.remove), ['dup-oldest'], 'only the oldest copy goes');
  assert.ok(plan.kept.some((r) => r.id === 'incoming'), 'the newcomer stays');
  assert.equal(plan.kept.length, CAP, 'the store lands on the cap');
  assert.equal(Array.from(plan.kept).filter((r) => r.species === 'Fish-Deer').length, 3, 'the group thins to three');
});

test('retention handles the empty store and formats short deadlines', () => {
  const { trophyRetention, trophyRetentionText, trophySpan } = retentionHelpers();
  const info = trophyRetention([], 1_800_000_000_000);
  assert.equal(info.total, 0);
  assert.equal(info.slots, CAP);
  assert.equal(info.evictAt, null);
  assert.match(trophyRetentionText(info, 1_800_000_000_000), new RegExp('0/' + CAP + ' saved · cards expire 24h after catch'));
  assert.equal(trophySpan(30_000), '1m');
  assert.equal(trophySpan(90 * 60_000), '1h 30m');
  assert.equal(trophySpan(0), 'soon');
});

test('the viewer explains catch-time expiry, capture scope and legacy cleaning', () => {
  assert.ok(src.includes('cards expire 24h after catch'), 'empty retention says when the clock starts');
  assert.ok(src.includes('Trophy cards · 24h from catch · '), 'the viewer title anchors the 24h window to the catch');
  assert.ok(src.includes("ui.trophyPop.setAttribute('aria-label', trophyHeading)"), 'the dialog accessible name follows the same catch-time wording');
  assert.ok(src.includes("trophyPop.setAttribute('aria-label', 'Trophy cards · 24h from catch')"), 'the first paint already says when the 24h starts');
  assert.ok(src.includes("Only Epic, Legendary, Secret, event, Shiny and Golden catches are saved."), 'the All empty state says which catches become cards');
  assert.match(src, /if \(cleanable\) hintText \+= ' · ' \+ cleanable \+ ' to clean'/, 'legacy cards surface the clean action');
  assert.ok(src.includes("'24h cards expire 24h after their catch time and share a ' + TROPHY_CAP + '-card cap. Kept cards live in their own collection with no expiry and no cap.'"), 'the hint title spells out both retention rules with the live cap');
  assert.ok(src.includes("if (filter === 'kept') return 'No kept trophy cards yet."), 'the kept tab has its own empty state');
});

test('the trophy viewer exposes retention, a reversible Keep control and shared eviction rules', () => {
  assert.ok(src.includes("el('button', 'trophy-lb-keep', 'Keep')"), 'the Keep action lives in the lightbox');
  assert.match(src, /setAttribute\('aria-pressed', rec\.keep \? 'true' : 'false'\)/, 'Keep exposes its pressed state');
  assert.ok(src.includes('Kept — moved to the kept collection; no 24h expiry and no card cap.'), 'the keep copy states the kept collection has no expiry or cap');
  assert.ok(src.includes("'Kept card released to 24h expiry.'"), 'release copy explains an expired card stays gone');
  assert.ok(src.includes("'Released — back in the 24h list.'"), 'release copy explains a live card returns to 24h');
  assert.match(src, /if \(expired\) \{ remove\.push\(rec\.id\); return; \}/, 'every rolling-store card expires on its catch-time clock');
  assert.ok(src.includes('store.delete(rec.id);'), 'Keep removes the record from its old store before routing it');
  assert.match(src, /store\.put\(Object\.assign\(\{\}, rec, \{ keep: true \}\)\)/, 'keeping moves the record into the kept store');
  assert.ok(src.includes('async function listKeptTrophyCards(prof)'), 'the kept collection has its own reader');
  assert.ok(src.includes('store.getAllKept()'), 'the kept reader uses the kept store');
  assert.ok(src.includes("{ id: 'kept', label: 'Kept' }"), 'the viewer has a Kept tab');
  assert.ok(src.includes('TROPHY_KEPT_PAGE'), 'the kept list pages lazily');
  assert.match(src, /pruneTrophiesInStore\(store, prof, Date\.now\(\), id\)/, 'the saved card is named to the pruner');
  assert.match(src, /trophyCounts = \{ total: 0, missing: 0, Legendary: 0, Secret: 0, variant: 0, kept: 0/, 'the HUD count carries kept metadata');
  assert.match(src, /hintText = trophyRetentionText\(info, Date\.now\(\)\)/, 'the footer uses the pure retention formatter');
  assert.match(src, /ui\.trophyHint\.textContent = hintText/, 'the footer renders the formatted retention line');
});

test('capture-time scrubbing is recorded and never counts as legacy cleanup', () => {
  assert.ok(src.includes('captureClean: meta && meta.scrubbed ?'), 'a scrubbed capture stores its own marker');
  assert.match(src, /scrimPixels: Number\(meta\.scrimPixels\) \|\| 0/, 'the marker keeps the real scrim count');
  assert.match(src, /edgeSpecks: Number\(meta\.edgeSpecks\) \|\| 0/, 'the marker keeps the real speck count');
  assert.match(src, /whiteSpecks: Number\(meta\.whiteSpecks\) \|\| 0/, 'the marker keeps the real white-particle count');
  assert.match(src, /whitePixels: Number\(meta\.whitePixels\) \|\| 0/, 'the marker keeps the white-particle pixel count');
  assert.match(src, /blueSpecks: Number\(meta\.blueSpecks\) \|\| 0/, 'the marker keeps the cool-particle count');
  assert.match(src, /bluePixels: Number\(meta\.bluePixels\) \|\| 0/, 'the marker keeps the cool-particle pixel count');
  assert.match(src, /repairedPixels: Number\(meta\.repairedPixels\) \|\| 0/, 'the marker keeps the overlap repair count');
  assert.match(src, /holesFilled: Number\(meta\.holesFilled\) \|\| 0/, 'the marker keeps the hole fill count');
  assert.match(src, /holePixels: Number\(meta\.holePixels\) \|\| 0/, 'the marker keeps the hole pixel count');
  assert.match(src, /cleanRev: TROPHY_CLEAN_REV/, 'the marker names the cleanup revision that produced it');
  assert.ok(src.includes('if (!rec || !rec.blob) return false;'), 'the footer skips blob-less records');
  assert.ok(src.includes('return trophyCleanRev(rec) < TROPHY_CLEAN_REV;'), 'the footer offers cards cleaned before the newest pass');
  assert.ok(src.includes('async function markAlreadyScrubbed(rows)'), 'older scrubbed cards get a one-time backfill');
  assert.ok(src.includes('!rec.captureClean && !rec.cleanedAt && !rec.scrubCheckedAt'), 'already cleaned cards are not decoded again');
  assert.ok(src.includes('rec.captureClean = {'), 'the backfill writes the same marker');
  assert.ok(src.includes('rec.scrubCheckedAt = Date.now()'), 'a genuine legacy card is not re-decoded on every list');
  assert.ok(src.includes('if (!result) continue;'), 'a card the pass could not read is not filed as checked');
});

function backfillHelpers(clean) {
  const start = src.indexOf('var TROPHY_CLEAN_REV');
  const blobEnd = src.indexOf('async function cleanTrophyBlob(');
  const markStart = src.indexOf('async function markAlreadyScrubbed(');
  const end = src.indexOf('async function cleanSavedTrophies(');
  assert.ok(start > 0 && blobEnd > start && markStart > blobEnd && end > markStart, 'the scrub backfill has stable sentinels');
  const writes = [];
  const calls = [];
  const sandbox = {
    window: { AutoFishTiming: {} },
    cleanTrophyBlob: async (blob) => { calls.push(blob.name); return clean(blob); },
    withTrophyStore: async (fn) => {
      const tx = {};
      const run = fn({ put(rec) { writes.push(rec.id); } }, tx);
      tx.oncomplete();
      return run;
    },
  };
  // Skip the real cleanTrophyBlob so the mocked one above stays in place.
  vm.runInNewContext(
    src.slice(start, blobEnd) + '\n' + src.slice(markStart, end) + '\nthis.api = { markAlreadyScrubbed, needsTrophyClean };',
    sandbox
  );
  return { api: sandbox.api, writes, calls };
}

test('the scrub backfill clears only cards a clean pass would leave untouched', async () => {
  const fresh = { id: 'fresh', blob: { name: 'fresh' } };
  const legacy = { id: 'legacy', blob: { name: 'legacy' } };
  const unreadable = { id: 'unreadable', blob: { name: 'unreadable' } };
  const cleaned = { id: 'cleaned', blob: { name: 'cleaned' }, cleanedAt: 1, cleanStats: { removed: 1, edgeSpecks: 1, scrimPixels: 1 } };
  const clipped = { id: 'clipped', blob: null };
  const { api, writes, calls } = backfillHelpers((blob) => {
    if (blob.name === 'fresh') return { skipped: true, stats: { scrimPixels: 0 } };
    if (blob.name === 'legacy') return { blob: { size: 64 }, stats: { removed: 2, edgeSpecks: 1, scrimPixels: 3 } };
    return null;
  });

  await api.markAlreadyScrubbed([fresh, legacy, unreadable, cleaned, clipped]);

  assert.deepEqual(calls, ['fresh', 'legacy', 'unreadable'], 'only unmarked, unreadable-or-older cards are inspected');
  assert.deepEqual(writes, ['fresh', 'legacy'], 'a failed read persists no verdict');
  assert.equal(fresh.captureClean.backfilled, true, 'an untouched card is marked as already scrubbed');
  assert.equal(api.needsTrophyClean(fresh), false, 'and leaves the "to clean" count');
  assert.equal(legacy.captureClean, undefined, 'a card the pass still changes is never called clean');
  assert.equal(api.needsTrophyClean(legacy), true, 'it stays in the footer count');
  assert.equal(typeof legacy.scrubCheckedAt, 'number', 'a checked legacy card is not decoded again');
  assert.equal(unreadable.captureClean, undefined, 'a card that could not be read is not vouched for');
  assert.equal(unreadable.scrubCheckedAt, undefined, 'and is not filed as checked');
  assert.equal(api.needsTrophyClean(unreadable), true, 'so Clean still offers it');
  assert.equal(fresh.captureClean.cleanRev, 4, 'the backfill names the cleanup revision');
  assert.equal(fresh.captureClean.blueSpecks, 0, 'the backfill zeroes the cool-particle counter');
  assert.equal(fresh.captureClean.repairedPixels, 0, 'the backfill zeroes the repair counter');
  assert.equal(fresh.captureClean.holePixels, 0, 'the backfill zeroes the hole counter');
  assert.equal(api.needsTrophyClean(cleaned), true, 'a card cleaned by an older build is offered the new pass once');
  assert.equal(api.needsTrophyClean(clipped), false, 'a record without a blob has nothing to clean');

  calls.length = 0;
  writes.length = 0;
  await api.markAlreadyScrubbed([fresh, legacy, unreadable, cleaned, clipped]);
  assert.deepEqual(calls, ['unreadable'], 'settled verdicts are not re-decoded; a failed card gets another chance');
  assert.deepEqual(writes, []);
});

function cleanBlobHelpers(timing) {
  const start = src.indexOf('function decodeTrophyImage(blob)');
  const end = src.indexOf('async function cleanSavedTrophies(');
  assert.ok(start > 0 && end > start, 'the saved-card pass has stable sentinels');
  const ctx = {
    drawImage() {},
    getImageData() { return { data: new Uint8ClampedArray(4) }; },
    createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4) }; },
    putImageData() {},
  };
  const sandbox = {
    window: { AutoFishTiming: timing },
    createImageBitmap: async () => ({ width: 1, height: 1, close() {} }),
    document: {
      createElement() {
        return { width: 0, height: 0, getContext: () => ctx, toBlob: (cb) => cb({ size: 32 }) };
      },
    },
    URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} },
    Image: function () {},
  };
  vm.runInNewContext(src.slice(start, end) + '\nthis.api = { cleanTrophyBlob };', sandbox);
  return sandbox.api;
}

test('a saved-card pass that cannot report its work is not reported as already clean', async () => {
  let specks = { d: new Uint8ClampedArray(4), w: 1, h: 1 };
  const { cleanTrophyBlob } = cleanBlobHelpers({
    stripCardScrim: () => ({ d: new Uint8ClampedArray(4), w: 1, h: 1, stats: { scrimPixels: 0 } }),
    stripCardSpecks: () => specks,
  });

  assert.equal(await cleanTrophyBlob({ size: 1 }), null, 'a pass without stats cannot vouch for the card');

  specks = { d: new Uint8ClampedArray(4), w: 1, h: 1, stats: { removed: 0, edgeSpecks: 0 } };
  const untouched = await cleanTrophyBlob({ size: 1 });
  assert.equal(untouched.skipped, true, 'a pass that changes nothing reports the card as already clean');

  specks = { d: new Uint8ClampedArray(4), w: 1, h: 1, stats: { removed: 0, edgeSpecks: 0, whiteSpecks: 0, blueSpecks: 1 } };
  const cool = await cleanTrophyBlob({ size: 1 });
  assert.ok(cool.blob && cool.stats.blueSpecks === 1, 'a card whose only change is a cool particle is saved, not skipped');

  specks = { d: new Uint8ClampedArray(4), w: 1, h: 1, stats: { removed: 0, edgeSpecks: 0, repairedPixels: 3 } };
  const repaired = await cleanTrophyBlob({ size: 1 });
  assert.ok(repaired.blob && repaired.stats.repairedPixels === 3, 'a card whose only change is an overlap repair is saved');

  let repairCalls = 0;
  specks = { d: new Uint8ClampedArray(4), w: 1, h: 1, stats: { removed: 0, edgeSpecks: 0 } };
  const holeHelpers = cleanBlobHelpers({
    stripCardScrim: () => ({ d: new Uint8ClampedArray(4), w: 1, h: 1, stats: { scrimPixels: 0 } }),
    stripCardSpecks: () => specks,
    repairCardFrameHoles: (input) => { repairCalls++; return { d: new Uint8ClampedArray(input.d), w: input.w, h: input.h, stats: { holesFilled: 1, holePixels: 12 } }; },
  });
  const plain = await holeHelpers.cleanTrophyBlob({ size: 1 });
  assert.equal(plain.skipped, true, 'hole repair does not run unless asked');
  assert.equal(repairCalls, 0, 'no repair call without the flag');
  const filled = await holeHelpers.cleanTrophyBlob({ size: 1 }, { repairHoles: true });
  assert.equal(repairCalls, 1, 'the flag runs the frame hole repair');
  assert.ok(filled.blob, 'a card whose only change is a filled hole is saved');
  assert.equal(filled.stats.holesFilled, 1, 'the filled hole count is kept');
  assert.equal(filled.stats.holePixels, 12, 'the filled hole pixels are kept');
  assert.equal(filled.stats.scrimPixels, 0, 'the scrim count is still folded in');

  specks = { d: new Uint8ClampedArray(4), w: 1, h: 1, stats: { removed: 2, edgeSpecks: 0 } };
  const changed = await cleanTrophyBlob({ size: 1 });
  assert.ok(changed.blob && changed.stats.removed === 2, 'a real change returns the cleaned PNG');
  assert.equal(changed.stats.scrimPixels, 0, 'the scrim count is folded into the stats');
});

function cleanSavedSandbox(rows, clean) {
  const writes = [];
  const calls = [];
  const sandbox = {
    ui: { trophyClean: { disabled: false }, trophyRestore: { disabled: false } },
    trophyCleanBusy: false,
    trophyPopOpen: false,
    resetCleanConfirm: () => {},
    showTrophyStatus: () => {},
    refreshTrophyCounts: async () => {},
    renderTrophyPop: async () => {},
    listTrophyCards: async () => rows.slice(),
    listKeptTrophyCards: async () => [],
    cleanTrophyBlob: async (blob, opts) => { calls.push({ blob: blob, opts: opts }); return clean(blob, opts); },
    withTrophyStore: async (fn) => {
      const tx = {};
      const run = fn({ put(rec) { writes.push(rec); } }, tx);
      if (tx.oncomplete) tx.oncomplete();
      return run;
    },
  };
  vm.runInNewContext(
    src.slice(src.indexOf('var TROPHY_CLEAN_REV'), src.indexOf('async function saveTrophyCard(')) +
      '\n' + src.slice(src.indexOf('function needsTrophyClean('), src.indexOf('async function restoreTrophyOriginals(')) +
      '\nthis.api = { cleanSavedTrophies, needsTrophyClean, TROPHY_CLEAN_REV };',
    sandbox
  );
  return { api: sandbox.api, writes: writes, calls: calls };
}

test('saved-card cleanup rev 4 cleans from the backup, keeps it, and flags hole repair only for rev 1..3 cards without one', async () => {
  const backed = { id: 'backed', blob: { name: 'cleaned-3' }, backupBlob: { name: 'original' }, cleanRev: 3, cleanStats: { removed: 2 } };
  const old = { id: 'old', blob: { name: 'rev3-blob' }, captureClean: { cleanRev: 3, whiteSpecks: 2 } };
  const fresh = { id: 'fresh', blob: { name: 'rev0-blob' } };
  const current = { id: 'current', blob: { name: 'rev4-blob' }, cleanRev: 4 };
  const { api, writes, calls } = cleanSavedSandbox([backed, old, fresh, current], (blob) => ({
    blob: { size: 64 },
    stats: { removed: 0, edgeSpecks: 0, whiteSpecks: 0, blueSpecks: 1, repairedPixels: 0, holesFilled: blob.name === 'rev3-blob' ? 1 : 0, holePixels: blob.name === 'rev3-blob' ? 60 : 0 },
    w: 10,
    h: 10,
  }));
  assert.equal(api.TROPHY_CLEAN_REV, 4, 'the cleanup revision is 4');
  assert.equal(api.needsTrophyClean(backed), true, 'a rev-3 clean is offered the rev-4 pass once');
  assert.equal(api.needsTrophyClean(current), false, 'a rev-4 clean is not offered again');
  await api.cleanSavedTrophies();
  assert.deepEqual(calls.map((c) => c.blob.name), ['original', 'rev3-blob', 'rev0-blob'], 'only cards below rev 4 are cleaned, from the backup when one exists');
  assert.equal(calls[0].opts.repairHoles, false, 'a card with a backup never gets hole repair');
  assert.equal(calls[1].opts.repairHoles, true, 'a rev-3 card without a backup gets hole repair');
  assert.equal(calls[2].opts.repairHoles, false, 'a never-cleaned rev-0 capture never gets hole repair');
  assert.equal(writes.length, 3, 'all three older cards are saved with their new blob');
  assert.equal(writes[0].backupBlob.name, 'original', 'the existing backup is kept unchanged');
  assert.equal(writes[0].blob.size, 64, 'the rev-4 blob replaces the rev-3 blob');
  assert.equal(writes[0].cleanRev, 4, 'the rev-4 marker is stored');
  assert.equal(writes[1].backupBlob.name, 'rev3-blob', 'the rev-3 blob becomes the backup of the new clean');
  assert.equal(writes[1].cleanStats.holesFilled, 1, 'the hole repair stats are stored');
  assert.equal(writes[1].cleanStats.holePixels, 60);
  assert.equal(writes[2].backupBlob.name, 'rev0-blob', 'a first clean backs up the capture');
  assert.equal(writes[2].blob.size, 64);

  // A skipped result stamps rev 4 and keeps the backup and blob in place.
  const skip = cleanSavedSandbox([{ id: 's', blob: { name: 'b' }, backupBlob: { name: 'orig' }, cleanRev: 3 }], () => ({ skipped: true, stats: { removed: 0 } }));
  await skip.api.cleanSavedTrophies();
  assert.equal(skip.writes.length, 1, 'a skipped rev-3 card is stamped');
  assert.equal(skip.writes[0].blob.name, 'b', 'a skipped result leaves the current blob in place');
  assert.equal(skip.writes[0].backupBlob.name, 'orig', 'a skipped result leaves the backup in place');
  assert.equal(skip.writes[0].cleanRev, 4, 'a skipped result is stamped with the rev-4 marker');
  assert.equal(skip.api.needsTrophyClean(skip.writes[0]), false, 'the stamped card is no longer offered to Clean');
});

test('saved-card cleanup is opt-in, backed up and reversible', () => {
  assert.ok(src.includes("el('button', 'icon csv trophy-clean', 'clean')"), 'cleanup is a visible viewer action');
  assert.ok(src.includes("'clean?'") && src.includes('cleanConfirmUntil'), 'cleanup needs the same two-step confirmation');
  const fn = src.slice(src.indexOf('async function cleanSavedTrophies'), src.indexOf('async function restoreTrophyOriginals'));
  assert.ok(fn.includes('trophyCleanBusy'), 'one cleanup run at a time');
  assert.ok(fn.includes('cleaning ') && fn.includes('targets.length'), 'progress names each card');
  assert.match(src, /function needsTrophyClean\(rec\)[\s\S]{0,120}trophyCleanRev\(rec\) < TROPHY_CLEAN_REV/, 'old cleans are reprocessed once for each new cleanup revision');
  assert.ok(fn.includes('cleanRev: TROPHY_CLEAN_REV'), 'both clean paths record the revision they ran');
  assert.ok(fn.includes('rows.filter(needsTrophyClean)'), 'the cleanup targets the shared eligibility check');
  assert.ok(src.includes('var cleanable = everyRow.filter(needsTrophyClean).length'), 'the clean control is enabled for legacy cleaned cards');
  assert.ok(fn.includes('if (!result) { failed++; continue; }'), 'a failed decode leaves the saved blob untouched');
  assert.ok(fn.includes('backupBlob: rec.backupBlob || rec.blob'), 'the original PNG is retained before replacement');
  assert.ok(fn.includes('cleanedAt: Date.now()'), 'cleaned cards are not reprocessed');
  assert.ok(fn.includes('cleanStats: finished.stats'), 'the cleanup stats are retained with the record');
  const imageFn = src.slice(src.indexOf('async function cleanTrophyBlob'), src.indexOf('async function cleanSavedTrophies'));
  assert.match(imageFn, /stripCardScrim\(\{ d: frame\.data, w: w, h: h \}, \{ pad: 8 \}\)/, 'the saved-card pass clears enclosed scrim pockets first');
  assert.match(imageFn, /stripCardSpecks\(\{ d: scrim\.d, w: scrim\.w, h: scrim\.h \}, \{ pad: 8, minFrac: 0\.01 \}\)/, 'the saved-card pass uses the capture cleanup');
  assert.match(imageFn, /!cleaned\.stats\.removed && !cleaned\.stats\.edgeSpecks && !cleaned\.stats\.whiteSpecks && !stats\.scrimPixels/, 'a white-particle cleanup and a scrim-only cleanup still save the new PNG');
  assert.match(imageFn, /!cleaned\.stats\.blueSpecks && !cleaned\.stats\.repairedPixels && !stats\.holesFilled/, 'a cool-particle, overlap-repair or hole-fill change also saves the new PNG');
  assert.ok(fn.includes('cleanTrophyBlob(rec.backupBlob || rec.blob, { repairHoles: !rec.backupBlob && rev > 0 && rev <= 3 })'), 'the clean pass reads the original backup and flags hole repair only for rev 1..3 cards without one');
  assert.ok(imageFn.includes('timing.repairCardFrameHoles('), 'the saved-card pass runs the rev-3 hole repair when asked');
  assert.ok(fn.includes('already clean'), 'clean cards are reported separately');
  const restore = src.slice(src.indexOf('async function restoreTrophyOriginals'), src.indexOf('async function refreshTrophyCounts'));
  assert.ok(restore.includes('r.backupBlob'), 'restore selects only backed-up cards');
  assert.ok(restore.includes('blob: rec.backupBlob') && restore.includes('backupBlob: null'), 'restore swaps the original back');
  assert.ok(restore.includes('cleanedAt: null') && restore.includes('cleanRev: null'), 'restored cards can be cleaned again');
  assert.ok(src.includes("trophyRestore.addEventListener('click'"), 'the restore control is wired');
  assert.ok(src.includes('No original card images to restore.'), 'an empty restore is explained');
});

function filterHelpers() {
  const start = src.indexOf('function trophyFilterCounts(');
  const end = src.indexOf('async function renderTrophyPop(');
  assert.ok(start > 0 && end > start, 'filter helpers have stable boundaries');
  const sandbox = {
    isEventRarity: (rarity) => rarity === 'Halloween' || rarity === 'Christmas',
    fish: () => null,
  };
  vm.runInNewContext(src.slice(start, end) + '\nthis.api = { trophyFilterCounts, trophyFilterName, trophyEmptyText, eventLedgerCounts };', sandbox);
  return sandbox.api;
}

test('filter counts keep every tab and empty state honest', () => {
  const { trophyFilterCounts, trophyEmptyText } = filterHelpers();
  const counts = trophyFilterCounts([
    { rarity: 'Epic' },
    { rarity: 'Legendary' },
    { rarity: 'Halloween' },
    { rarity: 'Christmas', shiny: true },
    { rarity: 'Epic', blob: null },
  ]);
  assert.equal(counts.all, 5);
  assert.equal(counts.Epic, 2);
  assert.equal(counts.Legendary, 1);
  assert.equal(counts.Secret, 0);
  assert.equal(counts.event, 2);
  assert.equal(counts.variant, 1);
  assert.match(trophyEmptyText('Epic'), /No Epic trophy cards/);
  assert.match(trophyEmptyText('Legendary'), /No Legendary trophy cards/);
  assert.match(trophyEmptyText('Secret'), /No Secret trophy cards/);
  assert.match(trophyEmptyText('variant'), /No Shiny or Golden/);
  assert.match(trophyEmptyText('all'), /No saved trophy cards/);
  const event = trophyEmptyText('event', { Halloween: 614, Christmas: 30 });
  assert.match(event, /Event card capture starts with this build/);
  assert.match(event, /All-time ledger: 614 Halloween · 30 Christmas caught/);
  assert.equal(/All-time ledger/.test(trophyEmptyText('event', { Halloween: 0, Christmas: 0 })), false, 'no fake ledger line');
});

test('the Event empty state and tab counts are wired into the viewer', () => {
  assert.match(src, /btn\.textContent = label \+ ' ' \+ n/, 'each tab renders its current count');
  assert.match(src, /btn\.setAttribute\('aria-label', 'Show ' \+ label \+ ' trophy cards \(' \+ n \+ '\)'\)/, 'the count is in the accessible name');
  assert.match(src, /trophyEmptyText\(trophyFilter, eventLedgerCounts\(\)\)/, 'empty renders use filter-aware copy');
  assert.ok(src.includes('Event card capture starts with this build.'), 'the Event copy names the capture boundary');
  assert.ok(src.includes('All-time ledger: '), 'ledger context is explicitly all-time');
  assert.ok(src.includes("btn.dataset.label = spec.label"), 'tabs keep a stable label when counts update');
});

function listHelpers() {
  const start = src.indexOf('function trophyWeightKg(');
  const end = src.indexOf('async function renderTrophyPop(');
  assert.ok(start > 0 && end > start, 'list helpers have stable boundaries');
  const sandbox = {
    window: { AutoFishLedger: { parseWeightKg: (text) => {
      const m = /([0-9]+(?:\.[0-9]+)?)\s*(kg|g|t|lb)\b/i.exec(text);
      if (!m) return null;
      const n = Number(m[1]);
      return m[2].toLowerCase() === 'g' ? n / 1000 : m[2].toLowerCase() === 't' ? n * 1000 : n;
    } } },
  };
  vm.runInNewContext(src.slice(start, end) + '\nthis.api = { trophyWeightKg, sortTrophyRows, groupTrophyRows };', sandbox);
  return sandbox.api;
}

test('trophy sort and grouping keep every record reachable', () => {
  const { trophyWeightKg, sortTrophyRows, groupTrophyRows } = listHelpers();
  const rows = [
    { id: 'a', species: 'Tuna', rarity: 'Epic', weight: '2 kg', at: 10, blob: {} },
    { id: 'b', species: 'Tuna', rarity: 'Epic', weight: '5 kg', at: 20, blob: null },
    { id: 'c', species: 'Sardine', rarity: 'Legendary', weight: '850 g', at: 30, blob: {} },
    { id: 'd', species: 'Tuna', rarity: 'Epic', weight: '5 kg', at: 20, shiny: true, blob: {} },
  ];
  assert.equal(trophyWeightKg(rows[0]), 2);
  assert.equal(trophyWeightKg(rows[2]), 0.85);
  assert.equal(sortTrophyRows(rows, 'newest').map((r) => r.id).join(','), 'c,b,d,a');
  assert.equal(sortTrophyRows(rows, 'weight').map((r) => r.id).join(','), 'b,d,a,c');
  assert.equal(sortTrophyRows(rows, 'rarity')[0].id, 'c', 'Legendary sorts ahead of Epic');
  const groups = groupTrophyRows(sortTrophyRows(rows, 'newest'));
  assert.equal(groups.length, 3, 'same species + rarity + variant is one group');
  assert.equal(groups[0].species, 'Sardine');
  const tuna = groups.find((g) => g.species === 'Tuna' && !g.rec.shiny);
  assert.equal(tuna.count, 2);
  assert.equal(tuna.records.map((r) => r.id).join(','), 'b,a', 'group records stay in visible order');
  assert.equal(groups.find((g) => g.species === 'Tuna' && g.rec.shiny).count, 1);
});

test('grouped weight order follows the visible representative', () => {
  const { groupTrophyRows } = listHelpers();
  const rows = [
    { id: 'guppy-new', species: 'Guppy', rarity: 'Epic', weight: '1 kg', at: 50, blob: {} },
    { id: 'guppy-old', species: 'Guppy', rarity: 'Epic', weight: '10 kg', at: 10, blob: {} },
    { id: 'tuna', species: 'Tuna', rarity: 'Epic', weight: '5 kg', at: 40, blob: {} },
  ];
  const groups = groupTrophyRows(rows, 'weight');
  assert.equal(groups.map((g) => g.rec.id).join(','), 'tuna,guppy-new', 'the heavier hidden Guppy must not lead');
  assert.equal(groups.map((g) => g.rec.weight).join(','), '5 kg,1 kg');
  const guppy = groups.find((g) => g.species === 'Guppy');
  assert.equal(guppy.count, 2, 'both Guppy records remain in the group');
  assert.equal(guppy.records.map((r) => r.id).join(','), 'guppy-new,guppy-old', 'group records stay newest-first');
});

test('the trophy list exposes search, sort, and grouped navigation', () => {
  assert.ok(src.includes("el('input', 'trophy-search')"), 'the search field exists');
  assert.ok(src.includes("el('select', 'sel trophy-sort')"), 'the sort control exists');
  assert.ok(src.includes("trophyToolbar.append(trophySearch, trophySortSel)"), 'the toolbar is compact and ordered');
  assert.ok(src.includes("trophySearch.addEventListener('input'"), 'typing re-renders the list');
  assert.ok(src.includes("trophySortSel.addEventListener('change'"), 'sort changes re-render the list');
  assert.match(src, /groupTrophyRows\(rows, trophySort\)/, 'render sorts groups by their visible representative');
  assert.match(src, /trophyCurrentRows = group\.records\.slice\(\)/, 'a group opens its complete card sequence');
  assert.match(src, /'×' \+ group\.count/, 'the row exposes the group size');
});

function missingHelper() {
  const start = src.indexOf('function trophyMissingDetails(');
  const end = src.indexOf('function trophyMissingNode(');
  assert.ok(start > 0 && end > start, 'missing-card helper has a stable boundary');
  const sandbox = {};
  vm.runInNewContext(src.slice(start, end) + '\nthis.api = trophyMissingDetails;', sandbox);
  return sandbox.api;
}

test('download filenames name the species, rarity and day', () => {
  const start = src.indexOf('function trophyDownloadName(');
  const end = src.indexOf('function downloadTrophyPng(');
  assert.ok(start > 0 && end > start, 'the filename helper has a stable boundary');
  const sandbox = { dayKey: () => '2026-11-29' };
  vm.runInNewContext(src.slice(start, end) + '\nthis.api = trophyDownloadName;', sandbox);
  assert.equal(sandbox.api({ species: 'Betta', rarity: 'Epic' }, 1), 'autofish-betta-epic-2026-11-29.png');
  assert.equal(sandbox.api({ species: 'Phantom Jellyfish', rarity: 'Legendary' }, 1), 'autofish-phantom-jellyfish-legendary-2026-11-29.png');
  assert.equal(sandbox.api({ species: '???', rarity: null }, 1), 'autofish-trophy-unknown-2026-11-29.png');
});

test('missing-card copy distinguishes absent, legacy and unreadable images', () => {
  const details = missingHelper();
  const legacy = details({ species: 'Tuna' });
  assert.equal(legacy.note, 'No card screenshot saved');
  assert.equal(legacy.why, 'Captured before failure reasons were recorded.');
  const known = details({ species: 'Tuna', captureError: 'no-png' });
  assert.equal(known.why, 'no-png');
  const clipped = details({ species: 'Tuna', blob: null, captureClipped: true, captureError: 'edge-clipped' });
  assert.equal(clipped.why, 'edge-clipped', 'a clipped fallback names its own reason');
  const unreadable = details({ species: 'Tuna', blob: {} }, 'Card screenshot could not be read.');
  assert.equal(unreadable.note, 'Card screenshot could not be read.');
  assert.equal(unreadable.why, '', 'an unreadable blob is not called a legacy capture');
});

test('unreadable cards fall back instead of showing a broken image', () => {
  assert.match(src, /function trophyMissingNode\(rec, note\)/, 'the lightbox has one shared missing renderer');
  assert.match(src, /function trophyMissingThumb\(thumb, rec, note\)/, 'list thumbnails use the same detail source');
  assert.match(src, /img\.onerror = function \(\) \{[\s\S]{0,520}?trophyMissingNode\(rec, 'Card screenshot could not be read\.'\)/, 'the lightbox replaces a decode failure with the card placeholder');
  assert.match(src, /img\.onerror = function \(\) \{[\s\S]{0,360}?trophyMissingThumb\(thumb, rec, 'Card screenshot could not be read\.'\)/, 'the list replaces a decode failure with the placeholder');
  assert.ok(src.includes('thumbBroken'), 'a later sprite cannot overwrite the failure fallback');
  assert.ok(src.includes('Captured before failure reasons were recorded.'), 'legacy records are explained');
  assert.ok(src.includes('trophy-lb-missing-why'), 'the stored failure reason remains visible');
  assert.ok(src.includes("el('button', 'trophy-lb-download', 'Download art')"), 'the dock labels its download as the full art');
  assert.ok(src.includes('ui.trophyLbDownload.disabled = !canDownload'), 'a clipped or missing capture cannot be downloaded as the wrong image');
});

test('a stale lightbox image error cannot clear the current card', () => {
  const render = src.slice(src.indexOf('function renderTrophyLightbox('), src.indexOf('function openTrophyLightbox('));
  const paint = src.slice(src.indexOf('function paintTrophyLightboxArt('), src.indexOf('function renderTrophyLightbox('));
  assert.match(render, /var renderSeq = \+\+trophyLightboxRenderSeq/, 'every render gets a new sequence');
  const onerror = paint.slice(paint.indexOf('img.onerror = function () {'), paint.indexOf('stage.appendChild(img);'));
  assert.match(onerror, /if \(!trophyLightboxImageCurrent\(img, renderSeq\)\) return;/, 'the current-image guard runs first');
  assert.ok(onerror.indexOf('trophyLightboxImageCurrent') < onerror.indexOf('revokeLightboxUrl()'), 'a stale error must not revoke the current URL');
});

function lightboxImageHelper() {
  const start = src.indexOf('function trophyLightboxImageCurrent(');
  const end = src.indexOf('function renderTrophyLightbox(');
  assert.ok(start > 0 && end > start, 'lightbox image guard has a stable boundary');
  const members = new Set();
  const stage = { contains(node) { return members.has(node); } };
  const sandbox = { trophyLightboxRenderSeq: 2, trophyLightboxOpen: true, ui: { trophyLbStage: stage } };
  vm.runInNewContext(src.slice(start, end) + '\nthis.api = trophyLightboxImageCurrent;', sandbox);
  return { current: sandbox.api, sandbox, stage, members };
}

test('the lightbox image guard accepts a figure image and rejects stale and detached images', () => {
  const { current, sandbox, stage, members } = lightboxImageHelper();
  const fig = { parentNode: stage };
  const img = { isConnected: true, parentNode: fig };
  members.add(img);
  assert.equal(current(img, 2), true, 'an image inside the stage figure may repaint');
  assert.equal(current(img, 1), false, 'an older render is stale');
  assert.equal(current(img, 3), false, 'a future or unrelated render is not current');
  sandbox.trophyLightboxOpen = false;
  assert.equal(current(img, 2), false, 'a closed lightbox is never current');
  sandbox.trophyLightboxOpen = true;
  img.isConnected = false;
  assert.equal(current(img, 2), false, 'a detached image is not current');
  img.isConnected = true;
  members.delete(img);
  assert.equal(current(img, 2), false, 'an image outside the mounted stage is not current');
});

test('the trophy list no longer decodes saved PNGs to detect a card rect', () => {
  const listStart = src.indexOf('async function listTrophyCards(');
  const listEnd = src.indexOf('async function clearTrophyCards(', listStart);
  assert.ok(listStart > 0 && listEnd > listStart, 'the trophy list reader has stable sentinels');
  const list = src.slice(listStart, listEnd);
  assert.ok(list.indexOf('backfillTrophyCardRects') < 0, 'opening the list does not start a pixel backfill');
  assert.ok(src.indexOf('function backfillTrophyCardRects(') < 0, 'the backfill pass is gone');
  assert.ok(src.indexOf('function cardRectFromSavedPng(') < 0, 'the PNG decoder for card rects is gone');
  assert.ok(src.indexOf('cardRectFromPixels') < 0, 'the panel no longer calls the pixel detector');
  assert.equal(typeof T.cardRectFromPixels, 'undefined', 'the timing core drops the detector with it');
});

test('Keep drops the moved card and advances the open group to a surviving neighbour', () => {
  const keep = keepHandlerSource();
  assert.match(keep, /lightboxRows = trophyLightboxOpen \? trophyCurrentRows\.slice\(\)/, 'the grouped sequence is captured before the list rerenders');
  assert.match(keep, /var held = lightboxRows\.filter\(/, 'held rows are filtered against the fresh list');
  assert.match(keep, /if \(!held\.length\) \{[\s\S]{0,120}?closeTrophyLightbox\(\)/, 'an emptied lightbox closes instead of showing a ghost');
  assert.match(keep, /trophyCurrentRows = held/, 'the surviving group is restored');
  assert.match(keep, /trophyLightboxIdx = Math\.max\(0, Math\.min\(lightboxIdx, held\.length - 1\)\)/, 'the neighbour takes the moved card slot');
  assert.match(keep, /renderTrophyLightbox\(\);/, 'the surviving neighbour is repainted from the fresh list');
  assert.ok(!keep.includes('renderTrophyLightboxChrome'), 'no card stays in the view, so no in-place chrome repaint is needed');
});

function keepHandlerSource() {
  const start = src.indexOf('async function setTrophyKeep(');
  const end = src.indexOf('function revokeTrophyUrls(');
  assert.ok(start > 0 && end > start, 'Keep handler has a stable boundary');
  return src.slice(start, end);
}

function keepHelpers(options) {
  const writes = [];
  const deletes = [];
  const prunes = [];
  const state = { closed: 0, rendered: 0, status: [], refreshed: 0 };
  const sandbox = {
    trophyLightboxOpen: true,
    trophyLightboxIdx: 0,
    trophyCurrentRows: (options.rows || []).slice(),
    trophyPopOpen: true,
    TROPHY_TTL_MS: TTL,
    profileName: () => 'default',
    pruneTrophiesInStore: async (store, prof, now, keepId) => { prunes.push({ prof, now, keepId }); return []; },
    withTrophyStore: async (work, fallback) => {
      if (options.openFailed) return fallback;
      const tx = {};
      const store = {
        put(rec) { writes.push(rec); },
        delete(id) { deletes.push(id); },
      };
      const pending = work(store, tx);
      // Drive the handler the way IndexedDB does: the write happens, then the transaction aborts.
      if (options.abort) tx.onerror();
      else tx.oncomplete();
      return pending;
    },
    refreshTrophyCounts: async () => { state.refreshed++; },
    renderTrophyPop: async () => { sandbox.trophyCurrentRows = (options.fresh || []).slice(); },
    closeTrophyLightbox: () => { state.closed++; },
    renderTrophyLightbox: () => { state.rendered++; },
    showTrophyStatus: (msg) => { state.status.push(msg); },
  };
  vm.runInNewContext(keepHandlerSource() + '\nthis.api = { setTrophyKeep };', sandbox);
  return { api: sandbox.api, sandbox, writes, deletes, prunes, state };
}

test('releasing an expired kept card removes it and closes or advances the lightbox instead of showing a ghost', async () => {
  const now = Date.now();
  const expired = row('expired', now - 48 * 3600_000, { keep: true });
  const neighbour = row('neighbour', now - 60_000);

  const solo = keepHelpers({ rows: [expired], fresh: [] });
  await solo.api.setTrophyKeep(expired, false);
  assert.equal(expired.keep, false, 'the release is saved');
  assert.deepEqual(solo.deletes, ['expired'], 'the kept record is removed from its store');
  assert.equal(solo.writes.length, 0, 'an expired card is not written back into the 24h store');
  assert.equal(solo.prunes.length, 0);
  assert.equal(solo.state.closed, 1, 'the lightbox closes when the group is empty');
  assert.equal(solo.state.rendered, 0, 'a pruned card is never painted');
  assert.match(solo.state.status[0], /released to 24h expiry/);

  const group = keepHelpers({ rows: [expired, neighbour], fresh: [neighbour] });
  await group.api.setTrophyKeep(expired, false);
  assert.equal(group.state.closed, 0, 'a surviving neighbour keeps the lightbox open');
  assert.equal(group.state.rendered, 1, 'the neighbour is painted from the fresh list');
  assert.equal(group.writes.length, 0);
});

test('Keep moves a live card to the kept collection and release returns it to the 24h store', async () => {
  const now = Date.now();
  const live = row('live', now - 60_000);
  const solo = keepHelpers({ rows: [live], fresh: [] });
  await solo.api.setTrophyKeep(live, true);
  assert.deepEqual(solo.deletes, ['live'], 'the record leaves the 24h store first');
  assert.equal(solo.writes.length, 1, 'one routed write');
  assert.equal(solo.writes[0].id, 'live');
  assert.equal(solo.writes[0].keep, true, 'the routed record tells the facade to use the kept store');
  assert.equal(live.keep, true, 'the in-memory record follows');
  assert.equal(solo.prunes.length, 0, 'keeping does not touch the 24h pruner');
  assert.equal(solo.state.closed, 1, 'the card leaves the 24h list, so the lightbox closes');
  assert.match(solo.state.status[0], /moved to the kept collection; no 24h expiry and no card cap/);

  const kept = row('kept', now - 60_000, { keep: true });
  const back = keepHelpers({ rows: [kept], fresh: [] });
  await back.api.setTrophyKeep(kept, false);
  assert.deepEqual(back.deletes, ['kept'], 'the record leaves the kept store first');
  assert.equal(back.writes.length, 1, 'a still-fresh card is written back to the 24h store');
  assert.equal(back.writes[0].keep, false);
  assert.equal(back.prunes.length, 1, 'the returned card goes through the 24h pruner');
  assert.equal(back.prunes[0].keepId, 'kept');
  assert.equal(back.prunes[0].prof, 'default');
  assert.equal(kept.keep, false, 'the in-memory record follows');
  assert.equal(back.state.closed, 1, 'the card leaves the kept list, so the lightbox closes');
  assert.match(back.state.status[0], /back in the 24h list/);
});

test('an aborted Keep write leaves the card and its controls unchanged', async () => {
  const live = row('live', Date.now() - 60_000);
  const h = keepHelpers({ abort: true, rows: [live], fresh: [live] });
  await h.api.setTrophyKeep(live, true);
  assert.equal(h.writes.length, 1, 'the write was attempted before the abort');
  assert.equal(h.writes[0].keep, true, 'the attempted record carried the new state');
  assert.deepEqual(h.deletes, ['live'], 'the record was removed from its old store in the same transaction');
  assert.equal('keep' in live, false, 'the record is not flipped in memory');
  assert.equal(h.state.refreshed, 0, 'the HUD is not refreshed as if it saved');
  assert.equal(h.state.closed + h.state.rendered, 0, 'the lightbox is not repainted');
  assert.equal(h.state.status.length, 1);
  assert.match(h.state.status[0], /Could not save Keep — try again\./);
});
