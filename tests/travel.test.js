'use strict';
/**
 * The return-to-the-seat planner (src/travel.js) in isolation: every transition is driven by an
 * observation and a millisecond clock, so the whole reload route is exercised without a browser.
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const Travel = require('../src/travel.js');
const SPOT = 'vivid-swamp-marlins-rear';

/** A scripted clock around one planning state. */
function run(now) {
  const h = {
    now: now || 0,
    s: Travel.start(SPOT, now || 0),
    acts: [],
    at(t, obs) {
      h.now = t;
      const r = Travel.next(h.s, obs || {}, t);
      h.s = r.state;
      const a = r.action;
      if (a && a.kind !== 'wait') h.acts.push(Object.assign({ t: t }, a));
      return a;
    },
  };
  return h;
}

/** Boot → map → zone click → zone loaded, returning with the first walk step pending. */
function toWalk(h) {
  assert.equal(h.at(0, { playVisible: true }).kind, 'clickPlay');
  assert.equal(h.at(1200, { playVisible: true }).kind, 'wait');
  assert.equal(h.at(1700, { hud: true }).kind, 'clickMap');
  assert.equal(h.at(6700, { mapOpen: true }).kind, 'clickZone');
  assert.equal(h.s.step, 'zoneWait');
  h.at(14700, { mapOpen: false });
  assert.equal(h.s.step, 'walkLeft');
  return h;
}

test('travel: happy path with a readable camera reaches the seat and the CAST prompt', () => {
  const h = run();
  assert.equal(h.at(0, { playVisible: true }).kind, 'clickPlay');
  assert.equal(h.at(1200, { playVisible: true }).kind, 'wait');
  assert.equal(h.at(1700, { hud: true }).kind, 'clickMap');
  assert.equal(h.at(6700, { mapOpen: true }).kind, 'clickZone');

  let left = 624;
  let hold = h.at(14700, { mapOpen: false, cameraLeft: left });
  assert.equal(hold.kind, 'hold');
  assert.equal(hold.key, 'ArrowLeft');
  let guard = 0;
  while (hold.kind === 'hold' && hold.key === 'ArrowLeft' && guard++ < 40) {
    left = Math.max(200, left - 40);
    hold = h.at(h.now + 600, { cameraLeft: left });
  }
  assert.equal(hold.kind, 'hold');
  assert.equal(hold.key, 'ArrowUp', 'the walk stops at the van and stands at the water');
  assert.equal(hold.ms, 1000);

  const sit = h.at(h.now + 1200, { cameraLeft: 200 });
  assert.equal(sit.kind, 'sit');
  assert.equal(h.s.step, 'sitWait');

  assert.equal(h.at(h.now + 2600, { seated: true, prompt: false }).kind, 'wait');
  assert.equal(h.s.step, 'verify');
  assert.equal(h.at(h.now + 400, { seated: true, prompt: true }).kind, 'done');
  assert.equal(Travel.phaseOf(h.s), 'done');

  const kinds = h.acts.map((a) => a.kind);
  assert.ok(kinds.includes('clickPlay'));
  assert.ok(kinds.includes('clickMap'));
  assert.ok(kinds.includes('clickZone'));
  assert.equal(kinds.filter((k) => k === 'sit').length, 1, 'one seat click on the happy path');
  assert.equal(kinds.filter((k) => k === 'done').length, 1, 'done is emitted once');
});

test('travel: the player world x is the walk target and overrides a zoomed camera', () => {
  const h = toWalk(run());
  // toWalk already committed its no-position 2.4 s hold at 14700; this is the next planning tick.
  // The camera would stop here, but the player is still far from the shoreline: keep walking.
  let a = h.at(h.now + 2650, { cameraLeft: 200, playerX: 700 });
  assert.equal(a.kind, 'hold');
  assert.equal(a.key, 'ArrowLeft');
  // The camera still looks fine, but the player has reached the target: stand at the water.
  a = h.at(h.now + 600, { cameraLeft: 500, playerX: 460 });
  assert.equal(a.kind, 'hold');
  assert.equal(a.key, 'ArrowUp');
  assert.equal(a.ms, 1000);
  assert.equal(h.s.step, 'walkUp');
});

test('travel: a short final hold stops in the water band instead of overshooting it', () => {
  const h = toWalk(run());
  // The live failure: x 474.7 was outside isRaycastHittingWater(50); one 400 ms step was too far.
  const a = h.at(h.now + 2650, { cameraLeft: 300, playerX: 474.7 });
  assert.equal(a.kind, 'hold');
  assert.equal(a.key, 'ArrowLeft');
  assert.ok(a.ms >= 120 && a.ms < 400, `expected a fine hold, got ${a.ms} ms`);
});

test('travel: the camera target is the fallback when the game object is unreadable', () => {
  const h = toWalk(run());
  let a = h.at(h.now + 2650, { cameraLeft: 301, playerX: null });
  assert.equal(a.key, 'ArrowLeft', 'above the fallback target the character keeps walking');
  assert.ok(a.ms < 400, `the fallback also scales its last hold (${a.ms} ms)`);
  a = h.at(h.now + 600, { cameraLeft: 274, playerX: null });
  assert.equal(a.key, 'ArrowUp', 'at the fallback target the character stands');
});

