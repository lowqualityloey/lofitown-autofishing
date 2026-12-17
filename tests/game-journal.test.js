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
const Ledger = require('../src/ledger.js');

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

function memoryStorage() {
  const map = new Map();
  const store = {
    map: map,
    gets: 0, sets: 0, throwOnSet: false,
    getItem(key) { store.gets++; return map.has(key) ? map.get(key) : null; },
    setItem(key, value) {
      store.sets++;
      if (store.throwOnSet) throw new Error('quota');
      map.set(String(key), String(value));
    },
    removeItem(key) { map.delete(String(key)); },
  };
  return store;
}

function docFor(client) {
  const root = { memoizedProps: { client }, child: null, sibling: null };
  return { body: { '__reactFiber$test': root } };
}

function readerFor(storage, query) {
  const client = fakeClient([query]);
  const doc = docFor(client);
  return { reader: Journal.createReader({ document: doc, localStorage: storage }, doc), query, doc, client };
}

test('createReader saves one bounded snapshot only when the live journal changes', () => {
  const storage = memoryStorage();
  const query = { queryKey: ['fishingJournal', 'user-1'], state: { data: null, dataUpdatedAt: 0 } };
  const { reader } = readerFor(storage, query);
  assert.equal(reader.readCached(), null, 'no snapshot yet');
  query.state.data = { stats: { uniqueFishCaught: ['Tuna', 'Bass'], uniqueShinyCaught: ['Tuna'] } };
  query.state.dataUpdatedAt = 1;
  const live = reader.read();
  assert.deepEqual(live.names, ['Bass', 'Tuna']);
  assert.equal(live.shiny, 1);
  assert.equal(live.scope, 'user-1');
  assert.equal(typeof live.savedAt, 'number');
  assert.equal(storage.sets, 1, 'first live snapshot is saved once');
  const stored = JSON.parse(storage.map.get(Journal.SNAPSHOT_KEY));
  assert.equal(stored.v, 1);
  assert.equal(stored.scope, 'user-1');
  assert.deepEqual(stored.names, ['Bass', 'Tuna']);
  assert.equal(stored.shiny, 1);
  assert.equal(stored.key, live.key);

  for (let i = 0; i < 10; i++) assert.equal(reader.read(), live);
  assert.equal(reader.readCached(), live);
  assert.equal(storage.gets, 1, 'the saved snapshot is loaded once, never per tick');
  assert.equal(storage.sets, 1, 'unchanged live journal does not rewrite storage');

  query.state.data = { stats: { uniqueFishCaught: ['Tuna', 'Bass', 'Betta'], uniqueShinyCaught: ['Tuna', 'Betta'] } };
  query.state.dataUpdatedAt = 2;
  const changed = reader.read();
  assert.equal(changed.shiny, 2);
  assert.equal(storage.sets, 2, 'a changed live journal writes once');
  const stored2 = JSON.parse(storage.map.get(Journal.SNAPSHOT_KEY));
  assert.deepEqual(stored2.names, ['Bass', 'Betta', 'Tuna']);
  assert.equal(stored2.key, changed.key);
});

test('a reload without live data falls back to the saved account snapshot', () => {
  const storage = memoryStorage();
  const first = { queryKey: ['fishingJournal', 'user-1'], state: { data: { stats: { uniqueFishCaught: ['Tuna', 'Bass'], uniqueShinyCaught: ['Tuna'] } }, dataUpdatedAt: 1 } };
  const a = readerFor(storage, first);
  const live = a.reader.read();
  const query = { queryKey: ['fishingJournal', 'user-1'], state: { data: null, dataUpdatedAt: 0 } };
  const b = readerFor(storage, query);
  assert.equal(b.reader.read(), null, 'no live journal after reload');
  const cached = b.reader.readCached();
  assert.deepEqual(cached.names, ['Bass', 'Tuna']);
  assert.equal(cached.shiny, 1);
  assert.equal(cached.key, live.key);
  assert.equal(cached.savedAt, live.savedAt);
  assert.equal(cached.scope, 'user-1');
  assert.equal(storage.sets, 1, 'reading the saved snapshot never rewrites it');
  const win = { document: b.doc, localStorage: storage };
  assert.equal(win.fetch, undefined, 'no fetch is added');
});

