# Project State & Living Execution Tracker

<!-- Bounded projection: respect state-guard thresholds; pk:checkpoint archives history to docs/STATE-ARCHIVE.md. -->
## 1. Executive Summary & Current Position
- **Project**: lofitown-autofishing; autofish 3.9.134 approved 2026-12-27 (release preparation; live ego(lite) PASS; publication plan approved; base 3.9.133 published 2026-12-26, manifest archived; three waivers deferred to 3.9.135, not passed). Earlier history in `docs/STATE-ARCHIVE.md`.
- **Milestone**: M2 active; M1/M3 closed.
- **Status**: **3.9.134 APPROVED 2026-12-27 (release preparation; publication pending)** — Remember and return to the last fishing seat in any zone; strict arrival rule (8 px stop-short tolerance only on the saved-facing axis; across-facing axis must be reached; blocked across-facing axis fails instead of sitting); blocked-axis simulations; live ego(lite) last-seat return check PASS 2026-12-27 on installed 3.9.134 (winter-cottage (362.6, 609.6) ArrowDown → reload → external resume → route clicked Play, walked to (363.1, 609.4), sat portable-down, CAST prompt, done 14,057 ms; run continued); focused 364/364; full 1253 (1252 pass, 1 skipped); typecheck 0; build 1,463,115 / `8ac39e7b…`; validator VALID; manifest approved; owner approval 2026-12-27T02:53:27Z; release commit/tag/push/release/publish pending.
- **Branch**: `main` at `33c5bf5` (approved 3.9.134 release set uncommitted; prior tags `v3.9.133` → `fddc14c`, `v3.9.132` → `71e3b7d`); **Updated**: 2026-12-27.
- **Engine Version**: v2.13.0 @ unknown
- **Release status**: projected below; machine-checked by `bash .promptkit/scripts/check-doctor.sh --release`; the manifest is the source of truth.
<!-- RELEASE-STATUS:START -->
version: 3.9.134
tag: v3.9.134
commit: 33c5bf524cab5b824f6823981c42a45567a88339
status: approved
asset_size_bytes: 0
asset_sha256:
<!-- RELEASE-STATUS:END -->
- **Owner live gates**: readme-synced, species-reload, PiP 3.9.123, in-place 3.9.126, old trophy cards and 3.9.133 inventory sheet passed; `firefox-live-session` retired; W1 idle PASS; **W1 A2 PASSED** 2026-12-21; A3 Option B 3.9.129 **PASSED C1–C5** (lockDial +10.75%, clean 8.22%); W1 overall awaits owner acceptance; W2 not passed; E1 pending. Three waivers (`speed-calibration-matrix`, `field-watch-runbook`, `secret-trophy-live-capture`) waived, not passed, deferred to 3.9.135. 3.9.134 live ego(lite) last-seat return check PASS 2026-12-27 (installed 3.9.134; winter-cottage (362.6, 609.6) ArrowDown; reload → external resume → walk (363.1, 609.4) → portable-down → CAST prompt → done 14,057 ms; run continued; cross-zone map path not exercised live).
---

