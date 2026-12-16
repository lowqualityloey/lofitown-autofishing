# 2026-12-16 owner live runbook (3.9.119 follow-up checks)

This runbook lists the live checks that cannot be run from the agent environment (no live game tab, no signed-in Firefox profile). None of the checks below is a pass until the raw evidence is saved and reviewed. Raw files go under `docs/images/live/<date>/` with a `SHA256SUMS` file in `sha256sum -c` format; JSON goes under `docs/perf/`.

The 3.9.118 follow-ups and 3.9.119 held-gate code ship together in **3.9.119**, published 2026-12-16 (tag `v3.9.119` → `3c2d3bb`; CI `49785928433` green; source/mirror 1,118,930 / `0adcd40b…`; fresh-profile PASS 11.7 s). At release these live checks were unrun and are recorded as six structured waivers deferred to **3.9.120** in `docs/releases/3.9.119.json`; none is passed. Run these checks on the published 3.9.119 build, not by overwriting a published asset.

## 1. Firefox live session (items 2, 3-live)

Goal: decide whether Firefox is verified or the README/PRODUCT claim stays Chrome/Edge only.

1. Use the real signed-in Firefox Developer Edition profile (not a copy — a copied profile is a second game session and is disconnected):
   ```sh
   firefox.exe -profile C:/path/to/the/real/profile -no-remote --remote-debugging-port=9229
   ```
   Sign in to `https://app.lofi.town/` in that window, sit by the water and leave the game tab open and focused. The harness selects the `app.lofi.town` tab and never enters credentials or changes the game.
2. Run on the latest published build at run time (currently 3.9.119; record the version in each JSON):
   ```sh
   node scripts/firefox-audit.js --url ws://127.0.0.1:9229 \
     --mode probe --state '' --seconds 20 --windows 3 \
     --out docs/perf/firefox-real-running.json

   node scripts/firefox-audit.js --url ws://127.0.0.1:9229 \
     --mode fixed --state pause --seconds 20 --windows 3 \
     --out docs/perf/firefox-real-pause.json

   node scripts/firefox-audit.js --url ws://127.0.0.1:9229 \
     --mode probe --state drawer --seconds 20 --windows 3 \
     --out docs/perf/firefox-real-drawer.json

   node scripts/firefox-audit.js --url ws://127.0.0.1:9229 \
     --mode probe --state '' --viewport 1459x954 --seconds 20 --windows 3 \
     --out docs/perf/firefox-real-1459.json

   node scripts/firefox-audit.js --url ws://127.0.0.1:9229 \
     --mode soak --soak-minutes 30 --sample-seconds 60 --warmup-seconds 300 \
     --out docs/perf/firefox-real-soak.json
   ```
   Keep the window visible and focused for every accepted rAF window; the harness records `visibility`/`focus` per window. Close any drawer opened by the `drawer` run before the next command. The harness writes the JSON after every sample and does not judge gates.
3. Check each JSON: `version`, `viewport`, frame `p50`/`p95`/`worst`, `snapshot.cacheHits`/`realReads`, `bubbleScan.reasons` (`cast`/`reel`/`box`/`band`/`alt`/`anywhere`/`miss` plus `fallbackGated`), `longtasks`, `doctor()`/detector health and `guard.tickErrors` (0 expected), plus soak medians and high-severity doctor rows. Compare against the pre-written gates in `docs/reviews/2026-12-01-3.9.87-performance-audit.md`; historical 3.9.87 Firefox numbers are not a fresh pass.
4. Save a review note `docs/reviews/<date>-firefox-live-<version>.md` and add it to `docs/README.md` with the JSON names. Decision: **pass** → record Firefox verified and update README/PRODUCT claims; **fail** → approve a Firefox fix scope from the evidence or drop Firefox from the claims. Until then the docs say Chrome/Edge only. Any run started by accident (pause/drawer) must be restored by the owner.

