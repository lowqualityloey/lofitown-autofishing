# TASK-2026-11-29-release-3.9.79

**Status:** release candidate prepared; owner approval, tag, push, source release, mirror publish and fresh-profile verification pending
**Level:** 3 — release-critical
**Owner / Approver:** owner requested the 3.9.79 release task and runbook (2026-11-29); release execution requires explicit owner approval
**Base:** public `v3.9.78` at `353cf399baa6c58947f4f2b3f7f0005763ebf7a0`; candidate working tree at `HEAD 0db101c2d0a5a4a3ecc111d66a36b9fe72cfd633`
**Version:** `3.9.79`
**Tag:** `v3.9.79` — **not created**
**Candidate:** working tree, not committed; no tag, push, source release, mirror release or deployment has been executed
**Release notes:** [docs/releases/3.9.79.md](../releases/3.9.79.md)
**Checklist:** [docs/releases/CHECKLIST.md](../releases/CHECKLIST.md)
**Implementation record:** [TASK-2026-11-29-3.9.79-focus-hide-trophy-dock.md](TASK-2026-11-29-3.9.79-focus-hide-trophy-dock.md)

## Candidate

- Version: `3.9.79`
- Asset: `dist/autofish.user.js`
- Size: **628,140 bytes**
- SHA-256: `d49ba1c3ee69ce08f08b3775f16245c189fa816c849a46d41eb38a34f9b98b5d`
- Header and core: `3.9.79`
- Public install remains **3.9.78** until the release is published.
- Stable URL: `https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/latest/download/autofish.user.js`

## Current gate results

Executed in WSL on 2026-11-29, before the doc-only release-task edits:

| Check | Result |
| :--- | :--- |
| `npm run typecheck` | exit `0` |
| `node build-userscript.js` | exit `0`; wrote **628,140 bytes** |
| `node --check dist/autofish.user.js` | exit `0` |
| `node --test` | **556/556 pass**, 0 fail, 0 skipped |
| `node --test tests/docs.test.js` | **4/4 pass** |
| `git diff --check` | clean, exit `0` |
| `package.json` | `3.9.79` |
| `package-lock.json` | `3.9.79` |
| dist header | `// @version 3.9.79` |
| dist core | `F.version` is `3.9.79` |
| Stable install links | `README.md`, `AUTOFISH.md` and `install.html` point at the stable URL; the only versioned URL is the documented warning example |
| `git tag -l v3.9.79` | empty (`tag_count=0`) |
| `node scripts/release.js --check` | **not run**; it requires a tag and a source release, neither exists yet |

The full suite includes the committed-dist freshness guard. The candidate is still uncommitted, so the checklist's **committed** dist proof is deliberately not ticked until the release commit exists.

## Release checklist

Copied from [docs/releases/CHECKLIST.md](../releases/CHECKLIST.md). Tick each item only with executed evidence.

### Before the tag

- [x] `package.json`, the `dist/autofish.user.js` header and the core `F.version` report the same version.
- [ ] `npm run typecheck`, `node --test` and `node build-userscript.js` pass; the committed `dist/` matches a fresh build.
  - Local subset is green as recorded above. The committed-dist half is pending the release commit and the post-commit `git diff --exit-code -- dist/autofish.user.js` check in the runbook.
- [x] `README.md`, `AUTOFISH.md`, `install.html` and the new release notes link the stable URL. No public install uses a `releases/download/v<version>/...` asset.
  - Verified in this candidate; the versioned string in `README.md` is a warning example, not an install link.
- [ ] The release commit carries a `HeyLoey-Milestone:` trailer, the tag is on that commit, and CI is green.

### Publish

- [ ] Create the source release with `dist/autofish.user.js`.
- [ ] `node scripts/release.js` publishes the mirror and prints `latest URL ... match (anonymous)`.
- [ ] `node scripts/release.js --check` is green.

### Stable install (blocking)

- [ ] In a fresh Tampermonkey profile, open the stable URL above - not a versioned asset - and let Tampermonkey install it.
- [ ] The Tampermonkey dashboard lists the new version, and the script's **Update URL** field is the stable URL above.
- [ ] In Chrome 138+, enable **Allow User Scripts** for Tampermonkey in `chrome://extensions` before the panel check.
- [ ] A separate `app.lofi.town` tab mounts the new panel version; the panel header and `__fish.version` agree with it.
- [ ] A versioned asset is never offered as an install link. Tampermonkey stores the install URL as its Update URL, so a `.../releases/download/v<old>/autofish.user.js` install stays pinned and can answer "No update found" after a newer release.

