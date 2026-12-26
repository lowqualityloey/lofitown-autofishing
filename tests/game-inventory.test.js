'use strict';
// Tests for src/game-inventory.js — the read-only Fish Inventory view (Milestone A).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Inv = require('../src/game-inventory.js');

// A tiny deterministic catalogue: three species spanning the sellable/protected tiers.
const CATALOG = {
  speciesInfo(name) {
    const table = {
      Sardine: { name: 'Sardine', base: 'Sardine', rarity: 'Common', minWeight: 1, maxWeight: 5, baseGold: 100, known: true },
      Tuna: { name: 'Tuna', base: 'Tuna', rarity: 'Uncommon', minWeight: 2, maxWeight: 10, baseGold: 50, known: true },
      Kraken: { name: 'Kraken', base: 'Kraken', rarity: 'Legendary', minWeight: 100, maxWeight: 200, baseGold: 800, known: true },
      "Pink Canny": { name: "Pink Canny", base: "Pink Canny", rarity: 'Legendary', minWeight: 50, maxWeight: 300, baseGold: 60, known: true },
      Betta: { name: 'Betta', base: 'Betta', rarity: 'Epic', minWeight: 1, maxWeight: 5, baseGold: 45, known: true },
      Shrimp: { name: 'Shrimp', base: 'Shrimp', rarity: 'Rare', minWeight: 1, maxWeight: 5, baseGold: 80, known: true }
    };
    return table[name] || { name, base: name, rarity: '', minWeight: 0, maxWeight: 0, baseGold: 0, known: false };
  }
};

const DAY = 86400000;
let nextId = 1000;
function fish(name, weight, opts) {
  const o = opts || {};
  const id = o.id !== undefined ? o.id : String(++nextId);
  return {
    id,
    name,
    weight,
    isShiny: !!o.shiny,
    isInAquarium: !!o.aquarium,
    isSold: !!o.sold,
    createdAt: o.at !== undefined ? o.at : Date.UTC(2026, 0, 1) + (Number.isFinite(+id) ? +id : nextId) * 1000,
    shardsSellPrice: o.shards || 0
  };
}
function snap(list, scope) {
  return { ok: true, scope: scope || 'u1', fish: Inv.normalizeInventory(list).fish, skipped: 0, truncated: 0 };
}

test('quality follows the game thresholds at every boundary', () => {
  const info = CATALOG.speciesInfo('Sardine'); // t=4, n=0.9
  assert.equal(Inv.qualityOf(info, 4.6), 'Pristine');
  assert.equal(Inv.qualityOf(info, 4.59), 'Exquisite');
  assert.equal(Inv.qualityOf(info, 3.7), 'Exquisite');
  assert.equal(Inv.qualityOf(info, 3.69), 'Impressive');
  assert.equal(Inv.qualityOf(info, 2.8), 'Impressive');
  assert.equal(Inv.qualityOf(info, 2.79), 'Fine');
  assert.equal(Inv.qualityOf(info, 1.9), 'Fine');
  assert.equal(Inv.qualityOf(info, 1.89), 'Decent');
  assert.equal(Inv.qualityOf(CATALOG.speciesInfo('Nope'), 1), 'Unknown');
  assert.equal(Inv.qualityOf(info, NaN), 'Unknown');
});

test('coins follow the game formula, shiny x50 and the three exceptions', () => {
  const sardine = CATALOG.speciesInfo('Sardine');
  assert.equal(Inv.goldOf(sardine, 1, false), 80);
  assert.equal(Inv.goldOf(sardine, 5, false), 150);
  assert.equal(Inv.goldOf(sardine, 0.5, false), 80);
  assert.equal(Inv.goldOf(sardine, 99, false), 150);
  assert.equal(Inv.goldOf(sardine, 3, false), 115);
  assert.equal(Inv.goldOf(sardine, 3, true), 5750);
  assert.equal(Inv.goldOf(CATALOG.speciesInfo('Pink Canny'), 300, true), 90);
  assert.equal(Inv.goldOf(CATALOG.speciesInfo('Pink Canny'), 50, false), 48);
  assert.equal(Inv.goldOf(sardine, NaN, false), null);
  assert.equal(Inv.goldOf(CATALOG.speciesInfo('Nope'), 1, false), null);
  assert.equal(Inv.goldOf({ known: true, minWeight: 2, maxWeight: 2, baseGold: 10 }, 2, false), 8);
});

