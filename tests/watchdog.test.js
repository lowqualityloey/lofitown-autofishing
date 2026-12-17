'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

// Measured live 2026-10-28: an occluded window had its animation frames suspended while
// document.visibilityState still read "visible". The loop simply stopped, status() kept reporting
// running: true, and the session charged 10.7 minutes of budget for frames that never happened.
// Nothing inside a dead loop can notice that, so a one-second interval watches the tick clock.

const { seatSandbox, SPOT } = require('./face-seat-harness');

const CORE = fs.readFileSync(path.join(__dirname, '..', 'autofish.js'), 'utf8');
const LOOP_SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'loop.js'), 'utf8');
const PANEL = fs.readFileSync(path.join(__dirname, '..', 'panel.js'), 'utf8');
const SESSION = fs.readFileSync(path.join(__dirname, '..', 'session.js'), 'utf8');

function slice(from, to) {
  const a = CORE.indexOf(from);
  assert.ok(a >= 0, from + ' is missing');
  const b = CORE.indexOf(to, a);
  assert.ok(b > a, to + ' is missing after ' + from);
  return CORE.slice(a, b);
}

test('the loop records every tick, so a silent stall can be told from a slow one', () => {
  const a = LOOP_SRC.indexOf('function stepFrame(');
  const b = LOOP_SRC.indexOf('if (!isVisible())', a);
  assert.ok(a >= 0 && b > a, 'stepFrame() header is missing');
  const step = LOOP_SRC.slice(a, b);
  assert.match(step, /F\.lastTickAt = t;/, 'step() must stamp the tick clock');
});

