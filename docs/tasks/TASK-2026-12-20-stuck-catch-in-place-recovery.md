# TASK-2026-12-20 — recover a stuck catch in place instead of reloading

## Identity

- **Task ID**: `TASK-2026-12-20-stuck-catch-in-place-recovery`
- **Record Type / Form**: `Task Record` / `Lite`
- **Ceremony Level**: 2 (Controlled). One opt-in call into the game's own no-result handler, across the core diagnostics, the loop, the panel preference, types, tests and docs. A release is L3 and needs separate owner approval.
- **Work Type**: `Code Work`
- **TDD Enforcement Mode**: `disabled`. Milestones are dependency-ordered; there is no Red-Green-Refactor chain.
- **Specification**: `docs/specs/2026-12-20-stuck-catch-in-place-recovery.md`
- **Task Record**: this file
- **Owner**: repository owner, who chose option A of the in-place recovery decision on 2026-12-20.
- **Current Actor**: the ZCode session that wrote this record.
- **Execution Scope**: `src/diagnostics.js`, `src/loop.js`, `autofish.js`, `panel.js`, `types.d.ts`, `tests/in-place-recovery.test.js` (new), `tests/result-missing.test.js`, `tests/simulator.test.js`, `tests/panel.test.js`, `tests/panel-render.test.js` (only if the switch needs render coverage), rebuilt `dist/autofish.user.js`, `AUTOFISH.md`, the spec, this record and `docs/README.md`.
- **Approval Boundary**: The owner approves this plan before any code is written. A commit, a push, a pull request, the version bump and any release each need their own explicit request. The live gate runs only with the owner present and consenting.
- **Created**: `2026-12-20 01:25 UTC`
- **Base**: published 3.9.125 (`v3.9.125` → `b3cbafd`); `main` at `b7a3eb1` when this was written.

## State

- **Status**: AWAITING REVIEW (2026-12-20); committed in `caaf2c9`, shipped in the 3.9.126 approved release candidate. Plan approved 2026-12-20 01:34 UTC; spec digest verified (`PLAN-HANDOFF|VALID`, exit code 0). M1 was signed off at 2026-12-20 01:56 UTC, M2 at 02:19 UTC and M3 at 03:08 UTC. M4 was signed off at 03:30 UTC. M5, the live gate, passed on 2026-12-20 in run 3 with the fixed build (05:07 UTC) and was signed off by the owner (reply `go`). Acceptance of AC-01 to AC-10 passed; the task waits for owner review.
- **Execution State**: `awaiting_review`
- **Mapped `pk:tasks` Status**: `Awaiting Review`
- **Active Task Pointer**: `TASK-2026-12-20-stuck-catch-in-place-recovery` (scoped work). The projection in `docs/STATE.md` Section 3A keeps naming the published 3.9.125 release, as the kept-collection task did for its own scoped work.
- **Start Time**: `2026-12-20 01:34 UTC`
- **Next Action**: owner review of the accepted task. No commit, push or release without the owner's explicit request.

## Boundaries

- **Objective**: with the new switch on, a catch whose result never arrives is recovered by one guarded call to the game's no-result handler, and fishing resumes without a reload. With the switch off, nothing changes.
- **In Scope**:
  - The switch, the guards, the verified call and its fallback (spec G1 to G4).
  - The richer latch evidence and where it is shown (spec G5, G6).
  - The rule comment and the user documentation for the new rule (spec AC-08).
- **Explicit Non-Goals**:
  - Switch on by default; any change to the 8 s latch, the 10-minute stop, the 60 s reload grace or the reload cap.
  - Any change to casting, prompt reading, dial play or pressing.
  - Recording, or listening on, the game's network traffic.
  - New session state or a new session-log row.
  - A change to the loop's Space cast-retry.
  - Version bump, release, tag, commit, push.
- **Dependencies**: `None`. The game method `onFishingResult` is checked at call time; no game version is pinned.
- **Risk**: `Medium` - the bot calls game code for the first time. It is bounded by: off by default, nine guards, one call per catch, a 3-per-hour cap, and a 2 s verification that falls back to the published behaviour. Residual risk: a game deploy that changes what the handler does. Verification would then fail, or the seat and stall watchdogs would catch a game that no longer bites.
- **Verification Condition**: every command in spec section 8 exits 0 from this checkout.

## Acceptance criteria

The full wording of each criterion is spec section 3.

- [x] **AC-01**: With the switch off or absent, the core never calls `fishingMgr.onFishingResult`, and the latch, hold, stop and reload behaviour is the published one.
  - **Result**: `Pass` (code read: the single call site `inPlaceUnlock` is gated by `inPlaceUnlockDue`, which refuses with `off` unless `F.opts.inPlaceRecover === true`; step 3c runs only when that switch is `true`; simulator scenario asserts the fake is never called with the switch off; focused run 247/247, full 1128/1128)
  - **Evidence**: `tests/in-place-recovery.test.js`, `tests/simulator.test.js`, `tests/result-missing.test.js`, `autofish.js` rule comment and call site, `src/loop.js` step 3c
- [x] **AC-02**: With the switch on, the call happens only when all nine guards hold in the same tick, at most once per catch, and a refusal is logged with its reason.
  - **Result**: `Pass` (guard-by-guard test passes; live run 3 logged `in-place unlock refused` with `lock-absent` and `already-tried`/`cap` have their own lines per M4)
  - **Evidence**: `tests/in-place-recovery.test.js` ("inPlaceUnlockDue refuses, guard by guard, until every one holds"), `tests/simulator.test.js`, Task Record Run 3
- [x] **AC-03**: After a verified call the lock is gone, the prompt is tapped, the latch clears, the session resumes with no reload, and the log shows `in-place unlock` with `heldMs` and `verifyMs`.
  - **Result**: `Pass` (headless: simulator scenario and call-site tests; live run 3: `in-place unlock` `ok: true`, `heldMs` 9696, `verifyMs` 305, `result missing cleared`, `resume` at +8.80 s, no reload, next catch logged at +43.1 s)
  - **Evidence**: `tests/simulator.test.js`, `tests/in-place-recovery.test.js`, Live gate Run 3