test('analyze protects aquarium, sold, Epic+, kept qualities, shiny, shards, unknown and best copy', () => {
  const best = fish('Sardine', 4.99, { id: '20' });
  const second = fish('Sardine', 1.1, { id: '10' });
  const aqua = fish('Sardine', 0.5, { id: '30', aquarium: true });
  const epic = fish('Betta', 2.5, { id: '40' });
  const shiny = fish('Tuna', 3, { id: '50', shiny: true });
  const shard = fish('Tuna', 3, { id: '60', shards: 2 });
  const unknown = fish('Mystery Fish', 3, { id: '70' });
  const noWeight = fish('Tuna', 0, { id: '80' });
  const sold = fish('Tuna', 5, { id: '90', sold: true });
  const rows = Inv.analyze(snap([best, second, aqua, epic, shiny, shard, unknown, noWeight, sold]), null, CATALOG);
  const by = Object.fromEntries(rows.map(r => [r.key, r]));
  assert.ok(by['20'].protected && by['20'].reasons.includes('best'));
  assert.ok(!by['20'].reasons.includes('quality'), 'Common Pristine has no quality reason; the best-copy rule keeps it');
  assert.equal(by['10'].protected, false, 'a plain Common Decent non-best fish is sellable');
  assert.ok(!by['10'].reasons.includes('best'));
  assert.ok(by['30'].reasons.includes('aquarium'));
  assert.ok(by['30'].onDisplay, 'an aquarium fish can be on display');
  assert.ok(by['40'].reasons.includes('rarity'));
  assert.ok(by['50'].reasons.includes('shiny'));
  assert.ok(by['60'].reasons.includes('shards'));
  assert.deepEqual(by['70'].reasons.sort(), ['best', 'unknown']);
  assert.ok(by['80'].reasons.includes('unknown'));
  assert.equal(by['80'].coins, null);
  assert.deepEqual(by['90'].reasons, ['sold']);
  assert.equal(by['90'].protected, true, 'sold rows stay out of picks');
  // Best copy is the heaviest unsold copy across both sides, tie raw id ascending.
  const tieRows = Inv.analyze(snap([
    fish('Tuna', 5, { id: 'b' }),
    fish('Tuna', 5, { id: 'a' }),
    fish('Tuna', 4, { id: 'c' })
  ]), null, CATALOG);
  const tieBy = Object.fromEntries(tieRows.map(r => [r.key, r]));
  assert.ok(tieBy.a.reasons.includes('best'));
  assert.ok(!tieBy.b.reasons.includes('best'));
  assert.ok(!tieBy.c.reasons.includes('best'));
});

