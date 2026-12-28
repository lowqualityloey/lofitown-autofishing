#!/usr/bin/env node
// @ts-check
/**
 * discord-presence - optional AutoFish helper that shows the current fishing status as Discord
 * Rich Presence.
 *
 * A Tampermonkey script on https://app.lofi.town cannot open Discord's local IPC pipe, so this
 * small zero-dependency Node helper bridges the two:
 *
 *   page (https://app.lofi.town) --fetch--> http://127.0.0.1:8732 --net--> \\.\pipe\discord-ipc-N
 *
 *   POST /presence   { active: true, details, state, start? } -> SET_ACTIVITY
 *                    { active: false }                        -> activity: null (clear)
 *                    { active: false, stop: true }           -> clear, then helper exits
 *   GET  /health     { ok, appIdSet, connected, active, ... }  (no app ID, no Discord user data)
 *
 * Run:
 *   node discord-presence.js --config discord-presence.config.json
 *   node discord-presence.js --app-id <your Discord application ID>
 *   DISCORD_APP_ID=<id> node discord-presence.js
 *
 * The application ID is public (Discord shows "Playing <application name>"); create one at
 * https://discord.com/developers/applications with no bot, no OAuth and no secret. The helper
 * binds 127.0.0.1 only, accepts POSTs from lofi.town origins only, and never needs a token.
 *
 * Limits honoured: details/state 2-128 chars, 5 activity updates per rolling 20 s (identical
 * payloads are not re-sent; the newest pending activity is coalesced), and a 30 s stale clear when
 * the page stops posting.
 */
'use strict';
const fs = require('fs');
const http = require('http');
const net = require('net');
const path = require('path');

const DEFAULT_PORT = 8732;
const HOST = '127.0.0.1';
const MAX_BODY = 8 * 1024;
const TEXT_MIN = 2;
const TEXT_MAX = 128;
const RATE_MAX = 5;
const RATE_WINDOW_MS = 20000;
const STALE_MS = 30000;
const RETRY_MS = 5000;
const HANDSHAKE_TIMEOUT_MS = 5000;
const ALLOWED_ORIGINS = ['https://lofi.town', 'https://app.lofi.town', 'https://www.lofi.town'];
const HELP = [
  'Usage: node discord-presence.js [--config <path>] [--app-id <id>] [--port <n>] [--help]',
  '',
  '  --config <path> JSON config file with appId and/or port (or env DISCORD_PRESENCE_CONFIG).',
  '  --app-id <id>   Discord application ID (or env DISCORD_APP_ID). Overrides config. Public, not a secret.',
  '  --port <n>      Loopback port 1-65535 (or env DISCORD_PRESENCE_PORT). Overrides config. Default 8732.',
  '  --help          Show this text.',
  '',
  'Then open the game, open AutoFish > Session & guards, and turn on Discord status.',
  'POST /presence {active:false, stop:true} clears the card and stops this helper.',
  'Env DISCORD_PRESENCE_IPC overrides the Discord IPC path (tests only).'
].join('\n');

/** @param {string | undefined} origin */
function isAllowedOrigin(origin) {
  return !origin || ALLOWED_ORIGINS.indexOf(origin) >= 0;
}

/** @param {string | undefined} origin */
function corsFor(origin) {
  if (!origin || !isAllowedOrigin(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '600'
  };
}

/** `/^\d{5,25}$/` keeps a pasted non-ID (token, URL) from being treated as a client ID. */
/** @param {unknown} value */
function validAppId(value) {
  return /^\d{5,25}$/.test(String(value == null ? '' : value).trim());
}

/** Discord IPC frame: uint32LE opcode + uint32LE payload length + UTF-8 JSON. */
/** @param {number} opcode @param {unknown} obj */
function encodeFrame(opcode, obj) {
  const payload = Buffer.from(JSON.stringify(obj), 'utf8');
  const head = Buffer.alloc(8);
  head.writeUInt32LE(opcode >>> 0, 0);
  head.writeUInt32LE(payload.length, 4);
  return Buffer.concat([head, payload]);
}

/** Incremental frame reader. Handles partial and coalesced chunks. */
/** @param {(opcode: number, message: any, raw: string) => void} onFrame */
function createFrameReader(onFrame) {
  let buf = Buffer.alloc(0);
  /** @param {Buffer} chunk */
  return function read(chunk) {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 8) {
      const opcode = buf.readUInt32LE(0);
      const len = buf.readUInt32LE(4);
      // A corrupt length must not make the reader buffer forever; drop the connection's buffer.
      if (len > 1024 * 1024) { buf = Buffer.alloc(0); return; }
      if (buf.length < 8 + len) break;
      const raw = buf.subarray(8, 8 + len).toString('utf8');
      buf = buf.subarray(8 + len);
      /** @type {any} */
      let message = null;
      try { message = JSON.parse(raw); } catch (e) { message = null; }
      onFrame(opcode, message, raw);
    }
  };
}