## 2. Milestone & Task Progress
- [/] **Milestone 1** — in-game AutoFish panel (session reducer, server records, layout, HUD, guards G1-G7, wake lock + reload resume, install page). Live-verified.
- [/] **Milestone 2** — trustworthy accuracy & seat-aware sessions (fish-attempt oracle, catch ledger, WebGL readback, post-render hook, `__fish.doctor()`, `__fish.exportRun()`, guard/blind diagnostics). Detailed 3.9.6–3.9.31 notes & closed tasks `T1`–`T10`, `Milestone R`, `Milestone 3` archived in `docs/STATE-ARCHIVE.md`.
- [x] **Fish inventory UX fix + grid overlap + readable grid meta + UI polish + List/Grid** (L2; 2026-12-26; PR #42 merged `581b687`; released in 3.9.132): `docs/tasks/TASK-2026-12-26-fish-inventory-ux.md`; scoped `.hide`, Escape/focus, search clear, List/Grid, max-content grid rows, wrapping meta rows, controls/focus/Lucide icons; full 1230/1230; build 1,435,145 / `e02e0b35…`; live 26k tab 160 rows, 160/160 sprites, 0 overlaps/clipped meta; CI 51914382680 green; review `docs/reviews/2026-12-26-fish-inventory-ux.md`.
- [x] **3.9.132 release** (L3; published 2026-12-26; tag `v3.9.132` → `71e3b7d`; CI `51919735403`; both 1,435,145 / `e02e0b35…`; release.js --check 0; fresh-profile PASS 11.6 s; three waivers deferred to 3.9.133, not passed).
- [x] **Fish inventory smart-sell rules + filter-aware picks + Select visible clarity + filled icons** (L2; 2026-12-26; 3.9.133 published 2026-12-26; tag `v3.9.133` → `fddc14c`; CI `51934026469` green; source 10:23:13Z, mirror 10:23:54Z, both 1,446,097 / `c07fb9e9…`; release.js --check 0; fresh-profile PASS 12.7 s; three waivers deferred to 3.9.134, not passed): task `docs/tasks/TASK-2026-12-26-fish-inventory-sell-rules.md`; shared rarity-aware gate, filtered picks, `Select visible (N)`, filled icons; live ego(lite) PASS; focused 104/104; full 1232/1232; typecheck 0; build 1,446,097 / `c07fb9e9…`; validator VALID; review `docs/reviews/2026-12-26-fish-inventory-sell-rules.md`.
- [x] **Remember and return to the last fishing seat in any zone** (L2; 2026-12-27; 3.9.134 approved for release 2026-12-27, publication pending; base 3.9.133 published 2026-12-26): task `docs/tasks/TASK-2026-12-27-last-seat-return.md`; spec `docs/specs/2026-12-27-last-seat-return.md`; per-profile `autofish.lastseat.v1:<profile>` record, Last seat default, heartbeat `lastSeat`, dynamic any-zone route, strict arrival rule and blocked-axis simulations; focused 364/364; full 1253 (1252 pass, 1 skipped); typecheck 0; build 1,463,115 / `8ac39e7b…`; live ego(lite) last-seat return check PASS 2026-12-27.
- [x] **3.9.134 release** (L3; approved 2026-12-27; release preparation, publication pending; task `docs/tasks/TASK-2026-12-27-3.9.134-release.md`; plan `docs/releases/3.9.134-publication-plan.md`; manifest approved with three waivers deferred to 3.9.135, not passed; release commit, tag `v3.9.134`, source/mirror releases, verification and publication record pending).

---

## 3. Active Working Set
- **Target Workspace / Package**: standalone repo, plain CommonJS + browser globals
- **Active RFC / Spec**: 3.9.134 approved `docs/releases/3.9.134.md` / manifest `docs/releases/3.9.134.json` / task `docs/tasks/TASK-2026-12-27-last-seat-return.md` / plan `docs/releases/3.9.134-publication-plan.md` (approved 2026-12-27; publication pending); 3.9.133 published `docs/releases/3.9.133.md` (manifest archived at `docs/releases/archive/3.9.133.json`); earlier in `docs/STATE-ARCHIVE.md`.
- **Active Task Spec**: `docs/tasks/TASK-2026-12-27-last-seat-return.md` (3.9.134 approved for release 2026-12-27; publication pending); manifest `docs/releases/3.9.134.json` (approved; 3.9.133 archived at `docs/releases/archive/3.9.133.json`).
- **Release authorization checkpoint** (`AUTH-3.9.134-release-20261227` + `AUTH-3.9.133-release-20261226` + `AUTH-3.9.132-release-20261226`): owner instruction 2026-12-27T02:53:27Z ("prepare for release and publish") authorized 3.9.134 release commit, tag v3.9.134, push, source/mirror releases, verification and closeout; plan approved 2026-12-27; execution pending. 3.9.133 published 2026-12-26 (tag v3.9.133 → fddc14c; CI 51934026469 green; source/mirror 1,446,097 / c07fb9e9…); prior tags fixed.
- **Run authorization checkpoint 2026-12-27**: owner clicked Update in ego(lite) Tampermonkey (3.9.134 installed), gave control back, and directed the Ego Lite reload, the short live last-seat return check (PASS 2026-12-27) and release preparation and publication; no npm publish.
- **Key Source Files**: `src/travel.js`, `autofish.js`, `panel.js`, `session.js`, `types.d.ts`, `dist/autofish.user.js`, `tests/last-seat.test.js`, `src/game-inventory.js`, `src/game-inventory-bridge.js`, `src/inventory-sheet.js`, `tests/`, `docs/*`.
- **Verification Commands**: `npm run typecheck`; `node --test`; `bash .promptkit/scripts/check-doctor.sh`; release: `scripts/validate-release-manifest.sh --root .`, `check-release-manifest.js --mirror`, doctor `--release`, `release.js --check`.
---
## 3A. Execution-Control Projection (Optional)
> `docs/tasks/<task-id>.md` is authoritative; escape `|` as `\|` in tables.
- **Task ID**: `TASK-2026-12-27-last-seat-return`
- **Task Record**: `docs/tasks/TASK-2026-12-27-last-seat-return.md`
- **Ceremony Level**: 2 (Controlled) last-seat capture and dynamic return; 3.9.134 approved for release 2026-12-27
- **Specification**: `docs/specs/2026-12-27-last-seat-return.md`
- **Execution Scope**: `src/travel.js`, `autofish.js`, `panel.js`, `tests/last-seat.test.js`, `tests/panel.test.js`, `package.json`, `package-lock.json`, `dist/autofish.user.js` (1,463,115), `AUTOFISH.md`, `docs/specs/2026-12-27-last-seat-return.md`, `docs/tasks/TASK-2026-12-27-last-seat-return.md`, `docs/releases/3.9.134.md`, `docs/README.md`, `docs/STATE.md`; release records and publication under `TASK-2026-12-27-3.9.134-release`; no detector/threshold/gate change.
- **Execution State**: 3.9.134: last-seat capture and dynamic any-zone return; strict arrival rule (8 px stop-short tolerance only on the saved-facing axis; across-facing axis must be reached; blocked across-facing axis fails instead of sitting); blocked-axis simulations; Tampermonkey copy updated to 3.9.134; live ego(lite) last-seat return PASS 2026-12-27 (winter-cottage seat 362.6, 609.6 ArrowDown; reload → external resume → route 'last seat in Winter Cottage' clicked Play, walked to 363.1, 609.4, sat portable-down, CAST prompt, done 14,057 ms; run continued); focused 364/364, full 1253 (1252 pass, 1 skipped), typecheck 0, docs 4/4, two builds 1,463,115 / 8ac39e7b…, doctor 0, diff check clean; approved for release 2026-12-27 (publication pending)
- **Next Action**: execute `docs/releases/3.9.134-publication-plan.md` under `TASK-2026-12-27-3.9.134-release`: commit the reviewed set, tag and push `v3.9.134`, publish source and mirror releases, verify, record publication; keep tags `v3.9.120`..`v3.9.133` fixed; keep the three waivers waived, not passed, deferred to 3.9.135.
- **Mapped `pk:tasks` Status**: approved for release 2026-12-27 (publication pending)
- **Active Task Pointer**: `TASK-2026-12-27-last-seat-return` (3.9.134 approved for release 2026-12-27; publication pending)
- **Owner / Current Actor**: `Buffy`
- **Current Actor**: `Buffy`
- **Start Time**: 2026-12-27 11:47 NZST (2026-12-26 22:47 UTC)
- **Current Revision**: base `main` `33c5bf5` (3.9.133 published 2026-12-26); 3.9.134 approved for release 2026-12-27 (publication pending)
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
1. 3.9.134 approved 2026-12-27 (release preparation; publication pending): task `docs/tasks/TASK-2026-12-27-3.9.134-release.md`; plan `docs/releases/3.9.134-publication-plan.md`; live ego(lite) last-seat return check PASS 2026-12-27 on installed 3.9.134; focused 364/364; full 1253 (1252 pass, 1 skipped); typecheck 0; docs 7/7; build 1,463,115 / `8ac39e7b…`; validator VALID; manifest approved (3 owners, 3 waivers deferred to 3.9.135, not passed); release commit, tag `v3.9.134`, source/mirror releases, verification and publication record pending.
2. 3.9.133 published 2026-12-26 (tag `v3.9.133` → `fddc14c`; 3.9.132 prior published); three waivers carried and deferred to 3.9.135 in 3.9.134, **not passed**; never move tags `v3.9.120`..`v3.9.133`.
3. W1 `speed-calibration-matrix` awaits owner acceptance: idle PASS; A2 PASSED 2026-12-21; A3 Option B 3.9.129 PASSED C1–C5 (lockDial +10.75%, clean 8.22%); W2 not passed (L-09 + field-only catches pass; rest carried/re-held D2); `firefox-live-session` retired.
4. Release tags, mirrors and frozen dist artifacts must not move; history in `docs/releases/CHECKLIST.md` and §5.
---

## 8. Session Continuity Log
Archive boundary: `state-retention:` in `PROMPTKIT.md`; run `node scripts/state-archive.js` (`--dry-run` first); keeps two newest §8 rows; future `--today` refused (exit 3).
Compact record of pairing sessions (older rows in `docs/STATE-ARCHIVE.md`).
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->

| Date | Engineer / Agent | Milestone / Focus | Key Changes & Artifacts |
| :--- | :--- | :--- | :--- |
| 2026-12-27 | Buffy | 3.9.134 release preparation (approved; publication pending) | Live ego(lite) last-seat return check PASS 2026-12-27 on installed 3.9.134 (winter-cottage seat (362.6, 609.6) ArrowDown; reload → external resume → route "last seat in Winter Cottage" clicked Play, walked to (363.1, 609.4), sat portable-down, CAST prompt, done 14,057 ms; run continued); owner instruction "prepare for release and publish" recorded 2026-12-27T02:53:27Z; 3.9.133 manifest archived; manifest 3.9.134 approved (3 waivers deferred to 3.9.135, not passed); plan, release task, note, feature task/spec, owner docs; focused 364/364; full 1253 (1252 pass, 1 skipped); typecheck 0; docs 7/7; build 1,463,115 / 8ac39e7b…; validator VALID; doctor 0; release commit/tag/push/release/publish pending. | `src/travel.js`; `autofish.js`; `panel.js`; `tests/last-seat.test.js`; `docs/releases/3.9.134*`; `docs/tasks/TASK-2026-12-27-*`; owner docs |
| 2026-12-27 | Buffy | Last seat return (3.9.134 feature; live check passed) | Implemented per-profile last-seat record, Last seat default, heartbeat lastSeat, dynamic any-zone route (World Map label or same scene) and named failures; arrival rule made strict (8 px stop-short tolerance only on the saved-facing axis; across-facing axis must be reached; blocked across-facing axis fails instead of sitting; blocked saved-facing axis within 8 px sits; blocked-axis simulations added); fixed Vivid Swamp unchanged; focused 364/364, full 1253 (1252 pass, 1 skipped), typecheck 0, docs 4/4, build 1,463,115 / 8ac39e7b…; owner clicked Update in ego(lite) Tampermonkey (3.9.134 installed); live last-seat return PASS 2026-12-27 (winter-cottage (362.6, 609.6) ArrowDown → reload → external resume → walk (363.1, 609.4) → portable-down → CAST prompt → done 14,057 ms; run continued); 3.9.134 approved for release. | `src/travel.js`, `autofish.js`, `panel.js`, `tests/last-seat.test.js`, `tests/panel.test.js`, spec/task/release note, owner docs |
| 2026-12-26 | Buffy | 3.9.131 release (published) | Owner instruction "push commits and prepare for release and publish" recorded 2026-12-26T02:58:00Z; PR #41 merged 3e5ae24; release commit e788b58; lightweight tag v3.9.131 (03:08:40Z); CI 51888351370 green (test/typecheck/release); source 03:10:39Z (id 497986627), mirror 03:11:12Z (id 497987004), both 1,415,576 / 5b4698a5…; anonymous stable URL HTTP 200 same bytes/hash @version 3.9.131; release.js --check 0; fresh-profile PASS 12.7 s (266×596 px, guard 0); three waivers deferred to 3.9.132, not passed; publication record pushed without moving the tag. | `docs/releases/3.9.131*`, `docs/tasks/TASK-2026-12-26-3.9.131-release.md`, owner docs, `CHECKLIST.md`, `STATE-ARCHIVE.md` |

---

## 9. Session Spend Ledger
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->
Older rows archived in `docs/STATE-ARCHIVE.md`.

| Session | Turns | Measured in/out | Estimated context payload | Note |
| :--- | :--- | :--- | :--- | :--- |
| 2026-12-27 (3.9.134 release prep) | not tracked | host telemetry unavailable | not measured | verification=live ego(lite) last-seat return PASS 2026-12-27 on installed 3.9.134, focused 364/364, full 1253 (1252 pass, 1 skipped), typecheck 0, docs 7/7, build 1,463,115 / `8ac39e7b…` twice, validator/manifest approved (3 owners, 3 waivers deferred to 3.9.135 not passed), doctor 0 (docs-drift 10/10; state-freshness OK), git diff --check, owner approval 2026-12-27T02:53:27Z; outcome=approved (release preparation; publication pending) |
| 2026-12-27 (last seat candidate) | not tracked | host telemetry unavailable | not measured | verification=focused 364/364, full 1253 (1252 pass, 1 skipped), typecheck 0, docs 4/4, two builds 1,463,115 / 8ac39e7b…, doctor 0, diff check clean; Tampermonkey 3.9.134 later installed and live check PASS 2026-12-27; outcome=3.9.134 approved for release |
| 2026-12-26 (3.9.132 release) | not tracked | host telemetry unavailable | not measured | verification=PR #42 merged 581b687, full 1230/1230, focused 89/89, typecheck 0, two builds 1,435,145 / e02e0b35…, docs 7/7, validator/manifest published (--mirror verified), doctor 0 (docs-drift 10/10; state-freshness OK), git diff --check, release commit 71e3b7d, lightweight tag v3.9.132 (08:08:34Z), CI 51919735403 green (test/typecheck/release), source 08:10:24Z (id 498184613), mirror 08:11:01Z (id 498185090), both 1,435,145 / e02e0b35…, stable URL HTTP 200 same bytes/hash @version 3.9.132, release.js --check 0, fresh-profile PASS 11.6 s (266×596 px, guard 0), publication record e9ce04f, CI 51921402979 green (doctor --release passed), three waivers deferred to 3.9.133 not passed; outcome=published |
- **Running total**: `not measured` on current session; 128k–240k heuristic payload on 2026-11-22 row. Refreshed by `pk:checkpoint`; one row per session.
- **Note evidence**: use `duration=; repairs=; interventions=; verification=; outcome=`; never infer `0`, `passed`, or `accepted` from missing evidence.
- **Evidence boundary**: operational telemetry, not CPAC benchmark evidence or provider billing; preserve historical rows and five-column shape without silent backfill.
