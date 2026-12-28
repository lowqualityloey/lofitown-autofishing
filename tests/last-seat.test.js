/*
 * last-seat.test.js — remember the player's last fishing seat and return to it in any zone.
 *
 * Covers the dynamic spot builder and scene labels, the pure x/y walk planner (same scene,
 * World Map zone, non-map zones and named failures), the core scene/snapshot readers and dynamic
 * return arming, and the panel's per-profile last-seat record helpers.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Travel = require('../src/travel.js');

const CORE = fs.readFileSync(path.join(__dirname, '..', 'autofish.js'), 'utf8');
const PANEL = fs.readFileSync(path.join(__dirname, '..', 'panel.js'), 'utf8');

function seat(over) {
  return Object.assign({ scene: 'fishing', x: 140, y: 300, face: 'ArrowLeft', seat: 'x1', at: 1000 }, over || {});
}

/** Drive a dynamic planner tick by tick with a simple world model. */
function drive(st, startObs, opts) {
  const o = opts || {};
  let clock = o.clock == null ? 1000 : o.clock;
  const pos = Object.assign({ x: 100, y: 300 }, o.pos || {});
  let seated = !!o.seated;
  let prompt = !!o.prompt;
  const steps = [];
  const holds = [];
  for (let i = 0; i < 200; i++) {
    const obs = Object.assign({
      hud: true,
      scene: st.def.scene,
      playerX: pos.x,
      playerY: pos.y,
      seated: seated,
      prompt: prompt,
      fps: 60,
    }, startObs || {});
    const res = Travel.next(st, obs, clock);
    const a = res.action;
    if (!a) break;
    steps.push(a);
    if (a.kind === 'hold') {
      holds.push(a);
      if (o.move !== false) {
        const axis = (a.key === 'ArrowLeft' || a.key === 'ArrowRight') ? 'x' : 'y';
        const sign = (a.key === 'ArrowRight' || a.key === 'ArrowDown') ? 1 : -1;
        pos[axis] += sign * 0.09 * a.ms;
      }
      clock += a.ms + 130;
    } else if (a.kind === 'sit') {
      if (o.seatTakes !== false) {
        seated = true;
        if (o.promptAfterSit !== false) prompt = true;
      }
      clock += 100;
    } else if (a.kind === 'wait') {
      clock += 500;
    } else {
      break;
    }
  }
  return { st, clock, pos, steps, holds };
}

test('lastSeatSpot builds the dynamic spot from a valid seat with zone labels and map shortcuts', () => {
  const fishing = Travel.lastSeatSpot({ scene: ' fishing ', x: 120.44, y: 300.76, face: 'ArrowLeft', seat: 'x440y336', at: 5 });
  assert.equal(fishing.id, 'last-seat');
  assert.equal(fishing.dynamic, true);
  assert.equal(fishing.scene, 'fishing');
  assert.equal(fishing.zoneLabel, 'Fishing Pier');
  assert.equal(fishing.label, 'last seat in Fishing Pier');
  assert.equal(fishing.menuLabel, 'Last seat (automatic)');
  assert.equal(fishing.seatLabel, 'Sit in a portable seat');
  assert.equal(fishing.targetX, 120.4);
  assert.equal(fishing.targetY, 300.8);
  assert.equal(fishing.faceKey, 'ArrowLeft');
  assert.equal(fishing.walkTolerance, 8);
  assert.equal(fishing.walkCrossTolerance, undefined, 'the cross axis has no stop-short tolerance: it must be reached');
  assert.equal(fishing.walkCapMs, 18000);
  assert.equal(fishing.budgetMs, 90000);

  const map = {
    main: 'Main Town',
    fishing: 'Fishing Pier',
    'vivid-swamp': 'Vivid Swamp',
    'volcanic-beach': 'Volcanic Island',
    arctic: 'Arctic',
    'evernight-peak': 'Evernight Peak',
  };
  Object.keys(map).forEach(function (scene) {
    const s = Travel.lastSeatSpot({ scene: scene, x: 1, y: 2, face: 'ArrowUp' });
    assert.equal(s.zoneLabel, map[scene], scene + ' has its World Map label');
    assert.equal(s.label, 'last seat in ' + map[scene]);
  });

  const winter = Travel.lastSeatSpot({ scene: 'winter-cottage', x: 1, y: 2, face: 'ArrowDown' });
  assert.equal(winter.zoneLabel, null, 'a burrow has no World Map shortcut');
  assert.equal(winter.label, 'last seat in Winter Cottage');
  assert.equal(winter.faceKey, 'ArrowDown');

  const unknown = Travel.lastSeatSpot({ scene: 'mystery-cave', x: 1, y: 2, face: 'nope' });
  assert.equal(unknown.zoneLabel, null);
  assert.equal(unknown.label, 'last seat in mystery-cave');
  assert.equal(unknown.faceKey, 'ArrowUp', 'an invalid facing falls back to ArrowUp');

  assert.equal(Travel.sceneLabel('winter-cottage'), 'Winter Cottage');
  assert.equal(Travel.sceneMapLabel('winter-cottage'), null);
  assert.equal(Travel.sceneMapLabel('fishing'), 'Fishing Pier');
  assert.equal(Travel.sceneLabel(''), 'unknown zone');
  assert.equal(Travel.sceneLabel(null), 'unknown zone');

  [
    null, undefined, {}, { scene: '', x: 1, y: 2 },
    { scene: 'x'.repeat(81), x: 1, y: 2 },
    { scene: 'fishing', x: NaN, y: 1 },
    { scene: 'fishing', x: 1, y: Infinity },
    { scene: 'fishing', x: -1001, y: 1 },
    { scene: 'fishing', x: 1, y: 10001 },
    { scene: 'fishing', x: '5', y: 1 },
  ].forEach(function (bad) {
    assert.equal(Travel.lastSeatSpot(bad), null, 'invalid seat rejected: ' + JSON.stringify(bad));
  });

  assert.equal(Travel.trySpot('last-seat').menuLabel, 'Last seat (automatic)');
  assert.deepEqual(Object.keys(Travel.SPOTS), ['last-seat', 'vivid-swamp-marlins-rear'], 'menu order: Last seat, then Vivid Swamp');
});

