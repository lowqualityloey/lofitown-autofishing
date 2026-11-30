# AutoFish release checklist

The stable install URL is the only public install path:

`https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/latest/download/autofish.user.js`

Copy this list into the release task and tick every item before and after publishing.

**3.9.83 candidate (2026-11-30) — cut locally, not published.** Package, userscript header and
core `F.version` are `3.9.83`; the local asset is **669,778 bytes** / SHA-256
`e6df637cccda7315d4d10c3abfe93ddb48f22fa7d51f3a0a6f93e3be7d1fef40`. The release commit carries the
required trailer on `fix/live-feedback-3.9.83`; merge, tag, CI, source/mirror releases, the anonymous
stable-URL check and the fresh-profile install are **still pending**. Local gates: 596/596 tests,
typecheck 0, docs 4/4, doctor 0, build and `node --check` clean.

## Before the tag

- [ ] `package.json`, the `dist/autofish.user.js` header and the core `F.version` report the same version.
- [ ] `npm run typecheck`, `node --test` and `node build-userscript.js` pass; the committed `dist/` matches a fresh build.
- [ ] `README.md`, `AUTOFISH.md`, `install.html` and the new release notes link the stable URL. No public install uses a `releases/download/v<version>/...` asset.
- [ ] The release commit carries a `HeyLoey-Milestone:` trailer, the tag is on that commit, and CI is green.

## Publish

- [ ] Create the source release with `dist/autofish.user.js`.
- [ ] `node scripts/release.js` publishes the mirror and prints `latest URL ... match (anonymous)`.
- [ ] `node scripts/release.js --check` is green.

## Stable install (blocking)

- [ ] In a fresh Tampermonkey profile, open the stable URL above - not a versioned asset - and let Tampermonkey install it.
- [ ] The Tampermonkey dashboard lists the new version, and the script's **Update URL** field is the stable URL above.
- [ ] In Chrome 138+, enable **Allow User Scripts** for Tampermonkey in `chrome://extensions` before the panel check.
- [ ] A separate `app.lofi.town` tab mounts the new panel version; the panel header and `__fish.version` agree with it.
- [ ] A versioned asset is never offered as an install link. Current builds carry the stable URL above as `@updateURL`, and Tampermonkey 5.5.1 honors it; fresh versioned 3.9.75 and 3.9.79 installs both updated to 3.9.82 (2026-11-29). The stable URL stays the only public install link because it always serves the newest build and is the safe path for older builds whose header points elsewhere.

## After publishing

- [ ] The release notes record the publish time, asset size/SHA-256 and the stable-install result.
- [ ] `README.md` names the new version and notes, and `docs/STATE.md` records the release.

**3.9.82 result (2026-11-29):** publishing checks **passed**. Source and mirror releases are published
from tag `v3.9.82` → `29e727e`; CI run `46313991575` succeeded at that commit; the source release
published `2026-11-29T21:46:56Z` and the mirror `2026-11-29T21:47:26Z`; both assets are 646,519 bytes /
sha256 `f0a9af6b7…`; the anonymous stable URL serves the tagged build; and
`node scripts/release.js --check` exited `0` with "both releases match the tagged build".
**Fresh-profile install and panel mount for 3.9.82 — passed (2026-11-29).** In a brand-new isolated
Chrome for Testing `158.0.8127.88` profile with Tampermonkey `5.5.1`, **Allow user scripts** was enabled
before the stable URL installed **3.9.82**; the dashboard listed `3.9.82 / 646 KB`, and the editor
carried `@version 3.9.82` with the stable `@downloadURL` and `@updateURL`. Loading `https://app.lofi.town/`
landed on the sign-in screen, where `window.__panel.mounted` was `true`, `#autofish-panel` measured
266 × 428 px, the closed-shadow header read **AutoFish v3.9.82**, `window.__fish.version` returned
`3.9.82`, and `window.__panel.guard()` reported 0 tick errors. The empty trophy viewer showed
`Trophy cards · 24h from catch · default`, the trophy-only capture scope, and
`0/40 saved · cards expire 24h after catch`, with no `to clean` and a disabled Clean. This verifies the
sign-in screen only, not a seated game session or a populated trophy store; the browser was headless
and its temporary profile was removed afterwards. No shipped-code defect was found; the release was
not re-cut.

