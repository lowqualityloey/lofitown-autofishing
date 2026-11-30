# Project State & Living Execution Tracker

<!-- Bounded projection: respect `state-guard:` thresholds in `PROMPTKIT.md`; `pk:checkpoint` archives completed history to `docs/STATE-ARCHIVE.md`. -->
## 1. Executive Summary & Current Position
- **Project Name**: lofitown-autofishing (autofish 3.9.82 - trophy audit clarity; 3.9.81 typing/paused)
- **Current Milestone**: M2 active; M1/M3 closed.
- **Overall Status**: ACTIVE - v3.9.82 published 2026-11-29 (tag `29e727e`); 3.9.83 live-feedback candidate **live-verified in lofi.town at 400x700 and committed locally** on `fix/live-feedback-3.9.83` (591/591 tests; headless DOM harness 4/4; live pass 4/4; seven-chime audition 7/7; live master/tier controls 8/8; original all-on chime settings restored); fresh-profile and 3.9.75/3.9.79 -> 3.9.82 update path passed; merge review pending. See `releases/3.9.82.md` and `tasks/TASK-2026-11-30-live-feedback.md`.
- **Current Working Branch**: `main` in the WSL primary; this Windows worktree is on `fix/live-feedback-3.9.83` (base `77e7c77`, live-verified local commit; not pushed).
- **Git Client**: use each checkout's native Git: WSL Git in the primary (`wsl.exe -d Ubuntu --exec git -C /home/heyloey/personal/lofitown-autofishing <cmd>`); native Windows Git in a Windows worktree (the Windows Git client's `core.autocrlf=true`; WSL Git cannot resolve the UNC gitdir).
- **Last Updated**: 2026-11-30
- **Engine Version**: v2.8.0 @ unknown
- **Runtime**: Node v26.13.1 (WSL)

---

## 2. Milestone & Task Progress
- [/] **Milestone 1** — in-game AutoFish panel (session reducer, server records, layout, HUD, guards G1-G7, wake lock + reload resume, install page). Live-verified.
- [/] **Milestone 2** — trustworthy accuracy & seat-aware sessions (fish-attempt oracle, catch ledger, WebGL readback, post-render hook, `__fish.doctor()`, `__fish.exportRun()`, guard/blind diagnostics). Detailed 3.9.6–3.9.31 notes & closed tasks `T1`–`T10`, `Milestone R`, `Milestone 3` archived in `docs/STATE-ARCHIVE.md`.

---

## 3. Active Working Set
- **Target Workspace / Package (if Monorepo)**: standalone repo, no bundler, plain CommonJS + browser globals
- **Active RFC / Spec**: `docs/specs/2026-11-29-3.9.79-focus-hide-trophy-dock.md` (owner-approved 3.9.79 plan; released in v3.9.79). `docs/releases/CHECKLIST.md` is the release gate; closed release `TASK-2026-11-29-release-3.9.78` and `PLAN-trophy-alerts-dashboard` remain implemented & verified.
- **Active Task Spec**: `docs/tasks/TASK-2026-11-30-live-feedback.md` (Level 2 live-feedback candidate; implementation complete with headless DOM/CSSOM proof, live in-game pass and live chime controls, committed locally, merge review pending)
- **Key Source Files (released)**: `session.js`, `panel.js`, `types.d.ts`, `tests/panel.test.js`, `tests/session.test.js`, `tests/trophy-ui.test.js`, `tests/trophy-render.test.js`, `build-userscript.js`, `dist/autofish.user.js`, `README.md`, `AUTOFISH.md`, `install.html`, `docs/releases/3.9.79.md`, `docs/releases/CHECKLIST.md`, `docs/reviews/2026-11-29-3.9.79-impeccable-audit.md`, `docs/tasks/TASK-2026-11-29-release-3.9.79.md`, `docs/*`.
- **Candidate Files (committed locally, not pushed)**: `src/gift.js`, `autofish.js`, `panel.js`, `types.d.ts`, `tests/gift.test.js`, `tests/timing.test.js`, `tests/trophy-render.test.js`, `tests/trophy-ui.test.js`, `tests/panel.test.js`, `tests/panel-render.test.js`, `package.json`, `package-lock.json`, `dist/autofish.user.js`, `docs/tasks/TASK-2026-11-30-live-feedback.md`, `docs/STATE.md`, `docs/README.md`.
- **Verification Commands (Scoped)**:
  - Typecheck: `npm run typecheck` (`tsc --noEmit` via `typescript@7.0.2`, `checkJs: true`, `strictNullChecks: true`; `devDependencies` only)
  - Unit Tests: `node --test` (never `node --test tests/` — fails on Node v24.22.1)
  - Build: `node build-userscript.js`; a test fails when the committed `dist/` is stale
  - Release mirror: `node scripts/release.js --check` after every tag — verifies both release assets
    against the tagged build and fetches the public URL anonymously
  - Server smoke: `FISHSERVE_PORT=8741 node fishserve.js` then `curl -s localhost:8741/recent?n=1`
  - Overnight report: `node scripts/overnight-report.js` (12 h ending at the newest snapshot; `## Coverage`; exit 1 when truncated)
  - Capture live check: start fishserve, enable Overnight capture, confirm the first POST, then read the live review (`docs/reviews/2026-11-18-capture-address-live.md`)

