'use strict';
// Tests for src/game-inventory-bridge.js — the game-UI bridge (Milestone B).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const Inv = require('../src/game-inventory.js');
const Bridge = require('../src/game-inventory-bridge.js');

const LEDGER = {
  speciesInfo(name) {
    const table = {
      Sardine: { name: 'Sardine', base: 'Sardine', rarity: 'Common', minWeight: 1, maxWeight: 5, baseGold: 100, known: true },
      Tuna: { name: 'Tuna', base: 'Tuna', rarity: 'Uncommon', minWeight: 2, maxWeight: 10, baseGold: 50, known: true },
      'Pharooh Cuddlefish': { name: 'Pharooh Cuddlefish', base: 'Pharooh Cuddlefish', rarity: 'Epic', minWeight: 1, maxWeight: 5, baseGold: 45, known: true },
      'Pink Canny': { name: 'Pink Canny', base: 'Pink Canny', rarity: 'Legendary', minWeight: 50, maxWeight: 300, baseGold: 60, known: true }
    };
    return table[name] || { name, base: name, rarity: '', minWeight: 0, maxWeight: 0, baseGold: 0, known: false };
  }
};

function mkFish(id, name, weight, o) {
  const x = o || {};
  return {
    id: id,
    name: name,
    weight: weight,
    isShiny: !!x.shiny,
    isInAquarium: !!x.aquarium,
    isSold: !!x.sold,
    createdAt: x.at !== undefined ? x.at : 1000 + Number(String(id).replace(/\D/g, '') || 0),
    shardsSellPrice: x.shards || 0
  };
}

