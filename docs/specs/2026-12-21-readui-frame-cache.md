# SPEC-2026-12-21 — 3.9.129 readUI frame cache: stop forcing layout on every detector read (L2)

- **Status**: **IMPLEMENTED, VALIDATED AND COMMITTED `cfb6f3d` (2026-12-21); RELEASED IN 3.9.129 (2026-12-21, tag `v3.9.129` → `01aeac5`, CI `50807856944`, source/mirror 1,225,494 / `d01531c7…`, fresh-profile PASS 13.4 s).** A3 Option B re-capture on 3.9.129 **PASSED C1–C5** with the gate and thresholds unchanged; W1 overall awaits owner acceptance; W2 unchanged.
- **Ceremony Level**: 2 (Controlled) — runtime read-path cache in `autofish.js`, focused tests, version bump to 3.9.129, rebuilt dist, live A3 Option B capture, review note and docs; any release, tag or push is L3 and needs separate owner approval.
- **Task Record**: `docs/tasks/TASK-2026-12-21-readui-frame-cache.md`
- **Review**: `docs/reviews/2026-12-21-3.9.129-a3-option-b.md`
- **Related**: A3 Option B rule `docs/specs/2026-12-21-a3-gate-option-b.md` (gate and thresholds unchanged); A3 task `docs/tasks/TASK-2026-12-21-a3-gate-option-b.md`; rerun evidence `docs/perf/2026-12-21-3.9.128-rerun-a3-*`; first capture review `docs/reviews/2026-12-21-3.9.128-a3-option-b.md`; W1 runtime repair `docs/specs/2026-12-20-3.9.128-w1-perf-repair.md`; W1 A2 outlier fix `docs/specs/2026-12-21-w1-a2-outlier-fix.md`.

## Owner instruction (2026-12-21)

"The rerun phase split shows the lockDial gap is all in grab. Cut the per-read getBoundingClientRect from readUI by caching the CSS frame with resize invalidation, in a separate next-version task without changing the gate or thresholds, then re-run A3 Option B and record the result."

## 1. Problem and evidence

- The phase-instrumented A3 Option B rerun (2026-12-21, `docs/perf/2026-12-21-3.9.128-rerun-a3-*`) split `lockDial` into `grab`, `mask`, `scan`, `refine` and `memo`. Pooled candidate `lockDial` was 62.74 ms/s vs 42.86 ms/s control (+46.4%, outside ±20%); the candidate was faster in `mask` (0.16 vs 0.16 ms/call), `scan` (0.95 vs 0.96), `refine` (0.09 vs 0.29) and `memo` (0.00), while `grab` was **7.30 vs 4.96 ms/call**.
- `grab` is the detector read: `readUI()` → `uiCssSize()` → `uiFrame()` → `uiCanvas.getBoundingClientRect()`. The 60 s profiles on the 3.9.128 build attribute **664.8 ms / 61.6 s** to `getBoundingClientRect`, of which **110.5 ms** is under `F.lockDial` (about 0.25–0.28 ms per call; the 3.9.127 profile showed 110.8 ms under `F.lockDial`). `readUI` self time is only 16.8 ms.
- The UI canvas's CSS size only changes when the viewport, fullscreen state, layout or canvas changes. Reading the rect on every detector read forces style/layout work that the read does not need.

## 2. Change

- **Runtime (`autofish.js`) — implemented**: `uiCssSize()` uses the cached detector frame `readUIFrame()` (no longer `uiFrame()`); `readUI()` keeps calling `uiCssSize()`. `readUIFrame()` reads `getBoundingClientRect()` on a cache miss and returns the cached `{ canvas, left, top, w, h, cw, ch }` on hits. Invalidation:
  - `window` `resize`, `document` `fullscreenchange`, `visualViewport` `resize` when present (listeners installed once on first read);
  - a `ResizeObserver` on the current UI canvas (layout-only size changes);
  - on use: canvas identity change (`uiCanvas` swap / surface re-resolution), backing-store width/height change, or a disconnected canvas;
  - `resetSurface()` calls `invalidateReadFrame()`.
  - A refresh also updates the display-only `uiFrameCache`/`uiFrameCacheAt`; `canvasDprForReport()` prefers the cached detector frame, so `readback.readScale` keeps reporting the real canvas ratio. `uiFrame()` itself stays a live read for DOM boundary conversions (`cssPoint`, `F.zones`, click mapping). `uiCssSizeForReport()` is unchanged.
