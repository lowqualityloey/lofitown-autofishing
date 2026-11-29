# TASK-2026-11-29-release-3.9.82

**Status:** **open — prepared, not executed.** The read-only preflight ran on 2026-11-29. No release commit, trailer, tag, push, CI run, source release, mirror publish or fresh-profile install has been made. The stable install URL still serves 3.9.79.
**Level:** 3 — release-critical
**Owner / Approver:** owner requested the 3.9.82 release task, checklist, preflight and runbook (2026-11-29); the remote steps still need explicit owner approval
**Base:** public `v3.9.79` at `c3b31c09dc93869a5cad4a085b3d7f80ea354579`; candidate HEAD `6407bf7396ae51a1fdb648c27d4880994b7ff434` on `freebuff/trophy-card-rendering-and-autofish-audit`
**Version:** `3.9.82`
**Tag:** `v3.9.82` — **not created**; it belongs on the release commit from runbook step 1
**Candidate:** local build only — 11 commits ahead of `main`, no tag, no CI run, not published
**Release notes:** [docs/releases/3.9.82.md](../releases/3.9.82.md)
**Checklist:** [docs/releases/CHECKLIST.md](../releases/CHECKLIST.md)
**Audit:** [docs/reviews/2026-11-29-3.9.82-trophy-audit.md](../reviews/2026-11-29-3.9.82-trophy-audit.md)

## Scope

Release the 11-commit candidate on top of public `v3.9.79`. Besides the 3.9.82 trophy work this includes the unpublished 3.9.80 and 3.9.81 builds:

- 3.9.82: catch-time 24h wording, trophy-only capture scope, the `captureClean` marker with a legacy-only backfill (an unreadable card is never marked), and the three-lane Flow wave.
- 3.9.81: a focused text field is a typing pause, the card-first loss check, and the seat probe that verifies `localPlayer` before pausing.
- 3.9.80: trophy retention/Keep, 12-hour catch times, enclosed card-shadow cleanup, and the Flow wave pill superseded by 3.9.82.

No fishing-loop, session, capture or server behavior changes in 3.9.82 itself. The candidate's version, `dist/autofish.user.js` and docs are already committed; only the release record, trailer and publication are missing.

## Read-only preflight (2026-11-29)

Run without changing the tree, the tag list or any remote state except the read-only GitHub checks below.

| Check | Result |
| :--- | :--- |
| Branch | `freebuff/trophy-card-rendering-and-autofish-audit` |
| HEAD | `6407bf7396ae51a1fdb648c27d4880994b7ff434` |
| `main` | `83d3a733a6b4a235f3cbe80788668567eaf96349`; `0` behind, **11 ahead** |
| Tag at HEAD | none; `git describe --tags --abbrev=0` reports `v3.9.79` |
| Version surfaces | `package.json` `3.9.82`; `package-lock.json` `3.9.82`; dist header `// @version 3.9.82`; dist core `version: "3.9.82"` |
| Committed dist | **646,519 bytes**; sha256 `f0a9af6b7ba9aec5b1ef9b2c2a5b31ca8868fbc3b777a8bc9f6ec702b731f74e` |
| `npm run typecheck` | exit `0` |
| `node build-userscript.js` | reproduced **646,519 bytes** and the identical sha256; `git diff --exit-code -- dist/autofish.user.js` clean |
| `node --test` | **572/572** pass, 0 fail |
| `node --check dist/autofish.user.js` | exit `0` |
| `git diff --check` | exit `0` |
| `node scripts/release.js --check` | exit `1`: `no local tag v3.9.82 — tag the release commit first` |
| Mirror visibility | `lowqualityloey/lofitown-autofishing-dist` is `public` |
| Stable install links | README lines 8 and 46, `AUTOFISH.md` line 395 and `install.html` line 72 use the stable URL; the only `releases/download/v…` strings are the documented warning examples (`v3.9.75`) |
| Worktree before this record | `M run.sh` only — a **mode-only** `100755 → 100644` diff with 0 content lines |

`release.js --check` stops at the missing tag, so it does **not** yet prove the publish path. There is no CI run for these commits (see blockers), no source or mirror release, and no fresh-profile install.

