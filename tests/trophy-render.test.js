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

function captureSource(W, H, base, fishRight) {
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
  paint(base.x, base.y, base.w, base.h, [18, 18, 18, 255]);
  paint(base.x + 5, base.y + 5, base.w - 10, base.h - 10, [249, 238, 208, 255]);
  paint(base.x + 30, base.y + 35, Math.max(0, fishRight - (base.x + 30)), 20, [190, 120, 80, 255]);
  return d;
}

function runCaptureFixture(fixture) {
  const source = captureSource(fixture.W, fixture.H, fixture.base, fixture.fishRight);
  const reads = [];
  const edgeChecks = [];
  const encoded = [];
  const sandbox = {
    F: { lastCardRect: fixture.base },
    document: { createElement: () => fakeCaptureCanvas(encoded) },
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
  });
  assert.ok(result, 'captureCardBlob calls back');
  return Object.assign(result, { reads, edgeChecks, encoded });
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

test('the card rectangle is recovered from current and legacy capture metadata', () => {
  const sandbox = {};
  vm.runInNewContext(
    section('function clampTrophyCardRect(', 'function paintTrophyThumb(') +
      '\nthis.api = { trophyCardRect };',
    sandbox
  );
  const legacy = {
    source: { x: 100, y: 60, w: 100, h: 125 },
    box: { x: 0, y: 0, w: 400, h: 500 },
    crop: { x: 0, y: 0, w: 400, h: 500 },
    output: { w: 400, h: 500 },
  };
  assert.deepEqual(Object.assign({}, sandbox.api.trophyCardRect({ captureMeta: legacy })),
    { fx: 0.25, fy: 0.12, fw: 0.25, fh: 0.25 }, 'legacy metadata maps the card into the PNG');
  const stored = sandbox.api.trophyCardRect({ captureMeta: { cardRect: { fx: 0.1, fy: 0.2, fw: 0.4, fh: 0.5 } } });
  assert.ok(stored && Math.abs(stored.fx - 0.1) < 1e-9 && Math.abs(stored.fy - 0.2) < 1e-9 &&
    Math.abs(stored.fw - 0.4) < 1e-9 && Math.abs(stored.fh - 0.5) < 1e-9,
    'new records use the stored card rectangle');
  const shifted = {
    source: { x: 120, y: 80, w: 180, h: 203 },
    box: { x: 100, y: 60, w: 480, h: 480 },
    crop: { x: 10, y: 8, w: 460, h: 464 },
    output: { w: 460, h: 464 },
  };
  const moved = sandbox.api.trophyCardRect({ captureMeta: shifted });
  assert.ok(moved && Math.abs(moved.fx - 10 / 460) < 1e-9 && Math.abs(moved.fy - 12 / 464) < 1e-9 &&
    Math.abs(moved.fw - 180 / 460) < 1e-9 && Math.abs(moved.fh - 203 / 464) < 1e-9,
    'a nonzero box and crop are subtracted before the fractions are taken');
  assert.equal(sandbox.api.trophyCardRect({ captureMeta: { cardRect: { fx: 0, fy: 0, fw: 0.01, fh: 0.9 } } }), null,
    'a useless sliver is refused');
  assert.equal(sandbox.api.trophyCardRect({ captureMeta: null }), null, 'an old record without metadata keeps the contain fallback');
});

test('a saved wide-art card paints the card frame in the list, not the whole fish', () => {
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
    section('function clampTrophyCardRect(', 'async function renderTrophyPop(') +
      '\nthis.api = { paintTrophyThumb };',
    sandbox
  );

  const thumb = fakeElement('div');
  const item = fakeElement('button');
  sandbox.api.paintTrophyThumb(thumb, item, rec);

  assert.equal(spriteCalls, 0, 'a saved card is the trophy image, not the species icon');
  assert.equal(thumb.children.length, 1);
  assert.equal(thumb.children[0].className, 'trophy-card-frame');
  const img = thumb.children[0].children[0];
  assert.equal(img.className, 'trophy-img trophy-card-img');
  assert.equal(img.style.position, 'absolute');
  assert.ok(parseFloat(img.style.width) > 100, 'the image is scaled up so the card fills the frame');
  assert.ok(parseFloat(img.style.left) < 0, 'the oversized art is shifted out of view');
  assert.equal(sandbox.trophyUrls.length, 1);
});