test('analyze memo reuses unchanged rows and refreshes on changes; no memo stays fresh', () => {
  const raw = [
    fish('Tuna', 5, { id: 'a' }),
    fish('Tuna', 1, { id: 'b' }),
    fish('Betta', 1, { id: 'e' }),
    fish('Sardine', 0, { id: 'n' })
  ];
  const memo = {};
  const first = Inv.analyze(snap(raw), null, CATALOG, memo);
  const same = Inv.analyze(snap(raw), null, CATALOG, memo);
  assert.equal(same, first, 'fresh normalized fish with the same values reuse the memo rows (NaN weight included)');

  const plainA = Inv.analyze(snap(raw), null, CATALOG);
  const plainB = Inv.analyze(snap(raw), null, CATALOG);
  assert.notEqual(plainB, plainA, 'without a memo every call returns fresh rows');
  plainA[0].coins = 999;
  const plainC = Inv.analyze(snap(raw), null, CATALOG);
  assert.notEqual(plainC[0].coins, 999, 'mutating rows without a memo never poisons later calls');

  let mutableRarity = 'Common';
  const mutableCatalog = { speciesInfo(name) {
    const info = CATALOG.speciesInfo(name);
    return name === 'Tuna' ? Object.assign({}, info, { rarity: mutableRarity }) : info;
  } };
  assert.equal(Inv.analyze(snap(raw), null, mutableCatalog)[0].rarity, 'Common');
  mutableRarity = 'Legendary';
  assert.equal(Inv.analyze(snap(raw), null, mutableCatalog)[0].rarity, 'Legendary', 'without a memo a mutated catalogue is read fresh');

  const sameArray = snap(raw);
  const cachedArray = Inv.analyze(sameArray, null, CATALOG, memo);
  sameArray.fish[1].isSold = true;
  const mutated = Inv.analyze(sameArray, null, CATALOG, memo);
  assert.notEqual(mutated, cachedArray, 'a same-array field change invalidates the memo rows');
  assert.equal(mutated.find(r => r.key === 'b').isSold, true);

  const changedRaw = raw.map(f => Object.assign({}, f, f.id === 'a' ? { weight: 6 } : {}));
  const changed = Inv.analyze(snap(changedRaw), null, CATALOG, memo);
  assert.notEqual(changed, cachedArray, 'a weight change invalidates the memo rows');
  assert.equal(changed.find(r => r.key === 'a').coins > cachedArray.find(r => r.key === 'a').coins, true);

  const allowEpic = Inv.analyze(snap(raw), Inv.rulesFromOverrides({ allowEpic: true }), CATALOG, memo);
  assert.notEqual(allowEpic, changed, 'a rules change invalidates the memo rows');
  assert.equal(allowEpic.find(r => r.key === 'e').rarity, 'Epic');
  assert.equal(allowEpic.find(r => r.key === 'e').protected, true, 'the best Epic is still kept');

  const otherCatalog = { speciesInfo(name) {
    const info = CATALOG.speciesInfo(name);
    return name === 'Tuna' ? Object.assign({}, info, { rarity: 'Rare' }) : info;
  } };
  const other = Inv.analyze(snap(raw), null, otherCatalog, memo);
  assert.notEqual(other, allowEpic, 'a new catalogue object invalidates the memo rows');
  assert.equal(other.find(r => r.key === 'a').rarity, 'Rare');
});

test('rarity-aware quality rules: Common/Uncommon sell any quality, Rare keeps Pristine and Exquisite', () => {
  const rows = Inv.analyze(snap([
    fish('Sardine', 4.99, { id: 'c-pristine' }),
    fish('Tuna', 9.5, { id: 'u-pristine' }),
    fish('Tuna', 2.5, { id: 'u-decent' }),
    fish('Shrimp', 4.99, { id: 'r-pristine' }),
    fish('Shrimp', 3.8, { id: 'r-exquisite' }),
    fish('Shrimp', 2.9, { id: 'r-impressive' }),
    fish('Shrimp', 2.0, { id: 'r-fine' }),
    fish('Shrimp', 1.2, { id: 'r-decent' })
  ]), Inv.rulesFromOverrides({ keepBest: false }), CATALOG);
  const by = Object.fromEntries(rows.map(r => [r.key, r]));
  for (const id of ['c-pristine', 'u-pristine', 'u-decent']) {
    assert.equal(by[id].protected, false, id + ' is sellable at Common/Uncommon regardless of quality');
    assert.ok(!by[id].reasons.includes('quality'), id + ' has no quality keep reason');
  }
  for (const id of ['r-pristine', 'r-exquisite']) {
    assert.ok(by[id].protected && by[id].reasons.includes('quality'), id + ' is kept at Rare');
  }
  for (const id of ['r-impressive', 'r-fine', 'r-decent']) {
    assert.equal(by[id].protected, false, id + ' is below the Rare top qualities and sellable');
    assert.ok(!by[id].reasons.includes('quality'));
  }
});

