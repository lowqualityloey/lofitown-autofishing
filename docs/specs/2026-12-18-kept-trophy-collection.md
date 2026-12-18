# SPEC-2026-12-18 — kept trophy cards move to their own unlimited collection (L2)

- **Status**: **IMPLEMENTED (commit `5ba6af9`, 2026-12-18) — PUBLISHED IN 3.9.125 (tag `v3.9.125` → `b3cbafd`, 2026-12-18).** Owner chose option 2 in the trophy retention discussion; the work is committed as `5ba6af9` and shipped in 3.9.125 (release task `TASK-2026-12-18-3.9.125-release`). **Follow-up in the same commit:** `docs/specs/2026-12-18-trophy-cap-headroom.md` raises `TROPHY_CAP` to 100 (option 1); the `kept` store stays unlimited and unchanged.
- **Ceremony**: L2 (Controlled) for storage, viewer UI and docs; a release is L3 and needs separate owner approval.
- **Task record**: `docs/tasks/TASK-2026-12-18-kept-trophy-collection.md`
- **Base**: published 3.9.124 (`v3.9.124` → `5991a3e`). Branch `freebuff/chat` also carries the uncommitted-relative-to-base 3.9.125 live-evidence harness commit `d01d41a`.
- **Trigger**: the owner's 3.9.124 panel screenshot showed `40/40 saved · 39 kept`; with kept cards sharing the rolling store, every new unkept capture was evicted in the same write.

## 1. Goals

- **G1 — Separate unlimited kept store.** IndexedDB `autofish:trophies:v1` moves to version 2 with a new `kept` object store (keyPath `id`, indexes `at` and `profile`). Kept records live only in `kept`, keep `keep: true`, and have no 24h TTL and no card cap.
- **G2 — Rolling 24h store keeps its rules.** The `cards` store keeps unkept records (`keep: false`), the 24h catch-time TTL, `TROPHY_CAP` (raised to 100 by the follow-up spec), duplicate thinning (3 per species+rarity+variant only when over the cap), and eviction order (ordinary before protected). The pruner and retention text operate on the rolling store only.
- **G3 — Version 1 migration.** On upgrade from version 1, every `cards` row with `rec.keep === true` is deleted from `cards` and copied to `kept`. A full v1 store (`TROPHY_CAP` rows) with `TROPHY_CAP - 1` kept cards and one rolling card becomes 1 rolling card + `TROPHY_CAP - 1` kept cards without data loss.
- **G4 — Kept tab, lazy list and total.** The viewer adds a `Kept` tab with its own count (`counts.kept`). The kept view title is `Kept trophy cards · <profile>`. The kept list is not sliced to the rolling cap and renders in pages of `TROPHY_KEPT_PAGE = 24` with a `Show more (N hidden)` button. The footer reads `N kept · no 24h expiry · no card cap` (plus ` · showing X of N` while lazy-hidden). The 24h footer appends ` · N kept` when kept cards exist. The trophy bar count and tooltip include both stores and show `N in 24h · M kept`.
- **G5 — Keep and release routing.** `setTrophyKeep` removes the record from its old store first. Keeping writes `{...rec, keep: true}` to `kept`. Releasing writes `{...rec, keep: false}` back to `cards` and runs the 24h pruner only while the card is still inside its 24h window; an expired or undated card is only removed from `kept`.
- **G6 — Scoped clear, shared clean/restore.** Clear acts on the open collection only (`kept` in the Kept view, `cards` in the 24h views) and reports `Cleared kept trophy cards.` or `Cleared 24h trophy cards.`. Clean and restore read both stores; restored or cleaned kept records stay in `kept`.
- **G7 — Existing behavior stays.** The `Art trimmed` badge, capture note, download, grouping, sorting, search and the rest of the trophy lightbox behavior are unchanged. The live-evidence `readTrophies()` snapshot reads both stores when `kept` exists.

## 2. Non-goals

- No version bump, release note, tag, commit, push or live game check in this scope.
- No detector, capture, session, reload, key or game-rule change; no new persistent key.
- No rewrite of saved PNGs, species art, or old trimmed records.

## 3. Acceptance criteria

- **AC-01 Split store and migration:** a version 1 database with kept rows upgrades to version 2; kept rows move from `cards` to `kept` and unkept rows stay in `cards`. A new capture into a full store with `TROPHY_CAP - 1` kept cards does not evict any kept card.
- **AC-02 Rolling rules unchanged:** the 24h store still prunes expiry, old small copies, duplicates over the cap and the rolling card cap; kept flags no longer protect rolling rows.
- **AC-03 Kept view:** the Kept tab shows its own total and title; kept rows render lazily (`24` first, then `Show more`) and a kept collection larger than `TROPHY_CAP` stays uncapped; the footer and bar count show both totals.
- **AC-04 Keep/release round trip:** Keep moves a card from `cards` to `kept`, drops it from the open lightbox group (closing or advancing to the next card), updates tabs/hint and the lightbox meta reads `kept · no expiry`; Release returns a fresh card to `cards` (`keep: false`) and removes an expired card.
- **AC-05 Scoped clear and clean/restore:** clearing the Kept view removes only `kept` rows; clearing a 24h view removes only `cards` rows; clean/restore cover both stores.
- **AC-06 Tests, build and docs:** focused trophy, panel, docs and retention tests pass; `dist/autofish.user.js` is rebuilt with `node build-userscript.js`; `npx tsc --noEmit`, `git diff --check` and the doctor check pass; the spec and task are listed in `docs/README.md`.
