# SPEC-2026-12-05 — Readback optimisation (dpr-1 reads, panel render, findBubble)

- **Status**: **IMPLEMENTED LOCALLY AS 3.9.97 — LOCAL CANDIDATE, NOT PUBLISHED (2026-12-06).** Source, tests and a versioned dist exist. Browser/live outcome: see [the authoritative 2026-12-07 note](../reviews/2026-12-06-3.9.97-3.9.100-live-verification.md). No tag, push or release.
- **Ceremony**: Level 2 (Controlled); runtime change across `autofish.js`, `panel.js` and `src/vision.js`, with a diagnostic contract.
- **Basis**: `docs/reviews/2026-12-05-3.9.88-audit.md` P3 item 7 (plan ranked 2 and 4), `docs/reviews/2026-12-01-3.9.87-performance-audit.md` (findBubble profile), and `docs/specs/2026-12-05-3.9.93-readback-reliability.md` §3, which named these three items as explicit non-goals.
- **Task Record**: `docs/tasks/TASK-2026-12-05-readback-optimisation.md`
- **Release target**: 3.9.97 local build (`docs/releases/3.9.97.md`); publication remains a separate Level 3 decision.

## 1. Problem

3.9.93 made readback failure bounded and measurable. It deliberately did not make readback cheaper. Three measured costs remain in the hot path:

1. **Detector reads scale with `devicePixelRatio` squared.** `readUIgl` (`autofish.js:445-471`) reads `w*h*4` in canvas (device-pixel) coordinates, and `downscale()` sizes its target from `uiCanvas.width` / `SDOWN` (`autofish.js:768-772`). The code records a 360×210 read at ~2.1 ms against the live game (`autofish.js:891`); at dpr 2 the same window is four times the pixels, so it lands near the audit's 8.5 ms figure. The detector geometry was calibrated at dpr 1 (header comment, `autofish.js:27`), and the card box/bounds and dial memory are scaled into device space by `canvasDpr()` (`autofish.js:1151`, `:1245-1247`, `:2923`); a CSS-space read must remove that scaling at exactly those sites or the boxes land at the wrong size.
2. **The panel paints on every 1 s tick.** `tickPerf` from 3.9.93 P6 reports tick p50 4.6 / p95 6.4 ms with **render at 94.8% of measured tick time** (398 calls, guard 0), against a standing 4 ms target. The 3.9.87 audit measured p95 10.57 ms with render self 1.77 ms/tick. `render()` is called from the tick and from many state transitions (`panel.js:516`, `:764`, `:911-914`, `:1349-1355`, `:3235`), so a quiet second still rebuilds DOM.
3. **`findBubble` is the largest single detector share.** `F.findBubble` (`autofish.js:1040-1057`, wrapper `autofish.js:1125-1128`) throttles at 40 ms idle / 90 ms locked, calls `snapshot()`, then `bubbleInBox()`, a 300 ms alt-surface probe and, on a miss, `bubbleAnywhere()` over the whole layer. The 3.9.87 CPU profile puts `findBubble` at **25.25% self share and 3.81 ms/call**, with `snapshot` at 10.85 ms/call.

None of these is a correctness bug. They are the honest speed work the 3.9.88 audit ranked 3–4 and 3.9.93 excluded.

## 2. Goals

- **G1 — One detector space.** Detector reads always produce buffers at CSS-pixel resolution (dpr 1 semantics) regardless of `devicePixelRatio`. One `readScale` conversion applies at the detector boundary; per-callsite `dpr` multiplication inside detectors is removed. Capture paths (trophy PNG, lightbox, card crops) keep device resolution and are not resampled.
- **G2 — Read cost.** At dpr 2, the detector read cost falls toward the dpr-1 measurement (target ≥3× improvement on the same window and machine). At dpr 1 the read cost is unchanged within noise (±10%).
- **G3 — Paint on change.** The panel paints only when displayed state changes, coalesced to at most one paint per animation frame. An idle second performs no render work. Tick p95 moves toward the 4 ms target, with the existing `__panel.tickPerf()` proving the shift.
- **G4 — Cheaper bubble scan.** `findBubble` reuses the shared snapshot frame, searches the measured prompt band first, and rotates a bounded whole-layer fallback instead of scanning the full layer on every miss. Target ≥40% lower ms/call and ≤15% CPU share on the same profile, with detection parity.
- **G5 — Evidence, not vibes.** Every claim is backed by the existing instrumentation (`F.perf().readback`, `snapshotPhases`, `__panel.tickPerf()`, `perf().rates`) and by stored-frame parity; no threshold is loosened to manufacture a speedup.