/** A small faithful fixture of the game's Town Almanac > Inventory modal. */
function makeGame(opts) {
  const o = opts || {};
  const dom = new JSDOM('<!doctype html><html><body><div id="game"></div></body></html>', { url: 'https://app.lofi.town/' });
  const win = dom.window;
  const doc = win.document;
  if (o.mode) win.localStorage.setItem('lofi.fishInventorySortMode', o.mode);
  if (o.dir) win.localStorage.setItem('lofi.fishInventorySortDirection', o.dir);
  const state = {
    fish: (o.fish || []).map(f => Object.assign({}, f)),
    pressed: new Set(),
    multi: false,
    shinyOnly: false,
    sellOpen: !!o.sellOpen,
    open: o.open === true || !!o.sellOpen,
    tab: o.tab || 'inventory',
    clicks: { move: 0, sell: 0, typed: 0, tile: 0, close: 0 },
    partialMove: o.partialMove === undefined ? null : o.partialMove,
    rateLimitNotice: !!o.rateLimitNotice,
    sellFails: !!o.sellFails,
    sellFailsOn: o.sellFailsOn || 0,
    sellDomLag: !!o.sellDomLag,
    domDirty: false,
    partialSell: o.partialSell || 0,
    sellPriceOverride: o.sellPriceOverride,
    overview: !!o.overview,
    onTyped: o.onTyped || null,
    tileEls: new Map()
  };
  const gridEl = () => doc.querySelector('#fishing-inventory-grid');

  function orderedFor(view) {
    const prefs = Bridge.readSortPrefs(win, Inv);
    let list = Inv.gameOrder(state.fish, view, prefs.mode, prefs.direction, LEDGER);
    if (state.shinyOnly) list = list.filter(f => f.isShiny);
    return list;
  }
  function displayOf(f) { return Bridge.displayName(f.name, f.isShiny); }
  function selectedFish() {
    return state.fish.filter(f => state.pressed.has(String(f.id)));
  }
  function coinsOf(f) { return Inv.goldOf(LEDGER.speciesInfo(f.name), f.weight, f.isShiny) || 0; }
  function shardsOf(f) { return f.shardsSellPrice || 0; }

  function render() {
    state.tileEls.clear();
    while (doc.body.firstChild) doc.body.removeChild(doc.body.firstChild);
    if (!state.open) { doc.body.appendChild(el('div', { id: 'game', class: 'game' })); return; }
    const dialog = el('div', { role: 'dialog', 'aria-label': 'Town Almanac' });
    dialog.appendChild(el('button', { 'aria-label': 'Close' }, 'x')).addEventListener('click', () => {
      state.clicks.close += 1; state.open = false; state.pressed.clear(); render();
    });
    if (state.overview && !state.sellOpen) {
      // Town Almanac open on another page: only the tab buttons are present, no grid yet.
      const tabs = el('div', {});
      const invTab = el('button', { id: 'fishing-inventory-tab', role: 'tab', 'aria-selected': 'false' }, 'Fishes');
      invTab.addEventListener('click', () => { state.overview = false; state.tab = 'inventory'; state.pressed.clear(); render(); });
      const aqTab = el('button', { id: 'fishing-aquarium-tab', role: 'tab', 'aria-selected': 'false' }, 'Aquarium');
      aqTab.addEventListener('click', () => { state.overview = false; state.tab = 'aquarium'; state.pressed.clear(); render(); });
      tabs.append(invTab, aqTab);
      dialog.appendChild(tabs);
      doc.body.appendChild(dialog);
      return;
    }
    const view = state.sellOpen ? 'inventory' : state.tab;
    if (state.sellOpen) {
      const grid = el('div', { id: 'fishing-inventory-grid', 'aria-label': 'Sell fish inventory' });
      const ul = el('ul', { 'aria-label': 'Fish inventory' });
      orderedFor(view).forEach(f => ul.appendChild(li(tile(f))));
      grid.appendChild(ul);
      dialog.appendChild(grid);
      const sel = selectedFish();
      const n = sel.length;
      const total = sel.reduce((s, f) => s + coinsOf(f), 0);
      const shards = sel.reduce((s, f) => s + shardsOf(f), 0);
      const shown = state.sellPriceOverride !== undefined ? state.sellPriceOverride : total;
      dialog.appendChild(el('output', { 'aria-label': 'Combined sell price for ' + n + ' selected fish: ' + shown + ' dollars and ' + shards + ' shards' }));
      dialog.appendChild(el('p', { 'data-sel-count': '1' }, n + ' fish selected'));
      if (sel.some(f => f.isShiny)) dialog.appendChild(el('p', { role: 'alert' }, 'Warning: shiny fish selected!'));
      const selBtn = 'Sell ' + n + ' selected fish for ' + shown + ' dollars';
      const sellBtn = el('button', { 'aria-label': selBtn }, 'Sell');
      if (n === 0) sellBtn.setAttribute('disabled', '');
      sellBtn.addEventListener('click', () => {
        if (sellBtn.hasAttribute('disabled')) return;
        state.clicks.sell += 1;
        if (state.sellFails || (state.sellFailsOn > 0 && state.clicks.sell >= state.sellFailsOn)) { render(); return; }
        const selNow = selectedFish();
        const sellNow = state.partialSell > 0 ? selNow.slice(0, state.partialSell) : selNow;
        sellNow.forEach(f => { f.isSold = true; });
        state.pressed.clear();
        if (state.sellDomLag) state.domDirty = true; else render();
        if (state.rateLimitNotice) {
          const alert = doc.createElement('p');
          alert.setAttribute('role', 'alert');
          alert.textContent = '2 fish could not be sold. Try again in a minute.';
          (doc.querySelector('[role="dialog"]') || doc.body).appendChild(alert);
        }
      });
      dialog.appendChild(sellBtn);
    } else {
      const tabs = el('div', {});
      const invTab = el('button', { id: 'fishing-inventory-tab', role: 'tab', 'aria-selected': state.tab === 'inventory' ? 'true' : 'false' }, 'Fishes');
      invTab.addEventListener('click', () => { state.tab = 'inventory'; state.pressed.clear(); render(); });
      const aqTab = el('button', { id: 'fishing-aquarium-tab', role: 'tab', 'aria-selected': state.tab === 'aquarium' ? 'true' : 'false' }, 'Aquarium');
      aqTab.addEventListener('click', () => { state.tab = 'aquarium'; state.pressed.clear(); render(); });
      tabs.append(invTab, aqTab);
      dialog.appendChild(tabs);
      const multiBtn = el('button', { 'aria-pressed': state.multi ? 'true' : 'false' }, 'Select multiple');
      multiBtn.addEventListener('click', () => { state.multi = !state.multi; if (!state.multi) state.pressed.clear(); render(); });
      dialog.appendChild(multiBtn);
      const shinyBtn = el('button', { 'aria-pressed': state.shinyOnly ? 'true' : 'false' }, 'Shiny only');
      shinyBtn.addEventListener('click', () => { state.shinyOnly = !state.shinyOnly; state.pressed.clear(); render(); });
      dialog.appendChild(shinyBtn);
      const grid = el('div', { id: 'fishing-inventory-grid', 'aria-labelledby': state.tab === 'aquarium' ? 'fishing-aquarium-tab' : 'fishing-inventory-tab' });
      const ul = el('ul', { 'aria-label': state.tab === 'aquarium' ? 'Aquarium fish' : 'Fish inventory' });
      orderedFor(view).forEach(f => ul.appendChild(li(tile(f))));
      grid.appendChild(ul);
      dialog.appendChild(grid);
      const sel = selectedFish();
      const n = sel.length;
      const moveWord = state.tab === 'aquarium' ? 'Remove' : 'Move';
      const dest = state.tab === 'aquarium' ? ' from aquarium' : ' to aquarium';
      let label = '';
      if (n === 1) label = moveWord + ' ' + displayOf(sel[0]) + dest;
      else label = moveWord + ' ' + n + ' fish' + dest;
      const moveBtn = el('button', { 'aria-label': label }, 'Move');
      if (n === 0) moveBtn.setAttribute('disabled', '');
      moveBtn.addEventListener('click', () => {
        if (moveBtn.hasAttribute('disabled')) return;
        state.clicks.move += 1;
        const selNow = selectedFish();
        const limit = state.partialMove === null ? selNow.length : state.partialMove;
        selNow.slice(0, limit).forEach(f => { f.isInAquarium = state.tab !== 'aquarium'; });
        state.pressed.clear();
        render();
        if (state.rateLimitNotice) {
          const alert = doc.createElement('p');
          alert.setAttribute('role', 'alert');
          alert.textContent = '2 fish could not be moved. Try again in a minute.';
          doc.querySelector('[role="dialog"]').appendChild(alert);
        }
      });
      dialog.appendChild(moveBtn);
    }
    doc.body.appendChild(dialog);
  }
  // Update selection-dependent DOM in place (like the live game, which keeps tile nodes), so a
  // large selection loop is fast and the bridge's captured tile nodes stay connected.
  function syncSelection() {
    if (!doc.querySelector('#fishing-inventory-grid')) return;
    const sel = selectedFish();
    const n = sel.length;
    if (state.sellOpen) {
      const total = sel.reduce((s, f) => s + coinsOf(f), 0);
      const shards = sel.reduce((s, f) => s + shardsOf(f), 0);
      const shown = state.sellPriceOverride !== undefined ? state.sellPriceOverride : total;
      const out = doc.querySelector('output[aria-label^="Combined sell price"]');
      if (out) out.setAttribute('aria-label', 'Combined sell price for ' + n + ' selected fish: ' + shown + ' dollars and ' + shards + ' shards');
      const sellBtn = doc.querySelector('button[aria-label^="Sell "]');
      if (sellBtn) {
        sellBtn.setAttribute('aria-label', 'Sell ' + n + ' selected fish for ' + shown + ' dollars');
        if (n === 0) sellBtn.setAttribute('disabled', ''); else sellBtn.removeAttribute('disabled');
      }
      const cnt = doc.querySelector('[data-sel-count]');
      if (cnt) cnt.textContent = n + ' fish selected';
    } else {
      const moveBtn = doc.querySelector('button[aria-label^="Move "], button[aria-label^="Remove "]');
      if (moveBtn) {
        const moveWord = state.tab === 'aquarium' ? 'Remove' : 'Move';
        const dest = state.tab === 'aquarium' ? ' from aquarium' : ' to aquarium';
        const label = n === 1 ? moveWord + ' ' + displayOf(sel[0]) + dest : moveWord + ' ' + n + ' fish' + dest;
        moveBtn.setAttribute('aria-label', label);
        if (n === 0) moveBtn.setAttribute('disabled', ''); else moveBtn.removeAttribute('disabled');
      }
    }
  }
  function tile(f) {
    // Live tile labels carry the raw fish name (no Shiny/Golden prefix), even for shiny fish.
    const btn = el('button', { 'aria-label': 'Select ' + f.name, 'aria-pressed': state.pressed.has(String(f.id)) ? 'true' : 'false' }, '');
    const key = String(f.id);
    state.tileEls.set(key, btn);
    btn.addEventListener('click', () => {
      state.clicks.tile += 1;
      if (state.sellOpen || state.multi) {
        if (state.pressed.has(key)) state.pressed.delete(key); else state.pressed.add(key);
        btn.setAttribute('aria-pressed', state.pressed.has(key) ? 'true' : 'false');
      } else {
        for (const oldId of state.pressed) {
          const oldBtn = state.tileEls.get(oldId);
          if (oldBtn) oldBtn.setAttribute('aria-pressed', 'false');
        }
        state.pressed = new Set([key]);
        btn.setAttribute('aria-pressed', 'true');
      }
      syncSelection();
    });
    return btn;
  }
  function li(child) {
    const node = doc.createElement('li');
    node.appendChild(child);
    return node;
  }
  function el(tag, attrs, text) {
    const node = doc.createElement(tag);
    Object.keys(attrs || {}).forEach(k => node.setAttribute(k, attrs[k]));
    if (text) node.textContent = text;
    return node;
  }

  render();
  const io = {
    doc: doc, win: win, inventory: Inv, ledger: LEDGER,
    read: () => ({ ok: true, scope: 'u1', fish: state.fish.map(f => Object.assign({}, f)), skipped: 0, truncated: 0 }),
    visible: () => true,
    sleep: async () => {},
    timeouts: { openMs: 0, settleMs: 1, pollMs: 50, sellMs: 100 },
    typed: () => {
      state.clicks.typed += 1;
      if (state.onTyped) state.onTyped();
    }
  };
  return {
    dom, win, doc, state, io,
    orderedFor,
    find: () => Bridge.findGameInventory(doc, () => true),
    // Let a lagging grid re-render (state.sellDomLag holds the tiles back until this is called).
    flushDom: () => { if (state.domDirty) { state.domDirty = false; render(); } },
    openNormal: () => { state.open = true; state.sellOpen = false; state.tab = 'inventory'; state.pressed.clear(); render(); },
    element: selector => doc.querySelector(selector)
  };
}

