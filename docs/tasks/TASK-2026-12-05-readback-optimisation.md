# TASK-2026-12-05-readback-optimisation

- **Task ID**: TASK-2026-12-05-readback-optimisation
- **Ceremony Level**: 2 (Controlled)
- **Owner / Current Actor**: Lead (loey_space session); implementation requires explicit owner authorization.
- **Status**: **PLANNED — NOT AUTHORIZED, NOT IMPLEMENTED.** Planning artifacts only; no source, test or build change.
- **Task Record**: this file
- **Specification**: `docs/specs/2026-12-05-readback-optimisation.md`
- **Release Notes**: none (no version assigned)
- **Publication Plan**: none (Level 3, separate decision)

**TDD Route**: mode off; decision skipped; authority `PROMPTKIT.md`; posture tests-after/regression; reason no explicit TDD request.

## Context

3.9.93 is published (tag `v3.9.93` → `41472c6`; 796,042 bytes / `3491325e…`) and made readback failure bounded and measurable. Its spec §3 named three items as explicit non-goals; this record plans exactly those:

1. **dpr-1 detector reads.** Detector buffers are sized from device pixels, so cost scales with dpr². The 3.9.88 audit ranked "read at dpr 1 and downscale in `drawImage`, then rescale the vision thresholds" second, with an 8.5 ms → 2.1 ms expectation at dpr 2. Source: `readUIgl` (`autofish.js:445-471`), `downscale()` (`autofish.js:768-772`), `canvasDpr()` scaling at the card box/bounds and dial memory (`autofish.js:1151`, `:1245-1247`, `:2923`), calibration comment (`autofish.js:27`), read cost (`autofish.js:891`).
2. **Panel render on change.** 3.9.93 P6 recorded tick p50 4.6 / p95 6.4 ms with render at 94.8% of measured tick time, after the 3.9.87 audit measured p95 10.57 ms. `render()` runs from the 1 Hz tick and from many transitions (`panel.js:516`, `panel.js:764`, `panel.js:911-914`, `panel.js:1349-1355`, `panel.js:3235`). Source: `panel.js`, `__panel.tickPerf()`.
3. **findBubble cost.** The 3.9.87 CPU profile records `findBubble` at 25.25% self share and 3.81 ms/call, `snapshot` at 10.85 ms/call. Source: `F.findBubble` (`autofish.js:1040-1057`), wrapper (`autofish.js:1125-1128`), `bubbleAnywhere`, `docs/reviews/2026-12-01-3.9.87-performance-audit.md`.

Baselines are historical measurements from the cited reviews, not re-measured in this planning turn. The planning turn ran only documentation checks.

## Non-Goals

- Readback cooldown, health or fallback semantics (3.9.93 owns them).
- Trophy capture fidelity, 4:5 padding, lightbox stage or capture geometry.
- Trophy, chime, gift, mission, ledger or session-UI behaviour.
- Threshold loosening or scan skipping that trades misses for milliseconds.
- New runtime dependencies, a bundler, or a multi-file runtime ship.
- Firefox performance work; the Firefox gate remains owner-deferred.
- Any tag, push, release, mirror publication or npm publish.

## Execution Scope (when authorized)

Runtime: `autofish.js`, `panel.js`, `src/vision.js`, `types.d.ts`.

Tests: `tests/perf.test.js`, `tests/panel.test.js`, `tests/panel-render.test.js`, `tests/coords.test.js`, `tests/dial.test.js`, `tests/cardtext.test.js`, `tests/blind.test.js`, `tests/promptmask.test.js`, `tests/gift.test.js`, plus any new `tests/vision.test.js` cases for the pure helpers.

Docs/version (only when a version is assigned): a release note, `AUTOFISH.md`, `docs/README.md`, `docs/STATE.md`, `package.json`, `package-lock.json`, `dist/autofish.user.js`.

## Acceptance Criteria

**AC-01 — One detector space.** `src/vision.js` exports pure helpers that compute the detector buffer size and scale from CSS dimensions and the clamped dpr. Detector buffers (`readUIgl` rectangle, `downscale()` target) are sized in CSS space, and one conversion applies at the detector boundary; the dpr scaling at the card and dial detector sites is removed. At dpr 1 the produced buffers are identical to 3.9.93.

