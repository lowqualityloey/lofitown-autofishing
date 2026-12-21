# TASK-2026-12-21 — W1 A2 outlier fix: ring readout, storm-key clear, boot frame before tick loop (L2)

- **Task ID**: `TASK-2026-12-21-w1-a2-outlier-fix`
- **Status**: **ACCEPTED BY OWNER (2026-12-21) — the 2026-12-21 live A2 capture passes W1 A2 on the 3.9.128 candidate chain.** Committed locally (`8e3cf07`, docs SHA follow-up `dded05a`; not pushed); version stays 3.9.128; tag `v3.9.128` unchanged; W1 gate overall NOT PASSED pending A3 under approved Option B.
- **Ceremony Level**: 2 (Controlled) for the A2 steps 1–3; A3 Option B gate draft is PROPOSED only; any release is L3 and needs separate owner approval.
- **Owner / Current Actor**: `Buffy`
- **Current Actor**: `Buffy`
- **Task Record**: this file
- **Specification**: `docs/specs/2026-12-21-w1-a2-outlier-fix.md`
- **Execution Scope**: `panel.js`, `scripts/live-evidence.js`, `types.d.ts`, three test files, rebuilt `dist/autofish.user.js`, A2 spec/task pair, A3 Option B draft, `docs/STATE.md`, `docs/README.md`, new live evidence; PiP slice stays committed (`fe93726`).
- **Execution State**: A2 steps 1–3 implemented and validated 2026-12-21; local commits `8e3cf07` and `dded05a` (not pushed), version 3.9.128; **2026-12-21 live A2 capture accepted by owner as passing W1 A2 on the 3.9.128 candidate chain**; focused 267/267, full 1145 (1144 pass, 1 skipped), typecheck 0, build 1,222,772 / `d90cd654…`, docs 4/4, doctor 0; live A2 3/3 p95 3.0/2.0/1.8 ms; steady 240 p50 1.1 / p95 2.1; W1 idle live not rerun; W1 overall NOT PASSED pending A3 Option B (approved 2026-12-21)
- **Mapped `pk:tasks` Status**: done — 2026-12-21 live A2 capture accepted by owner as passing W1 A2 on the 3.9.128 candidate chain; W1 gate overall not passed pending A3 Option B
- **Active Task Pointer**: None (A2 accepted; current active task is `TASK-2026-12-21-a3-gate-option-b`)
- **Start Time**: 2026-12-21
- **Next Action**: No further A2 work; A3 Option B harness/compare and live capture continue under `TASK-2026-12-21-a3-gate-option-b`; do not push, bump the version or move tags v3.9.120..v3.9.128; W1 overall not passed until A3 passes.
- **Current Revision**: 3.9.128 published plus local commits `c203977`, `fe93726`, `8e3cf07`, `dded05a`; W1 A2 accepted 2026-12-21; A3 Option B approved; W1 not passed; waivers carried to 3.9.129.
- **Related**: W1 repair `docs/tasks/TASK-2026-12-20-3.9.128-w1-perf-repair.md`; W1 runtime spec `docs/specs/2026-12-20-3.9.128-w1-perf-repair.md`; live gates `docs/tasks/TASK-2026-12-20-3.9.128-live-gates.md`; A3 gate spec `docs/specs/2026-12-21-a3-gate-option-b.md` (APPROVED 2026-12-21; harness/compare under `TASK-2026-12-21-a3-gate-option-b`).

## 1. Scope

Implement A2 steps 1–3 (no version bump, no push, no gate/threshold/accounting change):

1. **Ring readout**: `tickPerfReport()` in `panel.js` returns `ring` — the ordered samples of the bounded 240-entry tick ring, rounded to 2 decimals as a plain copy. Types updated (`types.d.ts`). Reads only; `recordTick`, ring bound, percentile math, `paints`/`skips`, 4 ms threshold unchanged.
2. **Harness storm-key clear**: `remountPanel()` in `scripts/live-evidence.js` clears the test tab's own `sessionStorage['autofish.reloads.v1']` before the A2 remount and records `stormCleared` + `storm: { key, hadValue, cleared }` in the remount block (window JSON) and `stormCleared` in `attempts[]`. Product storm cap unchanged.
3. **Boot frame before the measured loop**: `mountInner()` keeps the synchronous boot `render()` + `lastPanelSig`; the first `tick()` and the 1 Hz `setInterval(tick, TICK_MS)` now start in `startTickLoop()` from `requestAnimationFrame` after the boot render (direct call fallback without rAF). `unmount()` cancels a pending start frame; `startTickLoop()` refuses to start when `pageHiding` is true. `recordTick`, 20-tick A2 window definition, percentile math, 4 ms threshold unchanged.

