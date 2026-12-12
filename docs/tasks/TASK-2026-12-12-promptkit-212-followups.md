# TASK-2026-12-12-promptkit-212-followups — PromptKit OS 2.12.0 follow-ups

- **Task ID**: `TASK-2026-12-12-promptkit-212-followups`
- **Ceremony Level**: `2`
- **Status**: implemented, pending owner review (uncommitted by instruction)
- **Specification**: approved plan in the 2026-12-12 thread (ranked follow-ups 1–7 after the 2.11.0 → 2.12.0 courier upgrade, commit `ed9cbb6`)

## Objective

Close the two findings the 2.12.0 checks newly expose, and prepare the rest so the next release uses them.

## Acceptance criteria

- [x] AC-1 `docs/STATE.md` is under the state guard again (`state-freshness OK`: 145 lines / 5,352 tokens; was 5,916 / 148). The three 2026-12-07 Section 8 rows moved byte-for-byte to `docs/STATE-ARCHIVE.md` under `## Archived 2026-12-12 (PromptKit 2.12.0 checkpoint)`; the Section 1 Status line no longer carries the prior-release clause (its extra version tokens also failed the new visible-status audit).
- [x] AC-2 `docs/releases/3.9.112.json` lists `README.md`, `docs/STATE.md`, `docs/releases/3.9.112.md` in `status_owners` (schema stays `"1"`, no other field changed); each owner carries an identical `RELEASE-STATUS` block. README `Current release:` and `Shipped:` lines now name 3.9.112 / 2026-12-11; the 3.9.107 text is kept as a labelled prior-release paragraph. `bash scripts/validate-release-manifest.sh --root .` → `VALID|...|OWNERS=3`.
- [x] AC-3 Vendored `scripts/validate-release-manifest.sh` re-copied from the installed 2.12.0 kit (`tests/vendor-drift.test.js` compares SHA-256).
- [x] AC-4 CI release job pins `promptkit-os@2.12.0`, sets `ENGINE_ID_EXPECTED_SHA` (2.12.0 tarball digest `33ab906e…acb51f`) and `PK_DOCTOR_GH_TIMEOUT=30` on both doctor steps, and raises `timeout-minutes` 8 → 10.
- [x] AC-5 Schema-v2 preparation for the next release: `docs/releases/next-manifest-v2.example.json.tmpl` (candidate shape, empty waivers/timestamps) plus the CHECKLIST v2 rules. The published 3.9.112 manifest was not rewritten.
- [x] AC-6 Digest-backed plan handoff: this record is the pilot. Fresh-session instruction is in the handover below; `validate-plan-handoff` is to be run at the next L2/L3 handoff.

## Audit pass 2026-12-12 (items 1–7 re-checked against the approved plan)

