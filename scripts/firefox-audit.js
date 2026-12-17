#!/usr/bin/env node
'use strict';
/**
 * Dev-only WebDriver BiDi audit harness for the owner's signed-in Firefox profile.
 *
 * It is NOT part of dist/autofish.user.js and has no npm dependencies: Node 22+ ships a global
 * WebSocket client. The owner starts Firefox with a real profile and remote debugging:
 *
 *   firefox.exe -profile C:/path/to/real/profile -no-remote --remote-debugging-port=9229
 *
 * then runs:
 *
 *   node scripts/firefox-audit.js --url ws://127.0.0.1:9229 \
 *     --state '' --mode probe --seconds 20 --windows 3 \
 *     --out docs/perf/firefox-real-running.json
 *
 * Firefox 163+ needs an explicit WebDriver BiDi session on /session, so the harness sends
 * session.new after connecting and session.end before closing; without it every command fails
 * with "invalid session id" and the next connection hits the active-session limit.
 *
 * The script only observes the page: it reads __fish.perf()/status()/doctor(),
 * __panel.guard()/tickPerf(), and an in-page requestAnimationFrame series. Fixed-state actions:
 *   '' / running-idle / running  no action (measure the current live state)
 *   pause                         dispatch a user pause if a run is running
 *   resume                        dispatch resume if a run is paused
 *   drawer                        call __panel.openTrophies() once
 * A drawer opened by this harness is left open; close it in the game before the next run.
 *
 * It does not judge gates. Save the JSON under docs/perf/ and write the review note separately.
 */
const fs = require('node:fs');
const path = require('node:path');

const VERSION = 'firefox-audit-bidi/3';

function usage() {
  return [
    'Usage: node scripts/firefox-audit.js [options]',
    '',
    '  --url URL             WebDriver BiDi endpoint (default ws://127.0.0.1:9229; /session is added if missing)',
    '  --mode MODE           probe (default), fixed, or soak',
    '  --state STATE         comma-separated fixed state(s): "" | running-idle | pause | resume | drawer',
    '  --seconds N           seconds per probe/fixed window (default 20)',
    '  --windows N           windows per probe/fixed state (default 3)',
    '  --viewport WxH        set the tab viewport before measuring (for example 1459x954)',
    '  --soak-minutes N      soak length after warm-up (default 30)',
    '  --sample-seconds N    seconds per soak window (default 60)',
    '  --warmup-seconds N    warm-up before soak samples (default 300)',
    '  --out FILE            write JSON to FILE (written after every sample)',
    '',
    'The harness selects the open tab whose URL contains app.lofi.town and exits non-zero if none is found.',
  ].join('\n');
}

function parseArgs(argv) {
  /** @type {any} */
  const out = {
    url: 'ws://127.0.0.1:9229',
    mode: 'probe',
    state: '',
    seconds: 20,
    windows: 3,
    viewport: null,
    soakMinutes: 30,
    sampleSeconds: 60,
    warmupSeconds: 300,
    out: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const need = () => {
      if (i + 1 >= argv.length) throw new Error('missing value for ' + a);
      return argv[++i];
    };
    switch (a) {
      case '--url': out.url = need(); break;
      case '--mode': out.mode = need(); break;
      case '--state': out.state = need(); break;
      case '--seconds': out.seconds = Number(need()); break;
      case '--windows': out.windows = Number(need()); break;
      case '--viewport': {
        const v = need();
        const m = /^(\d+)x(\d+)$/i.exec(v);
        if (!m) throw new Error('--viewport must look like 1459x954');
        out.viewport = { width: Number(m[1]), height: Number(m[2]) };
        break;
      }
      case '--soak-minutes': out.soakMinutes = Number(need()); break;
      case '--sample-seconds': out.sampleSeconds = Number(need()); break;
      case '--warmup-seconds': out.warmupSeconds = Number(need()); break;
      case '--out': out.out = need(); break;
      case '--help': case '-h': out.help = true; break;
      default: throw new Error('unknown option: ' + a);
    }
  }
  if (!['probe', 'fixed', 'soak'].includes(out.mode)) throw new Error('--mode must be probe, fixed, or soak');
  if (!(out.seconds > 0)) throw new Error('--seconds must be positive');
  if (!(out.windows >= 1)) throw new Error('--windows must be at least 1');
  if (out.mode === 'soak') {
    if (!(out.soakMinutes > 0) || !(out.sampleSeconds > 0) || !(out.warmupSeconds >= 0)) {
      throw new Error('soak durations must be positive');
    }
  }
  return out;
}

