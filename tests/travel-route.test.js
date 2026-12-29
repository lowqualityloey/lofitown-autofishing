'use strict';
/*
 * travel-route.test.js — walking around obstacles on the way back to the last seat.
 *
 * The straight x/y walk can be stopped by walls, counters or water edges (live 2026-12-29 at the
 * Fishing Pier: the character stood at 360,549 and the seat at 576.5,733; both axes were blocked
 * and the return failed with `did not reach the last seat`). These tests cover the pure grid route
 * planner (`Travel.planRoute`), the planner's detour step (`walkRoute`) driven against a small
 * world with walls, and the host adapter (`F.walkRouteReady` / `F.walkRoute` / `travelObserve`)
 * that answers the route request with the game's own collision resolve.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Travel = require('../src/travel.js');

const CORE = fs.readFileSync(path.join(__dirname, '..', 'autofish.js'), 'utf8');

/** The player body the game uses on foot: x-9..x+8, y-12..y. */
const BODY = { offset: { x: -9, y: -12 }, width: 17, height: 12 };

/** A small world with rectangular walls. Moves advance in 1 px steps like the game's swept
 * collision, so a hold stops at a wall instead of passing through it. */
function makeWorld(walls, bounds) {
  const b = bounds || { x0: 0, y0: 0, x1: 1200, y1: 1000 };
  function free(x, y) {
    const l = x - 9, r = x + 8, t = y - 12, d = y;
    if (l < b.x0 || r > b.x1 || t < b.y0 || d > b.y1) return false;
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      if (l < w.x + w.w && r > w.x && t < w.y + w.h && d > w.y) return false;
    }
    return true;
  }
  function axisMove(x, y, delta, axis) {
    const sign = delta > 0 ? 1 : -1;
    let left = Math.abs(delta);
    let moved = 0;
    while (left > 0) {
      const step = Math.min(1, left);
      const nx = axis === 'x' ? x + sign * step : x;
      const ny = axis === 'y' ? y + sign * step : y;
      if (!free(nx, ny)) break;
      x = nx;
      y = ny;
      moved += step;
      left -= step;
    }
    return { x: x, y: y, moved: moved * sign };
  }
  return {
    free: free,
    /** The game's collision resolve shape: the {x, y} movement allowed from (x, y). */
    resolve: function (x, y, dx, dy) {
      const ax = dx ? axisMove(x, y, dx, 'x') : { x: x, y: y, moved: 0 };
      const ay = dy ? axisMove(ax.x, ax.y, dy, 'y') : { x: ax.x, y: ax.y, moved: 0 };
      return { x: ax.moved, y: ay.moved };
    },
  };
}

/** Assert every straight segment of the route can be walked with the collision resolve. The last
 * segment may fall up to a quarter short (the planner's open-step rule): a cell that touches a
 * collider is reachable from its neighbour by 75% of the step and the body stops at the edge. */
function assertRouteWalkable(world, from, route) {
  let cur = { x: from.x, y: from.y };
  for (let i = 0; i < route.points.length; i++) {
    const p = route.points[i];
    const dx = p.x - cur.x, dy = p.y - cur.y;
    const r = world.resolve(cur.x, cur.y, dx, dy);
    const last = i === route.points.length - 1;
    const full = Math.abs(r.x - dx) < 0.01 && Math.abs(r.y - dy) < 0.01;
    if (last && !full) {
      assert.ok((dx === 0 || Math.abs(r.x - dx) <= 0.25 * Math.abs(dx)) && (dy === 0 || Math.abs(r.y - dy) <= 0.25 * Math.abs(dy)),
        'the last segment to (' + p.x + ',' + p.y + ') is open by the 75% rule');
    } else {
      assert.ok(full, 'segment ' + i + ' to (' + p.x + ',' + p.y + ') is walkable from (' + cur.x.toFixed(1) + ',' + cur.y.toFixed(1) + ')');
    }
    cur = { x: cur.x + r.x, y: cur.y + r.y };
  }
}

/** Assert every straight segment of the route can be walked with the collision resolve. */
function assertWalkable(world, from, route) {
  let cur = { x: from.x, y: from.y };
  for (let i = 0; i < route.points.length; i++) {
    const p = route.points[i];
    const r = world.resolve(cur.x, cur.y, p.x - cur.x, p.y - cur.y);
    assert.ok(Math.abs(r.x - (p.x - cur.x)) < 0.01 && Math.abs(r.y - (p.y - cur.y)) < 0.01,
      'segment ' + i + ' to (' + p.x + ',' + p.y + ') is walkable from (' + cur.x.toFixed(1) + ',' + cur.y.toFixed(1) + ')');
    cur = { x: p.x, y: p.y };
  }
}

