# SPEC-2026-12-21 — A3 gate correction: Option B, total detector cost per second with prompt parity (APPROVED 2026-12-21)

- **Status**: **APPROVED 2026-12-21 (owner) — harness/compare implemented; live Option B capture completed 2026-12-21: C1/C2/C3/C5 pass, C4 FAIL (`lockDial` 33.73 vs 26.77 ms/s, +26.0% vs ±20%); review `docs/reviews/2026-12-21-3.9.128-a3-option-b.md`.** **2026-12-21 re-capture on the 3.9.129 candidate (`TASK-2026-12-21-readui-frame-cache`): PASSED C1–C5 (`lockDial` 23.59 vs 21.30 ms/s, +10.75% within ±20%; clean 60 s profile, 8.22%; 2 windows/side, 0 rejected); review `docs/reviews/2026-12-21-3.9.129-a3-option-b.md`; gate and thresholds unchanged; W1 overall awaits owner acceptance.** Option B replaces the D3 `ms/call` rule for future A3 runs. The 3.9.127/3.9.128 A3 measured fail stays as historical evidence and is not rewritten. Committed `24336e1` (2026-12-21); W1 `speed-calibration-matrix` remains **NOT PASSED** pending owner acceptance of the combined gate (A2 accepted; A3 Option B passes on the 3.9.129 build; 3.9.129 published 2026-12-21, tag `v3.9.129` → `01aeac5`).
- **Ceremony**: L2 (gate rule change) plus explicit owner approval (D3 requires owner approval for an A3 gate change) — **approval recorded 2026-12-21**. Task record: `docs/tasks/TASK-2026-12-21-a3-gate-option-b.md`.
- **Related**: live gates `docs/specs/2026-12-18-3.9.125-live-gates-closeout.md` (D3 superseded 2026-12-21; A3 rule); W1 repair spec `docs/specs/2026-12-20-3.9.128-w1-perf-repair.md`; baseline evidence `docs/perf/2026-12-20-3.9.127-a3-*`; harness `scripts/live-evidence.js` (`A3_WINDOW_BODY`, `promptDetection`, `compare`); A2 outlier task `docs/tasks/TASK-2026-12-21-w1-a2-outlier-fix.md` (capture accepted 2026-12-21 as passing W1 A2 on the 3.9.128 candidate chain).

## 1. Why the current A3 gate is not fair across scan rates

- Current gate (D3): candidate `findBubble` **ms/call** must be ≥40% lower than v3.9.93 control, plus a clean 60 s gate-grade profile.
- Same-scene 20 s baseline (`docs/perf/2026-12-20-3.9.127-a3-compare.json`):

| Metric | Candidate 3.9.127 | Control v3.9.93 | Result |
|---|---|---|---|
| `findBubble` calls (20 s) | 103 (5.15/s) | 2,747 (137.33/s) | candidate calls 96.3% less often |
| `findBubble` total ms | 916.6 | 1,996.5 | — |
| `findBubble` ms/s (share) | 45.82 (4.58%) | 99.81 (9.98%) | **candidate 54.1% lower total time** |
| `findBubble` ms/call | 8.899 | 0.7268 | `lowerPct` **−1,124.41%** (gate fail) |
| Snapshot ms/s | 32.7 | 81.9 | candidate 60.1% lower |
| Snapshot calls/s (`perfRates`, cumulative) | 15.2 | 32.6 | candidate 53.4% fewer |
| `lockDial` calls, ms/s | 160, 27.52 | 160, 26.30 | same work both builds |

- `ms/call = ms/s ÷ calls/s`. v3.9.93 calls `F.findBubble()` every loop step (~7 ms) and the 40/90 ms throttle sits inside `findBubble`, so most calls are cheap early exits that inflate the denominator. The candidate checks `F.nextBubbleAt` before calling (`src/loop.js:510`), so the 103 calls are nearly all real scans (`bubbleScan` delta: finds 102, snapshot calls 99, cache hits 151, real reads 199).
- The ratio therefore rewards frequent cheap calls and penalises fewer, fuller scans — the opposite of the 2026-12-20 owner rule: "Increasing findBubble invocation frequency solely to lower ms/call is not an accepted performance optimization."
- The old evidence has no prompt-quality data (`promptDetection` is missing from both 3.9.127 windows; the control window saw 0 bubbles vs 2 in the candidate), so "cheaper by doing less detection" was never ruled out. The current harness records independent prompt truth (`promptDetection`: game `CAST!/REEL!` sprite vs first non-null `findBubble` return, with episodes, missed, missedPromptRate, latency p50/p95/worst).

