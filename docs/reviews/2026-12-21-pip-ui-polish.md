<a id="REVIEW-2026-12-21-pip-ui-polish"></a>
# Senior Code Review: PiP UI polish and steady focus camera

## Review Record Metadata
- **Review ID [Required]**: `REVIEW-2026-12-21-pip-ui-polish`
- **Review Status [Required]**: complete
- **Committed Locally**: `fe9372632fc7a2a4cf5c519f320863efd2cfd513` (2026-12-21 PiP slice) on top of the W1 follow-up `c2039774d48638b221c83c326eee37e20fdb289b`; not pushed
- **Resolved Diff Reference [Required]**: working-tree diff against `d54c2df` (`git diff HEAD`, 10 tracked files at first pass +780/-179, plus scoped untracked `docs/specs/2026-12-21-pip-ui-polish.md` and `docs/tasks/TASK-2026-12-21-pip-ui-polish.md`). The same files also carried the earlier uncommitted W1 performance follow-up; those hunks were inspected only to split the commits and are not scored here.

## Executive Summary
- **Review Recommendation**: READY FOR HUMAN DECISION
- **Fixed Point Baseline**: `git diff d54c2df` (working-tree review mode; PiP slice in `panel.js`, `autofish.js`, `tests/pip.test.js`, `tests/panel-render.test.js`, `tests/panel.test.js`, docs and rebuilt `dist/autofish.user.js`)
- **Spec Fidelity**: Clean Match — all five owner asks and AC-01..AC-06 are met; three review findings were fixed before commit
- **Technical Standards**: High Quality after the fixes below (2 IMPORTANT and 1 SUGGEST resolved; 2 low SUGGEST items left open by choice)

## Scope & Inspection
- **Review Mode**: `working-tree`
- **Inspected Scope**: `panel.js` PiP helpers/CSS/DOM/render block, `autofish.js` PiP preview camera block, `tests/pip.test.js`, `tests/panel-render.test.js`, `tests/panel.test.js`, `docs/specs/2026-12-21-pip-ui-polish.md`, `docs/tasks/TASK-2026-12-21-pip-ui-polish.md`, `README.md`, `AUTOFISH.md`, `docs/STATE.md`, `docs/README.md`, `dist/autofish.user.js`; live PiP window in the running game tab.
- **Excluded Scope**: W1 performance follow-up hunks (commit split only); main-panel visuals.
- **Read-Only Integrity**: the reviewer changed no source file or git index entry; the author applied the fixes below and re-ran the checks.

## Verification & Existing Evidence
| Command / Evidence | Revision SHA | Result | Scope | Provenance |
|---|---|---|---|---|
| `node --test` (full) | working tree (first pass) | `1144 tests, 1143 pass, 1 skipped, 0 fail` | full suite | executed this review |
| Focused 4 files (`pip.test.js`, `panel.test.js`, `panel-render.test.js`, `docs.test.js`) | working tree (first pass) | `223/223 pass` | PiP, panel, docs | executed this review |
| `npm run typecheck` | working tree (first pass) | exit 0 | types | executed this review |
| `bash .promptkit/scripts/check-doctor.sh` | working tree (first pass) | exit 0 (advisory `state-freshness` near guard) | governance | executed this review |
| `build()` vs `dist/autofish.user.js` | working tree (first pass) | identical, 1,221,400 bytes / `d2e30189…` | dist freshness | executed this review |
| Live PiP CDP probe | injected first-pass build | focus/blur update `win-focus` in 58/46 ms; forced `:hover` and `:focus-within` reveal controls on an unfocused window; Reload stays hidden; guard clean | live browser | executed this review |
| Live chip contrast | N/A | `not measured` in browser; computed from the CSS alpha and text colours (see IMPORTANT finding) | contrast | computed |

Post-fix author checks (run before the commit; PiP slice committed as `fe93726`): focused `tests/pip.test.js tests/panel.test.js tests/panel-render.test.js` 219/219, full `node --test` 1144 tests (1143 pass, 1 skipped, 0 fail), `npm run typecheck` 0, `node build-userscript.js` 1,221,785 bytes / `ad63c146…`, live CDP check on the final injected build, `tests/docs.test.js` 4/4 and `check-doctor.sh` 0.

