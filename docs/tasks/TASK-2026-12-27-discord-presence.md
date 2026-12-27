# TASK-2026-12-27 — Opt-in Discord status (Rich Presence) via a local helper (L2)

- **Task ID**: `TASK-2026-12-27-discord-presence`
- **Task Record**: `docs/tasks/TASK-2026-12-27-discord-presence.md`
- **Status**: **IMPLEMENTED — 3.9.136 candidate (unreleased, draft PR only).**
- **Ceremony Level**: 2 (Controlled) — external Discord RPC integration (opt-in), userscript + local helper components, public opt-in prefs/HTTP contract, candidate 3.9.136 prep for green CI.
- **Specification**: `docs/specs/2026-12-27-discord-presence.md`
- **Work Type**: Code Work
- **TDD Enforcement Mode**: disabled (project convention; behavior is covered by pure-module, helper integration and panel source/VM tests)
- **Execution Scope**: `src/presence.js`, `discord-presence.js`, `panel.js`, `build-userscript.js`, `types.d.ts`, `package.json`, `package-lock.json`, `tests/{presence,discord-presence,panel,panel-render}.test.js`, `dist/autofish.user.js`, `README.md`, `AUTOFISH.md`, `docs/{specs,tasks,reviews}/2026-12-27-discord-presence.md`, `docs/releases/3.9.136.{md,json}`, `docs/releases/archive/3.9.135.json`, `docs/releases/3.9.135.md`, `docs/README.md`, `docs/STATE.md`; no detector/timing/fishserve/Local capture change; 3.9.135 records/tags unchanged.
- **Execution State**: implemented on `freebuff/discord-presence` (feature commit `b101071`, candidate prep commit and click-to-edit follow-up on top; draft PR only); verified and live-checked 2026-12-27; 3.9.136 installed in Tampermonkey and the click-to-edit helper-address flow verified live on the installed build 2026-12-27; base 3.9.135 published 2026-12-27 remains immutable.
- **Next Action**: owner supplies a Discord Application ID to start the clean helper with `--app-id` and see the real Rich Presence card; owner reviews the draft PR; no merge/tag/release/publish.
- **Mapped `pk:tasks` Status**: implemented — draft PR (3.9.136 candidate)
- **Active Task Pointer**: `TASK-2026-12-27-discord-presence` (3.9.136 candidate, draft PR)
- **Owner / Current Actor**: `Buffy`
- **Current Actor**: `Buffy`
- **Start Time**: 2026-12-27 06:20 UTC
- **Current Revision**: 3.9.136 candidate, feature commit `b101071` + click-to-edit follow-up, build 1,494,709 / `20c089ff…`; base 3.9.135 published 2026-12-27; draft PR only
- **Owner instruction (2026-12-27)**: "pk:plan Brainstorm follow-up feature which is Discord integration opt-in, review what to decide the display about my behavior/status while im playing either fishing/focusing etc, or where am i , or when fishing whats good to display. investigate if capable for discord integration status. context im playing right now in ego(lite) browser use ego browserskill/agentic skill for you able to view, control, testing, install etc when you need, make it pk:auto until pr with no failing checks and use pk:perf and/or refactor when needed after implementation."
- **Authorization Checkpoint `AUTH-2026-12-27-discord-presence`**: Declared boundary: `--until pr` (draft PR ready for human review). Permitted actions in this run: local commits, feature-branch push, draft-PR creation. Milestone scope: this Task Record (Discord status opt-in + 3.9.136 candidate prep). Human-only: merge, tag, release, publish, deploy, rollback, Discord application creation. Source: owner instruction above, 2026-12-27.
- **Approved plan handoff**: `plan_path: docs/specs/2026-12-27-discord-presence.md`, `approver: owner (delegated design choices via the 2026-12-27 pk:auto instruction)`, `approval_event: 2026-12-27 owner instruction quoted above; direction A chosen and display table recorded in the spec`; digest recorded after the spec is finalized (read-only `validate-plan-handoff.sh` before Phase 3 when available).

## 1. Objective