- [x] **AC-04**: A failed verification logs `in-place unlock failed`, makes no second call for that catch, and leaves the hold, reload and stop as today.
  - **Result**: `Pass` (call-site tests cover a locked game, a lock that lifts without a prompt, and a moved-on game; no second call for the same catch; fallback path untouched)
  - **Evidence**: `tests/in-place-recovery.test.js` ("a game that stays locked is a logged failure that leaves everything else alone", and neighbours), `tests/simulator.test.js`
- [x] **AC-05**: A fourth call inside 60 minutes is refused and logged as `in-place unlock cap`.
  - **Result**: `Pass` (cap boundary test passes; the loop logs `in-place unlock cap` on its own line, fixed at M4 and asserted in the simulator scenario)
  - **Evidence**: `tests/in-place-recovery.test.js` ("the cap allows three calls in a rolling hour and refuses the fourth"), `tests/simulator.test.js`, `src/loop.js`
- [x] **AC-06**: The latch evidence carries the eight new read-only fields, `holdEvidenceText` prints them, and the receipt carries them.
  - **Result**: `Pass` (evidence object test with strict deepEqual passes; hold-line test and receipt adapter test pass; live Diagnostics line printed lock, fish, rarity, dial cause, challenge, flags)
  - **Evidence**: `tests/result-missing.test.js`, `tests/in-place-recovery.test.js`, `tests/panel.test.js`, Live gate Run 3
- [x] **AC-07**: The panel switch saves as `inPlaceRecover`, is off when the key is absent, reaches the core through `F.tune({ inPlaceRecover })`, and has the tooltip.
  - **Result**: `Pass` (panel tests and render test pass; preference `p.inPlaceRecover === true`, pushes on change, on start and per tick; tooltip at `panel.js` line 6120 names the no-result handler once per stuck catch)
  - **Evidence**: `tests/panel.test.js`, `tests/panel-render.test.js`, `panel.js`
- [x] **AC-08**: The core comment and `AUTOFISH.md` state the new rule.
  - **Result**: `Pass` (source pin passes; `autofish.js` comment states the game is never written to except `inPlaceUnlock`; `AUTOFISH.md` top section states the rule and the switch)
  - **Evidence**: `tests/result-missing.test.js` ("the in-place call exists once, behind the switch and the guards"), `AUTOFISH.md` section "2026-12-20 Recover a stuck catch without reloading"
- [x] **AC-09**: Focused tests, full suite, typecheck, build, `git diff --check`, doctor and docs test all pass.
  - **Result**: `Pass` (re-run at acceptance on the staged tree, 2026-12-20: focused six files 247/247; full suite 1128/1128; `tsc --noEmit` exit 0; dist freshness test inside the full suite passed; `git diff --cached --check` and `git diff --check` clean; doctor exit 0, docs-drift OK 10/10, state-freshness 136 lines / 5,390 tokens; docs test 4/4 inside the focused run)
  - **Evidence**: see "Acceptance" below; M4 and M5 command tables
