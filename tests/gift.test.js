'use strict';
/**
 * Gift-box gate: a white OPEN! bubble is not a cast prompt and not a chair problem.
 *
 * The world half is pixel evidence (saturated purple/cream glyphs in a wide short bubble); the
 * claim half is DOM evidence (a visible gift dialog and an exact Claim control whose text proves a
 * Town Key). Both halves fail closed. The core methods are executed from autofish.js so this suite
 * covers the shipped algorithm, not a second copy of it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const CORE = fs.readFileSync(path.join(__dirname, '..', 'autofish.js'), 'utf8');
const LOOP_SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'loop.js'), 'utf8');
const SESSION = require('../session.js');
const GIFT = require('../src/gift.js');
const VISION = require('../src/vision.js');
const D = require('../src/diagnostics.js');
const LOOP = require('../src/loop.js');

const T0 = 1_800_000_000_000;
const tick = (state, at, over) => SESSION.reduce(state, Object.assign({ type: 'tick', at, visible: true, catches: 0, errors: 0, todayMs: 0 }, over || {}));

/* ---- a minimal DOM with only the parts readGiftDialog uses ------------------------------- */

/** @param {Record<string, any>} [over] */
function style(over) {
  return Object.assign({ display: 'block', visibility: 'visible', opacity: '1', position: 'fixed', zIndex: '50' }, over || {});
}

/**
 * @param {{ text?: string, className?: string, hidden?: boolean, style?: Record<string, any>, ariaLabel?: string }} [o]
 */
function makeEl(o) {
  const cfg = o || {};
  const el = {
    className: cfg.className || '',
    innerText: cfg.text || '',
    textContent: cfg.text || '',
    parentElement: null,
    ownerDocument: null,
    isConnected: true,
    _style: style(cfg.style),
    _hidden: !!cfg.hidden,
    getClientRects() { return this._hidden ? [] : [{}]; },
    getBoundingClientRect() { return { left: 10, top: 20, width: 120, height: 32 }; },
    closest() { return null; },
    querySelectorAll() { return []; },
    getAttribute(name) { return name === 'aria-label' && cfg.ariaLabel ? cfg.ariaLabel : null; },
  };
  return el;
}

/**
 * @param {ReturnType<typeof makeEl>[]} roots
 * @param {ReturnType<typeof makeEl>[]} [buttons]
 */
function makeDoc(roots, buttons) {
  const doc = {
    visibilityState: 'visible',
    documentElement: {},
    defaultView: { getComputedStyle(el) { return el._style || style(); } },
    getElementById() { return null; },
    querySelectorAll(sel) {
      if (sel.indexOf('[role="dialog"]') >= 0) return roots || [];
      if (sel === 'button') return buttons || [];
      return [];
    },
  };
  for (const el of (roots || []).concat(buttons || [])) el.ownerDocument = doc;
  return doc;
}

/** A visible gift dialog: title text plus exact button labels (or an accessible-name-only button). */
function giftDialog(text, labels, over) {
  const root = makeEl({ text: text, className: 'cozy-giftbox-scroll', style: over });
  const buttons = (labels || []).map((label) => (label && typeof label === 'object'
    ? makeEl({ text: label.text || '', ariaLabel: label.ariaLabel })
    : makeEl({ text: label })));
  root.querySelectorAll = (sel) => (sel.indexOf('button') >= 0 ? buttons : []);
  return { doc: makeDoc([root]), root, buttons };
}

/* ---- pure classifier and planner --------------------------------------------------------- */

test('only a wide/short bubble with saturated ink is a gift prompt', () => {
  assert.equal(GIFT.classifyPrompt({ w: 108, h: 50, glyph: true, gdark: 0.18, colored: 0.08 }), 'gift');
  assert.equal(GIFT.classifyPrompt({ w: 70, h: 28, glyph: false, gdark: 0.265, colored: 0 }), 'name-tag');
  assert.equal(GIFT.classifyPrompt({ w: 108, h: 50, glyph: true, gdark: 0.002, colored: 0 }), 'cast');
  assert.equal(GIFT.classifyPrompt({ w: 108, h: 50, glyph: true, gdark: 0.002 }), 'cast', 'a missing colored metric must not guess gift');
  assert.equal(GIFT.classifyPrompt({ w: 360, h: 260, glyph: true, gdark: 0.2, colored: 0.2 }), 'cast', 'a card is not a prompt');
});

test('box art corroborates the prompt, and only a read band may veto it', () => {
  const open = { w: 108, h: 50, glyph: true, gdark: 0.18, colored: 0.08 };
  assert.equal(GIFT.classifyPrompt(open, { ok: true }), 'gift');
  assert.equal(GIFT.classifyPrompt(open, { ok: false }), 'cast', 'a readable band that is not a gift box fails closed');
  assert.equal(GIFT.classifyPrompt(open, null), 'gift', 'an unreadable band is not evidence against the prompt');
  assert.equal(GIFT.classifyPrompt(open, { ok: false }), 'cast');
  assert.equal(GIFT.classifyPrompt({ w: 108, h: 50, glyph: true, gdark: 0.002, colored: 0, artUnreadable: true }, null), 'gift?',
    'a soft prompt whose art read failed is probed, not cast through');
  assert.equal(GIFT.classifyPrompt({ w: 108, h: 50, glyph: true, gdark: 0.002, colored: 0 }, null), 'cast',
    'no read attempt is no gift');
  assert.equal(GIFT.classifyPrompt({ w: 108, h: 50, glyph: true, gdark: 0.18, colored: 0.08, artUnreadable: true }), 'gift',
    'saturated ink is already proof on its own');
  assert.equal(GIFT.classifyPrompt({ w: 70, h: 28, glyph: false, gdark: 0.265, colored: 0 }, { ok: true }), 'name-tag',
    'a name tag is never a gift, even sitting over gift-coloured art');
});

test('the art band is total: no centre, no rect', () => {
  assert.equal(GIFT.giftArtBands({ w: 108, h: 50 }), null, 'a candidate without a centre has no band');
  assert.equal(GIFT.giftArtBands({ cx: NaN, cy: 10, w: 108, h: 50 }), null);
  assert.ok(GIFT.giftArtBands({ cx: 0, cy: 0, w: 108, h: 50 }), 'a corner candidate still yields counts');
});

test('the gift-shape window is one shared rule', () => {
  assert.equal(GIFT.isGiftShaped({ w: 108, h: 50 }), true);
  assert.equal(GIFT.isGiftShaped({ w: 44, h: 50 }), false);
  assert.equal(GIFT.isGiftShaped({ w: 191, h: 50 }), false);
  assert.equal(GIFT.isGiftShaped({ w: 108, h: 21 }), false);
  assert.equal(GIFT.isGiftShaped({ w: 108, h: 111 }), false);
  assert.equal(GIFT.isGiftShaped(null), false);
});

test('the art band reaches the box, not just the gap under the label', () => {
  // Reference screenshot: prompt 108x51 centred at 630,744.5; the box spans y 505..666.
  const bands = GIFT.giftArtBands({ cx: 630, cy: 744.5, w: 108, h: 51 });
  assert.ok(bands && bands.above && bands.below);
  assert.ok(bands.above.h >= 51 * 2.4, 'the band is tall enough to hold the body: ' + JSON.stringify(bands.above));
  assert.ok(bands.above.y + bands.above.h >= 700, 'the band starts at the label and reaches up: ' + JSON.stringify(bands.above));
  assert.ok(bands.above.y <= 600, 'and it covers the box body at y 600: ' + JSON.stringify(bands.above));
  assert.ok(bands.above.w >= 118 && bands.below.w === bands.above.w, 'both bands share one width');
  assert.equal(GIFT.giftArtBands(null), null);
});

test('a neutral prompt over wrapping is a gift, and a neutral prompt over ground is not', () => {
  // The live OPEN! measures soft, not saturated: white text with a lavender edge.
  const neutral = { w: 108, h: 51, glyph: true, gdark: 0.003, colored: 0 };
  assert.equal(GIFT.classifyPrompt(neutral), 'cast', 'ink alone cannot prove it');
  assert.equal(GIFT.classifyPrompt(neutral, { ok: true }), 'gift', 'wrapping under the prompt is positive proof');
  assert.equal(GIFT.classifyPrompt(neutral, { ok: false }), 'cast', 'readable non-wrapping art stays a cast prompt');
  assert.equal(GIFT.classifyPrompt({ w: 70, h: 28, glyph: false, gdark: 0.265, colored: 0.02 }, { ok: true }), 'name-tag',
    'a name tag never becomes a gift, even over wrapping');
});

