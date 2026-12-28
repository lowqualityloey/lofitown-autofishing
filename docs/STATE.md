# Project State & Living Execution Tracker

<!-- Bounded projection: respect state-guard thresholds; pk:checkpoint archives history to docs/STATE-ARCHIVE.md. -->
## 1. Executive Summary & Current Position
- **Project**: lofitown-autofishing; autofish 3.9.136 published 2026-12-28 (tag `v3.9.136` → `f79d0d5`; PR #44 merged `11e32cc`, PR #45 merged `3debd1f`; base 3.9.135 published 2026-12-27, manifest archived at `docs/releases/archive/3.9.135.json`; earlier history in `docs/STATE-ARCHIVE.md`).
- **Milestone**: M2 active; M1/M3 closed.
- **Status**: **3.9.136 PUBLISHED 2026-12-28** — opt-in Discord status + local helper/custom link, hidden-tab reload continuation, PR #45 follow-ups (465 px trophy viewer, `TROPHY_CLEAN_REV=3`, last-seat routing, recovery gaps, Shiny star matcher + real Mackerel fixture); focused 488 tests (487 passed, 1 skipped), full 1308 (1307 passed, 1 skipped), typecheck 0, docs 6/6, build 1,509,589 / `f7941e2a…`; release commit `f79d0d5` tagged `v3.9.136`; CI `52233191003` green; source `05:40:42Z` (id `RE_kwDOVZWbHs4d05bx`), mirror `05:41:00Z` (id `RE_kwDOVcjUic4d05gj`), both 1,509,589 / `f7941e2a…`; stable URL HTTP 200 same bytes/hash; `release.js --check` 0; fresh-profile PASS 12.2 s; validator/manifest/doctor `--release` passed; publication record `e186089` pushed without moving the tag; final CI `52234976784` green; three waivers carried, not passed.
- **Branch**: `main` at `e186089` (publication record; final verification commit on top; release commit `f79d0d5`; prior tags `v3.9.120`..`v3.9.135` fixed); **Updated**: 2026-12-28.
- **Engine Version**: v2.13.0 @ unknown
- **Release status**: projected below; machine-checked by `bash .promptkit/scripts/check-doctor.sh --release`; the manifest is the source of truth.
<!-- RELEASE-STATUS:START -->
version: 3.9.136
tag: v3.9.136
commit: f79d0d51a1c0903d79b57b71630176523edca82a
status: published
asset_size_bytes: 1509589
asset_sha256: f7941e2a42c0e4f9d24a51dff5179a253a24a4d330b147284ef01b3aa73315e6
<!-- RELEASE-STATUS:END -->
- **Owner live gates**: readme-synced, species-reload, PiP 3.9.123, in-place 3.9.126, old trophy cards, 3.9.133 inventory sheet and 3.9.134 last-seat return passed; `firefox-live-session` retired; W1 idle PASS, A2 PASSED 2026-12-21, A3 3.9.129 PASSED C1–C5; W1 awaits owner acceptance; W2 not passed; E1 pending; three waivers deferred to 3.9.137, not passed. 3.9.136 live 2026-12-27: Discord `no-app-id` + click-to-edit; hidden-reload; custom-link builds 1,498,203/1,498,334. PR #45 live 2026-12-28 on build `f7941e2a…`: 465 px Shiny Anchovy, cleanRev 3 Clean, same-scene last-seat route, hint + external-reload banner, Shiny star scan 25/25 + 5 overlays (Mackerel full 60×39). Limits: Discord card not visually inspected; cross-zone/fault test-only; prompt already allowed.
---

## 2. Milestone & Task Progress
- [/] **Milestone 1** — in-game AutoFish panel (session reducer, server records, layout, HUD, guards G1-G7, wake lock + reload resume, install page). Live-verified.
- [/] **Milestone 2** — trustworthy accuracy & seat-aware sessions (fish-attempt oracle, catch ledger, WebGL readback, post-render hook, `__fish.doctor()`, `__fish.exportRun()`, guard/blind diagnostics). Detailed 3.9.6–3.9.31 notes & closed tasks `T1`–`T10`, `Milestone R`, `Milestone 3` archived in `docs/STATE-ARCHIVE.md`.
- [x] **Fish inventory UX fix + grid overlap + readable grid meta + UI polish + List/Grid** (L2; 2026-12-26; PR #42 merged `581b687`; released in 3.9.132): `docs/tasks/TASK-2026-12-26-fish-inventory-ux.md`; review `docs/reviews/2026-12-26-fish-inventory-ux.md`.
- [x] **3.9.132 release** (L3; published 2026-12-26; tag `v3.9.132` → `71e3b7d`; CI `51919735403`; both 1,435,145 / `e02e0b35…`; three waivers deferred to 3.9.133, not passed).
- [x] **Fish inventory smart-sell rules + filter-aware picks + Select visible clarity + filled icons** (L2; 2026-12-26; 3.9.133 published 2026-12-26; tag `v3.9.133` → `fddc14c`; CI `51934026469` green; both 1,446,097 / `c07fb9e9…`; three waivers deferred to 3.9.134, not passed): task `docs/tasks/TASK-2026-12-26-fish-inventory-sell-rules.md`; review `docs/reviews/2026-12-26-fish-inventory-sell-rules.md`.
- [x] **Remember and return to the last fishing seat in any zone** (L2; 2026-12-27; 3.9.134 published 2026-12-27): task `docs/tasks/TASK-2026-12-27-last-seat-return.md`; spec `docs/specs/2026-12-27-last-seat-return.md`; per-profile seat record, Last seat default, heartbeat `lastSeat`, dynamic any-zone route, strict arrival rule; focused 364/364; full 1253 (1252 pass, 1 skipped); typecheck 0; build 1,463,115 / `8ac39e7b…`; live check PASS 2026-12-27.
- [x] **3.9.134 release** (L3; published 2026-12-27; task `docs/tasks/TASK-2026-12-27-3.9.134-release.md`; plan `docs/releases/3.9.134-publication-plan.md`; release commit `4b5d27e`, tag `v3.9.134`; CI `52053594512`; both 1,463,115 / `8ac39e7b…`; three waivers deferred to 3.9.135; publication record `0d704dd`).
- [x] **PR #43 follow-ups for 3.9.135** (L2; 2026-12-27; 3.9.135 published 2026-12-27): task `docs/tasks/TASK-2026-12-27-pr43-followups.md`; spec `docs/specs/2026-12-27-pr43-followups.md`; trophy white cleanup (`TROPHY_CLEAN_REV=2`), Stuck-game recovery UI, Local capture retry/atomic snapshots/`nextAt`, PiP while not fishing; 3.9.134 last-seat kept; focused 469/469; full 1262/1262; typecheck 0; build 1,474,263 / `b022b7ab…`; live candidate PASS 2026-12-27.
- [x] **3.9.135 release** (L3; published 2026-12-27; task `docs/tasks/TASK-2026-12-27-3.9.135-release.md`; plan `docs/releases/3.9.135-publication-plan.md`; release commit `a96291b`, tag `v3.9.135`; CI `52060927107`; both 1,474,263 / `b022b7ab…`; three waivers deferred to 3.9.136; PR #43 closed as replaced).
- [x] **Opt-in Discord status + one-time custom link (released in 3.9.136)** (L2; 2026-12-27; PR #44 merged to main at `11e32cc`; 3.9.136 published 2026-12-28): `src/presence.js`, helper/config/Windows launcher, panel toggle/line/wake/stop/address-edit; focused 247/247, full 1297 tests, 1296 passed, 1 skipped; live PASS 2026-12-27. | `docs/{specs,tasks}/2026-12-27-{discord-presence-launcher,hidden-reload-continuation}.md`, `docs/{specs,tasks,reviews}/2026-12-27-discord-presence.md` |
- [x] **Trophy viewer, cleanRev 3, last-seat routing, Shiny star matcher and recovery follow-ups (3.9.136, merged PR #45 `3debd1f`)** (L2; 2026-12-28; live-verified with limits 2026-12-28): restore 465 px viewer, scale-aware white cleanup, route guards/scene-id tile/unarmed banner, recovery gaps, star matcher full-star fix + real Shiny Mackerel fixture; focused 487/488 (1 skipped); full 1307/1308 (1 skipped); typecheck 0; build 1,509,589 / `f7941e2a…`; docs 6/6; doctor 0; live ego(lite) 2026-12-28 (25/25 shiny card scan, 5 overlays incl. Shiny Mackerel full 60×39, Shiny Anchovy 412×465, cleanRev 3 Clean, same-scene last-seat, hint + external-reload banner; cross-zone/fault test-only). PR merged: https://github.com/lowqualityloey/lofitown-autofishing/pull/45 | `docs/{specs,tasks}/2026-12-28-trophy-lastseat-recovery-followups.md` |
- [x] **3.9.136 release** (L3; published 2026-12-28; task `docs/tasks/TASK-2026-12-28-3.9.136-release.md`; plan `docs/releases/3.9.136-publication-plan.md`; release commit `f79d0d5`, tag `v3.9.136`; CI `52233191003`; source/mirror 1,509,589 / `f7941e2a…`; three waivers deferred to 3.9.137, not passed; publication record `e186089`; final CI `52234976784` green).

---

## 3. Active Working Set
- **Target Workspace / Package**: standalone repo, plain CommonJS + browser globals
- **Active RFC / Spec**: 3.9.136 published `docs/releases/3.9.136.md` / manifest `docs/releases/3.9.136.json` (published) / plan `docs/releases/3.9.136-publication-plan.md` (executed 2026-12-28) / task `docs/tasks/TASK-2026-12-28-trophy-lastseat-recovery-followups.md`; 3.9.135 archived at `docs/releases/archive/3.9.135.json`.
- **Active Task Spec**: `docs/tasks/TASK-2026-12-28-trophy-lastseat-recovery-followups.md` (3.9.136 published 2026-12-28); manifest `docs/releases/3.9.136.json` (published; 3.9.135 archived at `docs/releases/archive/3.9.135.json`).
- **Release authorization checkpoint** (`AUTH-3.9.136-release-20261228`): owner instruction 2026-12-28, "push, merge and prepare release and publish and closeout", recorded at `2026-12-28T05:19:43Z` in `docs/releases/3.9.136-publication-plan.md`, authorized PR #45 merge (`3debd1f`), release commit, tag `v3.9.136`, push, source and mirror releases, verification, publication and closeout; executed 2026-12-28 (tag `v3.9.136` → `f79d0d5`; CI `52233191003` green; source/mirror 1,509,589 / `f7941e2a…`); prior tags fixed.
- **Release authorization checkpoint** (`AUTH-3.9.135-release-20261227` + prior): 3.9.135 published 2026-12-27 (tag `v3.9.135` → `a96291b`; CI `52060927107` green; source/mirror 1,474,263 / `b022b7ab…`); prior tags fixed.
- **Key Source Files**: `discord-presence.js`, `discord-presence.config.json`, `launcher/windows/`, `src/presence.js`, `panel.js`, `src/trophystar.js`, `src/timing.js`, `fishserve.js`, `types.d.ts`, `src/travel.js`, `autofish.js`, `dist/autofish.user.js`, `tests/`, `tests/fixtures/`, `docs/*`.
- **Verification Commands**: `npm run typecheck`; `node --test`; `bash .promptkit/scripts/check-doctor.sh`; release: `scripts/validate-release-manifest.sh --root .`, `check-release-manifest.js --mirror`, doctor `--release`, `release.js --check`.
---
## 3A. Execution-Control Projection (Optional)
> `docs/tasks/<task-id>.md` is authoritative; escape `|` as `\|` in tables.
- **Task ID**: `TASK-2026-12-28-trophy-lastseat-recovery-followups`
- **Task Record**: `docs/tasks/TASK-2026-12-28-trophy-lastseat-recovery-followups.md`
- **Ceremony Level**: 2 (Controlled) — reviewed follow-up fixes across viewer layout, saved-card cleanup, travel routing and stuck-game recovery; tests/contract updates documented.
- **Specification**: `docs/specs/2026-12-28-trophy-lastseat-recovery-followups.md`
- **Execution Scope**: `panel.js`, `src/trophystar.js`, `src/timing.js`, `src/travel.js`, `src/diagnostics.js`, `src/loop.js`, `autofish.js`, `tests/{trophy-render,trophy-layout-browser,trophy-ui,trophystar,timing,panel,panel-render,last-seat,travel,travel-visibility,travel-finish,in-place-recovery,result-missing,secret-trophy-behavior}.test.js`, `tests/fixtures/shiny-{puffer,mackerel}.{json,rgba.deflate}`, `dist/autofish.user.js`, `AUTOFISH.md`, `docs/README.md`, `docs/STATE.md`, `docs/{specs,tasks}/2026-12-28-trophy-lastseat-recovery-followups.md`. No detector/timing threshold, reward, release or version change.
- **Execution State**: published in 3.9.136 on 2026-12-28 (tag `v3.9.136` → `f79d0d5`; PR #45 merged `3debd1f`); focused 488 tests, 487 passed, 1 skipped (browser-gated), 0 failed; full 1308 tests, 1307 passed, 1 skipped (browser-gated), 0 failed; typecheck 0; docs 6/6; build 1,509,589 / `f7941e2a…` twice; live-verified in ego(lite) 2026-12-28 on build `f7941e2a…` (25/25 live shiny cards full-star scan; 5 live overlays checked incl. Shiny Mackerel full 60×39; earlier AC-01..04 checks; limits in §6/§7).
- **Next Action**: none for the feature; PR #45 merged `3debd1f`; published in 3.9.136 on 2026-12-28 (release task `docs/tasks/TASK-2026-12-28-3.9.136-release.md`).
- **Mapped `pk:tasks` Status**: implemented — merged PR #45, published in 3.9.136 (2026-12-28)
- **Active Task Pointer**: `TASK-2026-12-28-trophy-lastseat-recovery-followups` (merged PR #45, published in 3.9.136 on 2026-12-28)
- **Owner / Current Actor**: `Buffy`
- **Current Actor**: `Buffy`
- **Start Time**: 2026-12-28 UTC
- **Current Revision**: 3.9.136 published 2026-12-28 (tag `v3.9.136` → `f79d0d5`; PR #45 merged `3debd1f`; feature commits `2950b43`, `fa96c58`, `bdaa12e`, `7e42137`, `ed68302`, `5e4334e`; build 1,509,589 / `f7941e2a…`)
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
- **Blockers**: no code blocker for 3.9.136; custom-link build 1,498,334 live-tested 2026-12-27; PR #45 live limits: cross-zone/fault paths test-only, 20/25 shiny cards scan-only; agent task windows suppress the external-protocol prompt (use a normal window; `target="_blank"` keeps game tab safe); protocol prompt not shown after Always allow; page → helper fetch needs loopback permission; Firefox is a **deferred gate**, not a pass; accepted residuals: 3.9.93 tick p95 6.4 >4 ms, 3.9.97 A1 HOLD (`readScale:1`), A3 10.8% lower, no CPU profile, 3.9.98–3.9.100 holds; history in `docs/STATE-ARCHIVE.md` and `docs/releases/CHECKLIST.md`.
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
| 2026-12-27 | Opt-in Discord status via local helper | Userscript narrow status text in `src/presence.js`; optional zero-dep `discord-presence.js` on `127.0.0.1:8732` bridges `POST /presence` to stock Discord IPC with an Application ID (`--config`/`--app-id`/env); off by default, lofi.town origins only, coalescing/stale clear; status-line click edits helper address (`/health` probe, Use default, Cancel, old-helper clear/stop); arRPC/Vencord and webhook/bot rejected. | `docs/specs/2026-12-27-discord-presence.md`; `docs/reviews/2026-12-27-discord-presence.md` |
| 2026-12-27 | One-time AutoFish Discord link | Windows login auto-start removed; HKCU `autofish-presence://start` setup copies helper/launcher/config to `%LOCALAPPDATA%\AutoFish` with no Startup shortcut; switch-on `/health` probe then hidden `a target="_blank" rel="noopener"` link when missing; switch-off `{active:false, stop:true}` clears and exits; address edit stops old helper; generation-gated wake, strict port 1–65535, pagehide/unmount clear without stop; tracked public Application ID; live PASS on builds 1,498,203 and 1,498,334. | `docs/specs/2026-12-27-discord-presence-launcher.md` |

---

## 7. Next Immediate Actions (Queued)
1. 3.9.136 published 2026-12-28 (tag `v3.9.136` → `f79d0d5`; CI `52233191003` green; source/mirror 1,509,589 / `f7941e2a…`; publication record `e186089`; final CI `52234976784` green); PR #44 merged `11e32cc`, PR #45 merged `3debd1f`; plan `docs/releases/3.9.136-publication-plan.md`; task `docs/tasks/TASK-2026-12-28-3.9.136-release.md`.
2. 3.9.135 is the prior published release (tag `v3.9.135` → `a96291b`; CI `52060927107`/`52062087628` green; both 1,474,263 / `b022b7ab…`); three waivers carried and deferred to 3.9.137, **not passed**.
3. Never move tags `v3.9.120`..`v3.9.136`; release tags, mirrors and frozen dist artifacts must not move; history in `docs/releases/CHECKLIST.md` and §5.
4. W1 `speed-calibration-matrix` awaits owner acceptance: idle PASS; A2 PASSED 2026-12-21; A3 Option B 3.9.129 PASSED C1–C5; W2 not passed; E1 pending; `firefox-live-session` retired.

---

## 8. Session Continuity Log
Archive boundary: `state-retention:` in `PROMPTKIT.md`; run `node scripts/state-archive.js` (`--dry-run` first); keeps two newest §8 rows; future `--today` refused (exit 3).
Compact record of pairing sessions (older rows in `docs/STATE-ARCHIVE.md`).
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->

| Date | Engineer / Agent | Milestone / Focus | Key Changes & Artifacts |
| :--- | :--- | :--- | :--- |
| 2026-12-28 | Buffy | Trophy/last-seat/recovery + Shiny star fix (3.9.136 candidate) | Implemented 465 px trophy viewer, `TROPHY_CLEAN_REV=3` cleanup, last-seat routing, recovery gaps, Shiny star matcher fix (paper exclusion, ink 450, 8% floor, scale refinement; Mackerel fixture; browser 465 px assertions); focused 488/488, full 1308/1308, typecheck 0, build 1,509,589 / `f7941e2a…` twice; draft PR #45 live-verified in ego(lite) 2026-12-28 (25/25 card scan, 5 live overlays, Shiny Anchovy 412×465, cleanRev 3 Clean, last-seat route, hint + reload banner; cross-zone/fault test-only); PR https://github.com/lowqualityloey/lofitown-autofishing/pull/45. | `panel.js`, `src/{trophystar,timing,travel,loop}.js`, `autofish.js`, tests/fixtures, spec/task, `docs/README.md`, `docs/STATE.md`, `AUTOFISH.md` |
| 2026-12-28 | Buffy | 3.9.136 release (published) | Merged PR #45 (`3debd1f`); release commit `f79d0d5` tagged `v3.9.136`; CI `52233191003` green; source/mirror 1,509,589 / `f7941e2a…`; stable URL HTTP 200 same bytes/hash; `release.js --check` 0; fresh-profile PASS 12.2 s; validator/manifest/doctor `--release` passed; three waivers deferred to 3.9.137; publication record `e186089`; final CI `52234976784` green. | `docs/releases/3.9.136*`, `docs/tasks/TASK-2026-12-28-3.9.136-release.md`, owner docs |
| 2026-12-26 | Buffy | 3.9.131 release (published) | PR #41 merged 3e5ae24; release commit e788b58, tag `v3.9.131`, CI 51888351370 green; both 1,415,576 / `5b4698a5…`; `release.js --check` 0; fresh-profile PASS 12.7 s; three waivers deferred to 3.9.132, not passed; publication record pushed without moving the tag. | `docs/releases/3.9.131*`, `docs/tasks/TASK-2026-12-26-3.9.131-release.md`, owner docs, `CHECKLIST.md`, `STATE-ARCHIVE.md` |

---

## 9. Session Spend Ledger
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->
Older rows archived in `docs/STATE-ARCHIVE.md`.

| Session | Turns | Measured in/out | Estimated context payload | Note |
| :--- | :--- | :--- | :--- | :--- |
| 2026-12-28 (3.9.136 release) | not tracked | host telemetry unavailable | not measured | verification=PR #45 merged 3debd1f, focused 487/488 (1 skipped), full 1307/1308 (1 skipped), typecheck 0, docs 6/6, build 1,509,589 / f7941e2a… twice, release commit f79d0d5, tag v3.9.136, CI 52233191003 green, source/mirror 1,509,589 / f7941e2a…, stable URL HTTP 200 same bytes/hash, release.js --check 0, fresh-profile PASS 12.2 s, validator/manifest/doctor --release passed, publication record e186089, final CI 52234976784 green; outcome=published |
| 2026-12-27 (last seat candidate) | not tracked | host telemetry unavailable | not measured | verification=focused 364/364, full 1253 (1252 pass, 1 skipped), typecheck 0, docs 4/4, builds 1,463,115 / `8ac39e7b…`, doctor 0, live check PASS 2026-12-27; outcome=3.9.134 approved |
| 2026-12-26 (3.9.132 release) | not tracked | host telemetry unavailable | not measured | verification=PR #42 merged 581b687, full 1230/1230, focused 89/89, typecheck 0, builds 1,435,145 / `e02e0b35…`, docs 7/7, validator/manifest published, doctor 0, release commit 71e3b7d, tag v3.9.132, CI 51919735403 green, both 1,435,145 / `e02e0b35…`, release.js --check 0, fresh-profile PASS 11.6 s, publication record e9ce04f, CI 51921402979 green, three waivers deferred to 3.9.133 not passed; outcome=published |
- **Running total**: `not measured` on current session; 128k–240k heuristic payload on 2026-11-22 row. Refreshed by `pk:checkpoint`; one row per session.
- **Note evidence**: use `duration=; repairs=; interventions=; verification=; outcome=`; never infer `0`, `passed`, or `accepted` from missing evidence.
- **Evidence boundary**: operational telemetry, not CPAC benchmark evidence or provider billing; preserve historical rows and five-column shape without silent backfill.
