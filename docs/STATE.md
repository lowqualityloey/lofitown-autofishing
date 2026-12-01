# Project State & Living Execution Tracker

<!-- Bounded projection: respect `state-guard:` thresholds in `PROMPTKIT.md`; `pk:checkpoint` archives completed history to `docs/STATE-ARCHIVE.md`. -->
## 1. Executive Summary & Current Position
- **Project Name**: lofitown-autofishing (autofish 3.9.87 - a cast that never lands is a watching hold, with evidence)
- **Current Milestone**: M2 active; M1/M3 closed.
- **Overall Status**: ACTIVE - **3.9.87 built locally 2026-12-01, not published** (no tag, push, PR or release; the owner approved the plan only): a cast stall is a watching hold (the casts are held and the core keeps scanning, never `pauseCore`), a prompt or dial seen during the hold resumes the run at once, the stall records its own evidence (`__panel.lastStall`, one Diagnostics line), and the spent retry budget emits one `stallExhausted` hand-off to a bounded 2/hour reload that continues the same run in both modes (or stops with words that say why). Local gates: 641/641 tests, typecheck 0, dist **692,120 bytes** / `63e88762…`; `release.js --check` stops at `no local tag v3.9.87` by design. Previously **3.9.86 built locally 2026-12-01, not published** (a stuck catch is a recoverable hold: the clock stops while the core scans, a 60 s auto-reload continues the run, and the latch records the card-shape/parse evidence; 616/616 tests, 679,318 bytes / `ada29906…`). Previously **3.9.85 published 2026-12-01** (tag `v3.9.85` → `4fc8b72`; source `08:35:59Z`, mirror `08:36:33Z`, 670,235 bytes / SHA-256 `e6777d03…`; `release.js --check` 0; CI `46607592278` success; fresh-profile check PASS 2026-12-01). The focus mask clears every disconnected component of a merged prompt/frenzy/bait blob, reports `prompt hidden` only after a real clear, refuses dense/world surfaces, and the header update badge is a drag-safe native link. Previously `3.9.84` published 2026-12-01 (tag `v3.9.84` → `4b594f6`; source `03:00:25Z`, mirror `03:00:58Z`, 660,147 bytes / SHA-256 `6acb5ef6…`; `release.js --check` 0 from clean `main`; CI `46565193988` success). The trophy list and viewer are back to the 3.9.82 rendering, the card-first detector/backfill is removed, and the trophy view animates its card height. Previously `3.9.83` published 2026-12-01 (tag `v3.9.83` → `c000e36`, 669,778 bytes / `e6df637c…`). **Fresh-profile installs passed 2026-12-01 (automated `scripts/fresh-profile-check.js`): 3.9.84 from the stable URL and 3.9.83 from its tagged asset, both mounted with 0 guard errors on the sign-in screen.**
- **Current Working Branch**: `trophy-3.9.84` at the 3.9.85 release commit `4fc8b72`; `origin/main` = `4fc8b72`; the publication record commit follows.
- **Git Client**: native Git per checkout: WSL Git in the primary, Windows Git in this worktree (`core.autocrlf=true`).
- **Last Updated**: 2026-12-01
- **Engine Version**: v2.8.0 @ unknown
- **Runtime**: Node v26.13.1 (WSL)

---

## 2. Milestone & Task Progress
- [/] **Milestone 1** — in-game AutoFish panel (session reducer, server records, layout, HUD, guards G1-G7, wake lock + reload resume, install page). Live-verified.
- [/] **Milestone 2** — trustworthy accuracy & seat-aware sessions (fish-attempt oracle, catch ledger, WebGL readback, post-render hook, `__fish.doctor()`, `__fish.exportRun()`, guard/blind diagnostics). Detailed 3.9.6–3.9.31 notes & closed tasks `T1`–`T10`, `Milestone R`, `Milestone 3` archived in `docs/STATE-ARCHIVE.md`.

---