test('travel: the measured 810 spawn-to-seat walk fits the 7 s cap', () => {
  const h = toWalk(run());
  // Live 2026-12-05 (142.9 fps): 810 -> 472 in ~3.75 s at 0.090 px/ms, 36.2 px per 400 ms step.
  let x = 810;
  let cam = 624;
  let a = h.at(h.now + 2650, { playerX: x, cameraLeft: cam });
  let held = 0;
  let guard = 0;
  while (a.kind === 'hold' && a.key === 'ArrowLeft' && guard++ < 30) {
    held += a.ms;
    const dx = 90 * (a.ms / 1000);
    x = Math.max(43, x - dx);
    cam -= dx;
    a = h.at(h.now + a.ms + 130, { playerX: x, cameraLeft: cam });
  }
  assert.equal(a.key, 'ArrowUp');
  assert.equal(a.ms, 1000);
  assert.ok(held < 7000, `the measured walk (${held} ms) must fit walkCapMs`);
  assert.ok(held >= 3400 && held <= 4200, `expected the measured ~3.8 s walk, got ${held} ms`);
});

test('travel: the fixed 2.4 s + 1.4 s fallback fits the 7 s cap and lands in the water band', () => {
  const spot = Travel.SPOTS[SPOT];
  const held = spot.walkLeftMs + spot.walkLeftMs2;
  assert.equal(held, 3800, 'the fallback is still the measured 3.8 s');
  assert.ok(held < spot.walkCapMs, `the fallback (${held} ms) must fit walkCapMs`);
  const landing = 810 - held * spot.walkPxPerMs;
  assert.ok(landing >= 460 && landing <= 473,
    `the 810 spawn minus 342 px should land in the water band, got x ${landing}`);
});

test('travel: a tab already in town skips Play', () => {
  const h = run();
  const a = h.at(0, { hud: true });
  assert.equal(a.kind, 'clickMap');
  assert.equal(h.acts.filter((x) => x.kind === 'clickPlay').length, 0);
});

test('travel: the map gets one retry, then the route fails with its step named', () => {
  const h = run();
  h.at(0, { hud: true });
  assert.equal(h.at(6700, {}).kind, 'clickMap', 'second attempt');
  const fail = h.at(11700, {});
  assert.equal(fail.kind, 'fail');
  assert.equal(fail.reason, 'map did not open');
  assert.equal(h.s.step, 'failed');
  assert.equal(h.acts.filter((a) => a.kind === 'clickMap').length, 2);
});

test('travel: without a stage transform the two proven ArrowLeft holds are used', () => {
  const h = toWalk(run());
  const first = h.acts[h.acts.length - 1];
  assert.equal(first.kind, 'hold');
  assert.equal(first.key, 'ArrowLeft');
  assert.equal(first.ms, 2400);

  const second = h.at(h.now + 2600, { cameraLeft: null });
  assert.equal(second.kind, 'hold');
  assert.equal(second.ms, 1400);

  const up = h.at(h.now + 2100, { cameraLeft: null });
  assert.equal(up.key, 'ArrowUp');
  assert.equal(up.ms, 1000);

  assert.equal(h.at(h.now + 1200, {}).kind, 'sit');
});

test('travel: a camera that never moves fails fast instead of holding left forever', () => {
  const h = toWalk(run());
  let guard = 0;
  let last = null;
  while (h.s.step === 'walkLeft' && guard++ < 60) {
    last = h.at(h.now + 600, { cameraLeft: 624 });
  }
  assert.equal(last.kind, 'fail');
  assert.equal(last.reason, 'did not reach the van');
  assert.ok(guard < 25, 'bounded by walkCapMs');
});

/** Boot → map → zone click → the first walk tick, with the caller's observations. */
function toWalkTick(h, obs) {
  h.at(0, { playVisible: true });
  h.at(1200, { playVisible: true });
  h.at(1700, { hud: true });
  h.at(6700, { mapOpen: true });
  assert.equal(h.s.step, 'zoneWait');
  return h.at(14700, Object.assign({ mapOpen: false }, obs));
}

test('travel: a starved frame loop bails at once instead of spending the walk cap', () => {
  // Live 2026-12-07: an occluded window ran the game at 1 fps, the character covered 73 of the
  // ~337 px, and the cap reported "did not reach the van" — a walking bug that was not one.
  const h = run();
  const first = toWalkTick(h, { playerX: 736, cameraLeft: 624, fps: 1 });
  assert.equal(first.kind, 'wait', 'one low reading waits for confirmation');
  const fail = h.at(15300, { playerX: 736, cameraLeft: 624, fps: 1 });
  assert.equal(fail.kind, 'fail');
  assert.equal(fail.reason, 'the game is barely rendering (1 fps)');
  assert.ok(!/van/.test(fail.reason), 'a stalled page must not be reported as a walking problem');
  assert.equal(h.s.walk.leftMs, 0, 'no hold is spent on a page that cannot move');
  assert.ok(h.now - 14700 <= 1000, 'the bail lands on the second reading, not the 7 s cap');
  assert.equal(h.s.reason, fail.reason);
});

test('travel: an arrival on a starved page still sits instead of bailing', () => {
  // The stall bail must not undo an arrival: the walk is checked for the target first, so a page
  // that is only managing a frame a second still finishes the seat and the cast.
  const h = run();
  const up = toWalkTick(h, { playerX: 460, cameraLeft: 300, fps: 1 });
  assert.equal(up.kind, 'hold');
  assert.equal(up.key, 'ArrowUp', 'arrival is decided before the frame-rate bail');
  assert.equal(up.ms, 1000);
  assert.equal(h.s.step, 'walkUp');
  assert.equal(h.s.walk.leftMs, 0, 'an arrived walk spends no walk holds');

  assert.equal(h.at(h.now + 1200, { playerX: 460, fps: 1 }).kind, 'sit');
  assert.equal(h.at(h.now + 2600, { seated: true, prompt: true, fps: 1 }).kind, 'wait');
  assert.equal(h.s.step, 'verify');
  assert.equal(h.at(h.now + 400, { seated: true, prompt: true, fps: 1 }).kind, 'done');
  assert.equal(Travel.phaseOf(h.s), 'done');
});

