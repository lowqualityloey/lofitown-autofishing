# Project Architectural Profile (`PROMPTKIT.md`)

> **Instructions for AI**: Read this file during every session. Adhere strictly to the project domain boundaries, commands, documentation targets, and non-negotiable architectural rules defined below. Placeholders marked `[e.g. ...]` are **intake questions, not defaults**: when a value is unknown, report it to the user via the bounded intake (`protocols/discovery-intake.md`) instead of inventing a value.

## 0. PromptKit OS Profile
- **Profile**: balanced
- **Profile written**: 2026-10-27
- **Engine**: `./.promptkit` (PromptKit OS 2.12.1 courier install; this line is manual and the installer never rewrites it — the authoritative stamp is the `Engine:` line in `AGENTS.md`)
- **Description**:
  - `lite`: 6 utility workflows (route, debug, commit, checkpoint, sync, profile) <1,500 tok, 80% value — onboarding
  - `balanced`: the full 26-workflow set, Level 0-3 adaptive ceremony (default) — teams, production
  - `turbo`: experimental, Balanced + parallel subagent waves, up to ~2x measured token cost, still requires human L3 approval
- **Upgrade Path**: courier install, upgraded with the node courier plus `bash .promptkit/init.sh`; `pk:profile` switches the running profile. `npx promptkit-os@latest --update` **fails in this UNC workspace** (Git Bash starts `cmd.exe` there, so the courier sees no `.promptkit/`, and `init.ps1` is then blocked as an unsigned script). Working command: `cd /tmp && npm pack promptkit-os@latest && tar xzf promptkit-os-*.tgz`, then from the project root `node /tmp/package/bin/promptkit-os.js --update --balanced && PROMPTKIT_NO_INTERACTIVE=1 bash .promptkit/init.sh --balanced --engine-version=v<version>`.


status-cards: on
> `status-cards: on` (default) emits the 3-line telemetry card on completion; `off` suppresses the decorative card only — `> [!IMPORTANT]` / `> [!WARNING]` halts still fire. A missing line means `on`.

card-style: clean
> `card-style: clean` (default) uses borderless CommonMark `---` + `>` callouts; `gfm` uses GitHub alerts (`markdown` deprecated alias); `framed` uses open-right CLI box borders; `off` disables decorative framing while preserving text.

ai-attribution: host-default
> `ai-attribution: host-default` (default, and the behavior when the line is missing) leaves attribution to the host harness. `off` instructs PromptKit to omit unsolicited AI co-author trailers, generated-by signatures, and promotional footers from newly prepared commit messages and PR/issue bodies — while preserving legitimate human co-authors, authorship identity, required notices, and repository-mandated disclosures. A conflict between `off` and a required notice is surfaced, never silently resolved. This preference is a PromptKit policy instruction only: it cannot override higher-priority harness instructions, and it does not control publication paths PromptKit does not manage.

size: small
intake-status: legacy-partial
intake-record: N/A (brownfield passive scan; no intake record)
verify-surface: none
> `size:` and `intake-status:` are written by `pk:onboard` (greenfield Phase 0 interview, or a brownfield estimate marked `legacy-partial` when fields predate intake). `unanswered` or `partial` instructs `pk:plan` Step 0 to run the bounded intake in `protocols/discovery-intake.md` before proposing architecture. Never guess these values.
> `verify-surface:` names the preferred done-gate target recorded by `workflows/verify-bootstrap.md` Phase 4 — the `verify/` surface that `pk:ship` / `pk:fix` / `pk:review` gates prefer when present. `none` (default) leaves gates on their standard oracles. Never guess this value.
> `Profile written:` records when this profile was authored. It is profile-authoring provenance, not an engine-installation timestamp, and it must never be guessed. The date does not establish installation status: the profile remains valid when the engine is external to or absent from this repository. An existing valid date is preserved when the installer reruns; a rerun does not restamp it. During migration, a legacy `Installed` date is retained rather than replaced with today's date. The field does not track an exact last-modified time. Engine identity and version provenance are separate: the resolved kit root in `Engine:`, the installer's `Engine: <ver> (<sha>)` directive stamp, and the `Engine Version` row in `docs/STATE.md`.
> `intake-record:` is the project-relative path to the Intake Record (`protocols/discovery-intake.md` §G). A missing line is valid for profiles created before this field existed; a completed intake should reference an existing record. Never guess this value.