### After publishing

- [ ] The release notes record the publish time, asset size/SHA-256 and the stable-install result.
- [ ] `README.md` names the new version and notes, and `docs/STATE.md` records the release.

## Exact owner runbook

Run these from WSL in the repository root. Every remote write in this runbook is owner-only. The agent must not run any step marked **remote action**.

### 0. Approval and preconditions

The owner must explicitly approve execution of this runbook. Then confirm the release identity and that no release exists yet:

```sh
cd /home/heyloey/personal/lofitown-autofishing

gh auth status
gh api repos/lowqualityloey/lofitown-autofishing-dist --jq .visibility
git tag -l v3.9.79
git status --short
git rev-parse HEAD
git describe --tags --abbrev=0

gh release view v3.9.79 --repo lowqualityloey/lofitown-autofishing
gh release view v3.9.79 --repo lowqualityloey/lofitown-autofishing-dist
```

Expected:

- `gh auth status` succeeds for both repositories.
- Mirror visibility is `public`.
- `git tag -l v3.9.79` prints nothing.
- Both `gh release view` commands report that the release is not found; if either release already exists, stop and investigate before doing anything else.
- The working tree contains only the 3.9.79 candidate and release-task files.
- `git describe --tags --abbrev=0` reports `v3.9.78` before the new tag.

The source release lives in the private repository `lowqualityloey/lofitown-autofishing`; the mirror lives in the public repository `lowqualityloey/lofitown-autofishing-dist`. Do not substitute a versioned asset for the stable URL.

### 1. Create the release commit

Review the exact staged set first. The release task and candidate docs are part of the release commit.

```sh
git add -- \
  AUTOFISH.md \
  README.md \
  autofish.js \
  dist/autofish.user.js \
  docs/README.md \
  docs/STATE.md \
  install.html \
  package-lock.json \
  package.json \
  panel.js \
  session.js \
  tests/panel.test.js \
  tests/promptmask.test.js \
  tests/session.test.js \
  tests/trophy-render.test.js \
  tests/trophy-ui.test.js \
  types.d.ts \
  docs/releases/3.9.79.md \
  docs/reviews/2026-11-29-3.9.79-impeccable-audit.md \
  docs/specs/2026-11-29-3.9.79-focus-hide-trophy-dock.md \
  docs/tasks/TASK-2026-11-29-3.9.79-focus-hide-trophy-dock.md \
  docs/tasks/TASK-2026-11-29-release-3.9.79.md

git diff --cached --check
git diff --cached --stat
git diff --cached --name-only
```

Every path in the last check must be part of the 3.9.79 candidate. If anything unrelated is staged, unstage it before committing.

Create the commit with the vault trailer:

```sh
git commit -m "$(cat <<'EOF'
release: v3.9.79 — focus hiding, trophy dock, Flow continuity, capture clarity

Ship the focus pause-and-hide status, chime tier lockout, keyboard
island, one trophy dock with PNG download, HAL/CHR filters, Flow reload
continuity, and optional capture guidance.

Verification: npm run typecheck; node --test 556/556; node build-userscript.js;
node --check dist/autofish.user.js; node --test tests/docs.test.js; git diff --check.

HeyLoey-Milestone: v3.9.79 candidate: focus hiding, trophy dock, Flow continuity; 556/556 tests.
EOF
)"
```

Verify the commit before any push or tag:

```sh
git status --short
git log -1 --format='%H%n%s%n%b'
git log -1 --format=%B | grep '^HeyLoey-Milestone: '
```

Expected: clean status, the trailer is present, and the subject starts `release: v3.9.79`. If the commit is wrong, amend it now, before it is pushed or tagged. Never move a tag after it is published.

### 2. Prove the committed dist and gate

```sh
node build-userscript.js
git diff --exit-code -- dist/autofish.user.js
npm run typecheck
node --test
node --test tests/docs.test.js
git diff --check
git status --short
wc -c < dist/autofish.user.js
sha256sum dist/autofish.user.js
```

Expected:

- `git diff --exit-code -- dist/autofish.user.js` exits `0`: the committed dist matches a fresh build.
- Typecheck, tests and docs pass.
- `git status --short` is clean.
- Size is **628,140 bytes** and SHA-256 is `d49ba1c3ee69ce08f08b3775f16245c189fa816c849a46d41eb38a34f9b98b5d`.

If the size or hash changes, stop. Do not tag a stale or rebuilt dist. Repair and amend the release commit, then repeat this step.

