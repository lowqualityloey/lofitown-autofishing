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
const { JSDOM, VirtualConsole } = require('jsdom');
const fakeIdb = require('fake-indexeddb');

const PANEL = fs.readFileSync(path.join(__dirname, '..', 'panel.js'), 'utf8');
const Session = require('../session.js');
const Layout = require('../layout.js');
const Ledger = require('../src/ledger.js');
const Missions = require('../src/missions.js');
const Timing = require('../src/timing.js');
const Receipt = require('../src/receipt.js');

const TROPHY_DB = 'autofish:trophies:v1';
const THUMB_W = 46;
const THUMB_H = 52;
const LIGHTBOX_W = 400;
const LIGHTBOX_H = 700;

function tick(ms = 0) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(check, label, timeout = 2000) {
  const start = Date.now();
  let last;
  while (Date.now() - start < timeout) {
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

async function mountPanel(options = {}) {
  const virtualConsole = new VirtualConsole();
  virtualConsole.forwardTo(console, { omitJSDOMErrors: false });
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
    url: 'https://app.lofi.town/',
    pretendToBeVisual: true,
    runScripts: 'outside-only',
    virtualConsole,
  });
  const window = dom.window;
  Object.defineProperty(window, 'innerWidth', { value: options.width || LIGHTBOX_W, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: options.height || LIGHTBOX_H, configurable: true });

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
  window.__fish = makeFish();
  if (options.playerPos !== undefined) window.__fish.playerPos = options.playerPos;
  if (options.log) window.__fish.log = options.log;
  if (options.logProfile) window.__fish.logProfile = options.logProfile;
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
  const panel = await waitFor(() => window.__panel, 'the panel API');
  if (panel.mountError) throw new Error('panel mount failed: ' + panel.mountError);
  const host = await waitFor(() => window.document.getElementById('autofish-panel'), 'the panel host');
  const root = host.shadowRoot;
  assert.ok(root, 'the harness can inspect the shadow root');
  await tick(20);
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
    // Already scrubbed at capture time. Without this marker the panel's one-time backfill asks
    // jsdom to decode the PNG through Image(), which has no image loader and never settles.
    captureClean: { scrimPixels: 0, edgeSpecks: 0, removed: 0, scrubbedAt: Date.now() },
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

test('Keep updates the open lightbox in place instead of rebuilding its card image', async () => {
  const h = await mountPanel({ trophies: [freshTrophy({ id: 'keep-card', species: 'Tiger Shark', rarity: 'Epic' })] });
  try {
    const row = h.root.querySelector('.trophy-bar');
    await waitFor(() => row.querySelector('.trophy-bar-count').textContent === '1', 'the seeded trophy count');
    row.click();
    const pop = h.root.querySelector('.trophy-pop');
    await waitFor(() => pop.querySelectorAll('.trophy-item').length === 1, 'the trophy viewer');
    pop.querySelector('.trophy-item').click();

    const lightbox = h.root.querySelector('.trophy-lightbox');
    const img = await waitFor(() => lightbox.querySelector('.trophy-lb-stage img'), 'the open card image');
    const src = img.getAttribute('src');
    const keep = lightbox.querySelector('.trophy-lb-keep');
    assert.equal(keep.textContent, 'Keep', 'the card starts unkept');

    keep.click();
    await waitFor(() => keep.textContent === 'Kept', 'the Keep state to save');
    assert.equal(lightbox.querySelector('.trophy-lb-stage img'), img, 'Keep leaves the mounted image alone');
    assert.equal(img.getAttribute('src'), src, 'Keep does not recreate or revoke the card URL');
    assert.ok(lightbox.querySelector('.trophy-badges').textContent.indexOf('Kept') >= 0,
      'the lightbox badge reflects the saved state');
  } finally {
    closePanel(h);
  }
});

test('a grouped trophy row shows a Kept badge for a kept older copy', async () => {
  const kept = freshTrophy({ id: 'kept-copy', species: 'Tiger Shark', rarity: 'Epic', at: Date.now() - 5000, keep: true });
  const freshCopy = freshTrophy({ id: 'fresh-copy', species: 'Tiger Shark', rarity: 'Epic', at: Date.now() - 1000 });
  const h = await mountPanel({ trophies: [kept, freshCopy] });
  try {
    const row = h.root.querySelector('.trophy-bar');
    await waitFor(() => row.querySelector('.trophy-bar-count').textContent === '2', 'both seeded trophies');
    row.click();
    const pop = h.root.querySelector('.trophy-pop');
    const item = await waitFor(() => pop.querySelector('.trophy-item'), 'the grouped row');
    assert.equal(pop.querySelectorAll('.trophy-item').length, 1, 'grouping itself is unchanged');
    const badges = Array.from(item.querySelectorAll('.trophy-badge')).map((b) => b.textContent);
    assert.ok(badges.includes('×2'), 'the group size still renders');
    assert.ok(badges.includes('Kept'), 'the kept copy is visible on the collapsed group');
    assert.match(item.getAttribute('aria-label'), /includes a kept card/, 'the accessible name says the group holds a kept card');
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

test('tickPerf attributes every tick phase with bounded samples', async () => {
  const h = await mountPanel();
  try {
    const report = h.panel.tickPerf();
    assert.ok(report.calls > 0, 'the initial mount tick is counted');
    assert.deepEqual(Object.keys(report.phases).sort(), ['diag', 'dispatch', 'focus', 'heal', 'heartbeat', 'render', 'stall', 'status']);
    assert.ok(report.p50 != null && report.p95 != null && report.worst >= 0, 'percentiles and worst are measured');
    for (const [name, phase] of Object.entries(report.phases)) {
      assert.ok(phase.totalMs >= 0, name + ' has a non-negative total');
      assert.ok(phase.avgMs == null || phase.avgMs >= 0, name + ' has a per-call average');
      assert.ok(phase.share >= 0, name + ' has a share');
    }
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
    assert.match(box.querySelector('.species-variants').textContent, /^Local ledger · Shiny 0 · Golden 0 · Unknown 0$/);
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
    assert.match(box.querySelector('.species-variants').textContent, /^Local ledger · Shiny 0 · Golden 0 · Unknown 0$/);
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
    assert.match(box.querySelector('.species-variants').textContent, /^Local ledger · Shiny 0 · Golden 0 · Unknown 0$/);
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
  const many = Array.from({ length: 60 }, (_, i) => freshTrophy({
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
    await waitFor(() => pop.querySelectorAll('.trophy-item').length === 40, 'the capped catch row list');
    assert.equal(pop.querySelectorAll('.trophy-item').length, 40, '60 catches render as 40 rows, not 60');
    const nodes = () => list.querySelectorAll('*').length;
    const first = nodes();
    for (let i = 0; i < 3; i++) {
      pop.querySelector('[aria-label="Close trophy viewer"]').click();
      await waitFor(() => pop.classList.contains('hide'), 'close ' + i);
      row.click();
      await waitFor(() => !pop.classList.contains('hide') && pop.querySelectorAll('.trophy-item').length === 40, 'rebuild ' + i);
      assert.equal(nodes(), first, 'open/close/rebuild ' + i + ' does not retain nodes');
    }
  } finally {
    closePanel(h);
  }
});
