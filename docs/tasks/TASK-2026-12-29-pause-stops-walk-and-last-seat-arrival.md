# TASK-2026-12-29 — Pause stops the return walk; settle window and seat try radius for the last-seat return (L2)

- **Task ID**: `TASK-2026-12-29-pause-stops-walk-and-last-seat-arrival`
- **Task Record**: `docs/tasks/TASK-2026-12-29-pause-stops-walk-and-last-seat-arrival.md`
- **Status**: **IMPLEMENTED, CHECKS PASS, LIVE-VERIFIED IN ASIDE WITH LIMITS — unreleased candidate on 3.9.136; no version bump, commit, tag, release or publish.** Live check: see §6.
- **Ceremony Level**: 2 (Controlled) — session control in `panel.js` and `autofish.js`, return-walk arrival rule in `src/travel.js`, tests, docs and a live check in Aside.
- **Specification**: `docs/specs/2026-12-29-pause-stops-walk-and-last-seat-arrival.md`
- **Work Type**: Bug Fix / Code Work
- **TDD Enforcement Mode**: disabled (project convention; planner tests and panel VM/jsdom tests cover the behavior)
- **Execution Scope**: `panel.js`, `autofish.js`, `src/travel.js`, `tests/last-seat.test.js`, `tests/travel-finish.test.js`, `tests/blind-recovery.test.js`, `tests/panel-render.test.js`, `dist/autofish.user.js`, `docs/specs/2026-12-29-pause-stops-walk-and-last-seat-arrival.md`, `docs/tasks/TASK-2026-12-29-pause-stops-walk-and-last-seat-arrival.md`, `docs/README.md`, `AUTOFISH.md`, `docs/STATE.md`; no version bump, commit, tag, release or publish.
- **Execution State**: code, tests and docs done on 2026-12-29; unreleased candidate on 3.9.136 (base commit `828513b`); live check in Aside done 2026-12-29 with limits (see §6).
- **Mapped `pk:tasks` Status**: implemented — local working tree, checks pass, live-verified in Aside with limits
- **Active Task Pointer**: `TASK-2026-12-29-pause-stops-walk-and-last-seat-arrival` (unreleased candidate)
- **Owner / Current Actor**: `Buffy`
- **Start Time**: 2026-12-29 12:00 NZDT (2026-12-28 23:00 UTC)
- **Owner instruction (2026-12-29)**: "investigate im playing on aside you can agentic control on it, why it fails to automatic return seat, review the behavior and what can you improve it. also i notice when i itry to control my own even when i pause it why it auto walks somehow that something that i control. review the behavior of my system pk:plan" — follow-up: "Yes, use Aside for live checks. Implement the fixes we planned for the pause auto-walk and the last-seat return, then test them live in Aside when the run is OK to reload."

## 1. Objective

Stop the bot from walking the character while the player has paused the panel, and make the last-seat return tolerate holds dropped while the room settles and try the portable seat when a wall blocks the walk close to the saved seat, instead of failing and losing the run.

## 2. In Scope

1. **Pause stops the walk (`autofish.js`, `panel.js`)**: `F.pause()` cancels an active return walk with reason `paused` (`travelRelease` sends the held keyup at once); `RUNNERS.pauseCore` cancels a queued soft repair and remembers the active spot; `RUNNERS.resumeCore` re-arms that spot once unless the character is seated; `travelMayStep(state)` gates `tickOnce()` so `idle`, `cooldown`, user pause and focus hold never step (and cancel) the walk; `startCore`/`stopCore` clear the stored walk.
2. **No repair reload under a hold (`panel.js`)**: `softRepairTick()` cancels the queued repair when the phase is `idle`, `cooldown`, `waiting`, or `paused` with reason `user` or `focus`.
3. **Clean walk records (`autofish.js`)**: `travelCancel('paused')` keeps no `F.lastTravel`; `F.start()` clears `F.lastTravel`.
4. **Last-seat arrival (`src/travel.js`)**: `lastSeatSpot` adds `walkSettleMs: 4000` and `seatTryPx: 20`. In `walkSeat`, a hold that moved less than 0.75 px is not counted as a wall until the character has moved once (`walk.moved`) or the settle window has passed. When no axis is usable (`!axis`), the route clicks the seat and continues to `sitWait`/`verify` if both `crossErr` and `faceErr` are within `seatTryPx`; otherwise it fails `did not reach the last seat`. The cross axis is still walked first and the facing axis walks before the sit while it is usable.
5. **Tests**: planner tests for the settle window (retry, then reach the saved seat), the seat try radius (3 px, 7 px, the live 8.4 px across + 13.5 px short case and 13.5 px short on the facing axis sit; 21 px across or 21 px facing fails) and the blocked-cross order; `travel-finish` tests for the paused cancel record and the `F.pause`/`F.start` source contracts; `blind-recovery` tests for the soft ladder under a user/focus pause and the pause/resume runners; `last-seat` VM test for `travelMayStep`/`holdPausedReturn`/`rearmPausedReturn` with `armReturnSpot`; real-panel jsdom test that Pause stops an active walk and Resume arms it again (and the existing starved-walk test now starts a running session because travel is no longer stepped in idle).
6. **Docs/build**: rebuild `dist/autofish.user.js`; spec, this task record, docs index, `AUTOFISH.md`, `docs/STATE.md`.

