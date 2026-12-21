# SPEC-2026-12-21 — W1 A2 outlier fix: ring readout, storm-key clear, boot frame before tick loop (L2)

- **Status**: **ACCEPTED BY OWNER (2026-12-21) — the 2026-12-21 live A2 capture passes W1 A2 on the 3.9.128 candidate chain.** Implemented and locally validated; local commit `8e3cf07`, not pushed; no version bump. W1 `speed-calibration-matrix` overall stays **NOT PASSED** pending A3 under the approved Option B (`docs/specs/2026-12-21-a3-gate-option-b.md`). Validation results: `docs/tasks/TASK-2026-12-21-w1-a2-outlier-fix.md` §4 (focused 267/267, full 1145/1144 pass 1 skipped, typecheck 0, build 1,222,772 / `d90cd654…`, docs 4/4, doctor 0, live A2 3/3 windows p95 3.0/2.0/1.8 ms, ring saved, storm cleared, steady 240 p50 1.1 / p95 2.1; W1 idle live not rerun on the active run).
- **Ceremony**: L2 (Controlled). Touches the panel boot order (`panel.js`), the read-only tick report, the live-evidence harness (`scripts/live-evidence.js`), tests and docs. No gate, threshold, percentile or `tickPerf` accounting change. W1 A2 live capture accepted 2026-12-21; W1 gate overall stays **not passed** pending A3 under approved Option B.
- **Task record**: `docs/tasks/TASK-2026-12-21-w1-a2-outlier-fix.md`
- **Related**: W1 repair spec `docs/specs/2026-12-20-3.9.128-w1-perf-repair.md`; live gates `docs/specs/2026-12-18-3.9.125-live-gates-closeout.md` (A2 gate rule unchanged); 3.9.128 A2 evidence `docs/perf/2026-12-20-3.9.128-a2-*`; analysis and the separate A3 gate spec `docs/specs/2026-12-21-a3-gate-option-b.md` (approved 2026-12-21, harness/compare in progress).
- **Owner request (2026-12-21)**: "Implement the A2 steps 1–3 in a new task record with the validation I listed, and draft the separate A3 gate Option B spec for my approval."

## 1. Problem

- **A2 measured fail on 3.9.128** (`docs/perf/2026-12-20-3.9.128-a2-tick-window-1.json`, `-2.json`): window 1 p50 3 / p95 18.4 ms, window 2 p50 3 / p95 7.7 ms (gate p95 ≤ 4 ms); window 3 rejected (`run-not-running`, `remount-not-running`).
- **p95 of 20 samples is the maximum** (`tickPerfReport()`: `ring[min(len-1, floor(0.95 × len))]`, verified unchanged). One slow sample fails the gate.
- **Sample accounting**: `recordTick()` adds the previous animation-frame paint (`pendingPaintMs`) to the tick time. Tick work was tiny (non-render phases 5.2 / 4.8 ms over 20 ticks); paints averaged 2.9–3.5 ms and one outlier paint per window set the maximum. A read-only probe of the long-running live panel showed steady frames at 1.2–1.7 ms (p50 1.6, p95 2.8 ms over the 240-sample ring).
- **The outliers are the two start-of-window events**: (a) cold mount — `mountInner()` starts the 1 Hz timer, runs the synchronous boot `render()` outside `tickPerf`, then calls `tick()` immediately; the first animation-frame paints after mount run with fresh module state; (b) Diagnostics open — the A2 harness clicks `.perfbox` at call 2 (`togglePerf()` unhides the `.perfjson` `<pre>`, builds the report, sets `layoutDirty` and calls `place()`); the click task itself is not measured, but the card grows and the next paints run with Diagnostics open.
- **The evidence could not say which sample was slow**: `tickPerfReport()` drops the raw ring and phases are cumulative only.
- **Window 3 was a harness artifact**: the panel's storm cap allows 3 auto-continues per 10 minutes per tab (`sessionStorage['autofish.reloads.v1']`); earlier A2 attempts spent the 3 tokens, so the next remount stopped the run instead of continuing it.

## 2. Goals (A2 steps 1–3)

