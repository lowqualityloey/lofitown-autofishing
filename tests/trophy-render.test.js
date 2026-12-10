'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'panel.js'), 'utf8');
const autofishSrc = fs.readFileSync(path.join(__dirname, '..', 'autofish.js'), 'utf8');
const T = require('../src/timing.js');

function section(startMarker, endMarker) {
  const start = src.indexOf(startMarker);
  const end = src.indexOf(endMarker, start + 1);
  assert.ok(start >= 0 && end > start, 'the trophy render section has stable sentinels');
  return src.slice(start, end);
}

function captureSection() {
  const start = autofishSrc.indexOf('function captureCardBlob(');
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
    contains() { return true; },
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
    section('function trophyLightboxStageCurrent(', 'function renderTrophyLightbox(') +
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

test('a missing non-clipped capture shows species art in both list and lightbox', async () => {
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
  assert.equal(thumb.children[0].className, 'trophy-img trophy-sprite');
  assert.equal(thumb.children[0].src, sprite);
  assert.equal(item.title, 'No card screenshot saved; showing species art instead.');
  assert.deepEqual(missing, ['No card screenshot saved'], 'the placeholder paints first, then species art replaces it');

  const stage = fakeElement('div');
  const lightboxSandbox = {
    document: fakeDocument(),
    el,
    trophyLightboxRenderSeq: 1,
    trophyLightboxOpen: true,
    trophyLightboxUrl: null,
    ui: { trophyLbStage: stage },
    resolveTrophySprite: async () => sprite,
    trophyMissingNode: (row, note) => { const node = fakeElement('div'); node.textContent = note; return node; },
    trophyLightboxImageCurrent: () => false,
    revokeLightboxUrl() {},
  };
  vm.runInNewContext(
    section('function paintTrophyThumb(', 'async function renderTrophyPop(') +
      section('function trophyLightboxStageCurrent(', 'function renderTrophyLightbox(') +
      '\nthis.api = { paintTrophyLightboxArt };',
    lightboxSandbox
  );
  lightboxSandbox.api.paintTrophyLightboxArt(rec, stage, 1, '', '');
  await flush();
  assert.equal(stage.children[0].className, 'trophy-lb-fallback');
  assert.equal(stage.children[0].children[0].className, 'trophy-lb-img trophy-sprite');
  assert.equal(stage.children[0].children[0].src, sprite);
  assert.equal(stage.children[0].children[1].textContent, 'No card screenshot saved; showing species art instead.');
});

test('Billy Bass animates only in the lightbox, from the 29-frame strip', async () => {
  const rec = {
    id: 'billy-1', at: 1_800_000_000_000, profile: 'default',
    species: 'Billy Bass', rarity: 'Uncommon',
    weight: '1.2kg', value: '$40', blob: null, captureClipped: false,
    captureError: 'inner-not-settled',
  };
  const stage = fakeElement('div');
  let staticCalls = 0;
  const sandbox = {
    document: fakeDocument(),
    el,
    trophyLightboxRenderSeq: 1,
    trophyLightboxOpen: true,
    trophyLightboxUrl: null,
    ui: { trophyLbStage: stage },
    resolveTrophySprite: async () => { staticCalls++; return 'data:image/png;base64,c3RpbGw='; },
    resolveTrophySpriteAnimation: async () => ({
      url: 'data:image/png;base64,c3RyaXA=',
      count: 29,
      w: 1450,
      h: 28,
      frameW: 50,
      frameH: 28,
    }),
    trophyMissingNode: () => { throw new Error('a Billy strip must not fall back to the placeholder'); },
    trophyLightboxImageCurrent: () => false,
    revokeLightboxUrl() {},
  };
  vm.runInNewContext(
    section('function trophyLightboxStageCurrent(', 'function renderTrophyLightbox(') +
      '\nthis.api = { paintTrophyLightboxArt };',
    sandbox
  );
  sandbox.api.paintTrophyLightboxArt(rec, stage, 1, '', '');
  await flush();
  assert.equal(stage.children.length, 1);
  const wrap = stage.children[0];
  assert.equal(wrap.className, 'trophy-lb-fallback');
  const billy = wrap.children[0];
  assert.equal(billy.className, 'trophy-lb-billy', 'the animated strip replaces the still image');
  assert.equal(billy.role, 'img', 'the strip keeps an image role');
  assert.equal(billy['aria-label'], 'Billy Bass species art');
  assert.equal(billy.style.backgroundImage, 'url("data:image/png;base64,c3RyaXA=")');
  assert.equal(billy.style.backgroundSize, '2900% 100%', 'all 29 frames are packed into one strip');
  assert.equal(billy.style['aspect-ratio'], '50 / 28', 'the box uses one frame aspect, not the whole 1450px strip');
  assert.equal(billy.style['--billy-frames'], '29');
  assert.equal(wrap.children[1].textContent, 'No card screenshot saved; showing species art instead.');
  assert.equal(staticCalls, 1, 'the still is still resolved for records that have no strip');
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

test('a blob-less clipped record paints lightbox species art with species alt text', async () => {
  const rec = clippedRecord();
  const stage = fakeElement('div');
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
    trophyLightboxRenderSeq: 1,
    trophyLightboxOpen: true,
    trophyLightboxUrl: null,
    ui: { trophyLbStage: stage },
    resolveTrophySprite: async (row) => {
      resolvedWith = row;
      return 'data:image/png;base64,c3BlY2llcw==';
    },
    trophyMissingNode: (row, note) => {
      missing.push({ row, note });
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
      section('function trophyLightboxStageCurrent(', 'function renderTrophyLightbox(') +
      '\nthis.api = { paintTrophyLightboxArt };',
    sandbox
  );

  sandbox.api.paintTrophyLightboxArt(rec, stage, 1, '', '');
  await flush();

  assert.equal(urlCalls.length, 0, 'the lightbox must not create a blob URL for a clipped record');
  assert.equal(resolvedWith, rec);
  assert.equal(stage.children.length, 1);
  const wrap = stage.children[0];
  assert.equal(wrap.className, 'trophy-lb-fallback');
  assert.equal(wrap.children[0].className, 'trophy-lb-img trophy-sprite');
  assert.equal(wrap.children[0].src, 'data:image/png;base64,c3BlY2llcw==');
  assert.equal(wrap.children[0].alt, 'Megalodon species art');
  assert.equal(wrap.children[1].className, 'trophy-lb-clipped-note');
  assert.equal(wrap.children[1].textContent, 'Card capture reached the screen edge; showing species art instead.');
  assert.equal(missing.length, 0);

  wrap.children[0].onerror();
  assert.equal(missing.length, 1, 'a broken lightbox sprite falls back to the shared placeholder');
  assert.equal(missing[0].note, 'Card art was clipped; species art unavailable.');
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
    section('async function saveTrophyCard(', 'async function listTrophyCards(') +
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
    trophyFilterCounts: () => ({ all: 1, Epic: 0, Legendary: 0, Secret: 1, event: 0, variant: 0 }),
    trophyRetention: () => ({ total: 1, missing: 0, kept: 0, cap: 40, slots: 39, oldestAt: rec.at, nextExpiryAt: null, evictAt: null }),
    trophyRetentionText: () => '1/40 saved',
    needsTrophyClean: () => false,
    matchesTrophyFilter: () => true,
    sortTrophyRows: (rows) => rows.slice(),
    TROPHY_CAP: 40,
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
  };
  vm.runInNewContext(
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
    section('function needsTrophyClean(', 'async function cleanSavedTrophies(') +
      '\nthis.api = { needsTrophyClean };',
    cleanSandbox
  );
  assert.equal(cleanSandbox.api.needsTrophyClean(clippedRecord()), false);
  assert.equal(cleanSandbox.api.needsTrophyClean({ blob: {} }), true);
  assert.equal(cleanSandbox.api.needsTrophyClean({ blob: {}, captureClean: { scrimPixels: 0 } }), false, 'a capture-time scrub is not legacy work');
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
  assert.equal('cardRect' in retry.meta, false, 'the capture no longer records a card rect for the reverted display');
  assert.ok(retry.meta.output && retry.meta.output.w > 0 && retry.meta.output.h > 0,
    'the capture still records the saved PNG dimensions');
  assert.deepEqual(retry.reads[0], { x: 120, y: 70, w: 60, h: 60 }, 'the settle probe runs first');
  assert.deepEqual(retry.reads[1], { x: 70, y: 14, w: 160, h: 162 }, 'the default padded box starts the attempt');
  assert.deepEqual(retry.reads[2], { x: 50, y: 0, w: 200, h: 196 }, 'the second read adds bounded headroom');
  assert.equal(retry.reads.length, 3, 'the fitting fish needed one retry, not an unbounded loop');
  assert.equal(retry.edgeChecks.length, 2);
  assert.equal(retry.edgeChecks[0].clipped, true, 'the first scrim-stripped crop touches its boundary');
  assert.equal(retry.edgeChecks[1].clipped, false, 'the retried crop has transparent margin');
  assert.ok(retry.meta.box.w > retry.reads[1].w, 'the selected box is wider than the default crop');
  assert.ok(retry.meta.box.h > retry.reads[1].h, 'the selected box is taller than the default crop');
  assert.ok(retry.meta.box.x >= 0 && retry.meta.box.y >= 0 &&
    retry.meta.box.x + retry.meta.box.w <= 300 && retry.meta.box.y + retry.meta.box.h <= 200,
    'the retried box stays clamped to the canvas');

  const trimmed = runCaptureFixture({
    W: 250,
    H: 200,
    base: { x: 75, y: 50, w: 100, h: 100 },
    fishRight: 250,
  });
  assert.equal(trimmed.meta.clipped, false, 'the card frame is complete even when the art is not');
  assert.equal(trimmed.meta.artClipped, true, 'only art outside the frame was cut');
  assert.ok(trimmed.blob && trimmed.blob.size > 0, 'the complete card frame is saved as a PNG');
  assert.equal(trimmed.reads.length, 6, 'the ladder plus the frame-only retry');
  assert.equal(trimmed.edgeChecks.length, 4, 'the frame retry is accepted by its on-screen frame rect, not another edge test');

  const clipped = runCaptureFixture({
    W: 250,
    H: 200,
    base: { x: 0, y: 50, w: 100, h: 100 },
    fishRight: 250,
  });
  assert.equal(clipped.meta.clipped, true, 'a card frame at the canvas edge cannot be accepted');
  assert.equal(clipped.meta.extra, 0.65, 'the bounded ladder ends at its final growth step');
  assert.equal(clipped.meta.scrubbed, true, 'even a clipped capture reports the scrub it ran');
  assert.deepEqual(clipped.meta.box, { x: 0, y: 0, w: 195, h: 200 }, 'the final retry is the widest box that growth can reach');
  assert.equal(clipped.reads.length, 5, 'one settle probe plus the four bounded capture reads');
  assert.equal(clipped.edgeChecks.length, 4);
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
    section('async function saveTrophyCard(', 'async function listTrophyCards(') +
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
  assert.equal(trimRec.blob, trimmed.blob, 'the complete card frame keeps its PNG');
  assert.equal(trimRec.captureClipped, false, 'a complete frame is not a clipped record');
  assert.equal(trimRec.captureArtClipped, true, 'the art-only loss has its own state');
  assert.equal(trimRec.captureError, null, 'art beyond the frame is a note, not an error');
  assert.equal(trimRec.captureMeta.artClipped, true);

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
      section('function trophyLightboxStageCurrent(', 'function renderTrophyLightbox(') +
      '\nthis.api = { paintTrophyLightboxArt };',
    lightboxSandbox
  );
  assert.doesNotThrow(() => lightboxSandbox.api.paintTrophyLightboxArt(rec, stage, 1, '', ''));
  await flush();
  assert.equal(lightboxUrlCalls.length, 0, 'the lightbox does not create a blob URL for the clipped record');
  assert.equal(lightboxResolvedWith, rec);
  assert.equal(stage.children.length, 1);
  const wrap = stage.children[0];
  assert.equal(wrap.className, 'trophy-lb-fallback');
  assert.equal(wrap.children[0].className, 'trophy-lb-img trophy-sprite');
  assert.equal(wrap.children[0].src, 'data:image/png;base64,c3BlY2llcw==');
  assert.equal(wrap.children[0].alt, 'Megalodon species art');
  assert.equal(wrap.children[1].textContent, 'Card capture reached the screen edge; showing species art instead.');
  assert.equal(lightboxMissing.length, 0);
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
    section('async function saveTrophyCard(', 'async function listTrophyCards(') +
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
    section('function trophyLightboxStageCurrent(', 'function renderTrophyLightbox(') +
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
  const sandbox = { el, TIER_COLORS: { Legendary: '#ffb020' } };
  vm.runInNewContext(
    section('function buildTrophyBadges(', 'function trophyLightboxStageCurrent(') +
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

test('a small saved card is fitted to the 4:5 stage, and an art-trimmed card shows a note', () => {
  assert.match(src, /\.trophy-lb-figure\{position:relative;display:block;flex:0 1 auto;max-width:100%;max-height:100%;min-height:0\}/, 'the fitted figure owns the image box');
  assert.match(src, /\.trophy-lb-figure \.trophy-lb-img\{display:block;width:100%;height:100%/, 'the image fills the fitted figure');
  assert.match(src, /\.trophy-lb-stage\{[^}]*aspect-ratio:4\/5/, 'the stage is still 4:5');
  const scale = Math.min(433 / 289, 541 / 317);
  assert.equal(Number(scale.toFixed(2)), 1.5, 'a 289x317 card in a 433x541 stage is upscaled 1.5x, like a 4:5 card');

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
    section('function trophyLightboxStageCurrent(', 'function renderTrophyLightbox(') +
      '\nthis.api = { paintTrophyLightboxArt };',
    sandbox
  );
  sandbox.api.paintTrophyLightboxArt(rec, stage, 1, '', '');
  const shot = stage.children[0];
  const fig = shot.children[0];
  assert.equal(fig.className, 'trophy-lb-figure');
  assert.equal(fig.children[0].src, 'blob:trimmed', 'the real card frame is shown');
  assert.match(shot.children[1].textContent, /Art beyond the card frame was cropped; the card frame is complete\./);
});

test('the 4:5 fit refits on resize and leaves room for the art-trimmed note', () => {
  assert.match(src, /window\.addEventListener\('resize', refitTrophyShot\)/, 'the open card is refitted on resize');
  const fit = section('function sizeTrophyShot(', 'function matchFrameInCard(');
  const sandbox = { Math };
  vm.runInNewContext('var trophyFit = null;\n' + fit + '\nthis.api = { size: sizeTrophyShot, refit: refitTrophyShot };', sandbox);
  const make = function (noteH) {
    const shot = { querySelector: function () { return noteH ? { offsetHeight: noteH } : null; } };
    const fig = { style: {}, parentNode: shot, isConnected: true };
    const img = { naturalWidth: 400, naturalHeight: 541, complete: true };
    const stage = { getBoundingClientRect: function () { return { width: 400, height: 541 }; } };
    return { fig: fig, img: img, stage: stage };
  };

  const plain = make(0);
  sandbox.api.size(plain.fig, plain.img, plain.stage);
  assert.equal(plain.fig.style.width, '400px', 'a 4:5 card fills the stage width');
  assert.equal(plain.fig.style.height, '541px', 'a 4:5 card fills the stage height');

  const noted = make(30);
  sandbox.api.size(noted.fig, noted.img, noted.stage);
  assert.equal(noted.fig.style.width, '372px', 'the note leaves the card narrower');
  assert.equal(noted.fig.style.height, '503px', 'the note leaves the card shorter');

  sandbox.api.size(plain.fig, plain.img, plain.stage);
  plain.stage.getBoundingClientRect = function () { return { width: 300, height: 406 }; };
  sandbox.api.refit();
  assert.equal(plain.fig.style.width, '300px', 'a resize refits the open card');
  assert.equal(plain.fig.style.height, '406px', 'a resize keeps the 4:5 fit');
});

test('the Billy matcher finds a strong first-frame match and refuses a weak one', () => {
  const box = { Uint8ClampedArray, Math };
  vm.runInNewContext(
    section('function matchFrameInCard(', 'function readBlobPixels(') +
      '\nthis.match = matchFrameInCard;',
    box
  );
  const cw = 120, ch = 150;
  const card = { w: cw, h: ch, d: new Uint8ClampedArray(cw * ch * 4) };
  for (let i = 0; i < cw * ch; i++) {
    card.d[i * 4] = 250; card.d[i * 4 + 1] = 240; card.d[i * 4 + 2] = 220; card.d[i * 4 + 3] = 255;
  }
  const fw = 20, fh = 12;
  const frame = { w: fw, h: fh, d: new Uint8ClampedArray(fw * fh * 4) };
  for (let y = 4; y < 9; y++) {
    for (let x = 5; x < 15; x++) {
      const i = (y * fw + x) * 4;
      frame.d[i] = 180; frame.d[i + 1] = 60; frame.d[i + 2] = 50; frame.d[i + 3] = 255;
    }
  }
  for (let y = 0; y < fh; y++) {
    for (let x = 0; x < fw; x++) {
      const fi = (y * fw + x) * 4;
      if (frame.d[fi + 3] < 128) continue;
      const ci = ((60 + y) * cw + (30 + x)) * 4;
      card.d[ci] = frame.d[fi]; card.d[ci + 1] = frame.d[fi + 1]; card.d[ci + 2] = frame.d[fi + 2]; card.d[ci + 3] = 255;
    }
  }
  const hit = box.match(card, frame, { scales: [1] });
  assert.ok(hit, 'the first frame is found');
  assert.equal(hit.strong, true, 'an exact match is strong');
  assert.equal(hit.x, 30);
  assert.equal(hit.y, 60);

  const blue = { w: cw, h: ch, d: new Uint8ClampedArray(cw * ch * 4) };
  for (let i = 0; i < cw * ch; i++) {
    blue.d[i * 4] = 20; blue.d[i * 4 + 1] = 40; blue.d[i * 4 + 2] = 200; blue.d[i * 4 + 3] = 255;
  }
  const miss = box.match(blue, frame, { scales: [1] });
  assert.equal(miss.strong, false, 'a weak match never gets a blind overlay');
  assert.match(src, /if \(!hit \|\| !hit\.strong\) return;/, 'the overlay refuses a weak match');
});

test('the renderer caps the catch list at 40 rows even when handed 60', async () => {
  const records = Array.from({ length: 60 }, (_, i) => Object.assign(clippedRecord(), {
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
    TROPHY_CAP: 40,
    listTrophyCards: async () => records,
    trophyFilterCounts: () => ({ all: 60, Epic: 0, Legendary: 0, Secret: 60, event: 0, variant: 0 }),
    trophyRetention: () => ({ total: 60, missing: 0, kept: 0, cap: 40, slots: 0, oldestAt: null, nextExpiryAt: null, evictAt: null }),
    trophyRetentionText: () => '60/40 saved',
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
  };
  vm.runInNewContext(
    section('function paintTrophyThumb(', 'async function renderTrophyPop(') +
      section('async function renderTrophyPop(', 'function openTrophyPop(') +
      '\nthis.api = { renderTrophyPop };',
    sandbox
  );
  await sandbox.api.renderTrophyPop();
  await flush();
  assert.equal(list.children.length, 40, '60 input rows render as 40, independent of the store pruner');
});