test('a reload with no fishingJournal query key still uses the cached 225-species snapshot for the same account', () => {
  const scope = '37531c1b-92c7-4692-8d7e-9e896317d6e4';
  const names = Array.from({ length: 225 }, (_, i) => 'Fish ' + String(i + 1).padStart(3, '0'));
  const storage = memoryStorage();
  const first = {
    queryKey: ['fishingJournal', scope],
    state: {
      data: { stats: { uniqueFishCaught: names, uniqueShinyCaught: names.slice(0, 50) } },
      dataUpdatedAt: 1,
    },
  };
  const live = readerFor(storage, first).reader.read();
  assert.equal(live.names.length, 225);
  assert.equal(live.shiny, 50);
  assert.equal(live.scope, scope);

  // Live 3.9.119 reload cache: no fishingJournal query key, but the other cached game queries
  // still carry the signed-in account id. First confirm no snapshot shows before one appears.
  const reloadQueries = [{ queryKey: ['other'], state: { data: null, dataUpdatedAt: 0 } }];
  const reloadDoc = docFor(fakeClient(reloadQueries));
  const reload = Journal.createReader({ document: reloadDoc, localStorage: storage }, reloadDoc);
  assert.equal(reload.readCached(), null, 'no snapshot before a query carries the account id');
  reloadQueries.push(
    { queryKey: ['burrow-preview', JSON.stringify([scope, false, '7442c049-dcac-41d0-8095-18a1529a9d17', 'apartment-sm'])], state: { data: null, dataUpdatedAt: 0 } },
    { queryKey: ['lobbyPlayer', 'iridescent', scope, { ids: [''] }], state: { data: null, dataUpdatedAt: 0 } },
    { queryKey: ['pagedLobbyList', 'iridescent', scope, 'listLobbyPlayers', {}, 50] },
  );
  assert.equal(reload.read(), null, 'no live fishingJournal data after reload');
  const cached = reload.readCached();
  assert.ok(cached, 'cached journal is available without a fishingJournal query key');
  assert.equal(cached.names.length, 225);
  assert.equal(cached.shiny, 50);
  assert.equal(cached.key, live.key);
  assert.equal(cached.scope, scope);
  assert.equal(cached.savedAt, live.savedAt);
  assert.equal(reload.readCached(), cached, 'the stored snapshot stays cached in memory');
  assert.equal(storage.sets, 1, 'reading the fallback never rewrites storage');

  // Another signed-in account in the other queries must not receive this snapshot.
  const otherDoc = docFor(fakeClient([
    { queryKey: ['lobbyPlayer', 'iridescent', 'another-account', { ids: [''] }], state: { data: null } },
  ]));
  const other = Journal.createReader({ document: otherDoc, localStorage: storage }, otherDoc);
  assert.equal(other.readCached(), null, 'the snapshot stays scoped to its account');
});

