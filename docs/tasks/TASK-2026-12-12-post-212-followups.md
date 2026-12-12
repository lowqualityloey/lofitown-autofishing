# TASK-2026-12-12 — ranked follow-ups after the PromptKit OS 2.12.0 work

- **Task ID**: `TASK-2026-12-12-post-212-followups`
- **Ceremony Level**: `2`
- **Status**: item 1 done; items 2–5 recorded with owners; items 6–7 deferred by the plan
- **Specification**: approved ranked plan in the 2026-12-12 thread (after commit `7fab6fd`, PromptKit OS 2.12.0 follow-ups, pushed)

## Plan handoff (item 5, #900)

- `plan_path`: `docs/tasks/TASK-2026-12-12-promptkit-212-followups.md` (the 2.12.0 record; this task extends it)
- `approver`: owner (in-thread approval of the ranked plan, 2026-12-12)
- `approval_event`: "Approve any subset and I will do it in a Build turn" → owner enabled the mission for this thread
- Validation: `bash .promptkit/scripts/validate-plan-handoff.sh --root . --plan docs/specs/2026-12-07-3.9.101-held-gate-fix-pass.md --legacy` → `LEGACY-UNVERIFIED` exit 0 (the shipped held-gate spec predates digest recording; it is readable but never execution authority). This record now carries the identity fields above so the next L2/L3 handoff can bind a digest.

## Item 1 — Harden the CI browser-launch test (done)

- Push run `48926169462` (commit `7fab6fd`): `test` job failed with `Chrome did not publish a readable debugging port`; `typecheck` and `release` passed. Full rerun: all three jobs green. One-time runner start problem.
- Fix in `tests/trophy-layout-browser.test.js`: port wait 10 s → 30 s; Chrome stderr captured (tail 2,000 chars) and printed in the error with `childExit` and the last read error; `--disable-dev-shm-usage` and `--no-sandbox` added; one launch retry; test timeout 30 s → 90 s. Each retry uses a fresh profile dir (`chrome-0`, `chrome-1`) and waits for the failed child to exit (5 s cap) before the next try, so a wedged first Chrome cannot hold the port or the profile lock.
- Proof (WSL, no real Chrome here — the test skips locally): a fake-browser probe using the same launch/read logic failed attempt 1 with the wedged-start message in the error, confirmed both probes used distinct profiles, then launched on attempt 2 (`RESULT: retry with fresh profile recovered`, exit 0). A separate wait probe confirmed `waitForExit` tracks a slow (1.5 s) exit and a killed child. The real browser path is proven by CI on the next push.

## Item 2 — Live gates (owner-present; not closable from here)

- Town Key live dismissal (3.9.112) and A1 shiny-star live scrub (3.9.111) both state "not observed / not passed" in `docs/STATE.md` §1 and §3A. Neither can be closed without the live game and a gift episode / shiny capture, which need the owner in the game.
- If either gate stays open at the next release, record it as a schema-v2 waiver on the next manifest (`docs/releases/next-manifest-v2.example.json.tmpl`) instead of free text.
- Next action (owner, during play): run one live gift episode and one shiny capture; paste the `gift reveal click` log line and card screenshot here.

## Item 3 — Held-gate fix pass (status corrected)

- The spec header already records the truth: "R1 + H1 IMPLEMENTED AND INCLUDED IN 3.9.110 (2026-12-10)". Verified in code today: `src/receipt.js` accepts `t` as the attempt wall clock (`attemptAt`, preferring `startAt`); `src/detector-health.js` raises `dial-recovery-failed` only for a current timed failure (≤30 s, not superseded by a later lock). 43/43 focused tests passed at publication.
- C1, A1, A2, A3 and D1 remain DRAFT and need live evidence (clean dial baseline, true device-pixel canvas, tick windows, CPU profile, species capture). No code change made here; the remaining workstreams stay as written.
- §7 item 9 in `docs/STATE.md` should read "R1+H1 shipped in 3.9.110; C1/A1/A2/A3/D1 DRAFT" — see the STATE note in this change.

## Item 4 — Field watches (owner, during play)

- §7 item 5 (anywhere-prompt false positives at untested sizes; v3.9.74 fullscreen smoke) and §7 item 13 (friend's exact viewport; a real catch on the 3.9.109 build) need live play. No code change unless a finding appears.

## Items 6–7 — deferred by the plan

- Item 6 (opt-in guards #883/#856/#857): the plan says "deliberate trial only" and "Do only if wanted". Not adopted; `invocation SKIP(opt-in absent)` stays expected.
- Item 7 (intake refresh): cosmetic `provenance SKIP(legacy-partial)` in the gitignored `PROMPTKIT.md`. Not done.

## Verification evidence

- `node --check tests/trophy-layout-browser.test.js` → pass
- `node --test tests/trophy-layout-browser.test.js` (local) → skipped (no Chrome in WSL); fake-browser probe → retry recovered, exit 0
- `bash .promptkit/scripts/validate-plan-handoff.sh --legacy` on the held-gate spec → `LEGACY-UNVERIFIED`, exit 0
- Full suite, typecheck, doctor, `git diff --check`: see the session report for this build