test('displayName mirrors the game labels, including the shiny and golden prefixes', () => {
  assert.equal(Bridge.displayName('Tuna', false), 'Tuna');
  assert.equal(Bridge.displayName('Tuna', true), 'Shiny Tuna');
  assert.equal(Bridge.displayName('Pharooh Cuddlefish', false), 'Pharaoh Cuttlefish');
  assert.equal(Bridge.displayName('Pharooh Cuddlefish', true), 'Shiny Pharaoh Cuttlefish');
  assert.equal(Bridge.displayName('Pink Canny', true), 'Golden Canny');
  assert.equal(Bridge.displayName('Pink Canny', false), 'Pink Canny');
  assert.equal(Bridge.displayName("Marlin's Boot", true), "Golden Marlin's Boot");
  assert.equal(Bridge.displayName('Lofee Bean Can', true), 'Golden Lofee Bean Can');
});

test('readSortPrefs follows the game md() recovery: mode date default, direction default per mode', () => {
  assert.deepEqual(Bridge.readSortPrefs({}, Inv), { mode: 'date', direction: 'desc' });
  const w = (mode, dir) => ({ localStorage: { getItem: k => (k.indexOf('Mode') >= 0 ? mode : dir) } });
  assert.deepEqual(Bridge.readSortPrefs(w('money', 'asc'), Inv), { mode: 'money', direction: 'asc' });
  assert.deepEqual(Bridge.readSortPrefs(w('alphabetical', null), Inv), { mode: 'alphabetical', direction: 'asc' });
  assert.deepEqual(Bridge.readSortPrefs(w('bogus', 'asc'), Inv), { mode: 'date', direction: 'asc' });
  assert.deepEqual(Bridge.readSortPrefs(w(null, 'bogus'), Inv), { mode: 'date', direction: 'desc' });
  const throwing = { get localStorage() { throw new Error('denied'); } };
  assert.deepEqual(Bridge.readSortPrefs(throwing, Inv), { mode: 'date', direction: 'desc' });
});

