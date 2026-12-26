// @ts-check
/* src/game-inventory.js — read-only view of the game's Fish Inventory.
 *
 * The game loads the player's fish into its React Query cache under `["fishInventory", uid]` as a
 * `Fish[]` array when the Fishing Inventory modal opens (key I in the game). This module only
 * reads that already-loaded cache: it makes no network request, reads no auth token and stores
 * nothing. It normalizes the cached rows, applies the game's own quality/coin formulas, computes
 * the top-50 aquarium "on display" set, evaluates the smart-sell protection rules, and provides
 * filter, sort and the game's own list-order comparator (used by the bridge to verify tiles).
 *
 * UMD: browser global AutoFishGameInventory, CommonJS require('./src/game-inventory.js').
 */
/**
 * @param {any} root
 * @param {(root: any) => Record<string, any>} factory
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AutoFishGameInventory = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  // Live evidence (2026-12-25, ego-browser on the owner's account): the game cache held 26,398
  // fish (26,326 in inventory, 72 in aquarium) and the game rendered every tile. The spec's
  // 20,000 safety cap would drop the newest rows and make the full-list order check impossible,
  // so the safety cap is raised to 50,000 rows. It still bounds pathological payloads.
  var MAX_ROWS = 50000;
  var MAX_NAME_LEN = 80;
  /** The game's fish-inventory sort modes (module 34183, `I`). */
  var GAME_SORT_MODES = ['alphabetical', 'date', 'weight', 'rarity', 'money'];
  /** The game's sort direction values (module 34183, `E`). */
  var GAME_SORT_DIRECTIONS = ['desc', 'asc'];
  /** The game's default direction per mode (module 34183, `j`). */
  var GAME_SORT_DEFAULT_DIRECTION = {
    alphabetical: 'asc', date: 'desc', weight: 'desc', rarity: 'desc', money: 'desc'
  };
  /** The game's default sort mode when no valid stored value exists (module 34183 `md()`: "date"). */
  var GAME_SORT_DEFAULT_MODE = 'date';
  /** Ascending rarity tiers, the game's catalogue order (module 34183, `R`). */
  var TIER_ORDER = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Secret', 'Halloween', 'Christmas'];
  var QUALITIES = ['Pristine', 'Exquisite', 'Impressive', 'Fine', 'Decent'];
  var QUALITY_RANK = { Pristine: 5, Exquisite: 4, Impressive: 3, Fine: 2, Decent: 1 };
  var SELLABLE_RARITIES = ['Common', 'Uncommon', 'Rare'];
  /** Rare keeps its two top qualities; Common and Uncommon can sell any known quality. */
  var RARE_KEEP_QUALITIES = ['Pristine', 'Exquisite'];
  /** @param {string[]} list @returns {Record<string, boolean>} */
  function stringSet(list) {
    /** @type {Record<string, boolean>} */
    var out = Object.create(null);
    for (var i = 0; i < list.length; i++) out[list[i]] = true;
    return out;
  }
  var KNOWN_QUALITY_SET = stringSet(QUALITIES);
  var RARE_KEEP_QUALITY_SET = stringSet(RARE_KEEP_QUALITIES);
  /** The three species whose Shiny form does not get the x50 value multiplier. */
  var SHINY_NO_MULTIPLIER = ["Marlin's Boot", 'Lofee Bean Can', 'Pink Canny'];
  var AQUARIUM_DISPLAY_CAP = 50;
  /** Display labels for rule reason codes. */
  var REASON_LABELS = {
    aquarium: 'In aquarium',
    sold: 'Sold',
    shiny: 'Shiny',
    rarity: 'Epic+ / event',
    quality: 'Top quality',
    shards: 'Star Shards',
    best: 'Best of species',
    unknown: 'Unknown species or weight'
  };
  /** Order in which rule reasons are reported and displayed. */
  var RULE_REASON_ORDER = ['aquarium', 'sold', 'shiny', 'rarity', 'quality', 'shards', 'best', 'unknown'];
  var DEFAULT_RULES = {
    protectRarities: ['Epic', 'Legendary', 'Secret', 'Halloween', 'Christmas'],
    protectQualities: ['Pristine', 'Exquisite', 'Impressive'],
    protectShiny: true,
    protectShards: true,
    keepBestPerSpecies: true,
    allowRarities: []
  };

  /** @param {any} value */
  function isFiniteNumber(value) {
    return Number.isFinite(value);
  }

  /** @param {any} value */
  function isNonEmptyString(value) {
    return typeof value === 'string' && value.trim() !== '';
  }

  /** @param {any} value */
  function looksLikeQueryClient(value) {
    return !!value && typeof value === 'object' &&
      typeof value.getQueryData === 'function' &&
      typeof value.getQueryCache === 'function';
  }

  /** @param {any} raw */
  function accountScope(raw) {
    if (typeof raw !== 'string' && typeof raw !== 'number') return '';
    return String(raw).trim().slice(0, 100);
  }

  /**
   * The normalized fish record. `createdAt` is epoch ms (0 when unknown); `weight` is NaN when
   * unknown; `shardsSellPrice` is 0 when absent.
   * @typedef {{ id: any, name: string, weight: number, isShiny: boolean, isInAquarium: boolean,
   *   isSold: boolean, createdAt: number, shardsSellPrice: number }} InvFish
   */
  /**
   * @typedef {{ ok: true, scope: string, fish: InvFish[], skipped: number, truncated: number }
   *   | { ok: false, reason: 'no-client'|'no-inventory'|'account-conflict'|'malformed' }} InvSnapshot
   */
  /**
   * @typedef {{ key: string, id: any, name: string, weight: number, weightValid: boolean,
   *   isShiny: boolean, isInAquarium: boolean, isSold: boolean, createdAt: number,
   *   shardsSellPrice: number, rarity: string, quality: string, coins: number|null,
   *   shards: number, onDisplay: boolean, protected: boolean, reasons: string[],
   *   reasonsText: string[] }} InvRow
   */
  /**
   * @typedef {{ protectRarities: string[], protectQualities: string[], protectShiny: boolean,
   *   protectShards: boolean, keepBestPerSpecies: boolean, allowRarities: string[] }} InvRules
   */

  /** @param {any} rules @returns {InvRules} */
  function normalizeRules(rules) {
    /** @type {InvRules} */
    var out = {
      protectRarities: DEFAULT_RULES.protectRarities.slice(),
      protectQualities: DEFAULT_RULES.protectQualities.slice(),
      protectShiny: DEFAULT_RULES.protectShiny,
      protectShards: DEFAULT_RULES.protectShards,
      keepBestPerSpecies: DEFAULT_RULES.keepBestPerSpecies,
      allowRarities: []
    };
    if (!rules || typeof rules !== 'object') return out;
    if (Array.isArray(rules.protectRarities)) {
      out.protectRarities = rules.protectRarities.filter(isNonEmptyString);
    }
    if (Array.isArray(rules.protectQualities)) {
      out.protectQualities = rules.protectQualities.filter(isNonEmptyString);
    }
    if (Array.isArray(rules.allowRarities)) {
      out.allowRarities = rules.allowRarities.filter(isNonEmptyString);
    }
    if (typeof rules.protectShiny === 'boolean') out.protectShiny = rules.protectShiny;
    if (typeof rules.protectShards === 'boolean') out.protectShards = rules.protectShards;
    if (typeof rules.keepBestPerSpecies === 'boolean') out.keepBestPerSpecies = rules.keepBestPerSpecies;
    return out;
  }

  /**
   * Whether a known quality is kept at a rarity. Common and Uncommon have no quality protection
   * (any known quality is sellable); Rare keeps only Pristine and Exquisite; every other rarity
   * uses protectQualities (top three by default), so an explicit allow-tier override still keeps
   * its top qualities. Used by both analyze() and smartSellPlan() so both gates agree.
   * @param {string} rarity
   * @param {string} quality
   * @param {Record<string, boolean>} protectQuality
   */
  function qualityKeptFor(rarity, quality, protectQuality) {
    if (rarity === 'Common' || rarity === 'Uncommon') return false;
    if (rarity === 'Rare') return RARE_KEEP_QUALITY_SET[quality] === true;
    return protectQuality[quality] === true;
  }

  /**
   * The four in-memory rule overrides shown in the sheet's rules popover. Defaults protect
   * everything; enabling "Also allow Epic" removes Epic from protectRarities and adds it to
   * allowRarities so the fail-closed rarity gate stays honest for every other tier.
   * @param {{ allowEpic?: boolean, allowShiny?: boolean, allowShards?: boolean, keepBest?: boolean }} overrides
   * @returns {InvRules}
   */
  function rulesFromOverrides(overrides) {
    var o = overrides || {};
    var allowEpic = o.allowEpic === true;
    return {
      protectRarities: DEFAULT_RULES.protectRarities.filter(function (name) {
        return !(allowEpic && name === 'Epic');
      }),
      protectQualities: DEFAULT_RULES.protectQualities.slice(),
      protectShiny: o.allowShiny !== true,
      protectShards: o.allowShards !== true,
      keepBestPerSpecies: o.keepBest !== false,
      allowRarities: allowEpic ? ['Epic'] : []
    };
  }

  /**
   * The game's own quality thresholds (`getQuality` in the client):
   * t = max - min; Pristine at >= max - 0.1 t; n = 0.9 t / 4; Exquisite >= min + 3n;
   * Impressive >= min + 2n; Fine >= min + n; else Decent. Unknown species or weight -> Unknown.
   * @param {any} info
   * @param {any} weight
   */
  function qualityOf(info, weight) {
    if (!info || !info.known) return 'Unknown';
    if (!isFiniteNumber(weight)) return 'Unknown';
    var min = info.minWeight, max = info.maxWeight;
    if (!isFiniteNumber(min) || !isFiniteNumber(max)) return 'Unknown';
    var t = max - min;
    if (weight >= max - 0.1 * t) return 'Pristine';
    var n = 0.9 * t / 4;
    if (weight >= min + 3 * n) return 'Exquisite';
    if (weight >= min + 2 * n) return 'Impressive';
    if (weight >= min + n) return 'Fine';
    return 'Decent';
  }

  /**
   * The game's own coin value (`calculateGold` in the client): round(baseGold * (0.8 + 0.7 *
   * clamp01((weight - min) / (max - min)))), times 50 for Shiny except the three special
   * species. Returns null when the species or weight is unknown (never guess a value).
   * @param {any} info
   * @param {any} weight
   * @param {any} isShiny
   */
  function goldOf(info, weight, isShiny) {
    if (!info || !info.known) return null;
    if (!isFiniteNumber(weight) || weight <= 0) return null;
    var min = info.minWeight, max = info.maxWeight, base = info.baseGold;
    if (!isFiniteNumber(min) || !isFiniteNumber(max) || !isFiniteNumber(base)) return null;
    var t = max - min;
    var progress = t === 0 ? 0 : Math.max(0, Math.min(1, (weight - min) / t));
    var gold = Math.round(base * (0.8 + 0.7 * progress));
    var speciesName = info.base || info.name || '';
    if (isShiny && SHINY_NO_MULTIPLIER.indexOf(speciesName) < 0) gold *= 50;
    return gold;
  }

  /** @param {any} catalog */
  function ledgerFrom(catalog) {
    if (catalog && typeof catalog.speciesInfo === 'function') return catalog;
    if (root && root.AutoFishLedger && typeof root.AutoFishLedger.speciesInfo === 'function') return root.AutoFishLedger;
    return null;
  }

  /**
   * Fast path for the game's canonical `YYYY-MM-DDTHH:mm:ss.sssZ` timestamps. Any other string
   * falls back to Date.parse, so the result matches Date.parse for every input.
   * @param {string} s
   */
  function parseIsoTimestamp(s) {
    if (s.length !== 24 || s.charCodeAt(4) !== 45 || s.charCodeAt(7) !== 45 ||
      s.charCodeAt(10) !== 84 || s.charCodeAt(13) !== 58 || s.charCodeAt(16) !== 58 ||
      s.charCodeAt(19) !== 46 || s.charCodeAt(23) !== 90) return Date.parse(s);
    var a0 = s.charCodeAt(0), a1 = s.charCodeAt(1), a2 = s.charCodeAt(2), a3 = s.charCodeAt(3);
    var a5 = s.charCodeAt(5), a6 = s.charCodeAt(6), a8 = s.charCodeAt(8), a9 = s.charCodeAt(9);
    var a11 = s.charCodeAt(11), a12 = s.charCodeAt(12), a14 = s.charCodeAt(14), a15 = s.charCodeAt(15);
    var a17 = s.charCodeAt(17), a18 = s.charCodeAt(18), a20 = s.charCodeAt(20), a21 = s.charCodeAt(21), a22 = s.charCodeAt(22);
    if (((a0 - 48) >>> 0) > 9 || ((a1 - 48) >>> 0) > 9 || ((a2 - 48) >>> 0) > 9 || ((a3 - 48) >>> 0) > 9 ||
      ((a5 - 48) >>> 0) > 9 || ((a6 - 48) >>> 0) > 9 || ((a8 - 48) >>> 0) > 9 || ((a9 - 48) >>> 0) > 9 ||
      ((a11 - 48) >>> 0) > 9 || ((a12 - 48) >>> 0) > 9 || ((a14 - 48) >>> 0) > 9 || ((a15 - 48) >>> 0) > 9 ||
      ((a17 - 48) >>> 0) > 9 || ((a18 - 48) >>> 0) > 9 || ((a20 - 48) >>> 0) > 9 || ((a21 - 48) >>> 0) > 9 ||
      ((a22 - 48) >>> 0) > 9) return Date.parse(s);
    var y = (a0 - 48) * 1000 + (a1 - 48) * 100 + (a2 - 48) * 10 + a3 - 48;
    var mo = (a5 - 48) * 10 + a6 - 48, d = (a8 - 48) * 10 + a9 - 48;
    var h = (a11 - 48) * 10 + a12 - 48, mi = (a14 - 48) * 10 + a15 - 48;
    var se = (a17 - 48) * 10 + a18 - 48, ms = (a20 - 48) * 100 + (a21 - 48) * 10 + a22 - 48;
    if (y < 100 || mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || se > 59) return Date.parse(s);
    // Civil date to days since 1970-01-01 (Howard Hinnant's algorithm), matching Date.UTC/Date.parse.
    var yy = y - (mo <= 2 ? 1 : 0);
    var era = (yy / 400) | 0;
    var yoe = yy - era * 400;
    var doy = (((153 * (mo + (mo > 2 ? -3 : 9)) + 2) / 5) | 0) + d - 1;
    var doe = yoe * 365 + ((yoe / 4) | 0) - ((yoe / 100) | 0) + doy;
    var days = era * 146097 + doe - 719468;
    return days * 86400000 + h * 3600000 + mi * 60000 + se * 1000 + ms;
  }

  /**
   * Normalize one cached fish row. Returns null for a row with no usable name or id.
   * @param {any} raw
   * @returns {InvFish | null}
   */
  function normalizeFish(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (raw.id === null || raw.id === undefined) return null;
    if (typeof raw.id === 'string' && raw.id.trim() === '') return null;
    if (typeof raw.name !== 'string') return null;
    var name = raw.name.trim();
    if (name.length > MAX_NAME_LEN) name = name.slice(0, MAX_NAME_LEN);
    if (!name) return null;
    var weight = isFiniteNumber(raw.weight) && raw.weight > 0 ? raw.weight : NaN;
    var createdAt = 0;
    if (typeof raw.createdAt === 'number' && isFiniteNumber(raw.createdAt)) createdAt = raw.createdAt;
    else if (typeof raw.createdAt === 'string') {
      var parsed = parseIsoTimestamp(raw.createdAt);
      if (isFinite(parsed)) createdAt = parsed;
    }
    var shards = isFiniteNumber(raw.shardsSellPrice) && raw.shardsSellPrice > 0 ? raw.shardsSellPrice : 0;
    return {
      id: raw.id,
      name: name,
      weight: weight,
      isShiny: raw.isShiny === true,
      isInAquarium: raw.isInAquarium === true,
      isSold: raw.isSold === true,
      createdAt: createdAt,
      shardsSellPrice: shards
    };
  }

  /** @param {any[]} rows */
  function normalizeInventory(rows) {
    var fish = [];
    var skipped = 0;
    var truncated = 0;
    if (!Array.isArray(rows)) return { fish: fish, skipped: skipped, truncated: truncated };
    for (var i = 0; i < rows.length; i++) {
      var rec = normalizeFish(rows[i]);
      if (!rec) { skipped += 1; continue; }
      if (fish.length >= MAX_ROWS) { truncated += 1; continue; }
      fish.push(rec);
    }
    return { fish: fish, skipped: skipped, truncated: truncated };
  }

  /**
   * Every account id carried by the live game queries: `fishInventory`/`aquarium`/
   * `fishingJournal` key[1], `lobbyPlayer`/`pagedLobbyList` key[2], and `burrow-preview` key[1]
   * JSON first element. Mirrors the Species reader's scope list and adds the inventory queries.
   * @param {any[]} queries
   * @returns {string[]}
   */
  function collectScopesFromQueries(queries) {
    /** @type {string[]} */
    var scopes = [];
    for (var i = 0; i < queries.length; i++) {
      var key = queries[i] && queries[i].queryKey;
      if (!Array.isArray(key)) continue;
      var scope = '';
      if (key[0] === 'fishInventory' || key[0] === 'aquarium' || key[0] === 'fishingJournal') {
        scope = accountScope(key[1]);
      } else if (key[0] === 'lobbyPlayer' || key[0] === 'pagedLobbyList') {
        scope = accountScope(key[2]);
      } else if (key[0] === 'burrow-preview' && typeof key[1] === 'string') {
        try {
          var parts = JSON.parse(key[1]);
          if (Array.isArray(parts)) scope = accountScope(parts[0]);
        } catch (e) { /* not JSON: no scope from this key */ }
      }
      if (scope && scopes.indexOf(scope) < 0) scopes.push(scope);
    }
    return scopes;
  }

  /** @param {any} client @returns {string[]} */
  function collectScopes(client) {
    if (!looksLikeQueryClient(client)) return [];
    var queries = [];
    try {
      var cache = client.getQueryCache();
      queries = cache && typeof cache.getAll === 'function' ? cache.getAll() : [];
    } catch (e) { return []; }
    return collectScopesFromQueries(queries);
  }

  /**
   * The single account scope in the cache, or '' when there is none or more than one.
   * @param {any} client
   */
  function singleAccountScope(client) {
    var scopes = collectScopes(client);
    return scopes.length === 1 ? scopes[0] : '';
  }

  /**
   * One query-cache pass over an already-found QueryClient. Accepts only `["fishInventory", uid]`
   * entries whose cached value is an array. No network, no token, no storage, no cache of rows.
   * @param {any} client
   * @returns {InvSnapshot}
   */
  function readCache(client) {
    if (!looksLikeQueryClient(client)) return { ok: false, reason: 'no-client' };
    var queries = [];
    try {
      var cache = client.getQueryCache();
      queries = cache && typeof cache.getAll === 'function' ? cache.getAll() : [];
    } catch (e) { return { ok: false, reason: 'no-client' }; }
    var scopes = collectScopesFromQueries(queries);
    /** @type {any[] | null} */
    var best = null;
    var bestAt = -1, sawInventory = false;
    for (var i = 0; i < queries.length; i++) {
      var query = queries[i];
      var key = query && query.queryKey;
      if (!Array.isArray(key) || key[0] !== 'fishInventory') continue;
      sawInventory = true;
      var data = query.state && query.state.data;
      if (!Array.isArray(data)) continue;
      var at = Number(query.state && query.state.dataUpdatedAt) || 0;
      if (!best || at >= bestAt) { best = data; bestAt = at; }
    }
    if (!sawInventory || !best) return { ok: false, reason: 'no-inventory' };
    if (scopes.length > 1) return { ok: false, reason: 'account-conflict' };
    if (scopes.length !== 1) return { ok: false, reason: 'account-conflict' };
    var normalized = normalizeInventory(best);
    if (best.length > 0 && normalized.fish.length === 0) return { ok: false, reason: 'malformed' };
    return {
      ok: true,
      scope: scopes[0],
      fish: normalized.fish,
      skipped: normalized.skipped,
      truncated: normalized.truncated
    };
  }

  /**
   * Stateless reader factory. `read()` finds the QueryClient through the Species reader's
   * `findQueryClient(doc)` (or the injected journal API in tests) and reads the cache fresh.
   * @param {any} win
   * @param {any} doc
   * @param {any} [journal]
   */
  function createReader(win, doc, journal) {
    return {
      read: function () {
        try {
          var api = journal || (root && root.AutoFishGameJournal);
          if (!api || typeof api.findQueryClient !== 'function') return { ok: false, reason: 'no-client' };
          var client = api.findQueryClient(doc || (win && win.document));
          if (!client) return { ok: false, reason: 'no-client' };
          return readCache(client);
        } catch (e) {
          return { ok: false, reason: 'no-client' };
        }
      }
    };
  }

  /** @param {any} win @param {any} doc */
  function read(win, doc) {
    return createReader(win, doc).read();
  }

  /** @param {any} a @param {any} b */
  function rawIdCompare(a, b) {
    return a < b ? -1 : (a > b ? 1 : 0);
  }

  /** @param {string} name */
  function nameKeyOf(name) {
    return String(name || '').trim().toLowerCase();
  }

  /**
   * Top 50 aquarium fish by coin value (money desc, date desc, raw id asc). Returns keys in
   * display order; fish with unknown value sort last. Sold fish never display.
   * @param {InvFish[]} fish
   * @param {any} [catalog]
   * @returns {string[]}
   */
  function aquariumDisplayIds(fish, catalog) {
    var ledger = ledgerFrom(catalog);
    var cache = Object.create(null);
    function infoFor(name) {
      if (!Object.prototype.hasOwnProperty.call(cache, name)) {
        var info = null;
        if (ledger) { try { info = ledger.speciesInfo(name); } catch (e) { info = null; } }
        cache[name] = info || null;
      }
      return cache[name];
    }
    var list = [];
    var rows = Array.isArray(fish) ? fish : [];
    for (var i = 0; i < rows.length; i++) {
      var f = rows[i];
      if (!f || f.isSold || !f.isInAquarium) continue;
      var coins = goldOf(infoFor(f.name), f.weight, f.isShiny);
      list.push({ f: f, coins: coins === null ? -Infinity : coins });
    }
    list.sort(function (a, b) {
      if (a.coins !== b.coins) return b.coins - a.coins;
      return (b.f.createdAt - a.f.createdAt) || rawIdCompare(a.f.id, b.f.id);
    });
    return list.slice(0, AQUARIUM_DISPLAY_CAP).map(function (r) { return String(r.f.id); });
  }

  /**
   * Exact equality for the fish fields read by analyze(). Compares the incoming fish with the
   * fields kept on the last analyzed rows, so a fresh normalization with the same values hits.
   * @param {any[]} fish
   * @param {InvRow[]} rows
   */
  function sameAnalyzeFish(fish, rows) {
    if (!Array.isArray(fish) || !rows || fish.length !== rows.length) return false;
    for (var i = 0; i < fish.length; i++) {
      var f = fish[i], row = rows[i];
      if (!f || !row) return false;
      if (f.id !== row.id || f.name !== row.name || f.isShiny !== row.isShiny ||
        f.isInAquarium !== row.isInAquarium || f.isSold !== row.isSold ||
        f.createdAt !== row.createdAt || f.shardsSellPrice !== row.shardsSellPrice) return false;
      if (!(f.weight === row.weight || (f.weight !== f.weight && row.weight !== row.weight))) return false;
    }
    return true;
  }

  /**
   * Build the analyzed rows for a snapshot under the given rules. Pure: no DOM, no storage.
   * An optional caller-owned `memo` object reuses its last result when fish fields, normalized
   * rules and ledger identity match; the returned rows are then shared and read-only. Without
   * `memo`, every call returns fresh mutable rows. A custom catalogue must be replaced (new
   * object) if its species data changes, because its identity is part of the memo check.
   * @param {any} snapshot
   * @param {any} [rules]
   * @param {any} [catalog]
   * @param {any} [memo]
   * @returns {InvRow[]}
   */
  function analyze(snapshot, rules, catalog, memo) {
    if (!snapshot || !snapshot.ok || !Array.isArray(snapshot.fish)) return [];
    var r = normalizeRules(rules);
    var rulesKey = JSON.stringify(r);
    var ledger = ledgerFrom(catalog);
    var fish = snapshot.fish;
    if (memo && memo.rows && memo.ledger === ledger && memo.rulesKey === rulesKey &&
      sameAnalyzeFish(fish, memo.rows)) return memo.rows;
    var infoCache = Object.create(null);
    /** @param {string} name */
    function infoFor(name) {
      if (!Object.prototype.hasOwnProperty.call(infoCache, name)) {
        var info = null;
        if (ledger) { try { info = ledger.speciesInfo(name); } catch (e) { info = null; } }
        infoCache[name] = info || null;
      }
      return infoCache[name];
    }
    var nameKeys = Object.create(null);
    /** @param {string} name */
    function nameKeyFor(name) {
      var key = nameKeys[name];
      if (key === undefined) { key = nameKeys[name] = nameKeyOf(name); }
      return key;
    }
    /** @type {Record<string, boolean>} */
    var protectRarity = Object.create(null);
    for (var pr = 0; pr < r.protectRarities.length; pr++) protectRarity[r.protectRarities[pr]] = true;
    /** @type {Record<string, boolean>} */
    var protectQuality = Object.create(null);
    for (var pq = 0; pq < r.protectQualities.length; pq++) protectQuality[r.protectQualities[pq]] = true;
    var displayKeys = Object.create(null);
    var displayList = aquariumDisplayIds(fish, ledger);
    for (var d = 0; d < displayList.length; d++) displayKeys[displayList[d]] = true;
    // Best (heaviest) unsold copy of each species across inventory and aquarium.
    var bestBySpecies = Object.create(null);
    for (var b = 0; b < fish.length; b++) {
      var bf = fish[b];
      if (!bf || bf.isSold) continue;
      var nk = nameKeyFor(bf.name);
      var cur = bestBySpecies[nk];
      var bw = isFiniteNumber(bf.weight) ? bf.weight : -Infinity;
      if (!cur) { bestBySpecies[nk] = { key: String(bf.id), weight: bw, id: bf.id }; continue; }
      if (bw > cur.weight || (bw === cur.weight && rawIdCompare(bf.id, cur.id) < 0)) {
        bestBySpecies[nk] = { key: String(bf.id), weight: bw, id: bf.id };
      }
    }
    var keepBest = r.keepBestPerSpecies;
    var protectShiny = r.protectShiny;
    var protectShards = r.protectShards;
    var qualityText = Object.create(null);
    var rarityText = Object.create(null);
    /** @type {InvRow[]} */
    var rows = [];
    for (var i = 0; i < fish.length; i++) {
      var f = fish[i];
      var key = String(f.id);
      var info = infoFor(f.name);
      var known = !!(info && info.known);
      var weight = f.weight;
      var weightValid = isFiniteNumber(weight);
      var quality = qualityOf(info, weight);
      var coins = goldOf(info, weight, f.isShiny);
      var rarity = known && info.rarity ? String(info.rarity) : '';
      var shards = f.shardsSellPrice > 0 ? f.shardsSellPrice : 0;
      var onDisplay = !!displayKeys[key];
      /** @type {string[]} */
      var reasons = [];
      /** @type {string[]} */
      var reasonsText = [];
      if (f.isSold) {
        reasons.push('sold');
        reasonsText.push(REASON_LABELS.sold);
      } else {
        if (f.isInAquarium) { reasons.push('aquarium'); reasonsText.push(REASON_LABELS.aquarium); }
        if (!known || !weightValid) { reasons.push('unknown'); reasonsText.push(REASON_LABELS.unknown); }
        if (known && rarity && protectRarity[rarity]) {
          reasons.push('rarity');
          var rarText = rarityText[rarity];
          if (rarText === undefined) rarText = rarityText[rarity] = rarity + ' rarity';
          reasonsText.push(rarText);
        }
        if (quality !== 'Unknown' && qualityKeptFor(rarity, quality, protectQuality)) {
          reasons.push('quality');
          var qualText = qualityText[quality];
          if (qualText === undefined) qualText = qualityText[quality] = quality + ' quality';
          reasonsText.push(qualText);
        }
        if (f.isShiny && protectShiny) { reasons.push('shiny'); reasonsText.push(REASON_LABELS.shiny); }
        if (shards > 0 && protectShards) { reasons.push('shards'); reasonsText.push(REASON_LABELS.shards); }
        if (keepBest) {
          var best = bestBySpecies[nameKeyFor(f.name)];
          if (best && best.key === key) { reasons.push('best'); reasonsText.push(REASON_LABELS.best); }
        }
      }
      rows.push({
        key: key,
        id: f.id,
        name: f.name,
        weight: weight,
        weightValid: weightValid,
        isShiny: f.isShiny,
        isInAquarium: f.isInAquarium,
        isSold: f.isSold,
        createdAt: f.createdAt,
        shardsSellPrice: f.shardsSellPrice,
        rarity: rarity,
        quality: quality,
        coins: coins,
        shards: shards,
        onDisplay: onDisplay,
        protected: reasons.length > 0,
        reasons: reasons,
        reasonsText: reasonsText
      });
    }
    if (memo) { memo.rows = rows; memo.rulesKey = rulesKey; memo.ledger = ledger; }
    return rows;
  }

  /**
   * Smart-sell plan from analyzed rows. Fail closed: picks are inventory rows that carry no
   * protection reason, have a sellable rarity (Common/Uncommon/Rare, or an explicitly allowed
   * tier such as Epic) and a known quality that is not kept at that rarity: any quality for
   * Common/Uncommon, Impressive/Fine/Decent for Rare, and Fine/Decent for allowed higher tiers.
   * Shiny fish stay protected unless protectShiny is explicitly false. Sorted lowest coins
   * first, then weight asc, name, key. `skipped` counts unsold rows by each reason code.
   * @param {InvRow[]} rows
   * @param {any} [rules]
   */
  function smartSellPlan(rows, rules) {
    var r = normalizeRules(rules);
    var list = Array.isArray(rows) ? rows : [];
    var pickRows = [];
    /** @type {Record<string, boolean>} */
    var protectQuality = Object.create(null);
    for (var pq = 0; pq < r.protectQualities.length; pq++) protectQuality[r.protectQualities[pq]] = true;
    /** @type {Record<string, number>} */
    var skipped = {};
    for (var s = 0; s < RULE_REASON_ORDER.length; s++) skipped[RULE_REASON_ORDER[s]] = 0;
    for (var i = 0; i < list.length; i++) {
      var row = list[i];
      if (!row || row.isSold) continue;
      for (var j = 0; j < row.reasons.length; j++) {
        var code = row.reasons[j];
        if (Object.prototype.hasOwnProperty.call(skipped, code)) skipped[code] += 1;
      }
      if (row.protected || row.isInAquarium) continue;
      var rarityOk = row.rarity !== '' && (SELLABLE_RARITIES.indexOf(row.rarity) >= 0 || r.allowRarities.indexOf(row.rarity) >= 0);
      if (!rarityOk) { skipped.rarity += (row.reasons.indexOf('rarity') >= 0 ? 0 : 1); continue; }
      if (KNOWN_QUALITY_SET[row.quality] !== true || qualityKeptFor(row.rarity, row.quality, protectQuality)) {
        skipped.quality += (row.reasons.indexOf('quality') >= 0 ? 0 : 1);
        continue;
      }
      pickRows.push(row);
    }
    pickRows.sort(function (a, b) {
      var ac = a.coins === null ? Infinity : a.coins, bc = b.coins === null ? Infinity : b.coins;
      if (ac !== bc) return ac - bc;
      var aw = isFiniteNumber(a.weight) ? a.weight : Infinity, bw = isFiniteNumber(b.weight) ? b.weight : Infinity;
      if (aw !== bw) return aw - bw;
      var n = String(a.name).localeCompare(String(b.name));
      if (n) return n;
      return String(a.key).localeCompare(String(b.key));
    });
    var coins = 0, shards = 0, picks = [];
    for (var p = 0; p < pickRows.length; p++) {
      picks.push(pickRows[p].key);
      if (isFiniteNumber(pickRows[p].coins)) coins += pickRows[p].coins;
      if (isFiniteNumber(pickRows[p].shards)) shards += pickRows[p].shards;
    }
    return { picks: picks, count: picks.length, coins: coins, shards: shards, skipped: skipped };
  }

  /**
   * Filter rows by view, search text and the toolbar filters (AND). Sold rows are always out.
   * @param {InvRow[]} rows
   * @param {any} state
   */
  function filterRows(rows, state) {
    var s = state || {};
    var view = s.view === 'aquarium' ? 'aquarium' : 'inventory';
    var query = typeof s.query === 'string' ? s.query.trim().toLowerCase().slice(0, MAX_NAME_LEN) : '';
    var rarities = Array.isArray(s.rarities) ? s.rarities.filter(isNonEmptyString) : [];
    var qualities = Array.isArray(s.qualities) ? s.qualities.filter(isNonEmptyString) : [];
    var list = Array.isArray(rows) ? rows : [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var row = list[i];
      if (!row || row.isSold) continue;
      if (row.isInAquarium !== (view === 'aquarium')) continue;
      if (query && String(row.name).toLowerCase().indexOf(query) < 0) continue;
      if (rarities.length && rarities.indexOf(row.rarity) < 0) continue;
      if (qualities.length && qualities.indexOf(row.quality) < 0) continue;
      if (s.shinyOnly === true && !row.isShiny) continue;
      if (s.shardsOnly === true && !(row.shards > 0)) continue;
      if (s.keptOnly === true && !row.protected) continue;
      out.push(row);
    }
    return out;
  }

  /** @param {string} sort @param {any} row */
  function sortKeyOf(sort, row) {
    if (sort === 'rarity') {
      var tier = TIER_ORDER.indexOf(row.rarity);
      return tier >= 0 ? tier : null;
    }
    if (sort === 'quality') {
      var rank = QUALITY_RANK[row.quality];
      return typeof rank === 'number' ? rank : null;
    }
    if (sort === 'weight') return isFiniteNumber(row.weight) ? row.weight : null;
    if (sort === 'name') return String(row.name || '');
    if (sort === 'newest') return row.createdAt > 0 ? row.createdAt : null;
    return isFiniteNumber(row.coins) ? row.coins : null;
  }

  /**
   * Sort analyzed rows. Unknown values (null coins, unknown quality/rarity/weight/date) sort
   * last in both directions. Tie-break: name asc, then key asc. Defaults: value desc.
   * @param {InvRow[]} rows
   * @param {string} [sort]
   * @param {string} [dir]
   */
  function sortRows(rows, sort, dir) {
    var rawSort = typeof sort === 'string' ? sort : '';
    var key = ['value', 'rarity', 'quality', 'weight', 'name', 'newest'].indexOf(rawSort) >= 0 ? rawSort : 'value';
    var sign = dir === 'asc' ? 1 : -1;
    var list = (Array.isArray(rows) ? rows : []).slice();
    list.sort(function (a, b) {
      var av = sortKeyOf(key, a), bv = sortKeyOf(key, b);
      var an = av === null, bn = bv === null;
      if (an !== bn) return an ? 1 : -1;
      var d = 0;
      if (!an) {
        if (typeof av === 'string') d = av.localeCompare(String(bv));
        else d = av - bv;
      }
      if (d) return sign * d;
      var n = String(a.name || '').localeCompare(String(b.name || ''));
      if (n) return n;
      return String(a.key).localeCompare(String(b.key));
    });
    return list;
  }

  /**
   * The game's own fish list order (client module 34183, `G()`): filter `!isSold` and the view
   * (`aquarium` = isInAquarium, otherwise !isInAquarium), then
   * `sign * compare(a,b) || date(b) - date(a) || (a.id < b.id ? -1 : +(a.id > b.id))`.
   * Used by the bridge to verify the game's tile order before it selects anything.
   * @param {InvFish[]} fish
   * @param {string} view
   * @param {string} [mode]
   * @param {string} [direction]
   * @param {any} [catalog]
   * @returns {InvFish[]}
   */
  function gameOrder(fish, view, mode, direction, catalog) {
    var rawMode = typeof mode === 'string' ? mode : '';
    var m = GAME_SORT_MODES.indexOf(rawMode) >= 0 ? rawMode : GAME_SORT_DEFAULT_MODE;
    var rawDir = typeof direction === 'string' ? direction : '';
    var d = GAME_SORT_DIRECTIONS.indexOf(rawDir) >= 0 ? rawDir : GAME_SORT_DEFAULT_DIRECTION[m];
    var sign = d === 'asc' ? 1 : -1;
    var ledger = ledgerFrom(catalog);
    var infoCache = Object.create(null);
    /** @param {string} name */
    function infoFor(name) {
      if (!Object.prototype.hasOwnProperty.call(infoCache, name)) {
        var info = null;
        if (ledger) { try { info = ledger.speciesInfo(name); } catch (e) { info = null; } }
        infoCache[name] = info || null;
      }
      return infoCache[name];
    }
    /** @param {InvFish} f */
    function timeOf(f) {
      return isFiniteNumber(f.createdAt) ? f.createdAt : 0;
    }
    /** @param {InvFish} f */
    function tierOf(f) {
      var info = infoFor(f.name);
      return info && info.known ? TIER_ORDER.indexOf(info.rarity) : -1;
    }
    /** @param {InvFish} f */
    function coinsOf(f) {
      var coins = goldOf(infoFor(f.name), f.weight, f.isShiny);
      return coins === null ? 0 : coins;
    }
    var keyOf = {
      alphabetical: function (a, b) { return a.name.localeCompare(b.name); },
      date: function (a, b) { return timeOf(a) - timeOf(b); },
      weight: function (a, b) { return a.weight - b.weight; },
      rarity: function (a, b) { return tierOf(a) - tierOf(b); },
      money: function (a, b) { return coinsOf(a) - coinsOf(b); }
    };
    var list = (Array.isArray(fish) ? fish : []).filter(function (f) {
      if (!f || f.isSold) return false;
      return view === 'aquarium' ? !!f.isInAquarium : !f.isInAquarium;
    });
    var compare = keyOf[m];
    list.sort(function (a, b) {
      return sign * compare(a, b) || (timeOf(b) - timeOf(a)) || rawIdCompare(a.id, b.id);
    });
    return list;
  }

  return {
    MAX_ROWS: MAX_ROWS,
    MAX_NAME_LEN: MAX_NAME_LEN,
    GAME_SORT_MODES: GAME_SORT_MODES,
    GAME_SORT_DIRECTIONS: GAME_SORT_DIRECTIONS,
    GAME_SORT_DEFAULT_DIRECTION: GAME_SORT_DEFAULT_DIRECTION,
    GAME_SORT_DEFAULT_MODE: GAME_SORT_DEFAULT_MODE,
    TIER_ORDER: TIER_ORDER,
    QUALITIES: QUALITIES,
    QUALITY_RANK: QUALITY_RANK,
    SELLABLE_RARITIES: SELLABLE_RARITIES,
    RARE_KEEP_QUALITIES: RARE_KEEP_QUALITIES,
    SHINY_NO_MULTIPLIER: SHINY_NO_MULTIPLIER,
    AQUARIUM_DISPLAY_CAP: AQUARIUM_DISPLAY_CAP,
    REASON_LABELS: REASON_LABELS,
    RULE_REASON_ORDER: RULE_REASON_ORDER,
    DEFAULT_RULES: DEFAULT_RULES,
    normalizeRules: normalizeRules,
    rulesFromOverrides: rulesFromOverrides,
    qualityOf: qualityOf,
    goldOf: goldOf,
    normalizeFish: normalizeFish,
    normalizeInventory: normalizeInventory,
    singleAccountScope: singleAccountScope,
    readCache: readCache,
    createReader: createReader,
    read: read,
    aquariumDisplayIds: aquariumDisplayIds,
    analyze: analyze,
    smartSellPlan: smartSellPlan,
    filterRows: filterRows,
    sortRows: sortRows,
    gameOrder: gameOrder
  };
});
