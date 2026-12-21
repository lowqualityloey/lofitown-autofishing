'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Reading the UI layer is a GPU readback (~2.1 ms per 360x210 read against the live game) and the
// per-pixel PX() helper allocates a 4-element array every call. Doing both once per frame dropped
// the page from 141 fps to 27.6 fps (measured live 2026-10-28), so these guards keep the scan rates
// and the allocation-free loops from creeping back in.

const CORE = fs.readFileSync(path.join(__dirname, '..', 'autofish.js'), 'utf8');
const VISION_SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'vision.js'), 'utf8');
const LOOP_SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'loop.js'), 'utf8');
const TIMING_SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'timing.js'), 'utf8');
const VISION = require('../src/vision.js');

function fnBody(start) {
  const a = CORE.indexOf(start);
  assert.ok(a >= 0, start + ' is missing');
  const b = CORE.indexOf('\n  }', a);
  assert.ok(b > a, 'the end of ' + start + ' is missing');
  return CORE.slice(a, b);
}

test('the bubble scan is throttled to ~25 Hz idle and ~11 Hz with a dial locked', () => {
  const fn = fnBody('F.findBubble = function ()');
  assert.match(fn, /const t = now\(\);/);
  assert.match(fn, /F\.bubbleScanAt/);
  const m = fn.match(/<\s*\(F\.geo \? (\d+) : (\d+)\)/);
  assert.ok(m, 'the throttle interval is missing');
  assert.ok(Number(m[1]) >= 90, 'a locked dial must not read the layer more than ~11 Hz');
  assert.ok(Number(m[2]) >= 40, 'the idle scan must not read the layer more than ~25 Hz');
});

