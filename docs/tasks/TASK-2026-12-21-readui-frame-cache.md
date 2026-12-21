# TASK-2026-12-21 — readUI CSS frame cache with resize invalidation, 3.9.129 A3 Option B re-capture (L2)

- **Task ID**: `TASK-2026-12-21-readui-frame-cache`
- **Task Record**: `docs/tasks/TASK-2026-12-21-readui-frame-cache.md`
- **Status**: **IMPLEMENTED, VALIDATED AND COMMITTED `cfb6f3d`; RELEASED IN 3.9.129 (2026-12-21; tag `v3.9.129` → `01aeac5`; CI `50807856944`; source/mirror 1,225,494 / `d01531c7…`; fresh-profile PASS 13.4 s).** A3 Option B re-capture PASSED C1–C5 on the 3.9.129 build; W1 overall awaits owner acceptance; W2 unchanged.
- **Ceremony Level**: 2 (Controlled) — read-path frame cache in `autofish.js`, focused tests, version bump to 3.9.129, rebuilt dist, live A3 Option B capture, review note and docs; no gate/threshold/detector change; any release, tag or push is L3 and needs separate owner approval.
- **Specification**: `docs/specs/2026-12-21-readui-frame-cache.md`
- **Execution Scope**: `autofish.js` (cached detector frame for `uiCssSize` and resize invalidation), `tests/perf.test.js`, `package.json`, `package-lock.json`, `dist/autofish.user.js` (3.9.129 build), `AUTOFISH.md`, `docs/releases/3.9.129.md`, `docs/specs/2026-12-21-readui-frame-cache.md`, `docs/tasks/TASK-2026-12-21-readui-frame-cache.md`, `docs/reviews/2026-12-21-3.9.129-a3-option-b.md`, `docs/README.md`, `docs/STATE.md`, `docs/STATE-ARCHIVE.md`, live evidence `docs/perf/2026-12-21-3.9.129-a3-*`, screenshot `docs/images/live/2026-12-21/2026-12-21-3.9.129-w1-a3-restored.*`; gate/A3 records updated only to record the capture result; no gate, threshold, detector, profiler or harness gate change.
- **Execution State**: ReadUI frame cache implemented and validated 2026-12-21: focused perf+coords 59/59, typecheck 0, build 3.9.129 1,225,494 / d01531c7…, full suite 1149/1149, docs 4/4, doctor 0, git diff --check clean; live A3 Option B re-capture on 3.9.129 PASSED C1–C5 (C4 lockDial +10.75% within ±20%; clean 60 s profile 8.22%, 2 windows/side, 0 rejected); review written; W1 A3 Option B passes on the 3.9.129 build, W1 overall awaits owner acceptance; version 3.9.129; committed `cfb6f3d`; published 2026-12-21 (tag `v3.9.129` → `01aeac5`; CI `50807856944`; fresh-profile PASS 13.4 s).
- **Next Action**: Released in 3.9.129 (tag `v3.9.129` → `01aeac5`; publication record committed); W1 overall awaits owner acceptance; W2 held under D2; do not move tags v3.9.120..v3.9.129.
- **Mapped `pk:tasks` Status**: done — committed `cfb6f3d`; readUI frame cache, 3.9.129 build, A3 Option B re-capture (C1–C5 PASS, lockDial +10.75%, clean profile) and review recorded; published in 3.9.129 (2026-12-21); W1 overall not yet accepted
- **Active Task Pointer**: `TASK-2026-12-21-3.9.129-release` (this task committed `cfb6f3d`)
- **Owner / Current Actor**: `Buffy`
- **Current Actor**: `Buffy`
- **Start Time**: 2026-12-21
- **Current Revision**: 3.9.129 published 2026-12-21 (tag `v3.9.129` → `01aeac5`; commits `24336e1` A3 harness/capture, `cfb6f3d` readUI frame cache; base published 3.9.128 tag `v3.9.128` → `0e16663`); A3 Option B re-capture PASSED; W1 overall awaits owner acceptance; W2 not passed.
- **Related**: A3 Option B `docs/specs/2026-12-21-a3-gate-option-b.md` / `docs/tasks/TASK-2026-12-21-a3-gate-option-b.md` (gate/thresholds unchanged); rerun evidence `docs/perf/2026-12-21-3.9.128-rerun-a3-*`; reviews `docs/reviews/2026-12-21-3.9.128-a3-option-b.md` and `docs/reviews/2026-12-21-3.9.129-a3-option-b.md`; live gates `docs/tasks/TASK-2026-12-20-3.9.128-live-gates.md`; W1 repair `docs/specs/2026-12-20-3.9.128-w1-perf-repair.md`.

