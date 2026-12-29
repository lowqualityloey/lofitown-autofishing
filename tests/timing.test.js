'use strict';
/**
 * The press-timing maths lives inside autofish.js (it has to ship as one injected file), so
 * it is marked with sentinels and extracted here. One source, tested where it is used.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const SRC = readFileSync(join(__dirname, '..', 'autofish.js'), 'utf8');
const TIMING_SRC = readFileSync(join(__dirname, '..', 'src', 'timing.js'), 'utf8');
const LOOP_SRC = readFileSync(join(__dirname, '..', 'src', 'loop.js'), 'utf8');
const T = require('../src/timing.js');
const { refreshLossDiagnostic } = require('../src/loop.js');

/** Frames at a fixed cadence: build returns [{t, mid}] with mid = start + rate*ms/1000. */
function frames(rate, n, opts) {
  const o = opts || {};
  const step = o.step || 16.7;
  const t0 = o.t0 != null ? o.t0 : 1000;
  const start = o.start != null ? o.start : 0;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const t = t0 + i * step;
    pts.push({ t, mid: T.wrap180(start + rate * (t - t0) / 1000) + 180 });
  }
  return pts.map((p) => ({ t: p.t, mid: p.mid - 180 }));
}

test('timing core is present and exports the helpers', () => {
  for (const k of ['wrap180', 'deltaOmega', 'fitOmega', 'fitStable', 'firstPressGate', 'planPress', 'sweepBias', 'omegaBand', 'widthBand', 'cardShapeOk', 'newTriangle', 'pressOutcome', 'castRecovery', 'perfRates', 'firstPressBudget', 'firstPressCanMature', 'markFirstPressForced', 'rearmReady', 'dialFallbackWait', 'dialGhost', 'dialStalled', 'ghostBlocked', 'spinAlive', 'lossDiagnostics', 'stripCardSpecks', 'cardFrameRect', 'repairCardFrameHoles', 'cardFrameSteady']) {
    assert.equal(typeof T[k], 'function', k);
  }
});

test('wrap180 folds into (-180, 180]', () => {
  assert.equal(T.wrap180(0), 0);
  assert.equal(T.wrap180(180), -180);
  assert.equal(T.wrap180(181), -179);
  assert.equal(T.wrap180(-181), 179);
  assert.equal(T.wrap180(725), 5);
  assert.equal(T.wrap180(-365), -5);
});

test('fitOmega reads a constant fast spin, including wrapping through 0', () => {
  const pts = frames(600, 5);
  const fit = T.fitOmega(pts, { now: pts[pts.length - 1].t });
  assert.ok(Math.abs(fit.omega - 600) < 1, 'omega ' + fit.omega);
  assert.equal(fit.clamped, false);
  // 350, 355, 0, 5 deg at 16.7 ms is +300 deg/s, not a -355 deg/s jump.
  const wrap = [
    { t: 0, mid: 350 }, { t: 16.7, mid: 355 }, { t: 33.4, mid: 0 }, { t: 50.1, mid: 5 },
  ];
  const f2 = T.fitOmega(wrap, { now: 50.1 });
  assert.ok(Math.abs(f2.omega - 300) < 20, 'omega ' + f2.omega);
});

test('fitOmega resolves a slow spin the old 0.5 deg deadband reported as zero', () => {
  const pts = frames(20, 6);                       // ~0.33 deg per frame
  const fit = T.fitOmega(pts, { now: pts[pts.length - 1].t, minSpanMs: 12 });
  assert.ok(fit, 'fit should exist');
  assert.ok(Math.abs(fit.omega - 20) < 2, 'omega ' + fit.omega);
});

test('fitOmega drops one mis-tracked frame instead of believing it', () => {
  const pts = frames(120, 6);
  pts[3] = { t: pts[3].t, mid: T.wrap180(pts[3].mid + 40) };
  const clean = T.fitOmega(frames(120, 6), { now: pts[pts.length - 1].t });
  const fit = T.fitOmega(pts, { now: pts[pts.length - 1].t });
  assert.equal(fit.dropped, 1);
  assert.ok(Math.abs(fit.omega - clean.omega) < 5, 'omega ' + fit.omega);
});

test('fitOmega refuses stale frames, single frames and clamped nonsense', () => {
  const old = frames(120, 4, { t0: 0, step: 50 });   // last at 150
  assert.equal(T.fitOmega(old, { now: 500, maxAgeMs: 200 }), null);
  assert.equal(T.fitOmega([{ t: 10, mid: 3 }], { now: 10 }), null);
  assert.equal(T.fitOmega([{ t: 10, mid: 3 }, { t: 10, mid: 4 }], { now: 10 }), null);
  const fast = frames(2000, 5);
  const fit = T.fitOmega(fast, { now: fast[fast.length - 1].t });
  assert.equal(fit.omega, 1500);
  assert.equal(fit.clamped, true);
});

test('fitStable demands a mature fit before a first press on a hard dial', () => {
  const pts = frames(300, 10);
  const clean = T.fitOmega(pts, { now: pts[pts.length - 1].t, minSpanMs: 12 });
  assert.ok(clean, 'the synthetic spin fits');
  assert.equal(T.fitStable(clean, {}), true, '10 points over 150 ms is enough');
  assert.equal(T.fitStable(clean, { firstPressMinN: 11 }), false, 'too few points');
  assert.equal(T.fitStable(clean, { firstPressMinSpanMs: 200 }), false, 'too short a window');
  assert.equal(T.fitStable(Object.assign({}, clean, { rms: 5 }), {}), false, 'a noisy fit is not trusted');
  assert.equal(T.fitStable(Object.assign({}, clean, { clamped: true }), {}), false, 'a clamped rate is not trusted');
  assert.equal(T.fitStable(null, {}), false);
});

test('deltaOmega gives the planner the rate of delta, not the tracker midpoint rate', () => {
  assert.equal(T.deltaOmega(142), -142);
  assert.equal(T.deltaOmega(-142), 142);
  assert.equal(T.deltaOmega(0), 0);
  assert.equal(T.deltaOmega(null), null);
  // Live 2026-11-03, The Bloop (Legendary): a 40 deg dial at a mid rate of -116..-142 deg/s.
  // delta = pin - mid, so its rate is the negation. At delta -16 inside a 40 deg arc (win 16) the
  // converted rate is inside-now; the raw mid rate waits for the opposite crossing.
  const contain = { trigger: 'contain', midDeg: 6, marginDeg: 4, leadMs: 25, horizonMs: 40 };
  const fixed = T.planPress({ t: 1000, width: 40, armed: true, delta: -16, omega: T.deltaOmega(-142) }, contain);
  assert.equal(fixed.reason, 'inside-now');
  assert.equal(fixed.press, true);
  const raw = T.planPress({ t: 1000, width: 40, armed: true, delta: -16, omega: -142 }, contain);
  assert.equal(raw.press, false, 'the raw midpoint rate waits for the opposite crossing');
  assert.notEqual(raw.reason, 'inside-now');
  // Conversion happens once at the source; the tracker keeps the midpoint rate for tracking.
  assert.match(SRC, /const omega = deltaOmega\(midOmega\)/);
  assert.match(SRC, /geo\._om = midOmega/);
});

