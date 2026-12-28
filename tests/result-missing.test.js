'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const CORE = fs.readFileSync(path.join(__dirname, '..', 'autofish.js'), 'utf8');
const LOOP_SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'loop.js'), 'utf8');
const DIAG = fs.readFileSync(path.join(__dirname, '..', 'src', 'diagnostics.js'), 'utf8');
const PANEL = fs.readFileSync(path.join(__dirname, '..', 'panel.js'), 'utf8');
const SESSION = fs.readFileSync(path.join(__dirname, '..', 'session.js'), 'utf8');
const { resultMissingDue, createResultMissing } = require('../src/diagnostics.js');

function slice(source, from, to) {
  const a = source.indexOf(from);
  assert.ok(a >= 0, from + ' is missing');
  const b = source.indexOf(to, a);
  assert.ok(b > a, to + ' is missing after ' + from);
  return source.slice(a, b);
}

function resultMissingCore(F, log) {
  const ctrl = createResultMissing(F, log);
  return { resultMissingDue, clearResultMissing: ctrl.clear, markResultMissing: ctrl.mark };
}

const resultMissingApi = resultMissingCore({}, function () {});

function resultFixture(over) {
  return Object.assign({
    resultMissing: false,
    geo: null,
    pendingWin: { verdict: 'hit', closedAt: 1000 },
    attempt: { presses: 1, dialHits: 1 },
    opts: { resultMissingMs: 8000 },
  }, over || {});
}

test('the pure detector waits out the full threshold and only fires on a win-like attempt', () => {
  const due = resultMissingApi.resultMissingDue;
  assert.equal(due(resultFixture(), 9000), false, 'exactly 8000 ms is not past the threshold');
  assert.equal(due(resultFixture(), 9001), true, 'past the threshold is a missing result');
  assert.equal(due(resultFixture({ opts: {} }), 9001), true, 'the default threshold is 8000 ms');

  assert.equal(due(resultFixture({ resultMissing: true }), 9001), false, 'the latch is one-shot');
  assert.equal(due(resultFixture({ geo: {} }), 9001), false, 'a live dial means the result is not missing');
  assert.equal(due(resultFixture({ pendingWin: { verdict: 'miss', closedAt: 1000 } }), 9001), false,
    'a missed dial is not a win-like attempt');
  assert.equal(due(resultFixture({ pendingWin: { verdict: 'hit', shapeSeen: true, closedAt: 1000 } }), 9001), false,
    'a card that was seen is not missing');
  assert.equal(due(resultFixture({ pendingWin: { verdict: 'hit', landed: true, closedAt: 1000 } }), 9001), false,
    'a parsed catch is not missing');
  assert.equal(due(resultFixture({ attempt: { presses: 0, dialHits: 0 } }), 9001), false,
    'a stale pending win cannot fire against a fresh attempt');
  assert.equal(due(resultFixture({ pendingWin: { verdict: 'hit', closedAt: null } }), 9001), false);
});

test('a late result clears the latch and its evidence', () => {
  const F = {
    resultMissing: true, resultMissingAt: 9001, resultMissingWallAt: 12_345,
    resultMissingAttempt: { n: 3 },
    pendingWin: { closedAt: 1000 }, attempt: { n: 3, presses: 2, dials: 1, dialHits: 2 },
    stats: { resultMissing: 1 },
  };
  const logs = [];
  const api = resultMissingCore(F, function () { logs.push(Array.prototype.slice.call(arguments)); });

  assert.equal(api.clearResultMissing('catch card'), true);
  assert.equal(F.resultMissing, false);
  assert.equal(F.resultMissingAt, 0);
  assert.equal(F.resultMissingWallAt, 0, 'the wall stamp is cleared with the latch it belongs to');
  assert.equal(F.resultMissingAttempt, null);
  assert.deepEqual(logs[0], ['result missing cleared', { why: 'catch card' }]);
  assert.equal(api.clearResultMissing('again'), false, 'clearing an unset latch is a no-op');

  F.resultMissing = false;
  F.stats = {};
  assert.equal(api.markResultMissing(9002, 'test'), true);
  assert.equal(F.resultMissing, true);
  assert.equal(F.resultMissingAttempt.n, 3);
  assert.equal(F.stats.resultMissing, 1);
  // The latch argument is the loop clock; the panel's reload grace runs on Date.now(). The core
  // records a wall instant beside it so the two clocks are never compared by accident.
  assert.equal(typeof F.resultMissingWallAt, 'number');
  assert.ok(F.resultMissingWallAt > 1e12, 'the wall stamp is an epoch, not the loop clock');
  assert.notEqual(F.resultMissingWallAt, 9002);
  assert.equal(api.markResultMissing(9003, 'again'), false, 'the latch is not re-counted');
  assert.equal(api.clearResultMissing('cast prompt'), true);
  assert.equal(F.resultMissingAttempt, null, 'the live attempt is cleared');
  assert.equal(F.lastResultMissing.n, 3, 'the last hold survives the latch, so a recovered hold is still readable');
});

