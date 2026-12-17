// @ts-check
/* src/receipt.js — pure run receipts for the Last run panel row.
 *
 * A receipt is an aggregate, never an attempt log: counts, intervals, pause buckets, reload
 * reasons, the best catch and the guard/blind snapshot. It takes plain state in and returns plain
 * data; no DOM, storage, clocks or fetch belong in this file.
 *
 * UMD: browser global AutoFishReceipt, CommonJS require('./src/receipt.js').
 */
/**
 * @param {any} root
 * @param {() => Record<string, any>} factory
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AutoFishReceipt = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = 1;
  var LIMIT = 5;
  var EVENT_CAP = 80;
  var RELOAD_CAP = 20;
  var KEY_PREFIX = 'autofish:receipt:v1:';
  var RARITY_RANK = { Common: 0, Uncommon: 1, Rare: 2, Epic: 3, Legendary: 4, Secret: 5, Halloween: 6, Christmas: 7 };

  /** @param {any} n @returns {number | null} */
  function finite(n) {
    return typeof n === 'number' && isFinite(n) ? n : null;
  }
  /** @param {any} n @returns {number} */
  function nonNegative(n) {
    var v = finite(n);
    return v == null ? 0 : Math.max(0, v);
  }
  /** @param {any} n @returns {number} */
  function integer(n) {
    var v = finite(n);
    return v == null ? 0 : Math.max(0, Math.round(v));
  }
  /** @param {any} v @param {number} [max] @returns {string} */
  function cleanText(v, max) {
    var s = v == null ? '' : String(v).replace(/\s+/g, ' ').trim();
    var cap = max == null ? 160 : max;
    return s.length > cap ? s.slice(0, cap) : s;
  }
  /** @param {any} value @returns {number | null} */
  function timestamp(value) {
    // exportRun() dates the run in ISO, while the panel and attempt rows use wall-clock ms. Accept
    // both so the documented export-only contract is real, not only the panel's numeric path.
    var n = finite(value);
    if (n == null && typeof value === 'string' && value) {
      var parsed = Date.parse(value);
      n = isFinite(parsed) ? parsed : null;
    }
    return n != null && n > 0 ? Math.round(n) : null;
  }

  /**
   * Attempt wall clock. `F.exportRun()` serializes compact rows with `t`; the run-summary map uses
   * `startAt`. Prefer `startAt`, then `t`, so both documented shapes scope the same way.
   * @param {any} a @returns {number | null}
   */
  function attemptAt(a) {
    if (!a || typeof a !== 'object') return null;
    var at = timestamp(a.startAt);
    return at != null ? at : timestamp(a.t);
  }

  /** A catch is "best" by weight when both have one; otherwise the rarer species wins. */
  function compareBest(a, b) {
    if (!a) return b || null;
    if (!b) return a;
    var aw = finite(a.weightKg), bw = finite(b.weightKg);
    if (aw != null || bw != null) {
      if (aw == null) return b;
      if (bw == null) return a;
      if (aw !== bw) return aw > bw ? a : b;
    }
    var ar = RARITY_RANK[a.rarity] == null ? -1 : RARITY_RANK[a.rarity];
    var br = RARITY_RANK[b.rarity] == null ? -1 : RARITY_RANK[b.rarity];
    if (ar !== br) return ar > br ? a : b;
    return (finite(a.at) || 0) >= (finite(b.at) || 0) ? a : b;
  }

  /** @param {any} v */
  function normalizeBest(v) {
    if (!v || typeof v !== 'object') return null;
    var species = cleanText(v.species, 80);
    if (!species) return null;
    var kg = finite(v.weightKg);
    return {
      species: species,
      rarity: cleanText(v.rarity, 24) || null,
      weightKg: kg == null ? null : +kg.toFixed(3),
      weight: cleanText(v.weight, 24) || null,
      at: timestamp(v.at),
    };
  }

  /**
   * One attempt in the long field names. `exportRun()` stores compact rows (`v`, `sp`, `r`, `t`),
   * while older callers and tests use `verdict`, `species`, `rarity`, `startAt`; accept both.
   * @param {any} a @returns {any | null}
   */
  function normalizeAttempt(a) {
    if (!a || typeof a !== 'object') return null;
    return {
      verdict: a.verdict != null ? a.verdict : (a.v != null ? a.v : null),
      species: a.species != null ? a.species : (a.sp != null ? a.sp : null),
      rarity: a.rarity != null ? a.rarity : (a.r != null ? a.r : null),
      weightKg: finite(a.weightKg),
      weight: a.weight,
      startAt: attemptAt(a),
    };
  }

  /** @param {any[]} attempts */
  function bestFromAttempts(attempts) {
    var best = null;
    for (var i = 0; i < attempts.length; i++) {
      var a = attempts[i];
      if (!a || a.verdict !== 'caught' || !a.species) continue;
      best = compareBest(best, normalizeBest({
        species: a.species, rarity: a.rarity, weightKg: a.weightKg,
        weight: a.weight, at: attemptAt(a),
      }));
    }
    return best;
  }

  /** @param {any} e */
  function normalizeEvent(e) {
    if (!e || typeof e !== 'object') return null;
    var at = timestamp(e.at);
    var type = cleanText(e.type, 20);
    if (at == null || !type) return null;
    var out = {
      at: at,
      type: type,
      reason: cleanText(e.reason, 40) || null,
    };
    if (type === 'pause' && e.ms != null) out.ms = Math.min(24 * 60 * 60 * 1000, nonNegative(e.ms));
    if (type === 'reload') {
      out.outcome = cleanText(e.outcome, 20) || 'reloaded';
      out.continued = e.continued == null
        ? !(out.outcome === 'reload-failed' || out.outcome === 'refused')
        : e.continued !== false;
    }
    return out;
  }

  /** @param {any[]} list */
  function normalizeEvents(list) {
    var out = [];
    /** @type {Record<string, number>} */
    var seen = {};
    for (var i = 0; i < list.length; i++) {
      var e = normalizeEvent(list[i]);
      if (!e) continue;
      // An optimistic reload event and its amended failure share at/reason; the later record is
      // the final one, so replace rather than keep both. Other event types keep their full key.
      var key = (e.type === 'reload' || e.type === 'pause')
        ? [e.at, e.type, e.reason].join('|')
        : [e.at, e.type, e.reason, e.outcome, e.ms].join('|');
      if (seen[key] != null) {
        out[seen[key]] = e;
        continue;
      }
      seen[key] = out.length;
      out.push(e);
    }
    out.sort(function (a, b) { return a.at - b.at; });
    return out.length > EVENT_CAP ? out.slice(out.length - EVENT_CAP) : out;
  }

  /** @param {any} r */
  function normalizeReload(r) {
    if (!r || typeof r !== 'object') return null;
    var at = timestamp(r.at);
    if (at == null) return null;
    var outcome = cleanText(r.outcome, 20) || 'reloaded';
    return {
      at: at,
      reason: cleanText(r.reason, 40) || 'unknown',
      outcome: outcome,
      continued: r.continued == null
        ? !(outcome === 'reload-failed' || outcome === 'refused')
        : r.continued !== false,
    };
  }

  /** @param {any[]} list */
  function normalizeReloads(list) {
    var out = [];
    /** @type {Record<string, number>} */
    var seen = {};
    for (var i = 0; i < list.length; i++) {
      var r = normalizeReload(list[i]);
      if (!r) continue;
      // One navigation per timestamp/reason. The amended outcome replaces the optimistic one.
      var key = [r.at, r.reason].join('|');
      if (seen[key] != null) {
        out[seen[key]] = r;
        continue;
      }
      seen[key] = out.length;
      out.push(r);
    }
    out.sort(function (a, b) { return a.at - b.at; });
    return out.length > RELOAD_CAP ? out.slice(out.length - RELOAD_CAP) : out;
  }

  /** Pause buckets are the close-out milliseconds recorded on pause events. */
  function pauseTotals(events) {
    var byReason = {};
    var total = 0;
    for (var i = 0; i < events.length; i++) {
      var e = events[i];
      if (e.type !== 'pause' || !finite(e.ms)) continue;
      var reason = e.reason || 'other';
      byReason[reason] = (byReason[reason] || 0) + e.ms;
      total += e.ms;
    }
    var rows = Object.keys(byReason).map(function (reason) {
      return { reason: reason, ms: Math.round(byReason[reason]) };
    }).sort(function (a, b) { return b.ms - a.ms || (a.reason < b.reason ? -1 : 1); });
    return { totalMs: Math.round(total), byReason: rows };
  }

  /** @param {any} value */
  function shallowFacts(value) {
    if (!value || typeof value !== 'object') return null;
    var out = {};
    for (var k in value) {
      if (!Object.prototype.hasOwnProperty.call(value, k)) continue;
      var v = value[k];
      if (v == null || typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') out[k] = v;
    }
    return out;
  }

  /**
   * Summarize one run. The export is the authority for attempts/caught/lost; session state is the
   * authority for the wall duration and the stop reason.
   *
   * @param {any} input
   * @returns {any | null} null when no start time exists (an idle panel has no receipt)
   */
  function summarize(input) {
    var i = input || {};
    var exp = i.export && typeof i.export === 'object' ? i.export : {};
    var session = i.session && typeof i.session === 'object' ? i.session : {};
    var run = i.run && typeof i.run === 'object' ? i.run : (exp.run && typeof exp.run === 'object' ? exp.run : {});
    var attempts = (Array.isArray(i.attempts) ? i.attempts : (Array.isArray(exp.attempts) ? exp.attempts : []))
      .map(normalizeAttempt).filter(function (a) { return !!a; });
    var startedAt = timestamp(session.startedAt) || timestamp(exp.startedAt);
    if (startedAt == null) return null;
    var endedAt = timestamp(i.endedAt) || timestamp(exp.endedAt) || timestamp(i.now) || startedAt;
    if (endedAt < startedAt) endedAt = startedAt;
    var fishingMs = nonNegative(session.fishingMs);
    var durationMs = Math.max(fishingMs, endedAt - startedAt);
    var events = normalizeEvents(Array.isArray(i.events) ? i.events : []);
    // Explicit reload records are the authority when both shapes carry the same navigation: an
    // event without a `continued` flag must not overwrite an explicit `continued:false`.
    var reloads = normalizeReloads(events.filter(function (e) {
      return e.type === 'reload';
    }).concat(Array.isArray(i.reloads) ? i.reloads : []));
    var pauses = pauseTotals(events);
    // exportRun() merges the page's live ring with up to 250 stored rows from earlier runs, and its
    // `run` summary covers all of them. Scope timed attempts to this run before counting, or the row
    // labelled Last run silently reports the profile's history. If no attempt carries a wall clock
    // (legacy rows), fall back to the export's own summary rather than claiming zero.
    var scopedAttempts = attempts;
    var timedAttempts = [];
    for (var ai = 0; ai < attempts.length; ai++) {
      if (attemptAt(attempts[ai]) != null) timedAttempts.push(attempts[ai]);
    }
    var useAttempts = timedAttempts.length > 0;
    var runStart = /** @type {number} */ (startedAt);
    if (useAttempts) {
      scopedAttempts = timedAttempts.filter(function (a) {
        var at = attemptAt(a);
        return at != null && at >= runStart;
      });
    }
    var attemptsCount, caught, lost, catchRate;
    if (useAttempts) {
      attemptsCount = scopedAttempts.length;
      caught = scopedAttempts.filter(function (a) { return a && a.verdict === 'caught'; }).length;
      lost = scopedAttempts.filter(function (a) { return a && a.verdict === 'lost'; }).length;
      catchRate = attemptsCount ? caught / attemptsCount : null;
    } else {
      attemptsCount = finite(run.attempts) != null ? integer(run.attempts) : attempts.length;
      caught = finite(run.caught) != null ? integer(run.caught) : attempts.filter(function (a) { return a && a.verdict === 'caught'; }).length;
      lost = finite(run.lost) != null ? integer(run.lost) : attempts.filter(function (a) { return a && a.verdict === 'lost'; }).length;
      catchRate = finite(run.catchRate);
      if (catchRate == null) catchRate = attemptsCount ? caught / attemptsCount : null;
    }
    var best = normalizeBest(i.bestCatch) || (useAttempts ? bestFromAttempts(scopedAttempts) : normalizeBest(run.bestCatch)) || bestFromAttempts(scopedAttempts);
    return {
      v: VERSION,
      version: cleanText(i.version || exp.version, 24) || null,
      profile: cleanText(i.profile || exp.profile, 40) || 'default',
      startedAt: startedAt,
      endedAt: endedAt,
      durationMs: Math.round(durationMs),
      fishingMs: Math.round(fishingMs),
      mode: cleanText(session.mode, 12) || null,
      stopReason: cleanText(session.stopReason || i.stopReason, 40) || null,
      catches: caught,
      attempts: attemptsCount,
      losses: lost,
      catchRate: catchRate == null ? null : +catchRate.toFixed(4),
      bestCatch: best,
      pauseMs: pauses.totalMs,
      pauses: pauses.byReason,
      reloads: reloads,
      reloadCount: reloads.length,
      events: events,
      guard: shallowFacts(i.guard || exp.guard),
      blind: shallowFacts(i.blind || exp.blind),
      lastBlindReload: shallowFacts(i.lastBlindReload),
      lastStall: shallowFacts(i.lastStall),
      lastResultMissing: shallowFacts(i.lastResultMissing),
      open: i.open === true,
    };
  }

  /** @param {any} v @returns {any | null} */
  function normalizeReceipt(v) {
    if (!v || typeof v !== 'object') return null;
    var startedAt = timestamp(v.startedAt);
    if (startedAt == null) return null;
    var r = summarize({
      startedAt: startedAt,
      endedAt: v.endedAt || startedAt,
      session: {
        startedAt: startedAt, fishingMs: v.fishingMs, mode: v.mode, stopReason: v.stopReason,
      },
      run: { attempts: v.attempts, caught: v.catches, lost: v.losses, catchRate: v.catchRate },
      events: Array.isArray(v.events) ? v.events : [],
      reloads: Array.isArray(v.reloads) ? v.reloads : [],
      bestCatch: v.bestCatch,
      version: v.version, profile: v.profile,
      guard: v.guard, blind: v.blind,
      lastBlindReload: v.lastBlindReload, lastStall: v.lastStall, lastResultMissing: v.lastResultMissing,
      open: v.open === true,
    });
    if (!r) return null;
    r.durationMs = Math.max(r.durationMs, nonNegative(v.durationMs));
    return r;
  }

  /**
   * Merge two receipts for the same startedAt. A reload can deliver the same page-run twice; the
   * later aggregate wins, while counts and pause buckets take the larger evidence.
   * @param {any} a
   * @param {any} b
   */
  function merge(a, b) {
    var left = normalizeReceipt(a);
    var right = normalizeReceipt(b);
    if (!left) return right;
    if (!right) return left;
    if (left.startedAt !== right.startedAt) return right;
    var events = normalizeEvents(left.events.concat(right.events));
    var reloads = normalizeReloads(left.reloads.concat(right.reloads));
    var pauses = pauseTotals(events);
    var attempts = Math.max(left.attempts, right.attempts);
    var catches = Math.max(left.catches, right.catches);
    var lost = Math.max(left.losses, right.losses);
    return {
      v: VERSION,
      version: right.version || left.version,
      profile: right.profile || left.profile,
      startedAt: left.startedAt,
      endedAt: Math.max(left.endedAt, right.endedAt),
      durationMs: Math.max(left.durationMs, right.durationMs),
      fishingMs: Math.max(left.fishingMs, right.fishingMs),
      mode: right.mode || left.mode,
      stopReason: right.stopReason || left.stopReason,
      catches: catches,
      attempts: attempts,
      losses: lost,
      catchRate: attempts ? +(catches / attempts).toFixed(4) : null,
      bestCatch: compareBest(normalizeBest(left.bestCatch), normalizeBest(right.bestCatch)),
      pauseMs: pauses.totalMs,
      pauses: pauses.byReason,
      reloads: reloads,
      reloadCount: reloads.length,
      events: events,
      guard: right.guard || left.guard,
      blind: right.blind || left.blind,
      lastBlindReload: right.lastBlindReload || left.lastBlindReload,
      lastStall: right.lastStall || left.lastStall,
      lastResultMissing: right.lastResultMissing || left.lastResultMissing,
      // Once a receipt is closed, a later draft from the same run cannot reopen it.
      open: left.open === false || right.open === false ? false : (left.open || right.open),
    };
  }

  /**
   * Upsert a receipt into the bounded per-profile list. Same startedAt is one run, however many
   * reloads it crossed. Invalid receipts are ignored rather than persisted.
   * @param {any[] | string | null} list
   * @param {any} receipt
   * @param {number} [limit]
   */
  function upsert(list, receipt, limit) {
    var cap = limit == null ? LIMIT : Math.max(1, Math.floor(limit));
    var next = normalizeList(list);
    var r = normalizeReceipt(receipt);
    if (!r) return next;
    var idx = -1;
    for (var i = 0; i < next.length; i++) {
      if (next[i].startedAt === r.startedAt) { idx = i; break; }
    }
    if (idx >= 0) next[idx] = merge(next[idx], r);
    else next.push(r);
    next.sort(function (a, b) { return b.startedAt - a.startedAt; });
    return next.slice(0, cap);
  }

  /**
   * Accept an absent, malformed or oversized stored value. A string is parsed defensively; a bad
   * entry is skipped, and duplicate startedAt values are merged.
   * @param {any[] | string | null} raw
   * @param {number} [limit]
   */
  function normalizeList(raw, limit) {
    var value = raw;
    if (typeof raw === 'string') {
      try { value = JSON.parse(raw); } catch (e) { return []; }
    }
    if (!Array.isArray(value)) return [];
    var out = [];
    for (var i = 0; i < value.length; i++) {
      var r = normalizeReceipt(value[i]);
      if (!r) continue;
      var idx = -1;
      for (var j = 0; j < out.length; j++) if (out[j].startedAt === r.startedAt) { idx = j; break; }
      if (idx >= 0) out[idx] = merge(out[idx], r);
      else out.push(r);
    }
    out.sort(function (a, b) { return b.startedAt - a.startedAt; });
    var cap = limit == null ? LIMIT : Math.max(1, Math.floor(limit));
    return out.slice(0, cap);
  }

  /** @param {string} profile */
  function keyFor(profile) {
    return KEY_PREFIX + (cleanText(profile, 40) || 'default');
  }

  /** Stable, human-readable JSON for Copy/Download. */
  function toJSON(receipt) {
    var r = normalizeReceipt(receipt);
    return JSON.stringify(r, null, 2);
  }

  return {
    VERSION: VERSION,
    LIMIT: LIMIT,
    EVENT_CAP: EVENT_CAP,
    RELOAD_CAP: RELOAD_CAP,
    KEY_PREFIX: KEY_PREFIX,
    keyFor: keyFor,
    summarize: summarize,
    merge: merge,
    upsert: upsert,
    normalizeList: normalizeList,
    normalizeReceipt: normalizeReceipt,
    toJSON: toJSON,
  };
});