state-guard: lines=500 tokens=6000 commits=25
> `state-guard:` bounds `docs/STATE.md`. The defaults are written out here so no session has to infer them. Flush to `docs/STATE-ARCHIVE.md` at 90% of either size guard (450 lines or 5,400 tok), and never write past 100% (500 lines / 6,000 tok). A `commits=25` gap since the last `docs/STATE.md` change also triggers a flush. Measured 2026-12-14: 140 lines / 4,906 tok. `off` disables the guard.

state-retention: live file keeps the current position plus the two most recent sessions
> `state-retention:` is this project's archive rule, so `pk:checkpoint` never infers a boundary from an older `## Archived` section.
> - **§8 Session Continuity Log**: archive every finished row except the two newest **rows**; rows sharing a date count separately, so an older same-day row can move. A row for the session in progress (dated today) is never archived.
> - **§9 Session Spend Ledger**: archive the spend row of any session whose §8 row was archived, plus any row older than 30 days.
> - **§2 Milestone & Task Progress**: archive checked (`- [x]`) items only, as one contiguous block that ends at the last checked item.
> - **§5 Known Blockers, Risks & Open Questions**: never archived automatically. `resolved` has no machine-readable marker in that section, so an owner removes or rewrites a resolved entry by hand; `scripts/state-archive.js` leaves §5 byte-identical.
> - **Never archive** §3, §4, §4A, §5, §6, §7, the `RELEASE-STATUS` block, or §1 while it states the current position.
> - **Shape**: whole contiguous blocks only, appended byte-for-byte under `## Archived YYYY-MM-DD` in live-file order. No renumber, re-sort or reword. Record pre/post lines and tokens in the new §8 row.

---

## 1. Project Overview & Domain
- **Project Name**: lofi.town AutoFish (`lofitown-autofishing`)
- **Domain / Purpose**: A self-contained Tampermonkey userscript that plays the lofi.town fishing loop — cast, reel, and press the spinning dial — plus an optional zero-dependency local Node server (`fishserve.js`) for session records, catch snapshots, overnight capture, and morning reports.
- **Primary Users**: lofi.town players who want automated fishing; the project owner/operator running the local capture service.

---

## 2. Active Technology Stack
- **Language & Runtime**: JavaScript (CommonJS for Node scripts and the build; browser globals in the userscript); Node.js v26.15.0 in the current WSL workspace; no dependencies, no bundler, no `engines` pin.
- **Frontend Framework**: None. In-game DOM panel in a shadow root (`panel.js`); static `install.html`.
- **Styling & Design System**: Plain CSS inside the shadow root; no design system, preprocessor, or CSS framework.
- **State & Data Fetching**: `localStorage` for per-profile preferences, daily budget, catch ledger, and attempt store; `fetch` for optional fishserve capture; no client state library.
- **Backend & Database**: Optional zero-dependency Node HTTP server (`fishserve.js`) bound to `127.0.0.1`; CSV files (`sessions.csv`, `catches.csv`) and JSON snapshots (`data/runs/`); no database or ORM.
- **Testing**: Node.js built-in test runner (`node --test`), 52 test files (69 files) under `tests/`; dev-only JSDoc static type-checking (`npm run typecheck` via `typescript@7.0.2`; `fake-indexeddb` and `jsdom` back the DOM and storage tests; `tsconfig.json` with `checkJs: true`, `strictNullChecks: true`, and `types.d.ts`).

---

## 3. Project Commands & Evidence-Gated Verification
PromptKit OS enforces Evidence-Gated Verification. Every completion claim requires executed evidence matching the task ceremony level.
- **Shell constraint**: `npm` cannot run from this Git Bash shell on the UNC path — it starts `cmd.exe`, which cannot use the share — so run it inside WSL: `wsl.exe -d Ubuntu -- bash -lc 'cd /home/heyloey/personal/lofitown-autofishing && <command>'`. A bare `node` from Git Bash is fine.
- **Fast Tier (Level 0/1)**: `node --check <changed-file>` (syntax check) + `wsl.exe -d Ubuntu -- bash -lc 'cd /home/heyloey/personal/lofitown-autofishing && node node_modules/typescript/bin/tsc --noEmit'`.
- **Required Tier (Level 1/2)**: `wsl.exe -d Ubuntu -- bash -lc 'cd /home/heyloey/personal/lofitown-autofishing && node node_modules/typescript/bin/tsc --noEmit && node --test'` (do not pass `tests/`, which fails on some Node 24 builds).
- **Extended Tier (Level 2/3)**: the Required Tier, plus `node build-userscript.js` (the suite includes a committed-dist freshness guard).
- **Cross-OS Execution Bridge (Optional)**: N/A — the browser runs on the host; the optional capture server can run in WSL/Linux.