test('dynamic same-scene route skips the map and walks y then x for a horizontal facing', () => {
  const spot = Travel.lastSeatSpot(seat({ scene: 'fishing', x: 140, y: 300, face: 'ArrowLeft' }));
  const st = Travel.start(spot, 1000);
  assert.equal(st.spot, 'last-seat');
  assert.equal(st.def, spot);
  assert.equal(st.deadline, 1000 + 90000);
  assert.equal(Travel.phaseOf(st), 'boot');

  const run = drive(st, { scene: 'fishing' }, { pos: { x: 100, y: 250 } });
  assert.equal(run.st.step, 'done', 'the route finishes at the CAST prompt');
  const kinds = run.steps.map(function (a) { return a.kind; });
  assert.ok(!kinds.includes('clickPlay'), 'same scene never presses Play');
  assert.ok(!kinds.includes('clickMap'), 'same scene never opens the World Map');
  assert.ok(!kinds.includes('clickZone'), 'same scene never clicks a zone tile');
  assert.deepEqual(run.holds.map(function (h) { return h.key; }), ['ArrowDown', 'ArrowDown', 'ArrowRight'],
    'horizontal facing approaches y first and x last');
  assert.ok(kinds.includes('sit'), 'the portable seat is clicked');
  assert.ok(kinds.includes('done'));
});

test('arrival allows the 8 px tolerance only on the saved-facing axis', () => {
  function first(seatOver, pos) {
    const spot = Travel.lastSeatSpot(seat(seatOver));
    const st = Travel.start(spot, 1000);
    return Travel.next(st, {
      hud: true, scene: 'fishing', playerX: pos.x, playerY: pos.y, seated: false, prompt: false, fps: 60,
    }, 1000);
  }
  // Horizontal saved facing: x is the saved-facing axis (8 px tolerance), so 7 px short on x
  // with the cross axis on target sits.
  let res = first({ x: 140, y: 300, face: 'ArrowLeft' }, { x: 133, y: 300 });
  assert.equal(res.action.kind, 'sit', '7 px short along the saved-facing axis sits');
  // Across the saved-facing axis the target must be reached: 3 px short must walk, not sit.
  res = first({ x: 140, y: 300, face: 'ArrowLeft' }, { x: 140, y: 303 });
  assert.equal(res.action.kind, 'hold', '3 px short across the saved-facing axis must walk, not sit');
  assert.equal(res.action.key, 'ArrowUp');
  assert.equal(res.action.ms, 80);
  res = first({ x: 140, y: 300, face: 'ArrowLeft' }, { x: 140, y: 307 });
  assert.equal(res.action.kind, 'hold', '7 px across the saved-facing axis is too far to sit');
  assert.equal(res.action.key, 'ArrowUp');
  assert.equal(res.action.ms, 80);
  // Vertical saved facing: y is the saved-facing axis, x the cross axis.
  res = first({ x: 140, y: 300, face: 'ArrowUp' }, { x: 147, y: 293 });
  assert.equal(res.action.kind, 'hold', '7 px short on the cross axis walks when facing up');
  assert.equal(res.action.key, 'ArrowLeft');
  assert.equal(res.action.ms, 80);
  // 9 px on the facing axis is outside its tolerance and walks.
  res = first({ x: 140, y: 300, face: 'ArrowLeft' }, { x: 131, y: 300 });
  assert.equal(res.action.kind, 'hold');
  assert.equal(res.action.key, 'ArrowRight');
  assert.equal(res.action.ms, 100);

  const moveOnlyCross = drive(Travel.start(Travel.lastSeatSpot(seat({ x: 140, y: 300, face: 'ArrowLeft' })), 1000),
    { scene: 'fishing' }, { pos: { x: 140, y: 307 } });
  assert.equal(moveOnlyCross.st.step, 'done', 'the cross-axis hold reaches the target and sits');
  assert.deepEqual(moveOnlyCross.holds.map(function (h) { return h.key; }), ['ArrowUp'], 'one cross-axis hold is enough');
  // A cross-axis hold that crosses the target line still arrives (no bounce back to the target).
  const crossPast = drive(Travel.start(Travel.lastSeatSpot(seat({ x: 140, y: 300, face: 'ArrowLeft' })), 1000),
    { scene: 'fishing' }, { pos: { x: 140, y: 304 } });
  assert.equal(crossPast.st.step, 'done', 'crossing the target line on the cross axis arrives');
  assert.deepEqual(crossPast.holds.map(function (h) { return h.key; }), ['ArrowUp'], 'no correction hold after crossing');
});

