// @ts-check
/* src/game-journal.js — read-only view of the game's own fishing collection.
 *
 * The game loads `/api/fishing/journal` into its React Query cache as `["fishingJournal", uid]`.
 * Its `stats.uniqueFishCaught` is the same caught-species list behind the Fishing overview and
 * Fisherman's Magazine. This module only reads that already-loaded cache: it never fetches, never
 * reads auth tokens, and never writes game state.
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
      key: names.length.toString(36) + '-' + hashText(names.join('\u001f') + '|' + shiny),
    };
  }

  /**
   * Read the newest `fishingJournal` data object from a React Query client.
   * @param {any} client
   */
  function findJournalData(client) {
    try {
      if (!looksLikeQueryClient(client)) return null;
      var cache = client.getQueryCache();
      var queries = cache && typeof cache.getAll === 'function' ? cache.getAll() : [];
      var best = null, bestAt = -1;
      for (var i = 0; i < queries.length; i++) {
        var query = queries[i];
        var key = query && query.queryKey;
        if (!Array.isArray(key) || key[0] !== 'fishingJournal') continue;
        var data = query.state && query.state.data;
        if (!data || typeof data !== 'object') continue;
        var at = Number(query.state && query.state.dataUpdatedAt) || 0;
        if (!best || at >= bestAt) { best = data; bestAt = at; }
      }
      return best;
    } catch (e) { return null; }
  }

  /**
   * Reader with a cached QueryClient lookup. Reading the already-loaded cache is cheap; finding
   * the client again is throttled so a 1 Hz panel tick does not walk the fiber tree every second.
   * @param {any} win
   * @param {any} [doc]
   */
  function createReader(win, doc) {
    /** @type {any} */
    var client = null;
    var retryAt = -1;
    /** @type {any} */
    var lastData = null;
    /** @type {{ names: string[], shiny: number, key: string } | null} */
    var lastSnapshot = null;

    function read() {
      var now = Date.now();
      if (!client) {
        if (now < retryAt) return null;
        retryAt = now + 2000;
        client = findQueryClient(doc || (win && win.document));
        if (!client) return null;
      }
      try {
        var data = findJournalData(client);
        if (!data) return null;
        if (lastSnapshot && data === lastData) return lastSnapshot;
        var snapshot = normalizeJournal(data);
        if (!snapshot) return null;
        lastData = data;
        lastSnapshot = snapshot;
        return snapshot;
      } catch (e) {
        client = null;
        retryAt = Date.now() + 2000;
        return null;
      }
    }

    return { read: read };
  }

  return { findQueryClient: findQueryClient, findJournalData: findJournalData, normalizeJournal: normalizeJournal, createReader: createReader };
});