## 3. Active Working Set
- **Target Workspace / Package (if Monorepo)**: standalone repo, no bundler, plain CommonJS + browser globals
- **Active RFC / Spec**: `docs/releases/CHECKLIST.md` is the release gate; prior 3.9.78/3.9.79 specs shipped.
- **Active Task Spec**: `docs/tasks/TASK-2026-12-01-stall-watch-and-recovery.md` (3.9.87 built locally 2026-12-01; cast-stall watching hold + immediate late-prompt resume, stall evidence and copy, one `stallExhausted` hand-off to a bounded reload that continues the run; not published). Prior: `docs/tasks/TASK-2026-12-01-stuck-catch-recovery.md` (3.9.86 built locally 2026-12-01; `result-missing` hold + self-resume, bounded 60 s auto-reload, latch evidence).
- **Key Source Files (released)**: `session.js`, `panel.js`, `types.d.ts`, `tests/panel.test.js`, `tests/session.test.js`, `tests/trophy-ui.test.js`, `tests/trophy-render.test.js`, `build-userscript.js`, `dist/autofish.user.js`, `README.md`, `AUTOFISH.md`, `install.html`, `docs/releases/3.9.79.md`, `docs/releases/CHECKLIST.md`, `docs/reviews/2026-11-29-3.9.79-impeccable-audit.md`, `docs/tasks/TASK-2026-11-29-release-3.9.79.md`, `docs/*`.
- **Release Files (3.9.87, local only)**: `session.js`, `types.d.ts`, `panel.js`, `tests/session.test.js`, `tests/result-missing.test.js`, `tests/panel.test.js`, `tests/simulator.test.js`, `tests/player-block.test.js`, package files, `dist/autofish.user.js` (**692,120 bytes**), `docs/releases/3.9.87.md`, the task record, README, AUTOFISH, this file and `docs/README.md`; no tag, push, PR or publication exists for 3.9.87. Prior release files (3.9.85, published): `autofish.js`, `panel.js`, `session.js`, `src/gift.js`, `src/loop.js`, `scripts/fresh-profile-check.js`, the focus/session/gift/panel tests, `dist/autofish.user.js` (670,235 bytes), tag `v3.9.85` → `4fc8b72`.
- **Verification Commands (Scoped)**: `npm run typecheck`, `node --test`, `node build-userscript.js`, `node scripts/release.js --check`; for capture/overnight work, use the fishserve smoke, overnight report and capture review documented in their files.

---
## 3A. Execution-Control Projection (Optional)
> `docs/tasks/<task-id>.md` is authoritative; escape `|` as `\|` in tables.
- **Task ID**: `TASK-2026-12-01-stall-watch-and-recovery`
- **Task Record**: `docs/tasks/TASK-2026-12-01-stall-watch-and-recovery.md`
- **Ceremony Level**: `3`
- **Specification**: The owner-approved 3.9.87 plan (2026-12-01): make a cast stall a watching hold instead of a stopped core, resume on a prompt or dial seen during the wait, record the stall's own evidence and honest copy, and hand the spent retry budget to one bounded reload that continues the same run; local build, no publication
- **Execution Scope**: `session.js`, `types.d.ts`, `panel.js`, `tests/session.test.js`, `tests/result-missing.test.js`, `tests/panel.test.js`, `tests/simulator.test.js`, `tests/player-block.test.js`, `package.json`, `package-lock.json`, `dist/autofish.user.js`, `docs/releases/3.9.87.md`, `README.md`, `AUTOFISH.md`, this record, `docs/STATE.md` and `docs/README.md`
- **Execution State**: `3.9.87 built locally 2026-12-01: 641/641 tests, typecheck 0, dist 692,120 bytes / 63e88762…; release.js --check exit 1 at no local tag v3.9.87 (expected); no remote action`
- **Mapped `pk:tasks` Status**: `Review`
- **Active Task Pointer**: `TASK-2026-12-01-stall-watch-and-recovery`
- **Owner / Current Actor**: Buffy (Freebuff session); owner release approver
- **Start Time**: `2026-12-01`
- **Current Revision**: local working tree on `trophy-3.9.84`; latest published commit and tag target `4fc8b72` (3.9.85, 670,235 bytes / `e6777d03…`). The 3.9.86 and 3.9.87 builds are uncommitted and unpublished.
- **Next Action**: Owner runs the live BrowserOS neo check on 3.9.87 (force a cast stall, confirm the core keeps watching and a late prompt resumes it, then the spent-budget reload continuing the run), then decides whether to release; no remote action without an explicit go-ahead.