test('the box-art classifier wants the box palette, not a dark or transparent band', () => {
  function band(w, h, rgb, a) {
    const d = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < d.length; i += 4) {
      d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = a == null ? 255 : a;
    }
    return d;
  }
  // The measured reference box: a pink body with a cream ribbon over it.
  const wrapped = new Uint8ClampedArray(60 * 30 * 4);
  for (let y = 0; y < 30; y++) {
    for (let x = 0; x < 60; x++) {
      const i = (y * 60 + x) * 4;
      const ribbon = x >= 25 && x < 35;
      wrapped[i] = ribbon ? 232 : 206;
      wrapped[i + 1] = ribbon ? 214 : 122;
      wrapped[i + 2] = ribbon ? 176 : 132;
      wrapped[i + 3] = 255;
    }
  }
  const box = GIFT.classifyBoxArt(wrapped, 60, 30);
  assert.equal(box.ok, true, 'pink gift wrap with a cream ribbon reads as a box');
  assert.ok(box.pink > 0.4 && box.cream > 0.05, 'both palette shares are measured: ' + JSON.stringify(box));
  assert.ok(box.widest >= 0.7, 'the box body spans the sampled band: ' + JSON.stringify(box));
  const cream = GIFT.classifyBoxArt(band(60, 30, [232, 214, 176]), 60, 30);
  assert.equal(cream.ok, false, 'cream ribbon alone is not enough without pink or warm ink');
  const dark = GIFT.classifyBoxArt(band(60, 30, [28, 26, 30]), 60, 30);
  assert.equal(dark.ok, false, 'dark ground is not a gift box');
  const clear = GIFT.classifyBoxArt(band(60, 30, [206, 122, 132], 0), 60, 30);
  assert.equal(clear.fill, 0, 'transparent pixels are not coverage');
  assert.equal(GIFT.classifyBoxArt(null, 60, 30), null);

  // A pink-haired avatar in a cream sweater satisfies the same palette but is not box-shaped:
  // its body is narrow with world around it, so no row spans the band.
  const avatar = new Uint8ClampedArray(60 * 30 * 4);
  for (let y = 0; y < 30; y++) {
    for (let x = 0; x < 60; x++) {
      const i = (y * 60 + x) * 4;
      const inHair = x >= 19 && x < 41 && y >= 3 && y < 10;
      const inFace = x >= 22 && x < 38 && y >= 10 && y < 18;
      const inSweater = x >= 18 && x < 42 && y >= 18 && y < 30;
      const rgb = inHair ? [226, 120, 150] : inFace ? [236, 190, 156] : inSweater ? [238, 226, 198] : [40, 44, 58];
      avatar[i] = rgb[0]; avatar[i + 1] = rgb[1]; avatar[i + 2] = rgb[2]; avatar[i + 3] = 255;
    }
  }
  const person = GIFT.classifyBoxArt(avatar, 60, 30);
  assert.equal(person.ok, false, 'a pastel player is not a gift box: ' + JSON.stringify(person));
  assert.ok(person.widest < 0.7, 'no full-width wrapping row: ' + JSON.stringify(person));

  // Holiday boxes swap the body for green; the cream ribbon is unchanged.
  const green = new Uint8ClampedArray(60 * 30 * 4);
  for (let y = 0; y < 30; y++) {
    for (let x = 0; x < 60; x++) {
      const i = (y * 60 + x) * 4;
      const ribbon = x >= 25 && x < 35;
      green[i] = ribbon ? 232 : 48;
      green[i + 1] = ribbon ? 214 : 132;
      green[i + 2] = ribbon ? 176 : 62;
      green[i + 3] = 255;
    }
  }
  const holiday = GIFT.classifyBoxArt(green, 60, 30);
  assert.equal(holiday.ok, true, 'a green holiday box is still a box: ' + JSON.stringify(holiday));
  assert.ok(holiday.green > 0.4, 'the green body is measured: ' + JSON.stringify(holiday));
});

test('the glyph metric separates neutral tag ink from the purple gift ink', () => {
  const W = 108, H = 50;
  const paint = (rgb) => {
    const d = new Uint8ClampedArray(W * H * 4).fill(255);
    for (let y = 12; y < 30; y++) {
      for (let x = 10; x < 90; x++) {
        const i = (y * W + x) * 4;
        d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = rgb[3];
      }
    }
    return d;
  };
  const neutral = VISION.glyphMetrics(paint([40, 40, 40, 255]), W, 0, W, 0, H);
  const purple = VISION.glyphMetrics(paint([96, 58, 132, 255]), W, 0, W, 0, H);
  assert.ok(neutral.colored < 0.001, 'neutral ink has no colored share: ' + neutral.colored);
  assert.ok(purple.colored > 0.1, 'purple OPEN! ink is colored: ' + purple.colored);
});

test('the DOM reader returns a Town Key dialog and its exact Claim control', () => {
  const { doc, buttons } = giftDialog('Starter gift — a Town Key for your town', ['Claim gift box']);
  const read = GIFT.readGiftDialog(doc);
  assert.ok(read && read.visible);
  assert.equal(read.townKey, true);
  assert.equal(read.claim, buttons[0]);
  assert.equal(read.profile, false);
  assert.equal(read.upsell, false);
  assert.ok(!('gift' in read), 'the reader exposes no dead gift boolean');
  assert.equal(GIFT.planGiftClear({ dialog: read, now: T0, tries: 0 }).action, 'click-claim');
});

test('the current gift modal is found from its scroll body, including the header Close', () => {
  const overlay = makeEl({ className: 'gift-overlay', style: { position: 'fixed', zIndex: '50' } });
  const modal = makeEl({ className: 'cozy-giftbox-modal', style: { position: 'relative', zIndex: '' } });
  const scroll = makeEl({
    className: 'cozy-giftbox-scroll',
    text: 'Epic Gift Box — Town Key',
    style: { position: 'static', zIndex: '' },
  });
  const close = makeEl({ ariaLabel: 'Close' });
  scroll.parentElement = modal;
  modal.parentElement = overlay;
  overlay.innerText = scroll.innerText;
  overlay.textContent = scroll.textContent;
  overlay.querySelectorAll = (sel) => {
    if (sel.indexOf('button') >= 0) return [close];
    return [];
  };
  const doc = {
    visibilityState: 'visible',
    documentElement: {},
    defaultView: { getComputedStyle(el) { return el._style || style(); } },
    getElementById() { return null; },
    querySelectorAll(sel) {
      if (sel.indexOf('cozy-giftbox-scroll') >= 0) return [scroll];
      return [];
    },
  };
  for (const el of [overlay, modal, scroll, close]) el.ownerDocument = doc;

  const read = GIFT.readGiftDialog(doc);
  assert.ok(read && read.visible, 'the scroll body identifies the modal through its fixed overlay');
  assert.equal(read.close, close, 'the header Close is included in the dialog root');
  assert.equal(read.boxes, 0);
  assert.equal(GIFT.planGiftClear({ dialog: read, now: T0, opened: true }).action, 'click-close');
});

test('a gift dialog with only an Open control is opened before any claim', () => {
  const live = giftDialog('Gift box — open it to see your reward', ['Open gift box']);
  const read = GIFT.readGiftDialog(live.doc);
  assert.ok(read && read.visible);
  assert.equal(read.open, live.buttons[0]);
  assert.equal(read.claim, null);
  assert.equal(GIFT.planGiftClear({ dialog: read, now: T0 }).action, 'click-open');
  assert.equal(GIFT.planGiftClear({ dialog: read, now: T0 }).reason, 'gift-open');

  // The game's decorative punctuation is accepted, but the whole label still has to match.
  const punctuated = giftDialog('Gift box — open it', ['Open!']);
  assert.ok(GIFT.readGiftDialog(punctuated.doc).open, 'Open! is still the exact Open control');
  const wrong = giftDialog('Gift box — open it', ['Open profile']);
  assert.equal(GIFT.readGiftDialog(wrong.doc).open, null, 'Open profile is not a gift control');
  const foreign = giftDialog('Settings — Audio — Graphics', ['Open']);
  assert.equal(GIFT.readGiftDialog(foreign.doc), null, 'a non-gift Open dialog is never ours');
});

test('a gift dialog without a Town Key is blocked, never auto-claimed', () => {
  const { doc } = giftDialog('Gift box — a rare fish lure', ['Claim gift box']);
  const read = GIFT.readGiftDialog(doc);
  const plan = GIFT.planGiftClear({ dialog: read, now: T0, tries: 0 });
  assert.equal(read.townKey, false);
  assert.equal(plan.action, 'blocked');
  assert.equal(plan.reason, 'claim-not-town-key');
});

test('paid, profile and Cozier dialogs stand down before any gift control is considered', () => {
  const paid = GIFT.readGiftDialog(giftDialog('Cozier gift box — subscribe for $4.99', ['Claim gift box']).doc);
  assert.equal(paid.paid, true);
  assert.equal(GIFT.planGiftClear({ dialog: paid, now: T0 }).reason, 'paid-dialog');
  const paidOpen = GIFT.readGiftDialog(giftDialog('Cozier gift box — subscribe for $4.99', ['Open gift box']).doc);
  assert.equal(paidOpen.paid, true);
  assert.equal(GIFT.planGiftClear({ dialog: paidOpen, now: T0 }).action, 'blocked', 'an Open control never bypasses the paid gate');
  const profile = GIFT.readGiftDialog(giftDialog('Gift box — Player profile — Send DM', ['Claim gift box']).doc);
  assert.equal(profile.profile, true);
  assert.equal(GIFT.planGiftClear({ dialog: profile, now: T0 }).action, 'none');
  const upsell = GIFT.readGiftDialog(giftDialog('Gift box — Fish while you focus with Cozier', ['Claim gift box']).doc);
  assert.equal(upsell.upsell, true);
  assert.equal(GIFT.planGiftClear({ dialog: upsell, now: T0 }).action, 'none');
});

test('an invisible or foreign dialog is not read as a gift', () => {
  const hidden = giftDialog('Town Key gift', ['Claim gift box'], { display: 'none' });
  assert.equal(GIFT.readGiftDialog(hidden.doc), null);
  const none = giftDialog('Daily quests', ['Claim']).doc;
  assert.equal(GIFT.readGiftDialog(none), null);
});

test('the first Open waits 1.5 s after the prompt tap, even when the dialog appears immediately', () => {
  const live = giftDialog('Gift box — open it', ['Open gift box']);
  const clock = { t: 1000 };
  const h = coreHarness(live.doc, clock);
  delete h.F.opts.giftActionGapMs;   // exercise the shipped default, not a test override
  const prompt = { kind: 'gift', cx: 100, cy: 200, w: 108, h: 50, colored: 0.08, gdark: 0.2 };
  assert.equal(h.api.noteGiftPrompt(prompt, 1000), true);
  assert.equal(h.taps.length, 0, 'one sighting is not a box');
  assert.equal(h.api.noteGiftPrompt(prompt, 1040), true);
  assert.equal(h.taps.length, 1, 'the prompt tap is the first action');
  assert.equal(h.api.tryClearGift(1499), true);
  assert.equal(h.clicks.length, 0, 'the first Open stays inside the 1.5 s gap');
  assert.equal(h.api.tryClearGift(2600), true);
  assert.equal(h.clicks.length, 1, 'the Open is clicked after the gap');
});

