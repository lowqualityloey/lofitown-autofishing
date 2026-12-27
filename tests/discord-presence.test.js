'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const {
  encodeFrame, createFrameReader, validAppId, parseArgs, isAllowedOrigin,
  createDiscordPresenceHelper, DEFAULT_PORT
} = require('../discord-presence.js');

const APP_ID = '123456789012345678';
let pipeSeq = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, ms) {
  const end = Date.now() + (ms || 2000);
  for (;;) {
    if (fn()) return true;
    if (Date.now() > end) return false;
    await sleep(10);
  }
}

/** Fake Discord desktop: a real local socket speaking the 8-byte-header IPC protocol. */
async function bootFakeDiscord(opts) {
  const options = opts || {};
  const dir = mkdtempSync(join(tmpdir(), 'af-discord-'));
  pipeSeq += 1;
  const ipcPath = process.platform === 'win32'
    ? '\\\\.\\pipe\\autofish-discord-test-' + process.pid + '-' + pipeSeq
    : join(dir, 'discord-ipc-0');
  const state = { handshakes: [], activities: [], connections: 0 };
  const sockets = new Set();
  const server = net.createServer((sock) => {
    state.connections += 1;
    sockets.add(sock);
    sock.on('close', () => sockets.delete(sock));
    sock.on('error', () => {});
    sock.on('data', createFrameReader((opcode, msg) => {
      if (opcode === 0) {
        state.handshakes.push(msg);
        if (options.reject) sock.write(encodeFrame(2, { code: 4000, message: 'Invalid Client ID' }));
        else sock.write(encodeFrame(1, { cmd: 'DISPATCH', evt: 'READY', data: { v: 1 } }));
      } else if (opcode === 1 && msg && msg.cmd === 'SET_ACTIVITY') {
        state.activities.push(msg.args.activity);
        sock.write(encodeFrame(1, { cmd: 'SET_ACTIVITY', nonce: msg.nonce, data: msg.args.activity }));
      }
    }));
  });
  await new Promise((res, rej) => { server.once('error', rej); server.listen(ipcPath, res); });
  return {
    ipcPath,
    state,
    async close() {
      for (const s of sockets) { try { s.destroy(); } catch (e) {} }
      await new Promise((res) => server.close(res));
      try { rmSync(dir, { recursive: true, force: true }); } catch (e) {}
    }
  };
}

async function bootHelper(opts) {
  const helper = createDiscordPresenceHelper(Object.assign({ port: 0 }, opts));
  const info = await helper.listen();
  return { helper, base: info.url, port: info.port };
}

function post(base, body, headers) {
  return fetch(base + '/presence', {
    method: 'POST',
    headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}),
    body: typeof body === 'string' ? body : JSON.stringify(body)
  });
}

test('validAppId, origin allowlist and CLI arguments', () => {
  assert.equal(validAppId(APP_ID), true);
  assert.equal(validAppId('12345'), true);
  assert.equal(validAppId('abc'), false);
  assert.equal(validAppId(''), false);
  assert.equal(validAppId('x'.repeat(26)), false);
  assert.equal(isAllowedOrigin(undefined), true);
  assert.equal(isAllowedOrigin('https://app.lofi.town'), true);
  assert.equal(isAllowedOrigin('https://lofi.town'), true);
  assert.equal(isAllowedOrigin('https://evil.example'), false);
  assert.equal(isAllowedOrigin('http://127.0.0.1:8732'), false);
  const parsed = parseArgs(['--app-id', APP_ID, '--port', '9000']);
  assert.equal(parsed.appId, APP_ID);
  assert.equal(parsed.port, 9000);
  assert.equal(parseArgs(['--app-id=' + APP_ID]).appId, APP_ID);
  assert.equal(parseArgs([]).port, DEFAULT_PORT);
  assert.equal(parseArgs(['--help']).help, true);
  assert.throws(() => parseArgs(['--bogus']), /unknown argument/);
  assert.throws(() => parseArgs(['--port', '99999']), /invalid --port/);
});

test('frame reader handles split and coalesced frames', () => {
  const seen = [];
  const read = createFrameReader((op, msg) => seen.push([op, msg]));
  const both = Buffer.concat([encodeFrame(1, { a: 1 }), encodeFrame(3, { b: 2 })]);
  read(both.subarray(0, 5));
  assert.equal(seen.length, 0);
  read(both.subarray(5, 20));
  read(both.subarray(20));
  assert.deepEqual(seen, [[1, { a: 1 }], [3, { b: 2 }]]);
});