test('findGameInventory reads the normal grid, sell grid and tile labels', () => {
  const g = makeGame({ open: true, fish: [mkFish('1', 'Tuna', 3), mkFish('2', 'Sardine', 2, { shiny: true })], mode: 'date', dir: 'desc' });
  const dom = g.find();
  assert.equal(dom.mode, 'normal');
  assert.equal(dom.view, 'inventory');
  assert.equal(dom.tiles.length, 2);
  assert.equal(dom.tiles[0].name, 'Sardine');
  assert.equal(dom.tiles[1].name, 'Tuna');
  assert.ok(dom.multiSelect && dom.shinyOnly && dom.closeButton);
  assert.ok(dom.tabs.inventory && dom.tabs.aquarium);
  g.state.sellOpen = true; g.state.open = true;
  const g2 = makeGame({ sellOpen: true, fish: [mkFish('1', 'Tuna', 3)] });
  const sellDom = g2.find();
  assert.equal(sellDom.mode, 'sell');
  const g3 = makeGame({ open: false, fish: [] });
  assert.equal(g3.find(), null);
});

test('sell requires the sell screen and never sends the I key', async () => {
  const g = makeGame({ open: false, fish: [mkFish('1', 'Tuna', 3)] });
  const res = await Bridge.apply({ kind: 'sell', ids: ['1'] }, g.io);
  assert.equal(res.status, 'aborted');
  assert.equal(res.code, 'sell-screen-closed');
  assert.equal(g.state.clicks.typed, 0);
  assert.equal(g.state.clicks.tile, 0);
  assert.equal(g.state.clicks.sell, 0);
  // Normal inventory open (not the sell screen) is also refused.
  g.openNormal();
  const res2 = await Bridge.apply({ kind: 'sell', ids: ['1'] }, g.io);
  assert.equal(res2.code, 'sell-screen-closed');
  assert.equal(g.state.clicks.typed, 0);
});

test('sell success: selects only targets, checks price, clicks once, verifies isSold', async () => {
  const f1 = mkFish('1', 'Tuna', 3); // 50*0.8+... weight 3 of 2..10: progress .125 -> round(50*.8875)=44
  const f2 = mkFish('2', 'Sardine', 2); // 100*(0.8+0.7*.25)=97.5 -> round 98
  const f3 = mkFish('3', 'Tuna', 9);
  const g = makeGame({ sellOpen: true, fish: [f1, f2, f3], mode: 'date', dir: 'desc' });
  const expected = Inv.goldOf(LEDGER.speciesInfo('Tuna'), 3, false) + Inv.goldOf(LEDGER.speciesInfo('Sardine'), 2, false);
  const res = await Bridge.apply({ kind: 'sell', ids: ['1', '2'] }, g.io);
  assert.equal(res.status, 'done', res.message);
  assert.equal(res.code, 'done');
  assert.deepEqual(res.doneIds, ['1', '2']);
  assert.deepEqual(res.failedIds, []);
  assert.equal(res.opened, false);
  assert.equal(g.state.clicks.sell, 1, 'the sell button is clicked exactly once');
  assert.equal(g.state.clicks.tile, 2, 'only the two targets are clicked');
  assert.equal(g.state.clicks.close, 0, 'the sell screen stays open');
  assert.equal(g.state.fish.find(f => f.id === '1').isSold, true);
  assert.equal(g.state.fish.find(f => f.id === '2').isSold, true);
  assert.equal(g.state.fish.find(f => f.id === '3').isSold, false);
  assert.ok(g.doc.querySelector('#fishing-inventory-grid'), 'the sell screen is still present');
  assert.match(res.message, new RegExp('Sold 2 fish for ' + expected + ' dollars'));
  // Shiny fish are sold when explicitly requested (the panel review requires the extra tick).
  const gs = makeGame({ sellOpen: true, fish: [mkFish('9', 'Sardine', 5, { shiny: true })], mode: 'date', dir: 'desc' });
  const rs = await Bridge.apply({ kind: 'sell', ids: ['9'] }, gs.io);
  assert.equal(rs.status, 'done', rs.message);
  assert.equal(gs.state.fish[0].isSold, true);
});

test('price mismatch stops before Sell and clears the selection', async () => {
  const g = makeGame({ sellOpen: true, fish: [mkFish('1', 'Tuna', 3), mkFish('2', 'Tuna', 3)], mode: 'date', dir: 'desc', sellPriceOverride: 999999 });
  const res = await Bridge.apply({ kind: 'sell', ids: ['1', '2'] }, g.io);
  assert.equal(res.status, 'failed');
  assert.equal(res.code, 'price-mismatch');
  assert.equal(g.state.clicks.sell, 0);
  assert.equal(g.state.pressed.size, 0, 'selected tiles were clicked again to undo');
});

