/*
 * face-seat.test.js — the 3.9.103 re-seat decision, driven for real.
 *
 * tests/watchdog.test.js pins the shape of F.faceSeat in the source; this file runs the function
 * itself in a VM against a stubbed seat, so the behaviour is checked rather than its spelling. What
 * it must never do again: stand a character up that is already on water, walk a dry seat twice, or
 * take a direction from a route that is not running (live 2026-12-07: the blind ArrowUp walked the
 * character up the map and re-seated it dry).
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const CORE = fs.readFileSync(path.join(__dirname, '..', 'autofish.js'), 'utf8');

const START = CORE.indexOf('F.faceSeat = function (t) {');
assert.ok(START >= 0, 'F.faceSeat has stable boundaries');
const END = CORE.indexOf('};', START);
assert.ok(END > START, 'F.faceSeat closes with };');
const FACE_SEAT = CORE.slice(START, END + 2);

/**
 * @param {{water?: boolean|null, facing?: string|null, seated?: boolean, travel?: any,
 *          running?: boolean, paused?: boolean, tries?: number, lastFaceAt?: number}} [over]
 */
function seatSandbox(over) {
  const o = over || {};
  const holds = [];
  const clicks = [];
  const timers = [];
  const logs = [];
  let cancels = 0;
  const F = {
    running: o.running !== false,
    paused: !!o.paused,
    faceTries: o.tries || 0,
    lastFaceAt: o.lastFaceAt || 0,
    faceHoldUntil: 0,
    travel: o.travel || null,
    seatState: function () { return o.seated === false ? false : true; },
    seatFacing: function () { return o.facing === undefined ? 'sit_right' : o.facing; },
    clickElement: function (el) { clicks.push(el); return true; },
    // The real rule: a step of done/failed is no longer the route's.
    travelActive: function () {
      return !!(F.travel && F.travel.state && F.travel.state.step !== 'done' && F.travel.state.step !== 'failed');
    },
  };
  const sandbox = {
    F: F,
    faceSitTimer: null,
    seatWater: function () { return o.water === undefined ? false : o.water; },
    travelHold: function (key, ms) { holds.push({ key: key, ms: ms }); },
    faceCancel: function () { cancels += 1; },
    travelButton: function (label) { return { label: label }; },
    Travel: { spotOf: function () { return null; } },
    L: function (msg, extra) { logs.push({ msg: msg, extra: extra }); },
    setTimeout: function (fn, ms) { timers.push({ fn: fn, ms: ms }); return timers.length; },
  };
  sandbox.self = sandbox;
  vm.runInNewContext(FACE_SEAT + '\nthis.faceSeat = F.faceSeat;', sandbox);
  return {
    F: F,
    holds: holds,
    clicks: clicks,
    timers: timers,
    logs: logs,
    get cancels() { return cancels; },
    faceSeat: function (t) { return sandbox.faceSeat(t); },
    runTimers: function () { for (const t of timers.splice(0)) t.fn(); },
  };
}

test('a seat already on water is never stood up', () => {
  const s = seatSandbox({ water: true, facing: 'sit_right' });
  assert.equal(s.faceSeat(10000), false, 'water true means the animation read is not evidence');
  assert.equal(s.holds.length, 0, 'no hold is dispatched');
  assert.equal(s.timers.length, 0, 'no re-sit is scheduled');
  assert.equal(s.F.faceTries, 0, 'nothing is consumed');
});

test('a dry wrong-facing seat gets one 600 ms ArrowUp and one re-sit click', () => {
  const s = seatSandbox({ water: false, facing: 'sit_right' });
  assert.equal(s.faceSeat(10000), true, 'a dry wrong-facing seat is the one case this may touch');
  assert.deepEqual(s.holds, [{ key: 'ArrowUp', ms: 600 }], 'the shoreline direction, once');
  assert.equal(s.F.faceTries, 1, 'the attempt is recorded');
  assert.equal(s.F.faceHoldUntil, 11700, 'blind casts are skipped while the re-seat runs');
  assert.equal(s.timers.length, 1, 'the seat click is scheduled once');
  assert.equal(s.timers[0].ms, 800, 'the click comes after the character stands');
  s.runTimers();
  assert.equal(s.clicks.length, 1, 'the seat is clicked exactly once');
  assert.equal(s.clicks[0].label, 'Sit in a portable seat', 'the portable seat is the target');
  assert.ok(s.logs.some((l) => l.msg === 'face shore'), 'the attempt is logged for the record');
});

