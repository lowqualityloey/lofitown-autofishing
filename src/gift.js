// @ts-check
/* src/gift.js — read-only gift prompt/dialog classifier and the guarded clear plan.
 *
 * No clicks and no timers live here: the core reads these facts and performs the plan. The
 * classifier is deliberately narrow because a wrong tap opens a player profile or purchases the
 * Cozier upsell. A blob that is not positively a gift prompt is a cast prompt or a name tag; a
 * dialog that is not positively a Town Key claim is left alone and reported.
 *
 * UMD: browser global AutoFishGift, CommonJS require('./src/gift.js').
 */
/**
 * @param {any} root
 * @param {() => Record<string, any>} factory
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AutoFishGift = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Whole-word, deny-listed labels. A bare substring match would accept "Claim Cozier" or
  // "Open profile"; the vocabulary below accepts the game's case/spacing/punctuation variants and
  // the safe claim synonyms while any deny token vetoes the control outright.
  var CLAIM_TEXT = /^(claim|claim gift|claim gift box|collect|collect gift|receive|receive gift)$/i;
  var OPEN_TEXT = /^(open|open gift|open gift box)$/i;
  // The box's last step. A reward card that lingers over the water keeps the CAST! prompt hidden,
  // so a proven gift dialog may also be dismissed by its own exact Close control.
  var CLOSE_TEXT = /^(close|close dialog|close gift|done|ok|okay|continue|got it|dismiss)$/i;
  var GIFT_TEXT = /gift|town\s*key|starter\s+gift/i;
  var TOWN_KEY = /town\s*key/i;
  var PAID_TEXT = /subscribe|subscription|cozier|checkout|purchase|price|\$\s?\d/i;
  var PROFILE_TEXT = /send dm|burrows/i;
  var UPSELL_TEXT = /fish while you focus|focus with cozier|upgrade to cozier/i;
  var MAX_TEXT = 2000;

  /**
   * @param {any} el
   * @returns {string}
   */
  function textOf(el) {
    if (!el) return '';
    var t = el.innerText;
    if (t == null) t = el.textContent;
    return String(t || '').replace(/\s+/g, ' ').trim();
  }

  /**
   * Normalise a control label just enough to accept the game's decorative punctuation ("Open!",
   * "Claim »") without loosening the exact-word policy: the whole label still has to match.
   * @param {any} el
   */
  function controlLabel(el) {
    return controlText(el).replace(/[!！»›→]+$/g, '').trim();
  }

  /**
   * The label a player sees, with an accessible-name fallback. A button whose glyph is an icon can
   * still carry the words in aria-label/title; that is the only text the classifier can trust.
   * @param {any} el
   * @returns {string}
   */
  function controlText(el) {
    var t = textOf(el);
    if (t) return t;
    try {
      var a = el.getAttribute && el.getAttribute('aria-label');
      if (a) return String(a).trim();
      var title = el.getAttribute && el.getAttribute('title');
      if (title) return String(title).trim();
    } catch (e) {}
    return '';
  }

  /**
   * Lowercase, every punctuation run to a space, collapse. "Claim  Gift-Box!" and "claim gift box"
   * become the same token sequence; no character-level substring survives.
   * @param {string} text
   * @returns {string[]}
   */
  function labelWords(text) {
    return String(text == null ? '' : text)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/^\s+|\s+$/g, '')
      .split(' ')
      .filter(Boolean);
  }

  // A deny token anywhere in the label refuses it: these are the Cozier upsell, a purchase, a
  // profile/DM action, an economy number, or a shop/settings control. "Claim Cozier" is never a
  // Town Key claim even though it contains the verb.
  var DENY_WORD = /^(?:cozier|coziers|subscribe|subscription|purchase|buy|price|upgrade|profile|dm|dms|burrow|burrows|shop|store|settings|trade|invite|share|friend|friends|coin|coins|gem|gems|\d+)$/;
  var CLAIM_VERB = { claim: 1, collect: 1, receive: 1 };
  var CLAIM_FILLER = { gift: 1, gifts: 1, box: 1, boxes: 1, reward: 1, rewards: 1, town: 1, key: 1,
    now: 1, free: 1, item: 1, items: 1, starter: 1, the: 1, your: 1, a: 1, an: 1, all: 1 };
  var CLAIM_SET = Object.assign({}, CLAIM_VERB, CLAIM_FILLER);
  var OPEN_WORD = { open: 1, gift: 1, gifts: 1, box: 1, boxes: 1, starter: 1, the: 1, your: 1, now: 1 };
  var CLOSE_WORD = { close: 1, done: 1, ok: 1, okay: 1, continue: 1, dismiss: 1, got: 1, it: 1,
    thanks: 1, thank: 1, you: 1, back: 1, next: 1, dialog: 1, window: 1, the: 1 };

  /**
   * @param {string[]} words
   * @param {Record<string, number>} allowed
   */
  function everyWordIn(words, allowed) {
    for (var i = 0; i < words.length; i++) if (!allowed[words[i]]) return false;
    return true;
  }

  /**
   * @param {string[]} words
   * @param {Record<string, number>} set
   */
  function anyWordIn(words, set) {
    for (var i = 0; i < words.length; i++) if (set[words[i]]) return true;
    return false;
  }

  /**
   * What an enabled control inside a proven gift dialog means. Returns '' when it is not a safe
   * claim/open/close: unknown wording, any deny token, or an empty label. The whole word sequence
   * must fit one kind, so "Claim gift box" and "Collect" pass, "Claim Cozier" and "Claim 500 coins"
   * do not.
   * @param {any} el
   * @returns {'' | 'claim' | 'open' | 'close'}
   */
  function controlKind(el) {
    var words = labelWords(controlText(el));
    if (!words.length) return '';
    for (var i = 0; i < words.length; i++) if (DENY_WORD.test(words[i])) return '';
    if (anyWordIn(words, CLAIM_VERB) && everyWordIn(words, CLAIM_SET)) return 'claim';
    if (anyWordIn(words, OPEN_WORD) && everyWordIn(words, OPEN_WORD)) return 'open';
    if (anyWordIn(words, CLOSE_WORD) && everyWordIn(words, CLOSE_WORD)) return 'close';
    return '';
  }

  /**
   * Visible means laid out and not display/visibility/opacity hidden. A detached or zero-size
   * control is not clickable, so treating it as visible would let the core click into nothing.
   * @param {any} el
   */
  function visible(el) {
    if (!el || !el.getClientRects) return false;
    try {
      if (!el.getClientRects().length) return false;
      var doc = el.ownerDocument;
      var view = doc && doc.defaultView;
      if (!view || !view.getComputedStyle) return true;
      var cs = view.getComputedStyle(el);
      if (!cs) return true;
      return cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) !== 0;
    } catch (e) { return false; }
  }

  /**
   * The panel lives in a closed shadow root, so the game's DOM scan cannot see it. This guard is
   * still useful in a test or an older panel that mounted into light DOM.
   * @param {any} el
   */
  function inPanel(el) {
    try { return !!(el && el.closest && el.closest('#autofish-panel')); } catch (e) { return false; }
  }

  /**
   * Climb from a known gift element to the modal that owns it. The app uses a fixed inset overlay
   * for some rewards and role="dialog" for others; either is a dialog root, but the world is not.
   * @param {any} el
   */
  function dialogRoot(el) {
    if (!el) return null;
    try {
      var role = el.closest && el.closest('[role="dialog"], [aria-modal="true"]');
      if (role) return role;
    } catch (e) {}
    var node = el;
    for (var i = 0; node && i < 14; i++, node = node.parentElement) {
      var doc = el.ownerDocument;
      if (node === doc || node === (doc && doc.documentElement)) break;
      var cls = String(node.className || '');
      /** @type {any} */
      var style = null;
      try {
        var view = doc && doc.defaultView;
        style = view && view.getComputedStyle ? view.getComputedStyle(node) : null;
      } catch (e) { style = null; }
      if (style && style.position === 'fixed' && /(^|\s)(inset-0|fixed)(\s|$)/.test(cls)) return node;
      if (style && style.position === 'fixed' && String(style.zIndex || '') !== '') return node;
    }
    return null;
  }

  /**
   * Where to look for the box that belongs to a prompt: one band above the label and one below.
   *
   * The live layout puts the box above its OPEN! label with a gap of about one prompt height, and
   * the wrapping body above that (`Marlin's` screenshot: prompt 108x51 at 576,719, box 519..740 x
   * 505..666). A band the height of the prompt read only the gap and vetoed the real box, so the
   * band is 2.6 prompt heights: gap plus body plus the ribbon.
   *
   * Pure numbers in/out so the reference proportions can be checked without a canvas.
   * @param {{ cx: number, cy: number, w?: number, h?: number } | null | undefined} b
   * @returns {{ above: { x: number, y: number, w: number, h: number }, below: { x: number, y: number, w: number, h: number } } | null}
   */
  function giftArtBands(b) {
    if (!b) return null;
    var cx = Number(b.cx), cy = Number(b.cy);
    // A candidate without a centre is not a place; returning a NaN rect would make readUI throw
    // and swallow a region that never existed.
    if (!isFinite(cx) || !isFinite(cy)) return null;
    var w = Math.max(16, Math.round((Number(b.w) || 100) * 1.1));
    var h = Math.max(24, Math.round((Number(b.h) || 40) * 2.6));
    var x = Math.max(0, Math.round(cx - w / 2));
    var gap = Math.max(4, Math.round((Number(b.h) || 40) * 0.15));
    var half = (Number(b.h) || 40) / 2;
    return {
      above: { x: x, y: Math.max(0, Math.round(cy - half - gap - h)), w: w, h: h },
      below: { x: x, y: Math.max(0, Math.round(cy + half + gap)), w: w, h: h },
    };
  }

  /**
   * Clamp a sampled band to the UI canvas. The bands are computed from a world point and only
   * clamped at 0, so a prompt near the bottom or right edge can ask readUI for pixels past the
   * buffer; the read then fails and looks exactly like "no art". Pure numbers in/out.
   * @param {{ x: number, y: number, w: number, h: number } | null | undefined} r
   * @param {number} cw
   * @param {number} ch
   * @returns {{ x: number, y: number, w: number, h: number } | null}
   */
  function clampBand(r, cw, ch) {
    if (!r) return null;
    if (!isFinite(cw) || !isFinite(ch) || cw <= 0 || ch <= 0) return r;
    var w = Math.max(0, Math.min(Number(r.w) || 0, cw));
    var h = Math.max(0, Math.min(Number(r.h) || 0, ch));
    var x = Math.max(0, Math.min(Math.round(Number(r.x) || 0), Math.max(0, cw - w)));
    var y = Math.max(0, Math.min(Math.round(Number(r.y) || 0), Math.max(0, ch - h)));
    return { x: x, y: y, w: Math.round(w), h: Math.round(h) };
  }

  /**
   * The world prompt's shape window, in one place: wide and short, from a small tag to a card. A
   * name tag is smaller and a card is much larger. Pure numbers in, boolean out.
   * @param {Record<string, any> | null | undefined} b
   */
  function isGiftShaped(b) {
    if (!b) return false;
    var w = Number(b.w), h = Number(b.h);
    return isFinite(w) && isFinite(h) && w >= 45 && w <= 190 && h >= 22 && h <= 110;
  }

  /**
   * Gift-box art, read from the bands of world pixels above and below a prompt.
   *
   * The OPEN! bubble floats above the box; a player name tag does not. Seasonal props and
   * gift-costumed players are the reason a hue test alone is not enough: a pink-haired avatar in a
   * cream sweater satisfies any palette the wrapping does. So the box is also a *shape*: its body
   * is wider than the prompt, and the sampled band holds at least one row that is pink or warm all
   * the way across. A character occupies its own width with world around it and cannot.
   *
   * Pure on purpose (RGBA buffer in, plain numbers out) so it can be tested on a hand-built image.
   * @param {Uint8Array | Uint8ClampedArray | null | undefined} d
   * @param {number} w
   * @param {number} h
   * @returns {{ pink: number, cream: number, warm: number, green: number, fill: number, widest: number, ok: boolean } | null}
   */
  function classifyBoxArt(d, w, h) {
    if (!d || !w || !h) return null;
    var n = w * h, pink = 0, cream = 0, warm = 0, green = 0, solid = 0;
    var body = new Uint8Array(n);
    for (var p = 0, i = 0; p < n; p++, i += 4) {
      if (d[i + 3] < 140) continue;
      solid++;
      var r = d[i], g = d[i + 1], b = d[i + 2];
      if (r >= 140 && r - g >= 22 && r - b >= 14 && g >= 70) { pink++; body[p] = 1; }
      else if (r >= 205 && g >= 190 && b >= 150 && r - b >= 25 && r - b <= 90) cream++;
      else if (r >= 120 && r - g >= 45 && g < 90 && b < 110) { warm++; body[p] = 1; }
      else if (g >= 90 && g - r >= 18 && g - b >= 14) { green++; body[p] = 1; }
    }
    if (!n) return null;
    // Widest row of wrapping colour: the box's body spans the whole sampled band, an avatar does not.
    var widest = 0;
    for (var y = 0; y < h; y++) {
      var run = 0;
      for (var x = 0; x < w; x++) if (body[y * w + x]) run++;
      if (run > widest) widest = run;
    }
    var out = {
      pink: +(pink / n).toFixed(3),
      cream: +(cream / n).toFixed(3),
      warm: +(warm / n).toFixed(3),
      green: +(green / n).toFixed(3),
      fill: +(solid / n).toFixed(3),
      widest: +(widest / w).toFixed(3),
      ok: false,
    };
    // The measured reference box is a solid pink body with a cream ribbon over it. Holiday boxes
    // swap the body for deep red or green, so those bodies stand in for the pink.
    out.ok = (out.pink >= 0.03 || out.warm >= 0.02 || out.green >= 0.02) && out.cream >= 0.005 &&
      (out.pink + out.cream + out.warm + out.green) >= 0.045 && out.fill >= 0.25 && out.widest >= 0.7;
    return out;
  }

  /**
   * What a white bubble is. The world prompt is a wide, short white bubble whose glyphs are
   * purple/cream on a pink gift box; a player name tag is neutral opaque dark text, and CAST!/REEL!
   * are soft neutral text. `colored` is the measured share of saturated dark ink. It is 0 for a
   * name tag and non-zero for OPEN!, and a prompt needs either that ink or positively wrapping art
   * under it before the core may tap it.
   *
   * Fail closed, in this order: opaque glyph text is a name tag at any size (a coloured username is
   * not a gift box); a strange size is not the world prompt; and when the caller supplies the art
   * under the bubble, an unreadable band vetoes the gift reading. A soft-ink prompt whose band
   * could not be read at all is the one uncertainty the core may probe as `gift?`; a readable
   * band that says "not a box" still vetoes.
   * @param {Record<string, any> | null | undefined} candidate
   * @param {{ ok?: boolean } | null} [art] the box-art reading from classifyBoxArt
   * @returns {'gift' | 'gift?' | 'cast' | 'name-tag' | 'unknown'}
   */
  function classifyPrompt(candidate, art) {
    if (!candidate) return 'unknown';
    var dark = Number(candidate.gdark);
    var colored = Number(candidate.colored);
    if (!isFinite(dark)) dark = candidate.glyph === false ? 1 : 0;
    if (!isFinite(colored)) colored = 0;
    // Opaque tag ink never belongs to OPEN!: the bubble prints translucent purple letters, while a
    // name tag is opaque dark text. This has to come before the coloured check, because a player
    // with a coloured username otherwise satisfies the gift palette.
    if (candidate.glyph === false) return 'name-tag';
    // The reference OPEN! bubble is ~108x50; the boxed scan allows a little more. A name tag is
    // smaller; a card is much larger. Anything outside this shape is not the world prompt.
    if (!isGiftShaped(candidate)) return 'cast';
    if (colored >= 0.02 && dark >= 0.02) {
      // `undefined` art means the band could not be read; only a readable, non-box band vetoes.
      if (art && art.ok === false) return 'cast';
      return 'gift';
    }
    // The live OPEN! is white text with a lavender edge: its measured ink is soft, not saturated
    // (colored 0, dark 0.003 on the reference screenshot), so saturated ink alone cannot be the
    // only proof. Box art that is positively wrapping is the other half: a neutral prompt is a
    // gift only when the band above it shows a full-width wrapping body.
    if (art && art.ok === true) return 'gift';
    // The band could not be read at all (not "read and rejected"). The prompt is still gift-shaped
    // and soft-inked, so the core may hold briefly for one more read instead of casting through it.
    if (candidate.artUnreadable) return 'gift?';
    return 'cast';
  }

  /** Alias used by the task spec and by callers that want to name the input. */
  var classifyGiftPrompt = classifyPrompt;

  /**
   * Read the visible claim/gift dialog without touching it. Returns null when there is no visible
   * dialog that proves gift wording or a Town Key; an unrelated modal with an "Open" button is
   * never ours. Paid, profile and Cozier dialogs that also prove gift wording are returned too,
   * flagged, so the core can stand down instead of guessing from their buttons.
   * @param {Document | null | undefined} doc
   * @returns {Record<string, any> | null}
   */
  function readGiftDialog(doc) {
    if (!doc || !doc.querySelectorAll) return null;
    /** @type {any[]} */
    var roots = [];
    /** @param {any} el */
    function add(el) {
      if (el && roots.indexOf(el) < 0) roots.push(el);
    }
    try {
      var q = doc.querySelectorAll('[role="dialog"], [aria-modal="true"]');
      for (var i = 0; i < q.length; i++) add(q[i]);
    } catch (e) {}
    try {
      var bits = doc.querySelectorAll('.cozy-giftbox-scroll, .cozy-giftbox-open, .cozy-giftbox-row');
      for (var j = 0; j < bits.length; j++) add(dialogRoot(bits[j]));
    } catch (e) {}

    for (var k = 0; k < roots.length; k++) {
      var root = roots[k];
      if (!visible(root) || inPanel(root)) continue;
      var text = textOf(root).slice(0, MAX_TEXT);
      /** @type {any[]} */
      var buttons = [];
      try {
        var bs = root.querySelectorAll('button, [role="button"]');
        for (var b = 0; b < bs.length; b++) buttons.push(bs[b]);
      } catch (e) {}
      /** @type {any} */
      var claim = null;
      /** @type {any} */
      var open = null;
      /** @type {any} */
      var close = null;
      /** @type {Array<{ text: string, className: string }>} */
      var controls = [];
      for (var n = 0; n < buttons.length; n++) {
        var btn = buttons[n];
        if (!visible(btn) || inPanel(btn)) continue;
        var label = controlLabel(btn);
        if (!label) continue;
        var disabled = !!btn.disabled || !!(btn.getAttribute && btn.getAttribute('aria-disabled') === 'true');
        if (controls.length < 12) controls.push({ text: label, className: String(btn.className || '') });
        if (disabled) continue;
        var kind = controlKind(btn);
        if (!claim && kind === 'claim') claim = btn;
        if (!open && kind === 'open') open = btn;
        if (!close && kind === 'close') close = btn;
      }
      var upsell = UPSELL_TEXT.test(text);
      try {
        var up = doc.getElementById && doc.getElementById('focus-fishing-upgrade-description');
        if (up && visible(up)) upsell = true;
      } catch (e) {}
      var paid = PAID_TEXT.test(text);
      var profile = PROFILE_TEXT.test(text);
      var townKey = TOWN_KEY.test(text);
      var gift = GIFT_TEXT.test(text);
      // Proof comes from the dialog, never from a bare button. A Settings modal can also have an
      // Open control, and a random modal with a Claim button is not a gift box. Only gift wording
      // or a Town Key makes the dialog ours; then the exact Open/Claim controls are considered.
      if (!gift && !townKey) continue;
      // Current-game inventory rows and their Open buttons are absent from the result card. A
      // disabled Open control still proves the inventory step is on screen; only a result with no
      // inventory left is safe to dismiss after an Open.
      var boxes = 0;
      try {
        var owned = root.querySelectorAll('.cozy-giftbox-open, .cozy-giftbox-row');
        boxes = owned ? owned.length : 0;
      } catch (e) { boxes = 0; }
      return {
        visible: true,
        text: text,
        claim: claim,
        open: open,
        close: close,
        controls: controls,
        boxes: boxes,
        townKey: townKey,
        paid: paid,
        profile: profile,
        upsell: upsell,
        key: String(root.className || '') + '|' + text.slice(0, 120) + '|' +
          (claim ? controlLabel(claim) : '') + '|' + (open ? controlLabel(open) : ''),
      };
    }
    return null;
  }

  /**
   * Whether two gift candidates are the same world prompt after detector jitter. Position may
   * move a little with the camera; size is the stronger signal. A different gift prompt elsewhere
   * must not inherit another candidate's rejected status.
   * @param {Record<string, any> | null | undefined} a
   * @param {Record<string, any> | null | undefined} b
   * @returns {boolean}
   */
  function sameCandidate(a, b) {
    if (!a || !b) return false;
    return Math.abs((Number(a.cx) || 0) - (Number(b.cx) || 0)) <= 12 &&
      Math.abs((Number(a.cy) || 0) - (Number(b.cy) || 0)) <= 12 &&
      Math.abs((Number(a.w) || 0) - (Number(b.w) || 0)) <= 6 &&
      Math.abs((Number(a.h) || 0) - (Number(b.h) || 0)) <= 6;
  }

  /**
   * Decide the next gift action. `read` is deliberately plain data so the core can build it from
   * the world, the DOM and the session facts without this module knowing any of them.
   *
   * Actions:
   *   tap-prompt   — tap the confirmed OPEN! bubble once (the core's guarded path)
   *   click-open   — click the exact visible Open control; the box's first step
   *   click-claim  — click the exact visible claim control; only with a proven Town Key
   *   wait         — the prompt was just tapped; give the dialog a moment
   *   blocked      — no more input; the owner must clear it
   *   none         — nothing to do
   * @param {Record<string, any> | null | undefined} read
   * @returns {{ action: string, reason: string }}
   */
  function planGiftClear(read) {
    var r = read || {};
    if (r.hidden) return { action: 'none', reason: 'hidden' };
    if (r.profileOpen) return { action: 'none', reason: 'profile-open' };
    if (r.focus) return { action: 'none', reason: 'focus' };
    var d = r.dialog;
    if (d && d.visible) {
      // These are not a gift clear problem. The profile/upsell/focus holds own the pause and must
      // not receive a click from the gift path.
      if (d.profile) return { action: 'none', reason: 'profile-dialog' };
      if (d.upsell) return { action: 'none', reason: 'upsell' };
      if (d.paid) return { action: 'blocked', reason: 'paid-dialog' };
      // The box has two shapes: an Open step followed by a Town Key Claim (older boxes), or Open
      // swapping straight to a result card with no Claim (the current modal). The Open control is
      // only safe inside a dialog that already proved gift words (readGiftDialog refuses the rest).
      // A dialog this episode acted on, whose claim/open control is gone (or disabled), may be
      // dismissed by its own exact Close control; a fresh dialog is never closed before we act.
      if (d.close && !d.claim && (r.claimed || (r.opened && !d.open && !d.boxes))) {
        return { action: 'click-close', reason: 'gift-close' };
      }
      if (d.claim && d.townKey) return { action: 'click-claim', reason: 'town-key-claim' };
      if (d.open) return { action: 'click-open', reason: 'gift-open' };
      if (!d.claim) return { action: 'blocked', reason: 'claim-control-missing' };
      return { action: 'blocked', reason: 'claim-not-town-key' };
    }
    if (r.prompt && r.prompt.kind === 'gift') {
      if (r.lastActAt && r.now != null && r.now - r.lastActAt < 1500) {
        return { action: 'wait', reason: 'open-settling' };
      }
      if ((r.tries || 0) >= 3) return { action: 'blocked', reason: 'open-attempts' };
      return { action: 'tap-prompt', reason: 'gift-prompt' };
    }
    // A white prompt that cannot be read is not a cast prompt: the old code would tap it as a name
    // tag or cast through it. After five seconds of it, the honest answer is a manual gift hold.
    if (r.refusedMs != null && r.refusedMs > 5000) return { action: 'blocked', reason: 'prompt-unreadable' };
    return { action: 'none', reason: 'no-gift' };
  }

  return {
    classifyPrompt,
    classifyGiftPrompt,
    classifyBoxArt,
    giftArtBands,
    isGiftShaped,
    sameCandidate,
    readGiftDialog,
    planGiftClear,
    CLAIM_TEXT,
    OPEN_TEXT,
    CLOSE_TEXT,
    TOWN_KEY,
    normalizeLabel: function (text) { return labelWords(text).join(' '); },
    controlKind,
    clampBand,
  };
});