test('a short shrinking narrow dial is a ghost, not a skipped fish', () => {
  const ghost = { presses: 0, heldMs: 2743, width: 30, widthShrink: 10, travel: 35 };
  assert.equal(T.dialGhost(ghost, {}), true, 'the live 30-40 deg fade is a ghost');
  assert.equal(T.dialGhost(Object.assign({}, ghost, { travel: 0 }), {}), true, 'the old static ghost stays a ghost');
  assert.equal(T.dialGhost(Object.assign({}, ghost, { heldMs: 15900 }), {}), false, 'a real dial timing out is not a ghost');
  assert.equal(T.dialGhost(Object.assign({}, ghost, { width: 70 }), {}), false, 'a wide real dial is not a ghost');
  assert.equal(T.dialGhost(Object.assign({}, ghost, { widthShrink: 2 }), {}), false, 'without a fade it is a skipped dial');
  assert.equal(T.dialGhost(Object.assign({}, ghost, { presses: 1 }), {}), false, 'a pressed dial is never a ghost');
  assert.equal(T.dialGhost(ghost, { ghostMaxMs: 2000 }), false, 'the lifetime is configurable');
  assert.match(LOOP_SRC, /const ghost = dialGhost\(\{ presses, heldMs, width, widthShrink, travel: F\.dialTravel \}, F\.opts\)/);
  assert.match(LOOP_SRC, /F\.ghostGeo = \{/);
  assert.match(LOOP_SRC, /F\.lastLockAt = 0/, 'the memo must be cleared on a ghost');
  assert.match(LOOP_SRC, /const last = presses > 0 \? F\.dialLastPress : null/, 'zero-press telemetry must not reuse the previous press');
});

test('a narrow dial with a fresh spin holds the lock through blind frames', () => {
  // Live 85%: two 40 deg dials, spin 50-140 deg/s, ring lost just before the pin arrived,
  // zero presses, both fish gone. A fade sits still, so fresh spin tells them apart. The
  // witness is the sampler's own frozen _om/_mt: no new state, and the certified fade below
  // (still ring, no spin) still ghosts on schedule because the hold never engages for it.
  assert.equal(T.spinAlive({ width: 40, _om: 120, _mt: 900 }, 1000), true);
  assert.equal(T.spinAlive({ width: 40, _om: 0, _mt: 900 }, 1000), false, 'a still fade never holds');
  assert.equal(T.spinAlive({ width: 40, _om: null, _mt: 900 }, 1000), false, 'unmeasured spin never holds');
  assert.equal(T.spinAlive({ width: 40, _om: 120, _mt: 0 }, 1000), false, 'stale spin expires on its own');
  assert.equal(T.spinAlive({ width: 70, _om: 120, _mt: 900 }, 1000), false, 'wide dials keep the old path');
  assert.equal(T.spinAlive(null, 1000), false);
  assert.match(LOOP_SRC, /spinAlive\(F\.geo, t\)/);
  assert.doesNotMatch(SRC, /lastSpinAt/, 'the witness lives on the lock, not in new state');
});

test('a ghost cooldown blocks the same fading circle but allows a wider real dial', () => {
  const ghost = { cx: 840, cy: 411, R: 96, width: 35, until: 5000 };
  assert.equal(T.ghostBlocked({ cx: 842, cy: 412, R: 96 }, 35, 4000, ghost, {}), true);
  assert.equal(T.ghostBlocked({ cx: 842, cy: 412, R: 96 }, 70, 4000, ghost, {}), false, 'a width jump is a new triangle');
  assert.equal(T.ghostBlocked({ cx: 842, cy: 412, R: 96 }, 35, 6000, ghost, {}), false, 'the cooldown expires');
  assert.equal(T.ghostBlocked({ cx: 900, cy: 411, R: 96 }, 35, 4000, ghost, {}), false, 'only the same circle is blocked');
  assert.equal(T.ghostBlocked(null, 35, 4000, ghost, {}), false);
  assert.match(SRC, /ghostBlocked\(g, g\.width, tNow, F\.ghostGeo, F\.opts\)/);
  assert.match(SRC, /ghostBlocked\(locked, locked\.width, tNow, F\.ghostGeo, F\.opts\)/);
  assert.match(SRC, /ghostBlocked\(geo, geo\.width, t, F\.ghostGeo, F\.opts\)/);
});

test('fast first press is an opt-in bypass of the first-press gate', () => {
  // The default is unchanged: a narrow or fast dial still gets the stable-fit hold.
  assert.equal(T.firstPressGate(45, 700, {}), true, 'a narrow, fast dial is gated');
  assert.equal(T.firstPressGate(100, 320, {}), true, 'a wide, fast dial is gated');
  assert.equal(T.firstPressGate(45, 120, {}), true, 'a narrow, slow dial is gated');
  assert.equal(T.firstPressGate(90, 120, {}), false, 'a wide, slow dial is not gated');
  assert.equal(T.firstPressGate(60, 299, {}), false, 'the boundary is width < 60 or omega >= 300');
  assert.equal(T.firstPressGate(59.9, 299, {}), true);
  assert.equal(T.firstPressGate(90, 300, {}), true);
  // Opting in bypasses the gate without changing the crossing planner.
  assert.equal(T.firstPressGate(45, 700, { fastFirstPress: true }), false);
  assert.equal(T.firstPressGate(45, null, { fastFirstPress: true }), false);
  assert.equal(T.firstPressGate(null, 700, { fastFirstPress: true }), false);
  assert.match(LOOP_SRC, /firstPressGate\(s\.width, s\.omega, F\.opts\)/, 'step() uses the shared gate');
  assert.match(SRC, /fastFirstPress: false/, 'the mode is off by default');
  assert.match(SRC, /if \(patch\.fastFirstPress != null\) F\.opts\.fastFirstPress = !!patch\.fastFirstPress/,
    'tune() can switch the live run without a restart');
  assert.match(SRC, /fastFirstPress: !!opts\.fastFirstPress/, 'calibration reports the opt-in state');
});

test('a stalled ring can be named instead of charged as a miss or a ghost, opt-in only', () => {
  // 2026-11-24 ledger: all 167 narrow first-dial misses and 245 of 282 narrow ghosts came from
  // 3.9.55's stuck result sessions (34 s attempts, 10-13 s rings); 3.9.56/57 had none in 1,277
  // narrow dials. closeDial scored those rings as aiming errors. stallDialMs names them instead.
  const on = { stallDialMs: 9000 };
  const cases = [
    ['off by default: the old miss verdict is unchanged', { presses: 2, heldMs: 13000, sincePress: 12500, width: 55 }, {}, false],
    ['a press the game never settled, on a long-held narrow ring, is a stall', { presses: 2, heldMs: 13000, sincePress: 12500, width: 55 }, on, true],
    ['a fresh press is not a stall, however long the ring has lived', { presses: 2, heldMs: 13000, sincePress: 500, width: 55 }, on, false],
    ['a normal 15.9 s dial with a miss is not a stall before the threshold', { presses: 2, heldMs: 5000, sincePress: 4500, width: 55 }, on, false],
    ['a genuine wide miss keeps its miss verdict', { presses: 2, heldMs: 13000, sincePress: 12500, width: 100 }, on, false],
    ['a long still ring is a stall, not the ~2.7 s fade the ghost rule is for', { presses: 0, heldMs: 10000, ghost: true, width: 45 }, on, true],
    ['a real fade stays a ghost', { presses: 0, heldMs: 2000, ghost: true, width: 45 }, on, false],
    ['an unpressed fish that is not ghost-shaped is untouched', { presses: 0, heldMs: 10000, ghost: false, width: 45 }, on, false],
  ];
  for (const [why, st, opts, want] of cases) assert.equal(T.dialStalled(st, opts), want, why);
  assert.match(LOOP_SRC, /const stalled = dialStalled\(\{ presses, heldMs, sincePress, ghost, width \}, F\.opts\)/,
    'closeDial asks the helper');
  assert.match(LOOP_SRC, /F\.stats\[DIAL_COUNTER\[verdict\]\]\+\+/, 'the verdict names its counter through one map');
  assert.match(LOOP_SRC, /const verdict = stalled \? 'stalled'/, 'the verdict is named before ghost/miss');
  assert.match(LOOP_SRC, /if \(ghost && !stalled && F\.geo\)/, 'a stall must not start the ghost cooldown');
  assert.match(SRC, /stalled: 0/, 'the counter is initialized');
  assert.match(SRC, /stallDialMs: 0/, 'the option is off in the shipped defaults');
});

test('the first-press hold is a fraction of one pass, not a fixed ceiling', () => {
  // A 45 deg arc at 700 deg/s is under the pin for 64 ms. The old 2500 ms ceiling skipped ~4 passes
  // of exactly the fish the player is watching; that is the reported "it did a round turn".
  const fast = T.firstPressBudget(45, 700, {});
  assert.ok(fast > 20 && fast < 30, 'budget ' + fast);
  assert.ok(T.firstPressBudget(60, 1100, {}) < 25);
  const slow = T.firstPressBudget(165, 120, {});
  assert.ok(slow > 400 && slow < 600, 'the slow dial keeps a long, useful fit: ' + slow);
  assert.equal(T.firstPressBudget(90, null, {}), 2500, 'no rate: keep the ceiling');
  assert.equal(T.firstPressBudget(90, 0, {}), 2500, 'a static dial cannot be waited on');
  assert.equal(T.firstPressBudget(0, 300, {}), 2500, 'no width: keep the ceiling');
  assert.equal(T.firstPressBudget(90, 10, { firstPressMaxWaitMs: 800 }), 800, 'the ceiling still caps');
  assert.equal(T.firstPressBudget(45, -700, {}), fast, 'spin direction does not matter');
  // the step() gate has to use the budget, not the raw ceiling
  assert.match(LOOP_SRC, /firstPressBudget\(Number\(s\.width\)/);
  assert.match(TIMING_SRC, /firstPressMaxTransitFrac/);
});

test('the first-press hold is skipped when its budget cannot fit the fit it waits for', () => {
  // Live 2026-11-18: firstPressHeld and firstPressForced were both 37 - every dial the gate held
  // was forced anyway, so a short budget only delayed the press on the same two-point fit.
  assert.equal(T.firstPressCanMature(150, {}), true, 'exactly the 150 ms fit is enough');
  assert.equal(T.firstPressCanMature(149, {}), false, 'one ms short cannot mature');
  assert.equal(T.firstPressCanMature(0, {}), false);
  assert.equal(T.firstPressCanMature(NaN, {}), false);
  assert.equal(T.firstPressCanMature(120, { firstPressMinSpanMs: 100 }), true,
    'the fit span is configurable');
  // A 45 deg dial at 700 deg/s budgets ~26 ms, far below the fit: press on the open frame instead.
  assert.equal(T.firstPressCanMature(T.firstPressBudget(45, 700, {}), {}), false);
  // A 165 deg dial at 120 deg/s keeps its long, useful fit.
  assert.equal(T.firstPressCanMature(T.firstPressBudget(165, 120, {}), {}), true);
  assert.match(LOOP_SRC, /firstPressCanMature\(budget, F\.opts\)/, 'the gate consults the budget test');
});

test('a narrow dial with no spin estimate releases the first press promptly', () => {
  const narrow = T.firstPressBudget(35, null, {});
  assert.ok(narrow > 30 && narrow < 60,
    'a 35 deg dial with no rate must release in one pass, not 2.5 s: ' + narrow);
  assert.equal(T.firstPressBudget(35, 0, {}), narrow, 'a static estimate is still no estimate');
  assert.equal(T.firstPressBudget(35, null, { firstPressMaxWidthDeg: 30 }), 2500,
    'only a narrow dial gets the assumed rate');
});

test('the recovery scan backs off instead of running every second', () => {
  // One whole-surface pass is a ~257k-test annulus sweep (250-300 ms measured); at a fixed 900 ms
  // cadence that was a stall every second while the character waited for a bite.
  assert.equal(T.dialFallbackWait(0, {}), 900);
  assert.equal(T.dialFallbackWait(1, {}), 1800);
  assert.equal(T.dialFallbackWait(2, {}), 3600);
  assert.equal(T.dialFallbackWait(3, {}), 6000, 'capped');
  assert.equal(T.dialFallbackWait(9, {}), 6000, 'never unbounded');
  assert.equal(T.dialFallbackWait(null, {}), 900, 'a fresh run starts prompt');
  assert.equal(T.dialFallbackWait(-1, {}), 900);
  assert.equal(T.dialFallbackWait(4, { dialFallbackMaxMs: 1200 }), 1200);
  // the scan must use the backoff, and a cast must reset it
  assert.match(SRC, /dialFallbackWait\(F\.dialAnyFail, F\.opts\)/);
  assert.match(LOOP_SRC, /F\.dialAnyFail = 0; F\.dialAnyAt = 0/);
});

test('the first press on a narrow or fast dial waits for a mature fit, only when the budget can pay', () => {
  assert.match(LOOP_SRC, /fitStable\(s\.fit, F\.opts\)/);
  assert.match(LOOP_SRC, /F\.pressesThisDial === 0/);
  assert.match(LOOP_SRC, /firstPressGate\(s\.width, s\.omega, F\.opts\)/);
  assert.match(TIMING_SRC, /Number\(width\) < \(cfg\.firstPressMaxWidthDeg \|\| 60\)/);
  assert.match(TIMING_SRC, /Math\.abs\(Number\(omega\) \|\| 0\) >= \(cfg\.firstPressFastOmega \|\| 300\)/);
  assert.match(LOOP_SRC, /firstPressCanMature\(budget, F\.opts\)/, 'a budget too short for the fit is skipped');
  assert.match(LOOP_SRC, /if \(heldMs < budget\)/, 'the hold must not starve a dial');
  assert.match(LOOP_SRC, /F\.stats\.firstPressHeld/);
  assert.match(LOOP_SRC, /markFirstPressForced\(F\.stats, F\.geo\)/);
  assert.match(LOOP_SRC, /L\('first press held'/);
  assert.match(LOOP_SRC, /L\('first press forced'/);
});

test('a held first press that later forces is counted once per dial', () => {
  const held = { _firstHeld: true };
  const stats = { firstPressForced: 0, firstPressHeldForced: 0 };
  assert.equal(T.markFirstPressForced(stats, held), true);
  assert.equal(stats.firstPressForced, 1);
  assert.equal(stats.firstPressHeldForced, 1);
  assert.equal(T.markFirstPressForced(stats, held), false, 'one force event per dial');
  assert.equal(stats.firstPressForced, 1);
  assert.equal(stats.firstPressHeldForced, 1);

  const unheld = {};
  const unheldStats = { firstPressForced: 0, firstPressHeldForced: 0 };
  assert.equal(T.markFirstPressForced(unheldStats, unheld), true);
  assert.equal(unheldStats.firstPressForced, 1);
  assert.equal(unheldStats.firstPressHeldForced, 0);

  assert.match(LOOP_SRC, /markFirstPressForced\(F\.stats, F\.geo\)/);
  assert.match(SRC, /firstPressHeldForced: 0/);
  assert.match(SRC, /firstPressHeldForced: s\.firstPressHeldForced \|\| 0/);
});

test('cast-prompt loss diagnostics are read-only and explicit', () => {
  const b = { cx: 104, cy: 250, w: 90, h: 40, via: 'box', glyph: true };
  const prev = { x: 100, y: 245, at: 1000, n: 1, blockedUntil: 0 };
  assert.deepEqual(T.lossDiagnostics(b, 1100, prev, true), {
    promptChannel: 'box', glyph: true, confirmed: true,
    x: 104, y: 250, w: 90, h: 40, catchCardPending: true,
  });
  assert.equal(T.lossDiagnostics(Object.assign({}, b, { via: 'anywhere' }), 1100, prev, false).confirmed, false);
  assert.equal(T.lossDiagnostics(Object.assign({}, b, { glyph: false }), 1100, prev, false).confirmed, false);
  assert.equal(T.lossDiagnostics(b, 1100, null, false).confirmed, false);
  assert.equal(T.lossDiagnostics(b, 4001, prev, false).confirmed, false, 'stale sighting');
  assert.equal(T.lossDiagnostics(b, 1100, Object.assign({}, prev, { blockedUntil: 1200 }), false).confirmed, false);
  assert.equal(T.lossDiagnostics(null, 1100, prev, true).promptChannel, null);
  assert.match(LOOP_SRC, /const diag = refreshLossDiagnostic\(F\.attempt, b, t, F\.bubblePrev, awaitingCard\)/);
  const branch = LOOP_SRC.slice(LOOP_SRC.indexOf('// 1. a bubble'), LOOP_SRC.indexOf('// 1. a bubble') + 2800);
  assert.ok(branch.indexOf('refreshLossDiagnostic') < branch.indexOf('if (!F.attempt.pendingLoss)'),
    'the diagnostic must refresh before the pending-only decision guard');
  assert.match(SRC, /lossDiag: a\.lossDiag \|\| null/);
  assert.match(LOOP_SRC, /L\('attempt loss pending', Object\.assign\(\{ n: F\.attempt\.n \}, diag\)\)/);
});

test('a pending loss refreshes lossDiag on a later prompt sighting', () => {
  const attempt = { pendingLoss: 1000, lossDiag: null };
  const firstBubble = { cx: 104, cy: 250, w: 90, h: 40, via: 'box', glyph: true };
  const first = refreshLossDiagnostic(attempt, firstBubble, 1100, null, false);
  assert.equal(first.confirmed, false);
  assert.equal(first.catchCardPending, false);
  assert.equal(attempt.lossDiag, first);
  assert.equal(attempt.pendingLoss, 1000);

  const prev = { x: 104, y: 250, at: 1100, n: 1, blockedUntil: 0 };
  const later = refreshLossDiagnostic(attempt, firstBubble, 1300, prev, true);
  assert.equal(later.confirmed, true);
  assert.equal(later.catchCardPending, true);
  assert.notEqual(later, first, 'a later sighting must produce a fresh diagnostic');
  assert.equal(attempt.lossDiag, later, 'the later diagnostic must replace the first one');
  assert.equal(attempt.pendingLoss, 1000, 'refreshing must not resolve or clear the pending loss');
});

test('planPress presses only inside the window, and schedules the crossing', () => {
  const base = { t: 1000, width: 90, armed: true };
  const opt = { trigger: 'angle', midDeg: 6, leadMs: 25, horizonMs: 40 };
  // 300 deg/s, midpoint 9.6 deg short of the pin: the crossing is 32 ms out, press 7 ms out.
  const sched = T.planPress(Object.assign({}, base, { delta: -9.6, omega: 300 }), opt);
  assert.equal(sched.reason, 'schedule');
  assert.equal(sched.press, false);
  assert.ok(Math.abs(sched.at - (1000 + std(-9.6, 300, 25))) < 0.01, 'at ' + sched.at);
  assert.ok(Math.abs(sched.at - 1007) < 0.01, 'at ' + sched.at);
  // Already inside the lead time and still inside the window: press now.
  const now = T.planPress(Object.assign({}, base, { delta: -6, omega: 300 }), opt);
  assert.equal(now.press, true);
  assert.equal(now.reason, 'now-inside');
  // Crossing is far away: no timer, no press.
  const wait = T.planPress(Object.assign({}, base, { delta: -60, omega: 300 }), opt);
  assert.equal(wait.press, false);
  assert.equal(wait.armAt, null);
  // Disarmed: nothing happens at all.
  const off = T.planPress(Object.assign({}, base, { delta: -6, omega: 300, armed: false }), opt);
  assert.equal(off.press, false);
  assert.equal(off.armAt, null);
});

test('contain takes an open window whichever side the arc is passing on', () => {
  // Live 2026-11-02: a 30 deg dial produced 279 consecutive 'wait' frames and no press, because the
  // open-window branch also demanded delta * omega > 0. Inside is inside.
  const contain = { trigger: 'contain', midDeg: 6, marginDeg: 4, leadMs: 25 };
  const toward = T.planPress({ t: 1000, width: 30, armed: true, delta: 5, omega: -30 }, contain);
  assert.equal(toward.reason, 'inside-now');
  assert.equal(toward.press, true);
  const away = T.planPress({ t: 1000, width: 30, armed: true, delta: 5, omega: 30 }, contain);
  assert.equal(away.reason, 'inside-now');
  // ... but never from outside the window.
  const outside = T.planPress({ t: 1000, width: 30, armed: true, delta: 20, omega: -30 }, contain);
  assert.notEqual(outside.reason, 'inside-now');
  assert.equal(outside.press, false);
});

function std(delta, omega, leadMs) {
  const period = 360 / Math.abs(omega / 1000);
  let toJudge = -delta / (omega / 1000);
  toJudge = ((toJudge % period) + period) % period;
  return toJudge - leadMs;
}

test('planPress keeps an armed timer that is still on plan, and re-aims a drifted one', () => {
  const opt = { trigger: 'angle', midDeg: 6, leadMs: 25, horizonMs: 40, replanMs: 8 };
  const at = 1000 + std(-9.6, 300, 25);
  const keep = T.planPress({ t: 1000, width: 90, armed: true, delta: -9.6, omega: 300, pendingAt: at + 2 }, opt);
  assert.equal(keep.cancel, false);
  assert.equal(keep.armAt, null);
  const again = T.planPress({ t: 1000, width: 90, armed: true, delta: -9.6, omega: 300, pendingAt: at + 20 }, opt);
  assert.equal(again.cancel, true);
  assert.ok(again.armAt != null);
});

test('containment accepts a late press the angle rule would drop', () => {
  // 746 deg/s: 18.7 deg of travel in the 25 ms lead. The drawn arc is 90 deg wide.
  const st = { t: 1000, width: 90, armed: true, delta: -2, omega: 746 };
  const angle = T.planPress(st, { trigger: 'angle', midDeg: 6, leadMs: 25 });
  const contain = T.planPress(st, { trigger: 'contain', marginDeg: 4, leadMs: 25 });
  assert.equal(angle.press, false, 'midpoint rule sees 16.7 deg of overshoot');
  assert.equal(contain.press, true, 'containment still sees the arc under the pin');
  // Outside the arc, containment must refuse just as hard.
  const out = T.planPress({ t: 1000, width: 90, armed: true, delta: -30, omega: 746 },
    { trigger: 'contain', marginDeg: 4, leadMs: 25 });
  assert.equal(out.press, false);
});

test('contain takes an open window after the midpoint instead of waiting a turn', () => {
  // 300 deg/s, 90 deg arc (win 41 after the 4 deg margin): the pin is 30 deg past the midpoint,
  // still inside, and the next midpoint crossing is ~1.1 s away.
  const contain = { trigger: 'contain', marginDeg: 4, leadMs: 25 };
  const past = T.planPress({ t: 1000, width: 90, armed: true, delta: 30, omega: 300 }, contain);
  assert.equal(past.press, true);
  assert.equal(past.reason, 'inside-now');
  assert.equal(past.cancel, true, 'an early press must drop a pending midpoint timer');
  // Approaching the midpoint: also an open window, so it is taken. The old rule waited for the
  // crossing on one sign only, which on a narrow dial meant waiting a whole rotation and pressing
  // nothing (live 2026-11-02: 279 'wait' frames on a 30 deg dial).
  const coming = T.planPress({ t: 1000, width: 90, armed: true, delta: -30, omega: 300 }, contain);
  assert.equal(coming.press, true);
  assert.equal(coming.reason, 'inside-now');
  // Past the midpoint but outside the window: nothing to take.
  const outside = T.planPress({ t: 1000, width: 90, armed: true, delta: 60, omega: 300 }, contain);
  assert.equal(outside.press, false);
  // Inside now but the lead carries the pin out of the window: wait for the next crossing.
  const edge = T.planPress({ t: 1000, width: 90, armed: true, delta: 38, omega: 300 }, contain);
  assert.equal(edge.press, false);
  assert.notEqual(edge.reason, 'inside-now');
  // 'angle' never takes an early edge; it keeps the midpoint rule.
  const angle = T.planPress({ t: 1000, width: 90, armed: true, delta: 30, omega: 300 },
    { trigger: 'angle', midDeg: 6, leadMs: 25 });
  assert.equal(angle.press, false);
  // Disarmed stays disarmed even when the window is open.
  const off = T.planPress({ t: 1000, width: 90, armed: false, delta: 30, omega: 300 }, contain);
  assert.equal(off.press, false);
  assert.equal(off.reason, 'disarmed');
});

test('planPress follows the spin direction and never fires backwards', () => {
  const opt = { trigger: 'angle', midDeg: 6, leadMs: 25, horizonMs: 40 };
  // Spinning the other way, 30 deg past the pin: the next crossing is nearly a whole turn out.
  const far = T.planPress({ t: 1000, width: 90, armed: true, delta: 30, omega: -300 }, opt);
  assert.equal(far.press, false);
  assert.equal(far.armAt, null);
  // Approaching from the other side, inside the lead: press.
  const near = T.planPress({ t: 1000, width: 90, armed: true, delta: 5, omega: -300 }, opt);
  assert.equal(near.press, true);
});

test('planPress falls back to the angle rule when a static dial is all we have', () => {
  const st = { t: 1000, width: 90, armed: true, delta: 3, omega: null };
  assert.equal(T.planPress(st, { trigger: 'contain', leadMs: 25 }).press, true);
  // 60 deg is outside a 90 deg arc (half-width 45) even with containment.
  assert.equal(T.planPress({ t: 1000, width: 90, armed: true, delta: 60, omega: 0 }, { trigger: 'contain' }).press, false);
});

test('sweepBias cycles the probe offsets in order', () => {
  assert.equal(T.sweepBias(null, 0), 0);
  const cfg = { min: -30, max: 30, step: 15 };
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((i) => T.sweepBias(cfg, i)), [-30, -15, 0, 15, 30, -30]);
  assert.deepEqual([0, 1].map((i) => T.sweepBias({ biases: [10, -10] }, i)), [10, -10]);
});


test('cardShapeOk accepts a measured catch card and rejects the reel panel', () => {
  // Measured live: real cards 296-336 wide, ink 0.12-0.23. The 204x272 reel panel: ink 0.47-0.59.
  assert.deepEqual(T.cardShapeOk({ w: 300, h: 440, ink: 0.18 }), { card: true, why: 'ok' });
  assert.deepEqual(T.cardShapeOk({ w: 336, h: 436, ink: 0.12 }), { card: true, why: 'ok' });
  assert.equal(T.cardShapeOk({ w: 204, h: 272, ink: 0.5 }).card, false);
  assert.equal(T.cardShapeOk({ w: 204, h: 272, ink: 0.5 }).why, 'narrow');
});

test('the card-rect detector and backfill helpers are gone with the card-first display', () => {
  assert.equal(T.cardRectFromPixels, undefined);
  assert.equal(T.cardRectBackfillPlan, undefined);
  assert.equal(T.cardRectBackfillResult, undefined);
});

test('cardShapeOk separates on ink once the panel is wide enough', () => {
  assert.equal(T.cardShapeOk({ w: 300, h: 440, ink: 0.5 }).card, false);
  assert.equal(T.cardShapeOk({ w: 300, h: 440, ink: 0.5 }).why, 'inky');
  assert.equal(T.cardShapeOk({ w: 300, h: 440, ink: 0.47 }).card, false);
  assert.equal(T.cardShapeOk({ w: 300, h: 440, ink: 0.46 }).card, false);   // strictly under 0.46
  assert.equal(T.cardShapeOk({ w: 300, h: 440, ink: 0.391 }).card, true, 'accepts illustrated Epic/Legendary cards');
  assert.equal(T.cardShapeOk({ w: 300, h: 440, ink: 0.29 }).card, true);
});

test('cardShapeOk thresholds are overridable and a missing match is not a card', () => {
  assert.equal(T.cardShapeOk({ w: 100, h: 400, ink: 0.1 }, { minW: 90 }).card, true);
  assert.equal(T.cardShapeOk({ w: 300, h: 400, ink: 0.4 }, { maxInk: 0.5 }).card, true);
  assert.equal(T.cardShapeOk(null).card, false);
  assert.equal(T.cardShapeOk(null).why, 'none');
  assert.equal(T.cardShapeOk(undefined).card, false);
});

test('omegaBand splits presses into the four speed bands', () => {
  assert.equal(T.omegaBand(0), 'slow');
  assert.equal(T.omegaBand(120), 'slow');
  assert.equal(T.omegaBand(149.9), 'slow');
  assert.equal(T.omegaBand(150), 'mid');
  assert.equal(T.omegaBand(-260), 'mid');
  assert.equal(T.omegaBand(300), 'fast');
  assert.equal(T.omegaBand(746), 'blur');
  assert.equal(T.omegaBand(null), 'slow');
  assert.equal(T.omegaBand(undefined), 'slow');
});

test('widthBand separates the narrow dials rare fish paint from the wide ones', () => {
  assert.equal(T.widthBand(30), 'narrow');
  assert.equal(T.widthBand(59.9), 'narrow');
  assert.equal(T.widthBand(60), 'mid');
  assert.equal(T.widthBand(99.9), 'mid');
  assert.equal(T.widthBand(100), 'wide');
  assert.equal(T.widthBand(139.9), 'wide');
  assert.equal(T.widthBand(140), 'full');
  assert.equal(T.widthBand(200), 'full');
  assert.equal(T.widthBand(null), 'unknown');
  assert.equal(T.widthBand(undefined), 'unknown');
  assert.equal(T.widthBand(0), 'unknown');
});

test('an attempt records dial width and the reports expose width and rarity', () => {
  // The rare-fish complaint needs a number, not a hunch: attempts are scored per width band, and
  // caught fish are also grouped by rarity. Both feed the panel's accuracy line.
  assert.match(SRC, /a\.avgWidth = a\.widthN \?/, 'resolveAttempt computes the average dial width');
  assert.match(SRC, /F\.widths\[a\.widthBand\]/, 'attempts land in a width bucket');
  assert.match(SRC, /F\.rarities\[a\.rarity\]/, 'caught fish land in a rarity bucket');
  assert.match(SRC, /F\.widthReport = function/, 'the width report exists');
  assert.match(SRC, /F\.rarityReport = function/, 'the rarity report exists');
  assert.match(SRC, /F\.calibration = function/, 'the calibration surface exists');
  assert.match(SRC, /F\.tune = function/, 'the timing knobs are adjustable from the console');
  assert.match(SRC, /byWidth: F\.widthReport\(\), byRarity: F\.rarityReport\(\)/, 'accuracy carries both reports');
});

test('newTriangle: the first press of a lock is always allowed', () => {
  assert.equal(T.newTriangle(null, { delta: 3, width: 120, t: 2000, omega: 300 }, 0, {}), true);
});

test('newTriangle: the same triangle still under the pin is not a new spawn', () => {
  // 300 deg/s: 250 ms later the wedge moved 75 deg, exactly what the fit predicts.
  const press = { delta: 0, width: 120, t: 1000 };
  const s = { delta: 75, width: 121, t: 1250, omega: 300 };
  assert.equal(T.newTriangle(press, s, 1, {}), false, 'a second press here would subtract the last gain');
});

test('newTriangle: a thickness jump means the game spawned a new triangle', () => {
  const press = { delta: 0, width: 120, t: 1000 };
  const s = { delta: 75, width: 126, t: 1250, omega: 300 };
  assert.equal(T.newTriangle(press, s, 0, {}), true);
});

test('newTriangle: a delta jump beyond the predicted rotation is a new spawn', () => {
  const press = { delta: 0, width: 120, t: 1000 };
  const s = { delta: -120, width: 120, t: 1250, omega: 300 };   // predicted +75, seen -120
  assert.equal(T.newTriangle(press, s, 0, {}), true);
});

test('newTriangle: the ring blinking out twice is a new spawn', () => {
  const press = { delta: 0, width: 120, t: 1000 };
  const s = { delta: 10, width: 120, t: 1100, omega: 300 };
  assert.equal(T.newTriangle(press, s, 2, {}), true);
});

test('a proven new triangle under the pin re-arms and presses now; an unchanged one does not', () => {
  // The frame loop used to demand the wedge leave the window before re-arming, so a new triangle
  // that spawned with the pin already inside waited a full leave-and-return (live 2026-11-18:
  // 61% of non-final slow dials got one press). The decision is spawnProven alone; planPress then
  // takes the open window on the next frame.
  assert.equal(T.rearmReady(false, 1, 12), false, 'an unchanged triangle must not re-arm');
  assert.equal(T.rearmReady(true, 1, 12), true, 'a proven spawn re-arms');
  assert.equal(T.rearmReady(true, 11, 12), true);
  assert.equal(T.rearmReady(true, 12, 12), false, 'the per-dial cap still stops a runaway');
  assert.equal(T.rearmReady(true, 0, 0), true, 'a missing cap falls back to 12');

  const opts = { trigger: 'contain', insideNowMs: 60, leadMs: 25, midDeg: 6, marginDeg: 4, horizonMs: 40, replanMs: 8 };
  const press = { delta: 40, width: 120, t: 992 };
  const same = { delta: 37.6, width: 120, t: 1000, omega: -300 };   // exactly the predicted rotation
  const proven = T.newTriangle(press, same, 0, {});
  assert.equal(proven, false);
  const held = T.planPress({ t: 1000, width: 120, delta: 40, omega: -300, armed: T.rearmReady(proven, 1, 12) }, opts);
  assert.equal(held.reason, 'disarmed', 'no spawn, no press');
  assert.equal(held.press, false);

  const spawned = { delta: 37.6, width: 126, t: 1000, omega: -300 };   // a thickness jump proves it
  assert.equal(T.newTriangle(press, spawned, 0, {}), true);
  assert.equal(Math.abs(40) > 59 + 12, false, 'the pin is already inside the new window');
  const planned = T.planPress({ t: 1000, width: 126, delta: 40, omega: -300, armed: T.rearmReady(true, 1, 12) }, opts);
  assert.equal(planned.reason, 'inside-now');
  assert.equal(planned.press, true, 'pressed on the next plan, with no rotation wait');
});

test('newTriangle: continuous rotation with no jump stays one triangle', () => {
  const press = { delta: 10, width: 90, t: 1000 };
  let s = { delta: 10, width: 90, t: 1000, omega: 420 };
  for (let i = 1; i <= 6; i++) {
    const t = 1000 + i * 16.7;
    s = { delta: T.wrap180(10 + 420 * (t - 1000) / 1000), width: 90, t, omega: 420 };
    assert.equal(T.newTriangle(press, s, 0, {}), false, 'frame ' + i);
  }
});


test('castRecovery walks up a bounded ladder: tap, then the keybind as well', () => {
  // Rung 1 is the normal path: click the bubble and nothing else.
  assert.deepEqual(T.castRecovery(1), { tap: true, space: false, walk: false });
  // A click that changed nothing buys the game's own keybind as well.
  assert.deepEqual(T.castRecovery(2), { tap: true, space: true, walk: false });
  // The click is NEVER dropped: a prompt is a button. Dropping it turned the ladder into a
  // one-way door (measured live 2026-10-29: 140 cast retries, rungs 14-36, every one tap:false,
  // while a REEL! prompt sat on screen for twenty minutes).
  assert.deepEqual(T.castRecovery(3), { tap: true, space: true, walk: false });
  assert.deepEqual(T.castRecovery(9), { tap: true, space: true, walk: false });
});

test('perfRates reports calls/second, ms/call, ms/s and share of wall time', () => {
  const r = T.perfRates({ sample: 600, findCatch: 0 }, { sample: 1200, findCatch: 0 }, 10_000);
  assert.equal(r.sample.callsPerSec, 60);
  assert.equal(r.sample.msPerCall, 2);
  assert.equal(r.sample.msPerSec, 120);
  assert.equal(r.sample.share, 0.12);
  assert.equal(r.findCatch.msPerCall, null);
  assert.equal(r.findCatch.msPerSec, 0);
  assert.deepEqual(T.perfRates({}, {}, 0), {}, 'nothing measured is an empty report, not NaN');
  // no uptime yet: rates are unknown, but a per-call average is still knowable
  const cold = T.perfRates({ sample: 10 }, { sample: 5 }, 0);
  assert.equal(cold.sample.callsPerSec, null);
  assert.equal(cold.sample.msPerSec, null);
  assert.equal(cold.sample.msPerCall, 0.5);
});

test('castRecovery never walks - a walk would stand the character out of the fishing seat', () => {
  // Seat-based fishing: the cast prompt only exists while seated, so walking cannot recover a cast
  // and can strand the character somewhere unfishable (measured live 2026-10-28).
  for (let n = 0; n < 40; n++) assert.equal(T.castRecovery(n).walk, false, 'rung ' + n);
  // Bounded: the last rung repeats, and it still taps.
  assert.deepEqual(T.castRecovery(5), { tap: true, space: true, walk: false });
  assert.deepEqual(T.castRecovery(39), { tap: true, space: true, walk: false });
  // Junk input must not crash.
  assert.deepEqual(T.castRecovery(0), { tap: true, space: false, walk: false });
  assert.deepEqual(T.castRecovery(null), { tap: true, space: false, walk: false });
  assert.equal(T.castRecovery(2.7).tap, true);
});

// A press is not a win. The game either spawns a fresh triangle (accepted) or keeps the same one
// (rejected), and only the finishing press ever closes the dial - so the dial's "ended soon after"
// verdict cannot score timing. These are the press's own verdicts.

test('a press is accepted when the game spawns a new triangle', () => {
  const press = { delta: 0, width: 85, t: 1000 };
  // a thickness jump is the new triangle
  assert.deepEqual(T.pressOutcome({ press, s: { t: 1016, delta: 5, width: 92, omega: 300 }, blinks: 0 }), { verdict: 'accepted' });
  // the ring blinking out twice is a new spawn too
  assert.deepEqual(T.pressOutcome({ press, s: { t: 1016, delta: 5, width: 85, omega: 300 }, blinks: 2 }), { verdict: 'accepted' });
  // and a delta jump the rotation cannot explain
  assert.deepEqual(T.pressOutcome({ press, s: { t: 1016, delta: 40, width: 85, omega: 300 }, blinks: 0 }), { verdict: 'accepted' });
});

test('a press is rejected when the same triangle survives the grace', () => {
  const press = { delta: 0, width: 85, t: 1000 };
  const same = (t) => ({ t, delta: 300 * (t - 1000) / 1000, width: 85, omega: 300 });
  assert.deepEqual(T.pressOutcome({ press, s: same(1100), blinks: 0, graceMs: 250 }), { verdict: 'pending' });
  assert.deepEqual(T.pressOutcome({ press, s: same(1260), blinks: 0, graceMs: 250 }), { verdict: 'rejected' });
});

test('pressOutcome has no verdict without a press or a sample', () => {
  assert.deepEqual(T.pressOutcome({}), { verdict: 'none' });
  assert.deepEqual(T.pressOutcome({ press: { t: 1, width: 85, delta: 0 } }), { verdict: 'pending' });
});

test('per-attempt wedge telemetry: accepted presses and dial outcomes are per fish and per band', () => {
  // The rare-fish question is "how many presses landed inside the wedge", not "how many dials
  // closed". An accepted press is the game spawning a fresh triangle; a rejected one is not.
  const need = [
    'F.attempt.pressAccepted = (F.attempt.pressAccepted || 0) + 1',
    'F.attempt.pressRejected = (F.attempt.pressRejected || 0) + 1',
    'pressAccepted: 0, pressRejected: 0, dialHits: 0, dialMisses: 0',
    'a.pressHitRate = a.pressAccepted + a.pressRejected',
    'wb.accepted += a.pressAccepted; wb.rejected += a.pressRejected;',
    'pressHitRate: accepted + rejected ?',
    'dialHitRate: dialHits + dialMisses ?',
    'recent: (F.attempts || []).slice(-10)',
    'dialMisses: a.dialMisses || 0',
  ];
  const combined = SRC + '\n' + LOOP_SRC;
  for (const snip of need) assert.ok(combined.includes(snip), 'missing telemetry: ' + snip);
});

test('widthReport computes the per-band wedge rate from the counters', () => {
  const a = SRC.indexOf('  F.widthReport = function () {');
  const b = SRC.indexOf('  /**', a);
  assert.ok(a > 0 && b > a, 'widthReport block not found');
  const F = { widths: { narrow: { band: 'narrow', attempts: 5, caught: 4, lost: 1, presses: 29, accepted: 27, rejected: 2, dialHits: 3, dialMisses: 2 } } };
  new Function('F', SRC.slice(a, b))(F);
  const row = F.widthReport()[0];
  assert.equal(row.pressHitRate, 0.931, '27 of 29 presses landed inside the wedge');
  assert.equal(row.dialHitRate, 0.6, '3 of 5 dials ended on a hit');
  assert.equal(row.pressesPerAttempt, 5.8);
  assert.equal(row.catchRate, 0.8);
});

test('doPress resets triangle tracking so >90 deg spawns stay locked and re-arm before planPress', () => {
  const pressStart = LOOP_SRC.indexOf('function doPress(');
  const pressEnd = LOOP_SRC.indexOf('function armPress(', pressStart);
  assert.ok(pressStart > 0 && pressEnd > pressStart);
  const dp = LOOP_SRC.slice(pressStart, pressEnd);
  assert.match(dp, /F\.geo\._mid = null/, 'doPress must clear _mid so >90 deg spawns are not rejected as tracking jumps');

  const loopStart = LOOP_SRC.indexOf('// 2. a locked dial: play it');
  const loopEnd = LOOP_SRC.indexOf('// 3. nothing on screen:', loopStart);
  assert.ok(loopStart > 0 && loopEnd > loopStart);
  const loop = LOOP_SRC.slice(loopStart, loopEnd);
  const rearmIdx = loop.indexOf('const spawnProven = newTriangle(');
  const planIdx = loop.indexOf('const plan = planPress(');
  assert.ok(rearmIdx > 0 && planIdx > 0 && rearmIdx < planIdx, 're-arm must run before planPress so a new spawn fires on the same frame');
});

test('maxPressPerDial defaults above 12 so high-tier fish do not stall on press 13', () => {
  const m = SRC.match(/maxPressPerDial:\s*(\d+)/);
  assert.ok(m, 'maxPressPerDial default is missing');
  assert.ok(Number(m[1]) >= 25, 'maxPressPerDial must allow >12 presses on a dial, got ' + m[1]);
  assert.match(LOOP_SRC, /F\.dialRejected/, 'consecutive rejected presses must still guard against a broken dial');
});

test('isCardSettled rejects white-flash and transparent frames and padCardBox adds headroom within canvas bounds', () => {
  const w = 10, h = 10, n = w * h;
  // Pure white pop-in flash (opaque RGBA 255,255,255,255)
  const whiteFlash = new Uint8Array(n * 4);
  whiteFlash.fill(255);
  assert.equal(T.isCardSettled({ w, h, d: whiteFlash }), false, 'white flash must not count as settled');

  // Empty transparent buffer
  const blank = new Uint8Array(n * 4);
  assert.equal(T.isCardSettled({ w, h, d: blank }), false, 'transparent buffer must not count as settled');

  // Settled catch card: cream parchment (249,238,208) + dark border/text pixels
  const settled = new Uint8Array(n * 4);
  for (let p = 0; p < n; p++) {
    const i = p * 4;
    const dark = p < 15; // 15% dark art/typography ink
    settled[i] = dark ? 40 : 249;
    settled[i + 1] = dark ? 35 : 238;
    settled[i + 2] = dark ? 30 : 208;
    settled[i + 3] = 255;
  }
  const metrics = T.cardInkMetrics({ w, h, d: settled });
  assert.ok(metrics && metrics.opaqueFrac === 1 && metrics.dark >= 0.1);
  assert.equal(T.isCardSettled(metrics), true, 'cream parchment + ink card is settled');

  const padded = T.padCardBox({ x: 400, y: 200, w: 300, h: 400 }, 1280, 720);
  assert.deepEqual(padded, { x: 310, y: 56, w: 480, h: 648 }, 'adds left/right 30%, top 36%, bottom 26% headroom for overflowing stamp');
  const clamped = T.padCardBox({ x: 20, y: 10, w: 300, h: 400 }, 350, 420);
  assert.deepEqual(clamped, { x: 0, y: 0, w: 350, h: 420 }, 'clamps cleanly to canvas boundaries');

  const grown = T.padCardBox({ x: 400, y: 100, w: 300, h: 400 }, 1280, 720, 0.20);
  assert.deepEqual(grown, { x: 250, y: 0, w: 600, h: 684 }, 'a retry adds 20% headroom before clamping to the canvas');
  assert.ok(grown.w > padded.w && grown.h > padded.h, 'retry growth is wider and taller than the default crop');
});

test('settle and plausibility gates hold their exact boundaries', () => {
  const base = { opaqueFrac: 1, white: 0, dark: 0.2, cream: 0.2 };
  const at = (patch) => Object.assign({}, base, patch);
  /** @type {Array<[string, any, boolean]>} */
  const settled = [
    ['opaque 0.1999', at({ opaqueFrac: 0.1999 }), false],
    ['opaque 0.20', at({ opaqueFrac: 0.20 }), true],
    ['white 0.2499', at({ white: 0.2499 }), true],
    ['white 0.25', at({ white: 0.25 }), false],
    ['dark 0.0449', at({ dark: 0.0449 }), false],
    ['dark 0.045', at({ dark: 0.045 }), true],
    ['cream null', at({ cream: null }), true],
    ['cream 0.1099', at({ cream: 0.1099 }), false],
    ['cream 0.11', at({ cream: 0.11 }), true],
  ];
  for (const [name, metrics, want] of settled) {
    assert.equal(T.isCardSettled(metrics), want, 'isCardSettled ' + name);
  }
  assert.equal(T.isCardSettled(at({ cream: 0.11 }), { minCream: 0.12 }), false, 'a custom cream floor overrides the default');
  /** @type {Array<[string, any, boolean]>} */
  const plausible = [
    ['opaque 0.1999', at({ opaqueFrac: 0.1999 }), false],
    ['opaque 0.20', at({ opaqueFrac: 0.20 }), true],
    ['white 0.2499', at({ white: 0.2499 }), true],
    ['white 0.25', at({ white: 0.25 }), false],
  ];
  for (const [name, metrics, want] of plausible) {
    assert.equal(T.isCardFramePlausible(metrics), want, 'isCardFramePlausible ' + name);
  }
  assert.equal(T.isCardFramePlausible(at({ opaqueFrac: 0.1 }), { minOpaque: 0.1 }), true, 'a custom opaque floor overrides the default');
});

test('capture edge detection and cleanup keep an oversized card and a detached fin', () => {
  function edgeClean(edge) {
    const cw = 12, ch = 12;
    const d = new Uint8ClampedArray(cw * ch * 4);
    if (edge) {
      for (let i = 0; i < cw; i++) {
        let x = 5, y = 5;
        if (edge === 'left') { x = 0; y = i; }
        else if (edge === 'top') { x = i; y = 0; }
        else if (edge === 'right') { x = cw - 1; y = i; }
        else if (edge === 'bottom') { x = i; y = ch - 1; }
        d[(y * cw + x) * 4 + 3] = 255;
      }
    }
    const crop = {
      left: { x: 0, y: 10, w: cw, h: ch },
      top: { x: 10, y: 0, w: cw, h: ch },
      right: { x: 88, y: 10, w: cw, h: ch },
      bottom: { x: 10, y: 88, w: cw, h: ch },
      inset: { x: 10, y: 10, w: cw, h: ch },
      padding: { x: 0, y: 0, w: cw, h: ch }
    }[edge || 'inset'];
    return { d: d, w: cw, h: ch, crop: crop };
  }
  assert.equal(T.captureCropTouchesEdge(edgeClean('left'), 100, 100), true, 'left edge is clipped');
  assert.equal(T.captureCropTouchesEdge(edgeClean('top'), 100, 100), true, 'top edge is clipped');
  assert.equal(T.captureCropTouchesEdge(edgeClean('inset'), 100, 100), false, 'an inset crop is safe');
  assert.equal(T.captureCropTouchesEdge(edgeClean('right'), 100, 100), true, 'right edge is clipped');
  assert.equal(T.captureCropTouchesEdge(edgeClean('bottom'), 100, 100), true, 'bottom edge is clipped');
  assert.equal(T.captureCropTouchesEdge(edgeClean('padding'), 100, 100), false, 'transparent padding is not clipped art');
  assert.equal(T.captureCropTouchesEdge(null, 100, 100), true, 'a missing crop is unsafe');

  // Synthetic oversized-card fixture: the fish reaches the right edge of the read, so the old
  // capture would have saved a cut fin. The retry helper must flag that edge before retrying.
  const W = 100, H = 70;
  const oversized = new Uint8ClampedArray(W * H * 4);
  for (let y = 15; y < 55; y++) {
    for (let x = 42; x < W; x++) {
      const i = (y * W + x) * 4;
      oversized[i] = 190; oversized[i + 1] = 120; oversized[i + 2] = 80; oversized[i + 3] = 255;
    }
  }
  const stripped = T.stripCardScrim({ d: oversized, w: W, h: H }, { pad: 8 });
  assert.ok(stripped && stripped.crop, 'the synthetic fish survives scrim stripping');
  assert.equal(T.captureCropTouchesEdge(stripped, W, H), true,
    'art touching the source edge is not silently accepted');

  // Near-edge fixture: the fish starts four pixels inside the read, but the 8px scrim pad
  // makes the crop bbox touch the source edge. That transparent margin must not look clipped.
  const near = new Uint8ClampedArray(W * H * 4);
  for (let y = 15; y < 55; y++) {
    for (let x = 4; x < 80; x++) {
      const i = (y * W + x) * 4;
      near[i] = 190; near[i + 1] = 120; near[i + 2] = 80; near[i + 3] = 255;
    }
  }
  const nearClean = T.stripCardScrim({ d: near, w: W, h: H }, { pad: 8 });
  assert.ok(nearClean && nearClean.crop, 'the near-edge fish survives scrim stripping');
  assert.equal(nearClean.crop.x, 0, 'the scrim pad reaches the source edge');
  assert.equal(T.captureCropTouchesEdge(nearClean, W, H), false,
    'transparent padding does not flag a fully visible fish as clipped');

  const growthFn = SRC.slice(SRC.indexOf('  function trophyGrowth(base, cw, ch) {'), SRC.indexOf('  /** The largest padded card box'));
  assert.match(growthFn, /const canvasExtra = isFinite\(spread\) && spread > 0\.65\s+\? \(Math\.round\(spread \* 100\) \+ 2\) \/ 100\s+: 0;/, 'the optional final growth step is computed from the canvas edge');
  assert.match(growthFn, /const canvasExtra = isFinite\(spread\)[\s\S]*return canvasExtra > 0\.65 \? \[0, 0\.20, 0\.40, 0\.65, canvasExtra\] : \[0, 0\.20, 0\.40, 0\.65\];/, 'the retry ladder keeps four fixed steps and at most one canvas-edge step');
  const captureLoop = SRC.slice(SRC.indexOf('const growth = trophyGrowth(base, frame.canvasW, frame.canvasH);'), SRC.indexOf('if (!chosen)'));
  assert.match(captureLoop, /padCardBox\(base, frame\.canvasW, frame\.canvasH, growth\[i\]\)/, 'retries use bounded extra headroom');
  assert.match(captureLoop, /captureCropTouchesEdge\(clean, r\.w, r\.h\)/, 'each retry checks the cleaned crop content edge');
  assert.match(captureLoop, /box\.x <= 0 && box\.y <= 0 && box\.x \+ box\.w >= frame\.canvasW && box\.y \+ box\.h >= frame\.canvasH/, 'retries stop when the canvas itself clamps the read');
  assert.match(SRC, /const frameFits = fw > 0 && fh > 0 && fx >= margin && fy >= margin &&\s*fx \+ fw <= frame\.canvasW - margin && fy \+ fh <= frame\.canvasH - margin;/, 'only a frame at least 4 px inside the canvas keeps the visible crop');
  assert.match(SRC, /clipped: clipped,/, 'the clipped verdict reaches the saved capture metadata');
  assert.match(SRC, /artClipped: artClipped,/, 'the art-clipped verdict reaches the saved capture metadata');

  // A detached fin larger than 1% of the main card must survive stripCardSpecks. A 1px speck
  // must not, so cleanup cannot turn this into a no-op.
  const finW = 40, finH = 30;
  const fin = new Uint8ClampedArray(finW * finH * 4);
  function paint(x0, y0, w, h) {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        const i = (y * finW + x) * 4;
        // Pale fish colour: the component pass keeps this detached fin (25 px > 1% of the card)
        // and the rev-4 bright pass protects kept detached components, so it must survive.
        fin[i] = 230; fin[i + 1] = 235; fin[i + 2] = 240; fin[i + 3] = 255;
      }
    }
  }
  paint(4, 4, 12, 12);      // 144px card body
  paint(26, 16, 5, 5);      // 25px detached fin (>1%)
  paint(35, 25, 1, 1);      // speck (below 1%)
  const cleaned = T.stripCardSpecks({ d: fin, w: finW, h: finH }, { pad: 0, minFrac: 0.01 });
  assert.ok(cleaned, 'cleanup keeps a usable opaque component');
  const alphaAt = (x, y) => cleaned.d[((y - cleaned.crop.y) * cleaned.w + (x - cleaned.crop.x)) * 4 + 3];
  assert.equal(alphaAt(26, 16), 255, 'the detached fin is preserved');
  assert.equal(alphaAt(35, 25) || 0, 0, 'the tiny speck is removed');
});

test('innerCardBox isolates interior flash from scrim and stripCardScrim clears dark scrim to transparent PNG', () => {
  const inner = T.innerCardBox({ x: 100, y: 200, w: 300, h: 400 }, 0.6);
  assert.deepEqual(inner, { x: 160, y: 280, w: 180, h: 240 }, 'extracts centered 60% core rect');

  // 20x20 frame: outer 20% ring is black scrim rgba(0,0,0,155), inner 60% is pure white flash.
  const W = 20, H = 20;
  const flashWithScrim = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const inCore = x >= 4 && x < 16 && y >= 4 && y < 16;
      if (inCore) {
        flashWithScrim[i] = 255; flashWithScrim[i + 1] = 255; flashWithScrim[i + 2] = 255; flashWithScrim[i + 3] = 255;
      } else {
        flashWithScrim[i] = 0; flashWithScrim[i + 1] = 0; flashWithScrim[i + 2] = 0; flashWithScrim[i + 3] = 155;
      }
    }
  }
  const core = T.innerCardBox({ x: 0, y: 0, w: W, h: H }, 0.6);
  const corePixels = new Uint8ClampedArray(core.w * core.h * 4);
  for (let y = 0; y < core.h; y++) {
    const start = ((core.y + y) * W + core.x) * 4;
    corePixels.set(flashWithScrim.subarray(start, start + core.w * 4), y * core.w * 4);
  }
  assert.equal(T.isCardSettled({ w: core.w, h: core.h, d: corePixels }), false, 'white core under scrim must reject');

  // stripCardScrim: 30x30 RGBA with outer scrim rgba(0,0,0,155), opaque dark border + cream interior in 6..23
  const sw = 30, sh = 30;
  const buf = new Uint8ClampedArray(sw * sh * 4);
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const i = (y * sw + x) * 4;
      const onCard = x >= 6 && x <= 23 && y >= 6 && y <= 23;
      const onBorder = onCard && (x === 6 || x === 23 || y === 6 || y === 23);
      if (!onCard) {
        buf[i] = 0; buf[i + 1] = 0; buf[i + 2] = 0; buf[i + 3] = 155;
      } else if (onBorder) {
        buf[i] = 10; buf[i + 1] = 10; buf[i + 2] = 10; buf[i + 3] = 255; // opaque dark pixel outline preserved
      } else {
        buf[i] = 249; buf[i + 1] = 238; buf[i + 2] = 208; buf[i + 3] = 255;
      }
    }
  }
  const stripped = T.stripCardScrim({ d: buf, w: sw, h: sh }, { pad: 2 });
  assert.ok(stripped, 'stripCardScrim returns trimmed card');
  assert.deepEqual(stripped.crop, { x: 4, y: 4, w: 22, h: 22 }, 'trims to opaque bounds + 2px transparent pad');
  assert.equal(stripped.d[3], 0, 'outer pad corner is transparent alpha=0');
  // Card outline pixel at original (6,6) -> trimmed (2,2) stays opaque black outline
  const outlineIdx = (2 * stripped.w + 2) * 4;
  assert.equal(stripped.d[outlineIdx + 3], 255, 'opaque black card border stays intact');
  assert.equal(stripped.d[outlineIdx], 10, 'opaque dark border RGB unchanged');

  // An enclosed translucent shadow is the game's dim layer or the card's own drop shadow, not
  // art: live Fish-Deer saved rgba(0,0,0,191) inside the antlers because the old pass only
  // cleared pixels connected to the crop border. Opaque dark ink must still survive.
  const pw = 40, ph = 40;
  const pocket = new Uint8ClampedArray(pw * ph * 4);
  for (let y = 8; y < 32; y++) {
    for (let x = 8; x < 32; x++) {
      const i = (y * pw + x) * 4;
      pocket[i] = 249; pocket[i + 1] = 238; pocket[i + 2] = 208; pocket[i + 3] = 255;
    }
  }
  for (let y = 16; y < 24; y++) {
    for (let x = 16; x < 24; x++) {
      const i = (y * pw + x) * 4;
      pocket[i] = 0; pocket[i + 1] = 0; pocket[i + 2] = 0; pocket[i + 3] = 191;
    }
  }
  const ink = (10 * pw + 10) * 4;
  pocket[ink] = 10; pocket[ink + 1] = 10; pocket[ink + 2] = 10; pocket[ink + 3] = 255;
  const pocketClean = T.stripCardScrim({ d: pocket, w: pw, h: ph }, { pad: 0 });
  assert.ok(pocketClean && pocketClean.crop, 'the card survives with its enclosed shadow removed');
  assert.equal(pocketClean.stats.scrimPixels, 64, 'every enclosed shadow pixel is cleared');
  const pocketAlpha = (x, y) => pocketClean.d[((y - pocketClean.crop.y) * pocketClean.w + (x - pocketClean.crop.x)) * 4 + 3];
  assert.equal(pocketAlpha(20, 20) || 0, 0, 'the enclosed shadow becomes transparent');
  assert.equal(pocketAlpha(10, 10), 255, 'opaque dark ink is not art-stripped');
  assert.deepEqual(pocketClean.crop, { x: 8, y: 8, w: 24, h: 24 }, 'the card bounds still drive the crop');

  // All-scrim image returns null
  const allScrim = new Uint8ClampedArray(10 * 10 * 4);
  for (let p = 0; p < 100; p++) allScrim[p * 4 + 3] = 155;
  assert.equal(T.stripCardScrim({ d: allScrim, w: 10, h: 10 }), null, 'all-scrim crop yields null');

  assert.match(SRC, /out\.toBlob\([^;]*'image\/png'\)/, 'captureCardBlob encodes lossless PNG');
  assert.doesNotMatch(SRC, /image\/webp/, 'captureCardBlob must not encode WebP');
  assert.match(SRC, /trophyAnimMs/, 'trophy capture enforces post-flash animation settle delay');

  // Live Ego Lite measurements: off-center flash+scrim (white=0.85, dark=0.15, cream=0) & mid-flip (dt=818ms: dark=0.027, cream=0) must reject
  assert.equal(T.isCardSettled({ opaqueFrac: 1, dark: 0.15, white: 0.85, cream: 0 }), false, 'flash+scrim mixture must reject');
  assert.equal(T.isCardSettled({ opaqueFrac: 1, dark: 0.027, white: 0, cream: 0 }), false, 'mid-flip transition frame without cream/ink must reject');
  assert.equal(T.isCardSettled({ opaqueFrac: 1, dark: 0.213, white: 0.022, cream: 0.287 }), true, 'live settled catch card passes');

  // Structural guards: uiCanvas-only when present, post-trim core re-check, 2500ms budget, txtAt flush on new pendingWin
  assert.match(SRC, /if \(uiCanvas\) \{\s*const uiRaw = own\(readUIDevice/, 'pickSettledCardSurface locks to uiCanvas when present');
  assert.match(SRC, /const core = \{ d: cleanCore, w: cleanInner\.w, h: cleanInner\.h \};/, 'the post-trim core is measured once');
  assert.match(SRC, /if \(fallback \? !isCardFramePlausible\(core\) : !isCardSettled\(core, settle\)\) return cb\(null, 'post-strip-not-settled'\)/, 'post-strip core validation keeps the fallback path honest');
  assert.match(SRC, /isCardFramePlausible\(innerMetrics\)/, 'the fallback gate uses the plausibility check, not the settle check');
  assert.match(SRC, /trophySettleMs != null \? F\.opts\.trophySettleMs : 2500/, '2500ms settle cap for slow epic reveals');
  assert.match(SRC, /clearPendingWin:\s*\(\)\s*=>\s*\{\s*clearPendingWin\(\);\s*F\.txtAt = now\(\);/, 'clearPendingWin in loopIo flushes stale txtAt');
});

test('a dark Secret card gets a relaxed cream gate and one bounded capture retry', () => {
  // The Black Seadevil Secret card is almost all dark ink; its cream parchment is tiny. The
  // normal gate still rejects it, while the dark-card option accepts a settled frame.
  const dark = { opaqueFrac: 1, dark: 0.72, white: 0.01, cream: 0.025 };
  assert.equal(T.isCardSettled(dark), false, 'the normal gate still requires cream');
  assert.equal(T.isCardSettled(dark, { minCream: 0.02 }), true, 'the dark option accepts a settled ink card');
  assert.equal(T.isCardSettled({ opaqueFrac: 1, dark: 0.15, white: 0.85, cream: 0.006 }, { minCream: 0.02 }), false, 'the white flash is still rejected');
  assert.equal(T.isCardSettled({ opaqueFrac: 1, dark: 0.027, white: 0, cream: 0.006 }, { minCream: 0.02 }), false, 'the mid-flip frame still rejects');
  assert.equal(T.isCardSettled({ opaqueFrac: 0.1, dark: 0.72, white: 0, cream: 0.006 }, { minCream: 0.02 }), false, 'transparent frames still reject');
  assert.equal(T.isCardSettled({ opaqueFrac: 1, dark: 0.72, white: 0, cream: 0.006 }, { minCream: 0.02 }), false, 'a nearly cream-free frame is not a settled card');

  assert.match(SRC, /function isDarkCaptureRarity\(rarity\) \{\s*return rarity === 'Secret' \|\| rarity === 'Halloween' \|\| rarity === 'Christmas';/, 'only Secret and event rarities relax');
  assert.match(SRC, /return isDarkCaptureRarity\(rarity\) \? \{ minCream: 0\.02 \} : undefined;/, 'every other rarity keeps the cream gate');
  assert.match(SRC, /shouldRetryCapture\(reason, attempt\)/, 'the capture loop retries every rarity');
  assert.match(SRC, /function shouldRetryCapture\(reason, attempt\) \{\s*return reason === 'inner-not-settled' && attempt < 1;/, 'the retry helper names the only allowed failure and attempt');
  assert.match(SRC, /const lateFallback = settleTimedOut \|\| attempt > 0;/, 'the settle cap and the retry both allow the flagged fallback');
  assert.match(SRC, /allowFallback: lateFallback, gateFrac: lateFallback \? 0\.78 : 0\.6/, 'the settle cap and retry grow the gate sample and allow the flagged fallback');
  assert.match(SRC, /trophyDiagBuild\('settle-timeout', 'inner-not-settled', \{[^}]*\}, raw \? cardInkMetrics\(raw\) : null/, 'the timeout records the actual ink metrics');
  assert.match(SRC, /pickSettledCardSurface\(trophyBox, settleOpts\)/, 'the settle wait uses the same dark-card gate');
});

test('a Secret card that passes the settle gate while still growing is not captured yet', () => {
  // The 2026-12-15 harness reproduced a Secret card captured mid-reveal: the 2% cream gate
  // passed while the reveal was still scaling the card up, and the fixed 450 ms wait captured
  // it at 65% of its settled frame. A size-only box from the inner sample saturates once the
  // card fills that sample, so compare the inner read's pixels instead. The 180 ms hold also
  // rejects a reveal that pauses near an overshoot peak.
  const W = 24, H = 24;
  const frame = (x0, y0, x1, y1) => {
    const d = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        const inside = x >= x0 && x < x1 && y >= y0 && y < y1;
        d[i] = inside ? 240 : 0;
        d[i + 1] = inside ? 220 : 0;
        d[i + 2] = inside ? 180 : 0;
        d[i + 3] = inside ? 255 : 155;
      }
    }
    return { d, w: W, h: H };
  };
  const small = frame(6, 6, 16, 16);
  const big = frame(2, 2, 22, 22);

  // Missing, short and tiny reads are handled without throwing or stalling the sample forever.
  assert.equal(T.cardFrameSteady(null, null, 1000).ready, false);
  assert.equal(T.cardFrameSteady(null, { d: new Uint8Array(3), w: 2, h: 2 }, 1000).state, null, 'short data is rejected');
  const tiny = T.cardFrameSteady(null, { d: new Uint8Array([1, 2, 3, 255]), w: 1, h: 1 }, 1000);
  assert.ok(tiny.state && tiny.state.data.length === 4, 'a 1 px sample still records a frame');
  assert.equal(T.cardFrameSteady(tiny.state, { d: new Uint8Array([1, 2, 3, 255]), w: 1, h: 1 }, 1180).ready, true,
    'a 1 px frame can settle after the hold');

  // Early pass: the first settled frame is only a reference.
  let r = T.cardFrameSteady(null, small, 1000);
  assert.equal(r.ready, false, 'the first frame is never ready');
  assert.equal(r.state.at, 1000);
  const sampleBuffer = r.state.data;

  // The card grew: the reference is replaced in the same buffer, so the small frame is not accepted.
  r = T.cardFrameSteady(r.state, big, 1060);
  assert.equal(r.ready, false, 'growth resets the hold');
  assert.equal(r.state.data, sampleBuffer, 'the sample buffer is reused across ticks');
  assert.equal(r.state.at, 1060);

  // The same frame 50 or 110 ms later is not enough; 180 ms is enough.
  assert.equal(T.cardFrameSteady(r.state, big, 1110).ready, false, 'two equal frames need the hold');
  assert.equal(T.cardFrameSteady(r.state, big, 1170).ready, false, 'a bounce pause under 180 ms is not enough');
  assert.equal(T.cardFrameSteady(r.state, big, 1240).ready, true, 'two equal frames 180 ms apart are ready');

  // A tiny shimmer below the pixel tolerance does not reset the hold.
  const quiet = frame(2, 2, 22, 22);
  const pin = (1 * W + 1) * 4;
  quiet.d[pin] = Math.min(255, quiet.d[pin] + 4);
  quiet.d[pin + 1] = Math.min(255, quiet.d[pin + 1] + 4);
  quiet.d[pin + 2] = Math.min(255, quiet.d[pin + 2] + 4);
  assert.equal(T.cardFrameSteady(T.cardFrameSteady(null, big, 1000).state, quiet, 1180).ready, true,
    'sub-threshold shimmer is tolerated');

  // The same opaque bounds with moved interior pixels still reset the hold. A size-only box
  // from the inner gate sample saturates once the card fills the sample and would miss this.
  const shifted = frame(2, 2, 22, 22);
  for (let i = 0; i < shifted.d.length; i += 4) {
    shifted.d[i] = 255 - shifted.d[i];
    shifted.d[i + 1] = 255 - shifted.d[i + 1];
    shifted.d[i + 2] = 255 - shifted.d[i + 2];
  }
  let moved = T.cardFrameSteady(null, big, 1000);
  moved = T.cardFrameSteady(moved.state, shifted, 1300);
  assert.equal(moved.ready, false, 'same bounds but changed pixels are not steady');
  assert.equal(moved.state.at, 1300);
  assert.equal(T.cardFrameSteady(moved.state, shifted, 1480).ready, true, 'the changed frame then holds 180 ms');

  // A brief pause at an overshoot peak (120 ms of matching frames) must not be accepted.
  const peak = frame(1, 1, 23, 23);
  let over = T.cardFrameSteady(null, peak, 2000);
  over = T.cardFrameSteady(over.state, peak, 2120);
  assert.equal(over.ready, false, 'a 120 ms overshoot pause is not accepted');
  over = T.cardFrameSteady(over.state, big, 2160);
  assert.equal(over.ready, false, 'the card returning to its settled frame resets the hold');
  assert.equal(over.state.at, 2160);
  assert.equal(T.cardFrameSteady(over.state, big, 2340).ready, true, 'the settled frame then holds 180 ms');

  // The real path passes the gate read (no extra canvas read), keeps the hold and the 2500 ms cap.
  const start = SRC.indexOf('F.recordCatch = function');
  const end = SRC.indexOf('rim mask ---- */', start);
  assert.ok(start > 0 && end > start, 'recordCatch has stable sentinels');
  const body = SRC.slice(start, end);
  assert.match(SRC, /return isCardSettled\(uiRaw, settle\) \? \{ surface: uiCanvas, raw: uiRaw \}/,
    'the settle read also returns the raw card read with no extra canvas read');
  assert.match(body, /cardFrameSteady\(F\.trophyCore, picked \? picked\.raw : null, at\)/,
    'recordCatch checks two similar frames before it captures');
  assert.match(body, /hasAnimatedCardArt\(rec\.species\)/,
    'recordCatch skips the steady hold only for the animated card species');
  assert.match(body, /F\.trophyRetryAt = now\(\) \+ 180/,
    'the retry deadline is 180 ms and runs in the loop post-render tick');
  assert.match(body, /F\.trophyCore = steady\.state/, 'the frame reference is kept between frames');
  assert.match(body, /at - F\.trophyWaitAt < settleMs && \(!steady\.ready/,
    'the 2500 ms settle cap still bounds the frame wait');
  assert.match(SRC, /if \(!F\.trophyWaitAt\) F\.trophyWaitAt = at;/, 'the wait deadline starts with the catch');
  assert.match(SRC, /resetTrophyWait\(\)/, 'one helper resets the trophy wait state');
});

test('recordCatch executes the steady-frame wait, rejects an overshoot pause and resets its state', () => {
  const startMark = '  /** Dark Secret/event cards can be almost entirely ink';
  const endMark = '  /* --------------------------------------------------------- rim mask ---- */';
  const from = SRC.indexOf(startMark);
  const to = SRC.indexOf(endMark, from + 1);
  const helperFrom = SRC.indexOf('  /** Keep the settle deadline running');
  const helperTo = SRC.indexOf('  /**\n   * Maximum stored capture width', helperFrom);
  assert.ok(from > 0 && to > from && helperFrom > 0 && helperTo > helperFrom, 'recordCatch has stable sentinels');

  const W = 24, H = 24;
  const raw = (phase) => {
    const d = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        const cream = ((x + phase * 4) % 12) < 4;
        d[i] = cream ? 240 : 30; d[i + 1] = cream ? 220 : 30; d[i + 2] = cream ? 170 : 30; d[i + 3] = 255;
      }
    }
    return { d, w: W, h: H };
  };
  let clock = 1000;
  let frameNow = raw(0);
  const uiCanvas = { width: 1506, height: 901 };
  const trophyCalls = [];
  const logs = [];
  const captures = [];
  const box = { x: 552, y: 189, w: 341, h: 414 };
  const F = {
    parseCatch: () => ({ species: "Devil's Hole Pupfish", rarity: 'Secret', quality: 'Decent', weight: '0.01kg', value: '$1600' }),
    pendingWin: null, opts: { trophyAnimMs: 450, trophySettleMs: 2500 },
    lastCardRect: box, trophyWaitAt: 0, trophySettledAt: 0, trophyCore: null,
    catches: [], stats: {}, needsSeat: true, txtAt: 0, attempt: null, logUrl: null,
    onCatchCue: () => {}, onCatch: () => {},
    onTrophy: (row, blob, why, meta) => trophyCalls.push({ row, blob, why, meta }),
  };
  const sandbox = {
    F, uiCanvas, gameCanvas: null, logProfile: 'default',
    now: () => clock,
    readUIDevice: () => frameNow,
    readCanvasPixels: () => frameNow,
    pickSettledCardSurface: (b, settle) => T.isCardSettled(frameNow, settle) ? { surface: uiCanvas, raw: frameNow } : null,
    innerCardBox: T.innerCardBox, isCardSettled: T.isCardSettled, isCardFramePlausible: T.isCardFramePlausible,
    cardInkMetrics: T.cardInkMetrics, cardFrameSteady: T.cardFrameSteady,
    isTrophyCatch: (r) => r && (r.rarity === 'Secret' || r.shiny || r.golden),
    describeCatch: () => ({ rarity: 'Secret', shiny: false, golden: false, derived: false }),
    cardBox: () => box,
    cardNodeState: () => ({ available: false, everSeen: false, present: false, animFrame: -1, childCount: 0, firstSeenAt: 0, lastSeenAt: 0, goneAt: 0 }),
    inputEvidence: () => ({ lastTapAt: 0, lastSpaceAt: 0, trustedPointerAt: 0, trustedSpaceAt: 0 }),
    closeInputWindow: () => {}, padCardBox: (b) => b, castPromptBubble: () => null, reelPromptBubble: () => null,
    L: (msg, extra) => logs.push({ msg, extra }),
    clearPendingWin: () => {}, clearResultMissing: () => {}, resolveAttempt: () => {},
    addToLog: () => ({}), loadLedger: () => ({}), trimLog: () => {}, saveLedger: () => true,
    captureCardBlob: (card, surface, cb, opts) => {
      captures.push({ surface, opts });
      if (!surface) return cb(null, 'no-canvas-or-card', null);
      cb({ size: 64, type: 'image/png' }, null, { settled: true });
    },
    setTimeout: (fn) => fn(),
  };
  vm.runInNewContext(SRC.slice(helperFrom, helperTo) + SRC.slice(from, to) + '\nthis.api = { recordCatch: F.recordCatch };', sandbox);
  const record = (t, f) => { clock = t; frameNow = f; return sandbox.api.recordCatch({ cx: 1, cy: 1, frac: 0.3 }); };

  assert.equal(record(1000, raw(0)), 'trophy-wait', 'first settled frame only sets the reference');
  assert.equal(record(1100, raw(1)), 'trophy-wait', 'a moving card keeps waiting');
  assert.equal(record(1200, raw(2)), 'trophy-wait', 'a moving card keeps waiting');
  const peak = raw(3);
  assert.equal(record(1300, peak), 'trophy-wait', 'the overshoot peak becomes the reference');
  assert.equal(record(1400, peak), 'trophy-wait', 'a 100 ms overshoot pause is too short');
  assert.equal(record(1450, raw(4)), 'trophy-wait', 'the final frame resets the hold');
  assert.equal(record(1550, raw(4)), 'trophy-wait', '100 ms of the final frame is not enough');
  assert.equal(record(1630, raw(4)), 'logged', '180 ms of the final frame logs the catch');
  assert.equal(trophyCalls.length, 1, 'the catch is handed to the panel once');
  assert.equal(trophyCalls[0].why, null, 'the capture succeeded');
  assert.equal(captures.length, 1, 'one capture is run');
  assert.equal(captures[0].surface, uiCanvas, 'the capture uses the settled surface');
  assert.equal(captures[0].opts.settle && captures[0].opts.settle.minCream, 0.02, 'Secret keeps its relaxed cream gate');
  assert.equal(captures[0].opts.allowFallback, false, 'the first attempt does not use the fallback');
  assert.equal(F.trophyWaitAt, 0, 'the deadline resets after the catch');
  assert.equal(F.trophySettledAt, 0, 'the animation clock resets after the catch');
  assert.equal(F.trophyCore, null, 'the frame reference resets after the catch');

  // A gate miss runs to the 2500 ms cap, then logs with the timeout evidence and resets.
  const white = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < white.length; i += 4) { white[i] = 255; white[i + 1] = 255; white[i + 2] = 255; white[i + 3] = 255; }
  assert.equal(record(5000, { d: white, w: W, h: H }), 'trophy-wait', 'a white gate miss waits');
  assert.equal(record(6000, { d: white, w: W, h: H }), 'trophy-wait', 'the deadline keeps running after a miss');
  assert.equal(record(7500, { d: white, w: W, h: H }), 'logged', 'the 2500 ms cap ends the wait');
  assert.ok(logs.some((l) => l.msg === 'trophy settle timeout'), 'the timeout logs its evidence');
  assert.equal(F.trophyWaitAt, 0, 'the deadline resets after the cap');
  assert.equal(F.trophySettledAt, 0, 'the animation clock resets after a gate miss');
  assert.equal(F.trophyCore, null, 'the frame reference resets after a gate miss');
});

