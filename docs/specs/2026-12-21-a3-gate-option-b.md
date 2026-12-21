# SPEC-2026-12-21 — A3 gate correction: Option B, total detector cost per second with prompt parity (PROPOSED, awaits owner approval)

- **Status**: **PROPOSED — awaits owner approval.** Not executed. No runtime, harness-gate, threshold or evidence change is made by this draft. The 3.9.127/3.9.128 A3 measured fail stays as historical evidence and is not rewritten.
- **Ceremony**: L2 (gate rule change) plus explicit owner approval (D3 requires owner approval for an A3 gate change). A follow-up task record and live capture are needed only after approval.
- **Related**: live gates `docs/specs/2026-12-18-3.9.125-live-gates-closeout.md` (D3, A3 rule); W1 repair spec `docs/specs/2026-12-20-3.9.128-w1-perf-repair.md`; baseline evidence `docs/perf/2026-12-20-3.9.127-a3-*`; harness `scripts/live-evidence.js` (`A3_WINDOW_BODY`, `promptDetection`, `compare`); A2 outlier task `docs/tasks/TASK-2026-12-21-w1-a2-outlier-fix.md`.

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

## 3. Non-goals

- No runtime or detector change for A3; no forced call cadence on either build; no increase of `findBubble` call frequency.
- No edits to historical 3.9.127/3.9.128 evidence or reviews; the recorded `ms/call` fail stays as history.
- No W2 change; no version bump, tag, commit or release implied by this draft.

## 4. Acceptance (after owner approval and a separate task record)

- **AC-1** A dated spec/task pair records the approved Option B rule and the D3 supersession; `docs/specs/2026-12-18-3.9.125-live-gates-closeout.md` notes D3 superseded by owner approval (only on approval).
- **AC-2** Harness compare emits pooled cost, readback and prompt-parity fields and the new checks; old `ms/call` remains reported.
- **AC-3** Same-scene alternating capture on the live tab (≥ 2 accepted windows per side, ≥ 3 prompt episodes per side or "not demonstrated"), raw JSON + compare + clean 60 s profile saved under `docs/perf/` and `docs/images/live/<date>/`.
- **AC-4** One review note gives pass/fail per C1–C6 with exact numbers; gates stay not passed unless every condition passes; W2 stays held under D2.
- **AC-5** Focused tests, full suite, typecheck, docs test, doctor and `git diff --check` pass; no version bump or tag move.

## 5. Decision needed from the owner

- Approve Option B as the A3 gate (replacing the ≥40% lower `ms/call` rule for future A3 runs) with the thresholds above: 40% lower `findBubble` ms/s and snapshot ms/s, readbacks not higher, missed-prompt rate margin +0.02, latency p95 margin +90 ms, ≥ 3 prompt episodes per side, clean 60 s profile.
- Or keep D3 as is (Option A: another measured `ms/call` fail unless call frequency rises, which the owner rule forbids), or choose Option C (minimal: `ms/s` only now, parity recorded without gating until enough episodes exist).