test('planRoute: open ground gives a straight route ending on the target', () => {
  const world = makeWorld([]);
  const route = Travel.planRoute({ x: 100, y: 100 }, { x: 300, y: 100 }, world.resolve);
  assert.ok(route, 'a route exists');
  assert.ok(route.points.length === 2 || route.points.length === 3, 'collinear cells are merged to the start cell, the last cell and the target');
  assert.deepEqual(route.points[route.points.length - 1], { x: 300, y: 100 });
  assert.ok(route.cells > 20, 'the grid path is reported');
  assertWalkable(world, { x: 100, y: 100 }, route);
});

test('planRoute: a wall between the ends is walked around, and the detour is walkable', () => {
  const world = makeWorld([{ x: 140, y: 250, w: 16, h: 100 }]);
  const from = { x: 100, y: 300 };
  const to = { x: 200, y: 300 };
  assert.equal(world.resolve(132, 300, 10, 0).x, 0, 'the straight line is blocked at the wall');
  const route = Travel.planRoute(from, to, world.resolve);
  assert.ok(route, 'a detour exists');
  assert.ok(route.points.length >= 3, 'the route turns around the wall');
  assert.deepEqual(route.points[route.points.length - 1], to, 'the route ends on the seat');
  const ys = route.points.map(function (p) { return p.y; });
  assert.ok(ys.some(function (y) { return y <= 250 || y >= 362; }), 'the route passes above or below the wall');
  assertWalkable(world, from, route);
});

test('planRoute: no path inside the search area returns null, and bad input is refused', () => {
  const walled = makeWorld([{ x: 140, y: 0, w: 16, h: 1000 }]);
  assert.equal(Travel.planRoute({ x: 100, y: 300 }, { x: 200, y: 300 }, walled.resolve), null);
  const open = makeWorld([]);
  assert.equal(Travel.planRoute(null, { x: 1, y: 1 }, open.resolve), null);
  assert.equal(Travel.planRoute({ x: 0, y: 0 }, { x: NaN, y: 1 }, open.resolve), null);
  assert.equal(Travel.planRoute({ x: 0, y: 0 }, { x: 1, y: 1 }, null), null);
  assert.equal(Travel.planRoute({ x: 0, y: 0 }, { x: 1, y: 1 }, function () { throw new Error('boom'); }), null,
    'a throwing collision read is a blocked step, not a crash');
  const tiny = Travel.planRoute({ x: 0, y: 0 }, { x: 500, y: 500 }, open.resolve, { maxCells: 4 });
  assert.equal(tiny, null, 'an area larger than maxCells is refused instead of searched');
});

test('planRoute: a seat on a blocking stool ends at the nearest reachable cell within goalReach', () => {
  // Live 2026-12-29 Fishing Pier: the saved seat (576.5, 733) is the centre of a 13.3 x 13.7
  // sitting stool collider; the nearest cell centre the body can stand on is about 15.6 px away.
  const stool = { x: 569.3, y: 722.37, w: 13.33, h: 13.67 };
  const world = makeWorld([stool]);
  const from = { x: 520, y: 700 };
  const to = { x: 576.5, y: 733 };
  assert.equal(world.free(to.x, to.y), false, 'the seat itself is inside the stool collider');
  assert.equal(Travel.planRoute(from, to, world.resolve), null, 'the default 8 px reach cannot end there');
  assert.equal(Travel.planRoute(from, to, world.resolve, { goalReach: 6 }), null, 'a reach shorter than the gap finds nothing');
  const route = Travel.planRoute(from, to, world.resolve, { goalReach: 20 });
  assert.ok(route, 'a 20 px reach finds the standing spot next to the stool');
  assert.ok(route.points.length >= 3, 'the route turns toward the stool');
  const end = route.points[route.points.length - 1];
  const d = Math.hypot(end.x - to.x, end.y - to.y);
  assert.ok(d > 8 && d <= 20, 'the route ends at the nearest cell inside the reach (got ' + d.toFixed(1) + ' px)');
  assert.notDeepEqual(end, to, 'the route does not end on the seat itself');
  assert.ok(Math.abs(end.x - to.x) < Math.abs(from.x - to.x), 'the nearest cell is on the side the walk came from');
  assertRouteWalkable(world, from, route);
});

