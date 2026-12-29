'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'panel.js'), 'utf8');
const autofishSrc = fs.readFileSync(path.join(__dirname, '..', 'autofish.js'), 'utf8');
const CAP = Number((src.match(/var TROPHY_CAP = (\d+);/) || [])[1]);
assert.ok(Number.isFinite(CAP) && CAP > 0, 'panel.js declares TROPHY_CAP');
const T = require('../src/timing.js');

function section(startMarker, endMarker) {
  const start = src.indexOf(startMarker);
  const end = src.indexOf(endMarker, start + 1);
  assert.ok(start >= 0 && end > start, 'the trophy render section has stable sentinels');
  return src.slice(start, end);
}

function captureSection() {
  const start = autofishSrc.indexOf('const CAPTURE_MAX_W = 1024;');
  const end = autofishSrc.indexOf('F.recordCatch = function', start + 1);
  assert.ok(start >= 0 && end > start, 'the capture section has stable sentinels');
  return autofishSrc.slice(start, end);
}

function fakeCaptureCanvas(encoded) {
  return {
    width: 0,
    height: 0,
    getContext() {
      return {
        createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4) }; },
        putImageData() {},
        drawImage() {},
      };
    },
    toBlob(cb, type) {
      encoded.push(type);
      cb({ size: 64, type });
    },
  };
}

function captureSource(W, H, base, fishRight, fill) {
  const d = new Uint8ClampedArray(W * H * 4);
  function paint(x0, y0, w, h, color) {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        const i = (y * W + x) * 4;
        d[i] = color[0]; d[i + 1] = color[1]; d[i + 2] = color[2]; d[i + 3] = color[3];
      }
    }
  }
  if (fill) {
    // A flat card: opaque and non-white, but with no dark ink or cream parchment, so the settle
    // gate fails while the frame is still a plausible card.
    paint(base.x, base.y, base.w, base.h, fill);
  } else {
    paint(base.x, base.y, base.w, base.h, [18, 18, 18, 255]);
    paint(base.x + 5, base.y + 5, base.w - 10, base.h - 10, [249, 238, 208, 255]);
    paint(base.x + 30, base.y + 35, Math.max(0, fishRight - (base.x + 30)), 20, [190, 120, 80, 255]);
  }
  return d;
}

function runCaptureFixture(fixture) {
  const source = captureSource(fixture.W, fixture.H, fixture.base, fixture.fishRight, fixture.fill);
  const reads = [];
  const edgeChecks = [];
  const encoded = [];
  const canvases = [];
  const sandbox = {
    F: { lastCardRect: fixture.base },
    document: { createElement: () => { const canvas = fakeCaptureCanvas(encoded); canvases.push(canvas); return canvas; } },
    Uint8ClampedArray,
    Math,
    isFinite,
    readCanvasPixels(c, x, y, w, h) {
      reads.push({ x, y, w, h });
      assert.ok(x >= 0 && y >= 0 && x + w <= fixture.W && y + h <= fixture.H, 'capture reads stay inside the canvas');
      const out = new Uint8ClampedArray(w * h * 4);
      for (let row = 0; row < h; row++) {
        const from = ((y + row) * fixture.W + x) * 4;
        out.set(source.subarray(from, from + w * 4), row * w * 4);
      }
      return { d: out, w, h, x, y };
    },
    innerCardBox: T.innerCardBox,
    isCardSettled: T.isCardSettled,
    isCardFramePlausible: T.isCardFramePlausible,
    cardInkMetrics: T.cardInkMetrics,
    fitCardAspect: T.fitCardAspect,
    padCardBox: T.padCardBox,
    stripCardScrim: T.stripCardScrim,
    stripCardSpecks: T.stripCardSpecks,
    captureCropTouchesEdge(clean, sourceW, sourceH) {
      const clipped = T.captureCropTouchesEdge(clean, sourceW, sourceH);
      edgeChecks.push({ clipped, crop: clean && clean.crop, sourceW, sourceH });
      return clipped;
    },
  };
  vm.runInNewContext(
    captureSection() + '\nthis.api = { captureCardBlob };',
    sandbox
  );
  let result = null;
  sandbox.api.captureCardBlob({}, { width: fixture.W, height: fixture.H }, (blob, reason, meta) => {
    result = { blob, reason, meta };
  }, fixture.opts);
  assert.ok(result, 'captureCardBlob calls back');
  return Object.assign(result, { reads, edgeChecks, encoded, canvases });
}

function fakeElement(tagName) {
  const children = [];
  let text = '';
  const node = {
    tagName: String(tagName || 'div').toUpperCase(),
    className: '',
    title: '',
    type: '',
    src: '',
    alt: '',
    style: {},
    dataset: {},
    disabled: false,
    isConnected: true,
    parentNode: null,
    children,
    childNodes: children,
    listeners: {},
    appendChild(child) {
      assert.ok(child, 'only real fake elements are appended');
      child.parentNode = node;
      children.push(child);
      return child;
    },
    append(...nodes) {
      nodes.forEach((child) => node.appendChild(child));
    },
    setAttribute(name, value) {
      node[name] = String(value);
    },
    addEventListener(name, handler) {
      node.listeners[name] = handler;
    },
    classList: {
      add() {},
      remove() {},
      toggle() {},
      contains() { return false; },
    },
    focus() {},
    remove() {
      if (!node.parentNode) return;
      const at = node.parentNode.children.indexOf(node);
      if (at >= 0) node.parentNode.children.splice(at, 1);
      node.parentNode = null;
    },
    querySelectorAll() { return []; },
    contains(target) {
      if (!target) return false;
      return children.some((child) => child === target || child.contains(target));
    },
    get offsetParent() { return {}; },
  };
  Object.defineProperty(node.style, 'setProperty', {
    enumerable: false,
    value(name, value) { node.style[name] = String(value); },
  });
  Object.defineProperty(node, 'textContent', {
    get() { return text; },
    set(value) {
      text = String(value);
      if (text === '') children.length = 0;
    },
  });
  return node;
}

function fakeDocument() {
  return { createElement: fakeElement };
}