test('travel: one low reading is a hitch, not a stalled page', () => {
  const h = run();
  assert.equal(toWalkTick(h, { playerX: 736, cameraLeft: 624, fps: 1 }).kind, 'wait');
  const a = h.at(15300, { playerX: 736, cameraLeft: 624, fps: 60 });
  assert.equal(a.kind, 'hold');
  assert.equal(a.key, 'ArrowLeft');
  assert.equal(h.s.walk.slow, 0, 'a recovered rate clears the stall counter');
});

test('travel: a slow rate that still walks spends the cap and names the frame rate', () => {
  const h = run();
  toWalkTick(h, { playerX: 736, cameraLeft: 624, fps: 20 });
  let guard = 0;
  let last = null;
  while (h.s.step === 'walkLeft' && guard++ < 40) {
    last = h.at(h.now + 600, { playerX: 736, cameraLeft: 624, fps: 20 });
  }
  assert.equal(last.kind, 'fail');
  assert.equal(last.reason, 'the game is barely rendering (20 fps)');
  assert.ok(h.s.walk.leftMs >= Travel.SPOTS[SPOT].walkCapMs, 'this rate walks, then runs out of cap');
});

test('travel: an unreadable frame rate keeps the plain walk wording', () => {
  const h = toWalk(run());
  let guard = 0;
  let last = null;
  while (h.s.step === 'walkLeft' && guard++ < 60) {
    last = h.at(h.now + 600, { cameraLeft: 624, playerX: 736, fps: null });
  }
  assert.equal(last.reason, 'did not reach the van');
});

test('travel: a low frame rate never fails a walk that reaches the target', () => {
  const h = run();
  // Below minFps but above stallFps: it only decides the wording if the cap is ever reached.
  let a = toWalkTick(h, { playerX: 700, cameraLeft: 500, fps: 12 });
  assert.equal(a.kind, 'hold');
  assert.equal(a.key, 'ArrowLeft');
  a = h.at(h.now + 600, { playerX: 460, cameraLeft: 300, fps: 12 });
  assert.equal(a.key, 'ArrowUp');
  assert.equal(h.s.step, 'walkUp');
});

test('travel: a healthy frame rate keeps the walking failure it always reported', () => {
  const h = toWalk(run());
  let guard = 0;
  let last = null;
  while (h.s.step === 'walkLeft' && guard++ < 60) {
    last = h.at(h.now + 600, { cameraLeft: 624, playerX: 736, fps: 60 });
  }
  assert.equal(last.reason, 'did not reach the van');
});

test('travel: the zone never opening is named, not walked through', () => {
  const h = run();
  h.at(0, { hud: true });
  h.at(6700, { mapOpen: true });
  h.at(6700 + 8000, { mapOpen: true });
  assert.equal(h.s.step, 'zoneWait');
  const fail = h.at(6700 + 8400, { mapOpen: true });
  assert.equal(fail.kind, 'fail');
  assert.equal(fail.reason, 'zone did not open');
});

test('travel: a seat click that does not take gets one stand-up-and-sit retry', () => {
  const h = toWalk(run());
  h.at(h.now + 2700, { cameraLeft: null });
  h.at(h.now + 2100, { cameraLeft: null });
  assert.equal(h.at(h.now + 1200, {}).kind, 'sit');
  assert.equal(h.s.step, 'sitWait');

  const nudge = h.at(h.now + 2600, { seated: false });
  assert.equal(nudge.kind, 'hold');
  assert.equal(nudge.key, 'ArrowUp');
  assert.equal(nudge.ms, 600, 'a stand-and-face hold must clear the 0.5 s movement threshold');
  assert.equal(h.at(h.now + 800, { seated: false }).kind, 'sit', 'sit again');
  assert.equal(h.s.step, 'sitWait');

  assert.equal(h.at(h.now + 2600, { seated: true }).kind, 'wait');
  assert.equal(h.at(h.now + 400, { seated: true, prompt: true }).kind, 'done');
  assert.equal(h.acts.filter((a) => a.kind === 'sit').length, 2, 'exactly one retry');
});

test('travel: seated but no prompt gets one nudge, then fails', () => {
  const h = toWalk(run());
  h.at(h.now + 2700, { cameraLeft: null });
  h.at(h.now + 2100, { cameraLeft: null });
  h.at(h.now + 1200, {});                 // sit
  h.at(h.now + 2600, { seated: true });   // sitWait → verify
  const nudge = h.at(h.now + 4000, { seated: true });
  assert.equal(nudge.kind, 'hold');
  assert.equal(nudge.key, 'ArrowUp');
  assert.equal(nudge.ms, 600, 'the nudge must be long enough to stand a seated character');
  assert.equal(h.at(h.now + 800, { seated: true }).kind, 'sit');
  const fail = h.at(h.now + 4900, { seated: true });
  assert.equal(fail.kind, 'fail');
  assert.equal(fail.reason, 'no cast prompt');
});

test('travel: the 75 s budget ends the route before it can loop', () => {
  const h = run();
  h.s.deadline = 1000;
  const a = h.at(1200, { playVisible: true });
  assert.equal(a.kind, 'fail');
  assert.equal(a.reason, 'budget');
});

