# Project State & Living Execution Tracker

<!-- Bounded projection: respect state-guard thresholds; pk:checkpoint archives history to docs/STATE-ARCHIVE.md. -->
## 1. Executive Summary & Current Position
- **Project**: lofitown-autofishing; autofish 3.9.135 published 2026-12-27 (tag `v3.9.135` → `a96291b`; base 3.9.134 published 2026-12-27, manifest archived; three waivers deferred to 3.9.136, not passed). Earlier history in `docs/STATE-ARCHIVE.md`.
- **Milestone**: M2 active; M1/M3 closed.
- **Status**: **3.9.135 PUBLISHED 2026-12-27** — PR #43 follow-ups: trophy white-particle cleanup (`TROPHY_CLEAN_REV=2`), Stuck-game recovery switches UI, Local capture retry/atomic snapshots/`nextAt`, PiP while not fishing; published last-seat code kept, PR #43's own last-seat item dropped; live ego(lite) candidate 3.9.135 check PASS 2026-12-27; focused 469/469; full 1262/1262; typecheck 0; docs 7/7; build 1,474,263 / `b022b7ab…`; release commit `a96291b` tagged `v3.9.135`; CI `52060927107` green; source `05:11:35Z` (id 499201421), mirror `05:11:54Z` (id 499201633); stable URL HTTP 200 same bytes/hash; `release.js --check` 0; fresh-profile PASS 13.5 s; validator/manifest/doctor `--release` passed; publication record `fc0837b` pushed without moving the tag; final CI `52062087628` green; PR #43 closed as replaced.
- **Branch**: `main` at `fc0837b` (publication record; final verification commit on top; release commit `a96291b`; prior tags `v3.9.134` → `4b5d27e`, `v3.9.133` → `fddc14c`); **Updated**: 2026-12-27.
- **Engine Version**: v2.13.0 @ unknown
- **Release status**: projected below; machine-checked by `bash .promptkit/scripts/check-doctor.sh --release`; the manifest is the source of truth.
<!-- RELEASE-STATUS:START -->
version: 3.9.135
tag: v3.9.135
commit: a96291b782c86bf7b96815c75cf929a4cff09163
status: published
asset_size_bytes: 1474263
asset_sha256: b022b7abcd7d38d8920f37527eb62dfdd3f724f7b97cfb203786e8a72deae1e5
<!-- RELEASE-STATUS:END -->
- **Owner live gates**: readme-synced, species-reload, PiP 3.9.123, in-place 3.9.126, old trophy cards, 3.9.133 inventory sheet and 3.9.134 last-seat return passed; `firefox-live-session` retired; W1 idle PASS; **W1 A2 PASSED** 2026-12-21; A3 Option B 3.9.129 **PASSED C1–C5** (lockDial +10.75%, clean 8.22%); W1 overall awaits owner acceptance; W2 not passed; E1 pending. Three waivers (`speed-calibration-matrix`, `field-watch-runbook`, `secret-trophy-live-capture`) waived, not passed, deferred to 3.9.136. 3.9.135 live ego(lite) candidate check PASS 2026-12-27 (hot-swapped 3.9.135; external resume; winter-cottage last-seat return done 14,125 ms; Local capture re-armed; recovery UI seen; trophy Clean, PiP not-fishing, capture retry not exercised live).
---

