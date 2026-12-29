/*
 * travel-finish.test.js — a finished route leaves a record, never a live route.
 *
 * The walk to the Vivid Swamp seat used to leave `F.travel` armed after `done`/`failed`, so a later
 * seat fix could still read that spot's face key and seat label (live 2026-12-07: the blind ArrowUp
 * re-seat). These tests run the real F.travelState/F.travelStep/travelSpot against a stubbed planner
 * and require that finishing clears `F.travel`, keeps the panel's record, and cannot steer again.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const CORE = fs.readFileSync(path.join(__dirname, '..', 'autofish.js'), 'utf8');

const START = CORE.indexOf('  function travelSpot() {');
assert.ok(START >= 0, 'travelSpot has stable boundaries');
const STEP = CORE.indexOf('  F.travelStep = function () {', START);
assert.ok(STEP > START, 'travelStep follows travelSpot');
const END = CORE.indexOf('    return F.travelState();\n  };', STEP);
assert.ok(END > STEP, 'travelStep closes with its state return');
const SLICE = CORE.slice(START, END + '    return F.travelState();\n  };'.length);

const SPOT = {
  id: 'vivid-swamp',
  label: 'Vivid Swamp seat',
  seatLabel: 'Sit by the water',
  zoneLabel: 'Vivid Swamp',
};

/**
 * Runs the real travel functions with a planner whose next() answers from `plan`.
 * @param {{plan?: any[], step?: string, clock?: number}} [over]
 */
function travelSandbox(over) {
  const o = over || {};
  const clock = { t: o.clock == null ? 5000 : o.clock };
  const plan = (o.plan || []).slice();
  const logs = [];
  const stubs = { released: 0, nextCalls: 0, holds: [] };
  const Travel = {
    DEFAULT_SPOT: SPOT.id,
    trySpot: (id) => (id === SPOT.id ? SPOT : null),
    spotOf: (id) => (id === SPOT.id ? SPOT : null),
    start: (id) => ({ step: 'boot', spot: id }),
    sceneLabel: (scene) => (scene === 'fishing' ? 'Fishing Pier' : scene),
    next: (state, obs, t) => {
      stubs.nextCalls++;
      return plan.length ? plan.shift() : { state: state, action: null };
    },
  };
  const F = {
    travel: o.travel === undefined
      ? { spot: SPOT.id, state: { step: o.step || 'walkUp' }, startedAt: 1000, holdUntil: 0, actions: 3, lastAction: 'hold' }
      : o.travel,
    lastTravel: null,
    clickElement: () => true,
  };
  const api = vm.runInNewContext(
    '(function (F, Travel, now, L, travelRelease, travelObserve, travelHold, travelButton, travelLabel, travelClickPoint, pageFrameSample, fishingVisible) {' +
      SLICE +
      '\n return { travelSpot: travelSpot }; })',
    {},
  )(F, Travel, () => clock.t, (ev, data) => logs.push({ ev, data }),
    () => { stubs.released++; },
    () => ({ fps: 60, cameraLeft: 12 }),
    (key, ms) => stubs.holds.push({ key, ms }),
    () => null, () => null, () => true, () => {}, () => true);
  return { F, api, Travel, stubs, logs, clock, plan };
}

test('a done route clears F.travel and keeps the panel record', () => {
  const s = travelSandbox({ plan: [{ state: { step: 'done' }, action: { kind: 'done' } }] });
  const out = s.F.travelStep();

  assert.equal(s.F.travel, null, 'a finished route is no longer armed');
  assert.equal(s.api.travelSpot(), null, 'no spot can be resolved from a finished route');
  assert.equal(s.F.travelActive(), false);
  assert.equal(out.phase, 'done', 'the panel still sees the phase');
  assert.equal(out.spot, SPOT.id, 'the panel still sees which spot finished');
  assert.equal(out.label, SPOT.label);
  assert.equal(out.actions, 4, 'the finishing step counts');
  assert.equal(out.lastAction, 'done');
  assert.ok(s.logs.some((l) => l.ev === 'travel done'), 'travel done is logged');
});

