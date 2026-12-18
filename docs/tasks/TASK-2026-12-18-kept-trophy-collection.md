# TASK-2026-12-18 — kept trophy cards move to their own unlimited collection

- **Task ID**: `TASK-2026-12-18-kept-trophy-collection`
- **Ceremony Level**: 2 (Controlled) for storage, viewer UI and docs; a release is L3 and needs separate owner approval.
- **Owner / Current Actor**: `Buffy`
- **Current Actor**: `Buffy`
- **Status**: **IMPLEMENTED (commit `5ba6af9`, 2026-12-18) — PUBLISHED IN 3.9.125 (tag `v3.9.125` → `b3cbafd`, 2026-12-18)** — owner chose option 2; code, tests, dist and docs are committed as `5ba6af9` and shipped in 3.9.125 (release task `TASK-2026-12-18-3.9.125-release`). **Follow-up:** `TASK-2026-12-18-trophy-cap-headroom` raises `TROPHY_CAP` to 100; everything else in this record stays as written.
- **Task Record**: this file
- **Specification**: `docs/specs/2026-12-18-kept-trophy-collection.md`
- **Active Task Pointer**: `TASK-2026-12-18-kept-trophy-collection` (scoped work; the 3.9.125 closeout pointer in `docs/STATE.md` is unchanged because this scope does not release)
- **Execution Scope**: `panel.js`, rebuilt `dist/autofish.user.js`, `scripts/live-evidence.js`, `tests/trophy-ui.test.js`, `tests/trophy-render.test.js`, `tests/panel-render.test.js`, `tests/panel.test.js`, `tests/fixtures/trophy-retention-probe.js`, `docs/specs`, `docs/tasks`, `docs/README.md`, `README.md`.
- **Execution State**: implemented in commit `5ba6af9`; published in 3.9.125 (tag `v3.9.125` → `b3cbafd`)
- **Next Action**: none; published in 3.9.125 under `TASK-2026-12-18-3.9.125-release`; do not move published tags.
- **Base**: published 3.9.124 (`v3.9.124` → `5991a3e`); 3.9.125 harness commit `d01d41a` stays as is.

## What changed

1. **`panel.js` storage:** `TROPHY_DB_VERSION = 2`, `TROPHY_KEPT_STORE = 'kept'`, `TROPHY_KEPT_PAGE = 24`. `openTrophyDb` creates the `kept` store and migrates `cards` rows with `keep: true` into it. `withTrophyStore` opens one readwrite transaction over both stores with a facade (`getAll` = rolling rows, `getAllKept` = kept rows, `put` routes by `rec.keep`, `delete` clears both). `trophyPrunePlan` and `trophyRetention` are rolling-store only.
2. **`panel.js` operations:** `saveTrophyCard` writes `keep: false`; new `listKeptTrophyCards(prof)`; `setTrophyKeep` deletes first and routes the new record to `kept` or back to `cards` (fresh releases run the 24h pruner, expired releases do not); `clearTrophyCards(prof, scope)` clears one store; clean/restore read both stores; `refreshTrophyCounts` reports `total`, `recent` and `kept` and counts tiers/variants/missing/backups across both.
3. **`panel.js` viewer:** 7th tab `Kept`; kept view title, lazy pages with `.trophy-more` (`Show more (N hidden)`), kept footer copy, rolling footer appends `· N kept`; clear button scope and copy; bar/tier/log tooltips include both totals; lightbox meta shows `kept · no expiry`; Keep copy updated.
4. **`scripts/live-evidence.js`:** `readTrophies()` reads `cards`, plus `kept` when the store exists, so the snapshot count includes kept cards.
5. **Tests:** retention and Keep unit tests updated for the split store; render sandbox tests cover the lazy kept list; panel-render integration tests cover the Keep/Release round trip, v1 migration and grouping, the full-store kept migration (`TROPHY_CAP - 1` kept cards) plus a new capture, uncapped lazy kept pages and scoped clear; the retention probe opens the current DB version; the panel copy assertion accepts the scoped clear messages.
6. **Docs and build:** this spec/task pair listed in `docs/README.md`, `README.md` trophy description updated, `dist/autofish.user.js` rebuilt at 3.9.124.

## Acceptance checklist

- [x] AC-01 Split store and version 1 migration move kept rows to `kept`; a new capture does not evict kept cards.
- [x] AC-02 Rolling 24h store keeps TTL, duplicate thinning, eviction order and the rolling card cap (raised to 100 by the follow-up task).
- [x] AC-03 Kept tab, total, title, lazy 24-row pages and Show more work; footer and bar counts include both stores.
- [x] AC-04 Keep/release round trip moves records between stores and handles lightbox, tabs and copy.
- [x] AC-05 Clear is view-scoped; clean/restore cover both stores.
- [x] AC-06 Focused tests, typecheck, build, docs test, `git diff --check` and doctor check pass.

## Verification commands

- `node --test tests/trophy-ui.test.js tests/trophy-render.test.js tests/panel-render.test.js tests/trophy-retention.test.js tests/panel.test.js tests/docs.test.js tests/live-evidence.test.js`
- `npx tsc --noEmit`
- `node build-userscript.js`
- `git diff --check`
- `bash .promptkit/scripts/check-doctor.sh`
