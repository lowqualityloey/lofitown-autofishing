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
  assert.equal(fishing.walkSettleMs, 4000);
  assert.equal(fishing.seatTryPx, 20);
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

test('blocked walk inside the seat try radius waits for the room, then tries the seat; beyond it fails', () => {
  // Horizontal saved facing: y is the across-facing axis. The player stands 7 px short along
  // the saved-facing axis (allowed) and 3 px short across it; a wall on y blocks the walk. The
  // first no-move holds are retried while the room settles (walkSettleMs), then they count as a
  // wall; with both axes used up the seat is tried because the player is still inside the seat
  // try radius (seatTryPx): the CAST prompt check, not the walk, decides whether that spot is a seat.
  function blocked(pos) {
    const spot = Travel.lastSeatSpot(seat({ scene: 'fishing', x: 140, y: 300, face: 'ArrowLeft' }));
    const st = Travel.start(spot, 1000);
    const keys = [];
    let clock = 1000;
    let last = null;
    for (let i = 0; i < 80; i++) {
      last = Travel.next(st, {
        hud: true, scene: 'fishing', playerX: pos.x, playerY: pos.y, seated: false, prompt: false, fps: 60,
      }, clock);
      if (last.action.kind === 'hold') {
        keys.push(last.action.key);
        clock += last.action.ms + 130;
      } else break;
    }
    return { keys, last, st };
  }
  let near = blocked({ x: 133, y: 303 });
  assert.ok(near.keys.length > 3 && near.keys.every(function (k) { return k === 'ArrowUp'; }),
    'the blocked across-facing axis is retried while the room settles, then gives up on the axis');
  assert.equal(near.last.action.kind, 'sit', 'a blocked walk 3 px across, still close to the saved seat, tries the seat');
  assert.equal(near.st.step, 'sitWait');

  // 7 px across and the live 2026-12-29 case (8.4 px across, 13.5 px short) still sit; 21 px across fails.
  near = blocked({ x: 140, y: 307 });
  assert.equal(near.last.action.kind, 'sit', '7 px across, blocked, still tries the seat');
  const live = blocked({ x: 131.6, y: 313.5 });
  assert.equal(live.last.action.kind, 'sit', '8.4 px across and 13.5 px short, blocked, tries the seat');
  const far = blocked({ x: 133, y: 279 });
  assert.ok(far.keys.length > 3 && far.keys.every(function (k) { return k === 'ArrowDown'; }), 'the blocked across-facing axis is retried, then the walk stops');
  assert.equal(far.last.action.kind, 'fail', 'a blocked walk outside the seat try radius fails');
  assert.equal(far.last.action.reason, 'did not reach the last seat');

  // The cross axis is still walked first even when blocked; the facing axis then walks, and the
  // seat is tried once the facing axis is inside its tolerance.
  const spot = Travel.lastSeatSpot(seat({ scene: 'fishing', x: 140, y: 300, face: 'ArrowLeft' }));
  const st = Travel.start(spot, 1000);
  const keys = [];
  let clock = 1000;
  let x = 110;
  let last = null;
  for (let i = 0; i < 80; i++) {
    last = Travel.next(st, {
      hud: true, scene: 'fishing', playerX: x, playerY: 303, seated: false, prompt: false, fps: 60,
    }, clock);
    if (last.action.kind === 'hold') {
      keys.push(last.action.key);
      if (last.action.key === 'ArrowRight') x = 135;
      clock += last.action.ms + 130;
    } else break;
  }
  assert.equal(keys[keys.length - 1], 'ArrowRight', 'the blocked across-facing holds are followed by the facing axis walk');
  assert.ok(keys.slice(0, -1).length > 3 && keys.slice(0, -1).every(function (k) { return k === 'ArrowUp'; }),
    'blocked across-facing holds are retried during the settle window');
  assert.equal(last.action.kind, 'sit', 'the seat is tried once the facing axis is inside tolerance');
});

