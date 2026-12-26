# Project State & Living Execution Tracker

<!-- Bounded projection: respect state-guard thresholds; pk:checkpoint archives history to docs/STATE-ARCHIVE.md. -->
## 1. Executive Summary & Current Position
- **Project**: lofitown-autofishing; autofish 3.9.133 published 2026-12-26 (tag v3.9.133 → fddc14c; CI 51934026469 green; source/mirror 1,446,097 / c07fb9e9…; release.js --check 0; fresh-profile PASS 12.7 s; live ego(lite) PASS; base 3.9.132 published, archived; three waivers deferred to 3.9.134, not passed). Earlier history in `docs/STATE-ARCHIVE.md`. **Draft PR candidate 2026-12-26** (branch `freebuff/fishing-ui-fixes-and-repair-return-spot`; version stays 3.9.133; not tagged or released): five owner concerns — trophy white particles, recovery switches, last-seat repair return spot, Local capture, PiP not fishing; build 1,474,412 / `cf8319d0…`; full 1269 (1268 pass, 1 skipped); typecheck 0; live ego(lite) PASS last-seat return + Local capture status.
- **Milestone**: M2 active; M1/M3 closed.
- **Status**: **3.9.133 PUBLISHED 2026-12-26** — Fish inventory rules/picks/Select visible/filled icons; live ego(lite) PASS; focused 104/104; full 1232/1232; typecheck 0; build 1,446,097 / `c07fb9e9…`; validator VALID; manifest published; release commit fddc14c; tag v3.9.133; CI 51934026469 green; source 10:23:13Z, mirror 10:23:54Z; stable URL HTTP 200; release.js --check 0; fresh-profile PASS 12.7 s; publication c848d55; final CI 51936691702 green. **Draft PR candidate 2026-12-26** (branch `freebuff/fishing-ui-fixes-and-repair-return-spot`; version stays 3.9.133; not tagged or released): trophy white particles, recovery switches, last-seat return spot, Local capture, PiP not fishing; build 1,474,412 / `cf8319d0…`; full 1269 (1268 pass, 1 skipped); typecheck 0; live ego(lite) PASS last-seat return + Local capture status.
- **Branch**: `freebuff/fishing-ui-fixes-and-repair-return-spot` (draft PR candidate on base `fddc14c`; prior release branch `release/3.9.132` at `fddc14c`; tag `v3.9.133` → `fddc14c`; prior tag `v3.9.132` → `71e3b7d`); **Updated**: 2026-12-26.
- **Engine Version**: v2.13.0 @ unknown
- **Release status**: projected below; machine-checked by `bash .promptkit/scripts/check-doctor.sh --release`; the manifest is the source of truth.
<!-- RELEASE-STATUS:START -->
version: 3.9.133
tag: v3.9.133
commit: fddc14cfebf11d8b7c7ece6cfb581e1b0ee517cb
status: published
asset_size_bytes: 1446097
asset_sha256: c07fb9e95ff1a5190bbcfcc742b4f466ea261c83281de6ea797b37cf8c584975
<!-- RELEASE-STATUS:END -->
- **Owner live gates**: readme-synced, species-reload, PiP 3.9.123, in-place 3.9.126 and old trophy cards passed; `firefox-live-session` retired; W1 idle PASS; **W1 A2 PASSED** 2026-12-21; A3 Option B 3.9.129 **PASSED C1–C5** (lockDial +10.75%, clean 8.22%); W1 overall awaits owner acceptance; W2 not passed; E1 pending. Three waivers (`speed-calibration-matrix`, `field-watch-runbook`, `secret-trophy-live-capture`) waived, not passed, deferred to 3.9.134. 3.9.133 live ego(lite) PASS 2026-12-26 (cached 26,465 rows; Shiny-only/Rare Pristine 0 picks; Rare all qualities 615 picks/42,166 coins; Allow Shiny 23 Shiny/33,550 coins, 2 kept; 24 filled sheet icons; no sell/move); published 2026-12-26. Candidate live ego(lite) 2026-12-26: last-seat return PASS (run 1 failed at the water edge; run 2 done 17.0 s / 8 actions at `(362.5, 597.6)`; run 3 done 15.1 s / 5 actions at `(358.2, 598.2)`, `portable-down`, facing down, water true, fishing resumed with a catch within 25 s); Local capture status PASS (`posts: 1`, `nextAt`, interval post 5 min later, no `.tmp` files); trophy Clean not clicked live (44 cards / 53 kept, no `cleanRev` yet); PiP not opened live. Final audit-fix build hot-swapped into the ego(lite) tab at `2026-12-26T21:55Z` (idle; mounted, `travelSpots` lists `last-seat`, `F.lastSeat()` `(358.2, 598.2)`; Local capture re-armed with start post and `nextAt`); no live walk on the final build.
---

