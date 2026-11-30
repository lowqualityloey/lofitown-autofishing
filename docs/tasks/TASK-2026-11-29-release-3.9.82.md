# TASK-2026-11-29-release-3.9.82

## Execution-Control Projection

- **Task ID**: `TASK-2026-11-29-release-3.9.82`
- **Execution State**: `release complete; tag v3.9.82 on 29e727e, CI green, source and mirror published, read-only release check green, fresh-profile install/panel and empty trophy viewer passed; the docs-only release record closes the task`
- **Active Task Pointer**: `TASK-2026-11-29-release-3.9.82`
- **Next Action**: No release action remains. The docs-only release record is committed; do not re-tag, rebuild or republish `v3.9.82`.
- **Current Actor**: Buffy (Freebuff session); owner approver
- **Ceremony Level**: `3`
- **Specification**: `docs/releases/CHECKLIST.md` plus the 3.9.82 audit and release notes; released as v3.9.82 on top of public v3.9.79
- **Execution Scope**: `docs/tasks/TASK-2026-11-29-release-3.9.82.md`, `docs/releases/CHECKLIST.md`, the 11-commit 3.9.82 candidate, release notes, README/STATE records and the fresh-profile evidence
- **Start Time**: `2026-11-29`
- **Mapped `pk:tasks` Status**: `Done`

**Status:** **closed** — v3.9.82 published 2026-11-29; the release commit, CI, tag, source release, mirror publish, read-only release check and fresh-profile install/panel checks passed. No shipped-code defect was found, and the release was not re-cut.
**Level:** 3 — release-critical
**Owner / Approver:** owner approved the 3.9.82 release and requested the runbook be executed end to end (2026-11-29)
**Base:** public `v3.9.79` at `c3b31c09dc93869a5cad4a085b3d7f80ea354579`; release commit `29e727ece0af500c3fe63c2e03ca5c367ebd4a75`
**Version:** `3.9.82`
**Tag:** `v3.9.82` — **created on `29e727e` and pushed**
**Candidate:** released from `29e727e`; source and mirror releases published; public install is 3.9.82
**Release notes:** [docs/releases/3.9.82.md](../releases/3.9.82.md)
**Checklist:** [docs/releases/CHECKLIST.md](../releases/CHECKLIST.md)
**Audit:** [docs/reviews/2026-11-29-3.9.82-trophy-audit.md](../reviews/2026-11-29-3.9.82-trophy-audit.md)

## Release record