test('blocked saved-facing axis may stop short inside the seat tolerance', () => {
  // Vertical saved facing: y is the saved-facing axis. The cross axis (x) is reached, and the
  // blocked saved-facing axis is 7 px short: the saved-facing axis may stop short, so sit.
  const spot = Travel.lastSeatSpot(seat({ scene: 'fishing', x: 140, y: 300, face: 'ArrowUp' }));
  const st = Travel.start(spot, 1000);
  const near = Travel.next(st, {
    hud: true, scene: 'fishing', playerX: 140, playerY: 307, seated: false, prompt: false, fps: 60,
  }, 1000);
  assert.equal(near.action.kind, 'sit', '7 px short on the blocked saved-facing axis still sits');

  // A blocked saved-facing axis still inside the seat try radius sits after the settle window and
  // three no-move holds: the live 2026-12-29 case was 13.5 px short.
  function blockedY(y) {
    const s2 = Travel.start(Travel.lastSeatSpot(seat({ scene: 'fishing', x: 140, y: 300, face: 'ArrowUp' })), 1000);
    const keys = [];
    let clock = 1000;
    let last = null;
    for (let i = 0; i < 80; i++) {
      last = Travel.next(s2, {
        hud: true, scene: 'fishing', playerX: 140, playerY: y, seated: false, prompt: false, fps: 60,
      }, clock);
      if (last.action.kind === 'hold') {
        keys.push(last.action.key);
        clock += last.action.ms + 130;
      } else break;
    }
    return { keys, last };
  }
  const mid = blockedY(313.5);
  assert.ok(mid.keys.length > 3 && mid.keys.every(function (k) { return k === 'ArrowUp'; }), 'the blocked saved-facing axis is retried while the room settles');
  assert.equal(mid.last.action.kind, 'sit', '13.5 px short on the blocked saved-facing axis tries the seat');

  // The same blocked saved-facing axis fails once the shortfall is outside the seat try radius.
  const far = blockedY(321);
  assert.ok(far.keys.length > 3 && far.keys.every(function (k) { return k === 'ArrowUp'; }), 'blocked saved-facing holds after the settle window');
  assert.equal(far.last.action.kind, 'fail');
  assert.equal(far.last.action.reason, 'did not reach the last seat');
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

test('dynamic route sits here for a non-map scene in another zone; the same scene still walks', () => {
  const winter = { scene: 'winter-cottage', x: 100, y: 100, face: 'ArrowLeft' };
  const away = Travel.start(Travel.lastSeatSpot(winter), 1000);
  const first = Travel.next(away, { hud: true, scene: 'fishing', seated: false, prompt: false, fps: 60 }, 1000);
  assert.equal(first.action.kind, 'wait', 'the room gets walkSettleMs to settle before the first seat click');
  assert.equal(first.state.step, 'sitHere');
  assert.equal(first.state.here, true, 'the route is in sit-here mode');
  assert.equal(first.state.hereScene, 'fishing', 'the scene where the character stands is recorded');

  // Four seconds after the HUD, the portable seat is clicked where the character stands.
  let t = 1000;
  let last = first;
  let guard = 0;
  while (last.action.kind === 'wait' && guard++ < 40) {
    t += 400;
    last = Travel.next(away, { hud: true, scene: 'fishing', seated: false, prompt: false, fps: 60 }, t);
  }
  assert.equal(last.action.kind, 'sit');
  assert.equal(last.state.step, 'sitWait');
  assert.equal(t, 5000, 'the first seat click waits the 4000 ms settle window');

  // The character is in Fishing Pier, not the saved Winter Cottage: the scene guard must not fail it.
  const seatedRes = Travel.next(away, { hud: true, scene: 'fishing', seated: true, prompt: false, fps: 60 }, t + 2500);
  assert.equal(seatedRes.state.step, 'verify');
  assert.equal(seatedRes.action.kind, 'wait');
  const done = Travel.next(away, { hud: true, scene: 'fishing', seated: true, prompt: true, fps: 60 }, t + 3000);
  assert.equal(done.action.kind, 'done', 'the CAST prompt in the current scene finishes the fallback');
  assert.equal(done.state.step, 'done');

  const home = Travel.start(Travel.lastSeatSpot(winter), 1000);
  const res = Travel.next(home, { hud: true, scene: 'winter-cottage', playerX: 80, playerY: 70, seated: false, fps: 60 }, 1000);
  assert.equal(res.state.step, 'walkSeat');
  assert.equal(res.action.kind, 'hold');
  assert.equal(res.action.key, 'ArrowDown', 'horizontal facing approaches y first inside the same burrow scene');
});

test('sit-here fallback fails honestly when the seat is dry or not taken', () => {
  const winter = { scene: 'winter-cottage', x: 100, y: 100, face: 'ArrowDown' };
  const obs = (over) => Object.assign({ hud: true, scene: 'fishing', seated: false, prompt: false, fps: 60 }, over || {});

  // Seat clicked, character seated, but no CAST prompt: verify waits, nudges once, re-sits, then fails.
  const dry = Travel.start(Travel.lastSeatSpot(winter), 1000);
  let r = Travel.next(dry, obs(), 1000);
  let t = 1000;
  while (r.action.kind === 'wait') { t += 400; r = Travel.next(dry, obs(), t); }
  assert.equal(r.action.kind, 'sit');
  t += 2500;
  r = Travel.next(dry, obs({ seated: true }), t);
  assert.equal(r.state.step, 'verify');
  const kinds = [];
  let guard = 0;
  while (r.state.step !== 'failed' && guard++ < 80) {
    t += 400;
    r = Travel.next(dry, obs({ seated: true }), t);
    if (r.action.kind !== 'wait') kinds.push(r.action.kind + (r.action.key ? ':' + r.action.key : ''));
  }
  assert.equal(r.action.kind, 'fail');
  assert.equal(r.action.reason, 'no cast prompt', 'a dry seat keeps the named failure');
  assert.ok(kinds.includes('hold:ArrowDown'), 'the dry seat gets the existing stand-and-face nudge');
  assert.ok(kinds.filter((k) => k === 'sit').length >= 1, 'the dry seat is seated again once before failing');
  assert.equal(r.state.here, true, 'the failed record stays in sit-here mode');

  // Seat never taken: one nudge and one retry, then the existing seat failure.
  const noSeat = Travel.start(Travel.lastSeatSpot(winter), 1000);
  r = Travel.next(noSeat, obs(), 1000);
  t = 1000;
  const acts = [];
  guard = 0;
  while (r.state.step !== 'failed' && guard++ < 80) {
    t += 400;
    r = Travel.next(noSeat, obs(), t);
    if (r.action.kind !== 'wait' && r.action.kind !== 'fail') acts.push(r.action.kind);
  }
  assert.equal(r.action.kind, 'fail');
  assert.equal(r.action.reason, 'seat not taken');
  assert.deepEqual(acts, ['sit', 'hold', 'sit'], 'one seat click, one nudge, one retry');

  // Already seated with the CAST prompt: the fallback finishes without clicking the seat.
  const seated = Travel.start(Travel.lastSeatSpot(winter), 1000);
  const ready = Travel.next(seated, obs({ seated: true, prompt: true }), 1000);
  assert.equal(ready.action.kind, 'done');
  assert.equal(ready.state.here, true);
  assert.equal(ready.state.step, 'done');
  // Seated but no prompt yet: verify waits for the prompt instead of clicking the seat.
  const seatedNoPrompt = Travel.start(Travel.lastSeatSpot(winter), 1000);
  const waiting = Travel.next(seatedNoPrompt, obs({ seated: true }), 1000);
  assert.equal(waiting.action.kind, 'wait');
  assert.equal(waiting.state.step, 'verify');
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
  for (let i = 0; i < 16; i++) {
    last = Travel.next(st, { hud: true, scene: 'fishing', playerX: 100, playerY: 100, seated: false, fps: 60 }, clock);
    if (last.action.kind === 'hold') holds.push(last.action.key);
    if (last.action.kind === 'fail') break;
    clock += 1000;
  }
  // The 4 s settle window retries the no-move x holds; then three blocked x holds switch to y,
  // and three blocked y holds stop the route (the spot is far outside the seat try radius).
  assert.deepEqual(holds, ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight',
    'ArrowDown', 'ArrowDown', 'ArrowDown'],
  'no-move x holds wait for the room to settle, then blocked x holds switch to y, and blocked y holds stop the route');
  assert.equal(last.action.kind, 'fail');
  assert.equal(last.action.reason, 'did not reach the last seat');
});

test('a walk whose first holds move nothing waits for the room to settle, then reaches the seat', () => {
  // Live 2026-12-29: right after Continue Flow the room was still settling and the first holds
  // moved nothing. The walk must not count them as walls: once the room takes input the walk
  // reaches the saved seat and sits there.
  const spot = Travel.lastSeatSpot({ scene: 'winter-cottage', x: 382.6, y: 609.5, face: 'ArrowDown' });
  const st = Travel.start(spot, 1000);
  const pos = { x: 391, y: 596 };
  const readyAt = 2600;
  let clock = 1000;
  let seated = false;
  let prompt = false;
  const acts = [];
  for (let i = 0; i < 120; i++) {
    const res = Travel.next(st, {
      hud: true, scene: 'winter-cottage', playerX: pos.x, playerY: pos.y, seated: seated, prompt: prompt, fps: 60,
    }, clock);
    const a = res.action;
    if (!a || a.kind === 'fail' || a.kind === 'done') { acts.push(a ? a.kind : 'none'); break; }
    acts.push(a.kind);
    if (a.kind === 'hold') {
      const axis = (a.key === 'ArrowLeft' || a.key === 'ArrowRight') ? 'x' : 'y';
      const sign = (a.key === 'ArrowRight' || a.key === 'ArrowDown') ? 1 : -1;
      const moves = Math.max(0, clock + a.ms - Math.max(clock, readyAt));
      pos[axis] += sign * 0.09 * moves;
      clock += a.ms + 130;
    } else if (a.kind === 'sit') {
      seated = true; prompt = true; clock += 100;
    } else if (a.kind === 'wait') {
      clock += 500;
    } else break;
  }
  assert.equal(st.step, 'done', 'the walk reaches the seat once the room accepts input');
  assert.ok(acts.filter(function (k) { return k === 'hold'; }).length > 4, 'the early no-move holds were retried');
  assert.ok(acts.indexOf('sit') > 0, 'the route sat at the saved seat');
  assert.ok(Math.abs(pos.x - 382.6) <= 8 && Math.abs(pos.y - 609.5) <= 8, 'the seat was reached inside the tolerance');
});

test('at the 1 s panel cadence the blocked live-geometry walk still reaches the seat', () => {
  // The panel ticks about once a second; at that cadence the 4 s settle window absorbs the first
  // four no-move holds, then three blocked holds per axis, then the seat. The live 12:29 geometry
  // (8.4 px across, 13.5 px short, holds moving nothing) must finish inside the walk cap and budget.
  const spot = Travel.lastSeatSpot({ scene: 'winter-cottage', x: 382.6, y: 609.5, face: 'ArrowDown' });
  const st = Travel.start(spot, 1000);
  const keys = [];
  let clock = 1000;
  let last = null;
  for (let i = 0; i < 60; i++) {
    last = Travel.next(st, {
      hud: true, scene: 'winter-cottage', playerX: 391, playerY: 596, seated: false, prompt: false, fps: 60,
    }, clock);
    if (last.action.kind === 'hold') keys.push(last.action.key);
    else break;
    clock += 1000;
  }
  assert.deepEqual(keys, ['ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowDown', 'ArrowDown', 'ArrowDown'],
    'six across-facing holds (the settle window absorbs the early no-move holds), three blocked facing holds');
  assert.equal(last.action.kind, 'sit', 'the seat is tried after the blocked holds');
  assert.ok(st.walk.leftMs <= spot.walkCapMs, 'the settle retries stay inside the walk cap');
  assert.ok(clock - 1000 <= 15000, 'the route decides within 15 s at the 1 s cadence');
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
  let seatWaterNow = true, promptNow = false;
  const sandbox = {
    F: {},
    castGame: function () { return game; },
    Date: { now: function () { return 1234; } },
    isFinite: isFinite,
    seatWater: function () { return seatWaterNow; },
    facePrompt: function () { return promptNow; },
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

  sandbox.F.playerPos = function () { return { x: 1, y: 2, seat: 's', anim: 'sit_down' }; };
  seatWaterNow = false; promptNow = false;
  assert.equal(sandbox.snap(), null, 'a dry seat with no CAST prompt is not saved as the last fishing seat');
  promptNow = true;
  assert.equal(sandbox.snap().face, 'ArrowDown', 'a CAST prompt alone is enough to save the seat');
  promptNow = false; seatWaterNow = true;
  assert.equal(sandbox.snap().face, 'ArrowDown', 'water in the fishing ray alone is enough to save the seat');
  seatWaterNow = true; promptNow = false;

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

const PAUSE_HELPERS = (function () {
  const start = PANEL.indexOf('  /** The return walk a pause stopped: armed again on Resume unless the character is seated. */');
  const end = PANEL.indexOf('  /** The run this tab owns across reload or restore, or null. The tab id is the ownership proof. */', start);
  assert.ok(start > 0 && end > start, 'pause return helpers plus armReturnSpot have stable sentinels');
  return PANEL.slice(start, end);
})();

function pauseHarness() {
  const calls = { cancelled: [], armed: [], banners: [] };
  const seatRec = { scene: 'winter-cottage', x: 382.6, y: 609.5, face: 'ArrowDown', at: 1 };
  const core = {
    active: true,
    seated: false,
    spot: 'last-seat',
    travelActive: function () { return this.active; },
    travelState: function () { return this.active ? { spot: this.spot, phase: 'walkSeat' } : null; },
    travelCancel: function (reason) { calls.cancelled.push(reason); this.active = false; return true; },
    returnToSpot: function (spotId, s) { calls.armed.push({ spotId: spotId, seat: s || null }); this.active = true; return true; },
    seatState: function () { return this.seated ? true : null; },
    findBubble: function () { return false; },
    scene: null,
    sceneName: function () { return this.scene; },
  };
  const sandbox = {
    window: {
      AutoFishTravel: {
        sceneLabel: function (scene) { return scene === 'fishing' ? 'Fishing Pier' : 'Winter Cottage'; },
        sceneMapLabel: function (scene) { return scene === 'winter-cottage' ? null : 'Somewhere'; },
      },
    },
    LAST_SEAT_ID: 'last-seat',
    normalizeLastSeat: function (s) { return (s && typeof s.x === 'number') ? { scene: s.scene, x: s.x, y: s.y, face: s.face, at: s.at } : null; },
    readLastSeat: function () { return seatRec; },
    resolveReturnSpot: function (id) { return id === 'vivid-swamp-marlins-rear' ? { id: id, label: 'Vivid Swamp seat' } : null; },
    showTempBanner: function (msg) { calls.banners.push(msg); },
    fish: function () { return core; },
  };
  vm.runInNewContext(PAUSE_HELPERS + '\nthis.api = { travelMayStep: travelMayStep, holdPausedReturn: holdPausedReturn, rearmPausedReturn: rearmPausedReturn };', sandbox);
  return { sandbox: sandbox, core: core, calls: calls, api: sandbox.api };
}

test('a pause stops the return walk, and Resume arms the same spot again unless seated', () => {
  const h = pauseHarness();
  assert.equal(h.api.travelMayStep({ phase: 'running' }), true);
  assert.equal(h.api.travelMayStep({ phase: 'waiting' }), true);
  assert.equal(h.api.travelMayStep({ phase: 'paused', pauseReason: 'hidden' }), true, 'a hidden pause still waits for visibility');
  assert.equal(h.api.travelMayStep({ phase: 'paused', pauseReason: 'user' }), false, 'a user pause never steps the walk');
  assert.equal(h.api.travelMayStep({ phase: 'paused', pauseReason: 'focus' }), false, 'a focus hold never steps the walk');
  assert.equal(h.api.travelMayStep({ phase: 'idle' }), false);
  assert.equal(h.api.travelMayStep({ phase: 'cooldown' }), false);
  assert.equal(h.api.travelMayStep(null), false);

  assert.equal(h.api.holdPausedReturn(), true, 'an active walk is held');
  assert.deepEqual(h.calls.cancelled, ['paused'], 'the walk is cancelled with the paused reason, which releases the held key');
  assert.equal(h.core.active, false);

  let ret = h.api.rearmPausedReturn();
  assert.equal(ret.armed, true, 'Resume arms the same spot again');
  assert.equal(h.calls.armed.length, 1);
  assert.equal(h.calls.armed[0].spotId, 'last-seat');
  assert.equal(h.calls.armed[0].seat.x, 382.6, 'the stored last seat is used');
  assert.equal(h.calls.banners.pop(), 'resumed — returning to the last seat in Winter Cottage');
  assert.equal(h.api.rearmPausedReturn(), null, 'the held walk is consumed once');

  // While seated the Resume does not walk.
  h.core.active = true; h.core.seated = true;
  assert.equal(h.api.holdPausedReturn(), true);
  ret = h.api.rearmPausedReturn();
  assert.equal(ret.seated, true);
  assert.equal(ret.armed, false, 'a seated character is not walked again');
  assert.equal(h.calls.armed.length, 1);
  assert.equal(h.calls.banners.length, 0, 'no returning banner when nothing walks');

  // No active walk: pause stores nothing and Resume does nothing.
  h.core.active = false; h.core.seated = false;
  assert.equal(h.api.holdPausedReturn(), false);
  assert.equal(h.api.rearmPausedReturn(), null);

  // The fixed Vivid Swamp spot is re-armed by id without a seat record.
  h.core.active = true; h.core.spot = 'vivid-swamp-marlins-rear';
  assert.equal(h.api.holdPausedReturn(), true);
  ret = h.api.rearmPausedReturn();
  assert.equal(h.calls.armed[1].spotId, 'vivid-swamp-marlins-rear');
  assert.equal(h.calls.armed[1].seat, null);
  assert.equal(h.calls.banners.pop(), 'resumed — returning to the Vivid Swamp seat');
});

test('Resume at another unreachable zone banners the sit-here fallback', () => {
  const h = pauseHarness();
  h.core.scene = 'fishing';
  assert.equal(h.api.holdPausedReturn(), true);
  const ret = h.api.rearmPausedReturn();
  assert.equal(ret.armed, true, 'the saved seat is still armed');
  assert.equal(ret.here.scene, 'fishing');
  assert.equal(ret.here.away, 'Winter Cottage');
  assert.equal(ret.here.place, 'Fishing Pier');
  assert.equal(h.calls.banners.pop(), 'resumed — last seat is in Winter Cottage — cannot be reached from here; trying the seat here in Fishing Pier');

  // In the saved scene the usual returning banner stays.
  h.core.active = true; h.core.scene = 'winter-cottage';
  assert.equal(h.api.holdPausedReturn(), true);
  h.api.rearmPausedReturn();
  assert.equal(h.calls.banners.pop(), 'resumed — returning to the last seat in Winter Cottage');

  // A page that cannot read its scene keeps the generic banner; the route decides later.
  h.core.active = true; h.core.scene = null;
  assert.equal(h.api.holdPausedReturn(), true);
  h.api.rearmPausedReturn();
  assert.equal(h.calls.banners.pop(), 'resumed — returning to the last seat in Winter Cottage');
});

test('travelSeatAt picks the seat that matches the saved facing and skips occupied seats', () => {
  // Live 2026-12-29 Fishing Pier: the saved seat (536.5, 733) facing down is the stool seat
  // { position: { x: 7, y: 4 }, direction: 'down', xPlayerOffset: 0.45, yPlayerOffset: 5 } on the
  // stool whose parent sits at (528.998, 724.004): the character sat at 536.45, 733.0. The route
  // can only stand the character in front of the stool (537.76, 721.59); the portable chair button
  // sits it there, where the fishing ray hits the stool and no CAST prompt comes. The seat object
  // is sat on with the game's interact key instead.
  const start = CORE.indexOf("  /** The registered seat whose seat point matches the saved seat target, or null.");
  const end = CORE.indexOf('  /** One planning tick.', start);
  assert.ok(start > 0 && end > start, 'travelSeatAt and travelInteract have stable boundaries');
  const pressed = [];
  class FakeKey { constructor(type, init) { this.type = type; Object.assign(this, init); } }
  const game = { localPlayer: { currentSeatId: null }, seats: null };
  let curScene = 'fishing';
  const sandbox = {
    F: { sceneName: function () { return curScene; } },
    castGame: function () { return game; },
    KeyboardEvent: FakeKey,
    window: { dispatchEvent: function (ev) { pressed.push({ type: ev.type, key: ev.key, code: ev.code }); } },
    isFinite: isFinite,
  };
  vm.runInNewContext(CORE.slice(start, end) + '\nthis.seatAt = travelSeatAt; this.interact = travelInteract;', sandbox);
  const at = function (dir, ox, oy) {
    return {
      seat: { position: { x: 7, y: 4 }, direction: dir, xPlayerOffset: 0.45, yPlayerOffset: 5 },
      object: { getWorldPointInMasterContainer: function (p) { return { x: ox + p.x, y: oy + p.y }; } },
      occupied: false,
    };
  };
  // Two seats at the same stool point: an up seat listed first, the saved down seat second.
  const up = at('up', 529, 724);
  const down = at('down', 529, 724);
  const winter = at('down', 355, 600);   // seated 362.45, 609.0
  game.seats = { x500y700: up, x536y728: down, x362y603: winter };
  const stoolDown = Travel.lastSeatSpot({ scene: 'fishing', x: 536.5, y: 733, face: 'ArrowDown', at: 1 });
  const stoolUp = Travel.lastSeatSpot({ scene: 'fishing', x: 536.5, y: 733, face: 'ArrowUp', at: 1 });
  const stoolLeft = Travel.lastSeatSpot({ scene: 'fishing', x: 536.5, y: 733, face: 'ArrowLeft', at: 1 });
  const chair = Travel.lastSeatSpot({ scene: 'winter-cottage', x: 362.6, y: 609.6, face: 'ArrowDown', at: 1 });
  assert.equal(sandbox.seatAt(stoolDown), down, 'the saved facing picks its own seat even when another seat is listed first');
  assert.equal(sandbox.seatAt(stoolUp), up, 'another saved facing picks the matching seat');
  assert.equal(sandbox.seatAt(stoolLeft), up, 'with no facing match the first seat at the position is the fallback');
  curScene = 'winter-cottage';
  assert.equal(sandbox.seatAt(chair), winter, 'a registered seat at a saved position in another zone matches while the page is in that zone');
  curScene = 'fishing';
  assert.equal(sandbox.seatAt(Travel.lastSeatSpot({ scene: 'fishing', x: 500.8, y: 685.9, face: 'ArrowLeft', at: 1 })), null,
    'a position with no registered seat keeps the portable chair button');
  curScene = 'vivid-swamp';
  assert.equal(sandbox.seatAt(stoolDown), null, 'a seat in another scene does not match the saved seat (sit-here keeps the portable chair)');
  curScene = null;
  assert.equal(sandbox.seatAt(stoolDown), down, 'an unreadable scene keeps the position match');
  curScene = 'fishing';

  // Occupied seats are skipped; the local player's own occupied seat still matches.
  down.occupied = true;
  assert.equal(sandbox.seatAt(stoolDown), up, 'an occupied seat is skipped for another seat at the saved position');
  up.occupied = true;
  assert.equal(sandbox.seatAt(stoolDown), null, 'when every seat at the target is occupied no seat object is used');
  game.localPlayer.currentSeatId = 'x536y728';
  assert.equal(sandbox.seatAt(stoolDown), down, 'the seat the local player sits on still matches by seat id');
  // A registry key that differs from currentSeatId still matches while the player sits on the anchor
  // facing the seat's direction.
  const renamed = { x536y728: { seat: down.seat, object: down.object, occupied: true } };
  game.seats = { stool: renamed.x536y728 };
  game.localPlayer.currentSeatId = 'other-id';
  game.localPlayer.currentPos = { x: 536.45, y: 733.0 };
  game.localPlayer.animationState = 'sit_down';
  assert.equal(sandbox.seatAt(stoolDown), renamed.x536y728, 'the seat the local player sits on still matches by its anchor');
  game.localPlayer.animationState = 'sit_left';
  assert.equal(sandbox.seatAt(stoolDown), null, 'a seated player facing another way is not the seat own sitter');
  game.localPlayer.animationState = 'sit_down';
  game.localPlayer.currentPos = { x: 500, y: 500 };
  assert.equal(sandbox.seatAt(stoolDown), null, 'an occupied seat is skipped when the player is not on its anchor');
  game.localPlayer.currentSeatId = null;
  game.localPlayer.currentPos = null;
  game.localPlayer.animationState = null;
  game.seats = { x500y700: up, x536y728: down, x362y603: winter };
  down.occupied = false; up.occupied = false;

  assert.equal(sandbox.seatAt(null), null, 'no spot means no seat object');
  assert.equal(sandbox.seatAt({}), null, 'a spot without a target means no seat object');
  game.seats = { x536y728: { seat: { position: { x: 7, y: 4 }, direction: 'down' }, object: { getWorldPointInMasterContainer: function () { return { x: NaN, y: 733 }; } }, occupied: false } };
  assert.equal(sandbox.seatAt(stoolDown), null, 'an unreadable seat world point is skipped');
  game.seats = null;
  assert.equal(sandbox.seatAt(stoolDown), null, 'an unreadable seat registry keeps the portable chair button');

  assert.equal(sandbox.interact(), true);
  assert.deepEqual(JSON.parse(JSON.stringify(pressed)), [
    { type: 'keydown', key: 'e', code: 'KeyE' },
    { type: 'keyup', key: 'e', code: 'KeyE' },
  ], 'the interact key is pressed once, keydown then keyup');
});

/** VM harness with the real travel adapter slice: travelObserve, the planner host, travelSeatAt,
 * travelInteract and F.travelStep, driven by the real Travel planner and a fake clock. */
function adapterHarness(o) {
  const start = CORE.indexOf('  /** Fresh observations for the planner.');
  const end = CORE.indexOf('  F.faceSeat = function (t) {', start);
  assert.ok(start > 0 && end > start, 'the travel adapter slice has stable boundaries');
  const clock = { t: 1000 };
  const state = { seated: false, prompt: false, x: o.x, y: o.y };
  const keys = [];
  const holds = [];
  const clicks = [];
  const logs = [];
  const game = { localPlayer: { currentSeatId: null }, seats: o.seats || {} };
  const portable = { label: 'Sit in a portable seat' };
  let pressed = 0;
  class FakeKey { constructor(type, init) { this.type = type; Object.assign(this, init); } }
  const sandbox = {
    Travel: Travel,
    castGame: function () { return game; },
    now: function () { return clock.t; },
    L: function (ev, data) { logs.push({ ev: ev, data: data }); },
    isFinite: isFinite,
    KeyboardEvent: FakeKey,
    window: {
      dispatchEvent: function (ev) {
        keys.push({ type: ev.type, key: ev.key, code: ev.code });
        if (ev.type === 'keyup' && ev.key === 'e') {
          pressed++;
          if (o.onInteract) o.onInteract(pressed, state, game);
        }
      },
    },
    travelButton: function (name) {
      if (name === 'World Map') return {};
      if (name === 'Sit in a portable seat') return portable;
      return null;
    },
    travelTile: function () { return null; },
    travelLabel: function () { return null; },
    travelCameraLeft: function () { return null; },
    travelFps: function () { return 60; },
    fishingVisible: function () { return true; },
    travelRelease: function () {},
    travelHold: function (key, ms) { holds.push({ key: key, ms: ms }); },
    travelClickPoint: function () { return true; },
    pageFrameSample: function () {},
    pageFrameStop: function () {},
  };
  sandbox.F = {
    travel: null,
    lastTravel: null,
    clickElement: function (el) {
      clicks.push(el);
      if (o.onClick) o.onClick(el, clicks.length, state, game);
      return true;
    },
    seatState: function () { return state.seated; },
    findBubble: function () { return state.prompt; },
    playerPos: function () {
      return { x: state.x, y: state.y, seat: state.seated ? game.localPlayer.currentSeatId : null, anim: state.seated ? 'sit_down' : 'idle_down', cameraLeft: null };
    },
    sceneName: function () { return 'fishing'; },
  };
  vm.createContext(sandbox);
  vm.runInNewContext(CORE.slice(start, end), sandbox);
  const spot = o.spot;
  sandbox.F.travel = {
    spot: spot.id, spotDef: spot, spotLabel: spot.label,
    state: Travel.start(spot, clock.t), startedAt: clock.t, holdUntil: 0, actions: 0, lastAction: null,
  };
  return {
    F: sandbox.F, spot: spot, clock: clock, state: state, game: game,
    keys: keys, holds: holds, clicks: clicks, logs: logs, portable: portable,
    pressed: function () { return pressed; },
    run: function (until) {
      let out = null;
      for (let t = 1000; t <= (until || 30000); t += 1000) {
        clock.t = t;
        out = sandbox.F.travelStep();
        if (!sandbox.F.travel) break;
      }
      return out;
    },
  };
}

test('the sit branch and retry path run end to end for a seat object: no face-key hold, interact retried', () => {
  // The live 2026-12-29 stool seat (536.5, 733, ArrowDown -> seat 536.45, 733.0) is sat on with the
  // interact key. The first interact press is missed; sitWait retries interact without the
  // face-key hold (on open ground the hold would walk the character off the seat), verify nudge
  // retries it without the hold, and the CAST prompt finishes the route. The up seat at the same
  // stool point is listed first, so the down seat is picked by the saved facing.
  const stoolObj = { getWorldPointInMasterContainer: function (p) { return { x: 528.998 + p.x, y: 724.004 + p.y }; } };
  const stoolSeat = { position: { x: 7, y: 4 }, direction: 'down', xPlayerOffset: 0.45, yPlayerOffset: 5 };
  const h = adapterHarness({
    spot: Travel.lastSeatSpot({ scene: 'fishing', x: 536.5, y: 733, face: 'ArrowDown', at: 1 }),
    x: 536.45, y: 733.0,
    seats: {
      x500y700: { seat: { position: { x: 7, y: 4 }, direction: 'up', xPlayerOffset: 0.45, yPlayerOffset: 5 }, object: stoolObj, occupied: false },
      x536y728: { seat: stoolSeat, object: stoolObj, occupied: false },
    },
    onInteract: function (n, state, game) {
      if (n === 2) {
        state.seated = true;
        game.localPlayer.currentSeatId = 'x536y728';
        game.seats.x536y728.occupied = true;   // the game marks the seat occupied by its sitter
      }
      if (n === 3) state.prompt = true;
    },
  });
  const out = h.run();
  assert.equal(out.phase, 'done', 'the route finishes at the CAST prompt');
  assert.equal(out.lastAction, 'done');
  assert.equal(h.pressed(), 3, 'three interact presses: first sit, sitWait retry, verify nudge retry');
  assert.deepEqual(h.keys.map(function (k) { return k.key + ':' + k.type; }), [
    'e:keydown', 'e:keyup', 'e:keydown', 'e:keyup', 'e:keydown', 'e:keyup',
  ], 'only the interact key is pressed: no arrow hold is sent');
  assert.deepEqual(h.holds, [], 'the planner asks for no face-key hold for a seat object');
  assert.equal(h.clicks.length, 0, 'the portable chair button is never clicked for a seat object');
  const sitLogs = h.logs.filter(function (l) { return l.ev === 'travel sit seat'; });
  assert.equal(sitLogs.length, 3, 'each sit action logs the seat it sat on');
  for (const l of sitLogs) {
    assert.deepEqual(JSON.parse(JSON.stringify(l.data)), { x: 536.5, y: 733, dir: 'down' }, 'the interact sits the seat that matches the saved facing');
  }
  assert.deepEqual(h.F.lastTravel.state.attempts, { map: 0, seat: 2, nudge: 1 }, 'the sitWait retry and verify nudge both ran');
  assert.ok(!h.logs.some(function (l) { return l.ev === 'travel action missed'; }), 'every interact press is dispatched');
});

test('the portable chair path keeps its face-key nudge holds when no seat object matches', () => {
  // The saved seat has no registered seat object: the adapter clicks the portable chair button.
  // A missed click still gets the face-key nudge hold (stand and face the water), then the retry
  // click; the verify nudge hold and re-sit are unchanged.
  const stoolObj = { getWorldPointInMasterContainer: function (p) { return { x: 528.998 + p.x, y: 724.004 + p.y }; } };
  const h = adapterHarness({
    spot: Travel.lastSeatSpot({ scene: 'fishing', x: 500.8, y: 685.9, face: 'ArrowLeft', at: 1 }),
    x: 500.8, y: 685.9,
    seats: { x536y728: { seat: { position: { x: 7, y: 4 }, direction: 'down', xPlayerOffset: 0.45, yPlayerOffset: 5 }, object: stoolObj, occupied: false } },
    onClick: function (el, n, state) {
      if (n === 2) state.seated = true;
      if (n === 3) state.prompt = true;
    },
  });
  const out = h.run();
  assert.equal(out.phase, 'done');
  assert.equal(h.clicks.length, 3, 'the portable chair button is clicked for the sit, the retry and the verify nudge');
  assert.ok(h.clicks.every(function (c) { return c === h.portable; }), 'the button is the portable chair seat button');
  assert.deepEqual(h.holds, [
    { key: 'ArrowLeft', ms: 600 },
    { key: 'ArrowLeft', ms: 600 },
  ], 'the face-key nudge holds still run before the retry and the verify re-sit');
  assert.equal(h.pressed(), 0, 'no interact key is pressed without a seat object');
  assert.equal(h.logs.filter(function (l) { return l.ev === 'travel sit seat'; }).length, 0);
  assert.deepEqual(h.F.lastTravel.state.attempts, { map: 0, seat: 2, nudge: 1 });
});

test('the sitWait retry and verify nudge skip the face-key hold only for a seat object', () => {
  function runSeat(seatObject, refused) {
    const spot = Travel.lastSeatSpot(seat({ scene: 'fishing', x: 140, y: 300, face: 'ArrowLeft' }));
    const st = Travel.start(spot, 1000);
    let clock = 1000;
    let seated = false, prompt = false, sits = 0;
    const holds = [];
    let last = null;
    for (let i = 0; i < 400; i++) {
      const obs = { hud: true, scene: 'fishing', playerX: 140, playerY: 300, seated: seated, prompt: prompt, fps: 60, seatObject: seatObject };
      const res = Travel.next(st, obs, clock);
      last = res;
      const a = res.action;
      if (!a || a.kind === 'done' || a.kind === 'fail') break;
      if (a.kind === 'hold') {
        holds.push({ key: a.key, ms: a.ms });
        clock += a.ms + 150;
      } else if (a.kind === 'sit') {
        sits++;
        if (!refused) {
          if (sits === 2) seated = true;
          if (sits === 3) prompt = true;
        }
        clock += 100;
      } else {
        clock += 400;
      }
    }
    return { st: st, last: last, holds: holds, sits: sits };
  }

  const obj = runSeat(true, false);
  assert.equal(obj.last.action.kind, 'done', 'the seat-object run reaches the CAST prompt');
  assert.equal(obj.sits, 3, 'first sit, sitWait retry and verify-nudge re-sit');
  assert.deepEqual(obj.holds, [], 'no face-key hold is issued for a seat object');
  assert.equal(obj.st.attempts.seat, 2);
  assert.equal(obj.st.attempts.nudge, 1);

  const chair = runSeat(false, false);
  assert.equal(chair.last.action.kind, 'done');
  assert.equal(chair.sits, 3);
  assert.deepEqual(chair.holds, [
    { key: 'ArrowLeft', ms: 600 },
    { key: 'ArrowLeft', ms: 600 },
  ], 'the portable chair path keeps its face-key nudge holds');

  const refused = runSeat(true, true);
  assert.equal(refused.last.action.kind, 'fail', 'a seat object whose interact never takes fails honestly');
  assert.equal(refused.last.action.reason, 'seat not taken');
  assert.equal(refused.sits, 2, 'one retry interact, then the failure');
  assert.deepEqual(refused.holds, [], 'the retry does not hold the face key before failing');
});
