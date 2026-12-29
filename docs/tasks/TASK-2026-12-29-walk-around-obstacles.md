# TASK-2026-12-29 — Return walk around obstacles; stool seats sat with the game's interact key; dry seats never saved (L2)

- **Task ID**: `TASK-2026-12-29-walk-around-obstacles`
- **Task Record**: `docs/tasks/TASK-2026-12-29-walk-around-obstacles.md`
- **Status**: **IMPLEMENTED, CHECKS PASS, LIVE-VERIFIED IN ASIDE — unreleased candidate on 3.9.136; no version bump, commit, tag, release or publish.** Live check on build 1,543,112 / `bc85769e…`: see §6. The seat-path hardening added after the live check (build 1,546,204 / `5d30744e…`) is covered by planner and VM tests only.
- **Ceremony Level**: 2 (Controlled) — return-walk routing in `src/travel.js`, adapter actions and last-seat capture in `autofish.js`, tests and docs.
- **Specification**: `docs/specs/2026-12-29-walk-around-obstacles.md`
- **Work Type**: Bug Fix / Code Work
- **TDD Enforcement Mode**: disabled (project convention; planner tests, adapter VM tests and the live check cover the behavior)
- **Execution Scope**: `src/travel.js`, `autofish.js`, `tests/travel-route.test.js` (new), `tests/last-seat.test.js`, `dist/autofish.user.js`, `docs/specs/2026-12-29-walk-around-obstacles.md`, `docs/tasks/TASK-2026-12-29-walk-around-obstacles.md`, `docs/README.md`, `AUTOFISH.md`, `docs/STATE.md`; no version bump, commit, tag, release or publish.
- **Execution State**: code, tests and docs done on 2026-12-29; unreleased candidate on 3.9.136; live check in Aside done 2026-12-29 on build 1,543,112 / `bc85769e…` (see §6); seat-path hardening after it (build 1,546,204 / `5d30744e…`) is covered by planner/VM tests only.
- **Mapped `pk:tasks` Status**: implemented — local working tree, checks pass, live-verified in Aside
- **Active Task Pointer**: `TASK-2026-12-29-walk-around-obstacles` (unreleased candidate on 3.9.136)
- **Owner / Current Actor**: `Buffy`
- **Start Time**: 2026-12-29 15:00 NZDT (2026-12-29 02:00 UTC)
- **Owner instruction (2026-12-29)**: the reload return to the last seat in Fishing Pier (536.5, 733) must walk around obstacles and reach the seat using only game controls (no teleport).

## 1. Objective

Make the reload return to the last fishing seat in Fishing Pier reach the saved seat (536.5, 733) around the pier obstacles, sit on the stool seat the game registers there, and stop a dry seat from overwriting the stored last fishing seat.

## 2. In Scope

1. **Collision-aware route (`src/travel.js`)**: `planRoute(from, to, canStep, opts)` grid BFS over the game's collision resolve, `goalReach` (the dynamic spot's `seatTryPx`, 20 px) so a seat the body cannot stand on ends at the nearest reachable cell centre, search box widened to the scene `mapBounds`.
2. **Route follower (`src/travel.js`)**: `walkRoute` state walks the waypoints; after a hold that moved < 0.75 px the next hold tries the other axis toward the waypoint; 2 stuck holds with no other axis open request a fresh route (bounded by `routeReroutes: 3`) or fail `did not reach the last seat`; `walk.leftMs = 0` when `walkSeat` accepts a route (the detour gets its own `walkCapMs`; `budgetMs` and `routeReroutes` still bound it); `Travel.wantsRoute(state)` exposes the route request.
3. **Adapter (`autofish.js`)**: `F.walkRoute(targetX, targetY, { goalReach })` plans with `collisionWorld.resolveMovement` and `mapBounds`; `travelObserve` plans only when `Travel.wantsRoute(st)` (dynamic spot, `goalReach` = `seatTryPx`) and reports `seatObject` when `travelSeatAt(spot)` finds a seat object; `travelSeatAt(spot)` finds a registered seat object in `game.seats` whose seated position is within 2 px of the saved target, picks a seat that matches the saved facing (`seat.direction`) when one exists, skips seats another player occupies (the local player's own seat still matches by `currentSeatId` or by sitting on the anchor with the seat's seated animation), and returns null when the current scene differs from the saved seat's scene; the `sit` action presses the game's interact key once (`travelInteract`: `e` keydown/keyup) for that seat object and keeps the `Sit in a portable seat` button otherwise. For a seat object the planner skips the face-key nudge hold in `sitWait` and `verify` (`sitRetry`/`verifyNudge` re-press interact only), so a missed interact cannot walk the character off a seat on open ground.
4. **Last-seat capture (`autofish.js`)**: `F.seatSnapshot()` requires `seatWater() === true` or `facePrompt() === true`; a dry seat returns null and never overwrites the stored last fishing seat.
5. **Tests**: new `tests/travel-route.test.js` (13 tests: planner, goalReach, bounds, follower, reroutes, stool-corner other-axis, adapter VM with `F.walkRoute`/`travelObserve`, stool goalReach/map bounds, budget reset, `Travel.wantsRoute`); `tests/last-seat.test.js` (29 tests; snapshot test covers the dry-seat rejection and the water/prompt acceptance; 4 seat-path tests run the code: `travelSeatAt`/`travelInteract` facing-first pick, occupied skip and own-seat match; the `F.travelStep` sit branch and retry path end to end for a seat object on open ground through the real `travelObserve` + `Travel.next` + `travelSeatAt` + `travelInteract` (3 interact presses, no hold, `sitRetry`/`verifyNudge` ran, done at the CAST prompt); the portable-chair sit branch end to end (button clicks, 2 face-key holds); and planner runs with `seatObject` true/false incl. the `seat not taken` failure).
6. **Docs/build**: rebuild `dist/autofish.user.js`; spec, this task record, docs index, `AUTOFISH.md`, `docs/STATE.md`.