test('travel: an unknown spot id is refused instead of defaulting to another zone', () => {
  assert.equal(Travel.trySpot('nowhere'), null);
  assert.equal(Travel.trySpot(''), null);
  assert.equal(Travel.trySpot(null), null);
  assert.equal(Travel.trySpot(SPOT).id, SPOT);
  assert.equal(Travel.trySpot(SPOT).label, 'Vivid Swamp seat');
});

test('travel: the calibrated spot walks and faces with its own keys and keeps its proven order', () => {
  const spot = Travel.trySpot(SPOT);
  assert.equal(spot.walkKey, 'ArrowLeft');
  assert.equal(spot.walkSign, -1);
  assert.equal(spot.faceKey, 'ArrowUp');
  const h = toWalk(run());
  h.at(h.now + 2600, { cameraLeft: null });
  h.at(h.now + 2100, { cameraLeft: null });
  const steps = h.acts.map((a) => (a.kind === 'hold' ? 'hold ' + a.key + ' ' + a.ms : a.kind));
  assert.deepEqual(steps, [
    'clickPlay', 'clickMap', 'clickZone',
    'hold ArrowLeft 2400', 'hold ArrowLeft 1400', 'hold ArrowUp 1000'
  ], 'the one calibrated route still plans exactly its live-verified holds');
});

test('travel: a right-hand spot walks and faces with its own keys and the sign flipped', () => {
  const base = Travel.trySpot(SPOT);
  Travel.SPOTS['test-right'] = Object.assign({}, base, {
    id: 'test-right',
    zoneLabel: 'Test Right',
    label: 'Test Right seat',
    walkKey: 'ArrowRight',
    walkSign: 1,
    faceKey: 'ArrowRight',
    walkTargetPlayerX: 900,
    walkTargetX: 700,
  });
  try {
    const h = { now: 1000, s: Travel.start('test-right', 1000), acts: [] };
    const at = (t, obs) => {
      h.now = t;
      const r = Travel.next(h.s, obs || {}, t);
      h.s = r.state;
      if (r.action && r.action.kind !== 'wait') h.acts.push(Object.assign({ t: t }, r.action));
      return r.action;
    };
    assert.equal(at(1000, { playVisible: true }).kind, 'clickPlay');
    assert.equal(at(2300, { hud: true }).kind, 'clickMap');
    assert.equal(at(7300, { mapOpen: true }).kind, 'clickZone');
    const walk = at(15300, { mapOpen: false, playerX: 500 });
    assert.equal(walk.kind, 'hold');
    assert.equal(walk.key, 'ArrowRight', 'the walk key is the spot\'s, not ArrowLeft');
    const face = at(16000, { playerX: 950 });
    assert.equal(face.key, 'ArrowRight', 'the face key is the spot\'s, not ArrowUp');
    assert.equal(face.ms, 1000);
    assert.equal(h.s.step, 'walkUp');
    assert.equal(at(17200, { playerX: 950 }).kind, 'sit');
    const nudge = at(19800, { seated: false });
    assert.equal(nudge.key, 'ArrowRight', 'the stand-and-face retry uses the spot\'s face key');
    assert.equal(nudge.ms, 600);
  } finally {
    delete Travel.SPOTS['test-right'];
  }
});

test('travel: a finished route does not plan another action', () => {
  const h = run();
  h.s.step = 'done';
  const r = Travel.next(h.s, { hud: true }, 500);
  assert.equal(r.action, null);
  assert.equal(r.state.step, 'done');
});

/* ------------------------------- dynamic last-seat spot (2026-12-26) ---- */

const LAST = 'last-seat';
const SEAT = { x: 362.5, y: 609.8, zone: 'winter-cottage', direction: 'down' };
const LAST_SPOT = Travel.SPOTS[LAST];

/** A scripted clock around one last-seat planning state. */
function runSeat(target) {
  const h = {
    now: 0,
    s: Travel.start(LAST, 0, target === undefined ? SEAT : target),
    acts: [],
    at(t, obs) {
      h.now = t;
      const r = Travel.next(h.s, obs || {}, t);
      h.s = r.state;
      const a = r.action;
      if (a && a.kind !== 'wait') h.acts.push(Object.assign({ t: t }, a));
      return a;
    },
  };
  return h;
}

test('travel: the last-seat spot is dynamic and never replaces the calibrated default', () => {
  assert.equal(Travel.DEFAULT_SPOT, SPOT, 'Vivid Swamp stays the default spot');
  assert.ok(LAST_SPOT && LAST_SPOT.dynamic === true, 'last-seat is marked dynamic');
  assert.equal(LAST_SPOT.label, 'last seat', 'the banner reads "returning to the last seat"');
  assert.equal(Travel.trySpot(LAST).id, LAST);
  assert.equal(LAST_SPOT.zoneLabel, null, 'no map tile is clicked for the saved zone');
});

test('travel: the last-seat route refuses a missing or unusable saved seat', () => {
  const none = Travel.start(LAST, 0, null);
  assert.equal(none.step, 'failed');
  assert.equal(none.reason, 'no saved seat');
  const bad = [
    { x: NaN, y: 1, zone: 'winter-cottage' },
    { x: 1, y: Infinity, zone: 'winter-cottage' },
    { x: 1, y: 2, zone: '' },
    { x: -5, y: 2, zone: 'winter-cottage' },
    { x: 1, y: 99999, zone: 'winter-cottage' },
    'winter-cottage',
  ];
  for (const t of bad) {
    const s = Travel.start(LAST, 0, t);
    assert.equal(s.step, 'failed', JSON.stringify(t));
    assert.equal(s.reason, 'no saved seat');
  }
  const ok = Travel.start(LAST, 0, { x: 362.5, y: 609.8, zone: 'winter-cottage', direction: 'sideways' });
  assert.equal(ok.target.direction, null, 'an unknown facing is dropped, not guessed');
  assert.equal(ok.target.x, 362.5);
  assert.equal(ok.target.y, 609.8);
});

