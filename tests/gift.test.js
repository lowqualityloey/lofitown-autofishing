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
 * @param {{ text?: string, className?: string, hidden?: boolean, style?: Record<string, any> }} [o]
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
    getAttribute() { return null; },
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

/** A visible gift claim dialog: title text plus its exact button labels. */
function giftDialog(text, labels, over) {
  const root = makeEl({ text: text, className: 'cozy-giftbox-scroll', style: over });
  const buttons = (labels || []).map((label) => makeEl({ text: label }));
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
  assert.equal(h.api.noteGiftPrompt({ kind: 'gift', cx: 100, cy: 200, w: 108, h: 50, colored: 0.08, gdark: 0.2 }, 1000), true);
  assert.equal(h.taps.length, 1, 'the prompt tap is the first action');
  assert.equal(h.api.tryClearGift(1499), true);
  assert.equal(h.clicks.length, 0, 'the first Open stays inside the 1.5 s gap');
  assert.equal(h.api.tryClearGift(2500), true);
  assert.equal(h.clicks.length, 1, 'the Open is clicked after the gap');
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
    refusedAt: 0, refusedSeenAt: 0, dialogKey: '', lastDialog: null, lastDomAt: 0, dialogSeen: false,
    giftIgnores: [], giftHistory: [], giftEpisode: null,
  };
}

function coreHarness(doc, clock) {
  const taps = [], clicks = [], logs = [];
  const F = {
    running: true, paused: false, needsSeat: false, giftOpen: false, giftBlocked: false,
    gift: emptyGift(),
    giftIgnores: [], giftHistory: [], giftEpisode: null,
    opts: { giftOpenGapMs: 0, giftActionGapMs: 0, giftOpenTries: 3, giftPromptFreshMs: 2500, giftUnreadableMs: 5000, giftIgnoreMs: 600000 },
    profileOpen() { return false; },
    pressElement(el) { clicks.push(el); return true; },
    clickElement(el) { clicks.push(el); return true; },
  };
  const ctx = {
    F,
    document: doc,
    now: () => clock.t,
    tap: (x, y) => { taps.push({ x, y }); return true; },
    L: (msg, extra) => logs.push({ msg, extra }),
    readGiftDialog: GIFT.readGiftDialog,
    planGiftClear: GIFT.planGiftClear,
    sameCandidate: GIFT.sameCandidate,
    emptyGiftState: emptyGift,
  };
  const src = ['readGift', 'tryClearGift', 'noteGiftPrompt', 'noteRefusedBubble', 'clearGift', 'ignoreGiftCandidate', 'endGiftEpisode', 'giftIgnored'].map(method).join('\n');
  vm.runInNewContext(src + '\nthis.api = { readGift: F.readGift, tryClearGift: F.tryClearGift, noteGiftPrompt: F.noteGiftPrompt, noteRefusedBubble: F.noteRefusedBubble, clearGift: F.clearGift, ignoreGiftCandidate: F.ignoreGiftCandidate, endGiftEpisode: F.endGiftEpisode, giftIgnored: F.giftIgnored };', ctx);
  return { F, api: ctx.api, taps, clicks, logs };
}