test('a normal portrait card fits the thumbnail without cropping its bottom', () => {
  const meta = {
    source: { x: 0, y: 0, w: 300, h: 420 },
    box: { x: 0, y: 0, w: 300, h: 420 },
    crop: { x: 0, y: 0, w: 300, h: 420 },
    output: { w: 300, h: 420 },
  };
  const rec = savedCardRecord(meta);
  const sandbox = {
    document: fakeDocument(),
    URL: { createObjectURL() { return 'blob:normal'; }, revokeObjectURL() {} },
    el,
    trophyUrls: [],
    trophyPopOpen: true,
    resolveTrophySprite: async () => null,
    trophyMissingThumb: () => {},
  };
  vm.runInNewContext(
    section('function clampTrophyCardRect(', 'async function renderTrophyPop(') +
      '\nthis.api = { paintTrophyThumb };',
    sandbox
  );
  const thumb = fakeElement('div');
  const item = fakeElement('button');
  sandbox.api.paintTrophyThumb(thumb, item, rec);
  const frame = thumb.children[0];
  const w = parseFloat(frame.style.width);
  const h = parseFloat(frame.style.height);
  assert.ok(Math.abs(w / h - 300 / 420) < 0.01, 'the frame follows the card aspect');
  assert.ok(h <= 52.01 && w <= 46.01, 'the frame fits inside the 46x52 thumbnail');
  assert.ok(w < 46, 'a portrait card is letterboxed, not stretched across the full width');
  assert.equal(frame.children[0].style.top, '0%', 'a card that fills its PNG starts at the top');
});

test('a saved wide-art card keeps its standard card height in the viewer', () => {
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
  stage.clientWidth = 256;
  vm.runInNewContext(
    section('function clampTrophyCardRect(', 'function paintTrophyThumb(') +
      section('function trophyLightboxStageCurrent(', 'function renderTrophyLightbox(') +
      '\nthis.api = { paintTrophyLightboxArt };',
    sandbox
  );

  sandbox.api.paintTrophyLightboxArt(rec, stage, 1, '', '');
  const frame = stage.children[0];
  const img = frame.children[0];
  assert.equal(frame.style.width, '256.00px', 'the card fills the measured stage width');
  assert.ok(Math.abs(parseFloat(frame.style.height) - 256 * 203 / 180) < 0.01,
    'the card height follows its own aspect, not the PNG fit');
  assert.equal(stage.children.length, 1, 'the viewer shows one image');
  assert.equal(frame.className, 'trophy-lb-cardframe', 'the viewer sizes a card frame, not the whole PNG');
  assert.ok(parseFloat(frame.style.height) > 0, 'the card frame has a standard height');
  assert.equal(img.className, 'trophy-lb-img trophy-card-img', 'the full saved PNG is the image');
  assert.equal(img.style.position, 'absolute', 'the PNG is positioned inside the card frame');
  assert.ok(parseFloat(img.style.width) > 100, 'the PNG is larger than the card, so its art can overflow');
  assert.ok(img.style.top, 'the image is offset so the card rectangle fills the frame');
  assert.equal(sandbox.trophyLightboxUrl, 'blob:lightbox');
});

test('a detected card rect wins over a stale source aspect in the thumbnail', () => {
  const meta = {
    source: { x: 0, y: 0, w: 347, h: 421 },
    box: { x: 0, y: 0, w: 448, h: 524 },
    crop: { x: 0, y: 0, w: 448, h: 524 },
    output: { w: 448, h: 524 },
    cardRect: { fx: 51 / 448, fy: 118 / 524, fw: 346 / 448, fh: 385 / 524 },
    cardRectFromImage: true,
    cardRectPad: 8,
  };
  const rec = savedCardRecord(meta);
  const sandbox = {
    document: fakeDocument(),
    URL: { createObjectURL() { return 'blob:walrus'; }, revokeObjectURL() {} },
    el,
    trophyUrls: [],
    trophyPopOpen: true,
    resolveTrophySprite: async () => null,
    trophyMissingThumb: () => {},
  };
  vm.runInNewContext(
    section('function clampTrophyCardRect(', 'async function renderTrophyPop(') +
      '\nthis.api = { paintTrophyThumb };',
    sandbox
  );
  const thumb = fakeElement('div');
  const item = fakeElement('button');
  sandbox.api.paintTrophyThumb(thumb, item, rec);
  const frame = thumb.children[0];
  const expectedAspect = 346 / 385;
  assert.ok(Math.abs(parseFloat(frame.style.width) / parseFloat(frame.style.height) - expectedAspect) < 0.01,
    'the thumbnail uses the detected card pixel aspect, not the stale source aspect');
  const img = frame.children[0];
  assert.ok(Math.abs(parseFloat(img.style.top) - (-(meta.cardRect.fy / meta.cardRect.fh) * 100)) < 1e-9,
    'the thumbnail image top is positioned by the card rect');
});