## 2. Proposed rule (Option B)

**Gate statement**: on the same live scene, the candidate must do at least 40% less total detector work per second than the v3.9.93 control, with equal prompt detection quality, and pass the clean 60 s profile. `ms/call` stays printed as information only.

### 2.1 Capture design

- Same live scene (Vivid Swamp), same viewport (1170×874 DPR 1), focused and visible before and after each window, PiP off, guard 0, overlay 0, same live run preserved and restored across control injection (`sameLiveRun`, `restoreRunning` checks unchanged).
- Alternate 20 s windows: candidate, control, candidate, control, … At least 2 accepted windows per side, and continue until each side has **≥ 3 prompt episodes** in `promptDetection` (pooled over its accepted windows). If a side still has < 3 episodes after 6 accepted windows per side (2 minutes of capture per side), the quality condition is **not demonstrated** and needs another capture; it never passes silently.
- Both sides are captured with the current harness so `promptDetection`, `readbackDelta`, `perfRates` and the `snapshotPhases` deltas are present for both sides; `bubbleScanDelta` and the snapshot real-read counters exist for the candidate only (the v3.9.93 control does not expose them; treat them as n/a, not 0).
- Raw JSON per window, a combined compare file, screenshots where applicable, and one dated review note with pass/fail per condition. Rejected windows (focus loss, overlay, not running) are retried and disclosed, never hidden.

### 2.2 Pass conditions

- **C1 — Total cost (primary).** Pooled in-window `findBubble` ms/s: candidate ≤ 60% of control (≥ 40% lower), from the 20 s window `table`. Pooled in-window snapshot ms/s: candidate ≤ 60% of control, from the window delta of `snapshotPhases` (draw + upload + read + compare ms) between `perfBefore` and `perfAfter`, divided by the window seconds. Both use in-window deltas, not cumulative `perfRates` averages.
- **C2 — Readback work.** Full-resolution `pixelReadbacksPerSec.fullRes`: candidate not higher than control. `pixelReadbacksPerSec.snapshot` and `bubbleScanDelta.realReads` per second are reported for the candidate; the control's snapshot real-read counter is absent in v3.9.93, so that comparison is n/a and never passes silently.
- **C3 — Prompt detection parity (no "cheaper by skipping").** Pooled `promptDetection`: candidate `missedPromptRate` ≤ control `missedPromptRate` + 0.02; candidate `latencyMs.p95` ≤ control `latencyMs.p95` + 90 ms (one maximum throttle window). Both require ≥ 3 pooled episodes per side; otherwise "not demonstrated" (see 2.1).
- **C4 — Invariants.** Detector thresholds, calibration, `nextBubbleAt` idle backoff, 40–90 ms throttle, 200 ms pixel-miss reuse and 66 ms snapshot cache are unchanged (code diff + focused tests). `lockDial` ms/s within ±20% of control (sanity that the same scene and dial work happened).
- **C5 — Clean 60 s gate-grade profile (unchanged from D3).** 1 ms sampler, zero focus/visibility losses, `clean: true`, `focusGapsZero: true`, detector self-share recorded and within the 15% budget (`withinDetectorBudget15: true`).
- **C6 — Reported information (not pass/fail).** Original `table.findBubble.msPerCall`, `lowerPct`, calls/s, `worstMs`, `raf` frame stats, cumulative `perfRates`, and the A2 idle/tick checks that belong to the same `speed-calibration-matrix` gate.

### 2.3 Harness and compare changes (only after approval)