test('only the Billy Bass card is treated as animated', () => {
  const start = SRC.indexOf('  /** Dark Secret/event cards can be almost entirely ink');
  const end = SRC.indexOf('  /** Only the cream gate is relaxed', start);
  assert.ok(start > 0 && end > start, 'the capture settle helpers have stable sentinels');
  const sandbox = {};
  vm.runInNewContext(SRC.slice(start, end) + '\nthis.api = { hasAnimatedCardArt };', sandbox);
  const animated = sandbox.api.hasAnimatedCardArt;
  assert.equal(animated('Billy Bass'), true, 'Billy Bass is the only animated fish card');
  assert.equal(animated(' Billy Bass '), true, 'the species name is trimmed');
  for (const name of ["Devil's Hole Pupfish", 'Narwhal', 'Black Seadevil Anglerfish', 'Megalodon', '', null, undefined]) {
    assert.equal(animated(name), false, 'static card: ' + name);
  }
});

test('Billy Bass skips the steady hold and the settle cap saves a flagged fallback', () => {
  const startMark = '  /** Dark Secret/event cards can be almost entirely ink';
  const endMark = '  /* --------------------------------------------------------- rim mask ---- */';
  const from = SRC.indexOf(startMark);
  const to = SRC.indexOf(endMark, from + 1);
  const helperFrom = SRC.indexOf('  /** Keep the settle deadline running');
  const helperTo = SRC.indexOf('  /**\n   * Maximum stored capture width', helperFrom);
  assert.ok(from > 0 && to > from && helperFrom > 0 && helperTo > helperFrom, 'recordCatch has stable sentinels');

  const W = 24, H = 24;
  const raw = (phase) => {
    const d = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        const dark = ((x + y + phase * 5) % 12) < 4;
        d[i] = dark ? 30 : 240; d[i + 1] = dark ? 30 : 220; d[i + 2] = dark ? 30 : 170; d[i + 3] = 255;
      }
    }
    return { d, w: W, h: H };
  };
  const white = () => {
    const d = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < d.length; i += 4) { d[i] = 255; d[i + 1] = 255; d[i + 2] = 255; d[i + 3] = 255; }
    return { d, w: W, h: H };
  };
  const makeRun = (species, captureImpl) => {
    let clock = 1000;
    let frameNow = raw(0);
    const trophyCalls = [];
    const captures = [];
    const logs = [];
    const box = { x: 552, y: 189, w: 341, h: 414 };
    const uiCanvas = { width: 1506, height: 901 };
    const F = {
      parseCatch: () => ({ species, rarity: 'Secret', quality: 'Decent', weight: '1.86kg', value: '$2376' }),
      pendingWin: null, opts: { trophyAnimMs: 450, trophySettleMs: 2500 },
      lastCardRect: box, trophyWaitAt: 0, trophySettledAt: 0, trophyCore: null,
      catches: [], stats: {}, needsSeat: true, txtAt: 0, attempt: null, logUrl: null,
      onCatchCue: () => {}, onCatch: () => {},
      onTrophy: (row, blob, why, meta) => trophyCalls.push({ row, blob, why, meta }),
    };
    const sandbox = {
      F, uiCanvas, gameCanvas: null, logProfile: 'default',
      now: () => clock,
      readUIDevice: () => frameNow,
      readCanvasPixels: () => frameNow,
      pickSettledCardSurface: (b, settle) => T.isCardSettled(frameNow, settle) ? { surface: uiCanvas, raw: frameNow } : null,
      innerCardBox: T.innerCardBox, isCardSettled: T.isCardSettled, isCardFramePlausible: T.isCardFramePlausible,
      cardInkMetrics: T.cardInkMetrics, cardFrameSteady: T.cardFrameSteady,
      isTrophyCatch: () => true,
      describeCatch: () => ({ rarity: 'Secret', shiny: false, golden: false, derived: false }),
      cardBox: () => box,
      cardNodeState: () => ({ available: false, everSeen: false, present: false, animFrame: -1, childCount: 0, firstSeenAt: 0, lastSeenAt: 0, goneAt: 0 }),
      inputEvidence: () => ({ lastTapAt: 0, lastSpaceAt: 0, trustedPointerAt: 0, trustedSpaceAt: 0 }),
      closeInputWindow: () => {}, padCardBox: (b) => b, castPromptBubble: () => null, reelPromptBubble: () => null,
      L: (msg, extra) => logs.push({ msg, extra }),
      clearPendingWin: () => {}, clearResultMissing: () => {}, resolveAttempt: () => {},
      addToLog: () => ({}), loadLedger: () => ({}), trimLog: () => {}, saveLedger: () => true,
      captureCardBlob: (card, surface, cb, opts) => {
        captures.push({ surface, opts });
        if (captureImpl) return captureImpl(surface, cb, opts);
        cb({ size: 64, type: 'image/png' }, null, { settled: true });
      },
      setTimeout: (fn) => fn(),
    };
    vm.runInNewContext(SRC.slice(helperFrom, helperTo) + SRC.slice(from, to) + '\nthis.api = { recordCatch: F.recordCatch };', sandbox);
    const record = (t, frame) => { clock = t; frameNow = frame; return sandbox.api.recordCatch({ cx: 1, cy: 1, frac: 0.3 }); };
    return { F, record, trophyCalls, captures, logs };
  };

  // Billy Bass: the card art changes every frame, so the 180 ms steady hold can never pass.
  const billy = makeRun('Billy Bass');
  assert.equal(billy.record(1000, raw(0)), 'trophy-wait', 'first settled frame starts the reveal wait');
  assert.equal(billy.record(1200, raw(1)), 'trophy-wait', 'moving art keeps the reveal wait running');
  assert.equal(billy.record(1450, raw(2)), 'logged', 'after the 450 ms reveal wait Billy Bass logs without a steady hold');
  assert.equal(billy.captures.length, 1, 'one capture runs for Billy Bass');
  assert.equal(billy.captures[0].opts.allowFallback, false, 'an on-time Billy Bass capture stays strict');
  assert.equal(billy.trophyCalls.length, 1, 'the Billy Bass result is delivered');
  assert.equal(billy.trophyCalls[0].blob && billy.trophyCalls[0].blob.size, 64, 'the PNG is kept');
  assert.ok(!billy.logs.some((l) => l.msg === 'trophy settle timeout'), 'Billy Bass never reaches the settle cap');

  // Every static card keeps the two-frame steady hold.
  const still = makeRun("Devil's Hole Pupfish");
  assert.equal(still.record(1000, raw(0)), 'trophy-wait');
  assert.equal(still.record(1200, raw(1)), 'trophy-wait', 'moving frames reset the steady hold');
  assert.equal(still.record(1450, raw(2)), 'trophy-wait');
  assert.equal(still.record(1550, raw(2)), 'trophy-wait', '100 ms of matching frames is not enough');
  assert.equal(still.record(1630, raw(2)), 'logged', 'the static card logs after two matching frames 180 ms apart');
  assert.equal(still.captures[0].opts.allowFallback, false, 'the steady static capture stays strict');

  // A static card that never holds still runs to the 2500 ms cap and allows the flagged fallback.
  const capped = makeRun('Narwhal');
  for (let i = 0; i < 12; i++) {
    assert.equal(capped.record(1000 + i * 210, raw(i)), 'trophy-wait', 'a still-changing card waits before the cap at ' + i);
  }
  assert.equal(capped.record(3520, raw(12)), 'logged', 'the 2500 ms settle cap ends the wait');
  assert.equal(capped.captures.length, 1, 'the cap saves on the first attempt');
  assert.equal(capped.captures[0].opts.allowFallback, true, 'the settle-cap first attempt allows the flagged fallback');
  assert.equal(capped.captures[0].opts.gateFrac, 0.78, 'the settle-cap first attempt grows the gate sample');

  // Even a gate miss at the cap gets a current surface and can store a flagged PNG without a retry.
  const late = makeRun('Black Seadevil Anglerfish', (surface, cb, opts) => {
    if (opts.allowFallback) cb({ size: 128, type: 'image/png' }, null, { settled: false, fallback: 'inner-not-settled' });
    else cb(null, 'inner-not-settled', null);
  });
  const flash = white();
  assert.equal(late.record(1000, flash), 'trophy-wait', 'a gate miss starts the settle wait');
  assert.equal(late.record(2000, flash), 'trophy-wait', 'the settle wait keeps running');
  assert.equal(late.record(3500, flash), 'logged', 'the settle cap ends a gate miss');
  assert.equal(late.captures.length, 1, 'the fallback PNG saves on the first attempt without a 180 ms retry');
  assert.ok(late.captures[0].surface && late.captures[0].surface.width === 1506, 'the cap passes the current card surface to the fallback');
  assert.equal(late.captures[0].opts.allowFallback, true, 'the cap allows the flagged fallback');
  assert.equal(late.captures[0].opts.gateFrac, 0.78, 'the cap uses the grown gate sample');
  assert.equal(late.F.trophyRetryPending, false, 'no retry is armed when the fallback PNG is saved');
  assert.equal(late.trophyCalls.length, 1, 'one trophy result is delivered');
  assert.equal(late.trophyCalls[0].why, null, 'a flagged fallback is not an error');
  assert.equal(late.trophyCalls[0].meta.fallback, 'inner-not-settled', 'the saved PNG is flagged as a fallback');
  assert.equal(late.trophyCalls[0].blob && late.trophyCalls[0].blob.size, 128, 'the PNG blob reaches the panel');
});

