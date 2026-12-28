'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..');
const panelSrc = fs.readFileSync(path.join(ROOT, 'panel.js'), 'utf8');

function findChrome() {
  const candidates = [];
  if (process.env.CHROME_PATH) candidates.push(process.env.CHROME_PATH);
  if (process.env.LOCALAPPDATA) candidates.push(path.join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe'));
  if (process.env.PROGRAMFILES) candidates.push(path.join(process.env.PROGRAMFILES, 'Google', 'Chrome', 'Application', 'chrome.exe'));
  if (process.env['PROGRAMFILES(X86)']) {
    candidates.push(path.join(process.env['PROGRAMFILES(X86)'], 'Google', 'Chrome', 'Application', 'chrome.exe'));
    candidates.push(path.join(process.env['PROGRAMFILES(X86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
  }
  candidates.push('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
  candidates.push('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe');
  candidates.push('/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser');
  return candidates.find((file) => file && fs.existsSync(file)) || null;
}

function extractedCss() {
  const start = panelSrc.indexOf('var CSS = [');
  const end = panelSrc.indexOf("].join('\\n');", start);
  if (start < 0 || end < 0) throw new Error('Cannot find the panel CSS array');
  const array = panelSrc.slice(start + 'var CSS = '.length, end + 1);
  return vm.runInNewContext('(' + array + ').join("\\n")');
}

function extractedSizing() {
  const start = panelSrc.indexOf('function trophyCardFit(');
  const end = panelSrc.indexOf('function clearTrophyLbIdle(', start);
  if (start < 0 || end < 0) throw new Error('Cannot find the trophy sizing functions');
  return 'var TROPHY_CARD_REF_W = 372; var TROPHY_CARD_REF_H = 465; var trophyFit = null;\n' + panelSrc.slice(start, end);
}

function fixtureHtml() {
  const css = JSON.stringify(extractedCss());
  const sizing = extractedSizing();
  return `<!doctype html><html><head><meta charset="utf-8"><style>html,body,#host{width:100%;height:100%;margin:0;overflow:hidden}</style></head><body><div id="host"></div><script>
${sizing}
const host = document.getElementById('host');
const root = host.attachShadow({ mode: 'open' });
const style = document.createElement('style');
style.textContent = ${css};
root.appendChild(style);
const lightbox = document.createElement('div'); lightbox.className = 'trophy-lightbox';
const shell = document.createElement('div'); shell.className = 'trophy-lb-shell';
const row = document.createElement('div'); row.className = 'trophy-lb-row';
const prev = document.createElement('button'); prev.className = 'trophy-lb-nav'; prev.type = 'button'; prev.textContent = '‹';
const next = document.createElement('button'); next.className = 'trophy-lb-nav'; next.type = 'button'; next.textContent = '›';
const stage = document.createElement('div'); stage.className = 'trophy-lb-stage';
const shot = document.createElement('div'); shot.className = 'trophy-lb-shot';
const fig = document.createElement('div'); fig.className = 'trophy-lb-figure';
shot.appendChild(fig); stage.appendChild(shot);
row.appendChild(prev); row.appendChild(stage); row.appendChild(next);
const dock = document.createElement('div'); dock.className = 'trophy-lb-dock';
const meta = document.createElement('span'); meta.className = 'trophy-lb-meta'; meta.textContent = 'Trophy 1 of 1';
dock.appendChild(meta);
for (const [cls, label] of [['trophy-lb-keep', 'Keep'], ['trophy-lb-download', 'Download'], ['trophy-lb-close', 'Close']]) {
  const button = document.createElement('button'); button.type = 'button'; button.className = cls; button.textContent = label;
  dock.appendChild(button);
}
const hint = document.createElement('div'); hint.className = 'trophy-lb-hint'; hint.textContent = '← → browse · Keep saves · Esc closes';
shell.appendChild(row); shell.appendChild(dock); shell.appendChild(hint);
lightbox.appendChild(shell); root.appendChild(lightbox);
function size(nw, nh) {
  sizeTrophyShot(fig, { naturalWidth: nw, naturalHeight: nh, complete: true }, stage, {});
}
size(372, 465);
const box = (el) => { const r = el.getBoundingClientRect(); return { top:r.top, bottom:r.bottom, left:r.left, right:r.right, w:r.width, h:r.height, centerY:r.top+r.height/2 }; };
window.__size = size;
window.__measure = () => ({
  viewport: { w: innerWidth, h: innerHeight },
  shell: box(shell), stage: box(stage), fig: box(fig), dock: box(dock), hint: box(hint),
  hintDisplay: getComputedStyle(hint).display
});
</script></body></html>`;
}

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

async function readDevToolsPort(file, timeoutMs, diag) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const port = Number(fs.readFileSync(file, 'utf8').split(/\r?\n/)[0]);
      if (port > 0) return port;
    } catch (e) {
      if (diag) diag.lastError = e.code || e.message;
      if (e.code !== 'EBUSY' && e.code !== 'ENOENT') throw e;
    }
    if (diag) diag.childExit = diag.child && diag.child.exitCode != null ? diag.child.exitCode : null;
    await sleep(25);
  }
  const detail = diag
    ? ` (childExit=${diag.childExit == null ? 'running' : diag.childExit}, lastReadError=${diag.lastError || 'none'}, stderrTail=${JSON.stringify(diag.stderrTail || '')})`
    : '';
  throw new Error('Chrome did not publish a readable debugging port' + detail);
}

function chromeArgs(userData) {
  return [
    '--headless=new', '--disable-gpu', '--disable-dev-shm-usage', '--no-sandbox',
    '--no-first-run', '--no-default-browser-check',
    '--remote-allow-origins=*', '--remote-debugging-port=0', '--user-data-dir=' + userData,
    'about:blank'
  ];
}

async function waitForExit(child, timeoutMs) {
  if (!child || child.exitCode != null || child.signalCode != null) return;
  await new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, timeoutMs);
    child.once('exit', finish);
    child.once('close', finish);
  });
}