test('smart sell picks Common/Uncommon any quality and Rare below Pristine/Exquisite, excluding Shiny and kept fish, lowest coins first', () => {
  const raw = [
    fish('Sardine', 5, { id: 'c-best' }),              // Common Pristine, best copy -> kept
    fish('Sardine', 4.99, { id: 'c-pristine' }),       // Common Pristine, not best -> pick
    fish('Sardine', 1, { id: 'c-decent' }),            // Common Decent -> pick
    fish('Sardine', 4, { id: 'c-shiny', shiny: true }),// Common Exquisite Shiny -> kept by shiny
    fish('Tuna', 9.5, { id: 'u-best' }),               // Uncommon Pristine, best Tuna -> kept
    fish('Tuna', 5.7, { id: 'u-impressive' }),         // Uncommon Impressive -> pick
    fish('Tuna', 2.5, { id: 'u-decent' }),             // Uncommon Decent -> pick
    fish('Tuna', 5.7, { id: 'u-shiny', shiny: true }), // Shiny -> kept
    fish('Tuna', 2.5, { id: 'u-shards', shards: 1 }),  // Shards -> kept
    fish('Tuna', 2.5, { id: 'u-aq', aquarium: true }), // aquarium -> kept
    fish('Tuna', 2.5, { id: 'u-sold', sold: true }),   // sold -> out
    fish('Shrimp', 5, { id: 'r-best' }),               // Rare Pristine, best -> kept
    fish('Shrimp', 4.99, { id: 'r-pristine' }),        // Rare Pristine -> kept by quality
    fish('Shrimp', 3.8, { id: 'r-exquisite' }),        // Rare Exquisite -> kept by quality
    fish('Shrimp', 2.9, { id: 'r-impressive' }),       // Rare Impressive -> pick
    fish('Shrimp', 2.0, { id: 'r-fine' }),             // Rare Fine -> pick
    fish('Shrimp', 1.2, { id: 'r-decent' }),           // Rare Decent -> pick
    fish('Shrimp', 4.0, { id: 'r-shiny', shiny: true }), // Rare Exquisite Shiny -> kept
    fish('Betta', 2.0, { id: 'e-fine' }),              // Epic -> kept by rarity
    fish('Kraken', 150, { id: 'k1' })                  // Legendary -> kept
  ];
  const rows = Inv.analyze(snap(raw), null, CATALOG);
  const byKey = Object.fromEntries(rows.map(r => [r.key, r]));
  const plan = Inv.smartSellPlan(rows, null);
  const selected = new Set(plan.picks);
  const expected = ['c-pristine', 'c-decent', 'u-impressive', 'u-decent', 'r-impressive', 'r-fine', 'r-decent'];
  assert.deepEqual([...selected].sort(), expected.slice().sort(), 'Common/Uncommon any quality; Rare Impressive/Fine/Decent only');
  for (const id of ['c-best', 'c-shiny', 'u-best', 'u-shiny', 'u-shards', 'u-aq', 'u-sold', 'r-best', 'r-pristine', 'r-exquisite', 'r-shiny', 'e-fine', 'k1']) {
    assert.ok(!selected.has(id), id + ' stays out of smart-sell picks');
  }
  const pickCoins = plan.picks.map(k => byKey[k].coins);
  assert.deepEqual(pickCoins, pickCoins.slice().sort((a, b) => a - b), 'picks are sorted lowest coins first');
  assert.equal(plan.count, expected.length);
  assert.equal(plan.coins, plan.picks.reduce((s, k) => s + byKey[k].coins, 0));
  // The Epic override keeps fail-closed gates for everything else, including top qualities.
  const rules = Inv.rulesFromOverrides({ allowEpic: true });
  assert.ok(!rules.protectRarities.includes('Epic'));
  assert.deepEqual(rules.allowRarities, ['Epic']);
  const withEpic = Inv.analyze(snap([
    fish('Betta', 4.0, { id: 'e-best' }),       // Epic Exquisite, best -> kept
    fish('Betta', 2.0, { id: 'e-fine' }),       // Epic Fine, non-best -> pick
    fish('Betta', 2.9, { id: 'e-impressive' })  // Epic Impressive, non-best -> kept by quality
  ]), rules, CATALOG);
  const byEpic = Object.fromEntries(withEpic.map(r => [r.key, r]));
  assert.ok(byEpic['e-best'].reasons.includes('best'));
  assert.ok(byEpic['e-impressive'].reasons.includes('quality'), 'Impressive stays kept on an allowed Epic');
  const epicPlan = Inv.smartSellPlan(withEpic, rules);
  assert.deepEqual(epicPlan.picks, ['e-fine'], 'only a non-best lower-quality Epic becomes eligible');
  // Best-copy override off lets the heaviest copy go too.
  const noBest = Inv.rulesFromOverrides({ allowEpic: true, keepBest: false });
  const pickAll = Inv.smartSellPlan(Inv.analyze(snap([fish('Betta', 2.0, { id: 'e1' })]), noBest, CATALOG), noBest);
  assert.deepEqual(pickAll.picks, ['e1']);
  // Shiny is protected by default and becomes eligible only when explicitly allowed.
  const allowShiny = Inv.rulesFromOverrides({ allowShiny: true, keepBest: false });
  const shinyPlan = Inv.smartSellPlan(Inv.analyze(snap([fish('Sardine', 1, { id: 's1', shiny: true })]), allowShiny, CATALOG), allowShiny);
  assert.deepEqual(shinyPlan.picks, ['s1'], 'Allow Shiny explicitly lets a Shiny pick through');
});