### Not verified by this preflight

- The fresh-profile stable install, the Tampermonkey dashboard row and the panel mount (blocking; runbook step 8).
- CI at the candidate SHA (the branch is unpushed; workflow triggers only on a `main` push or a pull request).
- The source/mirror asset match and anonymous latest-URL fetch (both need the tag and a source release).

## Blockers

| # | Blocker | Evidence | Unblock |
| -: | :--- | :--- | :--- |
| 1 | No release commit carries `HeyLoey-Milestone:` | None of the 11 commits has the trailer. `release.js` reads the trailer from the **tagged commit only**, so the tag must sit on a new release commit that carries it. | Runbook step 1 |
| 2 | No `v3.9.82` tag | `git tag -l v3.9.82` prints nothing; `release.js --check` exits `1` at the tag lookup | Runbook step 4, after CI |
| 3 | No CI at the candidate | `.github/workflows/test.yml` runs on `push` to `main` and `pull_request` only; the branch is unpushed | Runbook step 3 (`git push origin HEAD:main`, fast-forward) |
| 4 | No publication | No source or mirror release for `v3.9.82`; release notes still say “local working build, not published”; README/STATE/CHECKLIST carry no 3.9.82 result | Runbook steps 5–9 |
| 5 | Fresh-profile install not run | Blocking checklist item; last verified profile is 3.9.79 | Runbook step 8 |
| 6 | Release automation auth | The preflight's read-only `gh` calls succeeded here and the mirror is public, but the executing shell needs `gh auth status` for both repos | Runbook step 0 |

`run.sh` is no longer a blocker: the Windows checkout now sets repo-local `core.fileMode=false` (see below), so native Git does not report its exec-bit artifact and an explicit `git add` cannot pick it up.

## Release checklist

Copied from [docs/releases/CHECKLIST.md](../releases/CHECKLIST.md). Tick each item only with executed evidence.

### Before the tag

- [x] `package.json`, the `dist/autofish.user.js` header and the core `F.version` report the same version.
  - All four surfaces read `3.9.82` in the preflight table above.
- [x] `npm run typecheck`, `node --test` and `node build-userscript.js` pass; the committed `dist/` matches a fresh build.
  - Typecheck `0`; **572/572**; build reproduced **646,519 bytes** / sha256 `f0a9af6b…`; committed dist clean against HEAD.
- [x] `README.md`, `AUTOFISH.md`, `install.html` and the new release notes link the stable URL. No public install uses a `releases/download/v<version>/...` asset.
  - The stable URL is present in all four; the versioned strings in README/AUTOFISH/install are the documented warning examples.
- [ ] The release commit carries a `HeyLoey-Milestone:` trailer, the tag is on that commit, and CI is green.
  - Blocked: trailer and tag do not exist; CI has never run for these commits. Runbook steps 1, 3 and 4.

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

## Git client and `run.sh`

The Windows checkout previously reported `M run.sh` as a **mode-only** change: index `100755`, worktree `100644`, zero content lines. NTFS has no POSIX exec bit, so this is a checkout artifact, not a source change.

On 2026-11-29 this repo's local config was set to:

```sh
git config --local core.fileMode false
git config --local --get core.fileMode   # false
git status --short                       # empty
```

The setting is repo-local and is not committed. Native Git now ignores exec-bit differences in this checkout, so `git status`, `git add -A` and `git commit -a` cannot stage `run.sh`; the index keeps `100755` and the committed tree is unchanged. WSL Git remains the status/commit client of record (see `docs/STATE.md`), and `git update-index --chmod=+x run.sh` still changes a real mode regardless of this flag.

Because of this, the release commit stages an explicit file list and verifies `git diff --cached --name-only`; never use `git add -A` for the release commit.

## Owner runbook

Run in **this checkout** — the one that holds the 11 candidate commits and this record. A fresh clone of `main` does not contain them. Every remote step (push, tag, releases, publish) is owner-authorized only; stop after step 2 until approval is explicit.

### 0. Approval and preconditions

