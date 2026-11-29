# TASK-2026-11-29-release-3.9.79

**Status:** **closed** — v3.9.79 published 2026-11-29; tag, push, source release, mirror publish, CI, read-only release check and fresh-profile install/panel checks passed. No shipped-code defect was found, and the release was not re-cut.
**Level:** 3 — release-critical
**Owner / Approver:** owner requested the 3.9.79 release task and runbook and approved release execution (2026-11-29)
**Base:** public `v3.9.78` at `353cf399baa6c58947f4f2b3f7f0005763ebf7a0`; release commit `c3b31c09dc93869a5cad4a085b3d7f80ea354579`
**Version:** `3.9.79`
**Tag:** `v3.9.79` — **created on `c3b31c0` and pushed**
**Candidate:** released from `c3b31c0`; source and mirror releases published; public install is 3.9.79
**Release notes:** [docs/releases/3.9.79.md](../releases/3.9.79.md)
**Checklist:** [docs/releases/CHECKLIST.md](../releases/CHECKLIST.md)
**Implementation record:** [TASK-2026-11-29-3.9.79-focus-hide-trophy-dock.md](TASK-2026-11-29-3.9.79-focus-hide-trophy-dock.md)

## Release record

- Release commit: `c3b31c09dc93869a5cad4a085b3d7f80ea354579`
- CI: run `46238845461` — **success** at the exact release SHA
- Source release: `https://github.com/lowqualityloey/lofitown-autofishing/releases/tag/v3.9.79` — published `2026-11-29T07:37:51Z`
- Mirror release: `https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/tag/v3.9.79` — published `2026-11-29T07:38:05Z`
- Asset: `dist/autofish.user.js` — **628,140 bytes**
- SHA-256: `d49ba1c3ee69ce08f08b3775f16245c189fa816c849a46d41eb38a34f9b98b5d`
- Header and core: `3.9.79`
- `node scripts/release.js --check`: exit `0`; both releases match the tagged build; anonymous latest URL match
- Public install: **3.9.79**
- Stable URL: `https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/latest/download/autofish.user.js`

## Fresh-profile result

In a brand-new isolated Chrome for Testing `158.0.8127.88` profile with Tampermonkey `5.5.1` and Chrome's **Allow User Scripts** enabled, Tampermonkey **Utilities → Import from URL** installed the stable URL. The install confirmation showed **lofi.town AutoFish v3.9.79** with the stable URL as both `@downloadURL` and `@updateURL`; the dashboard listed `3.9.79 / 628 KB`. On the sign-in screen at `https://app.lofi.town/`, `window.__panel.mounted` was `true`, `#autofish-panel` measured **266 × 472.875 px** (expanded), the visible header read **AutoFish v3.9.79**, `window.__fish.version` returned `3.9.79`, and `window.__panel.guard()` reported **0 tick errors**. A real click on **Pause & hide in focus** set `data-focus-mode="1"` and showed **waiting for the game UI** with `promptMask()` `{eligible:false, reason:"no-surface"}` because the sign-in surface has no game UI. With **Rare catch chime** off, all seven tier buttons were disabled, `aria-disabled="true"`, had no green `on` class, and titled "turn on Rare catch chime first"; re-enabling restored the on state and disabling again restored the disabled state. With the trophy search focused, real CDP keystrokes typed `betta` (the field read `betta`) while document- and window-level `keydown`/`keyup`/`keypress` logs stayed empty. This verifies the sign-in panel only, not a seated fishing session or trophy-store interaction; the earlier live smoke remains the evidence for actual prompt hiding and Flow catch continuity.

## Current gate results

Executed in WSL on 2026-11-29 for the release commit:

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
| `git tag -l v3.9.79` | `v3.9.79` on `c3b31c0` |
| `node scripts/release.js --check` | exit `0`; both releases match the tagged build; anonymous latest URL match |

The full suite includes the committed-dist freshness guard. The release commit exists, the post-commit dist proof was clean, CI is green at the exact SHA, and the checklist is fully ticked.

## Release checklist

Copied from [docs/releases/CHECKLIST.md](../releases/CHECKLIST.md). Tick each item only with executed evidence.

### Before the tag

- [x] `package.json`, the `dist/autofish.user.js` header and the core `F.version` report the same version.
- [x] `npm run typecheck`, `node --test` and `node build-userscript.js` pass; the committed `dist/` matches a fresh build.
  - Local and post-commit gates are green as recorded above; `git diff --exit-code -- dist/autofish.user.js` was clean.
- [x] `README.md`, `AUTOFISH.md`, `install.html` and the new release notes link the stable URL. No public install uses a `releases/download/v<version>/...` asset.
  - Verified for this release; the versioned string in `README.md` is a warning example, not an install link.
- [x] The release commit carries a `HeyLoey-Milestone:` trailer, the tag is on that commit, and CI is green.

### Publish

- [x] Create the source release with `dist/autofish.user.js`.
- [x] `node scripts/release.js` publishes the mirror and prints `latest URL ... match (anonymous)`.
- [x] `node scripts/release.js --check` is green.

### Stable install (blocking)

- [x] In a fresh Tampermonkey profile, open the stable URL above - not a versioned asset - and let Tampermonkey install it.
- [x] The Tampermonkey dashboard lists the new version, and the installed script's header (shown on the install confirmation) carries the stable URL above as both `@downloadURL` and `@updateURL`.
- [x] In Chrome 138+, enable **Allow User Scripts** for Tampermonkey in `chrome://extensions` before the panel check.
- [x] A separate `app.lofi.town` tab mounts the new panel version; the panel header and `__fish.version` agree with it.
- [x] A versioned asset is never offered as an install link. Note (2026-11-29): the versioned 3.9.75/3.9.79 assets carry the current stable `@updateURL`, and Tampermonkey 5.5.1 updated fresh versioned installs of both to 3.9.82; the stable URL remains the canonical link and is the safe path for older builds whose header points elsewhere.

### After publishing

- [x] The release notes record the publish time, asset size/SHA-256 and the stable-install result.
- [x] `README.md` names the new version and notes, and `docs/STATE.md` records the release.

## Exact owner runbook

Executed by the owner on 2026-11-29 and retained as the release record. Every tag, push and publication step below is complete; do not re-run it. The doc-only release-record commit is the only follow-up.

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

- Nothing from the release itself is pending: tag, push, source release, mirror publish and the read-only release check are complete.
- No deployment was performed; this userscript release needs none.
- The fresh-profile check covers the sign-in screen only. A seated fishing session and trophy-store interaction were not re-run in this profile. The clean-profile run did prove keyboard isolation and the focus toggle/status fallback; actual seated focus hiding and Flow Gap 2 remain the previously recorded live evidence.
- No shipped-code defect was found, so no code or dist changes were made after the tag.

## Acceptance

1. The release task records the release commit/tag, asset size/SHA-256, publication times, CI, and gate results.
2. The full checklist is copied into the task and fully ticked with executed evidence.
3. The executed runbook records approval, release commit and trailer, post-commit dist proof, CI, annotated tag, source release, mirror publish, read-only release check, and fresh-profile verification.
4. No new release was cut during the record-only follow-up.
5. The task is closed with the tag, published assets, read-only check and fresh-profile result recorded.

## Owner approval

The runbook is prepared; execution is not authorized by this document. The owner must explicitly approve the L3 release action before running step 3 (push), step 4 (tag), step 5 (source release) or step 6 (mirror publish).