function resolveWs(raw) {
  const u = new URL(raw);
  if (u.pathname === '/' || u.pathname === '') u.pathname = '/session';
  return u.toString();
}

class BidiClient {
  constructor(url) {
    this.url = url;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
  }

  connect() {
    /** @type {Promise<void>} */
    return new Promise((resolve, reject) => {
      if (typeof WebSocket !== 'function') {
        reject(new Error('Node 22+ with a built-in WebSocket is required'));
        return;
      }
      const ws = new WebSocket(this.url);
      this.ws = ws;
      let opened = false;
      ws.addEventListener('open', () => { opened = true; resolve(); });
      ws.addEventListener('message', (ev) => {
        let msg;
        try { msg = JSON.parse(String(ev.data)); } catch (e) { return; }
        if (msg == null || typeof msg.id !== 'number') return;
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        if (msg.type === 'error' || (msg.error && msg.type !== 'success')) {
          rejectRpc(p, new Error((msg.error && (msg.error + ': ' + msg.message)) || msg.message || 'BiDi error'));
        } else {
          p.resolve(msg.result !== undefined ? msg.result : msg);
        }
      });
      ws.addEventListener('error', (ev) => {
        const message = /** @type {any} */ (ev) && /** @type {any} */ (ev).message;
        const err = new Error('WebSocket error while connecting to ' + this.url + (message ? ': ' + message : ''));
        if (!opened) reject(err);
        for (const p of this.pending.values()) rejectRpc(p, err);
        this.pending.clear();
      });
      ws.addEventListener('close', () => {
        const err = new Error('WebSocket closed: ' + this.url);
        if (!opened) reject(err);
        for (const p of this.pending.values()) rejectRpc(p, err);
        this.pending.clear();
      });
    });
  }

  send(method, params) {
    const ws = this.ws;
    if (!ws || ws.readyState !== 1) return Promise.reject(new Error('BiDi WebSocket is not open'));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      try {
        ws.send(JSON.stringify({ id, method, params: params || {} }));
      } catch (e) {
        this.pending.delete(id);
        reject(e);
      }
    });
  }

  close() {
    try { if (this.ws) this.ws.close(); } catch (e) {}
  }
}

function rejectRpc(p, err) {
  try { p.reject(err); } catch (e) {}
}

async function evalJson(client, context, body) {
  const expression = '(async () => {\n' + body + '\n})()';
  const res = await client.send('script.evaluate', {
    expression,
    target: { context },
    awaitPromise: true,
    resultOwnership: 'none',
  });
  if (!res || res.type === 'exception') {
    const details = res && (res.exceptionDetails || res);
    throw new Error('page evaluation failed: ' + (details && (details.text || details.message) || JSON.stringify(details)));
  }
  const value = res.result && res.result.value;
  if (typeof value !== 'string') throw new Error('page evaluation did not return a JSON string');
  return JSON.parse(value);
}

const SNAP_BODY = `
  const F = window.__fish;
  const P = window.__panel;
  const status = F && typeof F.status === 'function' ? F.status() : null;
  const doctor = F && typeof F.doctor === 'function' ? F.doctor() : null;
  const guard = P && typeof P.guard === 'function' ? P.guard() : null;
  const panelState = P && typeof P.state === 'function' ? P.state() : null;
  const perf = F && typeof F.perf === 'function' ? F.perf() : null;
  const tick = P && typeof P.tickPerf === 'function' ? P.tickPerf() : null;
  return JSON.stringify({
    at: new Date().toISOString(),
    href: location.href,
    title: document.title,
    version: F ? F.version : null,
    panelMounted: !!(P && P.mounted),
    fish: !!F,
    status: status,
    doctor: doctor,
    guard: guard,
    panelState: panelState,
    perf: perf,
    tickPerf: tick,
    viewport: { w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio || 1 },
    visibility: document.visibilityState,
    focus: document.hasFocus(),
    nodes: document.querySelectorAll('*').length,
  });
`;