test('reloads with conflicting old and new account queries do not expose the stale snapshot', () => {
  const storage = memoryStorage();
  const first = {
    queryKey: ['fishingJournal', 'user-1'],
    state: { data: { stats: { uniqueFishCaught: ['Tuna', 'Bass'] } }, dataUpdatedAt: 1 },
  };
  readerFor(storage, first).reader.read();
  const queries = [
    { queryKey: ['lobbyPlayer', 'iridescent', 'user-1', { ids: [''] }], state: { data: null } },
    { queryKey: ['pagedLobbyList', 'iridescent', 'user-1', 'listLobbyPlayers', {}, 50], state: { data: null } },
    { queryKey: ['lobbyPlayer', 'iridescent', 'user-2', { ids: [''] }], state: { data: null } },
  ];
  const doc = docFor(fakeClient(queries));
  const reader = Journal.createReader({ document: doc, localStorage: storage }, doc);
  assert.equal(reader.readCached(), null, 'old and new lobby queries reject the old snapshot');

  queries.length = 0;
  queries.push(
    { queryKey: ['lobbyPlayer', 'iridescent', 'user-1', { ids: [''] }], state: { data: null } },
    { queryKey: ['burrow-preview', JSON.stringify(['user-2', false, 'apt-2', 'apartment-sm'])], state: { data: null } },
  );
  assert.equal(reader.readCached(), null, 'a new account burrow-preview also rejects the old snapshot');

  queries.length = 0;
  queries.push(
    { queryKey: ['lobbyPlayer', 'iridescent', 'user-1', { ids: [''] }], state: { data: null } },
    { queryKey: ['pagedLobbyList', 'iridescent', 'user-1', 'listLobbyPlayers', {}, 50], state: { data: null } },
  );
  assert.equal(reader.readCached().names.length, 2, 'only one matching live account restores the snapshot');
  queries.push({ queryKey: ['lobbyPlayer', 'iridescent', 'user-2', { ids: [''] }], state: { data: null } });
  assert.equal(reader.readCached(), null, 'a new conflicting account query drops the snapshot cached in memory');

  for (const entries of [
    [
      { queryKey: ['fishingJournal', 'user-1'], state: { data: null, dataUpdatedAt: 0 } },
      { queryKey: ['lobbyPlayer', 'iridescent', 'user-2', { ids: [''] }], state: { data: null } },
    ],
    [
      { queryKey: ['lobbyPlayer', 'iridescent', 'user-2', { ids: [''] }], state: { data: null } },
      { queryKey: ['fishingJournal', 'user-1'], state: { data: null, dataUpdatedAt: 0 } },
    ],
  ]) {
    const d = docFor(fakeClient(entries));
    const r = Journal.createReader({ document: d, localStorage: storage }, d);
    assert.equal(r.readCached(), null, 'old fishingJournal + new account query reject the snapshot in either order');
  }

  for (const entries of [
    [
      { queryKey: ['fishingJournal', 'user-1'], state: { data: { stats: { uniqueFishCaught: ['Tuna', 'Bass'] } }, dataUpdatedAt: 1 } },
      { queryKey: ['fishingJournal', 'user-2'], state: { data: null, dataUpdatedAt: 0 } },
    ],
    [
      { queryKey: ['fishingJournal', 'user-2'], state: { data: null, dataUpdatedAt: 0 } },
      { queryKey: ['fishingJournal', 'user-1'], state: { data: { stats: { uniqueFishCaught: ['Tuna', 'Bass'] } }, dataUpdatedAt: 1 } },
    ],
  ]) {
    const d = docFor(fakeClient(entries));
    const r = Journal.createReader({ document: d, localStorage: storage }, d);
    assert.equal(r.read(), null, 'conflicting fishingJournal entries do not return old live data');
    assert.equal(r.readCached(), null, 'conflicting fishingJournal entries reject the saved snapshot in either order');
  }

  const numericStorage = memoryStorage();
  const numericFirst = { queryKey: ['fishingJournal', 42], state: { data: { stats: { uniqueFishCaught: ['Tuna'] } }, dataUpdatedAt: 1 } };
  readerFor(numericStorage, numericFirst).reader.read();
  const numericDoc = docFor(fakeClient([{ queryKey: ['lobbyPlayer', 'iridescent', 42, { ids: [''] }], state: { data: null } }]));
  const numeric = Journal.createReader({ document: numericDoc, localStorage: numericStorage }, numericDoc);
  assert.deepEqual(numeric.readCached().names, ['Tuna'], 'numeric live account ids match the saved snapshot');
});

test('F.log() gives the panel the cached 225-species collection after reload without a fishingJournal key', () => {
  const core = fs.readFileSync(path.join(__dirname, '..', 'autofish.js'), 'utf8');
  const start = core.indexOf("let logSummaryKey = '';");
  const end = core.indexOf('F.logProfile = function (name)');
  assert.ok(start > 0 && end > start, 'F.log block is sliceable from autofish.js');
  const block = core.slice(start, end);
  const scope = '37531c1b-92c7-4692-8d7e-9e896317d6e4';
  const caught = Ledger.SPECIES.map((row) => row[0]).slice(0, 225);
  const storage = memoryStorage();
  const first = {
    queryKey: ['fishingJournal', scope],
    state: {
      data: { stats: { uniqueFishCaught: caught, uniqueShinyCaught: caught.slice(0, 50) } },
      dataUpdatedAt: 1,
    },
  };
  readerFor(storage, first).reader.read();
  const reloadQueries = [
    { queryKey: ['burrow-preview', JSON.stringify([scope, false, '7442c049-dcac-41d0-8095-18a1529a9d17', 'apartment-sm'])], state: { data: null, dataUpdatedAt: 0 } },
    { queryKey: ['lobbyPlayer', 'iridescent', scope, { ids: [''] }], state: { data: null, dataUpdatedAt: 0 } },
    { queryKey: ['pagedLobbyList', 'iridescent', scope, 'listLobbyPlayers', {}, 50], state: { data: null, dataUpdatedAt: 0 } },
  ];
  const reloadDoc = docFor(fakeClient(reloadQueries));
  const reload = Journal.createReader({ document: reloadDoc, localStorage: storage }, reloadDoc);
  let cachedReads = 0;
  const sandbox = {
    F: {}, Date,
    logDay: () => '2026-12-16',
    ledgerStore: { getEpoch: () => 1 },
    gameJournalReader: {
      read: () => reload.read(),
      readCached: () => { cachedReads += 1; return reload.readCached(); },
    },
    loadLedger: () => Ledger.emptyLog(),
    logSummary: Ledger.logSummary,
    unknownWorklist: Ledger.unknownWorklist,
    speciesCompletion: Ledger.speciesCompletion,
    speciesCompletionFromNames: Ledger.speciesCompletionFromNames,
  };
  vm.runInNewContext(block, sandbox);
  const summary = sandbox.F.log();
  assert.equal(summary.speciesSource, 'game-cache');
  assert.equal(summary.speciesKey, Journal.normalizeJournal(first.state.data).key);
  assert.equal(summary.speciesSyncedAt, JSON.parse(storage.getItem(Journal.SNAPSHOT_KEY)).savedAt);
  assert.equal(summary.gameCompletion.caught, 225);
  assert.equal(summary.gameCompletion.total, 232);
  assert.equal(summary.gameCompletion.variants.shiny, 50);
  assert.equal(summary.completion.caught, 0, 'the local ledger stays empty');
  assert.equal(cachedReads, 1, 'the panel reaches the cached reader once');
});