test('a timeout retry holds the trophy card open, taps it after the retry and stores the flagged fallback', () => {
  const startMark = '  /** Dark Secret/event cards can be almost entirely ink';
  const endMark = '  /* --------------------------------------------------------- rim mask ---- */';
  const from = SRC.indexOf(startMark);
  const to = SRC.indexOf(endMark, from + 1);
  const helperFrom = SRC.indexOf('  /** Keep the settle deadline running');
  const helperTo = SRC.indexOf('  /**\n   * Maximum stored capture width', helperFrom);
  assert.ok(from > 0 && to > from && helperFrom > 0 && helperTo > helperFrom, 'recordCatch has stable sentinels');

  const W = 24, H = 24;
  const raw = () => {
    const d = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < d.length; i += 4) { d[i] = 240; d[i + 1] = 220; d[i + 2] = 170; d[i + 3] = 255; }
    return { d, w: W, h: H };
  };
  let clock = 1000;
  const frameNow = raw();
  const uiCanvas = { width: 1506, height: 901 };
  const box = { x: 552, y: 189, w: 341, h: 414 };
  const trophyCalls = [];
  const captures = [];
  const taps = [];
  const timers = [];
  const cleared = [];
  const logs = [];
  const F = {
    parseCatch: () => ({ species: 'Narwhal', rarity: 'Christmas', quality: 'Decent', weight: '1kg', value: '$800' }),
    pendingWin: { closedAt: 1000, presses: 1, verdict: 'hit' },
    opts: { trophyAnimMs: 450, trophySettleMs: 2500 },
    lastCardRect: box, trophyWaitAt: 0, trophySettledAt: 0, trophyCore: null, trophyRetryPending: false,
    catches: [], stats: {}, needsSeat: true, txtAt: 0, attempt: null, logUrl: null,
    onCatchCue: () => {}, onCatch: () => {},
    onTrophy: (row, blob, why, meta) => trophyCalls.push({ row, blob, why, meta }),
  };
  const sandbox = {
    F, uiCanvas, gameCanvas: null, logProfile: 'default',
    now: () => clock,
    readUIDevice: () => frameNow,
    readCanvasPixels: () => frameNow,
    pickSettledCardSurface: () => null,
    innerCardBox: T.innerCardBox, isCardSettled: T.isCardSettled, isCardFramePlausible: T.isCardFramePlausible,
    cardInkMetrics: T.cardInkMetrics, cardFrameSteady: T.cardFrameSteady,
    isTrophyCatch: (r) => !!(r && r.rarity === 'Christmas'),
    describeCatch: () => ({ rarity: 'Christmas', shiny: false, golden: false, derived: false }),
    cardBox: () => box,
    cardNodeState: () => ({ available: false, everSeen: false, present: false, animFrame: -1, childCount: 0, firstSeenAt: 0, lastSeenAt: 0, goneAt: 0 }),
    inputEvidence: () => ({ lastTapAt: 0, lastSpaceAt: 0, trustedPointerAt: 0, trustedSpaceAt: 0 }),
    closeInputWindow: () => {}, padCardBox: (b) => b, castPromptBubble: () => null, reelPromptBubble: () => null,
    L: (msg, extra) => logs.push({ msg, extra }),
    clearPendingWin: () => { F.pendingWin = null; }, clearResultMissing: () => {}, resolveAttempt: () => {},
    addToLog: () => ({}), loadLedger: () => ({}), trimLog: () => {}, saveLedger: () => true,
    captureCardBlob: (card, surface, cb, opts) => {
      captures.push({ surface, opts });
      if (captures.length === 1) return cb(null, 'inner-not-settled', null);
      return cb({ size: 128, type: 'image/png' }, null, { settled: false, fallback: 'inner-not-settled' });
    },
    tap: (x, y) => taps.push({ x, y }),
    setTimeout: (fn, ms) => { timers.push({ fn, ms, id: timers.length + 1 }); return timers.length; },
    clearTimeout: (id) => cleared.push(id),
  };
  vm.runInNewContext(SRC.slice(helperFrom, helperTo) + SRC.slice(from, to) + '\nthis.api = { recordCatch: F.recordCatch };', sandbox);
  const card = { cx: 700, cy: 420, frac: 0.3 };
  clock = 1000;
  assert.equal(sandbox.api.recordCatch(card), 'trophy-wait', 'first gate read only starts the wait');
  clock = 3600;
  assert.equal(sandbox.api.recordCatch(card), 'logged', 'the 2500 ms cap logs the catch');
  assert.equal(captures.length, 1, 'the first capture misses the settle gate');
  assert.equal(F.trophyRetryPending, true, 'the loop is told to hold the card for the retry');
  assert.equal(typeof F.trophyRetryDue, 'function', 'the loop owns the retry so it runs inside the post-render tick');
  assert.equal(F.trophyRetryAt, 3780, 'the retry is due 180 ms after the timeout frame');
  assert.equal(taps.length, 0, 'the card is not dismissed while the retry is pending');
  assert.equal(trophyCalls.length, 0, 'no trophy result is delivered before the retry');
  assert.equal(timers.length, 1, 'one watchdog bounds a missing render frame');
  assert.equal(timers[0].ms, 1000, 'the watchdog does not replace the 180 ms retry');

  clock = 3780;
  const due = F.trophyRetryDue;
  due();
  assert.equal(captures[0].opts.allowFallback, true, 'the first attempt after the settle cap allows the flagged fallback');
  assert.equal(captures.length, 2, 'only one bounded extra read runs');
  assert.equal(F.trophyRetryPending, false, 'the retry clears the hold');
  assert.equal(F.trophyRetryDue, null, 'the retry is cleared after it runs');
  assert.equal(trophyCalls.length, 1, 'the retry delivers one trophy result');
  assert.equal(trophyCalls[0].blob && trophyCalls[0].blob.size, 128, 'the retry keeps the PNG');
  assert.equal(trophyCalls[0].why, null, 'a fallback blob is not an error');
  assert.equal(trophyCalls[0].meta.fallback, 'inner-not-settled', 'the late frame is flagged as fallback');
  assert.deepEqual(taps, [{ x: 700, y: 420 }], 'the card is dismissed after the retry finishes');
  assert.ok(cleared.includes(1), 'the watchdog is cleared when the retry finishes');
  assert.equal(timers.length, 1, 'no further retry is scheduled');
  timers[0].fn();
  assert.equal(trophyCalls.length, 1, 'the stale watchdog cannot finish twice');
  assert.equal(taps.length, 1, 'the stale watchdog cannot dismiss twice');
});