test('a player-opened Town Almanac on another page is switched by its real tab and never closed', async () => {
  const g = makeGame({ open: true, overview: true, fish: [mkFish('1', 'Tuna', 3)], mode: 'date', dir: 'desc' });
  assert.equal(g.find(), null, 'no grid is visible on the overview page');
  const res = await Bridge.apply({ kind: 'move-in', ids: ['1'] }, g.io);
  assert.equal(res.status, 'done', res.message);
  assert.equal(res.opened, false, 'AutoFish only switched tabs in the player dialog');
  assert.equal(g.state.clicks.typed, 0, 'the hotkey toggles the dialog and must not be sent');
  assert.equal(g.state.clicks.close, 0, 'the player-opened dialog stays open');
  assert.equal(g.state.open, true);
  const dom = g.find();
  assert.ok(dom && dom.view === 'inventory');
  assert.equal(g.state.fish[0].isInAquarium, true);
});

test('list mismatch stops before any click when the tiles differ from the predicted order', async () => {
  const f1 = mkFish('1', 'Tuna', 3);
  const f2 = mkFish('2', 'Sardine', 2);
  // A relabelled tile: the game list no longer matches gameOrder by aria-label.
  const g = makeGame({ open: true, fish: [f1, f2], mode: 'date', dir: 'desc' });
  const tiles = g.doc.querySelectorAll('#fishing-inventory-grid ul > li > button');
  assert.equal(tiles.length, 2);
  tiles[0].setAttribute('aria-label', 'Select Wrong Fish');
  const res = await Bridge.apply({ kind: 'move-in', ids: ['1'] }, g.io);
  assert.equal(res.status, 'failed');
  assert.equal(res.code, 'list-mismatch');
  assert.equal(g.state.clicks.tile, 0);
  assert.equal(g.state.clicks.move, 0);
  // A shorter list (game filter active) fails the same way: Shiny only hides the Tuna? Here no
  // shiny exists, so the fixture list is empty and the count check rejects it.
  const g2 = makeGame({ open: true, fish: [f1, f2], mode: 'date', dir: 'desc' });
  const shinyBtn = Array.from(g2.doc.querySelectorAll('button')).find(b => (b.textContent || '').trim() === 'Shiny only');
  shinyBtn.click();
  const res2 = await Bridge.apply({ kind: 'move-in', ids: ['1'] }, g2.io);
  assert.equal(res2.code, 'list-mismatch');
  assert.equal(g2.state.clicks.tile, 0);
});

test('unexpected selection refuses to add to a selection the player already has', async () => {
  const g = makeGame({ open: true, fish: [mkFish('1', 'Tuna', 3), mkFish('2', 'Sardine', 2)], mode: 'date', dir: 'desc' });
  // The player clicked the second tile (id 1, newest first): a selection AutoFish did not make.
  const tiles = g.doc.querySelectorAll('#fishing-inventory-grid ul > li > button');
  tiles[1].click();
  assert.equal(g.state.pressed.size, 1);
  const res = await Bridge.apply({ kind: 'move-in', ids: ['1'] }, g.io);
  assert.equal(res.status, 'failed');
  assert.equal(res.code, 'unexpected-selection');
  assert.equal(g.state.clicks.move, 0);
});

test('single move in an already open grid uses the display-name button and leaves the grid open', async () => {
  const f1 = mkFish('1', 'Pharooh Cuddlefish', 3);
  const f2 = mkFish('2', 'Tuna', 9);
  const g = makeGame({ open: true, fish: [f1, f2], mode: 'date', dir: 'desc' });
  const res = await Bridge.apply({ kind: 'move-in', ids: ['1'] }, g.io);
  assert.equal(res.status, 'done', res.message);
  assert.deepEqual(res.doneIds, ['1']);
  assert.equal(res.opened, false);
  assert.equal(g.state.fish.find(f => f.id === '1').isInAquarium, true);
  assert.equal(g.state.fish.find(f => f.id === '2').isInAquarium, false);
  assert.equal(g.state.clicks.move, 1);
  assert.equal(g.state.clicks.tile, 1);
  assert.equal(g.state.clicks.close, 0, 'a grid the player opened is never closed');
  assert.ok(g.find(), 'grid still open');
  // The move-back path targets the aquarium tab and the Remove button.
  const gb = makeGame({ open: true, fish: [mkFish('5', 'Tuna', 3, { aquarium: true }), mkFish('6', 'Sardine', 2)], mode: 'date', dir: 'desc' });
  gb.state.tab = 'inventory';
  gb.openNormal();
  const rb = await Bridge.apply({ kind: 'move-back', ids: ['5'] }, gb.io);
  assert.equal(rb.status, 'done', rb.message);
  assert.equal(gb.state.fish.find(f => f.id === '5').isInAquarium, false);
});

test('move opens the normal inventory when absent and closes it again only when AutoFish opened it', async () => {
  const f1 = mkFish('1', 'Sardine', 2);
  const g = makeGame({ open: false, fish: [f1], mode: 'date', dir: 'desc' });
  g.state.onTyped = () => { g.state.open = true; g.state.sellOpen = false; g.state.tab = 'inventory'; g.state.pressed.clear(); g.openNormal(); };
  const res = await Bridge.apply({ kind: 'move-in', ids: ['1'] }, g.io);
  assert.equal(res.status, 'done', res.message);
  assert.equal(res.opened, true);
  assert.equal(g.state.clicks.typed, 1, 'the I key was sent once');
  assert.equal(g.state.fish[0].isInAquarium, true);
  assert.ok(!g.doc.querySelector('#fishing-inventory-grid'), 'AutoFish closed the grid it opened');
});