test('travel: the last-seat route walks both axes closed-loop to the saved seat and sits facing the saved direction', () => {
  const h = runSeat();
  assert.equal(h.at(0, { playVisible: true }).kind, 'clickPlay');
  assert.equal(h.at(1200, { playVisible: true }).kind, 'wait');
  assert.equal(h.at(1700, { hud: true }).kind, 'wait', 'the HUD leads to locate, not the World Map');
  assert.equal(h.s.step, 'locate');
  assert.equal(h.at(2100, { hud: true, zone: 'winter-cottage' }).kind, 'wait', 'waits for a readable position');
  assert.ok(!h.acts.some((a) => a.kind === 'clickMap' || a.kind === 'clickZone'), 'the saved zone is never picked from the map');

  const tol = LAST_SPOT.walkTolPx;
  let x = 300, y = 400, facing = 'right';
  const obs = () => ({ zone: 'winter-cottage', playerX: x, playerY: y, facing: facing, fps: 60 });
  const walkKeys = [];
  let held = 0, guard = 0;
  let a = h.at(2500, obs());
  while (a && a.kind === 'hold' && guard++ < 100) {
    const within = Math.abs(SEAT.x - x) <= tol && Math.abs(SEAT.y - y) <= tol;
    if (within) break;   // this hold is the facing turn, not a walk step
    walkKeys.push(a.key + ' ' + a.ms);
    assert.ok(a.ms >= LAST_SPOT.walkMinMs && a.ms <= LAST_SPOT.walkStepMs, `hold ${a.ms} ms stays inside the tap window`);
    held += a.ms;
    const d = LAST_SPOT.walkPxPerMs * a.ms;
    if (a.key === 'ArrowRight') { x += d; facing = 'right'; }
    else if (a.key === 'ArrowLeft') { x -= d; facing = 'left'; }
    else if (a.key === 'ArrowDown') { y += d; facing = 'down'; }
    else if (a.key === 'ArrowUp') { y -= d; facing = 'up'; }
    else assert.fail('unexpected key ' + a.key);
    a = h.at(h.now + a.ms + 110, obs());
  }
  assert.ok(Math.abs(x - SEAT.x) <= tol && Math.abs(y - SEAT.y) <= tol, `closed loop lands within ${tol} px: (${x}, ${y})`);
  assert.ok(held < LAST_SPOT.walkCapMs, `the walk (${held} ms held) fits the cap`);
  assert.ok(walkKeys.some((k) => k.startsWith('ArrowDown')), 'the far y axis walks down first');
  assert.ok(walkKeys.some((k) => k.startsWith('ArrowRight')), 'the x axis then walks right');
  assert.ok(walkKeys.some((k) => { const ms = Number(k.split(' ')[1]); return ms < LAST_SPOT.walkStepMs && ms >= LAST_SPOT.walkMinMs; }), 'the closed loop scales its last holds down');
  assert.equal(a.kind, 'sit', 'the walk ended moving down, so the character already faces the saved direction');
  assert.equal(h.s.step, 'sitWait');
  assert.equal(h.at(h.now + 2600, { seated: true, facing: 'down' }).kind, 'wait');
  assert.equal(h.s.step, 'verify');
  assert.equal(h.at(h.now + 400, { seated: true, prompt: true }).kind, 'done');
  assert.equal(Travel.phaseOf(h.s), 'done');
  assert.equal(h.acts.filter((k) => k.kind === 'sit').length, 1, 'exactly one seat click on the happy path');
});

test('travel: a last-seat arrival facing another direction turns to the saved facing before sitting', () => {
  const h = runSeat();
  h.at(0, { hud: true });
  const tol = LAST_SPOT.walkTolPx;
  let x = 300, y = 609.5, facing = 'right';
  const obs = () => ({ zone: 'winter-cottage', playerX: x, playerY: y, facing: facing, fps: 60 });
  let a = h.at(400, obs());
  let guard = 0;
  while (a && a.kind === 'hold' && guard++ < 20) {
    if (Math.abs(SEAT.x - x) <= tol && Math.abs(SEAT.y - y) <= tol) break;   // this hold is the facing turn
    assert.equal(a.key, 'ArrowRight', 'only the x axis is left to walk');
    const d = LAST_SPOT.walkPxPerMs * a.ms;
    x += d;
    assert.ok(x <= SEAT.x + 0.01, 'the closed loop does not overshoot the saved x');
    a = h.at(h.now + a.ms + 110, obs());
  }
  assert.ok(Math.abs(x - SEAT.x) <= tol, `x lands within ${tol} px: ${x}`);
  assert.equal(a.kind, 'hold', 'arrival turns to the saved facing');
  assert.equal(a.key, 'ArrowDown', 'the saved direction, not the walk key');
  assert.equal(a.ms, LAST_SPOT.faceMs);
  assert.equal(h.s.step, 'seatFace');
  assert.equal(h.at(h.now + LAST_SPOT.faceMs + 150, { seated: false, facing: 'down' }).kind, 'sit');
  assert.equal(h.s.step, 'sitWait');
});

