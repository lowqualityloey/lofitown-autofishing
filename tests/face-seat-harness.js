/*
 * face-seat-harness.js — the real F.faceSeat and its helpers, run in a VM against a stubbed seat.
 *
 * Shared by tests/face-seat.test.js (the behaviour) and tests/watchdog.test.js (the four rules the
 * 2026-12-07 misfire added). The slice covers FACE_DIRS, facePrompt, faceDirection, faceVerify and
 * F.faceSeat; seatWater, travelHold, travelSpot, Travel, travelButton, L and the timers are stubs,
 * because those are the page's edge and are exercised live.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const CORE = fs.readFileSync(path.join(__dirname, '..', 'autofish.js'), 'utf8');

const START = CORE.indexOf('F.faceSeat = function (t) {');
if (START < 0) throw new Error('face-seat harness: F.faceSeat has stable boundaries');
// The slice runs from F.faceSeat through its helpers (FACE_DIRS, facePrompt, faceDirection,
// faceVerify) and stops at seatWater, which reads the live game object.
const END = CORE.indexOf("  /** The game's own answer for the ground under the local player");
if (END < START) throw new Error('face-seat harness: F.faceSeat closes before seatWater');
const SLICE = CORE.slice(START, END);

const SPOT = {
  id: 'vivid-swamp-marlins-rear',
  label: 'Vivid Swamp seat',
  seatLabel: 'Sit in a portable seat',
  faceKey: 'ArrowUp',
};

/**
 * @param {{water?: any, prompt?: boolean, facing?: string|string[]|null, seated?: boolean, travel?: any,
 *          running?: boolean, paused?: boolean, tries?: number, tried?: string[],
 *          lastFaceAt?: number, spot?: any, spotOf?: Function}} [over]
 * water may be a value or a sequence: the first call answers the decision, later calls answer the
 * read-back after the re-sit.
 */
function seatSandbox(over) {
  const o = over || {};
  const holds = [];
  const clicks = [];
  const logs = [];
  const timers = [];
  const waters = Array.isArray(o.water) ? o.water.slice() : null;
  let cancels = 0;
  let clock = 0;

  const F = {
    running: o.running !== false,
    paused: !!o.paused,
    faceTries: o.tries || 0,
    faceTried: (o.tried || []).slice(),
    lastFaceAt: o.lastFaceAt || 0,
    faceHoldUntil: 0,
    needsSeat: false,
    travel: o.travel || null,
    seatState: function () { return o.seated === false ? false : true; },
    // A list answers in turn, like water: a real re-sit changes the animation (live: `sit_right`
    // becomes `sit_up` after the ladder's first ArrowUp).
    seatFacing: function () {
      const f = o.facing;
      if (Array.isArray(f)) return f.length > 1 ? f.shift() : f[0];
      return f === undefined ? 'sit_right' : f;
    },
    clickElement: function (el) { clicks.push(el); return true; },
    findBubble: function () { return o.prompt ? { cx: 10, cy: 20, n: 1 } : null; },
    // The real rule: a done/failed step is no longer the route's.
    travelActive: function () {
      return !!(F.travel && F.travel.state && F.travel.state.step !== 'done' && F.travel.state.step !== 'failed');
    },
  };

  const spot = o.spot || SPOT;
  const sandbox = {
    F: F,
    faceSitTimer: null,
    faceVerifyTimer: null,
    seatWater: function () {
      if (waters) return waters.length > 1 ? waters.shift() : waters[0];
      return o.water === undefined ? false : o.water;
    },
    travelHold: function (key, ms) { holds.push({ key: key, ms: ms }); },
    faceCancel: function () {
      cancels += 1;
      for (const t of timers) t.cancelled = true;
      sandbox.faceSitTimer = null;
      sandbox.faceVerifyTimer = null;
    },
    travelButton: function (label) { return { label: label }; },
    // A live route resolves its spot; a finished or absent one resolves nothing (F.travel is cleared
    // by travelFinish in the core, and this stub states the same contract).
    travelSpot: function () { return F.travelActive() ? (o.spotOf ? o.spotOf(spot) : spot) : null; },
    Travel: {
      spotOf: function (id) { return id === spot.id ? (o.spotOf ? o.spotOf(spot) : spot) : null; },
      trySpot: function (id) { return id === spot.id ? spot : null; },
    },
    L: function (msg, extra) { logs.push({ msg: msg, extra: extra }); },
    setTimeout: function (fn, ms) { timers.push({ at: clock + ms, fn: fn }); return timers.length; },
    clearTimeout: function (id) { if (timers[id - 1]) timers[id - 1].cancelled = true; },
  };
  sandbox.self = sandbox;
  vm.runInNewContext(SLICE + '\nthis.faceSeat = F.faceSeat; this.faceDirection = faceDirection;', sandbox);

  return {
    F: F,
    spot: spot,
    holds: holds,
    clicks: clicks,
    timers: timers,
    logs: logs,
    get cancels() { return cancels; },
    faceSeat: function (t) { return sandbox.faceSeat(t); },
    faceDirection: function () { return sandbox.faceDirection(); },
    /** Run the timers scheduled within `ms` of the last run, in order. */
    advance: function (ms) {
      clock += ms == null ? 5000 : ms;
      const due = timers.filter((t) => !t.cancelled && t.at <= clock).sort((a, b) => a.at - b.at);
      for (const t of due) {
        const i = timers.indexOf(t);
        if (i >= 0) timers.splice(i, 1);
        t.fn();
      }
      return due.length;
    },
  };
}

module.exports = { seatSandbox, SPOT };