---
## 3A. Execution-Control Projection (Optional)
> `docs/tasks/<task-id>.md` is authoritative; escape `|` as `\|` in tables.
- **Task ID**: `TASK-2026-11-30-live-feedback`
- **Task Record**: `docs/tasks/TASK-2026-11-30-live-feedback.md`
- **Ceremony Level**: `2`
- **Specification**: owner-approved 2026-11-30 live-feedback plan (gift open/claim, Secret capture, card-first trophy display, static Flow pill, event-bell chimes and tier chips, labeled trophy row)
- **Execution Scope**: `src/gift.js`, `autofish.js`, `panel.js`, `types.d.ts`, the focused implementation test files plus `tests/panel-render.test.js`, `package.json`, `package-lock.json`, `dist/autofish.user.js`, the task record, this STATE update and `docs/README.md`
- **Execution State**: `implementation complete, DOM/CSSOM-verified and live-verified in lofi.town at 400x700; committed locally on fix/live-feedback-3.9.83; 591/591 tests, headless DOM harness 4/4, live pass 4/4, seven-chime audition 7/7, master/tier controls 8/8, typecheck 0; merge review pending`
- **Mapped `pk:tasks` Status**: `Review`
- **Active Task Pointer**: `TASK-2026-11-30-live-feedback`
- **Owner / Current Actor**: Buffy (Freebuff session); owner reviewer
- **Start Time**: `2026-11-30`
- **Current Revision**: `fix/live-feedback-3.9.83` from `77e7c77`; package/core remain `3.9.82` (no version bump in this task)
- **Next Action**: Owner reviews the live-verified local commit and decides whether to merge; all six boundaries in the task record's **Remaining before merge** remain, led by the live gift box and next Secret/event catch. Do not push, tag, release or publish from this task. Chime audition, master/tier controls and restored settings are live-verified.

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
- **Blockers**:
  - none open. Gap 2 was closed live on 2026-11-29: a fixed-build Flow run restored
    `carriedMs:109623` / `catchCount:2` (base 2) and the original `startedAt`, then a post-Continue
    catch took the panel to 3; the visible meter read `Timer4 min flow` / `catches3`, and the next
    heartbeat held `fishingMs:219214` / `catchCount:3`. The old-build failure (`startedAt
    1795930612888`, `catchCount:0` after Continue) and the earlier portable-seat blocker
    (`startedAt 1795933819028`) remain historical evidence, not open gaps.
- **Architectural Questions**:
  - none open — placement, history storage, pause semantics and the clock-window meaning were settled
    in the approved spec.
- **Open questions**:
  - The 30-minute seat cap, the clock-window stop and the daily-cap stop have never fired in the
    field; only an overnight run shows what they cost when they do.
  - The whole-surface prompt scan's false-positive rate against other white UI (name tags, chat
    bubbles) is unmeasured at window sizes nobody has run.
  - The gift gate's canvas signature, Open→Claim loop, three-action cap and box-sprite fallback
    were exercised against synthetic fixtures and the attached screenshots, never a live box. The
    live prompt's real scale/clickability, the real Open control's acceptance, the claim control's
    acceptance and whether a box always spawns within reach remain unmeasured.
  - The jsdom harness and the 2026-11-30 BrowserOS neo live pass now cover real DOM wiring, CSSOM,
    live 264 px chip text layout (all one line), Trophy focus, decoded image geometry and the 400 px
    stage budget (256 px between navs). A visual screenshot review of the in-game compositor was not
    taken; the live measurements above replace the earlier pixel/geometry unknowns.
  - The relaxed Secret/event cream gate, its one bounded retry and the species-art fallback are
    synthetic-test verified; the next live Secret/event catch remains unmeasured. The current Black
    Seadevil record should now show its species sprite through the test-backed missing-blob fallback;
    it was not opened live in this pass.
  - The live chime pass auditioned all seven profiles, exercised the real master and every tier chip,
    confirmed each on-selection saved and played its signature, and restored the original all-on
    settings. The master-on confirmation preview intentionally plays Legendary even when that tier is
    deselected; actual catches remain tier-gated (synthetic `__fish.onCatch` with Legendary off was
    silent). An organic catch with a tier disabled and a subjective ear check remain owner-facing.