test('filter and sort: AND filters, unknown values last, tie-break name then key', () => {
  const rows = Inv.analyze(snap([
    fish('Sardine', 4.8, { id: '1', shiny: true }), // Pristine, Common, shiny
    fish('Sardine', 1, { id: '2', shards: 3 }),     // Decent, Common, shards, best? (1.0 vs 4.8 -> 1 is not best)
    fish('Tuna', 3, { id: '3' }),                   // Decent, Uncommon
    fish('Tuna', 3, { id: '4', aquarium: true }),   // aquarium copy
    fish('Mystery', 3, { id: '5' }),                // Unknown, protected
    fish('Tuna', 3, { id: '6', sold: true })
  ]), null, CATALOG);
  assert.deepEqual(Inv.filterRows(rows, { view: 'inventory' }).map(r => r.key).sort(), ['1', '2', '3', '5']);
  assert.deepEqual(Inv.filterRows(rows, { view: 'aquarium' }).map(r => r.key), ['4']);
  assert.deepEqual(Inv.filterRows(rows, { view: 'inventory', query: '  TUNA ' }).map(r => r.key), ['3']);
  assert.deepEqual(Inv.filterRows(rows, { view: 'inventory', shinyOnly: true }).map(r => r.key), ['1']);
  assert.deepEqual(Inv.filterRows(rows, { view: 'inventory', shardsOnly: true }).map(r => r.key), ['2']);
  assert.deepEqual(Inv.filterRows(rows, { view: 'inventory', keptOnly: true }).map(r => r.key).sort(), ['1', '2', '3', '5']);
  assert.deepEqual(Inv.filterRows(rows, { view: 'inventory', rarities: ['Uncommon'], qualities: ['Decent'] }).map(r => r.key), ['3']);
  assert.deepEqual(Inv.filterRows(rows, { view: 'inventory', rarities: ['Rare'], qualities: ['Decent'] }), []);
  // Unknown coins/quality/rarity stay last in both directions.
  const desc = Inv.sortRows(rows, 'value', 'desc');
  assert.equal(desc[desc.length - 1].key, '5');
  const asc = Inv.sortRows(rows, 'value', 'asc');
  assert.equal(asc[asc.length - 1].key, '5');
  const byQualityAsc = Inv.sortRows(rows, 'quality', 'asc');
  assert.equal(byQualityAsc[byQualityAsc.length - 1].key, '5');
  // Tie-break: name, then key.
  const ties = Inv.analyze(snap([
    fish('Tuna', 3, { id: 'b' }),
    fish('Sardine', 1, { id: 'z' }),
    fish('Tuna', 3, { id: 'a' })
  ]), null, CATALOG);
  const sorted = Inv.sortRows(ties, 'weight', 'asc');
  assert.deepEqual(sorted.map(r => r.key), ['z', 'a', 'b']);
});

