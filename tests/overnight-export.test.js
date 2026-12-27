'use strict';
/**
 * The sampler is served by a fishserve and must post back to the origin that served it. It used to
 * take only the port and always post to 127.0.0.1, so a fishserve on another host wrote nowhere.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'overnight-export.js'), 'utf8');

/** Run the real sampler against a fake page and return the URLs it POSTed to. */
async function posts(page) {
  const urls = [];
  const win = Object.assign({
    __fish: { exportRun: () => JSON.stringify({ version: '3.9.47', attempts: [] }) },
  }, page);
  vm.runInNewContext(SRC, {
    window: win,
    fetch: async (url) => {
      urls.push(String(url));
      return { ok: true, json: async () => ({ file: 'export-test.json' }) };
    },
    setInterval: () => 0,
    clearInterval: () => {},
    console: { log: () => {}, warn: () => {} },
  }, { filename: 'overnight-export.js' });
  for (let i = 0; i < 40; i++) {
    if (win.__overnight && win.__overnight.status().posts > 0) break;
    await new Promise((r) => setTimeout(r, 5));
  }
  if (win.__overnight) win.__overnight.stop();
  return urls;
}

test('the sampler posts back to the origin the panel loaded it from', async () => {
  const urls = await posts({ __overnightBase: 'http://10.0.0.5:9000' });
  assert.deepEqual(urls, ['http://10.0.0.5:9000/export'], 'the whole origin is kept, not only its port');
});

test('a console paste still falls back to the documented localhost port', async () => {
  assert.deepEqual(await posts({ __overnightPort: 9123 }), ['http://127.0.0.1:9123/export']);
  assert.deepEqual(await posts({}), ['http://127.0.0.1:8731/export']);
});

test('a failed post is reported, with the origin it tried, instead of throwing', async () => {
  // The stale-address line is only reachable if a failed POST sets lastError. A removed PORT
  // variable here used to throw inside the catch, leaving lastError null and the line green.
  const win = {
    __overnightBase: 'http://127.0.0.1:8798',
    __fish: { exportRun: () => JSON.stringify({ attempts: [] }) },
  };
  vm.runInNewContext(SRC, {
    window: win,
    fetch: async () => { throw new Error('fetch failed'); },
    setInterval: () => 0,
    clearInterval: () => {},
    console: { log: () => {}, warn: () => {} },
  }, { filename: 'overnight-export.js' });
  for (let i = 0; i < 40; i++) {
    if (win.__overnight && win.__overnight.status().lastError) break;
    await new Promise((r) => setTimeout(r, 5));
  }
  const st = win.__overnight.status();
  assert.equal(st.posts, 0);
  assert.match(st.lastError, /fetch failed/);
  assert.match(st.lastError, /8798/, 'the message names the origin that failed, not a guessed port');
  await win.__overnight.now();
  assert.match(win.__overnight.status().lastError, /8798/);
});

function runSampler(page, fetchImpl, timers) {
  const win = Object.assign({
    __overnightBase: 'http://127.0.0.1:8798',
    __fish: { exportRun: () => JSON.stringify({ attempts: [] }) },
  }, page || {});
  vm.runInNewContext(SRC, {
    window: win,
    fetch: fetchImpl,
    setInterval: () => 0,
    clearInterval: () => {},
    setTimeout: (fn, ms) => {
      const id = timers.list.length + 1;
      timers.list.push({ id: id, fn: fn, ms: ms, cleared: false });
      return id;
    },
    clearTimeout: (id) => {
      timers.cleared.push(id);
      const t = timers.list.find((x) => x.id === id);
      if (t) t.cleared = true;
    },
    console: { log: () => {}, warn: () => {} },
  }, { filename: 'overnight-export.js' });
  return win;
}

/** Fire a scheduled timer the way setTimeout would: a cleared timer never runs. */
function fire(timers, i) {
  const t = timers.list[i];
  assert.ok(t, 'timer ' + i + ' exists');
  assert.equal(t.cleared, false, 'firing a cleared timer is a test bug');
  t.fn();
}

async function until(check) {
  for (let i = 0; i < 80 && !check(); i++) await new Promise((r) => setTimeout(r, 5));
}

test('a failed timer post gets one 20 s retry and nextAt says when', async () => {
  const timers = { list: [], cleared: [] };
  let calls = 0;
  const win = runSampler({}, async () => { calls++; throw new Error('fetch failed'); }, timers);
  await until(() => win.__overnight && win.__overnight.status().lastError);
  const st = win.__overnight.status();
  assert.equal(calls, 1);
  assert.ok(st.nextAt, 'the next post time is published');
  assert.equal(timers.list.length, 1, 'one retry is scheduled');
  assert.equal(timers.list[0].ms, 20000, 'the retry comes 20 s later');
  assert.ok(Date.parse(st.nextAt) - Date.now() > 15000, 'nextAt points at the retry, not the five-minute slot');

  fire(timers, 0);
  await until(() => calls === 2);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(calls, 2, 'the retry posts exactly once');
  assert.equal(timers.list.length, 1, 'a failed retry does not schedule a third post');
  assert.ok(Date.parse(win.__overnight.status().nextAt) - Date.now() > 240000, 'the next slot returns to the five-minute interval');
});