test('corrupt, oversized, malformed and wrong-key snapshots are ignored', () => {
  const storage = memoryStorage();
  const query = { queryKey: ['fishingJournal', 'user-1'], state: { data: null, dataUpdatedAt: 0 } };
  const cases = [
    '{not json',
    JSON.stringify({ v: 99, names: ['Tuna'], shiny: 0, key: 'x', scope: 'user-1', savedAt: 1 }),
    JSON.stringify({ v: 1, names: 'Tuna', shiny: 0, key: 'x', scope: 'user-1', savedAt: 1 }),
    JSON.stringify({ v: 1, names: ['Tuna'], shiny: 0, key: 'wrong', scope: 'user-1', savedAt: 1 }),
    JSON.stringify({ v: 1, names: ['Tuna'], shiny: -1, key: 'x', scope: 'user-1', savedAt: 1 }),
    JSON.stringify({ v: 1, names: ['Tuna'], shiny: 0, key: 'x', scope: 'user-1', savedAt: 0 }),
    JSON.stringify({ v: 1, names: new Array(700).fill('Tuna'), shiny: 0, key: 'x', scope: 'user-1', savedAt: 1 }),
    JSON.stringify({ v: 1, names: ['Tuna'], shiny: 0, key: 'x', scope: 'user-1', savedAt: 1, pad: 'x'.repeat(Journal.SNAPSHOT_MAX_BYTES + 100) }),
  ];
  for (const raw of cases) {
    storage.setItem(Journal.SNAPSHOT_KEY, raw);
    const { reader } = readerFor(storage, query);
    assert.equal(reader.readCached(), null, 'bad snapshot is ignored: ' + raw.slice(0, 60));
  }
  const key0 = Journal.normalizeJournal({ speciesCounts: { Tuna: 1 } }).key;
  assert.equal(Journal.validateSnapshot({ v: 1, names: ['Tuna'], shiny: 1, key: key0, scope: 'user-1', savedAt: 5 }), null,
    'shiny is part of the key, so a key from shiny 0 cannot validate shiny 1');
});