## 3. Explicit Non-Goals

- Changing the fixed Vivid Swamp route or the reload/continuation guards.
- Reading a player-rebound interact keybind, or obstacle routing for other actions.
- Changing the 3.9.136 version/release status.
- Commit, push, merge, tag, release or publish.

## 4. Acceptance Criteria

See `docs/specs/2026-12-29-walk-around-obstacles.md` AC-01 to AC-06.

## 5. Verification Plan

- Focused: `node --test tests/travel-route.test.js tests/last-seat.test.js tests/travel-finish.test.js tests/blind-recovery.test.js tests/panel.test.js tests/panel-render.test.js tests/perf.test.js`.
- Typecheck: `node node_modules/typescript/bin/tsc --noEmit` in the LF copy (`af-head`).
- Build: `node build-userscript.js`; `node --check dist/autofish.user.js`.
- Full suite: `node --test`; docs: `node --test tests/docs.test.js`.
- Live: install the rebuilt script in Aside's Tampermonkey, reload the game tab, click Continue Flow, check the character walks to the saved seat in Fishing Pier, sits on the stool seat with the CAST prompt, and the run keeps fishing.

## 6. Evidence & Results

- **Implementation (2026-12-29, unreleased candidate on 3.9.136; no commit/tag/release/publish)**:
  - `src/travel.js`: `planRoute`; `walkRoute` step in `next()`; `walkSeat` accept block resets `s.walk.leftMs = 0`; `lastSeatSpot` adds `routeCell: 6`, `routeTol: 6`, `routeReroutes: 3`; `wantsRoute(state)` exported.
  - `autofish.js`: `F.walkRoute` (`goalReach`, `mapBounds`), `travelObserve` route request via `Travel.wantsRoute`, `travelSeatAt`, `travelInteract`, `sit` action seat-object branch, `F.seatSnapshot` water/prompt requirement.
  - Tests: `tests/travel-route.test.js` (new, 13 tests); `tests/last-seat.test.js` (29 tests, snapshot test extended).
  - Seat-path hardening (2026-12-29, after the live check; build 1,546,204 / `5d30744e…`): `travelSeatAt` facing-first pick, occupied-seat skip, own-seat match (seat id, or seat anchor with the seated animation facing the seat direction), scene check (a seat in another scene never matches the saved seat); `travelObserve` `seatObject`; `sitWait`/`verify` skip the face-key hold for a seat object (`sitRetry`/`verifyNudge` re-press interact directly); `tests/last-seat.test.js` runs `travelSeatAt`, the `F.travelStep` sit branch and the retry/verify-nudge path instead of matching source text.