- **Technical Debt & Risks**:
  - **Zen frame budget unmeasured.** Every timing figure in AUTOFISH.md from 3.8.2 on is Chromium. A
    Gecko readback is not a Chromium one; measure with `__fish.perf()` before changing a throttle.
  - **Port collision.** 8731 was free on 2026-11-18, but a stale fishserve can still hold it; the
    browser talks to whatever listens there, not to the WSL instance. Probe
    `curl -s localhost:8731/overnight.js` and use `FISHSERVE_PORT=8741` (or stop the old process) if
    it answers old code. The panel derives its API origin from the stored capture address, so any
    port works.
  - **Stale worktree index.** `main` is also checked out in the WSL worktree at
    `//wsl.localhost/Ubuntu/home/heyloey/personal/lofitown-autofishing`. Merge commits made from the
    Windows worktree move the ref but not that tree, so it reads a large diff until a
    `git reset --hard` is run there; the Windows worktree is the one that writes. (The `heyloey` CLI
    lives only on the WSL side - run milestone writes through `wsl.exe -e bash -lc '...'`.)
  - **Dashboard override is systemd config, not repo config.** The live 8731 unit reads this
    worktree's dashboard via `~/.config/systemd/user/fishserve.service.d/dashboard-worktree.conf`
    (WSL user `heyloey`):
    `Environment=FISHSERVE_DASHBOARD=/mnt/c/Users/jonel/.freebuff/worktrees/c8d892c2/lofitown-autofishing/dashboard.html`.
    `/dashboard` is resolved per request and falls back to the sibling `dashboard.html` when the
    override is missing. The fallback is labelled `X-Fishserve-Dashboard: fallback` and carries an
    amber banner naming the missing path; a healthy page is byte-identical and labelled `override`
    (`local` when no drop-in is set). Recreating the unit without the drop-in silently serves the
    local copy as `local`, so recreate the drop-in too, then check
    `systemctl --user show fishserve -p Environment` and
    `curl -sD - -o /dev/null http://127.0.0.1:8731/dashboard`.
  - **Ban risk** sits entirely with the user's account; the bot does client-side input only and
    refuses to run while the tab is not visible.

---

## 6. Recent Architectural Decisions (ADR Log)
Older decisions (2026-10-27–2026-11-17) are archived in `docs/STATE-ARCHIVE.md`.

| Date | Title & Scope | Decision Summary | ADR File |
| :--- | :--- | :--- | :--- |
| 2026-11-17 | Focus session hold | A focus session pauses the run instead of hiding anything: `focus` is a session pause reason with no retry, released only by the session ending or the toggle, and it draws nothing over the game. Hiding the CAST!/REEL! prompt was withdrawn after three attempts (3.9.34-3.9.37): it is painted into the game's canvas, the reachable Pixi Graphics is only a hit area (hiding its 85-child container changed zero pixels), the blur cover looked worse than the bubble, and the CSS clip could not be verified. The toggle is therefore named "Pause in focus sessions" and the prompt stays visible. Two defects the live measurement found are fixed: `savePrefs` stores the setting (`focusPref`), never the live hold, because a session-driven release switched the setting off for good; and a focus tick takes the pause over from a guard so that guard's retry cannot fish for a tick mid-session. | `AUTOFISH.md` 3.9.38-3.9.40; `tests/panel.test.js`; `tests/session.test.js` |
| 2026-11-18 | Unknown worklist | The ledger's `unknown` map is cumulative - a name the catalogue later learns keeps its old catch count - so the live ledger's 38 names / 356 catches read as one unresolved pile when only one name was a gap. `__fish.log().worklist` now classifies every name at read time against the current catalogue: `resolved` (`speciesInfo` knows it; Shiny/Golden variants count), `fragment` (whole-word prefix or suffix of a catalogue or display name), `nonFish` (explicit item/quality text) or `open`, with per-kind catch counts, `n`/`last` per entry and the known-name candidates for a fragment. Derived only inside `log()`; the ledger is never migrated, renamed or backfilled, so history stays what the older builds wrote. The game prints two names its fish table does not store: `Pharaoh Cuttlefish` is the Epic `Pharooh Cuddlefish` (1-10 kg, 140 gold) and `Golden Canny` is a special `Pink Canny` (Legendary, 50-300 kg, 60 gold). Both are display aliases in `speciesInfo()`, kept out of `SPECIES` so the table stays 232 rows. Live: 22/270 resolved, 12/79 fragments, 4/7 non-fish, 0 open - `Pharaoh`'s 24 catches are fragments of its display name - and the tooltip prints `no open gaps - all 38 historical unknown names are resolved, fragments or non-fish`. Released as `v3.9.49` (commit `de34fd9`, merge `64deb80`), source and public mirror identical at 366,910 bytes / sha256 `820c91061e41`, `release.js --check` green. | `AUTOFISH.md` 2026-11-18 the unknown worklist; `tests/catchlog.test.js` |