test('multiple move uses Select multiple, and a partial/rate-limited move reports verified counts', async () => {
  const f1 = mkFish('1', 'Sardine', 2);
  const f2 = mkFish('2', 'Tuna', 3);
  const g = makeGame({ open: true, fish: [f1, f2], mode: 'date', dir: 'desc', partialMove: 1, rateLimitNotice: true });
  const res = await Bridge.apply({ kind: 'move-in', ids: ['1', '2'] }, g.io);
  assert.equal(res.status, 'partial', res.message);
  assert.equal(res.code, 'partial');
  assert.equal(res.doneIds.length, 1);
  assert.equal(res.failedIds.length, 1);
  assert.equal(res.rateLimited, true);
  assert.match(res.message, /Moved 1 of 2 fish/);
  assert.equal(g.state.clicks.move, 1);
  // Full two-fish move: Select multiple was pressed, both targets selected, both verified.
  const g2 = makeGame({ open: true, fish: [mkFish('1', 'Sardine', 2), mkFish('2', 'Tuna', 3)], mode: 'date', dir: 'desc' });
  const r2 = await Bridge.apply({ kind: 'move-in', ids: ['1', '2'] }, g2.io);
  assert.equal(r2.status, 'done', r2.message);
  assert.equal(r2.doneIds.length, 2);
  assert.equal(g2.state.multi, true);
  assert.equal(g2.state.clicks.move, 1);
  assert.equal(g2.state.fish.every(f => f.isInAquarium), true);
});

test('precondition aborts: hidden tab, typing focus, sell-screen-open, wrong side, unknown value', async () => {
  const f1 = mkFish('1', 'Tuna', 3);
  const g = makeGame({ open: true, fish: [f1], mode: 'date', dir: 'desc' });
  const hidden = await Bridge.apply({ kind: 'move-in', ids: ['1'] }, Object.assign({}, g.io, { hidden: true }));
  assert.equal(hidden.code, 'hidden-tab');
  const typing = await Bridge.apply({ kind: 'move-in', ids: ['1'] }, Object.assign({}, g.io, { typingFocus: () => true }));
  assert.equal(typing.code, 'typing-focus');
  assert.equal(g.state.clicks.tile + g.state.clicks.move, 0);
  const sold = makeGame({ open: true, fish: [mkFish('1', 'Tuna', 3, { sold: true })], mode: 'date', dir: 'desc' });
  assert.equal((await Bridge.apply({ kind: 'move-in', ids: ['1'] }, sold.io)).code, 'target-sold');
  const wrong = makeGame({ open: true, fish: [mkFish('1', 'Tuna', 3, { aquarium: true })], mode: 'date', dir: 'desc' });
  assert.equal((await Bridge.apply({ kind: 'move-in', ids: ['1'] }, wrong.io)).code, 'wrong-side');
  const unknown = makeGame({ sellOpen: true, fish: [mkFish('1', 'Mystery Fish', 3)], mode: 'date', dir: 'desc' });
  const ru = await Bridge.apply({ kind: 'sell', ids: ['1'] }, unknown.io);
  assert.equal(ru.code, 'unknown-value');
  assert.equal(unknown.state.clicks.sell, 0);
  // A move while the sell screen is open aborts without touching anything.
  const sell = makeGame({ sellOpen: true, fish: [mkFish('1', 'Tuna', 3)], mode: 'date', dir: 'desc' });
  const rs = await Bridge.apply({ kind: 'move-in', ids: ['1'] }, sell.io);
  assert.equal(rs.code, 'sell-screen-open');
  assert.equal(sell.state.clicks.move + sell.state.clicks.tile, 0);
  // Unknown target and empty jobs fail closed.
  assert.equal((await Bridge.apply({ kind: 'move-in', ids: ['nope'] }, g.io)).code, 'unknown-target');
  assert.equal((await Bridge.apply({ kind: 'move-in', ids: [] }, g.io)).code, 'bad-job');
  assert.equal((await Bridge.apply({ kind: 'zap', ids: ['1'] }, g.io)).code, 'bad-job');
});

test('batched sell splits over 500 fish into sequential verified batches and stops at the first failure', async () => {
  const fish = [];
  for (let i = 0; i < 1200; i++) fish.push(mkFish('f' + i, 'Sardine', 2));
  const ids = fish.map(f => f.id);
  const one = Inv.goldOf(LEDGER.speciesInfo('Sardine'), 2, false);
  const g = makeGame({ sellOpen: true, fish, mode: 'date', dir: 'desc' });
  // apply() itself still keeps its one-job cap; the batched runner splits before calling it.
  const over = await Bridge.apply({ kind: 'sell', ids }, g.io);
  assert.equal(over.code, 'bad-job');
  const res = await Bridge.applyBatched({ kind: 'sell', ids }, g.io);
  assert.equal(res.status, 'done', res.message);
  assert.equal(res.code, 'done');
  assert.equal(res.doneIds.length, 1200);
  assert.equal(res.failedIds.length, 0);
  assert.equal(res.batchCount, 3);
  assert.equal(res.batchesDone, 3);
  assert.equal(res.coins, 1200 * one);
  assert.match(res.message, new RegExp('Sold 1200 fish for ' + (1200 * one) + ' dollars'));
  assert.equal(g.state.clicks.sell, 3, 'one sell click per batch');
  assert.equal(g.state.fish.every(f => f.isSold), true);
  assert.equal(g.state.pressed.size, 0);
  // First batch verifies done, second batch fails: stop, report done 500 and the other 700 as failed.
  const fish2 = [];
  for (let i = 0; i < 1200; i++) fish2.push(mkFish('g' + i, 'Sardine', 2));
  const g2 = makeGame({ sellOpen: true, fish: fish2, mode: 'date', dir: 'desc', sellFailsOn: 2 });
  const res2 = await Bridge.applyBatched({ kind: 'sell', ids: fish2.map(f => f.id) }, g2.io);
  assert.equal(res2.status, 'partial', res2.message);
  assert.equal(res2.doneIds.length, 500);
  assert.equal(res2.failedIds.length, 700);
  assert.equal(res2.batchesDone, 1);
  assert.equal(res2.batchCount, 3);
  assert.equal(res2.lastErrorCode, 'failed');
  assert.equal(g2.state.clicks.sell, 2, 'the third batch is never attempted');
  assert.equal(g2.state.fish.filter(f => f.isSold).length, 500);
  // Small jobs pass straight through apply(); malformed batched jobs fail closed.
  const g3 = makeGame({ sellOpen: true, fish: [mkFish('1', 'Tuna', 3)], mode: 'date', dir: 'desc' });
  const small = await Bridge.applyBatched({ kind: 'sell', ids: ['1'] }, g3.io);
  assert.equal(small.status, 'done');
  assert.equal(g3.state.clicks.sell, 1);
  assert.equal((await Bridge.applyBatched({ kind: 'sell', ids: [] }, g3.io)).code, 'bad-job');
  assert.equal((await Bridge.applyBatched({ kind: 'sell', ids: ['1', '1'] }, g3.io)).code, 'bad-job');
  assert.equal((await Bridge.applyBatched({ kind: 'zap', ids: ['1'] }, g3.io)).code, 'bad-job');
});

