# TASK-2026-12-20 — PiP control and status truth

- **Task ID**: `TASK-2026-12-20-pip-control-truth`
- **Ceremony Level**: 2 (Controlled) for panel UI, tests and docs; a release is L3 and needs separate owner approval.
- **Owner / Current Actor**: `Buffy`
- **Current Actor**: `Buffy`
- **Status**: **IMPLEMENTED in commit `cb2e419` (2026-12-20); PUBLISHED in 3.9.127 (tag `v3.9.127` → `7041b54`; CI `50637552044`; source/mirror 1,205,676 / `c33d0548…`; fresh-profile PASS 12.8 s)**; base is published 3.9.126 (`v3.9.126` → `343eb85`).
- **Task Record**: this file
- **Specification**: `docs/specs/2026-12-20-pip-control-truth.md`
- **Execution Scope**: `panel.js`, `tests/panel-render.test.js`, `tests/panel.test.js`, rebuilt `dist/autofish.user.js`, `README.md`, this spec/task pair, `docs/README.md`.
- **Execution State**: committed in `cb2e419`; verification results below; full suite passed on the 3.9.127 release set.
- **Next Action**: published in 3.9.127; no further action.

## What changed

1. **`panel.js`:** PiP controls moved from `stage` to the window root and always visible; fallback hides Focus/Full and keeps Pause/Resume, Stop and Reload game; toast raised and fallback bottom padding added. Reload game visibility uses `pipReloadWhy(status)` with the shared `reloadHatchNow(status)` helper (also used by the main panel banner/reload bar) and routes result-missing to the shared `reloadStuckCatch()` helper (also used by the main primary button) or blind/panel-error holds to existing `manualReloadGame()`. The chip and fallback card show phase/reason, run time (Flow idle says `flow`), catches/hour when eligible and a highlighted last catch (in-memory `onCatchCue`, seeded from `currentLog().last` and refreshed on profile switch). `PIP_FROZEN_MS = 5000` plus `updatePipFrozen()` mark a ready attached preview frozen when `pipPreviewStats().draws` stops changing; chip/shade warn, new draw/fallback/close/reattach clears it via `resetPipFrozen()`, and `__panel.pipPreview()` returns `frozen`.
2. **Tests:** `tests/panel-render.test.js` covers visible controls in preview and fallback, Reload game visibility and actual click routing on result-missing and blind holds, ledger last-catch seeding and profile-switch refresh, richer chip/fallback facts and rarity colours, and frozen show/new-draw/fallback/close clearing; the existing live-control test advances fake preview draws with the clock. `tests/panel.test.js` guards the always-visible controls, fallback view-toggle hide, toast position and frozen constant, and tests the shared reload helper and `pipReloadWhy()`/`reloadHatchNow()` in VM slices.
3. **Docs and build:** this spec/task pair is listed in `docs/README.md`; `README.md` current-behaviour copy names the always-visible controls, Reload game, richer chip and frozen warning; `dist/autofish.user.js` is rebuilt at 3.9.126.

## Acceptance checklist

- [x] AC-01 Controls visible in preview and fallback; fallback hides Focus/Full and keeps Pause/Resume, Stop and Reload game.
- [x] AC-02 Reload game visibility and routing match stuck holds; primary button shares `reloadStuckCatch()`.
- [x] AC-03 Chip/fallback show run time, eligible rate and highlighted last catch; last catch is memory-only from `onCatchCue`, seeded from `currentLog().last`.
- [x] AC-04 5 s frozen warning shows in chip/overlay/`pipPreview().frozen`, clears on new draw/close, never in fallback.
- [x] AC-05 Toast sits above controls; fallback padding keeps controls off the card text.
- [x] AC-06 Focused tests, typecheck, rebuild, docs test, diff check and doctor check pass.

## Verification commands

- `node --test tests/panel-render.test.js tests/panel.test.js tests/pip.test.js tests/docs.test.js`
- `npm run typecheck`
- `node build-userscript.js`
- `git diff --check`
- `bash .promptkit/scripts/check-doctor.sh`

## Verification result (2026-12-20)

- Focused tests: **268/268 pass** (`tests/panel-render.test.js`, `tests/panel.test.js`, `tests/pip.test.js`, `tests/blind.test.js`, `tests/blind-recovery.test.js`, `tests/docs.test.js`; run on an LF copy so the existing `\n` source markers match this CRLF checkout).
- `npm run typecheck`: exit 0.
- Rebuild: `dist/autofish.user.js` 1,204,449 bytes (base 3.9.126; PiP slice only, built from the committed tree).
- `bash .promptkit/scripts/check-doctor.sh`: exit 0 (advisory `state-freshness` WARN only).
- `git diff --check`: exit 0 (run from Windows Git Bash where `core.autocrlf=true`; WSL git without autocrlf reports CRLF noise on untouched files).
- 3.9.127 release gate: full suite 1137 tests (1136 pass, 1 skipped); `tests/result-missing.test.js` guard updated for `reloadStuckCatch()` (13/13). No live PiP run.