test('planRoute: bounds searches the whole area when walls force the way outside the straight box', () => {
  // Live 2026-12-29 Fishing Pier: from 441,382 the way to the pier ran 140 px left of the tight
  // box and the box search found no route at all.
  const world = makeWorld([{ x: 600, y: 400, w: 16, h: 200 }]);
  const from = { x: 520, y: 500 };
  const to = { x: 700, y: 500 };
  assert.ok(world.free(to.x, to.y), 'the seat is on open ground');
  assert.equal(Travel.planRoute(from, to, world.resolve), null, 'the tight box holds no path around the wall');
  const bounds = { x: 0, y: 0, width: 1200, height: 1000 };
  const route = Travel.planRoute(from, to, world.resolve, { bounds: bounds });
  assert.ok(route, 'the whole map bounds find the way around the wall');
  assert.deepEqual(route.points[route.points.length - 1], to, 'the route ends on the seat');
  const ys = route.points.map(function (p) { return p.y; });
  assert.ok(ys.some(function (y) { return y <= 400 || y >= 612; }), 'the route passes above or below the wall');
  assertWalkable(world, from, route);
  assert.equal(Travel.planRoute(from, to, world.resolve, { bounds: { x: 0, y: 0, width: 0, height: 0 } }), null, 'an empty bounds box is ignored');
});

/** Drive the planner against a world with walls, answering route requests like the adapter. */
function driveWorld(spot, world, start, opts) {
  const o = opts || {};
  const st = Travel.start(spot, 1000);
  let clock = 1000;
  let pos = { x: start.x, y: start.y };
  let seated = false;
  let prompt = false;
  const holds = [];
  const seen = new Set();
  const routes = [];
  let failed = null;
  for (let i = 0; i < 400; i++) {
    seen.add(st.step);
    const obs = {
      hud: true, scene: spot.scene, playerX: pos.x, playerY: pos.y, seated: seated, prompt: prompt, fps: 60,
      canRoute: o.canRoute !== false,
    };
    if (st.walk.askRoute) {
      obs.route = o.noRoute ? null : Travel.planRoute({ x: pos.x, y: pos.y }, { x: spot.targetX, y: spot.targetY }, world.resolve);
      routes.push(obs.route);
    }
    const res = Travel.next(st, obs, clock);
    seen.add(res.state.step);
    const a = res.action;
    if (!a || a.kind === 'fail' || a.kind === 'done') {
      if (a && a.kind === 'fail') failed = a.reason;
      break;
    }
    if (a.kind === 'hold') {
      holds.push(a);
      if (!o.frozen) {
        const axis = (a.key === 'ArrowLeft' || a.key === 'ArrowRight') ? 'x' : 'y';
        const sign = (a.key === 'ArrowRight' || a.key === 'ArrowDown') ? 1 : -1;
        const d = sign * 0.09 * a.ms;
        const r = world.resolve(pos.x, pos.y, axis === 'x' ? d : 0, axis === 'y' ? d : 0);
        pos = { x: pos.x + r.x, y: pos.y + r.y };
      }
      clock += 1000;   // the panel's 1 s tick
    } else if (a.kind === 'sit') {
      if (world.free(pos.x, pos.y) && Math.abs(pos.x - spot.targetX) <= 8 && Math.abs(pos.y - spot.targetY) <= 8) {
        seated = true;
        prompt = true;
      }
      clock += 100;
    } else if (a.kind === 'wait') {
      clock += 500;
    }
  }
  return { st: st, pos: pos, holds: holds, seen: seen, routes: routes, failed: failed };
}