## 2. Milestone & Task Progress
- [/] **Milestone 1** — in-game AutoFish panel (session reducer, server records, layout, HUD, guards G1-G7, wake lock + reload resume, install page). Live-verified.
- [/] **Milestone 2** — trustworthy accuracy & seat-aware sessions (fish-attempt oracle, catch ledger, WebGL readback, post-render hook, `__fish.doctor()`, `__fish.exportRun()`, guard/blind diagnostics). Detailed 3.9.6–3.9.31 notes & closed tasks `T1`–`T10`, `Milestone R`, `Milestone 3` archived in `docs/STATE-ARCHIVE.md`.
- [x] **Fish inventory UX fix + grid overlap + readable grid meta + UI polish + List/Grid** (L2; 2026-12-26; PR #42 merged `581b687`; released in 3.9.132): `docs/tasks/TASK-2026-12-26-fish-inventory-ux.md`; review `docs/reviews/2026-12-26-fish-inventory-ux.md`.
- [x] **3.9.132 release** (L3; published 2026-12-26; tag `v3.9.132` → `71e3b7d`; CI `51919735403`; both 1,435,145 / `e02e0b35…`; three waivers deferred to 3.9.133, not passed).
- [x] **Fish inventory smart-sell rules + filter-aware picks + Select visible clarity + filled icons** (L2; 2026-12-26; 3.9.133 published 2026-12-26; tag `v3.9.133` → `fddc14c`; CI `51934026469` green; both 1,446,097 / `c07fb9e9…`; three waivers deferred to 3.9.134, not passed): task `docs/tasks/TASK-2026-12-26-fish-inventory-sell-rules.md`; review `docs/reviews/2026-12-26-fish-inventory-sell-rules.md`.
- [x] **Remember and return to the last fishing seat in any zone** (L2; 2026-12-27; 3.9.134 published 2026-12-27; base 3.9.133 published 2026-12-26): task `docs/tasks/TASK-2026-12-27-last-seat-return.md`; spec `docs/specs/2026-12-27-last-seat-return.md`; per-profile `autofish.lastseat.v1:<profile>` record, Last seat default, heartbeat `lastSeat`, dynamic any-zone route, strict arrival rule and blocked-axis simulations; focused 364/364; full 1253 (1252 pass, 1 skipped); typecheck 0; build 1,463,115 / `8ac39e7b…`; live ego(lite) last-seat return check PASS 2026-12-27.
- [x] **3.9.134 release** (L3; published 2026-12-27; task `docs/tasks/TASK-2026-12-27-3.9.134-release.md`; plan `docs/releases/3.9.134-publication-plan.md` executed; release commit `4b5d27e` tagged `v3.9.134`; CI `52053594512` green; source `03:59:12Z` (id 499154772), mirror `03:59:37Z` (id 499155022), both 1,463,115 / `8ac39e7b…`; `release.js --check` 0; fresh-profile PASS 11.6 s; three waivers deferred to 3.9.135, not passed; publication record `0d704dd` pushed without moving the tag; final CI `52055386029` green).
- [x] **PR #43 follow-ups for 3.9.135** (L2; 2026-12-27; 3.9.135 published 2026-12-27): task `docs/tasks/TASK-2026-12-27-pr43-followups.md`; spec `docs/specs/2026-12-27-pr43-followups.md`; trophy white cleanup (`TROPHY_CLEAN_REV=2`), Stuck-game recovery UI, Local capture retry/atomic snapshots/`nextAt`, PiP while not fishing; 3.9.134 last-seat kept, PR #43 last-seat dropped; focused 469/469; full 1262/1262; typecheck 0; build 1,474,263 / `b022b7ab…`; live ego(lite) candidate PASS 2026-12-27.
- [x] **3.9.135 release** (L3; published 2026-12-27; task `docs/tasks/TASK-2026-12-27-3.9.135-release.md`; plan `docs/releases/3.9.135-publication-plan.md` executed; release commit `a96291b` tagged `v3.9.135`; CI `52060927107` green; source `05:11:35Z` (id 499201421), mirror `05:11:54Z` (id 499201633), both 1,474,263 / `b022b7ab…`; `release.js --check` 0; fresh-profile PASS 13.5 s; three waivers deferred to 3.9.136, not passed; PR #43 closed as replaced).

---

## 3. Active Working Set
- **Target Workspace / Package**: standalone repo, plain CommonJS + browser globals
- **Active RFC / Spec**: 3.9.135 published `docs/releases/3.9.135.md` / manifest `docs/releases/3.9.135.json` (published) / task `docs/tasks/TASK-2026-12-27-pr43-followups.md` / plan `docs/releases/3.9.135-publication-plan.md` (executed 2026-12-27); 3.9.134 manifest archived at `docs/releases/archive/3.9.134.json`; earlier in `docs/STATE-ARCHIVE.md`.
- **Active Task Spec**: `docs/tasks/TASK-2026-12-27-pr43-followups.md` (3.9.135 published 2026-12-27); manifest `docs/releases/3.9.135.json` (published; 3.9.134 archived at `docs/releases/archive/3.9.134.json`).
- **Release authorization checkpoint** (`AUTH-3.9.135-release-20261227` + `AUTH-3.9.134-release-20261227` + `AUTH-3.9.133-release-20261226`): owner instruction 2026-12-27T04:53:37Z ("Go ahead: build and test the 3.9.135 candidate from PR #43, ...") authorized 3.9.135 release commit, tag v3.9.135, push, source/mirror releases, verification, closeout and closing PR #43 as replaced; plan executed 2026-12-27; published (tag v3.9.135 → a96291b; CI 52060927107 green; source/mirror 1,474,263 / b022b7ab…); prior tags fixed.
- **Key Source Files**: `src/timing.js`, `panel.js`, `scripts/overnight-export.js`, `fishserve.js`, `types.d.ts`, `src/travel.js`, `autofish.js`, `dist/autofish.user.js`, `tests/`, `docs/*`.
- **Verification Commands**: `npm run typecheck`; `node --test`; `bash .promptkit/scripts/check-doctor.sh`; release: `scripts/validate-release-manifest.sh --root .`, `check-release-manifest.js --mirror`, doctor `--release`, `release.js --check`.
---
## 3A. Execution-Control Projection (Optional)
> `docs/tasks/<task-id>.md` is authoritative; escape `|` as `\|` in tables.
- **Task ID**: `TASK-2026-12-27-pr43-followups`
- **Task Record**: `docs/tasks/TASK-2026-12-27-pr43-followups.md`
- **Ceremony Level**: 2 (Controlled) — PR #43 follow-ups (trophy white cleanup, recovery switches, Local capture retry and atomic snapshots, PiP while not fishing) on top of published 3.9.134
- **Specification**: `docs/specs/2026-12-27-pr43-followups.md`
- **Execution Scope**: `src/timing.js`, `panel.js`, `scripts/overnight-export.js`, `fishserve.js`, `types.d.ts`, `README.md`, `tests/trophy-render.test.js`, `tests/trophy-ui.test.js`, `tests/timing.test.js`, `tests/panel.test.js`, `tests/panel-render.test.js`, `tests/result-missing.test.js`, `tests/secret-trophy-behavior.test.js`, `tests/overnight-export.test.js`, `tests/fishserve.test.js`, `package.json`, `package-lock.json`, `dist/autofish.user.js` (1,474,263), `AUTOFISH.md`, `docs/specs/2026-12-27-pr43-followups.md`, `docs/tasks/TASK-2026-12-27-pr43-followups.md`, `docs/releases/3.9.135.md`, `docs/README.md`, `docs/STATE.md`; release records and publication under `TASK-2026-12-27-3.9.135-release`; 3.9.134 last-seat code unchanged; no detector/threshold/gate change.
- **Execution State**: 3.9.135 published 2026-12-27: PR #43 follow-ups on base 3.9.134 (PR #43 last-seat dropped, 3.9.134 last-seat kept); live ego(lite) 3.9.135 PASS 2026-12-27 (last-seat return 14,125 ms, capture re-armed, recovery UI seen); focused 469/469, full 1262/1262, typecheck 0, docs 7/7, builds 1,474,263 / b022b7ab…; release commit a96291b, tag v3.9.135, CI 52060927107 green, source 05:11:35Z id 499201421, mirror 05:11:54Z id 499201633, stable URL HTTP 200 same bytes/hash, release.js --check 0, fresh-profile PASS 13.5 s, validator/manifest/doctor --release passed; PR #43 closed as replaced
- **Next Action**: None for 3.9.135; published and recorded, PR #43 closed as replaced. Keep tags v3.9.120..v3.9.135 fixed; keep the three waivers waived, not passed, deferred to 3.9.136.
- **Mapped `pk:tasks` Status**: published 2026-12-27 (3.9.135)
- **Active Task Pointer**: `TASK-2026-12-27-pr43-followups` (3.9.135 published 2026-12-27)
- **Owner / Current Actor**: `Buffy`
- **Current Actor**: `Buffy`
- **Start Time**: 2026-12-27 04:20 UTC
- **Current Revision**: 3.9.135 published 2026-12-27 (release commit `a96291b`, tag `v3.9.135`; build 1,474,263 / `b022b7ab…`; full 1262/1262; typecheck 0; validator/manifest/doctor `--release` passed)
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
- **Blockers**: no code blocker. Firefox is a **deferred gate**, not a pass (`firefox-live-session` retired, D1). Accepted residuals: 3.9.93 panel tick p95 6.4 >4 ms; 3.9.97 read-cost A1 structural HOLD (`readScale:1`), A3 10.8% lower (short of 40%), no CPU profile; 3.9.98–3.9.100 receipt/species/health holds. History in `docs/STATE-ARCHIVE.md` and `docs/releases/CHECKLIST.md`.
- **Architectural Questions**: none open.
- **Open questions**: field-only live catches and long-run budget edges remain open; the accepted boundaries and synthetic coverage are recorded in the task record.
- **Technical Debt & Risks**: user-account automation risk; **Gecko frame-budget risk** (live Firefox unverified, owner-gated): matrix failures, 452 ms soak stall and 6 detector-blind warnings unresolved; Firefox heap unmeasured; Chromium long tasks are game-chunk only; history in `docs/STATE-ARCHIVE.md`. Dual checkout: verify capture address before a live pass.

---

## 6. Recent Architectural Decisions (ADR Log)
Older decisions (2026-10-27–2026-11-17) are archived in `docs/STATE-ARCHIVE.md`; the 2026-11-17/18 rows below are compact pointers to their archived full records.

| Date | Title & Scope | Decision Summary | ADR File |
| :--- | :--- | :--- | :--- |
| 2026-11-17 | Focus session hold | Focus pauses the run with a named reason, draws nothing, and releases when the session ends or the toggle clears; `focusPref` stores the setting, not the live hold; a focus tick takes over a guard pause. | `AUTOFISH.md` 3.9.38-3.9.40; `docs/STATE-ARCHIVE.md` |
| 2026-11-18 | Unknown worklist | `__fish.log().worklist` classifies the cumulative unknown map at read time; aliases cover Pharaoh Cuttlefish and Golden Canny; released v3.9.49. | `AUTOFISH.md` 2026-11-18; `docs/STATE-ARCHIVE.md` |

---

## 7. Next Immediate Actions (Queued)
1. 3.9.135 published 2026-12-27 (tag `v3.9.135` → `a96291b`; CI `52060927107` green; source `05:11:35Z` id 499201421, mirror `05:11:54Z` id 499201633, both 1,474,263 / `b022b7ab…`; stable URL HTTP 200 same bytes/hash; `release.js --check` 0; fresh-profile PASS 13.5 s; doctor `--release` passed; publication record `fc0837b` pushed without moving the tag; final CI `52062087628` green; PR #43 closed as replaced (`2026-12-27T05:20:55Z`)); three waivers carried and deferred to 3.9.136, **not passed**.
2. Never move tags `v3.9.120`..`v3.9.135`; release tags, mirrors and frozen dist artifacts must not move; history in `docs/releases/CHECKLIST.md` and §5.
3. W1 `speed-calibration-matrix` awaits owner acceptance: idle PASS; A2 PASSED 2026-12-21; A3 Option B 3.9.129 PASSED C1–C5 (lockDial +10.75%, clean 8.22%); W2 not passed (L-09 + field-only catches pass; rest carried/re-held D2); E1 pending; `firefox-live-session` retired.

---

## 8. Session Continuity Log
Archive boundary: `state-retention:` in `PROMPTKIT.md`; run `node scripts/state-archive.js` (`--dry-run` first); keeps two newest §8 rows; future `--today` refused (exit 3).
Compact record of pairing sessions (older rows in `docs/STATE-ARCHIVE.md`).
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->

| Date | Engineer / Agent | Milestone / Focus | Key Changes & Artifacts |
| :--- | :--- | :--- | :--- |
| 2026-12-27 | Buffy | 3.9.135 release (published) | PR #43 follow-ups ported onto base 3.9.134 (trophy white cleanup, Stuck-game recovery UI, Local capture retry/atomic snapshots/`nextAt`, PiP while not fishing), 3.9.134 last-seat kept, PR #43 last-seat dropped; live ego(lite) candidate 3.9.135 PASS 2026-12-27; release commit `a96291b`, tag `v3.9.135` (05:09:34Z), CI `52060927107` green, source 05:11:35Z (id 499201421), mirror 05:11:54Z (id 499201633), both 1,474,263 / `b022b7ab…`, stable URL HTTP 200 same bytes/hash, `release.js --check` 0, fresh-profile PASS 13.5 s, publication record `fc0837b` pushed without moving the tag, final CI `52062087628` green, PR #43 closed as replaced; three waivers deferred to 3.9.136, not passed. | `docs/releases/3.9.135*`; `docs/tasks/TASK-2026-12-27-*`; owner docs |
| 2026-12-27 | Buffy | 3.9.134 release (published) | Live ego(lite) last-seat return check PASS 2026-12-27 on installed 3.9.134; release commit 4b5d27e; tag v3.9.134 (03:57:01Z); CI 52053594512 green; source 03:59:12Z (id 499154772), mirror 03:59:37Z (id 499155022), both 1,463,115 / 8ac39e7b…; stable URL HTTP 200 same bytes/hash; release.js --check 0; fresh-profile PASS 11.6 s; validator/manifest/doctor --release passed; three waivers deferred to 3.9.135, not passed; publication record 0d704dd pushed without moving the tag; final CI 52055386029 green. | `docs/releases/3.9.134*`; `docs/tasks/TASK-2026-12-27-*`; owner docs |
| 2026-12-27 | Buffy | Last seat return (3.9.134 feature; live check passed) | Implemented per-profile last-seat record, Last seat default, heartbeat lastSeat, dynamic any-zone route (World Map label or same scene) and named failures; arrival rule made strict (8 px stop-short tolerance only on the saved-facing axis; across-facing axis must be reached; blocked across-facing axis fails instead of sitting; blocked saved-facing axis within 8 px sits; blocked-axis simulations added); fixed Vivid Swamp unchanged; focused 364/364, full 1253 (1252 pass, 1 skipped), typecheck 0, docs 4/4, build 1,463,115 / 8ac39e7b…; owner clicked Update in ego(lite) Tampermonkey (3.9.134 installed); live last-seat return PASS 2026-12-27 (winter-cottage (362.6, 609.6) ArrowDown → reload → external resume → walk (363.1, 609.4) → portable-down → CAST prompt → done 14,057 ms; run continued). | `src/travel.js`, `autofish.js`, `panel.js`, `tests/last-seat.test.js`, `tests/panel.test.js`, spec/task/release note, owner docs |
| 2026-12-26 | Buffy | 3.9.131 release (published) | Owner instruction "push commits and prepare for release and publish" recorded 2026-12-26T02:58:00Z; PR #41 merged 3e5ae24; release commit e788b58; lightweight tag v3.9.131 (03:08:40Z); CI 51888351370 green (test/typecheck/release); source 03:10:39Z (id 497986627), mirror 03:11:12Z (id 497987004), both 1,415,576 / 5b4698a5…; anonymous stable URL HTTP 200 same bytes/hash @version 3.9.131; release.js --check 0; fresh-profile PASS 12.7 s (266×596 px, guard 0); three waivers deferred to 3.9.132, not passed; publication record pushed without moving the tag. | `docs/releases/3.9.131*`, `docs/tasks/TASK-2026-12-26-3.9.131-release.md`, owner docs, `CHECKLIST.md`, `STATE-ARCHIVE.md` |

---

## 9. Session Spend Ledger
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->
Older rows archived in `docs/STATE-ARCHIVE.md`.

| Session | Turns | Measured in/out | Estimated context payload | Note |
| :--- | :--- | :--- | :--- | :--- |
| 2026-12-27 (3.9.135 release) | not tracked | host telemetry unavailable | not measured | verification=live ego(lite) candidate 3.9.135 PASS 2026-12-27, focused 469/469, full 1262/1262, typecheck 0, docs 7/7, builds 1,474,263 / `b022b7ab…`, validator/manifest published (3 owners, 3 waivers deferred to 3.9.136 not passed), doctor `--release` passed, release commit `a96291b`, tag `v3.9.135`, CI `52060927107` green (test/typecheck/release), source 05:11:35Z (id 499201421), mirror 05:11:54Z (id 499201633), stable URL HTTP 200 same bytes/hash, `release.js --check` 0, fresh-profile PASS 13.5 s, publication record `fc0837b`, final CI `52062087628` green, PR #43 closed as replaced; outcome=published |
| 2026-12-27 (3.9.134 release) | not tracked | host telemetry unavailable | not measured | verification=live ego(lite) last-seat return PASS 2026-12-27, focused 364/364, full 1253 (1252 pass, 1 skipped), typecheck 0, docs 7/7, build 1,463,115 / `8ac39e7b…` twice, release commit 4b5d27e, tag v3.9.134, CI 52053594512 green (test/typecheck/release), source 03:59:12Z (id 499154772), mirror 03:59:37Z (id 499155022), both 1,463,115 / 8ac39e7b…, stable URL HTTP 200 same bytes/hash, release.js --check 0, fresh-profile PASS 11.6 s (266×604 px, guard 0), validator/manifest published (3 owners, 3 waivers deferred to 3.9.135 not passed), doctor --release passed, publication record 0d704dd, final CI 52055386029 green (test/typecheck/release); outcome=published |
| 2026-12-27 (last seat candidate) | not tracked | host telemetry unavailable | not measured | verification=focused 364/364, full 1253 (1252 pass, 1 skipped), typecheck 0, docs 4/4, two builds 1,463,115 / 8ac39e7b…, doctor 0, diff check clean; Tampermonkey 3.9.134 later installed and live check PASS 2026-12-27; outcome=3.9.134 approved for release |
| 2026-12-26 (3.9.132 release) | not tracked | host telemetry unavailable | not measured | verification=PR #42 merged 581b687, full 1230/1230, focused 89/89, typecheck 0, two builds 1,435,145 / e02e0b35…, docs 7/7, validator/manifest published (--mirror verified), doctor 0 (docs-drift 10/10; state-freshness OK), git diff --check, release commit 71e3b7d, lightweight tag v3.9.132 (08:08:34Z), CI 51919735403 green (test/typecheck/release), source 08:10:24Z (id 498184613), mirror 08:11:01Z (id 498185090), both 1,435,145 / e02e0b35…, stable URL HTTP 200 same bytes/hash @version 3.9.132, release.js --check 0, fresh-profile PASS 11.6 s (266×596 px, guard 0), publication record e9ce04f, CI 51921402979 green (doctor --release passed), three waivers deferred to 3.9.133 not passed; outcome=published |
- **Running total**: `not measured` on current session; 128k–240k heuristic payload on 2026-11-22 row. Refreshed by `pk:checkpoint`; one row per session.
- **Note evidence**: use `duration=; repairs=; interventions=; verification=; outcome=`; never infer `0`, `passed`, or `accepted` from missing evidence.
- **Evidence boundary**: operational telemetry, not CPAC benchmark evidence or provider billing; preserve historical rows and five-column shape without silent backfill.