## Claims & Docs Reconciliation
- **Task Record / PR Claims**: one discrepancy found — the task record said hover reveal was checked only by CSS guard; the live probe verified hover and `:focus-within` reveal, and the record was updated. First-pass build and test numbers in the spec/task were refreshed to the post-fix values.
- **Documentation Sync**: after fixes, spec, task record, `AUTOFISH.md`, `docs/README.md` and `docs/STATE.md` match the implementation (chip `.68` resting / `.8` hover, 8 px blur, text shadow, single `win-focus` writer, camera board clamp, build `ad63c146…`).

## Axis 1: Spec Fidelity
### Missing / Partial Requirements
- None open. First pass: AC-05 hover evidence was partial (CSS guard only); completed by the live probe.
### Scope Creep / Unrequested Behavior
- None detected. React Bits was investigated and rejected with a reason; no new dependency. The slice touches only the PiP window UI and the PiP preview camera block; the main panel and detection paths are unchanged.
### Implementation Discrepancies
- **`panel.js` chip CSS (first pass, fixed)**: resting alpha `.42` did not match "clearer glass" (contrast finding below). Now `.68` + text shadow, hover `.8`.
- **`docs/specs/2026-12-21-pip-ui-polish.md` (first pass, fixed)**: the Result section was numbered 6 and placed before section 5; reordered.

## Axis 2: Standards & Code Quality
### 🚨 [BLOCKING]
- None detected. Accidental data-loss audit: no migrations, deletions, storage keys, network calls or destructive operations in the diff.

### ⚠️ [IMPORTANT]
- **`panel.js` chip legibility (RESOLVED)**: resting `rgba(10,14,19,.42)` over 11 px `#aab4bf` meta text gave computed contrast ≈ 2.7:1 on light wood `(216,180,138)` and ≈ 1.4:1 on near-white scenery (old `.72` chip: 5.6:1 / 3.8:1). Fixed with resting `.68`, hover `.8`, 8 px blur and `text-shadow: 0 1px 1px rgba(0,0,0,.5)` while keeping the compact padding/line-height/dot. Computed meta-line contrast after the fix: ≈ 4.6:1 on light wood (AA), ≈ 3.7:1 on near-white (same class as the old `.72` chip; text shadow helps edges). Guard test updated to pin `.68` + text shadow.
- **`autofish.js` `pipTick()` focus camera (RESOLVED)**: when a PiP resize changed the preview aspect, the eased crop kept the old width, so `h = w / newAspect` could pass the board edge for one 50 ms frame (e.g. old 360×200 camera at aspect 1.0 near the bottom: `y + h = 1047 > 900`). Fixed by clamping `cam.w` to `min(boardW, boardH * aspect)` and clamping `crop.x/y` (and `cam.x/y`) inside the board on every focus frame; regression test added in `tests/pip.test.js` (aspect 300×300 target → 1:1 crop fully inside 1600×900).

### Diagnostics Evidence
- **Evidence Source**: `tsc-cli` — `npm run typecheck` exit 0, no diagnostics in the changed hunks. No rows to report.

### 💡 [SUGGEST]
- **`panel.js` `win-focus` writers (RESOLVED)**: `syncPipFocus()` wrote the class with `classList.toggle` while `renderPip()` rebuilt the root `className`. Fixed: the focus/blur handler calls `renderPip()`, which is now the only writer; guard test asserts no `syncPipFocus`/`classList.toggle` remains.
- **`tests/panel.test.js` CSS source guards (OPEN, low)**: a few guards pin exact rule strings (chip alpha/padding, reveal selector), so a style tweak needs a matching test edit. Left as is to match the file's existing guard style.
- **Doc weight (OPEN, low)**: `AUTOFISH.md` bullet and the spec Result repeat the task record evidence. Left as is for L2 traceability.

### 👏 [PRAISE]
- The camera logic stays small and local in the PiP preview block, keeps aspect exact by easing the crop width, and reuses the pure `pipFocusCrop` helper untouched. The live-found `[hidden]` Reload bug got both a CSS fix and a guard test.

## Simplification Audit
- **Review ID [Required]**: `REVIEW-2026-12-21-pip-ui-polish`
- **Audit Status [Required]**: complete
- **Resolved Diff Reference [Required]**: working-tree diff against `d54c2df` (PiP slice after the fixes above)
- **Audit Result [Required]**: No Simplification Candidates found
- **Authority [Required]**: `pk:review`; the report remains the sole home for findings and recommendations