## 3. Explicit Non-Goals

- Changing the strict cross-axis rule beyond the seat try radius (20 px), lowering the 3-hold blocked rule, or changing the fixed Vivid Swamp route.
- Re-arming a walk after Stop or after a guard pause other than the user pause taken during the walk.
- Changing reload guards, repair breaker, receipts, Discord presence, or the 3.9.136 version/release status.
- Commit, push, merge, tag, release or publish.

## 4. Acceptance Criteria

See `docs/specs/2026-12-29-pause-stops-walk-and-last-seat-arrival.md` AC-01 to AC-06.

## 5. Verification Plan

- Focused: `node --test tests/last-seat.test.js tests/travel-finish.test.js tests/blind-recovery.test.js tests/panel.test.js tests/panel-render.test.js tests/travel.test.js tests/travel-visibility.test.js tests/session.test.js tests/watchdog.test.js`.
- Typecheck: `node node_modules/typescript/bin/tsc --noEmit`.
- Build: `node build-userscript.js`; two builds identical; `node --check dist/autofish.user.js`.
- Full suite: `node --test`; docs: `node --test tests/docs.test.js`.
- Live: install the rebuilt script in Aside's Tampermonkey, reload the game tab when the run allows it, then pause during the return walk and check the character stops and Resume re-arms it.

## 6. Evidence & Results

- **Implementation (2026-12-29, unreleased candidate on 3.9.136; no commit/tag/release/publish)**:
  - `src/travel.js`: `lastSeatSpot` adds `walkSettleMs: 4000` and `seatTryPx: 20`; `walkSeat` walk state adds `moved`; a no-move hold increments `stuckX`/`stuckY` only after the character has moved once or `now - stepAt >= walkSettleMs`; when `!axis`, the route clicks the seat if `crossErr <= seatTryPx && faceErr <= seatTryPx`, else fails `did not reach the last seat`.
  - `autofish.js`: `F.pause()` cancels an active walk with `paused`; `travelCancel()` clears `F.lastTravel` for reason `paused`; `F.start()` clears `F.lastTravel`.
  - `panel.js`: `pausedReturn` + `travelMayStep` + `holdPausedReturn` + `rearmPausedReturn` before `armReturnSpot`; `RUNNERS.pauseCore` cancels the soft repair, holds the active spot and cancels the walk, then pauses the core; `RUNNERS.resumeCore` re-arms the held spot inside its own try/catch before resuming (a re-arm error cannot keep the core paused); `startCore`/`stopCore` clear `pausedReturn`; `softRepairTick` cancels on idle/cooldown/waiting/user/focus pause; `tickOnce` steps travel only when `travelMayStep(state)` and otherwise cancels an armed route without a failure banner.
  - Tests: `tests/last-seat.test.js` (settle window and seat try radius: 3 px, 7 px, 8.4 across + 13.5 short and 13.5 px facing short sit; 21 px across and 21 px facing fail; blocked-cross order; new settle-then-reach test; new 1 s panel-cadence blocked-geometry test; new pause/resume helper test), `tests/travel-finish.test.js` (+2), `tests/blind-recovery.test.js` (+1 and runner checks), `tests/panel-render.test.js` (+1 real-panel Pause/Resume walk test; starved-walk test starts a running session).
