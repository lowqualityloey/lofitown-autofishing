'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

// Measured live 2026-10-28: an occluded window had its animation frames suspended while
// document.visibilityState still read "visible". The loop simply stopped, status() kept reporting
// running: true, and the session charged 10.7 minutes of budget for frames that never happened.
// Nothing inside a dead loop can notice that, so a one-second interval watches the tick clock.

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
  assert.match(fn, /document\.visibilityState !== 'visible'/, 'a hidden tab is not a stall: the game is frozen by design');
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
  assert.match(PANEL, /res = \{ x: 12, y: 84/, 'an overlapping panel beats a panel that will not open');
});

test('the panel says stalled instead of running', () => {
  assert.match(PANEL, /var stalled = !!\(status && status\.running && status\.stalled\);/);
  assert.match(PANEL, /ui\.chip\.textContent = stalled \? 'stalled' : \(chipMissing \? 'no result' : \(alarm \? doc\.verdict : phase\)\);/, 'the chip must not keep saying running, and a stuck catch says so');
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
  assert.match(CORE, /F\.faceSeat = function/);
  const face = CORE.slice(CORE.indexOf('F.faceSeat = function'), CORE.indexOf('F.closeChat = function'));
  assert.ok(face.length > 0, 'F.faceSeat has stable boundaries');
  assert.match(face, /var faceKey = 'ArrowUp';/, 'the key is the shoreline\'s own ArrowUp');
  assert.ok(!/travelSpot\(\)/.test(face), 'no spot lookup: the route-active guard above means none is armed here');
  assert.ok(!/faceTried/.test(face), 'one attempt counter, not two overlapping guards');
  assert.match(face, /if \(F\.faceTries\) return false;/, 'a seat gets one attempt');
  assert.match(CORE, /travelHold\(faceKey, 600\)/);
  assert.match(face, /F\.faceTries = 1;/, 'the one attempt is recorded as such');
  assert.ok(!/>= 3/.test(face), 'no try cap survives behind the one-attempt return');
  // Live 2026-12-07, fishing away from Vivid Swamp: the old blind ArrowUp loop walked the character
  // up the map, re-seating it dry each time. The game's raycast now decides, a seat gets one attempt
  // on the shoreline's ArrowUp, and an armed route owns the seat while it runs.
  assert.match(CORE, /function seatWater\(\)/, 'the seat decision can read the game raycast');
  assert.match(CORE, /if \(seatWater\(\) === true\) return false;/, 'a seat already on water is never stood up');
  assert.match(CORE, /if \(F\.travelActive && F\.travelActive\(\)\) return false;/, 'the route owns the seat while it runs');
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
