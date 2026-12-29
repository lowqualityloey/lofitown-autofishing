'use strict';

/**
 * Headless render harness for the real panel.
 *
 * jsdom and fake-indexeddb are test-only dependencies: this repository has no DOM in its runtime
 * or in its other tests. The panel builds a closed shadow root, so the harness opens it in this
 * process only (production still gets `mode: 'closed'`). Everything else executes the shipped
 * panel code: mount(), build(), render(), the event listeners and the same IndexedDB trophy store.
 */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');
const { JSDOM, VirtualConsole } = require('jsdom');
const fakeIdb = require('fake-indexeddb');

const PANEL = fs.readFileSync(path.join(__dirname, '..', 'panel.js'), 'utf8');
const Session = require('../session.js');
const Layout = require('../layout.js');
const Ledger = require('../src/ledger.js');
const Missions = require('../src/missions.js');
const Timing = require('../src/timing.js');
const Receipt = require('../src/receipt.js');
const DetectorHealth = require('../src/detector-health.js');
const Diagnostics = require('../src/diagnostics.js');
const Vision = require('../src/vision.js');
const InventorySheet = require('../src/inventory-sheet.js');
const Presence = require('../src/presence.js');

const TROPHY_DB = 'autofish:trophies:v1';
const THUMB_W = 46;
const THUMB_H = 52;
const LIGHTBOX_W = 400;
const LIGHTBOX_H = 700;
const TROPHY_CAP = Number((PANEL.match(/var TROPHY_CAP = (\d+);/) || [])[1]);
assert.ok(Number.isFinite(TROPHY_CAP) && TROPHY_CAP > 0, 'panel.js declares TROPHY_CAP');

function tick(ms = 0) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(check, label, timeout = 2000) {
  const start = performance.now();
  let last;
  while (performance.now() - start < timeout) {
    try {
      last = await check();
      if (last) return last;
    } catch (e) {
      last = e;
    }
    await tick(10);
  }
  throw new Error('timed out waiting for ' + label + (last instanceof Error ? ': ' + last.message : ''));
}

function makeFish() {
  const status = {
    running: false,
    paused: false,
    stalled: false,
    needsSeat: false,
    giftOpen: false,
    resultMissing: false,
    playerBlocked: false,
    profileOpen: false,
    catchCount: 0,
    stats: { bubbles: 0, dials: 0, casts: 0, catches: 0, errors: 0 },
    accuracy: { pct: 0 },
    sinceBubbleMs: null,
    sinceDialMs: null,
  };
  return {
    version: '3.9.82',
    status: () => Object.assign({}, status),
    log: () => null,
    logProfile: () => 'default',
    logProfiles: () => ['default'],
    perf: () => null,
    doctor: () => null,
    accuracy: () => null,
    exportRun: () => null,
    exportDiag: () => null,
    exportMissions: () => null,
    exportClaimState: () => null,
    pressElement: null,
    start() {},
    stop() {},
    pause() {},
    resume() {},
    tune() {},
    holdCasts() {},
    calibrate() {},
    setProfile() {},
    onCatch: null,
    onTrophy: null,
  };
}