test('a claimed or opened Town Key card is closed by its own Close control, but never before an action', () => {
  const after = giftDialog('Starter gift — a Town Key for your town', ['Close']);
  const read = GIFT.readGiftDialog(after.doc);
  assert.ok(read && read.close, 'the exact Close control is read');
  assert.equal(GIFT.planGiftClear({ dialog: read, now: T0, claimed: false, opened: false }).action, 'blocked',
    'a reward card from a box we never acted on is never dismissed');
  assert.equal(GIFT.planGiftClear({ dialog: read, now: T0, claimed: false, opened: false }).reason, 'claim-control-missing');
  const plan = GIFT.planGiftClear({ dialog: read, now: T0, claimed: true });
  assert.equal(plan.action, 'click-close');
  assert.equal(plan.reason, 'gift-close');
  const opened = GIFT.planGiftClear({ dialog: read, now: T0, opened: true });
  assert.equal(opened.action, 'click-close', 'the current single-step Open result has no Claim to wait for');
  assert.equal(opened.reason, 'gift-close');
  assert.equal(read.boxes, 0, 'a result card has no inventory row left');
  assert.notEqual(GIFT.planGiftClear({ dialog: Object.assign({}, read, { boxes: 1 }), now: T0, opened: true }).action,
    'click-close', 'a loading inventory row is never dismissed as a result');
  // While the Open step is still on screen, an earlier Open does not turn it into a close target.
  const stillOpen = giftDialog('Gift box — open it to see your reward', ['Open gift box', 'Close']);
  assert.equal(GIFT.planGiftClear({ dialog: GIFT.readGiftDialog(stillOpen.doc), now: T0, opened: true }).action,
    'click-open');
  // A disabled Close is not a control at all.
  const disabled = after.buttons[0];
  disabled.getAttribute = (name) => (name === 'aria-disabled' ? 'true' : null);
  assert.equal(GIFT.readGiftDialog(after.doc).close, null);
});

test('the open prompt is tapped at most three times, with one box fallback and a settle delay', () => {
  assert.equal(GIFT.planGiftClear({ prompt: { kind: 'gift' }, now: T0, tries: 0 }).action, 'tap-prompt');
  assert.equal(GIFT.planGiftClear({ prompt: { kind: 'gift' }, now: T0 + 1000, tries: 1, lastActAt: T0 }).action, 'wait');
  assert.equal(GIFT.planGiftClear({ prompt: { kind: 'gift' }, now: T0 + 1499, tries: 1, lastActAt: T0 }).action, 'wait');
  assert.equal(GIFT.planGiftClear({ prompt: { kind: 'gift' }, now: T0 + 1500, tries: 1, lastActAt: T0 }).action, 'tap-prompt');
  assert.equal(GIFT.planGiftClear({ prompt: { kind: 'gift' }, now: T0, tries: 3 }).reason, 'open-attempts');
  assert.equal(GIFT.planGiftClear({ hidden: true, prompt: { kind: 'gift' } }).action, 'none');
});

/* ---- the shipped core methods, executed from autofish.js --------------------------------- */

/** Slice one `F.method = function (...) { ... };` block out of the core. */
function method(name) {
  const start = CORE.indexOf('  F.' + name + ' = function (');
  assert.ok(start >= 0, name + ' is missing from the core');
  const end = CORE.indexOf('\n  };', start);
  assert.ok(end > start, name + ' has no closing brace');
  return CORE.slice(start, end + 5);
}

function emptyGift() {
  return {
    stage: 'none', since: 0, tries: 0, claimTries: 0, openTries: 0, boxTries: 0, actionTries: 0, lastActAt: 0,
    candidate: null, candidateAt: 0, clean: 0, blocked: false, blockedReason: '',
    blockedAt: 0, blockedReadAt: 0, retryUsed: false, retries: 0, escaped: false, escapedAt: 0,
    escapeReason: '', clicks: 0, suspectSpot: null, suspectAt: 0, suspectUntil: 0, suspects: 0,
    refusedAt: 0, refusedSeenAt: 0, refusedSpot: null, dialogKey: '', lastDialog: null, lastDomAt: 0, dialogSeen: false,
    sight: null, sightAt: 0, sightN: 0, closeTries: 0,
    revealTapped: false,
    giftIgnores: [], giftHistory: [], giftEpisode: null,
  };
}

function coreHarness(doc, clock) {
  const taps = [], clicks = [], logs = [];
  const F = {
    running: true, paused: false, needsSeat: false, giftOpen: false, giftBlocked: false,
    gift: emptyGift(),
    giftIgnores: [], giftHistory: [], giftEpisode: null, giftSkip: null,
    opts: { giftOpenGapMs: 0, giftActionGapMs: 0, giftOpenTries: 3, giftPromptFreshMs: 2500, giftUnreadableMs: 5000, giftIgnoreMs: 600000 },
    profileOpen() { return false; },
    pressElement(el) { clicks.push(el); return true; },
    clickElement(el) { clicks.push(el); return true; },
  };
  const ctx = {
    F,
    document: doc,
    fishingVisible: () => doc.visibilityState === 'visible',
    now: () => clock.t,
    tap: (x, y) => { taps.push({ x, y }); return true; },
    uiCssSize: () => ({ w: 900, h: 600, sx: 1, sy: 1 }),
    L: (msg, extra) => logs.push({ msg, extra }),
    readGiftDialog: GIFT.readGiftDialog,
    planGiftClear: GIFT.planGiftClear,
    sameCandidate: GIFT.sameCandidate,
    isGiftShaped: GIFT.isGiftShaped,
    emptyGiftState: emptyGift,
    emptyGiftStats: () => ({ skipped: 0, tagRefused: 0, artRejected: 0 }),
  };
  const src = ['readGift', 'tryClearGift', 'noteGiftPrompt', 'noteGiftSuspect', 'noteRefusedBubble', 'skipGift', 'clearGift', 'ignoreGiftCandidate', 'endGiftEpisode', 'giftIgnored'].map(method).join('\n');
  vm.runInNewContext(src + '\nthis.api = { readGift: F.readGift, tryClearGift: F.tryClearGift, noteGiftPrompt: F.noteGiftPrompt, noteGiftSuspect: F.noteGiftSuspect, noteRefusedBubble: F.noteRefusedBubble, clearGift: F.clearGift, ignoreGiftCandidate: F.ignoreGiftCandidate, endGiftEpisode: F.endGiftEpisode, giftIgnored: F.giftIgnored, skipGift: typeof F.skipGift === \'function\' ? F.skipGift : null };', ctx);
  return { F, api: ctx.api, taps, clicks, logs };
}

/**
 * A gift tap needs two sightings at one spot inside 1.2 s, exactly like the cast prompt. Most tests
 * care about what happens after the tap, so this is the one helper that produces it.
 * @param {{ api: any }} h
 * @param {any} prompt
 * @param {number} at
 */
function confirmSight(h, prompt, at) {
  assert.equal(h.api.noteGiftPrompt(prompt, at), true);
  return h.api.noteGiftPrompt(prompt, at + 40);
}

test('the real core opens the prompt, claims one Town Key, and releases the hold', () => {
  const live = giftDialog('Starter gift — a Town Key for your town', ['Claim gift box']);
  const clock = { t: 1000 };
  const h = coreHarness(live.doc, clock);
  const prompt = { kind: 'gift', cx: 100, cy: 200, w: 108, h: 50, colored: 0.08, gdark: 0.2, via: 'box' };

  assert.equal(h.api.noteGiftPrompt(prompt, clock.t), true);
  assert.equal(h.taps.length, 0, 'one frame is a sighting, not a box');
  assert.equal(h.F.giftOpen, false, 'an unconfirmed sighting must not pause the session');
  assert.equal(h.api.noteGiftPrompt(prompt, clock.t + 40), true);
  assert.equal(h.taps.length, 1, 'the confirmed prompt is tapped once');
  assert.equal(h.F.giftOpen, true);
  assert.equal(h.F.gift.stage, 'prompt');

  // The dialog is now up. A Town Key is the only claim this path may press.
  clock.t = 1100;
  assert.equal(h.api.tryClearGift(clock.t), true);
  assert.equal(h.clicks.length, 1, 'one exact Claim control, once');
  assert.equal(h.taps.length, 1, 'a page dialog gets no canvas dismissal click');
  assert.equal(h.F.gift.stage, 'claim');
  assert.equal(h.F.giftBlocked, false);

  // The dialog closes; after the settle window the hold clears and normal fishing can resume.
  live.doc.querySelectorAll = () => [];
  clock.t = 2200;
  assert.equal(h.api.tryClearGift(clock.t), false);
  assert.equal(h.F.giftOpen, false);
  assert.equal(h.F.gift.stage, 'none');
  assert.equal(h.clicks.length, 1, 'a stale dialog is never clicked twice');
  assert.equal(h.taps.length, 1, 'the dialog path never sends the canvas dismissal click');
});

test('sameCandidate tolerates detector jitter but not a different prompt', () => {
  const blob = { cx: 742, cy: 333, w: 46, h: 65 };
  assert.equal(GIFT.sameCandidate(blob, { cx: 752, cy: 343, w: 50, h: 70 }), true, 'jitter within tolerance is the same prompt');
  assert.equal(GIFT.sameCandidate(blob, { cx: 742, cy: 333, w: 47, h: 66 }), true);
  assert.equal(GIFT.sameCandidate(blob, { cx: 648, cy: 340, w: 108, h: 50 }), false, 'the real cast bubble is not this gift');
  assert.equal(GIFT.sameCandidate(blob, { cx: 742, cy: 333, w: 53, h: 65 }), false, 'a size change is a different candidate');
  assert.equal(GIFT.sameCandidate(null, blob), false);
  assert.equal(GIFT.sameCandidate(blob, null), false);
});

test('one gift tap with no dialog and no prompt gets exactly one reveal click', () => {
  const clock = { t: 1000 };
  const h = coreHarness(makeDoc([]), clock);
  const blob = { kind: 'gift', cx: 742, cy: 333, w: 46, h: 65 };
  confirmSight(h, blob, clock.t);
  assert.equal(h.taps.length, 1, 'the prompt tap is the only input so far');

  // 2.5 s after the last sighting the prompt counts as gone and no page dialog exists.
  clock.t = 4010;
  assert.equal(h.api.tryClearGift(clock.t), true, 'the dismissal frame is held');
  assert.equal(h.taps.length, 2, 'exactly one dismissal click');
  assert.deepEqual(h.taps[1], { x: 450, y: 300 }, 'the click lands on the reveal card at the view centre');
  assert.equal(h.F.gift.revealTapped, true);
  const revealLogs = h.logs.filter((l) => l.msg === 'gift reveal click');
  assert.equal(revealLogs.length, 1, 'the dismissal is logged once');
  assert.equal(revealLogs[0].extra.x, 450);
  assert.equal(revealLogs[0].extra.y, 300);
  assert.equal(revealLogs[0].extra.ok, true);
  assert.equal(revealLogs[0].extra.reason, 'no-dialog-prompt-gone');
  assert.equal(revealLogs[0].extra.once, true);

  // The next tick must not click again; the box clears after the normal settle frames.
  clock.t = 4110;
  assert.equal(h.api.tryClearGift(clock.t), false);
  clock.t = 4210;
  assert.equal(h.api.tryClearGift(clock.t), false);
  assert.equal(h.taps.length, 2, 'no second dismissal click on later ticks');
  assert.equal(h.F.giftEpisode, null);
  assert.equal(h.F.giftHistory[0].outcome, 'ignored:no-dialog', 'the ignore bookkeeping still runs');
  assert.equal(h.F.giftHistory[0].revealTapped, 1);
  assert.equal(h.clicks.length, 0, 'the dismissal is a canvas tap, not a DOM click');
});

