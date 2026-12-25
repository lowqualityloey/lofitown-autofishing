// @ts-check
/* src/game-inventory-bridge.js — drives the game's own Town Almanac > Inventory UI.
 *
 * Moving fish and selling fish are only possible through the game's own buttons. This module
 * finds those controls in the live DOM, checks the game's tile list against the reader's own
 * order (so a tile is never clicked at a guessed position), selects exactly the requested fish,
 * presses the game's own Move/Remove/Sell button once, then confirms the result in the game's
 * query cache. It never calls the network, never reads an auth token and never writes storage.
 * It presses the inventory hotkey only to open the normal Fish Inventory for a move, never for a
 * sell, and it closes the inventory again only when AutoFish opened it.
 *
 * UMD: browser global AutoFishGameInventoryBridge, CommonJS require('./src/game-inventory-bridge.js').
 */
/**
 * @param {any} root
 * @param {(root: any) => Record<string, any>} factory
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AutoFishGameInventoryBridge = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var MAX_JOB_IDS = 500;
  /** Hard ceiling for one batched request (the inventory reader keeps at most 50,000 rows). */
  var MAX_BATCH_IDS = 50000;
  var SORT_MODE_KEY = 'lofi.fishInventorySortMode';
  var SORT_DIRECTION_KEY = 'lofi.fishInventorySortDirection';
  var SELL_LABEL = 'Sell fish inventory';
  var GRID_ID = 'fishing-inventory-grid';
  var INVENTORY_TAB_ID = 'fishing-inventory-tab';
  var AQUARIUM_TAB_ID = 'fishing-aquarium-tab';
  var DIALOG_SELECTOR = '[role="dialog"][aria-label="Town Almanac"]';
  /** Species whose Shiny form shows "Golden" instead of "Shiny" (the client's special set). */
  var SPECIAL_SHINY_SPECIES = ["Marlin's Boot", 'Lofee Bean Can', 'Pink Canny'];
  var DEFAULT_TIMEOUTS = { openMs: 2000, settleMs: 150, pollMs: 150, sellMs: 10000 };
  /** Player-readable result text, one entry per bridge code. */
  var ABORT_COPY = {
    'bad-job': 'The action has no valid fish to work on.',
    'no-client': 'The game is not ready yet. Open the game inventory and try again.',
    'no-inventory': 'The game inventory is still loading. Wait a moment and try again.',
    'no-snapshot': 'The game inventory is not loaded. Open the game inventory (press I) and try again.',
    'account-conflict': 'More than one game account is loaded. Reload the game and try again.',
    'malformed': 'The game inventory data is unreadable. Reload the game and try again.',
    'unknown-target': 'A selected fish is no longer in the game inventory. Refresh the list and try again.',
    'target-sold': 'A selected fish is already sold.',
    'wrong-side': 'A selected fish is not where this action expects it. Refresh the list and try again.',
    'stale-target': 'The game inventory changed before the action started. Refresh the list and try again.',
    'hidden-tab': 'The game tab is hidden. Return to the game tab and try again.',
    'typing-focus': 'A text field has focus. Click the game inventory window and try again.',
    'sell-screen-open': 'Close the sell screen to move fish.',
    'sell-screen-closed': "Open Marlin's Fish Shack's counter in the game, then reopen this window.",
    'unknown-value': 'A selected fish has an unknown value, so AutoFish will not sell it.',
    'dialog-open-failed': 'Press I in the game to open Fishing Inventory, then try again.',
    'wrong-tab': 'The game inventory tab did not switch. Refresh the list and try again.',
    'list-mismatch': 'Clear Shiny only and rarity filters in the game, then try again.',
    'unexpected-selection': 'The game inventory already has fish selected. Clear the selection in the game, then try again.',
    'selection-failed': 'The game did not keep the fish selected. Nothing was moved or sold.',
    'label-mismatch': 'The game action button does not match the selected fish. Nothing was moved or sold.',
    'button-disabled': 'The game action button is not available. Nothing was moved or sold.',
    'price-mismatch': "The game's fish list is filtered or sorted differently. Reset the game's filters and try again.",
    'apply-timeout': 'The game did not confirm the action in time. Refresh the list and try again.',
    'failed': 'The action did not complete. No fish were changed.',
    'cancelled': 'Cancelled. No fish were changed.',
    'partial': 'Only some fish were confirmed by the game.',
    'rate-limited': 'The game asked to try again in a minute. No fish were changed.',
    'done': 'Done.',
    'error': 'AutoFish could not complete the game action.'
  };
  /** Short cause-only text for a batched run that stopped partway (no "nothing was changed" claims). */
  var BATCH_STOP_COPY = {
    'cancelled': 'You cancelled the rest.',
    'rate-limited': 'The game asked to try again in a minute.',
    'list-mismatch': 'The game list changed during the run. Clear its Shiny only and rarity filters, then try again.',
    'price-mismatch': "The game's list no longer matches. Reset its filters and sort, then try again.",
    'unexpected-selection': 'The game inventory had fish selected. Clear that selection, then try again.',
    'selection-failed': 'The game did not keep the next fish selected.',
    'label-mismatch': 'The game button did not match the selected fish.',
    'button-disabled': 'The game button was not available.',
    'sell-screen-closed': "The sell screen closed. Reopen Marlin's Fish Shack's counter and try again.",
    'sell-screen-open': 'The sell screen opened during the run. Close it and try again.',
    'wrong-tab': 'The game inventory tab did not switch. Try again.',
    'stale-target': 'The game inventory changed during the run. Refresh the list and try again.',
    'unknown-target': 'A selected fish left the game inventory during the run. Refresh the list and try again.',
    'target-sold': 'A selected fish was already sold. Refresh the list.',
    'wrong-side': 'A selected fish was not where the action expected it. Refresh the list.',
    'hidden-tab': 'The game tab was hidden during the run.',
    'typing-focus': 'A text field took focus during the run.',
    'no-snapshot': 'The game inventory stopped loading. Open it again and retry.'
  };

  /** @param {any} value */
  function isFiniteNumber(value) {
    return typeof value === 'number' && isFinite(value);
  }

  /** @param {any} ms */
  function defaultSleep(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  /** True when the focused element is an editable field (a precondition for game keys/clicks).
   * @param {any} doc */
  function editableFocus(doc) {
    try {
      var active = doc && doc.activeElement;
      if (!active || active === doc.body) return false;
      if (active.isContentEditable === true) return true;
      var tag = String(active.tagName || '').toUpperCase();
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    } catch (e) { return false; }
  }

  /** @param {any} el @param {string} name */
  function attr(el, name) {
    if (!el || typeof el.getAttribute !== 'function') return '';
    var value = el.getAttribute(name);
    return typeof value === 'string' ? value : '';
  }

  /**
   * The name the game shows for a fish in labels: the client's display-name helper (`G`):
   * "Pharooh Cuddlefish" shows as "Pharaoh Cuttlefish"; a Shiny fish gets "Shiny " before its
   * name, or "Golden " for the three special species; a Shiny Pink Canny shows as "Golden Canny".
   * @param {string} name
   * @param {any} isShiny
   */
  function displayName(name, isShiny) {
    var species = String(name);
    var base = species === 'Pharooh Cuddlefish' ? 'Pharaoh Cuttlefish' : species;
    if (!isShiny) return base;
    if (species === 'Pink Canny') return 'Golden Canny';
    var prefix = SPECIAL_SHINY_SPECIES.indexOf(species) >= 0 ? 'Golden' : 'Shiny';
    return prefix + ' ' + base;
  }

  /**
   * Whether an element looks visible. Uses layout boxes when the DOM provides them; in a DOM
   * without layout (jsdom) callers inject their own `visible` function instead.
   * @param {any} el
   */
  function visibleByDefault(el) {
    try {
      if (!el) return false;
      if (el.hidden === true) return false;
      if (typeof el.closest === 'function' && el.closest('[hidden]')) return false;
      if (typeof el.getClientRects === 'function') {
        var rects = el.getClientRects();
        if (rects && typeof rects.length === 'number' && rects.length > 0) return true;
      }
      return false;
    } catch (e) { return false; }
  }

  /**
   * The game's stored sort mode and direction, read the same way as the client's `md()`:
   * missing or invalid mode -> "date"; missing or invalid direction -> the mode's default.
   * Uses the mode default table from the inventory reader. Read-only: one getItem each.
   * @param {any} win
   * @param {any} [inventory]
   */
  function readSortPrefs(win, inventory) {
    var Inv = inventory || (root && root.AutoFishGameInventory);
    var modes = Inv && Array.isArray(Inv.GAME_SORT_MODES) ? Inv.GAME_SORT_MODES : ['alphabetical', 'date', 'weight', 'rarity', 'money'];
    var dirs = Inv && Array.isArray(Inv.GAME_SORT_DIRECTIONS) ? Inv.GAME_SORT_DIRECTIONS : ['desc', 'asc'];
    var defaults = (Inv && Inv.GAME_SORT_DEFAULT_DIRECTION) || {
      alphabetical: 'asc', date: 'desc', weight: 'desc', rarity: 'desc', money: 'desc'
    };
    /** @type {any} */
    var rawMode = null;
    /** @type {any} */
    var rawDir = null;
    try {
      var storage = win && win.localStorage;
      if (storage && typeof storage.getItem === 'function') {
        rawMode = storage.getItem(SORT_MODE_KEY);
        rawDir = storage.getItem(SORT_DIRECTION_KEY);
      }
    } catch (e) { /* storage can throw in private modes; defaults apply */ }
    var mode = modes.indexOf(rawMode) >= 0 ? String(rawMode) : 'date';
    var direction = dirs.indexOf(rawDir) >= 0 ? String(rawDir) : defaults[mode];
    return { mode: mode, direction: direction };
  }

  /**
   * Find the game's Fish Inventory UI in the document. Returns null when the grid is absent or
   * not visible. `mode` is "sell" when the grid (or its list) carries the sell aria-label;
   * `view` is "aquarium" when the grid is labelled by the aquarium tab. `tiles` are the game's
   * fish buttons in DOM order, with their "Select " prefix removed and their pressed state.
   * @param {any} doc
   * @param {(el: any) => boolean} [visible]
   */
  function findGameInventory(doc, visible) {
    if (!doc || typeof doc.querySelector !== 'function') return null;
    /** @type {any} */
    var grid = null;
    try { grid = doc.querySelector('#' + GRID_ID); } catch (e) { grid = null; }
    if (!grid) return null;
    if (visible && !visible(grid)) return null;
    /** @type {any} */
    var list = null;
    try { list = grid.querySelector('ul'); } catch (e) { list = null; }
    var gridLabel = attr(grid, 'aria-label');
    var listLabel = attr(list, 'aria-label');
    var mode = gridLabel === SELL_LABEL || listLabel === SELL_LABEL ? 'sell' : 'normal';
    var labelledby = attr(grid, 'aria-labelledby');
    var view = labelledby === AQUARIUM_TAB_ID ? 'aquarium' : 'inventory';
    /** @type {any[]} */
    var tileEls = [];
    try { tileEls = grid.querySelectorAll('ul > li > button'); } catch (e) { tileEls = []; }
    /** @type {{ el: any, name: string, pressed: boolean }[]} */
    var tiles = [];
    for (var i = 0; i < tileEls.length; i++) {
      var el = tileEls[i];
      var label = attr(el, 'aria-label');
      if (label.indexOf('Select ') !== 0) continue;
      tiles.push({ el: el, name: label.slice(7), pressed: attr(el, 'aria-pressed') === 'true' });
    }
    /** @type {any} */
    var dialog = null;
    try { dialog = doc.querySelector(DIALOG_SELECTOR); } catch (e) { dialog = null; }
    var scope = dialog || doc;
    /** @type {any} */
    var multiSelect = null;
    /** @type {any} */
    var shinyOnly = null;
    /** @type {any[]} */
    var buttons = [];
    try { buttons = scope.querySelectorAll('button'); } catch (e) { buttons = []; }
    for (var b = 0; b < buttons.length; b++) {
      var btn = buttons[b];
      if (multiSelect && shinyOnly) break;
      if (attr(btn, 'aria-label')) continue;
      var text = '';
      try { text = String(btn.textContent || '').trim(); } catch (e) { text = ''; }
      if (text === 'Select multiple' && !multiSelect) {
        multiSelect = { el: btn, pressed: attr(btn, 'aria-pressed') === 'true' };
      } else if (text === 'Shiny only' && !shinyOnly) {
        shinyOnly = { el: btn, pressed: attr(btn, 'aria-pressed') === 'true' };
      }
    }
    /** @type {any} */
    var closeButton = null;
    if (dialog) {
      /** @type {any[]} */
      var labelled = [];
      try { labelled = dialog.querySelectorAll('button[aria-label]'); } catch (e) { labelled = []; }
      for (var c = 0; c < labelled.length; c++) {
        if (attr(labelled[c], 'aria-label') === 'Close') { closeButton = labelled[c]; break; }
      }
    }
    var tabs = {
      inventory: doc.getElementById ? doc.getElementById(INVENTORY_TAB_ID) : null,
      aquarium: doc.getElementById ? doc.getElementById(AQUARIUM_TAB_ID) : null
    };
    return {
      grid: grid,
      list: list,
      dialog: dialog,
      mode: mode,
      view: view,
      tiles: tiles,
      multiSelect: multiSelect,
      shinyOnly: shinyOnly,
      closeButton: closeButton,
      tabs: tabs
    };
  }

  /** @param {any} state */
  function inventoryOpen(state) {
    return !!(state && state.grid);
  }

  /**
   * Press the game's inventory hotkey once (key "i", code KeyI, keyCode 73) as a bubbling
   * keydown/keyup pair on the body, like AutoFish's own space() key pair. Dispatched in a normal
   * task so the game's handler is not on the post-render stack.
   * @param {any} win
   * @param {any} doc
   */
  function sendInventoryKey(win, doc) {
    var target = (doc && doc.body) || doc || win;
    if (!target || typeof target.dispatchEvent !== 'function') return false;
    var init = { key: 'i', code: 'KeyI', keyCode: 73, which: 73, bubbles: true, cancelable: true, composed: true };
    var make = function (type) {
      var ev = new KeyboardEvent(type, init);
      try {
        Object.defineProperty(ev, 'keyCode', { get: function () { return 73; } });
        Object.defineProperty(ev, 'which', { get: function () { return 73; } });
      } catch (e) { /* the init already carried both where the browser accepts them */ }
      return ev;
    };
    try {
      target.dispatchEvent(make('keydown'));
      target.dispatchEvent(make('keyup'));
      return true;
    } catch (e) { return false; }
  }

  /**
   * Make sure the normal Fish Inventory is showing. When it is already visible, nothing is
   * pressed. When the Town Almanac is open on another tab, its Inventory tab is clicked; otherwise
   * the inventory hotkey is sent. Resolves `{ present, opened, dom }`; `opened` is true only when
   * AutoFish opened it (so only then may it close it again).
   * @param {any} io
   */
  async function openGameInventory(io) {
    var opts = io || {};
    var doc = opts.doc || (opts.win && opts.win.document);
    var win = opts.win || (doc && doc.defaultView) || root;
    var visible = typeof opts.visible === 'function' ? opts.visible : visibleByDefault;
    var click = typeof opts.click === 'function' ? opts.click : function (el) { if (el && typeof el.click === 'function') el.click(); };
    var sleep = typeof opts.sleep === 'function' ? opts.sleep : defaultSleep;
    var existing = findGameInventory(doc, visible);
    if (existing) return { present: true, opened: false, dom: existing };
    /** @type {any} */
    var dialog = null;
    try {
      var rawDialog = doc && doc.querySelector ? doc.querySelector(DIALOG_SELECTOR) : null;
      dialog = rawDialog && visible(rawDialog) ? rawDialog : null;
    } catch (e) { dialog = null; }
    var openedByHotkey = false;
    if (dialog) {
      // The player's Town Almanac is already open on another page (for example the overview):
      // switch to the real Inventory tab (`#fishing-inventory-tab`, text "Fishes"). Never send the
      // hotkey here (it would toggle the player's dialog), and never close it afterwards.
      /** @type {any} */
      var tabButton = null;
      try {
        tabButton = (doc.getElementById ? doc.getElementById(INVENTORY_TAB_ID) : null) || dialog.querySelector('#' + INVENTORY_TAB_ID);
      } catch (e) { tabButton = null; }
      if (!tabButton || !visible(tabButton)) return { present: false, opened: false, dom: null };
      click(tabButton);
    } else {
      openedByHotkey = true;
      if (typeof opts.typed === 'function') {
        opts.typed();
      } else if (opts.typed !== false) {
        try { setTimeout(function () { sendInventoryKey(win, doc); }, 0); } catch (e) { sendInventoryKey(win, doc); }
      }
    }
    var timeout = opts.timeouts && isFiniteNumber(opts.timeouts.openMs) ? opts.timeouts.openMs : DEFAULT_TIMEOUTS.openMs;
    var step = 50;
    var waited = 0;
    while (waited <= timeout) {
      await sleep(step);
      waited += step;
      var found = findGameInventory(doc, visible);
      if (found) return { present: true, opened: openedByHotkey, dom: found };
    }
    return { present: false, opened: false, dom: null };
  }

  /** @param {any} io @param {string} key @param {number} fallback */
  function timeoutOf(io, key, fallback) {
    var t = io && io.timeouts;
    return t && isFiniteNumber(t[key]) ? t[key] : fallback;
  }

  /**
   * Normalize job ids to unique non-empty strings. Returns null for an empty, oversized or
   * malformed list.
   * @param {any} rawIds
   * @param {number} maxLen
   * @returns {string[] | null}
   */
  function normalizeIdsTo(rawIds, maxLen) {
    if (!Array.isArray(rawIds) || rawIds.length === 0 || rawIds.length > maxLen) return null;
    /** @type {string[]} */
    var ids = [];
    for (var i = 0; i < rawIds.length; i++) {
      var raw = rawIds[i];
      if (typeof raw !== 'string' && typeof raw !== 'number') return null;
      var key = String(raw);
      if (!key || key.length > 100) return null;
      if (ids.indexOf(key) >= 0) return null;
      ids.push(key);
    }
    return ids;
  }

  /** @param {any} rawIds @returns {string[] | null} */
  function normalizeIds(rawIds) {
    return normalizeIdsTo(rawIds, MAX_JOB_IDS);
  }

  /**
   * @param {any} snap
   * @param {string[]} ids
   */
  function findTargets(snap, ids) {
    var byKey = Object.create(null);
    for (var i = 0; i < snap.fish.length; i++) byKey[String(snap.fish[i].id)] = snap.fish[i];
    /** @type {any[]} */
    var fish = [];
    for (var t = 0; t < ids.length; t++) {
      var f = byKey[ids[t]];
      if (!f) return { missing: ids[t], fish: null };
      fish.push(f);
    }
    return { missing: null, fish: fish };
  }

  /** @param {any} ledger @param {string} name */
  function infoFor(ledger, name) {
    if (!ledger || typeof ledger.speciesInfo !== 'function') return null;
    try { return ledger.speciesInfo(name); } catch (e) { return null; }
  }

  /**
   * Check the target fish are in the state the action needs. Returns '' when fine, else a code.
   * @param {string} kind
   * @param {any[]} fish
   * @param {any} Inv
   * @param {any} Ledger
   */
  function targetProblem(kind, fish, Inv, Ledger) {
    for (var i = 0; i < fish.length; i++) {
      var f = fish[i];
      if (f.isSold) return 'target-sold';
      if (kind === 'move-in' && f.isInAquarium) return 'wrong-side';
      if (kind === 'move-back' && !f.isInAquarium) return 'wrong-side';
      if (kind === 'sell') {
        if (f.isInAquarium) return 'wrong-side';
        var info = infoFor(Ledger, f.name);
        if (!info || !info.known) return 'unknown-value';
        var coins = Inv.goldOf(info, f.weight, f.isShiny);
        if (coins === null) return 'unknown-value';
      }
    }
    return '';
  }

  /** @param {string} kind @param {any[]} fish @param {any} Inv @param {any} Ledger */
  function totalCoinsOf(kind, fish, Inv, Ledger) {
    var total = 0;
    for (var i = 0; i < fish.length; i++) {
      var f = fish[i];
      var coins = Inv.goldOf(infoFor(Ledger, f.name), f.weight, f.isShiny);
      if (coins === null) return null;
      total += coins;
    }
    return total;
  }

  /** @param {any} doc @param {string} patternText */
  function findButtonByLabel(doc, patternText) {
    /** @type {any} */
    var dialog = null;
    try { dialog = doc.querySelector(DIALOG_SELECTOR); } catch (e) { dialog = null; }
    var scope = dialog || doc;
    var buttons = [];
    try { buttons = scope.querySelectorAll('button'); } catch (e) { buttons = []; }
    for (var i = 0; i < buttons.length; i++) {
      if (attr(buttons[i], 'aria-label') === patternText) return buttons[i];
    }
    return null;
  }

  /**
   * Collect the dialog's alert/status text used for the rate-limit notice.
   * @param {any} doc
   */
  function noticeText(doc) {
    /** @type {any} */
    var dialog = null;
    try { dialog = doc.querySelector(DIALOG_SELECTOR); } catch (e) { dialog = null; }
    var scope = dialog || doc;
    /** @type {any[]} */
    var nodes = [];
    try { nodes = scope.querySelectorAll('[role="alert"], [role="status"]'); } catch (e) { nodes = []; }
    var text = '';
    for (var i = 0; i < nodes.length && i < 40; i++) {
      try { text += ' ' + String(nodes[i].textContent || ''); } catch (e) { /* skip */ }
    }
    return text;
  }

  /**
   * @param {'done'|'partial'|'failed'|'aborted'} status
   * @param {string} code
   * @param {any} [extra]
   */
  function resultOf(status, code, extra) {
    var out = {
      status: status,
      code: code,
      message: ABORT_COPY[code] || ABORT_COPY.error,
      doneIds: [],
      failedIds: [],
      opened: false,
      rateLimited: false
    };
    if (extra) {
      var keys = Object.keys(extra);
      for (var i = 0; i < keys.length; i++) out[keys[i]] = extra[keys[i]];
    }
    return out;
  }

  /** @param {any} read @param {any} sleep @param {number} timeoutMs @param {any} io */
  async function waitForSnapshot(read, sleep, timeoutMs, io) {
    var pollMs = timeoutOf(io, 'pollMs', DEFAULT_TIMEOUTS.pollMs);
    var waited = 0;
    /** @type {any} */
    var last = null;
    try { last = read(); } catch (e) { last = null; }
    while (waited < timeoutMs && (!last || !last.ok || last.fish.length === 0)) {
      await sleep(pollMs);
      waited += pollMs;
      try { last = read(); } catch (e) { last = null; }
    }
    return last;
  }

  /** @param {any} state @param {any} io @param {any} sleep */
  async function cleanupOpened(state, io, sleep) {
    if (!state.opened || state.kind === 'sell') return;
    try {
      var doc = io.doc || (io.win && io.win.document);
      var visible = typeof io.visible === 'function' ? io.visible : visibleByDefault;
      var click = typeof io.click === 'function' ? io.click : function (el) { if (el && typeof el.click === 'function') el.click(); };
      var dom = findGameInventory(doc, visible);
      if (!dom || dom.mode === 'sell') return;
      if (dom.closeButton) {
        click(dom.closeButton);
        await sleep(50);
      } else if (doc && doc.body && typeof KeyboardEvent === 'function') {
        var esc = { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true };
        try {
          doc.body.dispatchEvent(new KeyboardEvent('keydown', esc));
          doc.body.dispatchEvent(new KeyboardEvent('keyup', esc));
        } catch (e) { /* no synthetic keyboard available */ }
        await sleep(50);
      }
    } catch (e) { /* best effort: the player's game state is what matters */ }
  }

  /**
   * Run one action against the game's own Fish Inventory UI. `job` is
   * `{ kind: 'move-in' | 'move-back' | 'sell', ids: [...] }`. The returned promise never rejects;
   * it resolves `{ status, code, message, doneIds, failedIds, opened, rateLimited, ... }`.
   * @param {any} job
   * @param {any} io
   */
  async function apply(job, io) {
    var opts = io || {};
    var Inv = opts.inventory || (root && root.AutoFishGameInventory);
    var Ledger = opts.ledger || (root && root.AutoFishLedger);
    var doc = opts.doc || (opts.win && opts.win.document);
    var win = opts.win || (doc && doc.defaultView) || root;
    var click = typeof opts.click === 'function' ? opts.click : function (el) { if (el && typeof el.click === 'function') el.click(); };
    var sleep = typeof opts.sleep === 'function' ? opts.sleep : defaultSleep;
    var visible = typeof opts.visible === 'function' ? opts.visible : visibleByDefault;
    var read = typeof opts.read === 'function' ? opts.read : null;
    var state = { opened: false, kind: '' };
    try {
      if (!Inv || typeof Inv.gameOrder !== 'function' || typeof Inv.goldOf !== 'function') return resultOf('failed', 'error');
      if (!read) return resultOf('failed', 'no-client');
      var kind = job && job.kind;
      if (kind !== 'move-in' && kind !== 'move-back' && kind !== 'sell') return resultOf('failed', 'bad-job');
      state.kind = kind;
      var ids = normalizeIds(job && job.ids);
      if (!ids) return resultOf('failed', 'bad-job');

      // 1. Precondition snapshot straight from the cache (the DOM is not touched yet).
      var snap = read();
      if (!snap || !snap.ok) return resultOf('failed', (snap && snap.reason) || 'no-snapshot');
      var pre = findTargets(snap, ids);
      if (pre.missing !== null) return resultOf('failed', 'unknown-target');
      var problem = targetProblem(kind, pre.fish, Inv, Ledger);
      if (problem) return resultOf('failed', problem);
      if (opts.hidden === true || (opts.hidden !== false && doc && doc.visibilityState === 'hidden')) {
        return resultOf('aborted', 'hidden-tab');
      }
      var typing = typeof opts.typingFocus === 'function' ? !!opts.typingFocus() : editableFocus(doc);
      if (typing) return resultOf('aborted', 'typing-focus');
      var pollMs = timeoutOf(opts, 'pollMs', DEFAULT_TIMEOUTS.pollMs);
      var waitStep = Math.max(10, pollMs);
      var waitTries = Math.max(1, Math.ceil(1500 / waitStep));

      // 2. Find the open inventory, or open the normal one only for a move.
      var dom = findGameInventory(doc, visible);
      if (kind === 'sell') {
        if (!dom || dom.mode !== 'sell') return resultOf('aborted', 'sell-screen-closed');
      } else {
        if (dom && dom.mode === 'sell') return resultOf('aborted', 'sell-screen-open');
        if (!dom) {
          var opening = await openGameInventory(opts);
          if (opening.opened) state.opened = true;
          dom = findGameInventory(doc, visible);
          if (!opening.present || !dom) return resultOf('failed', 'dialog-open-failed', { opened: state.opened });
          if (dom.mode === 'sell') return resultOf('aborted', 'sell-screen-open', { opened: state.opened });
        }
        // 3. Switch to the view the action needs.
        var view = kind === 'move-back' ? 'aquarium' : 'inventory';
        if (dom.view !== view) {
          var tabEl = view === 'aquarium' ? dom.tabs.aquarium : dom.tabs.inventory;
          if (!tabEl) return resultOf('failed', 'wrong-tab', { opened: state.opened });
          click(tabEl);
          await sleep(timeoutOf(opts, 'settleMs', DEFAULT_TIMEOUTS.settleMs));
          dom = findGameInventory(doc, visible);
          if (!dom || dom.view !== view || dom.mode === 'sell') return resultOf('failed', 'wrong-tab', { opened: state.opened });
        }
      }
      var wantView = kind === 'move-back' ? 'aquarium' : 'inventory';

      // 4. Fresh cache read once the right view is showing.
      snap = await waitForSnapshot(read, sleep, timeoutOf(opts, 'openMs', DEFAULT_TIMEOUTS.openMs), opts);
      if (!snap || !snap.ok) return resultOf('failed', (snap && snap.reason) || 'no-snapshot', { opened: state.opened });
      var fresh = findTargets(snap, ids);
      if (fresh.missing !== null) return resultOf('failed', 'unknown-target', { opened: state.opened });
      problem = targetProblem(kind, fresh.fish, Inv, Ledger);
      if (problem) return resultOf('failed', problem, { opened: state.opened });
      for (var s = 0; s < fresh.fish.length; s++) {
        var before = pre.fish[s], after = fresh.fish[s];
        if (before.isInAquarium !== after.isInAquarium || before.isSold !== after.isSold ||
          before.isShiny !== after.isShiny || before.weight !== after.weight || before.name !== after.name) {
          return resultOf('failed', 'stale-target', { opened: state.opened });
        }
      }
      dom = findGameInventory(doc, visible);
      if (!dom) return resultOf('failed', 'dialog-open-failed', { opened: state.opened });
      if (kind === 'sell' && dom.mode !== 'sell') return resultOf('aborted', 'sell-screen-closed', { opened: state.opened });
      if (kind !== 'sell' && (dom.mode === 'sell' || dom.view !== wantView)) {
        return resultOf('failed', kind !== 'sell' && dom.mode === 'sell' ? 'sell-screen-open' : 'wrong-tab', { opened: state.opened });
      }
      if (dom.shinyOnly && dom.shinyOnly.pressed) return resultOf('failed', 'list-mismatch', { opened: state.opened });

      // 5. The game's list must be exactly what the reader predicts, in order. After a sale or
      // move the cache can change a moment before React updates the tiles, so give the grid a
      // short bounded wait to reach the predicted tile count before declaring a mismatch.
      var prefs = readSortPrefs(win, Inv);
      var ordered = Inv.gameOrder(snap.fish, wantView, prefs.mode, prefs.direction, Ledger);
      var listTries = 0;
      while (dom.tiles.length !== ordered.length && listTries < waitTries) {
        await sleep(waitStep);
        dom = findGameInventory(doc, visible);
        if (!dom) return resultOf('failed', 'dialog-open-failed', { opened: state.opened });
        if (kind === 'sell' && dom.mode !== 'sell') return resultOf('aborted', 'sell-screen-closed', { opened: state.opened });
        if (kind !== 'sell' && (dom.mode === 'sell' || dom.view !== wantView)) {
          return resultOf('failed', dom.mode === 'sell' ? 'sell-screen-open' : 'wrong-tab', { opened: state.opened });
        }
        prefs = readSortPrefs(win, Inv);
        ordered = Inv.gameOrder(snap.fish, wantView, prefs.mode, prefs.direction, Ledger);
        listTries += 1;
      }
      if (dom.tiles.length !== ordered.length) return resultOf('failed', 'list-mismatch', { opened: state.opened });
      /** @type {Record<string, number>} */
      var indexOfKey = Object.create(null);
      for (var o = 0; o < ordered.length; o++) {
        var want = ordered[o];
        // Live evidence (2026-12-25): game tile labels carry the raw stored species name even for
        // Shiny fish ("Select The Largest Mouth Bass"); the Shiny/Golden prefix is only added by
        // the action-button display-name helper, not by the tile label.
        if (dom.tiles[o].name !== want.name) {
          return resultOf('failed', 'list-mismatch', { opened: state.opened });
        }
        indexOfKey[String(want.id)] = o;
      }
      var targetIndexes = [];
      for (var t = 0; t < ids.length; t++) {
        var at = indexOfKey[ids[t]];
        if (typeof at !== 'number') return resultOf('failed', 'list-mismatch', { opened: state.opened });
        targetIndexes.push(at);
      }
      // Any tile already pressed (target or not) is someone else's selection: refuse to add to it.
      var pressedBefore = 0;
      for (var p = 0; p < dom.tiles.length; p++) if (dom.tiles[p].pressed) pressedBefore += 1;
      if (pressedBefore > 0) return resultOf('failed', 'unexpected-selection', { opened: state.opened });

      // 6. Multi-select mode when more than one fish must be selected in the normal inventory.
      var clickedTiles = [];
      var undo = function () {
        for (var u = 0; u < clickedTiles.length; u++) {
          try {
            var current = findGameInventory(doc, visible);
            if (current && current.tiles[clickedTiles[u].index] && current.tiles[clickedTiles[u].index].pressed) {
              click(current.tiles[clickedTiles[u].index].el);
            }
          } catch (e) { /* best effort */ }
        }
      };
      if (ids.length > 1 && kind !== 'sell') {
        var multi = dom.multiSelect;
        if (!multi) return resultOf('failed', 'selection-failed', { opened: state.opened });
        if (!multi.pressed) {
          click(multi.el);
          await sleep(timeoutOf(opts, 'settleMs', DEFAULT_TIMEOUTS.settleMs));
          var afterMulti = findGameInventory(doc, visible);
          if (!afterMulti || !afterMulti.multiSelect || !afterMulti.multiSelect.pressed) {
            return resultOf('failed', 'selection-failed', { opened: state.opened });
          }
          dom = afterMulti;
        }
      }

      // 7. Click each target tile once, then verify exactly those tiles are pressed. React may
      // apply a large batch of clicks after the loop returns, so poll briefly instead of one read.
      for (var c = 0; c < targetIndexes.length; c++) {
        var idx = targetIndexes[c];
        click(dom.tiles[idx].el);
        clickedTiles.push({ index: idx });
      }
      var settle = timeoutOf(opts, 'settleMs', DEFAULT_TIMEOUTS.settleMs);
      var firstWait = Math.min(settle, 60, waitStep);
      var selectionOk = false;
      /** @type {any} */
      var check = null;
      for (var tries = 0; tries < waitTries && !selectionOk; tries++) {
        await sleep(tries === 0 ? firstWait : waitStep);
        check = findGameInventory(doc, visible);
        if (!check || check.tiles.length !== ordered.length) continue;
        var pressedCount = 0;
        for (var a = 0; a < check.tiles.length; a++) {
          if (check.tiles[a].pressed) pressedCount += 1;
        }
        var allTargetsPressed = true;
        for (var ti = 0; ti < targetIndexes.length; ti++) {
          if (!check.tiles[targetIndexes[ti]] || !check.tiles[targetIndexes[ti]].pressed) allTargetsPressed = false;
        }
        selectionOk = allTargetsPressed && pressedCount === targetIndexes.length;
      }
      if (!selectionOk) {
        undo();
        return resultOf('failed', 'selection-failed', { opened: state.opened });
      }

      // 8. Find the game's own action button for exactly this selection.
      var actionLabel = '';
      /** @type {any} */
      var actionBtn = null;
      /** @type {number | null} */
      var expectedCoins = 0;
      if (kind === 'sell') {
        expectedCoins = totalCoinsOf('sell', fresh.fish, Inv, Ledger);
        if (expectedCoins === null) {
          undo();
          return resultOf('failed', 'unknown-value', { opened: state.opened });
        }
        // The sell label carries the count and coin total; parse both so a four-digit total
        // with or without digit grouping still matches.
        /** @type {any[]} */
        var sellButtons = [];
        try {
          var sellScope = doc.querySelector(DIALOG_SELECTOR) || doc;
          sellButtons = sellScope.querySelectorAll('button[aria-label]');
        } catch (e) { sellButtons = []; }
        var count = 0, total = 0;
        for (var sb = 0; sb < sellButtons.length; sb++) {
          var sellLabel = attr(sellButtons[sb], 'aria-label');
          if (sellLabel.indexOf('Sell ') !== 0) continue;
          count += 1;
          var sm = /^Sell ([\d,]+) selected fish for ([\d,]+) dollars/.exec(sellLabel);
          if (!sm) continue;
          if (Number(sm[1].replace(/,/g, '')) === ids.length && Number(sm[2].replace(/,/g, '')) === expectedCoins) {
            actionBtn = sellButtons[sb];
            actionLabel = sellLabel;
            break;
          }
        }
        if (!actionBtn && count > 0) {
          undo();
          return resultOf('failed', 'price-mismatch', { opened: state.opened });
        }
        if (!actionBtn) {
          undo();
          return resultOf('failed', 'label-mismatch', { opened: state.opened });
        }
      } else {
        if (ids.length === 1) {
          var one = fresh.fish[0];
          actionLabel = (kind === 'move-in' ? 'Move ' : 'Remove ') + displayName(one.name, one.isShiny) +
            (kind === 'move-in' ? ' to aquarium' : ' from aquarium');
        } else {
          actionLabel = (kind === 'move-in' ? 'Move ' : 'Remove ') + ids.length + ' fish ' +
            (kind === 'move-in' ? 'to aquarium' : 'from aquarium');
        }
        actionBtn = findButtonByLabel(doc, actionLabel);
        if (!actionBtn) {
          undo();
          return resultOf('failed', 'label-mismatch', { opened: state.opened });
        }
      }
      if (actionBtn.disabled === true || attr(actionBtn, 'aria-disabled') === 'true') {
        undo();
        return resultOf('failed', 'button-disabled', { opened: state.opened });
      }
      if (kind === 'sell') {
        var expectedShards = 0;
        for (var sh = 0; sh < fresh.fish.length; sh++) expectedShards += fresh.fish[sh].shardsSellPrice || 0;
        var output = null;
        try { output = doc.querySelector('output[aria-label^="Combined sell price"]'); } catch (e) { output = null; }
        if (output) {
          var outLabel = attr(output, 'aria-label');
          var pm = /Combined sell price for ([\d,]+) selected fish: ([\d,]+) dollars?/.exec(outLabel);
          var priceOk = !!pm && Number(pm[1].replace(/,/g, '')) === ids.length && Number(pm[2].replace(/,/g, '')) === expectedCoins;
          var shardMatch = /(?:and )?([\d,]+) shards?/.exec(outLabel);
          if (shardMatch && Number(shardMatch[1].replace(/,/g, '')) !== expectedShards) priceOk = false;
          if (!priceOk) {
            undo();
            return resultOf('failed', 'price-mismatch', { opened: state.opened });
          }
        }
      }

      // 9. Press the game's button once. Never retry.
      click(actionBtn);
      await sleep(settle);

      // 10. Confirm the outcome in the cache by polling, with a bounded wait.
      var moveWait = Math.min(30000, 2000 + 400 * ids.length);
      var waitMs = kind === 'sell' ? timeoutOf(opts, 'sellMs', DEFAULT_TIMEOUTS.sellMs) : moveWait;
      var waited = 0;
      var doneIds = [];
      var failedIds = ids.slice();
      var finalSnap = null;
      while (true) {
        await sleep(pollMs);
        waited += pollMs;
        var poll = read();
        if (poll && poll.ok) {
          finalSnap = poll;
          var res = findTargets(poll, ids);
          if (res.missing === null) {
            doneIds = [];
            failedIds = [];
            for (var r = 0; r < res.fish.length; r++) {
              var rf = res.fish[r];
              var ok = kind === 'sell' ? rf.isSold === true && rf.isInAquarium === false
                : kind === 'move-in' ? rf.isInAquarium === true && rf.isSold === false
                : rf.isInAquarium === false && rf.isSold === false;
              if (ok) doneIds.push(ids[r]); else failedIds.push(ids[r]);
            }
            if (failedIds.length === 0) break;
          }
        }
        if (waited >= waitMs) break;
      }
      var notices = noticeText(doc);
      var rateLimited = notices.indexOf('Try again in a minute') >= 0;
      var doneCoins = 0;
      if (kind === 'sell' && doneIds.length > 0) {
        // Count only the fish the game actually marked sold (a partial batch must not report
        // coins for the fish that did not sell).
        var doneKeys = Object.create(null);
        for (var dk = 0; dk < doneIds.length; dk++) doneKeys[String(doneIds[dk])] = true;
        var soldFish = [];
        for (var sf = 0; sf < pre.fish.length; sf++) if (doneKeys[String(pre.fish[sf].id)]) soldFish.push(pre.fish[sf]);
        doneCoins = totalCoinsOf('sell', soldFish, Inv, Ledger) || 0;
      }
      var extra = { opened: state.opened, doneIds: doneIds, failedIds: failedIds, rateLimited: rateLimited, lastErrorCode: '' };
      if (kind === 'sell') extra.coins = doneCoins;
      if (failedIds.length === 0) {
        var doneMessage = kind === 'sell'
          ? 'Sold ' + ids.length + ' fish for ' + doneCoins + ' dollars.'
          : (kind === 'move-in' ? 'Moved ' + ids.length + ' fish to the aquarium.' : 'Moved ' + ids.length + ' fish back to inventory.');
        return resultOf('done', 'done', Object.assign(extra, { message: doneMessage }));
      }
      var partial = doneIds.length > 0;
      var failCode = partial ? 'partial' : rateLimited ? 'rate-limited' : kind === 'sell' ? 'failed' : 'apply-timeout';
      extra.lastErrorCode = failedIds.length > 0 ? (partial ? (rateLimited ? 'rate-limited' : 'partial') : failCode) : '';
      var failMessage = partial
        ? (kind === 'sell' ? 'Sold ' + doneIds.length + ' of ' + ids.length + ' fish.' : 'Moved ' + doneIds.length + ' of ' + ids.length + ' fish.')
        : rateLimited ? ABORT_COPY['rate-limited']
        : kind === 'sell' ? 'The sale did not complete. No fish were marked sold.'
        : ABORT_COPY['apply-timeout'];
      return resultOf(partial ? 'partial' : 'failed', failCode, Object.assign(extra, { message: failMessage }));
    } catch (e) {
      return resultOf('failed', 'error', { opened: state.opened, message: ABORT_COPY.error });
    } finally {
      await cleanupOpened(state, opts, sleep);
    }
  }

  /**
   * Run one logical action over many fish in sequential jobs of at most MAX_JOB_IDS. The player
   * confirms once; each batch runs the full apply() checks, and the next batch starts only after
   * the previous one is verified done. Stops at the first batch that is not done and reports
   * every unsold/unmoved id in failedIds (including batches that were not attempted).
   * `batchesDone` counts only batches that verified done in full; `lastErrorCode` carries the
   * failing batch's own cause (for example `rate-limited`, `list-mismatch`, `cancelled`, or
   * `partial`). When `io.onProgress` is a function it is called with a progress object before the
   * first batch and after each completed batch. When `io.shouldCancel` returns true, the run stops
   * before the next batch starts (`lastErrorCode: 'cancelled'`); a batch already running finishes
   * and is verified first, so no game action is left half-checked.
   * @param {any} job
   * @param {any} io
   */
  async function applyBatched(job, io) {
    var opts = io || {};
    var kind = job && job.kind;
    if (kind !== 'move-in' && kind !== 'move-back' && kind !== 'sell') return resultOf('failed', 'bad-job');
    var ids = normalizeIdsTo(job && job.ids, MAX_BATCH_IDS);
    if (!ids) return resultOf('failed', 'bad-job');
    if (ids.length <= MAX_JOB_IDS) return apply({ kind: kind, ids: ids }, opts);
    /** @type {string[][]} */
    var chunks = [];
    for (var i = 0; i < ids.length; i += MAX_JOB_IDS) chunks.push(ids.slice(i, i + MAX_JOB_IDS));
    /** @type {string[]} */
    var doneIds = [];
    /** @type {string[]} */
    var failedIds = [];
    var opened = false, rateLimited = false, batchesDone = 0, coins = 0;
    var failCode = 'error', failMessage = ABORT_COPY.error, failStatus = 'failed';
    var onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : null;
    var shouldCancel = typeof opts.shouldCancel === 'function' ? opts.shouldCancel : null;
    var total = ids.length;
    var report = function (p) {
      if (!onProgress) return;
      try { onProgress(p); } catch (e) { /* progress is cosmetic and must never fail the job */ }
    };
    report({ kind: kind, batchIndex: 0, batchCount: chunks.length, batchesDone: 0, total: total, done: 0, failed: 0, coins: 0, cancelled: false });
    for (var c = 0; c < chunks.length; c++) {
      if (shouldCancel && shouldCancel()) {
        for (var u = c; u < chunks.length; u++) failedIds = failedIds.concat(chunks[u]);
        failCode = 'cancelled';
        failMessage = ABORT_COPY['cancelled'];
        failStatus = 'aborted';
        break;
      }
      var res = await apply({ kind: kind, ids: chunks[c] }, opts);
      opened = opened || !!(res && res.opened);
      rateLimited = rateLimited || !!(res && res.rateLimited);
      if (res && res.status === 'done') {
        doneIds = doneIds.concat(res.doneIds && res.doneIds.length ? res.doneIds : chunks[c]);
        batchesDone += 1;
        coins += isFiniteNumber(res.coins) ? res.coins : 0;
        report({ kind: kind, batchIndex: c + 1, batchCount: chunks.length, batchesDone: batchesDone, total: total, done: doneIds.length, failed: 0, coins: coins, cancelled: false });
        continue;
      }
      if (res && res.doneIds && res.doneIds.length) {
        doneIds = doneIds.concat(res.doneIds);
        coins += isFiniteNumber(res.coins) ? res.coins : 0;
      }
      if (res && res.failedIds && res.failedIds.length) failedIds = failedIds.concat(res.failedIds);
      else failedIds = failedIds.concat(chunks[c]);
      for (var r = c + 1; r < chunks.length; r++) failedIds = failedIds.concat(chunks[r]);
      failCode = (res && (res.lastErrorCode || res.code)) || 'error';
      failMessage = (res && res.message) || ABORT_COPY.error;
      failStatus = (res && res.status) || 'failed';
      break;
    }
    var extra = {
      opened: opened, doneIds: doneIds, failedIds: failedIds, rateLimited: rateLimited,
      batchCount: chunks.length, batchesDone: batchesDone, coins: coins, lastErrorCode: failedIds.length > 0 ? failCode : ''
    };
    if (failedIds.length === 0) {
      var doneMessage = kind === 'sell'
        ? 'Sold ' + doneIds.length + ' fish for ' + coins + ' dollars.'
        : (kind === 'move-in' ? 'Moved ' + doneIds.length + ' fish to the aquarium.' : 'Moved ' + doneIds.length + ' fish back to inventory.');
      return resultOf('done', 'done', Object.assign(extra, { message: doneMessage }));
    }
    var partial = doneIds.length > 0;
    /** @type {'done'|'partial'|'failed'|'aborted'} */
    var status = partial ? 'partial' : (failStatus === 'aborted' ? 'aborted' : 'failed');
    var message = partial
      ? (kind === 'sell' ? 'Sold ' + doneIds.length + ' of ' + ids.length + ' fish.' : 'Moved ' + doneIds.length + ' of ' + ids.length + ' fish.')
      : failMessage;
    return resultOf(status, partial ? 'partial' : failCode, Object.assign(extra, { message: message }));
  }

  return {
    MAX_JOB_IDS: MAX_JOB_IDS,
    MAX_BATCH_IDS: MAX_BATCH_IDS,
    ABORT_COPY: ABORT_COPY,
    BATCH_STOP_COPY: BATCH_STOP_COPY,
    DEFAULT_TIMEOUTS: DEFAULT_TIMEOUTS,
    displayName: displayName,
    readSortPrefs: readSortPrefs,
    findGameInventory: findGameInventory,
    inventoryOpen: inventoryOpen,
    sendInventoryKey: sendInventoryKey,
    openGameInventory: openGameInventory,
    apply: apply,
    applyBatched: applyBatched
  };
});