test('aquarium on-display is the top 50 by coins, then date desc, then raw id asc', () => {
  const list = [];
  // 40 fish at 1000 coins with different dates and ids, plus 15 heavier fish at 5000 coins.
  for (let i = 0; i < 40; i++) list.push(fish('Sardine', 5, { id: 'a' + String(i).padStart(2, '0'), aquarium: true, at: 1000 + i }));
  for (let i = 0; i < 15; i++) list.push(fish('Sardine', 5, { id: 'z' + String(i).padStart(2, '0'), aquarium: true, at: 500 + i, shiny: true, sold: i === 0 }));
  list.push(fish('Sardine', 5, { id: 'inv', at: 9999 }));
  const normalized = Inv.normalizeInventory(list).fish;
  const ids = Inv.aquariumDisplayIds(normalized, CATALOG);
  assert.equal(ids.length, 50);
  const first = normalized.find(f => String(f.id) === ids[0]);
  assert.ok(first && first.isShiny, 'highest-value aquarium fish first');
  assert.ok(!ids.includes('z00'), 'sold fish never display');
  assert.ok(!ids.includes('inv'), 'inventory fish never display');
  const rows = Inv.analyze(snap(list), null, CATALOG);
  assert.equal(rows.filter(r => r.onDisplay).length, 50);
  // Ties: money desc, date desc, id asc.
  const tie = [
    { id: 'b', name: 'Sardine', weight: 5, isShiny: false, isInAquarium: true, isSold: false, createdAt: 100, shardsSellPrice: 0 },
    { id: 'a', name: 'Sardine', weight: 5, isShiny: false, isInAquarium: true, isSold: false, createdAt: 100, shardsSellPrice: 0 },
    { id: 'c', name: 'Sardine', weight: 5, isShiny: false, isInAquarium: true, isSold: false, createdAt: 200, shardsSellPrice: 0 }
  ];
  assert.deepEqual(Inv.aquariumDisplayIds(tie, CATALOG), ['c', 'a', 'b']);
});

test('gameOrder matches the game comparator for all five modes, both directions and ties', () => {
  const raw = [
    { id: 't1', name: 'Tuna', weight: 5, isShiny: false, isInAquarium: false, isSold: false, createdAt: 300, shardsSellPrice: 0 },
    { id: 't2', name: 'Tuna', weight: 5, isShiny: false, isInAquarium: false, isSold: false, createdAt: 300, shardsSellPrice: 0 },
    { id: 's1', name: 'Sardine', weight: 1, isShiny: false, isInAquarium: false, isSold: false, createdAt: 100, shardsSellPrice: 0 },
    { id: 'k1', name: 'Kraken', weight: 150, isShiny: false, isInAquarium: false, isSold: false, createdAt: 200, shardsSellPrice: 0 },
    { id: 'a1', name: 'Tuna', weight: 5, isShiny: false, isInAquarium: true, isSold: false, createdAt: 400, shardsSellPrice: 0 },
    { id: 'x1', name: 'Tuna', weight: 5, isShiny: false, isInAquarium: false, isSold: true, createdAt: 500, shardsSellPrice: 0 }
  ];
  const fishList = Inv.normalizeInventory(raw).fish;
  const ids = (mode, dir, view) => Inv.gameOrder(fishList, view || 'inventory', mode, dir, CATALOG).map(f => String(f.id));
  assert.deepEqual(ids('money', 'desc'), ['k1', 's1', 't1', 't2'], 'money desc: Kraken 920, Sardine 80, then Tuna 53 tie by date desc then id asc');
  assert.deepEqual(ids('money', 'asc').slice(-3), ['t2', 's1', 'k1'], 'money asc puts the highest value last');
  assert.deepEqual(ids('weight', 'desc'), ['k1', 't1', 't2', 's1']);
  assert.deepEqual(ids('weight', 'asc'), ['s1', 't1', 't2', 'k1']);
  assert.deepEqual(ids('rarity', 'desc'), ['k1', 't1', 't2', 's1'], 'rarity desc: Legendary, Uncommon tie by date desc then id asc, Common');
  assert.deepEqual(ids('rarity', 'asc'), ['s1', 't1', 't2', 'k1']);
  assert.deepEqual(ids('date', 'desc'), ['t1', 't2', 'k1', 's1']);
  assert.deepEqual(ids('date', 'asc'), ['s1', 'k1', 't1', 't2'], 'date asc ties by date desc then id asc');
  assert.deepEqual(ids('alphabetical', 'asc'), ['k1', 's1', 't1', 't2']);
  assert.deepEqual(ids('alphabetical', 'desc'), ['t1', 't2', 's1', 'k1']);
  assert.deepEqual(ids(undefined, undefined), ['t1', 't2', 'k1', 's1'], 'default mode is date desc');
  assert.deepEqual(ids('bogus', 'bogus'), ['t1', 't2', 'k1', 's1']);
  assert.deepEqual(ids('money', 'desc', 'aquarium'), ['a1']);
  assert.ok(!ids('money', 'desc').includes('x1'), 'sold rows are filtered out');
});