test('a blocked walk asks for a route and follows it around the wall to the seat', () => {
  const world = makeWorld([{ x: 140, y: 250, w: 16, h: 100 }]);
  const spot = Travel.lastSeatSpot({ scene: 'fishing', x: 200, y: 300, face: 'ArrowLeft', at: 1 });
  const run = driveWorld(spot, world, { x: 100, y: 300 });
  assert.equal(run.failed, null, 'no failure');
  assert.equal(run.st.step, 'done', 'the route finishes at the CAST prompt');
  assert.ok(run.seen.has('walkRoute'), 'the detour step ran');
  assert.equal(run.routes.length, 1, 'one route was planned after the straight walk hit the wall');
  assert.equal(run.st.walk.reroutes, 1);
  assert.ok(run.routes[0] && run.routes[0].points.length >= 3, 'the route turns around the wall');
  const keys = run.holds.map(function (h) { return h.key; });
  assert.ok(keys.includes('ArrowRight'), 'it still walks toward the seat');
  assert.ok(keys.includes('ArrowUp') || keys.includes('ArrowDown'), 'it steps around the wall');
  assert.ok(Math.abs(run.pos.x - spot.targetX) <= 8 && Math.abs(run.pos.y - spot.targetY) <= 8, 'it ends at the seat');
});

test('a blocked walk without a route still fails honestly with the same reason', () => {
  const world = makeWorld([{ x: 140, y: 250, w: 16, h: 100 }]);
  const spot = Travel.lastSeatSpot({ scene: 'fishing', x: 200, y: 300, face: 'ArrowLeft', at: 1 });
  const none = driveWorld(spot, world, { x: 100, y: 300 }, { noRoute: true });
  assert.equal(none.st.step, 'failed');
  assert.equal(none.failed, 'did not reach the last seat', 'a refused route keeps the old failure');
  assert.ok(none.seen.has('walkSeat') && !none.seen.has('walkRoute'), 'the route was requested after the straight walk, then refused');

  const noData = driveWorld(spot, world, { x: 100, y: 300 }, { canRoute: false });
  assert.equal(noData.st.step, 'failed');
  assert.equal(noData.failed, 'did not reach the last seat', 'without collision data the old failure stands');
  assert.equal(noData.routes.length, 0, 'no route is requested when the page cannot read collision data');
  assert.ok(!noData.seen.has('walkRoute'));
});

test('a route that cannot move requests fresh routes a bounded number of times, then fails', () => {
  const world = makeWorld([{ x: 140, y: 250, w: 16, h: 100 }]);
  const spot = Travel.lastSeatSpot({ scene: 'fishing', x: 200, y: 300, face: 'ArrowLeft', at: 1 });
  const run = driveWorld(spot, world, { x: 100, y: 300 }, { frozen: true });
  assert.equal(run.st.step, 'failed');
  assert.equal(run.failed, 'did not reach the last seat');
  assert.equal(run.st.walk.reroutes, 3, 'three routes were tried before giving up');
  assert.equal(run.routes.length, 3);
  assert.ok(run.holds.length < 60, 'the frozen walk is bounded, not an endless loop');
});