test('blocked across-facing axis fails the walk instead of sitting short', () => {
  // Horizontal saved facing: y is the across-facing axis. The player stands 7 px short along
  // the saved-facing axis (allowed) and 3 px short across it; a wall on y blocks the walk.
  const spot = Travel.lastSeatSpot(seat({ scene: 'fishing', x: 140, y: 300, face: 'ArrowLeft' }));
  const st = Travel.start(spot, 1000);
  const keys = [];
  let clock = 1000;
  let last = null;
  for (let i = 0; i < 10; i++) {
    last = Travel.next(st, {
      hud: true, scene: 'fishing', playerX: 133, playerY: 303, seated: false, prompt: false, fps: 60,
    }, clock);
    if (last.action.kind === 'hold') {
      keys.push(last.action.key);
      clock += last.action.ms + 130;
    } else break;
  }
  assert.deepEqual(keys, ['ArrowUp', 'ArrowUp', 'ArrowUp'], 'three blocked across-facing holds');
  assert.equal(last.action.kind, 'fail', 'the walk fails instead of sitting 3 px short across the saved facing');
  assert.equal(last.action.reason, 'did not reach the last seat');
});

test('blocked saved-facing axis may stop short inside its 8 px tolerance', () => {
  // Vertical saved facing: y is the saved-facing axis. The cross axis (x) is reached, and the
  // blocked saved-facing axis is 7 px short: the saved-facing axis may stop short, so sit.
  const spot = Travel.lastSeatSpot(seat({ scene: 'fishing', x: 140, y: 300, face: 'ArrowUp' }));
  const st = Travel.start(spot, 1000);
  const near = Travel.next(st, {
    hud: true, scene: 'fishing', playerX: 140, playerY: 307, seated: false, prompt: false, fps: 60,
  }, 1000);
  assert.equal(near.action.kind, 'sit', '7 px short on the blocked saved-facing axis still sits');

  // The same blocked saved-facing axis fails once the shortfall is outside the 8 px tolerance.
  const far = Travel.start(Travel.lastSeatSpot(seat({ scene: 'fishing', x: 140, y: 300, face: 'ArrowUp' })), 1000);
  const keys = [];
  let clock = 1000;
  let last = null;
  for (let i = 0; i < 10; i++) {
    last = Travel.next(far, {
      hud: true, scene: 'fishing', playerX: 140, playerY: 309, seated: false, prompt: false, fps: 60,
    }, clock);
    if (last.action.kind === 'hold') {
      keys.push(last.action.key);
      clock += last.action.ms + 130;
    } else break;
  }
  assert.deepEqual(keys, ['ArrowUp', 'ArrowUp', 'ArrowUp'], 'three blocked saved-facing holds');
  assert.equal(last.action.kind, 'fail');
  assert.equal(last.action.reason, 'did not reach the last seat');
});

test('blocked-axis detection resets after an axis moves', () => {
  const spot = Travel.lastSeatSpot(seat({ scene: 'fishing', x: 200, y: 200, face: 'ArrowUp' }));
  const st = Travel.start(spot, 1000);
  let clock = 1000;
  function tick(px, py) {
    const res = Travel.next(st, {
      hud: true, scene: 'fishing', playerX: px, playerY: py, seated: false, prompt: false, fps: 60,
    }, clock);
    clock += 1000;
    return res.action;
  }
  assert.equal(tick(100, 100).key, 'ArrowRight');
  assert.equal(tick(100, 100).key, 'ArrowRight', 'one blocked hold');
  assert.equal(tick(105, 100).key, 'ArrowRight', 'a moving hold clears the block count');
  assert.equal(tick(105, 100).key, 'ArrowRight', 'one blocked hold after moving keeps the axis');
  assert.equal(tick(105, 100).key, 'ArrowRight', 'two blocked holds after moving keep the axis');
  assert.equal(tick(105, 100).key, 'ArrowDown', 'a third consecutive blocked hold switches axis');
});

test('dynamic walk approaches x then y for a vertical facing and keeps starting from the current position', () => {
  const spot = Travel.lastSeatSpot(seat({ scene: 'fishing', x: 100, y: 300, face: 'ArrowUp' }));
  const st = Travel.start(spot, 1000);
  const res = Travel.next(st, { hud: true, scene: 'fishing', playerX: 140, playerY: 260, seated: false, prompt: false, fps: 60 }, 1000);
  assert.equal(res.action.kind, 'hold');
  assert.equal(res.action.key, 'ArrowLeft', 'vertical facing walks x first (negative direction)');
  assert.equal(res.state.step, 'walkSeat');

  const res2 = Travel.next(st, { hud: true, scene: 'fishing', playerX: 140, playerY: 260, seated: false, prompt: false, fps: 60 }, 2000);
  assert.equal(res2.action.key, 'ArrowLeft');
});

