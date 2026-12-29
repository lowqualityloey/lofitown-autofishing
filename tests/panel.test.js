'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Session = require('../session.js');

// panel.js mounts itself and needs a DOM, so these are source-level guards on the interactions that
// cannot be exercised in node. They exist because a dead-looking-alive button shipped once: the drag
// handler on .head captured the pointer, the browser then computed the click against the host, and
// the collapse button inside the head never fired.
const src = fs.readFileSync(path.join(__dirname, '..', 'panel.js'), 'utf8');

test('the panel head names the build, so a stale tab is visible at a glance', () => {
  // The Neo tab ran a build from before perf() with no way to tell from the panel. The label is
  // derived from __fish.version (stamped by build-userscript.js), never a hand-typed constant.
  assert.ok(src.includes('function versionLabel()'), 'the label is derived, not hard-coded');
  assert.match(src, /head\.append\(dot, title, ver, chip, min\)/, 'the label sits in the head');
  assert.ok(src.includes("v === 'dev' ? 'dev' : 'v' + v"), 'an unbundled copy says dev, not vdev');
  assert.ok(src.includes("ver.title = 'build '"), 'hovering explains what it is');
});

test('the collapse button is wired, and the pill brings the panel back', () => {
  assert.match(src, /min\.addEventListener\('click', function \(\) \{ userExpanded = false; setCollapsed\(true\); \}\)/);
  assert.match(src, /pill\.addEventListener\('click', function \(\) \{ userExpanded = true; setCollapsed\(false\); \}\)/);
});

test('dragging never steals a click from an interactive child inside the head', () => {
  const startDrag = src.slice(src.indexOf('function startDrag(e)'), src.indexOf('function onDrag(e)'));
  const guard = "closest('button,a,input,select,textarea,[role=\"button\"]')";
  assert.ok(startDrag.indexOf(guard) > 0, 'startDrag must ignore every interactive child');
  // the guard has to run before the capture, or the capture retargets the pointerup anyway
  const captureAt = startDrag.indexOf('host.setPointerCapture(e.pointerId)');
  assert.ok(captureAt > 0, 'startDrag still captures the pointer for real drags');
  assert.ok(
    startDrag.indexOf(guard) < captureAt,
    'the interactive-child guard must come before setPointerCapture'
  );
});