test('the route follower tries the other axis after a blocked hold (live 2026-12-29 stool corner)', () => {
  // Live 2026-12-29 Fishing Pier: the saved seat (536.5, 733) is on a stool and the route turned
  // at (237, 591) and (201, 591) around the stool at 209.3,594.37. The character stood at
  // 231.69,596.96, flush against the stool's right side. Both turn cells were inside the 6 px
  // waypoint tolerance, so the follower headed straight for (201, 591): its larger-error axis
  // (left) was blocked, and the old follower held left again, asked for the same route three
  // times and failed with `did not reach the last seat`. The other axis (up) was open.
  const stool = { x: 209.3, y: 594.37, w: 13.33, h: 13.67 };
  const water = { x: 241.75, y: 597.53, w: 152.75, h: 49.25 };
  const pond = { x: 348.24, y: 744, w: 289.25, h: 55.75 };
  const seatStool = { x: 529.3, y: 722.37, w: 13.33, h: 13.67 };
  const world = makeWorld([stool, water, pond, seatStool]);
  const spot = Travel.lastSeatSpot({ scene: 'fishing', x: 536.5, y: 733, face: 'ArrowDown', at: 1 });
  const st = Travel.start(spot, 1000);
  st.step = 'walkRoute';
  st.walk.reroutes = 1;
  st.walk.route = [
    { x: 237, y: 597 }, { x: 237, y: 591 }, { x: 201, y: 591 }, { x: 201, y: 621 }, { x: 231, y: 621 },
    { x: 231, y: 663 }, { x: 477, y: 663 }, { x: 477, y: 681 }, { x: 537, y: 681 }, { x: 537, y: 717 },
  ];
  let pos = { x: 231.69, y: 596.96 };
  let clock = 1000;
  let seated = false, prompt = false, failed = null;
  const holds = [];
  for (let i = 0; i < 120; i++) {
    const obs = {
      hud: true, scene: 'fishing', playerX: pos.x, playerY: pos.y, seated: seated, prompt: prompt,
      visible: true, fps: 60, canRoute: true, mapOpen: false,
    };
    if (st.walk.askRoute) {
      obs.route = Travel.planRoute({ x: pos.x, y: pos.y }, { x: spot.targetX, y: spot.targetY }, world.resolve, { goalReach: spot.seatTryPx });
    }
    const res = Travel.next(st, obs, clock);
    const a = res.action;
    if (!a || a.kind === 'fail') {
      if (a && a.kind === 'fail') failed = a.reason;
      break;
    }
    if (a.kind === 'hold') {
      holds.push(a);
      const axis = (a.key === 'ArrowLeft' || a.key === 'ArrowRight') ? 'x' : 'y';
      const sign = (a.key === 'ArrowRight' || a.key === 'ArrowDown') ? 1 : -1;
      const d = sign * 0.09 * a.ms;
      const r = world.resolve(pos.x, pos.y, axis === 'x' ? d : 0, axis === 'y' ? d : 0);
      pos = { x: pos.x + r.x, y: pos.y + r.y };
      clock += 1000;
    } else if (a.kind === 'sit') {
      if (world.free(pos.x, pos.y) && Math.abs(pos.x - spot.targetX) <= spot.seatTryPx && Math.abs(pos.y - spot.targetY) <= spot.seatTryPx) {
        seated = true;
        prompt = true;
      }
      clock += 500;
    } else if (a.kind === 'done') {
      break;
    } else {
      clock += 500;
    }
  }
  assert.equal(failed, null, 'no failure');
  assert.equal(st.step, 'done', 'the walk goes around the stool and reaches the CAST prompt');
  assert.equal(st.walk.reroutes, 1, 'the first route was enough: no reroute was needed');
  const firstLeft = holds.findIndex(function (h) { return h.key === 'ArrowLeft'; });
  assert.ok(firstLeft >= 0, 'the blocked left hold is tried first');
  assert.equal(holds[firstLeft + 1].key, 'ArrowUp', 'after the blocked left hold the walk goes up along the route');
  assert.ok(Math.abs(pos.x - spot.targetX) <= spot.seatTryPx && Math.abs(pos.y - spot.targetY) <= spot.seatTryPx,
    'it sits within the seat-try reach of the saved seat');
});

