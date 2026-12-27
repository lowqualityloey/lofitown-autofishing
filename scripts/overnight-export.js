// @ts-check
/**
 * Keep an overnight run from being swallowed by the attempt store's 250-row cap.
 *
 * The page persists resolved attempts per profile in localStorage and keeps the last 250, so a
 * night at ~1.3 attempts/minute (600+) would export only its tail - and the question the night is
 * meant to answer (did a cap or a stall cost hours?) lives in the part that rolls off. This posts a
 * snapshot every five minutes, which at that rate is ~7 new rows between posts: far below the cap,
 * so consecutive snapshots always overlap.
 *
 * The panel loads this file on mount when the "Local capture" pref is on, and the server hands
 * it out at /overnight.js, so a page reload re-arms it. It can still be pasted into the console on
 * app.lofi.town. It needs fishserve (POST /export writes data/runs/export-<time>.json); the panel
 * sets window.__overnightBase to the origin that served the file, so the POST goes back to that
 * same host and port. A console paste has no panel and falls back to http://127.0.0.1:8731.
 *
 *   __overnight.now()      force a snapshot now (do this once, to prove the path before leaving)
 *   __overnight.status()   posts so far, the last one, the last error and the next post time
 *   __overnight.stop()     stop the timer (the run itself is untouched)
 *
 * One failed timer post (a failed POST or a throwing exportRun) is retried once after 20 s, so a
 * fishserve restart does not cost a whole snapshot slot. A snapshot is never posted twice at
 * once: an interval tick, a retry and a manual now() share one in-flight slot. A retry that comes
 * due while a post is in flight waits for it; a successful post clears any pending retry; a
 * manual now() never schedules one.
 *
 * Everything is additive: exportRun() reads, it does not reset the store, so the page keeps
 * fishing exactly as it was.
 */
(async () => {
  const F = window.__fish;
  if (!F || typeof F.exportRun !== 'function') throw new Error('no __fish.exportRun on this page - is the userscript running?');
  const ORIGIN = String(window.__overnightBase || '').replace(/\/+$/, '') ||
    ('http://127.0.0.1:' + (Number(window.__overnightPort) || 8731));
  const EVERY_MS = 5 * 60 * 1000;
  const RETRY_MS = 20000;
  const url = ORIGIN + '/export';

  if (window.__overnight) window.__overnight.stop();
  /** @type {OvernightStatus} */
  const state = { stopped: false, posts: 0, last: null, lastError: null, nextAt: null };
  /** @type {number | undefined} */
  let timer;
  /** @type {any} */
  let retryTimer;
  let busy = false;
  let retryUsed = false;
  let retryDue = false;

  /** @param {number} ms */
  function scheduleIn(ms) {
    state.nextAt = new Date(Date.now() + ms).toISOString();
  }

  function clearRetry() {
    if (retryTimer !== undefined && typeof clearTimeout === 'function') clearTimeout(retryTimer);
    retryTimer = undefined;
  }

  /** After a failed non-manual attempt: one 20 s retry while the retry is unused, then the
   * regular five-minute slot. A manual now() leaves the schedule alone (the caller sees the
   * failure) and a stopped sampler arms nothing. @param {string} reason */
  function afterFailure(reason) {
    if (state.stopped || reason === 'manual') return;
    if (!retryUsed && typeof setTimeout === 'function') {
      retryUsed = true;
      scheduleIn(RETRY_MS);
      const id = setTimeout(() => {
        if (retryTimer !== id) return;   // cleared or replaced
        retryTimer = undefined;
        if (busy) { retryDue = true; return; }   // runs as soon as the in-flight post settles
        snap('retry');
      }, RETRY_MS);
      retryTimer = id;
    } else {
      scheduleIn(EVERY_MS);
    }
  }

  /** @param {string} reason */
  async function snap(reason) {
    // Manual now(), the interval and the retry share one in-flight slot: two snapshots at once
    // would only write the same rows twice.
    if (state.stopped || !F || busy) return null;
    busy = true;
    try {
      let body;
      try {
        body = F.exportRun();
      } catch (e) {
        state.lastError = 'exportRun failed: ' + ((e && e.message) || e);
        console.warn('[overnight] ' + state.lastError);
        afterFailure(reason);
        return null;
      }
      let attempts = 0;
      try { attempts = (JSON.parse(body).attempts || []).length; } catch (e) {}
      try {
        const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body });
        const out = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(out.e || ('HTTP ' + res.status));
        if (state.stopped) return null;   // stopped while the POST was in flight: do not re-arm
        // A landed snapshot makes any pending retry pointless: clear it before re-arming the slot.
        clearRetry();
        retryDue = false;
        retryUsed = false;
        state.posts++;
        state.last = { at: new Date().toISOString(), reason, attempts, file: out.file };
        state.lastError = null;
        scheduleIn(EVERY_MS);
        console.log('[overnight] ' + attempts + ' attempts (' + reason + ') -> ' + out.file);
        return state.last;
      } catch (e) {
        state.lastError = 'POST failed: ' + ((e && e.message) || e) + ' - is fishserve running on ' + ORIGIN + '?';
        console.warn('[overnight] ' + state.lastError);
        afterFailure(reason);
        return null;
      }
    } finally {
      busy = false;
      // A retry that came due during this post was deferred, not dropped: run it now unless the
      // post just landed (a success cleared retryDue) or the sampler stopped.
      if (!state.stopped && retryDue) {
        retryDue = false;
        snap('retry');
      }
    }
  }

  timer = setInterval(() => { snap('interval'); }, EVERY_MS);
  scheduleIn(EVERY_MS);
  // Installed before the first POST, not after: the panel loads this file on mount and reads
  // __overnight.status() right away to show whether capture is armed.
  window.__overnight = {
    now: () => snap('manual'),
    stop: () => {
      state.stopped = true;
      state.nextAt = null;
      clearInterval(timer);
      clearRetry();
      retryDue = false;
      console.log('[overnight] stopped (' + state.posts + ' posts)');
    },
    status: () => Object.assign({}, state),
  };
  const first = await snap('start');
  console.log('[overnight] every ' + (EVERY_MS / 60000) + ' min to ' + url +
    '; __overnight.now() forces one, __overnight.stop() ends it' +
    (first ? '' : ' - THE FIRST POST FAILED, fix it before leaving'));
})();
