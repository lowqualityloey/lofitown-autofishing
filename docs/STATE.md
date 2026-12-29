# Project State & Living Execution Tracker

<!-- Bounded projection: respect state-guard thresholds; pk:checkpoint archives history to docs/STATE-ARCHIVE.md. -->
## 1. Executive Summary & Current Position
- **Project**: lofitown-autofishing; autofish 3.9.137 published 2026-12-29 (PR #46 merged `07e54a1`; release commit `8dcad7e`; CI `52493193063`; base 3.9.136 published 2026-12-28; manifests archived at `docs/releases/archive/3.9.135.json` and `archive/3.9.136.json`; earlier history in `docs/STATE-ARCHIVE.md`).
- **Milestone**: M2 active; M1/M3 closed.
- **Status**: **3.9.137 PUBLISHED 2026-12-29** — PR #46: trophy card cleanup rev 4 (`TROPHY_CLEAN_REV = 4`), return walk around obstacles and stool seats, dry seats not saved, pause stops the reload return walk; build 1,558,405 / `c829ef94…`; focused 399/399, full 1345 (1344 passed, 1 skipped), docs 6/6, typecheck 0; source `09:42:00Z` (id `502163698`), mirror `09:42:45Z` (id `502164699`), both 1,558,405 / `c829ef94…`; CI `52493193063` green; fresh-profile PASS 13.9 s; three waivers carried, not passed.
- **Branch**: `main` at `8dcad7e` (3.9.137 release commit; publication record on top); previous tags `v3.9.120`..`v3.9.136` fixed; PR #46 merged; **Updated**: 2026-12-29.
- **Engine Version**: v2.13.0 @ unknown
- **Release status**: projected below; machine-checked by `bash .promptkit/scripts/check-doctor.sh --release`; the manifest is the source of truth.
<!-- RELEASE-STATUS:START -->
version: 3.9.137
tag: v3.9.137
commit: 8dcad7e8821119220ba0d266508608f7543e2238
status: published
asset_size_bytes: 1558405
asset_sha256: c829ef944904afc44a0f8fd2d4ab27afb54bd98fe69fdb59d080ec1fcb91c361
<!-- RELEASE-STATUS:END -->
- **Owner live gates**: previous live checks passed with limits; `firefox-live-session` retired; W1 idle PASS, A2 PASSED 2026-12-21, A3 3.9.129 PASSED C1–C5; W1 awaits owner acceptance; W2 not passed; E1 pending; three waivers deferred to 3.9.138, not passed. 2026-12-29 candidate live (Aside): pause/walk/seat evidence in task records; trophy cleanup rev 4 on `nepchur` (53 cards rev 3 → rev 4; 23 changed with backup, 31 already clean, 0 failed; 9 owner PNGs pixel-identical; injected build, Clean button not clicked).
---

## 2. Milestone & Task Progress
- [/] **Milestone 1** — in-game AutoFish panel (session reducer, server records, layout, HUD, guards G1-G7, wake lock + reload resume, install page). Live-verified.
- [/] **Milestone 2** — trustworthy accuracy & seat-aware sessions (fish-attempt oracle, catch ledger, WebGL readback, post-render hook, `__fish.doctor()`, `__fish.exportRun()`, guard/blind diagnostics). Detailed 3.9.6–3.9.31 notes & closed tasks `T1`–`T10`, `Milestone R`, `Milestone 3` archived in `docs/STATE-ARCHIVE.md`.
- [x] **Fish inventory UX fix + grid overlap + readable grid meta + UI polish + List/Grid** (L2; 2026-12-26; PR #42 merged `581b687`; released in 3.9.132): `docs/tasks/TASK-2026-12-26-fish-inventory-ux.md`; review `docs/reviews/2026-12-26-fish-inventory-ux.md`.
- [x] **3.9.132 release** (L3; published 2026-12-26; tag `v3.9.132` → `71e3b7d`; CI `51919735403`; both 1,435,145 / `e02e0b35…`; three waivers deferred to 3.9.133, not passed).
- [x] **Fish inventory smart-sell rules + filter-aware picks + Select visible clarity + filled icons** (L2; 2026-12-26; 3.9.133 published 2026-12-26; tag `v3.9.133` → `fddc14c`; CI `51934026469` green; both 1,446,097 / `c07fb9e9…`; three waivers deferred to 3.9.134, not passed): task `docs/tasks/TASK-2026-12-26-fish-inventory-sell-rules.md`; review `docs/reviews/2026-12-26-fish-inventory-sell-rules.md`.
- [x] **Remember and return to the last fishing seat in any zone** (L2; 2026-12-27; 3.9.134 published 2026-12-27): task `docs/tasks/TASK-2026-12-27-last-seat-return.md`; spec `docs/specs/2026-12-27-last-seat-return.md`; per-profile seat record, Last seat default, heartbeat `lastSeat`, dynamic any-zone route; live PASS 2026-12-27.
- [x] **3.9.134 release** (L3; published 2026-12-27; tag `v3.9.134` → `4b5d27e`; CI `52053594512`; both 1,463,115 / `8ac39e7b…`; publication record `0d704dd`).
- [x] **PR #43 follow-ups for 3.9.135** (L2; 2026-12-27; 3.9.135 published 2026-12-27): task `docs/tasks/TASK-2026-12-27-pr43-followups.md`; spec `docs/specs/2026-12-27-pr43-followups.md`; trophy white cleanup (`TROPHY_CLEAN_REV=2`), recovery UI, capture retry, PiP while not fishing; build 1,474,263 / `b022b7ab…`; live candidate PASS 2026-12-27.
- [x] **3.9.135 release** (L3; published 2026-12-27; tag `v3.9.135` → `a96291b`; CI `52060927107`; both 1,474,263 / `b022b7ab…`; publication record `fc0837b`; final CI `52062087628`).
- [x] **Opt-in Discord status + one-time custom link (released in 3.9.136)** (L2; 2026-12-27; PR #44 merged `11e32cc`; 3.9.136 published 2026-12-28): task `docs/tasks/TASK-2026-12-27-discord-presence.md`; helper `discord-presence.js`, launcher, panel toggle; focused 247/247; live PASS 2026-12-27.
- [x] **Trophy viewer, cleanRev 3, last-seat routing, Shiny star matcher and recovery follow-ups (3.9.136, merged PR #45 `3debd1f`)** (L2; 2026-12-28; live-verified with limits): task `docs/tasks/TASK-2026-12-28-trophy-lastseat-recovery-followups.md`; build 1,509,589 / `f7941e2a…`; PR merged: https://github.com/lowqualityloey/lofitown-autofishing/pull/45
- [x] **3.9.136 release** (L3; published 2026-12-28; task `docs/tasks/TASK-2026-12-28-3.9.136-release.md`; plan `docs/releases/3.9.136-publication-plan.md`; release commit `f79d0d5`, tag `v3.9.136`; CI `52233191003`; source/mirror 1,509,589 / `f7941e2a…`; three waivers deferred to 3.9.137, not passed; publication record `e186089`; final CI `52234976784` green).
- [ ] **Pause stops the return walk; last-seat settle window and seat try radius** (L2; 2026-12-29; merged PR #46, released in 3.9.137 (2026-12-29); live-verified in Aside with limits): task `docs/tasks/TASK-2026-12-29-pause-stops-walk-and-last-seat-arrival.md`; spec `docs/specs/2026-12-29-pause-stops-walk-and-last-seat-arrival.md`; `F.pause` cancels the walk, Resume re-arms once; `walkSettleMs` 4000, `seatTryPx` 20; focused 416/416, full 1315, build 1,515,193 / `9dce72e2…`.
- [ ] **Return walk around obstacles; stool seats sat with the interact key; dry seats not saved** (L2; 2026-12-29; merged PR #46, released in 3.9.137 (2026-12-29); live-verified in Aside with limits): task `docs/tasks/TASK-2026-12-29-walk-around-obstacles.md`; spec `docs/specs/2026-12-29-walk-around-obstacles.md`; `Travel.planRoute` + `walkRoute` follower, `travelSeatAt`/`travelInteract`, `F.seatSnapshot` water/prompt guard; focused 376/376, full 1339, build 1,546,204 / `5d30744e…`.
- [ ] **Trophy card cleanup rev 4: keep white card art, clear white spots and blue circles, repair erased art** (L2; 2026-12-29; merged PR #46, released in 3.9.137 (2026-12-29); live-verified in Aside): task `docs/tasks/TASK-2026-12-29-trophy-cleanup-rev4.md`; `TROPHY_CLEAN_REV = 4`, `cardFrameRect`, outside-only bright/cool clearing with in-frame repair, `repairCardFrameHoles`; full 1345, docs 6/6, build 1,558,405 / `c829ef94…`; live `nepchur`: 53 cards rev 3 → rev 4, 23 changed with backup, 31 already clean, 0 failed; limits in task §6/§7.

---

## 3. Active Working Set
- **Target Workspace / Package**: standalone repo, plain CommonJS + browser globals
- **Active RFC / Spec**: 3.9.137 published `docs/specs/2026-12-29-trophy-cleanup-rev4.md` (latest), `docs/specs/2026-12-29-walk-around-obstacles.md`, `docs/specs/2026-12-29-pause-stops-walk-and-last-seat-arrival.md`; manifest `docs/releases/3.9.137.json` (published); base 3.9.136 manifest archived at `docs/releases/archive/3.9.136.json`.
- **Active Task Spec**: `docs/tasks/TASK-2026-12-29-3.9.137-release.md` (published 2026-12-29); feature tasks `TASK-2026-12-29-{trophy-cleanup-rev4,walk-around-obstacles,pause-stops-walk-and-last-seat-arrival}.md`.
- **Release authorization checkpoint** (`AUTH-3.9.137-release-20261229`): owner instruction 2026-12-29, \"pr checks fails? resolve it then merge and then prepare release and publish\", recorded at `2026-12-29T09:16:35Z` in `docs/releases/3.9.137-publication-plan.md`, authorized PR #46 check fix and merge, release commit, tag `v3.9.137`, push, source and mirror releases, verification and closeout; executed 2026-12-29 (tag `v3.9.137` → `8dcad7e`; CI `52493193063` green).
- **Release authorization checkpoint** (`AUTH-3.9.135-release-20261227` + prior): 3.9.135 published 2026-12-27 (tag `v3.9.135` → `a96291b`; CI `52060927107` green; source/mirror 1,474,263 / `b022b7ab…`); prior tags fixed.
- **Key Source Files**: `discord-presence.js`, `discord-presence.config.json`, `launcher/windows/`, `src/presence.js`, `panel.js`, `src/trophystar.js`, `src/timing.js`, `fishserve.js`, `types.d.ts`, `src/travel.js`, `autofish.js`, `dist/autofish.user.js`, `tests/`, `tests/fixtures/`, `docs/*`.
- **Verification Commands**: `npm run typecheck`; `node --test`; `bash .promptkit/scripts/check-doctor.sh`; release: `scripts/validate-release-manifest.sh --root .`, `check-release-manifest.js --mirror`, doctor `--release`, `release.js --check`.
---
## 3A. Execution-Control Projection (Optional)
> `docs/tasks/<task-id>.md` is authoritative; escape `|` as `\|` in tables.
- **Task ID**: `TASK-2026-12-29-3.9.137-release`
- **Task Record**: `docs/tasks/TASK-2026-12-29-3.9.137-release.md`
- **Ceremony Level**: 3 (Release-Critical) — 3.9.137 release on published 3.9.136.
- **Specification**: `docs/releases/3.9.137-publication-plan.md`
- **Execution Scope**: PR #46 code, tests and `dist/autofish.user.js`; `docs/releases/3.9.137*`, archived `archive/3.9.136.json`, release task, owner docs.
- **Execution State**: 3.9.137 published 2026-12-29 (tag `v3.9.137` → `8dcad7e`; CI `52493193063` green; source `09:42:00Z` id `502163698`, mirror `09:42:45Z` id `502164699`, both 1,558,405 / `c829ef94…`; stable URL HTTP 200 same bytes/hash; `release.js --check` 0; fresh-profile PASS 13.9 s; validator/manifest `--mirror`/doctor `--release` passed; three waivers deferred to 3.9.138, not passed); PR #46 merged `07e54a1`; focused 399/399; full 1345 (1344 passed, 1 skipped); typecheck 0; docs 6/6; build 1,558,405 / `c829ef94…`; live Aside 2026-12-29 with limits.
- **Next Action**: None for 3.9.137; published and recorded. Keep tags `v3.9.120`..`v3.9.137` fixed; keep the three waivers waived, not passed, deferred to 3.9.138.
- **Mapped `pk:tasks` Status**: published 2026-12-29
- **Active Task Pointer**: `TASK-2026-12-29-3.9.137-release` (3.9.137 published 2026-12-29)
- **Owner / Current Actor**: `Buffy`
- **Current Actor**: `Buffy`
- **Start Time**: 2026-12-29 09:16 UTC
- **Current Revision**: 3.9.137 published 2026-12-29 (release commit `8dcad7e`; tag `v3.9.137`; CI `52493193063`; build 1,558,405 / `c829ef94…`)
---

## 4. Locked Technical Invariants (Do Not Undo)
Human-approved rules only, each with an inline source (`DECISION-*` or `policy: <path>`; `protocols/context-sync.md` §3.1); candidate learnings stay in §4A.

**Illustrative syntax — not invariant entries.**

```text
<invariant> — source: DECISION-<spec-slug>-<nnn>
<invariant> — source: policy: <project-relative path>
```

A candidate learning or derived baseline is never locked without one of those sources; keep it in §4A until a human decision is recorded.

Detected-document divergences belong in the Intake Record, not §4; an unsupported override claim stays out.

**Empty state — not an invariant entry.** Leave §4 without entry bullets until a decision is locked; never pre-fill one.

---

## 4A. Candidate Learnings (Unpromoted)

Staging area for proposed rules; never policy or invariants until a recorded human decision (approver, date, evidence, destination; `protocols/context-sync.md` §3.1).

| Date | Proposed Rule | Source / Evidence | Scope | Status | Human Decision (approver, date, destination) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| not tracked | not tracked | not tracked | not tracked | not tracked | not tracked |

---

## 5. Known Blockers, Risks & Open Questions
- **Blockers**: no code blocker for 3.9.137; 3.9.136 live limits: cross-zone/fault paths test-only, 20/25 shiny cards scan-only, Discord card not visually inspected; agent task windows suppress the external-protocol prompt; Firefox is a **deferred gate**, not a pass; accepted residuals: 3.9.93 tick p95 6.4 >4 ms, 3.9.97 A1 HOLD (`readScale:1`), A3 10.8% lower, no CPU profile, 3.9.98–3.9.100 holds; history in `docs/STATE-ARCHIVE.md` and `docs/releases/CHECKLIST.md`.
- **Architectural Questions**: none open.
- **Open questions**: field-only live catches and long-run budget edges remain open; task record holds boundaries/coverage.
- **Technical Debt & Risks**: user-account automation risk; **Gecko frame-budget risk** (live Firefox unverified, owner-gated): matrix failures, 452 ms soak stall, 6 detector-blind warnings, heap unmeasured; Chromium long tasks are game-chunk only; verify capture address before a live pass; history in `docs/STATE-ARCHIVE.md`.

---

## 6. Recent Architectural Decisions (ADR Log)
Older decisions (2026-10-27–2026-11-17) are archived in `docs/STATE-ARCHIVE.md`; the 2026-11-17/18 rows below are compact pointers to their archived full records.

| Date | Title & Scope | Decision Summary | ADR File |
| :--- | :--- | :--- | :--- |
| 2026-11-17 | Focus session hold | Focus pauses the run with a named reason, draws nothing, and releases when the session ends or the toggle clears; `focusPref` stores the setting, not the live hold; a focus tick takes over a guard pause. | `AUTOFISH.md` 3.9.38-3.9.40; `docs/STATE-ARCHIVE.md` |
| 2026-11-18 | Unknown worklist | `__fish.log().worklist` classifies the cumulative unknown map at read time; aliases cover Pharaoh Cuttlefish and Golden Canny; released v3.9.49. | `AUTOFISH.md` 2026-11-18; `docs/STATE-ARCHIVE.md` |
| 2026-12-27 | Opt-in Discord status via local helper | Narrow status text in `src/presence.js`; optional zero-dep `discord-presence.js` on `127.0.0.1:8732` bridges `POST /presence` to stock Discord IPC with an Application ID; off by default, lofi.town origins only; status-line click edits helper address; arRPC/Vencord and webhook/bot rejected. | `docs/specs/2026-12-27-discord-presence.md`; `docs/reviews/2026-12-27-discord-presence.md` |
| 2026-12-27 | One-time AutoFish Discord link | Login auto-start removed; HKCU `autofish-presence://start` setup copies helper/launcher/config to `%LOCALAPPDATA%\AutoFish`; switch-on `/health` probe then hidden `a target=\"_blank\"` link when missing; switch-off `{active:false, stop:true}` clears and exits; tracked public Application ID; live PASS on builds 1,498,203 and 1,498,334. | `docs/specs/2026-12-27-discord-presence-launcher.md` |

---

## 7. Next Immediate Actions (Queued)
1. 3.9.137 published 2026-12-29 (tag `v3.9.137` → `8dcad7e`; CI `52493193063` green; source/mirror 1,558,405 / `c829ef94…`; fresh-profile PASS 13.9 s; three waivers deferred to 3.9.138, not passed); PR #46 merged `07e54a1`; base 3.9.136 published 2026-12-28 (publication record `e186089`).
2. 3.9.135 is the prior published release (tag `v3.9.135` → `a96291b`; CI `52060927107`/`52062087628` green; both 1,474,263 / `b022b7ab…`); three waivers carried and deferred to 3.9.137, **not passed**.
3. Never move tags `v3.9.120`..`v3.9.137`; release tags, mirrors and frozen dist artifacts must not move; history in `docs/releases/CHECKLIST.md` and §5.
4. W1 `speed-calibration-matrix` awaits owner acceptance: idle PASS; A2 PASSED 2026-12-21; A3 Option B 3.9.129 PASSED C1–C5; W2 not passed; E1 pending; `firefox-live-session` retired.

---

## 8. Session Continuity Log
Archive boundary: `state-retention:` in `PROMPTKIT.md`; run `node scripts/state-archive.js` (`--dry-run` first); keeps two newest §8 rows; future `--today` refused (exit 3).
Compact record of pairing sessions (older rows in `docs/STATE-ARCHIVE.md`).
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->

| Date | Engineer / Agent | Milestone / Focus | Key Changes & Artifacts |
| :--- | :--- | :--- | :--- |
| 2026-12-29 | Buffy | 3.9.137 release (published) | PR #46 checks green (run `52491798695`), merged `07e54a1`; release commit `8dcad7e` tagged `v3.9.137`; CI `52493193063` green; source/mirror 1,558,405 / `c829ef94…`; fresh-profile PASS 13.9 s; validator/manifest/doctor passed; three waivers deferred to 3.9.138. |
| 2026-12-29 | Buffy | Trophy card cleanup rev 4 (merged PR #46, released in 3.9.137 (2026-12-29)) | `TROPHY_CLEAN_REV = 4`, `cardFrameRect`, outside-only bright/cool clearing with in-frame repair, `repairCardFrameHoles`; full 1345 (1344 passed, 1 skipped), docs 4/4, typecheck 0, build 1,558,405 / `c829ef94…`; live Aside `nepchur`: 53 cards rev 3 → rev 4, 23 changed with backup, 31 already clean, 0 failed; 9 owner PNGs pixel-identical; limits: injected build, Clean button not clicked, one profile. |
| 2026-12-29 | Buffy | Return walk around obstacles + stool seat interact + dry seat guard (merged PR #46, released in 3.9.137 (2026-12-29)) | `Travel.planRoute` + `walkRoute` follower, `travelSeatAt`/`travelInteract`, `F.seatSnapshot` water/prompt guard; full 1339, build 1,546,204 / `5d30744e…`; live Aside on `bc85769e…`: return seated on seat `x536y728`, catches 22 → 23; limits: portable chair, dry-seat and seat-path hardening test-only. |
| 2026-12-29 | Buffy | Pause stops the return walk + last-seat return (merged PR #46, released in 3.9.137 (2026-12-29)) | `F.pause` cancels the walk, Resume re-arms once; `walkSettleMs` 4000, `seatTryPx` 20; full 1315, build 1,515,193 / `9dce72e2…`; live Aside `9b789af1…`: Pause kept the character standing 38.5 s, Resume returned and fished; settle/seat-try test-only. |
| 2026-12-28 | Buffy | 3.9.136 release (published) | Merged PR #45 (`3debd1f`); release commit `f79d0d5` tagged `v3.9.136`; CI `52233191003` green; source/mirror 1,509,589 / `f7941e2a…`; stable URL HTTP 200 same bytes/hash; `release.js --check` 0; fresh-profile PASS 12.2 s; validator/manifest/doctor `--release` passed; three waivers deferred to 3.9.137; publication record `e186089`; final CI `52234976784` green. | `docs/releases/3.9.136*`, `docs/tasks/TASK-2026-12-28-3.9.136-release.md`, owner docs |
| 2026-12-26 | Buffy | 3.9.131 release (published) | PR #41 merged 3e5ae24; release commit e788b58, tag `v3.9.131`, CI 51888351370 green; both 1,415,576 / `5b4698a5…`; `release.js --check` 0; fresh-profile PASS 12.7 s; three waivers deferred to 3.9.132, not passed; publication record pushed without moving the tag. | `docs/releases/3.9.131*`, `docs/tasks/TASK-2026-12-26-3.9.131-release.md`, owner docs, `CHECKLIST.md`, `STATE-ARCHIVE.md` |

---

## 9. Session Spend Ledger
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->
Older rows archived in `docs/STATE-ARCHIVE.md`.

| Session | Turns | Measured in/out | Estimated context payload | Note |
| :--- | :--- | :--- | :--- | :--- |
| 2026-12-29 (3.9.137 release) | not tracked | host telemetry unavailable | not measured | verification=PR #46 merged 07e54a1, full 1345, typecheck 0, build 1,558,405 / c829ef94…, release commit 8dcad7e, tag v3.9.137, CI 52493193063 green, source/mirror 1,558,405 / c829ef94…, fresh-profile PASS 13.9 s; outcome=published |
| 2026-12-29 (trophy cleanup rev 4 candidate) | not tracked | host telemetry unavailable | not measured | verification=focused 399/399, full 1345 (1344 passed, 1 skipped), docs 4/4, typecheck 0, build 1,558,405 / 902e3611… twice, live Aside 2026-12-29 (53 cards rev 3 → rev 4; 23 changed with backup, 31 already clean, 0 failed; 9 owner PNGs pixel-checked); outcome=implemented, branch commits + draft PR #46 (unreleased) |
| 2026-12-28 (3.9.136 release) | not tracked | host telemetry unavailable | not measured | verification=PR #45 merged 3debd1f, focused 487/488 (1 skipped), full 1307/1308 (1 skipped), typecheck 0, docs 6/6, build 1,509,589 / f7941e2a… twice, release commit f79d0d5, tag v3.9.136, CI 52233191003 green, source/mirror 1,509,589 / f7941e2a…, stable URL HTTP 200 same bytes/hash, release.js --check 0, fresh-profile PASS 12.2 s, validator/manifest/doctor --release passed, publication record e186089, final CI 52234976784 green; outcome=published |
| 2026-12-27 (last seat candidate) | not tracked | host telemetry unavailable | not measured | verification=focused 364/364, full 1253 (1252 pass, 1 skipped), typecheck 0, docs 4/4, builds 1,463,115 / `8ac39e7b…`, doctor 0, live check PASS 2026-12-27; outcome=3.9.134 approved |
| 2026-12-26 (3.9.132 release) | not tracked | host telemetry unavailable | not measured | verification=PR #42 merged 581b687, full 1230/1230, focused 89/89, typecheck 0, builds 1,435,145 / `e02e0b35…`, docs 7/7, validator/manifest published, doctor 0, release commit 71e3b7d, tag v3.9.132, CI 51919735403 green, both 1,435,145 / `e02e0b35…`, release.js --check 0, fresh-profile PASS 11.6 s, publication record e9ce04f, CI 51921402979 green, three waivers deferred to 3.9.133 not passed; outcome=published |
- **Running total**: `not measured` on current session; 128k–240k heuristic payload on 2026-11-22 row. Refreshed by `pk:checkpoint`; one row per session.
- **Note evidence**: use `duration=; repairs=; interventions=; verification=; outcome=`; never infer `0`, `passed`, or `accepted` from missing evidence.
- **Evidence boundary**: operational telemetry, not CPAC benchmark evidence or provider billing; preserve historical rows and five-column shape without silent backfill.
