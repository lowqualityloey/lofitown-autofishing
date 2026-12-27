# TASK-2026-12-27 — Opt-in Discord status (Rich Presence) via a local helper (L2)

- **Task ID**: `TASK-2026-12-27-discord-presence`
- **Task Record**: `docs/tasks/TASK-2026-12-27-discord-presence.md`
- **Status**: **IN PROGRESS — 3.9.136 candidate (unreleased, draft PR only).**
- **Ceremony Level**: 2 (Controlled) — external Discord RPC integration (opt-in), userscript + local helper components, public opt-in prefs/HTTP contract, candidate 3.9.136 prep for green CI.
- **Specification**: `docs/specs/2026-12-27-discord-presence.md`
- **Work Type**: Code Work
- **TDD Enforcement Mode**: disabled (project convention; behavior is covered by pure-module, helper integration and panel source/VM tests)
- **Execution Scope**: `src/presence.js`, `discord-presence.js`, `panel.js`, `build-userscript.js`, `types.d.ts`, `package.json`, `package-lock.json`, `tests/presence.test.js`, `tests/discord-presence.test.js`, `tests/panel.test.js`, `dist/autofish.user.js`, `README.md`, `AUTOFISH.md`, `docs/specs/2026-12-27-discord-presence.md`, `docs/tasks/TASK-2026-12-27-discord-presence.md`, `docs/reviews/2026-12-27-discord-presence.md`, `docs/releases/3.9.136.md`, `docs/releases/3.9.136.json` (candidate), `docs/releases/archive/3.9.135.json` (moved unchanged), `docs/releases/3.9.135.md` (managed status block removal as in prior candidate prep), `docs/README.md`, `docs/STATE.md`, `docs/STATE-ARCHIVE.md` (archive flush if needed). No change to detector, timing, thresholds, fishserve, Local capture, or tags.
- **Execution State**: implementing on `freebuff/discord-presence` from `main` at `045ffbc`; 3.9.135 remains published and immutable.
- **Next Action**: implement M1–M5 per spec; verify; open draft PR; halt before merge/release.
- **Mapped `pk:tasks` Status**: in progress (In Review once draft PR opens)
- **Active Task Pointer**: `TASK-2026-12-27-discord-presence`
- **Owner / Current Actor**: `Buffy`
- **Current Actor**: `Buffy`
- **Start Time**: 2026-12-27 (NZST)
- **Current Revision**: base `main` `045ffbc`; branch `freebuff/discord-presence`
- **Owner instruction (2026-12-27)**: "pk:plan Brainstorm follow-up feature which is Discord integration opt-in, review what to decide the display about my behavior/status while im playing either fishing/focusing etc, or where am i , or when fishing whats good to display. investigate if capable for discord integration status. context im playing right now in ego(lite) browser use ego browserskill/agentic skill for you able to view, control, testing, install etc when you need, make it pk:auto until pr with no failing checks and use pk:perf and/or refactor when needed after implementation."
- **Authorization Checkpoint `AUTH-2026-12-27-discord-presence`**: Declared boundary: `--until pr` (draft PR ready for human review). Permitted actions in this run: local commits, feature-branch push, draft-PR creation. Milestone scope: this Task Record (Discord status opt-in + 3.9.136 candidate prep). Human-only: merge, tag, release, publish, deploy, rollback, Discord application creation. Source: owner instruction above, 2026-12-27.
- **Approved plan handoff**: `plan_path: docs/specs/2026-12-27-discord-presence.md`, `approver: owner (delegated design choices via the 2026-12-27 pk:auto instruction)`, `approval_event: 2026-12-27 owner instruction quoted above; direction A chosen and display table recorded in the spec`; digest recorded after the spec is finalized (read-only `validate-plan-handoff.sh` before Phase 3 when available).

## 1. Objective

Add an opt-in Discord status feature: the AutoFish panel shows what the player is doing (Fishing, Focus session, Paused + reason, Walking back, Waiting, Cooldown, Idle) and where (zone label) through Discord Rich Presence on stock Discord desktop, using an optional zero-dependency local helper (`discord-presence.js`) and a Discord Application ID supplied by the owner. Off by default; loopback only; no profile names, coordinates, secrets or catch stream. Keep fishing zero-server and `@grant none`.

## 2. In Scope

1. **Pure presence text (`src/presence.js`)**: `AutoFishPresence.activity(snapshot)` → `{details, state, start?}` or `null`; pause/focus/travel/cooldown/idle copy; 128-char clipping; `signature()`; no privacy-sensitive fields.
2. **Helper (`discord-presence.js`)**: 127.0.0.1 HTTP server (default 8732), CORS allowlist, validation, `/presence` + `/health`, Discord IPC (pipe discovery, handshake, SET_ACTIVITY/clear, PING/PONG, close handling), application ID via `--app-id`/`DISCORD_APP_ID`, 5-per-20 s coalescing queue, identical-payload suppression, 30 s stale clear, error codes, graceful shutdown, CLI.
3. **Panel (`panel.js`)**: `discordPresence`/`discordBase` prefs (off by default), `Discord status` toggle in `Alerts & capture`, status line (green/amber, click retry), tick hook before early returns (one boolean branch when off), change-triggered + 10 s heartbeat posts, 2.5 s timeout, retry/backoff, clear on toggle off/pagehide/unmount, `__panel.discord()` export, `host.dataset.discord`, tick-phase attribution and guard.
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
- **AC-05** Panel source contract: row, toggle, pref defaults, payload fields, heartbeat, timeout/retry, clear paths, status line/host dataset, `__panel.discord()`, tick phase/guard.
- **AC-06** Disabled path returns before network/DOM work; no new panel interval; tick cost measured.
- **AC-07** Focused + full tests, typecheck, docs tests, two identical builds, manifest check, validator, doctor, `git diff --check` all pass.
- **AC-08** Live ego lite check: helper health; live tab loopback POST (`no-app-id` path) without changing game state; candidate 3.9.136 toggle against mock-IPC helper goes green then clears; real pipe probe documented; real registered-app display recorded as limit.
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

(filled at completion: test counts, build hashes, live results, review outcome, PR URL, CI status)

## 7. Limits

- Real Rich Presence display on Discord needs a registered Discord Application ID (owner action); this run verifies the pipe with a dummy ID (Invalid Client ID) and the full path against a mock IPC server.
- Chrome/Edge local network access permission is required for the page → helper fetch, the same requirement as Local capture.
- Presence shows the zone, not a seat or coordinates; buttons/assets are deferred.