test('dynamic cross-zone route opens the World Map by label and waits for the saved scene before walking', () => {
  const spot = Travel.lastSeatSpot(seat({ scene: 'fishing', x: 200, y: 120, face: 'ArrowUp' }));
  assert.equal(spot.zoneLabel, 'Fishing Pier');
  const st = Travel.start(spot, 1000);

  let res = Travel.next(st, { hud: true, scene: 'main', seated: false, fps: 60 }, 1000);
  assert.equal(res.action.kind, 'clickMap', 'another zone opens the map');
  assert.equal(res.state.step, 'mapWait');

  res = Travel.next(st, { hud: true, scene: 'main', mapOpen: true, seated: false, fps: 60 }, 1500);
  assert.equal(res.action.kind, 'clickZone', 'the target scene is chosen by its map label');
  assert.equal(res.state.step, 'zoneWait');

  res = Travel.next(st, { hud: true, scene: 'main', mapOpen: true, seated: false, fps: 60 }, 2000);
  assert.equal(res.action.kind, 'wait');

  res = Travel.next(st, { hud: true, scene: 'main', mapOpen: false, seated: false, fps: 60 }, 2500);
  assert.equal(res.action.kind, 'wait', 'the map closed but the scene is still Main Town: never walk');
  assert.equal(res.state.step, 'zoneWait');

  res = Travel.next(st, { hud: true, scene: 'vivid-swamp', mapOpen: false, seated: false, fps: 60 }, 3000);
  assert.equal(res.action.kind, 'wait', 'a wrong scene is never walked');

  res = Travel.next(st, { hud: true, scene: 'fishing', mapOpen: false, seated: false, playerX: 150, playerY: 120, fps: 60 }, 3500);
  assert.equal(res.state.step, 'walkSeat');
  assert.equal(res.action.kind, 'hold');
  assert.equal(res.action.key, 'ArrowRight', 'vertical facing starts with x once the saved scene is loaded');
});

test('dynamic route fails honestly for a non-map scene in another zone; the same scene still walks', () => {
  const winter = { scene: 'winter-cottage', x: 100, y: 100, face: 'ArrowLeft' };
  const away = Travel.start(Travel.lastSeatSpot(winter), 1000);
  const failed = Travel.next(away, { hud: true, scene: 'main', seated: false, fps: 60 }, 1000);
  assert.equal(failed.action.kind, 'fail');
  assert.equal(failed.action.reason, 'last seat is in Winter Cottage and cannot be reached from the map');
  assert.equal(failed.state.step, 'failed');

  const home = Travel.start(Travel.lastSeatSpot(winter), 1000);
  const res = Travel.next(home, { hud: true, scene: 'winter-cottage', playerX: 80, playerY: 70, seated: false, fps: 60 }, 1000);
  assert.equal(res.state.step, 'walkSeat');
  assert.equal(res.action.kind, 'hold');
  assert.equal(res.action.key, 'ArrowDown', 'horizontal facing approaches y first inside the same burrow scene');
});

test('dynamic route re-checks the scene in walk, sit, retry, verify and nudge', () => {
  const spot = Travel.lastSeatSpot(seat({ scene: 'fishing', x: 140, y: 300, face: 'ArrowLeft' }));
  const steps = ['walkSeat', 'sitWait', 'sitRetry', 'verify', 'verifyNudge'];
  for (const step of steps) {
    const make = () => {
      const st = Travel.start(spot, 1000);
      st.step = step;
      st.stepAt = 1000;
      st.until = 1000;
      return st;
    };
    const wrong = Travel.next(make(), {
      scene: 'vivid-swamp', playerX: 140, playerY: 300,
      seated: step === 'sitWait' || step === 'verify', prompt: step === 'verify', fps: 60,
    }, 1000);
    assert.equal(wrong.action.kind, 'fail', step + ' fails in the wrong scene');
    assert.match(wrong.action.reason, /^wrong zone:/, step + ' names the wrong scene');
    assert.equal(wrong.state.step, 'failed');

    const unreadable = Travel.next(make(), {
      scene: null, playerX: 140, playerY: 300,
      seated: step === 'sitWait' || step === 'verify', prompt: step === 'verify', fps: 60,
    }, 1000);
    assert.equal(unreadable.action.kind, 'fail', step + ' fails when the scene is unreadable');
    assert.equal(unreadable.action.reason, 'last seat zone could not be read');
  }
});

test('dynamic route fails when the scene is unreadable or the position is unreadable', () => {
  const st = Travel.start(Travel.lastSeatSpot(seat({ scene: 'fishing' })), 1000);
  let res = Travel.next(st, { hud: true, scene: null, seated: false, fps: 60 }, 1000);
  assert.equal(res.action.kind, 'wait');
  res = Travel.next(st, { hud: true, scene: null, seated: false, fps: 60 }, 2000);
  assert.equal(res.action.kind, 'wait');
  res = Travel.next(st, { hud: true, scene: null, seated: false, fps: 60 }, 4100);
  assert.equal(res.action.kind, 'fail');
  assert.equal(res.action.reason, 'last seat zone could not be read');

  const blind = Travel.start(Travel.lastSeatSpot(seat({ scene: 'fishing', x: 140, y: 300 })), 1000);
  let last = null;
  for (let i = 0; i < 10; i++) {
    last = Travel.next(blind, { hud: true, scene: 'fishing', playerX: null, playerY: null, seated: false, fps: 60 }, 1000 + i * 500);
    assert.notEqual(last.action.kind, 'hold', 'no blind key hold without a readable position');
  }
  assert.equal(last.action.kind, 'fail');
  assert.equal(last.action.reason, 'cannot read the player position');
});