test('travel: a last-seat walk that arrives already facing the saved direction sits without a turn', () => {
  const h = runSeat();
  h.at(0, { hud: true });
  assert.equal(h.s.step, 'locate');
  const a = h.at(400, { zone: 'winter-cottage', playerX: 360, playerY: 608, facing: 'down' });
  assert.equal(a.kind, 'sit');
  assert.equal(h.s.step, 'sitWait');
  assert.ok(!h.acts.some((k) => k.kind === 'hold'), 'no facing hold when the walk already faces the saved direction');
  assert.equal(h.at(3000, { seated: true, facing: 'down' }).kind, 'wait');
  assert.equal(h.at(3400, { seated: true, prompt: true }).kind, 'done');
});

test('travel: a last-seat route that lands in another zone fails by name instead of walking there', () => {
  const h = runSeat();
  h.at(0, { hud: true });
  assert.equal(h.at(400, { zone: 'vivid-swamp', playerX: 300, playerY: 400, facing: 'up' }).kind, 'wait');
  const fail = h.at(400 + LAST_SPOT.zoneCapMs + 100, { zone: 'vivid-swamp', playerX: 300, playerY: 400, facing: 'up' });
  assert.equal(fail.kind, 'fail');
  assert.equal(fail.reason, 'not in the saved zone (winter-cottage)');
  assert.ok(!h.acts.some((a) => a.kind === 'hold'), 'no walk is spent in the wrong zone');
});

test('travel: a last-seat route whose zone never becomes readable fails by name', () => {
  const h = runSeat();
  h.at(0, { hud: true });
  assert.equal(h.at(400, { playerX: 300, playerY: 400 }).kind, 'wait');
  const fail = h.at(400 + LAST_SPOT.zoneCapMs + 100, { playerX: 300, playerY: 400 });
  assert.equal(fail.kind, 'fail');
  assert.equal(fail.reason, 'zone did not load');
});

test('travel: a last-seat seat that does not take nudges with the saved facing key', () => {
  const h = runSeat();
  h.at(0, { hud: true });
  h.at(400, { zone: 'winter-cottage', playerX: 362, playerY: 610, facing: 'down' });
  assert.equal(h.s.step, 'sitWait');
  const nudge = h.at(3000, { seated: false });
  assert.equal(nudge.kind, 'hold');
  assert.equal(nudge.key, 'ArrowDown', 'the saved facing, not the static spot ArrowUp');
  assert.equal(nudge.ms, LAST_SPOT.nudgeUpMs);
  assert.equal(h.at(3800, { seated: true }).kind, 'sit', 'the retry sits again');
  assert.equal(h.at(6400, { seated: true }).kind, 'wait', 'seated now, verify starts');
  const verifyNudge = h.at(6400 + LAST_SPOT.verifyCapMs, { seated: true });
  assert.equal(verifyNudge.kind, 'hold');
  assert.equal(verifyNudge.key, 'ArrowDown', 'the no-prompt nudge uses the saved facing too');
});

test('travel: the last-seat walk bails on a starved page instead of spending its cap', () => {
  const h = runSeat();
  h.at(0, { hud: true });
  const wait = h.at(400, { zone: 'winter-cottage', playerX: 300, playerY: 400, facing: 'down', fps: 1 });
  assert.equal(wait.kind, 'wait', 'one low reading is a hitch');
  const fail = h.at(900, { zone: 'winter-cottage', playerX: 300, playerY: 400, facing: 'down', fps: 1 });
  assert.equal(fail.kind, 'fail');
  assert.equal(fail.reason, 'the game is barely rendering (1 fps)');
  assert.equal(h.s.walk.ms, 0, 'no hold is spent on a page that cannot move');
});

test('travel: a last-seat walk that never reaches the saved seat runs out of cap and names it', () => {
  const h = runSeat();
  h.at(0, { hud: true });
  let x = 300, y = 400;
  let a = h.at(400, { zone: 'winter-cottage', playerX: x, playerY: y, facing: 'down', fps: 60 });
  let guard = 0;
  // Moving on every hold but never converging (e.g. a sliding surface that overshoots the seat).
  while (a.kind === 'hold' && guard++ < 120) {
    if (a.key === 'ArrowRight') x += 35;
    else if (a.key === 'ArrowLeft') x -= 35;
    else if (a.key === 'ArrowDown') y += 35;
    else if (a.key === 'ArrowUp') y -= 35;
    a = h.at(h.now + a.ms + 120, { zone: 'winter-cottage', playerX: x, playerY: y, facing: 'down', fps: 60 });
  }
  assert.equal(a.kind, 'fail');
  assert.equal(a.reason, 'did not reach the saved seat');
  assert.ok(h.s.walk.ms >= LAST_SPOT.walkCapMs, 'the cap is spent before failing');
  assert.ok(guard < 80, 'bounded by walkCapMs');
});

