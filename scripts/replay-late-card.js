#!/usr/bin/env node
// @ts-check
'use strict';
/**
 * Deterministic replay of the recorded 30-press loss where the catch card was late.
 *
 * Timeline: a 30-press dial closes at 1000 ms, a confirmed CAST prompt is back at 1500 ms and
 * stays, and the catch card only appears at 5500 ms. Against 3.9.80 the prompt resolved
 * `lost (cast prompt)` at 4700 ms and the card was dismissed into a dead attempt. Against the
 * current loop the loss waits for the card window and the attempt resolves `caught`.
 *
 * Usage:
 *   node scripts/replay-late-card.js [loop-dir]
 * `loop-dir` must contain loop.js, timing.js and diagnostics.js (default: src).
 *
 * To replay the pre-fix loop, extract it first:
 *   mkdir -p .tmp/loop-3.9.80
 *   git show 3e42c9b:src/loop.js > .tmp/loop-3.9.80/loop.js
 *   cp src/timing.js src/diagnostics.js .tmp/loop-3.9.80/
 *   node scripts/replay-late-card.js .tmp/loop-3.9.80
 */
const path = require('path');

const dir = path.resolve(process.argv[2] || path.join(__dirname, '..', 'src'));
const { stepFrame } = require(path.join(dir, 'loop.js'));

const F = /** @type {any} */ ({
  version: 'replay', running: true, paused: false, hidden: false, startedAt: 0, lastTickAt: 0,
  lastPress: 1000, lastCard: 0, lastBubble: null, lastBubbleAt: 0, lastCastTry: 1000,
  lastDialCheck: 0, geo: null, geoAt: 1000, lastGeo: null, hint: { x: 840, y: 411 },
  bad: 0, armed: true, pend: null, pressesThisDial: 0, pressStamp: null, pressWait: null,
  pressProbe: null, pressLog: [], predProbe: null, predLog: [], dialBlinks: 0,
  dialRejected: 0, dialLastPress: null, dialMaxOmega: 0, dialTravel: 0, dialPrevDelta: null,
  dialAnyFail: 0, dialAnyAt: 0, dialArm: null, armCfg: null, outcomes: [], attempts: [],
  attempt: {
    n: 1, startedAt: 1000, touched: 1000, presses: 30, dials: 1, dialHits: 0, dialMisses: 1,
    pressAccepted: 0, pressRejected: 30, widthSum: 4200, widthN: 30, maxWidth: 140, minWidth: 140,
  },
  pendingWin: { closedAt: 1000, presses: 30, verdict: 'miss' },
  cardWait: null, cardScan: 0, cardUntil: 0, lastCardRect: null, needsSeat: false,
  castHold: false, castHoldAt: 0, resultMissing: false, resultMissingAt: null,
  resultMissingAttempt: null, bubblePrev: null, bubbleMiss: 0, stallRetry: 0, lastRung: 0,
  lastBubbleCause: null, lastDialCause: null, acceptedAt: null, txtAt: 0, parseWhy: null,
  sweep: {}, textCardAt: 0, trophyWaitAt: 0, trophySettledAt: 0,
  stats: {
    frames: 0, dials: 0, dialsClosed: 0, hits: 0, misses: 0, ghosts: 0, skipped: 0, stalled: 0,
    noPress: 0, presses: 30, pressAccepted: 0, pressRejected: 30, attempts: 0, caught: 0,
    lost: 0, wins: 0, losses: 0, bubbles: 0, castRetries: 0, cards: 0, shapeHits: 0,
    cardWaits: 0, textGaps: 0, narrowHolds: 0, firstPressHeld: 0, firstPressForced: 0,
    firstPressHeldForced: 0, locksDisarmed: 0, resultMissing: 0,
  },
  opts: {
    maxMinutes: 0, lossGraceMs: 2500, lossCardHoldMs: 8000, attemptIdleMs: 25000,
    bubbleDebounceMs: 900, castRungResetMs: 10000, seatWatchdogMs: 45000, seatHoldRetryMs: 60000,
    castRetryMs: 5000, dialCheckMs: 120, resultMissingMs: 8000, press: false,
  },
});

/** @type {string[]} */
const keyEvents = [];
const card = { cx: 800, cy: 500, w: 320, h: 400, frac: 0.96, via: 'shape' };
const prompt = { cx: 810, cy: 358, n: 60, via: 'box', glyph: true };
let now = 1000;
let cardVisible = false;
let promptVisible = false;
let bubblePrev = /** @type {any} */ (null);

const io = {
  isVisible: () => true,
  now: () => now,
  findCatch: () => (cardVisible ? card : null),
  fallbackCatchCard: () => null,
  findBubble: () => (promptVisible ? prompt : null),
  bubbleConfirmed: (b, t) => {
    const same = !!bubblePrev && Math.abs(bubblePrev.x - b.cx) <= 12 &&
      Math.abs(bubblePrev.y - b.cy) <= 12 && (t - bubblePrev.at) <= 2000;
    bubblePrev = { x: b.cx, y: b.cy, at: t, n: same ? bubblePrev.n + 1 : 1 };
    F.bubblePrev = bubblePrev;
    return bubblePrev.n >= 2;
  },
  noteBubbleTap: () => {},
  tryClearGift: () => false,
  noteGiftPrompt: () => false,
  recordCatch: () => { io.resolveAttempt('caught', now, null); return 'logged'; },
  captureTextCursor: () => {},
  tap: () => true,
  space: () => true,
  clearPendingWin: () => { F.pendingWin = null; },
  startAttempt: () => F.attempt,
  resolveAttempt: (verdict, t, why) => {
    const a = F.attempt;
    if (!a) return null;
    F.attempt = null;
    F.stats.attempts++;
    F.stats[verdict === 'caught' ? 'caught' : 'lost']++;
    F.attempts.push({ verdict, why: why || null, ms: Math.round(t - a.startedAt) });
    keyEvents.push(`${Math.round(t)} ${verdict}${why ? ' (' + why + ')' : ''}`);
    return a;
  },
  sameDial: () => true,
  saveDialMemory: () => true,
  lockDial: () => null,
  dialAnywhere: () => null,
  sample: () => null,
  tryEscapeProfile: () => {},
  clearResultMissing: () => {},
  markResultMissing: () => {},
  log: (msg, extra) => {
    if (msg === 'attempt loss pending') keyEvents.push(`${Math.round(now)} loss armed (card pending)`);
    if (msg === 'late catch card') keyEvents.push(`${Math.round(now)} late catch card heldMs=${extra.heldMs}`);
    if (msg === 'catch card dismissed') keyEvents.push(`${Math.round(now)} card dismissed`);
  },
};

for (now = 1000; now <= 7000; now += 100) {
  promptVisible = now >= 1500;
  cardVisible = now >= 5500;
  stepFrame(F, now, io);
}

const verdict = F.attempts[0] ? F.attempts[0].verdict : 'open';
console.log(`loop=${path.relative(process.cwd(), dir) || dir} verdict=${verdict} caught=${F.stats.caught} lost=${F.stats.lost} cards=${F.stats.cards}`);
for (const line of keyEvents) console.log('  ' + line);