test('a seat that stays dry gets no second identical attempt', () => {
  const s = seatSandbox({ water: false, facing: 'sit_right' });
  assert.equal(s.faceSeat(10000), true);
  assert.equal(s.faceSeat(20000), false, 'the same seat is never walked twice');
  assert.equal(s.faceSeat(60000), false, 'and not later either');
  assert.equal(s.holds.length, 1, 'one ArrowUp for the whole episode');
  assert.equal(s.timers.length, 1, 'one re-sit click for the whole episode');
});

test('a seat that keeps facing away and stays dry is handed to the seat pause', () => {
  // The core's own answer after a spent attempt: F.faceSeat refuses, and the seat watchdog is what
  // names the hold (src/loop.js L('needs a seat')); this pins the refusal half of that hand-off.
  const s = seatSandbox({ water: false, facing: 'sit_right', tries: 1, lastFaceAt: 1000 });
  assert.equal(s.faceSeat(60000), false, 'a spent attempt never repeats, however late the tick');
  assert.equal(s.holds.length, 0);
});

test('the 5 s gate defers the attempt without spending it', () => {
  const s = seatSandbox({ water: false, facing: 'sit_right', lastFaceAt: 9000 });
  assert.equal(s.faceSeat(10000), false, 'a recent attempt is still in its cooldown');
  assert.equal(s.holds.length, 0);
  assert.equal(s.faceSeat(14001), true, 'the gate opens 5 s after the last attempt');
  assert.equal(s.holds.length, 1);
});

test('an armed route owns the seat while it runs', () => {
  const s = seatSandbox({ water: false, facing: 'sit_right', travel: { spot: 'vivid-swamp-marlins-rear', state: { step: 'walkUp' } } });
  assert.equal(s.faceSeat(10000), false, 'the route is already seating the character');
  assert.equal(s.holds.length, 0);
  assert.equal(s.timers.length, 0);
});

test('a finished route leaves no stale face key behind', () => {
  const finished = { spot: 'vivid-swamp-marlins-rear', state: { step: 'done' } };
  const s = seatSandbox({ water: false, facing: 'sit_right', travel: finished });
  assert.equal(s.F.travelActive(), false, 'done is not an active route');
  assert.equal(s.faceSeat(10000), true, 'the re-seat still gets its one attempt');
  assert.deepEqual(s.holds, [{ key: 'ArrowUp', ms: 600 }], 'the direction is the shoreline, never the finished spot');
  const failed = seatSandbox({ water: false, facing: 'sit_right', travel: { spot: 'vivid-swamp-marlins-rear', state: { step: 'failed' } } });
  assert.equal(failed.faceSeat(10000), true);
  assert.deepEqual(failed.holds, [{ key: 'ArrowUp', ms: 600 }], 'a failed route steers nothing either');
});

test('an upright or unseated character is left alone', () => {
  const upright = seatSandbox({ water: false, facing: 'sit_up', tries: 1 });
  assert.equal(upright.faceSeat(10000), false, 'sit_up already faces the water line');
  assert.equal(upright.F.faceTries, 0, 'and the next seat gets its attempt back');
  const idle = seatSandbox({ water: false, facing: 'idle_up' });
  assert.equal(idle.faceSeat(10000), false);
  const unseated = seatSandbox({ water: false, facing: 'sit_right', seated: false });
  assert.equal(unseated.faceSeat(10000), false, 'the seat watchdog owns an unseated character');
  assert.equal(unseated.holds.length, 0);
});

test('a stopped or paused core never touches the seat', () => {
  const stopped = seatSandbox({ water: false, facing: 'sit_right', running: false });
  assert.equal(stopped.faceSeat(10000), false);
  const paused = seatSandbox({ water: false, facing: 'sit_right', paused: true });
  assert.equal(paused.faceSeat(10000), false);
  assert.equal(stopped.holds.length + paused.holds.length, 0);
});
