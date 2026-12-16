'use strict';
/*
 * species.test.js — the 3.9.99 completion projection over the existing catalogue and ledger.
 *
 * These are pure: no DOM, no storage, no receipt module. The panel tests cover the row; this file
 * pins the semantics that make the row honest (variants, aliases, unknown names, and first-seen).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const Ledger = require('../src/ledger.js');

const T0 = 1_765_000_000_000;
const catchOf = (species, rarity, weight) =>
  Ledger.describeCatch({ species, rarity: rarity || '', weight: weight || '', value: '' });

function bookWith(entries) {
  const book = Ledger.emptyLog(T0);
  for (const e of entries) Ledger.addToLog(book, catchOf(e.species, e.rarity, e.weight), e.at);
  return book;
}

test('an empty ledger is 0/232 with every catalogue name missing', () => {
  const c = Ledger.speciesCompletion(Ledger.emptyLog(T0));
  assert.equal(c.caught, 0);
  assert.equal(c.total, 232);
  assert.equal(c.pct, 0);
  assert.equal(c.missing.length, 232);
  assert.deepEqual(c.caughtSpecies, []);
  assert.deepEqual(c.variants, { shiny: 0, golden: 0 });
  assert.equal(c.unknown, 0);
  assert.deepEqual(c.byRarity.map((t) => [t.rarity, t.total]), [
    ['Common', 43], ['Uncommon', 41], ['Rare', 39], ['Epic', 45],
    ['Legendary', 42], ['Secret', 10], ['Halloween', 6], ['Christmas', 6],
  ]);
  assert.equal(c.byRarity.reduce((n, t) => n + t.total, 0), 232);
  assert.equal(c.byRarity.reduce((n, t) => n + t.caught, 0), 0);
  assert.equal(c.byRarity.every((t) => t.pct === 0), true);
});

test('a base catch, its variants and a second base count as unique species', () => {
  const book = bookWith([
    { species: 'Tuna', at: T0 + 1000 },
    { species: 'Shiny Tuna', at: T0 + 2000 },
    { species: 'Golden Tuna', at: T0 + 3000 },
    { species: 'Blobfish', at: T0 + 4000 },
  ]);
  const c = Ledger.speciesCompletion(book);
  assert.equal(c.caught, 2);
  assert.equal(c.missing.length, 230);
  assert.equal(c.missing.includes('Tuna'), false);
  assert.equal(c.missing.includes('Blobfish'), false);
  const tuna = c.caughtSpecies.find((s) => s.name === 'Tuna');
  assert.equal(tuna.n, 3);
  assert.equal(tuna.first, T0 + 1000);
  assert.equal(tuna.variants, 2);
  assert.equal(c.variants.shiny, 1);
  assert.equal(c.variants.golden, 1);
  const uncommon = c.byRarity.find((t) => t.rarity === 'Uncommon');
  assert.equal(uncommon.caught, 1, 'Tuna is Uncommon');
  assert.equal(c.caughtSpecies.reduce((n, s) => n + s.n, 0), 4);
});

test('display aliases resolve to the catalogue rows they rename', () => {
  assert.equal(Ledger.canonicalSpecies('Shiny Tuna'), 'Tuna');
  assert.equal(Ledger.canonicalSpecies('Golden Canny'), 'Pink Canny');
  assert.equal(Ledger.canonicalSpecies('Pharaoh Cuttlefish'), 'Pharooh Cuddlefish');
  assert.equal(Ledger.canonicalSpecies('Shiny Pharaoh Cuttlefish'), 'Pharooh Cuddlefish');
  assert.equal(Ledger.canonicalSpecies('Golden Shiner'), 'Golden Shiner');
  assert.equal(Ledger.canonicalSpecies('Golden Goldfish'), 'Golden Goldfish');
  assert.equal(Ledger.canonicalSpecies('Mystery Fish'), null);
  assert.equal(Ledger.canonicalSpecies(''), null);

  const c = Ledger.speciesCompletion(bookWith([
    { species: 'Golden Canny', at: T0 + 1000 },
    { species: 'Pharaoh Cuttlefish', at: T0 + 2000 },
    { species: 'Golden Shiner', at: T0 + 3000 },
    { species: 'Golden Goldfish', at: T0 + 4000 },
  ]));
  assert.equal(c.caught, 4);
  assert.equal(c.missing.includes('Pink Canny'), false);
  assert.equal(c.missing.includes('Pharooh Cuddlefish'), false);
  assert.equal(c.missing.includes('Golden Shiner'), false);
  assert.equal(c.missing.includes('Golden Goldfish'), false);
  assert.equal(c.caughtSpecies.find((s) => s.name === 'Pink Canny').first, T0 + 1000);
});

test('unknown catches stay outside the 232 and are counted separately', () => {
  const book = bookWith([
    { species: 'Tuna', at: T0 + 1000 },
    { species: 'Mystery Fish', at: T0 + 2000 },
    { species: 'Mystery Fish', at: T0 + 3000 },
  ]);
  const c = Ledger.speciesCompletion(book);
  assert.equal(c.caught, 1);
  assert.equal(c.missing.length, 231);
  assert.equal(c.unknown, 2);
  assert.equal(c.missing.includes('Mystery Fish'), false);
  assert.equal(c.caughtSpecies.some((s) => s.name === 'Mystery Fish'), false);
});

test('a malformed zero or negative count is not a phantom caught species', () => {
  const book = Ledger.emptyLog(T0);
  book.species.Tuna = { n: 0, first: T0, last: T0, best: null, bestAt: null, shiny: false, rarity: 'Uncommon', derived: false };
  book.species.Blobfish = { n: -2, first: T0, last: T0, best: null, bestAt: null, shiny: false, rarity: 'Rare', derived: false };
  book.species['Mystery Fish'] = { n: -1, first: T0, last: T0, best: null, bestAt: null, shiny: false, rarity: 'Unknown', derived: false };
  const c = Ledger.speciesCompletion(book);
  assert.equal(c.caught, 0);
  assert.equal(c.missing.length, 232);
  assert.equal(c.unknown, 0);
  assert.deepEqual(c.caughtSpecies, []);
});

test('completion never mutates the ledger it reads', () => {
  const book = bookWith([{ species: 'Tuna', at: T0 + 1000 }, { species: 'Mystery Fish', at: T0 + 2000 }]);
  const before = JSON.stringify(book);
  Ledger.speciesCompletion(book);
  assert.equal(JSON.stringify(book), before);
});

test('new-since uses the earliest first-seen across a base and its variants', () => {
  const book = bookWith([
    { species: 'Tuna', at: T0 + 1000 },
    { species: 'Shiny Tuna', at: T0 + 6000 },
    { species: 'Blobfish', at: T0 + 5000 },
  ]);
  const c = Ledger.speciesCompletion(book);
  assert.equal(Ledger.speciesNewSince(c, T0 + 5000), 1, 'Blobfish at the boundary; Tuna is old');
  assert.equal(Ledger.speciesNewSince(c, T0 + 5001), 0, 'Blobfish predates a later boundary');
  assert.equal(Ledger.speciesNewSince(c, T0 + 6000), 0, 'a new variant does not make an old base new');
  assert.equal(Ledger.speciesNewSince(c, T0 + 1000), 2, 'both bases are at/after their earliest catches');

  // An old variant and a later base catch: the base's earliest first-seen is old.
  book.species.Tuna.first = T0 + 5000;
  book.species['Shiny Tuna'].first = T0 + 1000;
  const oldVariant = Ledger.speciesCompletion(book);
  assert.equal(Ledger.speciesNewSince(oldVariant, T0 + 5000), 1, 'only Blobfish is new');
});

test('a closed receipt end excludes species first seen after the run', () => {
  const book = bookWith([
    { species: 'Blobfish', at: T0 + 1500 },
    { species: 'Tuna', at: T0 + 3000 },
  ]);
  const c = Ledger.speciesCompletion(book);
  assert.equal(Ledger.speciesNewSince(c, T0 + 1000, T0 + 2000), 1, 'only Blobfish is inside the closed run');
  assert.equal(Ledger.speciesNewSince(c, T0 + 1000, T0 + 500), null, 'an end before the start is not a claim');
  assert.equal(Ledger.speciesNewSince(c, T0 + 1000, 'bad'), null);
});

test('an invalid boundary or malformed first-seen is not a zero claim', () => {
  const c = Ledger.speciesCompletion(bookWith([{ species: 'Tuna', at: T0 + 1000 }]));
  assert.equal(Ledger.speciesNewSince(c, null), null);
  assert.equal(Ledger.speciesNewSince(c, 0), null);
  assert.equal(Ledger.speciesNewSince(c, 'nope'), null);
  assert.equal(Ledger.speciesNewSince(null, T0), null);
  const book = bookWith([{ species: 'Blobfish', at: T0 + 1000 }]);
  book.species.Blobfish.first = null;
  assert.equal(Ledger.speciesNewSince(Ledger.speciesCompletion(book), T0), 0, 'an untimed catch is not claimed as new');
});

test('location and event groups partition the catalogue with the game memberships', () => {
  const groups = Ledger.SPECIES_GROUPS;
  assert.ok(Array.isArray(groups), 'group metadata is exported');
  assert.deepEqual(groups.map((g) => [g.id, g.kind, g.label, g.names.length]), [
    ['pier', 'location', 'Fishing Pier', 58],
    ['swamp', 'location', 'Swamp', 61],
    ['volcano', 'location', 'Volcano', 51],
    ['arctic', 'location', 'Arctic', 46],
    ['halloween', 'event', 'Halloween', 6],
    ['christmas', 'event', 'Christmas', 6],
    ['shared', 'other', 'Shared Betta', 1],
    ['special', 'other', 'Special', 3],
  ]);
  const catalogue = new Set(Ledger.SPECIES.map((row) => row[0]));
  const seen = new Map();
  for (const group of groups) {
    for (const name of group.names) {
      assert.ok(catalogue.has(name), group.id + ' member ' + name + ' is in the catalogue');
      assert.equal(seen.has(name), false, name + ' belongs to one group only');
      seen.set(name, group.id);
    }
  }
  assert.equal(seen.size, 232, 'groups cover the whole catalogue');
  for (const name of catalogue) assert.ok(seen.has(name), name + ' has a group');
  assert.deepEqual(groups.find((g) => g.id === 'halloween').names.slice().sort(), [
    'Bobbit Worm', 'Nessie', 'Siren', 'Skeleton Fish', 'The Great Angler', 'Vampire Squid',
  ]);
  assert.deepEqual(groups.find((g) => g.id === 'shared').names, ['Betta']);
  assert.deepEqual(groups.find((g) => g.id === 'special').names.slice().sort(), [
    'Lofee Bean Can', "Marlin's Boot", 'Pink Canny',
  ]);
});

test('completion groups carry per-location totals and catalogue-order missing names', () => {
  const order = new Map(Ledger.SPECIES.map((row, i) => [row[0], i]));
  const empty = Ledger.speciesCompletion(Ledger.emptyLog(T0));
  assert.equal(empty.groups.length, 8);
  assert.deepEqual(empty.groups.map((g) => [g.id, g.total, g.caught, g.pct, g.missing.length]), [
    ['pier', 58, 0, 0, 58],
    ['swamp', 61, 0, 0, 61],
    ['volcano', 51, 0, 0, 51],
    ['arctic', 46, 0, 0, 46],
    ['halloween', 6, 0, 0, 6],
    ['christmas', 6, 0, 0, 6],
    ['shared', 1, 0, 0, 1],
    ['special', 3, 0, 0, 3],
  ]);
  for (const group of empty.groups) {
    const names = Ledger.SPECIES_GROUPS.find((g) => g.id === group.id).names;
    assert.deepEqual(group.missing, names.slice().sort((a, b) => order.get(a) - order.get(b)), group.id + ' missing uses catalogue order');
  }
  assert.equal(empty.groups.reduce((n, g) => n + g.total, 0), 232);
  assert.equal(empty.groups.reduce((n, g) => n + g.caught, 0), 0);
  assert.equal(empty.groups.reduce((n, g) => n + g.missing.length, 0), 232);
});

test('group completion counts variants and aliases once and keeps the group sums honest', () => {
  const c = Ledger.speciesCompletion(bookWith([
    { species: 'Tuna', at: T0 + 1000 },
    { species: 'Shiny Tuna', at: T0 + 2000 },
    { species: 'Blobfish', at: T0 + 3000 },
    { species: 'Betta', at: T0 + 4000 },
    { species: 'Vampire Squid', at: T0 + 5000 },
    { species: 'Golden Canny', at: T0 + 6000 },
    { species: 'Mystery Fish', at: T0 + 7000 },
  ]));
  const byId = {};
  for (const g of c.groups) byId[g.id] = g;
  assert.equal(byId.pier.caught, 2, 'Tuna, Shiny Tuna and Blobfish are two Pier species');
  assert.equal(byId.pier.total, 58);
  assert.equal(byId.pier.pct, 3.4);
  assert.equal(byId.pier.missing.includes('Tuna'), false);
  assert.equal(byId.pier.missing.includes('Blobfish'), false);
  assert.equal(byId.swamp.caught, 0);
  assert.equal(byId.volcano.caught, 0);
  assert.equal(byId.arctic.caught, 0);
  assert.equal(byId.halloween.caught, 1);
  assert.equal(byId.halloween.missing.includes('Vampire Squid'), false);
  assert.equal(byId.christmas.caught, 0);
  assert.equal(byId.shared.caught, 1);
  assert.equal(byId.shared.pct, 100);
  assert.equal(byId.shared.missing.length, 0);
  assert.equal(byId.special.caught, 1, 'Golden Canny resolves to Pink Canny');
  assert.equal(byId.special.missing.includes('Pink Canny'), false);
  assert.equal(byId.special.pct, 33.3);
  assert.equal(c.unknown, 1, 'Mystery Fish stays outside every group');
  assert.equal(c.caught, 5);
  assert.equal(c.missing.length, 227);
  assert.equal(c.groups.reduce((n, g) => n + g.total, 0), c.total);
  assert.equal(c.groups.reduce((n, g) => n + g.caught, 0), c.caught);
  assert.equal(c.groups.reduce((n, g) => n + g.missing.length, 0), c.missing.length);
});

test('game-collection completion mirrors the 232 catalogue and its groups', () => {
  const missing = new Set([
    'Ignis Cephalopod', 'Lofee Bean Can', "Marlin's Boot", 'Pink Canny',
    'White Steel Eel', 'Gulper Eel', 'Red Handfish',
  ]);
  const names = Ledger.SPECIES.map((row) => row[0]).filter((name) => !missing.has(name));
  const c = Ledger.speciesCompletionFromNames(names, { shiny: 49 });
  assert.equal(c.caught, 225);
  assert.equal(c.total, 232);
  assert.equal(c.pct, 97);
  assert.deepEqual(c.missing.slice().sort(), Array.from(missing).sort());
  assert.deepEqual(c.byRarity.map((t) => [t.rarity, t.caught, t.total]), [
    ['Common', 43, 43], ['Uncommon', 41, 41], ['Rare', 39, 39], ['Epic', 45, 45],
    ['Legendary', 37, 42], ['Secret', 8, 10], ['Halloween', 6, 6], ['Christmas', 6, 6],
  ]);
  const byId = {};
  for (const g of c.groups) byId[g.id] = g;
  assert.deepEqual([byId.pier.caught, byId.pier.total], [56, 58]);
  assert.deepEqual([byId.swamp.caught, byId.swamp.total], [60, 61]);
  assert.deepEqual([byId.volcano.caught, byId.volcano.total], [50, 51]);
  assert.deepEqual([byId.arctic.caught, byId.arctic.total], [46, 46]);
  assert.deepEqual(byId.pier.missing, ['Gulper Eel', 'Red Handfish']);
  assert.deepEqual(byId.special.missing, ['Lofee Bean Can', "Marlin's Boot", 'Pink Canny']);
  assert.equal(byId.halloween.caught, 6);
  assert.equal(byId.christmas.caught, 6);
  assert.deepEqual(c.variants, { shiny: 49, golden: 0 });
});

test('game-collection completion ignores duplicates and unknown names', () => {
  const c = Ledger.speciesCompletionFromNames([
    'Tuna', 'Shiny Tuna', 'Tuna', 'Mystery Fish', '', null, 'Betta', 'Golden Canny',
  ], { shiny: 2 });
  assert.equal(c.caught, 3, 'Tuna, Betta and Pink Canny count once each');
  assert.equal(c.missing.length, 229);
  assert.equal(c.unknown, 1, 'Mystery Fish stays outside the 232');
  const byId = {};
  for (const g of c.groups) byId[g.id] = g;
  assert.equal(byId.pier.caught, 1);
  assert.equal(byId.shared.caught, 1);
  assert.equal(byId.special.caught, 1);
  assert.equal(c.missing.includes('Pink Canny'), false);
});