/** Candidate Discord IPC endpoints, in the order the official client tries them. */
function ipcCandidates() {
  if (process.env.DISCORD_PRESENCE_IPC) return [process.env.DISCORD_PRESENCE_IPC];
  const out = [];
  if (process.platform === 'win32') {
    for (let i = 0; i < 10; i += 1) out.push('\\\\.\\pipe\\discord-ipc-' + i);
    return out;
  }
  const base = process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || '/tmp';
  const roots = [base, path.join(base, 'app', 'com.discordapp.Discord'), '/tmp'];
  for (const root of roots) {
    for (let i = 0; i < 10; i += 1) out.push(path.join(root, 'discord-ipc-' + i));
  }
  return out;
}

/** Read and validate an explicit JSON config file (`{ appId?, port? }`). */
/** @param {string} file */
function readConfigFile(file) {
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (e) {
    throw new Error('cannot read --config ' + file + ': ' + String((e && /** @type {any} */ (e).message) || e));
  }
  let data;
  try {
    data = JSON.parse(raw);
  } catch (e) {
    throw new Error('invalid JSON in --config ' + file);
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('invalid --config ' + file + ': expected a JSON object');
  for (const key of Object.keys(data)) {
    if (key !== 'appId' && key !== 'port') throw new Error('unknown config field in ' + file + ': ' + key);
  }
  /** @type {{ appId?: string, port?: number }} */
  const out = {};
  if (data.appId !== undefined) {
    const id = typeof data.appId === 'string' ? data.appId.trim() : '';
    if (!validAppId(id)) throw new Error('invalid appId in ' + file + ': expected a 5-25 digit string');
    out.appId = id;
  }
  if (data.port !== undefined) {
    if (typeof data.port !== 'number' || !Number.isInteger(data.port) || data.port < 1 || data.port > 65535) {
      throw new Error('invalid port in ' + file + ': expected an integer 1-65535');
    }
    out.port = data.port;
  }
  return out;
}

/** @param {string[]} argv */
function parseArgs(argv) {
  let help = false;
  let cliAppId = '';
  let cliPort = 0;
  let hasCliAppId = false;
  let hasCliPort = false;
  let cliConfig = '';
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') help = true;
    else if (arg === '--app-id' && i + 1 < argv.length) { cliAppId = argv[++i]; hasCliAppId = true; }
    else if (arg.startsWith('--app-id=')) { cliAppId = arg.slice('--app-id='.length); hasCliAppId = true; }
    else if (arg === '--port' && i + 1 < argv.length) { cliPort = Number(argv[++i]); hasCliPort = true; }
    else if (arg.startsWith('--port=')) { cliPort = Number(arg.slice('--port='.length)); hasCliPort = true; }
    else if (arg === '--config' && i + 1 < argv.length) cliConfig = argv[++i];
    else if (arg.startsWith('--config=')) cliConfig = arg.slice('--config='.length);
    else throw new Error('unknown argument: ' + arg + '\n\n' + HELP);
  }
  if (help) return { appId: '', port: DEFAULT_PORT, help: true };
  const envAppId = process.env.DISCORD_APP_ID || '';
  const envPortRaw = process.env.DISCORD_PRESENCE_PORT;
  const envPortSet = envPortRaw != null && envPortRaw !== '';
  const configPath = cliConfig || process.env.DISCORD_PRESENCE_CONFIG || '';
  /** @type {{ appId?: string, port?: number }} */
  let cfg = {};
  if (configPath) cfg = readConfigFile(configPath);
  /** @type {{ appId: string, port: number, help: boolean }} */
  const out = {
    appId: hasCliAppId ? cliAppId : (envAppId || cfg.appId || ''),
    port: hasCliPort ? cliPort : (envPortSet ? Number(envPortRaw) : (cfg.port != null ? cfg.port : DEFAULT_PORT)),
    help: false
  };
  if (!Number.isInteger(out.port) || out.port < 1 || out.port > 65535) throw new Error('invalid port: ' + out.port + ' (expected 1-65535)');
  return out;
}

