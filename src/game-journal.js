// @ts-check
/* src/game-journal.js — read-only view of the game's own fishing collection.
 *
 * The game loads `/api/fishing/journal` into its React Query cache as `["fishingJournal", uid]`.
 * Its `stats.uniqueFishCaught` is the same caught-species list behind the Fishing overview and
 * Fisherman's Magazine. This module only reads that already-loaded cache: it never fetches, never
 * reads auth tokens, and never writes game state.
 *
 * One bounded local snapshot keeps the last live collection across reloads until the player opens
 * the overview again. It is written only when the live journal changes, validated on read, and
 * scoped to the query uid so one account's collection cannot leak into another. After a reload it
 * is still usable while another cached game query carries the same account id.
 *
 * UMD: browser global AutoFishGameJournal, CommonJS require('./src/game-journal.js').
 */
/**
 * @param {any} root
 * @param {() => Record<string, any>} factory
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AutoFishGameJournal = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var SNAPSHOT_KEY = 'autofish:game-journal:v1';
  var SNAPSHOT_VERSION = 1;
  var SNAPSHOT_MAX_NAMES = 600;
  var SNAPSHOT_MAX_BYTES = 12000;
  var SNAPSHOT_MAX_NAME_LEN = 80;

  /** @param {any} value */
  function looksLikeQueryClient(value) {
    return !!value && typeof value === 'object' &&
      typeof value.getQueryData === 'function' &&
      typeof value.getQueryCache === 'function';
  }

  /** @param {any} props */
  function clientFromProps(props) {
    if (!props || typeof props !== 'object') return null;
    if (looksLikeQueryClient(props)) return props;
    var keys;
    try { keys = Object.keys(props); } catch (e) { return null; }
    for (var i = 0; i < keys.length && i < 40; i++) {
      var value;
      try { value = props[keys[i]]; } catch (e) { continue; }
      if (looksLikeQueryClient(value)) return value;
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        if (looksLikeQueryClient(value.client)) return value.client;
        if (looksLikeQueryClient(value.value)) return value.value;
      }
    }
    return null;
  }

  /**
   * Find the game's React Query client through the React fiber tree. The game already walks this
   * tree for its own UI (`autofish.js` findGame), so this uses the same stable React root entry.
   * @param {any} doc
   */
  function findQueryClient(doc) {
    try {
      var body = doc && doc.body;
      if (!body) return null;
      var keys = Object.keys(body);
      var key = '';
      for (var ki = 0; ki < keys.length; ki++) {
        if (keys[ki].indexOf('__reactFiber$') === 0 || keys[ki].indexOf('__reactContainer$') === 0) {
          key = keys[ki];
          break;
        }
      }
      if (!key) return null;
      var root = /** @type {any} */ (body[key]), up = 0;
      while (root && root.return && up++ < 100) root = root.return;
      var stack = root ? [root] : [], n = 0;
      while (stack.length && n++ < 6000) {
        var fiber = stack.pop();
        if (fiber.child) stack.push(fiber.child);
        if (fiber.sibling) stack.push(fiber.sibling);
        var found = clientFromProps(fiber.memoizedProps);
        if (found) return found;
        // Providers can also be above the DOM node's own fiber; check legacy context too.
        for (var h = fiber.memoizedState, j = 0; h && j < 40; h = h.next, j++) {
          var state = h.memoizedState;
          var value = state && typeof state === 'object' && state.current ? state.current : state;
          if (looksLikeQueryClient(value)) return value;
        }
      }
      return null;
    } catch (e) { return null; }
  }

  /** FNV-1a 32-bit string hash, enough for a stable completion signature. @param {string} text */
  function hashText(text) {
    var hash = 0x811c9dc5;
    for (var i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16);
  }

  /** @param {string[]} names @param {number} shiny */
  function completionKey(names, shiny) {
    return names.length.toString(36) + '-' + hashText(names.join('\u001f') + '|' + shiny);
  }

  /** @param {any} raw */
  function accountScope(raw) {
    if (typeof raw !== 'string' && typeof raw !== 'number') return '';
    return String(raw).trim().slice(0, 100);
  }

  /** The query uid scope, or '' when the key carries no uid. @param {any} key */
  function queryScope(key) {
    if (!Array.isArray(key)) return '';
    return accountScope(key[1]);
  }

  /**
   * Normalize a `fishingJournal` response/cache value into a small read-only snapshot.
   * Accepts `stats.uniqueFishCaught` (the field the game itself validates) and falls back to
   * positive `speciesCounts` keys. Returns null for anything that is not a journal payload.
   * @param {any} data
   * @returns {{ names: string[], shiny: number, key: string } | null}
   */
  function normalizeJournal(data) {
    var stats = data && typeof data === 'object' ? data.stats : null;
    /** @type {any} */
    var raw = stats && Array.isArray(stats.uniqueFishCaught) ? stats.uniqueFishCaught : null;
    if (!raw && data && data.speciesCounts && typeof data.speciesCounts === 'object') {
      raw = Object.keys(data.speciesCounts).filter(function (name) {
        return Number(data.speciesCounts[name]) > 0;
      });
    }
    if (!Array.isArray(raw)) return null;
    var seen = Object.create(null);
    /** @type {string[]} */
    var names = [];
    for (var i = 0; i < raw.length; i++) {
      var value = raw[i];
      if (typeof value !== 'string') continue;
      var name = value.trim();
      if (!name || seen[name]) continue;
      seen[name] = true;
      names.push(name);
    }
    names.sort();
    /** @type {Record<string, boolean>} */
    var shinySeen = Object.create(null);
    var shiny = 0;
    var rawShiny = stats && Array.isArray(stats.uniqueShinyCaught) ? stats.uniqueShinyCaught : [];
    for (var s = 0; s < rawShiny.length; s++) {
      var shinyName = rawShiny[s];
      if (typeof shinyName !== 'string') continue;
      shinyName = shinyName.trim();
      if (!shinyName || shinySeen[shinyName]) continue;
      shinySeen[shinyName] = true;
      shiny += 1;
    }
    return {
      names: names,
      shiny: shiny,
      key: completionKey(names, shiny),
    };
  }

  /**
   * One query-cache pass: the newest `fishingJournal` entry and every account scope carried by
   * live game queries (`fishingJournal`, `lobbyPlayer`, `pagedLobbyList`, `burrow-preview`).
   * More than one distinct scope means old and new account queries coexist.
   * @param {any} client
   * @returns {{ entry: { data: any, scope: string, knownScope: string } | null, scopes: string[] }}
   */
  function cacheFacts(client) {
    /** @type {{ entry: { data: any, scope: string, knownScope: string } | null, scopes: string[] }} */
    var facts = { entry: null, scopes: [] };
    try {
      if (!looksLikeQueryClient(client)) return facts;
      var cache = client.getQueryCache();
      var queries = cache && typeof cache.getAll === 'function' ? cache.getAll() : [];
      var best = null, bestAt = -1, bestScope = '', knownScope = '';
      for (var i = 0; i < queries.length; i++) {
        var query = queries[i];
        var key = query && query.queryKey;
        if (!Array.isArray(key)) continue;
        var scope = '';
        if (key[0] === 'fishingJournal') {
          scope = queryScope(key);
          if (scope && !knownScope) knownScope = scope;
          var data = query.state && query.state.data;
          if (data && typeof data === 'object') {
            var at = Number(query.state && query.state.dataUpdatedAt) || 0;
            if (!best || at >= bestAt) { best = data; bestAt = at; bestScope = scope; }
          }
        } else if (key[0] === 'lobbyPlayer' || key[0] === 'pagedLobbyList') {
          scope = accountScope(key[2]);
        } else if (key[0] === 'burrow-preview' && typeof key[1] === 'string') {
          try {
            var parts = JSON.parse(key[1]);
            if (Array.isArray(parts)) scope = accountScope(parts[0]);
          } catch (e) {}
        }
        if (scope && facts.scopes.indexOf(scope) < 0) facts.scopes.push(scope);
      }
      if (best) facts.entry = { data: best, scope: bestScope || knownScope, knownScope: knownScope };
    } catch (e) {}
    return facts;
  }

  /**
   * Read the newest `fishingJournal` entry (data plus its uid scope) from a React Query client.
   * @param {any} client
   * @returns {{ data: any, scope: string, knownScope: string } | null}
   */
  function findJournalEntry(client) {
    return cacheFacts(client).entry;
  }

  /**
   * Read the newest `fishingJournal` data object from a React Query client.
   * @param {any} client
   */
  function findJournalData(client) {
    var entry = findJournalEntry(client);
    return entry ? entry.data : null;
  }

  /** @param {any} win */
  function snapshotStorage(win) {
    try {
      var st = win && win.localStorage;
      if (!st || typeof st.getItem !== 'function' || typeof st.setItem !== 'function') return null;
      return st;
    } catch (e) { return null; }
  }

  /**
   * Validate one decoded local snapshot. Anything malformed, oversized, internally inconsistent
   * (key mismatch) or from another account is ignored.
   * @param {any} stored
   * @param {string} expectedScope
   * @returns {{ names: string[], shiny: number, key: string, scope: string, savedAt: number } | null}
   */
  function validateSnapshot(stored, expectedScope) {
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return null;
    if (stored.v !== SNAPSHOT_VERSION) return null;
    if (!Array.isArray(stored.names) || stored.names.length > SNAPSHOT_MAX_NAMES) return null;
    /** @type {string[]} */
    var names = [];
    var seen = Object.create(null);
    for (var i = 0; i < stored.names.length; i++) {
      var value = stored.names[i];
      if (typeof value !== 'string') return null;
      var name = value.trim();
      if (!name || name.length > SNAPSHOT_MAX_NAME_LEN) return null;
      if (seen[name]) continue;
      seen[name] = true;
      names.push(name);
    }
    names.sort();
    var shiny = Number(stored.shiny);
    if (!isFinite(shiny) || shiny < 0 || Math.floor(shiny) !== shiny || shiny > 100000) return null;
    var savedAt = Number(stored.savedAt);
    if (!isFinite(savedAt) || savedAt <= 0) return null;
    var scope = typeof stored.scope === 'string' ? stored.scope.trim().slice(0, 100) : '';
    if (stored.scope != null && typeof stored.scope !== 'string') return null;
    if (!scope) return null;
    if (!expectedScope || scope !== expectedScope) return null;
    var key = completionKey(names, shiny);
    if (stored.key !== key) return null;
    return { names: names, shiny: shiny, key: key, scope: scope, savedAt: savedAt };
  }

  /** @param {{ names: string[], shiny: number, key: string, scope: string, savedAt: number }} snap */
  function encodeSnapshot(snap) {
    return JSON.stringify({
      v: SNAPSHOT_VERSION,
      names: snap.names,
      shiny: snap.shiny,
      key: snap.key,
      scope: snap.scope || '',
      savedAt: snap.savedAt,
    });
  }

  /**
   * Reader with a cached QueryClient lookup and one bounded local snapshot.
   *
   * `read()` is the live cache reader (read-only). `readCached()` returns the last saved snapshot
   * for this account when live data is not loaded, including after a reload before the game
   * recreates its fishingJournal query. Neither method fetches, reads a token or writes game state;
   * storage writes happen only when the live journal changes.
   * @param {any} win
   * @param {any} [doc]
   */
  function createReader(win, doc) {
    /** @type {any} */
    var client = null;
    var retryAt = -1;
    /** @type {any} */
    var lastData = null;
    /** @type {{ names: string[], shiny: number, key: string, scope: string, savedAt: number } | null} */
    var lastSnapshot = null;
    /** @type {{ names: string[], shiny: number, key: string, scope: string, savedAt: number } | null} */
    var cachedSnapshot = null;
    var cacheLoaded = false;
    var cacheScope = '';

    /** @returns {any} */
    function readStoredRaw() {
      var st = snapshotStorage(win);
      if (!st) return null;
      /** @type {any} */
      var raw = null;
      try { raw = st.getItem(SNAPSHOT_KEY); } catch (e) { return null; }
      if (typeof raw !== 'string' || !raw || raw.length > SNAPSHOT_MAX_BYTES) return null;
      try { return JSON.parse(raw); } catch (e) { return null; }
    }

    function loadStored(expectedScope) {
      if (!expectedScope) return null;
      return validateSnapshot(readStoredRaw(), expectedScope || '');
    }

    function writeStored(snap) {
      var st = snapshotStorage(win);
      if (!st) return false;
      if (!snap || snap.names.length > SNAPSHOT_MAX_NAMES) return false;
      var json = encodeSnapshot(snap);
      if (json.length > SNAPSHOT_MAX_BYTES) return false;
      try {
        st.setItem(SNAPSHOT_KEY, json);
        return true;
      } catch (e) { return false; }
    }

    function read() {
      var now = Date.now();
      if (!client) {
        if (now < retryAt) return null;
        retryAt = now + 2000;
        client = findQueryClient(doc || (win && win.document));
        if (!client) return null;
      }
      try {
        var facts = cacheFacts(client);
        if (facts.scopes.length > 1) return null;
        var entry = facts.entry;
        if (!entry) return null;
        var scope = entry.scope || entry.knownScope || '';
        if (lastSnapshot && lastSnapshot.scope === scope && entry.data === lastData) return lastSnapshot;
        var snapshot = normalizeJournal(entry.data);
        if (!snapshot) return null;
        if (!cacheLoaded || cacheScope !== scope) {
          cacheLoaded = true;
          cacheScope = scope;
          cachedSnapshot = scope ? loadStored(scope) : null;
        }
        lastData = entry.data;
        var previous = lastSnapshot && lastSnapshot.scope === scope ? lastSnapshot : cachedSnapshot;
        if (previous && previous.scope !== scope) previous = null;
        var changed = !previous || previous.key !== snapshot.key || (previous.scope || '') !== scope;
        if (!changed && lastSnapshot && lastSnapshot.scope === scope) return lastSnapshot;
        var savedAt = changed ? Date.now() : (previous && previous.savedAt ? previous.savedAt : Date.now());
        lastSnapshot = {
          names: snapshot.names,
          shiny: snapshot.shiny,
          key: snapshot.key,
          scope: scope,
          savedAt: savedAt,
        };
        cachedSnapshot = lastSnapshot;
        if (changed && scope) writeStored(lastSnapshot);
        return lastSnapshot;
      } catch (e) {
        client = null;
        retryAt = Date.now() + 2000;
        return null;
      }
    }

    function readCached() {
      if (!client) client = findQueryClient(doc || (win && win.document));
      var scopes = cacheFacts(client).scopes;
      if (scopes.length !== 1) return null;
      var scope = scopes[0];
      if (!cacheLoaded || cacheScope !== scope) {
        cacheLoaded = true;
        cacheScope = scope;
        cachedSnapshot = loadStored(scope);
      }
      if (cachedSnapshot && cachedSnapshot.scope !== scope) cachedSnapshot = null;
      if (!cachedSnapshot && lastSnapshot && lastSnapshot.scope === scope) cachedSnapshot = lastSnapshot;
      return cachedSnapshot || null;
    }

    return { read: read, readCached: readCached };
  }

  return {
    SNAPSHOT_KEY: SNAPSHOT_KEY,
    SNAPSHOT_VERSION: SNAPSHOT_VERSION,
    SNAPSHOT_MAX_BYTES: SNAPSHOT_MAX_BYTES,
    SNAPSHOT_MAX_NAMES: SNAPSHOT_MAX_NAMES,
    findQueryClient: findQueryClient,
    findJournalData: findJournalData,
    findJournalEntry: findJournalEntry,
    normalizeJournal: normalizeJournal,
    validateSnapshot: validateSnapshot,
    createReader: createReader,
  };
});