test('readCache: scope checks, normalization, skips, malformed and no-inventory', () => {
  const makeClient = (queries) => ({
    getQueryData: () => undefined,
    getQueryCache: () => ({ getAll: () => queries })
  });
  const q = (key, data) => ({ queryKey: key, state: { data, dataUpdatedAt: 5 } });
  const rows = [
    { id: '1', name: 'Sardine', weight: 2, isShiny: false, isInAquarium: false, isSold: false, createdAt: '2026-01-02T00:00:00.000Z', shardsSellPrice: 0 },
    { id: '2', name: '  Tuna  ', weight: -1, isShiny: 1, isInAquarium: true, isSold: 0, createdAt: 'nope', shardsSellPrice: -4 },
    { id: null, name: 'Sardine' },
    { id: '3', name: '   ' },
    null
  ];
  const ok = Inv.readCache(makeClient([q(['fishInventory', 'u1'], rows)]));
  assert.equal(ok.ok, true);
  assert.equal(ok.scope, 'u1');
  assert.equal(ok.fish.length, 2);
  assert.equal(ok.skipped, 3);
  assert.equal(ok.truncated, 0);
  assert.equal(ok.fish[0].createdAt, Date.parse('2026-01-02T00:00:00.000Z'));
  assert.equal(ok.fish[1].name, 'Tuna');
  assert.ok(Number.isNaN(ok.fish[1].weight));
  assert.equal(ok.fish[1].isShiny, false, 'only literal true counts');
  assert.equal(ok.fish[1].isInAquarium, true);
  assert.equal(ok.fish[1].shardsSellPrice, 0);
  assert.equal(ok.fish[1].createdAt, 0);
  // Two accounts across inventory and another account-bearing query -> conflict, no rows.
  const conflict = Inv.readCache(makeClient([
    q(['fishInventory', 'u1'], rows),
    q(['aquarium', 'u2', 'room'], [])
  ]));
  assert.deepEqual(conflict, { ok: false, reason: 'account-conflict' });
  // Same id on both keys is one account.
  const same = Inv.readCache(makeClient([
    q(['fishInventory', 'u1'], rows),
    q(['aquarium', 'u1', 'room'], []),
    q(['burrow-preview', JSON.stringify(['u1', 'x']), 'y'], [])
  ]));
  assert.equal(same.ok, true);
  // No inventory key at all -> no-inventory (other keys do not substitute).
  assert.deepEqual(Inv.readCache(makeClient([q(['fishingJournal', 'u1'], {})])), { ok: false, reason: 'no-inventory' });
  assert.deepEqual(Inv.readCache(makeClient([q(['fishInventory', 'u1'], { not: 'array' })])), { ok: false, reason: 'no-inventory' });
  // Rows exist but none survive -> malformed.
  assert.deepEqual(Inv.readCache(makeClient([q(['fishInventory', 'u1'], [{ id: '1', name: '' }])])), { ok: false, reason: 'malformed' });
  // No key scope at all -> account-conflict (cannot prove one account).
  assert.deepEqual(Inv.readCache(makeClient([q(['fishInventory'], rows)])), { ok: false, reason: 'account-conflict' });
  assert.deepEqual(Inv.readCache(null), { ok: false, reason: 'no-client' });
  // Newest dataUpdatedAt wins when two inventory entries exist for the same account.
  const newer = Inv.readCache(makeClient([
    q(['fishInventory', 'u1'], [rows[0]]),
    { queryKey: ['fishInventory', 'u1'], state: { data: rows, dataUpdatedAt: 9 } }
  ]));
  assert.equal(newer.fish.length, 2);
});

