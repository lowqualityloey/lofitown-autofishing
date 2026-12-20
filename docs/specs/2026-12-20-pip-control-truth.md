# SPEC-2026-12-20 — PiP control and status truth (L2)

- **Status**: IMPLEMENTED in commit `cb2e419` (2026-12-20); published in 3.9.127 (tag `v3.9.127` → `7041b54`; CI `50637552044`; source/mirror 1,205,676 / `c33d0548…`; fresh-profile PASS 12.8 s). Base published 3.9.126 (tag `v3.9.126` → `343eb85`).
- **Ceremony**: L2 (Controlled). Runtime changes only in `panel.js`; focused tests, rebuilt `dist/autofish.user.js`, docs and current-behaviour README copy. A release is L3 and needs separate owner approval.
- **Task record**: `docs/tasks/TASK-2026-12-20-pip-control-truth.md`
- **Owner request**: 2026-12-20: "Implement the PiP control and status truth slice from your plan: visible controls in preview and fallback, Reload game on stuck holds, richer chip, and frozen-preview warning. Keep runtime changes in panel.js, add focused tests, rebuild the userscript, and do not release."

## 1. Goals

- **G1 — Visible controls in preview and fallback.** The PiP toolbar leaves the hidden stage and lives on the window root. It is always visible (no hover-only opacity). The fallback card hides Focus/Full and keeps Pause/Resume, Stop and Reload game. The toast stays brief (fades after 6 s) and moves above the toolbar; the fallback card gets bottom padding so the controls do not cover text.
- **G2 — Reload game on stuck holds.** A `Reload game` button shows only when a hold needs it: a result-missing pause (`result-missing`), a blind warning, or a `panel error` banner while running or paused. A result-missing click reuses the shared stuck-catch reload helper (`reloadStuckCatch`) extracted from the main primary button; blind/panel-error clicks call the existing `manualReloadGame()`. No new game call, no new storage key, no automatic reattach; in-place recovery stays automatic.
- **G3 — Richer chip and fallback facts.** The chip shows phase, slow/paused reason, `preview frozen` when frozen, catches, run time (`N min left` for Timed, `N min flow` for Flow), catches/hour only when `catchCount > 0 && fishingMs >= 60000`, and the last catch species + rarity with Legendary/Secret colour highlight. The fallback card shows the same run-time, rate and last-catch lines. The last catch is captured in memory from the existing `fish().onCatchCue(row)` callback and seeded once from `currentLog().last`.
- **G4 — Frozen-preview warning.** Using wall clock and `pipPreviewStats().draws`, a ready, attached, non-fallback preview whose draw counter does not change for `PIP_FROZEN_MS = 5000` is marked frozen: the chip adds `preview frozen` and the overlay shows `Preview frozen` / `The game view stopped updating — reload if fishing is stuck`. A new draw, fallback, close or reattach clears it; `window.__panel.pipPreview()` exposes `frozen`. No auto-reattach.

## 2. Non-goals

- No change to `autofish.js`, detectors, the loop, session reducer, IndexedDB, or any storage key.
- No persistence of Focus/Full, no idle Focus crop, no change to stop-preview copy while the tab is visible, no rare-catch title flash/badge, no copy tweak for `PiP closed — live view off`.
- No version bump, commit, push, tag or release; no live game run.

## 3. Acceptance criteria

- **AC-01** PiP controls render in preview and fallback, stay visible without hover, and fallback hides Focus/Full while keeping Pause/Resume, Stop and Reload game.
- **AC-02** Reload game is hidden on normal running/paused holds, appears on result-missing/blind/panel-error holds, and routes result-missing to `reloadStuckCatch()` and other holds to `manualReloadGame()`; the main primary button uses `reloadStuckCatch()` too.
- **AC-03** The chip and fallback card show phase/reason, run time, rate when eligible, and last catch with Legendary/Secret highlight; last catch is seeded from `currentLog().last` and updated by `onCatchCue` in memory only.
- **AC-04** After 5 s without a new preview draw, a ready attached preview shows `preview frozen`, the frozen overlay text, `is-frozen`, and `pipPreview().frozen === true`; a new draw or close clears it; fallback never reports frozen.
- **AC-05** Toast sits above the controls; fallback card has bottom padding; existing PiP copy and source guards are intact.
- **AC-06** Focused tests, `npm run typecheck`, rebuild, `tests/docs.test.js`, `git diff --check` and doctor check pass.

## 4. Design

All runtime changes live in `panel.js`: PiP state/helpers near the PiP block, the toolbar moved to the root, `reloadStuckCatch()` shared with the primary button, `reloadHatchNow(status)` shared by the main panel reload bar and `pipReloadWhy(status)`, `updatePipFrozen()` using a draw-counter sample on `Date.now()` (cleared via `resetPipFrozen()`), and `pipLastCatch` updated by `onCatchCue` and seeded/refreshed from `currentLog().last` on open and profile switch. Tests cover the render and click paths in `tests/panel-render.test.js` and source/harness guards in `tests/panel.test.js`.

## 5. Verification commands

- `node --test tests/panel-render.test.js tests/panel.test.js tests/pip.test.js tests/docs.test.js`
- `npm run typecheck`
- `node build-userscript.js`
- `bash .promptkit/scripts/check-doctor.sh`
- `git diff --check`