test('the latch records why it could not see the result', () => {
  const F = {
    attempt: { n: 4, presses: 2, dials: 1, dialHits: 1 },
    pendingWin: { closedAt: 1000 },
    parseWhy: 'noprice', shapeWhy: 'no-ink', cardFrac: 0.1234,
    cardLookAt: 2000, lastBubbleAt: 5000,
  };
  const logs = [];
  const api = resultMissingCore(F, function () { logs.push(Array.prototype.slice.call(arguments)); });
  assert.equal(api.markResultMissing(9002, 'no catch card or cast prompt'), true);
  assert.deepEqual(F.resultMissingAttempt, {
    n: 4, presses: 2, dials: 1, dialHits: 1,
    sinceDialCloseMs: 8002, parseWhy: 'noprice', shapeWhy: 'no-ink', cardFrac: 0.12,
    sinceCardMs: 7002, sincePromptMs: 4002,
    // Read from the game and the loop at the latch (spec 2026-12-20, G5). This fixture read neither.
    lock: null, isFishing: null, canCatch: null, fish: null, rarity: null, challenge: null,
    dialCause: null, sinceReelMs: null,
  }, 'the evidence names what each detector last saw');
  assert.deepEqual(logs[0], ['result missing', Object.assign(
    { why: 'no catch card or cast prompt', attempt: 4 }, F.resultMissingAttempt)],
    'the log line and exportRun carry the same fields');

  // A silent game and an unreadable card must be distinguishable from that one field alone.
  const silentF = { attempt: { n: 1 }, pendingWin: { closedAt: 1000 }, parseWhy: 'empty' };
  createResultMissing(silentF, function () {}).mark(9002, 'test');
  assert.equal(silentF.lastResultMissing.parseWhy, 'empty', 'a silent game records the empty parse');
  assert.equal(silentF.lastResultMissing.sinceCardMs, null, 'with no card look to report');
  assert.equal(silentF.lastResultMissing.cardFrac, null, 'and no parchment share');
});

test('the card scanners leave the evidence the latch reports', () => {
  assert.match(CORE, /F\.cardLookAt = t;/);
  assert.match(CORE, /F\.cardFrac = \+frac\.toFixed\(2\)/);
  assert.match(CORE, /F\.parseWhy = out\.why/);
  assert.match(CORE, /F\.shapeWhy = shape\.card \? null : shape\.why/);
  assert.match(CORE, /lastResultMissing:/);
  assert.match(DIAG, /parseWhy: F\.parseWhy \|\| null/);
  assert.match(DIAG, /shapeWhy: F\.shapeWhy \|\| null/);
  assert.match(DIAG, /cardFrac: F\.cardFrac == null/);
  assert.match(DIAG, /sinceCardMs: F\.cardLookAt/);
  assert.match(DIAG, /sincePromptMs: F\.lastBubbleAt/);
});

test('the session holds the core instead of stopping it, and bounds the hold', () => {
  assert.match(SESSION, /if \(reason === 'seat' \|\| reason === 'gift' \|\| reason === 'result-missing' \|\| reason === 'cast-stall'\)/);
  assert.match(SESSION, /s\.resultSince = at/);
  assert.match(SESSION, /var RESULT_STOP_MS = 10 \* 60 \* 1000/);
  assert.match(SESSION, /if \(fact\.resultMissing !== true\) return runningAgain\(s, at\)/);
  assert.match(SESSION, /stopSession\(s, at, 'result-missing'\)/);
  assert.match(SESSION, /wasHold = s\.pauseReason === 'seat' \|\| s\.pauseReason === 'gift' \|\| s\.pauseReason === 'result-missing' \|\| s\.pauseReason === 'cast-stall'/);
});