test('a fruitless 46x65 candidate is remembered after one tap and no dialog', () => {
  const clock = { t: 1000 };
  const h = coreHarness(makeDoc([]), clock);
  const blob = { kind: 'gift', cx: 742, cy: 333, w: 46, h: 65, colored: 0.03, gdark: 0.03, glyph: true, via: 'box' };
  confirmSight(h, blob, clock.t);
  assert.equal(h.taps.length, 1, 'the confirmed sighting still gets one bounded tap');
  clock.t = 4010;
  assert.equal(h.api.tryClearGift(clock.t), true, 'the reveal dismissal frame is held');
  assert.equal(h.taps.length, 2, 'one canvas dismissal click, once');
  clock.t = 4110;
  assert.equal(h.api.tryClearGift(clock.t), false);
  clock.t = 4210;
  assert.equal(h.api.tryClearGift(clock.t), false);
  assert.equal(h.taps.length, 2, 'the clear path never clicks again');
  assert.equal(h.F.giftIgnores.length, 1, 'the fruitless candidate is remembered');
  assert.equal(h.F.giftIgnores[0].cx, 742);
  assert.equal(h.F.giftIgnores[0].cy, 333);
  assert.equal(h.F.giftIgnores[0].w, 46);
  assert.equal(h.F.giftIgnores[0].h, 65);
  assert.equal(h.api.giftIgnored(blob, 4000), true, 'the same prompt is ignored');
  assert.equal(h.api.giftIgnored({ kind: 'gift', cx: 648, cy: 340, w: 108, h: 50 }, 4000), false, 'a real gift elsewhere still works');
  assert.equal(h.F.giftEpisode, null, 'the cleared episode is not left active');
  assert.equal(h.F.giftHistory.length, 1);
  assert.equal(h.F.giftHistory[0].taps, 1);
  assert.equal(h.F.giftHistory[0].dialogSeen, false);
  assert.equal(h.F.giftHistory[0].outcome, 'ignored:no-dialog');
  assert.ok(h.logs.some(l => l.msg === 'gift candidate ignored'), 'the ignore is passive and logged');
  assert.equal(h.clicks.length, 0, 'the ignore path sends no DOM input');
});

test('the gift candidate ignore expires after its cooldown', () => {
  const clock = { t: 1000 };
  const h = coreHarness(makeDoc([]), clock);
  const blob = { kind: 'gift', cx: 742, cy: 333, w: 46, h: 65 };
  h.F.opts.giftIgnoreMs = 5000;
  assert.equal(h.api.ignoreGiftCandidate(blob, 1000, 'no-dialog'), true);
  assert.equal(h.api.giftIgnored(blob, 5999), true);
  assert.equal(h.api.giftIgnored(blob, 6000), false, 'the cooldown ends at until');
  assert.equal(h.F.giftIgnores.length, 0, 'the expired signature is pruned');
});

test('a candidate with an Open or Claim attempt is never ignored', () => {
  const clock = { t: 1000 };
  const h = coreHarness(makeDoc([]), clock);
  const blob = { kind: 'gift', cx: 742, cy: 333, w: 46, h: 65 };
  confirmSight(h, blob, clock.t);
  h.F.giftEpisode.dialogSeen = false;
  h.F.gift.openTries = 1;
  clock.t = 4010;
  h.api.tryClearGift(clock.t);
  clock.t = 4110;
  h.api.tryClearGift(clock.t);
  assert.equal(h.F.giftIgnores.length, 0, 'a control click is proof this was a real box');
  assert.equal(h.F.giftHistory[0].outcome, 'cleared');
});

test('a real gift dialog is never ignored', () => {
  const live = giftDialog('Starter gift — a Town Key for your town', ['Claim gift box']);
  const clock = { t: 1000 };
  const h = coreHarness(live.doc, clock);
  const prompt = { kind: 'gift', cx: 100, cy: 200, w: 108, h: 50, colored: 0.08, gdark: 0.2, via: 'box' };
  confirmSight(h, prompt, clock.t);
  clock.t = 1100;
  assert.equal(h.api.tryClearGift(clock.t), true);
  assert.equal(h.F.giftEpisode.dialogSeen, true, 'the dialog is plain-data evidence');
  assert.equal(h.F.giftEpisode.dialog.townKey, true);
  live.doc.querySelectorAll = () => [];
  clock.t = 2200;
  assert.equal(h.api.tryClearGift(clock.t), false);
  assert.equal(h.F.giftIgnores.length, 0, 'a dialog proves the prompt was real');
  assert.equal(h.F.giftHistory[0].dialogSeen, true);
  assert.equal(h.F.giftHistory[0].outcome, 'dialog-cleared');
});

test('the real core holds a non-Town-Key gift without clicking its Claim', () => {
  const live = giftDialog('Gift box — a rare fish lure', ['Claim gift box']);
  const clock = { t: 1000 };
  const h = coreHarness(live.doc, clock);
  confirmSight(h, { kind: 'gift', cx: 100, cy: 200, w: 108, h: 50, colored: 0.08, gdark: 0.2 }, 1000);
  assert.equal(h.api.tryClearGift(1100), true);
  assert.equal(h.clicks.length, 0, 'no click without a proven Town Key');
  assert.equal(h.F.giftBlocked, true);
  assert.equal(h.F.gift.blockedReason, 'claim-not-town-key');

  // More frames with the same unsafe dialog send no input.
  clock.t = 5000;
  assert.equal(h.api.tryClearGift(clock.t), true);
  assert.equal(h.clicks.length, 0);
});

test('three open taps and one box fallback bound the prompt; the next frame holds', () => {
  const clock = { t: 3000 };
  const h = coreHarness(makeDoc([]), clock);
  h.F.opts.giftOpenGapMs = 1500;
  const prompt = { kind: 'gift', cx: 100, cy: 200, w: 108, h: 50, colored: 0.08, gdark: 0.2 };
  for (let i = 0; i < 4; i++) {
    clock.t = 3000 + i * 1600;
    assert.equal(h.api.noteGiftPrompt(prompt, clock.t), true);
    assert.equal(h.api.noteGiftPrompt(prompt, clock.t + 40), true);
  }
  assert.equal(h.taps.filter((t) => t.y === 200).length, 3, 'the prompt itself is tapped three times');
  assert.equal(h.taps.filter((t) => t.y !== 200).length, 1, 'the box below the first failed tap is tried once');
  clock.t = 3000 + 4 * 1600;
  assert.equal(h.api.noteGiftPrompt(prompt, clock.t), true);
  assert.equal(h.api.noteGiftPrompt(prompt, clock.t + 40), true);
  assert.equal(h.taps.length, 4, 'the next sighting is a hold, not another tap');
  assert.equal(h.F.giftBlocked, true);
  assert.equal(h.F.gift.blockedReason, 'open-attempts');
});

test('a gift prompt found anywhere gets no blind box tap', () => {
  const clock = { t: 3000 };
  const h = coreHarness(makeDoc([]), clock);
  h.F.opts.giftOpenGapMs = 1500;
  const prompt = { kind: 'gift', cx: 100, cy: 200, w: 108, h: 50, colored: 0.08, gdark: 0.2, via: 'anywhere' };
  confirmSight(h, prompt, 3000);
  clock.t = 5000;
  confirmSight(h, prompt, 5000);
  assert.equal(h.taps.length, 2, 'both taps stay on the prompt');
  assert.ok(h.taps.every((tap) => tap.x === 100 && tap.y === 200), 'no tap lands below an anywhere prompt');
});

test('the real core opens a gift dialog, then claims its Town Key, then releases', () => {
  const openDialog = giftDialog('Gift box — open it to see your reward', ['Open gift box']);
  const clock = { t: 1000 };
  const h = coreHarness(openDialog.doc, clock);
  confirmSight(h, { kind: 'gift', cx: 100, cy: 200, w: 108, h: 50, colored: 0.08, gdark: 0.2 }, 1000);

  // First frame: the box's Open control is the only safe action.
  assert.equal(h.api.tryClearGift(1100), true);
  assert.equal(h.clicks.length, 1);
  assert.equal(h.clicks[0].textContent, 'Open gift box');
  assert.equal(h.F.gift.stage, 'open');

  // The game swaps the dialog to the Town Key claim after the Open.
  const claimButtons = [makeEl({ text: 'Claim gift box' })];
  openDialog.root.innerText = 'Starter gift — a Town Key for your town';
  openDialog.root.textContent = openDialog.root.innerText;
  openDialog.root.querySelectorAll = (sel) => (sel.indexOf('button') >= 0 ? claimButtons : []);
  assert.equal(h.api.tryClearGift(2300), true);
  assert.equal(h.clicks.length, 2);
  assert.equal(h.clicks[1].textContent, 'Claim gift box');
  assert.equal(h.F.gift.stage, 'claim');

  // The dialog closes; the hold releases and normal fishing can resume.
  openDialog.doc.querySelectorAll = () => [];
  assert.equal(h.api.tryClearGift(3400), false);
  assert.equal(h.F.giftOpen, false);
  assert.equal(h.F.gift.stage, 'none');
  assert.equal(h.clicks.length, 2, 'a stale dialog is never clicked twice');
});