---

## 7. Next Immediate Actions (Queued)
1. **Monitor `v3.9.65` overnight soak.** Confirm `overnight-report.js` coverage cleanly after an unattended Flow night. (Status 2026-11-28: the soak was observed live during the D2 smoke — 94 catches today, 20 capture posts saved — then cleared/paused with owner approval; fishing left IDLE. Re-run when convenient.)
2. **Field-run across local midnight.** Verify that only the post-midnight share spends the new day's cap (`Timed` mode) and that `Flow` mode runs smoothly across rollover.
3. **Measure the Zen frame budget.** Use `__fish.perf()` on Gecko before changing any scan throttle.
4. **Watch the for-anywhere prompt scan** for false positives on other white UI (name tags, chat bubbles) at untested window sizes.
5. **Run the `v3.9.74` live in-game smoke test** on fullscreen viewports and verify intact postage stamps, bottom-safe accordion HUD, and Lightbox navigation/metadata pill.
6. **Missions-bot follow-up (`TASK-2026-11-28-daily-missions-scoping`, signed off 2026-11-28 - D1 then D2).** M0 spike done (A1-A4 resolved; daily reset ≈08:00 UTC read from the DOM countdown, decoupled from local midnight); D1 implemented and signed off as `TASK-2026-11-28-missions-awareness-d1`; D2 auto-claim awareness/handling implemented under a fresh owner go as `TASK-2026-11-28-missions-claim-d2` (L2 Lite, `preset: solo-fast`): pure exact-match claim planner, opt-in (default off) guarded claim pass with HARD-1 stand-downs (focus session, Cozier upsell), additive panel/dashboard/capture claim state - signed off and committed locally 2026-11-28 (owner reply 'sign-off D2 commit'). A read-only live smoke passed 2026-11-28 (L1, §8); a live claim-action observation remains open (the game showed 0 claim controls — auto-grant). The Cozier focus-fishing paywall stays a hard constraint (detect + report, never bypass); the owner's Cozy/Cozier status and post-spike panel-restart fact remain unknown (recorded as unanswered in the D1 record).

---

## 8. Session Continuity Log
Compact record of pairing sessions (older rows archived in `docs/STATE-ARCHIVE.md`):
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->

