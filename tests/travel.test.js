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

test('travel: a hidden tab waits before Play and does not spend boot or budget caps', () => {
  assert.equal(run().at(0, { playVisible: true }).kind, 'clickPlay', 'omitted visible still means visible');
  const h = run();
  [0, 15_000, 80_000].forEach(function (t) {
    const a = h.at(t, { playVisible: true, visible: false });
    assert.equal(a.kind, 'wait', 'hidden tick at ' + t + ' waits');
    assert.equal(h.acts.length, 0, 'no action is emitted while hidden');
    assert.equal(h.s.step, 'boot', 'the route is still waiting for visibility at ' + t);
  });
  assert.equal(h.s.hiddenAt, 0, 'the first hidden tick is remembered');
  const play = h.at(80_100, { playVisible: true, visible: true });
  assert.equal(play.kind, 'clickPlay', 'the first visible tick clicks Play');
  assert.equal(h.s.step, 'play');
  assert.equal(h.at(81_300, { playVisible: true, visible: true }).kind, 'wait');
  assert.equal(h.at(81_800, { hud: true, visible: true }).kind, 'clickMap');
  assert.equal(h.s.step, 'mapWait');
});

test('travel: hiding during the play wait does not spend the play cap', () => {
  const h = run();
  assert.equal(h.at(0, { playVisible: true }).kind, 'clickPlay');
  assert.equal(h.at(14_000, { playVisible: true, visible: false }).kind, 'wait');
  assert.equal(h.at(59_000, { playVisible: true, visible: false }).kind, 'wait');
  const back = h.at(59_100, { playVisible: true, visible: true });
  assert.equal(back.kind, 'wait', 'the play wait continues instead of failing the 15 s play cap');
  assert.equal(h.at(59_600, { hud: true, visible: true }).kind, 'clickMap');
});