test('the current single-step gift result is closed after Open, then the hold releases', () => {
  const live = giftDialog('Gift Boxes — open your box', ['Open']);
  const clock = { t: 1000 };
  const h = coreHarness(live.doc, clock);
  confirmSight(h, { kind: 'gift', cx: 100, cy: 200, w: 108, h: 50, colored: 0.08, gdark: 0.2 }, 1000);

  assert.equal(h.api.tryClearGift(1100), true);
  assert.equal(h.clicks.length, 1);
  assert.equal(h.clicks[0].textContent, 'Open');
  assert.equal(h.F.gift.stage, 'open');

  // Opening closes the inventory modal before the reward transition reopens the result. The
  // episode must survive that gap with its openTries intact.
  live.doc.querySelectorAll = () => [];
  clock.t = 3000;
  assert.equal(h.api.tryClearGift(clock.t), true, 'the transition gap stays held');
  assert.equal(h.F.giftOpen, true);
  assert.equal(h.F.gift.stage, 'open');
  assert.equal(h.F.gift.openTries, 1, 'the Open proof is not lost while the game animates');
  assert.equal(h.F.gift.blocked, false);

  // The current game swaps Open straight to a result card: a reward row and a header close
  // button that carries only its accessible name. There is no Claim control to wait for.
  const close = makeEl({ ariaLabel: 'Close' });
  live.root.innerText = 'Epic Gift Box — Town Key';
  live.root.textContent = live.root.innerText;
  live.root.querySelectorAll = (sel) => (sel.indexOf('button') >= 0 ? [close] : []);
  live.doc.querySelectorAll = () => [live.root];
  clock.t = 4000;
  assert.equal(h.api.tryClearGift(clock.t), true);
  assert.equal(h.clicks.length, 2);
  assert.equal(h.clicks[1], close, 'the header Close is the one dismissed control');
  assert.equal(h.F.gift.stage, 'close');
  assert.equal(h.F.gift.closeTries, 1);
  assert.equal(h.F.gift.blocked, false, 'the Open result must not become a claim-control-missing hold');

  // The close must be read back before the cached result can be clicked again. With the card gone,
  // the hold releases on the next frame instead of blocking on a stale dialog.
  live.doc.querySelectorAll = () => [];
  clock.t = 4100;
  assert.equal(h.api.tryClearGift(clock.t), false);
  assert.equal(h.F.giftOpen, false);
  assert.equal(h.F.gift.stage, 'none');
  assert.equal(h.F.gift.blocked, false);
  assert.equal(h.clicks.length, 2, 'one Open and one Close, never a second Close');
});

test('a result card that appears after the transition hold is still closed by its pending Open', () => {
  const live = giftDialog('Gift Boxes — open your box', ['Open']);
  const clock = { t: 1000 };
  const h = coreHarness(live.doc, clock);
  h.F.opts.giftResultWaitMs = 1000;
  confirmSight(h, { kind: 'gift', cx: 100, cy: 200, w: 108, h: 50, colored: 0.08, gdark: 0.2 }, 1000);
  assert.equal(h.api.tryClearGift(1100), true);
  assert.equal(h.clicks.length, 1);

  // The reward transition outlives the live hold. The gift state clears, but the Open stays as a
  // pending result marker so the card can still be dismissed when it arrives.
  live.doc.querySelectorAll = () => [];
  clock.t = 3000;
  assert.equal(h.api.tryClearGift(clock.t), false);
  assert.equal(h.F.giftOpen, false);
  assert.equal(h.F.gift.openTries, 0, 'the live hold has expired');
  assert.equal(h.F.giftResultPendingAt, 1100);

  const close = makeEl({ ariaLabel: 'Close' });
  live.root.innerText = 'Epic Gift Box — Town Key';
  live.root.textContent = live.root.innerText;
  live.root.querySelectorAll = (sel) => (sel.indexOf('button') >= 0 ? [close] : []);
  live.doc.querySelectorAll = () => [live.root];
  clock.t = 5000;
  assert.equal(h.api.tryClearGift(clock.t), true);
  assert.equal(h.clicks.length, 2);
  assert.equal(h.clicks[1], close, 'the late result still gets its one Close');
  assert.equal(h.F.gift.stage, 'close');
  assert.equal(h.F.giftResultPendingAt, 0, 'closing the result retires the pending marker');
});

test('open and claim share a three-action cap, then the core holds', () => {
  const live = giftDialog('Gift box — open it to see your reward', ['Open gift box']);
  const clock = { t: 1000 };
  const h = coreHarness(live.doc, clock);
  for (let i = 0; i < 3; i++) {
    clock.t = 1000 + i * 1100;
    assert.equal(h.api.tryClearGift(clock.t), true);
  }
  assert.equal(h.clicks.length, 3, 'the Open control is clicked at most three times');
  clock.t = 6000;
  assert.equal(h.api.tryClearGift(clock.t), true, 'the next frame is the block');
  assert.equal(h.F.gift.blocked, true);
  assert.equal(h.F.gift.blockedReason, 'gift-action-attempts');
  assert.equal(h.clicks.length, 3, 'a blocked dialog sends no further input');
  clock.t = 7200;
  assert.equal(h.api.tryClearGift(clock.t), true, 'the blocked dialog keeps holding the water');
  assert.equal(h.clicks.length, 3);
});

test('the real core refuses to click a paid or profile dialog', () => {
  for (const [text, reason] of [
    ['Cozier gift box — subscribe for $4.99', 'paid-dialog'],
    ['Gift box — Player profile — Send DM', 'profile-dialog'],
  ]) {
    const live = giftDialog(text, ['Claim gift box']);
    const clock = { t: 1000 };
    const h = coreHarness(live.doc, clock);
    confirmSight(h, { kind: 'gift', cx: 100, cy: 200, w: 108, h: 50, colored: 0.08, gdark: 0.2 }, 1000);
    const acted = h.api.tryClearGift(1100);
    assert.equal(h.clicks.length, 0, text + ' must not be clicked');
    if (reason === 'paid-dialog') {
      assert.equal(h.F.gift.blockedReason, 'paid-dialog');
    } else {
      assert.equal(acted, true, 'a profile dialog blocks the water, not just the claim');
      assert.equal(h.F.gift.blocked, false, 'the profile hold owns the pause');
    }
  }
});

test('a player name tag never holds the run, however long it sits there', () => {
  const clock = { t: 1000 };
  const h = coreHarness(makeDoc([]), clock);
  // The live bug: a crowded town, a name tag with opaque text, and a run that paused forever.
  const tag = { glyph: false, via: 'box', w: 70, h: 28, colored: 0.03, art: { ok: false } };
  for (let t = 1000; t <= 60_000; t += 250) h.api.noteRefusedBubble(tag, t);
  assert.equal(h.F.giftBlocked, false, 'a name tag is not a gift box');
  assert.equal(h.F.giftOpen, false, 'nothing was opened, so nothing may pause');
  assert.ok(h.F.giftStats.tagRefused > 0, 'the refusal is counted for the probe');
  assert.ok(h.F.giftStats.artRejected > 0, 'the non-gift art is counted separately');
});

test('a neutral name tag cannot hold even over art that reads as a box', () => {
  const clock = { t: 1000 };
  const h = coreHarness(makeDoc([]), clock);
  // The bubble's own ink must be saturated too. Neutral dark text is a tag at any size, and the
  // art band below a tag is the player, not wrapping.
  const tag = { glyph: false, via: 'box', w: 70, h: 28, colored: 0, gdark: 0.26, art: { ok: true } };
  for (let t = 1000; t <= 60_000; t += 250) h.api.noteRefusedBubble(tag, t);
  assert.equal(h.F.giftBlocked, false, 'a neutral tag never becomes a gift hold');
  assert.equal(h.F.giftOpen, false);
});

test('a gift-shaped bubble over box art still holds after five seconds', () => {
  const clock = { t: 1000 };
  const h = coreHarness(makeDoc([]), clock);
  const box = { glyph: false, via: 'box', w: 108, h: 50, colored: 0.08, gdark: 0.02, art: { ok: true } };
  h.api.noteRefusedBubble(box, 1000);
  h.api.noteRefusedBubble(box, 4000);
  assert.equal(h.F.giftBlocked, false, 'five seconds have not elapsed yet');
  h.api.noteRefusedBubble(box, 6001);
  assert.equal(h.F.giftBlocked, true);
  assert.equal(h.F.gift.blockedReason, 'prompt-unreadable');
  assert.equal(h.F.giftOpen, true);
});

test('a hold at one spot is not inherited by a different box', () => {
  const clock = { t: 1000 };
  const h = coreHarness(makeDoc([]), clock);
  const box = { glyph: false, via: 'box', w: 108, h: 50, colored: 0.08, gdark: 0.02, art: { ok: true } };
  h.api.noteRefusedBubble(box, 1000);
  h.api.noteRefusedBubble(box, 4000);
  h.api.noteRefusedBubble({ glyph: false, via: 'box', w: 108, h: 50, cx: 900, cy: 300, colored: 0.08, gdark: 0.02, art: { ok: true } }, 4500);
  assert.equal(h.F.giftBlocked, false, 'a new spot restarts the five-second clock');
  h.api.noteRefusedBubble({ glyph: false, via: 'box', w: 108, h: 50, cx: 900, cy: 300, colored: 0.08, gdark: 0.02, art: { ok: true } }, 9601);
  assert.equal(h.F.giftBlocked, true, 'the new spot holds after its own five seconds of sightings');
});

test('skipGift ignores the candidate for ten minutes and releases the hold', () => {
  const clock = { t: 1000 };
  const h = coreHarness(makeDoc([]), clock);
  const prompt = { kind: 'gift', cx: 100, cy: 200, w: 108, h: 50, colored: 0.08, gdark: 0.2, via: 'box' };
  confirmSight(h, prompt, clock.t);
  assert.equal(h.F.giftOpen, true, 'the box is holding the water');
  assert.equal(h.api.skipGift(clock.t), true);
  assert.equal(h.F.giftOpen, false, 'the hold is released');
  assert.equal(h.F.gift.stage, 'none');
  assert.ok(h.F.giftSkip && h.F.giftSkip.key === null, 'with no dialog up the box itself is skipped');
  assert.equal(h.api.giftIgnored(prompt, clock.t + 1000), true, 'the same box is ignored');
  assert.equal(h.api.giftIgnored(prompt, clock.t + 601000), false, 'the ignore expires after ten minutes');
  assert.equal(h.F.giftStats.skipped, 1);
});