| Date | Engineer / Agent | Milestone / Focus | Key Changes & Artifacts |
| :--- | :--- | :--- | :--- |
| 2026-11-29 | Buffy (Freebuff session, pk:ship) | 3.9.79 publication and fresh-profile verification | Tag `v3.9.79` → `c3b31c0`; source published `2026-11-29T07:37:51Z`, mirror `2026-11-29T07:38:05Z`; both 628,140 bytes / sha256 `d49ba1c3…`; CI `46238845461` success; `release.js --check` exit `0`. Fresh isolated Chrome for Testing `158.0.8127.88` / Tampermonkey `5.5.1`: stable URL install through Utilities, dashboard `3.9.79 / 628 KB`, sign-in panel mounted at 266 × 472.875 px, header/`__fish.version` 3.9.79, 0 tick errors; focus toggle status fallback honest for no UI surface (actual hiding not re-run), all seven chime tiers disabled with master off, and `betta` in trophy search leaked zero document/window key events. Sign-in scope only; no defect, no re-cut. | `README.md`; `docs/README.md`; `docs/STATE.md`; `docs/releases/3.9.79.md`; `docs/releases/CHECKLIST.md`; `docs/tasks/TASK-2026-11-29-release-3.9.79.md` |
| 2026-11-29 | Buffy (Freebuff session, pk:ship) | 3.9.82 publication and fresh-profile verification | Owner approved end-to-end release execution. Release commit `29e727e` with `HeyLoey-Milestone`; push `83d3a73..29e727e` (fast-forward); CI `46313991575` success; tag `v3.9.82` → `29e727e`; source published `2026-11-29T21:46:56Z`, mirror `2026-11-29T21:47:26Z`; both 646,519 bytes / sha256 `f0a9af6b…`; `release.js --check` exit `0`. Fresh isolated Chrome for Testing `158.0.8127.88` / Tampermonkey `5.5.1` with Allow user scripts: stable-URL install showed 3.9.82 and the stable `@downloadURL`/`@updateURL`; dashboard `3.9.82 / 646 KB`; sign-in panel 266 × 428, header AutoFish v3.9.82, `__fish.version` 3.9.82, 0 tick errors; empty trophy viewer showed the 24h-from-catch heading, trophy-only scope, `0/40 saved · cards expire 24h after catch`, no `to clean`, Clean disabled. Sign-in scope only; browser/profile cleaned up. | `README.md`; `docs/README.md`; `docs/STATE.md`; `docs/releases/3.9.82.md`; `docs/releases/CHECKLIST.md`; `docs/tasks/TASK-2026-11-29-release-3.9.82.md` |
| 2026-11-29 | Buffy (Freebuff session) | PromptKit issue-set review & STATE archival | Added cross-links for #829–#832; archived completed §8/§9 history to restore the state guard. | docs/STATE.md; docs/STATE-ARCHIVE.md |
| 2026-11-30 | Buffy (Freebuff session, pk:auto) | Live-feedback candidate: gift Open/Claim, Secret capture, card-first trophy, static Flow, event bells, trophy row | Implemented the approved plan on `fix/live-feedback-3.9.83` from `77e7c77`; no commit/push/tag/release. Gift now opens an exact Open control then claims the Town Key in one three-action loop (1.5 s apart) with one bounded box-sprite fallback and richer `__fish.giftProbe()` diagnostics. Secret/event rarities relax only the cream gate to `.02` with one 180 ms retry and logged ink metrics; any missing blob now shows species art. `captureMeta.cardRect` gives the list and lightbox a clipped card-first frame while Full art downloads the whole PNG. Flow is a static glass text pill; Halloween/Christmas have bell partials; tier chips are 3-column neutral glass with full labels; Trophy cards is a labeled full-width row above Catch history; the gift banner title carries dialog controls, prompt rect and box point. 591/591 tests, typecheck 0, dist rebuilt. In that pass the live gift, next Secret catch and audio audition were not run; the audio audition and live panel/tier passes were completed later on 2026-11-30, while the live gift and next Secret catch remain open. | `src/gift.js`; `autofish.js`; `panel.js`; `types.d.ts`; `tests/gift.test.js`; `tests/timing.test.js`; `tests/trophy-render.test.js`; `tests/trophy-ui.test.js`; `tests/panel.test.js`; `dist/autofish.user.js`; `docs/tasks/TASK-2026-11-30-live-feedback.md`; `docs/STATE.md` |
| 2026-11-30 | Buffy (Freebuff session) | Live in-game panel pass + local commit | Loaded the rebuilt 661,843-byte / sha256 `55842068…` candidate into the signed-in `app.lofi.town` tab in BrowserOS neo after unmounting the published panel; mounted 3.9.82 with a closed shadow root. Real 400×700 emulation: Flow ↔ Timed with matching aria and no transition/animation/SVG; all seven tier chips in three 74.66 px tracks, full labels and 30 px one-line height; Trophy row (label/count 35/two icons) opened the focused dialog and returned focus to the row; two temporary decoded 1200×800 wide-card fixtures produced a 256×106.66 frame between 36 px navs with the card 255.99×106.66 inside. The live pass found and fixed `Halloween` wrapping at 6 px side padding (chip 35.28 px); 4 px padding makes every chip 30 px. Test records deleted (35 remain), viewport restored, clean closed-shadow candidate left loaded. Local commit only; no push. | `panel.js`; `tests/panel-render.test.js`; `dist/autofish.user.js`; `docs/tasks/TASK-2026-11-30-live-feedback.md`; `docs/STATE.md` |
| 2026-11-30 | Buffy (Freebuff session) | Headless panel DOM proof | Added `tests/panel-render.test.js` (jsdom + fake-indexeddb, test-only exact devDependencies) to execute the shipped panel mount, seeded trophy IndexedDB, shadow DOM and listeners. It opens the real Session & guards accordion before reading controls and proves Flow label/aria/static-glass state, three-column full-label chip grid with selected state, Trophy row ordering/focus/open/close, normal and wide card fits at 46×52, and wide card fit in the 400×700 lightbox's 256 px stage/82vw×72vh frame without nav overlap. Fixed the gaps it found: Mode now exposes `aria-pressed`, the tests no longer click inert children, the lightbox frame is stage-aware, the Flow pill overrides the inherited `.icon` transition and cancels the base press scale, chip CSS can no longer ellipsize/hide a label, the measured 256 px stage branch is exercised, and the close wait is event-driven. 4/4 harness, focused/full suites green, typecheck 0, dist rebuilt; no commit. At that point pixel raster/decode, live gift, next Secret catch and audio remained open; the live panel/decode and audio passes were completed later on 2026-11-30, while the live gift and next Secret catch remain open. | `tests/panel-render.test.js`; `panel.js`; `package.json`; `package-lock.json`; `tests/gift.test.js`; `dist/autofish.user.js`; `docs/tasks/TASK-2026-11-30-live-feedback.md`; `docs/STATE.md` |
| 2026-11-30 | Buffy (Freebuff session) | Live chime audition + master/tier control pass | Seven profiles auditioned through the live 3.9.82 Web Audio graph at 96 kHz: 305–824 ms in that run (Shiny 303 ms on the later chip pass), peaks 0.054–0.097, no clipping; temporary 8.75 s WAV. Real master off/on saved false/true, preserved every tier choice, disabled/re-enabled all seven chips and rejected a disabled click; master-on previewed Legendary. Every chip saved off/on and played its signature; a Legendary-off synthetic catch was silent (forced master preview 575 ms, restored catch 583 ms). Fresh remount restored master on / all seven on; 35 cards, closed shadow, no source changes. Full measurements in task record §9. | `panel.js`; `tests/panel.test.js`; `docs/tasks/TASK-2026-11-30-live-feedback.md`; `docs/STATE.md` |
| 2026-11-30 | Buffy (Freebuff session, pk:ship) | PromptKit OS 2.7.0 -> 2.8.0 upgrade & worktree seed | Primary checkout updated with `npx promptkit-os@2.8.0 --update` (courier verified the v2.8.0 tag-archive SHA-256 before the atomic swap; balanced profile, local tracker and opencode+cline hosts preserved). 2.8.0's fail-closed `docs-drift` flagged the closed 3.9.82 Task Record for exposing none of the canonical projection headers, so the record now carries the canonical 13-line `- **Label**: value` projection with values mapped from STATE 3A. This worktree adopted the primary's compacted STATE/STATE-ARCHIVE pair (the 2026-11-29 section 8/9 archival) after the gitignored kit and host directives were seeded, then added this row and moved the four completed Section 7 items to the archive; 174 lines / 5,233 tokens. `check-doctor.sh` exit `0` in both checkouts when run from each checkout's native shell (worktree: native Git Bash, because WSL Git cannot resolve its UNC gitdir; `branch-freshness` there is SKIP(no-upstream)). `npm run typecheck` exit `0`; `node --test` 572/572. No source, release or deployment change. | `AGENTS.md`; `PROMPTKIT.md`; `.clinerules/promptkit.md`; `.opencode/rules.md`; `docs/tasks/TASK-2026-11-29-release-3.9.82.md`; `docs/STATE.md`; `docs/STATE-ARCHIVE.md` |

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

- **Running total**: `not measured` on current session (host telemetry unavailable); 128k–240k heuristic context payload preserved on the 2026-11-22 historical row. Refreshed by `pk:checkpoint`; one row per real work session.
- **Note evidence**: use `duration=<value>; repairs=<count or not tracked>; interventions=<count or not tracked>; verification=<result or not tracked>; outcome=<accepted | rejected | incomplete | blocked | not tracked>`. Never infer `0`, `passed`, or `accepted` from missing evidence.
- **Evidence boundary**: this ledger is operational telemetry, not CPAC benchmark evidence. Heuristic context payload is not provider billing telemetry or actual spend; avoided rework remains `not measured` without comparative evidence. Preserve historical rows and the five-column shape without silent backfill.