| Plan item | Verdict | Evidence |
| --- | --- | --- |
| 1. Checkpoint shrink | **Done** | `state-freshness OK` — 145 lines / 5,352 tokens (was 5,916 / 148, guard 6,000 / 500). Three 2026-12-07 Section 8 rows archived byte-for-byte in `docs/STATE-ARCHIVE.md`. |
| 2. Manifest owners + README lines | **Done** | `status_owners` = `README.md`, `docs/STATE.md`, `docs/releases/3.9.112.md`; matching `RELEASE-STATUS` blocks in all three; README `Current release:` / `Shipped:` now 3.9.112 (3.9.107 kept as a labelled prior-release paragraph). Online `doctor --release` → `release-consistency MATCH` on all five surfaces, exit 0 (below). |
| 3. Schema v2 from next release | **Template-prepared** | The published `docs/releases/3.9.112.json` stays `schema_version: "1"` — only `status_owners` changed, no v2 field added. `docs/releases/next-manifest-v2.example.json.tmpl` carries `waivers`, `source_published_at` / `mirror_published_at`, `approval_recorded_at`; proven against the installed 2.12.0 validator (candidate shape valid; valid waiver accepted; late `approved_at` and wrong `defer_to` rejected). |
| 4. Fresh session + plan digest | **Handed off** | This session cannot restart itself. The verbatim handover text below starts a fresh chat on the 2.12.0 disk rules and binds the next L2 plan with `plan_path + plan_sha256 + approver + approval_event` via `validate-plan-handoff.sh` (#900). |
| 5. Pin engine identity + bound CI time | **Done** | `.github/workflows/test.yml`: courier pinned `promptkit-os@2.12.0`, `ENGINE_ID_EXPECTED_SHA=33ab906e…acb51f`, `PK_DOCTOR_GH_TIMEOUT=30` on both doctor steps, job `timeout-minutes` 8 → 10 (7 × 35 s = 245 s worst case, #899). |
| 6. Opt-in guards (#883, #856, #857) | **Optional — deferred by the plan** | The approved plan heads this item "### 6. Optionally install the opt-in guards" — the word "Optionally" makes it elective, unlike items 1–5 which read as directives. Recorded reason: solo project, manual releases; the consumer pre-commit hook (#856) can block commits, so it needs a deliberate trial first. `invocation SKIP(opt-in absent)` stays expected until adopted. |
| 7. Intake refresh | **Optional — deferred by the plan** | The approved plan heads this item "### 7. Optionally refresh the partial intake" (truncated in the approval copy; the heading carried the same "Optionally" qualifier as item 6). Recorded reason: `provenance SKIP(intake-status: legacy-partial)` is cosmetic, it adds no release safety, and `PROMPTKIT.md` is gitignored so the refresh would be local-only. |

### Online release doctor (2026-12-12, WSL, `gh` authenticated as `lowqualityloey`)

`ENGINE_ID_EXPECTED_SHA=33ab906e…acb51f PK_DOCTOR_GH_TIMEOUT=30 bash .promptkit/scripts/check-doctor.sh --release` → exit 0:

```
stage release-local: match
stage release-tag: match
stage release-github: match
stage release-assets: match
release-consistency	MATCH	verdict=MATCH manifest=MATCH package_version=MATCH git_tag=MATCH github_release=MATCH asset_hash=MATCH
```

`github_release=MATCH` proves the GitHub release, tag and asset checks ran online (not skipped).

- **Item 3 as a live change** — the plan says "Do not rewrite the published 3.9.112 manifest. Apply from the next release." Waivers/split timestamps therefore apply to the *next* manifest only (template ready, AC-5).
- **Item 4 (fresh session)** — the owner starts a new chat; this session cannot reload its own rules. Handover text below.
- **Item 6 (opt-in guards)** — optional by the plan's own heading ("Optionally install the opt-in guards"): human-only shell guard (#883), consumer pre-commit hook (#856), invocation adapters (#857). Solo project, manual releases; the pre-commit hook can block commits, so it needs a deliberate trial first.
- **Item 7 (intake refresh)** — optional by the plan's own heading ("Optionally refresh the partial intake"): `intake-status: legacy-partial` in the gitignored `PROMPTKIT.md` still reports `provenance SKIP`; cosmetic, no release safety.

## Verification evidence

- `bash scripts/validate-release-manifest.sh --root .` → `VALID|MANIFEST=docs/releases/3.9.112.json|STATUS=published|OWNERS=3`, exit 0
- `node scripts/check-release-manifest.js` → `MANIFEST_CONSISTENT ... size=1030679|sha256=1c0f87ac…`, exit 0
- `bash .promptkit/scripts/check-doctor.sh` → exit 0; `state-freshness OK` (145 lines / 5,352 tok); `engine-identity OK` pinned by `ENGINE_ID_EXPECTED_SHA`
- `bash .promptkit/scripts/check-doctor.sh --release --offline` → exit 0; `release-consistency INCOMPLETE` by design offline, `manifest=MATCH package_version=MATCH git_tag=MATCH asset_hash=MATCH github_release=SKIP(network)`
- `bash .promptkit/scripts/check-doctor.sh --release` (online, `gh` authenticated) → exit 0; `release-consistency MATCH` on all five surfaces (evidence block above)
- Schema-v2 template proven against the installed 2.12.0 validator: candidate bump shape valid (HEAD SHA in `commit_sha`, `approval_ref` empty, waivers empty); published v2 copy with one valid waiver → zero `MANIFEST_FIELD` errors; waiver with `approved_at` after manifest `approved_at` rejected; waiver with `defer_to` not later than `version` rejected. Test copies were deleted; only `docs/releases/3.9.112.json` remains in the glob.
- `schema_version` of the published manifest confirmed `"1"` (read back after the owner edit); `git diff` shows only the `status_owners` lines changed in that file.
- `npm run typecheck` → exit 0; `node --test` → 963 pass / 0 fail / 1 skipped; `git diff --check` clean; rebuild leaves `dist/autofish.user.js` unchanged.

## Handover (item 4)

Start a fresh chat and paste:

> Read `AGENTS.md` and `docs/STATE.md` from disk (PromptKit OS 2.12.0). The 2.12.0 follow-ups are implemented and uncommitted in the working tree (`git status`). First action: run `bash .promptkit/scripts/check-doctor.sh` and confirm `state-freshness` is `OK` and `engine-identity` is `OK`, then review the diff. Do not commit or push until I say so. On the next Level 2 plan, record `plan_path + plan_sha256 + approver + approval_event` and validate with `bash .promptkit/scripts/validate-plan-handoff.sh` at handoff (issue #900); Level 0/1 stays exempt.
