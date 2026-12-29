// @ts-check
/* src/travel.js — headless "return to the fishing spot" planner.
 *
 * The auto-reload repair (result-missing, cast-stall) reloads the page and continues the same run,
 * but the reloaded page lands on the login screen and Play drops the character in Main Town. This
 * module is the pure decision half of walking back to a fishing seat: the fixed Vivid Swamp seat
 * and the dynamic "last seat" (scene + x/y + facing recorded while the player fished). The host
 * adapter in autofish.js reads the page and performs the actions. No DOM, no timers: every
 * transition is driven by an observation and a clock, so the whole route is testable in Node.
 *
 * UMD: browser global AutoFishTravel, CommonJS require('./src/travel.js').
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AutoFishTravel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const LAST_SEAT = 'last-seat';
  /** Scene id -> human label and World Map button aria-label. mapLabel null: no map shortcut. */
  const SCENE_LABELS = {
    main: { label: 'Main Town', mapLabel: 'Main Town' },
    fishing: { label: 'Fishing Pier', mapLabel: 'Fishing Pier' },
    'vivid-swamp': { label: 'Vivid Swamp', mapLabel: 'Vivid Swamp' },
    'volcanic-beach': { label: 'Volcanic Island', mapLabel: 'Volcanic Island' },
    arctic: { label: 'Arctic', mapLabel: 'Arctic' },
    'evernight-peak': { label: 'Evernight Peak', mapLabel: 'Evernight Peak' },
    // Known scenes with no World Map button: same-scene returns still walk; other scenes fail honestly.
    'winter-cottage': { label: 'Winter Cottage', mapLabel: null },
    'volcanic-spa-interior': { label: 'Volcanic Spa Interior', mapLabel: null },
    'vivid-swamp-tree-interior': { label: 'Vivid Swamp Tree Interior', mapLabel: null },
    'arctic-whale-bar': { label: "John's Whale Bar", mapLabel: null },
    'fishing-shop': { label: 'Fishing Shop', mapLabel: null },
  };
  const FACE_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

  /**
   * The seat routes. The Vivid Swamp route was calibrated live on 2026-12-05
   * (docs/LIVE-TESTING.md): Play → World Map → Vivid Swamp tile → ArrowLeft until the player
   * reaches the shoreline → ArrowUp one second → portable seat → CAST!. The primary target is the
   * player's world x, which does not move when the game's zoom changes; the camera target is the
   * default-zoom fallback, and the fixed holds are the last resort when neither the game object nor
   * the stage transform can be read. `last-seat` is a menu placeholder only: the dynamic spot is
   * built per saved seat by lastSeatSpot().
   * @type {Record<string, any>}
   */
  const SPOTS = {
    'last-seat': {
      id: 'last-seat',
      dynamic: true,
      menuLabel: 'Last seat (automatic)',
      label: 'last seat',
      zoneLabel: null,
    },
    'vivid-swamp-marlins-rear': {
      id: 'vivid-swamp-marlins-rear',
      zoneLabel: 'Vivid Swamp',
      label: 'Vivid Swamp seat',          // banner copy: "returning to the Vivid Swamp seat"
      menuLabel: "Vivid Swamp (Marlin's rear)",
      seatLabel: 'Sit in a portable seat',
      walkKey: 'ArrowLeft',  // the walk key that moves this seat's character toward the water
      walkSign: -1,          // -1 walks left (target below the player); a right-hand seat uses +1
      faceKey: 'ArrowUp',    // the stand-and-face hold: this shoreline's water is north
      walkTargetPlayerX: 472, // aim at the right edge of the live water band (460-473): the >=120 ms
                              // final hold carries ~10 px further. Live 2026-12-05 the verified seat
                              // landed at 465.831 (water true) and the 472 target's holds reach it.
      walkPxPerMs: 0.09,     // live walk speed: 400 ms of ArrowLeft moves ~36.2 world px
                              // (0.089955 px/ms over 1-6 s, 0.089937 with A; 142.9 fps, 2026-12-05)
      walkTargetX: 279,      // fallback camera left at the default zoom (live 2026-12-05: 279 at the
                              // verified seat x 465.831; 274 stopped ~6 px left of it)
      walkStepMs: 400,       // one ArrowLeft hold while the player x is still above the target
      walkLeftMs: 2400,      // no position or stage transform: the two proven holds. 3.8 s at
      walkLeftMs2: 1400,     // 0.090 px/ms carries 342 px, from the 810 spawn to x 468 (water band)
      walkUpMs: 1000,        // stands the character and steps it onto the water line
      nudgeUpMs: 600,        // a seated character needs a real hold to stand and face the water
      walkCapMs: 7000,       // the measured 3.74 s walk (337 px at 0.090 px/ms) plus a 3 s margin
      stallFps: 8,           // below this the walk bails after two readings: at 1 fps an occluded
                              // window (2026-12-07) covered 73 px of 337 in the whole cap, and no
                              // rate this low can cover 337 px inside walkCapMs.
      minFps: 30,            // slow enough that hitting the cap is the frame rate's fault, not the
                              // seat's; 134 fps ran the same route to `done`.
      bootCapMs: 20000,      // a reloaded tab may take a while to draw the game
      playCapMs: 15000,      // Play pressed but Main Town never appeared
      mapCapMs: 5000,        // the map dialog is quick; a miss gets one retry
      zoneCapMs: 8000,       // the zone load is the slowest step
      seatCapMs: 2500,       // a seat click lands on the next game frame
      verifyCapMs: 4000,     // the CAST! bubble is the proof the seat is fishing-ready
      budgetMs: 75000,       // one attempt, then the existing manual seat hold takes over
    },
  };
  const DEFAULT_SPOT = 'vivid-swamp-marlins-rear';

  /** The default spot for a caller that has no id at all. Never use it to resolve a saved pref or a
   * reload heartbeat: walking to a zone the owner did not choose is worse than not walking. */
  /** @param {string | null | undefined} id */
  function spotOf(id) {
    return (id && SPOTS[id]) || SPOTS[DEFAULT_SPOT];
  }

  /** An exact id, or null. The untrusted path (a saved pref, a reload heartbeat) resolves here. */
  /** @param {string | null | undefined} id */
  function trySpot(id) {
    return (typeof id === 'string' && id && SPOTS[id]) ? SPOTS[id] : null;
  }

  /** @param {string | null | undefined} scene */
  function sceneLabel(scene) {
    if (typeof scene !== 'string' || !scene) return 'unknown zone';
    return (SCENE_LABELS[scene] && SCENE_LABELS[scene].label) || scene;
  }

  /** The World Map button label for a scene, or null when the scene has no map shortcut. */
  /** @param {string | null | undefined} scene */
  function sceneMapLabel(scene) {
    if (typeof scene !== 'string' || !scene) return null;
    return (SCENE_LABELS[scene] && SCENE_LABELS[scene].mapLabel) || null;
  }

  /** Build the dynamic route spot from a saved seat record, or null when the record is not valid. */
  /** @param {any} seat */
  function lastSeatSpot(seat) {
    if (!seat || typeof seat !== 'object') return null;
    const scene = typeof seat.scene === 'string' ? seat.scene.trim() : '';
    if (!scene || scene.length > 80) return null;
    const x = (typeof seat.x === 'number' && isFinite(seat.x)) ? seat.x : NaN;
    const y = (typeof seat.y === 'number' && isFinite(seat.y)) ? seat.y : NaN;
    if (!isFinite(x) || !isFinite(y) || x < -1000 || x > 10000 || y < -1000 || y > 10000) return null;
    const faceKey = FACE_KEYS.indexOf(seat.face) >= 0 ? seat.face : 'ArrowUp';
    return {
      id: LAST_SEAT,
      dynamic: true,
      scene: scene,
      zoneLabel: sceneMapLabel(scene),
      label: 'last seat in ' + sceneLabel(scene),
      menuLabel: 'Last seat (automatic)',
      seatLabel: 'Sit in a portable seat',
      targetX: Math.round(x * 10) / 10,
      targetY: Math.round(y * 10) / 10,
      faceKey: faceKey,
      walkPxPerMs: 0.09,
      walkStepMs: 400,
      walkMinMs: 80,
      walkTolerance: 8,          // saved-facing stop-short tolerance while the cross axis is still open
      walkSettleMs: 4000,        // no-move holds right after Play wait this long for the room before counting as walls
      seatTryPx: 20,             // a blocked walk still this close to the saved seat clicks the seat (CAST decides)
      routeCell: 6,              // grid cell for the collision-aware detour around obstacles
      routeTol: 6,               // a route waypoint is reached within this many px on both axes
      routeReroutes: 3,          // fresh routes requested after a blocked detour hold
      walkCapMs: 18000,
      walkUpMs: 0,
      nudgeUpMs: 600,
      stallFps: 8,
      minFps: 30,
      bootCapMs: 20000,
      playCapMs: 15000,
      mapCapMs: 5000,
      zoneCapMs: 8000,
      seatCapMs: 2500,
      verifyCapMs: 4000,
      budgetMs: 90000,
    };
  }

  /** @param {string} kind @param {Record<string, any>} [extra] */
  function action(kind, extra) {
    return Object.assign({ kind: kind }, extra || {});
  }

  /**
   * @param {any} s
   * @param {string} step
   * @param {number} now
   * @param {number} [waitMs]
   */
  function go(s, step, now, waitMs) {
    s.step = step;
    s.stepAt = now;
    s.until = now + (waitMs || 0);
    return s;
  }

  /**
   * @param {any} s
   * @param {string} reason
   * @param {number} now
   * @returns {{state: any, action: any}}
   */
  function fail(s, reason, now) {
    s.step = 'failed';
    s.reason = reason;
    s.stepAt = now;
    s.until = now;
    return { state: s, action: action('fail', { reason: reason }) };
  }

  /**
   * A dynamic seat may only walk, sit or verify while the game is still in the saved scene.
   * A wrong or unreadable scene fails honestly instead of acting in the wrong zone. A route in
   * sit-here mode (s.here) sits in the current scene on purpose and skips the scene check.
   * @param {any} s @param {any} spot @param {any} o @param {number} now
   */
  function sceneGuard(s, spot, o, now) {
    if (!spot.dynamic) return null;
    if (s.here) return null;
    const scene = (typeof o.scene === 'string' && o.scene) ? o.scene : null;
    if (!scene) return fail(s, 'last seat zone could not be read', now);
    if (scene !== spot.scene) {
      return fail(s, 'wrong zone: in ' + sceneLabel(scene) + ', last seat is in ' + sceneLabel(spot.scene), now);
    }
    return null;
  }

  /** A usable frame rate, or null. Untrusted readings never decide a failure. */
  /** @param {number | null | undefined} fps */
  function readFps(fps) {
    return (typeof fps === 'number' && isFinite(fps) && fps >= 0) ? fps : null;
  }

  /** The wording for a starved frame loop: the seat was never out of reach (live 2026-12-07). */
  /** @param {number} fps */
  function stallReason(fps) {
    return 'the game is barely rendering (' + Math.round(fps) + ' fps)';
  }

  /**
   * Plan an axis-aligned route around obstacles on a square grid. `canStep(x, y, dx, dy)` returns
   * what the game allows of a move from (x, y) by (dx, dy): an object {x, y} like the game's own
   * collision resolve, or a boolean. A step is open when each requested axis keeps at least
   * `minFrac` of its delta. Points are the starting cell centre, one point per turn, and the final
   * target. A target the body cannot stand on (for example a seat on a stool collider, live
   * 2026-12-29 Fishing Pier: the stool is 13.3 x 13.7 at 569.3,722.4 and the nearest standable
   * cell centre is 15.6 px away) ends at the nearest reachable cell centre when that centre is
   * within `goalReach` of the target. The tight grid box around the two ends is searched first;
   * when it holds no route and `bounds` (the scene area) is given, the whole area is searched.
   * @param {{x: number, y: number}} from
   * @param {{x: number, y: number}} to
   * @param {(x: number, y: number, dx: number, dy: number) => any} canStep
   * @param {{cell?: number, margin?: number, maxCells?: number, minFrac?: number, goalReach?: number, bounds?: {x: number, y: number, width: number, height: number}}} [opts]
   * @returns {{points: {x: number, y: number}[], cells: number} | null}
   */
  function planRoute(from, to, canStep, opts) {
    if (!from || !to || typeof canStep !== 'function') return null;
    if (![from.x, from.y, to.x, to.y].every(function (v) { return typeof v === 'number' && isFinite(v); })) return null;
    const o = opts || {};
    const cell = (typeof o.cell === 'number' && o.cell >= 2) ? o.cell : 6;
    const minFrac = (typeof o.minFrac === 'number' && o.minFrac > 0 && o.minFrac <= 1) ? o.minFrac : 0.75;
    const maxCells = (typeof o.maxCells === 'number' && o.maxCells > 0) ? o.maxCells : 9000;
    const goalReach = (typeof o.goalReach === 'number' && o.goalReach >= 0) ? o.goalReach : 8;
    /** @param {number} x @param {number} y @param {number} dx @param {number} dy */
    const open = (x, y, dx, dy) => {
      let r;
      try { r = canStep(x, y, dx, dy); } catch (e) { return false; }
      if (r === true) return true;
      if (!r || typeof r !== 'object') return false;
      const ax = Math.abs(dx), ay = Math.abs(dy);
      if (ax > 0 && Math.abs(r.x - dx) > (1 - minFrac) * ax) return false;
      if (ay > 0 && Math.abs(r.y - dy) > (1 - minFrac) * ay) return false;
      return true;
    };
    /**
     * Breadth-first search on the cell grid of one box. The exact target is always preferred: the
     * search stops on the first cell that can step onto it. Without one, the nearest reachable
     * cell centre is the goal when it lies within goalReach of the target.
     * @param {{ox: number, oy: number, w: number, h: number}} box
     * @param {number} cap
     * @returns {{points: {x: number, y: number}[], cells: number} | null}
     */
    const search = (box, cap) => {
      const cx = (/** @type {number} */ ix) => box.ox + ix * cell + cell / 2;
      const cy = (/** @type {number} */ iy) => box.oy + iy * cell + cell / 2;
      const prev = new Int32Array(box.w * box.h).fill(-1);
      const seen = new Uint8Array(box.w * box.h);
      /** @type {number[]} */
      const queue = [];
      // One seed: the nearest cell to the character it can step to from where it actually stands.
      const six = Math.max(0, Math.min(box.w - 1, Math.floor((from.x - box.ox) / cell)));
      const siy = Math.max(0, Math.min(box.h - 1, Math.floor((from.y - box.oy) / cell)));
      /** @type {{ix: number, iy: number, d: number}[]} */
      const seeds = [];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const ix = six + dx, iy = siy + dy;
          if (ix < 0 || iy < 0 || ix >= box.w || iy >= box.h) continue;
          seeds.push({ ix: ix, iy: iy, d: Math.hypot(cx(ix) - from.x, cy(iy) - from.y) });
        }
      }
      seeds.sort(function (a, b) { return a.d - b.d; });
      for (let k = 0; k < seeds.length; k++) {
        const sd = seeds[k];
        if (!open(from.x, from.y, cx(sd.ix) - from.x, cy(sd.iy) - from.y)) continue;
        const id = sd.iy * box.w + sd.ix;
        seen[id] = 1;
        prev[id] = -2;
        queue.push(id);
        break;
      }
      /** @type {number[][]} */
      const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      let goal = -1;
      /** @type {{x: number, y: number} | null} */
      let goalPoint = null;
      let nearest = -1;
      let nearestD = Infinity;
      for (let head = 0; head < queue.length; head++) {
        const id = queue[head];
        const ix = id % box.w;
        const iy = (id - ix) / box.w;
        const px = cx(ix), py = cy(iy);
        const dtx = to.x - px, dty = to.y - py;
        const dGoal = Math.hypot(dtx, dty);
        if (dGoal < nearestD) { nearestD = dGoal; nearest = id; }
        if (Math.abs(dtx) <= cell + 0.5 && Math.abs(dty) <= cell + 0.5 && open(px, py, dtx, dty)) {
          goal = id;
          goalPoint = { x: to.x, y: to.y };
          break;
        }
        if (head >= cap) break;
        for (let k = 0; k < DIRS.length; k++) {
          const nx = ix + DIRS[k][0], ny = iy + DIRS[k][1];
          if (nx < 0 || ny < 0 || nx >= box.w || ny >= box.h) continue;
          const nid = ny * box.w + nx;
          if (seen[nid]) continue;
          const npx = cx(nx), npy = cy(ny);
          if (!open(px, py, npx - px, npy - py)) continue;
          seen[nid] = 1;
          prev[nid] = id;
          queue.push(nid);
        }
      }
      if (goal < 0 && nearest >= 0 && nearestD <= goalReach) {
        goal = nearest;
        const nix = nearest % box.w;
        goalPoint = { x: cx(nix), y: cy((nearest - nix) / box.w) };
      }
      if (goal < 0 || !goalPoint) return null;
      /** @type {{x: number, y: number}[]} */
      const cells = [];
      for (let cur = goal; cur >= 0;) {
        const ix = cur % box.w;
        cells.push({ x: cx(ix), y: cy((cur - ix) / box.w) });
        const p = prev[cur];
        cur = p === -2 ? -1 : p;
      }
      cells.reverse();
      // Turn points only: a cell between two collinear cells adds nothing to the walk.
      const points = [];
      for (let i = 0; i < cells.length; i++) {
        const p = cells[i];
        if (i > 0 && i < cells.length - 1) {
          const a = cells[i - 1], b = cells[i + 1];
          if ((a.x === p.x && b.x === p.x) || (a.y === p.y && b.y === p.y)) continue;
        }
        const last = points.length ? points[points.length - 1] : null;
        if (last && last.x === p.x && last.y === p.y) continue;
        points.push(p);
      }
      const tail = points.length ? points[points.length - 1] : null;
      if (tail && tail.x === goalPoint.x && tail.y === goalPoint.y) points.pop();
      points.push(goalPoint);
      return { points: points, cells: cells.length };
    };
    // Grid box around the two ends; shrink the margin when the area would exceed maxCells. Only
    // the first box that fits is searched: the whole area below covers every other detour.
    const margins = [96, 48, 16, 0];
    for (let m = 0; m < margins.length; m++) {
      const mg = margins[m];
      const ox = Math.floor((Math.min(from.x, to.x) - mg) / cell) * cell;
      const oy = Math.floor((Math.min(from.y, to.y) - mg) / cell) * cell;
      const w = Math.ceil((Math.max(from.x, to.x) + mg - ox) / cell);
      const h = Math.ceil((Math.max(from.y, to.y) + mg - oy) / cell);
      if (w <= 0 || h <= 0 || w * h > maxCells) continue;
      const route = search({ ox: ox, oy: oy, w: w, h: h }, maxCells);
      if (route) return route;
      break;
    }
    // Whole scene area: a wall can force the way outside the straight box between the ends (live
    // 2026-12-29 Fishing Pier: from 441,382 the way to the pier ran 140 px left of the box edge).
    const b = o.bounds;
    if (b && [b.x, b.y, b.width, b.height].every(function (v) { return typeof v === 'number' && isFinite(v); }) && b.width > 0 && b.height > 0) {
      const ox = Math.floor(b.x / cell) * cell;
      const oy = Math.floor(b.y / cell) * cell;
      const w = Math.ceil((b.x + b.width - ox) / cell);
      const h = Math.ceil((b.y + b.height - oy) / cell);
      if (w > 0 && h > 0 && w * h <= 40000) return search({ ox: ox, oy: oy, w: w, h: h }, w * h);
    }
    return null;
  }
  /**
   * A fresh route. `now` and every later clock are the same millisecond clock.
   * @param {any} spotOrId a spot id or a built spot (for example lastSeatSpot(seat))
   * @param {number} now
   */
  function start(spotOrId, now) {
    const spot = (typeof spotOrId === 'string') ? spotOf(spotOrId) : spotOrId;
    return {
      spot: spot.id,
      def: spot,
      step: 'boot',          // boot|play|sitHere|map|mapWait|zoneWait|walkSeat|walkRoute|walkLeft|walkUp|sit|sitWait|sitRetry|verify|verifyNudge|done|failed
      startedAt: now,
      deadline: now + spot.budgetMs,
      stepAt: now,
      until: now,            // no action is due before this
      hiddenAt: null,        // first tick seen with visible:false; clocks shift when visible returns
      reason: null,
      here: false,           // sit-here fallback: the saved scene cannot be reached, sit where the character stands
      hereScene: null,       // the scene the sit-here fallback sits in
      sceneAt: 0,
      attempts: { map: 0, seat: 0, nudge: 0 },
      walk: { leftMs: 0, fixed: 0, slow: 0, blind: 0, moved: false, lastAxis: null, lastX: null, lastY: null, stuckX: 0, stuckY: 0, crossReached: false, crossDir: 0, askRoute: false, reroutes: 0, route: null, routeI: 0, stuck: 0 },
      lastAction: null,
      actions: 0,
    };
  }

  /**
   * The HUD is visible after Play. A fixed spot opens the map. A dynamic spot walks directly when
   * the page is already in its scene, opens the map when the saved scene has a tile, waits briefly
   * for an unreadable scene, or falls back to sitting where the character stands when the saved
   * scene has no map tile (for example Winter Cottage) and cannot be reached from here.
   * @param {any} s @param {any} spot @param {any} o @param {number} now
   */
  function startFromTown(s, spot, o, now) {
    if (!spot.dynamic) {
      s.attempts.map = 1;
      go(s, 'mapWait', now, spot.mapCapMs);
      return { state: s, action: action('clickMap') };
    }
    const scene = (typeof o.scene === 'string' && o.scene) ? o.scene : null;
    if (!scene) {
      if (!s.sceneAt) s.sceneAt = now;
      if (now - s.sceneAt > 3000) return fail(s, 'last seat zone could not be read', now);
      s.until = now + 300;
      return { state: s, action: action('wait') };
    }
    s.sceneAt = 0;
    if (scene === spot.scene) {
      go(s, 'walkSeat', now, 0);
      return null;
    }
    if (spot.zoneLabel) {
      s.attempts.map = 1;
      go(s, 'mapWait', now, 400);
      return { state: s, action: action('clickMap') };
    }
    // The saved seat is in another scene with no World Map tile (for example Winter Cottage) and
    // the page is in a different scene (for example the Fishing Pier after a reload there). The
    // route cannot walk to the saved seat from here: try the portable seat where the character
    // stands and let the CAST prompt decide ("sit here"). The scene guard skips this fallback.
    s.here = true;
    s.hereScene = scene;
    go(s, 'sitHere', now, 0);
    return next(s, o, now);
  }

  /**
   * One planning tick. Pure: it only reads `state` and `obs` and mutates `state`.
   *
   * Observations the adapter provides:
   *   playVisible, hud, mapOpen, cameraLeft (number | null), playerX (number | null),
   *   playerY (number | null), scene (string | null), seated, prompt,
   *   visible (boolean; false while the page cannot act — the walk waits without spending caps),
   *   fps (number | null — the game's own frame rate, so a stalled page is not blamed on the walk),
   *   canRoute (boolean; the page can read the game's collision data), route ({points} | null —
   *   the collision-aware detour answered after a blocked walk set state.walk.askRoute),
   *   seatObject (boolean; the sit target is a registered seat object sat on with the interact
   *   key, so the face-key nudge hold is skipped: on open ground it would walk the character off
   *   the seat before a retried interact press)
   *
   * Actions it can return:
   *   clickPlay | clickMap | clickZone | sit | hold {key, ms} | wait | done | fail {reason}
   *
   * @param {any} state
   * @param {{playVisible?: boolean, hud?: boolean, mapOpen?: boolean, scene?: string | null, cameraLeft?: number | null, playerX?: number | null, playerY?: number | null, seated?: boolean, prompt?: boolean, visible?: boolean, fps?: number | null, canRoute?: boolean, route?: { points: { x: number, y: number }[] } | null, seatObject?: boolean}} obs
   * @param {number} now
   * @returns {{state: any, action: any}}
   */
  function next(state, obs, now) {
    const s = state;
    const spot = (s.def && s.def.id === s.spot) ? s.def : spotOf(s.spot);
    const o = obs || {};
    if (s.step === 'done' || s.step === 'failed') return { state: s, action: null };
    // A hidden tab cannot see Play or click any control (the core refuses input while the page
    // cannot act). Wait until it can act again, and do not let the hidden time spend the route's
    // boot, play or total caps: shift those clocks by the hidden duration when visibility returns.
    // Callers that omit visible are treated as visible.
    if (o.visible === false) {
      if (s.hiddenAt == null) s.hiddenAt = now;
      s.until = now;
      return { state: s, action: action('wait') };
    }
    if (s.hiddenAt != null) {
      const hiddenMs = Math.max(0, now - s.hiddenAt);
      s.hiddenAt = null;
      if (hiddenMs > 0) {
        s.startedAt += hiddenMs;
        s.stepAt += hiddenMs;
        s.deadline += hiddenMs;
        if (s.sceneAt) s.sceneAt += hiddenMs;
      }
    }
    if (now > s.deadline) return fail(s, 'budget', now);
    if (now < s.until) return { state: s, action: action('wait') };

    switch (s.step) {
      case 'boot':
        if (o.hud) {
          const readyBoot = startFromTown(s, spot, o, now);
          if (readyBoot) return readyBoot;
          return next(s, o, now);
        }
        if (o.playVisible) {
          go(s, 'play', now, 1200);
          return { state: s, action: action('clickPlay') };
        }
        if (now - s.startedAt > spot.bootCapMs) return fail(s, 'game never loaded', now);
        s.until = now + 500;
        return { state: s, action: action('wait') };

      case 'play':
        if (o.hud) {
          const readyPlay = startFromTown(s, spot, o, now);
          if (readyPlay) return readyPlay;
          return next(s, o, now);
        }
        if (now - s.stepAt > spot.playCapMs) return fail(s, 'play did not enter town', now);
        s.until = now + 500;
        return { state: s, action: action('wait') };

      case 'sitHere': {
        // Sit-here fallback: the saved last seat is in a scene this one cannot reach. The room can
        // still be settling right after Play (the walk settle window exists for the same reason),
        // so the first seat click waits walkSettleMs from the HUD. A character already seated or
        // showing the CAST prompt skips the click.
        if (o.seated || o.prompt) {
          go(s, 'verify', now, 0);
          return next(s, o, now);
        }
        if (now - s.stepAt < (spot.walkSettleMs || 0)) {
          s.until = now + 400;
          return { state: s, action: action('wait') };
        }
        go(s, 'sitWait', now, spot.seatCapMs);
        return { state: s, action: action('sit') };
      }

      case 'mapWait':
        if (o.mapOpen) {
          // The map is up. The zone tile is clicked once; the next state waits for it to close.
          // The dynamic route polls its saved scene every 400 ms instead of waiting out the cap.
          go(s, 'zoneWait', now, spot.dynamic ? 400 : spot.zoneCapMs);
          return { state: s, action: action('clickZone') };
        }
        if (spot.dynamic && now - s.stepAt < spot.mapCapMs) {
          s.until = now + 400;
          return { state: s, action: action('wait') };
        }
        if (s.attempts.map < 2) {
          s.attempts.map++;
          go(s, 'mapWait', now, spot.dynamic ? 400 : spot.mapCapMs);
          return { state: s, action: action('clickMap') };
        }
        return fail(s, 'map did not open', now);

      case 'zoneWait':
        if (spot.dynamic) {
          if (o.scene === spot.scene) {
            go(s, 'walkSeat', now, 0);
            return next(s, o, now);
          }
          if (now - s.stepAt > spot.zoneCapMs) return fail(s, 'zone did not open', now);
          s.until = now + 400;
          return { state: s, action: action('wait') };
        }
        if (!o.mapOpen) {
          go(s, 'walkLeft', now, 0);
          // fall through to the first walk action on the same tick
        } else if (now - s.stepAt > spot.zoneCapMs) {
          return fail(s, 'zone did not open', now);
        } else {
          s.until = now + 400;
          return { state: s, action: action('wait') };
        }
      // eslint-disable-next-line no-fallthrough
      case 'walkLeft': {
        if (o.seated) {
          go(s, 'verify', now, 0);
          s.until = now + 400;
          return { state: s, action: action('wait') };
        }
        // The player's world x is preferred: the camera value at the same tile depends on zoom.
        const px = typeof o.playerX === 'number' && isFinite(o.playerX) ? o.playerX : null;
        const cam = typeof o.cameraLeft === 'number' && isFinite(o.cameraLeft) ? o.cameraLeft : null;
        const remaining = px != null
          ? (spot.walkSign < 0 ? px - spot.walkTargetPlayerX : spot.walkTargetPlayerX - px)
          : (cam != null ? (spot.walkSign < 0 ? cam - spot.walkTargetX : spot.walkTargetX - cam) : null);
        const atTarget = remaining == null ? null : remaining <= 0;
        // Arrival is checked before the stall bail: a walk that already reached the van on a
        // starved page still stands, sits and fishes, and a slow frame cannot undo an arrival.
        if (atTarget === true) {
          go(s, 'walkUp', now, spot.walkUpMs + 150);
          return { state: s, action: action('hold', { key: spot.faceKey, ms: spot.walkUpMs }) };
        }
        // A page this starved cannot cover the walk inside its cap, so say so now instead of
        // spending 7 s of holds on a character that barely moves. Two readings: a zone load can
        // drop a single frame, and the bail falls back to the existing manual seat hold.
        const fps = readFps(o.fps);
        if (fps != null && fps < spot.stallFps) {
          if (++s.walk.slow >= 2) return fail(s, stallReason(fps), now);
          s.until = now + 500;
          return { state: s, action: action('wait') };
        }
        s.walk.slow = 0;
        if (atTarget === false) {
          if (s.walk.leftMs >= spot.walkCapMs) {
            // Slow enough to fail, not yet slow enough to bail: name the rate rather than the van.
            return fail(s, fps != null && fps < spot.minFps ? stallReason(fps) : 'did not reach the van', now);
          }
          // Near the shoreline, hold only as long as the remaining distance: a full 400 ms step
          // from the live 474.7 position landed past the waterline and the CAST prompt stayed hidden.
          // The camera fallback uses the same scaling: its 300/288 stop was the same dry tile.
          const rem = remaining == null ? 0 : remaining;
          const ms = Math.max(120, Math.min(spot.walkStepMs, Math.round(rem / spot.walkPxPerMs)));
          s.walk.leftMs += ms;
          s.until = now + ms + 120;
          return { state: s, action: action('hold', { key: spot.walkKey, ms: ms }) };
        }
        // No readable position: the two holds that reached the van in both live passes.
        if (s.walk.fixed === 0) {
          s.walk.fixed = 1;
          s.until = now + spot.walkLeftMs + 150;
          return { state: s, action: action('hold', { key: spot.walkKey, ms: spot.walkLeftMs }) };
        }
        if (s.walk.fixed === 1) {
          s.walk.fixed = 2;
          s.until = now + spot.walkLeftMs2 + 150;
          return { state: s, action: action('hold', { key: spot.walkKey, ms: spot.walkLeftMs2 }) };
        }
        go(s, 'walkUp', now, spot.walkUpMs + 150);
        return { state: s, action: action('hold', { key: spot.faceKey, ms: spot.walkUpMs }) };
      }

      case 'walkSeat': {
        {
          const bad = sceneGuard(s, spot, o, now);
          if (bad) return bad;
        }
        if (o.seated) {
          go(s, 'verify', now, 0);
          s.until = now + 400;
          return { state: s, action: action('wait') };
        }
        const px = typeof o.playerX === 'number' && isFinite(o.playerX) ? o.playerX : null;
        const py = typeof o.playerY === 'number' && isFinite(o.playerY) ? o.playerY : null;
        if (px == null || py == null) {
          s.walk.blind = (s.walk.blind || 0) + 1;
          if (s.walk.blind >= 10) return fail(s, 'cannot read the player position', now);
          s.until = now + 400;
          return { state: s, action: action('wait') };
        }
        s.walk.blind = 0;
        // A collision-aware route was requested after the straight walk hit walls: follow it.
        if (s.walk.askRoute) {
          s.walk.askRoute = false;
          const routePts = (o.route && Array.isArray(o.route.points) && o.route.points.length) ? o.route.points : null;
          if (!routePts) return fail(s, 'did not reach the last seat', now);
          s.walk.reroutes = (s.walk.reroutes || 0) + 1;
          s.walk.route = routePts;
          s.walk.routeI = 0;
          // The detour gets its own hold-time budget. The straight walk before it can spend the
          // whole walkCapMs (live 2026-12-29 Fishing Pier: 12 holds while the reloaded room was
          // still settling + 12 straight holds spent 9.6 s, the 120-cell route needed about 8.6 s
          // more and the walk failed 12 px before the last corner of the route). The total budget
          // (budgetMs) and routeReroutes still bound the walk.
          s.walk.leftMs = 0;
          s.walk.stuck = 0;
          s.walk.stuckX = 0;
          s.walk.stuckY = 0;
          s.walk.lastAxis = null;
          s.walk.lastX = null;
          s.walk.lastY = null;
          go(s, 'walkRoute', now, 0);
          return next(s, o, now);
        }
        // Only the saved-facing axis may stop short (inside its 8 px tolerance) while the cross
        // axis is still open. The cross axis must be reached: a hold on it has to touch or cross
        // the target line. A walk that runs out of usable axes while still close to the seat
        // tries the seat instead of failing (see the blocked fallback below).
        const faceHoriz = spot.faceKey === 'ArrowLeft' || spot.faceKey === 'ArrowRight';
        const faceAxis = faceHoriz ? 'x' : 'y';
        const crossAxis = faceHoriz ? 'y' : 'x';
        const tol = spot.walkTolerance || 8;
        const dx = spot.targetX - px;
        const dy = spot.targetY - py;
        const adx = Math.abs(dx);
        const ady = Math.abs(dy);
        const faceErr = faceAxis === 'x' ? adx : ady;
        const crossErr = faceAxis === 'x' ? ady : adx;
        const crossDelta = faceAxis === 'x' ? dy : dx;
        // A tiny gap counts as on target so float noise cannot bounce the walk; otherwise the
        // cross axis is reached once the position is at or past the target from the side the
        // last cross-axis hold approached from.
        if (!s.walk.crossReached) {
          if (crossErr <= 0.5) s.walk.crossReached = true;
          else if (s.walk.crossDir && (crossDelta > 0 ? 1 : -1) !== s.walk.crossDir) s.walk.crossReached = true;
        }
        if (faceErr <= tol && s.walk.crossReached) {
          go(s, 'sitWait', now, spot.seatCapMs);
          return { state: s, action: action('sit') };
        }
        const fps = readFps(o.fps);
        if (fps != null && fps < spot.stallFps) {
          if (++s.walk.slow >= 2) return fail(s, stallReason(fps), now);
          s.until = now + 500;
          return { state: s, action: action('wait') };
        }
        s.walk.slow = 0;
        // A hold that moved less than 0.75 px can mean a wall blocks that axis. The count is
        // consecutive: any real movement on the axis clears it. Right after Play the room can
        // still be settling and the first holds move nothing (live 2026-12-29: three holds on
        // each axis moved 0 px, then the seat click at the same spot showed CAST), so a no-move
        // hold is not counted as a wall until the character has moved once or the settle window
        // has passed.
        if (s.walk.lastAxis && s.walk.lastX != null) {
          const moved = Math.abs(px - s.walk.lastX) + Math.abs(py - s.walk.lastY);
          const settleMs = spot.walkSettleMs || 0;
          if (moved < 0.75) {
            if (s.walk.moved || now - s.stepAt >= settleMs) {
              if (s.walk.lastAxis === 'x') s.walk.stuckX = (s.walk.stuckX || 0) + 1;
              else s.walk.stuckY = (s.walk.stuckY || 0) + 1;
            }
          } else {
            s.walk.moved = true;
            if (s.walk.lastAxis === 'x') s.walk.stuckX = 0;
            else s.walk.stuckY = 0;
          }
        }
        // Approach on the facing axis last, so the last movement usually sets the sit facing.
        /** @param {string} axis */
        const usable = (axis) => {
          if (axis === crossAxis && s.walk.crossReached) return false;
          const need = axis === 'x' ? adx : ady;
          const limit = axis === faceAxis ? tol : 0.5;
          const stuck = axis === 'x' ? (s.walk.stuckX || 0) : (s.walk.stuckY || 0);
          return need > limit && stuck < 3;
        };
        /** @type {'x' | 'y' | null} */
        let axis = null;
        if (usable(crossAxis)) axis = crossAxis;
        else if (usable(faceAxis)) axis = faceAxis;
        if (!axis) {
          // No axis left to walk: the seat is reached, or a wall blocks the way inside the stop
          // short tolerance. Live 2026-12-29 (Winter Cottage): a return was blocked three holds
          // on each axis 8.4 px across and 13.5 px short of the saved seat; the seat click sits
          // the character on a portable seat where it stands and the CAST prompt appeared there.
          // So a walk that is still close to the saved seat tries the seat: the CAST prompt check
          // proves the spot, and a dry seat still fails honestly with 'no cast prompt'.
          const seatTry = spot.seatTryPx || 0;
          if (crossErr <= seatTry && faceErr <= seatTry) {
            go(s, 'sitWait', now, spot.seatCapMs);
            return { state: s, action: action('sit') };
          }
          // Both axes are blocked by the scene's walls. Ask the adapter for a route that walks
          // around them when the page can read the game's collision data; without that data the
          // failure is the same honest one as before.
          if (o.canRoute && (s.walk.reroutes || 0) < (spot.routeReroutes || 3)) {
            s.walk.askRoute = true;
            s.until = now + 50;
            return { state: s, action: action('wait') };
          }
          return fail(s, 'did not reach the last seat', now);
        }
        if (s.walk.leftMs >= spot.walkCapMs) {
          return fail(s, fps != null && fps < spot.minFps ? stallReason(fps) : 'did not reach the last seat', now);
        }
        const d = axis === 'x' ? dx : dy;
        const key = axis === 'x'
          ? (d > 0 ? 'ArrowRight' : 'ArrowLeft')
          : (d > 0 ? 'ArrowDown' : 'ArrowUp');
        const ms = Math.max(spot.walkMinMs || 80, Math.min(spot.walkStepMs, Math.round(Math.abs(d) / spot.walkPxPerMs)));
        if (axis === crossAxis) s.walk.crossDir = d > 0 ? 1 : -1;
        s.walk.leftMs += ms;
        s.walk.lastAxis = axis;
        s.walk.lastX = px;
        s.walk.lastY = py;
        s.until = now + ms + 120;
        return { state: s, action: action('hold', { key: key, ms: ms }) };
      }

      case 'walkRoute': {
        {
          const bad = sceneGuard(s, spot, o, now);
          if (bad) return bad;
        }
        if (o.seated) {
          go(s, 'verify', now, 0);
          s.until = now + 400;
          return { state: s, action: action('wait') };
        }
        const px = typeof o.playerX === 'number' && isFinite(o.playerX) ? o.playerX : null;
        const py = typeof o.playerY === 'number' && isFinite(o.playerY) ? o.playerY : null;
        if (px == null || py == null) {
          s.walk.blind = (s.walk.blind || 0) + 1;
          if (s.walk.blind >= 10) return fail(s, 'cannot read the player position', now);
          s.until = now + 400;
          return { state: s, action: action('wait') };
        }
        s.walk.blind = 0;
        const fps = readFps(o.fps);
        if (fps != null && fps < spot.stallFps) {
          if (++s.walk.slow >= 2) return fail(s, stallReason(fps), now);
          s.until = now + 500;
          return { state: s, action: action('wait') };
        }
        s.walk.slow = 0;
        const tol = spot.routeTol || 4;
        const pts = Array.isArray(s.walk.route) ? s.walk.route : [];
        /** @type {{x: number, y: number} | null} */
        let wp = null;
        while (s.walk.routeI < pts.length) {
          const p0 = pts[s.walk.routeI];
          if (Math.abs(p0.x - px) <= tol && Math.abs(p0.y - py) <= tol) { s.walk.routeI++; continue; }
          wp = p0;
          break;
        }
        if (!wp) {
          // Route exhausted: the seat is within reach, so click it and let CAST decide.
          go(s, 'sitWait', now, spot.seatCapMs);
          return { state: s, action: action('sit') };
        }
        const dx = wp.x - px;
        const dy = wp.y - py;
        const adx = Math.abs(dx);
        const ady = Math.abs(dy);
        // A hold that moved less than 0.75 px means that axis is blocked at this spot. The next
        // hold tries the other axis toward the waypoint first (live 2026-12-29 Fishing Pier: the
        // walk skipped the turn 237,591 inside the 6 px waypoint tolerance and pushed left into
        // a stool at 231.69,596.96, while a short hold up was open). The character is stuck only
        // when the blocked axis has no other axis to try, or the other axis is blocked too: then
        // it asks for a fresh route from where it stands (bounded by routeReroutes).
        let blocked = null;
        if (s.walk.lastAxis && s.walk.lastX != null) {
          const moved = Math.abs(px - s.walk.lastX) + Math.abs(py - s.walk.lastY);
          if (moved < 0.75) {
            blocked = s.walk.lastAxis;
            s.walk.stuck = (s.walk.stuck || 0) + 1;
            if (s.walk.stuck >= 2) {
              if ((s.walk.reroutes || 0) >= (spot.routeReroutes || 3)) return fail(s, 'did not reach the last seat', now);
              s.walk.askRoute = true;
              s.walk.route = null;
              s.walk.routeI = 0;
              s.walk.stuck = 0;
              s.walk.lastAxis = null;
              s.walk.lastX = null;
              s.walk.lastY = null;
              go(s, 'walkSeat', now, 50);
              return { state: s, action: action('wait') };
            }
          } else {
            s.walk.stuck = 0;
          }
        }
        const faceHoriz = spot.faceKey === 'ArrowLeft' || spot.faceKey === 'ArrowRight';
        const crossAxis = faceHoriz ? 'y' : 'x';
        // Walk the axis with the larger error; on a tie take the cross axis so the saved-facing
        // axis usually moves last, as in the straight walk.
        let axis = adx > ady ? 'x' : ady > adx ? 'y' : crossAxis;
        if (axis === 'x' && adx < 0.5) axis = 'y';
        else if (axis === 'y' && ady < 0.5) axis = 'x';
        if (axis === blocked) {
          const other = axis === 'x' ? 'y' : 'x';
          if ((other === 'x' ? adx : ady) > 0.5) axis = other;
        }

        const d = axis === 'x' ? dx : dy;
        const key = axis === 'x'
          ? (d > 0 ? 'ArrowRight' : 'ArrowLeft')
          : (d > 0 ? 'ArrowDown' : 'ArrowUp');
        const ms = Math.max(spot.walkMinMs || 80, Math.min(spot.walkStepMs || 400, Math.round(Math.abs(d) / spot.walkPxPerMs)));
        if (s.walk.leftMs >= spot.walkCapMs) {
          return fail(s, fps != null && fps < spot.minFps ? stallReason(fps) : 'did not reach the last seat', now);
        }
        s.walk.leftMs += ms;
        s.walk.lastAxis = axis;
        s.walk.lastX = px;
        s.walk.lastY = py;
        s.until = now + ms + 120;
        return { state: s, action: action('hold', { key: key, ms: ms }) };
      }

      case 'walkUp':
        // The ArrowUp hold has finished: one seat click, then wait for the game to seat it.
        go(s, 'sitWait', now, spot.seatCapMs);
        return { state: s, action: action('sit') };

      case 'sitWait': {
        const bad = sceneGuard(s, spot, o, now);
        if (bad) return bad;
        if (o.seated) {
          go(s, 'verify', now, 400);
          return { state: s, action: action('wait') };
        }
        if (s.attempts.seat === 0) {
          s.attempts.seat = 1;
          // A seat object on open ground (not a stool collider) is walked away from by the
          // face-key hold when the interact press missed: retry the interact press only.
          if (o.seatObject === true) {
            go(s, 'sitRetry', now, 0);
            return next(s, o, now);
          }
          // One nudge: stand, face the water, sit again. The 600 ms hold is the shortest live tap
          // that both stands a seated character and sets sit_up; shorter holds leave it sit_right,
          // where the seat reads as taken but CAST! never appears.
          go(s, 'sitRetry', now, spot.nudgeUpMs + 150);
          return { state: s, action: action('hold', { key: spot.faceKey, ms: spot.nudgeUpMs }) };
        }
        return fail(s, 'seat not taken', now);
      }

      case 'sitRetry': {
        const bad = sceneGuard(s, spot, o, now);
        if (bad) return bad;
        s.attempts.seat = 2;
        go(s, 'sitWait', now, spot.seatCapMs);
        return { state: s, action: action('sit') };
      }

      case 'verify': {
        const bad = sceneGuard(s, spot, o, now);
        if (bad) return bad;
        if (o.prompt) {
          s.step = 'done';
          s.stepAt = now;
          s.until = now;
          return { state: s, action: action('done') };
        }
        if (now - s.stepAt >= spot.verifyCapMs) {
          if (s.attempts.nudge === 0) {
            s.attempts.nudge = 1;
            // The face-key hold walks a character off a seat object on open ground before the
            // second interact press: re-press without the hold.
            if (o.seatObject === true) {
              go(s, 'verifyNudge', now, 0);
              return next(s, o, now);
            }
            go(s, 'verifyNudge', now, spot.nudgeUpMs + 150);
            return { state: s, action: action('hold', { key: spot.faceKey, ms: spot.nudgeUpMs }) };
          }
          return fail(s, 'no cast prompt', now);
        }
        s.until = now + 400;
        return { state: s, action: action('wait') };
      }

      case 'verifyNudge': {
        const bad = sceneGuard(s, spot, o, now);
        if (bad) return bad;
        go(s, 'verify', now, spot.verifyCapMs);
        return { state: s, action: action('sit') };
      }

      default:
        return fail(s, 'unknown step ' + s.step, now);
    }
  }

  /** A short human phase for logs and the panel banner. */
  /** @param {any} s */
  function phaseOf(s) {
    if (!s) return 'none';
    if (s.step === 'done') return 'done';
    if (s.step === 'failed') return 'failed';
    return s.step;
  }

  /** True when the planner's state has asked the adapter for a collision-aware route. The
   * adapter reads this flag through the planner, so no host code reads the walk state. */
  /** @param {any} s */
  function wantsRoute(s) {
    return !!(s && s.walk && s.walk.askRoute);
  }

  return { LAST_SEAT, SPOTS, DEFAULT_SPOT, sceneLabel, sceneMapLabel, lastSeatSpot, spotOf, trySpot, planRoute, start, next, phaseOf, wantsRoute };
});