## Owner instruction (2026-12-21)

"The rerun phase split shows the lockDial gap is all in grab. Cut the per-read getBoundingClientRect from readUI by caching the CSS frame with resize invalidation, in a separate next-version task without changing the gate or thresholds, then re-run A3 Option B and record the result."

## 1. Scope

1. **Frame cache (`autofish.js`)**: `uiCssSize()` now calls `readUIFrame()`, which caches `{ canvas, left, top, w, h, cw, ch }` and calls `getBoundingClientRect()` only on a miss. `invalidateReadFrame()` clears the cache on `window` resize, `document` fullscreenchange, `visualViewport` resize, the canvas `ResizeObserver` callback and `resetSurface()`; a hit also requires the same canvas, unchanged backing-store width/height and a connected canvas, so canvas swap, backing-store change and disconnect refresh on use. `uiFrame()` stays the live boundary read (`cssPoint`, `F.zones`, reports); a refresh updates the display-only `uiFrameCache`/`uiFrameCacheAt`, and `canvasDprForReport()` prefers the cached detector frame. No detector threshold, calibration, throttle, snapshot cache, loop or profiler change; no harness gate/threshold change.
2. **Tests**: new VM test in `tests/perf.test.js` drives the real `readUIFrame`/`uiCssSize` code: 4 extra detector reads add 0 `getBoundingClientRect` calls; window resize, fullscreenchange, visualViewport resize and ResizeObserver callback each force exactly one new read with the updated frame; backing-store width change refreshes on use; canvas swap reads and observes the new canvas and drops the old observation; a disconnected canvas is never served from cache. Structural guards assert `uiCssSize` uses `readUIFrame()` and not `uiFrame()`, while `uiFrame()` keeps `getBoundingClientRect()`.
3. **Next version**: `package.json` and `package-lock.json` moved 3.9.128 → **3.9.129**; `node build-userscript.js` rebuilt `dist/autofish.user.js`; `AUTOFISH.md` gets a 3.9.129 section and Status line; `docs/releases/3.9.129.md` added as a candidate note; `docs/README.md` rows and `docs/STATE.md` updated within the guard (archived older §8 rows via `scripts/state-archive.js`). Commit, tag, release and publish are handled under the later owner instruction (2026-12-21T12:52:36Z, `docs/releases/3.9.129-publication-plan.md`).
4. **Live A3 Option B re-capture**: loaded the 3.9.129 dist into the live tab with the same injection sequence as harness restores (panel unmount, storm key clear, evaluate dist, wait mount/running; run `1797849817749` preserved, `continued:false`), then ran the documented `w1-a3` command with the same gate and thresholds. Result recorded in `docs/reviews/2026-12-21-3.9.129-a3-option-b.md`; gate/A3 records updated only to record the outcome.

**Non-goals**: gate or threshold changes; detector, calibration, throttle, snapshot cache or loop changes; `F.perf()`/`pickPerf` changes; editing old 3.9.128 evidence/reviews; release/tag/push/commit.

## 2. Files changed

