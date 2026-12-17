'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Receipt = require('../src/receipt.js');

const T0 = 1765000000000;
const iso = (ms) => new Date(ms).toISOString();

function sample(overrides) {
  const startedAt = (overrides && overrides.session && overrides.session.startedAt) ||
    (overrides && overrides.startedAt) || T0;
  const exportRun = {
    version: '3.9.98',
    profile: 'default',
    startedAt: iso(startedAt),
    endedAt: iso(startedAt + 600000),
    run: { attempts: 4, caught: 3, lost: 1, catchRate: 0.75 },
    attempts: [
      { verdict: 'caught', species: 'Tuna', rarity: 'Rare', startAt: startedAt + 1000 },
      { verdict: 'caught', species: 'Cod', rarity: 'Common', startAt: startedAt + 2000 },
      { verdict: 'lost', species: null, rarity: null, startAt: startedAt + 3000 },
      { verdict: 'caught', species: 'Tuna', rarity: 'Epic', startAt: startedAt + 4000 },
    ],
  };
  return {
    version: '3.9.98',
    profile: 'default',
    export: exportRun,
    session: { startedAt, fishingMs: 500000, mode: 'timed', stopReason: 'duration' },
    endedAt: startedAt + 600000,
    events: [
      { at: startedAt + 10000, type: 'pause', reason: 'seat' },
      { at: startedAt + 100000, type: 'resume', reason: 'seat' },
      { at: startedAt + 100000, type: 'pause', reason: 'seat', ms: 90000 },
    ],
    reloads: [{ at: startedAt + 200000, reason: 'result-missing', outcome: 'reloaded', continued: true }],
    bestCatch: { species: 'Tuna', rarity: 'Epic', weightKg: 12.5, at: startedAt + 4000 },
    guard: { revives: 0, tickErrors: 0, doctor: 'ok' },
    blind: { silenceMs: 0, warning: false },
    lastBlindReload: { why: 'result-missing', outcome: 'reloaded' },
    lastStall: null,
    lastResultMissing: null,
    ...(overrides || {}),
  };
}

test('an idle state has no receipt', () => {
  assert.equal(Receipt.summarize({}), null);
  assert.equal(Receipt.summarize({ session: { fishingMs: 10 } }), null);
});

test('a stopped run summarizes counts, duration and the best catch', () => {
  const r = Receipt.summarize(sample());
  assert.ok(r);
  assert.equal(r.startedAt, T0);
  assert.equal(r.endedAt, T0 + 600000);
  assert.equal(r.durationMs, 600000);
  assert.equal(r.fishingMs, 500000);
  assert.equal(r.stopReason, 'duration');
  assert.equal(r.attempts, 4);
  assert.equal(r.catches, 3);
  assert.equal(r.losses, 1);
  assert.equal(r.catchRate, 0.75);
  assert.equal(r.bestCatch.species, 'Tuna');
  assert.equal(r.bestCatch.weightKg, 12.5);
  assert.equal(r.pauseMs, 90000);
  assert.deepEqual(r.pauses, [{ reason: 'seat', ms: 90000 }]);
  assert.equal(r.reloadCount, 1);
  assert.equal(r.reloads[0].continued, true);
  assert.equal(r.guard.doctor, 'ok');
  assert.equal(r.version, '3.9.98');
});

test('receipt counts agree with exportRun run summary and attempts', () => {
  const input = sample();
  const caught = input.export.attempts.filter((a) => a.verdict === 'caught').length;
  const lost = input.export.attempts.filter((a) => a.verdict === 'lost').length;
  const r = Receipt.summarize(input);
  assert.equal(r.attempts, input.export.run.attempts);
  assert.equal(r.attempts, input.export.attempts.length);
  assert.equal(r.catches, input.export.run.caught);
  assert.equal(r.catches, caught);
  assert.equal(r.losses, input.export.run.lost);
  assert.equal(r.losses, lost);
});

test('an export-only ISO run summarizes without the panel session', () => {
  const input = sample();
  const r = Receipt.summarize({ export: input.export });
  assert.ok(r, 'exportRun() dates are ISO and must be accepted');
  assert.equal(r.startedAt, T0);
  assert.equal(r.endedAt, T0 + 600000);
  assert.equal(r.attempts, 4);
  assert.equal(r.catches, 3);
});