```sh
git status --short
git rev-parse --abbrev-ref HEAD
git rev-parse HEAD
git rev-parse main
git merge-base --is-ancestor main HEAD && echo "fast-forward: yes"
git merge-base --is-ancestor v3.9.79 HEAD && echo "base: v3.9.79"
git tag -l v3.9.82
git describe --tags --abbrev=0

gh auth status
gh api repos/lowqualityloey/lofitown-autofishing-dist --jq .visibility
gh release view v3.9.82 --repo lowqualityloey/lofitown-autofishing
gh release view v3.9.82 --repo lowqualityloey/lofitown-autofishing-dist
```

Expected:

- Branch is `freebuff/trophy-card-rendering-and-autofish-audit`; HEAD is `6407bf7` or the release commit created in step 1.
- `main` is an ancestor, so `HEAD:main` is a fast-forward.
- `v3.9.79` is an ancestor; `git describe` reports `v3.9.79`.
- `git tag -l v3.9.82` prints nothing.
- `git status --short` lists only this task, `docs/README.md` and `docs/STATE.md` (the release-record edits). If `run.sh` appears, stop and re-apply `core.fileMode false`.
- `gh auth status` succeeds for both repositories; mirror visibility is `public`.
- Both `gh release view` commands report not found. If either release exists, stop and investigate.

### 1. Create the release commit with the trailer

```sh
git add -- \
  docs/tasks/TASK-2026-11-29-release-3.9.82.md \
  docs/README.md \
  docs/STATE.md

git diff --cached --check
git diff --cached --stat
git diff --cached --name-only
```

Expected: exactly those three paths; no `run.sh`, no source or dist file. The version bump and the 646,519-byte build already live in the candidate commits.

```sh
git commit -m "$(cat <<'EOF'
release: v3.9.82 — trophy rules made visible, three-lane Flow wave

Ship the catch-time 24h wording, trophy-only capture scope, the
captureClean marker with legacy-only backfill, and the three-lane Flow wave.

Verification: npm run typecheck; node --test 572/572; node build-userscript.js;
node --check dist/autofish.user.js; git diff --check.

HeyLoey-Milestone: v3.9.82 candidate: trophy rules made visible, legacy-only clean hint, three-lane Flow wave; 572/572 tests.
EOF
)"
```

The commit-msg hook strips AI attribution; that is expected. Verify before any push or tag:

```sh
git status --short
git log -1 --format='%H%n%s%n%b'
git log -1 --format=%B | grep '^HeyLoey-Milestone: '
```

Expected: clean status, subject starts `release: v3.9.82`, trailer present. If anything is wrong, amend **now** — before the commit is pushed or tagged.

### 2. Prove the committed dist and the gate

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

Expected: dist diff `0`, typecheck `0`, **572/572**, docs **4/4**, diff check `0`, clean status, **646,519 bytes**, sha256 `f0a9af6b7ba9aec5b1ef9b2c2a5b31ca8868fbc3b777a8bc9f6ec702b731f74e`.

If the size or hash changes, stop. Do not tag a rebuilt dist. Repair and amend the release commit, then repeat this step.

### 3. Push `main` and require CI

**Remote action — owner approval required.** Every candidate commit sits on top of `main` (`main` is an ancestor), so this is a fast-forward with no merge commit:

```sh
git push origin HEAD:main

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

If `RUN_ID` is empty, the workflow has not appeared yet; wait and repeat the `gh run list` command. `headSha` must equal `RELEASE_SHA` and `conclusion` must be `success`. If CI fails, stop: do not tag or publish. Repair on a new commit, repeat steps 1–2 and push again.

Only a push to `main` (or a pull request) triggers the workflow; pushing the feature branch alone produces no CI run.

### 4. Create and push the annotated tag

**Remote action.** Confirm the tag is still absent, create it on the release commit, and push only that tag:

```sh
RELEASE_SHA=$(git rev-parse HEAD)
test -z "$(git tag -l v3.9.82)"
test "$(git rev-parse HEAD)" = "$RELEASE_SHA"

git tag -a v3.9.82 \
  -m "AutoFish 3.9.82 — trophy rules made visible, three-lane Flow wave"
