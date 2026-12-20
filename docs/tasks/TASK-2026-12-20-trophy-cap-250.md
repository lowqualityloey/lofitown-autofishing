# TASK-2026-12-20 — raise the 24h trophy store cap to 250 for more headroom

- **Task ID**: `TASK-2026-12-20-trophy-cap-250`
- **Ceremony Level**: 2 (Controlled) for the storage limit, viewer UI and docs; a release is L3 and needs separate owner approval.
- **Owner / Current Actor**: `Buffy`
- **Current Actor**: `Buffy`
- **Status**: **IMPLEMENTED in commit `fa91133` (2026-12-20); PUBLISHED in 3.9.127 (tag `v3.9.127` → `7041b54`; CI `50637552044`; source/mirror 1,205,676 / `c33d0548…`; fresh-profile PASS 12.8 s)**; base is published 3.9.126 (`v3.9.126` → `343eb85`).
- **Task Record**: this file
- **Specification**: `docs/specs/2026-12-20-trophy-cap-250.md`
- **Active Task Pointer**: `TASK-2026-12-20-trophy-cap-250` (scoped work; the 3.9.126 closeout pointer in `docs/STATE.md` is unchanged because this scope does not release)
- **Execution Scope**: `panel.js`, rebuilt `dist/autofish.user.js`, `docs/specs/2026-12-20-trophy-cap-250.md`, this file, `docs/README.md`, `README.md`.
- **Execution State**: committed in `fa91133`; verification results below; full suite passed on the 3.9.127 release set.
- **Next Action**: published in 3.9.127; no further action.

## What changed

1. **`panel.js`:** `TROPHY_CAP` 100 → 250. The pruner, retention (`cap`/`slots`), retention text, empty copy, render-time slice and hint tooltip all read `TROPHY_CAP`; the kept store stays unlimited.
2. **Tests:** no test literal changes. `panel-render`, `trophy-ui`, `trophy-render`, `trophy-retention` and the retention probe read `TROPHY_CAP` from `panel.js` and derive their fixture sizes and copy assertions from it.
3. **Docs and build:** this spec/task pair is listed in `docs/README.md`; the `README.md` catch-history line says up to 250 cards; release history is unchanged; `dist/autofish.user.js` is rebuilt at 3.9.126.

## Acceptance checklist

- [x] AC-01 `panel.js` declares `var TROPHY_CAP = 250;`.
- [x] AC-02 Over-cap pruning, retention count, slots, empty copy, viewer slice and hint tooltip follow `TROPHY_CAP`.
- [x] AC-03 Kept cards stay unlimited; TTL, three-copy grouping and eviction order are unchanged.
- [x] AC-04 `README.md` current-behaviour copy says up to 250 cards; release history is unchanged.
- [x] AC-05 Focused tests, typecheck, rebuild, docs test, `git diff --check` and doctor check pass.

## Verification commands

- `node --test tests/panel-render.test.js tests/trophy-ui.test.js tests/trophy-render.test.js tests/trophy-retention.test.js tests/docs.test.js`
- `npm run typecheck`
- `node build-userscript.js`
- `git diff --check`
- `bash .promptkit/scripts/check-doctor.sh`

## Verification result (2026-12-20)

- Focused tests: **132/132 pass** (run on an LF copy; this WSL checkout has CRLF from `core.autocrlf=true`, which trips the existing `\n` source marker in `tests/panel-render.test.js` before and after this change).
- `npm run typecheck`: exit 0.
- Rebuild: `dist/autofish.user.js` 1,196,671 bytes (same size as 3.9.126; the constant keeps three digits).
- `git diff --check`: clean; `check-doctor.sh`: exit 0.
- 3.9.127 release gate: full suite 1137 tests (1136 pass, 1 skipped); no live check.
