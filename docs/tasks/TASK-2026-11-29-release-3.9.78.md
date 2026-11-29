# TASK-2026-11-29-release-3.9.78

**Status:** closed 2026-11-29; published; source, mirror, fresh-profile install and panel mount verified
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

## Release

- Version: `3.9.78`
- Tag: `v3.9.78` → release commit `353cf399baa6c58947f4f2b3f7f0005763ebf7a0`
- Source release: [v3.9.78](https://github.com/lowqualityloey/lofitown-autofishing/releases/tag/v3.9.78) — published `2026-11-29T00:28:52Z`
- Mirror release: [v3.9.78](https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/tag/v3.9.78) — published `2026-11-29T00:29:00Z`
- Asset size: **613,667 bytes**
- SHA-256: `1e37fb44eadcbd6c8fd503a44ae1cbb11d19f44ff8b685223192d14bac73b646`
- Stable URL: [autofish.user.js](https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/latest/download/autofish.user.js) — HTTP `200`, header/core `3.9.78`
- Release notes: [docs/releases/3.9.78.md](../releases/3.9.78.md)
- Review: [REVIEW-2026-11-28-trophy-capture-and-viewer-review](../reviews/2026-11-28-trophy-capture-and-viewer-review.md#REVIEW-2026-11-28-trophy-capture-and-viewer-review)

## Verification

- `npm run typecheck` — exit `0`.
- `node --test` — **538/538** pass; gift suite **20/20**.
- `node build-userscript.js` — wrote `dist/autofish.user.js` with header/core `3.9.78`.
- `node --check` on touched JS — exit `0`.
- `git diff --check` — clean.
- `node scripts/release.js --check` — exit `0`; source, mirror and anonymous latest URL match the tagged build.
- Stable URL — HTTP `200`, **613,667 bytes**, sha256 `1e37fb44…`, header/core `3.9.78`.
- Fresh-profile install and panel mount — **passed 2026-11-29**. In a brand-new isolated Chrome
  for Testing `158.0.8127.88` profile with Tampermonkey `5.5.1` and Chrome's **Allow User
  Scripts** enabled, the stable URL installed **3.9.78**; the dashboard listed `3.9.78 / 613 KB`,
  and the installed header showed `@version 3.9.78` with the stable `@updateURL`. Loading
  `https://app.lofi.town/` landed on the sign-in screen, where `window.__panel.mounted` was
  `true`, `#autofish-panel` measured 266 × 442 px, the panel header and `window.__fish.version`
  read `3.9.78`, and `window.__panel.guard()` reported 0 tick errors. This verifies the mount
  only, not a seated game session or trophy-store interaction.
- Real-code gift probe in the preview browser:
  - `OPEN!` → `gift`, `colored 0.221`; neutral tag → `name-tag`, `colored 0`.
  - prompt taps `1`; Town Key claim clicks `1`; released stage `none`; unsafe variant blocked
    with `0` clicks; no console errors.
- Trophy evidence is linked above; its review records the synthetic oversized capture, clipped
  fallback, browser harness, glass/scrim/Lucide/motion/chime checks, and the manual live limits.

## Manual / not run

- No live gift box: real prompt clickability, live claim acceptance, and box reach remain manual.
- No live oversized trophy catch and no audible chime session; those remain manual.

## Human release steps

Executed by the owner on 2026-11-29: annotated tag, branch push, source release, mirror publish and
`release.js --check`. The agent did not run any protected action; it verified and recorded the
result.

## Acceptance

1. `package.json`, `package-lock.json`, the dist header and the core report `3.9.78`.
2. Typecheck, build, full tests and `git diff --check` pass at the candidate.
3. Gift gate and trophy follow-up are covered by executable tests; live-only checks are recorded as
   manual rather than claimed.
4. The owner executed the tag, push, source release and mirror publication; the agent only verified
   and recorded them.
5. Fresh-profile install and panel mount for `3.9.78` passed on the sign-in screen; the release task is closed.
