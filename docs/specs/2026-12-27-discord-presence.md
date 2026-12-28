# 3.9.136 — Opt-in Discord status (Rich Presence) via a local helper

**Status:** approved for implementation (owner instruction 2026-12-27; candidate prep only — no release, tag or publish)
**Ceremony:** L2 (Controlled) — external integration, two components (userscript + local helper), public opt-in contract
**Date:** 2026-12-27
**Owner instruction:** "Brainstorm follow-up feature which is Discord integration opt-in, review what to decide the display about my behavior/status while im playing either fishing/focusing etc, or where am i , or when fishing whats good to display. investigate if capable for discord integration status. context im playing right now in ego(lite) browser ... make it pk:auto until pr with no failing checks and use pk:perf and/or refactor when needed after implementation."

## Why

The owner runs AutoFish while playing lofi.town and wants friends to see what they are doing in Discord without exposing more than needed: which behavior is active (fishing, focus session, paused, idle), where the character is (zone), and how the current run is going. Nothing in AutoFish touches Discord today. The feature must be opt-in, local-only, and must not break the zero-server fishing install.

## Feasibility (investigated 2026-12-27)

| Question | Finding | Source |
| :--- | :--- | :--- |
| Can a userscript set Rich Presence alone? | No. A web page cannot open Discord's IPC named pipe; Discord's old browser WebSocket RPC (ports 6463–6472) is deprecated and limited to old private-beta participants with registered origins. | [Discord RPC docs](https://docs.discord.com/developers/topics/rpc), [discord-rpc #225](https://github.com/discord/discord-rpc/issues/225) |
| What does local Rich Presence need? | Discord desktop running and signed in, plus a registered Discord application (Application ID / client ID). No bot token, client secret or OAuth login is needed for local basic Rich Presence. | [Setting Rich Presence](https://docs.discord.com/developers/discord-social-sdk/development-guides/setting-rich-presence), [Discord RPC docs](https://docs.discord.com/developers/topics/rpc) |
| Wire protocol on Windows | Named pipe `\\.\pipe\discord-ipc-0` … `-9`; 8-byte header (uint32LE opcode + uint32LE length) + JSON. Opcode 0 HANDSHAKE `{v:1, client_id}`, opcode 1 FRAME with `{cmd:'SET_ACTIVITY', args:{pid, activity}, nonce}`, opcode 2 CLOSE. `activity: null` clears. | [Discord RPC docs](https://docs.discord.com/developers/topics/rpc), [discord-rpc hard-mode](https://github.com/discord/discord-rpc/blob/master/documentation/hard-mode.md) |
| Live probe on this machine | Discord desktop is running (`Discord.exe`); pipes `discord-ipc-0` and `discord-ipc-1` exist. A raw handshake with a dummy client ID got opcode 2 CLOSE `{"code":4000,"message":"Invalid Client ID"}` — the pipe and framing work; only a real Application ID is missing. | This session, Windows Node probe 2026-12-27 |
| Activity limits | `details` and `state` 2–128 characters; `details_url`/`state_url` 2–256; `assets.large_image`/`small_image` 1–300 (asset key or external URL); buttons max 2 (label 1–32, URL 1–512, shown to others only); 5 activity updates per 20 s. `SET_ACTIVITY` types: Playing 0, Listening 2, Watching 3, Competing 5; Custom 4 is not accepted. | [Activity object limits](https://docs.discord.com/developers/events/gateway-events#activity-object), [RPC SET_ACTIVITY](https://docs.discord.com/developers/topics/rpc#setactivity) |
| Browser → loopback | Chrome/Edge gate HTTPS → loopback with Local Network Access; explicit loopback permission allows it, and extensions with host permissions (e.g. GM_xmlhttpRequest) are currently exempt. AutoFish already posts to `http://127.0.0.1:8731` with page `fetch` (Local capture) and the owner's tab has that loopback permission. `GM_xmlhttpRequest` would require `@grant` changes and a sandbox, which breaks page-context access; it stays rejected. | [Chrome LNA guide](https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access), [Edge LNA](https://learn.microsoft.com/en-us/deployedge/ms-edge-local-network-access), existing `fishserve` integration |
| Other bridges | arRPC (WebSocket 1337) needs Vencord/Vesktop/arRPC-injected clients and an application ID; stock Discord desktop cannot consume it. PreMiD is a separate closed-source extension/companion. Bot APIs/webhooks cannot set another user's status or custom status. | [arRPC](https://github.com/OpenAsar/arrpc), [Vencord arRPC.web](https://github.com/Vendicated/Vencord/blob/main/src/plugins/arRPC.web/index.tsx), [Discord Gateway Events](https://docs.discord.com/developers/events/gateway-events) |

## Brainstorm directions

| Direction | Outcome it buys | Assumption / cost | Cheapest kill test | Verdict |
| :--- | :--- | :--- | :--- | :--- |
| **A. Userscript + zero-dep local helper + stock Discord IPC** | Real “Playing lofi.town AutoFish” Rich Presence with the status text we choose; works with stock Discord desktop; local-only; no runtime dependency. | Owner creates a Discord Application once and runs `node discord-presence.js --app-id <id>`; page needs loopback permission (same as Local capture). | Raw IPC pipe handshake works (passed with `Invalid Client ID`), and the helper reaches the pipe from Node. | **Chosen** |
| **B. arRPC / Vencord WebRichPresence** | No custom helper IPC code; reuses a community bridge. | Requires a modified Discord client (Vencord/Vesktop) or DevTools injection; unauthenticated local WebSocket on 1337; still needs an application ID. | Check whether stock Discord can consume arRPC (it cannot). | Rejected |
| **C. Bot / webhook relay to a Discord channel** | Could post “now fishing at X” in a server channel. | Not Rich Presence/status; needs a bot token or webhook secret (secret hygiene); external network; friends would need to watch a channel. | Discord API check: no endpoint sets a user's status. | Rejected |
| **D. Local status file / text export only** | Zero Discord code. | Does not show in Discord, which is the request. | n/a | Rejected |

## Decisions

| Decision | Choice |
| :--- | :--- |
| Components | `src/presence.js` (pure, inlined in the userscript; builds activity text) + `discord-presence.js` (optional zero-dependency Node helper, loopback HTTP on `127.0.0.1:8732` → Discord IPC) + `panel.js` (opt-in toggle, pref, tick posting, status line). `@grant none` and the zero-server fishing install stay unchanged. |
| App ID | The helper owns the Discord Application ID: `--app-id <id>` or `DISCORD_APP_ID` (digits 5–25). The page never stores or sends it. The owner registers one Discord application (suggested name `lofi.town AutoFish`, so Discord shows “Playing lofi.town AutoFish”); Application IDs are public. Missing/invalid IDs produce an honest amber line, not a silent failure. |
| Transport | Panel → `POST http://127.0.0.1:8732/presence` and `GET /health` with `fetch` (same pattern as Local capture). Helper binds only `127.0.0.1`, allows only lofi.town origins (plus non-browser callers with no Origin) on CORS, rejects other origins with 403, caps bodies at 8 KB and validates every field. Rejected: `GM_xmlhttpRequest` (`@grant` sandbox regression), helper WebSocket (no need), page sending raw Discord fields. |
| Opt-in & privacy | Pref `discordPresence` defaults to `false`. Nothing is posted while it is off. Payload: zone label, behavior/state text, counters and run start time only — never the profile name, character name, account, coordinates, tokens or catch stream. Toggle off, `pagehide` and unmount send a clear; the helper also clears after 30 s without a post. Helper clears on exit. |
| Heartbeat & coalescing | The page posts immediately when the activity text changes and otherwise every 10 s. The helper never re-sends an identical activity to Discord, keeps only the newest pending activity, and enforces Discord's limit (max 5 updates per rolling 20 s; 1st immediate, latest coalesced after the window). Clear requests use the same queue when connected. |
| Display — app name | Discord shows “Playing <application name>”. README recommends naming the Discord application `lofi.town AutoFish`. No assets/buttons in v1 (no uploaded art, no extra promotion, no risk of broken external images). |
| Display — states | See the table below. `details` = what + where; `state` = progress/reason. `timestamps.start` (Unix seconds) is sent only while running, so Discord's timer counts real fishing time and pauses honestly. |
| Display — zone | `F.sceneName()` through `AutoFishTravel.sceneLabel()`: Main Town, Fishing Pier, Vivid Swamp, Volcanic Island, Arctic, Evernight Peak, Winter Cottage, known interiors, or the raw scene id; fallback `lofi.town` when unreadable. |
| Display — focus | A focus hold (`pauseReason === 'focus'`) is shown as `Focus session · <Zone>` / `Fishing paused until the session ends`. Focus can only hide fishing; the state never claims fishing while paused. |
| Helper errors | POST /presence returns 200 when accepted (`{ok:true, queued}`) or 503 with `{ok:false, code}`: `no-app-id`, `invalid-app-id` (Discord close 4000), `discord-not-running` (no pipe), `handshake-timeout`. Panel maps codes to plain amber copy and retries; the status line click edits the helper address (validated + probed) and retries. |
| UI | New row `Discord status` (toggle `off`/`on`) in `Session & guards` → `Alerts & capture`, after `Local capture`. A status line under the panel (`capture` style) appears only while enabled: green `discord: on · Fishing · Winter Cottage`, amber for helper errors/waiting. Pref `discordBase` defaults to `http://127.0.0.1:8732` and is validated (`http(s)://host:PORT`, port 1–65535). Clicking the status line (or Enter/Space while it has focus) when enabled opens the inline prompt to edit the helper address, prefilled with the saved address (`Use default` fills `http://127.0.0.1:8732`); the typed address is validated and must answer `GET /health` with `ok:true` and `helper:'autofish-discord-presence'` before it is saved. Saving clears the old helper's card and stops the old helper (when the address changed), keeps `discordBase` in the prefs and retries at once; Cancel keeps the saved address. `window.__panel.discord()` exposes the read-only state for diagnostics/tests; `host.dataset.discord` is `waiting`/`on`/`warn` while enabled. |
| Performance | When disabled the tick cost is one boolean branch (no network, no DOM). When enabled: one small pure-object build per tick, a 10 s heartbeat, a POST only on text change or retry, existing paint-only-when-dirty path; status line DOM writes only on change. Helper work is event-driven. |
| Why candidate 3.9.136 | CI compares `docs/releases/<package.json version>.json` with the committed `dist/autofish.user.js`. Rebuilding dist at 3.9.135 would contradict the frozen published 3.9.135 manifest, so this PR prepares the unpublished 3.9.136 candidate (manifest `status: candidate`, 3.9.135 manifest archived unchanged, tags untouched) — same pattern as the 3.9.132 candidate prep. No tag, release or publish. |

### Display table (what friends see)

| AutoFish state | `details` | `state` | Timer | Notes |
| :--- | :--- | :--- | :--- | :--- |
| Running, Flow | `Fishing · Winter Cottage` | `Flow · 21 min · 39 caught` | counts up from run start | Fishing at the Fishing Pier stays grammatical (`Fishing · Fishing Pier`); zone names come from the existing scene label registry. |
| Running, Timed | `Fishing · Winter Cottage` | `Timed · 27 min left · 12 caught` | counts up from run start | Remaining = duration − fishing time (paused time does not reduce the remaining budget). |
| Paused in a focus session | `Focus session · Winter Cottage` | `Fishing paused until the session ends` | none | Takes priority over the generic paused line. |
| Paused for another reason | `Paused · Winter Cottage` | `Tab hidden` / `Character standing` / `Gift box open` / `Waiting for the game result` / `Cast stalled` / `No bite for 10 min` / `Player in the way` / `Player profile open` / `Town Almanac open` / `Paused by you` | none | Unknown reasons are humanized (`foo-bar` → `Foo bar`); honest, never “Fishing”. |
| Walking back to a seat | `Walking to last seat in Winter Cottage` (route label) | `AutoFish is on its way` | none | From `F.travelState().label`; fallback `the fishing seat`. |
| Waiting for the time window | `Waiting · Winter Cottage` | `Waiting for the next time window` | none | Timed/chain window wait. |
| Cooldown | `Cooling down · Winter Cottage` | `Next run in 12 min` | none | From `cooldownUntil`. |
| Idle / stopped (tab open, AutoFish idle) | `At Winter Cottage` | `AutoFish idle` | none | Shows where the character is even when not fishing, because the toggle is explicit opt-in. |

Lengths: every `details`/`state` is whitespace-normalized and clipped to 128 characters (Discord limit); both are always ≥ 2 characters. No profile name, species stream, coordinates, friend list, or buttons.

## Data contracts

- **Presence snapshot (panel → `AutoFishPresence.activity`, pure):**
  `{ scene, sceneLabel, phase, pauseReason, mode, fishingMs, durationMs, catchCount, startedAt, cooldownUntil, traveling, travelLabel, now }` → `{ details, state, start? }` or `null` for a missing snapshot. `start` is Unix seconds (integer), only for `phase === 'running'`.
- **`POST /presence` (page → helper):**
  `{ "active": false }` to clear, or `{ "active": true, "details": "<2..128 chars>", "state": "<2..128 chars>", "start"?: <Unix seconds> }`. Anything else is 400.
- **`POST /presence` response:** 200 `{ ok: true, queued: boolean }`; 503 `{ ok: false, code: 'no-app-id' | 'invalid-app-id' | 'discord-not-running' | 'handshake-timeout' | 'stopping' }`.
- **`GET /health`:** `{ ok: true, helper: 'autofish-discord-presence', appIdSet, connected, connecting, stopping, active, queued, sent, lastSentAt, lastPostAt, lastError }` (`ok:false` while stopping; no app ID, no Discord user data).
- **Discord RPC frame:** opcode 0 `{v:1, client_id}` → wait READY; opcode 1 `{cmd:'SET_ACTIVITY', args:{pid, activity: {details, state, timestamps?:{start}} | null}, nonce}}`; opcode 2 CLOSE handled as an error (`4000` → `invalid-app-id`); opcode 3 PING answered with opcode 4 PONG.
- **Prefs:** `discordPresence: boolean` (default `false`), `discordBase: string` (validated `http(s)://host:PORT` with port 1–65535, default `http://127.0.0.1:8732`; edited from the status-line prompt).

## Failure modes (FMEA)

| Failure | Detection | Mitigation |
| :--- | :--- | :--- |
| Helper not running | `fetch` rejects or 2.5 s timeout | Amber line `discord: helper not answering — run node discord-presence.js, or click to set the address`; automatic retry after 5 s; clicking the line edits the address (validated + probed) and retries; fishing unaffected. |
| Helper on a non-default port | Default `8732` does not answer, or the line shows the wrong helper | Click the status line, enter `http://host:PORT` (port 1–65535); the panel probes `GET /health` (must be the AutoFish helper), saves `discordBase`, clears and stops the old helper, and retries. A malformed or unanswered address re-prompts and nothing is saved. |
| Helper started without an application ID | 503 `no-app-id` / health `appIdSet:false` | Amber line names `--app-id <your Discord app ID>`; retry every 30 s; no IPC connection attempted. |
| Discord desktop closed | No pipe connects → 503 `discord-not-running` | Amber line says open Discord desktop; helper keeps the newest activity and reconnects every 5 s while it is active. |
| Wrong application ID | Discord CLOSE 4000 | Helper maps to `invalid-app-id`; amber line says Discord rejected the application ID; no tight retry. |
| Tab closed/crashed without a clear | No POST for 30 s | Helper stale sweep sends `activity: null` and marks inactive. |
| Page hidden/server crash while active | IPC socket close or helper exit | Closing the IPC socket clears the activity on Discord's side; helper also best-effort clears on SIGINT/SIGTERM. |
| Discord rate limit (5/20 s) | Send timestamps in the helper | Sliding window; only the newest pending activity is kept; identical payloads are not re-sent. |
| Two tabs post different states | Helper keeps last POST + stale timeout | Last writer wins for ≤30 s (documented limit; the run itself is one-tab by design). |
| Loopback permission denied / LNA block | `fetch` rejects, helper never sees the POST | Same amber “not answering” line; README notes the loopback prompt. Local capture has the same requirement. |
| Foreign website posts to the helper | Request `Origin` not in allowlist | 403, no CORS headers; helper binds `127.0.0.1` only. |
| Malformed/oversized body | JSON parse, size > 8 KB, field validation | 400/413, no state change, no crash. |
| Scene label unreadable | `sceneName()`/label lookup throws or null | Falls back to raw scene id, then `lofi.town`; activity is never empty. |
| Game tab closes with pref on and returns via bfcache | `pageshow` + tick loop still running | Next tick re-posts (empty `lastSig`), helper accepts a fresh post. |
| Presence module missing (dev/broken build) | `window.AutoFishPresence` absent | Amber `discord: presence module missing`; no throw out of the tick guard. |

## Acceptance criteria

- **AC-01** Pure `AutoFishPresence.activity()` produces the exact display table copy for running Flow, running Timed, focus pause, every known pause reason, unknown reason, travel, waiting, cooldown, and idle; clips to 128 chars; adds `start` (integer Unix seconds) only while running; falls back to raw scene id then `lofi.town`; returns `null` for null input; never includes profile, coordinates or species fields.
- **AC-02** Helper HTTP contract: binds 127.0.0.1; CORS allows lofi.town origins only; foreign Origin → 403; OPTIONS preflight works; invalid JSON/oversized/unknown fields/bad lengths → 400; GET /health and POST /presence behave as specified; GET /presence → 405.
- **AC-03** Helper Discord IPC: handshake sends the configured application ID; SET_ACTIVITY maps `{details, state, start}` to `{details, state, timestamps:{start}}` and clear to `activity:null`; identical repeat posts are not re-sent; closes/cleanup handled; missing pipe → `discord-not-running`; close 4000 → `invalid-app-id`; missing app ID → `no-app-id` with no IPC attempt.
- **AC-04** Rate limiting and staleness: with a small test window, > rateMax rapid updates send only rateMax immediately and the latest update after the window (intermediate values coalesced); no POST for the stale window sends `activity:null`.
- **AC-05** Panel source contract: `Discord status` toggle row exists in `Alerts & capture`, pref defaults off, toggle persists `discordPresence`/`discordBase`, tick posts only when enabled, every POST body includes `active` and only `details`/`state`/`start`, 10 s heartbeat, retry/backoff, clear on toggle off/pagehide/unmount, status line + `host.dataset.discord`, `window.__panel.discord()` read-only export, tick hook wrapped in the tick-error guard. The enabled status line is clickable/Enter/Space and opens the inline helper-address prompt: `validDiscordBase` accepts only `http(s)://host:PORT` (port 1–65535, no path/query/userinfo/spaces) and strips a trailing slash; a malformed address re-prompts; `probeDiscordHelper` requires `GET /health` with `ok:true` and `helper:'autofish-discord-presence'`; an unanswered address re-prompts without saving; a valid address saves `discordBase` in the prefs, clears and stops the old helper when the address changed, resets state and retries immediately; `Use default` fills the default address and Cancel keeps the saved address.
- **AC-06** Disabled cost: `discordTick()` returns before any DOM/network work when the pref is off; no timers added per tick; no new interval in the panel.
- **AC-07** Build and checks: `src/presence.js` is in the bundle; `node build-userscript.js` succeeds twice identically; manifest for candidate 3.9.136 matches `dist`/`package.json`; focused tests, full `A4_REQUIRE_TAGS=1 node --test`, typecheck, docs tests, `git diff --check`, validator, manifest check and doctor pass.
- **AC-08** Live (ego lite, 2026-12-27): helper serves `/health`; the real lofi.town tab can POST to it via loopback (`no-app-id` path) with the run unchanged; a candidate 3.9.136 panel toggles Discord status on against a mock IPC helper and shows the green `discord: on` line, then toggles off and clears; the updated candidate is installed in Tampermonkey and the status line edits, validates, probes and saves a non-default helper address (then restores the default); real Discord pipe probe already shows `Invalid Client ID` with a dummy ID. Real Discord activity with a registered Application ID is not testable here (no app ID) and is recorded as a limit.
- **AC-09** Docs: spec, Task Record, review, candidate release note/manifest, README optional Discord status section, AUTOFISH section, STATE projection, docs index; no “N tests” phrase in README; published 3.9.135 references and tags stay fixed.
- **AC-10** Draft PR opened from `freebuff/discord-presence` to `main` with evidence and no failing checks; no merge, tag, release or publish.

## Non-goals

- Creating or registering a Discord application for the owner; uploading Discord app assets; buttons or images in the Rich Presence card.
- Webhook/bot relay, custom-status automation, self-bot tokens, OAuth scopes.
- Vencord/Vesktop/arRPC support, Discord web/phone/console presence.
- Streaming each catch, species art, profile names, character names, or player coordinates.
- Changing fishserve, Local capture, detection, thresholds, timing, pills or release tags; merging, tagging, releasing or publishing.
- Editing the helper address while Discord status is off (turn it on first; the default port stays 8732).

## Milestones

1. **M1 — Pure presence text** (`src/presence.js`, `tests/presence.test.js`): display table, clipping, focus/pause/travel/cooldown/idle, start timestamp, privacy fields.
2. **M2 — Helper** (`discord-presence.js`, `tests/discord-presence.test.js`): HTTP contract, CORS, validation, IPC framing/handshake/SET_ACTIVITY/clear, error codes, rate window + coalescing, stale clear, CLI/export.
3. **M3 — Panel integration** (`panel.js`, `tests/panel.test.js`, `tests/panel-render.test.js`, `build-userscript.js`, `types.d.ts`, `package.json`): pref, row, status line, click-to-edit helper address prompt (validation, `/health` probe, save, old clear, retry), tick hook, clear paths, `__panel.discord()`, bundle order, types, source guards + jsdom interaction test.
4. **M4 — Verification & live check**: focused + full + typecheck + docs + double build + doctor; ego lite helper/loopback/candidate toggle check (mock IPC live; real pipe already probed); performance review (disabled path zero network, tick cost) and refactor pass.
5. **M5 — Docs, candidate prep & PR**: spec/task/review, README/AUTOFISH/docs index/STATE, 3.9.136 candidate manifest/note with 3.9.135 archived unchanged, atomic commits, push branch, draft PR, CI green.