**AC-02 — Capture unchanged.** Trophy capture and crop rectangles stay in device space: for the same stored card frame, the captured PNG is byte-identical to 3.9.93. No capture-path test is weakened.

**AC-03 — Read cost.** In `scripts/perf-window.js` windows on the same machine, the detector read at dpr 2 improves by at least 3× versus the 3.9.93 baseline (target: the dpr-1 ~2.1 ms band), and at dpr 1 stays within ±10%. The measured numbers and window shape are recorded; no claim without them.

**AC-04 — Detection parity.** Full `node --test` passes, including the simulator and stored-frame fixtures; prompt, dial and card classifications on stored frames match 3.9.93. Any threshold change is justified by a recorded fixture, never a silent adjustment.

**AC-05 — Paint on change.** The panel paints only when marked dirty, coalesced to at most one paint per animation frame; an idle visible second records zero `tickPerf.render` time. All explicit `render()` call sites become dirty marks without changing their user-visible effect.

**AC-06 — Render correctness.** Panel and panel-render tests pass unchanged in intent: clock, banner, counters, diagnostics and the trophy drawer still update on change; focus, selection, scroll position and aria state are preserved; no paint starts network work.

**AC-07 — Tick budget.** At 1179×821, three 20 s windows, tick p95 is ≤4 ms (baseline 6.4 ms; 10.57 ms historical) with guard `tickErrors=0`. If the target is not met, the residual is recorded and no pass is claimed.

**AC-08 — Bubble scan cost and parity.** Same-profile comparison: `findBubble` ms/call at least 40% lower and self share ≤15% (baselines 3.81 ms / 25.25%); `snapshot` calls per `findBubble` do not increase. Prompt, gift and name-tag classification tests pass, and the live detector-blind count does not increase.

**AC-09 — Diagnostics and types.** New counters (`readScale`/read dimensions, render paints vs skips, bubble band hits/rotations) are exposed read-only through the existing perf surfaces; every existing field is preserved; `types.d.ts` documents the additions.

**AC-10 — Gates.** `node --test`, `npm run typecheck`, `node build-userscript.js` with a recorded SHA-256, `node --test tests/docs.test.js`, `git diff --check`, and `bash .promptkit/scripts/check-doctor.sh` all exit 0. No tag, push or publish.

## Evidence

| AC | Command / evidence | Result |
| :--- | :--- | :--- |
| AC-01–AC-09 | implementation and perf windows | **pending** — not implemented, not authorized |
| AC-10 (planning) | `node --test tests/docs.test.js`; `bash .promptkit/scripts/check-doctor.sh` | **pass** 2026-12-05 after indexing this spec and record (see the planning turn); no code gate claimed |
| Baselines | 3.9.93 P6 and the 3.9.87 / 3.9.88 reviews | historical, not re-measured this turn |

## Implementation Plan (when authorized)

1. **P1 — pure read geometry.** Add and unit-test the detector size/scale helpers in `src/vision.js`; no wiring yet.
2. **P2 — read wiring.** Size `readUIgl` and `downscale()` buffers in CSS space; remove the dpr scaling from the card bounds and dial memory while `cardBox()` stays device-space for capture; prove stored-frame parity and capture byte-identity.
3. **P3 — panel paint.** Introduce `markPanelDirty` + rAF-coalesced paint; convert call sites; assert idle-second zero render and every UI update path.
4. **P4 — findBubble.** Band-first scan, snapshot reuse, rotated fallback and counters; prove parity and the cost delta.
5. **P5 — gates and live.** Full suite, typecheck, versioned build, docs, doctor, then a ≥5-minute live pass at dpr 1 and dpr 2 if available. No remote action.

## Risks and Dependencies

- Parity risk on sub-pixel thresholds and band-first scanning: gated by stored frames and the blind tests.
- Capture fidelity is a hard constraint (AC-02), not a trade.
- The tick target (AC-07) may not be reachable by panel work alone if game-owned tails dominate; the residual would be recorded rather than masked.
- Depends on 3.9.93's telemetry (`readback.health`, `snapshotPhases`, `tickPerf`), which is published and available.

## Approval

**None.** This Task Record is planning evidence only. Implementation of P1–P5, any version bump, and any release action require explicit owner authorization; release actions remain Level 3 and human-only.
