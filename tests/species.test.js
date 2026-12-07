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