function el(tag, cls, text) {
  const node = fakeElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function flush() {
  return new Promise((resolve) => setImmediate(resolve));
}

function clippedRecord() {
  return {
    id: 'clip-1',
    at: 1_800_000_000_000,
    profile: 'default',
    species: 'Megalodon',
    rarity: 'Secret',
    weight: '9,000 kg',
    value: '1,000',
    blob: null,
    captureClipped: true,
    captureMeta: { clipped: true, source: { w: 100, h: 80 } },
    captureError: 'edge-clipped',
  };
}

function savedCardRecord(meta) {
  return {
    id: 'card-1',
    at: 1_800_000_000_000,
    profile: 'default',
    species: 'Megalodon',
    rarity: 'Legendary',
    weight: '84.8t',
    value: '$1033',
    blob: { size: 100, type: 'image/png' },
    captureClipped: false,
    captureMeta: meta,
    captureError: null,
  };
}

test('the list paints the whole saved capture, then swaps to the species sprite', async () => {
  const meta = {
    source: { x: 100, y: 50, w: 180, h: 203 },
    box: { x: 0, y: 0, w: 480, h: 480 },
    crop: { x: 0, y: 0, w: 480, h: 480 },
    output: { w: 480, h: 480 },
  };
  const rec = savedCardRecord(meta);
  let spriteCalls = 0;
  const sandbox = {
    document: fakeDocument(),
    URL: { createObjectURL() { return 'blob:card'; }, revokeObjectURL() {} },
    el,
    trophyUrls: [],
    trophyPopOpen: true,
    resolveTrophySprite: async () => { spriteCalls++; return 'data:image/png;base64,c3BlY2llcw=='; },
    trophyMissingThumb: () => {},
  };
  vm.runInNewContext(
    section('function paintTrophyThumb(', 'async function renderTrophyPop(') +
      '\nthis.api = { paintTrophyThumb };',
    sandbox
  );

  const thumb = fakeElement('div');
  const item = fakeElement('button');
  sandbox.api.paintTrophyThumb(thumb, item, rec);

  // First paint: the whole PNG, contained by CSS, with no card-rect offsets of any kind.
  assert.equal(thumb.children.length, 1);
  assert.equal(thumb.children[0].className, 'trophy-img');
  assert.equal(thumb.children[0].src, 'blob:card');
  assert.deepEqual(thumb.children[0].style, {}, 'the capture is not positioned or scaled by a card rect');
  assert.equal(sandbox.trophyUrls.length, 1);

  // Second paint: the species sprite replaces it, as the 3.9.82 list did.
  await flush();
  assert.equal(spriteCalls, 1, 'the list asks the game atlas for species art');
  assert.equal(thumb.children.length, 1);
  assert.equal(thumb.children[0].className, 'trophy-img trophy-sprite');
  assert.equal(thumb.children[0].src, 'data:image/png;base64,c3BlY2llcw==');
});

test('a readable capture stays when the atlas has no sprite for it', async () => {
  const rec = savedCardRecord({
    source: { x: 0, y: 0, w: 300, h: 420 },
    output: { w: 300, h: 420 },
  });
  const sandbox = {
    document: fakeDocument(),
    URL: { createObjectURL() { return 'blob:kept'; }, revokeObjectURL() {} },
    el,
    trophyUrls: [],
    trophyPopOpen: true,
    resolveTrophySprite: async () => null,
    trophyMissingThumb() { throw new Error('a readable capture must not be replaced by the placeholder'); },
  };
  vm.runInNewContext(
    section('function paintTrophyThumb(', 'async function renderTrophyPop(') +
      '\nthis.api = { paintTrophyThumb };',
    sandbox
  );
  const thumb = fakeElement('div');
  const item = fakeElement('button');
  sandbox.api.paintTrophyThumb(thumb, item, rec);
  await flush();
  assert.equal(thumb.children[0].className, 'trophy-img');
  assert.equal(thumb.children[0].src, 'blob:kept');
});

test('the viewer shows the whole saved capture in one image, with no card frame', () => {
  const meta = {
    source: { x: 100, y: 50, w: 180, h: 203 },
    box: { x: 0, y: 0, w: 480, h: 480 },
    crop: { x: 0, y: 0, w: 480, h: 480 },
    output: { w: 480, h: 480 },
    cardRect: { fx: 100 / 480, fy: 50 / 480, fw: 180 / 480, fh: 203 / 480 },
  };
  const rec = savedCardRecord(meta);
  const stage = fakeElement('div');
  const sandbox = {
    document: fakeDocument(),
    URL: { createObjectURL() { return 'blob:lightbox'; }, revokeObjectURL() {} },
    el,
    window: { innerWidth: 400, innerHeight: 700 },
    trophyLightboxRenderSeq: 1,
    trophyLightboxOpen: true,
    ui: { trophyLbStage: stage },
    trophyLightboxUrl: null,
    trophyMissingNode: () => fakeElement('div'),
    trophyLightboxImageCurrent: () => false,
    revokeLightboxUrl() {},
    resolveTrophySprite: async () => null,
  };
  vm.runInNewContext(
    section('function paintTrophyLightboxArt(', 'function renderTrophyLightbox(') +
      '\nthis.api = { paintTrophyLightboxArt };',
    sandbox
  );

  sandbox.api.paintTrophyLightboxArt(rec, stage, 1, '', '');
  assert.equal(stage.children.length, 1, 'the viewer mounts one shot');
  const shot = stage.children[0];
  assert.equal(shot.className, 'trophy-lb-shot', 'the card sits in the 4:5 stage wrapper');
  const fig = shot.children[0];
  assert.equal(fig.className, 'trophy-lb-figure', 'the fitted pixel box owns the overlay coordinates');
  const img = fig.children[0];
  assert.equal(img.className, 'trophy-lb-img', 'a plain image: no card frame and no slide class');
  assert.equal(img.src, 'blob:lightbox');
  assert.equal(img.alt, 'Megalodon catch card');
  assert.deepEqual(img.style, {}, 'the capture is not scaled or offset by a card rect');
  assert.equal(sandbox.trophyLightboxUrl, 'blob:lightbox');
});

function starMountHarness() {
  const meta = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'shiny-puffer.json'), 'utf8'));
  const stage = fakeElement('div');
  stage.className = 'trophy-lb-stage';
  stage.getBoundingClientRect = () => ({ left: 100, top: 50, width: 400, height: 500 });
  const shot = fakeElement('div');
  shot.className = 'trophy-lb-shot';
  const fig = fakeElement('div');
  fig.className = 'trophy-lb-figure';
  const img = fakeElement('img');
  img.className = 'trophy-lb-img';
  img.complete = true;
  img.naturalWidth = meta.w;
  img.getBoundingClientRect = () => ({ left: 112, top: 55, width: 376, height: 470 });
  fig.appendChild(img);
  shot.appendChild(fig);
  stage.appendChild(shot);

  const fix = {
    ok: true,
    url: 'blob:scrubbed',
    w: meta.w,
    h: meta.h,
    hit: meta.star,
    assets: { strip: 'data:image/png;base64,c3Rhcg==', bright: 3 },
  };
  let prepareCalls = 0;
  const sandbox = {
    el,
    trophyLightboxRenderSeq: 9,
    trophyLightboxOpen: true,
    ui: { trophyLbStage: stage, trophyLbStar: null },
    prepareTrophyStar: async () => { prepareCalls++; return fix; },
  };
  vm.runInNewContext(
    section('function trophyLightboxImageCurrent(', 'function buildTrophyBadges(') +
      section('function mountTrophyStar(', 'function trophySpriteQuery(') +
      '\nthis.api = { mountTrophyStar };',
    sandbox
  );
  return { sandbox, stage, shot, fig, img, meta, fix, prepareCalls: () => prepareCalls };
}

test('a real shiny capture mounts the animated star under the real figure > stage structure', async () => {
  const { sandbox, stage, img, meta, prepareCalls } = starMountHarness();
  img.src = 'blob:flat';

  sandbox.api.mountTrophyStar(img, { shiny: true, blob: { size: 64, type: 'image/png' } }, 9);
  await flush();

  assert.equal(prepareCalls(), 1, 'the real Shiny Puffer match is prepared once');
  assert.equal(img.src, 'blob:scrubbed', 'the flat star is scrubbed in memory before the overlay is added');
  const star = stage.children.find((child) => child.className === 'trophy-star');
  assert.ok(star, 'the animated trophy star is appended to the stage');
  assert.equal(star['aria-hidden'], 'true');
  assert.equal(star.parentNode, stage);
  assert.equal(sandbox.ui.trophyLbStar, star, 'the viewer can remove the overlay on the next card');

  const expectedW = (meta.star.w / meta.w) * 376;
  const expectedH = (meta.star.h / meta.h) * 470;
  assert.ok(Math.abs(parseFloat(star.style.left) - (12 + (meta.star.x / meta.w) * 376)) < 0.01, 'the star maps x from the saved card to the fitted image');
  assert.ok(Math.abs(parseFloat(star.style.top) - (5 + (meta.star.y / meta.h) * 470)) < 0.01, 'the star maps y from the saved card to the fitted image');
  assert.ok(Math.abs(parseFloat(star.style.width) - expectedW) < 0.01);
  assert.ok(Math.abs(parseFloat(star.style.height) - expectedH) < 0.01);
  assert.equal(star.style['--star-w'], expectedW + 'px', 'one step is exactly one frame width');
  assert.equal(star.style['--star-rest'], (-3 * expectedW) + 'px', 'reduced motion freezes on the measured brightest frame');
  assert.equal(star.style.backgroundImage, 'url("data:image/png;base64,c3Rhcg==")', 'the seven-frame strip is the background');

  assert.ok(src.includes('.trophy-star{') && src.includes('animation:trophy-star-twinkle .7s steps(7) infinite'), 'the overlay keeps the seven-frame twinkle');
  assert.ok(src.includes('@keyframes trophy-star-twinkle{from{background-position:0 0}to{background-position:calc(-7 * var(--star-w)) 0}}'), 'the keyframes scrub one frame width per step');
  assert.ok(src.includes('.trophy-star{animation:none!important;background-position:var(--star-rest) 0}'), 'reduced motion keeps a still frame');
  for (let i = 1; i <= 7; i++) {
    assert.ok(src.includes("'shiny-star/star" + i + "': 'ui:star" + i + "'"), 'frame ' + i + ' is cropped from the game atlas');
  }
});

test('a detached or stale image never gets the star overlay', async () => {
  const { sandbox, stage, img, prepareCalls } = starMountHarness();
  img.remove();
  img.src = 'blob:flat';

  sandbox.api.mountTrophyStar(img, { shiny: true, blob: {} }, 9);
  await flush();
  assert.ok(!stage.children.some((child) => child.className === 'trophy-star'), 'a detached image is rejected');
  assert.equal(img.src, 'blob:flat');

  stage.children[0].children[0].appendChild(img);
  sandbox.api.mountTrophyStar(img, { shiny: true, blob: {} }, 8);
  await flush();
  assert.ok(!stage.children.some((child) => child.className === 'trophy-star'), 'an older render is rejected');
  assert.equal(img.src, 'blob:flat');
  assert.equal(prepareCalls(), 2, 'the guard runs after preparation without mounting a stale star');
});

test('a blob-less clipped record paints the list species sprite', async () => {
  const rec = clippedRecord();
  const missing = [];
  const urlCalls = [];
  let resolvedWith = null;
  const sandbox = {
    document: fakeDocument(),
    URL: {
      createObjectURL() { urlCalls.push('called'); return 'blob:must-not-be-used'; },
      revokeObjectURL() {},
    },
    el,
    trophyUrls: [],
    trophyPopOpen: true,
    resolveTrophySprite: async (row) => {
      resolvedWith = row;
      return 'data:image/png;base64,c3BlY2llcw==';
    },
    trophyMissingThumb: (thumb, row, note) => {
      missing.push({ row, note });
      thumb.textContent = 'placeholder';
    },
  };
  vm.runInNewContext(
    section('function paintTrophyThumb(', 'async function renderTrophyPop(') +
      '\nthis.api = { paintTrophyThumb };',
    sandbox
  );

  const thumb = fakeElement('div');
  thumb.className = 'trophy-thumb';
  const item = fakeElement('button');
  sandbox.api.paintTrophyThumb(thumb, item, rec);
  await flush();

  assert.equal(urlCalls.length, 0, 'the list must not create a blob URL for a clipped record');
  assert.equal(resolvedWith, rec, 'the list resolves species art from the blob-less record');
  assert.equal(thumb.children.length, 1);
  assert.equal(thumb.children[0].className, 'trophy-img trophy-sprite');
  assert.equal(thumb.children[0].src, 'data:image/png;base64,c3BlY2llcw==');
  assert.equal(item.title, 'Card art was clipped; showing species art instead.');
  assert.equal(missing.length, 0, 'valid species art does not show the placeholder');

  thumb.children[0].onerror();
  assert.equal(missing.length, 1, 'a broken list sprite falls back to the shared placeholder');
  assert.equal(missing[0].note, 'Card art was clipped; species art unavailable.');
  assert.equal(item.title, 'Card art was clipped; species art unavailable.');
  assert.equal(thumb.textContent, 'placeholder');
});