## 2. Speed / calibration matrix (3.9.119, installed BrowserOS game tab)

Run on the published 3.9.119 build. This matrix was not run before release and is waived to 3.9.120, not passed. Use one visible, focused game tab and do not tune the detector to chase numbers.

- **C1 calibration:** open the game with a clean wide dial; run `__fish.calibrate()` once and record the structured verdict (`status`, `baseline`, `samples`, `palette`, `drift`, `thresholds`). Run a second time in the same run to capture the drift comparison. Close the dial / go idle and run again to capture the structured `no-dial` verdict. Save raw JSON/screenshot. Gate: first valid `ok` becomes the baseline, second run compares without replacing it, idle/no-dial is structured and non-baseline.
- **A1 true device-pixel read cost:** record canvas backing size (`width`/`height`), window DPR, `__fish.perf().readback.readScale`, detector `readback.detector` size and wrapper ratio. Try a real HiDPI display/zoom/device path that changes the canvas backing store. If no true device-pixel path exists in this environment, bring the AC-03 narrowing decision to the owner (narrow to the measured CSS-space cost only); do not claim A1.
- **A2 tick budget:** open Diagnostics, remount the panel for three fresh isolated 20-tick windows at the same geometry. Record `__panel.tickPerf()` (calls, p50/p95/worst, `phases`, `renderPhases`, paints) in each window. Gate: tick p95 ≤ 4 ms, render attribution present, idle-zero/dirty-skip intact. Save raw JSON.
- **A3 bubble scan:** compare candidate vs control on the same scene; run a separate 60 s CPU profile of the game tab. Record `bubbleScan.reasons`, `snapshot.cacheHits`/`realReads`, `rates`, and profile self-share. Gate: 40% lower ms/call plus a profile, or the owner's explicit approval to change the gate only if the profile shows detector self-share within budget for a named game-dominated reason.

## 3. Remaining live checks / field watches

Save raw files in `docs/images/live/<date>/` with `SHA256SUMS`; mark every item **pass**, **re-held**, or **waived**. Unobserved gates become schema-v2 waivers on the next manifest (`docs/releases/next-manifest-v2.example.json.tmpl`). No code change unless a finding appears.

- **Species D1 (3.9.99):** keyboard/scroll/focus/targets/variants/empty-profile/profile isolation; `+N` only on a real new species inside the observed receipt window. For 3.9.119: reload without opening Town Almanac → Fishing overview, confirm cached Species + sync hint, open it and confirm synced; confirm Flow continues and guard 0.
- **3.9.110 L-01..L-11 and R-05/R-08:** observe/re-held as documented in `docs/specs/2026-12-10-3.9.110-reload-ladder-and-trophy-followups.md`.
- **3.9.109:** friend viewport and real catch on the fixed build.
- **v3.9.74 fullscreen smoke test.**
- **Anywhere-prompt false positives** at untested sizes; **field-only catches**; **long-run budget edges**.
- **3.9.112 Town Key gift episode:** live dismissal after the bot's own gift tap.
- **3.9.111 shiny-star capture:** live shiny capture scrub check.
- **Missions live claim:** live claim action remains open.
- **README fresh capture:** screenshot showing synced Species row (225/232 + `Game collection · Shiny 49` + local ledger line + sync state), saved under `docs/images/live/<date>/` and then replace the historical 3.9.103 README images.
- **Old trophy cards (3.9.119):** review the `Old capture` badge/tooltip in the list and viewer on an existing small card; confirm a fresh complete capture replaces an old small unkept copy and kept cards stay.

## 4. Gates after any live finding

Run focused test(s), full `node --test`, WSL `node node_modules/typescript/bin/tsc --noEmit`, two byte-identical `node build-userscript.js` builds, `node --test tests/docs.test.js`, `bash .promptkit/scripts/check-doctor.sh`, `git diff --check`. Do not tag, push or publish without separate owner approval.
