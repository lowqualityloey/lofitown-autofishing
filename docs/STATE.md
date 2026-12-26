# Project State & Living Execution Tracker

<!-- Bounded projection: respect state-guard thresholds; pk:checkpoint archives history to docs/STATE-ARCHIVE.md. -->
## 1. Executive Summary & Current Position
- **Project**: lofitown-autofishing; autofish 3.9.132 candidate 2026-12-26 (Fish inventory sheet UX fix + List/Grid view; draft PR; manifest `docs/releases/3.9.132.json` candidate; base 3.9.131 published 2026-12-26, archived; three waivers from 3.9.131 remain not passed). Earlier history in `docs/STATE-ARCHIVE.md`.
- **Milestone**: M2 active; M1/M3 closed.
- **Status**: **3.9.132 CANDIDATE 2026-12-26 (unreleased)** — Fish inventory sheet UX fix + List/Grid view (owner report on v3.9.131 in BrowserOS Neo; code commit `86904f1`; build 1,419,816 / `f4b023b6…`; full 1228/1228; live injected 3.9.132 checked (no move/sell; temporary); draft PR #42, CI `51897767273` green for code+tests (test, typecheck; release skipped on PR); no merge/tag/release/publish); base 3.9.131 published (tag `v3.9.131` → `e788b58`; CI `51888351370`).
- **Branch**: `freebuff/fish-inventory-ux-grid` (draft PR; base 3.9.131 on `main`); **Updated**: 2026-12-26.
- **Engine Version**: v2.13.0 @ unknown
- **Release status**: projected below; machine-checked by `bash .promptkit/scripts/check-doctor.sh --release`; the manifest is the source of truth.
<!-- RELEASE-STATUS:START -->
version: 3.9.132
tag: v3.9.132
commit: 86904f10d2a73541c91fa64b628bae64bd1ab7ed
status: candidate
asset_size_bytes: 0
asset_sha256:
<!-- RELEASE-STATUS:END -->
- **Owner live gates**: `readme-synced-species-capture` and old trophy cards passed 2026-12-16; `species-reload-live-check` passed 3.9.120; PiP 3.9.123 and in-place 3.9.126 passed; `firefox-live-session` retired (never called passed); W1 idle PASS; **W1 A2 PASSED** 2026-12-21 (p95 3.0/2.0/1.8 ms); A3 Option B re-capture **PASSED C1–C5** on 3.9.129 (lockDial +10.75%, clean 8.22%); W1 overall awaits owner acceptance; W2 not passed. Three waivers (`speed-calibration-matrix`, `field-watch-runbook`, `secret-trophy-live-capture` E1) deferred to 3.9.132, not passed. 3.9.131 fish live checks: reader/order/move/batched sales; full sale, 500-batch and hand clicks not run. 3.9.132: real Chromium fixture and live injected 3.9.132 checked on owner 26k tab (no move/sell; sell screen closed during swap; temporary; 26k timing not re-measured).
---

## 2. Milestone & Task Progress
- [/] **Milestone 1** — in-game AutoFish panel (session reducer, server records, layout, HUD, guards G1-G7, wake lock + reload resume, install page). Live-verified.
- [/] **Milestone 2** — trustworthy accuracy & seat-aware sessions (fish-attempt oracle, catch ledger, WebGL readback, post-render hook, `__fish.doctor()`, `__fish.exportRun()`, guard/blind diagnostics). Detailed 3.9.6–3.9.31 notes & closed tasks `T1`–`T10`, `Milestone R`, `Milestone 3` archived in `docs/STATE-ARCHIVE.md`.
- [x] **3.9.128 release** (L3; published 2026-12-20; tag `v3.9.128` → `0e16663`; CI `50673363271`; 1,211,864 / `c509343f…`; W1 not passed).
- [x] **PiP UI polish slice** (L2; 2026-12-21; local commit `fe93726`; 3.9.128): `docs/tasks/TASK-2026-12-21-pip-ui-polish.md`; PiP controls/chip/buttons/camera; focused 219/219; live check.
- [x] **W1 A2 outlier fix** (L2; 2026-12-21; commits `8e3cf07`, `dded05a`): `docs/tasks/TASK-2026-12-21-w1-a2-outlier-fix.md`; live A2 3/3 p95 3.0/2.0/1.8 ms accepted 2026-12-21.
- [x] **A3 gate Option B** (L2; 2026-12-21; commit `24336e1`): `docs/tasks/TASK-2026-12-21-a3-gate-option-b.md`; capture C4 FAIL, 3.9.129 re-capture PASSED C1–C5; W1 awaits acceptance.
- [x] **3.9.129 readUI frame cache** (L2; 2026-12-21; commit `cfb6f3d`): `docs/tasks/TASK-2026-12-21-readui-frame-cache.md`; `readUIFrame` cache; build 1,225,494 / `d01531c7…`; live A3 PASSED C1–C5; W1 awaits acceptance.
- [x] **3.9.129 release** (L3; published 2026-12-21; tag `v3.9.129` → `01aeac5`; CI `50807856944`; both 1,225,494 / `d01531c7…`; fresh-profile PASS 13.4 s; `TASK-2026-12-21-3.9.129-release`; two waivers carried to 3.9.130, not passed).
- [x] **Secret trophy card capture** (L2; 2026-12-25; PR #39 merged `95bd361`; 3.9.130; `docs/tasks/TASK-2026-12-25-secret-trophy-card-capture.md`): probe/evidence/ring/capture/hold guard/`captureMeta`; secret 27/27, focused 260/260, full 1177 (1 skipped); typecheck 0; build 1,247,703 / `d579375d…`; E1 waived to 3.9.131, not passed; review `docs/reviews/2026-12-25-secret-trophy-card-capture.md`.
- [x] **3.9.130 release** (L3; published 2026-12-25; tag `v3.9.130` → `a895a75`; CI `51820537306`; both 1,247,703 / `d579375d…`; stable URL same hash; fresh-profile not launched, not passed; three waivers deferred to 3.9.131).
- [x] **Fish inventory + smart sell** (L2; 2026-12-25; PR #41 merged `3e5ae24`; 3.9.131): `docs/tasks/TASK-2026-12-25-fish-inventory-and-smart-sell.md`; M1–M4, waves 1–3 (sheet module, 26k caches, analyze memo, fast readCache); full 1223/1223, typecheck 0, validator VALID, build 1,415,576 / `5b4698a5…`; live sell fixed, 6 Anchovy sold, cancel after batch 1; 500-batch/full sale/hand clicks not run; review `docs/reviews/2026-12-25-fish-inventory-and-smart-sell.md`.
- [x] **3.9.131 release** (L3; published 2026-12-26; tag `v3.9.131` → `e788b58`; CI `51888351370`; both 1,415,576 / `5b4698a5…`; stable URL same hash; release.js --check 0; fresh-profile PASS 12.7 s; three waivers deferred to 3.9.132, not passed).
- [x] **Fish inventory sheet UX fix + List/Grid view** (L2 follow-up; 2026-12-26; draft PR; 3.9.132 candidate): `docs/tasks/TASK-2026-12-26-fish-inventory-ux.md`; scoped `.inv-sheet .hide`, menus/popover/empty state hidden, Escape/focus, search clear, List/Grid; full 1228/1228; Chromium 1170×874 and 600×800; build 1,419,816 / `f4b023b6…`; live injected 3.9.132 on 26k tab checked (no move/sell; sell screen closed during swap; temporary); draft PR #42, CI 51897767273 green for code+tests, follow-up CI green; no merge/tag/release/publish; review `docs/reviews/2026-12-26-fish-inventory-ux.md`.

---

## 3. Active Working Set
- **Target Workspace / Package**: standalone repo, plain CommonJS + browser globals
- **Active RFC / Spec**: 3.9.132 candidate `docs/releases/3.9.132.md` / task `docs/tasks/TASK-2026-12-26-fish-inventory-ux.md` (2026-12-26); 3.9.131 published `docs/releases/3.9.131-publication-plan.md` / `docs/releases/3.9.131.md`; earlier in `docs/STATE-ARCHIVE.md`.
- **Active Task Spec**: `docs/tasks/TASK-2026-12-26-fish-inventory-ux.md` (in progress — draft PR); manifest `docs/releases/3.9.132.json` (candidate).
- **Release authorization checkpoint** (`AUTH-3.9.131-release-20261226`): published 3.9.131 record; tags `v3.9.120`..`v3.9.131` must not move; three waivers deferred to 3.9.132, not passed.
- **Run authorization checkpoint** (`AUTH-fish-inventory-smart-sell-20261225` + `AUTH-fish-inventory-ux-20261226`): owner instructions for M1–M5, draft PR #41, and the 2026-12-26 UX follow-up (`pk:auto until pr` = local commits, branch push, draft PR only); copies in Task Records.
- **Key Source Files**: `src/game-inventory.js`, `src/game-inventory-bridge.js`, `src/inventory-sheet.js`, `autofish.js`, `session.js`, `panel.js`, `types.d.ts`, `dist/autofish.user.js`, `tests/`, `docs/*`.
- **Verification Commands**: `npm run typecheck`; `node --test`; `bash .promptkit/scripts/check-doctor.sh`; release: `scripts/validate-release-manifest.sh --root .`, `check-release-manifest.js --mirror`, doctor `--release`, `release.js --check`.
---
## 3A. Execution-Control Projection (Optional)
> `docs/tasks/<task-id>.md` is authoritative; escape `|` as `\|` in tables.
- **Task ID**: `TASK-2026-12-26-fish-inventory-ux`
- **Task Record**: `docs/tasks/TASK-2026-12-26-fish-inventory-ux.md`
- **Ceremony Level**: 2 (Controlled) — owner-directed bug fix and UX follow-up to published 3.9.131; draft PR only (`pk:auto until pr`).
- **Specification**: `docs/specs/2026-12-25-fish-inventory-and-smart-sell.md` (approved, unchanged, 52,008 bytes / `0de13d6a…`); the owner follow-up of 2026-12-26 adds the optional grid view and fixes the sheet overlays.
- **Execution Scope**: `src/inventory-sheet.js`, `tests/inventory-sheet.test.js`, `tests/panel-render.test.js`, `dist/autofish.user.js` (1,419,816), `package.json`, `package-lock.json`, `docs/tasks/TASK-2026-12-26-fish-inventory-ux.md`, `docs/reviews/2026-12-26-fish-inventory-ux.md`, `docs/releases/3.9.132.json`, `docs/releases/3.9.132.md`, `docs/releases/archive/3.9.131.json` (moved unchanged), `docs/releases/3.9.131.md` (status block removed), owner docs (`README.md`, `AUTOFISH.md`, `docs/STATE.md`, `docs/README.md`); no spec, detector, threshold, calibration, reader, bridge, formula or schema change.
- **Execution State**: candidate 3.9.132, unreleased; code commit 86904f1; build 1,419,816 / f4b023b6…; local checks pass (full 1228/1228); live 3.9.132 checked via temporary injection on the owner's 26k-row tab (no move or sell; sell screen closed during swap); draft PR only
- **Next Action**: Review the draft PR; live check done via temporary injection (reload returns to Tampermonkey 3.9.131; sell screen closed during the swap). No merge, tag, release or publish under this task. Do not move tags v3.9.120..v3.9.131.
- **Mapped `pk:tasks` Status**: in progress — draft PR; candidate 3.9.132 unreleased; three 3.9.131 waivers remain not passed
- **Active Task Pointer**: `TASK-2026-12-26-fish-inventory-ux` (in progress — draft PR)
- **Owner / Current Actor**: `Buffy`
- **Current Actor**: `Buffy`
- **Start Time**: 2026-12-26 03:40 UTC
- **Current Revision**: 3.9.132 candidate 2026-12-26 (code commit 86904f1; build 1,419,816 / f4b023b6…; base 3.9.131 published)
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
1. 3.9.132 candidate 2026-12-26 (unreleased, draft PR): Fish inventory sheet UX fix + List/Grid view (`docs/tasks/TASK-2026-12-26-fish-inventory-ux.md`); code commit `86904f1`; build 1,419,816 / `f4b023b6…`; full 1228/1228; live injected 3.9.132 on 26k tab checked (no move/sell; sell screen closed during swap; temporary); no merge/tag/release/publish; do not move tags `v3.9.120`..`v3.9.131`.
2. 3.9.131 published 2026-12-26 (tag `v3.9.131` → `e788b58`; CI `51888351370`; both 1,415,576 / `5b4698a5…`; fresh-profile PASS 12.7 s); 3.9.130 published 2026-12-25 (tag `v3.9.130` → `a895a75`; both 1,247,703 / `d579375d…`); three waivers (`speed-calibration-matrix`, `field-watch-runbook`, `secret-trophy-live-capture` E1 pending) deferred to 3.9.132, **not passed**; do not move tags `v3.9.120`..`v3.9.131`.
3. W1 `speed-calibration-matrix` **awaits owner acceptance**: idle PASS; A2 **PASSED** (2026-12-21, p95 3.0/2.0/1.8 ms); A3 Option B 3.9.129 re-capture **PASSED C1–C5** (lockDial +10.75%, clean 8.22%); W2 field-watch **not passed** (L-09 + field-only catches pass; L-01/L-03/L-04/L-08 carried; rest re-held D2). `firefox-live-session` retired.
4. Release tags, mirrors and frozen dist artifacts must not move; history in `docs/releases/CHECKLIST.md` and §5.
---

## 8. Session Continuity Log
Archive boundary: `state-retention:` in `PROMPTKIT.md`; run `node scripts/state-archive.js` (`--dry-run` first); keeps two newest §8 rows; future `--today` refused (exit 3).
Compact record of pairing sessions (older rows in `docs/STATE-ARCHIVE.md`).
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->

| Date | Engineer / Agent | Milestone / Focus | Key Changes & Artifacts |
| :--- | :--- | :--- | :--- |
| 2026-12-26 | Buffy | Fish inventory sheet UX fix + List/Grid (draft PR) | Owner report on v3.9.131 at Marlin's sell shack: menus, Edit rules popover, empty banner and empty state stuck over rows; fixed .inv-sheet .hide, menu Escape/focus, aria-expanded, popover upward, search clear and List/Grid switch; jsdom panel tests + CSS assertions (new: tabs/Aquarium Sell hidden, sort/direction, Show more); Chromium/BrowserOS Neo fixture 1170×874 and 600×800; full 1228/1228; typecheck 0; build 1,419,816 / f4b023b6…; candidate 3.9.132 (draft PR #42; CI 51897767273 green for code+tests, follow-up CI green); live 3.9.132 injected on owner 26k tab checked (no move/sell; sell screen closed during swap; temporary); no merge/tag/release/publish. | `src/inventory-sheet.js`; `tests/`; `dist/autofish.user.js`; task/review; `docs/releases/3.9.132*`; owner docs |
| 2026-12-26 | Buffy | 3.9.131 release (published) | Owner instruction "push commits and prepare for release and publish" recorded 2026-12-26T02:58:00Z; PR #41 merged 3e5ae24; release commit e788b58; lightweight tag v3.9.131 (03:08:40Z); CI 51888351370 green (test/typecheck/release); source 03:10:39Z (id 497986627), mirror 03:11:12Z (id 497987004), both 1,415,576 / 5b4698a5…; anonymous stable URL HTTP 200 same bytes/hash @version 3.9.131; release.js --check 0; fresh-profile PASS 12.7 s (266×596 px, guard 0); three waivers deferred to 3.9.132, not passed; publication record pushed without moving the tag. | `docs/releases/3.9.131*`, `docs/tasks/TASK-2026-12-26-3.9.131-release.md`, owner docs, `CHECKLIST.md`, `STATE-ARCHIVE.md` |
| 2026-12-25 | Buffy | Fish inventory + smart sell (`pk:auto --until pr`) | `AUTH-fish-inventory-smart-sell-20261225` + follow-up `AUTH-fish-inventory-checks-install-20261225`: M1–M4; 3.9.131 candidate (draft PR #41; manifest `docs/releases/3.9.131.json`, 3.9.130 archived; dist 1,415,576 / `5b4698a5…`); wave 1 `src/inventory-sheet.js` + 26k caches, analyze memo; wave 3 fast readCache; full 1223/1223; validator VALID; CI green on wave 3; live sheet 26,459 rows; live gate reader 26,398, order, `sell-screen-closed`, Leech move; live sell fixed, cancel live, 6 Anchovy sold; 500-fish batch, full sale, hand/Update clicks not run; no tag/release/publish. | `src/game-inventory.js`; `src/game-inventory-bridge.js`; `autofish.js`; `session.js`; `panel.js`; `types.d.ts`; `dist/autofish.user.js`; `tests/game-inventory*.test.js`; `tests/session.test.js`; task/review; `README.md`; `AUTOFISH.md`; `docs/README.md`; `docs/STATE.md` |

---

## 9. Session Spend Ledger
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->
Older rows archived in `docs/STATE-ARCHIVE.md`.

| Session | Turns | Measured in/out | Estimated context payload | Note |
| :--- | :--- | :--- | :--- | :--- |
| 2026-12-26 (3.9.132 candidate) | not tracked | host telemetry unavailable | not measured | verification=full 1228/1228, typecheck 0, docs 7/7, two builds 1,419,816 / `f4b023b6…`, focused 87/87, validator candidate VALID, manifest check pass, doctor 0 (docs-drift 10/10), git diff --check, Chromium fixture 1170×874 + 600×800 plus tabs/sort/paging probes, live injected 3.9.132 on owner 26k tab checked (no move/sell; temporary), PR #42 CI 51897767273 green for code+tests, follow-up CI green; code commit `86904f1`; outcome=draft PR |
| 2026-12-25 (3.9.130 release) | not tracked | host telemetry unavailable | not measured | verification=full 1177 (1176 pass, 1 skipped), typecheck 0, two builds 1,247,703 / `d579375d…`, docs 4/4, validator/manifest published (--mirror verified), doctor 0 local (docs-drift 10/10), git diff --check, release commit `a895a75`, lightweight tag `v3.9.130`, CI `51820537306` green (test/typecheck/release), source `17:19:24Z`, mirror `17:19:38Z`, both 1,247,703 / `d579375d…`, anonymous stable URL HTTP 200 same bytes/hash `@version 3.9.130`; release.js --check and local online doctor --release not run (no gh/token); fresh-profile check failed to launch (libglib-2.0.so.0 missing), not passed; three waivers deferred to 3.9.131, not passed; publication record `9566285`; final CI `51821787362` green (release job doctor --release passed); closeout commit `c3802c9`; closeout CI `51822036514` green (release job doctor --release passed); outcome=published |
| 2026-12-26 (3.9.131 release) | not tracked | host telemetry unavailable | not measured | verification=full 1223/1223, typecheck 0, two builds 1,415,576 / `5b4698a5…`, docs 7/7, validator/manifest published (`--mirror` verified), doctor 0 (`docs-drift` 10/10), git diff --check, release commit `e788b58`, lightweight tag `v3.9.131` (`03:08:40Z`), CI `51888351370` green (test/typecheck/release), source `03:10:39Z` (id 497986627), mirror `03:11:12Z` (id 497987004), both 1,415,576 / `5b4698a5…`, anonymous stable URL HTTP 200 same bytes/hash `@version 3.9.131`, release.js --check 0, fresh-profile PASS 12.7 s (266×596 px, guard 0), three waivers deferred to 3.9.132 not passed; outcome=published |
| 2026-12-25 (3.9.130 release) | not tracked | host telemetry unavailable | not measured | verification=full 1177 (1176 pass, 1 skipped), typecheck 0, two builds 1,247,703 / `d579375d…`, docs 4/4, validator/manifest published (--mirror verified), doctor 0 local (docs-drift 10/10), git diff --check, release commit `a895a75`, lightweight tag `v3.9.130`, CI `51820537306` green (test/typecheck/release), source `17:19:24Z`, mirror `17:19:38Z`, both 1,247,703 / `d579375d…`, anonymous stable URL HTTP 200 same bytes/hash `@version 3.9.130`; release.js --check and local online doctor --release not run (no gh/token); fresh-profile check failed to launch (libglib-2.0.so.0 missing), not passed; three waivers deferred to 3.9.131, not passed; publication record `9566285`; final CI `51821787362` green (release job doctor --release passed); closeout commit `c3802c9`; closeout CI `51822036514` green (release job doctor --release passed); outcome=published |
| 2026-12-21 (A3 Option B approved, capture + review) | not tracked | host telemetry unavailable | not measured | verification=focused live-evidence 9/9, full suite 1147/1147 (c=2; default flaked watch stub), typecheck 0, docs 4/4, doctor 0, git diff --check, sha256sum 3/3; A2 accepted; A3 Option B capture 3 windows/side, C1/C2/C3/C5 pass, C4 FAIL (lockDial +26.0%), clean 60 s profile 9.34%; review written; W1 NOT PASSED; outcome=in-progress (uncommitted) |
- **Running total**: `not measured` on current session; 128k–240k heuristic payload on 2026-11-22 row. Refreshed by `pk:checkpoint`; one row per session.
- **Note evidence**: use `duration=; repairs=; interventions=; verification=; outcome=`; never infer `0`, `passed`, or `accepted` from missing evidence.
- **Evidence boundary**: operational telemetry, not CPAC benchmark evidence or provider billing; preserve historical rows and five-column shape without silent backfill.
