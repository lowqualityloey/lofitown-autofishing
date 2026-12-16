# Firefox live session — 3.9.119 (waived, unobserved)

**Status: waived / unobserved; not a pass.** No signed-in Firefox live audit was run for 3.9.119.

- **Build:** AutoFish **3.9.119**, published 2026-12-16 (tag `v3.9.119` → `3c2d3bb`; source/mirror 1,118,930 bytes / `0adcd40b…`); unchanged.
- **Blocker:** the real signed-in Firefox Developer Edition profile launched with `--remote-debugging-port=9229` was not available in this environment. A copied profile is not an acceptable substitute (second game session).
- **Harness:** none of the five `scripts/firefox-audit.js` commands in the owner runbook were started (running probe, fixed pause, fixed drawer, 1459×954 probe, 30-minute soak). No `docs/perf/firefox-real-*.json` file exists for 3.9.119, and no Firefox frame, snapshot, bubble-scan, long-task, guard or soak data was recorded.
- **Decision:** Firefox remains **unverified**. `README.md` and `PRODUCT.md` keep the Chrome/Edge-only claim. The `firefox-live-session` gate is **waived** to 3.9.120 and must be carried as a schema-v2 waiver on the next manifest; the published 3.9.119 manifest was not edited.
- **Owner action:** launch the real Firefox profile with `--remote-debugging-port=9229`, sign in to `https://app.lofi.town/`, keep the game tab visible and focused, and run the commands in [the owner runbook](2026-12-16-owner-live-runbook.md) §1. A pass would need the saved JSON, a review note with the measured gates, and a Chrome/Edge claim update decision.
- **Related evidence:** [2026-12-16 owner live checks for 3.9.119](2026-12-16-owner-live-checks-3.9.119.md).