test "$(git rev-parse v3.9.82^{commit})" = "$RELEASE_SHA"

git push origin v3.9.82
```

The tag must point at the release commit. If `v3.9.82` already exists, stop; never force-move a published tag. `release.js` refuses this tag if the commit lacks the `HeyLoey-Milestone:` trailer.

### 5. Create the source release

**Remote action.** Prove the worktree asset is the blob committed at the tag, then create the source release:

```sh
test "$(git hash-object dist/autofish.user.js)" = \
     "$(git rev-parse v3.9.82:dist/autofish.user.js)"

gh release create v3.9.82 \
  --repo lowqualityloey/lofitown-autofishing \
  --verify-tag \
  --title "AutoFish 3.9.82 — trophy rules made visible, three-lane Flow wave" \
  --notes-file docs/releases/3.9.82.md \
  dist/autofish.user.js

gh release view v3.9.82 \
  --repo lowqualityloey/lofitown-autofishing \
  --json tagName,isDraft,url,assets
```

Expected: tag `v3.9.82`, `isDraft` `false`, and `autofish.user.js` at **646,519 bytes** / sha256 `f0a9af6b…`. The notes may still read as a candidate until step 9.

### 6. Publish the mirror

**Remote action — this is the publish path, not a check:**

```sh
node scripts/release.js
```

Expected output includes:

```text
autofish 3.9.82 · v3.9.82
  tag            v3.9.82 → <release-sha>
  milestone      v3.9.82 candidate: trophy rules made visible, legacy-only clean hint, three-lane Flow wave; 572/572 tests.
  committed dist 646,519 bytes · sha256 f0a9af6b…
  fresh build    646,519 bytes · sha256 f0a9af6b… · match
  source asset   646,519 bytes · sha256 f0a9af6b… · match
  mirror asset   646,519 bytes · sha256 f0a9af6b… · match · published
  latest URL     646,519 bytes · sha256 f0a9af6b… · match (anonymous)

source and mirror releases are identical
```

The script refuses a private mirror, a tag without the trailer, a stale committed dist, a source asset that differs from the tag, and a mirror that does not serve the same bytes anonymously. If it fails, stop; do not edit the tag or upload a different file.

### 7. Require the read-only release check

```sh
node scripts/release.js --check
```

Expected: exit `0`, `both releases match the tagged build`, and `latest URL ... match (anonymous)`. This is the command that proves the source release, mirror release and anonymous stable URL all serve the tagged build. If it fails, stop before the fresh-profile check.

### 8. Fresh-profile stable install and panel mount (blocking)

Use a brand-new isolated Chrome for Testing profile, not the daily browser profile. The 3.9.79 recipe was Chrome for Testing `158.0.8127.88` with Tampermonkey `5.5.1`; use that recipe or a newer isolated browser.

1. Install Tampermonkey `5.5.1` in the fresh profile and pin it.
2. Open `chrome://extensions`, open Tampermonkey's **Details**, and enable **Allow User Scripts** (Chrome 138+).
3. Open the stable URL, not a versioned asset:

   ```text
   https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/latest/download/autofish.user.js
   ```

4. On the Tampermonkey install page, confirm **3.9.82** and click **Install**.
5. In the Tampermonkey dashboard, confirm the installed row reads `3.9.82 / 646 KB`.
6. Open the installed script's editor. Confirm `@version 3.9.82` and **Settings → Updates** shows the stable URL above as the **Update URL** (and, where visible, the **Download URL**).
7. Open a separate `https://app.lofi.town/` tab. On the sign-in screen, run these read-only probes:

   ```js
   window.__panel && window.__panel.mounted
   window.__fish && window.__fish.version
   window.__panel && window.__panel.guard && window.__panel.guard()
   document.querySelector('#autofish-panel') && document.querySelector('#autofish-panel').getBoundingClientRect()
   ```

