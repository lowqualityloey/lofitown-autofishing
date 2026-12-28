# TASK-2026-12-27 — Hidden-tab pause reload continuation and visible Play wait (L2)

- **Task ID**: `TASK-2026-12-27-hidden-reload-continuation`
- **Task Record**: `docs/tasks/TASK-2026-12-27-hidden-reload-continuation.md`
- **Status**: **IMPLEMENTED + LIVE-TESTED — 3.9.136 candidate (unreleased, draft PR only).**
- **Ceremony Level**: 2 (Controlled) — hidden-tab pause reload continuation in `panel.js` and return-walk visibility wait in `src/travel.js`/`autofish.js`; tests and docs; parent 3.9.136 candidate.
- **Specification**: `docs/specs/2026-12-27-hidden-reload-continuation.md`
- **Work Type**: Bug Fix / Code Work
- **TDD Enforcement Mode**: disabled (project convention; planner and panel VM/source tests cover the behavior)
- **Execution Scope**: `panel.js`, `src/travel.js`, `autofish.js`, `tests/panel.test.js`, `tests/travel.test.js`, `tests/travel-visibility.test.js`, `tests/last-seat.test.js`, `tests/travel-finish.test.js`, `dist/autofish.user.js`, `docs/specs/2026-12-09-3.9.109-external-reload-continuation.md` (amendment), `docs/specs/2026-12-27-hidden-reload-continuation.md`, `docs/tasks/TASK-2026-12-27-hidden-reload-continuation.md`, `docs/README.md`, `docs/releases/3.9.136.md`, `README.md`, `AUTOFISH.md`, `docs/STATE.md`; no version bump, commit, tag, release or publish; parent Discord spec/task/review kept.
- **Execution State**: hidden-reload follow-up implemented and live-tested on `freebuff/discord-presence` on top of feature commit `b101071` + click-to-edit follow-up (draft PR only); final 3.9.136 build 1,496,506 / `0720e0dc…` installed in Tampermonkey and live-tested in ego(lite) 2026-12-27 (hidden pause → hidden reload → same run continued → 129 s hidden wait with 0 travel actions → first visible tick clicked Play); parent Discord flow live-checked 2026-12-27; base 3.9.135 published 2026-12-27 remains immutable.
- **Next Action**: owner reviews the draft PR (hidden-reload follow-up is installed and live-tested on 3.9.136); owner supplies a Discord Application ID to start the clean helper with `--app-id` and see the real Rich Presence card; no merge/tag/release/publish.
- **Mapped `pk:tasks` Status**: implemented — draft PR (3.9.136 candidate)
- **Active Task Pointer**: `TASK-2026-12-27-hidden-reload-continuation` (3.9.136 candidate follow-up, draft PR)
- **Owner / Current Actor**: `Buffy`
- **Current Actor**: `Buffy`
- **Start Time**: 2026-12-27 06:20 UTC
- **Current Revision**: 3.9.136 candidate, feature commit `b101071` + click-to-edit + hidden-reload follow-up, build 1,496,506 / `0720e0dc…` (installed and live-tested in Tampermonkey); base 3.9.135 published 2026-12-27; draft PR only
- **Owner instruction (2026-12-27)**: "Allow a run paused because the game tab was hidden to auto-continue after a reload, and make the return walk wait until the tab is visible before clicking Play. Add tests and update the docs and spec."
- **Pre-existing working-tree note**: `session.js` and `THIRD_PARTY_NOTICES.md` had CRLF-only changes before this task started; they are not part of this task and are left untouched.

## 1. Objective

Let a run that AutoFish paused because the game tab was hidden continue after a reload under the existing `Continue after reload: Auto` rule, and make the reload return walk wait until the page can act before clicking Play so a hidden reload does not fail its boot/play caps.

## 2. In Scope

1. **Panel (`panel.js`)**: treat `paused` + `pauseReason: 'hidden'` as an eligible external reload run in `externalRun()`, keep ownership/freshness/reload-proof rules, include the hidden note in the Ask prompt, offer a fresh legacy Flow hidden pause, and leave explicit/other paused holds refused.
2. **Travel planner (`src/travel.js`)**: accept `visible` in observations; return `wait` with no action while `visible === false`; shift `startedAt`, `stepAt`, `deadline` and `sceneAt` by the hidden duration when visible again so caps are not spent while hidden.
3. **Travel adapter (`autofish.js`)**: report `visible: fishingVisible()` from `travelObserve()`; `returnToSpot()` stamps the hidden start when arming a route while hidden so a reload whose tick loop does not run hidden still shifts its caps on the first visible tick.
4. **Tests**: panel VM tests for Auto hidden continuation, Ask hidden prompt, legacy behavior and unchanged user pause; planner visibility tests for Play wait, hidden gap beyond boot/budget caps, and no action while hidden; adapter observation test; returnToSpot hidden-arm test; existing suites stay green.
5. **Docs/build**: rebuild `dist/autofish.user.js`; new spec, task record, amended 3.9.109 spec, docs index, 3.9.136 release note, README, AUTOFISH and STATE.