test('dynamic route switches axis when one is blocked and fails when both are blocked', () => {
  const spot = Travel.lastSeatSpot(seat({ scene: 'fishing', x: 200, y: 200, face: 'ArrowUp' }));
  const st = Travel.start(spot, 1000);
  const holds = [];
  let clock = 1000;
  let last = null;
  for (let i = 0; i < 12; i++) {
    last = Travel.next(st, { hud: true, scene: 'fishing', playerX: 100, playerY: 100, seated: false, fps: 60 }, clock);
    if (last.action.kind === 'hold') holds.push(last.action.key);
    if (last.action.kind === 'fail') break;
    clock += 1000;
  }
  assert.deepEqual(holds, ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowDown', 'ArrowDown'],
    'three blocked x holds switch to y, then both blocked axes stop the route');
  assert.equal(last.action.kind, 'fail');
  assert.equal(last.action.reason, 'did not reach the last seat');
});

test('dynamic route walk cap and starved frame rate fail with named reasons', () => {
  const far = Travel.start(Travel.lastSeatSpot(seat({ scene: 'fishing', x: 1000, y: 60, face: 'ArrowLeft' })), 1000);
  let clock = 1000;
  let posX = 100;
  let last = null;
  let holds = 0;
  for (let i = 0; i < 80; i++) {
    last = Travel.next(far, { hud: true, scene: 'fishing', playerX: posX, playerY: 60, seated: false, fps: 60 }, clock);
    if (last.action.kind === 'hold') {
      holds++;
      posX += 1;   // moves, but far too slowly to reach the seat
      clock += last.action.ms + 130;
    } else if (last.action.kind === 'wait') {
      clock += 500;
    } else break;
  }
  assert.equal(last.action.kind, 'fail');
  assert.equal(last.action.reason, 'did not reach the last seat');
  assert.equal(holds, 45, '18 s cap at 400 ms steps');

  const slow = Travel.start(Travel.lastSeatSpot(seat({ scene: 'fishing', x: 200, y: 60 })), 1000);
  let res = Travel.next(slow, { hud: true, scene: 'fishing', playerX: 100, playerY: 60, seated: false, fps: 5 }, 1000);
  assert.equal(res.action.kind, 'wait');
  res = Travel.next(slow, { hud: true, scene: 'fishing', playerX: 100, playerY: 60, seated: false, fps: 5 }, 1600);
  assert.equal(res.action.kind, 'fail');
  assert.equal(res.action.reason, 'the game is barely rendering (5 fps)');
});

test('dynamic arrival uses the saved facing for the seat retry and verify nudge', () => {
  const spot = Travel.lastSeatSpot(seat({ scene: 'fishing', x: 140, y: 300, face: 'ArrowLeft' }));
  const st = Travel.start(spot, 1000);
  const obs = { hud: true, scene: 'fishing', playerX: 140, playerY: 300, fps: 60 };
  let res = Travel.next(st, Object.assign({ seated: false, prompt: false }, obs), 1000);
  assert.equal(res.action.kind, 'sit');
  assert.equal(res.state.step, 'sitWait');
  res = Travel.next(st, Object.assign({ seated: false, prompt: false }, obs), 300);
  assert.equal(res.action.kind, 'wait');
  res = Travel.next(st, Object.assign({ seated: false, prompt: false }, obs), 3600);
  assert.equal(res.action.kind, 'hold');
  assert.equal(res.action.key, 'ArrowLeft');
  assert.equal(res.action.ms, 600);
  assert.equal(res.state.step, 'sitRetry');
  res = Travel.next(st, Object.assign({ seated: false, prompt: false }, obs), 4400);
  assert.equal(res.action.kind, 'sit');
  assert.equal(res.state.step, 'sitWait');
  res = Travel.next(st, Object.assign({ seated: true, prompt: false }, obs), 7100);
  assert.equal(res.state.step, 'verify');
  res = Travel.next(st, Object.assign({ seated: true, prompt: false }, obs), 7600);
  res = Travel.next(st, Object.assign({ seated: true, prompt: false }, obs), 11200);
  assert.equal(res.action.kind, 'hold');
  assert.equal(res.action.key, 'ArrowLeft');
  assert.equal(res.action.ms, 600);
  assert.equal(res.state.step, 'verifyNudge');
  res = Travel.next(st, Object.assign({ seated: true, prompt: true }, obs), 12000);
  assert.equal(res.action.kind, 'sit');
  res = Travel.next(st, Object.assign({ seated: true, prompt: true }, obs), 12600);
  assert.equal(res.action.kind, 'wait');
  res = Travel.next(st, Object.assign({ seated: true, prompt: true }, obs), 16100);
  assert.equal(res.action.kind, 'done');
  assert.equal(st.step, 'done');
});

