<div align="center">

# lofi.town AutoFish

**Stop clicking the reel dial: one userscript runs the [lofi.town](https://app.lofi.town/) fishing loop with no server and no build step.**

[![Latest release](https://img.shields.io/github/v/release/lowqualityloey/lofitown-autofishing-dist?label=release&style=flat-square&color=5ad18b)](https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/latest)
[![Single-file userscript](https://img.shields.io/badge/userscript-single--file-5ad18b?style=flat-square)](https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/latest/download/autofish.user.js)
[![Desktop only](https://img.shields.io/badge/platform-desktop%20Chrome%20%7C%20Edge-9aa4ae?style=flat-square)](#limits-and-requirements)

[Why AutoFish](#why-autofish) · [Install](#install-and-first-catch) · [Status](#status) · [Troubleshooting](#nothing-happened) · [How it works](#how-it-works) · [Limits](#limits-and-requirements) · [Local capture](#optional-local-capture) · [Development](#development) · [Documentation](#documentation)

<img src="docs/images/live/2026-12-16/3.9.119-synced-species.png" alt="Fresh AutoFish 3.9.119 live screenshot, 2026-12-16: the panel reads RUNNING with 27 catches and 142 presses, Species 225/232 synced from the game collection with Shiny 50, the local ledger line Last run +0 new species, and the sync state default · game collection · synced" width="100%" />

<sub>Fresh 3.9.119 live capture, 2026-12-16: synced Species 225/232 with Game collection · Shiny 50 and the local ledger line; raw evidence in the [owner live check note](docs/reviews/2026-12-16-owner-live-checks-3.9.119.md).</sub>

</div>

One userscript holds the bot, the panel, the session clock and the catch ledger. Install it in Tampermonkey, reload the game, sit by the water and press **Start**.

**Install the stable build:**

```text
https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/latest/download/autofish.user.js
```

**Current release:** 3.9.131 · published 2026-12-26 · 3.9.132 candidate (unreleased) · [what changed](#status) · [MIT](LICENSE) · not affiliated with lofi.town, use at your own risk.
<!-- RELEASE-STATUS:START -->
version: 3.9.132
tag: v3.9.132
commit: 86904f10d2a73541c91fa64b628bae64bd1ab7ed
status: candidate
asset_size_bytes: 0
asset_sha256:
<!-- RELEASE-STATUS:END -->

Requires a desktop Chrome or Edge browser with [Tampermonkey](https://www.tampermonkey.net/), the game open, and a character you can seat. Firefox is not supported and is not claimed; browser support is Chrome/Edge only. The Firefox live gate was retired as not supported on 2026-12-18 (D1 Option B; never called passed); the [3.9.120 measured fail](docs/reviews/2026-12-17-firefox-live-3.9.120.md) stays historical.

## Why AutoFish

- **One file, no server to fish.** The userscript contains the bot, panel, session clock, ledger and settings. `fishserve` is optional and only adds overnight capture.
- **It installs from a fixed, public URL.** The recommended install needs no build step, no bookmarklet and no GitHub account; Tampermonkey checks the release URL and keeps your settings.
- **It pauses instead of pretending.** A hidden tab or a standing character pauses the session; after the hidden-tab limit (2 minutes by default) the session ends. The banner names the reason and the next step, and after three minutes with no prompt or dial on a visible page it says to reload the game tab and sit by the water. The diagnostics panel reports what the bot can see.
- **The evidence stays local.** Catch history, profiles and daily time budgets live in your browser. The optional server receives snapshots, not gameplay control.

The obvious alternatives are doing the loop manually or using another lofi.town automation bot. AutoFish is for a desktop browser you can leave visible: it adds a panel and local ledger, keeps the bot in one userscript, and needs no server or build step. Use manual fishing or another tool if you need mobile or headless operation, cannot leave the window uncovered, or do not want to take the automation risk.

## Install and first catch

> [!IMPORTANT]
> AutoFish needs a desktop browser with Tampermonkey, the game open at <https://app.lofi.town/>, and a character you can seat. Phones are not supported.

1. Install Tampermonkey and pin it to the toolbar.
2. In Chrome 138 and later, open `chrome://extensions`, open Tampermonkey's **Details**, and turn on **Allow User Scripts**. Without this step Tampermonkey installs the script but the page cannot run it.
3. Open the stable release URL and let Tampermonkey install it:

   ```text
   https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/latest/download/autofish.user.js
   ```

   Use this stable `releases/latest/download/` URL: it always serves the newest build and is the canonical install link. Current builds carry this same URL as `@updateURL`; fresh versioned 3.9.75 and 3.9.79 installs both updated to 3.9.82 with Tampermonkey 5.5.1. Older builds whose header points elsewhere should use the stable link.

4. Reload the game with **F5**. The AutoFish panel appears in a free corner, usually top-left.
5. Click a chair, bench or stool at the water's edge and wait for the game's own **CAST!** prompt. The bot cannot seat you.
6. Press **Start** on the panel. The badge changes to **RUNNING** and `presses` starts climbing.

There is no shell command for the basic install; step 3 is the URL. After installation, verify it with the panel header (`v3.9.131`) or this browser-console command:

```js
__fish.version
// "3.9.131"
```

### Nothing happened?

| What you see | What it means |
| :--- | :--- |
| No panel | The script is not running. Check the Tampermonkey icon shows **1** for lofi.town, then reload. |
| **IDLE** after Start | The page is hidden, or the character is not seated. Bring the tab forward and sit by the water. |
| Footer: *clock paused - nothing to bite* | The character is standing. Sit down; the session resumes. |
| Banner: *gift box — open it and claim the Town Key to continue* | A world gift box is blocking the cast prompt. The bot opens and claims only a proven Town Key; if it says *claim it yourself*, claim or close the box, then Resume. It never walks to a box or buys an upsell. |
| Counters climb, no catches | Usually a missed reel prompt. Press Stop, sit again, then Start. |
| Amber capture line | The optional fishserve stopped, crashed or moved. Fishing still works; restart it or click the line to enter the current origin. |
| Banner: *paused 14:32 · the tab was hidden · bring the tab back* | The banner names why the run paused and the next step: you paused it, the tab was hidden, the character was standing, a focus session, no bite for 10 minutes, the cast never landed, a nearby player blocked the spot, a profile was open, or a fishing result never arrived. |
| Banner: *detector blind for 3 min — reload the game tab, then sit on a chair by the water* | No CAST!/REEL! prompt or dial has been seen for three minutes on a visible page. Reload the game tab once, then sit by the water; the next prompt or dial clears the warning. |
| Badge says RUNNING but the timer is not moving | The watchdog revives a stopped core on its own. If it keeps happening, reload the game tab. After three revives in ten minutes the run stops instead of looping, and the session row records the guard diagnostics. |

## Status

**Candidate: 3.9.132, 2026-12-26, unreleased (draft PR).** Fish inventory sheet UX fix and List/Grid view: closed Rarity/Quality/Edit rules menus, empty banner and empty state stay hidden; the rules popover opens inside the sheet; Escape closes a menu first with focus return; search clear hides when empty; the no-results state offers Clear filters; a new optional List/Grid switch keeps selection and layout across reopen. Build **1,419,816 bytes / `f4b023b6…`** twice; full 1228/1228; typecheck 0; real Chromium checks at 1170×874 and 600×800; 3.9.132 injected into the live 26,460-row sell-shack tab: closed overlays hidden, menus/rules/filters work, grid 4 columns with 80/80 real fish sprites on the first page, selection, X/Escape/backdrop close; no fish moved or sold (sell screen closed during swap; injection temporary, reload returns to Tampermonkey 3.9.131); 26k timing not re-measured; focused panel tests now cover tabs, Aquarium Sell hidden, sort/direction and Show more. PR #42 (draft); CI run `51897767273` green for code+tests (`test`, `typecheck`; `release` skipped for a candidate); live/test/docs follow-up CI verified at handoff. No merge, tag, release or publish; 3.9.131 stays the published release.

**Published release: 3.9.131, 2026-12-26.** Tag `v3.9.131` → `e788b58` (lightweight GitHub reference, `03:08:40Z`); CI `51888351370` green; source `03:10:39Z`, mirror `03:11:12Z`, both **1,415,576 bytes / `5b4698a5…`**; anonymous stable URL HTTP 200 same bytes/hash, `@version 3.9.131`, stable `@updateURL` present; `releases/latest` serves 3.9.131; `release.js --check` 0; fresh-profile PASS 12.7 s (version 3.9.131, panel mounted 266×596 px, guard 0, stable `@updateURL` present). Ships fish inventory window, aquarium moves and smart sell plus wave 1–3 inventory-sheet performance work: read-only game-cache reader, formulas/top-50 set, smart-sell protections and plan, game-UI bridge with ≤500-fish batched jobs, list-lag wait, sold-only partial coins, progress card and Cancel; live 6 cheap Anchovy sold and cancel after batch 1; real 500-fish batch, full 11,751-pick sale and hand clicks not run. Three waivers (`speed-calibration-matrix`, `field-watch-runbook`, `secret-trophy-live-capture` E1 pending) deferred to 3.9.132, not passed; `firefox-live-session` retired.

**Prior release: 3.9.130, 2026-12-25.** Tag `v3.9.130` → `a895a75` (lightweight GitHub reference, `17:16:50Z`); CI `51820537306` green; source `17:19:24Z`, mirror `17:19:38Z`, both **1,247,703 bytes / `d579375d…`**; anonymous stable URL HTTP 200 same bytes/hash, `@version 3.9.130`, stable `@updateURL` present; `releases/latest` serves 3.9.130. `release.js --check` and local online `doctor --release` release stages were not run (no `gh` CLI or token in the release sandbox); fresh-profile check could not launch Chrome for Testing in the sandbox (`libglib-2.0.so.0` missing) and is not counted as passed. Ships Secret trophy card capture: one-slot padded card-frame snapshot and slot-first encoder, optional card-node probe (never crop geometry), actor input evidence, honest early-dismissal failures, bounded diagnostics ring, loop hold-input guard, additive `captureMeta` and shared `trophyDiagBuild`; no schema, detector, threshold, calibration or snapshot-cache change. Build **1,247,703 bytes / `d579375d…`** twice; full suite **1177** (1176 pass, 1 skipped); typecheck 0; docs 4/4; validator/manifest published; doctor 0 local; publication record `9566285`; final CI `51821787362` green (`doctor --release` passed); closeout commit `c3802c9`; final closeout CI `51822036514` green. Three waivers (`speed-calibration-matrix`, `field-watch-runbook`, `secret-trophy-live-capture` — live next-Secret gate E1 pending) are waived, not passed, deferred to 3.9.131; `firefox-live-session` retired.

**Prior release: 3.9.129, 2026-12-21.** Tag `v3.9.129` → `01aeac5`; CI `50807856944` green; source `13:11:20Z`, mirror `13:11:51Z`, both **1,225,494 bytes / `d01531c7…`**; `release.js --check` 0; fresh-profile PASS 13.4 s (version 3.9.129, panel mounted 266×589 px, guard 0, stable `@updateURL` present); `releases/latest` serves v3.9.129. Ships the readUI CSS frame cache (cached detector CSS frame with resize/RO/canvas invalidation) and the A3 Option B harness/capture records. Build **1,225,494 bytes / `d01531c7…`** twice; full suite **1149/1149**; typecheck 0; docs 4/4; doctor 0. Live A3 Option B re-capture on 3.9.129 **PASSED C1–C5** (2 windows/side, 0 rejected; lockDial +10.75%, clean 60 s profile 8.22%). W1 overall awaits owner acceptance; W2 unchanged. Both carried owner live gates (`speed-calibration-matrix`, `field-watch-runbook`) are **waived, not passed** in the 3.9.129 manifest, deferred to **3.9.130**. [Public release](https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/tag/v3.9.129). Details: [docs/releases/3.9.129.md](docs/releases/3.9.129.md).

**Prior release: 3.9.128, 2026-12-20.** Tag `v3.9.128` → `0e16663`; CI `50673363271` green; source `20:05:54Z`, mirror `20:06:33Z`, both **1,211,864 bytes / `c509343f…`**; `release.js --check` 0; fresh-profile PASS 13.6 s (version 3.9.128, panel mounted 266×589 px, guard 0, stable `@updateURL` present); `releases/latest` serves v3.9.128. Ships the authorized W1 runtime performance repair candidate: A2 displayed-timer `panelSignature` semantics, guarded unchanged DOM writes, Diagnostics report caching/refresh, reduced layout work and explicit-invalidation `profileOpen` scan cache; A3 real-work counters, `profileOpen` scan cache and dense-surface early reject while keeping `nextBubbleAt`, thresholds, calibration, 40–90 ms throttle, 200 ms pixel-miss reuse, 66 ms snapshot cache and `tickPerf` accounting/percentile unchanged. Build **1,211,864 bytes / `c509343f…`** twice (two consecutive builds byte-identical); full suite **1140/1140**; typecheck 0; docs 4/4; doctor 0. Live evidence on the repaired candidate (`ea493f0c…`, same runtime source, 3.9.127 version stamp): W1 idle **PASS**; A2 **NOT PASSED** (2 of 3 fresh windows accepted, p95 18.4 / 7.7 ms > 4 ms gate; window 3 failed `run-not-running` after the reload storm cap); A3 same-scene comparison and clean 60 s profile **not rerun** on the repaired candidate (published 3.9.127 baseline remained measured fail). No new W2 session ran. Both carried owner live gates (`speed-calibration-matrix`, `field-watch-runbook`) are **waived, not passed** in the 3.9.128 manifest, deferred to **3.9.129**. Details: [docs/releases/3.9.128.md](docs/releases/3.9.128.md).

**Prior release: 3.9.127, 2026-12-20.** Tag `v3.9.127` → `7041b54`; CI `50637552044` green; source `14:30:42Z`, mirror `14:31:05Z`, both **1,205,676 bytes / `c33d0548…`**; `release.js --check` 0; fresh-profile install/panel **PASS in 12.8 s** (version 3.9.127, panel mounted 266×589 px, guard 0, stable `@updateURL` present); `releases/latest` serves v3.9.127. Build **1,205,676 bytes / `c33d0548…`** twice; version stamp 3.9.127; full suite passed (1136 pass, 1 skipped); typecheck 0; docs 4/4; doctor 0. Ships three changes: the PiP control/status truth slice (always-visible controls in preview and fallback, Reload game on stuck holds, richer chip and fallback facts, 5 s frozen-preview warning; commit `cb2e419`), a 250-card rolling 24h trophy cap (commit `fa91133`), and the Billy Bass animated-card capture fix (skip the 180 ms steady hold, allow the flagged fallback at the 2500 ms settle cap; commit `ae40889`). No live checks ran for 3.9.127. Two carried owner live gates (speed/calibration matrix, field-watch runbook) are waived in the **3.9.127** manifest, deferred to **3.9.128**, and **not passed**. [Public release](https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/tag/v3.9.127). Details: [docs/releases/3.9.127.md](docs/releases/3.9.127.md).

**Prior release: 3.9.126, published 2026-12-20.** Tag `v3.9.126` → `343eb85`; source and mirror both **1,196,671 bytes / `1c4318af…`**, source `07:01:30Z`, mirror `07:01:43Z`; CI `50594030035` green; `release.js --check` 0; fresh-profile install/panel **PASS in 21.7 s** (version 3.9.126, panel mounted 266×589 px, guard 0, stable `@updateURL` present); `releases/latest` serves v3.9.126. Ships one opt-in feature: a panel switch **Recover a stuck catch without reloading** (off by default). With it on, when a catch has had no result for 8 s and the game's input lock reads `waiting-for-result`, the bot makes one guarded call to the game's own no-result handler, verifies within 2 s that the lock is gone and the cast prompt is back, and continues the run without a reload. Bounded by nine guards, one call per catch and 3 calls per rolling hour; a failed check falls back to the published hold, reload and stop. The latch evidence and Diagnostics hold line gain eight measured fields, and a catch that got the call is never latched again. Build **1,196,671 bytes / `1c4318af…`**; two consecutive builds byte-identical; focused 247/247; full 1128/1128; typecheck 0; docs 4/4; doctor 0. Live gate passed 2026-12-20 on the owner's game tab: one call, verified in 305 ms, hold 0.45 s, no reload, next catch 43 s later. Two carried owner live gates (speed/calibration matrix, field-watch runbook) are waived in the **3.9.126** manifest, deferred to **3.9.127**, and **not passed**. [Public release](https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/tag/v3.9.126). Details: [docs/releases/3.9.126.md](docs/releases/3.9.126.md).

**Prior release: 3.9.125, published 2026-12-18.** Tag `v3.9.125` → `b3cbafd`; source and mirror both **1,178,327 bytes / `04579da5…`**, source `17:58:33Z`, mirror `17:59:10Z`; CI `50354987329` green; `release.js --check` 0; fresh-profile install/panel **PASS in 13.0 s** (version 3.9.125, panel mounted 266×589 px, guard 0, stable `@updateURL` present); `releases/latest` serves v3.9.125. Ships the unlimited kept trophy collection (`kept` store, `Kept` tab, scoped clear), the 100-card rolling cap, the Firefox unsupported scope (Chrome/Edge only) and the live-evidence harness with stub tests and W1/W2 runbook (stub-tested only; no live run). Build **1,178,327 bytes / `04579da5…`**; two consecutive builds byte-identical; full 1105/1105; typecheck 0; docs 4/4; doctor 0. Two owner live gates (speed/calibration matrix, field-watch runbook) are waived in the **3.9.125** manifest, deferred to **3.9.126**, and **not passed**; `firefox-live-session` is retired under D1 Option B and never called passed; no live checks ran for 3.9.125. [Public release](https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/tag/v3.9.125). Details: [docs/releases/3.9.125.md](docs/releases/3.9.125.md).

**Prior release: 3.9.124, published 2026-12-18.** Tag `v3.9.124` → `5991a3e`; source and mirror both **1,172,280 bytes / `771a11ed…`**, source `04:50:28Z`, mirror `04:51:27Z`; CI `50227503709` green; `release.js --check` 0; fresh-profile install/panel **PASS in 14.2 s** (version 3.9.124, panel mounted 266×589 px, guard 0, stable `@updateURL` present); `releases/latest` serves v3.9.124. Ships two follow-ups: art-trimmed trophy captures keep the largest visible crop up to the game-view edge (PNG saved, `captureArtClipped: true`, `captureClipped: false`; a frame within 4 px of the edge still saves no PNG; `Art trimmed` badge stays; viewer note says part of the art at the game-view edge was cut while the card frame is complete; Download returns the stored PNG), and the PiP unsupported message names desktop Chrome, Edge, or Brave and reports whether the Document Picture-in-Picture API is missing. Build **1,172,280 bytes / `771a11ed…`**; two consecutive builds byte-identical; focused trophy 26/26, PiP panel 13/13, PiP core 12/12; full 1093/1093; typecheck 0; docs 4/4; doctor 0. Three owner live gates (speed/calibration matrix, Firefox live session, field-watch runbook) are waived in the **3.9.124** manifest, deferred to **3.9.125**, and **not passed**; no live checks ran for 3.9.124. [Public release](https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/tag/v3.9.124). Details: [docs/releases/3.9.124.md](docs/releases/3.9.124.md).

**Prior release: 3.9.123, published 2026-12-18.** Tag `v3.9.123` → `b531cd0`; source and mirror both **1,171,859 bytes / `e4bcabdd…`**, source `00:04:04Z`, mirror `00:04:45Z`; CI `50188683114` green; `release.js --check` 0; fresh-profile install/panel **PASS in 15.3 s** (version 3.9.123, panel mounted 266×589 px, guard 0, stable `@updateURL` present); `releases/latest` serves v3.9.123. Ships off-by-default **Keep running in PiP**: one click opens a small always-on-top Document PiP window that mirrors the live game view so a hidden tab keeps fishing; returning to the lofi.town tab leaves PiP open, the preview attached, the switch on and the run in its current state until the switch is turned off or the PiP window's own X is clicked (both show `PiP closed — live view off` and leave the run running; closing while hidden restores `PiP closed — normal hidden pause is back`). The candidate black `Playing in PiP` cover was measured A/B/A and removed because it saved no CPU or RAM (visible cover-on CPU +9.0%, hidden +7.8%, RAM effectively unchanged). Build **1,171,859 bytes / `e4bcabdd…`**; three owner live gates (speed/calibration matrix, Firefox live session, field-watch runbook) are waived in the **3.9.123** manifest, deferred to **3.9.124**, and **not passed**; the PiP live check passed in Ego Lite (Chromium 158) ([PiP live check note](docs/reviews/2026-12-17-3.9.123-pip-live-check.md)). [Public release](https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/tag/v3.9.123). Details: [docs/releases/3.9.123.md](docs/releases/3.9.123.md).

**Prior release: 3.9.122, published 2026-12-17.** Tag `v3.9.122` → `d2b021d`; source and mirror both **1,125,206 bytes / `70d66c88…`**, source `07:14:48Z`, mirror `07:15:05Z`; CI `49998781286` green; `release.js --check` 0; fresh-profile install/panel **PASS in 15.2 s**. Fixes the named panel render costs (A2: ledger paint memo, one health key per paint, cached display CSS size, guarded writes) and bubble-scan idle cost (A3: negative pixel-miss reuse with exact prompt bypass; hits never cached). The published manifest records three waived live gates deferred to 3.9.123, all **not passed** (no live game/browser session for the candidate). [Public release](https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/tag/v3.9.122). Details: [docs/releases/3.9.122.md](docs/releases/3.9.122.md).

**Prior release: 3.9.121, published 2026-12-17.** Fixes the **Last run** receipt summary: it now counts catches and losses from the compact `exportRun()` rows (`v`/`sp`/`r`/`t`) as well as the legacy row shape, so the panel no longer shows 0 catches and 0%. Build **1,120,563 bytes / `db6e2bcf…`**; source and mirror match, CI `49979820750` green, fresh-profile install/panel **PASS in 11.8 s**. [Public release](https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/tag/v3.9.121). Details: [docs/releases/3.9.121.md](docs/releases/3.9.121.md).

**Prior release: 3.9.120, published 2026-12-17.** Hardens the cached Species reload fallback: one query-cache pass accepts the saved snapshot after a reload when the live game queries carry the same account id, and rejects it when old and new account queries coexist. Build **1,119,826 bytes / `344847e8…`**; source and mirror match, CI `49945985715` green, fresh-profile install/panel **PASS in 13.5 s**. [Public release](https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/tag/v3.9.120). Details: [docs/releases/3.9.120.md](docs/releases/3.9.120.md).

**Prior release: 3.9.119, published 2026-12-16.** Combined the Batch A follow-ups and Batch B held-gate code: bounded cached game collection with cached Species hint/labels, `Old capture` trophy badge and safe same-group replacement, shared repair reload helper, Chrome/Edge-only claim, C1 structured calibration verdicts, A2 render caches and no neutral-tick layout reads, A3 bubble-scan fallback gating and manager cache, and A1 measurement prep. Build **1,118,930 bytes / `0adcd40b…`**; source and mirror match, CI `49785928433` green, fresh-profile install/panel **PASS in 11.7 s**. [Public release](https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/tag/v3.9.119). Details: [docs/releases/3.9.119.md](docs/releases/3.9.119.md).

**Owner live gates:** the fresh synced-Species README capture passed 2026-12-16, the cached Species reload check (D1) passed on the hardened 3.9.120 candidate on 2026-12-17 with Town Almanac closed ([live check note](docs/reviews/2026-12-17-cached-species-reload-3.9.120.md)), and the old trophy cards live check passed on 3.9.120. The PiP live check for 3.9.123 passed in Ego Lite (Chromium 158) ([PiP live check note](docs/reviews/2026-12-17-3.9.123-pip-live-check.md)). The in-place recovery live gate for 3.9.126 passed on 2026-12-20 on the owner's game tab with the game's answer held back for one catch (one call, verified 305 ms, hold 0.45 s, no reload); a natural stuck catch was not seen live. No live checks ran for 3.9.127. The 2026-12-20 live-gate run on 3.9.127 measured W1 fail (A2 p95 40.7/14.4/21.8 ms; A3 8.899 vs 0.7268 ms/call, `lowerPct -1124.41%`) and W2 not passed (L-09 and field-only catches pass; rest re-held). On the 3.9.128 repair candidate, W1 idle passed, A2 captured 2 of 3 fresh windows and failed p95 18.4/7.7 ms, and A3 was not rerun. The speed/calibration matrix and the remaining field-watch checks are waived in the **3.9.128** manifest, deferred to **3.9.129**, and **not passed**; the Firefox live gate is retired as not supported under D1 Option B (never called passed). Details and raw evidence: [owner live check note](docs/reviews/2026-12-17-owner-live-checks-3.9.120.md).

**Prior release: 3.9.117, published 2026-12-16.** The Species tab now reads the game's `fishingJournal` collection (read-only, no extra fetch), shows four location rows only, colors missing fish names by rarity, and labels the local-ledger fallback. Build **1,065,135 bytes / `f7d0aa63…`**; source and mirror match, CI `49715600290` green, fresh-profile install/panel **PASS in 15.0 s**. Installed 3.9.117 in BrowserOS Tampermonkey and checked live in lofi.town: `225/232`, four locations, 7 colored missing names, Flow run continued; after a reload the panel shows the labelled local-ledger fallback until Town Almanac → Fishing overview loads the game cache. [Public release](https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/tag/v3.9.117). Details: [docs/releases/3.9.117.md](docs/releases/3.9.117.md).

**Prior release: 3.9.116, published 2026-12-16.** Species shows Town Almanac location rows (Fishing Pier, Swamp, Volcano, Arctic), Event pages and Other rows, and a grouped missing list. Build **1,054,507 bytes / `9fd7c14a…`**; source and mirror match, CI `49696456613` green, fresh-profile install/panel **PASS in 9.9 s**. The in-game 3.9.116 tab check was pending and waived to 3.9.117; the installed 3.9.117 live check passed for the same panel. [Public release](https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/tag/v3.9.116). Details: [docs/releases/3.9.116.md](docs/releases/3.9.116.md).

**Prior release: 3.9.115, published 2026-12-15.** Trophy capture holds until two nearly identical inner-card frames are at least 180 ms apart, keeps the catch card open for the one bounded retry, and hardens single-shot finish; the native-size viewer and 1024 device-px capture cap remain. Build **1,040,381 bytes / `60614a48…`**; source and mirror match, CI `49498033693` green, fresh-profile install/panel **PASS in 11.5 s**. [Public release](https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/tag/v3.9.115). Details: [docs/releases/3.9.115.md](docs/releases/3.9.115.md).

**Prior release: 3.9.114, published 2026-12-15.** Trophy expiry pruning now applies only to the active profile, so a save or list in one profile cannot delete another profile's expired cards; a focused cross-profile regression test covers it. Build **1,036,989 bytes / `b64cafe8…`**; source and mirror match, CI `49467025955` green, fresh-profile install/panel **PASS in 12.0 s**. [Public release](https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/tag/v3.9.114). Details: [docs/releases/3.9.114.md](docs/releases/3.9.114.md).

**Prior release: 3.9.113, published 2026-12-15.** Trophy cards show the saved PNG at its natural size instead of enlarging it to 465 px, the capture cap is 1024 device px, and a two-frame size check holds the capture until the card stops growing. Build **1,036,830 bytes / `fd612ee0…`**; source and mirror match, CI `49444088361` green, fresh-profile install/panel **PASS in 12.0 s**. [Public release](https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/tag/v3.9.113). Details: [docs/releases/3.9.113.md](docs/releases/3.9.113.md).

**Prior release: 3.9.112, published 2026-12-11.** One bounded canvas click dismisses a Town Key reveal after the bot's own gift tap when no page dialog opens; build **1,030,679 bytes / `1c0f87ac…`**; source and mirror match, CI `48761784640` green, fresh-profile install/panel **PASS in 15.7 s**; the live Town Key dismissal was not observed (gate open, not passed; owner directed release). [Public release](https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/tag/v3.9.112). Details: [docs/releases/3.9.112.md](docs/releases/3.9.112.md).

**Prior: 3.9.107, published 2026-12-08.** A test/docs-only release: the GC-backed detached-node probe for the trophy drawer and log summary text nodes (1,014 row-subtree nodes and 6 log text nodes reclaimed, with positive and negative controls), **900/900**, `tsc --noEmit` clean, build **984,455 bytes / `ab06f72b…`**; source and mirror match, CI `48011968979` green, fresh-profile install/panel **PASS in 10.5 s**; runtime behavior is unchanged except the version stamp. [Public release](https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/tag/v3.9.107). Prior 3.9.106: tag `v3.9.106` → `d2937c1`; source and mirror **984,455 bytes / `88d16f8b…`**; CI run `47986547413` green; **899/899**; fresh-profile install and panel mount **PASS in 11.8 s**. [Public release](https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/tag/v3.9.106). Prior 3.9.105: [Public release](https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/tag/v3.9.105) · tag `v3.9.105` → `de4c43c` · **970,895 bytes** / `72a3a5f5…` on the source release, the mirror release and the anonymous stable URL · CI run `47794456061` green at that SHA · **877/877**, `tsc --noEmit` clean · fresh-profile install and panel mount **PASS in 22.0 s**. This is the build the install URL above serves: the re-seat reads the game's water raycast and the CAST prompt before it moves, takes the live route's `faceKey` or the next untried direction instead of a hard-coded key, reads every attempt back, ends two dry reads in the named seat pause, and a finished repair route no longer steers a later seat fix. It also no longer treats a re-sit `sit_up` as "already at the water" — 3.9.104's guard stalled the second direction on a dry seat, which the live pass caught. Live 2026-12-07 on a dry seat away from the shoreline: `face shore ArrowUp` → `face shore dry` → `face shore ArrowLeft` → `face shore dry` → `needs a seat {why:'re-seat exhausted'}`, two holds, no third walk.

**Prior: 3.9.103, 2026-12-07** · tag `v3.9.103` → `950d99e` · 966,473 bytes / `fc9e2e14…` · 864/864 at the tag. A repair never walks a seated character, a page with no readable game cannot spend the reload gate, and a wrong-facing seat gets one water-checked attempt. Release history is historical; candidate work is uncommitted until approved. The [release history](https://github.com/lowqualityloey/lofitown-autofishing-dist/releases) is the authority.

**Actively maintained, desktop only.** [AUTOFISH.md](AUTOFISH.md) carries the measurements each version was accepted on.

## How it works

The bot reads the game's rendered frames to find the **CAST!** and **REEL!** prompts, then presses the spinning reel dial at the moment the wedge crosses the pin. It uses a predicted crossing, re-arms after a proven new triangle, and falls back to a full-surface search if its remembered dial is wrong. Detection runs inside a wrapper around the renderer, because the prompts are painted into the game's canvas.

The panel has four surfaces:

- **Main controls** - `Start / Pause`, `Stop`, elapsed/remaining timer, catches, presses and today's time.
- **Catch history** - clickable `LEG` / `SEC` / `shiny·golden` trophy cards saved in a rolling 24h IndexedDB store (cards expire 24h after catch; up to 250 cards, and at most three copies per species and variant, so one common event fish cannot fill the store) plus a separate unlimited **Kept** collection (press Keep in the card viewer to move a card out of the 24h store; kept cards have no expiry and no card cap, and the Kept tab pages large collections lazily), 1-click `CSV` export, and a header update check every 6 hours.
- **Fish inventory** - a `Fish inventory` row under Catch history opens a window over the panel that reads the game's Town Almanac inventory cache (no fetch or token): search, tabs, rarity/quality/Shiny/Shards/Kept filters, sort, an optional List/Grid view switch, a 500-row cap with Show more, and a smart-sell plan that keeps protected fish (aquarium display top 50, Shiny, Epic and above, top qualities, shards, best copy per species, unknown). Move fish in or back and sell only through the game's own controls after a review and a Shiny confirmation tick; the game's inventory pause guard stops AutoFish while Town Almanac is open. The sheet, review/progress overlays and 500 ms timer live in `src/inventory-sheet.js`; view rows, filtered/sorted rows, selected rows and the smart-sell plan are cached until data, rules, filters, sort or selection change. On an unchanged snapshot, `analyze` reuses its last rows in memory. The reader stays stateless and fresh every tick; canonical ISO timestamps use a fast parse that falls back to `Date.parse`. Shipped in 3.9.131; the 3.9.132 candidate adds the List/Grid switch and fixes hidden menus and empty states.
- **Session & guards** - `Mode` (`Flow` / `Timed`), `Keep running in PiP` (off by default; one click opens a small always-on-top Document PiP window with a live mirrored game view, a compact translucent status chip (phase, slow/paused reason, frozen warning, catches, run time, catches/hour and last catch), icon-only glass Focus/Full view, Pause/Resume, Stop and Reload game buttons that auto-hide until the PiP window is focused, hovered or keyboard-focused (Reload game shows only when a stuck, blind or panel-error hold needs it), so a hidden tab keeps rendering and fishing while that window stays open; it **stays on when you return to the lofi.town tab** until you turn the switch off; turning the switch off closes PiP, clears the preview, restores the game and leaves the run running; closing the PiP window with its own X also turns the switch off and needs a fresh click to reopen; closing it while hidden restores normal hidden pause), `Stop when hidden`, `Cozier popup`, `Pause & hide in focus` (pauses the run and clears the CAST!/REEL! bubble plus the lure/bait icon when the game keeps them on a separate UI layer), `Resume after reload` (also enabling bounded <=2/h recovery from `waiting-for-result` game locks), `Rare catch chime` with independent tier toggles (Epic, Legendary, Secret, Golden, Shiny and HAL/CHR; plain Rare is silent), `Local capture` and `Profile`.
- **Diagnostics** - fps, frame times, accuracy and detector cost. Drag the header to move it; the `-` control collapses the panel to a small pill.

The panel header turns green when an update is available (click to update in Tampermonkey). Console power users can still toggle `fastFirstPress` via `__fish.tune({ fastFirstPress: true })`. The main actions use a small inline Lucide static-path set; the icons ship inside the userscript, so there is no icon font, runtime package, or CDN request. The trophy lightbox keeps its card visible while the arrows and the glass dock (metadata plus Keep, Download, Close) fade after three idle seconds; moving the pointer, focusing the dock, or pressing a key brings them back, and the card itself never fades. Download saves the stored PNG only; a clipped or missing capture disables it. A flat dark scrim keeps the game sharp behind the card, and a card whose art reaches the screen edge shows species art with an honest clipped-capture note instead of a silently cut PNG.

<p align="center">
  <img src="docs/images/live/2026-12-16/3.9.119-synced-species-panel-crop.png" alt="Fresh AutoFish 3.9.119 panel crop from the 2026-12-16 live capture: RUNNING, 20 min flow, 27 catches, 142 presses, Species 225/232 · 97% with tier and location rows, Game collection · Shiny 50 · Local ledger, Last run +0 new species, and the sync state default · game collection · synced" width="290" />
  <br />
  <sub>Panel crop from the same fresh 3.9.119 live capture showing the synced Species row (225/232, Game collection · Shiny 50, Local ledger · Last run +0 new species) and the sync state.</sub>
</p>

The local ledger tracks per-species counts and best weights, rarity totals, 60 day buckets, and per-profile daily budgets. It never requires the server. Historical field runs give a sense of the floor: the 3.9.27 run recorded 145 attempts, 144 catches (99.3%), 777/777 accepted presses, 258 dial hits and 0 misses; the 3.9.15 baseline was 126/133 (94.7%). These are measurements of those builds, not a guarantee for later builds. The full records and caveats are in [AUTOFISH.md](AUTOFISH.md).

## Limits and requirements

- **The tab must stay visible, unless PiP keeps it alive.** The game freezes its own timers when the page is hidden. AutoFish has an off-by-default **Keep running in PiP** control in **Session & guards** (added in 3.9.123). Click it to open a small always-on-top Document PiP window that mirrors the live game view, with a compact translucent status chip (phase, slow/paused reason, frozen warning, catches, run time, catches/hour and last catch), icon-only glass Focus/Full view, Pause/Resume, Stop and Reload game buttons that show while the PiP window is focused or hovered, and a 5 s frozen-preview warning. While that window stays open, the game tab keeps rendering and AutoFish keeps fishing in a background tab. Returning to the lofi.town tab leaves PiP open, the switch on and the preview attached, and leaves the run in its current state; turn the switch off to close PiP, clear the preview, restore the game and keep the run running (`PiP closed — live view off`). Closing the PiP window with its own X also turns the switch off because reopening needs a fresh click. Measured in Ego Lite (Chromium 158) on the final build (1,171,859 bytes / `e4bcabdd…`; the live checks ran on the same source before the 3.9.123 version stamp): one click opened PiP with 2 preview layers, `lastError: ""`, and guard `tickErrors: 0`; 14 s hidden+PiP (17 hidden samples) stayed `running` with `pipActive: true`, no stall and no `pipSlow`, preview frames +507 and draws +230, catches 1 → 2; after returning, PiP stayed open with the switch on, ~141 fps, 10/10 presses accepted, and no auto-close banner; switch-off and X-close both cleared the preview and left the run running; the fallback card showed `Keep this window open` / `Stays on when you return to the game tab`. The cover test and A/B numbers are in [AUTOFISH.md](AUTOFISH.md): the black `Playing in PiP` cover was removed because it saved no CPU or RAM (cover-on CPU was +9.0% visible and +7.8% hidden, RAM effectively unchanged). PiP limits:
  - The PiP window starts around 360×230, is resizable, and fills with a live downscaled mirror of the game's world and prompt canvases (about 20 fps cap; the real game canvas never moves). It uses the browser's own rounded window frame; the inner game view has square corners. **Focus** frames the active catch card, dial, CAST!/REEL! prompt and nearby action; **Full view** fits the whole board. The game area is view-only; the icon-only glass PiP buttons (Focus/Full in preview; Pause/Resume, Stop and Reload game in preview and fallback) show while the PiP window is focused, hovered or holds keyboard focus and auto-hide otherwise, and work through the panel's existing actions. The Focus camera holds still for small prompt and dial jitter and glides to a catch card or a big move instead of snapping. Reload game reuses the stuck-catch reload for result-missing and the existing manual reload for blind/panel-error holds. A ready preview that draws no new frame for 5 s shows `Preview frozen` and `The game view stopped updating — reload if fishing is stuck`; it does not reattach by itself.
  - The preview also runs while idle or paused. A small chip shows phase and catches, paused/slow reasons appear over the view, and the keep-open hint (`Keep this window open` / `Stays on when you return to the game tab`) fades after about 6 seconds. If no readable game canvas is available, the old status card is the fallback with the same stay-on copy.
  - PiP only helps while its small window stays open. Returning to the lofi.town tab no longer closes PiP; the switch stays on until you turn it off. Closing the PiP window with its own X also turns the switch off (reopen with a fresh click), leaves the run running while visible, and restores the normal 5 s hidden pause and default 2 minute **Stop when hidden** if it was closed while hidden. Turning the switch off closes PiP, clears the preview and restores the game while the run keeps going.
  - Reloading or navigating the game tab closes PiP. Opening PiP needs a click (`documentPictureInPicture.requestWindow` needs a user gesture), so it cannot open itself automatically when you switch tabs; after an X-close it also needs a fresh click. The A/B cover test did not ship: it cannot stop the game rendering because the PiP preview and detection need the live canvases, and the Ego process-tree measurement covered visible and hidden+PiP segments only in Ego Lite / Chromium 158.
  - Minimizing the window in Ego Lite already keeps the page `visible` and fishing without PiP; this may differ in Chrome or Edge.
  - A covered window may still need browser launch flags; PiP does not replace them for covered windows. **Chrome / Edge:** launch with `--disable-features=CalculateNativeWinOcclusion --disable-backgrounding-occluded-windows`, or set the `WindowOcclusionEnabled` policy to `0`.
  - PiP needs a click and `documentPictureInPicture`; browsers without it show a fallback message. `document.visibilityState` is never spoofed; status and diagnostics report real visibility plus `pipActive` and `pipSlow`; while hidden with PiP open, the doctor warns `pip-slow` if the stream falls below 15 fps.
- **Browser support is Chrome/Edge only.** Firefox is not supported and not claimed. The Firefox live gate is retired as not supported (D1 Option B, 2026-12-18; never called passed); the [3.9.120 measured fail](docs/reviews/2026-12-17-firefox-live-3.9.120.md) stays historical.
- **You seat the character.** The bot cannot click a world object to sit for you.
- **The game can still win.** Legendary and secret fish need several presses inside a tight timer; a missed click costs the previous gain and zeroes the streak bonus.
- **One tab, one copy.** Loading the script twice mounts two panels.
- **Overnight capture needs the optional server.** Fishing works without it; the night simply is not recorded.
- **Desktop is the supported setup.** Phones are not supported or tested.

> [!WARNING]
> Automation can violate the game's terms. AutoFish is not affiliated with lofi.town. Your account, your risk.

## Optional local capture

> [!NOTE]
> You do not need `fishserve` to fish. Your **Catch history**, rarity counts, and daily totals already save locally in your browser. The server only adds raw `catches.csv` rows and periodic run snapshots.

You do not need Node.js to fish - catch history, rarity totals, and budgets already live in the browser. Only turn **Local capture** on if you run the optional local Node server (`fishserve.js`) to stream raw `catches.csv` rows and 5-minute `data/runs/` snapshots (the page ring only keeps the last 250 attempts):

```bash
node fishserve.js
```

Open **Session & guards** and turn on **Local capture**: the prompt is prefilled with `http://127.0.0.1:8731` and offers **Use default**. It tests the server before arming, and if nothing answers it says so and reminds you that Local capture can stay off (click **Cancel** anytime to fish without a server). If Chromium asks to allow **local network access** for `app.lofi.town`, click **Allow**. Catches stream to `catches.csv` (`time,species,rarity,quality,weight,value,profile,shiny,golden`) and the first run snapshot posts immediately and repeats every five minutes (old `data/runs/` snapshots prune automatically past 14 days or 1,000 files, keeping the last 24h untouched). Click the green **capture armed** line anytime to open the live dashboard (`http://127.0.0.1:8731/dashboard`), or click an amber line to correct the address.

`fishserve` serves `/dashboard` from the checkout it runs in by default. Set `FISHSERVE_DASHBOARD=/path/to/dashboard.html` to make it follow another checkout's file directly; if that file is missing it falls back to the copy beside `fishserve.js` with a visible amber banner and `X-Fishserve-Dashboard: fallback`.

In the morning:

```bash
node scripts/overnight-report.js
```

It reports catch rate, width bands, losses, gaps, doctor verdicts and whether the night was recorded to the end. `--all`, `--hours N` and `--since ISO` change the window. The full contract is in [the capture spec](docs/specs/2026-11-18-overnight-capture.md); the live check is in [the capture review](docs/reviews/2026-11-18-capture-address-live.md). On WSL, fishserve can run as a systemd user unit; the service commands and reboot caveat are in [docs/STATE.md](docs/STATE.md).

## Development

Zero runtime dependencies - `dist/autofish.user.js` remains a single self-contained Tampermonkey script. Node.js is used for tests, building the bundle, dev-only JSDoc type-checking (`typescript@7.0.2`), and the optional capture server.

```bash
npm ci                      # installs dev-only typescript for static type-checking
npm run typecheck           # tsc --noEmit across JS modules (// @ts-check + types.d.ts)
node --test                 # full suite; never "node --test tests/"
node build-userscript.js    # assemble src/ modules + core/panel/session/layout into dist/
npm run serve               # start optional local capture server (node fishserve.js)
node scripts/release.js --check
node scripts/fresh-profile-check.js   # Chrome for Testing + Tampermonkey + install URL
```

The fresh-profile check provisions Chrome for Testing and Tampermonkey 5.5.1 in a throwaway profile, enables Chrome's **Allow User Scripts**, installs from the stable URL, and exits non-zero unless `__fish.version`, `__panel.mounted` and `__panel.guard()` agree; it reports the panel box. `--version X --url <asset>` checks an older build; `--keep` keeps the temporary profile.

### Milestone hook (optional)

`.githooks/post-commit` records a `HeyLoey-Milestone:` trailer in the loey_space vault. It mirrors `hooks/post-commit` in `loey-space-mcp` at merge `c46cf98`. Install it once per clone:

```bash
cp .githooks/post-commit .git/hooks/post-commit
chmod +x .git/hooks/post-commit
git config --local heyloey.vault /path/to/loey_space   # only when LOEY_SPACE_DIR is not set
```

Copy the file instead of setting `core.hooksPath`: this repo also uses a personal `commit-msg` hook, and `core.hooksPath` would replace the whole hook directory. Re-sync the copy when the upstream hook changes.

The committed `dist/autofish.user.js` is checked against `package.json`; rebuild it before committing browser changes. Shared domain logic lives under `src/` (`diagnostics.js`, `ledger.js`, `vision.js`, `timing.js`, `loop.js`) and is assembled alongside `autofish.js`, `session.js`, `layout.js`, and `panel.js`. The design record, measurements and every fix are in [AUTOFISH.md](AUTOFISH.md). Current position, specs and verification history are in [docs/STATE.md](docs/STATE.md).

## Documentation

- [AUTOFISH.md](AUTOFISH.md) - design record, measurements and known regressions.
- [docs/README.md](docs/README.md) - index of specs, reviews, tasks, and release notes.
- [docs/STATE.md](docs/STATE.md) - current position, decisions and next actions.
- [docs/specs/](docs/specs/) - approved feature contracts.
- [docs/reviews/](docs/reviews/) - live verification records.
- [install.html](install.html) - standalone install page served by fishserve.
- [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) - inline icon attribution.
- [scripts/release.js](scripts/release.js) - the release check and mirror publish path.

---

[MIT](LICENSE)-licensed. Not affiliated with lofi.town. Use at your own risk.