---

## 4. Locked Technical Invariants (Do Not Undo)
Document non-negotiable architectural decisions agreed upon during pairing sessions. Every **actual invariant entry** is a human-approved rule that carries an inline source: a confirmed decision ID (`DECISION-*`) or an explicit pre-existing project policy (`policy:` plus a project-relative path). An entry without one of those two sources is not an invariant.

**Illustrative syntax — not invariant entries.** The fenced lines below show only the required `source:` shape. They are placeholders, not locked or human-approved rules, and must never be copied into a tracker as policy:

```text
<invariant> — source: DECISION-<spec-slug>-<nnn>
<invariant> — source: policy: <project-relative path>
```

A candidate learning, derived PromptKit baseline, or unverified recommendation is never human-approved or locked without one of those sources. Keep it in §4A until the human decision is recorded (`protocols/context-sync.md` §3.1).

A contradiction between a detected project document and a confirmed decision is not a §4 entry: the Intake Record owns those divergence rows (`protocols/discovery-intake.md` §G). A precedence statement about a detected project document belongs in §4 only when a human approved it and it cites its `DIVERGENCE-*` row or policy path; an unsupported override claim stays out of the tracker.

**Empty state — not an invariant entry.** Until a pairing session locks a real decision, leave §4 without entry bullets; keep only this guidance and never pre-fill an entry.

---

## 4A. Candidate Learnings (Unpromoted)

Staging area for rules observed during sessions but not yet approved as invariants. Entries here are **never pre-filled** and are non-authoritative: agents must not treat them as policy, quote them as invariants, or copy them into project guardrails. Promotion requires a recorded human decision (`approved` / `rejected` / `deferred`) with approver, date, evidence reference, and destination (see `protocols/context-sync.md` §3.1).

| Date | Proposed Rule | Source / Evidence | Scope | Status | Human Decision (approver, date, destination) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| not tracked | not tracked | not tracked | not tracked | not tracked | not tracked |

---

## 5. Known Blockers, Risks & Open Questions
- **Blockers**: none open.
- **Architectural Questions**: none open.
- **Open questions**: field-only live catches and long-run budget edges remain open; the accepted boundaries and synthetic coverage are recorded in the task record.
- **Technical Debt & Risks**: user-account automation risk; unmeasured Gecko frame budget; `main` is checked out in both trees; fishserve/dashboard ports can differ by checkout, so verify the capture address before a live pass.

---

## 6. Recent Architectural Decisions (ADR Log)
Older decisions (2026-10-27–2026-11-17) are archived in `docs/STATE-ARCHIVE.md`; the 2026-11-17/18 rows below are compact pointers to their archived full records.

| Date | Title & Scope | Decision Summary | ADR File |
| :--- | :--- | :--- | :--- |
| 2026-11-17 | Focus session hold | Focus pauses the run with a named reason, draws nothing, and releases only when the session ends or the toggle clears; prompt hiding was withdrawn after three attempts. `focusPref` stores the setting, not the live hold; a focus tick takes over a guard pause. | `AUTOFISH.md` 3.9.38-3.9.40; `docs/STATE-ARCHIVE.md` |
| 2026-11-18 | Unknown worklist | `__fish.log().worklist` classifies the cumulative unknown map at read time (`resolved`/`fragment`/`nonFish`/`open`); display aliases cover Pharaoh Cuttlefish and Golden Canny; released v3.9.49. | `AUTOFISH.md` 2026-11-18; `docs/STATE-ARCHIVE.md` |

---

## 7. Next Immediate Actions (Queued)
1. Rerun convenient long-run checks: Flow overnight soak, local-midnight cap behavior, and Gecko frame budget only before changing scan throttles.
2. Field watches: anywhere-prompt false positives at untested sizes, and the v3.9.74 fullscreen smoke test.
3. Missions-bot remains signed off; live claim action is still open after the auto-grant observation, and Cozier status remains unanswered in the D1 record.