test('step uses the pure detector after the card and prompt checks', () => {
  assert.match(CORE, /resultMissingMs: 8000/);
  const detect = slice(LOOP_SRC, '// 3b. A pressed dial', 'const seatProbe');
  assert.match(detect, /resultMissingDue\(F, t\)/);
  assert.match(detect, /markResultMissing\(t, 'no catch card or cast prompt'\)/);
});

test('status exposes the latch and every cast retry stops while it is set', () => {
  const status = slice(CORE, 'F.status = function () {', 'accuracy: {');
  assert.match(status, /resultMissing: !!F\.resultMissing/);
  assert.match(status, /resultMissingAt:/);
  assert.match(status, /resultMissingWallAt:/);
  assert.match(status, /resultMissingAttempt:/);
  assert.match(LOOP_SRC, /if \(!F\.resultMissing && \(!F\.castHold \|\| seatProbe\)/);
  assert.match(LOOP_SRC, /seatWatch && !F\.geo && !F\.needsSeat && !F\.resultMissing/);
  assert.match(DIAG, /if \(st\.resultMissing\) return o\('result-missing', 'high'/);
});

test('a late prompt, dial or catch card clears the latch', () => {
  assert.match(LOOP_SRC, /clearResultMissing\('cast prompt'\)/);
  assert.match(LOOP_SRC, /clearResultMissing\('dial'\)/);
  assert.match(LOOP_SRC, /clearResultMissing\('catch card'\)/);
});

test('the session uses a distinct, non-retryable reason and refuses Resume', () => {
  assert.match(SESSION, /paused\(s, at, 'result-missing'\)/);
  assert.match(SESSION, /pauseReason === 'result-missing'/);
  assert.match(SESSION, /refuse', reason: 'result-missing'/);
  assert.ok(!/result-missing/.test(slice(SESSION, 'function retryable', 'var RETRY_DELAY_MS')),
    'result-missing must not enter the bounded retry cycle');
});

test('the panel names the state and makes it observable', () => {
  assert.match(PANEL, /resultMissing: !!\(status && status\.resultMissing\)/);
  assert.match(PANEL, /'no result for ' \+ heldSecs \+ ' s — the game has not answered the last catch; the clock is held'/);
  assert.ok(!/input-locked/.test(PANEL), 'the panel never claims a lock it did not measure');
  assert.match(PANEL, /var tail = ' — reload the game to recover'/);
  assert.match(PANEL, /else if \(recovering\) tail = ' — reloading to recover'/);
  assert.match(PANEL, /else if \(reloadBlocked && recovering\) tail = ' — reload cap \(2\/hour\) reached; reload the game to recover'/);
  assert.match(PANEL, /if \(reloadFailed\) tail = ' — reload failed; reload the game tab to recover'/);
  assert.match(PANEL, /banner\.result/);
  assert.match(PANEL, /a\.reason === 'result-missing'/);
  assert.match(PANEL, /setButtonAction\(primary, 'refresh', 'Reload game'\)/);
  assert.match(PANEL, /if \(resultMissingNow\(\)\) \{\s+reloadStuckCatch\(\);/);
  assert.match(PANEL, /function reloadStuckCatch\(\) \{[\s\S]{0,260}window\.location\.reload\(\)/);
  assert.match(PANEL, /function resultMissingNow\(\)/);
  assert.match(PANEL, /host\.dataset\.resultMissing = '1'/);
  assert.match(PANEL, /status\.resultMissingWallAt/, 'the panel ages the hold on the wall clock it compares against');
  assert.match(PANEL, /chipMissing \? 'no result' :/, 'the phase chip names the state');
});

test('the hold copy only appears while the session is actually held', () => {
  // A stale core latch on an idle, seat-paused or finished run must not claim a held clock, and a
  // latched core behind a seat pause must not hide the chair warning behind a reload suggestion.
  assert.match(PANEL, /function resultMissingNow\(\) \{\s+return !!\(state && state\.phase === 'paused' && state\.pauseReason === 'result-missing'\);/);
  assert.match(PANEL, /var chipMissing = resultMissingNow\(\);/);
  assert.match(PANEL, /var resultMissing = chipMissing;/);
  assert.match(PANEL, /if \(chipMissing\) host\.dataset\.resultMissing = '1'/);
  const note = PANEL.slice(PANEL.indexOf('var resultNote = \'\';'), PANEL.indexOf("var giftNote = giftNoteFor"));
  assert.ok(note.includes('if (resultMissing)'), 'the note is gated on the hold, not on the core latch');
  assert.ok(!/status\.resultMissing\b(?!At)/.test(note), 'the note never tests the raw core latch');
});

test('a stuck catch is recoverable by itself, within bounds', () => {
  assert.match(PANEL, /var RESULT_MISSING_RELOAD_GRACE_MS = 60000/, 'the hold gets a real chance before a reload');
  assert.match(PANEL, /function autoRecoverOn\(\) \{\s+return !\(window\.__panel && window\.__panel\.autoRecover === false\);/, 'one owner for the default');
  assert.match(PANEL, /if \(!autoRecoverOn\(\)\) \{ reloadBlocked = false; reloadFailed = false; return; \}/, 'the reload honours it and clears a stale block');
  assert.match(PANEL, /prefs\.autoRecover = p\.autoRecover !== false/, 'and is on by default in the stored pref');
  assert.match(PANEL, /autoRecover: autoRecoverOn\(\)/, 'the setting is saved');
  assert.match(PANEL, /'Auto-recover a stuck game'/);
  assert.match(PANEL, /AutoFishSession\.reloadGate/, 'the 2-per-hour cap still bounds it');
  assert.match(PANEL, /live\.autoReload === true/, 'the reloaded page knows an auto-reload from a manual one');
  assert.match(PANEL, /game reloaded after a stuck catch · run continued/);
  assert.match(PANEL, /todayMs: \(state\.todayMs \|\| 0\) \+ todaySessionMs\(\)/, 'the heartbeat carries the day total');
  assert.match(PANEL, /renderDiagHold\(status\)/);
  assert.match(PANEL, /function holdEvidenceText/);
});

test('the in-place call exists once, behind the switch and the guards', () => {
  const shipped = [CORE, LOOP_SRC, DIAG, SESSION, PANEL].join('\n');
  assert.equal((shipped.match(/onFishingResult\(/g) || []).length, 1, 'one call site in the whole userscript');
  assert.match(CORE, /fm\.onFishingResult\(null\)/, 'and it is the game\'s own no-result path');
  assert.match(CORE, /inPlaceRecover: false,/, 'the switch is off by default');
  assert.match(CORE, /if \(patch\.inPlaceRecover != null\) F\.opts\.inPlaceRecover = patch\.inPlaceRecover === true;/, 'only true turns it on');
  assert.match(LOOP_SRC, /if \(F\.resultMissing && F\.opts\.inPlaceRecover === true && o\.inPlaceUnlock && F\.attempt &&\s*!\(F\.inPlaceUnlockAttempt && F\.inPlaceUnlockAttempt\.n === F\.attempt\.n\)\)/,
    'nothing runs while it is off or after the same catch already unlocked');
  assert.match(CORE, /gameStuckState: \(\) => gameStuckState\(fishingManager\(castGame\(\)\), !!castPromptBubble\(\)\)/,
    'the loop adapter passes the cast prompt so the in-place guard can see it');
  assert.match(LOOP_SRC, /inPlaceUnlockDue\(F, stuck, t\)/, 'the pure decision gates the call');
  assert.match(LOOP_SRC, /if \(o\.gameStuckState\) F\.gameStuck = o\.gameStuckState\(\);/, 'the latch reads the game for its evidence');
  assert.match(LOOP_SRC, /if \(b\.kind === 'reel'\) F\.lastReelAt = t;/, 'and stamps the REEL sighting');
  assert.match(LOOP_SRC, /F\.lastDialCause\.kind = dcCause;/, 'and what started the dial');
  assert.match(CORE, /var IN_PLACE_UNLOCK_VERIFY_MS = 2000/, 'the verification is bounded');
  assert.match(CORE, /inPlaceUnlockVerified\(lock, prompt\)/, 'and needs the lock gone and the prompt back');
  assert.match(CORE, /the game is never written to\./, 'the rule comment names the rule');
  assert.doesNotMatch(CORE, /The game itself is never touched\./, 'the old blanket sentence is gone');
  const status = slice(CORE, 'F.status = function () {', 'accuracy: {');
  assert.match(status, /inPlaceRecover: !!\(F\.opts && F\.opts\.inPlaceRecover === true\)/);
  assert.match(status, /inPlaceUnlockAttempt: F\.inPlaceUnlockAttempt \|\| null/);
  assert.match(status, /lastInPlaceUnlock: F\.lastInPlaceUnlock \|\| null/);
});

test('the stuck-catch banner names in-place recovery before promising a reload', () => {
  const block = slice(PANEL, "var resultNote = '';", 'var giftNote = giftNoteFor');
  function noteWith(status, opts) {
    const o = Object.assign({ autoRecover: true, inPlace: true, reloadBlocked: false, reloadFailed: false }, opts || {});
    const now = Date.now();
    const state = { resultSince: now, pausedAt: now };
    const fn = new Function('status', 'state', 'autoRecoverOn', 'inPlaceOn', 'reloadBlocked', 'resultMissing', 'Date', 'reloadFailed',
      block + '\nreturn resultNote;');
    return fn(status, state, () => o.autoRecover, () => o.inPlace, o.reloadBlocked, true, Date, o.reloadFailed);
  }
  const base = { resultMissingWallAt: Date.now() - 20000 };
  const status = (ev, extra) => Object.assign({ resultMissingAttempt: ev }, base, extra || {});
  assert.match(noteWith(status({ n: 7 }, { inPlaceUnlockAttempt: { n: 7 }, lastInPlaceUnlock: null })),
    /trying in-place recovery first$/, 'while the in-place call verifies, the banner does not promise a reload');
  assert.match(noteWith(status({}), { reloadBlocked: true, autoRecover: false }),
    /— reload the game to recover$/, 'with Auto-recover off a stale reload block does not show the cap');
  assert.match(noteWith(status({ n: 7, recoverWhy: 'lock-held' }, { inPlaceUnlockAttempt: { n: 7 }, lastInPlaceUnlock: { n: 7, ok: false, why: 'lock-held' } })),
    /in-place recovery failed \(lock-held\); reloading to recover$/, 'a failed in-place call explains the reload that follows');
  assert.match(noteWith(status({ n: 7, recoverWhy: 'no-prompt' }, { inPlaceUnlockAttempt: { n: 7 }, lastInPlaceUnlock: { n: 7, ok: false, why: 'no-prompt' } }), { autoRecover: false }),
    /in-place recovery failed \(no-prompt\); reload the game to recover$/, 'with Auto-recover off the manual reload is still named');
  assert.match(noteWith(status({ n: 7, recoverWhy: 'lock-held' }, { inPlaceUnlockAttempt: { n: 7 }, lastInPlaceUnlock: { n: 7, ok: false, why: 'lock-held' } }), { reloadBlocked: true }),
    /in-place recovery failed \(lock-held\); reload cap \(2\/hour\) reached, reload the game to recover$/);
  assert.match(noteWith(status({ n: 7, recoverWhy: 'lock-held' }, { inPlaceUnlockAttempt: { n: 7 }, lastInPlaceUnlock: { n: 7, ok: false, why: 'lock-held' } }), { reloadBlocked: true, autoRecover: false }),
    /in-place recovery failed \(lock-held\); reload the game to recover$/, 'the reload cap wording is not shown while Auto-recover is off');
  assert.match(noteWith(status({ n: 7 }, { inPlaceUnlockAttempt: { n: 7 }, lastInPlaceUnlock: null }), { reloadFailed: true }),
    /— reload failed; reload the game tab to recover$/, 'a failed reload is named in the hold note');
  assert.match(noteWith(status({ n: 7, recoverWhy: 'lock-held' }, { inPlaceUnlockAttempt: { n: 7 }, lastInPlaceUnlock: { n: 7, ok: false, why: 'lock-held' } }), { reloadFailed: true }),
    /in-place recovery failed \(lock-held\); reload failed, reload the game tab to recover$/, 'a failed reload after an in-place failure is not promised as an automatic reload');
  assert.match(noteWith(status({ n: 7, recoverWhy: 'lock-held' }, { inPlaceUnlockAttempt: { n: 7 }, lastInPlaceUnlock: { n: 7, ok: false, why: 'lock-held' } }), { inPlace: false }),
    /— reloading to recover$/, 'with in-place off the banner stays as before');
  assert.match(noteWith(status({ n: 9 }, { inPlaceUnlockAttempt: { n: 7 }, lastInPlaceUnlock: { n: 7, ok: false, why: 'lock-held' } })),
    /— reloading to recover$/, 'an older catch\'s in-place failure never describes this hold');
});
