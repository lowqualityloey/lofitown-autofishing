# SPEC-2026-12-18 — raise the 24h trophy store cap to 100 for more headroom (L2)

- **Status**: **IMPLEMENTED (commit `5ba6af9`, 2026-12-18) — PUBLISHED IN 3.9.125 (tag `v3.9.125` → `b3cbafd`, 2026-12-18).** Owner chose option 1 ("need more headroom") after reviewing the kept-collection work (option 2); the change is committed as `5ba6af9` and shipped in 3.9.125 (release task `TASK-2026-12-18-3.9.125-release`).
- **Ceremony**: L2 (Controlled) for the storage limit, viewer UI and docs; a release is L3 and needs separate owner approval.
- **Task record**: `docs/tasks/TASK-2026-12-18-trophy-cap-headroom.md`
- **Base**: published 3.9.124 (`v3.9.124` → `5991a3e`), on top of the uncommitted kept-trophy-collection scope (`docs/specs/2026-12-18-kept-trophy-collection.md`). Branch `freebuff/chat` also carries the 3.9.125 live-evidence harness commit `d01d41a`.
- **Trigger**: the kept-collection split left the rolling 24h store at `TROPHY_CAP = 40`. The owner asked for option 1 ("raise `TROPHY_CAP` … need more headroom") from the earlier retention discussion.

## 1. Goals

- **G1 — More rolling headroom.** Raise `TROPHY_CAP` from 40 to 100 for the 24h rolling `cards` store. Nothing else changes in the rolling rules: 24h catch-time TTL, duplicate thinning (3 per species+rarity+variant, only when over the cap), eviction order (ordinary before protected) and the `keepId` survivor rule stay as they are.
- **G2 — Keep the cap in one constant.** The pruner, retention count and text (`N/100 saved`, slots left), render-time row slice, empty-store copy and hint tooltip use `TROPHY_CAP`, never a hardcoded 40. The kept collection stays unlimited in its own `kept` store and never counts against the cap.
- **G3 — Copy follows the split.** Keep status and Keep button tooltip say `no 24h expiry and no card cap`; the 24h hint tooltip names the current cap from `TROPHY_CAP`.
- **G4 — Tests move with the cap.** Unit, render, panel-render, retention and probe tests read the live `TROPHY_CAP` from `panel.js` instead of hardcoding 40; seeds that exceed the cap use a `TROPHY_CAP` offset (`TROPHY_CAP + 10` kept rows, `TROPHY_CAP + 20` rolling rows).

## 2. Non-goals

- No version bump, release note, tag, commit, push or live game check in this scope.
- No lazy paging of the 24h list, no change to the kept tab's lazy paging, no store schema change (database stays at version 2).
- No detector, capture, session, reload, key or game-rule change.
- No change to the 24h TTL, duplicate thinning, eviction order or old saved cards.

## 3. Acceptance criteria

- **AC-01 Rolling cap is 100:** `TROPHY_CAP = 100`; adding one card to a 100-card store prunes back to 100 (duplicates thinned first, then eviction order).
- **AC-02 Retention text and viewer slice follow:** `trophyRetention` reports `cap: 100` and `slots: 100 - total`; `trophyRetentionText` prints `N/100 saved`; the renderer slices to 100 rows when handed 120; the hint tooltip names the live cap.
- **AC-03 Kept collection unchanged:** the `kept` store stays unlimited, migration v1 → v2 still works, kept cards never count against `TROPHY_CAP`, and a kept collection of `TROPHY_CAP + 10` rows stays fully listed and counted.
- **AC-04 Copy and tests:** Keep status/tooltip say `no card cap`; tests read `TROPHY_CAP` from `panel.js`; focused tests, `npx tsc --noEmit`, rebuild, `tests/docs.test.js`, `git diff --check` and the doctor check pass.