test('a missing frame is noticed, counted and logged once', () => {
  assert.match(CORE, /const STALL_MS = 2000;/, 'the stall threshold is missing');
  const fn = slice('function checkStall()', 'function step() {');
  assert.match(fn, /if \(!realVis && !pip\) return;/, 'a hidden tab is not a stall unless PiP keeps it alive');
  assert.match(fn, /PIP_MIN_FPS/, 'a hidden PiP tab has a low-fps guard');
  assert.match(fn, /age <= STALL_MS/);
  assert.match(fn, /F\.stalled = true;/);
  assert.match(fn, /F\.stats\.stalls = \(F\.stats\.stalls \|\| 0\) \+ 1;/, 'the stall is counted');
  // inside `if (!F.stalled)`, so a stall that lasts an hour is one line in the log, not 3600
  assert.match(fn, /if \(!F\.stalled\) \{[^}]*L\('loop stalled'/, 'the stall is logged once, when it starts');
});

test('the repair re-arms the frame and cannot start a second loop', () => {
  const fn = slice('function checkStall()', 'function step() {');
  assert.match(fn, /cancelAnimationFrame\(F\._raf\)/, 'a late frame must be dropped, or the loop doubles');
  assert.match(fn, /F\._raf = requestAnimationFrame\(loop\)/, 'the frame has to be re-armed');
});

test('the watchdog runs with the core and stops with it', () => {
  const start = slice('F.start = function (opts)', 'F.stop = function ()');
  assert.match(start, /F\._stallTimer = setInterval\(checkStall, 1000\)/);
  assert.match(start, /F\.lastTickAt = now\(\); F\.stalled = false;/);
  const stop = slice('F.stop = function ()', 'F.pause = function ()');
  assert.match(stop, /clearInterval\(F\._stallTimer\)/, 'a stopped core must not keep the watchdog alive');
  assert.match(stop, /F\.stalled = false;/);
});

test('status() exposes the stall, so anything outside the loop can see it', () => {
  const status = slice('F.status = function ()', 'accuracy: {');
  assert.match(status, /stalled: !!F\.stalled/);
  assert.match(status, /lastTickAgoMs:/);
});

test('a panel the owner opened is not collapsed again by the layout', () => {
  // Live 2026-11-02: collapsing to the pill and clicking it did nothing, because place() found no
  // gap that cleared the game's zones and called setCollapsed(true) inside the same call.
  assert.match(PANEL, /var userExpanded = false;/);
  assert.match(PANEL, /pill\.addEventListener\('click', function \(\) \{ userExpanded = true;/);
  assert.match(PANEL, /if \(!userExpanded\) \{ setCollapsed\(true\); return; \}/);
  assert.match(PANEL, /res = \{\s*x: 12,\s*y: Math\.max\(12, Math\.min\(84, window\.innerHeight - size\.h - 12\)\)/, 'an overlapping panel beats a panel that will not open, while still fitting the viewport');
});

test('the panel says stalled instead of running', () => {
  assert.match(PANEL, /var stalled = !!\(status && status\.running && status\.stalled\);/);
  assert.match(PANEL, /ui\.chip\.textContent = \(stalled \? 'stalled' : \(chipMissing \? 'no result' : \(alarm \? doc\.verdict : phase\)\)\) \+ stopCode;/, 'the chip must not keep saying running, and a stuck catch says so');
  assert.match(PANEL, /doc\.severity === 'high'/, 'a high-severity verdict takes the chip');
  assert.match(PANEL, /'dot ' \+ \(stalled \? 'stalled' : phase\)/);
  assert.match(PANEL, /var stallNote = stalled \? 'loop stalled/, 'the red line names the stall');
  assert.match(PANEL, /if \(stallNote\) ui\.banner\.className = 'banner stall'/);
  assert.match(PANEL, /\.banner\.stall\{color:#ffb3b3/, 'the stall line is red');
  assert.match(PANEL, /host\.dataset\.stalled = '1'/, 'the state is observable from outside the shadow root');
});

test('a seated character facing away is turned toward the shoreline instead of casting forever', () => {
  // Live 2026-12-05: the portable seat can be clicked while facing right. seatState() is true
  // (sit_right), but isRaycastHittingWater is false and CAST! never appears, so the 45 s
  // watchdog called it seated and the core kept pressing Space. The core now stands it with a
  // 600 ms ArrowUp and sits again; a seat gets one attempt.
  assert.match(LOOP_SRC, /F\.faceHoldUntil/);
  assert.match(LOOP_SRC, /const face = F\.faceSeat;/);
  assert.match(LOOP_SRC, /promptGap > \(F\.opts\.faceAfterMs \|\| 5000\)/);
  assert.match(LOOP_SRC, /F\.faceTries = 0; F\.faceTried = \[\];/, 'a prompt resets the count and the tried directions');
  assert.match(CORE, /F\.faceSeat = function/);
  const face = CORE.slice(CORE.indexOf('F.faceSeat = function'), CORE.indexOf('F.closeChat = function'));
  assert.ok(face.length > 0, 'F.faceSeat has stable boundaries');
  // Live 2026-12-07, fishing away from Vivid Swamp: the blind ArrowUp walked the character up the
  // map and re-seated it dry each time. The raycast and the prompt now decide, the key is chosen
  // from the route or a direction ladder, and the re-seat is read back before anything repeats.
  assert.match(CORE, /function seatWater\(\)/, 'the seat decision can read the game raycast');
  assert.match(face, /if \(seatWater\(\) === true\) return false;/, 'a seat already on water is never stood up');
  assert.match(face, /if \(facePrompt\(\) === true\) return false;/, 'a CAST prompt on screen is a working seat');
  assert.match(face, /if \(F\.travelActive && F\.travelActive\(\)\) return false;/, 'the route owns the seat while it runs');
  assert.match(face, /var faceKey = faceDirection\(\);/, 'the key is chosen, not hard-coded');
  assert.ok(!/var faceKey = 'ArrowUp'/.test(face), 'no blind ArrowUp survives');
  assert.match(face, /F\.faceTried = \(F\.faceTried \|\| \[\]\)\.concat\(faceKey\);/, 'the direction is recorded so it cannot repeat');
  assert.ok(!/>= 3/.test(face), 'no try cap survives behind the attempt budget');
  assert.match(CORE, /function faceVerify\(\)/, 'the re-seat is read back');
  assert.match(CORE, /L\('needs a seat', \{ why: 're-seat exhausted'/, 'a dry pair ends in the named seat pause');
});

// The four rules the 2026-12-07 misfire added, driven through the real function rather than matched
// in its source: water or a prompt means no movement, one attempt is verified, a dry seat never
// repeats a direction, and a finished route steers nothing.
test('re-seat rule: water under the seat means no movement at all', () => {
  const s = seatSandbox({ water: true, facing: 'sit_right' });
  assert.equal(s.faceSeat(10000), false);
  assert.equal(s.holds.length, 0, 'nothing is held and the character is not stood up');
  assert.equal(s.timers.length, 0, 'nothing is scheduled');
});

test('re-seat rule: a dry seat gets exactly one directional attempt, then a read-back', () => {
  const s = seatSandbox({ water: [false, true], facing: 'sit_right' });
  assert.equal(s.faceSeat(10000), true);
  assert.equal(s.holds.length, 1, 'one direction per attempt');
  assert.equal(s.holds[0].ms, 600);
  s.advance(800);
  assert.equal(s.clicks.length, 1, 'the seat is re-clicked');
  s.advance(900);
  assert.ok(s.logs.some((l) => l.msg === 'face shore ok'), 'the same frame is read back');
  assert.equal(s.F.faceTries, 0, 'a recovered seat resets the budget');
});

test('re-seat rule: still dry never repeats the key and ends in the named seat pause', () => {
  const s = seatSandbox({ water: [false, false, false, false], facing: 'sit_right' });
  s.faceSeat(10000);
  s.advance(800); s.advance(900);
  s.faceSeat(20000);
  assert.notEqual(s.holds[1].key, s.holds[0].key, 'the second attempt is a different direction');
  s.advance(800); s.advance(900);
  assert.equal(s.F.needsSeat, true, 'the chair is handed to the seat pause');
  assert.ok(s.logs.some((l) => l.msg === 'needs a seat' && l.extra.why === 're-seat exhausted'));
  assert.equal(s.faceSeat(600000), false, 'no third walk, ever');
  assert.equal(s.holds.length, 2);
});

test('re-seat rule: a finished route supplies no face key and no seat label', () => {
  const s = seatSandbox({
    water: [false, true], facing: 'sit_right',
    travel: { spot: SPOT.id, state: { step: 'done' } },
    spotOf: () => Object.assign({}, SPOT, { faceKey: 'ArrowRight', seatLabel: 'Stale seat' }),
  });
  assert.equal(s.faceSeat(10000), true);
  assert.deepEqual(s.holds, [{ key: 'ArrowUp', ms: 600 }], 'the ladder decides, not the finished spot');
  s.advance(800);
  assert.equal(s.clicks[0].label, 'Sit in a portable seat', 'the seat is named by the page, not the finished route');
});

test('a stalled tick does not charge the session clock', () => {
  assert.match(PANEL, /stalled: !!\(status && \(!status\.running \|\| status\.stalled\)\)/, 'the tick fact carries the stall - and a stopped core is no fishing time either');
  // the tick branch is the LAST credit (stopSession() credits once too, before it)
  const credit = SESSION.lastIndexOf('credit(s, s.lastTickAt, at);');
  const stall = SESSION.indexOf('if (fact.stalled === true) {');
  assert.ok(stall > 0, 'the reducer has no stall branch');
  assert.ok(stall < credit, 'the stall branch must come before the time credit');
  assert.match(SESSION, /s\.lastTickAt = at;\s+\/\/ no credit: no frames, no fishing time/);
});