## 3. Non-goals

- Readback recovery, cooldown, health reporting or fallback policy — 3.9.93 owns these and this slice must not change their semantics.
- Capture fidelity: no change to trophy PNG cropping, 4:5 padding, the lightbox stage, or the `uiCanvas`/renderer surfaces chosen for capture.
- Any trophy, chime, lightbox, gift, mission, ledger or session-UI behaviour.
- Threshold loosening, detection range reduction or "skip the scan" shortcuts that trade misses for milliseconds.
- New runtime dependencies, a bundler, or splitting `dist/autofish.user.js`.
- Firefox performance work: the Firefox gate stays owner-deferred; this slice is measured on Chromium and must not claim Firefox improvement.
- Any tag, push, GitHub release, mirror publication or npm publish.

## 4. Design

### 4.1 dpr-1 detector reads (G1, G2)

- Add one pure helper (in `src/vision.js` beside the readback helpers) that computes the detector buffer size and scale:
  ```js
  detectorRead(cssW, cssH, dpr) -> { w, h, scale }   // scale = 1 / clamped dpr
  readScaleFor(dpr) -> number                        // clamped to the existing 0.5..4 dpr range
  ```
  `canvasDpr()` (`autofish.js:1135-1143`) stays the single dpr clamp; the new helper consumes it.