## 2. Milestone & Task Progress
- [/] **Milestone 1** — in-game AutoFish panel (session reducer, server records, layout, HUD, guards G1-G7, wake lock + reload resume, install page). Live-verified.
- [/] **Milestone 2** — trustworthy accuracy & seat-aware sessions (fish-attempt oracle, catch ledger, WebGL readback, post-render hook, `__fish.doctor()`, `__fish.exportRun()`, guard/blind diagnostics). Detailed 3.9.6–3.9.31 notes & closed tasks `T1`–`T10`, `Milestone R`, `Milestone 3` archived in `docs/STATE-ARCHIVE.md`.
- [x] **Fish inventory UX fix + grid overlap + readable grid meta + UI polish + List/Grid** (L2; 2026-12-26; PR #42 merged `581b687`; released in 3.9.132): `docs/tasks/TASK-2026-12-26-fish-inventory-ux.md`; scoped `.hide`, Escape/focus, search clear, List/Grid, max-content grid rows, wrapping meta rows, controls/focus/Lucide icons; full 1230/1230; build 1,435,145 / `e02e0b35…`; live 26k tab 160 rows, 160/160 sprites, 0 overlaps/clipped meta; CI 51914382680 green; review `docs/reviews/2026-12-26-fish-inventory-ux.md`.
- [x] **3.9.132 release** (L3; published 2026-12-26; tag `v3.9.132` → `71e3b7d`; CI `51919735403`; both 1,435,145 / `e02e0b35…`; release.js --check 0; fresh-profile PASS 11.6 s; three waivers deferred to 3.9.133, not passed).
- [x] **Fish inventory smart-sell rules + filter-aware picks + Select visible clarity + filled icons** (L2; 2026-12-26; 3.9.133 published 2026-12-26; tag `v3.9.133` → `fddc14c`; CI `51934026469` green; source 10:23:13Z, mirror 10:23:54Z, both 1,446,097 / `c07fb9e9…`; release.js --check 0; fresh-profile PASS 12.7 s; three waivers deferred to 3.9.134, not passed): task `docs/tasks/TASK-2026-12-26-fish-inventory-sell-rules.md`; shared rarity-aware gate, filtered picks, `Select visible (N)`, filled icons; live ego(lite) PASS; focused 104/104; full 1232/1232; typecheck 0; build 1,446,097 / `c07fb9e9…`; validator VALID; review `docs/reviews/2026-12-26-fish-inventory-sell-rules.md`.
- [x] **Trophy white particles + recovery switches + last-seat return spot + Local capture + PiP not fishing** (L2; 2026-12-26; **draft PR candidate, version stays 3.9.133, not tagged or released**; branch `freebuff/fishing-ui-fixes-and-repair-return-spot`): task `docs/tasks/TASK-2026-12-26-ui-recovery-and-return-seat.md`; spec `docs/specs/2026-12-26-ui-recovery-and-return-seat.md`; review `docs/reviews/2026-12-26-ui-recovery-and-return-seat.md`; white-particle pass in `stripCardSpecks` + `TROPHY_CLEAN_REV` 2 saved-card clean; grouped `Stuck-game recovery` switches and in-place banner states; dynamic `last-seat` spot (saved seat record, closed-loop walk with across-facing alignment and per-axis blocked counts (only the saved-facing axis may stop short; a blocked across-facing axis fails), sit, resume); Local capture 20 s retry, single in-flight slot, `nextAt`, atomic unique snapshots, countdown, stale-load stop, tab-return retry; PiP one-row collapse with `Focus session` hold; focused travel 51/51; full 1269 (1268 pass, 1 skipped); typecheck 0; build 1,474,412 / `cf8319d0…` twice; live ego(lite) PASS last-seat return + Local capture status; trophy Clean not clicked live; PiP not opened live.

---

## 3. Active Working Set
- **Target Workspace / Package**: standalone repo, plain CommonJS + browser globals
- **Active RFC / Spec**: draft PR candidate `docs/specs/2026-12-26-ui-recovery-and-return-seat.md` (2026-12-26; version stays 3.9.133, not tagged or released); last published 3.9.133 `docs/releases/3.9.133.md` / manifest `docs/releases/3.9.133.json` / task `docs/tasks/TASK-2026-12-26-fish-inventory-sell-rules.md` / plan `docs/releases/3.9.133-publication-plan.md` (executed 2026-12-26); 3.9.132 prior `docs/releases/3.9.132.md`; earlier in `docs/STATE-ARCHIVE.md`.
- **Active Task Spec**: `docs/tasks/TASK-2026-12-26-ui-recovery-and-return-seat.md` (implemented — draft PR, 2026-12-26; version stays 3.9.133); manifest `docs/releases/3.9.133.json` (published; 3.9.132 archived).
- **Release authorization checkpoint** (`AUTH-3.9.133-release-20261226` + `AUTH-3.9.132-release-20261226`): owner instruction 2026-12-26T10:15:11Z authorized 3.9.133 release commit, tag v3.9.133, push, source/mirror releases, verification and closeout; executed 2026-12-26; published tag v3.9.133 → fddc14c; CI 51934026469 green; source/mirror 1,446,097 / c07fb9e9…; prior tags fixed; waivers deferred to 3.9.134, not passed.
- **Run authorization checkpoint** (`AUTH-ui-recovery-return-seat-20261226` + `AUTH-fish-inventory-smart-sell-20261225` + `AUTH-fish-inventory-ux-20261226` + owner 2026-12-26 sell-rules follow-up and publication approval): owner 2026-12-26 five-concern request authorized the local candidate, live ego(lite) check, docs, draft PR and installation in ego(lite); recorded; no version bump, tag, release or npm publish.
- **Key Source Files**: `src/game-inventory.js`, `src/game-inventory-bridge.js`, `src/inventory-sheet.js`, `src/travel.js`, `src/timing.js`, `autofish.js`, `session.js`, `panel.js`, `fishserve.js`, `scripts/overnight-export.js`, `types.d.ts`, `dist/autofish.user.js`, `tests/`, `docs/*`.
- **Verification Commands**: `npm run typecheck`; `node --test`; `bash .promptkit/scripts/check-doctor.sh`; release: `scripts/validate-release-manifest.sh --root .`, `check-release-manifest.js --mirror`, doctor `--release`, `release.js --check`.
---
## 3A. Execution-Control Projection (Optional)
> `docs/tasks/<task-id>.md` is authoritative; escape `|` as `\|` in tables.
- **Task ID**: `TASK-2026-12-26-ui-recovery-and-return-seat`
- **Task Record**: `docs/tasks/TASK-2026-12-26-ui-recovery-and-return-seat.md`
- **Ceremony Level**: 2 (Controlled) five owner concerns on base 3.9.133; draft PR candidate, version stays 3.9.133
- **Specification**: `docs/specs/2026-12-26-ui-recovery-and-return-seat.md` (2026-12-26; trophy white particles, recovery switches, last-seat return spot, Local capture, PiP not fishing); published 3.9.133 spec `docs/specs/2026-12-25-fish-inventory-and-smart-sell.md` unchanged.
- **Execution Scope**: `src/timing.js`, `src/travel.js`, `autofish.js`, `panel.js`, `fishserve.js`, `scripts/overnight-export.js`, `types.d.ts`, `tests/` (timing, trophy-render, trophy-ui, panel-render, panel, result-missing, overnight-export, fishserve, travel, new travel-seat, secret-trophy-behavior), `dist/autofish.user.js` (1,474,412 / cf8319d0…), spec/task/review, owner docs (`README.md`, `AUTOFISH.md`, `docs/STATE.md`, `docs/README.md`); no detector, threshold, calibration, scan cadence, session reducer or storage schema change.
- **Execution State**: implemented and tested on branch `freebuff/fishing-ui-fixes-and-repair-return-spot`; draft PR opened from that branch; version stays 3.9.133 (not tagged, published or released); focused travel 51/51; full 1269 (1268 pass, 0 fail, 1 skipped); typecheck 0; build 1,474,412 / `cf8319d0…` twice; docs tests pass; live ego(lite) PASS for last-seat return and Local capture status (trophy Clean not clicked live; PiP not opened live)
- **Next Action**: owner reviews the draft PR and tests the candidate in ego(lite); decide the next release separately (version bump, manifest, notes, tag); keep tags v3.9.120..v3.9.133 fixed; keep the three waivers waived, not passed, deferred to the next release.
- **Mapped `pk:tasks` Status**: in-progress — draft PR (2026-12-26)
- **Active Task Pointer**: `TASK-2026-12-26-ui-recovery-and-return-seat` (implemented, draft PR, 2026-12-26)
- **Owner / Current Actor**: `Buffy`
- **Current Actor**: `Buffy`
- **Start Time**: 2026-12-26 03:20 UTC
- **Current Revision**: base 3.9.133 published 2026-12-26 (fddc14c); local candidate 1,474,412 / `cf8319d0…`, version stamp 3.9.133; full 1269 (1268 pass, 1 skipped); typecheck 0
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
1. Draft PR candidate 2026-12-26 (`freebuff/fishing-ui-fixes-and-repair-return-spot`, base `fddc14c`; version stays 3.9.133): owner reviews and tests in ego(lite); next release (version bump, manifest, notes, tag) needs separate owner approval; build 1,474,412 / `cf8319d0…`; full 1269 (1268 pass, 1 skipped); live ego(lite) PASS last-seat return + Local capture status; trophy Clean and PiP not exercised live.
2. 3.9.133 published 2026-12-26 (tag `v3.9.133` → `fddc14c`; CI `51934026469` green; source/mirror 1,446,097 / `c07fb9e9…`; release.js --check 0; fresh-profile PASS 12.7 s; three waivers deferred, not passed); publication recorded; keep tags fixed.
3. 3.9.132 prior published 2026-12-26 (tag `v3.9.132` → `71e3b7d`); waivers carried and deferred to the next release, **not passed**; never move tags `v3.9.120`..`v3.9.133`.
4. W1 `speed-calibration-matrix` awaits owner acceptance: idle PASS; A2 PASSED 2026-12-21; A3 Option B 3.9.129 PASSED C1–C5 (lockDial +10.75%, clean 8.22%); W2 not passed (L-09 + field-only catches pass; rest carried/re-held D2); `firefox-live-session` retired.
5. Release tags, mirrors and frozen dist artifacts must not move; history in `docs/releases/CHECKLIST.md` and §5.
---

## 8. Session Continuity Log
Archive boundary: `state-retention:` in `PROMPTKIT.md`; run `node scripts/state-archive.js` (`--dry-run` first); keeps two newest §8 rows; future `--today` refused (exit 3).
Compact record of pairing sessions (older rows in `docs/STATE-ARCHIVE.md`).
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->

| Date | Engineer / Agent | Milestone / Focus | Key Changes & Artifacts |
| :--- | :--- | :--- | :--- |
| 2026-12-26 | Buffy | Five UI/recovery fixes candidate (draft PR; version stays 3.9.133) | Trophy white-particle pass + cleanRev 2 saved-card clean; Stuck-game recovery subhead/hint + in-place banner states; last-seat return spot (saved seat, closed-loop walk, water-edge blocked axis, across-facing alignment); Local capture 20 s retry / single in-flight / `nextAt` / atomic unique snapshots / countdown / stale-load stop / tab-return retry; PiP one-row collapse with `Focus session` hold; focused travel 51/51; full 1269 (1268 pass, 1 skipped); typecheck 0; build 1,474,412 / `cf8319d0…` twice; live ego(lite) PASS last-seat return (runs 1–3) + Local capture status; trophy Clean and PiP not exercised live; draft PR only; not tagged or released. | `src/timing.js`; `src/travel.js`; `autofish.js`; `panel.js`; `fishserve.js`; `scripts/overnight-export.js`; `types.d.ts`; `tests/`; spec/task/review; `dist/autofish.user.js`; owner docs |
| 2026-12-26 | Buffy | Fish inventory smart-sell rules + filter-aware picks + Select visible + filled icons (3.9.133 published) | qualityKeptFor shared (Common/Uncommon any quality; Rare keeps Pristine/Exquisite); filtered smart picks; Select visible (N); filled icons; live ego(lite) PASS; focused 104/104; full 1232/1232; typecheck 0; build 1,446,097 / c07fb9e9…; validator VALID; owner approval 10:15:11Z; release commit fddc14c, tag v3.9.133 (10:21:59Z); CI 51934026469 green; source 10:23:13Z (id 498286989), mirror 10:23:54Z (id 498287559); stable URL HTTP 200 same bytes/hash; release.js --check 0; fresh-profile PASS 12.7 s; publication recorded. | `src/game-inventory.js`; `src/inventory-sheet.js`; `panel.js`; `tests/`; `THIRD_PARTY_NOTICES.md`; task/review; `docs/releases/3.9.133*`; owner docs |
| 2026-12-26 | Buffy | 3.9.132 release (published) | Owner instruction "prepare release and publish" recorded 2026-12-26T07:53:00Z; PR #42 merged 581b687; release commit 71e3b7d; lightweight tag v3.9.132 (08:08:34Z); CI 51919735403 green (test/typecheck/release); source 08:10:24Z (id 498184613), mirror 08:11:01Z (id 498185090), both 1,435,145 / e02e0b35…; anonymous stable URL HTTP 200 same bytes/hash @version 3.9.132; release.js --check 0; fresh-profile PASS 11.6 s (266×596 px, guard 0); three waivers deferred to 3.9.133, not passed; publication record e9ce04f pushed; CI 51921402979 green (doctor --release passed). | `docs/releases/3.9.132*`, `docs/tasks/TASK-2026-12-26-3.9.132-release.md`, owner docs, `CHECKLIST.md`, `STATE-ARCHIVE.md` |
| 2026-12-26 | Buffy | Fish inventory UX fix + grid overlap + readable grid meta (released in 3.9.132) | Owner reports on v3.9.131: fixed stuck overlays, Escape/focus, search clear, List/Grid; row overlap fix; readable flex-row grid meta (rarity+quality+date / weight+coins; wraps, no ellipsis), narrow padding/row gap; controls, dark controls, focus rings, Lucide icons, ten-heuristic review; full 1230/1230; focused 89/89; typecheck 0; build 1,435,145 / e02e0b35…; PR #42 (merged 581b687), CI 51914382680 green; live final build 65dbe44 on 26k tab (160 real grid rows, 160/160 sprites, 0 overlaps, 0 clipped quality/meta; temporary); candidate history; released as 3.9.132 (see 3.9.132 release row). | `src/inventory-sheet.js`; `panel.js`; `tests/`; `dist/autofish.user.js`; task/review; `docs/releases/3.9.132*`; owner docs |
| 2026-12-26 | Buffy | 3.9.131 release (published) | Owner instruction "push commits and prepare for release and publish" recorded 2026-12-26T02:58:00Z; PR #41 merged 3e5ae24; release commit e788b58; lightweight tag v3.9.131 (03:08:40Z); CI 51888351370 green (test/typecheck/release); source 03:10:39Z (id 497986627), mirror 03:11:12Z (id 497987004), both 1,415,576 / 5b4698a5…; anonymous stable URL HTTP 200 same bytes/hash @version 3.9.131; release.js --check 0; fresh-profile PASS 12.7 s (266×596 px, guard 0); three waivers deferred to 3.9.132, not passed; publication record pushed without moving the tag. | `docs/releases/3.9.131*`, `docs/tasks/TASK-2026-12-26-3.9.131-release.md`, owner docs, `CHECKLIST.md`, `STATE-ARCHIVE.md` |
| 2026-12-25 | Buffy | Fish inventory + smart sell (`pk:auto --until pr`) | `AUTH-fish-inventory-smart-sell-20261225` + follow-up `AUTH-fish-inventory-checks-install-20261225`: M1–M4; 3.9.131 candidate (draft PR #41; manifest `docs/releases/3.9.131.json`, 3.9.130 archived; dist 1,415,576 / `5b4698a5…`); wave 1 `src/inventory-sheet.js` + 26k caches, analyze memo; wave 3 fast readCache; full 1223/1223; validator VALID; CI green on wave 3; live sheet 26,459 rows; live gate reader 26,398, order, `sell-screen-closed`, Leech move; live sell fixed, cancel live, 6 Anchovy sold; 500-fish batch, full sale, hand/Update clicks not run; no tag/release/publish. | `src/game-inventory.js`; `src/game-inventory-bridge.js`; `autofish.js`; `session.js`; `panel.js`; `types.d.ts`; `dist/autofish.user.js`; `tests/game-inventory*.test.js`; `tests/session.test.js`; task/review; `README.md`; `AUTOFISH.md`; `docs/README.md`; `docs/STATE.md` |

---

## 9. Session Spend Ledger
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->
Older rows archived in `docs/STATE-ARCHIVE.md`.

| Session | Turns | Measured in/out | Estimated context payload | Note |
| :--- | :--- | :--- | :--- | :--- |
| 2026-12-26 (five-concern candidate) | not tracked | host telemetry unavailable | not measured | verification=focused travel 51/51, full 1269 (1268 pass, 0 fail, 1 skipped), typecheck 0, build 1,474,412 / `cf8319d0…` twice, docs tests pass, git diff --check, live ego(lite) last-seat return PASS (run 1 failed at the water edge; run 2 17.0 s at 362.5,597.6; run 3 15.1 s at 358.2,598.2; fishing resumed with a catch within 25 s), Local capture `nextAt` + 5-minute post + no `.tmp` files; trophy Clean not clicked live, PiP not opened live; version stays 3.9.133; outcome=draft PR |
| 2026-12-26 (3.9.133 release) | not tracked | host telemetry unavailable | not measured | verification=focused 104/104, full 1232/1232, typecheck 0, docs 7/7, build 1,446,097 / `c07fb9e9…` twice, live ego(lite) PASS, owner approval 10:15:11Z, release commit fddc14c, tag v3.9.133 (10:21:59Z), CI 51934026469 green (test/typecheck/release), source 10:23:13Z (id 498286989), mirror 10:23:54Z (id 498287559), stable URL HTTP 200 same bytes/hash `@version 3.9.133`, release.js --check 0, fresh-profile PASS 12.7 s, validator/manifest published (`--mirror` verified), doctor 0 (docs-drift 10/10), three waivers deferred to 3.9.134 not passed; outcome=published |
| 2026-12-26 (3.9.132 release) | not tracked | host telemetry unavailable | not measured | verification=PR #42 merged 581b687, full 1230/1230, focused 89/89, typecheck 0, two builds 1,435,145 / e02e0b35…, docs 7/7, validator/manifest published (--mirror verified), doctor 0 (docs-drift 10/10; state-freshness OK), git diff --check, release commit 71e3b7d, lightweight tag v3.9.132 (08:08:34Z), CI 51919735403 green (test/typecheck/release), source 08:10:24Z (id 498184613), mirror 08:11:01Z (id 498185090), both 1,435,145 / e02e0b35…, stable URL HTTP 200 same bytes/hash @version 3.9.132, release.js --check 0, fresh-profile PASS 11.6 s (266×596 px, guard 0), publication record e9ce04f, CI 51921402979 green (doctor --release passed), three waivers deferred to 3.9.133 not passed; outcome=published |
| 2026-12-26 (3.9.132 candidate) | not tracked | host telemetry unavailable | not measured | verification=full 1230/1230, focused 89/89, typecheck 0, two builds 1,435,145 / `e02e0b35…`, validator VALID, doctor 0, Chromium 1170/600/420, real-card sweep 380–1170px, live final build 65dbe44 on 26k tab (160 grid rows, 160/160 sprites, 0 clipped quality/meta; temporary), CI 51914382680 green; outcome=draft PR |
| 2026-12-26 (3.9.131 release) | not tracked | host telemetry unavailable | not measured | verification=full 1223/1223, typecheck 0, two builds 1,415,576 / `5b4698a5…`, docs 7/7, validator/manifest published (`--mirror` verified), doctor 0 (`docs-drift` 10/10), git diff --check, release commit `e788b58`, lightweight tag `v3.9.131` (`03:08:40Z`), CI `51888351370` green (test/typecheck/release), source `03:10:39Z` (id 497986627), mirror `03:11:12Z` (id 497987004), both 1,415,576 / `5b4698a5…`, anonymous stable URL HTTP 200 same bytes/hash `@version 3.9.131`, release.js --check 0, fresh-profile PASS 12.7 s (266×596 px, guard 0), three waivers deferred to 3.9.132 not passed; outcome=published |
| 2026-12-25 (3.9.130 release) | not tracked | host telemetry unavailable | not measured | verification=full 1177 (1176 pass, 1 skipped), typecheck 0, two builds 1,247,703 / `d579375d…`, docs 4/4, validator/manifest published (--mirror verified), doctor 0 local (docs-drift 10/10), git diff --check, release commit `a895a75`, lightweight tag `v3.9.130`, CI `51820537306` green (test/typecheck/release), source `17:19:24Z`, mirror `17:19:38Z`, both 1,247,703 / `d579375d…`, anonymous stable URL HTTP 200 same bytes/hash `@version 3.9.130`; release.js --check and local online doctor --release not run (no gh/token); fresh-profile check failed to launch (libglib-2.0.so.0 missing), not passed; three waivers deferred to 3.9.131, not passed; publication record `9566285`; final CI `51821787362` green (release job doctor --release passed); closeout commit `c3802c9`; closeout CI `51822036514` green (release job doctor --release passed); outcome=published |
| 2026-12-21 (A3 Option B approved, capture + review) | not tracked | host telemetry unavailable | not measured | verification=focused live-evidence 9/9, full suite 1147/1147 (c=2; default flaked watch stub), typecheck 0, docs 4/4, doctor 0, git diff --check, sha256sum 3/3; A2 accepted; A3 Option B capture 3 windows/side, C1/C2/C3/C5 pass, C4 FAIL (lockDial +26.0%), clean 60 s profile 9.34%; review written; W1 NOT PASSED; outcome=in-progress (uncommitted) |
- **Running total**: `not measured` on current session; 128k–240k heuristic payload on 2026-11-22 row. Refreshed by `pk:checkpoint`; one row per session.
- **Note evidence**: use `duration=; repairs=; interventions=; verification=; outcome=`; never infer `0`, `passed`, or `accepted` from missing evidence.
- **Evidence boundary**: operational telemetry, not CPAC benchmark evidence or provider billing; preserve historical rows and five-column shape without silent backfill.