test('a list that lags behind the cache after a sale is waited for, not reported as a mismatch', async () => {
  const g = makeGame({ sellOpen: true, fish: [mkFish('1', 'Sardine', 2), mkFish('2', 'Sardine', 3)], mode: 'date', dir: 'desc', sellDomLag: true });
  let sleeps = 0;
  let flushAt = 0;
  const io = Object.assign({}, g.io, {
    sleep: async () => {
      sleeps += 1;
      if (flushAt && sleeps >= flushAt) { flushAt = 0; g.flushDom(); }
    },
    timeouts: { openMs: 0, settleMs: 1, pollMs: 10, sellMs: 100 }
  });
  const r1 = await Bridge.apply({ kind: 'sell', ids: ['1'] }, io);
  assert.equal(r1.status, 'done', r1.message);
  // The cache already says sold, but the game's tiles still include the sold fish until the grid re-renders.
  assert.equal(g.find().tiles.length, 2, 'the tile list lags behind the cache');
  flushAt = sleeps + 2; // the grid catches up during the next job's bounded wait
  const r2 = await Bridge.apply({ kind: 'sell', ids: ['2'] }, io);
  assert.equal(r2.status, 'done', r2.message);
  assert.equal(g.state.clicks.sell, 2);
  assert.equal(g.state.fish.every(f => f.isSold), true);
});

test('a partial sell reports coins only for the fish that actually sold', async () => {
  const g = makeGame({ sellOpen: true, fish: [mkFish('1', 'Sardine', 2), mkFish('2', 'Sardine', 3)], partialSell: 1, mode: 'date', dir: 'desc' });
  const res = await Bridge.apply({ kind: 'sell', ids: ['1', '2'] }, g.io);
  assert.equal(res.status, 'partial', res.message);
  assert.equal(res.code, 'partial');
  assert.equal(res.doneIds.length, 1);
  assert.equal(res.failedIds.length, 1);
  assert.equal(res.coins, Inv.goldOf(LEDGER.speciesInfo('Sardine'), 2, false), 'coins cover only the sold fish');
  assert.equal(res.lastErrorCode, 'partial');
  assert.equal(res.rateLimited, false);
});

test('a batched sell stops when the first batch is only partly sold and keeps the real cause', async () => {
  const fish = [];
  for (let i = 0; i < 600; i++) fish.push(mkFish('p' + i, 'Sardine', 2));
  const one = Inv.goldOf(LEDGER.speciesInfo('Sardine'), 2, false);
  const g = makeGame({ sellOpen: true, fish, mode: 'date', dir: 'desc', partialSell: 300, rateLimitNotice: true });
  const res = await Bridge.applyBatched({ kind: 'sell', ids: fish.map(f => f.id) }, g.io);
  assert.equal(res.status, 'partial', res.message);
  assert.equal(res.code, 'partial');
  assert.equal(res.doneIds.length, 300);
  assert.equal(res.failedIds.length, 300);
  assert.equal(res.batchCount, 2);
  assert.equal(res.batchesDone, 0, 'no batch finished in full');
  assert.equal(res.coins, 300 * one, 'coins count only sold fish');
  assert.equal(res.rateLimited, true);
  assert.equal(res.lastErrorCode, 'rate-limited');
  assert.equal(g.state.clicks.sell, 1, 'the second batch is never attempted');
  assert.equal(Bridge.BATCH_STOP_COPY['rate-limited'], 'The game asked to try again in a minute.');
  assert.ok(Bridge.BATCH_STOP_COPY['list-mismatch']);
});