test('the fallback prompt scan rotates one band per call and never reads the whole layer', () => {
  const fn = fnBody('function bubbleAnywhere()');
  const m = fn.match(/promptAt < (\d+)/);
  assert.ok(m, 'the prompt scan throttle is missing');
  assert.ok(Number(m[1]) >= 40, 'the band rotation may run no faster than findBubble');
  assert.match(fn, /scanBand\(0, y0, sw, y1\)/, 'one horizontal band is scanned per call');
  assert.match(fn, /F\.bubbleRot = \(i \+ 1\) % N/, 'the bands rotate');
  assert.match(fn, /perf\.bubbleRotations\+\+/, 'rotations are counted');
  const band = fnBody('function scanBand(');
  assert.match(band, /glyphMetrics\(/, 'a refined candidate still gets the glyph check');
  assert.match(band, /readUI\(/, 'only a candidate buys a full-resolution read');
});

test('the bubble box scan reads channels by index instead of allocating per pixel', () => {
  const fn = fnBody('function bubbleInBox()');
  assert.ok(!/PX\(/.test(fn), 'bubbleInBox must not call PX() - it allocates an array per pixel');
  assert.ok(!/\[r\.d\[i\]/.test(fn), 'a per-pixel array literal came back');
  assert.match(fn, /d\[i \+ 3\] > 120 && d\[i\] >= 225/, 'the flat white test is missing');
  assert.match(fn, /new Array\(w\)\.fill\(0\)/, 'the single-pass column count is missing');
});

test('the bubble height and width do not shadow the buffer stride', () => {
  const fn = fnBody('function bubbleInBox()');
  assert.ok(!/const w = x - s;/.test(fn), 'the bubble width must not shadow the buffer width');
  assert.ok(!/const h = y1 - y0;/.test(fn), 'the bubble height must not shadow the buffer height');
});
// The dial search, not the dial sample, was the second lag (measured live 2026-10-28): 83 ms per
// lockDial call at 8 calls a second, i.e. two thirds of the main thread whenever no dial was on
// screen. These guards keep the fixed shape: precomputed direction tables, index-only predicates,
// one rim mask per read, and a throttled catch-card scan.

function slice(from, to) {
  const a = CORE.indexOf(from);
  assert.ok(a >= 0, from + ' is missing');
  const b = CORE.indexOf(to, a);
  assert.ok(b > a, to + ' is missing after ' + from);
  return CORE.slice(a, b);
}

test('the dial search counts a rim mask instead of test-allocating per sample', () => {
  const fn = slice('F.lockDial = function (hintX, hintY, span)', 'F.sample = function');
  assert.match(fn, /rimMask\(r\)/, 'lockDial must mark the rim once');
  // The scan is its own function since 3.8.3: inside lockDial it cost 30.28 ms a call while the same
  // loop standalone cost 1.4 ms, so the split is the point and must not be quietly inlined again.
  assert.match(fn, /const best = scanDial\(mask, rw, rh, ox, oy, hintX, hintY, half, step, RIM_C20, RIM_S20, rMin, rMax\)/, 'lockDial must hand the scan to the compiled scan with its radius band');
  const coarse = slice('function coarseScan(', 'F.lockDial = function');
  assert.match(coarse, /for \(let k = 0; k < 20; k\+\+\)/, 'the coarse scan counts mask hits inline');
  assert.match(coarse, /mask\[y \* rw \+ x\]/, 'and reads the mask by index, not through a helper');
  assert.ok(!/rimHits\(/.test(coarse), 'a helper call per candidate circle came back');
  assert.match(coarse, /hit >= 15/, '15/20 is the measured gate; 17 misses a real dial');
  // Compiled with new Function, so its source must stand alone: no RIM_ table or PX() from the closure.
  assert.match(coarse, /function coarseScan\(mask, rw, rh, ox, oy, hintX, hintY, half, step, C, S, rMin, rMax\)/, 'the tables and radius band must be parameters, or the compiled copy would see undefined');
  assert.ok(!/RIM_C20\[|RIM_S20\[/.test(coarse), 'the scan must not reach for the closure tables');
  assert.match(CORE, /scanCompiled = new Function\('"use strict"; return \(' \+ coarseScan\.toString\(\) \+ '\);'\)\(\)/, 'the standalone compile is missing');
  assert.match(CORE, /catch \(e\) \{\r?\n\s+scanCompileError = String/, 'a CSP that refuses eval must fall back to the literal scan, not throw');
  assert.match(slice('F.perf = function ()', '\n  };'), /scanCompiled: !!scanCompiled/, 'perf() must say which scan is running');
  const refine = slice('function finishLock(r, mask, best)', 'function coarseScan(');
  assert.match(refine, /rimHits\(mask, r, best\.cx, best\.cy, R, RIM_C40, RIM_S40, 40\)/, 'the refinement must still check 40 samples');
  for (const [name, body] of [['lockDial', fn], ['coarseScan', coarse]]) {
    assert.ok(!/Math\.cos|Math\.sin/.test(body), name + ' must use the direction tables, not per-sample trig');
    assert.ok(!/PX\(/.test(body), name + ' must not allocate a pixel array per sample');
    assert.ok(!/RIM\(/.test(body), name + ' must read the mask, not the raw predicate');
  }
});

// The per-call total and the parts that were measured separately never added up: the live probe
// read 35-44 ms a call while the readback (7-9 ms), the mask (0.38 ms) and the coarse scan (0.75 ms)
// explained under a third of it. These guards keep lockDial timing its own phases, so the missing
// time has to show up somewhere instead of being inferred from unrelated numbers.
test('lockDial times every phase of its own call', () => {
  const fn = slice('F.lockDial = function (hintX, hintY, span)', 'F.sample = function');
  for (const phase of ['lockMemo', 'lockGrab', 'lockMask', 'lockScan', 'lockRefine']) {
    assert.match(fn, new RegExp('perf\\.' + phase + ' \\+='), phase + ' is not timed');
  }
  assert.match(fn, /perf\.lockMemoN\+\+/, 'the remembered-circle fast path must be counted');
  // 3.8.7: the memo answered 0.8% of calls but paid a readback on every one, so it is gated.
  assert.match(fn, /tNow - \(F\.memoAt \|\| 0\) >= MEMO_EVERY_MS/, 'the remembered circle must be rate-limited');
  assert.match(fn, /perf\.lockMemoSkipped\+\+/, 'a skipped memo attempt must be visible in the report');
  assert.match(CORE, /const MEMO_EVERY_MS = 500;/, 'the gate interval is missing');
  // The remembered circle is tried before the readback, and the refinement after the scan.
  assert.ok(fn.indexOf('perf.lockMemo +=') < fn.indexOf('perf.lockGrab +='), 'memo must come before the grab');
  assert.ok(fn.indexOf('perf.lockScan +=') < fn.indexOf('perf.lockRefine +='), 'the scan must come before the refinement');
  const phases = slice('function lockPhases()', '\n  }');
  for (const phase of ['memo', 'grab', 'mask', 'scan', 'refine']) {
    assert.match(phases, new RegExp('\\b' + phase + ': one\\('), phase + ' is missing from the report');
  }
  assert.match(slice('F.perf = function ()', '\n  };'), /lockPhases: lockPhases\(\)/, 'perf() must report the phases');
});

// 3.8.8: the interval still paid one readback every 500 ms between catches, to learn that the
// remembered circle is not a dial any more. A memo attempt now also needs a dial locked recently.
test('the remembered circle is only tried while a dial was just locked', () => {
  const fn = slice('F.lockDial = function (hintX, hintY, span)', 'F.sample = function');
  assert.match(fn, /const recent = tNow - \(F\.lastLockAt \|\| 0\) <= MEMO_RECENT_MS/, 'the recent-lock condition is missing');
  assert.match(fn, /if \(F\.lastGeo && recent && tNow - \(F\.memoAt \|\| 0\) >= MEMO_EVERY_MS\)/, 'both conditions must gate the memo');
  assert.match(CORE, /const MEMO_RECENT_MS = 2000;/, 'the recent-lock window is missing');
  // Both ways a dial is found have to refresh the stamp, or the memo would go cold mid-reel.
  assert.match(fn, /perf\.lockMemoN\+\+; F\.lastLockAt = tNow;/, 'a memo hit must count as a lock');
  assert.match(fn, /if \(locked\) F\.lastLockAt = tNow;/, 'a searched lock must stamp the time');
  assert.match(fn, /if \(!recent\) perf\.lockMemoCold\+\+/, 'the cold skip must be counted separately');
  assert.match(slice('function lockPhases()', '\n  }'), /cold: perf\.lockMemoCold/, 'the report must expose the cold skips');
});

test('the dial sample reads its three rings by index, without per-sample arrays', () => {
  const fn = slice('F.sample = function (geo)', 'function cancelPend');
  assert.ok(!/PX\(/.test(fn), 'F.sample must not allocate a pixel array per sample');
  assert.ok(!/Math\.cos\(|Math\.sin\(/.test(fn), 'F.sample must use the DIAL_/PIN_ tables');
  assert.ok(!/b\.join\(/.test(fn), 'F.sample must not build an unused pat string');
  assert.match(fn, /const b = dialSamples;/, 'F.sample must reuse the dialSamples buffer');
  assert.match(fn, /isRim\(d, \(y \* rw \+ x\) \* 4\)/);
  assert.match(fn, /isGreen\(d, \(y \* rw \+ x\) \* 4\)/);
  assert.match(fn, /isPin\(d, \(y \* rw \+ x\) \* 4\)/);
});

test('creamFraction reads pixels by index without PX()', () => {
  const fn = fnBody('function creamFraction(r)');
  assert.ok(!/PX\(/.test(fn), 'creamFraction must not allocate per-sample PX arrays');
  assert.ok(!/CREAM\(/.test(fn), 'creamFraction must not delegate to array-expecting CREAM');
});

test('the rim helpers are built from tables and read channels by index', () => {
  assert.match(CORE, /const RIM_C20 = new Float64Array\(20\)/);
  assert.match(CORE, /const RIM_C40 = new Float64Array\(40\)/);
  assert.match(CORE, /const DIAL_N = 72/);
  assert.match(CORE, /const PIN_N = PIN_F\.length;/);
  for (const name of ['isRim', 'isGreen', 'isPin', 'rimMask', 'rimHits']) {
    const fn = slice('function ' + name + '(', '\n  }');
    assert.ok(!/PX\(/.test(fn), name + ' must not call PX()');
    assert.ok(!/\[d\[i\]/.test(fn), name + ' must not build a pixel array');
  }
  const mix = slice('function inkMix(r)', 'let promptAt = 0;');
  assert.ok(!/PX\(/.test(mix), 'inkMix must not allocate a pixel array per pixel');
});

// Measured live 2026-10-28: the detectors pulled four copies of the UI layer a second between them
// - bubble box, card box, prompt fallback, card shape - 107-117 ms of every second spent in
// blocking GPU readbacks. They all read one quarter-scale grab now, and a full-resolution read is
// spent only on something that grab already saw.

test('one quarter-scale grab per scan tick feeds every detector', () => {
  const snap = slice('function snapshot()', 'let seenBuf');
  assert.match(snap, /scanTickMs\) \|\| 66/, 'the snapshot must throttle itself to one grab per tick');
  assert.match(CORE, /scanTickMs: 66/, 'the shared scan tick is missing from the defaults');
  assert.equal((CORE.match(/!downscale\(\)/g) || []).length, 1, 'a detector took its own copy of the layer again');
  for (const start of ['function bubbleAnywhere()', 'function cardByShape()']) {
    const fn = fnBody(start);
    assert.match(fn, /snapshot\(\)/, start + ' must read the shared snapshot');
    assert.doesNotMatch(fn, /downscale\(\)/, start + ' must not pull its own copy of the layer');
  }
  for (const start of ['F.findBubble = function ()', 'F.findCatch = function ()']) {
    const fn = fnBody(start);
    assert.match(fn, /if \(!snapshot\(\)\) (?:return null;|\{ perf\.bubbleMisses\+\+; return null; \})/, start + ' must ask for the shared grab');
  }
});

test('the shared snapshot caches for 66 ms and reports hits vs real reads', () => {
  const start = CORE.indexOf('function snapshotInner() {');
  const end = CORE.indexOf('\n  }', start) + '\n  }'.length;
  assert.ok(start > 0 && end > start, 'snapshotInner has stable sentinels');
  const perf = { snapCache: 0, snapReal: 0 };
  let clock = 1000;
  let reads = 0;
  const sandbox = {
    sdata: {},
    snapAt: 0,
    F: { opts: { scanTickMs: 66 } },
    perf,
    now: () => clock,
    downscale: () => { reads++; return true; },
  };
  vm.runInNewContext(CORE.slice(start, end) + '\nthis.run = snapshotInner;', sandbox);
  assert.equal(sandbox.run(), true, 'first read succeeds');
  assert.equal(perf.snapReal, 1);
  assert.equal(reads, 1);
  clock = 1030;
  assert.equal(sandbox.run(), true, 'cached read succeeds');
  assert.equal(perf.snapCache, 1, 'the hit is counted');
  assert.equal(reads, 1, 'a cache hit must not downscale again');
  clock = 1067;
  assert.equal(sandbox.run(), true, 'the expired cache refreshes');
  assert.equal(perf.snapReal, 2, 'the refresh is a real read');
  assert.equal(reads, 2);
});


test('a full-resolution read is spent only on something the snapshot already saw', () => {
  const bubble = fnBody('F.findBubble = function ()');
  const bGate = bubble.indexOf('bubbleGate()'), bBox = bubble.indexOf('bubbleInBox()');
  assert.ok(bGate > 0 && bBox > bGate, 'the bubble box read must sit behind the snapshot gate');
  const card = fnBody('F.findCatch = function ()');
  const cGate = card.indexOf('cardGate()'), cBox = card.indexOf('cardInBox()');
  assert.ok(cGate > 0 && cBox > cGate, 'the card box read must sit behind the snapshot gate');
  // one definition plus one call site: nothing else may spend the readback directly
  // definition + the gated box read + the throttled other-canvas probe (only on a miss, >= 300 ms).
  // The focus mask no longer reads this box: it finds every element on the UI layer itself.
  assert.equal((CORE.match(/bubbleInBox\(\)/g) || []).length, 3, 'a fourth bubble box read came back');
  assert.equal((CORE.match(/cardInBox\(\)/g) || []).length, 2, 'a second card box read came back');
  assert.match(fnBody('function bubbleGate()'), /BUBBLE_GATE_PX/);
  assert.match(fnBody('function cardGate()'), /hit \/ n >= 0\.08/);
});

test('the catch-card scan is throttled to about 10 Hz', () => {
  const fn = slice('F.findCatch = function ()', 'F.lockDial = function (');
  const m = fn.match(/cardCheckMs \|\| (\d+)/);
  assert.ok(m, 'the card-scan throttle is missing');
  assert.ok(Number(m[1]) >= 100, 'a card waits for a tap; there is nothing to win by scanning faster');
});

test('the card box follows the live canvas centered across viewports and only runs while a catch is pending', () => {
  assert.match(CORE, /function canvasDpr\(\)/);
  assert.match(CORE, /function cardBox\(cw, ch\)/);
  assert.match(CORE, /W \* 0\.48 - w \/ 2/, 'cardBox anchors horizontally around actual modal center across viewports');
  for (const start of ['function cardGate()', 'function cardInBox()']) {
    const fn = fnBody(start);
    assert.match(fn, /detectorCardBox\(\)/, start + ' must size from the CSS detector space');
  }
  assert.match(fnBody('function cardInBox()'), /capture: cardBox\(uiCanvas && uiCanvas\.width, uiCanvas && uiCanvas\.height\)/, 'the capture box stays device-space');
  const step = LOOP_SRC.slice(LOOP_SRC.indexOf('const awaitingCard'), LOOP_SRC.indexOf('// 0b.'));
  assert.match(step, /F\.pendingWin && t - \(F\.pendingWin\.closedAt \|\| t\) < 30000/, 'a stale win must not trigger a card scan');
  assert.match(step, /t - \(F\.lastCard \|\| 0\) > 1500 && awaitingCard/, 'the card scan needs a pending catch');
});

test('a window resize re-resolves the UI surface instead of keeping a cached world canvas', () => {
  assert.match(CORE, /function resetSurface\(\)/);
  assert.match(CORE, /window\.addEventListener\('resize', surfaceWatch\)/);
  assert.match(CORE, /document\.addEventListener\('fullscreenchange', surfaceWatch\)/);
  const start = CORE.slice(CORE.indexOf('F.start = function'), CORE.indexOf('F.stop = function'));
  assert.match(start, /watchSurfaces\(\);/, 'start must install the surface watcher');
  const stop = CORE.slice(CORE.indexOf('F.stop = function'), CORE.indexOf('F.pause = function'));
  assert.match(stop, /unwatchSurfaces\(\);/, 'stop must remove the surface watcher');
});

// A white blob is not always the cast button. Measured live 2026-10-28: a false-positive bubble was
// tapped every ~0.9 s for 60+ s with no cast, because the bubble branch returns before the cast
// retry. These guards keep the bounded recovery ladder (click -> keybind -> stand up) wired in.

test('the bubble branch taps a confirmed prompt and does not also send Space', () => {
  const btn = LOOP_SRC.indexOf('// 1. a bubble');
  assert.ok(btn > 0, 'the bubble branch is missing');
  const branch = LOOP_SRC.slice(btn, LOOP_SRC.indexOf('// 2. a locked dial', btn));
  assert.match(branch, /const rung = \(F\.bubbleMiss = \(F\.bubbleMiss \|\| 0\) \+ 1\);/);
  assert.match(branch, /bubbleConfirmed\(b, t\)/);
  assert.match(branch, /if \(tapOk\) \{ tap\(b\.cx, b\.cy\); noteBubbleTap\(t\); \}/);
  assert.doesNotMatch(branch, /fireSpace\(\)/, 'a prompt must not also send Space');
  assert.doesNotMatch(branch, /castRecovery\(rung\)/, 'the click ladder is no longer a prompt path');
});

test('the dial hint follows the prompt it can see, before the prompt is tapped', () => {
  const btn = LOOP_SRC.indexOf('// 1. a bubble');
  const branch = LOOP_SRC.slice(btn, LOOP_SRC.indexOf('// 2. a locked dial', btn));
  const hint = branch.indexOf('F.hint = { x: b.cx, y: b.cy + 53 };');
  const send = branch.indexOf('if (tapOk) { tap(b.cx, b.cy); noteBubbleTap(t); }');
  assert.ok(hint > 0, 'the bubble branch must set the dial hint');
  assert.ok(send > hint, 'the hint belongs before the tap, or a recovery path freezes it');
  assert.doesNotMatch(branch, /fireSpace\(\)/, 'the prompt tap is the only prompt input');
  // an `anywhere` name tag must not move the hint: only a boxed prompt steers recovery
  assert.match(branch, /var isBox = b\.via !== 'anywhere';/);
  assert.match(branch, /if \(isBox\) \{[\s\S]*?F\.hint = \{ x: b\.cx, y: b\.cy \+ 53 \};/);
});

test('the dial rim search accepts a real rim, not only a perfect one', () => {
  // The live dial measures 17/20 rim samples at a 1680x1031 viewport, so a 17-of-20 gate sat
  // exactly on its own boundary: one anti-aliased sample and lockDial found nothing.
  const fn = slice('F.lockDial = function (hintX, hintY, span)', 'F.sample = function');
  assert.match(fn, /hit >= 15/);
  assert.doesNotMatch(fn, /hit >= 17/);
});

test('a dial that locked before is tried first, so a drifted hint cannot hide it', () => {
  const fn = slice('F.lockDial = function (hintX, hintY, span)', 'F.sample = function');
  const remembered = fn.indexOf('if (F.lastGeo)');
  const search = fn.indexOf('const mask = rimMask(r)');
  assert.ok(remembered > 0, 'lockDial must try the last known dial geometry');
  assert.ok(search > remembered, 'the remembered circle has to be tried before the search');
  assert.match(LOOP_SRC, /F\.lastGeo = \{ cx: g\.cx, cy: g\.cy, R: g\.R \};/);
});

test('a prompt that went away starts the recovery ladder over', () => {
  assert.match(CORE, /castRungResetMs: \d+/);
  assert.match(LOOP_SRC, /F\.bubbleMiss = 0;\n?\s*F\.lastBubble = b;/);
});

test('a locked dial resets the recovery ladder, so the next cast starts at rung one', () => {
  const m = LOOP_SRC.match(/F\.bubbleMiss = 0; F\.stallRetry = 0;[^\n]*the ladder worked[^\n]*/);
  assert.ok(m, 'the dial lock must reset bubbleMiss and stallRetry');
  const lock = LOOP_SRC.indexOf("L('dial locked'");
  assert.ok(lock > m.index, 'the reset has to happen when the lock succeeds');
  assert.ok(lock - m.index < 900, 'the reset belongs next to the lock');
});

test('the cast retry sends only the keybind - there is no bubble to click', () => {
  // The ladder used to be called here and its answer dropped, so the test certified a no-op.
  const from = LOOP_SRC.indexOf('F.opts.castRetryMs &&');
  const at = LOOP_SRC.indexOf("L('cast retry'");
  assert.ok(from > 0 && at > from);
  const around = LOOP_SRC.slice(from, at + 60);
  assert.match(around, /space\(F\.opts\.spaceTarget\)/);
  assert.doesNotMatch(around, /castRecovery\(/, 'the stall path has no bubble to click');
  assert.doesNotMatch(around, /tap\(/, 'the stall path has no coordinates to tap');
});

test('the quarter-scale GL path allocates texture storage before attaching it', () => {
  // 3.9.10 attached the texture first, so the framebuffer was INCOMPLETE (36054) and the whole path
  // silently fell back to getImageData on every machine for a whole day - measured live: 2.6 MB/s of
  // allocation with canvas2d reading 0, because the fallback inside downscale() does not count as a
  // read2d. The ordering plus the counter is what makes that impossible to hide again.
  const attach = CORE.slice(CORE.indexOf('function sglAttach'), CORE.indexOf('function downscaleGl'));
  const storage = attach.indexOf('texImage2D(sgl.TEXTURE_2D, 0, sgl.RGBA, w, h, 0');
  const bound = attach.indexOf('framebufferTexture2D');
  assert.ok(storage > 0, 'storage must be allocated with an explicit size');
  assert.ok(bound > storage, 'the texture must have storage before the framebuffer attaches it');
  assert.match(attach, /checkFramebufferStatus\(sgl\.FRAMEBUFFER\) === sgl\.FRAMEBUFFER_COMPLETE/);
  const down = CORE.slice(CORE.indexOf('function downscaleGl'), CORE.indexOf('function downscale()'));
  assert.match(down, /isContextLost/, 'a lost context must fall back instead of reading blanks');
  assert.match(CORE, /perf\.snapGL\+\+/);
  assert.match(CORE, /perf\.snap2d\+\+/);
  assert.match(CORE, /snapshot: \{ gl: perf\.snapGL, canvas2d: perf\.snap2d, cacheHits: perf\.snapCache, realReads: perf\.snapReal \}/);
});

test('a blank layer is not adopted without a prompt on the other canvas', () => {
  // A sparse overlay is legitimately blank between prompts; the old blank-count swap could
  // hand the read surface to the world canvas and mistake cream ground for a catch card.
  const adopt = CORE.slice(CORE.indexOf('function adoptSurface'), CORE.indexOf('function probeOtherSurface'));
  assert.match(adopt, /probeOtherSurface\(true\)/, 'adoption needs a prompt, not just a blank count');
  assert.doesNotMatch(adopt, /uiCanvas = gameCanvas/, 'the world must never be adopted blindly');
  const probe = CORE.slice(CORE.indexOf('function probeOtherSurface'), CORE.indexOf('function checkSurface'));
  assert.match(probe, /if \(!allowDense && inkStats\(alt\)\.density >= 0\.5\)/, 'only the blank-adoption path may consider a dense layer');
  assert.match(probe, /uiCanvas = alt;/, 'the prompted alternative is the only surface adopted');
  assert.match(probe, /L\('ui layer moved'/, 'the swap is observable in the event log');
  assert.match(probe, /snapAt = 0;/, 'the next snapshot must re-read the adopted canvas');
  // Behavioural: a dense ordinary probe rejects before adopting, snapshotting or reading pixels;
  // the sparse path still adopts on two hits and allowDense still probes a dense layer.
  const probeFn = CORE.slice(CORE.indexOf('function probeOtherSurface'), CORE.indexOf('\n  function checkSurface'));
  function runProbe(allowDense, density, twice) {
    const ui = { width: 100, isConnected: true }, alt = { width: 100, isConnected: true };
    const calls = { snap: 0, gate: 0, box: 0, ink: 0 };
    let clock = 1000;
    const ctx = {
      document: { querySelectorAll: () => [ui, alt] }, uiCanvas: ui, gameCanvas: { width: 100 },
      perf: {}, F: {}, snapAt: 0, uiAdopted: false, uiCheckAt: 0, now: () => clock,
      inkStats: () => { calls.ink++; return { ink: true, density: density }; },
      snapshot: () => { calls.snap++; return true; },
      bubbleGate: () => { calls.gate++; return true; },
      bubbleInBox: () => { calls.box++; return { cx: 10, cy: 10, w: 8, h: 8 }; },
      L: () => {},
    };
    vm.runInNewContext(probeFn + '\nthis.run = probeOtherSurface;', ctx);
    let result = ctx.run(allowDense);
    if (twice) { clock += 100; result = ctx.run(allowDense); }
    return { result, calls, ctx, ui, alt };
  }
  const dense = runProbe(false, 0.8, true);
  assert.equal(dense.result, null, 'dense ordinary fallback rejects');
  assert.equal(dense.calls.snap, 0, 'dense reject spends no snapshot');
  assert.equal(dense.calls.gate, 0, 'dense reject spends no gate');
  assert.equal(dense.calls.box, 0, 'dense reject spends no box pixel readback');
  assert.equal(dense.ctx.uiCanvas, dense.ui, 'dense reject leaves the read surface alone');
  assert.equal(dense.ctx.perf.bubbleAltProbes, 2);
  assert.equal(dense.ctx.perf.bubbleAltDense, 2);
  const sparse = runProbe(false, 0.1, true);
  assert.ok(sparse.result && sparse.result.alt === true, 'sparse alternative still adopts after two hits');
  assert.equal(sparse.calls.snap, 2, 'sparse alternative snapshots each probe');
  assert.equal(sparse.calls.box, 2);
  assert.equal(sparse.ctx.uiCanvas, sparse.alt, 'sparse alternative becomes the read surface');
  assert.equal(sparse.ctx.uiAdopted, true);
  assert.equal(sparse.ctx.gameCanvas, sparse.ui, 'old surface is kept as the game canvas');
  const allowed = runProbe(true, 0.8, false);
  assert.equal(allowed.calls.snap, 1, 'allowDense still probes the alternative');
  assert.equal(allowed.calls.box, 1);
  const down = CORE.slice(CORE.indexOf('function downscale'), CORE.indexOf('function snapshotInner'));
  assert.match(down, /if \(dataHasInk\(sdata\)\) uiBlank = 0; else uiBlank\+\+;/, 'a blank read is counted');
  assert.match(down, /checkSurface\(\)/, 'the blank count is acted on');
  assert.match(CORE, /for \(let i = 3; i < d\.length; i \+= 4\) if \(d\[i\] > 0\) n\+\+;/, 'ink means a non-transparent pixel');
  assert.match(CORE, /return \{ ink: n > 0, density: n \/ 256 \};/, 'density is what separates the world layer from the UI layer');
});

test('a seat hold only probes casts once a minute, and clearing it does not fire on the first frame', () => {
  // Paused on seat the core is deliberately alive to watch for the prompt. An unthrottled retry
  // would cast, the prompt would vanish, and only the prompt can lift the hold: 69 retries and a
  // line out is the measured deadlock that guard fixed. But a hold that never retries deadlocks
  // too when a line is already out (60 minutes, 2026-11-20), so the hold now probes once a minute
  // with the game's own keybind: ignored when there is nothing to cast, and a reel if there is.
  assert.ok(LOOP_SRC.includes('const seatProbe = !!(F.castHold && F.opts.seatHoldRetryMs'), 'the seat hold has its own retry interval');
  assert.ok(LOOP_SRC.includes('seatProbe) && F.opts.castRetryMs'), 'the seat probe gates a retry');
  assert.match(CORE, /seatHoldRetryMs: \d+/);
  assert.match(LOOP_SRC, /L\('cast retry', \{ consumed, tries, seatHold: !!F\.castHold \}\)/);
  const api = CORE.slice(CORE.indexOf('F.holdCasts = function'), CORE.indexOf('F.resetStats = function'));
  assert.match(api, /F\.castHold = !!on/);
  assert.match(api, /F\.castHoldAt = F\.castHold \? now\(\) : 0/, 'the probe waits a full interval after the hold is applied');
  assert.match(api, /if \(!F\.castHold\) F\.lastCastTry = now\(\)/, 'clearing must restart the retry timer');
  // start and stop both clear it, so a later run cannot inherit a stale hold
  const start = CORE.slice(CORE.indexOf('F.start = function'), CORE.indexOf('F.stop = function'));
  assert.match(start, /F\.castHold = false;/, 'start resets the hold');
  const stop = CORE.slice(CORE.indexOf('F.stop = function'), CORE.indexOf('F.pause = function'));
  assert.match(stop, /F\.castHold = false;/, 'stop resets the hold');
});

// Fishing in this game is seat-based: the cast prompt is emitted only by the sit-down path
// (isRaycastHittingWater -> showCastButton) and by the post-fish result. A walk stands the character
// up, i.e. it destroys the only thing that produces the prompt - measured live 2026-10-28 it walked
// the character behind a building instead of recovering anything.

test('no movement key is ever synthesised - sitting is what makes a cast possible', () => {
  assert.doesNotMatch(CORE, /walkNudge\(/);
  assert.doesNotMatch(CORE, /function clearWalk/);
  assert.doesNotMatch(CORE, /\.walk\b/);
  assert.doesNotMatch(CORE, /walkHoldMs/);
});

test('a missing cast prompt is named, not clicked at forever', () => {
  assert.match(CORE, /seatWatchdogMs: \d+/);
  assert.match(LOOP_SRC, /L\('needs a seat'/);
  assert.match(LOOP_SRC, /F\.needsSeat = true;/);
  // the flag has to clear again once a prompt or a dial proves the character is seated
  assert.match(LOOP_SRC, /F\.needsSeat = false;[^\n]*the character is seated/);
  assert.match(LOOP_SRC, /F\.needsSeat = false;[^\n]*the cast took/);
  // ...and a parsed catch is proof too: without this the flag outlives the fish it interrupted
  assert.match(CORE, /F\.needsSeat = false;[^\n]*a parsed catch: the character is seated/);
  const status = CORE.slice(CORE.indexOf('F.status = function'), CORE.indexOf('F.status = function') + 1600);
  assert.match(status, /needsSeat:/);
});

test('the ladder counts cast attempts, not frames', () => {
  // Counting frames ran the rung to 4567 in one second and left the bot walking instead of clicking.
  const btn = LOOP_SRC.indexOf('// 1. a bubble');
  const branch = LOOP_SRC.slice(btn, btn + 4000);
  const gate = branch.indexOf('if (t - F.lastPress > F.opts.bubbleDebounceMs) {');
  assert.ok(gate > 0, 'the debounce gate is missing');
  const rung = branch.indexOf('const rung = (F.bubbleMiss = (F.bubbleMiss || 0) + 1);');
  assert.ok(rung > gate, 'the rung must only advance once per cast attempt (inside the debounce gate)');
});

// The whole-surface scan runs ~3x/s over ~108k downscaled pixels. `spx()` built a 4-element array
// per pixel and the flood fill built another per visited pixel - the same allocation pattern that
// dropped the page to 27.6 fps in bubbleInBox, reintroduced in the one loop nobody rewrote.
const SCAN = VISION;

test('floodComponents finds 4-connected blobs and honours minPx', () => {
  const w = 8, h = 6;
  const d = new Uint8ClampedArray(w * h * 4);
  const put = (x, y) => { d[(y * w + x) * 4 + 3] = 255; };
  [[1, 1], [2, 1], [1, 2], [6, 0], [7, 0], [0, 5]].forEach(([x, y]) => put(x, y));
  const seen = new Uint8Array(w * h);
  const out = SCAN.floodComponents(w, h, d, (buf, i) => buf[i + 3] > 120, 2, seen);
  assert.equal(out.length, 2, 'the lone edge pixel is below minPx');
  const byCount = out.slice().sort((a, b) => b.count - a.count);
  assert.deepEqual(byCount[0], { x0: 1, y0: 1, x1: 2, y1: 2, count: 3 });
  assert.deepEqual(byCount[1], { x0: 6, y0: 0, x1: 7, y1: 0, count: 2 }, 'a blob on the top edge is not clipped');
});

test('the connected-component pass allocates no per-pixel arrays', () => {
  const fnStart = VISION_SRC.indexOf('function floodComponents');
  const fn = VISION_SRC.slice(fnStart, VISION_SRC.indexOf('\n  }', fnStart) + 4);
  assert.ok(!/spx\(/.test(fn), 'spx() allocates an array per pixel');
  assert.ok(!/const near = \[/.test(fn), 'the neighbour array is back');
  assert.match(fn, /near4\[0\]/, 'the scratch neighbour array is missing');
  assert.ok(CORE.indexOf('function spx(') < 0 && VISION_SRC.indexOf('function spx(') < 0, 'spx() must be gone, not merely unused');
  const blobs = CORE.slice(CORE.indexOf('function blobs('), CORE.indexOf('function blobs(') + 400);
  assert.match(blobs, /floodComponents\(sw, sh, sdata, match, minPx, seenBuf\)/, 'blobs must pass the shared snapshot and scratch');
});

// The prompt box was measured on a 1620x1031 surface. As a fixed rectangle it only fits that size:
// at 1100x700 the bubble centre lands at (550, 243), left of the old x=690, so the cheap boxed scan
// saw nothing and every prompt paid a whole-surface pass instead.
const BOX = VISION;

test('the prompt box at the measured size is exactly the measured rectangle', () => {
  assert.deepEqual(BOX.promptBox(1620, 1031), { x: 690, y: 215, w: 360, h: 210 });
  assert.deepEqual(BOX.promptBox(), { x: 690, y: 215, w: 360, h: 210 }, 'no canvas means the reference surface');
  assert.equal(BOX.BUBBLE_BOX_REF.cw, 1620);
});

test('the prompt box follows a smaller live surface and still holds the bubble', () => {
  const box = BOX.promptBox(1100, 700);
  const bx = 810 * 1100 / 1620, by = 358 * 700 / 1031;   // where the bubble centre lands
  assert.ok(box.x <= bx && bx <= box.x + box.w, 'the box misses the bubble horizontally');
  assert.ok(box.y <= by && by <= box.y + box.h, 'the box misses the bubble vertically');
  assert.ok(box.w < 360 && box.h < 210, 'a smaller window must not read a bigger box');
  assert.ok(box.w >= 260 && box.h >= 150, 'the bubble itself does not shrink with the window');
});

test('the prompt box contains the prompt measured live at 1117x785', () => {
  // Field run 2026-10-29: the CAST! bubble was detected at (558,234). The fixed 1620x1031 box
  // (690..1050) could never contain it, so all 11 prompts came from the whole-surface fallback.
  const box = BOX.promptBox(1117, 785);
  assert.ok(box.x <= 558 && 558 <= box.x + box.w, 'the live prompt is left of the box again');
  assert.ok(box.y <= 234 && 234 <= box.y + box.h, 'the live prompt is above the box again');
  assert.ok(box.w * box.h < 1117 * 785 / 4, 'the boxed scan must stay much cheaper than the whole surface');
});

test('the prompt box never leaves the surface', () => {
  for (const [w, h] of [[1680, 1031], [1100, 700], [640, 400], [320, 200], [200, 120]]) {
    const b = BOX.promptBox(w, h);
    assert.ok(b.x >= 0 && b.y >= 0, 'negative origin at ' + w + 'x' + h);
    assert.ok(b.x + b.w <= w, 'overflows width at ' + w + 'x' + h);
    assert.ok(b.y + b.h <= h, 'overflows height at ' + w + 'x' + h);
    assert.ok(b.w > 0 && b.h > 0);
  }
});

test('both prompt scans size their box from the live canvas, not a literal', () => {
  assert.doesNotMatch(CORE, /BOX_BUBBLE\b/);
  for (const start of ['function bubbleInBox()', 'function bubbleGate()']) {
    const fn = fnBody(start);
    assert.match(fn, /promptBox\(c && c\.w, c && c\.h\)/, start + ' must size its box from the CSS surface');
    assert.match(fn, /readUI\(box\.x|box\.x \/ SDOWN/, start + ' must use the computed box');
  }
});

// Zen/Gecko pays much more for a canvas readback than Chromium does. The tuning has to follow a
// measurement from the machine that hurts, so the probe reports frame gaps and per-detector cost
// instead of us guessing at throttles.

test('the perf probe reports frame gaps and per-detector cost', () => {
  assert.match(CORE, /F\.perf = function \(\)/);
  assert.match(CORE, /perf\.gaps\.push\(frameAt - perf\.last\)/);
  assert.match(CORE, /Object\.keys\(PERF_KEYS\)/);
  for (const name of ['findBubble', 'findCatch', 'lockDial', 'sample']) {
    assert.ok(CORE.includes(name + ':'), name + ' is instrumented');
  }
  assert.match(CORE, /perf\.gaps\.length > 600/, 'the gap buffer is bounded');
  assert.match(CORE, /perfRates\(calls, totals, uptime\)/, 'the probe reports rates, not just totals');
  assert.match(CORE, /uptimeMs: Math\.round\(uptime\)/, 'the report is normalised by how long it ran');
  assert.match(CORE, /perf\.stoppedAt = now\(\)/, 'the window freezes at stop, so a report read afterwards is not diluted');
});

// Measured live 2026-11-02 in BrowserOS neo: 121 getImageData calls in 5 s allocated 40.4 MB, the
// heap climbed ~12 MB/s, and major collections froze the page for ~250 ms roughly once a second.
// readPixels writes into memory the bot owns, so a steady session allocates nothing; the 2D copy
// stays only for a surface with no WebGL context. These guards keep that shape.
const READ = VISION;

test('flipRows reverses readPixels rows in place', () => {
  const w = 3, h = 4;
  const d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (let c = 0; c < 4; c++) d[(y * w + x) * 4 + c] = y * 10 + x + c;
    }
  }
  const row = new Uint8Array(w * 4);
  assert.strictEqual(READ.flipRows(d, w, h, row), d, 'the flip must return the same buffer, not a copy');
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (let c = 0; c < 4; c++) {
        assert.strictEqual(d[(y * w + x) * 4 + c], (h - 1 - y) * 10 + x + c, 'row ' + y + ' was not reversed');
      }
    }
  }
});

test('the GL read addresses the rect from the framebuffer bottom', () => {
  assert.equal(READ.glRowY(1031, 215, 210), 606);
  assert.equal(READ.glRowY(1031, 0, 1031), 0);
});

test('the full-resolution read reuses one WebGL buffer instead of allocating per read', () => {
  const fn = slice('function readUIgl(', 'function readUI(');
  assert.match(fn, /gl\.readPixels\(/, 'the renderer buffer must be read with readPixels');
  assert.match(fn, /if \(!glBuf \|\| glBuf\.length < n\) \{/, 'the buffer may only grow');
  assert.match(fn, /glBuf = new Uint8Array\(n\);/, 'a read must not allocate a second copy');
  assert.ok(!/getImageData/.test(fn), 'the GL path must not fall back to an allocating 2D read');
  assert.match(fn, /return \{ d, w, h, x, y \};/, 'the pooled buffer is handed back directly');
  assert.match(fn, /d\.fill\(0, 0, n\)/, 'a failed read must not replay the previous frame');
});

test('a WebGL read is flipped top-down and a failure falls back to the 2D path', () => {
  const fn = slice('function readUIgl(', 'function readUI(');
  assert.match(fn, /glRowY\(bh, y, h\)/, 'the read must use the framebuffer-bottom row');
  assert.match(fn, /flipRows\(d, w, h, glRow\)/, 'the rows must be reversed for the top-down detectors');
  assert.match(fn, /if \(!ok\) return null;/, 'a failed read must let the 2D path answer');
  const flipStart = VISION_SRC.indexOf('function flipRows(');
  const flip = VISION_SRC.slice(flipStart, VISION_SRC.indexOf('function glRowY('));
  assert.ok(!/new (Uint8Array|Array)\(/.test(flip), 'the row flip must not allocate');
  const ctx = slice('function webglFor(', 'function readUI2d(');
  assert.match(ctx, /readbackBegin\(glHealth, now\(\)\)/, 'the GL path must probe through the cooldown state');
  assert.match(ctx, /readbackFail\(glHealth, now\(\), glHealth\.ever \? 'no-context' : 'no-webgl'/, 'a missing context must use the transient or permanent reason');
  const read = slice('function readUIDevice(', 'const PX =');
  assert.match(read, /const gl = webglFor\(uiCanvas\)/, 'the device read must ask the surface for a context');
  assert.match(read, /readbackOk\(glHealth\)/, 'a successful GL read must mark the path healthy');
  assert.match(read, /readbackFail\(glHealth, now\(\), lost \? 'context-lost' : 'gl-read'\)/, 'a failed read must feed the transient state');
  assert.match(read, /if \(glHealth\.off\) \{/, 'only a cooled path may retire the context');
  assert.doesNotMatch(read, /glFails/, 'the permanent three-failure disable must be gone');
  assert.match(read, /return readUI2d\(x, y, w, h\);/, 'the 2D path must remain the fallback');
  const cssRead = CORE.slice(CORE.indexOf('function readUI('), CORE.indexOf('const PX ='));
  assert.match(cssRead, /return readUIDevice\(x, y, w, h\)/, 'dpr 1 keeps the exact old read path');
  assert.match(cssRead, /return readUIDetector2d\(x, y, w, h, c\.sx, c\.sy\)/, 'dpr > 1 reads at CSS size');
  assert.match(cssRead, /readbackOk\(scaledHealth\)/, 'a successful scaled read marks the scaled path healthy');
  assert.match(cssRead, /readbackFail\(scaledHealth, now\(\), 'gl-scaled'\)/, 'a failed scaled read is visible to health');
  assert.match(cssRead, /readbackFail\(scaledHealth, now\(\), 'no-blit', \{ permanent: true \}\)/, 'a WebGL1 fallback reports canvas2d, not gl');
  const blit = slice('function blitFboFor(', 'function readUIScaledGl(');
  assert.match(blit, /READ_FRAMEBUFFER_BINDING/, 'the blit must save the read binding');
  assert.match(blit, /DRAW_FRAMEBUFFER_BINDING/, 'the blit must save the draw binding');
  assert.match(blit, /bindFramebuffer\(gl\.READ_FRAMEBUFFER, prevRead\)/, 'the read binding is restored');
  const two = slice('function readUICopy(', 'function readUI2d(');
  assert.match(two, /uctx\.getImageData\(/, 'the fallback is the old 2D read');
  assert.match(cssRead, /readUIDetector2d\(x, y, w, h, c\.sx, c\.sy\)/, 'the CSS 2D fallback keeps the scale');
});

test('the perf report exposes the readback path and its allocation rate', () => {
  const report = slice('F.perf = function ()', '\n  };');
  assert.match(report, /readback: \{/, 'the report must expose the readback counters');
  assert.match(report, /allocMBPerSec:/, 'the garbage rate is the number the fix targets');
  assert.match(report, /bufferMB:/, 'the reused buffer size must be visible');
  assert.match(report, /health: \{/, 'the report must expose the cooldown health state');
  assert.match(report, /readbackStatus\(c && \(c\.sx !== 1 \|\| c\.sy !== 1\) \? scaledHealth : glHealth,/, 'the UI path health must report the path that actually serves the scale');
  assert.match(report, /readbackStatus\(sglHealth, healthAt,/, 'the snapshot path health must be reported');
  assert.match(report, /snapshotPhases: \{/, 'the snapshot phase timings must be visible');
  assert.match(report, /samples: perf\.snapPhaseN/, 'the phase samples must be the timed refreshes');
  assert.match(CORE, /perf\.snapDraw \+=/, 'the draw phase must be timed');
  assert.match(CORE, /perf\.snapUp \+=/, 'the GL upload phase must be timed');
  assert.match(CORE, /perf\.snapCmp \+=/, 'the pixel compare phase must be timed');
  assert.match(CORE, /perf\.readN\+\+; perf\.readGL\+\+;/, 'a GL read must be counted');
  assert.match(CORE, /perf\.readN\+\+; perf\.read2d\+\+;/, 'a 2D read must be counted');
});

test('the unreferenced ink helpers are gone and the white detector stays', () => {
  assert.ok(!CORE.includes('function hasInk('), 'hasInk had no callers');
  assert.ok(!/\bconst WHT = /.test(CORE), 'WHT had no callers');
  assert.match(CORE, /const WHT_S = \(d, i\) =>/, 'WHT_S is used by the white-mask detector');
  assert.match(CORE, /WHT_S\(sdata, i\)/, 'WHT_S still has its caller');
  assert.match(CORE, /function scanBand\(/, 'the band scan is the white detector');
});

test('findBubble tries the measured prompt band before the rotated fallback', () => {
  const fn = fnBody('F.findBubble = function ()');
  const band = fn.indexOf('bubbleBandFirst()');
  const fallback = fn.indexOf('bubbleAnywhere()');
  assert.ok(band > 0 && fallback > band, 'the cheap band scan runs before the rotating whole-layer fallback');
  const first = fnBody('function bubbleBandFirst()');
  assert.match(first, /promptBandBox\(\)/, 'the band comes from the measured prompt geometry');
  assert.match(first, /scanBand\(/, 'only the band is scanned');
  assert.match(first, /perf\.bubbleBandHits\+\+/, 'band hits are counted');
  assert.match(first, /perf\.bubbleBandMisses\+\+/, 'band misses are counted');
});

test('findBubble reports a reason for every non-throttled scan', () => {
  const fn = fnBody('F.findBubble = function ()');
  for (const reason of ['bubbleCastHits', 'bubbleReelHits', 'bubbleBoxHits', 'bubbleAltHits', 'bubbleAnywhereHits', 'bubbleMisses']) {
    assert.match(fn, new RegExp('perf\\.' + reason + '\\+\\+'), reason + ' is counted on its path');
  }
  const report = slice('F.perf = function ()', '\n  };');
  assert.match(report, /reasons: \{/, 'perf() exposes the reason breakdown');
  for (const key of ['cast', 'reel', 'box', 'band', 'alt', 'anywhere', 'miss']) {
    assert.match(report, new RegExp('\\b' + key + ': perf\\.bubble'), key + ' is in the reason report');
  }
  assert.match(CORE, /snapCache: 0, snapReal: 0/, 'the snapshot split is initialized before the first start');
  assert.match(CORE, /perf\.bubbleMisses = 0;/, 'a start resets the reason counters');
});

test('findBubble reason counters account for each returned path exactly once', () => {
  const fn = fnBody('F.findBubble = function ()') + '\n  };';
  function probe(overrides) {
    const perf = {
      bubbleFinds: 0, bubbleSnapCalls: 0, bubbleBandHits: 0, bubbleBandMisses: 0, bubbleRotations: 0,
      bubbleCastHits: 0, bubbleReelHits: 0, bubbleBoxHits: 0, bubbleAltHits: 0, bubbleAnywhereHits: 0, bubbleMisses: 0,
    };
    const F = { bubbleScanAt: 0, altAt: 0, geo: null };
    const stubs = Object.assign({ cast: null, reel: null, snapshot: true, gate: true, box: null, band: null, alt: null, anywhere: null }, overrides);
    const context = {
      F, perf, now: () => 2000,
      castPromptBubble: () => stubs.cast,
      reelPromptBubble: () => stubs.reel,
      snapshot: () => stubs.snapshot,
      bubbleGate: () => stubs.gate,
      bubbleInBox: () => stubs.box,
      bubbleBandFirst: () => { if (stubs.band) perf.bubbleBandHits++; return stubs.band; },
      probeOtherSurface: () => stubs.alt,
      bubbleAnywhere: () => stubs.anywhere,
    };
    vm.runInNewContext(fn, context);
    const result = F.findBubble();
    const sum = perf.bubbleCastHits + perf.bubbleReelHits + perf.bubbleBoxHits + perf.bubbleBandHits + perf.bubbleAltHits + perf.bubbleAnywhereHits + perf.bubbleMisses;
    assert.equal(sum, perf.bubbleFinds, 'the reasons must add up to the scans');
    return { result, perf };
  }

  const cases = [
    { name: 'cast', override: { cast: { via: 'cast-ui' } }, counter: 'bubbleCastHits', snap: 0 },
    { name: 'reel', override: { reel: { via: 'reel-ui' } }, counter: 'bubbleReelHits', snap: 0 },
    { name: 'box', override: { box: { via: 'box' } }, counter: 'bubbleBoxHits', snap: 1 },
    { name: 'band', override: { band: { via: 'band' } }, counter: 'bubbleBandHits', snap: 1 },
    { name: 'alt', override: { alt: { via: 'alt' } }, counter: 'bubbleAltHits', snap: 1 },
    { name: 'anywhere', override: { anywhere: { via: 'anywhere' } }, counter: 'bubbleAnywhereHits', snap: 1 },
    { name: 'miss', override: {}, counter: 'bubbleMisses', snap: 1, candidate: false },
    { name: 'no snapshot', override: { snapshot: false }, counter: 'bubbleMisses', snap: 0, candidate: false },
  ];
  for (const c of cases) {
    const { result, perf } = probe(c.override);
    assert.equal(!!result, c.candidate !== false, c.name + ' returns its candidate');
    assert.equal(perf[c.counter], 1, c.name + ' increments exactly one matching reason');
    assert.equal(perf.bubbleSnapCalls, c.snap, c.name + ' records whether the shared snapshot was reached');
  }
});

test('the shared FishingManager lookup is cached across the cast and reel prompt readers', () => {
  const fn = slice('function fishingManager(game)', 'function castPromptBubble()');
  let finds = 0;
  const manager = { name: 'FishingManager', destroyed: false };
  const next = { name: 'FishingManager', destroyed: false };
  const objs = [manager];
  const game = { gameObjects: objs };
  const F = {};
  const sandbox = { F, now: () => 1000 };
  vm.runInNewContext(fn + '\nthis.lookup = fishingManager;', sandbox);
  assert.equal(sandbox.lookup(game), manager);
  assert.equal(F.fishingMgr, manager, 'the manager is cached on F');
  objs.find = () => { finds++; return next; };
  assert.equal(sandbox.lookup(game), manager, 'a valid cached manager is reused');
  assert.equal(sandbox.lookup(game), manager);
  assert.equal(finds, 0, 'a valid cached manager does not repeat gameObjects.find');
  manager.destroyed = true;
  assert.equal(sandbox.lookup(game), next, 'a destroyed manager is re-resolved');
  assert.equal(finds, 1, 'one lookup after invalidation');
  assert.equal(F.fishingMgr, next);
  const cast = slice('function castPromptBubble()', 'function reelPromptBubble()');
  const reel = slice('function reelPromptBubble()', 'F.findBubble = function ()');
  assert.match(cast, /fishingManager\(game\)/, 'the cast reader uses the shared manager lookup');
  assert.match(reel, /fishingManager\(game\)/, 'the reel reader uses the shared manager lookup');
  assert.equal((CORE.match(/name === 'FishingManager'/g) || []).length, 1, 'the manager search exists once');
});

test('findBubble gates the expensive fallbacks when no prompt can be present', () => {
  const fn = fnBody('F.findBubble = function ()') + '\n  }';
  const order = [fn.indexOf('castPromptBubble()'), fn.indexOf('snapshot()'), fn.indexOf('bubbleGate()'),
    fn.indexOf('bubbleBandFirst()'), fn.indexOf('bubbleAnywhere()')];
  assert.ok(order.every((v) => v >= 0), 'all prompt paths are present');
  assert.deepEqual(order, order.slice().sort((a, b) => a - b), 'exact cast-ui runs first, then boxed/band on the snapshot, then anywhere');
  function probe(extra) {
    const calls = { alt: 0, anywhere: 0 };
    const perf = {
      bubbleFinds: 0, bubbleSnapCalls: 0, bubbleBandHits: 0, bubbleBandMisses: 0, bubbleRotations: 0,
      bubbleCastHits: 0, bubbleReelHits: 0, bubbleBoxHits: 0, bubbleAltHits: 0, bubbleAnywhereHits: 0,
      bubbleMisses: 0, bubbleFallbackGated: 0,
    };
    const F = Object.assign({ bubbleScanAt: 0, altAt: 0, geo: null }, extra || {});
    const context = {
      F, perf, now: () => 2000,
      castPromptBubble: () => null,
      reelPromptBubble: () => null,
      snapshot: () => true,
      bubbleGate: () => false,
      bubbleInBox: () => null,
      bubbleBandFirst: () => null,
      probeOtherSurface: () => { calls.alt++; return null; },
      bubbleAnywhere: () => { calls.anywhere++; return null; },
    };
    vm.runInNewContext(fn, context);
    return { result: F.findBubble(), perf, calls };
  }
  const gated = [
    ['locked dial', { geo: { cx: 100, cy: 100, R: 70 } }],
    ['gift box', { giftOpen: true }],
    ['pending catch card', { cardWait: { at: 1 } }],
    ['standing character', { needsSeat: true }],
  ];
  for (const [name, extra] of gated) {
    const out = probe(extra);
    assert.equal(out.result, null, name + ' still returns no prompt');
    assert.equal(out.calls.alt, 0, name + ' skips probeOtherSurface');
    assert.equal(out.calls.anywhere, 0, name + ' skips bubbleAnywhere');
    assert.equal(out.perf.bubbleMisses, 1, name + ' still accounts for the scan as a miss');
    assert.equal(out.perf.bubbleFallbackGated, 1, name + ' records the gated fallback');
  }
  const ready = probe({});
  assert.equal(ready.calls.alt, 1, 'a normal cast opportunity still probes the other surface');
  assert.equal(ready.calls.anywhere, 1, 'a normal cast opportunity still runs the rotated band');
  assert.equal(ready.perf.bubbleMisses, 1);
});

test('A3 findBubble boxed, band, and anywhere paths match frozen fixture verdicts', () => {
  const manifestPath = path.join(__dirname, 'fixtures', 'a4', 'manifest.json');
  assert.ok(fs.existsSync(manifestPath), 'missing A3 fixture manifest: ' + manifestPath);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const png = require('./fixtures/a4/png.js');
  const vision = fs.readFileSync(path.join(__dirname, '..', 'src', 'vision.js'), 'utf8');
  for (const name of ['prompt-pre', 'prompt-post', 'dial-pre']) {
    assert.ok(manifest.frames && manifest.frames[name] && manifest.frames[name].file,
      'fixture manifest is missing frame ' + name);
  }
  function between(src, start, end) {
    const a = src.indexOf(start);
    const b = src.indexOf(end, a + start.length);
    assert.ok(a >= 0 && b > a, start + ' has stable boundaries');
    return src.slice(a, b);
  }
  const glyph = between(vision, 'var GLYPH_OPAQUE_MAX', 'function glyphMetrics') +
    between(vision, 'function glyphMetrics(', 'const WEIGHT');
  const promptConstants = between(vision, 'const BUBBLE_BOX_REF', 'function promptBox');
  const prompt = between(vision, 'function promptBox(', 'function seatPromptBox');
  const seat = between(vision, 'function seatPromptBox(', 'const near4');
  const inkMix = between(CORE, 'function inkMix(', 'let promptAt = 0;');
  const scanBand = between(CORE, 'function scanBand(', 'function promptBandBox()');
  const promptBandBox = between(CORE, 'function promptBandBox()', 'function bubbleBandFirst()');
  const bubbleBandFirst = between(CORE, 'function bubbleBandFirst()', 'function bubbleAnywhere()');
  const bubbleAnywhere = between(CORE, 'function bubbleAnywhere()', '/**\n   * Reading the UI layer');
  const bubbleInBox = between(CORE, 'function bubbleInBox()', 'function bubbleGate()');
  const bubbleGate = between(CORE, 'function bubbleGate()', '/* -------------------------------------------------- adaptive search');
  const findBubble = between(CORE, 'F.findBubble = function () {', 'const findBubbleRaw');
  function loadFrame(name) {
    const meta = manifest.frames[name];
    const file = path.join(__dirname, 'fixtures', 'a4', meta.file);
    assert.ok(fs.existsSync(file), 'missing fixture frame ' + name + ': ' + meta.file);
    const image = png.decode(fs.readFileSync(file));
    assert.equal(image.w, meta.w, name + ' width');
    assert.equal(image.h, meta.h, name + ' height');
    return { d: image.d, w: meta.w, h: meta.h };
  }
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
  // Quarter-scale snapshot built from the frozen live pixels. Headless PNG has no canvas drawImage;
  // sampling the centre 2x2 block of each 4x4 cell keeps the prompt's white core, matching the
  // smooth downscale the live canvas path relies on. The scanners and readUI stay real.
  function quarterSnapshot(frame) {
    const w = Math.max(1, Math.floor(frame.w / 4));
    const h = Math.max(1, Math.floor(frame.h / 4));
    const d = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let r = 0, g = 0, b = 0, a = 0;
        for (let yy = 1; yy <= 2; yy++) {
          for (let xx = 1; xx <= 2; xx++) {
            const i = ((y * 4 + yy) * frame.w + (x * 4 + xx)) * 4;
            r += frame.d[i]; g += frame.d[i + 1]; b += frame.d[i + 2]; a += frame.d[i + 3];
          }
        }
        const o = (y * w + x) * 4;
        d[o] = r / 4; d[o + 1] = g / 4; d[o + 2] = b / 4; d[o + 3] = a / 4;
      }
    }
    return { d, w, h };
  }
  function makeApi(frame, options) {
    const opts = options || {};
    const snap = quarterSnapshot(frame);
    const code = [
      glyph, promptConstants, prompt, seat,
      'const SDOWN = 4;',
      'var sdata = __snap.d; var sw = __snap.w, sh = __snap.h;',
      'const WHT_S = (d, i) => d[i + 3] > 120 && d[i] >= 225 && d[i + 1] >= 225 && d[i + 2] >= 225;',
      inkMix, scanBand, promptBandBox, bubbleBandFirst, bubbleAnywhere, bubbleInBox, bubbleGate,
      'let promptAt = 0; let bandCols = null;',
      'function uiCssSize() { return __size; }',
      'function readUI(x, y, w, h) { return __read(x, y, w, h); }',
      'const perf = { bubbleFinds: 0, bubbleSnapCalls: 0, bubbleBandHits: 0, bubbleBandMisses: 0, bubbleRotations: 0, bubbleBoxHits: 0, bubbleAltHits: 0, bubbleAnywhereHits: 0, bubbleMisses: 0, bubbleCastHits: 0, bubbleReelHits: 0, bubbleFallbackGated: 0 };',
      'function now() { return __now; }',
      'function snapshot() { return true; }',
      'function castPromptBubble() { return null; }',
      'function reelPromptBubble() { return null; }',
      'function probeOtherSurface() { __altCalls++; return null; }',
      'function L() {}',
      'const F = { lastGeo: null, bubbleScanAt: 0, altAt: 0, lastBubble: __lastBubble, bubbleRot: __rot, geo: null, giftOpen: false, cardWait: null, needsSeat: false };',
      findBubble,
      'this.api = { findBubble: F.findBubble, band: bubbleBandFirst, anywhere: bubbleAnywhere, perf, altCalls: function () { return __altCalls; } };',
    ].join('\n');
    const sandbox = {
      __snap: snap,
      __size: { w: frame.w, h: frame.h, sx: 1, sy: 1 },
      __read: (x, y, w, h) => crop(frame, x, y, w, h),
      __now: opts.now || 1000,
      __lastBubble: opts.lastBubble || null,
      __rot: opts.rot || 0,
      __altCalls: 0,
    };
    vm.runInNewContext(code, sandbox);
    return sandbox.api;
  }
  function selected(result, keys) {
    const out = {};
    for (const key of keys) out[key] = result[key];
    return out;
  }
  const pre = loadFrame('prompt-pre');
  const post = loadFrame('prompt-post');
  const live = loadFrame('dial-pre');

  // 1. Boxed path through the real dispatcher, gate, and bubbleInBox.
  const preApi = makeApi(pre);
  assert.equal(preApi.findBubble(), null, 'the frozen pre-prompt frame stays empty');
  assert.equal(preApi.perf.bubbleBoxHits, 0, 'the pre frame never reports a boxed prompt');
  const boxedApi = makeApi(post);
  const boxed = boxedApi.findBubble();
  assert.ok(boxed, 'the frozen prompt resolves through the boxed path');
  assert.deepEqual(selected(boxed, ['cx', 'cy', 'w', 'h', 'glyph', 'via']),
    { cx: 72, cy: 44, w: 111, h: 50, glyph: true, via: 'box' });
  assert.equal(boxedApi.perf.bubbleBoxHits, 1);
  assert.equal(boxedApi.perf.bubbleBandHits, 0);
  assert.equal(boxedApi.perf.bubbleAnywhereHits, 0);

  // 2. Band path: real scanBand/bubbleBandFirst on the frozen crops, plus the dispatcher route
  // on the full live frame where the fixed box and gate miss and the band finds the prompt.
  const bandPreApi = makeApi(pre);
  assert.equal(bandPreApi.band(), null, 'the frozen pre-prompt frame has no band hit');
  assert.equal(bandPreApi.perf.bubbleBandMisses, 1);
  const bandApi = makeApi(post);
  const banded = bandApi.band();
  assert.ok(banded, 'the frozen prompt resolves through the band path');
  assert.deepEqual(selected(banded, ['cx', 'cy', 'w', 'h', 'glyph']),
    { cx: 70, cy: 44, w: 108, h: 48, glyph: true });
  assert.equal(bandApi.perf.bubbleBandHits, 1);
  assert.ok(Math.abs(banded.cx - boxed.cx) <= 4 && Math.abs(banded.cy - boxed.cy) <= 4,
    'boxed and band find the same prompt centre within one quarter-scale cell');
  assert.ok(Math.abs(banded.w - boxed.w) <= 4 && Math.abs(banded.h - boxed.h) <= 4,
    'boxed and band agree on the prompt size within one quarter-scale cell');
  assert.equal(banded.glyph, boxed.glyph);
  const bandRouteApi = makeApi(live, { lastBubble: { cx: 562, cy: 409, w: 111, h: 50 } });
  const bandRoute = bandRouteApi.findBubble();
  assert.ok(bandRoute, 'the live frame band route finds the cast prompt');
  assert.equal(bandRouteApi.perf.bubbleBandHits, 1);
  assert.equal(bandRouteApi.perf.bubbleBoxHits, 0);
  assert.equal(bandRouteApi.perf.bubbleAnywhereHits, 0);
  assert.equal(bandRouteApi.perf.bubbleRotations, 0);
  assert.equal(bandRoute.cx, 562);
  assert.ok(Math.abs(bandRoute.cy - 409) <= 8, 'the band centre sits on the live prompt');

  // 3. Anywhere path through the real dispatcher on a real crop of the live cast-prompt frame.
  // The crop places the prompt in the second rotating third, outside the fixed box and default band.
  const anywhereFrame = crop(live, 0, 80, 1118, 360);
  assert.ok(anywhereFrame && anywhereFrame.w === 1118 && anywhereFrame.h === 360, 'live crop is in bounds');
  const missApi = makeApi(anywhereFrame);
  assert.equal(missApi.findBubble(), null, 'the other rotating third holds no prompt');
  assert.equal(missApi.perf.bubbleAnywhereHits, 0);
  assert.equal(missApi.perf.bubbleMisses, 1);
  const anywhereApi = makeApi(anywhereFrame, { rot: 2 });
  const anywhere = anywhereApi.findBubble();
  assert.ok(anywhere, 'the live prompt resolves through the anywhere path');
  assert.deepEqual(selected(anywhere, ['cx', 'cy', 'w', 'h', 'glyph', 'via']),
    { cx: 562, cy: 330, w: 108, h: 52, glyph: true, via: 'anywhere' });
  assert.equal(anywhereApi.perf.bubbleAnywhereHits, 1);
  assert.equal(anywhereApi.perf.bubbleBandHits, 0);
  assert.equal(anywhereApi.perf.bubbleBandMisses, 1);
  assert.equal(anywhereApi.perf.bubbleBoxHits, 0);
  assert.equal(anywhereApi.perf.bubbleRotations, 1);
  assert.equal(anywhereApi.perf.bubbleSnapCalls, 1);
  const boxedGlobal = { x: manifest.frames['prompt-post'].sourceRect.x + boxed.cx,
    y: manifest.frames['prompt-post'].sourceRect.y + boxed.cy };
  const anywhereGlobal = { x: anywhere.cx, y: 80 + anywhere.cy };
  assert.ok(Math.abs(anywhereGlobal.x - boxedGlobal.x) <= 2 &&
    Math.abs(anywhereGlobal.y - boxedGlobal.y) <= 2,
    'boxed and anywhere find the same live prompt centre');
  assert.ok(Math.abs(anywhere.w - boxed.w) <= 4 && Math.abs(anywhere.h - boxed.h) <= 4,
    'boxed and anywhere agree on the prompt size within one quarter-scale cell');
  assert.equal(anywhere.glyph, boxed.glyph);
});

test('A3 findBubble reuses a negative pixel scan for the idle window without hiding a cast prompt', () => {
  const fn = fnBody('F.findBubble = function ()') + '\n  }';
  let clock = 1000;
  let snapshots = 0, bands = 0, anywheres = 0;
  let cast = null;
  const perf = {
    bubbleFinds: 0, bubbleSnapCalls: 0, bubbleBandHits: 0, bubbleBandMisses: 0, bubbleRotations: 0,
    bubbleCastHits: 0, bubbleReelHits: 0, bubbleBoxHits: 0, bubbleAltHits: 0, bubbleAnywhereHits: 0,
    bubbleMisses: 0, bubbleFallbackGated: 0,
  };
  const F = { bubbleScanAt: 0, altAt: 0, geo: null, bubblePixelMissAt: 0, opts: { bubbleDeepIdleMs: 200 } };
  const context = {
    F, perf, now: () => clock,
    castPromptBubble: () => cast,
    reelPromptBubble: () => null,
    snapshot: () => { snapshots++; return true; },
    bubbleGate: () => false,
    bubbleInBox: () => null,
    bubbleBandFirst: () => { bands++; return null; },
    probeOtherSurface: () => null,
    bubbleAnywhere: () => { anywheres++; return null; },
  };
  vm.runInNewContext(fn, context);
  assert.equal(F.findBubble(), null, 'the first empty screen scans');
  assert.equal(snapshots, 1);
  assert.equal(bands, 1);
  assert.equal(anywheres, 1);
  assert.equal(perf.bubbleMisses, 1);
  clock = 1068;
  assert.equal(F.findBubble(), null, 'the next prompt call reuses the negative pixel answer');
  assert.equal(snapshots, 1, 'no second snapshot read inside the idle reuse window');
  assert.equal(bands, 1, 'the band scan is reused too');
  assert.equal(anywheres, 1, 'the rotated fallback is reused too');
  assert.equal(perf.bubbleFinds, 2, 'the reused call is still accounted as a scan');
  assert.equal(perf.bubbleMisses, 2);
  assert.equal(perf.bubblePixelReuse, 1, 'the negative pixel reuse is counted separately');
  clock = 1201;
  assert.equal(F.findBubble(), null, 'the window expires and the pixel paths run again');
  assert.equal(perf.bubblePixelReuse, 1, 'an expired reuse window performs real scans');
  clock = 1205;
  assert.equal(F.findBubble(), null, 'a call inside the 40 ms throttle returns without scanning');
  assert.equal(perf.bubbleThrottleExits, 1, 'the throttle exit is counted');
  assert.equal(perf.bubbleFinds, 3, 'the throttled call is not a scan');
  assert.equal(snapshots, 2);
  assert.equal(bands, 2);
  assert.equal(anywheres, 2);
  cast = { via: 'cast-ui', cx: 100, cy: 100 };
  clock = 1300;
  const found = F.findBubble();
  assert.equal(found && found.via, 'cast-ui', 'the exact cast UI check runs even inside the pixel reuse window');
  assert.equal(snapshots, 2, 'a cast UI hit spends no pixel readback');
  assert.equal(perf.bubbleCastHits, 1);
});

test('diagnostic CSS size reads reuse the detector cache without forcing a layout each paint', () => {
  const start = CORE.indexOf('function uiCssSizeForReport() {');
  assert.ok(start > 0, 'uiCssSizeForReport exists');
  const end = CORE.indexOf('\n  }', start) + 4;
  let clock = 2000, reads = 0;
  const sandbox = {
    uiCssCache: { w: 1170, h: 874, sx: 1, sy: 1 },
    uiCssCacheAt: 1000,
    now: () => clock,
    uiCssSize: () => { reads++; return { w: 800, h: 600, sx: 1, sy: 1 }; },
  };
  vm.runInNewContext(CORE.slice(start, end) + '\nthis.run = uiCssSizeForReport;', sandbox);
  assert.equal(sandbox.run().w, 1170, 'a cached detector size answers a report read');
  assert.equal(reads, 0, 'no layout-forcing uiCssSize call while the cache is fresh');
  clock = 2501;
  assert.equal(sandbox.run().w, 800, 'stale display cache refreshes');
  assert.equal(reads, 1);
});

test('the detector CSS size caches the canvas frame and invalidates it on every resize source', () => {
  const cacheStart = CORE.indexOf('let readFrame = null;');
  const cacheEnd = CORE.indexOf('\n  }', CORE.indexOf('function readUIFrame() {')) + 4;
  const cssStart = CORE.indexOf('function uiCssSize() {');
  const cssEnd = CORE.indexOf('\n  }', cssStart) + 4;
  assert.ok(cacheStart > 0 && cacheEnd > cacheStart && cssStart > 0 && cssEnd > cssStart, 'the frame cache and uiCssSize exist');
  assert.match(fnBody('function uiFrame()'), /getBoundingClientRect\(\)/, 'uiFrame() stays the live boundary read');
  const cssFn = CORE.slice(cssStart, cssEnd);
  assert.match(cssFn, /const f = readUIFrame\(\);/, 'uiCssSize uses the cached detector frame');
  assert.doesNotMatch(cssFn, /\buiFrame\(\)/, 'uiCssSize must not force a live rect read per readUI');

  let clock = 1000;
  const handlers = { win: {}, doc: {}, vv: {} };
  const observers = [];
  class FakeRO {
    constructor(cb) { this.cb = cb; this.observed = []; this.disconnects = 0; observers.push(this); }
    observe(el) { this.observed.push(el); }
    disconnect() { this.disconnects++; }
  }
  const win = {
    devicePixelRatio: 1,
    visualViewport: { addEventListener: (type, fn) => { handlers.vv[type] = fn; } },
    addEventListener: (type, fn) => { handlers.win[type] = fn; },
  };
  const doc = { addEventListener: (type, fn) => { handlers.doc[type] = fn; } };
  const sandbox = {
    window: win, document: doc, ResizeObserver: FakeRO,
    now: () => clock,
    dprForFrame: (f) => f.cw / f.w,
    detectorRead: (w, h) => ({ w: Math.round(w), h: Math.round(h) }),
    uiCanvas: null,
  };
  vm.runInNewContext(
    'let uiFrameCache = null, uiFrameCacheAt = -Infinity;\n' +
    CORE.slice(cacheStart, cacheEnd) + '\n' + cssFn +
    '\nthis.readUIFrame = readUIFrame; this.uiCssSize = uiCssSize; this.invalidateReadFrame = invalidateReadFrame;',
    sandbox
  );
  let rect = { left: 0, top: 0, width: 1170, height: 874 };
  let reads = 0;
  const canvas = { width: 1170, height: 874, isConnected: true, getBoundingClientRect: () => { reads++; return rect; } };
  sandbox.uiCanvas = canvas;

  assert.equal(sandbox.uiCssSize().w, 1170, 'the first detector read uses the live rect');
  assert.equal(reads, 1);
  for (let i = 0; i < 4; i++) sandbox.uiCssSize();
  assert.equal(reads, 1, 'repeated detector reads reuse the cached CSS frame');
  assert.equal(observers.length, 1, 'one ResizeObserver watches the canvas');
  assert.deepEqual(observers[0].observed, [canvas]);
  assert.equal(typeof handlers.win.resize, 'function', 'window resize invalidates');
  assert.equal(typeof handlers.doc.fullscreenchange, 'function', 'fullscreen change invalidates');
  assert.equal(typeof handlers.vv.resize, 'function', 'visual viewport resize invalidates');

  rect = { left: 0, top: 0, width: 1000, height: 700 };
  handlers.win.resize();
  assert.equal(sandbox.uiCssSize().w, 1000, 'a window resize refreshes the CSS frame');
  assert.equal(reads, 2);
  rect = { left: 0, top: 0, width: 1280, height: 720 };
  handlers.doc.fullscreenchange();
  assert.equal(sandbox.readUIFrame().w, 1280, 'a fullscreen change refreshes the CSS frame');
  assert.equal(reads, 3);
  rect = { left: 0, top: 0, width: 900, height: 600 };
  handlers.vv.resize();
  assert.equal(sandbox.readUIFrame().w, 900, 'a visual viewport resize refreshes the CSS frame');
  assert.equal(reads, 4);
  rect = { left: 0, top: 0, width: 800, height: 500 };
  observers[0].cb([]);
  const afterRo = sandbox.uiCssSize();
  assert.equal(reads, 5, 'a ResizeObserver notification refreshes the CSS frame');
  assert.equal(afterRo.w, 800);
  assert.equal(afterRo.sx, 1170 / 800, 'the backing-store ratio follows the new CSS box');

  canvas.width = 1600;
  assert.equal(sandbox.readUIFrame().cw, 1600, 'a backing-store change refreshes without an event');
  assert.equal(reads, 6);

  const canvas2 = { width: 900, height: 600, isConnected: true, getBoundingClientRect: () => { reads++; return { left: 0, top: 0, width: 900, height: 600 }; } };
  sandbox.uiCanvas = canvas2;
  assert.equal(sandbox.readUIFrame().w, 900, 'a canvas swap reads the new surface');
  assert.equal(reads, 7);
  assert.ok(observers[0].disconnects >= 1, 'the old canvas observation is dropped');
  assert.ok(observers[0].observed.includes(canvas2), 'the new canvas is observed');
  sandbox.readUIFrame();
  assert.equal(reads, 7, 'the swapped canvas is cached too');
  canvas2.isConnected = false;
  sandbox.readUIFrame();
  assert.equal(reads, 8, 'a disconnected canvas is never served from cache');
});

test('idle prompt scans back off, and only the idle path is throttled', () => {
  assert.match(CORE, /bubbleIdleMs: 50/);
  assert.match(CORE, /bubbleDeepIdleMs: 200/);
  assert.match(CORE, /bubbleDeepIdleAfterMs: 5000/);
  assert.match(CORE, /snapshot: \{ gl: perf\.snapGL, canvas2d: perf\.snap2d, cacheHits: perf\.snapCache, realReads: perf\.snapReal \}/);
  assert.match(LOOP_SRC, /if \(!F\.nextBubbleAt \|\| t >= F\.nextBubbleAt \|\| F\.pend \|\| F\.cardWait\)/, 'the dial and card paths are never throttled');
  assert.match(LOOP_SRC, /if \(b\) \{\s*F\.nextBubbleAt = 0;/, 'a visible prompt is read again on the next frame');
  const start = CORE.slice(CORE.indexOf('F.start = function'), CORE.indexOf('F.stop = function'));
  assert.match(start, /F\.nextBubbleAt = 0;/, 'a fresh start clears the old idle backoff');
});

test('Diagnostics and travel read the same player position through F.playerPos', () => {
  const start = CORE.indexOf('F.playerPos = function () {');
  const end = CORE.indexOf('/* ------------------------------------ return to the fishing spot', start);
  assert.ok(start > 0 && end > start, 'F.playerPos has stable sentinels');
  let game = {
    localPlayer: {
      currentPos: { x: 812.4, y: 1000 },
      currentSeatId: 'x440y336',
      animationState: 'sit_up',
    },
  };
  const sandbox = { F: {}, castGame: () => game, travelCameraLeft: () => 624, isFinite };
  vm.runInNewContext(CORE.slice(start, end) + '\nthis.api = F.playerPos;', sandbox);
  assert.deepEqual(sandbox.api(), {
    x: 812.4, y: 1000, seat: 'x440y336', anim: 'sit_up', cameraLeft: 624,
  }, 'both axes and the seat paint are returned');

  game = { localPlayer: { serverPos: { x: 736, y: null } } };
  assert.deepEqual(sandbox.api(), {
    x: 736, y: null, seat: null, anim: null, cameraLeft: 624,
  }, 'the server fallback keeps a readable axis');

  game = null;
  assert.equal(sandbox.api(), null, 'an unreadable game returns null');
  assert.match(CORE, /function travelObserve\(\) \{[\s\S]{0,1600}?const pp = F\.playerPos \? F\.playerPos\(\) : null;/,
    'travelObserve consumes the Diagnostics read instead of duplicating it');
});
