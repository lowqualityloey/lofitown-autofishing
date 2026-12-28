# 3.9.136 follow-up — One-time AutoFish Discord link: switch on starts the helper, switch off stops it

**Status:** implemented, verified, live-tested and review-hardened (owner instruction 2026-12-27; 3.9.136 candidate follow-up only — no release, tag or publish)
**Ceremony:** L2 (Controlled) — custom-link setup, panel/helper lifecycle and public default Application ID; follow-up to the 3.9.136 opt-in Discord status candidate
**Date:** 2026-12-27
**Parent spec:** `docs/specs/2026-12-27-discord-presence.md`
**Owner instruction (2026-12-27):** "Go with option 1: switch on starts the helper and switch off stops it, with no Windows login auto-start. Remove the old auto-start launcher and update the spec, task and docs." Follow-up: "Finish option 1 now: remove the old login auto-start launcher, add the one-time custom-link setup so switch on starts the helper and switch off stops it, update spec/task/docs, and rebuild, reinstall and live-test it."

## Why

Other users should keep Discord desktop open, turn on **Discord status** in AutoFish, and see their presence without running a terminal or keeping the helper alive at every Windows login. The browser cannot start a local program by itself. A one-time custom link (`autofish-presence://start`) registered in Windows lets the panel's switch-on click start the hidden helper; switch-off tells the helper to clear the card and exit. No Windows Startup shortcut is installed.

## Approaches considered

| Approach | Trade-off | Verdict |
| :--- | :--- | :--- |
| **One-time custom link + helper exits on switch off** — setup copies helper/launcher/config to `%LOCALAPPDATA%\AutoFish` and registers `autofish-presence://start` under HKCU; switch-on opens the link (browser may ask once), switch-off sends `{active:false, stop:true}` and the helper exits; no login auto-start | Matches switch-only use, no terminal, no background startup; browser may prompt once; panel and dist rebuild; Windows-only setup script; Node.js 24+ required | **Chosen** by owner 2026-12-27 |
| **Windows login auto-start launcher** — Startup shortcut starts helper hidden at login | No browser prompt, but runs every login; owner rejected | Removed |
| **One-click desktop shortcut** — user clicks a shortcut before using the switch | No browser prompt or registry hook; extra click every session | Rejected by owner |
| **Standalone executable + installer** — no Node.js needed | Larger build/signing work; still needs one-time install | Deferred |

## Decisions