async function launchChrome(chromeExe, userData) {
  const diag = { child: null, stderrTail: '', lastError: null, childExit: null };
  const child = spawn(chromeExe, chromeArgs(userData), { stdio: ['ignore', 'pipe', 'pipe'] });
  diag.child = child;
  // Keep only the tail: on a launch failure the stderr tail is the diagnosis
  // (run 48926169462 failed with Chrome's own output discarded).
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => { diag.stderrTail = (diag.stderrTail + chunk).slice(-2000); });
  child.on('error', (e) => { diag.stderrTail = (diag.stderrTail + '\nspawn error: ' + e.message).slice(-2000); });
  try {
    const portFile = path.join(userData, 'DevToolsActivePort');
    const port = await readDevToolsPort(portFile, 30000, diag);
    return { child, diag, port };
  } catch (e) {
    try { child.kill(); } catch (err) {}
    await waitForExit(child, 5000);
    throw e;
  }
}

async function openTarget(port, url) {
  const response = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' });
  if (!response.ok) throw new Error('Chrome target failed: ' + response.status);
  const target = await response.json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  const pending = new Map();
  const events = new Map();
  let seq = 0;
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const entry = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) entry.reject(new Error(message.error.message));
      else entry.resolve(message.result);
      return;
    }
    if (message.method && events.has(message.method)) {
      const list = events.get(message.method);
      events.delete(message.method);
      for (const resolve of list) resolve(message.params);
    }
  };
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const waitEvent = (method) => new Promise((resolve) => {
    const list = events.get(method) || [];
    list.push(resolve);
    events.set(method, list);
  });
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || 'Page evaluation failed');
    return result.result.value;
  };
  await send('Page.enable');
  await send('Runtime.enable');
  const loaded = waitEvent('Page.loadEventFired');
  await send('Page.navigate', { url });
  await loaded;
  const ready = async () => {
    for (let i = 0; i < 100; i++) {
      if (await evaluate('document.readyState') === 'complete' && await evaluate('typeof window.__measure === "function"')) return;
      await sleep(25);
    }
    throw new Error('Fixture did not become ready');
  };
  await ready();
  return { ws, send, evaluate, close: () => { try { ws.close(); } catch (e) {} } };
}

const chrome = findChrome();

