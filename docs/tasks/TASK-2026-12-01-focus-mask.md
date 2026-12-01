# TASK-2026-12-01 — 3.9.85: single-surface focus mask, truthful clear status, drag-safe update link

## Execution-Control Projection

- **Task ID**: `TASK-2026-12-01-focus-mask`
- **Execution State**: `3.9.85 published 2026-12-01: tag v3.9.85 -> 4fc8b72; source release 08:35:59Z, mirror 08:36:33Z; both 670,235 bytes / e6777d03…; release.js --check 0; CI 46607592278 success; fresh-profile check PASS (3.9.85, mounted, 0 guard errors, 266×487 px)`
- **Active Task Pointer**: `TASK-2026-12-01-focus-mask`
- **Next Action**: Owner reloads 3.9.85 and checks the focus clear in a seated session; the merged bait clear was live-probed on the candidate build, not re-probed on this build. No release action remains.
- **Current Actor**: Buffy (Freebuff session); owner release approver
- **Ceremony Level**: `3`
- **Specification**: The owner-approved 3.9.85 ship plan (2026-12-01): single-surface focus mask clearing every disconnected component of a merged prompt/frenzy/bait blob, truthful prompt-hidden status, drag-safe header update link, per-incident session retries, fruitless-gift ignore, rebuild and publish
- **Execution Scope**: `autofish.js`, `panel.js`, `session.js`, `src/gift.js`, `src/loop.js`, `tests/promptmask.test.js`, `tests/panel.test.js`, `tests/panel-render.test.js`, `tests/session.test.js`, `tests/gift.test.js`, `tests/profile-guard.test.js`, `scripts/fresh-profile-check.js`, `package.json`, `package-lock.json`, `dist/autofish.user.js`, `docs/releases/3.9.85.md`, `docs/releases/CHECKLIST.md`, `README.md`, `AUTOFISH.md`, this record, `docs/STATE.md` and `docs/README.md`
- **Start Time**: `2026-12-01`
- **Mapped `pk:tasks` Status**: `Review`

Ceremony level: **L3** (release task: version bump, release evidence, build, push, tag and two published releases).

## Owner request

"Ready now for ship", followed by approval of the 3.9.85 ship plan in the 2026-12-01 session. The
approval authorizes the remote actions the earlier commit-only task excluded: push `main`, tag
`v3.9.85`, publish the source release, mirror it, run the blocking fresh-profile install check, and
commit the publication record. Nothing is deployed to a server; the userscript is the artifact.

## Approved plan

Ship a patch from the four unreleased commits on top of `v3.9.84` → `4b594f6`:

| Commit | What it carries |
| :--- | :--- |
| `488086f` | Single-surface focus mask: clears every disconnected component of a merged prompt/frenzy/bait blob, reports `prompt hidden` only after a real clear, refuses dense/world surfaces; the header update badge is a drag-safe native link |
| `ca67bb9` | Session retries counted per incident; fruitless gift taps ignored for ten minutes |
| `614497e` | Automated fresh-profile install check (`scripts/fresh-profile-check.js`) |
| `898f4c9` | 3.9.84 publication record (docs only) |

The release is gated on an exact-SHA CI run before tagging. A failed gate or CI stops the ship
before the tag; a shipped defect is corrected in a new patch, never by moving a published tag.

## Acceptance criteria

1. `package.json`, `package-lock.json`, the `dist/autofish.user.js` header `@version` and the core
   `F.version` all read `3.9.85`.
2. The committed `dist/autofish.user.js` equals a fresh `node build-userscript.js` output.
3. The focus mask clears every disconnected component of a merged prompt/frenzy/bait blob on the
   primary UI canvas, refuses dense/world surfaces, and reports `prompt hidden` only after every
   armed rect cleared.
4. The header update badge is a native link that a drag does not trigger.
5. Session retries reset after a catch or a fresh prompt/dial; a tapped gift candidate that clears
   without a dialog is ignored for ten minutes and cannot become a cast tap or clear `needsSeat`.
6. The full suite, typecheck, docs test, build, dist-freshness, `node --check`, `git diff --check`
   and the PromptKit doctor pass.
7. `main` CI is green at the release SHA before any tag.
8. Tag `v3.9.85`, the source release and the mirror carry the same 3.9.85 asset;
   `node scripts/release.js --check` exits `0` and `releases/latest` resolves to `v3.9.85`.
9. The fresh-profile check reports `__fish.version` `3.9.85`, `__panel.mounted` `true`,
   `__panel.guard()` 0 errors and the stable `@updateURL`, or the release is reported
   **published but not complete**.
10. The publication record is committed and pushed, and both release bodies match
    `docs/releases/3.9.85.md`.

## Changed files

| File | Change |
| :--- | :--- |
| `autofish.js`, `panel.js` | One sparse UI focus surface; all-component refinement; truthful hidden status; drag-safe header update link (`488086f`) |
| `tests/promptmask.test.js`, `tests/panel.test.js`, `tests/panel-render.test.js` | Merged and live component bounds, skipped/threw clears, dense refusal, stale-rect drops, hidden/re-arm, update-link rendering |
| `autofish.js`, `session.js`, `src/gift.js`, `src/loop.js`, `types.d.ts` | Per-incident retry budget, ten-minute gift ignore, `F.giftProbe` (`ca67bb9`) |
| `tests/session.test.js`, `tests/gift.test.js`, `tests/profile-guard.test.js` | Retry reset, gift-ignore history and loop skip |
| `scripts/fresh-profile-check.js`, `types.d.ts` | Automated Chrome for Testing + Tampermonkey install/panel check (`614497e`) |
| `package.json`, `package-lock.json` | Version `3.9.85` |
| `dist/autofish.user.js` | Rebuilt at 3.9.85, **670,235 bytes** |
| `docs/releases/3.9.85.md`, `docs/releases/CHECKLIST.md`, `README.md`, `AUTOFISH.md`, `docs/README.md`, `docs/STATE.md`, this record | Release notes, checklist, version copy and evidence |