- `scripts/live-evidence.js` `w1-a3`/compare: keep the existing `ms/call` fields; add pooled comparisons per side (`findBubbleMsPerSec`, `snapshotMsPerSec`, readbacks/s, pooled `promptDetection`) and new checks `gateFindBubbleMsPerSec40`, `gateSnapshotMsPerSec40`, `gateReadbacksNotHigher`, `gatePromptParity`, `gateQualityDemonstrated`. Compute per-window `findBubbleMsPerSec` from `table.findBubble.msPerSec` and `snapshotMsPerSec` from the `perfBefore`/`perfAfter` `snapshotPhases` delta; guard absent control counters (`snapshot.cacheHits`/`realReads`, `bubbleScan`) as n/a, not 0. The old `gateLower40` stays computed and printed for traceability, not used for the pass decision.
- Focused harness test covers the new checks and the alternating-window ordering.
- No change to detector code, thresholds, throttle, caches or the 60 s profiler.
- **Implemented 2026-12-21** (`scripts/live-evidence.js`, `tests/live-evidence.test.js`): `w1-a3` alternates candidate/control 20 s rounds with `--min-windows` (2..6), `--max-windows` (cap 6), `--min-episodes` (floor 3) and `--retries` (default 2), enforces the 1170×874 DPR 1 viewport (`--view`/`--dpr`, default same) before capture, and records rejected attempts as `*-failed.json` in `attempts`/`rejected`; each candidate restore clears the test tab storm key (`clearStormKey`) and records `stormCleared`/`storm`; `promptDetection.latencySamplesMs` carries raw per-episode samples for pooled p95; absent control snapshot counters yield `snapshotDelta: null` and `bubbleScanDelta` cache/real-read counters `null`; `A3_WINDOW_BODY` records `panelPipActive` from the mounted panel's `pipActive()` because control v3.9.93 has no `F.exportDiag`, and PiP-off checks (`a3PipOff`, `candidatePipOff`, `controlPipOff`) use the panel probe with an `exportDiag` fallback; pooled compare adds `findBubbleMsPerSec`, `snapshotMsPerSec`, lockDial ms/s, readbacks/s, `bubbleScanRealReadsPerSec` (candidate; control n/a), pooled `promptDetection`, summed deltas, `windowsPerSide`, `design.viewport`, and checks `gateFindBubbleMsPerSec40`, `gateSnapshotMsPerSec40`, `gateReadbacksNotHigher`, `gatePromptParity`, `gateQualityDemonstrated`, `gateMinWindowsPerSide`, `gateLockDialWithin20`; `gateLower40` stays computed and printed for traceability. Control injection, the control window and the round restore sit in a try/catch: any failure restores the candidate at once (best-effort, storm key cleared, `-a3-control-restore-abort.json` with `abort`, or `restoreFailed: true` plus stderr if restore fails), and `runMonitoredWindow` stores window rejections so a failed control window reaches that restore path instead of an unhandled rejection; no compare/profile is written on abort. Fresh-eyes review fixes are recorded in the task record §6. No runtime, detector, threshold, throttle, cache or profiler change; version stays 3.9.128.

## 3. Non-goals

- No runtime or detector change for A3; no forced call cadence on either build; no increase of `findBubble` call frequency.
- No edits to historical 3.9.127/3.9.128 evidence or reviews; the recorded `ms/call` fail stays as history.
- No W2 change; no version bump, tag, commit or release implied by this draft.

## 4. Acceptance (after owner approval and a separate task record)

- **AC-1 — DONE 2026-12-21** A dated spec/task pair records the approved Option B rule and the D3 supersession; `docs/specs/2026-12-18-3.9.125-live-gates-closeout.md` notes D3 superseded by owner approval.
- **AC-2 — DONE 2026-12-21** Harness compare emits pooled cost, readback and prompt-parity fields and the new checks; old `ms/call` remains reported; focused harness test covers the checks and alternating-window order.
- **AC-3 — DONE 2026-12-21** Same-scene alternating capture: 3 accepted windows per side (all attempt 1, 0 rejected), 5 candidate / 4 control prompt episodes, raw JSON + compare + clean 60 s profile under `docs/perf/2026-12-21-3.9.128-a3-*`, restored-scene screenshot + sidecar + 3-entry `SHA256SUMS` under `docs/images/live/2026-12-21/`; earlier focus-loss invocation archived under `docs/perf/2026-12-21-3.9.128-a3-aborted-focus-run/` and disclosed.
- **AC-4 — DONE 2026-12-21** `docs/reviews/2026-12-21-3.9.128-a3-option-b.md` gives pass/fail per C1–C6 with exact numbers: C1 PASS, C2 PASS, C3 PASS, C4 **FAIL** (`lockDial` +26.0% vs ±20%), C5 PASS, C6 reported only; W1 stays **NOT PASSED**; W2 stays held under D2.
- **AC-5 — DONE 2026-12-21** Focused tests, full suite, typecheck, docs test, doctor and `git diff --check` pass; no version bump or tag move (validation in the task record §4).

## 5. Decision recorded — Option B APPROVED (2026-12-21)