async function seedTrophies(window, records) {
  const factory = new fakeIdb.IDBFactory();
  window.indexedDB = factory;
  window.IDBKeyRange = fakeIdb.IDBKeyRange;
  const db = await new Promise((resolve, reject) => {
    const req = factory.open(TROPHY_DB, 1);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore('cards', { keyPath: 'id' });
      store.createIndex('at', 'at', { unique: false });
      store.createIndex('profile', 'profile', { unique: false });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  await new Promise((resolve, reject) => {
    const tx = db.transaction('cards', 'readwrite');
    const store = tx.objectStore('cards');
    records.forEach((rec) => store.put(rec));
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  db.close();
}

async function readTrophyStores(window) {
  const db = await new Promise((resolve, reject) => {
    const req = window.indexedDB.open(TROPHY_DB);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const names = Array.from(db.objectStoreNames);
  const stores = {};
  await new Promise((resolve, reject) => {
    const tx = db.transaction(names, 'readonly');
    names.forEach((name) => {
      const req = tx.objectStore(name).getAll();
      req.onsuccess = () => { stores[name] = req.result; };
    });
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  db.close();
  return stores;
}

function trophyTab(h, prefix) {
  return Array.from(h.root.querySelectorAll('.trophy-tab')).find((b) => b.textContent.indexOf(prefix) === 0);
}

async function mountPanel(options = {}) {
  const virtualConsole = new VirtualConsole();
  virtualConsole.forwardTo(console, { omitJSDOMErrors: !!options.quiet });
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
    url: 'https://app.lofi.town/',
    pretendToBeVisual: true,
    runScripts: 'outside-only',
    virtualConsole,
  });
  const window = dom.window;
  let panel;
  let host;
  let root;
  try {
    Object.defineProperty(window, 'innerWidth', { value: options.width || LIGHTBOX_W, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: options.height || LIGHTBOX_H, configurable: true });
    if (options.manualRaf) {
      // Capture animation-frame callbacks so a test can control when the boot frame runs.
      window.__rafQueue = [];
      window.requestAnimationFrame = (cb) => { window.__rafQueue.push(cb); return window.__rafQueue.length; };
      window.cancelAnimationFrame = (id) => { window.__rafQueue[id - 1] = null; };
    }

    window.alert = () => {};
    window.confirm = () => false;
    window.open = () => null;
    window.fetch = async () => ({ ok: false, json: async () => ({}), text: async () => '' });
    window.matchMedia = () => ({
      matches: false,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
    });
    window.URL.createObjectURL = () => 'blob:harness-card';
    window.URL.revokeObjectURL = () => {};
    window.AutoFishSession = Session;
    window.AutoFishLayout = Layout;
    window.AutoFishLedger = Ledger;
    window.AutoFishMissions = Missions;
    window.AutoFishTiming = Timing;
    window.AutoFishReceipt = Receipt;
    window.AutoFishPresence = Presence;
    if (!options.noInventorySheet) window.AutoFishInventorySheet = InventorySheet;
    window.__fish = makeFish();
    if (options.playerPos !== undefined) window.__fish.playerPos = options.playerPos;
    if (options.log) window.__fish.log = options.log;
    if (options.logProfile) window.__fish.logProfile = options.logProfile;
    if (options.logProfiles) window.__fish.logProfiles = options.logProfiles;
    if (options.detectorHealth) window.__fish.detectorHealth = options.detectorHealth;
    if (options.receipts) {
      window.localStorage.setItem(Receipt.keyFor('default'), JSON.stringify(options.receipts));
    }
    if (options.receiptRaw != null) {
      window.localStorage.setItem(Receipt.keyFor('default'), String(options.receiptRaw));
    }

    // The production root is closed.  jsdom's shadow roots are only reachable through the host
    // when open, so this one test-only override opens it; panel code receives the same object.
    const attachShadow = window.Element.prototype.attachShadow;
    window.Element.prototype.attachShadow = function (init) {
      return attachShadow.call(this, Object.assign({}, init, { mode: 'open' }));
    };

    await seedTrophies(window, options.trophies || []);

    window.eval(PANEL);
    panel = await waitFor(() => window.__panel, 'the panel API');
    if (panel.mountError) throw new Error('panel mount failed: ' + panel.mountError);
    host = await waitFor(() => window.document.getElementById('autofish-panel'), 'the panel host');
    root = host.shadowRoot;
    assert.ok(root, 'the harness can inspect the shadow root');
    await tick(20);
  } catch (e) {
    try { if (window.__panel && typeof window.__panel.unmount === 'function') window.__panel.unmount(); } catch (ignored) {}
    try { dom.window.close(); } catch (ignored) {}
    throw e;
  }
  return { dom, window, panel, host, root };
}

function summaryOf(book) {
  const now = Date.now();
  return Object.assign(Ledger.logSummary(book, now), {
    worklist: Ledger.unknownWorklist(book),
    completion: Ledger.speciesCompletion(book),
  });
}

function bookOf(entries) {
  const book = Ledger.emptyLog(Date.now());
  for (const e of entries) {
    Ledger.addToLog(book, Ledger.describeCatch({ species: e.species, rarity: e.rarity || '', weight: e.weight || '', value: '' }), e.at);
  }
  return book;
}

function closePanel(h) {
  try { h.window.__panel.unmount(); } catch (e) {}
  try { h.dom.window.close(); } catch (e) {}
}

function cssRules(root) {
  const style = root.querySelector('style');
  assert.ok(style, 'the panel stylesheet is in the shadow root');
  assert.ok(style.sheet, 'the panel stylesheet parsed');
  return Array.from(style.sheet.cssRules);
}

function cssRule(root, selector) {
  const found = cssRules(root).filter((rule) => rule.selectorText === selector);
  assert.equal(found.length, 1, 'exactly one CSS rule for ' + selector);
  return found[0];
}

/** Open a real accordion section and prove its controls left inert/hidden state. */
function openSection(h, title) {
  const toggle = Array.from(h.root.querySelectorAll('.sechead'))
    .find((button) => button.textContent.indexOf(title) >= 0);
  assert.ok(toggle, 'the ' + title + ' section toggle rendered');
  const sec = toggle.closest('.sec');
  const rows = sec.querySelector('.secbody');
  // jsdom has no layout; give the section a finite scroll height so the real open path sets a
  // non-zero max-height instead of immediately clamping an unmeasured body back to 0.
  Object.defineProperty(rows, 'scrollHeight', { value: 1200, configurable: true });
  toggle.click();
  assert.equal(toggle.getAttribute('aria-expanded'), 'true', title + ' is expanded');
  assert.ok(sec.classList.contains('open'), title + ' has the open class');
  assert.equal(rows.hasAttribute('inert'), false, title + ' controls are no longer inert');
  assert.equal(rows.getAttribute('aria-hidden'), 'false', title + ' is in the accessibility tree');
  assert.notEqual(rows.style.maxHeight, '0px', title + ' has a visible height budget');
}

function freshTrophy(overrides) {
  const now = Date.now();
  const rec = Object.assign({
    id: 'trophy-' + Math.random().toString(36).slice(2),
    at: now - 1000,
    profile: 'default',
    species: 'Black Seadevil',
    rarity: 'Secret',
    quality: '',
    weight: '12.4 lb',
    value: '640',
    shiny: false,
    golden: false,
    blob: new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }),
    captureClipped: false,
    // Already scrubbed at capture time at the current TROPHY_CLEAN_REV (4), so neither the
    // one-time backfill (which asks jsdom to decode the PNG through Image(), no image loader, never
    // settles) nor the particle Clean prompt claims a fresh card.
    captureClean: { scrimPixels: 0, edgeSpecks: 0, removed: 0, scrubbedAt: Date.now(), cleanRev: 4 },
    captureMeta: {
      source: { x: 10, y: 20, w: 300, h: 420 },
      box: { x: 0, y: 0, w: 340, h: 460 },
      crop: { x: 0, y: 0, w: 340, h: 460 },
      output: { w: 320, h: 440 },
      cardRect: { fx: 10 / 320, fy: 20 / 440, fw: 300 / 320, fh: 420 / 440 },
      extra: 0,
      clipped: false,
    },
    captureError: null,
  }, overrides || {});
  return rec;
}

function wideTrophy() {
  return freshTrophy({
    id: 'wide-megalodon',
    at: Date.now(),
    species: 'Megalodon',
    rarity: 'Legendary',
    weight: '2,400 lb',
    value: '9,900',
    captureMeta: {
      source: { x: 120, y: 120, w: 720, h: 300 },
      box: { x: 20, y: 40, w: 1_100, h: 800 },
      crop: { x: 0, y: 0, w: 1_100, h: 800 },
      output: { w: 1_200, h: 800 },
      cardRect: { fx: 120 / 1200, fy: 120 / 800, fw: 720 / 1200, fh: 300 / 800 },
      extra: 0,
      clipped: false,
    },
  });
}

test('waitFor still enforces a real timeout', async () => {
  const start = performance.now();
  await assert.rejects(waitFor(() => false, 'a missing value', 50), /timed out waiting for a missing value/);
  assert.ok(performance.now() - start >= 30, 'the timeout waited in real time');
});

test('a forward wall-clock jump cannot time out the panel mount', async () => {
  const realNow = Date.now;
  let calls = 0;
  Date.now = () => (++calls > 1 ? realNow() + 60 * 60 * 1000 : realNow());
  let h;
  try {
    h = await mountPanel();
    assert.equal(h.panel.mounted, true, 'the panel mounted despite the clock jump');
  } finally {
    Date.now = realNow;
    if (h) closePanel(h);
  }
});

test('Flow control renders static glass, no wave/gradient, and flips label + ARIA', async () => {
  const h = await mountPanel();
  try {
    openSection(h, 'Session & guards');
    const mode = h.root.querySelector('.mode');
    assert.ok(mode, 'the real mode control rendered');
    assert.equal(mode.closest('[inert]'), null, 'the mode control is visible outside the closed section');
    assert.equal(mode.textContent.trim(), 'Timed');
    assert.equal(mode.getAttribute('aria-label'), 'Mode: Timed. Switch to Flow.');
    assert.equal(mode.getAttribute('aria-pressed'), 'false');
    assert.equal(mode.querySelectorAll('svg').length, 0, 'the control is a word, not a wave icon');
    assert.equal(h.root.querySelectorAll('[class*="af-flow"]').length, 0, 'no flow animation markup appears');
    assert.equal(h.root.querySelectorAll('.mode-wave, .mode-dash, .mode-sheen').length, 0);

    const rules = cssRules(h.root);
    assert.ok(!rules.some((r) => String(r.cssText).indexOf('af-flow') >= 0), 'no af-flow CSS remains');
    const modeRules = rules.filter((r) => r.selectorText &&
      /(^|[\s,])\.icon\.mode(?:[.:#\s]|$)/.test(r.selectorText));
    assert.ok(modeRules.length >= 4, 'the base, hover, Flow and label rules are all checked');
    modeRules.forEach((rule) => {
      assert.notEqual(rule.style.backgroundClip, 'text', rule.selectorText + ' is not gradient text');
      assert.equal(rule.style.animationName || '', '', rule.selectorText + ' does not animate');
      assert.ok(['', 'none'].includes(rule.style.transitionProperty || ''), rule.selectorText + ' does not transition');
    });
    const baseMode = cssRule(h.root, '.icon.mode');
    assert.match(cssRule(h.root, '.icon.mode').cssText, /linear-gradient/, 'the pill shares the glossy glass gradient');
    assert.equal(baseMode.style.textTransform, 'none', 'the label is not capitalized by CSS');
    assert.equal(baseMode.style.letterSpacing, 'normal', 'the label has no wide tracking');
    assert.doesNotMatch(cssRule(h.root, '.icon.mode.flow-on').cssText, /126,\s*231,\s*199/, 'Flow is not mint');
    // `.icon:active` still scales the ordinary icon buttons; the Mode pill must explicitly cancel
    // that inherited press transform, not merely omit a rule of its own.
    assert.match(cssRule(h.root, '.icon:active').style.transform, /scale/, 'the base icon still presses');
    assert.equal(cssRule(h.root, '.icon.mode:active').style.transform, 'none', 'the Mode pill cancels the press scale');
    // `.icon` itself carries the shared control transition for the small icon buttons; the Mode
    // pill must override that cascade explicitly, or a press would still animate despite the
    // rules above. The token is resolved here because the rules reference it by name.
    assert.match(cssRule(h.root, '.icon').style.transition, /var\(--af-ctl\)/, 'the base icon owns the shared control transition');
    assert.match(cssRule(h.root, ':host').style.getPropertyValue('--af-ctl'), /transform/, 'the token still animates the press transform');
    const staticMode = cssRule(h.root, '.icon.mode');
    assert.equal(staticMode.style.transitionProperty, 'none', 'the Mode pill overrides the inherited icon transition');

    mode.click();
    await waitFor(() => mode.textContent.trim() === 'Flow', 'the coalesced Flow paint');
    assert.equal(mode.textContent.trim(), 'Flow');
    assert.equal(mode.getAttribute('aria-label'), 'Mode: Flow. Switch to Timed.');
    assert.equal(mode.getAttribute('aria-pressed'), 'true');
    assert.ok(mode.classList.contains('flow-on'), 'Flow gets the brighter neutral glass treatment');
    assert.equal(mode.querySelectorAll('svg').length, 0);

    mode.click();
    await waitFor(() => mode.textContent.trim() === 'Timed', 'the coalesced Timed paint');
    assert.equal(mode.textContent.trim(), 'Timed');
    assert.equal(mode.getAttribute('aria-label'), 'Mode: Timed. Switch to Flow.');
    assert.equal(mode.getAttribute('aria-pressed'), 'false');
    assert.ok(!mode.classList.contains('flow-on'));
  } finally {
    closePanel(h);
  }
});

test('chime tier chips render in three columns with short labels and full accessible names', async () => {
  const h = await mountPanel();
  try {
    const cardRule = cssRule(h.root, '.card');
    assert.equal(cardRule.style.width, '264px', 'the default panel width is still 264px');
    const bodyRule = cssRule(h.root, '.body');
    assert.equal(bodyRule.style.padding, '10px');

    openSection(h, 'Session & guards');
    const gridRule = cssRule(h.root, '.chime-tiers');
    assert.match(gridRule.style.gridTemplateColumns, /^repeat\(3,/, 'the grid uses three columns');
    const grid = h.root.querySelector('.chime-tiers');
    assert.ok(grid, 'the real chime grid rendered');
    assert.equal(grid.closest('[inert]'), null, 'the chime grid is visible outside the closed section');
    const chips = Array.from(grid.querySelectorAll('.chime-tier'));
    const labels = ['EPI', 'LEG', 'SEC', 'GOL', 'SHI', 'HAL', 'CHR'];
    const full = ['Epic', 'Legendary', 'Secret', 'Golden', 'Shiny', 'Halloween', 'Christmas'];
    assert.deepEqual(chips.map((chip) => chip.textContent), labels, 'every chip carries its short visible label');
    assert.deepEqual(chips.map((chip) => chip.getAttribute('aria-label')), full.map((name) => name + ' catch chime'), 'every short chip carries the full accessible name');
    assert.equal(chips.length, 7);

    // Short labels must be structurally visible, not merely present in textContent. There is no
    // ellipsis rule and no hidden overflow on a chip, so a narrow track wraps rather than clips.
    const chipRule = cssRule(h.root, '.chime-tier');
    assert.notEqual(chipRule.style.textOverflow, 'ellipsis', 'no chip can render an ellipsis');
    assert.notEqual(chipRule.style.overflow, 'hidden', 'no chip hides its label overflow');
    assert.notEqual(chipRule.style.whiteSpace, 'nowrap', 'a chip can wrap instead of clipping');
    assert.equal(chipRule.style.padding, '4px', 'the short labels share the track without wrapping');
    const gridWidth = 264 - 2 - 20;
    const track = (gridWidth - 2 * 5) / 3;
    assert.ok(track > 70, 'three columns still leave a real track for each label');

    // The master switch starts off, so the grid is genuinely disabled, not merely styled muted.
    const master = h.root.querySelector('[title^="play a short Web Audio motif"]');
    assert.ok(master, 'the chime master control rendered');
    assert.equal(chips[1].disabled, true);
    master.click();
    assert.equal(chips[1].disabled, false);

    const legendary = chips[1];
    assert.equal(legendary.getAttribute('aria-pressed'), 'true', 'a first enable selects every tier');
    assert.ok(legendary.classList.contains('on'), 'selected tier is visibly marked');
    legendary.click();
    assert.equal(legendary.getAttribute('aria-pressed'), 'false');
    assert.ok(!legendary.classList.contains('on'));
    legendary.click();
    assert.equal(legendary.getAttribute('aria-pressed'), 'true');
    assert.ok(legendary.classList.contains('on'));
  } finally {
    closePanel(h);
  }
});

test('Trophy cards row sits above Catch history, opens the viewer with focus, and restores focus', async () => {
  const h = await mountPanel({ trophies: [freshTrophy({ id: 'row-card' })] });
  try {
    const row = h.root.querySelector('.trophy-bar');
    const log = h.root.querySelector('.logbox');
    assert.ok(row && log, 'the labeled trophy row and the log rendered');
    assert.ok(row.compareDocumentPosition(log) & h.window.Node.DOCUMENT_POSITION_FOLLOWING,
      'the trophy row appears above Catch history');
    assert.equal(row.querySelector('.trophy-bar-label').textContent, 'Trophy cards');
    assert.ok(row.querySelectorAll('svg').length >= 2, 'the row has a trophy icon and a chevron');

    await waitFor(() => row.querySelector('.trophy-bar-count').textContent === '1', 'the seeded trophy count');
    row.click();
    const pop = h.root.querySelector('.trophy-pop');
    await waitFor(() => !pop.classList.contains('hide') && pop.querySelectorAll('.trophy-item').length === 1,
      'the trophy viewer and its seeded card');
    assert.equal(h.root.activeElement, pop, 'opening the row focuses the viewer');
    assert.ok(row.classList.contains('has-cards'), 'the row shows the saved-card state');

    pop.querySelector('[aria-label="Close trophy viewer"]').click();
    assert.equal(h.root.activeElement, row, 'closing the viewer returns focus to the row');
    await waitFor(() => pop.classList.contains('hide'), 'the viewer close transition');
  } finally {
    closePanel(h);
  }
});

test('normal and wide captures keep the whole image in the thumbnail and the viewer', async () => {
  const normal = freshTrophy({ id: 'normal-card', species: 'Black Seadevil' });
  const wide = wideTrophy();
  const h2 = await mountPanel({ trophies: [normal, wide] });
  try {
    const row = h2.root.querySelector('.trophy-bar');
    await waitFor(() => row.querySelector('.trophy-bar-count').textContent === '2', 'both seeded trophies');
    row.click();
    const pop = h2.root.querySelector('.trophy-pop');
    await waitFor(() => pop.querySelectorAll('.trophy-item').length === 2, 'both trophy rows');

    const thumbRule = cssRule(h2.root, '.trophy-thumb');
    assert.equal(thumbRule.style.width, THUMB_W + 'px', 'the thumbnail box is the 46px box the harness uses');
    assert.equal(thumbRule.style.height, THUMB_H + 'px', 'the thumbnail box is the 52px box the harness uses');
    assert.ok(!cssRules(h2.root).some((rule) => /trophy-(card-frame|card-img|lb-cardframe)/.test(String(rule.selectorText))),
      'the card-frame rules are gone');
    assert.equal(h2.root.querySelectorAll('.trophy-card-frame, .trophy-card-img, .trophy-lb-cardframe').length, 0,
      'nothing renders a cropped card frame');

    const items = Array.from(pop.querySelectorAll('.trophy-item'));
    const byName = (name) => items.find((item) => item.querySelector('.trophy-name').textContent === name);
    const normalItem = byName('Black Seadevil');
    const wideItem = byName('Megalodon');
    assert.ok(normalItem && wideItem, 'both seeded species rendered');

    for (const [item, name] of [[normalItem, 'normal'], [wideItem, 'wide']]) {
      const thumb = item.querySelector('.trophy-thumb');
      const img = thumb.querySelector('img');
      assert.ok(img, name + ': the capture rendered');
      assert.equal(img.className, 'trophy-img', name + ': the whole image, contained by CSS');
      assert.equal(img.style.position, '', name + ': the image is not absolutely positioned');
      assert.equal(img.style.width, '', name + ': the image is not scaled to a card rect');
      assert.equal(img.style.left, '', name + ': the image is not offset to a card rect');
      assert.equal(img.style.top, '', name + ': the image starts at its own top');
    }

    // jsdom has no layout, so the real .trophy-lb-stage would report clientWidth 0. The restored
    // viewer does not measure the stage at all, which this click proves.
    wideItem.click();
    const lightbox = h2.root.querySelector('.trophy-lightbox');
    await waitFor(() => !lightbox.classList.contains('hide') &&
      !!lightbox.querySelector('.trophy-lb-stage img'), 'the wide-card viewer');
    const img = lightbox.querySelector('.trophy-lb-stage img');
    assert.equal(img.className, 'trophy-lb-img', 'one plain image: no card frame, no slide class');
    assert.equal(img.style.position, '', 'the viewer image is not absolutely positioned');
    assert.equal(img.style.width, '', 'the viewer image is not scaled to a card rect');
    assert.equal(lightbox.querySelector('.trophy-lb-cardframe'), null, 'the viewer has no card frame');
    assert.equal(lightbox.querySelector('.trophy-lb-download').textContent, 'Download art');
  } finally {
    closePanel(h2);
  }
});

test('Keep moves the card into the kept collection and release returns it to the 24h list', async () => {
  const h = await mountPanel({ trophies: [freshTrophy({ id: 'keep-card', species: 'Tiger Shark', rarity: 'Epic' })] });
  try {
    const row = h.root.querySelector('.trophy-bar');
    await waitFor(() => row.querySelector('.trophy-bar-count').textContent === '1', 'the seeded trophy count');
    assert.equal(row.getAttribute('aria-label'), 'View trophy cards (1 saved)');
    assert.match(row.title, /1 in 24h · 0 kept/);
    row.click();
    const pop = h.root.querySelector('.trophy-pop');
    const list = pop.querySelector('.trophy-list');
    await waitFor(() => list.querySelectorAll('.trophy-item').length === 1, 'the trophy viewer');
    assert.match(pop.querySelector('.trophy-hint').textContent, new RegExp('1/' + TROPHY_CAP + ' saved'));
    list.querySelector('.trophy-item').click();

    const lightbox = h.root.querySelector('.trophy-lightbox');
    await waitFor(() => lightbox.querySelector('.trophy-lb-keep'), 'the open lightbox');
    const keep = lightbox.querySelector('.trophy-lb-keep');
    assert.equal(keep.textContent, 'Keep', 'the card starts unkept');

    keep.click();
    await waitFor(() => pop.querySelector('.trophy-status').textContent.indexOf('moved to the kept collection') >= 0,
      'the Keep status message');
    await waitFor(() => list.querySelectorAll('.trophy-item').length === 0, 'the 24h list to empty');
    assert.match(list.querySelector('.trophy-empty').textContent, /No saved trophy cards in the last 24h/);
    await waitFor(() => trophyTab(h, 'Kept') && trophyTab(h, 'Kept').textContent === 'Kept 1', 'the kept tab count');
    await waitFor(() => lightbox.classList.contains('hide'), 'the 24h lightbox to close');
    let stores = await readTrophyStores(h.window);
    assert.deepEqual(Object.keys(stores).sort(), ['cards', 'kept']);
    assert.equal(stores.cards.length, 0, 'the kept card left the 24h store');
    assert.equal(stores.kept.length, 1, 'the kept card moved to the kept store');
    assert.equal(stores.kept[0].id, 'keep-card');
    assert.equal(stores.kept[0].keep, true);
    assert.match(pop.querySelector('.trophy-hint').textContent, new RegExp('0/' + TROPHY_CAP + ' saved · cards expire 24h after catch · 1 kept'));

    trophyTab(h, 'Kept').click();
    await waitFor(() => list.querySelectorAll('.trophy-item').length === 1, 'the kept card row');
    assert.match(pop.querySelector('.trophy-title').textContent, /^Kept trophy cards · /);
    assert.equal(pop.querySelector('.trophy-hint').textContent, '1 kept · no 24h expiry · no card cap');
    const keptItem = list.querySelector('.trophy-item');
    assert.ok(Array.from(keptItem.querySelectorAll('.trophy-badge')).some((b) => b.textContent === 'Kept'));
    keptItem.click();
    await waitFor(() => !lightbox.classList.contains('hide') && lightbox.querySelector('.trophy-lb-keep') &&
      lightbox.querySelector('.trophy-lb-keep').textContent === 'Kept', 'the kept card lightbox');
    assert.match(lightbox.querySelector('.trophy-lb-meta').textContent, /kept · no expiry/);

    lightbox.querySelector('.trophy-lb-keep').click();
    await waitFor(() => pop.querySelector('.trophy-status').textContent.indexOf('back in the 24h list') >= 0,
      'the release status message');
    await waitFor(() => list.querySelectorAll('.trophy-item').length === 0, 'the kept list to empty after release');
    await waitFor(() => trophyTab(h, 'All') && trophyTab(h, 'All').textContent === 'All 1', 'the 24h tab to get the card back');
    stores = await readTrophyStores(h.window);
    assert.equal(stores.cards.length, 1, 'release returned the fresh card to the 24h store');
    assert.equal(stores.cards[0].id, 'keep-card');
    assert.equal(stores.cards[0].keep, false);
    assert.equal(stores.kept.length, 0, 'release removed the card from the kept store');

    trophyTab(h, 'All').click();
    await waitFor(() => list.querySelectorAll('.trophy-item').length === 1, 'the released card in the 24h list');
    assert.ok(!Array.from(list.querySelector('.trophy-item').querySelectorAll('.trophy-badge')).some((b) => b.textContent === 'Kept'),
      'a released card is not badged kept');
  } finally {
    closePanel(h);
  }
});

test('kept cards migrate out of a v1 store into the kept collection and group there', async () => {
  const keptOld = freshTrophy({ id: 'kept-old', species: 'Tiger Shark', rarity: 'Epic', at: Date.now() - 5000, keep: true });
  const keptNew = freshTrophy({ id: 'kept-new', species: 'Tiger Shark', rarity: 'Epic', at: Date.now() - 3000, keep: true });
  const freshCopy = freshTrophy({ id: 'fresh-copy', species: 'Tiger Shark', rarity: 'Epic', at: Date.now() - 1000 });
  const h = await mountPanel({ trophies: [keptOld, keptNew, freshCopy] });
  try {
    const row = h.root.querySelector('.trophy-bar');
    await waitFor(() => row.querySelector('.trophy-bar-count').textContent === '3', 'all three cards counted');
    const stores = await readTrophyStores(h.window);
    assert.deepEqual(stores.cards.map((r) => r.id), ['fresh-copy'], 'only the unkept card stays in the 24h store');
    assert.deepEqual(stores.kept.map((r) => r.id).sort(), ['kept-new', 'kept-old']);
    row.click();
    const pop = h.root.querySelector('.trophy-pop');
    const list = pop.querySelector('.trophy-list');
    await waitFor(() => list.querySelectorAll('.trophy-item').length === 1, 'the 24h list row');
    const rolling = list.querySelector('.trophy-item');
    assert.ok(!Array.from(rolling.querySelectorAll('.trophy-badge')).some((b) => b.textContent === 'Kept'),
      'the 24h row does not claim a kept copy');
    assert.ok(!Array.from(rolling.querySelectorAll('.trophy-badge')).some((b) => b.textContent === '×2'),
      'kept copies no longer group with rolling cards');
    assert.match(pop.querySelector('.trophy-hint').textContent, new RegExp('1/' + TROPHY_CAP + ' saved'));
    assert.match(pop.querySelector('.trophy-hint').textContent, /· 2 kept$/);
    await waitFor(() => trophyTab(h, 'Kept') && trophyTab(h, 'Kept').textContent === 'Kept 2', 'kept tab total');
    trophyTab(h, 'Kept').click();
    await waitFor(() => list.querySelectorAll('.trophy-item').length === 1, 'one grouped kept row');
    const item = list.querySelector('.trophy-item');
    const badges = Array.from(item.querySelectorAll('.trophy-badge')).map((b) => b.textContent);
    assert.ok(badges.includes('×2'), 'kept copies group like any other cards');
    assert.ok(badges.includes('Kept'), 'the kept row carries the Kept badge');
    assert.equal(pop.querySelector('.trophy-hint').textContent, '2 kept · no 24h expiry · no card cap');
  } finally {
    closePanel(h);
  }
});

test('a full v1 store with kept cards migrates and a new capture does not evict kept cards', async () => {
  const now = Date.now();
  const records = [];
  for (let i = 0; i < TROPHY_CAP - 1; i++) {
    records.push(freshTrophy({ id: 'kept-' + i, species: 'Kept Fish ' + i, rarity: 'Epic', at: now - 10_000 - i * 1000, keep: true }));
  }
  const sun = freshTrophy({ id: 'sun-fish', species: 'Sun Fish', rarity: 'Epic', at: now - 1000 });
  const h = await mountPanel({ trophies: records.concat([sun]) });
  try {
    const row = h.root.querySelector('.trophy-bar');
    await waitFor(() => row.querySelector('.trophy-bar-count').textContent === String(TROPHY_CAP), 'the migrated total');
    row.click();
    const pop = h.root.querySelector('.trophy-pop');
    const list = pop.querySelector('.trophy-list');
    await waitFor(() => list.querySelectorAll('.trophy-item').length === 1, 'the one rolling card');
    assert.equal(list.querySelector('.trophy-name').textContent, 'Sun Fish');
    const hint = pop.querySelector('.trophy-hint').textContent;
    assert.match(hint, new RegExp('^1/' + TROPHY_CAP + ' saved'));
    assert.match(hint, new RegExp('· ' + (TROPHY_CAP - 1) + ' kept$'));
    await waitFor(() => trophyTab(h, 'Kept') && trophyTab(h, 'Kept').textContent === 'Kept ' + (TROPHY_CAP - 1), 'kept tab total');

    const blob = new h.window.Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });
    h.window.__fish.onTrophy(
      { t: Date.now(), profile: 'default', species: 'Betta', rarity: 'Epic', weight: '1 lb', value: '10' },
      blob,
      'ok',
      { source: { x: 0, y: 0, w: 300, h: 400 }, box: { x: 0, y: 0, w: 320, h: 440 }, crop: { x: 0, y: 0, w: 320, h: 440 },
        output: { w: 320, h: 440 }, encoded: { w: 320, h: 440 }, extra: 0, scrubbed: true }
    );
    await waitFor(() => row.querySelector('.trophy-bar-count').textContent === String(TROPHY_CAP + 1), 'the new capture counted');
    await waitFor(() => list.querySelectorAll('.trophy-item').length === 2, 'both rolling cards listed');
    const stores = await readTrophyStores(h.window);
    assert.equal(stores.cards.length, 2, 'the new capture lands beside the Sun Fish');
    assert.equal(stores.kept.length, TROPHY_CAP - 1, 'no kept card was evicted or touched');
    assert.ok(stores.kept.every((r) => r.keep === true));
  } finally {
    closePanel(h);
  }
});

test('the kept tab is uncapped and pages a large kept collection lazily with Show more', async () => {
  const KEPT_TOTAL = TROPHY_CAP + 10;
  const records = Array.from({ length: KEPT_TOTAL }, (_, i) => freshTrophy({
    id: 'kept-page-' + i, species: 'Kept Page Fish ' + i, rarity: 'Epic', at: Date.now() - 1000 - i * 1000, keep: true,
  }));
  const h = await mountPanel({ trophies: records });
  try {
    const row = h.root.querySelector('.trophy-bar');
    await waitFor(() => row.querySelector('.trophy-bar-count').textContent === String(KEPT_TOTAL), 'all kept cards counted');
    row.click();
    const pop = h.root.querySelector('.trophy-pop');
    const list = pop.querySelector('.trophy-list');
    await waitFor(() => list.querySelector('.trophy-empty') &&
      /No saved trophy cards in the last 24h/.test(list.querySelector('.trophy-empty').textContent), 'the empty 24h list');
    await waitFor(() => trophyTab(h, 'Kept') && trophyTab(h, 'Kept').textContent === 'Kept ' + KEPT_TOTAL, 'kept tab total');
    trophyTab(h, 'Kept').click();
    await waitFor(() => list.querySelectorAll('.trophy-item').length === 24, 'the first page of kept rows');
    const more = list.querySelector('.trophy-more');
    assert.ok(more, 'the Show more button appears');
    assert.equal(more.textContent, 'Show more (' + (KEPT_TOTAL - 24) + ' hidden)');
    assert.match(pop.querySelector('.trophy-hint').textContent,
      new RegExp(KEPT_TOTAL + ' kept · no 24h expiry · no card cap · showing 24 of ' + KEPT_TOTAL + '$'));
    for (let i = 0; i < 20 && list.querySelector('.trophy-more'); i++) {
      const before = list.querySelectorAll('.trophy-item').length;
      list.querySelector('.trophy-more').click();
      await waitFor(() => list.querySelectorAll('.trophy-item').length > before, 'the next kept page');
    }
    assert.equal(list.querySelector('.trophy-more'), null, 'Show more disappears when everything is shown');
    assert.equal(list.querySelectorAll('.trophy-item').length, KEPT_TOTAL, 'every kept card renders past the 24h cap');
    assert.equal(pop.querySelector('.trophy-hint').textContent, KEPT_TOTAL + ' kept · no 24h expiry · no card cap');
    const stores = await readTrophyStores(h.window);
    assert.equal(stores.kept.length, KEPT_TOTAL, 'the kept store is not capped at TROPHY_CAP');
    assert.equal(stores.cards.length, 0, 'kept cards never enter the 24h store');
  } finally {
    closePanel(h);
  }
});

test('Clear is scoped to the open collection: kept clears only kept cards, 24h clears only rolling cards', async () => {
  const kept = freshTrophy({ id: 'clear-kept', species: 'Kept Clear Fish', rarity: 'Epic', at: Date.now() - 2000, keep: true });
  const rolling = freshTrophy({ id: 'clear-rolling', species: 'Rolling Clear Fish', rarity: 'Epic', at: Date.now() - 1000 });
  const h = await mountPanel({ trophies: [kept, rolling] });
  try {
    const row = h.root.querySelector('.trophy-bar');
    await waitFor(() => row.querySelector('.trophy-bar-count').textContent === '2', 'both cards counted');
    row.click();
    const pop = h.root.querySelector('.trophy-pop');
    const list = pop.querySelector('.trophy-list');
    await waitFor(() => list.querySelectorAll('.trophy-item').length === 1, 'the rolling card only');
    await waitFor(() => trophyTab(h, 'Kept') && trophyTab(h, 'Kept').textContent === 'Kept 1', 'kept tab count');
    trophyTab(h, 'Kept').click();
    await waitFor(() => list.querySelectorAll('.trophy-item').length === 1 &&
      list.querySelector('.trophy-name').textContent === 'Kept Clear Fish', 'the kept card row');
    const clear = pop.querySelector('.trophy-actions .danger');
    assert.equal(clear.getAttribute('aria-label'), 'Clear kept trophy cards for this profile');
    clear.click();
    assert.equal(clear.textContent, 'confirm?');
    clear.click();
    await waitFor(() => pop.querySelector('.trophy-status').textContent === 'Cleared kept trophy cards.', 'the kept clear status');
    await waitFor(() => list.querySelector('.trophy-empty') &&
      /No kept trophy cards yet/.test(list.querySelector('.trophy-empty').textContent), 'the kept empty state');
    let stores = await readTrophyStores(h.window);
    assert.equal(stores.kept.length, 0, 'kept cards cleared');
    assert.equal(stores.cards.length, 1, 'the 24h card was not touched');
    assert.equal(stores.cards[0].id, 'clear-rolling');
    await waitFor(() => trophyTab(h, 'Kept').textContent === 'Kept 0', 'kept tab count zero');
    assert.equal(trophyTab(h, 'All').textContent, 'All 1');

    trophyTab(h, 'All').click();
    await waitFor(() => list.querySelectorAll('.trophy-item').length === 1, 'the rolling card still listed');
    const clearRolling = pop.querySelector('.trophy-actions .danger');
    clearRolling.click();
    clearRolling.click();
    await waitFor(() => pop.querySelector('.trophy-status').textContent === 'Cleared 24h trophy cards.', 'the 24h clear status');
    await waitFor(() => list.querySelector('.trophy-empty') &&
      /No saved trophy cards in the last 24h/.test(list.querySelector('.trophy-empty').textContent), 'the 24h empty state');
    stores = await readTrophyStores(h.window);
    assert.equal(stores.cards.length, 0);
    assert.equal(stores.kept.length, 0);
  } finally {
    closePanel(h);
  }
});

test('the header update control is a drag-safe link and becomes inert without an update', async () => {
  const h = await mountPanel();
  try {
    const asset = 'https://example.test/autofish-9.9.9.user.js';
    h.window.fetch = async () => ({
      ok: true,
      json: async () => ({
        tag_name: 'v9.9.9',
        assets: [{ name: 'autofish.user.js', browser_download_url: asset }],
      }),
    });

    await h.panel.checkUpdate(true);
    const ver = await waitFor(() => h.root.querySelector('a.ver'), 'the update link');
    await waitFor(() => ver.classList.contains('update'), 'the update state');

    assert.equal(ver.tagName, 'A', 'the update control is a real anchor, not a role-button div');
    assert.equal(ver.getAttribute('href'), asset, 'the link opens the release asset');
    assert.equal(ver.getAttribute('target'), '_blank', 'it opens in a new tab');
    assert.match(ver.getAttribute('rel'), /noopener/);
    assert.match(ver.getAttribute('rel'), /noreferrer/);
    assert.equal(ver.querySelector('.ver-label').textContent, 'Update');
    assert.equal(ver.querySelector('.ver-tag'), null, 'the target tag is omitted when it would crowd the 264px header');
    assert.ok(ver.querySelector('svg.msi'), 'the download icon rendered');
    assert.match(ver.getAttribute('aria-label'), /from v3\.9\.82 to v9\.9\.9/);
    assert.match(ver.getAttribute('title'), /v3\.9\.82 → v9\.9\.9/);
    assert.match(ver.getAttribute('title'), /install\/update page/);
    assert.equal(ver.getAttribute('aria-disabled'), null);
    assert.equal(ver.tabIndex, 0);

    let captured = false;
    h.host.setPointerCapture = () => { captured = true; };
    ver.dispatchEvent(new h.window.MouseEvent('pointerdown', {
      bubbles: true, cancelable: true, button: 0, clientX: 20, clientY: 20,
    }));
    assert.equal(captured, false, 'pointerdown on the update link never captures the drag pointer');

    h.window.__fish.version = '9.9.9';
    await h.panel.checkUpdate(true);
    await waitFor(() => !ver.classList.contains('update'), 'the no-update state');
    assert.equal(ver.hasAttribute('href'), false, 'a current build has no install destination');
    assert.equal(ver.getAttribute('aria-disabled'), 'true');
    assert.equal(ver.tabIndex, -1, 'the inert update label is out of the tab order');
    assert.equal(ver.querySelector('.ver-label').textContent, 'v9.9.9');
  } finally {
    closePanel(h);
  }
});

test('the glass stat tiles, chime volume row, and the hidden skip bar render', async () => {
  const h = await mountPanel();
  try {
    const tiles = h.root.querySelectorAll('.meters .m');
    assert.equal(tiles.length, 4, 'four stat tiles');
    assert.ok(tiles[0].classList.contains('hero'), 'the timer tile is the hero tile');
    assert.equal(tiles[0].querySelector('span').textContent, 'Timer');
    assert.equal(tiles[3].querySelector('span').textContent, 'today');

    assert.equal(h.root.querySelector('.chime-style'), null, 'the chime style selector is removed, not hidden');
    assert.ok(!h.root.textContent.includes('Chime style'), 'no style row remains in the settings text');

    const range = h.root.querySelector('.chime-vol-range');
    assert.ok(range, 'the volume slider rendered');
    assert.equal(range.type, 'range');
    assert.equal(range.min, '60');
    assert.equal(range.max, '180');
    assert.equal(range.step, '5');
    assert.equal(range.value, '100');
    assert.equal(range.getAttribute('aria-valuetext'), '100 percent');
    const num = h.root.querySelector('.chime-vol-num');
    assert.equal(num.textContent, '100%', 'the visible numeric value starts at 100%');
    const status = h.root.querySelector('.chime-vol-status');
    assert.ok(status, 'the slider has a live status for assistive tech');
    assert.equal(status.textContent, 'Chime volume 100 percent');
    assert.equal(h.root.querySelector('.chime-vol .val'), null, 'the old stepper input is gone');
    assert.equal(h.root.querySelector('[aria-label="Louder catch chime"]'), null, 'the old louder button is gone');

    range.value = '125';
    range.dispatchEvent(new h.window.Event('input', { bubbles: true }));
    assert.equal(num.textContent, '125%', 'dragging updates the visible number immediately');
    assert.equal(range.getAttribute('aria-valuetext'), '125 percent', 'the spoken value follows the slider');
    assert.equal(range.style.getPropertyValue('--vol-pct'), '54.2%', 'the track fill follows the thumb');
    assert.equal(h.window.__panel.chimeVolume, 125, 'the live preview is exposed');
    assert.equal(status.textContent, 'Chime volume 100 percent', 'dragging does not spam the live region');
    range.dispatchEvent(new h.window.Event('change', { bubbles: true }));
    assert.equal(h.window.__panel.chimeVolume, 125, 'the committed choice is persisted');
    assert.equal(status.textContent, 'Chime volume 125 percent', 'the commit announces once');

    range.value = '143';
    range.dispatchEvent(new h.window.Event('change', { bubbles: true }));
    assert.equal(range.value, '145', 'an off-step value snaps to the nearest 5');
    assert.equal(num.textContent, '145%', 'the numeric readout follows the snap');
    assert.equal(range.style.getPropertyValue('--vol-pct'), '70.8%', 'the fill snaps with the value');
    assert.equal(h.window.__panel.chimeVolume, 145);

    range.dispatchEvent(new h.window.MouseEvent('dblclick', { bubbles: true }));
    assert.equal(range.value, '100', 'double-click resets the slider to 100');
    assert.equal(num.textContent, '100%');
    assert.equal(status.textContent, 'Chime volume 100 percent', 'the reset is announced');

    const bar = h.root.querySelector('.gift-bar');
    assert.ok(bar, 'the gift bar exists');
    assert.ok(bar.classList.contains('hide'), 'it stays hidden without a gift hold');
    assert.equal(bar.querySelector('.gift-skip').textContent, 'Skip box');

    const row = h.root.querySelector('.trophy-bar');
    assert.ok(row.querySelector('.trophy-bar-count'), 'the count pill survived the glass pass');
  } finally {
    closePanel(h);
  }
});

test('the Detector line is category-only and the expanded report carries health', async () => {
  const health = {
    state: 'degraded', reason: 'dial-invalid', severity: 'medium', action: 'center the dial',
    channels: {
      prompt: { state: 'ok' },
      dial: { state: 'degraded' },
      card: { state: 'unknown' },
      readback: { state: 'ok', ui: { path: 'gl' }, snapshot: { path: 'gl' } },
    },
    findings: [{ channel: 'dial', code: 'dial-invalid', action: 'center the dial', evidence: { lastReason: 'jump' } }],
    silenceMs: 12000,
  };
  const h = await mountPanel({ detectorHealth: () => health });
  try {
    openSection(h, 'Diagnostics');
    const line = h.root.querySelector('.detector');
    assert.ok(line, 'the Detector line exists');
    assert.equal(line.textContent, 'Detector: degraded · prompt ok · dial weak · gl/gl');
    assert.ok(!/\b(age|ms|seconds)\b/.test(line.textContent), 'the line has no ticking ages or counters');
    h.root.querySelector('.perfbox').click();
    const rep = JSON.parse(h.root.querySelector('.perfjson').textContent);
    assert.equal(rep.detectorHealth.state, 'degraded');
    assert.equal(rep.detectorHealth.channels.dial.state, 'degraded');
  } finally {
    closePanel(h);
  }
});

test('a held health report never paints the Detector line', async () => {
  const h = await mountPanel({
    detectorHealth: () => ({
      state: 'miscalibrated', held: true, hold: 'user', action: 'wait',
      channels: {
        prompt: { state: 'held' }, dial: { state: 'held' }, card: { state: 'held' },
        readback: { state: 'ok', ui: { path: 'gl' }, snapshot: { path: 'gl' } },
      },
    }),
  });
  try {
    openSection(h, 'Diagnostics');
    const line = h.root.querySelector('.detector');
    assert.ok(line.classList.contains('hide'), 'a deliberate hold hides the line');
    assert.equal(line.textContent, '');
  } finally {
    closePanel(h);
  }
});

test('a core without detectorHealth leaves the line hidden without throwing', async () => {
  const h = await mountPanel();
  try {
    openSection(h, 'Diagnostics');
    const line = h.root.querySelector('.detector');
    assert.ok(line, 'the line exists for a future core');
    assert.ok(line.classList.contains('hide'), 'it stays hidden without an API');
    h.root.querySelector('.perfbox').click();
    const rep = JSON.parse(h.root.querySelector('.perfjson').textContent);
    assert.equal(rep.detectorHealth, null);
  } finally {
    closePanel(h);
  }
});

test('Diagnostics caches formatted text, health line, rows and JSON until inputs change', async () => {
  let health = {
    state: 'healthy', reason: 'signals-current', severity: 'ok', action: 'wait for the bite',
    channels: {
      prompt: { state: 'ok' },
      dial: { state: 'ok', lastR: 82 },
      card: { state: 'ok' },
      readback: { state: 'ok', ui: { path: 'gl' }, snapshot: { path: 'gl' } },
    },
    findings: [], silenceMs: 1200, viewScale: 3,
  };
  let accuracy = {
    attempts: 2, caught: 2, lost: 0, catchRate: 1, presses: 2, pressAccepted: 2, pressRejected: 0,
    byWidth: [{ band: 'narrow', caught: 1, attempts: 2 }],
    pressVerdicts: { observed: { total: 2, accepted: 2 }, assumed: { total: 0 }, timing: { total: 0 } },
  };
  let perf = {
    frames: 100, fps: 60, p50: 10, p95: 20, worst: 30,
    rates: {
      snapshot: { msPerSec: 12.4 }, findBubble: { msPerSec: 3.6 },
      lockDial: { msPerSec: 1.2 }, findCatch: { msPerSec: 0.4 },
    },
  };
  const calibration = { status: 'ok', advice: 'palette matches the reference dial; no retune needed', thresholds: {} };
  const h = await mountPanel({ detectorHealth: () => health });
  try {
    h.window.__fish.accuracy = () => accuracy;
    h.window.__fish.perf = () => perf;
    h.window.__fish.calibration = () => calibration;
    let pos = { x: 10, y: 20, seat: 'pier', anim: 'sitting', cameraLeft: 3.6 };
    h.window.__fish.playerPos = () => pos;
    openSection(h, 'Diagnostics');
    const baseStatus = h.window.__fish.status();
    let statusReads = 0;
    let missingAttempt = { parseWhy: 'noprice', shapeWhy: null, cardFrac: null, sinceDialCloseMs: 8200 };
    let giftState = {
      open: true, blocked: true, stage: 'blocked', reason: 'claim-not-town-key',
      blockedMs: 4200, retries: 1, dialog: { text: '', controls: [] },
    };
    h.window.__fish.status = () => Object.assign({}, baseStatus, {
      stats: Object.assign({}, baseStatus.stats, { bubbles: ++statusReads }),
      resultMissingAttempt: missingAttempt,
      gift: giftState,
    });
    const perfBox = h.root.querySelector('.perfbox');
    const perfNodes = perfBox.querySelectorAll('.perf');
    const perfLine = perfNodes[0];
    const accLine = perfNodes[1];
    const accMore = perfNodes[2];
    const perfMore = perfNodes[3];
    const perfRate = perfNodes[4];
    const detectorLine = perfBox.querySelector('.detector');
    const perfJson = perfBox.querySelector('.perfjson');
    const posLine = perfBox.querySelector('.diag-pos');
    const holdLine = perfBox.querySelector('.diag-hold');
    const giftLine = perfBox.querySelector('.diag-gift');
    const receiptBox = h.root.querySelector('.receiptbox');
    const receiptSummary = receiptBox.querySelector('.receipt-summary');
    const receiptLines = receiptBox.querySelectorAll('.receipt-line');
    const receiptStats = receiptLines[0];
    const receiptPause = receiptLines[2];
    const receiptReloads = receiptLines[3];
    const receiptHealth = receiptLines[4];
    h.panel.dispatch({ type: 'config', patch: { mode: 'flow' } });
    const runAt = Date.now() - 180000;
    h.panel.dispatch({ type: 'start', at: runAt });
    h.panel.dispatch({ type: 'stop', at: runAt + 60000, reason: 'user' });

    let paints = h.panel.tickPerf().paints;
    await waitFor(() => h.panel.tickPerf().paints > paints, 'the first Diagnostics paint', 6000);
    assert.equal(accLine.textContent, 'Caught 2 of 2 · 100%');
    assert.equal(accMore.textContent, 'rare dials 1 of 2 · 2 of 2 presses landed');
    assert.equal(perfLine.textContent, '60 fps · 10 ms typical · 20 ms slow · 30 ms worst');
    assert.equal(perfMore.textContent, 'per second: scan 12 · bubble 4');
    assert.equal(perfRate.textContent, 'dial 1 · card 0 ms');
    assert.equal(detectorLine.textContent, 'Detector: healthy · prompt ok · dial ok · gl/gl');
    assert.equal(detectorLine.title, 'wait for the bite · silence 1 s · dial R 82 · view 3×');
    assert.equal(posLine.textContent, 'player 10, 20 · seat pier · sitting · cam 4');
    assert.equal(holdLine.textContent, 'last hold: no card · parse noprice · 8.2 s after the dial');
    assert.equal(giftLine.textContent, 'gift: blocked · reason=claim-not-town-key · age=4s · retries=1');
    assert.equal(receiptBox.classList.contains('hide'), false, 'the last-run receipt is visible');
    assert.ok(receiptSummary.textContent.includes('0/0 caught'), receiptSummary.textContent);
    assert.ok(receiptStats.textContent.includes('0 caught · 0 attempts · 0 lost'), receiptStats.textContent);
    assert.match(receiptHealth.textContent, /^Guard ticks /);
    const stats0 = h.panel.diagFormatStats();
    assert.ok(stats0.perf > 0 && stats0.health > 0 && stats0.rows > 0 && stats0.receipt > 0,
      'the first paint formats each section');
    const dom0 = {
      acc: accLine.textContent, accTitle: accLine.title, accMore: accMore.textContent,
      perf: perfLine.textContent, more: perfMore.textContent, rate: perfRate.textContent,
      health: detectorLine.textContent, healthTitle: detectorLine.title, pos: posLine.textContent,
      hold: holdLine.textContent, gift: giftLine.textContent,
      rSummary: receiptSummary.textContent, rStats: receiptStats.textContent,
      rPause: receiptPause.textContent, rReloads: receiptReloads.textContent, rHealth: receiptHealth.textContent,
    };
    const originalStringify = h.window.JSON.stringify;
    let stringifyCalls = 0;
    h.window.JSON.stringify = function () { stringifyCalls++; return originalStringify.apply(this, arguments); };
    try {
      // A status-only dirty repaint with unchanged Diagnostics inputs formats nothing and stays layout neutral.
      paints = h.panel.tickPerf().paints;
      await waitFor(() => h.panel.tickPerf().paints > paints, 'the unchanged Diagnostics paint', 6000);
      assert.deepEqual(h.panel.diagFormatStats(), stats0,
        'unchanged Diagnostics repaint rebuilds no perf/health/row strings and no JSON');
      assert.equal(stringifyCalls, 0, 'a paint never formats the Diagnostics JSON');
      assert.equal(accLine.textContent, dom0.acc);
      assert.equal(accLine.title, dom0.accTitle);
      assert.equal(accMore.textContent, dom0.accMore);
      assert.equal(perfLine.textContent, dom0.perf);
      assert.equal(perfMore.textContent, dom0.more);
      assert.equal(perfRate.textContent, dom0.rate);
      assert.equal(detectorLine.textContent, dom0.health);
      assert.equal(detectorLine.title, dom0.healthTitle);
      assert.equal(posLine.textContent, dom0.pos);
      assert.equal(holdLine.textContent, dom0.hold);
      assert.equal(giftLine.textContent, dom0.gift);
      assert.equal(receiptSummary.textContent, dom0.rSummary);
      assert.equal(receiptStats.textContent, dom0.rStats);
      assert.equal(receiptPause.textContent, dom0.rPause);
      assert.equal(receiptReloads.textContent, dom0.rReloads);
      assert.equal(receiptHealth.textContent, dom0.rHealth);

      // Open, close and reopen: the unchanged expanded report reuses the cached JSON string.
      const stringifyBeforeOpen = stringifyCalls;
      perfBox.click();
      assert.equal(stringifyCalls, stringifyBeforeOpen + 1, 'the first open formats the report once');
      const statsJson = h.panel.diagFormatStats();
      assert.equal(statsJson.json, stats0.json + 1);
      const json0 = perfJson.textContent;
      const stringifyBeforeReopen = stringifyCalls;
      perfBox.click();
      perfBox.click();
      assert.equal(stringifyCalls, stringifyBeforeReopen, 'reopening an unchanged report does not stringify again');
      assert.equal(h.panel.diagFormatStats().json, statsJson.json);
      assert.equal(perfJson.textContent, json0);

      // Change every underlying input; the next repaint invalidates and reformats exactly those sections.
      accuracy = {
        attempts: 5, caught: 4, lost: 1, catchRate: 0.8, presses: 5, pressAccepted: 4, pressRejected: 1,
        byWidth: [{ band: 'narrow', caught: 2, attempts: 3 }],
        pressVerdicts: { observed: { total: 5, accepted: 4 }, assumed: { total: 1 }, timing: { total: 1 } },
      };
      perf = {
        frames: 120, fps: 59, p50: 11, p95: 21, worst: 33,
        rates: {
          snapshot: { msPerSec: 14.4 }, findBubble: { msPerSec: 4.2 },
          lockDial: { msPerSec: 1.9 }, findCatch: { msPerSec: 0.8 },
        },
      };
      health = {
        state: 'degraded', reason: 'dial-invalid', severity: 'medium', action: 'center the dial',
        channels: {
          prompt: { state: 'ok' },
          dial: { state: 'degraded', lastR: 44 },
          card: { state: 'ok' },
          readback: { state: 'ok', ui: { path: 'gl' }, snapshot: { path: 'gl' } },
        },
        findings: [{ channel: 'dial', code: 'dial-invalid', action: 'center the dial', evidence: { lastReason: 'jump' } }],
        silenceMs: 5200, viewScale: 3,
      };
      pos = { x: 14, y: 25, seat: 'pier', anim: 'standing', cameraLeft: 5.2 };
      missingAttempt = { parseWhy: 'empty', shapeWhy: null, cardFrac: null, sinceDialCloseMs: 9100 };
      giftState = {
        open: true, blocked: true, stage: 'blocked', reason: 'claim-not-town-key',
        blockedMs: 9000, retries: 2, escaped: true, escapeReason: 'claim-click-failed',
        dialog: { text: 'Gift box — claim your Town Key', controls: [
          { text: 'Claim Town Key', className: 'cozy-btn primary' },
          { text: 'Close', className: 'cozy-btn ghost' },
        ] },
      };
      const nextRunAt = Date.now() - 140000;
      h.panel.dispatch({ type: 'start', at: nextRunAt });
      h.panel.dispatch({ type: 'stop', at: nextRunAt + 120000, reason: 'user' });
      paints = h.panel.tickPerf().paints;
      await waitFor(() => h.panel.tickPerf().paints > paints, 'the changed Diagnostics paint', 6000);
      const stats1 = h.panel.diagFormatStats();
      assert.ok(stats1.perf > stats0.perf, 'a changed frame/accuracy value reformats the perf lines');
      assert.ok(stats1.health > stats0.health, 'a changed health value reformats the Detector line and title');
      assert.ok(stats1.rows > stats0.rows, 'a changed row value reformats that row only');
      assert.ok(stats1.receipt > stats0.receipt, 'a changed receipt reformats the receipt rows');
      assert.equal(accLine.textContent, 'Caught 4 of 5 · 80%');
      assert.equal(perfLine.textContent, '59 fps · 11 ms typical · 21 ms slow · 33 ms worst');
      assert.equal(perfMore.textContent, 'per second: scan 14 · bubble 4');
      assert.equal(perfRate.textContent, 'dial 2 · card 1 ms');
      assert.equal(detectorLine.textContent, 'Detector: degraded · prompt ok · dial weak · gl/gl');
      assert.ok(/center the dial/.test(detectorLine.title) && /dial-invalid=jump/.test(detectorLine.title));
      assert.equal(posLine.textContent, 'player 14, 25 · seat pier · standing · cam 5');
      assert.equal(holdLine.textContent, 'last hold: no card text at all · 9.1 s after the dial');
      assert.equal(giftLine.textContent, 'gift: blocked · reason=claim-not-town-key · age=9s · retries=2 · escaped=claim-click-failed · dialog="Gift box — claim your Town Key" · controls=Claim Town Key [cozy-btn], Close [cozy-btn]');
      assert.notEqual(receiptSummary.textContent, dom0.rSummary, 'a new receipt updates the summary');
      assert.notEqual(receiptStats.textContent, dom0.rStats, 'a new receipt updates the stats row');

      // Reopening after the inputs changed rebuilds the JSON once with the new values.
      const stringifyBeforeFinal = stringifyCalls;
      perfBox.click();
      perfBox.click();
      assert.equal(stringifyCalls, stringifyBeforeFinal + 1, 'changed underlying values invalidate the cached report');
      const rep = JSON.parse(perfJson.textContent);
      assert.equal(rep.accuracy.caught, 4);
      assert.equal(rep.perf.fps, 59);
      assert.equal(rep.detectorHealth.state, 'degraded');
      assert.equal(rep.calibration.status, 'ok');
    } finally {
      h.window.JSON.stringify = originalStringify;
    }
  } finally {
    closePanel(h);
  }
});

/**
 * Real Diagnostics path for the cache proof: the core's own F.healthKey, F.perfKey,
 * F.detectorHealth, F.perf, F.accuracy, report helpers and F.calibrate slices, plus the real
 * src/detector-health.js health()/inputKey(), src/diagnostics.js doctor()/pressVerdictReport(),
 * and src/vision.js readbackStatus(). Only call-count wrappers sit around the real functions.
 * Nothing returns constant report objects: changing detectorStats or stats changes the real
 * report and the rendered Detector/Perf lines.
 */
function makeRealHealthCore() {
  const CORE = fs.readFileSync(path.join(__dirname, '..', 'autofish.js'), 'utf8');
  function between(start, end) {
    const a = CORE.indexOf(start);
    assert.ok(a >= 0, 'core marker ' + start);
    const b = CORE.indexOf(end, a + start.length);
    assert.ok(b > a, 'core end marker ' + end);
    return CORE.slice(a, b);
  }
  const detectorStats = {
    prompt: { hits: 0, confirmed: 0, refused: 0, glyphRefused: 0, tagBlocked: 0, lastPath: null },
    dial: { attempts: 0, hits: 0, memoHits: 0, samples: 0, invalid: 0, lastInvalid: null, anywhereTries: 0, anywhereFails: 0, lastR: null, lastAt: null, lastFailAt: null },
    card: { checks: 0, gateHits: 0, boxHits: 0, shapeHits: 0, parseFails: 0, parseFailStreak: 0, lastParseWhy: null, textFallbacks: 0 },
  };
  const perf = {
    gaps: new Array(100).fill(16.7), gapsRev: 1, n: 100, last: 0, startedAt: 990000, stoppedAt: 0,
    snap: 124, snapN: 10, bubble: 36, bubbleN: 2, bubbleFinds: 0, bubbleSnapCalls: 0,
    bubbleBandHits: 0, bubbleBandMisses: 0, bubbleRotations: 0, bubbleCastHits: 0,
    bubbleReelHits: 0, bubbleBoxHits: 0, bubbleAltHits: 0, bubbleAnywhereHits: 0,
    bubbleMisses: 0, bubbleFallbackGated: 0,
    lock: 12, lockN: 1, sample: 0, sampleN: 0, card: 4, cardN: 1,
    readN: 0, readGL: 0, read2d: 0, readMB: 0, allocMB: 0, snapGL: 0, snap2d: 0,
    snapCache: 0, snapReal: 0, snapPhaseN: 0, snapDraw: 0, snapUp: 0, snapRead: 0, snapCmp: 0,
    ltN: 0, ltMax: 0, ltRing: [],
    lockMemo: 0, lockMemoN: 0, lockMemoSkipped: 0, lockMemoCold: 0,
    lockGrab: 0, lockMask: 0, lockScan: 0, lockRefine: 0,
  };
  const F = {
    version: 'health-proof', running: true, paused: false, hidden: false, stalled: false,
    needsSeat: false, giftOpen: false, giftBlocked: false, typing: false, resultMissing: false,
    startedAt: 999000, lastBubbleAt: 999000, geoAt: 999000, lastTickAt: 999000,
    _postRender: true, cardWait: true, bubblePrev: null, attempt: null, attempts: [],
    profileOpen: function () { return false; }, travelActive: function () { return false; },
    stats: {
      attempts: 2, presses: 2, caught: 2, lost: 0, pressAccepted: 2, pressRejected: 0,
      holdPassesMax: 0, shapeHits: 0,
      pressVerdicts: {
        observed: { accepted: 2, rejected: 0 },
        assumed: { accepted: 0, rejected: 0 },
        timing: { accepted: 0, rejected: 0 },
      },
    },
    widths: { narrow: { band: 'narrow', attempts: 2, caught: 1, lost: 1, presses: 2, accepted: 2, rejected: 0, dialHits: 1, dialMisses: 1 } },
    bands: {}, arms: {}, rarities: {},
  };
  const glHealth = Vision.createReadbackState();
  const sglHealth = Vision.createReadbackState();
  const scaledHealth = Vision.createReadbackState();
  const sandbox = {
    F: F,
    detectorStats: detectorStats,
    perf: perf,
    now: function () { return 1000000; },
    detectorHealthApi: DetectorHealth,
    lastCalibration: { status: 'ok', advice: 'palette matches the reference dial; no retune needed', baseline: false, thresholds: DetectorHealth.THRESHOLDS, drift: { wedge: null, base: null, rim: null, pin: null } },
    viewScaleNow: function () { return 3; },
    document: { visibilityState: 'visible' },
    realVisible: function () { return sandbox.document.visibilityState === 'visible'; },
    pipActive: function () { return false; },
    readbackStatus: Vision.readbackStatus,
    readScaleFor: Vision.readScaleFor,
    perfRates: Timing.perfRates,
    pressVerdictReport: Diagnostics.pressVerdictReport,
    TIER_ORDER: [],
    canvasDpr: function () { return 1; },
    uiCssSize: function () { return null; },
    uiCanvas: {},
    glCtx: {},
    sgl: {},
    glHealth: glHealth,
    sglHealth: sglHealth,
    scaledHealth: scaledHealth,
  };
  sandbox.doctor = Diagnostics.doctor;
  vm.runInNewContext([
    'var glBuf = null; var scanCompiled = true; var scanCompileError = null;',
    between('function longTaskReport()', '  /**\n   * Cheap cache key for renderPerf()'),
    between('function doctorInputs(', '\n  F.doctor = function'),
    between('F.bandReport = function ()', '\n  /**\n   * Per-arm performance'),
    between('F.armReport = function ()', '\n  /** Fish attempts caught/lost per dial-width band'),
    between('F.widthReport = function () {', '\n  /**\n   * Caught fish per rarity'),
    between('F.rarityReport = function ()', '\n  /**\n   * The calibration surface'),
    between('F.accuracy = function ()', '\n  /**\n   * The catch ledger'),
    between('F.healthKey = function (opts)', '\n  /**\n   * Read-only health projection'),
    between('F.perfKey = function ()', '\n  /**\n   * Frame budget and per-detector cost'),
    between('F.detectorHealth = function (opts)', '/** Apply numeric timing knobs'),
    between('F.perf = function ()', '\n  surfaces();'),
    'this.healthKey = F.healthKey;',
    'this.perfKey = F.perfKey;',
    'this.doctorInputs = doctorInputs;',
    'this.rawPerf = F.perf;',
    'this.rawAccuracy = F.accuracy;',
  ].join('\n'), sandbox);
  const rawPerf = sandbox.rawPerf;
  const rawAccuracy = sandbox.rawAccuracy;
  let healthRebuilds = 0;
  let healthPerfCalls = 0;
  let healthDoctorCalls = 0;
  let countHealth = false;
  F.perf = function () {
    if (countHealth) healthPerfCalls++;
    return rawPerf();
  };
  F.doctor = function (perfReport) {
    if (countHealth) healthDoctorCalls++;
    const p = perfReport || F.perf();
    return Diagnostics.doctor(sandbox.doctorInputs(p, 1000000));
  };
  return {
    F: F,
    detectorStats: detectorStats,
    healthKey: sandbox.healthKey,
    perfKey: sandbox.perfKey,
    perf: function () { return rawPerf(); },
    accuracy: function () { return rawAccuracy(); },
    perfState: perf,
    doctor: function () { return Diagnostics.doctor(sandbox.doctorInputs(rawPerf(), 1000000)); },
    detectorHealth: function (opts) {
      // The 5 s guard timer also reads detectorHealthNow for dial recovery; count only the
      // Diagnostics paint path so long real-path steps stay deterministic.
      const fromPaint = String(new Error().stack || '').indexOf('renderDetectorHealth') >= 0;
      if (fromPaint) healthRebuilds++;
      const prev = countHealth;
      countHealth = fromPaint;
      try { return F.detectorHealth(opts); } finally { countHealth = prev; }
    },
    stats: function () {
      return { rebuilds: healthRebuilds, perfCalls: healthPerfCalls, doctorCalls: healthDoctorCalls };
    },
  };
}

test('unchanged Diagnostics repaint with a real health path rebuilds no health report and formats nothing', async () => {
  const real = makeRealHealthCore();
  const h = await mountPanel();
  try {
    const baseStatus = h.window.__fish.status();
    let statusReads = 0;
    h.window.__fish.status = () => Object.assign({}, baseStatus, {
      running: true,
      stats: Object.assign({}, baseStatus.stats, { bubbles: ++statusReads }),
    });
    let callOrder = [];
    h.window.__fish.healthKey = (opts) => { callOrder.push('healthKey'); return real.healthKey(opts); };
    h.window.__fish.perfKey = () => { callOrder.push('perfKey'); return real.perfKey(); };
    h.window.__fish.detectorHealth = real.detectorHealth;
    let panelPerfCalls = 0;
    let panelAccuracyCalls = 0;
    let panelDoctorCalls = 0;
    h.window.__fish.perf = () => { callOrder.push('perf'); panelPerfCalls++; return real.perf(); };
    h.window.__fish.accuracy = () => { callOrder.push('accuracy'); panelAccuracyCalls++; return real.accuracy(); };
    h.window.__fish.doctor = () => { panelDoctorCalls++; return real.doctor(); };
    h.window.__fish.calibration = () => null;
    openSection(h, 'Diagnostics');
    h.panel.dispatch({ type: 'config', patch: { mode: 'flow' } });
    h.panel.dispatch({ type: 'start', at: Date.now() });
    let paints = h.panel.tickPerf().paints;
    await waitFor(() => h.panel.tickPerf().paints > paints, 'the first real-health Diagnostics paint', 6000);
    const perfBox = h.root.querySelector('.perfbox');
    const detectorLine = perfBox.querySelector('.detector');
    const perfNodes = perfBox.querySelectorAll('.perf');
    const perfLine = perfNodes[0];
    const accLine = perfNodes[1];
    const accMore = perfNodes[2];
    assert.ok(detectorLine.textContent.startsWith('Detector: '), detectorLine.textContent);
    assert.match(detectorLine.title, /silence 1 s/, detectorLine.title);
    assert.equal(accLine.textContent, 'Caught 2 of 2 · 100%');
    assert.match(accMore.textContent, /rare dials 1 of 2 · 2 of 2 presses landed/);
    assert.match(accMore.title, /\(0 inferred verdicts excluded\)/);
    assert.match(perfLine.textContent, /^\d+(?:\.\d+)? fps · 16\.7 ms typical/);
    assert.ok(callOrder.includes('perfKey') && callOrder.includes('perf') && callOrder.includes('accuracy'),
      'the first paint called the cheap perf key and the real sources');
    assert.ok(callOrder.indexOf('perfKey') < callOrder.indexOf('perf'),
      'runtime order: perfKey runs before F.perf()');
    assert.ok(callOrder.indexOf('perfKey') < callOrder.indexOf('accuracy'),
      'runtime order: perfKey runs before F.accuracy()');
    assert.ok(real.stats().rebuilds >= 1, 'the first paint built the real health report');
    const stats0 = h.panel.diagFormatStats();
    const source0 = real.stats();
    const perfCalls0 = panelPerfCalls;
    const accCalls0 = panelAccuracyCalls;
    const docCalls0 = panelDoctorCalls;
    const line0 = detectorLine.textContent;
    const title0 = detectorLine.title;
    callOrder = [];
    paints = h.panel.tickPerf().paints;
    await waitFor(() => h.panel.tickPerf().paints > paints, 'the unchanged real-health Diagnostics paint', 6000);
    assert.ok(callOrder.includes('perfKey'), 'the unchanged repaint still checked the cheap perf key');
    assert.ok(!callOrder.includes('perf') && !callOrder.includes('accuracy'),
      'the unchanged repaint never called F.perf() or F.accuracy()');
    assert.equal(real.stats().rebuilds, source0.rebuilds, 'unchanged repaint rebuilt no health report');
    assert.equal(real.stats().perfCalls, source0.perfCalls, 'unchanged repaint called no health F.perf()');
    assert.equal(real.stats().doctorCalls, source0.doctorCalls, 'unchanged repaint called no health F.doctor()');
    assert.equal(panelPerfCalls, perfCalls0, 'unchanged repaint called no panel F.perf()');
    assert.equal(panelAccuracyCalls, accCalls0, 'unchanged repaint called no panel F.accuracy()');
    assert.equal(panelDoctorCalls, docCalls0, 'unchanged repaint called no panel F.doctor()');
    assert.deepEqual(h.panel.diagFormatStats(), stats0, 'unchanged repaint formatted no Diagnostics strings or JSON');
    assert.equal(detectorLine.textContent, line0);
    assert.equal(detectorLine.title, title0);

    // Live frame counters, sub-display accuracy counters, and a sub-whole-ms rate change cannot
    // alter the displayed Perf row: they must not rebuild either report or reformat anything.
    const perfLine0 = perfLine.textContent;
    const accLine0 = accLine.textContent;
    const accMore0 = accMore.textContent;
    const accMoreTitle0 = accMore.title;
    real.perfState.n += 1;
    real.perfState.gapsRev += 1;
    real.perfState.snap = 121; // 12.1 ms/s still displays as the same 12 ms/s
    real.F.stats.attempts = 5;
    real.F.stats.presses = 5;
    real.F.stats.pressAccepted = 4;
    real.F.stats.pressRejected = 1;
    callOrder = [];
    paints = h.panel.tickPerf().paints;
    await waitFor(() => h.panel.tickPerf().paints > paints, 'the live-raw-counter Diagnostics paint', 6000);
    assert.ok(callOrder.includes('perfKey'), 'the raw-counter repaint checked the cheap perf key');
    assert.ok(!callOrder.includes('perf') && !callOrder.includes('accuracy'),
      'the raw-counter repaint never called F.perf() or F.accuracy()');
    assert.equal(real.stats().rebuilds, source0.rebuilds, 'raw counters and sub-ms rate do not rebuild the health report');
    assert.equal(panelPerfCalls, perfCalls0, 'raw counters and sub-ms rate do not call the panel F.perf()');
    assert.equal(panelAccuracyCalls, accCalls0, 'raw counters and sub-ms rate do not call the panel F.accuracy()');
    assert.equal(panelDoctorCalls, docCalls0, 'raw counters and sub-ms rate do not rebuild the chip doctor');
    assert.deepEqual(h.panel.diagFormatStats(), stats0, 'raw counters and sub-ms rate format no Diagnostics strings or JSON');
    assert.equal(perfLine.textContent, perfLine0);
    assert.equal(accLine.textContent, accLine0);
    assert.equal(accMore.textContent, accMore0);
    assert.equal(accMore.title, accMoreTitle0);
    assert.equal(detectorLine.textContent, line0);

    // Change a real detector counter: the computed key changes, the real report rebuilds once,
    // the line/title reformats, and the panel perf cache stays on the unchanged key.
    const beforeChange = real.stats();
    real.detectorStats.dial.invalid = 4;
    real.detectorStats.dial.samples = 6;
    real.detectorStats.dial.lastInvalid = 'jump';
    paints = h.panel.tickPerf().paints;
    await waitFor(() => h.panel.tickPerf().paints > paints, 'the changed real-health Diagnostics paint', 6000);
    const afterChange = real.stats();
    assert.equal(afterChange.rebuilds, beforeChange.rebuilds + 1, 'a changed input rebuilt the health report once');
    assert.equal(afterChange.perfCalls, beforeChange.perfCalls + 1, 'the rebuild used one F.perf() snapshot');
    assert.equal(afterChange.doctorCalls, beforeChange.doctorCalls + 1, 'the rebuild used one F.doctor() verdict');
    assert.equal(panelPerfCalls, perfCalls0, 'an unrelated health change does not rebuild the perf report');
    assert.equal(panelDoctorCalls, docCalls0 + 1, 'the changed cache key rebuilds the one chip doctor call');
    assert.ok(h.panel.diagFormatStats().health > stats0.health, 'a changed health input reformats the Detector line');
    assert.notEqual(detectorLine.textContent, line0);
    assert.notEqual(detectorLine.title, title0);
    assert.match(detectorLine.title, /dial-invalid=jump/, detectorLine.title);
    assert.equal(detectorLine.textContent, 'Detector: degraded · prompt ok · dial weak · gl/gl');

    // Each displayed Perf input changes the computed key: the real Perf row rebuilds its
    // accuracy/perf report and reformats, while the unchanged Detector row and chip doctor
    // cache do not rebuild. The accuracy title step proves a title-only change also reformats.
    const beforePerfChange = real.stats();
    const formatsAfterHealth = h.panel.diagFormatStats();
    const lineBeforePerf = detectorLine.textContent;
    let perfSteps = 0;
    const expectPerfStep = async (label) => {
      callOrder = [];
      const stepPaints = h.panel.tickPerf().paints;
      await waitFor(() => h.panel.tickPerf().paints > stepPaints, label, 6000);
      perfSteps++;
      assert.ok(callOrder.includes('perfKey') && callOrder.includes('perf') && callOrder.includes('accuracy'),
        label + ': checks perfKey and calls both real sources');
      assert.ok(callOrder.indexOf('perfKey') < callOrder.indexOf('perf'),
        label + ': runtime order perfKey before F.perf()');
      assert.ok(callOrder.indexOf('perfKey') < callOrder.indexOf('accuracy'),
        label + ': runtime order perfKey before F.accuracy()');
      assert.equal(panelPerfCalls, perfCalls0 + perfSteps, label + ': one real panel F.perf() rebuild');
      assert.equal(panelAccuracyCalls, accCalls0 + perfSteps, label + ': one real panel F.accuracy() rebuild');
      assert.equal(real.stats().rebuilds, beforePerfChange.rebuilds, label + ': no health report rebuild');
      assert.equal(panelDoctorCalls, docCalls0 + 1, label + ': no chip doctor rebuild');
      assert.equal(h.panel.diagFormatStats().perf, formatsAfterHealth.perf + perfSteps, label + ': one Perf reformat');
      assert.equal(h.panel.diagFormatStats().health, formatsAfterHealth.health, label + ': no Detector reformat');
      assert.equal(detectorLine.textContent, lineBeforePerf, label + ': Detector line stays unchanged');
    };

    const perfLineBefore = perfLine.textContent;
    const accLineBefore = accLine.textContent;
    const accMoreBefore = accMore.textContent;
    real.perfState.gaps[0] = 30;
    await expectPerfStep('the changed frame gap paint');
    assert.notEqual(perfLine.textContent, perfLineBefore, 'a changed frame gap reformats the Perf line');
    assert.match(perfLine.textContent, /30 ms worst/);
    assert.equal(accLine.textContent, accLineBefore);
    assert.equal(accMore.textContent, accMoreBefore);
    const perfLineAfterGap = perfLine.textContent;

    // Move p95 only: redistribute gaps so the sum (fps), median and maximum stay the same while
    // the p95 gap changes. A percentile-only display change must rebuild and reformat once.
    for (let i = 1; i <= 4; i++) real.perfState.gaps[i] = 17.2;
    for (let i = 5; i <= 24; i++) real.perfState.gaps[i] = 16.6;
    await expectPerfStep('the changed p95 percentile paint');
    const perfLineAfterP95 = perfLine.textContent;
    assert.equal(perfLineAfterGap, '59.4 fps · 16.7 ms typical · 16.7 ms slow · 30 ms worst');
    assert.notEqual(perfLineAfterP95, perfLineAfterGap, 'the p95-only change must change the displayed Perf text');
    assert.equal(perfLineAfterP95, '59.4 fps · 16.7 ms typical · 17.2 ms slow · 30 ms worst',
      'only the displayed p95 changes; fps, p50 and worst stay identical');
    assert.equal(accLine.textContent, accLineBefore);
    assert.equal(accMore.textContent, accMoreBefore);

    real.F.stats.caught = 3;
    real.F.stats.attempts = 3;
    await expectPerfStep('the changed caught-count paint');
    assert.equal(accLine.textContent, 'Caught 3 of 3 · 100%');
    assert.equal(perfLine.textContent, perfLineAfterP95);
    assert.equal(accMore.textContent, accMoreBefore);
    assert.match(accMore.title, /\(0 inferred verdicts excluded\)/);
    const accLineAfterCaught = accLine.textContent;

    real.F.widths.narrow.caught = 2;
    await expectPerfStep('the changed narrow-dial paint');
    assert.equal(accMore.textContent, 'rare dials 2 of 2 · 2 of 2 presses landed');
    assert.equal(accLine.textContent, accLineAfterCaught);
    assert.equal(perfLine.textContent, perfLineAfterP95);
    const accMoreAfterNarrow = accMore.textContent;
    const titleBeforeInferred = accMore.title;

    real.F.stats.pressVerdicts.assumed.accepted = 1;
    await expectPerfStep('the changed accuracy-title paint');
    assert.notEqual(accMore.title, titleBeforeInferred, 'a changed inferred count reformats the Perf title');
    assert.match(accMore.title, /\(1 inferred verdicts excluded\)/);
    assert.equal(accMore.textContent, accMoreAfterNarrow);
    assert.equal(accLine.textContent, accLineAfterCaught);
    assert.equal(perfLine.textContent, perfLineAfterP95);
  } finally {
    closePanel(h);
  }
});

test('Diagnostics rows and the chip doctor check their cheap key before any expensive source', () => {
  const healthStart = PANEL.indexOf('function renderDetectorHealth() {');
  assert.ok(healthStart >= 0);
  const healthKey = PANEL.indexOf('f.healthKey({', healthStart);
  const healthNow = PANEL.indexOf('h = detectorHealthNow(', healthStart);
  assert.ok(healthKey > healthStart && healthKey < healthNow, 'renderDetectorHealth asks healthKey before detectorHealthNow');
  const perfStart = PANEL.indexOf('function renderPerf() {');
  assert.ok(perfStart >= 0);
  const perfKey = PANEL.indexOf('var pk = f.perfKey();', perfStart);
  const accuracy = PANEL.indexOf('f.accuracy()', perfStart);
  const perfCall = PANEL.indexOf('sharedPaintPerf()', perfStart);
  assert.ok(perfKey > perfStart && perfKey < accuracy && perfKey < perfCall,
    'renderPerf asks perfKey before accuracy and the shared perf snapshot');
  const chipStart = PANEL.indexOf('var fdoc = null;');
  assert.ok(chipStart >= 0);
  const chipKey = PANEL.indexOf('fdoc.healthKey({', chipStart);
  const chipDoctor = PANEL.indexOf('fdoc.doctor()', chipStart);
  assert.ok(chipKey > chipStart && chipKey < chipDoctor, 'the chip doctor calls healthKey before doctor');
});

test('a paint shares one F.perf() snapshot between renderPerf and renderDetectorHealth', async () => {
  const h = await mountPanel();
  try {
    const baseStatus = h.window.__fish.status();
    let reads = 0;
    h.window.__fish.status = () => Object.assign({}, baseStatus, {
      running: true,
      stats: Object.assign({}, baseStatus.stats, { bubbles: ++reads }),
    });
    let perfKey = 'p1', healthKey = 'h1';
    let perfCalls = 0, accuracyCalls = 0;
    const sharedReport = { frames: 12, fps: 60, p50: 16, p95: 17, worst: 18, rates: {} };
    const seenPerf = [];
    h.window.__fish.perfKey = () => perfKey;
    h.window.__fish.healthKey = () => healthKey;
    h.window.__fish.perf = () => { perfCalls++; return sharedReport; };
    h.window.__fish.accuracy = () => { accuracyCalls++; return { attempts: 0, presses: 0 }; };
    h.window.__fish.doctor = () => null;
    h.window.__fish.detectorHealth = (opts) => {
      seenPerf.push(opts && opts.perf);
      return {
        state: 'healthy', channels: {
          prompt: { state: 'ok' }, dial: { state: 'ok' }, card: { state: 'ok' },
          readback: { state: 'ok', ui: { path: 'gl' }, snapshot: { path: 'gl' } },
        },
        findings: [], silenceMs: 1000, viewScale: 3,
      };
    };
    let paints = h.panel.tickPerf().paints;
    h.panel.dispatch({ type: 'config', patch: { mode: 'flow' } });
    h.panel.dispatch({ type: 'start', at: Date.now() });
    await waitFor(() => h.panel.tickPerf().paints > paints, 'the shared-report paint', 6000);
    assert.equal(perfCalls, 1, 'both Diagnostics reports share one F.perf() snapshot');
    assert.equal(accuracyCalls, 1, 'accuracy is read once');
    assert.equal(seenPerf[seenPerf.length - 1], sharedReport, 'renderDetectorHealth received the shared report');

    // A health-only key change must not fetch a panel perf report for the health row.
    healthKey = 'h2';
    paints = h.panel.tickPerf().paints;
    h.panel.dispatch({ type: 'tick', at: Date.now(), visible: true, catches: 0, errors: 0, todayMs: 0 });
    await waitFor(() => h.panel.tickPerf().paints > paints, 'the health-only paint', 6000);
    assert.equal(perfCalls, 1, 'health-only change does not call the panel F.perf()');
    assert.equal(seenPerf[seenPerf.length - 1], undefined, 'health-only rebuild falls back to the core snapshot');

    // A perf-only key change does not rebuild the health row.
    const seenBefore = seenPerf.length;
    perfKey = 'p2';
    paints = h.panel.tickPerf().paints;
    h.panel.dispatch({ type: 'tick', at: Date.now(), visible: true, catches: 0, errors: 0, todayMs: 0 });
    await waitFor(() => h.panel.tickPerf().paints > paints, 'the perf-only paint', 6000);
    assert.equal(perfCalls, 2, 'the perf row fetches its own report on a perf-key change');
    assert.equal(seenPerf.length, seenBefore, 'the health row reused its cached report');
  } finally {
    closePanel(h);
  }
});

test('Detector health unavailable, null, throwing and health-error fallbacks retry on every paint', async () => {
  let calls = 0;
  const healthy = {
    state: 'healthy', reason: 'signals-current', severity: 'ok', action: 'no action needed',
    channels: {
      prompt: { state: 'ok' }, dial: { state: 'ok' }, card: { state: 'ok' },
      readback: { state: 'ok', ui: { path: 'gl' }, snapshot: { path: 'gl' } },
    },
    findings: [], silenceMs: 1000, viewScale: 3,
  };
  const h = await mountPanel();
  try {
    const baseStatus = h.window.__fish.status();
    let statusReads = 0;
    h.window.__fish.status = () => Object.assign({}, baseStatus, {
      stats: Object.assign({}, baseStatus.stats, { bubbles: ++statusReads }),
    });
    h.window.__fish.healthKey = () => 'stable-key';
    h.window.__fish.detectorHealth = () => {
      // The 5 s guard timer also reads detectorHealthNow for dial recovery; count only the
      // Diagnostics paint path so the retry sequence is deterministic.
      const stack = String(new Error().stack || '');
      if (stack.indexOf('renderDetectorHealth') < 0) return healthy;
      calls++;
      if (calls === 1) {
        return { state: 'unavailable', reason: 'health-module-unavailable', severity: 'low', action: 'read __fish.doctor()', findings: [], channels: {} };
      }
      if (calls === 2) return null;
      if (calls === 3) throw new Error('temporary health failure');
      if (calls === 4) {
        return { state: 'unavailable', reason: 'health-error', severity: 'low', action: 'read __fish.doctor()', findings: [], channels: {} };
      }
      return healthy;
    };
    h.window.__fish.doctor = () => null;
    h.window.__fish.calibration = () => null;
    openSection(h, 'Diagnostics');
    const detectorLine = h.root.querySelector('.perfbox .detector');
    const stages = [
      ['unavailable health-module report', 'the unavailable-health paint'],
      ['null report', 'the null-health paint'],
      ['throwing source', 'the throwing-health paint'],
      ['unavailable health-error report', 'the health-error paint'],
    ];
    for (let i = 0; i < stages.length; i++) {
      let paints = h.panel.tickPerf().paints;
      await waitFor(() => h.panel.tickPerf().paints > paints, stages[i][1], 6000);
      assert.equal(calls, i + 1, stages[i][0] + ' is retried on this paint');
      assert.equal(detectorLine.textContent, '', stages[i][0] + ' does not pin a stale line');
    }
    let paints = h.panel.tickPerf().paints;
    await waitFor(() => h.panel.tickPerf().paints > paints, 'the recovered-health paint', 6000);
    assert.equal(calls, 5, 'the real healthy report is read on the next paint after the fallbacks');
    assert.equal(detectorLine.textContent, 'Detector: healthy · prompt ok · dial ok · gl/gl');
  } finally {
    closePanel(h);
  }
});

test('tickPerf attributes every tick phase with bounded samples', async () => {
  const h = await mountPanel();
  try {
    await waitFor(() => h.panel.tickPerf().calls > 0, 'the first tick after the boot frame', 2000);
    const report = h.panel.tickPerf();
    assert.ok(report.calls > 0, 'the initial mount tick is counted');
    assert.ok(Array.isArray(report.ring) && report.ring.length === Math.min(report.calls, 240), 'the ordered ring is reported with at most 240 samples');
    assert.ok(report.ring.every((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0), 'ring samples are finite non-negative numbers');
    assert.equal(report.ring[0], report.last, 'the newest sample is last in the ring');
    assert.deepEqual(Object.keys(report.phases).sort(), ['diag', 'discord', 'dispatch', 'focus', 'heal', 'heartbeat', 'render', 'stall', 'status']);
    assert.ok(report.p50 != null && report.p95 != null && report.worst >= 0, 'percentiles and worst are measured');
    for (const [name, phase] of Object.entries(report.phases)) {
      assert.ok(phase.totalMs >= 0, name + ' has a non-negative total');
      assert.ok(phase.avgMs == null || phase.avgMs >= 0, name + ' has a per-call average');
      assert.ok(phase.share >= 0, name + ' has a share');
    }
    assert.deepEqual(Object.keys(report.renderPhases).sort(),
      ['banner', 'controls', 'diag', 'layout', 'log', 'perf', 'receipt', 'status'],
      'render sub-phases are profiled separately');
    for (const [name, phase] of Object.entries(report.renderPhases)) {
      assert.ok(phase.totalMs >= 0, 'render phase ' + name + ' has a non-negative total');
      assert.ok(phase.avgPerPaintMs == null || phase.avgPerPaintMs >= 0, 'render phase ' + name + ' has an average');
    }
  } finally {
    closePanel(h);
  }
});

test('the first tick starts after the boot frame, and unmount before it starts nothing', async () => {
  const h = await mountPanel({ manualRaf: true });
  try {
    await waitFor(() => h.panel.mounted, 'the panel to finish mounting');
    assert.equal(h.panel.tickPerf().calls, 0, 'no tick runs before the boot frame');
    assert.ok(h.window.__rafQueue.filter(Boolean).length >= 1, 'the boot frame callback is queued');
    for (const cb of h.window.__rafQueue.slice()) { if (cb) cb(performance.now()); }
    assert.equal(h.panel.tickPerf().calls, 1, 'exactly the first tick ran from the boot frame');
  } finally {
    closePanel(h);
  }
  const h2 = await mountPanel({ manualRaf: true });
  try {
    await waitFor(() => h2.panel.mounted, 'the second panel to finish mounting');
    assert.equal(h2.panel.tickPerf().calls, 0, 'no tick before the frame');
    h2.panel.unmount();
    for (const cb of h2.window.__rafQueue.slice()) { if (cb) cb(performance.now()); }
    assert.equal(h2.panel.tickPerf().calls, 0, 'unmount cancels the pending first-tick frame');
  } finally {
    closePanel(h2);
  }
});

test('a status-only repaint performs no layout reads and attributes the render phases', async () => {
  const h = await mountPanel();
  try {
    const base = h.window.__fish.status();
    let bubbles = 0;
    h.window.__fish.status = () => Object.assign({}, base, {
      stats: Object.assign({}, base.stats, { bubbles: ++bubbles }),
    });
    const before = h.panel.tickPerf();
    const proto = h.window.Element.prototype;
    const original = proto.getBoundingClientRect;
    let reads = 0;
    proto.getBoundingClientRect = function () { reads++; return original.call(this); };
    try {
      await tick(1180);
    } finally {
      proto.getBoundingClientRect = original;
    }
    const after = h.panel.tickPerf();
    assert.ok(after.paints > before.paints, 'the status change scheduled a real paint');
    assert.equal(reads, 0, 'a layout-neutral repaint (and the place timer) performs no layout reads');
    assert.ok(after.renderPhases.status.totalMs >= 0);
    assert.ok(after.renderPhases.banner.totalMs >= 0);
  } finally {
    closePanel(h);
  }
});

test('an idle visible second performs no render work', async () => {
  const h = await mountPanel();
  try {
    await tick(1200);
    const before = h.panel.tickPerf();
    assert.ok(before.paints > 0, 'the initial dirty paint happened before the idle window');
    const renderBefore = before.phases.render.totalMs;
    await tick(1200);
    const after = h.panel.tickPerf();
    assert.ok(after.calls > before.calls, 'the tick kept running while idle');
    assert.equal(after.paints, before.paints, 'an unchanged idle second paints nothing');
    assert.equal(after.phases.render.totalMs, renderBefore, 'zero render time is attributed to that second');
    assert.ok(after.skips > before.skips, 'the skipped paint is counted: ' + JSON.stringify({ before: before.skips, after: after.skips, paints: [before.paints, after.paints], calls: [before.calls, after.calls] }));
  } finally {
    closePanel(h);
  }
});

test('an idle panel has no Last run row, and a stopped run creates one', async () => {
  const h = await mountPanel();
  try {
    openSection(h, 'Diagnostics');
    const box = h.root.querySelector('.receiptbox');
    assert.ok(box, 'the Last run container exists for a future run');
    assert.ok(box.classList.contains('hide'), 'idle shows no receipt');

    const at = Date.now();
    h.panel.dispatch({ type: 'start', at: at });
    h.panel.dispatch({ type: 'stop', at: at + 60_000, reason: 'user' });
    await tick(40);
    assert.equal(box.classList.contains('hide'), false, 'the stopped run shows a receipt');
    assert.ok(h.panel.lastReceipt(), 'the panel API carries the completed aggregate');
    assert.equal(h.panel.receipts().length, 1, 'one run is one receipt');
    assert.ok(h.window.localStorage.getItem(Receipt.keyFor('default')), 'the receipt is persisted under the profile key');
  } finally {
    closePanel(h);
  }
});

test('a malformed receipt key is ignored, and a full store still keeps the in-memory receipt', async () => {
  const h = await mountPanel({ receiptRaw: '{not json' });
  try {
    openSection(h, 'Diagnostics');
    const box = h.root.querySelector('.receiptbox');
    assert.ok(box.classList.contains('hide'), 'malformed storage reads as no receipt');

    Object.getPrototypeOf(h.window.localStorage).setItem = function () {
      throw new Error('quota exceeded');
    };
    const at = Date.now();
    h.panel.dispatch({ type: 'start', at: at });
    h.panel.dispatch({ type: 'stop', at: at + 30_000, reason: 'user' });
    await tick(40);
    assert.equal(box.classList.contains('hide'), false, 'the stopped run still renders without storage');
    assert.ok(h.panel.lastReceipt(), 'the in-memory aggregate survives a full store');
    assert.match(box.textContent, /storage quota exceeded/, 'the storage failure is visible in the row');
  } finally {
    closePanel(h);
  }
});

test('receipt counts agree with the current run, not stale exportRun history', async () => {
  const h = await mountPanel();
  try {
    const at = Date.now();
    h.window.__fish.exportRun = () => JSON.stringify({
      version: '3.9.98', profile: 'default',
      run: { attempts: 5, caught: 3, lost: 2, catchRate: 3 / 5 },
      attempts: [
        { verdict: 'caught', species: 'Old Fish', rarity: 'Legendary', startAt: at - 20_000 },
        { verdict: 'lost', startAt: at - 19_000 },
        { verdict: 'caught', species: 'Tuna', rarity: 'Rare', startAt: at + 1_000 },
        { verdict: 'caught', species: 'Cod', rarity: 'Common', startAt: at + 2_000 },
        { verdict: 'lost', startAt: at + 3_000 },
      ],
    });
    h.panel.dispatch({ type: 'start', at: at });
    h.panel.dispatch({ type: 'stop', at: at + 60_000, reason: 'user' });
    await tick(30);
    const r = h.panel.lastReceipt();
    assert.ok(r);
    assert.equal(r.attempts, 3, 'only this run\'s attempts');
    assert.equal(r.catches, 2);
    assert.equal(r.losses, 1);
    assert.ok(Math.abs(r.catchRate - 2 / 3) < 1e-4);
    assert.equal(r.bestCatch.species, 'Tuna');
  } finally {
    closePanel(h);
  }
});

test('pause and resume transitions are recorded once with their reason and duration', async () => {
  const h = await mountPanel();
  try {
    const at = Date.now();
    h.panel.dispatch({ type: 'start', at: at });
    h.panel.dispatch({ type: 'pause', at: at + 10_000, reason: 'focus' });
    h.panel.dispatch({ type: 'resume', at: at + 40_000 });
    h.panel.dispatch({ type: 'stop', at: at + 60_000, reason: 'user' });
    await tick(30);
    const r = h.panel.lastReceipt();
    assert.ok(r);
    assert.equal(r.pauseMs, 30_000);
    assert.deepEqual(r.pauses, [{ reason: 'focus', ms: 30_000 }]);
    assert.equal(r.events.filter((e) => e.type === 'pause').length, 1);
    assert.equal(r.events.filter((e) => e.type === 'resume').length, 1);
    assert.equal(r.events.filter((e) => e.type === 'stop').length, 1);
  } finally {
    closePanel(h);
  }
});

test('a reload that did not continue the run is amended when the next run starts', async () => {
  const oldAt = Date.now() - 120_000;
  const draft = Receipt.summarize({
    session: { startedAt: oldAt, fishingMs: 60_000, mode: 'timed', stopReason: null },
    endedAt: oldAt + 60_000,
    run: { attempts: 1, caught: 1, lost: 0 },
    reloads: [{ at: oldAt + 30_000, reason: 'detector-blind', outcome: 'reloaded', continued: true }],
    open: true,
  });
  const h = await mountPanel({ receipts: [draft] });
  try {
    h.panel.dispatch({ type: 'start', at: Date.now() });
    await tick(30);
    const old = h.panel.receipts().find((r) => r.startedAt === oldAt);
    assert.ok(old);
    assert.equal(old.open, false, 'a new start closes the abandoned draft');
    assert.equal(old.reloads[0].continued, false, 'the restored run did not continue');
  } finally {
    closePanel(h);
  }
});

test('the Last run row is collapsed by default, then Copy and Download emit local JSON', async () => {
  const at = Date.now() - 120_000;
  const receipt = Receipt.summarize({
    version: '3.9.98', profile: 'default',
    session: { startedAt: at, fishingMs: 90_000, mode: 'timed', stopReason: 'duration' },
    endedAt: at + 120_000,
    run: { attempts: 2, caught: 1, lost: 1, catchRate: 0.5 },
    attempts: [
      { verdict: 'caught', species: 'Tuna', rarity: 'Rare', startAt: at + 1000 },
      { verdict: 'lost', startAt: at + 2000 },
    ],
    bestCatch: { species: 'Tuna', rarity: 'Rare', weightKg: 9.5, at: at + 1000 },
    events: [{ at: at + 5000, type: 'pause', reason: 'focus', ms: 30_000 }],
    reloads: [{ at: at + 60_000, reason: 'result-missing', outcome: 'reloaded', continued: true }],
    guard: { revives: 0, tickErrors: 0, doctor: 'ok' },
    blind: { warning: false },
  });
  const h = await mountPanel({ receipts: [receipt] });
  try {
    openSection(h, 'Diagnostics');
    const box = h.root.querySelector('.receiptbox');
    const head = box.querySelector('.receipt-head');
    const body = box.querySelector('.receipt-body');
    assert.equal(box.classList.contains('hide'), false, 'the stored stopped run is visible in the section');
    assert.equal(head.getAttribute('aria-expanded'), 'false', 'the row starts collapsed');
    assert.equal(body.getAttribute('aria-hidden'), 'true');
    assert.match(head.textContent, /Last run/);
    assert.match(head.textContent, /1\/2 caught/);

    head.click();
    assert.equal(head.getAttribute('aria-expanded'), 'true', 'the row opens');
    assert.equal(body.getAttribute('aria-hidden'), 'false');
    assert.match(body.textContent, /Tuna 9.5 kg/, 'best catch is shown');
    assert.match(body.textContent, /a focus session is running 1 min/, 'pause time is grouped by reason');
    assert.match(body.textContent, /stuck catch same run/, 'reload reason and continuation are shown');
    assert.match(body.textContent, /v3\.9\.98/, 'the build version is shown');

    let copied = '';
    Object.defineProperty(h.window.navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text) => { copied = text; } },
    });
    const fetches = [];
    h.window.fetch = async (url) => { fetches.push(String(url)); return { ok: false, json: async () => ({}), text: async () => '' }; };
    const buttons = box.querySelectorAll('.receipt-btn');
    buttons[0].click();
    await tick(10);
    const parsed = JSON.parse(copied);
    assert.equal(parsed.startedAt, at);
    assert.equal(parsed.catches, 1);
    assert.equal(parsed.bestCatch.species, 'Tuna');
    assert.equal(fetches.length, 0, 'Copy is local only');

    let downloaded = null;
    h.window.HTMLAnchorElement.prototype.click = function () {
      downloaded = { href: this.href, download: this.download };
    };
    buttons[1].click();
    assert.ok(downloaded, 'Download creates and clicks an anchor');
    assert.match(downloaded.download, /^autofish-receipt-default-\d{4}-\d{2}-\d{2}\.json$/);
    assert.equal(fetches.length, 0, 'Download is local only');
  } finally {
    closePanel(h);
  }
});

test('a focus-session title change repaints the banner on the next tick', async () => {
  const h = await mountPanel();
  const doc = h.window.document;
  const oldTitle = doc.title;
  try {
    doc.title = 'FOCUS | lofi.town';
    await tick(1200);
    const banner = h.root.querySelector('.banner');
    assert.ok(banner, 'the status banner exists');
    assert.match(banner.textContent, /focus session active/, 'the focus note appeared without another state change');
    doc.title = oldTitle;
    await tick(1200);
    assert.doesNotMatch(banner.textContent, /focus session active/, 'the focus note cleared on the title change');
  } finally {
    doc.title = oldTitle;
    closePanel(h);
  }
});

test('a starved repair walk names the frame rate in the banner, not the van', async () => {
  const h = await mountPanel();
  try {
    const banner = h.root.querySelector('.banner');
    assert.ok(banner, 'the status banner exists');
    // A return walk belongs to a live run; a paused or idle panel never steps it.
    h.panel.dispatch({ type: 'start', at: Date.now() });
    setRunningStatus(h);
    let phase = 'walkLeft';
    let armed = false;
    // The live 2026-12-07 pass reported exactly this reason at 4.7-4.8 fps.
    h.window.__fish.travelState = () => ({
      phase,
      reason: phase === 'failed' ? 'the game is barely rendering (5 fps)' : null,
      label: 'Vivid Swamp seat',
    });
    // The failure lands inside a step, so one tick sees walkLeft before and failed after.
    h.window.__fish.travelStep = () => { if (armed) phase = 'failed'; };
    // A running core keeps reporting new counters, which is what repaints the idle panel.
    const base = h.window.__fish.status();
    let casts = 0;
    h.window.__fish.status = () => Object.assign({}, base, { stats: Object.assign({}, base.stats, { casts: casts++ }) });
    await tick(1300);
    armed = true;
    await tick(2600);
    assert.match(banner.textContent, /return to the Vivid Swamp seat failed — the game is barely rendering \(5 fps\); sit manually/);
    assert.doesNotMatch(banner.textContent, /did not reach the van/, 'a starved page is not blamed on the walk');
  } finally {
    closePanel(h);
  }
});

test('a sit-here fallback names the seat here in the done banner', async () => {
  const h = await mountPanel();
  try {
    const banner = h.root.querySelector('.banner');
    assert.ok(banner, 'the status banner exists');
    h.panel.dispatch({ type: 'start', at: Date.now() });
    setRunningStatus(h);
    let phase = 'sitHere';
    let armed = false;
    h.window.__fish.travelState = () => ({
      phase,
      reason: null,
      label: 'seat here in Fishing Pier',
    });
    h.window.__fish.travelStep = () => { if (armed) phase = 'done'; };
    // A running core keeps reporting new counters, which is what repaints the panel.
    const base = h.window.__fish.status();
    let casts = 0;
    h.window.__fish.status = () => Object.assign({}, base, { stats: Object.assign({}, base.stats, { casts: casts++ }) });
    await tick(1300);
    armed = true;
    await tick(2600);
    assert.match(banner.textContent, /back at the seat here in Fishing Pier · fishing/);
  } finally {
    closePanel(h);
  }
});

test('a failed sit-here fallback names the seat here and the reason in the banner', async () => {
  const h = await mountPanel();
  try {
    const banner = h.root.querySelector('.banner');
    assert.ok(banner, 'the status banner exists');
    h.panel.dispatch({ type: 'start', at: Date.now() });
    setRunningStatus(h);
    let phase = 'sitHere';
    let armed = false;
    h.window.__fish.travelState = () => ({
      phase,
      reason: phase === 'failed' ? 'no cast prompt' : null,
      label: 'seat here in Fishing Pier',
    });
    h.window.__fish.travelStep = () => { if (armed) phase = 'failed'; };
    const base = h.window.__fish.status();
    let casts = 0;
    h.window.__fish.status = () => Object.assign({}, base, { stats: Object.assign({}, base.stats, { casts: casts++ }) });
    await tick(1300);
    armed = true;
    await tick(2600);
    assert.match(banner.textContent, /return to the seat here in Fishing Pier failed — no cast prompt; sit manually/);
  } finally {
    closePanel(h);
  }
});

test('Pause stops an active return walk at once and Resume arms it again', async () => {
  const h = await mountPanel();
  try {
    h.window.localStorage.setItem('autofish.lastseat.v1:default', JSON.stringify({
      scene: 'winter-cottage', x: 382.6, y: 609.5, face: 'ArrowDown', at: 1,
    }));
    h.panel.dispatch({ type: 'start', at: Date.now() });
    setRunningStatus(h);
    const calls = { steps: 0, cancels: [], arms: [] };
    let active = true;
    const seated = false;
    h.window.__fish.travelActive = () => active;
    h.window.__fish.travelState = () => (active ? { spot: 'last-seat', phase: 'walkSeat', label: 'last seat in Winter Cottage' } : null);
    h.window.__fish.travelStep = () => { calls.steps++; };
    h.window.__fish.travelCancel = (reason) => { calls.cancels.push(reason); active = false; return true; };
    h.window.__fish.returnToSpot = (spotId) => { calls.arms.push(spotId); active = true; return true; };
    h.window.__fish.seatState = () => (seated ? true : null);
    h.window.__fish.findBubble = () => false;
    await tick(1200);
    assert.ok(calls.steps > 0, 'a running panel steps its return walk');

    const primary = h.root.querySelector('button.primary');
    assert.ok(primary, 'the Pause/Resume button exists');
    primary.click();
    assert.equal(h.panel.state().phase, 'paused');
    assert.equal(h.panel.state().pauseReason, 'user');
    assert.deepEqual(calls.cancels, ['paused'], 'Pause cancels the walk at once, which releases its held key');
    const stepsAtPause = calls.steps;
    await tick(1500);
    assert.equal(calls.steps, stepsAtPause, 'a paused panel never steps the return walk again');

    primary.click();
    assert.equal(h.panel.state().phase, 'running');
    assert.deepEqual(calls.arms, ['last-seat'], 'Resume arms the same spot again');
    assert.equal(active, true);
    h.panel.tick();
    assert.ok(calls.steps > stepsAtPause, 'the walk steps again after Resume');
  } finally {
    closePanel(h);
  }
});

test('Species is a collapsed local-ledger row after Trophy cards and before Catch history', async () => {
  const book = bookOf([
    { species: 'Tuna', at: Date.now() - 5000 },
    { species: 'Shiny Tuna', at: Date.now() - 4000 },
    { species: 'Blobfish', at: Date.now() - 3000 },
  ]);
  const h = await mountPanel({ log: () => summaryOf(book) });
  try {
    const trophy = h.root.querySelector('.trophy-bar');
    const box = h.root.querySelector('.speciesbox');
    const logbox = h.root.querySelector('.logbox');
    assert.ok(trophy && box && logbox, 'the collection rows rendered');
    assert.equal(trophy.nextElementSibling, box, 'Species is directly after Trophy cards');
    assert.equal(box.nextElementSibling, logbox, 'Species is directly before Catch history');

    const head = box.querySelector('.species-head');
    const body = box.querySelector('.species-body');
    assert.equal(box.classList.contains('hide'), false, 'the empty/populated row is never hidden by the tracker');
    assert.equal(head.getAttribute('aria-expanded'), 'false', 'the row starts collapsed');
    assert.equal(body.getAttribute('aria-hidden'), 'true');
    assert.match(head.textContent, /Species\s*2\/232 · 1%/, 'the head shows canonical completion, not ledger keys');
    const headCss = cssRule(h.root, '.species-head');
    assert.equal(headCss.style.getPropertyValue('min-height'), '28px', 'the collapsed head has a 28 px target');
    assert.equal(headCss.style.getPropertyValue('font-size'), '11px', 'the row uses the 11 px panel chrome');
    assert.equal(cssRule(h.root, '.species-missing').style.getPropertyValue('max-height'), '132px', 'the missing list is bounded');
    assert.equal(cssRule(h.root, '.species-missing').style.getPropertyValue('overflow'), 'auto', 'the missing list scrolls');

    head.click();
    assert.equal(head.getAttribute('aria-expanded'), 'true', 'click expands the row');
    assert.equal(body.getAttribute('aria-hidden'), 'false');
    assert.equal(box.classList.contains('open'), true);
    assert.equal(box.querySelectorAll('.species-tier').length, 8, 'all eight catalogue tiers render');
    assert.match(box.querySelector('.species-tier').textContent, /Common\s*0\/43/);
    assert.match(box.textContent, /Shiny 1 · Golden 0 · Unknown 0/);
    assert.equal(box.querySelectorAll('.species-loc').length, 4, 'only the four Town Almanac location rows render');
    const loc = (key) => box.querySelector('.species-loc[data-group="' + key + '"]');
    assert.match(loc('pier').textContent, /Fishing Pier\s*2\/58/);
    assert.match(loc('swamp').textContent, /Swamp\s*0\/61/);
    assert.match(loc('volcano').textContent, /Volcano\s*0\/51/);
    assert.match(loc('arctic').textContent, /Arctic\s*0\/46/);
    assert.equal(loc('pier').getAttribute('aria-label'), 'Fishing Pier: 2 of 58 caught');
    assert.equal(box.querySelector('.species-loc[data-group="event"]'), null, 'Event pages row is gone');
    assert.equal(box.querySelector('.species-loc[data-group="other"]'), null, 'Other row is gone');
    assert.doesNotMatch(box.textContent, /Events & other|Event pages/);
    const missingEl = box.querySelector('.species-missing');
    assert.match(missingEl.textContent, /^Missing 230 by group/);
    assert.equal(missingEl.tabIndex, 0, 'the bounded list is keyboard-focusable');
    assert.equal(missingEl.getAttribute('role'), 'region');
    assert.equal(missingEl.getAttribute('aria-label'), 'Missing species by location, scrollable list');
    assert.equal(box.querySelectorAll('.species-missing-group:not(.hide)').length, 8, 'all eight groups have missing names');
    const missingGroup = (id) => box.querySelector('.species-missing-group[data-group="' + id + '"]');
    assert.match(missingGroup('pier').textContent, /^Fishing Pier \(56\): /);
    assert.match(missingGroup('halloween').textContent, /^Halloween \(6\): .*Vampire Squid/);
    assert.match(missingGroup('christmas').textContent, /^Christmas \(6\): /);
    assert.match(missingGroup('special').textContent, /^Special \(3\): /);
    assert.equal(box.querySelector('.species-tier').getAttribute('aria-label'), 'Common: 0 of 43 caught');
    assert.match(box.textContent, /default · local ledger · game data not loaded/);
  } finally {
    closePanel(h);
  }
});

test('Species prefers the game collection and shows only the four locations', async () => {
  const missing = new Set([
    'Ignis Cephalopod', 'Lofee Bean Can', "Marlin's Boot", 'Pink Canny',
    'White Steel Eel', 'Gulper Eel', 'Red Handfish',
  ]);
  const caught = Ledger.SPECIES.map((row) => row[0]).filter((name) => !missing.has(name));
  const gameCompletion = Ledger.speciesCompletionFromNames(caught, { shiny: 49 });
  assert.equal(gameCompletion.caught, 225, 'the live game collection size');
  const localBook = bookOf([{ species: 'Tuna', at: Date.now() - 5000 }]);
  const summary = summaryOf(localBook);
  summary.gameCompletion = gameCompletion;
  summary.speciesSource = 'game';
  summary.speciesKey = 'game-test';
  const h = await mountPanel({ log: () => summary });
  try {
    const box = h.root.querySelector('.speciesbox');
    const head = box.querySelector('.species-head');
    assert.match(head.textContent, /Species\s*225\/232 · 97%/, 'the head uses the game collection, not the local ledger');
    assert.match(head.getAttribute('aria-label'), /game collection/);
    head.click();
    const tier = (name) => Array.from(box.querySelectorAll('.species-tier')).find((row) => row.querySelector('.species-tier-name').textContent === name);
    assert.match(tier('Common').textContent, /43\/43/);
    assert.match(tier('Legendary').textContent, /37\/42/);
    assert.match(tier('Secret').textContent, /8\/10/);
    assert.match(tier('Halloween').textContent, /6\/6/, 'Halloween is synced from the game collection');
    assert.match(tier('Christmas').textContent, /6\/6/);
    assert.equal(box.querySelectorAll('.species-loc').length, 4, 'only four location rows render');
    const loc = (key) => box.querySelector('.species-loc[data-group="' + key + '"]');
    assert.match(loc('pier').textContent, /Fishing Pier\s*56\/58/);
    assert.match(loc('swamp').textContent, /Swamp\s*60\/61/);
    assert.match(loc('volcano').textContent, /Volcano\s*50\/51/);
    assert.match(loc('arctic').textContent, /Arctic\s*46\/46/);
    assert.equal(box.querySelector('.species-loc[data-group="event"]'), null, 'Event pages is not rendered');
    assert.equal(box.querySelector('.species-loc[data-group="other"]'), null, 'Other is not rendered');
    assert.doesNotMatch(box.textContent, /Events & other|Event pages/);
    assert.match(box.querySelector('.species-note').textContent, /default · game collection · synced/);
    assert.match(box.querySelector('.species-variants').textContent, /^Game collection · Shiny 49 · Local ledger · Shiny 0 · Golden 0 · Unknown 0$/);
    assert.match(box.querySelector('.species-missing-total').textContent, /^Missing 7 by group$/);
    const visible = box.querySelectorAll('.species-missing-group:not(.hide)');
    assert.equal(visible.length, 4, 'only the four incomplete groups are visible');
    const group = (id) => box.querySelector('.species-missing-group[data-group="' + id + '"]');
    assert.equal(group('pier').textContent, 'Fishing Pier (2): Gulper Eel · Red Handfish');
    assert.equal(group('swamp').textContent, 'Swamp (1): White Steel Eel');
    assert.equal(group('volcano').textContent, 'Volcano (1): Ignis Cephalopod');
    assert.equal(group('special').textContent, 'Special (3): Lofee Bean Can · Marlin\'s Boot · Pink Canny');
    assert.equal(group('halloween').classList.contains('hide'), true);
    assert.equal(group('christmas').classList.contains('hide'), true);
    assert.equal(h.panel.species().caught, 225, 'the panel exposes the displayed game completion');
  } finally {
    closePanel(h);
  }
});

test('Species labels cached game data with its time and sync hint, and shows game shiny separately', async () => {
  const missing = new Set(['Ignis Cephalopod']);
  const caught = Ledger.SPECIES.map((row) => row[0]).filter((name) => !missing.has(name));
  const savedAt = Date.now() - 95_000;
  const localBook = bookOf([{ species: 'Tuna', at: Date.now() - 5000 }]);
  let summary = summaryOf(localBook);
  summary.gameCompletion = Ledger.speciesCompletionFromNames(caught, { shiny: 49 });
  summary.speciesSource = 'game-cache';
  summary.speciesKey = 'cached-key';
  summary.speciesSyncedAt = savedAt;
  const h = await mountPanel({ log: () => summary });
  try {
    const box = h.root.querySelector('.speciesbox');
    const head = box.querySelector('.species-head');
    const local = summary.completion;
    assert.match(head.textContent, /Species\s*231\/232 · 99%/, 'never claims 100% with a missing species');
    assert.match(head.getAttribute('aria-label'), /saved game collection: 231 of 232 catalogue species/);
    assert.match(head.getAttribute('aria-label'), /saved /);
    assert.match(head.getAttribute('aria-label'), /Open Town Almanac → Fishing overview to sync/);
    assert.match(head.title, /saved game collection/);
    assert.match(head.title, /Open Town Almanac → Fishing overview to sync/);
    assert.match(box.querySelector('.species-note').textContent, /default · game collection · saved .+Open Town Almanac → Fishing overview to sync/);
    const expected = 'Game collection · Shiny 49 · Local ledger · Shiny ' + local.variants.shiny +
      ' · Golden ' + local.variants.golden + ' · Unknown ' + local.unknown;
    assert.equal(box.querySelector('.species-variants').textContent, expected);

    summary.speciesSource = 'game';
    summary.speciesSyncedAt = null;
    summary.gameCompletion = Ledger.speciesCompletionFromNames(caught, { shiny: 50 });
    await tick(1200);
    assert.match(box.querySelector('.species-note').textContent, /default · game collection · synced/);
    assert.doesNotMatch(box.querySelector('.species-note').textContent, /Open Town Almanac/);
    assert.match(head.getAttribute('aria-label'), /^Species completion from the game collection: 231 of 232/);
    assert.match(box.querySelector('.species-variants').textContent, /^Game collection · Shiny 50 · Local ledger · /);
  } finally {
    closePanel(h);
  }
});

test('missing fish names are colored by their rarity', async () => {
  const missing = [
    'Bass', 'Tuna', 'Blobfish', 'Betta', 'White Steel Eel', 'Red Handfish', 'Nessie', 'Walrus',
  ];
  const gameCompletion = Ledger.speciesCompletionFromNames(
    Ledger.SPECIES.map((row) => row[0]).filter((name) => !missing.includes(name)),
    { shiny: 12 }
  );
  const summary = summaryOf(bookOf([]));
  summary.gameCompletion = gameCompletion;
  const h = await mountPanel({ log: () => summary });
  try {
    const box = h.root.querySelector('.speciesbox');
    box.querySelector('.species-head').click();
    const spans = Array.from(box.querySelectorAll('.species-missing-name'));
    assert.equal(spans.length, 8, 'one span per missing fish');
    const byName = {};
    spans.forEach((span) => { byName[span.textContent] = span; });
    const expected = {
      Bass: ['Common', '#aab4bf'], Tuna: ['Uncommon', '#7fd6a1'], Blobfish: ['Rare', '#6cb6ff'],
      Betta: ['Epic', '#b58cff'], 'White Steel Eel': ['Legendary', '#f2c14e'],
      'Red Handfish': ['Secret', '#ff8fa3'], Nessie: ['Halloween', '#ff9f5a'], Walrus: ['Christmas', '#8fe3e0'],
    };
    const probe = h.dom.window.document.createElement('span');
    Object.keys(expected).forEach((name) => {
      const [rarity, hex] = expected[name];
      probe.style.color = hex;
      assert.ok(byName[name], name + ' has a colored span');
      assert.equal(byName[name].style.color, probe.style.color, name + ' uses the ' + rarity + ' color');
      assert.equal(byName[name].title, name + ' · ' + rarity);
    });
    assert.equal(box.querySelectorAll('.species-missing-group:not(.hide)').length, 5, 'only the five incomplete groups show');
  } finally {
    closePanel(h);
  }
});

test('Species groups show Town Almanac locations and magazine extras from the cached completion', async () => {
  const book = bookOf([
    { species: 'Tuna', at: Date.now() - 9000 },
    { species: 'Catfish', at: Date.now() - 8000 },
    { species: 'Bluegills', at: Date.now() - 7000 },
    { species: 'Boops', at: Date.now() - 6000 },
    { species: 'Arctic Cod', at: Date.now() - 5000 },
    { species: 'Vampire Squid', at: Date.now() - 4000 },
    { species: 'Narwhal', at: Date.now() - 3000 },
    { species: 'Betta', at: Date.now() - 2000 },
    { species: "Marlin's Boot", at: Date.now() - 1000 },
  ]);
  const h = await mountPanel({ log: () => summaryOf(book) });
  try {
    const box = h.root.querySelector('.speciesbox');
    box.querySelector('.species-head').click();
    const loc = (key) => box.querySelector('.species-loc[data-group="' + key + '"]');
    assert.equal(box.querySelectorAll('.species-loc').length, 4, 'the group section keeps only the four locations');
    assert.match(loc('pier').textContent, /Fishing Pier\s*2\/58/);
    assert.match(loc('swamp').textContent, /Swamp\s*1\/61/);
    assert.match(loc('volcano').textContent, /Volcano\s*1\/51/);
    assert.match(loc('arctic').textContent, /Arctic\s*1\/46/);
    assert.equal(loc('event'), null);
    assert.equal(loc('other'), null);
    assert.match(box.querySelector('.species-missing-total').textContent, /^Missing 223 by group$/);
    const halloween = box.querySelector('.species-missing-group[data-group="halloween"]');
    assert.equal(halloween.classList.contains('hide'), false);
    assert.equal(halloween.textContent, 'Halloween (5): Bobbit Worm · Nessie · Siren · Skeleton Fish · The Great Angler');
    assert.doesNotMatch(halloween.textContent, /Vampire Squid/);
    assert.equal(box.querySelector('.species-missing-group[data-group="shared"]').classList.contains('hide'), true, 'a complete group has no missing section');
    assert.equal(box.querySelector('.species-missing-group[data-group="special"]').textContent, 'Special (2): Lofee Bean Can · Pink Canny');
    assert.match(box.querySelector('.species-missing-group[data-group="pier"]').textContent, /^Fishing Pier \(56\): /);
    assert.equal(box.querySelectorAll('.species-missing-group:not(.hide)').length, 7, 'Shared Betta is complete, so only seven groups show missing names');
  } finally {
    closePanel(h);
  }
});

test('an empty ledger renders 0/232 and opening Species writes no local key or fetch', async () => {
  const h = await mountPanel({ log: () => summaryOf(Ledger.emptyLog(Date.now())) });
  try {
    const box = h.root.querySelector('.speciesbox');
    const head = box.querySelector('.species-head');
    assert.match(head.textContent, /Species\s*0\/232 · 0%/);
    assert.equal(box.querySelector('.species-new').classList.contains('hide'), true, 'no receipt means no new-species claim');
    head.click();
    assert.match(box.querySelector('.species-missing').textContent, /No species caught yet · 232 to find/);
    assert.match(box.querySelector('.species-tier').textContent, /Common\s*0\/43/);
    assert.match(box.querySelector('.species-loc[data-group="pier"]').textContent, /Fishing Pier\s*0\/58/);
    assert.equal(box.querySelectorAll('.species-missing-group:not(.hide)').length, 0, 'the empty ledger keeps its single message');

    const before = Object.keys(h.window.localStorage).sort().join('|');
    const fetches = [];
    h.window.fetch = async (url) => { fetches.push(String(url)); return { ok: false, json: async () => ({}), text: async () => '' }; };
    head.click();
    assert.equal(Object.keys(h.window.localStorage).sort().join('|'), before, 'opening/readback writes no localStorage key');
    assert.deepEqual(fetches, [], 'opening Species issues no fetch');
  } finally {
    closePanel(h);
  }
});

test('231/232 never displays or announces 100%', async () => {
  const book = bookOf(Ledger.SPECIES.slice(0, 231).map((row, i) => ({
    species: row[0], at: Date.now() - 5000 + i,
  })));
  const summary = summaryOf(book);
  assert.equal(summary.completion.caught, 231, 'the real helper produced the almost-complete ledger');
  assert.equal(summary.completion.pct, 99.6);
  const h = await mountPanel({ log: () => summary });
  try {
    const box = h.root.querySelector('.speciesbox');
    const head = box.querySelector('.species-head');
    assert.match(head.textContent, /Species\s*231\/232 · 99%/);
    assert.match(head.getAttribute('aria-label'), /99 percent/);
    assert.equal(h.panel.species().caught, 231, 'the panel exposes the same read-only completion');
    assert.match(box.querySelector('.species-missing').textContent, /^Missing 1 by group/);
    const remaining = box.querySelector('.species-missing-group[data-group="christmas"]');
    assert.equal(remaining.classList.contains('hide'), false);
    assert.equal(remaining.textContent, 'Christmas (1): Walrus');
    assert.equal(box.querySelectorAll('.species-missing-group:not(.hide)').length, 1, 'only the incomplete group is shown');
  } finally {
    closePanel(h);
  }
});

test('a complete 232/232 ledger shows 100% and the all-caught body', async () => {
  const book = bookOf(Ledger.SPECIES.map((row, i) => ({ species: row[0], at: Date.now() - 5000 + i })));
  const summary = summaryOf(book);
  const h = await mountPanel({ log: () => summary });
  try {
    const box = h.root.querySelector('.speciesbox');
    const head = box.querySelector('.species-head');
    assert.match(head.textContent, /Species\s*232\/232 · 100%/);
    assert.match(head.getAttribute('aria-label'), /100 percent/);
    assert.match(box.querySelector('.species-missing').textContent, /All 232 species caught/);
    assert.equal(h.panel.species().missing.length, 0);
    assert.match(box.querySelector('.species-loc[data-group="pier"]').textContent, /Fishing Pier\s*58\/58/);
    assert.match(box.querySelector('.species-loc[data-group="arctic"]').textContent, /Arctic\s*46\/46/);
    assert.equal(box.querySelectorAll('.species-loc').length, 4, 'all caught still shows only the four location rows');
  } finally {
    closePanel(h);
  }
});

test('a closed receipt supplies one boundary for Species and Last run without being written into the receipt', async () => {
  const at = Date.now() - 120_000;
  const book = bookOf([
    { species: 'Blobfish', at: at - 10_000 },
    { species: 'Tuna', at: at + 1000 },
    { species: 'Marlin', at: at + 130_000 },
  ]);
  const receipt = Receipt.summarize({
    version: '3.9.99', profile: 'default',
    session: { startedAt: at, fishingMs: 90_000, mode: 'timed', stopReason: 'duration' },
    endedAt: at + 120_000,
    run: { attempts: 2, caught: 2, lost: 0 },
  });
  const h = await mountPanel({ log: () => summaryOf(book), receipts: [receipt] });
  try {
    const box = h.root.querySelector('.speciesbox');
    assert.match(box.querySelector('.species-new').textContent, /Last run \+1 new species/);
    assert.equal(box.querySelector('.species-new').classList.contains('hide'), false);

    openSection(h, 'Diagnostics');
    const last = h.root.querySelector('.receiptbox');
    const lastHead = last.querySelector('.receipt-head');
    assert.match(last.querySelector('.receipt-body').textContent, /new species \+1/);
    lastHead.click();
    assert.match(last.querySelector('.receipt-body').textContent, /new species \+1/);
    const r = h.panel.lastReceipt();
    assert.ok(r);
    assert.equal('newSpecies' in r, false, 'the receipt schema stays aggregate-only');
    assert.equal('species' in r, false, 'no species list is added to the receipt');
  } finally {
    closePanel(h);
  }
});

test('a game-synced Species tab labels Last run and variants as local ledger data', async () => {
  const at = Date.now() - 120_000;
  const book = bookOf([
    { species: 'Blobfish', at: at - 10_000 },
    { species: 'Tuna', at: at + 1000 },
  ]);
  const receipt = Receipt.summarize({
    version: '3.9.117', profile: 'default',
    session: { startedAt: at, fishingMs: 90_000, mode: 'timed', stopReason: 'duration' },
    endedAt: at + 120_000,
    run: { attempts: 1, caught: 1, lost: 0 },
  });
  const summary = summaryOf(book);
  summary.gameCompletion = Ledger.speciesCompletionFromNames(
    Ledger.SPECIES.map((row) => row[0]).filter((name) => name !== 'Tuna' && name !== 'Gulper Eel'),
    { shiny: 49 }
  );
  summary.speciesSource = 'game';
  const h = await mountPanel({ log: () => summary, receipts: [receipt] });
  try {
    const box = h.root.querySelector('.speciesbox');
    assert.match(box.querySelector('.species-head').textContent, /Species\s*230\/232 · 99%/);
    assert.match(box.querySelector('.species-variants').textContent, /^Game collection · Shiny 49 · Local ledger · Shiny 0 · Golden 0 · Unknown 0$/);
    assert.equal(box.querySelector('.species-new').classList.contains('hide'), false);
    assert.equal(box.querySelector('.species-new').textContent, 'Local ledger · Last run +1 new species');
  } finally {
    closePanel(h);
  }
});

test('a game-synced Species tab never borrows game numbers for a missing local completion', async () => {
  const at = Date.now() - 120_000;
  const receipt = Receipt.summarize({
    version: '3.9.117', profile: 'default',
    session: { startedAt: at, fishingMs: 90_000, mode: 'timed', stopReason: 'duration' },
    endedAt: at + 120_000,
    run: { attempts: 1, caught: 1, lost: 0 },
  });
  const summary = summaryOf(bookOf([{ species: 'Tuna', at: at + 1000 }]));
  summary.completion = null;
  summary.gameCompletion = Ledger.speciesCompletionFromNames(Ledger.SPECIES.map((row) => row[0]).slice(0, 225), { shiny: 49 });
  summary.speciesSource = 'game';
  const h = await mountPanel({ log: () => summary, receipts: [receipt] });
  try {
    const box = h.root.querySelector('.speciesbox');
    assert.match(box.querySelector('.species-head').textContent, /Species\s*225\/232 · 97%/);
    assert.match(box.querySelector('.species-variants').textContent, /^Game collection · Shiny 49 · Local ledger · Shiny 0 · Golden 0 · Unknown 0$/);
    assert.equal(box.querySelector('.species-new').classList.contains('hide'), true, 'no Last run count without local completion');
  } finally {
    closePanel(h);
  }
});

test('an explicit local source ignores a stale game completion', async () => {
  const book = bookOf([{ species: 'Tuna', at: Date.now() - 5000 }]);
  const summary = summaryOf(book);
  summary.gameCompletion = Ledger.speciesCompletionFromNames(Ledger.SPECIES.map((row) => row[0]), { shiny: 49 });
  summary.speciesSource = 'local';
  const h = await mountPanel({ log: () => summary });
  try {
    const box = h.root.querySelector('.speciesbox');
    assert.match(box.querySelector('.species-head').textContent, /Species\s*1\/232 · 0%/);
    assert.match(box.querySelector('.species-note').textContent, /local ledger · game data not loaded/);
    assert.match(box.querySelector('.species-variants').textContent, /^Shiny 0 · Golden 0 · Unknown 0$/);
  } finally {
    closePanel(h);
  }
});

test('a profile switch repaints Species from that profile, never the previous ledger', async () => {
  let active = 'default';
  const first = bookOf([{ species: 'Tuna', at: Date.now() - 5000 }]);
  const second = bookOf([
    { species: 'Bluegills', at: Date.now() - 4000 },
    { species: 'Golden Canny', at: Date.now() - 3000 },
  ]);
  const h = await mountPanel({
    logProfile: () => active,
    log: () => summaryOf(active === 'default' ? first : second),
  });
  try {
    const box = h.root.querySelector('.speciesbox');
    assert.match(box.querySelector('.species-head').textContent, /Species\s*1\/232 · 0%/);
    assert.match(box.querySelector('.species-loc[data-group="pier"]').textContent, /Fishing Pier\s*1\/58/);
    active = 'alt';
    await tick(1200);
    assert.match(box.querySelector('.species-head').textContent, /Species\s*2\/232 · 1%/);
    assert.match(box.querySelector('.species-note').textContent, /alt · local ledger/);
    assert.match(box.querySelector('.species-loc[data-group="pier"]').textContent, /Fishing Pier\s*0\/58/);
    assert.match(box.querySelector('.species-loc[data-group="swamp"]').textContent, /Swamp\s*1\/61/);
    const missing = box.querySelector('.species-missing').textContent;
    assert.match(missing, /Tuna/, 'the first profile\'s Tuna is missing for the alt profile');
    assert.doesNotMatch(missing, /Pink Canny/, 'the alt profile\'s alias catch is completed');
  } finally {
    closePanel(h);
  }
});

test('diagnostics names the player position when the game exposes it and hides the row otherwise', async () => {
  let h = await mountPanel({
    playerPos: () => ({ x: 812.4, y: 1000, seat: 'x440y336', anim: 'sit_up', cameraLeft: 624 }),
  });
  try {
    openSection(h, 'Diagnostics');
    const row = await waitFor(() => {
      const el = h.root.querySelector('.diag-pos');
      return el && !el.classList.contains('hide') ? el : null;
    }, 'the player position row');
    assert.equal(row.textContent, 'player 812, 1000 · seat x440y336 · sit_up · cam 624');
  } finally {
    closePanel(h);
  }

  h = await mountPanel({ playerPos: () => null });
  try {
    openSection(h, 'Diagnostics');
    const row = await waitFor(() => h.root.querySelector('.diag-pos'), 'the player position row');
    assert.ok(row.classList.contains('hide'), 'an unreadable game object hides the line instead of guessing');
    assert.equal(row.textContent, '');
  } finally {
    closePanel(h);
  }
});

test('many catches stay bounded and trophy open/close/rebuild does not retain nodes', async () => {
  const many = Array.from({ length: TROPHY_CAP + 20 }, (_, i) => freshTrophy({
    id: 'cap-' + i,
    species: 'Cap Fish ' + i,
    at: Date.now() - i * 1000,
  }));
  const h = await mountPanel({ trophies: many });
  try {
    const row = h.root.querySelector('.trophy-bar');
    row.click();
    const pop = h.root.querySelector('.trophy-pop');
    const list = h.root.querySelector('.trophy-list');
    await waitFor(() => pop.querySelectorAll('.trophy-item').length === TROPHY_CAP, 'the capped catch row list');
    assert.equal(pop.querySelectorAll('.trophy-item').length, TROPHY_CAP, (TROPHY_CAP + 20) + ' catches render as ' + TROPHY_CAP + ' rows');
    const nodes = () => list.querySelectorAll('*').length;
    const first = nodes();
    for (let i = 0; i < 3; i++) {
      pop.querySelector('[aria-label="Close trophy viewer"]').click();
      await waitFor(() => pop.classList.contains('hide'), 'close ' + i);
      row.click();
      await waitFor(() => !pop.classList.contains('hide') && pop.querySelectorAll('.trophy-item').length === TROPHY_CAP, 'rebuild ' + i);
      assert.equal(nodes(), first, 'open/close/rebuild ' + i + ' does not retain nodes');
    }
  } finally {
    closePanel(h);
  }
});

test('an old small trophy shows the Old capture badge in the list and viewer', async () => {
  const old = freshTrophy({
    id: 'old-small', species: 'Black Seadevil', rarity: 'Secret',
    captureMeta: { encoded: { w: 203, h: 254 }, output: { w: 203, h: 254 } },
  });
  const h = await mountPanel({ trophies: [old] });
  try {
    h.root.querySelector('.trophy-bar').click();
    const pop = h.root.querySelector('.trophy-pop');
    await waitFor(() => pop.querySelectorAll('.trophy-item').length === 1, 'the old trophy list row');
    const item = pop.querySelector('.trophy-item');
    assert.match(item.textContent, /Old capture/, 'the list row shows the honest badge');
    assert.match(item.getAttribute('aria-label'), /old capture/, 'the row accessible name says old capture');
    item.click();
    const lb = h.root.querySelector('.trophy-lightbox');
    await waitFor(() => !lb.classList.contains('hide') && lb.textContent.includes('Old capture'), 'the viewer badge');
  } finally {
    closePanel(h);
  }
});

test('A2 unchanged repaint skips ledger DOM writes and checks healthKey once per paint', async () => {
  const summary = summaryOf(bookOf([{ species: 'Tuna', at: Date.now() - 5000 }]));
  const h = await mountPanel({ log: () => summary });
  try {
    const logMeta = h.root.querySelector('.logmeta');
    assert.ok(logMeta && logMeta.textContent.includes('today'), 'the ledger meta line rendered at mount');
    let keyCalls = 0;
    h.window.__fish.healthKey = () => { keyCalls++; return 'stable-a2-key'; };
    h.window.__fish.doctor = () => null;
    let metaSets = 0;
    const desc = Object.getOwnPropertyDescriptor(h.dom.window.Node.prototype, 'textContent');
    Object.defineProperty(logMeta, 'textContent', {
      configurable: true,
      get() { return desc.get.call(this); },
      set(v) { metaSets++; desc.set.call(this, v); },
    });
    let paints = h.panel.tickPerf().paints;
    h.panel.dispatch({ type: 'config', patch: { mode: 'flow' } });
    await waitFor(() => h.panel.tickPerf().paints > paints, 'the unchanged ledger repaint', 6000);
    assert.equal(metaSets, 0, 'an unchanged ledger repaint writes no ledger DOM');
    assert.equal(keyCalls, 1, 'healthKey is checked once per paint, not once per Diagnostics section');
    summary.total = (summary.total || 0) + 1;
    paints = h.panel.tickPerf().paints;
    h.panel.dispatch({ type: 'config', patch: { mode: 'timed' } });
    await waitFor(() => h.panel.tickPerf().paints > paints, 'the changed ledger repaint', 6000);
    assert.equal(metaSets, 1, 'a changed ledger repaints its DOM once');
    assert.equal(keyCalls, 2, 'the next paint checks healthKey once');
  } finally {
    closePanel(h);
  }
});

function pipRow(h) {
  const rows = Array.from(h.root.querySelectorAll('.row'));
  const row = rows.find((r) => {
    const label = r.querySelector('.label');
    return label && label.textContent === 'Keep running in PiP';
  });
  assert.ok(row, 'the Keep running in PiP row exists');
  const button = row.querySelector('button');
  assert.ok(button, 'the PiP toggle exists');
  const status = row.nextElementSibling;
  assert.ok(status && status.classList.contains('pip-status'), 'the PiP status line follows the row');
  return { row, button, status };
}

function installPip(window) {
  const pipDom = new JSDOM('<!doctype html><html><head></head><body></body></html>');
  const pipDoc = pipDom.window.document;
  const listeners = {};
  const pipWin = {
    closed: false,
    document: pipDoc,
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    removeEventListener(type, fn) {
      listeners[type] = (listeners[type] || []).filter((x) => x !== fn);
    },
    close() {
      if (this.closed) return;
      this.closed = true;
      if (window.documentPictureInPicture && window.documentPictureInPicture.window === this) {
        window.documentPictureInPicture.window = null;
      }
      (listeners.pagehide || []).slice().forEach((fn) => fn());
    },
  };
  window.documentPictureInPicture = {
    window: null,
    requestWindow: async () => {
      window.documentPictureInPicture.window = pipWin;
      return pipWin;
    },
  };
  window.__fish.pipActive = () => !!(window.documentPictureInPicture &&
    window.documentPictureInPicture.window && !window.documentPictureInPicture.window.closed);
  window.__fish.fishingVisible = () => window.document.visibilityState === 'visible' ||
    (window.__fish.pipActive() && !window.__fish.pipSlow && !window.__fish.stalled);
  return {
    pipWin,
    pipDoc,
    listeners,
    emit(type) { (listeners[type] || []).slice().forEach((fn) => fn()); },
    close() {
      try { pipWin.close(); } catch (e) {}
      try { pipDom.window.close(); } catch (e) {}
    },
  };
}

function setVisibility(window, state) {
  Object.defineProperty(window.document, 'visibilityState', { value: state, configurable: true });
  window.document.dispatchEvent(new window.Event('visibilitychange'));
}

function setRunningStatus(h, over) {
  const base = h.window.__fish.status();
  const st = Object.assign({}, base, {
    running: true, paused: false, stalled: false, postRender: true,
    lastTickAgoMs: 0, runAgeMs: 1000, sinceBubbleMs: 1000, sinceDialMs: 1000,
  }, over || {});
  h.window.__fish.status = () => Object.assign({}, st);
  return st;
}

function installClock(h) {
  const realNow = h.window.Date.now;
  let t = realNow();
  h.window.Date.now = () => t;
  return {
    advance(ms) { t += ms; },
    restore() { h.window.Date.now = realNow; },
  };
}

test('Keep running in PiP is off by default, opens a small window, and closing clears state', async () => {
  const h = await mountPanel();
  const pip = installPip(h.window);
  try {
    openSection(h, 'Session & guards');
    const { button, status } = pipRow(h);
    assert.equal(button.textContent, 'off', 'the control starts off');
    assert.equal(button.getAttribute('aria-pressed'), 'false');
    assert.ok(status.classList.contains('hide'), 'the status line is hidden until used');

    h.panel.dispatch({ type: 'start', at: Date.now() });
    setRunningStatus(h);
    h.panel.tick();
    assert.equal(h.panel.state().phase, 'running');

    button.click();
    await waitFor(() => button.textContent === 'on', 'the PiP window opens');
    assert.equal(button.textContent, 'on');
    assert.equal(button.getAttribute('aria-pressed'), 'true');
    assert.match(status.textContent, /PiP open — stays on when you return to this tab/);
    const phase = pip.pipDoc.getElementById('af-pip-phase');
    const catches = pip.pipDoc.getElementById('af-pip-catches');
    const note = pip.pipDoc.getElementById('af-pip-note');
    const sub = pip.pipDoc.getElementById('af-pip-sub');
    assert.ok(phase && catches && note && sub, 'the PiP window has phase, catches, note and sub-label');
    assert.match(phase.textContent, /^Phase: running$/);
    assert.match(catches.textContent, /^Catches: 0$/);
    assert.match(note.textContent, /Keep this window open/);
    assert.match(sub.textContent, /Stays on when you return to the game tab/);

    setRunningStatus(h, { catchCount: 4 });
    h.panel.tick();
    assert.equal(catches.textContent, 'Catches: 4', 'the PiP window follows the catch count');

    pip.pipWin.close();
    assert.equal(h.panel.pipActive(), false, 'closing clears the PiP state');
    assert.equal(button.textContent, 'off');
    assert.equal(button.getAttribute('aria-pressed'), 'false');
    assert.ok(status.classList.contains('hide'), 'the status line clears');
    assert.equal(h.panel.state().phase, 'running', 'closing while visible does not pause');
    await tick(80);
    const banner = h.root.querySelector('.banner');
    assert.match(banner.textContent, /PiP closed — live view off/, 'a manual close does not claim the tab just returned');
    assert.doesNotMatch(banner.textContent, /back on the lofi\.town tab/);
  } finally {
    pip.close();
    closePanel(h);
  }
});

test('Keep running in PiP explains unsupported browsers and whether the Document PiP API is missing', async () => {
  const h = await mountPanel();
  try {
    openSection(h, 'Session & guards');
    const { button, status } = pipRow(h);
    assert.equal(h.window.documentPictureInPicture, undefined, 'jsdom has no Document PiP');
    const cases = [
      { api: undefined, detail: 'missing.' },
      { api: { window: null }, detail: 'present, but requestWindow is missing.' },
    ];
    for (const c of cases) {
      h.window.documentPictureInPicture = c.api;
      button.click();
      assert.equal(button.textContent, 'off');
      const message = 'PiP needs desktop Chrome, Edge, or Brave — the Document Picture-in-Picture API is ' + c.detail + ' Keep this tab visible.';
      assert.equal(status.textContent, message);
      await tick(80);
      assert.equal(h.root.querySelector('.banner').textContent, message);
    }
  } finally {
    closePanel(h);
  }
});

test('a second click while PiP is opening does not open a second window or clear the first', async () => {
  const h = await mountPanel();
  const pip = installPip(h.window);
  try {
    openSection(h, 'Session & guards');
    const { button } = pipRow(h);
    let resolveReq = null;
    let calls = 0;
    const dp = h.window.documentPictureInPicture;
    dp.requestWindow = function () {
      calls++;
      return new Promise(function (resolve) { resolveReq = resolve; }).then(function () {
        dp.window = pip.pipWin;
        return pip.pipWin;
      });
    };
    button.click();
    button.click();
    assert.equal(calls, 1, 'the second click is ignored while the first open is pending');
    resolveReq();
    await waitFor(() => button.textContent === 'on', 'the PiP window opens');
    assert.equal(h.panel.pipActive(), true);
    const phase = pip.pipDoc.getElementById('af-pip-phase');
    assert.ok(phase, 'the resolved window is built');
    pip.pipWin.close();
    assert.equal(h.panel.pipActive(), false);
    assert.equal(button.textContent, 'off');
  } finally {
    pip.close();
    closePanel(h);
  }
});

test('hidden+PiP keeps fishing and closing PiP while hidden restores the hidden pause', async () => {
  const h = await mountPanel();
  const pip = installPip(h.window);
  const clock = installClock(h);
  try {
    openSection(h, 'Session & guards');
    const { button } = pipRow(h);
    h.panel.dispatch({ type: 'start', at: Date.now() });
    setRunningStatus(h);
    h.panel.tick();
    assert.equal(h.panel.state().phase, 'running');

    button.click();
    await waitFor(() => button.textContent === 'on', 'the PiP window opens');

    setVisibility(h.window, 'hidden');
    h.panel.tick();
    assert.equal(h.window.document.visibilityState, 'hidden', 'visibilityState is never spoofed');
    assert.equal(h.panel.state().phase, 'running', 'hidden+PiP keeps the run running');
    assert.equal(h.panel.state().pauseReason, null);
    clock.advance(6000);
    h.panel.tick();
    assert.equal(h.panel.state().phase, 'running', 'hidden+PiP ignores the normal hidden timer');
    h.window.__fish.pipSlow = true;
    h.panel.tick();
    assert.equal(h.window.__fish.fishingVisible(), false, 'a slow PiP stream stops fishing');
    h.window.__fish.pipSlow = false;
    h.panel.tick();
    assert.equal(h.window.__fish.fishingVisible(), true, 'a recovered PiP stream fishes again');
    const diag = h.window.__fish.exportDiag();
    assert.equal(diag.pipActive, true);
    assert.equal(diag.blind.visible, false, 'diagnostics still report real hidden');
    assert.equal(diag.blind.fishingVisible, true);
    assert.equal(diag.blind.pipActive, true);

    pip.pipWin.close();
    h.panel.tick();
    assert.equal(h.panel.pipActive(), false);
    assert.equal(h.window.document.visibilityState, 'hidden');
    assert.equal(h.panel.state().phase, 'running', 'closing PiP starts the normal hidden timer, not an instant pause');
    const after = h.window.__fish.exportDiag();
    assert.equal(after.pipActive, false);
    assert.equal(after.blind.visible, false);
    assert.equal(after.blind.fishingVisible, false);
    clock.advance(6000);
    h.panel.tick();
    assert.equal(h.panel.state().phase, 'paused', 'closing PiP while hidden restores the hidden pause');
    assert.equal(h.panel.state().pauseReason, 'hidden');
    var hiddenStopMs = h.panel.state().hiddenStopMs;
    clock.advance(hiddenStopMs + 1);
    h.panel.tick();
    assert.equal(h.panel.state().stopReason, 'hidden', 'Stop when hidden still fires after closing PiP');
    assert.notEqual(h.panel.state().phase, 'paused', 'the hidden pause ends in a stop');
  } finally {
    clock.restore();
    pip.close();
    closePanel(h);
  }
});

test('returning to the lofi.town tab keeps PiP open and the switch on', async () => {
  const h = await mountPanel();
  const pip = installPip(h.window);
  const clock = installClock(h);
  const pv = installPipPreview(h.window);
  Object.defineProperty(h.window.navigator, 'wakeLock', {
    configurable: true,
    value: { request: async () => ({ addEventListener() {}, release: async () => {} }) },
  });
  try {
    openSection(h, 'Session & guards');
    const { button, status } = pipRow(h);
    assert.match(button.title, /stays on when you return to this tab/);
    assert.doesNotMatch(button.title, /closes automatically/);
    h.panel.dispatch({ type: 'start', at: Date.now() });
    setRunningStatus(h);
    h.panel.tick();
    button.click();
    await waitFor(() => button.textContent === 'on', 'the PiP window opens');
    assert.match(pip.pipDoc.getElementById('af-pip-toast').textContent, /Stays on when you return to the game tab/);

    setVisibility(h.window, 'hidden');
    clock.advance(6000);
    pv.preview.draws += 1;
    h.panel.tick();
    assert.equal(pip.pipWin.closed, false, 'hiding the tab keeps PiP open');
    assert.equal(h.panel.pipActive(), true);
    assert.equal(h.panel.state().phase, 'running', 'hidden+PiP keeps running');

    const clearsBefore = pv.calls.clear;
    setVisibility(h.window, 'visible');
    h.panel.tick();
    assert.equal(pip.pipWin.closed, false, 'returning to the tab keeps PiP open');
    assert.equal(h.panel.pipActive(), true);
    assert.equal(button.textContent, 'on', 'the switch stays on after returning');
    assert.equal(button.getAttribute('aria-pressed'), 'true');
    assert.match(status.textContent, /PiP open — stays on when you return to this tab/);
    const openState = h.panel.pipPreview();
    assert.equal(openState.open, true);
    assert.equal(openState.attached, true, 'the preview stays attached after returning');
    assert.equal(pv.calls.clear, clearsBefore, 'returning does not release the preview sink');
    assert.equal((pip.listeners.resize || []).length, 1, 'returning keeps the resize handler');
    assert.equal(h.panel.state().phase, 'running', 'returning to the tab does not pause the run');
    assert.equal(h.panel.state().pauseReason, null);
    assert.equal(h.panel.state().blindPauseMs || 0, 0, 'hidden+PiP time is not credited as a hidden pause on return');
    assert.equal(h.window.document.visibilityState, 'visible');
    await tick(80);
    const banner = h.root.querySelector('.banner');
    assert.doesNotMatch(banner.textContent, /PiP closed/);
    assert.doesNotMatch(banner.textContent, /back on the lofi\.town tab/);

    button.click();
    assert.equal(pip.pipWin.closed, true, 'turning the switch off closes PiP');
    assert.equal(h.panel.pipActive(), false);
    assert.equal(button.textContent, 'off');
    assert.equal(button.getAttribute('aria-pressed'), 'false');
    assert.ok(status.classList.contains('hide'), 'the PiP status line clears');
    const closedState = h.panel.pipPreview();
    assert.equal(closedState.open, false);
    assert.equal(closedState.attached, false);
    assert.ok(pv.calls.clear > clearsBefore, 'switch-off releases the core preview sink');
    assert.equal((pip.listeners.resize || []).length, 0, 'switch-off removes the resize handler');
    assert.equal(h.panel.state().phase, 'running', 'turning the switch off does not pause the run');
    await tick(80);
    assert.match(h.root.querySelector('.banner').textContent, /PiP closed — live view off/);
  } finally {
    clock.restore();
    pip.close();
    closePanel(h);
  }
});

test('returning to the lofi.town tab keeps PiP open while paused and keeps the pause', async () => {
  const h = await mountPanel();
  const pip = installPip(h.window);
  const pv = installPipPreview(h.window);
  try {
    openSection(h, 'Session & guards');
    const { button } = pipRow(h);
    h.panel.dispatch({ type: 'start', at: Date.now() });
    setRunningStatus(h);
    h.panel.tick();
    h.panel.dispatch({ type: 'pause', at: Date.now() });
    h.panel.tick();
    assert.equal(h.panel.state().phase, 'paused');
    assert.equal(h.panel.state().pauseReason, 'user');
    button.click();
    await waitFor(() => button.textContent === 'on', 'the PiP window opens while paused');
    setVisibility(h.window, 'hidden');
    h.panel.tick();
    assert.equal(h.panel.state().phase, 'paused');
    setVisibility(h.window, 'visible');
    h.panel.tick();
    assert.equal(pip.pipWin.closed, false, 'returning keeps PiP open while paused');
    assert.equal(h.panel.pipActive(), true);
    assert.equal(h.panel.pipPreview().open, true);
    assert.equal(h.panel.pipPreview().attached, true);
    assert.equal(pv.calls.clear, 0, 'returning does not release the preview sink');
    assert.equal(button.textContent, 'on');
    assert.equal(button.getAttribute('aria-pressed'), 'true');
    assert.equal(h.panel.state().phase, 'paused', 'returning does not resume a paused run');
    assert.equal(h.panel.state().pauseReason, 'user');

    button.click();
    assert.equal(pip.pipWin.closed, true, 'switch-off closes PiP while paused');
    assert.equal(h.panel.pipActive(), false);
    assert.equal(h.panel.pipPreview().open, false);
    assert.ok(pv.calls.clear > 0, 'switch-off releases the preview sink');
    assert.equal(button.textContent, 'off');
    assert.equal(h.panel.state().phase, 'paused', 'switch-off does not resume a paused run');
    assert.equal(h.panel.state().pauseReason, 'user');
  } finally {
    pip.close();
    closePanel(h);
  }
});

test('opening PiP leaves the real game canvases untouched', async () => {
  const h = await mountPanel();
  const pip = installPip(h.window);
  const pv = installPipPreview(h.window);
  try {
    const doc = h.window.document;
    const gameCanvas = doc.createElement('canvas');
    gameCanvas.width = 1280;
    gameCanvas.height = 720;
    gameCanvas.style.cssText = 'width:1280px;height:720px';
    doc.body.appendChild(gameCanvas);
    openSection(h, 'Session & guards');
    const { button } = pipRow(h);
    assert.equal(pv.calls.attach.length, 0);

    button.click();
    await waitFor(() => button.textContent === 'on', 'the PiP window opens');
    assert.equal(gameCanvas.width, 1280, 'the game canvas width is unchanged');
    assert.equal(gameCanvas.height, 720, 'the game canvas height is unchanged');
    assert.equal(gameCanvas.style.width, '1280px');
    assert.equal(gameCanvas.style.height, '720px');
    assert.equal(gameCanvas.style.display, '');
    assert.equal(gameCanvas.style.visibility, '');
    assert.equal(pv.calls.attach.length, 1, 'PiP only attaches the preview sink');

    pip.pipWin.close();
    assert.equal(gameCanvas.width, 1280);
    assert.equal(gameCanvas.style.display, '');
  } finally {
    pip.close();
    closePanel(h);
  }
});

test('a hidden tab without PiP still pauses as before', async () => {
  const h = await mountPanel();
  const clock = installClock(h);
  try {
    openSection(h, 'Session & guards');
    h.panel.dispatch({ type: 'start', at: Date.now() });
    setRunningStatus(h);
    h.panel.tick();
    setVisibility(h.window, 'hidden');
    h.panel.tick();
    clock.advance(6000);
    h.panel.tick();
    assert.equal(h.window.document.visibilityState, 'hidden');
    assert.equal(h.panel.state().phase, 'paused');
    assert.equal(h.panel.state().pauseReason, 'hidden');
  } finally {
    clock.restore();
    closePanel(h);
  }
});

function installPipPreview(window, opts = {}) {
  const calls = { attach: [], mode: [], clear: 0 };
  const preview = Object.assign({
    active: true, mode: 'focus', ready: true, attached: true,
    frames: 20, draws: 20, skipped: 4, empty: 0, layers: 2,
    lastAt: Date.now(), lastError: '', crop: null, dest: null,
    board: { w: 1600, h: 900 }, focus: null, target: { w: 360, h: 230 }, fpsCap: 20,
  }, opts.stats || {});
  window.__fish.setPipPreview = function (canvas, o) {
    calls.attach.push({ canvas, opts: o });
    const ok = opts.attachResult !== false;
    preview.active = ok;
    preview.mode = (o && o.mode) || 'focus';
    preview.ready = ok && opts.ready !== false;
    return ok;
  };
  window.__fish.setPipPreviewMode = function (mode) {
    calls.mode.push(mode);
    preview.mode = mode;
    return mode;
  };
  window.__fish.clearPipPreview = function () {
    calls.clear++;
    preview.active = false;
    preview.ready = false;
  };
  window.__fish.pipPreviewStats = function () {
    return Object.assign({}, preview);
  };
  return { calls, preview };
}

test('PiP preview attaches while idle with the live layout and disabled run controls', async () => {
  const h = await mountPanel();
  const pip = installPip(h.window);
  const pv = installPipPreview(h.window);
  try {
    openSection(h, 'Session & guards');
    const { button } = pipRow(h);
    button.click();
    await waitFor(() => button.textContent === 'on', 'the PiP window opens');
    assert.equal(h.panel.state().phase, 'idle');
    assert.equal(pv.calls.attach.length, 1, 'the preview sink attaches even while the bot is idle');
    assert.equal(pv.calls.attach[0].opts.mode, 'focus');
    const doc = pip.pipDoc;
    const root = doc.getElementById('af-pip');
    assert.ok(root.classList.contains('preview'), 'the live view layout is used');
    assert.ok(!root.classList.contains('fallback'));
    assert.ok(root.classList.contains('has-frame'), 'a ready frame hides the waiting overlay');
    assert.ok(doc.getElementById('af-pip-canvas'), 'the mirrored canvas exists');
    assert.equal(doc.getElementById('af-pip-chip-phase').textContent, 'Phase: idle');
    assert.equal(doc.getElementById('af-pip-chip-catches').textContent, 'Catches: 0');
    assert.equal(doc.getElementById('af-pip-pause').disabled, true, 'Pause is disabled while idle');
    assert.equal(doc.getElementById('af-pip-stop').disabled, true, 'Stop is disabled while idle');
    const viewBtn = doc.getElementById('af-pip-view-toggle');
    assert.equal(viewBtn.disabled, false, 'the view toggle is always usable');
    assert.equal(viewBtn.getAttribute('aria-label'), 'Full view', 'the icon button keeps the view label for assistive tech');
    assert.equal(viewBtn.getAttribute('data-icon'), 'full');
    assert.equal(viewBtn.textContent, '', 'the view button is icon-only');
    assert.equal(viewBtn.title, 'Switch to the full lofi.town view');
    const viewSvg = viewBtn.querySelector('svg');
    assert.ok(viewSvg && viewSvg.getAttribute('viewBox') === '0 0 24 24', 'the view button carries an inline SVG');
    assert.ok(viewSvg.querySelector('path').getAttribute('d').length > 20, 'the view icon is a filled path');
    for (const [id, label, kind] of [['af-pip-pause', 'Pause', 'pause'], ['af-pip-stop', 'Stop', 'stop'], ['af-pip-reload', 'Reload game', 'reload']]) {
      const b = doc.getElementById(id);
      assert.equal(b.getAttribute('aria-label'), label, id + ' has an accessible name');
      assert.equal(b.getAttribute('data-icon'), kind, id + ' uses its filled icon');
      assert.equal(b.textContent, '', id + ' shows no text label');
      assert.ok(b.querySelector('svg path'), id + ' has an inline SVG glyph');
    }
    assert.ok(root.classList.contains('win-focus'), 'a focused PiP window reveals the controls');
    assert.match(doc.getElementById('af-pip-toast').textContent, /Keep this window open/);
    const state = h.panel.pipPreview();
    assert.equal(state.open, true);
    assert.equal(state.focused, true, 'the PiP focus state is reported');
    assert.equal(state.mode, 'focus');
    assert.equal(state.fallback, false);
    assert.equal(state.attached, true);
    assert.ok(state.stats && state.stats.ready === true, 'panel diagnostics expose the live preview stats');
  } finally {
    pip.close();
    closePanel(h);
  }
});

test('PiP live view controls focus/full, pause/resume, stop, resize, toast fade and close cleanup', async () => {
  const h = await mountPanel();
  const pip = installPip(h.window);
  const clock = installClock(h);
  const pv = installPipPreview(h.window);
  try {
    openSection(h, 'Session & guards');
    const { button, status } = pipRow(h);
    h.panel.dispatch({ type: 'start', at: Date.now() });
    setRunningStatus(h);
    h.panel.tick();
    assert.equal(h.panel.state().phase, 'running');
    button.click();
    await waitFor(() => button.textContent === 'on', 'the PiP window opens');
    assert.match(status.textContent, /PiP open — stays on when you return to this tab/);
    const doc = pip.pipDoc;
    const root = doc.getElementById('af-pip');
    const chipPhase = doc.getElementById('af-pip-chip-phase');
    const chipCatches = doc.getElementById('af-pip-chip-catches');
    const canvas = doc.getElementById('af-pip-canvas');
    assert.ok(root.classList.contains('preview'));
    assert.equal(pv.calls.attach.length, 1);
    assert.equal(pv.calls.attach[0].canvas, canvas, 'the core receives the PiP canvas, never the game canvas');
    const controls = doc.getElementById('af-pip-controls');
    assert.equal(controls.parentNode, root, 'controls live on the root so the fallback card keeps them');
    const reloadBtn = doc.getElementById('af-pip-reload');
    assert.equal(reloadBtn.hidden, true, 'Reload game is hidden while nothing is stuck');
    assert.equal(reloadBtn.disabled, true);
    assert.equal(chipPhase.textContent, 'Phase: running');
    assert.equal(chipCatches.textContent, 'Catches: 0');
    assert.ok(!root.classList.contains('toast-hide'), 'the keep-open toast starts visible');
    const beforeFade = pv.calls.clear;
    assert.equal(beforeFade, 0);

    clock.advance(6001);
    pv.preview.draws += 1;
    h.panel.tick();
    assert.ok(root.classList.contains('toast-hide'), 'the keep-open toast fades after a few seconds');

    setRunningStatus(h, { catchCount: 7 });
    h.panel.tick();
    assert.equal(chipCatches.textContent, 'Catches: 7', 'the chip follows the catch count');
    assert.equal(doc.getElementById('af-pip-catches').textContent, 'Catches: 7', 'the fallback card stays in sync');

    const viewToggle = doc.getElementById('af-pip-view-toggle');
    assert.equal(viewToggle.getAttribute('aria-label'), 'Full view');
    assert.equal(viewToggle.getAttribute('data-icon'), 'full');
    viewToggle.click();
    assert.equal(viewToggle.getAttribute('aria-label'), 'Focus view', 'the view toggle swaps its label');
    assert.equal(viewToggle.getAttribute('data-icon'), 'focus', 'the view toggle swaps its icon');
    assert.match(viewToggle.title, /action crop/);
    assert.deepEqual(pv.calls.mode, ['full']);
    assert.equal(h.panel.pipPreview().mode, 'full');
    viewToggle.click();
    assert.equal(viewToggle.getAttribute('aria-label'), 'Full view');
    assert.equal(viewToggle.getAttribute('data-icon'), 'full');
    assert.deepEqual(pv.calls.mode, ['full', 'focus']);
    assert.equal(h.panel.pipPreview().mode, 'focus');

    const pauseBtn = doc.getElementById('af-pip-pause');
    const stopBtn = doc.getElementById('af-pip-stop');
    const shade = doc.getElementById('af-pip-shade');
    assert.equal(pauseBtn.getAttribute('aria-label'), 'Pause');
    assert.equal(pauseBtn.getAttribute('data-icon'), 'pause');
    assert.equal(pauseBtn.disabled, false);
    assert.equal(stopBtn.disabled, false);
    pauseBtn.click();
    assert.equal(h.panel.state().phase, 'paused', 'Pause in PiP uses the panel action');
    assert.equal(h.panel.state().pauseReason, 'user');
    assert.equal(pauseBtn.getAttribute('aria-label'), 'Resume', 'Pause turns into Resume');
    assert.equal(pauseBtn.getAttribute('data-icon'), 'play', 'Resume shows the play glyph');
    assert.equal(pauseBtn.disabled, false);
    assert.ok(shade.classList.contains('show'), 'the paused overlay appears');
    assert.match(shade.textContent, /Paused/);
    assert.match(chipPhase.textContent, /Phase: paused · user/);
    assert.ok(root.classList.contains('is-paused'));

    pauseBtn.click();
    assert.equal(h.panel.state().phase, 'running', 'Resume in PiP uses the panel action');
    assert.equal(h.panel.state().pauseReason, null);
    assert.equal(pauseBtn.getAttribute('aria-label'), 'Pause');
    assert.equal(pauseBtn.getAttribute('data-icon'), 'pause');
    assert.ok(!shade.classList.contains('show'));
    assert.ok(!root.classList.contains('is-paused'));

    pip.pipWin.innerWidth = 800;
    pip.pipWin.innerHeight = 300;
    pip.pipWin.devicePixelRatio = 2;
    pip.emit('resize');
    assert.equal(canvas.width, 720, 'resize caps the preview at 480 CSS px with DPR capped at 1.5');
    assert.equal(canvas.height, 270);
    assert.deepEqual(Object.assign({}, h.panel.pipPreview().canvas), { w: 720, h: 270 });
    assert.ok((pip.listeners.resize || []).length === 1, 'one resize handler is attached');

    stopBtn.click();
    assert.notEqual(h.panel.state().phase, 'running');
    assert.equal(h.panel.state().stopReason, 'user');
    assert.equal(stopBtn.disabled, true, 'Stop disables once the run is no longer active');

    const clearsBeforeClose = pv.calls.clear;
    pip.pipWin.close();
    assert.equal(h.panel.pipActive(), false);
    assert.ok(pv.calls.clear > clearsBeforeClose, 'closing the PiP window clears the core preview sink');
    const after = h.panel.pipPreview();
    assert.equal(after.open, false);
    assert.equal(after.attached, false);
    assert.equal(after.fallback, false);
    assert.equal(after.frozen, false, 'closing clears the frozen state');
    assert.equal((pip.listeners.resize || []).length, 0, 'the resize handler is removed on close');
    assert.equal((pip.listeners.focus || []).length, 0, 'the focus handler is removed on close');
    assert.equal((pip.listeners.blur || []).length, 0, 'the blur handler is removed on close');
  } finally {
    clock.restore();
    pip.close();
    closePanel(h);
  }
});

test('PiP controls wait for the PiP window focus and stay for hover and keyboard reveal', async () => {
  const h = await mountPanel();
  const pip = installPip(h.window);
  installPipPreview(h.window);
  let focused = true;
  pip.pipDoc.hasFocus = () => focused;
  try {
    openSection(h, 'Session & guards');
    const { button } = pipRow(h);
    h.panel.dispatch({ type: 'start', at: Date.now() });
    setRunningStatus(h);
    h.panel.tick();
    button.click();
    await waitFor(() => button.textContent === 'on', 'the PiP window opens');
    const doc = pip.pipDoc;
    const root = doc.getElementById('af-pip');
    const controls = doc.getElementById('af-pip-controls');
    assert.ok(root.classList.contains('win-focus'), 'a focused PiP window shows the controls');
    assert.equal(h.panel.pipPreview().focused, true);
    assert.equal((pip.listeners.focus || []).length, 1, 'one focus listener is attached');
    assert.equal((pip.listeners.blur || []).length, 1, 'one blur listener is attached');

    focused = false;
    pip.emit('blur');
    assert.ok(!root.classList.contains('win-focus'), 'losing the PiP window focus hides the controls');
    assert.equal(h.panel.pipPreview().focused, false, 'the panel reports the unfocused PiP window');
    assert.equal(controls.parentNode, root, 'controls stay in place for hover and keyboard reveal');

    focused = true;
    pip.emit('focus');
    assert.ok(root.classList.contains('win-focus'), 'focusing the PiP window shows the controls again');

    focused = false;
    pip.emit('blur');
    h.panel.tick();
    assert.ok(!root.classList.contains('win-focus'), 'a render tick keeps the unfocused state');
    focused = true;
    h.panel.tick();
    assert.ok(root.classList.contains('win-focus'), 'a render tick follows a focus change too');
  } finally {
    pip.close();
    closePanel(h);
  }
});

test('PiP live view reports slow PiP and the paused reason in the chip and overlay', async () => {
  const h = await mountPanel();
  const pip = installPip(h.window);
  const pv = installPipPreview(h.window);
  try {
    openSection(h, 'Session & guards');
    const { button } = pipRow(h);
    h.panel.dispatch({ type: 'start', at: Date.now() });
    setRunningStatus(h, { pipSlow: true });
    h.panel.tick();
    button.click();
    await waitFor(() => button.textContent === 'on', 'the PiP window opens');
    const doc = pip.pipDoc;
    const root = doc.getElementById('af-pip');
    const chip = doc.getElementById('af-pip-chip-phase');
    const shade = doc.getElementById('af-pip-shade');
    assert.equal(pv.calls.attach.length, 1);
    assert.equal(chip.textContent, 'Phase: running · slow PiP');
    assert.ok(shade.classList.contains('show'));
    assert.equal(doc.getElementById('af-pip-shade').textContent, 'Slow PiP streamFishing holds until the game renders 15 fps or more');
    assert.ok(root.classList.contains('is-slow'));
    assert.match(doc.querySelector('.pip-dot').className, /warn/);

    setRunningStatus(h, { pipSlow: false });
    h.panel.tick();
    assert.equal(chip.textContent, 'Phase: running');
    assert.ok(!shade.classList.contains('show'));
    assert.ok(!root.classList.contains('is-slow'));
    assert.match(doc.querySelector('.pip-dot').className, /on/);

    h.panel.dispatch({ type: 'pause', at: Date.now() });
    h.panel.tick();
    assert.equal(chip.textContent, 'Phase: paused · user');
    assert.ok(shade.classList.contains('show'));
    assert.match(shade.textContent, /Paused/);
    assert.match(shade.textContent, /Paused: user/);
    const pauseBtn = doc.getElementById('af-pip-pause');
    assert.equal(pauseBtn.getAttribute('aria-label'), 'Resume');
    assert.equal(pauseBtn.getAttribute('data-icon'), 'play');
  } finally {
    pip.close();
    closePanel(h);
  }
});

test('PiP collapses the fishing metrics while focus mode or idle, and restores them while fishing', async () => {
  const h = await mountPanel();
  const pip = installPip(h.window);
  installPipPreview(h.window);
  try {
    openSection(h, 'Session & guards');
    const { button } = pipRow(h);
    h.panel.dispatch({ type: 'start', at: Date.now() });
    setRunningStatus(h, { catchCount: 12 });
    h.panel.tick();
    button.click();
    await waitFor(() => button.textContent === 'on', 'the PiP window opens');
    const doc = pip.pipDoc;
    const root = doc.getElementById('af-pip');
    const chipPhase = doc.getElementById('af-pip-chip-phase');
    const chipCatches = doc.getElementById('af-pip-chip-catches');
    const pauseBtn = doc.getElementById('af-pip-pause');
    const shade = doc.getElementById('af-pip-shade');
    assert.ok(!root.classList.contains('not-fishing'), 'a running run keeps the full fishing chip');
    assert.equal(chipPhase.textContent, 'Phase: running');
    assert.match(chipCatches.textContent, /Catches: 12/);
    const styleText = doc.head.textContent;
    assert.ok(styleText.includes('#af-pip.not-fishing #af-pip-chip-catches,#af-pip.not-fishing #af-pip-chip-meta,#af-pip.not-fishing #af-pip-chip-last{display:none}'), 'the collapsed chip hides the catch, flow and last-catch rows');
    assert.ok(styleText.includes('#af-pip.not-fishing #af-pip-catches,#af-pip.not-fishing #af-pip-meta,#af-pip.not-fishing #af-pip-last{display:none}'), 'the fallback card hides them too');

    h.panel.setFocusMode(true);
    h.panel.tick();
    assert.equal(h.panel.state().phase, 'paused');
    assert.equal(h.panel.state().pauseReason, 'focus');
    assert.ok(root.classList.contains('not-fishing'), 'focus mode collapses the chip to one status row');
    assert.ok(root.classList.contains('focus-hold'));
    assert.equal(chipPhase.textContent, 'Focus session', 'the phase line says what is happening instead of paused focus');
    assert.equal(chipCatches.textContent, 'Catches: 12', 'hidden metrics keep their text for the next running frame');
    assert.equal(pauseBtn.disabled, true, 'Resume is disabled during a focus hold');
    assert.equal(pauseBtn.title, 'Focus session — fishing resumes when the session ends');
    assert.equal(pauseBtn.getAttribute('aria-label'), 'Resume');
    assert.ok(shade.classList.contains('show'));
    assert.match(shade.textContent, /Focus session — fishing resumes when the session ends/);
    assert.ok(!/use Resume/.test(shade.textContent), 'focus does not tell the user to press a disabled Resume');
    assert.equal(doc.querySelector('.pip-dot').className, 'pip-dot', 'a focus hold is not a warning');

    h.panel.setFocusMode(false);
    h.panel.tick();
    assert.equal(h.panel.state().phase, 'running');
    assert.ok(!root.classList.contains('not-fishing'));
    assert.ok(!root.classList.contains('focus-hold'));
    assert.equal(chipPhase.textContent, 'Phase: running');
    assert.equal(pauseBtn.disabled, false, 'Pause works again after the focus hold');
    assert.equal(pauseBtn.title, 'Pause AutoFish');
    assert.ok(!shade.classList.contains('show'));

    h.panel.dispatch({ type: 'stop', at: Date.now(), reason: 'user' });
    setRunningStatus(h, { running: false });
    h.panel.tick();
    assert.equal(h.panel.state().phase, 'cooldown');
    assert.ok(root.classList.contains('not-fishing'), 'the between-run cooldown also collapses the chip');
    assert.ok(!root.classList.contains('focus-hold'));
    assert.equal(chipPhase.textContent, 'Phase: cooldown');
  } finally {
    pip.close();
    closePanel(h);
  }
});

test('PiP falls back to the status card when setPipPreview refuses a preview', async () => {
  const h = await mountPanel();
  const pip = installPip(h.window);
  const pv = installPipPreview(h.window, { attachResult: false });
  try {
    openSection(h, 'Session & guards');
    h.panel.dispatch({ type: 'start', at: Date.now() });
    setRunningStatus(h);
    h.panel.tick();
    const { button } = pipRow(h);
    button.click();
    await waitFor(() => button.textContent === 'on', 'the PiP window opens');
    const doc = pip.pipDoc;
    const root = doc.getElementById('af-pip');
    assert.ok(root.classList.contains('fallback'), 'the old status-card layout is used');
    assert.ok(!root.classList.contains('preview'));
    assert.equal(doc.getElementById('af-pip-phase').textContent, 'Phase: running');
    assert.equal(doc.getElementById('af-pip-catches').textContent, 'Catches: 0');
    assert.match(doc.getElementById('af-pip-note').textContent, /Keep this window open/);
    assert.match(doc.getElementById('af-pip-sub').textContent, /Stays on when you return to the game tab/);
    assert.ok(pv.calls.clear >= 1, 'the refused preview is cleared');
    const state = h.panel.pipPreview();
    assert.equal(state.fallback, true);
    assert.equal(state.attached, false);
    assert.equal(state.open, true);
  } finally {
    pip.close();
    closePanel(h);
  }
});

test('PiP falls back after the grace period when no preview frame becomes ready', async () => {
  const h = await mountPanel();
  const pip = installPip(h.window);
  const clock = installClock(h);
  const pv = installPipPreview(h.window, { ready: false });
  try {
    openSection(h, 'Session & guards');
    h.panel.dispatch({ type: 'start', at: Date.now() });
    setRunningStatus(h);
    h.panel.tick();
    const { button } = pipRow(h);
    button.click();
    await waitFor(() => button.textContent === 'on', 'the PiP window opens');
    const doc = pip.pipDoc;
    const root = doc.getElementById('af-pip');
    assert.ok(root.classList.contains('preview'), 'the preview waits briefly for a first frame');
    clock.advance(2400);
    h.panel.tick();
    assert.ok(root.classList.contains('preview'), 'no fallback before the grace window');
    clock.advance(200);
    h.panel.tick();
    assert.ok(root.classList.contains('fallback'), 'the status card takes over once the grace window expires');
    assert.equal(doc.getElementById('af-pip-phase').textContent, 'Phase: running');
    assert.ok(pv.calls.clear >= 1, 'the unused preview is cleared');
    const state = h.panel.pipPreview();
    assert.equal(state.fallback, true);
    assert.equal(state.attached, false);
  } finally {
    clock.restore();
    pip.close();
    closePanel(h);
  }
});

test('PiP chip and fallback card show run time, rate and last catch; fallback keeps Pause, Stop and hides Reload game while healthy', async () => {
  const h = await mountPanel();
  const pip = installPip(h.window);
  installPipPreview(h.window, { attachResult: false });
  try {
    openSection(h, 'Session & guards');
    h.window.__fish.onCatchCue({ species: 'Billy Bass', rarity: 'Secret' });
    h.panel.dispatch({ type: 'start', at: Date.now() });
    setRunningStatus(h, { catchCount: 12 });
    const s = h.panel.state();
    s.mode = 'timed'; s.durationMs = 60 * 60000; s.fishingMs = 30 * 60000;
    h.panel.tick();
    const { button } = pipRow(h);
    button.click();
    await waitFor(() => button.textContent === 'on', 'the PiP window opens');
    const doc = pip.pipDoc;
    const root = doc.getElementById('af-pip');
    assert.ok(root.classList.contains('fallback'), 'the status-card layout is used');
    const controls = doc.getElementById('af-pip-controls');
    assert.equal(controls.parentNode, root, 'controls are outside the hidden stage');
    const pauseBtn = doc.getElementById('af-pip-pause');
    const stopBtn = doc.getElementById('af-pip-stop');
    const reloadBtn = doc.getElementById('af-pip-reload');
    assert.equal(pauseBtn.disabled, false, 'Pause works in fallback');
    assert.equal(stopBtn.disabled, false, 'Stop works in fallback');
    assert.equal(reloadBtn.hidden, true, 'Reload game is hidden while healthy');
    assert.equal(doc.getElementById('af-pip-meta').textContent, '30 min left · 24/h');
    assert.equal(doc.getElementById('af-pip-last').textContent, 'Last: Billy Bass · Secret');
    const probe = h.dom.window.document.createElement('span');
    probe.style.color = '#ff8fa3';
    assert.equal(doc.getElementById('af-pip-last').style.color, probe.style.color, 'Secret last catch is highlighted');
    assert.equal(doc.getElementById('af-pip-phase').textContent, 'Phase: running');
    assert.equal(h.panel.pipPreview().frozen, false, 'fallback never shows frozen');
    pauseBtn.click();
    assert.equal(h.panel.state().phase, 'paused');
    assert.equal(pauseBtn.getAttribute('aria-label'), 'Resume');
    assert.equal(pauseBtn.getAttribute('data-icon'), 'play');
    assert.equal(doc.getElementById('af-pip-phase').textContent, 'Phase: paused · user');
    pauseBtn.click();
    assert.equal(h.panel.state().phase, 'running');
    stopBtn.click();
    assert.equal(h.panel.state().stopReason, 'user');
    assert.equal(stopBtn.disabled, true);
  } finally {
    pip.close();
    closePanel(h);
  }
});

test('PiP chip shows Timed and Flow run time, catches per hour and highlighted last catch', async () => {
  const h = await mountPanel();
  const pip = installPip(h.window);
  installPipPreview(h.window);
  try {
    openSection(h, 'Session & guards');
    const { button } = pipRow(h);
    h.panel.dispatch({ type: 'start', at: Date.now() });
    setRunningStatus(h, { catchCount: 15 });
    const s = h.panel.state();
    s.mode = 'timed'; s.durationMs = 60 * 60000; s.fishingMs = 30 * 60000;
    h.panel.tick();
    button.click();
    await waitFor(() => button.textContent === 'on', 'the PiP window opens');
    const doc = pip.pipDoc;
    const chipMeta = doc.getElementById('af-pip-chip-meta');
    const chipLast = doc.getElementById('af-pip-chip-last');
    assert.equal(doc.getElementById('af-pip-chip-catches').textContent, 'Catches: 15');
    assert.equal(chipMeta.textContent, '30 min left · 30/h');
    assert.equal(chipLast.textContent, '', 'no last catch before a cue');

    const probe = h.dom.window.document.createElement('span');
    h.window.__fish.onCatchCue({ species: 'Billy Bass', rarity: 'Secret' });
    assert.equal(chipLast.textContent, 'Last: Billy Bass · Secret');
    probe.style.color = '#ff8fa3';
    assert.equal(chipLast.style.color, probe.style.color, 'Secret last catch is highlighted in the chip');
    h.window.__fish.onCatchCue({ species: 'Tuna', rarity: 'Legendary' });
    assert.equal(chipLast.textContent, 'Last: Tuna · Legendary');
    probe.style.color = '#f2c14e';
    assert.equal(chipLast.style.color, probe.style.color, 'Legendary last catch is highlighted in the chip');
    h.window.__fish.onCatchCue({ species: 'Bass', rarity: 'Common' });
    probe.style.color = '#aab4bf';
    assert.equal(chipLast.style.color, probe.style.color, 'Common last catch stays muted');

    const flowState = h.panel.state();
    flowState.mode = 'flow'; flowState.fishingMs = 45 * 60000; flowState.catchCount = 9;
    setRunningStatus(h, { catchCount: 9 });
    h.panel.tick();
    assert.equal(chipMeta.textContent, '45 min flow · 12/h');
    assert.equal(doc.getElementById('af-pip-phase').textContent, 'Phase: running');
    h.panel.dispatch({ type: 'stop', at: Date.now(), reason: 'user' });
    h.panel.tick();
    assert.equal(chipMeta.textContent, 'flow', 'idle Flow says flow, not 0 min flow');
  } finally {
    pip.close();
    closePanel(h);
  }
});

test('PiP seeds last catch from the ledger and refreshes it on a profile switch', async () => {
  let profile = 'default';
  const now = Date.now();
  const defaultLog = summaryOf(bookOf([{ species: 'Walleye', rarity: 'Legendary', at: now - 5000 }]));
  const altLog = summaryOf(bookOf([{ species: 'Tuna', rarity: 'Common', at: now - 5000 }]));
  const h = await mountPanel({
    log: () => (profile === 'alt' ? altLog : defaultLog),
    logProfile: (name) => { if (name !== undefined) profile = name; return profile; },
    logProfiles: () => ['default', 'alt'],
  });
  const pip = installPip(h.window);
  installPipPreview(h.window);
  try {
    openSection(h, 'Session & guards');
    const { button } = pipRow(h);
    button.click();
    await waitFor(() => button.textContent === 'on', 'the PiP window opens');
    const doc = pip.pipDoc;
    const chipLast = doc.getElementById('af-pip-chip-last');
    assert.equal(chipLast.textContent, 'Last: Walleye · Legendary');
    const probe = h.dom.window.document.createElement('span');
    probe.style.color = '#f2c14e';
    assert.equal(chipLast.style.color, probe.style.color, 'seeded Legendary last catch is highlighted');
    const sel = h.root.querySelector('select[aria-label="Active catch profile"]');
    assert.ok(sel, 'the profile select renders');
    sel.value = 'alt';
    sel.dispatchEvent(new h.window.Event('change'));
    assert.equal(profile, 'alt', 'the test profile switched');
    assert.equal(chipLast.textContent, 'Last: Tuna · Common');
    probe.style.color = '#aab4bf';
    assert.equal(chipLast.style.color, probe.style.color, 'Common last catch stays muted');
    assert.equal(doc.getElementById('af-pip-last').textContent, 'Last: Tuna · Common', 'the fallback card follows');
  } finally {
    pip.close();
    closePanel(h);
  }
});

test('PiP Reload game appears for a result-missing hold and routes its click to the stuck-catch reload', async () => {
  const h = await mountPanel({ quiet: true });
  const pip = installPip(h.window);
  installPipPreview(h.window);
  try {
    openSection(h, 'Session & guards');
    const { button } = pipRow(h);
    h.panel.dispatch({ type: 'start', at: Date.now() });
    setRunningStatus(h);
    h.panel.tick();
    button.click();
    await waitFor(() => button.textContent === 'on', 'the PiP window opens');
    const doc = pip.pipDoc;
    const reloadBtn = doc.getElementById('af-pip-reload');
    assert.equal(reloadBtn.hidden, true, 'Reload game starts hidden');
    setRunningStatus(h, { resultMissing: true });
    h.panel.tick();
    assert.equal(h.panel.state().phase, 'paused');
    assert.equal(h.panel.state().pauseReason, 'result-missing');
    assert.equal(reloadBtn.hidden, false, 'Reload game shows on the stuck hold');
    assert.equal(reloadBtn.disabled, false);
    assert.match(reloadBtn.title, /clear the stuck catch/);
    assert.equal(doc.getElementById('af-pip-chip-phase').textContent, 'Phase: paused · waiting for game result');
    assert.equal(doc.getElementById('af-pip-pause').disabled, true, 'Resume is refused while result-missing');
    const shade = doc.getElementById('af-pip-shade');
    assert.ok(shade.classList.contains('show'));
    assert.match(shade.textContent, /Waiting for game result/);
    assert.equal(h.panel.pipPreview().frozen, false);
    reloadBtn.click();
    const rows = h.panel.receipts();
    const r = rows.find((x) => x.reloads && x.reloads.length);
    assert.ok(r, 'the stuck-catch click persists the receipt draft');
    assert.equal(r.reloads.length, 1, 'one reload is recorded');
    assert.equal(r.reloads[0].reason, 'result-missing');
    assert.equal(r.reloads[0].outcome, 'reloaded');
  } finally {
    pip.close();
    closePanel(h);
  }
});

test('PiP Reload game on a blind hold routes its click to the manual reload hatch', async () => {
  const h = await mountPanel({ quiet: true });
  const pip = installPip(h.window);
  installPipPreview(h.window);
  try {
    openSection(h, 'Session & guards');
    const { button } = pipRow(h);
    h.panel.dispatch({ type: 'start', at: Date.now() });
    setRunningStatus(h, { runAgeMs: 200000, sinceBubbleMs: 185000, sinceDialMs: 185000 });
    h.panel.state().startedAt = Date.now() - 200000;
    h.panel.tick();
    assert.equal(h.panel.state().phase, 'running');
    button.click();
    await waitFor(() => button.textContent === 'on', 'the PiP window opens');
    const reloadBtn = pip.pipDoc.getElementById('af-pip-reload');
    assert.equal(reloadBtn.hidden, false, 'Reload game shows on a blind hold');
    reloadBtn.click();
    const last = h.panel.lastBlindReload();
    assert.ok(last, 'the manual hatch records its decision');
    assert.equal(last.why, 'manual');
    assert.equal(last.outcome, 'reloaded');
    const rows = h.panel.receipts();
    const r = rows.find((x) => x.reloads && x.reloads.some((y) => y.reason === 'manual'));
    assert.ok(r, 'the manual reload is in the receipt draft');
  } finally {
    pip.close();
    closePanel(h);
  }
});

test('PiP warns when a ready preview stops drawing for 5 s and clears on a new draw, fallback or close', async () => {
  const h = await mountPanel();
  const pip = installPip(h.window);
  const clock = installClock(h);
  const pv = installPipPreview(h.window);
  try {
    openSection(h, 'Session & guards');
    const { button } = pipRow(h);
    h.panel.dispatch({ type: 'start', at: Date.now() });
    setRunningStatus(h);
    h.panel.tick();
    button.click();
    await waitFor(() => button.textContent === 'on', 'the PiP window opens');
    const doc = pip.pipDoc;
    const root = doc.getElementById('af-pip');
    const chipPhase = doc.getElementById('af-pip-chip-phase');
    const shade = doc.getElementById('af-pip-shade');
    assert.equal(h.panel.pipPreview().frozen, false);
    assert.equal(chipPhase.textContent, 'Phase: running');
    assert.ok(!shade.classList.contains('show'));

    clock.advance(4900);
    h.panel.tick();
    assert.equal(h.panel.pipPreview().frozen, false, 'no warning before 5 s');
    assert.equal(chipPhase.textContent, 'Phase: running');

    clock.advance(200);
    h.panel.tick();
    assert.equal(h.panel.pipPreview().frozen, true, 'a ready preview with no new draw is frozen after 5 s');
    assert.equal(chipPhase.textContent, 'Phase: running · preview frozen');
    assert.ok(root.classList.contains('is-frozen'));
    assert.ok(shade.classList.contains('show'));
    assert.equal(shade.querySelector('.af-pip-shade-title').textContent, 'Preview frozen');
    assert.equal(shade.querySelector('.af-pip-shade-sub').textContent, 'The game view stopped updating — reload if fishing is stuck');
    assert.match(doc.querySelector('.pip-dot').className, /warn/);

    pv.preview.draws += 1;
    clock.advance(100);
    h.panel.tick();
    assert.equal(h.panel.pipPreview().frozen, false, 'a new draw clears the frozen warning');
    assert.equal(chipPhase.textContent, 'Phase: running');
    assert.ok(!root.classList.contains('is-frozen'));
    assert.ok(!shade.classList.contains('show'));

    clock.advance(5000);
    h.panel.tick();
    assert.equal(h.panel.pipPreview().frozen, true);
    pv.preview.active = false;
    clock.advance(100);
    h.panel.tick();
    assert.ok(root.classList.contains('fallback'), 'the status card takes over when the preview stops');
    assert.equal(h.panel.pipPreview().frozen, false, 'fallback clears the frozen state');
    pip.pipWin.close();
    assert.equal(h.panel.pipPreview().frozen, false, 'closing resets the frozen state');
  } finally {
    clock.restore();
    pip.close();
    closePanel(h);
  }
});

test('the in-place switch renders off unless the owner turns it on, and one click tells the core', async () => {
  const h = await mountPanel();
  try {
    const row = Array.from(h.root.querySelectorAll('.row')).find((r) => {
      const label = r.querySelector('.label');
      return label && label.textContent === 'Recover a stuck catch without reloading';
    });
    assert.ok(row, 'the switch has its own row');
    const button = row.querySelector('button');
    assert.ok(button, 'the toggle exists');
    assert.equal(button.textContent, 'off', 'off when the stored preference has no such key');
    assert.equal(button.getAttribute('aria-pressed'), 'false');
    assert.ok(button.getAttribute('aria-labelledby'), 'the label names the toggle for assistive technology');

    const tuned = [];
    h.window.__fish.tune = (patch) => { tuned.push(patch); };
    button.click();
    assert.equal(h.window.__panel.inPlaceRecover, true, 'the click turns the preference on');
    // The panel builds its objects in the DOM realm, so compare values, not object identity.
    assert.equal(tuned.length, 1, 'and tells the core at once');
    assert.equal(tuned[0].inPlaceRecover, true);
    const store = h.window.localStorage;
    const saved = [];
    for (let i = 0; i < store.length; i++) saved.push(store.getItem(store.key(i)));
    assert.ok(saved.some((v) => v && v.includes('"inPlaceRecover":true')), 'and saves it');
    await waitFor(() => button.textContent === 'on', 'the toggle shows on', 6000);
    assert.equal(button.getAttribute('aria-pressed'), 'true');

    button.click();
    assert.equal(h.window.__panel.inPlaceRecover, false, 'a second click turns it back off');
    assert.equal(tuned.length, 2, 'and tells the core again');
    assert.equal(tuned[1].inPlaceRecover, false);
    await waitFor(() => button.textContent === 'off', 'the toggle shows off again', 6000);
  } finally {
    closePanel(h);
  }
});

test('a batched sell shows live progress and a Cancel button that stops the run after the current batch', async () => {
  const h = await mountPanel();
  try {
    const total = 1200;
    const rows = [];
    for (let i = 0; i < total; i++) {
      rows.push({ key: 'fish-' + i, id: 'fish-' + i, name: 'Anchovy', species: 'Anchovy', rarity: 'Common', quality: 'Decent', weight: 0.12, coins: 4, shards: 0, isShiny: false, isSold: false, isInAquarium: false, onDisplay: false, protected: false, reasonsText: [], createdAt: Date.UTC(2026, 11, 25) });
    }
    const snap = { ok: true, scope: 'u1', fish: rows.map(r => ({ id: r.id, name: r.name, weight: r.weight, isShiny: false, isInAquarium: false, isSold: false, createdAt: r.createdAt, shardsSellPrice: 0 })), skipped: 0, truncated: 0 };
    h.window.AutoFishGameInventory = {
      createReader: () => ({ read: () => snap }),
      analyze: () => rows,
      smartSellPlan: () => ({ count: total, picks: rows.map(r => r.key), coins: total * 4 }),
      rulesFromOverrides: () => ({}),
      filterRows: (list) => list,
      sortRows: (list) => list
    };
    let resolveJob = null;
    let progressCb = null;
    let cancelCb = null;
    let job = null;
    h.window.AutoFishGameInventoryBridge = {
      MAX_JOB_IDS: 500,
      ABORT_COPY: { cancelled: 'Cancelled. No fish were changed.', error: 'AutoFish could not complete the game action.' },
      BATCH_STOP_COPY: { cancelled: 'You cancelled the rest.' },
      findGameInventory: () => ({ mode: 'sell' }),
      apply: () => Promise.resolve({ status: 'failed', code: 'error', message: 'unused', doneIds: [], failedIds: [], opened: false, rateLimited: false }),
      applyBatched: (j, io) => {
        job = j;
        progressCb = io.onProgress;
        cancelCb = io.shouldCancel;
        return new Promise((resolve) => { resolveJob = resolve; });
      }
    };
    const root = h.root;
    h.window.__panel.openInventory();
    await tick(20);
    assert.equal(h.window.__panel.inventoryState().rows, total, 'the sheet read all rows');
    root.querySelectorAll('.inv-sel-row .inv-act')[0].click();
    await tick(5);
    assert.equal(h.window.__panel.inventoryState().selected, total, 'the smart-sell picks selected all 1,200 rows');
    const sellBtn = root.querySelector('button.inv-sell');
    assert.equal(sellBtn.disabled, false, 'sell is enabled with the sell screen open');
    sellBtn.click();
    await tick(5);
    const review = root.querySelector('.inv-review-card');
    assert.ok(review, 'the review dialog is open');
    assert.match(review.textContent, /Runs in 3 batches of up to 500 fish/);
    const confirm = review.querySelector('.inv-confirm');
    assert.equal(confirm.disabled, false);
    confirm.click();
    await tick(5);
    assert.ok(job && job.kind === 'sell' && job.ids.length === total, 'the panel sent one batched job');
    const state0 = h.window.__panel.inventoryState();
    assert.equal(state0.busy, true);
    assert.equal(state0.progress.batchCount, 3);
    assert.equal(state0.progress.total, total);
    assert.equal(root.querySelector('.inv-sheet').classList.contains('hide'), false, 'the sheet stays visible while the batch runs');
    const card = root.querySelector('.inv-progress-card');
    assert.ok(card, 'the progress card is shown');
    assert.equal(card.querySelector('.inv-progress-title').textContent, 'Selling fish…');
    assert.match(card.querySelector('.inv-progress-line').textContent, /Starting batch 1 of 3 · 0 of 1,200 fish/);
    const cancel = card.querySelector('.inv-cancel');
    assert.equal(cancel.textContent, 'Cancel');
    assert.equal(cancel.disabled, false);
    progressCb({ kind: 'sell', batchIndex: 1, batchCount: 3, batchesDone: 1, total, done: 500, coins: 2000 });
    await tick(5);
    assert.match(card.querySelector('.inv-progress-line').textContent, /Sold 500 of 1,200 fish · 1 of 3 batches done · 2,000 coins/);
    assert.equal(card.querySelector('.inv-progress-bar').style.transform, 'scaleX(0.42)');
    assert.equal(h.window.__panel.inventoryState().progress.batchesDone, 1);
    assert.equal(cancelCb(), false);
    cancel.click();
    await tick(5);
    assert.equal(cancelCb(), true, 'the cancel flag reaches the bridge');
    assert.equal(cancel.disabled, true);
    assert.equal(cancel.textContent, 'Cancelling after this batch…');
    assert.match(card.querySelector('.inv-progress-note').textContent, /finishes the batch already running, then stops/);
    assert.equal(h.window.__panel.inventoryState().progress.cancelling, true);
    resolveJob({ status: 'partial', code: 'partial', message: 'Sold 500 of 1200 fish.', doneIds: job.ids.slice(0, 500), failedIds: job.ids.slice(500), opened: false, rateLimited: false, coins: 2000, batchesDone: 1, batchCount: 3, lastErrorCode: 'cancelled' });
    await waitFor(() => h.window.__panel.inventoryState().busy === false, 'the job finishes');
    await tick(10);
    const state1 = h.window.__panel.inventoryState();
    assert.equal(state1.progress, null, 'the progress card is gone');
    assert.ok(!root.querySelector('.inv-progress-card'), 'the progress overlay is removed');
    assert.equal(root.querySelector('.inv-sheet').classList.contains('hide'), false, 'the sheet is still visible');
    const banner = root.querySelector('.inv-banner');
    assert.equal(banner.classList.contains('hide'), false, 'the result banner is shown');
    assert.equal(banner.querySelector('.inv-banner-text').textContent, 'Sold 500 of 1200 fish. 700 did not sell. You cancelled the rest.');
  } finally {
    closePanel(h);
  }
});

test('a batched move shows progress, keeps focus inside on Cancel, and cancels on unmount', async () => {
  const h = await mountPanel();
  try {
    const rows = [0, 1, 2].map(i => ({ key: 'fish-' + i, id: 'fish-' + i, name: 'Anchovy', species: 'Anchovy', rarity: 'Common', quality: 'Decent', weight: 0.12, coins: 4, shards: 0, isShiny: false, isSold: false, isInAquarium: false, onDisplay: false, protected: false, reasonsText: [], createdAt: Date.UTC(2026, 11, 25) }));
    const snap = { ok: true, scope: 'u1', fish: rows.map(r => ({ id: r.id, name: r.name, weight: r.weight, isShiny: false, isInAquarium: false, isSold: false, createdAt: r.createdAt, shardsSellPrice: 0 })), skipped: 0, truncated: 0 };
    h.window.AutoFishGameInventory = {
      createReader: () => ({ read: () => snap }),
      analyze: () => rows,
      smartSellPlan: () => ({ count: 0, picks: [], coins: 0 }),
      rulesFromOverrides: () => ({}),
      filterRows: (list) => list,
      sortRows: (list) => list
    };
    let resolveJob = null;
    let cancelCb = null;
    let job = null;
    h.window.AutoFishGameInventoryBridge = {
      MAX_JOB_IDS: 1,
      ABORT_COPY: { cancelled: 'Cancelled. No fish were changed.', error: 'AutoFish could not complete the game action.' },
      BATCH_STOP_COPY: { cancelled: 'You cancelled the rest.' },
      findGameInventory: () => null,
      apply: () => Promise.resolve({ status: 'failed', code: 'error', message: 'unused', doneIds: [], failedIds: [], opened: false, rateLimited: false }),
      applyBatched: (j, io) => {
        job = j;
        cancelCb = io.shouldCancel;
        return new Promise((resolve) => { resolveJob = resolve; });
      }
    };
    const root = h.root;
    h.window.__panel.openInventory();
    await tick(20);
    assert.equal(h.window.__panel.inventoryState().rows, 3, 'the sheet read all rows');
    const listRows = root.querySelectorAll('.inv-list li.inv-row');
    assert.equal(listRows.length, 3, 'three rows are shown');
    for (const li of listRows) li.click();
    await tick(5);
    assert.equal(h.window.__panel.inventoryState().selected, 3, 'three fish are selected');
    const moveBtn = root.querySelector('button.inv-primary');
    assert.equal(moveBtn.disabled, false, 'move is enabled');
    moveBtn.click();
    await tick(5);
    const review = root.querySelector('.inv-review-card');
    assert.ok(review, 'the move review dialog is open');
    assert.match(review.textContent, /Runs in 3 batches of up to 1 fish/);
    review.querySelector('.inv-confirm').click();
    await tick(5);
    assert.ok(job && job.kind === 'move-in' && job.ids.length === 3, 'the panel sent a batched move job');
    const card = root.querySelector('.inv-progress-card');
    assert.ok(card, 'the progress card is shown');
    assert.equal(card.querySelector('.inv-progress-title').textContent, 'Moving fish to the aquarium…');
    assert.match(card.querySelector('.inv-progress-line').textContent, /Starting batch 1 of 3 · 0 of 3 fish/);
    const cancel = card.querySelector('.inv-cancel');
    cancel.focus();
    assert.equal(root.activeElement, cancel, 'focus starts on Cancel');
    cancel.click();
    await tick(5);
    assert.equal(cancelCb(), true, 'the cancel flag reaches the bridge');
    assert.equal(root.activeElement, card, 'focus moves to the progress card when Cancel disables so keys stay inside');
    assert.equal(h.window.__panel.inventoryState().progress.cancelling, true);
    resolveJob({ status: 'partial', code: 'partial', message: 'Moved 1 of 3 fish.', doneIds: job.ids.slice(0, 1), failedIds: job.ids.slice(1), opened: false, rateLimited: false, coins: 0, batchesDone: 1, batchCount: 3, lastErrorCode: 'cancelled' });
    await waitFor(() => h.window.__panel.inventoryState().busy === false, 'the job finishes');
    await tick(10);
    const banner = root.querySelector('.inv-banner');
    assert.equal(banner.querySelector('.inv-banner-text').textContent, 'Moved 1 of 3 fish to the aquarium. 2 did not move. You cancelled the rest.');
    const move2 = root.querySelector('button.inv-primary');
    assert.equal(move2.disabled, false, 'a second batched move can start');
    move2.click();
    await tick(5);
    root.querySelector('.inv-review .inv-confirm').click();
    await tick(5);
    assert.ok(job.ids.length > 1, 'second batched move started');
    assert.equal(cancelCb(), false);
    h.window.__panel.unmount();
    assert.equal(cancelCb(), true, 'unmount cancels the run between batches');
    assert.ok(!root.querySelector('.inv-progress-card'), 'unmount removes the progress card');
    resolveJob({ status: 'aborted', code: 'cancelled', message: 'Cancelled. No fish were changed.', doneIds: [], failedIds: job.ids.slice(), opened: false, rateLimited: false, coins: 0, batchesDone: 0, batchCount: 2, lastErrorCode: 'cancelled' });
    await tick(10);
  } finally {
    closePanel(h);
  }
});

test('a single-batch sell keeps the old flow without a progress card', async () => {
  const h = await mountPanel();
  try {
    const rows = [0, 1].map(i => ({ key: 'fish-' + i, id: 'fish-' + i, name: 'Anchovy', species: 'Anchovy', rarity: 'Common', quality: 'Decent', weight: 0.12, coins: 4, shards: 0, isShiny: false, isSold: false, isInAquarium: false, onDisplay: false, protected: false, reasonsText: [], createdAt: Date.UTC(2026, 11, 25) }));
    const snap = { ok: true, scope: 'u1', fish: rows.map(r => ({ id: r.id, name: r.name, weight: r.weight, isShiny: false, isInAquarium: false, isSold: false, createdAt: r.createdAt, shardsSellPrice: 0 })), skipped: 0, truncated: 0 };
    h.window.AutoFishGameInventory = {
      createReader: () => ({ read: () => snap }),
      analyze: () => rows,
      smartSellPlan: () => ({ count: 2, picks: rows.map(r => r.key), coins: 8 }),
      rulesFromOverrides: () => ({}),
      filterRows: (list) => list,
      sortRows: (list) => list
    };
    h.window.AutoFishGameInventoryBridge = {
      MAX_JOB_IDS: 500,
      ABORT_COPY: { cancelled: 'Cancelled. No fish were changed.', error: 'AutoFish could not complete the game action.' },
      BATCH_STOP_COPY: { cancelled: 'You cancelled the rest.' },
      findGameInventory: () => ({ mode: 'sell' }),
      apply: () => Promise.resolve({ status: 'failed', code: 'error', message: 'unused', doneIds: [], failedIds: [], opened: false, rateLimited: false }),
      applyBatched: (j) => Promise.resolve({ status: 'done', code: 'done', message: 'Sold 2 fish for 8 dollars.', doneIds: j.ids.slice(), failedIds: [], opened: false, rateLimited: false, coins: 8, batchesDone: 1, batchCount: 1 })
    };
    const root = h.root;
    h.window.__panel.openInventory();
    await tick(20);
    root.querySelectorAll('.inv-sel-row .inv-act')[0].click();
    await tick(5);
    assert.equal(h.window.__panel.inventoryState().selected, 2, 'the smart-sell picks selected both rows');
    root.querySelector('button.inv-sell').click();
    await tick(5);
    const review = root.querySelector('.inv-review-card');
    assert.ok(review, 'the review dialog is open');
    assert.doesNotMatch(review.textContent, /Runs in \d+ batches/, 'a single-batch review has no batch note');
    review.querySelector('.inv-confirm').click();
    assert.equal(root.querySelector('.inv-sheet').classList.contains('hide'), true, 'the sheet hides for a single-batch job');
    assert.ok(!root.querySelector('.inv-progress-card'), 'no progress card is shown for a single-batch job');
    await waitFor(() => h.window.__panel.inventoryState().busy === false, 'the job finishes');
    await tick(10);
    assert.equal(root.querySelector('.inv-sheet').classList.contains('hide'), false, 'the sheet returns after the job');
    const banner = root.querySelector('.inv-banner');
    assert.equal(banner.querySelector('.inv-banner-text').textContent, 'Sold 2 fish for 8 coins.');
  } finally {
    closePanel(h);
  }
});

test('the 26,000-row inventory reuses its filtered list, plan and summary across ticks', async () => {
  const h = await mountPanel();
  try {
    const GameInventory = require('../src/game-inventory.js');
    const total = 26000;
    const fish = [];
    for (let i = 0; i < total; i++) {
      fish.push({
        id: i + 1,
        name: i % 2 ? 'Anchovy' : 'Tuna',
        weight: 0.1 + (i % 50) / 100,
        isShiny: false, isInAquarium: false, isSold: false,
        createdAt: Date.UTC(2026, 11, 25) + i, shardsSellPrice: 0,
      });
    }
    const snap = { ok: true, scope: 'u1', fish, skipped: 0, truncated: 0 };
    const calls = { reads: 0, analyzes: 0, filters: 0, sorts: 0, plans: 0 };
    h.window.AutoFishGameInventory = Object.assign({}, GameInventory, {
      createReader: () => ({ read: () => { calls.reads += 1; return snap; } }),
      analyze: (s, rules, catalog) => { calls.analyzes += 1; return GameInventory.analyze(s, rules, catalog); },
      filterRows: (rows, state) => { calls.filters += 1; return GameInventory.filterRows(rows, state); },
      sortRows: (rows, key, dir) => { calls.sorts += 1; return GameInventory.sortRows(rows, key, dir); },
      smartSellPlan: (rows, rules) => { calls.plans += 1; return GameInventory.smartSellPlan(rows, rules); },
    });
    const root = h.root;
    h.window.__panel.openInventory();
    assert.equal(h.window.__panel.inventoryState().rows, total, 'all rows are analyzed');
    assert.equal(calls.reads, 1);
    assert.equal(calls.analyzes, 1);
    assert.equal(calls.filters, 1, 'one filter pass on open');
    assert.equal(calls.sorts, 1, 'one sort pass on open');
    assert.equal(calls.plans, 1, 'one smart-sell plan on open');
    assert.equal(root.querySelectorAll('.inv-row').length, 80, 'the first page keeps the 80-row limit');
    assert.match(root.querySelector('.inv-summary').textContent, /26,000 fish/);

    await tick(650);
    assert.ok(calls.analyzes >= 2, 'the 500 ms tick reads and analyzes the snapshot again');
    assert.equal(calls.filters, 1, 'an unchanged tick reuses the filtered list');
    assert.equal(calls.sorts, 1, 'an unchanged tick does not sort 26,000 rows again');
    assert.equal(calls.plans, 1, 'an unchanged tick reuses the smart-sell plan');

    const check = root.querySelector('.inv-row .inv-check');
    check.checked = true;
    check.dispatchEvent(new h.window.Event('change', { bubbles: true }));
    assert.match(root.querySelector('.inv-sel-text').textContent, /Selected: 1 fish/);
    assert.equal(calls.filters, 1, 'a row selection reuses the filtered list');
    assert.equal(calls.sorts, 1, 'a row selection does not sort again');
    assert.equal(calls.plans, 1, 'a row selection reuses the plan');

    const search = root.querySelector('.inv-search');
    search.value = 'Tuna';
    search.dispatchEvent(new h.window.Event('input', { bubbles: true }));
    assert.equal(calls.filters, 2, 'a new query filters once');
    assert.equal(calls.sorts, 2, 'a new query sorts once');
    assert.equal(calls.plans, 1, 'a new query does not rebuild the plan');
    assert.equal(root.querySelectorAll('.inv-row').length, 80, 'the filtered page still caps at 80 rows');
  } finally {
    closePanel(h);
  }
});

test('inventory filter, plan and row caches refresh on a rule or filter change', async () => {
  const h = await mountPanel();
  try {
    const rows = [0, 1, 2].map(i => ({
      key: 'fish-' + i, id: 'fish-' + i, name: 'Anchovy', species: 'Anchovy', rarity: 'Common', quality: 'Decent',
      weight: 0.12, coins: 4, shards: 0, isShiny: false, isSold: false, isInAquarium: false, onDisplay: false,
      protected: false, reasonsText: [], createdAt: Date.UTC(2026, 11, 25),
    }));
    const snap = { ok: true, scope: 'u1', fish: rows.map(r => ({ id: r.id, name: r.name, weight: r.weight, isShiny: false, isInAquarium: false, isSold: false, createdAt: r.createdAt, shardsSellPrice: 0 })), skipped: 0, truncated: 0 };
    const calls = { analyzes: 0, filters: 0, sorts: 0, plans: 0 };
    h.window.AutoFishGameInventory = {
      createReader: () => ({ read: () => snap }),
      analyze: () => { calls.analyzes += 1; return rows.slice(); },
      rulesFromOverrides: (o) => ({ allowEpic: !!o.allowEpic, allowShiny: !!o.allowShiny, allowShards: !!o.allowShards, keepBest: !!o.keepBest }),
      smartSellPlan: (list, rules) => { calls.plans += 1; return { count: rules && rules.allowEpic ? list.length : 0, picks: [] }; },
      filterRows: (list) => { calls.filters += 1; return list.slice(); },
      sortRows: (list) => { calls.sorts += 1; return list.slice(); },
    };
    const root = h.root;
    h.window.__panel.openInventory();
    assert.equal(calls.filters, 1);
    assert.equal(calls.sorts, 1);
    assert.equal(calls.plans, 1);
    assert.match(root.querySelector('.inv-summary').textContent, /0 sellable/, 'the default plan protects all rows');

    const analysesBeforeToggle = calls.analyzes;
    root.querySelector('button.inv-link').click();
    const epicBox = root.querySelectorAll('.inv-rules-pop input[type="checkbox"]')[0];
    epicBox.checked = true;
    epicBox.dispatchEvent(new h.window.Event('change', { bubbles: true }));
    assert.equal(calls.analyzes, analysesBeforeToggle + 1, 'a rule toggle re-analyzes rows synchronously');
    assert.equal(calls.plans, 2, 'allowing Epic recomputes the plan once');
    assert.match(root.querySelector('.inv-summary').textContent, /3 sellable/, 'the summary uses the new plan');
    root.querySelectorAll('.inv-sel-row .inv-act')[0].click();
    assert.equal(calls.plans, 2, 'smart-sell picks reuse the cached plan');

    await tick(650);
    assert.ok(calls.analyzes >= analysesBeforeToggle + 2, 'the tick refreshes the data');
    assert.equal(calls.plans, 2, 'the rule toggle already refreshed; an unchanged tick reuses the plan');
    const afterRules = { filters: calls.filters, sorts: calls.sorts, plans: calls.plans };

    root.querySelector('button.inv-toggle').click();
    assert.equal(calls.filters, afterRules.filters + 1, 'a Shiny toggle filters again');
    assert.equal(calls.sorts, afterRules.sorts + 1, 'a Shiny toggle sorts again');
    assert.equal(calls.plans, afterRules.plans, 'a Shiny toggle reuses the plan');

    await tick(650);
    assert.equal(calls.filters, afterRules.filters + 1, 'an unchanged tick reuses the filtered list');
    assert.equal(calls.sorts, afterRules.sorts + 1, 'an unchanged tick reuses the sorted order');
    assert.equal(calls.plans, afterRules.plans, 'an unchanged tick reuses the plan');
  } finally {
    closePanel(h);
  }
});

test('inventory caches and selection refresh when the snapshot changes under the same counts', async () => {
  const h = await mountPanel();
  try {
    const base = [0, 1, 2].map(i => ({
      key: 'fish-' + i, id: 'fish-' + i, name: 'Anchovy', species: 'Anchovy', rarity: 'Common', quality: 'Decent',
      weight: 0.12, coins: 4, shards: 0, isShiny: false, isSold: false, isInAquarium: false, onDisplay: false,
      protected: false, reasons: [], reasonsText: [], createdAt: Date.UTC(2026, 11, 25),
    }));
    let mode = 0;
    const current = () => base.map(r => Object.assign({}, r, {
      protected: mode === 1 && r.key === 'fish-0',
      reasons: mode === 1 && r.key === 'fish-0' ? ['quality'] : [],
      reasonsText: mode === 1 && r.key === 'fish-0' ? ['Top quality'] : [],
      isSold: mode === 2 && r.key === 'fish-0',
    }));
    const snap = { ok: true, scope: 'u1', fish: base.map(r => ({ id: r.id, name: r.name, weight: r.weight, isShiny: false, isInAquarium: false, isSold: false, createdAt: r.createdAt, shardsSellPrice: 0 })), skipped: 0, truncated: 0 };
    const calls = { filters: 0, sorts: 0, plans: 0 };
    h.window.AutoFishGameInventory = {
      createReader: () => ({ read: () => snap }),
      analyze: () => current(),
      rulesFromOverrides: (o) => ({ allowEpic: !!o.allowEpic, allowShiny: !o.allowShiny, allowShards: !!o.allowShards, keepBest: !!o.keepBest }),
      smartSellPlan: (list) => { calls.plans += 1; return { count: list.filter(r => !r.protected && !r.isSold).length, picks: [] }; },
      filterRows: (list) => { calls.filters += 1; return list.slice(); },
      sortRows: (list) => { calls.sorts += 1; return list.slice(); },
    };
    const root = h.root;
    h.window.__panel.openInventory();
    const openCalls = { filters: calls.filters, sorts: calls.sorts, plans: calls.plans };
    const selectAll = root.querySelector('.inv-select-visible input');
    selectAll.checked = true;
    selectAll.dispatchEvent(new h.window.Event('change', { bubbles: true }));
    assert.equal(h.window.__panel.inventoryState().selected, 3, 'all unprotected rows are selected');
    assert.match(root.querySelector('.inv-summary').textContent, /0 kept by rules/);

    mode = 1;
    await tick(650);
    assert.equal(calls.filters, openCalls.filters + 1, 'a same-counts protection change refreshes the filtered rows');
    assert.equal(calls.sorts, openCalls.sorts + 1, 'a same-counts protection change sorts the fresh rows');
    assert.equal(calls.plans, openCalls.plans + 1, 'a same-counts protection change refreshes the plan');
    assert.match(root.querySelector('.inv-summary').textContent, /1 kept by rules/, 'the summary reflects the changed row');
    assert.equal(h.window.__panel.inventoryState().selected, 3, 'selection stays on the fresh row objects');

    mode = 2;
    await tick(650);
    assert.equal(h.window.__panel.inventoryState().selected, 2, 'a sold row is pruned from the selection');
    assert.match(root.querySelector('.inv-summary').textContent, /2 fish · 0 in aquarium · 0 on display · 0 kept by rules · 2 sellable/);
  } finally {
    closePanel(h);
  }
});

test('inventory select visible, clear and close reuse cached lists and reset selection', async () => {
  const h = await mountPanel();
  try {
    const rows = [0, 1, 2, 3].map(i => ({
      key: 'fish-' + i, id: 'fish-' + i, name: 'Anchovy', species: 'Anchovy', rarity: 'Common', quality: 'Decent',
      weight: 0.12, coins: 4, shards: 0, isShiny: false, isSold: false, isInAquarium: false, onDisplay: false,
      protected: i === 3, reasons: i === 3 ? ['quality'] : [], reasonsText: i === 3 ? ['Top quality'] : [],
      createdAt: Date.UTC(2026, 11, 25),
    }));
    const snap = { ok: true, scope: 'u1', fish: rows.map(r => ({ id: r.id, name: r.name, weight: r.weight, isShiny: false, isInAquarium: false, isSold: false, createdAt: r.createdAt, shardsSellPrice: 0 })), skipped: 0, truncated: 0 };
    const calls = { filters: 0, sorts: 0, plans: 0 };
    h.window.AutoFishGameInventory = {
      createReader: () => ({ read: () => snap }),
      analyze: () => rows.map(r => Object.assign({}, r, { reasons: r.reasons.slice(), reasonsText: r.reasonsText.slice() })),
      rulesFromOverrides: (o) => ({ allowEpic: !!o.allowEpic, allowShiny: !!o.allowShiny, allowShards: !!o.allowShards, keepBest: !!o.keepBest }),
      smartSellPlan: (list) => { calls.plans += 1; return { count: list.filter(r => !r.protected).length, picks: [] }; },
      filterRows: (list) => { calls.filters += 1; return list.slice(); },
      sortRows: (list) => { calls.sorts += 1; return list.slice(); },
    };
    const root = h.root;
    h.window.__panel.openInventory();
    const base = { filters: calls.filters, sorts: calls.sorts, plans: calls.plans };
    const selectAll = root.querySelector('.inv-select-visible input');
    assert.equal(root.querySelector('.inv-select-label').textContent, 'Select visible (3)', 'the label counts only selectable visible rows');
    assert.equal(selectAll.disabled, false, 'Select visible is enabled when a visible row is selectable');
    assert.match(selectAll.title, /Select 3 unprotected fish shown on this page/);
    assert.match(selectAll.title, /Shiny and other kept fish stay unselected/);
    assert.equal(selectAll.getAttribute('aria-label'), selectAll.title, 'the checkbox title also names it for assistive tech');
    selectAll.checked = true;
    selectAll.dispatchEvent(new h.window.Event('change', { bubbles: true }));
    assert.equal(h.window.__panel.inventoryState().selected, 3, 'Select visible skips the protected row');
    assert.equal(selectAll.checked, true, 'the checkbox stays checked when every selectable visible row is selected');
    assert.equal(calls.filters, base.filters, 'Select visible reuses the filtered list');
    assert.equal(calls.sorts, base.sorts, 'Select visible reuses the sorted list');
    assert.equal(calls.plans, base.plans, 'Select visible reuses the plan');

    Array.from(root.querySelectorAll('.inv-sel-row button')).find(b => b.textContent === 'Clear').click();
    assert.equal(h.window.__panel.inventoryState().selected, 0, 'Clear drops the selection');
    assert.equal(selectAll.checked, false, 'Clear unchecks Select visible');
    assert.equal(root.querySelector('.inv-select-label').textContent, 'Select visible (3)', 'the label still shows the selectable visible count after Clear');
    assert.equal(calls.filters, base.filters, 'Clear reuses the filtered list');
    assert.equal(calls.plans, base.plans, 'Clear reuses the plan');

    selectAll.checked = true;
    selectAll.dispatchEvent(new h.window.Event('change', { bubbles: true }));
    assert.equal(h.window.__panel.inventoryState().selected, 3);
    h.window.__panel.closeInventory();
    assert.equal(h.window.__panel.inventoryState().open, false, 'the sheet closes');
    h.window.__panel.openInventory();
    assert.equal(h.window.__panel.inventoryState().selected, 0, 'closing resets the selection');
    assert.equal(calls.filters, base.filters, 'reopening with unchanged data reuses the filtered list');
    assert.equal(calls.sorts, base.sorts, 'reopening with unchanged data reuses the sorted list');
    assert.equal(calls.plans, base.plans, 'reopening with unchanged data reuses the plan');
  } finally {
    closePanel(h);
  }
});

function inventoryRow(i, overrides) {
  return Object.assign({
    key: 'fish-' + i, id: 'fish-' + i, name: 'Anchovy', species: 'Anchovy', rarity: 'Common', quality: 'Decent',
    weight: 0.12, coins: 4, shards: 0, shardsSellPrice: 0, isShiny: false, isSold: false, isInAquarium: false,
    onDisplay: false, protected: false, reasons: [], reasonsText: [], createdAt: Date.UTC(2026, 11, 25),
  }, overrides || {});
}

function installInventoryFixture(h, rows, options) {
  const opts = options || {};
  const GameInventory = require('../src/game-inventory.js');
  const snap = {
    ok: true, scope: 'u1', skipped: 0, truncated: 0,
    fish: rows.map(r => ({ id: r.id, name: r.name, weight: r.weight, isShiny: r.isShiny, isInAquarium: r.isInAquarium, isSold: r.isSold, createdAt: r.createdAt, shardsSellPrice: r.shardsSellPrice || 0 })),
  };
  h.window.AutoFishGameInventory = {
    createReader: () => ({ read: () => snap }),
    analyze: () => rows.map(r => Object.assign({}, r, { reasons: [], reasonsText: [] })),
    rulesFromOverrides: (o) => ({ allowEpic: !!o.allowEpic, allowShiny: !!o.allowShiny, allowShards: !!o.allowShards, keepBest: o.keepBest !== false }),
    smartSellPlan: (list) => {
      const picks = list.filter(r => !r.protected).map(r => r.key);
      return { count: picks.length, picks, coins: 0 };
    },
    filterRows: (list, state) => GameInventory.filterRows(list, state),
    sortRows: (list, sort, dir) => GameInventory.sortRows(list, sort, dir),
  };
  h.window.AutoFishGameInventoryBridge = {
    MAX_JOB_IDS: 500,
    ABORT_COPY: { 'hidden-tab': 'hidden tab' },
    findGameInventory: () => (opts.sellOpen ? { mode: 'sell' } : null),
    openGameInventory: async () => ({ present: true }),
  };
}

test('inventory sheet keeps closed menus, the empty banner and the empty state hidden', async () => {
  const h = await mountPanel();
  try {
    const rows = [
      inventoryRow(0),
      inventoryRow(1, { name: 'Shrimp', rarity: 'Rare', quality: 'Fine', coins: 30 }),
      inventoryRow(2, { name: 'Tuna', rarity: 'Epic', quality: 'Exquisite', coins: 200 }),
    ];
    installInventoryFixture(h, rows);
    const root = h.root;
    h.window.__panel.openInventory();
    await tick(20);
    assert.equal(h.window.__panel.inventoryState().open, true, 'the sheet opens');
    assert.equal(root.querySelectorAll('.inv-row').length, 3, 'all rows render');
    assert.match(root.querySelector('.inv-summary').textContent, /3 fish/);

    const menus = Array.from(root.querySelectorAll('.inv-menu'));
    assert.equal(menus.length, 3, 'rarity, quality and rules menus exist');
    for (const menu of menus) {
      assert.ok(menu.classList.contains('hide'), 'menu starts hidden');
      assert.equal(h.window.getComputedStyle(menu).display, 'none', 'a closed menu is not painted over the rows');
    }
    for (const selector of ['.inv-banner', '.inv-empty']) {
      const node = root.querySelector(selector);
      assert.ok(node.classList.contains('hide'), selector + ' starts hidden');
      assert.equal(h.window.getComputedStyle(node).display, 'none', selector + ' stays out of the layout until needed');
    }

    const rarityBtn = root.querySelector('button[aria-controls="inv-rarity-menu"]');
    const qualityBtn = root.querySelector('button[aria-controls="inv-quality-menu"]');
    const rarityMenu = root.querySelector('#inv-rarity-menu');
    const qualityMenu = root.querySelector('#inv-quality-menu');
    rarityBtn.click();
    assert.equal(rarityBtn.getAttribute('aria-expanded'), 'true');
    assert.equal(h.window.getComputedStyle(rarityMenu).display, 'flex', 'opening Rarity shows only that menu');
    assert.equal(h.window.getComputedStyle(qualityMenu).display, 'none');
    qualityBtn.click();
    assert.equal(rarityBtn.getAttribute('aria-expanded'), 'false');
    assert.equal(h.window.getComputedStyle(rarityMenu).display, 'none', 'opening Quality closes Rarity');
    assert.equal(qualityBtn.getAttribute('aria-expanded'), 'true');
    assert.equal(h.window.getComputedStyle(qualityMenu).display, 'flex');

    const firstQuality = qualityMenu.querySelector('input[type="checkbox"]');
    firstQuality.focus();
    firstQuality.dispatchEvent(new h.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    assert.equal(qualityBtn.getAttribute('aria-expanded'), 'false');
    assert.equal(h.window.getComputedStyle(qualityMenu).display, 'none', 'Escape closes the open filter menu');
    assert.equal(h.window.__panel.inventoryState().open, true, 'the first Escape does not close the sheet');
    assert.equal((root.activeElement || h.window.document.activeElement), qualityBtn, 'focus returns to the filter button');

    const rulesBtn = root.querySelector('button[aria-controls="inv-rules-pop"]');
    const rulesPop = root.querySelector('#inv-rules-pop');
    rulesBtn.click();
    assert.equal(rulesBtn.getAttribute('aria-expanded'), 'true');
    assert.equal(h.window.getComputedStyle(rulesPop).display, 'flex', 'the rules popover opens on click');
    root.querySelector('.inv-summary').click();
    assert.equal(rulesBtn.getAttribute('aria-expanded'), 'false', 'a click outside closes the rules popover');
    assert.equal(h.window.getComputedStyle(rulesPop).display, 'none');

    rarityBtn.click();
    assert.equal(h.window.getComputedStyle(rarityMenu).display, 'flex');
    root.querySelector('.inv-sheet').dispatchEvent(new h.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    assert.equal(h.window.getComputedStyle(rarityMenu).display, 'none');
    assert.equal(h.window.__panel.inventoryState().open, true);
    root.querySelector('.inv-sheet').dispatchEvent(new h.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    assert.equal(h.window.__panel.inventoryState().open, false, 'the next Escape closes the sheet');
  } finally {
    closePanel(h);
  }
});

test('inventory sheet toggles list and grid layouts, keeps selection, and hides the empty search clear', async () => {
  const h = await mountPanel();
  try {
    const rows = [
      inventoryRow(0),
      inventoryRow(1, { name: 'Shrimp', rarity: 'Rare', quality: 'Fine', coins: 30 }),
      inventoryRow(2, { name: 'Tuna', rarity: 'Epic', quality: 'Exquisite', coins: 200 }),
      inventoryRow(3, { name: 'Salmon', rarity: 'Uncommon', quality: 'Impressive', coins: 80 }),
    ];
    installInventoryFixture(h, rows);
    const root = h.root;
    h.window.__panel.openInventory();
    await tick(20);
    assert.equal(h.window.__panel.inventoryState().layout, 'list');
    const listBtn = root.querySelector('button.inv-view-btn[title="List view"]');
    const gridBtn = root.querySelector('button.inv-view-btn[title="Grid view"]');
    const list = root.querySelector('.inv-list');
    assert.ok(listBtn && gridBtn, 'both layout options exist');
    assert.equal(listBtn.getAttribute('aria-pressed'), 'true');
    assert.equal(gridBtn.getAttribute('aria-pressed'), 'false');
    assert.equal(list.classList.contains('inv-grid'), false);

    gridBtn.click();
    assert.equal(h.window.__panel.inventoryState().layout, 'grid');
    assert.equal(gridBtn.getAttribute('aria-pressed'), 'true');
    assert.equal(listBtn.getAttribute('aria-pressed'), 'false');
    assert.ok(list.classList.contains('inv-grid'), 'the grid layout class is applied');
    assert.equal(list.getAttribute('aria-label'), 'Fish inventory cards');
    assert.equal(root.querySelectorAll('.inv-row').length, 4, 'every row renders in the grid');
    assert.equal(cssRule(root, '.inv-list.inv-grid').style.display, 'grid', 'the grid CSS rule is active');

    root.querySelector('.inv-row').click();
    assert.equal(h.window.__panel.inventoryState().selected, 1, 'row selection works in the grid');
    listBtn.click();
    assert.equal(h.window.__panel.inventoryState().layout, 'list');
    assert.equal(list.classList.contains('inv-grid'), false);
    assert.equal(h.window.__panel.inventoryState().selected, 1, 'selection survives the layout switch');
    gridBtn.click();

    const clearBtn = root.querySelector('.inv-search-clear');
    const search = root.querySelector('.inv-search');
    assert.equal(h.window.getComputedStyle(clearBtn).display, 'none', 'the search clear button stays hidden with an empty query');
    search.value = 'shrimp';
    search.dispatchEvent(new h.window.Event('input', { bubbles: true }));
    assert.equal(h.window.__panel.inventoryState().rows, 4, 'the snapshot row count is unchanged by search');
    assert.equal(root.querySelectorAll('.inv-row').length, 1, 'search filters the grid');
    assert.notEqual(h.window.getComputedStyle(clearBtn).display, 'none', 'the search clear button shows with a query');
    clearBtn.click();
    assert.equal(search.value, '');
    assert.equal(root.querySelectorAll('.inv-row').length, 4);
    assert.equal(h.window.getComputedStyle(clearBtn).display, 'none');

    search.value = 'zzzz';
    search.dispatchEvent(new h.window.Event('input', { bubbles: true }));
    const empty = root.querySelector('.inv-empty');
    const emptyBtn = empty.querySelector('button.inv-act');
    assert.equal(root.querySelectorAll('.inv-row').length, 0, 'no-match search hides every row');
    assert.equal(h.window.getComputedStyle(list).display, 'none', 'the empty list box is not drawn under the no-results state');
    assert.equal(h.window.getComputedStyle(empty).display, 'flex', 'the no-results empty state is shown');
    assert.match(root.querySelector('.inv-empty-text').textContent, /No fish match these filters/);
    assert.equal(emptyBtn.textContent, 'Clear filters', 'the no-results state offers Clear filters');
    assert.notEqual(h.window.getComputedStyle(emptyBtn).display, 'none', 'Clear filters is visible');
    emptyBtn.click();
    assert.equal(search.value, '', 'Clear filters clears the search box');
    assert.equal(root.querySelectorAll('.inv-row').length, 4, 'Clear filters restores the rows');
    assert.equal(h.window.getComputedStyle(empty).display, 'none', 'the empty state hides again after Clear filters');
    assert.equal(h.window.__panel.inventoryState().layout, 'grid', 'Clear filters keeps the chosen layout');
    assert.equal(h.window.getComputedStyle(clearBtn).display, 'none', 'the search clear hides again after Clear filters');

    h.window.__panel.closeInventory();
    h.window.__panel.openInventory();
    await tick(10);
    assert.equal(h.window.__panel.inventoryState().layout, 'grid', 'the chosen layout stays in memory across reopen');
    assert.equal(h.window.__panel.inventoryState().selected, 0, 'closing still resets selection');
    assert.ok(root.querySelector('.inv-list').classList.contains('inv-grid'));
  } finally {
    closePanel(h);
  }
});

test('inventory tabs show the aquarium view and hide Sell while the aquarium tab is active', async () => {
  const h = await mountPanel();
  try {
    const rows = [
      inventoryRow(0, { name: 'Anchovy', coins: 10 }),
      inventoryRow(1, { name: 'Tuna', coins: 50, rarity: 'Rare', quality: 'Fine' }),
      inventoryRow(2, { name: 'Guppy', coins: 20, isInAquarium: true }),
      inventoryRow(3, { name: 'Angelfish', coins: 80, rarity: 'Epic', quality: 'Exquisite', isInAquarium: true }),
    ];
    installInventoryFixture(h, rows, { sellOpen: true });
    const root = h.root;
    h.window.__panel.openInventory();
    await tick(10);
    const invTab = root.querySelector('button.inv-tab[aria-selected="true"]');
    const tabs = Array.from(root.querySelectorAll('button.inv-tab'));
    const inventoryTab = tabs.find(b => /Inventory/.test(b.textContent));
    const aquariumTab = tabs.find(b => /Aquarium/.test(b.textContent));
    assert.ok(inventoryTab && aquariumTab, 'both inventory tabs exist');
    assert.equal(inventoryTab.textContent, 'Inventory 2', 'inventory count excludes aquarium fish');
    assert.equal(aquariumTab.textContent, 'Aquarium 2', 'aquarium tab shows the aquarium count');
    assert.equal(invTab, inventoryTab, 'the inventory tab starts selected');
    assert.equal(aquariumTab.getAttribute('aria-selected'), 'false');
    const rowNames = () => Array.from(root.querySelectorAll('.inv-row .inv-name')).map(n => n.textContent);
    assert.deepEqual(rowNames(), ['Tuna', 'Anchovy'], 'the inventory tab lists only non-aquarium fish, highest value first');

    const sellBtn = root.querySelector('.inv-foot button.inv-sell');
    const moveBtn = root.querySelector('.inv-foot button.inv-primary');
    const hint = root.querySelector('.inv-hint');
    assert.equal(sellBtn.classList.contains('hide'), false, 'Sell shows on the inventory tab');
    assert.equal(sellBtn.disabled, true, 'Sell starts disabled with nothing selected');
    assert.match(hint.textContent, /Close the sell screen to move fish/, 'the sell-screen hint explains the paused Move');
    root.querySelector('.inv-row').click();
    assert.equal(h.window.__panel.inventoryState().selected, 1, 'an inventory fish can be selected');
    assert.equal(sellBtn.disabled, false, 'Sell enables for a selected fish while the sell screen is open');
    assert.equal(moveBtn.disabled, true, 'Move stays disabled while the sell screen is open');

    aquariumTab.click();
    await tick(10);
    assert.equal(h.window.__panel.inventoryState().view, 'aquarium', 'the Aquarium tab switches the view');
    assert.equal(aquariumTab.getAttribute('aria-selected'), 'true');
    assert.equal(inventoryTab.getAttribute('aria-selected'), 'false');
    assert.deepEqual(rowNames(), ['Angelfish', 'Guppy'], 'the Aquarium tab lists only aquarium fish');
    assert.equal(h.window.__panel.inventoryState().selected, 0, 'switching tabs drops the inventory selection');
    assert.equal(sellBtn.classList.contains('hide'), true, 'Sell is hidden on the Aquarium tab');
    assert.equal(h.window.getComputedStyle(sellBtn).display, 'none', 'the hidden Aquarium Sell button is not painted');
    assert.equal(moveBtn.textContent, 'Move 0 to inventory', 'the footer offers Move back on the Aquarium tab');
    root.querySelector('.inv-row').click();
    assert.equal(h.window.__panel.inventoryState().selected, 1, 'an aquarium fish can be selected');
    assert.equal(sellBtn.classList.contains('hide'), true, 'Sell stays hidden after selecting an aquarium fish');
    assert.equal(h.window.getComputedStyle(sellBtn).display, 'none', 'Sell is still not painted for a selected aquarium fish');
    assert.equal(moveBtn.textContent, 'Move 1 to inventory', 'Move counts the selected aquarium fish');
    assert.equal(moveBtn.disabled, true, 'Move stays disabled while the sell screen is open');
    assert.match(hint.textContent, /Close the sell screen to move fish/);

    inventoryTab.click();
    await tick(10);
    assert.equal(h.window.__panel.inventoryState().view, 'inventory');
    assert.equal(h.window.__panel.inventoryState().selected, 0, 'switching back drops the aquarium selection');
    assert.deepEqual(rowNames(), ['Tuna', 'Anchovy'], 'the Inventory tab restores its own fish');
    assert.equal(sellBtn.classList.contains('hide'), false, 'Sell shows again on the Inventory tab');
    assert.notEqual(h.window.getComputedStyle(sellBtn).display, 'none', 'Sell is painted again on the Inventory tab');
    assert.equal(sellBtn.disabled, true, 'Sell is disabled again with nothing selected');
  } finally {
    closePanel(h);
  }
});

test('inventory sort select and direction button reorder the rows', async () => {
  const h = await mountPanel();
  try {
    const rows = [
      inventoryRow(0, { name: 'Zeta', coins: 10, weight: 1.2, rarity: 'Common', quality: 'Decent' }),
      inventoryRow(1, { name: 'Alpha', coins: 50, weight: 3, rarity: 'Rare', quality: 'Fine' }),
      inventoryRow(2, { name: 'Mid', coins: 30, weight: 2, rarity: 'Epic', quality: 'Exquisite' }),
      inventoryRow(3, { name: 'Beta', coins: 20, weight: 0.5, rarity: 'Uncommon', quality: 'Impressive' }),
    ];
    installInventoryFixture(h, rows);
    const root = h.root;
    h.window.__panel.openInventory();
    await tick(10);
    const rowNames = () => Array.from(root.querySelectorAll('.inv-row .inv-name')).map(n => n.textContent);
    const sortSelect = root.querySelector('select.inv-sort');
    const dirBtn = root.querySelector('button.inv-dir');
    assert.equal(sortSelect.value, 'value', 'the default sort is value');
    assert.equal(h.window.__panel.inventoryState().view, 'inventory');
    assert.deepEqual(rowNames(), ['Alpha', 'Mid', 'Beta', 'Zeta'], 'the default sort is highest value first');
    const dirIcon = () => dirBtn.querySelector('svg[data-icon]').getAttribute('data-icon');
    assert.equal(dirBtn.textContent, '', 'the direction button is icon-only');
    assert.equal(dirIcon(), 'arrow_down_narrow_wide');
    assert.equal(dirBtn.getAttribute('data-dir'), 'desc');
    assert.equal(dirBtn.getAttribute('aria-label'), 'Sort direction: descending');
    assert.equal(dirBtn.title, 'Sort direction: descending');

    sortSelect.value = 'name';
    sortSelect.dispatchEvent(new h.window.Event('change', { bubbles: true }));
    assert.deepEqual(rowNames(), ['Zeta', 'Mid', 'Beta', 'Alpha'], 'choosing Name sorts descending while the direction stays desc');
    assert.equal(sortSelect.value, 'name');
    assert.equal(dirIcon(), 'arrow_down_narrow_wide');

    dirBtn.click();
    assert.deepEqual(rowNames(), ['Alpha', 'Beta', 'Mid', 'Zeta'], 'the direction button flips the name sort to ascending');
    assert.equal(dirIcon(), 'arrow_up_narrow_wide');
    assert.equal(dirBtn.getAttribute('data-dir'), 'asc');
    assert.equal(dirBtn.getAttribute('aria-label'), 'Sort direction: ascending');
    assert.equal(dirBtn.title, 'Sort direction: ascending');

    sortSelect.value = 'weight';
    sortSelect.dispatchEvent(new h.window.Event('change', { bubbles: true }));
    assert.deepEqual(rowNames(), ['Beta', 'Zeta', 'Mid', 'Alpha'], 'changing the sort keeps the chosen ascending direction');
    assert.equal(sortSelect.value, 'weight');
    assert.equal(dirIcon(), 'arrow_up_narrow_wide');
  } finally {
    closePanel(h);
  }
});

test('inventory card sections and controls use inline filled icons without text glyphs', async () => {
  const h = await mountPanel();
  try {
    const rows = [
      inventoryRow(0, { name: 'The Largest Mouth Bass', rarity: 'Epic', quality: 'Impressive', weight: 68.82, coins: 11000, isShiny: true, protected: true, reasons: ['quality'], reasonsText: ['Top quality'] }),
      inventoryRow(1, { name: 'Ribbon Moray', rarity: 'Rare', quality: 'Impressive', weight: 28.27, coins: 3800, isShiny: true }),
      inventoryRow(2, { name: 'Billy Bass', rarity: 'Secret', quality: 'Exquisite', weight: 4.41, coins: 3492, protected: true, reasons: ['secret'], reasonsText: ['Secret rarity'] }),
      inventoryRow(3, { name: 'Garden Eel', rarity: 'Christmas', quality: 'Exquisite', weight: 10.82, coins: 6350 }),
    ];
    installInventoryFixture(h, rows);
    const root = h.root;
    h.window.__panel.openInventory();
    await tick(10);
    root.querySelector('button.inv-view-btn[title="Grid view"]').click();

    const card = root.querySelector('.inv-row');
    assert.equal(card.querySelector('.inv-name').textContent, 'The Largest Mouth Bass', 'the longest name card renders first');
    assert.equal(card.querySelector('.inv-name-line .inv-badge'), null, 'badges sit outside the name line');
    const badges = card.querySelector('.inv-badges');
    assert.ok(badges, 'grid cards have a dedicated badges row');
    assert.deepEqual(Array.from(badges.querySelectorAll('.inv-badge')).map((b) => b.textContent), ['Shiny', 'Kept'], 'Shiny and Kept wrap inside the badges row');
    for (const cls of ['.inv-m-rarity', '.inv-m-quality', '.inv-m-weight', '.inv-m-coins', '.inv-m-date']) {
      assert.ok(card.querySelector('.inv-meta ' + cls), 'the card meta keeps ' + cls);
    }
    assert.equal(card.querySelector('.inv-m-coins').textContent, '11,000 coins');
    assert.equal(card.querySelector('.inv-m-weight').textContent, '68.82 kg');
    const metaTop = card.querySelector('.inv-meta .inv-m-row-top');
    const metaBottom = card.querySelector('.inv-meta .inv-m-row-bottom');
    assert.ok(metaTop && metaBottom, 'card meta has two separate flex rows');
    assert.deepEqual(Array.from(metaTop.children).map((node) => node.className), ['inv-m-rarity', 'inv-m-quality', 'inv-m-date'], 'row 1 holds rarity, quality and date');
    assert.deepEqual(Array.from(metaBottom.children).map((node) => node.className), ['inv-m-weight', 'inv-m-coins'], 'row 2 holds weight and coins');

    const iconIn = (selector) => {
      const svg = root.querySelector(selector);
      return svg && svg.getAttribute('data-icon');
    };
    assert.equal(iconIn('.inv-search-icon svg'), 'search');
    assert.deepEqual(Array.from(root.querySelectorAll('button.inv-tab svg[data-icon]')).map((s) => s.getAttribute('data-icon')), ['package', 'waves'], 'tabs use filled package and waves icons');
    assert.equal(iconIn('button[aria-controls="inv-rarity-menu"] svg'), 'chevron_down');
    assert.equal(iconIn('button[aria-controls="inv-quality-menu"] svg'), 'chevron_down');
    assert.deepEqual(Array.from(root.querySelectorAll('button.inv-toggle svg[data-icon]')).map((s) => s.getAttribute('data-icon')), ['sparkles', 'gem', 'bookmark'], 'Shiny, Shards and Kept toggles use filled icons');
    assert.deepEqual(Array.from(root.querySelectorAll('.inv-sel-row button.inv-act svg[data-icon]')).map((s) => s.getAttribute('data-icon')), ['sparkles', 'eraser'], 'Smart-sell picks and Clear use filled icons');
    assert.deepEqual(Array.from(root.querySelectorAll('button.inv-view-btn svg[data-icon]')).map((s) => s.getAttribute('data-icon')), ['list', 'layout_grid'], 'List and Grid use filled icons');
    assert.equal(iconIn('.inv-more svg'), 'chevron_down');
    assert.equal(iconIn('.inv-rules-row button.inv-link svg'), 'pencil');
    assert.equal(iconIn('.inv-foot button.inv-primary svg'), 'arrow_right_left');
    assert.equal(iconIn('.inv-foot button.inv-sell svg'), 'coins');
    assert.equal(iconIn('.inv-hint svg'), 'info');

    const rarityBtn = root.querySelector('button[aria-controls="inv-rarity-menu"]');
    assert.equal(rarityBtn.textContent, 'Rarity', 'the dropdown caret is an icon, not a text glyph');
    assert.equal(root.querySelector('button[aria-controls="inv-quality-menu"]').textContent, 'Quality');
    rarityBtn.click();
    const epicBox = Array.from(root.querySelectorAll('#inv-rarity-menu .inv-menu-item')).find((l) => l.textContent === 'Epic').querySelector('input');
    epicBox.checked = true;
    epicBox.dispatchEvent(new h.window.Event('change', { bubbles: true }));
    assert.equal(rarityBtn.querySelector('.inv-filter-label').textContent, 'Rarity (1)', 'the filter count stays in the label span');
    assert.equal(rarityBtn.querySelector('svg').getAttribute('data-icon'), 'chevron_down');

    const search = root.querySelector('.inv-search');
    search.value = 'zzzz';
    search.dispatchEvent(new h.window.Event('input', { bubbles: true }));
    assert.equal(iconIn('.inv-empty-icon svg'), 'fish');
    assert.equal(iconIn('.inv-empty button.inv-act svg'), 'eraser', 'Clear filters uses the eraser icon');
    assert.equal(root.querySelector('.inv-empty button.inv-act').textContent, 'Clear filters');
    assert.equal(iconIn('.inv-empty-acts button.inv-act:nth-child(2) svg'), 'external_link');

    const fillCss = cssRule(root, '.msi.fill');
    assert.match(fillCss.cssText, /fill:\s*currentcolor/i, 'filled icons paint solid with the current text color');
    assert.match(fillCss.cssText, /stroke:\s*none/, 'filled icons do not also draw an outline');
    assert.ok(root.querySelector('.inv-foot button.inv-primary svg').classList.contains('fill'), 'sheet icons carry the fill class');
    const panelIcon = root.querySelector('.ver svg.msi');
    assert.ok(panelIcon && !panelIcon.classList.contains('fill'), 'icons outside the sheet keep the outline set');

    const svgs = Array.from(root.querySelectorAll('.inv-sheet svg'));
    assert.ok(svgs.length >= 20, 'the sheet renders inline filled icons');
    for (const svg of svgs) {
      assert.equal(svg.getAttribute('viewBox'), '0 0 24 24', 'each icon is a 24px viewBox');
      assert.equal(svg.getAttribute('aria-hidden'), 'true', 'decorative icons stay out of the accessibility tree');
      assert.ok(svg.getAttribute('data-icon'), 'each icon carries its stable name');
      assert.ok(svg.classList.contains('msi') && svg.classList.contains('fill'), 'each sheet icon uses the filled style');
      assert.ok(svg.children.length > 0, 'each filled icon has at least one shape');
    }
    assert.equal(root.querySelectorAll('.inv-sheet img').length, 0, 'the sheet does not load external icon images');
  } finally {
    closePanel(h);
  }
});

test('smart-sell picks follow rarity/quality rules and current filters and keep Shiny fish out by default', async () => {
  const h = await mountPanel();
  try {
    const GameInventory = require('../src/game-inventory.js');
    const defs = [
      // Anchovy (Common, 0.1..0.3): Pristine >= .28, Exquisite >= .235, Impressive >= .19, Fine >= .145.
      ['Anchovy', 0.3, 'c-best'],
      ['Anchovy', 0.29, 'c-pristine'],
      ['Anchovy', 0.12, 'c-decent'],
      ['Anchovy', 0.24, 'c-shiny', { isShiny: true }],
      // Arctic Char (Uncommon, 1..10): Pristine >= 9.1, Exquisite >= 7.075, Impressive >= 5.05.
      ['Arctic Char', 10, 'u-best'],
      ['Arctic Char', 5.1, 'u-impressive'],
      ['Arctic Char', 1.2, 'u-decent'],
      ['Arctic Char', 5.1, 'u-shiny', { isShiny: true }],
      ['Arctic Char', 1.2, 'u-shards', { shardsSellPrice: 3 }],
      ['Arctic Char', 1.2, 'u-aq', { isInAquarium: true }],
      ['Arctic Char', 1.2, 'u-sold', { isSold: true }],
      // Anemone (Rare, 1..10): Pristine >= 9.1, Exquisite >= 7.075, Impressive >= 5.05, Fine >= 3.025.
      ['Anemone', 10, 'r-best'],
      ['Anemone', 9.1, 'r-pristine'],
      ['Anemone', 7.1, 'r-exquisite'],
      ['Anemone', 5.1, 'r-impressive'],
      ['Anemone', 3.1, 'r-fine'],
      ['Anemone', 1.2, 'r-decent'],
      ['Anemone', 7.1, 'r-shiny', { isShiny: true }],
      // American Alligator (Epic) and A Penguin? (Legendary) stay protected by rarity.
      ['American Alligator', 500, 'e-fine'],
      ['A Penguin?', 5, 'k1'],
    ];
    const fish = defs.map(([name, weight, id, extra], n) => Object.assign({
      id, name, weight, isShiny: false, isSold: false, isInAquarium: false,
      createdAt: Date.UTC(2026, 11, 25) + n * 1000, shardsSellPrice: 0,
    }, extra || {}));
    const snap = { ok: true, scope: 'u1', fish, skipped: 0, truncated: 0 };
    h.window.AutoFishGameInventory = Object.assign({}, GameInventory, {
      createReader: () => ({ read: () => snap }),
    });
    const root = h.root;
    h.window.__panel.openInventory();
    await tick(20);
    const selectedKeys = () => Array.from(root.querySelectorAll('.inv-row.on')).map(li => li.dataset.key).sort();
    const smartBtn = root.querySelectorAll('.inv-sel-row .inv-act')[0];
    const selectBox = root.querySelector('.inv-select-visible input');
    assert.equal(root.querySelectorAll('.inv-row').length, 18, 'inventory view hides the aquarium and sold rows');
    assert.equal(root.querySelector('.inv-select-label').textContent, 'Select visible (7)', 'only the 7 unprotected visible fish count');

    smartBtn.click();
    assert.deepEqual(selectedKeys(), ['c-decent', 'c-pristine', 'r-decent', 'r-fine', 'r-impressive', 'u-decent', 'u-impressive'], 'Common/Uncommon any quality and Rare below Pristine/Exquisite; Shiny, top Rare, Epic, best and special rows stay out');
    assert.equal(selectBox.checked, true, 'all selectable visible rows are now selected');
    assert.match(root.querySelector('.inv-banner-text').textContent, /Selected 7 smart-sell picks\. Shiny fish and kept fish stay unselected\./);

    const shinyBtn = root.querySelector('button.inv-toggle[title="Show Shiny fish only"]');
    shinyBtn.click();
    assert.equal(root.querySelectorAll('.inv-row').length, 3, 'Shiny filter shows only the three Shiny fish');
    assert.equal(root.querySelector('.inv-select-label').textContent, 'Select visible (0)', 'Shiny rows are protected, so none are selectable');
    assert.equal(selectBox.disabled, true, 'Select visible is disabled when every visible row is kept');
    assert.match(root.querySelector('.inv-select-visible').title, /No selectable fish shown: Shiny and other kept fish stay unselected/);
    smartBtn.click();
    assert.equal(h.window.__panel.inventoryState().selected, 0, 'Shiny-only filter produces no smart-sell picks by default');
    assert.equal(root.querySelectorAll('.inv-row.on').length, 0);
    assert.match(root.querySelector('.inv-banner-text').textContent, /No smart-sell picks match the current filters\. Shiny fish and kept fish stay unselected\./);
    assert.ok(root.querySelector('.inv-banner').classList.contains('warn'), 'the zero-pick banner uses the warning tone');

    const rulesBtn = root.querySelector('button[aria-controls="inv-rules-pop"]');
    const rulesPop = root.querySelector('#inv-rules-pop');
    const openRules = () => { if (rulesPop.classList.contains('hide')) rulesBtn.click(); };
    const ruleBox = (name) => Array.from(rulesPop.querySelectorAll('.inv-menu-item')).find((l) => l.textContent.trim() === name).querySelector('input');
    openRules();
    let allowShinyBox = ruleBox('Allow Shiny');
    allowShinyBox.checked = true;
    allowShinyBox.dispatchEvent(new h.window.Event('change', { bubbles: true }));
    assert.match(root.querySelector('.inv-rules-line').textContent, /Allow Shiny/, 'the rules line updates at once');
    assert.equal(root.querySelector('.inv-select-label').textContent, 'Select visible (2)', 'Allow Shiny makes the two unprotected Shiny rows selectable immediately');
    assert.equal(selectBox.disabled, false);
    assert.match(selectBox.title, /Select 2 unprotected fish shown on this page\. Kept fish stay unselected/, 'the tooltip stops claiming Shiny stays unselected when Allow Shiny is on');
    smartBtn.click();
    assert.deepEqual(selectedKeys(), ['c-shiny', 'u-shiny'], 'Allow Shiny lets Shiny picks through immediately; the Rare Exquisite Shiny stays kept');
    assert.match(root.querySelector('.inv-banner-text').textContent, /Selected 2 smart-sell picks from the current filters\. Allow Shiny is on; review Shiny fish before selling\./);
    openRules();
    allowShinyBox = ruleBox('Allow Shiny');
    allowShinyBox.checked = false;
    allowShinyBox.dispatchEvent(new h.window.Event('change', { bubbles: true }));
    assert.match(root.querySelector('.inv-rules-line').textContent, /^Rules: Sells Common\/Uncommon any quality · Keeps Rare Pristine\/Exquisite/);
    assert.equal(root.querySelector('.inv-select-label').textContent, 'Select visible (0)', 'unchecking Allow Shiny re-protects the Shiny rows at once');
    assert.equal(selectBox.disabled, true);
    smartBtn.click();
    assert.equal(h.window.__panel.inventoryState().selected, 0, 'Shiny picks disappear immediately after Allow Shiny is unchecked');
    assert.match(root.querySelector('.inv-banner-text').textContent, /No smart-sell picks match the current filters\. Shiny fish and kept fish stay unselected\./);

    shinyBtn.click();
    const rarityBtn = root.querySelector('button[aria-controls="inv-rarity-menu"]');
    rarityBtn.click();
    const rareBox = Array.from(root.querySelectorAll('#inv-rarity-menu .inv-menu-item')).find((l) => l.textContent.trim() === 'Rare').querySelector('input');
    rareBox.checked = true;
    rareBox.dispatchEvent(new h.window.Event('change', { bubbles: true }));
    const qualityBtn = root.querySelector('button[aria-controls="inv-quality-menu"]');
    const checkQuality = (name) => {
      const label = Array.from(root.querySelectorAll('#inv-quality-menu .inv-menu-item')).find((l) => l.textContent.trim() === name);
      const box = label.querySelector('input');
      box.checked = true;
      box.dispatchEvent(new h.window.Event('change', { bubbles: true }));
    };
    qualityBtn.click();
    for (const name of ['Pristine', 'Exquisite']) checkQuality(name);
    assert.equal(root.querySelectorAll('.inv-row').length, 4, 'Rare Pristine/Exquisite filter leaves the best, two top-quality and Shiny rows');
    assert.equal(root.querySelector('.inv-select-label').textContent, 'Select visible (0)');
    assert.equal(selectBox.disabled, true);
    smartBtn.click();
    assert.equal(h.window.__panel.inventoryState().selected, 0, 'Rare Pristine/Exquisite stay kept under the screenshot filters');
    assert.match(root.querySelector('.inv-banner-text').textContent, /No smart-sell picks match the current filters/);

    for (const name of ['Impressive', 'Fine', 'Decent', 'Unknown']) checkQuality(name);
    assert.equal(root.querySelector('.inv-select-label').textContent, 'Select visible (3)', 'Rare Impressive/Fine/Decent are the only selectable rows');
    assert.equal(selectBox.disabled, false);
    smartBtn.click();
    assert.deepEqual(selectedKeys(), ['r-decent', 'r-fine', 'r-impressive'], 'with Rare and all qualities selected, only lower-quality Rare fish are picked; Pristine, Exquisite, best and Shiny stay kept');
    assert.match(root.querySelector('.inv-banner-text').textContent, /Selected 3 smart-sell picks from the current filters\. Shiny fish and kept fish stay unselected\./);
    assert.equal(root.querySelector('.inv-select-label').textContent, 'Select visible (3)');
    assert.equal(selectBox.checked, true, 'the checkbox shows the three visible selectable Rare fish are selected');
  } finally {
    closePanel(h);
  }
});

test('inventory Show more adds 80 rows per click and hides when every row is shown', async () => {
  const h = await mountPanel();
  try {
    const rows = [];
    for (let i = 0; i < 165; i++) rows.push(inventoryRow(i, { name: 'Fish ' + String(i).padStart(3, '0') }));
    installInventoryFixture(h, rows);
    const root = h.root;
    h.window.__panel.openInventory();
    await tick(10);
    const more = root.querySelector('.inv-more');
    assert.equal(h.window.__panel.inventoryState().rows, 165);
    assert.equal(root.querySelectorAll('.inv-row').length, 80, 'the first page renders 80 rows');
    assert.equal(h.window.__panel.inventoryState().rendered, 80);
    assert.equal(more.classList.contains('hide'), false, 'Show more shows while rows remain');
    assert.equal(more.textContent, 'Show 80 more');

    more.click();
    await tick(10);
    assert.equal(root.querySelectorAll('.inv-row').length, 160, 'the second page adds 80 rows');
    assert.equal(h.window.__panel.inventoryState().rendered, 160);
    assert.equal(more.classList.contains('hide'), false, 'Show more stays visible for the last 5 rows');
    assert.equal(more.textContent, 'Show 5 more');

    more.click();
    await tick(10);
    assert.equal(root.querySelectorAll('.inv-row').length, 165, 'the last page adds the remaining rows');
    assert.equal(more.classList.contains('hide'), true, 'Show more hides when every row is shown');
    assert.equal(more.textContent, '');
    assert.equal(h.window.getComputedStyle(more).display, 'none', 'the hidden Show more button is not painted');
  } finally {
    closePanel(h);
  }
});

test('the panel mounts without the inventory sheet module and keeps the rest usable', async () => {
  const h = await mountPanel({ noInventorySheet: true });
  try {
    assert.equal(h.window.AutoFishInventorySheet, undefined);
    assert.equal(h.root.querySelector('.inv-sheet'), null, 'no sheet is built');
    const labels = Array.from(h.root.querySelectorAll('.trophy-bar-label')).map(n => n.textContent);
    assert.equal(labels.includes('Fish inventory'), false, 'no inventory row is built');
    assert.equal(h.window.__panel.openInventory, undefined, 'no inventory API is exposed');
    assert.ok(h.root.querySelector('.card'), 'the panel itself is built');
    assert.doesNotThrow(() => h.panel.tick(), 'the tick guard hook tolerates the missing sheet');
  } finally {
    closePanel(h);
  }
});

test('Discord status line edits, validates and probes a helper address from the panel', async () => {
  const h = await mountPanel({ quiet: true });
  try {
    openSection(h, 'Session & guards');
    const row = Array.from(h.root.querySelectorAll('.row')).find((r) => {
      const label = r.querySelector('.label');
      return label && label.textContent === 'Discord status';
    });
    assert.ok(row, 'the Discord status row exists');
    const button = row.querySelector('button');
    assert.ok(button, 'the Discord status toggle exists');

    const calls = [];
    h.window.fetch = async (url, opts) => {
      const method = (opts && opts.method) || 'GET';
      const body = opts && opts.body ? JSON.parse(opts.body) : null;
      const u = String(url);
      calls.push({ url: u, method, body });
      if (method === 'GET' && u === 'http://127.0.0.1:8790/health') {
        return { ok: true, status: 200, json: async () => ({ ok: true, helper: 'autofish-discord-presence', appIdSet: true }) };
      }
      if (method === 'POST' && u === 'http://127.0.0.1:8790/presence') {
        return { ok: true, status: 200, json: async () => ({ ok: true, queued: false }) };
      }
      if (method === 'GET' && u === 'http://127.0.0.1:8732/health') {
        return { ok: false, status: 404, json: async () => ({ ok: false }) };
      }
      if (method === 'POST' && u === 'http://127.0.0.1:8732/presence') {
        if (body && body.active === false) return { ok: true, status: 200, json: async () => ({ ok: true, active: false }) };
        throw new Error('connect ECONNREFUSED');
      }
      return { ok: false, status: 404, json: async () => ({ ok: false }) };
    };

    button.click();
    assert.equal(h.panel.discord().enabled, true, 'the row turns Discord status on');
    await waitFor(() => h.panel.discord().state === 'warn', 'the missing default helper goes amber');
    assert.match(h.panel.discord().message, /helper not answering/);
    await waitFor(() => h.panel.discord().lastLaunchAt > 0, 'switch-on opens the AutoFish helper link when the helper is missing');
    const line = Array.from(h.root.querySelectorAll('.capture')).find((el) => !el.classList.contains('hide'));
    assert.ok(line, 'the status line is shown while enabled');
    assert.equal(line.getAttribute('role'), 'button', 'the line is a button');
    assert.match(line.title, /click to change the helper address/);

    const prompt = h.root.querySelector('.inline-prompt');
    const msg = prompt.querySelector('.inline-prompt-msg');
    const input = prompt.querySelector('.inline-prompt-in');
    const ok = prompt.querySelector('.inline-prompt-btn.ok');
    const cancel = prompt.querySelector('.inline-prompt-btn');
    const extra = Array.from(prompt.querySelectorAll('.inline-prompt-btn')).find((b) => b.textContent === 'Use default');

    line.click();
    assert.ok(!prompt.classList.contains('hide'), 'clicking the line opens the inline address prompt');
    assert.equal(input.value, 'http://127.0.0.1:8732', 'the current address is prefilled');
    assert.ok(msg.textContent.includes('--port'), 'the prompt explains the helper port flag');

    const healthCallsBeforeBad = calls.filter((c) => c.method === 'GET').length;
    input.value = 'http://127.0.0.1:99999';
    ok.click();
    await waitFor(() => /not a helper address/.test(msg.textContent), 'an out-of-range port is rejected');
    assert.ok(!prompt.classList.contains('hide'), 'the prompt stays open after a bad address');
    assert.equal(input.value, 'http://127.0.0.1:99999', 'the bad value stays for correction');
    assert.equal(calls.filter((c) => c.method === 'GET').length, healthCallsBeforeBad, 'a malformed address is never probed');

    input.value = 'http://127.0.0.1:8732';
    ok.click();
    await waitFor(() => /No AutoFish Discord helper answered at http:\/\/127\.0\.0\.1:8732/.test(msg.textContent), 'an unanswered address is rejected');
    assert.equal(h.panel.discord().base, 'http://127.0.0.1:8732', 'an unanswered address is not saved');
    assert.ok(calls.some((c) => c.method === 'GET' && c.url === 'http://127.0.0.1:8732/health'), 'the default helper was probed');
    assert.ok(!h.window.localStorage.getItem('autofish.prefs').includes('8790'));

    input.value = 'http://127.0.0.1:8790/';
    ok.click();
    await waitFor(() => h.panel.discord().base === 'http://127.0.0.1:8790', 'the validated address is saved');
    await waitFor(() => h.panel.discord().state === 'on', 'the panel connects to the non-default helper');
    assert.equal(h.panel.discord().message, 'discord: on · At lofi.town');
    assert.ok(prompt.classList.contains('hide'), 'the prompt closes after saving');
    const saved = JSON.parse(h.window.localStorage.getItem('autofish.prefs'));
    assert.equal(saved.discordBase, 'http://127.0.0.1:8790', 'discordBase survives a reload');
    assert.equal(saved.discordPresence, true, 'the toggle pref is saved');
    assert.ok(calls.some((c) => c.method === 'POST' && c.url === 'http://127.0.0.1:8732/presence' && c.body && c.body.active === false && c.body.stop === true), 'the old helper is told to clear and stop');
    const post = calls.find((c) => c.method === 'POST' && c.url === 'http://127.0.0.1:8790/presence');
    assert.deepEqual(post.body, { active: true, details: 'At lofi.town', state: 'AutoFish idle' }, 'the narrow payload goes to the new helper');
    assert.match(line.title, /http:\/\/127\.0\.0\.1:8790/);

    line.click();
    assert.ok(!prompt.classList.contains('hide'), 'the green line is clickable too');
    assert.equal(input.value, 'http://127.0.0.1:8790', 'reopening shows the saved address');
    extra.click();
    assert.equal(input.value, 'http://127.0.0.1:8732', 'Use default fills the default address');
    cancel.click();
    assert.ok(prompt.classList.contains('hide'), 'Cancel closes the prompt');
    assert.equal(h.panel.discord().base, 'http://127.0.0.1:8790', 'Cancel keeps the saved address');

    line.dispatchEvent(new h.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    assert.ok(!prompt.classList.contains('hide'), 'Enter on the status line opens the prompt');
    cancel.click();

    const launchesBefore = h.panel.discord().lastLaunchAt;
    button.click();
    assert.equal(h.panel.discord().enabled, false, 'the row turns Discord status off');
    assert.ok(calls.some((c) => c.method === 'POST' && c.url === 'http://127.0.0.1:8790/presence' && c.body && c.body.active === false && c.body.stop === true), 'switch-off clears and stops the helper');
    assert.equal(h.panel.discord().lastLaunchAt, launchesBefore, 'switch-off does not open the helper link');
  } finally {
    closePanel(h);
  }
});

test('Discord wake ignores probes after switch-off and treats a stopping helper as missing', async () => {
  const h = await mountPanel({ quiet: true });
  try {
    openSection(h, 'Session & guards');
    const row = Array.from(h.root.querySelectorAll('.row')).find((r) => {
      const label = r.querySelector('.label');
      return label && label.textContent === 'Discord status';
    });
    assert.ok(row, 'the Discord status row exists');
    const button = row.querySelector('button');
    assert.ok(button, 'the Discord status toggle exists');

    let healthCalls = 0;
    let releaseFirstHealth = null;
    h.window.fetch = (url, opts) => {
      const u = String(url);
      const method = (opts && opts.method) || 'GET';
      if (method === 'GET' && u === 'http://127.0.0.1:8732/health') {
        healthCalls += 1;
        if (healthCalls === 1) {
          return new Promise((resolve) => { releaseFirstHealth = resolve; });
        }
        const stopping = healthCalls === 2;
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true, helper: 'autofish-discord-presence', stopping }) });
      }
      if (method === 'POST' && u === 'http://127.0.0.1:8732/presence') {
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true }) });
      }
      return Promise.resolve({ ok: false, status: 404, json: async () => ({ ok: false }) });
    };

    button.click();
    assert.equal(h.panel.discord().enabled, true, 'switch-on starts the wake probe');
    await waitFor(() => healthCalls === 1, 'the wake probe starts');
    button.click();
    assert.equal(h.panel.discord().enabled, false, 'switch-off happens while the probe is pending');
    releaseFirstHealth({ ok: false, status: 503, json: async () => ({ ok: false }) });
    await tick(30);
    assert.equal(h.panel.discord().lastLaunchAt, 0, 'a probe that finishes after switch-off cannot launch');

    button.click();
    assert.equal(h.panel.discord().enabled, true, 'switch-on again starts a fresh probe');
    await waitFor(() => h.panel.discord().lastLaunchAt > 0, 'a stopping helper counts as missing and opens the link');
  } finally {
    closePanel(h);
  }
});
