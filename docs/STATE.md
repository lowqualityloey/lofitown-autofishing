# Project State & Living Execution Tracker

<!-- Bounded projection: respect state-guard thresholds; pk:checkpoint archives history to docs/STATE-ARCHIVE.md. -->
## 1. Executive Summary & Current Position
- **Project**: lofitown-autofishing; autofish 3.9.136 candidate (unreleased, draft PR; base 3.9.135 published 2026-12-27, tag `v3.9.135` → `a96291b`; manifest archived at `docs/releases/archive/3.9.135.json`; earlier history in `docs/STATE-ARCHIVE.md`).
- **Milestone**: M2 active; M1/M3 closed.
- **Status**: **3.9.136 CANDIDATE 2026-12-27 (unreleased, draft PR; base 3.9.135 published 2026-12-27)** — opt-in Discord status + one-time custom-link setup: tracked public config (port 8732), helper config/stop lifecycle, Windows `launcher/windows/` HKCU `autofish-presence://start` (no login auto-start), panel switch-on probe/link and switch-off clear-and-stop. Launcher review-hardened build 1,498,334 / `a02f9d5e…` installed and live-tested PASS 2026-12-27; focused 247/247, full 1297 tests, 1296 passed, 1 skipped, typecheck 0, docs 4/4, manifest consistent, validator valid, doctor 0. Limits: Discord card not visually inspected; Windows-only, Node 24+; agent task windows suppress protocol prompt. Published 3.9.135 (`v3.9.135` → `a96291b`) stays current; three waivers carried, not passed.
- **Branch**: `freebuff/discord-presence` off `main` at `045ffbc` (feature commit `b101071`; candidate prep commit and click-to-edit follow-up on top; draft PR to `main`; tags `v3.9.120`..`v3.9.135` fixed); **Updated**: 2026-12-27.
- **Engine Version**: v2.13.0 @ unknown
- **Release status**: projected below; machine-checked by `bash .promptkit/scripts/check-doctor.sh --release`; the manifest is the source of truth.
<!-- RELEASE-STATUS:START -->
version: 3.9.136
tag: v3.9.136
commit: b101071f5bf83568a33e2dc07a8e4b2427a136f7
status: candidate
asset_size_bytes: 0
asset_sha256:
<!-- RELEASE-STATUS:END -->
- **Owner live gates**: readme-synced, species-reload, PiP 3.9.123, in-place 3.9.126, old trophy cards, 3.9.133 inventory sheet and 3.9.134 last-seat return passed; `firefox-live-session` retired; W1 idle PASS, A2 PASSED 2026-12-21, A3 3.9.129 PASSED C1–C5; W1 awaits owner acceptance; W2 not passed; E1 pending; three waivers deferred to 3.9.136, not passed. 3.9.135 live candidate check PASS 2026-12-27. 3.9.136 live PASS 2026-12-27: feature `no-app-id` + click-to-edit; hidden-reload follow-up; custom-link builds 1,498,203 and review-hardened 1,498,334 (setup without `%1`, switch off/on/off, helper stopped). Limits: Discord card not visually inspected; agent task window prompt suppression; recheck prompt already allowed.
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
- [/] **Opt-in Discord status + one-time custom link (3.9.136 candidate)** (L2; 2026-12-27; draft PR only; feature commit `b101071` + click-to-edit + hidden-reload follow-up): `src/presence.js`, helper/config/Windows launcher, panel toggle/line/wake/stop/address-edit, tests, specs/tasks/review; review-hardened build 1,498,334 / `a02f9d5e…` live PASS (launcher focused 247/247; hidden focused 196/196; full 1297 tests, 1296 passed, 1 skipped); hidden-reload follow-up live PASS (1,496,506 / `0720e0dc…`); launcher-only commits `3315d33` + `e5eb3cd`, dist 1,496,537 / `bf690741…`; no merge/tag/release/publish. | `docs/{specs,tasks}/2026-12-27-{discord-presence-launcher,hidden-reload-continuation}.md`, `docs/{specs,tasks,reviews}/2026-12-27-discord-presence.md` |

---