- **APPROVED 2026-12-21 by the owner**: Option B as drafted replaces the ≥40% lower `ms/call` rule for future A3 runs, with the thresholds above: 40% lower `findBubble` ms/s and snapshot ms/s, readbacks not higher, missed-prompt rate margin +0.02, latency p95 margin +90 ms, ≥ 3 prompt episodes per side, clean 60 s profile. D3 is superseded accordingly; options A and C were not chosen. The recorded 2026-12-20 `ms/call` fail remains historical.

## 6. Live capture result (2026-12-21)

- Capture `docs/perf/2026-12-21-3.9.128-a3-compare.json` (+ 3 candidate and 3 control window JSONs, 3 restores, 60 s profile/raw); review `docs/reviews/2026-12-21-3.9.128-a3-option-b.md`; screenshot `docs/images/live/2026-12-21/2026-12-21-3.9.128-w1-a3-restored.png` with sidecar and 3-entry `SHA256SUMS`.
- 3 alternating rounds, 3 accepted windows per side, all attempt 1, 0 rejected; `stoppedReason:"min-windows-and-episodes-reached"`; same live run `1797849817749` preserved; focused/visible, PiP off, guard 0, overlay 0.
- **C1 PASS**: pooled `findBubble` 52.48 vs 116.83 ms/s (55.08% lower); snapshot 27.43 vs 61.28 ms/s (55.24% lower). **C2 PASS**: fullRes readbacks 32.78 vs 52.10/s; candidate snapshot real reads 6.20/s (372 reads), control counter n/a. **C3 PASS**: prompt episodes 5 vs 4, missed rate 0.00 vs 0.25, p95 408.0 vs 606.7 ms. **C4 FAIL**: invariants unchanged, but `lockDial` 33.73 vs 26.77 ms/s = +26.0%, outside ±20% (`gateLockDialWithin20:false`). **C5 PASS**: clean 60 s profile, 1 ms sampler, 37,289 samples, detector self-share 9.34% (≤15%), 0 focus losses. **C6 info only**: `ms/call` 3.0398 vs 0.9009, `lowerPct -237.42%`, `gateLower40:false`.
- Outcome: **A3 Option B NOT PASSED** on C4; W1 `speed-calibration-matrix` stays **NOT PASSED**; no gate/threshold/tuning change; version stays 3.9.128.

## 7. Re-capture on 3.9.129 candidate (2026-12-21)

- After the phase-instrumented rerun localized the C4 gap to `grab` (candidate `lockDial` 62.74 vs 42.86 ms/s, +46.4%; `grab` 7.30 vs 4.96 ms/call), the owner ordered a separate next-version task: cache the CSS frame used by `readUI` with resize invalidation, without changing this gate or its thresholds, then re-run Option B and record the result (`docs/specs/2026-12-21-readui-frame-cache.md`, `TASK-2026-12-21-readui-frame-cache`).
- Re-capture on candidate 3.9.129 vs control v3.9.93 (1170×874 DPR 1, same run `1797849817749`, PiP off, guard 0): 2 accepted windows/side, 0 rejected, clean 60 s profile; **C1 PASS** (`findBubble` 42.54 vs 93.06 ms/s, 54.29% lower; snapshot 22.41 vs 46.88 ms/s, 52.20% lower), **C2 PASS** (fullRes readbacks 40.59 vs 57.23/s; control snapshot real-read counter n/a), **C3 PASS** (3 vs 3 prompt episodes, missed 0/0, p95 400.5 vs 510.8 ms), **C4 PASS** (`lockDial` 23.59 vs 21.30 ms/s = +10.75% within ±20%; `grab` 2.35 ms/call vs 7.30 in the 3.9.128 rerun; profile gBCR under `F.lockDial` 13.4 ms vs 110.5 ms), **C5 PASS** (8.22% detector self-share, 0 focus losses), **C6 info only** (`ms/call` 2.3218 vs 0.6770, `lowerPct -242.95%`, `gateLower40:false`). All gate/environment checks true; review `docs/reviews/2026-12-21-3.9.129-a3-option-b.md`; evidence `docs/perf/2026-12-21-3.9.129-a3-*`.
- Outcome: **A3 Option B PASSED on candidate 3.9.129**; the 3.9.128 C4 fail stays historical. W1 `speed-calibration-matrix` overall awaits owner acceptance (idle PASS; A2 accepted on the 3.9.128 chain; A3 passes on the 3.9.129 candidate); W2 unchanged; no gate/threshold change. Committed `24336e1`; 3.9.129 published 2026-12-21 (tag `v3.9.129` → `01aeac5`).
