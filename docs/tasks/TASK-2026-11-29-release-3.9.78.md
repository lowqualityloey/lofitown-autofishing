# TASK-2026-11-29-release-3.9.78

**Status:** release candidate prepared; tag, push, source release, and mirror publish pending human execution
**Level:** 3 — release-critical
**Owner / Approver:** owner requested release ("ready to release now", 2026-11-29)
**Base:** `v3.9.77` public at `HEAD c5f2f61`

## Scope

Prepare the next candidate on top of the public `v3.9.77` release:

- Gift-box gate: `src/gift.js`, `src/vision.js`, `src/loop.js`, `src/diagnostics.js`,
  `autofish.js`, `session.js`, `panel.js`, `types.d.ts`, `build-userscript.js`,
  `tests/gift.test.js`, `tests/session.test.js`, `tests/profile-guard.test.js`.
- Trophy capture/UI follow-up already completed under
  [`TASK-2026-11-28-trophy-capture-and-ui-audit`](TASK-2026-11-28-trophy-capture-and-ui-audit.md):
  `src/timing.js`, `autofish.js`, `panel.js`, `THIRD_PARTY_NOTICES.md`, related tests.
- Version, docs, release notes and `dist/autofish.user.js` rebuild.
- Excluded pre-existing dirt: `.pkab/`, `run.sh`, `docs/releases/3.9.51.md`,
  `docs/releases/3.9.56.md`, `docs/reviews/2026-11-23-catch-and-focus-live.md`.

## Candidate

- Version: `3.9.78`
- Asset size: **613,667 bytes**
- SHA-256: `1e37fb44eadcbd6c8fd503a44ae1cbb11d19f44ff8b685223192d14bac73b646`
- Release notes: [docs/releases/3.9.78.md](../releases/3.9.78.md)
- Review: [REVIEW-2026-11-28-trophy-capture-and-viewer-review](../reviews/2026-11-28-trophy-capture-and-viewer-review.md#REVIEW-2026-11-28-trophy-capture-and-viewer-review)

## Verification

- `npm run typecheck` — exit `0`.
- `node --test` — **538/538** pass; gift suite **20/20**.
- `node build-userscript.js` — wrote `dist/autofish.user.js` with header/core `3.9.78`.
- `node --check` on touched JS — exit `0`.
- `git diff --check` — clean.
- Real-code gift probe in the preview browser:
  - `OPEN!` → `gift`, `colored 0.221`; neutral tag → `name-tag`, `colored 0`.
  - prompt taps `1`; Town Key claim clicks `1`; released stage `none`; unsafe variant blocked
    with `0` clicks; no console errors.
- Trophy evidence is linked above; its review records the synthetic oversized capture, clipped
  fallback, browser harness, glass/scrim/Lucide/motion/chime checks, and the manual live limits.

## Manual / not run

- No live gift box: real prompt clickability, live claim acceptance, and box reach remain manual.
- No live oversized trophy catch and no audible chime session; those remain manual.
- No tag exists yet, so `node scripts/release.js --check` is intentionally **not run**. It can only
  verify a tagged source and mirror release.
- Fresh stable-install check for `3.9.78` is pending publication.

## Human release steps

The local release commit will carry a `HeyLoey-Milestone:` trailer so the vault records it and
`scripts/release.js` accepts the tag.

```sh
git tag -a v3.9.78 -m "AutoFish 3.9.78 — gift-box gate and edge-safe trophy capture"
git push origin main
git push origin v3.9.78
gh release create v3.9.78 dist/autofish.user.js \
  --title "AutoFish 3.9.78 — Gift-Box Gate & Edge-Safe Trophy Capture" \
  --notes-file docs/releases/3.9.78.md
node scripts/release.js
node scripts/release.js --check
```

Then update the release record with the publish time, source/mirror SHA-256, and the fresh-profile
stable-install result.

## Acceptance

1. `package.json`, `package-lock.json`, the dist header and the core report `3.9.78`.
2. Typecheck, build, full tests and `git diff --check` pass at the candidate.
3. Gift gate and trophy follow-up are covered by executable tests; live-only checks are recorded as
   manual rather than claimed.
4. No tag, push, source release, mirror publication, or deploy was executed by the agent; those
   remain human actions under the project's action-authority rule.
