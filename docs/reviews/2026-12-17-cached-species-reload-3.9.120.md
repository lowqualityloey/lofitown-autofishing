# 2026-12-17 cached Species reload check — hardened candidate

**Status: gate passed on the hardened candidate build; the 3.9.120 release build differs only in the version stamp.** This note records the live reload check for the D1 fix before the 3.9.120 release was prepared.

- **Candidate:** hardened `dist/autofish.user.js`, **1,119,826 bytes / SHA-256 `f4bf9c008d902403e0dc46da53cfc5bc760ac60fb6b9d9c44d029c98e2f68b59`**, stamped 3.9.119 while still a candidate (fix commit `a1dd98b`). The 3.9.120 release build is rebuilt from the same source and changes only the version stamp to 3.9.120: **1,119,826 bytes / `344847e8cc78405ed4cda15c1c9dd9a6a4bd810f739047850050487592eae96a`**.
- **Method:** the candidate was injected at document-start into the open lofi.town game tab with CDP `Page.enable` + `Page.addScriptToEvaluateOnNewDocument`, replacing the installed-copy guard (`if (window.__autofishInstalled) return;` with `window.__autofishInstalled = true;`), then the tab was reloaded and the game's **Play** button was clicked. Town Almanac was not opened. The check ran on the game tab at 1170×874, DPR 1 (Chrome/155.0.8318.26, BrowserOS neo).
- **Result:**
  - Panel mounted; the injected candidate was the only mounted copy. `speciesSource: "game-cache"`, `gameCompletion` **225/232 (97%)**, shiny **50**, `speciesKey: "69-47ddbb90"`, `speciesSyncedAt: 1797421802877`; local ledger 101/232.
  - Query cache at the reload: only `burrow-preview`, `lobbyPlayer` and `pagedLobbyList` keys; no `fishingJournal` query key; `findJournalEntry` empty.
  - Storage snapshot `autofish:game-journal:v1`: 225 names, shiny 50, scope matching the live account id.
  - Accessibility tree: `Species completion from the saved game collection: 225 of 232 catalogue species, 97 percent, saved 17 Dec 12:50 am; Open Town Almanac → Fishing overview to sync` and `225/232 · 97%`.
  - Guard: `tickErrors: 0`. Town Almanac closed.
- **Limits:** raw JSON, screenshots and probe scripts were temporary and were removed after the check; this note is the retained record. The re-open resync (Town Almanac → Fishing overview → 225/232, `game`, Flow continues, guard 0) was observed on published 3.9.119 on 2026-12-16 in [the owner live check note](2026-12-16-owner-live-checks-3.9.119.md) and was not repeated here because the check deliberately kept Town Almanac closed. The live game tab was running the bot when the 3.9.120 release was prepared, so it was not reloaded again for the version-stamped rebuild.
- **Verdict:** the 3.9.119 D1 failure (reload falling back to the 101/232 local ledger) is fixed: the cached 225-species Species row shows after reload before opening Town Almanac. Unit coverage: `tests/game-journal.test.js` 18/18, including old/new account conflict, stale-journal and numeric-id cases.
