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

function cardRect(rec) {
  const r = rec.captureMeta.cardRect;
  return {
    fx: Math.max(0, Math.min(1, r.fx)),
    fy: Math.max(0, Math.min(1, r.fy)),
    fw: Math.min(1, r.fx + r.fw) - Math.max(0, Math.min(1, r.fx)),
    fh: Math.min(1, r.fy + r.fh) - Math.max(0, Math.min(1, r.fy)),
  };
}

function pct(value) {
  return parseFloat(String(value || '0')) / 100;
}

/**
 * The visible card is the image's `cardRect`, not the whole saved PNG. The PNG deliberately
 * includes oversized art around it, so the image box is allowed to overflow; the card region
 * must stay inside the frame. This is the geometry the CSS in `applyCardImageRect` produces.
 */
function visibleCardBox(frame, img, rec) {
  const frameW = parseFloat(frame.style.width);
  const frameH = parseFloat(frame.style.height);
  const output = rec.captureMeta.output;
  const rect = cardRect(rec);
  const imgW = pct(img.style.width) * frameW;
  const imgH = imgW / (output.w / output.h);
  const left = pct(img.style.left) * frameW + imgW * rect.fx;
  const top = pct(img.style.top) * frameH + imgH * rect.fy;
  return {
    frameW,
    frameH,
    left,
    top,
    right: left + imgW * rect.fw,
    bottom: top + imgH * rect.fh,
    width: imgW * rect.fw,
    height: imgH * rect.fh,
  };
}

function assertCardInsideFrame(box, frameW, frameH, label) {
  const eps = 0.6;
  assert.ok(box.left >= -eps, label + ': card starts inside the left edge');
  assert.ok(box.top >= -eps, label + ': card starts inside the top edge');
  assert.ok(box.right <= frameW + eps, label + ': card ends inside the right edge');
  assert.ok(box.bottom <= frameH + eps, label + ': card ends inside the bottom edge');
  assert.ok(box.width <= frameW + eps, label + ': card is not wider than the frame');
  assert.ok(box.height <= frameH + eps, label + ': card is not taller than the frame');
}

/** The production image must be positioned from the same card rectangle the fixture describes. */
function assertImageUsesCardRect(img, rec, label) {
  const rect = cardRect(rec);
  const near = (actual, expected) => Math.abs(actual - expected) < 0.01;
  assert.ok(near(pct(img.style.width), 1 / rect.fw), label + ': image width ' + img.style.width + ' expected ' + (1 / rect.fw));
  assert.ok(near(pct(img.style.left), -(rect.fx / rect.fw)), label + ': image left ' + img.style.left + ' expected ' + (-(rect.fx / rect.fw)));
  assert.ok(near(pct(img.style.top), -(rect.fy / rect.fh)), label + ': image top ' + img.style.top + ' expected ' + (-(rect.fy / rect.fh)));
  assert.equal(img.style.height, 'auto', label + ': image keeps its intrinsic aspect');
  assert.ok(img.classList.contains('trophy-card-img'), label + ': the real clipped card image rendered');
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
      assert.ok(!/gradient/i.test(rule.style.backgroundImage || ''), rule.selectorText + ' has no gradient');
      assert.notEqual(rule.style.backgroundClip, 'text', rule.selectorText + ' is not gradient text');
      assert.equal(rule.style.animationName || '', '', rule.selectorText + ' does not animate');
      assert.ok(['', 'none'].includes(rule.style.transitionProperty || ''), rule.selectorText + ' does not transition');
    });
    // `.icon:active` still scales the ordinary icon buttons; the Mode pill must explicitly cancel
    // that inherited press transform, not merely omit a rule of its own.
    assert.match(cssRule(h.root, '.icon:active').style.transform, /scale/, 'the base icon still presses');
    assert.equal(cssRule(h.root, '.icon.mode:active').style.transform, 'none', 'the Mode pill cancels the press scale');
    // `.icon` itself carries a transform transition for the small icon buttons; the Mode pill must
    // override that cascade explicitly, or a press would still animate despite the rules above.
    assert.match(cssRule(h.root, '.icon').style.transition, /transform/, 'the base icon owns a transition');
    const staticMode = cssRule(h.root, '.icon.mode');
    assert.equal(staticMode.style.transitionProperty, 'none', 'the Mode pill overrides the inherited icon transition');

    mode.click();
    assert.equal(mode.textContent.trim(), 'Flow');
    assert.equal(mode.getAttribute('aria-label'), 'Mode: Flow. Switch to Timed.');
    assert.equal(mode.getAttribute('aria-pressed'), 'true');
    assert.ok(mode.classList.contains('flow-on'), 'Flow gets the mint glass treatment');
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