- Size every detector buffer from CSS dimensions: `readUIgl`'s `x/y/w/h` rectangle and `downscale()`'s `w/h` target (`autofish.js:771-772`, published as `sw/sh`) is computed in CSS space, so the quarter factor applies to CSS size (at dpr 2 the buffer is one quarter of today's area, i.e. the dpr² saving).
- Detectors stop scaling: apply `scale` once where boxes enter/leave the read buffer; card bounds (`autofish.js:1245-1247`) and dial memory (`:2923`) consume CSS-space values. `cardBox()` stays device-space for the trophy crop, with a CSS-space variant for detection; DOM geometry (`cssPoint`, panel placement, click targets) keeps using `canvasDpr()` unchanged.
- Keep the capture rectangle in device space: `lastCardRect`, crop maths and the trophy capture path must not be rescaled, so a saved PNG is byte-identical to 3.9.93 for the same card.
- If a surface reports a 1:1 canvas (`canvas.width === css width`), `scale` is 1 and the path is identical to today.

### 4.2 Panel paint on change (G3)

- Keep `render()` as the only painter, but gate it behind a dirty flag:
  ```js
  markPanelDirty(reason)   // sets dirty; schedules one rAF paint
  paintPanel()             // renders only when dirty, clears dirty, records tickPerf.render
  ```
- The 1 Hz tick marks dirty only when a displayed value actually changes: elapsed/remaining seconds, catches/presses, status or badge text, banner text/tone/expiry, diagnostics numbers shown while expanded, drawer content.
- Every explicit `render()` call site becomes `markPanelDirty(...)`; the existing transition code keeps its behaviour, only the paint timing changes.
- One paint per animation frame maximum; no paint while `document.visibilityState !== 'visible'`; a paint may not start network work (the existing `render()` contract at `panel.js:777`).
- Preserve focus, selection, scroll position and the open drawer: no innerHTML rebuild when only a text node changes; update text nodes in place where the tests already assert identity.
- `tickPerf.render` keeps recording only actual paints, so an idle second shows 0 ms of render rather than a smaller number.

### 4.3 Cheaper bubble scan (G4)

- Reuse the frame: `findBubble` already calls `snapshot()`; `bubbleAnywhere()` must read that same `sdata` rather than trigger a second downscale on the same tick.
- Band first: derive a prompt band from the last accepted bubble and the measured geometry (bubble 108×50 centred near (810,358) at 1620×1031), widened for the frenzy/bait variants; scan the band first and return on the first candidate.
- Rotate the fallback: when the band misses, scan one of N contiguous horizontal bands per call (N=2 or 3) instead of the whole layer, so a prompt outside the band is still found within N scans at 40 ms throttle (≤120 ms), well inside the game's prompt window.
- Keep the existing 40/90 ms throttle, the `tagBubble` wrapper and the gift/name-tag classification path untouched. Any change to `bubbleGate` semantics is out of scope.
- Expose counters: `perf().rates.bubbleBand` (band hits/misses), `bubbleRotations`, and `snapshot` calls per `findBubble`, so the saving is attributable.

## 5. Implementation sequence (when authorized)

| Slice | Files | Exit condition |
| :--- | :--- | :--- |
| P0 — plan | this spec, task record, `docs/README.md` | both docs indexed; docs tests pass; no code |
| P1 — dpr-1 reads | `src/vision.js`, `autofish.js`, `tests/vision.test.js`/`tests/perf.test.js` | `detectorRead`/`readScaleFor` unit-tested; read buffers sized in CSS space; capture unchanged |
| P2 — detector wiring | `autofish.js`, `tests/coords.test.js`, `tests/dial.test.js`, `tests/cardtext.test.js` | one scale conversion; parity on stored frames; no per-callsite dpr double-scaling |
| P3 — panel paint | `panel.js`, `types.d.ts`, `tests/panel.test.js`, `tests/panel-render.test.js` | dirty-flag paint, 0 render ms idle, all UI assertions still pass |
| P4 — findBubble | `autofish.js`, `tests/blind.test.js`, `tests/promptmask.test.js`, `tests/gift.test.js` | band-first + rotated fallback, ≥40% lower ms/call, parity |
| P5 — build/docs/live | `package.json`, `docs/releases/<version>.md`, `AUTOFISH.md`, `dist/autofish.user.js` | full gates, versioned build, live pass, no remote action |

P0–P4 are implemented in the 3.9.97 local candidate; P5's build and docs gates passed. Browser/live outcome: see [the authoritative 2026-12-07 note](../reviews/2026-12-06-3.9.97-3.9.100-live-verification.md).

## 6. Verification

- **Unit and parity**: `node --test` (full suite, incl. simulator and stored-frame fixtures), `npm run typecheck`.
- **Build**: `node build-userscript.js`, versioned dist, SHA-256 recorded; `tests/userscript.test.js` and the CI staleness check.
- **Perf**: `node scripts/perf-window.js` windows before/after on the same machine, comparing `F.perf().readback` ms/call, `snapshotPhases`, `perf().rates` (`findBubble`, `snapshot`) and `__panel.tickPerf()` p50/p95/phase shares. Baselines to beat: tick p50 4.6 / p95 6.4 ms with render 94.8% (3.9.93 P6); `findBubble` 3.81 ms/call, 25.25% share; snapshot 10.85 ms/call (3.9.87 profile); read ~2.1 ms at dpr 1 / ~8.4 ms at dpr 2 for 360×210.
- **Live**: Ego Lite game tab, ≥5 minutes, at dpr 1 and (if the environment exposes it) dpr 2. Record catches, both readback paths, guard tick errors, detector-blind count and the tick/phase numbers. A speed claim requires the measured delta, not a smaller build.
- **Docs**: `node --test tests/docs.test.js` and `bash .promptkit/scripts/check-doctor.sh` exit 0.

## 7. Risks

| Risk | Mitigation |
| :--- | :--- |
| dpr-1 buffers shift sub-pixel thresholds (bubble ink ratios, dial pin, card shape). | Parity on stored frames + simulator before any live claim; a threshold change needs a recorded fixture, never a silent nudge. |
| Capture loses resolution if a read helper is reused. | Capture keeps device-space rectangles and its own path; a byte-identical card PNG assertion guards it. |
| Dirty-flag painting misses a UI update. | Every `render()` site becomes a mark; tests assert clock, banner, counters and drawer updates after a state change; an idle-second zero must not hide a changed second. |
| Band-first scanning misses a prompt outside the band. | Rotated fallback reaches every band within N scans (≤120 ms at 40 ms throttle); parity and blind-rate checks gate the change. |
| Perf noise overstates the win. | Same-machine before/after windows, medians of three, the instrumentation above, and an explicit HOLD for anything unmeasured. |
| Worst-case tick tails are game-owned. | Attribute only panel render; do not claim game-caused worsts as improvements. |

## 8. Approval and outcome

**Approved and implemented locally as 3.9.97 (2026-12-06).** The owner authorized the four-slice sequence and its first build. The local candidate is verified by the full suite, typecheck, two byte-identical builds and the docs/doctor gates. Browser/live outcome is owned by [the 2026-12-07 note](../reviews/2026-12-06-3.9.97-3.9.100-live-verification.md): A1 is a structural HOLD, A2 is a measured p95 fail, A3 is short of target and AC-06 passes; no speed pass is claimed. No tag, push, release, mirror or npm publication occurred, and `v3.9.95` remains published.