test('Skip releases a stuck dialog instead of re-blocking on the next frame', () => {
  const live = giftDialog('Gift box — a rare fish lure', ['Claim gift box']);
  const clock = { t: 1000 };
  const h = coreHarness(live.doc, clock);
  const prompt = { kind: 'gift', cx: 100, cy: 200, w: 108, h: 50, colored: 0.08, gdark: 0.2, via: 'box' };
  confirmSight(h, prompt, clock.t);
  assert.equal(h.api.tryClearGift(1100), true);
  assert.equal(h.F.giftBlocked, true, 'the claim path refuses a non-Town-Key reward');
  assert.equal(h.F.gift.blockedReason, 'claim-not-town-key');
  assert.ok(h.F.gift.lastDialog && h.F.gift.lastDialog.key, 'the blocked dialog is recorded');

  assert.equal(h.api.skipGift(1200), true);
  assert.equal(h.F.giftOpen, false, 'the hold is released');
  assert.ok(h.F.giftSkip && h.F.giftSkip.until > 1200, 'the exact dialog is remembered');

  assert.equal(h.api.tryClearGift(1300), true, 'a dialog we were told to skip keeps the input off the water');
  assert.equal(h.F.giftBlocked, false, 'but it is never reported as a blocked box');
  assert.equal(h.F.giftOpen, false, 'and the session is not paused');
  assert.equal(h.clicks.length, 0, 'nothing is clicked');

  clock.t = 1200 + 600001;
  h.api.tryClearGift(clock.t);
  assert.equal(h.F.giftBlocked, true, 'after the window the dialog is handled honestly again');
  assert.equal(h.F.giftSkip, null, 'the expired window is dropped');
});

test('a dialog that opens after Skip is held, not re-blocked', () => {
  // Skip pressed on the prompt before the box had a dialog: the window has no key, so a card that
  // opens a frame later must not set the blocked hold the owner just escaped.
  const live = giftDialog('Gift box — a rare fish lure', ['Claim gift box']);
  const clock = { t: 1000 };
  const h = coreHarness(live.doc, clock);
  h.F.giftSkip = { key: null, until: clock.t + 600000 };
  assert.equal(h.api.tryClearGift(1100), true, 'the refused card still keeps input off the water');
  assert.equal(h.F.giftBlocked, false, 'but the run is not told it is blocked');
  assert.equal(h.F.giftOpen, false, 'and the session is not paused');
  assert.equal(h.clicks.length, 0, 'nothing is clicked');
  // A Town-Key card in the same window is real progress, not a trap, so it is still claimed.
  const key = giftDialog('Starter gift — a Town Key for your town', ['Claim gift box']);
  const real = coreHarness(key.doc, clock);
  real.F.giftSkip = { key: null, until: clock.t + 600000 };
  assert.equal(real.api.tryClearGift(1200), true);
  assert.equal(real.clicks.length, 1, 'a claimable Town Key is not suppressed by Skip');
  assert.equal(real.F.gift.stage, 'claim');
});

test('Skip records the dialog on screen, not a stale cached one', () => {
  const live = giftDialog('Gift box — a rare fish lure', ['Claim gift box']);
  const clock = { t: 1000 };
  const h = coreHarness(live.doc, clock);
  const prompt = { kind: 'gift', cx: 100, cy: 200, w: 108, h: 50, colored: 0.08, gdark: 0.2, via: 'box' };
  confirmSight(h, prompt, clock.t);
  assert.equal(h.api.tryClearGift(1100), true);
  // The cache can be one frame behind; skipping its key would let the live dialog re-block.
  h.F.gift.lastDialog = { key: 'stale|open|Open', visible: true };
  const fresh = GIFT.readGiftDialog(live.doc);
  assert.ok(fresh && fresh.key && fresh.key !== 'stale|open|Open');
  assert.equal(h.api.skipGift(1200), true);
  assert.equal(h.F.giftSkip.key, fresh.key, 'the dialog on screen wins');
  assert.equal(h.api.tryClearGift(1300), true);
  assert.equal(h.F.giftBlocked, false, 'and it cannot re-block');
  assert.equal(h.F.giftOpen, false);
});

test('the gift probe exposes the dialog controls, box point and bounded counters', () => {
  const live = giftDialog('Gift box — open it', ['Open gift box']);
  const F = {
    version: 'test-build',
    gift: Object.assign(emptyGift(), {
      stage: 'open', openTries: 1, boxTries: 1, actionTries: 2, claimTries: 0, lastActAt: 1000,
      dialogKey: 'cozy-giftbox-scroll|Gift box|Open gift box',
    }),
    giftOpen: true, giftBlocked: false, needsSeat: true,
    lastBubble: { cx: 100, cy: 200, w: 108, h: 50, via: 'box', glyph: true, gdark: 0.2, gsoft: 0.1, colored: 0.08, kind: 'gift' },
    giftHistory: [{
      at: 1000, taps: 1, dialogSeen: false, endedAt: 3501, outcome: 'ignored:no-dialog',
      candidate: { cx: 100, cy: 200, w: 108, h: 50, via: 'box' },
    }],
    giftIgnores: [{ cx: 100, cy: 200, w: 108, h: 50, until: 601000, misses: 1, why: 'no-dialog' }],
    profileOpen() { return false; },
  };
  const ctx = {
    F,
    document: live.doc,
    window: { innerWidth: 1000, innerHeight: 800, devicePixelRatio: 1 },
    uiCanvas: null,
    readGiftDialog: GIFT.readGiftDialog,
    emptyGiftStats: () => ({ skipped: 0, tagRefused: 0, artRejected: 0 }),
    now: () => 1000,
  };
  vm.runInNewContext(method('giftProbe') + '\nthis.api = F.giftProbe;', ctx);

  const probe = ctx.api();
  assert.equal(probe.version, 'test-build');
  assert.equal(probe.dialog.open.text, 'Open gift box');
  assert.equal(probe.dialog.controls[0].text, 'Open gift box');
  assert.equal(probe.dialog.controls[0].className, '');
  assert.equal(probe.candidate.boxPoint.x, 100);
  assert.equal(probe.candidate.boxPoint.y, 280, 'the fallback point is below the OPEN! bubble');
  assert.equal(probe.gift.stage, 'open');
  assert.equal(probe.gift.openTries, 1);
  assert.equal(probe.gift.boxTries, 1);
  assert.equal(probe.gift.actionTries, 2);
  assert.equal(probe.history.length, 1, 'the probe exposes the bounded episode history');
  assert.equal(probe.history[0].candidate.w, 108);
  assert.equal(probe.history[0].outcome, 'ignored:no-dialog');
  assert.equal(probe.ignored.length, 1, 'the probe exposes active ignore signatures');
  assert.equal(probe.ignored[0].until, 601000);
  assert.equal(probe.ignored[0].why, 'no-dialog');
});

test('loop order: an ignored gift candidate is never tapped and never clears needsSeat', () => {
  const calls = [];
  const F = {
    running: true, paused: false, hidden: false, opts: { maxMinutes: 0 },
    stats: {}, startedAt: 0, lastTickAt: 0, lastPress: 0, lastBubbleAt: 0,
    pendingWin: null, attempt: null, geo: null, giftOpen: false, giftBlocked: false, needsSeat: true,
  };
  LOOP.stepFrame(F, 1000, {
    isVisible: () => true,
    tryClearGift: () => false,
    findBubble: () => { calls.push('bubble'); return { kind: 'gift', cx: 742, cy: 333, w: 46, h: 65 }; },
    giftIgnored: () => { calls.push('ignored'); return true; },
    noteGiftPrompt: () => { calls.push('noteGiftPrompt'); return true; },
    tap: () => { calls.push('tap'); return true; },
    space: () => { calls.push('space'); return true; },
    clearResultMissing: () => {}, markResultMissing: () => {},
    resolveAttempt: () => null, startAttempt: () => null,
    bubbleConfirmed: () => true, noteBubbleTap: () => {}, noteRefusedBubble: () => {}, log: () => {},
  });
  assert.deepEqual(calls, ['bubble', 'ignored'], 'the ignored bubble is not a prompt and is not a cast tap');
  assert.equal(F.needsSeat, true, 'an ignored gift must not prove a seat');
});

test('loop order: a gift prompt is handled before any cast, and giftOpen blocks the water', () => {
  const calls = [];
  function makeCore() {
    return {
      running: true, paused: false, hidden: false, opts: { maxMinutes: 0, bubbleDebounceMs: 0, lossGraceMs: 2500, castRungResetMs: 10000 },
      stats: {}, startedAt: 0, lastTickAt: 0, lastPress: 0, lastBubbleAt: 0, lastBubble: null,
      pendingWin: null, attempt: null, geo: null, cardWait: null, textCardAt: 0, lastCard: 0, cardScan: 0,
      needsSeat: true, giftOpen: true, giftBlocked: false,
      bubbleMiss: 0, bubblePrev: null, dialAnyFail: 0, dialAnyAt: 0,
    };
  }
  const io = {
    isVisible: () => true,
    findBubble: () => { calls.push('findBubble'); return { cx: 100, cy: 200, w: 108, h: 50, via: 'box', kind: 'cast', glyph: true }; },
    tryClearGift: () => { calls.push('tryClearGift'); return false; },
    noteGiftPrompt: () => { calls.push('noteGiftPrompt'); return false; },
    noteRefusedBubble: () => calls.push('noteRefusedBubble'),
    tap: () => { calls.push('tap'); return true; },
    space: () => { calls.push('space'); return true; },
    clearResultMissing: () => {},
    markResultMissing: () => {},
    resolveAttempt: () => null,
    startAttempt: () => null,
    bubbleConfirmed: () => true,
    noteBubbleTap: () => {},
    log: () => {},
    setTimeout: () => 1,
    clearTimeout: () => {},
  };
  const F = makeCore();
  LOOP.stepFrame(F, 1000, io);
  assert.deepEqual(calls, ['tryClearGift', 'findBubble', 'noteGiftPrompt'], 'no cast path while a gift is known');
  assert.equal(F.stats.bubbles || 0, 0);
  assert.equal(F.needsSeat, true, 'a gift must not pretend the character is seated');

  calls.length = 0;
  F.giftOpen = false;
  F.needsSeat = true;
  LOOP.stepFrame(F, 2000, io);
  assert.ok(calls.includes('tap'), 'a normal cast prompt still taps');
  assert.equal(F.needsSeat, false, 'a real cast prompt is proof of a seat');
});

