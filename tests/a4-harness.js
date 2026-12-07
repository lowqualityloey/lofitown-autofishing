'use strict';
// A4 replay harness. The detector functions ship inside the single userscript, so the harness
// extracts the real function bodies from the exact candidate dist and from the 3.9.93 control
// tag, then executes them in a small VM against a frozen frame crop. It does not reimplement the
// detectors or touch production code.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { decode } = require('./fixtures/a4/png.js');

const ROOT = path.join(__dirname, '..');
// The A4 replay set is a frozen 3.9.100 artifact: its frames and expected geometry belong to that
// signed-off build. Pin the candidate to its tag the way the control is pinned, so a later
// version's rebuild cannot silently re-point the replay at different detector code. Pass
// A4_CANDIDATE_SRC to replay an explicit candidate instead.
const CANDIDATE_TAG = 'v3.9.100';
const CONTROL_TAG = 'v3.9.93';
const CONTROL_HASH = '3491325e6154adecd28d6515fa1032c75fee110294cfe38db06cf24cda1bb8d3';

// A shallow clone, or a clone fetched without tags, cannot read these builds: `git show v3.9.100:…`
// answers "invalid object name" and a stack trace from module load says nothing about why. The tags
// are therefore probed once, up front, and the caller is told which are missing. CI sets
// A4_REQUIRE_TAGS=1 so a checkout that loses them fails loudly rather than skipping the replay.
const MISSING_TAGS = [];
function tagSource(tag, envName) {
  if (process.env[envName]) return fs.readFileSync(process.env[envName], 'utf8');
  try {
    return execFileSync('git', ['show', tag + ':dist/autofish.user.js'], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch (err) {
    MISSING_TAGS.push(tag);
    return null;
  }
}
const CANDIDATE_SRC = tagSource(CANDIDATE_TAG, 'A4_CANDIDATE_SRC') || '';
const VISION_SRC = CANDIDATE_SRC;
const CONTROL_SRC = tagSource(CONTROL_TAG, 'A4_CONTROL_SRC') || '';
const SKIP_REASON = MISSING_TAGS.length
  ? 'the ' + MISSING_TAGS.join(' and ') + ' tag' + (MISSING_TAGS.length > 1 ? 's are' : ' is') +
    ' not in this clone, so the frozen build' + (MISSING_TAGS.length > 1 ? 's' : '') +
    ' cannot be read; run `git fetch --tags` (CI checks out with fetch-depth: 0)'
  : null;
if (SKIP_REASON && process.env.A4_REQUIRE_TAGS === '1') throw new Error('A4 replay: ' + SKIP_REASON);

function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }

function between(src, start, end, label) {
  const a = src.indexOf(start);
  if (a < 0) throw new Error('A4 source is missing ' + (label || start));
  const b = src.indexOf(end, a + start.length);
  if (b < 0) throw new Error('A4 source is missing ' + end + ' after ' + start);
  return src.slice(a, b);
}

function extract(src, control) {
  // The candidate keeps glyph/prompt geometry in src/vision.js; the 3.9.93 dist inlines the same
  // module. Read the source that actually owns those functions for each build.
  const vision = control ? src : VISION_SRC;
  const glyph = between(vision, 'var GLYPH_OPAQUE_MAX',
    'function glyphMetrics', 'GLYPH_OPAQUE_MAX') +
    between(vision, 'function glyphMetrics(', 'const WEIGHT', 'glyphMetrics');
  const promptConstants = between(vision, 'const BUBBLE_BOX_REF', 'function promptBox', 'prompt box constants');
  const prompt = between(vision, 'function promptBox(', 'function seatPromptBox', 'promptBox');
  const seat = between(vision, 'function seatPromptBox(', 'const near4', 'seatPromptBox');
  const bubble = between(src, 'function bubbleInBox()', 'function bubbleGate()', 'bubbleInBox');
  const findBubble = between(src, 'F.findBubble = function () {', 'const findBubbleRaw', 'findBubble');
  // 3.9.93 used one device-space cardBox(cw, ch); 3.9.100 splits the CSS box (detectorCardBox)
  // from the device capture box (cardBoxAt). Both paths must be replayed, not papered over.
  const cardBoxAt = control ? '' : between(src, 'function cardBoxAt(', 'function cardBox(', 'cardBoxAt');
  const cardDetector = control ? '' : between(src, 'function detectorCardBox()', 'function cardGate()', 'detectorCardBox');
  const cardBox = control ? between(src, 'function cardBox(', 'function cardGate', 'cardBox') : '';
  const cream = between(src, 'function creamFraction(', 'function cardInBox()', 'creamFraction');
  const card = between(src, 'function cardInBox()', 'const CARD_MIN_W', 'cardInBox');
  const dialTables = between(src, 'const RIM_C20', '/** RIM() read off the buffer', 'dial tables');
  const sampleAt = src.indexOf('F.sample = function');
  // The bundled dist contains an older isRim(c) helper before the buffer-index predicates. Anchor
  // the replay to the isRim(d, i) immediately before F.sample, or the slice pulls in top-level
  // code and cannot execute in the VM.
  const predicatesAt = src.lastIndexOf('function isRim(', sampleAt);
  const rimMaskAt = src.indexOf('function rimMask(', predicatesAt);
  const dialPredicates = src.slice(predicatesAt, rimMaskAt);
  const dialState = between(src, 'const dialSamples', 'F.sample = function', 'dialSamples');
  const sampleEnd = src.indexOf('// Count samples without touching their meaning.', sampleAt);
  const sample = src.slice(sampleAt, sampleEnd > 0 ? sampleEnd : src.indexOf('/* ------------------------------------------------------- pressing -----', sampleAt));
  if (!sample) throw new Error('A4 source is missing F.sample');
  return { glyph, promptConstants, prompt, seat, bubble, findBubble, cardBoxAt, cardDetector, cardBox, cream, card, dialTables, dialPredicates, dialState, sample, control: !!control };
}

const CANDIDATE = SKIP_REASON ? null : extract(CANDIDATE_SRC, false);
const CONTROL = SKIP_REASON ? null : extract(CONTROL_SRC, true);

function crop(frame, x, y, w, h) {
  x = Math.max(0, Math.round(x)); y = Math.max(0, Math.round(y));
  w = Math.min(frame.w - x, Math.round(w)); h = Math.min(frame.h - y, Math.round(h));
  if (w <= 0 || h <= 0) return null;
  const d = new Uint8Array(w * h * 4);
  for (let row = 0; row < h; row++) {
    const src = (y + row) * frame.w * 4 + x * 4;
    d.set(frame.d.subarray(src, src + w * 4), row * w * 4);
  }
  return { d, w, h, x, y };
}

function loadFrame(file) {
  const frame = decode(fs.readFileSync(file));
  return { ...frame, file };
}

function bubbleApi(parts, frame, lastGeo) {
  const code = [
    parts.glyph,
    parts.promptConstants,
    parts.prompt,
    parts.seat,
    'function uiCssSize() { return __size; }',
    'function readUI(x, y, w, h) { return __read(x, y, w, h); }',
    parts.bubble,
    'this.api = { bubbleInBox: bubbleInBox };',
  ].join('\n');
  const sandbox = {
    F: { lastGeo: lastGeo || null },
    uiCanvas: { width: frame.w, height: frame.h, isConnected: true },
    __size: { w: frame.w, h: frame.h, sx: 1, sy: 1 },
    __read: (x, y, w, h) => crop(frame, x, y, w, h),
  };
  vm.runInNewContext(code, sandbox);
  return sandbox.api;
}

function findBubbleApi(parts, frame) {
  const code = [
    parts.glyph,
    parts.promptConstants,
    parts.prompt,
    parts.seat,
    'function uiCssSize() { return __size; }',
    'function readUI(x, y, w, h) { return __read(x, y, w, h); }',
    parts.bubble,
    'const perf = { bubbleFinds: 0, bubbleSnapCalls: 0 };',
    'function now() { return __now; }',
    'function snapshot() { return true; }',
    'function castPromptBubble() { return null; }',
    'function bubbleGate() { return true; }',
    'function bubbleBandFirst() { return null; }',
    'function probeOtherSurface() { return null; }',
    'function bubbleAnywhere() { return null; }',
    'const F = { lastGeo: null, bubbleScanAt: 0, altAt: 0 };',
    parts.findBubble,
    'this.api = { findBubble: F.findBubble, perf };',
  ].join('\n');
  const sandbox = {
    F: null,
    uiCanvas: { width: frame.w, height: frame.h, isConnected: true },
    __size: { w: frame.w, h: frame.h, sx: 1, sy: 1 },
    __now: 1000,
    __read: (x, y, w, h) => crop(frame, x, y, w, h),
  };
  vm.runInNewContext(code, sandbox);
  return sandbox.api;
}

function cardApi(parts, frame) {
  const pre = parts.control
    ? [
        'function canvasDpr() { return 1; }',
        parts.cardBox,
        'function uiCssSize() { return __size; }',
        'function readUI(x, y, w, h) { return __read(x, y, w, h); }',
      ]
    : [
        parts.cardBoxAt,
        'function cardBox(cw, ch) { return cardBoxAt(cw, ch, 1); }',
        parts.cardDetector,
        'function uiCssSize() { return __size; }',
        'function readUI(x, y, w, h) { return __read(x, y, w, h); }',
      ];
  const code = pre.concat([
    parts.cream,
    parts.card,
    'this.api = { cardInBox: cardInBox, creamFraction: creamFraction, detectorCardBox: typeof detectorCardBox === "function" ? detectorCardBox : null, cardBoxAt: typeof cardBoxAt === "function" ? cardBoxAt : null, cardBox: cardBox };',
  ]).join('\n');
  const sandbox = {
    F: {},
    uiCanvas: { width: frame.w, height: frame.h },
    __size: { w: frame.w, h: frame.h, sx: 1, sy: 1 },
    __read: (x, y, w, h) => crop(frame, x, y, w, h),
  };
  vm.runInNewContext(code, sandbox);
  return sandbox.api;
}

function sampleApi(parts, frame) {
  const code = [
    parts.dialTables,
    parts.dialState,
    parts.dialPredicates,
    'function uiCssSize() { return __size; }',
    'function readUI(x, y, w, h) { return __read(x, y, w, h); }',
    'function now() { return __now; }',
    'function wrap180(a) { while (a > 180) a -= 360; while (a < -180) a += 360; return a; }',
    'function fitOmega() { return null; }',
    'function deltaOmega() { return 0; }',
    'const F = { opts: { leadMs: 25 } };',
    parts.sample,
    'this.api = { sample: F.sample };',
  ].join('\n');
  const sandbox = {
    F: null,
    __size: { w: frame.w, h: frame.h, sx: 1, sy: 1 },
    __now: 1000,
    __read: (x, y, w, h) => crop(frame, x, y, w, h),
  };
  vm.runInNewContext(code, sandbox);
  return sandbox.api;
}

function runBubble(which, frame, lastGeo) {
  const api = bubbleApi(which, frame, lastGeo);
  return api.bubbleInBox();
}

function runFindBubble(which, frame) {
  const api = findBubbleApi(which, frame);
  return { result: api.findBubble(), perf: api.perf };
}

function runCard(which, frame) {
  const api = cardApi(which, frame);
  return { result: api.cardInBox(), boxes: api };
}

function runDial(which, frame, geo) {
  const api = sampleApi(which, frame);
  return api.sample({ ...geo, hist: undefined });
}

module.exports = {
  ROOT, CANDIDATE_SRC, CONTROL_SRC, CANDIDATE_TAG, CONTROL_TAG, CONTROL_HASH, sha256,
  MISSING_TAGS, SKIP_REASON,
  extract, CANDIDATE, CONTROL, crop, loadFrame, runBubble, runFindBubble, runCard, runDial, sampleApi,
};