function summarizeSample(s) {
  return {
    at: s.at,
    fps: s.raf ? s.raf.fps : null,
    p50: s.raf ? s.raf.p50 : null,
    p95: s.raf ? s.raf.p95 : null,
    worst: s.raf ? s.raf.worst : null,
    frames: s.raf ? s.raf.frames : 0,
    focus: s.focus,
    visibility: s.visibility,
    version: s.version,
    guardTickErrors: s.guard && typeof s.guard.tickErrors === 'number' ? s.guard.tickErrors : null,
    doctorSeverity: s.doctor ? s.doctor.severity : null,
    doctorVerdict: s.doctor ? s.doctor.verdict : null,
    snapshotCacheHits: s.perf && s.perf.snapshot ? s.perf.snapshot.cacheHits : null,
    snapshotRealReads: s.perf && s.perf.snapshot ? s.perf.snapshot.realReads : null,
    bubbleReasons: s.perf && s.perf.bubbleScan ? s.perf.bubbleScan.reasons : null,
    framesOver33: s.raf ? s.raf.over33 : 0,
    framesOver50: s.raf ? s.raf.over50 : 0,
    framesOver120: s.raf ? s.raf.over120 : 0,
    longTasks: s.longtasks || (s.perf ? s.perf.longtasks : null),
  };
}

function median(values) {
  const a = values.filter((v) => typeof v === 'number' && isFinite(v)).sort((x, y) => x - y);
  if (!a.length) return null;
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : +((a[mid - 1] + a[mid]) / 2).toFixed(2);
}

function summarize(samples) {
  const rows = samples.map(summarizeSample);
  return {
    windows: rows.length,
    fpsMedian: median(rows.map((r) => r.fps)),
    p50Median: median(rows.map((r) => r.p50)),
    p95Median: median(rows.map((r) => r.p95)),
    worstMax: rows.reduce((m, r) => Math.max(m, typeof r.worst === 'number' ? r.worst : 0), 0),
    framesTotal: rows.reduce((n, r) => n + (r.frames || 0), 0),
    framesOver33ms: rows.reduce((n, r) => n + (r.framesOver33 || 0), 0),
    framesOver50ms: rows.reduce((n, r) => n + (r.framesOver50 || 0), 0),
    framesOver120ms: rows.reduce((n, r) => n + (r.framesOver120 || 0), 0),
    windowsWorstOver33ms: rows.reduce((n, r) => n + (typeof r.worst === 'number' && r.worst > 33 ? 1 : 0), 0),
    windowsWorstOver120ms: rows.reduce((n, r) => n + (typeof r.worst === 'number' && r.worst > 120 ? 1 : 0), 0),
    allVisible: rows.every((r) => r.visibility === 'visible'),
    allFocused: rows.every((r) => r.focus === true),
    tickErrorsMax: rows.reduce((m, r) => Math.max(m, typeof r.guardTickErrors === 'number' ? r.guardTickErrors : 0), 0),
    highSeverityDoctor: rows.filter((r) => r.doctorSeverity === 'high' || r.doctorSeverity === 'critical').length,
    rows: rows,
  };
}

async function windowBody(seconds) {
  return `
    const F = window.__fish;
    const P = window.__panel;
    if (!F || typeof F.perf !== 'function' || !P || typeof P.guard !== 'function') {
      throw new Error('__fish or __panel is missing; is the userscript running on app.lofi.town?');
    }
    const lt = { supported: typeof PerformanceObserver !== 'undefined', total: 0, over50: 0, maxMs: 0 };
    let obs = null;
    if (lt.supported) {
      try {
        obs = new PerformanceObserver((list) => {
          for (const e of list.getEntries()) {
            lt.total++;
            const ms = Math.round(e.duration);
            if (ms > 50) lt.over50++;
            if (ms > lt.maxMs) lt.maxMs = ms;
          }
        });
        obs.observe({ entryTypes: ['longtask'] });
      } catch (e) { lt.supported = false; }
    }
    const perfBefore = F.perf();
    const tickBefore = typeof P.tickPerf === 'function' ? P.tickPerf() : null;
    const guardBefore = P.guard();
    const startedAt = performance.now();
    const gaps = [];
    let last = 0;
    let frames = 0;
    let raf = 0;
    await new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        try { cancelAnimationFrame(raf); } catch (e) {}
        resolve();
      };
      const endAt = startedAt + ${Math.round(Number(seconds) * 1000)};
      const tick = (t) => {
        if (last) gaps.push(t - last);
        last = t;
        frames++;
        if (performance.now() < endAt) {
          raf = requestAnimationFrame(tick);
        } else {
          finish();
        }
      };
      raf = requestAnimationFrame(tick);
      setTimeout(finish, ${Math.round(Number(seconds) * 1000) + 3000});
    });
    if (obs) { try { obs.disconnect(); } catch (e) {} }
    const spanMs = gaps.reduce((s, v) => s + v, 0);
    const sorted = gaps.slice().sort((a, b) => a - b);
    const q = (p) => sorted.length ? +sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))].toFixed(1) : null;
    const rafSummary = {
      frames: frames,
      spanMs: Math.round(performance.now() - startedAt),
      fps: gaps.length ? +(1000 / (spanMs / gaps.length)).toFixed(1) : null,
      p50: q(0.5),
      p95: q(0.95),
      worst: sorted.length ? +sorted[sorted.length - 1].toFixed(1) : null,
      over16_7: gaps.filter((g) => g > 16.7).length,
      over33: gaps.filter((g) => g > 33).length,
      over50: gaps.filter((g) => g > 50).length,
      over100: gaps.filter((g) => g > 100).length,
      over120: gaps.filter((g) => g > 120).length,
    };
    const snap = await (async () => { ${SNAP_BODY} })();
    const parsed = JSON.parse(snap);
    parsed.raf = rafSummary;
    parsed.longtasks = lt;
    parsed.before = { perf: perfBefore, tickPerf: tickBefore, guard: guardBefore };
    return JSON.stringify(parsed);
  `;
}