- **G1 — Read-only ring readout (step 1).** `__panel.tickPerf()` returns `ring`: the ordered samples of the bounded 240-entry ring, each rounded to 2 decimals as a plain copy (caller changes cannot reach the live ring). No change to `recordTick()`, the ring bound, `tickPerfReport()` percentile math, `paints`/`skips`, or the 4 ms threshold.
- **G2 — Harness storm-key clear (step 2).** `remountPanel()` in `scripts/live-evidence.js` clears only the test tab's own `sessionStorage['autofish.reloads.v1']` before each A2 remount and records the result in the window JSON (`remount.storm = { key, hadValue, cleared }`, `remount.stormCleared`, and `attempts[].stormCleared`). The panel's own storm cap in `panel.js` is unchanged; only the harness's test key is cleared. This stops window 3 from being rejected by the user-protection cap.
- **G3 — Boot frame before the measured tick loop (step 3).** `mountInner()` keeps the synchronous boot `render()` and `lastPanelSig`, but starts the first `tick()` and the 1 Hz `setInterval(tick, TICK_MS)` in the next animation frame (`startTickLoop()` via `requestAnimationFrame`; direct call when `requestAnimationFrame` is missing). `unmount()` cancels a pending start frame, and `startTickLoop()` returns without starting a timer when `pageHiding` is true. `recordTick`, the 20-sample A2 window definition, the percentile math and the 4 ms threshold are unchanged. The boot frame is painted before any sample is recorded.

## 3. Non-goals

- No Diagnostics/`togglePerf()`/`place()` change (that is step 4 in the analysis; apply it only if the new ring shows the Diagnostics-open paint is still the outlier and the owner approves a follow-up).
- No A3 runtime change, no gate or threshold edit, no change to `nextBubbleAt`, throttle, reuse, snapshot cache, calibration or detectors. The separate A3 Option B gate spec is a draft for owner approval only.
- No version bump (stays 3.9.128), no tag, no push. No change to the running live session (no stop/start; A2 remounts auto-continue it as before). Live W1 idle is not forced on an active run.

## 4. Acceptance criteria

- **AC-1** `tickPerf()` includes `ring` (ordered, length ≤ 240, plain rounded copy); existing percentile and ring-bound guards pass; the report stays read-only.
- **AC-2** `remountPanel()` clears `sessionStorage['autofish.reloads.v1']` and records `stormCleared` + `storm`; the stub test proves the clear and the record; the storm-cap code in `panel.js` is unchanged.
- **AC-3** The first tick and the 1 Hz timer start only after the boot frame; a manual-rAF harness test shows 0 calls before the frame, ≥ 1 call after it, and 0 calls plus no timer when unmounted before the frame.
- **AC-4** Focused tests, `npm run typecheck`, one build (`node build-userscript.js`), full `node --test`, `tests/docs.test.js`, `check-doctor.sh` and `git diff --check` pass.
- **AC-5 — ACCEPTED 2026-12-21** Live A2 capture on the live tab: 3 accepted windows at 1170×874 DPR 1, Diagnostics open, focused/visible, PiP off, guard 0, overlay 0, with `ring` saved in each window JSON under `docs/perf/2026-12-21-3.9.128-a2-*`; record p50/p95, the outlier sample positions from the ring, run still running after each window, and screenshots of the panel with Diagnostics open and closed. Window 3 must not be rejected by the storm cap. **Owner accepted the 2026-12-21 live capture as passing W1 A2 on the 3.9.128 candidate chain (§6).**
- **AC-6** Docs: this spec, the task record with validation results, `docs/README.md` rows for the new spec/task and the A3 Option B spec draft, and `docs/STATE.md` updated within the state guard.

## 5. Verification commands

- `node --test tests/panel-render.test.js tests/panel.test.js tests/perf.test.js tests/live-evidence.test.js`
- `npm run typecheck`
- `node build-userscript.js`
- `node --test`
- `node --test tests/docs.test.js`
- `bash .promptkit/scripts/check-doctor.sh`
- `git diff --check`
- Live A2: `node scripts/live-evidence.js w1-a2 --front --view 1170x874 --dpr 1 --windows 3 --ticks 20 --retries 2 --prefix docs/perf/2026-12-21-3.9.128` (after closing PiP; page version 3.9.128 must match `package.json`).

## 6. Owner acceptance (2026-12-21)

- The owner accepted the 2026-12-21 live A2 capture (3/3 accepted windows, p95 3.0 / 2.0 / 1.8 ms, ring saved, storm clear recorded, run still running) as passing **W1 A2** on the 3.9.128 candidate chain. The 3.9.127 measured A2 fail stays historical. Live W1 idle was not rerun on the active run; idle is covered by the panel-render test and the steady 240-sample read (p50 1.1 / p95 2.1 ms, guard 0).
- W1 `speed-calibration-matrix` overall remains **NOT PASSED** until A3 passes under the approved Option B (`docs/specs/2026-12-21-a3-gate-option-b.md`). W2 stays held under D2. No version bump, tag move or push.