- `autofish.js` — detector frame cache (`readFrame`, `invalidateReadFrame`, `watchReadFrameResize`, `observeReadFrame`, `readUIFrame`), `uiCssSize()` uses `readUIFrame()`, `resetSurface()` invalidates, `canvasDprForReport()` prefers the fresh `readFrame`.
- `tests/perf.test.js` — new cache/invalidation VM test + structural guards.
- `package.json`, `package-lock.json` — version 3.9.129.
- `dist/autofish.user.js` — rebuilt 3.9.129 artifact (1,225,494 bytes / SHA-256 `d01531c71a80c0cb3858407cdcac50ea42870337417ed3e33a0019222fe8c0d5`).
- Docs — new spec, this task record, review `docs/reviews/2026-12-21-3.9.129-a3-option-b.md`, release candidate note `docs/releases/3.9.129.md`, `AUTOFISH.md`, `docs/README.md`, `docs/STATE.md` + `docs/STATE-ARCHIVE.md` archive flush, and result addenda in the A3 Option B spec/task and live-gate task.
- Evidence — `docs/perf/2026-12-21-3.9.129-a3-{compare,candidate-window-1,candidate-window-2,control-3.9.93-window-1,control-3.9.93-window-2,control-restore-1,control-restore-2,control-restore,profile-60s,profile-raw,candidate-load}.json`; archived interrupted first invocation under `docs/perf/2026-12-21-3.9.129-a3-interrupted-profile/` (18 files, disclosed); screenshot `docs/images/live/2026-12-21/2026-12-21-3.9.129-w1-a3-restored.png` + sidecar + updated `SHA256SUMS` (4 entries).

## 3. Acceptance checklist

- [x] AC-1 Frame cache in `uiCssSize()` with full invalidation and live `uiFrame()` kept.
- [x] AC-2 Focused VM/structural tests prove hit and each invalidation path.
- [x] AC-3 3.9.129 bump/build; focused, typecheck, full suite, docs, doctor, diff check pass (§4).
- [x] AC-4 Live A3 Option B re-capture on 3.9.129 with C1–C6 review and phase split.
- [x] AC-5 Docs updated (spec, task, review, release candidate note, README, AUTOFISH, STATE within guard).

## 4. Validation

| Check | Command / action | Result |
|---|---|---|
| Focused tests | `node --test tests/perf.test.js tests/coords.test.js` | **PASS** — 59/59, 0 fail |
| Typecheck | `wsl.exe -d Ubuntu -- bash -lc 'cd /home/heyloey/personal/lofitown-autofishing && npm run typecheck'` (Windows `tsc` platform package unavailable, as before) | **PASS** — exit 0 |
| Build | `node build-userscript.js` | **PASS** — `dist/autofish.user.js` 1,225,494 bytes / SHA-256 `d01531c71a80c0cb3858407cdcac50ea42870337417ed3e33a0019222fe8c0d5`; header `// @version      3.9.129`; `node --check autofish.js` exit 0 |
| Full suite | `node --test --test-concurrency=2` | **PASS** — 1149/1149 pass, 0 skipped, 0 fail (first run before docs were written failed only the 3 docs index/version checks: 1146 pass, 3 fail; no code test failed) |
| Docs test | `node --test tests/docs.test.js` | **PASS** — 4/4, exit 0 |
| Doctor | `bash .promptkit/scripts/check-doctor.sh` | **PASS** — exit 0; `docs-drift` OK 10/10; at task close `state-freshness` WARN(near guard) tokens 5,951/6,000 (headroom 49); final release-prep run OK 145 lines / 5,392 tokens |
| Diff check | `git diff --check` | **PASS** — clean |
| Live candidate load | `/tmp/load-3129.js` (same sequence as harness `injectDist`) → `docs/perf/2026-12-21-3.9.129-a3-candidate-load.json` | **PASS** — before 3.9.128 running on run `1797849817749`; after 3.9.129 running, panel mounted, `startedAt` preserved, PiP off, guard 0, storm key cleared, mount 828 ms, `continued:false`; probe 12:07:09Z `build.matches:true` |
| Live A3 Option B re-capture | `node scripts/live-evidence.js w1-a3 --cdp http://127.0.0.1:9110 --front --view 1170x874 --dpr 1 --seconds 20 --min-windows 2 --max-windows 6 --min-episodes 3 --retries 2 --prefix docs/perf/2026-12-21-3.9.129` | **PASS** — exit 0; 2 rounds (2 windows/side), 0 rejected, `stoppedReason:"min-windows-and-episodes-reached"`; all 7 gate checks + 6 environment checks true (`gateLower40:false` is C6 info only); clean 60 s profile 8.22% detector share, 0 focus losses; C1–C5 PASS; details in the review note and §5 |
| Screenshot | `node scripts/live-evidence.js screenshot ... --out docs/images/live/2026-12-21/2026-12-21-3.9.129-w1-a3-restored.png` | **PASS** — 155,815 bytes / `e087dd83…`, sidecar, `SHA256SUMS` 4 entries; viewed (v3.9.129 RUNNING, 1h 31 flow, 119 catches, PiP off, guard 0); first shot caught a transient stall-retry pause and was replaced |