test('core F.sceneName and F.seatSnapshot read the game scene and seated position', () => {
  const start = CORE.indexOf('F.sceneName = function () {');
  const end = CORE.indexOf('/* ------------------------------------ return to the fishing spot', start);
  assert.ok(start > 0 && end > start, 'F.sceneName and F.seatSnapshot have stable sentinels');
  let game = { currentScene: { name: 'winter-cottage' } };
  const sandbox = {
    F: {},
    castGame: function () { return game; },
    Date: { now: function () { return 1234; } },
    isFinite: isFinite,
  };
  sandbox.F.seatState = function () { return true; };
  sandbox.F.playerPos = function () {
    return { x: 123.456, y: 456.789, seat: 'x440y336', anim: 'sit_left', cameraLeft: 10 };
  };
  vm.runInNewContext(CORE.slice(start, end) + '\nthis.scene = F.sceneName; this.snap = F.seatSnapshot;', sandbox);

  assert.equal(sandbox.scene(), 'winter-cottage', 'the primary read is game.currentScene.name');
  assert.deepEqual(JSON.parse(JSON.stringify(sandbox.snap())), {
    scene: 'winter-cottage', x: 123.5, y: 456.8, face: 'ArrowLeft', seat: 'x440y336', at: 1234,
  }, 'the snapshot carries scene, rounded x/y, facing, seat and time');

  game = { currentScene: { name: '', key: 'arctic' } };
  assert.equal(sandbox.scene(), 'arctic', 'the scene key is the fallback when name is empty');
  game = { currentScene: { name: '', sys: { settings: { key: 'evernight-peak' } } } };
  assert.equal(sandbox.scene(), 'evernight-peak', 'the Phaser sys.settings.key is the next fallback');
  game = { currentScene: { name: '', key: '' }, currentServerRoomId: 'fishing:room-42' };
  assert.equal(sandbox.scene(), 'fishing', 'a public room id is the fallback');
  game = { currentServerRoomId: 'burrow:abc' };
  assert.equal(sandbox.scene(), null, 'a burrow room id cannot masquerade as a scene');
  game = { currentScene: { name: '' }, currentServerRoomId: 'shared-burrow:abc' };
  assert.equal(sandbox.scene(), null);
  game = { currentScene: { name: 'x'.repeat(81) } };
  assert.equal(sandbox.scene(), null);
  game = null;
  assert.equal(sandbox.scene(), null);

  game = { currentScene: { name: 'fishing' } };
  sandbox.F.seatState = function () { return true; };
  sandbox.F.playerPos = function () { return { x: 1, y: 2, seat: 's', anim: 'sit_up' }; };
  assert.equal(sandbox.snap().face, 'ArrowUp');
  sandbox.F.playerPos = function () { return { x: 1, y: 2, seat: 's', anim: 'sit_down' }; };
  assert.equal(sandbox.snap().face, 'ArrowDown');
  sandbox.F.playerPos = function () { return { x: 1, y: 2, seat: 's', anim: 'sit_right' }; };
  assert.equal(sandbox.snap().face, 'ArrowRight');
  sandbox.F.playerPos = function () { return { x: 1, y: 2, seat: 's', anim: 'idle_up' }; };
  assert.equal(sandbox.snap().face, 'ArrowUp', 'an unknown animation falls back to ArrowUp');

  sandbox.F.playerPos = function () { return { x: 1, y: 2, seat: null, anim: 'sit_up' }; };
  assert.equal(sandbox.snap(), null, 'no seat id means no seat snapshot');
  sandbox.F.playerPos = function () { return { x: 1, y: null, seat: 's', anim: 'sit_up' }; };
  assert.equal(sandbox.snap(), null, 'an unreadable y means no seat snapshot');
  sandbox.F.playerPos = function () { return null; };
  assert.equal(sandbox.snap(), null);
  sandbox.F.playerPos = function () { return { x: 1, y: 2, seat: 's', anim: 'sit_up' }; };
  sandbox.F.seatState = function () { return null; };
  assert.equal(sandbox.snap(), null, 'not seated means no seat snapshot');
  game = { currentScene: { name: '' } };
  sandbox.F.seatState = function () { return true; };
  assert.equal(sandbox.snap(), null, 'an unreadable scene means no seat snapshot');
});