test('loop order: an acted-on claim prevents the bubble scan and all casting input', () => {
  const calls = [];
  const F = {
    running: true, paused: false, hidden: false, opts: { maxMinutes: 0 },
    stats: {}, startedAt: 0, lastTickAt: 0, lastPress: 0, lastBubbleAt: 0,
    pendingWin: null, attempt: null, geo: null, giftOpen: true, giftBlocked: false, needsSeat: true,
  };
  LOOP.stepFrame(F, 1000, {
    isVisible: () => true,
    tryClearGift: () => { calls.push('clear'); return true; },
    findBubble: () => { calls.push('bubble'); return null; },
    tap: () => { calls.push('tap'); return true; },
    space: () => { calls.push('space'); return true; },
    clearResultMissing: () => {}, markResultMissing: () => {},
    resolveAttempt: () => null, startAttempt: () => null,
    bubbleConfirmed: () => true, noteBubbleTap: () => {}, noteGiftPrompt: () => false,
    noteRefusedBubble: () => {}, log: () => {},
  });
  assert.deepEqual(calls, ['clear']);
  assert.equal(F.stats.bubbles || 0, 0);
});

/* ---- session hold ------------------------------------------------------------------------ */

test('a gift box pauses the clock, outranks the seat fact, and releases its hold when cleared', () => {
  let { state } = SESSION.reduce(SESSION.createState(), { type: 'start', at: T0 });
  ({ state } = tick(state, T0 + 60_000));
  assert.equal(state.fishingMs, 60_000);
  const r = tick(state, T0 + 120_000, { gift: true, seat: true });
  assert.equal(r.state.phase, 'paused');
  assert.equal(r.state.pauseReason, 'gift', 'the gift outranks the seat watchdog');
  assert.equal(r.state.fishingMs, 60_000, 'the gift wait burns no fishing time');
  assert.deepEqual(r.actions.map(a => a.type), ['holdCasts', 'persist']);
  assert.deepEqual(r.actions[0], { type: 'holdCasts', on: true });

  const later = tick(r.state, T0 + 20 * 60_000, { gift: true, seat: true });
  assert.equal(later.state.phase, 'paused');
  assert.equal(later.state.fishingMs, 60_000, 'twenty minutes on the box add nothing');

  const back = tick(later.state, T0 + 21 * 60_000, { gift: false, seat: true });
  assert.equal(back.state.phase, 'running');
  assert.equal(back.state.pauseReason, null);
  assert.deepEqual(back.actions[0], { type: 'holdCasts', on: false }, 'clearing the gift frees the casts');
  const seated = tick(back.state, T0 + 22 * 60_000, { gift: false, seat: false });
  assert.equal(seated.state.fishingMs, 120_000, 'fishing time resumes after the box');
});

test('a gift that never clears stops as gift-blocked after thirty minutes', () => {
  let { state } = SESSION.reduce(SESSION.createState(), { type: 'start', at: T0 });
  const held = tick(state, T0 + 1000, { gift: true });
  assert.equal(held.state.pauseReason, 'gift');
  const capped = tick(held.state, T0 + 1000 + 30 * 60_000 + 1, { gift: true });
  assert.equal(capped.state.phase, 'cooldown');
  assert.equal(capped.state.stopReason, 'gift-blocked');
  assert.ok(capped.actions.some(a => a.type === 'stopCore'));
});

test('a focus hold takes over a gift and releases the gift cast hold', () => {
  let { state } = SESSION.reduce(SESSION.createState(), { type: 'start', at: T0 });
  const held = tick(state, T0 + 1000, { gift: true });
  const focus = tick(held.state, T0 + 2000, { gift: true, focus: true });
  assert.equal(focus.state.pauseReason, 'focus');
  assert.deepEqual(focus.actions[0], { type: 'holdCasts', on: false });
  assert.ok(!focus.actions.some(a => a.type === 'resumeCore'));
});

/* ---- panel and doctor -------------------------------------------------------------------- */

test('doctor names the gift before it names a generic pause or a missing seat', () => {
  const base = {
    running: true, paused: false, hidden: false, stalled: false, postRender: true,
    snapshot: { gl: 100, canvas2d: 0 }, readback: { canvas2d: 0 }, longtasks: { inLast10s: 0, maxMs: 10 },
    worstFrameMs: 50, needsSeat: true, sincePromptMs: 5000, sinceDialMs: 60000,
    accepted: 0, rejected: 0, dials: 0, held: 0, forced: 0, holdPassesMax: 0,
  };
  assert.equal(D.doctor(Object.assign({}, base, { giftOpen: true, giftStage: 'prompt' })).verdict, 'gift-clearing');
  assert.equal(D.doctor(Object.assign({}, base, { giftOpen: true, giftBlocked: true, giftStage: 'blocked' })).verdict, 'gift-blocked');
  assert.equal(D.doctor(base).verdict, 'not-seated');
});

test('the panel carries the gift fact, suppresses the chair note, and shows its own banner', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'panel.js'), 'utf8');
  const block = src.slice(src.indexOf('function seatNoteFor('), src.indexOf('function render()'));
  const sandbox = { diagMemo: { gift: { valid: false }, rowFormats: 0 } };
  vm.runInNewContext(block + '\nthis.seatNoteFor = seatNoteFor; this.giftNoteFor = giftNoteFor; this.giftBannerDiag = giftBannerDiag;'
    + '\nthis.giftDiagText = giftDiagText; this.giftExportDiag = giftExportDiag;', sandbox);
  const gift = { gift: { open: true, stage: 'blocked', blocked: true, reason: 'claim-not-town-key' }, needsSeat: true, giftBlocked: true };
  assert.equal(sandbox.seatNoteFor(gift, 'running', false), '', 'a gift must not show the chair note');
  assert.match(sandbox.giftNoteFor(gift, 'running', false), /claim it yourself/);
  assert.match(sandbox.giftNoteFor({ gift: { open: true, stage: 'claim', blocked: false } }, 'paused', false), /claiming the Town Key/);
  assert.equal(sandbox.giftNoteFor(gift, 'running', true), '', 'focus owns the banner');
  assert.equal(sandbox.giftNoteFor({ gift: { open: false } }, 'running', false), '');

  const diag = sandbox.giftBannerDiag({
    gift: {
      stage: 'open', reason: 'gift-open',
      dialog: { text: 'Gift box — open it', controls: [
        { text: 'Open gift box', className: 'cozy-btn primary' },
        { text: 'Claim gift box', className: 'cozy-btn' },
      ] },
      prompt: { cx: 100, cy: 200, w: 108, h: 50 },
      boxPoint: { x: 100, y: 280 },
    },
  });
  assert.match(diag, /controls=Open gift box \[cozy-btn\], Claim gift box \[cozy-btn\]/, 'the banner names the dialog controls and classes');
  assert.match(diag, /prompt=100,200,108,50/, 'the banner carries the prompt rect');
  assert.match(diag, /box=100,280/, 'the banner carries the fallback box point');
  assert.equal(sandbox.giftBannerDiag({}), '', 'no gift fact means no diagnostic');
  assert.ok(src.includes("ui.banner.title = giftDiag ? 'gift diagnostics — ' + giftDiag : ''"), 'the banner exposes the diagnostic as its title');

  // The pane and the exported run report carry the same raw facts the banner shows: the reason
  // token and the dialog text the classifier actually read. Without them a stuck TownKey report
  // cannot say which dialog or which control was on screen.
  const held = {
    gift: {
      open: true, blocked: true, stage: 'blocked', reason: 'claim-not-town-key',
      dialog: { text: 'Gift box — claim your Town Key', controls: [
        { text: 'Claim Town Key', className: 'cozy-btn primary' },
        { text: 'Close', className: 'cozy-btn ghost' },
      ] },
      blockedMs: 4200, retries: 1, escaped: true, escapeReason: 'claim-click-failed',
    },
  };
  const line = sandbox.giftDiagText(held);
  assert.match(line, /^gift: blocked/, 'the Diagnostics line names the blocked state');
  assert.match(line, /reason=claim-not-town-key/, 'the raw reason token is in the copy');
  assert.match(line, /dialog="Gift box — claim your Town Key"/, 'the dialog text the classifier read is in the copy');
  assert.match(line, /controls=Claim Town Key \[cozy-btn\], Close \[cozy-btn\]/, 'the control labels and classes are in the copy');
  assert.match(line, /age=4s/, 'the block age is in the copy');
  assert.match(line, /retries=1/, 'the one granted retry is in the copy');
  assert.match(line, /escaped=claim-click-failed/, 'the escape reason is in the copy');
  assert.equal(sandbox.giftDiagText({ gift: { open: false } }), '', 'no hold means no Diagnostics line');
  assert.equal(sandbox.giftDiagText({}), '');
  assert.equal(sandbox.giftDiagText(null), '');

  const exported = sandbox.giftExportDiag(held.gift);
  assert.equal(exported.blocked, true);
  assert.equal(exported.reason, 'claim-not-town-key');
  assert.match(exported.dialog, /Town Key/);
  assert.equal(exported.controls.length, 2);
  assert.equal(exported.blockedMs, 4200);
  assert.equal(exported.retries, 1);
  assert.equal(exported.escaped, true);
  assert.equal(exported.escapeReason, 'claim-click-failed');
  assert.equal(sandbox.giftExportDiag(null), null);
  assert.match(src, /giftExportDiag\(st && st\.gift\)/, 'exportRun() carries the gift facts');
  assert.match(src, /ui\.diagGift/, 'the Diagnostics pane owns a gift line');
  assert.match(src, /renderDiagGift\(status\)/, 'the pane paints the gift line from live status');

  assert.ok(src.includes('giftNote || seatNote'), 'the gift note outranks the chair note');
  assert.ok(src.includes('host.dataset.gift = \'1\''), 'the gift state is observable outside the closed root');
  assert.ok(src.includes('gift: !!(status && status.giftOpen)'), 'the live reducer tick carries the gift fact');
  assert.ok(src.includes("giftStuck: !!(status && status.giftEscaped)"), 'the tick carries the escape');
  assert.ok(src.includes("'gift-blocked': 'the gift box could not be cleared'"), 'the stop copy names the real failure');
  assert.match(src, /\.banner\.gift\{/, 'the gift banner has its own style');
});