test('travel: a water edge blocks one axis, so the walk aligns the other axis and sits over the water', () => {
  // Live 2026-12-26 (Winter Cottage): the standing character stops at the shoreline y 587 while
  // the saved seated position is over the water at (362.5, 609.8). The walk must not burn its cap
  // holding into the water; it marks y blocked, walks x to the seat column, faces down and sits.
  const h = runSeat();
  h.at(0, { hud: true });
  const EDGE = 587;
  let x = 350, y = EDGE, facing = 'down';
  let a = h.at(400, { zone: 'winter-cottage', playerX: x, playerY: y, facing: facing, fps: 60 });
  const keys = [];
  let guard = 0;
  while (a.kind === 'hold' && guard++ < 20) {
    if (Math.abs(x - SEAT.x) <= LAST_SPOT.walkTolPx && a.key === 'ArrowDown' && a.ms === LAST_SPOT.faceMs) break;   // the facing turn, not a walk step
    keys.push(a.key + ' ' + a.ms);
    const d = LAST_SPOT.walkPxPerMs * a.ms;
    if (a.key === 'ArrowRight') { x += d; facing = 'right'; }
    else if (a.key === 'ArrowLeft') { x -= d; facing = 'left'; }
    else if (a.key === 'ArrowDown') { y = Math.min(y + d, EDGE); facing = 'down'; }   // water stops a standing character at the edge
    else if (a.key === 'ArrowUp') { y = Math.max(y - d, 0); facing = 'up'; }
    else assert.fail('unexpected key ' + a.key);
    a = h.at(h.now + a.ms + 110, { zone: 'winter-cottage', playerX: x, playerY: y, facing: facing, fps: 60 });
  }
  assert.equal(y, EDGE, 'the character never walks into the water');
  assert.ok(Math.abs(x - SEAT.x) <= LAST_SPOT.walkTolPx, `x aligns with the saved seat column: ${x}`);
  assert.equal(keys.filter((k) => k === 'ArrowDown ' + Math.round((SEAT.y - EDGE) / LAST_SPOT.walkPxPerMs)).length, 2, 'two blocked holds mark y blocked');
  assert.ok(keys.some((k) => k.startsWith('ArrowRight ')), 'the open x axis is walked after y blocks');
  const heldWalkMs = keys.reduce((n, k) => n + Number(k.split(' ')[1]), 0);
  assert.ok(heldWalkMs < 1000, `the blocked walk stays inside a second of held keys (${heldWalkMs} ms)`);
  assert.equal(a.kind, 'sit', 'the final approach already faces down, so no turn hold is needed');
  assert.equal(h.s.step, 'sitWait');
  assert.equal(h.at(h.now + 2600, { seated: true, facing: 'down' }).kind, 'wait');
  assert.equal(h.at(h.now + 3000, { seated: true, prompt: true }).kind, 'done');
  assert.equal(h.acts.filter((k) => k.kind === 'sit').length, 1, 'one seat click');
});

test('travel: a last-seat walk aligns across the saved facing first, so an uneven shoreline is met on the seat column', () => {
  // Live 2026-12-26: the walkable shoreline is not level. The saved seat (362.5, 609.8) faces
  // down, so the walk must reach x 362.5 before it approaches the water edge; walking down at
  // x 350 first stopped 12 px short of the seat depth.
  const h = runSeat();
  h.at(0, { hud: true });
  const edgeAt = (x) => (x >= 358 ? 599 : 587);
  let x = 350, y = 580, facing = 'left';
  let a = h.at(400, { zone: 'winter-cottage', playerX: x, playerY: y, facing: facing, fps: 60 });
  const keys = [];
  let guard = 0;
  while (a.kind === 'hold' && guard++ < 30) {
    if (Math.abs(x - SEAT.x) <= LAST_SPOT.walkTolPx && a.key === 'ArrowDown' && a.ms === LAST_SPOT.faceMs) break;   // the facing turn
    keys.push(a.key + ' ' + a.ms);
    const d = LAST_SPOT.walkPxPerMs * a.ms;
    if (a.key === 'ArrowRight') { x += d; facing = 'right'; }
    else if (a.key === 'ArrowLeft') { x -= d; facing = 'left'; }
    else if (a.key === 'ArrowDown') { assert.ok(Math.abs(x - SEAT.x) <= LAST_SPOT.walkTolPx, 'no down walk before the seat column is reached'); y = Math.min(y + d, edgeAt(x)); facing = 'down'; }
    else if (a.key === 'ArrowUp') { y = Math.max(y - d, 0); facing = 'up'; }
    else assert.fail('unexpected key ' + a.key);
    a = h.at(h.now + a.ms + 110, { zone: 'winter-cottage', playerX: x, playerY: y, facing: facing, fps: 60 });
  }
  assert.ok(keys[0].startsWith('ArrowRight '), 'the across-facing axis walks first');
  assert.equal(keys.filter((k) => k === 'ArrowRight ' + Math.round((SEAT.x - 350) / LAST_SPOT.walkPxPerMs)).length, 1, 'x reaches the saved column in one scaled hold');
  assert.ok(y > 587, `the deeper shoreline on the seat column is walked (y ${y})`);
  assert.equal(y, edgeAt(x), 'the walk stops at the water edge on the saved column');
  assert.ok(Math.abs(y - SEAT.y) < 12, `the walk gets within a few px of the saved seat depth (y ${y})`);
  assert.equal(a.kind, 'sit', 'the final approach already faces down, so it sits without a turn');
  assert.equal(h.s.step, 'sitWait');
  assert.equal(h.at(h.now + 2600, { seated: true, facing: 'down' }).kind, 'wait');
  assert.equal(h.at(h.now + 3000, { seated: true, prompt: true }).kind, 'done');
});

test('travel: a saved seat blocked on both axes fails early without holding the other axis', () => {
  const h = runSeat();
  h.at(0, { hud: true });
  const x = 300, y = 587;
  let a = h.at(400, { zone: 'winter-cottage', playerX: x, playerY: y, facing: 'down', fps: 60 });
  let guard = 0;
  while (a.kind === 'hold' && guard++ < 20) {
    // Both axes are walled off: the character never moves whatever key is held. The walk tries
    // the across-facing x axis first (the seat faces down), and its block fails the route.
    assert.equal(a.key, 'ArrowRight');
    a = h.at(h.now + a.ms + 110, { zone: 'winter-cottage', playerX: x, playerY: y, facing: 'down', fps: 60 });
  }
  assert.equal(a.kind, 'fail');
  assert.equal(a.reason, 'the saved seat is out of reach');
  assert.equal(guard, 2, 'two blocked x holds mark x blocked and fail at once');
  assert.deepEqual(h.s.walk.stuck, { x: 2, y: 0 }, 'only the held axis counts its stalls');
  assert.equal(h.s.walk.blocked.x, true);
  assert.equal(h.s.walk.blocked.y, false, 'y was never held, so it is not blocked');
  assert.ok(h.s.walk.ms < LAST_SPOT.walkCapMs, 'the cap is not spent');
});