### 3. Push `main` and require CI

**Remote action.** Push the release commit, find the run for that exact SHA, and require success:

```sh
git push origin main

RELEASE_SHA=$(git rev-parse HEAD)
RUN_ID=$(gh run list \
  --repo lowqualityloey/lofitown-autofishing \
  --commit "$RELEASE_SHA" \
  --limit 1 \
  --json databaseId \
  --jq '.[0].databaseId')

test -n "$RUN_ID"
gh run watch "$RUN_ID" \
  --repo lowqualityloey/lofitown-autofishing \
  --exit-status
gh run view "$RUN_ID" \
  --repo lowqualityloey/lofitown-autofishing \
  --json headSha,status,conclusion,url
```

If `RUN_ID` is empty, the workflow has not appeared yet; wait and repeat the `gh run list` command. The `headSha` in the final view must equal `RELEASE_SHA`. If CI fails, stop: do not tag or publish. Repair on a new commit and repeat the commit gate and CI step.

### 4. Create and push the annotated tag

**Remote action.** Confirm the tag is still absent, create it on the release commit, and push only that tag:

```sh
RELEASE_SHA=$(git rev-parse HEAD)
test -z "$(git tag -l v3.9.79)"
test "$(git rev-parse HEAD)" = "$RELEASE_SHA"

git tag -a v3.9.79 \
  -m "AutoFish 3.9.79 — focus hiding, trophy dock, Flow continuity, capture clarity"
test "$(git rev-parse v3.9.79^{commit})" = "$RELEASE_SHA"

git push origin v3.9.79
```

The tag must point at the release commit. If `v3.9.79` already exists, stop; do not force-move it. The `release.js` vault gate will refuse a tagged commit without the `HeyLoey-Milestone:` trailer.

### 5. Create the source release

**Remote action.** First prove the worktree asset is the blob committed at the tag:

```sh
test "$(git hash-object dist/autofish.user.js)" = \
     "$(git rev-parse v3.9.79:dist/autofish.user.js)"
```

Then create the source release with the tagged asset:

```sh
gh release create v3.9.79 \
  --repo lowqualityloey/lofitown-autofishing \
  --verify-tag \
  --title "AutoFish 3.9.79 — focus hiding, trophy dock, Flow continuity, capture clarity" \
  --notes-file docs/releases/3.9.79.md \
  dist/autofish.user.js

gh release view v3.9.79 \
  --repo lowqualityloey/lofitown-autofishing \
  --json tagName,isDraft,url,assets
```

Expected: tag `v3.9.79`, `isDraft` is `false`, and the `autofish.user.js` asset is **628,140 bytes** with SHA-256 `d49ba1c3…`. The source release notes may still read as a release candidate at this point; the final notes sync is step 9.

### 6. Publish the mirror

**Remote action.** This is the publish path, not a check:

```sh
node scripts/release.js
```

Expected output includes:

```text
autofish 3.9.79 · v3.9.79
  tag            v3.9.79 → <release-sha>
  milestone      v3.9.79 candidate: focus hiding, trophy dock, Flow continuity; 556/556 tests.
  committed dist 628,140 bytes · sha256 d49ba1c3…
  fresh build    628,140 bytes · sha256 d49ba1c3… · match
  source asset   628,140 bytes · sha256 d49ba1c3… · match
  mirror asset   628,140 bytes · sha256 d49ba1c3… · match · published
  latest URL     628,140 bytes · sha256 d49ba1c3… · match (anonymous)

source and mirror releases are identical
```

The script refuses a private mirror, a tag without the milestone trailer, a stale committed dist, a source release whose asset does not match the tag, and a mirror that does not serve the same bytes anonymously. If it fails, stop; do not edit the tag or upload a different file.

### 7. Require the read-only release check

```sh
node scripts/release.js --check
```

Expected: exit `0`, `both releases match the tagged build`, and `latest URL ... match (anonymous)`. This is the command that proves the source release, mirror release and anonymous stable URL all serve the tagged build. If it fails, stop before the fresh-profile check.

### 8. Fresh-profile stable install and panel mount (blocking)

Use a brand-new isolated Chrome for Testing profile, not the daily browser profile. The 3.9.78 recipe was Chrome for Testing `158.0.8127.88` with Tampermonkey `5.5.1`; use that recipe or a newer isolated browser.