test('counts are scoped to the current run, not the profile history', () => {
  const runStart = T0 + 100000;
  const exportRun = {
    version: '3.9.98', profile: 'default',
    startedAt: iso(T0), endedAt: iso(runStart + 3000),
    run: { attempts: 6, caught: 4, lost: 2, catchRate: 4 / 6 },
    attempts: [
      { verdict: 'caught', species: 'Old Fish', rarity: 'Legendary', weightKg: 99, startAt: T0 + 1000 },
      { verdict: 'lost', startAt: T0 + 2000 },
      { verdict: 'caught', species: 'Old Fish', rarity: 'Legendary', weightKg: 98, startAt: T0 + 3000 },
      { verdict: 'caught', species: 'Tuna', rarity: 'Rare', weightKg: 9.5, startAt: runStart + 1000 },
      { verdict: 'caught', species: 'Cod', rarity: 'Common', weightKg: 2, startAt: runStart + 2000 },
      { verdict: 'lost', startAt: runStart + 3000 },
    ],
  };
  const r = Receipt.summarize({ export: exportRun, session: { startedAt: runStart } });
  assert.equal(r.attempts, 3, 'only attempts at/after this run start');
  assert.equal(r.catches, 2);
  assert.equal(r.losses, 1);
  assert.ok(Math.abs(r.catchRate - 2 / 3) < 1e-4);
  assert.equal(r.bestCatch.species, 'Tuna');
  assert.equal(r.bestCatch.weightKg, 9.5);
});

test('compact exportRun rows use t as the wall clock', () => {
  const runStart = T0 + 100000;
  const exportRun = {
    version: '3.9.109', profile: 'default',
    startedAt: iso(runStart), endedAt: iso(runStart + 3000),
    // The export's aggregate covers the whole 250-row store, not this run.
    run: { attempts: 250, caught: 200, lost: 50, catchRate: 0.8 },
    attempts: [
      { verdict: 'caught', species: 'Old Fish', rarity: 'Legendary', weightKg: 99, t: T0 + 1000 },
      { verdict: 'lost', t: T0 + 2000 },
      { verdict: 'caught', species: 'Tuna', rarity: 'Rare', weightKg: 9.5, t: runStart + 1000 },
      { verdict: 'caught', species: 'Cod', rarity: 'Common', weightKg: 2, t: runStart + 2000 },
      { verdict: 'lost', t: runStart + 3000 },
    ],
  };
  const r = Receipt.summarize({ export: exportRun });
  assert.equal(r.attempts, 3, 'compact rows scope to the run, not the 250-row aggregate');
  assert.equal(r.catches, 2);
  assert.equal(r.losses, 1);
  assert.equal(r.bestCatch.species, 'Tuna', 'the best catch comes from this run');
  assert.equal(r.bestCatch.at, runStart + 1000);
  // The panel passes its own session start; the same compact rows must scope identically.
  const withSession = Receipt.summarize({
    export: exportRun,
    session: { startedAt: runStart, fishingMs: 3000, mode: 'timed', stopReason: 'duration' },
  });
  assert.equal(withSession.attempts, 3);
  assert.equal(withSession.catches, 2);
});

test('compact exportRun rows with v/t count catches and losses', () => {
  const runStart = T0 + 100000;
  const exportRun = {
    version: '3.9.117', profile: 'default',
    startedAt: iso(runStart), endedAt: iso(runStart + 3000),
    run: { attempts: 250, caught: 200, lost: 50, catchRate: 0.8 },
    attempts: [
      { id: 'old-1', n: 1, v: 'caught', sp: 'Old Fish', r: 'Legendary', t: T0 + 1000 },
      { id: 'old-2', n: 2, v: 'lost', t: T0 + 2000 },
      { id: 'new-1', n: 3, v: 'caught', sp: 'Whale Shark', r: 'Epic', t: runStart + 1000 },
      { id: 'new-2', n: 4, v: 'lost', t: runStart + 2000 },
      { id: 'new-3', n: 5, v: 'lost', t: runStart + 3000 },
    ],
  };
  const r = Receipt.summarize({
    export: exportRun,
    session: { startedAt: runStart, fishingMs: 3000, mode: 'flow', stopReason: 'hidden' },
  });
  assert.equal(r.attempts, 3, 'only rows at/after this run start');
  assert.equal(r.catches, 1);
  assert.equal(r.losses, 2);
  assert.ok(Math.abs(r.catchRate - 1 / 3) < 1e-4);
  assert.equal(r.bestCatch.species, 'Whale Shark');
  assert.equal(r.bestCatch.at, runStart + 1000);
});

test('untimed legacy rows still fall back to the export summary', () => {
  const r = Receipt.summarize({
    export: {
      startedAt: iso(T0), endedAt: iso(T0 + 2000),
      run: { attempts: 6, caught: 4, lost: 2, catchRate: 4 / 6 },
      attempts: [{ verdict: 'caught' }, { verdict: 'caught' }],
    },
    session: { startedAt: T0, fishingMs: 2000 },
  });
  assert.equal(r.attempts, 6, 'no wall clock on any row: keep the export summary');
  assert.equal(r.catches, 4);
  assert.equal(r.losses, 2);
});

test('a failed reload does not claim continuation when one record omits the flag', () => {
  const at = T0 + 5000;
  const explicit = Receipt.summarize(sample({
    reloads: [{ at: at, reason: 'detector-blind', outcome: 'reload-failed', continued: false }],
    events: [{ at: at, type: 'reload', reason: 'detector-blind', outcome: 'reload-failed' }],
  }));
  assert.equal(explicit.reloads[0].continued, false, 'the explicit record wins');
  const eventOnly = Receipt.summarize(sample({
    reloads: [],
    events: [{ at: at, type: 'reload', reason: 'refused', outcome: 'refused' }],
  }));
  assert.equal(eventOnly.reloads[0].continued, false, 'refused/failed infer no continuation');
});