- Release commit: `29e727ece0af500c3fe63c2e03ca5c367ebd4a75` — `release: v3.9.82 — trophy rules made visible, three-lane Flow wave`
- Milestone trailer: `HeyLoey-Milestone: v3.9.82 candidate: trophy rules made visible, legacy-only clean hint, three-lane Flow wave; 572/572 tests.`
- Push: `83d3a73..29e727e HEAD -> main` (fast-forward; no merge commit)
- CI: run [`46313991575`](https://github.com/lowqualityloey/lofitown-autofishing/actions/runs/46313991575) — **success** at `29e727e`; `test` and `typecheck` jobs both passed
- Tag: annotated `v3.9.82` → `29e727e`; pushed to `origin`
- Source release: <https://github.com/lowqualityloey/lofitown-autofishing/releases/tag/v3.9.82> — published `2026-11-29T21:46:56Z`
- Mirror release: <https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/tag/v3.9.82> — published `2026-11-29T21:47:26Z`
- Asset: `dist/autofish.user.js` — **646,519 bytes** in both releases
- SHA-256: `f0a9af6b7ba9aec5b1ef9b2c2a5b31ca8868fbc3b777a8bc9f6ec702b731f74e` (GitHub asset digest matches)
- Header and core: `3.9.82`
- `node scripts/release.js --check`: exit `0`; both releases match the tagged build; anonymous latest URL match
- Public install: **3.9.82**
- Stable URL: <https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/latest/download/autofish.user.js>

## Fresh-profile result

In a brand-new isolated Chrome for Testing `158.0.8127.88` profile, Tampermonkey `5.5.1` was loaded from the Chrome Web Store CRX and **Allow user scripts** was switched on in `chrome://extensions` before the check. The extension's unpacked ID in this profile was `mimoibcineagnbcdfekdfankdpejaogk`.

1. Opening the stable URL produced Tampermonkey's install confirmation for **lofi.town AutoFish v3.9.82**, showing the stable URL as both `@downloadURL` and `@updateURL`; **Install** was clicked.
2. The Installed Userscripts dashboard listed **`3.9.82 / 646 KB`**.
3. Opening the script in the editor showed `@version 3.9.82` with the stable `@downloadURL` and `@updateURL`, and the full 646,260-character stored source.
4. A separate `https://app.lofi.town/` tab landed on the sign-in screen. `window.__panel.mounted` was `true`, `window.__fish.version` returned `3.9.82`, and `window.__panel.guard()` reported `tickErrors: 0`. The expanded panel measured **266 × 428 px**; the closed-shadow header read **AutoFish** + **v3.9.82** (read through CDP's pierced DOM tree).
5. The trophy dock opened a viewer on the empty store. It showed the heading `Trophy cards · 24h from catch · default`, the **All** empty state `No saved trophy cards in the last 24h. Only Epic, Legendary, Secret, event, Shiny and Golden catches are saved.`, and the footer `0/40 saved · cards expire 24h after catch`. There was no `to clean` suffix; **Clean** and **Restore** were disabled, and the lightbox's **Keep**/**Download** controls were present.

This verifies install, update metadata, mount, the closed-shadow header and the empty trophy state on the sign-in screen. It does not prove a seated fishing session, a real catch under the installed build, or a populated trophy store. The isolated browser was stopped and its temporary profile and downloaded artifacts were deleted afterwards.

## Scope

Released the 11-commit candidate on top of public `v3.9.79`, including the unpublished 3.9.80 and 3.9.81 builds:

- 3.9.82: catch-time 24h wording, trophy-only capture scope, the `captureClean` marker with a legacy-only backfill (an unreadable card is never marked), and the three-lane Flow wave.
- 3.9.81: a focused text field is a typing pause, the card-first loss check, and the seat probe that verifies `localPlayer` before pausing.
- 3.9.80: trophy retention/Keep, 12-hour catch times, enclosed card-shadow cleanup, and the Flow wave pill superseded by 3.9.82.

No fishing-loop, session, capture or server behavior changed in 3.9.82 itself.

## Final gate results

| Check | Result |
| :--- | :--- |
| `npm run typecheck` | exit `0` |
| `node build-userscript.js` | exit `0`; wrote **646,519 bytes**, identical sha256 |
| `git diff --exit-code -- dist/autofish.user.js` | clean at the release commit |
| `node --test` | **572/572 pass**, 0 fail, 0 skipped |
| `node --test tests/docs.test.js` | **4/4 pass** |
| `node --check dist/autofish.user.js` | exit `0` |
| `git diff --check` | clean, exit `0` |
| CI run `46313991575` | **success** at `29e727e` |
| `node scripts/release.js --check` | exit `0`; both releases match the tagged build; anonymous latest URL match |
| Fresh-profile install/panel | **passed**; see above |

The committed-dist freshness guard is part of the suite, and the post-commit dist proof was clean before the tag.

## Release checklist

Copied from [docs/releases/CHECKLIST.md](../releases/CHECKLIST.md). Tick each item only with executed evidence.

### Before the tag

- [x] `package.json`, the `dist/autofish.user.js` header and the core `F.version` report the same version.
  - All surfaces read `3.9.82`; the preflight recorded `package.json`, `package-lock.json`, the header and `version: "3.9.82"` in the core.
- [x] `npm run typecheck`, `node --test` and `node build-userscript.js` pass; the committed `dist/` matches a fresh build.
  - Typecheck `0`; **572/572**; build reproduced **646,519 bytes** / sha256 `f0a9af6b…`; committed dist clean.
- [x] `README.md`, `AUTOFISH.md`, `install.html` and the new release notes link the stable URL. No public install uses a `releases/download/v<version>/...` asset.
  - Verified in preflight; the versioned strings are the documented warning examples only.
- [x] The release commit carries a `HeyLoey-Milestone:` trailer, the tag is on that commit, and CI is green.
  - Trailer present on `29e727e`; tag points at it; run `46313991575` succeeded at that exact SHA.

### Publish

- [x] Create the source release with `dist/autofish.user.js`.
  - Source release `v3.9.82`, `isDraft: false`, asset **646,519 bytes** / sha256 `f0a9af6b…`.
- [x] `node scripts/release.js` publishes the mirror and prints `latest URL ... match (anonymous)`.
  - Mirror published; output included `mirror asset … match · published` and `latest URL … match (anonymous)`.
- [x] `node scripts/release.js --check` is green.
  - Exit `0`; `both releases match the tagged build`.

### Stable install (blocking)

- [x] In a fresh Tampermonkey profile, open the stable URL above - not a versioned asset - and let Tampermonkey install it.
  - Brand-new Chrome for Testing `158.0.8127.88` profile with Tampermonkey `5.5.1`; stable URL installed through Tampermonkey's confirmation.
- [x] The Tampermonkey dashboard lists the new version, and the script's **Update URL** field is the stable URL above.
  - Dashboard: `3.9.82 / 646 KB`; editor header: `@version 3.9.82`, stable `@downloadURL` and `@updateURL`.
- [x] In Chrome 138+, enable **Allow User Scripts** for Tampermonkey in `chrome://extensions` before the panel check.
  - The detail page's **Allow user scripts** toggle was switched on and verified `checked: true` before install.
- [x] A separate `app.lofi.town` tab mounts the new panel version; the panel header and `__fish.version` agree with it.
  - Panel mounted, 266 × 428 px expanded; header **AutoFish v3.9.82**; `__fish.version` `3.9.82`; guard 0 tick errors.
- [x] A versioned asset is never offered as an install link. Note (2026-11-29): the versioned 3.9.75/3.9.79 assets carry the current stable `@updateURL`, and Tampermonkey 5.5.1 updated fresh versioned installs of both to 3.9.82; the stable URL remains the canonical link and is the safe path for older builds whose header points elsewhere.
  - Fresh install used the stable URL. The 2026-11-29 update-path recheck separately installed the versioned 3.9.79 asset; its current stable `@updateURL` was stored and it updated to 3.9.82.

### After publishing

- [x] The release notes record the publish time, asset size/SHA-256 and the stable-install result.
  - [docs/releases/3.9.82.md](../releases/3.9.82.md) now carries the release record and fresh-profile result.
- [x] `README.md` names the new version and notes, and `docs/STATE.md` records the release.
  - README current release is 3.9.82 with 3.9.79 previous; STATE §7/§8 and §3A record the release.

## Executed runbook

Executed by the agent on 2026-11-29 after explicit owner approval. The remote steps are retained as the release record; do not re-run them.

### 0. Preconditions

```sh
git rev-parse HEAD          # 6407bf7
git rev-parse main          # 83d3a73; main is an ancestor (fast-forward)
git tag -l v3.9.82          # empty
git describe --tags --abbrev=0   # v3.9.79
gh auth status              # authenticated as lowqualityloey
gh api repos/lowqualityloey/lofitown-autofishing-dist --jq .visibility   # public
gh release view v3.9.82 …   # not found in either repository
```

All expected values held; the worktree contained only this task, `docs/README.md` and `docs/STATE.md` (the `run.sh` exec-bit artifact was suppressed by repo-local `core.fileMode=false`).

### 1. Release commit

```sh
git add -- docs/tasks/TASK-2026-11-29-release-3.9.82.md docs/README.md docs/STATE.md
git commit -m "release: v3.9.82 — trophy rules made visible, three-lane Flow wave" …
git log -1 --format=%B | grep '^HeyLoey-Milestone: '
```

Created `29e727e` with the trailer; the post-commit hook logged the milestone. No source or dist file was staged.

### 2. Post-commit gate

`node build-userscript.js`, `git diff --exit-code -- dist/autofish.user.js`, `npm run typecheck`, `node --test`, `node --test tests/docs.test.js`, `git diff --check` and `git status --short` were all green; dist stayed **646,519 bytes** / `f0a9af6b…`.

### 3. Push and CI

```sh
git push origin HEAD:main
gh run watch 46313991575 --repo lowqualityloey/lofitown-autofishing --exit-status
gh run view 46313991575 --json headSha,status,conclusion,url
```

Push was the fast-forward `83d3a73..29e727e`. `headSha` was `29e727e`, `status` `completed`, `conclusion` `success`.

### 4. Annotated tag

```sh
git tag -a v3.9.82 -m "AutoFish 3.9.82 — trophy rules made visible, three-lane Flow wave"
git push origin v3.9.82
```

`v3.9.82^{commit}` equals `29e727e`; only the tag was pushed.

### 5. Source release

```sh
test "$(git hash-object dist/autofish.user.js)" = "$(git rev-parse v3.9.82:dist/autofish.user.js)"
gh release create v3.9.82 --repo lowqualityloey/lofitown-autofishing --verify-tag \
  --title "AutoFish 3.9.82 — trophy rules made visible, three-lane Flow wave" \
  --notes-file docs/releases/3.9.82.md dist/autofish.user.js
```

Published at `2026-11-29T21:46:56Z`; asset **646,519 bytes**, digest `sha256:f0a9af6b…`.

### 6. Mirror publish

```sh
node scripts/release.js
```

Output: committed/fresh/source/mirror all **646,519 bytes** / `f0a9af6b…`; `mirror asset … published`; `latest URL … match (anonymous)`; `source and mirror releases are identical`. Mirror published at `2026-11-29T21:47:26Z`.

### 7. Read-only release check

```sh
node scripts/release.js --check
```

Exit `0`; both releases match the tagged build; anonymous latest URL match.

### 8. Fresh profile

The recipe and result are recorded in **Fresh-profile result** above. Tampermonkey was loaded from the store CRX into a new Chrome for Testing profile, **Allow user scripts** was enabled, the stable URL installed 3.9.82, and the dashboard, editor, panel and empty trophy viewer all agreed. The browser and temporary profile were removed afterwards.

### 9. Release record

This task, the release notes, `docs/releases/CHECKLIST.md`, `README.md`, `docs/README.md` and `docs/STATE.md` were updated, the final notes were synced to both GitHub releases, and the docs-only record commit was pushed to `main`; `release.js --check` was rerun afterwards.

## Manual / not run

- No seated fishing session or real catch was re-run in the fresh profile; the panel and trophy checks cover the sign-in screen only.
- No populated trophy store was exercised in the fresh profile. The 3.9.82 live proofs (29 cards, unreadable-card retry, scrim-card Clean) remain the live evidence recorded in the audit and release notes.
- The fresh-profile browser ran headless; install, update metadata, panel mount and DOM state were verified directly, not by a visual screenshot.
- No code or dist change was made after the tag. The docs-only record commit is untagged; `release.js --check` still verifies the tagged assets.
- The daily browser profile was not modified; the hot-swapped test panel in the live tab remains a test build until its tab is reloaded.

## Acceptance

1. The release task records the release commit/tag, CI, asset size/SHA-256, publication times and the read-only check.
2. The full checklist is copied into the task and fully ticked with executed evidence.
3. The executed runbook records the trailer, post-commit gate, fast-forward push, CI, annotated tag, source release, mirror publish and read-only check.
4. The blocking fresh-profile install/panel check passed on the sign-in screen, and its limits are recorded rather than overstated.
5. No shipped-code defect was found and no release was re-cut.
6. The task is closed with the published assets and fresh-profile result recorded.

## Owner approval

The owner approved the 3.9.82 release and requested execution of the runbook end to end on 2026-11-29. The push, tag, source release and mirror publish were executed under that approval; the result and the fresh-profile scope are recorded above.