/**
 * Build a helper instance. `port: 0` picks a free port; `ipcPath`/`ipcPaths` override Discord pipe
 * discovery; `rateMax`, `rateWindowMs`, `staleMs`, `retryMs` are test overrides of the defaults.
 * @param {any} [options]
 */
function createDiscordPresenceHelper(options) {
  const opts = options || {};
  const appId = String(opts.appId != null ? opts.appId : process.env.DISCORD_APP_ID || '').trim();
  const appIdSet = validAppId(appId);
  const port = opts.port != null ? Number(opts.port) : (Number(process.env.DISCORD_PRESENCE_PORT) || DEFAULT_PORT);
  const staleMs = Number(opts.staleMs) > 0 ? Number(opts.staleMs) : STALE_MS;
  const rateMax = Number(opts.rateMax) > 0 ? Number(opts.rateMax) : RATE_MAX;
  const rateWindowMs = Number(opts.rateWindowMs) > 0 ? Number(opts.rateWindowMs) : RATE_WINDOW_MS;
  const retryMs = Number(opts.retryMs) > 0 ? Number(opts.retryMs) : RETRY_MS;
  const ipcPaths = opts.ipcPath ? [String(opts.ipcPath)] : (opts.ipcPaths || ipcCandidates());
  const nowFn = typeof opts.now === 'function' ? opts.now : () => Date.now();
  const log = typeof opts.log === 'function' ? opts.log : () => {};

  /** @type {any} */
  let server = null;
  let boundPort = 0;
  let closing = false;
  let stopping = false;

  /** @type {net.Socket | null} */
  let socket = null;
  let connected = false;
  let connecting = false;
  let lastError = '';
  /** @type {string | null} */
  let lastSentKey = null;
  let hasDesired = false;
  /** @type {any} */
  let desired = null;
  let lastPostAt = 0;
  let lastSentAt = 0;
  let sentCount = 0;
  let nonce = 0;
  /** @type {number[]} */
  let sendTimes = [];
  /** @type {any} */
  let flushTimer = null;
  /** @type {any} */
  let reconnectTimer = null;
  /** @type {any} */
  let staleTimer = null;
  /** @type {Array<() => void>} */
  let readyWaiters = [];
  let stopNotified = false;

  function wakeWaiters() {
    const list = readyWaiters;
    readyWaiters = [];
    for (const fn of list) { try { fn(); } catch (e) {} }
  }

  /** Wait for an in-flight handshake so the first POST after a helper start answers honestly. */
  /** @param {number} ms */
  function waitConnected(ms) {
    if (connected) return Promise.resolve(true);
    if (!appIdSet || closing || lastError === 'invalid-app-id') return Promise.resolve(false);
    connect();
    return new Promise((resolve) => {
      let done = false;
      /** @param {boolean} ok */
      const finish = (ok) => { if (done) return; done = true; clearTimeout(timer); resolve(ok); };
      const timer = setTimeout(() => finish(connected), ms);
      if (timer.unref) timer.unref();
      readyWaiters.push(() => finish(connected));
    });
  }

  function appIdProblem() {
    if (!appIdSet) return 'no-app-id';
    if (lastError === 'invalid-app-id') return 'invalid-app-id';
    if (connected) return '';
    if (lastError === 'handshake-timeout') return 'handshake-timeout';
    return 'discord-not-running';
  }

  function scheduleReconnect() {
    if (closing || !appIdSet || reconnectTimer || lastError === 'invalid-app-id') return;
    if (!hasDesired || desired === null) return;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
      flush();
    }, retryMs);
    if (reconnectTimer.unref) reconnectTimer.unref();
  }

  function connect() {
    if (closing || !appIdSet || connected || connecting) return;
    connecting = true;
    const paths = ipcPaths.slice();
    const attempt = (/** @type {number} */ i) => {
      if (closing || connected) { connecting = false; return; }
      connecting = true;
      if (i >= paths.length) {
        connecting = false;
        connected = false;
        if (lastError !== 'invalid-app-id') lastError = lastError || 'discord-not-running';
        wakeWaiters();
        scheduleReconnect();
        return;
      }
      const sock = net.connect(paths[i]);
      /** @type {'connecting' | 'handshake' | 'ready' | 'dead'} */
      let phase = 'connecting';
      /** @type {any} */
      let hsTimer = null;
      const detach = () => {
        if (socket === sock) { socket = null; connected = false; }
      };
      /** @param {string} why @param {boolean} walk */
      const drop = (why, walk) => {
        if (phase === 'dead') return;
        phase = 'dead';
        if (hsTimer) clearTimeout(hsTimer);
        detach();
        if (why) lastError = why;
        try { sock.destroy(); } catch (e) {}
        if (walk) { attempt(i + 1); return; }
        connecting = false;
        wakeWaiters();
        scheduleReconnect();
      };
      sock.once('connect', () => {
        if (closing) { drop('', false); return; }
        phase = 'handshake';
        hsTimer = setTimeout(() => drop(lastError || 'handshake-timeout', false), HANDSHAKE_TIMEOUT_MS);
        if (hsTimer.unref) hsTimer.unref();
        try { sock.write(encodeFrame(0, { v: 1, client_id: appId })); }
        catch (e) { drop('discord-not-running', false); }
      });
      const read = createFrameReader((opcode, msg) => {
        if (phase === 'dead') return;
        if (opcode === 3) { try { sock.write(encodeFrame(4, msg || {})); } catch (e) {} return; }
        if (opcode === 2) {
          const code = msg && msg.code;
          const why = code === 4000 ? 'invalid-app-id' : 'discord-closed: ' + (code || 'unknown');
          drop(why, false);
          return;
        }
        if (opcode === 1 && msg && msg.evt === 'READY' && phase === 'handshake') {
          if (hsTimer) clearTimeout(hsTimer);
          phase = 'ready';
          socket = sock;
          connected = true;
          connecting = false;
          lastError = '';
          if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
          flush();
          wakeWaiters();
        }
      });
      sock.on('data', read);
      sock.once('error', (err) => {
        const code = err && /** @type {any} */ (err).code;
        const why = code === 'ENOENT' || code === 'ECONNREFUSED' ? 'discord-not-running' : 'ipc-error: ' + (code || String(err));
        if (phase === 'ready') drop(why, false);
        else drop(why, true);
      });
      sock.once('close', () => {
        if (phase === 'ready') drop(lastError || 'discord-not-running', false);
        else if (phase !== 'dead') drop(lastError || 'discord-not-running', true);
      });
    };
    attempt(0);
  }

  function activityKey(act) {
    return act ? JSON.stringify(act) : 'null';
  }

  function flush() {
    if (closing || !hasDesired || !appIdSet) return;
    const key = activityKey(desired);
    if (key === lastSentKey && desired === null) return;
    if (key === lastSentKey && connected) return;
    if (!connected) {
      connecting ? scheduleFlushRetry() : connect();
      return;
    }
    const now = nowFn();
    sendTimes = sendTimes.filter((t) => now - t < rateWindowMs);
    if (sendTimes.length >= rateMax) {
      scheduleFlushRetry(Math.max(1, sendTimes[0] + rateWindowMs - now));
      return;
    }
    if (!socket) { connected = false; return; }
    const activity = desired;
    lastSentKey = key;
    sendTimes.push(now);
    lastSentAt = now;
    sentCount += 1;
    try {
      socket.write(encodeFrame(1, {
        cmd: 'SET_ACTIVITY',
        args: { pid: process.pid, activity },
        nonce: String(++nonce)
      }));
    } catch (e) {
      lastError = 'ipc-write-failed';
      connected = false;
      socket = null;
      scheduleReconnect();
    }
  }

  /** @param {number} [waitMs] */
  function scheduleFlushRetry(waitMs) {
    if (closing || flushTimer) return;
    const delay = waitMs != null ? waitMs : retryMs;
    flushTimer = setTimeout(() => {
      flushTimer = null;
      if (!connected && appIdSet && hasDesired && desired !== null) connect();
      flush();
    }, delay);
    if (flushTimer.unref) flushTimer.unref();
  }

  /** @param {any} act */
  function setDesired(act) {
    hasDesired = true;
    desired = act;
    flush();
  }

  function sweep() {
    if (closing) return;
    if (hasDesired && desired !== null && lastPostAt && nowFn() - lastPostAt > staleMs) {
      // The page stopped posting (closed, crashed or navigated away): clear the card rather than
      // leaving "Fishing" on Discord for hours.
      setDesired(null);
    }
  }

  /** @param {any} body */
  function validatePresence(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'body must be a JSON object' };
    if (body.active === false) {
      for (const key of Object.keys(body)) {
        if (key !== 'active' && key !== 'stop') return { error: 'unknown field: ' + key };
      }
      if (body.stop !== undefined && typeof body.stop !== 'boolean') return { error: 'stop must be true or false' };
      return { clear: true, stop: body.stop === true };
    }
    if (body.active !== true) return { error: 'active must be true or false' };
    const allowed = ['active', 'details', 'state', 'start'];
    for (const key of Object.keys(body)) {
      if (allowed.indexOf(key) < 0) return { error: 'unknown field: ' + key };
    }
    const clean = (/** @type {unknown} */ v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    const details = clean(body.details);
    const state = clean(body.state);
    if (details.length < TEXT_MIN || details.length > TEXT_MAX) return { error: 'details must be 2-128 characters' };
    if (state.length < TEXT_MIN || state.length > TEXT_MAX) return { error: 'state must be 2-128 characters' };
    /** @type {any} */
    const activity = { details, state };
    if (body.start !== undefined && body.start !== null) {
      const start = Number(body.start);
      const nowSec = Math.floor(nowFn() / 1000);
      if (!isFinite(start) || start <= 0 || start > nowSec + 300) return { error: 'start must be Unix seconds, not in the future' };
      activity.timestamps = { start: Math.floor(start) };
    }
    return { activity };
  }

  /** @param {any} body */
  async function presenceResponse(body) {
    if (body && body.clear) {
      setDesired(null);
      if (body.stop) stopping = true;
      const json = { ok: true, active: false };
      if (body.stop) json.stopping = true;
      return { status: 200, json, stop: body.stop === true };
    }
    if (stopping) return { status: 503, json: { ok: false, code: 'stopping', message: 'helper is stopping' } };
    setDesired(body.activity);
    if (!appIdSet) return { status: 503, json: { ok: false, code: 'no-app-id', message: 'start the helper with --app-id <your Discord application ID>' } };
    // The first toggle after a helper start used to race the asynchronous handshake and flash an
    // amber "open Discord desktop" for a retry interval even though Discord was answering. Give the
    // handshake a short moment so the answer describes what is actually there.
    if (!connected) await waitConnected(1200);
    const problem = appIdProblem();
    if (problem) return { status: 503, json: { ok: false, code: problem, message: 'Discord is not reachable yet' } };
    const queued = lastSentKey !== activityKey(body.activity);
    return { status: 200, json: { ok: true, queued } };
  }

  function health() {
    return {
      ok: !stopping,
      helper: 'autofish-discord-presence',
      appIdSet,
      connected,
      connecting,
      stopping,
      active: !!(hasDesired && desired !== null),
      queued: !!(hasDesired && appIdSet && lastSentKey !== activityKey(desired)),
      sent: sentCount,
      lastSentAt: lastSentAt || null,
      lastPostAt: lastPostAt || null,
      lastError: lastError || null,
      staleMs
    };
  }

  function sendJson(res, status, json, origin) {
    const headers = Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, corsFor(origin));
    res.writeHead(status, headers);
    res.end(JSON.stringify(json));
  }

  /** @param {http.IncomingMessage} req @param {http.ServerResponse} res */
  function handle(req, res) {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
    const method = req.method || 'GET';
    const url = new URL(req.url || '/', 'http://' + HOST + (boundPort ? ':' + boundPort : ''));

    if (!isAllowedOrigin(origin)) {
      sendJson(res, 403, { ok: false, code: 'forbidden-origin' }, '');
      return;
    }
    if (method === 'OPTIONS') {
      res.writeHead(204, corsFor(origin));
      res.end();
      return;
    }
    if (url.pathname === '/health' && method === 'GET') {
      sendJson(res, 200, health(), origin);
      return;
    }
    if (url.pathname === '/' && method === 'GET') {
      sendJson(res, 200, { ok: true, helper: 'autofish-discord-presence', help: HELP }, origin);
      return;
    }
    if (url.pathname !== '/presence') {
      sendJson(res, 404, { ok: false, code: 'not-found' }, origin);
      return;
    }
    if (method !== 'POST') {
      res.setHeader('Allow', 'POST, OPTIONS');
      sendJson(res, 405, { ok: false, code: 'method-not-allowed' }, origin);
      return;
    }
    let size = 0;
    /** @type {Buffer[]} */
    const chunks = [];
    let failed = false;
    req.on('data', (chunk) => {
      if (failed) return;
      size += chunk.length;
      if (size > MAX_BODY) {
        failed = true;
        sendJson(res, 413, { ok: false, code: 'too-large' }, origin);
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', async () => {
      if (failed) return;
      /** @type {any} */
      let body = null;
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
      catch (e) { sendJson(res, 400, { ok: false, code: 'bad-json' }, origin); return; }
      const checked = validatePresence(body);
      if (checked.error) { sendJson(res, 400, { ok: false, code: 'bad-request', message: checked.error }, origin); return; }
      lastPostAt = nowFn();
      const out = await presenceResponse(checked);
      if (closing || res.writableEnded) return;
      sendJson(res, out.status, out.json, origin);
      if (out.stop) {
        const timer = setTimeout(function () {
          if (stopNotified) return;
          stopNotified = true;
          if (typeof opts.onStop === 'function') { try { opts.onStop(); } catch (e) {} }
        }, 80);
        if (timer.unref) timer.unref();
      }
    });
    req.on('error', () => { if (!failed) { failed = true; } });
  }

  function listen() {
    return new Promise((/** @type {(value: any) => void} */ resolve, /** @type {(reason: any) => void} */ reject) => {
      server = http.createServer(handle);
      server.once('error', reject);
      server.listen(port, HOST, () => {
        boundPort = /** @type {any} */ (server.address()).port;
        const sweepMs = Math.max(20, Math.min(1000, Math.floor(staleMs / 3)));
        staleTimer = setInterval(sweep, sweepMs);
        if (staleTimer.unref) staleTimer.unref();
        log('autofish discord presence helper: http://' + HOST + ':' + boundPort);
        log('application id: ' + (appIdSet ? 'set' : 'missing — pass --app-id <your Discord application ID> or set DISCORD_APP_ID'));
        log('Discord IPC: ' + (connected ? 'connected' : (connecting ? 'connecting' : 'not connected yet — opens Discord desktop')));
        resolve({ port: boundPort, url: 'http://' + HOST + ':' + boundPort });
      });
    });
  }

  function close() {
    if (closing) return Promise.resolve();
    closing = true;
    stopping = true;
    wakeWaiters();
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    if (staleTimer) { clearInterval(staleTimer); staleTimer = null; }
    if (socket) {
      try { socket.write(encodeFrame(1, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity: null }, nonce: String(++nonce) })); } catch (e) {}
      const s = socket;
      socket = null;
      connected = false;
      try { s.destroy(); } catch (e) {}
    }
    return new Promise((resolve) => {
      if (!server) { resolve(); return; }
      server.close(() => resolve());
      if (typeof (/** @type {any} */ (server)).closeAllConnections === 'function') (/** @type {any} */ (server)).closeAllConnections();
    });
  }

  return {
    listen,
    close,
    health,
    /** test/CLI introspection */
    get port() { return boundPort; },
    get url() { return 'http://' + HOST + ':' + boundPort; },
    _sweep: sweep
  };
}