test('manual now() never doubles an in-flight post, and stop clears a pending retry', async () => {
  const timers = { list: [], cleared: [] };
  let release = null;
  let calls = 0;
  const win = runSampler({}, (url) => {
    calls++;
    return new Promise((res) => { release = () => res({ ok: true, json: async () => ({ file: 'export-x.json' }) }); });
  }, timers);
  await until(() => !!release);
  assert.equal(calls, 1);
  assert.equal(await win.__overnight.now(), null, 'a manual now() while the first POST is in flight is skipped');
  assert.equal(calls, 1, 'no second POST starts while one is in flight');
  release();
  await until(() => win.__overnight.status().posts === 1);
  assert.equal(win.__overnight.status().lastError, null);
  assert.ok(win.__overnight.status().nextAt, 'a successful post publishes the next slot');

  const failTimers = { list: [], cleared: [] };
  let fails = 0;
  const failing = runSampler({}, async () => { fails++; throw new Error('fetch failed'); }, failTimers);
  await until(() => failing.__overnight && failing.__overnight.status().lastError);
  assert.equal(failTimers.list.length, 1);
  failing.__overnight.stop();
  assert.deepEqual(failTimers.cleared, [1], 'stop clears the pending retry timer');
  assert.equal(failing.__overnight.status().stopped, true);
  assert.equal(failing.__overnight.status().nextAt, null, 'a stopped sampler has no next post');
  failTimers.list[0].fn();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(fails, 1, 'a cleared retry never fires after stop');
});

test('a successful manual now() clears a pending retry instead of letting it post early', async () => {
  const timers = { list: [], cleared: [] };
  let calls = 0;
  let fail = true;
  const win = runSampler({}, async () => {
    calls++;
    if (fail) throw new Error('fetch failed');
    return { ok: true, json: async () => ({ file: 'manual-ok.json' }) };
  }, timers);
  await until(() => win.__overnight && win.__overnight.status().lastError);
  assert.equal(calls, 1);
  assert.equal(timers.list.length, 1, 'the failed start post armed one retry');
  assert.equal(timers.list[0].ms, 20000);
  fail = false;
  const rec = await win.__overnight.now();
  assert.ok(rec, 'the manual post lands');
  assert.equal(calls, 2);
  assert.equal(win.__overnight.status().posts, 1);
  assert.deepEqual(timers.cleared, [1], 'the pending retry timer is cleared');
  assert.equal(timers.list[0].cleared, true);
  assert.ok(Date.parse(win.__overnight.status().nextAt) - Date.now() > 240000, 'nextAt is the five-minute slot');
  timers.list[0].fn();   // even a stale callback after the clear must not post
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(calls, 2, 'the cleared retry never posts');
});

test('a retry that comes due while a manual post is in flight waits for it instead of dropping', async () => {
  const timers = { list: [], cleared: [] };
  let calls = 0;
  let releaseManual = null;
  const win = runSampler({}, (url) => {
    calls++;
    if (calls === 1) return Promise.reject(new Error('fetch failed'));
    if (calls === 2) {
      return new Promise((resolve) => {
        releaseManual = (ok) => resolve(ok ? { ok: true, json: async () => ({ file: 'manual.json' }) } : { ok: false, status: 503, json: async () => ({}) });
      });
    }
    return Promise.resolve({ ok: true, json: async () => ({ file: 'retry.json' }) });
  }, timers);
  await until(() => win.__overnight && win.__overnight.status().lastError);
  assert.equal(calls, 1);
  assert.equal(timers.list.length, 1, 'the failed start post armed one retry');
  assert.ok(Date.parse(win.__overnight.status().nextAt) - Date.now() > 15000, 'nextAt points at the retry');
  const manual = win.__overnight.now();
  await until(() => typeof releaseManual === 'function');
  assert.equal(calls, 2, 'the manual now() starts one post');
  assert.deepEqual(await win.__overnight.now(), null, 'a second manual call is skipped while busy');
  assert.equal(calls, 2);
  fire(timers, 0);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(calls, 2, 'the retry does not start a second in-flight post');
  releaseManual(false);   // the manual post fails
  assert.equal(await manual, null);
  await until(() => calls === 3);
  await until(() => win.__overnight.status().posts === 1);
  const st = win.__overnight.status();
  assert.equal(st.lastError, null);
  assert.equal(st.posts, 1, 'the deferred retry posted once the manual post settled');
  assert.ok(Date.parse(st.nextAt) - Date.now() > 240000, 'nextAt moves to the five-minute slot after the retry lands');
});

test('a timer post whose exportRun throws arms the same 20 s retry, and a throwing manual does not', async () => {
  const timers = { list: [], cleared: [] };
  let throws = true;
  const win = runSampler({
    __fish: {
      exportRun: () => {
        if (throws) throw new Error('store closed');
        return JSON.stringify({ attempts: [] });
      },
    },
  }, async () => ({ ok: true, json: async () => ({ file: 'after-throw.json' }) }), timers);
  await until(() => win.__overnight && win.__overnight.status().lastError);
  let st = win.__overnight.status();
  assert.match(st.lastError, /exportRun failed: store closed/);
  assert.equal(st.posts, 0);
  assert.equal(timers.list.length, 1, 'a throwing start post arms one retry');
  assert.equal(timers.list[0].ms, 20000);
  assert.ok(Date.parse(st.nextAt) - Date.now() > 15000, 'nextAt points at the retry');
  assert.equal(await win.__overnight.now(), null, 'a throwing manual now() reports the failure');
  assert.equal(timers.list.length, 1, 'a manual failure never schedules another retry');
  assert.deepEqual(timers.cleared, [], 'the pending retry is not cleared by a manual failure');
  assert.equal(timers.list[0].cleared, false);
  throws = false;
  fire(timers, 0);
  await until(() => win.__overnight.status().posts === 1);
  st = win.__overnight.status();
  assert.equal(st.lastError, null);
  assert.ok(Date.parse(st.nextAt) - Date.now() > 240000, 'the next slot returns to the five-minute interval');
});