test('a watchdog during an in-flight retry delivers one result and ignores the late PNG', () => {
  const startMark = '  /** Dark Secret/event cards can be almost entirely ink';
  const endMark = '  /* --------------------------------------------------------- rim mask ---- */';
  const from = SRC.indexOf(startMark);
  const to = SRC.indexOf(endMark, from + 1);
  const helperFrom = SRC.indexOf('  /** Keep the settle deadline running');
  const helperTo = SRC.indexOf('  /**\n   * Maximum stored capture width', helperFrom);
  assert.ok(from > 0 && to > from && helperFrom > 0 && helperTo > helperFrom, 'recordCatch has stable sentinels');

  const W = 24, H = 24;
  const raw = () => {
    const d = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < d.length; i += 4) { d[i] = 240; d[i + 1] = 220; d[i + 2] = 170; d[i + 3] = 255; }
    return { d, w: W, h: H };
  };
  let clock = 1000;
  const frameNow = raw();
  const uiCanvas = { width: 1506, height: 901 };
  const box = { x: 552, y: 189, w: 341, h: 414 };
  const trophyCalls = [];
  const taps = [];
  const timers = [];
  let lateCb = null;
  const F = {
    parseCatch: () => ({ species: 'Narwhal', rarity: 'Christmas', quality: 'Decent', weight: '1kg', value: '$800' }),
    pendingWin: { closedAt: 1000, presses: 1, verdict: 'hit' },
    opts: { trophyAnimMs: 450, trophySettleMs: 2500 },
    lastCardRect: box, trophyWaitAt: 0, trophySettledAt: 0, trophyCore: null, trophyRetryPending: false,
    catches: [], stats: {}, needsSeat: true, txtAt: 0, attempt: null, logUrl: null,
    onCatchCue: () => {}, onCatch: () => {},
    onTrophy: (row, blob, why, meta) => trophyCalls.push({ row, blob, why, meta }),
  };
  const sandbox = {
    F, uiCanvas, gameCanvas: null, logProfile: 'default',
    now: () => clock,
    readUIDevice: () => frameNow,
    readCanvasPixels: () => frameNow,
    pickSettledCardSurface: () => null,
    innerCardBox: T.innerCardBox, isCardSettled: T.isCardSettled, isCardFramePlausible: T.isCardFramePlausible,
    cardInkMetrics: T.cardInkMetrics, cardFrameSteady: T.cardFrameSteady,
    isTrophyCatch: (r) => !!(r && r.rarity === 'Christmas'),
    describeCatch: () => ({ rarity: 'Christmas', shiny: false, golden: false, derived: false }),
    cardBox: () => box,
    cardNodeState: () => ({ available: false, everSeen: false, present: false, animFrame: -1, childCount: 0, firstSeenAt: 0, lastSeenAt: 0, goneAt: 0 }),
    inputEvidence: () => ({ lastTapAt: 0, lastSpaceAt: 0, trustedPointerAt: 0, trustedSpaceAt: 0 }),
    closeInputWindow: () => {}, padCardBox: (b) => b, castPromptBubble: () => null, reelPromptBubble: () => null,
    L: () => {}, clearPendingWin: () => { F.pendingWin = null; }, clearResultMissing: () => {}, resolveAttempt: () => {},
    addToLog: () => ({}), loadLedger: () => ({}), trimLog: () => {}, saveLedger: () => true,
    captureCardBlob: (card, surface, cb) => {
      if (!lateCb) return cb(null, 'inner-not-settled', null);
      lateCb = cb;
    },
    tap: (x, y) => taps.push({ x, y }),
    setTimeout: (fn, ms) => { timers.push({ fn, ms, id: timers.length + 1 }); return timers.length; },
    clearTimeout: () => {},
  };
  vm.runInNewContext(SRC.slice(helperFrom, helperTo) + SRC.slice(from, to) + '\nthis.api = { recordCatch: F.recordCatch };', sandbox);
  const card = { cx: 700, cy: 420, frac: 0.3 };
  clock = 1000;
  assert.equal(sandbox.api.recordCatch(card), 'trophy-wait');
  clock = 3600;
  assert.equal(sandbox.api.recordCatch(card), 'logged');
  assert.equal(typeof F.trophyRetryDue, 'function');
  const due = F.trophyRetryDue;
  lateCb = () => {};
  clock = 3780;
  due();
  assert.equal(F.trophyRetryPending, true, 'the async retry is still in flight');
  assert.equal(trophyCalls.length, 0, 'no result before the PNG callback or watchdog');

  timers[0].fn();
  assert.equal(trophyCalls.length, 1, 'the watchdog finishes the catch once');
  assert.equal(trophyCalls[0].why, 'capture-retry-no-frame');
  assert.equal(taps.length, 1, 'the held card is dismissed once');
  assert.equal(F.trophyRetryPending, false, 'the watchdog clears the hold');

  // A late toBlob callback after the watchdog must not deliver a second trophy result or tap.
  const cb = lateCb;
  cb({ size: 256, type: 'image/png' }, null, { settled: false, fallback: 'inner-not-settled' });
  assert.equal(trophyCalls.length, 1, 'the late PNG is ignored');
  assert.equal(trophyCalls[0].why, 'capture-retry-no-frame');
  assert.equal(taps.length, 1, 'the late callback does not tap again');
});