**Non-goals**: Diagnostics/`togglePerf()`/`place()` change (step 4, only if the new ring shows the Diagnostics-open paint is still the outlier); any A3 runtime/harness/gate change (the A3 Option B spec is a draft for owner approval); editing old 3.9.127/3.9.128 evidence; bumping the version, tagging or pushing; stopping or restarting the running live session.

## 2. Files changed

- `panel.js` — `tickStartRaf`, `startTickLoop()`, `tickPerfReport().ring`, `mountInner()` boot start, `unmount()` cancel. Panel src: 543,660 bytes / sha256 `42cefc0e8bf4ec55fc4ef053628de89c1c38fa7deba6f279822153b26d250019`.
- `scripts/live-evidence.js` — `remountPanel()` storm clear/record; `attempts[].stormCleared`.
- `types.d.ts` — `tickPerf().ring?: number[]`.
- `tests/panel.test.js`, `tests/panel-render.test.js`, `tests/live-evidence.test.js` — guards, manual-rAF behavior test, storm-clear assertions.
- Docs — this task record, spec, A3 Option B draft spec, `docs/README.md`, `docs/STATE.md` (+ archive flush), new live evidence under `docs/perf/2026-12-21-3.9.128-a2-*`, `docs/images/live/2026-12-21/2026-12-21-3.9.128-w1-a2-diagnostics-*`.
- Rebuilt `dist/autofish.user.js` (version stays 3.9.128).

## 3. Acceptance checklist

- [x] AC-1 `tickPerf()` includes `ring` (ordered, ≤ 240, plain rounded copy); percentile and ring-bound guards pass; read-only.
- [x] AC-2 `remountPanel()` clears `sessionStorage['autofish.reloads.v1']`, records `stormCleared` + `storm`; stub test proves clear and record; panel storm cap unchanged.
- [x] AC-3 First tick + 1 Hz timer start after the boot frame; manual-rAF test: 0 calls before frame, 1 after, 0 when unmounted before frame; unmount cancels pending frame.
- [x] AC-4 Focused tests, typecheck, one build, full suite, docs test, doctor, `git diff --check` — all pass (§4).
- [x] AC-5 Live A2 capture (3 windows accepted, ring saved, storm clear recorded, window 3 not storm-rejected, Diagnostics open/closed screenshots viewed, 240-sample steady read) — §4/§5. W1 idle live not rerun on an active run (§5).
- [x] AC-6 Docs: spec, task record, README rows, A3 Option B draft, STATE update.

## 4. Validation (owner list)

