# AUTOFISH — lofi.town fishing bot

## 2026-12-29 Trophy card cleanup rev 4: keep white card art, clear white spots and blue circles, repair erased art (3.9.136 candidate, unreleased)

- **Trophy cleanup rev 4 keeps white card art, clears the remaining white spots and cool-blue/cyan particles and fills erased white trim where it can (implemented, verified and live-checked in Aside 2026-12-29; unreleased candidate on 3.9.136; no version bump, merge, tag, release or publish).** Owner instruction: "followup concerns those trophy fish cards are showing small white spots, erased white/blank area in some cards like legendary and secret fish and blue circles too. review and investigate plan to resolve this" → "Implement the rev 4 trophy cleanup plan. First read the five stored cards in Aside to see which have a backup, then apply the fix with tests, build, and live-check the cards. pk:auto commit eveyrthing until pr". **Stored cards read first:** 53 `cards` at `cleanRev` 3 with 0 backups, 2 `kept` at rev 0 (one without a blob). **Cleanup:** `TROPHY_CLEAN_REV = 4`; `cardFrameRect` detects the card frame from the opaque silhouette (modes of the longest opaque row/column runs; W,H ≥ 120, aspect 0.60..1.0, else null) and the bright pass never clears a pixel inside it; candidates are near-white (`r,g,b ≥ 236`) or cool-bright (`g ≥ 190, b ≥ 200, r ≥ 120, b ≥ r + 6`) pixels outside the rectangle with a pale rim joining one step outside; rev-3 scale gates plus exposure ≥ 0.5 and a bottom-right 20 %×20 % badge-zone exemption; a particle over the frame clears outside only and its in-frame pixels are repaired from opaque neighbours along the column or row when at most 30 % of the particle (Whale Shark outline back to (94,72,41)), otherwise they stay; stats add `blueSpecks`/`bluePixels`, `repairedPixels`, `holesFilled`/`holePixels`; `repairCardFrameHoles` fills enclosed vertical transparent runs in the outer pillar bands with opaque white for rev 1..3 blobs without a backup; `cleanSavedTrophies` cleans from `backupBlob || blob` and keeps the original as the backup; the skip gate covers the new counters; `captureClean`/`captureMeta` carry them. Spec `docs/specs/2026-12-29-trophy-cleanup-rev4.md`; task `docs/tasks/TASK-2026-12-29-trophy-cleanup-rev4.md`; focused 399/399, full 1345 (1344 passed, 1 skipped), docs 4/4, typecheck 0, build 1,558,405 / `902e3611…` twice. Live in Aside 2026-12-29 (profile `nepchur`, built code in the game tab): `cleanSavedTrophies` → 53 cards rev 3 → rev 4, 23 changed with backup, 31 already clean, 0 failed; totals `whiteSpecks` 33 / `whitePixels` 894, `blueSpecks` 3 / `bluePixels` 243, `repairedPixels` 36, `holesFilled` 16 / `holePixels` 2718; the 9 owner cards' new PNGs are pixel-identical to the Node pass and the backups identical to the stored originals.

## 2026-12-29 Return walk around obstacles; stool seats sat with the interact key; dry seats not saved (3.9.136 candidate, unreleased)

- **Return to the last seat goes around obstacles and uses the game's own seat prompt for stool seats, and a dry seat never overwrites the last fishing seat (implemented, verified and live-tested in Aside 2026-12-29; unreleased candidate on 3.9.136; no version bump, commit, tag, release or publish).** Owner instruction: the reload return to the saved seat in Fishing Pier (536.5, 733) must walk around obstacles and reach the seat using only game controls (no teleport). Live 2026-12-29: the saved seat (536.5, 733) facing down is the stool seat object `x536y728` (`{ position: { x: 7, y: 4 }, direction: 'down', xPlayerOffset: 0.45, yPlayerOffset: 5 }`, seated position (536.45, 733.0)); the route could only stand the character in front of the stool at (537.76, 721.59), and `Sit in a portable seat` renders the portable chair at the character's own position where the game's fishing ray hits the stool — no CAST prompt (`no cast prompt` at 16:52:43, seat record overwritten to (500.8, 685.9, ArrowLeft)). `src/travel.js`: `planRoute(from, to, canStep, opts)` grid BFS over the game's collision resolve (`goalReach` lets a stool seat end at the nearest reachable cell within `seatTryPx`; search box widened to the scene `mapBounds`); the `walkRoute` step walks the waypoints, tries the other axis after a hold that moved < 0.75 px, requests a fresh route after 2 stuck holds with no other axis (bounded by `routeReroutes: 3`) or fails `did not reach the last seat`; `walkSeat` resets `s.walk.leftMs = 0` when it accepts a route so the detour gets its own `walkCapMs` (18 s; `budgetMs` 90 s and `routeReroutes` still bound the walk — live 16:30/16:51: the straight walk had spent 9.6 s while the room settled and the 120-cell route needed about 8.6 s more); `wantsRoute(state)` is the exported route request. `autofish.js`: `F.walkRoute(targetX, targetY, { goalReach })` (game `collisionWorld.resolveMovement` for the player body, `mapBounds`), `travelObserve` plans only when `Travel.wantsRoute(st)` and a dynamic spot (goalReach = `seatTryPx`); `travelSeatAt(spot)` finds a registered seat object in `game.seats` whose seated position (world seat point + `xPlayerOffset`/`yPlayerOffset`) is within 2 px of the saved target, picks a seat whose `seat.direction` matches the saved facing when one exists, and skips seats another player occupies (the local player's own seat still matches by `currentSeatId` or by sitting on the anchor); the `sit` action presses the game's interact key once (`travelInteract`: synthetic `e` keydown/keyup on `window`, default keybind `interact: 'e'`) so the game runs `player.interact()` → seat `sit(seatId)`, placing the character on the seat anchor with the CAST prompt; other seats keep the `Sit in a portable seat` button. `travelObserve` reports `seatObject`; for a seat object the planner skips the face-key nudge hold in `sitWait`/`verify` (`sitRetry`/`verifyNudge` re-press interact only) so a missed interact cannot walk the character off a seat on open ground. `F.seatSnapshot()` now requires `seatWater() === true` (the game's `isRaycastHittingWater(50)`) or `facePrompt() === true`, so a dry seat returns null and never overwrites the stored last fishing seat. Tests: new `tests/travel-route.test.js` (13 tests: planner, goalReach, bounds, follower, reroutes, stool-corner other-axis, adapter `F.walkRoute`/`travelObserve`, stool goalReach/map bounds, budget reset, `Travel.wantsRoute`); `tests/last-seat.test.js` (29 tests; snapshot test covers the dry-seat rejection and water/prompt acceptance; VM/planner tests run `travelSeatAt` facing-first pick and occupied skip, the `F.travelStep` sit branch and retry path end to end for a seat object (3 interact presses, no hold) and the portable-chair branch (2 face-key holds), plus the `seatObject` planner runs). Spec `docs/specs/2026-12-29-walk-around-obstacles.md`, task `docs/tasks/TASK-2026-12-29-walk-around-obstacles.md`. Build 1,546,204 bytes / `5d30744e…`. Live 2026-12-29 in Aside on build 1,543,112 / `bc85769e…` (the seat-path hardening in the 1,546,204 build is VM/planner-test-only): reload → Ask prompt (16 min, 22 catches) → Continue Flow → banner `page reloaded externally · run continued · returning to the last seat in Fishing Pier` → route walk seen at 17:33:23 (229.92, 588.41) → `done` in 56,110 ms / 52 actions → probe deep at 17:34:23: pos (536.45, 733), `sit_down`, seat `x536y728`, scene `fishing` → RUNNING at 17:35, CATCHES 23 (22 → 23; Salmon 12.5 kg 5:33 pm), PRESSES 5. Earlier 17:17 pass on build 1,542,800 / `4198995b…`: `done` 54,441 ms / 47 actions, event `travel sit seat { x: 536.5, y: 733, dir: 'down' }` at 17:18:13, catches 2 → 4. Limits: the portable-chair button path, the dry-seat snapshot rejection and the seat-path hardening (facing-first seat pick, occupied-seat skip, no face-key hold for seat objects; build 1,546,204 / `5d30744e…` not reinstalled live) were not re-run live (VM/planner tests); the interact key is the game default `e`.

## 2026-12-29 Pause stops the return walk; settle window and seat try radius for the last-seat return (3.9.136 candidate, unreleased)

- **Pause owns the character and the last-seat return tolerates the real room (implemented, verified and live-tested in Aside 2026-12-29; unreleased candidate on 3.9.136; no version bump, commit, tag, release or publish).** Owner instruction: "investigate im playing on aside you can agentic control on it, why it fails to automatic return seat, review the behavior and what can you improve it. also i notice when i itry to control my own even when i pause it why it auto walks somehow that something that i control." Follow-up: "Yes, use Aside for live checks. Implement the fixes we planned for the pause auto-walk and the last-seat return, then test them live in Aside when the run is OK to reload." `F.pause()` cancels an active return walk with reason `paused` (`travelCancel` → `travelRelease` sends the held keyup at once); `RUNNERS.pauseCore` cancels a queued soft repair and remembers the active spot; `RUNNERS.resumeCore` re-arms that spot once unless the character is seated and banners `resumed — returning to the <spot>`; `travelMayStep(state)` lets `tickOnce` step travel only in `running`, `waiting`, or a guard pause (not user/focus), otherwise it cancels an armed route without a failure banner; `softRepairTick` cancels on idle/cooldown/waiting/user/focus pause; `travelCancel('paused')` keeps no `F.lastTravel` and `F.start()` clears it. `src/travel.js` `lastSeatSpot` adds `walkSettleMs: 4000` (a hold that moved < 0.75 px is not counted as a wall until the character has moved once or the settle window has passed — live 12:29: three holds on each axis moved 0 px right after Play) and `seatTryPx: 20` (when no axis is usable, the route clicks the portable seat if both axis errors are within 20 px, else fails `did not reach the last seat`; the CAST prompt decides, a dry seat fails `no cast prompt`); live proof: `Sit in a portable seat` at (391, 596), 8.4 px across and 13.5 px short of the saved seat, gave CAST and fished. Spec `docs/specs/2026-12-29-pause-stops-walk-and-last-seat-arrival.md`; task `docs/tasks/TASK-2026-12-29-pause-stops-walk-and-last-seat-arrival.md`; tests in `tests/last-seat.test.js`, `tests/travel-finish.test.js`, `tests/blind-recovery.test.js`, `tests/panel-render.test.js`; focused 416/416; full 1315 (1314 passed, 1 skipped), docs 4/4; typecheck 0; build 1,515,193 / `9dce72e2…` twice; live in Aside 2026-12-29 on build 1,515,021 / `9b789af1…` (profile `nepchur`): reload 12:57 → Continue Flow → `back at the last seat in Winter Cottage · fishing`; reload 12:58 → Continue Flow → Pause → PAUSED for 38.5 s with the character standing and no failure banner → Resume → `resumed — returning to the last seat in Winter Cottage` → seated on the portable seat, catches 98 → 99; limits: the login position before the 12:57 return was not read (seated record afterwards 1.9 px across from the saved target), so the settle and seat-try paths are planner-test-only; the Pause was clicked right after Continue Flow, not observed mid-hold; the final build adds only the `resumeCore` try/catch and was not re-installed live; the cross-zone map path was not run live.

## 2026-12-28 Trophy viewer, white cleanup rev 3, last-seat routing and recovery follow-ups (3.9.136, published 2026-12-28)

- **Reviewed follow-ups (implemented 2026-12-28; PR #45 merged `3debd1f`; 3.9.136 published 2026-12-28).** Owner instruction: "Write the L2 spec and task record for the reviewed follow-ups, then implement all the fixes: restore the 465 px trophy viewer sizing for shiny stars, fix white-particle cleanup with cleanRev 3, harden last-seat any-zone routing, and fix the stuck-game recovery gaps. pk:auto until pr". **Viewer:** `trophyCardFit`/`sizeTrophyShot` restore the 465 px reference height (bounded by the stage) for every saved card, so the shiny star overlay maps onto the same card art area it was measured from; stale natural-size tests replaced with the 465 px contract. **White cleanup:** `TROPHY_CLEAN_REV = 3`; `src/timing.js` white pass is scale-aware (`q = max(1, min(w,h)/380)`), catches tiny 3×3 specks, tall 12–15×45 edge bars and frame overlap, keeps interior white art, flush edge detail and wide trim, and reports `whiteSpecks`/`whitePixels`; capture meta carries both. **Last-seat routing:** World Map click prefers `#fast-travel-button-<sceneId>` then the visible label, dynamic spots never use the Vivid-Swamp coordinate fallback, every walk/sit/verify/nudge step re-checks the saved scene, `F.sceneName` falls back to `currentScene.key` then `currentScene.sys.settings.key`, a valid-but-unarmed seat gets its own banner in repair and external chains, and a hidden visibility event pushes one planner tick so mid-route caps shift. Non-map burrows stay same-scene only. **Recovery:** failed result-missing reload snapshots and restores raw `autofish.reloads`/`autofish.live`, blocks immediate retry, shows `reload failed — reload the game tab to clear the stuck catch`, and clears when the hold ends or Auto-recover is off; `gameStuckState` receives `!!castPromptBubble()`; `F.start` clears stale `inPlaceWatch`/`lastInPlaceUnlock`/busy; loop step 3c skips the same catch after success so no spurious refusal logs; reload-cap copy is gated on Auto-recover and the hint reads "When in-place recovery is on, it tries at 8 s; …". Spec `docs/specs/2026-12-28-trophy-lastseat-recovery-followups.md`; task `docs/tasks/TASK-2026-12-28-trophy-lastseat-recovery-followups.md`; focused 474/474; typecheck 0; build 1,504,862 / `4568a26a…` twice. Limit: no live browser check (browser MCP unreachable this session).

## 2026-12-27 Opt-in Discord status via a local helper (3.9.136 candidate, unreleased)

- **One-time AutoFish Discord link: switch on starts the helper, switch off stops it (follow-up 2026-12-27; implemented, built, reinstalled in Tampermonkey, live-tested and review-hardened; 3.9.136 candidate follow-up, draft PR only; no merge/tag/release/publish).** Old Windows login auto-start launcher removed (no Startup shortcut). `launcher/windows/` adds hidden `auto-presence-launcher.vbs` and `install-discord-presence.cmd`/`uninstall-discord-presence.cmd` + `discord-presence-setup.ps1`: install checks Node.js 24+, copies helper/launcher/config to `%LOCALAPPDATA%\AutoFish`, preserves config, writes `node-path.txt`, removes any old Startup shortcut and registers `HKCU:\Software\Classes\autofish-presence` (`wscript.exe ... auto-presence-launcher.vbs`, no unused URL arg), without starting the helper or adding login startup; uninstall stops the helper, removes the protocol key, old shortcut and folder. `discord-presence.config.json` holds public Application ID `1586775620082471085` and port `8732`; `discord-presence.js` adds `--config`/`DISCORD_PRESENCE_CONFIG` (CLI > env > config > defaults; strict validation, port integer 1–65535) and `{active:false, stop:true}` clears the card, returns `stopping:true`, marks `/health` `ok:false, stopping:true` and rejects active posts with 503 `stopping`, then closes/exits (normal clear keeps the helper). `panel.js` switch-on `discordWakeHelper()` probes `/health` (700 ms, generation-gated so a probe after switch-off cannot launch; stopping helper counts as missing) and, only if missing, clicks a hidden `a href="autofish-presence://start" target="_blank" rel="noopener"` link (new-tab target keeps a blocked/suppressed link from navigating the game tab away; `lastLaunchAt` diagnostics); switch-off `discordClearActivity(true)` posts `{active:false, stop:true}`; address edits stop the old helper; pagehide/unmount clear without `stop`. `node --test tests/panel.test.js tests/panel-render.test.js tests/discord-presence.test.js` 247/247; full suite 1297 tests (1296 passed, 1 skipped, 0 failed); typecheck 0; review-hardened build 1,498,334 / `a02f9d5e…` twice, `node --check` pass; PowerShell setup syntax pass. Review-hardened setup and userscript reinstalled on this machine 2026-12-27: installed helper 26,384 bytes / `2f815595…` matches repo, VBS `68b28755…`, existing config appId/port 8732 kept, HKCU `autofish-presence` command `"...wscript.exe" "...auto-presence-launcher.vbs"` with no unused URL arg, no Startup shortcut, setup did not start helper. Tampermonkey re-installation showed the review diff (`discordWakeGen`, `stopping`, old-helper stop) and storage contains `discordWakeGen`. Live ego(lite) 2026-12-27 PASS in a normal user-owned window at `https://app.lofi.town/`: earlier build 1,498,203 / `b63ed59a…` showed the Chrome external-protocol prompt, Always allow + Open → helper 30564, `/health` 200 connected/sent, panel on, game tab kept; switch off exited helper/health 000; second on started helper 32212 without prompt; final off left helper stopped/pref off. Review-hardened recheck: p1 reloaded with one tab, same Flow run auto-continued; Discord off → on started helper PID 17340 with no prompt via the updated command, `/health` 200 `connected:true, stopping:false, active:true, sent:3`, panel `discord: on · Fishing · Winter Cottage`; off stopped helper/health 000, panel off/pref off, fishing stayed RUNNING. Agent-controlled task windows suppress the external-protocol prompt (normal window used for live tests); p1 final state Discord off with run running. Spec `docs/specs/2026-12-27-discord-presence-launcher.md`; task `docs/tasks/TASK-2026-12-27-discord-presence-launcher.md`. Limits: Discord client UI card not visually inspected (helper reported connected/sent); protocol prompt did not reappear in the recheck because Always allow was already remembered; Windows only, Node 24+; no commit/push/tag/release/publish.
- **Hidden-tab pause reload continuation + visible return walk (follow-up 2026-12-27; 3.9.136 candidate, unreleased, draft PR; no merge/tag/release/publish).** Owner instruction: "Allow a run paused because the game tab was hidden to auto-continue after a reload, and make the return walk wait until the tab is visible before clicking Play. Add tests and update the docs and spec." `panel.js` `externalRun()` treats `paused` + `pauseReason: 'hidden'` as a guard pause like `result-missing` (same tab ownership, freshness, redirect proof and storm cap); the Ask prompt adds `(the game tab was hidden before the reload)`; a legacy hidden Flow pause is offered; other paused holds still end. `autofish.js` `travelObserve()` passes `visible: fishingVisible()`; `returnToSpot()` stamps the hidden start when arming a route while hidden (`hiddenAt`) so a reload whose rAF does not start hidden still shifts its caps on the first visible tick; `src/travel.js` returns `wait` with no action while `visible: false` and shifts `startedAt`/`stepAt`/`deadline`/`sceneAt` by the hidden duration when visible returns, so boot/play/budget caps are not spent while hidden; PiP stays visible. Spec `docs/specs/2026-12-27-hidden-reload-continuation.md`; task `docs/tasks/TASK-2026-12-27-hidden-reload-continuation.md`; 3.9.109 spec amended. Tests added in `tests/panel.test.js`, `tests/travel.test.js`, `tests/travel-visibility.test.js`, `tests/last-seat.test.js` (plus `fishingVisible` stub in `tests/travel-finish.test.js`); focused panel+travel+travel-visibility+last-seat 190/190; full 1292 (1291 pass, 1 skipped), typecheck 0; build 1,496,506 / `0720e0dc…` twice; installed in Tampermonkey and live-tested 2026-12-27 — PASS: hidden pause → reload while hidden → same run continued (startedAt 1798358182435, 750 catches) → 129 s hidden with Play in DOM and 0 travel actions (past 90 s budget) → first visible tick clicked Play; game's Daily Rewards modal blocked the later hold, closed then route re-armed to `done` at `portable-down` (376.9, 609.5), run running.
- **Opt-in Discord status (implemented 2026-12-27; code commit `b101071`; candidate 3.9.136 on draft PR `freebuff/discord-presence`, unreleased; base 3.9.135 published 2026-12-27; no merge, tag, release or publish).** Owner instruction: "pk:plan Brainstorm follow-up feature which is Discord integration opt-in, review what to decide the display about my behavior/status while im playing either fishing/focusing etc, or where am i , or when fishing whats good to display. investigate if capable for discord integration status. context im playing right now in ego(lite) browser ... make it pk:auto until pr with no failing checks and use pk:perf and/or refactor when needed after implementation." Feasibility (2026-12-27): a page cannot open Discord's IPC pipe and the old WebSocket RPC is deprecated; stock Discord desktop local Rich Presence needs a registered Discord Application ID (public) and the `\\.\pipe\discord-ipc-N` framing (HANDSHAKE → READY, SET_ACTIVITY, `activity:null` clears; 5 updates/20 s; details/state 2–128 chars). Live probe on this machine: the pipe exists and a dummy client ID gets CLOSE 4000 `Invalid Client ID` as expected. **Architecture:** pure `src/presence.js` (`AutoFishPresence.activity(snapshot)` → `{details, state, start?}`; 128-char clip; `start` Unix seconds only while running; zone via `AutoFishTravel.sceneLabel(F.sceneName())`, fallback raw scene then `lofi.town`; focus pause → `Focus session · <Zone>` / `Fishing paused until the session ends`; known pause reasons mapped to plain labels; travel/waiting/cooldown/idle copy); `discord-presence.js` zero-dependency helper on `127.0.0.1:8732` (`POST /presence`, `GET /health`, CORS for lofi.town origins only, 403 foreign origin, 8 KB body cap, field validation, `--app-id`/`DISCORD_APP_ID` digits 5–25, IPC pipe discovery, handshake/READY, SET_ACTIVITY, PING/PONG, CLOSE 4000 → `invalid-app-id`, identical-payload suppression, max 5 per 20 s with newest-pending coalescing, 30 s stale clear, error codes `no-app-id`/`invalid-app-id`/`discord-not-running`/`handshake-timeout`, graceful close); `panel.js` adds pref `discordPresence` (off unless stored `true`), validated `discordBase` (default `http://127.0.0.1:8732`; `validDiscordBase` trims, strips trailing `/`, accepts only `http(s)://host:PORT` with port 1–65535, IPv6 `[::1]` allowed), `Discord status` toggle row in `Session & guards` under `Alerts & capture`, status line (`.capture on` green `discord: on · …` / `.warn` amber; when enabled, click/Enter/Space opens an inline click-to-edit helper-address prompt like Local capture: prefilled address, `Save & retry`, extra `Use default`, Cancel keeps saved; malformed/unanswered re-prompts without saving, `probeDiscordHelper` requires `/health` `ok:true` + `helper:'autofish-discord-presence'`, saving clears the old helper on change and retries), tick hook before the idle/cooldown early return (one boolean branch when off; guarded by `noteTickError('discord')`; own `discord` tick phase), 10 s heartbeat, 2.5 s timeout, retry/backoff (5 s general, 30 s for app-id errors), clear on toggle off/pagehide (`keepalive`)/unmount, `host.dataset.discord` (`waiting`/`on`/`warn`), `window.__panel.discord()`. Payload is only `{active, details, state, start?}`: no profile, character name, coordinates, species or secrets. `build-userscript.js` includes `src/presence.js`; `types.d.ts` adds `AutoFishPresence`; `npm run presence` runs the helper. Spec `docs/specs/2026-12-27-discord-presence.md`; task `docs/tasks/TASK-2026-12-27-discord-presence.md`; review `docs/reviews/2026-12-27-discord-presence.md`; release note `docs/releases/3.9.136.md` (candidate manifest, 3.9.135 manifest archived unchanged). Build **1,494,709 bytes / `20c089ff…`** twice (header and stamped core 3.9.136; `node --check` passes). Checks: focused `tests/presence.test.js` + `tests/discord-presence.test.js` 22/22; `tests/panel.test.js` + those 164/164; `tests/panel-render.test.js` 88/88; `tests/userscript.test.js`, `tests/fishserve.test.js`, `tests/promptmask.test.js`, `tests/gift.test.js`, `tests/detector-health-guards.test.js` 126/126; full `A4_REQUIRE_TAGS=1 node --test` → 1286 tests, 1285 passed, 1 skipped, 0 failed; typecheck exit 0; docs tests 4/4; validator `VALID` (candidate, 3 owners, 0 waivers); manifest check `MANIFEST_CONSISTENT`; doctor exit 0 (`docs-drift OK(10/10)`, `state-freshness WARN(near guard)` at 5947/6000 tokens — advisory, not stale); `git diff --check` clean; `dist` 1,494,709 / `20c089ff…` twice; `node --check` passes. Live (ego(lite), space 0 / page `p1`, 2026-12-27) — PASS: helper `/health` reachable from the real lofi.town tab on installed 3.9.135, POST → 503 `no-app-id`, clear → 200, run unchanged (72 catches, running); candidate 3.9.136 hot-swapped (session-scoped CDP guard + `eval(dist)`), mounted ~0.6 s after eval with `__fish.version` 3.9.136, external resume walked "last seat in Winter Cottage" back to winter-cottage carrying 50 min / 81 catches, guard 0; Discord off by default (pref false, no host dataset, zero helper posts); toggled on via CDP row click against a mock IPC helper with a dummy app ID → green `discord: on · Paused · Winter Cottage` (`Cast stalled`) at +524 ms after the race fix, then `Fishing · Winter Cottage` / `Flow · 52 min · 84 caught` (start 1798358182 kept, identical heartbeats suppressed); mock IPC received matching SET_ACTIVITY frames; toggled off → pref false, `dataset.discord` removed, IPC received `null`, run kept running (phase running, guard 0). A live first-POST race (amber 5 s flash while the handshake was in flight) was found and fixed with `waitConnected(1200)` before the final re-test; tickPerf with pref off: 242 ticks, `discord` phase 9.3 ms total (~0.04 ms/tick). Screenshot showed header `v3.9.136` and the green line. Real Discord Rich Presence display with a registered Application ID is not testable here (no app ID) and is recorded as a limit; focus/timed/travel cards are unit-tested only. Follow-up installed 3.9.136 (1,494,709 / `20c089ff…`) in Tampermonkey via the update page and clicked Update on the extension page; reload landed on the title screen and the run did not auto-continue, so after Play the Flow run was restored via the panel API from the saved receipt (startedAt 1798358182435, fishingMs 7238237, catches 179) with last-seat return; travel completed to `winter-cottage`, run stayed running (180 catches, guard 0). Live click-to-edit PASS against real helpers on 8732 and 8790 (dummy app ID): Discord toggled on → warn `Discord rejected the application ID` with activity `Fishing · Winter Cottage / Flow · 122 min · 179 caught`; line role `button`, title `…; click to change the helper address`; prompt prefilled `http://127.0.0.1:8732` (Cancel / Use default / Save & retry); `http://127.0.0.1:99999` re-prompted `That is not a helper address…`; `http://127.0.0.1:8791` re-prompted `No AutoFish Discord helper answered… Start "node discord-presence.js --port 8791"…`; both saved nothing; `http://127.0.0.1:8790/` probed `/health`, saved base/pref 8790, cleared old 8732 (`active:false`) and posted to 8790 (`lastPostAt` updated); reopen prefilled 8790; `Use default` filled 8732 and `Save & retry` probed and saved 8732; Cancel kept the saved address; Enter reopened the prompt. Demo helpers stopped, temp install server/screenshot removed. Final live state: installed 3.9.136, Discord enabled with default base 8732, clean helper left running on 8732 without an app ID → amber `discord: helper is running — start it with --app-id <your Discord app ID>`; run running, guard 0.

## 2026-12-27 PR #43 follow-ups: trophy white cleanup, recovery switches, Local capture retry, PiP while not fishing (3.9.135, published 2026-12-27)

- **PR #43 follow-ups (implemented and verified 2026-12-27; 3.9.135 published 2026-12-27 as tag `v3.9.135` → `a96291b`; CI `52060927107` green; source `05:11:35Z` (id 499201421), mirror `05:11:54Z` (id 499201633), both 1,474,263 / `b022b7ab…`; stable URL HTTP 200 same bytes/hash; `release.js --check` 0; fresh-profile PASS 13.5 s; validator/manifest/doctor `--release` passed; publication record `fc0837b` pushed without moving the tag; final CI `52062087628` green (test, typecheck, release); PR #43 closed as replaced (`2026-12-27T05:20:55Z`); base 3.9.134 published 2026-12-27; three waivers deferred to 3.9.136, not passed).** Owner instruction: build and test the 3.9.135 candidate from PR #43, keeping the published 3.9.134 last-seat code and dropping the PR's own last-seat item, then run the live ego(lite) check, prepare and publish 3.9.135, and close PR #43 as replaced. PR #43 main commit `50a481d` was cherry-picked onto `a34c91e`; the published 3.9.134 last-seat feature (`autofish.js`, `src/travel.js`, `tests/last-seat.test.js`, panel last-seat code/labels/banners) is kept unchanged, and PR #43's own last-seat code, tests and docs were dropped. **Trophy white cleanup:** `src/timing.js` scrub adds a cool-white ambient particle pass (near-white ≥ 236, 10–28 px sides, 64–512 px area, compact, touching transparency, mostly outside the rebuilt card body) and reports `whiteSpecks`/`whitePixels`; `panel.js` sets `TROPHY_CLEAN_REV = 2`, `needsTrophyClean` re-offers any saved/kept card with `cleanRev < 2` to the two-step Clean pass once more, records carry `cleanRev: 2` on save/clean/backfill, restore clears it, originals stay in backups. **Recovery switches UI:** `Session & guards` adds the `Stuck-game recovery` subheading, updated titles and the hint "In-place recovery tries first at 8 s; if the catch is still stuck, Auto-recover reloads the game at 60 s and continues the run here."; the stuck banner names `trying in-place recovery first` or `in-place recovery failed (<why>); reload…` from the current latch's evidence only; neither guard's behavior changes. **Local capture:** `scripts/overnight-export.js` adds `nextAt`, one 20 s retry after a failed timer post, a single in-flight slot shared by interval/retry/manual `now()`, retry clear on success, and `stop()` clearing `nextAt`; `fishserve.js` writes unique numbered snapshot names via `.tmp` then rename; `panel.js` shows `retry in N s`, retries a down capture when the tab returns, updates the failed-load text and stops a sampler that loads after the toggle went off or the address changed; `types.d.ts` adds `nextAt`. **PiP while not fishing:** the chip/card collapses to one status row (`.not-fishing`) when the phase is not `running`/`waiting`; a focus hold shows `Focus session`, disables Pause/Resume with the focus title and does not flag the dot warn. Tests: focused 11 files 469/469; full 1262/1262 (0 skipped); typecheck 0; docs 7/7; build 1,474,263 / `b022b7ab…` twice; validator/manifest approved; doctor 0. Live ego(lite) candidate check PASS 2026-12-27: candidate hot-swapped in lofi.town p1 behind a session-scoped CDP guard; panel mounted at +1.9 s with `__fish.version` 3.9.135, external resume and travel "last seat in Winter Cottage"; saved seat (376.3, 606.3) ArrowDown kept; Local capture re-armed (`nextAt` 04:50:02.743Z) and posted the start snapshot at +5.9 s (`export-2026-12-27T04-45-02-759Z.json`, 68,106 bytes, `"version":"3.9.135"`, no `.tmp`); route done at 14,125 ms (clickPlay, hold, hold, sit `portable-down`, seated, CAST prompt, at (376.3, 606.9)); screenshot showed v3.9.135 header/banner/capture line, Stuck-game recovery group, hint and `Last seat (automatic)`. Limits: trophy Clean, PiP not-fishing/focus hold, capture retry-on-failure and stuck-game reload have tests only. PR #43 is closed as replaced by 3.9.135. Spec `docs/specs/2026-12-27-pr43-followups.md`; task `docs/tasks/TASK-2026-12-27-pr43-followups.md`; plan `docs/releases/3.9.135-publication-plan.md` executed; PR #43 closed as replaced (`2026-12-27T05:20:55Z`).

## 2026-12-27 Remember and return to the last fishing seat in any zone (3.9.134, published 2026-12-27)

- **Last fishing seat return (implemented and verified 2026-12-27; 3.9.134 published 2026-12-27 as tag `v3.9.134` → `4b5d27e`; CI `52053594512` green; source `03:59:12Z` (id 499154772), mirror `03:59:37Z` (id 499155022), both 1,463,115 / `8ac39e7b…`; stable URL HTTP 200 same bytes/hash; `release.js --check` 0; fresh-profile PASS 11.6 s; validator/manifest/doctor --release passed; publication record `0d704dd` pushed without moving the tag; final CI `52055386029` green; live ego(lite) last-seat return PASS 2026-12-27; base 3.9.133 published 2026-12-26; three waivers deferred to 3.9.135, not passed).** Live ego(lite) last-seat return check PASS 2026-12-27 on installed 3.9.134: seated in winter-cottage at (362.6, 609.6) facing ArrowDown; reload → external resume → route "last seat in Winter Cottage" clicked Play, walked to (363.1, 609.4) (+0.5 px across-facing, 0.2 px short on the saved-facing axis), sat portable-down, CAST prompt, done in 14,057 ms; run continued. Owner request: "i wanted to record/remember to return last seat that depends on player where it fishes last" — the repair return now remembers the player's last fishing seat in any zone. `F.sceneName()` reads `game.currentScene.name` (fallback public room id) and `F.seatSnapshot()` records `{ scene, x, y, face, seat, at }` while seated; the panel stores `{ scene, x, y, face, at }` per profile at `autofish.lastseat.v1:<profile>` on active ticks and heartbeat writes, only when scene, facing, or position by more than 0.5 px changes. `Repair return spot` gains **Last seat (automatic)** and defaults new or unknown saved prefs to it; stored `vivid-swamp-marlins-rear` and Off stay. Heartbeats include `lastSeat` only for Last seat; repair and external reloads arm `F.returnToSpot('last-seat', seat)` from `live.lastSeat` then the stored profile record; a missing record shows `no saved last seat yet — not travelling; sit manually`. The dynamic `src/travel.js` route walks directly when the page is already in the saved scene, otherwise opens the World Map and clicks the zone button (Main Town, Fishing Pier, Vivid Swamp, Volcanic Island, Arctic, Evernight Peak), waits for the saved scene, then walks x/y (facing axis last, 8 px stop-short tolerance only on the saved-facing axis, across-facing axis must be reached so a blocked across-facing axis fails instead of sitting, 80–400 ms holds at 0.09 px/ms, three consecutive no-movement holds switch axis, 18 s cap, starved FPS bail), clicks the portable seat, keeps the sit retry and CAST check, 90 s budget. Non-map scenes (Winter Cottage burrow and interiors) return only when already in that scene; otherwise the route fails honestly and keeps the run. The fixed Vivid Swamp route, 75 s budget and action order are unchanged. Review follow-up 2026-12-27: tightened arrival tolerance, made blocked-axis counts consecutive, removed the unused `externalRun()` `lastSeat` copy, merged duplicate panel last-seat validation/arming, and simplified planner helpers. Second follow-up 2026-12-27: made the arrival rule strict — only the saved-facing axis may stop short (8 px), the across-facing axis must be reached (0.5 px or a hold touching/crossing the target line, never walked again after that), and a blocked across-facing axis holds three times then fails `did not reach the last seat` instead of sitting; a blocked saved-facing axis within 8 px still sits; blocked across-facing and blocked saved-facing simulations added (`tests/last-seat.test.js`, 17 tests; `walkCrossTolerance` removed). Spec `docs/specs/2026-12-27-last-seat-return.md`; task `docs/tasks/TASK-2026-12-27-last-seat-return.md`; candidate note `docs/releases/3.9.134.md`; build 1,463,115 / `8ac39e7b…`; focused 364/364, full 1253 (1252 pass, 1 skipped), typecheck 0, docs 4/4; 3.9.134 approved for release 2026-12-27 (publication pending); three waivers deferred to 3.9.135 remain waived, not passed.

## 2026-12-26 Fish inventory smart-sell rules, filter-aware picks, Select visible clarity and filled icons (3.9.133, published 2026-12-26)

- **Fish inventory smart-sell rules, filter-aware picks, Select visible clarity and filled icons (implemented 2026-12-26; 3.9.133 published 2026-12-26 as tag `v3.9.133` → `fddc14c`; CI `51934026469` green; source `10:23:13Z`, mirror `10:23:54Z`, both 1,446,097 / `c07fb9e9…`; stable URL HTTP 200 same bytes/hash; release.js --check 0; fresh-profile PASS 12.7 s; live ego(lite) check passed 2026-12-26; base 3.9.132 published 2026-12-26, tag `v3.9.132` → `71e3b7d`; publication plan executed; three waivers deferred to 3.9.134, not passed).** Owner follow-up on the 3.9.132 sheet: selling with filters selected raised a Shiny worry, Select visible looked ineffective on kept-only views, smart-sell should sell Common/Uncommon any quality while Rare keeps Pristine/Exquisite, and inventory icons should be filled rather than outline. `analyze()` and `smartSellPlan()` now share rarity-aware `qualityKeptFor()`: Common/Uncommon have no quality protection, Rare keeps only Pristine/Exquisite, other tiers keep `protectQualities`; Shiny, Shards, best copy, aquarium, sold, Epic+ and unknown gates stay unchanged. Smart-sell picks intersects the cached plan picks with the current filtered/sorted rows (Shiny-only or Rare Pristine/Exquisite = 0 picks; banners report picks or no match and that Shiny/kept fish stay unselected); the rules line and Edit rules note state the new rules, and rule toggles re-analyze immediately so Allow Shiny/Allow Epic and Keep best never wait for the 500 ms tick. Select visible shows `Select visible (N)` for unprotected rows on the rendered page, disables at 0 and explains Shiny/kept rows stay unselected through title/aria; shared helper removes duplicated counting logic. The sheet and its panel row render filled 24×24 Material Icons (Apache-2.0, `UI_FILLED_ICONS`, `.msi.fill{fill:currentColor;stroke:none}`), keeping `data-icon` names; other panel icons keep the outline set; attribution added to `THIRD_PARTY_NOTICES.md`. Spec `docs/specs/2026-12-25-fish-inventory-and-smart-sell.md` unchanged (52,008 bytes / `0de13d6a…`); old global Fine/Decent rule and non-filter-aware picks superseded per owner follow-up. Task `docs/tasks/TASK-2026-12-26-fish-inventory-sell-rules.md`; review `docs/reviews/2026-12-26-fish-inventory-sell-rules.md`; release note `docs/releases/3.9.133.md`, manifest `docs/releases/3.9.133.json` published (3.9.132 manifest archived unchanged). Live ego(lite) check PASS 2026-12-26: exact dist loaded temporarily into the owner's open lofi.town tab (Tampermonkey unchanged), cached inventory 26,465 records; Shiny-only and Rare Pristine/Exquisite gave 0 picks with warning and disabled `Select visible (0)`; Rare + all six qualities selected 615 fish / 42,166 coins (first 80-row page: 79 selected rows all Rare Impressive, 1 kept Rare Exquisite); Allow Shiny on selected 23 Shiny / 33,550 coins with warning and 2 Shiny kept; all 24 sheet SVGs filled, panel card 18 icons with only inventory row fish + `chevron_right` filled; sell screen not opened, no fish sold or moved, coins 854,034 unchanged. Focused 104/104; full 1232/1232; typecheck 0; build twice 1,446,097 / `c07fb9e95ff1a5190bbcfcc742b4f466ea261c83281de6ea797b37cf8c584975`; validator `VALID` (published); manifest consistent (`--mirror` verified). Plan `docs/releases/3.9.133-publication-plan.md` executed 2026-12-26 (owner approval recorded `2026-12-26T10:15:11Z`); three waivers from 3.9.132 recorded as waived, not passed, deferred to 3.9.134.

## 2026-12-26 Fish inventory sheet UX fix, grid overlap fix and UI polish (3.9.132, published 2026-12-26)

- **Fish inventory sheet UX fix, grid overlap fix, readable grid meta and List/Grid view (implemented 2026-12-26; code commits `86904f1`, `04a8ef6`, `65dbe44`; 3.9.132 published 2026-12-26 as tag `v3.9.132` → `71e3b7d`; PR #42 merged `581b687`; CI `51919735403` green; source `08:10:24Z`, mirror `08:11:01Z`, both 1,435,145 / `e02e0b35…`; stable URL HTTP 200 same bytes/hash; release.js --check 0; fresh-profile PASS 11.6 s; base 3.9.131 published 2026-12-26).** Two owner reports on published 3.9.131 in BrowserOS Neo at Marlin's sell shack: first, closed Rarity/Quality/Edit menus, the rules popover, a blank empty banner and the "No fish loaded yet" state stayed painted over loaded rows (module display CSS overrode `.hide`); fixed with scoped `.inv-sheet .hide{display:none}`, upward popover, Escape/focus, search clear, no-results Clear filters and optional List/Grid view. Second, arrows on grid cards with wrapped Shiny+Kept badges marked coins/date lines crossing the card border into the next row: `.inv-list.inv-grid` auto tracks resolved to the card `min-height:132px` while content needed ~144px; fixed with `grid-auto-rows:max-content`, a separate `.inv-badges` row, full-width ellipsis name and a two-row grid meta. Third, real Legendary cards with long weights like `183151.74 kg` cut the quality word with an ellipsis: grid meta now uses two wrapping flex rows (row 1 rarity + quality + date; row 2 weight + coins), no ellipsis on quality, date/coins right-aligned and wrapping to a second line if values grow so the card and grid row grow instead of colliding; list view keeps inline meta order via `display:contents`; narrow cards tighten padding and row gap below 480px. UX/UI review (ten heuristics): merged selection/layout `.inv-controls-row`, search field with leading search icon and in-field clear, `color-scheme:dark` + green `accent-color` for native controls, focus-visible/hover/active/disabled states, 8-item Rarity menu with no desktop scrollbar, fish-icon empty state, footer divider, and inline Lucide icons (lucide-static v1.96.0, ISC) in panel.js `UI_ICONS` for search, chevrons, arrows, list/grid, package/waves, sparkles, gem, bookmark, eraser, pencil, info, coins, arrow-right-left, refresh-cw, external-link and close; no CDN/font/network, visible labels kept, icon-only sort direction labelled. Spec `docs/specs/2026-12-25-fish-inventory-and-smart-sell.md` unchanged (optional grid view at owner request); task `docs/tasks/TASK-2026-12-26-fish-inventory-ux.md`; review `docs/reviews/2026-12-26-fish-inventory-ux.md`; release note `docs/releases/3.9.132.md`. Build 1,435,145 / `e02e0b35…` (two builds identical, code commit `65dbe44`); full 1230/1230; focused 89/89; typecheck 0; docs 7/7; validator VALID (candidate); doctor 0. Real Chromium checks on the 140-row fixture at 1170×874 (4 columns, 143.86px cards, 0 overlaps, 0 overflow), 600×800 (3 columns, single-row controls, no horizontal overflow) and 420×760 (2 columns, controls wrap, no horizontal overflow); real-card width sweep at 380, 420, 480, 500, 520, 540, 560, 600, 620, 640, 760 and 1170px (160 live rows) showed 0 overlaps, 0 clipped meta fields and no horizontal scroll; panel tests cover grid CSS/meta tracks, Lucide icons/cards, tabs/Aquarium Sell hidden, sort/direction, Show more and Clear filters; PR #42 CI run 51914382680 green for code+tests (test, typecheck; release skipped for a candidate). Earlier 3.9.132 build `f4b023b6` was live-injected into the owner's existing 26k-row tab (26,460 rows) and passed closed overlays, menus/rules/filters, 80/80 real sprites, selection, close paths; the follow-up build `c643c976` loaded 26,460 rows and 160/160 sprites but showed 14/160 quality words clipped on long-weight Legendary cards; the grid-span build `7aac0c09` (commit `bc85ac9`) was screenshot-checked clean on 160 real rows and then replaced; the final flex-row build `e02e0b35` (commit `65dbe44`) was live-injected on the same 26k-row tab and showed 160 real grid rows with 4 columns, all cards 143.86px, 0 card/child overlaps, 0 clipped quality/meta, 8px bottom inset and 160/160 real sprites loaded, then 80 list rows at 40px with 0 overflow and inline meta order kept; no fish moved or sold, 0 selected, sell screen closed during the check; injection temporary (reload loads Tampermonkey 3.9.131); 26k timing not re-measured.

## 2026-12-26 Fish inventory, aquarium moves and smart sell (3.9.131, published)

- **Fish inventory, aquarium moves and smart sell (implemented 2026-12-25/26; PR #41 merged `3e5ae24`; published 2026-12-26 as tag `v3.9.131` → `e788b58`; CI `51888351370` green; source `03:10:39Z`, mirror `03:11:12Z`, both 1,415,576 / `5b4698a5…`; anonymous stable URL HTTP 200 same bytes/hash, `@version 3.9.131`, stable `@updateURL`; `release.js --check` 0; fresh-profile PASS 12.7 s, 266×596 px, guard 0; three waivers deferred to 3.9.132, not passed).** Adds a `Fish inventory` row and sheet under the panel: read-only game-cache reader (`fishInventory`, no fetch or token), quality/coin/shard formulas, top-50 aquarium on-display set, smart-sell protections and plan, search/filter/sort, retryable `game-inventory` pause guard, and a game-UI bridge with order/label/price/precheck gates for aquarium moves and open-sell-screen sales only. Selections are batched in verified jobs of up to 500 fish with a poll-bounded list-lag wait, sold-only partial coins, truthful stop cause, progress card and Cancel after the running batch; a player-opened Town Almanac stays open. Wave 1 extracts the sheet to `src/inventory-sheet.js` with 26k caches; wave 2 adds a sheet-owned `analyze` memo and faster row build; wave 3 adds stateless fast ISO parsing, one query-cache scan per read and `Number.isFinite` normalization. Spec `docs/specs/2026-12-25-fish-inventory-and-smart-sell.md` unchanged (52,008 bytes / `0de13d6a…`); task `docs/tasks/TASK-2026-12-25-fish-inventory-and-smart-sell.md`; review `docs/reviews/2026-12-25-fish-inventory-and-smart-sell.md`; release note `docs/releases/3.9.131.md`, plan `docs/releases/3.9.131-publication-plan.md`, release task `docs/tasks/TASK-2026-12-26-3.9.131-release.md`. Build 1,415,576 bytes / `5b4698a5…`; full 1223/1223; typecheck 0; docs 7/7; validator VALID; doctor 0. Live: reader 26,398 fish, tile order 26,326/26,326, `sell-screen-closed` abort, Leech move in/back; script-driven live sales of 6 cheap Anchovy and Cancel after batch 1. Not run: real 500-fish batch, full 11,751-pick sale, hand-clicked sheet controls, Tampermonkey Update click. Three waivers (`speed-calibration-matrix`, `field-watch-runbook`, `secret-trophy-live-capture` E1 pending) deferred to 3.9.132, not passed; `firefox-live-session` retired.

## 2026-12-25 Secret trophy card capture (3.9.130, published)

- **Secret trophy card capture (implemented, 2026-12-25, version 3.9.130; PR #39 merge commit `95bd361`; published 2026-12-25 as tag `v3.9.130` → `a895a75`; CI `51820537306` green; source 17:19:24Z, mirror 17:19:38Z, both 1,247,703 / `d579375d…`; stable URL HTTP 200 same bytes/hash; fresh-profile check could not launch in sandbox (`libglib-2.0.so.0` missing), not passed; closeout commit `c3802c9`, final closeout CI `51822036514` green).** After the trophy catch text parses, `recordCatch` samples one padded card crop into a single slot (≤ 7 Hz, owned pixel copy so the shared WebGL `glBuf` cannot overwrite it); `captureCardBlob` encodes from that slot with no live read, or takes one full-canvas read when no slot exists. Optional card-node presence probe (never drives crop geometry) with validated node rules and fail-closed `cardNodeMismatch`; actor input evidence over the card-pending window; honest early-dismissal failures (`card-dismissed-before-settle`, `no-card-frame`); existing 180 ms retry and 2500 ms cap preserved; bounded diagnostics ring (`F.status().trophyDiag`, ≤ 10); loop hold-input guard in `src/loop.js`; additive `captureMeta` in `autofish.js`/`panel.js`; shared `trophyDiagBuild`. Secret tests 27/27; focused 260/260; full 1177 (1176 pass, 1 skipped); typecheck 0; docs 4/4; spec `docs/specs/2026-12-25-secret-trophy-card-capture.md` unchanged (`53cc3242…`); review `docs/reviews/2026-12-25-secret-trophy-card-capture.md`; release note `docs/releases/3.9.130.md`, plan `docs/releases/3.9.130-publication-plan.md`, release task `docs/tasks/TASK-2026-12-25-3.9.130-release.md`. E1 live next-Secret gate pending, waived to 3.9.131, not passed; carried waivers `speed-calibration-matrix` and `field-watch-runbook` also waived to 3.9.131, not passed.

## 2026-12-21 readUI frame cache (3.9.129, published)

- **readUI CSS frame cache (implemented, 2026-12-21, version 3.9.129; commits `cfb6f3d` and A3 harness `24336e1`; published 2026-12-21 as tag `v3.9.129` → `01aeac5`; CI `50807856944` green; source/mirror 1,225,494 / `d01531c7…`; fresh-profile PASS 13.4 s).** Owner instruction: "The rerun phase split shows the lockDial gap is all in grab. Cut the per-read getBoundingClientRect from readUI by caching the CSS frame with resize invalidation, in a separate next-version task without changing the gate or thresholds, then re-run A3 Option B and record the result." `uiCssSize()` now uses the cached detector frame `readUIFrame()` instead of `uiFrame()` → `uiCanvas.getBoundingClientRect()` on every detector read; invalidation covers window resize, `fullscreenchange`, `visualViewport` resize, a `ResizeObserver` on the UI canvas, canvas swap, backing-store width/height change, disconnect and `resetSurface()`; `uiFrame()` stays live at DOM boundaries (`cssPoint`, `F.zones`); a refresh keeps `uiFrameCache` for `canvasDprForReport()`. Focused perf+coords 59/59; full 1149/1149; typecheck 0; build 1,225,494 / `d01531c71a80c0cb3858407cdcac50ea42870337417ed3e33a0019222fe8c0d5`; docs 4/4; doctor 0. Live A3 Option B re-capture on 3.9.129 vs control v3.9.93 (2 windows/side, 0 rejected, clean 60 s profile; same gate and thresholds): C1 PASS (findBubble 42.54 vs 93.06 ms/s, 54.29% lower; snapshot 22.41 vs 46.88 ms/s, 52.20% lower), C2 PASS (fullRes readbacks 40.59 vs 57.23/s), C3 PASS (3 vs 3 prompt episodes, missed 0/0, p95 400.5 vs 510.8 ms), C4 PASS (`lockDial` 23.59 vs 21.30 ms/s = +10.75% within ±20%; `grab` 2.35 ms/call vs 7.30 on the 3.9.128 rerun; profile gBCR under `F.lockDial` 13.4 ms vs 110.5 ms), C5 PASS (clean profile 8.22% detector share, 0 focus losses), C6 info only (`ms/call` 2.3218 vs 0.6770). W1 A3 Option B passes on the 3.9.129 candidate chain; W1 overall awaits owner acceptance; W2 unchanged. Review `docs/reviews/2026-12-21-3.9.129-a3-option-b.md`; spec/task `docs/specs/2026-12-21-readui-frame-cache.md`, `docs/tasks/TASK-2026-12-21-readui-frame-cache.md`; release note `docs/releases/3.9.129.md`, plan `docs/releases/3.9.129-publication-plan.md`, release task `docs/tasks/TASK-2026-12-21-3.9.129-release.md`.

## 2026-12-21 PiP UI polish (unreleased, version stays 3.9.128)

- **PiP UI polish (implemented, local commit `fe93726`, 2026-12-21, not pushed).** Owner request: auto-hide the PiP controls when the PiP window is not active, make the phase chip smaller and translucent, replace the text-label buttons with clearer glass filled icon buttons, and steady the PiP view during the reeling dial and catch card. This **supersedes** the 3.9.127 "always-visible PiP toolbar" rule (`cb2e419`); Reload game visibility/click routing and the chip facts are unchanged. Controls (`#af-pip-controls`) default to `opacity:0;transform:translateY(4px);pointer-events:none` and show on `#af-pip.win-focus` (PiP window `focus`/`blur` through `document.hasFocus()`, also refreshed by `renderPip()`), `#af-pip:hover` and `#af-pip:focus-within`; `__panel.pipPreview().focused` reports the state and the focus/blur listeners are removed on close. The phase chip is compact translucent glass (`padding:4px 7px`, `line-height:1.22`, 6 px dot, resting `rgba(10,14,19,.68)` + 8 px blur + dark text shadow, hover `.8` after the review raised the first-pass `.42` for legible contrast) and keeps the 11 px type floor and every fact/highlight. Full view/Focus view, Pause/Resume, Stop and Reload game are icon-only 28 px round glass buttons with inline filled SVG paths, `aria-label` + `title`, hover lift, focus ring and the amber Reload tint; Reload stays hidden unless a stuck/blind/panel-error hold needs it. In `autofish.js` the focus camera eases the crop rectangle toward the `pipFocusCrop` target (`PIP_CAM_TAU_MS` 140 ms) and holds it inside dead zones (`PIP_CAM_DEAD_X` 16, `PIP_CAM_DEAD_Y` 14, `PIP_CAM_DEAD_W` 8 board px; 4 px while framing a catch card so the card stays inside its 16 px pad); the first focus frame after attach or a view switch snaps, Full view stays the fixed whole-board fit, every focus frame stays inside the board on a preview aspect change (camera width clamped to the board, fixed after review), and `renderPip()` is the only writer of the PiP root class (focus/blur events re-render it). Live PiP sampler before the change (45 s, 360×230 focus mode): 19 crop pans, 4 zooms, an 80.6 px one-frame pan and 114.3 px one-frame zoom on catch-card open (75 px pan / 144 px zoom back on close) and 12.8 → 1.9 px prompt-bob steps. React Bits was investigated and rejected: it is a React component library and would add React to this plain-JavaScript userscript. Live PiP sampler after the change (60 s, 1082 draws, catches 64→66): max one-frame step 34.2 px pan / 12.2 px vertical / 67.2 px zoom (before 80.6 / 48.0 / 144.0), catch-card open and close spread over 6–7 frames and prompt bob reduced to one 6 px step; the live check also showed the hidden Reload icon rendering because the new `display:inline-flex` rule overrode `[hidden]` (fixed with `#af-pip-controls button[hidden]{display:none}`), and the live UI probe verified focus/blur auto-hide and hover/focus-within reveal. Review `docs/reviews/2026-12-21-pip-ui-polish.md` (READY FOR HUMAN DECISION, no blocking findings); focused 219/219; full 1144 tests (1143 pass, 1 skipped); typecheck 0; build 1,221,785 / `ad63c146…`; doctor 0. Spec/task: `docs/specs/2026-12-21-pip-ui-polish.md`, `docs/tasks/TASK-2026-12-21-pip-ui-polish.md`; verification results and commit SHAs (`c203977` W1 follow-up, `fe93726` PiP) are in the task record.

## 2026-12-20 W1 runtime performance repair candidate (3.9.128, published)

**3.9.128 published 2026-12-20** as tag `v3.9.128` → `0e16663`; CI `50673363271` green; source `20:05:54Z`, mirror `20:06:33Z`, both 1,211,864 / `c509343f…`; `release.js --check` 0; fresh-profile PASS 13.6 s; `releases/latest` serves 3.9.128. Owner instruction "release and publish" recorded at `2026-12-20T19:48:00Z`. Build **1,211,864 / `c509343f…`** twice; full suite **1140/1140**; typecheck 0; docs 4/4; doctor 0. Ships the authorized W1 runtime performance repair candidate: A2 displayed-timer `panelSignature` semantics, guarded unchanged DOM writes, Diagnostics report caching/refresh, reduced layout work and explicit-invalidation `profileOpen` scan cache; A3 real-work counters, `profileOpen` scan cache and dense-surface early reject while keeping `nextBubbleAt`, thresholds, calibration, 40–90 ms throttle, 200 ms pixel-miss reuse, 66 ms snapshot cache and `tickPerf` accounting/percentile unchanged. Live evidence on the repaired candidate (`ea493f0c…`, same runtime source, 3.9.127 version stamp): W1 idle **PASS** (2 idle ticks, 0 paints, guard 0); A2 **NOT PASSED** (2 of 3 fresh windows accepted, p95 18.4 / 7.7 ms > 4 ms gate; window 3 failed `run-not-running` after the reload storm cap); A3 same-scene comparison and clean 60 s profile **not rerun** on the repaired candidate (published 3.9.127 baseline remained measured fail). No new W2 session ran. Carried waivers `speed-calibration-matrix` and `field-watch-runbook` stay waived to **3.9.129**, not passed. Spec/task/review: `docs/specs/2026-12-20-3.9.128-w1-perf-repair.md`, `docs/tasks/TASK-2026-12-20-3.9.128-w1-perf-repair.md`, `docs/reviews/2026-12-20-3.9.128-w1-perf-repair.md`; release note `docs/releases/3.9.128.md`.

## 2026-12-20 PiP control truth, 250-card rolling cap and Billy Bass card capture (3.9.127, published)

**3.9.127 published 2026-12-20** as tag `v3.9.127` → `7041b54`; CI `50637552044` green; source `14:30:42Z`, mirror `14:31:05Z`, both 1,205,676 / `c33d0548…`; `release.js --check` 0; fresh-profile PASS 12.8 s; `releases/latest` serves 3.9.127. Build **1,205,676 / `c33d0548…`** twice; full 1137 tests (1136 pass, 1 skipped); typecheck 0; docs 4/4; doctor 0. No live checks ran for 3.9.127. Carried waivers `speed-calibration-matrix` and `field-watch-runbook` stay waived to 3.9.128, not passed. Specs/tasks: `docs/specs/2026-12-20-pip-control-truth.md`, `docs/specs/2026-12-20-trophy-cap-250.md`, `docs/specs/2026-12-20-billy-bass-animated-card-capture.md`; release note `docs/releases/3.9.127.md`.

- **PiP controls and status truth (`cb2e419`).** The PiP toolbar is always visible on the window root. The fallback card hides Focus/Full and keeps Pause/Resume, Stop and Reload game; the toast sits above the controls and the fallback gets bottom padding. Reload game shows only on a result-missing pause, blind warning or panel-error banner while running or paused: result-missing calls the shared `reloadStuckCatch()` helper (also used by the main primary button) and blind/panel-error calls `manualReloadGame()`. No new game call, storage key or automatic reattach. The chip and fallback show phase/reason, `preview frozen`, catches, run time, catches/hour when eligible and the last catch species/rarity with Legendary/Secret colour; the last catch is memory-only from `onCatchCue`, seeded from `currentLog().last` and refreshed on profile switch. A ready attached preview whose `pipPreviewStats().draws` stops changing for 5 s is marked frozen (`preview frozen` in the chip, `Preview frozen` / `The game view stopped updating — reload if fishing is stuck` in the overlay, `__panel.pipPreview().frozen`), cleared by a new draw, fallback, close or reattach. `tests/result-missing.test.js` now checks the `reloadStuckCatch()` route.
- **Trophy cap 250 (`fa91133`).** `TROPHY_CAP` 100 → 250 for the rolling 24h `cards` store. Pruning, retention count/text (`N/250 saved`), slots, empty copy, render slice and hint tooltip follow the constant; tests read it from `panel.js`. TTL, three-copy grouping, eviction order and the unlimited `kept` store are unchanged.
- **Billy Bass card capture (`ae40889`).** `hasAnimatedCardArt(species)` is true only for trimmed `"Billy Bass"`, the only fish with animated card art. Its capture skips the 180 ms steady-frame hold while keeping the 450 ms reveal wait and 2500 ms settle cap; static cards keep the hold. When the settle cap ends the wait, `recordCatch` sets `settleTimedOut` and the first capture attempt uses `allowFallback: true`, `gateFrac: 0.78` and the current surface (`uiCanvas || gameCanvas`) on a gate miss, so a plausible cap frame stores a PNG flagged `meta.fallback: "inner-not-settled"` and `meta.settled: false`. On-time captures stay strict; the one 180 ms retry and hole/flash rejection are unchanged.
- **State.** Published 2026-12-20 (release commit `7041b54`; tag `v3.9.127`); no live check was run for 3.9.127.

## 2026-12-20 Recover a stuck catch without reloading (3.9.126, published)

**3.9.126 published 2026-12-20** as tag `v3.9.126` → `343eb85`; CI `50594030035` green; source/mirror 1,196,671 / `1c4318af…`; fresh-profile PASS 21.7 s. Feature commit `caaf2c9`; base 3.9.125. Spec and task record:
`docs/specs/2026-12-20-stuck-catch-in-place-recovery.md`, `docs/tasks/TASK-2026-12-20-stuck-catch-in-place-recovery.md`.

- **Why.** On 2026-12-20 one winning catch left the game frozen for 23.1 minutes. After a win the game
  asks the server for the result and locks all input with the reason `waiting-for-result`. Only its own
  `onFishingResult` removes that lock, and nothing in the game times the wait out. The bot held its
  casts, stopped after 10 minutes, and the only way out was a page reload.
- **New switch: `Recover a stuck catch without reloading` (default off).** It sits under
  **Auto-recover a stuck game** and is saved with the other settings. One click passes it to the
  running core (`tune({ inPlaceRecover })`); the panel passes it again at start and on every tick, so
  a watchdog restart keeps it. Off, the core never calls game code and nothing else changes.
- **What it does.** When a catch has had no result for 8 s (the existing latch) and the game's input
  lock measures `waiting-for-result`, the core calls the game's no-result handler once:
  `fishingMgr.onFishingResult(null)`. The game shows its cast prompt again and fishing continues with
  no reload. The call counts as a recovery only if, within 2 s, the lock is gone and the cast prompt
  is visible.
- **The rule.** The bot never writes to the game. Reading it (its prompts, its `FishingManager`, its
  input lock) has always been allowed and is not a write. The one exception is this switch: one
  opt-in call per stuck catch, made only when nine guards hold in the same tick (switch on; a latched
  catch; no dial or prompt on screen; a live `FishingManager`; the lock readable and holding
  `waiting-for-result`; the game not fishing; the handler present; not already tried for this catch;
  under the cap).
- **Bounded.** At most one call per catch and 3 calls in any rolling 60 minutes. The count is kept in
  memory, so a reload resets it; the 2-per-hour reload cap still bounds that case.
- **Fallback unchanged.** A refused call or a failed check changes nothing else: the clock is held,
  the page reloads after 60 s when **Auto-recover a stuck game** is on, and a latch that survives
  10 minutes still stops the session with `result-missing`.
- **Log lines.** `in-place unlock call` (with `heldMs` and the lock reasons), then `in-place unlock`
  or `in-place unlock failed` (with `heldMs`, `verifyMs` and the reason). A refused call logs
  `in-place unlock refused` with its reason, once per catch; the cap logs `in-place unlock cap`.
  Recoveries and failures are counted in `stats.inPlaceUnlocks` and `stats.inPlaceUnlockFails`.
- **Evidence, not a guess.** The latch now also records what the game reported: `lock`, `isFishing`,
  `canCatch`, `fish`, `rarity`, `challenge`, `dialCause` (what started the dial: `tap`, `space`,
  `tap+space`, `unknown` or `none`) and `sinceReelMs`. The Diagnostics hold line prints each one it
  has (`game lock …`, `fish …`, `dial by …`, `N s since REEL`, `fishing …`, `can catch …`,
  `challenge …`, `recovered in place (N ms)` or `in-place call failed: <reason> (N ms)`), and the run
  receipt carries them in `lastResultMissing`.
- **State.** Published in 3.9.126, off by default. Verified on the real game on 2026-12-20, with the game's answer held back for
  one catch: the latch fired, the bot made its one call, the lock went and the cast prompt came back
  within 0.3 s of the call, there was no reload, and the next fish was caught about 43 s later. A
  natural stuck catch has not been seen. One thing that run corrected: after a recovery the same
  catch no longer raises the hold again.

## 2026-12-18 Kept trophy collection, 100-card rolling cap, Firefox retired and live-evidence harness (3.9.125, published)

**3.9.125 published 2026-12-18.** Tag `v3.9.125` → `b3cbafd`; CI `50354987329` green; source `17:58:33Z`, mirror `17:59:10Z`, both 1,178,327 / `04579da5…`; `release.js --check` 0; fresh-profile PASS 13.0 s; `releases/latest` serves 3.9.125. Build 1,178,327 / `04579da5…` twice; full 1105/1105; typecheck 0; docs 4/4. Ships the approved kept-trophy collection (IndexedDB v2 `kept` store with no 24h TTL and no card cap; `keep: true` rows migrate out of `cards`; `Kept` tab with lazy 24-page list and Show more; view-scoped clear; dual-store clean/restore/counts; keep/release routing and copy; snapshot reads both stores) and raises `TROPHY_CAP` 40 → 100 for the 24h `cards` store with the pruner, retention text (`N/100 saved`), render slice, empty copy, hint tooltip (`100-card cap`), tests and probe all reading the constant. D1 Option B records Firefox as not supported (`firefox-live-session` retired, never called passed); README/PRODUCT stay Chrome/Edge only. Adds `scripts/live-evidence.js` (probe, snapshot, screenshot, watch, w1-idle, w1-a2, w1-a3, `--stub-server`), stub end-to-end tests and the W1/W2 runbook; stub-tested only, W1–W2 not run. Two owner live gates (`speed-calibration-matrix`, `field-watch-runbook`) stay waived to 3.9.126 and not passed. Specs/tasks: `docs/specs/2026-12-18-kept-trophy-collection.md`, `docs/specs/2026-12-18-trophy-cap-headroom.md`, `docs/specs/2026-12-18-3.9.125-live-gates-closeout.md`; release note `docs/releases/3.9.125.md`.

## 2026-12-18 Art-trim trophy captures and PiP unsupported message (3.9.124, published)

**3.9.124 published 2026-12-18.** Tag `v3.9.124` → `5991a3e`; CI `50227503709` green; source `04:50:28Z`, mirror `04:51:27Z`, both 1,172,280 / `771a11ed…`; `release.js --check` 0; fresh-profile PASS 14.2 s; `releases/latest` serves 3.9.124. Ships two follow-ups. (1) `captureCardBlob()` keeps the largest visible crop when oversized fish art reaches the game-view edge: the four bounded crop steps stay, one final bounded step grows to the canvas edge (1024 px width cap), and the capture is saved as a PNG with `clipped: false`, `artClipped: true` when the card frame fits at least 4 px inside the canvas. A frame within 4 px of the edge still stores no PNG (`clipped: true`, `captureClipped: true`). The `Art trimmed` badge stays; viewer note and badge tooltip read `Part of the art at the game-view edge was cut; the card frame is complete.`; Download returns the stored PNG; old saved cards are unchanged. (2) The PiP unsupported message now says `PiP needs desktop Chrome, Edge, or Brave — the Document Picture-in-Picture API is missing. Keep this tab visible.` or reports that the API is present without `requestWindow`; `pipUnsupportedMessage()` is the single check/message helper. Tests: trophy-render 26/26; PiP panel 13/13; pip 12/12; full 1093/1093; typecheck 0; docs 4/4; build 1,172,280 / `771a11ed…` twice; `tests/timing.test.js` capture-loop assertions updated in `94c040a` for the bounded final growth step. Three owner live gates stay waived to 3.9.125 and not passed. Spec/task `docs/specs/2026-12-18-3.9.124-trophy-art-trim-visible-crop.md`; release note `docs/releases/3.9.124.md`.

## 2026-12-17 Keep running in PiP (3.9.123, published)

**3.9.123 is published (2026-12-18)** as tag `v3.9.123` → `b531cd0`; CI `50188683114` green; source `00:04:04Z`, mirror `00:04:45Z`, both **1,171,859 / `e4bcabdd…`**; `release.js --check` 0; fresh-profile PASS 15.3 s (version 3.9.123, panel mounted 266×589 px, guard 0, stable `@updateURL` present); `releases/latest` serves 3.9.123. It ships the off-by-default **Keep running in PiP** control: a Document PiP window mirrors the live game view so a hidden tab keeps rendering and fishing, with Focus/Full view, Pause/Resume/Stop, a status chip, a fallback card and a 15 fps `pipSlow` guard (doctor `pip-slow` warn, detector-health finding). Returning to the lofi.town tab leaves PiP open, the preview attached, the toggle on and the run in its current state until the switch is turned off; switch-off and the PiP window's own X clear the preview and leave the run running; closing it hidden restores the normal hidden pause. The candidate black `Playing in PiP` cover was measured A/B/A and removed (visible +9.0%, hidden +7.8%, RAM unchanged). Focused 213/213; full 1093 tests (1092 pass, 1 skipped); typecheck 0; docs 4/4; doctor 0. Three owner live gates (speed/calibration matrix, Firefox live session, field-watch runbook) are waived in the published manifest to 3.9.124 and **not passed**. Release note `docs/releases/3.9.123.md`, plan `docs/releases/3.9.123-publication-plan.md`.

**Gate: passed on live data.** In Ego Lite (Chromium 158), with the rebuilt dev core served by `fishserve` into the live LoFiTown tab, switching tabs left `document.visibilityState === "hidden"` while the Document PiP window stayed open. Hidden+PiP ran 394 s (6 min 34 s, 198 samples every 2 s; every sample `hidden`, `pipActive` true, phase `running`): catches 6 → 14 (+8), attempts 6 → 14 (+8), lost 0, misses 0, dials closed +7 (the 8th catch's dial closed just before the first hidden sample), presses +37 with 37 accepted and 0 rejected, stalls 0, 14,745 frames = 37.4 fps. Reported fps averaged 38.3 after the first transition sample (min 31.7, max 98.6); p50 ~27 ms, p95 ~44 ms, worst frame gap 127.4 ms; no sample had `stalled` or `pipSlow`. The guard (`PIP_MIN_FPS = 15` averaged over 5 s, `STALL_MS = 2000`) would not trip at the measured 31.7 fps minimum and 127.4 ms worst gap. Visible baseline on the same build: 6 catches / 6 attempts / 0 missed / 0 lost in 186 s at ~124 fps, 29/29 presses accepted (120.9 fps at the switch). An earlier Phase 0 gate over 360 s measured 8 catches / 8 attempts / 8 hits / 0 misses / 0 stalls at ~38 fps, against 8 catches in 180 s at ~102 fps visible; the first probe measured hidden+PiP at ~31–32 fps vs ~130–143 fps visible. The hidden rate is lower (~1 catch per 49 s vs ~1 per 31 s visible), but every hidden attempt landed and no guard fired.

**Returning to the tab keeps PiP on (final behavior).** Removed `pipAutoClose`, `closePip(true)` and the `onVisible()` auto-close path. Returning to the lofi.town tab leaves PiP open, the preview attached, the toggle on, and the run in its current state (running stays running; paused stays paused); the `PiP closed — back on the lofi.town tab` path is removed. One click opens PiP. Turning the switch off closes PiP, clears the preview, restores the game, turns the switch off, leaves the run running and shows `PiP closed — live view off`. Closing the PiP window with its own X also turns the switch off (the browser needs a fresh click to reopen) and shows `PiP closed — live view off` while visible; the switch never claims PiP is open when it is not. Closing PiP while hidden keeps normal hidden behavior: `hiddenAt` is restored, the panel ticks once, and the banner is `PiP closed — normal hidden pause is back` (5 s hidden pause and 2 min `Stop when hidden` defaults). Copy now says `Stays on when you return to the game tab` in the PiP toast/subtitle and fallback card, and `stays on when you return to this tab` in the toggle tooltip and open status banner; the label stays `Keep running in PiP`. Auto-open is still not possible because `documentPictureInPicture.requestWindow()` needs a user gesture.

**Close while hidden: normal hidden behavior returns.** A scheduled `documentPictureInPicture.window.close()` closed PiP 8 s after the tab went hidden. While PiP was open the run stayed `running` (16 hidden samples). After the PiP window closed (last PiP sample 09:55:31.892Z), the panel kept running for the normal 5 s hidden window (`lastTickAgoMs` 504 → 6004 ms, 11 samples) and then went `phase: "paused"`, `pauseReason: "hidden"` at 09:55:37.893Z (6001 ms after the last PiP sample). It stayed paused while hidden; after returning to the tab, status reported `visible: true`, `hidden: false`, `pipActive: false`, phase paused/hidden. `Stop when hidden` uses the same `hiddenSince` clock in `session.js`, so the default 2 minute stop also runs from the close; the panel test covers both the hidden pause and the later stop after PiP closes.

**Cover A/B test (candidate removed).** A temporary `#af-pip-cover` was added inside the panel's closed shadow root behind `.wrap`: fixed over the viewport, solid black, centered `Playing in PiP` text, `pointer-events:none`, `aria-hidden="true"`, shown only while PiP was open, with a test-only `__panel.setPipCoverForTest` override for A/B switching in one session. On the cover candidate (1,173,926 bytes / `f6c66918…`): computed background `rgb(0, 0, 0)`, fixed `inset: 0`, `pointer-events: none`, `z-index: 0` behind `.wrap` (`z-index: 1`); `elementFromPoint` at the game center returned `CANVAS` (the cover is skipped); the real canvases stayed 1065×748 `block`/`visible`; the preview was ready with 2 layers; a live screenshot showed the black cover with `Playing in PiP` and the panel above it. Method and numbers (Ego Lite / Chromium 158, active swamp run, Focus view, fixed PiP and viewport, PowerShell `Get-Process` once per second on the Ego process tree):

| A/B/A segments | Cover off 1 | Cover on | Cover off 2 |
| :--- | ---: | ---: | ---: |
| Visible: 30 s warm-up, 75 s each | | | |
| CPU sec/min | 93.51 | 97.65 | 85.58 |
| Mean working set MB | 1817.6 | 1884.7 | 1883.9 |
| Mean private MB | 2338.0 | 2376.8 | 2378.4 |
| Game fps | 140.3 | 140.1 | 141.0 |
| Preview fps | 18.5 | 18.4 | 18.4 |
| Catches | 1 | 4 | 2 |
| Accepted presses | 5 | 21 | 11 |
| Hidden + PiP: 45 s each | | | |
| CPU sec/min | 64.23 | 48.28 | 44.80 |
| Mean working set MB | 1458.3 | 1436.0 | 1430.8 |
| Mean private MB | 2363.7 | 2294.8 | 2295.9 |
| Game fps | 48.2 | 31.9 | 31.6 |
| Preview fps | 15.0 | 14.4 | 14.4 |
| Catches | 2 | 2 | 1 |
| Accepted presses | 11 | 10 | 6 |

Visible cover-on CPU was +9.0% above the mean of both off segments (97.65 vs 89.55 sec/min); hidden cover-on CPU was +7.8% above its adjacent off segment (48.28 vs 44.80 sec/min). RAM was effectively unchanged (differences within segment spread and well below 5%). Game/preview fps were unchanged visible and matched hidden+PiP; hidden samples were 19/20/20 with visible transition samples 3/0/0, detection stayed clean (catches and accepted presses continued, rejected 0, errors 0, `tickErrors` 0, stalls 0, `pipSlow` false, layers 2, ready every sample, no errors). **Decision:** the plan keeps the cover only for a repeatable meaningful CPU or RAM saving (about 5% beyond noise) with no detection/input regression. The measurement found no saving and slightly higher CPU, so the cover was removed instead of shipping a black screen for no gain. The `#af-pip-cover` CSS/DOM, `pipPreview().cover`, and `setPipCoverForTest` override were removed before the final build. **Measurement limits:** Ego Lite / Chromium 158 only; CPU and RAM are for the whole Ego process tree, not an isolated tab; segments were 45–75 s and include segment spread/noise; the cover cannot stop the game rendering because the PiP preview and detection need the live canvases (it only paints over the visible viewport).

**Implementation.**
- `autofish.js` owns `pipWindow()`, `pipActive()`, `realVisible()` and `fishingVisible() = realVisible() || (pipActive() && !F.pipSlow && !F.stalled)` (exposed as `F.pipActive`, `F.fishingVisible`, `F.realVisible`). `document.visibilityState` is never changed or spoofed.
- Every guard uses the shared helper: input refusal (`pressElement`, `clickElement`, `readGift`), `loopIo.isVisible`, the core frame loop, `checkStall` PiP health, panel `fishingVisibleNow()` for recalibration, blind repair, panel-error reload, soft repair, auto-claim, watchdog `health()` and tick facts; `session.js` `blindSilence`; `src/detector-health.js` and `src/diagnostics.js` `doctorInputs` ignore hidden only while `pipActive`, and keep `hidden` true.
- PiP health: `checkStall` uses the existing `STALL_MS` (2000 ms) stall flag and checks each 5 s window against real bot step frames (`F.stats.frames`): below 15 fps sets `F.pipSlow`. Either `F.stalled` or `F.pipSlow` makes `fishingVisible()` false, returning the run to the normal hidden pause; `pipSlow` resets on visible, PiP close, start and stop. Counting step frames (not rAF ticks) means a game that renders slowly also trips the guard.
- Status reports real `visible`/`hidden` plus `pipActive` and `pipSlow`; `exportDiag`, `exportRun`, `blindFacts` and `recordStall` add `pipActive` and `pipSlow`. `doctor` adds a `pip-slow` warn verdict, `detectorHealth` adds a medium `pip-slow` finding, and `F.healthKey`, `F.detectorHealth` and `doctorInputs` use real visibility plus `pipActive`/`pipSlow`.
- Panel: an off-by-default `Keep running in PiP` toggle in **Session & guards** opens a 360×230 resizable always-on-top Document PiP window with a live mirrored game view (`#af-pip-canvas`, view only), a square-cornered stage inside the browser's rounded frame, a status chip (`Phase: …`, `Catches: …`, paused/slow reason), a hover toolbar (**Focus/Full view**, **Pause/Resume**, **Stop**) wired to the panel's existing reducer actions, a keep-open toast (`Keep this window open` / `Stays on when you return to the game tab`) that fades after 6 s and hides from the accessibility tree, and a paused/slow overlay. The canvas backing store resizes with the window and is capped at 480 CSS px wide (DPR capped at 1.5); the preview also runs while idle or paused. If the core cannot supply a preview canvas or no frame is ready within 2.5 s, the panel rebuilds the centered status card (`Keep this window open` / `Stays on when you return to the game tab`). Returning to the lofi.town tab does not close PiP or clear the preview and leaves the run's phase unchanged. Switch-off and the PiP window's own X-close clear `pipWin`/`pipEls`, clear the preview sink via `F.clearPipPreview`, set the toggle off, and show `PiP closed — live view off` while visible; closing while hidden also restores `hiddenAt` and ticks once (`PiP closed — normal hidden pause is back`), so hidden time while PiP keeps the tab alive leaves `hiddenAt` null. A pending open is guarded against a second click and against pagehide, and `pageshow` clears `pageHiding`. Unmount/pagehide closes PiP. A browser without the API shows `PiP needs desktop Chrome, Edge, or Brave — the Document Picture-in-Picture API is missing. Keep this tab visible.` If the API object exists without `requestWindow`, the message says that instead. A failed open shows `PiP could not open — keep this tab visible`. `__panel.pipPreview()` exposes `{ open, mode, fallback, attached, canvas, stats }` and has no cover field.
- `autofish.js` preview sink: `F.setPipPreview(canvas, { mode })`, `F.setPipPreviewMode(mode)`, `F.clearPipPreview()` and read-only `F.pipPreviewStats()`. The render wrapper calls `owner._pipTick()` before `owner._postTick()`, so the copy runs right after each game draw while the WebGL buffer is valid, and independently of `F.running` (idle/paused mirroring). `pipTick` throttles to 20 fps, caches the canvas scene for 500 ms, and composes the Pixi renderer canvas plus the separate prompt/UI canvas (`layers: 2` live) into the PiP 2D canvas with `drawImage`; the real game canvas is never moved or resized. Focus crop order: open catch card (expanded crop fits the full card plus 16 px pad, scaled from device-space `F.lastCardRect`), locked dial (`F.geo`), `F.lastBubble` + 49 px (dial sits below the prompt), then remembered focus/hint/center; Full view fits the whole board with `pipFitRect`. `pipSceneNow` filters out canvases under 25% of the largest candidate area and under a 160×120 game-canvas floor, for both the Pixi/UI canvases and the fallback DOM scan, so a 48×64 icon chosen as `uiCanvas` before the game canvases exist is ignored. The preview never reads pixels back and leaves `pipActive`/`fishingVisible`/`pipSlow`/15 fps guard logic unchanged.
- `types.d.ts` adds the optional visibility fields, preview methods on `FishApi`, and `PanelApi.pipPreview()` (without a cover field).
- Tests: `tests/panel-render.test.js` replaces auto-close assertions with stay-open-on-return tests for running and paused runs (toggle on, preview attached, no auto-close banner, hidden→return does not pause), switch-off close, external X-close, updated copy, hidden+PiP close restoring hidden pause, and a game-canvases-untouched test; `tests/panel.test.js` guards persistent copy and no remaining auto-close text; `tests/pip.test.js` and `tests/renderhook.test.js` preview coverage is unchanged.

**Limits (measured):**
- PiP only helps while its small window stays open. Returning to the lofi.town tab leaves PiP open and the switch on until you turn the switch off; closing the PiP window with its own X also turns the switch off (reopening needs a fresh click). Closing it while hidden restores the normal 5 s hidden pause and the default 2 minute `Stop when hidden`.
- Reloading or navigating the game tab closes PiP. Returning to the lofi.town tab no longer closes PiP. Opening PiP needs a click (`documentPictureInPicture.requestWindow()` needs a user gesture), so it cannot open itself automatically when you switch tabs.
- Hidden+PiP on the live-checked candidates measured ~29–33 fps in Ego (median 33, average 33.6 on the earlier 76.99 s window) with the preview at ~14.4–15 fps avg vs ~120–141 fps visible in earlier probes; catch cadence is slower.
- The black cover was removed after A/B testing: it saved no CPU or RAM (visible cover-on CPU +9.0%, hidden +7.8%, RAM effectively unchanged) and it cannot stop the game rendering because the PiP preview and detection need the live canvases. The A/B numbers are above; measurement was limited to Ego Lite / Chromium 158 and the Ego process tree.
- Minimizing the Ego Lite window already keeps the page `visible` and fishing without PiP (measured previously); this may differ in Chrome or Edge.
- A covered window may still need browser launch flags (`--disable-features=CalculateNativeWinOcclusion --disable-backgrounding-occluded-windows`, or `WindowOcclusionEnabled=0`); PiP is not a covered-window fix.
- Chrome/Edge only (`documentPictureInPicture` plus a click); Firefox is not supported or tested.

**Final live check (2026-12-17, final build 1,171,859 bytes / `630109b9…`).** The final no-cover build was installed in Ego Lite Tampermonkey (Reinstall popup), lofi.town was reloaded, the loader's owner **Play** control was clicked, the character walked back to the Vivid Swamp seat with `returnToSpot('vivid-swamp-marlins-rear')`, and a real **Start** click began a run. The page had `hasTestHook: false`, `pipPreview()` keys `open, mode, fallback, attached, canvas, stats`, and no `#af-pip-cover`. One real click on `Keep running in PiP` opened PiP with `pipOpen: true`, preview `open/attached` true, `ready: true`, `layers: 2`, Focus canvas 451×314, PiP toast/subtitle `Stays on when you return to the game tab`, note `Keep this window open`, and panel status `PiP open — stays on when you return to this tab`. A scheduled page watcher ran while UIA switched to New tab for 14 s and back: 17 hidden samples (22:59:58.449Z–23:00:14.448Z) all had `pipOpen: true`, `running: true`, `phase: "running"`, `pipActive: true`, `pipSlow: false`, `stalled: false`; preview frames advanced +507 and draws +230; catches 1 → 2; after return 11 visible samples stayed `pipOpen: true`, `phase: "running"`, about 141.4 fps, `attached: true`, draws 718, layers 2, `lastError: ""`, `tickErrors: 0`, catches 2, attempts 2, presses 10 accepted / 0 rejected, status `PiP open — stays on when you return to this tab`, and no auto-close banner. Turning the switch off with a real click closed PiP (`pipOpen: false`, `pipActive: false`), cleared the preview (`open: false`, `attached: false`, `canvas: null`, `draws: 0`), kept `running: true` / `phase: "running"`, and showed `PiP closed — live view off`. Reopening and closing the PiP window with UIA `WindowPattern.Close` (hwnd 11013550) left PiP closed, preview cleared, run running, toggle text `off`, and the same banner; a separate idle check closing hwnd 3083974 also left the toggle `off` with the same banner. With `F.setPipPreview` temporarily made to return false, the fallback card showed PiP text `AUTOFISH Phase: running Catches: 2 Keep this window open Stays on when you return to the game tab`; switching off closed PiP, cleared the preview, restored `F.setPipPreview`, and left the run running. The run was stopped afterward (idle, PiP off), the temp server was stopped, and p1 was left on lofi.town with the final candidate installed.

**Checks (final build).** Typecheck 0; `git diff --check` clean apart from line-ending warnings; focused `tests/pip.test.js tests/renderhook.test.js tests/panel-render.test.js tests/panel.test.js tests/docs.test.js` 213/213; full suite 1093 tests, 1092 pass, 1 skipped, 0 fail; docs 4/4; `dist/autofish.user.js` built twice with matching 1,171,859 bytes / `630109b93eeb0f3086ff7f68e8ff37030b2aef615eccd6a929e1c20ca10cd32e`. Earlier split-candidate checks (preview controls, Focus/Full, resize, square inner corners, pause/resume/stop, manual close and fallback copy) ran on candidates 1,171,289 bytes / `db7a58e2…` and 1,172,025 bytes / `d0d69642…`; the persistent-switch and final live checks above ran on the final build. The PiP work is committed as `647fb4f` (feature) and `b0d83e5` (persistent switch, cover removed); the 3.9.123 release build is 1,171,859 bytes / `e4bcabdd…` (same source, version stamp changed).


## 2026-12-17 panel tick budget and bubble-scan reuse (3.9.122, published)

**3.9.122 is published (2026-12-17)** as tag `v3.9.122` → `d2b021d`; CI `49998781286` green; source `07:14:48Z`, mirror `07:15:05Z`, both **1,125,206 / `70d66c88…`**; `release.js --check` 0; fresh-profile PASS 15.2 s (version 3.9.122, panel mounted 266×589 px, guard 0, stable `@updateURL` present); `releases/latest` serves 3.9.122. It cuts the named panel render costs (A2: `renderLog()` memo, one `healthKey` read per paint shared with `renderDetectorHealth()`, cached display CSS size via `uiCssSizeForReport()` ≤1500 ms, guarded status/controls/banner/mode writes) and idle bubble-scan cost (A3: `F.findBubble` reuses a full pixel miss for `bubbleDeepIdleMs`, default 200 ms, after exact cast/reel checks; hits never cached). Focused tests 239/239; full 1066 tests (1065 pass, 1 skipped); typecheck 0; docs 4/4; doctor 0. A1 is narrowed to measured CSS-space cost only (not a true device-pixel pass); Chrome/Edge only; three owner live gates (speed/calibration matrix, Firefox live session, field-watch runbook) are waived in the published manifest to 3.9.123 and **not passed**. Release note `docs/releases/3.9.122.md`, plan `docs/releases/3.9.122-publication-plan.md`.

## 2026-12-17 receipt counts from compact export rows (3.9.121, published)

**3.9.121 is published (2026-12-17)** as tag `v3.9.121` → `74de212`; CI `49979820750` green; source `04:59:23Z`, mirror `04:59:35Z`, both **1,120,563 / `db6e2bcf…`**; `release.js --check` 0; fresh-profile PASS 11.8 s; `releases/latest` v3.9.121. It fixes the Diagnostics **Last run** receipt summary: `exportRun()` stores compact attempt rows with `v`, `sp`, `r` and `t`, but `summarize()` read only `verdict`, `species`, `rarity` and `startAt`, so every compact row counted as neither a catch nor a loss. `src/receipt.js` now maps both shapes to one attempt shape before scoping, counting and picking the best catch. Regression test: `tests/receipt.test.js` adds the compact `v`/`t` row case. Build **1,120,563 bytes / `db6e2bcf…`** twice; typecheck 0; docs 4/4; doctor 0. Three owner live gates (speed/calibration matrix, Firefox live session, field-watch runbook) are waived to 3.9.122 and **not passed**; old trophy cards passed on 3.9.120. Release note `docs/releases/3.9.121.md`, plan `docs/releases/3.9.121-publication-plan.md`.

## 2026-12-17 cached Species reload hardening (3.9.120, published)

**3.9.120 is published (2026-12-17)** as tag `v3.9.120` → `6a20275`; CI `49945985715` green; source `00:57:59Z`, mirror `00:58:17Z`, both **1,119,826 / `344847e8…`**; `release.js --check` 0; fresh-profile PASS 13.5 s; `releases/latest` v3.9.120. It hardens the cached Species reload fallback: build **1,119,826 bytes / `344847e8…`** twice; focused `tests/game-journal.test.js` 18/18; full 1062 tests (1061 pass, 1 skipped); typecheck 0; docs 4/4; doctor 0. `src/game-journal.js` reads the newest `fishingJournal` entry and every live account scope (`fishingJournal` key[1], `lobbyPlayer`/`pagedLobbyList` key[2], `burrow-preview` key[1] JSON account id) in one `cacheFacts()` pass; any two distinct live scopes make `read()` and `readCached()` return null, and `readCached()` needs exactly one scope matching the stored snapshot, so old and new account queries cannot expose a stale snapshot. The loose fallback path is removed. `tests/game-journal.test.js` covers old/new lobby and burrow queries, stale `fishingJournal` plus a new-account query in both orders, conflicting `fishingJournal` entries in both orders, later-conflict snapshot invalidation and numeric account ids. Live reload check on the hardened candidate: reload before opening Town Almanac showed the cached Species row 225/232 · 97% from the game cache with the sync hint, guard 0, Town Almanac closed (`docs/reviews/2026-12-17-cached-species-reload-3.9.120.md`). Four owner live gates (old trophy cards live check, speed/calibration matrix, Firefox live session, field-watch runbook) are waived to 3.9.121 and **not passed**; release note `docs/releases/3.9.120.md`, plan `docs/releases/3.9.120-publication-plan.md`.

## 2026-12-16 combined 3.9.119 release (3.9.118 follow-ups + held-gate code)

**3.9.119 is published (2026-12-16)** as tag `v3.9.119` → `3c2d3bb`; CI `49785928433` green; source `11:29:18Z`, mirror `11:29:39Z`, both **1,118,930 / `0adcd40b…`**; `release.js --check` 0; fresh-profile PASS 11.7 s; `releases/latest` v3.9.119. It combines both batches: build **1,118,930 bytes / `0adcd40b…`** twice; focused 149/149; full 1059 tests (1058 pass, 1 skipped); typecheck 0; docs 4/4; doctor 0. Six owner live gates are waived to 3.9.120 and **not passed** (`docs/reviews/2026-12-16-owner-live-runbook.md`); release note `docs/releases/3.9.119.md`, plan `docs/releases/3.9.119-publication-plan.md`. **Batch A (3.9.118):** `src/game-journal.js` adds one bounded local snapshot (`autofish:game-journal:v1`, names/shiny/key/query-uid scope/savedAt, live-change writes only); `F.log()` uses live → snapshot → local with `speciesSource`/`speciesKey`/`speciesSyncedAt`; the Species row labels cached data with its time and the `Open Town Almanac → Fishing overview to sync` hint, and separates `Game collection · Shiny N` from `Local ledger · ...`. Old trophy cards are flagged `Old capture` at a named 320 px small-capture threshold (480 px capped cards never flagged); a complete non-fallback same species+rarity+variant capture replaces an old small unkept copy, with kept cards protected. Repair gate/evidence/heartbeat/reload paths share `attemptRepairReload` with identical behavior/messages. README/PRODUCT now claim Chrome/Edge only; stale 3.9.103 screenshots are marked historical until the owner takes a fresh synced-Species capture. **Batch B (3.9.119):** C1 `F.calibrate` returns structured no-dial/unreadable/weak/ok/drift verdicts and sets the baseline only on the first `ok` (same five radii × 72 angles; no tune/storage/fetch); A2 `panel.js` profiles render phases in `tickPerf().renderPhases`, memoizes settled Diagnostics/evidence strings and removes layout reads from neutral ticks (rAF dirty-skip/idle-zero kept); A3 `autofish.js` keeps exact cast/reel UI first, gates `probeOtherSurface`/`bubbleAnywhere` on prompt opportunity, and shares a cached `fishingManager()` lookup (no threshold or verdict change; frozen fixture parity passes); A1 has no code change — true device-pixel measurement and AC-03 narrowing rule are in the owner runbook. `scripts/firefox-audit.js` (dev-only, not bundled) was rebuilt for the owner Firefox session. Live checks/matrix are waived to 3.9.120 and not passed (`docs/reviews/2026-12-16-owner-live-runbook.md`). Specs/tasks: `docs/specs/2026-12-16-3.9.118-followups.md`, `docs/specs/2026-12-07-3.9.101-held-gate-fix-pass.md`, `docs/tasks/TASK-2026-12-16-3.9.118-followups.md`, `docs/tasks/TASK-2026-12-16-3.9.119-held-gate-code.md`.

## 2026-12-16 Species tab synced from the game fishing collection (3.9.117, published)

3.9.117 reads the game's already-loaded `fishingJournal` cache without a new fetch or auth request and uses it for the Species tab; if the cache is not loaded the panel keeps the local ledger with an explicit `game data not loaded` label. The `Events & other` rows (`Event pages`, `Other`) are removed, leaving only Fishing Pier, Swamp, Volcano and Arctic, and each missing fish name uses its rarity color. `Last run` and the Shiny/Golden/Unknown line stay tied to the local ledger and get a `Local ledger ·` prefix when the game source is shown. Published 2026-12-16: tag `v3.9.117` → `ac850da`; CI `49715600290` green; source/mirror 1,065,135 / `f7d0aa63…`; `release.js --check` 0; fresh-profile PASS 15.0 s (3.9.117, panel mounted, guard 0, 266×589 px); `releases/latest` v3.9.117. Build **1,065,135 bytes / `f7d0aa63…`** twice; focused 183/183; full 1019 tests (1018 pass, 1 skipped); typecheck 0; docs 4/4. After the audit, `Last run` shows `Local ledger · Last run +N new species` in game-synced mode, the panel honors an explicit local source, and a bridge test executes the real `F.log()` block. Live BrowserOS lofi.town check (read-only): the cache reader found 225 caught names / 49 shiny with 0 fetch calls, and an isolated preview inside the live tab showed 225/232, 8 tiers, four locations 56/58, 60/61, 50/51, 46/46, no Events & other rows, and 7 rarity-colored missing names at 266 px; the active 3.9.116 run stayed running, not paused. Installed 3.9.117 in BrowserOS Tampermonkey and reloaded the live lofi.town tab: the active Flow run auto-continued and the installed panel showed `225/232 · 97%`, four locations 56/58, 60/61, 50/51, 46/46, 8 tiers, `Local ledger · Last run +0 new species`, `Missing 7 by group` and 7 rarity-colored names after Town Almanac → Fishing overview loaded the game's cache; until the game loads `fishingJournal` after a reload the panel uses the labelled local-ledger fallback. Spec: `docs/specs/2026-12-16-3.9.117-species-game-sync.md`.

## 2026-12-16 Species locations and magazine event groups (3.9.116, published)

3.9.116 adds Town Almanac location rows (Fishing Pier 58, Swamp 61, Volcano 51, Arctic 46), an `Event pages` row (Halloween 6 + Christmas 6 = 12) and an `Other` row (Shared Betta 1 + Special 3 = 4) to the Species tab, plus a grouped missing list. Build **1,054,507 bytes / `9fd7c14a…`**; full 1006 tests (1005 pass, 1 skipped); focused 200/200; typecheck 0; docs 4/4; doctor 0. Published 2026-12-16: tag `v3.9.116` → `723466f`; CI `49696456613` green; source/mirror 1,054,507 / `9fd7c14a…`; `release.js --check` 0; fresh-profile PASS 9.9 s; `releases/latest` v3.9.116. The isolated Ego preview check passed at 266 px on the live 135/232 snapshot with the active 3.9.115 run untouched. The in-game 3.9.116 tab check is pending and waived to 3.9.117, **not passed**. Plan: `docs/releases/3.9.116-publication-plan.md`; release note: `docs/releases/3.9.116.md`.

## 2026-12-15 Trophy card quality Phase 2 (3.9.115, published)

Phase 2 is complete and live-proven in the Ego Lite game tab by runtime injection. The **3.9.115 release** rebuilds it at **1,040,381 bytes / `60614a48…`** (same code as the tested `6e3e44f1…` build, plus the 3.9.115 version stamp; two consecutive builds are byte-identical). Published 2026-12-15: tag `v3.9.115` → `9ffd999`; CI `49498033693` green; source/mirror 1,040,381 / `60614a48…`; fresh-profile PASS 11.5 s; `releases/latest` v3.9.115. An earlier 3.9.114-stamped 1,040,381-byte build was installed in Ego Lite Tampermonkey (stored source hash matched) and the tab was reloaded once (version 3.9.114, panel mounted, guard 0 errors, idle; no run started). The viewer never enlarges a saved PNG past its natural pixel size; `captureCardBlob` uses the named bounded `CAPTURE_MAX_W = 1024` device-px width cap; and capture holds until two nearly identical inner-card frames are at least **180 ms** apart (`cardFrameSteady`, same gate read, one reusable sample buffer; raised from 90 ms after review found an overshoot bounce can pause ~120 ms) while keeping the 450 ms animation wait, 2500 ms settle cap, one bounded retry and flagged fallback. Tested 180 ms build **1,040,381 bytes / `6e3e44f1…`**; 3.9.115 release build **1,040,381 bytes / `60614a48…`**. Live proof (2026-12-15, build 1,040,404): a normal **Blue Lobster** stored a settled **380×475** PNG (13,505 B, content 360×459, gradient 5.04, no fallback) and the live viewer showed **380×475 at scale 1.0**; a forced late **Garden Eel** reached the 2500 ms cap in **2789 ms** with flagged `captureFallback: 'inner-not-settled'` (PNG 442×553, 15,701 B). Live forced attempts exposed two retry bugs: the loop tapped the card before the 180 ms retry, and a `setTimeout` retry read transparent pixels outside the post-render tick. Fixes hold the card while pending, run the retry inside `stepFrame` at/after 180 ms with a 1000 ms watchdog, and tap after capture (`deferredTap`). A fresh-eyes review found the 1000 ms watchdog could finish while the retry `toBlob` was still encoding; `finish()` is now single-shot with an explicit held-card flag (`trophyCardHeld`) and clears wait state through `resetTrophyWait()` (`src/loop.js` reviewed unchanged), with a watchdog-during-retry regression test. The controlled real-Chrome Secret harness was rerun on the final 1,040,381-byte 180 ms build: both Secret scenarios stored settled **357×446** PNGs (58,594 B, content 341×389) viewed at **357×446**, scale 1.0. The live proof ran on 1,040,404; the final build differs only by the single-shot finish/held-card guard and its regression test. No live Secret catch occurred. Audit: 0 art-trim, 0 over-strip, 0 JPEG; crop/scrim and no-PNG policy unchanged. Focused **274/274**, timing **68/68**, full **996/996**, docs+fishserve **29/29**, typecheck **0**; runtime-injected for the live proof, then final build installed in Ego Lite Tampermonkey; reload verified version 3.9.114, panel mounted, guard 0, idle, no run started. Current store after proof: 40 records / 35 PNG / 5 no PNG / 550.6 KB, old Secret rows present. Release note: `docs/releases/3.9.115.md` (published 2026-12-15). See `docs/reviews/2026-12-15-trophy-card-quality.md`.

## 2026-12-15 Profile-scoped trophy expiry pruning (3.9.114, published)

Trophy expiry pruning now applies only to the profile being pruned. `trophyPrunePlan()` returns early for records whose profile does not match the target, so a save, list or refresh in one profile cannot delete another profile's expired or undated unkept cards. Kept records returned for cap and duplicate checks also stay limited to the active profile. The 24-hour TTL, Keep protection, 40-card cap, duplicate thinning and Clear scope are unchanged. A focused regression test covers expired, undated and fresh records in `default` and `alt`. Focused trophy/render/panel/layout tests **225/225**, timing **65/65**, full suite **991/991** (real-Chrome layout ran), typecheck **0**, build **1,036,989 / `b64cafe8…`** twice. Published 2026-12-15: tag `v3.9.114` → `6f7ec0a`; CI `49467025955` green; source/mirror 1,036,989 / `b64cafe8…`; fresh-profile PASS 12.0 s. Prior 3.9.113 published 2026-12-15 added native-size trophy PNGs, the 1024 px capture cap and the two-frame size check. Review: `docs/reviews/2026-12-15-trophy-card-quality.md`.

## 2026-12-15 Trophy cards show native pixels (3.9.113, published)

A read-only audit of the live trophy store found **40 records: 37 PNG and 3 no PNG**. All three Secret cards are small saved captures — **203×254**, **208×260** and **289×317** — and the old 465 px minimum enlarged them **1.83×**, **1.79×** and **1.47×**. That enlargement was the visible softness. The only soft Legendary PNG was Mermaid? at **258×322 shown at 373×465 (1.44×)**. Two Giant Squid records are edge-clipped and have no PNG; one old Oh Boy Thats A Big Bass record has no PNG. The audit found **0** late fallbacks, **0** legacy JPEGs, **0** art-trimmed records and no scrim over-strip. Five captures hit the old 480 px cap; the three stored ones are Dipterus (508→480), Nyarlathotep (646→480) and Narwhal (526→480). The fix stops `trophyCardFit()` from enlarging a saved PNG and sets `sizeTrophyShot()` to `min(nh, availH)`; the 465 px placeholder remains. The capture cap is now **1024** device pixels. A two-frame size check holds the capture until the card's opaque box stops changing, so a Secret card is not stored while its reveal is still scaling it up. Old PNGs cannot be re-captured, and the clipped-card policy is unchanged. Focused tests **224/224**, timing suite **65/65**, full suite **990/990** with the real-Chrome layout running, typecheck **0**, build **1,036,830 / `4750740f…`** twice, fishserve **25/25**. A fixed-build probe on 2026-12-14 ran the rebuilt **1,033,001-byte** viewer/cap build in the signed-in tab: all 12 current PNG cards rendered at natural size (image = figure = natural), the no-PNG Narwhal showed the 372×465 placeholder, and an 844×500 stage downscaled Mermaid? 380×475 to 296×370. The old 3.9.112 probe still showed the old 208×260 → 372×465 (1.788×). The 2026-12-15 check on the **1,033,001-byte** viewer/cap build measured all 37 stored PNGs at scale ≤ 1. The final **1,036,830-byte** build with the two-frame size check is now installed in Ego Lite Tampermonkey (3.9.112); after one reload its panel mounts, the phase is idle, and the timing check is loaded; no run was started. The current store held 13 records / 160.2 KB; the old Secret and Mermaid? records were absent. Evidence and the full table: `docs/reviews/2026-12-15-trophy-card-quality.md`.

## 2026-12-11 Trophy viewer is the saved catch screenshot only (3.9.111, release candidate)

> **Superseded 2026-12-15:** the 465 px minimum below is removed for saved PNGs; the 465 px placeholder remains. See the native-pixel section above.

The trophy card viewer is now the saved catch PNG, or a plain card-shaped **“No card screenshot saved”** placeholder. It does not draw custom card art, species art, an atlas strip, or a Billy overlay; the only extra mark is the game's own generic shiny star twinkle on a shiny card. The earlier 3.9.111 candidate that capped every card far below the 3.9.100 reference and refused upscaling was a regression: the 3.9.100 reference card is **372×465**. The new build uses a **465 px minimum**: the 372×465 reference renders 372×465, a 290×363 capture upscales **1.281×** to **371×465**, a 442×553 capture keeps its natural size, and a short stage scales the card down. The 4:5 stage, the centred card and the stage + meta dock group remain; the dock keeps a 22 px gap at 1173×840, 844×708 and 844×500. The placeholder itself now uses the same 465 px standard; it measured 372×465 on the wide and 844×708 stages and 296×370 on an 844×500 stage. The three synthetic `billy-live-*` records were deleted; 37 real records remained, then an external run added one real Whale Shark, for 38 at close. The smallest real PNG, a 290×363 Barreleye, upscaled to 371×465 at 1173×840 and 844×708; a clipped in-memory row rendered the 372×465 placeholder with no image or species art. The generic shiny star twinkle and small list thumbnails stay, because they use the game's own atlas art, not a custom card. A read-only `__panel.trophyLayout()` probe reports the rects. The store has **no real Billy record**; the Billy-labelled card and the missing card were shown live only through non-persisted in-memory rows, then removed by reload. Release prep restored the star mount: the guard now uses `stage.contains(img)` instead of the impossible `parentNode === stage`, with a real-DOM red→green test. Published 2026-12-11: tag `v3.9.111` → `04b3f93`, CI `48737530283` green, source/mirror 1,029,205 bytes / `6bc2c678…`, fresh-profile PASS 13.5 s. 963/963, focused trophy/viewer 216/216, typecheck 0. A1 live evidence was skipped at the user's instruction because the game was paused with `player-block`. The 1,029,205 build was not installed for A1, the shiny star was not observed live, and no A1 evidence file exists. A1 is not passed. Release note: `docs/releases/3.9.111.md`; plan: `docs/releases/3.9.111-publication-plan.md`.

## 2026-12-06 Detector health and calibration (3.9.100, local candidate)

Detector health is now one read-only projection instead of numbers scattered between the doctor, the blind warning, readback cooldown and `F.perf()`. A new pure `src/detector-health.js` returns `held | warming | healthy | waiting | degraded | blind | miscalibrated` for prompt, dial, card and readback: deliberate holds suppress false findings, a fresh no-signal run is `warming`, real silence still uses the existing 45 s doctor and three-minute warning boundaries, and a failed channel is `degraded` rather than calling the whole detector blind. Fixed prompt/dial/card counters are scalars, never per-frame history. `F.detectorHealth()` returns the report; `F.calibrate()` keeps its existing five radii × 72 angles and one readback, adding a `paletteReport` verdict (`ok | weak | drift | no-dial | unreadable`) and an in-memory baseline that resets on Start/Stop; `F.calibration()` carries the last analysis additively. There is no `F.tune`, no `F.opts` mutation, no threshold write, no storage and no fetch. Diagnostics gains one compact category-only line (`Detector: healthy · prompt ok · dial ok · gl/gl`) and the existing perf JSON gains `detectorHealth`; no ticking ages, and a five-second non-tick read repaints only on a category transition. `doctor()` now receives `runAgeMs`, so a 20 s run with no signal says `warming` while 45 s of real silence stays `detector-blind`. Local candidate 3.9.100: 952,755 bytes / `94104831…` twice; 827/827 tests, typecheck 0, docs 4/4, doctor 0; browser/live exercised 2026-12-07, Gate 1 held; no tag/push/release. Spec `docs/specs/2026-12-06-3.9.100-detector-health.md`.

## 2026-12-06 Species completion tracker (3.9.99, local candidate)

The catch ledger now answers how much of the 232-row catalogue this browser profile has seen. A collapsed **Species** row sits directly after **Trophy cards** and before **Catch history**: `Species 37/232 · 16%` opens to eight tier lines with thin progress bars, `Shiny · Golden · Unknown` counts, and a bounded scrollable missing list in catalogue order. A closed 3.9.98 receipt adds `Last run +N new species`; the count is derived at render time from the receipt's existing `startedAt`/`endedAt` and the ledger's first-seen values inside that closed run, so the receipt stays aggregate-only. Variants mark their base species, the two display aliases resolve to the catalogue rows, `Golden Shiner` and `Golden Goldfish` remain their own species, and unknown names never lower completion. The projection is cached beside `worklist` on `F.log()` and included in the panel dirty signature; expanding the row writes no storage and issues no fetch. Local candidate 3.9.99: 918,033 bytes / `af17463d…` twice; 778/778 tests, typecheck 0, docs 4/4, doctor 0; browser/live exercised 2026-12-07 (partial), gate held; no tag/push/release. Spec `docs/specs/2026-12-06-3.9.99-species-completion.md`.

## 2026-12-06 Blind detector recovery and panel glass (3.9.95, published)

A 3.9.94 Flow run showed `DETECTOR-BLIND` for 29 minutes with the phase still `running`. The stored `sessions.csv` row ended `no-catch` at 191 minutes / 225 catches; code reading shows the 29 minutes were a normal no-catch retry window (10-minute pauses, 60-second retries that reset the no-catch clock, about 43 minutes to the fourth failure), not a panel crash. The live tab for that incident was already closed, so no guard read was possible then; a later clean installed-copy pass exercised the paused no-catch repair (600.249 s pause, about 6.0 s reload, same run, 38.012 s return, catch). 3.9.95 turns the warning into a repair: a separate 5-second health timer checks the blind warning before `tick()`, reloads at 3 minutes through the shared 2/hour gate with the exact run heartbeat and return spot, and continues the same run. Because the no-catch retry pauses the core (the loop stays alive but held), a paused `no-catch`/`cast-stall` retry is treated as active so the same 3-minute repair fires instead of waiting for the ladder; a refused gate stops with `detector-blind`; a panel-error arm reloads after three consecutive failing health checks; a glass **Reload game** action gives the owner a manual path; `lastBlindReload` records the decision. Chime chips now show `EPI LEG SEC GOL SHI HAL CHR` in neutral trophy glass (full names stay in `aria-label`/`title`, no dot), the Chime style dropdown is removed with the brighter voices permanent, and the Flow control is normal case, neutral glass, no green. Both live passes (paused no-catch and induced panel-error) are recorded 2026-12-06. Published 2026-12-06: tag `v3.9.95` → `93919be`; both assets 843,461 bytes / `b87214c5…`; fresh-profile PASS 13.1 s; `releases/latest` v3.9.95.

## 2026-12-05 A repaired run walks back to the seat (3.9.94)

An auto-reload is a repair, not a restart, and until now it repaired only the page: the reloaded tab landed in Main Town, the core cast from there, and the 45 s seat watchdog turned the silence into a seat hold. 3.9.94 carries `returnSpot: 'vivid-swamp-marlins-rear'` in both reload heartbeats and, on the continued start, walks the character back before the core fishes.

- `src/travel.js` is a pure planner: Play (≤20 s) → World Map (one retry) → the Vivid Swamp island tile (≤8 s) → `ArrowLeft` until the player's world x is ≤472 (a distance-scaled final hold; camera-left 279 is the measured seat camera and fallback, then 2.4 s + 1.4 s when no position or stage transform is readable; measured 2026-12-05 at ~143 fps: spawn (809.4,1000), camera 624, 0.089955 px/ms, 36.2 px per 400 ms step, seat x 472 crossed at 4037 ms, bus anchor (300,982) at 5952 ms, left edge x 9 at ~9.5 s; 8–9 s is the dry left edge, not the bus) → a 1.0 s `ArrowUp` (face the shoreline) → the portable seat (one retry; a wrong-facing seat is stood up with 600 ms and re-sat) → the `CAST!` prompt (one nudge), inside a 75 s budget.
- `F.returnToSpot`, `F.travelStep` and `F.travelState` own the DOM, the held keys and the log; the panel drives them from its tick. Every exit releases held keys.
- `stepFrame` takes a `travelHold` guard: no bubble read, dial, cast, prompt tap or seat claim while the walk runs, so `needsSeat` stays false and the seat watchdog cannot fire mid-walk.
- A failure names its step in the banner and the log and falls back to the existing manual seat hold. Manual reload and Continue Flow are unchanged; there is no new control.

Local build 3.9.94: 829,460 bytes / `623653d0…`; 121 targeted tests and the full 715-test suite pass, typecheck 0. Live 2026-12-05 on the shipped 829,460 build after a fresh reload: the installed copy reports 0.09/279/7000; the return route completed (`boot → mapWait → zoneWait → walkLeft → walkUp → sitWait → verify → done`) in 31.597 s, seated `portable-up` at (470.367,957.376) with `sit_up`, `seatState() === true`, `isRaycastHittingWater(50) === true`, the `CAST!` prompt 23 ms after done, and the unchanged cast path's first dial with 30 presses, 30 accepted, 0 rejected. A second fresh-reload route on the installed copy repeated `done` in 32.4 s with `seatState() === true` (its Start click did not engage the core); a third pass on that installed copy engaged Start and threw the first dial (20/20 accepted; attempt 1 lost after 23.566 s, no catch; guard 0/0); a fourth pass on a temporary document-start copy (marker `readyState:"loading"`, same 3.9.94 body) engaged Start, reached done in 32.117 s at seat (469.710,957.385), water true, and caught the first dial (5/5 accepted, 0 rejected; attempt 1 caught; guard 0/0 at catch). The temporary test copies were removed and the shipped document-idle 3.9.94 restored. The constants changed from the earlier calibration: walk speed 0.090 (was 0.0925), camera fallback 279 (was 274), cap 7 s (was 9 s); target 472 and fixed holds 2.4+1.4 s (342 px → x 468) stayed. The live fixes were the `FishingManager.castUI` prompt source, a walk aimed at the player's world x 472 with a distance-scaled final hold, the map tile under the agent overlay (prefer the zone button, skip `pointer-events:none`), and a bounded wrong-facing-seat recovery (600 ms `ArrowUp` + re-sit, three tries at the time; one attempt since 3.9.103).

## 2026-12-01 A cast that never lands keeps watching and explains itself (3.9.87)

- **A cast stall is a hold, not a stopped core.** `cast-stall` used to call `pauseCore`, which
  switched off the one thing that could see the returning prompt for 60 s of every retry cycle. The
  casts are now held (`holdCasts: true`, dated `stallSince`), the clock stays stopped, and the core
  keeps scanning at ~4 Hz with no line in the water. A prompt or dial seen during the hold (no older
  than 3 s) ends the wait at once instead of waiting out the retry timer; the 60 s retry and the
  3-retry budget are unchanged, and a catch, a start or a retry resets the budget.
- **The last retry is a hand-off, not a silent stop.** After three retries the reducer emits one
  `stallExhausted` action and stays paused. With **Auto-recover a stuck game** on and the 2/hour
  `reloadGate` free, the panel writes the `autoReload` heartbeat with `autoReloadWhy: 'cast-stall'`
  and reloads; the reloaded page continues the same run in both modes with `game reloaded after a
  stuck cast · run continued` and no interrupted row. Guard off or at the cap: `cast stalled — 3
  retries and still no prompt; reload the game tab`, then the normal stop row. One action, so a repair
  cannot become a reload loop.
- **The stall records what it saw.** `lastStall` carries `sinceBubbleMs`, `sinceDialMs`, `retries`,
  presses and presses landed, dials, the last bubble/dial causes, `needsSeat`, `seatState()`,
  `profileOpen`, `playerBlocked`, `typing`, visibility, the last attempt's `why` and the card
  parser's `parseWhy`. It is `__panel.lastStall`, rides `__fish.exportDiag()` as `stall`, survives
  the hold and the stop, and renders `last stall: no prompt for 92 s · no dial · seated · no profile
  · 61 presses · 50 landed`.
- **Honest copy.** The pause banner is `cast stalled — no prompt or dial for 90 s; retrying 1 of 3`
  (live count; `3 retries used` on the last wait) with no profile-popup guess. Every stop reason now
  reads in words through `STOP_WHY`, and a cast-stall stop adds its silence: `last stop: the cast
  never landed · no prompt for 8 min`. Timed window/cap stops still preempt the hold; Flow ignores
  both.
- **Live check (2026-12-01).** In the owner's game tab: the stall held the casts with the core
  scanning and the clock stopped, a real prompt resumed the run, the guard-on reload continued the
  same run, and the guard-off stop ended on the worded banner. No code changed after the check. The
  temporary continuation banner text and the mounted `last stop:` line were not captured (the stop
  banner outranks it), so both strings stay code-pinned.
- **Performance audit (2026-12-02, fresh Chromium + historical Firefox).** Fresh Chromium 3.9.87
  at 1179x821 dpr 1: stopped 143.6 / 7 / 7.1 / 13.9, running idle 135.3 / 7 / 7.2 / 42.0, collapsed
  130.7 / 7 / 13.9 / 90.5, expanded 135.3 / 7 / 7.4 / 41.8, Diagnostics 135.1 / 7 / 7.2 / 174.1,
  40-card drawer 129.9 / 7 / 13.8 / 208.7, viewer 140.1 / 7 / 7.1 / 21.0, actual focus mask 134.3 /
  7 / 13.8 / 34.9. Fresh 1459x954: expanded 126.2 / 7 / 13.9 / 55.8, Diagnostics 119.2 / 7 / 14.1 /
  83.5, 40-card drawer **99.6 / 7 / 21.0 / 118.4**. `fps`, `p95` and `worst` fail on the 1459 drawer;
  `worst` also fails 1459 expanded/Diagnostics and 1179 collapsed/Diagnostics/drawer. GL-only readback,
  0.00 MB/s, `lockDial` 4.25-4.56 ms at 2.1-3.1%, p50 7 ms, tick errors 0. Panel tick p95 is 10.57 ms
  (render self 1.77 ms); the 30-minute soak has 2/26 p95 and 6/26 high-severity detector-blind misses.
  The exact 3 x 20 s dial/catch states are unreachable (dial 1.1 s, card 0.84 s), not omitted. Firefox
  Developer Edition's earlier **real signed-in** matrix is historical and was **not rerun here**:
  running 96.9 / 7 / 20.9 / 104.4, 1459x954 83.1 / 7 / 27.9 / 139.3, soak 87.5 median / p95 30 (186
  max) / worst 452, 6 high-severity detector-blind. Live Firefox, its actual mask, 40-card drawer and
  heaps remain owner-gated/unverified; no synthetic hold was used. The original 1459 drawer miss was
  **not reproduced** by the stopped-bot alternating A/B: 1459 drawer 142.9 / 7.1 and expanded
  143.2 / 7.1; 1179 drawer 143.4 / 7.1 and expanded 143.2 / 7.1. The drawer is classified as
  game/temporal variance, not panel-owned. **Owner decision 2026-12-02: 3.9.87 ships without a
  fresh Firefox pass; Firefox is deferred to the next version. Panel tick p95
  10.57 and earlier game-caused tails are accepted residuals, not passes.** Report:
  `docs/reviews/2026-12-01-3.9.87-performance-audit.md`, `docs/perf/`.
- **Release state.** 3.9.87 is **published** from tag `v3.9.87` → `d8246f2`: 641/641 tests,
  typecheck 0, dist **692,120 bytes** / `63e88762…`; fast-forward `main` push `0721529..d8246f2`
  passed CI `46803715932`; source release `03:36:54Z`, mirror `03:37:31Z`; `release.js --check`
  exit 0; anonymous stable URL matched; fresh-profile install/panel **PASS** (3.9.87, mounted,
  0 guard errors, 266 × 487 px). Firefox remains unverified and deferred. Release notes:
  `docs/releases/3.9.87.md`.

## 2026-12-01 A stuck catch can no longer freeze a run (3.9.86)

- **The latch is a hold, not a stop-the-world pause.** A winning attempt whose result the game never
  sends used to call `pauseCore`, which stopped the one thing that could see a late card, prompt or
  dial; only a manual reload recovered, ending the run's remaining time. The clock still stops
  (honestly — it is not fishing), the core keeps scanning at ~4 Hz with no presses, and the run
  continues by itself when the late result arrives. `resume` is still refused; there is nothing to
  resume while the game is silent.
- **A bounded reload closes the loop.** After 60 s (was 15 s) the page reloads once and the same run
  continues in both Flow and Timed: `mode`, `fishingMs`, `catchCount` and `startedAt` are restored
  from the heartbeat, no interrupted row is posted, and the banner says `game reloaded after a stuck
  catch · run continued`. At most twice an hour; at the cap the clock stays held and the banner says
  so. A latch that survives 10 minutes stops the session with `stopReason: 'result-missing'`.
- **New guard: `Auto-recover a stuck game` (default on).** The recovery navigates the page, so it is
  a guard of its own; off = hold plus the manual **Reload game** button. The heartbeat now carries
  `todayMs`, so a continued Timed run spends the same daily budget.
- **Evidence, not a guess.** The latch records `parseWhy`, `shapeWhy`, `cardFrac`, `sinceCardMs` and
  `sincePromptMs` beside attempts/presses/dials, logs them in `result missing`, and keeps them in
  `F.lastResultMissing` after recovery. One Diagnostics line reads `last hold: no card · parse
  noprice · 8.2 s after the dial` — which separates "the game never answered" (`no card text at
  all`) from "a card it could not read".
- **Honest copy.** `no result for N s — the game has not answered the last catch; the clock is held`
  (+ `— reloading to recover` / `— reload the game to recover`). The unmeasured "input-locked" claim
  is gone; the phase chip reads `NO RESULT` and **Reload game** stays primary.
- **Release state.** 3.9.86 is a local build, not published: 616/616 tests, typecheck 0, dist
  **679,318 bytes** / `ada29906…`; `node scripts/release.js --check` stops at `no local tag v3.9.86`
  by design. Release notes: `docs/releases/3.9.86.md`.

## 2026-11-30 Trophy cards at full height, gift claims, and calmer chimes (3.9.83)

- **Gift dialogs finish.** The exact Open control is clicked only after a gift dialog is classified,
  then the emerging Town Key claim is re-read and clicked; the dialog must clear. Paid, upsell,
  profile and Settings-style dialogs are never touched. Open and Claim share a three-action budget,
  and the first Open waits at least 1.5 s after the prompt tap.
- **Dark cards settle.** Secret, Halloween and Christmas relax only the cream fraction; one bounded
  180 ms retry handles `inner-not-settled`, and the actual ink metrics are logged on timeout. A
  missing or clipped capture falls back to the species sprite.
- **The card keeps its height.** The list and viewer detect the saved card from the PNG's own pixels.
  The viewer fits that card at 72vh/82vw and lets the complete capture overflow visibly, so wide art
  is not shrunk or cropped; nav, dock and metadata stay above it. Metadata-less records are
  backfilled. **Download art** is still the full PNG.
- **Flow is still.** The animated SVG wave and gradient are gone; the Mode control is a static glass
  pill with mint Flow text and a muted Timed state.
- **Chimes and chips.** Halloween and Christmas use bell-like partials and distinct motifs; the tier
  grid uses three neutral-glass columns with full labels. The owner accepted the audition as
  “bell-like and distinct.”
- **Trophy entry.** A full-width `Trophy cards` row above Catch history opens the All view and restores
  focus; CSV stays in the log header.
- **Release state.** 3.9.83 is cut locally, not published: 596/596 tests, typecheck 0, docs 4/4,
  doctor 0, dist **669,778 bytes** / `e6df637c…`. Release notes:
  `docs/releases/3.9.83.md`. The live gift, next Secret/event and organic tier-disabled catches remain
  accepted RNG blocks; merge, tag and fresh-profile install are pending.

## 2026-11-29 Trophy rules made visible & a three-lane Flow wave (3.9.82)

- **EPI cards were a bug; some fish are scope.** The empty EPI tab came from `trophyEvictionOrder()`
  ranking an ordinary Epic below event/variant/kept cards: with 36 Christmas cards in a 40-card
  store, a newly captured Epic was the only rank-0 row and the pruner deleted it in the same write.
  3.9.80's `keepId` guard and duplicate thinning fixed it. Plain Rare/Uncommon/Common catches are
  still deliberately not trophy cards unless shiny or golden; only Epic, Legendary, Secret, event,
  Shiny and Golden catches are saved. Live 3.9.82: 29 cards, `EPI 6`, `SEC 1`, `CHR 19`,
  `Shiny/Gold 3`, with the newest Betta in the EPI tab.
- **24h is from the catch.** `trophyPrunePlan()` compares `rec.at` to `now - 24h`; there is no local
  midnight boundary and no background timer. Pruning runs on the next save or list read, and a kept
  card survives the TTL while still counting against the 40-card cap. Duplicate thinning skips a kept
  copy, so only the hard 40-card cap can evict one. The viewer now says
  `24h from catch` in its heading, empty footer, hint title and dialog label instead of `(24h)`.
- **Black edge is an enclosed scrim pocket.** Every pixel matching `alpha < 235 && rgb < 24` is cleared
  by `stripCardScrim()`, including the Fish-Deer antler pocket the old border-connected flood missed.
  The three live Fish-Deer cards recorded 4,338 scrim pixels each and measured 0 after Clean; 5 cards
  have backups. A Betta caught after the clean pass measured 0 before any Clean action, so capture
  already covers future fish. The pass is generic: a future fish with intentional translucent black
  art would also lose it, which is recorded as a residual risk.
- **Fresh captures are not “to clean.”** `saveTrophyCard()` records `captureClean` with the actual
  `scrimPixels`, `edgeSpecks` and `removed`; `needsTrophyClean()` returns false for that marker. On the
  next list read, older scrubbed cards are checked once and receive `captureClean.backfilled` plus
  `scrubCheckedAt`; already-cleaned records are skipped, and a record the pass cannot decode stays
  unmarked (legacy work, retried on a later read). A pass that reports no stats is unknown, never
  already clean. Genuinely legacy cards still show `N to
  clean`. Live: all 29 cards marked, the 3.9.81 Betta backfilled at 0 scrim pixels, Clean disabled and
  no “to clean” text.
- **Flow control.** The 30×14 three-lane glyph has a front line, a quieter back line and a lighter
  dashed current. Flow scrolls two 30-unit periods under a symmetric 60-unit mint→cyan→violet→pink
  gradient, so the second period no longer goes flat pink; the dashed lane's smaller swing keeps it
  inside the viewBox. Timed is dim and still; reduced motion stops both animations. The button's
  accessible name is mode-aware from first paint. Live: switching to Flow hid the Timed controls,
  stored `autofish.prefs.mode: flow`, and Start showed Pause/Stop. A 4× cropped live check confirmed
  three distinct lanes, continuous color and no bottom clipping.
- **Autofish review, no behavior change.** The tab was inside a burrow when started, so a running
  session saw no prompt and `doctor()` said `detector-blind` (“calibrate”) rather than naming the
  location. The earlier 3.9.79 run also carried 59 text-card fallbacks and 125 cast retries across
  28 catches in 20.7 min; recovery works, but both are latency signals. The footer noise is fixed:
  capture-time scrubbing is recorded and backfilled, so only genuine legacy cards count. Full evidence
  and recommendations:
  `docs/reviews/2026-11-29-3.9.82-trophy-audit.md`.

## 2026-11-29 Typing is not a lost seat, and a pending card outranks a prompt (3.9.81)

- **Phantom seat hold, reproduced live.** 3.9.79, page 55: the message log was open, the run had 87
  catches, and the panel showed `needsSeat: true`, `phase: paused`, `pauseReason: seat` with no dial
  for 124 s. The watchdog fires at 45 s of no dial/press/prompt and the seat hold then probes the cast
  key only once a minute, which is the reported "not catching after chatting" stall. Escape does not
  close lofi.town's message log (checked live); its own `Close message log` button does.
- **What changed.** The frame driver now detects a focused `input`/`textarea`/contenteditable before
  any fishing work and reports `typing: true`: it clears `needsSeat`, presses nothing (Space would
  type into the field) and returns. Blur resets the cast window and seat grace, so the first frame
  after focus leaves casts. The panel shows `typing — paused: a text field has focus, fishing resumes
  when it does not`, suppresses the seat warning, and sets `data-typing="1"`. The once-a-minute seat
  probe clicks the message log's own close button so a real hold is not stuck behind it.
- **Seat watchdog verifies the chair (same build).** A 45 s silence no longer pauses on its own.
  The watchdog asks the game's own `localPlayer`; a seat (`currentSeatId` or a `sit` animation)
  logs `seat verified`, resets the window and keeps the 5 s cast retries running with no session
  pause. Anything else - including a game that cannot be read - gets one probe window, and only a
  second silent window sets `needsSeat`. The lookup only ever answers seated or unknown, so a
  transition can delay the hold but never cause one, and losing the React internals costs nothing
  but the shortcut. Live 2026-11-29 on 3.9.81 with the window temporarily at 3 s: `seat verified`
  at `idleMs: 5011`, `needsSeat: false`, panel `running`. Pinned by simulator 10 (the live 30-press
  silence), 11 (explicit unknown) and 12 (no readable game).
- **False `lost (cast prompt)`.** The pending-loss timer ran before `awaitingCard` was computed and
  the bubble branch treated a confirmed prompt as proof even while a card was pending. The card
  window is now computed first, the loss is armed but held, and the card is re-read every 200 ms for
  `lossCardHoldMs` (8 s); a card found in that window cancels the loss and records the catch, while a
  prompt with no card after the window still resolves lost. The 25 s idle loss no longer fires while
  a card is pending, so a slow catch cannot feed the press-cap abort.
- **Live after (3.9.81).** Rebuilt userscript installed in the same tab: with the log open and
  `Send a message` focused, 54 s produced `typing: true`, `needsSeat: false`, `phase: running`,
  `data-typing: "1"` and zero casts. Blurring the field cleared typing and locked a dial 4.6 s later;
  closing the log with its own button left the core running with `needsSeat: false`. Recorded in
  `docs/reviews/2026-11-29-3.9.81-live-typing-and-card-loss.md`.
- **Friend's report.** Only the attached image is accessible (a dial screenshot captioned
  "Loooooeeee… it's not catching after i chatted with another person? Wait lemme show u"); no written
  review text exists in this session. Its actionable point — chatting stalls fishing — is the typing
  fix above.
- **Delayed card, deterministic replay.** `scripts/replay-late-card.js` runs the recorded timeline
  (30-press dial, confirmed prompt 0.5 s later, card at 5.5 s) through both loops. Pre-fix:
  `2100 loss armed` → `4700 lost (cast prompt)` → `5500 card dismissed`, `caught 0 / lost 1`. Current:
  `2100 loss armed` → `5500 caught`, `lost 0`. Pinned by simulator 6c; no real delayed-card catch was
  observed live.
- **Post-miss stall was a false hold, not standing.** After a 30-press miss the game ignored 8 cast
  retries over 40 s, the watchdog claimed `needsSeat`, the 60 s probe cast, and 47 s later a CAST
  prompt arrived and the run auto-resumed in 469 ms, then caught 6 fish. The game's own player state
  read `animationState: "sit_right"`, `currentSeatId: "x440y336"` before and after. A standing
  character cannot play a dial; the game was silent, not the chair. No loop behavior was changed for
  this — the watchdog and probe intervals are unchanged; see
  `docs/reviews/2026-11-29-3.9.81-live-typing-and-card-loss.md`.

## 2026-11-29 Trophy retention, enclosed-shadow cleanup, 12h clock & Flow pill (3.9.80)

- **Why only event cards showed.** `trophyEvictionOrder()` ranks ordinary cards (Epic included) below
  Legendary/Secret/event/variant, then sorts oldest first. Live 2026-11-29: 40 saved records were
  36 Christmas copies + four kept cards, so a freshly captured Epic was the only rank-0 record and the
  pruner deleted it in the same write. `trophyPrunePlan()` now takes the id of the card being saved
  and never evicts it, and thins a species+rarity+variant group to `TROPHY_GROUP_CAP` (3) only when
  the store is actually over the 40-card cap. Opening the viewer still deletes nothing.
- **Expiry semantics (unchanged, now documented).** A card expires 24h after **its own catch time**
  (`rec.at + TROPHY_TTL_MS`), not at local midnight. Pruning runs on the next save or list read, an
  expired card is removed then, and a `keep` card survives the TTL while still counting against the cap.
- **Black area inside art.** The game draws its dim layer and the card's drop shadow as semi-transparent
  black. `stripCardScrim()` used a border-connected flood, so a shadow enclosed by art (Fish-Deer
  antlers: `rgba(0,0,0,191)`, 3,588 px in a 4,338 px pocket) survived and read as a black blob. Every
  pixel matching `alpha < 235 && rgb < 24` is now cleared; card outlines and art are opaque (live
  audit: 0 opaque near-black pixels in all 40 saved cards), so they are untouched. This applies to any
  fish whose silhouette rings a gap, not just the Fish-Deer. Cards saved before this build are
  repaired by the existing **clean** action, which now runs the scrim pass before the speck pass
  (`cleanStats.scrimPixels` re-queues cards cleaned by older builds).
- **12-hour clock.** `clockTime()` renders `1:44 AM`; trophy rows, the lightbox metadata, the
  cooldown note, last-catch line and capture line share it, so no panel time falls back to 24h.
- **Mode control, no pill.** The Mode control is a bare inline two-lane SVG wave and an uppercase
  name — no border, fill or pill shape, so it sits in the row like a label. The wave strokes with its
  own cyan→violet→pink gradient, scrolls one 24-unit period in Flow (seamless two-period track), and
  sits dim and still in Timed. Flow's name carries the moving gradient; `prefers-reduced-motion`
  stops both animations and leaves solid colors. No icon font or network request was added.
- **Field report: “not catching after chatting” (3.9.79, 2026-11-29).** The live tab showed
  `needsSeat: true`, doctor `not-seated`, no dial for 66 s, then a normal resume once a prompt
  returned — the 45 s seat watchdog (`seatWatchdogMs`) had classified the silence as "not seated" and
  the seat hold then probes the cast key only once a minute. Accuracy at that moment was healthy:
  76/80 caught (95%), 542/543 presses accepted, with 2 mid-band and 2 full-band dial misses. The
  hypothesis for a chat-triggered stall is a focused chat input making the game ignore the
  synthesized Space, which looks identical to a lost seat to the watchdog; it was not reproduced, so
  no loop behavior was changed.
- **Retention prediction.** `trophyRetention()` no longer names the next eviction with a rank-only
  sort. It runs `trophyPrunePlan()` with a probe record for the next capture and reports the oldest
  card the plan would actually drop, so a full store of one event fish says "next capture evicts
  Fish-Deer" instead of naming a unique Legendary that survives the duplicate trim.
- **Proof against the live store (3.9.80).** The real 40-card IndexedDB store was replayed into a
  local harness running **`dist/autofish.user.js` itself**: rows render the Secret Flowerhorn and the
  Shiny variants beside the Christmas cards, every row and the lightbox read 12-hour with am/pm, and
  one `onTrophy` Epic write over that full store yielded `EPI 1` at 23/40 with duplicates thinned to
  `×3`. The in-panel clean pass then reported `cleaned 6 · 17 already clean · 0 failed`, left all 23
  ids in place, and took the Fish-Deer cards from 4,338 translucent-dark pixels to 0. Recorded in
  `docs/reviews/2026-11-29-3.9.80-trophy-panel-live-store.md`.
- **Live audit (BrowserOS neo, 3.9.79).** 28 catches from 30 attempts in 20.7 min, 217/217 presses
  accepted, 2 losses (both mid-width bands), 59 text-card fallbacks and 125 cast retries. The text
  backstop is carrying a meaningful share of visual card detection and the cast retries are the largest
  avoidable time cost; both are recorded here as the next investigation, not changed in this pass.

## 2026-11-29 Focus hide copy, trophy dock, Flow continuity & capture clarity (3.9.79)

- **Pause & hide in focus** (`panel.js`): the old "Pause in focus sessions" label and its "the prompt stays visible" tooltip were wrong for the mask that has shipped since 3.9.41. One toggle now pauses the run and asks the core to clear every painted blob on the game's sparse UI layer: the CAST!/REEL! bubble and the lure/bait icon. A quarter-scale blob can merge two touching controls, so every full-resolution component in it is refined; dense/world layers are refused. A live status line says `prompt hidden` only once the armed rects have actually cleared, `prompt visible — the UI clear failed` when a rect was found but its clear did not take (out of bounds, refused, threw, or no GL context), `waiting for the game UI` when no usable UI canvas exists yet, `waiting for the prompt`, or `prompt visible — merged game layer` when the layout cannot be cleared without punching a hole in the scenery. No blurred cover was added.
- **Chime master gate**: with `Rare catch chime` off, all seven tier buttons are disabled, greyed, `aria-disabled`, and titled "turn on Rare catch chime first". The stored tier map is untouched, so turning the master back on restores the same choices.
- **Keyboard island**: `keydown`, `keyup`, and `keypress` join the panel host's stop-propagation list. Typing a species in trophy search can no longer reach the game's document-level hotkeys; panel shortcuts still run first on their own elements.
- **Trophy dock**: metadata and Keep / Download / Close share one glass dock, 16px below the card. The card's drop shadow and rare-tier glow filters are gone. The dock and nav hide together after 3s idle, `aria-hidden`, pointer-inert, and visibility-hidden; hover or focus inside the dock keeps it up, and focus moves to the lightbox before anything focused disappears. **Download** saves only the stored, unclipped PNG as `autofish-<species>-<rarity>-<date>.png`; clipped or missing cards leave it disabled.
- **HAL / CHR**: both rarity cells are clickable and keyboard-operable, opening the existing combined HAL/CHR trophy filter rather than adding a seventh tab to the 264px viewer.
- **Flow label**: a moving green/cyan/violet gradient runs on the Flow label only while Flow is running or waiting. `prefers-reduced-motion` removes the animation without moving layout.
- **Flow reload continuity**: the heartbeat now carries `mode`, exact `fishingMs`, `catchCount`, `startedAt`, and `at`. A reload within 15 minutes with `Resume after reload` on offers **Continue Flow** (restores elapsed time and catches, no second reload row) or **Start fresh** (posts the interrupted row once and starts clean). A stale or paused run is not offered.
- **Local capture clarity**: the prompt says Node is not needed to fish and catch history is already local; it prefills `http://127.0.0.1:8731`, offers **Use default**, and probes `/overnight.js` before arming. A failed probe names the address, tells the user to start `node fishserve.js`, and says Local capture can stay off.

## 2026-11-28 Gift box gate: OPEN! prompt, Town Key claim, honest hold (3.9.78)

- A world gift box is not a cast prompt and not a chair problem. The old loop either refused its
  white `OPEN!` bubble as opaque tag text or treated it as `CAST!`; with no CAST/REEL for 45 s the
  seat watchdog paused the session and the banner said to sit on a chair. The box stayed up, so Start
  looked broken.
- `src/gift.js` classifies a prompt only when the bubble is wide/short and carries saturated dark ink
  (`colored` from the new `glyphMetrics` field). Neutral name-tag text and ordinary CAST!/REEL! stay
  `cast`/`name-tag`; a missing metric fails closed. The DOM reader accepts only a visible gift dialog,
  exact `Claim`/`Claim gift box` labels, and proves `Town Key` before the core clicks. Paid, Cozier,
  profile and unknown rewards stand down.
- `src/loop.js` clears the gift after catch-card handling and before the cast branch. A gift sighting
  never sets `lastBubble`, never clears `needsSeat`, and never casts. The core taps the prompt at most
  three times with a 1.5 s gap, clicks a Town Key claim at most three times, then holds with no more
  input. `F.giftProbe()` is a read-only evidence dump (dialog text/rects, candidate metrics, stage,
  the last 8 tiny gift episodes, and the active ignored-candidate signatures).
- `session.js` adds `gift`: the core stays alive with casts held, the clock freezes, the pause
  outranks `seat`, focus still takes over, and 30 minutes without a clear stops as `gift-blocked`.
  `panel.js` shows the gift banner (and never the chair note) plus `host.dataset.gift`; `doctor()`
  names `gift-clearing`/`gift-blocked`.
- Evidence is synthetic plus the attached screenshot. No live gift box was reproduced in this pass,
  so the prompt's real canvas scale/clickability, the claim control's acceptance, and whether a box
  always spawns within reach remain manual checks. If the prompt is not uniquely identifiable, the
  shipped behavior is the honest gift hold and manual clear, not a guessed click.

## 2026-11-28 Trophy capture edge safety, flat scrim, Lucide icons & chime tiers (3.9.78)

- Oversized trophy art is no longer silently cut at the old 30% side / 36% top padding. `padCardBox()` accepts bounded extra headroom, and `captureCardBlob()` retries the capture until no opaque content reaches the source edge (transparent scrim padding does not count) or the canvas clamps it. A still-clipped result keeps `captureClipped`/`captureMeta` but stores no PNG blob; the list and viewer show species art plus an “Art cropped” badge and an honest note instead of presenting the cut PNG as complete.
- The trophy lightbox uses a flat `rgba(6,10,14,.64)` scrim with no backdrop blur; the game scene stays sharp behind the dim layer. Lightbox enter/close and directional card slides use short opacity/transform motion.
- The panel now shares explicit scrim/glass/highlight/shadow/motion tokens, frosted small chrome and translucent search/select controls, measured accordion motion, and a first-open keyboard hint. Keep and Close stay available after the nav/metadata auto-hide; visible labels use an 11px floor with 28px targets. Reduced motion removes the transitions and animations.
- The small icon set moved from Material Symbols paths to inline Lucide static paths (ISC), 1.75 stroke at 12–18 px, with no runtime package, icon font or CDN request.
- The master `Rare catch chime` switch now gates a seven-button tier grid. `rareChimeTiers` persists independently; old `rareChime:true` migrates to all seven enabled and `false` stays silent. `chimeKindFor()` precedence and the force-audition `__panel.previewChime` path are unchanged.
- Released in 3.9.78 on 2026-11-29; the source and mirror releases match the tagged build. The synthetic oversized-card test is automated; a live/replayed oversized card was not checked in this pass.

## 2026-11-28 Lightbox chrome, glass surface & chime polish (3.9.77)

- Trophy lightbox arrows and the metadata/Keep/Close bar fade after 5 seconds idle; pointer movement, keyboard input, and focus reveal them again. Window blur and pointer leave use a 1.5-second grace. The card never fades, and a card click only reveals chrome.
- Hidden chrome is `visibility:hidden`, pointer-inert, and excluded from the Tab trap; backdrop click, `Esc`, and Close still dismiss the lightbox.
- Chimes now use tier-specific motifs with low-pass filtering and a shared master gain/compressor: Epic open fifth, Legendary A-major arrival, Secret D-minor-7, Golden G-major, Shiny detuned high sparkle; Halloween/Christmas keep their notes through the same chain.
- The panel, pill, lightbox backdrop, nav, and metadata bar use translucent charcoal glass with a 16px blur and an opaque fallback. Text tokens were brightened for contrast.
- Collapse uses a minimize icon; missing thumbnails use an inline `image_not_supported` icon; the trophy count stays visible at `0` and is part of the accessible name.
- Attached orange sparkles now clean up too: the two 45px plus-shaped FX that touch the real Tiger Shark card are removed after the component pass (90px total) while internal warm art and larger detached art stay; legacy `cleanStats` are re-queued once, and the original blob remains backed up and restorable.

## 2026-11-28 Tiered catch chimes & inline Material Symbols (3.9.76)

- `Rare catch chime` now plays one motif per tier: Epic, Legendary, Secret, Golden, Shiny, Halloween, and Christmas. Plain Rare, Uncommon, Common, and Unknown are silent.
- Precedence is `golden > secret > legendary > halloween > christmas > shiny > epic`; a Shiny or Golden variant still chimes when its base tier is Rare.
- `isProtectedTrophyRow` keeps eviction protection narrower than the chime gate, so ordinary Epics still evict before Legendary, Secret, event, and variant cards.
- The panel uses a small inline Material Symbols set (Apache-2.0) for primary actions, catch-history actions, section headers, and trophy chrome. No icon font, Iconify runtime, or CDN request.
- `__panel.previewChime('epic'|'legendary'|'secret'|'golden'|'shiny'|'halloween'|'christmas')` auditions each motif.

Status: **WORKING (3.9.137) — published 2026-12-29; base 3.9.136 published 2026-12-28.** 3.9.137 published 2026-12-29 (tag `v3.9.137` → `8dcad7e`; CI `52493193063` green; source/mirror 1,558,405 / `c829ef94…`; PR #46 merged `07e54a1`): trophy card cleanup rev 4 (`TROPHY_CLEAN_REV = 4`, white/cool-bright particles outside the card frame, in-frame neighbour repair, pillar-band hole fill, detached art kept), return walk around obstacles, stool seats sat with the game's interact key, dry seats not saved, Pause stops the return walk; build 1,558,405 / `c829ef94…`; details in the 2026-12-29 sections above and the [3.9.137 release note](docs/releases/3.9.137.md). Published 3.9.136 (tag `v3.9.136` → `f79d0d5`; CI `52233191003` green; source/mirror 1,509,589 / `f7941e2a…`; final CI `52234976784` green): Opt-in Discord status via optional local helper `discord-presence.js` and `src/presence.js`: `Discord status` toggle off by default, loopback-only, tracked public Application ID with your own ID still supported, narrow payload (zone/state/counts/start only); candidate build 1,498,334 / `a02f9d5e…` (click-to-edit helper address, hidden-tab pause reload continuation + visible return walk, and one-time custom-link setup with switch on/off helper lifecycle; 3.9.136 installed and live-tested PASS 2026-12-27; hidden-reload follow-up live-tested PASS on earlier build 1,496,506 / `0720e0dc…`: hidden pause → hidden reload → same run → 129 s hidden wait → first visible tick clicked Play), checks and live results in the 2026-12-27 Discord section above and the [3.9.136 release note](docs/releases/3.9.136.md). Published 3.9.135 (tag `v3.9.135` → `a96291b`; CI `52060927107` green; source 05:11:35Z id 499201421, mirror 05:11:54Z id 499201633, both 1,474,263 / `b022b7ab…`; PR #43 follow-ups; live ego(lite) candidate 3.9.135 PASS 2026-12-27; final CI `52062087628` green) remains the current release; three waivers (`speed-calibration-matrix`, `field-watch-runbook`, `secret-trophy-live-capture`) stay waived, not passed, deferred to 3.9.137; 3.9.136 published 2026-12-28.
against the new day's cap: the reducer carries the pre-midnight minutes, the panel stores and shows
the same share, and the session row still reports the whole run. The rest is 3.9.54's session-log
fix: an interrupted row carries the catches it had and the start time the heartbeat recorded, so
fishserve files it under the day it began instead of counting a 110 minute night against a 5 minute
day, and an inlined install reads its own rows back from the capture address it already posts to.
Then 3.9.53's seat-hold fix: a parsed catch clears `needsSeat`, an automatic retry gets the same 15 s seat grace
a user Resume gets, and a held seat probes the game's own cast keybind once a minute so a line
already out can recover. Then 3.9.52's read-only first-press telemetry: it records a held dial that later forced
(`firstPressHeldForced`) separately from one that matured, and cast-prompt losses record the
detector channel, confirmation, coordinates and catch-card state without changing fishing behavior.
A proven new triangle is pressed as soon as it appears instead of after
the wedge leaves the window (slow dials were getting one press and dying), a first-press hold is
skipped when its budget cannot fit the 150 ms fit it waits for, and session rows carry the profile
that fished them (`sessions.csv` gained a column, and the morning report bounds a named profile's
night), on top of a two-tier panel with the
run surface (phase, clock, counters, rarity strip, Start/Pause) split from the folded Session &
guards and Diagnostics blocks, the diagnostics
written in words instead of shorthand ("Caught 144 of 145", "6.9 ms typical", "292 of 300 presses
landed"), and an overnight capture the panel loads again after every page load, retries on its own
when the sampler dies or a post fails, and reports on its face, on top of
post-render detection over the merged WebGL layer, the stable first-press gate, containment's
`inside-now` press, an allocation-free WebGL readback, a monotonic session catch clock and press
verdicts split by evidence. The 3.9.28 two-tier split was rendered against a stub core and 3.9.29
changes only its strings. 3.9.29 has since been read in a live tab, which confirms 3.9.28's split: 142.9 fps, p50 6.9 ms,
p95 11.6 ms, worst 18.4 ms, 3 catches from 3 attempts and 12 of 12 presses landed. That run is where
3.9.30 comes from - the live per-second line measured 256 px inside the 244 px card and clipped its
last field, so those detector shares are rounded to whole ms and split over two lines:
with three-digit shares the single line still measured 241.7 px, leaving no room for a four-digit one. Live 3.9.23 baseline:
141.1 fps, p50 6.9 ms, p95 11.9 ms, 25/25 presses accepted (that build's counter still mixes
observed and inferred verdicts).** Read
[the 2026-10-27 findings](#2026-10-27-findings-verified-against-the-live-game)
before trusting it for real fishing.

Note: **coins are not a valid success signal** — the counter does not move without the Cozy
subscription, so it stays at 5,484 whether or not anything is caught. Judge a press by whether the
dial ends early (see below), never by the coin total.

Run with BrowserOS neo on the lofi.town tab, with the neo window genuinely uncovered
(a covered window reports `hidden` and freezes the game).

## 2026-11-28 Rare alerts, 24h Trophy Viewer, Local Dashboard & 12h Soak Fixes (3.9.66)

12h overnight live `v3.9.65` soak (`140/145` = `96.6%` caught, `747/747` accepted presses, `0` dial-phase failures) uncovered two remaining field bugs plus four quality-of-life improvements (`PLAN-trophy-alerts-dashboard`, shipped as `v3.9.66`, verified by `448/448` tests and `tsc --noEmit` exit `0` plus Ego Lite Chromium verification):
1. **False `lost (cast prompt)` while `catchCardPending`**: all `5/5` overnight losses were 1-frame unconfirmed prompt sightings right after winning a dial while waiting for the catch card. `src/loop.js` now requires `diag.confirmed` while `awaitingCard` is true before arming `pendingLoss` or resolving lost, plus `autofish.js` populates `row.golden` on parsed catches.
2. **Bounded `result-missing` recovery**: when `Resume after reload` is `on` and a `waiting-for-result` lock persists past a 15 s grace period, `AutoFishSession.reloadGate` permits up to `2` reloads per rolling `60m` window. The heartbeat carries `autoReload: true`; since 3.9.79 the reloaded page owns the single session row (Continue restores the same run, or Start fresh posts one reload row), so the old pre-reload `result-missing-reload` row is not posted.
3. **Panel UX**: toggleable Web Audio `Rare catch chime` (`off` by default; Legendary/Secret/Shiny/Golden), 24h `IndexedDB` (`autofish:trophies:v1`, 30-card cap/profile) cropped WebGL card viewer opened by clicking `LEG`, `SEC`, or `shiny·golden`, 6h-cached header update badge (`!BASE`) that is now a drag-safe link opening the stable install/update page (if a browser downloads `autofish.user.js` instead, import it through Tampermonkey → Utilities), and 1-click **`↓ CSV`** export.
4. **`fishserve.js` Local Dashboard**: expanded `catches.csv` backwards-compatibly (`+profile,+shiny,+golden`), added `GET /report` (reusing `scripts/overnight-report.js`) and `GET /dashboard` (`dashboard.html`, linked from green `capture armed`), and added `data/runs/` pruning (`FISHSERVE_KEEP_DAYS=14`, `FISHSERVE_MAX_RUNS=1000`, never deleting `<24h`).

## 2026-11-27 Dial lock continuity, 12-press cap & off-center seats (3.9.64)

Live snapshot audit (`225` snapshots, `1,778` attempts, `172` losses) exposed four root causes:
1. **`maxPressPerDial: 12` cap**: `125/172` losses (`72.7%`) hit `p >= 12` and stalled until the 15 s escape timer (`why: "idle"`). Raised to `30` with `maxRejectedPerDial: 5`.
2. **Post-press `>90°` lock drop**: `doPress()` cleared `_hist` but left `F.geo._mid` set to the old triangle, causing `F.sample()` to reject `>90°` spawns as tracking jumps (`1,094/1,778` = `61.5%` multi-lock churn) and `planPress()` ran one frame before `rearmReady()`. Clearing `_mid`/`_mt`/`_om`/`_fit` in `doPress()` and re-arming before `planPress()` eliminated multi-lock churn (`0/9` in live verification, `46/46` presses accepted, `82.6%` settled).
3. **Off-center pier seats (`y ≈ 580`)**: `promptBox()` missed `CAST!`, `dialAnywhere()` did not update `F.hint`, and `bubbleAnywhere()` lacked `glyphMetrics`. Added `seatPromptBox(F.lastGeo, cw, ch)`, dial-lock `F.hint` sync, and glyph-verified rung-1 `Space`.
4. **WebGL snapshot fallback**: `downscaleGl()` now retries up to 3 context/FBO failures before falling back to 2D `getImageData`.

## 2026-11-27 Flow Fishing Mode & Local capture UI unification

- **Added `Mode: Flow | Timed`** ([session.js](session.js), [src/loop.js](src/loop.js), [panel.js](panel.js)): **`Flow`** fishes continuously until manual **Stop** (`maxMinutes: 0`, skips duration/daily-cap/window/cooldown stops, counts elapsed time up on the surface meter, and hides the 5 timed/budgeted rows), while keeping all safety guards (`seat`, `profile-open`, `player-block`, `result-missing`, `core-crash`, `Pause in focus sessions`) active. `Stop when hidden` also steps down to `0` (`off` = pause-only while hidden and auto-resume on return).
- **Retired `Fast first press` panel toggle & amber warning**: Live `250`-attempt telemetry in BrowserOS Neo showed `firstPressHeld: 0` after v3.9.64's `>90°` lock-continuity fix (`22/23` narrow catches); `fastFirstPress` stays available only via console `F.tune({ fastFirstPress })`.
- **Kept `Cozier popup`** (`hideUpsell`) and **merged `Send catches to CSV` + `Overnight capture` into one `Local capture` toggle** (`localCapture` pref with Expand-Contract backwards compatibility from `postCatches` / `overnight`, syncing both `POST /catch` and `/overnight.js` over one `fishserve` origin).

## 2026-11-27 Modular Core Extraction (`src/`) & Headless Simulator (M4)

Extracted all 12 pure/semi-pure sentinel blocks and the `step()` frame-loop driver out of
[autofish.js](autofish.js) into 5 type-checked UMD modules under `src/`:
- `src/diagnostics.js` (`AutoFishDiagnostics`): doctor verdict, stats summaries, result-missing latch
- `src/ledger.js` (`AutoFishLedger`): species catalogue (`// <species-catalogue>`), catch ledger, dial memory
- `src/vision.js` (`AutoFishVision`): CSS coordinate mapping, GL row flip, prompt boxes, connected components, glyph metrics, catch-card parser
- `src/timing.js` (`AutoFishTiming`): least-squares spin regression, press crossing planner, ghost/stall gates, recovery ladder
- `src/loop.js` (`AutoFishLoop`): headless `stepFrame(F, t, io)` driver + dial/press transition controls

`build-userscript.js` exports `assembleCore(version)` and `CORE_MODULES` so `dist/autofish.user.js`
and `fishserve.js` (`GET /autofish.js`) stay byte-identical for the shared core. Sentinel-slicing
unit tests and `scripts/overnight-report.js` import `src/*.js` directly, `scripts/gen-catalogue.js`
writes to `src/ledger.js`, and `tests/simulator.test.js` runs multi-frame `stepFrame` regression
timelines in Node without DOM/WebGL mocks (RFC `PLAN-m4-modular-core`).

## 2026-11-27 Dev-only JSDoc static type-checking (`tsc --noEmit`)

Added zero-emit JSDoc static type-checking (`typescript@7.0.2` devDependency, `tsconfig.json` with `checkJs: true`, `strictNullChecks: true`, `noEmit: true`, and shared contracts in `types.d.ts`) across all runtime scripts (`layout.js`, `session.js`, `panel.js`, `autofish.js`) and Node tooling (`fishserve.js`, `build-userscript.js`, `scripts/*.js`). `@satisfies` exhaustiveness checks protect `PAUSE_WHY`, `RUNNERS`, and `DIAL_COUNTER` from drift while keeping `coarseScan` untouched, preserving zero runtime dependencies and leaving Tampermonkey's single-file `dist/autofish.user.js` install unchanged (RFC `PLAN-jsdoc-typecheck`; M1–M3 + M5 implemented, M4 deferred).

## 2026-11-24 Fast first press (3.9.57)

`fastFirstPress` is opt-in. It bypasses the first-press stable-fit hold only on narrow or fast
dials; the crossing planner and every later press are unchanged. The default remains the measured
hold, so the zero-miss baseline is preserved. The panel exposes the setting with an always-visible
amber warning: tapping the first pass is faster, but a hard fish the hold would have waited for can
now be missed. It is off by default and stored as `fastFirstPress:false`.

Verification:

- Focused tests: `node --test tests/timing.test.js tests/panel.test.js tests/status.test.js` -
  **84 pass, 0 fail**.
- Full suite: `node --test` - **382 pass, 0 fail**.
- `node build-userscript.js` - **386,159 bytes**, header and panel version **3.9.57**.
- Tampermonkey was updated to 3.9.57 and a reloaded live tab reported
  `__fish.version: "3.9.57"` with the panel header matching.

**Live A/B (2026-11-24).** The original tab reconnected and 3.9.57 ran on the real game. The default
arm started with fast first press off. At 5m06s the character briefly stood up (`doctor:
not-seated`); the seat hold paused the run and it resumed without a page reload. No disconnect
occurred during either arm. The fast arm ran in the same live session after
`__panel.setFastFirstPress(true)`. Fast first press was restored off and the session paused at the
end.

| Arm | Elapsed | Dials | Hits | Misses | `firstPressHeld` | `firstPressForced` | Presses | Attempts (caught/lost) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Default | 8:17 | 22 | 21 | 0 | 6 | 3 | 61/61 | 9 (7/2) |
| Fast | 8:31 | 22 | 22 | 0 | 0 | 0 | 76/76 | 16 (16/0) |

The full windows differ by 14 s, so a matched cut from the same counters at about 5m07s:

| Arm | Elapsed | Dials | Hits | Misses | Held | Forced | Presses | Attempts (caught/lost) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Default | 5:06.5 | 9 | 9 | 0 | 2 | 1 | 31/31 | 4 (3/1) |
| Fast | 5:06.8 | 12 | 12 | 0 | 0 | 0 | 48/48 | 10 (10/0) |

`holdPassesMax` was 0.264 turns in the default arm. The fast arm added no holds, so its cumulative
maximum stayed at 0.264; its own held count was 0. Both arms had zero dial misses and zero errors.
The fast arm caught 16/16 attempts versus 7/9 in the default arm, but the default arm includes the
unseated pause and the samples are too small for an accuracy claim. This run verifies the opt-in
path live; the default stable-fit hold remains the conservative choice.

## 2026-11-24 Blind-game escalation (3.9.62)

`doctor()` names `detector-blind` after 45 s, but the panel only put it in the phase chip, and a real
blind run pauses as `cast-stall` at 90 s, so the retry loop hid the condition. 3.9.62 measures the
silence itself: the newer of `sinceBubbleMs` and `sinceDialMs`, or the current core run when neither
has been seen; the age is capped at that run, so a reload starts a fresh three-minute clock. Once
that is three minutes on a visible page during a running or cast-stall/no-catch
pause, the panel shows a persistent banner — "detector blind for 3 min — reload the game tab, then
sit on a chair by the water" — which outranks the cast-stall retry and log-offline lines but yields
to stall, result-missing, seat, focus and player/profile notices. The state is exposed as
`host.dataset.blind`, the style is `.banner.blind`, and the 3-minute boundary, newer-signal choice,
reload restart, pause-aware resume cases, cast-stall/no-catch pauses and resets are covered in
`tests/blind.test.js`; `session.blindWarning()` is pure. Deliberate hidden, user, seat and focus
holds are subtracted from the silence. The reducer credits a hidden pause it sees; a throttled
background tab that never ticked hands its hidden wall time to the reducer on the browser's
visibility return instead. A fresh prompt or dial clears the pause credit, a watchdog/core restart
clears it because the new detector has no history, and cast-stall/no-catch remain detector failures
that still count.

## 2026-11-24 Crash-loop breaker (3.9.61)

A watchdog that revives forever hides a game that no longer works. 3.9.61 keeps a rolling ten-minute
window of revive times: three restarts are allowed, and a fourth stop dispatches `stop` with reason
`core-crash` instead of starting the core again. That stop rests like any other, so the next tick
cannot re-enter the loop. The session row carries the guard diagnostics in a new `note` column
(`guard revives=3 windowRevives=3 tickErrors=1 lastError=... doctor=... tickAgoMs=...`), and fishserve
sanitises it to one CSV-safe line; older five- and six-column files are upgraded in place and their
rows still read back unchanged. `session.reviveGate` is pure and covered for the cap and the rolling
edge in `tests/zombie.test.js`; the CSV column is covered in `tests/fishserve.test.js`.

## 2026-11-24 Zombie core guard (3.9.60)

Measured live: the panel read `phase: running` while `__fish.status().running` was false and the clock
had stopped. The 1 s tick is the only keep-alive, and a throw before its dispatch was never recorded.
3.9.60 guards `focusTick()` and `healCapture()` separately, records failures (`__panel.guard()` exposes
`tickErrors` / `lastTickError`), and runs a 5 s watchdog on a timer of its own: a silent tick loop is
re-entered, and if the phase is running while the core reports stopped, it restarts the core, counts
`zombieRevives`, and says so in the banner. A stopped core also reports `stalled`, so that stretch is
never credited as fishing time. The `coreGuard` predicate is pure and unit-tested in
`tests/zombie.test.js`.

## 2026-11-24 Stall verdict replay (3.9.59)

`stallDialMs` (default 0, off) names a long-held narrow ring `stalled` instead of a press miss or a
ghost. Replaying the overnight ledger (548 runs, 11,891 narrow first dials) at 9000 ms: **122 of 167
narrow misses (73%)** and **166 of 282 narrow ghosts (59%)** would have been relabelled, and **zero of
14,753 narrow hits** - a hit cannot qualify (its last press is <= `hitMs` old), and no hit was even
held 9000 ms. Only 3.9.55's stuck result sessions were affected; 3.9.56/57 first dials were untouched.

If it is ever enabled, prefer **7900 ms**: the 45 misses left at 9000 all closed at 7986 ms and 42
more ghosts at ~8 s, while every real fade lasted <= 328 ms and nothing sat between 1 s and 6 s. 7900
catches the whole stuck-ring cluster and still leaves the brief fades as ghosts. A genuine narrow
miss closes at the ~15.9 s dial timeout, so it is relabelled at either threshold - that ambiguity
belongs to the rule, not the cutoff. The default stays 0 until a live session needs it.

## Install once, run forever (userscript - panel included, no server, no console)

The easiest path by a wide margin: **one file, and the whole HUD is inside it**. The panel, the
session rules (length / cooldown / daily cap / clock window), the catch list and the fishing core are
all inlined in `dist/autofish.user.js`; no local server, no bookmarklet, no console.

1. Install Tampermonkey (or Violentmonkey) in the browser that plays lofi.town. In Chrome 138+,
   open `chrome://extensions`, open Tampermonkey's **Details**, and enable **Allow User Scripts**;
   without it the script installs but cannot run.
2. Open <https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/latest/download/autofish.user.js>
   and let Tampermonkey install it (if the browser downloads the file instead, import it from
   Tampermonkey's **Utilities** tab). That fixed URL serves the newest build, and Tampermonkey checks it for
   updates on its own - no GitHub session needed, because the source repository is private and its
   assets answer an anonymous check with 404. Use that stable URL as the public install link: it always serves the newest
   build. Current builds carry this same URL as `@updateURL`; fresh versioned 3.9.75 and 3.9.79 installs
   both updated to 3.9.82 with Tampermonkey 5.5.1. Older builds whose header points elsewhere should use the stable link.
3. Open https://app.lofi.town. The **AutoFish panel** appears in a free corner, marked `IDLE`.
4. Press **Start** in the panel. Stop / Pause / Resume and the session rules all work offline.
   Drag it by the header; the `–` in the header collapses it to a 48 px 🎣 pill, and clicking the
   pill brings it back.

Building it yourself produces the same file; install that one with
Tampermonkey -> Dashboard -> Utilities -> **Import from file**:

```bash
node build-userscript.js      # writes dist/autofish.user.js (committed; rerun after editing
                              # autofish.js, session.js, layout.js or panel.js)
npm run build:userscript      # same thing
```

**Import from file is the reliable local install path.** Pointing Tampermonkey at a local URL
(`http://127.0.0.1:8731/autofish.user.js`) opens its intermediate `script_installation.php` page with
no install control, so `Dashboard -> Utilities -> Import from file` (or Import from URL inside that
dialog) is what actually works for a build served by `fishserve`.

Why the first load is OFF on purpose: an install must never start pressing keys in a tab you just
opened. The remembered choice lives in `localStorage` (`autofish:on`, `autofish.prefs`,
`autofish.live`), so a reload restores what you left.

The chip is only a **fallback**: the bootstrap checks for a mounted panel at 0.8 s, 2 s and 4 s and
only then draws `🐟 AutoFish · off · 0 caught` bottom-left (that path auto-starts if the remembered
state is on). With the panel mounting normally, no chip is created.

### What still wants the server (all optional, all degrade)

`fishserve` is now an extras server, not a requirement:

| Feature | Without fishserve |
| --- | --- |
| `/catch` CSV catch log | the POST fails silently, fishing is unaffected |
| `/sessions` history + "left N min today" | `loadToday()` catches and starts from 0 min |
| session row written after a run | banner `session log offline — the session still works` |
| `/diag` screenshot capture | `diagnosis upload failed (fishserve offline?)` |

Verified live (2026-10-28, app.lofi.town, **port 8731 confirmed dead** - `curl` refused, nothing
listening): `__panel.mounted === true`, no chip in the DOM, Start moved the panel to `RUNNING` and
the core fished (6 presses, 1 catch in 12.8 s), Stop returned `phase 'cooldown'`, `stopReason
'user'`, `__fish.running === false`, and the panel showed the expected offline banner. The panel's
shadow root is `mode: 'closed'`, so verify through `window.__panel.state()`, not the DOM.
`node --test` = 64 pass / 0 fail (the build is also checked against a fresh `build()` so a stale
committed `dist/` fails the suite).

## Run (the server path - optional extras)

Only needed for the CSV catch log, the `/sessions` history and `/diag` captures, or for loading the
bot from a bookmarklet instead of Tampermonkey. One command:

```bash
./run.sh
```

It picks the first free port at or above 8731, starts `fishserve.js`, waits until it actually
serves `/autofish.js` (not just "process started"), then prints the two things you need: the
`http://127.0.0.1:<port>/install` URL and the ready-made `javascript:` bookmarklet for copy-paste.
Keep that terminal open while fishing; Ctrl-C stops the server, and the panel in the game tab dies
with it - click the bookmarklet again after the next `./run.sh`.

Two operational traps that cost a whole evening:

- **A second server on the same port serves a stale build.** If an old `node fishserve.js` is still
  alive on 8731 (Windows side or a forgotten WSL job), the browser reaches *that* one and keeps
  loading old code no matter how often the bookmarklet is reinstalled. Check `GET /autofish.js`
  length (`curl -s localhost:8731/autofish.js | wc -c`) against the assembled `src/*.js + autofish.js`.
- **Nothing warns you that the server died.** The panel is just a DOM script that stops being able to
  reach anything; the game keeps running and clicks do nothing.

## Run from the console (no server)

```js
// paste autofish.js into the page once, then:
__fish.start()                        // run, pressing the dial with Space
__fish.start({ press: false })        // observe only, never press
__fish.start({ pressWith: 'pointer' })// press the dial with a click instead of Space
__fish.start({ logUrl: 'http://127.0.0.1:8731/catch' }) // opt-in local catch CSV POST
__fish.status()                       // counters + last events
__fish.report()                       // counters + last 250 events
__fish.accuracy()                     // by speed band, dial width and caught rarity
__fish.calibration()                  // live knobs + width/rarity reports
__fish.tune({ marginDeg: 5 })         // apply numeric timing knobs to the live run
__fish.stop()                         // hard kill (also stop before reloading the page)
__fish.calibrate()                    // colour dump while a dial is on screen
```

## Run with the panel (no console pasting)

```bash
FISHSERVE_PORT=8741 node fishserve.js      # any free port; 8731 may already be taken on Windows
```

Then open **http://127.0.0.1:8741/install** in the lofi.town tab and drag the button to the
bookmarks bar. On the game page, click the bookmark once: a small **AutoFish** card appears in the
corner of the game and runs from there.

- **Session / Cooldown / Daily time cap / Stop when hidden** — click the value and type (`90`, `1h 30`)
  or use `−` / `+` (hold to accelerate). Defaults 60 min, 30 min, 4 h. Ranges: session 5 min –
  **12 h**, cooldown **1 min** – 2 h, daily cap 30 min – **24 h**. The cap is fishing **time**, not a
  fish count. A session that reaches its timer stops into the cooldown; a clock-window or daily-cap
  stop goes **idle without a cooldown**.
- **Clock window** — optional "only fish between HH:MM and HH:MM"; type the time or step it in
  15-minute increments. The stop time wins over the duration.
- **Pause / Resume, Stop, Start now** — Pause is a hold: it credits the elapsed time, sends no
  session row, starts no cooldown, and a tick will not auto-resume it. Stop ends the session and
  rests. A live cooldown offers **Start now** (with a confirmation) because the rest is self-imposed.
- **Catch history** — all-time and today totals, today's shiny/golden, lifetime shiny/golden and the
  kept-day count. The strip toggles **all/today**; `↺` clears the current profile after confirmation.
  The ledger keeps 60 day buckets; all-time species and tier totals are never trimmed.
- **Resume after reload / Send catches to CSV** — both off by default. Resume starts a fresh session
  after a reload (the interrupted one is logged first; a user-held pause is not auto-resumed).
  Sending writes each catch to the local fishserve CSV only when enabled; the local ledger always
  works.
- **Meters** — time left, catches this session, presses this session, and today's total against the
  daily cap.
- **Loop stall** — when the game stops handing the bot frames (an occluded or throttled tab), the
  loop can die while the panel still says RUNNING. The panel now says **stalled** in red instead and
  stops the session clock; the bot re-arms itself as soon as frames come back.
- **Cozier popup** — **off** by default. Set it **on** to hide the *Fish while you focus with Cozier*
  upsell (and the full-screen scrim that comes with it) while a focus session is running. **Cosmetic
  only — see below.**

**Focus sessions and the Cozier popup (measured 2026-10-28, free account).** Joining a public focus
session — *Open focus menu > Together > Browse > Public Session > Join* — works on a free account, but
the game then mounts a full-screen *Fish while you focus with Cozier* modal. It is not dismissible in
any useful sense: **Not now** and the **X** both take it away for about 250 ms and it is back within a
second, and its scrim sits above both canvases, so every click aimed at the water lands on the scrim
instead. The panel's **Cozier popup** toggle hides exactly that overlay — it tags a root only while the
upsell's own `#focus-fishing-upgrade-description` paragraph is visible and untags it as soon as it is
gone, so another modal reusing the same root is never blanked — and it touches nothing else: no network
call, no `localStorage` removal, no account or subscription state.

**It does not bring fishing back.** The Cozier gate is in the game, not in the popup: 25+ minutes in a
session with the modal hidden gave **0 dials** from the bot *and* from six hand-made inputs (three
pointer clicks at the cast prompt, three Space presses), while the same bot on the same page fished
normally outside a session. So the toggle is for a clear view and working clicks while the session
clock runs — a free account still cannot focus-fish. The bot's own `no-catch` watchdog notices this
and pauses rather than burning the session.

**The panel says so up front.** A running focus session puts `FOCUS` in the page title
(`12:34 FOCUS | lofi.town`), the only part of the session state a page script can read, and the panel
checks it every tick: while it is there, a blue *focus session active — focus fishing needs Cozier,
casts are refused* line takes the banner, ahead of the log-offline chatter. It is also observable from
outside the shadow root (`window.__panel.focus()`, and `data-focus="1"` on the host). The panel does
**not** refuse to start, because a Cozier subscriber fishes in sessions normally and the panel cannot
read the account type; what it removes is the mystery, so a gated run is a decision instead of a
25-minute wait for the dial that never comes.

**Pause in focus sessions (3.9.34; renamed and reduced to a pause in 3.9.38) — it pauses, and hides nothing.**
A *Pause in focus sessions* toggle (off by default) pauses the run while a focus session runs, solo or
together, and releases it when the session ends; since 3.9.38 it draws nothing over the game at all. The pause is exact: `focus` is a session pause reason, so the clock and the core stop and nothing
retries it; the reducer only lifts it when the session signal clears or the user toggles it off. The hide is
cosmetic and says so in the toggle's tooltip: the bubble is painted into the Pixi/WebGL canvas, so no CSS can
remove it. A live probe on 2026-11-17 found `__PIXI_DEVTOOLS__.app` with a two-child stage and no node with
prompt-sized bounds — no castUI sprite to set `visible = false` on — so the cover is a blurred fixed patch over
the prompt's own detected rect (`zones().bubble`, CSS pixels). While the core runs that rect is exact; once
paused it is frozen, which is fine because the prompt reappears in the same spot. The cover never outlives the
page (`pagehide` clears it) and never swallows a click (`pointer-events: none`). 3.9.34's cover read
only `zones().bubble`, which is null before the core has ever run - the first live session showed the
prompt uncovered while idle - so 3.9.35 falls back to `F.promptRect()`, a live probe converted with
the same canvas-to-CSS math (measured 1:1 at 1179x822, DPR 1). 3.9.36 wraps that probe in
`probeBubble`'s frame callback: a plain-task read of the renderer's buffer returns null, which is how
3.9.35 still shipped with no cover while the bot was idle. Three empty probes drop the cover.

In 3.9.37 the blur patch became the fallback instead of the mechanism. Sampling the two full-window canvases
at the prompt's centre showed the Pixi stage's canvas holding grass and the other canvas holding the bubble's
cream, and hiding the reachable `Graphics` changed no pixels - so that node is only a hit area, which is why
the sprite-flag route never worked. The prompt and the lure icon are painted on a separate UI canvas layer
that is transparent everywhere else, so the toggle then clipped a hole in that layer (outer ring clockwise, inner
ring counter-clockwise, punched out by the nonzero fill rule) and the world shows through: the buttons vanish
rather than being covered. The rect is widened by 72 px on the right to take the lure button with the bubble.
The hole is restored on toggle-off, session end, `pagehide` and unmount, and the blur patch is used only when
no canvas can be found to clip.

In 3.9.38 the overlay is gone entirely. The clip was accepted by the browser but could not be verified in a
live tab - the game tab was occluded and never finished loading its world - and clipping the layer the game
composites is not a risk worth taking blind, so the toggle - now named **Pause in focus sessions** - is a pure
hold: it pauses the session and draws nothing over the game.

3.9.39 fixes a defect the first live measurement of that hold found. `savePrefs()` wrote the *live* hold
(`focusMode: !!focusOn`), so the release at session end - which dispatches a resume, and a resume persists -
stored `focusMode: false` and silently switched the setting off; the next session could never engage. The
setting now lives in `focusPref` and only the toggle writes it. Measured live on 3.9.38: starting a run during
a session held it in one tick (`phase: paused`, `pauseReason: focus`, clock frozen at 480 ms for 3.5 s), and
the simulated end resumed it (clock 480 -> 3481 ms before the nearby-player guard paused it); the missing
re-engagement on the session coming back was this bug. 3.9.40 closes the ordering gap the second run
showed: when the hold engaged while a guard already had the run paused, the reason stayed `player-block`,
so that guard's retry could fish for a tick. A focus tick now takes the pause over (`paused(s, at, 'focus')`)
whenever the hold is engaged and the run is not user-paused, and a test pins that no `resumeCore` can come
from it.

Measured again on 3.9.40, live, in a real session (session end simulated by hiding the countdown from the
panel; the panel reads nothing else):

| sample | phase / reason | fishingMs | setting |
| --- | --- | --- | --- |
| idle | idle | 0 | on |
| start during the session | paused / **focus** | 64 | on |
| +30 s | paused / focus | **64** (frozen) | on |
| session ends | **running**, reason null | 2063 (resumed) | on |
| session returns | paused / **focus** | 3064 (frozen again) | on |
| stop | cooldown | 0 | on |

The setting survives the whole cycle now, which is what 3.9.39 fixed. The session signal remains the page
title's `FOCUS`; a solo session that does not set it leaves the manual toggle as the way in.

3.9.41 tries the one mechanism that is left, and the only one that does not draw anything over the
game: erase the prompt's pixels after the game has painted them and before the browser composites,
which is exactly the window the post-render hook already owns. While the hold is engaged the panel
arms a rect (`zones().bubble`) and the wrapper, for whichever canvas it just drew, applies
`gl.enable(SCISSOR_TEST)`, `gl.scissor` and `gl.clear(COLOR_BUFFER_BIT)` with a transparent clear
colour, then puts the game's scissor and clear colour back. Nothing is composited on top of the game:
the bubble's own pixels are removed, so the layer underneath shows through.

It is deliberately narrow. Only the surface the bot reads is cleared, and never when that surface is
the world canvas (`maskTarget()` refuses): in the merged layout one buffer holds the scenery and the
prompt together, so a clear there would leave a hole in the world rather than reveal it - there the
prompt stays visible. Two controls that touch at full resolution share a quarter-scale blob, so every component in a blob is refined; a dense layer is refused on each draw, and `prompt hidden` is reported only after the armed rects actually cleared. The pause is
untouched by all of this; the mask is a visual extra around it.

When no run has detected the prompt yet - a focus session the bot has never fished in - the mask
resolves the rect itself (`probePromptRect()`): the shared quarter-scale snapshot answers first, and
only if something is there does it pay the full-resolution box read, at most every 300 ms. The first
answer is kept, because a cleared prompt cannot be found again; the panel's re-arm would otherwise
throw it away. That is what makes the toggle hide the prompt in any focus session, not only after a
run has fished.
Measured live on 3.9.41 (2026-11-17, real session, 1179x822). With the hold engaged and the run paused at
608 ms, the prompt layer read `[249,247,228,255]` at the bubble centre (588,253) with the mask off and
`[0,0,0,0]` with it on, while the world canvas under it stayed `[233,236,149,255]` in both cases. The
clear ran 6,561 times with 0 skips and no GL error, and the pause did not move: 608 ms before and
1.6 s later, still `paused`/`focus` with the core paused. So the bubble's own pixels are removed from
the prompt layer and the world shows through - nothing is composited over the game. When the game
merges the layers, `eligible` is false and the prompt stays visible.

Then measured with the bot never started, so `zones().bubble` was null: the mask resolved
`{x:534,y:228,w:108,h:50}` on its own after 12 probes, and the prompt layer read `[0,0,0,0]` in all 93
sampled frames. Releasing the hold - the toggle's off branch - put `[249,247,228,255]` back in 88
consecutive frames; ending the session (the title signal) did the same in 93 frames, with the stored
pref still on, and the returning session re-engaged and hid it again. The cream is byte-identical to
the pre-feature read, so the prompt comes back untouched in both directions, and a toggle-off stays
off because the click clears the pref before the release (a release alone is re-engaged by the next
tick while the pref still says "pause here" - seen live while measuring).

3.9.42 fixes a hole in 3.9.41 that only appears on a page that has never fished. The mask needs two
things the fishing loop sets up: a resolved read surface (`surfaces()`) and the post-render hook the
clear runs from (`installPostRender()`). A core that is paused from mount - which is what the focus
hold does when the setting is on - never runs that loop, so both were missing. Measured live after a
reload with the hold engaged: `setPromptMask` refused 108 arms (`maskStats.skips`), `probes` stayed 0,
`eligible` read false and the prompt stayed visible. The arm path now performs that setup itself
(`ensureMaskLive()`: `surfaces()` when the read surface is missing or stale, `installPostRender()`
when the hook is absent), both calls idempotent and cheap. Two tests hold it: a guard pins the order
(the setup runs before `maskTarget()` judges the surface), and a behaviour test builds a page with no
scan - two canvases, a renderer whose `render()` sits on its prototype, no `uiCanvas`, no hook - arms
the mask on it, and asserts the overlay becomes the read surface, the prototype is wrapped, a draw
reaches `maskTick`, and a re-arm does not wrap twice. Commenting the setup call out fails that test. The 3.9.41 measurements above were taken on a page that had
already fished once, which is why they did not expose it.

3.9.43 replaces that box with the sprites' own bounds. The hold cleared one rect taken from the detector,
and the UI layer does not match it: measured live at 1179x822 the prompt sprite is
`{531,225,114,60}` and the lure button `{651,234,48,48}`, while the cleared rect was
`{528,223,120,54}` - 6 px short of the bubble's bottom border, which showed as a thin sliver, and the
lure button stayed visible. The mask now finds every non-transparent blob on the sparse UI layer from
the shared quarter-scale snapshot and measures each one at full resolution (`readUI`), re-reading
every 300 ms because the game repaints the layer every frame, and clears each rect on every draw. The
layer holds only the prompt and the lure button, so the hold hides its content rather than one
guessed box; the panel passes no geometry at all. Each blob is refined to its own connected
component, because the padded windows overlap the neighbouring element - a window-wide box measured
`{531,225,130,60}` by bridging the 6 px gap - so the padding can never stretch a rect. A regression
test feeds the measured quarter-scale blobs through that refinement and asserts exactly
`{531,225,114,60}` and `{651,234,48,48}`. The probe allocates nothing per pass: the component marks
and the flood stack are sized once to the window and reused, and the ink threshold is a single
`INK_ALPHA`, so a retuned blob finder cannot hand the refinement a component it is unable to seed.
Two probes in a row that read the layer fine and find nothing drop the armed rects, so a rect left
over from a dismissed prompt can never erase an element that paints there next; a probe that cannot
read the layer reports `null` instead and holds them, because a failed read is not evidence.

Verified on screen with the shipped build at 1179x886: the live probe returned `{531,258,114,60}` and
`{651,267,48,48}` (the same sprite sizes, at the places the layer puts them now), the masked frame
showed both elements gone with the world behind them untouched and no sliver anywhere, the released
frame brought the CAST! bubble and the lure button back, and the re-arm hid them again - 168 probes,
121 resolved, 32 empty-layer drops, 10,432 clears, no errors.

3.9.44 fixes a hold that had nothing to end it. `mount()` adopted the stored setting by engaging the
hold itself (`if (focusPref) setFocusMode(true)`), and `focusTick` only auto-releases a hold it has
seen a session drive - a page-load hold never is one - so a page opened outside a focus session with
"Pause in focus sessions" on stayed paused with the prompt masked, while `session.js` re-paused on
every tick because `fact.focus` was true. Measured live on 3.9.43 in Neo: title `lofi.town` (no
session), `running: true`, `paused: true`, `promptMask().on` with one rect `{534,258,114,60}` and no
dial pressed until the toggle was clicked. Mount now adopts only the setting; `focusTick()` engages
the hold when `inFocusSession()` is true, which is what the toggle promises, and the prompt mask
follows the hold rather than the page load.

3.9.45 moves the overnight sampler into the panel, because a console paste dies with the page. The
2026-11-17 night showed the cost: `data/runs` stops at `07:18:47Z` and resumes at `15:01:45Z`, and the
page's 250-row store only reached back to `12:12:41Z`, so 7 h 43 m of a 634-attempt run - 633 of them
caught - was never written down. "Overnight capture" (Session & guards) now keeps the setting, mount
loads `/overnight.js` from fishserve again on every page load, and a line under the meters reads
`capture armed · N posts · last HH:MM` - amber for a failed post, or for a last post over eleven
minutes old, which is two missed five-minute posts. A panel served by fishserve already knows its
origin; the inlined userscript has no server of its own, so it asks for the fishserve address once and
stores it with the pref, and a reload or a browser restart arms again without asking. The sampler
installs `__overnight` before its first POST, so the panel can read the status it shows.

3.9.46 makes that capture heal itself, because a pref the panel only read at mount still died in the
two ways that matter: a sampler that stopped answering, and a fishserve that was not up when the page
loaded. `tick()` now runs one check a second, outside the render path. A missing or stopped sampler loads `/overnight.js`
again; a live sampler whose last POST failed, or whose last post is over eleven minutes old, is nudged
with `__overnight.now()` instead of being stacked with a second timer; both wait on a 30 s / 1 m / 2 m
/ 5 m backoff, so a fishserve that is down is not hammered; a dead sampler says `· re-arming` and a
pending retry is spelled out on the line's title. The one exception is a page that has never been told an address - only the toggle
can supply one, so nothing prompts at 3 a.m. That click now asks on the first press whatever the
switch says: with the setting left on without an address, the first click used to only turn it off and
the question arrived on the second. Cancelling the question leaves the capture off, so a setting that
cannot run always has a way to be switched off.

3.9.47 fixes the two ways the address itself could go wrong. The sampler now posts to the origin that
served `/overnight.js` (`window.__overnightBase`, host and port) instead of rebuilding
`http://127.0.0.1:<port>` from the port alone, so a fishserve on another host is written where it was
loaded from; a console paste still falls back to 127.0.0.1:8731. A stored address that moves is no
longer a dead end: an amber status line is clickable (Enter/Space too) and asks for a corrected origin,
stopping the old sampler before loading the new one, and a failed load says `no answer - click to
change the address` instead of only asking whether fishserve is running. A failed POST also names the
origin it tried, and no longer throws inside its own error handler (the message still referenced a
removed `PORT`), so the post-failure amber line is reachable. The whole "Overnight capture"
row is the control, not just the 14 px on/off button, because the status line tells the owner to click
the row's name.

3.9.48 fixes the species lookup behind an `Unknown` row that was not unknown. `speciesInfo()` split a
`Shiny`/`Golden` prefix off the card's name before asking the catalogue, so the catalogue species
`Golden Shiner` became a base species `Shiner` that does not exist and was logged `Unknown`, while
`Golden Goldfish` became a Golden `Goldfish` and inherited the wrong tier. The full name is now
matched against the catalogue first and split only when there is no exact species, so real variants
keep the old path (`Golden Tuna` is still a Golden `Tuna`, `Shiny Boxfish` a Shiny `Boxfish`). A
regression test pins both catalogue species and both variant forms; the ledger's existing `Unknown`
rows are left alone and only future catches use the corrected lookup.

## 2026-11-18 the unknown worklist: 38 names, no open gap

The live ledger held **15,870 catches, 356 of them `Unknown`, behind 38 names** - and by the game's
own display map, none of those names is a gap any more. `unknown` is cumulative by design: it counts the catches the build of
the day could not name, so when the catalogue later learns a name its old count stays. On the
panel's `UNK` cell that read as one unresolved pile. The worklist now derives the answer at read
time from that same record and never writes to it - no migration, no rename, no backfill - so ledger
history is exactly what the earlier builds wrote, truncated two-line names included.

Every name lands in exactly one kind, tested in that order:

| kind | rule | live ledger |
|---|---|---|
| `resolved` | `speciesInfo(name)` knows it now; a `Shiny`/`Golden` variant of a catalogue species counts | 22 names / 270 catches |
| `fragment` | the name is a whole-word prefix or suffix of a catalogue name or display alias - a two-line card read before 3.9.1 | 12 names / 79 catches |
| `nonFish` | item or quality text, not a species: `town key`, `volcanic rod`, `decent`, `exquisite` | 4 names / 7 catches |
| `open` | nothing explains it - the real worklist | none on the live ledger |

**`__fish.log().worklist`.** The field is
`{total, names, counts: {resolved, fragment, nonFish, open}, resolved: [...], fragment: [...], nonFish: [...], open: [...]}`.
`total` is the catches behind every unknown name and `names` the names themselves, so "how many fish"
and "how many gaps" no longer share one number. Each entry is `{name, n, last, candidates}`: `n` and
`last` are copied from the ledger's species record (ISO stamp or null), and `candidates` lists the
catalogue names a fragment could be part of, empty for the other kinds. Entries sort by count, then
name, inside each kind. It is derived only when `log()` is called, so nothing pays for it per frame.

**The bundle's display renames.** The fish table and the card do not always use the same name. The
bundle hard-codes two: `Pharooh Cuddlefish` prints as `Pharaoh Cuttlefish`, and a special `Pink Canny`
prints as `Golden Canny` rather than `Golden Pink Canny`. Both are display aliases in
`speciesInfo()` - `Pharaoh Cuttlefish` to the Epic `Pharooh Cuddlefish` row (1-10 kg, 140 gold), and
`Golden Canny` to the Legendary `Pink Canny` row (50-300 kg, 60 gold) with the `Golden` variant kept.
The aliases live beside the table, not in it, so `SPECIES` stays the bundle's 232 rows and
`__fish.catalogue().count` does not move. This is what turns the 24 historical `Pharaoh` catches into
fragments of `Pharaoh Cuttlefish` (open drops to 0) and stops a future catch of either fish from being
logged `Unknown`.

**The panel.** The `UNK` cell's tooltip is the worklist's one-line reading, in four shapes - no
ledger, no open gaps, one open gap, several - so the cell never claims a gap it cannot see. Today's
data prints

`no open gaps - all 38 historical unknown names are resolved, fragments or non-fish`

The 24 `Pharaoh` catches are the card's first line of `Pharaoh Cuttlefish`; with the display alias
known they are fragments, so the tooltip names no gap, while the old ledger rows stay exactly as
written and a new catch of that fish resolves as Epic.

**Tests.** `node --test` = 348 pass / 0 fail. `tests/catchlog.test.js` pins the live 38-name ledger as
a fixture and checks each kind, the counts, the fragment candidates and the empty ledger, plus both
display aliases and that neither grows the 232-row table; `tests/panel.test.js` guards that the
tooltip reads `log().worklist` and has the no-gap wording; `tests/userscript.test.js` guards that
`log()` attaches the field. Because the field is derived on the read path, a tab still running an
older build shows it only after its next page load - the overnight tab was left running during this
change.

**Released as 3.9.49.** 348 tests pass, the built userscript is 366,910 bytes (sha256
`820c91061e41`), and the tag sits on the release commit. The live overnight tab still runs 3.9.47 and
is not reloaded until the night is read.

## 2026-11-18 live verification - 3.9.47 in the real game

The built 3.9.47 was loaded into the real `app.lofi.town` tab in BrowserOS neo. Tampermonkey still
held 3.9.46, so that panel was unmounted and the page copy injected for the check; **a reload would
have restored 3.9.46**, which is why the release and install are the next step. The panel kept its
real **closed** shadow root. Coordinates came from CDP's pierced DOM tree and the clicks went through
BrowserOS neo's real input bridge; a window listener logged every one as `isTrusted: true`.

- A real click on **Session & guards** opened it (`aria-expanded="true"`), then a real click on the
  **Overnight capture label** (not the 14 px switch) opened the address prompt. Accepting
  `http://127.0.0.1:8731` set `overnight:true` and `overnightBase:"http://127.0.0.1:8731"`, and the
  line read `capture armed · 1 post · last 19:09`. The first snapshot was 250 attempts
  (`export-2026-11-18T06-09-52-273Z.json`).
- Fishserve was moved from 8731 to 8732 and `__overnight.now()` was forced. The POST failed with
  `Failed to fetch - is fishserve running on http://127.0.0.1:8731?`, and the line turned amber:
  `capture armed · 1 posted · last post failed: ...`, class `capture warn`, `role="button"`,
  `tabindex="0"`, pointer cursor. A real click on the line opened the prompt with the stale address
  as its default; accepting `http://127.0.0.1:8732` corrected the pref and re-armed. The line read
  `capture armed · 1 post · last 19:11`; `export-2026-11-18T06-11-01-191Z.json` landed on 8732 and
  8731's log stayed at the 06:09 export. The cycle was repeated once, ending at 06:12:51 on 8732.
- The live run found a defect in the new sampler error path: the message still referenced a removed
  `PORT`, so the handler threw inside its own `catch`, `lastError` stayed null, and the amber
  post-failure state was unreachable. It now names the resolved `ORIGIN`; a VM test runs a rejecting
  `fetch` and asserts `lastError` carries the origin and the error. That took the suite to **340
  tests** (0 fail) and rebuilt the 360,594-byte dist.
- Full evidence, exact click coordinates, observed-versus-not-observed and the limitations are in
  [docs/reviews/2026-11-18-capture-address-live.md](docs/reviews/2026-11-18-capture-address-live.md);
  the contract is [docs/specs/2026-11-18-overnight-capture.md](docs/specs/2026-11-18-overnight-capture.md).
  The 244 px line ellipsizes a long failure; the origin and full text remain in the title and the
  accessibility tree.

**Leaving it fishing unattended.** The limits are sized for it (12 h session, 24 h cap), but the tab is
the machine: the game draws on requestAnimationFrame and the fishing timer is a page timer, so a
backgrounded or minimised tab freezes both, and the panel stops the session when it sees the page
hidden. The panel asks for a screen wake lock while a session is running, which keeps the display on
when the page is visible and focused; a locked screen or a sleeping machine still ends the run. So an
overnight run means the window stays open and visible, the display stays awake, and the OS is told not
to sleep. Two known ways a long run can quietly stop: the after-catch cast stall (no cast prompt is
pressed for a minute or more while the loop still ticks) and a missed reels left waiting for a bite.

### Recording a night

The page keeps only the last 250 attempts (`autofish:run:v1`), so an overnight
run has to be sampled while it happens or the part that matters rolls off. `scripts/overnight-export.js`
is served at `http://127.0.0.1:8731/overnight.js`, and the panel's "Overnight capture" toggle loads it
on mount and after every reload, so the running copy is the one on disk without a console paste; the
line under the meters says whether it is armed and when it last posted. It POSTs `__fish.exportRun()`
to fishserve immediately on load - that first file proves the path before the page is left - and then
every five minutes (`POST /export` -> `data/runs/export-<time>.json`). At the measured ~1.3
attempts/minute five minutes is about seven new rows, so consecutive snapshots always overlap and no
attempt is lost between them. `__overnight.now()` forces a snapshot and `__overnight.stop()` ends the
sampler; neither touches the fishing run. The file can still be pasted into the console instead, and
`window.__overnightBase` tells the sampler which origin served it, so it posts back to the same host
and port (a console paste falls back to 127.0.0.1:8731). Afterwards
`node scripts/overnight-report.js` reads one night: the twelve hours ending with the newest snapshot,
not "now", so a report run the next afternoon still reads the night rather than every file ever
captured (`--all` merges everything, `--hours N` and `--since ISO` move the window, and explicit file
arguments read exactly those). Attempts the page store carried from an earlier run are left out of
the totals, and the summary says how many. It merges the snapshots by attempt id and prints the night: catch rate
with its Wilson interval, the width bands, the losses, every gap over ten minutes (the shape of a
stall), the cut reasons each snapshot recorded, the doctor verdicts, the last perf line, and the
sessions fishserve logged for the same window. A `## Coverage` section puts the newest attempt next
to the last session row: `complete` when the data reaches it, and `X h Y m unaccounted` when the
capture stopped first (or the posts kept landing with no new attempt), naming the moment. The command
exits 1 on a truncated night and 0 otherwise, so the morning check can fail loudly; with no session
row it says so and does not fail. Both sides use one address: session ends are posted to `BASE` when
fishserve served the panel, and otherwise to the capture address stored in the prefs, so an inlined
install writes the same `sessions.csv` the coverage verdict reads.

The panel never draws over the play area: it asks the core for the live bubble/dial/card rectangles
(`__fish.zones()`) and slides to a free corner every 250 ms, collapsing to a pill if there is no
room. It also keeps the screen awake while it is fishing (the game freezes when the tab is hidden),
writes a `reload` row and can resume a clock-window session after an accidental page reload, and
uploads one row per session to `sessions.csv` via `POST /session` - at the same fishserve address the
overnight capture uses, so the server-free install feeds the report's coverage check as well.

The console API above keeps working and is unchanged; the panel is a front end for it. Guards the
core enforces on its own: hidden-tab pause/stop (G1), no catch for 10 min → one 60 s retry, three
times, then stop (G2), 20 errors in a minute → stop (G3), session duration (G4), clock window (G5),
daily cap (G6), cooldown between sessions (G7).

Run the tests with `node --test` (bare — `node --test tests/` fails on Node v24.22.1).

## Finding the prompt at any window size

The first version only looked inside two rectangles measured at a 1522x954 window, so at any other
size (the user's window is about 1234x975) it never saw **CAST! / REEL!** and pressed nothing. Those
boxes are still tried first; then the core scans the whole UI layer at quarter scale for a white
capsule with dark text (about 108x48) and, for the catch card, the largest solid opaque rectangle
(a solid seed the size of the smallest card, grown while it stays solid, so artwork spilling out of
the frame cannot hide the card). Verified live at 1234x1023 by Marlin's Fish Shack: 5 bubbles, 10
dials, 9 dials closed, 5 presses and a Salmon in 24 seconds.

Event cards (green frame, ribbon, an illustration that spills well past the card) broke the earlier
"largest connected opaque blob" version on 2026-10-27: the blob measured 700x576 at 46% fill, was
rejected, and the bot sat in front of a card it could not see. See
`docs/reviews/2026-10-27-event-card-freeze.md`.

`__fish.findBubble()` / `__fish.findCatch()` report what is on screen right now;
`__fish.captureUI()` grabs one PNG of the UI layer for diagnosis. The panel does that once by
itself, 20 seconds into a run that has found nothing, and uploads the frame with its counters to
`POST /diag` — the file lands as `shots/diag/ui-<time>.png` next to a `.json` of the counters, so a
blind run can be debugged from real pixels instead of guesses.

## Where it stands

| Piece | State |
|---|---|
| Finding the CAST!/REEL! bubble | **works** — pixel detection on the UI layer; presses make the bubble vanish |
| Locking the dial | **works** - centre (813, 407), radius ~91, ring score 20/20 |
| Tracking the dial for its whole life | **works** — held 15.7s until the timer expired, no false losses |
| Reading the wedge | **works** - contiguous arc at 0.69R, 45-65 deg wide, pin blanked as a wildcard |
| Pressing at the right moment | **implemented, unverified** - fires when the arc midpoint is predicted onto the pin, abs(pred) <= 6 deg |
| Catching a fish | **unconfirmed** - the coin counter cannot confirm one without Cozy, so judge by dial lifetime |

The single press that fired (margin 10°) was followed by the dial closing 52ms later, but that
dial closed at **15.7s**, which is exactly the natural lifetime every other dial showed. Coins did
not move. So that close was the timer, not a hit.

**Space is unproven.** It has neither been shown to register nor shown to be ignored. The plan said
to stop and report if Space was rejected rather than silently switching to clicks; this is that
report, with the ambiguity stated rather than papered over.

## 2026-10-27 findings (verified against the live game)

### The readback bug — root cause, finally

Both layers are **WebGL** with `preserveDrawingBuffer: false`, so reading either canvas at an
arbitrary moment returns stale or blank pixels. Every earlier "valid sample" count was measured
against garbage, which is why a phantom dial with alpha-0 holes passed as real.

The fix that works: patch the renderer base prototype's `render()` and copy the overlay canvas into
a 2D canvas **immediately after each render**, then read that copy any time.

```js
let proto = Object.getPrototypeOf(window.__PIXI_DEVTOOLS__.app.renderer);
while (proto && !Object.prototype.hasOwnProperty.call(proto, 'render')) proto = Object.getPrototypeOf(proto);
// inside: after prev.apply(this, a) ->
//   if (this.canvas === overlayCanvasEl()) { capCtx.drawImage(this.canvas, 0, 0) }
```

Anchor the overlay by **DOM** (`canvas.parentElement.className` contains `pointer-events-none`),
never by object identity. Identity silently breaks when the canvas is resized or recreated, and the
capture then holds the *world* layer: bubbles and dials vanish from the detector while the screen
plainly shows them. That single mistake cost most of a session.

### Measured geometry at 1620x1031 (dpr 1)

| Thing | Value |
|---|---|
| REEL!/CAST! bubble | 108x50, centred (810, 358) |
| Dial centre | (813, 407), outer radius ~91 |
| Pin (orange) | rgb 229,118,83, at **0 deg = 12 o'clock** (confirmed by angular scan) |
| Disc base | rgb 142,138,111 |
| Wedge | rgb 182,188,132, 45-65 deg wide |
| Wedge rotation | ~125-140 deg/s, counter-clockwise |

Classify by nearest reference colour `|rgb - wedge|` vs `|rgb - base|` — not by luminance, which
cannot separate them reliably.

Sampling radius matters: at r=63 the **pin occludes the wedge** (it covers about +/-5 deg) and cuts
the measured arc exactly when it should count as covering. Treat non-base, non-wedge pixels as
wildcards so the pin does not split the run. At r=45 the readings are noisy and contradict r=63;
prefer r=63 with wildcards.

### Input — settled

Synthetic `pointerdown`/`pointerup` at the dial centre **is received by the game**. Proof: one dial
resolved at **4.64s** instead of the natural **15.97s** timeout.

A dial also **accepts repeated presses**: a miss leaves it running to the 15.9s timeout, so you can
try again. Therefore "dial ended early" is the signal that a press was a *hit*; a full 15.9s dial
means every press missed (or no press reached it).

### The hit rule (implemented 2026-10-27)

The pin paints over the wedge at 12 oclock, exactly where the wedge has to be read, so pin pixels
are **unknown**, not disc base: read as base they split the arc in two at the crossing and the press
never fired. Sampling is tri-state - GRN = wedge, PIN (rgb 229,118,83, within +-10 deg of 0) =
wildcard, anything else = base - and wildcard-only **edges** are trimmed afterwards so the pin cannot
inflate the measured width.

*(The trigger below is v1, superseded by Timing v2 further down; the measurement notes stand.)*

The trigger keys on the arc **midpoint**, not on the pin being anywhere inside the arc:

    delta = 0 - mid                      signed distance from midpoint to pin
    pred  = delta + omega * leadMs/1000  where it will be when the event lands
    press when abs(pred) <= midDeg (6)   once per rotation; re-arms past 30 deg

At 125-140 deg/s, 25ms of lead is ~3.2 deg, so the press arrives with the green centred on the pin.
Sample radius moved to 0.69R (63px at R of ~91): the old 0.62R read the arc short and noisy.

Verify by **dial lifetime only**: a registered press ends the dial early (the one confirmed case was
4.64s against the natural 15.97s). A ~15.9s dial means the press missed or never arrived. The PRESS
log entries carry delta, pred, mid, width and omega so each attempt is auditable.

### Timing v2 - measured rotation, timer dispatch, containment (implemented 2026-10-27)

The v1 rule above fires only when `abs(pred) <= 6`. At 746 deg/s the pin travels 18.6 deg in the
25ms the event takes to land, and the 60fps loop can only *start* a press on a frame boundary, so
one frame of omega error or one late frame loses the crossing. Three changes replace it:

1. **omega is fitted, not differenced.** `fitOmega` takes the last <=12 *distinct* frames
   (`F.sample` pushes only when t moved >=4ms or mid moved >=0.2 deg, so re-rendered identical
   frames cannot fake a 0 rate), unwraps the mids, least-squares the slope over <=200ms, drops a
   single outlier frame, and clamps to +-1500 deg/s. No deadband: a 0 deg/s fit is a real answer.
2. **the press is dispatched by a timer.** `planPress` computes the crossing `toJudge`, then
   `dispatchAt = t + toJudge - (leadMs + biasMs)`; when that is within the horizon (40ms) it arms a
   `setTimeout`. The loop re-plans and cancels/re-arms **every frame**, so a plan is never older
   than one frame plus the horizon, and a reversal or a bad fit cannot leave a stale timer alive.
3. **the acceptance window is the arc, not the midpoint.** `trigger: 'contain'` (default) presses
   when the pin is inside the *measured* arc shrunk by `marginDeg`: `win = max(midDeg, width/2 -
   margin)`. `trigger: 'angle'` keeps the old midpoint +-midDeg behaviour.

    delta = 0 - mid                              signed offset of the midpoint from the pin
    pred  = delta + omega * leadMs/1000          offset at the moment the event lands
    toJudge = (-delta/omega) mod rotation period time until the midpoint reaches the pin
    press  = pin inside the arc at judgement     (contain)  |  abs(pred) <= midDeg  (angle)

Defaults: `pressWith:'pointer'` (proven path), `trigger:'contain'`, `midDeg:6`, `marginDeg:4`,
`leadMs:25`, `biasMs:0`, `schedHorizonMs:40`, `replanMs:8`, `pressGapMs:120`. `F.timing` exposes
the three helpers; `tests/timing.test.js` pins them (46 tests pass, `node --test`).

**Telemetry, so the next question is answerable with data.** Every press logs `how` (timer|frame),
`via`, `delta`, `pred`, `omega`, `fitRms`, `biasMs`, `late`. When the dial ends, `closeDial` scores
it: a press within `hitMs` (1.5s) of the end is a **hit**, otherwise a **miss**; no press at all is
**no-press**. Verdicts accumulate in `stats.hits/misses/noPress`, the last 400 in `F.outcomes`, and
`__fish.sweepReport()` groups them per `biasMs`. `opts.sweep = {min:-60,max:60,step:15}` cycles the
bias across presses, so one run measures which lead actually lands.

**What the offline replay can and cannot say.** `shots/diag/replay.js` runs the captured dials
(`dial_frames.json`, 66 dials, 780 frames) through the old frame rule and the new planner, scoring
the true pin offset at press + lead. The captures are only ~1.35s per dial at ~115ms spacing, so
they mostly exercise the late "press now" branch, and the fitted omega on 2-3 points is no better
than the old single-frame delta: **the replay validates the arithmetic, not the hit rate.**

    mode             presses  dials   |err| med  in-arc  inside6deg
    old frame rule      18    18/66       9.5      94%       44%
    new contain         27    25/66      19.7     100%       15%
    new angle           19    18/66      14.7     100%       37%

Containment presses on **more dials** and never lands outside the arc; the wider `|err|` is the
point - it is pressing somewhere inside the target instead of insisting on the midpoint. The three
timer presses that did fire dispatched at the predicted crossing but read ~18-25 deg late at
judgement, because the fitted omega there was 96-370 deg/s while the captured truth was moving
390-595 deg/s (an acceleration inside the 200ms window, on top of 115ms truth interpolation). That
is a sampling limit of the capture, not a bug in `planPress`: at 60fps the same window holds ~12
points.

---

## 2026-10-27 live run - trigger in, input not trustworthy

The mid-crossing trigger was implemented, injected and run for real: **4 dials, 20,295 frames, 0 presses**.

Instrumented sampling of one dial (429 valid frames) shows why:

- min abs(pred) across the whole dial was **19.3 deg** - nothing ever came within 6
- measured wedge width stayed 70-80 deg, so the arc WAS found and stable
- its midpoint **plateaus** for several frames and then **jumps ~125 deg** instead of sweeping
- omega reads 0 on most frames and ~300 deg/s on the jumps, because the loop samples faster than
  the UI layer re-renders and consecutive samples then see the same image

So the arithmetic is sound and the input is not. A 125 deg jump is not rotation: it is the
longest-run search latching onto a different green arc, which means a second green region exists on
or near the r=63 ring. Until the arc is chosen by **motion continuity** (the run closest to the
previous midpoint plus one frame of expected rotation) instead of by length, the crossing angle is
meaningless and no timing rule can fire.

Next, in order:

1. Dump the 72-sample ring as a string for 3 frames while a dial is live, and count the green runs.
   A second static run confirms the latch.
2. Select the run by continuity with geo._mid, not by longest length.
3. Re-measure min abs(pred) in observe mode; only when it reaches a few degrees does enabling
   presses mean anything.


## 2026-10-27 pin gate - geometry is fine, classification is not

The ring is now validated before any angle is trusted: PIN is searched across 0.58-0.88R within
+-9 deg of 12 oclock, and a frame with no orange there is dropped; candidate widths are limited to
30-110 deg (the measured wedge is 45-60).

Observed on one dial: 1,330 tracked frames, **0 pin rejections**, min abs(pred) **23.2 deg**, up to
**4 green runs**, widest candidate **100 deg**.

That is the useful split: the pin gate never rejected, so the sampled circle IS on the dial and the
centre/radius are right. The fault is the classifier - the saturation test marks more than the
light wedge, so the run list contains extra green arcs and the tracked midpoint never crosses the
pin.

Next: replace GRN with **nearest-reference-colour** classification against the measured base
(142,138,111) and wedge (182,188,132), requiring the wedge to win by a clear margin; dump pat from a
live dial to confirm the run count collapses to one (plus the pin).


## 2026-10-27 continuity attempt - still no convergence

Arc selection now collects **every** green run, trims wildcard edges, and picks the run that
continues the tracked midpoint (plus one frame of predicted rotation), rejecting anything further
than 90 deg from where it should be. The sample also returns pat (the 72-sample ring as a string)
and runs, for inspection.

Observed on one dial with presses off: **1,768 tracked frames, 0 jump rejections, min abs(pred) =
24.9 deg.** The ring carried up to **5 green runs** and candidate widths up to **160 deg**, while the
real wedge measures 45-65 deg. So the sampled circle is crossing vegetation or other green art, not
just the disc.

That is the lesson: continuity alone cannot fix this, because it follows whichever green region is
**most** continuous, and static background beats the rotating wedge. The ring must be validated as
the dial before any angle from it is trusted.

Next, in order:

1. Gate the frame on the pin. The pin is fixed at 0 deg and always painted, so if no PIN sample
   appears in the 12 oclock band the ring is not on the dial: drop the frame and re-lock.
2. Dump pat from a live dial (sample now returns it) and count the runs.
3. Only then re-measure min abs(pred), and only after that enable presses.

Blocker seen twice: after a stray bubble click the character ends up **standing at the pier holding
the rod**, not seated at a fishing spot, and then no bubble or dial ever appears. Re-seat before any
further run.


## 2026-10-27 classifier + merge - one arc, slow rotation

GRN is now nearest-reference: base (142,138,111) against wedge (182,188,132), the wedge having to
be within 1100 squared RGB and 1.8x closer than base. Effect on the same ring: runs fell 4 -> 2 and
min abs(pred) 23.2 -> 12.7 deg.

Merging is what finished it: runs separated only by pin wildcards (gap <= 4 samples) are joined,
because the pin paints over the wedge at 12 oclock and was splitting one arc in two. After that the
dial stopped thrashing - one lock, **1,516 valid frames, 0 pin rejections, 4 invalid frames** for a
whole dial. Width bounds widened to 200 deg for the merged case.

Live ring patterns now read as a single sector: 02 + 55 deg of 1 + zeros + 2, width 55-60 deg. A
165-175 deg merged arc was also seen, so either difficulty varies or that frame was mid-animation.

**Rotation is slow, not 130 deg/s.** The midpoint moved 298 -> 73 deg over 200 valid samples, about
**12-23 deg/s**. At that speed the pin sits inside a 55-60 deg arc for roughly 3-5 seconds per
revolution, so the press window is generous and missing it is a classification problem, not a
timing one.

Still open: min abs(delta) on the merged arc (one capture returned nulls for delta/pred/omega while
mid, width and pat were fine, so guard those reads with Number.isFinite and re-check). Blocked when
the character is not fishing: two 25s windows returned 0 dials.


## CATCH CONFIRMED - 2026-10-27

First verified catches. Log from one run of the pointer path:

- 5 presses, every one with abs(pred) <= 5.6 deg (0.1, 1.2, 1.3, 2.9, 5.6)
- after each press the dial ended in **101-2869 ms**, against a natural lifetime of ~15900 ms
- the catch card appeared: **Star Fish, Common, 1.4 kg, Impressive**

The two fixes that actually mattered, in order:

1. **Nearest-reference colour matching** (base 142,138,111 / wedge 182,188,132) instead of the
   saturation test. Saturation passed vegetation and put up to four arcs on the ring.
2. **The whole 12 oclock band is a wildcard.** The pin paints over the wedge, and at the sample
   radius its pixels did not read as PIN, so they classified as base and split the arc into two.
   That put an exact **25 deg floor** on the crossing error - the width of the pin band. Once the
   entire band was marked unknown, min abs(delta) went 25 -> **0** and min abs(pred) 16.9 -> **0.1**.

Merging runs across pin wildcards, the pin-presence gate, continuity selection and the 200 deg width
bound all stay; they are what keep the lock stable (1,516 valid frames on a dial, 0 pin rejections).

Coins remain a dead signal without Cozy (still 5,484). Judge by dial lifetime and the catch card.

Still rough:

- **The catch card is modal.** Nothing casts until it is dismissed, so a run stops after one fish.
  Auto-dismissing it is the next feature.
- Short locks (96-200 ms, ring 0.4-0.65) still occur around dial start/end and inflate the dial
  count; they never press.


## 2026-10-27 catch card auto-dismiss

The catch card is canvas-drawn (no DOM), modal, and blocks the next cast; a tap anywhere on it closes it.

F.findCatch scans one fixed centre rect (620,315,365,405) and counts paper pixels (r>225, g>200,
130<b<238). Measured palette: paper **249,238,208** (~28% of the rect once the fish art and the
rarity frame are excluded), frame pink 208,149,167, tags 207,197,184. A frame with >= **20%** paper
is a card, and step() taps its centre, at most once per 1.5 s. The dial cannot trip it: the dial
covers under 20% and none of its tones match.

Verified in a 90 s run: **5 cards dismissed, 5 casts, 14 dials, 11 presses**, every press within
abs(pred) <= 5.2 deg and dials ending in 82-975 ms. The loop now runs catch -> dismiss -> cast -> reel
-> dial -> press -> catch with no help.

Caveats: the 20% threshold has thin headroom under a very large fish image (one card measured 0.25),
so lower it if cards stop clearing; and rAF stops when the tab is not visible, which freezes the
whole loop.

## 2026-10-27 catch log (species / rarity / weight / value)

The card has no DOM node and no scene text, but every string it shows is drawn through
`CanvasRenderingContext2D.fillText` (Pixi bakes Text nodes that way). Patching `fillText` on
`CanvasRenderingContext2D` and `OffscreenCanvasRenderingContext2D` captures the card verbatim:

```
Blue Lobster | 3.86kg | Fine | $126 | then the date, one digit at a time: 1 0 / 2 7 / 2 6
```

Card order is **species, [rarity], weight, quality, value**. Rarity only appears on non-common
fish, so `F.parseCatch` resolves the slots by position around the weight token and the `$` token
instead of matching a list of tier names; single-character entries are dropped (that is the date)
and `!`/bubble strings are ignored. The parsed row is POSTed to `fishserve.js`, which appends
`time,species,rarity,quality,weight,value` to **catches.csv** and echoes a readable line.

Verified live: rows landed as `2026-10-27T01:26:12Z, Lobster, , Impressive, 3.36kg, $10`. The parser
also resolves synthetic `Sun Fish | Epic | 4.08t | Exquisite | $258` and
`Blue Lobster | Rare | 3.86kg | Pristine | $1,204` correctly. An earlier attempt to log the card
as a PNG was abandoned: the crop is taken during the card's fade-in, so the images come out washed
out and unreadable.

## 2026-10-27 live verified verdicts - what a press is actually worth

> **Withdrawn.** The 600 ms "card = win" rule below scored a piece of reel UI, not a catch: see
> *one fish is many presses* further down. Kept for the record.

Until now the bot scored a press by whether the dial ended within 1.5 s. That is not a hit signal:
the game ends the dial on a win *and* on a timeout-triggered miss, so 60 "hits" and 0 "misses" over
90 dials said nothing. A press is now scored by what follows it: a **catch card within 600 ms = win**,
no card = the fish got away. `__fish.bandReport()` groups those wins/losses by the measured speed of
the dial, because that is the only thing that separates an easy fish from a legendary one.

Live evidence, the same afternoon session, pointer presses at the dial centre:

| run | dials | presses | wins | losses | slow | mid | fast | blur |
|-----|-------|---------|------|--------|------|-----|------|------|
| A | 14 | 13 | 10 | 0 | 3/3 | 5/5 | 2/2 | - |
| B | 15 | 9 | 8 | 0 real | 4/4 | 4/4 | - | - |
| C | 108 | 65 | 63 | 0 | 18/18 | 34/34 | 10/10 | 1/1 |

Run C was a 5.6 minute unattended run on the console-started core (no panel): 108 locked rings, 45 of
them ghost fades, 65 presses and **63 card-confirmed catches with no loss in any band** - including
one blur-band dial above 500 deg/s, the speed legendary fish live at. Two presses never got a verdict
because the run was stopped inside their 600 ms window.

- Card latency after a winning press: **9-16 ms** (`cardMs`). The 600 ms window is generous.
- Measured speeds in these runs were **118-264 deg/s**, i.e. slow and mid only. Nothing above
  500 deg/s (`blur`) has been verified yet, and that is where legendary fish live: at 746 deg/s the
  whole tolerance around the pin is only ~62 ms, so the lead has to be right, not just fast.
- Run B's two "skipped" dials were **not fish at all**. Their traces show `delta` frozen and
  `omega 0` for 300-3600 ms: a locked lock-on that never rotated, i.e. the fade-out of a solved
  dial. They are now counted as `ghost` and are no longer scored as losses.

### Two real defects this exposed

1. **The catch card was invisible while a dial was locked.** The card branch only runs when
   `!F.geo`, so a card that arrived while the next dial had already been locked was never seen:
   the pending press timed out as a loss with no catch recorded (that is why `stats.cards` ran
   5 for 10 wins), and any tap aimed at the dial landed on the paper instead of the dial - a
   misclick the player sees as a lost fish. The loop now scans for the card while a press is
   awaiting its verdict, marks the win when it finds it, and **holds fire on the dial** for the
   2.2 s the card is up. Live: `catch card over dial` fired once in run B.
2. **A press could be scored twice or not at all.** `F.pendingWin` held one record; a second dial
   closing inside the 600 ms window overwrote it. It is still one slot, but the card scan now
   closes the window early instead of leaving it to the timer.

### Diagnosing a lost dial

Every dial keeps the last 48 frames (`t, delta, width, omega, plan reason`) and, for any dial that
did not win, `outcome.trace` plus `outcome.reasons` (how many frames the planner spent in
`wait` / `now-inside` / `disarmed` / `static`). A ghost shows the frozen trace above; a mistimed
press shows a normal rotation with the press near a window edge; a dial the bot never locked shows
up as no record at all.

## 2026-10-27 one fish is many presses - the reel is a level bar, and the counters had to move

The game's own minigame code (Next chunk `_next/static/chunks/3763-052bcc751d1d9507.js`) settles
what the capture never could:

```js
handleMinigameClick = () => {
  let e = 180 * this.rotatingTriangle.rotation / Math.PI % 360, t = (e + this.triangleThickness) % 360;
  this.isAngleInWedge(this.arrowAngle, e, t) ? this.successfulPress() : this.failedPress();
};
handleSpaceKey = e => { if (isFishingKeybind(e)) this.handleMinigameClick(); };   // the fixed pin
successfulPress() { updateFishLevel(+gain); if (fishLevel >= 100) this.win(); else spawnTriangle(); }
failedPress()     { updateFishLevel(-lastLevelGained); consecutiveSuccesses = 0; spawnTriangle(); }
```

- The click **position is irrelevant**: the game compares the wedge `[rotation, rotation + thickness]`
  against a fixed pin at 270 deg. `arrowAngle = 270`, `fishLevelTarget = 100`, level starts at 0.
- **One fish is 5-7 correct presses**, not one. A press that pays out no card is the normal case.
- Per-rarity gain / time limit / wedge thickness, from the same file:

| rarity | time limit (s) | gain per press | wedge (deg) |
|---|---|---|---|
| Common | 15 | 15-25 | 50-179 |
| Uncommon | 15 | 12-22 | 45-150 |
| Rare | 16 | 10-20 | 40-120 |
| Epic | 22 | 8-18 | 40-90 |
| Legendary | 30 | 6-15 | 30-70 |
| Secret | 40 | 2-10 | 30-50 |

- A **failed** press undoes the previous gain and zeroes the streak bonus
  (`startFromStreak 2, bonusPerStreak 2, maxBonus 16`), so a miss costs far more than a pass.

### What that invalidates

The 204x272 panel that followed every press - and that made "63 wins / 0 losses" in run C above -
is the reel UI itself, red-flashed by `failedPress()` for 50 ms. **That table is withdrawn**: the
oracle was measuring the minigame panel, not a catch. Only parsed card text counts now
(`__fish.accuracy().oracle`).

Per-press scoring is withdrawn for the same reason. A 600 ms / 3 s "no card = loss" rule scores five
healthy presses of one Flounder as five failures; the live log shows exactly that (six presses with
"press failed" immediately followed by `catch logged Flounder`).

### What replaced it: the fish attempt

`F.attempt` opens when a dial appears with none in progress and closes:

- **caught** - `parseCatch()` returned a species (the only oracle);
- **lost** - the cast prompt came back (with a 2.5 s grace, because a win's card is read up to ~3 s
  after the last press) or no dial and no press for 25 s (a stalled flow).

An A/B arm is now chosen **per fish**, not per dial: one fish is several dials of the same minigame,
so alternating by dial put both arms inside one attempt. Report shape:

```
__fish.accuracy()  -> { attempts, caught, lost, catchRate, presses, pressesPerCatch, byArm, byBand }
__fish.armReport() -> per arm: attempts, caught, lost, presses, dials, catchRate, pressesPerCatch
```

Live first run of the attempt metric (contain vs angle, midDeg 6, interleaved per fish):

| arm | attempts | caught | lost | presses | dials | presses/catch |
|-----|----------|--------|------|---------|-------|---------------|
| contain | 4 | 4 | 0 | 20 | 25 | 5.0 |
| angle | 3 | 2 | 1 | 13 | 21 | 6.5 |

7 attempts, 6 caught (Salmon, Oyster, Coelacanth, Clown Fish, Sardine x2), 1 lost, **5.5 presses per
catch**, ~1.3 attempts/minute. n=7 decides nothing: at this rate a 30-attempts-per-arm A/B is ~45
minutes of visible play.

### Two things that silently stop the run

1. **The tab must be visible.** `step()` returns early and `requestAnimationFrame` stops when
   `document.visibilityState !== 'visible'`; 56 s were lost that way in one session. For an unattended
   run, keep the tab in front (`__fish.status().hidden` shows it).
2. **A missed cast stalls everything.** Observed 60+ s with no dial and no press after a catch: the
   cast control is a small bubble and the caught-indicator is the same shape, so the detector
   sometimes taps an indicator that is not a button. `castRetryMs` (5 s) now falls back to the game's
   own fishing keybind, which casts only while its cast button is visible and is ignored while chat
   has focus. Live: `stats.castRetries` counts those recoveries (34 in the first ~6 minutes of the
   run above, i.e. the bite wait is longer than the retry gap, and the retry is harmless then).


## 2026-10-27 throughput - one press per triangle, and what "not losing" actually costs

Until now the loop held **one press per dial lock**: `pressesThisDial === 0` gated the re-arm. That
rule came from the belief that a press solved a fish, and it is wrong. `successfulPress()` spawns a
new triangle in the same widget, so a fish is 5-7 presses and every one of them cost the bot a full
dial close (4 bad frames), a re-lock scan (`dialCheckMs`) and often a lock on the fading ring.
Measured on the live build before the change: **0.56 presses per lock, 24 ghosts in 86 locks**, and
the three lost fish of that run were all slow dials (omega 111-175 deg/s) where one press took 3-13 s.

The rule now:

- re-arm when `|delta| > win + 12` (the wedge left the window), so one rotation is one press and the
  next triangle is pressed on its next rotation; `maxPressPerDial` (12) is only a runaway guard;
- a second press on the same lock also needs **evidence of a new spawn** (`newTriangle()`): a
  thickness jump >= 3 deg, a delta jump > 25 deg beyond the predicted rotation, or the ring blinking
  out for 2 frames. Without that gate a second press can land on the triangle the game just judged,
  and `failedPress()` subtracts the last gain and zeroes the streak;
- `relockGraceMs` (450) holds the dial geometry through the post-press blink instead of dropping it,
  which is where the ghost locks came from;
- a press clears `geo._hist` so the rate fit never straddles the spawn jump.

Live, first 10 minutes on the new build (contain vs angle, per fish):

| metric | before | after |
|--------|--------|-------|
| presses per dial lock | 0.56 | 2.1 (19 presses / 9 locks) |
| ghost locks | 24 / 86 | 0 / 9 |
| caught / attempts | 11 / 15 | 4 / 4 |
| `misses` (press the game did not act on) | 3 / 61 | 0 / 19 |
| PRESS `gate` counts | - | first 9, new-triangle 10 |

### The arithmetic of losing

A fish needs `ceil(100 / gain)` clean presses inside its rarity clock; `gain` is random per press
(Common 15-25 -> 4-7 presses, Legendary 6-15 -> 7-17, Secret 2-10 -> 10-50) and a wrong press takes
the last gain back. So the only question a loss asks is **presses needed x press cadence vs the
timer**. Simulated 30 000 fish per cell from the bundle's own tables at a 97% clean-press rate
(`shots/diag/cadence.js`):

| cadence | Common 15s | Uncommon 15s | Rare 16s | Epic 22s | Legendary 30s | Secret 40s |
|---------|-----------|--------------|----------|----------|---------------|------------|
| 0.9 s | 100% | 100% | 100% | 100% | 100% | 100% |
| 1.2 s | 100% | 99.97% | 99.99% | 100% | 100% | 100% |
| 1.5 s | 99.86% | 99.83% | 99.25% | 99.97% | 100% | 100% |
| 1.8 s | 98.94% | 98.39% | 95.57% | 99.77% | 99.98% | 99.99% |
| 2.2 s | 89.00% | 87.41% | 87.36% | 98.48% | 99.71% | 99.86% |
| 3.0 s | 86.34% | 66.70% | 18.78% | 85.00% | 96.66% | 96.57% |
| 4.0 s | 0% | 0% | 0% | 0.69% | 80.72% | 81.94% |

The live cadence is ~1.4 s per press per fish (5 presses per 5.5-11 s attempt), i.e. inside the band
where every rarity is >= 99%. That is the honest answer to "can it never lose": the clock only bites
when the cadence stretches, and the cadence stretches on slow dials (one press per rotation is then
bounded by `360/omega`) and on any dead time spent re-acquiring a dial. Frame rate is not the
limit: the live loop runs at 84 fps in this tab (dev machine, 144 Hz display), so a frame is ~4 deg
at 350 deg/s against a window that is tens of degrees wide.

### One open anomaly

`stats.castRetries` fires during a long wait, and the wait is normally short: cast -> first dial
measured at 590, 576, 595, 609, 560, 625, 589 ms (7 of 7). One 57 s gap remains unexplained
(`bubble anywhere` -> tap -> no dial for 57 s, then a bubble and a normal cast), so the retry is
still in place and still unproven; do not read it as a bite-wait artifact.

## 2026-10-28 thirty fish attempts on the multi-press build: 28 caught, 2 lost

The first sample big enough to quote, taken on the build with multi-press throughput + the
attempt-level oracle (a fish attempt opens at the first press and closes on a parsed catch, the cast
prompt re-appearing, or 25 s of idleness). Arms were selected **once per fish**, contain vs angle.

| metric | value |
|--------|-------|
| attempts | 30 |
| caught / lost | 28 / 2 |
| catch rate | 93.3% (Wilson 95% CI 78.7% - 98.2%) |
| presses | 159 (5.68 per catch) |
| presses per dial lock | 2.61 |
| ghost locks | 0 |
| `misses` (press the game ignored) | 0 |
| loop rate | 84 fps, `visibilityState` visible |

By speed band (band = fastest wedge the attempt saw):

| band | attempts | caught | lost | presses |
|------|----------|--------|------|---------|
| fast (300-500 deg/s) | 27 | 25 | 2 | 144 |
| blur (> 500 deg/s) | 3 | 3 | 0 | 15 |

By arm (one arm per fish, so each row is whole fish):

| arm | attempts | caught | lost | presses | dial locks | presses per catch |
|-----|----------|--------|------|---------|-----------|-------------------|
| contain | 15 | 14 | 1 | 77 | 27 | 5.50 |
| angle (midDeg 6) | 15 | 14 | 1 | 82 | 34 | 5.86 |

What this does and does not say:

- The two losses are **not proven escapes**. Both were scored `why: 'cast prompt'` in the fast band.
  Loss #21 was forensicked: 6 clean presses in 6.4 s, then two shape-accepted 304x420 / 320x436
  cards with ink 0.115-0.116 - inside the *real* catch-card envelope - that never produced parsed
  text. So the 93.3% is a **lower bound**: either the fish genuinely escaped, or `parseCatch()`
  silently missed a card the detector had already accepted.
- **The arms are indistinguishable** at this sample size (14/15 each; the difference is one fish and
  the CIs overlap completely). Containment is kept for its larger theoretical slack (the whole arc is
  the acceptance window), not because it has been shown to win.
- The blur row has n = 3, so it says "no loss observed above 500 deg/s", not "safe above 500 deg/s";
  the one-sided 95% lower bound on its catch rate is 36.8%.
- This **replaces** the withdrawn 63/65 table - that one counted the minigame panel as a catch card.
  It does not resurrect the old claim; 28/30 is what the honest oracle measured.

## 2026-10-28 catch log: a local ledger, an embedded catalogue, a rarity strip

The server-free userscript kept no history at all: `POST /catch` needs fishserve, so a player who
imported the userscript got a live counter and lost everything on a reload. Catch log v1 adds a
`localStorage` ledger written once per **parsed catch** - the only thing that has ever been allowed
to score a fish.

**The ledger.** Key `autofish:log:v1`, shape
`{v:1, createdAt, updatedAt, total, shiny, golden, species:{name:{n,best,bestAt,first,last,shiny,rarity,derived}}, rarity:{tier:count}, days:{'YYYY-MM-DD':{n,rarity}}, last:{species,rarity,derived,shiny,weight,weightKg,value,at}}`.
One write per catch, inside try/catch: a blocked or full store logs `ledger not saved (storage
blocked or full)` and the fishing loop is untouched. `days` is trimmed to the newest 60 so the
blob cannot grow without bound; species totals are never trimmed.

**Rarity without pixels.** The catch card prints a tier word for non-common fish. When it prints
none, the tier comes from a **135-species catalogue generated offline from the game bundle**
(`scripts/gen-catalogue.js`, rows `[name, tier, minWeight, maxWeight, baseGold]`) and is flagged
`derived: true`. A printed word always wins (`derived: false`); a species the catalogue does not
know stays `Unknown` - the bot never guesses a rarity from colour. Shiny and Golden are *name
prefixes* in the game's own display name (`Shiny Blobfish`), so the base species is recovered by
stripping the prefix and the tier follows the base species.

Catalogue facts (current bundles, 2026-11-02): **232 species**, including all **51 Volcanic**
zone fish. The extractor reads both the literal `{name,rarityTier,...}` rows and the size-based
`n(name,tier,min,max)` helper rows; the old literal-only scan silently dropped the seasonal and
Volcanic half, which is how a live Volcanic catch became `Unknown`. The `Empty` placeholder on
`currentFish` is excluded. Tiers: Common 33, Uncommon 31, Rare 28, Epic 35, Legendary 33,
Secret 9, Halloween 6, Christmas 6.

**API.** `__fish.log()` (summary: totals, `byRarity` for all eight tiers, `top` five, `best`,
`today: {day,n,shiny,golden,byRarity}`, `since`, `days`, `last`, `worklist` - the read-time
classification of every name ever logged `Unknown`, see
[the unknown worklist](#2026-11-18-the-unknown-worklist-38-names-no-open-gap)), `__fish.logCsv()`
(one row per species: `species,rarity,derived,shiny,count,best_kg,first_seen,last_seen`), `__fish.logReset()`,
`__fish.status().ledger` (`{total, species, shiny}`), `__fish.report().catchLog`. The daily budget
and cooldown are per profile (`autofish:budget:v1:<profile>`; `default` keeps the old key), so a
second profile does not inherit the first profile's spent cap. Nothing else reads the ledger, so it
costs zero per frame.

**Panel.** Eight cells (COM/UNC/RAR/EPI/LEG/SEC/HAL/CHR) plus a last-catch line that reads
`Shiny Tuna · 22.1 kg · ~Uncommon · 01:09`; a `~` before the tier means derived. The strip is fed
from the ledger rather than the live counters, so it keeps showing history while the bot is idle,
and a failed ledger read is swallowed instead of blanking the HUD.

**Measured live** (page 2, the built `dist/autofish.user.js` injected, a seeded three-catch ledger):
the strip rendered `COM 1 / UNC 1 / RAR 1 / EPI 0 / LEG 0 / SEC 0 / HAL 0 / CHR 0` and the line
`Shiny Tuna · 22.1 kg · ~Uncommon · 01:09`; `__fish.log()` returned total 3, speciesCount 3,
shiny 1 and eight `byRarity` rows; `logCsv()` returned the header plus three rows. Injecting this
build also exposed a pre-existing bug: `__fish.status()` threw before the first `start()`
(`F.stats` is created by `start`), which blanked every panel meter while idle. `status()` now
defaults to an empty stats object.

**Tests.** `tests/catchlog.test.js` - 17 tests over the sentinel block with a stubbed
`localStorage`: catalogue integrity, `speciesInfo` (case-insensitive, shiny/golden/unknown),
`normTier`, `parseWeightKg` (kg/g/t/lb), `describeCatch` printed-vs-derived, `addToLog` best-weight
and day buckets, `logSummary` ranking, `logCsv` escaping, `trimLog`, JSON round trip, and corrupt /
foreign / blocked stores. Plus a `tests/panel.test.js` guard that the strip reads `__fish.log()`.
`node --test` = 85 pass / 0 fail.

## 2026-10-28 frame rate: the bot was the lag

Reported: "i noticed fps drops or bit laggy now in playing lofi.town". Measured on the live tab (UI
layer 1459x954, dpr 1, `document.visibilityState === 'visible'`), sampling `requestAnimationFrame`
gaps in 3 s windows:

| Condition | fps | p50 gap | p95 gap | worst |
|---|---|---|---|---|
| Bot stopped (game alone) | 141.3 | 7.0 ms | 7.2 ms | 14 ms |
| Old build running | **27.6** | 13.9 ms | **111.4 ms** | 139 ms |
| This build running, dial locked | 111-138 | 7.0 ms | 7.3-21 ms | 35 ms |

So the lag was ours, not the game's, and it was not subtle: the bot spent more than a whole frame of
a 144 Hz display on its own work every frame, and the p95 stalls were garbage collection.

**What cost the time.** Every number below was measured in the page against the live canvas:

| Work | Cost |
|---|---|
| `getImageData` of the bubble box (360x210) | 2.1 ms |
| `getImageData` of the dial box (194x194) | 1.68 ms |
| `getImageData` of the whole surface downscaled to 365x239 | 1.63 ms |

Three causes compounded it:

1. **`bubbleInBox` ran every frame**, and its column count called `PX()` per pixel. `PX` returns a
   fresh 4-element array, so a 360x210 box allocated 75,600 arrays per frame - roughly 6.3M
   arrays/s at the observed loop rate. That is the p95 stall.
2. `bubbleAnywhere` read and flood-filled the **whole** UI surface five times a second for a prompt
   that stays on screen for seconds.
3. The bubble box was read even while a dial was locked, when the cast prompt cannot be up.

**What changed.** The two per-pixel loops in `bubbleInBox` read channels straight out of the buffer
(`d[i]`, `d[i+3]`) and count columns in one pass; the whole-surface prompt scan is throttled to
3 Hz; and `F.findBubble` is time-gated to **25 Hz while idle and 11 Hz while a dial is locked**. A
dial on screen means the cast prompt is gone, so those reads were pure waste. Detection latency is
at most 40 ms against prompts that live for seconds. The dial sample - the part accuracy depends on
- still reads at the full loop rate.

**Two bugs I put in, and the guards that now catch them.** Shortening the inner bubble width/height
to `bw`/`bh` first shadowed the buffer's own `w`/`h`; the height one left `h` in the temporal dead
zone, which would have thrown on the first candidate bubble and stopped the run after four bad
frames. Both were caught by reading the rewritten function before shipping, and are now pinned by
`tests/perf.test.js` (four guards: the scan rates, no `PX()` or array literal in the box scan, and no
shadowing of the buffer stride).

**Measured after** (same tab, build injected, bot running with a dial locked): 111.4 fps, p50 7.0 ms,
p95 21 ms, `stats.errors` 0. Detection still works: `bubble anywhere` fired 1.0 s after a catch card
was dismissed, and the bot kept catching while the sample was taken.

## 2026-10-28 the dial search was the real lag: 83 ms a call, 67% of the main thread

The bubble-scan fix above was not enough. The user re-imported the userscript and reported the lag
again, so the measurement was repeated on the live tab with the imported build running.

| Condition | fps | p50 gap | p95 gap | longtasks |
|---|---|---|---|---|
| Bot running, imported build | **15.6** | 83.5 ms | 153.2 ms | 30 in 4 s (3.4 s of blocking) |
| Bot stopped, panel still mounted | 138.6 | 7.0 ms | 7.2 ms | 0 |

The panel is free; the core loop was the load. rAF attribution (a patched `requestAnimationFrame`
that recorded `new Error().stack` of the caller) put **837 of every 1000 ms** inside the
userscript's own `loop`, against 64 ms for the game's `_tick`. So it was still ours.

**Which function.** Every candidate was wrapped in a wall-clock timer with `F.geo = null` (the state
where no dial is on screen, which is most of a run):

| Function | Calls/s | Average | ms per second |
|---|---|---|---|
| `F.lockDial` | 8.0 | **83.34 ms** | **670** |
| `F.findCatch` | 38.3 | 4.11 ms | 157 |
| `F.findBubble` | 38.3 | 0.82 ms | 31 |

Two thirds of the main thread was one function, called eight times a second, looking for a dial that
was not there. `lockDial` searched 225 centres x 22 radii x 20 rim samples = **99,000 samples per
call**, each with its own `Math.cos`/`Math.sin` and a `PX()` that allocated a fresh 4-element array.
A micro-benchmark of those 99,000 samples in the page: 14.1 ms of trig, 10.5 ms of array allocation,
2.9 ms for the same reads by index. The allocation was as expensive as the arithmetic.

**What changed.**

1. **Precomputed tables.** Cosines and sines for 20-, 40- and 72-step rims and the 25 pin sample
   points are built once at load (`RIM_C20/RIM_S20`, `RIM_C40/RIM_S40`, `DIAL_C/DIAL_S`, `PIN_F/C/S`).
   The pin points are generated by the same literal loops as before, so they are the same points.
2. **A rim mask instead of samples.** `rimMask(r)` classifies the whole read buffer once into a
   `Uint8Array`, and `rimHits` only counts table positions. The search still tries the same centres,
   radii and thresholds; it just stops recomputing `isRim` 99,000 times.
3. **`F.sample` reads its three rings by index** (`isRim`/`isGreen`/`isPin` on `d[i]`), and
   `inkMix` no longer allocates an array per pixel (a 304x420 catch card was 127,000 arrays a call).
4. **The catch-card scan is throttled** to `cardCheckMs` (100 ms). A card sits on screen for seconds;
   scanning it 38 times a second was pure waste.

**Measured after** (same tab, same session, fixed build injected, bot running):

| | Before | After |
|---|---|---|
| `lockDial` average | 83.34 ms | **4.2-4.29 ms** (over 38 and 82 calls) |
| `lockDial` cost per second | 670 ms | ~3 ms |
| `findCatch` average | 4.11 ms | 0.58 ms (over 614 calls) |
| fps, no dial on screen | 32.2 | **140.6** (p50 7.0, p95 7.1) |

Correctness held: 1 fish attempt, 1 caught, 6 presses, 2 dials locked, 0 ghosts, 0 errors, 2 cards -
the dial is still found and played, only cheaper. `node --test` is 94 pass, and `tests/perf.test.js`
now pins the rim mask, the indexed rings, the tables and the card throttle so a future edit cannot
quietly reintroduce a per-pixel array or a per-sample `Math.cos`.

**Lesson.** Fixing the loader that shouts the loudest is not the same as finding the hot spot. The
first fix removed 6.3M array allocations a second and took the dial-locked frame rate from 27.6 to
111 - and left the *idle* frame rate at 32, because the expensive call only ever ran when no dial was
on screen. Measure the state you are actually in.

## 2026-10-28 four copies of the UI layer a second: one shared grab, and a watchdog for a dead loop

The dial fix above removed the arithmetic. It did not remove the **readbacks**: every detector still
pulled its own copy of the UI canvas through `getImageData`, and a readback is a GPU-to-CPU
sync, so it costs about 3 ms whatever its size. Wrapping the prototype and tallying by box, with the
bot hunting (no dial on screen) on the live tab:

| Read | Size | 3.4.0, hunting | 3.5.0, hunting | 3.5.0, dial locked |
|---|---|---|---|---|
| bubble box, `bubbleInBox` | 360x210 | 23.4 a second | **0** | 2.2 |
| card box, `cardInBox` | 365x405 | 9.6 a second | **0** | 0.2 |
| shape scan, `downscale` | 364x238 | 5.1 a second | 11.9 | 10.2 |
| dial check, `lockDial` | 240x240 | 8.0 a second | 8.0 | 2.7 |
| locked-dial wedge, `sample` | 228x228 | - (no dial) | - (no dial) | 76.9 |
| **total** | | **46.1 reads/s, 172 ms/s** | **19.8 reads/s, 58 ms/s** | 93 reads/s |

The two hunting columns are the same tab, the same spot, the same build otherwise: 20.1 s on 3.4.0 and
15 s on 3.5.0. Halving the readbacks is what the change below bought; the third column is honest about
the rest - with a dial locked the bot reads a 228x228 wedge every frame to play it, and that path is
untouched on purpose.

**What changed.**

1. **One grab a tick (`snapshot()`).** A quarter-scale read of the whole UI layer is taken at most
   once per `scanTickMs` (66 ms, ~15 Hz) and every detector reads *that*. It is now the only caller
   of `downscale()` in the file, which `tests/perf.test.js` asserts.
2. **A cheap gate before an expensive read.** `bubbleGate()` / `cardGate()` decide from the snapshot
   whether the full-resolution box read is worth spending: ten white pixels for the *CAST!* prompt, 8%
   cream pixels for a catch card. When the gate says no, the finder still falls through to the shape
   search - no detection is skipped, only the read is.
3. **Full resolution only on a hit.** `bubbleInBox()` and `cardInBox()` now run behind their gate;
   `bubbleAnywhere()` and `cardByShape()` read the shared snapshot instead of pulling their own copy;
   a found bubble's centre and a locked dial's wedge are still read at full resolution, because those
   are the cases where the pixels are actually needed.
4. **Reused scratch.** `blobs()` clears and reuses one `Uint8Array` instead of allocating one per call.

Fishing logic is untouched: the same throttles as defaults (`dialCheckMs` 120, `cardCheckMs` 100, the
90/40 ms bubble throttle, the 350/400 ms shape throttles), the same rim classification, the same press
rules. The Cozier / focus-session path was not touched at all.

**Behaviour held.** In a 13 s active window on 3.5.0: 3 dials read, 1 caught, 10 presses, 0 stalls;
over the first ~70 s of running: 5 dials, 3 catches, 16 presses - the same dials-per-minute and the same
win rate as the 3.4.0 numbers above.

**A loop that dies without an exception.** The review also caught the failure that no counter showed:
`__fish.status()` said `running: true, frames: 61909` while `lastTickAgoMs` was 645 331 (10.7
minutes) and a 3 s rAF sample recorded zero bot frames. An occluded window had suspended
`requestAnimationFrame`; `document.visibilityState` stayed `visible`, so the hidden-tab pause never fired,
and `loop()` only guards exceptions - so the bot sat there reporting RUNNING and charging session
time for ten minutes of nothing. Now:

- `step()` stamps `F.lastTickAt` (the only fact the watchdog needs);
- a 1 s `setInterval(checkStall, 1000)` compares it with `now()`; with `F.running` and no tick for
  more than `STALL_MS` (2000 ms) it sets `F.stalled`, logs `loop stalled {ms}` **once**, counts
  `stats.stalls`, then cancels any pending frame and re-arms `requestAnimationFrame(loop)` - the
  cancel is what stops a second loop from being started on top of a live one;
- while stalled the session clock is **not** credited (`session.js` skips the tick's `fishingMs` and
  keeps `lastTickAt` current, so the next live tick resumes from now, not from the stall);
- the panel shows **stalled** instead of RUNNING, paints a red line instead of the usual banner, and
  sets `data-stalled="1"`; `__fish.status().stalled` and `.lastTickAgoMs` expose the same facts;
- a hidden tab is excluded on purpose: that is the existing hidden-pause path, not a stall.

**Verified live** by stubbing `requestAnimationFrame` to a no-op: within 3.6 s `stalled: true`,
`loop stalled 2545ms` logged exactly once, `stalls: 1`, the panel read `stalled` with
`data-stalled` set, and the session clock froze at 57 961 ms across 2.2 s of silence. Restoring rAF gave
`loop resumed`, `stalled: false`, and the clock picked up 57 961 -> 58 957 -> 66 957 ms with fishing
continuing. `node --test` is 123 pass; `tests/watchdog.test.js` pins the stamp, the threshold, the
once-only log, the re-arm and the panel line, and `tests/session.test.js` proves the clock is not
charged for a stalled stretch.

**Lesson.** The expensive thing was not the pixels, it was the sync: four small reads a second cost more
than one bigger one. And the counter that lied was the one nobody watched - a loop with no tick
timestamp cannot tell *slow* from *dead*.

## 2026-10-28 why the bot stops casting: fishing is seat-based

The long-standing "it just stops after a while" stall is not a click-timing bug and not a pixel
miss. It is the seat.

**The bundle says so** (`shots/diag/c3763.js`, the character's sit path):

```js
this.isLocal && "stand" !== t.seat.type && (
  this.isRaycastHittingWater(t.seat.fishingReach ?? 50)
    ? (P.A.getState().setCurrentSeatType("fishing"),
       d.A.signal.emit("showAnimations", []),
       d.A.signal.emit("showCastButton"))
    : (P.A.getState().setCurrentSeatType("focus"), ...)
)
```

`showCastButton` has exactly two sources: that sit path (a seat whose 50 px raycast reaches water)
and the post-fish result (`onFishingResult`, `lose`, `showCastUI`). A **standing** character
therefore has no cast prompt at all — and `startFishing` is only reachable from the prompt
(`castUI.button` click, or Space while `castUI.button.sprite.visible`).

So the real cycle is: sit on a waterside chair once → the prompt appears → click it → the reel/dial
loop runs → after every fish the prompt comes back → the loop is self-sustaining. Anything that
stands the character up (a stray tap on the ground, a walk, the site's own unsit) kills the prompt
permanently, and the bot then logs `cast retry` every 5 s forever. That is the 60 s+ stall.

**The bot cannot sit itself.** Seats are world objects the player clicks; the fishing code has no
self-sit entry point, and synthesising pointer clicks on furniture is a much larger input surface
than tapping the prompt.

**What shipped because of this**

- The recovery ladder no longer walks. `castRecovery(n)` is now click → click + keybind → keybind
  only. The old 4th rung held a movement key to stand the character up; that is exactly the wrong
  move here (it removes the seat), and on 2026-10-28 it walked the character behind the fish shack
  where it was neither visible nor fishable — a self-inflicted stall.
- A seat watchdog: after `seatWatchdogMs` (45 s) with no dial, no press and no prompt the bot logs
  `needs a seat` once and reports `status().needsSeat === true`, instead of clicking at nothing.
  The flag clears the moment a prompt or a dial proves the character is seated again.
- `tests/perf.test.js` now forbids re-introducing any movement key, and `tests/timing.test.js`
  pins the three-rung, never-walk ladder (102 tests).

**Operating rule**: sit at the water, then Start. If the log says `needs a seat`, stand up and sit
again — the bot will not move your character for you.

**The panel says it too** (2026-10-28): while a session is running or paused and `status().needsSeat`
is set, the card's footer banner turns orange and reads *"clock paused — nothing to bite: sit on a
chair by the water"*. It outranks the log-offline banner because it is the reason nothing is
happening, and `host.dataset.needsSeat = '1'` exposes the same flag outside the closed shadow root.
Verified live by forcing the flag through `status()`: the footer rendered the orange notice on the
running card.

**The clock pauses with it** (2026-10-28, `session.js`): a tick carrying `seat: true` while running
enters `paused` with reason `seat` *before* any fishing time is credited, so an unseated character
burns neither `durationMs` nor `dailyCapMs`. That pause is the one case that does NOT emit
`pauseCore`: the core is the only thing watching for the cast prompt, and it clears `needsSeat`
when the player sits down again, which is what resumes the session (`seat: false` -> `running`
with `resumeCore`). A seat pause longer than 30 minutes (`SEAT_STOP_MS`) stops the session with
reason `no-seat` instead of leaving it paused forever, so a forgotten character never silently eats
a night: measured in node, one unseated minute left `fishingMs` at 60 000, twenty more left it
there, sitting down resumed at 60 000 and the next 30 s brought it to 90 000.

**Verified on the shipped userscript** (2026-10-28, after the user re-imported `dist/autofish.user.js` and
reloaded): one panel mounted, `opts.seatWatchdogMs` 45000 present, and with `status()` forced to report
`needsSeat` the panel went `paused`/`seat` while `fishingMs` stayed at 898 993 through 2.6 s of ticking,
then returned to `running` with the same clock when the flag came back false. The catch ledger survived
the reload (121 catches, 39 species) and the bot kept fishing afterwards (26 caught that session,
0 errors).

**The daily cap and the clock window ignore seat time too** (2026-10-28, same reducer). The character's
clock stops during a seat pause; the wall clock does not, so the pause branch re-checks the schedule:
a seat pause that outlives the window now ends the session with reason `window` (22:00 start, 23:01
tick -> cooldown), and a pause that runs into an already-spent daily budget ends it with
`daily-cap` instead of resuming straight into a stop. What it never does is charge the pause to the
budget: 19 unseated minutes with a 10-minute cap left `fishingMs` at 300 000 and the session paused,
then sitting down resumed at 300 000 with the last five minutes still available.

## 2026-10-29 the prompt that was never clicked, and a dial search that could not reach the dial

Reported: the wedge passes the pin, the bot presses, nothing lands — "failing the fishing game mode".
Investigated on the live tab (build injected into app.lofi.town, 1680x1031, dpr 1).

**What the tab actually showed.** One dial locked and one fish caught in ~20 minutes, 5 presses, and
**140 `cast retry` rows**. A REEL! prompt sat on screen for minutes at a stretch while every `bubble`
row from rung 14 on logged `tap:false, space:true`. The panel then paused with `no-catch`, and its
footer read *"clock paused — nothing to bite: sit on a chair by the water"* at a character that was
sitting on a chair with its rod out.

Two measurements made the cause concrete:

- `F.hint` was **(739, 369)** while the dial's real centre was **(840, 411)**. `lockDial` searches
  ±22 px around the hint, so it could not reach a dial 101 px away. The hint had been written by
  false bubble detections at (735,260)/(735,262) — name tags, not prompts.
- `F.sample({cx:840, cy:411, R:96})` on a live dial returned **valid, width 85, mid 33, ring 0.85** —
  i.e. **exactly 17 of 20 rim samples**, which was `lockDial`'s coarse acceptance threshold.

The dial itself is unchanged: base (142,138,111), wedge (182,188,132), pin (229,118,83) at 12
o'clock, centre (840,411), R 96. A trusted click on the prompt started the minigame, and so did the
bot's own synthetic tap — the game has **not** started rejecting synthetic input, so nothing here is
a pixel or input regression.

**Three defects, all in the core.**

1. **`castRecovery` was a one-way door.** From rung 3 it returned `{tap:false, space:true}`, and the
   rung was only reset by a successful dial lock — which needs the minigame that the tap would have
   started. Two failed taps therefore locked the bot into keybind-only for the rest of the run, and
   the game ignored the keybind (`consumed:false` on every retry). It now always taps; the keybind is
   added from rung 2 onward. A prompt is a button.
2. **`F.hint` was written only inside `if (rec.tap)`.** On any rung that no longer tapped it froze at
   whatever blob was last clicked. It is now set from the prompt on every detection — which is where
   the dial actually appears.
3. **`lockDial` accepted 17/20 rim samples and the live dial measures exactly 17/20.** Lowered to
   15/20, and `sample`'s ring gate from 0.8 to 0.75; the pin gate and the wedge requirement are what
   reject non-dials, not this count.

Two supporting changes: `lockDial` tries the **last locked circle first** (`F.lastGeo`), so a drifted
hint cannot hide a widget that has not moved, and the recovery ladder restarts after the prompt has
been gone for `castRungResetMs` (10 s) instead of counting attempts across the whole run.

**Verified:** 127 tests pass, including four new guards (the ladder never drops the click, the hint
is set before the tap gate, the remembered circle is tried first, the rim gate is 15).

**First attempt was blocked:** the verification window went occluded — `document.visibilityState ===
'hidden'` with `stats.frames === 0` — and a hidden page gets no `requestAnimationFrame`, so nothing
could be measured. A run that cannot get frames is the same trap the 2026-10-28 stall watchdog was
added for; bring the window forward before judging any build.

**Verified live afterwards** (2026-10-29, neo tab brought visible, fixed core injected into
app.lofi.town at **1117x785**, dpr 1 — note: not the 1680x1031 the boxes were measured at):

| Measure | Fixed core | Previous build (same tab, earlier) |
|---|---|---|
| Catches / attempts | **9 / 9** | 22 / 23 |
| Lost fish | **0** | 1 |
| Dial locks | 19 | 44 |
| Presses that landed (`hits`) | 19 | 42 |
| Total presses | 46 | 115 |
| **Presses per catch** | **5.1** | 5.2 |
| Presses per landed hit | 2.4 | 2.7 |
| `bubble` rows logging `tap:true` | **18 / 18** | rung >= 3 logged `tap:false` |
| Misses / skipped dials / errors / stalls | 0 / 0 / 0 / 0 | 0 / 1 / 0 / 0 |

- Every dial locked at the same circle, **(557, 288) R 84**, and `width` (wedge arc) swung 80-140°
  between triangles: the widget is live and the classifier follows it. R is 84 here versus 96 at
  1680x1031, so the lathe does scale a little with the viewport; `lockDial`'s 78-120 range covers both.
- Rungs seen were **1 and 2 only**, and both rows carry `tap:true, space:true`. The old one-way door
  showed up from rung 3 onward, which is exactly where the fix changes behaviour.
- The ledger agrees with the counters: 10 rows in `catches.csv`, 02:36:23 -> 02:39:50 (one catch per
  15-30 s while the fish were biting), including an Epic Betta ($36), an Uncommon Tripod Fish ($19)
  and a Tetra ($21). The core counter read 9 attempts won against those 10 rows - one fish landed
  while no attempt was open, so it was logged without being scored.
- The first ~28 s after `start()` showed **no prompt at all** (the character was mid-cast) and 5 cast
  retries. The first real prompt corrected `F.hint` from the hardcoded default (861, 372) to
  (558, 287), and every dial was lockable from then on — the hint-on-detection change doing its job.
  A fresh start at a new window size still depends on that one prompt to teach the hint.
- The fishing came in two windows (7 catches to 02:38:57, then 3 more after a gap) and ended each
  time with **no dial defect**: the game stopped emitting cast prompts and the core's own watchdog
  named it (`needs a seat: no cast prompt: sit on a waterside chair`). No fish was lost in either
  window, and the core is still armed for the next prompt.

**The tab had been running a stale build.** Before the injection, `window.__fish` reported version
`3.6.1`, carried perf wrappers on `sample`/`findBubble`/`lockDial`, and `timing.castRecovery(3)`
returned `{tap:false}` — i.e. the pre-fix ladder. Any live diagnosis against that tab was measuring
the old code, not the fix; the numbers above are from a core that answers `castRecovery(3).tap === true`.

## 2026-10-29 review round: the dial no longer needs a prompt to be found

A full read of the source turned up one reliability gap and four silent-data bugs. All are fixed;
157 tests pass and `dist/` is rebuilt.

**The dial search had no fallback.** `F.start` seeded `F.hint` at a literal (861,372) measured at one
viewport, and `lockDial` searched ±22 px around it. Measured live: at 1117×785 the first prompt
corrected the hint 28 s after start, and in another session the hint sat at (739,369) while the dial
was at (840,411) — unreachable. The circle is now persisted (`autofish:dial:v1`, with the canvas size
it was measured at and scaled on a proportional resize), tried first on the next run, and there is a
whole-surface recovery: one quarter-scale pass finds the green wedge, its bbox centre puts the dial
centre somewhere on a 0-100 px annulus around it, and one boxed full-resolution read tests that
annulus with the same rim mask and the same `finishLock` validation. It runs only after 2.5 s with
no dial and is throttled to one pass a second; `opts.dialFallbackMs = 0` disables it.

The first version of that recovery could not have found a real dial, and the live probe caught it.
The wedge is a **sector**, not a thin arc: its bbox reaches ~1.8R per side (~215 px at R=120), while
the guessed filter capped a blob at 90 px tall — and the quarter-scale flood needed 18 px, more
than a small dial's arc survives. The window is now `wedgeBoxOk(W, H)` (24-340 px per side, 6 px at
quarter scale) with the dimensions from the probe, and the rim/pin proof in `finishLock` is what
rejects non-dials. Verified on a real canvas at real scale, with the game tab's frames still
suspended: a dial painted at (840,411) R=96 with the measured tones was found by `dialAnywhere()`
with **no hint** at (839,412) R=96, width 165°, and a remembered circle locked in 2 ms from a hint
740 px wrong. That is the failure mode from the review, removed by measurement rather than by hope.

**One unparsed card corrupted the next catch.** `parseCatch` read everything since `F.txtAt`, and the
cursor only moved on a successful parse, so a card that failed (`noprice`, `nowords`) left its text in
the buffer: the next card's species, weight and value could all come from the old one. The cursor now
advances when a card is dismissed unparsed. The reader was also extracted (`textSince`, `parseCard`)
and now decides a pre-weight word by whether it is a tier: `Whale Shark | Epic | …` keeps Epic as the
rarity, `Lobster | Impressive | 3.36kg` keeps Impressive as the quality. `MONEY` accepts decimals.

**The per-press metric was one this file already withdrew.** `closeDial` scored `hit` when the dial
ended within 1.5 s of the last press, which only the finishing press can do. Presses are now scored
by the observable the re-arm gate already used: `pressOutcome` returns accepted when the game spawns
a new triangle (thickness jump, delta jump beyond the rotation, or two blink frames), rejected when
the same triangle survives 250 ms. `sweepReport` reports accepted/rejected/acceptRate per bias, and
`accuracy.pressAcceptRate` is the number to read. The dial verdict stays in `outcomes` for diagnosis.

**`blobs()` had reintroduced the allocation the perf pass removed.** `spx()` built a 4-element array
per pixel and the flood fill built another per visited pixel — ~108k arrays per whole-surface scan at
1680×1031. The pass is now `floodComponents(w, h, d, match, minPx, seen)`, pure and tested on a
hand-built image, with index reads and one shared scratch neighbour array.

**The cast-retry ladder was called for effect and ignored.** The stall path has no bubble
coordinates, so it now sends only the keybind and says so; the ladder lives in the bubble branch,
where a prompt exists. The test that "covered" the old call certified a no-op and now guards the
honest behaviour.

**The server-free install lost its daily cap on every reload.** The panel guessed
`http://127.0.0.1:8731` when inlined, fetched `/sessions`, and started today at 0 when that failed;
it also bannered "session log offline" on every stop. `BASE` is now null unless the panel was served
over http, the day's minutes live in `autofish:today:v1` (same local day only), a finished session
adds to it whether or not a server exists, and a second Start in the same page re-reads it.

**Canvas pixels are now converted at the DOM boundary.** `tap()` and `zones()` mapped backing-store
coordinates straight into `elementFromPoint`/PointerEvent and the panel's exclusion rect, which is
only right at dpr 1. `cssPoint()` converts through the canvas's CSS box; at the measured dpr it is
the identity, so it cannot move a press that already worked.

The review's P3 items are untouched: the dead predicates, the `geoReasons` off-by-one frame, version
and doc drift beyond the lines above, the legacy root loader and `run.sh`'s lost executable bit.

## 2026-10-29 live run: first lock and press acceptance measured

The rebuilt core was injected into the real game tab (1117×785, two canvases, ~135 fps) for one
4.6-minute session: **6 caught, 0 lost, 33 presses (32 scored), 0 rejected**, 16 dial locks, 0
errors, 0 stalls.

- **First dial lock: 18.2 s after Start**, at (557,286) R=84, width 125°. That number is the game's
  cast→bite sequence, not the search: Start, CAST! found only by the whole-surface fallback at
  +0.03 s and tapped, three cast retries, REEL tapped at +17.7 s, dial locked at +18.0 s — **0.53 s
  after the reel tap**. The seed hint (play-area centre) happened to be within 2 px of the real dial
  at this window, so neither dial memory nor the recovery pass was needed.
- **Dial memory written:** `autofish:dial:v1` = `{cx:557, cy:286, R:84, cw:1117, ch:785}`.
- **Press acceptance 32/32 scored = 1.0**, 0 rejected, 5.2 presses per catch. Every scored press was
  actioned by the game (a new triangle spawned), matching the 5.1 presses/catch of the earlier field
  run. The one unscored press was in its 250 ms window when the session was stopped.
- The fixed CAST box (690,215,360×210) **does not contain this window's prompt** (measured at
  558,234): every one of the 11 bubble detections came from `bubble anywhere`, and every one tapped
  at rung 1. The fallback is carrying the prompt path at this size; the box is still a 1620×1031
  measurement. **Fixed**: see "The prompt box follows the live surface" below.
- 33 `cast retry` rows in 4.6 min (one per 5 s while idle, all `consumed:false` until the prompt
  returned). By design (`castRetryMs: 5000`), but it is the noisiest part of a live log.
- The tab had been running a core that reported `3.6.1` from outside this checkout; this repo's
  build reports `autofish 3.0`. The installed userscript and this source are not the same build, and
  the version strings cannot be compared — worth reconciling before the next field run.

## 2026-10-29: the prompt box follows the live surface

The CAST!/REEL! box was measured at 1620×1031 and then read as a literal rectangle, so at the
1117×785 field window the prompt at (558,234) sat 132 px left of it and every prompt was found by
the whole-surface pass instead. The box is now `promptBox(cw, ch)`, derived from the live canvas:
the measured x/y/w/h scale with the surface, with a 260×150 floor because the bubble itself does
not shrink with the window, and every result is clamped inside the canvas. Both the free gate on
the shared snapshot and the full-resolution box read take their rectangle from it.

Checked against the one measured prompt: at 1117×785 the reference point maps to (558, 273) and
the prompt was found at (558, 234) — horizontal exactly right, 39 px high but inside — while the
box is (476,164,260×160), about 6% of the surface. `bubbleAnywhere()` remains the fallback for a
camera that has moved away from the box.

**Field verification, installed userscript, 1117×785, visible window.** The same window that had
produced 11/11 `bubble anywhere` detections now produced **14 bubbles, 14 from the boxed scan and 0
from the fallback**, at (558, 232-248). Over 182 s: 8 attempts, 8 caught, **0 lost, 0 misses**, 15
dial locks all at (557,287) R=83, 34 presses with **34 accepted / 0 rejected** (acceptance 1.0),
4.9 presses per catch, ~104 fps. The eight rows in `catches.csv` carry the right species and rarity,
so the card-text fix held too. The derived prompt y (273) is 25-41 px below where the prompt actually
painted at this size, which is why the 150 px floor and the whole-surface fallback stay.

**The version label was lying.** The engine hardcoded `F.version = 'autofish 3.0'` while the
userscript header climbed to 3.6.1, so a correctly updated install still reported an old version
from `status()` and the panel. The build now stamps `F.version` from `package.json` (3.7.1 at the
time of writing) and a test fails if the two drift. Tampermonkey's own dialog confirmed the update:
`INSTALLED VERSION v3.7.0` → script `v3.7.1`, and the reloaded page reports `autofish 3.7.1`.

**Installing that fix alone was a regression.** The build in the browser was 3.6.1 from the
parallel `repo-ingest` branch, which carries work this branch never had: the local budget store, a
per-profile catch ledger, the regenerated 181-species catalogue, the hidden-stop stepper and chain
restarts, and the `__fish.perf()` probe. 3.7.1 replaced all of it, which is why the panel looked old
and thin. `d544589` is merged into this line now; the duplicate day store added here was dropped in
favour of the budget store (`autofish:today:v1` and its test are gone), and the merged build is
3.8.0 with 177 tests.

**3.8.1 brings the last branch's uncommitted work in.** `repo-ingest` still had 3.6.1 changes that had
never been committed: an inlined rim count for the coarse dial scan (31-33 ms → 8-11 ms on Gecko,
same answer) and an on-screen perf box in the panel. Both are merged. The incoming patch used
`hit >= 17`, which is the gate measured to miss a real dial; the merged scan keeps **15/20**. Both
branches now point at the same commit, 178 tests.

**Re-measured on 3.8.0 after the merge** (installed userscript, 1117×785, 140 s, ~94 fps):
**10 bubble detections, 10 from the boxed scan, 0 from `bubble anywhere`**, prompt at (558,232);
7 dials all locked at (557,287) R=83 with the first 7.6 s after Start; **21 presses, 21 accepted,
0 rejected** (acceptance 1.0); 4 caught of 4 attempts, **0 lost, 0 misses**; 4 `catch logged` rows.
The detector fixes and the merged feature batch run together, so the merge did not regress either
side.

## Measured facts

All live, at a 1522×954 viewport, dpr 1. These correct several things in `SPIKE.md`.

| Fact | Value |
|---|---|
| Game canvas | 1522×954, world only — `app.render()` shows grass, water, boat, **never the bubbles or the dial** |
| UI canvas | a **second** 1522×954 canvas, the topmost element at the dial's position |
| Reading the UI canvas | must happen inside a `requestAnimationFrame` callback — its buffer is discarded after compositing, so a read from an ordinary task returns empty |
| Scene-graph interactivity | **dead** — every node reports `eventMode: 'passive'` and an empty `_events` map, yet synthetic pointer events on the canvas still reach the game |
| CAST!/REEL! bubble | white ~108×50, centred ≈(864, 319) |
| Dial | centred ≈(863, 371) = bubble centre + ~53px down; outer radius 83–90 |
| Dial lifetime | ~15.7s unpressed, then it vanishes on its own |
| Rim | light grey: saturation ≤ 22, luminance 158–246, alpha > 60 |
| Pointer | orange, fixed at 12 o'clock, at the rim not inside it |
| Wedge | the **saturated** region; ~45–115° as measured, luminance only ~35 above the base |
| Rotation | fast and not constant — ω observed from −220°/s to +746°/s, so direction and speed must be measured per crossing, never assumed |

## The bug that cost the most time

Wedge detection started on **luminance**. Base and wedge are only ~35 luminance apart and
anti-aliasing blends them, so the detected "wedge" width wobbled between 45° and 115° and the pin
almost never read as covered — 0 presses in 15.7s of dial. Switching to saturation/hue
(`g >= r` and `g > b + 12`, which rejects both the flat base and the red-dominant pointer) is what
finally produced clean detections. Do not go back to luminance.

## Failure modes to not repeat

1. **Never click anything except a validated bubble.** An earlier detector fired 42 clicks at world
   coordinates; clicks are absorbed by the minigame but the character wandered off the chair.
2. **Never treat a single bad frame as "dial gone".** Require 3 consecutive failures — the dial
   scales in over the first ~200ms and dropped the lock on frame two.
3. **Do not trust `app.render()` for UI.** It renders the world and silently omits the minigame.
4. **Do not read the UI canvas outside rAF.** It comes back empty, which looks identical to
   "no dial", and cost hours of false negatives.
5. **A drag handle that captures the pointer kills the buttons inside it.** The panel header is both
   the drag handle and the home of the collapse button; `host.setPointerCapture(pointerId)` retargets
   the later `pointerup` to the host, so the browser computes the `click` against the host and the
   button's own handler never runs. The button looks alive and does nothing (reported live
   2026-10-28, "I can't collapse the window"). `startDrag` now bails out when the pointerdown target
   is a `button` (panel.js), before the capture. Same shape of bug would hit any future header
   control, so the guard is on the drag handler, not on the one button.

## Next step

**First, the Space question.** `spacetest.js` (a local scratch file, never committed) is the experiment: one key target per dial
(`window` → `document` → `body` → `canvas` → pointer control), pressing only at a ≥25° margin.
A dial always dies at ~15.7s on its own, so a press the game receives must end it early; the
pointer control proves whether the timing path itself works. Read `__spacetest.status().dials`,
stop with `__spacetest.stop()`.

Then:

1. Put a dial on screen and run `__fish.calibrate()`. It prints the exact RGB values and their
   angular extent at 0.4/0.5/0.62/0.74/0.86R.
2. Set `GRN` in `autofish.js` to the printed wedge colour, then confirm `covers` becomes true for
   a third of every rotation instead of 3 frames in 900.
3. Then answer the Space question with one clean test: play a dial to completion with presses and
   check whether the dial ends **earlier than 15.7s** or a coin total changes. Early end or coins
   up ⇒ Space works. Neither ⇒ dispatch Space to `document` and the canvas before concluding it is
   ignored, and fall back to `pressWith: 'pointer'`.

## Risk

Automation is almost certainly against lofi.town's rules and ban risk sits with the account. This
does client-side input only: no packet tampering, no memory editing, no fingerprint evasion, no
hidden-tab operation. It refuses to run while the tab is not visible precisely because pressing
into a frozen game is pure risk.
## 2026-10-29 a logged fish that looked lost, and a budget that reset itself

Four reports from a two-account, two-browser setup. Three were reproducible from the source alone.

**The rarity strip read all zeros while catches were being logged.** The Zen account's last-catch
line was `Tubenose Poacher · 0.49kg · 01:28 am` - no tier, which is exactly what `renderLog()`
prints whenever the tier is `Unknown`. The card printed no rarity (common fish do not), and
`Tubenose Poacher` was not in the 135-species catalogue, so `describeCatch()` returned `Unknown`.
The bundle had moved its seasonal fish into a second table, built through a helper that the
literal-object scan could not see. The ledger *was* writing the catch; the strip has eight cells and
`Unknown` had none, so a working log looked like a broken one. The last-catch line updating while all eight cells sat at 0
is the tell: both are written by the same `addToLog()` call.

The fix is small on purpose: a ninth `UNK` cell that only takes space when it has fish, an honest
`rarity unknown` in the last-catch line, and an `unknown` map in the ledger so the missing species
become a worklist instead of a silent pile. The catalogue was regenerated from the live bundle in
the same change: the seasonal fish are built through a helper (`n("Tubenose Poacher","Uncommon",.1,1)`)
and their gold comes from the bundle's own per-tier map, so the generator now reads both shapes.
181 species (135 base + 46 seasonal); Tubenose Poacher resolves to Uncommon (0.1-1 kg, 20 gold).

**"Sometimes it stops" is the 120-second hidden threshold.** A hidden page pauses at 5 s and *stops*
the session at 120 s (`HIDDEN_STOP_MS`), then cooldown, then idle. Sessions never chain, so a run
survives being away for under two minutes and dies if you are away longer. `Stop when hidden` is a
2-60 minute stepper, and `Auto-start next run` (off by default) restarts after the cooldown while
the window is open, the cap is unspent and the page is visible.

**The daily cap was server-only.** `loadToday()` set today's minutes to 0 on any fetch failure, and
`savePrefs()` never stored `todayMs` or `cooldownUntil`, so without fishserve a reload zeroed the
cap *and* bypassed the cooldown; with it, the two browsers each had their own view. The budget now
lives in `autofish:budget:v1`, flushed every 10 s and on every stop, merged with the server by
`max()` on mount, and rolled over at midnight. `stopSession()` folds the session into `todayMs`, so
a second session counts against what the first one spent instead of forgetting it.

**The ledger was keyed by origin, not account.** Two accounts in one browser shared one strip. The
key is now `autofish:log:v1:<profile>`, the pre-profile key migrates to `default` on first load, and
the panel has a profile picker plus `__fish.logProfile()`.

Verification: `node --test` = 137 pass / 0 fail, including new guards for the fold, chaining, the
hidden threshold, the unknown-species path, the seasonal catalogue rows and the budget merge.
`dist/autofish.user.js` rebuilt (182,477 bytes).

**Not fixed here: the Zen lag.** It needs a measurement from that machine, so the build ships
`__fish.perf()` (frame p50/p95 plus per-detector ms/s and share of wall time) rather than a guessed
throttle. A covered
window is `hidden` on both Chromium and Gecko; the README records the one occlusion setting that
helps and the cases that cannot be helped.

## 2026-10-29 the same dial search in a second browser: 38.8 ms, still a third of the thread

The Neo tab (Chromium, same Windows host) was running a build from before `perf()` existed - no
`__fish.perf`, 156 catches on the clock - so it could not be reloaded for a measurement. Attribution
came from wrapping the four detectors in place for 20 s and restoring them before the call returned;
that wrapper is now [scripts/perf-window.js](scripts/perf-window.js), the console path for any build
that predates the probe.

| Detector | Calls/s | ms/call | ms/s | Share |
|---|---|---|---|---|
| `findBubble` | 93.1 | 0.18 | 17 | 0.02 |
| `findCatch` | 93.1 | 0.26 | 24 | 0.02 |
| `lockDial` | 8.0 | **38.8** | **310** | **0.31** |

95.6 fps, p50 7.0 ms, p95 34.9 ms, worst 97.4 ms, `stats.errors` 0. `findBubble`'s 93 calls/s is the
rAF rate, so this loop runs one pass per frame, not on a timer.

The answer to "tune the scan throttles" is in the two cheap rows: 0.02 each, 41 ms a second between
them. There is nothing there to tune, and throttling them would trade correctness for noise. The dial
search is still 31% of the main thread on a machine that is twice as fast at it as the earlier tab
(38.8 ms against 83.3 ms) - every one of those 8 calls a second lands as a 35-97 ms frame, which is
what "feels laggy" looks like in a gap series. The fixed build's 4.2 ms is the only number that
changes it.

Not measured: the fixed build in Neo. Its dial path is the one already measured at 4.2 ms, and
reloading away a live 156-catch session to prove it would cost the run. The after-number on the
machine that reports the lag still needs one paste of the script above in that tab.

## 2026-10-29 the build now says which build it is

Two browsers, one userscript, and the same `@version 3.5.0` across a dozen landed changes: the Neo
tab was running code from before `perf()` existed and there was no way to tell from the panel.
`__fish.version` was a hand-typed `'autofish 3.0'` that had tracked nothing for several releases, so
the one field that could have answered the question was actively misleading.

The build now stamps `package.json`'s version into the core (`stamp()` asserts the placeholder
occurs exactly once, so a rename cannot silently ship `dev`), the panel head prints `v3.6.0` next to
the title, and `F.report()` carries the same string. `v3.6.0` is the first release number that covers
the dial-search fix, the shared snapshot, the local budget and the profile-keyed ledger - so the
number in a header now distinguishes a stale tab from a fixed one without a console inspection.

## 2026-10-29 the rest of `lockDial` on Zen: 33 ms -> 9 ms by removing the helper call

The Zen tab (Gecko) was on 3.6.0 and `__fish.perf()` put `lockDial` at **37.58 ms a call, 6.5 times
a second, 24.6% of the main thread** - the biggest line in the report, ahead of `sample` (11.2%),
`snapshot` (9.3%), `findCatch` (5.8%) and `findBubble` (4.9%). fps was 64.9, p50 12, p95 52, worst 70.

What the split actually was, measured in that page:

| Probe | Result |
|---|---|
| 240x240 readback alone, inside rAF, canvas animating | **8 ms** |
| the same read from an idle tick, canvas paused | 8.6 ms |
| read at 240, 120, 64 and 32 px | 8.6 / 7.4 / 7.6 / 7.1 ms - **flat, not area** |
| `rimMask` over the 240x240 buffer | 0.38 ms |
| the 99,000-sample search, inlined | 0.75 ms |
| the 99,000-sample search, through `rimHits` | ~22 ms of a 33 ms call |
| `lockDial` whole, inside rAF | 31-33 ms |

So the search arithmetic was never the cost on Gecko: 4,950 calls to `rimHits`, each counting 20
samples, cost more than the samples themselves. Deferring the read past the frame changed nothing
(30-33 ms either way), and shrinking the read changed nothing (flat cost), which ruled out both the
obvious ideas before any code was written.

**What changed.** The coarse scan in `F.lockDial` is inlined over the mask - same centres (15x15,
step 3), same radii (78..120, step 2), same 20 rim directions, same `hit >= 17` and same first-max
tie-break - so the geometry and the answer are unchanged. The 17-call refinement still uses
`rimHits`. `tests/perf.test.js` now pins the inline count and the 40-sample refinement instead of the
old per-circle helper call.

**Measured, same frame, same hint, both returning null:**

| | Calls | `lockDial` |
|---|---|---|
| 3.6.0, helper per circle | 4 | 31-33 ms |
| 3.6.1, inlined | 4 | **8-11 ms** |

That is the micro-benchmark on the live tab, not a reading of the loop. `node --test` is 140 pass.

### The end-to-end reading, and why the panel now carries it

A reading needs a console, and the Zen tab takes no synthetic keystrokes, so 3.6.1 also puts the
report on the panel: `fps / p50 / p95 / worst` above each detector's share of wall time in ms per
second, refreshed on the panel tick, with the full `__fish.perf()` JSON one click away. Both browsers
were then reinstalled from the build and reloaded (`__fish.version` and the panel head both read
`3.6.1`).

Zen (Gecko), 3.6.1, running and in front, ~20 s window:

| | 3.6.0, before the inline | 3.6.1, after |
|---|---|---|
| fps | 64.9 | 55.6 (66.9-72.7 in a second window) |
| p50 / p95 / worst | 12 / 52 / 70 ms | 15 / 46 / 78 ms |
| `lockDial` | 37.58 ms/call x 6.5/s = **24.6%** | **259.9 ms/s = 26.0%** |
| `snapshot` | 9.3% | 105.4 ms/s = 10.5% |
| `findBubble` | 4.9% | 54.5 ms/s = 5.5% (contains its snapshot) |
| `findCatch` | 5.8% | 76.4 ms/s = 7.6% |

The share did **not** fall. The expanded report, same session (`frames` 6864, `uptimeMs` 115141):

```
"lockDial": { "callsPerSec": 6.3, "msPerCall": 43.74, "msPerSec": 274.7, "share": 0.275 }
"snapshot": { "callsPerSec": 25.1, "msPerCall": 4.21, "msPerSec": 105.8, "share": 0.106 }
"findBubble": { "callsPerSec": 59.5, "msPerCall": 0.77, "msPerSec": 46, "share": 0.046 }
```

So the call rate did not rise (6.3/s against 6.5/s) and the per-call cost did not fall: **43.74 ms
against 37.58 ms on 3.6.0**. The 24.6% -> 7% projection is withdrawn; the end-to-end number after
the fix is 27.5%, i.e. slightly worse than the thing it was meant to fix.

That is the useful part of this reading: **the cost is not in the search.** By the in-page probe the
whole scan is `rimMask` 0.38 ms + inlined search 0.75 ms, about 1.1 ms of a 43.74 ms call, and the
240x240 readback was measured flat at 7-9 ms. Roughly 34 ms a call is therefore unaccounted for by
the parts that were measured, which is why the probe and the live loop disagree.

### Answered: the coarse scan owns the call, and it runs 20x slower in place

3.8.2 times the five phases inside `lockDial` itself (`perf().lockPhases`: memo / grab / mask /
scan / refine), so the parts are measured by the same clock that reports the total. Live Chromium,
3.8.2, 1117x785, 180 s, 8 catches attempted and 4 caught (`pressAcceptRate` 1.0, 0 lost), 104.5 fps,
frame p50 7 ms:

| phase | ms/call | share of `lockDial` |
|---|---|---|
| memo (remembered circle) | 2.49 | 7.1% (8 hits in 1,242 tries) |
| grab (240x240 readback) | 1.97 | 5.6% |
| mask (`rimMask`) | 0.17 | 0.5% |
| **coarse scan** | **30.28** | **86.5%** |
| refine (`finishLock`) | 0.10 | 0.3% (only runs when a dial is found) |

Total `lockDial` 35.02 ms a call at 6.9 calls/s, i.e. 241 ms/s = 24.1% of wall clock. So the missing
34 ms was the scan all along, and the earlier "0.75 ms" figure described the loop running somewhere
else, not the live call.

**The scan is slow because it is unoptimised in place, not because it does more work.** The same
loop, same 4,950 circles and 99,000 samples, over a 240x240 mask:

- as its own small function: **1.4 ms**; padded with 100 / 400 / 1,200 extra statements to rule out
  function size: 2.2-4.0 ms, so size is not the cause;
- as `F.lockDial` in the live tab: **32-36 ms**, single calls and in a burst of ten alike, and 100 ms
  at `span` 40 (about 4x the circles), so it scales with the work but at ~20x the cost per sample.
- a 20 s CPU profile agrees it is not attributable time: `getImageData` 27.1%, `lockDial` self-time
  8.9% (about 13 ms a call) against the 35 ms the wall clock reports - the loop is running far below
  its optimised cost and the profiler does not put the difference in JavaScript.

The next step was therefore **structural, not a rate cap**: lift the scan out of `lockDial` into its
own small function (the way `finishLock` already is) and re-measure the same phases. Capping the call
rate stays rejected - the 120 s shadow count above found dials the gate would have missed.

#### 3.8.3-3.8.5: the scan extracted, and still 30 ms (negative result)

`coarseScan` is its own function now; `lockDial` only grabs, masks, calls it and refines. Behaviour
and the 15/20 gate are unchanged, 179 tests. Live 3.8.3, same window, 180 s: scan **30.26 ms** a
call, `lockDial` 35.09 at 6.6/s = 23.1% - identical to 3.8.2's 30.28. **The extraction did not fix
anything.** What it did do is rule the loop out as the problem, one experiment at a time:

- the loop's own cost: the *same source*, eval'd fresh in the same page, is **2.26 ms**;
- the shipped instance with a *synthetic* 240x240 mask (3.8.4 exposed it for one build): **29 ms**,
  so the input is not the difference either - and 120 back-to-back calls never warm it up
  (30.3, 31.7, 32.3, 28.0 ms across four chunks of 20/20/40/40);
- function size: a bench function padded to 1,200 statements stays at 2.2-4.0 ms;
- closure-scope size: a function closing over 10 / 200 / 600 / 1,200 / 2,000 locals: 1.7-2.3 ms;
- a large injected `<script>`: 60 helpers plus tens of KB of padding in one IIFE, 1.7 ms at every size.

So the same code, page and buffer size differed by 13-20x, and the difference travelled with the
*instance* that lives in the installed userscript rather than with its inputs.

#### 3.8.6: compiled standalone, and it is fixed

The scan is now compiled at startup with `new Function("return (" + coarseScan.toString() + ")")()` -
same source, fresh small scope, no closure at all (the direction tables became parameters for this
reason). If a CSP refuses eval the call throws, the literal function is used and `perf().scanCompiled`
reports `false`. Same window, same 180 s protocol, 3.8.6 live with `scanCompiled: true`:

| | 3.8.5 | 3.8.6 |
|---|---|---|
| coarse scan | 30.26 ms/call | **0.95 ms/call** |
| `lockDial` | 35.09 ms/call = 23.1% | **5.91 ms/call = 4.2%** |
| fps | 104.5 | **134.9** |
| frame p95 | 35.5 ms | **9.6-10.8 ms** |

So the hypothesis held: the function was being kept out of optimised code by its compilation
context, and 0.95 ms is at the same 2.3 ms-or-better scale as the fresh eval, in a page doing more
frames per second. Fishing is unaffected - 1 caught, 8 presses, `pressAcceptRate` 1.0, 0 lost - and
no detector threshold, gate or scan rate was touched to get there.

**Long-run confirmation** (3.8.6, same window, one continuous session, bot running, sampled every
60 s, `scanCompiled: true` throughout):

| minute | caught / attempts | presses | acceptance | lost | fps | p95 | scan | `lockDial` |
|---|---|---|---|---|---|---|---|---|
| 1 | 5 / 5 | 25 | 1.0 | 0 | 139.0 | 9.3 | 0.98 | 6.20 |
| 2 | 7 / 7 | 36 | 1.0 | 0 | 133.0 | 11.3 | 0.99 | 6.25 |
| 3 | 9 / 9 | 46 | 1.0 | 0 | 132.0 | 10.9 | 0.99 | 6.24 |
| 4 | 9 / 10 | 52 | 1.0 | 1 | 135.5 | 10.1 | 0.99 | 6.21 |
| 5 | 10 / 11 | 57 | 1.0 | 1 | 139.0 | 9.2 | 0.99 | 6.15 |
| 6 | **12 / 13** | 67 | 1.0 | 1 | 132.8 | 11.0 | 1.00 | 6.21 |

12 caught of 13 attempts (92%), 5.6 presses a catch, `pressAcceptRate` 1.0 the whole way, 1 lost.
fps stayed 132-139 with p95 9-11 ms, and the scan never left 0.98-1.00 ms across 3,388 `lockDial`
calls (`lockDial` 4.1% of wall clock). Dial detection is therefore not just still working but
unchanged in rate - the memo hits 28 of 3,388 calls (0.8%), the same as the 0.6% measured before the
change, so the scan is finding the same dials it did at 30 ms.

#### 3.8.7: the remembered circle stops paying a readback it almost never uses

With the scan fixed the phase split inverted: memo 2.84 ms (43.8%), grab 2.21 ms (34.1%), scan
1.04 ms (16.0%). The memo is the `sample()` readback of the last locked circle, and `step()` asks
for a dial 4-6 times a second when there is nothing on screen - so it paid a full readback on 99.2%
of calls to answer 38 times in 4,611. A miss is also wasted work, because the search below repeats
the same read.

It is now tried at most once per `MEMO_EVERY_MS` (500 ms), and the report counts the skips
(`lockPhases.memo.skipped`). Controlled A/B in one page state, same synthetic remembered circle,
40 calls each:

| | `lockDial` | memo | scan |
|---|---|---|---|
| every call tries the memo (3.8.6) | 5.94 ms | 2.64 | 0.93 |
| gated at 500 ms (3.8.7) | **3.71 ms** | 0.00 | 1.02 |
| gated again | 3.82 ms | 0.06 | 1.04 |

About 2.2 ms off every dial check, and the phase split now reads grab-first as it should.

**Not yet validated in a live fishing session.** After the install reload the character came back
standing (`needsSeat: true`, 45 cast retries, none consumed), so no dial appeared and no reel was
run - the only numbers above are the controlled A/B. The risk is bounded by construction: a memo hit
returns the circle the search would have found anyway, and the case the memo actually protects - a
wrong hint - is still recovered within one gate interval. It still needs one seated session to say
so with a measurement rather than an argument.

Also note the memo: 8 hits in 1,242 calls (0.6%). The remembered circle almost never answers,
because the dial only exists while reeling, so it costs a full `sample()` on 93% of calls for a 7%
chance of skipping the scan. It is cheap enough to keep, but it is not the fast path it looks like.

Neo (Chromium) could not be read: its tab sat behind a full-screen video, and a covered tab is
throttled to about 1 fps by the compositor, so its `perf()` only describes the occlusion (14.8 fps,
p95 1002 ms, every detector near 0.0 ms/s). A covered tab is not a valid frame budget.

**Not the fix, checked and rejected.** Gating the scan on time since the last press looked like the
cheaper answer (a dial follows a press). A 120 s shadow count of the real calls: 791 scans, 4 dials
found, and one of those found **more than 20 s after the last press** - so the premise is false in
live play and the gate would have missed a dial. Left the check rate at `dialCheckMs` 150.

#### Re-confirmed after the 3.8.7 rollback (2026-10-30)

3.8.7 rate-limited the remembered-circle readback and was reverted the same day: it had only ever been
measured in a controlled A/B on one page state, and after its install reload the character was standing,
so no dial appeared and the release shipped unproven. The repo and the browser are back on 3.8.6. This
run answers the question that revert left open - does the released 3.8.6 still fish, and does it still
hit - in a real seated session rather than a synthetic one.

Chromium, 1117x785, 3.8.6 (`scanCompiled: true`), sampler inside the page every 60 s, 7 minutes:

| minute | caught / attempts | presses | acceptance | lost | fps | p95 | scan | `lockDial` |
|---|---|---|---|---|---|---|---|---|
| 1 | 2 / 2 | 11 | 1.0 | 0 | 137.2 | 9.3 | 0.89 | 5.84 |
| 2 | 1 / 1 | 5 | 1.0 | 0 | 136.1 | 9.9 | 0.89 | 5.82 |
| 3 | 1 / 1 | 12 | 1.0 | 0 | 123.1 | 9.6 | 0.89 | 5.73 |
| 4 | 1 / 2 | 5 | 1.0 | 1 | 138.9 | 8.6 | 0.88 | 5.68 |
| 5 | 0 / 0 | 0 | 1.0 | 0 | 135.4 | 10.6 | 0.89 | 5.66 |
| 6 | 3 / 3 | 16 | 1.0 | 0 | 136.9 | 9.7 | 0.89 | 5.68 |
| 7 | 0 / 0 | 0 | 1.0 | 0 | 139.2 | 9.2 | 0.89 | 5.69 |

8 caught of 9 attempts (89%), 49 presses (6.1 a catch), `pressAcceptRate` 1.0 with 89 accepted and 0
rejected presses, 1 lost. fps 123-139 with p95 8.6-10.6 ms, one 279 ms worst frame in the third minute.
`lockDial` 5.66-5.85 ms and the scan 0.88-0.90 ms across the run, memo hits 33 of 4,899 calls (0.7%).

Against the 3.8.6 signature run in the section above (12/13 = 92%, 67 presses, 5.6 a catch, acceptance
1.0, scan 0.99-1.00, `lockDial` 6.15-6.25) this is the same version behaving the same way: one fewer
catch in one fewer attempt, four more presses, and the scan marginally cheaper. Nothing regressed by
going back, so 3.8.6 stays the shipped release.

Two details worth keeping:

- **The seat flag can trip mid-run without ending it.** Minutes 5 and 7 sampled `needsSeat: true` while
  `running` stayed true - a 45 s gap with no prompt, dial or press tripped the watchdog, and the next
  cast cleared it (cast retries rose from 42 to 104 over the run, so the retry ladder was working the
  whole time rather than the game having gone quiet). The panel pauses the clock for those gaps; the
  fishing itself resumed.
- **The memo is the least useful readback in the call.** 33 hits in 4,899 calls (0.7%) for 2.66-2.77 ms
  of a 5.68 ms `lockDial`, i.e. the search is the cheap part and the remembered circle is what is left.
  That is the case 3.8.7 tried to make with a gate; it stays unlanded until a gate is measured seated.

#### 3.8.7 landed on evidence: the gate measured while fishing (2026-10-30)

The gate shipped once on a controlled A/B alone and was reverted the same day, because its install
reload left the character standing and no dial ever appeared. It is now re-landed (revert of the
revert) and measured in a session that was actually landing fish.

**Fishing is unchanged.** Session totals, 3.8.7, Chromium at 1117x785, `scanCompiled: true`,
`memo.skipped` reporting:

| | 3.8.6 (the validated release) | 3.8.7 (this session) |
|---|---|---|
| caught / attempts | 8 / 9 (89%) | **14 / 15 (93%)** |
| presses a catch | 6.1 | **5.6** |
| `pressAcceptRate` | 1.0, 0 rejected | **1.0, 0 rejected** |
| lost | 1 | 1 |
| fps | 123-139 | 111 |

Presses-per-catch matching 5.6 is the number that matters: a gate that delayed the remembered circle
past a reeling dial would show up as extra presses or rejected presses, and neither appeared (184
accepted, 0 rejected by the end of the session).

**The gate's own cost, as a 192 s delta window** on the same page (cumulative counters differenced so
the throttled stretch below is excluded), 5.95 `lockDial` calls a second:

| phase | 3.8.7, ms a call | 3.8.6, ms a call |
|---|---|---|
| memo | **1.06** | 2.66-2.77 |
| grab | 4.13 | 1.83 |
| mask | 0.46 | 0.44 |
| scan | 1.54 | 0.89 |
| refine | 0.32 | 0.28 |
| `lockDial` | 7.51 | 5.66-5.85 |

The gate skipped **76.3% of calls** (873 of 1,144). A memo attempt still costs 4.48 ms in this state, so
each skipped call avoids 4.48 ms: **3.42 ms a call, ~20 ms/s of main thread**. Ungated, the same window
would have spent 4.48 ms on every call and `lockDial` would have been 10.93 ms rather than 7.51.

**Do not read the absolute 7.51 against 3.8.6's 5.7 as a regression.** `grab` - a phase the gate cannot
touch - doubled from 1.83 to 4.13 ms, and `scan` from 0.89 to 1.54, because the browser window was not
focused: the page ran at 40 fps with 60-75 ms p95 frames, and a GPU readback queued behind the
compositor costs more there. `Emulation.setFocusEmulationEnabled` restored it to 111 fps for the
measured window, but the readback never returned to the 1.83 ms of the earlier run, so the fair claim
is the within-session one above: the gate's 3.5 ms a call, measured directly, not the absolute total.

**Decision:** keep. Catches, presses a catch and acceptance all match the validated 3.8.6 build while
the readback the gate targets fell by 73%, so 3.8.7 stays the shipped release.

#### 3.8.8: the memo now needs a dial on screen, and it earns nothing (2026-10-30)

3.8.7 stopped the memo from reading on every call, but it still spent one readback every 500 ms
between catches - to prove that a remembered circle is not a dial any more. 3.8.8 adds the other half
of the condition: an attempt also needs a dial to have been locked inside `MEMO_RECENT_MS` (2000 ms).
The skip reason is counted separately as `lockPhases.memo.cold`, so the two gates are visible apart.

Measured as one 399.6 s delta window (cumulative counters differenced, the method that survived the
unfocused-window episode last round), 136.8 fps, p95 9.5 ms, 6.68 `lockDial` calls a second:

| | 3.8.6 | 3.8.7 | **3.8.8** |
|---|---|---|---|
| memo attempts | every call | every 500 ms | **8 of 2,668 calls** |
| memo, ms a call | 2.66-2.77 | 1.06 | **0.008** |
| grab | 1.83 | 4.13 | 3.15 |
| scan | 0.89 | 1.54 | 1.21 |
| mask | 0.44 | 0.46 | 0.31 |
| refine | 0.28 | 0.32 | 0.16 |
| `lockDial` | 5.66-5.85 | 7.51 | 4.84 |
| caught / attempts | 8 / 9 | 14 / 15 | **11 / 11** |
| presses a catch | 6.1 | 5.6 | **5.1** |
| acceptance | 1.0 | 1.0 | **1.0, 78 accepted / 0 rejected** |
| lost | 1 | 1 | **0** |

The memo answered 3 of its 8 attempts. Across 2,668 calls it cost 22.2 ms in total: it is now a
rounding error rather than a phase. Everything else in the call fell with it, so this is not the
"faster but fewer fish" case the keep rule was written to catch - 11 attempts, 11 catches, no losses,
no rejected presses.

`grab` still differs between sessions (1.83 / 4.13 / 3.15 ms), which is why the absolute `lockDial`
column is read within a session rather than across them; the number that is directly comparable is
the memo's own, and it went from 2.7 ms to 0.008 ms a call over three releases.

**Decision:** keep. 3.8.8 is the shipped release.

One caveat for whoever reads this next: with a 2 s window the memo is effectively retired during
normal fishing, so it now only helps immediately after a dial is found. That is where it was ever
useful - but if a future game update makes the dial jump between presses, this is the first thing to
loosen, and `memo.cold` will show it.

#### 3.8.8 over a long session: 103 catches, and the retired memo still costs nothing (2026-10-30)

The 399.6 s window proved the gate cheap. It did not prove it *safe*: a memo that answers with a stale
circle would show up not as milliseconds but as mis-pressed dials and lost fish, and 11 attempts cannot
separate that from ordinary luck. This run is the safety half - one continuous seated session with the
attempt recorder installed at the start, so every verdict, band and loss reason is logged as it closes.

75.2 minutes of active fishing, 76 one-minute samples, 139.8 fps median (10th percentile 134), p95
8.05 ms median, no hidden or stalled sample, `scanCompiled: true`, version 3.8.8:

| | 3.8.6 | 3.8.7 | 3.8.8 (short) | **3.8.8 (this run)** |
|---|---|---|---|---|
| caught / attempts | 8 / 9 | 14 / 15 | 11 / 11 | **103 / 112 (92.0%)** |
| presses a catch | 6.1 | 5.6 | 5.1 | **5.84** |
| acceptance | 1.0 | 1.0 | 1.0 | **1.0, minimum sample 1.0** |
| rejected presses | 0 | 0 | 0 | **0 of 602** |
| lost | 1 | 1 | 0 | **9** |
| dials closed / hit | - | - | - | **218 / 217 (99.54%)** |

Every one of the nine losses closed as `cast prompt` - the fish left before the cast landed - and none
as a dial verdict: 7 in the fast band (99 attempts), 1 in blur (12), and the single slow-band attempt.
The catch rate lands between 3.8.6's 89% and 3.8.7's 93%, and presses a catch is inside the 5.1-6.1
spread those three sessions showed, so nothing about the gate moved the fishing.

This is the test that matters for a stale memo: 602 presses over 218 dials produced **zero rejected
presses** and **one missed dial**. A remembered circle older than the dial on screen would send a press
to the old ring, which the game answers by ignoring the press - `pressRejected` - and the bot would have
to relock at a new spot. Neither happened, and the one miss never reached a press.

The memo's own numbers, differenced over the window (30,190 `lockDial` calls, 6.8 a second):

| | value |
|---|---|
| attempts | 30,190 |
| hits | 33 (0.11%) |
| skipped | 30,065 (99.6%), of which 29,834 cold |
| total time | 252.1 ms |
| **per call** | **0.008 ms** |
| hits inside an attempt | 25 of 33 |

So the gate fired 33 times in 75 minutes of real fishing, and 99.6% of calls never touched it. Per-call
medians for the rest of the call, same window: `grab` 2.42, `scan` 0.86, `mask` 0.18, `refine` 0.11,
`lockDial` 3.59. For scale, at 3.8.6's 2.7 ms a call the memo alone would have cost about 81 seconds of
main thread in this window; it cost a quarter of one second.

**Truncation, stated plainly.** The run was written to stop at 200 catches or 2.5 hours. It stopped at
103 catches after 75 minutes because the character lost the seat mid-run - the event log ends in ~845
`cast retry ... consumed: false`, which is the unseated ladder retrying a cast prompt that the game only
emits from the sit path - and the session's own `maxMinutes` cap then closed it out. A second stretch was
started and immediately reported `needsSeat` again, so it could not continue without the character being
sat, and the bot was left paused. 112 attempts is a real sample and answers the safety question; 200
would have been better and is still open if a longer seated session is wanted.

**Decision:** keep 3.8.8 unchanged. No code moved for this run.

## 2026-11-02 audit pass: the field reports, checked against the code

A user ran 3.8.11 for several days on BrowserOS Neo and reported seven things. Each is mapped to
the code and to the change that addresses it; the ones that remain measurements rather than fixes
are named at the end.

**1. Volcanic fish all said Unknown.** Real catalogue bug, not a game label. The embedded table was
from an older bundle and its extractor only read the literal `{name,rarityTier,...}` rows; the
current bundle builds the seasonal and Volcanic half through a size-based helper. Regenerating from
the live chunks gives **232 species**, including all **51 Volcanic** fish. `scripts/gen-catalogue.js`
now reads both shapes and merges them, `tests/catchlog.test.js` asserts the Volcanic names, and a
second parser bug was fixed at the same time: `Moʻo`, `A Penguin?` and `Mermaid?` contain Unicode or
punctuation the old `WORD` matcher rejected, so those cards parsed as a species named from the next
line (usually `Legendary`). `tests/cardtext.test.js` covers each shape.

**2. Every interruption cost the cooldown.** The core reducer already had a pause; the panel only
exposed Stop. A session with no clock window and no explicit Stop had no way to hold. The panel now
has **Pause/Resume** as the primary action while a run is alive and **Stop** as a separate secondary
action. Pause credits the elapsed time, starts no cooldown, sends no session row and cannot be
auto-resumed by a visibility/seat tick; Resume continues the same remaining session. Stop keeps the
cooldown. A live cooldown also offers **Start now** with a confirmation because it is self-imposed.

**3. Daily-cap and window stops were also entering cooldown.** They are schedule boundaries, not
rests, so they now go straight to `idle` with the reason shown. That means a window close at 23:00 no
longer makes 23:00-23:30 unreachable when the next window opens at 21:00 the following day, and a
spent cap does not add a 30-minute wait before the next day's first start.

**4. The history was invisible after 24 hours.** It was persisted all along: `autofish:log:v1:<profile>`
keeps per-species totals, 60 day buckets and all-time tier totals; the panel only rendered all-time
by-rarity and the last catch. It now shows `all / today / shiny / golden`, the kept-day count, and a
strip toggle between all-time and today. Day buckets now carry per-day shiny/golden counts, so "how
many legendaries or shinies today" is answerable without reading the console. A `↺` control clears the
current profile's catch history after a confirmation (the profile itself is not deleted).

**5. "Why cap fish?"** It is not a fish cap. `dailyCapMs` is a limit on **fishing time**; the label
is now **Daily time cap**, the tooltip says so, and the range reaches 24 h. The cap exists to stop an
abandoned tab from fishing for days, not to limit how many fish a player may land.

**6. "− / + is a hassle."** All four minute fields are text inputs now: `90`, `90 min`, `1h 30` and
`1:30` all parse, clamp to the same `keyConf` range the steppers use, and restore the field on junk.
The two clock-window fields accept `HH:MM` (single-digit hour/minute is fine) and reject an invalid
time instead of silently turning it into midnight. The steppers still work and hold-to-accelerate.

**7. Rare/secret dials sometimes spin and miss.** The honesty limit: a lost fish never prints a card,
so its rarity is unknown. What can be measured is the dial itself, and each attempt now records its
average width. `__fish.accuracy()` reports attempts/catches per speed band, per **width band**
(`narrow <60°`, `mid <100°`, `wide <140°`, `full`), and per **caught** rarity; `__fish.status().accuracy.byWidth`
feeds the panel's `acc` line. `__fish.calibration()` returns the live `leadMs/marginDeg/midDeg` knobs,
the press acceptance rate and those bands; `__fish.tune({ marginDeg: 5 })` applies numeric knobs to the
live run. This is a measurement surface, not an automatic retune: changing the timing without five
narrow-band attempts would be a guess. The panel's perf block now prints the attempt rate and narrow
slice, and its click dumps `perf + accuracy + calibration`.

**Also fixed in the same pass.** The reload-resume path required a clock window to be on, so it never
fired for the common no-window setup; it is now an explicit **Resume after reload** toggle and a
reload does not turn a user-held pause into a running session. The core's catch POST no longer
hardcodes `http://127.0.0.1:8731/catch`: a userscript with no server was firing a failed request on
every catch. It is opt-in via **Send catches to CSV** or `__fish.start({ logUrl })`. Budget and cooldown are
now keyed by profile, and profile switching is idle-only; the old `default` budget key is preserved.

**What is deliberately still open.** (a) The width/rarity reports need a real seated sample before
timing is changed; no claim is made that narrow dials are the cause. (b) A hidden/seat/no-catch stop
still enters the cooldown; only the schedule boundaries were exempted. (c) `sessions.csv` has no
profile column, so only the `default` profile mirrors sessions to the server and non-default profiles
are local-only. (d) A paused session is ended by a reload rather than restored; the reload message
says so. (e) The reset clears the current profile's catches, not the profile name or its budget.**Verification.** `node --test` = **201 passing** after rebuilding `dist/`; the focused suites cover
the 232-row catalogue, Unicode/punctuation cards, pause/resume vs cooldown, typed-field parsing,
per-profile budgets, day shiny/golden, width bands, and the opt-in network paths. No live fishing run
was made for this audit pass, so the remaining accuracy questions are measured in the field, not
asserted here.

### 3.9.1: the field run found the real Unknown cause

The 3.9.0 field run in BrowserOS Neo (36 attempts, 34 caught) still wrote **11 of those 34** as
`Unknown`, and the captured card text says why:

| draws on the card | 3.9.0 read | species |
|---|---|---|
| `Yellowstripe`, `Goatfish`, `0.24kg`, `Decent`, `$6` | `Yellowstripe` (quality `Goatfish`) | Yellowstripe Goatfish |
| `Rocks with`, `Mussels`, `7.31kg`, `Exquisite`, `$26` | `Rocks with` (quality `Mussels`) | Rocks with Mussels |
| `Keeltail`, `Needlefish`, ... | `Keeltail` | Keeltail Needlefish |

The card **wraps a long species name into two draws**. `parseCard` took `words[0]` as the whole name,
so the second half became the quality, the catalogue lookup could never match, and the tier fell to
`Unknown`. Regenerating the catalogue was necessary but not sufficient: these names were already in
the 232-row table and were still missed.

`parseCard(raw, isTier, isKnown)` now joins the leading pre-weight draws and keeps the longest run the
catalogue knows (`isKnown` comes from `speciesInfo`). A tier word is never joined, and with no
catalogue match the old single-word read is kept, so an unknown wrapped name cannot swallow the
quality word. `tests/cardtext.test.js` splits **every multi-word catalogue name** at its last space
and requires the whole name back, plus the tier-not-joined and unknown-name fallback cases.

**Not repaired:** ledger rows written before 3.9.1 keep the truncated name. The ledger stores the
parsed species, not the raw draws, so there is nothing reliable to rejoin; the five names this run
produced (`Keeltail`, `Flagtail`, `Semicircle`, `Rocks with`, `Yellowstripe`) are the worklist.

**The run that found it.** 3.9.0 sat at 1117x785 for 30.3 min (25.9 min fishing) before the install:
49 attempts, **47 caught (95.9%)**, 2 lost - both `cast prompt` (the seat was lost), **no dial loss** -
257 presses, 257 accepted, 0 rejected. Width bands: **narrow 5/5** (45.0-58.3 deg, 29 presses), mid
20/22, wide 20/20, full 2/2. 11 of the 47 catches were `Unknown` (23%), all five wrapped names above.
That is the reported "rare fish spins and misses" not reproducing: with 5 narrow dials and 0 dial
losses, this sample gives no evidence for a narrow-dial timing defect.

**Verification (3.9.1).** `node --test` = **205 passing**; `dist/` rebuilt and installed over 3.9.0 in
Neo with the ledger intact (3,613 -> 3,632 catches). A fresh wrapped card was **not** caught live:
installing reloaded the game, which stood the character up, and the session sat on `needsSeat`. The
whole-name claim therefore rests on the 232-name wrap test, not on a post-install card.

### 3.9.2: per-attempt wedge telemetry

The width report said where fish were caught or lost, not whether a press landed. Each fish now
carries its own press outcomes:

- `accepted` - the game spawned a fresh triangle after the press (the only observable a press
  inside the wedge leaves);
- `rejected` - no spawn inside the grace;
- `dialHits` / `dialMisses` - the locked dial ended within `hitMs` of the last press, or outlived it.

`__fish.accuracy()` keeps every existing field and adds `recent`: the last ten fish with `band`,
`width`, `presses`, `accepted`, `rejected`, `pressHitRate`, `dials`, `dialHits`, `dialMisses`,
`species`, `rarity`, `verdict` and `why`. Each width band in `byWidth` gains `accepted`, `rejected`,
`pressHitRate`, `dialHits`, `dialMisses`, `dialHitRate` and `pressesPerAttempt`, and the panel's
`acc` line ends in `· hit 257/257`.

Reading it: compare `accepted` with `presses` on the narrow band. A narrow band whose accepted
count is well below its presses is the reported miss, in numbers; if `accepted` equals `presses`
and fish still escape, the loss is the dial's time limit or a returning cast prompt, not the press.
A press whose verdict never settles is in `presses` but in neither counter, so it cannot bias the
rate. This measures the claim - it does not change `leadMs`, `marginDeg` or any timing.

### 3.9.3: the seat pause no longer fights the core

A seat pause keeps the core running on purpose: the core is the only thing that can see the cast
prompt return, and that is what lifts the pause. But the core also owns the cast retry, and the retry
is not harmless while held. Measured live on 2026-11-02, after a reinstall stood the character up:
69 retries while `paused / seat`, one of them put a line in the water, the prompt disappeared, and
the pause - which only clears when the prompt appears - could never lift. Pressing Resume did not
help: the very next tick saw the same `needsSeat` fact and re-paused, while the core kept retrying.

Two changes close the loop:

- **A seat hold now forbids casting.** `paused(s, at, 'seat')` emits `holdCasts: true`; the panel
  maps it to `__fish.holdCasts(true)`, and the cast-retry branch in `step()` is gated on
  `!F.castHold`. The core still scans for the prompt and can still press a dial - it just cannot
  start a cast while the session is waiting for one. Any resume path (`runningAgain`, `resume`,
  `stop`, `start`) clears the flag; clearing it also restarts the retry timer, so a Resume does not
  fire a blind Space press on its first frame.
- **Resume buys a 15 s grace window.** Resuming from a seat pause sets `seatOverrideUntil = at +
  15 s`; `fact.seat === true` no longer re-pauses inside that window. That gives the user time to
  reel a stuck line (or the core time to take a late bite) instead of watching the same pause come
  straight back. When the window expires the seat watchdog wins again and the hold returns. A
  `seat: false` tick, any new pause, a stop and a fresh start all clear the window.

Verified by `tests/session.test.js` (hold on seat pause, Resume clears it, the seat fact cannot
re-pause for 15 s, the hold returns after) and `tests/perf.test.js` (the retry is gated on
`F.castHold`; clearing refreshes `lastCastTry`; start and stop reset it). `node --test` = 209
passing, `dist/` rebuilt at 3.9.3.

### 3.9.4 and 3.9.5: the prompt layer moved into the renderer (diagnostics)

The game changed how it draws while the 3.9.3 field sample was being set up. Measured live on
2026-11-02: the renderer canvas (canvas 0) held the whole scene, **965,753 painted pixels**, and the
second 2D canvas AutoFish had always read was **completely empty, 0 alpha pixels**, while a CAST
prompt was on screen and the status read 0 bubbles. The core still held the empty canvas.

3.9.4 added `hasInk()` and an `adoptSurface()` path that swaps to the candidate with pixels; 3.9.5 made
the swap unconditional once the second canvas read blank for four scans, and logged `ink` on every
swap. Both failed for the same reason, and the log proved it: inside the bot's own
`requestAnimationFrame` callback the renderer canvas **also** reads blank (`ink: false` on 222 swap
events), while a fresh frame scheduled after the game's render reads ink on 256 of 256 samples. A
WebGL buffer is cleared between renders; the bot was sampling it before the game drew, not after.

That is a real architectural fix (run detection from a post-render hook, keep rAF only for the stall
watchdog), not a threshold change. It is **not** in 3.9.6; 3.9.6 keeps the surface fallback and is
still unable to see a prompt or a dial in this build of the game, so its gate is unmeasured live.

### 3.9.6: the first press on a hard dial waits for a stable fit

The user reported one or two misses in the first seconds of a dial. The first press of a dial is the
one with the least evidence behind it: `fitOmega` accepts two frames 8 ms apart, the dial may still be
settling its spin, and a narrow (<60 deg) or fast (>=300 deg/s) dial turns the same angular error
into most of its window. A wide slow dial forgives an early fit; a secret-fish wedge does not.

- **`fitStable(fit, opts)`** asks whether an estimate is mature: at least `firstPressMinN` (6) fit
  points spanning `firstPressMinSpanMs` (150) with an RMS residual of at most `firstPressMaxRms` (2),
  and never a fit whose rate was clamped to the limit. The width and speed thresholds
  (`firstPressMaxWidthDeg` 60, `firstPressFastOmega` 300) and the release (`firstPressMaxWaitMs` 2500)
  are knobs too; all of them appear in `__fish.calibration().opts` and are accepted by `__fish.tune()`.
- **The gate applies to the first press only, on hard dials.** When `F.pressesThisDial === 0` and the
  drawn width is under 60 deg or the spin is 300 deg/s or faster, an unstable fit cancels the pending
  press and skips that crossing (`planReason: 'first-fit'`). One skipped revolution is cheap next to
  a miss, which subtracts the last gain and zeroes the streak. Wide or slow dials press immediately,
  exactly as before, and later presses on a hard dial are never held: once a press has landed, the fit
  has the evidence it needs.
- **The hold is bounded.** After `firstPressMaxWaitMs` (2500) from the geometry lock, the press is
  forced even if the fit never settles, so a noisy dial cannot starve. The hold is counted in
  `stats.firstPressHeld` and the give-up in `stats.firstPressForced`; both appear in
  `__fish.accuracy().stats` and each event is logged once per dial (`first press held`,
  `first press forced`) with width, omega and fit quality.

Reading it: on a narrow band, `firstPressForced` means the gate gave up rather than that it fired;
`firstPressHeld` without a later press means the dial was lost while waiting. A sample with held
presses and no misses is the gate doing its job.

**Verification (3.9.6).** `node --test` passes (212 tests), including a `fitStable` boundary test and
source guards for the gate, its width/speed condition, the 2500 ms release and both counters. `dist/`
rebuilt at 3.9.6. **No live sample:** the installed build cannot read the prompt layer (see 3.9.4/5),
so the first-second claim is measured by construction, not yet in the field.

### 3.9.7: detection runs after the game's draw

The 3.9.4/3.9.5 attempts failed because they kept sampling from rAF; the buffer is cleared before the
game draws, so the surface choice was never the whole bug. 3.9.7 moves the sample point instead:

- **`installPostRender()`** walks from `__PIXI_DEVTOOLS__.app.renderer` to the prototype that owns
  `render`, wraps that method, and keeps the original return value. The prototype, not the instance,
  because Pixi recreates renderer instances on resize. The wrapper is tagged
  (`__autofishPostRender`) so a restart cannot nest it, and it verifies the assignment took before
  reporting success. Only the app's own renderer canvas triggers the step; an overlay renderer of the
  same class is ignored.
- **`postRenderTick()`** runs `step()` in the same task as the draw, with a re-entry guard and one
  step per rAF frame. Every canvas read (`takeShot()`, the bubble/dial scans, the card reader) now
  happens there, so it sees the frame that was just painted.
- **rAF is the clock, not the sampler.** `loop()` still counts frames and retries the hook once a
  second while it is missing, but while `_postRender` is true it returns before any capture or step.
  A blank pre-render read can no longer cancel a press that a post-render frame just armed.
- **The watchdog repairs a replaced renderer.** `checkStall()` re-wraps when a hook that was working
  has produced no tick for a second; a game that is simply not drawing stays a reported stall instead
  of falling back to blank reads.
- **`status().postRender`** distinguishes "hooked but blind" from "not hooked", which the old
  `version`/`frames` pair could not.

**Live check (BrowserOS Neo, 2026-11-02, 1179x822).** 3.9.7 installed; `status().postRender` was
**true**, and detection ran from the render hook for the whole session (~100 fps, `errors: 0`). The
merged layer is readable and the detectors work on it: `captureUI()` uploaded a 63 KB frame of the
full scene, and the first prompt the bot found was the new character-attached speech bubble —
**116x54 at (627, 251)**, not the old centre-screen capsule.

Once the bite cycle actually ran, the sample was clean: **4 caught / 4 attempts, 0 lost**, 21 presses
with **21 accepted / 0 rejected**, 8 dials / 8 hits / 0 misses, and 14 parsed catch cards. The
first-press gate was active in the same run (`firstPressHeld: 7`, `firstPressForced: 3`) and the one
narrow-band fish was caught (1/1, 5 presses); the mid band was 3/3 (16 presses). An earlier, paused
window showed 0 bubbles and blind casts - that was the character waiting between bites while the core
had just restarted, not a blind surface. No false dials appeared in the successful run.

### 3.9.8: containment takes the window that is already open

The user noticed the dial sometimes needed almost another full rotation before pressing. `planPress`
always scheduled the **midpoint** crossing; containment only widened the late-press check. So a pin
that had just passed the midpoint while still inside the arc waited for the next crossing - up to a
whole rotation, which on a slow dial is several seconds and reads as "slow to react".

- **`inside-now`** (contain only): when the pin is moving away from the midpoint, is still inside the
  arc now and at judgement time (`abs(delta) <= win` and `abs(pred) <= win`), and the next crossing
  is more than `insideNowMs` (60) away, press immediately and cancel any pending timer. An
  approaching pin still waits for the widest-tolerance crossing, and `trigger: 'angle'` is unchanged.
- The rule is a pure planner function of `(delta, omega, width, armed, pendingAt)`; the 60 ms floor
  prevents it from racing the normal `wait <= 0` branch on a pin that is about to cross anyway.

**Verification (3.9.8).** `node --test` passes (222 tests), including the boundary test for
past-midpoint-inside, approaching, outside, lead-edge, angle and disarmed. Live on BrowserOS Neo
(1179x822): **7 caught / 7 attempts, 0 lost**, 14/14 dials hit, **37 presses accepted / 0 rejected**,
with `firstPressHeld: 7`, `firstPressForced: 1`, and fitted spin rates up to **1342 deg/s**. The
planner's reason histogram recorded `inside-now` (and `planReason: 'inside-now'` was observed while a
dial was open), so the early press fires in the game rather than only in the unit test. `dist/`
rebuilt at 3.9.8.

### 3.9.9: the readback reuses one WebGL buffer

The page was pausing for a split second about once a second while fishing. The stalls were not the
presses: a five-second sample while the bot ran showed five long tasks of 259-264 ms while normal
frames stayed at 7 ms, and `__fish.perf()` reported a 280 ms worst frame. Pausing the bot made them
disappear (142 fps, 0 long tasks).

The cause was garbage collection from the canvas readbacks. In 5 s the detectors made **121
`getImageData` calls allocating 40.4 MB** (bubble 294x205, card 365x405, dial 240x240, whole-surface
420x420). The heap climbed ~12 MB/s while running and ~4 MB/s paused, and a major collection dropped
it from ~170 MB to ~100 MB in the same window as the ~250 ms freezes.

`readUI` now reads the renderer's own WebGL buffer with `gl.readPixels` into **one reused
`Uint8Array`** (0.67 MB at 1179x821), flips the rows from GL's bottom-left origin in place, and hands
the same buffer to the detectors. The 2D `drawImage`/`getImageData` path remains as the fallback for
a surface with no WebGL context or a read the GL path refuses; three consecutive failures switch the
surface to it for the session. `__fish.perf().readback` reports calls, path, MB transferred,
allocated MB/s and the reused buffer size.

**Verification (3.9.9, BrowserOS neo, 1179x821).** Same measurement before and after:

| | 3.9.8 | 3.9.9 |
| :--- | ---: | ---: |
| fps, bot running | 105.2 (5 s) | **138.5 (10 s)** |
| long tasks > 50 ms | **5**, max 264.5 ms | **0** |
| worst frame | 264.5 ms | 34.7 ms |
| heap peak | 186.5 MB | 172.7 MB |
| heap, GC window | 145.9 -> 186.5 -> 102.0 MB | 152.2 -> 172.7 -> 128.6 MB, no stall |
| readback path | 2D `getImageData` | 1,771 GL reads in 21 s, 0 2D, 0.67 MB buffer |

The run also caught 1/1 fish with 5/5 presses accepted and 1/1 dials closed, so the flipped WebGL
pixels still feed the same detectors. `node --test` passes (228 tests), including a row-flip check
and guards that keep the GL path allocation-free and the 2D fallback reachable.

The shared quarter-scale snapshot still allocates a fresh `getImageData` copy each tick (~2.4 MB/s
in this window); that is the remaining garbage source, but it no longer produced a long task in a
10 s running sample.

## 2026-11-02 3.9.10: the freeze was an allocation, the held press was a ceiling

The owner reported two things from one session: the page "starts lagging, like freezing in few
moments" after Start, and the dial is sometimes pressed a rotation or more late - suspected to be
worse on high-tier fish. Both were measured in the live tab before any code changed.

**The capture** (BrowserOS neo, 1179x821, 3.9.9, 678 s uptime, bot running):

| Measurement | Value |
| :--- | ---: |
| fps / p50 / p95 / worst frame | 106.8 / 7 / 12.2 / **286.8 ms** |
| readback path | 27,906 GL reads, **0** 2D |
| allocation | **1,384 MB over 678 s = 2.04 MB/s** |
| detector cost | findBubble 55.3, sample 29.7, snapshot 28.8, findCatch 25.1, lockDial 21.9 ms/s |
| dials / first press held / forced | 18 / **9** / **2** |
| presses accepted | 51 / 51, 9 caught of 10 attempts |

The GL readback from 3.9.9 was working - `canvas2d` was zero - so the freeze was not a slow
readback. It was the 2.04 MB/s: `downscale()` still called `getImageData` every scan tick, and a
242 KB array lands in V8 large-object space. A 12.2 ms p95 with a 287 ms worst frame is the shape
of a major collection, not of a slow detector.

**The probe.** In the same tab, the same quarter-scale copy read both ways:

| | `getImageData` | upload + `readPixels` |
| :--- | ---: | ---: |
| per call | 1.65 ms | **1.30 ms** |
| allocation | 242 KB every call | none after warm-up |
| pixels compared | 6,762 | **0 mismatches, no row flip** |

**3.9.10** therefore reads the snapshot through our own framebuffer into one reused `Uint8Array`,
with a one-off pixel comparison against `getImageData` (2% tolerance) and the 2D path as the
fallback, logged once as `downscale readback`.

**The late press** was not the planner. `planPress` extracted from the source and simulated against
a rotating dial at 10-140 fps pressed **inside the window 100% of the time**; no trigger, margin or
angle changed. What the capture showed is the first-press gate: `firstPressHeld` on half the dials,
because the hold ceiling was a fixed `firstPressMaxWaitMs` = 2500 ms. At 700 deg/s a 45 deg arc is
under the pin for 64 ms, so that ceiling is **about four passes** - and the dials it hits are
exactly the fast, narrow, high-tier ones. The hold is now a budget:

```
firstPressBudget = min(2500 ms, 0.4 x width / |omega| x 1000)
```

which is 26 ms on that dial and 550 ms on a 165 deg / 120 deg/s one, so a slow wide dial keeps the
long accurate fit it was designed for. The budget is in the timing core next to `fitStable`, with
its own test and a source guard that `step()` uses it rather than the raw ceiling.

`node --test` passes (231 tests). The remaining live check is the one this section cannot supply:
install 3.9.10 and read `perf().readback.allocMBPerSec` (expect < 0.1) and `accuracy().firstPress*`
in a seated session.

## 2026-11-02 3.9.11: the once-a-second stall was the recovery scan

Reported right after 3.9.10 was installed: dial play is smooth now, but the page **pauses every
second** while the character waits to reel. Measured in the same live tab (1179x821):

| Condition | Long tasks | fps | worst frame |
| :--- | ---: | ---: | ---: |
| bot running, no dial | 6 in 6 s, each 250-285 ms | 105.6 | 285 ms |
| **core paused** (`__fish.pause()`) | **0** | **143.8** | **12 ms** |
| resumed | 4 in 4 s | 104.4 | 275 ms |
| `dialFallbackMs` set to 0 | **0** | **143.1** | **18 ms** |

The one-second period is the throttle on `dialAnywhere()`: 900 ms. It is a brute-force annulus
sweep - ~1,430 offsets x 9 radii x 20 rim samples = **~257k pixel tests**, 250-300 ms - and it
fires whenever nothing has been locked for 2.5 s, which is *exactly* the wait-for-a-bite state.
A dial only exists during the minigame, so in that state every pass is wasted. The same pass also
allocated a fresh 420x420 rim mask per blob: 705 KB, and the 2.0 MB/s `perf().allocMB` still
reporting after 3.9.10 was this, not the snapshot.

**3.9.11** treats a wrong hint as a per-cast problem rather than a per-second one: the cadence
doubles after each fruitless pass (900 ms, 1.8 s, 3.6 s, then 6 s) and resets on a cast, on a
normal lock and on a recovery hit. The rim mask buffer is reused. The sweep itself is unchanged,
so recovery still finds the dial when it really is off the hint.

Residual: at worst one ~250 ms pass every 6 s while a fruitless search is in progress. If that is
still visible, the next step is a coarse-to-fine sweep (every other ring and half the angles, then
refine the best two candidates), which is a behaviour change that needs a live dial to validate.

## 2026-11-02 3.9.12: the snapshot "fix" never ran - the texture was attached before it had storage

Found in the review of this branch, not by a new symptom. On the installed 3.9.11,
`perf().readback.allocMBPerSec` still read **2.6 MB/s**, and freezing the snapshot
(`scanTickMs = 1000000` for six seconds) dropped the allocation to **0.00 MB** - so the
quarter-scale read was still `getImageData`, and the "allocation-free snapshot" never ran once.

The cause is an ordering bug that is silent by construction: `framebufferTexture2D` ran before
`texImage2D`, so the framebuffer had no storage to attach and `checkFramebufferStatus` returned
**36054 = FRAMEBUFFER_INCOMPLETE_ATTACHMENT**. The code then set `sglOff` and used the 2D fallback
for the life of the page. The probe that "validated" the approach printed that same 36054 and it
was read as success: the number was on screen and the label was assumed. `canvas2d: 0` looked like
proof it was working, but the fallback inside `downscale()` never counted as a `read2d` - only as
`allocMB`.

**3.9.12** allocates storage with an explicit size first and attaches second, retries the
attachment after a canvas resize, falls back on a lost context, and reports
`perf().snapshot = { gl, canvas2d }`. Verified in the same tab: the storage-first sequence returns
**36053 (COMPLETE)** where the old order returned 36054.

The 3.9.10 section above stands on *why* the allocation mattered - 1.4 GB of large-object garbage
in eleven minutes was real - but its claim that the snapshot became allocation-free was false in
the field until this fix. The stall the owner reported after 3.9.10 was removed by the 3.9.11
recovery backoff, not by the snapshot.

## 2026-11-02 3.9.13: doctor() names the condition instead of waiting for a report

Every incident this month had the same shape: a condition the bot could have named, found instead
by opening the tab and measuring. Three of the four were invisible from outside, and the reason was
always the same - nothing recorded which path the bot was actually taking.

| Incident | What the bot said | What doctor() says |
| :--- | :--- | :--- |
| 3.9.10 snapshot path never engaged | nothing; `canvas2d: 0` looked healthy | `snapshot-fallback` |
| 3.9.11 one 250-285 ms stall per second | nothing | `frame-stalls` |
| 3.9.9 first press held about four rotations | a `firstPressHeld` count | `timing-held` |
| loop stalled for 10.7 minutes (3.9.x) | nothing until `status()` was read | `loop-stalled` |

`doctor(state)` is a pure function in its own sentinel block, and `__fish.doctor()` feeds it the
state the bot already has: `postRender`, `lastTickAgoMs`, `snapshot.gl/canvas2d`,
`readback.allocMBPerSec`, `longtasks`, `needsSeat`, the ages of the last prompt and dial, the press
acceptance and the first-press hold. It returns one verdict, a severity, one action and the numbers
that produced it. No readback, no timer, no retry: it reports, it never acts.

Two things had to be added first. `perf().longtasks` counts long tasks from **outside** the loop -
a 250 ms block the bot caused and one it did not look identical from inside, and only this counter
separates them. `stats.holdPassesMax` records how many turns of the arc the first press waited
through: above 1 it skipped a whole rotation, which is the 3.9.9 report, and 3.9.12 cannot pass 1 by
construction, so the number doubles as a regression witness. The first version of this metric was a
ratio against the instantaneous width/omega and it read 3.6 on a healthy build - the spin estimate
spikes - which is exactly the false positive a diagnostic must not have.

The panel shows a high-severity verdict in the phase chip (`detector-blind` instead of `running`),
because a phase that says "running" while the bot has silently stopped working is the exact failure
this exists to end.

**Acceptance is that it diagnoses the failures we already lived through**, in `tests/doctor.test.js`:
the real 3.9.10 state must return `snapshot-fallback`, the real 3.9.11 state `frame-stalls`, the real
3.9.9 state `timing-held`, and the healthy 3.9.12 numbers must return `fishing` with severity ok.
`node --test` passes (241 tests).

## 2026-11-02 3.9.14: a run you can quote

The headline is still 3.8.8 - 103 caught of 112 attempts, 92.0% - because every check since has been
a handful of fish. Making the next long session count needed two things the bot could not do: hand
over every attempt, and survive being interrupted.

`F.report()` sliced the last **40** attempts, carried no interval and no environment, and attempts
lived only in memory, capped at 200 - one reload or one lost seat and the sample was gone. The 3.8.8
run itself was cut by a seat loss and then the 240-minute cap.

**3.9.14** adds a pure `stats-core`: `wilson(k, n)` and `runSummary(attempts)`, where the attempt is
always the denominator and press acceptance is reported beside it, never folded in. It reproduces the
interval this repo already published - 103/112 gives 0.8543-0.9571 against the README quote of
85.4-95.7% - so the arithmetic that writes a headline is tested against the headline that exists.

`__fish.exportRun()` returns one JSON string: version, profile, start and end, the run summary with
its interval, the perf snapshot (fps, p95, worst, longtasks, snapshot, readback, rates), what
`doctor()` thought at the end, the live options, and every stored attempt. Attempts persist to
`autofish:run:v1:<profile>` on each resolve, capped at 250, every write wrapped, so a reload or a
lost seat costs one fish rather than the session.

## 2026-11-02 the first run the bot could hand over: 126 caught of 133 attempts

The headline had been 3.8.8 for four releases because every check since was a handful of fish and the
tools could not carry a long one. 3.9.14 built the carrier - `__fish.exportRun()`, a per-profile
attempt store and a Wilson interval tested against the repo's own published numbers - and the owner
then fished a session on 3.9.15 that the bot could hand over attempt by attempt.

| Measurement | 3.8.8 baseline | this run (3.9.15) |
| :--- | ---: | ---: |
| attempts | 112 | **133** |
| caught | 103 | **126** |
| catch rate | 92.0% | **94.7%** |
| Wilson 95% CI | 85.4-95.7% | **89.5-97.4%** |
| presses | 602 | 697 |
| rejected presses | 0 | **0** |
| presses a catch | 5.84 | 5.53 |
| dials closed | 218 | 254 |
| fps median / p95 frame gap | 139.8 / 8.05 ms | 139.1 / 12.5 ms |
| losses scored as a bad dial | 0 | **0** |

Every one of the seven losses scored "cast prompt": the fish left while the bot was still casting, and
not one dial press was blamed. Split by dial width, wide and full went **52/52**, mid 65/69, and the
narrow band **9/12** - narrow dials are where the last of the fish are lost, which is what the owner
had guessed from play before there was a number for it.

## 2026-11-02 3.9.17: the press gate was shut when a dial arrived

The 3.9.15 run left one band with a number against it: narrow dials (width < 60 deg) went **9 of 12**,
against 52/52 for wide and full. The per-attempt rows said why before any code changed:

| width | dials | presses | rejected | duration | outcome |
| ---: | ---: | ---: | ---: | ---: | :--- |
| 47.1 | **7** | **3** | 0 | 19.0 s | lost |
| 35.0 | 1 | 7 | 0 | 12.4 s | lost |
| 47.5 | 2 | 3 | 0 | 10.6 s | lost |

Caught narrow attempts average 1.8 dials and 5.6 presses; the lost ones 3.3 dials and 4.3 presses,
with nothing rejected anywhere in the run. Seven dials and three presses is not bad timing - it is
dials the bot never pressed at all.

The gate is `F.armed`. It was opened at Start and re-opened only when the pin was more than
`win + 12` degrees from the wedge midpoint **and** `newTriangle()` could see a spawn - but nothing
opened it when a **new dial locked**. A dial that ended disarmed therefore left the next one
disarmed. On a narrow dial `win` is about 19.5 deg, so the geometric test needs 31.5 deg of
separation, which a pin sitting inside the arc never provides. On a wide dial (win 78) the same test
almost always passes, which is precisely why the defect showed up in one band.

**3.9.17** opens the gate at every lock - a new spawn is a new triangle by definition - and adds a
second re-arm path: an accepted press is proof of a spawn even when the geometry cannot see the new
triangle, so the next rotation is pressed instead of skipped. Each dial now records its width, rate,
presses, held time and whether it arrived with the gate open, and `locksDisarmed` counts arrivals
with it shut, so this can never again be invisible.

The second shape in that table is not a bug and is not patched: one dial pressed seven times, all
accepted, and the fish still left at 12.4 s. That is a throughput limit - one press per rotation -
and shortening the press gap to beat it would trade accepted presses for rejected ones.

## 2026-11-02 3.9.17 result: the gate was the door, not the fish

A 60-minute session on 3.9.17 produced 95 new attempts (rows carrying a per-dial log): **90 caught,
5 lost**, 498 presses, **0 rejected**. Bands: full 11/11, wide 26/26, mid 47/48, **narrow 6/10**.

The gate fix did exactly what it claimed. Narrow dials were previously passed untouched (one lost
attempt locked 7 dials and pressed 3 times); now every narrow attempt presses 5-7 times, and of the
15 narrow dials logged, 13 closed as `hit`, 1 `no-press` and 1 `skipped`. Presses per dial went from
0.4 on the old lost attempts to 5.6.

## 2026-11-02 3.9.18: a press now says where it landed

3.9.17 opened the press gate, and the narrow band stopped losing fish to *access*: presses per dial
went from 0.4 to 5.6 and 13 of 15 narrow dials closed as hits. The catch rate did not move, and the
run could not say why - a lost narrow attempt and a caught one showed the same presses, the same spin
rates and the same durations. The missing fact is **where the press landed**.

**3.9.18** records, for every press: the window half-width, the spin rate, the delta at the press, the
angle the plan predicted for the judgement instant, and whether that prediction was inside the window.
The first frame after the press is back-extrapolated to the same instant and the difference - in
degrees - is the model error. A narrow miss now reads as "landed 14 deg outside a +/-18.5 deg window"
instead of as a fish that got away.

It also counts how each verdict was reached: `settled` when a frame observed the outcome, `assumed`
when the next press implied the game had acted. That distinction matters because the
zero-rejected-press figure this project quotes is partly built on the assumption, and an instrument
that cannot separate the two is not an instrument.

`pressErrorSummary()` reports presses, settled/assumed, measured, mean/p50/p95 residual, inside rate
and mean window; `__fish.exportRun()` carries it plus the last 80 probes. `node --test` passes (252).

## 2026-11-02 3.9.19: the press destroyed the frame it was being measured in

The first live read of the 3.9.18 probe said `meanAbsResidual 76.7 deg` against a `40.2 deg` window,
with every press accepted. That is not a bot missing by two window widths; it is an instrument
measuring the wrong frame. A press makes the game spawn a new triangle, so **the first frame after a
press shows the new triangle**, and back-extrapolating it to the judgement instant measures the spawn,
not the error. `res: 61.6` beside `pred: 24.2` at `om: 69` is a one-frame jump of 61 deg.

**3.9.19** deletes that measurement and measures the quantity that actually decides a marginal narrow
press, **without pressing**: each frame, take the previous frame's `(delta, omega)`, predict delta for
now, and compare with the measured delta. Samples where a press landed between the two frames are
skipped, because those are the contaminated ones.

It is reported in degrees **and milliseconds**, because the window is a time: a +/-18.5 deg window at
300 deg/s is 62 ms wide, so 3 deg of scatter is 10 ms (fine) and 15 deg is 50 ms (marginal).
`predictionSummary()` gives mean/p50/p95, the over-50 ms share, and the counts.

The press log keeps what it got right: `settled` versus `assumed` verdicts, the predicted inside
flag, and the window. The first live look said **3 of 9 presses were assumed** - a third of the
zero-rejected-press figure this project quotes rests on an inference, and that is now countable.

`node --test` passes (253).

## 2026-11-02 the prediction answer: the narrow band was never timing

A 30-minute session on 3.9.19, 86 attempts: **82 caught, 4 lost**. Bands: wide 34/34, full 10/10,
**narrow 5/5**, mid 33/37. Every narrow fish landed, with 5-7 accepted presses each.

The prediction instrument - measured without pressing, so the spawn cannot poison it - read:

| | degrees | milliseconds |
| :--- | ---: | ---: |
| p50 | 1.9 | 9.6 |
| p95 | 6.1 | 31.3 |
| max | 23.8 | 140 |
| over 50 ms | - | 1% |

A narrow window at 300 deg/s is about 62 ms wide. A p95 of 31 ms sits well inside it, and 99% of
predictions are within 50 ms. **There is no timing deficit to fix**, so neither `marginDeg` nor the
first-press budget was the narrow band's problem, and tuning either would have been a guess dressed
as an experiment. The 9/12 and 6/10 that started this hunt were the closed press gate.

What the same probe did expose is a reporting overstatement. Of 300 presses, **192 were `settled`**
by an observed frame and **108 were `assumed`** - marked accepted because a second press was only
possible after a spawn. So "zero rejected presses" is about two-thirds measured and one-third
inferred. The bot is not lying; the sentence that quoted it was too confident.

The remaining gap is now the mid band (33/37) rather than narrow, and the open work is to make press
verdicts observable instead of assumed. Neither is urgent.

## 2026-11-02 3.9.20: the game split the layers again, and the bot kept reading the world

Reported live: the session starts, fishes, and after a few minutes stops with a `REEL!` prompt on
screen and the panel paused for a seat. The bot reported **0 bubbles in 15 minutes** while a prompt
was visible, so the diagnosis is detection, not the seat.

Enumerating the canvases from inside the game's own render call settled it:

| canvas | painted pixels | white pixels |
| :--- | ---: | ---: |
| `app.renderer.canvas` (the world) | 967,959 | 2,424 |
| the second canvas (**the UI layer**) | 6,498 | **3,384** |

The prompt layer was back on its own sparse canvas. Earlier the same day the game had merged
everything into the renderer (965k painted, second canvas empty), and `adoptSurface()` was written
for that case: it hands the layer back "if the other canvas has ink". A world canvas always has ink,
so five seconds after every adoption the bot flipped onto the world and stayed there, reading a
canvas that can never show a prompt. That is "fishes for a few minutes, then nothing".

**3.9.20** stops guessing. When the box scan on the current surface misses, the bot asks the **other**
canvas - one boxed readback, throttled to 300 ms - and keeps it when the prompt is there. Verified
live before shipping: the same box scan on the second canvas returns a 108x50 candidate at fill 0.63,
the REEL bubble, against none on the world canvas. `checkSurface()` also refuses to hand the layer
back to a canvas more than half painted, because "has ink" cannot tell a world from an overlay;
`inkStats()` reports density for exactly that.

The lesson is the one this project keeps relearning: an assumption about which surface holds the UI
is a bug waiting for a game update. The fallback makes the surface a runtime fact for the prompt as
well as for the dial.

## 2026-11-02 3.9.21: inside is inside - the open window was gated on rotation direction

Reported live: during the dial the bot spins and never presses. The page said why without any code
change - a **30 deg** dial, `geoReasons: { wait: 279, "first-fit": 14, none: 1 }`, `pressesThisDial: 0`,
then `dial gone`. Not one `inside-now` in the whole sample.

`planPress` schedules at the midpoint crossing, and takes an already-open window as `inside-now` - but
the condition also demanded `delta * omega > 0`, i.e. only when the arc was rotating one particular
way. On a 30 deg dial `win` is 11 deg, so the open window is the *only* chance; the pass through the
arc happens on the other sign, the scheduled crossing is most of a rotation away, and nothing fires.
On a 90 deg dial (`win` 41) the pin sits inside long enough for the sign-gated path to catch it, which
is why this hid behind the wide band.

**3.9.21** removes the direction gate: containment takes an open window whichever side the arc is
passing on, still requiring the prediction to be inside at the judgement instant. `angle` keeps the
pure midpoint rule.

The old test asserted the opposite ("approaching the midpoint keeps the widest-tolerance schedule"),
so it was updated with the measurement in the comment - a test that encodes the bug is not a guard.

## 2026-11-02 3.9.22: one hit is not evidence

The 3.9.20 fallback worked - it found the prompt on the overlay canvas and kept fishing - but it
flipped on a **single** white blob, and the world canvas has HUD whites of its own. Measured live:
**11 `ui layer moved` events in a 219-event buffer**, roughly one every few seconds, each one resetting
the snapshot and briefly reading a canvas that cannot show a prompt. It also meant a false blob could
become a click target on the world layer, which is the name-tag class of bug again.

**3.9.22** requires two things before a surface is adopted: the prompt must be found at the **same
spot twice** (within 12 px, within 2 s), and the alternate must be **sparse** - unless the surface
being read has no ink at all, which is the merged-layer case where the renderer legitimately holds
everything.

That keeps the recovery (a genuine move is adopted on the second hit, about 300-600 ms later) and
removes the flap, because a persistent world-canvas HUD blob can no longer win against a surface that
is already drawing ink of its own.

It did **not** lift the narrow catch rate. Of the four lost narrow attempts, two had the same press
count as the caught ones (6 and 7 accepted presses on a single dial), the same spin rates
(208-346 deg/s) and similar durations (10-12 s). Presses happen, the game accepts every one, and the
fish still leaves: the remaining loss is press *quality* inside a small window, or a press count the
fish timer does not allow - not access.

`locksDisarmed` was also measuring the wrong thing: it counted dials that *arrived* with the gate
shut, which is now normal (174 of 177 - every dial after a press), and looked like the fix had
failed. It now counts only a dial that arrived shut **and died unpressed**, which is the case worth
alerting on.

The next instrument is per-press timing error: record, for each scheduled press, the predicted
pin-to-midpoint angle and the angle measured on the next frame, so a narrow miss can be read as
degrees of error instead of inferred from a lost fish. Another gate fix would be guesswork.

The run also paid for the tooling that measured it. Three defects came out of the export: attempt
numbers restart with the page while the store does not (a reload made `n=1` exist three times and the
merge keyed on it), `startedAt` read 1970 for rows written before the wall-clock fix, and `doctor()`
warned `timing-held` for a whole session after one slow dial legitimately held 1.03 turns. All three
are fixed in 3.9.16; the run's rows were never wrong, only their labels were.

Honest scope: one session, one player, one machine, 1179x821 in BrowserOS neo. A better sample than
3.8.8, not a promise about every window size or every dial.

```
copy(__fish.exportRun())
```

`node --test` passes (246 tests). The run itself is next: 90-120 minutes seated, target 120+
attempts, then the export. Nothing in README/STATE changes until that sample exists.



## 2026-11-03 3.9.24: the catch clock, the hook owner and honest press counts

**The 400th fish stopped the session.** `F.catches` is a 400-row display ring, and `status().catchCount`
reported its length. `panel.js` feeds that fact to `session.js`, which treats only a strictly larger
value as a catch, so after 400 fish `lastCatchAt` froze: ten minutes later the run paused `no-catch`,
retried three times and stopped. At the README's own 1.3 attempts/min that is about five hours into a
twelve-hour session. `stats.catchSeq` now increments in `recordCatch()` and is what `catchCount`
reports; the ring stays a display buffer.

**A re-pasted core was silently dead.** `installPostRender()` returned early whenever the prototype
already carried `__autofishPostRender`, while `loop()` returns as soon as `_postRender` is true. A
second copy of the core therefore reported `postRender: true`, never stepped, and the stall watchdog
could not repair it because `installPostRender()` was a no-op. The wrapper now carries
`__autofishHook = { owner }` and dispatches the current owner's `_postTick`; a re-paste retargets the
one wrapper instead of nesting or dying. The userscript path was never affected
(`__autofishInstalled`); the console/bookmarklet path was.

**"697/697 accepted" was partly inference.** `recordPressVerdict()` was called from three places with
different evidence and incremented one counter: `settlePress` saw the game spawn a new triangle,
`doPress` inferred it when the next press arrived, and `closeDial` inferred it from the dial closing
within 1.5 s. Verdicts now carry `observed` / `assumed` / `timing`, `accuracy()` and `status()` expose
`pressVerdicts` and `pressAcceptRateObserved`, and the panel prints the observed rate with the inferred
count in its tooltip. The legacy fields stay for older consumers.

**Smaller, same pass.** `accuracy()` now takes attempts/caught/lost from the session counters, not the
200-row ring (it disagreed with `status()` after 200 fish and divided session presses by ring catches);
`cardByShape()` reuses its integral image instead of allocating ~240-430 KB up to 2.5x/s; `pendingWin`
no longer leaves a 120 ms card scan running for the session (the `timer` it cleared was never set);
`exportRun()`'s duplicate `dials` key, a duplicate `rec.omega`, the unused `pressesAtThisDial` and a
no-op `panel.js` class assignment are gone; `fishserve` answers a foreign `Origin` with 403 and echoes
CORS only for the game's three hosts and its own loopback origin.

**Verification.** `node --test`: 263 tests, 0 failures. New guards: a 401st catch still reads as a
catch; a frozen catch fact trips the session watchdog; a re-pasted core ticks while the stopped one
does not; observed/assumed/timing report separately; a foreign Origin cannot append a CSV row. Not
verified live: the 400-catch path needs about five hours, so it is a unit test only.

**Live smoke, honest scope.** The patched core was injected over a running 3.9.23 tab: the old
instance stopped, the new one reported `postRender: true` and logged `post-render hook`, and frames
advanced - the takeover this release fixes. The tab then stopped receiving frames after 11 (doctor:
`loop-stalled`, `lastTickAgoMs` 18.6 s) before a fish could be pressed, so the one-minute fishing run
is inconclusive and no catch-rate claim is made from it.

## 2026-11-03 3.9.25: the Legendary dial the planner scheduled a turn late

**The sighting.** A live 3.9.24 session landed **The Bloop (Legendary)** in attempt 1: twelve dials,
five presses, and a card. Four of its first dials were 30-35 deg and had **no spin estimate**
(`omega: null`) with **0 presses**; one was held for **2,619 ms**. The later 40 deg dials at
~-116 deg/s logged 69 consecutive `wait` frames and were skipped after 606-863 ms. The user pressed
the fish manually while it spun.

**Two defects, both in the press plan.**
1. `sample()` returned `omega` as `d(mid)/dt`, but `delta = pin - mid`, so the rate of `delta` is the
   negation. `planPress()` and `newTriangle()` use `d(delta)/dt`; with the live sign the scheduled
   crossing was a full turn late (a 40 deg dial: 2.2 s instead of 0.30 s), and `pred` pushed the
   pin out of the window instead of into it. `deltaOmega(midRate)` now converts once at the source;
   the tracker still keeps the raw midpoint rate in `geo._om`.
2. When the fit was null on a narrow dial, `firstPressBudget()` fell back to the full 2,500 ms
   ceiling. The first-press gate therefore held a 35 deg Legendary dial for 2.6 s with no rate to
   wait for. A narrow dial now assumes the 300 deg/s fast-dial floor and releases after 0.4 of one
   pass (~47 ms at 35 deg); wide dials keep the old ceiling.

**Verification.** `node --test`: 265 tests, 0 failures. New guards: the live 40 deg frame is
`inside-now` with `deltaOmega(-142)` and `wait` with the raw -142; a 35 deg no-rate dial budgets
under 60 ms while a 90 deg dial keeps 2,500 ms. The 3.9.24 session is still running; 3.9.25 is built
and is not claimed until a fresh live run confirms presses on a Legendary.

## 2026-11-03 3.9.26: a fading narrow ring is a ghost, not a fish

**The sighting.** A live 3.9.25 session ended with **171 attempts, 157 caught, 14 lost**; 892 of 893
presses were accepted. Two narrow attempts spent 30-45 s on 21-28 dials with **0 presses** (#136 had
21 dials and 30.7 s; #70 had 28 dials, 8 presses, 2 hits and 45.4 s). The rings were 30-40 deg,
lasted only **~2.7 s** and shrank from 40 to 30 deg, while a real unpressed dial lasts ~15.9 s.

The old ghost test was `presses === 0 && dialTravel < 15`. These rings drifted ~35 deg while fading,
so they became `skipped` instead of `ghost` and the remembered-circle memo re-locked the same circle.
The 70 deg real dial arrived after the attempt had already been spent. The twelve other losses were
clean-press fish, a separate throughput/timer shape; no press planner change is made here.

**Fix.** `dialGhost()` treats a zero-press dial as a ghost when it barely moved, or when it is
short-lived (<5 s), narrow (<60 deg) and shrinking by at least 5 deg. On a ghost, `ghostBlocked()`
holds the same circle for 2 s while allowing a width jump (the real 70 deg dial); `lastLockAt` is
cleared so the memo cannot immediately re-lock it. Zero-press dial records now leave `omega`,
`biasMs` and `sincePress` null instead of copying the previous press. 267 tests pass; the fix is not
claimed live until a narrow run with no 20+ dial zero-press loop is observed.

## 2026-11-03 3.9.27: fullscreen is a surface change, not a second game

**The report.** In native BrowserOS fullscreen (F11, 1920x1080) the bot stopped fishing. It was not
stalled: frames advanced and the panel stayed on-screen. It was tapping cream world art every four
seconds, logging `catch text missing` / `catch card dismissed`, and after 45 s paused with
`needsSeat: true` while a CAST! prompt was visible.

**Why.** Two independent assumptions broke at the larger canvas:
1. `adoptSurface()` treated four blank scans as proof that the prompt layer had moved. The sparse
   overlay is legitimately blank between prompts, so a resize could hand the read surface to the
   renderer; the fixed `BOX_CARD` then read snow, trees and chairs as a catch card. The card branch
   returns before the bubble branch, so the visible CAST! prompt was never reached.
2. The fixed 620x315x365x405 card box was measured on the 1179x821 layout. It was never scaled, and
the card scan ran whenever no dial was up, not only while a pressed fish was awaiting its card.

**Fix.** Adoption now asks the other canvas for a prompt at the same spot twice, using the same
`probeOtherSurface()` rule as the prompt fallback, instead of trusting a blank count. A resize or
`fullscreenchange` re-resolves the canvases and resets the cached surface state. The card box follows
the live canvas via `cardBox()`, and a card scan requires a live `pendingWin` no older than 30 s. The
panel also keeps a position that still clears the fishing zones instead of snapping back to its
preferred corner when a card clears.

**Verification.** `node --test`: **270 tests, 0 failures**; the built userscript is 3.9.27. Live at
1179x821, 3.9.26 reproduced the false-card loop before injection (`cards: 1`, `textGaps: 1`, zero
attempts). After the 3.9.27 replacement the same tab detected CAST, caught a fish, and logged a real
card with `textGaps: 0`; the panel made one initial correction from a restored x=903 to x=12, then
stayed put for the rest of a two-minute sample. Native F11 at 1920x1080 logged `surface resized`,
ran for over 30 s with `needsSeat: false`, and finished the session at 8 attempts, 7 caught, 1 lost,
44/44 accepted presses, `cards: 7` and `textGaps: 0`; the panel stayed at x=12 through 122 samples.
This confirms the surface/card/panel fixes at the two sizes. The 3.9.26 narrow-ghost path was then
exercised by a fresh live 3.9.27 session: **145 attempts, 144 caught (99.3%)**, 777/777 accepted
presses, 2 ghosts and 144 catch cards. The only loss was attempt #5 - 6 accepted presses, 3 dial
hits, 61.7 deg average width, 14.3 s, ending on the cast prompt - not a ghost. The filter is validated
on the ghost rings that session saw; this is not a claim that every narrow ghost-only loss is gone.

## 2026-12-25: Secret trophy card capture (3.9.130, published)

**Problem.** A Secret catch on the live tab stored no PNG and logged `inner-not-settled` after the
2500 ms settle timeout; the timeout ink matched the game's CAST prompt, so the card was gone before
the encoder read it.

**Fix.** After trophy catch text parses, `recordCatch` may copy one latest full padded card crop
(the encoder's growth ladder, at most every 143 ms, one RGBA slot that owns a copy of the readback
pixels) while the inner frame is
plausible and the optional card-node probe is present and validated; a validated node that is
absent blocks sampling. `captureCardBlob` encodes from the stored slot with no live read, or reads
the canvas once into the same frame shape when no slot exists. A gone validated node ends the wait
within one tick: the slot frame is used when it was sampled with the node present (strict when
settled, flagged fallback otherwise); otherwise the failure is `card-dismissed-before-settle` or
`no-card-frame`. A validated probe that sees strict card pixels while the node is absent fails
closed with `cardNodeMismatch`; an unvalidated or unavailable probe keeps the existing pixel gates.
AutoFish `tap()`/`space()` timestamps plus a passive trusted pointer/Space listener cover the whole
card-pending window, and the loop emits no bubble tap, cast retry or dial input while
`F.trophyWaitAt` or `F.trophyRetryPending` is set. A bounded ring (at most 10 entries, exposed as
`F.status().trophyDiag`) and enriched `trophy settle timeout` / `trophy capture failed` events carry
reason, surface, card-node timeline, inputs, snapshot state and ink; a pre-text loss writes a
`pre-text` entry referenced by the attempt-loss log. `captureMeta` adds `frameSource`,
`snapshotAgeMs`, `cardNodeSeen` and `cardNodeMismatch`. The feature work ran at version 3.9.129; the owner's option 1 instruction prepared the 3.9.130 candidate (`package.json`/`package-lock.json` bumped to 3.9.130, manifest `docs/releases/3.9.130.json`, published 3.9.129 manifest archived unchanged at `docs/releases/archive/3.9.129.json`, and `dist/autofish.user.js` rebuilt at 1,247,703 bytes / `d579375d9d8061e25ae50061ff99813c587bfd93e893dc8de549f330b9021d35`, stamped 3.9.130; the 3.9.129-stamped build was 1,247,703 bytes / `58005c54522039ec30f132561b66548c5e4409a7ba797e3b2361348c5a2c4ca7`). The owner's 2026-12-25 release instruction approved and published 3.9.130 (tag `v3.9.130` → `a895a75`; see the top section). No schema change.

**Verification.** Unit and fixture tests: `tests/secret-trophy-capture.test.js`,
`tests/secret-trophy-behavior.test.js`, migrated `tests/timing.test.js`, `tests/trophy-render.test.js`
and `tests/key-defer.test.js`, hold guard in `tests/simulator.test.js`; full `node --test` 1177
tests (1176 passed, 1 skipped), typecheck 0, build 1,247,703 bytes. Live next-Secret gate E1 remains
pending (no Secret occurred) and is not claimed as passed.

## Fish inventory, aquarium moves and smart sell (draft, 2026-12-25)

A `Fish inventory` row under Catch history opens a window over the panel backed by the game's cached Town Almanac inventory (`fishInventory`; no fetch or token): search, tabs, rarity/quality/Shiny/Shards/Kept filters, sort, a 500-row cap, and a smart-sell plan that keeps protected fish (aquarium display top 50, Shiny, Epic and above, top qualities, shards, best copy per species, unknown). Move fish in or back and sell only through the game's own controls after a review and a Shiny confirmation tick; the game's `I` key opens the grid for moves, selling needs the open sell screen, and the bridge checks tile order, labels, pressed count and price before each final click. Selections over 500 fish run in batches with a progress card and a Cancel button (it stops after the current batch). While Town Almanac or the sell screen is open, the session pauses with the retryable `game-inventory` reason. Draft feature on a branch (3.9.131 candidate, unreleased); spec `docs/specs/2026-12-25-fish-inventory-and-smart-sell.md`, task `docs/tasks/TASK-2026-12-25-fish-inventory-and-smart-sell.md`, review `docs/reviews/2026-12-25-fish-inventory-and-smart-sell.md`. Wave 1 (2026-12-25): the sheet, review/progress overlays, timer and keyboard handling live in `src/inventory-sheet.js` (`AutoFishInventorySheet`); view rows, the filtered/sorted list, selected rows and the smart-sell plan are cached until data, rules, filters, sort or selection change, so unchanged 500 ms ticks on the 26,000-row list do not re-filter, re-sort or re-plan (panel-render 79/79; full 1223/1223; build 1,415,576 / `5b4698a5…`; wave 1 benchmark: unchanged-tick data work 35.6 → 15.0 ms, search 52.1 → 30.1 ms, row/select-visible handler 52.1 ms → cached reuse (~0 ms data work); wave 2 analyze memo; wave 3 stateless fast ISO parse + one query-cache scan (live 26,459 fish: readCache 12.1 → 6.5 ms, normalize 11.5 → 6.3–6.8 ms, tick read 6.2–7.1 ms + analyze 1.1–2.3 ms, read+analyze path 28.8 → 7.6–8.5 ms, cached analyze 0.8–1.3 ms, changed-snapshot analyze median 11.5 ms); live sheet open on 26,459 rows, `openInventory()` 80.1 ms).