8. Confirm `window.__panel.mounted` is `true`, the visible panel header reads **AutoFish v3.9.82**, `window.__fish.version` is exactly `3.9.82`, `#autofish-panel` is mounted (approximately 266 px wide; height varies), and `window.__panel.guard()` reports **0 tick errors**.
9. Open the trophy dock's viewer and confirm the 3.9.82 copy on the empty store: the heading reads `Trophy cards · 24h from catch · <profile>`, the empty footer reads `cards expire 24h after catch`, the **All** empty state names Epic, Legendary, Secret, event, Shiny and Golden catches, and no **Clean** action is offered. The panel uses a closed shadow root, so read the visible text rather than querying internals.

This verifies install, mount and the empty trophy state on the sign-in screen only; it does not prove a seated fishing session, a real capture or a populated trophy store. Those remain the live 3.9.82 evidence recorded in the audit and release notes.

### 9. Record the release and close the task

After step 8 passes:

- `docs/releases/3.9.82.md`: replace the candidate status with the publication date, tag target, source and mirror release URLs/timestamps, asset size/SHA-256, `release.js --check` result and the fresh-profile result; remove “Not published” from **Not done**.
- `README.md`: make 3.9.82 the current release, move 3.9.79 to previous, and update the panel-header/`__fish.version` examples.
- `docs/releases/CHECKLIST.md`: add the 3.9.82 result paragraph with the same evidence.
- `docs/tasks/TASK-2026-11-29-release-3.9.82.md`: set status **closed**, tick the remaining checklist items and record the release commit/tag, CI, publication times, assets and fresh-profile result.
- `docs/STATE.md`: update the executive summary, §3A execution state and the continuity log.
- `docs/README.md`: update the 3.9.82 release row and this task row.

Sync the final notes to both GitHub releases, then commit the docs-only record:

```sh
gh release edit v3.9.82 \
  --repo lowqualityloey/lofitown-autofishing \
  --notes-file docs/releases/3.9.82.md
gh release edit v3.9.82 \
  --repo lowqualityloey/lofitown-autofishing-dist \
  --notes-file docs/releases/3.9.82.md

git add -- \
  README.md \
  docs/README.md \
  docs/STATE.md \
  docs/releases/3.9.82.md \
  docs/releases/CHECKLIST.md \
  docs/tasks/TASK-2026-11-29-release-3.9.82.md
git diff --cached --check
git commit -m "docs: record the 3.9.82 release"
git push origin HEAD:main

node scripts/release.js --check
```

The docs commit is not tagged. `release.js --check` still verifies the tagged assets and the anonymous stable URL; it may report that the fresh-build cross-check was skipped because HEAD is no longer the tag.

## Manual / not run

- No release commit, trailer, tag, push, pull request, CI run, source release, mirror publish or fresh-profile install was performed while preparing this task.
- No code, dist or live-page change was made; the candidate and its 572/572 gate are unchanged from the preflight.
- The live tab was not touched. The 3.9.82 panel previously hot-swapped there remains a test build; a reload reverts it to the installed 3.9.79, and the stable URL still serves 3.9.79 until this runbook executes.
- The trophy audit's live proofs (29 cards, unreadable-card retry, scrim-card Clean) are recorded in the audit and release notes, not re-run here.
- A seated fishing session, a real catch under the installed 3.9.82 build and a populated trophy store in the fresh profile remain manual checks.

## Acceptance

1. This task copies the release checklist, marks exactly the items that preflight proved, and leaves every unexecuted item unticked.
2. The read-only preflight records branch, commits, divergence, version surfaces, dist bytes/SHA-256, the full gate and the `release.js --check` failure.
3. The blockers name the missing trailer, tag, CI, publication and fresh-profile check, and each points at a runbook step.
4. The runbook gives exact commands for the release commit and trailer, post-commit gate, `main` push and CI, annotated tag, source release, mirror publish, read-only check, fresh-profile install, and the closing docs record.
5. Native Git no longer reports `run.sh`'s mode artifact, and the release commit's explicit file list excludes it.
6. No remote or publication action is taken without explicit owner approval.

## Owner approval

This document prepares the release; it does not authorize it. The owner must explicitly approve the L3 remote actions before runbook step 3 (push), step 4 (tag), step 5 (source release) or step 6 (mirror publish). Steps 1–2 are local commits and checks; even those remain unrun until the owner asks for the release to proceed.
