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
  window.__fish = makeFish();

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
    assert.equal(mode.textContent.trim(), 'Flow');
    assert.equal(mode.getAttribute('aria-label'), 'Mode: Flow. Switch to Timed.');
    assert.equal(mode.getAttribute('aria-pressed'), 'true');
    assert.ok(mode.classList.contains('flow-on'), 'Flow gets the brighter neutral glass treatment');
    assert.equal(mode.querySelectorAll('svg').length, 0);

    mode.click();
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
