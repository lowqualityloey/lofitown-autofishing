# TASK-2026-12-29 — Trophy card cleanup rev 4: keep white card art, clear white spots and blue circles, repair erased art (L2)

- **Task ID**: `TASK-2026-12-29-trophy-cleanup-rev4`
- **Task Record**: `docs/tasks/TASK-2026-12-29-trophy-cleanup-rev4.md`
- **Status**: **IMPLEMENTED, CHECKS PASS, LIVE-VERIFIED IN ASIDE — unreleased candidate on 3.9.136; no version bump, merge, tag or release.** Built and checked 2026-12-29; live clean in Aside on the built code (profile `nepchur`): 53 stored cards moved rev 3 → rev 4, 23 changed with a backup of the original, 0 failed. See §6.
- **Ceremony Level**: 2 (Controlled) — trophy-card cleanup in `src/timing.js`, `panel.js`, `autofish.js`, tests and docs.
- **Specification**: `docs/specs/2026-12-29-trophy-cleanup-rev4.md`
- **Work Type**: Bug Fix
- **TDD Enforcement Mode**: disabled (project convention; synthetic frame tests, fixture tests, panel tests and the live check cover the behavior)
- **Authorization checkpoint** (`AUTH-2026-12-29-trophy-cleanup-rev4`): owner instruction 2026-12-29, "Implement the rev 4 trophy cleanup plan. First read the five stored cards in Aside to see which have a backup, then apply the fix with tests, build, and live-check the cards. pk:auto commit eveyrthing until pr". Authorized: local commits on the working branch (including the earlier uncommitted 2026-12-29 candidate work), branch push and a draft PR (PR #46, https://github.com/lowqualityloey/lofitown-autofishing/pull/46). Not authorized: version bump, merge, tag, release or publish.
- **Execution Scope**: `src/timing.js`, `panel.js`, `autofish.js`, `tests/timing.test.js`, `tests/trophy-ui.test.js`, `tests/trophy-render.test.js`, `tests/panel-render.test.js`, `dist/autofish.user.js`, `docs/specs/2026-12-29-trophy-cleanup-rev4.md`, this record, `docs/README.md`, `AUTOFISH.md`, `docs/STATE.md`. The branch commits also carry the earlier uncommitted 2026-12-29 work (pause stops the walk + last-seat arrival; walk around obstacles + stool seats) under the same instruction. No version bump, merge, tag, release or publish.
- **Execution State**: implemented, tested and build-verified 2026-12-29; live-verified in Aside 2026-12-29 on the built code; docs updated; committed to the branch and opened as draft PR #46 (https://github.com/lowqualityloey/lofitown-autofishing/pull/46).
- **Mapped `pk:tasks` Status**: implemented — local commits, checks pass, live-verified in Aside
- **Active Task Pointer**: `TASK-2026-12-29-trophy-cleanup-rev4` (unreleased candidate on 3.9.136)
- **Owner / Current Actor**: `Buffy`
- **Start Time**: 2026-12-29 20:00 NZDT (2026-12-29 07:00 UTC)
- **Owner instruction (2026-12-29)**: "followup concerns those trophy fish cards are showing small white spots, erased white/blank area in some cards like legendary and secret fish and blue circles too. review and investigate plan to resolve this" — then the implement instruction above.

## 1. Objective

Stop the trophy-card cleanup from erasing white card art on Legendary and Secret cards, clear the remaining white spots and pale/cyan particles from saved cards, and approximate the art the rev-3 pass already erased where no backup exists.

## 2. Steps (as implemented)

0. **Step 0 — read the stored cards first**: read `cleanRev`, `cleanStats`, `backupBlob` and the PNG bytes of the five owner cards from `autofish:trophies:v1` in Aside before changing code. Result (2026-12-29): 53 `cards` all rev 3 with 0 backups; 2 `kept` rev 0 (one with a blob, one without a blob and `captureError: 'inner-not-settled'`) → §6.
1. **T1 — Card frame rectangle (`src/timing.js`, D1)**: `cardFrameRect(r, o)` from the opaque silhouette: longest opaque run per row/column, mode over runs ≥ 60 % of the widest/tallest within ±2 px; W,H ≥ 120 and aspect 0.60..1.0 or `null`; all-opaque image → whole image. Exported.
2. **T2 — Bright/cool particle classes (`src/timing.js`, D2)**: candidates = near-white (`r,g,b ≥ 236`) OR cool-bright (`g ≥ 190, b ≥ 200, r ≥ 120, b ≥ r + 6`) pixels outside the rectangle; pale rim (`g ≥ 150, b ≥ 170, b ≥ r + 30, r < 150`) joins a candidate one step outside; protection = rectangle, fallback = opened opaque body.
3. **T3 — Gates (`src/timing.js`, D3)**: rev-3 scale limits (`q = max(1, min(w,h)/380)`, area 4q²..1024q², side 2q..48q, aspect ≤ 4.2, fill ≥ 40 %), exposure ≥ 0.5, bottom-right 20 %×20 % badge-zone exemption.
4. **T4 — Overlap repair (`src/timing.js`, D4)**: clear outside pixels only; in-rect bright pixels connected to the candidate repaired from the nearest opaque non-part pixel along the column (taller/square) or row (wider) when the in-rect part is ≤ 30 % of the candidate (`7 * in > 3 * area` aborts), else left untouched.
5. **T5 — Rev bump, skip gate and metadata (`panel.js`, `autofish.js`, D6)**: `TROPHY_CLEAN_REV = 4`; `cleanTrophyBlob` skip gate adds `!blueSpecks && !repairedPixels && !holesFilled`; `saveTrophyCard` `captureClean` copies `whitePixels`, `blueSpecks`, `bluePixels`, `repairedPixels`, `holesFilled`, `holePixels`; `captureMeta` records them; `markAlreadyScrubbed` backfills zeros.
6. **T6 — Rev-3 hole repair (`src/timing.js` + `panel.js`, D8)**: `repairCardFrameHoles(r, o)`: pillar bands = outer `t = max(6, round(0.055 * W))` columns, rows `pTop + t .. pBot − t`; enclosed vertical transparent runs ≤ `max(48, 0.2 * H)` filled opaque white (255,255,255,255); new buffer + `{ holesFilled, holePixels }`; `cleanTrophyBlob(blob, { repairHoles })` runs it after `stripCardSpecks`; `cleanSavedTrophies` passes `repairHoles: !rec.backupBlob && rev > 0 && rev <= 3`.
7. **T7 — Re-clean source and backup (`panel.js`, D7)**: `cleanSavedTrophies` cleans from `rec.backupBlob || rec.blob`; changed record stores `backupBlob: rec.backupBlob || rec.blob`, new `blob`, `cleanedAt`, `cleanStats`, `cleanRev: 4`, `captureError: null`; skipped record stores only `cleanedAt`, `cleanStats`, `cleanRev: 4`; restore puts the backup back and clears rev.
8. **T8 — Tests**: `tests/timing.test.js` (six rev-4 tests replacing the two rev-3 white tests: `cardFrameRect` fixtures and synthetic, gold synthetic card, cyan-circle replica, Whale outline repair, real mackerel/puffer fixtures, `repairCardFrameHoles`; stats deepEqual and exports list updated), `tests/trophy-ui.test.js` (rev 4 pins, `captureClean` copy regexes, skip-gate regex, `cleanSavedTrophies` sandbox incl. backup/restore, extra `cleanTrophyBlob` cases for blue/repaired/hole-only cards), `tests/trophy-render.test.js` (rev-4 `needsTrophyClean` cases, capture meta checks), `tests/panel-render.test.js` (cleanRev 4); `tests/secret-trophy-behavior.test.js` unchanged and passing. Fixture "detached fin" colour changed from (230,235,240) to the fish colour (190,120,80) because a pale-blue blob in free space is now a particle.
9. **T9 — Build, live check and docs**: rebuild `dist/autofish.user.js`; live clean in Aside; update this record, the spec, `AUTOFISH.md`, `docs/README.md`, `docs/STATE.md`.

## 3. Explicit Non-Goals

- Card capture, settle gates, scrim strip, warm (orange) sparkle pass, detached-component pass, trophy viewer, star matcher.
- Exact restoration of white pixels erased from capture-time rev-3 cards without a backup (only the pillar-band hole fill).
- Particles fully inside the frame rectangle.
- Version bump, merge, tag, release or publish.

## 4. Acceptance Criteria

See `docs/specs/2026-12-29-trophy-cleanup-rev4.md` AC-01 to AC-07.

## 5. Verification Plan

- Focused: `node --test tests/timing.test.js tests/trophy-render.test.js tests/trophy-ui.test.js tests/secret-trophy-behavior.test.js tests/panel.test.js tests/panel-render.test.js`.
- Full: `node --test`; docs: `node --test tests/docs.test.js`.
- Typecheck: `node node_modules/typescript/bin/tsc --noEmit` in an LF copy with `npm ci`.
- Build: `node build-userscript.js`; `node --check dist/autofish.user.js`.
- Live (Aside): read the stored cards, clean once (`cleanSavedTrophies`), verify the stored blobs pixel by pixel, restore the run state.

## 6. Evidence & Results

### Step 0 — stored cards read in Aside (2026-12-29, before any code change)

- Store `autofish:trophies:v1`, profile `nepchur`: **`cards` 53 records, all `cleanRev` 3, 0 with `backupBlob`**; **`kept` 2 records, `cleanRev` 0**: Shiny Coelacanth `1797975073131:vqujv` (blob 12,582 bytes) and Barreleye Fish `1797990335539:vjmb1` (no blob, `captureError: 'inner-not-settled'`).
- The owner's cards in the store: Whale Shark `1798525150644:womz0`, `1798523644463:9ndt5`; Betta `1798519490075:quu4k`; Devil's Hole Pupfish `1798502388822:l7dhd`; Mermaid? `1798499110716:13ku4`; Narwhal `1798514545515:77nln`, `1798498690525:rip53`, `1798475985804:flxhj`, `1798469497405:nauma` (9 records). All 9 had a rev-3 blob and no backup.
- Decoded PNGs (`raw/` dumps, 522×653 for the Narwhals, 437×546 for the Whale Sharks, 378×472 for Mermaid?, 373×466 for the Pupfish, 372×465 for the Betta) and ran the rev-4 prototype (`jscheck`): Whale Sharks 2 specks 99 px + 18 px repaired to (94,72,41); Betta 9 px; Mermaid? 9 px + 3 holes 1368 px; Pupfish 2 specks 162 px (1 blue 153 px) + 3 holes 1125 px; Narwhal `nauma`/`flxhj` 3 specks 96 px, `rip53`/`77nln` 1 speck 45 px (cool); `shiny-puffer` all zeros.

### Implementation (2026-12-29, unreleased candidate on 3.9.136)

- `src/timing.js`: new exported `cardFrameRect`, new exported `repairCardFrameHoles`; `stripCardSpecks` bright/cool pass replaced by the rev-4 pass (D1–D5); stats now carry `blueSpecks`, `bluePixels`, `repairedPixels`, `holesFilled: 0`, `holePixels: 0`.
- `panel.js`: `TROPHY_CLEAN_REV = 4`; `cleanTrophyBlob(blob, opts)` runs `repairCardFrameHoles` when `opts.repairHoles` and merges `{ holesFilled, holePixels }` into stats; skip gate includes `blueSpecks`, `repairedPixels`, `holesFilled`; `saveTrophyCard` `captureClean` copies the new counters; `markAlreadyScrubbed` backfills zeros; `cleanSavedTrophies` cleans from `backupBlob || blob` with `repairHoles: !rec.backupBlob && rev > 0 && rev <= 3`.
- `autofish.js`: `captureMeta` records `whitePixels`, `blueSpecks`, `bluePixels`, `repairedPixels`, `holesFilled`, `holePixels`.
- Hardening after the audit: `stripCardSpecks` no longer treats bright pixels of a kept detached component (other than the card itself) as candidates, so a pale detached fin survives again; the `detached fin` fixture is back to pale (230,235,240); new test `stripCardSpecks rev 4 keeps a pale detached fin outside the frame and protects bright pixels when no frame rectangle is found` (also covers the `cardFrameRect === null` fallback protecting the opened body).

### Checks (2026-12-29, LF copy of the working tree with `npm ci`)

- **Focused**: `node --test tests/timing.test.js tests/trophy-render.test.js tests/trophy-ui.test.js tests/secret-trophy-behavior.test.js tests/panel.test.js tests/panel-render.test.js` → **399/399**.
- **Full suite**: `node --test` → **1345 tests: 1344 passed, 1 skipped, 0 failed** (`tests/live-evidence.test.js` needs the `.git` file present in the copy; it is).
- **Docs**: `node --test tests/docs.test.js` → **4/4**.
- **Typecheck**: `node node_modules/typescript/bin/tsc --noEmit` → exit 0.
- **Build**: `node build-userscript.js` twice → identical **1,558,405 bytes**, sha256 **`902e361164796e55d000ab0e53886a0741902604a06e28091a628fe435299dee`**; `node --check dist/autofish.user.js` passes.

### Live check (Aside, profile `nepchur`, 2026-12-29)

- **Setup**: the game tab had the old 3.9.136 panel and bot running; the old panel was unmounted and the bot stopped through the page, then the built payload (the `dist/autofish.user.js` body with a hook exposing `cleanSavedTrophies`, `cleanTrophyBlob`, `trophyCleanRev`, `needsTrophyClean`, `TROPHY_CLEAN_REV_VALUE` on `window.__panel`, evaluated in the game tab) was run after clearing `window.__autofishInstalled` and `window.__panel = {}`. After install: `__fish.version` 3.9.136, `__panel.TROPHY_CLEAN_REV_VALUE` 4, `AutoFishTiming.cardFrameRect` and `repairCardFrameHoles` functions, panel mounted, fish keys 99.
- **First injection attempts** returned early: the build's outer guard `if (window.__autofishInstalled) return;` saw the old script's flag, so nothing changed; after clearing the flag with an existing `{}` panel object the build installed and mounted (earlier attempts had set `window.__panel = null`, which made the hook throw; fixed by keeping an object).
- **Clean run**: `window.__panel.cleanSavedTrophies('nepchur')` (the same function the Clean button calls with `profileName()`) took **2458 ms**, no error: 54 targets (53 `cards` + kept Shiny Coelacanth), **23 changed, 31 already clean, 0 failed**. After: 53 `cards` rev 4, kept Shiny Coelacanth rev 4; kept Barreleye Fish stays rev 0 (no blob); `needsTrophyClean` false for all 55 records; 23 `backupBlob`s stored (original kept, new blob only in `blob`).
- **Running totals over the 23 changed cards**: `whiteSpecks` 33 / `whitePixels` 894, `blueSpecks` 3 / `bluePixels` 243, `repairedPixels` 36, `holesFilled` 16 / `holePixels` 2718, `removed` 0, `edgeSpecks` 4, `scrimPixels` 0.
- **Per-card results of the 23 changed cards** (`whiteSpecks/whitePixels`, `blueSpecks/bluePixels`, `repairedPixels`, `holesFilled/holePixels`):

| Card | ID | White | Blue | Repaired | Holes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Whale Shark | `womz0` | 2 / 99 | 0 | 18 | 0 |
| Whale Shark | `9ndt5` | 2 / 99 | 0 | 18 | 0 |
| Devil's Hole Pupfish | `l7dhd` | 2 / 162 | 1 / 153 | 0 | 3 / 1125 |
| Mermaid? | `13ku4` | 1 / 9 | 0 | 0 | 3 / 1368 |
| Narwhal | `nauma` | 3 / 96 | 0 | 0 | 0 |
| Narwhal | `flxhj` | 3 / 96 | 0 | 0 | 0 |
| Narwhal | `rip53` | 1 / 45 | 1 / 45 | 0 | 0 |
| Narwhal | `77nln` | 1 / 45 | 1 / 45 | 0 | 0 |
| Betta | `quu4k` | 1 / 9 | 0 | 0 | 0 |
| Fried Egg Jellyfish | `ajowt` | 4 / 117 | 0 | 0 | 2 / 81 |
| Sun Fish | `l2p6v` | 1 / 9 | 0 | 0 | 1 / 18 |
| Octopus | `yr0h6`, `jees1` | 1 / 9 each | 0 | 0 | 1 / 18 each |
| Horseshoe Crab | `chrhb` | 1 / 9 | 0 | 0 | 1 / 18 |
| Horseshoe Crab | `rwxid` | 1 / 9 | 0 | 0 | 0 |
| Fried Egg Jellyfish | `8n74w`, `outzo`, `jebrp` | 1 / 9 each | 0 | 0 | 18, 18, 0 |
| Lion Fish | `zjuna` | 1 / 9 | 0 | 0 | 1 / 18 |
| Blue Lobster | `p5axs` | 1 / 9 | 0 | 0 | 1 / 18 |
| Blue Lobster | `b4192` | 1 / 9 | 0 | 0 | 0 |
| Marlin | `e4qjd`, `f1cvu` | 1 / 9 each | 0 | 0 | 0 |

- **Live pixel verification** (Python decode of the live store blobs; `verify_after.py`): for all nine owner cards the new blob is pixel-identical to the Node rev-4 pipeline output on the stored before PNG (`node=True`), `backupBlob` is pixel-identical to the stored before PNG (`backup=True`), and the live `cleanStats` equal the Node stats (`stats=True`). The diff against the scrim crop of the original contains only: removed bright pixels (all near-white or cool-bright/pale rim; equals `whitePixels`), pure-white hole fills (equals `holePixels`; Mermaid? 1368 = 1125 formerly transparent + 243 semi-transparent), and repaired in-frame pixels (4 px → (94,72,41) on each Whale Shark; equals `repairedPixels`); no other pixel differs (`other=0`). Re-running `trimcheck.js` + `verify_after.py` with the final `src/timing.js` (after the audit fix) still reports `RESULT OK` against the stored after PNGs: all cleaned particles were attached to the card (`removed` 0), so the detached-fin guard changes no stored card. Dimensions: Narwhals 522×653 → 522×579; Mermaid? 378×472 → 373×472; Pupfish 373×466 → 373×421; Betta 372×465 → 359×465; Whale Sharks 437×546 → 437×512 (the trim is `stripCardScrim` + `stripCardSpecks` as before).
- **Restore**: `window.__fish.start()` at the end → `status().running` true, panel mounted, `__panel.TROPHY_CLEAN_REV_VALUE` 4. `localStorage['autofish:on']` stayed null as before.
- **Limits**: the Tampermonkey copy was not reinstalled (the built code was evaluated into the game tab); the Clean button was not clicked (its handler calls the same `cleanSavedTrophies(profileName())`); one profile (`nepchur`) only; the rev-3-with-backup restore path had no live record (no stored card had a backup before the run — the new backups were verified pixel-identical after the run instead); the Barreleye kept card without a blob was not a target; the injected hook on `window.__panel` was not removed after the check (the page keeps it until the next reload).

## 7. Limits

- Erased white pixels of capture-time rev-3 cards are not restored exactly; the pillar-band hole fill is approximate (opaque white).
- The hole fill targets enclosed transparent vertical runs in the outer pillar bands only; other erased white art stays erased.
- The in-frame repair is a neighbour copy, exact only where the covered edge is uniform.
- Tests and typecheck ran in an LF copy because the Windows worktree has CRLF files and no `node_modules`; `tests/docs.test.js` and the full suite were also run there with the `.git` file copied in so `tests/live-evidence.test.js` can read git history.