## 5. Live capture result (2026-12-21, 12:13:22Z–12:15:54Z)

- **Verdict: A3 Option B PASSED on candidate 3.9.129** — C1 PASS (`findBubble` 42.54 vs 93.06 ms/s, 54.29% lower; snapshot 22.41 vs 46.88 ms/s, 52.20% lower), C2 PASS (fullRes readbacks 40.59 vs 57.23/s; candidate snapshot real reads 6.62/s, control counter n/a), C3 PASS (3 vs 3 prompt episodes; missed 0/0; latency p95 400.5 vs 510.8 ms, limit ≤600.8), C4 PASS (`lockDial` 23.59 vs 21.30 ms/s = +10.75% inside ±20% band 17.04–25.56; invariants unchanged), C5 PASS (clean 60 s profile, 39,533 samples, 8.22% detector share, 0 focus losses/refocus), C6 info only (`ms/call` 2.3218 vs 0.6770, `lowerPct -242.95%`, `gateLower40:false`).
- **Phase split**: candidate `grab` **2.346 ms/call** (621.6 ms pool / 265 calls) vs 7.30 ms/call in the 3.9.128 rerun; `mask` 0.173 (was 0.16), `scan` 0.848 (was 0.95), `refine` 0.170 (was 0.29), `memo` 0.000 (was 0.00). Clean-profile `getBoundingClientRect` self time 63.4 ms total / 13.4 ms under `F.lockDial` (was 664.8 / 110.5 ms). Candidate lockDial ms/call 3.5619 vs control 3.1443; calls 265 vs 271.
- **Execution**: candidate injected 12:07:07Z; capture 12:13:22Z–12:14:49Z; profile 12:14:53Z–12:15:54Z; restores 12:14:07Z and 12:14:52Z (version 3.9.129, running, same run `1797849817749`, storm cleared, PiP off, guard 0); all windows focused/visible before and after, PiP off, guard 0, overlay 0, same `startedAt`.
- **Disclosed interruption**: the first invocation with prefix `docs/perf/2026-12-21-3.9.129-a3` (double `-a3` filenames) was stopped by the command time limit during its 60 s profile after 5 accepted windows/side; partial compare had all gate checks true and one rejected candidate round-1 attempt (focus loss, retried); archived in `docs/perf/2026-12-21-3.9.129-a3-interrupted-profile/`, not used for the verdict.
- **W1 disposition**: A3 Option B passes on the 3.9.129 candidate chain; W1 `speed-calibration-matrix` overall awaits owner acceptance (idle PASS; A2 accepted on the 3.9.128 chain); W2 unchanged (not passed). Final live tab state after capture: version 3.9.129, same run, running, guard 0, overlay 0.

## 6. Review and close-out

- Committed `cfb6f3d` on top of `24336e1` (A3 Option B harness/capture) and prior local commits; published 2026-12-21 as part of 3.9.129 (release commit `01aeac5`, tag `v3.9.129`, CI `50807856944`, source/mirror 1,225,494 / `d01531c7…`, fresh-profile PASS 13.4 s); plan `docs/releases/3.9.129-publication-plan.md`, release task `TASK-2026-12-21-3.9.129-release`.
- Doctor: exit 0; `docs-drift` OK 10/10 (STATE §3A matches this record's shared fields); `state-freshness` WARN(near guard) tokens 5,951/6,000 (advisory; §4); `docs/STATE.md` was flushed with `node scripts/state-archive.js` (3 §8 rows moved; 146 → 143 lines, 5,916 → 5,315 tokens before this task's edits).
- Residual: `lockDial` still 3.6% higher per call than control whole-call (inside the ±20% sanity band); phase timers exist on the candidate only; gBCR attribution is profile self-time ancestor analysis; single capture session (2 windows/side minimum, 3 prompt episodes/side at round 2); interrupted earlier invocation disclosed and archived. No gate/threshold/detector change.
