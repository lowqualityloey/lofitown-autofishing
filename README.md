# lofi.town AutoFish

**Stop clicking the reel dial: one [Tampermonkey](https://www.tampermonkey.net/) script runs the [lofi.town](https://app.lofi.town/) fishing loop with no server and no build step.**

[![Latest release](https://img.shields.io/github/v/release/lowqualityloey/lofitown-autofishing-dist?label=release&style=flat-square&color=5ad18b)](https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/latest)
[![License: MIT](https://img.shields.io/github/license/lowqualityloey/lofitown-autofishing?style=flat-square&color=5ad18b)](LICENSE)

![Fresh AutoFish 3.9.119 live screenshot, 2026-12-16: the panel reads RUNNING with 27 catches and 142 presses, Species 225/232 synced from the game collection with Shiny 50, the local ledger line Last run +0 new species, and the sync state default · game collection · synced](docs/images/live/2026-12-16/3.9.119-synced-species.png)

*Fresh 3.9.119 live capture, 2026-12-16: synced Species 225/232 with Game collection · Shiny 50 and the local ledger line; raw evidence in the [owner live check note](docs/reviews/2026-12-16-owner-live-checks-3.9.119.md).*

The script holds the bot, the panel, the session clock and the catch ledger. Install it in Tampermonkey, reload the game, sit by the water and press **Start**.

**Install the stable build:**

```text
https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/latest/download/autofish.user.js
```

**Current release:** 3.9.137 · published 2026-12-29 · [what changed](#status) · [MIT](LICENSE) · not affiliated with lofi.town, use at your own risk.
<!-- RELEASE-STATUS:START -->
version: 3.9.137
tag: v3.9.137
commit: 8dcad7e8821119220ba0d266508608f7543e2238
status: published
asset_size_bytes: 1558405
asset_sha256: c829ef944904afc44a0f8fd2d4ab27afb54bd98fe69fdb59d080ec1fcb91c361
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

   Use this stable `releases/latest/download/` URL: it always serves the newest build and is the canonical install link. Current builds carry this same URL as `@updateURL`; older builds whose header points elsewhere should use the stable link. The update-path history is in [docs/releases/CHECKLIST.md](docs/releases/CHECKLIST.md).

4. Reload the game with **F5**. The AutoFish panel appears in a free corner, usually top-left.
5. Click a chair, bench or stool at the water's edge and wait for the game's own **CAST!** prompt. The bot cannot seat you.
6. Press **Start** on the panel. The badge changes to **RUNNING** and `presses` starts climbing.

There is no shell command for the basic install; step 3 is the URL. After installation, verify it with the panel header (`v3.9.135`) or paste [`examples/verify-install.js`](examples/verify-install.js) into the browser console on the game tab:

```js
(() => {
  const version = (window.__fish && window.__fish.version) || 'not installed';
  const mounted = !!(window.__panel && window.__panel.mounted);
  const tickErrors = window.__panel && window.__panel.guard ? window.__panel.guard().tickErrors : null;
  const ok = version !== 'not installed' && mounted && tickErrors === 0;
  console.log((ok ? 'PASS' : 'FAIL') + ' · AutoFish ' + version + ' · panel ' + (mounted ? 'mounted' : 'not mounted') + ' · guard ' + (tickErrors == null ? 'unavailable' : tickErrors + ' tick errors'));
})();
// PASS · AutoFish 3.9.135 · panel mounted · guard 0 tick errors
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

**Published release: 3.9.137, 2026-12-29.** PR #46 merged `07e54a1`; tag `v3.9.137` → `8dcad7e`; CI `52493193063` green; both releases 1,558,405 bytes / `c829ef94…`; the live checks passed 2026-12-29 with limits. Finds below hold; full evidence: [3.9.137 release note](docs/releases/3.9.137.md). Trophy card cleanup rev 4 keeps white card art, clears the remaining white spots and cool-blue/cyan particles outside the card frame, repairs in-frame pixels when a particle touches the frame, and fills enclosed transparent trim in the outer pillar bands on old cards; the reload return walk goes around obstacles, sits on stool seats with the game's interact key, and never saves a dry seat; Pause stops the return walk and Resume re-arms it. Specs [docs/specs/2026-12-29-trophy-cleanup-rev4.md](docs/specs/2026-12-29-trophy-cleanup-rev4.md), [docs/specs/2026-12-29-walk-around-obstacles.md](docs/specs/2026-12-29-walk-around-obstacles.md), [docs/specs/2026-12-29-pause-stops-walk-and-last-seat-arrival.md](docs/specs/2026-12-29-pause-stops-walk-and-last-seat-arrival.md); release note [docs/releases/3.9.137.md](docs/releases/3.9.137.md).

**Prior release: 3.9.136, 2026-12-28.** Opt-in Discord status: a `Discord status` switch in `Session & guards` (off by default) shows Fishing, Focus session, Paused + reason, Walking back, Waiting, Cooling down or Idle plus the zone as Discord Rich Presence, through an optional zero-dependency local helper (`discord-presence.js`, loopback only; the tracked `discord-presence.config.json` includes a public Application ID, and your own ID still works). Nothing is sent while the switch is off, and the payload holds the zone label, state text, counters and run start time only. Spec [docs/specs/2026-12-27-discord-presence.md](docs/specs/2026-12-27-discord-presence.md), task [docs/tasks/TASK-2026-12-27-discord-presence.md](docs/tasks/TASK-2026-12-27-discord-presence.md), review [docs/reviews/2026-12-27-discord-presence.md](docs/reviews/2026-12-27-discord-presence.md). One-time custom-link follow-up (review-hardened build 1,498,334 / `a02f9d5e…` built, tested, installed and live-tested 2026-12-27 — PASS; earlier build 1,498,203 / `b63ed59a…` also live-tested): the old Windows login auto-start launcher is removed; run `launcher\windows\install-discord-presence.cmd` once, then switch on to start the hidden helper (allow the browser link prompt once, or check Always allow) and switch off to clear the card and stop the helper. Spec [docs/specs/2026-12-27-discord-presence-launcher.md](docs/specs/2026-12-27-discord-presence-launcher.md), task [docs/tasks/TASK-2026-12-27-discord-presence-launcher.md](docs/tasks/TASK-2026-12-27-discord-presence-launcher.md). Hidden-tab follow-up (live-tested 2026-12-27 — PASS on build 1,496,506 / `0720e0dc…`): a run paused because the game tab was hidden now auto-continues after a reload, and the return walk waits until the tab is visible before clicking Play (129 s hidden with 0 travel actions and Play present; first visible tick clicked Play, same run). Spec [docs/specs/2026-12-27-hidden-reload-continuation.md](docs/specs/2026-12-27-hidden-reload-continuation.md), task [docs/tasks/TASK-2026-12-27-hidden-reload-continuation.md](docs/tasks/TASK-2026-12-27-hidden-reload-continuation.md). 2026-12-28 follow-ups (PR #45 merged `3debd1f`): restored 465 px trophy viewer sizing for shiny stars; `cleanRev` 3 scale-aware white cleanup; last-seat routing hardening; stuck-game recovery gaps; Shiny star matcher full-star fix (paper-margin exclusion, ink floor 450, 8% width floor, six coarse peaks, 1 px scale refinement, real Shiny Mackerel fixture). The published manifest records three waivers deferred to 3.9.137, not passed. Base 3.9.135 remains the prior release.

**Earlier release: 3.9.135, 2026-12-27.** PR #43 follow-ups: the saved-card scrub strips cool-white snow particles that stick out of old card frames, and the trophy drawer's two-step **Clean** pass re-offers cards saved or cleaned by older builds (`cleanRev` 2; originals stay in backups); `Session & guards` groups the two stuck-catch switches under a `Stuck-game recovery` subheading; Local capture retries one failed post after 20 s, publishes `nextAt` and writes unique atomic snapshots; the PiP chip collapses to one status row while not fishing. The published 3.9.134 last-seat code is kept unchanged. Tag `v3.9.135` → `a96291b`, CI `52060927107` green, both releases 1,474,263 bytes / `b022b7ab…`, and the live candidate check passed on 2026-12-27. Trophy Clean, PiP while not fishing, capture retry-on-failure and stuck-game reload were not exercised live. Full evidence, checks and limits: [3.9.135 release note](docs/releases/3.9.135.md).

**Actively maintained, desktop only.** Three owner live gates (`speed-calibration-matrix`, `field-watch-runbook`, `secret-trophy-live-capture`) are waived, not passed, and deferred to 3.9.138; see the [3.9.137 manifest](docs/releases/3.9.137.json). [AUTOFISH.md](AUTOFISH.md) carries the measurements each version was accepted on.

**Earlier releases** and their checks are in [docs/releases/](docs/releases/) and the [public release history](https://github.com/lowqualityloey/lofitown-autofishing-dist/releases), which is the authority. The current position and open limits are in [docs/STATE.md](docs/STATE.md).

## How it works

The bot reads the game's rendered frames to find the **CAST!** and **REEL!** prompts, then presses the spinning reel dial at the moment the wedge crosses the pin. It uses a predicted crossing, re-arms after a proven new triangle, and falls back to a full-surface search if its remembered dial is wrong. Detection runs inside a wrapper around the renderer, because the prompts are painted into the game's canvas.

The panel has four surfaces:

- **Main controls** - `Start / Pause`, `Stop`, elapsed/remaining timer, catches, presses and today's time.
- **Catch history** - clickable `LEG` / `SEC` / `shiny·golden` trophy cards saved in a rolling 24h IndexedDB store (cards expire 24h after catch; up to 250 cards, and at most three copies per species and variant, so one common event fish cannot fill the store) plus a separate unlimited **Kept** collection (press Keep in the card viewer to move a card out of the 24h store; kept cards have no expiry and no card cap, and the Kept tab pages large collections lazily), 1-click `CSV` export, and a header update check every 6 hours. The trophy drawer's two-step **Clean** pass also removes near-white snow particles at the frame edge from cards saved by older builds (`cleanRev` 2; originals stay in backups).
- **Fish inventory** - a `Fish inventory` row under Catch history opens a window over the panel that reads the game's Town Almanac inventory cache (no fetch or token): search, tabs, rarity/quality/Shiny/Shards/Kept filters, sort, an optional List/Grid view switch, a 500-row cap with Show more, and a smart-sell plan that keeps protected fish (aquarium display top 50, Shiny, Epic and above, top qualities on Rare and higher, shards, best copy per species, unknown; Common and Uncommon sell any known quality, Rare keeps Pristine/Exquisite). Smart-sell picks respects the current filters/search, and Select visible counts only selectable rendered rows and explains why kept rows stay unselected. Move fish in or back and sell only through the game's own controls after a review and a Shiny confirmation tick; the game's inventory pause guard stops AutoFish while Town Almanac is open. Caching, view layout and icon details are in [AUTOFISH.md](AUTOFISH.md) and the [3.9.131](docs/releases/3.9.131.md)–[3.9.133](docs/releases/3.9.133.md) release notes.
- **Session & guards** - `Mode` (`Flow` / `Timed`), `Keep running in PiP` (off by default; opens a small always-on-top window that mirrors the live game view so a hidden tab keeps fishing, stays on when you return to the tab, and closes when you turn the switch off or close the window), `Stop when hidden`, `Cozier popup`, `Pause & hide in focus` (pauses the run and clears the CAST!/REEL! bubble and lure/bait icon), `Continue after reload` (`Off` / `Ask` / `Auto`; `Auto` continues a reloaded run, including one paused because the tab was hidden; the return walk waits until the tab is visible before clicking Play; also enables bounded <=2/h recovery from `waiting-for-result` game locks), `Stuck-game recovery` (groups **Auto-recover a stuck game**, on by default, reloads after 60 s; and **Recover a stuck catch without reloading**, off by default, tries the game's no-result handler first at 8 s), `Repair return spot` (default **Last seat (automatic)** walks a reloaded page back to the saved seat in any zone — direct when the page is already there, otherwise through the World Map; stored Vivid Swamp and Off values stay), `Rare catch chime` with independent tier toggles (Epic, Legendary, Secret, Golden, Shiny and HAL/CHR; plain Rare is silent), `Local capture`, `Discord status` (off by default; shows Fishing, Focus, Paused or Idle and the zone in Discord through the optional local helper; switch on starts the helper and switch off clears the card and stops it) and `Profile`. PiP window details and limits are under [Limits and requirements](#limits-and-requirements).
- **Diagnostics** - fps, frame times, accuracy and detector cost. Drag the header to move it; the `-` control collapses the panel to a small pill.

The panel header turns green when an update is available (click to update in Tampermonkey). Console power users can still toggle `fastFirstPress` via `__fish.tune({ fastFirstPress: true })`. The icons ship inside the userscript (Lucide static paths, plus filled Material Icons in the inventory sheet), so there is no icon font, runtime package, or CDN request. The trophy lightbox keeps its card visible while the arrows and the glass dock (metadata plus Keep, Download, Close) fade after three idle seconds; moving the pointer, focusing the dock, or pressing a key brings them back, and the card itself never fades. Download saves the stored PNG only; a clipped or missing capture disables it. A card whose art reaches the screen edge shows species art with an honest clipped-capture note instead of a silently cut PNG.

![Fresh AutoFish 3.9.119 panel crop from the 2026-12-16 live capture: RUNNING, 20 min flow, 27 catches, 142 presses, Species 225/232 · 97% with tier and location rows, Game collection · Shiny 50 · Local ledger, Last run +0 new species, and the sync state default · game collection · synced](docs/images/live/2026-12-16/3.9.119-synced-species-panel-crop.png)

*Panel crop from the same fresh 3.9.119 live capture showing the synced Species row (225/232, Game collection · Shiny 50, Local ledger · Last run +0 new species) and the sync state.*

The local ledger tracks per-species counts and best weights, rarity totals, 60 day buckets, and per-profile daily budgets. It never requires the server. Field-run measurements and caveats are in [AUTOFISH.md](AUTOFISH.md).

## Limits and requirements

- **The tab must stay visible, unless PiP keeps it alive.** The game freezes its own timers when the page is hidden. The off-by-default **Keep running in PiP** control in **Session & guards** opens a small always-on-top Document PiP window that mirrors the live game view, so a hidden tab keeps rendering and fishing while that window stays open. The game area is view-only. The icon-only glass buttons (Focus/Full view in the preview; Pause/Resume, Stop and Reload game in preview and fallback) show while the PiP window is focused, hovered or holds keyboard focus and auto-hide otherwise. Focus frames the active catch card, dial, prompt and nearby action; Full view fits the whole board; Reload game reuses the stuck-catch reload. Returning to the lofi.town tab leaves PiP open, the switch on and the run in its current state; turn the switch off to close PiP, clear the preview, restore the game and keep the run running. Closing the PiP window with its own X also turns the switch off and needs a fresh click to reopen. Reloading or navigating the game tab closes PiP. Opening PiP needs a click (`documentPictureInPicture`), so it cannot open itself when you switch tabs; browsers without it show a fallback message. A ready preview that draws no new frame for 5 s shows `Preview frozen` and does not reattach by itself. While the run is not fishing (focus hold, idle, cooldown, user pause) the small chip shows one status row only. A covered window may still need browser launch flags; PiP does not replace them for covered windows. **Chrome / Edge:** launch with `--disable-features=CalculateNativeWinOcclusion --disable-backgrounding-occluded-windows`, or set the `WindowOcclusionEnabled` policy to `0`. Minimizing the window in Ego Lite already keeps the page `visible` and fishing without PiP; this may differ in Chrome or Edge. Status and diagnostics report real visibility plus `pipActive` and `pipSlow`; while hidden with PiP open, the doctor warns `pip-slow` if the stream falls below 15 fps. The PiP window size, cover test and Ego Lite measurements are in the [3.9.123 release note](docs/releases/3.9.123.md) and [AUTOFISH.md](AUTOFISH.md). After a reload, the return walk waits until the tab is visible before clicking Play, and a hidden-tab pause can auto-continue after a reload when **Continue after reload** is set to **Auto**.
- **Browser support is Chrome/Edge only.** Firefox is not supported and not claimed. The Firefox live gate is retired as not supported (D1 Option B, 2026-12-18; never called passed); the [3.9.120 measured fail](docs/reviews/2026-12-17-firefox-live-3.9.120.md) stays historical.
- **You seat the character.** The bot cannot click a world object to sit for you.
- **The game can still win.** Legendary and secret fish need several presses inside a tight timer; a missed click costs the previous gain and zeroes the streak bonus.
- **One tab, one copy.** Loading the script twice mounts two panels.
- **Overnight capture needs the optional server.** Fishing works without it; the night simply is not recorded.
- **Desktop is the supported setup.** Phones are not supported or tested.

> [!WARNING]
> Automation can violate the game's terms. AutoFish is not affiliated with lofi.town. Your account, your risk.

## Optional local capture

You do not need Node.js to fish - catch history, rarity totals, and budgets already live in the browser. Only turn **Local capture** on if you run the optional local Node server (`fishserve.js`) to stream raw `catches.csv` rows and 5-minute `data/runs/` snapshots (the page ring only keeps the last 250 attempts):

```bash
node fishserve.js
```

Open **Session & guards** and turn on **Local capture**: the prompt is prefilled with `http://127.0.0.1:8731` and offers **Use default**. It tests the server before arming, and if nothing answers it says so and reminds you that Local capture can stay off (click **Cancel** anytime to fish without a server). If the server stops later, the amber line says it is retrying on its own, shows `retry in N s`, and retries at once when you return to the tab; one failed five-minute post gets one 20 s retry, and snapshots are written atomically with unique names. If Chromium asks to allow **local network access** for `app.lofi.town`, click **Allow**. Catches stream to `catches.csv` (`time,species,rarity,quality,weight,value,profile,shiny,golden`) and the first run snapshot posts immediately and repeats every five minutes (old `data/runs/` snapshots prune automatically past 14 days or 1,000 files, keeping the last 24h untouched). Click the green **capture armed** line anytime to open the live dashboard (`http://127.0.0.1:8731/dashboard`), or click an amber line to correct the address.

`fishserve` serves `/dashboard` from the checkout it runs in by default. Set `FISHSERVE_DASHBOARD=/path/to/dashboard.html` to make it follow another checkout's file directly; if that file is missing it falls back to the copy beside `fishserve.js` with a visible amber banner and `X-Fishserve-Dashboard: fallback`.

In the morning:

```bash
node scripts/overnight-report.js
```

It reports catch rate, width bands, losses, gaps, doctor verdicts and whether the night was recorded to the end. `--all`, `--hours N` and `--since ISO` change the window. The full contract is in [the capture spec](docs/specs/2026-11-18-overnight-capture.md); the live check is in [the capture review](docs/reviews/2026-11-18-capture-address-live.md). On WSL, fishserve can run as a systemd user unit; the service commands and reboot caveat are in [docs/STATE.md](docs/STATE.md).

## Optional Discord status

Show what AutoFish is doing in Discord Rich Presence. It is **off by default**: nothing leaves the page until you turn on **Session & guards** → **Discord status**, and fishing works without any of this.

What friends see while the switch is on (Discord shows **Playing lofi.town AutoFish** once you name your Discord application that):

| AutoFish state | `details` | `state` | Timer |
| :--- | :--- | :--- | :--- |
| Fishing, Flow | `Fishing · Winter Cottage` | `Flow · 21 min · 39 caught` | counts up from run start |
| Fishing, Timed | `Fishing · Winter Cottage` | `Timed · 27 min left · 12 caught` | counts up from run start |
| Focus session pause | `Focus session · Winter Cottage` | `Fishing paused until the session ends` | — |
| Any other pause | `Paused · Winter Cottage` | `Tab hidden`, `Character standing`, `Gift box open`, `Waiting for the game result`, `Cast stalled`, `No bite for 10 min`, `Player in the way`, `Player profile open`, `Town Almanac open`, `Paused by you` | — |
| Walking back to a seat | `Walking to last seat in Winter Cottage` | `AutoFish is on its way` | — |
| Waiting for the window | `Waiting · Winter Cottage` | `Waiting for the next time window` | — |
| Cooldown | `Cooling down · Winter Cottage` | `Next run in 12 min` | — |
| Idle or stopped | `At Winter Cottage` | `AutoFish idle` | — |

Only the zone label, those two lines and the run start time are sent to the helper. The profile name, character name, coordinates, catch stream and tokens are never included. Turning the switch off (or closing the page, or unmounting the panel) clears the card; the helper also clears it after 30 s with no post.

**Setup (once, Windows 10/11, Node.js 24+):**

1. From a checkout or zip, run `launcher\windows\install-discord-presence.cmd` once. It checks Node.js 24+, copies the helper, hidden launcher and config to `%LOCALAPPDATA%\AutoFish`, removes any old AutoFish Startup shortcut, and registers the `autofish-presence://start` link under your user account. It does not start the helper or add login auto-start. To remove it later, run `launcher\windows\uninstall-discord-presence.cmd`.
2. Keep Discord desktop open and signed in. The tracked `discord-presence.config.json` uses the public Application ID `1586775620082471085` and port `8732`; reinstall keeps an existing `%LOCALAPPDATA%\AutoFish\presence.config.json`. Edit that file only if you want a different app ID, or change its port and also click the status line to set the same `http://127.0.0.1:<port>` address (the link starts the helper from that config; naming a Discord app `lofi.town AutoFish` makes Discord read `Playing lofi.town AutoFish`).
3. In **Session & guards**, turn on **Discord status**: the panel checks `http://127.0.0.1:8732/health`; if the helper is not running it opens the `autofish-presence://start` link and Chrome/Edge asks once. Check **Always allow app.lofi.town to open links of this type** if you want later switch-ons to start without a prompt, then click **Open Microsoft Windows Based Script Host**. The hidden helper starts and the line under the panel turns green (`discord: on · Fishing · Winter Cottage`). If Chromium also asks to allow **local network access** for `app.lofi.town`, click **Allow** (the same loopback permission Local capture uses). Turning **Discord status** off clears the card and stops the helper; the original game tab stays open.
4. Manual runs still work from a checkout: `node discord-presence.js --config discord-presence.config.json` (or `npm run presence`; `--app-id` and `--port` override the config). For another port, start `node discord-presence.js --port 8790` and click the status line to set `http://127.0.0.1:8790`.

If something is missing, the line stays amber and says what to do, e.g. `discord: helper is running — start it with --app-id <your Discord app ID>` or `discord: helper not answering — turn Discord status off and on to start it (allow the AutoFish link), or click to set the address`. Click the status line (or press Enter/Space on it) at any time while Discord status is on to edit the helper address — the panel checks that the address is a full `http://host:port` address with a real port, asks `GET /health` and only accepts a real AutoFish helper, then saves `discordBase`, clears and stops the old helper, and retries at once. `Use default` fills `http://127.0.0.1:8732`; Cancel keeps the saved address. The helper listens on `127.0.0.1:8732` only (change with `--port` or config; for the installed link, keep the config port and the panel address the same), accepts POSTs from lofi.town origins only, and expects a registered Application ID; an invalid ID is rejected by Discord (`invalid-app-id`). A browser cannot set Rich Presence on its own, and Vencord/arRPC or bot tokens are not used — see the [spec](docs/specs/2026-12-27-discord-presence.md) and the [one-time link spec](docs/specs/2026-12-27-discord-presence-launcher.md) for details.

Limits: Rich Presence is desktop-only (stock Discord desktop app; web, phone and console do not show it); Discord allows 5 activity updates per 20 s, so the helper coalesces bursts to the newest state and skips identical heartbeats; with two tabs posting at once the last post wins; the helper carries no assets, buttons or images, and only shows while the helper and Discord desktop are running. On Windows the external-protocol prompt does not show in agent-controlled browser windows; use a normal user window. Closing the tab while the switch is on stops posts; the card clears after 30 s and the helper stays idle until switch-off, uninstall or reboot.

## Development

Zero runtime dependencies - `dist/autofish.user.js` remains a single self-contained Tampermonkey script; `discord-presence.js` is an optional zero-dependency Node helper and fishserve stays optional. Node.js 24 or later (CI uses Node 24) is used for tests, building the bundle, dev-only JSDoc type-checking (`typescript@7.0.2`), the optional capture server and the optional Discord status helper.

```bash
npm ci                      # installs the three dev-only packages (typescript, jsdom, fake-indexeddb)
npm run typecheck           # tsc --noEmit across JS modules (// @ts-check + types.d.ts)
node --test                 # full suite; never "node --test tests/"
node build-userscript.js    # assemble src/ modules + core/panel/session/layout into dist/
npm run serve               # start optional local capture server (node fishserve.js)
npm run presence            # optional Discord status helper with tracked config (-- --app-id <id> overrides)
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

The committed `dist/autofish.user.js` is checked against `package.json`; rebuild it before committing browser changes. Shared domain logic lives under `src/` (`diagnostics.js`, `ledger.js`, `vision.js`, `timing.js`, `presence.js`, `loop.js`) and is assembled alongside `autofish.js`, `session.js`, `layout.js`, and `panel.js`; `discord-presence.js` is the optional loopback helper for Discord status. The design record, measurements and every fix are in [AUTOFISH.md](AUTOFISH.md). Current position, specs and verification history are in [docs/STATE.md](docs/STATE.md).

## Documentation

- [AUTOFISH.md](AUTOFISH.md) - design record, measurements and known regressions.
- [docs/README.md](docs/README.md) - index of specs, reviews, tasks, and release notes.
- [docs/STATE.md](docs/STATE.md) - current position, decisions and next actions.
- [docs/specs/](docs/specs/) - approved feature contracts.
- [docs/reviews/](docs/reviews/) - live verification records.
- [install.html](install.html) - standalone install page served by fishserve.
- [examples/verify-install.js](examples/verify-install.js) - browser-console install check printed by the Install section.
- [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) - inline icon attribution.
- [scripts/release.js](scripts/release.js) - the release check and mirror publish path.

---

[MIT](LICENSE)-licensed. Not affiliated with lofi.town. Use at your own risk.