## 3. Explicit Non-Goals

- Continuing `user`, `focus`, `seat`, `gift`, `cast-stall` or other paused holds after reload.
- Clicking Play while the tab cannot act (`fishingVisible()` false).
- Changing hidden stop limits, storm cap, receipt schema, Discord presence or published release records.
- Commit, push, merge, tag, release or publish.

## 4. Acceptance Criteria

See `docs/specs/2026-12-27-hidden-reload-continuation.md` AC-01 to AC-06.

## 5. Verification Plan

- Focused: `node --test tests/panel.test.js tests/travel.test.js tests/travel-visibility.test.js tests/last-seat.test.js tests/docs.test.js`.
- Typecheck: `node node_modules/typescript/bin/tsc --noEmit` in WSL.
- Build: `node build-userscript.js`; compare to `build()` and `node --check dist/autofish.user.js`.
- Full suite: `A4_REQUIRE_TAGS=1 node --test` in WSL (or the repository's standard wrapper) if time permits.
- Docs: `node --test tests/docs.test.js`, `git diff --check` on the changed files.

## 6. Evidence & Results

- **Implementation (2026-12-27, 3.9.136 candidate, unreleased; no commit/tag/release/publish)**:
  - `panel.js`: `externalRun()` accepts `paused` + `pauseReason: 'hidden'` as a guard pause (keeps ownership/freshness/reload proof/storm cap); Ask prompt adds `(the game tab was hidden before the reload)`; legacy `freshFlow` offers hidden-paused Flow; final paused guard keeps other holds ended.
  - `src/travel.js`: `start()` tracks `hiddenAt`; `next()` returns `wait` with no action while `visible === false` and shifts `startedAt`/`stepAt`/`deadline`/`sceneAt` by the hidden duration when visible; absent `visible` means visible.
  - `autofish.js`: `travelObserve()` returns `visible: fishingVisible()` (also in the no-route default). Follow-up fix found by live test: `returnToSpot()` now calls `Travel.next(state, { visible: false }, t)` when `fishingVisible()` is false, stamping `hiddenAt` at arm time; otherwise a reload armed while hidden with rAF suspended had no gap to shift and failed `budget` after a long hidden wait.
  - Tests: `tests/panel.test.js` (+2: Auto hidden pause in Flow and Timed plus other-hold refusal; Ask hidden prompt + legacy Flow), `tests/travel.test.js` (+2: hidden boot/budget wait; hidden play-wait cap), `tests/travel-visibility.test.js` (+1 adapter observation), `tests/last-seat.test.js` (+1: returnToSpot armed while hidden after 200 s still clicks Play on the first visible tick); `tests/travel-finish.test.js` sandbox got the `fishingVisible` stub.
- **Commit evidence (2026-12-28, hidden-reload/travel commits on `freebuff/discord-presence`)**: `181c857` — hidden-tab pause reload continuation in `panel.js`, travel visibility wait + `returnToSpot` hidden arm in `src/travel.js`/`autofish.js`, tests and combined `dist/autofish.user.js` 1,498,334 / `a02f9d5e…` (two builds identical). Combined working tree after launcher commits: focused 196/196; full `A4_REQUIRE_TAGS=1 node --test` 1297 tests, 1296 passed, 1 skipped, 0 failed; typecheck 0; docs 4/4; manifest `MANIFEST_CONSISTENT`; validator `VALID`; doctor exit 0 (`docs-drift OK(10/10)`, `state-freshness OK` 141 lines / 5056 tokens); no merge/tag/release/publish.
- **Focused**: `node --test tests/panel.test.js tests/travel.test.js tests/travel-visibility.test.js tests/last-seat.test.js` → **190 tests, 190 passed, 0 failed**.
- **Full**: `A4_REQUIRE_TAGS=1 node --test` → **1292 tests, 1291 passed, 1 skipped (existing browser-gated), 0 failed**.
- **Typecheck**: `node node_modules/typescript/bin/tsc --noEmit` exit 0.
- **Build**: `node build-userscript.js` → **1,496,506 bytes / `0720e0dc85512623a5171cca3068103f7b5c03fa0a76f62ff1bf3027eb301652`**; two builds identical; `node --check dist/autofish.user.js` passes.
- **Docs/checks**: `node --test tests/docs.test.js` → 4/4 pass; `node scripts/check-release-manifest.js` → `MANIFEST_CONSISTENT` (candidate, asset deferred until tagged); `bash scripts/validate-release-manifest.sh --root .` → `VALID` (candidate, 3 owners); `bash .promptkit/scripts/check-doctor.sh` → exit 0 (`docs-drift OK(10/10)`, `state-freshness OK` 140 lines / 5389 tokens); `git diff --check` on the changed files → clean (the two pre-existing CRLF-only files still show trailing-whitespace diff noise and are not part of this task).
- **Live test (2026-12-27, ego(lite), installed Tampermonkey 3.9.136, final build 1,496,506 / `0720e0dc…`) — PASS**:
  - **Install**: served the final `dist/autofish.user.js` to the Tampermonkey update page on 127.0.0.1:8899; the install page auto-closed and Tampermonkey storage contained the new hidden-arm marker. Reloaded `p1` while hidden; `__fish.version:'3.9.136'` and `returnToSpot` contained `{ visible: false }`; panel mounted.
  - **Hidden pause (before reload)**: `p6` active, `p1` hidden (`document.visibilityState:'hidden'`, `fishingVisible:false`); probe at 1798389965382 read `state {phase:'paused', pauseReason:'hidden', startedAt:1798358182435, catchCount:750, fishingMs:30082625, hiddenSince:1798389944135}`; `autofish.live {phase:'paused', pauseReason:'hidden', at:1798389954134, startedAt:1798358182435, catchCount:750, tabId:'tab-87804819c4dd2002', returnSpot:'last-seat', lastSeat:{scene:'winter-cottage',x:382.6,y:609.5,face:'ArrowDown'}}`.
  - **Reload while hidden**: non-activating CDP `Target.attachToTarget`/`Target.sendMessageToTarget` ran `location.reload()` on inactive `p1`; tabs stayed `p1:false,p6:true`. Probe at 1798390035296: `navType:'reload'`, `lastExternalReload {at:1798390031967, navType:'reload', discarded:false, owned:true, resumed:true, reason:'resumed'}`; state `{phase:'running', pauseReason:null, startedAt:1798358182435, catchCount:750, fishingMs:30082625}`; live heartbeat `running`, same startedAt/catchCount/tab id; travel `{phase:'boot', actions:0, lastAction:null, label:'last seat in Winter Cottage'}`.
  - **Return walk waits while hidden**: at 1798390162337, 129.0 s after reload, `vis:'hidden'`, `fvis:false`, Play button visible in DOM (`play:true`, `hud:false`), state running with the same run, travel `{phase:'boot', actions:0, lastAction:null, elapsedMs:129022}` (past the 90 s budget), `travelActive:true`; no Play click. No ticks ran after `lastTickAt` 1798390033317 while hidden.
  - **First visible tick clicks Play**: after `Target.activateTarget` on `p1`, probe at +150 ms (1798390187922) read `vis:'visible'`, `lastTickAt:1798390187762`, travel `{phase:'play', actions:1, lastAction:'clickPlay'}`, `travelActive:true`, same startedAt/catchCount/fishingMs; game restored `winter-cottage` by +3.0 s.
  - **Post-Play environment**: the game's Daily Rewards modal opened after Play and blocked the route's vertical `ArrowDown` hold, so the route failed `did not reach the last seat` at +8.5 s after moving x to 385.73. Closed the modal through its Close button and re-armed `returnToSpot('last-seat')`; route completed `boot→walkSeat→sitWait→verify→done` in 6,657 ms / 4 actions / `lastAction:'done'`, seat `portable-down` at (376.9, 609.5), `needsSeat:false`, state `running`; at 1798390279667 the fishing dial was active (dials 1, presses 3 accepted, bubbles 5) with a fresh heartbeat at 1798390277767. `sessionStorage['af.live.reload']` was cleared and no monitor remained.
  - **Earlier attempt disclosed**: the previous build (before the `returnToSpot` hidden-arm fix) reloaded hidden and continued the same run, but after 132.5 s hidden the route failed `budget` on the first visible tick (`actions:1`, `lastAction:'fail'`) because the hidden start was never recorded with rAF suspended. The fix and new test above close that gap; the final build passed the rerun.
  - **Cleanup**: temp server stopped, agent tab `p6` closed, only user tab `p1` stays open and active, temp files removed; no commit, push, tag, release or publish.
- **Limits**: live test covered the same-scene last-seat return in `winter-cottage`; the cross-zone World Map path, Ask prompt, Timed mode and hidden-stop limit remain unit/planner coverage. The game's Daily Rewards modal blocked the route after Play and was closed manually; AutoFish handling of that modal is out of scope. Pre-existing CRLF-only working-tree changes in `session.js` and `THIRD_PARTY_NOTICES.md` were not touched or staged.