**Update path 3.9.79 → 3.9.82 — passed (2026-11-29).** In a brand-new isolated Chrome for Testing `158.0.8127.88` profile with Tampermonkey `5.5.1`, installing the versioned `v3.9.79` asset showed that asset as the install SOURCE and the current stable URL as `@updateURL`; the dashboard listed `3.9.79 / 628 KB`, and **Settings → Updates → Update URL** stored the stable URL. **Check for userscript updates** moved the dashboard to `3.9.82 / 646 KB`; the editor then carried `@version 3.9.82` with the stable `@downloadURL`/`@updateURL`, and the settings Update URL stayed stable. Repeating with the `v3.9.75` asset (`3.9.75 / 542 KB`) also updated to `3.9.82 / 646 KB`, superseding the earlier versioned-install warning for builds carrying the current stable header. Headless; install/update metadata was read directly, not from a screenshot; the isolated profile was removed.

**3.9.79 result (2026-11-29):** publishing checks **passed**. Source and mirror releases are
published from tag `v3.9.79` → `c3b31c0`; CI run `46238845461` succeeded at that commit; the source
release published `2026-11-29T07:37:51Z` and the mirror `2026-11-29T07:38:05Z`; both assets are
628,140 bytes / sha256 `d49ba1c3…`; the anonymous stable URL returned HTTP `200` with header/core
`3.9.79`; and `node scripts/release.js --check` exited `0` with "both releases match the tagged
build". **Fresh-profile install and panel mount for 3.9.79 — passed (2026-11-29).** In a brand-new
isolated Chrome for Testing `158.0.8127.88` profile with Tampermonkey `5.5.1` and Chrome's **Allow
User Scripts** enabled, Tampermonkey **Utilities → Import from URL** installed the stable URL; the
install confirmation showed **3.9.79** with the stable `@downloadURL` and `@updateURL`, and the
dashboard listed `3.9.79 / 628 KB`. Loading `https://app.lofi.town/` landed on the sign-in screen,
where `window.__panel.mounted` was `true`, `#autofish-panel` measured 266 × 472.875 px (expanded),
the header read **AutoFish v3.9.79**, `window.__fish.version` returned `3.9.79`, and
`window.__panel.guard()` reported 0 tick errors. The focus toggle showed `data-focus-mode="1"` and
the honest **waiting for the game UI** status (`promptMask()` `eligible:false, reason:"no-surface"`);
all seven chime tiers were disabled with `aria-disabled="true"`, no green `on` class, and the
required title while the master was off; focusing the trophy search and typing `betta` set the field to
`betta` while document/window keydown, keyup and keypress logs stayed empty. This verifies the
sign-in panel, not a seated game session or trophy-store interaction. No seated prompt clear was
re-run, so actual focus hiding and the `prompt hidden`/merged states remain the earlier live
evidence. No shipped-code defect was found; the release was not re-cut.

**3.9.78 result (2026-11-29):** publishing checks **passed**. Source and mirror releases are
published from tag `v3.9.78` → `353cf39`; both assets are 613,667 bytes / sha256
`1e37fb44…`; the anonymous stable URL returned HTTP `200` with header/core `3.9.78`; and
`node scripts/release.js --check` exited `0` with "both releases match the tagged build".
**Fresh-profile install and panel mount for 3.9.78 — passed (2026-11-29).** In a brand-new isolated
Chrome for Testing `158.0.8127.88` profile with Tampermonkey `5.5.1` and Chrome's **Allow User
Scripts** enabled, opening the stable URL installed **3.9.78**; the dashboard listed
`3.9.78 / 613 KB`, and the script editor's installed header showed `@version 3.9.78` with the stable
`@updateURL` above. Loading `https://app.lofi.town/` landed on the sign-in screen, where
`window.__panel.mounted` was `true`, `#autofish-panel` measured 266 × 442 px, the panel header read
`v3.9.78`, `window.__fish.version` returned `3.9.78`, and `window.__panel.guard()` reported 0 tick
errors. This verifies the mount on the sign-in screen, not a seated game session or trophy-store
interaction.

**3.9.77 result (2026-11-29):** the fresh-profile installation and panel-mount result **passed**. In a brand-new isolated Chrome for Testing `158.0.8127.88` profile with Tampermonkey `5.5.1`, enabling Chrome's **Allow user scripts** and opening the stable URL installed **3.9.77**; the dashboard listed `3.9.77 / 561 KB`, and the editor's **Settings → Updates → Update URL** stored the stable URL above. Loading `https://app.lofi.town/` in that profile landed on the sign-in screen, where `window.__panel.mounted` was `true`, `#autofish-panel` was present at 266 × 403 px, and both the panel header and `window.__fish.version` read `3.9.77`. This verifies the fresh-profile panel mount on the sign-in screen, not a seated game session or trophy-store interaction. The earlier claim that a versioned 3.9.75 install answered "No update found" is superseded: the 2026-11-29 recheck showed that asset already carried the current stable `@updateURL`, and a fresh Tampermonkey 5.5.1 install updated to 3.9.82.
