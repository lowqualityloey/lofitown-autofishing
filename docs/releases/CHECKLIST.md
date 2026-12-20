# AutoFish release checklist

The stable install URL is the only public install path:

`https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/latest/download/autofish.user.js`

**3.9.128 status (2026-12-20) — PUBLISHED.** Tag `v3.9.128` → `0e16663`; CI `50673363271` green; source `20:05:54Z`, mirror `20:06:33Z`, both **1,211,864 / `c509343f…`**; `release.js --check` 0; anonymous stable URL HTTP 200 same bytes/hash, `@version 3.9.128`, stable `@updateURL`; fresh-profile PASS 13.6 s (version 3.9.128, panel mounted 266×589 px, guard 0, stable `@updateURL` present); `releases/latest` serves 3.9.128. Build **1,211,864 / `c509343f…`** twice; full suite 1140/1140; typecheck 0; docs 4/4; validator/manifest published; doctor 0. Ships the authorized W1 runtime performance repair candidate: A2 displayed-timer `panelSignature`, guarded DOM writes, Diagnostics report caching, `profileOpen` cache; A3 real-work counters, `profileOpen` scan cache and dense early reject with `nextBubbleAt`/thresholds/calibration/throttle/reuse/snapshot cache and `tickPerf` unchanged. Live evidence on repaired candidate (`ea493f0c…`): W1 idle PASS; A2 NOT PASSED (2 of 3 fresh windows, p95 18.4/7.7 ms > 4 ms; window 3 failed `run-not-running` after storm cap); A3 comparison and clean 60 s profile not rerun. No new W2 session. Two carried live gates (`speed-calibration-matrix`, `field-watch-runbook`) stay waived, not passed, deferred to 3.9.129; `firefox-live-session` retired. Plan: [3.9.128-publication-plan.md](3.9.128-publication-plan.md). Prior tags `v3.9.120` → `6a20275`, `v3.9.121` → `74de212`, `v3.9.122` → `d2b021d`, `v3.9.123` → `b531cd0`, `v3.9.124` → `5991a3e`, `v3.9.125` → `b3cbafd`, `v3.9.126` → `343eb85` and `v3.9.127` → `7041b54` unchanged.

**3.9.127 status (2026-12-20) — PUBLISHED.** Tag `v3.9.127` → `7041b54`; CI `50637552044` green; source `14:30:42Z`, mirror `14:31:05Z`, both **1,205,676 / `c33d0548…`**; `release.js --check` 0; anonymous stable URL HTTP 200 same bytes/hash, `@version 3.9.127`, stable `@updateURL`; fresh-profile PASS 12.8 s (version 3.9.127, panel mounted 266×589 px, guard 0, stable `@updateURL` present); `releases/latest` serves 3.9.127. Ships the PiP control/status truth slice (commit `cb2e419`: always-visible controls in preview and fallback, Reload game on stuck holds, richer chip/fallback facts, 5 s frozen-preview warning), the 250-card rolling 24h trophy cap (commit `fa91133`), and the Billy Bass animated-card capture fix (commit `ae40889`: skip the 180 ms steady hold; flagged fallback at the 2500 ms settle cap). Build **1,205,676 / `c33d0548…`** twice; full 1137 tests (1136 pass, 1 skipped); typecheck 0; docs 4/4; validator/manifest published; doctor 0. No live checks ran for 3.9.127. Two carried owner live gates (`speed-calibration-matrix`, `field-watch-runbook`) stay waived, not passed, deferred to 3.9.128; `firefox-live-session` stays retired. Plan: [3.9.127-publication-plan.md](3.9.127-publication-plan.md). Prior tags `v3.9.120` → `6a20275`, `v3.9.121` → `74de212`, `v3.9.122` → `d2b021d`, `v3.9.123` → `b531cd0`, `v3.9.124` → `5991a3e`, `v3.9.125` → `b3cbafd` and `v3.9.126` → `343eb85` unchanged.

**3.9.126 status (2026-12-20) — PUBLISHED.** Tag `v3.9.126` → `343eb85`; CI `50594030035` green; source `07:01:30Z`, mirror `07:01:43Z`, both **1,196,671 / `1c4318af…`**; `release.js --check` 0; anonymous stable URL HTTP 200 same bytes/hash, `@version 3.9.126`, stable `@updateURL`; fresh-profile PASS 21.7 s (version 3.9.126, panel mounted 266×589 px, guard 0, stable `@updateURL` present); `releases/latest` serves 3.9.126. Ships the off-by-default in-place stuck-catch recovery (feature commit `caaf2c9`): one guarded call to the game's no-result handler when the result-missing latch fires and the lock reads `waiting-for-result`, verified within 2 s, cap 3 per rolling hour; eight measured latch evidence fields in Diagnostics and the receipt; a catch that got the call is never latched again. Build **1,196,671 / `1c4318af…`** twice; focused 247/247; full 1128/1128; typecheck 0; docs 4/4; validator/manifest published; doctor 0. Live gate passed 2026-12-20 (305 ms, hold 0.45 s, no reload, next catch 43 s later). Two carried owner live gates (`speed-calibration-matrix`, `field-watch-runbook`) stay waived, not passed, deferred to 3.9.127. Plan: [3.9.126-publication-plan.md](3.9.126-publication-plan.md). Prior tags `v3.9.120` → `6a20275`, `v3.9.121` → `74de212`, `v3.9.122` → `d2b021d`, `v3.9.123` → `b531cd0`, `v3.9.124` → `5991a3e` and `v3.9.125` → `b3cbafd` unchanged.

**3.9.125 status (2026-12-18) — PUBLISHED.** Tag `v3.9.125` → `b3cbafd`; CI `50354987329` green; source `17:58:33Z`, mirror `17:59:10Z`, both **1,178,327 / `04579da5…`**; `release.js --check` 0; anonymous stable URL HTTP 200 same bytes/hash, `@version 3.9.125`, stable `@updateURL`; fresh-profile PASS 13.0 s (version 3.9.125, panel mounted 266×589 px, guard 0, stable `@updateURL` present); `releases/latest` serves 3.9.125. Ships the kept trophy collection and 100-card rolling cap (commit `5ba6af9`), the Firefox scope record (D1 Option B: not supported; `firefox-live-session` retired, never passed) and the live-evidence harness/runbook (commit `d01d41a`; stub-tested only; W1–W2 not run). Build **1,178,327 / `04579da5…`** twice; full 1105/1105; typecheck 0; docs 4/4; validator/manifest published; doctor 0, final `--release` checked after the publication push. Two owner live gates (`speed-calibration-matrix`, `field-watch-runbook`) are waived, not passed, deferred to 3.9.126. Plan: [3.9.125-publication-plan.md](3.9.125-publication-plan.md). Prior tags `v3.9.120` → `6a20275`, `v3.9.121` → `74de212`, `v3.9.122` → `d2b021d`, `v3.9.123` → `b531cd0` and `v3.9.124` → `5991a3e` unchanged.

**3.9.124 status (2026-12-18) — PUBLISHED.** Tag `v3.9.124` → `5991a3e`; CI `50227503709` green; source `04:50:28Z`, mirror `04:51:27Z`, both **1,172,280 / `771a11ed…`**; `release.js --check` 0; anonymous stable URL HTTP 200 same bytes/hash, `@version 3.9.124`, stable `@updateURL`; fresh-profile PASS 14.2 s (version 3.9.124, panel 266×589 px, guard 0); `releases/latest` serves 3.9.124. Ships art-trimmed trophy captures that keep the largest visible crop up to the game-view edge (PNG kept, `clip:false`/`artClipped:true`; frame within 4 px still no PNG) with note `Part of the art at the game-view edge was cut; the card frame is complete.` and the PiP unsupported message naming desktop Chrome, Edge, or Brave. Focused trophy-render 26/26; PiP panel 13/13; pip 12/12; timing 68/68; full 1093/1093; typecheck 0; docs 4/4; doctor 0; build **1,172,280 / `771a11ed…`** twice; manifest published with three owner live gates **waived, not passed**, deferred to 3.9.125; D1/D2 closeout decisions pending; no live checks ran for 3.9.124. Plan: [3.9.124-publication-plan.md](3.9.124-publication-plan.md). Prior tags `v3.9.120` → `6a20275`, `v3.9.121` → `74de212`, `v3.9.122` → `d2b021d`, `v3.9.123` → `b531cd0` unchanged.