test('batched sell reports progress and stops before the next batch when cancelled', async () => {
  const fish = [];
  for (let i = 0; i < 501; i++) fish.push(mkFish('c' + i, 'Sardine', 2));
  const one = Inv.goldOf(LEDGER.speciesInfo('Sardine'), 2, false);
  const g = makeGame({ sellOpen: true, fish, mode: 'date', dir: 'desc' });
  const events = [];
  let cancelNext = false;
  const io = Object.assign({}, g.io, {
    shouldCancel: () => cancelNext,
    onProgress: (p) => { events.push(Object.assign({}, p)); if (p.batchIndex === 1) cancelNext = true; }
  });
  const res = await Bridge.applyBatched({ kind: 'sell', ids: fish.map(f => f.id) }, io);
  assert.equal(res.status, 'partial', res.message);
  assert.equal(res.code, 'partial');
  assert.equal(res.lastErrorCode, 'cancelled');
  assert.equal(res.doneIds.length, 500);
  assert.equal(res.failedIds.length, 1);
  assert.equal(res.batchesDone, 1);
  assert.equal(res.batchCount, 2);
  assert.equal(res.coins, 500 * one);
  assert.match(res.message, /Sold 500 of 501 fish/);
  assert.equal(g.state.clicks.sell, 1, 'the cancelled batch never runs');
  assert.equal(g.state.fish.filter(f => f.isSold).length, 500);
  assert.equal(events.length, 2);
  assert.deepEqual([events[0].kind, events[0].batchIndex, events[0].batchCount, events[0].batchesDone, events[0].done, events[0].total], ['sell', 0, 2, 0, 0, 501]);
  assert.deepEqual([events[1].batchIndex, events[1].batchCount, events[1].batchesDone, events[1].done, events[1].total, events[1].coins], [1, 2, 1, 500, 501, 500 * one]);
  assert.equal(Bridge.ABORT_COPY['cancelled'], 'Cancelled. No fish were changed.');
  assert.equal(Bridge.BATCH_STOP_COPY['cancelled'], 'You cancelled the rest.');
  // A cancel requested before the first batch stops the run with nothing done.
  const fish2 = [];
  for (let i = 0; i < 501; i++) fish2.push(mkFish('d' + i, 'Sardine', 2));
  const g2 = makeGame({ sellOpen: true, fish: fish2, mode: 'date', dir: 'desc' });
  const progress2 = [];
  const r2 = await Bridge.applyBatched({ kind: 'sell', ids: fish2.map(f => f.id) }, Object.assign({}, g2.io, { shouldCancel: () => true, onProgress: (p) => progress2.push(p) }));
  assert.equal(r2.status, 'aborted', r2.message);
  assert.equal(r2.code, 'cancelled');
  assert.equal(r2.lastErrorCode, 'cancelled');
  assert.equal(r2.doneIds.length, 0);
  assert.equal(r2.failedIds.length, 501);
  assert.equal(r2.batchesDone, 0);
  assert.equal(r2.coins, 0);
  assert.equal(r2.message, 'Cancelled. No fish were changed.');
  assert.equal(g2.state.clicks.sell, 0);
  assert.equal(g2.state.clicks.tile, 0);
  assert.equal(progress2.length, 1, 'only the starting progress event is sent');
});

test('batched move reports progress and cancels between batches', async () => {
  const fish = [];
  for (let i = 0; i < 501; i++) fish.push(mkFish('m' + i, 'Sardine', 2));
  const g = makeGame({ open: true, fish, mode: 'date', dir: 'desc' });
  const events = [];
  let cancelNext = false;
  const io = Object.assign({}, g.io, {
    shouldCancel: () => cancelNext,
    onProgress: (p) => { events.push(Object.assign({}, p)); if (p.kind === 'move-in' && p.batchIndex === 1) cancelNext = true; }
  });
  const res = await Bridge.applyBatched({ kind: 'move-in', ids: fish.map(f => f.id) }, io);
  assert.equal(res.status, 'partial', res.message);
  assert.equal(res.code, 'partial');
  assert.equal(res.lastErrorCode, 'cancelled');
  assert.equal(res.doneIds.length, 500);
  assert.equal(res.failedIds.length, 1);
  assert.equal(res.batchesDone, 1);
  assert.equal(res.batchCount, 2);
  assert.match(res.message, /Moved 500 of 501 fish/);
  assert.equal(g.state.clicks.move, 1, 'the cancelled batch never runs');
  assert.equal(g.state.fish.filter(f => f.isInAquarium).length, 500);
  assert.equal(events.length, 2);
  assert.equal(events[1].kind, 'move-in');
  assert.equal(events[1].done, 500);
  assert.equal(events[1].total, 501);
  assert.equal(events[1].batchesDone, 1);
});

test('sell failure leaves nothing sold and reports failed without a retry', async () => {
  const g = makeGame({ sellOpen: true, fish: [mkFish('1', 'Tuna', 3)], mode: 'date', dir: 'desc', sellFails: true });
  const res = await Bridge.apply({ kind: 'sell', ids: ['1'] }, Object.assign({}, g.io, { timeouts: { sellMs: 100, pollMs: 50, openMs: 0, settleMs: 1 } }));
  assert.equal(res.status, 'failed');
  assert.equal(res.code, 'failed');
  assert.equal(res.message, 'The sale did not complete. No fish were marked sold.');
  assert.equal(g.state.clicks.sell, 1, 'never retried');
  assert.equal(g.state.fish[0].isSold, false);
});

test('source guard: no network, token or storage writes in the bridge module', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'game-inventory-bridge.js'), 'utf8');
  for (const bad of ['fetch(', 'XMLHttpRequest', 'accessToken', 'Authorization', 'setItem(', 'removeItem(', 'document.cookie']) {
    assert.ok(!src.includes(bad), 'must not contain ' + bad);
  }
});