| Check | Command / action | Result |
|---|---|---|
| Focused tests | `node --test tests/panel.test.js tests/panel-render.test.js tests/perf.test.js tests/live-evidence.test.js` | **PASS** — 267/267 pass, 0 fail (35.5 s) |
| Typecheck | `npm run typecheck` | **PASS** — exit 0 |
| Build | `node build-userscript.js` | **PASS** — `dist/autofish.user.js` 1,222,772 bytes / sha256 `d90cd6544c7523956e0f8e8e8495f3d367c9c0efa8533252d5cac47fc041fb7e`; header `@version 3.9.128` unchanged |
| Full suite | `node --test` | **PASS** — 1145 tests: 1144 pass, 1 skipped, 0 fail |
| Docs test | `node --test tests/docs.test.js` | **PASS** — 4/4, exit 0 (re-run after the doc edits) |
| Doctor | `bash .promptkit/scripts/check-doctor.sh` | **PASS** (exit 0); `docs-drift` OK 10/10 after adding the shared fields; `state-freshness` advisory: STATE 5,896/6,000 tokens after the archive flush and wording fixes (WARN near guard, headroom 104; §6) |
| Diff check | `git diff --check` (Windows git) | **PASS** — clean. (WSL git reports CRLF noise on CRLF worktree files because its `core.autocrlf=false`; Windows git is the staging side.) |
| Live W1 idle | `node scripts/live-evidence.js w1-idle ...` | **NOT RUN LIVE** — the live tab has an active running session and the probe refuses while a run is active (it does not stop/start runs); the owner's run was left alone. Idle behavior is covered by `tests/panel-render.test.js` ("an idle visible second performs no render work": 0 paints, skips advance, guard 0) and the change does not touch idle tick/paint logic. The live steady read below shows the tick loop running with guard 0. |
| Live A2 3 fresh windows | `node scripts/live-evidence.js w1-a2 --cdp http://127.0.0.1:9110 --front --view 1170x874 --dpr 1 --windows 3 --ticks 20 --retries 2 --prefix docs/perf/2026-12-21-3.9.128` | **PASS** — 3/3 accepted; all 11 checks true (`allWindowsAccepted`, `allCalls20`, `allP95AtMost4`, `allGuardZero`, `allOverlayZero`, `allFocused`, `allVisible`, `allDiagnosticsOpen`, `allPipOff`, `renderPhasesPresent`, `allRemountsContinued`); totalAttempts 4. Windows: p50 1.4 / 1.2 / 1.1 ms, p95 3.0 / 2.0 / 1.8 ms (≤ 4), worst 3.0 / 2.0 / 1.8 ms, last 0.8 / 1.2 / 0.9 ms; paints 23 / 22 / 21; skips 0. Viewport 1170×874 DPR 1, focused/visible, Diagnostics `aria-expanded=true`, PiP off (`exportDiag.pipActive=false`), guard `tickErrors=0`, overlay 0, run still running after each window; `build.matches=true` (localDist 1,222,772 / `d90cd654…`). Files: `docs/perf/2026-12-21-3.9.128-a2-{all,retries,tick-window-1,tick-window-2,tick-window-3}.json`. |
| Storm-key clear | `remount.storm` in each window and `attempts[].stormCleared` | **PASS** — all 4 attempts: `{ key: 'autofish.reloads.v1', hadValue: true, cleared: true }`, `stormCleared: true`. Window 3 was not stopped or rejected by the storm cap (attempt 1 rejected only for `focus-or-visibility-lost-during-window`, p95 2.7; attempt 2 accepted). |
| Ring readout from window JSON | `tickPerf.ring` in each window | **PASS** — 20 samples saved in each window JSON. Window 1 ring `[2.4,1.2,1.2,1.4,1.3,2.2,1.5,1.3,1.4,2.1,1.5,1.6,1.2,3,2.6,2.2,1.3,1.3,0.9,0.8]`: max 3.0 at sample 14 (Diagnostics `.perfbox` opened at call 2, so samples 3+ are with perfbox expanded; slight bump at samples 14–16 = 3.0/2.6/2.2). Window 2 ring max 2.0 at sample 6; window 3 ring max 1.8 at sample 10. No 15–18 ms sample remains; cold-mount sample 1 = 2.4 / 1.2 / 1.5 ms. Phases window 1/2/3: render 24.0 / 19.8 / 17.3 ms over 23 / 22 / 21 paints; diag 0.1 / 0 / 0.1 ms; status 1.2 / 1.2 / 0.8 ms; heartbeat 0.4 / 0.3 / 0.3 ms; dispatch 1.6 / 1.7 / 1.7 ms. |
| 240-sample steady read | read-only probe with Diagnostics collapsed | **PASS** — `docs/perf/2026-12-21-3.9.128-a2-steady-240.json`: waited 223 s (`waitedMs` 223086), ring 240, calls 431, **p50 1.1 ms ≤ 2.5**, **p95 2.1 ms ≤ 4**, worst 4.0, last 1.0, paints 458, skips 0, guard `tickErrors=0`, running, focused, visible; Diagnostics and perfbox were collapsed at the read. Caveat: the sidecar's `pipActive` field is `null` because the temp probe read `exportDiag` from the panel object (missing) instead of `window.__fish.exportDiag()`; the panel's `pipActive()` returned `false` before and after the read (PiP stayed closed). |
| Screenshots Diagnostics open/closed | `node scripts/live-evidence.js screenshot ...` then viewed | **PASS** — `docs/images/live/2026-12-21/2026-12-21-3.9.128-w1-a2-diagnostics-open.png` (sha256 `8ced9aa1…`, 175,565 bytes) and `...-diagnostics-closed.png` (sha256 `e2eea2ef…`, 156,804 bytes), each with `.json` sidecar and folder `SHA256SUMS` (2 entries). Viewed: open shows the Diagnostics section and perf report expanded, readouts and controls intact, no visible layout regression; closed shows the default panel view (running, Diagnostics collapsed), no visible change. The first closed capture caught a transient game card and was replaced; both final PNGs were viewed. |

## 5. Live capture notes