test('the real core opens the prompt, claims one Town Key, and releases the hold', () => {
  const live = giftDialog('Starter gift — a Town Key for your town', ['Claim gift box']);
  const clock = { t: 1000 };
  const h = coreHarness(live.doc, clock);
  const prompt = { kind: 'gift', cx: 100, cy: 200, w: 108, h: 50, colored: 0.08, gdark: 0.2, via: 'box' };

  assert.equal(h.api.noteGiftPrompt(prompt, clock.t), true);
  assert.equal(h.taps.length, 1, 'the prompt is tapped once');
  assert.equal(h.F.giftOpen, true);
  assert.equal(h.F.gift.stage, 'prompt');

  // The dialog is now up. A Town Key is the only claim this path may press.
  clock.t = 1100;
  assert.equal(h.api.tryClearGift(clock.t), true);
  assert.equal(h.clicks.length, 1, 'one exact Claim control, once');
  assert.equal(h.F.gift.stage, 'claim');
  assert.equal(h.F.giftBlocked, false);

  // The dialog closes; after the settle window the hold clears and normal fishing can resume.
  live.doc.querySelectorAll = () => [];
  clock.t = 2200;
  assert.equal(h.api.tryClearGift(clock.t), false);
  assert.equal(h.F.giftOpen, false);
  assert.equal(h.F.gift.stage, 'none');
  assert.equal(h.clicks.length, 1, 'a stale dialog is never clicked twice');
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

test('a fruitless 46x65 candidate is remembered after one tap and no dialog', () => {
  const clock = { t: 1000 };
  const h = coreHarness(makeDoc([]), clock);
  const blob = { kind: 'gift', cx: 742, cy: 333, w: 46, h: 65, colored: 0.03, gdark: 0.03, glyph: true, via: 'box' };
  assert.equal(h.api.noteGiftPrompt(blob, clock.t), true);
  assert.equal(h.taps.length, 1, 'the first sighting still gets one bounded tap');
  clock.t = 3501;
  assert.equal(h.api.tryClearGift(clock.t), false);
  clock.t = 3601;
  assert.equal(h.api.tryClearGift(clock.t), false);
  assert.equal(h.taps.length, 1, 'the clear path never taps again');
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
  h.api.noteGiftPrompt(blob, clock.t);
  h.F.giftEpisode.dialogSeen = false;
  h.F.gift.openTries = 1;
  clock.t = 3501;
  h.api.tryClearGift(clock.t);
  clock.t = 3601;
  h.api.tryClearGift(clock.t);
  assert.equal(h.F.giftIgnores.length, 0, 'a control click is proof this was a real box');
  assert.equal(h.F.giftHistory[0].outcome, 'cleared');
});

test('a real gift dialog is never ignored', () => {
  const live = giftDialog('Starter gift — a Town Key for your town', ['Claim gift box']);
  const clock = { t: 1000 };
  const h = coreHarness(live.doc, clock);
  const prompt = { kind: 'gift', cx: 100, cy: 200, w: 108, h: 50, colored: 0.08, gdark: 0.2, via: 'box' };
  h.api.noteGiftPrompt(prompt, clock.t);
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
  h.api.noteGiftPrompt({ kind: 'gift', cx: 100, cy: 200, w: 108, h: 50, colored: 0.08, gdark: 0.2 }, 1000);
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
  }
  assert.equal(h.taps.filter((t) => t.y === 200).length, 3, 'the prompt itself is tapped three times');
  assert.equal(h.taps.filter((t) => t.y !== 200).length, 1, 'the box below the first failed tap is tried once');
  clock.t = 3000 + 4 * 1600;
  assert.equal(h.api.noteGiftPrompt(prompt, clock.t), true);
  assert.equal(h.taps.length, 4, 'the next sighting is a hold, not another tap');
  assert.equal(h.F.giftBlocked, true);
  assert.equal(h.F.gift.blockedReason, 'open-attempts');
});

test('a gift prompt found anywhere gets no blind box tap', () => {
  const clock = { t: 3000 };
  const h = coreHarness(makeDoc([]), clock);
  h.F.opts.giftOpenGapMs = 1500;
  const prompt = { kind: 'gift', cx: 100, cy: 200, w: 108, h: 50, colored: 0.08, gdark: 0.2, via: 'anywhere' };
  assert.equal(h.api.noteGiftPrompt(prompt, 3000), true);
  clock.t = 5000;
  assert.equal(h.api.noteGiftPrompt(prompt, 5000), true);
  assert.equal(h.taps.length, 2, 'both taps stay on the prompt');
  assert.ok(h.taps.every((tap) => tap.x === 100 && tap.y === 200), 'no tap lands below an anywhere prompt');
});

test('the real core opens a gift dialog, then claims its Town Key, then releases', () => {
  const openDialog = giftDialog('Gift box — open it to see your reward', ['Open gift box']);
  const clock = { t: 1000 };
  const h = coreHarness(openDialog.doc, clock);
  h.api.noteGiftPrompt({ kind: 'gift', cx: 100, cy: 200, w: 108, h: 50, colored: 0.08, gdark: 0.2 }, 1000);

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
    h.api.noteGiftPrompt({ kind: 'gift', cx: 100, cy: 200, w: 108, h: 50, colored: 0.08, gdark: 0.2 }, 1000);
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

test('an unreadable white bubble holds after five seconds and stays held while it is seen', () => {
  const clock = { t: 1000 };
  const h = coreHarness(makeDoc([]), clock);
  const tag = { glyph: false, via: 'box', w: 70, h: 28 };
  h.api.noteRefusedBubble(tag, 1000);
  h.api.noteRefusedBubble(tag, 4000);
  assert.equal(h.F.giftBlocked, false, 'five seconds have not elapsed yet');
  h.api.noteRefusedBubble(tag, 6001);
  assert.equal(h.F.giftBlocked, true);
  assert.equal(h.F.gift.blockedReason, 'prompt-unreadable');
  assert.equal(h.F.giftOpen, true);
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
  const sandbox = {};
  vm.runInNewContext(block + '\nthis.seatNoteFor = seatNoteFor; this.giftNoteFor = giftNoteFor; this.giftBannerDiag = giftBannerDiag;', sandbox);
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

  assert.ok(src.includes('giftNote || seatNote'), 'the gift note outranks the chair note');
  assert.ok(src.includes('host.dataset.gift = \'1\''), 'the gift state is observable outside the closed root');
  assert.ok(src.includes('gift: !!(status && status.giftOpen)'), 'the live reducer tick carries the gift fact');
  assert.match(src, /\.banner\.gift\{/, 'the gift banner has its own style');
});

test('the core never returns a gift candidate through the generic cast gate', () => {
  assert.match(CORE, /b\.kind = typeof classifyGiftPrompt === 'function' \? classifyGiftPrompt\(b\) : 'unknown';/);
  assert.match(CORE, /F\.noteGiftPrompt = function \(b, t\)/);
  assert.match(CORE, /F\.tryClearGift = function \(t\)/);
  assert.match(CORE, /F\.noteRefusedBubble = function \(b, t\)/);
  assert.match(LOOP_SRC, /if \(tryClearGift\(t\)\) return;/);
  assert.match(LOOP_SRC, /const ignoredGift = !!\(b && giftIgnored\(b, t\)\);/);
  assert.match(LOOP_SRC, /if \(b && !ignoredGift && noteGiftPrompt\(b, t\)\) return;/);
  assert.match(LOOP_SRC, /if \(F\.giftOpen\) return;/);
});