test('a blob-less clipped record saves and opens without touching a blob URL or throwing', async () => {
  const rec = clippedRecord();
  const saved = [];
  const tx = {};
  const store = {
    put(row) { saved.push(row); },
  };
  const saveSandbox = {
    Date,
    withTrophyStore: async (work) => {
      const pending = work(store, tx);
      setImmediate(() => { if (tx.oncomplete) tx.oncomplete(); });
      return pending;
    },
    isTrophyCatchRow: (row) => !!(row && row.species),
    profileName: () => 'default',
    pruneTrophiesInStore: async () => [],
    refreshTrophyCounts: async () => {},
    renderTrophyPop: () => {},
    trophyPopOpen: false,
  };
  vm.runInNewContext(
    section('var TROPHY_CLEAN_REV', 'async function listTrophyCards(') +
      '\nthis.api = { saveTrophyCard };',
    saveSandbox
  );

  await saveSandbox.api.saveTrophyCard(
    { t: rec.at, species: rec.species, rarity: rec.rarity, weight: rec.weight, value: rec.value },
    null,
    'no-png',
    { clipped: true, source: { w: 100, h: 80 }, crop: { x: 1 }, output: { w: 90, h: 70 }, extra: 2 }
  );
  assert.equal(saved.length, 1, 'the clipped record is saved');
  assert.equal(saved[0].blob, null, 'the cut PNG is not stored');
  assert.equal(saved[0].captureClipped, true);
  assert.equal(saved[0].captureError, 'edge-clipped');
  assert.equal(saved[0].captureMeta.clipped, true);
  assert.equal(saved[0].captureMeta.source.w, 100, 'capture diagnostics survive');
  assert.equal('cardRect' in saved[0].captureMeta, false, 'no card rectangle is persisted any more');

  let renders = 0;
  const openSandbox = {
    trophyCurrentRows: [rec],
    trophyLightboxOpen: false,
    trophyLightboxIdx: 0,
    trophyLightboxSlide: '',
    trophyLbCloseTimer: null,
    trophyLbHintTimer: null,
    trophyLbHintSeen: false,
    ui: {
      trophyLightbox: fakeElement('div'),
      trophyLbHint: fakeElement('div'),
    },
    renderTrophyLightbox: () => { renders++; },
    setTrophyLbChromeHidden: () => {},
    showTrophyLbChrome: () => {},
    setTimeout: () => 1,
  };
  vm.runInNewContext(
    section('function openTrophyLightbox(', 'function closeTrophyPop(') +
      '\nthis.api = { openTrophyLightbox };',
    openSandbox
  );
  assert.doesNotThrow(() => openSandbox.api.openTrophyLightbox(0, fakeElement('button')));
  assert.equal(renders, 1, 'the clipped record opens the lightbox render path');
  assert.equal(openSandbox.trophyLightboxOpen, true);
});

test('the trophy list wiring keeps a blob-less clipped row usable and disables image-only actions', async () => {
  const rec = clippedRecord();
  const list = fakeElement('div');
  const clean = fakeElement('button');
  const restore = fakeElement('button');
  const missing = [];
  const urlCalls = [];
  let opened = 0;
  const ui = {
    trophyPop: fakeElement('div'),
    trophyList: list,
    trophyTitle: fakeElement('div'),
    trophyTabs: [],
    trophyClear: fakeElement('button'),
    trophyHint: fakeElement('div'),
    trophyClean: clean,
    trophyRestore: restore,
  };
  const sandbox = {
    document: fakeDocument(),
    URL: {
      createObjectURL() { urlCalls.push('called'); return 'blob:must-not-be-used'; },
      revokeObjectURL() {},
    },
    el,
    ui,
    trophyPopOpen: true,
    trophyFilter: 'all',
    trophyQuery: '',
    trophySort: 'newest',
    trophyCurrentRows: [],
    trophyCleanBusy: false,
    profileName: () => 'default',
    listTrophyCards: async () => [rec],
    listKeptTrophyCards: async () => [],
    TROPHY_KEPT_PAGE: 24,
    trophyKeptLimit: 24,
    trophyFilterCounts: () => ({ all: 1, Epic: 0, Legendary: 0, Secret: 1, event: 0, variant: 0 }),
    trophyRetention: () => ({ total: 1, missing: 0, kept: 0, cap: CAP, slots: CAP - 1, oldestAt: rec.at, nextExpiryAt: null, evictAt: null }),
    trophyRetentionText: () => '1/' + CAP + ' saved',
    needsTrophyClean: () => false,
    matchesTrophyFilter: () => true,
    sortTrophyRows: (rows) => rows.slice(),
    TROPHY_CAP: CAP,
    groupTrophyRows: (rows) => [{ key: 'megalodon', records: rows.slice(), count: 1, rec }],
    trophyEmptyText: () => '',
    eventLedgerCounts: () => ({}),
    revokeTrophyUrls: () => {},
    trophyListFresh: false,
    retargetCardView: () => {},
    resolveTrophySprite: async () => 'data:image/png;base64,c3BlY2llcw==',
    trophyMissingThumb: (thumb, row, note) => { missing.push(note); },
    buildTrophyBadges: () => {},
    clockTime: () => '12:00',
    place: () => {},
    openTrophyLightbox: () => { opened++; },
    TROPHY_SMALL_CAPTURE_W: 320,
  };
  vm.runInNewContext(
    section('function trophyCaptureWidth(', 'function trophyPrunePlan(') +
      section('function paintTrophyThumb(', 'async function renderTrophyPop(') +
      section('async function renderTrophyPop(', 'function openTrophyPop(') +
      '\nthis.api = { renderTrophyPop };',
    sandbox
  );

  await sandbox.api.renderTrophyPop();
  await flush();

  assert.equal(urlCalls.length, 0);
  assert.equal(clean.disabled, true, 'cleanup is disabled when the only card has no blob');
  assert.equal(restore.disabled, true, 'restore is disabled without a backup blob');
  assert.equal(missing.length, 0, 'the clipped row uses species art, not the placeholder');
  assert.equal(list.children.length, 1);
  const item = list.children[0];
  const thumb = item.children[0];
  assert.equal(thumb.children[0].className, 'trophy-img trophy-sprite');
  assert.equal(typeof item.listeners.click, 'function');
  assert.doesNotThrow(() => item.listeners.click());
  assert.equal(opened, 1, 'the blob-less row still opens its preview');
});