Add an opt-in Discord status feature: the AutoFish panel shows what the player is doing (Fishing, Focus session, Paused + reason, Walking back, Waiting, Cooldown, Idle) and where (zone label) through Discord Rich Presence on stock Discord desktop, using an optional zero-dependency local helper (`discord-presence.js`) and a Discord Application ID supplied by the owner. Off by default; loopback only; no profile names, coordinates, secrets or catch stream. Keep fishing zero-server and `@grant none`.

## 2. In Scope

1. **Pure presence text (`src/presence.js`)**: `AutoFishPresence.activity(snapshot)` → `{details, state, start?}` or `null`; pause/focus/travel/cooldown/idle copy; 128-char clipping; `signature()`; no privacy-sensitive fields.
2. **Helper (`discord-presence.js`)**: 127.0.0.1 HTTP server (default 8732), CORS allowlist, validation, `/presence` + `/health`, Discord IPC (pipe discovery, handshake, SET_ACTIVITY/clear, PING/PONG, close handling), application ID via `--app-id`/`DISCORD_APP_ID`, 5-per-20 s coalescing queue, identical-payload suppression, 30 s stale clear, error codes, graceful shutdown, CLI.
3. **Panel (`panel.js`)**: `discordPresence`/`discordBase` prefs (off by default), `Discord status` toggle in `Alerts & capture`, status line (green/amber; click/Enter/Space opens an inline click-to-edit helper-address prompt like Local capture: prefilled address, `validDiscordBase` http(s)://host:PORT with port 1–65535, `GET /health` probe before saving, `Save & retry`, `Use default`, Cancel keeps the saved value, old helper cleared on change), tick hook before early returns (one boolean branch when off), change-triggered + 10 s heartbeat posts, 2.5 s timeout, retry/backoff, clear on toggle off/pagehide/unmount, `__panel.discord()` export, `host.dataset.discord`, tick-phase attribution and guard.
4. **Build/types**: include `src/presence.js` in `CORE_MODULES`; `types.d.ts` global; `npm run presence` script; rebuilt dist.
5. **Tests**: `tests/presence.test.js`, `tests/discord-presence.test.js` (real helper + fake IPC server + real HTTP), `tests/panel.test.js` source guards (and small VM checks if feasible).
6. **Docs/candidate prep**: spec, task, review, README (Optional Discord status + Development), AUTOFISH, docs index, STATE; 3.9.136 candidate manifest + release note, 3.9.135 manifest archived unchanged, 3.9.135 note managed block removed, package/lock version 3.9.136, rebuilt dist with 3.9.136; draft PR.

## 3. Explicit Non-Goals

- Creating the Discord application, uploading assets, Rich Presence buttons/images.
- Webhooks, bots, custom-status automation, self-bot tokens, OAuth, Vencord/arRPC.
- Catch-by-catch streaming, species, character/profile names, coordinates.
- Any detector/timing/threshold/fishserve/Local capture change; merge, tag, release or publish.

## 4. Acceptance Criteria

- **AC-01** Pure presence copy matches the display table for Flow/Timed running, focus pause, all known + unknown pause reasons, travel, waiting, cooldown, idle; 128-char clip; `start` only while running in integer seconds; zone fallback; null input → null; privacy-checked keys/strings.
- **AC-02** Helper HTTP: loopback bind; allowed origins CORS; foreign Origin 403; OPTIONS; 400 for bad JSON/size/fields/lengths; 405 for wrong method; `/health` shape.
- **AC-03** Helper IPC: handshake with app ID; SET_ACTIVITY payload mapping; identical post suppressed; clear → `activity:null`; no pipe → `discord-not-running`; close 4000 → `invalid-app-id`; no app ID → `no-app-id` with zero IPC attempts.
- **AC-04** Rate window/coalescing and stale-clear work with small test windows.
- **AC-05** Panel source contract: row, toggle, pref defaults, payload fields, heartbeat, timeout/retry, clear paths, status line/host dataset, `__panel.discord()`, tick phase/guard; enabled status line click/Enter/Space opens the inline helper-address prompt; `validDiscordBase` (trim, trailing `/` stripped, `http(s)://host:PORT` only, port 1–65535, IPv6 `[::1]`, no path/query/userinfo/spaces) rejects malformed input without saving; `probeDiscordHelper` requires `GET /health` with `ok:true` + `helper:'autofish-discord-presence'` before saving; unanswered addresses re-prompt with the `--port` start command; saving clears the old helper on change, resets state and retries; `Use default` fills the default address; Cancel keeps the saved address; stored pref validated on load/save.
- **AC-06** Disabled path returns before network/DOM work; no new panel interval; tick cost measured. **Met:** live tickPerf with pref off: `discord` phase 9.3 ms over 242 ticks (~0.04 ms/tick); no timers added.
- **AC-07** Focused + full tests, typecheck, docs tests, two identical builds, manifest check, validator, doctor, `git diff --check` all pass.
- **AC-08** Live ego lite check: helper health; live tab loopback POST (`no-app-id` path) without changing game state; candidate 3.9.136 toggle against mock-IPC helper goes green then clears; installed 3.9.136 in Tampermonkey with click-to-edit verified: bad port and missing helper rejected without saving, non-default 8790 saved after `/health` probe and old helper cleared, `Use default` restores 8732, Cancel keeps saved address; real pipe probe documented; real registered-app display recorded as limit.
- **AC-09** Docs/candidate prep complete; README has no `N tests` phrase; published 3.9.135 manifest/status/tags unchanged; 3.9.135 archived manifest byte-identical.
- **AC-10** Branch pushed; draft PR opened with evidence; CI green (test, typecheck, release); no merge/tag/release.

## 5. Verification Plan

- Focused: `node --test tests/presence.test.js tests/discord-presence.test.js tests/panel.test.js tests/fishserve.test.js tests/userscript.test.js tests/docs.test.js` (plus any affected suites).
- Typecheck: `node node_modules/typescript/bin/tsc --noEmit` in WSL.
- Build: `node build-userscript.js` twice; compare size + sha256; `node --check`.
- Full: `A4_REQUIRE_TAGS=1 node --test` in WSL.
- Docs/CI gates: `node scripts/check-release-manifest.js`, `bash scripts/validate-release-manifest.sh --root .`, `bash .promptkit/scripts/check-doctor.sh`, `git diff --check`.
- Live: ego lite space with the lofi.town tab (read-only state snapshots before/after); helper health + page loopback POST; candidate hot-swap toggle with mock IPC; cleanup.
- Performance: `__panel.tickPerf()` before/after with Discord off (disabled-path overhead) and a helper-side sanity check; record in review. Refactor pass after review findings.

## 6. Evidence & Results

- **Build**: `dist/autofish.user.js` 1,494,709 bytes / `20c089ff147f15cc0019eb509ac33ecfb929cbf9405dc97428988efcb4ae88f5` (two builds identical); header and stamped core 3.9.136; `node --check` passes.
- **Checks**: focused `tests/presence.test.js` + `tests/discord-presence.test.js` 22/22; `tests/panel.test.js` + those 164/164; `tests/panel-render.test.js` 88/88; `tests/userscript.test.js`, `tests/fishserve.test.js`, `tests/promptmask.test.js`, `tests/gift.test.js`, `tests/detector-health-guards.test.js` 126/126; full `A4_REQUIRE_TAGS=1 node --test` → 1286 tests, 1285 passed, 1 skipped (existing browser-gated), 0 failed; `npm run typecheck` (`tsc --noEmit`) exit 0; docs tests 4/4; validator `VALID` (candidate, 3 owners, 0 waivers); `node scripts/check-release-manifest.js` `MANIFEST_CONSISTENT` (candidate, asset deferred until tagged); doctor exit 0 (`docs-drift OK(10/10)`, `state-freshness WARN(near guard)` at 5947/6000 tokens — advisory, not stale); `git diff --check` clean; `dist` 1,494,709 / `20c089ff…` twice; `node --check` passes.
- **Refactor pass**: live check found the helper's first POST racing the asynchronous IPC handshake (amber 5 s flash although Discord answered). Added `waitConnected(1200)` and an async `presenceResponse`; tests hardened (first POST must be 200 / `invalid-app-id`), typecheck 0, live re-test green in 524 ms.
- **Performance**: with Discord off, `discordTick()` is one boolean branch (no DOM/network/timers); live `__panel.tickPerf()` on candidate with pref off: 242 ticks, `discord` phase 9.3 ms total (~0.04 ms/tick), `status` 21.3 ms, `render` 228.5 ms, guard 0. While on: change-driven + 10 s heartbeat; helper suppresses identical posts and coalesces bursts to 5/20 s.
- **Live (ego(lite), space 0 / page `p1`, 2026-12-27) — PASS**: loopback on installed 3.9.135 (`/health` 200; POST → 503 `no-app-id`; clear → 200; run unchanged 72 catches); candidate 3.9.136 hot-swap mounted (~0.6 s after `eval(dist)`), external resume walked "last seat in Winter Cottage" back to `winter-cottage` with the run carried (50 min, 81 catches), guard 0; off by default (pref false, host dataset absent, zero helper posts); toggle on via CDP row click → green `discord: on · Paused · Winter Cottage` (`Cast stalled`), then `Fishing · Winter Cottage / Flow · 52 min · 84 caught` (start 1798358182 kept); mock IPC received matching SET_ACTIVITY frames; toggle off → pref false, host dataset removed, IPC received `null`, run continued running with guard 0. Screenshot showed `v3.9.136` and green status line. Real Discord card with a registered Application ID not tested (no app ID); pref left off after the hot-swap check; temp mock helper stopped and temp files removed. Installed follow-up 3.9.136 in Tampermonkey (update page served local dist; clicked Update on the extension page): `__fish.version` 3.9.136, `__autofishInstalled` true, mounted, guard 0. Reload landed on the title screen and the run did not auto-continue; after Play, restored the Flow run via the panel API from the saved receipt (startedAt 1798358182435, fishingMs 7238237, catches 179) with last-seat return; travel completed to `winter-cottage`, run stayed running (180 catches, guard 0). Click-to-edit live PASS against real helpers on 8732 and 8790 (dummy app ID): Discord toggled on → warn `Discord rejected the application ID` with activity `Fishing · Winter Cottage / Flow · 122 min · 179 caught` (start 1798358182); status line role `button`, title `…; click to change the helper address`; prompt prefilled `http://127.0.0.1:8732` (Cancel / Use default / Save & retry); `http://127.0.0.1:99999` re-prompted `That is not a helper address…` and saved nothing; `http://127.0.0.1:8791` re-prompted `No AutoFish Discord helper answered at http://127.0.0.1:8791. Start "node discord-presence.js --port 8791"…` and saved nothing; `http://127.0.0.1:8790/` probed `/health`, saved base/pref 8790, cleared old 8732 (`active:false`) and posted to 8790 (`lastPostAt` updated; warn invalid-app-id); reopen prefilled 8790; `Use default` filled 8732 and `Save & retry` probed and saved 8732 (helper 8732 received the POST); Cancel kept 8732; Enter reopened the prompt. Demo helpers stopped; temp install server and screenshot removed. Final live state: installed 3.9.136, Discord enabled with default base 8732, clean helper left running on 8732 without an app ID → amber `discord: helper is running — start it with --app-id <your Discord app ID>`; run running, guard 0.
- **Review**: `docs/reviews/2026-12-27-discord-presence.md`.
- **PR / CI**: draft PR (opened after this commit; then pushed and CI checks watched); no merge, tag, release or publish.

## 7. Limits

- Real Rich Presence display on Discord needs a registered Discord Application ID (owner action); this run verifies the pipe with a dummy ID (Invalid Client ID), the full path against a mock IPC server, and the installed panel against real helpers on 8732/8790 with a dummy ID (warn `Discord rejected the application ID`).
- Chrome/Edge local network access permission is required for the page → helper fetch, the same requirement as Local capture.
- Presence shows the zone, not a seat or coordinates; buttons/assets are deferred.