test('travel: a blocked across-facing axis fails instead of sitting off the seat column', () => {
  // Saved seat faces down (y is the saved-facing axis). A wall stops x at 310, 52 px short of
  // the saved column 362.5, while y already sits at the saved depth: the blocked across-facing
  // axis must not count as arrival (the old rule accepted it and sat 50 px off the seat).
  const h = runSeat();
  h.at(0, { hud: true });
  const WALL = 310;
  let x = 300;
  const y = 609.5;
  let a = h.at(400, { zone: 'winter-cottage', playerX: x, playerY: y, facing: 'down', fps: 60 });
  let guard = 0;
  while (a.kind === 'hold' && guard++ < 10) {
    assert.equal(a.key, 'ArrowRight', 'only the x axis is left to walk');
    x = Math.min(x + LAST_SPOT.walkPxPerMs * a.ms, WALL);
    a = h.at(h.now + a.ms + 110, { zone: 'winter-cottage', playerX: x, playerY: y, facing: 'down', fps: 60 });
  }
  assert.equal(a.kind, 'fail');
  assert.equal(a.reason, 'the saved seat is out of reach');
  assert.ok(!h.acts.some((k) => k.kind === 'sit'), 'never sits on the wrong column');
  assert.ok(!h.acts.some((k) => k.key === 'ArrowDown'), 'never walks the saved-facing axis after x walls off');
  assert.equal(x, WALL);
  assert.equal(h.s.walk.blocked.x, true, 'x is marked blocked after two stalled holds');
  assert.equal(h.s.walk.blocked.y, false, 'y is never held: it is already at the saved depth');
  assert.ok(guard <= 4, `fails after a few blocked holds (${guard})`);
});

test('travel: one stalled hold on the across-facing axis does not block it after the water edge blocked the saved-facing axis', () => {
  // Saved seat faces down. The character sits at the water edge y 587 with x inside the x
  // tolerance; two down holds stall (the edge blocks the saved-facing y axis) while the character
  // drifts to x 368.9, outside the x tolerance. A first left hold then stalls once (transient
  // obstacle): the blocked counter is per axis, so one x stall must not mark x blocked (the old
  // shared counter did and failed the route); the next left hold moves and the route sits.
  const h = runSeat();
  h.at(0, { hud: true });
  const EDGE = 587;
  let x = 362.5, y = EDGE, facing = 'down';
  const obs = () => ({ zone: 'winter-cottage', playerX: x, playerY: y, facing: facing, fps: 60 });
  let a = h.at(400, obs());
  for (let i = 0; i < 2; i++) {
    assert.equal(a.key, 'ArrowDown');
    assert.equal(h.s.walk.blocked.y, false);
    x += 3.2;   // sideways drift out of the x tolerance
    y = Math.min(y + LAST_SPOT.walkPxPerMs * a.ms, EDGE);
    facing = 'down';
    a = h.at(h.now + a.ms + 110, obs());
  }
  assert.ok(Math.abs(x - SEAT.x) > LAST_SPOT.walkTolPx, 'x drifted out of tolerance');
  assert.equal(h.s.walk.blocked.y, true, 'the water edge marks the saved-facing y axis blocked');
  assert.equal(h.s.walk.blocked.x, false);
  assert.equal(a.key, 'ArrowLeft', 'the open x axis walks back to the seat column');
  // First left hold stalls once: x is not blocked yet.
  facing = 'left';
  a = h.at(h.now + a.ms + 110, obs());
  assert.equal(h.s.step, 'seatWalk', 'one x stall does not fail the route');
  assert.equal(h.s.walk.blocked.x, false, 'one stalled x hold does not block x');
  assert.equal(h.s.walk.stuck.x, 1, 'x keeps its own stall count');
  assert.equal(h.s.walk.stuck.y, 2, 'y keeps its own stall count');
  assert.equal(a.key, 'ArrowLeft', 'x tries again');
  // Second left hold moves freely to the seat column.
  x -= LAST_SPOT.walkPxPerMs * a.ms;
  a = h.at(h.now + a.ms + 110, obs());
  assert.ok(Math.abs(x - SEAT.x) <= LAST_SPOT.walkTolPx, `x reaches the seat column (${x})`);
  assert.equal(h.s.walk.stuck.x, 0, 'a moving hold resets only its own axis');
  assert.equal(a.kind, 'hold', 'arrival turns to the saved facing');
  assert.equal(a.key, 'ArrowDown');
  assert.equal(a.ms, LAST_SPOT.faceMs);
  assert.equal(h.s.step, 'seatFace');
  assert.equal(h.at(h.now + LAST_SPOT.faceMs + 150, { seated: false, facing: 'down' }).kind, 'sit');
});

test('travel: a last-seat walk without a position fails instead of walking blind', () => {
  const h = runSeat();
  h.at(0, { hud: true });
  assert.equal(h.at(400, { zone: 'winter-cottage', playerX: 300, playerY: 400 }).kind, 'hold');
  assert.equal(h.s.step, 'seatWalk');
  const fail = h.at(900, { zone: 'winter-cottage', playerX: 300, playerY: null });
  assert.equal(fail.kind, 'fail');
  assert.equal(fail.reason, 'no player position');
});