- **Focused (LF test copy, 2026-12-29)**: `node --test tests/last-seat.test.js tests/travel-finish.test.js tests/blind-recovery.test.js tests/panel.test.js tests/panel-render.test.js tests/travel.test.js tests/travel-visibility.test.js tests/session.test.js tests/watchdog.test.js` → **416 tests, 416 passed, 0 failed**.
- **Typecheck**: `node node_modules/typescript/bin/tsc --noEmit` exit 0.
- **Build**: `node build-userscript.js` → **1,515,193 bytes / `9dce72e2eeb64612f3363727c1fb4be5073000f5306838b3762fb4c05c4ee4f4`**; two builds identical; `node --check dist/autofish.user.js` passes. The live check below ran on the earlier build of the same candidate, 1,515,021 / `9b789af1…`; the final build adds only the `resumeCore` try/catch and comment edits in `panel.js` and the new planner test (tests are not bundled) and was not re-installed for a second live pass.
- **Full suite (LF test copy, 2026-12-29)**: `node --test` → **1315 tests, 1314 passed, 1 skipped, 0 failed**; `node --test tests/docs.test.js` 4/4; `node node_modules/typescript/bin/tsc --noEmit` exit 0.
- **Live check (Aside, profile `nepchur`, 2026-12-29, candidate build 1,515,021 / `9b789af1…` reinstalled in Tampermonkey; re-installation diff showed `walkSettleMs`, `seatTryPx`, `walk.moved`) — PASS WITH LIMITS**:
  - **Failure before the rebuilt fix (12:29 NZ)**: reload 12:29:34 → Ask (55 min, 88 catches) → Continue Flow → `returning to the last seat in Winter Cottage` → failed in seconds, `did not reach the last seat` at player (391, 596) vs saved seat (382.6, 609.5): 8.4 px across, 13.5 px short, three no-move holds on each axis; the room had only just loaded after Play. A manual click on the game's `Sit in a portable seat` button seated the character at (391, 596) and the CAST prompt appeared (`seat portable-down · sit_down · cam 149`); the run paused `no-catch` and auto-resumed at 12:49:26, fishing from that seat (88 → 99 catches; one Diagnostics sample 8 of 9 caught); the stored seat followed to (390.7, 596.3) at 12:48:05 and (392.6, 596.3) at 12:57:42.
  - **Return after reload (12:57)**: Browser Reload 12:57:23 (`reloads` + `external`, continued) → Ask prompt (1h 03, 97 catches) → Continue Flow → banner `page reloaded externally · run continued · returning to the last seat in Winter Cottage` → `back at the last seat in Winter Cottage · fishing`; character seated on the portable seat with the rod cast, panel RUNNING, 97 catches. Before this reload the saved seat was (390.7, 596.3) (12:48:05); after the sit the saved seat was (392.6, 596.3) (12:57:42).
  - **Pause stops the walk, Resume re-arms (12:58–12:59)**: Browser Reload 12:58:25 (`external`, continued) → Ask prompt → Continue Flow → Pause clicked right after; receipt `events`: reload 12:58:25 → pause `user` 12:58:43 → resume 12:59:21 (38,544 ms paused). Panel PAUSED `paused 12:58 pm · you paused it · press Resume`; character stood at the login position, no rod, portable seat unused for the whole pause (screenshots at 12:58:43 and ~20 s later); no failure banner. Resume → banner `resumed — returning to the last seat in Winter Cottage` → character sat on the portable seat, rod cast, catching resumed: catches 98 → 99 (Secret Devil's Hole Pupfish, 12:59 pm), panel RUNNING.
  - **Limits**: the login position before the 12:57 return was not read, and the seated record afterwards (392.6, 596.3) is 1.9 px across from the saved target (390.7, 596.3, saved 12:48:05), so whether that return issued a hold or reached the sit through the seat-try fallback is unknown; the settle window and the seat try radius are covered by planner tests only (including the failing live geometry at the fast test cadence and at 1 s panel ticks: 6 across + 3 facing holds, 9 s). `F.events` is memory-only, so the failed 12:29 walk's hold log was not captured. The Pause in the 12:58 check was clicked right after Continue Flow while the route was armed; a pause in the middle of an arrow hold was not observed. The cross-zone map path was not run live. Hidden-tab pause and the 10-minute no-catch retry were seen incidentally and auto-resumed.
- **Environment note**: the project worktree on Windows has CRLF working-tree files (`core.autocrlf=true`) and no `node_modules`; source-slicing tests that search for LF strings fail there even on unmodified `HEAD`. Tests and typecheck were therefore run in a temporary LF worktree of `HEAD` with this task's changed files copied in and `npm ci` installed there (all files here are LF in the git index, which is what CI checks out).

## 7. Limits

- The settle window, the seat try radius and the pause/resume re-arm rules are covered by planner, runner and jsdom panel tests; the live check in Aside covered a same-scene return after reload and the Pause-right-after-Continue → Resume re-arm path (the login position before the return was not read, so whether a hold was issued is unknown; the pause was not observed in the middle of an arrow hold).
- The live run in Aside continues the same Flow run; reload continuation depends on the panel's Ask prompt and a click on Continue Flow. Live evidence comes from screenshots, the UIA panel text and localStorage dumps (no JS console or CDP in the game tab).