---

## 8. Session Continuity Log
Compact record of pairing sessions (older rows archived in `docs/STATE-ARCHIVE.md`):
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->

| Date | Engineer / Agent | Milestone / Focus | Key Changes & Artifacts |
| :--- | :--- | :--- | :--- |
| 2026-11-29 | Buffy (Freebuff session, pk:ship) | 3.9.79/3.9.82 publication + fresh-profile verification | 3.9.79: tag `c3b31c0`, 628,140 bytes / `d49ba1c3…`, CI `46238845461`; 3.9.82: tag `29e727e`, 646,519 bytes / `f0a9af6b…`, CI `46313991575`; both `release.js --check` 0 and fresh-profile install/panel passed (sign-in scope). Full rows archived in `docs/STATE-ARCHIVE.md`. | `docs/releases/3.9.79.md`; `docs/releases/3.9.82.md`; `docs/STATE-ARCHIVE.md` |
| 2026-11-29 | Buffy (Freebuff session) | PromptKit issue-set review & STATE archival | Cross-linked #829–#832; archived completed §8/§9 history. | `docs/STATE.md`; `docs/STATE-ARCHIVE.md` |
| 2026-11-30 | Buffy (Freebuff session) | Live-feedback candidate + live/DOM proof | Implemented the gift/Secret/trophy/Flow/chime/trophy-row plan; 591/591 tests, dist 661,843 bytes / `55842068…`; live 400×700 4/4 and headless DOM 4/4. Details in task record. | task record |
| 2026-11-30 | Buffy (Freebuff session) | Live chime audition + master/tier control pass | Seven profiles auditioned at 96 kHz (305–824 ms in that run; Shiny 303 ms later; peaks 0.054–0.097; no clipping); real master + seven chips saved off/on and each played its signature; Legendary-off catch 0 ms; restored all-on, reread after remount; 35 cards. Full measurements in task record §9. | `docs/tasks/TASK-2026-11-30-live-feedback.md`; `docs/STATE.md` |
| 2026-11-30 | Buffy (Freebuff session) | Owner hold: pixel card-detection fix + live re-verification | Owner held merge after audit showed the old Walrus “0 px” claim was false. Added `cardRectFromPixels` in `src/timing.js` and PNG-pixel backfill in `panel.js`; pad 8, persisted `cardRectFromImage/cardRectPad`, card aspect `(fw*output.w)/(fh*output.h)`. Final dist 669,778 bytes / `ac971ba9…`; standard-height viewers with visible overflow for Walrus (256×284.859 frame), Cthulhu (328×358.547) and backfilled Moon Jellyfish; nav/dock/meta above the art, real previous click passed. Merge held. | `docs/tasks/TASK-2026-11-30-live-feedback.md`; `docs/STATE.md` |
| 2026-11-30 | Buffy (Freebuff session, pk:ship) | PromptKit 2.8.0 upgrade & worktree seed | Adopted the compacted STATE/archive pair (`77e7c77`); doctor/typecheck 0; 572/572 tests. | `PROMPTKIT.md`; `docs/STATE.md` |
| 2026-11-30 | Buffy (Freebuff session, pk:ship) | 3.9.83 release cut (local) | Owner replied **“Cut 3.9.83.”** Version/docs bumped; rebuilt 669,778 bytes / `e6df637c…`; no remote action. | `docs/releases/3.9.83.md`; task record |
| 2026-12-01 | Buffy (Freebuff session, pk:ship) | 3.9.83 pin recovery + CI validation | Old pin `3c4ed94` failed exact-SHA CI on missing `jsdom`; CI-only `c000e36` validated by PR CI `46546848059`; `origin/main` fast-forwarded append-only `3c4ed94..c000e36`; `main` CI `46547202444` green; release bytes unchanged; no tag/release. | `docs/releases/3.9.83-runbook.md`; task record |
| 2026-12-01 | Buffy (Freebuff session) | 3.9.84: trophy view restored + motion | Reverted the 3.9.83 card-first display (list thumbs and viewer are the 3.9.82 whole-capture rendering again; `cardRect` detector/backfill removed) and added a measured card-height transition for opening/closing Trophy cards plus shared paint transitions. Local build only; no tag or release. Evidence: 593/593 tests, typecheck 0, docs/fishserve 29/29, harness measured 833→509 px on open and 509→829 px on close. | `docs/tasks/TASK-2026-12-01-trophy-view-restore.md`; `docs/releases/3.9.84.md` |
| 2026-12-01 | Buffy (Freebuff session, pk:ship) | 3.9.83 tag + source/mirror publication | Tag `v3.9.83` → `c000e36`; source published `00:58:02Z`, mirror `01:15:37Z`, both 669,778 bytes / `e6df637c…`; vault note + `TRAILER_EXEMPT` landed on `origin/main` as `96d1bba`; `release.js --check` 0 from clean `main`; automated stable-URL fetch/static proof passed; interactive fresh-profile install pending (owner manual step). | `docs/releases/3.9.83.md`; `docs/releases/CHECKLIST.md`; task record |
| 2026-12-01 | Buffy (Freebuff session, pk:ship) | 3.9.84 tag + source/mirror publication | Fast-forwarded `main` `99b27e2..4b594f6`; CI `46565193988` success at the exact SHA; tag `v3.9.84` → `4b594f6`; source release `03:00:25Z`, mirror `03:00:58Z`, both 660,147 bytes / `6acb5ef6…`; `releases/latest` resolves to `v3.9.84`; `release.js --check` exit 0; interactive fresh-profile install pending (owner manual step). | `docs/releases/3.9.84.md`; `docs/releases/CHECKLIST.md`; task record |
| 2026-12-01 | Buffy (Freebuff session) | Reusable fresh-profile check + 3.9.83/3.9.84 evidence | Added `scripts/fresh-profile-check.js`: provisions Chrome for Testing `158.0.8127.88` and Tampermonkey `5.5.1` in a temporary profile, enables Chrome's **Allow User Scripts**, installs a URL, and fails unless `__fish.version`, `__panel.mounted`, `__panel.guard()` and the panel box agree. Ran it for 3.9.84 (stable URL: 3.9.84, mounted, 0 guard errors, 266 × 487 px) and 3.9.83 (tagged asset: 3.9.83, mounted, 0 guard errors, 266 × 487 px); both sign-in screen. `tsc --noEmit` 0. | `scripts/fresh-profile-check.js`; `types.d.ts`; release docs; `docs/STATE.md` |
| 2026-12-01 | Buffy (Freebuff session, pk:ship) | 3.9.85 release prepared | Version/header/core 3.9.85; rebuilt `dist/autofish.user.js` at 670,235 bytes; 605/605 tests, typecheck 0, docs green, dist freshness clean; release note, L3 task record, checklist and version copy written. No remote action yet. | `docs/releases/3.9.85.md`; `docs/tasks/TASK-2026-12-01-focus-mask.md`; `docs/STATE.md` |
| 2026-12-01 | Buffy (Freebuff session, pk:ship) | 3.9.85 tag + source/mirror publication | Fast-forwarded `main` `898f4c9..4fc8b72`; CI `46607592278` success at the exact SHA; tag `v3.9.85` → `4fc8b72`; source release `08:35:59Z`, mirror `08:36:33Z`, both 670,235 bytes / `e6777d03…`; `releases/latest` resolves to `v3.9.85`; `release.js --check` exit 0; fresh-profile check PASS (3.9.85, mounted, 0 guard errors, 266 × 487 px). | `docs/releases/3.9.85.md`; `docs/releases/CHECKLIST.md`; task record |
| 2026-12-01 | Buffy (Freebuff session) | 3.9.86: stuck catch becomes a recoverable hold | `result-missing` now holds casts with the core still scanning instead of pausing it, resumes the run when the late result arrives, stops after 10 min, auto-reloads once after 60 s (2/h, new default-on guard) and continues the same run in both modes; the heartbeat carries `todayMs`; the latch records `parseWhy`/`shapeWhy`/`cardFrac`/`sinceCardMs`/`sincePromptMs` and the panel prints one last-hold line. Version/core 3.9.86, 616/616 tests, typecheck 0, dist 679,318 bytes / `ada29906…`; no remote action. | `docs/releases/3.9.86.md`; `docs/tasks/TASK-2026-12-01-stuck-catch-recovery.md`; `docs/STATE.md` |
| 2026-12-01 | Buffy (Freebuff session) | 3.9.87: the cast stall keeps watching and explains itself | A friend's 3.9.85 report paused on `cast-stall` with a `REEL!` prompt on screen and then stopped. The stall now holds the casts with the core scanning (never `pauseCore`), a prompt or dial seen during the wait resumes at once, `lastStall` records the silence/seat/profile/press/parse facts (`__panel.lastStall`, diagnostics export, one line), the spent retry budget emits one `stallExhausted` hand-off to the bounded 2/hour reload with `autoReloadWhy: 'cast-stall'` (or stops with the honest copy), and the banner/last-stop read in words. Version/core 3.9.87, 641/641 tests, typecheck 0, dist 692,120 bytes / `63e88762…`; no remote action. | `docs/releases/3.9.87.md`; `docs/tasks/TASK-2026-12-01-stall-watch-and-recovery.md`; `docs/STATE.md` |