test('a narrow viewport keeps the standard card height while the capture overflows', () => {
  const meta = {
    source: { x: 0, y: 0, w: 300, h: 420 },
    box: { x: 0, y: 0, w: 300, h: 420 },
    crop: { x: 0, y: 0, w: 300, h: 420 },
    output: { w: 300, h: 420 },
    cardRect: { fx: 0.2, fy: 0.2, fw: 0.5, fh: 0.5 },
  };
  const rec = savedCardRecord(meta);
  const stage = fakeElement('div');
  const sandbox = {
    document: fakeDocument(),
    URL: { createObjectURL() { return 'blob:narrow'; }, revokeObjectURL() {} },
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
  stage.clientWidth = 256;
  vm.runInNewContext(
    section('function clampTrophyCardRect(', 'function paintTrophyThumb(') +
      section('function trophyLightboxStageCurrent(', 'function renderTrophyLightbox(') +
      '\nthis.api = { paintTrophyLightboxArt };',
    sandbox
  );
  sandbox.api.paintTrophyLightboxArt(rec, stage, 1, '', '');
  const frame = stage.children[0];
  const img = frame.children[0];
  assert.equal(frame.className, 'trophy-lb-cardframe', 'the narrow viewer sizes the card, not the PNG');
  assert.equal(frame.style.width, '256.00px', 'the narrow viewer uses the full stage width');
  assert.ok(Math.abs(parseFloat(frame.style.height) - 256 * 1.4) < 0.01,
    'the narrow viewer keeps the standard card height');
  assert.equal(img.className, 'trophy-lb-img trophy-card-img', 'the PNG overflows the card');
  assert.ok(Math.abs(parseFloat(img.style.width) - 200) < 0.01,
    'the full PNG is wider than the card and is not shrunk to fit');
});

test('a metadata-less card gains a standard-height frame after the backfill', () => {
  const meta = T.cardRectBackfillResult(null,
    { fx: .2, fy: .2, fw: .5, fh: .5 }, 789, 8, { w: 300, h: 420 });
  const rec = savedCardRecord(meta);
  const stage = fakeElement('div');
  stage.clientWidth = 256;
  const sandbox = {
    document: fakeDocument(),
    URL: { createObjectURL() { return 'blob:backfilled'; }, revokeObjectURL() {} },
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
    section('function clampTrophyCardRect(', 'function paintTrophyThumb(') +
      section('function trophyLightboxStageCurrent(', 'function renderTrophyLightbox(') +
      '\nthis.api = { paintTrophyLightboxArt };',
    sandbox
  );
  sandbox.api.paintTrophyLightboxArt(rec, stage, 1, '', '');
  const frame = stage.children[0];
  const img = frame.children[0];
  assert.equal(frame.className, 'trophy-lb-cardframe', 'the backfilled record now gets a card frame');
  assert.equal(frame.style.width, '256.00px');
  assert.ok(Math.abs(parseFloat(frame.style.height) - 358.4) < 0.01,
    'the card keeps its standard height');
  assert.ok(Math.abs(parseFloat(img.style.width) - 200) < 0.01,
    'the full saved PNG still overflows the card');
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
    section('function clampTrophyCardRect(', 'async function renderTrophyPop(') +
      '\nthis.api = { paintTrophyThumb };',
    listSandbox
  );
  listSandbox.api.paintTrophyThumb(thumb, item, rec);
  await flush();
  assert.equal(thumb.children[0].className, 'trophy-img trophy-sprite');
  assert.equal(thumb.children[0].src, sprite);
  assert.equal(item.title, 'No card screenshot saved; showing species art instead.');
  assert.equal(missing.length, 0);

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
    section('function clampTrophyCardRect(', 'function paintTrophyThumb(') +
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
    section('function clampTrophyCardRect(', 'async function renderTrophyPop(') +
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
    section('function clampTrophyCardRect(', 'function paintTrophyThumb(') +
      section('function trophyLightboxStageCurrent(', 'function renderTrophyLightbox(') +
      '\nthis.api = { paintTrophyLightboxArt, trophyCardRect };',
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
    { clipped: true, source: { w: 100, h: 80 }, crop: { x: 1 }, output: { w: 90, h: 70 }, extra: 2, cardRect: { fx: 0.1, fy: 0.2, fw: 0.3, fh: 0.4 } }
  );
  assert.equal(saved.length, 1, 'the clipped record is saved');
  assert.equal(saved[0].blob, null, 'the cut PNG is not stored');
  assert.equal(saved[0].captureClipped, true);
  assert.equal(saved[0].captureError, 'edge-clipped');
  assert.equal(saved[0].captureMeta.clipped, true);
  assert.equal(saved[0].captureMeta.source.w, 100, 'capture diagnostics survive');
  assert.equal(saved[0].captureMeta.cardRect.fx, 0.1, 'the card rectangle survives the save');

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
    groupTrophyRows: (rows) => [{ key: 'megalodon', records: rows.slice(), count: 1, rec }],
    trophyEmptyText: () => '',
    eventLedgerCounts: () => ({}),
    revokeTrophyUrls: () => {},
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
  assert.ok(retry.meta.cardRect && retry.meta.cardRect.fw > 0 && retry.meta.cardRect.fh > 0, 'the card rectangle is recorded for card-first display');
  assert.ok(retry.meta.cardRect.fx >= 0 && retry.meta.cardRect.fy >= 0 &&
    retry.meta.cardRect.fx + retry.meta.cardRect.fw <= 1 &&
    retry.meta.cardRect.fy + retry.meta.cardRect.fh <= 1, 'the card rectangle stays inside the saved PNG');
  // The viewer reads the exact object the capture writes; this is the seam that used to be tested
  // only by two separate VM slices.
  const viewerSandbox = {};
  vm.runInNewContext(
    section('function clampTrophyCardRect(', 'function paintTrophyThumb(') + '\nthis.api = { trophyCardRect };',
    viewerSandbox
  );
  const viewed = viewerSandbox.api.trophyCardRect({ captureMeta: retry.meta });
  assert.ok(viewed && Math.abs(viewed.fx - retry.meta.cardRect.fx) < 1e-9 &&
    Math.abs(viewed.fy - retry.meta.cardRect.fy) < 1e-9 &&
    Math.abs(viewed.fw - retry.meta.cardRect.fw) < 1e-9 &&
    Math.abs(viewed.fh - retry.meta.cardRect.fh) < 1e-9,
    'the capture metadata is directly usable by the viewer');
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

  const clipped = runCaptureFixture({
    W: 250,
    H: 200,
    base: { x: 75, y: 50, w: 100, h: 100 },
    fishRight: 250,
  });
  assert.equal(clipped.meta.clipped, true, 'art at the canvas edge cannot be silently accepted');
  assert.equal(clipped.meta.extra, 0.65, 'the bounded ladder ends at its final growth step');
  assert.equal(clipped.meta.scrubbed, true, 'even a clipped capture reports the scrub it ran');
  assert.deepEqual(clipped.meta.box, { x: 0, y: 0, w: 250, h: 200 }, 'the final retry is the clamped full canvas');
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
    section('function clampTrophyCardRect(', 'async function renderTrophyPop(') +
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
    section('function clampTrophyCardRect(', 'function paintTrophyThumb(') +
      section('function trophyLightboxStageCurrent(', 'function renderTrophyLightbox(') +
      '\nthis.api = { paintTrophyLightboxArt, trophyCardRect };',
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
