# Project State & Living Execution Tracker

<!-- Bounded projection: respect state-guard thresholds; pk:checkpoint archives history to docs/STATE-ARCHIVE.md. -->
## 1. Executive Summary & Current Position
- **Project**: lofitown-autofishing; autofish 3.9.136 candidate (unreleased, draft PR; base 3.9.135 published 2026-12-27 — tag `v3.9.135` → `a96291b`; 3.9.135 manifest archived unchanged at `docs/releases/archive/3.9.135.json`; three waivers deferred to 3.9.136, not passed). Earlier history in `docs/STATE-ARCHIVE.md`.
- **Milestone**: M2 active; M1/M3 closed.
- **Status**: **3.9.136 CANDIDATE 2026-12-27 (unreleased, draft PR; base 3.9.135 published 2026-12-27)** — opt-in Discord status: `Discord status` toggle off by default in `Session & guards` → `Alerts & capture`; pure `src/presence.js` text (Fishing, Focus, Paused + reasons, Walking, Waiting, Cooldown, Idle; zone only); optional zero-dep loopback helper `discord-presence.js` (127.0.0.1:8732, `POST /presence`, `GET /health`, lofi.town origins only, own app ID, Discord desktop IPC, 5/20 s coalescing, 30 s stale clear); 10 s heartbeat; clear on off/pagehide/unmount; click-to-edit helper address on the enabled status line (inline prompt with prefilled address, `validDiscordBase` http(s)://host:PORT port 1–65535, `/health` probe before saving, `Use default`, Cancel, old helper cleared on change); feature commit `b101071`; build 1,494,709 / `20c089ff…`; panel 164/164, panel-render 88/88, full 1286 (1285 pass, 1 skipped), typecheck 0, docs 4/4; manifest/validator/doctor 0; live ego(lite) PASS 2026-12-27 (loopback `no-app-id`; toggle on green +524 ms; off → `null`; installed 3.9.136 in Tampermonkey, click-to-edit PASS: bad port/missing helper rejected, 8790 saved and old helper cleared, Use default 8732; run restored from receipt, running 180 catches, guard 0); clean helper left on 8732 without app ID (amber `--app-id`); real Discord display with registered app ID not tested. Published 3.9.135 (`v3.9.135` → `a96291b`, CI `52060927107`, 1,474,263 / `b022b7ab…`, final CI `52062087628`) stays current; three waivers carried, not passed, deferred to 3.9.136.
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
- **Owner live gates**: readme-synced, species-reload, PiP 3.9.123, in-place 3.9.126, old trophy cards, 3.9.133 inventory sheet and 3.9.134 last-seat return passed; `firefox-live-session` retired; W1 idle PASS; **W1 A2 PASSED** 2026-12-21; A3 Option B 3.9.129 **PASSED C1–C5** (lockDial +10.75%, clean 8.22%); W1 overall awaits owner acceptance; W2 not passed; E1 pending. Three waivers (`speed-calibration-matrix`, `field-watch-runbook`, `secret-trophy-live-capture`) waived, not passed, deferred to 3.9.136. 3.9.135 live candidate check PASS 2026-12-27 (hot-swap; external resume; last-seat return 14,125 ms; Local capture re-armed; recovery UI seen; trophy Clean/PiP/capture retry not exercised live). 3.9.136 live candidate check PASS 2026-12-27 (loopback `no-app-id`; off by default; toggle on green +524 ms; off → `null`; installed 3.9.136 in Tampermonkey and click-to-edit PASS: bad port/missing helper rejected, 8790 saved and old helper cleared, Use default 8732; run restored from receipt, running 180 catches, guard 0; clean helper on 8732 without app ID; real Discord display with app ID not tested).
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
- [/] **Opt-in Discord status via local helper (3.9.136 candidate)** (L2; 2026-12-27; draft PR only; feature commit `b101071` + click-to-edit follow-up): `src/presence.js` + `discord-presence.js` + panel `Discord status` toggle/line/tick/clear + click-to-edit helper address, tests, spec/task/review, candidate prep; live ego(lite) PASS 2026-12-27 (installed 3.9.136, click-to-edit PASS); no merge/tag/release/publish. | `docs/{specs,tasks,reviews}/2026-12-27-discord-presence.md` |

---

## 3. Active Working Set
- **Target Workspace / Package**: standalone repo, plain CommonJS + browser globals
- **Active RFC / Spec**: 3.9.136 candidate `docs/specs/2026-12-27-discord-presence.md` / `docs/tasks/TASK-2026-12-27-discord-presence.md` / `docs/reviews/2026-12-27-discord-presence.md` / `docs/releases/3.9.136.{md,json}`; 3.9.135 published, manifest archived at `docs/releases/archive/3.9.135.json`; earlier in `docs/STATE-ARCHIVE.md`.
- **Active Task Spec**: `docs/tasks/TASK-2026-12-27-discord-presence.md` (3.9.136 candidate, draft PR); manifest `docs/releases/3.9.136.json` (candidate; 3.9.135 archived at `docs/releases/archive/3.9.135.json`).
- **Release authorization checkpoint** (`AUTH-2026-12-27-discord-presence`): owner instruction 2026-12-27 (pk:plan + pk:auto until pr) authorized local commits, feature-branch push and a draft PR only for the opt-in Discord status task and 3.9.136 candidate prep; no merge, tag, release, publish, deploy or Discord application creation.
- **Release authorization checkpoint** (`AUTH-3.9.135-release-20261227` + `AUTH-3.9.134-release-20261227` + `AUTH-3.9.133-release-20261226`): owner instruction 2026-12-27T04:53:37Z ("Go ahead: build and test the 3.9.135 candidate from PR #43, ...") authorized 3.9.135 release commit, tag v3.9.135, push, source/mirror releases, verification, closeout and closing PR #43 as replaced; plan executed 2026-12-27; published (tag v3.9.135 → a96291b; CI 52060927107 green; source/mirror 1,474,263 / b022b7ab…); prior tags fixed.
- **Key Source Files**: `src/presence.js`, `discord-presence.js`, `src/timing.js`, `panel.js`, `scripts/overnight-export.js`, `fishserve.js`, `types.d.ts`, `src/travel.js`, `autofish.js`, `dist/autofish.user.js`, `tests/presence.test.js`, `tests/discord-presence.test.js`, `tests/`, `docs/*`.
- **Verification Commands**: `npm run typecheck`; `node --test`; `bash .promptkit/scripts/check-doctor.sh`; release: `scripts/validate-release-manifest.sh --root .`, `check-release-manifest.js --mirror`, doctor `--release`, `release.js --check`.
---
## 3A. Execution-Control Projection (Optional)
> `docs/tasks/<task-id>.md` is authoritative; escape `|` as `\|` in tables.
- **Task ID**: `TASK-2026-12-27-discord-presence`
- **Task Record**: `docs/tasks/TASK-2026-12-27-discord-presence.md`
- **Ceremony Level**: 2 (Controlled) — external Discord RPC integration (opt-in), userscript + local helper components, public opt-in prefs/HTTP contract, candidate 3.9.136 prep for green CI.
- **Specification**: `docs/specs/2026-12-27-discord-presence.md`
- **Execution Scope**: `src/presence.js`, `discord-presence.js`, `panel.js`, `build-userscript.js`, `types.d.ts`, `package.json`, `package-lock.json`, `tests/{presence,discord-presence,panel,panel-render}.test.js`, `dist/autofish.user.js`, `README.md`, `AUTOFISH.md`, `docs/{specs,tasks,reviews}/2026-12-27-discord-presence.md`, `docs/releases/3.9.136.{md,json}`, `docs/releases/archive/3.9.135.json`, `docs/releases/3.9.135.md`, `docs/README.md`, `docs/STATE.md`; no detector/timing/fishserve/Local capture change; 3.9.135 records/tags unchanged.
- **Execution State**: implemented on `freebuff/discord-presence` (feature commit `b101071`, candidate prep commit and click-to-edit follow-up on top; draft PR only); verified and live-checked 2026-12-27; 3.9.136 installed in Tampermonkey and the click-to-edit helper-address flow verified live on the installed build 2026-12-27; base 3.9.135 published 2026-12-27 remains immutable.
- **Next Action**: owner supplies a Discord Application ID to start the clean helper with `--app-id` and see the real Rich Presence card; owner reviews the draft PR; no merge/tag/release/publish.
- **Mapped `pk:tasks` Status**: implemented — draft PR (3.9.136 candidate)
- **Active Task Pointer**: `TASK-2026-12-27-discord-presence` (3.9.136 candidate, draft PR)
- **Owner / Current Actor**: `Buffy`
- **Current Actor**: `Buffy`
- **Start Time**: 2026-12-27 06:20 UTC
- **Current Revision**: 3.9.136 candidate, feature commit `b101071` + click-to-edit follow-up, build 1,494,709 / `20c089ff…`; base 3.9.135 published 2026-12-27; draft PR only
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
- **Blockers**: no code blocker for the 3.9.136 candidate; real Discord Rich Presence display needs an owner-created Discord Application ID (not available here: pipe verified with a dummy ID → CLOSE 4000; full helper→IPC path verified against a mock IPC socket; installed 3.9.136 panel verified against real helpers on 8732/8790 with dummy ID → warn `Discord rejected the application ID`), and page → helper fetch needs loopback permission (same as Local capture). Clean helper left running on 127.0.0.1:8732 without an app ID. Firefox is a **deferred gate**, not a pass (`firefox-live-session` retired, D1). Accepted residuals: 3.9.93 panel tick p95 6.4 >4 ms; 3.9.97 read-cost A1 structural HOLD (`readScale:1`), A3 10.8% lower (short of 40%), no CPU profile; 3.9.98–3.9.100 receipt/species/health holds. History in `docs/STATE-ARCHIVE.md` and `docs/releases/CHECKLIST.md`.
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
| 2026-12-27 | Opt-in Discord status via local helper | Userscript builds narrow status text in `src/presence.js`; optional zero-dep `discord-presence.js` on `127.0.0.1:8732` bridges `POST /presence` to stock Discord desktop IPC with the owner's Application ID (`--app-id`); off by default, lofi.town origins only, 5/20 s coalescing, 30 s stale clear; enabled status line click-to-edit helper address (`validDiscordBase`, `/health` probe, `Use default`, Cancel, old-helper clear); rejected page-only, arRPC/Vencord, webhook/bot. | `docs/specs/2026-12-27-discord-presence.md`; `docs/reviews/2026-12-27-discord-presence.md` |

---

## 7. Next Immediate Actions (Queued)
1. 3.9.136 candidate on `freebuff/discord-presence` (feature commit `b101071`; click-to-edit follow-up on top; draft PR only): owner supplies a Discord Application ID for the helper `--app-id` to see the real card; owner review/merge decision; no merge/tag/release/publish in this run.
2. 3.9.135 remains the current published release (tag `v3.9.135` → `a96291b`; CI `52060927107` green; both 1,474,263 / `b022b7ab…`; final CI `52062087628` green; PR #43 closed as replaced); three waivers (`speed-calibration-matrix`, `field-watch-runbook`, `secret-trophy-live-capture`) carried and deferred to 3.9.136, **not passed**.
3. Never move tags `v3.9.120`..`v3.9.135`; release tags, mirrors and frozen dist artifacts must not move; history in `docs/releases/CHECKLIST.md` and §5.
4. W1 `speed-calibration-matrix` awaits owner acceptance: idle PASS; A2 PASSED 2026-12-21; A3 Option B 3.9.129 PASSED C1–C5; W2 not passed; E1 pending; `firefox-live-session` retired.

---

## 8. Session Continuity Log
Archive boundary: `state-retention:` in `PROMPTKIT.md`; run `node scripts/state-archive.js` (`--dry-run` first); keeps two newest §8 rows; future `--today` refused (exit 3).
Compact record of pairing sessions (older rows in `docs/STATE-ARCHIVE.md`).
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->

| Date | Engineer / Agent | Milestone / Focus | Key Changes & Artifacts |
| :--- | :--- | :--- | :--- |
| 2026-12-27 | Buffy | Opt-in Discord status + click-to-edit (3.9.136, draft PR) | `pk:plan` + `pk:auto until pr`: feasibility (pipe probe CLOSE 4000; app ID + desktop IPC required), display table (zone + Fishing/Focus/Paused/Walking/Waiting/Cooldown/Idle; no profile/coords), `src/presence.js` + loopback helper `discord-presence.js` + panel `Discord status` off by default/line/tick/clear + tests + spec/task/review; click-to-edit helper address on the enabled status line (inline prompt, `validDiscordBase`, `/health` probe, `Use default`, Cancel, old-helper clear; `panel.js`, `tests/panel*.test.js`, README/spec); candidate 3.9.136 prep + dist 1,494,709 / `20c089ff…`; full 1286 (1285 pass, 1 skipped), typecheck 0, docs 4/4, validator/manifest/doctor 0; live PASS 2026-12-27 (loopback `no-app-id`; mock IPC green +524 ms; off → `null`; installed 3.9.136 in Tampermonkey, click-to-edit: bad port/missing helper rejected, 8790 saved + old 8732 cleared, Use default 8732; run restored from receipt, 180 catches, guard 0; clean helper on 8732 without app ID); real Discord display with app ID not tested; no merge/tag/release/publish. | `src/presence.js`, `discord-presence.js`, `panel.js`, tests, spec/task/review, `docs/releases/3.9.136*`, owner docs |
| 2026-12-27 | Buffy | 3.9.135 release (published) | PR #43 follow-ups on base 3.9.134 (trophy white cleanup, Stuck-game recovery UI, Local capture retry/atomic snapshots/`nextAt`, PiP not fishing), 3.9.134 last-seat kept; live candidate PASS 2026-12-27; release commit `a96291b`, tag `v3.9.135`, CI `52060927107` green, both 1,474,263 / `b022b7ab…`, `release.js --check` 0, fresh-profile PASS 13.5 s, publication record `fc0837b`, final CI `52062087628` green, PR #43 closed as replaced; three waivers deferred to 3.9.136. | `docs/releases/3.9.135*`; `docs/tasks/TASK-2026-12-27-*`; owner docs |
| 2026-12-27 | Buffy | 3.9.134 release (published) | Live last-seat return check PASS 2026-12-27; release commit 4b5d27e, tag `v3.9.134`, CI `52053594512` green; source/mirror 1,463,115 / `8ac39e7b…`; `release.js --check` 0; fresh-profile PASS 11.6 s; validator/manifest/doctor `--release` passed; publication record 0d704dd; final CI 52055386029 green; three waivers deferred to 3.9.135. | `docs/releases/3.9.134*`; `docs/tasks/TASK-2026-12-27-*`; owner docs |
| 2026-12-27 | Buffy | Last seat return (3.9.134 feature; live check passed) | Implemented per-profile last-seat record, Last seat default, heartbeat lastSeat, dynamic any-zone route (World Map or same scene), strict arrival rule (8 px saved-facing tolerance only; across-facing axis must be reached) and blocked-axis simulations; focused 364/364, full 1253 (1252 pass, 1 skipped), typecheck 0, docs 4/4, build 1,463,115 / `8ac39e7b…`; live last-seat return PASS 2026-12-27 (winter-cottage reload → external resume → walk → portable-down → CAST prompt → done 14,057 ms). | `src/travel.js`, `autofish.js`, `panel.js`, `tests/last-seat.test.js`, `tests/panel.test.js`, spec/task/release note, owner docs |
| 2026-12-26 | Buffy | 3.9.131 release (published) | PR #41 merged 3e5ae24; release commit e788b58, tag `v3.9.131`, CI 51888351370 green; both 1,415,576 / `5b4698a5…`; `release.js --check` 0; fresh-profile PASS 12.7 s; three waivers deferred to 3.9.132, not passed; publication record pushed without moving the tag. | `docs/releases/3.9.131*`, `docs/tasks/TASK-2026-12-26-3.9.131-release.md`, owner docs, `CHECKLIST.md`, `STATE-ARCHIVE.md` |

---

## 9. Session Spend Ledger
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->
Older rows archived in `docs/STATE-ARCHIVE.md`.

| Session | Turns | Measured in/out | Estimated context payload | Note |
| :--- | :--- | :--- | :--- | :--- |
| 2026-12-27 (3.9.136 Discord candidate) | not tracked | host telemetry unavailable | not measured | verification=focused 22/22, panel 164/164, panel-render 88/88, full 1286 (1285 pass, 1 skipped), typecheck 0, docs 4/4, builds 1,494,709 / `20c089ff…` twice, validator/manifest/doctor 0, live PASS (loopback `no-app-id`; toggle on green +524 ms; off clear `null`; installed 3.9.136 click-to-edit PASS; run restored, 180 catches, guard 0; real Discord display with app ID not tested); outcome=draft PR |
| 2026-12-27 (3.9.135 release) | not tracked | host telemetry unavailable | not measured | verification=live candidate PASS, focused 469/469, full 1262/1262, typecheck 0, docs 7/7, builds 1,474,263 / `b022b7ab…`, validator/manifest published, doctor `--release` passed, release commit `a96291b`, tag `v3.9.135`, CI `52060927107` green, both 1,474,263 / `b022b7ab…`, `release.js --check` 0, fresh-profile PASS 13.5 s, publication record `fc0837b`, final CI `52062087628` green, PR #43 closed; outcome=published |
| 2026-12-27 (3.9.134 release) | not tracked | host telemetry unavailable | not measured | verification=live last-seat return PASS, focused 364/364, full 1253 (1252 pass, 1 skipped), typecheck 0, docs 7/7, build 1,463,115 / `8ac39e7b…` twice, release commit 4b5d27e, tag v3.9.134, CI 52053594512 green, both 1,463,115 / `8ac39e7b…`, release.js --check 0, fresh-profile PASS 11.6 s, validator/manifest published, doctor --release passed, publication record 0d704dd, final CI 52055386029 green; outcome=published |
| 2026-12-27 (last seat candidate) | not tracked | host telemetry unavailable | not measured | verification=focused 364/364, full 1253 (1252 pass, 1 skipped), typecheck 0, docs 4/4, builds 1,463,115 / `8ac39e7b…`, doctor 0, live check PASS 2026-12-27; outcome=3.9.134 approved |
| 2026-12-26 (3.9.132 release) | not tracked | host telemetry unavailable | not measured | verification=PR #42 merged 581b687, full 1230/1230, focused 89/89, typecheck 0, builds 1,435,145 / `e02e0b35…`, docs 7/7, validator/manifest published, doctor 0, release commit 71e3b7d, tag v3.9.132, CI 51919735403 green, both 1,435,145 / `e02e0b35…`, release.js --check 0, fresh-profile PASS 11.6 s, publication record e9ce04f, CI 51921402979 green, three waivers deferred to 3.9.133 not passed; outcome=published |
- **Running total**: `not measured` on current session; 128k–240k heuristic payload on 2026-11-22 row. Refreshed by `pk:checkpoint`; one row per session.
- **Note evidence**: use `duration=; repairs=; interventions=; verification=; outcome=`; never infer `0`, `passed`, or `accepted` from missing evidence.
- **Evidence boundary**: operational telemetry, not CPAC benchmark evidence or provider billing; preserve historical rows and five-column shape without silent backfill.