test('a parsed catch cues the chime before the trophy settle wait and only once', () => {
  const start = SRC.indexOf('F.recordCatch = function');
  const end = SRC.indexOf('/* --------------------------------------------------------- rim mask', start);
  assert.ok(start > 0 && end > start, 'recordCatch has stable sentinels');
  const body = SRC.slice(start, end);
  const noParse = body.indexOf("if (!rec) return 'pending'");
  const cue = body.indexOf('F.onCatchCue(');
  const trophyWait = body.indexOf("return 'trophy-wait'");
  const finalCatch = body.indexOf('F.onCatch(row)');
  assert.ok(noParse > 0 && noParse < cue, 'a failed parse returns before the cue can fire');
  assert.ok(cue > 0 && cue < trophyWait, 'the cue runs before the card-reveal settle wait can return');
  assert.ok(trophyWait < finalCatch, 'the final onCatch still runs after the wait');
  assert.match(body, /!F\.pendingWin\.catchCueSent/, 'one pending attempt owns the cue');
  assert.match(body, /F\.pendingWin\.catchCueSent = true/, 'the cue is latched after it plays');
  assert.match(body, /row\.catchCued = !!\(F\.pendingWin && F\.pendingWin\.catchCueSent\)/,
    'the final row tells the panel not to replay the motif');
});

test('the capture retry is one bounded attempt for every rarity', () => {
  const start = SRC.indexOf('function isDarkCaptureRarity(');
  const end = SRC.indexOf('F.recordCatch = function', start);
  assert.ok(start > 0 && end > start, 'the capture settle helpers have stable boundaries');
  const sandbox = {};
  vm.runInNewContext(SRC.slice(start, end) + '\nthis.api = { shouldRetryCapture };', sandbox);
  const retry = sandbox.api.shouldRetryCapture;
  assert.equal(retry('inner-not-settled', 0), true, 'the first gate miss gets one retry, whatever the rarity');
  assert.equal(retry('inner-not-settled', 1), false, 'a second failure is final');
  assert.equal(retry('inner-not-settled', 2), false, 'no third capture runs');
  assert.equal(retry('post-strip-not-settled', 0), false, 'only the inner settle is retried');
  assert.equal(retry(undefined, 0), false, 'a missing reason is not a retry');
});

