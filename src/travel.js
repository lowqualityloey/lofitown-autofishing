// @ts-check
/* src/travel.js — headless "return to the fishing spot" planner.
 *
 * The auto-reload repair (result-missing, cast-stall) reloads the page and continues the same run,
 * but the reloaded page lands on the login screen and Play drops the character in Main Town. This
 * module is the pure decision half of walking back to the Vivid Swamp seat; the host adapter in
 * autofish.js reads the page and performs the actions. No DOM, no timers: every transition is
 * driven by an observation and a clock, so the whole route is testable in Node.
 *
 * UMD: browser global AutoFishTravel, CommonJS require('./src/travel.js').
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AutoFishTravel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /**
   * The seat route, calibrated live on 2026-12-05 (docs/LIVE-TESTING.md): Play → World Map →
   * Vivid Swamp tile → ArrowLeft until the player reaches the shoreline → ArrowUp one second →
   * portable seat → CAST!. The primary target is the player's world x, which does not move when
   * the game's zoom changes; the camera target is the default-zoom fallback, and the fixed holds
   * are the last resort when neither the game object nor the stage transform can be read.
   */
  const SPOTS = {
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
    // The repair return spot for any zone: the server puts a reloaded page back in the last zone, at
    // its spawn point, so this route does not open the World Map. It reads the seat the core saved
    // (x, y, zone, facing) and walks there closed-loop on both axes, turns to the saved facing and
    // sits. Live 2026-12-26 (Winter Cottage): seated at (362.46, 609.76), seat `portable-down`,
    // animation `sit_down`, direction `down`, water true. The target is never part of this table:
    // it is passed to start() from the saved record, so a stale or foreign record cannot steer.
    'last-seat': {
      id: 'last-seat',
      dynamic: true,
      zoneLabel: null,                  // no map tile: the game itself loads the saved zone
      label: 'last seat',               // banner copy: "returning to the last seat"
      menuLabel: 'Last seat',
      seatLabel: 'Sit in a portable seat',
      faceKey: 'ArrowDown',             // replaced by the saved seat's own facing key
      walkPxPerMs: 0.09,                // the same live walk speed as the calibrated shoreline spot
      walkStepMs: 350,                  // longest single hold while far from the saved seat
      walkMinMs: 60,                    // shortest hold: ~5 px resolution at 0.09 px/ms
      walkTolPx: 6,                     // close enough to sit on the saved seat
      walkMinMovePx: 0.5,               // a hold that moves less is blocked: water's edge stops a standing character
      walkCapMs: 12000,                 // held ms cap: 1080 px of travel, enough for a 752 px zone
      faceMs: 100,                      // a short hold that turns to the saved facing (~9 px)
      nudgeUpMs: 600,                   // the same stand-and-face hold as the static spot
      stallFps: 8,
      minFps: 30,
      bootCapMs: 20000,
      playCapMs: 15000,
      zoneCapMs: 10000,                 // the reload's own trip back into the saved zone
      seatCapMs: 2500,
      verifyCapMs: 4000,
      budgetMs: 75000,
    },
  };
  const DEFAULT_SPOT = 'vivid-swamp-marlins-rear';
  /** The four facing directions the game reports on the local player, each with its key. */
  const DIR_KEYS = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };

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

  /** A usable frame rate, or null. Untrusted readings never decide a failure. */
  /** @param {number | null | undefined} fps */
  function readFps(fps) {
    return (typeof fps === 'number' && isFinite(fps) && fps >= 0) ? fps : null;
  }

  /** A finite number, or null. @param {any} v */
  function num(v) {
    return (typeof v === 'number' && isFinite(v)) ? v : null;
  }

  /** A saved last seat, or null. It is untrusted data: finite coordinates inside the game's map
   * bounds, a zone slug and an optional known facing are required, anything else is refused. */
  /** @param {any} t */
  function seatTarget(t) {
    if (!t || typeof t !== 'object') return null;
    const x = num(t.x), y = num(t.y);
    const zone = typeof t.zone === 'string' && t.zone ? t.zone : null;
    if (x == null || y == null || !zone) return null;
    if (x < 0 || y < 0 || x > 4000 || y > 4000) return null;
    const direction = typeof t.direction === 'string' && DIR_KEYS[t.direction] ? t.direction : null;
    return { x: x, y: y, zone: zone, direction: direction };
  }

  /** The stand-and-face key: a dynamic last-seat route turns to its saved facing, a static spot
   * uses its calibrated shoreline key. */
  /** @param {any} spot @param {any} s */
  function faceKeyFor(spot, s) {
    if (spot && spot.dynamic && s && s.target && s.target.direction && DIR_KEYS[s.target.direction]) {
      return DIR_KEYS[s.target.direction];
    }
    return spot ? spot.faceKey : null;
  }

  /** The wording for a starved frame loop: the seat was never out of reach (live 2026-12-07). */
  /** @param {number} fps */
  function stallReason(fps) {
    return 'the game is barely rendering (' + Math.round(fps) + ' fps)';
  }

  /**
   * A fresh route. `now` and every later clock are the same millisecond clock. `target` is the
   * saved last seat ({x, y, zone, direction}) for the dynamic `last-seat` spot and is ignored by
   * the static spots.
   * @param {string | null | undefined} spotId
   * @param {number} now
   * @param {any} [target]
   */
  function start(spotId, now, target) {
    const spot = spotOf(spotId);
    /** @type {any} */
    const s = {
      spot: spot.id,
      step: 'boot',          // boot|play|map|mapWait|zoneWait|walkLeft|walkUp|locate|seatWalk|seatFace|sit|sitWait|sitRetry|verify|verifyNudge|done|failed
      startedAt: now,
      deadline: now + spot.budgetMs,
      stepAt: now,
      until: now,            // no action is due before this
      reason: null,
      attempts: { map: 0, seat: 0, nudge: 0 },
      walk: { leftMs: 0, fixed: 0, slow: 0, ms: 0, axis: null, from: null, stuck: { x: 0, y: 0 }, blocked: { x: false, y: false } },
      lastAction: null,
      actions: 0,
    };
    if (spot.dynamic) {
      const tgt = seatTarget(target);
      if (!tgt) {
        s.step = 'failed';
        s.reason = 'no saved seat';
        return s;
      }
      s.target = tgt;
    }
    return s;
  }

  /**
   * One planning tick. Pure: it only reads `state` and `obs` and mutates `state`.
   *
   * Observations the adapter provides:
   *   playVisible, hud, mapOpen, cameraLeft (number | null), playerX (number | null),
   *   playerY (number | null), facing (the local player's direction: up|down|left|right|null),
   *   zone (the active scene key, e.g. winter-cottage, or null), seated, prompt,
   *   fps (number | null — the game's own frame rate, so a stalled page is not blamed on the walk)
   *
   * Actions it can return:
   *   clickPlay | clickMap | clickZone | sit | hold {key, ms} | wait | done | fail {reason}
   *
   * @param {any} state
   * @param {{playVisible?: boolean, hud?: boolean, mapOpen?: boolean, cameraLeft?: number | null, playerX?: number | null, playerY?: number | null, facing?: string | null, zone?: string | null, seated?: boolean, prompt?: boolean, fps?: number | null}} obs
   * @param {number} now
   * @returns {{state: any, action: any}}
   */
  function next(state, obs, now) {
    const s = state;
    const spot = spotOf(s.spot);
    const o = obs || {};
    if (s.step === 'done' || s.step === 'failed') return { state: s, action: null };
    if (now > s.deadline) return fail(s, 'budget', now);
    if (now < s.until) return { state: s, action: action('wait') };

    switch (s.step) {
      case 'boot':
        if (o.hud) {
          if (spot.dynamic) {
            go(s, 'locate', now, 0);
            return { state: s, action: action('wait') };
          }
          s.attempts.map = 1;
          go(s, 'mapWait', now, spot.mapCapMs);
          return { state: s, action: action('clickMap') };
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
          if (spot.dynamic) {
            go(s, 'locate', now, 0);
            return { state: s, action: action('wait') };
          }
          s.attempts.map = 1;
          go(s, 'mapWait', now, spot.mapCapMs);
          return { state: s, action: action('clickMap') };
        }
        if (now - s.stepAt > spot.playCapMs) return fail(s, 'play did not enter town', now);
        s.until = now + 500;
        return { state: s, action: action('wait') };

      case 'mapWait':
        if (o.mapOpen) {
          // The map is up. The zone tile is clicked once; the next state waits for it to close.
          go(s, 'zoneWait', now, spot.zoneCapMs);
          return { state: s, action: action('clickZone') };
        }
        if (s.attempts.map < 2) {
          s.attempts.map++;
          go(s, 'mapWait', now, spot.mapCapMs);
          return { state: s, action: action('clickMap') };
        }
        return fail(s, 'map did not open', now);

      case 'zoneWait':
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

      case 'locate': {
        // The reloaded game returns to the saved zone by itself; wait until that zone and the
        // player position are readable, then start the closed-loop walk. A zone that never matches
        // is named (the saved seat is in another zone), never guessed around.
        if (o.seated) {
          go(s, 'verify', now, 400);
          return { state: s, action: action('wait') };
        }
        const tgt = s.target;
        const zone = typeof o.zone === 'string' && o.zone ? o.zone : null;
        const px = num(o.playerX), py = num(o.playerY);
        if (zone === tgt.zone && px != null && py != null) {
          go(s, 'seatWalk', now, 0);
          // fall through to the first walk action on the same tick
        } else if (now - s.stepAt > spot.zoneCapMs) {
          if (!zone) return fail(s, 'zone did not load', now);
          if (zone !== tgt.zone) return fail(s, 'not in the saved zone (' + tgt.zone + ')', now);
          return fail(s, 'no player position', now);
        } else {
          s.until = now + 400;
          return { state: s, action: action('wait') };
        }
      }
      // eslint-disable-next-line no-fallthrough
      case 'seatWalk': {
        if (o.seated) {
          go(s, 'verify', now, 400);
          return { state: s, action: action('wait') };
        }
        const tgt = s.target;
        const px = num(o.playerX), py = num(o.playerY);
        if (px == null || py == null) return fail(s, 'no player position', now);
        const wk = s.walk;
        // Progress check for the previous hold: a hold that moved the character less than
        // walkMinMovePx on its axis hit something. Live 2026-12-26 (Winter Cottage): the water's
        // edge stopped the standing character at y 586.9, 23 px short of the seated position
        // (362.5, 609.8). Each axis keeps its own blocked count: two stalled holds on one axis mark
        // that axis blocked, and a moving hold resets only that axis.
        if (wk.axis) {
          const moved = wk.axis === 'x' ? Math.abs(px - wk.from.x) : Math.abs(py - wk.from.y);
          if (moved < spot.walkMinMovePx) {
            if (++wk.stuck[wk.axis] >= 2) wk.blocked[wk.axis] = true;
          } else {
            wk.stuck[wk.axis] = 0;
          }
          wk.axis = null;
        }
        const dx = tgt.x - px, dy = tgt.y - py;
        const adx = Math.abs(dx), ady = Math.abs(dy);
        const tol = spot.walkTolPx;
        const faceY = tgt.direction === 'up' || tgt.direction === 'down';
        const faceX = tgt.direction === 'left' || tgt.direction === 'right';
        // Only the saved-facing axis may stop short (the standing character cannot step onto the
        // water, so the shore holds it short of the saved seat). A blocked across-facing axis
        // means the seat column itself is walled off: fail instead of sitting well off the seat.
        const xShort = adx > tol && wk.blocked.x && faceX;
        const yShort = ady > tol && wk.blocked.y && faceY;
        const aligned = (adx <= tol || xShort) && (ady <= tol || yShort);
        if (aligned) {
          // At the saved seat: turn to the saved facing with one short hold, then sit. A facing
          // already matching the saved direction needs no hold at all.
          const facing = typeof o.facing === 'string' ? o.facing : null;
          const fk = faceKeyFor(spot, s);
          if (fk && tgt.direction && facing && facing !== tgt.direction) {
            go(s, 'seatFace', now, spot.faceMs + 150);
            return { state: s, action: action('hold', { key: fk, ms: spot.faceMs }) };
          }
          go(s, 'sitWait', now, spot.seatCapMs);
          return { state: s, action: action('sit') };
        }
        if ((adx > tol && wk.blocked.x && !faceX) || (ady > tol && wk.blocked.y && !faceY)) {
          return fail(s, 'the saved seat is out of reach', now);
        }
        // Same stall bail as the calibrated walk: a page that cannot render cannot walk.
        const fps = readFps(o.fps);
        if (fps != null && fps < spot.stallFps) {
          if (++wk.slow >= 2) return fail(s, stallReason(fps), now);
          s.until = now + 500;
          return { state: s, action: action('wait') };
        }
        wk.slow = 0;
        if (wk.ms >= spot.walkCapMs) {
          return fail(s, fps != null && fps < spot.minFps ? stallReason(fps) : 'did not reach the saved seat', now);
        }
        // One axis per tick. Align across the saved facing first (walk x when the seat faces
        // up/down), so the final approach runs along the saved facing and the water's edge is met
        // on the saved column: the walkable shoreline is not level. Without a saved facing, walk
        // the longer remaining axis first. The hold is scaled to the remaining distance and
        // clamped (60-350 ms) so the closed loop cannot overshoot the seat.
        const canX = !wk.blocked.x && adx > tol;
        const canY = !wk.blocked.y && ady > tol;
        let alongX;
        if (canX && canY) alongX = faceY ? true : faceX ? false : adx >= ady;
        else alongX = canX;
        const rem = alongX ? adx : ady;
        const key = alongX ? (dx > 0 ? 'ArrowRight' : 'ArrowLeft') : (dy > 0 ? 'ArrowDown' : 'ArrowUp');
        const ms = Math.max(spot.walkMinMs, Math.min(spot.walkStepMs, Math.round(rem / spot.walkPxPerMs)));
        wk.ms += ms;
        wk.axis = alongX ? 'x' : 'y';
        wk.from = { x: px, y: py };
        s.until = now + ms + 110;
        return { state: s, action: action('hold', { key: key, ms: ms }) };
      }

      case 'seatFace':
        // The facing hold has finished: one seat click, then wait for the game to seat it.
        go(s, 'sitWait', now, spot.seatCapMs);
        return { state: s, action: action('sit') };

      case 'walkUp':
        // The ArrowUp hold has finished: one seat click, then wait for the game to seat it.
        go(s, 'sitWait', now, spot.seatCapMs);
        return { state: s, action: action('sit') };

      case 'sitWait':
        if (o.seated) {
          go(s, 'verify', now, 400);
          return { state: s, action: action('wait') };
        }
        if (s.attempts.seat === 0) {
          // One nudge: stand, face the water, sit again. The 600 ms hold is the shortest live tap
          // that both stands a seated character and sets sit_up; shorter holds leave it sit_right,
          // where the seat reads as taken but CAST! never appears.
          s.attempts.seat = 1;
          go(s, 'sitRetry', now, spot.nudgeUpMs + 150);
          return { state: s, action: action('hold', { key: faceKeyFor(spot, s), ms: spot.nudgeUpMs }) };
        }
        return fail(s, 'seat not taken', now);

      case 'sitRetry':
        s.attempts.seat = 2;
        go(s, 'sitWait', now, spot.seatCapMs);
        return { state: s, action: action('sit') };

      case 'verify':
        if (o.prompt) {
          s.step = 'done';
          s.stepAt = now;
          s.until = now;
          return { state: s, action: action('done') };
        }
        if (now - s.stepAt >= spot.verifyCapMs) {
          if (s.attempts.nudge === 0) {
            s.attempts.nudge = 1;
            go(s, 'verifyNudge', now, spot.nudgeUpMs + 150);
            return { state: s, action: action('hold', { key: faceKeyFor(spot, s), ms: spot.nudgeUpMs }) };
          }
          return fail(s, 'no cast prompt', now);
        }
        s.until = now + 400;
        return { state: s, action: action('wait') };

      case 'verifyNudge':
        go(s, 'verify', now, spot.verifyCapMs);
        return { state: s, action: action('sit') };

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

  return { SPOTS, DEFAULT_SPOT, spotOf, trySpot, start, next, phaseOf };
});
