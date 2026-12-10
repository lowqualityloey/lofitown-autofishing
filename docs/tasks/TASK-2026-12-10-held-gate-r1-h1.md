# TASK-2026-12-10 — held-gate fix pass: R1 + H1

- **Task ID**: TASK-2026-12-10-held-gate-r1-h1
- **Ceremony Level**: 2 (Controlled)
- **Owner / Current Actor**: Buffy; R1 + H1 authorized by the owner's choice of the held-gate pass on 2026-12-10.
- **Status**: **INCLUDED IN THE PUBLISHED 3.9.110 — 2026-12-10.** Tag `v3.9.110` → `6fb4a06`. Base is published 3.9.109 (`v3.9.109` → `bfd4eff`). Build 1,035,361 / `f75ef74d…`; 953/953. No separate release.
- **Task Record**: this file
- **Specification**: `docs/specs/2026-12-07-3.9.101-held-gate-fix-pass.md` (R1 + H1 only; the 3.9.101 filename is historical)
- **Active Task Pointer**: `TASK-2026-12-10-held-gate-r1-h1`
- **Start Time**: `2026-12-10`
- **Execution Scope**: `src/receipt.js`, `src/detector-health.js`, `tests/receipt.test.js`, `tests/detector-health.test.js`, this record, the spec status, `docs/README.md`
- **Execution State**: R1 and H1 implemented and verified; included in 3.9.110; 953/953, typecheck 0, build 1,035,361 / `f75ef74d…`; published 2026-12-10 (`v3.9.110` → `6fb4a06`).
- **Next Action**: Gate 1 review of 3.9.110; no separate release, tag or publish.
- **Mapped `pk:tasks` Status**: R1 receipt `t` alias and H1 current-failure gate implemented; gates pending.

**TDD Route**: mode off; decision skipped; posture tests-after/regression; reason no explicit TDD request.

## Context

Two held diagnostic-contract items from the 3.9.100 live review are still open:

- **R1**: `F.exportRun()` serializes attempt rows with the wall clock under `t`. `src/receipt.js` only reads `startAt`, so the Last run row falls back to the profile-wide `run` summary (the 250-attempt store) instead of the current run.
- **H1**: health could report `dial-recovery-failed` from cumulative counters with no current, timed failure. 3.9.109 stopped counting no-green waits and resets counters on a real lock; this pass makes the pure health contract explicit and adds the missing regression case.

## Non-Goals

- No separate version bump, tag, push, PR or publish. R1/H1 ships inside the 3.9.110 release candidate, which is not yet tagged or published.
- No detector threshold, radius band, scan range or fishing-rule change.
- No receipt schema, copy payload or storage-key change.
- C1, A1, A2, A3 and D1 remain deferred; they need live evidence or separate owner approval.

## Acceptance Criteria

**AC-01 — R1 receipt scope.** `src/receipt.js` accepts `t` as the attempt wall clock when `startAt` is absent. Counts and the best catch are scoped to the run start. Legacy untimed rows still fall back to the export `run` summary. A compact-row test shaped like `exportRun()` proves the 250-row aggregate no longer leaks into the current row.

**AC-02 — H1 current failure.** `health()` reports `dial-recovery-failed` only for a timed failure (`lastFailAt`) that is at most 30 s old and is not older than a later dial lock (`lastAt`). A healthy catch or a no-live-dial window with cumulative counters produces no finding. A real recent green-dial failure still produces the finding and its evidence.

**AC-03 — Gates.** Focused `tests/receipt.test.js` and `tests/detector-health.test.js` pass; full `node --test` passes; WSL `tsc --noEmit` exits 0; `tests/docs.test.js` passes; `git diff --check` exits 0.

## Evidence

| AC | Command | Result |
| :--- | :--- | :--- |
| AC-01 | `node --test tests/receipt.test.js` | **pass** — 15/15; compact `t` rows scope to the run, legacy untimed rows keep the export summary |
| AC-02 | `node --test tests/detector-health.test.js tests/detector-health-core.test.js` | **pass** — 43/43; a timed, current failure still fires; cumulative counters and a lock after the failure do not |
| AC-03 | `node --test`; WSL `tsc --noEmit`; `tests/docs.test.js`; `git diff --check` | **pass** — 953/953 in the 3.9.110 candidate; typecheck 0; docs 4/4; diff check 0 |

## Gate Record

- `node --test`: **pass** (953/953 in the 3.9.110 candidate).
- WSL `tsc --noEmit`: **pass** (0).
- `node --check src/receipt.js src/detector-health.js` and `node --check dist/autofish.user.js`: **pass** (0).
- `node build-userscript.js` twice: **1,035,361 bytes / `f75ef74d1328b64cdc41cc7c11d93cf09365ed2f25d2be659cfe72bee57d6764`**, byte-identical. Header is 3.9.110 in the candidate; not tagged or published.
- `node --test tests/docs.test.js`: **4/4**.
- `bash .promptkit/scripts/check-doctor.sh`: exit **0**, `docs-drift OK(10/10)`.
- `git diff --check`: exit **0**.

No version bump, tag, push or release. `dist/autofish.user.js` in the working tree is the local candidate and must not be installed as the published 3.9.109 build.