test('stripCardSpecks keeps an unusually shaped detached fin at or above the area floor', () => {
  // The plan's cleanup risk is not just size: a thin, warm fin can look like the attached
  // sparkle FX the warm pass removes. A detached fin must survive both the component pass and
  // the warm edge pass, even when its shape is nowhere near a rectangle.
  const W = 80, H = 60;
  const d = new Uint8ClampedArray(W * H * 4);
  function paint(x0, y0, pw, ph, color) {
    for (let y = y0; y < y0 + ph; y++) {
      for (let x = x0; x < x0 + pw; x++) {
        const i = (y * W + x) * 4;
        d[i] = color[0]; d[i + 1] = color[1]; d[i + 2] = color[2]; d[i + 3] = 255;
      }
    }
  }
  const card = [200, 190, 160];
  const fin = [246, 126, 74];
  paint(8, 8, 30, 30, card);          // 900 px card
  paint(62, 8, 1, 18, fin);           // thin tapered fin: 28 px, 3.1% of the card
  paint(63, 8, 1, 10, fin);
  paint(74, 5, 3, 3, fin);            // 9 px, exactly the 1% area floor
  paint(74, 50, 1, 1, fin);           // sub-threshold speck

  const out = T.stripCardSpecks({ d, w: W, h: H }, { pad: 0, minFrac: 0.01 });
  assert.ok(out, 'the unusual fin still produces a cleaned result');
  assert.equal(out.stats.components, 4, 'card, fin, threshold component and speck are separate components');
  assert.equal(out.stats.kept, 3, 'the fin and the exact-threshold component survive the 1% area floor');
  assert.equal(out.stats.removed, 1, 'the tiny speck is removed');
  assert.equal(out.stats.edgeSpecks, 0, 'the detached warm fin is not mistaken for edge sparkle FX');
  const alpha = (x, y) => out.d[((y - out.crop.y) * out.w + (x - out.crop.x)) * 4 + 3];
  assert.equal(alpha(62, 8), 255, 'the fin tip survives');
  assert.equal(alpha(63, 17), 255, 'the whole thin fin survives');
  assert.equal(alpha(74, 5), 255, 'a detached component exactly at the 1% floor survives');
  assert.equal(alpha(74, 50) || 0, 0, 'the sub-threshold speck is cleared');
});

test('stripCardSpecks keeps the card and large detached art but removes sparkle-sized FX', () => {
  const W = 40, H = 40;
  const d = new Uint8ClampedArray(W * H * 4);
  function paint(x0, y0, pw, ph) {
    for (let y = y0; y < y0 + ph; y++) {
      for (let x = x0; x < x0 + pw; x++) {
        const i = (y * W + x) * 4;
        d[i] = 200; d[i + 1] = 190; d[i + 2] = 160; d[i + 3] = 255;
      }
    }
  }
  paint(8, 8, 20, 20);    // 400 px card
  paint(2, 2, 1, 1);      // 1 px sparkle
  paint(32, 32, 8, 8);    // 64 px detached art, >= 1% of the card

  const out = T.stripCardSpecks({ d, w: W, h: H }, { pad: 10, minFrac: 0.01 });
  assert.ok(out, 'a card with specks still produces a clean card');
  assert.deepEqual(out.stats, { components: 3, kept: 2, removed: 1, largest: 400, maxRemoved: 1, minFrac: 0.01, edgeSpecks: 0, edgePixels: 0, whiteSpecks: 0, whitePixels: 0, blueSpecks: 0, bluePixels: 0, repairedPixels: 0, holesFilled: 0, holePixels: 0 });
  assert.deepEqual([out.w, out.h], [40, 40], 'pad keeps the full painted bounds');
  const alpha = (x, y) => out.d[(y * out.w + x) * 4 + 3];
  assert.equal(alpha(2, 2), 0, 'sparkle component is cleared');
  assert.equal(alpha(8, 8), 255, 'card stays opaque');
  assert.equal(alpha(32, 32), 255, 'large detached art is kept');

  const stricter = T.stripCardSpecks({ d, w: W, h: H }, { pad: 10, minFrac: 0.2 });
  assert.equal(stricter.stats.kept, 1, 'the threshold can drop the 64 px component');
  assert.equal(stricter.stats.removed, 2);

  const clean = new Uint8ClampedArray(10 * 10 * 4);
  for (let p = 0; p < 100; p++) clean[p * 4 + 3] = 255;
  const cleanOut = T.stripCardSpecks({ d: clean, w: 10, h: 10 });
  assert.equal(cleanOut.stats.components, 1);
  assert.equal(cleanOut.stats.removed, 0);
  assert.deepEqual([cleanOut.w, cleanOut.h], [10, 10]);
  assert.equal(T.stripCardSpecks({ d: new Uint8ClampedArray(4 * 4 * 4), w: 4, h: 4 }), null, 'empty card returns null');

  assert.match(SRC, /const cleaned = stripCardSpecks\(chosen\.clean, \{ pad: 8, minFrac: 0\.01 \}\)/, 'capture cleans the selected edge-safe crop before encoding');
  assert.match(SRC, /captureCropTouchesEdge\(clean, r\.w, r\.h\)/, 'capture checks edge-touching content before saving');
  assert.match(SRC, /trophy capture failed/, 'capture failures are logged with a reason');
  assert.match(SRC, /F\.onTrophy\(row, blob, why, meta\)/, 'the reason and edge metadata reach the panel');
  assert.match(SRC, /row\.rarity === 'Halloween' \|\| row\.rarity === 'Christmas'/, 'event fish are trophy catches');
});

test('stripCardSpecks removes a warm sparkle that touches the card but keeps internal warm art', () => {
  const W = 60, H = 60;
  const d = new Uint8ClampedArray(W * H * 4);
  function paint(x0, y0, pw, ph, color) {
    for (let y = y0; y < y0 + ph; y++) {
      for (let x = x0; x < x0 + pw; x++) {
        const i = (y * W + x) * 4;
        d[i] = color[0]; d[i + 1] = color[1]; d[i + 2] = color[2]; d[i + 3] = 255;
      }
    }
  }
  const orange = [246, 126, 74], cream = [200, 190, 160];
  paint(15, 15, 30, 30, cream);
  // A 9x9 plus is directly adjacent to the left edge; it is one alpha component with the card.
  paint(11, 20, 3, 9, orange);
  paint(6, 23, 9, 3, orange);
  // The same FX at the lower-right edge, partially overlapping the card's silhouette.
  paint(50, 36, 3, 9, orange);
  paint(45, 39, 9, 3, orange);
  // A warm patch inside the card is real card art, not an edge sparkle.
  paint(25, 25, 5, 5, orange);

  const out = T.stripCardSpecks({ d, w: W, h: H }, { pad: 4, minFrac: 0.01 });
  assert.ok(out, 'the card still produces a cleaned result');
  assert.equal(out.stats.components, 1, 'the edge FX is connected to the card, not a detached component');
  assert.equal(out.stats.removed, 0, 'component cleanup alone removes nothing');
  assert.equal(out.stats.edgeSpecks, 2, 'both attached sparkles are found');
  assert.equal(out.stats.edgePixels, 90, 'both 45-pixel sparkles are cleared');
  const at = (x, y) => Array.from(out.d.slice(((y - out.crop.y) * out.w + (x - out.crop.x)) * 4, ((y - out.crop.y) * out.w + (x - out.crop.x)) * 4 + 4));
  assert.deepEqual(at(12, 24), [0, 0, 0, 0], 'left sparkle is cleared');
  assert.deepEqual(at(51, 40), [0, 0, 0, 0], 'lower-right sparkle is cleared');
  assert.deepEqual(at(20, 20), [200, 190, 160, 255], 'card body stays intact');
  assert.deepEqual(at(27, 27), [246, 126, 74, 255], 'internal warm art is preserved');
});

test('stripCardSpecks classifies every warm component before clearing a diagonal neighbour', () => {
  const W = 32, H = 32;
  const d = new Uint8ClampedArray(W * H * 4);
  function paint(x0, y0, pw, ph, color) {
    for (let y = y0; y < y0 + ph; y++) {
      for (let x = x0; x < x0 + pw; x++) {
        const i = (y * W + x) * 4;
        d[i] = color[0]; d[i + 1] = color[1]; d[i + 2] = color[2]; d[i + 3] = 255;
      }
    }
  }
  const orange = [246, 126, 74], cream = [200, 190, 160];
  paint(4, 4, 16, 16, cream);
  // A 4x4 cream tab is attached by a one-pixel L-shaped bridge, so it has no solid 5x5 core.
  paint(19, 19, 3, 1, cream);
  paint(21, 20, 1, 3, cream);
  paint(22, 22, 4, 4, cream);
  // The sparkle sits at the tab's corner. The 2x2 warm detail is diagonally adjacent
  // but otherwise surrounded by opaque cream, so it must be classified before the clear.
  paint(22, 22, 1, 1, orange);
  paint(23, 23, 2, 2, orange);

  const out = T.stripCardSpecks({ d, w: W, h: H }, { pad: 0, minFrac: 0.01 });
  assert.ok(out, 'the card still produces a cleaned result');
  assert.equal(out.stats.components, 1, 'the tab is connected to the card');
  assert.equal(out.stats.removed, 0, 'component cleanup alone removes nothing');
  assert.equal(out.stats.edgeSpecks, 1, 'only the corner sparkle is an edge speck');
  assert.equal(out.stats.edgePixels, 1, 'the one-pixel sparkle is cleared');
  const at = (x, y) => Array.from(out.d.slice(((y - out.crop.y) * out.w + (x - out.crop.x)) * 4, ((y - out.crop.y) * out.w + (x - out.crop.x)) * 4 + 4));
  assert.deepEqual(at(22, 22), [0, 0, 0, 0], 'the corner sparkle is cleared');
  assert.deepEqual(at(23, 23), [246, 126, 74, 255], 'the diagonally adjacent card detail survives');
  assert.deepEqual(at(24, 24), [246, 126, 74, 255], 'the whole detail survives');
});

// --- rev 4: card-frame protection, bright/cool particles, overlap repair, rev-3 hole repair ---------

function fillRect(d, W, H, x0, y0, w, h, c) {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const i = (y * W + x) * 4;
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = c[3] == null ? 255 : c[3];
    }
  }
}

function fillDisc(d, W, H, cx, cy, r, c) {
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) > r * r) continue;
      const i = (y * W + x) * 4;
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
    }
  }
}

function paintPlus(d, W, H, px, py, size, arm, c) {
  const off = Math.floor((size - arm) / 2);
  fillRect(d, W, H, px + off, py, arm, size, c);
  fillRect(d, W, H, px, py + off, size, arm, c);
}

function rgbaFixture(name) {
  const zlib = require('node:zlib');
  const dir = join(__dirname, 'fixtures');
  const meta = JSON.parse(readFileSync(join(dir, name + '.json'), 'utf8'));
  const w = meta.w || meta.width, h = meta.h || meta.height;
  const raw = zlib.inflateRawSync(readFileSync(join(dir, name + '.rgba.deflate')));
  return { d: new Uint8ClampedArray(raw.buffer, raw.byteOffset, raw.byteLength), w: w, h: h };
}

const R4_WHITE = [255, 255, 255], R4_CREAM = [200, 190, 160], R4_GOLD = [243, 224, 85], R4_BROWN = [94, 72, 41];
const R4_PINK = [208, 149, 167], R4_PALE = [204, 213, 231], R4_CYAN = [178, 241, 252], R4_CYAN_RIM = [134, 221, 249];
const R4_CYAN_OUT = [101, 177, 189], R4_DARK = [30, 50, 80];
const R4_STATS_KEYS = [
  'components', 'kept', 'removed', 'largest', 'maxRemoved', 'minFrac', 'edgeSpecks', 'edgePixels',
  'whiteSpecks', 'whitePixels', 'blueSpecks', 'bluePixels', 'repairedPixels', 'holesFilled', 'holePixels',
];

/** Synthetic Legendary-style card (460x560, frame x 50..409, y 40..504) with white frame art and particles. */
function rev4GoldCard() {
  const W = 460, H = 560, x0 = 50, y0 = 40, x1 = 409, y1 = 504;
  const d = new Uint8ClampedArray(W * H * 4);
  fillRect(d, W, H, x0, y0, x1 - x0 + 1, y1 - y0 + 1, R4_GOLD);
  fillRect(d, W, H, x0 + 14, y0 + 14, x1 - x0 - 27, y1 - y0 - 27, R4_CREAM);
  // White frame art measured in the owner's Legendary and Secret screenshots.
  fillRect(d, W, H, x0 + 2, 150, 12, 33, R4_WHITE);   // 12x33 pillar band
  fillRect(d, W, H, x1 - 13, 150, 12, 30, R4_WHITE);  // 12x30 pillar band
  fillRect(d, W, H, x0 + 2, 190, 12, 9, R4_WHITE);    // 12x9 pillar band
  fillRect(d, W, H, x0 + 120, y0 + 20, 27, 30, R4_WHITE); // 27x30 block
  fillRect(d, W, H, x0 + 20, y0 + 20, 33, 24, R4_WHITE);  // 33x24 block
  fillRect(d, W, H, x0 + 200, y0 + 2, 8, 8, R4_WHITE);    // 8x8 flush inside the top edge
  // A white frame line inside, fused with a 6x6 sparkle outside the left edge.
  fillRect(d, W, H, x0 + 100, y0 + 4, 200, 4, R4_WHITE);
  fillRect(d, W, H, x0 - 6, y0 + 3, 6, 6, R4_WHITE);
  // Particles attached to the frame edge (a detached particle goes in the component pass).
  fillRect(d, W, H, x0 - 3, 250, 3, 3, R4_WHITE);      // 3x3 dot flush left of the frame
  paintPlus(d, W, H, x0 - 9, 300, 9, 3, R4_PALE);      // 9x9 pale-blue plus touching the frame
  fillRect(d, W, H, x1 + 1, 300, 12, 45, R4_WHITE);    // 12x45 bar outside the right edge
  fillRect(d, W, H, x1 + 1, 360, 15, 45, R4_WHITE);    // 15x45 bar outside the right edge
  // Checker blocks of the stamp badge in the bottom-right corner.
  fillRect(d, W, H, x1 - 5, y1 + 1, 6, 3, R4_WHITE);
  fillRect(d, W, H, x1 + 1, y1 - 8, 3, 6, R4_WHITE);
  // Enclosed white fish highlight outside the frame, and a dark fin jutting out left.
  fillRect(d, W, H, x1 + 1, 80, 30, 30, R4_DARK);
  fillRect(d, W, H, x1 + 10, 88, 9, 9, R4_WHITE);
  fillRect(d, W, H, x0 - 20, 400, 20, 40, R4_DARK);
  return { d: d, w: W, h: H, x0: x0, y0: y0, x1: x1, y1: y1 };
}

/** Synthetic Secret-style card with the measured cyan circle at the top-right corner (frame is cyan). */
function rev4CyanCard() {
  const W = 440, H = 540, x0 = 40, y0 = 40, x1 = 399, y1 = 504;
  const d = new Uint8ClampedArray(W * H * 4);
  fillRect(d, W, H, x0, y0, x1 - x0 + 1, y1 - y0 + 1, R4_CYAN);
  fillRect(d, W, H, x0 + 14, y0 + 14, x1 - x0 - 27, y1 - y0 - 27, R4_CREAM);
  // Circle replica of the Pupfish measurement: bbox x1-11..x1+9, y0-3..y0+17, centre (x1-1, y0+7).
  const cx = x1 - 1, cy = y0 + 7;
  fillDisc(d, W, H, cx, cy, 11, R4_CYAN_OUT);
  fillDisc(d, W, H, cx, cy, 10, R4_CYAN_RIM);
  fillDisc(d, W, H, cx, cy, 9, R4_CYAN);
  fillRect(d, W, H, cx - 2, cy - 1, 5, 4, R4_WHITE); // white glint
  fillRect(d, W, H, x0 - 3, 250, 3, 3, R4_WHITE);    // 3x3 dot flush left of the frame
  return { d: d, w: W, h: H, x0: x0, y0: y0, x1: x1, y1: y1 };
}

/** Synthetic Epic card with the measured 12x12 white plus 3 px over a 3-px brown outline. */
function rev4WhaleCard() {
  const W = 420, H = 520, x0 = 30, y0 = 30, x1 = 389, y1 = 494;
  const d = new Uint8ClampedArray(W * H * 4);
  fillRect(d, W, H, x0, y0, x1 - x0 + 1, y1 - y0 + 1, R4_PINK);
  fillRect(d, W, H, x0, y0, 3, y1 - y0 + 1, R4_BROWN);
  fillRect(d, W, H, x0 + 3, y0 + 3, x1 - x0 - 5, y1 - y0 - 5, R4_CREAM);
  paintPlus(d, W, H, x0 - 9, 179, 12, 6, R4_WHITE); // x 21..32, y 179..190; 3 px over the outline
  return { d: d, w: W, h: H, x0: x0, y0: y0, x1: x1, y1: y1 };
}

/** Synthetic card with the rev-3 pillarband damage: a 15x45 slot, a 3x6 notch, corners and an art gap. */
function rev4HoleCard() {
  const W = 460, H = 560, x0 = 50, y0 = 40, x1 = 409, y1 = 504;
  const d = new Uint8ClampedArray(W * H * 4);
  fillRect(d, W, H, x0, y0, x1 - x0 + 1, y1 - y0 + 1, R4_GOLD);
  fillRect(d, W, H, x0 + 14, y0 + 14, x1 - x0 - 27, y1 - y0 - 27, R4_CREAM);
  const clear = (x, y, w, h) => fillRect(d, W, H, x, y, w, h, [0, 0, 0, 0]);
  clear(53, 150, 15, 45);  // pillar slot including the outer strip bite
  clear(50, 125, 3, 6);    // 3x6 outer notch
  clear(50, 40, 4, 4);     // rounded top-left corner
  clear(406, 40, 4, 4);    // rounded top-right corner
  clear(200, 300, 10, 10); // gap inside the parchment interior
  return { d: d, w: W, h: H };
}