test('a saved snapshot is ignored without a known account scope or a matching live account id', () => {
  const storage = memoryStorage();
  const q1 = { queryKey: ['fishingJournal', 'user-1'], state: { data: { stats: { uniqueFishCaught: ['Tuna'] } }, dataUpdatedAt: 1 } };
  readerFor(storage, q1).reader.read();
  const stored = JSON.parse(storage.getItem(Journal.SNAPSHOT_KEY));
  assert.equal(stored.scope, 'user-1');
  assert.equal(Journal.validateSnapshot(Object.assign({}, stored, { scope: '' }), 'user-1'), null,
    'a scope-less stored snapshot is rejected');
  assert.equal(Journal.validateSnapshot(stored, ''), null,
    'a snapshot cannot validate without the expected account scope');
  // Same storage, but the current client has no query key carrying the account scope.
  const unknownClient = fakeClient([{ queryKey: ['other'], state: { data: null } }]);
  const unknownDoc = docFor(unknownClient);
  const unknown = Journal.createReader({ document: unknownDoc, localStorage: storage }, unknownDoc);
  assert.equal(unknown.readCached(), null, 'no query key carries the scope, so no cached collection is exposed');
  // Same query key but a different account: the stored snapshot must not leak.
  const other = readerFor(storage, { queryKey: ['fishingJournal', 'user-2'], state: { data: null } }).reader;
  assert.equal(other.readCached(), null, 'another account does not receive the user-1 snapshot');
  // A snapshot without any scope is never written when the live query has no uid.
  const noScopeStorage = memoryStorage();
  const noScopeQuery = { queryKey: ['fishingJournal'], state: { data: { stats: { uniqueFishCaught: ['Bass'] } }, dataUpdatedAt: 1 } };
  const noScope = readerFor(noScopeStorage, noScopeQuery).reader;
  assert.deepEqual(noScope.read().names, ['Bass'], 'live data without a scope still works in memory');
  assert.equal(noScopeStorage.getItem(Journal.SNAPSHOT_KEY), null, 'a scope-less snapshot is not persisted');
  assert.equal(noScope.readCached(), null, 'a scope-less reader never uses the cached snapshot');
});

test('a scope switch reloads the account snapshot instead of keeping the old account', () => {
  const storage = memoryStorage();
  const q1 = { queryKey: ['fishingJournal', 'user-1'], state: { data: { stats: { uniqueFishCaught: ['Tuna'] } }, dataUpdatedAt: 1 } };
  readerFor(storage, q1).reader.read();
  const q2 = { queryKey: ['fishingJournal', 'user-2'], state: { data: { stats: { uniqueFishCaught: ['Bass'] } }, dataUpdatedAt: 2 } };
  const queries = [q2];
  const client = fakeClient(queries);
  const doc = docFor(client);
  const reader = Journal.createReader({ document: doc, localStorage: storage }, doc);
  assert.equal(reader.readCached(), null, 'user-2 has no saved snapshot yet');
  q2.state.data = { stats: { uniqueFishCaught: ['Bass', 'Tuna'] } };
  assert.deepEqual(reader.read().names, ['Bass', 'Tuna']);
  queries.length = 0;
  queries.push({ queryKey: ['fishingJournal', 'user-3'], state: { data: null } });
  assert.equal(reader.readCached(), null, 'switching to user-3 reloads storage and finds no user-3 snapshot');
  queries.length = 0;
  queries.push(q2);
  assert.deepEqual(reader.readCached().names, ['Bass', 'Tuna'], 'returning to user-2 uses the cached snapshot');
});

test('a saved snapshot from another account is ignored and live data replaces it', () => {
  const storage = memoryStorage();
  const q1 = { queryKey: ['fishingJournal', 'user-1'], state: { data: { stats: { uniqueFishCaught: ['Tuna'] } }, dataUpdatedAt: 1 } };
  readerFor(storage, q1).reader.read();
  const q2 = { queryKey: ['fishingJournal', 'user-2'], state: { data: null, dataUpdatedAt: 0 } };
  const r2 = readerFor(storage, q2).reader;
  assert.equal(r2.read(), null);
  assert.equal(r2.readCached(), null, 'user-1 collection never leaks into user-2');
  q2.state.data = { stats: { uniqueFishCaught: ['Bass'] } };
  q2.state.dataUpdatedAt = 2;
  const live2 = r2.read();
  assert.deepEqual(live2.names, ['Bass']);
  assert.equal(live2.scope, 'user-2');
  const stored = JSON.parse(storage.getItem(Journal.SNAPSHOT_KEY));
  assert.equal(stored.scope, 'user-2');
  assert.deepEqual(stored.names, ['Bass']);
  const r3 = readerFor(storage, { queryKey: ['fishingJournal', 'user-2'], state: { data: null, dataUpdatedAt: 0 } }).reader;
  assert.deepEqual(r3.readCached().names, ['Bass'], 'the new account snapshot is used');
});