- **Tests — implemented**: `tests/perf.test.js` adds a VM test that drives the real `readUIFrame`/`uiCssSize` code: repeated detector reads make one `getBoundingClientRect` call; window resize, fullscreenchange, visualViewport resize and ResizeObserver callback each force exactly one new read with the updated frame; backing-store width change refreshes on use; canvas swap reads/observes the new canvas and drops the old observation; a disconnected canvas is never served from cache. Structural guards assert `uiCssSize` uses `readUIFrame()` and not `uiFrame()`, while `uiFrame()` keeps `getBoundingClientRect()`. Existing `readUI` path and `coords` guards stay intact.
- **Version — done**: `package.json` and `package-lock.json` moved 3.9.128 → **3.9.129**; `node build-userscript.js` writes the 3.9.129 header (`dist/autofish.user.js` 1,225,494 bytes / `d01531c71a80c0cb3858407cdcac50ea42870337417ed3e33a0019222fe8c0d5`); `AUTOFISH.md` has a 3.9.129 entry and matching Status line; `docs/releases/3.9.129.md` is the unreleased candidate note; `docs/STATE.md` names the 3.9.129 candidate while the RELEASE-STATUS block stays at published 3.9.128. No tag, release, publish or push.
- **Live evidence — done**: the 3.9.129 build was injected into the live tab (same sequence as harness restores; live run `1797849817749` preserved, running, PiP off, guard 0), then A3 Option B was re-run with the documented command, same gate and thresholds. Result, per-window/pooled numbers and `lockDial` phase split are in `docs/reviews/2026-12-21-3.9.129-a3-option-b.md`; evidence under `docs/perf/2026-12-21-3.9.129-a3-*` (plus one archived interrupted invocation, disclosed).

## 3. Non-goals

- No change to the A3 Option B gate, thresholds (±20% `lockDial`, 40% lower `findBubble`/snapshot ms/s, readbacks not higher, prompt parity ≥3 episodes/side, missed rate ≤ control + 0.02, p95 ≤ control + 90 ms, clean 60 s profile ≤15%, invariant checks) or to the harness comparison logic.
- No detector, threshold, calibration, throttle, snapshot cache, loop or profiler change; no `F.perf()`/`pickPerf` change.
- No change to `uiFrame()` semantics at DOM boundaries; no release, tag move, publish or commit/push without owner instruction; no edits to the 3.9.128 capture/rerun evidence or historical reviews.

## 4. Acceptance criteria

- **AC-1 — Cache implemented: DONE.** `uiCssSize()` uses `readUIFrame()`; `getBoundingClientRect` is not called on every read; invalidation covers window resize, fullscreenchange, visualViewport resize, ResizeObserver, canvas swap, backing-store change and disconnect; `uiFrame()` remains live for boundary conversions.
- **AC-2 — Tests: DONE.** Focused test proves repeated reads use one rect read and each invalidation source refreshes the frame; existing `readUI`/`uiCssSize`/coords guards pass (perf+coords 59/59).
- **AC-3 — Build and local checks: DONE.** Version 3.9.129 in `package.json`/`package-lock.json` and built dist; focused tests, typecheck, one build, full suite (1149/1149 pass), docs test (4/4), doctor (exit 0) and `git diff --check` pass; results in the task record.
- **AC-4 — Live A3 Option B re-capture: DONE — PASSED C1–C5.** Same-scene alternating capture on candidate 3.9.129 vs control v3.9.93 (1170×874 DPR 1, same run, PiP off, guard 0), 2 accepted windows/side, 0 rejected, clean 60 s profile; C1 PASS (findBubble 54.29% lower, snapshot 52.20% lower), C2 PASS (fullRes 40.59 vs 57.23/s), C3 PASS (3 vs 3 episodes, missed 0/0, p95 400.5 vs 510.8 ms), C4 PASS (`lockDial` 23.59 vs 21.30 ms/s, +10.75% within ±20%; `grab` 2.35 ms/call vs 7.30 on the 3.9.128 rerun), C5 PASS (8.22% detector share, 0 focus losses), C6 info only; recorded in the dated review note.
- **AC-5 — Docs: DONE.** Spec, task record, review note, release candidate note, `docs/README.md` rows, `AUTOFISH.md`, and `docs/STATE.md` within the state guard; gate/A3/live-gate records updated only to record the result; W1 wording keeps owner acceptance pending; no gate/threshold change.

## 5. Verification

- `node --test tests/perf.test.js tests/coords.test.js` → 59/59 pass
- `node build-userscript.js` → 1,225,494 bytes / `d01531c7…`
- `npm run typecheck` (run inside WSL Ubuntu because the Windows TypeScript package lacks its platform binary) → exit 0
- `node --test --test-concurrency=2` → 1149/1149 pass, 0 fail, 0 skipped
- `node --test tests/docs.test.js` → 4/4 pass
- `bash .promptkit/scripts/check-doctor.sh` → exit 0
- `git diff --check` → clean
- Live: `node scripts/live-evidence.js probe --cdp http://127.0.0.1:9110`; `node scripts/live-evidence.js w1-a3 --cdp http://127.0.0.1:9110 --front --view 1170x874 --dpr 1 --seconds 20 --min-windows 2 --max-windows 6 --min-episodes 3 --retries 2 --prefix docs/perf/2026-12-21-3.9.129` → exit 0; review `docs/reviews/2026-12-21-3.9.129-a3-option-b.md`.