## Candidate revision

- Feature head: `488086f` (descends from `v3.9.84` → `4b594f6`; `origin/main` was `898f4c9`, the
  3.9.84 publication record, so the push is a fast-forward).
- Release commit and tag target: `4fc8b7219be92c20ab0c95ae90c6b37c4cbae3ed` (`release: v3.9.85` on
  `main`), tagged `v3.9.85`.

## Verification

- `node --test` — **605/605** pass (baseline 605; no test skipped).
- `npm run typecheck` — exit 0.
- `node build-userscript.js` — `dist/autofish.user.js` at `@version 3.9.85`, 670,235 bytes;
  `git diff --exit-code -- dist/autofish.user.js` clean after rebuild.
- `node --test tests/docs.test.js` — green with this record and the release note indexed.
- `node --check autofish.js` and `node --check dist/autofish.user.js` — exit 0.
- `git diff --check` — clean.
- `bash .promptkit/scripts/check-doctor.sh` — `state-freshness` row green.
- Local gates do not replace the exact-SHA CI requirement in step 7.

## Claim-scoped evidence

| Claim | Evidence | Scope |
| :--- | :--- | :--- |
| The mask clears every disconnected component of a merged blob | `tests/promptmask.test.js` merged-blob and live full-resolution component bounds | unit |
| The bait button cleared on the primary UI canvas | 2026-12-01 live probe on the candidate code path: prompt `{783,312,114,60}`, frenzy `{903,291,48,27}`, bait `{903,321,48,48}`; bait 2,196 → 0 px, world canvas unchanged | live, earlier build; **not re-probed on the 3.9.85 build** |
| `prompt hidden` appears only after a real clear | unit tests for skipped and threw clears (status reads "prompt visible — the UI clear failed") and for re-arm keeping the last result | unit |
| Dense and world-overlapping surfaces are refused | dense-layer and world refusal tests in `tests/promptmask.test.js` | unit |
| The build keeps one sparse UI surface | `488086f` diff: secondary-layer discovery and the 2D clear path are deleted; only the primary refinement path ships | code review |
| The header update badge is a drag-safe link | native-anchor render test in `tests/panel-render.test.js`; drag start does not fire on the link | unit |
| Retries are counted per incident | `tests/session.test.js` reset after a catch and after a fresh prompt/dial | unit |
| A fruitless gift tap is ignored for ten minutes | `tests/gift.test.js` history and `tests/session.test.js` loop skip; it cannot become a cast tap or clear `needsSeat` | unit |
| A fresh profile installs 3.9.85 and mounts the panel | automated `scripts/fresh-profile-check.js`, 2026-12-01: `__fish.version` 3.9.85, mounted, 0 guard errors, 266 × 487 px, stable `@updateURL` | live automation (sign-in screen) |

## Publication (2026-12-01)

- Release commit: `4fc8b72` (`release: v3.9.85`), tagged `v3.9.85`.
- `main` fast-forwarded `898f4c9..4fc8b72`; CI run `46607592278` concluded `success` at that exact
  SHA: <https://github.com/lowqualityloey/lofitown-autofishing/actions/runs/46607592278>.
- Source release published `2026-12-01T08:35:59Z`; public mirror release `08:36:33Z`; both assets
  670,235 bytes / SHA-256 `e6777d03519e324aa4e860fefdc04750aefb484bfae0e79ad6d5b41287797b4a`;
  `releases/latest` resolves to `v3.9.85`.
- `node scripts/release.js --check` — exit `0`, both releases match the tagged build, anonymous
  latest URL match.
- Fresh-profile stable install and panel mount — passed (2026-12-01, automated). The stable URL
  installed into a temporary Chrome for Testing profile with Tampermonkey `5.5.1`; the prompt
  advertised `3.9.85` with the stable `@updateURL`; `__fish.version` read `3.9.85`,
  `__panel.mounted` was `true`, `__panel.guard()` reported 0 tick errors and `#autofish-panel`
  measured 266 × 487 px. Sign-in screen only; seated gameplay still needs the owner's session.

## Rollback

- A published tag never moves and is never deleted; a shipped defect is corrected in a new
  `3.9.86` release.
- A push rejected because `origin/main` advanced stops the ship; no force-push.
- A CI failure before tagging is repaired and re-pushed; no tag is cut.
- A fresh-profile failure after publication blocks "release complete"; diagnose, and if the
  shipped code is at fault ship `3.9.86`. Never retag `3.9.85`.
- A vault-hook failure does not fail the trailer gate; log the milestone explicitly.

## Boundaries

- No production server, database or migration; no `fishserve` change; no live game input; no
  feature work beyond the four commits above.
- The 2026-12-01 live probe is evidence for the earlier candidate build; the shipped build drops
  only unused branches, and the primary refinement is the same unit-tested path. Seated gameplay
  still needs the owner's session.