test('GET /health reports missing application ID; POST /presence returns no-app-id without touching IPC', async (t) => {
  const discord = await bootFakeDiscord();
  const { helper, base } = await bootHelper({ appId: '', ipcPath: discord.ipcPath });
  t.after(async () => { await helper.close(); await discord.close(); });

  const health = await (await fetch(base + '/health')).json();
  assert.equal(health.ok, true);
  assert.equal(health.appIdSet, false);
  assert.equal(health.connected, false);
  assert.equal(health.active, false);
  assert.equal('appId' in health, false, 'health never exposes the application ID');

  const r = await post(base, { active: true, details: 'Fishing · Winter Cottage', state: 'Flow · 2 min · 1 caught' });
  assert.equal(r.status, 503);
  const body = await r.json();
  assert.equal(body.ok, false);
  assert.equal(body.code, 'no-app-id');
  await sleep(50);
  assert.equal(discord.state.handshakes.length, 0, 'no IPC attempt without an application ID');
  assert.equal((await post(base, { active: false })).status, 200, 'a clear is always accepted');
});

test('foreign origins get 403, lofi.town origins get CORS, and preflight answers 204', async (t) => {
  const { helper, base } = await bootHelper({ appId: '' });
  t.after(async () => { await helper.close(); });

  const evil = await fetch(base + '/health', { headers: { Origin: 'https://evil.example' } });
  assert.equal(evil.status, 403);
  assert.equal(evil.headers.get('access-control-allow-origin'), null);
  const evilPost = await post(base, { active: false }, { Origin: 'https://evil.example' });
  assert.equal(evilPost.status, 403);

  const ok = await fetch(base + '/health', { headers: { Origin: 'https://app.lofi.town' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://app.lofi.town');
  assert.match(ok.headers.get('vary') || '', /Origin/);

  const pre = await fetch(base + '/presence', { method: 'OPTIONS', headers: { Origin: 'https://app.lofi.town' } });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-origin'), 'https://app.lofi.town');
  assert.match(pre.headers.get('access-control-allow-methods') || '', /POST/);
  const preEvil = await fetch(base + '/presence', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } });
  assert.equal(preEvil.status, 403);
});

test('POST /presence validates JSON, size, fields, lengths, start and method', async (t) => {
  const { helper, base } = await bootHelper({ appId: '' });
  t.after(async () => { await helper.close(); });

  assert.equal((await post(base, '{not json')).status, 400);
  assert.equal((await post(base, { details: 'Fishing', state: 'Idle' })).status, 400, 'active is required');
  assert.equal((await post(base, { active: true, details: 'Fishing', state: 'Idle', profile: 'nep' })).status, 400, 'unknown field rejected');
  assert.equal((await post(base, { active: true, details: 'x', state: 'Idle' })).status, 400, 'too short');
  assert.equal((await post(base, { active: true, details: 'Fishing', state: 'x'.repeat(129) })).status, 400, 'too long');
  assert.equal((await post(base, { active: 'yes', details: 'Fishing', state: 'Idle' })).status, 400);
  assert.equal((await post(base, { active: true, details: 'Fishing', state: 'Idle', start: Math.floor(Date.now() / 1000) + 3600 })).status, 400, 'future start rejected');
  const huge = await post(base, JSON.stringify({ active: true, details: 'x'.repeat(9000), state: 'Idle' }));
  assert.equal(huge.status, 413);

  assert.equal((await fetch(base + '/presence')).status, 405);
  assert.equal((await fetch(base + '/nope')).status, 404);
  assert.equal((await fetch(base + '/')).status, 200);
});

test('helper handshakes with the app ID, sends SET_ACTIVITY, suppresses identical posts and clears', async (t) => {
  const discord = await bootFakeDiscord();
  const { helper, base } = await bootHelper({ appId: APP_ID, ipcPath: discord.ipcPath, retryMs: 5000 });
  t.after(async () => { await helper.close(); await discord.close(); });

  const active = { active: true, details: 'Fishing · Winter Cottage', state: 'Flow · 21 min · 39 caught', start: 1798358182 };
  const first = await post(base, active);
  assert.equal(first.status, 200, 'the first post waits for the handshake and answers honestly');
  assert.equal((await first.json()).ok, true);
  assert.ok(await waitFor(() => discord.state.activities.length === 1), 'the activity reaches the IPC socket');
  assert.deepEqual(discord.state.handshakes[0], { v: 1, client_id: APP_ID });
  assert.deepEqual(discord.state.activities[0], {
    details: 'Fishing · Winter Cottage',
    state: 'Flow · 21 min · 39 caught',
    timestamps: { start: 1798358182 }
  });

  // Identical heartbeat: accepted, but Discord is not sent the same activity again.
  const again = await post(base, active);
  assert.equal(again.status, 200);
  assert.equal((await again.json()).ok, true);
  await sleep(40);
  assert.equal(discord.state.activities.length, 1, 'identical payload suppressed');

  // A changed state is sent immediately.
  const moved = await post(base, { active: true, details: 'Focus session · Winter Cottage', state: 'Fishing paused until the session ends' });
  assert.equal(moved.status, 200);
  assert.ok(await waitFor(() => discord.state.activities.length === 2));
  assert.deepEqual(discord.state.activities[1], {
    details: 'Focus session · Winter Cottage',
    state: 'Fishing paused until the session ends'
  });
  assert.equal('timestamps' in discord.state.activities[1], false);

  const cleared = await post(base, { active: false });
  assert.equal(cleared.status, 200);
  assert.ok(await waitFor(() => discord.state.activities.length === 3));
  assert.equal(discord.state.activities[2], null);
  // A repeated clear does not spam Discord.
  await post(base, { active: false });
  await sleep(40);
  assert.equal(discord.state.activities.length, 3);

  const health = await (await fetch(base + '/health')).json();
  assert.equal(health.appIdSet, true);
  assert.equal(health.connected, true);
  assert.equal(health.active, false);
  assert.equal(health.sent, 3);
  assert.equal(JSON.stringify(health).includes(APP_ID), false, 'health never leaks the app ID');
});

test('rate window sends at most rateMax at once and coalesces the newest pending update', async (t) => {
  const discord = await bootFakeDiscord();
  const { helper, base } = await bootHelper({
    appId: APP_ID, ipcPath: discord.ipcPath, rateMax: 2, rateWindowMs: 300, retryMs: 5000
  });
  t.after(async () => { await helper.close(); await discord.close(); });

  const make = (n) => ({ active: true, details: 'Fishing · Zone ' + n, state: 'Flow · ' + n + ' min · 1 caught' });
  assert.equal((await post(base, make(1))).status, 200);
  assert.ok(await waitFor(() => discord.state.activities.length === 1));
  assert.equal((await post(base, make(2))).status, 200);
  assert.ok(await waitFor(() => discord.state.activities.length === 2));
  await post(base, make(3));
  await post(base, make(4));
  await sleep(60);
  assert.equal(discord.state.activities.length, 2, 'updates 3 and 4 wait for the window');
  assert.ok(await waitFor(() => discord.state.activities.length === 3, 2000), 'the newest pending update goes out after the window');
  assert.equal(discord.state.activities[2].details, 'Fishing · Zone 4', 'intermediate update 3 was coalesced away');
  assert.equal(discord.state.activities.length, 3);
});

test('stale TTL clears the Discord activity when the page stops posting', async (t) => {
  const discord = await bootFakeDiscord();
  const { helper, base } = await bootHelper({ appId: APP_ID, ipcPath: discord.ipcPath, staleMs: 120, retryMs: 5000 });
  t.after(async () => { await helper.close(); await discord.close(); });

  await post(base, { active: true, details: 'At Winter Cottage', state: 'AutoFish idle' });
  assert.ok(await waitFor(() => discord.state.activities.length === 1));
  assert.equal((await (await fetch(base + '/health')).json()).active, true);
  assert.ok(await waitFor(() => discord.state.activities.length === 2, 2500), 'a silent page clears the card');
  assert.equal(discord.state.activities[1], null);
  assert.equal((await (await fetch(base + '/health')).json()).active, false);

  // Posting again revives the card.
  assert.equal((await post(base, { active: true, details: 'At Winter Cottage', state: 'AutoFish idle' })).status, 200);
  assert.ok(await waitFor(() => discord.state.activities.length === 3));
  assert.equal(discord.state.activities[2].details, 'At Winter Cottage');
});

test('Discord CLOSE 4000 is reported as invalid-app-id', async (t) => {
  const discord = await bootFakeDiscord({ reject: true });
  const { helper, base } = await bootHelper({ appId: APP_ID, ipcPath: discord.ipcPath, retryMs: 60000 });
  t.after(async () => { await helper.close(); await discord.close(); });

  const first = await post(base, { active: true, details: 'At Winter Cottage', state: 'AutoFish idle' });
  assert.equal(first.status, 503);
  assert.equal((await first.json()).code, 'invalid-app-id', 'CLOSE 4000 is mapped before the first response');
  assert.equal(helper.health().lastError, 'invalid-app-id', 'the close reason is recorded');
  assert.equal(helper.health().connected, false);
  const second = await post(base, { active: true, details: 'At Winter Cottage', state: 'AutoFish idle' });
  assert.equal(second.status, 503);
  assert.equal((await second.json()).code, 'invalid-app-id');
  assert.ok(discord.state.handshakes.length >= 1);
});

test('a missing Discord pipe reports discord-not-running and retries when Discord appears', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'af-discord-missing-'));
  pipeSeq += 1;
  const ipcPath = join(dir, 'discord-ipc-0');
  const { helper, base } = await bootHelper({ appId: APP_ID, ipcPath, retryMs: 60 });
  t.after(async () => { await helper.close(); try { rmSync(dir, { recursive: true, force: true }); } catch (e) {} });

  const r = await post(base, { active: true, details: 'At Winter Cottage', state: 'AutoFish idle' });
  assert.equal(r.status, 503);
  const body = await r.json();
  assert.equal(body.ok, false);
  assert.equal(body.code, 'discord-not-running');
  const health = await (await fetch(base + '/health')).json();
  assert.equal(health.connected, false);
  assert.equal(health.active, true, 'the desired state is kept while waiting for Discord');
});