test('a failed reload is one final event, not an optimistic duplicate', () => {
  const at = T0 + 5000;
  const r = Receipt.summarize(sample({
    reloads: [
      { at: at, reason: 'detector-blind', outcome: 'reloaded', continued: true },
      { at: at, reason: 'detector-blind', outcome: 'reload-failed', continued: false },
    ],
    events: [
      { at: at, type: 'reload', reason: 'detector-blind', outcome: 'reloaded', continued: true },
      { at: at, type: 'reload', reason: 'detector-blind', outcome: 'reload-failed', continued: false },
    ],
  }));
  assert.equal(r.reloadCount, 1);
  assert.equal(r.reloads[0].outcome, 'reload-failed');
  assert.equal(r.reloads[0].continued, false);
  assert.equal(r.events.filter((e) => e.type === 'reload').length, 1);
});

test('the stored shape never carries raw attempt rows', () => {
  const r = Receipt.summarize(sample());
  const json = Receipt.toJSON(r);
  const parsed = JSON.parse(json);
  assert.ok(parsed && parsed.startedAt);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed, 'attemptsRows'), false);
  assert.equal(Array.isArray(parsed.attemptRows), false);
  assert.equal(json.includes('"verdict"'), false);
  assert.equal(json.includes('"species":"Cod"'), false, 'best catch only, not every caught species');
});

test('upsert merges reloads by startedAt and keeps only five aggregates', () => {
  let list = [];
  for (let i = 0; i < 7; i++) {
    list = Receipt.upsert(list, Receipt.summarize(sample({ startedAt: T0 + i * 1000000 })));
  }
  assert.equal(list.length, 5);
  assert.deepEqual(list.map((r) => r.startedAt), [T0 + 6000000, T0 + 5000000, T0 + 4000000, T0 + 3000000, T0 + 2000000]);

  const first = Receipt.summarize(sample({ startedAt: T0 + 1000000 }));
  const again = Receipt.summarize(sample({
    startedAt: T0 + 1000000,
    endedAt: T0 + 1600000,
    session: { startedAt: T0 + 1000000, fishingMs: 900000, mode: 'timed', stopReason: 'duration' },
    events: [{ at: T0 + 1100000, type: 'pause', reason: 'focus', ms: 30000 }],
    reloads: [{ at: T0 + 1200000, reason: 'detector-blind', outcome: 'reloaded', continued: true }],
  }));
  const merged = Receipt.upsert([first], again);
  assert.equal(merged.length, 1, 'one run cannot create a second receipt across a reload');
  assert.equal(merged[0].startedAt, T0 + 1000000);
  assert.equal(merged[0].fishingMs, 900000);
  assert.equal(merged[0].pauseMs, 120000);
  assert.equal(merged[0].reloadCount, 2, 'both reload reasons survive the merge');
  assert.deepEqual(merged[0].reloads.map((r) => r.reason).sort(), ['detector-blind', 'result-missing']);
  assert.equal(merged[0].open, false);
});

test('a later draft cannot reopen a closed receipt', () => {
  const open = Receipt.summarize(sample({ open: true }));
  const closed = Receipt.summarize(sample({ open: false }));
  const merged = Receipt.merge(closed, open);
  assert.equal(merged.open, false);
});

test('malformed, missing and oversized stored values degrade to bounded lists', () => {
  assert.deepEqual(Receipt.normalizeList(null), []);
  assert.deepEqual(Receipt.normalizeList('not json'), []);
  assert.deepEqual(Receipt.normalizeList({ nope: true }), []);
  assert.deepEqual(Receipt.normalizeList([null, {}, { startedAt: 'x' }, sample({ startedAt: T0 })]).length, 1);
  const many = [];
  for (let i = 0; i < 20; i++) many.push(Receipt.summarize(sample({ startedAt: T0 + i * 1000000 })));
  assert.equal(Receipt.normalizeList(many).length, 5);
  assert.equal(Receipt.normalizeList(many, 2).length, 2);
});

test('the profile key is the documented bounded key', () => {
  assert.equal(Receipt.keyFor('default'), 'autofish:receipt:v1:default');
  assert.equal(Receipt.keyFor('Night Owl'), 'autofish:receipt:v1:Night Owl');
  assert.equal(Receipt.keyFor(''), 'autofish:receipt:v1:default');
});

test('a receipt with no attempts still records a stopped run', () => {
  const r = Receipt.summarize({
    session: { startedAt: T0, fishingMs: 1000, mode: 'flow', stopReason: 'user' },
    endedAt: T0 + 2000,
    run: { attempts: 0, caught: 0, lost: 0 },
  });
  assert.ok(r);
  assert.equal(r.attempts, 0);
  assert.equal(r.catchRate, null);
  assert.equal(r.bestCatch, null);
});