test('a failed route clears F.travel too, keeping the reason', () => {
  const s = travelSandbox({ plan: [{ state: { step: 'failed', reason: 'seat missing' }, action: { kind: 'fail', reason: 'seat missing' } }] });
  const out = s.F.travelStep();

  assert.equal(s.F.travel, null);
  assert.equal(s.api.travelSpot(), null);
  assert.equal(out.phase, 'failed');
  assert.equal(out.reason, 'seat missing');
  assert.equal(out.lastAction, 'fail');
});

test('cancelling clears the route instead of leaving it armed and failed', () => {
  const s = travelSandbox({});
  assert.equal(s.F.travelCancel('user'), true);
  assert.equal(s.F.travel, null);
  assert.equal(s.api.travelSpot(), null);
  assert.equal(s.F.travelState().phase, 'failed');
  assert.equal(s.F.travelState().reason, 'user');
});

test('a finished route is not planned again however often the tick runs', () => {
  const s = travelSandbox({ plan: [{ state: { step: 'done' }, action: { kind: 'done' } }] });
  s.F.travelStep();
  const calls = s.stubs.nextCalls;
  s.F.travelStep();
  s.F.travelStep();
  assert.equal(s.stubs.nextCalls, calls, 'no planner calls after the route ended');
  assert.equal(s.F.travelState().phase, 'done');
});

test('elapsed time is frozen at the finish, not counted from the clock afterwards', () => {
  const s = travelSandbox({ plan: [{ state: { step: 'done' }, action: { kind: 'done' } }] });
  s.F.travelStep();
  const at = s.F.travelState().elapsedMs;
  s.clock.t += 60000;
  assert.equal(s.F.travelState().elapsedMs, at, 'a finished route does not keep counting');
});

test('arming a new route after a finish uses the new spot, not the old record', () => {
  const s = travelSandbox({ plan: [{ state: { step: 'done' }, action: { kind: 'done' } }] });
  s.F.travelStep();
  assert.equal(s.F.returnToSpot(SPOT.id), true);
  assert.notEqual(s.F.travel, null);
  assert.equal(s.F.travelState().phase, 'boot');
  assert.equal(s.F.travelState().elapsedMs < 60000, true);
});

test('a paused cancel leaves no failure record in Diagnostics', () => {
  const s = travelSandbox({});
  assert.equal(s.F.travelCancel('paused'), true);
  assert.equal(s.F.travel, null);
  assert.equal(s.F.travelState(), null, 'a paused route is not reported as a failed return');
});

test('a paused core cancels its return walk, and a new run starts without the old walk record', () => {
  const startFn = CORE.slice(CORE.indexOf('  F.start = function (opts) {'), CORE.indexOf('  F.stop = function () {'));
  assert.match(startFn, /F\.lastTravel = null;/, 'F.start clears the previous run walk record');
  const pauseFn = CORE.slice(CORE.indexOf('  F.pause = function () {'), CORE.indexOf('  F.resume = function () {'));
  assert.match(pauseFn, /if \(F\.travelActive && F\.travelActive\(\)\) F\.travelCancel\('paused'\);/, 'F.pause stops and releases an active return walk');
});

test('a sit-here fallback relabels the walk record and keeps the label after finishing', () => {
  const s = travelSandbox({ plan: [
    { state: { step: 'sitWait', here: true, hereScene: 'fishing' }, action: { kind: 'wait' } },
    { state: { step: 'done', here: true, hereScene: 'fishing' }, action: { kind: 'done' } },
  ] });
  const mid = s.F.travelStep();
  assert.equal(mid.phase, 'sitWait');
  assert.equal(mid.label, 'seat here in Fishing Pier', 'the record names the scene where the character sits');
  assert.equal(s.F.travel.spotLabel, 'seat here in Fishing Pier');
  assert.ok(s.logs.some((l) => l.ev === 'travel sit here' && l.data.scene === 'fishing'), 'the fallback is logged');

  const out = s.F.travelStep();
  assert.equal(out.phase, 'done');
  assert.equal(out.label, 'seat here in Fishing Pier', 'the sit-here label survives the finish');
  assert.equal(s.F.travel, null);
  assert.equal(s.logs.filter((l) => l.ev === 'travel sit here').length, 1, 'the fallback is logged once');
});