- Pre-run live tab: page version 3.9.128, active running session (`1h 48 flow`), PiP open, viewport 1170×874 DPR 1. PiP was closed through the panel's PiP toggle (closed shadow root, real click); the run stayed running. The tab's storm key was `[1797833368430]` (1 token spent by earlier runs).
- A2 run order: window 1 attempt 1 accepted (p95 3.0); window 2 attempt 1 accepted (p95 2.0); window 3 attempt 1 rejected `focus-or-visibility-lost-during-window` (p95 2.7; all other window checks passed except that flag) and attempt 2 accepted (p95 1.8). Each remount cleared the storm key (`hadValue: true, cleared: true`) and the run auto-continued into the next window. Total 4 remounts, all `stormCleared: true`; final live state right after the A2 run (before the steady read and screenshots): running, focused, visible, Diagnostics open, guard 0.
- What the ring shows: the old outliers (cold-mount first paint ~15 ms in W1 / ~4.7 ms in W2; Diagnostics-open paint) are gone. The boot frame wait removed the cold-mount sample spike (sample 1 now 1.2–2.4 ms); the Diagnostics-open click still produces a small bump (window 1 samples 14–16 max 3.0 ms; windows 2–3 max 2.0 / 1.8 ms), well below the 4 ms gate. Window 1's 14–16 bump is attributed to repaints after the perfbox report text was set (renderPhases perf 6.1 ms over the window), not to Diagnostics math (`diag` phase 0.1 ms). **Step 4 (Diagnostics-open paint change) is not needed on this evidence**; keep it as a follow-up only if a later clean-tab window shows a Diagnostics bump above 4 ms.
- Screenshots: Diagnostics open (section header clicked open and `.perfbox` expanded) and closed (default); both 1170×874 full-viewport PNGs with harness sidecars; open/closed both show the panel unchanged in layout apart from the expected expanded section. Panel was left with Diagnostics collapsed, PiP closed, the run still running (`1h 56 flow`, 185 catches at final check).
- Steady read: the probe waited 223 s (`waitedMs` 223086) until the 240-entry ring was full; at the read the ring held the last 240 of 431 calls (calls 192..431), with Diagnostics collapsed; p50 1.1 / p95 2.1, guard 0.
- Limits: one live session and one 240-sample steady read; W1 idle was not rerun live (active run); the A2 gate/closeout records are not edited here — the owner decides whether this capture closes A2 on the 3.9.128 candidate chain.

## 6. Review and close-out

- Committed locally as `8e3cf07` (not pushed); no version bump, no tag move. The commit holds code, tests, rebuilt dist, docs (new spec/task/A3 draft, README rows, STATE + archive flush) and the new evidence files. Awaiting owner review of the diff, the live A2 capture and the separate A3 Option B gate draft (`docs/specs/2026-12-21-a3-gate-option-b.md`).
- Commit evidence: `8e3cf07f13463b3d0271c54db6f1e60de30c34d6` — `fix(panel,evidence): close W1 A2 outliers with ring readout and boot frame` — holds code, tests, rebuilt dist, docs (spec, this record, A3 draft, README, STATE + archive flush) and the new evidence files. The docs-only follow-up commit records this SHA in the task record, spec, README and STATE (a commit cannot contain its own SHA). Both are local only: nothing pushed, version 3.9.128, tag `v3.9.128` unchanged.
- Fresh-eyes review fixes in this record: added the shared 3A fields so `docs-drift` reads 10/10; corrected the doctor row (docs-drift plus the state-freshness numbers) and the steady-read call range; clarified the post-run Diagnostics state and the steady-read `pipActive` caveat. A3 Option B draft: fixed the snapshot row label, the episode window count, and the snapshot ms/s and control readback-counter sources.
- STATE stayed under the guard after the archive flush found no eligible rows: bounded compaction left it at 5,896/6,000 tokens at the wording-fix check (WARN near guard, headroom 104; the SHA follow-up keeps it under 6,000 — see §4 Doctor); no history was invented or dropped beyond the archive file.
- A3 Option B draft is proposed only: no A3 runtime, harness gate, threshold or evidence change; the 3.9.127 `ms/call` fail stays historical. Owner decision requested in that spec §5.
- W1 A2/A3 gates stay **not passed** in the live-gate records until the owner accepts the capture; W2 stays held under D2.
- Step 4 (Diagnostics-open paint) is not in this task (§5). No follow-up code is required by the ring evidence.

## 7. Owner acceptance (2026-12-21)

- The owner accepted the 2026-12-21 live A2 capture as passing W1 A2 on the 3.9.128 candidate chain. The live-gate records (`docs/tasks/TASK-2026-12-20-3.9.128-live-gates.md`, `docs/specs/2026-12-20-3.9.128-live-gates.md`) and the closeout D3 note record the acceptance; the 3.9.127 measured A2 fail stays historical and the 2026-12-20 review is not edited.
- W1 `speed-calibration-matrix` remains **NOT PASSED** pending A3 under the owner-approved Option B (`docs/specs/2026-12-21-a3-gate-option-b.md`); W2 stays held under D2. The A3 harness/compare work started under `TASK-2026-12-21-a3-gate-option-b`. No version bump, tag move or push.