---

## 9. Session Spend Ledger
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->

| Session | Turns | Measured in/out | Estimated context payload | Note |
| :--- | :--- | :--- | :--- | :--- |
| 2026-11-29 (issue-set review & archival) | ~8 | host telemetry unavailable | not measured | verification=doctor green |
| 2026-11-30 (PromptKit 2.8.0 upgrade & worktree seed) | ~14 | host telemetry unavailable | not measured | duration=not tracked; repairs=1 (canonical projection headers added to the closed 3.9.82 Task Record); interventions=1 (plan approval for the outside-checkout update); verification=`check-doctor.sh` exit 0 in both checkouts, `npm run typecheck` exit 0, `node --test` 572/572; outcome=accepted |
| 2026-11-30 (live-feedback candidate + DOM proof) | ~55 | host telemetry unavailable | not measured | duration=not tracked; repairs=not tracked (stale gift/Flow/trophy expectations, dark-card fixture below the new gate, cross-realm test comparisons, missing `cardInkMetrics` import, nullable lightbox frame, stale `Download` label, dist freshness, Flow `aria-pressed` wiring, jsdom IDB backfill fixture, CSSOM `background-clip` default, card-rect percentage factor, and the audit fixes: foreign-Open proof, 1.5 s prompt→Open gap, thumbnail aspect, anywhere-prompt box gate, accordion-open proof, stage-aware lightbox frame, inherited Flow transition/press scale, chip ellipsis, measured-stage branch and 400px padding math); interventions=0; verification=`npm run typecheck` exit 0, `node --test` 591/591, focused 193/193, headless 4/4, build exit 0; outcome=review-ready |
| 2026-11-30 (live in-game verification + local commit) | ~5 | host telemetry unavailable | not measured | duration=not tracked; repairs=1 (selected-dot Halloween chip wrapped at 6 px side padding; fixed to 4 px); interventions=0; verification=BrowserOS neo live pass 4/4 at 400x700, `node --test` 591/591, typecheck exit 0, dist 661,843 bytes / sha256 `55842068…`; outcome=accepted (local commit, merge pending) |
| 2026-11-30 (live chime audition + master/tier controls) | ~15 | host telemetry unavailable | not measured | duration=not tracked; repairs=0 source; interventions=0; verification=seven live previews 7/7 (303–824 ms across both passes, no clipping), real master + seven chips 8/8, Legendary-off catch 0 ms, fresh-remount restore all on, settings restored; outcome=accepted |
| 2026-11-30 (owner hold: pixel card detection fix) | ~12 | host telemetry unavailable | not measured | duration=not tracked; repairs=4 (legacy frame aspect chosen from stale source; image top offset assumed card filled the frame; 4 px pad trimmed the real rounded frame; re-detect needed a pad-version marker); interventions=1 (owner chose hold/fix); verification=`node --test` 596/596, focused 108/108, typecheck 0, docs 4/4, doctor 0, dist 669,778 bytes / `ac971ba9…`, live Walrus list card edges mapped, standard-height viewers with overflowing art, no-metadata backfill passed, previous-nav pointer click passed; outcome=held-for-review |
| 2026-11-30 (3.9.83 release cut) | ~4 | host telemetry unavailable | not measured | duration=not tracked; repairs=0 source; interventions=1 (owner chose **Cut 3.9.83**); verification=version 3.9.83, release build 669,778 bytes / `e6df637c…`, 596/596 tests, typecheck 0, docs 4/4, doctor 0; no remote action; outcome=release-cut-local |
| 2026-12-01 (3.9.83 pin recovery) | ~6 | host telemetry unavailable | not measured | duration=not tracked; repairs=1 (CI test job now installs dev dependencies); interventions=1 (owner approved pin move to `c000e36`); verification=PR CI `46546848059` success, `main` CI `46547202444` success, release asset 669,778 bytes / `e6df637c…` unchanged, docs 4/4, doctor 0; outcome=approved-pin-ready |
| 2026-12-01 (3.9.84 publication) | ~6 | host telemetry unavailable | not measured | duration=not tracked; repairs=0 source; interventions=1 (owner approved **push, tag and release now**); verification=CI `46565193988` success, `release.js --check` 0, both assets 660,147 bytes / `6acb5ef6…`, docs 4/4; outcome=published |
| 2026-12-01 (3.9.85 release) | ~4 | host telemetry unavailable | not measured | duration=not tracked; repairs=0 source; interventions=0 (owner approved the ship plan); verification=version/header/core 3.9.85, 605/605 tests, typecheck 0, docs green, dist 670,235 bytes / freshness clean; outcome=prepared-pending-publication |
| 2026-12-01 (3.9.85 publication) | ~4 | host telemetry unavailable | not measured | duration=not tracked; repairs=0 source; interventions=0; verification=CI `46607592278` success, `release.js --check` 0, both assets 670,235 bytes / `e6777d03…`, fresh-profile check PASS (3.9.85, mounted, 0 guard errors); outcome=published |
| 2026-12-01 (3.9.86 stuck-catch recovery) | ~10 | host telemetry unavailable | not measured | duration=not tracked; repairs=multiple source (ambiguous-anchor rejections, harness helpers, stale pins, the savePrefs default, and the audit fixes: hold-only copy predicate, dead cap check, timestamp-based grace, mode restore, one accessor); interventions=0 (owner approved the plan); verification=version/core 3.9.86, 616/616 tests, typecheck 0, dist 679,318 bytes / `ada29906…`, `git diff --check` clean, `release.js --check` exit 1 at no local tag (expected); live BrowserOS check owed; outcome=review-ready |
| 2026-12-01 (3.9.87 cast-stall hold) | ~14 | host telemetry unavailable | not measured | duration=not tracked; repairs=several source (hold-family anchors, the reversed fresh-prompt rule, the one-shot hand-off guard, the panel harness state, stale source pins); interventions=0 (owner approved the plan); verification=version/core 3.9.87, 641/641 tests, typecheck 0, dist 692,120 bytes / `63e88762…`, `git diff --check` clean, `release.js --check` exit 1 at no local tag (expected); live BrowserOS check owed; outcome=review-ready |

- **Running total**: `not measured` on current session (host telemetry unavailable); 128k–240k heuristic context payload preserved on the 2026-11-22 historical row. Refreshed by `pk:checkpoint`; one row per real work session.
- **Note evidence**: use `duration=<value>; repairs=<count or not tracked>; interventions=<count or not tracked>; verification=<result or not tracked>; outcome=<accepted | rejected | incomplete | blocked | not tracked>`. Never infer `0`, `passed`, or `accepted` from missing evidence.
- **Evidence boundary**: this ledger is operational telemetry, not CPAC benchmark evidence. Heuristic context payload is not provider billing telemetry or actual spend; avoided rework remains `not measured` without comparative evidence. Preserve historical rows and the five-column shape without silent backfill.