### 3a. Active Stack Playbooks (JIT Loaded)
> Candidate manifests detected by `pk:onboard` map to bounded playbooks in `docs/stacks/`. Loaded strictly just-in-time; never loaded all at once.
- **Active Playbooks**: N/A (vanilla JavaScript + Node; no matching stack playbook)

- **Standard Commands**:
  - **Install**: `wsl.exe -d Ubuntu -- bash -lc 'cd /home/heyloey/personal/lofitown-autofishing && npm ci'` (dev-only `typescript@7.0.2`, `jsdom`, and `fake-indexeddb`; zero runtime dependencies; plain `npm ci` fails from this shell on the UNC path)
  - **Typecheck**: `npm run typecheck` (`tsc --noEmit`)
  - **Dev Server**: `FISHSERVE_PORT=8741 node fishserve.js` (optional local capture server; binds loopback)
  - **Test**: `node --test`
  - **Build**: `node build-userscript.js`
  - **State Archive Flush**: `node scripts/state-archive.js [--dry-run]` (applies the `state-retention:` rule to `docs/STATE.md`, appends to `docs/STATE-ARCHIVE.md`, prints PRE/POST lines and tokens)
  - **Release Check**: `node scripts/release.js --check` (after a tag; verifies source and public mirror assets)
  - **Overnight Report**: `node scripts/overnight-report.js`
  - **Sync Main**: `node scripts/sync-main.js`

---

## 4. Monorepo & Workspace Topology (If Applicable)
> Set to `N/A (Standalone Repository)` if not operating within a multi-package monorepo.

- **Workspace Manager**: N/A (Standalone Repository)
- **Package Graph & Directory Map**: N/A
- **Scoped Workspace Commands (`--filter`)**: N/A
- **Strict Architectural Import Boundaries**: N/A

---

## 5. Active MCP Capabilities (Optional)
> Record detected or configured Model Context Protocol (MCP) servers. PromptKit OS follows a **Progressive Enhancement** model. When unavailable, assistants fall back to structured Markdown and terminal CLI commands with zero errors.

- **Reasoning / Scratchpad MCP**: N/A
- **Documentation / Web Reader MCP**: N/A
- **Task Tracking System**: Local Markdown (`docs/tasks/` + `docs/STATE.md`), with GitHub used for PRs and releases.
- **Task Tracking Selector (machine-readable)**: `tracking: local` (options: `local|github|jira|linear`; Jira/Linear = manual import, board is projection only, Local Task Record authoritative)
- **Milestone Vault MCP**: `loey_space` (`mcp__loey_space__heyloey_done`) for milestones only, per `AGENTS.md`; optional.
- **GitHub MCP**: N/A (git/gh used directly; no MCP server configured)
- **Database MCP**: N/A
- **Browser / UI MCP**: N/A (live game verification is manual)
- **Execution Precedence**: Native MCP Tools $\rightarrow$ Native IDE Search/Edit Tools $\rightarrow$ Terminal CLI Commands $\rightarrow$ Structured Markdown Fallback

### 5a. LSP Capabilities (Optional)
- **LSP Enabled**: false
- **LSP Servers**: none
- **Evidence Source**: not measured

---

## 6. Documentation & Artifact Storage Paths
All artifacts generated by PromptKit workflows must be saved to these host project paths:
- **Architectural Decision Records (ADRs)**: `docs/adrs/` (on demand; the current decision log is `docs/STATE.md` §6)
- **Technical RFC Specs**: `docs/specs/`
- **Incident Post-Mortems (RCAs)**: `docs/rca/`
- **Technical Spikes & Benchmarks**: `docs/spikes/` (current spike write-up: `SPIKE.md`; reviews: `docs/reviews/`)
- **Design Tokens & UI Specs**: `docs/design/` (current panel design: `docs/specs/2026-10-27-in-game-panel-design.md`)
- **Data Models & Schemas**: `docs/data/` (runtime data is gitignored)
- **Authentication & RBAC Matrices**: N/A — no accounts or authentication
- **API Contracts & Envelopes**: `docs/api/` (fishserve endpoints are documented in `README.md` and `AUTOFISH.md`)
- **Test Strategy & Plans**: `docs/tests/` (current evidence: `tests/` and `docs/reviews/`)
- **Release Checklists & Reports**: `docs/releases/`
- **Task Records (Task Breakdowns)**: `docs/tasks/`
- **State Tracker**: `docs/STATE.md`
- **Reviews & Live Verification**: `docs/reviews/`
- **Screenshots**: `docs/images/`

