'use strict';
/**
 * The frame-rate reading behind the travel stall bail (autofish.js), with the page's own rAF clock
 * as the last resort: a stopped core and an unreadable game object must still yield a rate, so a
 * starved tab bails early instead of spending the whole walk cap.
 *
 * Live 2026-12-07: with the core stopped before the walk, `perf.gaps` was empty and `findGame()`
 * returned nothing, the reading was null, and the route still failed with `did not reach the van`
 * after burning the cap.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const Travel = require('../src/travel.js');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'autofish.js'), 'utf8');
const START = SRC.indexOf('const pageFrames = {');
const END = SRC.indexOf('/** Fresh observations for the planner.');
assert.ok(START > 0 && END > START, 'the page-frame sampler block is sliceable from autofish.js');

/**
 * A sandbox with a manual frame loop: the sampler schedules a callback, the test decides when the
 * next frame happens and how long it took.
 */
function sampler(options = {}) {
  const queue = [];
  let nextId = 1;
  let clock = 0;
  const win = {
    requestAnimationFrame: options.raf === false ? undefined : (cb) => { const id = nextId++; queue.push({ id: id, cb: cb }); return id; },
    cancelAnimationFrame: (id) => {
      for (let i = 0; i < queue.length; i += 1) {
        if (queue[i].id === id) { queue.splice(i, 1); return; }
      }
    },
  };
  const ctx = {
    window: win,
    now: () => clock,
    perf: { gaps: [] },
    castGame: options.castGame || (() => null),
    isFinite: isFinite,
  };
  vm.createContext(ctx);
  vm.runInNewContext(SRC.slice(START, END) + '\nthis.api = { travelFps, pageFrameSample, pageFrameStop, pageFrames };', ctx);
  return {
    api: ctx.api,
    perf: ctx.perf,
    /** Run one queued frame, `ms` after the previous one. */
    frame(ms) {
      clock += ms;
      const entry = queue.shift();
      assert.ok(entry, 'the sampler asked for another frame');
      entry.cb(clock);
    },
    queued() { return queue.length; },
  };
}

test('travel fps: a stopped core on a starved page still reports the page rate', () => {
  const h = sampler();
  h.api.pageFrameSample();
  assert.equal(h.api.travelFps(), null, 'one scheduled frame is not a rate yet');
  for (let i = 0; i < 6; i += 1) h.frame(500);
  assert.equal(Math.round(h.api.travelFps()), 2, '500 ms frames read as 2 fps without the core');
});

test('travel fps: the sampled rate makes the planner bail instead of burning the walk cap', () => {
  // The whole point of the fallback: 1 fps on a page whose core never showed a frame gap.
  const h = sampler();
  h.api.pageFrameSample();
  for (let i = 0; i < 12; i += 1) h.frame(1000);
  const fps = h.api.travelFps();
  assert.equal(Math.round(fps), 1, '1000 ms frames read as 1 fps');

  let s = Travel.start('vivid-swamp-marlins-rear', 0);
  const step = (t, obs) => {
    const r = Travel.next(s, obs, t);
    s = r.state;
    return r.action;
  };
  step(0, { playVisible: true });
  step(1200, { playVisible: true });
  step(1700, { hud: true });
  step(6700, { mapOpen: true });
  assert.equal(s.step, 'zoneWait');
  assert.equal(step(14700, { mapOpen: false, playerX: 736, cameraLeft: 624, fps: fps }).kind, 'wait');
  const fail = step(15300, { mapOpen: false, playerX: 736, cameraLeft: 624, fps: fps });
  assert.equal(fail.kind, 'fail');
  assert.equal(fail.reason, 'the game is barely rendering (1 fps)');
  assert.ok(!/van/.test(fail.reason), 'the walk is not blamed for a starved page');
  assert.equal(s.walk.leftMs, 0, 'no hold budget was spent');
});

test('travel fps: the game object wins over both clocks', () => {
  const h = sampler({
    castGame: () => ({ loop: { actualFps: 134 } }),
  });
  h.api.pageFrameSample();
  for (let i = 0; i < 6; i += 1) h.frame(500);
  assert.equal(h.api.travelFps(), 134, 'Phaser reports the rate directly when it is readable');
});

test('travel fps: an unreadable game object falls back to the core clock, then to the page', () => {
  const h = sampler({
    castGame: () => { throw new Error('findGame() found nothing'); },
  });
  h.perf.gaps.push(100, 100, 100);
  assert.equal(h.api.travelFps(), 10, 'the core clock is preferred while it has gaps');

  h.perf.gaps.length = 0;
  h.api.pageFrameSample();
  for (let i = 0; i < 6; i += 1) h.frame(250);
  assert.equal(Math.round(h.api.travelFps()), 4, 'with no history at all the page decides');
});

test('travel fps: a route that ends leaves no sampler behind', () => {
  const h = sampler();
  h.api.pageFrameSample();
  for (let i = 0; i < 4; i += 1) h.frame(500);
  h.api.pageFrameStop();
  assert.equal(h.queued(), 0, 'no frame is pending after the stop');
  assert.equal(h.api.travelFps(), null, 'a stopped sampler reports nothing until it fills again');
});

test('travel fps: a page with no rAF reports nothing instead of throwing', () => {
  const h = sampler({ raf: false });
  h.api.pageFrameSample();
  assert.equal(h.api.travelFps(), null);
});