test('createReader uses the journal findQueryClient and keeps no cached rows', () => {
  let data = [{ id: '1', name: 'Sardine', weight: 2 }];
  const client = { getQueryData: () => undefined, getQueryCache: () => ({ getAll: () => [{ queryKey: ['fishInventory', 'u1'], state: { data: data, dataUpdatedAt: 1 } }] }) };
  const journal = { findQueryClient: () => client };
  const reader = Inv.createReader({}, {}, journal);
  assert.equal(reader.read().fish.length, 1);
  data = data.concat([{ id: '2', name: 'Tuna', weight: 3 }]);
  assert.equal(reader.read().fish.length, 2, 'every read is fresh');
  assert.deepEqual(Inv.createReader({}, {}, { findQueryClient: () => null }).read(), { ok: false, reason: 'no-client' });
  assert.deepEqual(Inv.createReader({}, {}, null, null).read(), { ok: false, reason: 'no-client' });
});

test('createdAt fast parse matches Date.parse for canonical ISO and falls back for other strings', () => {
  const samples = [
    '2026-01-01T00:00:00.000Z', '2026-12-31T23:59:59.999Z', '1970-01-01T00:00:00.000Z',
    '0100-01-01T00:00:00.000Z', '0999-12-31T23:59:59.999Z', '9999-12-31T23:59:59.999Z',
    '2026-02-29T00:00:00.000Z', '2026-02-31T00:00:00.000Z', '2026-04-31T00:00:00.000Z',
    '2026-13-01T00:00:00.000Z', '2026-00-01T00:00:00.000Z', '2026-01-32T00:00:00.000Z',
    '2026-01-01T24:00:00.000Z', '2026-01-01T00:60:00.000Z', '2026-01-01T00:00:60.000Z',
    '0000-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000+00:00', '2026-01-01T00:00:00.000z',
    '2026-1-01T00:00:00.000Z', '2026-0a-01T00:00:00.000Z', '2026-01-01T00:00:00.000:',
    '2026-01-01T00:00:00.00Z', 'not a date', ' 2026-01-01T00:00:00.000Z'
  ];
  for (const s of samples) {
    const row = Inv.normalizeFish({ id: '1', name: 'Sardine', weight: 2, createdAt: s });
    const parsed = Date.parse(s);
    assert.equal(row.createdAt, Number.isFinite(parsed) ? parsed : 0, s);
  }
  for (const bad of [Number.NaN, Infinity, -Infinity, 'nope', null, undefined, {}]) {
    const row = Inv.normalizeFish({ id: '1', name: 'Sardine', weight: 2, createdAt: bad });
    assert.equal(row.createdAt, 0, 'invalid createdAt falls back to 0: ' + String(bad));
  }
  assert.equal(Inv.normalizeFish({ id: '1', name: 'Sardine', weight: 2, createdAt: 1234 }).createdAt, 1234);
  const pad = (n, w) => String(n).padStart(w, '0');
  for (const y of [100, 400, 1900, 2000, 2026, 9999]) {
    for (let mo = 1; mo <= 12; mo++) {
      for (const d of [1, 28, 29, 30, 31]) {
        const s = pad(y, 4) + '-' + pad(mo, 2) + '-' + pad(d, 2) + 'T23:59:59.999Z';
        const row = Inv.normalizeFish({ id: '1', name: 'Sardine', weight: 2, createdAt: s });
        assert.equal(row.createdAt, Date.parse(s), s);
      }
    }
  }
});

test('normalizeRules and normalizeInventory bound input', () => {
  const rules = Inv.normalizeRules({ protectRarities: ['Epic', 7], protectShiny: 'yes', allowRarities: ['Epic'] });
  assert.deepEqual(rules.protectRarities, ['Epic']);
  assert.equal(rules.protectShiny, true, 'non-boolean keeps the default');
  assert.deepEqual(rules.allowRarities, ['Epic']);
  assert.equal(Inv.MAX_ROWS, 50000, 'cap raised from the spec draft after the live 26,398-fish account');
  assert.equal(Inv.AQUARIUM_DISPLAY_CAP, 50);
  assert.deepEqual(Inv.SHINY_NO_MULTIPLIER, ["Marlin's Boot", 'Lofee Bean Can', 'Pink Canny']);
});

test('source guard: no network, token or storage access in the inventory module', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'game-inventory.js'), 'utf8');
  for (const bad of ['fetch(', 'XMLHttpRequest', 'accessToken', 'Authorization', 'localStorage', 'sessionStorage', 'document.cookie']) {
    assert.ok(!src.includes(bad), 'must not contain ' + bad);
  }
});