async function runWindow(client, context, seconds) {
  return evalJson(client, context, await windowBody(seconds));
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) { console.log(usage()); return; }
  if (args.mode === 'fixed' && !args.state) args.state = 'pause,drawer';
  const wsUrl = resolveWs(args.url);
  const client = new BidiClient(wsUrl);
  console.log('[firefox-audit] connecting ' + wsUrl);
  await client.connect();

  let outPath = null;
  if (args.out) {
    outPath = path.resolve(args.out);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
  }
  /** @type {any} */
  const out = {
    harness: VERSION,
    devOnly: true,
    realSession: true,
    ws: wsUrl,
    at: new Date().toISOString(),
    requested: {
      mode: args.mode,
      state: args.state,
      seconds: args.seconds,
      windows: args.windows,
      viewport: args.viewport,
      soakMinutes: args.mode === 'soak' ? args.soakMinutes : null,
      sampleSeconds: args.mode === 'soak' ? args.sampleSeconds : null,
      warmupSeconds: args.mode === 'soak' ? args.warmupSeconds : null,
    },
    thresholdsNote: 'Judge against the pre-written gates in the audit report; this harness does not pass or fail a build.',
    states: [],
    soak: null,
    final: null,
  };
  function save() {
    out.updatedAt = new Date().toISOString();
    if (outPath) {
      fs.writeFileSync(outPath, JSON.stringify(out, null, 2) + '\n');
      console.log('[firefox-audit] saved ' + outPath);
    }
  }
  let sessionStarted = false;

  try {
    const session = await client.send('session.new', { capabilities: {} });
    sessionStarted = true;
    out.bidiSession = session && session.sessionId ? 'started' : 'active';
    console.log('[firefox-audit] BiDi session ready');
    const tree = await client.send('browsingContext.getTree', { maxDepth: 0 });
    const contexts = (tree && tree.contexts) || [];
    const app = contexts.find((c) => /app\.lofi\.town/i.test(c.url || '')) ||
      contexts.find((c) => c.url && !/^about:/i.test(c.url));
    if (!app) {
      throw new Error('no app.lofi.town tab found; open the game in the signed-in Firefox profile');
    }
    const context = app.context;
    out.context = { id: context, url: app.url, userContext: app.userContext || null };
    console.log('[firefox-audit] tab ' + (app.url || '(no url)'));
    if (args.viewport) {
      await client.send('browsingContext.setViewport', {
        context,
        viewport: { width: args.viewport.width, height: args.viewport.height },
      });
      await wait(800);
    }
    out.base = await evalJson(client, context, SNAP_BODY);
    save();
    if (!out.base || !out.base.fish) {
      throw new Error('window.__fish is missing; open app.lofi.town with AutoFish running and signed in');
    }
    if (!out.base.panelMounted) throw new Error('window.__panel.mounted is false; the panel did not mount');
    console.log('[firefox-audit] version ' + out.base.version + ' viewport ' +
      out.base.viewport.w + 'x' + out.base.viewport.h + ' dpr ' + out.base.viewport.dpr +
      ' visibility ' + out.base.visibility + ' focus ' + out.base.focus);

    async function applyState(stateName) {
      const name = String(stateName == null ? '' : stateName).trim().toLowerCase();
      if (!name || name === 'running' || name === 'running-idle' || name === 'probe') return { action: 'none' };
      const action = await evalJson(client, context, `
        const P = window.__panel;
        const F = window.__fish;
        const name = ${JSON.stringify(name)};
        if (name === 'pause') {
          const st = F && F.status ? F.status() : null;
          if (st && st.running && P && typeof P.dispatch === 'function') {
            P.dispatch({ type: 'pause', at: Date.now(), reason: 'user' });
            return JSON.stringify({ action: 'pause', applied: true });
          }
          return JSON.stringify({ action: 'pause', applied: false, note: 'no run was running' });
        }
        if (name === 'resume') {
          const st = F && F.status ? F.status() : null;
          if (st && st.paused && P && typeof P.dispatch === 'function') {
            P.dispatch({ type: 'resume', at: Date.now() });
            return JSON.stringify({ action: 'resume', applied: true });
          }
          return JSON.stringify({ action: 'resume', applied: false, note: 'run was not paused' });
        }
        if (name === 'drawer') {
          if (P && typeof P.openTrophies === 'function') {
            P.openTrophies();
            return JSON.stringify({ action: 'drawer', applied: true });
          }
          return JSON.stringify({ action: 'drawer', applied: false, note: 'openTrophies is unavailable' });
        }
        throw new Error('unknown state "' + name + '"; use \"\", running-idle, pause, resume, or drawer');
      `);
      await wait(800);
      return action;
    }

    if (args.mode === 'soak') {
      if (args.warmupSeconds > 0) {
        console.log('[firefox-audit] soak warm-up ' + args.warmupSeconds + ' s');
        await wait(args.warmupSeconds * 1000);
      }
      const totalSamples = Math.max(1, Math.ceil((args.soakMinutes * 60) / args.sampleSeconds));
      /** @type {any} */
      const soak = { name: 'soak', kind: 'soak', warmupSeconds: args.warmupSeconds, sampleSeconds: args.sampleSeconds, samples: [] };
      out.soak = soak;
      for (let i = 0; i < totalSamples; i++) {
        const s = await runWindow(client, context, args.sampleSeconds);
        soak.samples.push(s);
        console.log('[firefox-audit] soak ' + (i + 1) + '/' + totalSamples + ' fps ' + s.raf.fps +
          ' p95 ' + s.raf.p95 + ' worst ' + s.raf.worst + ' visibility ' + s.visibility + ' focus ' + s.focus);
        soak.summary = summarize(soak.samples);
        save();
      }
      out.soakSummary = soak.summary;
    } else {
      const states = args.state.split(',').map((s) => s.trim());
      for (const state of states) {
        const action = await applyState(state);
        /** @type {any} */
        const st = {
          name: state || 'running-idle',
          kind: args.mode === 'fixed' ? 'fixed' : 'probe',
          state: state,
          action: action,
          setupAt: new Date().toISOString(),
          baseline: await evalJson(client, context, SNAP_BODY),
          samples: [],
        };
        out.states.push(st);
        save();
        for (let i = 0; i < args.windows; i++) {
          const s = await runWindow(client, context, args.seconds);
          st.samples.push(s);
          console.log('[firefox-audit] ' + st.name + ' window ' + (i + 1) + '/' + args.windows +
            ' fps ' + s.raf.fps + ' p50 ' + s.raf.p50 + ' p95 ' + s.raf.p95 + ' worst ' + s.raf.worst +
            ' visibility ' + s.visibility + ' focus ' + s.focus);
          st.summary = summarize(st.samples);
          save();
        }
      }
    }
    out.final = await evalJson(client, context, SNAP_BODY);
    out.stoppedAt = new Date().toISOString();
    save();
    const summary = args.mode === 'soak' ? out.soakSummary : out.states.map((s) => ({
      name: s.name, windows: s.summary.windows, fpsMedian: s.summary.fpsMedian,
      p50Median: s.summary.p50Median, p95Median: s.summary.p95Median,
      worstMax: s.summary.worstMax, tickErrorsMax: s.summary.tickErrorsMax,
      highSeverityDoctor: s.summary.highSeverityDoctor,
    }));
    console.log('[firefox-audit] done: ' + JSON.stringify(summary));
    if (!outPath) console.log(JSON.stringify(out, null, 2));
  } finally {
    if (sessionStarted) {
      try {
        await client.send('session.end', {});
      } catch (e) {
        console.log('[firefox-audit] session.end failed: ' + (e && e.message || e));
      }
    }
    client.close();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('[firefox-audit] failed: ' + (err && err.stack || err));
    process.exitCode = 1;
  });
}

module.exports = { VERSION, parseArgs, resolveWs, summarize, summarizeSample, windowBody };