- **Focused (LF copy, 2026-12-29, after the seat-path hardening)**: `node --test tests/travel-route.test.js tests/last-seat.test.js tests/travel-finish.test.js tests/blind-recovery.test.js tests/panel.test.js tests/panel-render.test.js tests/perf.test.js` → **376/376** (earlier pre-hardening run 373/373).
- **Typecheck**: `node node_modules/typescript/bin/tsc --noEmit` exit 0 (also after the hardening).
- **Build**: `node build-userscript.js` → **1,546,204 bytes / `5d30744e8cda29aea5aae12b4609a91d73692afdb6b48624bbda898dbffdb49b`** (seat-path hardening; the live-checked build was 1,543,112 / `bc85769e8f3be58310e82fab2e63b78a934898fa456255ed60e344544c95fa88`); `node --check dist/autofish.user.js` passes.
- **Full suite (LF copy, 2026-12-29, after the seat-path hardening)**: `node --test` → **1339 (1338 passed, 1 skipped)**; `node --test tests/docs.test.js` → **4/4**.
- **Live check (Aside, profile `nepchur`, Fishing Pier, 2026-12-29; live-checked build 1,543,112 / `bc85769e…` reinstalled in Tampermonkey; re-installation diff showed `wantsRoute` and the `travelObserve` line) — PASS**:
  - **Earlier failures (16:30 and 16:51 NZ, earlier builds)**: the 16:30 walk failed `did not reach the last seat` at (549, 682.39), 12 px before the waypoint (561, 681), because the detour shared the straight-walk hold budget. With `s.walk.leftMs = 0` (16:51 run, build 1,539,025 / `0c72f519…`) the 120-cell route completed to the stand point (537.76, 721.59), but the portable chair sat the character there, in front of the stool, where the fishing ray hits the stool: `no cast prompt` at 16:52:43.6 (el 62,216 ms, 52 actions); `F.faceSeat` then re-sat the portable chair at (500.8, 685.87) facing left and the dry seat overwrote `autofish.lastseat.v1:nepchur` to (500.8, 685.9, ArrowLeft) at 16:52:57.6.
  - **17:17–17:18 NZ (build 1,542,800 / `4198995b…`)**: reload → Ask prompt ("Flow was interrupted by a reload with 2 min and 2 catches (the game tab was hidden before the reload)") → Continue Flow → banner `page reloaded externally · run continued · returning to the last seat in Fishing Pier` → travel `done` (54,441 ms, 47 actions): route holds 17:18:08–12 → `sitWait` sit at 17:18:13 with event `travel sit seat { x: 536.5, y: 733, dir: 'down' }` → `verify` 17:18:16–17 → `done`; probe deep 17:18:23: pos (536.45, 733), anim `sit_down`, seat `x536y728`, scene `fishing`. Run continued: 17:21 panel RUNNING, CATCHES 4 (2 → 4), PRESSES 10, Flounder 1.28 kg 5:20 pm; stored last seat stayed (536.5, 733, ArrowDown). The continued run then fished on the stool for 10 minutes (CATCHES 22, PRESSES 100 at 17:31).
  - **17:32–17:35 NZ (live-checked build 1,543,112 / `bc85769e…`)**: reload (tab hidden before the reload; hidden pause 5:31 pm) → Ask prompt ("…with 16 min and 22 catches…") → Continue Flow (17:32:42) → banner `returning to the last seat in Fishing Pier` → route walk at 17:33:23 at (229.92, 588.41) → travel `done` at ≈17:33:37 (56,110 ms, 52 actions; the 17:33:23.600 record shows elapsed 43,130 ms); probe deep 17:34:23: pos (536.45, 733), anim `sit_down`, seat `x536y728`, scene `fishing`; 17:35 panel RUNNING, CATCHES 23 (22 → 23; Salmon 12.5 kg 5:33 pm), PRESSES 5, TODAY 5h 58. The probe's own events overwrote the final record's `events` ring, so this run's sit is evidenced by the probe `travel` state, the deep state and the panel; the core `travel sit seat` event is in the 17:17 record.
  - **Limits**: the seat-object interact path was verified live on the Fishing Pier stool on build 1,543,112 / `bc85769e…`; the portable-chair button path was not re-run live in this pass (it passed live on 2026-12-27/29 in Winter Cottage and Vivid Swamp). The dry-seat snapshot rejection is covered by the VM test only (no live run sat dry after the fix). The interact key is the game default `e`; a rebound keybind is not read. The core `F.faceSeat` path after a travel failure was not re-run live after the snapshot fix. Seat-path hardening after the live check (facing-first seat pick, occupied-seat skip, no face-key hold for seat objects; build 1,546,204 / `5d30744e…`) is covered by planner and VM tests only: a seat object on open ground with a missed interact was not exercised live, and the new build was not reinstalled or re-run in Aside. A seat occupied by another player falls back to the portable chair button; own-seat detection uses `currentSeatId` equal to the `game.seats` key or the local player's seated animation facing the seat direction with the player's position within 2 px of the seat anchor while `currentSeatId` is set.
- **Cleanup (2026-12-29 17:55–18:15 NZ)**: Tampermonkey `AF probe (temp)` removed; a temporary clean userscript removed `autofish.afprobe.v1` and `autofish.af` from the page localStorage at load and was then removed from Tampermonkey (only `lofi.town AutoFish 3.9.136` remains); the local server on 127.0.0.1:8899 stopped; the `afcdp` and `af-head` temp folders deleted; the extra Aside tabs closed. The cleanup reload came after the tab had been hidden past the panel's 2-minute hidden stop, so the run ended there (Diagnostics: 'Last run 44 min · 46/47 caught · the tab was hidden') instead of offering Continue Flow; the game page was refreshed/reconnected and left in Fishing Pier with the panel idle and the saved last seat (536.5, 733, ArrowDown) kept. The on-disk localStorage leveldb was last flushed at 17:54, so the probe-key removal could not be re-read from disk after it ran.
- **Environment note**: the project worktree on Windows has CRLF working-tree files (`core.autocrlf=true`) and no `node_modules`; source-slicing tests that search for LF strings fail there even on unmodified `HEAD`. Tests and typecheck were run in a temporary LF copy of `HEAD` with this task's changed files copied in and `npm ci` installed there (all files here are LF in the git index).

## 7. Limits

- The evidence comes from the probe's localStorage records (dumped from Aside's leveldb after the page flushed), UIA panel text and screenshots; no JS console or CDP in the game tab.
- The live run in Aside continues the same Flow run; reload continuation depends on the panel's Ask prompt and a click on Continue Flow.
- The probe userscript used for the live records is a temporary local test tool and is removed after the checks.