test('the core never returns a gift candidate through the generic cast gate', () => {
  assert.match(CORE, /function tagBubble\(b\)/);
  assert.match(CORE, /kind = classifyGiftPrompt\(b, art\)/, 'the box art is corroborated before a tap');
  assert.match(CORE, /function giftArtSample\(b\)/);
  assert.match(CORE, /F\.noteGiftPrompt = function \(b, t\)/);
  assert.match(CORE, /if \(g\.sightN < 2\)/, 'a gift tap needs a repeated sighting');
  assert.match(CORE, /F\.skipGift = function \(t\)/);
  assert.match(CORE, /click-close/);
  assert.match(CORE, /F\.tryClearGift = function \(t\)/);
  assert.match(CORE, /F\.noteRefusedBubble = function \(b, t\)/);
  assert.match(CORE, /if \(b\.via !== 'box' \|\| !near \|\| !colored\)/, 'a hold needs a prompt box, a gift shape and saturated ink');
  assert.match(CORE, /if \(!art \|\| art\.ok !== true\)/, 'and it needs positively wrapping art');
  assert.match(CORE, /var colored = Number\(b\.colored\) >= 0\.02/, 'the refused bubble carries its own ink proof');
  assert.match(LOOP_SRC, /if \(tryClearGift\(t\)\) return;/);
  assert.match(LOOP_SRC, /const ignoredGift = !!\(b && giftIgnored\(b, t\)\);/);
  assert.match(LOOP_SRC, /if \(b && !ignoredGift && noteGiftPrompt\(b, t\)\) return;/);
  assert.match(LOOP_SRC, /if \(F\.giftOpen\) return;/);
});

/* ---- 3.9.90: tolerant controls, bounded holds, and the unreadable-art probe ---------------- */

test('control labels are matched by words, not exact strings, and upsells are refused', () => {
  const kind = (text) => GIFT.controlKind(makeEl({ text }));
  assert.equal(kind('Claim  Gift-Box!'), 'claim');
  assert.equal(kind('claim the gift box'), 'claim');
  assert.equal(kind('Collect your reward'), 'claim');
  assert.equal(kind('Receive'), 'claim');
  assert.equal(kind('Claim Cozier'), '', 'an upsell is never a gift claim');
  assert.equal(kind('Claim 500 coins'), '', 'a currency number is not a Town Key gift');
  assert.equal(kind('Subscribe'), '');
  assert.equal(kind('Open'), 'open');
  assert.equal(kind('Open Gift'), 'open');
  assert.equal(kind('Close'), 'close');
  assert.equal(kind('Got it'), 'close');
  assert.equal(kind('Play'), '');
  const aria = makeEl({ text: '' });
  aria.getAttribute = (name) => (name === 'aria-label' ? 'Claim gift box' : null);
  assert.equal(GIFT.controlKind(aria), 'claim', 'aria-label is read when the text is empty');
  assert.equal(GIFT.normalizeLabel('  Claim   Gift-Box! '), 'claim gift box');
});

test('clampBand keeps a sampled band inside the UI canvas', () => {
  assert.deepEqual(GIFT.clampBand({ x: -10, y: 90, w: 50, h: 30 }, 200, 100), { x: 0, y: 70, w: 50, h: 30 });
  assert.deepEqual(GIFT.clampBand({ x: 180, y: 90, w: 50, h: 30 }, 200, 100), { x: 150, y: 70, w: 50, h: 30 });
  assert.deepEqual(GIFT.clampBand({ x: 10, y: 10, w: 500, h: 500 }, 200, 100), { x: 0, y: 0, w: 200, h: 100 });
  assert.equal(GIFT.clampBand(null, 200, 100), null);
  assert.deepEqual(GIFT.clampBand({ x: 1, y: 2, w: 3, h: 4 }, 0, 0), { x: 1, y: 2, w: 3, h: 4 }, 'no canvas means no clamp');
});

test('an unreadable gift-shaped prompt is probed for 2.5 s, then left to cast for 30 s', () => {
  const clock = { t: 5000 };
  const h = coreHarness(makeDoc([]), clock);
  const b = { kind: 'gift?', cx: 300, cy: 400, w: 108, h: 50, glyph: true, colored: 0, gdark: 0.002, via: 'box' };
  assert.equal(h.api.noteGiftPrompt(b, 5000), true);
  assert.equal(h.taps.length, 0, 'a probe never taps');
  assert.equal(h.F.giftOpen, false, 'a probe never pauses the session');
  assert.equal(h.F.gift.suspects, 1);
  assert.equal(h.api.noteGiftPrompt(b, 6000), true);
  assert.equal(h.api.noteGiftPrompt(b, 7500), false, 'the hold expires at 2.5 s');
  assert.equal(h.F.gift.suspectUntil, 37500);
  assert.equal(h.api.noteGiftPrompt(b, 8000), false, 'the spot casts during the cooldown');
  assert.equal(h.api.noteGiftPrompt(b, 37600), true, 'the cooldown ending restarts one probe');
  assert.equal(h.F.gift.suspects, 1, 'the same spot is not counted as a new suspect');
  const other = { kind: 'gift?', cx: 700, cy: 400, w: 108, h: 50 };
  assert.equal(h.api.noteGiftPrompt(other, 37700), true);
  assert.equal(h.F.gift.suspects, 2);
  assert.ok(h.logs.some((l) => l.msg === 'gift suspect expired'));
  assert.ok(h.logs.some((l) => l.msg === 'gift suspect'));
});

test('a blocked hold re-plans and recovers when the dialog changes under it', () => {
  const live = giftDialog('Starter gift — a Town Key for your town', ['Claim gift box']);
  const clock = { t: 10000 };
  const h = coreHarness(live.doc, clock);
  h.F.gift = Object.assign(emptyGift(), {
    blocked: true, blockedReason: 'claim-click-failed', blockedAt: clock.t - 3000, stage: 'blocked',
  });
  h.F.giftOpen = true; h.F.giftBlocked = true;
  assert.equal(h.api.tryClearGift(clock.t), true);
  assert.equal(h.clicks.length, 1, 'the late claim is pressed once');
  assert.equal(h.F.gift.blocked, false);
  assert.equal(h.F.gift.stage, 'claim');
  assert.ok(h.logs.some((l) => l.msg === 'gift hold recovered' && l.extra.ageMs === 3000));
});

test('a capped hold gets exactly one extra attempt at 30 s', () => {
  const live = giftDialog('Starter gift — a Town Key for your town', ['Claim gift box']);
  const clock = { t: 40000 };
  const h = coreHarness(live.doc, clock);
  h.F.gift = Object.assign(emptyGift(), {
    blocked: true, blockedReason: 'gift-action-attempts', blockedAt: clock.t - 31000,
    actionTries: 3, retryUsed: false, stage: 'blocked',
  });
  h.F.giftOpen = true; h.F.giftBlocked = true;
  assert.equal(h.api.tryClearGift(clock.t), true);
  assert.equal(h.F.gift.retries, 1);
  assert.equal(h.F.gift.retryUsed, true);
  assert.equal(h.clicks.length, 1);
  assert.equal(h.F.gift.actionTries, 3, 'cap-1 then the click increments it');
  assert.ok(h.logs.some((l) => l.msg === 'gift hold retry'));
  clock.t += 31000;
  h.F.gift.blocked = true; h.F.gift.blockedReason = 'gift-action-attempts'; h.F.gift.blockedAt = clock.t;
  assert.equal(h.api.tryClearGift(clock.t), true);
  assert.equal(h.clicks.length, 1, 'no second retry');
  assert.equal(h.F.gift.blocked, true);
});

test('a hold that cannot be finished escapes at 180 s without pressing anything', () => {
  const live = giftDialog('Cozier gift box — subscribe for $4.99', ['Claim gift box']);
  const clock = { t: 200000 };
  const h = coreHarness(live.doc, clock);
  h.F.gift = Object.assign(emptyGift(), {
    blocked: true, blockedReason: 'click-budget', blockedAt: clock.t - 180001, clicks: 6,
    candidate: { cx: 300, cy: 400, w: 108, h: 50 }, stage: 'blocked',
  });
  h.F.giftOpen = true; h.F.giftBlocked = true;
  assert.equal(h.api.tryClearGift(clock.t), true);
  assert.equal(h.clicks.length, 0, 'never press into a dialog it cannot finish');
  assert.equal(h.F.gift.escaped, true);
  assert.equal(h.F.gift.stage, 'escaped');
  assert.equal(h.F.gift.escapeReason, 'click-budget');
  assert.ok(h.logs.some((l) => l.msg === 'gift escape' && l.extra.dialog));
});

test('a hold with no dialog left ends by ignoring the box', () => {
  const clock = { t: 300000 };
  const h = coreHarness(makeDoc([]), clock);
  const cand = { cx: 300, cy: 400, w: 108, h: 50, colored: 0.08, gdark: 0.2 };
  h.F.gift = Object.assign(emptyGift(), {
    blocked: true, blockedReason: 'open-attempts', blockedAt: clock.t - 180001, candidate: cand, stage: 'blocked',
  });
  h.F.giftOpen = true;
  assert.equal(h.api.tryClearGift(clock.t), false);
  assert.equal(h.F.giftOpen, false, 'the hold is released');
  assert.equal(h.F.gift.stage, 'none');
  assert.equal(h.F.giftIgnores.length, 1);
  assert.equal(h.F.giftIgnores[0].cx, 300);
  assert.ok(h.logs.some((l) => l.msg === 'gift escape' && l.extra.dialog === false));
});

test('the per-box control budget is six attempts, including failed ones', () => {
  const live = giftDialog('Starter gift — a Town Key for your town', ['Claim gift box']);
  const clock = { t: 60000 };
  const h = coreHarness(live.doc, clock);
  h.F.gift = Object.assign(emptyGift(), { stage: 'claim', clicks: 6 });
  h.F.giftOpen = true;
  assert.equal(h.api.tryClearGift(clock.t), true);
  assert.equal(h.clicks.length, 0);
  assert.equal(h.F.gift.blocked, true);
  assert.equal(h.F.gift.blockedReason, 'click-budget');
  assert.equal(h.F.gift.blockedAt, clock.t);
});
