# TASK-2026-12-18 — raise the 24h trophy store cap to 100 for more headroom

- **Task ID**: `TASK-2026-12-18-trophy-cap-headroom`
- **Ceremony Level**: 2 (Controlled) for the storage limit, viewer UI and docs; a release is L3 and needs separate owner approval.
- **Owner / Current Actor**: `Buffy`
- **Current Actor**: `Buffy`
- **Status**: **IMPLEMENTED (commit `5ba6af9`, 2026-12-18) — PUBLISHED IN 3.9.125 (tag `v3.9.125` → `b3cbafd`, 2026-12-18)** — owner asked for option 1 ("need more headroom"); code, tests, dist and docs are committed as `5ba6af9` and shipped in 3.9.125 (release task `TASK-2026-12-18-3.9.125-release`).
- **Task Record**: this file
- **Specification**: `docs/specs/2026-12-18-trophy-cap-headroom.md`
- **Active Task Pointer**: `TASK-2026-12-18-trophy-cap-headroom` (scoped work; the 3.9.125 closeout pointer in `docs/STATE.md` is unchanged because this scope does not release)
- **Execution Scope**: `panel.js`, rebuilt `dist/autofish.user.js`, `tests/trophy-ui.test.js`, `tests/trophy-render.test.js`, `tests/panel-render.test.js`, `tests/trophy-retention.test.js`, `tests/fixtures/trophy-retention-probe.js`, `docs/specs`, `docs/tasks`, `docs/README.md`, `README.md`.
- **Execution State**: implemented in commit `5ba6af9`; published in 3.9.125 (tag `v3.9.125` → `b3cbafd`)
- **Next Action**: none; published in 3.9.125 under `TASK-2026-12-18-3.9.125-release`; do not move published tags.
- **Base**: published 3.9.124 (`v3.9.124` → `5991a3e`); the kept-collection scope stays in the same uncommitted working tree.

## What changed

1. **`panel.js`:** `TROPHY_CAP` 40 → 100. The pruner, retention (`cap`/`slots`), retention text, render-time slice and hint tooltip all use `TROPHY_CAP`. Keep status/tooltip say `no card cap`. Comments updated.
2. **Tests:** `trophy-ui`, `trophy-render`, `panel-render`, `trophy-retention` and the retention probe read `TROPHY_CAP` from `panel.js`; fixtures that test the cap or a full store use `TROPHY_CAP` offsets (`TROPHY_CAP + 10` kept rows, `TROPHY_CAP + 20` rolling rows).
3. **Docs and build:** this spec/task pair is listed in `docs/README.md`; the `README.md` trophy description says up to 100 cards; the kept-collection spec/task note the follow-up; `dist/autofish.user.js` is rebuilt at 3.9.124.

## Acceptance checklist

- [x] AC-01 Rolling cap is 100; over-cap pruning still thins duplicates and evicts in order.
- [x] AC-02 Retention text, count and viewer slice follow `TROPHY_CAP`; hint tooltip names the live cap.
- [x] AC-03 Kept collection stays unlimited; its migration still works and the kept tab lists a collection larger than `TROPHY_CAP`.
- [x] AC-04 Copy updated; focused tests, typecheck, build, docs test, `git diff --check` and doctor check pass.

## Verification commands

- `node --test tests/trophy-ui.test.js tests/trophy-render.test.js tests/panel-render.test.js tests/trophy-retention.test.js tests/panel.test.js tests/docs.test.js tests/live-evidence.test.js`
- `npx tsc --noEmit`
- `node build-userscript.js`
- `git diff --check`
- `bash .promptkit/scripts/check-doctor.sh`