## 3. Active Working Set
- **Target Workspace / Package**: standalone repo, plain CommonJS + browser globals
- **Active RFC / Spec**: 3.9.136 candidate `docs/specs/2026-12-27-discord-presence-launcher.md` / `docs/tasks/TASK-2026-12-27-discord-presence-launcher.md` (follow-up); parent `docs/{specs,tasks,reviews}/2026-12-27-discord-presence.md`; hidden-reload follow-up `docs/{specs,tasks}/2026-12-27-hidden-reload-continuation.md`; candidate `docs/releases/3.9.136.{md,json}`; 3.9.135 archived at `docs/releases/archive/3.9.135.json`.
- **Active Task Spec**: `docs/tasks/TASK-2026-12-27-discord-presence-launcher.md` (3.9.136 candidate follow-up, draft PR; parent `docs/tasks/TASK-2026-12-27-discord-presence.md`); manifest `docs/releases/3.9.136.json` (candidate; 3.9.135 archived at `docs/releases/archive/3.9.135.json`).
- **Release authorization checkpoint** (`AUTH-2026-12-27-discord-presence`): owner instruction 2026-12-27 (`pk:plan` + `pk:auto until pr`) authorized local commits, feature-branch push and a draft PR only for the opt-in Discord status task and 3.9.136 candidate prep; no merge, tag, release, publish or deploy.
- **Release authorization checkpoint** (`AUTH-3.9.135-release-20261227` + prior): 3.9.135 published 2026-12-27 (tag `v3.9.135` → `a96291b`; CI `52060927107` green; source/mirror 1,474,263 / `b022b7ab…`); prior tags fixed.
- **Key Source Files**: `discord-presence.js`, `discord-presence.config.json`, `launcher/windows/`, `src/presence.js`, `panel.js`, `src/timing.js`, `fishserve.js`, `types.d.ts`, `src/travel.js`, `autofish.js`, `dist/autofish.user.js`, `tests/`, `docs/*`.
- **Verification Commands**: `npm run typecheck`; `node --test`; `bash .promptkit/scripts/check-doctor.sh`; release: `scripts/validate-release-manifest.sh --root .`, `check-release-manifest.js --mirror`, doctor `--release`, `release.js --check`.
---
## 3A. Execution-Control Projection (Optional)
> `docs/tasks/<task-id>.md` is authoritative; escape `|` as `\|` in tables.
- **Task ID**: `TASK-2026-12-27-discord-presence-launcher`
- **Task Record**: `docs/tasks/TASK-2026-12-27-discord-presence-launcher.md`
- **Ceremony Level**: 2 (Controlled) — one-time custom-link setup, helper config/stop lifecycle and public default Application ID; follow-up to the 3.9.136 opt-in Discord status candidate.
- **Specification**: `docs/specs/2026-12-27-discord-presence-launcher.md`
- **Execution Scope**: `discord-presence.js`, `discord-presence.config.json`, `launcher/windows/auto-presence-launcher.vbs`, `launcher/windows/install-discord-presence.cmd`, `launcher/windows/uninstall-discord-presence.cmd`, `launcher/windows/discord-presence-setup.ps1`, `panel.js`, `dist/autofish.user.js`, `tests/discord-presence.test.js`, `tests/panel.test.js`, `tests/panel-render.test.js`, `package.json`, `docs/specs/2026-12-27-discord-presence-launcher.md`, `docs/tasks/TASK-2026-12-27-discord-presence-launcher.md`, `docs/README.md`, `docs/releases/3.9.136.md`, `README.md`, `AUTOFISH.md`, `docs/STATE.md`; runtime per-user install in `%LOCALAPPDATA%\AutoFish` + HKCU `autofish-presence` protocol key; no Windows Startup shortcut; no version bump, commit, tag, release or publish.
- **Execution State**: implemented, rebuilt, reinstalled in Tampermonkey and live-tested on `freebuff/discord-presence` on top of feature commit `b101071` + click-to-edit + hidden-reload follow-up (draft PR only); old login auto-start launcher removed; review-hardened setup and build 1,498,334 / `a02f9d5e…` installed on this machine and live-tested PASS 2026-12-27 (HKCU `autofish-presence` → `%LOCALAPPDATA%\AutoFish\auto-presence-launcher.vbs` with no URL arg; config appId/port kept; no Startup shortcut; switch on starts helper, switch off stops it; helper stopped and Discord off at end); earlier build 1,498,203 / `b63ed59a…` also live-tested.
- **Next Action**: owner reviews the draft PR (review-hardened build 1,498,334 / `a02f9d5e…` installed and live-tested 2026-12-27; no reinstall pending); no merge/tag/release/publish.
- **Mapped `pk:tasks` Status**: implemented — draft PR (3.9.136 candidate follow-up)
- **Active Task Pointer**: `TASK-2026-12-27-discord-presence-launcher` (3.9.136 candidate follow-up, draft PR)
- **Owner / Current Actor**: `Buffy`
- **Current Actor**: `Buffy`
- **Start Time**: 2026-12-27 20:35 UTC
- **Current Revision**: 3.9.136 candidate follow-up, review-hardened build 1,498,334 / `a02f9d5e…` (installed in Tampermonkey + review-hardened setup installed, live-tested PASS 2026-12-27); parent feature commit `b101071` + click-to-edit + hidden-reload follow-up; base 3.9.135 published 2026-12-27; draft PR only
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
- **Blockers**: no code blocker for 3.9.136; custom-link setup/build 1,498,334 installed and switch on/off live-tested 2026-12-27; agent task windows suppress the external-protocol prompt (use a normal window; `target="_blank"` keeps game tab safe); protocol prompt not shown after Always allow; Discord card not visually inspected (helper reported connected/sent); page → helper fetch needs loopback permission; Firefox is a **deferred gate**, not a pass; accepted residuals: 3.9.93 tick p95 6.4 >4 ms, 3.9.97 A1 HOLD (`readScale:1`), A3 10.8% lower, no CPU profile, 3.9.98–3.9.100 holds; history in `docs/STATE-ARCHIVE.md` and `docs/releases/CHECKLIST.md`.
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
1. 3.9.136 candidate on `freebuff/discord-presence` (feature commit `b101071`; click-to-edit, hidden-reload and one-time custom-link follow-ups; draft PR only): review-hardened build 1,498,334 / `a02f9d5e…` + setup live PASS 2026-12-27 (launcher focused 247/247; hidden focused 196/196; full 1297 tests, 1296 passed, 1 skipped); owner review/merge decision; no merge/tag/release/publish.
2. 3.9.135 remains the current published release (tag `v3.9.135` → `a96291b`; CI `52060927107`/`52062087628` green; both 1,474,263 / `b022b7ab…`; PR #43 closed as replaced); three waivers carried and deferred to 3.9.136, **not passed**.
3. Never move tags `v3.9.120`..`v3.9.135`; release tags, mirrors and frozen dist artifacts must not move; history in `docs/releases/CHECKLIST.md` and §5.
4. W1 `speed-calibration-matrix` awaits owner acceptance: idle PASS; A2 PASSED 2026-12-21; A3 Option B 3.9.129 PASSED C1–C5; W2 not passed; E1 pending; `firefox-live-session` retired.

---

## 8. Session Continuity Log
Archive boundary: `state-retention:` in `PROMPTKIT.md`; run `node scripts/state-archive.js` (`--dry-run` first); keeps two newest §8 rows; future `--today` refused (exit 3).
Compact record of pairing sessions (older rows in `docs/STATE-ARCHIVE.md`).
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->

| Date | Engineer / Agent | Milestone / Focus | Key Changes & Artifacts |
| :--- | :--- | :--- | :--- |
| 2026-12-27 | Buffy | Last seat return (3.9.134 feature; live check passed) | Implemented per-profile last-seat record, Last seat default, heartbeat lastSeat, dynamic any-zone route (World Map or same scene), strict arrival rule (8 px saved-facing tolerance only; across-facing axis must be reached) and blocked-axis simulations; focused 364/364, full 1253 (1252 pass, 1 skipped), typecheck 0, docs 4/4, build 1,463,115 / `8ac39e7b…`; live last-seat return PASS 2026-12-27 (winter-cottage reload → external resume → walk → portable-down → CAST prompt → done 14,057 ms). | `src/travel.js`, `autofish.js`, `panel.js`, `tests/last-seat.test.js`, `tests/panel.test.js`, spec/task/release note, owner docs |
| 2026-12-26 | Buffy | 3.9.131 release (published) | PR #41 merged 3e5ae24; release commit e788b58, tag `v3.9.131`, CI 51888351370 green; both 1,415,576 / `5b4698a5…`; `release.js --check` 0; fresh-profile PASS 12.7 s; three waivers deferred to 3.9.132, not passed; publication record pushed without moving the tag. | `docs/releases/3.9.131*`, `docs/tasks/TASK-2026-12-26-3.9.131-release.md`, owner docs, `CHECKLIST.md`, `STATE-ARCHIVE.md` |

---

## 9. Session Spend Ledger
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->
Older rows archived in `docs/STATE-ARCHIVE.md`.

| Session | Turns | Measured in/out | Estimated context payload | Note |
| :--- | :--- | :--- | :--- | :--- |
| 2026-12-27 (3.9.134 release) | not tracked | host telemetry unavailable | not measured | verification=live last-seat return PASS, focused 364/364, full 1253 (1252 pass, 1 skipped), typecheck 0, docs 7/7, build 1,463,115 / `8ac39e7b…` twice, release commit 4b5d27e, tag v3.9.134, CI 52053594512 green, both 1,463,115 / `8ac39e7b…`, release.js --check 0, fresh-profile PASS 11.6 s, validator/manifest published, doctor --release passed, publication record 0d704dd, final CI 52055386029 green; outcome=published |
| 2026-12-27 (last seat candidate) | not tracked | host telemetry unavailable | not measured | verification=focused 364/364, full 1253 (1252 pass, 1 skipped), typecheck 0, docs 4/4, builds 1,463,115 / `8ac39e7b…`, doctor 0, live check PASS 2026-12-27; outcome=3.9.134 approved |
| 2026-12-26 (3.9.132 release) | not tracked | host telemetry unavailable | not measured | verification=PR #42 merged 581b687, full 1230/1230, focused 89/89, typecheck 0, builds 1,435,145 / `e02e0b35…`, docs 7/7, validator/manifest published, doctor 0, release commit 71e3b7d, tag v3.9.132, CI 51919735403 green, both 1,435,145 / `e02e0b35…`, release.js --check 0, fresh-profile PASS 11.6 s, publication record e9ce04f, CI 51921402979 green, three waivers deferred to 3.9.133 not passed; outcome=published |
- **Running total**: `not measured` on current session; 128k–240k heuristic payload on 2026-11-22 row. Refreshed by `pk:checkpoint`; one row per session.
- **Note evidence**: use `duration=; repairs=; interventions=; verification=; outcome=`; never infer `0`, `passed`, or `accepted` from missing evidence.
- **Evidence boundary**: operational telemetry, not CPAC benchmark evidence or provider billing; preserve historical rows and five-column shape without silent backfill.