test('real Chrome layout: the stage and meta dock are centred; the card stays near centre', { skip: chrome ? false : 'Chrome or Edge not found', timeout: 90000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'af-trophy-layout-'));
  const htmlFile = path.join(dir, 'layout.html');
  fs.writeFileSync(htmlFile, fixtureHtml());
  // One launch retry: the 2026-12-12 push run failed once with
  // "Chrome did not publish a readable debugging port" while every other
  // test passed, and the rerun was fully green (run 48926169462). A second
  // attempt absorbs a slow or wedged runner start; real breakage still
  // fails twice and reports the captured Chrome stderr tail. Each attempt
  // uses a fresh profile dir and waits for the failed child to exit, so
  // a wedged first Chrome cannot hold the port or the profile lock.
  let launched = null;
  let lastError = null;
  for (let attempt = 0; attempt < 2 && !launched; attempt++) {
    const userData = path.join(dir, 'chrome-' + attempt);
    fs.mkdirSync(userData, { recursive: true });
    try {
      launched = await launchChrome(chrome, userData);
    } catch (e) {
      lastError = e;
      await sleep(250);
    }
  }
  if (!launched) throw lastError;
  const child = launched.child;
  const target = { ws: null, send: null, evaluate: null, close: null };
  t.after(async () => {
    try { if (target.close) target.close(); } catch (e) {}
    try { child.kill(); } catch (e) {}
    await sleep(100);
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}
  });
  const port = launched.port;
  assert.ok(port > 0, 'Chrome published its debugging port');
  Object.assign(target, await openTarget(port, pathToFileURL(htmlFile).href));
  const setViewport = async (height) => {
    await target.send('Emulation.setDeviceMetricsOverride', { width: 1280, height, deviceScaleFactor: 1, mobile: false });
    await sleep(80);
  };

  await setViewport(768);
  await target.evaluate('window.__size(372, 465)');
  const tall = await target.evaluate('window.__measure()');
  const tallShellCentre = tall.shell.top + tall.shell.h / 2;
  const tallGroupCentre = (tall.stage.top + tall.dock.bottom) / 2;
  assert.ok(Math.abs(tallGroupCentre - tallShellCentre) <= 1,
    `the stage+dock group is centred in the shell (${tallGroupCentre.toFixed(1)} vs ${tallShellCentre.toFixed(1)})`);
  const tallCardOffset = (tall.fig.top + tall.fig.h / 2) - tallShellCentre;
  assert.ok(Math.abs(tallCardOffset) <= 32, `the card stays near the shell centre (${tallCardOffset.toFixed(1)}px)`);
  assert.ok(Math.abs((tall.fig.top - tall.stage.top) - (tall.stage.bottom - tall.fig.bottom)) <= 1,
    'the card keeps equal top and bottom margins in the stage');
  assert.ok(Math.abs(tall.fig.h - 465) <= 1, `the card uses the 465px reference height (${tall.fig.h.toFixed(1)}px)`);
  assert.ok(tall.stage.bottom + 15.5 <= tall.dock.top, 'the dock keeps a 16px gap below the stage');
  assert.ok(tall.dock.top >= tall.fig.bottom + 15.5, 'the dock does not overlap the figure');
  assert.notEqual(tall.hintDisplay, 'none', 'the hint is visible at 768px');
  assert.ok(tall.hint.bottom <= tall.stage.top, 'the hint stays above the stage');
  assert.ok(Math.abs((tall.stage.w / tall.stage.h) - 0.8) < 0.01, 'the stage stays 4:5');

  // Contract change 2026-12-28 (AC-01): the viewer restores the 465px reference, so small
  // captures enlarge to 465px high with their aspect instead of keeping native size.
  await target.evaluate('window.__size(176, 230)');
  const small = await target.evaluate('window.__measure()');
  assert.equal(Math.round(small.fig.w), 356, 'a small 176x230 capture scales to the 465px reference width');
  assert.equal(Math.round(small.fig.h), 465, 'a small 176x230 capture scales to the 465px reference height');

  await target.evaluate('window.__size(203, 254)');
  const secret = await target.evaluate('window.__measure()');
  assert.equal(Math.round(secret.fig.w), 372, 'a 203x254 Secret capture scales to the 465px reference width');
  assert.equal(Math.round(secret.fig.h), 465, 'a 203x254 Secret capture scales to the 465px reference height');

  await target.evaluate('window.__size(258, 322)');
  const mermaid = await target.evaluate('window.__measure()');
  assert.equal(Math.round(mermaid.fig.w), 373, 'a 258x322 Mermaid? capture scales to the 465px reference width');
  assert.equal(Math.round(mermaid.fig.h), 465, 'a 258x322 Mermaid? capture scales to the 465px reference height');

  await target.evaluate('window.__size(372, 465)');
  await setViewport(400);
  await target.evaluate('window.__size(372, 465)');
  const short = await target.evaluate('window.__measure()');
  const shortShellCentre = short.shell.top + short.shell.h / 2;
  const shortGroupCentre = (short.stage.top + short.dock.bottom) / 2;
  assert.ok(Math.abs(shortGroupCentre - shortShellCentre) <= 1,
    `the short viewport keeps the stage+dock group centred (${shortGroupCentre.toFixed(1)} vs ${shortShellCentre.toFixed(1)})`);
  const shortCardOffset = (short.fig.top + short.fig.h / 2) - shortShellCentre;
  assert.ok(Math.abs(shortCardOffset) <= 32, `the short viewport keeps the card near centre (${shortCardOffset.toFixed(1)}px)`);
  assert.ok(short.fig.h <= 296.5, `the short stage scales the card down (${short.fig.h.toFixed(1)}px)`);
  assert.ok(short.fig.h >= 290, 'the short card still fills the stage height');
  assert.ok(short.stage.bottom + 15.5 <= short.dock.top, 'the dock keeps a gap below the stage at 400px');
  assert.ok(short.dock.top >= short.fig.bottom + 15.5, 'the dock does not overlap the figure at 400px');
  assert.equal(short.hintDisplay, 'none', 'the hint is hidden at a short height');

  await setViewport(768);
  await target.evaluate('window.__size(372, 465)');
  const resized = await target.evaluate('window.__measure()');
  const resizedShellCentre = resized.shell.top + resized.shell.h / 2;
  assert.ok(Math.abs(((resized.stage.top + resized.dock.bottom) / 2) - resizedShellCentre) <= 1,
    'resize back to 768px keeps the group centred');
  assert.ok(Math.abs(resized.fig.h - 465) <= 1, 'resize back to 768px restores the 465px card');
});