1. Install Tampermonkey `5.5.1` in the fresh profile and pin it.
2. Open `chrome://extensions`, open Tampermonkey's **Details**, and enable **Allow User Scripts** (Chrome 138+).
3. Open the stable URL, not a versioned asset:

   ```text
   https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/latest/download/autofish.user.js
   ```

4. On the Tampermonkey install page, confirm **3.9.79** and click **Install**.
5. In the Tampermonkey dashboard, confirm the installed row reads `3.9.79 / 628 KB`.
6. Open the installed script's editor. Confirm the header carries `@version 3.9.79`, and **Settings → Updates** shows the stable URL above as both the **Update URL** and, where visible, the **Download URL**.
7. Open a separate `https://app.lofi.town/` tab. Wait for the sign-in screen, then run these read-only probes in the DevTools console:

   ```js
   window.__panel && window.__panel.mounted
   document.querySelector('#autofish-panel') && document.querySelector('#autofish-panel').getBoundingClientRect()
   window.__fish && window.__fish.version
   window.__panel && window.__panel.guard && window.__panel.guard()
   ```

8. Confirm:

   - `window.__panel.mounted` is `true`.
   - The visible panel header reads `v3.9.79`.
   - `#autofish-panel` is mounted (approximately 266px wide; height may vary).
   - `window.__fish.version` is exactly `3.9.79`.
   - `window.__panel.guard()` reports **0 tick errors**.

The panel uses a closed shadow root, so read the visible header rather than querying its internals. This check verifies install and mount on the sign-in screen only; it does not prove a seated fishing session or a trophy-store interaction.

### 9. Record the release and close the task

After step 8 passes, update the repository records:

- `docs/releases/3.9.79.md`: replace the candidate status with the publication date, tag target, source and mirror release URLs/timestamps, asset size/SHA-256, `release.js --check` result, and the fresh-profile result.
- `README.md`: make 3.9.79 the current release, move 3.9.78 to previous, update the panel-header/`__fish.version` example, and update the historical guarantee reference from 3.9.78.
- `docs/releases/CHECKLIST.md`: add the 3.9.79 result paragraph with the same evidence.
- `docs/tasks/TASK-2026-11-29-release-3.9.79.md`: set status closed, record the release commit/tag, publication times, assets and fresh-profile result.
- `docs/STATE.md`: update the executive summary, §3A execution state, and the continuity log.
- `docs/README.md`: update the release/task descriptions.

Sync the final notes to both GitHub releases, then commit the docs-only record:

```sh
gh release edit v3.9.79 \
  --repo lowqualityloey/lofitown-autofishing \
  --notes-file docs/releases/3.9.79.md
gh release edit v3.9.79 \
  --repo lowqualityloey/lofitown-autofishing-dist \
  --notes-file docs/releases/3.9.79.md

git add -- \
  README.md \
  docs/README.md \
  docs/STATE.md \
  docs/releases/3.9.79.md \
  docs/releases/CHECKLIST.md \
  docs/tasks/TASK-2026-11-29-release-3.9.79.md
git diff --cached --check
git commit -m "docs: record the 3.9.79 release"
git push origin main

node scripts/release.js --check
```

The docs commit is not tagged. `release.js --check` still verifies the tagged assets and the anonymous stable URL; it may report that the fresh-build cross-check was skipped because HEAD is no longer the tag.

## Manual / not run

- No tag, push, source release, mirror release, deployment or fresh-profile install was executed while preparing this task.
- `node scripts/release.js --check` was not run because `v3.9.79` does not exist; it is expected to fail before the tag.
- CI has not run on this uncommitted candidate. The local gate is green; CI is a separate required gate after the release commit is pushed.
- The live focus-hiding, keyboard-isolation and Flow Gap 2 evidence is the previously recorded 2026-11-29 session, not a new live run for this release task.
- Fresh-profile install for 3.9.79 is pending publication; only 3.9.77 and 3.9.78 have recorded fresh-profile passes.

## Acceptance

1. The release task records the candidate identity, asset size/SHA-256, and current gate results.
2. The full checklist is copied into the task, with only executed evidence ticked.
3. The owner runbook covers approval, release commit and trailer, post-commit dist proof, CI, annotated tag, source release, mirror publish, read-only release check, and fresh-profile verification.
4. No commit, tag, push, source release, mirror publish or deployment is executed while preparing this task.
5. The task remains open until the owner records the tag, published assets, read-only check and fresh-profile result.

## Owner approval

The runbook is prepared; execution is not authorized by this document. The owner must explicitly approve the L3 release action before running step 3 (push), step 4 (tag), step 5 (source release) or step 6 (mirror publish).