test('adapter: F.walkRoute plans with the game collision resolve, and travelObserve only plans on request', () => {
  const start = CORE.indexOf("  /** True when the game's own collision data can be read to plan a route around obstacles. */");
  const end = CORE.indexOf('  /** One planning tick. The panel calls this from its timer; actions are synchronous except holds. */', start);
  assert.ok(start > 0 && end > start, 'F.walkRouteReady/F.walkRoute are sliceable');
  const obsStart = CORE.indexOf('  function travelObserve() {');
  const obsEnd = CORE.indexOf('  /** The armed spot, or null when the id is not one this build knows. */', obsStart);
  assert.ok(obsStart > 0 && obsEnd > obsStart, 'travelObserve is sliceable');

  function adapter(game) {
    const logs = [];
    const calls = [];
    const spot = Travel.lastSeatSpot({ scene: 'fishing', x: 576.5, y: 733, face: 'ArrowDown', at: 1 });
    const F = {
      travel: { spot: 'last-seat', spotDef: spot, state: { step: 'walkSeat', walk: { askRoute: false } } },
      seatState: function () { return false; },
      findBubble: function () { return null; },
      playerPos: function () { return game ? { x: game.localPlayer.currentPos.x, y: game.localPlayer.currentPos.y } : null; },
      sceneName: function () { return 'fishing'; },
    };
    const ctx = {
      F: F,
      Travel: Travel,
      castGame: function () { return game; },
      L: function (ev, data) { logs.push({ ev: ev, data: data }); },
      travelSpot: function () { return spot; },
      travelTile: function () { return null; },
      travelLabel: function () { return null; },
      travelButton: function () { return null; },
      travelCameraLeft: function () { return null; },
      fishingVisible: function () { return true; },
      travelFps: function () { return 60; },
      isFinite: isFinite,
    };
    vm.createContext(ctx);
    vm.runInNewContext(CORE.slice(start, end) + '\n' + CORE.slice(obsStart, obsEnd) + '\nthis.api = { travelObserve: travelObserve };', ctx);
    return { F: F, api: ctx.api, logs: logs, calls: calls, spot: spot };
  }

  // The live 2026-12-29 geometry: standing at 360,549 at the Fishing Pier, seat at 576.5,733, and
  // a stall wall between them.
  const world = makeWorld([{ x: 450, y: 500, w: 16, h: 160 }]);
  const body = BODY;
  const game = {
    localPlayer: {
      currentPos: { x: 360, y: 549 },
      level: 1,
      getCollisionBody: function () { return body; },
      getGoKartCollisionMode: function () { return 'default'; },
    },
    collisionWorld: {
      resolveMovement: function (b, pos, delta, level, mode) {
        game.lastCall = { b: b, level: level, mode: mode };
        return world.resolve(pos.x, pos.y, delta.x, delta.y);
      },
    },
  };
  const h = adapter(game);
  assert.equal(h.F.walkRouteReady(), true);

  let obs = h.api.travelObserve();
  assert.equal(obs.canRoute, true, 'the page can read collision data');
  assert.equal(obs.route, null, 'a normal straight walk plans nothing');
  assert.equal(h.logs.length, 0);

  h.F.travel.state.walk.askRoute = true;
  obs = h.api.travelObserve();
  assert.ok(obs.route && obs.route.points.length >= 3, 'a route around the wall is returned on request');
  const last = obs.route.points[obs.route.points.length - 1];
  assert.deepEqual({ x: last.x, y: last.y }, { x: 576.5, y: 733 }, 'the route ends on the saved seat');
  assert.ok(obs.route.points.some(function (p) { return p.y <= 500 || p.y >= 672; }), 'the route goes around the wall');
  assertWalkable(world, { x: 360, y: 549 }, obs.route);
  assert.deepEqual(game.lastCall, { b: body, level: 1, mode: 'default' }, 'the game body, level and movement mode are used');
  assert.ok(h.logs.some(function (l) { return l.ev === 'travel route'; }), 'the route is logged');

  // No game object, or a collision world without resolveMovement: no capability, no route.
  const none = adapter(null);
  assert.equal(none.F.walkRouteReady(), false);
  none.F.travel.state.walk.askRoute = true;
  obs = none.api.travelObserve();
  assert.equal(obs.canRoute, false);
  assert.equal(obs.route, null);
  assert.equal(none.F.walkRoute(576.5, 733), null);

  const broken = adapter({
    localPlayer: { currentPos: { x: 0, y: 0 }, level: 1, getCollisionBody: function () { return body; } },
    collisionWorld: { resolveMovement: function () { throw new Error('boom'); } },
  });
  assert.equal(broken.F.walkRouteReady(), true, 'the shape is readable');
  assert.equal(broken.F.walkRoute(576.5, 733), null, 'a throwing collision resolve gives no route, not a crash');
  assert.ok(broken.logs.some(function (l) { return l.ev === 'travel route none'; }), 'the missing route is logged');
});