**3.9.123 status (2026-12-18) — PUBLISHED.** Tag `v3.9.123` → `b531cd0`; CI `50188683114` green; source `00:04:04Z`, mirror `00:04:45Z`; both **1,171,859 / `e4bcabdd…`**; `release.js --check` 0; fresh-profile PASS 15.3 s (3.9.123, panel mounted 266×589 px, guard 0, stable `@updateURL` present); `releases/latest` v3.9.123. Ships Keep running in PiP (off-by-default Document PiP window mirrors the live game view so a hidden tab keeps fishing; 15 fps `pipSlow` guard), persistent switch (returning to the lofi.town tab leaves PiP open, preview attached, toggle on, run state unchanged; switch-off and the window's own X show `PiP closed — live view off` and leave the run running; closing while hidden shows `PiP closed — normal hidden pause is back`), and a candidate black `Playing in PiP` cover measured A/B/A and removed (visible cover-on CPU +9.0%, hidden +7.8%, RAM unchanged). Live PiP check passed in Ego Lite (Chromium 158); focused 213/213; full 1093 (1092 pass, 1 skipped); typecheck 0; docs 4/4; validator/manifest published; three owner live-gate waivers deferred to 3.9.124, **not passed**. Plan: [3.9.123-publication-plan.md](3.9.123-publication-plan.md).

**3.9.122 status (2026-12-17) — PUBLISHED.** Tag `v3.9.122` → `d2b021d`; CI `49998781286` green; source `07:14:48Z`, mirror `07:15:05Z`; both **1,125,206 / `70d66c88…`**; `release.js --check` 0; fresh-profile PASS 15.2 s (3.9.122, panel mounted, guard 0, 266×589 px, stable `@updateURL` present); `releases/latest` v3.9.122. Fixes named A2 panel render costs (`renderLog` memo, one `healthKey` per paint, cached display CSS size, guarded writes) and A3 idle bubble-scan reuse (200 ms negative pixel-miss reuse, exact cast/reel bypass, hits never cached); focused 239/239; full 1066 (1065 pass, 1 skipped); typecheck 0; docs 4/4; build **1,125,206 / `70d66c88…`** twice; validator/manifest published; doctor `--release` MATCH; three owner live-gate waivers deferred to 3.9.123, **not passed**. Plan: [3.9.122-publication-plan.md](3.9.122-publication-plan.md).

**3.9.121 status (2026-12-17) — PUBLISHED.** Tag `v3.9.121` → `74de212`; CI `49979820750` green; source `04:59:23Z`, mirror `04:59:35Z`; both **1,120,563 / `db6e2bcf…`**; `release.js --check` 0; fresh-profile PASS 11.8 s (3.9.121, panel mounted, guard 0, 266×589 px, stable `@updateURL` present); `releases/latest` v3.9.121. Counts catches and losses from the compact `exportRun()` rows (`v`/`sp`/`r`/`t`) as well as the legacy row shape in `src/receipt.js`, with a compact-row regression test; build **1,120,563 / `db6e2bcf…`** twice; full 1063 (1062 pass, 1 skipped); focused receipt 16/16; typecheck 0; docs 4/4; validator/manifest published; doctor `--release` MATCH; three owner live-gate waivers deferred to 3.9.122, **not passed**. Plan: [3.9.121-publication-plan.md](3.9.121-publication-plan.md).

**3.9.120 status (2026-12-17) — PUBLISHED.** Tag `v3.9.120` → `6a20275`; CI `49945985715` green; source `00:57:59Z`, mirror `00:58:17Z`; both **1,119,826 / `344847e8…`**; `release.js --check` 0; fresh-profile PASS 13.5 s (3.9.120, panel mounted, guard 0, 266×589 px, stable `@updateURL` present); `releases/latest` v3.9.120. Hardens the D1 cached Species reload fallback: unified query-cache scan, strict single live account scope for `read()`/`readCached()`, old/new account conflict rejection, loose fallback removed; regression tests 18/18; build **1,119,826 / `344847e8…`** twice; full 1062 (1061 pass, 1 skipped); focused game-journal 18/18; typecheck 0; docs 4/4; validator/manifest published; doctor `--release` MATCH; D1 cached reload live check passed on the hardened candidate; four owner live-gate waivers deferred to 3.9.121, **not passed**. Plan: [3.9.120-publication-plan.md](3.9.120-publication-plan.md).

**3.9.119 status (2026-12-16) — PUBLISHED.** Tag `v3.9.119` → `3c2d3bb`; CI `49785928433` green; source `11:29:18Z`, mirror `11:29:39Z`; both **1,118,930 / `0adcd40b…`**; `release.js --check` 0; fresh-profile PASS 11.7 s (3.9.119, panel mounted, guard 0, 266×589 px); `releases/latest` v3.9.119. Combined Batch A 3.9.118 follow-ups (bounded game-collection cache with sync hint/labels, `Old capture` badge and safe replacement, shared repair helper, Chrome/Edge-only claim) and Batch B held-gate code (C1 structured calibration verdicts, A2 render caches/no neutral-tick layout reads, A3 bubble-scan gating/manager cache, A1 measurement prep). Build **1,118,930 / `0adcd40b…`** twice; full 1059 tests (1058 pass, 1 skipped); focused 149/149; typecheck 0; docs 4/4; validator/manifest published; doctor `--release` MATCH; six owner live gates waived to 3.9.120, **not passed**. Plan: [3.9.119-publication-plan.md](3.9.119-publication-plan.md).

**3.9.117 status (2026-12-16) — PUBLISHED.** Tag `v3.9.117` → `ac850da`; CI `49715600290` green; source `04:07:59Z`, mirror `04:08:18Z`; both **1,065,135 / `f7d0aa63…`**; `release.js --check` 0; fresh-profile PASS 15.0 s (3.9.117, panel mounted, guard 0, 266×589 px); `releases/latest` v3.9.117. Species tab syncs from the game `fishingJournal` collection with labelled local-ledger fallback, four location rows only (`Events & other` removed), and rarity-colored missing names; local-only `Last run`/variant lines labelled. Full 1019 tests (1018 pass, 1 skipped); focused 183/183; typecheck 0; two identical builds; docs 4/4; validator/manifest green; doctor 0 (state near guard advisory). Installed 3.9.117 in BrowserOS Tampermonkey and checked live in lofi.town (`225/232`, four locations, 8 tiers, 7 colored missing names, Flow run continued); the labelled local-ledger fallback shows after a reload until Town Almanac → Fishing overview loads the game cache. Plan: [3.9.117-publication-plan.md](3.9.117-publication-plan.md).

**3.9.116 status (2026-12-16) — PUBLISHED.** Tag `v3.9.116` → `723466f`; CI `49696456613` green; source `01:52:49Z`, mirror `01:52:59Z`; both **1,054,507 / `9fd7c14a…`**; `release.js --check` 0; fresh-profile PASS 9.9 s (3.9.116, panel mounted, guard 0, 266×589 px); `releases/latest` v3.9.116. Species location/event groups (Fishing Pier 58, Swamp 61, Volcano 51, Arctic 46; Event pages 6/12; Other 1/4) and grouped missing list; full 1006 tests (1005 pass, 1 skipped); focused 200/200; typecheck 0; two identical builds; docs 4/4; doctor 0; validator/manifest green. Read-only Ego preview passed at 266 px on the live 135/232 snapshot; active 3.9.115 run untouched. In-game 3.9.116 tab check was waived to 3.9.117, **not passed on 3.9.116**; the deferred check was observed on the installed 3.9.117 panel on 2026-12-16 (3.9.116 itself was not separately installed live). Plan: [3.9.116-publication-plan.md](3.9.116-publication-plan.md).

**3.9.115 status (2026-12-15) — PUBLISHED.** Tag `v3.9.115` → `9ffd999`; CI `49498033693` green; source `08:31:30Z`, mirror `08:32:00Z`; both **1,040,381 / `60614a48…`**; `release.js --check` 0; fresh-profile PASS 11.5 s (3.9.115, panel mounted, guard 0, 266×589 px); `releases/latest` v3.9.115. Trophy capture holds for two nearly identical inner-card frames at least 180 ms apart, keeps the card open for the one bounded retry, and hardens single-shot finish; native-size viewer and 1024 px capture cap from 3.9.113 remain. Full 996/996; focused 274/274; timing 68/68; docs+fishserve 29/29; typecheck 0; two identical builds; validator/manifest green. Plan: [3.9.115-publication-plan.md](3.9.115-publication-plan.md).

**3.9.114 status (2026-12-15) — PUBLISHED.** Tag `v3.9.114` → `6f7ec0a`; CI `49467025955` green; source `04:57:24Z`, mirror `04:57:46Z`; both **1,036,989 / `b64cafe8…`**; `release.js --check` 0; fresh-profile PASS 12.0 s (3.9.114, panel mounted, guard 0, 266×589 px); `releases/latest` v3.9.114. Trophy expiry pruning applies only to the active profile; focused cross-profile test added. 991/991; focused 225/225; timing 65/65; typecheck 0; two identical builds; docs 4/4; validator/manifest green. Plan: [3.9.114-publication-plan.md](3.9.114-publication-plan.md).

**3.9.113 status (2026-12-15) — PUBLISHED.** Tag `v3.9.113` → `93bcc71`; CI `49444088361` green; source `02:08:13Z`, mirror `02:08:37Z`; both **1,036,830 / `fd612ee0…`**; `release.js --check` 0; fresh-profile PASS 12.0 s (3.9.113, panel mounted, guard 0, 266×589 px); `releases/latest` v3.9.113. Trophy cards show the saved PNG at its natural size, the capture cap is 1024 device px, and a two-frame size check holds the capture until the card stops growing. 990/990; focused 224/224; timing 65/65; typecheck 0; two identical builds; docs 4/4; validator/manifest green. Plan: [3.9.113-publication-plan.md](3.9.113-publication-plan.md).

**3.9.112 status (2026-12-11) — PUBLISHED.** Tag `v3.9.112` → `c179b5f`; CI `48761784640` green; source `10:15:49Z`, mirror `10:16:29Z`; both **1,030,679 / `1c0f87ac…`**; `release.js --check` 0; fresh-profile PASS 15.7 s (3.9.112, mounted, guard 0, 266×589 px); `releases/latest` v3.9.112. Gate 0: **964/964**; typecheck 0; two identical builds; docs 4/4; validator `VALID|published`; doctor 0. One bounded canvas dismissal click after the bot's own gift tap when no dialog opens and the prompt is gone; one per box; `ignored:no-dialog` bookkeeping unchanged. Installed live, but the live Town Key card close was **not observed**; the owner directed release with that gate open, not passed.

**3.9.111 status (2026-12-11) — PUBLISHED.** Tag `v3.9.111` → `04b3f93`; CI `48737530283` green; source `07:35:55Z`; mirror `07:36:27Z`; both **1,029,205 / `6bc2c678…`**; `release.js --check` 0; fresh-profile PASS 13.5 s (3.9.111, mounted, guard 0, 266×589 px); `releases/latest` v3.9.111. Full suite **963/963**; focused trophy/viewer **216/216**; WSL typecheck **0**; docs **4/4**; validator/manifest green. The shiny-star guard is fixed with a real-DOM red→green test. A1 live evidence was skipped at the user's instruction because the game was paused with `player-block`. The 1,029,205 build was not installed for A1, the shiny star was not observed live, and no A1 evidence file exists. A1 is **not passed**.

**3.9.110 status (2026-12-10) — PUBLISHED.** Tag `v3.9.110` → `6fb4a06`; CI run `48483521264` green at the exact SHA; source and mirror both **1,035,361 / `f75ef74d…`**; `release.js --check` 0; fresh-profile PASS 11.8 s (3.9.110, mounted, guard 0, 266×589 px); `releases/latest` resolves to v3.9.110. Gate 0 on the release commit: **953/953**, WSL typecheck 0, two byte-identical builds, docs 4/4, doctor 0, `git diff --check` 0, validator `VALID|approved`, clean tree. Carries the soft reload ladder, Continue Off/Ask/Auto default Ask, result-missing continuation, 10-minute repair breaker, art-trimmed cards, 4:5 viewer fit, strong-match Billy overlay, plus R1/H1. R-01 (cancel queued repair), R-02 (second-reload Ask offer) and R-06 (viewer refit/note) are fixed with focused tests. The owner approved Gate 1 on 2026-12-10 (`i approve`): live checks L-01..L-11 in `docs/reviews/2026-12-10-3.9.110-live-verification.md` are accepted as **unobserved/re-held**, not passed; R-05 and R-08 are **re-held**; R-07, R-03 and R-04 are **waived**. [The publication plan](3.9.110-publication-plan.md) is EXECUTED, and the tag must not move.

**3.9.109 status (2026-12-10) — PUBLISHED.** Tag `v3.9.109` → `bfd4eff`; CI run `48448130942` green at the exact SHA; source and mirror both **1,012,204 / `67dd2c6c…`**; `release.js --check` 0; fresh-profile PASS 11.5 s (3.9.109, mounted, guard 0, 266×589 px); `releases/latest` resolves to v3.9.109. Gate 0: **934/934**, WSL typecheck 0, two byte-identical builds, docs 4/4, validator `VALID|candidate`, clean tree. The fast update fixes false `dial-recovery-failed` stops after a normal bite wait; the exact friend viewport was not live-tested. Tag `v3.9.109` must not move.

**3.9.108 status (2026-12-09) — PUBLISHED.** Tag `v3.9.108` → `9e278d9`; CI run `48358075762` green at the exact SHA; source `17:09:56Z`, mirror `17:10:29Z`; both assets **997,536 / `a0361bbd…`**; `release.js --check` 0; fresh-profile PASS 13.9 s (3.9.108, mounted, guard 0, 266×589 px); `releases/latest` resolves to v3.9.108. Gate 0: **914/914**, WSL typecheck 0, two byte-identical builds, docs 4/4, doctor `docs-drift OK(10/10)` and state OK, validator `VALID|candidate`, clean tree. The owner approved Gate 1 and waived W1 (signed-in Firefox), W2 (live gift) and W4 (other view scales) as in 3.9.107; all three are waived, not passed. The live pass covers 1285×822, DPR 1, viewScale 3, `portable-up` seat only. Tag `v3.9.108` must not move.

Copy this list into the release task and tick every item before and after publishing.

**3.9.107 status (2026-12-08) — PUBLISHED.** Tag `v3.9.107` → `ae43cb5`; CI run `48011968979` green; source `07:35:31Z`, mirror `07:37:15Z`; both assets **984,455 / `ab06f72b…`**; `release.js --check` 0; fresh-profile PASS 10.5 s (3.9.107, mounted, guard 0, 266×581 px); `releases/latest` resolves to v3.9.107. The owner directed a test/docs-only release: the GC-backed detached-node probe for the trophy drawer and log summary text nodes, plus the 3.9.106 records; **900/900**, typecheck 0, docs 4/4, doctor green, runtime unchanged except the version stamp. W1 (signed-in Firefox) and W2 (live TownKey gift) remain **open from 3.9.106**, not passed. Tag `v3.9.107` must not move.

**3.9.106 status (2026-12-08) — PUBLISHED; W1/W2 WAIVED TO 3.9.107.** Tag `v3.9.106` → `d2937c1`; CI run `47986547413` green; source `04:31:46Z`, mirror `04:32:10Z`; both assets **984,455 / `88d16f8b…`**; `release.js --check` 0; fresh-profile PASS 11.8 s (3.9.106, mounted, guard 0, 266×581 px); closeout CI `47988485305` green at `e6b60f4`; `releases/latest` resolves to v3.9.106. The owner directed release and deferred the blocked signed-in Firefox (W1) and unobserved live gift (W2) gates to 3.9.107; both are waived, not passed. Local pass 899/899 (two new behavioral tests), WSL typecheck 0, docs 4/4, doctor `state-freshness OK` and `docs-drift OK`; manifest is `published`. [The publication plan](3.9.106-publication-plan.md) carries the 2026-12-08 live checks: W3 layout real pointer **PASS** (Diagnostics/Session/Missions each 266×744.46875 with bottom 756.46875 at 12,12 and 828.46875 at 592,84; 254 px body width and stable gutter; drag committed, stored and rendered at 592,84, transform `translate3d(580px,72px,0px)`). The Keep/chime follow-up **PASS**: Marlin toggled Kept and back with the same mounted, loaded 409×511 image and blob URL; the built script's real parser/record/cue/audio path cued an Epic catch 0.4 ms after parse in the same synchronous frame, once for three record calls, never on a `noprice` parse, with no `onCatch` replay. Frame timing remains unmeasured. `releases/latest` resolves to 3.9.106.

**3.9.105 status (2026-12-07) — PUBLISHED.** Tag `v3.9.105` → `de4c43c`; CI run `47794456061` success at that SHA; source `2026-12-07T09:53:39Z`, mirror `09:54:12Z`; both assets **970,895 bytes / `72a3a5f5…`**; `release.js --check` exit 0; fresh-profile install/panel **PASS in 22.0 s** (3.9.105, mounted, guard 0, 266×581 px); `releases/latest` v3.9.105; stable URL HTTP 200, same bytes and hash. Local gates: **877/877**, typecheck 0, two byte-identical builds, docs 4/4, doctor `state-freshness OK` (129 lines / 5,779 tokens) and `docs-drift OK`. Live 2026-12-07 on an unforced dry seat: `face shore` Up, dry, Left 5 s later, dry, `needs a seat` — two holds, no third walk. Gate 0 and Gate 1 results are in [the 3.9.105 publication plan](3.9.105-publication-plan.md); rollback is its §7, and the tag must not move. PromptKit `doctor --release` **MATCH** against [the 3.9.105 manifest](3.9.105.json).

**3.9.100 status (2026-12-07) — PUBLISHED — RELEASE-3.9.100 APPROVED.** Tag `v3.9.100` → `9e8b899`; CI `47736683384` success at the exact SHA. Source published `2026-12-07T02:36:37Z`, mirror `2026-12-07T02:37:02Z`; both assets **952,755 bytes / SHA-256 `9410483137581ce4797f6834b28ba18c5b693cbe6b456fa4625829849317af05`**; `releases/latest` resolves to `v3.9.100`; `release.js --check` exits 0; fresh-profile PASS 12.9 s (panel 266×581, guard 0 errors). Owner directed publication and waived the held live/perf gates (not passed). Local gates **834/834**, typecheck 0, docs 4/4, doctor 0, `git diff --check` clean. Browser/live (2026-12-07): see [the authoritative live note](../reviews/2026-12-06-3.9.97-3.9.100-live-verification.md); A1/A2/A3, receipt persistence and Species/calibration/health holds are waived, not passed. See also [the publication plan](3.9.100-publication-plan.md). `v3.9.95` is the prior published release.

**3.9.95 status (2026-12-06) — PUBLISHED; fresh-profile install/panel PASS (automated).** Tag `v3.9.95` → `93919be`; `main` CI run `47637081965` concluded `success` at the exact SHA. Source release published `2026-12-06T10:11:44Z`, mirror `10:12:18Z`; both assets **843,461 bytes** / SHA-256 `b87214c5ef78d427b86479154cbcdaad4e77fda0aaca58ce1081affdaef16307`; `releases/latest` resolves to `v3.9.95`; `node scripts/release.js --check` exits `0`; the authenticated source download and `cmp` match the tagged dist. Local gates: `node --test` 734/734, `npm run typecheck` 0, docs 4/4, doctor 0 at 5,992 tokens, `git diff --check` clean; the fresh build before commit was unchanged at 843,461 / `b87214c5…`. Live passes 2026-12-06: paused no-catch (600.249 s pause, ~6.0 s reload, same run, return 38.012 s, catch) and induced panel-error (growth 0→1→7, gated reload, same run, return 37.473 s, dial 20/20, clean `user` row). **Fresh-profile install and panel mount for 3.9.95 — PASS in 13.1 s**: Tampermonkey 5.5.1 installed from the anonymous stable URL with the prompt advertising 3.9.95 and the stable `@updateURL`; `__fish.version` 3.9.95, `__panel.mounted` true, `__panel.guard()` 0 tick errors, 266 × 548 px. Verification: CI run `47637081965` and [the publication plan](3.9.95-publication-plan.md). Rollback is plan §7; after publication the tag must not move, and any new attempt needs fresh explicit approval. No npm publish.

**3.9.94 status (2026-12-06) — PUBLISHED; fresh-profile install/panel PASS (automated).** Tag `v3.9.94` → `75489dd`; `main` CI run `47599230419` concluded `success` at the exact SHA. Both assets **829,460 bytes** / SHA-256 `623653d0cd09477312ee372cabc75d69008498327a3bb45f42800b34ce6f3136`; package, header and core version 3.9.94. Local gates: `node --test` 715/715, `npm run typecheck` 0, committed dist equals a fresh build, docs 4/4, `git diff --check` clean. Genuine cast-stall auto-reload pass 2026-12-06: four stalls, three 60 s retries, panel-written heartbeat, page reload with no manual action, return `done` in 15 actions / 53.8 s, seat (470.907,957.385), water true, 6 catches / 7 attempts / 1 lost, guard 0/0; the 12 s banner is source-confirmed at `panel.js:3446` but not captured. Source release published `2026-12-06T02:42:24Z`, mirror `02:42:58Z`; both assets **829,460 bytes** / SHA-256 `623653d0…`; `releases/latest` resolves to `v3.9.94`; `node scripts/release.js --check` exits `0`. **Fresh-profile install and panel mount for 3.9.94 — PASS in 14.2 s**: Tampermonkey 5.5.1 installed from the anonymous stable URL with the prompt advertising 3.9.94 and the stable `@updateURL`; `__fish.version` 3.9.94, `__panel.mounted` true, `__panel.guard()` 0 tick errors, 266 × 548 px (sign-in screen). Verification: CI run `47599230419` and [the publication plan](3.9.94-publication-plan.md). Rollback is plan §7; a resumed run re-verifies Gate 0 and starts at the release commit only while `v3.9.94` is absent. No npm publish.

For **3.9.83**, this checklist delegates execution to the pinned [internal runbook](3.9.83-runbook.md). Do not rebuild the 3.9.83 sequence from the generic template below; the generic sections remain the default release reference and historical record.

**3.9.93 status (2026-12-05) — PUBLISHED; fresh-profile install/panel PASS (automated).** Tag `v3.9.93` → `41472c6`; `main` CI run `47475953691` concluded `success` at the exact SHA. Source release published `2026-12-05T03:57:00Z`, mirror `03:57:39Z`; both assets **796,042 bytes** / SHA-256 `3491325e6154adecd28d6515fa1032c75fee110294cfe38db06cf24cda1bb8d3`; `releases/latest` resolves to `v3.9.93`; `node scripts/release.js --check` exits `0`. Local gates: 697/697 tests, typecheck 0, dist equals a fresh build. **Fresh-profile install and panel mount for 3.9.93 — PASS in 14.9 s**: Tampermonkey 5.5.1 installed from the anonymous stable URL with the prompt advertising 3.9.93 and the stable `@updateURL`; `__fish.version` 3.9.93, `__panel.mounted` true, `__panel.guard()` 0 tick errors, 266 × 548 px (sign-in screen). Verification: CI run `47475953691` and [the publication plan](3.9.93-publication-plan.md). Rollback is plan §7; a resumed run re-verifies Gate 0 and starts at the release commit only while `v3.9.93` is absent. No npm publish.

**3.9.92 status (2026-12-05) — PUBLISHED; fresh-profile install/panel PASS (automated).** Tag `v3.9.92` → `a22c4ba`; `main` CI run `47460811171` concluded `success` at the exact SHA. Source release published `2026-12-05T01:22:05Z`, mirror `01:22:22Z`; both assets **785,822 bytes** / SHA-256 `3d2cf9a608afac8cd648d2344fa93a0e0cc46b93992e4fd4c5907df3a0c6b4f8`; `releases/latest` resolves to `v3.9.92`; `node scripts/release.js --check` exits `0`. Local gates: 687/687 tests, typecheck 0, dist equals a fresh build. **Fresh-profile install and panel mount for 3.9.92 — PASS in 16.4 s**: Tampermonkey 5.5.1 installed from the anonymous stable URL with the prompt advertising 3.9.92 and the stable `@updateURL`; `__fish.version` 3.9.92, `__panel.mounted` true, `__panel.guard()` 0 tick errors, 266 × 548 px (sign-in screen). No npm publish; rollback is plan §7.

**3.9.91 status (2026-12-05) — PUBLISHED; fresh-profile install/panel PASS (automated).** Tag
`v3.9.91` → `ad736c7`; `main` CI run `47453258301` concluded `success` at the exact SHA. Source
release published `2026-12-05T00:18:01Z`, mirror `00:18:48Z`; both assets **776,913 bytes** / SHA-256
`2c59f2e3c028fad596e321e40be4e3ebaadf9e0539f3dde4bd8fce3fe05b5896`; `releases/latest` resolves to
`v3.9.91`; `node scripts/release.js --check` exits `0`. Local gates: 684/684 tests, typecheck 0,
dist equals a fresh build. **Fresh-profile install and panel mount for 3.9.91 — PASS in 18.8 s**:
Tampermonkey 5.5.1 installed from the anonymous stable URL with the prompt advertising 3.9.91 and
the stable `@updateURL`; `__fish.version` 3.9.91, `__panel.mounted` true, `__panel.guard()` 0 tick
errors, 266 × 548 px (sign-in screen). Live Ego Lite verification at 1330x918 covered the fixed
4:5 stage, a 430x703 stored card and the 220 px pixelated sprite; a real gate-miss "Late capture"
badge and a real 4:5 padded new capture remain RNG-gated. No npm publish; rollback is plan §7.

**3.9.90 status (2026-12-05) — PUBLISHED; fresh-profile install/panel PASS (automated).** Tag
`v3.9.90` → `6fb924c`; `main` CI run `47446240329` concluded `success` at the exact SHA. Source
release published `2026-12-04T23:23:26Z`, mirror `23:23:37Z`; both assets **771,674 bytes** / SHA-256
`5170dd17282fe4a0d9dd0d8c244ec718a64e187fb524ad42c7c6391f7fb6991a`; `releases/latest` resolves to
`v3.9.90`; `node scripts/release.js --check` exits `0`. Local gates: 679/679 tests, typecheck 0,
dist equals a fresh build. **Fresh-profile install and panel mount for 3.9.90 — PASS in 10.8 s**:
Tampermonkey 5.5.1 installed from the anonymous stable URL with the prompt advertising 3.9.90 and
the stable `@updateURL`; `__fish.version` 3.9.90, `__panel.mounted` true, `__panel.guard()` 0 tick
errors, 266 × 548 px (sign-in screen). The live in-game TownKey gift box was **not** watched; the
gift-escape evidence is the unit/integration suite against the real code paths.

**3.9.89 status (2026-12-05) — PUBLISHED; fresh-profile install/panel PASS (automated).** Tag
`v3.9.89` → `a5362c2`; `main` CI run `47442351333` concluded `success` at the exact SHA. Source
release published `2026-12-04T22:55:50Z`, mirror `2026-12-04T22:56:02Z`; both assets **758,953 bytes** / SHA-256
`3ab6498bf998dd85296bdc362ed153d0d58c9f34f5590d0526f1a0b8c43a17a7`; `releases/latest` resolves to
`v3.9.89`; `node scripts/release.js --check` exits `0`. Local gates: 669/669 tests, typecheck 0,
docs green, committed dist equals a fresh build. **Fresh-profile stable install and panel mount for
3.9.89 — PASS (2026-12-05, automated)** in 61.3 s: Tampermonkey 5.5.1 installed from the anonymous
stable URL with the prompt advertising 3.9.89 and the stable `@updateURL`; `__fish.version` 3.9.89,
`__panel.mounted` true, `__panel.guard()` 0 tick errors, 266×548 px (sign-in screen). The live
in-game gift box was **not** watched; the gift evidence is code-level tests, not a captured live hold.

**3.9.88 status (2026-12-03) — PUBLISHED; fresh-profile install/panel PASS (automated).** Tag
`v3.9.88` → `0796a81`; `main` fast-forwarded `8bff53a..0796a81`; `main` CI `47004066913` concluded
`success` at the exact SHA. Source release published `2026-12-03T00:37:01Z`, mirror
`2026-12-03T00:38:36Z`; both assets **755,490 bytes** / SHA-256
`2b09c37f6f6b49ab26d7b025b6854d4505f40961604f70fd3e5ab8099bf3e330`; `releases/latest` resolves to
`v3.9.88`; `node scripts/release.js --check` exits `0`. Local gates: 668/668 tests, typecheck 0,
docs 4/4, build and `node --check` clean. **Fresh-profile stable install and panel mount for 3.9.88
— passed (2026-12-03, automated)** in 15.2 s: Tampermonkey 5.5.1 installed from the anonymous stable
URL with the prompt advertising 3.9.88 and the stable `@updateURL`; `__fish.version` 3.9.88,
`__panel.mounted` true, `__panel.guard()` 0 tick errors, 266×548 px (sign-in screen). The live in-game
gift box was **not** watched (the browser is signed out); the gift evidence is the real-canvas/real-DOM
Chromium harness, not a live game run.

**3.9.83 status (2026-12-01) — published; fresh-profile install passed from the tagged asset (automated).** The release pin moved from `3c4ed94`
to green CI-only `c000e36`; the release asset is unchanged at **669,778 bytes** / SHA-256
`e6df637cccda7315d4d10c3abfe93ddb48f22fa7d51f3a0a6f93e3be7d1fef40`. `origin/main` was
fast-forwarded append-only `3c4ed94..c000e36`, then `c000e36..96d1bba` for the `TRAILER_EXEMPT`
entry the already-published tag required (vault note logged 2026-12-01; no published tag moved);
PR CI `46546848059` and `main` CI `46547202444` are green for `c000e36`. Tag `v3.9.83` → `c000e36`;
source release published `2026-12-01T00:58:02Z`, mirror `2026-12-01T01:15:37Z`; `releases/latest`
resolves to `v3.9.83`; `node scripts/release.js --check` exits `0` from clean `main`. The automated
stable-URL fetch/static proof passed; the fresh-profile install and panel mount passed on 2026-12-01
via `node scripts/fresh-profile-check.js`. Local gates: 596/596 tests, typecheck 0, docs 4/4,
doctor 0, build and `node --check` clean.

**3.9.84 status (2026-12-01) — published; fresh-profile install passed (automated).** Fast-forward
push `99b27e2..4b594f6`; `main` CI run `46565193988` concluded `success` at the exact SHA; tag
`v3.9.84` → `4b594f6`; source release published `2026-12-01T03:00:25Z`, mirror
`2026-12-01T03:00:58Z`; both assets **660,147 bytes** / SHA-256
`6acb5ef6bb39423cb1a95326fe3701532c949df0b96f6ffd6ded1225ed7579f9`; `releases/latest` resolves to
`v3.9.84`; `node scripts/release.js --check` exits `0`. Local gates: 593/593 tests, typecheck 0,
docs 4/4, build and dist-freshness clean. **Fresh-profile stable install and panel mount for 3.9.84 — passed (2026-12-01, automated).**
`node scripts/fresh-profile-check.js` installed the stable URL into a temporary Chrome for Testing
158.0.8127.88 profile with Tampermonkey 5.5.1 and reported `__fish.version` 3.9.84, `__panel.mounted`
true, `__panel.guard()` 0 tick errors and a 266 × 487 px panel (sign-in screen; the harness does not
read the dashboard list or the closed-shadow panel header).

**3.9.85 status (2026-12-01) — published; fresh-profile install passed (automated).** Fast-forward
push `898f4c9..4fc8b72`; `main` CI run `46607592278` concluded `success` at the exact SHA; tag
`v3.9.85` → `4fc8b72`; source release published `2026-12-01T08:35:59Z`, mirror `2026-12-01T08:36:33Z`; both assets **670,235 bytes** / SHA-256 `e6777d03…`; `releases/latest` resolves to
`v3.9.85`; `node scripts/release.js --check` exits `0`. Local gates: 605/605 tests, typecheck 0,
docs green, build and dist-freshness clean. **Fresh-profile stable install and panel mount for 3.9.85 — passed (2026-12-01, automated):** `__fish.version` 3.9.85, `__panel.mounted` true, `__panel.guard()` 0 tick errors, 266 × 487 px (sign-in screen).

**3.9.87 status (2026-12-02) — PUBLISHED; Firefox deferred to the next version.** The released build is
version 3.9.87, **692,120 bytes** / SHA-256 `63e88762552567af7671ae9eff111aa372663bc2201815e5273f0d45991367c3`.
The original fresh matrix reported the 1459x954 40-card drawer at **99.6 / 21.0 / 118.4**, the 1459
expanded/Diagnostics worst at **55.8/83.5**, and the 1179 collapsed/Diagnostics/drawer worst at
**90.5/174.1/208.7**. A controlled stopped-bot A/B with alternating order and both viewports did
**not reproduce** the 1459 drawer drop: 1459 drawer **142.9 fps median / p95 7.1** and expanded
**143.2 / 7.1**; 1179 drawer **143.4 / 7.1** and expanded **143.2 / 7.1**, individual windows all
above 141 fps. The drawer is classified as **game/temporal variance, not panel/drawer-owned**. Known
accepted residuals, not passes: panel tick p95 **10.57 >4 ms**, the earlier game-caused worst tails,
and the original 1179 collapsed/Diagnostics/drawer worsts. **The owner explicitly waived the fresh
Firefox gate for this version and deferred it to the next version.** A 2026-12-02 temp-path build
from current source is **byte-identical** to `dist/autofish.user.js` — 692,120 bytes / SHA-256
`63e88762…`, full content identical. Directly writing the tracked dist still fails with Windows
**EPERM**; that lock blocks the in-place rebuild, not the artifact, which is verified current.
Published under the owner's explicit 2026-12-02 ship approval; this waiver is not a Chromium + Firefox pass.

**3.9.87 result (2026-12-02):** fast-forward push `0721529..d8246f2` on `main`; CI run `46803715932`
succeeded at the exact SHA; tag `v3.9.87` → `d8246f2`; source release `03:36:54Z`, mirror
`03:37:31Z`; both assets **692,120 bytes** / SHA-256
`63e88762552567af7671ae9eff111aa372663bc2201815e5273f0d45991367c3`; `releases/latest` resolves to
`v3.9.87`; `release.js --check` exit `0`. Fresh-profile stable install **PASS** in 13.3 s:
Tampermonkey 5.5.1, stable `@updateURL` present, `__fish.version` 3.9.87, `__panel.mounted` true,
guard 0 errors, panel 266 × 487 px (sign-in screen). Firefox remains unverified and deferred.

## Before the tag

- [x] `package.json`, the `dist/autofish.user.js` header and the core `F.version` report the same version.
- [x] **Owner release decision recorded (2026-12-02).** The 3.9.87 Chromium A/B is release-ready: 1459 drawer **142.9 median fps / p95 7.1** and expanded **143.2 / 7.1**; 1179 drawer **143.4 / 7.1** and expanded **143.2 / 7.1**. The drawer is game/temporal variance, not panel-owned. **Known residuals accepted, not passes:** panel tick p95 **10.57 >4 ms**, the earlier game-caused worst tails, and the 1179 collapsed/Diagnostics/drawer worsts from the original matrix. **Firefox is deferred by owner decision to the next version and is unverified.** This waiver is not a Chromium + Firefox pass.
- [x] **Final local gates (2026-12-02):** `npm run typecheck` exit 0; `node --test` **641/641**; `node --check` clean on `dist/autofish.user.js` and `build-userscript.js`; all **41** `docs/perf/*.json` files parse; `git diff --check` clean. The artifact remains **692,120 bytes** / `63e88762…` and reports 3.9.87.
- [x] `npm run typecheck`, `node --test` and `node build-userscript.js` pass; the committed `dist/` matches a fresh build. **Current 3.9.87: typecheck and 641/641 tests pass; CI and `node scripts/release.js` verified the fresh build matches the committed dist (692,120 bytes / `63e88762…`); only the local in-place dist write remains blocked by Windows EPERM.**
- [x] `README.md`, `AUTOFISH.md`, `install.html` and the new release notes link the stable URL. No public install uses a `releases/download/v<version>/...` asset.
- [x] The release commit carries a `HeyLoey-Milestone:` trailer, the tag is on that commit, and CI is green.

## Publish

- [x] Create the source release with `dist/autofish.user.js`.
- [x] `node scripts/release.js` publishes the mirror and prints `latest URL ... match (anonymous)`.
- [x] `node scripts/release.js --check` is green.

### Release consistency gate (PromptKit 2.12.0 manifest)

- [ ] `docs/releases/<version>.json` records the real tag, commit, CI run, asset size/SHA-256, source and mirror URLs, and names every current-status surface that exists in `status_owners` — since 2.12.0 (#897) that is `README.md`, `docs/STATE.md`, and the active release note `docs/releases/<version>.md`. Each owner's `RELEASE-STATUS` block must project the same six values. Visible `Current release:` / `Shipped:` / `Status:` lines outside the block are also checked once the manifest is `published` (a stale line fails even with a fresh block), so update the README lines and the STATE `**Status**:` line to the published version in the same change.
- [ ] `bash .promptkit/scripts/validate-release-manifest.sh --root . --manifest docs/releases/<version>.json` exits 0 (`VALID|...|OWNERS=3`).
- [ ] `bash .promptkit/scripts/check-doctor.sh --release --manifest docs/releases/<version>.json` exits 0 with `release-consistency MATCH` on `manifest`, `package_version`, `git_tag`, `github_release` and `asset_hash`.
- [ ] Keep exactly one `docs/releases/*.json` for the default run. The glob is **not recursive**, so the superseded manifest must move out of `docs/releases/` (for example `docs/releases/archive/3.9.105.json`) or be deleted — a second file there makes both the validator and `check-release-manifest.js` exit 2. `--manifest PATH` overrides discovery for one-off checks.
- [ ] CI also fetches `mirror_url` and compares its size and SHA-256 with the manifest (`node scripts/check-release-manifest.js --mirror`), closing the gap `doctor --release` leaves when it records the URL without fetching it; `node scripts/release.js --check` remains the full source↔mirror proof after a publish.
- [ ] Run this after the tag and releases exist. A `candidate` manifest for an untagged version reports `STALE` by design, so it is not a PR-CI gate.
- [ ] CI runs the vendored `scripts/validate-release-manifest.sh` (a byte-identical copy of the kit script, because `.promptkit/` is gitignored) and `node scripts/check-release-manifest.js`, which fails when the manifest's version, tag, asset path, size or SHA-256 no longer matches `package.json` and `dist/autofish.user.js`. The suite also fails if the vendored copy diverges from the installed kit; after a PromptKit upgrade, re-copy it with `cp .promptkit/scripts/validate-release-manifest.sh scripts/`. Drift in the manifest, its owner block, or the shipped build fails the build. While the manifest is `candidate` or `approved`, `check-release-manifest.js` checks only the version and prints `asset=deferred until tagged|mirror=deferred` — the validator requires the asset and mirror fields to stay empty until tagging — so the version-bump commit passes before anything is tagged or published.
- [ ] The CI job `release` (push to `main` only) installs the pinned courier (`npx --yes promptkit-os@2.12.0 --balanced .` with `ENGINE_ID_EXPECTED_SHA` set to the installed kit's tarball digest, `33ab906e…acb51f` for 2.12.0), `cmp`s the vendored validator against the freshly installed kit, recreates `main` with its upstream, and verifies the mirror asset (`node scripts/check-release-manifest.js --mirror`). It then reads the manifest status: `candidate`/`approved` runs `bash .promptkit/scripts/check-doctor.sh` (ordinary governance) so an unpublished push can be green; `tagged`/`published` runs `bash .promptkit/scripts/check-doctor.sh --release` with `GH_TOKEN` and `PK_DOCTOR_GH_TIMEOUT=30` and must print `release-consistency MATCH` on all five surfaces. The job timeout is 10 minutes because the GitHub stage can take up to 7 × (30 s + 5 s) = 245 s. Pull requests skip the job. `tests/ci-release-status.test.js` pins both paths.
- [ ] **Schema v2 (from the next release, #898).** Start the next manifest from `docs/releases/next-manifest-v2.example.json.tmpl` (`schema_version: "2"`; the `.tmpl` suffix keeps it out of the `docs/releases/*.json` glob, which the validator and `check-release-manifest.js` both treat as manifests). Fill the two marked fields when you copy it in: `commit_sha` takes the full `HEAD` SHA at creation (the validator requires a 40/64-char SHA even at `candidate`), and `approval_ref` takes the human authorization evidence when the manifest is approved (an `https` URL, `#123`, `owner/repo#123`, or a relative `.md` path; keep it empty at `candidate`). It adds structured `waivers` (one entry per skipped gate: `gate`, `status: "waived"`, `reason`, `approved_by`, `approved_at`, `defer_to` later than `version`, `evidence_ref`) plus split `source_published_at` / `mirror_published_at` (`published_at` must equal the latest surface). Doctor renders waivers as `WAIVED`, never passed. Fill `waivers` only after approval: at `candidate` they must be empty, and a waiver `approved_at` later than the manifest `approved_at` fails. Do not rewrite the published 3.9.112 (v1) manifest.
- [ ] 3.9.105 result (2026-12-07 UTC): run `47920037404` green — `release-consistency MATCH` (`manifest`, `package_version`, `git_tag`, `github_release`, `asset_hash`), `branch-freshness OK`, `version SKIP(not-a-git-install)`; `test` and `typecheck` green too. Run `47922363685`, after the mirror step landed, is green as well: `MANIFEST_CONSISTENT … size=970895|sha256=72a3a5f5…|mirror=verified`, followed by the same `release-consistency MATCH`; the earlier run predates that check, so 3.9.105's documented evidence now covers the mirror bytes.

**3.9.105 backfill (2026-12-08):** [3.9.105.json](3.9.105.json) was added after publication from the real tag (`v3.9.105` → `de4c43cd…`, tagged `2026-12-07T09:52:03Z`), source release (`09:53:39Z`), public mirror (`09:54:12Z`) and asset facts (970,895 bytes / `72a3a5f5…`). `created_at` and `approved_at` are bounded to the tag instant because Gate 1's wall clock was not recorded. Evidence: validator `VALID|MANIFEST=docs/releases/3.9.105.json|STATUS=published|OWNERS=1` exit 0; `doctor --release` `release-consistency MATCH` (all five surfaces) exit 0.
### Bump-commit runbook (proven in a scratch clone 2026-12-07)

The version bump must pass both checks while nothing is tagged or published. Proven on a clone of `d882ca5` + `459e4f5`; repeat in this order:

1. Bump `package.json` `version` and the `AUTOFISH.md` `Status:` line, then run `node build-userscript.js` so `dist/` carries the new header.
2. Move the superseded manifest out of the default glob: `mkdir -p docs/releases/archive && git mv docs/releases/3.9.105.json docs/releases/archive/`.
3. Write `docs/releases/3.9.106.json` with `status: "candidate"`, `tag: "v3.9.106"`, `commit_sha` set to the current `HEAD` (a commit cannot contain its own SHA; replace it with the tag commit at publication, as the 3.9.105 backfill did), and the pre-tag shape the validator requires: `approval_ref`, `ci_run_url`, `source_url`, `mirror_url`, `asset_path`, `asset_sha256`, `approved_at`, `tagged_at`, `published_at` all `""`, and `asset_size_bytes: 0`. `null` is rejected — these fields must be empty strings or zero.
4. Project the same values into the `RELEASE-STATUS` block in `docs/STATE.md` (`status: candidate`, `asset_size_bytes: 0`, empty `asset_sha256`) and change the prose `autofish <old-version>` to the new version.
5. Add `docs/releases/3.9.106.md` and list it in `docs/README.md`.
6. Gates: `bash scripts/validate-release-manifest.sh --root .` prints `VALID|…|STATUS=candidate|OWNERS=3`; `node scripts/check-release-manifest.js` prints `MANIFEST_CONSISTENT|…|status=candidate|asset=deferred until tagged|mirror=deferred` and exits 0; `node --test` and `npm run typecheck` pass.
7. Commit, tag that commit `v3.9.106`, and push branch and tag together (`git push origin main --follow-tags`) so the tag exists when the run starts.
8. After tagging, record the tag commit's SHA in the manifest and `RELEASE-STATUS` and set `created_at` to the tag instant, then commit that record — the tag itself does not move. Publish the source release, then `node scripts/release.js`, then rerun any red `release` job. `doctor --release` stays red until the tag, GitHub release, asset and mirror all exist, and `--mirror` 404s until the mirror is published.

Dry-run facts: the 3.9.106 rebuild is 970,895 bytes / `d66052db…` (same size as 3.9.105 because the version digits are the same length), a candidate manifest validates and defers the asset and mirror checks, and the same file marked `published` with empty fields fails with exit 1.

## Stable install (blocking)

- [x] Run `node scripts/fresh-profile-check.js` (add `--version X --url <asset>` for an older build). It provisions Chrome for Testing + Tampermonkey 5.5.1 in a temporary profile, enables **Allow User Scripts**, installs the URL, and fails unless `__fish.version`, `__panel.mounted` and `__panel.guard()` agree; it reports the panel box. The manual bullets below remain the fallback.

- [ ] In a fresh Tampermonkey profile, open the stable URL above - not a versioned asset - and let Tampermonkey install it.
- [ ] The Tampermonkey dashboard lists the new version, and the script's **Update URL** field is the stable URL above.
- [ ] In Chrome 138+, enable **Allow User Scripts** for Tampermonkey in `chrome://extensions` before the panel check.
- [ ] A separate `app.lofi.town` tab mounts the new panel version; the panel header and `__fish.version` agree with it.
- [ ] A versioned asset is never offered as an install link. Current builds carry the stable URL above as `@updateURL`, and Tampermonkey 5.5.1 honors it; fresh versioned 3.9.75 and 3.9.79 installs both updated to 3.9.82 (2026-11-29). The stable URL stays the only public install link because it always serves the newest build and is the safe path for older builds whose header points elsewhere.

## After publishing

- [x] The release notes record the publish time, asset size/SHA-256 and the stable-install result.
- [x] `README.md` names the new version and notes, and `docs/STATE.md` records the release.

**3.9.83 result (2026-12-01):** publishing checks **passed**; fresh-profile install/panel **passed** from the tagged asset (automated, 2026-12-01). Source and mirror releases are published
from tag `v3.9.83` → `c000e36`; CI runs `46546848059` (PR) and `46547202444` (`main`) succeeded at that commit; the source release
published `2026-12-01T00:58:02Z` and the mirror `2026-12-01T01:15:37Z`; both assets are 669,778 bytes /
sha256 `e6df637c…`; the anonymous stable URL returned HTTP `200` with header `3.9.83` and bytes identical to the tagged build;
`node --check` passes on the served bytes; and `node scripts/release.js --check` exited `0` with "both releases match the tagged build"
from a clean `main` checkout. The served header targets `@match https://app.lofi.town/*` with the stable `@updateURL` and `@grant none`.
**Fresh-profile install and panel mount for 3.9.83 — passed (2026-12-01, automated, tagged asset).** `node scripts/fresh-profile-check.js --version 3.9.83 --url https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/download/v3.9.83/autofish.user.js` installed the tagged asset into a temporary Chrome for Testing 158.0.8127.88 profile with Tampermonkey 5.5.1 and reported `__fish.version` 3.9.83, `__panel.mounted` true, `__panel.guard()` 0 tick errors and a 266 × 487 px panel (sign-in screen). The asset's header carries the stable `@updateURL`; the stable URL itself now serves 3.9.84, so a historical stable-URL install of 3.9.83 cannot be replayed. This verifies the serving path only, not a seated game session or a populated trophy store. No shipped-code defect was found; the release was
not re-cut. Still owed at landing: sync the final notes to both release bodies (they still carry the pre-publication wording) and rerun `node scripts/release.js --check`. `install.html` is unchanged: its 3.9.75/3.9.79 → 3.9.82 note is accurate history and there is no 3.9.83 update-path evidence to add.

**3.9.82 result (2026-11-29):** publishing checks **passed**. Source and mirror releases are published
from tag `v3.9.82` → `29e727e`; CI run `46313991575` succeeded at that commit; the source release
published `2026-11-29T21:46:56Z` and the mirror `2026-11-29T21:47:26Z`; both assets are 646,519 bytes /
sha256 `f0a9af6b7…`; the anonymous stable URL serves the tagged build; and
`node scripts/release.js --check` exited `0` with "both releases match the tagged build".
**Fresh-profile install and panel mount for 3.9.82 — passed (2026-11-29).** In a brand-new isolated
Chrome for Testing `158.0.8127.88` profile with Tampermonkey `5.5.1`, **Allow user scripts** was enabled
before the stable URL installed **3.9.82**; the dashboard listed `3.9.82 / 646 KB`, and the editor
carried `@version 3.9.82` with the stable `@downloadURL` and `@updateURL`. Loading `https://app.lofi.town/`
landed on the sign-in screen, where `window.__panel.mounted` was `true`, `#autofish-panel` measured
266 × 428 px, the closed-shadow header read **AutoFish v3.9.82**, `window.__fish.version` returned
`3.9.82`, and `window.__panel.guard()` reported 0 tick errors. The empty trophy viewer showed
`Trophy cards · 24h from catch · default`, the trophy-only capture scope, and
`0/40 saved · cards expire 24h after catch`, with no `to clean` and a disabled Clean. This verifies the
sign-in screen only, not a seated game session or a populated trophy store; the browser was headless
and its temporary profile was removed afterwards. No shipped-code defect was found; the release was
not re-cut.

**Update path 3.9.79 → 3.9.82 — passed (2026-11-29).** In a brand-new isolated Chrome for Testing `158.0.8127.88` profile with Tampermonkey `5.5.1`, installing the versioned `v3.9.79` asset showed that asset as the install SOURCE and the current stable URL as `@updateURL`; the dashboard listed `3.9.79 / 628 KB`, and **Settings → Updates → Update URL** stored the stable URL. **Check for userscript updates** moved the dashboard to `3.9.82 / 646 KB`; the editor then carried `@version 3.9.82` with the stable `@downloadURL`/`@updateURL`, and the settings Update URL stayed stable. Repeating with the `v3.9.75` asset (`3.9.75 / 542 KB`) also updated to `3.9.82 / 646 KB`, superseding the earlier versioned-install warning for builds carrying the current stable header. Headless; install/update metadata was read directly, not from a screenshot; the isolated profile was removed.

**3.9.79 result (2026-11-29):** publishing checks **passed**. Source and mirror releases are
published from tag `v3.9.79` → `c3b31c0`; CI run `46238845461` succeeded at that commit; the source
release published `2026-11-29T07:37:51Z` and the mirror `2026-11-29T07:38:05Z`; both assets are
628,140 bytes / sha256 `d49ba1c3…`; the anonymous stable URL returned HTTP `200` with header/core
`3.9.79`; and `node scripts/release.js --check` exited `0` with "both releases match the tagged
build". **Fresh-profile install and panel mount for 3.9.79 — passed (2026-11-29).** In a brand-new
isolated Chrome for Testing `158.0.8127.88` profile with Tampermonkey `5.5.1` and Chrome's **Allow
User Scripts** enabled, Tampermonkey **Utilities → Import from URL** installed the stable URL; the
install confirmation showed **3.9.79** with the stable `@downloadURL` and `@updateURL`, and the
dashboard listed `3.9.79 / 628 KB`. Loading `https://app.lofi.town/` landed on the sign-in screen,
where `window.__panel.mounted` was `true`, `#autofish-panel` measured 266 × 472.875 px (expanded),
the header read **AutoFish v3.9.79**, `window.__fish.version` returned `3.9.79`, and
`window.__panel.guard()` reported 0 tick errors. The focus toggle showed `data-focus-mode="1"` and
the honest **waiting for the game UI** status (`promptMask()` `eligible:false, reason:"no-surface"`);
all seven chime tiers were disabled with `aria-disabled="true"`, no green `on` class, and the
required title while the master was off; focusing the trophy search and typing `betta` set the field to
`betta` while document/window keydown, keyup and keypress logs stayed empty. This verifies the
sign-in panel, not a seated game session or trophy-store interaction. No seated prompt clear was
re-run, so actual focus hiding and the `prompt hidden`/merged states remain the earlier live
evidence. No shipped-code defect was found; the release was not re-cut.

**3.9.78 result (2026-11-29):** publishing checks **passed**. Source and mirror releases are
published from tag `v3.9.78` → `353cf39`; both assets are 613,667 bytes / sha256
`1e37fb44…`; the anonymous stable URL returned HTTP `200` with header/core `3.9.78`; and
`node scripts/release.js --check` exited `0` with "both releases match the tagged build".
**Fresh-profile install and panel mount for 3.9.78 — passed (2026-11-29).** In a brand-new isolated
Chrome for Testing `158.0.8127.88` profile with Tampermonkey `5.5.1` and Chrome's **Allow User
Scripts** enabled, opening the stable URL installed **3.9.78**; the dashboard listed
`3.9.78 / 613 KB`, and the script editor's installed header showed `@version 3.9.78` with the stable
`@updateURL` above. Loading `https://app.lofi.town/` landed on the sign-in screen, where
`window.__panel.mounted` was `true`, `#autofish-panel` measured 266 × 442 px, the panel header read
`v3.9.78`, `window.__fish.version` returned `3.9.78`, and `window.__panel.guard()` reported 0 tick
errors. This verifies the mount on the sign-in screen, not a seated game session or trophy-store
interaction.

**3.9.77 result (2026-11-29):** the fresh-profile installation and panel-mount result **passed**. In a brand-new isolated Chrome for Testing `158.0.8127.88` profile with Tampermonkey `5.5.1`, enabling Chrome's **Allow user scripts** and opening the stable URL installed **3.9.77**; the dashboard listed `3.9.77 / 561 KB`, and the editor's **Settings → Updates → Update URL** stored the stable URL above. Loading `https://app.lofi.town/` in that profile landed on the sign-in screen, where `window.__panel.mounted` was `true`, `#autofish-panel` was present at 266 × 403 px, and both the panel header and `window.__fish.version` read `3.9.77`. This verifies the fresh-profile panel mount on the sign-in screen, not a seated game session or trophy-store interaction. The earlier claim that a versioned 3.9.75 install answered "No update found" is superseded: the 2026-11-29 recheck showed that asset already carried the current stable `@updateURL`, and a fresh Tampermonkey 5.5.1 install updated to 3.9.82.