test('missing storage and quota failures keep the live snapshot and never throw', () => {
  const query = { queryKey: ['fishingJournal', 'user-1'], state: { data: { stats: { uniqueFishCaught: ['Tuna'] } }, dataUpdatedAt: 1 } };
  const noStorageDoc = docFor(fakeClient([query]));
  const noStorage = Journal.createReader({ document: noStorageDoc }, noStorageDoc);
  const live = noStorage.read();
  assert.deepEqual(live.names, ['Tuna'], 'live read works without localStorage');
  assert.deepEqual(noStorage.readCached().names, ['Tuna'], 'in-memory snapshot still serves the cache');
  const throwingStorage = {
    get localStorage() { throw new Error('blocked'); },
  };
  const blockedDoc = docFor(fakeClient([query]));
  const blocked = Journal.createReader({ document: blockedDoc, localStorage: throwingStorage }, blockedDoc);
  assert.equal(blocked.read().names[0], 'Tuna', 'storage getter failure cannot break live reads');

  const storage = memoryStorage();
  storage.throwOnSet = true;
  const q2 = { queryKey: ['fishingJournal', 'user-1'], state: { data: null, dataUpdatedAt: 0 } };
  const r = readerFor(storage, q2).reader;
  q2.state.data = { stats: { uniqueFishCaught: ['Tuna', 'Bass'] } };
  const quotaLive = r.read();
  assert.deepEqual(quotaLive.names, ['Bass', 'Tuna'], 'a quota error does not fail the live sync');
  assert.equal(storage.sets, 1, 'the write was attempted once');
  assert.deepEqual(r.readCached().names, ['Bass', 'Tuna'], 'the in-memory snapshot survives a failed write');
});

test('a snapshot with too many names is not written but live completion still works', () => {
  const names = [];
  for (let i = 0; i < Journal.SNAPSHOT_MAX_NAMES + 1; i++) names.push('Fish' + i);
  const storage = memoryStorage();
  const query = { queryKey: ['fishingJournal', 'user-1'], state: { data: { stats: { uniqueFishCaught: names } }, dataUpdatedAt: 1 } };
  const r = readerFor(storage, query).reader;
  const live = r.read();
  assert.equal(live.names.length, Journal.SNAPSHOT_MAX_NAMES + 1);
  assert.equal(storage.sets, 0, 'oversized snapshot is not written');
  assert.equal(storage.getItem(Journal.SNAPSHOT_KEY), null);
});

test('F.log() falls back to the saved game snapshot before the local ledger', () => {
  const core = fs.readFileSync(path.join(__dirname, '..', 'autofish.js'), 'utf8');
  const start = core.indexOf("let logSummaryKey = '';");
  const end = core.indexOf('F.logProfile = function (name)');
  const block = core.slice(start, end);
  let live = null;
  let cached = { names: ['Bass', 'Tuna'], shiny: 49, key: 'c1', scope: 'user-1', savedAt: 111 };
  let cachedReads = 0;
  const sandbox = {
    F: {}, Date,
    logDay: () => '2026-12-16',
    ledgerStore: { getEpoch: () => 1 },
    gameJournalReader: {
      read: () => live,
      readCached: () => { cachedReads++; return cached; },
    },
    loadLedger: () => ({}),
    logSummary: (book) => ({ total: 1, book }),
    unknownWorklist: () => [],
    speciesCompletion: () => ({ caught: 1, total: 232, missing: ['x'] }),
    speciesCompletionFromNames: (names, opts) => ({
      caught: names.length, total: 232, missing: [], variants: { shiny: opts.shiny, golden: 0, unknown: 0 }, unknown: 0,
    }),
  };
  vm.runInNewContext(block, sandbox);
  const F = sandbox.F;
  const c = F.log();
  assert.equal(c.speciesSource, 'game-cache');
  assert.equal(c.speciesSyncedAt, 111);
  assert.equal(c.speciesKey, 'c1');
  assert.equal(c.gameCompletion.caught, 2);
  assert.equal(c.gameCompletion.variants.shiny, 49, 'game shiny count travels with the cached collection');
  assert.equal(cachedReads, 1, 'readCached is used only when live is absent');
  assert.equal(F.log(), c, 'the cached summary is reused while nothing changes');
  assert.equal(cachedReads, 2, 'each log() checks the cached reader once');

  cached = Object.assign({}, cached, { savedAt: 222 });
  const refreshed = F.log();
  assert.notEqual(refreshed, c, 'a changed saved time refreshes the cached summary');
  assert.equal(refreshed.speciesSyncedAt, 222);

  live = { names: ['Bass', 'Tuna', 'Betta'], shiny: 50, key: 'l1', scope: 'user-1', savedAt: 333 };
  const synced = F.log();
  assert.equal(synced.speciesSource, 'game', 'live collection outranks the saved snapshot');
  assert.equal(synced.gameCompletion.caught, 3);
  assert.equal(synced.speciesSyncedAt, 333);
  assert.equal(cachedReads, 3, 'live data does not consult readCached');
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