### Standard Root Documentation (Optional / Detected)
> Pre-existing repository documentation detected during `pk:onboard` or `context-sync`. PromptKit respects these as authoritative references. When a detected document contradicts a confirmed decision, the Intake Record owns one divergence row per contradiction (`protocols/discovery-intake.md` §G); this section links that record and never states a precedence claim without a source reference.
- **Architecture Blueprint**: `AUTOFISH.md` (engineering notebook and design decisions)
- **Strategic Roadmap**: N/A
- **Operations Runbook**: `README.md` (install, run, overnight capture, releases)
- **Code Style Guide**: Plain CommonJS + browser globals (`// @ts-check` + JSDoc + `types.d.ts`, `strictNullChecks: true`, `noEmit: true`); no transpiler or runtime dependencies
- **Host Documentation Divergence**: N/A

---

## 7. Non-Negotiable Architecture Rules & Guardrails (scope each item to the applicable stack; mark `N/A - <reason>` where not applicable)

> **Provenance**: every seeded item below is a **derived PromptKit baseline**, not a human-approved decision. An item becomes project policy only when its `Source:` tail cites a `DECISION-<spec-slug>-<nnn>` ID or an explicit policy path; keep the tail accurate when editing. An unchecked `[ ]` item is a proposal, never accepted policy.

- [ ] **Zero `any` / Loose Casting** — Dev-only JSDoc type-checking (`tsc --noEmit` + `types.d.ts` with `strictNullChecks: true`) is active; `noImplicitAny` stays `false` for legacy DOM/canvas code (`DECISION-jsdoc-typecheck-001`). — Source: `DECISION-jsdoc-typecheck-001` (`docs/specs/2026-11-27-jsdoc-typecheck-and-architecture.md`)
- [ ] **No Business Logic in UI** — Core detection, timing, ledger, diagnostics, and frame loop live in `src/*.js` + `autofish.js`; `panel.js` dispatches to them and owns presentation/control state. — Source: derived PromptKit baseline
- [ ] **Database Invariants First** — N/A - no relational database; CSV/JSON files only. — Source: derived PromptKit baseline
- [ ] **WCAG 2.2 AA Compliance** — Some panel controls support keyboard activation; a full WCAG 2.2 AA audit has not been performed. — Source: derived PromptKit baseline
- [ ] **Deterministic Error Handling** — Storage and network reads degrade best-effort; there is no central `Result<T, E>` or error boundary. — Source: derived PromptKit baseline
- [ ] **Anti-Slop & Structured Scannable Output** — Output status updates, plans, and diffs in structured scannable markdown (tables, checklists, short bullets). Prohibit long narrative conversational essays. — Source: derived PromptKit baseline
- [ ] **Absolute Secret Hygiene & `.env.example`** — No secrets or `.env` are committed; `fishserve` binds `127.0.0.1`. — Source: derived PromptKit baseline
- [ ] **Context Window Reset Threshold (~30 Turns)** — When the conversation approaches ~30 turns or high token saturation, run `pk:checkpoint` to synchronize `docs/STATE.md` and recommend continuing in a fresh session via `pk:route`. — Source: derived PromptKit baseline
- [ ] **Standardized Human Action Callouts** — When terminating a turn that requires user decision, approval, or local action, terminate with a high-contrast `> [!IMPORTANT]` block titled `### 🛑ACTION REQUIRED:`. If blocked, terminate with `> [!WARNING]` titled `### 🚫BLOCKED:`. — Source: derived PromptKit baseline
- [ ] **Strict Milestone Git Boundaries** — Never start a new milestone or major task phase carrying this task's own uncommitted changes (pre-existing dirt is surfaced and recommended for commit, never a stall reason). Upon completing a milestone, run test verification, stage atomically (`pk:commit`), update `docs/STATE.md`, and obtain human confirmation with `> [!IMPORTANT]` before proceeding. — Source: derived PromptKit baseline
<!-- Optional: Uncomment if using GitHub Issues or external issue tracker -->
<!-- - [ ] **Issue Tracker Synchronization**: Decompose all feature milestones and bugs into atomic issues with Gherkin AC via `pk:tasks` before active coding. Commits must reference issue IDs (`Closes #N`). -->

preset: solo-fast
profile: balanced
tracking: local
