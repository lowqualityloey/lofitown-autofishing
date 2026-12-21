# TASK-2026-12-21 — PiP UI polish: auto-hide controls, compact glass chip, filled icon buttons, steady focus camera

- **Task ID**: `TASK-2026-12-21-pip-ui-polish`
- **Ceremony Level**: 2 (Controlled) for PiP window UI, preview camera, tests and docs; a release is L3 and needs separate owner approval.
- **Owner / Current Actor**: `Buffy`
- **Current Actor**: `Buffy`
- **Status**: IMPLEMENTED (2026-12-21); local commits only (not pushed, tagged or released); version stays 3.9.128; awaiting owner review.
- **Task Record**: this file
- **Specification**: `docs/specs/2026-12-21-pip-ui-polish.md`
- **Review**: [REVIEW-2026-12-21-pip-ui-polish](../reviews/2026-12-21-pip-ui-polish.md#REVIEW-2026-12-21-pip-ui-polish)
- **Execution Scope**: `panel.js`, `autofish.js`, `tests/pip.test.js`, `tests/panel-render.test.js`, `tests/panel.test.js`, rebuilt `dist/autofish.user.js`, `README.md`, `AUTOFISH.md`, `docs/STATE.md`, `docs/README.md`, this spec/task pair and `docs/reviews/2026-12-21-pip-ui-polish.md`. The earlier uncommitted W1 runtime-performance follow-up (`panel.js`, `autofish.js`, matching tests, `docs/perf/2026-12-21-3.9.128-w1-idle.json`) shared the same files and was committed first as its own commit (`perf(panel,autofish)`), so each commit matches its build and tests.
- **Execution State**: implemented, reviewed and verified 2026-12-21; local commits only; awaiting owner review.
- **Next Action**: owner review of the local commits; do not push, bump the version, tag or release without an owner instruction. W1 A2/A3 live captures remain paused, not passed.

## Plan

1. `autofish.js` PiP preview: add camera constants, `pipPreview.cam`, dead-zone + eased pan/zoom in `pipTick`, reset the camera on `setPipPreviewMode`, expose `cam` in `pipPreviewStats`; add tests in `tests/pip.test.js` for dead-zone hold, eased pan/zoom and mode-switch snap; update the two existing preview tests whose exact immediate-crop assertions change.
2. `panel.js` PiP window: auto-hide controls CSS (`.win-focus`, `:hover`, `:focus-within`), focus/blur listeners calling `renderPip()` (single root-class writer), `focused` in `__panel.pipPreview()`, compact translucent chip CSS, filled inline-SVG icon buttons with `aria-label`/`title` and glass button CSS; update `renderPip()` to swap icons/labels and add `win-focus`.
3. Tests: update PiP render assertions in `tests/panel-render.test.js` (icon labels, focus-driven `win-focus`, fallback) and add a focus/icon test; update `tests/panel.test.js` PiP source guards (auto-hide, chip glass, icon buttons).
4. Rebuild `dist/autofish.user.js`; run focused tests, `npm run typecheck`, full suite, `tests/docs.test.js`, doctor, `git diff --check`; live PiP sampler before/after (45 s / 60 s read-only) and live UI check; restore PiP to its open state.
5. Update `README.md`, `AUTOFISH.md`, `docs/STATE.md`, `docs/README.md`; fill verification results below.
6. Fresh-eyes review (`pk:review`, `REVIEW-2026-12-21-pip-ui-polish`); fix findings; commit locally in logical commits (W1 follow-up, PiP slice + dist, docs commit evidence) without push or version bump.

## Acceptance checklist

- [x] AC-01 Auto-hide controls when the PiP window is unfocused; reveal on focus, hover and focus-within; fallback rules intact.
- [x] AC-02 Compact translucent phase chip (11 px font floor kept; resting `.68` + text shadow for legibility after review).
- [x] AC-03 Filled icon-only glass buttons with aria-label/title and 28 px targets; `button[hidden]{display:none}` keeps Reload out of the layout.
- [x] AC-04 Steady focus camera (dead zone + eased pan/zoom; board clamp on aspect change; snap on first frame/mode switch).
- [x] AC-05 Focused tests, typecheck, rebuild, docs test, diff check, doctor and live PiP check after the change.
- [x] AC-06 README/AUTOFISH/STATE/docs index updated; always-visible rule marked superseded; review report indexed.
- [x] Review findings addressed (chip contrast, aspect-change clamp, single `win-focus` writer, spec section order).

## Verification result

- **Focused tests**: 223/223 pass on the four focused files before the review fixes (`tests/pip.test.js`, `tests/panel.test.js`, `tests/panel-render.test.js`, `tests/docs.test.js`); after the review fixes `tests/pip.test.js tests/panel.test.js tests/panel-render.test.js` **219/219 pass** and `tests/docs.test.js` **4/4 pass**. **Full suite after the final code edit: 1144 tests, 1143 pass, 1 skipped, 0 fail.**
- **Typecheck**: `npm run typecheck` exit 0. **Doctor**: `check-doctor.sh` exit 0 (advisory `state-freshness` near-guard warning only). **`git diff --check`**: clean (line-ending warnings only).
- **Build**: `dist/autofish.user.js` **1,221,785 bytes / `ad63c1465b864354e2ca118061b0e4c43653b218e3811135fa768917ed7e27e6`** (version stamp still 3.9.128; built after the final source edit).
- **Live PiP UI check** (rebuilt dist injected into the live 3.9.128 page; run continued with the same `startedAt`; PiP opened 360×230):
  - PiP window focused: root class `pip-root preview has-frame win-focus`; controls computed `opacity: 1`, `pointer-events: auto`, `transform: none`; `__panel.pipPreview().focused: true`.
  - Game tab in front with the pointer off the PiP window: no `win-focus`; controls computed `opacity: 0`, `pointer-events: none`, `transform: matrix(1, 0, 0, 1, 0, 4)`; `focused: false`.
  - Unfocused with `:hover` on the PiP window: controls `opacity: 1`, `pointer-events: auto`; chip background brightens to `rgba(10, 14, 19, 0.8)`. Forced `:focus-within` on an unfocused window also shows the controls (reviewer probe).
  - Chip computed style: `padding: 4px 7px`, `background: rgba(10, 14, 19, 0.68)`, `blur(8px) saturate(1.15)`, `text-shadow: rgba(0, 0, 0, 0.5) 0px 1px 1px`, `border-radius: 8px`, `font-size: 11px`, `line-height: 13.42px`, top/left 7px.
  - Buttons: view/pause/stop/reload are 28×28 px, `border-radius: 50%`, `textContent: ""`, inline `<svg>` with a filled `<path>` (99/148/107/89 chars), `aria-label` + `title` + `data-icon` (`full`, `pause`, `stop`, `reload`); Reload stays `hidden`/disabled while healthy.
  - Screenshots of the PiP window were viewed: the compact chip and three round glass icon buttons (Reload hidden) show when focused or hovered; the unfocused, not-hovered state shows only the chip and game view.
  - **Defect found live and fixed**: the first build rendered the hidden Reload icon because the new `display:inline-flex` button rule overrode the browser `[hidden]` rule; added `#af-pip-controls button[hidden]{display:none}` + a source guard in `tests/panel.test.js`, rebuilt and re-verified live.
  - **Review fix (chip contrast)**: the first pass used resting alpha `.42`, which gave computed meta-text contrast ≈ 2.7:1 on light wood and ≈ 1.4:1 on near-white scenery; the resting glass is now `.68` (hover `.8`) with an 8 px blur and `text-shadow: 0 1px 1px rgba(0,0,0,.5)` while keeping the compact padding/line-height/dot. Computed meta-line contrast after the fix ≈ 4.6:1 on light wood (AA) and ≈ 3.7:1 on near-white (same class as the old `.72` chip).
- **Live focus-camera sampler** (read-only 50 ms samples of the live 360×230 focus-mode PiP):
  - Before (45 s, 813 draws, catches 40→41): 19 pans, 4 zooms; max step 80.6 px pan / 144.0 px zoom; card open moved 80.6 px pan + 114.3 px zoom in one frame; card close 75.0 px pan + 144.0 px zoom in one frame; prompt bob moved the crop in 12.8 → 8.9 → 5 → 1.9 px steps.
  - After (60 s, 1082 draws, catches 64→66, 802 bubble frames, 21 card frames): 34 pans, 35 zooms; max step 34.2 px pan / 12.2 px vertical / 67.2 px zoom; card open eased over 6 frames (24.1/47.0 → 16.3/31.6 → 11.0/21.4 → 12.4/24.1 → 3.4/6.7 → 2.2/4.2 px pan/zoom), card close over 7 frames (34.2/67.2 → 21.3/41.8 → 15.0/29.5 → 10.3/20.1 → 6.5/12.7 → 0/14.8 → 0/4.0), prompt bob only one 6.0 px vertical step and then held.
- **Review fixes**: chip `.42` → `.68` + text shadow; `pipTick()` focus camera now clamps `cam.w` to `min(boardW, boardH * aspect)` and clamps the crop inside the board on every frame (regression test: 300×300 target → 1:1 crop inside 1600×900); `hookPipFocus` calls `renderPip()` so `renderPip()` is the only `win-focus` writer (no `syncPipFocus`); spec Result section moved after section 5. Review report: `docs/reviews/2026-12-21-pip-ui-polish.md` (recommendation READY FOR HUMAN DECISION, no blocking findings).
- **Not checked / limits**: real Tab keypress path (focus-within verified by forced pseudo-state); main-panel visuals were not re-inspected (full suite only); W1 A2/A3 live captures were not rerun (paused, not passed); no push, tag or release was made.

## Commit evidence

Local commits were created on 2026-12-21 on `main` without push, version bump or tag (tags `v3.9.120`..`v3.9.128` unchanged); a docs-only follow-up commit records these SHAs (two-commit pattern):

- `c2039774d48638b221c83c326eee37e20fdb289b` — `perf(panel,autofish): cut cold-mount and Diagnostics tick cost`: W1 runtime-performance follow-up (W1 source hunks + guard tests + W1-only rebuilt `dist/autofish.user.js` 1,215,238 bytes / `06bcae4a…` + `docs/perf/2026-12-21-3.9.128-w1-idle.json`). Verified in a detached W1-only worktree: full suite 1142 tests (1140 pass, 0 fail, 2 skipped), typecheck 0, build byte-identical to the recorded W1 idle `localDist` (`06bcae4a…`); the staged index tree matched that worktree tree.
- `fe9372632fc7a2a4cf5c519f320863efd2cfd513` — `feat(pip): auto-hide controls, glass icons and steady camera` (milestone trailer `HeyLoey-Milestone: …`): PiP slice (`panel.js`, `autofish.js`, matching tests, README/AUTOFISH/STATE/docs index, spec, this record, review report and the final rebuilt `dist/autofish.user.js` 1,221,785 bytes / `ad63c146…`). Full suite 1144 tests (1143 pass, 1 skipped, 0 fail), typecheck 0, doctor 0; staged tree checked, staged-index secret scan, filename scan and probe scan clean.