test('a blob-less clipped record offers no image-only cleanup and no honest download', () => {
  const cleanSandbox = {};
  vm.runInNewContext(
    section('var TROPHY_CLEAN_REV', 'async function cleanSavedTrophies(') +
      '\nthis.api = { needsTrophyClean };',
    cleanSandbox
  );
  assert.equal(cleanSandbox.api.needsTrophyClean(clippedRecord()), false);
  assert.equal(cleanSandbox.api.needsTrophyClean({ blob: {} }), true);
  assert.equal(cleanSandbox.api.needsTrophyClean({ blob: {}, captureClean: { scrimPixels: 0 } }), true, 'a capture scrubbed by an older build is offered the new pass once');
  assert.equal(cleanSandbox.api.needsTrophyClean({ blob: {}, captureClean: { scrimPixels: 0, cleanRev: 4 } }), false, 'a current-revision capture scrub is not legacy work');
  assert.equal(cleanSandbox.api.needsTrophyClean({ blob: {}, cleanRev: 4 }), false, 'a current-revision saved-card clean is not legacy work');
  assert.equal(cleanSandbox.api.needsTrophyClean({ blob: {}, captureClean: { scrimPixels: 0, cleanRev: 3 } }), true, 'a rev-3 capture is offered the rev-4 clean once');
  assert.equal(cleanSandbox.api.needsTrophyClean({ blob: {}, cleanRev: 3 }), true, 'a rev-3 saved-card clean is offered the rev-4 clean once');
  assert.equal(cleanSandbox.api.needsTrophyClean({ blob: {}, cleanRev: 2 }), true, 'a rev-2 saved-card clean is offered the rev-4 clean once');
  assert.equal(cleanSandbox.api.needsTrophyClean({ blob: {}, cleanRev: 1 }), true, 'an older saved-card clean is offered the new pass');
  assert.ok(src.includes("el('button', 'trophy-lb-download', 'Download art')"), 'the dock offers the saved full-art download');
  assert.match(src, /function downloadTrophyPng\(rec\) \{\s*if \(!rec \|\| rec\.captureClipped \|\| !rec\.blob\) return;/, 'the download refuses a clipped or blob-less record instead of saving the wrong image');
});

test('capture retries oversized art, marks an unfittable card clipped, and renders its saved record', async () => {
  const base = { x: 100, y: 50, w: 100, h: 100 };
  const retry = runCaptureFixture({ W: 300, H: 200, base, fishRight: 230 });

  assert.equal(retry.reason, null);
  assert.ok(retry.blob && retry.blob.size > 0, 'a fitting retry still produces a PNG');
  assert.deepEqual(retry.encoded, ['image/png'], 'the retry still encodes lossless PNG');
  assert.equal(retry.meta.clipped, false, 'the grown box fits the fish');
  assert.equal(retry.meta.extra, 0.20, 'the first bounded growth step is used');
  assert.equal(retry.meta.scrubbed, true, 'a successful capture reports its scrub pass');
  assert.equal(typeof retry.meta.scrimPixels, 'number', 'the capture keeps the scrim count');
  assert.equal(typeof retry.meta.edgeSpecks, 'number', 'the capture keeps the speck count');
  assert.equal(typeof retry.meta.whiteSpecks, 'number', 'the capture keeps the white-particle count');
  assert.equal(typeof retry.meta.whitePixels, 'number', 'the capture keeps the white-particle pixel count');
  assert.equal(typeof retry.meta.blueSpecks, 'number', 'the capture keeps the cool-particle count');
  assert.equal(typeof retry.meta.bluePixels, 'number', 'the capture keeps the cool-particle pixel count');
  assert.equal(typeof retry.meta.repairedPixels, 'number', 'the capture keeps the overlap repair count');
  assert.equal(typeof retry.meta.holesFilled, 'number', 'the capture keeps the hole fill count');
  assert.equal(typeof retry.meta.holePixels, 'number', 'the capture keeps the hole pixel count');
  assert.equal('cardRect' in retry.meta, false, 'the capture no longer records a card rect for the reverted display');
  assert.ok(retry.meta.output && retry.meta.output.w > 0 && retry.meta.output.h > 0,
    'the capture still records the saved PNG dimensions');
  assert.deepEqual(retry.reads, [{ x: 0, y: 0, w: 300, h: 200 }],
    'one full-canvas frame read feeds the settle probe and every growth crop');
  assert.equal(retry.meta.frameSource, 'live', 'a capture without a slot frame is marked live');
  assert.equal(retry.meta.snapshotAgeMs, 0, 'a live read has no snapshot age');
  assert.equal(retry.edgeChecks.length, 2);
  assert.equal(retry.edgeChecks[0].clipped, true, 'the first scrim-stripped crop touches its boundary');
  assert.equal(retry.edgeChecks[1].clipped, false, 'the retried crop has transparent margin');
  const firstPad = T.padCardBox(base, 300, 200, 0);
  assert.ok(retry.meta.box.w > firstPad.w, 'the selected box is wider than the default crop');
  assert.ok(retry.meta.box.h > firstPad.h, 'the selected box is taller than the default crop');
  assert.ok(retry.meta.box.x >= 0 && retry.meta.box.y >= 0 &&
    retry.meta.box.x + retry.meta.box.w <= 300 && retry.meta.box.y + retry.meta.box.h <= 200,
    'the retried box stays clamped to the canvas');

  const oversized = runCaptureFixture({
    W: 800,
    H: 500,
    base: { x: 250, y: 150, w: 100, h: 100 },
    fishRight: 650,
  });
  assert.equal(oversized.meta.clipped, false, 'the card frame is inside the canvas');
  assert.equal(oversized.meta.artClipped, false, 'visible art inside the canvas is not trimmed');
  assert.ok(oversized.blob && oversized.blob.size > 0, 'the oversized capture saves as a PNG');
  assert.deepEqual(oversized.reads, [{ x: 0, y: 0, w: 800, h: 500 }], 'one full-canvas read feeds the settle probe and every ladder crop');
  assert.deepEqual(oversized.edgeChecks.map((check) => check.clipped), [true, true, true, true, false],
    'the final canvas-edge read finds transparent margin around the visible fish');
  assert.equal(oversized.meta.extra, 4.22, 'the bounded additional step grows to the canvas edge');
  assert.deepEqual(oversized.meta.box, { x: 0, y: 0, w: 800, h: 500 }, 'the final read covers the full canvas');
  assert.deepEqual(oversized.meta.crop, { x: 242, y: 142, w: 416, h: 116 },
    'the cleaned crop keeps the complete visible fish through x=649');

  const trimmed = runCaptureFixture({
    W: 250,
    H: 200,
    base: { x: 75, y: 50, w: 100, h: 100 },
    fishRight: 250,
  });
  assert.equal(trimmed.meta.clipped, false, 'the card frame is complete even when the art reaches the canvas edge');
  assert.equal(trimmed.meta.artClipped, true, 'art touching the canvas edge is flagged');
  assert.ok(trimmed.blob && trimmed.blob.size > 0, 'the largest visible crop is saved as a PNG, not a frame-only crop');
  assert.deepEqual(trimmed.reads, [{ x: 0, y: 0, w: 250, h: 200 }], 'one full-canvas read feeds every ladder crop; no frame-only read');
  assert.equal(trimmed.edgeChecks.length, 4);
  assert.ok(trimmed.edgeChecks.every((check) => check.clipped), 'every ladder crop still touches the edge');
  assert.deepEqual(trimmed.meta.box, { x: 0, y: 0, w: 250, h: 200 }, 'the largest visible crop is the full canvas');
  assert.deepEqual(trimmed.meta.crop, { x: 67, y: 42, w: 183, h: 116 }, 'the visible fish is kept up to the canvas edge');

  const clipped = runCaptureFixture({
    W: 250,
    H: 200,
    base: { x: 0, y: 50, w: 100, h: 100 },
    fishRight: 250,
  });
  assert.equal(clipped.meta.clipped, true, 'a card frame at the canvas edge cannot be accepted');
  assert.equal(clipped.meta.artClipped, false, 'a frame at the canvas edge is clipped, not art-trimmed');
  assert.equal(clipped.meta.extra, 1.22, 'the final bounded growth step reaches the canvas edge');
  assert.equal(clipped.meta.scrubbed, true, 'even a clipped capture reports the scrub it ran');
  assert.deepEqual(clipped.meta.box, { x: 0, y: 0, w: 250, h: 200 }, 'the final read covers the full canvas');
  assert.deepEqual(clipped.reads, [{ x: 0, y: 0, w: 250, h: 200 }], 'one full-canvas read feeds every ladder crop to the canvas edge');
  assert.equal(clipped.edgeChecks.length, 5);
  assert.ok(clipped.edgeChecks.every((check) => check.clipped), 'every scrim-stripped crop still touches the edge');

  const saved = [];
  const tx = {};
  const store = { put(row) { saved.push(row); } };
  const saveSandbox = {
    Date,
    withTrophyStore: async (work) => {
      const pending = work(store, tx);
      setImmediate(() => { if (tx.oncomplete) tx.oncomplete(); });
      return pending;
    },
    isTrophyCatchRow: (row) => !!(row && row.species),
    profileName: () => 'default',
    pruneTrophiesInStore: async () => [],
    refreshTrophyCounts: async () => {},
    renderTrophyPop: () => {},
    trophyPopOpen: false,
  };
  vm.runInNewContext(
    section('var TROPHY_CLEAN_REV', 'async function listTrophyCards(') +
      '\nthis.api = { saveTrophyCard };',
    saveSandbox
  );
  await saveSandbox.api.saveTrophyCard(
    { t: 1_800_000_000_000, species: 'Megalodon', rarity: 'Secret', weight: '9,000 kg', value: '1,000' },
    clipped.blob,
    clipped.reason,
    clipped.meta
  );
  assert.equal(saved.length, 1, 'the capture-produced clipped record is saved');
  const rec = saved[0];
  assert.equal(rec.blob, null, 'the cut PNG from the canvas-edge capture is not stored');
  assert.equal(rec.captureClipped, true);
  assert.equal(rec.captureArtClipped, false, 'a no-PNG edge-clipped capture is not art-trimmed');
  assert.equal(rec.captureError, 'edge-clipped');
  assert.equal(rec.captureMeta.clipped, true);
  assert.deepEqual(rec.captureMeta.box, clipped.meta.box, 'the capture box survives into the record');

  await saveSandbox.api.saveTrophyCard(
    { t: 1_800_000_000_001, species: 'Giant Squid', rarity: 'Legendary' },
    trimmed.blob,
    trimmed.reason,
    trimmed.meta
  );
  const trimRec = saved[1];
  assert.equal(trimRec.blob, trimmed.blob, 'the largest visible crop keeps its PNG');
  assert.equal(trimRec.captureClipped, false, 'a complete frame is not a clipped record');
  assert.equal(trimRec.captureArtClipped, true, 'the art-at-edge loss has its own state');
  assert.equal(trimRec.captureError, null, 'art at the game-view edge is a note, not an error');
  assert.equal(trimRec.captureMeta.artClipped, true);
  assert.equal(trimRec.captureMeta.clipped, false, 'the saved metadata keeps the art-trimmed state distinct');

  const thumb = fakeElement('div');
  const item = fakeElement('button');
  const missing = [];
  const urlCalls = [];
  let resolvedWith = null;
  const listSandbox = {
    document: fakeDocument(),
    URL: {
      createObjectURL() { urlCalls.push('called'); return 'blob:must-not-be-used'; },
      revokeObjectURL() {},
    },
    el,
    trophyUrls: [],
    trophyPopOpen: true,
    resolveTrophySprite: async (row) => {
      resolvedWith = row;
      return 'data:image/png;base64,c3BlY2llcw==';
    },
    trophyMissingThumb: (node, row, note) => {
      missing.push({ row, note });
      node.textContent = 'placeholder';
    },
  };
  vm.runInNewContext(
    section('function paintTrophyThumb(', 'async function renderTrophyPop(') +
      '\nthis.api = { paintTrophyThumb };',
    listSandbox
  );
  assert.doesNotThrow(() => listSandbox.api.paintTrophyThumb(thumb, item, rec));
  await flush();
  assert.equal(urlCalls.length, 0, 'the saved clipped record does not create a blob URL');
  assert.equal(resolvedWith, rec, 'the list renders the saved record through the species-art branch');
  assert.equal(thumb.children.length, 1);
  assert.equal(thumb.children[0].className, 'trophy-img trophy-sprite');
  assert.equal(thumb.children[0].src, 'data:image/png;base64,c3BlY2llcw==');
  assert.equal(item.title, 'Card art was clipped; showing species art instead.');
  assert.equal(missing.length, 0);

  const stage = fakeElement('div');
  const lightboxMissing = [];
  const lightboxUrlCalls = [];
  let lightboxResolvedWith = null;
  const lightboxSandbox = {
    document: fakeDocument(),
    URL: {
      createObjectURL() { lightboxUrlCalls.push('called'); return 'blob:must-not-be-used'; },
      revokeObjectURL() {},
    },
    el,
    trophyLightboxRenderSeq: 1,
    trophyLightboxOpen: true,
    trophyLightboxUrl: null,
    ui: { trophyLbStage: stage },
    resolveTrophySprite: async (row) => {
      lightboxResolvedWith = row;
      return 'data:image/png;base64,c3BlY2llcw==';
    },
    trophyMissingNode: (row, note) => {
      lightboxMissing.push({ row, note });
      const node = fakeElement('div');
      node.className = 'trophy-lb-missing';
      node.textContent = note;
      return node;
    },
    trophyLightboxImageCurrent: () => false,
    revokeLightboxUrl() {},
  };
  vm.runInNewContext(
    section('function paintTrophyThumb(', 'async function renderTrophyPop(') +
      section('function paintTrophyLightboxArt(', 'function renderTrophyLightbox(') +
      '\nthis.api = { paintTrophyLightboxArt };',
    lightboxSandbox
  );
  assert.doesNotThrow(() => lightboxSandbox.api.paintTrophyLightboxArt(rec, stage, 1, '', ''));
  await flush();
  assert.equal(lightboxUrlCalls.length, 0, 'the lightbox does not create a blob URL for the clipped record');
  assert.equal(lightboxResolvedWith, null, 'the viewer never resolves species art');
  assert.equal(stage.children.length, 1);
  const wrap = stage.children[0];
  assert.equal(wrap.className, 'trophy-lb-missing', 'the clipped record shows the plain placeholder');
  assert.equal(wrap.textContent, 'Card capture reached the screen edge; no screenshot saved.');
  assert.equal(lightboxMissing.length, 1);
  assert.equal(lightboxMissing[0].row, rec);
});

test('a settle-gate miss still stores the full card as a flagged late fallback', () => {
  const base = { x: 80, y: 120, w: 360, h: 436 };
  const out = runCaptureFixture({
    W: 520, H: 700, base, fishRight: 0, fill: [200, 200, 200, 255],
    opts: { box: base, allowFallback: true },
  });
  assert.equal(out.reason, null, 'a plausible frame no longer fails with inner-not-settled');
  assert.ok(out.blob && out.blob.size > 0, 'the full card PNG is stored');
  assert.deepEqual(out.encoded, ['image/png'], 'the fallback is still a lossless PNG');
  assert.equal(out.meta.fallback, 'inner-not-settled', 'the record is flagged as a late capture');
  assert.equal(out.meta.settled, false, 'the fallback does not claim to be settled');
  assert.ok(out.meta.encoded && out.meta.encoded.w > 0 && out.meta.encoded.h > 0, 'the encoded frame is recorded');
  assert.ok(Math.abs(out.meta.encoded.w / out.meta.encoded.h - 0.8) < 0.01, 'the stored PNG uses the canonical 4:5 frame');
  assert.equal(out.meta.output.w, 376, 'the cleaned card width is still recorded');
  assert.equal(out.meta.encoded.y, 9, 'the tall card is centred inside the padded frame');
});

test('a wide native capture keeps its pixels below the 1024 cap', () => {
  assert.match(captureSection(), /const CAPTURE_MAX_W = 1024;/, 'the cap is a named bounded constant');
  const base = { x: 40, y: 40, w: 600, h: 160 };
  const out = runCaptureFixture({ W: 900, H: 400, base, fishRight: 700 });
  assert.equal(out.reason, null, 'a 600px card still settles');
  assert.ok(out.blob && out.blob.size > 0, 'a 600px card still saves');
  assert.ok(out.meta.output.w > 480, 'the cleaned card is wider than the old cap');
  assert.ok(out.meta.encoded.w > 480, 'the encoded frame keeps the native width');
  assert.ok(out.meta.encoded.w <= 1024, 'the new cap still bounds the frame');
});

test('a capture wider than 1024 device px is capped at the named bound', () => {
  const base = { x: 40, y: 40, w: 1400, h: 160 };
  const out = runCaptureFixture({ W: 1600, H: 400, base, fishRight: 1500 });
  assert.equal(out.reason, null, 'a 1400px card still settles');
  assert.ok(out.blob && out.blob.size > 0, 'a 1400px card still saves');
  assert.ok(out.meta.output.w > 1024, 'the cleaned width is above the cap before scaling');
  assert.equal(out.meta.encoded.w, 1024, 'the encoded frame is capped to 1024 wide');
  assert.ok(Math.abs(out.meta.encoded.w / out.meta.encoded.h - 0.8) < 0.01, 'the capped frame keeps the 4:5 aspect');
});

test('the fallback still refuses a transparent hole or a white flash', () => {
  const base = { x: 80, y: 120, w: 360, h: 436 };
  const hole = runCaptureFixture({
    W: 520, H: 700, base, fishRight: 0, fill: [0, 0, 0, 0],
    opts: { box: base, allowFallback: true },
  });
  assert.equal(hole.blob, null, 'a transparent frame is not stored');
  assert.equal(hole.reason, 'inner-not-settled', 'the miss is still reported');
  const flash = runCaptureFixture({
    W: 520, H: 700, base, fishRight: 0, fill: [255, 255, 255, 255],
    opts: { box: base, allowFallback: true },
  });
  assert.equal(flash.blob, null, 'a white flash is not stored');
  assert.equal(flash.reason, 'inner-not-settled', 'the flash miss is still reported');
});

test('the strict first attempt keeps the old inner-not-settled result', () => {
  const base = { x: 80, y: 120, w: 360, h: 436 };
  const out = runCaptureFixture({
    W: 520, H: 700, base, fishRight: 0, fill: [200, 200, 200, 255],
    opts: { box: base },
  });
  assert.equal(out.blob, null);
  assert.equal(out.reason, 'inner-not-settled');
  assert.equal(out.meta, undefined, 'a rejected first attempt has no metadata');
});

test('a fallback record keeps its flag, stays downloadable, and paints without the apology note', async () => {
  const base = { x: 80, y: 120, w: 360, h: 436 };
  const capture = runCaptureFixture({
    W: 520, H: 700, base, fishRight: 0, fill: [200, 200, 200, 255],
    opts: { box: base, allowFallback: true },
  });
  assert.equal(capture.meta.fallback, 'inner-not-settled');

  const saved = [];
  const tx = {};
  const store = { put(row) { saved.push(row); } };
  const saveSandbox = {
    Date,
    withTrophyStore: async (work) => {
      const pending = work(store, tx);
      setImmediate(() => { if (tx.oncomplete) tx.oncomplete(); });
      return pending;
    },
    isTrophyCatchRow: (row) => !!(row && row.species),
    profileName: () => 'default',
    pruneTrophiesInStore: async () => [],
    refreshTrophyCounts: async () => {},
    renderTrophyPop: () => {},
    trophyPopOpen: false,
  };
  vm.runInNewContext(
    section('var TROPHY_CLEAN_REV', 'async function listTrophyCards(') +
      '\nthis.api = { saveTrophyCard };',
    saveSandbox
  );
  await saveSandbox.api.saveTrophyCard(
    { t: 1_800_000_000_000, species: 'Megalodon', rarity: 'Legendary', weight: '390 kg', value: '$981' },
    capture.blob,
    capture.reason,
    capture.meta
  );
  const rec = saved[0];
  assert.equal(rec.blob, capture.blob, 'the fallback PNG is stored, not dropped');
  assert.equal(rec.captureFallback, 'inner-not-settled', 'the fallback reason is persisted');
  assert.equal(rec.captureClipped, false);
  assert.equal(rec.captureError, null, 'a flagged fallback is not an error');
  assert.deepEqual(rec.captureMeta.encoded, capture.meta.encoded, 'the padded frame is recorded');

  const stage = fakeElement('div');
  const sandbox = {
    document: fakeDocument(),
    URL: { createObjectURL() { return 'blob:fallback'; }, revokeObjectURL() {} },
    el,
    trophyLightboxRenderSeq: 1,
    trophyLightboxOpen: true,
    trophyLightboxUrl: null,
    ui: { trophyLbStage: stage },
    resolveTrophySprite: async () => null,
    trophyMissingNode: () => { throw new Error('a fallback card must not use the missing placeholder'); },
    trophyLightboxImageCurrent: () => false,
    revokeLightboxUrl() {},
  };
  vm.runInNewContext(
    section('function paintTrophyLightboxArt(', 'function renderTrophyLightbox(') +
      '\nthis.api = { paintTrophyLightboxArt };',
    sandbox
  );
  sandbox.api.paintTrophyLightboxArt(rec, stage, 1, '', '');
  await flush();
  assert.equal(stage.children.length, 1, 'one shot, no note');
  const shot = stage.children[0];
  assert.equal(shot.className, 'trophy-lb-shot');
  assert.equal(shot.children.length, 1, 'a fallback card has no clipped note');
  const img = shot.children[0].children[0];
  assert.equal(img.className, 'trophy-lb-img');
  assert.equal(img.src, 'blob:fallback');
  assert.ok(!stage.textContent.includes('No card screenshot saved'), 'no apology string for a stored fallback');
});

test('the late-capture flag is a visible badge with an honest title', () => {
  const container = fakeElement('div');
  const sandbox = { el, TIER_COLORS: { Legendary: '#ffb020' }, TROPHY_SMALL_CAPTURE_W: 320 };
  vm.runInNewContext(
    section('function trophyCaptureWidth(', 'function trophyPrunePlan(') +
      section('function trophyBadgeNode(', 'function paintTrophyLightboxArt(') +
      '\nthis.api = { buildTrophyBadges };',
    sandbox
  );
  sandbox.api.buildTrophyBadges({
    rarity: 'Legendary', shiny: false, golden: false, keep: false,
    captureClipped: false, captureFallback: 'inner-not-settled',
  }, container);
  const late = container.children.find((child) => child.textContent === 'Late capture');
  assert.ok(late, 'the flag renders as a badge');
  assert.equal(late.title, 'Saved after the settle gate timed out; the card may be mid-animation.');
  assert.equal(late.style.color, '#f2c14e');
  const plain = fakeElement('div');
  sandbox.api.buildTrophyBadges({ rarity: 'Legendary' }, plain);
  assert.ok(!plain.children.some((child) => child.textContent === 'Late capture'), 'a normal capture has no late badge');
});

test('an old small capture is a visible badge with a tooltip, and a 480 px card is not flagged', () => {
  const sandbox = { el, TIER_COLORS: { Secret: '#ff8fa3' }, TROPHY_SMALL_CAPTURE_W: 320 };
  vm.runInNewContext(
    section('function trophyCaptureWidth(', 'function trophyPrunePlan(') +
      section('function trophyBadgeNode(', 'function paintTrophyLightboxArt(') +
      '\nthis.api = { buildTrophyBadges };',
    sandbox
  );
  const oldBox = fakeElement('div');
  sandbox.api.buildTrophyBadges({
    rarity: 'Secret', blob: { size: 10 }, captureClipped: false,
    captureMeta: { encoded: { w: 208, h: 260 } },
  }, oldBox);
  const oldBadge = oldBox.children.find((child) => child.textContent === 'Old capture');
  assert.ok(oldBadge, 'the old small PNG gets a visible badge');
  assert.match(oldBadge.title, /before the settle gate/);
  assert.equal(oldBadge.style.color, '#f2c14e');
  const cappedBox = fakeElement('div');
  sandbox.api.buildTrophyBadges({
    rarity: 'Secret', blob: { size: 10 }, captureClipped: false,
    captureMeta: { encoded: { w: 480, h: 600 } },
  }, cappedBox);
  assert.ok(!cappedBox.children.some((child) => child.textContent === 'Old capture'), 'a 480 px capped capture is not flagged');
  const settledBox = fakeElement('div');
  sandbox.api.buildTrophyBadges({
    rarity: 'Secret', blob: { size: 10 }, captureClipped: false,
    captureMeta: { encoded: { w: 357, h: 446 } },
  }, settledBox);
  assert.ok(!settledBox.children.some((child) => child.textContent === 'Old capture'), 'a settled capture is not flagged');
});

test('a saved card paints its saved PNG, and an art-trimmed card shows a note', () => {
  assert.match(src, /\.trophy-lb-figure\{position:relative;display:block;flex:0 1 auto;max-width:100%;max-height:100%;min-height:0\}/, 'the fitted figure owns the image box');
  assert.match(src, /\.trophy-lb-figure \.trophy-lb-img\{display:block;width:100%;height:100%/, 'the image fills the fitted figure');
  assert.match(src, /\.trophy-lb-stage\{[^}]*aspect-ratio:4\/5/, 'the stage is still 4:5');
  assert.match(src, /var TROPHY_CARD_REF_H = 465;/, 'the placeholder keeps the 465px reference height');

  const badgeBox = fakeElement('div');
  const badgeSandbox = { el, TIER_COLORS: { Legendary: '#ffb020' }, TROPHY_SMALL_CAPTURE_W: 320 };
  vm.runInNewContext(
    section('function trophyCaptureWidth(', 'function trophyPrunePlan(') +
      section('function trophyBadgeNode(', 'function paintTrophyLightboxArt(') +
      '\nthis.api = { buildTrophyBadges };',
    badgeSandbox
  );
  badgeSandbox.api.buildTrophyBadges({
    rarity: 'Legendary', blob: { size: 100 }, captureClipped: false,
    captureArtClipped: true, captureMeta: { encoded: { w: 416, h: 520 } },
  }, badgeBox);
  const trimmedBadge = badgeBox.children.find((child) => child.textContent === 'Art trimmed');
  assert.ok(trimmedBadge, 'the art-trimmed badge stays visible');
  assert.equal(trimmedBadge.title, 'Part of the art at the game-view edge was cut; the card frame is complete.');

  const rec = Object.assign(clippedRecord(), {
    blob: { size: 100, type: 'image/png' },
    captureClipped: false,
    captureArtClipped: true,
    captureError: null,
  });
  const stage = fakeElement('div');
  const sandbox = {
    document: fakeDocument(),
    URL: { createObjectURL() { return 'blob:trimmed'; }, revokeObjectURL() {} },
    el,
    trophyLightboxRenderSeq: 1,
    trophyLightboxOpen: true,
    trophyLightboxUrl: null,
    ui: { trophyLbStage: stage },
    resolveTrophySprite: async () => null,
    trophyMissingNode: () => { throw new Error('a trimmed card still has its real PNG'); },
    trophyLightboxImageCurrent: () => false,
    revokeLightboxUrl() {},
  };
  vm.runInNewContext(
    section('function paintTrophyLightboxArt(', 'function renderTrophyLightbox(') +
      '\nthis.api = { paintTrophyLightboxArt };',
    sandbox
  );
  sandbox.api.paintTrophyLightboxArt(rec, stage, 1, '', '');
  const shot = stage.children[0];
  const fig = shot.children[0];
  assert.equal(fig.className, 'trophy-lb-figure');
  assert.equal(fig.children[0].src, 'blob:trimmed', 'the real card frame is shown');
  assert.equal(shot.children[1].textContent, 'Part of the art at the game-view edge was cut; the card frame is complete.');
});

test('the stage and meta dock are one centred shell block with a clear card', () => {
  assert.match(src, /var TROPHY_CARD_REF_H = 465;/, 'the placeholder keeps the 465px catch-card reference height');
  assert.match(src, /\.trophy-lb-shell\{[^}]*display:flex;flex-direction:column[^}]*align-items:center;justify-content:center/,
    'the shell centres the stage and meta group');
  assert.ok(src.includes('trophyLbShell.append(trophyLbRow, trophyLbFoot, trophyLbHint)'),
    'the stage, dock and hint stay siblings');

  const dock = section('.trophy-lb-dock{', '.trophy-lb-hint{');
  const hint = section('.trophy-lb-hint{', '.trophy-lightbox.chrome-idle');
  assert.match(dock, /position:relative;z-index:2/, 'the dock stays in the centred flow');
  assert.doesNotMatch(dock, /position:absolute/, 'the dock is not pinned to the shell bottom');
  assert.match(hint, /position:absolute;top:8px;left:50%;transform:translateX\(-50%\)/,
    'the hint is pinned above the group and cannot shift it');
  assert.match(src, /\.trophy-lb-stage\{[^}]*aspect-ratio:4\/5;max-height:74vh/,
    'the 4:5 stage keeps the 74vh limit at every height');
  assert.doesNotMatch(src, /@media \(max-height:720px\)\{\.trophy-lb-stage\{/,
    'the stage no longer needs a short-height override to clear the dock');
  assert.ok(!src.includes('trophySpriteFallback'), 'the viewer has no species-art fallback');
  assert.ok(!src.includes('--trophy-card-h'), 'the old card-height variable is gone');
});

test('the renderer caps the catch list at ' + CAP + ' rows even when handed ' + (CAP + 20), async () => {
  const records = Array.from({ length: CAP + 20 }, (_, i) => Object.assign(clippedRecord(), {
    id: 'cap-' + i,
    species: 'Cap Fish ' + i,
    at: 1800000000000 - i * 1000,
  }));
  const list = fakeElement('div');
  const ui = {
    trophyPop: fakeElement('div'),
    trophyList: list,
    trophyTitle: fakeElement('div'),
    trophyTabs: [],
    trophyClear: fakeElement('button'),
    trophyHint: fakeElement('div'),
    trophyClean: fakeElement('button'),
    trophyRestore: fakeElement('button'),
  };
  const sandbox = {
    document: fakeDocument(),
    URL: { createObjectURL() { return 'blob:cap'; }, revokeObjectURL() {} },
    el,
    ui,
    trophyPopOpen: true,
    trophyFilter: 'all',
    trophyQuery: '',
    trophySort: 'newest',
    trophyCurrentRows: [],
    trophyCleanBusy: false,
    profileName: () => 'default',
    TROPHY_CAP: CAP,
    TROPHY_KEPT_PAGE: 24,
    trophyKeptLimit: 24,
    listTrophyCards: async () => records,
    listKeptTrophyCards: async () => [],
    trophyFilterCounts: () => ({ all: CAP + 20, Epic: 0, Legendary: 0, Secret: CAP + 20, event: 0, variant: 0 }),
    trophyRetention: () => ({ total: CAP + 20, missing: 0, kept: 0, cap: CAP, slots: 0, oldestAt: null, nextExpiryAt: null, evictAt: null }),
    trophyRetentionText: () => (CAP + 20) + '/' + CAP + ' saved',
    needsTrophyClean: () => false,
    matchesTrophyFilter: () => true,
    sortTrophyRows: (rows) => rows.slice(),
    groupTrophyRows: (rows) => rows.map((rec, i) => ({ key: 'g' + i, records: [rec], count: 1, rec })),
    trophyEmptyText: () => '',
    eventLedgerCounts: () => ({}),
    revokeTrophyUrls: () => {},
    trophyListFresh: false,
    retargetCardView: () => {},
    resolveTrophySprite: async () => 'data:image/png;base64,c3BlY2llcw==',
    trophyMissingThumb: () => {},
    buildTrophyBadges: () => {},
    clockTime: () => '12:00',
    place: () => {},
    openTrophyLightbox: () => {},
    TROPHY_SMALL_CAPTURE_W: 320,
  };
  vm.runInNewContext(
    section('function trophyCaptureWidth(', 'function trophyPrunePlan(') +
      section('function paintTrophyThumb(', 'async function renderTrophyPop(') +
      section('async function renderTrophyPop(', 'function openTrophyPop(') +
      '\nthis.api = { renderTrophyPop };',
    sandbox
  );
  await sandbox.api.renderTrophyPop();
  await flush();
  assert.equal(list.children.length, CAP, (CAP + 20) + ' input rows render as ' + CAP + ', independent of the store pruner');
});

test('the kept collection renders lazily with its own total and a Show more button', async () => {
  const kept = Array.from({ length: 30 }, (_, i) => ({
    id: 'keep-' + i,
    species: 'Kept Fish ' + i,
    rarity: 'Epic',
    at: 1800000000000 - i * 1000,
    blob: {},
    keep: true,
  }));
  const list = fakeElement('div');
  const tabAll = Object.assign(fakeElement('button'), { dataset: { filter: 'all', label: 'All' } });
  const tabKept = Object.assign(fakeElement('button'), { dataset: { filter: 'kept', label: 'Kept' } });
  const hint = fakeElement('div');
  const clear = fakeElement('button');
  const ui = {
    trophyPop: fakeElement('div'),
    trophyList: list,
    trophyTitle: fakeElement('div'),
    trophyTabs: [tabAll, tabKept],
    trophyClear: clear,
    trophyHint: hint,
    trophyClean: fakeElement('button'),
    trophyRestore: fakeElement('button'),
  };
  const sandbox = {
    document: fakeDocument(),
    URL: { createObjectURL() { return 'blob:keep'; }, revokeObjectURL() {} },
    trophyUrls: [],
    el,
    ui,
    trophyPopOpen: true,
    trophyFilter: 'kept',
    trophyQuery: '',
    trophySort: 'newest',
    trophyCurrentRows: [],
    trophyCleanBusy: false,
    profileName: () => 'default',
    TROPHY_CAP: CAP,
    TROPHY_KEPT_PAGE: 24,
    trophyKeptLimit: 24,
    listTrophyCards: async () => [],
    listKeptTrophyCards: async () => kept,
    trophyFilterCounts: () => ({ all: 0, Epic: 0, Legendary: 0, Secret: 0, event: 0, variant: 0 }),
    trophyRetention: () => ({ total: 0, missing: 0, cap: CAP, slots: CAP, oldestAt: null, nextExpiryAt: null, evictAt: null }),
    trophyRetentionText: () => '0/' + CAP + ' saved · cards expire 24h after catch',
    needsTrophyClean: () => false,
    matchesTrophyFilter: () => false,
    sortTrophyRows: (rows) => rows.slice(),
    groupTrophyRows: (rows) => rows.map((rec, i) => ({ key: 'g' + i, records: [rec], count: 1, rec })),
    trophyEmptyText: () => '',
    eventLedgerCounts: () => ({}),
    revokeTrophyUrls: () => {},
    trophyListFresh: false,
    retargetCardView: () => {},
    resolveTrophySprite: async () => 'data:image/png;base64,c3BlY2llcw==',
    trophyMissingThumb: () => {},
    buildTrophyBadges: () => {},
    clockTime: () => '12:00',
    place: () => {},
    openTrophyLightbox: () => {},
    TROPHY_SMALL_CAPTURE_W: 320,
  };
  vm.runInNewContext(
    section('function trophyCaptureWidth(', 'function trophyPrunePlan(') +
      section('function paintTrophyThumb(', 'async function renderTrophyPop(') +
      section('async function renderTrophyPop(', 'function openTrophyPop(') +
      '\nthis.api = { renderTrophyPop };',
    sandbox
  );
  await sandbox.api.renderTrophyPop();
  await flush();
  assert.equal(list.children.length, 25, '24 kept rows plus the Show more button render first');
  assert.equal(list.children.filter((c) => c.className === 'trophy-item').length, 24);
  const more = list.children[24];
  assert.equal(more.className, 'trophy-more');
  assert.equal(more.textContent, 'Show more (6 hidden)');
  assert.equal(hint.textContent, '30 kept · no 24h expiry · no card cap · showing 24 of 30');
  assert.equal(tabKept.textContent, 'Kept 30');
  assert.equal(tabAll.textContent, 'All 0');
  assert.equal(clear.disabled, false);
  assert.equal(sandbox.trophyCurrentRows.length, 30, 'the lightbox sequence still holds all kept rows');

  more.listeners.click();
  await flush();
  assert.equal(list.children.length, 30, 'Show more renders the rest of the kept list');
  assert.equal(list.children.filter((c) => c.className === 'trophy-more').length, 0, 'no Show more button remains when all rows are visible');
  assert.equal(hint.textContent, '30 kept · no 24h expiry · no card cap');
});

test('a missing capture keeps species art in the list and shows a plain viewer card', async () => {
  const rec = {
    id: 'missing-1', at: 1_800_000_000_000, profile: 'default',
    species: 'Black Seadevil Anglerfish', rarity: 'Secret',
    weight: '0.17kg', value: '$1333', blob: null, captureClipped: false,
    captureError: 'inner-not-settled',
  };
  const sprite = 'data:image/png;base64,c3BlY2llcw==';
  const thumb = fakeElement('div');
  const item = fakeElement('button');
  const missing = [];
  const listSandbox = {
    document: fakeDocument(),
    el,
    trophyUrls: [],
    trophyPopOpen: true,
    resolveTrophySprite: async () => sprite,
    trophyMissingThumb: (node, row, note) => { missing.push(note); },
  };
  vm.runInNewContext(
    section('function paintTrophyThumb(', 'async function renderTrophyPop(') +
      '\nthis.api = { paintTrophyThumb };',
    listSandbox
  );
  listSandbox.api.paintTrophyThumb(thumb, item, rec);
  await flush();
  assert.equal(thumb.children[0].className, 'trophy-img trophy-sprite', 'the list keeps the game species art');
  assert.equal(thumb.children[0].src, sprite);
  assert.equal(item.title, 'No card screenshot saved; showing species art instead.');
  assert.deepEqual(missing, ['No card screenshot saved']);

  const stage = fakeElement('div');
  let spriteCalls = 0;
  const lightboxSandbox = {
    document: fakeDocument(),
    el,
    trophyLightboxRenderSeq: 1,
    trophyLightboxOpen: true,
    trophyLightboxUrl: null,
    ui: { trophyLbStage: stage },
    resolveTrophySprite: async () => { spriteCalls++; return sprite; },
    trophyMissingNode: (row, note) => { const node = fakeElement('div'); node.className = 'trophy-lb-missing'; node.textContent = note; return node; },
    trophyLightboxImageCurrent: () => false,
    revokeLightboxUrl() {},
  };
  vm.runInNewContext(
    section('function paintTrophyLightboxArt(', 'function renderTrophyLightbox(') +
      '\nthis.api = { paintTrophyLightboxArt };',
    lightboxSandbox
  );
  lightboxSandbox.api.paintTrophyLightboxArt(rec, stage, 1, '', '');
  assert.equal(stage.children.length, 1);
  assert.equal(stage.children[0].className, 'trophy-lb-missing', 'the viewer shows the placeholder, not species art');
  assert.equal(stage.children[0].textContent, 'No card screenshot saved.');
  assert.equal(spriteCalls, 0, 'the viewer never resolves species art');
});

test('a clipped capture shows the viewer placeholder and never resolves species art', () => {
  const rec = clippedRecord();
  const stage = fakeElement('div');
  let urlCalls = 0;
  let spriteCalls = 0;
  const sandbox = {
    document: fakeDocument(),
    URL: { createObjectURL() { urlCalls++; return 'blob:must-not-be-used'; }, revokeObjectURL() {} },
    el,
    trophyLightboxRenderSeq: 1,
    trophyLightboxOpen: true,
    trophyLightboxUrl: null,
    ui: { trophyLbStage: stage },
    resolveTrophySprite: async () => { spriteCalls++; return 'data:image/png;base64,c3BlY2llcw=='; },
    trophyMissingNode: (row, note) => { const node = fakeElement('div'); node.className = 'trophy-lb-missing'; node.textContent = note; return node; },
    trophyLightboxImageCurrent: () => false,
    revokeLightboxUrl() {},
  };
  vm.runInNewContext(
    section('function paintTrophyLightboxArt(', 'function renderTrophyLightbox(') +
      '\nthis.api = { paintTrophyLightboxArt };',
    sandbox
  );
  sandbox.api.paintTrophyLightboxArt(rec, stage, 1, '', '');
  assert.equal(urlCalls, 0, 'a clipped record creates no blob URL');
  assert.equal(spriteCalls, 0, 'a clipped record resolves no species art');
  assert.equal(stage.children.length, 1);
  assert.equal(stage.children[0].className, 'trophy-lb-missing');
  assert.equal(stage.children[0].textContent, 'Card capture reached the screen edge; no screenshot saved.');
  assert.match(src, /var missing = trophyMissingNode\(rec, rec\.captureClipped/, 'the clipped branch goes straight to the placeholder');
});

test('saved cards restore the 465px viewer reference, bounded by the stage', () => {
  // Contract change 2026-12-28: the owner restored the pre-3.9.124 465px viewer sizing so the
  // shiny star overlay maps onto the same card art area it was measured from. Small captures are
  // enlarged to the reference (bounded by the stage); overly tall captures still fit the stage.
  assert.match(src, /var TROPHY_CARD_REF_H = 465;/, 'the placeholder keeps the 465px reference');
  const fit = section('function trophyCardFit(', 'function clearTrophyLbIdle(');
  const sandbox = { Math };
  vm.runInNewContext('var trophyFit = null; var TROPHY_CARD_REF_W = 372; var TROPHY_CARD_REF_H = 465;\n' + fit +
    '\nthis.api = { size: sizeTrophyShot, refit: refitTrophyShot, fit: trophyCardFit, sizeMissing: sizeTrophyPlaceholder };', sandbox);
  const make = function (noteH) {
    const shot = { querySelector: function () { return noteH ? { offsetHeight: noteH } : null; } };
    const fig = { style: {}, parentNode: shot, isConnected: true };
    const img = { naturalWidth: 400, naturalHeight: 541, complete: true };
    const stage = { getBoundingClientRect: function () { return { width: 400, height: 541 }; } };
    return { fig: fig, img: img, stage: stage };
  };

  const plain = make(0);
  sandbox.api.size(plain.fig, plain.img, plain.stage);
  assert.equal(plain.fig.style.width, '400px', 'a 4:5 capture keeps its aspect');
  assert.equal(plain.fig.style.height, '541px', 'a tall capture keeps its natural height');

  const noted = make(30);
  sandbox.api.size(noted.fig, noted.img, noted.stage);
  assert.equal(noted.fig.style.width, '372px', 'the note reserve lowers the card height');
  assert.equal(noted.fig.style.height, '503px', 'the note reserve is subtracted before the fit');

  const short = make(0);
  short.stage.getBoundingClientRect = function () { return { width: 300, height: 200 }; };
  sandbox.api.size(short.fig, short.img, short.stage);
  assert.equal(short.fig.style.width, '148px', 'a short stage fits the card');
  assert.equal(short.fig.style.height, '200px', 'the stage height is the limit');

  const shortNote = make(30);
  shortNote.stage.getBoundingClientRect = function () { return { width: 300, height: 200 }; };
  sandbox.api.size(shortNote.fig, shortNote.img, shortNote.stage);
  assert.equal(shortNote.fig.style.width, '120px', 'the note reserve applies when it binds');
  assert.equal(shortNote.fig.style.height, '162px', 'the note reserve lowers the short card');

  const legacy = { style: {}, parentNode: { querySelector: function () { return null; } }, isConnected: true };
  const legacyImg = { naturalWidth: 176, naturalHeight: 230, complete: true };
  const legacyStage = { getBoundingClientRect: function () { return { width: 433, height: 541 }; } };
  sandbox.api.size(legacy, legacyImg, legacyStage);
  assert.equal(legacy.style.width, '356px', 'a small 176x230 capture scales to the 465px reference with its aspect');
  assert.equal(legacy.style.height, '465px', 'a small capture is enlarged to the 465px reference');

  const large = { style: {}, parentNode: { querySelector: function () { return null; } }, isConnected: true };
  const largeImg = { naturalWidth: 480, naturalHeight: 600, complete: true };
  sandbox.api.size(large, largeImg, legacyStage);
  assert.equal(large.style.width, '433px', 'a 480x600 capture is contained by the stage');
  assert.equal(large.style.height, '541px', 'the stage height wins over the natural height');

  const framed = { style: {}, parentNode: { querySelector: function () { return null; } }, isConnected: true };
  const framedImg = { naturalWidth: 289, naturalHeight: 317, complete: true };
  const framedStage = { getBoundingClientRect: function () { return { width: 504, height: 630 }; } };
  sandbox.api.size(framed, framedImg, framedStage, {});
  assert.equal(framed.style.width, '424px', 'a 289x317 card scales to the 465px reference with its aspect');
  assert.equal(framed.style.height, '465px', 'the saved card uses the 465px reference height');

  const at290 = { style: {}, parentNode: { querySelector: function () { return null; } }, isConnected: true };
  const img290 = { naturalWidth: 290, naturalHeight: 363, complete: true };
  sandbox.api.size(at290, img290, framedStage, {});
  assert.equal(at290.style.width, '371px', 'a 290x363 capture scales to the 465px reference with its aspect');
  assert.equal(at290.style.height, '465px', 'a 290x363 capture uses the 465px reference height');

  const at372 = { style: {}, parentNode: { querySelector: function () { return null; } }, isConnected: true };
  const img372 = { naturalWidth: 372, naturalHeight: 465, complete: true };
  sandbox.api.size(at372, img372, framedStage, {});
  assert.equal(at372.style.width, '372px', 'a 372x465 capture shows 372px wide');
  assert.equal(at372.style.height, '465px', 'a 372x465 capture shows 465px tall');

  const landscape = { style: {}, parentNode: { querySelector: function () { return null; } }, isConnected: true };
  const landscapeImg = { naturalWidth: 480, naturalHeight: 433, complete: true };
  sandbox.api.size(landscape, landscapeImg, framedStage, {});
  assert.equal(landscape.style.width, '504px', 'a wide 480x433 capture is bounded by the stage width');
  assert.equal(landscape.style.height, '455px', 'a wide capture keeps its aspect under the 465px reference');

  const bigFrame = { style: {}, parentNode: { querySelector: function () { return null; } }, isConnected: true };
  const bigImg = { naturalWidth: 480, naturalHeight: 600, complete: true };
  sandbox.api.size(bigFrame, bigImg, framedStage, {});
  assert.equal(bigFrame.style.width, '480px', 'a larger card keeps its natural width');
  assert.equal(bigFrame.style.height, '600px', 'a larger card keeps its natural height');

  sandbox.api.size(plain.fig, plain.img, plain.stage);
  plain.stage.getBoundingClientRect = function () { return { width: 300, height: 406 }; };
  sandbox.api.refit();
  assert.equal(plain.fig.style.width, '300px', 'a resize refits the card');
  assert.equal(plain.fig.style.height, '406px', 'a resize uses the new stage height');

  const missing = { style: {}, isConnected: true };
  const missingStage = { getBoundingClientRect: function () { return { width: 497.3, height: 621.6 }; } };
  sandbox.api.sizeMissing(missing, missingStage);
  assert.equal(missing.style.width, '372px', 'the placeholder uses the 4:5 reference width');
  assert.equal(missing.style.height, '465px', 'the placeholder uses the 465px reference height');
  missingStage.getBoundingClientRect = function () { return { width: 300, height: 200 }; };
  sandbox.api.refit();
  assert.equal(missing.style.width, '160px', 'a short stage scales the placeholder down');
  assert.equal(missing.style.height, '200px', 'the short stage height limits the placeholder');
});

test('the audited Secret sizes stay native; a tall card is contained', () => {
  const fit = section('function trophyCardFit(', 'function sizeTrophyShot(');
  const sandbox = { Math };
  vm.runInNewContext('var TROPHY_CARD_REF_H = 465;\n' + fit + '\nthis.api = { fit: trophyCardFit };', sandbox);
  const stageW = 533.392;
  const stageH = 666.74;
  for (const [w, h] of [[203, 254], [208, 260], [258, 322], [289, 317], [290, 363], [372, 465], [376, 470]]) {
    const got = sandbox.api.fit(stageW, stageH, w, h, Math.min(h, stageH));
    assert.equal(got.w, w, `a ${w}x${h} saved card keeps its native width`);
    assert.equal(got.h, h, `a ${w}x${h} saved card keeps its native height`);
    assert.equal(got.scale, 1, `a ${w}x${h} saved card is not enlarged`);
  }
  const tall = sandbox.api.fit(stageW, stageH, 430, 703, 666.74);
  assert.ok(tall.scale < 1, 'a card taller than the stage is scaled down');
  assert.equal(tall.w, 408, 'the tall card keeps its aspect');
  assert.equal(tall.h, 667, 'the tall card is contained by the stage height');
  const shortStage = sandbox.api.fit(300, 200, 290, 363, 200);
  assert.ok(shortStage.scale < 1, 'a short stage scales a native card down');
  assert.equal(shortStage.w, 160, 'the short stage keeps the card aspect');
  assert.equal(shortStage.h, 200, 'the short stage height is the limit');
});

test('trophyCardFit keeps equal margins, uses the 465px reference and contains taller cards', () => {
  const fit = section('function trophyCardFit(', 'function sizeTrophyShot(');
  const sandbox = { Math };
  vm.runInNewContext('var TROPHY_CARD_REF_H = 465;\n' + fit + '\nthis.api = { fit: trophyCardFit };', sandbox);

  const full = sandbox.api.fit(504, 630, 372, 465, 465);
  assert.equal(full.w, 372, 'the reference card keeps its width');
  assert.equal(full.h, 465, 'the reference card uses 465px');
  assert.equal(full.left, full.right, 'the card has equal side margins');
  assert.equal(full.top, full.bottom, 'the card has equal top and bottom margins');
  assert.equal(full.top, (630 - 465) / 2, 'the vertical margin is the stage balance');

  const small = sandbox.api.fit(504, 630, 176, 230, 465);
  assert.equal(small.w, 356, 'a small capture scales to the 465px reference with its aspect');
  assert.equal(small.h, 465, 'a small capture uses the 465px reference height');
  assert.ok(Math.abs(small.scale - 465 / 230) < 1e-9, 'a small capture is enlarged to the reference height');
  assert.equal(small.left, small.right, 'the enlarged card keeps equal side margins');
  assert.equal(small.top, small.bottom, 'the enlarged card keeps equal vertical margins');

  const large = sandbox.api.fit(504, 630, 480, 600, 600);
  assert.equal(large.w, 480, 'a larger card keeps its natural width');
  assert.equal(large.h, 600, 'a larger card keeps its natural height');

  const short = sandbox.api.fit(300, 406, 400, 500, 500);
  assert.equal(short.w, 300, 'a short stage contains the width');
  assert.equal(short.h, 375, 'a short stage contains the height');
  assert.equal(short.top, short.bottom, 'the contained card stays centred');
});
