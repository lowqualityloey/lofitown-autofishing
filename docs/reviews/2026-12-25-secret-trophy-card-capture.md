# Review note — Secret trophy card capture (2026-12-25)

- **Task**: `TASK-2026-12-25-secret-trophy-card-capture` (spec `docs/specs/2026-12-25-secret-trophy-card-capture.md`, unchanged, digest preserved).
- **Run**: `pk:auto --until pr`, authorization `AUTH-secret-trophy-card-capture-20261225` (owner instruction "1 Pk:auto until pr").
- **Scope reviewed**: `autofish.js`, `src/loop.js`, `panel.js`, `types.d.ts`, tests, rebuilt `dist/autofish.user.js`, docs and Task Record against base `dcf26a8`.

## Fresh-eyes audit findings and fixes

The single audit pass found three correctness blockers. All were fixed before commit, each with a new regression test.

1. **Slot pixels aliased the shared WebGL read buffer.** `readUIgl` returns the reused `glBuf`, and `sampleTrophyFrame` stored that view, so the next settle read overwrote the stored slot (and `picked.raw` / `F.lastCardInnerRaw` shared the same buffer). Fix: `sampleTrophyFrame` and `pickSettledCardSurface` now copy the pixels into an owned `Uint8ClampedArray`; a new test uses one reused read buffer (WebGL style) and checks the stored slot pixels survive a later prompt read and still encode as a settled snapshot.
2. **Mismatch did not fail closed when a usable slot existed.** A validated probe with the node gone and strict pixels set `cardNodeMismatch` but the slot path could still store the PNG. Fix: the mismatch branch clears the local slot and `F.trophySlot`; the encoder stores no PNG and reports the existing reason (`card-dismissed-before-settle` when the node was seen, `no-card-frame` otherwise). A new test covers mismatch with a stored slot.
3. **Stale card-node timeline produced false pre-text diagnostics.** The timeline survived catch completion, so a later lost attempt without a new dial window could write a bogus `pre-text` entry. Fix: `clearTrophyFrame` clears the timeline at every trophy capture exit and the non-trophy catch path clears it too; a new test checks both paths.

Smaller fixes from the same pass:

- `trophy settle timeout` event now includes `reason` (`inner-not-settled`), matching the ring entry and AC-09.
- `TROPHY_SLOT_GAP_MS` raised from 140 to 143 ms so sampling stays at or below 7 Hz (AC-10).
- Removed the unused `F.trophySlotAt`.
- Structural test in `tests/timing.test.js` updated for the owned-copy call while keeping the uiCanvas-only intent.
- Task Record and README corrected: focused count is 27/27 for the two Secret files, 260/260 for the eight focused files, build 1,247,593 bytes.

Non-blocking notes left as-is: the capture lifecycle state lives on `F` in `autofish.js`, consistent with the rest of the file; the behavior test file is large. None changes behavior or AC coverage.

Follow-up (2026-12-25): the timeout event, capture-failed event and ring entry now share one builder, `trophyDiagBuild`, which returns the ring entry plus the common event payload. Event data is unchanged; the behavior test now pins the exact key sets of both events. `dist/autofish.user.js` is 1,247,703 bytes after this change (the 1,247,593 bytes above is the earlier committed build). Focused tests pass (260/260); one timing structural regex was updated to the builder name with its intent kept.

## Candidate prep and failed manifest check (2026-12-25, owner option 1)

PR #39 CI `test` failed on commits `5e6eb03` and `f05bf36` (pre-rewrite SHAs `24cb59d` and `8ff9a94`; see the Task Record attribution-rewrite note) at step "Manifest matches package.json and the committed build" (the `typecheck` job passed; `release` is skipped on pull requests). Local reproduction `node scripts/check-release-manifest.js` exited 1 with `MANIFEST_DRIFT|asset_size_bytes|expected=1247703|found=1225494` and `MANIFEST_DRIFT|asset_sha256|expected=58005c54522039ec30f132561b66548c5e4409a7ba797e3b2361348c5a2c4ca7|found=d01531c71a80c0cb3858407cdcac50ea42870337417ed3e33a0019222fe8c0d5`. Cause: the published 3.9.129 manifest pins the published 3.9.129 release asset (1,225,494 / `d01531c7…`), while the feature work rebuilt dist (1,247,703 bytes / `58005c54…`, 3.9.129 stamp) without a release bump.

Owner option 1 instruction: prepare the 3.9.130 candidate. The published 3.9.129 manifest moved unchanged to `docs/releases/archive/3.9.129.json`; `docs/releases/3.9.130.json` is a `candidate` schema-v2 manifest (commit `f05bf36…`, empty asset/mirror/approval fields, no waivers); `package.json` and `package-lock.json` are bumped to 3.9.130; `dist/autofish.user.js` was rebuilt at 1,247,703 bytes / `d579375d9d8061e25ae50061ff99813c587bfd93e893dc8de549f330b9021d35` (3.9.130 stamp); `docs/releases/3.9.130.md` is the candidate release note. The published 3.9.129 note keeps its history, with the managed status block removed and its manifest link pointed at the archive. No tag, release, publish, merge or deploy occurred; live gate E1 stays pending, not passed.

## Verification after fixes

- `node --test tests/secret-trophy-capture.test.js tests/secret-trophy-behavior.test.js`: 27 tests, 27 passed, 0 failed.
- Focused 8 files (`timing`, `trophy-render`, both `secret-trophy-*`, `simulator`, `perf`, `gift`, `key-defer`): 260 tests, 260 passed, 0 failed.
- Full `node --test`: 1177 tests, 1176 passed, 1 skipped, 0 failed.
- `node node_modules/typescript/bin/tsc --noEmit`: exit 0.
- `node build-userscript.js`: exit 0, `dist/autofish.user.js` 1,247,593 bytes.
- `node --test tests/docs.test.js`: 4/4 pass.
- `validate-execution-control.sh --root .`: no diagnostics for this Task ID.
- `check-doctor.sh`: exit 0 (advisory state-freshness warning only).
- Plan handoff re-check: `PLAN-HANDOFF|VALID`, exit 0; spec 38,435 bytes, sha256 `53cc3242486cf80bf52a61e14a94108ee753378331cda5dcb9d8e85570511385` unchanged.
- `git diff --check`: clean.

## Acceptance and live gate

- Unit/fixture evidence passes AC-01 to AC-10 (see Task Record).
- Live next-Secret gate **E1 remains pending and is not passed**: no Secret occurred in this sandbox run. The owner's next live Secret on the diagnostic build is still needed to confirm the live path and the E1 diagnostic decision.
- The feature work stayed at version 3.9.129; the later owner option 1 instruction prepared only the unreleased 3.9.130 candidate (manifest, archive, version bump, rebuilt dist). No release, tag, merge, publish, deploy, IndexedDB schema change or live-game write occurred; live gate E1 stays pending, not passed.