test('adapter: a seat on a stool ends at the nearest standable cell, and a blocked map uses the scene bounds', () => {
  const start = CORE.indexOf("  /** True when the game's own collision data can be read to plan a route around obstacles. */");
  const end = CORE.indexOf('  /** One planning tick. The panel calls this from its timer; actions are synchronous except holds. */', start);
  const obsStart = CORE.indexOf('  function travelObserve() {');
  const obsEnd = CORE.indexOf('  /** The armed spot, or null when the id is not one this build knows. */', obsStart);
  assert.ok(start > 0 && end > start, 'F.walkRouteReady/F.walkRoute are sliceable');
  assert.ok(obsStart > 0 && obsEnd > obsStart, 'travelObserve is sliceable');

  function adapter(game, spot) {
    const logs = [];
    const F = {
      travel: { spot: 'last-seat', spotDef: spot, state: { step: 'walkSeat', walk: { askRoute: true } } },
      seatState: function () { return false; },
      findBubble: function () { return null; },
      playerPos: function () { return null; },
      sceneName: function () { return spot.scene; },
    };
    const ctx = {
      F: F, Travel: Travel, castGame: function () { return game; },
      L: function (ev, data) { logs.push({ ev: ev, data: data }); },
      travelSpot: function () { return spot; },
      travelTile: function () { return null; },
      travelLabel: function () { return null; },
      travelButton: function () { return null; },
      travelCameraLeft: function () { return null; },
      fishingVisible: function () { return true; },
      travelFps: function () { return 60; },
      isFinite: isFinite,
    };
    vm.createContext(ctx);
    vm.runInNewContext(CORE.slice(start, end) + '\n' + CORE.slice(obsStart, obsEnd) + '\nthis.api = { travelObserve: travelObserve };', ctx);
    return { F: F, api: ctx.api, logs: logs };
  }
  function gameAt(x, y, world, bounds) {
    return {
      localPlayer: {
        currentPos: { x: x, y: y },
        level: 1,
        getCollisionBody: function () { return BODY; },
        getGoKartCollisionMode: function () { return 'default'; },
      },
      collisionWorld: {
        mapBounds: bounds,
        resolveMovement: function (b, pos, delta) { return world.resolve(pos.x, pos.y, delta.x, delta.y); },
      },
    };
  }

  // The live 2026-12-29 seat: (576.5, 733) is the centre of a sitting stool collider. The route
  // must end on the nearest standable cell inside the spot's seat-try reach (20 px), and the
  // route log records that distance for Diagnostics.
  const stool = { x: 569.3, y: 722.37, w: 13.33, h: 13.67 };
  const stoolWorld = makeWorld([stool]);
  const seatSpot = Travel.lastSeatSpot({ scene: 'fishing', x: 576.5, y: 733, face: 'ArrowDown', at: 1 });
  const h1 = adapter(gameAt(520, 690, stoolWorld, { x: 0, y: 0, width: 1200, height: 1000 }), seatSpot);
  const obs1 = h1.api.travelObserve();
  assert.ok(obs1.route, 'a route to the seat on the stool is planned');
  const end1 = obs1.route.points[obs1.route.points.length - 1];
  const d1 = Math.hypot(end1.x - 576.5, end1.y - 733);
  assert.ok(d1 > 8 && d1 <= seatSpot.seatTryPx, 'ends at the nearest cell inside the seat-try reach (' + d1.toFixed(1) + ' px)');
  assert.notDeepEqual(end1, { x: 576.5, y: 733 }, 'the route does not end on the seat inside the stool');
  assertRouteWalkable(stoolWorld, { x: 520, y: 690 }, obs1.route);
  const routeLog = h1.logs.filter(function (l) { return l.ev === 'travel route'; }).pop();
  assert.ok(routeLog && routeLog.data.near > 8 && routeLog.data.near <= seatSpot.seatTryPx, 'the route log carries the end distance');

  // A wall outside the straight box: the tight box has no route, the scene map bounds do.
  const wallWorld = makeWorld([{ x: 600, y: 400, w: 16, h: 200 }]);
  const freeSpot = Travel.lastSeatSpot({ scene: 'fishing', x: 700, y: 500, face: 'ArrowDown', at: 1 });
  const h2 = adapter(gameAt(520, 500, wallWorld, { x: 0, y: 0, width: 1200, height: 1000 }), freeSpot);
  const obs2 = h2.api.travelObserve();
  assert.ok(obs2.route, 'the scene bounds find the way around the wall');
  assert.deepEqual(obs2.route.points[obs2.route.points.length - 1], { x: 700, y: 500 }, 'the route ends on the seat');
  assertWalkable(wallWorld, { x: 520, y: 500 }, obs2.route);
  const h3 = adapter(gameAt(520, 500, wallWorld, undefined), freeSpot);
  const obs3 = h3.api.travelObserve();
  assert.equal(obs3.route, null, 'without map bounds the tight box hides the way and no route is returned');
  assert.ok(h3.logs.some(function (l) { return l.ev === 'travel route none'; }), 'the missing route is logged');
});