| Decision | Choice |
| :--- | :--- |
| Default config | Tracked `discord-presence.config.json` holds `{ "appId": "1586775620082471085", "port": 8732 }`. The Application ID is public (no bot token, secret or OAuth). The owner may rename the Discord app to `lofi.town AutoFish` in the Developer Portal. Any user can use the same ID. |
| Helper config | `--config <path>` or env `DISCORD_PRESENCE_CONFIG` reads JSON `{ appId?, port? }`. Precedence: CLI flag > env (`DISCORD_APP_ID` / `DISCORD_PRESENCE_PORT`) > config > defaults. Values are validated (Application ID 5–25 digit string, port JSON integer 1–65535); unreadable/invalid config exits 2; unknown fields rejected; `--help` does not read config. Port 0, null, booleans, strings and fractions are rejected from config, CLI and env. |
| `npm run presence` | Runs `node discord-presence.js --config discord-presence.config.json`; extra CLI flags override. |
| Helper stop request | `POST /presence` clear accepts optional boolean `stop`; unknown fields and non-boolean `stop` return 400. `{active:false, stop:true}` clears the Discord card, returns `200 {ok:true, active:false, stopping:true}`, then calls the helper stop callback (main closes the helper and exits 0). While stopping, `GET /health` returns `ok:false, stopping:true` and active posts return `503 {ok:false, code:'stopping'}`. Normal clear `{active:false}` keeps the helper running (used by pagehide and unmount). Clear/stop works even without a valid app ID or Discord connection. |
| Panel switch-on | `discordWakeHelper()` runs from the toggle-on click: probes `GET /health` with a 700 ms timeout; if the helper is already answering, no link is opened; otherwise it clicks a hidden `a` link with `href="autofish-presence://start"`, `target="_blank"` and `rel="noopener"`, and sets retry to +1 s so the normal tick loop retries the post. A wake-probe generation token drops any probe that resolves after switch-off or a state clear, and a stopping helper (`/health ok:false`) counts as missing. The new-tab target keeps a blocked or suppressed link from navigating the game tab away: in a normal user window Chrome shows the one-time external-protocol prompt (`Open Microsoft Windows Based Script Host?`, with `Always allow app.lofi.town to open links of this type`), the prompt tab closes after Open, and Cancel leaves only a blank tab while the game tab stays open. Agent-controlled task windows suppress external-protocol prompts; check the link from a normal user-owned window. No protocol launch happens from a tick, page load or pagehide. `__panel.discord().lastLaunchAt` records the attempt for diagnostics. |
| Panel switch-off | The toggle-off click calls `discordClearActivity(true)` → `POST /presence {active:false, stop:true}` with `keepalive:true`; the helper clears Discord and exits. Pagehide and unmount clear without `stop`, so a reload keeps the helper alive for the next tick. Changing the helper address stops the old helper (`discordClearAt(old, true)`) after the new address passes the probe. |
| Panel copy | Toggle title names the one-time Discord link setup and that switch-off stops the helper. `helper-not-answering` copy says `turn Discord status off and on to start it (allow the AutoFish link), or click to set the address`. Status line click still edits/probes the helper address. |
| Install destination | `%LOCALAPPDATA%\AutoFish\` (per-user, no admin): `discord-presence.js`, `auto-presence-launcher.vbs`, `presence.config.json` (kept if already present on reinstall), `node-path.txt` (detected Node.js path). |
| Hidden launcher | `launcher/windows/auto-presence-launcher.vbs` resolves its own folder, reads `node-path.txt` or falls back to `C:\Program Files\nodejs\node.exe` / `node.exe`, and runs `node discord-presence.js --config presence.config.json` with window style 0. The old login auto-start launcher script is removed. |
| One-time setup | `launcher/windows/install-discord-presence.cmd` → `discord-presence-setup.ps1 -Action install`: checks Node.js is 24+; stops an existing managed helper; copies helper/launcher/config; writes `node-path.txt`; removes any old `AutoFish Discord Presence.lnk` Startup shortcut; registers `HKCU:\Software\Classes\autofish-presence` (`URL Protocol`, `shell\open\command` = `"<wscript.exe>" "<dest>\auto-presence-launcher.vbs"`, quoted with no unused URL argument); prints next steps. It does **not** start the helper, create a Startup shortcut or write an auto-start entry. |
| Removal | `launcher/windows/uninstall-discord-presence.cmd` → `discord-presence-setup.ps1 -Action uninstall`: stops the managed helper, removes the protocol registry key, removes any old Startup shortcut and removes `%LOCALAPPDATA%\AutoFish`. Manual removal is documented in README. |
| Other users | Need Windows 10/11, Node.js 24+, the repo/zip with `launcher/windows` and one run of `install-discord-presence.cmd`; then switch on in AutoFish from a normal browser window and allow the browser's link prompt once (Chrome/Edge can remember the choice with "Always allow"). The included public Application ID in `discord-presence.config.json` works unchanged; edit `%LOCALAPPDATA%\AutoFish\presence.config.json` for a different app ID, or change the port there and set the same port on the panel's status-line address (the link starts the helper from that config). No per-user Discord app or login auto-start. macOS/Linux setup scripts are not in this task. |
| Build/version | Rebuild `dist/autofish.user.js` as the next 3.9.136 candidate build; reinstall in Tampermonkey; version stays 3.9.136, draft PR only, no commit/tag/release/publish. |

## Failure modes

| Failure | Detection | Handling |
| :--- | :--- | :--- |
| Node.js missing or older than 24 | Setup checks `Get-Command node` / `%ProgramFiles%\nodejs\node.exe` and `node --version` | Setup exits non-zero with a clear message; no files or registry key are changed. |
| Protocol link not installed | Toggle-on probe fails, protocol click does nothing, panel amber `helper not answering…` | Run `install-discord-presence.cmd`; toggle off/on again. |
| Custom port mismatch | Helper runs on the config port but the panel probes another address | Click the status line and save `http://127.0.0.1:<port>` matching `presence.config.json`; the link always starts the helper from the installed config. |
| Quick off then on while stopping | `/health` returns `ok:false, stopping:true`; active post returns `503 stopping` | Wake probe treats it as missing and opens the link; the tick loop retries after 1 s. |
| Browser blocks or user cancels the custom-link prompt | Helper health never returns; panel stays amber; the game tab stays open because the link targets a new tab | Click Open/Allow on the browser prompt; the amber line tells the user to toggle off/on. Cancel leaves a blank tab that can be closed. |
| Agent-controlled task window suppresses the link prompt | Toggle-on creates a background `autofish-presence://start` error tab, helper stays down, game tab stays on lofi.town; `lastLaunchAt` is set | Run the switch-on from a normal user-owned browser window; the game tab is preserved by `target="_blank"`. |
| Helper already running | Wake probe returns healthy | No custom link opened; normal post goes green. |
| Helper process killed or crashed | Panel amber `helper not answering…`; next toggle off/on launches it again | No login startup needed. |
| Switch-off request cannot reach helper | Fetch rejects; local state already off | Ignored best effort; helper is already stopped. If helper is running on another port/address, the edited address is used. |
| Reload while switch is on | Pagehide clear has no `stop`; next tick posts active | Helper stays running through the reload and the card returns. |
| Tab closed while switch is on without switch-off | No tick posts; helper stays idle with cleared card | Documented limit: switch off before closing, or helper is stopped by uninstall/reboot. |
| Config missing/invalid | Helper exits 2 with the config error; panel shows amber | Fix `%LOCALAPPDATA%\AutoFish\presence.config.json` (appId/port); no console window opens from the link. |
| Discord closed | Helper connects on demand and reconnects while active | Panel amber `open Discord desktop`; open Discord and keep/toggle switch on. |