- [x] **AC-10**: The live gate is recorded as passed with evidence, or as `waived, not passed` with the owner's reason.
  - **Result**: `Pass` (passed in run 3 on the fixed build, 2026-12-20 05:07 UTC, on the owner's real game tab; evidence, timeline, screenshots and `status()` in the Live gate section)
  - **Evidence**: the "Live gate" section below; `docs/images/live/2026-12-20-stuck-catch-in-place/`

## Milestones

| # | Milestone | Covers | Done when |
| :--- | :--- | :--- | :--- |
| M1 | Pure core in `src/diagnostics.js`: the four functions, the evidence fields, their types, the new test file | AC-02, AC-05, AC-06 | The new test file passes and nothing else changes. |
| M2 | Loop step 3c, the two `loopIo` entries, `F.tune`, status and export fields, the rule comment, simulator scenarios, source pins | AC-01 to AC-04, AC-08 | The simulator and result-missing tests pass. |
| M3 | Panel preference, switch, `tune` calls and hold text | AC-06, AC-07 | The panel tests pass. |
| M4 | `AUTOFISH.md`, rebuilt dist, every command in spec section 8 | AC-09 | All commands exit 0 and the outputs are pasted here. |
| M5 | Live gate, with the owner | AC-10 | Passed with evidence, or recorded as waived. |

## Milestone evidence

### M1 — pure core (verified 2026-12-20 01:45 UTC)

- **What changed**:
  - `src/diagnostics.js` gains `gameResultLock`, `gameStuckState`, `inPlaceUnlockGate`, `inPlaceUnlockDue`, `inPlaceUnlockVerified` and a private `dialCauseOf`. The evidence written by `createResultMissing.mark` also carries `lock`, `isFishing`, `canCatch`, `fish`, `rarity`, `challenge`, `dialCause` and `sinceReelMs`.
  - `types.d.ts` gains those optional fields, the `GameStuckState`, `InPlaceUnlockAttempt` and `InPlaceUnlockOutcome` interfaces, and `FishOpts.inPlaceRecover`.
  - `tests/in-place-recovery.test.js` is new (8 tests). `dist/autofish.user.js` is rebuilt.
- **Nothing calls the game yet.** The loop does not yet feed `F.gameStuck`, `F.lastDialCause.kind` or `F.lastReelAt`, so every new evidence field is `null` in the running bot until M2.
- **One existing assertion changed; none was relaxed or removed.** In `tests/result-missing.test.js`, "the latch records why it could not see the result" still makes a strict `deepEqual` on the evidence. Its expected object gained the eight new keys with `null` values, because that fixture reads no game. Spec section 4.5 names this file for the new evidence fields, under the approval event above.
- **`dist` was rebuilt at M1, not M4.** `tests/fishserve.test.js` requires the shipped build to match the sources, so the suite cannot pass after a source change without it.
- **Covers** the pure half of AC-02 and AC-06 and all of AC-05. All criteria stay `Pending` until acceptance.

| Command (this checkout, Git Bash) | Result | Exit code |
| :--- | :--- | :--- |
| `node --test tests/in-place-recovery.test.js tests/result-missing.test.js tests/simulator.test.js` | 39 passed, 0 failed | 0 |
| `npm run typecheck` (`tsc --noEmit`) | no errors | 0 |
| `node --test`, first run, before the rebuild | 1112 passed, 1 failed: `dist/autofish.user.js is up to date` (`tests/fishserve.test.js`) | 1 |
| `node build-userscript.js` | wrote `dist/autofish.user.js`, 1,184,753 bytes | 0 |
| `node --test tests/fishserve.test.js` | 25 passed, 0 failed | 0 |
| `node --test`, after the rebuild | 1113 passed, 0 failed, 0 skipped, 38.0 s | 0 |
| `git diff --check` | clean | 0 |
| `bash .promptkit/scripts/check-doctor.sh` | exit 0; `docs-drift` OK 10/10 | 0 |
| `node --test tests/docs.test.js`, after the checkpoint files | 4 passed, 0 failed | 0 |

- **Circuit breaker**: one strike, the stale `dist` in the first full run. The rebuild cleared it on the first repair. Review rounds used: 0 of 6.
- **Test command bound**: the full suite takes 38 to 41 s on this machine, longer than the 30 s default. The approved spec section 8 lists `node --test`, so that one lane ran with a 420 s tool timeout. Each focused file finished in under 1 s.
- **`docs/STATE.md` checkpoint**: before writing, 135 lines / 21,412 bytes / 5,353 tokens, with 0 commits since its last change, and `node scripts/state-archive.js --dry-run` said `nothing eligible — every row is inside the retention boundary`. One Section 2 bullet was added. After: 136 lines / 21,561 bytes / 5,390 tokens, inside the guard and under the 90% line. The Section 8 and Section 9 rows wait for the closing checkpoint, because two more rows would cross that line with nothing eligible to archive. Section 3A is unchanged.
- **Signed off**: owner reply `go`, 2026-12-20 01:56 UTC. That reply closes M1 only.

### M2 — loop and wiring (verified 2026-12-20 02:12 UTC)

- **What changed**:
  - `src/loop.js`: a new step 3c right after the latch. With the switch on it reads the game's stuck state and, when `inPlaceUnlockDue` allows, records the attempt and calls `o.inPlaceUnlock` once. A refusal is logged once per catch and reason. The latch now reads the game first, so its evidence carries the measured facts, and the loop stamps `F.lastReelAt` and `F.lastDialCause.kind`.
  - `autofish.js`: `inPlaceUnlock` is the single call site. It re-checks the game, calls `fm.onFishingResult(null)`, then watches for up to 2 s and records success or failure with `heldMs` and `verifyMs`. Also the two loop entries, `opts.inPlaceRecover` (default `false`) with its `F.tune` line, three status fields, the start and stop resets, and the rule comment rewritten.
  - `types.d.ts`: the two optional loop entries and the three status fields.
  - Tests: a simulator scenario, a source-pin test, and six tests that compile `inPlaceUnlock` out of the core and run it against a fake game and a hand-moved clock. `dist/autofish.user.js` is rebuilt.
- **No existing assertion changed in M2.** Only tests were appended.
- **Covers** AC-01, AC-02, AC-03 and AC-04 in the headless harness, AC-05, the evidence half of AC-06, and the comment half of AC-08. All stay `Pending` until acceptance.
- **Not yet shown anywhere**: the call running from the bot against the real game. That is M5. Until M3 adds the panel switch, the only way to turn it on is `__fish.tune({ inPlaceRecover: true })` from the console.

| Command (this checkout, Git Bash) | Result | Exit code |
| :--- | :--- | :--- |
| `node build-userscript.js` | wrote `dist/autofish.user.js`, 1,190,749 bytes | 0 |
| `node --test tests/in-place-recovery.test.js tests/result-missing.test.js tests/simulator.test.js tests/status.test.js tests/watchdog.test.js tests/fishserve.test.js` | 94 passed, 0 failed | 0 |
| `npm run typecheck` (`tsc --noEmit`), after the last source edit | no errors | 0 |
| `node --test` | 1121 passed, 0 failed, 0 skipped, 37.7 s | 0 |
| `git diff --check` | clean | 0 |
| `bash .promptkit/scripts/check-doctor.sh` | exit 0; `docs-drift` OK 10/10 | 0 |

- **Circuit breaker**: the focused run failed twice before it passed, and each was fixed on its first repair. First run: four type errors (two locals narrowed to `never`, replaced by a helper with a real return type) and a wrong "before the latch" timestamp in my new scenario, which was 8.5 s after the win and so past the 8 s latch. Second run: the scenario stepped 100 ms after the first prompt sighting, inside the 600 ms tap debounce. The new call-site tests then failed once on my own assertion (`null` against `undefined` for "no watch left"). None of them exposed a product defect. Review rounds used: 0 of 6.
- **`docs/STATE.md`**: the Section 2 bullet now reads "M2 of 5 done". The edit changes no bytes, so the file is still 136 lines / 5,390 tokens.
- **Signed off**: owner reply `go`, 2026-12-20 02:19 UTC. That reply closes M2 only.

### M3 — panel switch and hold line (verified 2026-12-20 02:33 UTC)

- **What changed**:
  - `panel.js`: the preference `inPlaceRecover` (no stored key is off; only a stored `true` is on) and the switch **Recover a stuck catch without reloading**, built directly under Auto-recover with the same row tap, label id and pressed state as its neighbours. One click sets the preference, pushes it into the core, saves and repaints. The core start runner pushes it in right after the core starts, and every tick pushes it again if the core disagrees, because a watchdog restart or a reloaded page hands the core its default. A core that reports no switch is left alone.
  - `panel.js`: the Diagnostics hold line now prints what was measured at the latch and how an in-place call ended, each fact only when it was read. The run item hands the receipt the latch evidence with the lock list as one string, because the receipt keeps primitives only.
  - `autofish.js`: after a call, the outcome (`recovered`, `recoverMs`, `recoverWhy`) is written onto the latch evidence, only while that evidence is still this catch's.
  - `types.d.ts`: those three optional evidence fields.
  - Tests: four in `tests/panel.test.js` (the default and saving, the pushes on change, at start and per tick, the hold line, the receipt adapter), one in `tests/panel-render.test.js` (the row renders off; one click turns it on, tells the core and saves), and outcome assertions in the call-site tests. `dist/autofish.user.js` is rebuilt.
- **Three existing tests shaped the implementation; none was changed.**
  - The core start runner is compiled and run on its own by a test, so its new line is self-contained instead of calling a panel helper.
  - A Diagnostics repaint must not call `JSON.stringify`, so the hold line's memo key is a plain join.
  - The hold line's function signature is compiled by name, so the outcome travels inside the evidence instead of a second argument.
- **Covers** AC-06 and AC-07 in full. All criteria stay `Pending` until acceptance.
- **Still not shown anywhere**: the switch and the call against the real game from the bot. That is M5. The switch exists only in the rebuilt local script; nothing is published.

| Command (this checkout, Git Bash) | Result | Exit code |
| :--- | :--- | :--- |
| `node build-userscript.js` | wrote `dist/autofish.user.js`, 1,196,356 bytes | 0 |
| `node --test` over the eight focused files, both panel suites included | 287 passed, 0 failed, 36.8 s | 0 |
| `node --test --test-name-pattern="the in-place switch renders" tests/panel-render.test.js`, added after that run | 1 passed, 0 failed | 0 |
| `npm run typecheck` (`tsc --noEmit`), after the last source edit | no errors | 0 |
| `node --test` | 1126 passed, 0 failed, 0 skipped, 37.4 s | 0 |
| `git diff --check` | clean | 0 |
| `bash .promptkit/scripts/check-doctor.sh` | exit 0; `docs-drift` OK 10/10 | 0 |
| After staging the 18 task files (2026-12-20 02:40 UTC): `git diff --cached --check`, `node --test tests/docs.test.js`, `node --test`, `npm run typecheck`, `bash .promptkit/scripts/check-doctor.sh` | cached check clean; docs 4 passed, 0 failed; full suite 1126 passed, 0 failed, 37.1 s; no type errors; doctor exit 0, `docs-drift` OK 10/10, `state-freshness` 136 lines / 5,390 tokens | 0 |
| `bash .promptkit/scripts/validate-plan-handoff.sh --root . --plan <spec> --sha256 <digest> --bytes 17988 --approver "repository owner" --approval-event <the approval below>` | `PLAN-HANDOFF VALID`: the spec still matches the approved digest and byte length | 0 |

- **Circuit breaker**: the first focused run failed two existing tests, both because of my implementation: the standalone start runner reached a helper it could not see, and the hold line's memo key used `JSON.stringify`. Both were fixed in the source. The new render test then failed once on my own assertion (a strict comparison across the DOM realm) and compares values now. Review rounds used: 0 of 6.
- **`docs/STATE.md`**: the Section 2 bullet now reads "M3 of 5 done". The edit changes no bytes: 136 lines / 5,390 tokens.
- **Signed off**: owner reply `go`, 2026-12-20 03:08 UTC. That reply closes M3 only.

### M4 — docs, build and full gate (verified 2026-12-20 03:17 UTC)

- **What changed**:
  - `AUTOFISH.md`: a new section at the top, "2026-12-20 Recover a stuck catch without reloading (local build on 3.9.125, not released)". It states why, the switch and its default, what the call does, the rule (the bot never writes to the game; reading it is not a write; the one exception), the nine guards, the bounds, the unchanged fallback, the log lines, the new evidence fields, and the state: tested against a fake game only, live gate still open. The Status line and the version are untouched.
  - **A mismatch with the spec found by this gate, fixed in source.** The spec and the M2 code disagreed on two log lines. Spec AC-05 asks for `in-place unlock cap`; the code logged the cap as `in-place unlock refused` with `why: 'cap'`. Spec AC-02 and section 4.2 ask for every refusal to be logged with its reason; M2 deliberately skipped `already-tried`. Both now follow the spec: the cap has its own line, and the refused repeat call is logged once per catch, like every other refusal. The change is the comment and the refusal branch of step 3c in `src/loop.js`. It was made now, before M5, because a source change after the live gate would make that gate's evidence stale.
  - **Test change, on record.** Two assertions in this task's own M2 simulator scenario were changed to assert the spec's wording: the refused repeat call is one `in-place unlock refused` line with `already-tried`, and the cap is one `in-place unlock cap` line with no `refused` line. Neither was relaxed or removed. No assertion from before this task was touched.
  - `dist/autofish.user.js` is rebuilt.
- **Differences from the design text in spec section 4.3**, none of which touches an acceptance criterion. Listed here for the acceptance review:
  - The loop entry is `loopIo.gameStuckState`, not `loopIo.gameResultLock`. One read returns the lock and the flags that the guards and the evidence need.
  - `inPlaceUnlockDue(F, state, t)` takes that state instead of a lock.
  - The receipt carries `lock` as one joined string (`a+b`), because the receipt keeps primitives only. The latch evidence keeps the array, as the spec's contract table says.
- **Covers** the second half of AC-08 and AC-09. All criteria stay `Pending` until acceptance.
- **Still not shown anywhere**: the switch and the call against the real game from the bot. That is M5.

| Command (this checkout, Git Bash; spec section 8, in its order) | Result | Exit code |
| :--- | :--- | :--- |
| `node --test tests/in-place-recovery.test.js tests/result-missing.test.js tests/simulator.test.js tests/panel.test.js tests/panel-render.test.js tests/docs.test.js` | 245 passed, 0 failed, 36.4 s | 0 |
| `node --test` | 1126 passed, 0 failed, 0 skipped, 39.6 s | 0 |
| `npm run typecheck` (`tsc --noEmit`) | no errors | 0 |
| `node build-userscript.js` | wrote `dist/autofish.user.js`, 1,196,312 bytes | 0 |
| `git diff --check` (the M4 edits, before staging) | clean | 0 |
| `bash .promptkit/scripts/check-doctor.sh` | exit 0; `docs-drift` OK 10/10; `state-freshness` 136 lines / 5,390 tokens | 0 |
| After the records were written and the 20 task files staged (2026-12-20 03:20 UTC): `git diff --cached --check`, `git diff --check`, `node --test tests/docs.test.js`, `bash .promptkit/scripts/check-doctor.sh` | cached check clean; diff check clean; docs 4 passed, 0 failed; doctor exit 0, `docs-drift` OK 10/10, `state-freshness` 136 lines / 5,390 tokens; 0 carriage-return bytes in every edited text file | 0 |

- **Circuit breaker**: no strike. The first run after the fix passed. Review rounds used: 0 of 6.
- **`docs/STATE.md`**: the Section 2 bullet now reads "M4 of 5 done". The edit changes no bytes.
- **Signed off**: owner reply `gate`, 2026-12-20 03:30 UTC. That reply closes M4 only and asks for the live gate (M5) now.

## Execution policy

- **Mode**: `Gated Mode`
- **Batch Authorization**: `N/A - each milestone ends at a checkpoint`
- **Soft Checkpoint**: around 60 minutes
- **Hard Checkpoint**: at or before 90 minutes
- **Event-Driven Checkpoints**: milestone end, scope expansion, handoff, compaction
- **Stop Conditions**: missing approval, failed verification, a blocker, or the owner's stop
- **Host Timer Capability**: none observed; live timing is not enforceable

## Plan approval (digest-backed handoff)

| Field | Value |
| :--- | :--- |
| `plan_path` | `docs/specs/2026-12-20-stuck-catch-in-place-recovery.md` |
| `plan_sha256` | `be32cb5aee024908a9b64378f2cbaed528e5f9c27e47477cea5bd2ba8f48cb46` (the spec as written on 2026-12-20, approved unchanged) |
| `plan_bytes` | `17988` |
| `approver` | `repository owner` |
| `approval_event` | `owner reply "approve" to the plan-approval callout, 2026-12-20 01:34 UTC, ZCode session |

The digest and the byte length are those of the spec as written. Any edit to the spec changes them, and the approval is then recorded again against the new values. Before implementing, the executing session verifies the file with the kit's `scripts/validate-plan-handoff.sh`. A digest proves content identity, not authorization.

Verified 2026-12-20 01:34 UTC, before any code: `PLAN-HANDOFF|VALID`, exit code 0, with `--approver "repository owner"` and the approval event above.

### Transition history

| Previous State | New State | Timestamp | Actor | Reason | Evidence |
|---|---|---|---|---|---|
| `N/A` | `planned` | `2026-12-20 01:25 UTC` | ZCode session | Created | spec and this record |
| `planned` | `ready` | `2026-12-20 01:34 UTC` | repository owner | Plan approved; digest, byte length and approval identity verified | `PLAN-HANDOFF|VALID`, exit code 0 |
| `ready` | `in_progress` | `2026-12-20 01:34 UTC` | ZCode session | Start time and execution scope recorded; the pointer is owned by this task | this record |

## Evidence and completion

- **Changed Files** (uncommitted; staged as one set at each milestone checkpoint):
  - `src/diagnostics.js` - M1 pure functions and evidence fields; M5 fix: a catch that got the in-place call is not latched again
  - `src/loop.js` - M2 step 3c, REEL stamp, dial-cause kind; M4 log lines follow the spec
  - `autofish.js` - M2 call site, loop entries, switch, status fields, resets, rule comment; M3 outcome on the evidence
  - `panel.js` - M3 switch, preference, pushes into the core, hold line, receipt adapter
  - `types.d.ts` - M1 to M3 types
  - `AUTOFISH.md` - M4 section for the switch and the rule; M5 state line
  - `tests/in-place-recovery.test.js` - new: M1 pure tests, M2 and M3 call-site tests; M5: one test appended
  - `tests/result-missing.test.js` - M1: one expected object extended; M2: one source-pin test appended
  - `tests/simulator.test.js` - M2: one scenario appended; M4: two of its assertions assert the spec's log lines; M5: one scenario appended
  - `tests/panel.test.js` - M3: four tests appended
  - `tests/panel-render.test.js` - M3: one test appended
  - `dist/autofish.user.js` - rebuilt
  - `docs/STATE.md` - one Section 2 bullet
  - `docs/README.md` - eight index rows (spec, task, five checkpoints, the scope change record)
  - `docs/specs/2026-12-20-stuck-catch-in-place-recovery.md` - new spec
  - `docs/tasks/TASK-2026-12-20-stuck-catch-in-place-recovery.md` - this record
  - `docs/tasks/TASK-2026-12-20-stuck-catch-in-place-recovery.checkpoint-01.md`, `-02.md`, `-03.md`, `-04.md` and `-05.md` - milestone checkpoints
  - `docs/tasks/TASK-2026-12-20-stuck-catch-in-place-recovery.scope-01.md` - the live gate's method
  - `docs/images/live/2026-12-20-stuck-catch-in-place/` - five live-gate screenshots
- **Scope Change Records**: `docs/tasks/TASK-2026-12-20-stuck-catch-in-place-recovery.scope-01.md` (approved 2026-12-20 by owner reply `a`: the live gate's method). Also changed, without a scope record, are files the Execution Scope does not name but the kit or the spec requires at a checkpoint or as evidence: `docs/STATE.md` (one Section 2 bullet), the checkpoint records, and the live-gate screenshots under `docs/images/live/2026-12-20-stuck-catch-in-place/`.
- **Checkpoint Records**: `docs/tasks/TASK-2026-12-20-stuck-catch-in-place-recovery.checkpoint-01.md` (M1), `.checkpoint-02.md` (M2), `.checkpoint-03.md` (M3), `.checkpoint-04.md` (M4) and `.checkpoint-05.md` (M5)
- **Handoff Records**: `None`
- **Verification Evidence**: M1 to M5 are under "Milestone evidence" above. Planning round (2026-12-20, this checkout): `node --test tests/docs.test.js` 4 passed, 0 failed, exit code 0. `bash .promptkit/scripts/check-doctor.sh` exit code 0, with `docs-drift` OK 10/10 and `state-freshness` OK at 135 lines / 5,353 tokens. `git diff --check` exit code 0. The spec and this record are LF-only: 0 carriage-return bytes by `tr -cd '\r' | wc -c`. The full suite and typecheck were not run in this round because no source file changed.
- **CI Evidence**: `N/A - nothing committed`
- **Review Evidence**: `N/A - not reviewed`
- **Commit Evidence**: feature commit `caaf2c940330027f5a2cd2986bf030177e533ccf` ("Recover a stuck catch in place without reloading", 2026-12-20, 27 files); released in 3.9.126 (`docs/releases/3.9.126-publication-plan.md`).
- **Pull Request Evidence**: `N/A`
- **Release Evidence**: `N/A - out of scope; a release is L3`
- **Blocker and Resume Condition**: `None`. Waiting for plan approval is the next action, not a blocker.
- **Completion State**: `awaiting_review`
- **Acceptance Results**: AC-01 to AC-10 `Pass`
- **Changed-File Summary**: 27 files changed or added (sources, types, tests, rebuilt dist, docs, spec, task and checkpoint records, five live-gate screenshots); 2,228 insertions, 16 deletions in the staged set at acceptance. `PROMPTKIT.md` has a separate unstaged edit that is not part of this task.
- **Completion Exception**: `None`
- **Completion Decision and Timestamp**: moved to `awaiting_review` on 2026-12-20 after the owner signed off M5 and acceptance of AC-01 to AC-10 passed

## Live gate

**Passed on 2026-12-20, in run 3, with the fixed build.** Run 1 could not reach the stuck state. Run 2 did, met the checks of spec section 9 step 3, and showed one defect, which was fixed in source. Run 3, on the fixed build, met them again and showed the fix working. All of it was on 2026-12-20 between 03:37 and 05:11 UTC, in the owner's game tab, at the owner's replies `gate`, `a` and `again`.

### Run 1, the spec's offline method (03:37 to 03:54 UTC): what was done

- **The tab before.** Installed 3.9.125, running, fishing. A Flow run of 6,882,239 ms (1 h 54 m) with 168 catches. Settings read: `continueAfterReload: auto`, `autoRecover: false`, return spot `vivid-swamp-marlins-rear`.
- **The local build in the tab.** For one page load the installed script was held back: `Page.addScriptToEvaluateOnNewDocument` set `window.__autofishInstalled`, which makes the bundle's own first-line guard return. After the load, `dist/autofish.user.js` (1,196,312 bytes) was evaluated in the page and mounted with the switch off. Nothing in Tampermonkey changed. The registration was removed at once, so the installed 3.9.125 returns at the next reload. Done at 03:37:04 UTC and again at 03:46:56 UTC.
- **The switch.** Turned on by a real pointer click on the panel row, after opening "Session & guards". `__fish.status().inPlaceRecover` became `true` at once. The saved settings now hold `inPlaceRecover: true`; the settings as they were are parked in the tab's `sessionStorage` under `__gate_prefs_raw` until the tab is restored.
- **The run.** After each of the two reloads the panel came back idle and did not continue the saved Flow run, with "Continue after reload" set to Auto. It showed no Continue prompt. So at about 03:48 UTC a new Flow session was started, and the character was sent back to the saved spot with `__fish.returnToSpot`, which is what a continued run does by itself.
- **One gate attempt, 03:51:19 UTC.** A dial was detected, and the tab was set offline 25 ms later (`Network.emulateNetworkConditions`, offline).

### Run 1: what it showed

- **Offline does not produce the stuck state.** The game added the input lock `reconnecting-overlay` at once and showed "Reconnecting… Hang tight while we restore your session." The dial did not close while the tab was offline (bot presses 1 to 9 over 10 s), and `waiting-for-result` never appeared. The network came back at 03:51:29 UTC. The game reconnected, that dial was logged `attempt lost`, and fishing resumed: three catches by 03:53:54 UTC. The latch never fired, so there was no call and no refusal. `stats.inPlaceUnlocks` was never set. Screenshot: `docs/images/live/2026-12-20-stuck-catch-in-place/01-offline-reconnecting-overlay.jpg`.
- **Why that matters.** Spec section 9 step 2 and decision D6 assumed an offline tab leaves the game waiting for a result. The live game detects the lost connection at once and locks input for a different reason. The incident's state (lock exactly `waiting-for-result`, socket alive, no card) is not reached this way.
- **A game disconnect not caused by the test.** After the first load the game showed "You have been disconnected from the server", before any network emulation was applied. The second load connected normally. Cause not established.
- **Auto-continue after a reload did not continue.** A heartbeat written while running has the shape the continue path needs (phase `running`, tab id matches, `startedAt` a number; read 03:53 UTC). What the heartbeat held at the moment of each reload was not captured. Not established, and separate from this feature, but it matters: the reload fallback relies on it. To be checked at the restore reload.

### Cost to the owner

- The 1 h 54 m / 168-catch Flow run ended at the first reload and was not carried over. Local capture posts every five minutes; during the test the panel showed `capture: no answer at http://127.0.0.1:8731`, and the panel retries on a backoff.
- About 14 minutes without fishing, 03:37 to 03:51 UTC.
- One fish lost: the dial that was offline.
- Run 2: one catch (Golden Shiner, Common) that the server credited and the bot did not see, so it is missing from the bot's local catch history. The run was held for about 27 s after the recovery.

### Run 2, the held-back answer (04:50 UTC)

- **Method**, approved in the Scope Change Record, with one difference from what option A described. Wrapping `fishingMgr.onFishingResult` does nothing: the game's loaded code registers the handler once (`nb.A.on("fishing-result", this.onFishingResult)`) and keeps that reference. An attempt that way caught 7 fish normally and changed nothing. So the answer was held back one step earlier: on the page's one WebSocket, the single incoming message carrying `"fishing-result"` was dropped once (879 bytes), and the socket's handler was put back right after. That took 5.2 s, because the tool call that finds the socket forces a garbage collection; meanwhile every other message passed. Four messages had passed through the wrapper before the one it dropped.
- **Timeline**, in seconds after the held-back answer (04:50:07.7 UTC):

| At | What happened |
| :--- | :--- |
| +0.00 | Message held back. Read 37 ms later: lock exactly `waiting-for-result`, `isFishing` false, `canCatchFish` false, no dial, no card. The incident's state. |
| +6.70 | Win + 8.0 s: `result missing` latches. All nine guards hold. `in-place unlock call` for attempt 84, `heldMs` 8000, reasons `["waiting-for-result"]`. |
| +6.95 | Verified in 253 ms: lock gone, cast prompt visible. `in-place unlock`, `ok: true`. `stats.inPlaceUnlocks` is 1. |
| +7.4 | Screenshot 02: the game shows CAST!. The panel already shows the hold raised again (the defect below). |
| +7.99 to +8.88 | `result missing cleared` and `result missing` alternate, eight times (the defect). |
| +15.0 | `attempt lost`: the bot never saw that card. |
| +30 | Screenshot 03: still held. "no result for 20 s … reload the game to recover". |
| +34.87 | REEL bubble: `result missing cleared`, `cast hold`, `resume`. |
| +35.73 | `dial locked`. |
| +43.39 | `catch logged`, `attempt caught`. Catches 83. |

- **No reload.** The marker set before the run was still there, and the page had one navigation entry.
- **`status()` after**: `lastInPlaceUnlock` `{ n: 84, heldMs: 8000, verifyMs: 253, ok: true, why: null }`; `inPlaceUnlockAttempt` `{ n: 84, reasons: ["waiting-for-result"] }`; `stats.inPlaceUnlocks` 1; `inPlaceUnlockFails` never set.
- **Spec section 9 step 3, check by check.** The latch at about 8 s: yes, 8.0 s after the win. The call: yes. The cast prompt back: yes. The latch cleared: yes, at +7.99 s, then raised again until +34.87 s (the defect). No reload: yes. `stats.inPlaceUnlocks` at 1: yes. Step 4 as changed by the Scope Change Record, the next cast gets a bite and the next catch is logged normally: yes, at +43.4 s.
- **Step 5.** The log lines and `status()` are above. Screenshots `02-stuck-waiting-for-result.jpg` and `03-after-in-place-unlock.jpg` are in `docs/images/live/2026-12-20-stuck-catch-in-place/`. The first is named for what was intended. It was taken 7.4 s after the answer, just after the call, and shows the prompt back and the hold raised.

### The defect run 2 found, and its fix

- **What.** After a verified call, the same catch could raise the hold again. A prompt clears the latch, and the next tick without a prompt found the same pending win and latched it again. The run stayed paused until the next prompt. Live: 26 s, with the banner "the game has not answered the last catch … reload the game to recover". The re-marks also overwrote the latch evidence with the game's after-state, so the hold line lost `game lock waiting-for-result` and `recovered in place (253 ms)`. It read `game lock none · … · fishing true · can catch true`.
- **Why it matters.** The owner has Auto-recover off, so it was a misleading hold. With Auto-recover on, the raised-again latch starts the 60 s reload grace, and a bite slower than that would reload away the recovery. The manual test of 2026-12-20 saw a bite 63.7 s after the cast.
- **Cause.** M2 wired step 3c but did not stop the latch for a catch that got the call. The simulator scenario ended at the tap, so it never ticked without a prompt. Nothing in the game changed, and the call itself worked.
- **Fix (04:55 UTC).** `resultMissingDue` in `src/diagnostics.js` returns false for a catch whose attempt number equals `inPlaceUnlockAttempt.n`. One condition and its comment. A failed call keeps its latch, because nothing clears it.
- **Tests.** Two new ones, both failing on the code before the fix and passing after: "a catch that got the in-place call is never latched again" in `tests/in-place-recovery.test.js`, and "simulator: after the in-place call the hold does not come back while the line waits for a bite" in `tests/simulator.test.js`. No existing assertion changed.
- **Checks after the fix**: the two new tests 2 passed, 0 failed; `node build-userscript.js` wrote 1,196,671 bytes, exit 0; `npm run typecheck` exit 0; `node --test` 1128 passed, 0 failed, 38.5 s; `git diff --check` clean. After staging, on 2026-12-20 05:02 UTC: the six focused files of spec section 8, 247 passed, 0 failed, 35.0 s; `bash .promptkit/scripts/check-doctor.sh` exit 0; `git diff --cached --check` clean; 24 files staged.
- **Not yet shown**: the fixed build on the real game. The build in the owner's tab is the one from before the fix.

### Run 3, the fixed build (05:07 UTC): passed

- **Build.** `dist/autofish.user.js`, sha256 `2103498a36aa20a8…`, 1,196,671 bytes, loaded at 05:05:24 UTC the same way as before: the installed script held back for one page load, and nothing in Tampermonkey changed. This time the run continued by itself across the reload: "page reloaded externally · run continued", `lastExternalReload` `{ navType: 'reload', owned: true, resumed: true, reason: 'resumed' }`. The switch came back on from its saved setting.
- **Method.** As in run 2. At 05:07:09 UTC one message of 875 bytes carrying `"fishing-result"` was held back. Eleven other messages had passed through the wrapper before it.
- **Timeline**, in seconds after the held-back answer:

| At | What happened |
| :--- | :--- |
| −1.38 | The dial closes as a win. |
| +0.00 | Message held back. Read 75 ms later: lock exactly `waiting-for-result`, `isFishing` false, `canCatchFish` false. The incident's state. |
| +8.35 | `result missing`, with the latch evidence: `lock ["waiting-for-result"]`, `isFishing` false, `canCatch` false, fish Walleye (Uncommon), `dialCause` `tap`, `challenge` `25f5dbb1`, `sinceDialCloseMs` 9696. `in-place unlock call` in the same tick, `heldMs` 9696. |
| +8.45 | `in-place unlock refused`, `why: "lock-absent"`: on the next tick the lock was already gone, before the prompt was seen. Logged once, as designed. |
| +8.61 | `in-place unlock`, `ok: true`, `verifyMs` 305. `stats.inPlaceUnlocks` is 1. |
| +8.72 | `result missing cleared`, `why: "cast prompt"`. No further `result missing` line for this catch: the fix holds. |
| +8.80 | `resume`. The hold lasted 0.45 s. In run 2 it lasted 27 s. |
| +12.4 | Screenshot 05: the panel reads RUNNING, no hold banner, the line is out. |
| +35.9 | `dial locked` on the next bite. |
| +43.1 | `catch logged`, `attempt caught`. |

- **No reload.** The marker set before the run was still there, and the page had one navigation entry.
- **The Diagnostics hold line, read live after the run**: "last hold: no card text at all · shape narrow · cream 0.03 · 9.7 s after the dial · recovered in place (305 ms) · game lock waiting-for-result · fish Walleye (Uncommon) · dial by tap · fishing false · can catch false · challenge 25f5dbb1".
- **`status()`**: `lastResultMissing` is the latch evidence plus `recovered: "in-place"`, `recoverMs: 305`, `recoverWhy: null`. `lastInPlaceUnlock` `{ n: 2, heldMs: 9696, verifyMs: 305, ok: true, why: null }`. `inPlaceUnlockAttempt` `{ n: 2, reasons: ["waiting-for-result"] }`. `stats` `{ inPlaceUnlocks: 1, resultMissing: 1 }`.
- **Spec section 9 step 3, check by check, on the fixed build.** The latch: 9.7 s after the dial closed here, against 8.0 s in run 2. Most likely cause: the tool call that puts the socket handler back forces a garbage collection, and it took 8.4 s this time (5.2 s in run 2), across the moment the latch was due, which would have paused the page's own loop with it. That is instrumentation, not the bot. It was not measured directly. The call: yes. The cast prompt back: yes. The latch cleared, and for good: yes. No reload: yes. `stats.inPlaceUnlocks` at 1: yes. The next catch logged normally: yes, at +43.1 s.
- **Screenshots**: `04-fixed-stuck-waiting-for-result.jpg` (+8.68 s: the hold, "no result for 0 s", no prompt on screen) and `05-fixed-after-in-place-unlock.jpg` (+12.4 s: RUNNING, the line out), in `docs/images/live/2026-12-20-stuck-catch-in-place/`.
- **Cost**: one catch (Walleye, Uncommon) that the server credited and the bot did not see.

### The tab was put back (05:10 UTC)

- 05:10 UTC: the saved settings were put back byte for byte from the copy parked in the tab's `sessionStorage`, so the saved switch is gone again, and the temporary copy was removed.
- 05:10:36 UTC: one plain reload. The installed 3.9.125 is back: `status()` has no `inPlaceRecover` key, and the panel has no switch row. The run continued by itself again: "page reloaded externally · run continued", `resumed: true`, 108 catches.
- 05:11 UTC: running and fishing at the spot, on the installed build, with the settings as before (`autoRecover` false, `continueAfterReload` auto).

### What is still open

- **Auto-continue after a reload.** It continued the run on the last two reloads (05:05 and 05:10 UTC, the heartbeat on phase `running` each time) and did not on the first two (03:37 and 03:46 UTC). The cause of the first two is not established. Separate from this feature.
- **The game's own disconnect** after the first load: not established.
- **Not shown live**: a natural stuck catch, a server that does not answer. The gate reproduces the client's state of it, not its cause.
- **Why the server's answer never completed in the incident**: still open. The network traffic was not recorded.

### Checks at the M5 checkpoint (2026-12-20, 05:18 to 05:19 UTC, this checkout)

| Command | Result | Exit code |
| :--- | :--- | :--- |
| `node --test`, first run | 1127 passed, 1 failed, 53.0 s. The failure is "live-evidence probe, snapshot, screenshot and watch run end to end against the CDP stub" in `tests/live-evidence.test.js`, a file this task does not touch (6.07 s in that run, 3.2 s alone). The game was running in the browser, and this machine is known to fail one time-budgeted test that way. | 1 |
| `node --test tests/live-evidence.test.js`, alone | 7 passed, 0 failed | 0 |
| `node --test`, second run | 1128 passed, 0 failed, 51.8 s | 0 |
| `npm run typecheck` (`tsc --noEmit`) | no errors | 0 |
| `node --test tests/docs.test.js` | 4 passed, 0 failed | 0 |
| `bash .promptkit/scripts/check-doctor.sh` | exit 0; `docs-drift` OK 10/10; `state-freshness` 136 lines / 5,390 tokens | 0 |
| `bash .promptkit/scripts/validate-plan-handoff.sh` with the approval table's identity | `PLAN-HANDOFF VALID` | 0 |
| `git diff --cached --check` | clean. 27 files staged. 0 carriage-return bytes in every edited text file. | 0 |

No test was changed for this. The earlier full runs of the day were 1126 passed at M4 and 1128 passed after the fix.

## Acceptance (2026-12-20, after M5 sign-off)

The owner signed off M5 (reply `go`). AC-01 to AC-10 were checked against the code, the tests and the recorded live-gate evidence, and every criterion passed. All ten are marked `Pass` in the Acceptance criteria list above.

| Check (this checkout, Git Bash) | Result | Exit code |
| :--- | :--- | :--- |
| `node --test tests/in-place-recovery.test.js tests/result-missing.test.js tests/simulator.test.js tests/panel.test.js tests/panel-render.test.js tests/docs.test.js` | 247 passed, 0 failed | 0 |
| `node --test` | 1128 passed, 0 failed, 40.7 s | 0 |
| `node node_modules/typescript/bin/tsc --noEmit` | no errors | 0 |
| `git diff --cached --check` / `git diff --check` | clean | 0 |
| `bash .promptkit/scripts/check-doctor.sh` | exit 0; `docs-drift` OK 10/10; `state-freshness` OK 136 lines / 5,390 tokens | 0 |
| Code read for AC-01, AC-02, AC-07, AC-08 | single call site under the switch and nine guards; rule comment; tooltip text; state reset in status | read |
| Live gate (AC-10) | passed in run 3 on the fixed build, with timeline, `status()`, Diagnostics line and screenshots | recorded |

- **Dist**: checked by the full suite (the committed-dist freshness test in `tests/fishserve.test.js` passed).
- **Outside the task**: `PROMPTKIT.md` has an unstaged edit (checkout-scope note for native Windows). It is not staged and not part of this task.
- **Not done**: no commit, push or release.

## Assumptions on record

Spec section 6 holds six provisional decisions (D1 to D6): the call timing, the cap, the verification window, the switch's place and default, the lack of a session-log row, and the shape of the live gate. Each has an impact-if-wrong and a way to check it. They become decisions when the owner accepts them at plan approval or changes them in `pk:grill`.

## `docs/STATE.md`

Deliberately not edited in the planning round. The file was at 135 lines and 5,353 of 6,000 guarded tokens (measured by the doctor script on 2026-12-20), just under the 90% flush line, and it is owned by `pk:checkpoint`. The task entered Section 2 as one bullet at the M1 checkpoint (5,390 tokens after). Section 3 and Section 3A are unchanged: the projection keeps naming the published release, and this record owns the pointer. The Section 8 and Section 9 rows follow at the closing checkpoint.