test('a route accepted after a nearly spent straight-walk budget gets its own hold time (live 2026-12-29 16:31)', () => {
  // Live 2026-12-29 Fishing Pier: after the reload the room took 12 holds before it moved the
  // character (4.8 s of hold time), the straight walk spent 4.8 s more, and the 120-cell route
  // from 359.79,550.17 to the saved seat (576.5, 733) needed about 8.6 s. The walk cap (18 s)
  // was shared by all three, so the route failed at (549, 682.39), 12 px before the waypoint
  // (561, 681). A route accepted in walkSeat resets walk.leftMs: the detour has its own
  // walkCapMs, and budgetMs and routeReroutes still bound the walk.
  const world = makeWorld([{ x: 140, y: 250, w: 16, h: 100 }]);
  const spot = Travel.lastSeatSpot({ scene: 'fishing', x: 200, y: 300, face: 'ArrowLeft', at: 1 });
  const st = Travel.start(spot, 1000);
  st.walk.leftMs = spot.walkCapMs - 1500;   // a straight walk that has almost spent the cap
  let pos = { x: 100, y: 300 };
  let clock = 1000;
  let seated = false, prompt = false, failed = null;
  let spentBeforeRoute = null;
  let leftAtRoute = null;
  const seen = new Set();
  for (let i = 0; i < 120; i++) {
    seen.add(st.step);
    const obs = {
      hud: true, scene: 'fishing', playerX: pos.x, playerY: pos.y, seated: seated, prompt: prompt,
      visible: true, fps: 60, canRoute: true, mapOpen: false,
    };
    if (st.walk.askRoute) {
      if (spentBeforeRoute == null) spentBeforeRoute = st.walk.leftMs;
      obs.route = Travel.planRoute({ x: pos.x, y: pos.y }, { x: spot.targetX, y: spot.targetY }, world.resolve, { goalReach: spot.seatTryPx });
    }
    const res = Travel.next(st, obs, clock);
    const a = res.action;
    if (a && a.kind === 'hold' && st.step === 'walkRoute' && leftAtRoute == null) leftAtRoute = st.walk.leftMs - a.ms;
    if (!a || a.kind === 'fail') {
      if (a && a.kind === 'fail') failed = a.reason;
      break;
    }
    if (a.kind === 'hold') {
      const axis = (a.key === 'ArrowLeft' || a.key === 'ArrowRight') ? 'x' : 'y';
      const sign = (a.key === 'ArrowRight' || a.key === 'ArrowDown') ? 1 : -1;
      const d = sign * 0.09 * a.ms;
      const r = world.resolve(pos.x, pos.y, axis === 'x' ? d : 0, axis === 'y' ? d : 0);
      pos = { x: pos.x + r.x, y: pos.y + r.y };
      clock += 1000;
    } else if (a.kind === 'sit') {
      if (world.free(pos.x, pos.y) && Math.abs(pos.x - spot.targetX) <= 8 && Math.abs(pos.y - spot.targetY) <= 8) {
        seated = true;
        prompt = true;
      }
      clock += 500;
    } else if (a.kind === 'done') {
      break;
    } else {
      clock += 500;
    }
  }
  assert.ok(seen.has('walkRoute'), 'the detour step ran');
  assert.ok(spentBeforeRoute != null && spentBeforeRoute >= spot.walkCapMs, 'the straight walk had spent the whole cap before the route was accepted (' + spentBeforeRoute + ' ms)');
  assert.equal(leftAtRoute, 0, 'the route walk starts with a fresh hold budget');
  assert.equal(failed, null, 'no failure');
  assert.equal(st.step, 'done', 'the detour finishes at the CAST prompt');
  assert.equal(st.walk.reroutes, 1, 'the first route was enough');
  assert.ok(st.walk.leftMs < spot.walkCapMs, 'the detour fit inside one walkCapMs (' + st.walk.leftMs + ' ms)');
});

test('the adapter reads the route request through Travel.wantsRoute, never a .walk field (live 2026-12-29)', () => {
  // perf.test.js guards the core against the old walk recovery with a whole-file check for a
  // .walk property; the travel adapter asks the planner instead of reading the planner's walk
  // state itself.
  assert.equal(Travel.wantsRoute(null), false, 'no state means no route request');
  assert.equal(Travel.wantsRoute({ walk: {} }), false, 'a walk without a request plans nothing');
  assert.equal(Travel.wantsRoute({ walk: { askRoute: true } }), true, 'the planner flag is the request');
  const obsStart = CORE.indexOf('  function travelObserve() {');
  const obsEnd = CORE.indexOf('  /** The armed spot, or null when the id is not one this build knows. */', obsStart);
  assert.ok(obsStart > 0 && obsEnd > obsStart, 'travelObserve is sliceable');
  assert.ok(CORE.slice(obsStart, obsEnd).indexOf('Travel.wantsRoute && Travel.wantsRoute(st)') > 0,
    'travelObserve asks the planner for the request');
  assert.equal(/\.walk\b/.test(CORE), false, 'autofish.js never reads a .walk field');
});
