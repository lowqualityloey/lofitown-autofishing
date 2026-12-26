'use strict';
/**
 * The saved-seat half of the Repair return spot `last-seat`: the core records the water-facing seat
 * it is sitting in, never saves a dry or wrong-facing seat, and arms the dynamic planner route
 * from that stored record (never from a guess). Runs the real autofish.js last-seat host block
 * against a stub page and the real src/travel.js planner.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const Travel = require('../src/travel.js');
const CORE = fs.readFileSync(path.join(__dirname, '..', 'autofish.js'), 'utf8');
const START = CORE.indexOf('  /** Fresh observations for the planner.');
const END = CORE.indexOf('  F.travelCancel = function (reason) {', START);
assert.ok(START > 0 && END > START, 'the travel observe + last-seat host block has stable boundaries');
const SLICE = CORE.slice(START, END);

const KEY = 'autofish.lastSeat.v1';
const NOW = 1_800_000_000_000;

function seatSandbox(over) {
  const o = over || {};
  const store = new Map();
  if (o.seat !== undefined) store.set(KEY, JSON.stringify(o.seat));
  const logs = [];
  const frames = [];
  const writes = { n: 0 };
  const head = {
    x: 362.4587, y: 609.7595, dir: 'down', seat: 'portable-down', anim: 'sit_down',
    water: true, prompt: false, zone: 'winter-cottage',
  };
  const game = {
    currentScene: { name: head.zone },
    localPlayer: {
      currentPos: { x: head.x, y: head.y },
      currentSeatId: head.seat,
      animationState: head.anim,
      direction: head.dir,
      isRaycastHittingWater: () => head.water,
    },
    loop: { actualFps: 60 },
  };
  const F = {
    travel: null,
    lastTravel: null,
    seatState: () => (o.seated === undefined ? true : o.seated),
    // The same read the real F.playerPos gives (tests/perf.test.js pins it): currentPos, server fallback.
    playerPos: () => {
      try {
        const lp = game && game.localPlayer;
        const pos = lp && (lp.currentPos || lp.serverPos);
        const x = pos && typeof pos.x === 'number' && isFinite(pos.x) ? pos.x : null;
        const y = pos && typeof pos.y === 'number' && isFinite(pos.y) ? pos.y : null;
        if (x == null && y == null) return null;
        return {
          x: x, y: y,
          seat: lp && typeof lp.currentSeatId === 'string' && lp.currentSeatId ? lp.currentSeatId : null,
          anim: lp && typeof lp.animationState === 'string' && lp.animationState ? lp.animationState : null,
          cameraLeft: 140,
        };
      } catch (e) { return null; }
    },
  };
  const state = { clock: o.clock === undefined ? 5000 : o.clock };
  const sandbox = {
    F, Travel, head, game, state, logs, frames, writes,
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { writes.n += 1; store.set(k, String(v)); },
    },
    Date: { now: () => NOW },
    JSON, isFinite, Math,
    castGame: () => (o.game === false ? null : game),
    now: () => state.clock,
    seatWater: () => (head.water ? true : (head.prompt ? null : false)),
    facePrompt: () => (head.prompt ? true : false),
    L: (ev, data) => logs.push({ ev, data }),
    travelRelease: () => {},
    pageFrameSample: () => frames.push('sample'),
    travelButton: () => null,
    travelLabel: () => null,
    travelCameraLeft: () => 140,
    travelFps: () => 60,
  };
  vm.runInNewContext(
    SLICE + '\nthis.api = { travelObserve: travelObserve };',
    sandbox,
  );
  return { F, sandbox, store, head, game, logs, frames, writes, state };
}

test('the core saves the seated water-facing position with its zone and facing', () => {
  const h = seatSandbox();
  const plain = (v) => JSON.parse(JSON.stringify(v));
  const rec = h.F.saveLastSeat(5000);
  assert.deepEqual(plain(rec), {
    x: 362.5, y: 609.8, zone: 'winter-cottage', direction: 'down',
    anim: 'sit_down', seat: 'portable-down', at: NOW,
  }, 'one decimal of the live position, with zone, facing, seat and animation');
  assert.equal(h.writes.n, 1, 'one storage write');
  assert.deepEqual(plain(h.F.lastSeat()), {
    x: 362.5, y: 609.8, zone: 'winter-cottage', direction: 'down',
    anim: 'sit_down', seat: 'portable-down', at: NOW,
  }, 'the record reads back as written');
});

test('a dry or wrong-facing seat is never saved as the last seat', () => {
  const h = seatSandbox();
  h.head.water = false;
  assert.equal(h.F.saveLastSeat(5000), false);
  assert.equal(h.store.has(KEY), false, 'a dry seat writes nothing');
  h.head.prompt = true;
  const rec = h.F.saveLastSeat(5001);
  assert.equal(rec && rec.zone, 'winter-cottage', 'a visible CAST prompt is water evidence too');

  const standing = seatSandbox({ seated: false });
  assert.equal(standing.F.saveLastSeat(5000), false, 'standing is not a seat');
  assert.equal(standing.store.has(KEY), false);

  const noZone = seatSandbox();
  noZone.game.currentScene = null;
  assert.equal(noZone.F.saveLastSeat(5000), false, 'no zone, no record');
  assert.equal(noZone.store.has(KEY), false);

  const noPos = seatSandbox();
  noPos.game.localPlayer.currentPos = { x: NaN, y: 1 };
  noPos.game.localPlayer.serverPos = null;
  assert.equal(noPos.F.saveLastSeat(5000), false, 'no readable position, no record');
});

test('the per-frame save writes at most once every 2 s', () => {
  const h = seatSandbox();
  assert.equal(!!h.F.noteLastSeat(5000), true, 'the first frame writes');
  assert.equal(h.writes.n, 1);
  assert.equal(h.F.noteLastSeat(6500), false, 'inside the 2 s throttle nothing is written');
  assert.equal(h.writes.n, 1);
  assert.equal(!!h.F.noteLastSeat(7100), true, '2 s later the next write lands');
  assert.equal(h.writes.n, 2);
});

test('a dry or standing frame uses up its throttle slot instead of re-checking every tick', () => {
  const h = seatSandbox();
  h.head.water = false;
  h.head.prompt = false;
  assert.equal(h.F.noteLastSeat(5000), false, 'a dry frame saves nothing');
  assert.equal(h.writes.n, 0);
  h.head.water = true;
  assert.equal(h.F.noteLastSeat(6000), false, 'the dry attempt advanced the 2 s throttle');
  assert.equal(h.F.noteLastSeat(6900), false, 'still inside 2 s of the last attempt');
  assert.equal(h.writes.n, 0, 'no write inside the throttle window');
  const rec = h.F.noteLastSeat(7001);
  assert.ok(rec && rec.zone === 'winter-cottage', 'the next attempt after 2 s saves');
  assert.equal(h.writes.n, 1, 'one write lands');
});

test('arming the last-seat return uses the saved record and never guesses', () => {
  const empty = seatSandbox();
  assert.equal(empty.F.returnToSpot('last-seat'), false, 'no saved seat refuses the walk');
  assert.equal(empty.F.travel, null);
  assert.ok(empty.logs.some((l) => l.ev === 'travel no saved seat'), 'the refusal is logged by name');
  assert.equal(empty.frames.length, 0, 'no frame sampler is started for a refused walk');

  const h = seatSandbox({ seat: { x: 362.5, y: 609.8, zone: 'winter-cottage', direction: 'down' } });
  assert.equal(h.F.returnToSpot('last-seat'), true);
  assert.equal(h.F.travel.spot, 'last-seat');
  assert.equal(h.F.travel.target.x, 362.5);
  assert.equal(h.F.travel.target.y, 609.8);
  assert.equal(h.F.travel.target.zone, 'winter-cottage');
  assert.equal(h.F.travel.target.direction, 'down');
  assert.equal(h.F.travel.state.step, 'boot');
  assert.equal(h.F.travel.state.target.x, 362.5, 'the planner state carries the saved seat');
  assert.equal(h.F.travel.state.target.zone, 'winter-cottage');
  assert.equal(h.frames.length, 1, 'the frame sampler starts with the route');
  assert.equal(h.F.travelActive(), true);
  assert.equal(h.F.travelState().label, 'last seat');
  assert.equal(h.F.travelState().phase, 'boot');
  assert.ok(h.logs.some((l) => l.ev === 'travel start' && /winter-cottage 363,610 down/.test(l.data.seat)), 'the log names the saved seat');
});

test('a malformed saved seat is refused instead of armed', () => {
  const bad = seatSandbox({ seat: { x: 'left', y: 1, zone: 'winter-cottage' } });
  assert.equal(bad.F.lastSeat(), null);
  assert.equal(bad.F.returnToSpot('last-seat'), false);
  assert.equal(bad.F.travel, null);
  const noZone = seatSandbox({ seat: { x: 1, y: 2 } });
  assert.equal(noZone.F.returnToSpot('last-seat'), false);
  const junk = seatSandbox();
  junk.store.set(KEY, 'not json');
  assert.equal(junk.F.lastSeat(), null);
  assert.equal(junk.F.returnToSpot('last-seat'), false);
});

test('the calibrated Vivid Swamp spot still arms with no saved seat', () => {
  const h = seatSandbox();
  assert.equal(h.F.returnToSpot('vivid-swamp-marlins-rear'), true);
  assert.equal(h.F.travel.spot, 'vivid-swamp-marlins-rear');
  assert.equal(h.F.travel.target, null);
  assert.equal(h.F.travel.state.step, 'boot');
  assert.equal(h.F.travelState().label, 'Vivid Swamp seat');
});

test('an unknown return id is still refused', () => {
  const h = seatSandbox();
  assert.equal(h.F.returnToSpot('nowhere'), false);
  assert.equal(h.F.travel, null);
  assert.ok(h.logs.some((l) => l.ev === 'travel unknown spot'));
});

test('travelObserve reads both player axes, the facing and the zone key for the planner', () => {
  const h = seatSandbox({ seat: { x: 362.5, y: 609.8, zone: 'winter-cottage', direction: 'down' } });
  assert.equal(h.F.returnToSpot('last-seat'), true);
  const obs = h.sandbox.api.travelObserve();
  assert.equal(obs.playerX, 362.4587);
  assert.equal(obs.playerY, 609.7595);
  assert.equal(obs.facing, 'down');
  assert.equal(obs.zone, 'winter-cottage');
  assert.equal(obs.mapOpen, false, 'no map label is needed for the dynamic spot');
  assert.equal(obs.seated, true);
  assert.equal(obs.fps, 60);
});

test('the core step asks for the throttled seat save on every frame', () => {
  const start = CORE.indexOf('  function step() {');
  const end = CORE.indexOf('  /* -------------------------------------------------------- attempts', start);
  assert.ok(start > 0 && end > start, 'the core step has stable boundaries');
  const step = CORE.slice(start, end);
  assert.match(step, /F\.noteLastSeat\(now\(\)\)/, 'the step keeps the saved seat fresh while running');
});