## Acceptance criteria

- **AC-01** Helper config tests: `--config` / env JSON, precedence, strict validation (Application ID 5–25 digits; port JSON integer 1–65535, rejecting 0/null/string/boolean), `--help`, default config ID/port; existing no-app-id path unchanged.
- **AC-02** Helper stop tests: clear accepts optional boolean `stop`; `{active:false,stop:true}` clears the card, returns `stopping:true`, health reports `ok:false, stopping:true`, active posts return `503 stopping`, calls `onStop` after the response; normal clear does not call it; invalid fields return 400.
- **AC-03** Panel source/VM tests: protocol constant and hidden-link launch only on switch-on wake when helper is missing, with generation-gated probes and a stopping helper treated as missing; `lastLaunchAt` exposed; switch-off sends `{active:false,stop:true}`; address edit stops the old helper; pagehide/unmount clear without stop; copy updated; existing click-to-edit tests stay green.
- **AC-04** Windows setup files exist (hidden launcher, install/uninstall `.cmd` + setup `.ps1`); static checks cover the per-user protocol key, hidden launch, Startup-shortcut removal/no creation, no unused protocol argument and no helper start; install copies to `%LOCALAPPDATA%\AutoFish`, preserves config, writes `node-path.txt`, registers protocol under HKCU, removes/creates no Startup shortcut; uninstall removes protocol key, helper and folder; local staged install succeeds on this machine with `%LOCALAPPDATA%\AutoFish\presence.config.json` saving the Application ID and no `AutoFish Discord Presence.lnk` in Startup.
- **AC-05** Rebuild `dist/autofish.user.js`, reinstall in Tampermonkey, and live-test in ego(lite) from a normal user-owned window: with the helper stopped, switch Discord status on → browser link prompt (Always allow once) → helper starts → `/health` shows `appIdSet:true`, `connected:true`, `sent>0`, `lastError:null`, panel line green, game tab stays open; switch off → helper receives stop, clears, exits, `/health` unreachable and panel off; a second switch-on then starts the helper without a prompt; final state recorded with helper stopped. No Windows login auto-start is present.
- **AC-06** Full checks/docs pass: tests, typecheck, docs tests, manifest check, validator, doctor, `git diff --check`; README, AUTOFISH, docs index, release note, spec/task and STATE updated; no commit/push/tag/release/publish.

## Non-goals

- Windows login auto-start (removed), Startup shortcuts, tray app, standalone `.exe`/installer (option 2), code signing, auto-update.
- macOS/Linux setup scripts.
- Starting helper without a user gesture on page load, or changing presence text/detection/timing/fishserve/sessions.
- Version bump, release, tag, merge or publish; renaming the Discord app.
