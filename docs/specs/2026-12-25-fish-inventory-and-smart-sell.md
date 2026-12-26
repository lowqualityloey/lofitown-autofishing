# SPEC-2026-12-25 — Fish inventory window, aquarium moves and smart sell (plan)

- **Status**: **DRAFT — PLAN ONLY (2026-12-25). Not approved. No feature code, build, version, tag, commit or push changed.**
- **Ceremony**: Level 2 (Controlled), Full Planning. New read-only module, panel window, session pause reason and game-UI action bridge; focused tests, rebuilt `dist/autofish.user.js` and docs when implemented. A release is L3 and needs separate owner approval.
- **Task Record**: [TASK-2026-12-25-fish-inventory-and-smart-sell](../tasks/TASK-2026-12-25-fish-inventory-and-smart-sell.md#TASK-2026-12-25-fish-inventory-and-smart-sell)
- **Owner request (2026-12-25)**: "pk:plan to implement new feature if capable and safe. 1. Fish Inventory with sorting/filter/search - in other page window like the trophy feature. decide whats better viewing, is it in thumbnail or just text table form? whats good ux/ui in these. 2. Fish selection to put in Aquarium or Put back in Inventory 3. (this is challenging) Sell Fish - smart sorting selling fish preferably waht to sell fish like whats able to not sell fish or preferaby the fish like rarity of fish (preferably to not to sell is epic, shiny, legendary, secret, event) or keeping the (pristine, exqusite , impressive) etc. 4. you can review these, investigate or recommended whats better way or i havent mention or to add or remove etc. these feature are in under inventory window feature, no ai attributions. im playing on aside browser you can browser control in there if you want to test, view, etc."
- **Evidence**: repo code read on 2026-12-25 (`panel.js`, `autofish.js`, `session.js`, `src/game-journal.js`, `src/ledger.js`, `build-userscript.js`, `types.d.ts`); public `app.lofi.town` client JS chunks fetched on 2026-12-25 and read (no game state touched); the live Aside window viewed read-only. The BrowserOS neo MCP server (`127.0.0.1:9210`) was unreachable and no CDP endpoint was open, so **no live game test ran**. Every game-side behavior below is client-code evidence, not a live pass; live checks are acceptance gates for implementation.

<a id="PLAN-fish-inventory-smart-sell"></a>
## Planning Record

- **Planning Record ID**: `PLAN-fish-inventory-smart-sell`
- **Planning Depth**: Full
- **Owner**: jonel (project owner)
- **Record Status**: draft
- **Local Task Record Link**: [TASK-2026-12-25-fish-inventory-and-smart-sell](../tasks/TASK-2026-12-25-fish-inventory-and-smart-sell.md#TASK-2026-12-25-fish-inventory-and-smart-sell)
- **Workflow Links**: `pk:plan` (this spec); next: owner decision, then `pk:tasks` handoff before implementation.

### Planning Inputs

- **Requested Outcome**: A Fish inventory window under the AutoFish panel that shows the player's real lofi.town fish with sort, filter and search; lets the player select fish and move them to the Aquarium or back to the Inventory; and offers a smart-sell review that never preselects protected fish (Epic, Legendary, Secret, event, Shiny, Pristine/Exquisite/Impressive, and added protections) and sells only after an explicit confirmation.
- **Observable Completion Condition**: On a live lofi.town page with a loaded Fishing Inventory, the panel row opens the Inventory sheet; rows match the game inventory (counts, names, weights, quality, value); sort, filter and search work at 1,000+ rows; smart-sell picks exclude every default-protected class with a reason label; a confirmed Aquarium move or sale completes in the game's own UI, marks the expected fish in the game cache, and reports the verified count; all focused tests, typecheck, rebuild, docs test and the live gate pass.
- **Scope Boundary**: in scope — `src/game-inventory.js`, `src/game-inventory-bridge.js`, `panel.js`, `autofish.js`, `session.js`, `types.d.ts`, `build-userscript.js`, focused tests and `dist/autofish.user.js` at implementation, plus feature docs. Out of scope — every non-goal below, release/version/tag work and any game API call.
- **TDD Enforcement Proposal (Reference Only)**: `disabled`. The canonical Task Record owns `TDD Enforcement Mode`; this proposal does not activate TDD.

### Full Planning

- **Explicit Non-Goals**: Direct game API calls or Bearer token reads; auto-sell, scheduled sell or selling during a run without a click; walking/auto-travel to Marlin's Fish Shack; opening the sell screen from a distance; persisted inventory snapshots or a persistent keep/pin list; changing the game's sort/filter localStorage keys; detector, capture, ledger, receipt, fishserve or release changes; new libraries; version bump, tag, push or release.
- **Affected Behavioral Components**: AutoFish panel (new row + Inventory sheet + confirm dialogs), a new pure inventory module, a new game-UI bridge module, AutoFish facts and session pause reason, build assembly and types, tests and docs.
- **Externally Visible Contracts**: AutoFish panel row "Fish inventory" and sheet; `AutoFishGameInventory` (snapshot, derived fish facts, filter/sort, smart-sell plan); `AutoFishGameInventoryBridge` (plan, verify, apply); new session pause reason `game-inventory`; game controls used by the bridge (read/click only, visible UI).
- **Failure or Rollback Considerations**: Any bridge check that fails stops before the game's final move/sell button is pressed; a failed apply reports the per-id cache state and never retries automatically. No persistent data is added, so rollback is a code revert: delete the two new modules and tests, restore the touched files and rebuild `dist/autofish.user.js`. If the bridge is rejected, Milestone A (read-only window and planner) still ships alone.
- **Verification Approach**: Node unit tests for the pure module (formulas, rules, exclusions, sort/filter/search, game order); jsdom tests for the bridge (verify, abort paths, confirm flow); panel render/source tests; session tests for the pause reason; full suite + `npm run typecheck` + `node build-userscript.js` + `tests/docs.test.js`; a live gate on lofi.town for one move in, one move out, one small sale, the cancel paths and the pause/resume guard.

### Assumption Records

<a id="ASSUMPTION-fish-inventory-smart-sell-001"></a>
#### `ASSUMPTION-fish-inventory-smart-sell-001` — game writes go through the visible game UI only
- **Unanswered Decision**: Should AutoFish call the game's fish inventory, aquarium and sell endpoints directly, or act only through the game's own visible controls?
- **Provisional Answer**: Act only through the game's own visible controls (Fishing Inventory modal and Marlin's Fish Shack sell screen), after a per-batch confirmation; never read the auth token and never call game endpoints.
- **Impact if Wrong**: Without direct calls, selling needs the sell screen open at Marlin's Fish Shack and moves need the game inventory modal; the bridge can break when the game changes its controls.
- **Validation Action**: M4 jsdom tests and the live gate (move in, move out, one sale, cancel paths); owner may reject the bridge and keep Milestone A only.
- **Decision Owner**: jonel (project owner)
- **Status**: open
- **Supporting Evidence**: `src/game-journal.js` header and `docs/specs/2026-12-16-3.9.117-species-game-sync.md` G1 (no fetch, no auth tokens, no game-state writes); `PRODUCT.md` line 33 (no walking/purchases).

<a id="ASSUMPTION-fish-inventory-smart-sell-002"></a>
#### `ASSUMPTION-fish-inventory-smart-sell-002` — sell requires the open sell screen
- **Unanswered Decision**: May AutoFish travel to Marlin's Fish Shack or otherwise open the sell modal from any scene?
- **Provisional Answer**: No. The Sell action is enabled only when the game's sell screen is already open; AutoFish never walks or changes scene. Aquarium moves can open the game's Fishing Inventory modal with the game's own `I` key.
- **Impact if Wrong**: If the owner wants one-click selling from anywhere, the only routes are auto-travel (against the no-walking rule) or direct API calls (rejected above).
- **Validation Action**: owner decision; live gate confirms the sell-screen detection copy.
- **Decision Owner**: jonel (project owner)
- **Status**: open
- **Supporting Evidence**: game client code: sell mode is opened only by `SellFishInteractable` (`showFishingInventory("sell")`); the `I` key opens `"default"` mode.

<a id="ASSUMPTION-fish-inventory-smart-sell-003"></a>
#### `ASSUMPTION-fish-inventory-smart-sell-003` — default smart-sell rules
- **Unanswered Decision**: Which fish does smart sell protect, and may the player override a protection by hand?
- **Provisional Answer**: Protect by default: Epic, Legendary, Secret, Halloween, Christmas, Shiny, Pristine/Exquisite/Impressive, shard-valued fish, the best (heaviest) copy of each species, aquarium fish, and any fish with unknown species or weight. Candidates are inventory fish of Common/Uncommon/Rare rarity, not Shiny, no shards, Fine/Decent quality, not the best copy. Manual selection may override protection, with the protected reasons shown in the confirm dialog and an extra tick for Shiny.
- **Impact if Wrong**: If the defaults are too strict, few fish are offered; if too loose, the player sells fish they wanted to keep. Both are adjustable in the rules row (overrides reset on reload).
- **Validation Action**: rule-table tests for every combination; owner edits the rule list if needed.
- **Decision Owner**: jonel (project owner)
- **Status**: open
- **Supporting Evidence**: owner request items 3 and 4; game `getQuality`, `calculateGold`, `shardsSellPrice` and aquarium display rules.

### Technology and Vendor Decision Records

None — no new library, service, framework, external API or version is adopted. Existing in-page data (React Query cache, species catalogue, texture atlases) is reused.

---

## 1. Executive summary

The game already owns the fish data and every action. Opening the game's Fishing Inventory (key `I`) loads the player's fish into its React Query cache under `["fishInventory", uid]`; the Town Almanac modal can move selected fish to the Aquarium or back; the Fish Shop counter at Marlin's Fish Shack opens the same book in sell mode, where selected fish are sold with `POST /api/sellFish`.

This plan adds one **Inventory sheet** to the AutoFish panel that reads that cache (read-only, like the Species tab), shows a dense fish table with species thumbnails, and turns the player's protection preferences into a **smart-sell plan** with a review step. Game-state changes (aquarium moves, selling) happen only through the game's own visible buttons after an explicit confirmation, with a per-fish verification against the game cache. A new session pause reason keeps the fishing run honest while a game inventory or sell dialog covers the game.

**Recommended delivery: two milestones in one task.** Milestone A (safe, read-only window + planner) has no game writes and can ship on its own. Milestone B (game-UI bridge) adds the moves and the sale after a live gate. Both are fully specified below.

## 2. Goals and non-goals

### Goals (in scope)

- **G1 — Inventory row and sheet.** A full-width "Fish inventory" row sits under "Trophy cards" and above "Species" and shows `N fish · M in aquarium` when the cache has data (`Open game inventory` otherwise). It opens a sheet overlay in the panel shadow root, built like the trophy lightbox (fixed scrim, centered sheet, close button, Esc, focus returns to the row). The 264 px HUD card does not grow.
- **G2 — Hybrid table, not cards.** Rows are 40–44 px high with a 28 px species sprite from the existing `resolveTrophySprite` texture cache and text columns. Section 3 explains why.
- **G3 — Sort, filter, search.** View tabs Inventory/Aquarium; name search; filters for rarity, quality, Shiny, Shards and Kept (protected); sorts for Value, Rarity, Quality, Weight, Name and Newest with a direction toggle; default sort Value high to low. Filter and sort state is in memory only.
- **G4 — Facts match the game.** Rarity, quality, estimated coins, Star Shards and the aquarium "On display" set come from the game's own formulas and the 232-row catalogue. Unknown species or weight never gets a guessed value.
- **G5 — Aquarium moves.** Multi-select plus "Move to aquarium" / "Move back to inventory", a preview (count, aquarium total, how many will be on display), a confirm dialog, a game-UI apply, per-fish verification and a result banner. No hard 50-fish cap exists in the game client; 50 is the on-display limit (top 50 by value).
- **G6 — Smart sell.** Rule-based default picks, a per-row reason for every protected fish, a preview of count, estimated coins and shards, manual adjustment, a two-step confirm, a game-UI apply from the open sell screen, per-fish verification and a result banner. Never automatic.
- **G7 — Honest pause guard.** A new `game-inventory` pause reason when the game's inventory or sell dialog is open over the game, so the run pauses with a named reason instead of burning a cast stall.
- **G8 — Safety boundaries.** No auth token read, no game API fetch, no walking/travel, no purchases, no hidden-tab input, no automatic action, no new storage key, fail closed on anything unknown.

### Non-goals (explicit scope boundary)

- Direct `fetch` to `/api/fishInventory`, `/api/sellFish`, `/api/sendToAquarium` or `/api/sendToInventory`, or reading the game's Bearer token.
- Auto-sell, scheduled sell, a sell-on-open default, or any game write without a click on AutoFish's confirm button.
- Auto-travel, walking or scene changes for selling; opening the sell modal from another scene.
- A persistent inventory snapshot in localStorage or a persistent keep/pin list (Later ledger).
- Changing the game's own `lofi.fishInventorySortMode` / `lofi.fishInventorySortDirection` keys (read only, for the bridge order check).
- Changing detectors, capture, ledger, receipts, fishserve, release flow, or adding dependencies.
- Version bump, tag, push or release (separate L3 approval).

## 3. Review: recommendations for the request

| # | Your idea or question | Recommendation | Reason |
| :--- | :--- | :--- | :--- |
| 1 | Thumbnail or text table? | **Hybrid: small 28 px species thumbnail + text table rows** | Big cards waste space at 100–1,000 fish and slow comparison, sorting and multi-select. Thumbnails speed species recognition, and the sprite cache already exists (`resolveTrophySprite`). Text columns carry rarity, quality, weight, value and caught date for quick scanning. |
| 2 | "In another page window like the trophy feature" | **Lightbox-style sheet overlay** (like the trophy card viewer), not a swap inside the 264 px card | Five columns, filter menus and a selection footer need about 640–760 px. The HUD card stays small; the sheet uses the existing fixed-scrim pattern and focus handling. |
| 3 | Aquarium capacity | **No hard 50-fish cap**; 50 is the game's **on-display** limit | The game client stores any number of aquarium fish; only the top 50 by coin value are marked "On display" (`displayedFishIds`, module 51176: sort money desc, slice 50). The sheet shows `In aquarium: N · On display: N/50` and warns before a move that adds fish below the display cut. |
| 4 | Sell protections: Epic, Shiny, Legendary, Secret, event; keep Pristine, Exquisite, Impressive | **Accept all, and add four protections**: shard-valued fish (`shardsSellPrice > 0`), the best (heaviest) copy of each species, aquarium fish (must be moved back first), and unknown species/weight. Manual override is allowed, with reasons listed and an extra tick for Shiny. | Losing a one-off best fish, a Star Shards fish or an event fish is permanent. The game itself warns on Shiny, which confirms it is easy to sell by mistake. |
| 5 | What to sell by default | **Only inventory fish that are Common/Uncommon/Rare, not Shiny, no shards, Fine or Decent quality, not the best copy** | Nothing valuable is preselected. The player can always tick any other fish by hand after reading its protection reasons. |
| 6 | Sell flow | **Select smart-sell picks → review → confirm → game sell screen applies and verifies**; never one click from the list | A wrong sale cannot be undone in the game. The review dialog matches the game's own sell total as a second check before the game's Sell button is pressed. |
| 7 | Where selling happens | **Only when the game's sell screen at Marlin's Fish Shack is already open**; the Sell button explains this when closed | The client opens sell mode only from the shop counter (`SellFishInteractable`). The alternatives are auto-travel (against the no-walking rule) or direct API calls (needs the auth token; rejected). |
| 8 | Moves while bot runs | **Add pause reason `game-inventory`** (same family as `profile-open`) | The game's Town Almanac modal swallows game input. Without the pause the run stalls into cast-stall. The clock stops while the dialog is open; the player presses Resume after closing it. |
| 9 | Extra filters/sorts | Add **Quality** filter, **Kept** filter, **Shards** filter and **On display** badges; add **Quality** sort | Quality is the main reason to keep a fish; being able to filter "Impressive and above" or "Kept only" makes review fast. |
| 10 | Persistent keep list | **Defer** (Later ledger) | It needs a new per-account storage key and clean-up after sales. Rule-based protection plus manual unticking covers the first version. |
| 11 | Row-level "send to aquarium" icon | **Reject**; use selection + footer button + confirm | A per-row icon makes accidental single clicks likely, and a mis-click changes game state with no confirmation. |

## 4. Architecture and system context

```text
┌─────────────────────────────────────────────────────────────────────────────┐
│ lofi.town page (same tab)                                                   │
│  game React Query cache  ["fishInventory", uid] → Fish[]   (game-owned)    │
│            │ read-only, React fiber lookup (AutoFishGameJournal.findQueryClient)
│            ▼                                                                │
│  AutoFishGameInventory (pure UMD module)                                    │
│    normalize · rarity/quality/gold/shards · aquarium display set            │
│    evaluate rules · smartSellPlan · filter · sort · gameOrder               │
│            │                          ▲                                     │
│            ▼                          │ fresh read + result verify          │
│  panel.js Inventory sheet (shadow root)   AutoFishGameInventoryBridge       │
│    rows, toolbar, selection, preview  ──► verify tiles/selection/labels     │
│    review dialogs, result banner          click game controls (visible UI)  │
│                                           │                                 │
│                                           ▼                                 │
│  game Town Almanac modal: Fishing Inventory / Aquarium tabs / sell screen   │
│    game posts /api/sendToAquarium, /api/sendToInventory, /api/sellFish      │
│    with its own session, then patches the same cache (isInAquarium/isSold) │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Deep module decomposition and seams

| Module / seam | Public interface (planned) | Complexity hidden inside |
| :--- | :--- | :--- |
| `src/game-inventory.js` (new, UMD `AutoFishGameInventory`) | `createReader(win, doc)` → `{ read() }`; `normalizeFish(raw)`, `singleAccountScope(client)`, `qualityOf(info, weight)`, `goldOf(info, weight, isShiny)`, `aquariumDisplayIds(fish)`, `analyze(snapshot, rules)`, `smartSellPlan(rows, rules)`, `filterRows(rows, state)`, `sortRows(rows, sort, dir)`, `gameOrder(fish, view, mode, dir)`, `DEFAULT_RULES`, `QUALITIES`, `SHINY_NO_MULTIPLIER` | React Query cache reading and account-scope rejection; record validation; exact game formulas; rule engine and reasons; stable comparators that match the game's sort |
| `src/game-inventory-bridge.js` (new, UMD `AutoFishGameInventoryBridge`) | `readSortPrefs(win)`, `findGameInventory(doc)`, `planSelection(rows, targetIds, dom)`, `apply(gameJob, io)` where `io = { read, doc, win, click, sleep, now, visible, typed }` | Order and label verification; multi-select toggle; abort-before-final-button discipline; cache polling; rate-limit/partial reporting; opening the game inventory and closing only a modal it opened |
| `src/game-journal.js` (unchanged) | exports `findQueryClient(doc)` (already exported) | React fiber walk to the QueryClient; reused by the inventory reader |
| `autofish.js` | `F.gameInventoryOpen()` (cached DOM probe), `F.inventoryCount()` (panel row count), `F.inventoryFacts` fields beside `profileOpen` at the 6 fact builders, synthetic `i` key helper for the bridge | DOM-change-aware scan without per-tick layout reads; pause fact propagation |
| `session.js` | pause reason `'game-inventory'` in `retryable()` and the pause branches; `fact.gameInventory === true` → `paused(s, at, 'game-inventory')` | Honest pause, clock stop, retry/stop rules shared with `profile-open` |
| `panel.js` | new "Fish inventory" row, `.inv-sheet` overlay, toolbar/list/footer, rule row, review dialogs, bridge job runner, pause-reason copy | Presentation and interaction state only; no rule math or sorting of its own |
| `build-userscript.js`, `types.d.ts` | add both modules to `CORE_MODULES` (before `autofish.js`); JSDoc types for snapshots, rows, rules, jobs | Build order and static types |

**Deletion test.** Removing `src/game-inventory.js` would scatter the formulas, protection rules and game-order comparator into `panel.js` and the bridge, where tests could not reach them without a DOM; it stays. The bridge is separate because it is the only module that clicks game controls, so Milestone A can ship without it and rollback stays a file delete.

## 5. Detailed design and contracts

### 5.1 Game cache contract (observed on 2026-12-25)

| Item | Observed game behavior |
| :--- | :--- |
| Inventory query | key `["fishInventory", uid]`; `queryFn` = `GET /api/fishInventory`, returns `data.fish` (an **array**); `staleTime: static`, `gcTime: Infinity`, no refetch on mount/focus/reconnect. Loaded when the game's Fishing Inventory modal opens. |
| Aquarium query | key `["aquarium", ownerId, sourceRoom]`; `GET /api/aquarium?sourceRoom=…`. Not needed: the inventory array already holds every fish with `isInAquarium`. |
| Fish fields used | `id`, `name`, `weight` (kg number), `isShiny`, `isInAquarium`, `isSold`, `createdAt` (ISO date), `shardsSellPrice` (optional number). |
| Rarity | from the species catalogue (232 species in `src/ledger.js`; special fish Marlin's Boot, Lofee Bean Can and Pink Canny are present as Legendary). |
| Quality | `getQuality(name, weight)`: `t = max - min`, `n = 0.9 * t / 4`; Pristine if `weight >= max - 0.1*t`; Exquisite if `>= min + 3n`; Impressive if `>= min + 2n`; Fine if `>= min + n`; else Decent. |
| Coins | `round(baseGold * (0.8 + 0.7 * clamp01((weight - min) / (max - min))))`, `0` when `max === min`; ×50 when `isShiny` except Marlin's Boot, Lofee Bean Can, Pink Canny. |
| Shards | `shardsSellPrice` when it is a number > 0; shown next to coins in the game sell UI. |
| On display | among aquarium fish, the top 50 by coin value (`sort money desc · date desc · id asc`) are marked "On display"; the rest are "Not on display". No move cap in the client. |
| Sort and view | `!isSold`; inventory view `!isInAquarium`, aquarium view `isInAquarium`; modes `alphabetical` (`localeCompare`), `date`, `weight`, `rarity`, `money`; direction `asc`/`desc`; tie-break date desc, then raw `id` asc; defaults: alphabetical asc, the others desc; saved under `lofi.fishInventorySortMode` / `lofi.fishInventorySortDirection`. |
| Move actions | `POST /api/sendToAquarium {fishId}` or `POST /api/sendToInventory {fishId}`, one fish per request, up to 4 concurrent; HTTP 429 marks all remaining fish failed (`rateLimited`); on success the game patches `isInAquarium` in the cache. Notice copy: "N fish could not be moved. Try again." / "…Try again in a minute." |
| Sell action | `POST /api/sellFish {fishIds:[...]}` once per batch; on success the game patches `isSold: true` for every id, updates points/gems and mission progress; on error nothing is patched. |
| Game UI anchors | grid `#fishing-inventory-grid`; tabs `#fishing-inventory-tab` ("Fishes") and `#fishing-aquarium-tab` ("Aquarium"); list `ul[aria-label="Fish inventory"]`, `"Aquarium fish"` or `"Sell fish inventory"`; tile `button[aria-label="Select <name>"][aria-pressed]`; "Select multiple" button (`aria-pressed`, hidden in sell mode); move button `aria-label` "Move <name> to aquarium" / "Move N fish to aquarium" / "Remove <name> from aquarium" / "Remove N fish from aquarium" (localized); sell button `aria-label="Sell N selected fish for T dollars"` (hard-coded English), clickable with `detail === 0` (keyboard click) or press-and-hold; Shiny warning text "Warning: shiny fish selected!". |
| Modal entry | key `I` toggles `showFishingInventory("default")`; the sell mode (`showFishingInventory("sell")`) is opened only by the Fish Shop counter interactable in the fishing-shop scene. |

### 5.2 Normalized records and reader contract

```js
/** @typedef {{ id: any, name: string, weight: number, isShiny: boolean, isInAquarium: boolean,
 *   isSold: boolean, createdAt: number, shardsSellPrice: number }} InvFish */
/** @typedef {{ ok: true, scope: string, fish: InvFish[], skipped: number, truncated: number }
 *   | { ok: false, reason: 'no-client'|'no-inventory'|'account-conflict'|'malformed' }} InvSnapshot */
```

- `createReader(win, doc).read()` finds the QueryClient with `AutoFishGameJournal.findQueryClient(doc)`, reads all cached queries, and accepts only `["fishInventory", uid]` entries. It returns `no-inventory` when none exists or the cached value is not an array (accepts only the array the game stores). `malformed` when the array exists but zero rows survive normalization while rows exist.
- Account scope: collect the uid from `["fishInventory", uid]` and `["aquarium", ownerId, room]`, and cross-check the other account-bearing keys the Species reader uses (`fishingJournal` key[1], `lobbyPlayer`/`pagedLobbyList` key[2], `burrow-preview` key[1] JSON first element). Exactly one distinct non-empty id must remain; two or more → `account-conflict` and no rows. No client → `no-client`.
- Normalization per row: keep rows with a non-empty string `name` and a non-null `id`; `weight` = finite number > 0 else `NaN` (unknown); booleans default `false`; `createdAt` = `Date.parse(createdAt)` or 0; `shardsSellPrice` = finite number > 0 else 0. Skip rows with no usable `name` or `id` and count them in `skipped`. Cap at 20,000 rows (`truncated`).
- No fetch, no token, no localStorage write, and no snapshot cache. The reader keeps no timers; the sheet calls `read()` on open and every 500 ms while open.

### 5.3 Derived facts and rules

- `analyze(snapshot, rules)` builds rows: `{ key: String(id), id, name, weight, isShiny, isInAquarium, isSold, createdAt, shardsSellPrice, rarity, quality, coins (number|null), shards, onDisplay, protected, reasons: RuleReason[] }`.
  - `rarity` = `speciesInfo(name).rarity` (`''` when unknown). `quality` = `qualityOf(info, weight)` (`'Unknown'` when the species is unknown or weight is `NaN`). `coins` = `goldOf(info, weight, isShiny)` or `null` when unknown. `shards` = `shardsSellPrice > 0 ? shardsSellPrice : 0`.
  - `onDisplay` = membership in `aquariumDisplayIds(fish)` (top 50 aquarium fish by coins desc, date desc, raw id asc; non-aquarium rows are `false`).
- Rule reason codes and display labels: `aquarium` "In aquarium", `sold` "Sold", `shiny` "Shiny", `rarity` "Epic+ / event" (row title names the tier), `quality` "Top quality" (row title names the quality), `shards` "Star Shards", `best` "Best of species", `unknown` "Unknown species or weight".
- `DEFAULT_RULES = { protectRarities: ['Epic','Legendary','Secret','Halloween','Christmas'], protectQualities: ['Pristine','Exquisite','Impressive'], protectShiny: true, protectShards: true, keepBestPerSpecies: true }`.
- A row is **protected** when any reason applies; only protected rows are excluded from smart-sell picks. Fail closed: a fish is eligible for picks only when its rarity is one of Common, Uncommon, Rare, quality is Fine or Decent, and no reason applies. Aquarium and sold rows never enter picks.
- Best copy per species: among unsold fish of that name in inventory and aquarium, the heaviest (tie: raw `id` ascending, the same tie-break as the game) is protected with `best`. One fish per species.
- `smartSellPlan(rows, rules)` → `{ picks: string[] (keys, lowest coins first, then weight asc, name, key), count, coins, shards, skipped: { reason: count } }`. `coins`/`shards` are sums over picks.
- Manual selection is a UI-level set of keys. Any visible row can be ticked by hand; the review dialog shows protected rows that were ticked by hand and requires an extra tick when any Shiny is included.

### 5.4 Filter, sort and search contract

- `filterRows(rows, state)` with `state = { view: 'inventory'|'aquarium', query, rarities: string[] (empty = any), qualities: string[] (empty = any), shinyOnly, shardsOnly, keptOnly }`. Rows are first limited to `!isSold` and the view's `isInAquarium`; the query is a trimmed, case-insensitive substring of `name` (max 80 chars); all active filters combine with AND.
- `sortRows(rows, sort, dir)` with `sort ∈ 'value'|'rarity'|'quality'|'weight'|'name'|'newest'`, `dir ∈ 'asc'|'desc'`, default `value`/`desc`. Unknown values (null coins, `'Unknown'` quality, `''` rarity) sort last in both directions. Tie-break: name, then key.
- Search input keydown and keyup stop propagation at the host so typing (including Space) never reaches the game's key handler.

### 5.5 Inventory sheet UI

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ Fish inventory                                            × Close          │
│ 142 fish · 23 in aquarium · 20 on display · 38 kept by rules · 64 sellable   │
│ [ Search fish…            ]  [Inventory 142] [Aquarium 23]                   │
│ Rarity ▾   Quality ▾   [Shiny] [Shards] [Kept]     Sort [Value ▾] [↓]        │
│ [ Smart-sell picks ]  [ Clear ]        Selected: 12 fish · 1,840 coins       │
├──────────────────────────────────────────────────────────────────────────────┤
│ ☑ 🐟 Anchovy            Common   Decent     0.21 kg     3 coins   Aug 3     │
│ ☐ 🐟 Blue Lobster       Epic     Exquisite  4.71 kg   135 coins   ★ On display│
│ … 40–44 px rows; 80 rows first, +80 when the list end nears                   │
├──────────────────────────────────────────────────────────────────────────────┤
│ Rules: Top qualities · Epic+event · Shiny · Shards · Best copy      [Edit]   │
│ [ Move 12 to aquarium ]   [ Sell 12 selected… ]   (Aquarium: no Sell)        │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **Shell**: `div.inv-sheet` fixed inset 0, z-index 20, scrim like `.trophy-lightbox`, centered sheet `width: min(760px, 96vw)`, `max-height: min(720px, 90vh)`, `role="dialog"`, `aria-modal="true"`, `aria-label="Fish inventory"`, tabindex -1. Close on ×, Esc and scrim click; focus returns to the panel row button. Animations honor reduced motion. No font below 11 px; controls at least 28 px.
- **Row**: `<li>` with a checkbox (keyboard reachable), 28 px sprite (`resolveTrophySprite({ species: name, shiny: isShiny })`, placeholder glyph on failure), name, badges (Shiny, Shards, On display, Kept) and columns Rarity (tier color plus text), Quality, Weight (`0.21 kg`), Est. coins (tabular, `—` when unknown) and caught date (`Mon D`). Under 620 px the rarity, quality, weight and value move to a second line. Clicking a row toggles the checkbox. Protected rows show a lock/keep marker whose title lists the reason labels.
- **List scaling**: render the first 80 matching rows; append 80 more when the list's end nears, up to 500 rendered rows; beyond that show "N more — use search or filters to narrow the list". Sprites resolve lazily only for rendered rows and come from the existing atlas cache.
- **Toolbar**: search box (max 80 chars, clear button), view tabs with counts, Rarity and Quality multi-select popover menus (each button `aria-expanded`), toggle buttons (`aria-pressed`) Shiny / Shards / Kept, sort select plus direction toggle with `aria-label` "Sort direction". Menu closes on Esc or outside click.
- **Selection and counts**: summary line recomputed from rows on each change. "Smart-sell picks" replaces the selection with `smartSellPlan(rows, rules).picks`; "Clear" empties it. A "Select visible" checkbox in the header selects all currently visible unprotected rows only. Selection persists while the sheet is open and is pruned to the current view when the tab changes.
- **Rules popover**: shows the default protections and four overrides, off by default: "Also allow Epic", "Allow Shiny", "Allow Shard fish", "Keep best copy per species" (on). Overrides are in memory only; the summary and picks update at once; any enabled override is highlighted in the footer.
- **Footer**: `Move N to aquarium` (Inventory view; disabled when selection empty) / `Move N to inventory` (Aquarium view) and `Sell N selected…` (Inventory view; disabled when selection is empty or the game sell screen is not open, with the hint "Open Marlin's Fish Shack sell screen first, then reopen this window"). While the sell screen is open, Move buttons are disabled with "Close the sell screen to move fish". While a bridge job runs, all actions are disabled.
- **Review dialogs** (inside the sheet, focus trapped):
  - Move: "Move 12 fish to aquarium?" with `Aquarium: 23 → 35 · On display: 20/50 (+5 new, 7 below the cut)` or the return copy; list of names + weight (first 10, then "and N more"); buttons `Cancel` and `Move 12 fish in game`.
  - Sell: "Sell 12 fish for about 1,840 coins?" plus shards line when present; the pick list (name, rarity, quality, weight, est. coins, shards); "Includes 2 protected fish you selected: …" when applicable; Shiny line in warning color with a required tick "I understand N Shiny fish are included"; note "Estimated total. The game shows the final total before selling."; buttons `Cancel` and `Sell 12 fish in game`. Final button stays disabled until the Shiny tick is on when needed.
- **Result banner**: after a job, a dismissible banner at the top of the sheet: "Moved 10 of 12 fish to the aquarium. 2 did not move." / "Sold 12 fish for 1,840 coins." / abort copy from section 5.6. Counts come from the cache verification, never from the click alone.
- **Empty and error states**: `no-inventory` → "No fish loaded yet. Open the game's Fishing Inventory once (press I in the game). AutoFish reads it from the game and does not fetch anything." with `[Check again]`; zero fish → "No fish yet."; no filter matches → "No fish match these filters." with `[Clear filters]`; `account-conflict` → "Inventory data belongs to more than one account and was not shown."; `no-client` → "Waiting for the game page to finish loading." with `[Check again]`. `[Open game inventory]` (which sends the game's `I` key) is added by Milestone B.
- **Pause copy**: `game-inventory` appears in the panel's pause reason list as "the game inventory is open" and on the banner. After the game dialog closes, the player presses Resume as with `profile-open`.

### 5.6 Game-UI bridge contract (Milestone B)

**Preconditions (all checked before any click):** sheet action was confirmed; tab is visible (`fishingVisible`); no editable field has focus (`F.typingFocus()` false); fresh snapshot is `ok`; every target key exists, is unsold, has the expected `name`, and is on the right side (inventory for sell and move-in; aquarium for move-back); no other job is active; English game labels match (non-English labels fail with `label-mismatch`).

**Steps for aquarium moves:**

1. If no game grid is present, send the game's `I` key (keydown/keyup `i`, code `KeyI`, keyCode 73) to window/document/body, then wait up to 2 s for a visible `#fishing-inventory-grid`. If none appears → abort `dialog-open-failed` ("Press I in the game to open Fishing Inventory, then try again."). Remember that AutoFish opened it.
2. If the sell screen is open → abort `sell-screen-open`. Select the view tab (`#fishing-aquarium-tab` for move-back, `#fishing-inventory-tab` for move-in) unless `aria-selected="true"`; re-read the list after the tab change.
3. Re-read the list `ul[aria-label="Aquarium fish"]` or `ul[aria-label="Fish inventory"]`. Only when no filter is active in the game, the tiles must equal `gameOrder(snapshot.fish, view, sortPrefs.mode, sortPrefs.direction)` by `aria-label` `"Select " + name`. Compare the full sequence; a length or label mismatch → abort `list-mismatch` ("Clear Shiny only and rarity filters in the game, then try again."). Sort prefs come from the game's localStorage keys, validated against the five modes and two directions with the game defaults.
4. Tile selection: abort `unexpected-selection` when any tile is pressed that is not a target; if targets > 1 and the "Select multiple" button exists with `aria-pressed="false"`, click it. Click each unpressed target tile with native `el.click()`. Wait 60 ms; require every target's `aria-pressed="true"` and the total pressed count equal to the target count. Otherwise click the targets just pressed to undo, then abort `selection-failed`.
5. Final button: find the button whose `aria-label` matches `Move <name> to aquarium` (one target, equal to the target name) or `Move N fish to aquarium` (N = target count), and the remove equivalents. If missing, disabled, or different → undo selection and abort `label-mismatch`.
6. Click the final button once. Poll `read()` until every target has `isInAquarium` equal to the expected side or the timeout `min(30 s, 2 s + 400 ms × count)` expires. Result: `done` (all verified), `partial` (some verified, list the rest) or `failed` (none). If the dialog contains an English `role="alert"` notice with "Try again in a minute", set `rateLimited: true` for the copy. Report the verified counts.
7. Cleanup: if AutoFish opened the grid, close it with the dialog's Close button (`aria-label="Close"`) or synthetic Escape when no close button exists; never close a grid the player opened. Leave the game cache and keys untouched.

**Steps for selling:**

1. Require the sell screen: the game grid present, `ul[aria-label="Sell fish inventory"]` present, and the game tabs absent. Else abort `sell-screen-closed` ("Open Marlin's Fish Shack's counter in the game, then reopen this window."). Never send the `I` key for a sell job.
2. Fresh snapshot; every target unsold, in inventory (not aquarium), same name; recompute expected coins = sum of `goldOf` for the targets (all must be known; unknown coins → abort `unknown-value`).
3. Read the sell tiles; the game sell list uses the player's stored sort mode, like the inventory: require the sequence `gameOrder(snapshot.fish, 'inventory', sortPrefs.mode, sortPrefs.direction)` in `ul[aria-label="Sell fish inventory"]`. A mismatch aborts `list-mismatch` ("The game's fish list is filtered or sorted differently. Reset the game's filters and try again.").
4. Selection: abort `unexpected-selection` if a non-target tile is pressed (the game starts with nothing selected; a leftover selection must be cleared by the player). Click each target tile; wait 60 ms; require all targets pressed, pressed count = target count, the "N fish selected" text if multi, and the sell button `aria-label` matching `Sell N selected fish for T dollars` with N = count and parsed T = expected coins. Any mismatch: click pressed targets again to deselect, abort `price-mismatch` or `selection-failed`. Do not press Sell.
5. Press the sell button once via native `el.click()` (the game's keyboard activation path `detail === 0`), only when it is enabled. During the job the button is disabled; never click twice.
6. Poll `read()` up to 10 s for `isSold` on every target. All true → `done`; none true → `failed` ("The sale did not complete. No fish were marked sold."); some true → `partial` with counts. Report the verified count and the review dialog's estimated total (the game shows the final total; AutoFish does not read points).
7. Leave the sell screen open (the player is standing at the shop); no key is sent to close it.

**Abort codes and copy (one table for tests):** `no-client`, `no-inventory`, `account-conflict`, `hidden-tab`, `typing-focus`, `dialog-open-failed`, `sell-screen-closed`, `sell-screen-open`, `list-mismatch`, `unexpected-selection`, `selection-failed`, `label-mismatch`, `price-mismatch`, `unknown-value`, `button-disabled`, `apply-timeout`, `partial`, `failed`, `rate-limited`. Every abort leaves the sheet open with the banner and never retries itself.

### 5.7 Guard, caching and cadence

- `F.gameInventoryOpen()` returns true when a visible `#fishing-inventory-grid` exists in the page DOM. The probe uses a document-level MutationObserver dirty flag like `profileScan` (`F.profileOpen`), so neutral ticks read a cached boolean and do not measure layout.
- The six fact builders that carry `profileOpen` also carry `gameInventory`. `session.js` pauses with `'game-inventory'` before the cast-stall and no-catch branches, in the same retry family as `profile-open` (`retryable()` includes it). `holdCasts: true` is emitted by `paused()` as for every hold.
- No new timer: the panel reads the cache on sheet open and every 500 ms while the sheet is open; the panel row count refreshes at mount, when the sheet closes, and when the guard sees the game inventory dialog close. When the sheet is closed and the game dialog is closed, no inventory work runs.

### 5.8 Storage and migration

N/A — no database, no new localStorage key, no stored snapshot. Expand-Contract does not apply. Rollback: revert the feature changes and rebuild; no data needs migration.

## 6. Security, privacy and failure modes

### Security and authorization audit

- **Account isolation:** the reader accepts exactly one account id across the inventory, aquarium and the same account-bearing queries the Species reader already checks; any conflict returns `account-conflict` with no rows. No data is persisted, so a snapshot from another account cannot be shown after a reload.
- **Authentication:** no auth token is read, stored, logged or passed to any module. The bridge presses only visible game controls; the game makes its own authenticated requests. Static tests assert neither new module contains `fetch(`, `XMLHttpRequest`, `accessToken` or `Authorization`.
- **Input validation:** cached rows are validated and normalized at the boundary; malformed rows are skipped; names and labels reach the DOM only through `textContent`/attribute setters; the search string is capped at 80 chars; target ids come only from the current snapshot.
- **Secrets and PII:** fish rows stay in memory; logs and console output carry counts and reason codes only, not tokens, cookies, fish ids or names.
- **Rate limiting and re-entry:** one job at a time; one confirmation per batch; the game keeps its own 4-request concurrency and 429 handling; the bridge never retries automatically and never parallelizes its own clicks.

### FMEA resilience matrix

| Failure scenario | Prob. / Sev. | Detection | Mitigation / fallback | Recovery |
| :--- | :--- | :--- | :--- | :--- |
| Cache not loaded after reload | High / Medium | reader `no-inventory` | Empty state with `press I` guidance; no guessed rows | Open game inventory; sheet re-reads within 500 ms |
| Query client not found (game build change) | Medium / Medium | `no-client` | Empty state; no fallback to local ledger | Reload or fix the lookup |
| Two accounts in cache | Low / High | scope scan conflict | `account-conflict`, no rows shown | Reload page |
| Fish shape drift (missing weight, renamed field) | Medium / Medium | normalization `skipped`/unknown weight | Unknown weight → protected, value `—`; no estimate | Fix mapper; manual override with warning |
| Unknown species | Low / Medium | `speciesInfo().known` false | Protected `unknown`; never in picks | Manual selection warns; game shows final price |
| Game sort changes / player filter active | Medium / Critical | full tile label sequence + pressed count + button label count and price | Abort before the final button; no blind click | Clear game filters or update comparator |
| Stale plan (fish changed since read) | Low / High | fresh read before apply; id/name/side checks | Abort before final click | Refresh and replan |
| Non-English game labels | Medium / Medium | label matches fail | Abort `label-mismatch`; view-only window still works | English game UI for actions (Later: label sets) |
| 429 rate limit / partial move | Medium / Medium | per-id `isInAquarium` verify; optional alert text | Report moved/failed counts; no automatic retry | Wait a minute, retry |
| Sell request error | Low / High | no `isSold` after timeout | "No fish were marked sold."; lock prevents double click | Retry later |
| Double click on confirm | Low / Medium | job lock and disabled buttons | One job per confirm | Buttons re-enable with the result |
| Hidden tab / editable field focused | Low / Medium | visibility check; `typingFocus` | Abort `hidden-tab` / `typing-focus`; no synthetic key | Return to tab; retry |
| Game modal closed mid-apply | Low / Medium | grid/tile re-query each phase | Abort; report; cache verify shows real state | Reopen and retry |
| Space typed in search while fishing | Medium / Low | search keydown/keyup stop propagation | Game never receives the key | — |
| Run stalls while player uses game inventory | High / Medium | `gameInventory` fact | `game-inventory` pause, clock stops, named reason | Press Resume after closing |
| 1,000+ fish freeze the sheet | Medium / Medium | rendered-row counter | 80-row chunks, 500-row cap with hint, lazy sprites | Narrow with search/filter |
| Sprite atlas fails | Low / Low | `resolveTrophySprite` null/reject | Placeholder glyph; names stay readable | — |
| New per-tick cost | Low / Medium | tick budget tests and diagnostics | Cached scan; no timer while closed | Lower cadence or move the scan |

## 7. Milestones (TDD Enforcement Mode: disabled)

TDD mode is owned by the task record (`disabled`); these are dependency-ordered milestones, not a Red–Green–Refactor chain.

- [ ] **M1 — Pure inventory module and tests.** Add `src/game-inventory.js` (`CORE_MODULES` entry, `types.d.ts`). Tests `tests/game-inventory.test.js`: formula boundary vectors (each quality threshold ±, weight min/max, shiny ×50 and the three exceptions, shards), recommendation table for every rarity × quality × shiny × shards × side × best-copy case, smart-sell picks/ordering/sums, filter/sort/search with unknown values last, aquarium display top-50 cut and ties, `gameOrder` for all five modes and both directions with tie-breaks, reader normalization/account-conflict/no-inventory/no-client, and a source guard against fetch/token usage. Exit: focused tests and typecheck pass.
- [ ] **M2 — Guard and pause reason.** `F.gameInventoryOpen()` cached probe in `autofish.js`; `gameInventory` in the fact builders; `'game-inventory'` in `session.js` and `types.d.ts`; panel pause copy; tests in `tests/session.test.js`, `tests/panel.test.js`, `tests/panel-render.test.js` for pause, hold, retry family and Resume. Exit: focused guard tests pass; no behavior change while the dialog is closed.
- [ ] **M3 — Inventory sheet (read-only, Milestone A).** Row, sheet shell, toolbar, rules popover, paged list with sprites, selection, smart-sell picks, review dialogs in "preview only" form with the game-action buttons absent until M4, empty states, keyboard and focus handling, `stopPropagation` on the search box. Tests in `tests/panel-render.test.js` and `tests/panel.test.js`. Exit: sheet opens, sorts, filters, searches and plans with zero game writes; focused tests, typecheck and build pass. **Milestone A can ship here alone.**
- [ ] **M4 — Game-UI bridge (Milestone B).** Add `src/game-inventory-bridge.js`, wire the footer actions and review dialogs to `apply()`, add `[Open game inventory]` to the empty state, add `tests/game-inventory-bridge.test.js` using jsdom fixtures of the game modal (fresh selection, pre-existing selection, list mismatch, price mismatch, hidden tab, sell screen closed, sell success, move partial/rate-limited, double-confirm lock, modal opened vs already open cleanup, no-fetch source guard). Exit: all bridge tests pass and typecheck/build are clean.
- [ ] **M5 — Live gate, docs and hand-off.** Live check on lofi.town: the row and sheet show the player's real fish; open the game inventory → run pauses with `game-inventory`; move one fish in and one fish back and verify the cache flags and the result banner; tick one cheap fish and sell it only with the sell screen open (verify `isSold` and the result count); test cancel paths and that no Shiny/protected fish is preselected. Then update `README.md`, `AUTOFISH.md`, `docs/STATE.md` (with an archive flush if near the guard), rebuild `dist/autofish.user.js`, run the full suite, typecheck, docs test, doctor and `git diff --check`. No version bump, tag, push or release without separate approval.

## 8. Grilling pre-flight and sign-off

| Material gap | Disposition |
| :--- | :--- |
| Direct API with token vs game-UI bridge vs read-only only | Recommendation: game-UI bridge, token rejected; recorded as `ASSUMPTION-fish-inventory-smart-sell-001` (owner approval pending). Read-only Milestone A stands either way. |
| Sell entry from another scene | Recommendation: require the open sell screen, no walking; `ASSUMPTION-fish-inventory-smart-sell-002`. |
| Default protection list and manual override | Recommendation in section 5.3 and section 3; `ASSUMPTION-fish-inventory-smart-sell-003`. |
| Aquarium 50 limit | Resolved in the spec: on-display limit, no hard move cap (client code, section 5.1). |
| Sheet overlay vs in-card panel | Resolved in the spec: overlay sheet (G1, section 5.5). |
| English-only game labels for bridge actions | Accepted limitation in the spec (section 5.6, FMEA); localized label sets listed for Later. |
| Persistent keep/pin list | Explicit non-goal; Later ledger. |

**Sign-off checklist**

- [ ] Architecture challenged; each material gap has a disposition (section 8).
- [ ] Zero-downtime migration verified: N/A — no storage change.
- [ ] Non-goals agreed with the owner.
- [ ] Owner accepts or edits the three open assumptions and approves the plan identity (path, SHA-256, bytes, approver, approval event) before `pk:tasks` hands it to implementation.