test('chime tier chips render in three columns with full labels and selected state', async () => {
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
    const labels = ['Epic', 'Legendary', 'Secret', 'Golden', 'Shiny', 'Halloween', 'Christmas'];
    assert.deepEqual(chips.map((chip) => chip.textContent), labels, 'every chip carries its full label');
    assert.equal(chips.length, 7);

    // Full text must be structurally visible, not merely present in textContent. There is no
    // ellipsis rule and no hidden overflow on a chip, so a narrow track wraps rather than clips.
    const chipRule = cssRule(h.root, '.chime-tier');
    assert.notEqual(chipRule.style.textOverflow, 'ellipsis', 'no chip can render an ellipsis');
    assert.notEqual(chipRule.style.overflow, 'hidden', 'no chip hides its label overflow');
    assert.notEqual(chipRule.style.whiteSpace, 'nowrap', 'a chip can wrap a full label instead of clipping it');
    assert.equal(chipRule.style.padding, '4px', 'the selected dot and longest label share the track without wrapping');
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

test('normal and wide cards fit the 46x52 thumbnail and the viewer keeps the standard card height', async () => {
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
    const frameRule = cssRule(h2.root, '.trophy-card-frame');
    assert.equal(frameRule.style.overflow, 'hidden', 'the thumb frame clips the surrounding PNG art, not the card');
    assert.equal(cssRule(h2.root, '.trophy-lb-stage').style.zIndex, '0', 'the overflowing capture is below the controls');
    assert.equal(cssRule(h2.root, '.trophy-lb-nav').style.zIndex, '2', 'the previous nav stays above the capture');
    assert.equal(cssRule(h2.root, '.trophy-lb-dock').style.zIndex, '2', 'the dock stays above the capture');
    assert.equal(cssRule(h2.root, '.trophy-lb-meta').style.zIndex, '2', 'metadata stays above the capture');

    const items = Array.from(pop.querySelectorAll('.trophy-item'));
    const byName = (name) => items.find((item) => item.querySelector('.trophy-name').textContent === name);
    const normalItem = byName('Black Seadevil');
    const wideItem = byName('Megalodon');
    assert.ok(normalItem && wideItem, 'both seeded species rendered');

    for (const [item, rec, name] of [[normalItem, normal, 'normal'], [wideItem, wide, 'wide']]) {
      const thumb = item.querySelector('.trophy-thumb');
      const frame = item.querySelector('.trophy-card-frame');
      const img = frame && frame.querySelector('img');
      assert.ok(thumb && frame && img, name + ': the card frame and image rendered');
      assert.ok(parseFloat(frame.style.width) <= THUMB_W + 0.001, name + ': frame fits the thumbnail width');
      assert.ok(parseFloat(frame.style.height) <= THUMB_H + 0.001, name + ': frame fits the thumbnail height');
      assertImageUsesCardRect(img, rec, name);
      const box = visibleCardBox(frame, img, rec);
      assertCardInsideFrame(box, parseFloat(frame.style.width), parseFloat(frame.style.height), name);
    }

    // jsdom has no layout, so the real .trophy-lb-stage would report clientWidth 0 and only the
    // fallback branch would run. Derive the 400px stage from the panel's own CSS: the lightbox
    // has 24px padding each side, the row has two 36px navs and two 12px gaps. At 400px that is
    // 352 - 96 = 256px, not 272px. Then production reads the same clientWidth a browser reports.
    const lightboxPad = parseFloat(cssRule(h2.root, '.trophy-lightbox').style.padding);
    const navW = parseFloat(cssRule(h2.root, '.trophy-lb-nav').style.width);
    const gap = parseFloat(cssRule(h2.root, '.trophy-lb-row').style.gap);
    assert.equal(lightboxPad, 24, 'the lightbox padding is read from CSS');
    assert.equal(navW, 36, 'the nav width is read from CSS');
    assert.equal(gap, 12, 'the row gap is read from CSS');
    const shellW = Math.min(LIGHTBOX_W * 0.92, 560);
    const contentW = Math.min(shellW, LIGHTBOX_W - 2 * lightboxPad);
    const stageW = contentW - 2 * navW - 2 * gap;
    assert.equal(stageW, 256, 'the real 400x700 stage budget is 256px');
    const stage = h2.root.querySelector('.trophy-lb-stage');
    assert.ok(stage, 'the real lightbox stage rendered');
    Object.defineProperty(stage, 'clientWidth', { value: stageW, configurable: true });

    wideItem.click();
    const lightbox = h2.root.querySelector('.trophy-lightbox');
    await waitFor(() => !lightbox.classList.contains('hide') &&
      !!lightbox.querySelector('.trophy-lb-stage img'), 'the wide-card viewer');
    const frame = lightbox.querySelector('.trophy-lb-cardframe');
    const img = lightbox.querySelector('.trophy-lb-stage img');
    assert.ok(frame, 'the viewer sizes the card, not the whole PNG');
    assert.equal(cssRule(h2.root, '.trophy-lb-cardframe').style.overflow, 'visible',
      'the frame lets the fish art spill out instead of cropping it');
    assert.ok(Math.abs(parseFloat(frame.style.width) - 256) < 0.01, 'the viewer card uses the full 256px stage width');
    assert.ok(Math.abs(parseFloat(frame.style.height) - 256 / 2.4) < 0.01,
      'the wide card keeps its standard 106.67px height, not a full-PNG fit');
    assert.ok(img.classList.contains('trophy-lb-img'), 'the full saved PNG is the viewer image');
    assert.ok(img.classList.contains('trophy-card-img'), 'the PNG is aligned through its card rect');
    assert.equal(img.style.position, 'absolute', 'the PNG is positioned inside the card frame');
    assert.ok(parseFloat(img.style.width) > 100, 'the PNG is larger than the card, so its art can overflow');
    assert.ok(parseFloat(frame.style.height) > 0, 'the card keeps a standard height');
    assert.equal(lightbox.querySelector('.trophy-lb-download').textContent, 'Download art');
  } finally {
    closePanel(h2);
  }
});