test('World Map routing prefers the stable scene-id hotspot and walks away from a wrong scene', () => {
  const CORE_SRC = CORE;
  const tileStart = CORE_SRC.indexOf('  /** The World Map\'s zone hotspot by its stable scene-id element id, or null. */');
  const tileEnd = CORE_SRC.indexOf("  /** The map's zone label", tileStart);
  assert.ok(tileStart > 0 && tileEnd > tileStart, 'travelTile source boundaries are stable');
  const seen = [];
  const sandbox = {
    document: {
      getElementById: (id) => {
        seen.push(id);
        if (id !== 'fast-travel-button-fishing') return null;
        return { getBoundingClientRect: () => ({ width: 120, height: 80 }) };
      },
    },
  };
  require('node:vm').runInNewContext(CORE_SRC.slice(tileStart, tileEnd) + '\nthis.api = { travelTile };', sandbox);
  assert.deepEqual(seen, [], 'no DOM lookup happens until travelTile is called');
  assert.ok(sandbox.api.travelTile('fishing'), 'the scene-id hotspot is found without its visible label');
  assert.equal(sandbox.api.travelTile('arctic'), null, 'a missing hotspot returns null');
  assert.equal(sandbox.api.travelTile(''), null, 'no scene id means no lookup');
  assert.ok(seen.includes('fast-travel-button-fishing'), 'lookup uses the exact #fast-travel-button-<sceneId> id');

  assert.match(CORE_SRC, /const tile = spot\.scene && typeof travelTile === 'function' \? travelTile\(spot\.scene\) : null;\s+const mapOpen = !!\(zoneLabel && \(tile \|\| travelLabel\(zoneLabel\) \|\| travelButton\(zoneLabel\)\)\);/,
    'travelObserve treats the scene-id tile as an open World Map');
  const click = CORE_SRC.slice(CORE_SRC.indexOf("else if (a.kind === 'clickZone')"), CORE_SRC.indexOf("else if (a.kind === 'done')"));
  assert.match(click, /let tile = spot\.dynamic && spot\.scene && typeof travelTile === 'function' \? travelTile\(spot\.scene\) : null;/,
    'dynamic clickZone prefers the scene-id tile');
  assert.match(click, /if \(!tile\) tile = travelButton\(spot\.zoneLabel\);/,
    'then falls back to the visible map label button');
  assert.match(click, /else if \(!spot\.dynamic\) \{[\s\S]{0,220}travelClickPoint\(/,
    'the coordinate offset is kept only for the fixed Vivid Swamp route');
  assert.match(click, /else ok = false;/, 'a dynamic spot with no DOM tile fails instead of guessing a coordinate');
});

test('core returnToSpot arms the dynamic last seat and keeps its label after finishing', () => {
  const start = CORE.indexOf('  function travelSpot() {');
  const end = CORE.indexOf('  F.travelStep = function () {', start);
  assert.ok(start > 0 && end > start, 'dynamic return functions have stable sentinels');
  const logs = [];
  const sandbox = {
    F: {},
    Travel: Travel,
    now: function () { return 5000; },
    L: function (ev, data) { logs.push({ ev: ev, data: data }); },
    travelRelease: function () {},
    pageFrameSample: function () {},
    fishingVisible: function () { return true; },
  };
  vm.runInNewContext(CORE.slice(start, end) +
    '\nthis.api = { returnToSpot: F.returnToSpot, travelState: F.travelState, travelCancel: F.travelCancel, travelActive: F.travelActive };',
    sandbox);

  const rec = { scene: 'fishing', x: 200, y: 100, face: 'ArrowRight', seat: 'x1' };
  assert.equal(sandbox.api.returnToSpot('last-seat', rec), true);
  assert.equal(sandbox.F.travel.spot, 'last-seat');
  assert.equal(sandbox.F.travel.spotDef.scene, 'fishing');
  assert.equal(sandbox.F.travel.spotDef.targetX, 200);
  assert.equal(sandbox.F.travel.state.step, 'boot');
  assert.equal(sandbox.api.travelActive(), true);
  assert.equal(sandbox.api.travelState().label, 'last seat in Fishing Pier');
  assert.equal(sandbox.api.travelState().spot, 'last-seat');

  assert.equal(sandbox.api.travelCancel('finished'), true);
  assert.equal(sandbox.F.travel, null);
  assert.equal(sandbox.api.travelActive(), false);
  assert.equal(sandbox.api.travelState().label, 'last seat in Fishing Pier', 'the dynamic label survives the finish');

  assert.equal(sandbox.api.returnToSpot('last-seat', null), false, 'no saved last seat arms nothing');
  assert.ok(logs.some(function (l) { return l.ev === 'travel last seat missing'; }));
  assert.equal(sandbox.F.travel, null);

  assert.equal(sandbox.api.returnToSpot('vivid-swamp-marlins-rear'), true);
  assert.equal(sandbox.api.travelState().label, 'Vivid Swamp seat', 'the fixed route still works');
  assert.equal(sandbox.F.travel.spotDef.id, 'vivid-swamp-marlins-rear');
  sandbox.api.travelCancel('done');
  assert.equal(sandbox.api.returnToSpot('not-a-spot'), false);
  assert.ok(logs.some(function (l) { return l.ev === 'travel unknown spot'; }));
});

test('core returnToSpot armed while hidden records the gap so a late visible tick still clicks Play', () => {
  const start = CORE.indexOf('  function travelSpot() {');
  const end = CORE.indexOf('  F.travelStep = function () {', start);
  assert.ok(start > 0 && end > start, 'dynamic return functions have stable sentinels');
  const sandbox = {
    F: {},
    Travel: Travel,
    now: function () { return 5000; },
    L: function () {},
    travelRelease: function () {},
    pageFrameSample: function () {},
    fishingVisible: function () { return false; },
  };
  vm.runInNewContext(CORE.slice(start, end) +
    '\nthis.api = { returnToSpot: F.returnToSpot, travelState: F.travelState, travelActive: F.travelActive };',
    sandbox);

  assert.equal(sandbox.api.returnToSpot('vivid-swamp-marlins-rear'), true);
  assert.equal(sandbox.F.travel.state.step, 'boot', 'arming while hidden stays at boot');
  assert.equal(sandbox.F.travel.state.hiddenAt, 5000, 'the hidden start is recorded at arm time');

  const hidden = Travel.next(sandbox.F.travel.state, { visible: false, playVisible: true }, 5500);
  assert.equal(hidden.action.kind, 'wait', 'a hidden tick never clicks Play');
  assert.equal(hidden.state.hiddenAt, 5000, 'the hidden start is not replaced');

  const shown = Travel.next(hidden.state, { visible: true, playVisible: true }, 205000);
  assert.equal(shown.action.kind, 'clickPlay', 'the first visible tick after 200 s hidden still clicks Play');
  assert.equal(shown.state.step, 'play', 'the route proceeds instead of failing budget');
});

test('panel default is Last seat, stored fixed and Off values stay valid, and the menu lists all three', () => {
  assert.match(PANEL, /var RETURN_SPOT_DEFAULT = 'last-seat';/);
  assert.match(PANEL, /returnSpotPref = RETURN_SPOT_DEFAULT;/);
  assert.match(PANEL, /prefs\.returnSpot = p\.returnSpot === '' \? '' : \(resolveReturnSpot\(p\.returnSpot\) \? p\.returnSpot : RETURN_SPOT_DEFAULT\);/);
  assert.match(PANEL, /returnSpot: returnSpotPref \|\| undefined/);
  assert.match(PANEL, /lastSeat: lastSeatForReload\(\),/);
  assert.match(PANEL, /refreshLastSeat\(\)/);
  const options = [];
  Object.keys(Travel.SPOTS).forEach(function (id) {
    const def = Travel.SPOTS[id];
    options.push(def.menuLabel || def.label || def.zoneLabel || id);
  });
  options.push('Off — stay put');
  assert.deepEqual(options, ['Last seat (automatic)', "Vivid Swamp (Marlin's rear)", 'Off — stay put']);
  assert.ok(Travel.trySpot('last-seat'), 'a stored Last seat preference resolves');
  assert.ok(Travel.trySpot('vivid-swamp-marlins-rear'), 'a stored Vivid Swamp preference resolves');
  assert.equal(Travel.trySpot(''), null, 'Off has no spot');
  assert.equal(Travel.trySpot('unknown-zone'), null, 'an unknown stored id is refused');
});

test('panel last-seat record is per profile and writes only when scene, facing, or position changes', () => {
  const start = PANEL.indexOf('  const LAST_SEAT_ID = \'last-seat\';');
  const end = PANEL.indexOf('  /** The last-seat record carried with a reload heartbeat; only when Last seat is selected. */', start);
  assert.ok(start > 0 && end > start, 'last-seat helper block has stable sentinels');
  const store = new Map();
  let profile = 'alice';
  let writes = 0;
  let snap = null;
  const sandbox = {
    profileName: function () { return profile; },
    readJSON: function (key, fallback) { return store.has(key) ? JSON.parse(store.get(key)) : fallback; },
    writeJSON: function (key, value) { writes++; store.set(key, JSON.stringify(value)); },
    fish: function () { return { seatSnapshot: function () { return snap; } }; },
    Date: Date,
  };
  vm.runInNewContext(PANEL.slice(start, end) + '\nthis.refreshLastSeat = refreshLastSeat; this.readLastSeat = readLastSeat;', sandbox);

  snap = { scene: 'fishing', x: 120.4, y: 300.2, face: 'ArrowLeft', seat: 's1', at: 1 };
  assert.deepEqual(JSON.parse(JSON.stringify(sandbox.refreshLastSeat())), { scene: 'fishing', x: 120.4, y: 300.2, face: 'ArrowLeft', at: snap.at });
  assert.equal(writes, 1);
  assert.ok(store.has('autofish.lastseat.v1:alice'), 'saved under the current profile');

  snap = { scene: 'fishing', x: 120.8, y: 300.2, face: 'ArrowLeft', seat: 's1', at: 2 };
  sandbox.refreshLastSeat();
  assert.equal(writes, 1, 'a move below half a pixel does not rewrite storage');

  snap = { scene: 'fishing', x: 121.2, y: 300.2, face: 'ArrowLeft', seat: 's1', at: 3 };
  sandbox.refreshLastSeat();
  assert.equal(writes, 2, 'a move above half a pixel is saved');

  snap = { scene: 'fishing', x: 121.2, y: 300.2, face: 'ArrowUp', seat: 's1', at: 4 };
  sandbox.refreshLastSeat();
  assert.equal(writes, 3, 'a facing change is saved');
  snapshotEquals(JSON.parse(store.get('autofish.lastseat.v1:alice')), { scene: 'fishing', x: 121.2, y: 300.2, face: 'ArrowUp' });

  snap = { scene: 'winter-cottage', x: 50, y: 60, face: 'ArrowDown', seat: 's2', at: 5 };
  profile = 'bob';
  assert.deepEqual(JSON.parse(JSON.stringify(sandbox.refreshLastSeat())), { scene: 'winter-cottage', x: 50, y: 60, face: 'ArrowDown', at: 5 },
    'the other profile does not see Alice\'s seat');
  assert.equal(writes, 4, 'Bob has no record: his first snapshot writes a new key');
  assert.ok(store.has('autofish.lastseat.v1:bob'));
  assert.equal(JSON.parse(store.get('autofish.lastseat.v1:alice')).scene, 'fishing', 'Alice\'s record stays intact');

  snap = { scene: 'fishing', x: NaN, y: 2, face: 'ArrowUp', seat: 's3', at: 6 };
  const before = store.get('autofish.lastseat.v1:bob');
  sandbox.refreshLastSeat();
  assert.equal(store.get('autofish.lastseat.v1:bob'), before, 'an invalid snapshot leaves the stored seat alone');
});

function snapshotEquals(actual, expected) {
  Object.keys(expected).forEach(function (k) {
    assert.equal(actual[k], expected[k], k + ' matches');
  });
}