test('cardFrameRect finds the frame rectangle on the real fixtures and synthetic cards', () => {
  const m = rgbaFixture('shiny-mackerel');
  assert.deepEqual(T.cardFrameRect(m, { minAlpha: 16 }), { x0: 11, y0: 31, x1: 346, y1: 420 }, 'mackerel 376x470 frame');
  const p = rgbaFixture('shiny-puffer');
  assert.deepEqual(T.cardFrameRect(p, { minAlpha: 16 }), { x0: 0, y0: 0, x1: 379, y1: 404 },
    'an all-opaque capture has no transparent silhouette, so the whole image is the protected frame');
  const W = 460, H = 560, d = new Uint8ClampedArray(W * H * 4);
  fillRect(d, W, H, 50, 40, 360, 465, R4_GOLD);
  fillRect(d, W, H, 390, 120, 30, 90, R4_DARK);          // fin jutting out to the right
  fillRect(d, W, H, 50, 40, 6, 6, [0, 0, 0, 0]);         // round top-left corner
  fillRect(d, W, H, 404, 499, 6, 6, [0, 0, 0, 0]);       // round bottom-right corner
  assert.deepEqual(T.cardFrameRect({ d: d, w: W, h: H }, { minAlpha: 16 }), { x0: 50, y0: 40, x1: 409, y1: 504 },
    'a fin and rounded corners do not move the frame');
  const small = new Uint8ClampedArray(100 * 100 * 4);
  fillRect(small, 100, 100, 20, 20, 60, 60, R4_GOLD);
  assert.equal(T.cardFrameRect({ d: small, w: 100, h: 100 }, { minAlpha: 16 }), null, 'a 60x60 blob is not a card');
  const wide = new Uint8ClampedArray(300 * 120 * 4);
  fillRect(wide, 300, 120, 10, 10, 280, 100, R4_GOLD);
  assert.equal(T.cardFrameRect({ d: wide, w: 300, h: 120 }, { minAlpha: 16 }), null, 'a landscape rectangle is not a card');
  assert.equal(T.cardFrameRect({ d: new Uint8ClampedArray(40 * 40 * 4), w: 40, h: 40 }, { minAlpha: 16 }), null, 'an empty frame returns null');
});

test('stripCardSpecks rev 4 keeps white art inside the frame and clears bright and pale-blue particles outside it', () => {
  const card = rev4GoldCard();
  const out = T.stripCardSpecks(card, { pad: 8, minFrac: 0.01 });
  assert.ok(out, 'the card still produces a cleaned result');
  assert.deepEqual(Object.keys(out.stats), R4_STATS_KEYS, 'the stats keep the rev-3 keys and add the rev-4 counters');
  assert.equal(out.stats.removed, 0, 'every particle touches the card, so the component pass removes nothing');
  assert.equal(out.stats.edgeSpecks, 0, 'gold frame trim is not a warm sparkle');
  assert.equal(out.stats.whiteSpecks, 5, 'dot, pale plus, two bars and the fused sparkle are cleared');
  assert.equal(out.stats.whitePixels, 1305, '9 + 45 + 540 + 675 + 36 particle pixels');
  assert.equal(out.stats.blueSpecks, 1, 'the pale-blue plus is the cool subset');
  assert.equal(out.stats.bluePixels, 45);
  assert.equal(out.stats.repairedPixels, 0, 'a sparkle fused with a white frame line is not repaired');
  assert.equal(out.stats.holesFilled, 0);
  assert.equal(out.stats.holePixels, 0);
  const at = (x, y) => {
    const p = ((y - out.crop.y) * out.w + (x - out.crop.x)) * 4;
    return Array.from(out.d.slice(p, p + 4));
  };
  // Particles outside the frame clear.
  assert.deepEqual(at(card.x0 - 2, 251), [0, 0, 0, 0], '3x3 white dot flush left of the frame is cleared');
  assert.deepEqual(at(card.x0 - 8, 304), [0, 0, 0, 0], '9x9 pale-blue plus is cleared');
  assert.deepEqual(at(card.x1 + 6, 320), [0, 0, 0, 0], '12x45 white bar outside the right edge is cleared');
  assert.deepEqual(at(card.x1 + 8, 380), [0, 0, 0, 0], '15x45 white bar outside the right edge is cleared');
  assert.deepEqual(at(card.x0 - 3, card.y0 + 5), [0, 0, 0, 0], 'the sparkle outside the frame is cleared');
  // White art inside the frame is untouched.
  assert.deepEqual(at(card.x0 + 6, 160), [255, 255, 255, 255], '12x33 pillar band survives');
  assert.deepEqual(at(card.x1 - 7, 160), [255, 255, 255, 255], '12x30 pillar band survives');
  assert.deepEqual(at(card.x0 + 6, 194), [255, 255, 255, 255], '12x9 pillar band survives');
  assert.deepEqual(at(card.x0 + 130, card.y0 + 30), [255, 255, 255, 255], '27x30 white block survives');
  assert.deepEqual(at(card.x0 + 30, card.y0 + 30), [255, 255, 255, 255], '33x24 white block survives');
  assert.deepEqual(at(card.x0 + 203, card.y0 + 5), [255, 255, 255, 255], '8x8 white detail flush inside the top edge survives');
  assert.deepEqual(at(card.x0 + 150, card.y0 + 5), [255, 255, 255, 255], 'the white frame line fused with the outside sparkle stays untouched inside the frame');
  // Outside art stays.
  assert.deepEqual(at(card.x1 + 2, card.y1 - 6), [255, 255, 255, 255], 'checker block on the right edge of the stamp badge corner is kept');
  assert.deepEqual(at(card.x1 - 3, card.y1 + 3), [255, 255, 255, 255], 'checker block under the bottom edge of the stamp badge corner is kept');
  assert.deepEqual(at(card.x1 + 14, 92), [255, 255, 255, 255], 'enclosed white fish highlight outside the frame is kept');
  assert.deepEqual(at(card.x0 - 10, 410), [30, 50, 80, 255], 'the fin jutting out left of the frame is kept');
});

test('stripCardSpecks rev 4 clears the measured cyan circle outside the frame and keeps the cyan frame inside', () => {
  const card = rev4CyanCard();
  assert.deepEqual(T.cardFrameRect(card, { minAlpha: 16 }), { x0: 40, y0: 40, x1: 399, y1: 504 }, 'cyan frame rectangle');
  const out = T.stripCardSpecks(card, { pad: 8, minFrac: 0.01 });
  assert.ok(out, 'the card still produces a cleaned result');
  assert.equal(out.stats.whiteSpecks, 2, 'the circle outside part and the 3x3 dot are both cleared');
  assert.equal(out.stats.whitePixels, 189, '180 circle pixels outside the frame plus 9 dot pixels');
  assert.equal(out.stats.blueSpecks, 1, 'the circle is counted as a cool particle');
  assert.equal(out.stats.bluePixels, 180);
  assert.equal(out.stats.repairedPixels, 0, 'a circle merged with the cyan frame covers more than 30 % in-frame, so no repair');
  assert.equal(out.stats.removed, 0, 'nothing is lost in the component pass');
  const at = (x, y) => {
    const p = ((y - out.crop.y) * out.w + (x - out.crop.x)) * 4;
    return Array.from(out.d.slice(p, p + 4));
  };
  assert.deepEqual(at(card.x1 + 4, card.y0 - 1), [0, 0, 0, 0], 'the circle beside the right edge is cleared');
  assert.deepEqual(at(card.x1 - 1, card.y0 - 3), [0, 0, 0, 0], 'the circle above the top edge is cleared');
  assert.deepEqual(at(card.x1, card.y0 + 1), [178, 241, 252, 255], 'the in-frame corner under the circle stays cyan');
  assert.deepEqual(at(card.x1 - 1, card.y0 + 7), [255, 255, 255, 255], 'the white glint inside the frame stays');
  assert.deepEqual(at(card.x0 + 5, 100), [178, 241, 252, 255], 'the cyan frame stays');
  assert.deepEqual(at(card.x0 - 2, 251), [0, 0, 0, 0], 'the 3x3 dot flush left of the frame is cleared');
});

test('stripCardSpecks rev 4 repairs covered outline pixels from neighbours and clears the outside part', () => {
  const card = rev4WhaleCard();
  const out = T.stripCardSpecks(card, { pad: 8, minFrac: 0.01 });
  assert.ok(out, 'the card still produces a cleaned result');
  assert.equal(out.stats.whiteSpecks, 1);
  assert.equal(out.stats.whitePixels, 90, 'only the 90 outside pixels of the 108-pixel plus are cleared');
  assert.equal(out.stats.repairedPixels, 18, 'the 3x6 in-frame arm (17 % of the plus) is repaired');
  assert.equal(out.stats.blueSpecks, 0);
  const at = (x, y) => {
    const p = ((y - out.crop.y) * out.w + (x - out.crop.x)) * 4;
    return Array.from(out.d.slice(p, p + 4));
  };
  assert.deepEqual(at(card.x0 - 5, 184), [0, 0, 0, 0], 'the horizontal arm outside the frame is cleared');
  assert.deepEqual(at(card.x0 - 3, 180), [0, 0, 0, 0], 'the vertical arm outside the frame is cleared');
  for (const x of [card.x0, card.x0 + 1, card.x0 + 2]) {
    for (let y = 182; y <= 187; y++) {
      assert.deepEqual(at(x, y), [94, 72, 41, 255], 'the brown outline returns under the plus at ' + x + ',' + y);
    }
  }
  assert.deepEqual(at(card.x0, 181), [94, 72, 41, 255], 'the outline above the plus stays');
  assert.deepEqual(at(card.x0 + 1, 188), [94, 72, 41, 255], 'the outline below the plus stays');
  assert.deepEqual(at(card.x0 + 3, 184), [200, 190, 160, 255], 'the body beside the outline stays');
});

test('stripCardSpecks rev 4 clears only the outside dot on the mackerel fixture and leaves the all-opaque puffer untouched', () => {
  const m = rgbaFixture('shiny-mackerel');
  const before = Uint8ClampedArray.from(m.d);
  const rect = T.cardFrameRect(m, { minAlpha: 16 });
  const out = T.stripCardSpecks(m, { pad: 8, minFrac: 0.01 });
  assert.ok(out, 'the fixture still produces a cleaned result');
  assert.equal(out.stats.removed, 0, 'no detached component is removed');
  assert.equal(out.stats.whiteSpecks, 1, 'the 3x3 dot outside the frame is cleared by the bright pass');
  assert.equal(out.stats.whitePixels, 9);
  assert.equal(out.stats.blueSpecks + out.stats.bluePixels + out.stats.repairedPixels + out.stats.edgeSpecks, 0, 'no other change on the fixture');
  let changed = 0, inFrameChanged = 0;
  for (let y = 0; y < m.h; y++) {
    for (let x = 0; x < m.w; x++) {
      const i = (y * m.w + x) * 4;
      const ox = x - out.crop.x, oy = y - out.crop.y;
      const insideOut = ox >= 0 && oy >= 0 && ox < out.w && oy < out.h;
      const j = (oy * out.w + ox) * 4;
      const same = insideOut
        ? out.d[j] === before[i] && out.d[j + 1] === before[i + 1] && out.d[j + 2] === before[i + 2] && out.d[j + 3] === before[i + 3]
        : before[i + 3] <= 16;
      if (same) continue;
      changed++;
      if (x >= rect.x0 && x <= rect.x1 && y >= rect.y0 && y <= rect.y1) inFrameChanged++;
    }
  }
  assert.equal(inFrameChanged, 0, 'every pixel inside the frame rectangle is identical after the pass');
  assert.equal(changed, 9, 'exactly the 3x3 dot at (8..10, 184..186) is cleared');

  const p = rgbaFixture('shiny-puffer');
  const pBefore = Uint8ClampedArray.from(p.d);
  const pOut = T.stripCardSpecks(p, { pad: 8, minFrac: 0.01 });
  assert.ok(pOut, 'the all-opaque fixture still produces a cleaned result');
  assert.equal(pOut.stats.removed + pOut.stats.edgeSpecks + pOut.stats.whiteSpecks + pOut.stats.blueSpecks + pOut.stats.repairedPixels, 0,
    'no change on an all-opaque capture');
  assert.equal(pOut.w, p.w, 'the puffer crop keeps the full width');
  assert.equal(pOut.h, p.h, 'the puffer crop keeps the full height');
  let pChanged = 0;
  for (let i = 0; i < pBefore.length; i++) if (pOut.d[i] !== pBefore[i]) pChanged++;
  assert.equal(pChanged, 0, 'every puffer pixel is identical');
  assert.ok(pOut.stats.largest > 150000, 'the single opaque component is kept whole');
});

test('repairCardFrameHoles fills enclosed rev-3 pillar runs white and leaves corners and art gaps alone', () => {
  const card = rev4HoleCard();
  const before = Uint8ClampedArray.from(card.d);
  const out = T.repairCardFrameHoles({ d: card.d, w: card.w, h: card.h }, { minAlpha: 16 });
  assert.ok(out, 'the damaged card produces a repaired result');
  assert.deepEqual(out.stats, { holesFilled: 2, holePixels: 693 }, 'the 15x45 pillar slot and the 3x6 outer notch are filled');
  let mutated = 0;
  for (let i = 0; i < before.length; i++) if (card.d[i] !== before[i]) mutated++;
  assert.equal(mutated, 0, 'the input buffer is not mutated');
  const at = (x, y) => {
    const p = (y * out.w + x) * 4;
    return Array.from(out.d.slice(p, p + 4));
  };
  assert.deepEqual(at(60, 170), [255, 255, 255, 255], 'the erased pillar slot is white again');
  assert.deepEqual(at(54, 152), [255, 255, 255, 255], 'the outer strip inside the slot rows is white');
  assert.deepEqual(at(51, 127), [255, 255, 255, 255], 'the 3x6 notch is white again');
  assert.deepEqual(at(51, 41), [0, 0, 0, 0], 'the rounded top-left corner stays transparent');
  assert.deepEqual(at(407, 41), [0, 0, 0, 0], 'the rounded top-right corner stays transparent');
  assert.deepEqual(at(205, 305), [0, 0, 0, 0], 'the gap inside the parchment interior stays transparent');
  assert.deepEqual(at(51, 170), [243, 224, 85, 255], 'the pillar beside the slot stays');
  assert.deepEqual(at(50, 170), [243, 224, 85, 255], 'the outer frame edge below the slot stays');
  const again = T.repairCardFrameHoles({ d: out.d, w: out.w, h: out.h }, { minAlpha: 16 });
  assert.deepEqual(again.stats, { holesFilled: 0, holePixels: 0 }, 'a second repair finds nothing to fill');
  const clean = new Uint8ClampedArray(card.w * card.h * 4);
  fillRect(clean, card.w, card.h, 50, 40, 360, 465, R4_GOLD);
  const none = T.repairCardFrameHoles({ d: clean, w: card.w, h: card.h }, { minAlpha: 16 });
  assert.deepEqual(none.stats, { holesFilled: 0, holePixels: 0 }, 'an undamaged card has no holes');
  assert.equal(T.repairCardFrameHoles(null, {}), null, 'a missing frame returns null');
});

test('stripCardSpecks rev 4 keeps a pale detached fin outside the frame and protects bright pixels when no frame rectangle is found', () => {
  // Detached pale fin: a separate opaque component of 800 px (1.5 % of the card) that passes
  // the colour class. The component pass keeps it, so the bright pass must not clear it.
  const W = 300, H = 300;
  const d = new Uint8ClampedArray(W * H * 4);
  fillRect(d, W, H, 10, 20, 200, 260, R4_CREAM);
  fillRect(d, W, H, 250, 100, 20, 40, [230, 235, 240, 255]);
  assert.deepEqual(T.cardFrameRect({ d: d, w: W, h: H }, { minAlpha: 16 }), { x0: 10, y0: 20, x1: 209, y1: 279 }, 'card frame');
  const fin = T.stripCardSpecks({ d: d, w: W, h: H }, { pad: 8, minFrac: 0.01 });
  assert.ok(fin, 'the card still produces a cleaned result');
  assert.equal(fin.stats.removed, 0, 'the detached fin passes the component floor');
  assert.equal(fin.stats.whiteSpecks, 0, 'a kept detached pale fin is not a particle');
  assert.equal(fin.stats.whitePixels, 0);
  const finAt = (x, y) => {
    const p = ((y - fin.crop.y) * fin.w + (x - fin.crop.x)) * 4;
    return Array.from(fin.d.slice(p, p + 4));
  };
  assert.deepEqual(finAt(260, 120), [230, 235, 240, 255], 'the pale detached fin survives');

  // No frame rectangle (a landscape silhouette): protection falls back to the opened opaque
  // body (erode 2, largest core, dilate 2) instead of clearing bright pixels in free space.
  // Bright pixels inside the block and flush on its edge stay; nothing is reported as a particle.
  const L = 340, K = 180;
  const wide = new Uint8ClampedArray(L * K * 4);
  fillRect(wide, L, K, 10, 30, 300, 120, R4_DARK);
  fillRect(wide, L, K, 150, 80, 9, 9, R4_WHITE);
  fillRect(wide, L, K, 100, 28, 8, 2, R4_WHITE);
  assert.equal(T.cardFrameRect({ d: wide, w: L, h: K }, { minAlpha: 16 }), null, 'a landscape block has no card frame');
  const fb = T.stripCardSpecks({ d: wide, w: L, h: K }, { pad: 8, minFrac: 0.01 });
  assert.ok(fb, 'the fallback still produces a cleaned result');
  assert.equal(fb.stats.whiteSpecks, 0, 'the opened body protects the bright pixels when no frame is found');
  assert.equal(fb.stats.whitePixels, 0);
  assert.equal(fb.stats.removed, 0, 'the single opaque component is kept whole');
  const fbAt = (x, y) => {
    const p = ((y - fb.crop.y) * fb.w + (x - fb.crop.x)) * 4;
    return Array.from(fb.d.slice(p, p + 4));
  };
  assert.deepEqual(fbAt(154, 84), [255, 255, 255, 255], 'the white patch inside the protected body stays');
  assert.deepEqual(fbAt(103, 28), [255, 255, 255, 255], 'the thin white strip flush on the body edge stays');
});

