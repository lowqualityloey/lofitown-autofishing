// @ts-check
/* src/presence.js — pure Discord status text for the opt-in presence helper.
 *
 * The panel owns the live state and the helper owns Discord IPC; this module only turns a small
 * snapshot into the two lines Discord shows. No DOM, no timers, no network: every branch is tested
 * in Node. The output is deliberately narrow: zone label, behavior/state copy, counters and the
 * run start time. The profile name, character name, coordinates and catch stream are never read
 * here and must not be added.
 *
 * UMD: browser global AutoFishPresence, CommonJS require('./src/presence.js').
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AutoFishPresence = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Discord: details and state are 2-128 characters each.
  const LIMIT = 128;

  // Plain-language pause reasons, matching the panel's own vocabulary. Unknown reasons are
  // humanized instead of hidden, so a new reducer reason is still honest on day one.
  const PAUSE_LABELS = {
    focus: 'Fishing paused until the session ends',
    hidden: 'Tab hidden',
    seat: 'Character standing',
    gift: 'Gift box open',
    'result-missing': 'Waiting for the game result',
    'cast-stall': 'Cast stalled',
    'no-catch': 'No bite for 10 min',
    'player-block': 'Player in the way',
    'profile-open': 'Player profile open',
    'game-inventory': 'Town Almanac open',
    user: 'Paused by you'
  };

  /** @param {unknown} value */
  function clip(value) {
    var s = String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
    if (s.length > LIMIT) s = s.slice(0, LIMIT - 1) + '…';
    return s;
  }

  /** Rounded run minutes; a real sub-minute run says "<1 min" instead of "0 min". */
  /** @param {unknown} ms */
  function minutes(ms) {
    var n = Number(ms);
    if (!isFinite(n) || n < 60000) return '<1 min';
    return Math.round(n / 60000) + ' min';
  }

  /** @param {unknown} reason */
  function pauseLabel(reason) {
    var key = String(reason == null ? '' : reason).trim();
    if (PAUSE_LABELS[key]) return PAUSE_LABELS[key];
    if (!key) return 'Paused';
    var text = key.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  /** @param {any} snap */
  function zoneName(snap) {
    var label = String(snap && snap.sceneLabel || '').trim();
    if (label) return label;
    var scene = String(snap && snap.scene || '').trim();
    return scene || 'lofi.town';
  }

  /** @param {any} activity @param {unknown} startSeconds */
  function withStart(activity, startSeconds) {
    var start = Number(startSeconds);
    if (isFinite(start) && start > 0) activity.start = Math.floor(start);
    return activity;
  }

  /**
   * Build the Discord activity text for one snapshot.
   * @param {any} snap
   * @returns {{ details: string, state: string, start?: number } | null}
   */
  function activity(snap) {
    if (!snap || typeof snap !== 'object') return null;
    var zone = clip(zoneName(snap));

    if (snap.traveling) {
      var dest = clip(snap.travelLabel || 'the fishing seat');
      return { details: clip('Walking to ' + dest), state: 'AutoFish is on its way' };
    }

    var phase = snap.phase || 'idle';
    var catches = Math.max(0, Math.floor(Number(snap.catchCount) || 0));

    if (phase === 'running') {
      var state = (snap.mode === 'timed')
        ? 'Timed · ' + minutes(Math.max(0, (Number(snap.durationMs) || 0) - (Number(snap.fishingMs) || 0))) + ' left · ' + catches + ' caught'
        : 'Flow · ' + minutes(snap.fishingMs) + ' · ' + catches + ' caught';
      var startedAt = Number(snap.startedAt);
      return withStart(
        { details: clip('Fishing · ' + zone), state: clip(state) },
        isFinite(startedAt) && startedAt > 0 ? startedAt / 1000 : null
      );
    }

    if (phase === 'waiting') {
      return { details: clip('Waiting · ' + zone), state: 'Waiting for the next time window' };
    }

    if (phase === 'paused') {
      var reason = snap.pauseReason || 'user';
      if (reason === 'focus') return { details: clip('Focus session · ' + zone), state: PAUSE_LABELS.focus };
      return { details: clip('Paused · ' + zone), state: clip(pauseLabel(reason)) };
    }

    if (phase === 'cooldown') {
      var left = Number(snap.cooldownUntil) - Number(snap.now);
      var next = isFinite(left) && left > 0 ? Math.max(1, Math.ceil(left / 60000)) : 0;
      return {
        details: clip('Cooling down · ' + zone),
        state: next ? 'Next run in ' + next + ' min' : 'AutoFish is cooling down'
      };
    }

    return { details: clip('At ' + zone), state: 'AutoFish idle' };
  }

  /** Stable text signature: the panel posts only when this changes (plus its 10 s heartbeat). */
  /** @param {{ details: string, state: string, start?: number } | null} act */
  function signature(act) {
    if (!act) return '';
    return [act.details, act.state, act.start == null ? '' : act.start].join('|');
  }

  return { LIMIT, PAUSE_LABELS, clip, minutes, pauseLabel, activity, signature };
});
