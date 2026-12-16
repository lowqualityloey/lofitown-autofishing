'use strict';
/*
 * game-journal.test.js — pure read-only sync from the game's existing fishing journal cache.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Journal = require('../src/game-journal.js');

function fakeClient(queries) {
  return {
    getQueryData() {},
    getQueryCache() { return { getAll() { return queries; } }; },
  };
}

test('normalizeJournal extracts unique sorted caught names, shiny count and a stable key', () => {
  const data = {
    stats: {
      uniqueFishCaught: ['Tuna', 'Bass', 'Tuna', ' Betta ', '', 5],
      uniqueShinyCaught: ['Tuna', 'Tuna', 'Bass'],
    },
    speciesCounts: { Tuna: 3, Bass: 1, Betta: 2 },
  };
  const snap = Journal.normalizeJournal(data);
  assert.deepEqual(snap.names, ['Bass', 'Betta', 'Tuna']);
  assert.equal(snap.shiny, 2);
  assert.equal(typeof snap.key, 'string');
  assert.equal(snap.key, Journal.normalizeJournal(data).key);
  assert.notEqual(snap.key, Journal.normalizeJournal({ stats: { uniqueFishCaught: ['Bass'] } }).key);
});

test('normalizeJournal falls back to positive speciesCounts keys and rejects non-journals', () => {
  const snap = Journal.normalizeJournal({ speciesCounts: { Tuna: 2, Bass: 0, Cod: 1 } });
  assert.deepEqual(snap.names, ['Cod', 'Tuna']);
  assert.equal(snap.shiny, 0);
  assert.equal(Journal.normalizeJournal(null), null);
  assert.equal(Journal.normalizeJournal({}), null);
  assert.equal(Journal.normalizeJournal({ stats: {} }), null);
  assert.deepEqual(Journal.normalizeJournal({ stats: { uniqueFishCaught: [] } }).names, []);
});

test('findQueryClient reads the React Query client from the React fiber tree', () => {
  const client = fakeClient([]);
  const provider = { memoizedProps: { client }, child: null, sibling: null, return: null };
  const root = { memoizedProps: {}, child: provider, sibling: null, return: null };
  provider.return = root;
  const doc = { body: { '__reactFiber$test': root } };
  assert.equal(Journal.findQueryClient(doc), client);
  assert.equal(Journal.findQueryClient({ body: {} }), null);
  assert.equal(Journal.findQueryClient(null), null);
});

test('createReader reads fishingJournal, updates when the game swaps data, and makes no network call', () => {
  const first = { stats: { uniqueFishCaught: ['Tuna', 'Bass'], uniqueShinyCaught: ['Tuna'] } };
  const second = { stats: { uniqueFishCaught: ['Tuna', 'Bass', 'Betta'], uniqueShinyCaught: ['Tuna'] } };
  const query = { queryKey: ['fishingJournal', 'user-1'], state: { data: first, dataUpdatedAt: 1 } };
  const client = fakeClient([query]);
  const root = { memoizedProps: { client }, child: null, sibling: null };
  const doc = { body: { '__reactFiber$test': root } };
  const win = { document: doc };
  const reader = Journal.createReader(win, doc);

  const a = reader.read();
  assert.deepEqual(a.names, ['Bass', 'Tuna']);
  assert.equal(a.shiny, 1);
  assert.equal(reader.read(), a, 'the same cache data returns the cached snapshot');
  assert.equal(win.fetch, undefined, 'the reader never adds a fetch call');

  query.state.data = second;
  query.state.dataUpdatedAt = 2;
  const b = reader.read();
  assert.notEqual(b, a, 'a game cache update produces a new snapshot');
  assert.deepEqual(b.names, ['Bass', 'Betta', 'Tuna']);
  assert.notEqual(b.key, a.key);
});

test('F.log() carries the game completion, source and key and invalidates on a journal change', () => {
  const core = fs.readFileSync(path.join(__dirname, '..', 'autofish.js'), 'utf8');
  const start = core.indexOf("let logSummaryKey = '';");
  const end = core.indexOf('F.logProfile = function (name)');
  assert.ok(start > 0 && end > start, 'F.log block is sliceable from autofish.js');
  const block = core.slice(start, end);
  let epoch = 1;
  let journal = { names: ['Tuna', 'Bass'], shiny: 1, key: 'k1' };
  let readerCalls = 0;
  let ledgerLoads = 0;
  const sandbox = {
    F: {},
    Date,
    logDay: () => '2026-12-16',
    ledgerStore: { getEpoch: () => epoch },
    gameJournalReader: { read: () => { readerCalls += 1; return journal; } },
    loadLedger: () => { ledgerLoads += 1; return { ledgerLoad: ledgerLoads }; },
    logSummary: (book) => ({ total: 1, book }),
    unknownWorklist: () => [],
    speciesCompletion: () => ({ caught: 1, total: 232, missing: ['x'] }),
    speciesCompletionFromNames: (names, opts) => ({
      caught: names.length, total: 232, missing: [], variants: { shiny: opts.shiny, golden: 0 }, unknown: 0,
    }),
  };
  vm.runInNewContext(block, sandbox);
  const F = sandbox.F;
  const first = F.log();
  assert.equal(first.gameCompletion.caught, 2);
  assert.equal(first.speciesSource, 'game');
  assert.equal(first.speciesKey, 'k1');
  assert.equal(first.completion.caught, 1, 'the local completion stays separate and present');
  assert.deepEqual(first.worklist, []);
  assert.equal(F.log(), first, 'the same ledger and game snapshot reuse the cached summary');
  assert.equal(readerCalls, 2, 'the reader is still read to build the cache key');
  assert.equal(ledgerLoads, 1, 'the ledger is not reloaded while the key is unchanged');

  journal = { names: ['Tuna', 'Bass', 'Betta'], shiny: 1, key: 'k2' };
  const changed = F.log();
  assert.notEqual(changed, first);
  assert.equal(changed.gameCompletion.caught, 3);
  assert.equal(changed.speciesKey, 'k2');
  assert.equal(ledgerLoads, 2, 'a new game snapshot repaints through a fresh summary');

  journal = null;
  const local = F.log();
  assert.equal(local.gameCompletion, null);
  assert.equal(local.speciesSource, 'local');
  assert.equal(local.speciesKey, '');
  assert.equal(local.completion.caught, 1, 'the local ledger is the fallback');

  journal = { names: ['Tuna', 'Bass'], shiny: 1, key: 'k1' };
  const back = F.log();
  assert.notEqual(back, local);
  assert.equal(back.speciesSource, 'game');
  epoch += 1;
  const nextEpoch = F.log();
  assert.notEqual(nextEpoch, back, 'a local ledger epoch change still invalidates the summary');
});

test('createReader returns null until the journal cache exists and never throws', () => {
  const query = { queryKey: ['fishingJournal', 'user-1'], state: { data: null, dataUpdatedAt: 0 } };
  const client = fakeClient([query]);
  const root = { memoizedProps: { client }, child: null, sibling: null };
  const doc = { body: { '__reactFiber$test': root } };
  const reader = Journal.createReader({ document: doc }, doc);
  assert.equal(reader.read(), null);
  query.state.data = { stats: { uniqueFishCaught: ['Tuna'] } };
  assert.deepEqual(reader.read().names, ['Tuna']);
  assert.equal(Journal.createReader({ document: null }, null).read(), null);
  const broken = {
    getQueryData() {},
    getQueryCache() { throw new Error('cache gone'); },
  };
  const brokenDoc = { body: { '__reactFiber$test': { memoizedProps: { client: broken } } } };
  assert.equal(Journal.createReader({}, brokenDoc).read(), null);
});