test('the panel keeps a clear position instead of snapping back when a card clears', () => {
  assert.match(src, /var placed = false;/, 'the panel needs a first-placement flag');
  const place = src.slice(src.indexOf('function place()'), src.indexOf('function restorePosition()'));
  assert.match(place, /if \(placed\) \{/, 'the current position is considered');
  assert.match(place, /L\.intersects\(/, 'a position is kept only when it clears the game');
  assert.match(place, /placed = true;/, 'a successful placement is remembered');
});

test('collapsing actually hides the card and shows the 48px pill', () => {
  assert.match(src, /\.hide\{display:none\}/);
  assert.match(src, /\.pill\{width:48px;height:48px/);
  const setCollapsed = src.slice(src.indexOf('function setCollapsed(next)'), src.indexOf('function startDrag(e)'));
  assert.match(setCollapsed, /ui\.card\.classList\.toggle\('hide', collapsed\)/);
  assert.match(setCollapsed, /ui\.pill\.classList\.toggle\('hide', !collapsed\)/);
  // the choice has to survive a reload
  assert.match(setCollapsed, /pos\.collapsed = collapsed/);
});
test('the panel never assumes a local server it was not served from', () => {
  assert.ok(src.includes("var DEFAULT_CAPTURE_BASE = 'http://127.0.0.1:8731';"), 'the optional prompt prefills the default address');
  assert.ok(!/captureBase\s*=\s*DEFAULT_CAPTURE_BASE/.test(src), 'the default is never armed without a probe and confirmation');
  const post = src.slice(src.indexOf('function postSessionRow'), src.indexOf('function captureDiag'));
  assert.match(post, /var server = BASE \|\| captureServer\(\);/, 'a served panel uses its origin; an inlined one uses the capture address');
  assert.match(post, /if \(!server\) return;/, 'no fetch without an address');
  assert.ok(post.includes("server + '/session'"), 'the row goes to the same fishserve the sampler uses');
  assert.ok(!/if \(!BASE\) return;/.test(post), 'an inlined panel no longer stays silent');
  assert.ok(!/http:\/\/127\.0\.0\.1:/.test(post), 'and it still never guesses a port');
  assert.match(src, /function syncBudget\(\)/, 'the finished session counts in the local budget');
  assert.match(src, /if \(!BASE\) return;/, 'diagnosis uploads must not run without a server');
});

test('the daily cap survives a reload and a second session in the same page', () => {
  const load = src.slice(src.indexOf('async function loadToday()'), src.indexOf('function postSessionRow'));
  // An inlined userscript has no BASE, so it reads back from the same capture address it posts to;
  // returning on !BASE made the panel write rows it could never read (live 2026-11-21: the panel
  // showed 5.4 minutes today while its own fishserve held 115 for the same profile and day).
  assert.match(load, /var origin = BASE \|\| captureServer\(\);/, 'the read-back uses the address the rows were posted to');
  assert.match(load, /if \(!origin\) return;/, 'the server is optional, the local budget is not');
  assert.ok(!/if \(!BASE\) return;/.test(load), 'an inlined install no longer skips its own rows');
  assert.ok(load.includes("origin + '/sessions?day='"), 'the day is asked for by profile, from that origin');
  const start = src.slice(src.indexOf('startCore: function'), src.indexOf('stopCore:'));
  assert.match(start, /baseTodayMs = loadBudget\(\)\.ms/, 'a new session must re-read the day');
  assert.match(src, /var BUDGET_KEY = 'autofish:budget:v1'/);
});

test('a reload row carries the interrupted session it ended', () => {
  // Live 2026-11-21: both reload rows in sessions.csv read `catches 0`, because the heartbeat never
  // recorded the count and checkInterrupted posted a literal 0. The morning report reads those rows
  // to bound a night, so a session that caught fish was recorded as having caught none.
  const hb = src.slice(src.indexOf('function liveHeartbeat()'), src.indexOf('function checkInterrupted'));
  assert.match(hb, /catches: state\.catchCount/, 'the heartbeat records the session catch count');
  const fn = src.slice(src.indexOf('function checkInterrupted()'), src.indexOf('/* -------------------------------------------------------------- DOM'));
  assert.ok(fn.length > 0, 'checkInterrupted exists');
  assert.match(fn, /var catches = typeof live\.catches === 'number' \? live\.catches : 0;/, 'the row takes the recorded count');
  assert.match(fn, /postSessionRow\('reload', minutes, catches, startedAt\)/, 'the row is posted with that count');
  assert.ok(!/postSessionRow\('reload', minutes, 0\)/.test(fn), 'the hard-coded zero is gone');
});

test('a reload row is dated by the heartbeat, not by the moment it is posted', () => {
  // The same live rows: started_at 05:08:07.212Z, logged 05:08:07.856Z - a 110 minute session that
  // began 0.6 s before it was written. started_at came from state.startedAt, which mount has not set
  // when the interrupted row is posted, so || Date.now() faked every one of them.
  const fn = src.slice(src.indexOf('function postSessionRow'), src.indexOf('function captureDiag'));
  assert.match(fn, /function postSessionRow\(reason, minutes, catches, startedAt, note\)/, 'the caller owns the start time');
  assert.match(fn, /new Date\(startedAt \|\| state\.startedAt \|\| Date\.now\(\)\)\.toISOString\(\)/, 'a supplied start wins over the mount-time fallback');
  assert.ok(!/started_at: new Date\(state\.startedAt \|\| Date\.now\(\)\)/.test(fn), 'the faked start is gone from the body');
  const check = src.slice(src.indexOf('function checkInterrupted()'), src.indexOf('/* -------------------------------------------------------------- DOM'));
  assert.match(check, /var startedAt = typeof live\.startedAt === 'number' \? live\.startedAt : null;/, 'the heartbeat start is passed through');
});

test('a reload row is filed on the day it started, which is how the server reads a day', () => {
  // The 110 minute row landed in 2026-11-21's log beside a 5.4 minute local budget, so the day read
  // 115 minutes. It was not a missing day check that did that: fishserve buckets a row on
  // localDay(started_at), and started_at had been faked to "now". An honest start is the whole fix,
  // so the reload path needs no second day check to keep an overnight record out of today's total.
  const serve = fs.readFileSync(path.join(__dirname, '..', 'fishserve.js'), 'utf8');
  assert.match(serve, /localDay\(r\[1\] \|\| r\[0\]\) === day/, 'a row belongs to the day its started_at names');
  const check = src.slice(src.indexOf('function checkInterrupted()'), src.indexOf('/* -------------------------------------------------------------- DOM'));
  assert.match(check, /postSessionRow\('reload', minutes, catches, startedAt\)/, 'the panel sends that start');
  assert.ok(!/dayKey\(/.test(check), 'so the reload path carries no day check of its own');
});

test('the session, cooldown and cap steppers reach overnight ranges', () => {
  // the point of the ranges is "leave it fishing while I sleep", so assert the numbers a
  // sleeper needs are actually reachable through the steppers, not just parseable.
  const conf = src.slice(src.indexOf('function keyConf(key)'), src.indexOf('function clamp('));
  const dur = /field: 'durationMs', min: (\d+) \* 60000, max: (\d+) \* 60000/.exec(conf);
  const cool = /field: 'cooldownMs', min: (\d+) \* 60000, max: (\d+) \* 60000/.exec(conf);
  const cap = /field: 'dailyCapMs', min: (\d+) \* 60000, max: (\d+) \* 60000/.exec(conf);
  assert.ok(dur && cool && cap, 'all three steppers declare explicit minute bounds');
  assert.ok(Number(dur[2]) >= 720, 'a session can run at least 12 hours');
  assert.ok(Number(cap[2]) >= 1440, 'the daily cap can cover a full day');
  assert.ok(Number(cool[1]) <= 1, 'the cooldown floor is one minute');
  assert.ok(Number(cap[2]) >= Number(dur[2]), 'the cap must be able to outlast one session, or it stops the run');
});

test('the panel reads the catch ledger for the rarity strip and the last catch', () => {
  // the strip is fed by __fish.log(), never by the live counters: history has to survive a reload
  assert.ok(src.includes('fish().log'), 'renderLog reads the ledger');
  assert.ok(src.includes('TIER_NAMES.map'), 'every rarity tier gets a cell, empty ones included');
  assert.ok(src.includes('renderLog();'), 'render() refreshes the strip');
  const fn = src.slice(src.indexOf('function renderLog('), src.indexOf('function render()'));
  assert.ok(fn.length > 0, 'renderLog exists');
  // a broken or blocked ledger must not take the panel down with it
  assert.ok(fn.includes('catch (e) { book = null; }'), 'renderLog swallows a ledger read failure');
  assert.ok(fn.includes("ui.lastCatch.textContent = bits.join"), 'the last catch line is text, not markup');
});
test('a running session that cannot bite says so: sit down, the game is seat-based', () => {
  // Fishing in lofi.town only starts from the sit-down path (the CAST! prompt is emitted there), so a
  // standing character can never be rescued by clicking. The panel is the only thing the user looks
  // at, so the condition has to be visible there and not just in the event log.
  const fn = src.slice(src.indexOf('function render()'), src.indexOf('/* ------------------------------------------------------------ layout'));
  assert.ok(fn.length > 0, 'render() exists');
  assert.ok(fn.includes('var seatNote = seatNoteFor(status, phase, focusOn);'), 'render() uses the tested seat-note helper');
  assert.ok(fn.includes("'paused'"), 'the notice also shows while paused, not only while running');
  assert.match(fn, /typingNote \|\| giftNote \|\| seatNote \|\| focusModeNote \|\| focusNote \|\| playerNote \|\| \(panelErrorVisible \? banner : ''\) \|\| blindNote \|\| castNote \|\| pauseNote \|\| banner/, 'the seat notice outranks the panel error, the blind notice and the log-offline banner');
  assert.ok(fn.includes('var typingNote = status && status.typing'), 'typing owns the banner while a field has focus');
  assert.ok(fn.includes("'typing — paused"), 'and says so in words');
  assert.ok(fn.includes("host.dataset.typing = '1'"), 'the typing state is observable outside the shadow root');
  assert.match(src, /\.banner\.typing\{/, 'the typing style exists');
  assert.ok(fn.includes("'banner seat'"), 'the seat notice gets its own colour, not the amber warning style');
  assert.ok(fn.includes("host.dataset.needsSeat = '1'"), 'needsSeat is observable from outside the shadow root');
  assert.match(src, /\.banner\.seat\{/, 'the seat style exists');
});

test('the seat notice is suppressed only while focus is on', () => {
  // The warning belongs to a standing character, not to a focus hold: while focus owns the run,
  // the panel must not tell the player to sit down, but turning focus off must bring the warning
  // back if the seat is still missing.
  const start = src.indexOf('function seatNoteFor(');
  const end = src.indexOf('function render()');
  assert.ok(start > 0 && end > start, 'seatNoteFor is present and testable');
  const sandbox = {};
  vm.runInNewContext(src.slice(start, end), sandbox);
  const seatNoteFor = sandbox.seatNoteFor;
  assert.equal(typeof seatNoteFor, 'function', 'the helper is loaded from panel.js');
  const seated = { needsSeat: true };
  assert.match(seatNoteFor(seated, 'running', false), /sit on a chair by the water/, 'a running seat pause warns');
  assert.match(seatNoteFor(seated, 'paused', false), /sit on a chair by the water/, 'a paused seat pause warns');
  assert.equal(seatNoteFor(seated, 'running', true), '', 'focus suppresses the running seat warning');
  assert.equal(seatNoteFor(seated, 'paused', true), '', 'focus suppresses the paused seat warning');
  assert.match(seatNoteFor(seated, 'running', false), /sit on a chair by the water/, 'turning focus off brings the warning back');
  assert.equal(seatNoteFor(seated, 'idle', false), '', 'there is no seat warning outside a live session');
  assert.equal(seatNoteFor({ needsSeat: false }, 'running', false), '', 'a non-seat status produces no warning');
  assert.equal(seatNoteFor({ typing: true, needsSeat: true }, 'running', false), '', 'typing suppresses a stale seat warning');
  assert.equal(seatNoteFor(null, 'running', false), '', 'a missing status produces no warning');
});

test('the seat fact reaches the reducer so the clock pauses instead of burning', () => {
  // session.js pauses on fact.seat and resumes when it goes false; the panel is the only caller of
  // that reducer, so it must pass the flag on every tick or the pause can never happen.
  assert.ok(src.includes('seat: !!(status && status.needsSeat)'), 'the live tick passes needsSeat as seat');
  assert.ok(src.includes('catches: 0, errors: 0, todayMs: baseTodayMs, seat: false'), 'the cooldown tick passes seat: false');
  assert.ok(src.includes('clock paused'), 'the notice says the clock is paused, not that the run stopped');
  const sessionSrc = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'session.js'), 'utf8');
  assert.ok(sessionSrc.includes("actions.push({ type: 'holdCasts', on: true });"), 'a seat pause keeps the core alive to spot the prompt, but holds its casts');
  assert.ok(sessionSrc.includes("if (!(s.seatOverrideUntil != null && at < s.seatOverrideUntil)) return paused(s, at, 'seat')"), 'the runner pauses on the seat fact unless a user Resume bought a grace window');
  assert.match(src, /holdCasts: function \(a\) \{ try \{ fish\(\)\.holdCasts\(!!a\.on\); \} catch \(e\) \{\} \}/, 'the panel executes the hold action');
});

test('a focus session is announced, because a free account cannot fish in one', () => {
  // The session clock is in the page title, and 25 minutes in a session with the modal hidden gave
  // 0 dials from both the bot and six hand inputs. The panel cannot lift that gate, so the least it
  // can do is say it before the budget is spent.
  assert.ok(src.includes("function inFocusSession()"), 'the title check exists');
  assert.match(src, /\/\\bFOCUS\\b\/\.test\(document\.title\)/, 'it matches FOCUS in the page title, the only session signal');
  assert.match(src, /var FOCUS_NOTE = 'focus session active/, 'the notice names the state');
  assert.ok(src.includes('needs Cozier'), 'and says why fishing will not happen');
  const fn = src.slice(src.indexOf('function render()'), src.indexOf('/* ------------------------------------------------------------ layout'));
  assert.match(fn, /seatNote \|\| focusModeNote \|\| focusNote \|\| playerNote \|\| \(panelErrorVisible \? banner : ''\) \|\| blindNote \|\| castNote \|\| pauseNote \|\| banner/, 'the focus notice outranks the panel error, the blind notice and the log-offline banner');
  assert.ok(fn.includes("'banner focus'"), 'it gets its own colour, not the amber seat warning');
  assert.ok(fn.includes("host.dataset.focus = '1'"), 'the state is observable from outside the shadow root');
  assert.match(src, /\.banner\.focus\{/, 'the focus style exists');
  assert.ok(src.includes('window.__panel.focus = inFocusSession'), 'the check is callable from the console');
  // a reporter, never a gate: a Cozier subscriber can fish in a session, so Start stays free
  const start = src.slice(src.indexOf("primary.addEventListener('click'"), src.indexOf("winToggle.addEventListener('click'"));
  const buttons = fn.slice(fn.indexOf('var primary = ui.primary;'), fn.indexOf('// The single most confusing stop'));
  assert.ok(buttons.length > 0 && !buttons.includes('inFocusSession'), 'the notice is not wired into the button states');
  assert.ok(!start.includes('inFocusSession'), 'Start is not blocked in a focus session');
  assert.ok(!/fetch\(/.test(start), 'the start path makes no network call');
});

test('focus mode pauses the run, draws nothing over the game, and releases only its own hold', () => {
  assert.match(src, /prefs\.focusMode = !!p\.focusMode/, 'the pref is read');
  assert.match(src, /focusMode: !!focusPref/, 'the setting is saved, never the live hold');
  assert.match(src, /focusPref = !focusOn;/, 'the toggle sets the setting');

  assert.ok(src.includes('focusPref = !!prefs.focusMode;'), 'mount adopts the stored setting');
  // 3.9.44: adopting the setting must not engage the hold. A page-load hold has focusSawSession
  // false and focusTick only auto-releases a session-driven hold, so a page with no focus session
  // stayed paused with the prompt masked (measured live 2026-11-17: title `lofi.town`,
  // running:true, paused:true, one rect armed, zero dial presses).
  assert.ok(!src.includes('if (focusPref) setFocusMode(true);'), 'mount does not turn the setting into a hold');
  const mountFn = src.slice(src.indexOf('focusPref = !!prefs.focusMode;'), src.indexOf('mountAdoption();'));
  assert.ok(mountFn.length > 0 && !/setFocusMode\(/.test(mountFn), 'nothing in mount engages the hold; focusTick does when a session exists');
  const fn = src.slice(src.indexOf('function setFocusMode'), src.indexOf('function focusTick'));
  assert.match(fn, /type: 'pause', at: Date\.now\(\), reason: 'focus'/, 'engaging pauses with the focus reason');
  assert.match(fn, /if \(state\.pauseReason === 'focus'\) dispatch\(\{ type: 'resume'/, 'releasing resumes only its own hold');
  assert.ok(!/cover|clipPath|promptRect|promptCanvas/i.test(fn), 'engaging touches no canvas and paints nothing');
  assert.ok(!/focusPref\s*=/.test(fn), 'releasing a hold never clears the setting');
  const auto = src.slice(src.indexOf('function focusTick'), src.indexOf('/* ------------------------------------------------------------ server'));
  assert.match(auto, /if \(focusOn && focusSawSession && !session\) setFocusMode\(false\)/, 'only a session-driven hold is auto-released');
  assert.ok(src.includes("host.dataset.focusMode = '1'"), 'the state is observable outside the shadow root');
  assert.ok(!src.includes("el('div', 'cover')"), 'no cover node is built');
  assert.ok(!src.includes('applyPromptHole') && !src.includes('clipPath'), 'the game canvas is never clipped');
  assert.ok(!src.includes('backdrop-filter:blur(7px)'), 'no blur patch is styled');
  assert.ok(src.includes('var focusModeNote = focusOn ?'), 'the banner says the hold is deliberate');
  assert.match(src, /profileOpen: !!\(status && status\.profileOpen\),[\s\S]{0,240}?focus: focusOn\r?\n/, 'every tick reports the hold, so Start cannot fish through it');
  assert.match(src, /var focusModeNote = focusOn \? 'paused for this focus session/, 'the banner says the hold pauses');
  assert.ok(src.includes("'Pause & hide in focus'"), 'the toggle is named for what it does now');
  assert.ok(src.includes('prompt hidden'), 'the hold reports when the prompt is hidden');
  assert.ok(src.includes('prompt visible — merged game layer'), 'a merged game layer is reported honestly');
  assert.ok(src.includes('prompt visible — the UI clear failed'), 'a surface that did not clear is not called hidden');
  assert.ok(!src.includes('blur(7px)') && !src.includes("el('div', 'cover')"), 'no blurred cover was added');
  assert.ok(!src.includes("'Focus mode'"), 'the old name is gone from the UI');
  assert.match(auto, /else if \(!focusOn && session && focusPref\) setFocusMode\(true, \{ session: true \}\)/, 'a session starting engages the hold when the setting is on');
});

test('the focus status separates merged, unprepared, waiting, uncleared, and hidden states without live-region churn', () => {
  const start = src.indexOf('function renderFocusStatus()');
  // Line-ending agnostic: this checkout uses CRLF (core.autocrlf=true).
  const end = src.lastIndexOf('/**', src.indexOf('Engage or release focus mode', start));
  assert.ok(start > 0 && end > start, 'renderFocusStatus is a stable function');

  function fakeStatus() {
    let text = '';
    let className = 'focus-status hide';
    let title = '';
    let textWrites = 0;
    return {
      get textContent() { return text; },
      set textContent(value) { textWrites++; text = String(value); },
      get className() { return className; },
      set className(value) { className = String(value); },
      get title() { return title; },
      set title(value) { title = String(value); },
      hasAttribute(name) { return name === 'title' && title !== ''; },
      removeAttribute(name) { if (name === 'title') title = ''; },
      textWrites() { return textWrites; }
    };
  }

  let mask = { on: false, eligible: false, reason: 'merged', rects: null };
  const status = fakeStatus();
  const sandbox = {
    focusOn: true,
    ui: { focusStatus: status },
    window: { __fish: { promptMask: function () { return mask; } } }
  };
  vm.runInNewContext(src.slice(start, end) + '\nthis.render = renderFocusStatus;', sandbox);

  sandbox.render();
  assert.equal(status.textContent, 'prompt visible — merged game layer');
  assert.match(status.title, /paints the prompt into the world canvas/);

  mask = { on: false, eligible: false, reason: 'no-surface', rects: null };
  sandbox.render();
  assert.equal(status.textContent, 'waiting for the game UI', 'a missing UI canvas is not called merged');
  assert.doesNotMatch(status.title, /merged|world canvas/);

  mask = { on: false, eligible: true, reason: 'eligible', rects: null };
  sandbox.render();
  assert.equal(status.textContent, 'waiting for the prompt');

  mask = { on: true, eligible: true, reason: 'eligible', rects: [{}], hidden: false };
  sandbox.render();
  assert.equal(status.textContent, 'prompt visible — the UI clear failed', 'rects without a successful clear are not called hidden');
  assert.equal(status.className, 'focus-status warn');
  assert.match(status.title, /did not take effect/);

  mask = { on: true, eligible: true, reason: 'eligible', rects: [{}], hidden: true };
  sandbox.render();
  assert.equal(status.textContent, 'prompt hidden');
  const writes = status.textWrites();
  sandbox.render();
  assert.equal(status.textWrites(), writes, 'an unchanged tick does not touch the aria-live text');

  sandbox.focusOn = false;
  sandbox.render();
  assert.equal(status.className, 'focus-status hide');
  assert.equal(status.textContent, '');
  const hiddenWrites = status.textWrites();
  sandbox.render();
  assert.equal(status.textWrites(), hiddenWrites, 'a hidden idle status stays quiet too');
});

test('the Cozier popup hider is opt-in, cosmetic, and tags only what it recognises', () => {
  // The in-session upsell cannot be dismissed; hiding it is the only lever a free account has. It
  // must stay off by default, and it must never blank an overlay it cannot identify: the game
  // reuses overlay roots for other modals.
  assert.match(src, /prefs\.hideUpsell = !!p\.hideUpsell/, 'the pref is read');
  assert.match(src, /hideUpsell: !!window\.__panel\.hideUpsell/, 'the pref is saved');
  assert.ok(src.includes("if (prefs.hideUpsell) setUpsellHidden(true)"), 'mount honours the pref');
  const fn = src.slice(src.indexOf('function upsellRoot()'), src.indexOf('function renderUpsellToggle()'));
  assert.ok(fn.includes("getElementById(UPSELL_ID)"), 'it looks for the upsell by its own description id');
  assert.ok(fn.includes('getClientRects().length'), 'a mounted-but-hidden modal is not a reason to tag the overlay');
  assert.ok(fn.includes("closest('[' + UPSELL_ATTR + ']')"), 'a root we are already hiding still counts as visible, or the sweep flickers');
  assert.ok(fn.includes("indexOf('inset-0')"), 'it climbs to the scrim-carrying fixed overlay, not the card');
  const sweep = src.slice(src.indexOf('function sweepUpsell()'), src.indexOf('function renderUpsellToggle()'));
  assert.ok(sweep.includes('marked[i] !== target'), 'the tag is moved, never left behind on a reused root');
  assert.ok(sweep.includes("removeAttribute(UPSELL_ATTR)"), 'the tag is dropped when the upsell goes away');
  assert.ok(src.includes("'[' + UPSELL_ATTR + ']{display:none!important}'"), 'the style is a display:none on the tagged root');
  assert.ok(src.includes("upsellToggle.textContent = upsellOn ? 'on' : 'off'"), 'the toggle shows state');
  // cosmetic means cosmetic: nothing here may touch the game or the account
  assert.ok(!/fetch\(|localStorage\.removeItem/.test(fn + sweep), 'the hider makes no network calls and deletes no state');
});

test('a catch outside the catalogue is visible: an UNK cell and an honest last line', () => {
  // The Zen account showed "Tubenose Poacher · 0.49kg" with a strip of zeros. The catch was in the
  // ledger, but Unknown had no cell, so the panel looked like it was recording nothing at all.
  assert.ok(src.includes("tierCells.push({ name: 'Unknown'"), 'the strip has an Unknown cell');
  assert.ok(src.includes("cell.cell.style.display = n ? '' : 'none'"), 'it only takes space when it has fish');
  assert.ok(src.includes("bits.push('rarity unknown')"), 'the last-catch line says why there is no tier');
  assert.ok(src.includes('not in the built-in catalogue'), 'the tooltip explains the catalogue miss');
});

test('the UNK tooltip reads the worklist, including the no-gap case', () => {
  assert.ok(src.includes('unknownCell: unknownCell'), 'the UNK cell is registered for the render pass');
  assert.ok(src.includes('unknownTitle(book && book.worklist)'), 'the tooltip reads log()\'s worklist');
  const fn = src.slice(src.indexOf('function unknownTitle('), src.indexOf('function renderLog('));
  assert.ok(fn.length > 0, 'unknownTitle exists');
  assert.ok(fn.includes("'1 open gap · '"), 'a single open name is called one gap');
  assert.ok(fn.includes("'no open gaps - all '"), 'a fully explained map says there is no gap');
  assert.ok(fn.includes('historical names are resolved, fragments or non-fish'),
    'the rest of the map is explained rather than counted as gaps');
});

test('the frame report is on the panel, because a browser may take no console at all', () => {
  // The Zen tab takes no synthetic keystrokes, so __fish.perf() cannot be read there. The numbers
  // still have to be reachable: on the panel, and from a screenshot.
  assert.ok(src.includes('perfLine: perfLine'), 'the line is registered for render');
  assert.ok(src.includes('perfBox.append(perfLine, accLine, accMore, perfMore, perfRate, diagHold, diagStall, diagGift, diagTravel, diagPos, diagBlind, perfJson)'), 'the block is built in the card, with the last hold, stall, gift, travel and repair evidence above the JSON');
  const fn = src.slice(src.indexOf('function renderPerf('), src.indexOf('function render()'));
  assert.ok(fn.length > 0, 'renderPerf exists');
  assert.ok(fn.includes('sharedPaintPerf()'), 'the numbers are the paint\'s shared perf() snapshot, not re-derived counters');
  assert.ok(fn.includes('p.p50') && fn.includes('p.p95') && fn.includes('p.worst'), 'the frame percentiles are shown');
  assert.ok(fn.includes("'per second: scan '"), 'each detector prints its share of wall time');
  assert.ok(fn.includes('Math.round(r[key].msPerSec)'), 'shares are whole ms, so the line cannot grow past the card');
  assert.ok(fn.includes('ui.perfRate.textContent') && fn.includes("'dial '"), 'the dial and catch shares take their own line');
  assert.ok(fn.includes("share('lockDial')"), 'the dial search is one of them');
  assert.ok(src.includes('try { paintPerfReport = fish().perf(); } catch (e) { paintPerfReport = null; }'), 'a missing perf() must not take the panel down');
  assert.ok(fn.includes('byWidth'), 'the rare-dial width report is on the panel');
  assert.ok(fn.includes("'Caught '"), 'the attempt accuracy line is shown');
  assert.ok(fn.includes("' presses landed'"), 'the acc line carries the accepted-press wedge rate');
  assert.ok(src.includes('renderPerf();'), 'render() refreshes it on the tick');
  const toggle = src.slice(src.indexOf("perfBox.addEventListener('click'"), src.indexOf('function zoneRect('));
  assert.ok(toggle.length > 0, 'the block is clickable');
  assert.ok(toggle.includes('JSON.stringify(rep'), 'the click prints the whole report');
  assert.ok(toggle.includes('calibration:'), 'the calibration surface is part of the report');
  assert.ok(toggle.indexOf('place()') > 0, 'the card is re-measured after it grows');
});

test('the budget is local: today and the cooldown survive a reload', () => {
  assert.ok(src.includes("var BUDGET_KEY = 'autofish:budget:v1'"), 'the budget key exists');
  assert.ok(src.includes('function syncBudget()'), 'the budget is written');
  assert.match(src, /budgetAt > 10000/, 'it is flushed every ten seconds, so a crash costs at most that');
  assert.ok(src.includes('baseTodayMs = Math.max(local, server)'), 'the server is a mirror, not the authority');
  assert.ok(src.includes('} catch (e) { baseTodayMs = local; }'), 'an offline fetch keeps the local budget');
  assert.ok(src.includes('state.todayMs = baseTodayMs'), 'mount restores the day before the first tick');
  assert.ok(src.includes("phase: (!flow && budget.cooldownUntil) ? 'cooldown' : 'idle'"), 'a live cooldown is restored in timed mode');
  assert.ok(src.includes('function todaySessionMs()'), 'the live session is split from the day it carried');
  assert.match(src, /fishingMs \|\| 0\) - \(state\.carriedMs \|\| 0\)/, 'only today\'s share is stored and shown');
});

test('the panel separates all-time totals from today and lets a profile be cleared', () => {
  // "how many today, but also total" needs both numbers on screen, and a reset control so the
  // history is not an invisible, undeletable blob in localStorage.
  assert.ok(src.includes('book.today'), 'the ledger summary has a today bucket');
  assert.ok(src.includes("logToggle.textContent = logScope === 'today' ? 'today' : 'all'"), 'the strip can switch scope');
  assert.ok(src.includes("ui.logTotal.textContent = 'all '"), 'all-time and today totals are shown together');
  assert.ok(src.includes("today.shiny"), 'today\'s shinies are surfaced');
  assert.ok(src.includes('profileReset: profReset'), 'the reset control is wired');
  assert.ok(src.includes('f.logReset()'), 'reset clears the current profile ledger');
  assert.ok(src.includes('function budgetKey'), 'the daily budget is keyed by profile');
  assert.ok(src.includes("p === 'default' ? BUDGET_KEY : BUDGET_PREFIX + p"), 'default keeps the pre-profile budget key');
  assert.ok(src.includes('k.indexOf(BUDGET_PREFIX) === 0'), 'a profile with only a budget stays selectable');
  assert.ok(src.includes('profile: profileName()'), 'every profile logs its own session row');
  assert.ok(src.includes("&profile=' + encodeURIComponent(profileName())"), 'the server total is read for this profile only');
  assert.ok(!src.includes("if (profileName() !== 'default') return;"), 'no profile is excluded from the session log');
});

test('the panel has a real pause, a separate stop, and typed time fields', () => {
  // The single Stop button made every interruption cost a cooldown. Pause holds; Stop rests.
  assert.ok(src.includes("secondary.append(uiIcon('stop'), el('span', 'btn-label', 'Stop'))"), 'Stop is a separate icon+label control');
  const primary = src.slice(src.indexOf("primary.addEventListener('click'"), src.indexOf("winToggle.addEventListener('click'"));
  assert.ok(primary.includes("type: 'pause'"), 'the primary control pauses while running');
  assert.ok(primary.includes("type: 'resume'"), 'and resumes while paused');
  assert.ok(primary.includes("type: 'skip-cooldown'"), 'the self-imposed cooldown has an escape hatch');
  assert.ok(src.includes('function bindTyped'), 'the minute fields accept typed values');
  assert.ok(src.includes('function parseMinutes'), 'typing accepts 90 and 1h 30');
  assert.ok(src.includes("el('input', 'val')"), 'the value is an input, not a read-only div');
  assert.ok(src.includes('function parseClockInput'), 'the clock fields accept HH:MM');
  assert.ok(!src.includes("input.addEventListener('blur', commit)"), 'an invalid entry keeps its marker instead of being re-parsed on blur');
});

test('the panel keeps one clock parser and exposes tick attribution', () => {
  assert.ok(!src.includes('function parseClock('), 'the duplicate panel parser must be gone');
  assert.ok(src.includes('(window.AutoFishSession).parseClock('), 'the nudge uses the session parser');
  assert.ok(src.includes('window.__panel.tickPerf = tickPerfReport'), 'tick cost is readable from the console');
  assert.ok(src.includes("var TICK_PHASES = ['focus', 'heal', 'status', 'discord', 'dispatch', 'stall', 'diag', 'heartbeat', 'render'];"));
  assert.ok(src.includes('if (tickPerf.ring.length > 240) tickPerf.ring.shift();'), 'the tick ring stays bounded');
  assert.ok(src.includes('tickPerf.phases.render = (tickPerf.phases.render || 0) +'), 'actual paint time is attributed');
  assert.ok(src.includes('paints: panelPaints') && src.includes('skips: panelSkips'), 'paint and skip counts are exposed');
  assert.ok(src.includes('ring: tickPerf.ring.map(function (v) { return +v.toFixed(2); }),'), 'the ordered ring samples are exposed as a rounded copy');
});

test('panelSignature follows the displayed minute text, not raw millisecond counters', () => {
  const start = src.indexOf('function minutesText(');
  const sigStart = src.indexOf('function panelSignature(status)');
  const sigEnd = src.indexOf('\n  }', sigStart) + 4;
  assert.ok(start > 0 && sigStart > start && sigEnd > sigStart);
  const code = src.slice(start, sigEnd) + '\nthis.signature = panelSignature; this.left = leftTextNow; this.today = todayTextNow;';
  const state = {
    phase: 'running', pauseReason: null, mode: 'flow', fishingMs: 1000, todayMs: 0, catchCount: 0,
    durationMs: 3600000, cooldownUntil: 0, window: { on: false, start: '00:00', stop: '00:00' },
    stopReason: null, retries: 0, chain: false, resultSince: null, dailyCapMs: 0,
  };
  let todaySession = 0;
  const sandbox = {
    state, todaySessionMs: () => todaySession, Date, Math, String, Object,
    window: {}, document: null,
    inFocusSession: () => false, pipActiveNow: () => false, pipNotice: '',
    giftDiagText: () => '', holdEvidenceText: () => '', stallEvidenceText: () => '',
    lastBlindReload: null, lastStall: null, fish: () => null, missionSignature: () => '',
    currentLog: () => null, profileName: () => '', receiptLatest: null, receiptStoreError: null,
    banner: '', focusOn: false, rareChimePref: false,
  };
  vm.runInNewContext(code, sandbox);
  const status = { running: true, stats: {} };
  const sigA = sandbox.signature(status);
  state.fishingMs = 4500;
  assert.equal(sandbox.signature(status), sigA, 'a raw millisecond change inside the same displayed minute does not repaint');
  assert.equal(sandbox.left(), '0 min flow');
  state.fishingMs = 31000;
  assert.equal(sandbox.left(), '1 min flow');
  assert.notEqual(sandbox.signature(status), sigA, 'the displayed minute change repaints');
  // Timed mode displays remaining minutes and today text shares displayed minutes too.
  state.mode = 'timed'; state.durationMs = 120000; state.fishingMs = 1000;
  const timedA = sandbox.signature(status);
  state.fishingMs = 4500;
  assert.equal(sandbox.signature(status), timedA, 'remaining displayed minutes unchanged');
  assert.equal(sandbox.left(), '2 min left');
  state.fishingMs = 31000;
  assert.equal(sandbox.left(), '1 min left');
  assert.notEqual(sandbox.signature(status), timedA, 'remaining displayed minute change repaints');
  state.mode = 'flow'; state.fishingMs = 1000; todaySession = 1000;
  const todayA = sandbox.signature(status);
  assert.equal(sandbox.today(), '0 min');
  todaySession = 29000;
  assert.equal(sandbox.signature(status), todayA, 'today minute unchanged by seconds');
  todaySession = 31000;
  assert.equal(sandbox.today(), '1 min');
  assert.notEqual(sandbox.signature(status), todayA, 'today displayed minute change repaints');
  const sigFn = src.slice(sigStart, sigEnd);
  assert.match(sigFn, /leftTextNow\(\), todayTextNow\(\)/, 'signature uses the shared displayed formatters');
  assert.doesNotMatch(sigFn, /state\.fishingMs|state\.todayMs/, 'signature does not read raw timer counters');
  assert.match(src, /var leftText = leftTextNow\(\);/, 'render uses the shared left formatter');
  assert.match(src, /var todayText = todayTextNow\(\);/, 'render uses the shared today formatter');
});

test('the mount render runs before the tick loop and a paint shares one perf report', () => {
  const boot = src.indexOf('lastPanelSig = panelSignature(mountStatus);');
  const startFrame = src.indexOf('tickStartRaf = requestAnimationFrame(startTickLoop);');
  assert.ok(boot > 0 && startFrame > boot, 'mount renders the initial state before the first tick frame is queued');
  assert.ok(src.indexOf('function startTickLoop() {') > 0, 'the measured tick loop starts in its own function');
  assert.ok(src.includes('if (tickStartRaf != null) {') && src.includes('cancelAnimationFrame(tickStartRaf)'), 'unmount cancels a pending first-tick frame');
  const mountStart = src.indexOf('function mountInner(');
  const mountEnd = src.indexOf('function startTickLoop()');
  assert.ok(!src.slice(mountStart, mountEnd > mountStart ? mountEnd : src.length).includes('tickTimer = setInterval(tick, TICK_MS)'), 'mount does not start the 1 Hz timer before the boot frame');
  const perfStart = src.indexOf('function renderPerf() {');
  assert.ok(perfStart > 0);
  assert.match(src.slice(perfStart), /p = sharedPaintPerf\(\);/, 'renderPerf shares the paint perf report');
  const healthStart = src.indexOf('function renderDetectorHealth() {');
  assert.match(src.slice(healthStart, perfStart), /h = detectorHealthNow\(paintPerfReport\);/,
    'renderDetectorHealth reuses the paint perf report when one was fetched');
  assert.match(src, /if \(perfReport && typeof perfReport === 'object'\) o\.perf = perfReport;/,
    'detectorHealthNow forwards the shared report');
  assert.match(src, /resetPaintPerf\(\);\n\s+try \{ renderMissions\(\); \}/, 'each paint resets the shared report');
  assert.match(src, /clearBannerState\(\);\n\s+\/\/ Expiry is not urgent/,
    'an expiring temp banner clears without queuing a second rAF paint');
});

test('guarded DOM writes are no-ops when unchanged and apply immediately when changed', () => {
  const start = src.indexOf('function setDomText(el, text)');
  const end = src.indexOf('\n  /** Deep equality', start);
  assert.ok(start > 0 && end > start);
  const sandbox = {};
  vm.runInNewContext(src.slice(start, end) +
    '\nthis.text=setDomText;this.title=setDomTitle;this.attr=setDomAttr;this.cls=setDomClass;this.color=setDomColor;this.colorProp=setDomColorProp;this.disabled=setDomDisabled;', sandbox);
  function makeNode() {
    const n = { writes: 0, _text: 'a', _title: 't', _attrs: { role: 'button' }, _cls: 'c', _disabled: false };
    const style = { _color: 'red', _background: 'blue' };
    Object.defineProperties(style, {
      color: { get() { return this._color; }, set(v) { n.writes++; this._color = v; } },
      background: { get() { return this._background; }, set(v) { n.writes++; this._background = v; } },
    });
    Object.defineProperties(n, {
      textContent: { get() { return this._text; }, set(v) { this.writes++; this._text = v; } },
      title: { get() { return this._title; }, set(v) { this.writes++; this._title = v; } },
      className: { get() { return this._cls; }, set(v) { this.writes++; this._cls = v; } },
      disabled: { get() { return this._disabled; }, set(v) { this.writes++; this._disabled = v; } },
      style: { get() { return style; } },
    });
    n.getAttribute = function (k) { return Object.prototype.hasOwnProperty.call(this._attrs, k) ? this._attrs[k] : null; };
    n.setAttribute = function (k, v) { this.writes++; this._attrs[k] = String(v); };
    return n;
  }
  const el = makeNode();
  sandbox.text(el, 'a'); sandbox.text(el, 'a'); assert.equal(el.writes, 0);
  sandbox.text(el, 'b'); assert.equal(el.writes, 1); assert.equal(el.textContent, 'b');
  sandbox.title(el, 't'); assert.equal(el.writes, 1); sandbox.title(el, 'u'); assert.equal(el.writes, 2);
  sandbox.attr(el, 'role', 'button'); assert.equal(el.writes, 2); sandbox.attr(el, 'aria-pressed', 'true'); assert.equal(el.writes, 3);
  sandbox.cls(el, 'c'); assert.equal(el.writes, 3); sandbox.cls(el, 'd'); assert.equal(el.writes, 4);
  sandbox.color(el, 'red'); assert.equal(el.writes, 4); sandbox.color(el, 'green'); assert.equal(el.writes, 5);
  sandbox.colorProp(el, 'background', 'blue'); assert.equal(el.writes, 5); sandbox.colorProp(el, 'background', 'black'); assert.equal(el.writes, 6);
  sandbox.disabled(el, false); assert.equal(el.writes, 6); sandbox.disabled(el, true); assert.equal(el.writes, 7); assert.equal(el.disabled, true);
  // setDiagText: unchanged and same-visible-length text changes do not mark layout dirty;
  // hide toggles do, so the size-sensitive repositioning is preserved.
  const dstart = src.indexOf('function setDiagText(el, text, title)');
  const dend = src.indexOf('\n  }', dstart) + 4;
  const dbox = { layoutDirty: false, diagnosticsOpen: () => true };
  vm.runInNewContext(src.slice(dstart, dend) + '\nthis.set=setDiagText;this.isDirty=()=>layoutDirty;', dbox);
  const line = { writes: 0, _text: '', _title: '', hidden: true };
  Object.defineProperties(line, {
    textContent: { get() { return this._text; }, set(v) { this.writes++; this._text = v; } },
    title: { get() { return this._title; }, set(v) { this.writes++; this._title = v; } },
  });
  line.classList = { contains: (c) => c === 'hide' && line.hidden, toggle: (c, on) => { line.hidden = !!on; } };
  dbox.set(line, 'diag one', 'tip one');
  assert.equal(line.writes, 2); assert.equal(dbox.isDirty(), true, 'opening a Diagnostics line marks layout dirty');
  dbox.layoutDirty = false;
  dbox.set(line, 'diag one', 'tip one');
  assert.equal(line.writes, 2, 'identical Diagnostics line writes nothing');
  assert.equal(dbox.isDirty(), false);
  dbox.set(line, 'diag one longer', 'tip one');
  assert.equal(line.writes, 3, 'changed text updates immediately');
  assert.equal(dbox.isDirty(), false, 'single-line ellipsis text length changes do not require repositioning');
  dbox.set(line, '', '');
  assert.equal(line.hidden, true, 'empty text still hides the line');
  assert.equal(dbox.isDirty(), true, 'a visibility toggle still marks layout dirty');
});


test('reload resume and catch POSTs are opt-in, and resume no longer needs a clock window', () => {
  const live = src.slice(src.indexOf('function checkInterrupted'), src.indexOf('/* -------------------------------------------------------------- DOM'));
  assert.ok(live.length > 0, 'checkInterrupted exists');
  assert.ok(!live.includes('state.window.on &&'), 'resume must work without a clock window');
  assert.ok(live.includes("live.phase === 'paused'"), 'a user hold is not turned into a running session by a reload');
  assert.ok(live.includes("state.phase === 'cooldown'"), 'a live cooldown is respected');
  assert.ok(live.includes('state.todayMs >= state.dailyCapMs'), 'a spent cap is respected');
  assert.ok(src.includes('var capOn = p.localCapture !== undefined ? !!p.localCapture : !!(p.postCatches || p.overnight);'), 'legacy catch POST / overnight prefs migrate to localCapture');
  assert.ok(src.includes('localCapture: capOn'), 'localCapture pref is saved');
  const start = src.slice(src.indexOf('startCore: function'), src.indexOf('stopCore:'));
  assert.match(start, /var server = BASE \|\| captureServer\(\);/, 'the catch URL uses the same capture address as the rows');
  assert.ok(start.includes("var post = (window.__panel && (window.__panel.localCapture || window.__panel.postCatches) && server) ? server + '/catch' : null"), 'the URL is only passed when opted in');
  assert.ok(start.includes('logUrl: post'), 'startCore carries the opt-in URL');
});

test('a userscript catch POST uses the capture address fallback, not BASE', () => {
  const block = src.slice(src.indexOf('startCore: function'), src.indexOf('stopCore:'));
  const fn = block.slice(block.indexOf('function'), block.lastIndexOf('}') + 1);
  assert.ok(fn.indexOf('captureServer') > 0, 'the start path resolves the capture address');

  function startWith(BASE, server, localCapture, catchCount) {
    let started = null;
    const carried = catchCount == null ? 0 : catchCount;
    const state = { catchCount: carried };
    const sandbox = {
      BASE: BASE,
      state: state,
      cancelSoftRepair: function () {},
      clearPendingContinue: function () {},
      clearLastStop: function () {},
      captureServer: function () { return server; },
      loadBudget: function () { return { ms: 0 }; },
      fish: function () { return { start: function (o) { started = o; } }; },
      window: { __panel: { localCapture: localCapture } }
    };
    vm.runInNewContext('(' + fn + ')({ maxMinutes: 62 });', sandbox);
    assert.equal(state.baseCatchCount, carried, 'a core start pins the session catch count as its base');
    return started;
  }

  const fallback = 'http://127.0.0.1:8731';
  let started = startWith(null, fallback, true, 7);
  assert.equal(started.logUrl, fallback + '/catch', 'the userscript uses the address the session rows use');
  assert.equal(started.maxMinutes, 62, 'the start options still carry the backstop');

  started = startWith('http://127.0.0.1:9999', fallback, true);
  assert.equal(started.logUrl, 'http://127.0.0.1:9999/catch', 'a served panel keeps its own origin');

  started = startWith(null, fallback, false);
  assert.equal(started.logUrl, null, 'the toggle still opts out');

  started = startWith(null, '', true);
  assert.equal(started.logUrl, null, 'no address means no POST');
});

test('local capture unifies catch CSV + 5-minute snapshots, survives reload, and shows status', () => {
  assert.ok(src.includes("var captureLabel = el('div', 'label', 'Local capture');"), 'the single unified Local capture row is labelled');
  assert.ok(!src.includes('Send catches to CSV'), 'the duplicate CSV toggle is retired');
  assert.ok(!src.includes("'Overnight capture'"), 'the duplicate Overnight toggle is retired');
  assert.match(src, /localCapture: capOn/, 'the pref is saved');
  assert.match(src, /overnightBase: captureBase \|\| ''/, 'the fishserve address is kept with it');
  assert.ok(src.includes('if (overnightPref) armOvernight();'), 'mount arms the sampler from the stored setting');
  assert.ok(src.includes('captureBase = BASE || prefs.overnightBase'), 'a served panel knows the address; an inlined one remembers it');
  assert.ok(src.includes('function syncCaptureUrl()'), 'syncCaptureUrl updates both CSV streaming and live core logUrl');

  const arm = src.slice(src.indexOf('async function armOvernight'), src.indexOf('function disarmOvernight'));
  assert.ok(arm.length > 0, 'armOvernight exists');
  assert.ok(arm.includes("/overnight.js?t="), 'the sampler is fetched from fishserve, not pasted');
  assert.ok(arm.includes('window.__overnightBase'), 'the POST origin follows the server that served the sampler');
  assert.ok(arm.includes('if (live && !live.stopped)'), 'a sampler already running is not stacked');
  assert.ok(arm.includes('if (!captureStatus())'), 'a sampler that never installed itself is reported, not assumed');
  assert.ok(arm.includes('renderCapture()'), 'every arm step repaints the status');

  assert.ok(src.includes('captureLine: captureLine'), 'the status line is registered');
  assert.ok(src.includes("'capture armed · '"), 'the line says armed in words');
  assert.ok(src.includes('· stale (fishserve gone?),') || src.includes("st.lastError"), 'a dead or failing capture is not green');
  assert.ok(src.includes('renderCapture();'), 'render refreshes it on the tick');
  assert.ok(src.includes('host.dataset.capture'), 'the armed state is observable outside the shadow root');

  const toggle = src.slice(src.indexOf("captureRow.addEventListener('click'"), src.indexOf("profSel.addEventListener('change'"));
  assert.ok(toggle.length > 0, 'the whole row is the control');
  assert.ok(!src.includes("captureToggle.addEventListener('click'"), 'the 14 px button is not a second, stacked listener');
  assert.ok(toggle.includes('openCapturePrompt('), 'the server-free install is asked for the address once via inline prompt');
  assert.ok(!/localStorage/.test(toggle), 'the address goes through the prefs, not a second store');
  assert.ok(toggle.includes('if (!overnightPref && !captureServer())'), 'one click asks for the address when unconfigured');
  assert.ok(toggle.includes('if (next) armOvernight(); else disarmOvernight();'), 'answering arms; cancelling leaves the capture off');
});

test('a stale capture address can be corrected from the amber line', () => {
  const ask = src.slice(src.indexOf('function openCapturePrompt'), src.indexOf('function editCaptureAddress'));
  assert.ok(ask.length > 0 && ask.includes('showInlinePrompt('), 'the address is asked in-panel without blocking OS prompts');
  assert.ok(ask.includes('You do not need Node.js to fish.') && ask.includes('Catch history is already local.'), 'first-time capture prompt says Node is optional');
  assert.ok(ask.includes('You can leave Local capture off.'), 'the failure copy offers the no-capture path');
  assert.ok(ask.includes('captureBase = base'), 'the answer is kept with the pref');
  assert.ok(ask.includes('That is not a server address.'), 'a malformed answer says why');
  assert.ok(ask.includes('probeCaptureServer(base)'), 'the optional server is tested before it is armed');

  const edit = src.slice(src.indexOf('function editCaptureAddress'), src.indexOf('function healCapture'));
  assert.ok(edit.length > 0, 'editCaptureAddress exists');
  assert.ok(edit.includes('if (BASE) return;'), 'a served panel has only the origin that served it');
  assert.ok(edit.includes('window.__overnight.stop()'), 'the old sampler is stopped before the new one loads');
  assert.ok(edit.includes('savePrefs()'), 'the corrected address survives a reload');
  assert.ok(edit.includes('armOvernight()'), 'it arms from the new origin instead of keeping the dead one');

  assert.ok(src.includes("captureLine.addEventListener('click'"), 'the amber line is clickable');
  assert.ok(src.includes("captureLine.addEventListener('keydown'"), 'and reachable from the keyboard');
  assert.match(src, /captureEditReady = !!\(overnightPref && !BASE && tone === 'warn'\)/, 'only a broken capture offers the edit');
  assert.ok(src.includes('click to change the fishserve address'), 'the line explains what the click does');
});

test('a capture that died or cannot post heals itself, without a click', () => {
  // 3.9.45 armed the sampler at mount, but nothing re-armed it later: a sampler that stopped, or a
  // fishserve that was down when the page loaded, left the pref on with nothing posting until the
  // toggle was clicked. The pref is the source of truth, so the heartbeat retries it on a backoff.
  assert.ok(src.includes('var CAPTURE_BACKOFF = ['), 'retries back off instead of hammering');
  assert.equal((src.match(/11 \* 60 \* 1000/g) || []).length, 1, 'the staleness threshold is one constant');

  const heal = src.slice(src.indexOf('function healCapture'), src.indexOf('function renderCapture'));
  assert.ok(heal.length > 0, 'healCapture exists');
  assert.ok(heal.includes('if (!overnightPref || captureArming) return;'), 'it only runs with the pref on, and never over a load in flight');
  assert.ok(heal.includes('if (!captureServer())'), 'a missing address is left to the toggle');
  assert.ok(heal.includes('st.lastError'), 'a failed post is retried');
  assert.ok(heal.includes('st.stopped'), 'a sampler that died is loaded again');
  assert.ok(heal.includes('captureStale(st)'), 'and so is one that went quiet');
  assert.ok(heal.includes('__overnight.now()'), 'a live sampler is nudged, not stacked');
  assert.ok(heal.includes('armOvernight()'), 'a dead sampler is re-armed');
  assert.ok(heal.includes('if (now < captureRetryAt) return;'), 'the retry waits for the backoff');
  assert.ok(heal.includes('if (!why) { captureClearBackoff(); return; }'), 'a healthy capture clears the backoff');

  assert.ok(src.includes('retrying on a backoff'), 'a pending retry is explained on the line');
  const render = src.slice(src.indexOf('function renderCapture'), src.indexOf('/* ------------------------------------------------------------ server ----'));
  assert.ok(!render.includes('healCapture();'), 'rendering stays display-only: no sampler loads or POSTs from a repaint');
  assert.ok(render.includes('captureStale(st)'), 'the line and the heal share the staleness rule');
  assert.ok(render.includes('the sampler is not running · re-arming'), 'a dead sampler says so instead of asking for a click');
  const tick = src.slice(src.indexOf('function tick()'), src.indexOf('/* ------------------------------------------------------------- mount ----'));
  assert.ok(tick.includes('healCapture();'), 'the heartbeat drives the heal, in every phase');
});

test('Local capture retries on its own, stops a stale in-flight load, and wakes on tab return', () => {
  const arm = src.slice(src.indexOf('async function armOvernight'), src.indexOf('function disarmOvernight'));
  assert.ok(arm.includes('if (!overnightPref || captureServer() !== server)'), 'a toggle-off or address change during the load is noticed');
  assert.ok(arm.includes('window.__overnight.stop()'), 'the just-loaded sampler is stopped, not left posting');
  assert.ok(arm.includes('retrying on its own, click to change the address'), 'the error line says the retry is automatic and the click edits the address');
  const now = src.slice(src.indexOf('function captureRetryNow'), src.indexOf('function renderCapture'));
  assert.ok(now.includes('captureRetryAt = Date.now() - 1;') && now.includes('healCapture();'), 'returning to the tab jumps the retry backoff');
  const vis = src.slice(src.indexOf('function onVisible'), src.indexOf('function mountAdoption'));
  assert.ok(vis.includes('captureRetryNow();'), 'the visibility handler asks capture to retry');
  const render = src.slice(src.indexOf('function renderCapture'), src.indexOf('/* ------------------------------------------------------------ server ----'));
  assert.ok(render.includes("' · retry in '"), 'the status line counts down to the retry');
  const sampler = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'overnight-export.js'), 'utf8');
  assert.ok(sampler.includes('if (state.stopped || !F || busy) return null;'), 'the sampler has one in-flight slot');
  assert.ok(sampler.includes('const RETRY_MS = 20000;'), 'one short retry after a failed post');
  assert.ok(sampler.includes('nextAt: null'), 'the status publishes the next post time');
  const serve = fs.readFileSync(path.join(__dirname, '..', 'fishserve.js'), 'utf8');
  assert.ok(serve.includes("const tmp = path.join(dir, '.' + name + '.tmp');"), 'snapshots are written to a temp file first');
  assert.ok(serve.includes('fs.renameSync(tmp, path.join(dir, name));'), 'and renamed into place, so no torn snapshot is left');
});

test('a stop says what stopped it, and the hidden threshold is configurable', () => {
  assert.ok(src.includes("stopNote = 'last stop: ' + (STOP_WHY[state.stopReason] || state.stopReason)"), 'the reason is shown in words, never as a raw id');
  assert.ok(src.includes("start after '"), 'and when the cooldown ends');
  assert.ok(src.includes("stepperRow('Stop when hidden', 'hidden')"), 'the hidden stop has a stepper');
  assert.match(src, /field: 'hiddenStopMs'/, 'the stepper writes the reducer field');
  assert.ok(src.includes('chainToggle: chainToggle'), 'the chain toggle is wired');
  assert.ok(src.includes('Auto-start next run'), 'and labelled');
});

test('fast first press is retired from the panel UI, Cozier popup stays, and Flow mode hides timed controls', () => {
  assert.ok(!src.includes('Fast first press'), 'the obsolete UI toggle is retired');
  assert.ok(!src.includes('fastnote{'), 'the permanent amber warning is retired');
  assert.ok(src.includes("'Hide Cozier popup'"), 'Hide Cozier popup control is kept');
  assert.ok(src.includes("el('div', 'label', 'Mode')"), 'Mode switch is present');
  assert.ok(src.includes('timedWrap.style.display = flow ? \'none\' : \'\''), 'Flow mode hides timed/budget rows');
  assert.ok(src.includes("if (key === 'hidden') return { field: 'hiddenStopMs', min: 0"), 'Stop when hidden can step down to off');
  assert.ok(src.includes("minutesText(state.fishingMs) + ' flow'"), 'Flow mode counts elapsed time up on the surface meter');
});

test('the panel says why and when a run paused', () => {
  // The phase chip said "paused" and nothing else; the reason and the clock time lived only in
  // __panel.state, which is what this note removes.
  const block = src.slice(src.indexOf('var PAUSE_WHY'), src.indexOf('function render()'));
  assert.ok(block.includes('function pauseNoteFor('), 'a dedicated pause note exists before render');
  const sandbox = {};
  vm.runInNewContext(block + '\nthis.pauseNoteFor = pauseNoteFor;', sandbox);
  const T = 1_800_000_000_000;
  const held = sandbox.pauseNoteFor({ phase: 'paused', pauseReason: 'user', pausedAt: T - 5 * 3600_000 }, T);
  assert.match(held, /^paused /, 'it opens with the paused state');
  assert.match(held, /5h ago/, 'it says how long ago the pause happened');
  assert.match(held, /you paused it/, 'it says why, in plain words');
  assert.match(held, /press Resume/, 'and what to do about it');
  const quiet = sandbox.pauseNoteFor({ phase: 'paused', pauseReason: 'no-catch', pausedAt: T - 60_000, retryAt: T + 30_000 }, T);
  assert.match(quiet, /nothing bit for 10 minutes/, 'a guard pause is named, not left as "paused"');
  assert.match(quiet, /retrying /, 'an automatic retry is shown with its time');
  assert.ok(!quiet.includes('press Resume'), 'the automatic case does not ask for a click');
  assert.equal(sandbox.pauseNoteFor({ phase: 'running', pauseReason: null }, T), '', 'nothing is said while running');
  assert.equal(sandbox.pauseNoteFor({ phase: 'paused', pauseReason: null }, T), '', 'a pause with no reason says nothing');
  assert.ok(src.includes('|| pauseNote || banner'), 'the note reaches the banner chain');
  assert.ok(src.includes("host.dataset.pauseReason = state.pauseReason"), 'the reason is observable outside the closed root');
});

test('panel includes rare chime, IndexedDB trophy viewer, update badge, CSV export, dashboard link, and bounded auto-reload', () => {
  assert.ok(src.includes("'Rare catch chime'"), 'rare catch chime toggle exists in Settings');
  assert.ok(src.includes('function playCatchChime('), 'Web Audio catch chime generator exists');
  assert.ok(src.includes("var TROPHY_DB = 'autofish:trophies:v1'"), 'trophy cards use IndexedDB, never localStorage');
  assert.ok(src.includes('function openTrophyPop(') && src.includes('trophy-pop'), 'clickable trophy popover exists');
  assert.ok(src.includes('function checkForUpdate(') && src.includes('UPDATE_CHECK_URL'), 'cached GitHub update check exists');
  assert.ok(src.includes("var ver = el('a', 'ver')"), 'the update control is a native link');
  assert.ok(src.includes("var verIcon = uiIcon('download', 'sm')"), 'the link carries the download icon');
  assert.ok(src.includes("ui.ver.setAttribute('href', updateInfo.url || UPDATE_DOWNLOAD_URL)"), 'the update link points at the release asset');
  assert.ok(src.includes("ui.ver.removeAttribute('href')"), 'no-update state has no destination');
  assert.ok(src.includes("ui.ver.setAttribute('aria-disabled', 'true')"), 'no-update state is explicitly inert');
  assert.ok(src.includes("ver.rel = 'noopener noreferrer'") && src.includes("ver.target = '_blank'"), 'new-tab navigation is hardened');
  assert.ok(!src.includes("ver.addEventListener('click'") && !src.includes("ver.addEventListener('keydown'"), 'the native link owns activation');
  assert.ok(src.includes('function downloadLedgerCsv(') && src.includes("uiIcon('download'"), 'one-click ledger CSV export exists');
  assert.ok(src.includes("captureServer() + '/dashboard'"), 'healthy green capture line opens local dashboard');
  assert.ok(src.includes('function maybeAutoReloadResultMissing(') && src.includes('reloadGate'), 'result-missing auto-reload uses bounded reloadGate');
  assert.ok(src.includes('autoReload: true') && src.includes('!live.autoReload'), 'bounded auto-reload resumes cleanly while user pauses stay paused');
});

test('panel UI polish: semantic pill, global focus-visible, Escape dialog, Trophies button, chunked settings, and 2-step clear', () => {
  assert.ok(src.includes("var pill = el('button', 'pill hide', '🎣')"), 'collapsed pill is a focusable <button>');
  assert.ok(src.includes('button:focus-visible,.pill:focus-visible,[role="button"]:focus-visible'), 'global green :focus-visible outline exists');
  assert.ok(src.includes("e.key === 'Escape' && trophyPopOpen") && src.includes("'role', 'dialog'"), 'trophy viewer supports dialog semantics and Escape close');
  assert.ok(src.includes("uiIcon('trophy'") && src.includes('trophy-bar') && src.includes('trophyRowCount'), 'labeled Trophy cards row replaces the header icon');
  assert.ok(src.includes('logHead.append(logLabel, logCsvBtn, logToggle)'), 'CSV and scope toggles stay in the log header');
  assert.ok(!src.includes('logHead.append(logLabel, logTrophiesBtn'), 'the old header trophy button is gone');
  assert.ok(src.includes("chainToggle.style.color = state.chain ? '#5ad18b'"), 'chainToggle renders green active color when on');
  assert.ok(src.includes("daysKept === 1 ? ' day kept' : ' days kept'"), 'singular day pluralization fixed');
  assert.ok(src.includes("'confirm?'") && src.includes("clearConfirmUntil"), 'destructive trophy clear requires 2-step confirmation');
  assert.ok(src.includes('.banner.success{') && src.includes("showTempBanner('downloaded '"), 'CSV download uses auto-clearing success banner');
});

test('panel critique final polish: toggle aria-labelledby, modal focus trap, inline trophy clear status, syntax hints, and deduped log', () => {
  assert.ok(src.includes("af-lbl-") && src.includes("'aria-labelledby'"), 'all settings toggles link to row labels via aria-labelledby');
  assert.ok(src.includes("pop-open") && src.includes("card.append(head, bannerEl, reloadBarEl, giftBarEl, body, trophyPop)"), 'banner, its reload action and its skip action sit under head and hide cleanly while pop-open modal expands');
  assert.ok(src.includes("trophyStatus") && src.includes("'Cleared kept trophy cards.'") && src.includes("'Cleared 24h trophy cards.'"), 'trophy clear reports inline status inside the dialog');
  assert.ok(src.includes("e.key === 'Tab'") && src.includes("button:not(:disabled)"), 'modal traps Tab/Shift+Tab inside enabled trophy dialog controls');
  assert.ok(src.includes('invalid duration') && src.includes('invalid time') && src.includes("removeAttribute('aria-invalid')"), 'stepper and clock inputs revert invalid text, clear aria-invalid, and show syntax hint');
  assert.ok(src.includes("var name = String(rawName || '').trim()"), 'profile prompt trims leading/trailing whitespace');
  assert.ok(src.includes("'View 24-hour ' + cell.name + ' trophy cards'") && src.includes("'View 24-hour Shiny and Golden trophy cards'"), 'clickable trophy triggers expose descriptive aria-labels');
  assert.ok(src.includes("daysKept + dayWord") && !src.includes("daysKept + dayWord +\n        (trophyCounts"), 'logMeta and logTotal avoid duplicating shiny/golden and day counts');
});

test('panel trophy lightbox preview, compact rarity rows, modern dark scrollbars, and viewport scroll cap', () => {
  assert.ok(src.includes('scrollbar-width:thin') && src.includes('::-webkit-scrollbar-thumb') && src.includes('::-webkit-scrollbar-button{display:none'), 'panel Shadow DOM styles custom dark scrollbars without OS white bars or arrows');
  assert.ok(src.includes('max-height:calc(100vh - 70px);overflow-y:auto'), 'panel body caps height cleanly on shorter screens');
  assert.ok(src.includes("el('button', 'trophy-item')") && src.includes('trophy-badges') && src.includes('TIER_COLORS[rec.rarity]'), 'trophy rows are compact semantic buttons with color-coded rarity/variant pills');
  assert.ok(src.includes('function openTrophyLightbox(') && src.includes('trophy-lightbox') && src.includes('trophy-lb-stage'), 'clicking a trophy row opens a clean card-only lightbox overlay');
  assert.ok(src.includes('trophyLightboxUrl'), 'lightbox tracks its own object URL separately from list thumbnails');
});

test('panel clears stale reload/info banners on start, resume, user stop, and session recovery', () => {
  assert.ok(src.includes('function clearBannerState('), 'central banner reset helper exists');
  const d = src.slice(src.indexOf('function dispatch(fact)'), src.indexOf('/* -------------------------------------------------------- wake lock'));
  assert.ok(d.includes("a.type === 'startCore' || a.type === 'resumeCore'") && d.includes("fact.reason === 'user'") && d.includes('clearBannerState()'), 'dispatch clears stale banners on accepted start/resume and user stop');
  assert.ok(src.includes("showTempBanner(interruptedNotice, 'success', 8000)"), 'auto-resumed reload notice expires automatically instead of pinning forever');
  const p = src.slice(src.indexOf('function postSessionRow'), src.indexOf('function captureDiag'));
  assert.ok(p.includes("else if (banner === 'session log offline"), 'successful session POST clears a prior session-log-offline banner');
  assert.ok(src.includes("{ id: 'Epic', label: 'EPI' }") && src.includes('function chimeKindFor('), 'Epic cards are saved, filterable, and now trigger the chime');
  assert.ok(src.includes('FISH_ATLAS_PACKS') && src.includes('function resolveTrophySprite(') && src.includes('image-rendering:pixelated'), 'trophy rows resolve crisp Base/Shiny pixel-art sprites from lofi.town texture packs with clean lightbox preview');
  assert.ok(!src.includes('Save image') && !src.includes('lofi-card'), 'lightbox keeps Photo-3 card-only preview without Next/Save buttons or HTML mock cards');
});

test('Phase 2 impeccable polish: tokens, bottomInset, accordion, inline prompts, full-row toggles, and Lightbox nav/pill', () => {
  assert.ok(src.includes('--af-bg:') && src.includes('--af-accent:'), 'Shadow DOM defines CSS design tokens');
  assert.ok(src.includes('bottomInset: 88') && src.includes('calc(100vh - 180px)'), 'panel reserves bottom-corner clearance for game music/focus bars');
  assert.ok(src.includes('accordionSections.forEach'), 'Tier-2 folds operate as a single-open accordion');
  assert.ok(src.includes('function showInlinePrompt(') && !src.includes('window.confirm(') && !src.includes('window.prompt('), 'replaces blocking OS dialogs with inline Shadow DOM prompt');
  assert.ok(src.includes('function bindRowTap('), 'all setting toggle rows share full-row clickability');
  assert.ok(src.includes("'ArrowLeft'") && src.includes("'ArrowRight'") && src.includes('trophy-lb-meta') && src.includes('trophy-lb-nav'), 'lightbox adds card metadata pill, arrow navigation, and Tab trap');
  assert.ok(src.includes('prefers-reduced-motion:reduce'), 'panel respects reduced-motion preferences');
});

test('chime tiers: Epic+ and variants sound, plain Rare is silent, eviction protection stays narrower', () => {
  const start = src.indexOf('var CHIME_PROFILES');
  const end = src.indexOf('function isTrophyCatchRow(');
  assert.ok(start > 0 && end > start, 'chime helpers have stable boundaries');
  const sandbox = {};
  vm.runInNewContext(src.slice(start, end) + '\nthis.api = { CHIME_PROFILES, chimeKindFor, isProtectedTrophyRow };', sandbox);
  const api = sandbox.api;

  assert.equal(api.chimeKindFor(null), null);
  for (const rarity of ['Rare', 'Uncommon', 'Common', 'Unknown']) {
    assert.equal(api.chimeKindFor({ rarity }), null, rarity + ' is silent');
  }
  assert.equal(api.chimeKindFor({ rarity: 'Epic' }), 'epic');
  assert.equal(api.chimeKindFor({ rarity: 'Legendary' }), 'legendary');
  assert.equal(api.chimeKindFor({ rarity: 'Secret' }), 'secret');
  assert.equal(api.chimeKindFor({ rarity: 'Halloween' }), 'halloween');
  assert.equal(api.chimeKindFor({ rarity: 'Christmas' }), 'christmas');
  assert.equal(api.chimeKindFor({ rarity: 'Rare', shiny: true }), 'shiny', 'a shiny Rare is still a variant');
  assert.equal(api.chimeKindFor({ rarity: 'Epic', golden: true }), 'golden');
  assert.equal(api.chimeKindFor({ rarity: 'Legendary', shiny: true }), 'legendary', 'a higher base tier keeps its motif');
  assert.equal(api.chimeKindFor({ rarity: 'Christmas', shiny: true }), 'christmas');

  assert.equal(api.isProtectedTrophyRow({ rarity: 'Epic' }), false, 'ordinary Epics still evict first');
  assert.equal(api.isProtectedTrophyRow({ rarity: 'Legendary' }), true);
  assert.equal(api.isProtectedTrophyRow({ rarity: 'Rare', shiny: true }), true);

  const motifs = Object.keys(api.CHIME_PROFILES).map((key) => api.CHIME_PROFILES[key].notes.join(','));
  assert.equal(new Set(motifs).size, motifs.length, 'every tier has a distinct motif');
  assert.deepEqual(Object.keys(api.CHIME_PROFILES).sort(),
    ['christmas', 'epic', 'golden', 'halloween', 'legendary', 'secret', 'shiny']);

  assert.match(src, /var kind = chimeKindFor\(row\);\s*if \(kind\) playCatchChime\(kind\)/, 'onCatch uses the tier gate');
  assert.match(src, /fish\(\)\.onCatchCue = function \(row\) \{\s*var kind = chimeKindFor\(row\);\s*if \(kind\) playCatchChime\(kind\);/, 'the early cue uses the same tier gate');
  assert.match(src, /if \(!row \|\| !row\.catchCued\)/, 'onCatch does not replay a cue the core already sounded');
  assert.ok(src.includes('window.__panel.previewChime ='), 'each motif can be auditioned');
  assert.ok(src.includes("playCatchChime('legendary', true)"), 'enabling the toggle previews Legendary without waiting for a catch');

  const card = src.slice(src.indexOf('function isTrophyCatchRow('), src.indexOf('function unlockAudio('));
  assert.doesNotMatch(card, /row\.rarity === 'Rare'/, 'plain Rare is not a saved trophy card');
  assert.match(card, /isEventRarity\(row\.rarity\)/, 'event fish are saved as trophy cards');
  assert.ok(src.includes("{ id: 'event', label: 'HAL/CHR' }"), 'one combined event tab exists');
  assert.ok(src.includes("if (filter === 'event') return isEventRarity(rec.rarity);"), 'event tab filters both event rarities');
  const tierBlock = src.slice(src.indexOf('tierCells.forEach(function (cell)'), src.indexOf('logMeta.classList.add'));
  assert.ok(tierBlock.includes("cell.name !== 'Epic' && cell.name !== 'Legendary' && cell.name !== 'Secret'"), 'EPI/LEG/SEC cells open trophy filters');
  assert.ok(tierBlock.includes("cell.name === 'Halloween' || cell.name === 'Christmas'"), 'HAL and CHR cells open the combined event filter');
  assert.ok(tierBlock.includes("var target = eventCell ? 'event' : cell.name;"), 'both event cells reuse the existing event tab');
  assert.ok(tierBlock.includes('openTrophyPop(target)'), 'the event cells are clickable and keyboard-operable');
});

test('chime tiers migrate, persist, and gate independently behind the master switch', () => {
  const start = src.indexOf('var CHIME_TIER_KEYS');
  const end = src.indexOf('var audioCtx = null;');
  assert.ok(start > 0 && end > start, 'chime tier helpers have stable boundaries');
  const sandbox = {};
  vm.runInNewContext(src.slice(start, end) + '\nthis.api = { CHIME_TIER_KEYS, chimeTierPrefs, chimeAllowed };', sandbox);
  const api = sandbox.api;
  const allOn = Object.fromEntries(api.CHIME_TIER_KEYS.map((kind) => [kind, true]));
  const allOff = Object.fromEntries(api.CHIME_TIER_KEYS.map((kind) => [kind, false]));
  assert.deepEqual(Object.assign({}, api.chimeTierPrefs(undefined, true)), allOn,
    'old rareChime:true enables all seven tiers');
  assert.deepEqual(Object.assign({}, api.chimeTierPrefs(undefined, false)), allOff,
    'old rareChime:false stays silent');
  assert.deepEqual(Object.assign({}, api.chimeTierPrefs({ legendary: true }, false)),
    Object.assign({}, allOff, { legendary: true }), 'a stored tier map wins over the legacy boolean');
  assert.equal(api.chimeAllowed(true, { legendary: true }, 'legendary'), true);
  assert.equal(api.chimeAllowed(true, { legendary: true }, 'secret'), false, 'a disabled tier is silent');
  assert.equal(api.chimeAllowed(false, allOn, 'legendary'), false, 'the master switch gates every tier');
  assert.match(src, /if \(!force && !chimeAllowed\(rareChimePref, rareChimeTiers, kind\)\) return;/, 'playCatchChime uses the tier gate unless force-auditioning');
  assert.match(src, /rareChimeTiers: Object\.assign\(\{\}, rareChimeTiers\)/, 'tier choices are persisted');
  assert.match(src, /chimeTierPrefs\(p\.rareChimeTiers, !!p\.rareChime\)/, 'loadPrefs migrates the old boolean');
  assert.match(src, /prefs\.rareChimeTiersStored = !!\(p\.rareChimeTiers && typeof p\.rareChimeTiers === 'object'\)/, 'loadPrefs remembers whether a tier map was already stored');
  assert.match(src, /if \(!anyTier && !rareChimeTiersStored\)/, 'only a first-ever enable fills all seven tiers');
  assert.match(src, /rareChimeTiersStored = true;[\s\S]{0,120}window\.__panel\.rareChimeTiers/, 'editing a tier marks the map as deliberate');
});

function trophyLbClockHarness() {
  const idleFns = src.slice(src.indexOf('function clearTrophyLbIdle()'), src.indexOf('function onPanelBlur()'));
  const closeFn = src.slice(src.indexOf('function closeTrophyLightbox()'), src.indexOf('function trophyMissingDetails('));
  const openFn = src.slice(src.indexOf('function openTrophyLightbox('), src.indexOf('function closeTrophyPop('));
  const wireStart = src.indexOf('    // A pointer resting on the card or the dock');
  const wireEnd = src.indexOf('    trophyLbKeep.addEventListener', wireStart);
  assert.ok(idleFns && closeFn && openFn && wireStart > 0 && wireEnd > wireStart, 'the lightbox timer and pointer handlers have stable boundaries');

  const idleMs = Number((src.match(/var LB_IDLE_MS = (\d+);/) || [])[1]);
  assert.equal(idleMs, 3000, 'the behavioral clock uses the shipped idle window');

  function fakeEl() {
    const handlers = Object.create(null);
    const classes = new Set();
    return {
      classList: {
        add(...names) { names.forEach((name) => classes.add(name)); },
        remove(...names) { names.forEach((name) => classes.delete(name)); },
        contains(name) { return classes.has(name); },
        toggle(name, force) {
          if (force) classes.add(name); else classes.delete(name);
          return classes.has(name);
        }
      },
      attrs: Object.create(null),
      addEventListener(type, fn) { (handlers[type] || (handlers[type] = [])).push(fn); },
      emit(type, event) { (handlers[type] || []).forEach((fn) => fn(event || {})); },
      setAttribute(name, value) { this.attrs[name] = String(value); },
      contains(node) { return node === this; },
      focus() {}
    };
  }

  const lightbox = fakeEl();
  const card = fakeEl();
  const dock = fakeEl();
  const ui = { trophyLightbox: lightbox, trophyLbStage: card, trophyLbFoot: dock };

  // The hint and close timers are disabled below, so the idle timer is the only one scheduled.
  let now = 0;
  let timer = null;
  function clockSetTimeout(fn, ms) { timer = { at: now + ms, fn }; return 1; }
  function clockClearTimeout() { timer = null; }
  function advance(ms) {
    const until = now + ms;
    while (timer && timer.at <= until) {
      const { at, fn } = timer;
      timer = null;
      now = at;
      fn();
    }
    now = until;
  }

  const sandbox = {
    LB_IDLE_MS: idleMs,
    trophyLightboxOpen: false,
    trophyLbHover: false,
    trophyLbIdleTimer: null,
    trophyLightboxIdx: 0,
    trophyLightboxSlide: '',
    trophyLightboxReturnEl: null,
    trophyLbHintTimer: null,
    trophyLbCloseTimer: null,
    trophyCurrentRows: [{}],
    trophyLbStage: card,
    trophyLbFoot: dock,
    trophyLightbox: lightbox,
    ui,
    root: { activeElement: null },
    document: { activeElement: null },
    setTimeout: clockSetTimeout,
    clearTimeout: clockClearTimeout,
    renderTrophyLightbox() {},
    revokeLightboxUrl() {},
    reducedMotion() { return true; }
  };

  vm.runInNewContext(
    [idleFns, closeFn, openFn, src.slice(wireStart, wireEnd),
      'this.api = { openTrophyLightbox: openTrophyLightbox, closeTrophyLightbox: closeTrophyLightbox };'].join('\n'),
    sandbox
  );

  const api = sandbox.api;
  function visible() {
    return !lightbox.classList.contains('chrome-idle') && dock.attrs['aria-hidden'] !== 'true';
  }
  return {
    card,
    dock,
    advance,
    visible,
    open() {
      api.openTrophyLightbox(0);
      assert.equal(visible(), true, 'the chrome starts visible');
    },
    close() { api.closeTrophyLightbox(); },
    reopen() { api.openTrophyLightbox(0); },
    hovered() { return sandbox.trophyLbHover; },
    isOpen() { return sandbox.trophyLightboxOpen; }
  };
}

test('lightbox chrome auto-hides without hiding or closing the card', () => {
  assert.ok(src.includes('var LB_IDLE_MS = 3000;'), 'the idle window is three seconds');
  assert.ok(src.includes('var LB_BLUR_MS = 1500;'), 'unfocus has a short grace period');
  assert.match(src, /function armTrophyLbIdle\(/, 'the idle timer is a named helper');
  assert.match(src, /function showTrophyLbChrome\(/, 'the reveal path is a named helper');
  assert.match(src, /classList\.toggle\('chrome-idle', hidden\)/, 'one class owns the hidden chrome state');
  assert.ok(src.includes('.trophy-lightbox.chrome-idle .trophy-lb-nav,.trophy-lightbox.chrome-idle .trophy-lb-dock'), 'nav and the whole dock share the idle rule');
  assert.ok(src.includes("ui.trophyLbFoot.setAttribute('aria-hidden'"), 'Keep, Download and Close leave the accessibility tree with the dock');
  assert.ok(!src.includes('.trophy-lb-meta{opacity:0'), 'metadata no longer hides on its own');
  assert.ok(src.includes('visibility:hidden;pointer-events:none'), 'hidden chrome cannot be clicked or focused');
  assert.match(src, /getComputedStyle\(b\)\.visibility !== 'hidden'/, 'the Tab trap skips hidden chrome');
  assert.match(src, /if \(e\.target !== trophyLightbox\)/, 'only the backdrop closes the lightbox');
  assert.ok(src.includes('trophyLbFoot: trophyLbFoot'), 'the auto-hide owns the dock reference');
  assert.ok(src.includes('var trophyLbHover = false;') && src.includes('dockFocused'), 'one hover flag plus dock focus keep it visible');
  assert.ok(!src.includes('trophyLbDockHover') && !src.includes('trophyLbCardHover'), 'the duplicate card/dock flags are gone');
  assert.match(src, /\[trophyLbFoot, trophyLbStage\]\.forEach[\s\S]{0,300}pointerenter[\s\S]{0,160}setTrophyLbHover\(true\)[\s\S]{0,300}pointerleave[\s\S]{0,160}setTrophyLbHover\(false\)/, 'the card and dock share the hover path');
  const closeLb = src.slice(src.indexOf('function closeTrophyLightbox()'), src.indexOf('function trophyMissingDetails('));
  assert.match(closeLb, /trophyLbHover = false;/, 'closing clears the hover state');
  const openLb = src.slice(src.indexOf('function openTrophyLightbox('), src.indexOf('function closeTrophyPop('));
  assert.match(openLb, /trophyLbHover = false;/, 'reopening starts a fresh, un-hovered dock');
  assert.match(src, /window\.addEventListener\('blur', onPanelBlur\)/, 'window blur starts the short hide timer');
  assert.match(src, /window\.removeEventListener\('blur', onPanelBlur\)/, 'unmount removes the blur listener');
});

test('the real card and dock handlers restart the idle window from hover and leave', () => {
  for (const surface of ['card', 'dock']) {
    const run = trophyLbClockHarness();
    run.open();
    run.advance(1000);
    run[surface].emit('pointerenter');
    run.advance(3500);
    assert.equal(run.visible(), true, surface + ' hover outlives the open timer and its own idle window');
    run[surface].emit('pointerleave');
    run.advance(2999);
    assert.equal(run.visible(), true, surface + ' leave starts a fresh idle window');
    run.advance(1);
    assert.equal(run.visible(), false, surface + ' leave hides exactly one idle window later');
  }
});

test('card-to-dock hand-off never hides the chrome, and reopen resets hover', () => {
  const run = trophyLbClockHarness();
  run.open();
  run.card.emit('pointerenter');
  run.advance(1500);
  run.card.emit('pointerleave');
  run.dock.emit('pointerenter');
  assert.equal(run.hovered(), true, 'the dock takes over the hover state');
  run.advance(3000);
  assert.equal(run.visible(), true, 'the card-to-dock hand-off never hides the chrome');
  run.dock.emit('pointerleave');
  run.advance(2999);
  assert.equal(run.visible(), true, 'dock leave starts its own fresh window');
  run.advance(1);
  assert.equal(run.visible(), false, 'dock leave hides one idle window later');

  run.card.emit('pointerenter');
  run.advance(500);
  assert.equal(run.hovered(), true, 'the card is hovered before the close');
  run.close();
  assert.equal(run.hovered(), false, 'close clears hover');
  assert.equal(run.isOpen(), false, 'close closes the lightbox');
  run.reopen();
  assert.equal(run.hovered(), false, 'reopen starts without hover');
  assert.equal(run.visible(), true, 'reopen shows the chrome');
  run.advance(2999);
  assert.equal(run.visible(), true, 'reopen waits a full idle window');
  run.advance(1);
  assert.equal(run.visible(), false, 'reopen hides on the normal idle schedule');
});

test('chime voices stay soft, short, distinct and filtered', () => {
  const start = src.indexOf('var CHIME_PROFILES');
  const end = src.indexOf('function isTrophyCatchRow(');
  assert.ok(start > 0 && end > start, 'chime profiles have stable boundaries');
  const sandbox = {};
  vm.runInNewContext(src.slice(start, end) + '\nthis.api = CHIME_PROFILES;', sandbox);
  const profiles = sandbox.api;
  for (const [kind, p] of Object.entries(profiles)) {
    assert.ok(['sine', 'triangle'].includes(p.wave), kind + ' avoids harsh waveforms');
    assert.ok(p.notes.every((f) => f >= 300 && f <= 2000), kind + ' stays in a comfortable register');
    assert.ok(p.step > 0 && p.tail > 0.2 && p.tail <= 0.7, kind + ' stays short');
    assert.ok(p.gain <= 0.06, kind + ' is quiet enough to layer');
    assert.ok(p.cutoff > 0 && p.cutoff <= 8000, kind + ' has a low-pass ceiling');
  }
  assert.ok(profiles.shiny.echo && profiles.shiny.echo.detune < 0, 'Shiny has a quiet detuned second voice');
  assert.match(src, /ctx\.createDynamicsCompressor\(\)/, 'all motifs share a compressor ceiling');
  assert.match(src, /filter\.type = 'lowpass'/, 'notes are low-passed');
  assert.ok(!/type = 'square'|type = 'sawtooth'/.test(src), 'no harsh oscillator type is introduced');
});

test('event chimes are bell-shaped and the tier chips are neutral glass with full labels', () => {
  const start = src.indexOf('var CHIME_PROFILES');
  const end = src.indexOf('function isTrophyCatchRow(');
  const sandbox = {};
  vm.runInNewContext(src.slice(start, end) + '\nthis.api = CHIME_PROFILES;', sandbox);
  const profiles = sandbox.api;

  assert.ok(src.includes('partials?: Array<{ mul: number, gain: number, tail?: number }>'), 'the engine documents simultaneous overtones');
  assert.ok(src.includes('profile.partials.forEach'), 'partials are scheduled for every note that has them');
  assert.ok(src.includes('playChimeTone(ctx, out, freq * p.mul'), 'a partial is the fundamental times its ratio, not a melody note');
  assert.ok(Array.isArray(profiles.halloween.partials) && profiles.halloween.partials.length >= 2, 'Halloween has bell partials');
  assert.ok(Array.isArray(profiles.christmas.partials) && profiles.christmas.partials.length >= 2, 'Christmas has bell partials');
  assert.deepEqual(Array.from(profiles.halloween.notes), [329.63, 440.00, 523.25], 'Halloween tolls an A-minor shape');
  assert.deepEqual(Array.from(profiles.christmas.notes), [659.25, 523.25], 'Christmas keeps its E5→C5 ding-dong');
  assert.notDeepEqual(profiles.halloween.notes, profiles.christmas.notes, 'the event motifs stay distinct');
  assert.equal(profiles.halloween.shimmer.freq, 1046.50, 'Halloween keeps a quiet high shimmer');
  assert.equal(profiles.christmas.bass.freq, 130.81, 'Christmas gets a low C3 support');

  assert.ok(src.includes("var CHIME_TIER_SHORT = {"), 'the visible chip labels are a separate short map');
  assert.ok(src.includes("epic: 'EPI', legendary: 'LEG', secret: 'SEC', golden: 'GOL'"), 'the four base tiers use the three-letter game shorthand');
  assert.ok(src.includes("shiny: 'SHI', halloween: 'HAL', christmas: 'CHR'"), 'the variant and event tiers use the three-letter shorthand');
  assert.ok(src.includes("legendary: 'Legendary', secret: 'Secret', golden: 'Golden'"), 'the full names stay available for accessibility');
  assert.ok(src.includes("shiny: 'Shiny', halloween: 'Halloween', christmas: 'Christmas'"), 'the full event names stay available');
  assert.match(src, /tierBtn\.setAttribute\('aria-label', CHIME_TIER_LABELS\[kind\] \+ ' catch chime'\)/, 'every short chip carries the full accessible name');
  assert.ok(src.includes('grid-template-columns:repeat(3,minmax(0,1fr))'), 'three columns fit the short labels without wrapping');
  assert.match(src, /\.chime-tier\{[^}]*background:linear-gradient\(145deg,rgba\(255,255,255,\.075\)[^}]*var\(--af-glass-control\)/, 'every tier chip carries the glass gradient');
  assert.match(src, /\.chime-tier\{[^}]*border:1px solid var\(--af-stroke\)[^}]*box-shadow:var\(--af-highlight\)[^}]*backdrop-filter:blur\(12px\) saturate\(1\.1\)/, 'the chip uses the shared stroke, highlight and 12px blur');
  assert.ok(src.includes('.chime-tier:focus-visible{outline:2px solid rgba(90,209,139,.72)'), 'the chip has a keyboard focus ring');
  assert.ok(src.includes('.chime-tier:hover{') && src.includes('transform:translateY(-1px)'), 'hovering lifts the chip by one pixel');
  assert.ok(src.includes('border-color:rgba(255,255,255,.30)') && src.includes('color:#f2f6f9'), 'the selected chip is brighter neutral glass');
  assert.ok(!src.includes('.chime-tier.on::before'), 'the selected chip has no dot');
  assert.match(src, /\.chime-tier\.on\{[^}]*background:linear-gradient\(145deg,rgba\(255,255,255,\.16\)/, 'the selected state keeps the glass gradient');
  assert.ok(!src.includes('border-color:rgba(126,231,199,.46)') && !src.includes('color:#b7f5d6'), 'the mint selected state is gone');
  assert.match(src, /@supports \(\(not \(backdrop-filter: blur\(1px\)\)\) or \(-moz-appearance:none\)\)\{[\s\S]*?background-color:rgba\(18,22,28,\.96\)!important/, 'the no-blur fallback keeps the chip opaque');
  assert.ok(!src.includes('background:rgba(90,209,139,.16)'), 'the saturated green fill is gone');
});

test('the alternate voices are louder, longer and still soft, and the volume math is bounded', () => {
  const start = src.indexOf('var CHIME_PROFILES_ALT');
  const end = src.indexOf('function chimeVoice(');
  assert.ok(start > 0 && end > start, 'the alternate profiles have stable boundaries');
  const sandbox = {};
  vm.runInNewContext(src.slice(start, end) + '\nthis.api = CHIME_PROFILES_ALT;', sandbox);
  const alt = sandbox.api;
  assert.deepEqual(Object.keys(alt).sort(), ['christmas', 'epic', 'shiny'], 'only the three named tiers change');
  for (const [kind, p] of Object.entries(alt)) {
    assert.ok(['sine', 'triangle'].includes(p.wave), kind + ' avoids harsh waveforms');
    assert.ok(p.tail > 0.3 && p.tail <= 1.2, kind + ' rings longer but stays short');
    assert.ok(p.gain > 0.05 && p.gain <= 0.075, kind + ' is louder without becoming a shout');
    assert.ok(p.cutoff > 0 && p.cutoff <= 9000, kind + ' keeps a low-pass ceiling');
  }
  assert.ok(alt.shiny.gain > 0.038, 'Shiny is no longer the quietest motif in the set');
  assert.deepEqual(Array.from(alt.shiny.notes), [1318.51, 1760.00, 2637.02], 'Shiny rises through three glass notes');
  assert.ok(alt.shiny.echo && alt.shiny.echo.detune < 0, 'Shiny keeps its octave echo');
  assert.ok(alt.epic.attack >= 0.05 && alt.epic.bass, 'Epic swells in over a low fifth');
  assert.equal(alt.epic.tail, 1.10);
  assert.ok(alt.christmas.strikes.length >= 6, 'Christmas is sleigh bells, not one doorbell');
  assert.deepEqual(Array.from(alt.christmas.notes), [659.25, 523.25], 'the warm E5→C5 bell still carries the motif');

  assert.match(src, /strikes\.forEach/, 'strikes are scheduled by the shared renderer');
  assert.match(src, /threshold\.setValueAtTime\(-14/, 'the compressor no longer squashes a louder voice');
  assert.match(src, /comp\.ratio\.setValueAtTime\(2\.5/);
  assert.ok(src.includes("'Chime volume'"), 'the volume row exists');
  assert.ok(!src.includes("'Chime style'") && !src.includes('prefs.chimeStyle'), 'the style choice is removed, not hidden');
  assert.ok(src.includes('chimeVolume: chimeVolumePref'), 'the volume persists');
  assert.ok(src.includes('function auditionChime(') && src.includes("['shiny', 'epic', 'christmas']"), 'the permanent voice set auditions in order');
  assert.ok(src.includes('playCatchChime(kind, true)'), 'the audition bypasses the tier switch');

  const vStart = src.indexOf('function chimeVolumeGain(');
  const vEnd = src.indexOf('\n  }', vStart);
  assert.ok(vStart > 0 && vEnd > vStart);
  const vol = {};
  vm.runInNewContext('var chimeVolumePref = 100;\n' + src.slice(vStart, vEnd + 4) + '\nthis.f = chimeVolumeGain; this.set = function (v) { chimeVolumePref = v; };', vol);
  assert.equal(vol.f(), 1, 'default is unity');
  vol.set(60); assert.equal(vol.f(), 0.6, 'the floor is 60%');
  vol.set(180); assert.equal(vol.f(), 1.8, 'the ceiling is 180%');
  vol.set(500); assert.equal(vol.f(), 1.8, 'an out-of-range stored value is clamped');
  vol.set('nonsense'); assert.equal(vol.f(), 1, 'a corrupt stored value falls back to unity');
});

test('the chime volume row is a 60-180 step-5 slider with a numeric value and reset', () => {
  assert.ok(src.includes("chimeVolRange.type = 'range'"), 'the volume control is a native range input');
  assert.ok(src.includes("chimeVolRange.min = '60'") && src.includes("chimeVolRange.max = '180'") && src.includes("chimeVolRange.step = '5'"), 'the slider is bounded to 60-180 in steps of 5');
  assert.ok(src.includes("chimeVolRange.setAttribute('aria-valuetext', chimeVolumePref + ' percent')"), 'the slider exposes a spoken percent value');
  assert.ok(src.includes("chimeVolRange.addEventListener('change'"), 'a committed change persists the level');
  assert.ok(src.includes("chimeVolRange.addEventListener('dblclick'"), 'double-click resets the level');
  assert.ok(src.includes('chimeVolumePref = 100;'), 'the reset lands on 100 percent');
  assert.ok(src.includes("'.chime-vol-num{") && src.includes("'.chime-vol-range{"), 'the slider and its numeric readout have dedicated styles');
  assert.ok(src.includes('--vol-pct') && src.includes("style.setProperty('--vol-pct'"), 'the track fill is driven by the committed percentage');
  assert.ok(src.includes('syncChimeControls(false)'), 'drag frames do not announce through the live status');
  assert.ok(!src.includes('chimeVolDown') && !src.includes('bumpChimeVolume'), 'the minus/plus stepper is gone');
  assert.ok(src.includes('Math.round(chimeVol / 5) * 5'), 'stored values are normalised to the slider step');
});

test('the atlas still indexes frames but the viewer builds no custom strip', () => {
  assert.match(src, /Object\.keys\(frames\)\.sort\(function \(a, b\) \{[\s\S]{0,140}numeric: true/, 'atlas keys are read in natural numeric order');
  assert.match(src, /index\[mapKey\] = \{ pngUrl: pngUrl, frame: fr, frames: \[fr\] \}/, 'the first frame seeds one retained frame list');
  assert.match(src, /slot\.frames\.indexOf\(fr\) < 0[\s\S]{0,80}slot\.frames\.push\(fr\)/, 'every distinct frame is retained');
});

test('the action block, trophy row and capture viewer carry the glass pass and the star surgery', () => {
  assert.match(src, /\.meters\{display:grid;grid-template-columns:1fr 1fr;gap:6px/, 'the stat tiles are a 2x2 grid');
  assert.ok(src.includes('.m.hero{'), 'the timer tile is the accent tile');
  assert.ok(src.includes("meters.firstElementChild.classList.add('hero')"));
  assert.ok(src.includes('.primary::after') && src.includes('radial-gradient(120px circle at var(--mx'), 'the actions carry a pointer sheen');
  assert.ok(src.includes('.trophy-bar::before') && src.includes('.trophy-bar:hover .trophy-bar-count'), 'the trophy row has a spotlight and a glowing count');
  assert.ok(src.includes('function wireSpecular(') && src.includes('function specularMove('), 'one shared pointer listener');
  assert.ok(src.includes("style.setProperty('--mx'"), 'the listener writes CSS variables only');
  assert.ok(src.includes("if (typeof requestAnimationFrame !== 'function') return;"), 'no rAF in a DOM-less test takes the cheap exit');
  assert.ok(src.includes('.gift-skip') && src.includes("'Skip box'"), 'the gift hold has a real skip button');
  assert.ok(src.includes('giftBarEl') && src.includes('ui.giftBar.classList.toggle'), 'the skip bar only shows during a gift hold');
  assert.ok(src.includes('typeof f.skipGift'), 'the button releases the hold through the core');
  assert.ok(src.includes("'shiny-star/star1': 'ui:star1'") && src.includes("'shiny-star/star7': 'ui:star7'"), 'all seven twinkle frames are indexed');
  assert.ok(!src.includes('function resolveUiSprite('), 'the dead sprite resolver is gone');
  assert.ok(src.includes('function trophyStarAssets(') && src.includes('steps(7)'), 'the seven frames become one animated strip');
  assert.ok(src.includes('function prepareTrophyStar(') && src.includes('function mountTrophyStar('), 'the capture is matched and scrubbed in memory');
  assert.ok(src.includes('Math.round(w * 0.2)') && src.includes('minScore: 0.72'), 'the search range covers the real 60 px star and refuses weak matches');
  assert.ok(src.includes('if (!fix || !fix.ok) return;'), 'a low-confidence match never gets a blind overlay');
  assert.ok(src.includes('frameIdx * fix.assets.w') && src.includes('brightLuma'), 'the download composites the measured brightest frame');
  assert.ok(src.includes('.trophy-star{') && src.includes('@keyframes trophy-star-twinkle'), 'the overlay uses the game twinkle');
  assert.ok(src.includes("star.style.setProperty('--star-rest'") && src.includes("setProperty('--star-w'"), 'pixel offsets keep the twinkle frame-aligned');
  assert.ok(src.includes('.trophy-star{animation:none!important'), 'reduced motion freezes the star on one frame');
  assert.ok(src.includes('background-position:var(--star-rest) 0'), 'the frozen frame is the measured brightest one');

});

test('the star strip covers the widest star at the 1024 capture cap', () => {
  assert.ok(src.includes('At the 1024 px capture cap a star can be 20% wide'), 'the strip comment names the current cap');
  assert.ok(!src.includes('A stored capture is at most 480 px wide'), 'the stale 480 px assumption is gone');
  const m = src.match(/At the 1024 px capture cap[\s\S]{0,200}var scale = (\d+);/);
  assert.ok(m, 'the star strip scale is explicit');
  const starFrame = 20; // the game atlas frame width
  const maxStar = Math.round(1024 * 0.2);
  assert.ok(starFrame * Number(m[1]) >= maxStar, 'the strip source covers a 20% star at the cap: ' + maxStar + 'px');
});

test('the labeled Trophy cards row sits above Catch history and keeps the CSV action in the header', () => {
  assert.ok(src.includes("var trophyRowBtn = el('button', 'trophy-bar')"), 'the row is a real button');
  assert.ok(src.includes("uiIcon('trophy'") && src.includes("el('span', 'trophy-bar-label', 'Trophy cards')"), 'the row names itself');
  assert.ok(src.includes("el('span', 'trophy-bar-count', '0')"), 'the count has a visible badge');
  assert.ok(src.includes('body.appendChild(trophyRowBtn)'), 'the row is mounted above Catch history');
  assert.ok(src.includes("trophyRowBtn.addEventListener('click', function () { openTrophyPop('all'); })"), 'the row opens the viewer');
  assert.ok(src.includes("logCsvBtn.addEventListener('click', downloadLedgerCsv)"), 'CSV still works from the header');
  assert.ok(!src.includes('logTrophiesBtn'), 'the old header icon button is fully removed');
});

test('glass tokens keep the panel translucent with a readable fallback', () => {
  assert.ok(src.includes('--af-bg:rgba(17,23,28,.82)'), 'the ordinary glass token exists');
  assert.ok(src.includes('--af-glass-strong:rgba(17,23,28,.94)'), 'the readable chrome token exists');
  assert.ok(src.includes('--af-glass-control:rgba(17,23,28,.72)'), 'small chrome has its own glass token');
  assert.ok(src.includes('--af-scrim:rgba(6,10,14,.64)'), 'the flat viewer scrim has an explicit token');
  assert.ok(src.includes('--af-stroke:rgba(255,255,255,.16)'), 'glass surfaces share a hairline');
  assert.ok(src.includes('--af-shadow:0 18px 48px rgba(0,0,0,.50)'), 'the outer surface shadow is a token');
  assert.ok(src.includes('--af-shadow-sm:0 10px 28px rgba(0,0,0,.44)'), 'the pill shadow is a token');
  assert.ok(src.includes('backdrop-filter:blur(16px) saturate(1.15)'), 'the card gets a real glass blur');
  assert.ok(!/\.trophy-pop\{[^}]*backdrop-filter/.test(src), 'the popover does not blur the card behind it');
  assert.ok(src.includes('@supports ((not (backdrop-filter: blur(1px))) or (-moz-appearance:none))'), 'unsupported browsers and Firefox get an opaque fallback');
  assert.match(src, /\.card\{[^}]*box-shadow:var\(--af-shadow\),var\(--af-highlight\)/, 'the card uses the shared shadow/highlight tokens');
  assert.match(src, /\.pill\{[^}]*background:var\(--af-glass\)[^}]*box-shadow:var\(--af-shadow-sm\),var\(--af-highlight\)/, 'the pill uses the smaller glass/shadow tokens');
  assert.match(src, /\.trophy-lb-clipped-note\{[^}]*backdrop-filter:blur\(12px\)/, 'the clipped-capture note is frosted like the other lightbox chrome');
  assert.match(src, /@supports \(\(not \(backdrop-filter: blur\(1px\)\)\) or \(-moz-appearance:none\)\)\{[^\n]*\.trophy-lb-clipped-note/, 'the clipped note has a no-blur fallback');
  assert.ok(!src.includes('backdrop-filter:blur(8px) saturate(1.08)'), 'the viewer no longer blurs the game behind it');
  assert.match(src, /\.trophy-lightbox\{position:fixed;inset:0;z-index:20;background:var\(--af-scrim\);backdrop-filter:none/, 'the viewer uses the flat dim scrim');
  assert.ok(!src.includes('transition:all'), 'motion stays compositor-friendly');
});

test('viewer, surfaces and tier controls share the new motion and accessibility chrome', () => {
  assert.ok(src.includes('--af-fast:120ms') && src.includes('--af-base:180ms'), 'motion tokens are explicit');
  assert.ok(src.includes('function setSectionOpen('), 'accordion opening is measured rather than display:none');
  assert.ok(src.includes('.secbody.is-open{'), 'the accordion has an open height state');
  assert.match(src, /function setSectionOpen\([\s\S]{0,1400}rows\.classList\.add\('is-open'\)[\s\S]{0,260}rows\.style\.maxHeight = rows\.scrollHeight \+ 'px'/, 'the open height is measured from the content');
  assert.match(src, /function setSectionOpen\([\s\S]{0,2200}transitionend[\s\S]{0,260}maxHeight = 'none'/, 'the measured height is released after the transition');
  assert.ok(src.includes('max-height:0;opacity:0;overflow:hidden;pointer-events:none;transition:max-height'), 'the closed accordion animates rather than using display:none');
  assert.ok(src.includes("rows.setAttribute('inert', '')") && src.includes("rows.setAttribute('aria-hidden', 'true')"), 'closed accordion controls start out of the tab order');
  assert.match(src, /rows\.toggleAttribute\('inert', !open\)[\s\S]{0,100}setAttribute\('aria-hidden'/, 'the measured accordion keeps its hidden controls inaccessible');
  assert.ok(src.includes('function trophyLayout('), 'a read-only layout probe exists');
  assert.ok(!src.includes('trophyLightboxStageCurrent'), 'the obsolete stage guard is gone');
  assert.ok(src.includes('.trophy-pop.opening{'), 'the trophy popover fades/scales in');
  assert.ok(src.includes('.trophy-lightbox.lb-opening{') && src.includes('.trophy-lightbox.lb-closing{'), 'the viewer has enter and close motion');
  assert.ok(src.includes('.trophy-lb-shot.slide-next') && src.includes('.trophy-lb-shot.slide-prev'), 'directional card slides exist');
  assert.ok(src.includes('prefers-reduced-motion:reduce'), 'reduced motion is respected');
  assert.ok(src.includes('trophy-lb-hint') && src.includes('trophyLbHintSeen'), 'a first-open keyboard hint exists');
  assert.ok(src.includes('.chime-tiers{') && src.includes('.chime-tier.on{'), 'the chime-tier grid has visible selected states');
  assert.match(src, /\.chev\{[^}]*font-size:11px[^}]*transition:transform var\(--af-fast\)/, 'the accordion chevron uses the motion token at the type floor');
  assert.match(src, /\.trophy-lightbox\.lb-closing\{[^}]*var\(--af-base\)/, 'lightbox close uses the base motion token');
  assert.match(src, /\.trophy-lb-dock\{[^}]*var\(--af-base\)/, 'the lightbox dock uses the base motion token');
  assert.match(src, /\.trophy-lightbox\.chrome-idle[^}]*var\(--af-base\)/, 'auto-hide uses the base motion token');
  for (const rule of [
    '.pill:hover{', '.pill:active{',
    '.ver.update:hover{', '.ver.update:active{', '.ver.update:focus-visible{',
    '.perfbox:hover{', '.perfbox:active{',
    '.capture[role="button"]:hover{', '.capture[role="button"]:active{',
    '.logmeta.clickable:hover,.tier.clickable:hover{',
    '.logmeta.clickable:active,.tier.clickable:active{',
  ]) assert.ok(src.includes(rule), 'control state exists: ' + rule);
  assert.ok(src.includes('.ver.update{') && src.includes('min-height:28px'), 'the update chip meets the 28px target floor');
  assert.match(src, /\.inline-prompt-in\{[^}]*min-height:28px/, 'the inline prompt input meets the 28px target floor');
  assert.match(src, /\.val\{[^}]*min-height:28px/, 'the numeric input meets the 28px target floor');
  assert.ok(!/font-size:(?:9|10|10\.5)px|min-height:24px|width:24px;height:24px/.test(src), 'there is no sub-11px label or 24px target left behind');
  assert.match(src, /#af-pip\.preview #af-pip-stage\{[^}]*border-radius:0/, 'the PiP game stage has square corners inside the browser window frame');
  assert.match(src, /\.af-pip-toast-sub\{font-size:11px/, 'the PiP toast sub-label uses the 11px floor');
  assert.ok(!src.includes('Closes when you return to the game tab'), 'the PiP copy no longer promises auto-close on return');
  assert.ok(!src.includes('back on the lofi.town tab'), 'the auto-close banner is gone');
  assert.ok(src.includes('Stays on when you return to the game tab'), 'the PiP copy states that it stays on');
  assert.ok(src.includes('stays on when you return to this tab'), 'the toggle tooltip and status say it stays on');
  assert.match(src, /#af-pip-controls\{[^}]*opacity:0[^}]*pointer-events:none/, 'PiP controls auto-hide while the PiP window is unfocused');
  assert.ok(src.includes('#af-pip.win-focus #af-pip-controls,#af-pip:hover #af-pip-controls,#af-pip:focus-within #af-pip-controls{opacity:1;transform:none;pointer-events:auto}'), 'PiP controls show on PiP focus, hover or keyboard focus');
  assert.match(src, /#af-pip-chip\{[^}]*padding:4px 7px[^}]*background:rgba\(10,14,19,\.68\)[^}]*text-shadow:0 1px 1px/, 'the phase chip is compact readable glass');
  assert.match(src, /#af-pip-chip\{[^}]*font-size:11px/, 'the phase chip keeps the 11px type floor');
  assert.match(src, /#af-pip-controls button\{[^}]*width:28px;height:28px[^}]*border-radius:50%/, 'PiP controls are 28px round glass icon buttons');
  assert.ok(src.includes('#af-pip-controls button[hidden]{display:none}'), 'hidden PiP buttons (Reload game) stay out of the layout');
  assert.match(src, /#af-pip-controls button svg\{[^}]*fill:currentColor/, 'PiP button icons are filled SVG glyphs');
  assert.ok(src.includes("createElementNS('http://www.w3.org/2000/svg', 'svg')"), 'the PiP buttons use inline SVG, not label text');
  assert.ok(!/pipEls\.(viewToggle|pauseBtn|stopBtn|reloadBtn)\.textContent/.test(src), 'PiP buttons carry no text labels');
  assert.ok(src.includes("pipWindowFocused(pipWin)) cls += ' win-focus'"), 'renderPip mirrors the PiP window focus into win-focus');
  assert.ok(!src.includes('syncPipFocus') && !src.includes('wrap.classList.toggle'), 'renderPip is the only writer of the PiP root class');
  assert.match(src, /#af-pip\.fallback #af-pip-view-toggle\{display:none\}/, 'the fallback card hides the Focus/Full toggle');
  assert.match(src, /#af-pip-toast\{[^}]*bottom:44px/, 'the PiP toast sits above the control strip');
  assert.match(src, /var PIP_FROZEN_MS = 5000;/, 'the frozen warning uses a 5 s wall clock');
  assert.match(src, /\.trophy-actions \.icon\{font-size:11px/, 'trophy action labels use the 11px floor');
  assert.ok(!src.includes('opacity .18s ease') && !src.includes('transform .18s ease'), 'lightbox chrome uses motion tokens rather than hard-coded times');
  assert.match(src, /if \(e\.key === 'ArrowLeft'\)[\s\S]{0,220}trophyLightboxSlide = 'prev'/, 'keyboard previous gets the directional slide');
  assert.match(src, /if \(e\.key === 'ArrowRight'\)[\s\S]{0,220}trophyLightboxSlide = 'next'/, 'keyboard next gets the directional slide');

  assert.match(src, /var missing = trophyMissingNode\(rec, rec\.captureClipped/, 'a missing or clipped card reaches the placeholder directly');
  assert.match(src, /img\.onerror = function \(\) \{[\s\S]{0,420}trophyMissingNode\(rec, 'Card screenshot could not be read\.'\)/, 'a broken saved image reaches the missing-card state');
  assert.match(src, /resolveTrophySprite\(rec\)\.then\(function \(spriteUrl\)[\s\S]{0,2400}\.catch\(function \(\)/, 'a rejected list thumbnail fallback reaches the placeholder');
});

test('motion transitions stay on paint properties, with only the measured heights excepted', () => {
  const cssStart = src.indexOf('var CSS = [');
  const cssEnd = src.indexOf("].join('\\n');", cssStart);
  assert.ok(cssStart > 0 && cssEnd > cssStart, 'the panel CSS has stable boundaries');
  const css = src.slice(cssStart, cssEnd);
  // The shared control transition is referenced by name; resolve it before checking parts.
  const ctlToken = /--af-ctl:([^;']+)/.exec(css);
  assert.ok(ctlToken, 'the shared control transition is defined once');
  const ctl = ctlToken[1].trim();
  assert.match(ctl, /\btransform\b/, 'the shared control transition still presses');
  const rules = [];
  const ruleRe = /([^{}]+)\{([^{}]*transition\s*:[^{};]+)\}/g;
  let match;
  while ((match = ruleRe.exec(css))) {
    const value = /transition\s*:\s*([^;}]+)/.exec(match[2]);
    if (value) rules.push({ selector: match[1].trim(), value: value[1].trim() });
  }
  assert.ok(rules.length >= 10, 'the panel still has hover/press motion');
  const paint = ['opacity', 'transform', 'color', 'background-color', 'border-color'];
  const bad = [];
  rules.forEach(function (rule) {
    const value = rule.value.indexOf('var(--af-ctl)') >= 0
      ? rule.value.replace('var(--af-ctl)', ctl)
      : rule.value;
    value.split(',').forEach(function (part) {
      const prop = part.trim().split(/\s+/)[0];
      if (paint.indexOf(prop) >= 0) return;
      // The accordion and the card view swap are the two measured-height exceptions.
      if (rule.selector.indexOf('.secbody') >= 0 && prop === 'max-height') return;
      if (rule.selector.indexOf('.card.view-anim') >= 0 && prop === 'height') return;
      // visibility is a discrete focus gate with zero duration, not painted motion.
      if (prop === 'visibility' && /\bvisibility\s+0s\b/.test(part)) return;
      bad.push(rule.selector + ' -> ' + part.trim());
    });
  });
  assert.deepEqual(bad, [], 'every animated transition property is paint-only or a measured height');
  assert.ok(src.includes('/* motion: transitions animate paint properties only'), 'the rule is documented beside the tokens');
});

test('the trophy view animates the measured card height and clears the list only after the fade', () => {
  const swap = src.slice(src.indexOf('function swapCardView('), src.indexOf('function retargetCardView('));
  assert.ok(swap.length > 0, 'the view swap helper is present');
  assert.match(swap, /reducedMotion\(\)/, 'reduced motion takes the instant path');
  assert.match(swap, /getBoundingClientRect\(\)\.height/, 'the starting height is measured');
  assert.match(swap, /classList\.add\('view-anim'\)/, 'the animated class is applied before the swap');
  assert.match(swap, /transitionend/, 'the animation end is observed');
  assert.match(swap, /setTimeout\(finish, 260\)/, 'a timeout settles a transition that never reports');
  assert.match(src, /\.card\.view-anim\{transition:height var\(--af-base\)/, 'the height uses the base motion token');
  const retarget = src.slice(src.indexOf('function retargetCardView('), src.indexOf('function closeTrophyPop('));
  assert.ok(retarget.length > 0, 'the late list paint re-aims the running transition');

  const close = src.slice(src.indexOf('function closeTrophyPop('), src.indexOf('function matchesTrophyFilter('));
  const deferredAt = close.indexOf('var finishClose = function () {');
  const swapAt = close.indexOf('swapCardView(');
  const clearAt = close.indexOf("ui.trophyList.textContent = ''");
  assert.ok(deferredAt > 0 && swapAt > deferredAt, 'the closing swap passes a deferred finish');
  assert.ok(clearAt > deferredAt, 'the rows stay painted until the closing fade finishes');
  assert.ok(close.indexOf('revokeTrophyUrls()') > deferredAt, 'object URLs survive the fade too');
  assert.ok(close.indexOf("ui.trophyPop.classList.add('closing')") > 0, 'the popover keeps its fade');
  assert.ok(src.includes("item.classList.add('enter')"), 'rows animate in once per open');
  assert.ok(src.includes('trophyListFresh = false'), 'the row entrance is not replayed per filter or keystroke');
});

test('swapCardView animates the measured height and takes the instant path without motion', () => {
  const fnSrc = src.slice(src.indexOf('function swapCardView('), src.indexOf('function retargetCardView('));
  assert.ok(fnSrc.length > 0, 'the view swap helper has stable boundaries');

  function harness(reduced) {
    let tall = false;
    const classes = new Set();
    const listeners = {};
    const frames = [];
    let done = 0;
    const card = {
      style: {},
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c),
      },
      getBoundingClientRect: () => ({ height: tall ? 900 : 600 }),
      addEventListener: (type, fn) => { listeners[type] = fn; },
      removeEventListener: (type) => { delete listeners[type]; },
      offsetHeight: 1,
    };
    const sandbox = {
      ui: { card },
      cardViewAnim: null,
      cardViewTimer: null,
      reducedMotion: () => reduced,
      requestAnimationFrame: (cb) => { frames.push(cb); },
      setTimeout,
      clearTimeout,
      Math,
      console,
    };
    vm.runInNewContext(fnSrc + '\nthis.api = { swapCardView };', sandbox);
    return {
      sandbox,
      card,
      classes,
      listeners,
      frames,
      done: () => done,
      run: () => sandbox.api.swapCardView(() => { tall = true; }, () => { done++; }),
    };
  }

  const animated = harness(false);
  animated.run();
  assert.ok(animated.classes.has('view-anim'), 'the animated class is applied');
  assert.equal(animated.card.style.height, '600.00px', 'the card is frozen at its starting height');
  animated.frames.forEach((cb) => cb());
  assert.equal(animated.card.style.height, '900.00px', 'the measured target height is set on the next frame');
  assert.equal(animated.done(), 0, 'the swap is not finished while the transition runs');
  animated.listeners.transitionend({ target: animated.card, propertyName: 'height' });
  assert.equal(animated.card.style.height, '', 'the inline height is released when the transition ends');
  assert.ok(!animated.classes.has('view-anim'), 'the animated class is removed');
  assert.equal(animated.done(), 1, 'the after-work runs exactly once');
  assert.ok(!animated.listeners.transitionend, 'the listener is detached');

  const instant = harness(true);
  instant.run();
  assert.equal(instant.done(), 1, 'reduced motion applies the swap immediately');
  assert.equal(instant.card.style.height, undefined, 'reduced motion never freezes a height');
  assert.ok(!instant.classes.has('view-anim'), 'reduced motion never animates');
});

test('Lucide static paths are inlined and used without a CDN, icon font or runtime package', () => {
  const start = src.indexOf('var UI_ICONS = {');
  const end = src.indexOf('function fillIcon(');
  assert.ok(start > 0 && end > start, 'the icon map has stable boundaries');
  const sandbox = {};
  vm.runInNewContext(src.slice(start, end) + '\nthis.api = UI_ICONS;', sandbox);
  const icons = sandbox.api;

  const used = Array.from(src.matchAll(/uiIcon\('([^']+)'/g), (m) => m[1]);
  assert.ok(used.length >= 10, 'the panel uses the icon set');
  used.forEach((name) => assert.ok(icons[name], 'missing Lucide path: ' + name));
  for (const name of ['play_arrow', 'pause', 'stop', 'refresh', 'schedule', 'trophy', 'download',
    'tune', 'monitor_heart', 'flag', 'chevron_right', 'chevron_left', 'close',
    'remove', 'image_not_supported']) {
    assert.ok(icons[name], 'badge action icon exists: ' + name);
  }
  assert.ok(src.includes("min.appendChild(uiIcon('remove', 'sm'))"), 'collapse uses a minimize icon');
  assert.ok(src.includes("uiIcon('image_not_supported', 'sm')"), 'missing thumbnails use an inline icon');
  assert.match(src, /trophyRowCount\.textContent = String\(savedTotal\)/, 'the trophy row count is visible at zero');
  assert.ok(src.includes("document.createElementNS('http://www.w3.org/2000/svg', 'svg')"), 'icons are real inline SVG');
  assert.ok(src.includes("setAttribute('aria-hidden', 'true')"), 'decorative icons are hidden from screen readers');
  assert.ok(src.includes('lucide.dev/license'), 'the vendored icon license is documented in source');
  assert.ok(!src.includes('MS_ICONS') && !src.includes('Material Symbols'), 'the Material Symbols path set is gone');
  assert.ok(src.includes('stroke-width:1.75'), 'Lucide icons are stroked rather than filled at small sizes');
  assert.ok(!/https?:\/\/(api\.iconify\.design|fonts\.googleapis\.com)/.test(src), 'no runtime icon network request');
});

test('missing and clipped trophy cards show the viewer placeholder; the list keeps species art', () => {
  assert.match(src, /var clipped = !!\(meta && meta\.clipped\);/, 'the clipped state is resolved before storage');
  assert.match(src, /blob: clipped \? null : \(blob \|\| null\)/, 'a clipped capture does not store its cut PNG');
  assert.match(src, /captureError: clipped \? 'edge-clipped' : \(\(blob \|\| artClipped\) \? null : String\(reason \|\| 'no-png'\)\)/, 'the clipped reason is recorded without pretending a PNG exists, and an art-trimmed frame is not an error');
  assert.ok(src.includes('if (!rec.blob && !rec.captureClipped) missing++'), 'clipped cards are not counted as missing screenshots');
  assert.ok(src.includes('captureMeta: meta ?'), 'clipped capture diagnostics are still stored');
  assert.ok(src.includes('captureClipped'), 'the viewer can identify a clipped record');
  assert.ok(src.includes('rec.blob && !rec.captureClipped'), 'the list never renders a blob for a clipped record');
  assert.ok(src.includes('No card screenshot saved; showing species art instead.'), 'the list keeps species art for a failed capture');
  assert.match(src, /trophyCounts\.missing/, 'the HUD counts missing screenshots');
  assert.match(src, /trophy-lb-dock/, 'metadata and actions share one glass dock');
  assert.match(src, /trophy-lb-missing-note/);
  const lb = src.slice(src.indexOf('function paintTrophyLightboxArt('), src.indexOf('function renderTrophyLightbox('));
  const missing = src.slice(src.indexOf('function trophyMissingDetails('), src.indexOf('function buildTrophyBadges('));
  assert.match(lb, /No card screenshot saved/);
  assert.match(lb, /trophyMissingNode/, 'a missing capture uses the shared placeholder');
  assert.match(missing, /trophy-lb-missing-label/);
  assert.match(lb, /rec\.captureClipped/, 'clipped records are identified from capture metadata');
  assert.doesNotMatch(lb, /trophySpriteFallback/, 'the viewer never paints species art');
  assert.match(lb, /Card capture reached the screen edge; no screenshot saved\./);
  assert.doesNotMatch(lb, /Card art was clipped/, 'the viewer has no species-art fallback note');
});

test('trophy chrome is settled: no permanent tier boxes, no full-row hover wash, anchored nav and a wrapping pill', () => {
  assert.ok(src.includes('.tier.clickable{padding:0}'), 'clickable tier keeps its layout without a box or vertical offset');
  assert.ok(src.includes('.body>*{flex:none}'), 'body rows cannot be flex-shrunk into clipped text');
  assert.ok(!src.includes('.tier.clickable{background'), 'clickable tiers have no permanent selected-looking fill');
  assert.ok(src.includes('.tier.clickable span{text-decoration:underline'), 'clickable tier has a hover-independent affordance');
  assert.ok(!src.includes('.row.tappable:hover{background'), 'toggle rows no longer wash the whole row on hover');
  assert.ok(src.includes('.row.tappable:hover .icon'), 'the switch still shows hover feedback');
  assert.ok(src.includes('function bindRowTap('), 'full-row click behavior is preserved');
  assert.ok(src.includes('width:min(94vw,660px)'), 'lightbox shell anchors nav to a fixed stage, not the viewport edge');
  assert.match(src, /\.trophy-lb-shell\{[^}]*height:min\(92vh,784px\)/, 'the shell height is fixed so dock wrap cannot move the stage');
  assert.match(src, /\.trophy-lb-row\{[^}]*justify-content:center/, 'the nav and stage row is centred inside the shell');
  assert.match(src, /\.trophy-lb-nav\.hide\{display:flex;visibility:hidden;pointer-events:none\}/, 'a hidden nav keeps its 36px slot without accepting pointers');
  assert.ok(!src.includes('.trophy-lb-nav.hide{display:none}'), 'a hidden nav no longer collapses its slot');
  assert.ok(src.includes('trophyLbShell.append(trophyLbRow, trophyLbFoot, trophyLbHint)'), 'the stage, dock and hint stay siblings');
  assert.ok(!src.includes('trophyLbShell.append(trophyLbRow, trophyLbHint, trophyLbFoot)'), 'the hint is never between the stage and the dock');
  assert.ok(src.includes('@media (max-height:720px){.trophy-lb-hint{display:none!important}}'), 'the hint is hidden where it would overflow the fixed shell');
  assert.match(src, /\.trophy-lb-stage\{[^}]*flex:0 0 auto;[^}]*aspect-ratio:4\/5;max-height:74vh/, 'the stage is one fixed 4:5 box');
  assert.ok(!src.includes('.trophy-lb-img.trophy-sprite'), 'the viewer has no species-art sprite rule');
  assert.match(src, /var TROPHY_CARD_REF_H = 465;/, 'the placeholder uses the 465px reference height');
  assert.ok(!src.includes('--trophy-card-h'), 'the old card-height variable is gone');
  assert.match(src, /\.trophy-lb-dock\{[^}]*position:relative;z-index:2/, 'the dock is inside the centred stage and meta group');
  assert.match(src, /\.trophy-lb-hint\{[^}]*position:absolute;top:8px;left:50%;transform:translateX\(-50%\)/, 'the hint is pinned above the group, away from the dock');
  assert.ok(!src.includes('trophySpriteFallback'), 'the viewer has no species-art fallback');
  assert.ok(!src.includes('trophyLightboxStageCurrent'), 'the obsolete stage guard is gone');
  assert.ok(!src.includes('min-width:140px;min-height:140px'), 'the duplicate 140px sprite rule is gone');
  assert.ok(src.includes('.trophy-lb-dock{') && src.includes('max-width:calc(100% - 32px)'), 'the dock can wrap and leaves room for close');
  assert.ok(src.includes('.trophy-lb-missing{') && src.includes('aspect-ratio:4/5'), 'missing capture is a card-shaped placeholder');
});

test('the chime controls keep their disabled styling and persistence wiring', () => {
  assert.ok(src.includes('.chime-tier:disabled{'), 'disabled tiers are visibly greyed');
  assert.match(src, /rareChimeTiers\[kind\] = !rareChimeTiers\[kind\]/, 'the click edits only the tier choice');
  assert.match(src, /rareChimeTiers: Object\.assign\(\{\}, rareChimeTiers\)/, 'the stored tier map is copied, not cleared, by the master');
});

test('panel keyboard and search wiring stay on descendants', () => {
  assert.ok(src.includes("wrap.addEventListener('keydown'"), 'the panel binds its own shortcuts on a descendant, before the host stop');
  assert.match(src, /trophySearch\.addEventListener\('input'/, 'the search input keeps its own input handler');
});

test('the chime master disables all seven tiers and restores the stored choices', () => {
  const fn = src.slice(src.indexOf('function syncChimeTierButtons('), src.indexOf('function render()'));
  const kinds = ['epic', 'legendary', 'secret', 'golden', 'shiny', 'halloween', 'christmas'];
  const labels = {
    epic: 'Epic', legendary: 'Legendary', secret: 'Secret', golden: 'Golden',
    shiny: 'Shiny', halloween: 'Halloween', christmas: 'Christmas'
  };
  const short = {
    epic: 'EPI', legendary: 'LEG', secret: 'SEC', golden: 'GOL',
    shiny: 'SHI', halloween: 'HAL', christmas: 'CHR'
  };
  const stored = {
    epic: true, legendary: false, secret: true, golden: false,
    shiny: true, halloween: false, christmas: true
  };
  const tiers = Object.assign({}, stored);
  const buttons = {};
  kinds.forEach(function (kind) {
    const classes = new Set();
    buttons[kind] = {
      disabled: false,
      attrs: {},
      title: '',
      classList: {
        toggle: function (name, force) {
          if (force) classes.add(name); else classes.delete(name);
          return classes.has(name);
        },
        contains: function (name) { return classes.has(name); }
      },
      getAttribute: function (name) { return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null; },
      setAttribute: function (name, value) { this.attrs[name] = String(value); },
      hasClass: function (name) { return classes.has(name); }
    };
  });
  const sandbox = {
    ui: { chimeTierButtons: buttons },
    rareChimePref: false,
    rareChimeTiers: tiers,
    CHIME_TIER_KEYS: kinds,
    CHIME_TIER_LABELS: labels,
    CHIME_TIER_SHORT: short
  };
  vm.runInNewContext(fn + '\nthis.sync = syncChimeTierButtons;', sandbox);

  sandbox.sync();
  kinds.forEach(function (kind) {
    const btn = buttons[kind];
    assert.equal(btn.disabled, true, kind + ' is disabled while the master is off');
    assert.equal(btn.attrs['aria-disabled'], 'true', kind + ' exposes the disabled state');
    assert.equal(btn.attrs['aria-pressed'], 'false', kind + ' does not claim to be selected');
    assert.equal(btn.attrs['aria-label'], labels[kind] + ' catch chime', kind + ' keeps its full accessible name');
    assert.equal(btn.textContent, short[kind], kind + ' keeps its short visible label');
    assert.equal(btn.hasClass('on'), false, kind + ' loses its selected styling');
    assert.equal(btn.title, 'turn on Rare catch chime first', kind + ' names the fix');
    assert.equal(tiers[kind], stored[kind], kind + ' keeps its stored choice while disabled');
  });

  sandbox.rareChimePref = true;
  sandbox.sync();
  kinds.forEach(function (kind) {
    const btn = buttons[kind];
    assert.equal(btn.disabled, false, kind + ' is enabled again');
    assert.equal(btn.attrs['aria-disabled'], 'false');
    assert.equal(btn.hasClass('on'), stored[kind], kind + ' restores exactly its stored styling');
    assert.equal(btn.attrs['aria-pressed'], stored[kind] ? 'true' : 'false', kind + ' restores exactly its pressed state');
    assert.equal(btn.attrs['aria-label'], labels[kind] + ' catch chime', kind + ' keeps the full accessible name');
    assert.equal(btn.textContent, short[kind], kind + ' keeps the short visible label');
    assert.match(btn.title, /audition and toggle the /, kind + ' restores its action title');
  });
  assert.deepEqual(tiers, stored, 'the master cycle preserves the mixed stored map exactly');
});

test('typing "betta" in the panel never reaches a document-level game hotkey listener', () => {
  const start = src.indexOf("['pointerdown', 'pointerup', 'click'");
  const end = src.indexOf("if (host) host.addEventListener('contextmenu'", start);
  assert.ok(start > 0 && end > start, 'the host isolation block has stable boundaries');
  const block = src.slice(start, end);
  assert.ok(block.includes("'keydown', 'keyup', 'keypress'"), 'all three keyboard events are isolated');

  const host = {
    handlers: Object.create(null),
    capture: Object.create(null),
    addEventListener: function (type, fn, capture) {
      this.capture[type] = !!capture;
      (this.handlers[type] || (this.handlers[type] = [])).push(fn);
    }
  };
  vm.runInNewContext(block, { host });

  const game = { keydown: 0, keyup: 0, keypress: 0 };
  const gameHandlers = Object.create(null);
  const doc = {
    addEventListener: function (type, fn) {
      (gameHandlers[type] || (gameHandlers[type] = [])).push(fn);
    }
  };
  Object.keys(game).forEach(function (type) {
    doc.addEventListener(type, function () { game[type] += 1; });
    assert.ok(host.handlers[type] && host.handlers[type].length, type + ' is stopped at the panel host');
    assert.equal(host.capture[type], false, type + ' is bubble-phase, so panel handlers run first');
  });

  let shortcuts = 0;
  function panelShortcut() { shortcuts += 1; }
  function dispatch(type, key) {
    const event = {
      type: type,
      key: key,
      cancelBubble: false,
      stopPropagation: function () { this.cancelBubble = true; }
    };
    panelShortcut(event);
    (host.handlers[type] || []).forEach(function (fn) { fn(event); });
    if (!event.cancelBubble) (gameHandlers[type] || []).forEach(function (fn) { fn(event); });
  }

  for (const key of 'betta') {
    dispatch('keydown', key);
    dispatch('keypress', key);
    dispatch('keyup', key);
  }

  assert.equal(shortcuts, 15, 'the panel descendant receives all five keystrokes before the host stop');
  assert.deepEqual(game, { keydown: 0, keyup: 0, keypress: 0 },
    'the document-level game hotkey listener receives nothing while "betta" is typed');

  const control = { type: 'keydown', key: 'b', cancelBubble: false, stopPropagation: function () {} };
  (gameHandlers.keydown || []).forEach(function (fn) { fn(control); });
  assert.equal(game.keydown, 1, 'the fake document listener is live, so the zero above is meaningful');
});

test('a recent Flow reload offers Continue Flow without posting a second row', () => {
  const hb = src.slice(src.indexOf('function liveHeartbeat()'), src.indexOf('function checkInterrupted'));
  assert.match(hb, /mode: state\.mode/, 'the heartbeat records the mode');
  assert.match(hb, /fishingMs: state\.fishingMs/, 'the heartbeat records exact elapsed fishing time');
  assert.match(hb, /catchCount: state\.catchCount/, 'the heartbeat records the exact catch count');
  assert.match(hb, /startedAt: state\.startedAt/, 'the heartbeat records the original start');
  assert.match(hb, /pauseReason: state\.pauseReason/, 'the heartbeat records why a paused run is paused, so a result-missing hold survives an external reload');
  assert.match(hb, /at: Date\.now\(\)/, 'and when it was written');

  const check = src.slice(src.indexOf('function checkInterrupted()'), src.indexOf('/* -------------------------------------------------------------- DOM'));
  assert.ok(check.includes('FLOW_RESUME_WINDOW_MS'), 'continuation is bounded by a recency window');
  assert.match(check, /live\.mode === 'flow'/, 'only Flow runs are offered back');
  assert.ok(check.includes("'Continue Flow'") && check.includes("'Start fresh'"), 'the inline choice has both outcomes');
  const ok = check.slice(check.indexOf('onOk: function () {'), check.indexOf('onCancel: function () {'));
  assert.ok(ok.includes('restore: { fishingMs: fishingMs, catchCount: catchCount, startedAt: startedAt }'), 'Continue restores the run');
  assert.ok(!ok.includes('postSessionRow('), 'Continue does not post a second reload row');
  assert.ok(ok.includes("'Flow continued · '"), 'Continue says what was restored');
  const cancel = check.slice(check.indexOf('onCancel: function () {'), check.indexOf("return 'flow interrupted"));
  assert.ok(cancel.includes("postSessionRow('reload', minutes, catches, startedAt)"), 'Start fresh posts the interrupted row once');
  assert.match(cancel, /dispatch\(\{ type: 'start', at: Date\.now\(\) \}\)/, 'Start fresh begins a clean run');
});

const AUTO_RELOAD_AUTO = src.slice(src.indexOf('function maybeAutoReloadResultMissing(status)'), src.indexOf('/** The profile picker'));
// The hold predicate the reload path keys off, sliced alone so the vm gets the real rule.
const AUTO_RELOAD_NOW = (function () {
  const at = src.indexOf('function resultMissingNow()');
  const end = src.indexOf('function versionLabel()');
  return src.slice(at, end).trim();
})();
const STALL_REPAIR = (function () {
  const at = src.indexOf('stallExhausted: function ()');
  const end = src.indexOf('wakeLock: function ()', at);
  return src.slice(at, end).replace(/,\s*$/, '');
})();
const DAY_KEY = src.slice(src.indexOf('function dayKey(d)'), src.indexOf('async function loadToday()')).trim();
const AUTO_RELOAD_HEARTBEAT = src.slice(src.indexOf('function liveHeartbeat()'), src.indexOf('function checkInterrupted()'));
const AUTO_RELOAD_CHECK = src.slice(src.indexOf('function checkInterrupted()'), src.indexOf('/* -------------------------------------------------------------- DOM'));

function autoReloadHarness(mode, durationMs, opts) {
  const T0 = (opts && typeof opts.t0 === 'number') ? opts.t0 : 1_800_000_000_000;
  const runMode = mode || 'flow';
  const runMs = durationMs || 600_000;
  let now = T0 + runMs;
  let state = Session.createState({ mode: runMode });
  const rows = [];
  const prompts = [];
  const banners = [];
  const reloads = [];
  const travel = [];
  let lastSeatSnapshot = null;
  const store = new Map();
  const receiptReloads = [];
  const tabStore = new Map();
  if (!(opts && opts.tabId === null)) tabStore.set('autofish.tab.v1', (opts && opts.tabId) || 'tab-test');
  const RealDate = Date;
  function FakeDate(value) {
    return arguments.length ? new RealDate(value) : new RealDate(now);
  }
  FakeDate.now = function () { return now; };
  FakeDate.prototype = RealDate.prototype;
  const fakeSessionStorage = {
    getItem: function (key) { if (opts && opts.storageBlocked) throw new Error('blocked'); return tabStore.has(key) ? tabStore.get(key) : null; },
    setItem: function (key, value) { if (opts && opts.storageBlocked) throw new Error('blocked'); tabStore.set(key, value); },
    removeItem: function (key) { if (opts && opts.storageBlocked) throw new Error('blocked'); tabStore.delete(key); }
  };
  const fakePerformance = {
    getEntriesByType: function (type) {
      return type === 'navigation' ? [{ type: (opts && opts.navType) || 'navigate' }] : [];
    }
  };

  function replaceState(next) {
    Object.keys(state).forEach(function (key) { delete state[key]; });
    Object.assign(state, next);
  }
  function readJSON(key, fallback) {
    return store.has(key) ? JSON.parse(store.get(key)) : fallback;
  }
  function writeJSON(key, value) { store.set(key, JSON.stringify(value)); }
  function postSessionRow(reason, minutes, catches, startedAt) {
    rows.push({ reason: reason, minutes: minutes, catches: catches, startedAt: startedAt || state.startedAt });
  }
  let persistNow = function () {};
  function dispatch(action) {
    const out = Session.reduce(state, action);
    replaceState(out.state);
    (out.actions || []).forEach(function (a) {
      if (a.type === 'sessionRow') postSessionRow(a.reason, a.minutes, a.catches, undefined);
      if (a.type === 'persist') persistNow();
    });
    return out;
  }

  const sandbox = {
    state: state,
    baseTodayMs: 0,
    banner: '',
    lastStall: null,
    autoReloadAt: 0,
    reloadBlocked: false,
    reloadFailed: false,
    pendingContinue: null,
    LIVE_KEY: 'autofish.live',
    returnSpotPref: 'vivid-swamp-marlins-rear',
    seated: false,
    scene: (opts && opts.scene) || null,
    travelSpots: function () {
      return {
        'vivid-swamp-marlins-rear': {
          id: 'vivid-swamp-marlins-rear',
          zoneLabel: 'Vivid Swamp',
          label: 'Vivid Swamp seat',
          menuLabel: "Vivid Swamp (Marlin's rear)",
        },
        'last-seat': {
          id: 'last-seat',
          dynamic: true,
          zoneLabel: null,
          label: 'last seat',
          menuLabel: 'Last seat',
        },
      };
    },
    resolveReturnSpot: function (id) {
      return sandbox.travelSpots()[id] || null;
    },
    RELOAD_GUARD_KEY: 'autofish.reloads',
    REPAIR_BREAKER_KEY: 'autofish:repair-breaker:v1',
    REPAIR_BREAKER_MS: 10 * 60_000,
    SOFT_REPAIR_WAIT_MS: 2000,
    softRepair: null,
    continueMode: 'ask',
    document: { visibilityState: 'visible', wasDiscarded: !!(opts && opts.wasDiscarded) },
    fishingVisibleNow: function () { return true; },
    disposePip: function () {},
    markPanelDirty: function () {},
    gameReadable: function () { return true; },
    promptOnScreen: function () { return false; },
    repairHold: function () { return false; },
    RESULT_MISSING_RELOAD_GRACE_MS: 60_000,
    FLOW_RESUME_WINDOW_MS: 15 * 60_000,
    TAB_KEY: 'autofish.tab.v1',
    STORM_KEY: 'autofish.reloads.v1',
    EXTERNAL_RELOAD_WINDOW_MS: 10 * 60_000,
    EXTERNAL_RELOAD_CAP: 3,
    resumeOn: true,
    lastExternalReload: null,
    pageNavTypeCache: null,
    window: {
      __panel: { resumeAfterReload: true, autoRecover: true },
      performance: fakePerformance,
      sessionStorage: fakeSessionStorage,
      AutoFishTravel: {
        sceneLabel: function (scene) {
          return scene === 'winter-cottage' ? 'Winter Cottage' : scene === 'fishing' ? 'Fishing Pier' : scene;
        },
        sceneMapLabel: function (scene) {
          return scene === 'winter-cottage' ? null : scene === 'fishing' ? 'Fishing Pier' : null;
        }
      },
      __fish: {
        returnToSpot: function (spot, seat) {
          var rec = { type: 'start', spot: spot };
          if (seat !== undefined) rec.seat = seat;
          travel.push(rec);
          return !(opts && opts.armFails);
        },
        travelCancel: function (reason) { travel.push({ type: 'cancel', reason: reason }); return true; },
        seatState: function () { return sandbox.seated ? true : null; },
        seatSnapshot: function () { return lastSeatSnapshot; },
        findBubble: function () { return null; },
        sceneName: function () { return sandbox.scene; },
        recalibrateDial: function () { return (opts && opts.recalResult) || { ok: false }; }
      },
      AutoFishSession: {
        MAX_RETRIES: 3,
        CAST_STALL_MS: 90_000,
        reloadGate: function () {
          return (opts && opts.denyReload) ? { allow: false, times: [] } : { allow: true, times: [now] };
        }
      },
      location: { reload: function () {
        reloads.push(now);
        if (opts && opts.throwReload) throw new Error('reload refused');
      } }
    },
    Date: FakeDate,
    fish: function () { return sandbox.window.__fish; },
    localStorage: {
      getItem: function (key) { return store.has(key) ? store.get(key) : null; },
      setItem: function (key, value) { store.set(key, String(value)); },
      removeItem: function (key) { store.delete(key); }
    },
    readJSON: readJSON,
    writeJSON: writeJSON,
    loadPrefs: function () { return { continueAfterReload: sandbox.continueMode, resumeAfterReload: sandbox.continueMode !== 'off', autoRecover: true }; },
    minutesText: function (ms) { return Math.floor(ms / 60_000) + 'm'; },
    todaySessionMs: function () { return Math.max(0, (state.fishingMs || 0) - (state.carriedMs || 0)); },
    showInlinePrompt: function (cfg) { prompts.push(cfg); },
    showTempBanner: function (msg, tone) { banners.push({ msg: msg, tone: tone }); },
    postSessionRow: postSessionRow,
    // The real dialRecoveryFinding() is in the AUTO_RELOAD_AUTO slice; it reads this projection.
    detectorHealthNow: function () {
      return (opts && opts.dialFinding) ? { state: 'degraded', findings: [opts.dialFinding] } : null;
    },
    guardDiag: function () { return {}; },
    dispatch: dispatch,
    recordReceiptReload: function (reason, outcome, continued, at) {
      receiptReloads.push({ at: at, reason: reason, outcome: outcome, continued: continued !== false });
    },
    amendReceiptReload: function () {},
    persistReceiptDraft: function () {}
  };
  vm.runInNewContext(
    [AUTO_RELOAD_NOW, DAY_KEY, AUTO_RELOAD_AUTO, AUTO_RELOAD_HEARTBEAT, AUTO_RELOAD_CHECK,
      'this.repair = { ' + STALL_REPAIR + ' };',
      'this.api = { auto: maybeAutoReloadResultMissing, stall: this.repair.stallExhausted, check: checkInterrupted, tabId: tabId, pageHide: onPageHide, soft: softRepairTick };'].join('\n'),
    sandbox
  );
  persistNow = function () { sandbox.writeHeartbeat(); };

  // Build the paused result-missing state through the real session reducer.
  replaceState(Session.reduce(state, { type: 'start', at: T0 }).state);
  replaceState(Session.reduce(state, {
    type: 'tick', at: T0 + runMs, visible: true, catches: 7, errors: 0, todayMs: 0
  }).state);
  replaceState(Session.reduce(state, {
    type: 'tick', at: T0 + runMs, visible: true, catches: 7, errors: 0, todayMs: 0, resultMissing: true
  }).state);

  return {
    T0: T0,
    runMs: runMs,
    state: state,
    rows: rows,
    prompts: prompts,
    banners: banners,
    reloads: reloads,
    travel: travel,
    store: store,
    setReturnSpot: function (id) { sandbox.returnSpotPref = id; },
    setAutoRecover: function (on) { sandbox.window.__panel.autoRecover = !!on; },
    setSeatSnapshot: function (snap) { lastSeatSnapshot = snap; },
    setSeated: function (on) { sandbox.seated = !!on; },
    setScene: function (s) { sandbox.scene = s || null; },
    setResume: function (on) { sandbox.continueMode = on ? 'ask' : 'off'; },
    setContinue: function (mode) { sandbox.continueMode = mode; },
    lastExternal: function () { return sandbox.lastExternalReload; },
    storm: function () {
      try { return JSON.parse(tabStore.get('autofish.reloads.v1') || '[]').length; } catch (e) { return 0; }
    },
    tabId: function () { return sandbox.api.tabId(); },
    pageHide: function () { return sandbox.api.pageHide(); },
    receiptReloads: receiptReloads,
    // The latch stamps two clocks: resultMissingAt is the core's performance.now(), and
    // resultMissingWallAt is Date.now() at the same instant. The panel's grace may only read the
    // wall stamp, so the default fixture carries both and a test may override either.
    auto: function (over) {
      sandbox.api.auto(Object.assign({
        resultMissing: true,
        resultMissingAt: now - 60_001,
        resultMissingWallAt: now - 60_001
      }, over || {}));
    },
    check: function () { return sandbox.api.check(); },
    /** The same plain write the periodic block and persist() make after a tick. */
    heartbeat: function () { return sandbox.writeHeartbeat(); },
    setLastStall: function (ev) { sandbox.lastStall = ev; },
    now: function () { return now; },
    reset: function () { replaceState(Session.createState({ mode: runMode })); },
    dispatch: dispatch,
    window: sandbox.window,
    get banner() { return sandbox.banner; },
    /** Drive the real reducer to the spent-retry hand-off, then run the panel's repair exactly once. */
    stall: function () {
      replaceState(Session.createState({ mode: runMode }));
      replaceState(Session.reduce(state, { type: 'start', at: T0 }).state);
      replaceState(Session.reduce(state, {
        type: 'tick', at: T0 + 10_000, visible: true, catches: 7, errors: 0, todayMs: 0
      }).state);
      replaceState(Session.reduce(state, {
        type: 'tick', at: T0 + 106_000, visible: true, catches: 7, errors: 0, todayMs: 0,
        sinceBubbleMs: 106_000, sinceDialMs: 106_000
      }).state);
      state.retries = 3;                 // three retries already spent on the same stall
      state.retryAt = now - 1;
      const out = Session.reduce(state, {
        type: 'tick', at: now, visible: true, catches: 7, errors: 0, todayMs: 0,
        sinceBubbleMs: Math.max(106_000, now - T0), sinceDialMs: Math.max(106_000, now - T0)
      });
      replaceState(out.state);
      const fired = (out.actions || []).filter(function (a) { return a.type === 'stallExhausted'; });
      if (fired.length) {
        sandbox.api.stall();
        if (sandbox.softRepair) {
          now += 2001;
          sandbox.api.soft(sandbox.window.__fish.status ? sandbox.window.__fish.status() : null);
        }
      }
      return fired.length;
    }
  };
}

test('a stuck catch auto-reload continues the same run, without asking', () => {
  assert.ok(AUTO_RELOAD_AUTO.length > 0 && AUTO_RELOAD_HEARTBEAT.length > 0 && AUTO_RELOAD_CHECK.length > 0, 'the auto-reload path has stable boundaries');
  assert.match(AUTO_RELOAD_AUTO, /liveHeartbeat\(\)/, 'auto-reload writes the same heartbeat shape as every other consumer');
  assert.match(AUTO_RELOAD_AUTO, /autoRecoverOn\(\)/, 'the guard has an off switch');
  assert.doesNotMatch(AUTO_RELOAD_AUTO, /postSessionRow\(\s*'result-missing-reload'/, 'the pre-reload row is not posted');

  const run = autoReloadHarness();
  run.auto();
  assert.equal(run.reloads.length, 1, 'the result-missing lock reloads the page');
  assert.deepEqual(run.rows, [], 'the pre-reload path leaves the row to the reloaded page');
  const live = JSON.parse(run.store.get('autofish.live'));
  assert.equal(live.mode, 'flow', 'the auto heartbeat carries the mode');
  assert.equal(live.fishingMs, 600_000, 'the auto heartbeat carries exact elapsed time');
  assert.equal(live.catchCount, 7, 'the auto heartbeat carries the exact catch count');
  assert.equal(live.startedAt, run.T0, 'the auto heartbeat carries the original start');
  assert.equal(live.autoReload, true, 'the reloaded page knows this was an auto reload');
  assert.equal(live.todayMs, 600_000, 'the day total travels too, so a continued run spends the same budget');

  run.reset();
  const notice = run.check();
  assert.equal(notice, 'game reloaded after a stuck catch · run continued');
  assert.equal(run.prompts.length, 0, 'an auto-reload is a repair, not a question');
  assert.equal(run.rows.length, 0, 'the run is not over, so no row is posted');
  assert.equal(run.state.phase, 'running');
  assert.equal(run.state.startedAt, run.T0, 'the run keeps its original start');
  assert.equal(run.state.fishingMs, 600_000, 'the run keeps its exact elapsed time');
  assert.equal(run.state.catchCount, 7, 'the run keeps its catches');
  assert.equal(run.banners.length, 1, 'the panel says what happened');
  assert.match(run.banners[0].msg, /stuck catch/);

  // The new core has not caught anything yet, so its first status tick reports zero. The restored
  // session must keep the carried catches; otherwise the continuation loses the run's history.
  run.dispatch({ type: 'tick', at: run.T0 + 601_000, visible: true, catches: 0, errors: 0, todayMs: 0 });
  assert.equal(run.state.catchCount, 7, 'the fresh core tick must not erase the restored catches');

  run.dispatch({ type: 'stop', at: run.T0 + 601_000, reason: 'user' });
  assert.equal(run.rows.length, 1, 'the continued run leaves exactly one row');
  assert.deepEqual(run.rows[0], {
    reason: 'user', minutes: 10, catches: 7, startedAt: run.T0
  }, 'the single row carries the same run, not a second copy');
});

test('the reload grace compares wall time, never the core loop clock', () => {
  // The 3.9.88 audit's ~8 s auto-reload: status.resultMissingAt is the loop's performance.now() and
  // the panel compared it with Date.now(), so the 60 s grace looked spent the moment the latch was
  // set. The latch now carries resultMissingWallAt, and the panel may only use that.
  const freshHold = autoReloadHarness();
  freshHold.auto({ resultMissingAt: 60_001, resultMissingWallAt: freshHold.now() - 1_000 });
  assert.equal(freshHold.reloads.length, 0, 'a 1 s hold is inside the grace even with an old loop clock');

  const almost = autoReloadHarness();
  almost.auto({ resultMissingAt: 60_001, resultMissingWallAt: almost.now() - 59_999 });
  assert.equal(almost.reloads.length, 0, '59.999 s is still inside the grace');

  const spent = autoReloadHarness();
  spent.auto({ resultMissingAt: 60_001, resultMissingWallAt: spent.now() - 60_001 });
  assert.equal(spent.reloads.length, 1, 'the wall grace elapses after 60 s and reloads');

  // An older core has no wall stamp. The fallback must be the session's wall-clock hold time, not
  // the perf-domain core stamp it replaced.
  const fallbackFresh = autoReloadHarness();
  fallbackFresh.state.resultSince = fallbackFresh.now() - 1_000;
  fallbackFresh.auto({ resultMissingAt: 60_001, resultMissingWallAt: null });
  assert.equal(fallbackFresh.reloads.length, 0, 'a fresh session hold blocks the reload');

  const fallbackSpent = autoReloadHarness();
  fallbackSpent.state.resultSince = fallbackSpent.now() - 60_001;
  fallbackSpent.auto({ resultMissingAt: 60_001, resultMissingWallAt: null });
  assert.equal(fallbackSpent.reloads.length, 1, 'an expired session hold reloads');
});

test('a manual reload still asks: Continue Flow restores the run, Start fresh posts one row', () => {
  // Nothing here is an auto-reload: a user who reloaded the page gets the same question as before.
  function manualHeartbeat(harness) {
    return JSON.stringify({
      startedAt: harness.T0, phase: 'running', mode: 'flow', minutes: 10,
      fishingMs: 600_000, catches: 7, catchCount: 7, todayMs: 600_000, at: harness.T0 + 600_000
    });
  }

  const continued = autoReloadHarness();
  continued.store.set('autofish.live', manualHeartbeat(continued));
  continued.reset();
  const notice = continued.check();
  assert.equal(notice, 'flow interrupted — continue or start fresh');
  assert.equal(continued.rows.length, 0, 'checkInterrupted does not add a reload row when it offers Continue');
  assert.equal(continued.prompts.length, 1, 'Continue Flow is available');
  assert.match(continued.prompts[0].msg, /10m/);
  assert.match(continued.prompts[0].msg, /7 catches/);

  continued.prompts[0].onOk();
  assert.equal(continued.rows.length, 0, 'Continue posts no row before the final stop');
  assert.equal(continued.state.startedAt, continued.T0, 'Continue restores the original start');
  assert.equal(continued.state.fishingMs, 600_000, 'Continue restores the exact elapsed time');
  assert.equal(continued.state.catchCount, 7, 'Continue restores the exact catches');
  assert.equal(continued.state.phase, 'running');
  assert.equal(continued.banners.length, 1, 'Continue reports the restore');

  const fresh = autoReloadHarness();
  fresh.store.set('autofish.live', manualHeartbeat(fresh));
  fresh.reset();
  fresh.check();
  assert.equal(fresh.rows.length, 0, 'checkInterrupted still leaves the row to the choice');
  fresh.prompts[0].onCancel();
  assert.equal(fresh.rows.length, 1, 'Start fresh posts the interrupted row once');
  assert.deepEqual(fresh.rows[0], {
    reason: 'reload', minutes: 10, catches: 7, startedAt: fresh.T0
  });
  assert.equal(fresh.state.fishingMs, 0, 'Start fresh begins a clean run');
  assert.equal(fresh.state.catchCount, 0);
});

test('a continued Flow keeps its restored count in the session and the panel display', () => {
  const start = src.slice(src.indexOf('startCore: function'), src.indexOf('stopCore:'));
  assert.match(start, /state\.baseCatchCount = state\.catchCount/, 'a core start pins the restored count as its base');
  assert.ok(src.includes('ui.mCatches.textContent = String(state.catchCount || 0)'), 'the caught metric reads the session count, not a fresh core zero');
  assert.ok(src.includes('host.dataset.catches = String(state.catchCount || 0)'), 'the observable dataset carries the session count too');
});

test('an auto-reload repair arms the walk back to the Vivid Swamp seat', () => {
  const run = autoReloadHarness();
  run.auto();
  const live = JSON.parse(run.store.get('autofish.live'));
  assert.equal(live.returnSpot, 'vivid-swamp-marlins-rear', 'the reload payload carries the seat intent');

  run.reset();
  run.check();
  assert.ok(run.banners.some(function (b) { return /returning to the Vivid Swamp seat/.test(b.msg); }), 'the banner names the selected spot');
  assert.deepEqual(run.travel[0], { type: 'start', spot: 'vivid-swamp-marlins-rear' }, 'travel is armed before the core starts');
  assert.equal(run.state.phase, 'running', 'the run still continues');
});

test('a repair that finds the character already seated does not walk it away', () => {
  // Live 2026-12-07: a detector-blind repair reloaded the page, the continued run armed the Vivid
  // Swamp walk while the owner was fishing at a seat of their own, and the character was stood up
  // and walked across the map. A repaired page is never seated; a re-mounted one can be.
  const run = autoReloadHarness();
  run.auto();
  run.reset();
  run.setSeated(true);
  const notice = run.check();
  assert.equal(notice, 'game reloaded after a stuck catch · run continued');
  assert.equal(run.travel.length, 0, 'a seated character is left in its chair');
  assert.ok(run.banners.some(function (b) { return /already seated — not travelling/.test(b.msg); }),
    'the banner says why it stayed instead of blaming the id');
  assert.equal(run.state.phase, 'running', 'the run continues where it is');
});

test('Off writes no returnSpot and arms no walk, and the run still continues', () => {
  const run = autoReloadHarness();
  run.setReturnSpot('');
  run.auto();
  const live = JSON.parse(run.store.get('autofish.live'));
  assert.equal('returnSpot' in live, false, 'Off keeps the field out of the heartbeat entirely');

  run.reset();
  const notice = run.check();
  assert.equal(run.travel.length, 0, 'no walk is armed');
  assert.equal(run.state.phase, 'running', 'the repair still continues the same run');
  assert.equal(notice, 'game reloaded after a stuck catch · run continued');
  assert.ok(!run.banners.some(function (b) { return /returning to the/.test(b.msg); }), 'and nothing claims a return');
});

test('an unknown return spot fails loudly instead of walking to Vivid Swamp', () => {
  const run = autoReloadHarness();
  run.auto();
  const live = JSON.parse(run.store.get('autofish.live'));
  live.returnSpot = 'nowhere-island';
  run.store.set('autofish.live', JSON.stringify(live));

  run.reset();
  run.check();
  assert.equal(run.travel.length, 0, 'an unknown id arms nothing');
  assert.ok(run.banners.some(function (b) {
    return /unknown return seat "nowhere-island"/.test(b.msg);
  }), 'the banner names the id it refused');
  assert.equal(run.state.phase, 'running', 'the run continues without the walk');
});

test('a stuck catch auto-reload continues a timed run instead of restarting it', () => {
  // A reload is a repair in both modes: the timed run keeps the time it already fished and its
  // catches, and leaves one honest row when it stops. sessions.csv stores minute precision, so a
  // 10m30s run is recorded as 11 minutes.
  const timed = autoReloadHarness('timed', 630_000);
  timed.auto();
  assert.equal(timed.reloads.length, 1, 'the timed result-missing lock reloads the page');
  assert.deepEqual(timed.rows, [], 'timed auto-reload leaves the row to the reloaded page');
  const timedLive = JSON.parse(timed.store.get('autofish.live'));
  assert.equal(timedLive.mode, 'timed', 'the timed auto heartbeat keeps its real mode');
  assert.equal(timedLive.fishingMs, timed.runMs, 'the timed auto heartbeat keeps exact elapsed time');
  assert.equal(timedLive.catchCount, 7, 'the timed auto heartbeat keeps the exact catch count');
  assert.equal(timedLive.startedAt, timed.T0, 'the timed auto heartbeat keeps the original start');
  assert.equal(timedLive.autoReload, true, 'the timed page knows this was an auto reload');

  timed.reset();
  const timedNotice = timed.check();
  assert.equal(timed.prompts.length, 0, 'timed recovery does not offer a Flow-only prompt');
  assert.equal(timedNotice, 'game reloaded after a stuck catch · run continued');
  assert.equal(timed.rows.length, 0, 'the run is not over, so no row is posted yet');
  assert.equal(timed.state.mode, 'timed', 'the recovery remains timed');
  assert.equal(timed.state.phase, 'running');
  assert.equal(timed.state.fishingMs, 630_000, 'the timed run keeps its elapsed time');
  assert.equal(timed.state.catchCount, 7, 'the timed run keeps its catches');

  timed.dispatch({ type: 'stop', at: timed.T0 + 630_000, reason: 'user' });
  assert.equal(timed.rows.length, 1, 'the continued run writes exactly one row');
  assert.deepEqual(timed.rows[0], {
    reason: 'user',
    minutes: Math.round(timedLive.fishingMs / 60_000),
    catches: timedLive.catchCount,
    startedAt: timedLive.startedAt
  }, 'the single row is derived from the same run, including the rounded minute value');
});

test('the reload cap refuses the auto-reload and keeps holding the clock', () => {
  const capped = autoReloadHarness('flow', 600_000, { denyReload: true });
  capped.auto();
  assert.equal(capped.reloads.length, 0, 'no navigation at the cap');
  assert.equal(capped.store.has('autofish.live'), false, 'and no auto-reload heartbeat is written');
  assert.deepEqual(capped.rows, [], 'the run is not ended by a refused reload');
  assert.equal(capped.state.pauseReason, 'result-missing', 'the clock stays held');
});

test('a result-missing reload that throws restores raw storage, shows failure and does not retry', () => {
  const run = autoReloadHarness('flow', 600_000, { throwReload: true });
  const guardBefore = JSON.stringify([run.now() - 1000]);
  const liveBefore = JSON.stringify({ keep: 'old heartbeat' });
  run.store.set('autofish.reloads', guardBefore);
  run.store.set('autofish.live', liveBefore);

  run.auto();
  assert.equal(run.reloads.length, 1, 'the reload was attempted once');
  assert.equal(run.store.get('autofish.reloads'), guardBefore, 'the reload gate slot is rolled back on a refused navigation');
  assert.equal(run.store.get('autofish.live'), liveBefore, 'the false auto-reload heartbeat is rolled back');
  assert.equal(run.banner, 'reload failed — reload the game tab to clear the stuck catch', 'the banner says the reload failed');

  run.auto();
  assert.equal(run.reloads.length, 1, 'the failed hold does not retry on the next tick');

  run.setAutoRecover(false);
  run.auto();
  run.setAutoRecover(true);
  run.auto();
  assert.equal(run.reloads.length, 2, 'turning Auto-recover off clears the failed state so a later hold can try again');
  assert.match(src, /if \(wasOn\) \{\s+cancelSoftRepair\(\);\s+reloadBlocked = false;\s+reloadFailed = false;\s+\}/,
    'the Auto-recover switch also clears a stale reload block');
});

test('a cast stall that never recovers hands the last attempt to the panel', () => {
  const run = autoReloadHarness();
  assert.equal(run.stall(), 1, 'the reducer emits one stallExhausted for the spent budget');
  assert.equal(run.reloads.length, 1, 'Auto-recover reloads the page');
  assert.deepEqual(run.rows, [], 'a repair is not the end of the run: no row here');
  const live = JSON.parse(run.store.get('autofish.live'));
  assert.equal(live.autoReload, true);
  assert.equal(live.autoReloadWhy, 'cast-stall', 'the reloaded page can say which repair it was');
  assert.equal(live.pauseReason, 'cast-stall');
  assert.equal(live.mode, 'flow', 'the run\'s mode travels with the repair');
  assert.ok(live.fishingMs >= 106_000, 'and its exact elapsed time');
});

test('a spent cast stall recalibrates a dial-recovery failure instead of reloading', () => {
  const run = autoReloadHarness('flow', 600_000, {
    dialFinding: { code: 'dial-recovery-failed', channel: 'dial' },
    recalResult: { ok: true, lastR: 200 }
  });
  run.stall();
  assert.equal(run.reloads.length, 0, 'a view-scale mismatch must not navigate');
  assert.equal(run.state.phase, 'running', 'the same run resumes after a successful recalibration');
  assert.equal(run.banner, 'dial found at this view size — fishing resumes');
  assert.deepEqual(run.rows, [], 'a resumed run is not the end of the session');
});

test('a failed dial recalibration at a spent cast stall stops with detector', () => {
  const run = autoReloadHarness('flow', 600_000, {
    dialFinding: { code: 'dial-recovery-failed', channel: 'dial' },
    recalResult: { ok: false, lastR: 200 }
  });
  run.stall();
  assert.equal(run.reloads.length, 0, 'no page navigation');
  assert.equal(run.state.phase, 'idle');
  assert.equal(run.state.stopReason, 'detector');
  assert.equal(run.rows.length, 1, 'the stop posts its one row');
  assert.equal(run.rows[0].reason, 'detector');
  assert.match(run.banner, /dial not found at this view size/);
});

test('the reloaded page continues a stuck-cast run with the cast copy', () => {
  const run = autoReloadHarness();
  run.stall();
  run.reset();                     // the reloaded page mounts with a fresh, idle state
  const notice = run.check();
  assert.equal(notice, 'game reloaded after a stuck cast · run continued');
  assert.equal(run.state.phase, 'running', 'the same run continues');
  assert.equal(run.rows.length, 0, 'no interrupted row for a repair');
  assert.equal(run.banners.length, 1, 'the owner is told what happened');
});

test('with Auto-recover off a stuck cast stops with the honest copy', () => {
  const run = autoReloadHarness();
  run.window.__panel.autoRecover = false;
  run.stall();
  assert.equal(run.reloads.length, 0, 'the guard is off: no navigation');
  assert.equal(run.banner, 'cast stalled — 3 retries and still no prompt; reload the game tab');
  assert.equal(run.state.stopReason, 'cast-stall');
  assert.equal(run.rows.length, 1, 'a real stop posts its one row');
  assert.equal(run.rows[0].reason, 'cast-stall');
});

test('at the 2/hour cap a stuck cast stops instead of reloading forever', () => {
  const run = autoReloadHarness('flow', 600_000, { denyReload: true });
  run.stall();
  assert.equal(run.reloads.length, 0, 'no navigation at the cap');
  assert.equal(run.banner, 'cast stalled — 3 retries and still no prompt; reload the game tab');
  assert.equal(run.rows.length, 1, 'the run ends with its row');
});

test('a stuck-cast reload is labeled for the reloaded page', () => {
  assert.ok(STALL_REPAIR.length > 0, 'the repair path has a stable boundary');
  assert.match(STALL_REPAIR, /queueRepairReload\('cast-stall'/);
  const stallReload = src.slice(src.indexOf('function stallRepairReload('), src.indexOf('function manualReloadGame('));
  const reloadHelper = src.slice(src.indexOf('function attemptRepairReload('), src.indexOf('function runRepairReload('));
  assert.match(stallReload, /attemptRepairReload\('cast-stall'/);
  assert.match(stallReload, /repairGate\(at\)/);
  assert.match(reloadHelper, /writeRepairHeartbeat\(why\)/);
  assert.match(src.slice(src.indexOf('function writeRepairHeartbeat('), src.indexOf('function restoreBlindReload(')), /autoReloadWhy: why/);
  assert.match(AUTO_RELOAD_CHECK, /live\.autoReloadWhy === 'cast-stall'/);
  assert.match(AUTO_RELOAD_CHECK, /game reloaded after a stuck cast · run continued/);
});

test('a refused stall reload stops the run instead of leaving a repair heartbeat', () => {
  const run = autoReloadHarness('flow', 600_000, { throwReload: true });
  run.stall();
  assert.equal(run.reloads.length, 1, 'the repair tried to navigate');
  assert.equal(run.state.phase, 'idle', 'a refused reload ends the run');
  assert.equal(run.rows.length, 1, 'the stop posts exactly one row');
  assert.equal(run.store.has('autofish.live'), false, 'a stopped run leaves no resumable repair heartbeat');
});

test('a refused stall reload in Timed clears the run even though the stop is a cooldown', () => {
  const run = autoReloadHarness('timed', 600_000, { throwReload: true });
  run.stall();
  assert.equal(run.reloads.length, 1);
  assert.equal(run.state.phase, 'cooldown', 'a Timed stop rests before the next run');
  assert.equal(run.rows.length, 1, 'the stop posts exactly one row');
  assert.equal(run.store.has('autofish.live'), false, 'a cooldown stop leaves nothing to resume');
});

test('the periodic heartbeat cannot overwrite the repair heartbeat in the same tick', () => {
  const run = autoReloadHarness('flow', 600_000, {});
  run.stall();
  assert.equal(run.reloads.length, 1, 'the repair navigates once');
  assert.equal(JSON.parse(run.store.get('autofish.live')).autoReload, true);
  run.heartbeat();   // the tick's own write, after dispatch, with a live heartbeat stored only moments ago
  const after = JSON.parse(run.store.get('autofish.live'));
  assert.equal(after.autoReload, true, 'a plain heartbeat must not strip the repair from the saved run');
  assert.equal(after.autoReloadWhy, 'cast-stall');
  assert.match(AUTO_RELOAD_HEARTBEAT, /Date\.now\(\) - autoReloadAt < 5000\) return;/);
  assert.match(AUTO_RELOAD_HEARTBEAT, /localStorage\.removeItem\(LIVE_KEY\)/);
  assert.ok(AUTO_RELOAD_HEARTBEAT.indexOf("state.phase === 'running'") < AUTO_RELOAD_HEARTBEAT.indexOf('autoReloadAt < 5000'),
    'the suppression sits inside the live branch, so a cooldown stop still clears');
  const reloadHelper = src.slice(src.indexOf('function attemptRepairReload('), src.indexOf('function runRepairReload('));
  assert.match(reloadHelper, /autoReloadAt = at;/);
  assert.match(AUTO_RELOAD_AUTO, /autoReloadAt = now;/);
});

test('a denied cast repair states the measured silence in its stop banner', () => {
  const run = autoReloadHarness('flow', 600_000, { denyReload: true });
  run.setLastStall({ sinceBubbleMs: 14 * 60_000 });
  run.stall();
  assert.equal(run.reloads.length, 0);
  assert.equal(run.banner, 'cast stalled — 3 retries and still no prompt for 14 min; reload the game tab');
  assert.equal(run.rows.length, 1);
});

function externalHeartbeat(run, over) {
  return JSON.stringify(Object.assign({
    startedAt: run.T0,
    phase: 'running',
    mode: 'flow',
    minutes: 10,
    fishingMs: 600_000,
    catches: 7,
    catchCount: 7,
    todayMs: 600_000,
    tabId: 'tab-test',
    returnSpot: 'vivid-swamp-marlins-rear',
    at: run.now()
  }, over || {}));
}

test('an external Timed reload continues the same run with no row', () => {
  const run = autoReloadHarness('timed', 600_000, { navType: 'reload' });
  run.setContinue('auto');
  run.store.set('autofish.live', externalHeartbeat(run, { mode: 'timed' }));
  run.reset();
  const notice = run.check();
  assert.equal(notice, 'page reloaded externally · run continued');
  assert.equal(run.rows.length, 0, 'the run is not over');
  assert.equal(run.prompts.length, 0, 'Timed never gets the Flow prompt');
  assert.equal(run.state.mode, 'timed');
  assert.equal(run.state.phase, 'running');
  assert.equal(run.state.startedAt, run.T0);
  assert.equal(run.state.fishingMs, 600_000);
  assert.equal(run.state.catchCount, 7);
  assert.equal(run.state.todayMs, 600_000, 'same-day budget is restored');
  assert.match(run.banners[0].msg, /page reloaded externally · run continued/);
  assert.ok(run.travel.length >= 1 && run.travel[0].type === 'start', 'the return walk is armed before the core');
  assert.equal(run.lastExternal().reason, 'resumed');
  assert.equal(run.receiptReloads.length, 1);
  assert.equal(run.receiptReloads[0].reason, 'external');
  assert.equal(run.receiptReloads[0].continued, true);
  assert.equal(run.reloads.length, 0, 'the external branch never reloads');
  assert.equal(run.lastExternal().navType, 'reload');

  run.dispatch({ type: 'tick', at: run.T0 + 601_000, visible: true, catches: 0, errors: 0, todayMs: 0 });
  assert.equal(run.state.catchCount, 7, 'the fresh core cannot erase the restored count');
  run.dispatch({ type: 'stop', at: run.T0 + 601_000, reason: 'user' });
  assert.equal(run.rows.length, 1);
  assert.equal(run.rows[0].startedAt, run.T0);
  assert.equal(run.rows[0].catches, 7);
});

test('an external Flow reload continues automatically; a legacy Flow heartbeat still asks', () => {
  const run = autoReloadHarness('flow', 600_000, { navType: 'reload' });
  run.setContinue('auto');
  run.store.set('autofish.live', externalHeartbeat(run));
  run.reset();
  assert.equal(run.check(), 'page reloaded externally · run continued');
  assert.equal(run.prompts.length, 0);
  assert.equal(run.rows.length, 0);
  assert.equal(run.state.phase, 'running');
  assert.equal(run.state.catchCount, 7);

  const legacy = autoReloadHarness('flow', 600_000, { navType: 'reload' });
  legacy.store.set('autofish.live', JSON.stringify({
    startedAt: legacy.T0, phase: 'running', mode: 'flow', minutes: 10,
    fishingMs: 600_000, catches: 7, catchCount: 7, todayMs: 600_000, at: legacy.now()
  }));
  legacy.reset();
  assert.equal(legacy.check(), 'flow interrupted — continue or start fresh');
  assert.equal(legacy.prompts.length, 1);
  assert.equal(legacy.rows.length, 0);
});

test('Ask is the default and offers a Timed run back without starting it', () => {
  const run = autoReloadHarness('timed', 600_000, { navType: 'reload' });
  run.store.set('autofish.live', externalHeartbeat(run, { mode: 'timed' }));
  run.reset();
  assert.equal(run.check(), 'reload interrupted — continue or start fresh');
  assert.equal(run.prompts.length, 1, 'the owner gets the choice');
  assert.match(run.prompts[0].msg, /Timed was interrupted by a reload/);
  assert.equal(run.rows.length, 0, 'no row before the choice');
  assert.equal(run.state.phase, 'idle', 'nothing starts until Continue');
  run.prompts[0].onOk();
  assert.equal(run.state.phase, 'running');
  assert.equal(run.state.fishingMs, 600_000, 'Continue restores the same run');
  assert.equal(run.rows.length, 0, 'Continue posts no reload row');

  const fresh = autoReloadHarness('timed', 600_000, { navType: 'reload' });
  fresh.store.set('autofish.live', externalHeartbeat(fresh, { mode: 'timed' }));
  fresh.reset();
  fresh.check();
  fresh.prompts[0].onCancel();
  assert.equal(fresh.rows.length, 1, 'Start fresh posts exactly one reload row');
  assert.deepEqual(fresh.rows[0], { reason: 'reload', minutes: 10, catches: 7, startedAt: fresh.T0 });
  assert.equal(fresh.state.fishingMs, 0, 'Start fresh begins a clean run');
});

test('a second reload while Ask is open offers the same run again', () => {
  const run = autoReloadHarness('timed', 600_000, { navType: 'reload' });
  run.store.set('autofish.live', externalHeartbeat(run, { mode: 'timed' }));
  run.reset();
  assert.equal(run.check(), 'reload interrupted — continue or start fresh');
  assert.equal(run.prompts.length, 1, 'the first reload offers the run');
  assert.ok(run.store.has('autofish.live'), 'the offer is saved for a later reload');
  const pending = JSON.parse(run.store.get('autofish.live'));
  assert.equal(pending.fishingMs, 600_000, 'the pending offer keeps the elapsed time');
  assert.equal(pending.catchCount, 7, 'the pending offer keeps the catches');
  assert.equal(pending.startedAt, run.T0, 'the pending offer keeps the start');

  run.pageHide();
  assert.ok(run.store.has('autofish.live'), 'a page hide keeps the pending offer');
  run.reset();
  assert.equal(run.check(), 'reload interrupted — continue or start fresh');
  assert.equal(run.prompts.length, 2, 'the second reload asks again');
  assert.equal(run.rows.length, 0, 'no row before a choice');

  run.prompts[1].onOk();
  assert.equal(run.state.phase, 'running', 'Continue starts the same run');
  assert.equal(run.state.fishingMs, 600_000, 'elapsed time survives the second reload');
  assert.equal(run.state.catchCount, 7, 'catches survive the second reload');
  assert.equal(run.state.startedAt, run.T0, 'the start survives the second reload');
  assert.equal(run.rows.length, 0, 'Continue posts no row');
});

test('a result-missing hold is offered back like a running run', () => {
  const run = autoReloadHarness('timed', 600_000, { navType: 'reload' });
  run.store.set('autofish.live', externalHeartbeat(run, {
    mode: 'timed', phase: 'paused', pauseReason: 'result-missing'
  }));
  run.reset();
  assert.equal(run.check(), 'reload interrupted — continue or start fresh');
  assert.match(run.prompts[0].msg, /waiting for a result/);
  run.prompts[0].onOk();
  assert.equal(run.state.phase, 'running');
  assert.equal(run.state.catchCount, 7);
});

test('Auto continues a run paused because the game tab was hidden', () => {
  ['flow', 'timed'].forEach(function (mode) {
    const run = autoReloadHarness(mode, 600_000, { navType: 'reload' });
    run.setContinue('auto');
    run.store.set('autofish.live', externalHeartbeat(run, {
      mode: mode, phase: 'paused', pauseReason: 'hidden'
    }));
    run.reset();
    assert.equal(run.check(), 'page reloaded externally · run continued');
    assert.equal(run.state.phase, 'running', mode + ' continues after the hidden pause');
    assert.equal(run.state.pauseReason, null, mode + ' clears the hidden pause');
    assert.equal(run.state.mode, mode);
    assert.equal(run.state.startedAt, run.T0, mode + ' keeps the same start');
    assert.equal(run.state.fishingMs, 600_000, mode + ' keeps elapsed time');
    assert.equal(run.state.catchCount, 7, mode + ' keeps catches');
    assert.equal(run.state.todayMs, 600_000, mode + ' keeps today\'s budget');
    assert.equal(run.rows.length, 0, mode + ' posts no reload row');
    assert.equal(run.prompts.length, 0, mode + ' does not ask in Auto');
    assert.ok(run.travel.length >= 1 && run.travel[0].type === 'start', mode + ' arms the return walk');
    assert.equal(run.lastExternal().reason, 'resumed');
    assert.equal(run.receiptReloads.length, 1);
    assert.equal(run.receiptReloads[0].reason, 'external');
    assert.equal(run.receiptReloads[0].continued, true);
  });

  const focus = autoReloadHarness('timed', 600_000, { navType: 'reload' });
  focus.setContinue('auto');
  focus.store.set('autofish.live', externalHeartbeat(focus, {
    mode: 'timed', phase: 'paused', pauseReason: 'focus'
  }));
  focus.reset();
  assert.equal(focus.check(), 'paused session ended by the reload — start again when ready');
  assert.equal(focus.state.phase, 'idle', 'other paused holds are still not auto-continued');
  assert.equal(focus.rows.length, 1);
});

test('Ask offers a hidden-tab pause back with the hidden note', () => {
  const run = autoReloadHarness('timed', 600_000, { navType: 'reload' });
  run.store.set('autofish.live', externalHeartbeat(run, {
    mode: 'timed', phase: 'paused', pauseReason: 'hidden'
  }));
  run.reset();
  assert.equal(run.check(), 'reload interrupted — continue or start fresh');
  assert.equal(run.prompts.length, 1, 'the owner gets the choice');
  assert.match(run.prompts[0].msg, /\(the game tab was hidden before the reload\)/);
  assert.equal(run.state.phase, 'idle', 'nothing starts until Continue');
  assert.equal(run.rows.length, 0, 'no row before the choice');
  run.prompts[0].onOk();
  assert.equal(run.state.phase, 'running');
  assert.equal(run.state.startedAt, run.T0);
  assert.equal(run.state.fishingMs, 600_000);
  assert.equal(run.state.catchCount, 7);
  assert.equal(run.rows.length, 0, 'Continue posts no reload row');

  const legacy = autoReloadHarness('flow', 600_000, { navType: 'reload' });
  legacy.store.set('autofish.live', JSON.stringify({
    startedAt: legacy.T0, phase: 'paused', pauseReason: 'hidden', mode: 'flow', minutes: 10,
    fishingMs: 600_000, catches: 7, catchCount: 7, todayMs: 600_000, at: legacy.now()
  }));
  legacy.reset();
  assert.equal(legacy.check(), 'flow interrupted — continue or start fresh');
  assert.equal(legacy.prompts.length, 1, 'a legacy hidden Flow pause is offered too');
  assert.equal(legacy.rows.length, 0);
});

test('Auto never continues a user pause or a stale heartbeat', () => {
  const paused = autoReloadHarness('timed', 600_000, { navType: 'reload' });
  paused.setContinue('auto');
  paused.store.set('autofish.live', externalHeartbeat(paused, {
    mode: 'timed', phase: 'paused', pauseReason: 'user'
  }));
  paused.reset();
  assert.equal(paused.check(), 'paused session ended by the reload — start again when ready');
  assert.equal(paused.state.phase, 'idle', 'a user pause is never auto-continued');
  assert.equal(paused.rows.length, 1);

  const stale = autoReloadHarness('timed', 600_000, { navType: 'reload' });
  stale.setContinue('auto');
  stale.store.set('autofish.live', externalHeartbeat(stale, { mode: 'timed', at: stale.now() - 16 * 60_000 }));
  stale.reset();
  stale.check();
  assert.equal(stale.state.fishingMs, 0, 'a heartbeat older than 15 minutes is not continued');
  assert.equal(stale.state.catchCount, 0, 'its catches are not carried into a fresh run');
  assert.equal(stale.rows.length, 1, 'the stale run ends with one reload row');
});

test('the Continue control defaults to Ask and maps the old on/off setting', () => {
  assert.match(src, /var cont = p\.continueAfterReload;/, 'the three-way preference is read');
  assert.match(src, /p\.resumeAfterReload \? 'ask' : 'off'/, 'the old on maps to Ask, off maps to Off');
  assert.match(src, /: 'ask';/, 'a fresh profile defaults to Ask');
  assert.match(src, /var reloadSelect = \/\*\* @type \{HTMLSelectElement\} \*\/ \(el\('select', 'seat-select'\)\)/, 'the control is a real select');
  assert.match(src, /\['off', 'Off — end the run'\], \['ask', 'Ask — offer the run back'\], \['auto', 'Auto — continue at once'\]/, 'Off, Ask and Auto are the choices');
});

test('the repair breaker stops the second same-cause reload inside ten minutes', () => {
  const run = autoReloadHarness('flow', 600_000, {});
  run.stall();
  assert.equal(run.reloads.length, 1, 'the first cast-stall repair reloads');
  const rec = JSON.parse(run.store.get('autofish:repair-breaker:v1'));
  assert.equal(rec.why, 'cast-stall');

  run.stall();
  assert.equal(run.reloads.length, 1, 'the second same-cause repair does not spend a reload');
  assert.equal(run.state.stopReason, 'repair-loop');
  assert.match(run.banner, /repair failed twice; check the game view/);
  assert.equal(run.rows.length, 1, 'the stop posts its one row');
  assert.equal(run.rows[0].reason, 'repair-loop');
  assert.match(src, /'repair-loop': 'the repair failed twice; check the game view'/, 'the stop reads in words');
});

test('a fresh heartbeat from another tab is left in place', () => {
  const run = autoReloadHarness('flow', 600_000, { navType: 'reload' });
  run.store.set('autofish.live', externalHeartbeat(run, { tabId: 'tab-other' }));
  run.reset();
  assert.equal(run.check(), 'a saved run belongs to another tab — this tab stays idle');
  assert.equal(run.store.has('autofish.live'), true, 'the other tab still owns the record');
  assert.equal(run.rows.length, 0);
  assert.equal(run.prompts.length, 0);
  assert.equal(run.state.phase, 'idle');
  assert.equal(run.lastExternal().reason, 'other-tab');
});

test('a stale other-tab heartbeat ends with one row and no start', () => {
  const run = autoReloadHarness('timed', 600_000, { navType: 'reload' });
  run.store.set('autofish.live', externalHeartbeat(run, { tabId: 'tab-other', at: run.now() - 16 * 60_000 }));
  run.reset();
  assert.equal(run.check(), 'a saved run from another tab ended — this tab did not start');
  assert.equal(run.store.has('autofish.live'), false);
  assert.equal(run.rows.length, 1);
  assert.equal(run.state.phase, 'idle');
  assert.equal(run.lastExternal().reason, 'other-tab-stale');
});

test('a tagged heartbeat is never consumed when the tab id is unreadable', () => {
  const run = autoReloadHarness('timed', 600_000, { navType: 'reload', storageBlocked: true });
  run.store.set('autofish.live', externalHeartbeat(run, { mode: 'timed' }));
  run.reset();
  assert.equal(run.check(), 'tab identity unavailable — saved run not resumed');
  assert.equal(run.store.has('autofish.live'), true, 'the tagged record is left in place');
  const kept = JSON.parse(run.store.get('autofish.live'));
  assert.equal(kept.startedAt, run.T0, 'the same tagged record is untouched');
  assert.equal(kept.tabId, 'tab-test', 'the record keeps its tab id');
  assert.equal(run.reloads.length, 0, 'the null-tab path never reloads');
  assert.equal(run.rows.length, 0);
  assert.equal(run.prompts.length, 0);
  assert.equal(run.state.phase, 'idle');
  assert.equal(run.lastExternal().reason, 'unverifiable');

  const legacy = autoReloadHarness('timed', 600_000, { navType: 'reload', storageBlocked: true });
  legacy.store.set('autofish.live', JSON.stringify({
    startedAt: legacy.T0, phase: 'running', mode: 'timed', minutes: 10,
    fishingMs: 600_000, catches: 7, catchCount: 7, todayMs: 0, at: legacy.now()
  }));
  legacy.reset();
  legacy.check();
  assert.equal(legacy.rows.length, 1, 'an untagged record still uses the legacy row');
  assert.equal(legacy.state.phase, 'running', 'the legacy path starts a fresh run');
  const legacyLive = JSON.parse(legacy.store.get('autofish.live'));
  assert.equal(legacyLive.startedAt, legacy.now(), 'the new heartbeat is the new run, not the old one');
});

test('a navigate restore asks instead of silently ending idle', () => {
  const run = autoReloadHarness('flow', 600_000, { navType: 'navigate' });
  run.setContinue('auto');
  run.store.set('autofish.live', externalHeartbeat(run));
  run.reset();
  assert.equal(run.check(), 'restore interrupted — continue or start fresh');
  assert.equal(run.prompts.length, 1, 'a full navigation is offered back');
  assert.equal(run.rows.length, 0, 'no row until the owner chooses');
});

test('a back_forward restore offers the run back with Ask', () => {
  const run = autoReloadHarness('timed', 600_000, { navType: 'back_forward' });
  run.store.set('autofish.live', externalHeartbeat(run, { mode: 'timed' }));
  run.reset();
  assert.equal(run.check(), 'restore interrupted — continue or start fresh');
  assert.equal(run.prompts.length, 1, 'the owner gets the choice');
});

test('Auto asks on an unproven back_forward restore', () => {
  const run = autoReloadHarness('timed', 600_000, { navType: 'back_forward' });
  run.setContinue('auto');
  run.store.set('autofish.live', externalHeartbeat(run, { mode: 'timed' }));
  run.reset();
  assert.equal(run.check(), 'restore interrupted — continue or start fresh');
  assert.equal(run.prompts.length, 1, 'Auto never continues an unproven restore');
  assert.equal(run.state.fishingMs, 0, 'the old run is not continued');
  assert.equal(run.state.catchCount, 0, 'the old catches are not restored');
  assert.equal(run.rows.length, 0, 'the interrupted run is not closed behind the prompt');
});

test('a discarded back_forward restore continues with Auto', () => {
  const run = autoReloadHarness('timed', 600_000, { navType: 'back_forward', wasDiscarded: true });
  run.setContinue('auto');
  run.store.set('autofish.live', externalHeartbeat(run, { mode: 'timed' }));
  run.reset();
  assert.equal(run.check(), 'page restored · run continued');
  assert.equal(run.state.phase, 'running');
  assert.equal(run.state.fishingMs, 600_000, 'the same run continues');
  assert.equal(run.state.catchCount, 7);
  assert.equal(run.lastExternal().discarded, true);
});

test('a discarded navigate restore offers the run back', () => {
  const run = autoReloadHarness('timed', 600_000, { navType: 'navigate', wasDiscarded: true });
  run.store.set('autofish.live', externalHeartbeat(run, { mode: 'timed' }));
  run.reset();
  assert.equal(run.check(), 'restore interrupted — continue or start fresh');
  assert.equal(run.prompts.length, 1);
});

test('a discarded navigate restore continues with Auto', () => {
  const run = autoReloadHarness('timed', 600_000, { navType: 'navigate', wasDiscarded: true });
  run.setContinue('auto');
  run.store.set('autofish.live', externalHeartbeat(run, { mode: 'timed' }));
  run.reset();
  assert.equal(run.check(), 'page restored · run continued');
  assert.equal(run.state.phase, 'running');
  assert.equal(run.state.fishingMs, 600_000);
  assert.equal(run.state.catchCount, 7);
  assert.equal(run.lastExternal().discarded, true);
});

test('a resume entry path asks even in Auto', () => {
  const run = autoReloadHarness('timed', 600_000, { navType: 'resume' });
  run.setContinue('auto');
  run.store.set('autofish.live', externalHeartbeat(run, { mode: 'timed' }));
  run.reset();
  assert.equal(run.check(), 'restore interrupted — continue or start fresh');
  assert.equal(run.prompts.length, 1, 'an unknown restore entry still asks');
  assert.equal(run.state.fishingMs, 0);
});

test('the last named stop survives a reload for the chip, but not a new run', () => {
  assert.ok(src.includes("var LAST_STOP_KEY = 'autofish.laststop.v1'"), 'the chip history has its own key');
  assert.ok(src.includes('rememberStopReason(after.stopReason, at)'), 'a stop transition records its reason');
  assert.ok(src.includes('restoreLastStop();'), 'mount restores the reason on a fresh page');
  assert.match(src, /clearLastStop\(\);[\s\S]{0,300}state\.baseCatchCount = state\.catchCount/, 'a new run clears the old stop history');

  const store = new Map();
  let clock = 1_000_000;
  const DateStub = function () {};
  DateStub.now = function () { return clock; };
  const state = { phase: 'idle', stopReason: null };
  const sandbox = {
    state: state,
    LAST_STOP_KEY: 'autofish.laststop.v1',
    LAST_STOP_TTL_MS: 24 * 60 * 60 * 1000,
    LIVE_KEY: 'autofish.live',
    tabId: function () { return 'tab-a'; },
    Date: DateStub,
    readJSON: function (key, fallback) { return store.has(key) ? JSON.parse(store.get(key)) : fallback; },
    writeJSON: function (key, value) { store.set(key, JSON.stringify(value)); },
    localStorage: { removeItem: function (key) { store.delete(key); } },
  };
  const help = src.slice(src.indexOf('  function rememberStopReason('), src.indexOf('  function clockTime('));
  vm.runInNewContext(help + '\nthis.api = { remember: rememberStopReason, restore: restoreLastStop, clear: clearLastStop };', sandbox);

  sandbox.api.remember('profile-open', 900);
  assert.deepEqual(JSON.parse(store.get('autofish.laststop.v1')), { reason: 'profile-open', at: 900, tabId: 'tab-a' });
  sandbox.api.restore();
  assert.equal(state.stopReason, 'profile-open', 'an idle reload shows the named stop, not generic idle');

  state.phase = 'running';
  state.stopReason = null;
  sandbox.api.restore();
  assert.equal(state.stopReason, null, 'a live run never inherits the old stop');
  state.phase = 'idle';
  store.set('autofish.live', JSON.stringify({ phase: 'running', at: clock }));
  sandbox.api.restore();
  assert.equal(state.stopReason, null, 'an active heartbeat blocks the old stop under this page');

  store.delete('autofish.live');
  store.set('autofish.laststop.v1', JSON.stringify({ reason: 'profile-open', at: 900, tabId: 'tab-b' }));
  sandbox.api.restore();
  assert.equal(state.stopReason, null, "another tab's stop is not this tab's chip");

  store.set('autofish.laststop.v1', JSON.stringify({ reason: 'profile-open', at: 900, tabId: 'tab-a' }));
  clock = 900 + 24 * 60 * 60 * 1000 + 1;
  sandbox.api.restore();
  assert.equal(state.stopReason, null, 'an expired stop is not shown');
  sandbox.api.clear();
  assert.ok(!store.has('autofish.laststop.v1'), 'starting a run clears the history');
});

test('Resume after reload off posts one row and starts nothing', () => {
  const run = autoReloadHarness('timed', 600_000, { navType: 'reload' });
  run.store.set('autofish.live', externalHeartbeat(run, { mode: 'timed' }));
  run.reset();
  run.setResume(false);
  assert.equal(run.check(), 'session interrupted by a reload — not resumed');
  assert.equal(run.rows.length, 1);
  assert.equal(run.state.phase, 'idle');
});

test('a proven external reload at the daily cap posts one row and does not start', () => {
  const run = autoReloadHarness('timed', 600_000, { navType: 'reload' });
  run.setContinue('auto');
  run.store.set('autofish.live', externalHeartbeat(run, { mode: 'timed' }));
  run.reset();
  run.state.todayMs = run.state.dailyCapMs;
  assert.equal(run.check(), 'session ended by the reload — daily cap reached');
  assert.equal(run.rows.length, 1);
  assert.equal(run.state.phase, 'idle');
  assert.equal(run.state.fishingMs, 0);
  assert.ok(run.travel.some(function (t) { return t.type === 'cancel'; }), 'the armed walk is cancelled');
  assert.equal(run.lastExternal().reason, 'refused');
  assert.equal(run.storm(), 0, 'a refused start does not spend a storm slot');
});

test('a proven external reload outside the clock window continues into waiting', () => {
  const run = autoReloadHarness('timed', 600_000, { navType: 'reload' });
  run.setContinue('auto');
  const d = new Date(run.now());
  const h = d.getHours();
  const start = String((h + 2) % 24).padStart(2, '0') + ':00';
  const stop = String((h + 3) % 24).padStart(2, '0') + ':00';
  run.reset();
  run.state.window = { on: true, start: start, stop: stop };
  run.store.set('autofish.live', externalHeartbeat(run, { mode: 'timed' }));
  const notice = run.check();
  assert.equal(notice, 'page reloaded externally · run continued — waiting for the clock window');
  assert.equal(run.state.phase, 'waiting');
  assert.equal(run.rows.length, 0);
  assert.equal(run.state.startedAt, run.T0);
});

test('three external continuations are allowed; the fourth stops without starting', () => {
  const run = autoReloadHarness('timed', 600_000, { navType: 'reload' });
  run.setContinue('auto');
  for (let i = 0; i < 3; i++) {
    run.store.set('autofish.live', externalHeartbeat(run, { mode: 'timed' }));
    run.reset();
    assert.equal(run.check(), 'page reloaded externally · run continued');
    assert.equal(run.rows.length, 0);
    run.heartbeat();
  }
  run.store.set('autofish.live', externalHeartbeat(run, { mode: 'timed' }));
  run.reset();
  assert.equal(run.check(), 'the page reloaded repeatedly — run stopped; reload manually');
  assert.equal(run.rows.length, 1);
  assert.equal(run.state.phase, 'idle');
  assert.equal(run.lastExternal().reason, 'storm');
});

test('pagehide writes the latest heartbeat and preserves a repair marker', () => {
  const run = autoReloadHarness('flow', 600_000, { navType: 'reload' });
  run.reset();
  run.state.phase = 'running';
  run.state.startedAt = run.T0;
  run.state.fishingMs = 1000;
  run.state.catchCount = 2;
  run.state.lastTickAt = run.now();
  run.pageHide();
  const live = JSON.parse(run.store.get('autofish.live'));
  assert.equal(live.phase, 'running');
  assert.equal(live.tabId, 'tab-test');
  assert.equal(live.returnSpot, 'vivid-swamp-marlins-rear');

  run.reset();
  run.stall();
  run.pageHide();
  const repair = JSON.parse(run.store.get('autofish.live'));
  assert.equal(repair.autoReload, true, 'the repair marker survives the pagehide write');
  assert.match(src, /window\.addEventListener\('pagehide', onPageHide\)/);
  assert.match(src, /window\.removeEventListener\('pagehide', onPageHide\)/);
});

test('the tab id is created once and is null when sessionStorage is blocked', () => {
  const run = autoReloadHarness('timed', 600_000, { tabId: null });
  const first = run.tabId();
  assert.ok(first && first.indexOf('tab-') === 0);
  assert.equal(run.tabId(), first, 'the same tab keeps its id');
  const blocked = autoReloadHarness('timed', 600_000, { storageBlocked: true });
  assert.equal(blocked.tabId(), null);
});

test('a reload across midnight keeps the new day budget', () => {
  const midnight = new Date(2026, 0, 1, 0, 0, 0).getTime();
  const run = autoReloadHarness('timed', 15 * 60_000, { navType: 'reload', t0: midnight - 10 * 60_000 });
  run.setContinue('auto');
  run.store.set('autofish.live', externalHeartbeat(run, {
    mode: 'timed',
    at: midnight - 60_000,
    todayMs: 3 * 60 * 60_000
  }));
  run.reset();
  assert.equal(run.check(), 'page reloaded externally · run continued');
  assert.equal(run.state.todayMs, 0, 'yesterday is not charged to today');
  assert.equal(run.state.fishingMs, 600_000, 'the run keeps its carried time');
});

test('the external reload reason has its own receipt copy', () => {
  assert.match(src, /external: 'external reload'/);
});

test('a cast stall says how long the silence was and which retry is next', () => {
  assert.ok(src.includes('cast stalled — no prompt or dial for '), 'the banner names the measured silence');
  assert.ok(src.includes("'retrying ' + (usedTries + 1) + ' of ' + maxTries"), 'and the live retry count');
  assert.ok(src.includes("' retries used'"), 'the last wait says the budget is spent instead of lying');
  assert.ok(!src.includes('check for a profile popup'), 'the unmeasured profile guess is gone');
  assert.match(src, /function stallRetryMax\(\)/);
  assert.match(src, /api\.MAX_RETRIES/);
  assert.match(src, /api\.CAST_STALL_MS/);
});

test('every stop reason reads in words, and a stalled stop carries its silence', () => {
  const from = src.indexOf('var PAUSE_WHY = {');
  const to = src.indexOf('function clockTime(at)');
  const box = {};
  vm.runInNewContext(src.slice(from, to) + '\nthis.pauseWhy = PAUSE_WHY; this.stopWhy = STOP_WHY;', box);
  assert.equal(box.stopWhy['cast-stall'], 'the cast never landed');
  assert.equal(box.stopWhy.duration, 'the timer finished');
  assert.equal(box.stopWhy['daily-cap'], 'the daily cap was reached');
  assert.equal(box.stopWhy.window, 'the clock window closed');
  assert.equal(box.stopWhy['core-crash'], 'the fishing core kept stopping');
  assert.equal(box.stopWhy.detector, 'the dial could not be found at this view size');
  Object.keys(box.pauseWhy).forEach(function (reason) {
    assert.equal(box.stopWhy[reason], box.pauseWhy[reason], 'pause and stop copy agree for ' + reason);
  });
  assert.match(src, /stopNote = 'last stop: ' \+ \(STOP_WHY\[state\.stopReason\] \|\| state\.stopReason\)/);
  assert.match(src, /state\.stopReason === 'cast-stall' && lastStall/);
});

test('the last-stall line names the facts that explain it', () => {
  const at = src.indexOf('function stallEvidenceText(ev)');
  assert.ok(at >= 0, 'stallEvidenceText exists');
  const box = {};
  vm.runInNewContext('var diagMemo = { stall: { valid: false }, rowFormats: 0 };\n' +
    src.slice(at, src.indexOf('\n  }', at) + 4) + '\nthis.text = stallEvidenceText;', box);
  assert.equal(
    box.text({ sinceBubbleMs: 92_000, sinceDialMs: 95_000, seat: 'seated', profileOpen: false, presses: 61, pressesLanded: 50, visible: true }),
    'last stall: no prompt for 92 s · no dial · seated · no profile · 61 presses · 50 landed');
  assert.equal(box.text({ sinceBubbleMs: null, sinceDialMs: null, seat: 'unknown', profileOpen: true, visible: false }),
    'last stall: no prompt seen · no dial seen · seat unknown · profile open · tab hidden');
  assert.equal(box.text(null), '', 'no evidence is no line');
});

test('a cast-stall incident records its evidence once, exposes it, and keeps it', () => {
  assert.match(src, /function recordStall\(status\)/);
  assert.match(src, /if \(stallRecordedAt === at\) return;/);
  assert.match(src, /window\.__panel\.lastStall = lastStall/);
  assert.match(src, /__panel\.lastStall = lastStall/);
  assert.match(src, /recordStall\(status\);/);
  assert.match(src, /stall: lastStall/);
  assert.match(src, /renderDiagStall\(\);/);
  assert.match(src, /seatState/);
  assert.match(src, /lastAttemptLoss/);
});

test('the last-hold line names what the detectors actually saw', () => {
  const at = src.indexOf('function holdEvidenceText(ev)');
  assert.ok(at >= 0, 'holdEvidenceText exists');
  const box = {};
  vm.runInNewContext('var diagMemo = { hold: { valid: false }, rowFormats: 0 };\n' +
    src.slice(at, src.indexOf('\n  }', at) + 4) + '\nthis.text = holdEvidenceText;', box);
  assert.equal(
    box.text({ parseWhy: 'noprice', shapeWhy: null, cardFrac: null, sinceDialCloseMs: 8200 }),
    'last hold: no card · parse noprice · 8.2 s after the dial',
    'a card the bot could not read names the parse failure');
  assert.equal(box.text({ parseWhy: 'empty' }), 'last hold: no card text at all',
    'a silent game says the card never drew text');
  assert.equal(box.text(null), '', 'no evidence is no line');
});

test('the Flow control is one static glass word, normal case and neutral', () => {
  assert.ok(src.includes('.icon.mode{display:inline-flex'), 'the static glass pill exists');
  assert.match(src, /\.icon\.mode\{[^}]*border:1px solid var\(--af-stroke\)/, 'the pill shares the glass stroke');
  assert.match(src, /\.icon\.mode\{[^}]*background:linear-gradient\(145deg,rgba\(255,255,255,\.075\)[^}]*var\(--af-glass-control\)/, 'the pill shares the glossy glass gradient');
  assert.match(src, /\.icon\.mode\{[^}]*box-shadow:var\(--af-highlight\)[^}]*backdrop-filter:blur\(12px\) saturate\(1\.1\)/, 'the pill shares the highlight and blur');
  assert.match(src, /\.icon\.mode\{[^}]*letter-spacing:normal[^}]*text-transform:none/, 'the label is normal case with no wide tracking');
  assert.ok(!src.includes('.icon.mode.flow-on{color:#8fe6c0'), 'Flow no longer uses mint text');
  assert.match(src, /\.icon\.mode\.flow-on\{[^}]*color:#e8ecef[^}]*border-color:rgba\(255,255,255,\.30\)/, 'Flow uses a brighter neutral glass');
  assert.ok(!/\.icon\.mode\.flow-on\{[^}]*126,231,199/.test(src), 'Flow has no mint edge');
  assert.ok(!src.includes('af-flow'), 'no Flow animation or gradient remains');
  assert.ok(!src.includes('mode-wave'), 'the SVG wave is gone');
  assert.ok(!src.includes('af-wave-grad'), 'the wave gradient is gone');
  assert.ok(!src.includes('background-clip:text'), 'the label is not gradient-filled');
  assert.ok(src.includes('modeToggle.append(modeName)'), 'the control appends only the text');
  assert.ok(!src.includes('modeToggle.append(modeWave'), 'no wave node is appended');
  assert.match(src, /classList\.toggle\('flow-on', flow\)/, 'the control switches its Flow treatment with the mode');
  assert.match(src, /if \(ui\.modeName\) ui\.modeName\.textContent = flow \? 'Flow' : 'Timed'/, 'only the label changes between modes');
  assert.ok(src.includes("modeToggle.setAttribute('aria-label', 'Mode: Timed. Switch to Flow.')"), 'the accessible name is present from first paint');
  assert.ok(!src.includes('flow-live'), 'no separate live-run class is left behind');
});

test('catch times render as a 12-hour clock with AM/PM', () => {
  assert.match(src, /toLocaleTimeString\(\[\], \{ hour: 'numeric', minute: '2-digit', hour12: true \}\)/, 'the shared clock helper is 12-hour');
  assert.ok(!/toLocaleTimeString\(\[\], \{ hour: '2-digit'/.test(src), 'no trophy or session time falls back to 24h');
});

test('Local capture is optional, prefilled, and probes before arming', () => {
  const ask = src.slice(src.indexOf('function openCapturePrompt'), src.indexOf('function editCaptureAddress'));
  assert.ok(ask.includes('You do not need Node.js to fish.'), 'the prompt says Node is optional');
  assert.ok(ask.includes('Catch history is already local.'), 'and that history already works without it');
  assert.ok(ask.includes('DEFAULT_CAPTURE_BASE'), 'the default address is prefilled');
  assert.ok(ask.includes("'Use default'"), 'a one-click default address exists');
  assert.ok(ask.includes('await probeCaptureServer(base)'), 'the server is tested before the capture is armed');
  assert.ok(ask.includes('No server answered at '), 'a failed probe names the address');
  assert.ok(ask.includes('You can leave Local capture off.'), 'and offers the no-capture path');
  assert.ok(!ask.includes('window.prompt(') && !ask.includes('window.confirm('), 'the prompt stays inline');
});

test('the dirty signature covers focus, gift stage and chain, not just counters', () => {
  assert.match(src, /state\.chain, inFocusSession\(\),/, 'a focus session or chain change must request a paint');
  assert.match(src, /status && status\.gift \? status\.gift\.stage : null/, 'a gift stage change must request a paint');
  assert.match(src, /status && status\.gift \? status\.gift\.blocked : null/, 'a gift blocked transition must request a paint');
  assert.match(src, /status && status\.resultMissing \? Math\.floor/, 'the held-result seconds are part of the visible state');
  assert.match(src, /giftDiagText\(status\)/, 'the gift diagnostic evidence is part of the visible state');
  assert.match(src, /stallEvidenceText\(lastStall\)/, 'the stall diagnostic evidence is part of the visible state');
  assert.match(src, /receiptLatest \? \[receiptLatest\.startedAt/, 'a receipt change is part of the visible state');
});

test('receipts persist on transitions only, under the bounded profile key', () => {
  assert.ok(src.includes("var RECEIPT_KEY_PREFIX = 'autofish:receipt:v1:'"), 'the documented key prefix');
  assert.ok(src.includes('var RECEIPT_LIMIT = 5;'), 'five receipts per profile');
  const observer = src.slice(src.indexOf('function observeReceiptTransition'), src.indexOf('function receiptStopText'));
  assert.match(observer, /recordReceiptPause\(at, after\.pauseReason\)/, 'a pause transition is recorded');
  assert.match(observer, /recordReceiptResume\(at\)/, 'a resume transition is recorded');
  assert.match(observer, /finalizeReceipt\(before, after, at\)/, 'a stop transition finalizes once');
  assert.match(observer, /persistReceiptDraft\(at\)/, 'the transition persists a draft');
  const tick = src.slice(src.indexOf('function tickOnce(tp)'), src.indexOf('function onVisible()'));
  assert.ok(tick.length > 0, 'tickOnce is present');
  assert.equal(tick.includes('persistReceiptDraft'), false, 'the 1 Hz tick never writes a receipt');
  assert.equal(tick.includes('renderReceipt'), false, 'the 1 Hz tick never paints the row directly');
  assert.match(src, /function saveReceipts\(\)[\s\S]*?catch \(e\)[\s\S]*?receiptStoreError/, 'a blocked/full store is caught and reported');
  assert.match(src, /function loadReceipts[\s\S]*?normalizeList/, 'malformed storage goes through the pure normalizer');
});

test('the Last run row is collapsed, local-only and never a network export', () => {
  assert.match(src, /var receiptBody = el\('div', 'receipt-body'\)/, 'the body is a real region');
  assert.match(src, /receiptHead\.setAttribute\('aria-expanded', 'false'\)/, 'collapsed by default');
  assert.match(src, /receiptBox\.classList\.toggle\('open', receiptBoxOpen\)/, 'the row opens on demand');
  assert.match(src, /receiptCopyBtn\.addEventListener\('click', copyReceipt\)/, 'Copy is wired');
  assert.match(src, /receiptDownloadBtn\.addEventListener\('click', downloadReceipt\)/, 'Download is wired');
  const copy = src.slice(src.indexOf('function copyReceipt'), src.indexOf('function recordStall'));
  assert.match(copy, /navigator\.clipboard\.writeText/, 'Copy uses the local clipboard');
  assert.match(copy, /new Blob\(\[text\], \{ type: 'application\/json' \}\)/, 'Download serializes a Blob');
  assert.ok(!/fetch\(/.test(copy), 'neither action performs a network request');
});

test('the Species row reads the cached completion and adds no storage or tracker work to the tick', () => {
  assert.match(src, /var speciesBox = el\('div', 'speciesbox hide'\)/, 'the row starts hidden until the core provides completion');
  assert.match(src, /speciesHead\.setAttribute\('aria-expanded', 'false'\)/, 'the row is collapsed by default');
  assert.match(src, /speciesHead\.addEventListener\('click'/, 'the head is the expand control');
  assert.match(src, /speciesBox\.classList\.toggle\('open', speciesBoxOpen\)/, 'the body opens on demand');
  assert.match(src, /var local = \(book && book\.completion\) \|\| null;/, 'the panel keeps the local completion from F.log()');
  assert.match(src, /book\.gameCompletion/, 'the panel prefers the game collection when the core provides it');
  assert.match(src, /book\.speciesSource !== 'local'/, 'the panel honors an explicit local source even if a completion was passed');
  assert.match(src, /window\.AutoFishLedger[\s\S]{0,120}speciesNewSince/, 'the receipt boundary uses the pure helper');
  assert.match(src, /Local ledger · Last run \+' : 'Last run \+'\) \+ n \+ ' new species/, 'Last run is labelled local only in game-synced mode');
  assert.match(src, /receiptNewSpecies\(receiptLatest, local\)/, 'Last run always derives from the local completion, never the game collection');
  const tracker = src.slice(src.indexOf('function currentLog'), src.indexOf('function renderLog'));
  assert.match(tracker, /fish\(\)\.log/, 'the tracker reads the cached log');
  assert.ok(!/localStorage|fetch\(/.test(tracker), 'the tracker never touches storage or the network');
  const tick = src.slice(src.indexOf('function tickOnce(tp)'), src.indexOf('function onVisible()'));
  assert.equal(tick.includes('speciesCompletion'), false, 'the 1 Hz tick never scans the catalogue');
  assert.equal(tick.includes('renderSpecies'), false, 'the 1 Hz tick never paints the row directly');
  assert.match(src, /c\.caught, c\.total, c\.missing\.length/, 'completion counts are in the dirty signature');
  assert.match(src, /log\.updatedAt \|\| log\.since/, 'a ledger update marker is in the dirty signature');
  assert.match(src, /new species \+' \+ newSpecies/, 'Last run derives the count at render time');
  assert.match(src, /typeof r\.endedAt !== 'number'/, 'a receipt without a closed end does not claim a new-species count');
  assert.equal(src.includes("'autofish:species"), false, 'the tracker adds no persistent key');
  assert.match(src, /var speciesGroups = el\('div', 'species-groups'\)/, 'the group rows are built once with the panel');
  assert.match(src, /SPECIES_GROUP_ROWS/, 'the four location rows have a fixed order');
  assert.ok(!src.includes('Events & other'), 'the unwanted Events & other block is gone');
  assert.ok(!src.includes('Event pages'), 'the unwanted Event pages row is gone');
  assert.ok(!src.includes("label: 'Other'"), 'the unwanted Other row is gone');
  assert.match(src, /el\('div', 'species-loc'\)/, 'group rows use their own class, not the 8 tier rows');
  assert.match(src, /SPECIES_MISSING_GROUP_IDS/, 'the grouped missing sections have a fixed order');
  assert.match(src, /el\('div', 'species-missing-group hide'\)/, 'missing sections are built once and toggled in place');
  assert.match(src, /Array\.isArray\(c\.groups\)/, 'the panel reads the cached group projection');
  assert.match(src, /Missing species by location, scrollable list/, 'the scroll region names the grouped missing list');
  assert.match(src, /function renderMissingNames/, 'missing names render as individual colored spans');
  assert.match(src, /species-missing-name/, 'missing fish names have their own span class');
  assert.match(src, /TIER_COLORS\[rarity\]/, 'missing names use the rarity color map');
  assert.match(src, /game collection · synced/, 'the note names the synced game source');
});

test('panel layout and interaction: stable gutter, batched drag, chip spotlight, native trophy image menu', () => {
  assert.ok(src.includes('scrollbar-gutter:stable'), 'the body reserves its scrollbar gutter');
  assert.ok(src.includes('@supports not (scrollbar-gutter: stable)'), 'older engines get the padding fallback');
  assert.ok(src.includes('body: body'), 'the body is exposed to the placement code');
  assert.ok(src.includes('function fitBodyToViewport()'), 'the body is capped from measured chrome, not a fixed inset');
  assert.match(src, /window\.innerHeight - 84 - 12 - chrome/, 'the fitted body leaves the HUD inset and bottom margin');
  assert.match(src, /ui\.body\.style\.maxHeight =/, 'the fitted body cap is applied to the real body');
  assert.match(src, /Math\.min\(84, window\.innerHeight - size\.h - 12\)/, 'the fallback placement can never fall off the bottom');
  const start = src.slice(src.indexOf('function startDrag('), src.indexOf('function onDrag('));
  assert.ok(start.includes('w: r.width') && start.includes('h: r.height'), 'the start rect supplies the drag size for viewport clamping');
  const drag = src.slice(src.indexOf('function onDrag('), src.indexOf('function endDrag('));
  assert.ok(drag.includes('requestAnimationFrame'), 'a drag batches pointer moves into one frame');
  assert.ok(drag.includes('translate3d('), 'the moving panel is composited by transform');
  assert.ok(!src.slice(src.indexOf('function onDrag('), src.indexOf('function endDrag(')).includes('style.left'), 'no layout write per pointermove');
  assert.ok(src.includes("host.style.transform = ''") && src.includes('host.style.left'), 'the release commits the final left/top');
  assert.ok(src.includes('window.innerWidth - dragging.w') && src.includes('window.innerHeight - dragging.h'), 'both drag paths clamp the whole card, not a 60/40 px sliver');
  assert.ok(src.includes('function endDrag(e)') && src.includes('dragging.pointerX = e.clientX'), 'the release flushes the pointerup point before committing');
  assert.ok(src.includes('dragging.pointerX - dragging.dx'), 'the frame still clamps the intended pointer position');
  assert.ok(src.includes("host.classList.add('dragging')") && src.includes("host.classList.remove('dragging')"), 'the dragging state toggles around the gesture');
  const end = src.slice(src.indexOf('function endDrag('), src.indexOf('/* -------------------------------------------------------------- loop'));
  assert.ok(end.indexOf('place();') >= 0 && end.indexOf('writeJSON(POS_KEY') > end.indexOf('place();'), 'the release persists placement after any clamp or re-place');
  assert.ok(src.includes(':host(.dragging)') && src.includes(':host(.dragging) .card'), 'host-level drag styles use :host(), or the shadow sheet cannot match them');
  assert.ok(src.includes(':host(.dragging) .card *'), 'glass controls inside the moving card also drop their filters');
  const fallbackAt = src.indexOf('@supports ((not (backdrop-filter: blur(1px))) or (-moz-appearance:none))');
  const fallbackEnd = src.indexOf("'.chime-tiers{", fallbackAt);
  assert.ok(fallbackAt > 0 && fallbackEnd > fallbackAt, 'the combined no-blur fallback is a bounded CSS block');
  assert.equal((src.match(/@supports .*backdrop-filter/g) || []).length, 1, 'one fallback block owns the opaque state');
  const firefoxFallback = src.slice(fallbackAt, fallbackEnd);
  assert.match(firefoxFallback, /backdrop-filter:none!important/, 'Firefox and no-backdrop engines drop the live filter');
  assert.match(firefoxFallback, /background-color:rgba\(18,22,28,\.96\)!important/, 'Firefox keeps an opaque background behind the controls');
  assert.match(firefoxFallback, /\.chime-tier\.on,\.icon\.mode\.flow-on\{background-color:rgba\(30,35,42,\.96\)!important\}/, 'the on state stays opaque too');
  assert.ok(src.includes('function diagPosText(') && src.includes("bits.push('cam '"), 'the player position has a formatter with a camera clamp read');
  assert.ok(src.includes('wireSpecular(modeToggle)') && src.includes('wireSpecular(tierBtn)'), 'mode pill and chime chips share the trophy spotlight');
  assert.ok(src.includes('var(--mx,50%) var(--my,50%)'), 'the spotlight follows the pointer variables');
  const ctxAt = src.indexOf("addEventListener('contextmenu'");
  const ctx = src.slice(ctxAt, ctxAt + 900);
  assert.ok(ctx.includes('composedPath()'), 'the menu allowlist inspects the real event path, not the retargeted host');
  assert.ok(ctx.includes("contains('trophy-lb-img')"), 'only the lightbox image is allowed a native menu');
  assert.ok(ctx.includes('if (!nativeImage) e.preventDefault()'), 'everything else is still swallowed');
});

test('drag batches the move and persists the post-placement resting position', () => {
  const onStart = src.indexOf('function onDrag(e)');
  const endStart = src.indexOf('function endDrag(e)');
  const endEnd = src.indexOf('/* -------------------------------------------------------------- loop', endStart);
  assert.ok(onStart > 0 && endStart > onStart && endEnd > endStart, 'drag handlers have stable boundaries');
  const frames = [];
  const host = {
    style: {},
    classList: { add: () => {}, remove: () => {} },
  };
  let stored = null;
  let placed = 0;
  const sandbox = {
    dragging: {
      dx: 50, dy: 20, baseX: 100, baseY: 100, x: 100, y: 100,
      w: 200, h: 200, pointerX: 150, pointerY: 120, raf: 0,
    },
    host,
    window: { innerWidth: 1000, innerHeight: 800, removeEventListener: () => {} },
    requestAnimationFrame: (cb) => { frames.push(cb); return frames.length; },
    cancelAnimationFrame: () => {},
    place: () => { placed++; host.style.left = '592px'; host.style.top = '84px'; },
    writeJSON: (key, pos) => { stored = { key, pos }; },
    POS_KEY: 'pos',
    collapsed: false,
    dragged: null,
    parseFloat,
    isFinite,
    Math,
  };
  vm.runInNewContext(
    src.slice(onStart, endEnd) + '\nthis.onDrag = onDrag; this.endDrag = endDrag; this.read = function () { return { dragging: dragging, dragged: dragged }; };',
    sandbox
  );
  sandbox.onDrag({ clientX: 700, clientY: 600 });
  assert.equal(frames.length, 1, 'pointermove only queues one frame');
  assert.equal(host.style.transform, undefined, 'the move is not painted before the frame');
  sandbox.onDrag({ clientX: 720, clientY: 620 });
  assert.equal(frames.length, 1, 'a second move while a frame is queued does not queue another');
  frames[0]();
  assert.equal(host.style.transform, 'translate3d(570px,488px,0)', 'the frame paints the latest pointer position after clamping');
  sandbox.endDrag({ clientX: 700, clientY: 600 });
  assert.equal(placed, 1, 'the release runs placement after committing');
  assert.equal(stored.key, 'pos');
  assert.equal(stored.pos.x, 592, 'the stored x is the rendered post-placement position');
  assert.equal(stored.pos.y, 84, 'the stored y is the rendered post-placement position');
  assert.equal(stored.pos.collapsed, false);
  assert.equal(sandbox.read().dragged.x, 592, 'the in-memory resting x matches the rendered one');
  assert.equal(sandbox.read().dragged.y, 84, 'the in-memory resting y matches the rendered one');
});

test('the in-place switch is opt-in, saved, and reaches the core on change and on start', () => {
  // No stored key is off, and only a stored true is on.
  const at = src.indexOf('prefs.inPlaceRecover = p.inPlaceRecover === true;');
  assert.ok(at >= 0, 'the preference is loaded');
  const line = src.slice(at, src.indexOf('\n', at));
  const prefs = {};
  new Function('prefs', 'p', line)(prefs, {});
  assert.equal(prefs.inPlaceRecover, false, 'no stored key is off');
  new Function('prefs', 'p', line)(prefs, { inPlaceRecover: true });
  assert.equal(prefs.inPlaceRecover, true);
  new Function('prefs', 'p', line)(prefs, { inPlaceRecover: 'yes' });
  assert.equal(prefs.inPlaceRecover, false, 'only true is on');

  assert.match(src, /function inPlaceOn\(\) \{\s+return !!\(window\.__panel && window\.__panel\.inPlaceRecover === true\);/,
    'one owner for the default');
  assert.match(src, /window\.__panel\.inPlaceRecover = prefs\.inPlaceRecover === true;/, 'the live flag follows the saved preference');
  assert.match(src, /'Recover a stuck catch without reloading'/, 'the switch is named');
  assert.match(src, /inPlaceRecover: inPlaceOn\(\),/, 'the setting is saved');
  assert.match(src, /function tuneInPlace\(on\) \{\s+if \(window\.__fish && window\.__fish\.tune\) window\.__fish\.tune\(\{ inPlaceRecover: !!on \}\);/,
    'it reaches the core through tune, and a core without tune is left alone');
  assert.match(src, /var next = !inPlaceOn\(\);\s+if \(window\.__panel\) window\.__panel\.inPlaceRecover = next;\s+tuneInPlace\(next\);\s+savePrefs\(\);\s+markPanelDirty\(\);/,
    'on change');
  assert.match(src, /logUrl: post,\s+\}\);\s+\/\/ The core starts with its own default \(off\)\. The saved preference follows it in at once\.\s+\/\/ Self-contained on purpose:[^\n]*\s+if \(window\.__fish && window\.__fish\.tune\) window\.__fish\.tune\(\{ inPlaceRecover: !!\(window\.__panel && window\.__panel\.inPlaceRecover\) \}\);/,
    'and at the end of the core start, self-contained because a test runs that runner on its own');
  assert.match(src, /try \{ syncInPlaceSwitch\(status\); \} catch \(e\) \{\}/, 'and from the tick that reads the core status');

  // The switch sits under Auto-recover, and its tooltip says what it does.
  const from = src.indexOf("el('div', 'label', 'Recover a stuck catch without reloading')");
  const row = src.slice(from, src.indexOf('setSec.body.appendChild(inPlaceRow);'));
  assert.match(row, /inPlaceToggle\.title = '[^']*call the no-result handler built into the game once[^']*'/, 'the tooltip names the call');
  assert.match(row, /el\('button', 'icon', inPlaceOn\(\) \? 'on' : 'off'\)/, 'it shows the saved state');
  assert.ok(src.indexOf('setSec.body.appendChild(recoverRow);') < src.indexOf('setSec.body.appendChild(inPlaceRow);'),
    'it is built right after the Auto-recover row');
  assert.match(src, /bindRowTap\(inPlaceRow, inPlaceToggle\);/, 'the whole row toggles, like its neighbours');
  const sub = src.indexOf("el('div', 'subhead', 'Stuck-game recovery')");
  assert.ok(sub > 0 && sub < src.indexOf('setSec.body.appendChild(recoverRow);'), 'both recovery switches are grouped under one subhead');
  assert.match(src, /recoverHint = el\('div', 'row-hint', 'When in-place recovery is on, it tries at 8 s; if the catch is still stuck, Auto-recover reloads the game at 60 s and continues the run here\.'\)/,
    'the hint names the on condition and the order of the two stages');
  assert.ok(src.indexOf('setSec.body.appendChild(inPlaceRow);') < src.indexOf('setSec.body.appendChild(recoverHint);'), 'the hint follows the pair');
  assert.match(src, /recoverToggle\.title = 'when a catch is still stuck after in-place recovery \(if on\)[^']*'/,
    'the Auto-recover tooltip names the in-place stage before the reload');
  assert.match(src, /inPlaceToggle\.title = 'tries first:[^']*'/,
    'the in-place tooltip says it runs first');
});

test('a restarted core gets the in-place preference back, and an old core is left alone', () => {
  const at = src.indexOf('function syncInPlaceSwitch(status)');
  assert.ok(at >= 0, 'the sync exists');
  let want = false;
  const tuned = [];
  const sync = new Function('inPlaceOn', 'tuneInPlace',
    src.slice(at, src.indexOf('\n  }', at) + 4) + '\nreturn syncInPlaceSwitch;')(() => want, (on) => tuned.push(on));
  sync({ inPlaceRecover: false });
  assert.deepEqual(tuned, [], 'agreement needs no call');
  sync({ inPlaceRecover: true });
  assert.deepEqual(tuned, [false], 'the core is on and the owner wants it off: push off');
  want = true;
  sync({ inPlaceRecover: false });
  assert.deepEqual(tuned, [false, true], 'the core restarted with its default: push the preference back in');
  sync({});
  sync(null);
  assert.equal(tuned.length, 2, 'an old core that reports no switch is never tuned');
});

test('the last-hold line also reports what the game and the loop measured, and how an in-place call ended', () => {
  const at = src.indexOf('function holdEvidenceText(ev)');
  const box = {};
  vm.runInNewContext('var diagMemo = { hold: { valid: false }, rowFormats: 0 };\n' +
    src.slice(at, src.indexOf('\n  }', at) + 4) + '\nthis.text = holdEvidenceText;', box);
  const plain = 'last hold: no card text at all · 8.0 s after the dial';
  assert.equal(box.text({ parseWhy: 'empty', sinceDialCloseMs: 8000 }), plain,
    'evidence from a core that read none of it reads exactly as before');
  const full = {
    parseWhy: 'empty', sinceDialCloseMs: 8000,
    lock: ['waiting-for-result'], isFishing: false, canCatch: false,
    fish: 'Walleye', rarity: 'Uncommon', challenge: 'a7d14e46', dialCause: 'unknown', sinceReelMs: 40741,
  };
  const measured = ' · game lock waiting-for-result · fish Walleye (Uncommon) · dial by unknown · 40.7 s since REEL' +
    ' · fishing false · can catch false · challenge a7d14e46';
  assert.equal(box.text(full), plain + measured);
  assert.equal(box.text(Object.assign({}, full, { lock: [] })), plain + ' · game lock none' + measured.slice(' · game lock waiting-for-result'.length),
    'a lock that lifted is said in words');
  assert.equal(box.text(Object.assign({}, full, { recovered: 'in-place', recoverMs: 0 })),
    plain + ' · recovered in place (0 ms)' + measured, 'a recovery is named first among the new facts');
  assert.equal(box.text(Object.assign({}, full, { recoverWhy: 'lock-held', recoverMs: 2000 })),
    plain + ' · in-place call failed: lock-held (2000 ms)' + measured, 'and so is a failed one, with its reason');
  const before = box.rowFormats;
  assert.equal(box.text(full), plain + measured, 'the same evidence gives the same line');
  assert.equal(box.rowFormats, before, 'from the memo, not rebuilt');
});

test('the receipt carries the latch evidence with the lock list as one string', () => {
  const at = src.indexOf('function receiptHold(ev)');
  assert.ok(at >= 0, 'the receipt adapter exists');
  const receiptHold = new Function(src.slice(at, src.indexOf('\n  }', at) + 4) + '\nreturn receiptHold;')();
  const ev = { n: 72, lock: ['chat', 'waiting-for-result'], fish: 'Walleye', sinceReelMs: null };
  const out = receiptHold(ev);
  assert.equal(out.lock, 'chat+waiting-for-result', 'a list the receipt can keep');
  assert.equal(out.fish, 'Walleye');
  assert.equal(out.n, 72);
  assert.deepEqual(ev.lock, ['chat', 'waiting-for-result'], 'the evidence itself is not rewritten');
  const bare = { n: 1, lock: null };
  assert.equal(receiptHold(bare), bare, 'evidence without a list passes through as is');
  assert.equal(receiptHold(null), null);
  assert.match(src, /lastResultMissing: receiptHold\(status \? \(status\.resultMissingAttempt \|\| status\.lastResultMissing\) : null\),/,
    'the run item uses it');
});

test('the PiP Reload game paths reuse the stuck-catch helper and the blind/panel-error hatch', () => {
  const code = src.slice(src.indexOf('function reloadStuckCatch('), src.indexOf('function attemptRepairReload('));
  const T = 1800000000000;
  function run(opts) {
    const o = opts || {};
    const log = { receipt: [], drafts: 0, amends: [], dirty: 0, reloads: 0 };
    const box = {
      Date: { now: () => T },
      banner: '',
      recordReceiptReload: (reason, outcome, continued, at) => { log.receipt.push([reason, outcome, continued, at]); },
      persistReceiptDraft: () => { log.drafts++; },
      amendReceiptReload: (outcome, continued, at) => { log.amends.push([outcome, continued, at]); },
      markPanelDirty: () => { log.dirty++; },
      window: { location: { reload: () => { log.reloads++; if (o.throwReload) throw new Error('blocked'); } } },
    };
    vm.runInNewContext(code + '\nreloadStuckCatch();', box);
    return { box, log };
  }
  const ok = run();
  assert.deepEqual(ok.log.receipt, [['result-missing', 'reloaded', true, T]], 'records the result-missing reload before navigating');
  assert.equal(ok.log.drafts, 1);
  assert.equal(ok.log.reloads, 1);
  assert.equal(ok.box.banner, '');
  assert.equal(ok.log.amends.length, 0);
  const failed = run({ throwReload: true });
  assert.equal(failed.log.reloads, 1);
  assert.deepEqual(failed.log.amends, [['reload-failed', false, T]], 'a blocked reload is amended honestly');
  assert.equal(failed.log.drafts, 2, 'and the draft is persisted again');
  assert.equal(failed.box.banner, 'reload the game tab to clear the stuck catch');
  assert.equal(failed.log.dirty, 1);

  const whyCode = src.slice(src.indexOf('function reloadHatchNow('), src.indexOf('function pipContentSize('));
  function why(opts) {
    const o = opts || {};
    const box = {
      state: o.state || { phase: 'running', pauseReason: null },
      banner: o.banner || '',
      resultMissingNow: () => !!o.resultMissing,
      blindFacts: () => ({}),
      window: { AutoFishSession: { blindWarning: () => (o.blindMs == null ? null : o.blindMs) } },
    };
    vm.runInNewContext(whyCode + '\nthis.why = pipReloadWhy(null);', box);
    return box.why;
  }
  assert.equal(why({ resultMissing: true, state: { phase: 'paused', pauseReason: 'result-missing' } }), 'result-missing');
  assert.equal(why({}), '');
  assert.equal(why({ banner: 'panel error — boom' }), 'panel-error');
  assert.equal(why({ banner: 'panel error — boom', state: { phase: 'paused', pauseReason: 'user' } }), 'panel-error');
  assert.equal(why({ banner: 'panel error — boom', blindMs: 185000 }), 'panel-error', 'a panel error outranks a blind warning, as in the main panel');
  assert.equal(why({ blindMs: 185000 }), 'detector-blind');
  assert.equal(why({ blindMs: 185000, state: { phase: 'idle', pauseReason: null } }), '', 'no reload hatch while idle');
});

test('Last seat heartbeat carries the lastSeat record only for the Last seat preference', () => {
  const run = autoReloadHarness();
  run.setSeatSnapshot({ scene: 'winter-cottage', x: 123.4, y: 234.5, face: 'ArrowLeft', seat: 'x1', at: 111 });
  run.setReturnSpot('last-seat');
  run.heartbeat();
  let live = JSON.parse(run.store.get('autofish.live'));
  assert.equal(live.returnSpot, 'last-seat');
  assert.deepEqual(live.lastSeat, { scene: 'winter-cottage', x: 123.4, y: 234.5, face: 'ArrowLeft', at: 111 },
    'the heartbeat carries the saved seat shape');
  assert.deepEqual(JSON.parse(run.store.get('autofish.lastseat.v1:default')),
    { scene: 'winter-cottage', x: 123.4, y: 234.5, face: 'ArrowLeft', at: 111 }, 'the panel stores the seat per profile');

  run.setReturnSpot('vivid-swamp-marlins-rear');
  run.heartbeat();
  live = JSON.parse(run.store.get('autofish.live'));
  assert.equal(live.returnSpot, 'vivid-swamp-marlins-rear');
  assert.equal('lastSeat' in live, false, 'the fixed Vivid Swamp route carries no lastSeat');

  run.setReturnSpot('');
  run.heartbeat();
  live = JSON.parse(run.store.get('autofish.live'));
  assert.equal('returnSpot' in live, false, 'Off writes no returnSpot');
  assert.equal('lastSeat' in live, false, 'Off writes no lastSeat');
});

test('a repair reload arms the last seat in another zone from the heartbeat or the stored record', () => {
  function repairRun(withLiveSeat) {
    const run = autoReloadHarness();
    run.setSeatSnapshot({ scene: 'winter-cottage', x: 123.4, y: 234.5, face: 'ArrowLeft', seat: 'x1', at: 111 });
    run.setReturnSpot('last-seat');
    run.heartbeat();
    const live = JSON.parse(run.store.get('autofish.live'));
    live.autoReload = true;
    live.autoReloadWhy = 'result-missing';
    if (withLiveSeat) {
      run.store.delete('autofish.lastseat.v1:default');
    } else {
      delete live.lastSeat;
      run.store.set('autofish.live', JSON.stringify(live));
    }
    if (withLiveSeat) run.store.set('autofish.live', JSON.stringify(live));
    run.reset();
    return run;
  }
  const expected = { type: 'start', spot: 'last-seat', seat: { scene: 'winter-cottage', x: 123.4, y: 234.5, face: 'ArrowLeft', at: 111 } };
  const fromLive = repairRun(true);
  assert.equal(fromLive.check(), 'game reloaded after a stuck catch · run continued');
  assert.deepEqual(JSON.parse(JSON.stringify(fromLive.travel)), [expected], 'the live lastSeat arms the walk when storage is gone');
  assert.match(fromLive.banners[0].msg, /returning to the last seat in Winter Cottage/);
  const fromStore = repairRun(false);
  assert.equal(fromStore.check(), 'game reloaded after a stuck catch · run continued');
  assert.deepEqual(JSON.parse(JSON.stringify(fromStore.travel)), [expected], 'the stored profile record arms the walk when the heartbeat has no lastSeat');
  assert.match(fromStore.banners[0].msg, /returning to the last seat in Winter Cottage/);
});

test('an external reload carries lastSeat and arms the last seat even without a stored record', () => {
  const run = autoReloadHarness('timed', 600_000, { navType: 'reload' });
  run.setContinue('auto');
  run.store.set('autofish.live', externalHeartbeat(run, {
    mode: 'timed',
    returnSpot: 'last-seat',
    lastSeat: { scene: 'fishing', x: 140, y: 300, face: 'ArrowLeft', seat: 'x1', at: 222 }
  }));
  run.reset();
  assert.equal(run.check(), 'page reloaded externally · run continued');
  assert.deepEqual(JSON.parse(JSON.stringify(run.travel)), [
    { type: 'start', spot: 'last-seat', seat: { scene: 'fishing', x: 140, y: 300, face: 'ArrowLeft', at: 222 } }
  ]);
  assert.match(run.banners[0].msg, /returning to the last seat in Fishing Pier/);
});

test('Continue Flow at another zone tries the seat here when the saved last seat cannot be reached from the map', () => {
  const seat = { scene: 'winter-cottage', x: 382.6, y: 609.5, face: 'ArrowDown', seat: 'portable-down', at: 111 };
  const armedSeat = { scene: 'winter-cottage', x: 382.6, y: 609.5, face: 'ArrowDown', at: 111 };
  const run = autoReloadHarness('flow', 600_000, { navType: 'reload' });
  run.setScene('fishing');
  run.store.set('autofish.live', externalHeartbeat(run, { returnSpot: 'last-seat', lastSeat: seat }));
  run.reset();
  assert.equal(run.check(), 'reload interrupted — continue or start fresh', 'an external reload with Ask offers Continue Flow');
  assert.equal(run.prompts.length, 1, 'the owner chooses');
  assert.equal(run.travel.length, 0, 'nothing is armed before the owner chooses');
  run.prompts[0].onOk();
  assert.deepEqual(JSON.parse(JSON.stringify(run.travel)), [{ type: 'start', spot: 'last-seat', seat: armedSeat }],
    'the saved seat is still the spot the route starts with');
  assert.equal(run.banners[0].msg,
    'page reloaded externally · run continued · last seat is in Winter Cottage — cannot be reached from here; trying the seat here in Fishing Pier');
  assert.equal(run.state.phase, 'running', 'the run continues and the route sits where the character stands');
});

test('the sit-here banner only shows for an unreachable saved scene; reachable and same-scene returns keep the returning banner', () => {
  const winterSeat = { scene: 'winter-cottage', x: 382.6, y: 609.5, face: 'ArrowDown', seat: 'portable-down', at: 111 };
  const pierSeat = { scene: 'fishing', x: 576.5, y: 733, face: 'ArrowDown', seat: 'x576/728', at: 222 };
  function external(scene, seat) {
    const run = autoReloadHarness('timed', 600_000, { navType: 'reload' });
    run.setContinue('auto');
    run.setScene(scene);
    run.store.set('autofish.live', externalHeartbeat(run, { mode: 'timed', returnSpot: 'last-seat', lastSeat: seat }));
    run.reset();
    assert.equal(run.check(), 'page reloaded externally · run continued');
    return run;
  }
  const same = external('winter-cottage', winterSeat);
  assert.match(same.banners[0].msg, /run continued · returning to the last seat in Winter Cottage$/,
    'the saved scene keeps the returning banner');
  const reachable = external('main', pierSeat);
  assert.match(reachable.banners[0].msg, /run continued · returning to the last seat in Fishing Pier$/,
    'a saved scene with a World Map tile keeps the returning banner even from another zone');
  const unknown = external(null, winterSeat);
  assert.match(unknown.banners[0].msg, /run continued · returning to the last seat in Winter Cottage$/,
    'an unreadable scene keeps the generic banner; the route decides later');

  // The auto-reload repair path uses the same lead.
  const repair = autoReloadHarness();
  repair.setSeatSnapshot(winterSeat);
  repair.setReturnSpot('last-seat');
  repair.heartbeat();
  const live = JSON.parse(repair.store.get('autofish.live'));
  live.autoReload = true;
  live.autoReloadWhy = 'result-missing';
  repair.store.set('autofish.live', JSON.stringify(live));
  repair.setScene('fishing');
  repair.reset();
  assert.equal(repair.check(), 'game reloaded after a stuck catch · run continued');
  assert.equal(repair.travel.length, 1, 'the saved seat is still armed');
  assert.equal(repair.banners[0].msg,
    'game reloaded after a stuck catch · run continued · last seat is in Winter Cottage — cannot be reached from here; trying the seat here in Fishing Pier');
});

test('Last seat with no saved seat arms no walk and shows the honest banner', () => {
  const run = autoReloadHarness();
  run.setReturnSpot('last-seat');
  run.heartbeat();
  const live = JSON.parse(run.store.get('autofish.live'));
  assert.equal('lastSeat' in live, false, 'no snapshot means no lastSeat in the heartbeat');
  live.autoReload = true;
  live.autoReloadWhy = 'result-missing';
  run.store.set('autofish.live', JSON.stringify(live));
  run.reset();
  assert.equal(run.check(), 'game reloaded after a stuck catch · run continued');
  assert.equal(run.travel.length, 0, 'no seat, no walk');
  assert.match(run.banners[0].msg, /no saved last seat yet — not travelling; sit manually/);

  const ext = autoReloadHarness('timed', 600_000, { navType: 'reload' });
  ext.setContinue('auto');
  ext.store.set('autofish.live', externalHeartbeat(ext, { mode: 'timed', returnSpot: 'last-seat' }));
  ext.reset();
  assert.equal(ext.check(), 'page reloaded externally · run continued');
  assert.equal(ext.travel.length, 0, 'external reload with no seat arms no walk');
  assert.match(ext.banners[0].msg, /no saved last seat yet — not travelling; sit manually/);
});

test('a valid last seat that cannot be armed shows a distinct honest banner', () => {
  const seat = { scene: 'fishing', x: 140, y: 300, face: 'ArrowLeft', seat: 'x1', at: 222 };
  const run = autoReloadHarness('flow', 600_000, { armFails: true });
  run.setSeatSnapshot(seat);
  run.setReturnSpot('last-seat');
  run.heartbeat();
  const live = JSON.parse(run.store.get('autofish.live'));
  live.autoReload = true;
  live.autoReloadWhy = 'result-missing';
  run.store.set('autofish.live', JSON.stringify(live));
  run.reset();
  assert.equal(run.check(), 'game reloaded after a stuck catch · run continued');
  assert.equal(run.travel.length, 1, 'the core was asked to arm the walk');
  assert.match(run.banners[0].msg, /could not arm return to last seat in Fishing Pier — not travelling; sit manually/,
    'a saved seat with a failed arm is not reported as no saved seat');

  const ext = autoReloadHarness('timed', 600_000, { navType: 'reload', armFails: true });
  ext.setContinue('auto');
  ext.store.set('autofish.live', externalHeartbeat(ext, { mode: 'timed', returnSpot: 'last-seat', lastSeat: seat }));
  ext.reset();
  assert.equal(ext.check(), 'page reloaded externally · run continued');
  assert.equal(ext.travel.length, 1, 'external continuation asks the core to arm');
  assert.match(ext.banners[0].msg, /could not arm return to last seat in Fishing Pier — not travelling; sit manually/);
  assert.ok(!ext.banners[0].msg.includes('no saved last seat'), 'external banner is distinct too');
});

test('opt-in Discord status: off by default, loopback helper only, narrow payload, cleared on exit', () => {
  assert.ok(src.includes("var DEFAULT_DISCORD_BASE = 'http://127.0.0.1:8732';"), 'loopback default helper address');
  assert.ok(src.includes('prefs.discordPresence = p.discordPresence === true;'), 'off unless the stored pref is literally true');
  assert.ok(src.includes('prefs.discordBase = validDiscordBase(p.discordBase) || DEFAULT_DISCORD_BASE;'), 'stored helper address is validated');

  const validSrc = src.slice(src.indexOf('function validDiscordBase'), src.indexOf('function discordServer'));
  const vb = {};
  vm.runInNewContext(validSrc + '\nthis.valid = validDiscordBase;', vb);
  assert.equal(vb.valid('http://127.0.0.1:8732'), 'http://127.0.0.1:8732', 'the default helper address is valid');
  assert.equal(vb.valid('  http://127.0.0.1:8790/  '), 'http://127.0.0.1:8790', 'trimmed and trailing slash removed');
  assert.equal(vb.valid('https://helper.test:443'), 'https://helper.test:443', 'https addresses are accepted');
  assert.equal(vb.valid('http://[::1]:8732'), 'http://[::1]:8732', 'bracketed IPv6 is accepted');
  assert.equal(vb.valid('http://127.0.0.1'), '', 'a port is required');
  assert.equal(vb.valid('http://127.0.0.1:0'), '', 'port 0 is rejected');
  assert.equal(vb.valid('http://127.0.0.1:65536'), '', 'ports above 65535 are rejected');
  assert.equal(vb.valid('http://127.0.0.1:8732/path'), '', 'paths are rejected');
  assert.equal(vb.valid('http://127.0.0.1:8732?x=1'), '', 'queries are rejected');
  assert.equal(vb.valid('http://user@127.0.0.1:8732'), '', 'userinfo is rejected');
  assert.equal(vb.valid('ftp://127.0.0.1:8732'), '', 'only http and https are accepted');
  assert.equal(vb.valid('http://a b:8732'), '', 'spaces are rejected');
  assert.equal(vb.valid(''), '', 'an empty address is invalid');
  assert.equal(vb.valid(null), '', 'a missing address is invalid');

  const probe = src.slice(src.indexOf('function probeDiscordHelper'), src.indexOf('function openDiscordPrompt'));
  assert.ok(probe.includes("fetch(base + '/health'"), 'the helper health endpoint is probed');
  assert.ok(probe.includes('j.ok === true && j.helper === \'autofish-discord-presence\''), 'only a real AutoFish helper counts as an answer');
  assert.ok(probe.includes('AbortController'), 'the probe has a timeout');
  assert.ok(probe.includes('j.stopping !== true'), 'a helper that is stopping does not count as available');

  const prompt = src.slice(src.indexOf('function openDiscordPrompt'), src.indexOf('function editDiscordAddress'));
  assert.ok(prompt.includes('showInlinePrompt('), 'the helper address is asked in-panel');
  assert.ok(prompt.includes('validDiscordBase(typed)'), 'the typed address is validated');
  assert.ok(prompt.includes('await probeDiscordHelper(base)'), 'the helper is probed before the address is saved');
  assert.ok(prompt.includes('That is not a helper address.'), 'a malformed address says why');
  assert.ok(prompt.includes('No AutoFish Discord helper answered at '), 'a failed probe names the address');
  assert.ok(prompt.includes("'Use default'"), 'a one-click default address exists');
  assert.ok(prompt.includes("'Save & retry'"), 'the confirm action saves and retries');
  assert.ok(!prompt.includes('window.prompt(') && !prompt.includes('window.confirm('), 'the prompt stays inline');

  const edit = src.slice(src.indexOf('function editDiscordAddress'), src.indexOf('function discordTick()'));
  assert.ok(edit.includes('discordClearAt(old, true)'), 'the old helper is cleared and stopped when the address changes');
  assert.ok(edit.includes('discordBase = base;') && edit.includes('savePrefs();'), 'the validated address is saved with the prefs');
  assert.ok(edit.includes('discordTick();'), 'the new address is tried immediately');
  assert.ok(edit.includes('discordClearState();'), 'stale replies from the old address are ignored');

  const render = src.slice(src.indexOf('function renderDiscord()'), src.indexOf('/* ------------------------------------------------------------ server ----'));
  assert.ok(render.includes('var clickable = !!discordPref;'), 'the status line is clickable while enabled');
  assert.ok(render.includes('click to change the helper address'), 'the line explains what the click does');
  const lineHandlers = src.slice(src.indexOf("discordLine.addEventListener('click'"), src.indexOf("profSel.addEventListener('change'"));
  assert.ok(lineHandlers.includes('editDiscordAddress();'), 'clicking the status line edits the helper address');
  assert.ok(lineHandlers.indexOf('editDiscordAddress();') < lineHandlers.indexOf("discordLine.addEventListener('keydown'"), 'mouse and keyboard share the edit path');
  assert.ok(lineHandlers.includes("if (e.key !== 'Enter' && e.key !== ' ') return;"), 'Enter and Space open the prompt');
  assert.ok(!lineHandlers.includes('discordRetryAt = 0'), 'a click no longer only retries');
  assert.ok(src.includes("var discordLabel = el('div', 'label', 'Discord status');"), 'the toggle row is labelled Discord status');
  assert.ok(src.includes('discordRow.append(discordLabel, discordToggle);'));
  assert.ok(src.includes('[discordLabel, discordToggle],'), 'the toggle has an accessible name');
  assert.ok(src.includes('discordToggle: discordToggle, discordLine: discordLine,'), 'row and line are registered in ui');
  assert.ok(src.includes("var discordLine = el('div', 'capture hide', '');"), 'status line sits under the panel');
  assert.ok(src.includes('renderDiscord();'), 'render refreshes the line');

  const fn = src.slice(src.indexOf('function discordTick()'), src.indexOf('function renderDiscord()'));
  assert.ok(fn.includes('if (!discordPref) return;'), 'disabled path is one boolean branch');
  assert.ok(fn.indexOf('if (!discordPref) return;') < fn.indexOf('fetch('), 'no network work before the pref check');
  assert.ok(fn.includes('if (discordInFlight) return;'), 'one post in flight at a time');
  assert.ok(fn.includes('now - discordLastPostAt < DISCORD_HEARTBEAT_MS'), '10 s heartbeat gate');
  assert.ok(fn.includes('if (!discordLastOk && now < discordRetryAt) return;'), 'warn state backs off before retrying');
  assert.ok(fn.includes('var body = { active: true, details: act.details, state: act.state };'), 'narrow payload');
  const payload = fn.slice(fn.indexOf('var body ='), fn.indexOf('fetch('));
  assert.ok(payload.includes('body.start = act.start'), 'start timestamp is sent when present');
  assert.ok(!/profile|playerPos|species|character|coord/i.test(payload), 'no private fields in the payload');

  assert.ok(src.includes("if (typeof discordPref !== 'undefined' && discordPref) { try { discordClearActivity(); } catch (e) {} }"), 'leaving the page clears without stopping the helper');
  const clearAt = src.slice(src.indexOf('function discordClearAt'), src.indexOf('function discordClearActivity'));
  assert.ok(clearAt.includes('var payload = stop ? { active: false, stop: true } : { active: false };'), 'clear payload is explicit and stop is switch-off only');
  assert.ok(clearAt.includes('body: JSON.stringify(payload)'), 'clear sends the explicit payload');
  assert.ok(clearAt.includes('keepalive: true'), 'clear survives page teardown');
  const clearState = src.slice(src.indexOf('function discordClearState'), src.indexOf('function discordClearAt'));
  assert.ok(clearState.includes('discordWakeGen++;'), 'clearing state cancels any pending wake probe');
  assert.ok(src.includes("var DISCORD_PROTOCOL_URL = 'autofish-presence://start';"), 'one-time custom link is fixed');
  const wake = src.slice(src.indexOf('function launchDiscordHelper'), src.indexOf('function discordErrorText'));
  assert.ok(wake.includes('a.href = DISCORD_PROTOCOL_URL'), 'wake opens the custom link');
  assert.ok(wake.includes("a.target = '_blank';"), 'a new tab target keeps a blocked link from replacing the game tab');
  assert.ok(wake.includes("a.rel = 'noopener';"), 'the helper link cannot reach the game tab');
  assert.ok(wake.includes('a.click();'), 'wake clicks the link inside the toggle gesture');
  assert.ok(wake.includes('probeDiscordHelper(base, 700)'), 'wake probes first so a running helper needs no prompt');
  assert.ok(wake.includes('var gen = ++discordWakeGen;'), 'each wake probe has its own generation');
  assert.ok(wake.includes('if (gen !== discordWakeGen || up || !discordPref) return;'), 'a stale or cancelled probe cannot launch');
  assert.ok(wake.includes('launchDiscordHelper();'), 'wake launches only when the helper is missing');
  assert.ok(wake.includes('discordLastLaunchAt = Date.now();'), 'wake is observable for diagnostics');
  assert.ok(!wake.includes('discordTick();'), 'the normal tick loop retries after wake');
  const rowHandlers = src.slice(src.indexOf("discordRow.addEventListener('click'"), src.indexOf("discordLine.addEventListener('click'"));
  assert.ok(rowHandlers.includes('discordWakeHelper();'), 'switch-on starts the helper');
  assert.ok(rowHandlers.includes('discordClearActivity(true);'), 'switch-off stops the helper');
  assert.ok(src.includes('lastLaunchAt: discordLastLaunchAt,'), 'diagnostics expose the last launch');
  const tick = src.slice(src.indexOf('function tickOnce(tp)'), src.indexOf('function onVisible()'));
  assert.ok(tick.includes("try { discordTick(); } catch (e) { noteTickError('discord', e); }\n    tickMark(tp, 'discord');"), 'tick hook is guarded and attributed');
  assert.ok(tick.indexOf('discordTick()') < tick.indexOf("state.phase === 'idle'"), 'tick runs before the idle early return');
  assert.ok(src.includes('discordPref = prefs.discordPresence === true;'), 'mount adopts the pref');
  assert.ok(src.includes('window.__panel.discord = function ()'), 'diagnostics export');
  assert.ok(src.includes('host.dataset.discord = attr;'), 'host state attribute');
  assert.ok(src.slice(src.indexOf('function unmount() {'), src.indexOf('function unmount() {') + 220).includes("if (typeof discordPref !== 'undefined' && discordPref) { try { discordClearActivity(); } catch (e) {} }"), 'unmount clears');
});