async function main() {
  /** @type {{ appId: string, port: number, help: boolean }} */
  let args;
  try { args = parseArgs(process.argv.slice(2)); }
  catch (e) { console.error(String(/** @type {any} */ (e).message || e)); process.exit(2); }
  if (args.help) { console.log(HELP); return; }
  const helper = createDiscordPresenceHelper({
    appId: args.appId,
    port: args.port,
    log: (/** @type {string} */ line) => console.log(line),
    onStop: () => { helper.close().then(() => process.exit(0)); }
  });
  try {
    await helper.listen();
  } catch (e) {
    console.error('discord-presence: cannot listen on ' + HOST + ':' + args.port + ' — ' + String(/** @type {any} */ (e).message || e));
    console.error('Another helper may already be running; stop it or pick --port <n> and set the same address in AutoFish.');
    process.exit(1);
  }
  if (args.appId && !validAppId(args.appId)) {
    console.log('warning: the application ID should be 5-25 digits; the helper will report no-app-id until it is fixed.');
  }
  const stop = () => { helper.close().then(() => process.exit(0)); };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

if (require.main === module) main();

module.exports = {
  DEFAULT_PORT,
  HOST,
  ALLOWED_ORIGINS,
  isAllowedOrigin,
  validAppId,
  parseArgs,
  encodeFrame,
  createFrameReader,
  ipcCandidates,
  createDiscordPresenceHelper
};
