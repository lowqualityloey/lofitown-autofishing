// ==UserScript==
// @name         lofi.town AutoFish
// @namespace    lofitown-autofishing
// @version      3.9.108
// @description  Casts, reels and presses the dial on lofi.town. Panel included; no server, no bookmarklet.
// @downloadURL  https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/latest/download/autofish.user.js
// @updateURL    https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/latest/download/autofish.user.js
// @match        https://app.lofi.town/*
// @run-at       document-idle
// @grant        none
// @noframes
// ==/UserScript==

(function () {
'use strict';
if (window.__autofishInstalled) return;
window.__autofishInstalled = true;

// @ts-check
/* src/detector-health.js — pure phase-aware detector health and dial-palette analysis.
 *
 * Observation only: this module never changes a threshold, a scan interval or a recovery gate,
 * never reads storage and never calls the network. The core owns the counters; the panel owns the
 * phase/opportunity facts it passes in. UMD: browser global AutoFishDetectorHealth.
 */
/**
 * @param {any} root
 * @param {() => Record<string, any>} factory
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AutoFishDetectorHealth = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const BLIND_MS = 45000;
  const BLIND_REPAIR_MS = 180000;
  const WARMUP_MS = BLIND_MS;

  // The dial's own reference palette. These are intentionally local to diagnostics: F.tune() and
  // the detector thresholds remain the only source of truth for what the bot actually presses.
  const PALETTE = {
    base: [142, 138, 111],
    wedge: [182, 188, 132],
    pin: [229, 118, 83],
    rim: [205, 205, 205],
  };
  const CLASSIFY_D2 = 1100;
  const DRIFT_RGB = 24;
  const MIN_SAMPLES = 12;
  const MIN_CHANNEL_SHARE = 0.04;

  /** @param {any} n */
  function finite(n) {
    return typeof n === 'number' && isFinite(n) ? n : null;
  }

  /** @param {any} n */
  function age(n) {
    const v = finite(n);
    return v != null && v >= 0 ? v : null;
  }

  /** @param {number[]} a @param {number[]} b */
  function d2(a, b) {
    const dr = a[0] - b[0], dg = a[1] - b[1], db = a[2] - b[2];
    return dr * dr + dg * dg + db * db;
  }

  /** @param {number[]} c */
  function luma(c) {
    return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  }

  /** The rendered rim is a warmly neutral stone, not a saturated colour. */
  /** @param {number[]} c */
  function isRim(c) {
    const mx = Math.max(c[0], c[1], c[2]);
    const mn = Math.min(c[0], c[1], c[2]);
    const y = luma(c);
    return mx - mn <= 22 && y >= 158 && y <= 246;
  }

  /** @param {number[]} c */
  function isPin(c) {
    return c[0] >= 185 && c[0] - c[1] >= 55 && c[1] - c[2] >= 10;
  }

  /** @param {number[]} c @returns {'base' | 'wedge' | 'pin' | 'rim' | null} */
  function classify(c) {
    if (isPin(c)) return 'pin';
    const bw = d2(c, PALETTE.wedge);
    const bb = d2(c, PALETTE.base);
    if (bw <= CLASSIFY_D2 && bw < bb) return 'wedge';
    if (bb <= CLASSIFY_D2) return 'base';
    if (isRim(c)) return 'rim';
    return null;
  }

  /**
   * Read-only calibration verdict from the existing five-radius × 72-angle samples.
   * @param {any} samples
   * @param {any} [previous]
   */
  function paletteReport(samples, previous) {
    const list = Array.isArray(samples) ? samples : [];
    /** @type {Record<string, { n: number, r: number, g: number, b: number }>} */
    const sums = {
      base: { n: 0, r: 0, g: 0, b: 0 },
      wedge: { n: 0, r: 0, g: 0, b: 0 },
      pin: { n: 0, r: 0, g: 0, b: 0 },
      rim: { n: 0, r: 0, g: 0, b: 0 },
    };
    let total = 0;
    let classified = 0;
    let unclassified = 0;
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (s && s.a != null && Number(s.a) <= 60) continue;
      const rgb = s && (s.rgb || s.color);
      if (!rgb || typeof rgb.length !== 'number' || rgb.length < 3) continue;
      const c = [Number(rgb[0]), Number(rgb[1]), Number(rgb[2])];
      if (!c.every(function (v) { return isFinite(v); })) continue;
      total++;
      const kind = classify(c);
      if (!kind) { unclassified++; continue; }
      classified++;
      const sum = sums[kind];
      sum.n++;
      sum.r += c[0];
      sum.g += c[1];
      sum.b += c[2];
    }

    /** @param {string} kind */
    function channel(kind) {
      const s = sums[kind];
      return {
        n: s.n,
        share: total ? +(s.n / total).toFixed(3) : 0,
        rgb: s.n ? [Math.round(s.r / s.n), Math.round(s.g / s.n), Math.round(s.b / s.n)] : null,
      };
    }

    const palette = {
      base: channel('base'),
      wedge: channel('wedge'),
      pin: channel('pin'),
      rim: channel('rim'),
    };
    const previousPalette = previous && previous.palette && typeof previous.palette === 'object'
      ? previous.palette : null;
    // Compare every palette channel that has at least two current samples. The pin is small, so
    // one stray pixel is not allowed to call a drift; rim/base/wedge naturally clear that bar.
    const driftOf = function (kind) {
      const prev = previousPalette && previousPalette[kind];
      const cur = palette[kind];
      if (!prev || !prev.rgb || !cur || !cur.rgb || cur.n < 2) return null;
      return Math.round(Math.sqrt(d2(cur.rgb, prev.rgb)));
    };
    const drift = {
      wedge: driftOf('wedge'),
      base: driftOf('base'),
      rim: driftOf('rim'),
      pin: driftOf('pin'),
    };
    let status = 'ok';
    let advice = 'palette matches the reference dial; no retune needed';
    if (!total) {
      status = 'no-dial';
      advice = 'no dial pixels were found; keep the dial in view and run calibration again';
    } else if (total < MIN_SAMPLES) {
      status = 'unreadable';
      advice = 'too few dial pixels were readable; check the readback path and try again';
    } else if (!classified || !palette.base.n || !palette.wedge.n || !palette.rim.n) {
      status = 'unreadable';
      advice = 'the dial palette is not readable; check the canvas scale and readback path';
    } else if (!palette.pin.n) {
      status = 'weak';
      advice = 'the dial pin was not visible; center the dial and try again';
    } else if (palette.wedge.share < MIN_CHANNEL_SHARE || palette.base.share < MIN_CHANNEL_SHARE || palette.rim.share < MIN_CHANNEL_SHARE) {
      status = 'weak';
      advice = 'the dial palette is only partly visible; center the dial and try again';
    } else if (drift.wedge != null && drift.wedge > DRIFT_RGB ||
      drift.base != null && drift.base > DRIFT_RGB ||
      drift.rim != null && drift.rim > DRIFT_RGB ||
      drift.pin != null && drift.pin > DRIFT_RGB) {
      status = 'drift';
      advice = 'the dial palette moved from the baseline for this run; check the theme, scale or readback path';
    } else if (!previousPalette) {
      advice = 'baseline recorded; later calibrations in this run will compare against it';
    }
    return {
      status: status,
      advice: advice,
      // A baseline exists only after a readable palette was actually recorded; an empty or
      // unreadable first attempt did not become one.
      baseline: !previous && status === 'ok',
      samples: total,
      classified: classified,
      unclassified: unclassified,
      palette: palette,
      drift: drift,
      thresholds: {
        blindMs: BLIND_MS,
        blindRepairMs: BLIND_REPAIR_MS,
        driftRgb: DRIFT_RGB,
        minSamples: MIN_SAMPLES,
        minChannelShare: MIN_CHANNEL_SHARE,
      },
    };
  }

  /** @param {any} facts */
  function health(facts) {
    const f = facts && typeof facts === 'object' ? facts : {};
    const prompt = f.prompt && typeof f.prompt === 'object' ? f.prompt : {};
    const dial = f.dial && typeof f.dial === 'object' ? f.dial : {};
    const card = f.card && typeof f.card === 'object' ? f.card : {};
    const readback = f.readback && typeof f.readback === 'object' ? f.readback : {};
    const uiReadback = readback.ui && typeof readback.ui === 'object' ? readback.ui : {};
    const snapReadback = readback.snapshot && typeof readback.snapshot === 'object' ? readback.snapshot : {};
    const doctor = f.doctor && typeof f.doctor === 'object' ? f.doctor : {};
    const calibration = f.calibration && typeof f.calibration === 'object' ? f.calibration : null;
    const viewScale = finite(f.viewScale);

    const sincePrompt = age(f.sincePromptMs);
    const sinceDial = age(f.sinceDialMs);
    const runAge = age(f.runAgeMs);
    const pauseMs = Math.max(0, finite(f.pauseMs) || 0);
    // A stale stamp from before this run must not outlive the run age, and a paused run gets its
    // pause credit back. This is the same clamp the session's blindSilence() applies.
    const clampAge = function (v) {
      if (v == null) return null;
      const capped = runAge != null ? Math.min(v, runAge) : v;
      return Math.max(0, capped - pauseMs);
    };
    const ages = [];
    if (sincePrompt != null) ages.push(sincePrompt);
    if (sinceDial != null) ages.push(sinceDial);
    const rawSilence = ages.length ? Math.min.apply(null, ages) : runAge;
    const silenceMs = clampAge(rawSilence);
    const promptAge = clampAge(sincePrompt);
    const dialAge = clampAge(sinceDial);
    const phase = typeof f.phase === 'string' ? f.phase : null;
    const retryPause = phase === 'paused' && (f.pauseReason === 'no-catch' || f.pauseReason === 'cast-stall');
    // The panel's phase is authoritative for a session; a core flag can lag a pause by one tick.
    const coreRunning = (phase == null || phase === 'running') && !!f.running && !f.paused;
    const active = !f.stalled && f.visible !== false && (coreRunning || retryPause);
    /** @type {string | null} */
    let hold = null;
    if (f.hidden) hold = 'hidden';
    else if (f.stalled) hold = 'stalled';
    else if (f.needsSeat) hold = 'seat';
    else if (f.giftBlocked) hold = 'gift-blocked';
    else if (f.giftOpen) hold = 'gift';
    else if (f.typing) hold = 'typing';
    else if (f.profileOpen) hold = 'profile-open';
    else if (f.traveling) hold = 'traveling';
    else if (!active) hold = phase === 'paused' ? (f.pauseReason || 'paused')
      : (f.paused ? (f.pauseReason || 'paused') : 'idle');

    const findings = [];
    /** @param {string} channel @param {'low'|'medium'|'high'} severity @param {string} code @param {string} action @param {any} evidence */
    function finding(channel, severity, code, action, evidence) {
      findings.push({ channel: channel, severity: severity, code: code, action: action, evidence: evidence });
    }

    const readbackPermanent = !!(uiReadback.permanent || snapReadback.permanent);
    // A recovered transient failure is history, not a current finding. Only the path actually
    // serving the read now (or a permanent failure) is degraded; the fail counts stay in JSON.
    const readbackFallback = !!(uiReadback.path === 'canvas2d' || snapReadback.path === 'canvas2d');
    const readbackKnown = !!(f.readback && typeof f.readback === 'object');
    const readbackUnavailable = readbackKnown &&
      (!uiReadback.path || uiReadback.path === 'none') &&
      (!snapReadback.path || snapReadback.path === 'none');
    if (readbackPermanent) {
      finding('readback', 'high', 'readback-permanent', 'reload the game tab or check the canvas/readback path',
        { ui: uiReadback.reason || null, snapshot: snapReadback.reason || null });
    } else if (readbackUnavailable) {
      finding('readback', 'medium', 'readback-unavailable', 'no canvas readback is available; check the game canvas',
        { ui: uiReadback.path || null, snapshot: snapReadback.path || null });
    } else if (readbackFallback) {
      finding('readback', 'medium', 'readback-fallback', 'check the canvas/readback path if catches stop',
        { ui: uiReadback.path || null, snapshot: snapReadback.path || null });
    }
    if (f.resultMissing) {
      finding('card', 'high', 'result-missing', 'wait for the result card; the session already holds/repairs this',
        { why: card.lastParseWhy || null });
    }

    if (hold) {
      // A deliberate hold is not detector blindness. Keep real readback/result evidence above, but
      // do not turn a paused or blocked phase into a prompt/dial/card failure.
    } else {
      // Recovered branches must become healthy again: compare each failure with its own sample
      // denominator, or use the card's current streak, instead of treating an old count as today's.
      const confirmed = finite(prompt.confirmed) || 0;
      const glyphRefused = finite(prompt.glyphRefused) || 0;
      if (glyphRefused >= 3 && glyphRefused / Math.max(confirmed + glyphRefused, 1) >= 0.5) {
        finding('prompt', 'medium', 'prompt-glyph-refused', 'check the prompt glyph/theme; the prompt was seen but refused',
          { refused: glyphRefused, confirmed: confirmed, lastPath: prompt.lastPath || null });
      }
      const tagBlocked = finite(prompt.tagBlocked) || 0;
      if (tagBlocked >= 3 && tagBlocked / Math.max(confirmed + tagBlocked, 1) >= 0.5) {
        finding('prompt', 'medium', 'prompt-tag-blocked', 'check the prompt tag/theme; the prompt was seen but blocked',
          { blocked: tagBlocked, confirmed: confirmed, lastPath: prompt.lastPath || null });
      }
      const dialInvalid = finite(dial.invalid) || 0;
      if (dialInvalid >= 3 && (finite(dial.samples) || 0) >= 6 && dialInvalid / dial.samples >= 0.5) {
        finding('dial', 'medium', 'dial-invalid', 'center the dial and check the readback path',
          { invalid: dialInvalid, samples: dial.samples, lastReason: dial.lastInvalid || null });
      }
      const anywhereFails = finite(dial.anywhereFails) || 0;
      const anywhereTries = Math.max(finite(dial.anywhereTries) || 0, anywhereFails);
      if (anywhereFails >= 3 && anywhereFails / anywhereTries >= 0.5) {
        finding('dial', 'medium', 'dial-recovery-failed',
          'the dial was not found at this view size; recalibrate or reset the game view',
          { fails: anywhereFails, tries: anywhereTries, lastR: finite(dial.lastR), viewScale: viewScale });
      }
      const parseStreak = finite(card.parseFailStreak) || 0;
      if (parseStreak >= 2) {
        finding('card', 'medium', 'card-parse-failed', 'the card was found but its text was not readable',
          { fails: card.parseFails || 0, streak: parseStreak, lastWhy: card.lastParseWhy || null });
      }
    }

    if (calibration && !hold) {
      if (calibration.status === 'drift') {
        finding('readback', 'medium', 'calibration-drift', 'compare the dial palette against the baseline; do not auto-retune',
          { drift: calibration.drift || null });
      } else if (calibration.status === 'weak') {
        finding('readback', 'low', 'calibration-weak', 'center the dial and run an explicit calibration again', null);
      }
    }

    const permanentFinding = findings.some(function (x) { return x.code === 'readback-permanent' || x.code === 'result-missing'; });
    const readbackFinding = findings.some(function (x) { return x.channel === 'readback'; });
    const channelFinding = findings.some(function (x) { return x.channel === 'prompt' || x.channel === 'dial' || x.channel === 'card'; });
    const doctorFinding = (doctor.severity === 'high' || doctor.severity === 'warn') &&
      ['detector-blind', 'warming', 'waiting-bite', 'fishing', 'idle', 'paused'].indexOf(String(doctor.verdict || '')) < 0;
    const running = active && !hold;
    const fresh = runAge != null && runAge < WARMUP_MS;
    // A doctor that still says blind on a run younger than its own 45 s boundary is stale; the
    // run-age clamp is the source of truth here, and the doctor's own branch was taught the same.
    const doctorBlind = doctor.verdict === 'detector-blind' && (runAge == null || runAge >= BLIND_MS);
    // doctor() owns the boundary: its waiting-bite branch runs through 45,000 ms and flips at
    // 45,001. Do not turn the exact boundary into a half-second-early blind verdict here.
    const noSignalAtBoundary = running && runAge != null && runAge >= BLIND_MS &&
      sincePrompt == null && sinceDial == null;
    const blind = running && (doctorBlind || noSignalAtBoundary || (silenceMs != null && silenceMs > BLIND_MS));
    const warm = running && !blind && (doctor.verdict === 'warming' || (fresh && sincePrompt == null && sinceDial == null));

    let state = 'healthy';
    let reason = 'signals-current';
    let severity = 'ok';
    let action = 'no action needed';
    if (hold) {
      state = 'held';
      reason = hold;
      severity = 'ok';
      action = 'no detector action while held';
    } else if (permanentFinding) {
      state = 'degraded';
      reason = findings.some(function (x) { return x.code === 'result-missing'; }) ? 'result-missing' : 'readback-permanent';
      severity = 'high';
      action = 'check the named evidence; the session already holds or repairs this';
    } else if (calibration && calibration.status === 'drift') {
      state = 'miscalibrated';
      reason = 'calibration-drift';
      severity = 'medium';
      action = 'review the explicit calibration before trusting a press';
    } else if (readbackFinding || channelFinding || doctorFinding || (calibration && calibration.status === 'weak')) {
      state = 'degraded';
      reason = (findings[0] && findings[0].code) || (doctorFinding ? String(doctor.verdict || 'doctor-warning') : 'calibration-weak');
      severity = findings.some(function (x) { return x.severity === 'medium'; }) || doctorFinding ? 'medium' : 'low';
      action = (findings[0] && findings[0].action) || doctor.action || 'check the named channel';
    } else if (warm) {
      state = 'warming';
      reason = 'warming';
      severity = 'ok';
      action = 'wait for the first prompt or dial';
    } else if (blind) {
      state = 'blind';
      reason = silenceMs != null && silenceMs >= BLIND_REPAIR_MS ? 'detector-blind-repair' : 'detector-blind';
      severity = 'high';
      action = 'the existing 45 s/3 min repair owns this; do not change a threshold here';
    } else if (doctor.verdict === 'waiting-bite' || (!doctor.verdict && dialAge != null && promptAge != null && dialAge > promptAge)) {
      state = 'waiting';
      reason = 'waiting-bite';
      severity = 'ok';
      action = 'wait for the bite';
    } else {
      state = 'healthy';
      reason = 'signals-current';
    }

    /** @param {boolean} seen @param {boolean} bad */
    function channelState(seen, bad) {
      if (bad) return 'degraded';
      if (hold) return 'held';
      return seen ? 'ok' : 'unknown';
    }
    const promptBad = findings.some(function (x) { return x.channel === 'prompt'; });
    const dialBad = findings.some(function (x) { return x.channel === 'dial'; });
    const cardBad = findings.some(function (x) { return x.channel === 'card'; });
    const codeFor = function (channel) {
      const hit = findings.find(function (x) { return x.channel === channel; });
      return hit ? hit.code : null;
    };
    // A cumulative sighting is not a current channel: after the 45 s boundary the line must not
    // say `blind · prompt ok`. The counters stay in the report; the category follows the last age.
    const promptRecent = promptAge != null && promptAge <= BLIND_MS;
    const dialRecent = dialAge != null && dialAge <= BLIND_MS;
    const readbackState = readbackPermanent ? 'permanent'
      : readbackUnavailable ? 'unavailable'
        : readbackFallback ? 'degraded' : 'ok';
    const readbackCalls = finite(f.readback && f.readback.calls) || 0;
    const readbackGl = finite(f.readback && f.readback.gl) || 0;
    const readbackCanvas2d = finite(f.readback && f.readback.canvas2d) || 0;
    const readbackSnapshotGl = finite(f.readback && f.readback.snapshotGl) || 0;
    const readbackSnapshotCanvas2d = finite(f.readback && f.readback.snapshotCanvas2d) || 0;

    return {
      at: finite(f.at),
      state: state,
      reason: reason,
      severity: severity,
      action: action,
      active: !!active,
      held: !!hold,
      hold: hold,
      runAgeMs: runAge,
      silenceMs: silenceMs,
      pauseMs: pauseMs,
      phase: phase,
      viewScale: viewScale,
      findings: findings,
      channels: {
        prompt: {
          state: channelState(promptRecent, promptBad),
          reason: promptBad ? codeFor('prompt') : (prompt.lastPath || null),
          ageMs: promptAge,
          lastPath: prompt.lastPath || null,
          hits: finite(prompt.hits) || 0,
          confirmed: finite(prompt.confirmed) || 0,
          refused: finite(prompt.refused) || 0,
          glyphRefused: finite(prompt.glyphRefused) || 0,
          tagBlocked: finite(prompt.tagBlocked) || 0,
        },
        dial: {
          state: channelState(dialRecent, dialBad),
          reason: dialBad ? codeFor('dial') : (dial.lastInvalid || null),
          ageMs: dialAge,
          attempts: finite(dial.attempts) || 0,
          hits: finite(dial.hits) || 0,
          memoHits: finite(dial.memoHits) || 0,
          samples: finite(dial.samples) || 0,
          invalid: finite(dial.invalid) || 0,
          lastInvalid: dial.lastInvalid || null,
          anywhereTries: finite(dial.anywhereTries) || 0,
          anywhereFails: finite(dial.anywhereFails) || 0,
          lastR: finite(dial.lastR),
          lastAt: finite(dial.lastAt),
        },
        card: {
          // A cumulative hit means the card detector worked at some point, not that it is seeing
          // a card now. Only a pending card is a current `ok`; the historical counters stay below.
          state: channelState(!!card.pending, cardBad),
          reason: cardBad ? codeFor('card') : null,
          resultMissing: !!f.resultMissing,
          pending: !!card.pending,
          checks: finite(card.checks) || 0,
          gateHits: finite(card.gateHits) || 0,
          boxHits: finite(card.boxHits) || 0,
          shapeHits: finite(card.shapeHits) || 0,
          parseFails: finite(card.parseFails) || 0,
          parseFailStreak: finite(card.parseFailStreak) || 0,
          lastParseWhy: card.lastParseWhy || null,
          textFallbacks: finite(card.textFallbacks) || 0,
        },
        readback: {
          state: readbackState,
          reason: readbackPermanent ? 'readback-permanent'
            : readbackUnavailable ? 'readback-unavailable'
              : readbackFallback ? 'readback-fallback' : null,
          calls: readbackCalls,
          gl: readbackGl,
          canvas2d: readbackCanvas2d,
          fallbacks: readbackCanvas2d,
          snapshotGl: readbackSnapshotGl,
          snapshotCanvas2d: readbackSnapshotCanvas2d,
          snapshotFallbacks: readbackSnapshotCanvas2d,
          ui: { path: uiReadback.path || null, fails: finite(uiReadback.fails) || 0, recoveries: finite(uiReadback.recoveries) || 0, retryInMs: finite(uiReadback.retryInMs), permanent: !!uiReadback.permanent, reason: uiReadback.reason || null },
          snapshot: { path: snapReadback.path || null, fails: finite(snapReadback.fails) || 0, recoveries: finite(snapReadback.recoveries) || 0, retryInMs: finite(snapReadback.retryInMs), permanent: !!snapReadback.permanent, reason: snapReadback.reason || null },
        },
      },
      calibration: calibration,
    };
  }

  return {
    BLIND_MS: BLIND_MS,
    BLIND_REPAIR_MS: BLIND_REPAIR_MS,
    WARMUP_MS: WARMUP_MS,
    PALETTE: PALETTE,
    classify: classify,
    paletteReport: paletteReport,
    health: health,
  };
});

// @ts-check
/* src/diagnostics.js — pure bot health verdict, run summary statistics, and result-missing latch.
 * UMD: browser global AutoFishDiagnostics, CommonJS require('./src/diagnostics.js').
 */
/**
 * @param {any} root
 * @param {() => Record<string, any>} factory
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AutoFishDiagnostics = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /**
   * Diagnose why fishing is or is not happening from a status snapshot.
   * @param {Record<string, any>} [s]
   */
  function doctor(s) {
    const st = s || {};
    const o = (verdict, severity, action, evidence) =>
      ({ verdict, severity, action, evidence: evidence || {} });

    if (!st.running) return o('idle', 'ok', 'press Start', {});
    if (st.stalled || (st.lastTickAgoMs != null && st.lastTickAgoMs > 2000)) {
      return o('loop-stalled', 'high', 'reload the page: the loop stopped ticking',
        { lastTickAgoMs: st.lastTickAgoMs });
    }
    if (st.hidden) return o('page-hidden', 'warn', 'bring the tab to the front', {});
    if (st.resultMissing) return o('result-missing', 'high', 'reload the game tab: the game is waiting for a fishing result it never received', { resultMissing: true });
    if (st.giftBlocked) return o('gift-blocked', 'high', 'open the gift box and claim the Town Key; the bot will resume', { gift: st.giftStage || 'blocked', reason: st.giftReason || null });
    if (st.giftOpen) return o('gift-clearing', 'ok', 'clearing the gift box', { gift: st.giftStage || 'prompt' });
    if (st.paused) return o('paused', 'ok', 'press Resume', {});
    if (st.postRender === false) {
      return o('path-silent', 'high', 'detection is not on the render hook: rebuild or reinstall',
        { postRender: false });
    }
    // Which path served the quarter-scale read. 3.9.10 shipped a GL path that never engaged and
    // left no trace; this verdict is what would have said so in the first minute.
    const snap = st.snapshot || {};
    const snapN = (snap.gl || 0) + (snap.canvas2d || 0);
    if (snapN >= 50 && !(snap.gl > 0)) {
      return o('snapshot-fallback', 'high', 'the quarter-scale read fell back to getImageData: report it',
        { gl: snap.gl || 0, canvas2d: snap.canvas2d || 0 });
    }
    const rb = st.readback || {};
    if ((rb.canvas2d || 0) > 0 && (rb.allocMBPerSec || 0) > 1) {
      return o('readback-allocating', 'high', 'the readback is allocating: report it',
        { allocMBPerSec: rb.allocMBPerSec, canvas2d: rb.canvas2d });
    }
    const lt = st.longtasks || {};
    if ((lt.inLast10s || 0) >= 3 && (lt.maxMs || 0) >= 100) {
      return o('frame-stalls', 'warn', 'something is stalling the frame: read __fish.perf()',
        { inLast10s: lt.inLast10s, maxMs: lt.maxMs });
    }
    if ((st.worstFrameMs || 0) > 250) {
      return o('frame-stalls', 'warn', 'a frame took ' + Math.round(st.worstFrameMs) + ' ms',
        { worstFrameMs: st.worstFrameMs });
    }
    if (st.needsSeat) return o('not-seated', 'warn', 'sit on a chair by the water', {});
    if (st.profileOpen) return o('profile-open', 'warn', 'a player profile is open over the game: close it to resume', {});
    if (st.playerBlocked) return o('nearby-player', 'warn', 'a tap keeps landing where no dial follows: move spots or close the profile', { playerBlocked: true });
    if ((st.accepted || 0) + (st.rejected || 0) >= 20 &&
        st.acceptRate != null && st.acceptRate < 0.9) {
      return o('press-rejected', 'warn', 'presses are being rejected: read __fish.calibration()',
        { acceptRate: st.acceptRate, accepted: st.accepted, rejected: st.rejected });
    }
    // The 3.9.9 report was a wait of several turns. The bar is set well above one turn on purpose:
    // measured live 2026-11-02, a slow dial can legitimately hold through ~1.03 turns under the
    // 2500 ms ceiling, and flagging that marked a healthy session as broken for its whole duration.
    if ((st.holdPassesMax || 0) > 2.5) {
      return o('timing-held', 'warn', 'the first press waits longer than one rotation',
        { holdPassesMax: st.holdPassesMax, held: st.held, forced: st.forced });
    }
    if (st.sinceDialMs != null && st.sinceDialMs <= 5000) {
      return o('fishing', 'ok', 'none', { sinceDialMs: st.sinceDialMs });
    }
    if (st.sincePromptMs != null && st.sincePromptMs <= 45000) {
      return o('waiting-bite', 'ok', 'none', { sincePromptMs: st.sincePromptMs });
    }
    if (st.sinceDialMs != null && st.sinceDialMs <= 45000) {
      return o('waiting-bite', 'ok', 'none', { sinceDialMs: st.sinceDialMs });
    }
    // A fresh run has not had a chance to see a prompt or a dial. Keep the 45 s boundary: once the
    // run is old enough, the same silence below is still detector-blind.
    if (st.runAgeMs != null && st.runAgeMs >= 0 && st.runAgeMs < 45000 &&
        st.sincePromptMs == null && st.sinceDialMs == null) {
      return o('warming', 'ok', 'wait for the first prompt or dial', { runAgeMs: st.runAgeMs });
    }
    return o('detector-blind', 'high',
      'no prompt and no dial for 45 s: run __fish.calibrate() and compare the colours',
      { sincePromptMs: st.sincePromptMs, sinceDialMs: st.sinceDialMs });
  }

  /**
   * Wilson score interval for k successes out of n. Returns null for an empty sample rather than a
   * NaN that would make the exported JSON invalid.
   * @param {number} k
   * @param {number} n
   * @param {number} [z]
   */
  function wilson(k, n, z) {
    const kk = Number(k), nn = Number(n);
    if (!(nn > 0) || !(kk >= 0) || kk > nn) return null;
    const zz = z == null ? 1.96 : Number(z);
    const p = kk / nn;
    const denom = 1 + (zz * zz) / nn;
    const centre = p + (zz * zz) / (2 * nn);
    const margin = zz * Math.sqrt((p * (1 - p)) / nn + (zz * zz) / (4 * nn * nn));
    return { p, lo: (centre - margin) / denom, hi: (centre + margin) / denom };
  }

  /**
   * One summary of a run's attempts. The attempt is the denominator: a press is not a fish, so the
   * rate is caught / attempts and the press numbers are reported beside it, never mixed in.
   * @param {any[]} attempts
   * @param {Record<string, any>} [o]
   */
  function runSummary(attempts, o) {
    const list = Array.isArray(attempts) ? attempts : [];
    const cfg = o || {};
    /** @type {Record<string, any>} */
    const widths = {}, bands = {};
    let n = 0, caught = 0, lost = 0, presses = 0, accepted = 0, rejected = 0, dials = 0, ms = 0;
    let widthSum = 0, widthN = 0, firstAt = null, lastAt = null;
    for (const a of list) {
      if (!a) continue;
      n++;
      const hit = a.verdict === 'caught';
      if (hit) caught++;
      else if (a.verdict === 'lost') lost++;
      presses += a.presses || 0;
      accepted += a.pressAccepted || 0;
      rejected += a.pressRejected || 0;
      dials += a.dials || 0;
      ms += a.ms || 0;
      if (a.avgWidth != null && isFinite(a.avgWidth)) { widthSum += a.avgWidth; widthN++; }
      if (a.startAt != null) {
        if (firstAt == null || a.startAt < firstAt) firstAt = a.startAt;
        if (lastAt == null || a.startAt > lastAt) lastAt = a.startAt;
      }
      const wb = String(a.widthBand || 'unknown');
      const w = widths[wb] || (widths[wb] = { band: wb, attempts: 0, caught: 0, lost: 0 });
      w.attempts++; if (hit) w.caught++; else if (a.verdict === 'lost') w.lost++;
      const sb = String(a.band || 'unknown');
      const b = bands[sb] || (bands[sb] = { band: sb, attempts: 0, caught: 0, lost: 0 });
      b.attempts++; if (hit) b.caught++; else if (a.verdict === 'lost') b.lost++;
    }
    const pressN = accepted + rejected;
    return {
      attempts: n, caught, lost,
      locksDisarmed: cfg.locksDisarmed != null ? cfg.locksDisarmed : null,
      firstPressHeld: cfg.firstPressHeld != null ? cfg.firstPressHeld : null,
      firstPressForced: cfg.firstPressForced != null ? cfg.firstPressForced : null,
      firstPressHeldForced: cfg.firstPressHeldForced != null ? cfg.firstPressHeldForced : null,
      catchRate: n ? caught / n : null,
      catchCi: wilson(caught, n),
      presses, accepted, rejected,
      pressAcceptRate: pressN ? accepted / pressN : null,
      pressCi: wilson(accepted, pressN),
      pressesPerAttempt: n ? +(presses / n).toFixed(2) : null,
      pressesPerCatch: caught ? +(presses / caught).toFixed(2) : null,
      dials,
      meanAttemptMs: n ? Math.round(ms / n) : null,
      meanWidth: widthN ? +(widthSum / widthN).toFixed(1) : null,
      widths: Object.keys(widths).sort().map((k) => widths[k]),
      bands: Object.keys(bands).sort().map((k) => bands[k]),
      firstAt, lastAt,
      cut: cfg.cut || null,
    };
  }

  /**
   * How well (delta, omega) predicts the next frame's delta, in degrees and in milliseconds.
   * @param {any[]} log
   */
  function predictionSummary(log) {
    const rows = Array.isArray(log) ? log.filter(Boolean) : [];
    const deg = rows.map((r) => Math.abs(r.err)).filter((v) => isFinite(v)).sort((a, b) => a - b);
    const ms = rows.map((r) => (r.om ? (Math.abs(r.err) / Math.abs(r.om)) * 1000 : null))
      .filter(/** @param {number | null} v @returns {v is number} */ (v) => v != null && isFinite(v)).sort((a, b) => a - b);
    const q = (arr, p) => (arr.length ? +arr[Math.min(arr.length - 1, Math.floor(p * arr.length))].toFixed(1) : null);
    const mean = (arr) => (arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : null);
    const mDeg = mean(deg);
    const mMs = mean(ms);
    let over50ms = 0;
    for (let i = 0; i < ms.length; i++) if (ms[i] > 50) over50ms++;
    return {
      samples: rows.length,
      meanAbsDeg: mDeg != null ? +mDeg.toFixed(1) : null,
      p50Deg: q(deg, 0.5),
      p95Deg: q(deg, 0.95),
      maxDeg: deg.length ? +deg[deg.length - 1].toFixed(1) : null,
      meanAbsMs: mMs != null ? +mMs.toFixed(1) : null,
      p50Ms: q(ms, 0.5),
      p95Ms: q(ms, 0.95),
      maxMs: ms.length ? +ms[ms.length - 1].toFixed(1) : null,
      over50ms,
      over50msRate: ms.length ? +(over50ms / ms.length).toFixed(3) : null,
    };
  }

  /**
   * Press acceptance, and how much of it was observed rather than assumed.
   * @param {any[]} log
   */
  function pressAcceptSummary(log) {
    const list = Array.isArray(log) ? log : [];
    let presses = 0, settled = 0, assumed = 0, insidePredicted = 0, judged = 0, winSum = 0, winN = 0;
    for (const r of list) {
      if (!r) continue;
      presses++;
      if (r.via === 'settled') settled++;
      else if (r.via === 'assumed') assumed++;
      if (r.inside != null) judged++;
      if (r.inside === true) insidePredicted++;
      if (isFinite(r.win)) { winSum += r.win; winN++; }
    }
    return {
      presses,
      settled,
      assumed,
      assumedRate: (settled + assumed) ? +(assumed / (settled + assumed)).toFixed(3) : null,
      insidePredicted,
      judged,
      insideRate: judged ? +(insidePredicted / judged).toFixed(3) : null,
      meanWindowDeg: winN ? +(winSum / winN).toFixed(1) : null,
    };
  }

  /**
   * Press verdicts by their evidence (`observed`, `assumed`, `timing`).
   * @param {Record<string, any> | null | undefined} t
   */
  function pressVerdictReport(t) {
    const src = t || {};
    const one = (c) => {
      const accepted = (c && c.accepted) || 0;
      const rejected = (c && c.rejected) || 0;
      return { accepted, rejected, total: accepted + rejected, rate: accepted + rejected ? +(accepted / (accepted + rejected)).toFixed(3) : null };
    };
    return { observed: one(src.observed), assumed: one(src.assumed), timing: one(src.timing) };
  }

  /**
   * Pure check for the client's stuck `waiting-for-result` state.
   * @param {Record<string, any> | null | undefined} f
   * @param {number} t
   */
  function resultMissingDue(f, t) {
    const p = f && f.pendingWin;
    const a = f && f.attempt;
    if (!f || f.resultMissing || f.geo || !p || !a) return false;
    if (p.verdict !== 'hit' || p.shapeSeen || p.landed || p.closedAt == null) return false;
    if (!(a.presses > 0 && a.dialHits > 0)) return false;
    const threshold = (f.opts && f.opts.resultMissingMs) || 8000;
    return t - p.closedAt > threshold;
  }

  /**
   * Bound controller around `F` + logger `L` for clearing/latching missing results.
   * @param {Record<string, any>} F
   * @param {(msg: string, extra?: Record<string, any>) => void} L
   */
  function createResultMissing(F, L) {
    return {
      /** @param {number} t */
      due: function (t) { return resultMissingDue(F, t); },
      /** @param {string | null} [why] */
      clear: function (why) {
        if (!F.resultMissing) return false;
        F.resultMissing = false;
        F.resultMissingAt = 0;
        // The panel runs on wall time; both stamps are cleared with the latch they belong to.
        F.resultMissingWallAt = 0;
        F.resultMissingAttempt = null;
        L('result missing cleared', { why: why || null });
        return true;
      },
      /** @param {number} t @param {string | null} [why] */
      mark: function (t, why) {
        if (F.resultMissing) return false;
        F.resultMissing = true;
        F.resultMissingAt = t;
        // `t` is the loop clock (performance.now()). Record the wall-clock instant once, at the
        // latch, so the panel's reload grace can compare Date.now() with Date.now().
        F.resultMissingWallAt = Date.now();
        const a = F.attempt;
        // Why the result could not be seen, not just that it was not seen. A short card draws
        // species/weight/value text, so `parseWhy: 'empty'` means the game drew no card at all - a
        // real client lock - while `noprice`/`nowords` means a card was there and unreadable. The
        // pixel scans report their own last verdict alongside it.
        const evidence = {
          n: a ? a.n : null,
          presses: a ? a.presses : 0,
          dials: a ? a.dials : 0,
          dialHits: a ? a.dialHits : 0,
          sinceDialCloseMs: F.pendingWin && F.pendingWin.closedAt != null ? Math.round(t - F.pendingWin.closedAt) : null,
          parseWhy: F.parseWhy || null,
          shapeWhy: F.shapeWhy || null,
          cardFrac: F.cardFrac == null || !isFinite(F.cardFrac) ? null : +Number(F.cardFrac).toFixed(2),
          sinceCardMs: F.cardLookAt ? Math.round(t - F.cardLookAt) : null,
          sincePromptMs: F.lastBubbleAt ? Math.round(t - F.lastBubbleAt) : null,
        };
        F.resultMissingAttempt = a ? evidence : null;
        // Kept after the latch clears: a hold that recovered on its own is the case worth reading.
        F.lastResultMissing = evidence;
        if (F.stats) F.stats.resultMissing = (F.stats.resultMissing || 0) + 1;
        L('result missing', Object.assign({ why: why || null, attempt: a ? a.n : null }, evidence));
        return true;
      },
    };
  }

  return {
    doctor,
    wilson,
    runSummary,
    predictionSummary,
    pressAcceptSummary,
    pressVerdictReport,
    resultMissingDue,
    createResultMissing,
  };
});

// @ts-check
/* src/ledger.js — species catalogue, localStorage catch ledger, and dial memory persistence.
 * UMD: browser global AutoFishLedger, CommonJS require('./src/ledger.js').
 */
/**
 * @param {any} root
 * @param {() => Record<string, any>} factory
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AutoFishLedger = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DIAL_KEY = 'autofish:dial:v1';

  const finite = (n) => typeof n === 'number' && isFinite(n);
  const finitePositive = (n) => finite(n) && n > 0;

  /**
   * The plausible dial radius for a canvas. The canvas dimensions already carry DPR (a 3360×2062
   * backing store for a 1680×1031 view), so the band is canvas-relative and is not multiplied by
   * DPR again. The 3× live view puts a ~200 px dial in a 1285×822 canvas; the old fixed 60–140 px
   * band could never accept it.
   * @param {number} cw
   * @param {number} ch
   * @returns {{ min: number, max: number } | null}
   */
  function dialRadiusBand(cw, ch) {
    if (!finitePositive(cw) || !finitePositive(ch)) return null;
    const small = Math.min(cw, ch);
    const min = Math.max(24, Math.round(0.05 * small));
    return { min, max: Math.max(min, Math.round(0.38 * small)) };
  }

  /**
   * Validate a stored circle against the canvas it will be used on. Same canvas -> unchanged; a
   * proportionally bigger/smaller canvas -> scaled; anything else -> null.
   * @param {any} stored
   * @param {number} cw
   * @param {number} ch
   * @param {number} [dpr] kept for callers; cw/ch already include it
   */
  function dialGeoFit(stored, cw, ch, dpr) {
    if (!stored || !finitePositive(cw) || !finitePositive(ch)) return null;
    const cx = Number(stored.cx), cy = Number(stored.cy), R = Number(stored.R);
    const sw0 = Number(stored.cw), sh0 = Number(stored.ch);
    if (!finite(cx) || !finite(cy) || !finite(R) || !finitePositive(sw0) || !finitePositive(sh0)) return null;
    let k = 1;
    if (sw0 !== cw || sh0 !== ch) {
      k = cw / sw0;
      if (Math.abs(ch / sh0 - k) > 0.02) return null;          // not the same camera, just a resize
    }
    const band = dialRadiusBand(cw, ch);
    if (!band) return null;
    const out = { cx: Math.round(cx * k), cy: Math.round(cy * k), R: Math.round(R * k) };
    if (out.R < band.min || out.R > band.max) return null;
    if (out.cx < 0 || out.cy < 0) return null;
    return out;
  }

  function sameDial(a, b) {
    return !!a && !!b && Math.abs(a.cx - b.cx) <= 2 && Math.abs(a.cy - b.cy) <= 2 && Math.abs(a.R - b.R) <= 2;
  }

  /**
   * Bind dial memory helpers to an injected `window`-like object and canvas getter.
   * @param {any} win
   * @param {() => ({ width?: number, height?: number } | null)} getCanvas
   */
  function createDialMemory(win, getCanvas) {
    return {
      loadDialMemory: function () {
        /** @type {string | null} */
        let raw = null;
        try { raw = win.localStorage.getItem(DIAL_KEY); } catch (e) { return null; }
        if (!raw) return null;
        try {
          const p = JSON.parse(raw);
          if (!p || p.v !== 1) return null;
          return { cx: p.cx, cy: p.cy, R: p.R, cw: p.cw, ch: p.ch };
        } catch (e) { return null; }
      },
      saveDialMemory: function (g) {
        const uiCanvas = getCanvas ? getCanvas() : null;
        if (!g || !uiCanvas || !uiCanvas.width) return false;
        try {
          win.localStorage.setItem(DIAL_KEY, JSON.stringify({
            v: 1, cx: Math.round(g.cx), cy: Math.round(g.cy), R: Math.round(g.R),
            cw: uiCanvas.width, ch: uiCanvas.height,
          }));
          return true;
        } catch (e) { return false; }
      },
    };
  }

  // <species-catalogue>
const SPECIES = [
  ["Anchovy","Common",0.1,0.3,5], ["Arctic Cod","Common",0.1,1,7], ["Bartlett's Anthias","Common",0.1,1,7], ["Bass","Common",1,8,8],
  ["Black Sea Bass","Common",1,10,7], ["Bluegills","Common",0.1,2,6], ["Boops","Common",0.01,0.1,7], ["Boxfish","Common",0.1,1,7],
  ["Capelin","Common",0.1,1,7], ["Catfish","Common",2,20,12], ["Cod","Common",2,15,10], ["Eelpouts","Common",0.1,1,7],
  ["Eyeless Shrimp","Common",0.01,0.1,7], ["Firefly Squid","Common",0.01,0.1,7], ["Flounder","Common",1,5,7], ["Frozen Fish","Common",1,10,7],
  ["Golden Shiner","Common",0.05,0.5,5], ["Hatched Fish","Common",0.01,0.1,7], ["Hawaiian Gregory","Common",0.1,1,7], ["Herring","Common",0.5,2,7],
  ["Keeltail Needlefish","Common",0.1,1,7], ["Lantern Fish","Common",0.1,1,7], ["Largemouth Bass","Common",1,10,10], ["Leech","Common",0.01,0.05,5],
  ["Lobster","Common",0.45,5,8], ["Mackerel","Common",1,4,9], ["Minnow","Common",0.01,0.1,5], ["Mud Crab","Common",0.1,1,7],
  ["Northern Shrimp","Common",0.01,0.1,7], ["Riftia","Common",0.1,1,7], ["Sand Lance","Common",0.01,0.1,7], ["Sardine","Common",0.2,1,6],
  ["Sea Cucumber","Common",0.1,1,7], ["Sea Urchin","Common",0.5,3,8], ["Shrimp","Common",0.1,0.5,5], ["Snook","Common",1,15,11],
  ["Star Fish","Common",0.2,2,6], ["Swamp Barb","Common",0.05,0.3,6], ["Tadpole","Common",0.01,0.05,5], ["The Deepest Rock","Common",1,10,7],
  ["White Sucker","Common",0.5,3,8], ["Yellow Perch","Common",0.2,2,7], ["Yellowstripe Goatfish","Common",0.1,1,7], ["Alligator Gar","Uncommon",10,140,30],
  ["Arctic Char","Uncommon",1,10,20], ["Arctic Skate","Uncommon",1,10,20], ["Asian Swamp Eel","Uncommon",0.5,5,18], ["Clown Fish","Uncommon",0.2,1,19],
  ["Crawfish","Uncommon",0.02,0.2,15], ["Eel","Uncommon",2,25,25], ["European Toad","Uncommon",0.02,0.15,16], ["Flagtail Blanquillo","Uncommon",1,10,20],
  ["Forceps Fish","Uncommon",1,10,20], ["Goby Fish","Uncommon",1,10,20], ["Greenland Halibut","Uncommon",1,10,20], ["Hagfish","Uncommon",0.1,1,20],
  ["Hawaiian Bigeye","Uncommon",1,10,20], ["Kelp Snailfish","Uncommon",0.1,1,20], ["Larger Mouth Bass","Uncommon",3,25,22], ["Moon Jellyfish","Uncommon",1,10,20],
  ["Moorish Idol","Uncommon",0.5,2,20], ["Mudfish","Uncommon",1,8,20], ["Mudskipper","Uncommon",0.05,0.3,17], ["Oyster","Uncommon",0.3,2,15],
  ["Puffer Fish","Uncommon",0.5,3,18], ["Rainbow Darter","Uncommon",0.01,0.1,19], ["Rocks with Mussels","Uncommon",1,10,20], ["Roi Fish","Uncommon",1,10,20],
  ["Salmon","Uncommon",5,30,28], ["Sea Sponge","Uncommon",1,10,20], ["Seahorse","Uncommon",0.1,1,17], ["Snailfish","Uncommon",1,10,20],
  ["Snow Crab","Uncommon",1,10,20], ["Spiny Dogfish","Uncommon",1,10,20], ["Squid","Uncommon",1,15,24], ["Sturgeon","Uncommon",20,350,35],
  ["Tarpon","Uncommon",15,160,28], ["Tetra","Uncommon",0.1,0.5,16], ["Trevally","Uncommon",3,25,22], ["Tripod Fish","Uncommon",0.1,1,20],
  ["Tubenose Poacher","Uncommon",0.1,1,20], ["Tuna","Uncommon",20,400,35], ["Walleye","Uncommon",1,10,24], ["Yellow Tang","Uncommon",1,10,20],
  ["Anemone","Rare",1,10,55], ["Axolotl","Rare",0.05,0.3,55], ["Banded Pipefish","Rare",1,10,55], ["Beaver","Rare",10,30,60],
  ["Blobfish","Rare",2,20,50], ["Bull Frog","Rare",0.2,0.8,48], ["Coelacanth","Rare",15,180,75], ["Dragon Fish","Rare",1,10,55],
  ["Dumbo Octopus","Rare",0.1,1,55], ["Flying Fish","Rare",1,5,42], ["Frog Fish","Rare",0.1,1,50], ["Giant Isopod","Rare",1,10,55],
  ["Goldfish","Rare",0.5,2,45], ["Green Coral","Rare",1,10,55], ["Greenland Shark","Rare",100,1000,55], ["Harlequin Shrimp","Rare",1,10,55],
  ["Harp Seal","Rare",100,1000,55], ["Koi Carp","Rare",2,35,55], ["Lamprey","Rare",0.5,5,52], ["Longfin Batfish","Rare",1,10,55],
  ["Lumpsucker","Rare",0.1,1,55], ["Mekong Catfish","Rare",50,300,75], ["Nautilus","Rare",0.1,1,55], ["Nurse Shark","Rare",50,150,70],
  ["Pancake Batfish","Rare",0.1,1,55], ["Pink Coral","Rare",1,10,55], ["Plant Fish","Rare",0.1,0.5,42], ["Platypus","Rare",1,3,65],
  ["Pompeii Worm","Rare",1,10,55], ["Ribbon Moray","Rare",5,40,60], ["Semicircle Angelfish","Rare",1,10,55], ["Snapping Turtle","Rare",5,35,58],
  ["Snipe Eel","Rare",0.1,1,55], ["Softshell Turtle","Rare",3,25,55], ["Stingray","Rare",10,800,65], ["Surgeon Fish","Rare",1,10,55],
  ["Thats A Huge Mouth Bass","Rare",5,50,68], ["Unicorn Fish","Rare",1,10,55], ["Vulcanoctopus","Rare",1,10,55], ["American Alligator","Epic",200,1000,200],
  ["Anomalocaris","Epic",1,10,140], ["Arowana","Epic",3,20,110], ["Banana Moray","Epic",1,10,140], ["Basking Shark","Epic",1000,10000,140],
  ["Beluga Whale","Epic",1000,10000,140], ["Betta","Epic",0.01,0.05,45], ["Blue Lobster","Epic",1,9,120], ["Crown of Thorns","Epic",1,10,140],
  ["Fried Egg Jellyfish","Epic",5,35,95], ["Frilled Shark","Epic",100,1000,140], ["Goliath Tigerfish","Epic",15,70,150], ["Great Barracuda","Epic",1,10,140],
  ["Hammer Shark","Epic",500,1200,165], ["Hermit Crab","Epic",1,10,140], ["Horseshoe Crab","Epic",2,10,100], ["Lais Tembiring","Epic",5,50,120],
  ["Lion Fish","Epic",1,5,85], ["Mandarinfish","Epic",1,10,140], ["Manta Ray","Epic",600,5000,200], ["Marlin","Epic",100,1800,175],
  ["Mushroom Jellyfish","Epic",10,60,95], ["Octopus","Epic",5,150,110], ["Ogre Fish","Epic",20,100,130], ["Orca","Epic",1000,10000,140],
  ["Paddle Fish","Epic",25,200,165], ["Parrotfish","Epic",100,1000,140], ["Pharooh Cuddlefish","Epic",1,10,140], ["Pike","Epic",5,55,100],
  ["Piranha","Epic",0.5,4,85], ["Polar Bear","Epic",100,1000,140], ["Spider Crab","Epic",1,10,140], ["Stargazer Fish","Epic",1,10,140],
  ["Sun Fish","Epic",500,5000,190], ["Swamp Chimera","Epic",50,500,180], ["Swamp Pupper","Epic",5,30,90], ["The Largest Mouth Bass","Epic",10,100,175],
  ["Tiger Shark","Epic",200,1400,180], ["Titan Triggerfish","Epic",1,10,140], ["Twinspot Lionfish","Epic",1,10,140], ["Viperfish","Epic",1,10,140],
  ["Wels Catfish","Epic",50,300,190], ["Whale Shark","Epic",15000,40000,220], ["Wolffish","Epic",1,10,140], ["Yeti Crab","Epic",100,1000,140],
  ["A Penguin?","Legendary",1,10,800], ["Akhlut","Legendary",100,1000,800], ["Amarok","Legendary",100,1000,800], ["Anaconda","Legendary",100,550,500],
  ["Arapaima","Legendary",100,440,600], ["Berg","Legendary",1000,10000,800], ["Bowhead Whale","Legendary",1000,10000,800], ["Cthulhu","Legendary",50000,200000,1000],
  ["Definitely not Catfish","Legendary",50,300,750], ["Dipterus","Legendary",5,40,800], ["Giant Clam","Legendary",1,10,800], ["Giant Squid","Legendary",600,1500,750],
  ["Golden Goldfish","Legendary",2,8,500], ["Green Sea Turtle","Legendary",1,10,800], ["Humphead Wrasse","Legendary",1,10,800], ["Ignis Cephalopod","Legendary",1000,10000,800],
  ["Kappa","Legendary",50,200,900], ["Kelpie","Legendary",200,1000,850], ["Lofee Bean Can","Legendary",50,300,18], ["Lush Witch","Legendary",30,150,950],
  ["Mantis Shrimp","Legendary",1,10,800], ["Marlin's Boot","Legendary",50,300,20], ["Megalodon","Legendary",50000,120000,900], ["Menehune","Legendary",1,10,800],
  ["Mermaid","Legendary",110,170,900], ["Mermaid?","Legendary",100,180,800], ["Moʻo","Legendary",1,10,800], ["Nyarlathotep","Legendary",1000,50000,1000],
  ["Ocean Man","Legendary",150,250,750], ["Ogre King","Legendary",500,3000,900], ["Oh Boy Thats A Big Bass","Legendary",100,500,750], ["Phantom Jellyfish","Legendary",10,100,500],
  ["Pink Canny","Legendary",50,300,60], ["Sea Bunny","Legendary",1,10,800], ["Snapping Dragon","Legendary",200,2000,850], ["Sperm Whale","Legendary",25000,125000,800],
  ["Swamp Monster","Legendary",5000,50000,950], ["The Bloop","Legendary",1000,10000,800], ["True Blobfish","Legendary",1,10,800], ["Volcanic Snail","Legendary",1,10,800],
  ["White Lobster","Legendary",1,15,400], ["White Steel Eel","Legendary",10,100,700], ["Barreleye Fish","Secret",1,5,1500], ["Billy Bass","Secret",1,5,2500],
  ["Black Seadevil Anglerfish","Secret",0.05,1,1500], ["Devil's Hole Pupfish","Secret",0.01,0.02,2000], ["Flowerhorn Cichlid","Secret",1,10,1500], ["Ghost Shark","Secret",1,16,1750],
  ["Goblin Shark","Secret",23,210,1500], ["Gulper Eel","Secret",2,10,1500], ["Plankton","Secret",0.01,0.1,1500], ["Red Handfish","Secret",0.04,0.1,1500],
  ["Bobbit Worm","Halloween",10,100,100], ["Nessie","Halloween",1000,10000,180], ["Siren","Halloween",100,200,150], ["Skeleton Fish","Halloween",1,10,60],
  ["The Great Angler","Halloween",500,5000,200], ["Vampire Squid","Halloween",5,30,75], ["Fish-Deer","Christmas",50,200,180], ["Garden Eel","Christmas",2,15,100],
  ["Narwhal","Christmas",800,3500,250], ["Ornated Jelly Fish","Christmas",5,30,150], ["Pinecone Fish","Christmas",1,5,75], ["Walrus","Christmas",500,1500,200]
];
  // </species-catalogue>

  const TIER_ORDER = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Secret', 'Halloween', 'Christmas'];
  const LOG_KEY = 'autofish:log:v1';
  const LOG_PREFIX = LOG_KEY + ':';
  const TIER_BY_LOWER = {};
  for (const tier of TIER_ORDER) TIER_BY_LOWER[tier.toLowerCase()] = tier;
  const SPECIES_BY_NAME = {};
  for (const row of SPECIES) SPECIES_BY_NAME[String(row[0]).toLowerCase()] = row;

  const DISPLAY_ALIASES = [
    { name: 'Pharaoh Cuttlefish', base: 'Pharaoh Cuttlefish', row: 'Pharooh Cuddlefish', variant: '' },
    { name: 'Golden Canny', base: 'Pink Canny', row: 'Pink Canny', variant: 'Golden' },
  ];
  const DISPLAY_ALIASES_BY_LOWER = {};
  for (const alias of DISPLAY_ALIASES) DISPLAY_ALIASES_BY_LOWER[alias.name.toLowerCase()] = alias;
  /** @type {string[]} */
  const KNOWN_NAMES = SPECIES.map((row) => String(row[0])).concat(DISPLAY_ALIASES.map((alias) => alias.name));

  function tidyName(s) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  }

  /** 'COMMON' / 'common' / ' Common ' -> 'Common'; anything else -> ''. */
  function normTier(s) {
    return TIER_BY_LOWER[tidyName(s).toLowerCase()] || '';
  }

  function parseWeightKg(text) {
    const m = /([0-9]+(?:\.[0-9]+)?)\s*(kg|g|t|lb)\b/i.exec(String(text == null ? '' : text));
    if (!m) return null;
    const n = Number(m[1]);
    if (!isFinite(n)) return null;
    const unit = m[2].toLowerCase();
    if (unit === 'g') return n / 1000;
    if (unit === 't') return n * 1000;
    if (unit === 'lb') return +(n * 0.45359237).toFixed(3);
    return n;
  }

  function splitVariant(name) {
    const full = tidyName(name);
    const m = /^(Shiny|Golden)\s+(.+)$/i.exec(full);
    if (m) return { variant: m[1].toLowerCase() === 'shiny' ? 'Shiny' : 'Golden', base: tidyName(m[2]) };
    return { variant: '', base: full };
  }

  function speciesInfo(name) {
    const full = tidyName(name);
    const lower = full.toLowerCase();
    const exact = SPECIES_BY_NAME[lower] || null;
    let parts = exact ? { variant: '', base: full } : splitVariant(full);
    const alias = exact ? null
      : DISPLAY_ALIASES_BY_LOWER[lower] || DISPLAY_ALIASES_BY_LOWER[parts.base.toLowerCase()] || null;
    if (alias) parts = { variant: parts.variant || alias.variant, base: alias.base };
    const row = exact || (alias ? SPECIES_BY_NAME[alias.row.toLowerCase()] : null) ||
      SPECIES_BY_NAME[parts.base.toLowerCase()] || null;
    return {
      name: full,
      base: parts.base,
      variant: parts.variant,
      shiny: parts.variant === 'Shiny',
      golden: parts.variant === 'Golden',
      rarity: row ? normTier(row[1]) : '',
      minWeight: row ? row[2] : null,
      maxWeight: row ? row[3] : null,
      baseGold: row ? row[4] : null,
      catalogue: row ? String(row[0]) : null,
      known: !!row,
    };
  }

  function describeCatch(rec) {
    const r = rec || {};
    const info = speciesInfo(r.species);
    const printed = normTier(r.rarity);
    return {
      species: info.name || 'Unknown',
      base: info.base,
      variant: info.variant,
      shiny: info.shiny,
      golden: info.golden,
      rarity: printed || info.rarity || 'Unknown',
      derived: !printed,
      known: info.known,
      weightKg: parseWeightKg(r.weight),
      weight: r.weight || '',
      value: r.value || '',
      quality: r.quality || '',
    };
  }

  function logDay(ms) {
    const d = new Date(ms == null ? Date.now() : ms);
    const p = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  function emptyLog(t) {
    const at = t == null ? Date.now() : t;
    const rarity = {};
    for (const tier of TIER_ORDER) rarity[tier] = 0;
    return { v: 1, createdAt: at, updatedAt: at, total: 0, shiny: 0, golden: 0, species: {}, rarity, unknown: {}, days: {}, last: null };
  }

  function addToLog(log, e, t) {
    const at = t == null ? Date.now() : t;
    const book = log && log.v === 1 ? log : emptyLog(at);
    const name = e.species || 'Unknown';
    book.total = (book.total || 0) + 1;
    book.updatedAt = at;
    const s = book.species[name] || (book.species[name] = { n: 0, best: null, bestAt: null, first: at, last: at, shiny: false, rarity: e.rarity, derived: !!e.derived });
    s.n += 1;
    s.last = at;
    s.rarity = e.rarity;
    s.derived = !!e.derived;
    if (e.shiny) s.shiny = true;
    if (typeof e.weightKg === 'number' && isFinite(e.weightKg) && (s.best == null || e.weightKg > s.best)) {
      s.best = e.weightKg;
      s.bestAt = at;
    }
    book.rarity[e.rarity] = (book.rarity[e.rarity] || 0) + 1;
    if (e.rarity === 'Unknown') {
      if (!book.unknown) book.unknown = {};
      book.unknown[name] = (book.unknown[name] || 0) + 1;
    }
    if (e.shiny) book.shiny = (book.shiny || 0) + 1;
    if (e.golden) book.golden = (book.golden || 0) + 1;
    const key = logDay(at);
    const day = book.days[key] || (book.days[key] = { n: 0, rarity: {}, shiny: 0, golden: 0 });
    day.n += 1;
    day.rarity[e.rarity] = (day.rarity[e.rarity] || 0) + 1;
    if (e.shiny) day.shiny = (day.shiny || 0) + 1;
    if (e.golden) day.golden = (day.golden || 0) + 1;
    book.last = {
      species: name, rarity: e.rarity, derived: !!e.derived, shiny: !!e.shiny,
      weight: e.weight, weightKg: typeof e.weightKg === 'number' ? e.weightKg : null,
      value: e.value, at,
    };
    return book;
  }

  function trimLog(log, maxDays) {
    const keep = maxDays == null ? 60 : maxDays;
    const days = Object.keys(log.days || {}).sort();
    while (days.length > keep) {
      const oldest = days.shift();
      if (oldest !== undefined) delete log.days[oldest];
    }
    return log;
  }

  function logSummary(log, t) {
    const book = log && log.v === 1 ? log : emptyLog(t);
    const byRarity = TIER_ORDER.map((tier) => ({ rarity: tier, n: book.rarity[tier] || 0 }));
    for (const key of Object.keys(book.rarity)) if (TIER_ORDER.indexOf(key) < 0) byRarity.push({ rarity: key, n: book.rarity[key] });
    const names = Object.keys(book.species);
    /** @type {{ species: string, weightKg: number, at: number } | null} */
    let best = null;
    for (const name of names) {
      const s = book.species[name];
      if (s.best != null && (!best || s.best > best.weightKg)) best = { species: name, weightKg: s.best, at: s.bestAt };
    }
    const top = names
      .map((name) => ({ species: name, n: book.species[name].n }))
      .sort((a, b) => b.n - a.n || (a.species < b.species ? -1 : 1))
      .slice(0, 5);
    const key = logDay(t == null ? Date.now() : t);
    const today = book.days[key] || { n: 0, rarity: {} };
    return {
      total: book.total || 0,
      speciesCount: names.length,
      shiny: book.shiny || 0,
      golden: book.golden || 0,
      byRarity, top, best,
      unknown: book.unknown || {},
      unknownNames: Object.keys(book.unknown || {}).sort(),
      last: book.last || null,
      today: {
        day: key, n: today.n || 0, shiny: today.shiny || 0, golden: today.golden || 0,
        byRarity: TIER_ORDER.map((tier) => ({ rarity: tier, n: today.rarity[tier] || 0 })).concat(Object.keys(today.rarity || {}).filter((k) => TIER_ORDER.indexOf(k) < 0).map((k) => ({ rarity: k, n: today.rarity[k] }))),
      },
      updatedAt: book.updatedAt || null,
      since: book.createdAt || null,
      days: Object.keys(book.days || {}).length,
    };
  }

  /**
   * Resolve any caught spelling to the canonical catalogue row. Variants resolve to their base
   * species; the two display renames resolve to the row the catalogue actually stores.
   * @param {any} name
   * @returns {string | null}
   */
  function canonicalSpecies(name) {
    const info = speciesInfo(name);
    return info.known && info.catalogue ? info.catalogue : null;
  }

  /**
   * Local-ledger species completion. A receipt or a profile never changes this shape: it is a
   * projection of the catalogue and the ledger's species map, not a second history.
   * Variants count toward their base species; unknown names stay outside the 232.
   * @param {any} book
   */
  function speciesCompletion(book) {
    const log = book && book.v === 1 ? book : emptyLog();
    /** @type {Record<string, any>} */
    const caught = {};
    let unknown = 0;
    for (const name of Object.keys(log.species || {})) {
      const s = log.species[name];
      if (!s) continue;
      const n = finite(s.n) ? Math.round(s.n) : 0;
      // A zero/negative count is malformed storage, not a caught species. Do not create a phantom
      // completion entry (or let it remove a name from `missing`).
      if (n <= 0) continue;
      const info = speciesInfo(name);
      if (!info.known || !info.catalogue) {
        unknown += n;
        continue;
      }
      const canonical = info.catalogue;
      const row = SPECIES_BY_NAME[canonical.toLowerCase()];
      if (!row) continue;
      const entry = caught[canonical] || (caught[canonical] = {
        name: canonical, rarity: row[1], first: null, last: null, n: 0, variants: 0,
      });
      entry.n += n;
      if (finite(s.first) && s.first > 0 && (entry.first == null || s.first < entry.first)) entry.first = s.first;
      if (finite(s.last) && s.last > 0 && (entry.last == null || s.last > entry.last)) entry.last = s.last;
      if (info.shiny || info.golden) entry.variants += 1;
    }

    /** @type {Record<string, any>} */
    const tiers = {};
    for (const tier of TIER_ORDER) tiers[tier] = { rarity: tier, total: 0, caught: 0, pct: 0 };
    for (const row of SPECIES) tiers[row[1]].total += 1;
    for (const name of Object.keys(caught)) {
      const entry = caught[name];
      if (tiers[entry.rarity]) tiers[entry.rarity].caught += 1;
    }
    const missing = [];
    for (const row of SPECIES) {
      const name = String(row[0]);
      if (!caught[name]) missing.push(name);
    }
    const total = SPECIES.length;
    const caughtCount = Object.keys(caught).length;
    const byRarity = TIER_ORDER.map((tier) => {
      const t = tiers[tier];
      return Object.assign({}, t, { pct: t.total ? +((t.caught / t.total) * 100).toFixed(1) : 0 });
    });
    const caughtSpecies = Object.keys(caught).map((name) => caught[name]).sort((a, b) => {
      const ai = TIER_ORDER.indexOf(a.rarity), bi = TIER_ORDER.indexOf(b.rarity);
      if (ai !== bi) return ai - bi;
      return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
    });
    return {
      caught: caughtCount,
      total,
      pct: total ? +((caughtCount / total) * 100).toFixed(1) : 0,
      byRarity,
      missing,
      caughtSpecies,
      variants: { shiny: Math.max(0, Math.round(finite(log.shiny) ? log.shiny : 0)), golden: Math.max(0, Math.round(finite(log.golden) ? log.golden : 0)) },
      unknown,
    };
  }

  /**
   * Base species first seen inside a run. The optional end bound is the closed receipt's
   * `endedAt`; without it a species caught in the next run would be counted into "last run".
   * @param {any} completion @param {any} startedAt @param {any} [endedAt] @returns {number | null}
   */
  function speciesNewSince(completion, startedAt, endedAt) {
    const start = finite(startedAt) ? startedAt : null;
    if (start == null || start <= 0) return null;
    const end = endedAt == null ? Infinity : (finite(endedAt) && endedAt >= start ? endedAt : null);
    if (end == null) return null;
    const rows = completion && Array.isArray(completion.caughtSpecies) ? completion.caughtSpecies : null;
    if (!rows) return null;
    let n = 0;
    for (const row of rows) {
      if (row && finite(row.first) && row.first >= start && row.first <= end) n += 1;
    }
    return n;
  }

  const NON_SPECIES_TEXT = ['town key', 'volcanic rod', 'decent', 'exquisite'];

  function unknownWorklist(book, t) {
    const log = book && book.v === 1 ? book : emptyLog(t);
    const unknown = log.unknown || {};
    const seen = log.species || {};
    const names = Object.keys(unknown);
    /** @type {Record<string, any[]>} */
    const kinds = { resolved: [], fragment: [], nonFish: [], open: [] };
    for (const name of names) {
      const info = speciesInfo(name);
      const base = tidyName(info.base || name);
      const lower = base.toLowerCase();
      /** @type {string[]} */
      const candidates = [];
      if (!info.known && lower) {
        for (const row of KNOWN_NAMES) {
          const low = String(row).toLowerCase();
          if (low.indexOf(lower + ' ') === 0 || low.slice(-(lower.length + 1)) === ' ' + lower) {
            candidates.push(row);
          }
        }
      }
      const kind = info.known ? 'resolved'
        : NON_SPECIES_TEXT.indexOf(lower) >= 0 ? 'nonFish'
          : candidates.length ? 'fragment'
            : 'open';
      const record = seen[name] || {};
      kinds[kind].push({
        name, n: unknown[name] || 0,
        last: record.last || null,
        candidates,
      });
    }
    const sort = (a, b) => b.n - a.n || (a.name < b.name ? -1 : 1);
    const counts = {};
    for (const kind of ['resolved', 'fragment', 'nonFish', 'open']) {
      kinds[kind].sort(sort);
      counts[kind] = kinds[kind].reduce((sum, e) => sum + e.n, 0);
    }
    return {
      total: counts.resolved + counts.fragment + counts.nonFish + counts.open,
      names: names.length,
      counts,
      resolved: kinds.resolved,
      fragment: kinds.fragment,
      nonFish: kinds.nonFish,
      open: kinds.open,
    };
  }

  function csvCell(v) {
    const s = String(v == null ? '' : v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function logCsv(log) {
    const book = log && log.v === 1 ? log : emptyLog();
    const head = ['species', 'rarity', 'derived', 'shiny', 'count', 'best_kg', 'first_seen', 'last_seen'];
    const rows = Object.keys(book.species)
      .map((name) => ({ name, s: book.species[name] }))
      .sort((a, b) => b.s.n - a.s.n || (a.name < b.name ? -1 : 1))
      .map((r) => [r.name, r.s.rarity, r.s.derived ? 'yes' : 'no', r.s.shiny ? 'yes' : 'no',
        r.s.n, r.s.best == null ? '' : r.s.best,
        new Date(r.s.first).toISOString(), new Date(r.s.last).toISOString()]);
    return [head].concat(rows).map((r) => r.map(csvCell).join(',')).join('\n') + '\n';
  }

  /**
   * Bind profile-scoped catch ledger persistence to an injected `window`-like object.
   * @param {any} win
   */
  function createLedger(win) {
    let profile = 'default';
    /** @type {any} */
    let ledger = null;
    let epoch = 0;
    function logKey() { return LOG_PREFIX + profile; }
    function loadLedger() {
      if (ledger) return ledger;
      /** @type {string | null} */
      let raw = null;
      try { raw = win.localStorage.getItem(logKey()); } catch (e) { raw = null; }
      if (!raw && profile === 'default') {
        try { raw = win.localStorage.getItem(LOG_KEY); } catch (e) { raw = null; }
        if (raw) { try { win.localStorage.setItem(logKey(), raw); } catch (e) {} }
      }
      if (!raw) return (ledger = emptyLog());
      try {
        const parsed = JSON.parse(raw);
        ledger = parsed && parsed.v === 1 && parsed.species && parsed.rarity ? parsed : emptyLog();
      } catch (e) { ledger = emptyLog(); }
      return ledger;
    }
    function saveLedger(book) {
      ledger = book;
      epoch++;
      try { win.localStorage.setItem(logKey(), JSON.stringify(book)); return true; } catch (e) { return false; }
    }
    function logProfiles() {
      const out = [];
      try {
        const st = win.localStorage;
        for (let i = 0; i < (st.length || 0); i++) {
          const k = st.key(i);
          if (k && k.indexOf(LOG_PREFIX) === 0) out.push(k.slice(LOG_PREFIX.length));
        }
      } catch (e) {}
      if (out.indexOf('default') < 0) out.unshift('default');
      return out.sort();
    }
    function setProfile(next) {
      const changed = next !== profile;
      profile = next;
      if (changed) { ledger = null; epoch++; }
      return changed;
    }
    function getProfile() { return profile; }
    function getEpoch() { return epoch; }
    return { logKey, loadLedger, saveLedger, logProfiles, setProfile, getProfile, getEpoch };
  }

  return {
    DIAL_KEY, dialRadiusBand, dialGeoFit, sameDial, createDialMemory,
    SPECIES, TIER_ORDER, LOG_KEY, LOG_PREFIX, TIER_BY_LOWER, SPECIES_BY_NAME,
    tidyName, normTier, parseWeightKg, splitVariant, speciesInfo, describeCatch,
    logDay, emptyLog, addToLog, trimLog, logSummary, unknownWorklist, csvCell, logCsv,
    canonicalSpecies, speciesCompletion, speciesNewSince, createLedger,
  };
});

// @ts-check
/* src/vision.js — coordinate mapping, GL row flip, prompt boxes, connected-component flood fill,
 * prompt glyph classification, and catch-card text parsing.
 * UMD: browser global AutoFishVision, CommonJS require('./src/vision.js').
 */
/**
 * @param {any} root
 * @param {() => Record<string, any>} factory
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AutoFishVision = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /**
   * Convert UI canvas backing-store coordinates to CSS pixel coordinates.
   * @param {number} x
   * @param {number} y
   * @param {{ left: number, top: number, w: number, h: number, cw?: number, ch?: number } | null | undefined} frame
   */
  function cssPoint(x, y, frame) {
    if (!frame) return { x: x, y: y };
    const kx = frame.cw ? frame.w / frame.cw : 1;
    const ky = frame.ch ? frame.h / frame.ch : 1;
    return { x: frame.left + x * kx, y: frame.top + y * ky };
  }

  /**
   * readPixels hands back the framebuffer bottom-up, while every detector indexes a read
   * top-down from the x/y it asked for. Reverse the rows in place; `row` is supplied by the
   * caller so the flip does not allocate a buffer per read.
   * @template {Uint8Array | Uint8ClampedArray} T
   * @param {T} d
   * @param {number} w
   * @param {number} h
   * @param {Uint8Array | Uint8ClampedArray} row
   * @returns {T}
   */
  function flipRows(d, w, h, row) {
    const stride = w * 4;
    for (let top = 0, bot = h - 1; top < bot; top++, bot--) {
      const a = top * stride, b = bot * stride;
      row.set(d.subarray(a, a + stride));
      d.set(d.subarray(b, b + stride), a);
      d.set(row.subarray(0, stride), b);
    }
    return d;
  }

  /**
   * GL's origin is bottom-left: the top-down row `y` starts at this framebuffer row.
   * @param {number} bh
   * @param {number} y
   * @param {number} h
   */
  function glRowY(bh, y, h) { return bh - (y + h); }

  /**
   * The detector stack is calibrated in CSS pixels. `canvasDpr()` already clamps the live ratio to
   * the 0.5..4 range; this is the one place that turns it into a buffer scale. Keeping it pure makes
   * parity testable without a canvas: at dpr 1 the scale is exactly 1, and at dpr 2 a 360x210 box
   * still produces a 360x210 buffer instead of a 720x420 one.
   * @param {number | null | undefined} dpr
   */
  function readScaleFor(dpr) {
    const n = Number(dpr);
    const d = isFinite(n) && n > 0 ? Math.max(0.5, Math.min(4, n)) : 1;
    return 1 / d;
  }

  /**
   * Size a detector read in CSS space. `scale` is the detector buffer's source-to-buffer ratio;
   * the buffer width/height are CSS pixels, never device pixels.
   * @param {number} cssW
   * @param {number} cssH
   * @param {number | null | undefined} dpr
   */
  function detectorRead(cssW, cssH, dpr) {
    const w = Math.max(1, Math.round(Number(cssW) || 1));
    const h = Math.max(1, Math.round(Number(cssH) || 1));
    return { w, h, scale: readScaleFor(dpr) };
  }

  /**
   * The CAST!/REEL! box was measured on a 1620x1031 surface. Read as a fixed rectangle it only
   * fits that size: the bubble floats above the play area and moves with the viewport, so in a
   * smaller window the boxed scan misses and every prompt pays a whole-surface pass. The box is
   * therefore a fraction of the LIVE surface, keeping the measured placement and aspect. The
   * minimum size keeps room for the bubble itself (108x50 at the reference size), which does not
   * shrink with the window, and every result is clamped inside the surface.
   */
  const BUBBLE_BOX_REF = { x: 690, y: 215, w: 360, h: 210, cw: 1620, ch: 1031 };
  const BUBBLE_BOX_MIN_W = 260, BUBBLE_BOX_MIN_H = 150;

  /**
   * Compute the normalized prompt search box for a given canvas size.
   * @param {number | null} [cw]
   * @param {number | null} [ch]
   */
  function promptBox(cw, ch) {
    const W = Math.max(1, Math.round(cw || BUBBLE_BOX_REF.cw));
    const H = Math.max(1, Math.round(ch || BUBBLE_BOX_REF.ch));
    const sx = W / BUBBLE_BOX_REF.cw, sy = H / BUBBLE_BOX_REF.ch;
    const w = Math.min(W, Math.max(BUBBLE_BOX_MIN_W, Math.round(BUBBLE_BOX_REF.w * sx)));
    const h = Math.min(H, Math.max(BUBBLE_BOX_MIN_H, Math.round(BUBBLE_BOX_REF.h * sy)));
    const x = Math.max(0, Math.min(W - w, Math.round(BUBBLE_BOX_REF.x * sx)));
    const y = Math.max(0, Math.min(H - h, Math.round(BUBBLE_BOX_REF.y * sy)));
    return { x, y, w, h };
  }

  /**
   * Off-center pier seats render their prompt at (cx, cy - 53) above the locked dial.
   * @param {{ cx: number, cy: number, [k: string]: any } | null | undefined} geo
   * @param {number | null} [cw]
   * @param {number | null} [ch]
   */
  function seatPromptBox(geo, cw, ch) {
    if (!geo || !isFinite(geo.cx) || !isFinite(geo.cy)) return null;
    const W = Math.max(1, Math.round(cw || BUBBLE_BOX_REF.cw));
    const H = Math.max(1, Math.round(ch || BUBBLE_BOX_REF.ch));
    const w = Math.min(W, BUBBLE_BOX_MIN_W);
    const h = Math.min(H, BUBBLE_BOX_MIN_H);
    const x = Math.max(0, Math.min(W - w, Math.round(geo.cx - w / 2)));
    const y = Math.max(0, Math.min(H - h, Math.round((geo.cy - 53) - h / 2)));
    return { x, y, w, h };
  }

  const near4 = new Int32Array(4);

  /**
   * 4-connected components over an RGBA buffer: bbox and pixel count per blob.
   *
   * Pure on purpose (buffer + scratch in, components out) so the flood fill can be tested on a
   * hand-built image. `seen` is supplied because the caller reuses one scratch buffer: this runs
   * on every shared scan tick, and a fresh 108 KB Uint8Array per call is pure garbage pressure.
   * @param {number} w
   * @param {number} h
   * @param {Uint8Array | Uint8ClampedArray} d
   * @param {(d: Uint8Array | Uint8ClampedArray, idx: number) => boolean} match
   * @param {number} minPx
   * @param {Uint8Array} seen
   */
  function floodComponents(w, h, d, match, minPx, seen) {
    const total = w * h;
    seen.fill(0);
    /** @type {Array<{ x0: number, y0: number, x1: number, y1: number, count: number }>} */
    const out = [];
    for (let p0 = 0; p0 < total; p0++) {
      if (seen[p0] || !match(d, p0 * 4)) continue;
      const stack = [p0];
      seen[p0] = 1;
      let x0 = w, y0 = h, x1 = 0, y1 = 0, count = 0;
      while (stack.length) {
        const p = stack.pop();
        if (p === undefined) continue;
        const x = p % w, y = (p / w) | 0;
        count++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        near4[0] = x > 0 ? p - 1 : -1;
        near4[1] = x < w - 1 ? p + 1 : -1;
        near4[2] = y > 0 ? p - w : -1;
        near4[3] = y < h - 1 ? p + w : -1;
        for (let k = 0; k < 4; k++) {
          const q = near4[k];
          if (q < 0 || seen[q] || !match(d, q * 4)) continue;
          seen[q] = 1;
          stack.push(q);
        }
      }
      if (count >= minPx) out.push({ x0, y0, x1, y1, count });
    }
    return out;
  }

  /*
   * Prompt glyphs, read off the buffer bubbleInBox already holds - no second readback.
   * Measured live against real captures (3.9.33 calibration): the prompt's 3-line text is
   * SOFT (translucent grey, alpha 40-120: 17% of the inset, ~0 opaque-dark cells), while a
   * name tag's text is OPAQUE dark (26.5% at alpha>120, lum<100). The old tall-run model was
   * built for opaque caps that do not exist, so the gate is inverted: a boxed blob may tap
   * unless it carries opaque-dark text. The inset ignores the bubble's own outline.
   * Measured margins: prompt 0.002, blank pre-text frames 0.004, tag 0.265 - the 0.05 line
   * stands 10x off both sides. Fail direction is unchanged (a refused prompt still fishes
   * on the Space rung; a tapped tag opens a profile and stalls the run).
   */
  var GLYPH_OPAQUE_MAX = 0.05; // opaque-dark share above this is tag text, never prompt text

  /**
   * Classify whether a boxed white bubble holds prompt glyphs or an opaque player name tag.
   * @param {Uint8Array | Uint8ClampedArray} d
   * @param {number} w
   * @param {number} s
   * @param {number} e
   * @param {number} y0
   * @param {number} y1
   */
  function glyphMetrics(d, w, s, e, y0, y1) {
    var m = { ok: false, dark: 0, soft: 0, colored: 0 };
    var x0 = s + 2, x1 = e - 2, t0 = y0 + 2, t1 = y1 - 2;
    if (x1 <= x0 || t1 <= t0) return m;
    var area = (x1 - x0) * (t1 - t0), dark = 0, soft = 0, colored = 0;
    var stride = (w - (x1 - x0)) * 4;   // consumed inset plus the untouched right margin
    for (var y = t0, i = (t0 * w + x0) * 4; y < t1; y++, i += stride) {
      for (var xx = x0; xx < x1; xx++, i += 4) {
        var l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        if (d[i + 3] > 120 && l < 100) dark++;
        else if (d[i + 3] > 40 && l < 160) soft++;
        // Saturated dark ink is what separates the gift's purple OPEN! from a neutral name tag.
        // Counted independently of dark/soft so a colored translucent glyph still registers.
        var mx = d[i] > d[i + 1] ? (d[i] > d[i + 2] ? d[i] : d[i + 2]) : (d[i + 1] > d[i + 2] ? d[i + 1] : d[i + 2]);
        var mn = d[i] < d[i + 1] ? (d[i] < d[i + 2] ? d[i] : d[i + 2]) : (d[i + 1] < d[i + 2] ? d[i + 1] : d[i + 2]);
        if (d[i + 3] > 120 && l < 160 && mx - mn >= 40) colored++;
      }
    }
    m.dark = dark / area;
    m.soft = soft / area;
    m.colored = colored / area;
    m.ok = m.dark <= GLYPH_OPAQUE_MAX;
    return m;
  }

  const WEIGHT = /^\d+(?:\.\d+)?\s?(?:kg|g|t|lb)$/i;
  const MONEY = /^\$\s?\d[\d,]*(?:\.\d+)?$/;
  // Species names are not ASCII: the game prints `Moʻo` (U+02BB) and uses `?` in legendary
  // names such as `A Penguin?` and `Mermaid?`. Requiring letters/marks (rather than A-Z) and the
  // punctuation the card actually draws keeps those names from being consumed as the rarity word.
  const WORD = /^[\p{L}\p{N}][\p{L}\p{M}\p{N}'’ʻ&?!.:()\- ]*$/u;

  /**
   * Card strings drawn after `since`, minus the bubbles and the digit-at-a-time date.
   * @param {Array<{ t: number, s: unknown } | null | undefined>} buf
   * @param {number} since
   */
  function textSince(buf, since) {
    /** @type {string[]} */
    const raw = [];
    for (const e of buf) {
      if (!e || e.t <= since) continue;
      const s = String(e.s).trim();
      // Only the exact bubble labels are not card text. Dropping every string containing `!`
      // silently discarded any future species name with punctuation.
      if (!s || /^(cast|reel|bite)!?$/i.test(s)) continue;
      // The date is drawn one digit at a time. Keep a one-letter species word (`A`), but drop
      // bare digits and punctuation fragments.
      if (s.length < 2 && !/^\$/.test(s) && !/^\p{L}$/u.test(s)) continue;
      raw.push(s);
    }
    return raw;
  }

  /**
   * Read one card's strings. Card order is species, [rarity], weight, quality, value, then the
   * catch date drawn digit by digit. Rarity is printed only on non-common fish, so the slot is
   * resolved by position around the weight instead of by a list of tier names.
   *
   * `isKnown(name)` is the catalogue lookup. A long name is drawn in pieces when the card wraps it
   * (`Yellowstripe` + `Goatfish`, `Rocks with` + `Mussels`), so the leading pieces are joined and
   * the longest joined name the catalogue knows wins. Without a lookup the old single-word read is
   * kept, which is what the pure tests use.
   * @param {string[]} raw
   * @param {((s: string) => boolean) | null} [isTier]
   * @param {((s: string) => boolean) | null} [isKnown]
   */
  function parseCard(raw, isTier, isKnown) {
    if (!raw.length) return { why: 'empty' };                  // nothing drawn since the cursor: already logged
    let lastV = -1, prevV = -1;
    for (let i = 0; i < raw.length; i++) {
      if (MONEY.test(raw[i])) { prevV = lastV; lastV = i; }
    }
    if (lastV < 0) return { why: 'noprice' };                  // every card prints its price
    // If multiple cards piled up since F.txtAt, isolate the most recent complete card slice.
    const slice = prevV >= 0 && raw.slice(prevV + 1, lastV).some((s) => WORD.test(s) && !WEIGHT.test(s))
      ? raw.slice(prevV + 1)
      : raw;
    const wI = slice.findIndex((s) => WEIGHT.test(s));
    const vI = slice.findIndex((s) => MONEY.test(s));
    if (vI < 0) return { why: 'noprice' };
    const rec = { species: '', rarity: '', quality: '', weight: wI >= 0 ? slice[wI] : '', value: slice[vI], raw: slice };
    /** @type {Array<[number, string]>} */
    const words = [];
    for (let i = 0; i < vI; i++) {
      // A weight or price can also satisfy the broad word pattern; they are values, not names.
      if (WEIGHT.test(slice[i]) || MONEY.test(slice[i])) continue;
      if (WORD.test(slice[i])) words.push([i, slice[i]]);
    }
    if (!words.length) return { why: 'nowords' };
    let used = 1;
    rec.species = words[0][1];
    if (typeof isKnown === 'function') {
      const pre = words.filter(([i]) => wI < 0 || i < wI);
      for (let n = pre.length; n > 1; n--) {
        const name = pre.slice(0, n).map(([, s]) => s).join(' ');
        if (isKnown(name)) { rec.species = name; used = n; break; }
      }
    }
    // The slot before the weight holds the rarity on a non-common fish and the quality on a common
    // one: 'Whale Shark | Epic | 26.6t | Impressive' versus 'Lobster | Impressive | 3.36kg'. The
    // tier list is the only thing that separates them, so the caller supplies it; without one the
    // word is treated as quality, which is what the common layout needs.
    const tier = typeof isTier === 'function' ? isTier : () => false;
    for (let k = used; k < words.length; k++) {
      const [i, s] = words[k];
      if (wI >= 0 && i > wI) { if (!rec.quality) rec.quality = s; }
      else if (tier(s)) { if (!rec.rarity) rec.rarity = s; }
      else if (!rec.quality) rec.quality = s;
    }
    return { why: 'ok', rec };
  }


  /* --------------------------------------------------------- readback health ------ */
  /** How long a readback path cools down after three consecutive transient failures. */
  const READBACK_RETRY_MS = 2000;

  /**
   * A tiny state machine for one GPU readback path. It is deliberately plain data: the caller
   * owns the context and passes the clock, so the cooldown policy is testable without a canvas.
   * @returns {{ failures: number, off: boolean, permanent: boolean, reason: string | null, retryAt: number, probing: boolean, recoveries: number, ever: boolean }}
   */
  function createReadbackState() {
    return { failures: 0, off: false, permanent: false, reason: null, retryAt: 0, probing: false, recoveries: 0, ever: false };
  }

  /**
   * May this path be used now? While cooling down, only one probe is allowed at/after retryAt.
   * @param {ReturnType<typeof createReadbackState>} state
   * @param {number} nowMs
   */
  function readbackBegin(state, nowMs) {
    if (!state.off) return true;
    if (state.permanent || nowMs < state.retryAt) return false;
    state.off = false;
    state.reason = null;
    state.retryAt = 0;
    state.failures = 2;
    state.probing = true;
    return true;
  }

  /**
   * A successful read clears the failure count. A success after a cooldown probe is a recovery.
   * @param {ReturnType<typeof createReadbackState>} state
   */
  function readbackOk(state) {
    const wasProbing = !!state.probing;
    state.failures = 0;
    state.off = false;
    state.permanent = false;
    state.reason = null;
    state.retryAt = 0;
    state.probing = false;
    state.ever = true;
    if (wasProbing) state.recoveries++;
  }

  /**
   * Record a failed read. Permanent failures never retry; three transient failures cool down.
   * @param {ReturnType<typeof createReadbackState>} state
   * @param {number} nowMs
   * @param {string} reason
   * @param {{ permanent?: boolean }} [opts]
   */
  function readbackFail(state, nowMs, reason, opts) {
    const permanent = !!(opts && opts.permanent);
    state.reason = reason || 'error';
    if (permanent) {
      state.off = true;
      state.permanent = true;
      state.retryAt = 0;
      state.probing = false;
      return;
    }
    state.failures++;
    if (state.probing || state.failures >= 3) {
      state.off = true;
      state.permanent = false;
      state.retryAt = nowMs + READBACK_RETRY_MS;
      state.probing = false;
    }
  }

  /**
   * @param {ReturnType<typeof createReadbackState>} state
   * @param {number} nowMs
   * @param {string} onPath
   */
  function readbackStatus(state, nowMs, onPath) {
    const off = !!(state && state.off);
    return {
      path: off ? 'canvas2d' : (onPath || 'none'),
      reason: off ? (state.reason || 'error') : null,
      retryInMs: off && !state.permanent ? Math.max(0, Math.ceil(state.retryAt - nowMs)) : null,
      fails: state ? state.failures : 0,
      recoveries: state ? state.recoveries : 0,
      permanent: !!(state && state.permanent),
    };
  }

  return {
    cssPoint,
    flipRows,
    glRowY,
    readScaleFor,
    detectorRead,
    READBACK_RETRY_MS,
    createReadbackState,
    readbackBegin,
    readbackOk,
    readbackFail,
    readbackStatus,
    BUBBLE_BOX_REF,
    BUBBLE_BOX_MIN_W,
    BUBBLE_BOX_MIN_H,
    promptBox,
    seatPromptBox,
    floodComponents,
    GLYPH_OPAQUE_MAX,
    glyphMetrics,
    WEIGHT,
    MONEY,
    WORD,
    textSince,
    parseCard,
  };
});

// @ts-check
/* src/timing.js — pure dial spin regression, press planning, ghost/stall gates, and recovery math.
 * UMD: browser global AutoFishTiming, CommonJS require('./src/timing.js').
 */
/**
 * @param {any} root
 * @param {() => Record<string, any>} factory
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AutoFishTiming = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /**
   * Fold an angle into (-180, 180].
   * @param {number} a
   */
  function wrap180(a) {
    a = (a + 180) % 360;
    if (a < 0) a += 360;
    return a - 180;
  }

  /**
   * Least-squares spin rate over the last few DISTINCT frames.
   *
   * pts: [{ t: ms, mid: deg }] oldest -> newest. The mids are unwrapped in order so a wedge
   * crossing 0 deg does not read as a 360 deg jump. Frames older than maxAgeMs are dropped, a
   * single outlier is removed and the fit re-run. Returns null when the frames cannot define
   * a rate at all (fewer than minN survive, or they all share one timestamp).
   *
   * Why a fit: a one-frame delta behind a 0.5 deg deadband never updated at slow spin, kept a
   * stale fast value, and had to be clamped at 600 deg/s - exactly the speeds this game uses.
   * @param {Array<{ t: number, mid: number } | null | undefined> | null | undefined} pts
   * @param {Record<string, any>} [opts]
   */
  function fitOmega(pts, opts) {
    const o = opts || {};
    const maxAge = o.maxAgeMs != null ? o.maxAgeMs : 200;
    const minN = o.minN != null ? o.minN : 2;
    const minSpan = o.minSpanMs != null ? o.minSpanMs : 8;
    const limit = o.limit != null ? o.limit : 1500;
    if (!pts || pts.length < minN) return null;
    const last = pts[pts.length - 1];
    if (!last) return null;
    const nowMs = o.now != null ? o.now : last.t;
    /** @type {Array<{ t: number, mid: number }>} */
    const live = [];
    for (const p of pts) {
      if (p && isFinite(p.mid) && isFinite(p.t) && nowMs - p.t <= maxAge) live.push(p);
    }
    if (live.length < minN) return null;
    if (live[live.length - 1].t - live[0].t < minSpan) return null;

    /** @param {Array<{ t: number, m: number }>} rows */
    const slope = (rows) => {
      let st = 0, sm = 0;
      for (const r of rows) { st += r.t; sm += r.m; }
      const mt = st / rows.length, mm = sm / rows.length;
      let num = 0, den = 0;
      for (const r of rows) { const d = r.t - mt; num += d * (r.m - mm); den += d * d; }
      return den > 0 ? (num / den) * 1000 : null;      // deg per ms -> deg per s
    };
    /** @param {Array<{ t: number, mid: number }>} rows */
    const unroll = (rows) => {
      const out = [{ t: rows[0].t, m: rows[0].mid }];
      for (let i = 1; i < rows.length; i++) {
        out.push({ t: rows[i].t, m: out[i - 1].m + wrap180(rows[i].mid - rows[i - 1].mid) });
      }
      return out;
    };
    /**
     * @param {Array<{ t: number, m: number }>} rows
     * @param {number} omega
     */
    const rmsOf = (rows, omega) => {
      const t0 = rows[0].t, m0 = rows[0].m;
      let s = 0;
      for (const r of rows) { const e = r.m - (m0 + omega / 1000 * (r.t - t0)); s += e * e; }
      return Math.sqrt(s / rows.length);
    };

    let rows = unroll(live);
    let omega = slope(rows);
    if (omega == null) return null;
    let dropped = 0, rms = rmsOf(rows, omega);
    if (rows.length >= 3) {
      const t0 = rows[0].t, m0 = rows[0].m;
      let worst = 1, worstE = 0;
      for (let i = 1; i < rows.length; i++) {
        const e = Math.abs(rows[i].m - (m0 + omega / 1000 * (rows[i].t - t0)));
        if (e > worstE) { worstE = e; worst = i; }
      }
      const kept = rows.slice(0, worst).concat(rows.slice(worst + 1));
      const w2 = slope(kept);
      if (w2 != null) {
        // Drop the point when it is an outlier against the rest AND removing it makes the fit
        // materially better. A real rotation cannot improve that much, a mis-tracked arc can.
        const rms2 = rmsOf(kept, w2);
        const r = kept.map((q) => q.m - (kept[0].m + w2 / 1000 * (q.t - kept[0].t)));
        const scale = Math.max(1, Math.sqrt(r.reduce((s, v) => s + v * v, 0) / r.length));
        if (worstE > Math.max(5, 3 * scale) || rms2 < 0.6 * rms) {
          rows = kept; omega = w2; rms = rms2; dropped = 1;
        }
      }
    }
    const clamped = Math.abs(omega) > limit;
    if (clamped) omega = omega > 0 ? limit : -limit;
    return {
      omega, rms, dropped, clamped,
      n: rows.length,
      span: rows[rows.length - 1].t - rows[0].t,
    };
  }

  /**
   * Is a spin-rate estimate mature enough to trust for a FIRST press?
   *
   * The first press is the one with the least evidence: fitOmega accepts two frames 8 ms apart, so
   * an early fit can be a noisy angle track rather than a rotation. A wide slow dial forgives that;
   * a narrow (<60 deg) or fast (>=300 deg/s) dial does not - the same error is most of its window.
   * This gate waits for more points over a longer span with a tight residual before the first press.
   * @param {{ omega?: number | null, clamped?: boolean, rms?: number | null, n?: number, span?: number } | null | undefined} fit
   * @param {Record<string, any>} [o]
   */
  function fitStable(fit, o) {
    const cfg = o || {};
    if (!fit || fit.omega == null || !isFinite(fit.omega)) return false;
    if (fit.clamped) return false;
    const minN = cfg.firstPressMinN != null ? cfg.firstPressMinN : 6;
    const minSpan = cfg.firstPressMinSpanMs != null ? cfg.firstPressMinSpanMs : 150;
    const maxRms = cfg.firstPressMaxRms != null ? cfg.firstPressMaxRms : 2;
    const rms = fit.rms == null ? Infinity : fit.rms;
    return (fit.n || 0) >= minN && (fit.span || 0) >= minSpan && rms <= maxRms;
  }

  /**
   * The tracker fits the midpoint's rate, d(mid)/dt. The planner's delta is (pin - mid), so the
   * rate it needs is the negation. Converting once here is what stops a live dial from being
   * scheduled a full turn late: on 2026-11-03 a 40 deg Legendary dial logged 69 consecutive
   * 'wait' frames and never pressed.
   * @param {number | null | undefined} midOmega
   */
  function deltaOmega(midOmega) {
    if (midOmega == null || !isFinite(midOmega)) return null;
    return midOmega === 0 ? 0 : -midOmega;
  }

  /**
   * Does the first press on this dial need the stable-fit hold?
   *
   * The default is deliberately conservative: a narrow or fast dial has the least evidence at
   * lock time and the most to lose from a noisy fit. `fastFirstPress` is the opt-in escape hatch
   * for a player who would rather tap the first pass: it bypasses the hold without changing the
   * crossing planner or any later press. That trade is explicit and off by default.
   * @param {number | null | undefined} width
   * @param {number | null | undefined} omega
   * @param {Record<string, any>} [o]
   */
  function firstPressGate(width, omega, o) {
    const cfg = o || {};
    if (cfg.fastFirstPress) return false;
    return Number(width) < (cfg.firstPressMaxWidthDeg || 60) ||
      Math.abs(Number(omega) || 0) >= (cfg.firstPressFastOmega || 300);
  }

  /**
   * How long the first press may wait for a mature spin fit, in ms.
   *
   * The fixed 2500 ms ceiling is several rotations on a fast dial: at 700 deg/s a 45 deg arc is
   * under the pin for 64 ms, so "wait up to 2.5 s" means the bot visibly skips three or four
   * passes of a fish the player is watching. Measured live 2026-11-02: firstPressHeld on 9 of 18
   * dials and firstPressForced twice, on a session that was otherwise 51/51 presses accepted.
   * The budget is therefore a fraction of ONE pass, still bounded by the old ceiling for the slow
   * dials where a long, accurate fit is worth having.
   * @param {number | null | undefined} width
   * @param {number | null | undefined} omega
   * @param {Record<string, any>} [o]
   */
  function firstPressBudget(width, omega, o) {
    const cfg = o || {};
    const capMs = cfg.firstPressMaxWaitMs != null ? cfg.firstPressMaxWaitMs : 2500;
    const frac = cfg.firstPressMaxTransitFrac != null ? cfg.firstPressMaxTransitFrac : 0.4;
    const w = Number(width);
    if (!(w > 0)) return capMs;
    const om = Math.abs(Number(omega));
    if (!(om > 0)) {
      // No rate at all. A wide dial never enters the first-press gate, so keep the old ceiling
      // there; a narrow dial must not stare at a spinning wedge for 2.5 s (live 2026-11-03: a
      // 35 deg Legendary dial held 2,619 ms with zero presses). Assume the fast-dial floor and
      // hold for only a fraction of one pass.
      if (w >= (cfg.firstPressMaxWidthDeg || 60)) return capMs;
      const assumed = cfg.firstPressAssumeOmega || 300;
      return Math.min(capMs, (w / assumed) * 1000 * frac);
    }
    return Math.min(capMs, (w / om) * 1000 * frac);
  }

  /**
   * Can the first-press hold possibly mature before its budget runs out?
   *
   * The gate only clears once the fit has firstPressMinSpanMs (150 ms) of history. A budget
   * shorter than that can never reach it: the hold would expire and press on the same two-point
   * fit it had at the lock, having only delayed the press. Measured live 2026-11-18: 37 dials
   * held and 37 forced - every hold was wasted - so a budget that cannot fit the fit is skipped.
   * @param {number} budgetMs
   * @param {Record<string, any>} [o]
   */
  function firstPressCanMature(budgetMs, o) {
    const need = o && o.firstPressMinSpanMs != null ? o.firstPressMinSpanMs : 150;
    return budgetMs >= need;
  }

  /**
   * Record the dial's single force event. `firstPressForced` counts all forced first presses;
   * `firstPressHeldForced` is the subset the first-press gate had held first. A held dial that
   * matures never reaches this marker and stays counted by `firstPressHeld` alone.
   * @param {Record<string, any> | null | undefined} stats
   * @param {Record<string, any> | null | undefined} geo
   */
  function markFirstPressForced(stats, geo) {
    if (!stats || !geo || geo._firstForced) return false;
    geo._firstForced = true;
    stats.firstPressForced = (stats.firstPressForced || 0) + 1;
    if (geo._firstHeld) stats.firstPressHeldForced = (stats.firstPressHeldForced || 0) + 1;
    return true;
  }

  /**
   * Read-only snapshot of a cast-prompt loss. Deliberately does not call bubbleConfirmed():
   * that helper updates F.bubblePrev, and logging must not change what the next tap sees.
   * `promptChannel` is the detector channel (box/anywhere), not the CAST!/REEL! text.
   * @param {Record<string, any> | null | undefined} b
   * @param {number} t
   * @param {Record<string, any> | null | undefined} [prev]
   * @param {boolean} [cardPending]
   */
  function lossDiagnostics(b, t, prev, cardPending) {
    if (!b) return { promptChannel: null, glyph: null, confirmed: false, x: null, y: null, w: null, h: null, catchCardPending: !!cardPending };
    const p = prev || null;
    // Same 12 px / 2 s window as bubbleConfirmed().
    const same = !!p && Math.abs(p.x - b.cx) <= 12 && Math.abs(p.y - b.cy) <= 12 && (t - p.at) <= 2000;
    const confirmed = b.via !== "anywhere" && b.glyph !== false && same &&
      !(p.blockedUntil && t < p.blockedUntil) && (p.n || 0) + 1 >= 2;
    return {
      promptChannel: b.via === "anywhere" ? "anywhere" : "box",
      glyph: b.glyph === true,
      confirmed: !!confirmed,
      x: b.cx != null ? b.cx : null,
      y: b.cy != null ? b.cy : null,
      w: b.w != null ? b.w : null,
      h: b.h != null ? b.h : null,
      catchCardPending: !!cardPending,
    };
  }

  /**
   * How long to wait before the next whole-surface dial recovery pass, in ms.
   *
   * Measured live 2026-11-02 (3.9.10): one recovery pass is a ~257k-test annulus sweep costing
   * 250-300 ms, and it ran every 900 ms whenever nothing was locked - i.e. every second while the
   * character simply waited for a bite. Pausing the core made the stalls disappear entirely
   * (143.8 fps, 0 long tasks), which is how it was attributed. A wrong hint is a per-CAST problem,
   * not a per-second one: the cadence doubles after each fruitless pass and a cast resets it.
   * @param {number} fail
   * @param {Record<string, any>} [o]
   */
  function dialFallbackWait(fail, o) {
    const cfg = o || {};
    const base = cfg.dialFallbackThrottleMs != null ? cfg.dialFallbackThrottleMs : 900;
    const cap = cfg.dialFallbackMaxMs != null ? cfg.dialFallbackMaxMs : 6000;
    const n = Math.max(0, Math.min(8, Number(fail) || 0));
    return Math.min(cap, base * Math.pow(2, n));
  }

  /**
   * Is this zero-press dial a fading ring rather than a fish?
   *
   * A real unpressed dial stays up for about 15.9 s. The narrow ghosts measured live 2026-11-03
   * lasted only ~2.7 s and shrank from 40 to 30 deg. The old test only caught a ring that barely
   * moved, but these drift ~35 deg while fading, so they were counted as skipped fish and
   * re-locked. A short, narrow, shrinking dial is a ghost; a long-lived one is not.
   * @param {Record<string, any> | null | undefined} st
   * @param {Record<string, any>} [o]
   */
  function dialGhost(st, o) {
    const s = st || {};
    const cfg = o || {};
    if ((Number(s.presses) || 0) > 0) return false;
    const travel = Math.abs(Number(s.travel) || 0);
    if (travel < (cfg.ghostTravelDeg != null ? cfg.ghostTravelDeg : 15)) return true;
    const held = Number(s.heldMs);
    const width = Number(s.width);
    const shrink = Number(s.widthShrink);
    const maxHeld = cfg.ghostMaxMs != null ? cfg.ghostMaxMs : 5000;
    const maxWidth = cfg.ghostMaxWidthDeg != null ? cfg.ghostMaxWidthDeg : 60;
    const minShrink = cfg.ghostMinShrinkDeg != null ? cfg.ghostMinShrinkDeg : 5;
    return held >= 0 && held < maxHeld && width > 0 && width < maxWidth && shrink >= minShrink;
  }

  /**
   * Is this close a stalled ring rather than a press miss or a fade?
   *
   * A stuck waiting-for-result ring stays up for 10-13 s after a press the game never settled, and
   * closeDial used to score it as a miss (press older than hitMs) or a ghost (no spin measured,
   * travel < 15). Opt-in stallDialMs names that ring instead. Narrow only: a genuinely missed wide
   * dial reaches its 15.9 s timeout in the same shape. 0 (the default) keeps the old verdicts.
   * @param {Record<string, any> | null | undefined} st
   * @param {Record<string, any>} [o]
   */
  function dialStalled(st, o) {
    const s = st || {};
    const cfg = o || {};
    const stallMs = Number(cfg.stallDialMs) || 0;
    if (!(stallMs > 0)) return false;
    const width = Number(s.width) || 0;
    if (!(width > 0 && width < (cfg.ghostMaxWidthDeg || 60))) return false;   // narrow only
    const held = Number(s.heldMs);
    if (!(held >= stallMs)) return false;
    const presses = Number(s.presses) || 0;
    if (presses === 0) return !!s.ghost;          // only a fade-shaped ring can be rescued from 'ghost'
    const since = s.sincePress;
    return since != null && since > (cfg.hitMs || 1500);
  }

  /**
   * A narrow ring blinks: the rim sampler loses a thin wedge for a few frames while the pin
   * keeps turning underneath, and the bad-sample branch would call that a ghost and lose the
   * fish (live: two 40 deg dials, spin 50-140 deg/s, zero presses, both fish gone - the 85%).
   * A fade - the thing the ghost rule is for - sits still, so a FRESH non-zero spin estimate
   * tells them apart. The witness is already on the lock: the sampler freezes geo._om/_mt at
   * the last valid frame, so no new state is kept and staleness expires the hold on its own.
   * A solved dial never reaches here (it has presses). _om is the midpoint rate; the planner
   * uses its negation, and only the magnitude matters here.
   * @param {Record<string, any> | null | undefined} geo
   * @param {number} t
   */
  function spinAlive(geo, t) {
    if (!geo || !(geo.width > 0 && geo.width < 60)) return false;   // narrow: the gate's own band
    const om = geo._om;
    if (om == null || !isFinite(om) || Math.abs(om) <= 20) return false;   // still or unmeasured
    return (t - (geo._mt || 0)) < 1000;   // blind frames are ms-scale; then the ghost rule decides
  }

  /**
   * Is a lock candidate the same fading circle we just ghosted? A short cooldown stops the memo
   * and the next scan from re-locking the same ring; a real triangle at the same circle widens the
   * arc (live: 30-40 deg ghost, 70 deg real dial), so a width jump is allowed through.
   * @param {Record<string, any> | null | undefined} g
   * @param {number | null | undefined} width
   * @param {number} at
   * @param {Record<string, any> | null | undefined} ghost
   * @param {Record<string, any>} [o]
   */
  function ghostBlocked(g, width, at, ghost, o) {
    if (!g || !ghost || !(at < ghost.until)) return false;
    const cfg = o || {};
    const maxPx = cfg.ghostCirclePx != null ? cfg.ghostCirclePx : 10;
    const maxR = cfg.ghostRadiusPx != null ? cfg.ghostRadiusPx : 8;
    const maxDw = cfg.ghostWidthDeg != null ? cfg.ghostWidthDeg : 12;
    const dx = Math.abs(Number(g.cx) - Number(ghost.cx));
    const dy = Math.abs(Number(g.cy) - Number(ghost.cy));
    const dr = Math.abs(Number(g.R) - Number(ghost.R));
    const dw = Math.abs((Number(width) || 0) - (Number(ghost.width) || 0));
    return dx <= maxPx && dy <= maxPx && dr <= maxR && dw <= maxDw;
  }

  /**
   * Decide what this frame should do about the dial.
   *
   * st: { t, delta, width, omega, armed, pendingAt }
   *     delta  signed degrees from the wedge midpoint to the pin (0 = aligned)
   *     armed  no press has been sent for this rotation yet
   * o:  { trigger, midDeg, marginDeg, leadMs, biasMs, horizonMs, replanMs, minOmega }
   *
   * Returns { press, armAt, at, cancel, pred, win, reason }.
   * @param {Record<string, any>} st
   * @param {Record<string, any>} [o]
   */
  function planPress(st, o) {
    const cfg = o || {};
    const lead = (cfg.leadMs || 0) / 1000;
    const bias = (cfg.biasMs || 0) / 1000;
    const minOmega = cfg.minOmega != null ? cfg.minOmega : 8;          // deg/s
    const horizon = cfg.horizonMs != null ? cfg.horizonMs : 40;
    const replan = cfg.replanMs != null ? cfg.replanMs : 8;
    const midDeg = cfg.midDeg != null ? cfg.midDeg : 6;
    const margin = cfg.marginDeg != null ? cfg.marginDeg : 4;
    const half = (st.width || 0) / 2;
    const win = cfg.trigger === 'angle' || !half ? midDeg : Math.max(midDeg, half - margin);
    const delta = st.delta == null ? wrap180(0 - (st.mid || 0)) : st.delta;
    const omega = isFinite(st.omega) ? st.omega : null;
    const pred = omega == null ? delta : wrap180(delta + omega * lead);
    /** @type {{ delta: number, pred: number, win: number, press: boolean, armAt: number | null, at: number | null, cancel: boolean, reason: string }} */
    const out = { delta, pred, win, press: false, armAt: null, at: null, cancel: false, reason: '' };

    if (omega == null || Math.abs(omega) < minOmega) {
      out.reason = 'static';
      out.cancel = true;
      out.press = !!st.armed && Math.abs(pred) <= win;
      return out;
    }

    const degPerMs = omega / 1000;
    const period = 360 / Math.abs(degPerMs);
    let toJudge = -delta / degPerMs;                       // ms until midpoint reaches the pin
    toJudge = ((toJudge % period) + period) % period;      // next occurrence, >= 0
    const dispatchAt = st.t + toJudge - (lead + bias) * 1000;
    const wait = dispatchAt - st.t;

    if (!st.armed) {
      out.reason = 'disarmed';
      out.cancel = true;
      return out;
    }
    const insideNowMs = cfg.insideNowMs != null ? cfg.insideNowMs : 60;
    if (cfg.trigger !== 'angle' && st.armed && toJudge > insideNowMs &&
        Math.abs(delta) <= win && Math.abs(pred) <= win) {
      out.reason = 'inside-now';
      out.cancel = true;
      out.press = true;
      return out;
    }
    if (wait <= 0) {
      const inside = Math.abs(pred) <= win;
      out.reason = inside ? 'now-inside' : 'now-outside';
      out.cancel = true;
      out.press = inside;
      return out;
    }
    if (wait <= horizon) {
      const keep = st.pendingAt != null && Math.abs(st.pendingAt - dispatchAt) <= replan;
      out.reason = 'schedule';
      out.at = dispatchAt;
      out.cancel = !keep;
      out.armAt = keep ? null : dispatchAt;
      return out;
    }
    out.reason = 'wait';
    out.cancel = true;
    return out;
  }

  /**
   * Next probe offset (ms) from a bias-sweep config; 0 when the sweep is off.
   * @param {Record<string, any> | null | undefined} cfg
   * @param {number} i
   */
  function sweepBias(cfg, i) {
    if (!cfg) return 0;
    let list = cfg.biases;
    if (!list || !list.length) {
      const min = cfg.min != null ? cfg.min : -60;
      const max = cfg.max != null ? cfg.max : 60;
      const step = cfg.step || 15;
      list = [];
      for (let b = min; b <= max + 1e-9; b += step) list.push(Math.round(b));
    }
    return list[((i % list.length) + list.length) % list.length];
  }

  /**
   * Detect whether a newly measured wedge indicates a freshly spawned triangle after a press.
   * @param {Record<string, any> | null | undefined} press
   * @param {Record<string, any>} s
   * @param {number | null | undefined} [blinks]
   * @param {Record<string, any>} [o]
   */
  function newTriangle(press, s, blinks, o) {
    if (!press) return true;                       // first press of the lock
    const opts = o || {};
    if ((blinks || 0) >= (opts.blinkFrames || 2)) return true;   // the ring blinked out: new spawn
    if (press.width != null && s.width != null &&
        Math.abs(Number(s.width) - Number(press.width)) >= (opts.widthJumpDeg || 3)) return true;
    if (press.delta != null && s.delta != null && s.t != null && press.t != null) {
      const dt = Math.max(0, (s.t - press.t) / 1000);
      const predicted = Number(press.delta) + (s.omega || 0) * dt;
      if (Math.abs(wrap180(Number(s.delta) - predicted)) > (opts.jumpDeg || 25)) return true;
    }
    return false;
  }

  /**
   * May this frame re-arm the press gate?
   * @param {unknown} proven
   * @param {number} presses
   * @param {number} [max]
   */
  function rearmReady(proven, presses, max) {
    return !!proven && presses < (max || 12);
  }

  /**
   * Speed band a press is scored in.
   * @param {number | null | undefined} omega
   */
  function omegaBand(omega) {
    const a = Math.abs(omega || 0);
    if (a < 150) return 'slow';
    if (a < 300) return 'mid';
    if (a < 500) return 'fast';
    return 'blur';
  }

  /**
   * Dial-width bands.
   * @param {number | null | undefined} width
   */
  function widthBand(width) {
    const w = Number(width);
    if (!isFinite(w) || w <= 0) return 'unknown';
    if (w < 60) return 'narrow';
    if (w < 100) return 'mid';
    if (w < 140) return 'wide';
    return 'full';
  }

  /**
   * Is this solid panel the catch card, or a piece of reel UI that looks like one?
   * @param {{ w: number, ink: number } | null | undefined} m
   * @param {Record<string, any>} [o]
   */
  function cardShapeOk(m, o) {
    const cfg = o || {};
    const minW = cfg.minW != null ? cfg.minW : 260;
    const maxInk = cfg.maxInk != null ? cfg.maxInk : 0.46;
    if (!m) return { card: false, why: 'none' };
    if (!(m.w >= minW)) return { card: false, why: 'narrow' };
    if (!(m.ink < maxInk)) return { card: false, why: 'inky' };
    return { card: true, why: 'ok' };
  }

  /**
   * Measure opaque dark-ink and bright-white ratios on a card RGBA snapshot so we can tell
   * a white pop-in flash frame apart from a settled catch card.
   * @param {{ w: number, h: number, d: Uint8Array | Uint8ClampedArray } | null | undefined} r
   */
  function cardInkMetrics(r) {
    if (!r || !r.d || !r.w || !r.h) return null;
    const d = r.d, n = r.w * r.h;
    if (!n || d.length < n * 4) return null;
    let dark = 0, white = 0, cream = 0, opaque = 0;
    for (let p = 0, i = 0; p < n; p++, i += 4) {
      if (d[i + 3] > 120) {
        opaque++;
        const rr = d[i], gg = d[i + 1], bb = d[i + 2];
        if (0.299 * rr + 0.587 * gg + 0.114 * bb < 150) dark++;
        if (rr >= 225 && gg >= 225 && bb >= 225) white++;
        if (rr >= 215 && gg >= 195 && bb >= 150 && bb <= 230 && (rr - bb) >= 12) cream++;
      }
    }
    if (!opaque) return { dark: 0, white: 0, cream: 0, opaqueFrac: 0 };
    return { dark: dark / opaque, white: white / opaque, cream: cream / opaque, opaqueFrac: opaque / n };
  }

  /**
   * Wait until the catch card exits lofi.town's initial white-flash and mid-flip frames
   * (requiring opaque surface, low white flash, dark ink/art, and card parchment cream)
   * before taking a trophy screenshot.
   * @param {{ w?: number, h?: number, d?: Uint8Array | Uint8ClampedArray, dark?: number, white?: number, cream?: number, opaqueFrac?: number } | null | undefined} input
   * @param {{ minOpaque?: number, maxWhite?: number, minDark?: number, minCream?: number }} [o]
   */
  function isCardSettled(input, o) {
    const m = input && input.d ? cardInkMetrics(/** @type {any} */ (input)) : input;
    if (!m || typeof m.opaqueFrac !== 'number') return false;
    const cfg = o || {};
    const minOpaque = cfg.minOpaque != null ? cfg.minOpaque : 0.20;
    const maxWhite = cfg.maxWhite != null ? cfg.maxWhite : 0.25;
    const minDark = cfg.minDark != null ? cfg.minDark : 0.045;
    const minCream = cfg.minCream != null ? cfg.minCream : 0.11;
    if (m.opaqueFrac < minOpaque) return false;
    if ((m.white || 0) >= maxWhite) return false;
    if ((m.dark || 0) < minDark) return false;
    if (m.cream != null && m.cream < minCream) return false;
    return true;
  }

  /**
   * The minimum evidence that a frame is a catch card at all rather than a transparent hole or
   * a white pop-in flash: some opaque surface and not mostly pure white. The ink gates belong to
   * isCardSettled; a capture that misses those can still be stored as a flagged late fallback
   * when this passes.
   * @param {{ w?: number, h?: number, d?: Uint8Array | Uint8ClampedArray, white?: number, opaqueFrac?: number, cream?: number }} [input]
   * @param {{ minOpaque?: number, maxWhite?: number }} [o]
   */
  function isCardFramePlausible(input, o) {
    const m = input && input.d ? cardInkMetrics(/** @type {any} */ (input)) : input;
    if (!m || typeof m.opaqueFrac !== 'number') return false;
    const cfg = o || {};
    const minOpaque = cfg.minOpaque != null ? cfg.minOpaque : 0.20;
    const maxWhite = cfg.maxWhite != null ? cfg.maxWhite : 0.25;
    if (m.opaqueFrac < minOpaque) return false;
    if ((m.white || 0) >= maxWhite) return false;
    return true;
  }

  function innerCardBox(box, frac) {
    if (!box || !box.w || !box.h) return null;
    const f = Math.max(0.1, Math.min(1, frac != null ? frac : 0.6));
    const w = Math.max(1, Math.round(box.w * f));
    const h = Math.max(1, Math.round(box.h * f));
    const x = Math.round(box.x + (box.w - w) * 0.5);
    const y = Math.round(box.y + (box.h - h) * 0.5);
    return { x, y, w, h };
  }

  function stripCardScrim(r, o) {
    if (!r || !r.d || !r.w || !r.h) return null;
    const w = r.w | 0, h = r.h | 0, n = w * h;
    if (n <= 0 || r.d.length < n * 4) return null;
    const cfg = o || {};
    const maxAlpha = cfg.maxAlpha != null ? cfg.maxAlpha : 235;
    const maxRgb = cfg.maxRgb != null ? cfg.maxRgb : 24;
    const pad = Math.max(0, (cfg.pad != null ? cfg.pad : 8) | 0);
    const out = new Uint8ClampedArray(n * 4);
    out.set(r.d.length === n * 4 ? r.d : r.d.subarray(0, n * 4));
    // Every dark translucent pixel is the game's dim layer or the card's own drop shadow,
    // never card art: art and card outlines are opaque. Clearing only the border-connected
    // ones left enclosed shadows behind, which read as a black patch inside antlers, fins
    // or any other art that rings a gap (live Fish-Deer: rgba(0,0,0,191), 3,588 px).
    let scrimPixels = 0;
    for (let p = 0; p < n; p++) {
      const i = p * 4;
      const a = out[i + 3];
      if (a <= 8) continue;
      if (a < maxAlpha && out[i] < maxRgb && out[i + 1] < maxRgb && out[i + 2] < maxRgb) {
        out[i] = 0;
        out[i + 1] = 0;
        out[i + 2] = 0;
        out[i + 3] = 0;
        scrimPixels++;
      }
    }

    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (out[(y * w + x) * 4 + 3] > 0) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX || maxY < minY) return null;

    const cx = Math.max(0, minX - pad);
    const cy = Math.max(0, minY - pad);
    const cr = Math.min(w, maxX + 1 + pad);
    const cb = Math.min(h, maxY + 1 + pad);
    const cw = cr - cx, ch = cb - cy;
    const trimmed = new Uint8ClampedArray(cw * ch * 4);
    for (let y = 0; y < ch; y++) {
      const srcStart = ((cy + y) * w + cx) * 4;
      trimmed.set(out.subarray(srcStart, srcStart + cw * 4), y * cw * 4);
    }
    return {
      d: trimmed, w: cw, h: ch,
      crop: { x: cx, y: cy, w: cw, h: ch },
      stats: { scrimPixels, maxAlpha, maxRgb },
    };
  }

  /**
   * Remove detached FX from a scrim-stripped catch card.
   *
   * The live 3.9.74 store had 37 PNGs, all carrying detached sparkle components (max 216 px).
   * A frame/bbox mask cannot remove the Sun Fish sparkle
   * that sits inside the card's bbox, so keep the largest opaque component plus any component at
   * least minFrac of it, clear the rest, and trim to the surviving bounds. This preserves large
   * detached art while dropping sparkle-sized blobs.
   * @param {{ d?: Uint8Array | Uint8ClampedArray, w?: number, h?: number } | null | undefined} r
   * @param {{ minFrac?: number, minAlpha?: number, pad?: number }} [o]
   */
  function stripCardSpecks(r, o) {
    if (!r || !r.d || !r.w || !r.h) return null;
    const w = r.w | 0, h = r.h | 0, n = w * h;
    if (n <= 0 || r.d.length < n * 4) return null;
    const cfg = o || {};
    const minFrac = Math.max(0, Math.min(1, cfg.minFrac != null ? cfg.minFrac : 0.01));
    const minAlpha = cfg.minAlpha != null ? cfg.minAlpha : 16;
    const pad = Math.max(0, (cfg.pad != null ? cfg.pad : 8) | 0);
    const d = new Uint8ClampedArray(n * 4);
    d.set(r.d.length === n * 4 ? r.d : r.d.subarray(0, n * 4));
    const comp = new Int32Array(n);
    const stack = new Int32Array(n);
    const areas = [0];
    let largest = 0, largestArea = 0;

    for (let p = 0; p < n; p++) {
      if (comp[p] || d[p * 4 + 3] <= minAlpha) continue;
      const id = areas.length;
      areas.push(0);
      comp[p] = id;
      let head = 0, tail = 1, area = 0;
      stack[0] = p;
      while (head < tail) {
        const at = stack[head++];
        area++;
        const x = at % w, y = (at - x) / w;
        if (x > 0) { const q = at - 1; if (!comp[q] && d[q * 4 + 3] > minAlpha) { comp[q] = id; stack[tail++] = q; } }
        if (x + 1 < w) { const q = at + 1; if (!comp[q] && d[q * 4 + 3] > minAlpha) { comp[q] = id; stack[tail++] = q; } }
        if (y > 0) { const q = at - w; if (!comp[q] && d[q * 4 + 3] > minAlpha) { comp[q] = id; stack[tail++] = q; } }
        if (y + 1 < h) { const q = at + w; if (!comp[q] && d[q * 4 + 3] > minAlpha) { comp[q] = id; stack[tail++] = q; } }
      }
      areas[id] = area;
      if (area > largestArea) { largestArea = area; largest = id; }
    }
    if (!largestArea) return null;

    const threshold = largestArea * minFrac;
    const keep = new Uint8Array(areas.length);
    let kept = 0, removed = 0, maxRemoved = 0;
    for (let id = 1; id < areas.length; id++) {
      const on = id === largest || areas[id] >= threshold;
      keep[id] = on ? 1 : 0;
      if (on) kept++;
      else { removed++; if (areas[id] > maxRemoved) maxRemoved = areas[id]; }
    }

    for (let p = 0; p < n; p++) {
      const id = comp[p];
      if (!id || keep[id]) continue;
      const i = p * 4;
      d[i] = 0; d[i + 1] = 0; d[i + 2] = 0; d[i + 3] = 0;
    }

    // A sparkle can touch the card border and still be one alpha component. Erode the
    // solid card by two pixels; what survives as a small, warm, edge-adjacent island is FX,
    // not card art. The threshold is deliberately tiny so fins and card trim stay intact.
    let edgeSpecks = 0, edgePixels = 0;
    const coreR = 2;
    const edgeMax = 256;
    const core = new Uint8Array(n);
    const coreAt = new Int32Array(n);
    const coreAreas = [0];
    for (let y = coreR; y < h - coreR; y++) {
      for (let x = coreR; x < w - coreR; x++) {
        const p = y * w + x;
        if (d[p * 4 + 3] <= minAlpha) continue;
        let solid = true;
        for (let dy = -coreR; dy <= coreR && solid; dy++) {
          for (let dx = -coreR; dx <= coreR; dx++) {
            if (d[(p + dy * w + dx) * 4 + 3] <= minAlpha) { solid = false; break; }
          }
        }
        if (solid) core[p] = 1;
      }
    }
    let largestCore = 0;
    for (let p = 0; p < n; p++) {
      if (coreAt[p] || !core[p]) continue;
      const id = coreAreas.length;
      coreAreas.push(0);
      coreAt[p] = id;
      let head = 0, tail = 1;
      stack[0] = p;
      while (head < tail) {
        const at = stack[head++];
        const x = at % w, y = (at - x) / w;
        coreAreas[id]++;
        if (x > 0) { const q = at - 1; if (!coreAt[q] && core[q]) { coreAt[q] = id; stack[tail++] = q; } }
        if (x + 1 < w) { const q = at + 1; if (!coreAt[q] && core[q]) { coreAt[q] = id; stack[tail++] = q; } }
        if (y > 0) { const q = at - w; if (!coreAt[q] && core[q]) { coreAt[q] = id; stack[tail++] = q; } }
        if (y + 1 < h) { const q = at + w; if (!coreAt[q] && core[q]) { coreAt[q] = id; stack[tail++] = q; } }
      }
      if (coreAreas[id] > coreAreas[largestCore]) largestCore = id;
    }

    if (largestCore) {
      const body = new Uint8Array(n);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (coreAt[y * w + x] !== largestCore) continue;
          for (let dy = -coreR; dy <= coreR; dy++) {
            for (let dx = -coreR; dx <= coreR; dx++) {
              const nx = x + dx, ny = y + dy;
              if (nx >= 0 && nx < w && ny >= 0 && ny < h) body[ny * w + nx] = 1;
            }
          }
        }
      }

      const warmAt = new Int32Array(n);
      const warmClear = new Uint8Array(n + 1);
      const warm = new Uint8Array(n);
      for (let p = 0; p < n; p++) {
        if (d[p * 4 + 3] <= minAlpha) continue;
        const r = d[p * 4], g = d[p * 4 + 1], b = d[p * 4 + 2];
        if (r >= 200 && g >= 50 && g <= 180 && b < 130 && r - g >= 60 && g - b >= 15 && r - b >= 100) warm[p] = 1;
      }
      let warmCount = 0;
      for (let p0 = 0; p0 < n; p0++) {
        if (warmAt[p0] || !warm[p0]) continue;
        const id = ++warmCount;
        let area = 0, outside = 0, main = 0, touches = false;
        let head = 0, tail = 1;
        warmAt[p0] = id;
        stack[0] = p0;
        while (head < tail) {
          const at = stack[head++];
          const x = at % w, y = (at - x) / w;
          area++;
          if (!body[at]) outside++;
          if (comp[at] === largest) main++;
          if (!touches) {
            for (let dy = -1; dy <= 1 && !touches; dy++) {
              for (let dx = -1; dx <= 1; dx++) {
                const nx = x + dx, ny = y + dy;
                if (nx < 0 || nx >= w || ny < 0 || ny >= h || d[(ny * w + nx) * 4 + 3] <= minAlpha) { touches = true; break; }
              }
            }
          }
          if (x > 0) { const q = at - 1; if (!warmAt[q] && warm[q]) { warmAt[q] = id; stack[tail++] = q; } }
          if (x + 1 < w) { const q = at + 1; if (!warmAt[q] && warm[q]) { warmAt[q] = id; stack[tail++] = q; } }
          if (y > 0) { const q = at - w; if (!warmAt[q] && warm[q]) { warmAt[q] = id; stack[tail++] = q; } }
          if (y + 1 < h) { const q = at + w; if (!warmAt[q] && warm[q]) { warmAt[q] = id; stack[tail++] = q; } }
        }
        if (area <= edgeMax && main === area && outside * 5 >= area && touches) {
          warmClear[id] = 1;
          edgeSpecks++;
          edgePixels += area;
        }
      }
      // Classify every warm component before clearing any. Clearing a sparkle first can
      // expose a diagonally adjacent card detail that was opaque during classification.
      if (edgeSpecks) {
        for (let p = 0; p < n; p++) {
          if (!warmAt[p] || !warmClear[warmAt[p]]) continue;
          const i = p * 4;
          d[i] = 0; d[i + 1] = 0; d[i + 2] = 0; d[i + 3] = 0;
        }
      }
    }

    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        if (d[p * 4 + 3] <= 0) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    if (maxX < minX || maxY < minY) return null;

    const cx = Math.max(0, minX - pad);
    const cy = Math.max(0, minY - pad);
    const cr = Math.min(w, maxX + 1 + pad);
    const cb = Math.min(h, maxY + 1 + pad);
    const cw = cr - cx, ch = cb - cy;
    const out = new Uint8ClampedArray(cw * ch * 4);
    for (let y = 0; y < ch; y++) {
      const srcStart = ((cy + y) * w + cx) * 4;
      out.set(d.subarray(srcStart, srcStart + cw * 4), y * cw * 4);
    }
    return {
      d: out, w: cw, h: ch,
      crop: { x: cx, y: cy, w: cw, h: ch },
      stats: { components: areas.length - 1, kept, removed, largest: largestArea, maxRemoved, minFrac, edgeSpecks, edgePixels },
    };
  }

  /**
   * Expand a detected catch-card rect with asymmetrical headroom so oversized Legendary/Secret
   * artwork (fins, wings, tails) is captured intact without exceeding canvas bounds.
   * @param {Rect | null | undefined} box
   * @param {number} cw
   * @param {number} ch
   * @param {number} [extra] additional headroom as a fraction of the card size
   */
  function padCardBox(box, cw, ch, extra) {
    if (!box || !cw || !ch) return null;
    const grow = typeof extra === 'number' && isFinite(extra) ? Math.max(0, extra) : 0;
    const px = Math.round(box.w * (0.30 + grow));
    const pt = Math.round(box.h * (0.36 + grow));
    const pb = Math.round(box.h * (0.26 + grow));
    const x = Math.max(0, Math.round(box.x - px));
    const y = Math.max(0, Math.round(box.y - pt));
    const right = Math.min(cw, Math.round(box.x + box.w + px));
    const bottom = Math.min(ch, Math.round(box.y + box.h + pb));
    const w = right - x;
    const h = bottom - y;
    return w > 0 && h > 0 ? { x, y, w, h } : null;
  }

  /**
   * Plan the canvas for a canonical capture aspect: a narrower image gains transparent side bars
   * and a wider one gains top/bottom bars, so every stored PNG shares one frame while the art
   * keeps its own proportions (never cropped, never stretched).
   * @param {number} w
   * @param {number} h
   * @param {number} [aspect] width / height; defaults to 4:5
   */
  function fitCardAspect(w, h, aspect) {
    const iw = Math.round(Number(w) || 0);
    const ih = Math.round(Number(h) || 0);
    if (!(iw > 0) || !(ih > 0)) return null;
    const a = typeof aspect === 'number' && isFinite(aspect) && aspect > 0 ? aspect : 0.8;
    const cur = iw / ih;
    if (Math.abs(cur - a) < 1e-9) return { w: iw, h: ih, x: 0, y: 0 };
    if (cur < a) {
      const ow = Math.max(iw, Math.round(ih * a));
      return { w: ow, h: ih, x: Math.floor((ow - iw) / 2), y: 0 };
    }
    const oh = Math.max(ih, Math.round(iw / a));
    return { w: iw, h: oh, x: 0, y: Math.floor((oh - ih) / 2) };
  }

  /**
   * Did opaque artwork reach a source edge? A cleaned crop includes an 8px transparent
   * pad, so its bounding box may touch the source edge even when the fish itself has a
   * visible margin. Inspect alpha on the crop edge that coincides with the source edge;
   * transparent scrim padding must not be mistaken for a clipped fish.
   * @param {{ d?: Uint8Array | Uint8ClampedArray, w?: number, h?: number, crop?: { x: number, y: number, w: number, h: number } | null } | null | undefined} clean
   * @param {number} sourceW
   * @param {number} sourceH
   */
  function captureCropTouchesEdge(clean, sourceW, sourceH) {
    if (!clean || !clean.w || !clean.h || !clean.crop) return true;
    const d = clean.d;
    if (!d) return true;
    const crop = clean.crop;
    const cw = clean.w | 0, ch = clean.h | 0;
    if (!sourceW || !sourceH || cw <= 0 || ch <= 0 || d.length < cw * ch * 4) return true;
    if (crop.x < 0 || crop.y < 0 || crop.w !== cw || crop.h !== ch ||
      crop.x + crop.w > sourceW || crop.y + crop.h > sourceH) return true;
    const alpha = (x, y) => d[(y * cw + x) * 4 + 3];
    if (crop.x === 0) {
      for (let y = 0; y < ch; y++) if (alpha(0, y) > 0) return true;
    }
    if (crop.y === 0) {
      for (let x = 0; x < cw; x++) if (alpha(x, 0) > 0) return true;
    }
    if (crop.x + crop.w === sourceW) {
      for (let y = 0; y < ch; y++) if (alpha(cw - 1, y) > 0) return true;
    }
    if (crop.y + crop.h === sourceH) {
      for (let x = 0; x < cw; x++) if (alpha(x, ch - 1) > 0) return true;
    }
    return false;
  }

  /**
   * Did the game accept that press?
   * st: { press, s, blinks, opts, graceMs } -> { verdict: 'none'|'pending'|'accepted'|'rejected' }
   * @param {Record<string, any> | null | undefined} st
   */
  function pressOutcome(st) {
    const w = st || {};
    if (!w.press) return { verdict: 'none' };
    const o = w.opts || {};
    const grace = w.graceMs != null ? w.graceMs : (o.pressGraceMs != null ? o.pressGraceMs : 250);
    if (!w.s) return { verdict: 'pending' };
    if (newTriangle(w.press, w.s, w.blinks, o)) return { verdict: 'accepted' };
    if (isFinite(w.press.t) && isFinite(w.s.t) && w.s.t - w.press.t >= grace) return { verdict: 'rejected' };
    return { verdict: 'pending' };
  }

  /**
   * What to do on the N-th fruitless attempt to make a cast happen (N counts from 1).
   * @param {number} n
   */
  function castRecovery(n) {
    const i = Math.floor(n) || 0;
    if (i <= 1) return { tap: true, space: false, walk: false };   // the normal path: click the bubble
    return { tap: true, space: true, walk: false };                // click and the keybind together
  }

  /**
   * Cumulative counters -> rates, so the perf probe reports ms/s and frame share.
   * @param {Record<string, number>} calls
   * @param {Record<string, number>} totals
   * @param {number} uptimeMs
   */
  function perfRates(calls, totals, uptimeMs) {
    const secs = uptimeMs > 0 ? uptimeMs / 1000 : 0;
    /** @type {Record<string, any>} */
    const out = {};
    for (const key of Object.keys(totals)) {
      const ms = totals[key] || 0;
      const n = calls[key] || 0;
      const msPerSec = secs ? ms / secs : null;
      out[key] = {
        callsPerSec: secs ? n / secs : null,
        msPerCall: n ? ms / n : null,
        msPerSec,
        share: msPerSec == null ? null : msPerSec / 1000,
      };
    }
    return out;
  }

  return {
    wrap180,
    fitOmega,
    fitStable,
    deltaOmega,
    firstPressGate,
    firstPressBudget,
    firstPressCanMature,
    markFirstPressForced,
    lossDiagnostics,
    dialFallbackWait,
    dialGhost,
    dialStalled,
    spinAlive,
    ghostBlocked,
    planPress,
    sweepBias,
    newTriangle,
    rearmReady,
    omegaBand,
    widthBand,
    cardShapeOk,
    cardInkMetrics,
    isCardSettled,
    isCardFramePlausible,
    innerCardBox,
    stripCardScrim,
    stripCardSpecks,
    padCardBox,
    fitCardAspect,
    captureCropTouchesEdge,
    pressOutcome,
    castRecovery,
    perfRates,
  };
});

// @ts-check
/* src/travel.js — headless "return to the fishing spot" planner.
 *
 * The auto-reload repair (result-missing, cast-stall) reloads the page and continues the same run,
 * but the reloaded page lands on the login screen and Play drops the character in Main Town. This
 * module is the pure decision half of walking back to the Vivid Swamp seat; the host adapter in
 * autofish.js reads the page and performs the actions. No DOM, no timers: every transition is
 * driven by an observation and a clock, so the whole route is testable in Node.
 *
 * UMD: browser global AutoFishTravel, CommonJS require('./src/travel.js').
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AutoFishTravel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /**
   * The seat route, calibrated live on 2026-12-05 (docs/LIVE-TESTING.md): Play → World Map →
   * Vivid Swamp tile → ArrowLeft until the player reaches the shoreline → ArrowUp one second →
   * portable seat → CAST!. The primary target is the player's world x, which does not move when
   * the game's zoom changes; the camera target is the default-zoom fallback, and the fixed holds
   * are the last resort when neither the game object nor the stage transform can be read.
   */
  const SPOTS = {
    'vivid-swamp-marlins-rear': {
      id: 'vivid-swamp-marlins-rear',
      zoneLabel: 'Vivid Swamp',
      label: 'Vivid Swamp seat',          // banner copy: "returning to the Vivid Swamp seat"
      menuLabel: "Vivid Swamp (Marlin's rear)",
      seatLabel: 'Sit in a portable seat',
      walkKey: 'ArrowLeft',  // the walk key that moves this seat's character toward the water
      walkSign: -1,          // -1 walks left (target below the player); a right-hand seat uses +1
      faceKey: 'ArrowUp',    // the stand-and-face hold: this shoreline's water is north
      walkTargetPlayerX: 472, // aim at the right edge of the live water band (460-473): the >=120 ms
                              // final hold carries ~10 px further. Live 2026-12-05 the verified seat
                              // landed at 465.831 (water true) and the 472 target's holds reach it.
      walkPxPerMs: 0.09,     // live walk speed: 400 ms of ArrowLeft moves ~36.2 world px
                              // (0.089955 px/ms over 1-6 s, 0.089937 with A; 142.9 fps, 2026-12-05)
      walkTargetX: 279,      // fallback camera left at the default zoom (live 2026-12-05: 279 at the
                              // verified seat x 465.831; 274 stopped ~6 px left of it)
      walkStepMs: 400,       // one ArrowLeft hold while the player x is still above the target
      walkLeftMs: 2400,      // no position or stage transform: the two proven holds. 3.8 s at
      walkLeftMs2: 1400,     // 0.090 px/ms carries 342 px, from the 810 spawn to x 468 (water band)
      walkUpMs: 1000,        // stands the character and steps it onto the water line
      nudgeUpMs: 600,        // a seated character needs a real hold to stand and face the water
      walkCapMs: 7000,       // the measured 3.74 s walk (337 px at 0.090 px/ms) plus a 3 s margin
      stallFps: 8,           // below this the walk bails after two readings: at 1 fps an occluded
                              // window (2026-12-07) covered 73 px of 337 in the whole cap, and no
                              // rate this low can cover 337 px inside walkCapMs.
      minFps: 30,            // slow enough that hitting the cap is the frame rate's fault, not the
                              // seat's; 134 fps ran the same route to `done`.
      bootCapMs: 20000,      // a reloaded tab may take a while to draw the game
      playCapMs: 15000,      // Play pressed but Main Town never appeared
      mapCapMs: 5000,        // the map dialog is quick; a miss gets one retry
      zoneCapMs: 8000,       // the zone load is the slowest step
      seatCapMs: 2500,       // a seat click lands on the next game frame
      verifyCapMs: 4000,     // the CAST! bubble is the proof the seat is fishing-ready
      budgetMs: 75000,       // one attempt, then the existing manual seat hold takes over
    },
  };
  const DEFAULT_SPOT = 'vivid-swamp-marlins-rear';

  /** The default spot for a caller that has no id at all. Never use it to resolve a saved pref or a
   * reload heartbeat: walking to a zone the owner did not choose is worse than not walking. */
  /** @param {string | null | undefined} id */
  function spotOf(id) {
    return (id && SPOTS[id]) || SPOTS[DEFAULT_SPOT];
  }

  /** An exact id, or null. The untrusted path (a saved pref, a reload heartbeat) resolves here. */
  /** @param {string | null | undefined} id */
  function trySpot(id) {
    return (typeof id === 'string' && id && SPOTS[id]) ? SPOTS[id] : null;
  }

  /** @param {string} kind @param {Record<string, any>} [extra] */
  function action(kind, extra) {
    return Object.assign({ kind: kind }, extra || {});
  }

  /**
   * @param {any} s
   * @param {string} step
   * @param {number} now
   * @param {number} [waitMs]
   */
  function go(s, step, now, waitMs) {
    s.step = step;
    s.stepAt = now;
    s.until = now + (waitMs || 0);
    return s;
  }

  /**
   * @param {any} s
   * @param {string} reason
   * @param {number} now
   * @returns {{state: any, action: any}}
   */
  function fail(s, reason, now) {
    s.step = 'failed';
    s.reason = reason;
    s.stepAt = now;
    s.until = now;
    return { state: s, action: action('fail', { reason: reason }) };
  }

  /** A usable frame rate, or null. Untrusted readings never decide a failure. */
  /** @param {number | null | undefined} fps */
  function readFps(fps) {
    return (typeof fps === 'number' && isFinite(fps) && fps >= 0) ? fps : null;
  }

  /** The wording for a starved frame loop: the seat was never out of reach (live 2026-12-07). */
  /** @param {number} fps */
  function stallReason(fps) {
    return 'the game is barely rendering (' + Math.round(fps) + ' fps)';
  }

  /**
   * A fresh route. `now` and every later clock are the same millisecond clock.
   * @param {string | null | undefined} spotId
   * @param {number} now
   */
  function start(spotId, now) {
    const spot = spotOf(spotId);
    return {
      spot: spot.id,
      step: 'boot',          // boot|play|map|mapWait|zoneWait|walkLeft|walkUp|sit|sitWait|sitRetry|verify|verifyNudge|done|failed
      startedAt: now,
      deadline: now + spot.budgetMs,
      stepAt: now,
      until: now,            // no action is due before this
      reason: null,
      attempts: { map: 0, seat: 0, nudge: 0 },
      walk: { leftMs: 0, fixed: 0, slow: 0 },
      lastAction: null,
      actions: 0,
    };
  }

  /**
   * One planning tick. Pure: it only reads `state` and `obs` and mutates `state`.
   *
   * Observations the adapter provides:
   *   playVisible, hud, mapOpen, cameraLeft (number | null), playerX (number | null), seated, prompt,
   *   fps (number | null — the game's own frame rate, so a stalled page is not blamed on the walk)
   *
   * Actions it can return:
   *   clickPlay | clickMap | clickZone | sit | hold {key, ms} | wait | done | fail {reason}
   *
   * @param {any} state
   * @param {{playVisible?: boolean, hud?: boolean, mapOpen?: boolean, cameraLeft?: number | null, playerX?: number | null, seated?: boolean, prompt?: boolean, fps?: number | null}} obs
   * @param {number} now
   * @returns {{state: any, action: any}}
   */
  function next(state, obs, now) {
    const s = state;
    const spot = spotOf(s.spot);
    const o = obs || {};
    if (s.step === 'done' || s.step === 'failed') return { state: s, action: null };
    if (now > s.deadline) return fail(s, 'budget', now);
    if (now < s.until) return { state: s, action: action('wait') };

    switch (s.step) {
      case 'boot':
        if (o.hud) {
          s.attempts.map = 1;
          go(s, 'mapWait', now, spot.mapCapMs);
          return { state: s, action: action('clickMap') };
        }
        if (o.playVisible) {
          go(s, 'play', now, 1200);
          return { state: s, action: action('clickPlay') };
        }
        if (now - s.startedAt > spot.bootCapMs) return fail(s, 'game never loaded', now);
        s.until = now + 500;
        return { state: s, action: action('wait') };

      case 'play':
        if (o.hud) {
          s.attempts.map = 1;
          go(s, 'mapWait', now, spot.mapCapMs);
          return { state: s, action: action('clickMap') };
        }
        if (now - s.stepAt > spot.playCapMs) return fail(s, 'play did not enter town', now);
        s.until = now + 500;
        return { state: s, action: action('wait') };

      case 'mapWait':
        if (o.mapOpen) {
          // The map is up. The zone tile is clicked once; the next state waits for it to close.
          go(s, 'zoneWait', now, spot.zoneCapMs);
          return { state: s, action: action('clickZone') };
        }
        if (s.attempts.map < 2) {
          s.attempts.map++;
          go(s, 'mapWait', now, spot.mapCapMs);
          return { state: s, action: action('clickMap') };
        }
        return fail(s, 'map did not open', now);

      case 'zoneWait':
        if (!o.mapOpen) {
          go(s, 'walkLeft', now, 0);
          // fall through to the first walk action on the same tick
        } else if (now - s.stepAt > spot.zoneCapMs) {
          return fail(s, 'zone did not open', now);
        } else {
          s.until = now + 400;
          return { state: s, action: action('wait') };
        }
      // eslint-disable-next-line no-fallthrough
      case 'walkLeft': {
        if (o.seated) {
          go(s, 'verify', now, 0);
          s.until = now + 400;
          return { state: s, action: action('wait') };
        }
        // The player's world x is preferred: the camera value at the same tile depends on zoom.
        const px = typeof o.playerX === 'number' && isFinite(o.playerX) ? o.playerX : null;
        const cam = typeof o.cameraLeft === 'number' && isFinite(o.cameraLeft) ? o.cameraLeft : null;
        const remaining = px != null
          ? (spot.walkSign < 0 ? px - spot.walkTargetPlayerX : spot.walkTargetPlayerX - px)
          : (cam != null ? (spot.walkSign < 0 ? cam - spot.walkTargetX : spot.walkTargetX - cam) : null);
        const atTarget = remaining == null ? null : remaining <= 0;
        // Arrival is checked before the stall bail: a walk that already reached the van on a
        // starved page still stands, sits and fishes, and a slow frame cannot undo an arrival.
        if (atTarget === true) {
          go(s, 'walkUp', now, spot.walkUpMs + 150);
          return { state: s, action: action('hold', { key: spot.faceKey, ms: spot.walkUpMs }) };
        }
        // A page this starved cannot cover the walk inside its cap, so say so now instead of
        // spending 7 s of holds on a character that barely moves. Two readings: a zone load can
        // drop a single frame, and the bail falls back to the existing manual seat hold.
        const fps = readFps(o.fps);
        if (fps != null && fps < spot.stallFps) {
          if (++s.walk.slow >= 2) return fail(s, stallReason(fps), now);
          s.until = now + 500;
          return { state: s, action: action('wait') };
        }
        s.walk.slow = 0;
        if (atTarget === false) {
          if (s.walk.leftMs >= spot.walkCapMs) {
            // Slow enough to fail, not yet slow enough to bail: name the rate rather than the van.
            return fail(s, fps != null && fps < spot.minFps ? stallReason(fps) : 'did not reach the van', now);
          }
          // Near the shoreline, hold only as long as the remaining distance: a full 400 ms step
          // from the live 474.7 position landed past the waterline and the CAST prompt stayed hidden.
          // The camera fallback uses the same scaling: its 300/288 stop was the same dry tile.
          const rem = remaining == null ? 0 : remaining;
          const ms = Math.max(120, Math.min(spot.walkStepMs, Math.round(rem / spot.walkPxPerMs)));
          s.walk.leftMs += ms;
          s.until = now + ms + 120;
          return { state: s, action: action('hold', { key: spot.walkKey, ms: ms }) };
        }
        // No readable position: the two holds that reached the van in both live passes.
        if (s.walk.fixed === 0) {
          s.walk.fixed = 1;
          s.until = now + spot.walkLeftMs + 150;
          return { state: s, action: action('hold', { key: spot.walkKey, ms: spot.walkLeftMs }) };
        }
        if (s.walk.fixed === 1) {
          s.walk.fixed = 2;
          s.until = now + spot.walkLeftMs2 + 150;
          return { state: s, action: action('hold', { key: spot.walkKey, ms: spot.walkLeftMs2 }) };
        }
        go(s, 'walkUp', now, spot.walkUpMs + 150);
        return { state: s, action: action('hold', { key: spot.faceKey, ms: spot.walkUpMs }) };
      }

      case 'walkUp':
        // The ArrowUp hold has finished: one seat click, then wait for the game to seat it.
        go(s, 'sitWait', now, spot.seatCapMs);
        return { state: s, action: action('sit') };

      case 'sitWait':
        if (o.seated) {
          go(s, 'verify', now, 400);
          return { state: s, action: action('wait') };
        }
        if (s.attempts.seat === 0) {
          // One nudge: stand, face the water, sit again. The 600 ms hold is the shortest live tap
          // that both stands a seated character and sets sit_up; shorter holds leave it sit_right,
          // where the seat reads as taken but CAST! never appears.
          s.attempts.seat = 1;
          go(s, 'sitRetry', now, spot.nudgeUpMs + 150);
          return { state: s, action: action('hold', { key: spot.faceKey, ms: spot.nudgeUpMs }) };
        }
        return fail(s, 'seat not taken', now);

      case 'sitRetry':
        s.attempts.seat = 2;
        go(s, 'sitWait', now, spot.seatCapMs);
        return { state: s, action: action('sit') };

      case 'verify':
        if (o.prompt) {
          s.step = 'done';
          s.stepAt = now;
          s.until = now;
          return { state: s, action: action('done') };
        }
        if (now - s.stepAt >= spot.verifyCapMs) {
          if (s.attempts.nudge === 0) {
            s.attempts.nudge = 1;
            go(s, 'verifyNudge', now, spot.nudgeUpMs + 150);
            return { state: s, action: action('hold', { key: spot.faceKey, ms: spot.nudgeUpMs }) };
          }
          return fail(s, 'no cast prompt', now);
        }
        s.until = now + 400;
        return { state: s, action: action('wait') };

      case 'verifyNudge':
        go(s, 'verify', now, spot.verifyCapMs);
        return { state: s, action: action('sit') };

      default:
        return fail(s, 'unknown step ' + s.step, now);
    }
  }

  /** A short human phase for logs and the panel banner. */
  /** @param {any} s */
  function phaseOf(s) {
    if (!s) return 'none';
    if (s.step === 'done') return 'done';
    if (s.step === 'failed') return 'failed';
    return s.step;
  }

  return { SPOTS, DEFAULT_SPOT, spotOf, trySpot, start, next, phaseOf };
});

// @ts-check
/* src/loop.js — headless per-frame loop driver and dial/press state transitions.
 * UMD: browser global AutoFishLoop, CommonJS require('./src/loop.js').
 */
/**
 * @param {any} root
 * @param {(timing: Record<string, any>, diag: Record<string, any>) => Record<string, any>} factory
 */
(function (root, factory) {
  var isNode = typeof module !== 'undefined' && module.exports;
  var timing = isNode ? require('./timing.js') : root.AutoFishTiming;
  var diag = isNode ? require('./diagnostics.js') : root.AutoFishDiagnostics;
  var api = factory(timing, diag);
  if (isNode) module.exports = api;
  else root.AutoFishLoop = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Timing, Diag) {
  'use strict';

  const {
    wrap180, planPress, sweepBias, newTriangle, rearmReady, pressOutcome, castRecovery,
    fitStable, firstPressGate, firstPressBudget, firstPressCanMature, markFirstPressForced,
    dialGhost, dialStalled, spinAlive, lossDiagnostics,
  } = Timing;
  const { resultMissingDue } = Diag;

  /* One list, not a five-deep ternary: a new verdict has to name its counter here. */
  /** @satisfies {Record<DialVerdict, string>} */
  const DIAL_COUNTER = {
    hit: 'hits', miss: 'misses', ghost: 'ghosts', skipped: 'skipped', stalled: 'stalled', 'no-press': 'noPress',
  };

  /**
   * Apply the latest prompt sighting to an attempt without touching its loss decision. A pending
   * loss keeps pendingLoss and every decision field; only lossDiag is replaced.
   * @param {Record<string, any> | null | undefined} attempt
   * @param {Record<string, any> | null | undefined} b
   * @param {number} t
   * @param {Record<string, any> | null | undefined} prev
   * @param {boolean} cardPending
   */
  function refreshLossDiagnostic(attempt, b, t, prev, cardPending) {
    if (!attempt) return null;
    return (attempt.lossDiag = lossDiagnostics(b, t, prev, cardPending));
  }

  /**
   * Drop a pending scheduled press (dial gone, pause, stop, re-plan).
   * @param {FishCore} F
   * @param {Partial<LoopIo>} [io]
   */
  function cancelPend(F, io) {
    if (F.pend) {
      const clearTimer = (io && io.clearTimeout) || function (/** @type {any} */ id) { clearTimeout(id); };
      clearTimer(F.pend.id);
      F.pend = null;
    }
  }

  /**
   * @param {FishCore} F
   * @param {Record<string, any>} rec
   */
  function pushPressProbe(F, rec) {
    if (!F.pressLog) F.pressLog = [];
    F.pressLog.push(rec);
    while (F.pressLog.length > 300) F.pressLog.shift();
  }

  /**
   * One press's verdict, counted once. `accepted` means the game spawned a new triangle, which is
   * the only observable a good press leaves before the fish is landed.
   * @param {FishCore} F
   * @param {string} verdict
   * @param {number | null | undefined} biasMs
   * @param {string} source
   * @param {number} t
   */
  function recordPressVerdict(F, verdict, biasMs, source, t) {
    if (verdict !== 'accepted' && verdict !== 'rejected') return;
    if (F.pressWait) F.pressWait.verdict = verdict;
    const src = source === 'observed' || source === 'timing' ? source : 'assumed';
    if (!F.stats.pressVerdicts) {
      F.stats.pressVerdicts = {
        observed: { accepted: 0, rejected: 0 },
        assumed: { accepted: 0, rejected: 0 },
        timing: { accepted: 0, rejected: 0 },
      };
    }
    F.stats.pressVerdicts[src][verdict]++;
    F.stats[verdict === 'accepted' ? 'pressAccepted' : 'pressRejected']++;
    F.dialRejected = verdict === 'rejected' ? (F.dialRejected || 0) + 1 : 0;
    if (verdict === 'accepted') F.acceptedAt = t;
    if (F.attempt) {
      if (verdict === 'accepted') F.attempt.pressAccepted = (F.attempt.pressAccepted || 0) + 1;
      else F.attempt.pressRejected = (F.attempt.pressRejected || 0) + 1;
    }
    const key = biasMs == null ? 0 : biasMs;
    if (!F.sweep) F.sweep = {};
    const cell = F.sweep[key] || (F.sweep[key] = { biasMs: key, presses: 0, accepted: 0, rejected: 0 });
    cell.presses++;
    cell[verdict]++;
  }

  /**
   * Resolve the pending press from the sample stream: no new triangle inside the grace = rejected.
   * @param {FishCore} F
   * @param {Record<string, any>} s
   * @param {number} blinks
   * @param {number} t
   * @param {Partial<LoopIo>} [io]
   */
  function settlePress(F, s, blinks, t, io) {
    const w = F.pressWait;
    if (!w || w.verdict) return;
    const out = pressOutcome({ press: w.press, s, blinks, opts: F.opts });
    if (out.verdict !== 'accepted' && out.verdict !== 'rejected') return;
    recordPressVerdict(F, out.verdict, w.biasMs, 'observed', t);
    const L = (io && io.log) || function () {};
    L('press verdict', { verdict: out.verdict, biasMs: w.biasMs, width: Math.round((w.press && w.press.width) || 0) });
    if (F.pressProbe && !F.pressProbe.via) {
      F.pressProbe.via = 'settled';
      F.pressProbe.verdict = out.verdict;
      pushPressProbe(F, F.pressProbe);
      F.pressProbe = null;
    }
  }

  /**
   * Start a press probe and retire the previous one the way doPress always assumed it.
   * @param {FishCore} F
   * @param {Record<string, any> | null | undefined} s
   * @param {number} t
   */
  function probePressStart(F, s, t) {
    const prev = F.pressProbe;
    if (prev && !prev.via) {
      prev.via = 'assumed';
      prev.verdict = 'accepted';
      pushPressProbe(F, prev);
    }
    const p = F.planNow || {};
    F.pressProbe = {
      at: t,
      lead: F.opts.leadMs != null ? F.opts.leadMs : 25,
      width: s && s.width != null ? Math.round(s.width) : null,
      om: s && s.omega != null ? Math.round(s.omega) : null,
      delta: s && s.delta != null ? +Number(s.delta).toFixed(1) : null,
      pred: p.pred != null ? +Number(p.pred).toFixed(1) : null,
      win: p.win != null ? +Number(p.win).toFixed(1) : null,
      inside: (p.win != null && s && s.delta != null) ? Math.abs(Number(s.delta)) <= p.win : null,
      via: null, verdict: null,
      attempt: F.attempt ? F.attempt.n : null,
      dial: F.pressesThisDial,
    };
  }

  /**
   * Dispatch one dial press and reset wedge rotation history for the incoming triangle spawn.
   * @param {FishCore} F
   * @param {Record<string, any> | null | undefined} s
   * @param {string} how
   * @param {number} t
   * @param {Partial<LoopIo>} [io]
   */
  function doPress(F, s, how, t, io) {
    if (!F.opts.press || !F.geo) return;
    const L = (io && io.log) || function () {};
    const space = (io && io.space) || function () { return false; };
    const tap = (io && io.tap) || function () { return false; };
    probePressStart(F, s, t);
    const via = F.opts.pressWith === 'space' ? 'space' : 'pointer';
    if (via === 'space') space(F.opts.spaceTargetDial || F.opts.spaceTarget);
    else tap(F.geo.cx, F.geo.cy);
    F.armed = false;
    // The game answers a press by spawning a fresh triangle in the same widget, so the wedge
    // jumps. Clear the rotation history AND old tracked midpoint so F.sample() accepts a >90 deg
    // spawn on the very next frame instead of rejecting it as a tracking jump and dropping F.geo.
    if (F.geo) {
      if (F.geo._hist) F.geo._hist.length = 0;
      F.geo._mid = null; F.geo._mt = null; F.geo._om = null; F.geo._fit = null;
    }
    F.pressStamp = s ? { delta: s.delta, width: s.width, t: s.t != null ? s.t : t } : null;
    F.dialBlinks = 0;
    // A second press is only possible after the re-arm gate saw a spawn, so an unresolved press
    // here was accepted by the game even though no frame managed to settle it.
    if (F.pressWait && !F.pressWait.verdict) recordPressVerdict(F, 'accepted', F.pressWait.biasMs, 'assumed', t);
    F.lastPress = t;
    F.pressWait = { press: F.pressStamp, at: F.lastPress, biasMs: (s && s.biasMs) || 0, verdict: null };
    F.stats.presses++; F.pressesThisDial++;
    if (F.attempt) {
      F.attempt.presses++;
      F.attempt.touched = F.lastPress;
      F.attempt.pendingLoss = null;
      const om = Math.abs((s && s.omega) || 0);
      if (om > F.attempt.maxOmega) F.attempt.maxOmega = om;
    }
    F.dialLastPress = { t: F.lastPress, via, biasMs: (s && s.biasMs) || 0, omega: s && s.omega };
    const pend = F.pend;
    cancelPend(F, io);
    L('PRESS', {
      how, via,
      delta: s ? Math.round(s.delta) : null,
      pred: s && s.pred != null ? +s.pred.toFixed(1) : null,
      mid: s && s.mid != null ? Math.round(s.mid) : null,
      width: s && s.width != null ? Math.round(s.width) : null,
      omega: s && s.omega != null ? Math.round(s.omega) : null,
      fitRms: s && s.fit && s.fit.rms != null ? +s.fit.rms.toFixed(1) : null,
      fitN: s && s.fit ? s.fit.n : null,
      fitSpan: s && s.fit && s.fit.span != null ? Math.round(s.fit.span) : null,
      lockMs: F.geoAt ? Math.round(F.lastPress - F.geoAt) : null,
      biasMs: (s && s.biasMs) || 0,
      dialPressN: F.pressesThisDial,
      gate: F.pressesThisDial === 1 ? 'first' : 'new-triangle',
      late: pend ? Math.round(t - pend.at) : null,
    });
  }

  /**
   * Arm a timer so the press lands BETWEEN animation frames, aimed at the computed crossing.
   * @param {FishCore} F
   * @param {number} at
   * @param {GeoLock} geo
   * @param {Record<string, any>} s
   * @param {number} t
   * @param {Partial<LoopIo>} [io]
   */
  function armPress(F, at, geo, s, t, io) {
    cancelPend(F, io);
    const delay = Math.max(0, at - t);
    const setTimer = (io && io.setTimeout) || function (/** @type {() => void} */ fn, /** @type {number} */ ms) { return setTimeout(fn, ms); };
    const id = setTimer(function () {
      if (!F.pend || F.pend.id !== id) return;
      F.pend = null;
      if (!F.running || F.paused || F.geo !== geo) return;
      const fireAt = io && io.now ? io.now() : at;
      doPress(F, s, 'timer', fireAt, io);
    }, delay);
    F.pend = { id, at, geo };
  }

  /**
   * End of a dial: classify verdict, settle unresolved press, update counters and pendingWin.
   * @param {FishCore} F
   * @param {number} t
   * @param {number | null | undefined} ring
   * @param {Partial<LoopIo>} [io]
   */
  function closeDial(F, t, ring, io) {
    const L = (io && io.log) || function () {};
    const presses = F.pressesThisDial;
    const heldMs = Math.round(t - (F.geoAt || t));
    const last = presses > 0 ? F.dialLastPress : null;
    const sincePress = last ? Math.round(t - last.t) : null;
    const width = Math.round((F.geo && F.geo.width) || 0);
    const widths = (F.geoTrace || [])
      .map((/** @type {any} */ r) => Number(r.w))
      .filter((/** @type {number} */ w) => isFinite(w) && w > 0);
    const widthShrink = widths.length > 1 ? Math.max(...widths) - Math.min(...widths) : 0;
    const hitMs = F.opts.hitMs || 1500;
    if (F.pressWait && !F.pressWait.verdict) {
      recordPressVerdict(F, presses > 0 && sincePress != null && sincePress <= hitMs ? 'accepted' : 'rejected', F.pressWait.biasMs, 'timing', t);
    }
    F.pressWait = null;
    const ghost = dialGhost({ presses, heldMs, width, widthShrink, travel: F.dialTravel }, F.opts);
    const stalled = dialStalled({ presses, heldMs, sincePress, ghost, width }, F.opts);
    const skipped = !ghost && presses === 0 && heldMs >= (F.opts.skipMs || 300);
    /** @type {DialVerdict} */
    const verdict = stalled ? 'stalled'
      : ghost ? 'ghost'
      : presses === 0 ? (skipped ? 'skipped' : 'no-press')
      : (sincePress != null && sincePress <= hitMs ? 'hit' : 'miss');
    F.stats.dialsClosed++;
    F.stats[DIAL_COUNTER[verdict]]++;
    if (ghost && !stalled && F.geo) {
      F.ghostGeo = {
        cx: F.geo.cx, cy: F.geo.cy, R: F.geo.R, width,
        until: t + (F.opts.ghostCooldownMs || 2000),
      };
      F.lastLockAt = 0;                       // the memo must not immediately re-lock it
    }
    if (F.attempt && verdict === 'hit') F.attempt.dialHits = (F.attempt.dialHits || 0) + 1;
    if (F.attempt && verdict === 'miss') F.attempt.dialMisses = (F.attempt.dialMisses || 0) + 1;
    if (skipped && F.attempt) F.attempt.skipped++;
    /** @type {Record<string, any>} */
    const rec = {
      heldMs, presses, verdict, sincePress,
      width,
      omega: last && last.omega != null ? Math.round(last.omega) : null,
      biasMs: last ? last.biasMs : null,
      reasons: F.geoReasons || null,
      arm: F.dialArm || null,
      trace: F.geoReasons && !(verdict === 'hit') ? F.geoTrace.slice() : null,
    };
    if (F.attempt) {
      if (!F.attempt.dialLog) F.attempt.dialLog = [];
      if (F.geo && !F.geo._armed0 && presses === 0) F.stats.locksDisarmed = (F.stats.locksDisarmed || 0) + 1;
      F.attempt.dialLog.push({
        w: rec.width, om: rec.omega, p: presses, held: heldMs, armed0: !!(F.geo && F.geo._armed0), v: verdict,
      });
      if (F.attempt.dialLog.length > 12) F.attempt.dialLog.shift();
    }
    if (!F.outcomes) F.outcomes = [];
    F.outcomes.push(rec);
    while (F.outcomes.length > 400) F.outcomes.shift();
    if (presses > 0) {
      rec.closedAt = t;
      rec.biasMs = last ? last.biasMs : null;
      if (io && io.clearPendingWin) io.clearPendingWin();
      else F.pendingWin = null;
      F.pendingWin = rec;
    }
    L('dial gone', {
      ring: ring == null ? null : +ring.toFixed(2),
      presses, heldMs, verdict, sincePress, width: rec.width, omega: rec.omega,
    });
  }

  /**
   * Advance the bot state machine by one frame at timestamp `t`.
   * @param {FishCore} F
   * @param {number} t
   * @param {Partial<LoopIo>} [io]
   */
  function stepFrame(F, t, io) {
    const o = io || {};
    const L = o.log || function () {};
    const isVisible = o.isVisible || function () {
      return typeof document === 'undefined' || document.visibilityState === 'visible';
    };
    const tap = o.tap || function () { return false; };
    const space = o.space || function () { return false; };
    const giftIgnored = o.giftIgnored || function () { return false; };
    const clearResultMissing = o.clearResultMissing || function () {};
    const markResultMissing = o.markResultMissing || function () {};
    const markShapeHit = o.markShapeHit || function (/** @type {number} */ at) {
      F.stats.shapeHits = (F.stats.shapeHits || 0) + 1;
      const rec = F.pendingWin;
      if (!rec) return;
      if (rec.cardMs == null && rec.closedAt != null) rec.cardMs = Math.round(at - rec.closedAt);
      rec.shapeSeen = true;
    };
    const resolveAttempt = o.resolveAttempt || function () { return null; };
    const startAttempt = o.startAttempt || function () { return null; };
    const bubbleConfirmed = o.bubbleConfirmed || function () { return true; };
    const noteBubbleTap = o.noteBubbleTap || function () {};
    const tryClearGift = o.tryClearGift || function () { return false; };
    const noteGiftPrompt = o.noteGiftPrompt || function () { return false; };
    const noteRefusedBubble = o.noteRefusedBubble || function () {};
    const sameDial = o.sameDial || function () { return false; };
    const saveDialMemory = o.saveDialMemory || function () { return false; };

    F.lastTickAt = t;                       // the watchdog's only fact: the loop got a frame
    F.stats.frames++;
    if (!isVisible()) { F.hidden = true; return; }
    if (F.hidden) { F.hidden = false; F.hiddenPauses++; }
    if (F.paused) return;
    // A face-the-shoreline hold is in progress: no blind cast retry until the seat is re-taken.
    if (F.faceHoldUntil && t < F.faceHoldUntil) return;
    if (F.opts.maxMinutes > 0 && t - F.startedAt > F.opts.maxMinutes * 60000) {
      L('maxMinutes');
      if (o.stop) o.stop();
      else if (F.stop) F.stop();
      return;
    }
    // A reload repair starts on the login screen and walks back to the seat. Until that routine
    // says it is seated, the core owns no input: a cast retry here would fish Main Town's square,
    // and the 45 s seat watchdog would hold the run for the chair the routine is walking to.
    const traveling = !!(o.traveling ? o.traveling() : (F.traveling ? F.traveling() : false));
    if (traveling) {
      F.needsSeat = false;
      F.seatProbeAt = 0; F.seatProofLogged = false;
      F.lastCastTry = t; F.seatGraceAt = t;
      F.stats.travelFrames = (F.stats.travelFrames || 0) + 1;
      return;
    }
    // A focused text field (game chat, the town search box) swallows the synthetic Space, so the
    // game never sees a cast. That silence used to reach the seat watchdog, which then held the
    // run for a minute and told the player to sit down. Typing is its own state: no presses (Space
    // would type into the field), no seat claim, and a fresh cast window the moment focus leaves.
    const typing = !!(o.typingFocus ? o.typingFocus() : (F.typingFocus ? F.typingFocus() : false));
    if (typing) {
      F.typing = true; F.typingAt = t;
      F.needsSeat = false;                  // a field with focus is not a missing chair
      F.stats.typingFrames = (F.stats.typingFrames || 0) + 1;
      return;
    }
    if (F.typing) {
      F.typing = false;
      F.lastCastTry = 0; F.lastBubbleAt = 0; F.seatGraceAt = t;
    }
    // 0a. an open player profile swallows inputs and hides prompts. Try Escape once in a
    // while; the session pause (profile-open) holds the clock whether or not it lands.
    if (o.tryEscapeProfile) o.tryEscapeProfile(t);
    // A fish that has shown no dial and taken no press for a long time is over; the client's own
    // timer is 15-40 s, so this only fires when the flow itself stalled (a missed re-cast).
    // 0. a catch card blocks the next cast until it is tapped away. Its paper appears before its
    // text is drawn, so the card is held open until the catch has been read - tapping on sight
    // dismissed cards that had not printed their species yet, losing the record. Bounded, so a
    // card that never prints text still clears.
    const awaitingCard = !!(F.pendingWin && t - (F.pendingWin.closedAt || t) < 30000);
    if (!awaitingCard) F.textCardAt = 0;
    if (F.attempt && F.attempt.pendingLoss && t - F.attempt.pendingLoss > (F.opts.lossGraceMs || 2500)) {
      // A slow card can land after the prompt is back. Re-read the card for a bounded window
      // before calling this a miss; a card found here cancels the loss and the card branch below
      // records the catch. Only after the window does a persistent prompt count as lost.
      const heldMs = Math.round(t - F.attempt.pendingLoss);
      let waitingForCard = false;
      if (awaitingCard && heldMs <= (F.opts.lossCardHoldMs || 8000)) {
        waitingForCard = true;
        if (t - (F.lossCardAt || 0) > 200) {
          F.lossCardAt = t;
          const late = o.findCatch ? o.findCatch() : (F.findCatch ? F.findCatch() : null);
          if (late) {
            F.attempt.pendingLoss = null;
            F.cardUntil = t + 2200;
            F.lastCardRect = (late.capture && late.capture.w && late.capture.h)
              ? { x: late.capture.x, y: late.capture.y, w: late.capture.w, h: late.capture.h }
              : (late.x != null && late.y != null && late.w && late.h)
                ? { x: late.x, y: late.y, w: late.w, h: late.h }
                : (late.w && late.h
                  ? { x: late.cx - late.w / 2, y: late.cy - late.h / 2, w: late.w, h: late.h }
                  : { x: late.cx - 183, y: late.cy - 203, w: 366, h: 406 });
            L('late catch card', { frac: late.frac, heldMs: heldMs });
          }
        }
      }
      if (!waitingForCard && F.attempt && F.attempt.pendingLoss) resolveAttempt('lost', t, 'cast prompt');
    }
    if (F.attempt && !awaitingCard && t - (F.attempt.touched || F.attempt.startedAt) > (F.opts.attemptIdleMs || 25000)) {
      resolveAttempt('lost', t, 'idle');
    }
    if (!F.geo && t - (F.lastCard || 0) > 1500 && awaitingCard) {
      let card = o.findCatch ? o.findCatch() : (F.findCatch ? F.findCatch() : null);
      if (!card && o.fallbackCatchCard) card = o.fallbackCatchCard(t);
      if (card) {
        clearResultMissing('catch card');
        markShapeHit(t);
        F.lastCardRect = (card.capture && card.capture.w && card.capture.h)
          ? { x: card.capture.x, y: card.capture.y, w: card.capture.w, h: card.capture.h }
          : (card.x != null && card.y != null && card.w && card.h)
            ? { x: card.x, y: card.y, w: card.w, h: card.h }
            : (card.w && card.h
              ? { x: card.cx - card.w / 2, y: card.cy - card.h / 2, w: card.w, h: card.h }
              : { x: card.cx - 183, y: card.cy - 203, w: 366, h: 406 });
        const r = o.recordCatch ? o.recordCatch(card) : (F.recordCatch ? F.recordCatch(card) : 'empty');
        if (r === 'trophy-wait') { F.stats.cardWaits = (F.stats.cardWaits || 0) + 1; return; }
        if (r !== 'logged') {
          if (F.cardWait == null) F.cardWait = t;
          if (t - F.cardWait < 2500) { F.stats.cardWaits = (F.stats.cardWaits || 0) + 1; return; }
          L('catch text missing', { frac: card.frac, why: F.parseWhy });
          if (o.captureTextCursor) o.captureTextCursor();
          else F.txtAt = o.now ? o.now() : t;
          F.stats.textGaps = (F.stats.textGaps || 0) + 1;
        }
        tap(card.cx, card.cy);
        F.lastCard = t; F.cardWait = null; F.lastCardRect = null; F.cardUntil = 0; F.textCardAt = 0;
        F.stats.cards = (F.stats.cards || 0) + 1;
        L('catch card dismissed', { via: card.via, frac: card.frac, log: r });
        return;
      }
    }

    // 0b. A catch card that lands while the next dial is already locked used to be invisible:
    // look for the card whenever a press is awaiting its verdict, and while it is up hold fire.
    if (F.pendingWin && t - (F.pendingWin.closedAt || t) < 30000 && t - (F.cardScan || 0) > 120) {
      F.cardScan = t;
      const c = o.findCatch ? o.findCatch() : (F.findCatch ? F.findCatch() : null);
      if (c) {
        clearResultMissing('catch card');
        markShapeHit(t);
        F.cardUntil = t + 2200;
        F.lastCardRect = (c.capture && c.capture.w && c.capture.h)
          ? { x: c.capture.x, y: c.capture.y, w: c.capture.w, h: c.capture.h }
          : (c.x != null && c.y != null && c.w && c.h)
            ? { x: c.x, y: c.y, w: c.w, h: c.h }
            : (c.w && c.h
              ? { x: c.cx - c.w / 2, y: c.cy - c.h / 2, w: c.w, h: c.h }
              : { x: c.cx - 183, y: c.cy - 203, w: 366, h: 406 });
        L('catch card over dial', { frac: c.frac, cx: c.cx, cy: c.cy, dial: !!F.geo });
      }
    }

    // 1. a bubble is always the next thing to press (CAST! or REEL!, same shape), but a gift box
    // is not a cast prompt. Clear its claim surface first; while a gift is known, never press the
    // water. A normal CAST!/REEL! bubble is untouched by this branch.
    if (tryClearGift(t)) return;
    // An empty scene does not need a prompt scan every frame: the shared snapshot is the most
    // expensive read in the loop. Back off to 20 Hz, then 5 Hz after five quiet seconds; a
    // visible prompt is re-read on the very next frame, so dial/card paths keep the full rate.
    /** @type {any} */
    let b = null;
    if (!F.nextBubbleAt || t >= F.nextBubbleAt || F.pend || F.cardWait) {
      b = o.findBubble ? o.findBubble() : (F.findBubble ? F.findBubble() : null);
      if (b) {
        F.nextBubbleAt = 0;
      } else {
        const idleMs = t - (F.lastBubbleAt || F.startedAt || 0);
        F.nextBubbleAt = t + (idleMs > (F.opts.bubbleDeepIdleAfterMs || 5000)
          ? (F.opts.bubbleDeepIdleMs || 200)
          : (F.opts.bubbleIdleMs || 50));
      }
    }
    // A candidate whose first tap produced no dialog and that keeps returning is not a gift the
    // core can clear. Treat it as absent: never tap it as a cast prompt and never clear needsSeat.
    const ignoredGift = !!(b && giftIgnored(b, t));
    if (b && !ignoredGift && noteGiftPrompt(b, t)) return;
    if (F.giftOpen) return;
    if (b && !ignoredGift) {
      clearResultMissing('cast prompt');
      if (F.lastBubbleAt && t - F.lastBubbleAt > (F.opts.castRungResetMs || 10000)) F.bubbleMiss = 0;
      F.lastBubble = b; F.lastBubbleAt = t;
      if (F.attempt) {
        const diag = refreshLossDiagnostic(F.attempt, b, t, F.bubblePrev, awaitingCard);
        if (!awaitingCard) {
          if (!F.attempt.pendingLoss) {
            if (t - (F.attempt.presses ? (F.attempt.touched || 0) : 0) > (F.opts.lossGraceMs || 2500)) {
              resolveAttempt('lost', t, 'cast prompt');
            } else {
              F.attempt.pendingLoss = t;
              L('attempt loss pending', Object.assign({ n: F.attempt.n }, diag));
            }
          }
        } else if (diag && diag.confirmed && !F.attempt.pendingLoss) {
          // A card is still pending, so a prompt is not yet proof of a miss: arm the loss and let
          // the card re-check above hold it until the card window closes or the card shows up.
          F.attempt.pendingLoss = t;
          L('attempt loss pending', Object.assign({ n: F.attempt.n, card: 'pending' }, diag));
        }
      }
      if (t - F.lastPress > F.opts.bubbleDebounceMs) {
        const rung = (F.bubbleMiss = (F.bubbleMiss || 0) + 1);
        F.lastRung = rung;
        F.needsSeat = false;                                  // a prompt is up: the character is seated
        F.faceTries = 0; F.faceTried = [];                   // the facing is right again
        F.seatProbeAt = 0; F.seatProofLogged = false;         // evidence resets the probe window
        var isBox = b.via !== 'anywhere';
        if (isBox) {
          F.hint = { x: b.cx, y: b.cy + 53 };
          F.dialAnyFail = 0; F.dialAnyAt = 0;    // a cast is new evidence: recover promptly again
        }
        var confirmed = bubbleConfirmed(b, t);
        // Prompt input is tap-only. This is the path that sustained the 7-catch run; a tap on REEL!
        // opens the dial and the pointer presses play it. Space stays the cast-retry fallback.
        var tapOk = !!(confirmed && b.glyph !== false);
        if (tapOk) { tap(b.cx, b.cy); noteBubbleTap(t); }
        if (!tapOk && b.glyph === false) noteRefusedBubble(b, t);
        F.lastBubbleCause = { tap: tapOk, space: false, glyph: b.glyph === true, at: t };
        F.lastPress = t;
        F.stats.bubbles++;
        L('bubble', { cx: b.cx, cy: b.cy, n: b.n, hint: F.hint.y, rung, via: b.via || 'box', tap: tapOk, space: false, confirmed: confirmed, glyph: b.glyph === true, gdark: typeof b.gdark === 'number' ? b.gdark : null, gsoft: typeof b.gsoft === 'number' ? b.gsoft : null });
      }
      return;
    }

    // 2. a locked dial: play it
    if (F.geo) {
      const s = o.sample ? o.sample(F.geo) : (F.sample ? F.sample(F.geo) : null);
      if (!s || !s.valid || s.ring < 0.7) {
        F.dialBlinks = (F.dialBlinks || 0) + 1;
        if (++F.bad > 3) {
          if (F.pressesThisDial > 0 && t - F.lastPress < (F.opts.relockGraceMs || 450)) return;
          if (F.pressesThisDial === 0 && spinAlive(F.geo, t)) { F.stats.narrowHolds = (F.stats.narrowHolds || 0) + 1; return; }
          cancelPend(F, o);
          closeDial(F, t, s && s.ring, o);
          F.geo = null; F.bad = 0; F.pressesThisDial = 0;
        }
        return;
      }
      F.bad = 0;
      const pp = F.predProbe;
      if (pp && s.t != null && s.delta != null) {
        const dt = s.t - pp.t;
        if (dt >= 2 && dt <= 40 && !(F.lastPress && F.lastPress > pp.t)) {
          const predicted = wrap180(pp.delta + (pp.omega || 0) * dt / 1000);
          const err = wrap180(Number(s.delta) - predicted);
          if (!F.predLog) F.predLog = [];
          F.predLog.push({ err: +err.toFixed(1), om: pp.omega != null ? Math.round(pp.omega) : null, w: Math.round(Number(s.width) || 0), dt: Math.round(dt) });
          while (F.predLog.length > 400) F.predLog.shift();
        }
      }
      F.predProbe = { t: s.t, delta: s.delta, omega: s.omega };
      settlePress(F, s, F.dialBlinks, t, o);
      if (s.mid != null) {
        if (F.geo._pm != null) {
          const dm = Math.abs(wrap180(Number(s.mid) - F.geo._pm));
          if (dm < 180) F.geo._travel = (F.geo._travel || 0) + dm;
        }
        F.geo._pm = Number(s.mid);
      }
      if (!s.tracked) F.dialBlinks = (F.dialBlinks || 0) + 1;   // a blink after a press is how a new spawn shows
      // Re-arm BEFORE planPress() so a newly proven triangle can press/schedule on this same frame.
      const spawnProven = newTriangle(F.pressStamp, s, F.dialBlinks, F.opts) ||
        (F.acceptedAt != null && t - F.acceptedAt <= (F.opts.rearmAcceptedMs || 600));
      if (rearmReady(spawnProven, F.pressesThisDial, F.opts.maxPressPerDial || 12) &&
          (F.dialRejected || 0) < (F.opts.maxRejectedPerDial || 5)) F.armed = true;
      s.biasMs = F.opts.biasMs || sweepBias(F.opts.sweep, F.stats.presses);
      if (F.geoReasons) F.geoReasons[F.planReason || 'none'] = (F.geoReasons[F.planReason || 'none'] || 0) + 1;
      const plan = planPress({
        t: s.t != null ? s.t : t,
        delta: s.delta, width: s.width, omega: s.omega,
        armed: F.armed && s.tracked && t - F.lastPress > (F.opts.pressGapMs || 120),
        pendingAt: F.pend ? F.pend.at : null,
      }, {
        trigger: (F.armCfg && F.armCfg.trigger) || F.opts.trigger,
        midDeg: F.armCfg && F.armCfg.midDeg != null ? F.armCfg.midDeg : F.opts.midDeg,
        marginDeg: F.opts.marginDeg,
        leadMs: F.opts.leadMs,
        biasMs: s.biasMs,
        horizonMs: F.opts.schedHorizonMs,
        replanMs: F.opts.replanMs,
      });
      F.planReason = plan.reason;
      F.planNow = { pred: plan.pred, win: plan.win };   // what the press probe compares against
      if (s.omega != null && Math.abs(s.omega) > (F.dialMaxOmega || 0)) F.dialMaxOmega = Math.abs(s.omega);
      if (s.delta != null) {
        if (F.dialPrevDelta != null) F.dialTravel = (F.dialTravel || 0) + Math.abs(wrap180(Number(s.delta) - F.dialPrevDelta));
        F.dialPrevDelta = Number(s.delta);
      }
      if (F.cardUntil && t < F.cardUntil) { cancelPend(F, o); return; }   // paper is on top of the dial
      if (s.tracked) {
        if (!F.geoTrace) F.geoTrace = [];
        F.geoTrace.push({ t: Math.round(t - F.geoAt), d: +Number(s.delta).toFixed(1), w: Math.round(s.width || 0),
          om: s.omega == null ? null : Math.round(s.omega), r: plan.reason });
        if (F.geoTrace.length > 48) F.geoTrace.shift();
      }
      if (F.pressesThisDial === 0 && firstPressGate(s.width, s.omega, F.opts)) {
        const stable = fitStable(s.fit, F.opts);
        const budget = firstPressBudget(Number(s.width) || 0, s.omega, F.opts);
        if (!stable && firstPressCanMature(budget, F.opts)) {
          const heldMs = t - (F.geoAt || t);
          const passes = (F.geo && F.geo._travel ? F.geo._travel : 0) / 360;
          if (!(F.stats.holdPassesMax >= passes)) F.stats.holdPassesMax = passes;
          if (heldMs < budget) {
            if (!F.geo._firstHeld) {
              F.geo._firstHeld = true;
              F.stats.firstPressHeld = (F.stats.firstPressHeld || 0) + 1;
              L('first press held', {
                width: Math.round(Number(s.width) || 0),
                omega: s.omega == null ? null : Math.round(s.omega),
                fitN: s.fit ? s.fit.n : 0,
                fitSpan: s.fit ? Math.round(s.fit.span) : 0,
                fitRms: s.fit ? +s.fit.rms.toFixed(1) : null,
              });
            }
            F.planReason = 'first-fit';
            cancelPend(F, o);
            return;
          }
          if (markFirstPressForced(F.stats, F.geo)) {
            L('first press forced', {
              heldMs: Math.round(heldMs),
              budget: Math.round(budget),
              width: Math.round(Number(s.width) || 0),
              omega: s.omega == null ? null : Math.round(s.omega),
              fitN: s.fit ? s.fit.n : 0,
              fitRms: s.fit ? +s.fit.rms.toFixed(1) : null,
            });
          }
        }
      }
      if (plan.cancel) cancelPend(F, o);
      if (plan.armAt != null) armPress(F, plan.armAt, F.geo, s, t, o);
      if (plan.press) doPress(F, s, 'frame', t, o);
      return;
    }

    // 3. nothing on screen: look for a dial now and then (cheap enough at ~4 Hz)
    if (t - F.lastDialCheck > F.opts.dialCheckMs) {
      F.lastDialCheck = t;
      let g = o.lockDial ? o.lockDial(F.hint.x, F.hint.y) : (F.lockDial ? F.lockDial(F.hint.x, F.hint.y) : null);
      if (!g && F.opts.dialFallbackMs && t - Math.max(F.geoAt || 0, F.startedAt) > F.opts.dialFallbackMs) {
        g = o.dialAnywhere ? o.dialAnywhere(t) : null;
      }
      if (g) {
        F.geo = g; F.geoAt = t; F.bad = 0; F.pressesThisDial = 0; F.pressStamp = null; F.dialBlinks = 0; F.dialRejected = 0;
        g._travel = 0; g._pm = null;
        g._armed0 = !!F.armed;
        F.armed = true;                            // arc travel for this lock
        F.geoReasons = {}; F.planReason = null; F.geoTrace = []; F.dialMaxOmega = 0; F.dialTravel = 0; F.dialPrevDelta = null;
        var bc = F.lastBubbleCause, freshBc = bc && (t - bc.at) < (F.opts.castRungResetMs || 10000);
        F.lastDialCause = { tap: !!(freshBc && bc.tap), space: !!(freshBc && bc.space), unknown: !freshBc, at: freshBc ? bc.at : 0, dialAt: t };
        var dcCause = F.lastDialCause.unknown ? 'unknown' : (F.lastDialCause.tap && F.lastDialCause.space ? 'tap+space' : (F.lastDialCause.tap ? 'tap' : (F.lastDialCause.space ? 'space' : 'none')));
        F.bubbleMiss = 0; F.stallRetry = 0;                     // the ladder worked: back to the first rung
        F.bubblePrev = null;                                    // a dial proves the prompt was real: forget tap suspicion
        F.dialAnyFail = 0;                                      // the hint is good: recovery starts prompt
        F.stats.dials++;
        clearResultMissing('dial');
        if (!F.attempt) startAttempt(t);
        if (F.attempt) {
          F.attempt.dials++;
          F.attempt.touched = t;
          F.attempt.pendingLoss = null;
        }
        F.needsSeat = false;                                    // a dial means the cast took
        F.faceTries = 0; F.faceTried = [];                     // and the facing is right
        F.seatProbeAt = 0; F.seatProofLogged = false;
        L('dial locked', { cx: g.cx, cy: g.cy, R: g.R, width: Math.round(g.width), arm: F.dialArm, attempt: F.attempt ? F.attempt.n : null, rung: F.lastRung || 0, cause: dcCause });
        const dialW = Number(g.width) || 0;
        if (F.attempt && dialW > 0) {
          F.attempt.widthSum += dialW;
          F.attempt.widthN += 1;
          F.attempt.maxWidth = Math.max(F.attempt.maxWidth || 0, dialW);
          F.attempt.minWidth = F.attempt.minWidth ? Math.min(F.attempt.minWidth, dialW) : dialW;
        }
        F.lastRung = 0;                                         // logged above: which rung did the casting
        if (!sameDial(F.lastGeo, g)) saveDialMemory(g);       // survives the next reload
        F.lastGeo = { cx: g.cx, cy: g.cy, R: g.R };              // the widget position for the next dial
        F.hint = { x: g.cx, y: g.cy };                           // keep dial hint on off-center seats too
      }
    }

    // 3b. A pressed dial that never produces a catch card or a cast prompt is the client's stuck
    // `waiting-for-result` state, not a missed cast. Latch it before the retry block below so the
    // normal retry and the once-a-minute seat probe both stop; a late card/prompt clears it above.
    if (resultMissingDue(F, t)) {
      markResultMissing(t, 'no catch card or cast prompt');
    }

    const seatProbe = !!(F.castHold && F.opts.seatHoldRetryMs &&
      t - Math.max(F.castHoldAt || 0, F.lastCastTry || 0) > F.opts.seatHoldRetryMs);
    // The probe is the one place a stuck overlay may be dismissed: Escape is not bound by this
    // game's message log (checked live 2026-11-29), but its own close button is.
    if (seatProbe) {
      const closeChat = o.closeChat || F.closeChat;
      if (closeChat) closeChat(t);
    }
    const holdingCard = !!(F.cardWait != null || F.trophyWaitAt || F.textCardAt);
    // A seated character can face away from the water (sit_left/sit_right) and never get the
    // CAST prompt. seatState() is still true, so the 45 s watchdog calls it seated and the core
    // retries casts forever. Once the prompt has been absent long enough, stand it, face up and
    // sit again; this is the same motion the walkthrough does by hand.
    if (!F.geo && !F.needsSeat && !F.resultMissing && !F.castHold && !holdingCard &&
      t - (F.faceCheckAt || 0) > 2000) {
      F.faceCheckAt = t;
      const seatNow = o.seatState ? o.seatState() : (F.seatState ? F.seatState() : null);
      if (seatNow === true) {
        const face = F.faceSeat;
        const promptGap = t - Math.max(F.lastPress || 0, F.lastBubbleAt || 0, F.geoAt || 0, F.startedAt, F.seatGraceAt || 0);
        if (face && promptGap > (F.opts.faceAfterMs || 5000) && face(t)) return;
      }
    }
    if (!F.resultMissing && (!F.castHold || seatProbe) && F.opts.castRetryMs && !holdingCard && t - Math.max(F.lastPress || 0, F.geoAt || 0, F.lastBubbleAt || 0, F.lastCastTry || 0, F.startedAt) > F.opts.castRetryMs) {
      F.lastCastTry = t;
      F.stats.castRetries = (F.stats.castRetries || 0) + 1;
      const tries = (F.stallRetry = (F.stallRetry || 0) + 1);
      const consumed = !space(F.opts.spaceTarget);
      L('cast retry', { consumed, tries, seatHold: !!F.castHold });
    }

    const seatWatch = F.opts.seatWatchdogMs;
    if (seatWatch && !F.geo && !F.needsSeat && !F.resultMissing) {
      const idle = t - Math.max(F.lastPress || 0, F.lastBubbleAt || 0, F.geoAt || 0, F.startedAt, F.seatGraceAt || 0);
      if (idle > seatWatch) {
        // A 30-press miss can leave the game silent for ~2 min while the character is still
        // seated (live 2026-11-29: 8 cast retries and the first probe unanswered, then a prompt
        // from the next probe). A verified seat keeps retrying casts and never pauses; anything
        // else, including a game that cannot be read, gets one probe window and only a second
        // silent window claims the chair.
        const seat = o.seatState ? o.seatState() : (F.seatState ? F.seatState() : null);
        if (seat === true) {
          F.seatGraceAt = t;
          F.stats.seatVerified = (F.stats.seatVerified || 0) + 1;
          if (!F.seatProofLogged) {
            F.seatProofLogged = true;
            L('seat verified', { idleMs: Math.round(idle) });
          }
        } else if (!F.seatProbeAt) {
          F.seatProbeAt = t;
          F.seatGraceAt = t;
          F.stats.seatProbes = (F.stats.seatProbes || 0) + 1;
          L('seat probe', { idleMs: Math.round(idle) });
        } else {
          F.needsSeat = true;
          L('needs a seat', { idleMs: Math.round(idle), why: 'two probe windows without a prompt' });
        }
      }
    }
  }

  return {
    DIAL_COUNTER,
    refreshLossDiagnostic,
    cancelPend,
    pushPressProbe,
    recordPressVerdict,
    settlePress,
    probePressStart,
    doPress,
    armPress,
    closeDial,
    stepFrame,
  };
});

// @ts-check
/* src/missions.js — read-only lofi.town Quests reader: thin DOM walk + pure parser.
 * UMD: browser global AutoFishMissions, CommonJS require('./src/missions.js').
 *
 * Read-only by contract (TASK-2026-11-28-missions-awareness-d1): nothing here clicks, and
 * `.cozy-missions-claim` stays observed-only here. Activation lives outside this module, in the
 * panel's guarded autoClaimPass() -> core pressElement() path (TASK-2026-11-28-missions-claim-d2).
 * Scope comes from the countdown format (HH:MM:SS daily vs D:HH:MM:SS weekly),
 * so the reader never needs to switch the game's own tabs.
 *
 * Evidence shapes come from the live M0 spike (2026-11-28): rows read as objective text,
 * a reward number ("450", "1,550"), then progress ("0/1") or status ("Complete"); the daily
 * countdown is HH:MM:SS and the weekly one D:HH:MM:SS.
 */
/**
 * @param {any} root
 * @param {() => Record<string, any>} factory
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AutoFishMissions = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var DAILY_RE = /^\d{1,2}:\d{2}:\d{2}$/;
  var WEEKLY_RE = /^\d{1,2}:\d{2}:\d{2}:\d{2}$/;
  var REWARD_RE = /^\d{1,3}(,\d{3})*$/;
  var PROGRESS_RE = /^\d+\s*\/\s*\d+$/;
  var COMPLETE_RE = /^complete$/i;
  var CLAIM_CLASS = 'cozy-missions-claim';

  /**
   * Pure: which quest scope a countdown line belongs to. A plain clock time ("8:08") is neither.
   * @param {string} line
   * @returns {'daily' | 'weekly' | null}
   */
  function countdownScope(line) {
    var t = String(line || '').trim();
    if (WEEKLY_RE.test(t)) return 'weekly';
    if (DAILY_RE.test(t)) return 'daily';
    return null;
  }

  /**
   * Pure: decide which completed missions may be claimed, and say why. The only safe plan is an
   * exact one: the number of claim controls visible must equal the number of completed missions,
   * pairing them in row order. Zero controls with completed rows is the normal auto-grant shape
   * (M0 evidence), never a claim plan; any other combination is ambiguous and plans nothing.
   * @param {{ missions?: Array<{ complete?: boolean }>, claimCount?: number }} read
   * @returns {{ count: number, planned: number[], ambiguous: boolean, reason: string }}
   */
  function planClaims(read) {
    var missions = read && Array.isArray(read.missions) ? read.missions : [];
    var claimCount = read && typeof read.claimCount === 'number' && read.claimCount > 0 ? read.claimCount : 0;
    var completeIdx = [];
    for (var i = 0; i < missions.length; i++) {
      if (missions[i] && missions[i].complete) completeIdx.push(i);
    }
    if (!claimCount && !completeIdx.length) {
      return { count: 0, planned: [], ambiguous: false, reason: 'nothing to claim' };
    }
    if (!claimCount) {
      return { count: 0, planned: [], ambiguous: false, reason: 'auto-grant: completed quests show no claim controls' };
    }
    if (claimCount !== completeIdx.length) {
      return { count: claimCount, planned: [], ambiguous: true,
        reason: claimCount + ' claim control(s) vs ' + completeIdx.length + ' completed mission(s) - pairing unknown' };
    }
    return { count: claimCount, planned: completeIdx.slice(), ambiguous: false,
      reason: 'claim controls match completed missions in row order' };
  }

  /**
   * Pure: turn the Quests panel's text lines into mission records. Lines are scanned in order;
   * an objective is any non-numeric text line followed by a reward line and a progress
   * ("0/1") or status ("Complete") line. Headings, tab labels and the countdown are ignored.
   * A triple without its progress line is not a readable row and is left out — a missing line
   * never becomes a fabricated quest.
   * @param {string[]} lines
   * @returns {Array<{ objective: string, reward: string | null, progress: string | null, complete: boolean }>}
   */
  function parseLines(lines) {
    var out = [];
    var arr = Array.isArray(lines) ? lines : [];
    var i = 0;
    while (i < arr.length) {
      var line = String(arr[i] || '').trim();
      i++;
      if (!line || DAILY_RE.test(line) || WEEKLY_RE.test(line)) continue;
      if (/^(daily|weekly|quests?)$/i.test(line)) continue;
      if (REWARD_RE.test(line) || PROGRESS_RE.test(line) || COMPLETE_RE.test(line)) continue;
      /** @type {string | null} */
      var reward = null;
      /** @type {string | null} */
      var progress = null;
      if (i < arr.length && REWARD_RE.test(String(arr[i] || '').trim())) { reward = String(arr[i]).trim(); i++; }
      if (i < arr.length && (PROGRESS_RE.test(String(arr[i] || '').trim()) || COMPLETE_RE.test(String(arr[i] || '').trim()))) {
        progress = String(arr[i]).trim();
        i++;
      }
      if (progress == null) continue;
      out.push({
        objective: line,
        reward: reward,
        progress: PROGRESS_RE.test(progress) ? progress.replace(/\s/g, '') : null,
        complete: COMPLETE_RE.test(progress),
      });
    }
    return out;
  }

  /**
   * Pure: normalize one read. An explicit scope hint wins; otherwise the countdown format
   * decides; with neither, the read is honestly scoped "unknown".
   * @param {any[]} parsed
   * @param {string} countdown
   * @param {string} [scopeHint]
   */
  function shapeRead(parsed, countdown, scopeHint) {
    var scope = scopeHint || countdownScope(countdown) || 'unknown';
    return {
      scope: scope,
      countdown: countdown || null,
      missions: Array.isArray(parsed) ? parsed : [],
      claimVisible: false,
      readAt: new Date().toISOString(),
    };
  }

  /**
   * DOM walk (thin): read whatever the Quests panel shows right now, without clicking anything.
   * Returns null when the panel is not open or shows no readable rows. Claim controls are
   * counted and planned (pure planClaims); activation never happens here.
   * @param {Document} doc
   * @returns {Record<string, any> | null}
   */
  function readQuests(doc) {
    if (!doc || !doc.querySelector) return null;
    var root = /** @type {HTMLElement | null} */ (doc.querySelector('.cozy-missions-panel'));
    if (!root || !root.textContent) return null;
    var lines = String(root.innerText || '').split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
    var countdown = '';
    for (var i = 0; i < lines.length; i++) {
      if (DAILY_RE.test(lines[i]) || WEEKLY_RE.test(lines[i])) { countdown = lines[i]; break; }
    }
    var parsed = parseLines(lines);
    if (!parsed.length) return null;
    /** @type {any} */
    var read = shapeRead(parsed, countdown);
    var claimCount = 0;
    try { claimCount = doc.querySelectorAll('.' + CLAIM_CLASS).length; } catch (e) { claimCount = 0; }
    read.claimCount = claimCount;
    read.claimVisible = claimCount > 0; // D1 field, kept for existing consumers
    read.claims = planClaims({ missions: read.missions, claimCount: claimCount });
    return read;
  }

  return { readQuests: readQuests, parseLines: parseLines, shapeRead: shapeRead, countdownScope: countdownScope, planClaims: planClaims };
});

// @ts-check
/* src/gift.js — read-only gift prompt/dialog classifier and the guarded clear plan.
 *
 * No clicks and no timers live here: the core reads these facts and performs the plan. The
 * classifier is deliberately narrow because a wrong tap opens a player profile or purchases the
 * Cozier upsell. A blob that is not positively a gift prompt is a cast prompt or a name tag; a
 * dialog that is not positively a Town Key claim is left alone and reported.
 *
 * UMD: browser global AutoFishGift, CommonJS require('./src/gift.js').
 */
/**
 * @param {any} root
 * @param {() => Record<string, any>} factory
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AutoFishGift = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Whole-word, deny-listed labels. A bare substring match would accept "Claim Cozier" or
  // "Open profile"; the vocabulary below accepts the game's case/spacing/punctuation variants and
  // the safe claim synonyms while any deny token vetoes the control outright.
  var CLAIM_TEXT = /^(claim|claim gift|claim gift box|collect|collect gift|receive|receive gift)$/i;
  var OPEN_TEXT = /^(open|open gift|open gift box)$/i;
  // The box's last step. A reward card that lingers over the water keeps the CAST! prompt hidden,
  // so a proven gift dialog may also be dismissed by its own exact Close control.
  var CLOSE_TEXT = /^(close|close dialog|close gift|done|ok|okay|continue|got it|dismiss)$/i;
  var GIFT_TEXT = /gift|town\s*key|starter\s+gift/i;
  var TOWN_KEY = /town\s*key/i;
  var PAID_TEXT = /subscribe|subscription|cozier|checkout|purchase|price|\$\s?\d/i;
  var PROFILE_TEXT = /send dm|burrows/i;
  var UPSELL_TEXT = /fish while you focus|focus with cozier|upgrade to cozier/i;
  var MAX_TEXT = 2000;

  /**
   * @param {any} el
   * @returns {string}
   */
  function textOf(el) {
    if (!el) return '';
    var t = el.innerText;
    if (t == null) t = el.textContent;
    return String(t || '').replace(/\s+/g, ' ').trim();
  }

  /**
   * Normalise a control label just enough to accept the game's decorative punctuation ("Open!",
   * "Claim »") without loosening the exact-word policy: the whole label still has to match.
   * @param {any} el
   */
  function controlLabel(el) {
    return controlText(el).replace(/[!！»›→]+$/g, '').trim();
  }

  /**
   * The label a player sees, with an accessible-name fallback. A button whose glyph is an icon can
   * still carry the words in aria-label/title; that is the only text the classifier can trust.
   * @param {any} el
   * @returns {string}
   */
  function controlText(el) {
    var t = textOf(el);
    if (t) return t;
    try {
      var a = el.getAttribute && el.getAttribute('aria-label');
      if (a) return String(a).trim();
      var title = el.getAttribute && el.getAttribute('title');
      if (title) return String(title).trim();
    } catch (e) {}
    return '';
  }

  /**
   * Lowercase, every punctuation run to a space, collapse. "Claim  Gift-Box!" and "claim gift box"
   * become the same token sequence; no character-level substring survives.
   * @param {string} text
   * @returns {string[]}
   */
  function labelWords(text) {
    return String(text == null ? '' : text)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/^\s+|\s+$/g, '')
      .split(' ')
      .filter(Boolean);
  }

  // A deny token anywhere in the label refuses it: these are the Cozier upsell, a purchase, a
  // profile/DM action, an economy number, or a shop/settings control. "Claim Cozier" is never a
  // Town Key claim even though it contains the verb.
  var DENY_WORD = /^(?:cozier|coziers|subscribe|subscription|purchase|buy|price|upgrade|profile|dm|dms|burrow|burrows|shop|store|settings|trade|invite|share|friend|friends|coin|coins|gem|gems|\d+)$/;
  var CLAIM_VERB = { claim: 1, collect: 1, receive: 1 };
  var CLAIM_FILLER = { gift: 1, gifts: 1, box: 1, boxes: 1, reward: 1, rewards: 1, town: 1, key: 1,
    now: 1, free: 1, item: 1, items: 1, starter: 1, the: 1, your: 1, a: 1, an: 1, all: 1 };
  var CLAIM_SET = Object.assign({}, CLAIM_VERB, CLAIM_FILLER);
  var OPEN_WORD = { open: 1, gift: 1, gifts: 1, box: 1, boxes: 1, starter: 1, the: 1, your: 1, now: 1 };
  var CLOSE_WORD = { close: 1, done: 1, ok: 1, okay: 1, continue: 1, dismiss: 1, got: 1, it: 1,
    thanks: 1, thank: 1, you: 1, back: 1, next: 1, dialog: 1, window: 1, the: 1 };

  /**
   * @param {string[]} words
   * @param {Record<string, number>} allowed
   */
  function everyWordIn(words, allowed) {
    for (var i = 0; i < words.length; i++) if (!allowed[words[i]]) return false;
    return true;
  }

  /**
   * @param {string[]} words
   * @param {Record<string, number>} set
   */
  function anyWordIn(words, set) {
    for (var i = 0; i < words.length; i++) if (set[words[i]]) return true;
    return false;
  }

  /**
   * What an enabled control inside a proven gift dialog means. Returns '' when it is not a safe
   * claim/open/close: unknown wording, any deny token, or an empty label. The whole word sequence
   * must fit one kind, so "Claim gift box" and "Collect" pass, "Claim Cozier" and "Claim 500 coins"
   * do not.
   * @param {any} el
   * @returns {'' | 'claim' | 'open' | 'close'}
   */
  function controlKind(el) {
    var words = labelWords(controlText(el));
    if (!words.length) return '';
    for (var i = 0; i < words.length; i++) if (DENY_WORD.test(words[i])) return '';
    if (anyWordIn(words, CLAIM_VERB) && everyWordIn(words, CLAIM_SET)) return 'claim';
    if (anyWordIn(words, OPEN_WORD) && everyWordIn(words, OPEN_WORD)) return 'open';
    if (anyWordIn(words, CLOSE_WORD) && everyWordIn(words, CLOSE_WORD)) return 'close';
    return '';
  }

  /**
   * Visible means laid out and not display/visibility/opacity hidden. A detached or zero-size
   * control is not clickable, so treating it as visible would let the core click into nothing.
   * @param {any} el
   */
  function visible(el) {
    if (!el || !el.getClientRects) return false;
    try {
      if (!el.getClientRects().length) return false;
      var doc = el.ownerDocument;
      var view = doc && doc.defaultView;
      if (!view || !view.getComputedStyle) return true;
      var cs = view.getComputedStyle(el);
      if (!cs) return true;
      return cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) !== 0;
    } catch (e) { return false; }
  }

  /**
   * The panel lives in a closed shadow root, so the game's DOM scan cannot see it. This guard is
   * still useful in a test or an older panel that mounted into light DOM.
   * @param {any} el
   */
  function inPanel(el) {
    try { return !!(el && el.closest && el.closest('#autofish-panel')); } catch (e) { return false; }
  }

  /**
   * Climb from a known gift element to the modal that owns it. The app uses a fixed inset overlay
   * for some rewards and role="dialog" for others; either is a dialog root, but the world is not.
   * @param {any} el
   */
  function dialogRoot(el) {
    if (!el) return null;
    try {
      var role = el.closest && el.closest('[role="dialog"], [aria-modal="true"]');
      if (role) return role;
    } catch (e) {}
    var node = el;
    for (var i = 0; node && i < 14; i++, node = node.parentElement) {
      var doc = el.ownerDocument;
      if (node === doc || node === (doc && doc.documentElement)) break;
      var cls = String(node.className || '');
      /** @type {any} */
      var style = null;
      try {
        var view = doc && doc.defaultView;
        style = view && view.getComputedStyle ? view.getComputedStyle(node) : null;
      } catch (e) { style = null; }
      if (style && style.position === 'fixed' && /(^|\s)(inset-0|fixed)(\s|$)/.test(cls)) return node;
      if (style && style.position === 'fixed' && String(style.zIndex || '') !== '') return node;
    }
    return null;
  }

  /**
   * Where to look for the box that belongs to a prompt: one band above the label and one below.
   *
   * The live layout puts the box above its OPEN! label with a gap of about one prompt height, and
   * the wrapping body above that (`Marlin's` screenshot: prompt 108x51 at 576,719, box 519..740 x
   * 505..666). A band the height of the prompt read only the gap and vetoed the real box, so the
   * band is 2.6 prompt heights: gap plus body plus the ribbon.
   *
   * Pure numbers in/out so the reference proportions can be checked without a canvas.
   * @param {{ cx: number, cy: number, w?: number, h?: number } | null | undefined} b
   * @returns {{ above: { x: number, y: number, w: number, h: number }, below: { x: number, y: number, w: number, h: number } } | null}
   */
  function giftArtBands(b) {
    if (!b) return null;
    var cx = Number(b.cx), cy = Number(b.cy);
    // A candidate without a centre is not a place; returning a NaN rect would make readUI throw
    // and swallow a region that never existed.
    if (!isFinite(cx) || !isFinite(cy)) return null;
    var w = Math.max(16, Math.round((Number(b.w) || 100) * 1.1));
    var h = Math.max(24, Math.round((Number(b.h) || 40) * 2.6));
    var x = Math.max(0, Math.round(cx - w / 2));
    var gap = Math.max(4, Math.round((Number(b.h) || 40) * 0.15));
    var half = (Number(b.h) || 40) / 2;
    return {
      above: { x: x, y: Math.max(0, Math.round(cy - half - gap - h)), w: w, h: h },
      below: { x: x, y: Math.max(0, Math.round(cy + half + gap)), w: w, h: h },
    };
  }

  /**
   * Clamp a sampled band to the UI canvas. The bands are computed from a world point and only
   * clamped at 0, so a prompt near the bottom or right edge can ask readUI for pixels past the
   * buffer; the read then fails and looks exactly like "no art". Pure numbers in/out.
   * @param {{ x: number, y: number, w: number, h: number } | null | undefined} r
   * @param {number} cw
   * @param {number} ch
   * @returns {{ x: number, y: number, w: number, h: number } | null}
   */
  function clampBand(r, cw, ch) {
    if (!r) return null;
    if (!isFinite(cw) || !isFinite(ch) || cw <= 0 || ch <= 0) return r;
    var w = Math.max(0, Math.min(Number(r.w) || 0, cw));
    var h = Math.max(0, Math.min(Number(r.h) || 0, ch));
    var x = Math.max(0, Math.min(Math.round(Number(r.x) || 0), Math.max(0, cw - w)));
    var y = Math.max(0, Math.min(Math.round(Number(r.y) || 0), Math.max(0, ch - h)));
    return { x: x, y: y, w: Math.round(w), h: Math.round(h) };
  }

  /**
   * The world prompt's shape window, in one place: wide and short, from a small tag to a card. A
   * name tag is smaller and a card is much larger. Pure numbers in, boolean out.
   * @param {Record<string, any> | null | undefined} b
   */
  function isGiftShaped(b) {
    if (!b) return false;
    var w = Number(b.w), h = Number(b.h);
    return isFinite(w) && isFinite(h) && w >= 45 && w <= 190 && h >= 22 && h <= 110;
  }

  /**
   * Gift-box art, read from the bands of world pixels above and below a prompt.
   *
   * The OPEN! bubble floats above the box; a player name tag does not. Seasonal props and
   * gift-costumed players are the reason a hue test alone is not enough: a pink-haired avatar in a
   * cream sweater satisfies any palette the wrapping does. So the box is also a *shape*: its body
   * is wider than the prompt, and the sampled band holds at least one row that is pink or warm all
   * the way across. A character occupies its own width with world around it and cannot.
   *
   * Pure on purpose (RGBA buffer in, plain numbers out) so it can be tested on a hand-built image.
   * @param {Uint8Array | Uint8ClampedArray | null | undefined} d
   * @param {number} w
   * @param {number} h
   * @returns {{ pink: number, cream: number, warm: number, green: number, fill: number, widest: number, ok: boolean } | null}
   */
  function classifyBoxArt(d, w, h) {
    if (!d || !w || !h) return null;
    var n = w * h, pink = 0, cream = 0, warm = 0, green = 0, solid = 0;
    var body = new Uint8Array(n);
    for (var p = 0, i = 0; p < n; p++, i += 4) {
      if (d[i + 3] < 140) continue;
      solid++;
      var r = d[i], g = d[i + 1], b = d[i + 2];
      if (r >= 140 && r - g >= 22 && r - b >= 14 && g >= 70) { pink++; body[p] = 1; }
      else if (r >= 205 && g >= 190 && b >= 150 && r - b >= 25 && r - b <= 90) cream++;
      else if (r >= 120 && r - g >= 45 && g < 90 && b < 110) { warm++; body[p] = 1; }
      else if (g >= 90 && g - r >= 18 && g - b >= 14) { green++; body[p] = 1; }
    }
    if (!n) return null;
    // Widest row of wrapping colour: the box's body spans the whole sampled band, an avatar does not.
    var widest = 0;
    for (var y = 0; y < h; y++) {
      var run = 0;
      for (var x = 0; x < w; x++) if (body[y * w + x]) run++;
      if (run > widest) widest = run;
    }
    var out = {
      pink: +(pink / n).toFixed(3),
      cream: +(cream / n).toFixed(3),
      warm: +(warm / n).toFixed(3),
      green: +(green / n).toFixed(3),
      fill: +(solid / n).toFixed(3),
      widest: +(widest / w).toFixed(3),
      ok: false,
    };
    // The measured reference box is a solid pink body with a cream ribbon over it. Holiday boxes
    // swap the body for deep red or green, so those bodies stand in for the pink.
    out.ok = (out.pink >= 0.03 || out.warm >= 0.02 || out.green >= 0.02) && out.cream >= 0.005 &&
      (out.pink + out.cream + out.warm + out.green) >= 0.045 && out.fill >= 0.25 && out.widest >= 0.7;
    return out;
  }

  /**
   * What a white bubble is. The world prompt is a wide, short white bubble whose glyphs are
   * purple/cream on a pink gift box; a player name tag is neutral opaque dark text, and CAST!/REEL!
   * are soft neutral text. `colored` is the measured share of saturated dark ink. It is 0 for a
   * name tag and non-zero for OPEN!, and a prompt needs either that ink or positively wrapping art
   * under it before the core may tap it.
   *
   * Fail closed, in this order: opaque glyph text is a name tag at any size (a coloured username is
   * not a gift box); a strange size is not the world prompt; and when the caller supplies the art
   * under the bubble, an unreadable band vetoes the gift reading. A soft-ink prompt whose band
   * could not be read at all is the one uncertainty the core may probe as `gift?`; a readable
   * band that says "not a box" still vetoes.
   * @param {Record<string, any> | null | undefined} candidate
   * @param {{ ok?: boolean } | null} [art] the box-art reading from classifyBoxArt
   * @returns {'gift' | 'gift?' | 'cast' | 'name-tag' | 'unknown'}
   */
  function classifyPrompt(candidate, art) {
    if (!candidate) return 'unknown';
    var dark = Number(candidate.gdark);
    var colored = Number(candidate.colored);
    if (!isFinite(dark)) dark = candidate.glyph === false ? 1 : 0;
    if (!isFinite(colored)) colored = 0;
    // Opaque tag ink never belongs to OPEN!: the bubble prints translucent purple letters, while a
    // name tag is opaque dark text. This has to come before the coloured check, because a player
    // with a coloured username otherwise satisfies the gift palette.
    if (candidate.glyph === false) return 'name-tag';
    // The reference OPEN! bubble is ~108x50; the boxed scan allows a little more. A name tag is
    // smaller; a card is much larger. Anything outside this shape is not the world prompt.
    if (!isGiftShaped(candidate)) return 'cast';
    if (colored >= 0.02 && dark >= 0.02) {
      // `undefined` art means the band could not be read; only a readable, non-box band vetoes.
      if (art && art.ok === false) return 'cast';
      return 'gift';
    }
    // The live OPEN! is white text with a lavender edge: its measured ink is soft, not saturated
    // (colored 0, dark 0.003 on the reference screenshot), so saturated ink alone cannot be the
    // only proof. Box art that is positively wrapping is the other half: a neutral prompt is a
    // gift only when the band above it shows a full-width wrapping body.
    if (art && art.ok === true) return 'gift';
    // The band could not be read at all (not "read and rejected"). The prompt is still gift-shaped
    // and soft-inked, so the core may hold briefly for one more read instead of casting through it.
    if (candidate.artUnreadable) return 'gift?';
    return 'cast';
  }

  /** Alias used by the task spec and by callers that want to name the input. */
  var classifyGiftPrompt = classifyPrompt;

  /**
   * Read the visible claim/gift dialog without touching it. Returns null when there is no visible
   * dialog that proves gift wording or a Town Key; an unrelated modal with an "Open" button is
   * never ours. Paid, profile and Cozier dialogs that also prove gift wording are returned too,
   * flagged, so the core can stand down instead of guessing from their buttons.
   * @param {Document | null | undefined} doc
   * @returns {Record<string, any> | null}
   */
  function readGiftDialog(doc) {
    if (!doc || !doc.querySelectorAll) return null;
    /** @type {any[]} */
    var roots = [];
    /** @param {any} el */
    function add(el) {
      if (el && roots.indexOf(el) < 0) roots.push(el);
    }
    try {
      var q = doc.querySelectorAll('[role="dialog"], [aria-modal="true"]');
      for (var i = 0; i < q.length; i++) add(q[i]);
    } catch (e) {}
    try {
      var bits = doc.querySelectorAll('.cozy-giftbox-scroll, .cozy-giftbox-open, .cozy-giftbox-row');
      for (var j = 0; j < bits.length; j++) add(dialogRoot(bits[j]));
    } catch (e) {}

    for (var k = 0; k < roots.length; k++) {
      var root = roots[k];
      if (!visible(root) || inPanel(root)) continue;
      var text = textOf(root).slice(0, MAX_TEXT);
      /** @type {any[]} */
      var buttons = [];
      try {
        var bs = root.querySelectorAll('button, [role="button"]');
        for (var b = 0; b < bs.length; b++) buttons.push(bs[b]);
      } catch (e) {}
      /** @type {any} */
      var claim = null;
      /** @type {any} */
      var open = null;
      /** @type {any} */
      var close = null;
      /** @type {Array<{ text: string, className: string }>} */
      var controls = [];
      for (var n = 0; n < buttons.length; n++) {
        var btn = buttons[n];
        if (!visible(btn) || inPanel(btn)) continue;
        var label = controlLabel(btn);
        if (!label) continue;
        var disabled = !!btn.disabled || !!(btn.getAttribute && btn.getAttribute('aria-disabled') === 'true');
        if (controls.length < 12) controls.push({ text: label, className: String(btn.className || '') });
        if (disabled) continue;
        var kind = controlKind(btn);
        if (!claim && kind === 'claim') claim = btn;
        if (!open && kind === 'open') open = btn;
        if (!close && kind === 'close') close = btn;
      }
      var upsell = UPSELL_TEXT.test(text);
      try {
        var up = doc.getElementById && doc.getElementById('focus-fishing-upgrade-description');
        if (up && visible(up)) upsell = true;
      } catch (e) {}
      var paid = PAID_TEXT.test(text);
      var profile = PROFILE_TEXT.test(text);
      var townKey = TOWN_KEY.test(text);
      var gift = GIFT_TEXT.test(text);
      // Proof comes from the dialog, never from a bare button. A Settings modal can also have an
      // Open control, and a random modal with a Claim button is not a gift box. Only gift wording
      // or a Town Key makes the dialog ours; then the exact Open/Claim controls are considered.
      if (!gift && !townKey) continue;
      // Current-game inventory rows and their Open buttons are absent from the result card. A
      // disabled Open control still proves the inventory step is on screen; only a result with no
      // inventory left is safe to dismiss after an Open.
      var boxes = 0;
      try {
        var owned = root.querySelectorAll('.cozy-giftbox-open, .cozy-giftbox-row');
        boxes = owned ? owned.length : 0;
      } catch (e) { boxes = 0; }
      return {
        visible: true,
        text: text,
        claim: claim,
        open: open,
        close: close,
        controls: controls,
        boxes: boxes,
        townKey: townKey,
        paid: paid,
        profile: profile,
        upsell: upsell,
        key: String(root.className || '') + '|' + text.slice(0, 120) + '|' +
          (claim ? controlLabel(claim) : '') + '|' + (open ? controlLabel(open) : ''),
      };
    }
    return null;
  }

  /**
   * Whether two gift candidates are the same world prompt after detector jitter. Position may
   * move a little with the camera; size is the stronger signal. A different gift prompt elsewhere
   * must not inherit another candidate's rejected status.
   * @param {Record<string, any> | null | undefined} a
   * @param {Record<string, any> | null | undefined} b
   * @returns {boolean}
   */
  function sameCandidate(a, b) {
    if (!a || !b) return false;
    return Math.abs((Number(a.cx) || 0) - (Number(b.cx) || 0)) <= 12 &&
      Math.abs((Number(a.cy) || 0) - (Number(b.cy) || 0)) <= 12 &&
      Math.abs((Number(a.w) || 0) - (Number(b.w) || 0)) <= 6 &&
      Math.abs((Number(a.h) || 0) - (Number(b.h) || 0)) <= 6;
  }

  /**
   * Decide the next gift action. `read` is deliberately plain data so the core can build it from
   * the world, the DOM and the session facts without this module knowing any of them.
   *
   * Actions:
   *   tap-prompt   — tap the confirmed OPEN! bubble once (the core's guarded path)
   *   click-open   — click the exact visible Open control; the box's first step
   *   click-claim  — click the exact visible claim control; only with a proven Town Key
   *   wait         — the prompt was just tapped; give the dialog a moment
   *   blocked      — no more input; the owner must clear it
   *   none         — nothing to do
   * @param {Record<string, any> | null | undefined} read
   * @returns {{ action: string, reason: string }}
   */
  function planGiftClear(read) {
    var r = read || {};
    if (r.hidden) return { action: 'none', reason: 'hidden' };
    if (r.profileOpen) return { action: 'none', reason: 'profile-open' };
    if (r.focus) return { action: 'none', reason: 'focus' };
    var d = r.dialog;
    if (d && d.visible) {
      // These are not a gift clear problem. The profile/upsell/focus holds own the pause and must
      // not receive a click from the gift path.
      if (d.profile) return { action: 'none', reason: 'profile-dialog' };
      if (d.upsell) return { action: 'none', reason: 'upsell' };
      if (d.paid) return { action: 'blocked', reason: 'paid-dialog' };
      // The box has two shapes: an Open step followed by a Town Key Claim (older boxes), or Open
      // swapping straight to a result card with no Claim (the current modal). The Open control is
      // only safe inside a dialog that already proved gift words (readGiftDialog refuses the rest).
      // A dialog this episode acted on, whose claim/open control is gone (or disabled), may be
      // dismissed by its own exact Close control; a fresh dialog is never closed before we act.
      if (d.close && !d.claim && (r.claimed || (r.opened && !d.open && !d.boxes))) {
        return { action: 'click-close', reason: 'gift-close' };
      }
      if (d.claim && d.townKey) return { action: 'click-claim', reason: 'town-key-claim' };
      if (d.open) return { action: 'click-open', reason: 'gift-open' };
      if (!d.claim) return { action: 'blocked', reason: 'claim-control-missing' };
      return { action: 'blocked', reason: 'claim-not-town-key' };
    }
    if (r.prompt && r.prompt.kind === 'gift') {
      if (r.lastActAt && r.now != null && r.now - r.lastActAt < 1500) {
        return { action: 'wait', reason: 'open-settling' };
      }
      if ((r.tries || 0) >= 3) return { action: 'blocked', reason: 'open-attempts' };
      return { action: 'tap-prompt', reason: 'gift-prompt' };
    }
    // A white prompt that cannot be read is not a cast prompt: the old code would tap it as a name
    // tag or cast through it. After five seconds of it, the honest answer is a manual gift hold.
    if (r.refusedMs != null && r.refusedMs > 5000) return { action: 'blocked', reason: 'prompt-unreadable' };
    return { action: 'none', reason: 'no-gift' };
  }

  return {
    classifyPrompt,
    classifyGiftPrompt,
    classifyBoxArt,
    giftArtBands,
    isGiftShaped,
    sameCandidate,
    readGiftDialog,
    planGiftClear,
    CLAIM_TEXT,
    OPEN_TEXT,
    CLOSE_TEXT,
    TOWN_KEY,
    normalizeLabel: function (text) { return labelWords(text).join(' '); },
    controlKind,
    clampBand,
  };
});

// @ts-check
/* src/trophystar.js — find the flat shiny star baked into a saved capture, and paint it out.
 *
 * The trophy lightbox shows the game's own catch-card capture. A shiny card prints one static
 * frame of the game's twinkle on its nameplate, and the panel's job here is to replace it with the
 * animated sprite the game itself uses (sheet-ui-fishing-0.json, shiny-star/star1..star7). The
 * star's position inside the card is not fixed: the nameplate wraps, card art differs by rarity,
 * and the capture is cropped and downscaled before it is stored. So the star is located, not
 * assumed: the caller supplies the alpha masks of every animation frame and this module matches
 * their silhouette against "ink" pixels in the nameplate band.
 *
 * Everything here is pure (RGBA buffers and alpha masks in, plain numbers and buffers out), so it
 * runs in the unit suite on hand-built images. No DOM, no canvas, no game access.
 *
 * UMD: browser global AutoFishTrophyStar, CommonJS require('./src/trophystar.js').
 */
/**
 * @param {any} root
 * @param {() => Record<string, any>} factory
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AutoFishTrophyStar = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /**
   * Alpha of one sprite frame as a 0..1 coverage map. The star sprites carry their shape in alpha;
   * colour differs per frame (the twinkle alternates), so geometry is the only stable signal.
   * @param {Uint8Array | Uint8ClampedArray} data RGBA
   * @param {number} w
   * @param {number} h
   */
  function maskFromAlpha(data, w, h) {
    var out = new Float32Array(w * h);
    for (var p = 0, i = 3; p < out.length; p++, i += 4) out[p] = data[i] / 255;
    return { w: w, h: h, data: out };
  }

  /**
   * Union of several frames: every pixel any frame lights up belongs to the silhouette, so one
   * match finds the star wherever it moves inside the twinkle.
   * @param {Array<{ w: number, h: number, data: Float32Array } | null | undefined>} masks
   */
  function unionMasks(masks) {
    var list = (masks || []).filter(Boolean);
    var first = list[0];
    if (!first || !first.w || !first.h) return null;
    var w = first.w, h = first.h;
    var out = new Float32Array(w * h);
    list.forEach(function (m) {
      if (!m || m.w !== w || m.h !== h) return;
      for (var p = 0; p < out.length; p++) if (m.data[p] > out[p]) out[p] = m.data[p];
    });
    return { w: w, h: h, data: out };
  }

  /**
   * The card's nameplate band, as a fraction of the stored capture. The star prints beside the
   * species name on the upper half of the card; the lower half holds weight, quality and value.
   * @param {number} w
   * @param {number} h
   */
  function nameplateBounds(w, h) {
    return {
      x0: Math.max(0, Math.round(w * 0.52)),
      y0: Math.max(0, Math.round(h * 0.24)),
      x1: Math.min(w, Math.round(w * 0.99)),
      y1: Math.min(h, Math.round(h * 0.62)),
    };
  }

  /**
   * Locate the star inside `bounds` by matching the frame silhouette against ink pixels.
   *
   * The scale search runs over the caller's minWidth..maxWidth (the panel asks for 3–20% of the
   * capture width, which covers the printed star and its HiDPI variants); the default is 9–34 px.
   * Positions use a 2 px stride; the score subtracts ink that lands just outside the silhouette, so
   * a busy name or a printed border does not win by accident.
   *
   * @param {{ data: Uint8Array | Uint8ClampedArray, w?: number, h?: number, width?: number, height?: number }} img
   * @param {{ w: number, h: number, data: Float32Array }} mask union silhouette
   * @param {{ x0: number, y0: number, x1: number, y1: number } | null} [bounds]
   * @param {{ minWidth?: number, maxWidth?: number, steps?: number, minScore?: number }} [opts]
   * @returns {{ x: number, y: number, w: number, h: number, score: number } | null}
   */
  function findStarIn(img, mask, bounds, opts) {
    var o = opts || {};
    // Accepts a plain {data,w,h} buffer or a DOM ImageData (which names its size width/height).
    var W = img.w || img.width, H = img.h || img.height, d = img.data;
    if (!W || !H) return null;
    var b = bounds || nameplateBounds(W, H);
    var x0 = Math.max(0, Math.min(W - 1, b.x0 | 0));
    var y0 = Math.max(0, Math.min(H - 1, b.y0 | 0));
    var x1 = Math.max(x0 + 1, Math.min(W, b.x1 | 0));
    var y1 = Math.max(y0 + 1, Math.min(H, b.y1 | 0));
    var bw = x1 - x0, bh = y1 - y0;
    if (bw < 12 || bh < 12) return null;
    // Background is the row's dominant colour (a coarse colour mode, averaged back to full
    // precision), so the star is whatever does not match its own row. The nameplate is a wide
    // flat tile, so it wins every row it covers even when the printed name or the star takes a
    // slice of it. A right-hand strip looked simpler but broke whenever the plate stopped short
    // of that strip: the card's cream margin became the background and the whole plate turned to
    // "ink". A chroma test also failed on the real atlas, whose dim frames average chroma 43
    // against a tan plate's 48.
    var ink = new Uint8Array(bw * bh);
    var counts = new Int32Array(32768);
    for (var y = 0; y < bh; y++) {
      var keys = [];
      for (var sx = 0; sx < bw; sx++) {
        var si = ((y + y0) * W + (x0 + sx)) * 4;
        if (d[si + 3] < 140) continue;
        var key = ((d[si] >> 3) << 10) | ((d[si + 1] >> 3) << 5) | (d[si + 2] >> 3);
        if (!counts[key]) keys.push(key);
        counts[key]++;
      }
      var bestKey = -1, bestN = 0;
      for (var kk = 0; kk < keys.length; kk++) {
        if (counts[keys[kk]] > bestN) { bestN = counts[keys[kk]]; bestKey = keys[kk]; }
      }
      var sr = 0, sg = 0, sb = 0, sn = 0;
      if (bestKey >= 0) {
        for (sx = 0; sx < bw; sx++) {
          si = ((y + y0) * W + (x0 + sx)) * 4;
          if (d[si + 3] < 140) continue;
          var k2 = ((d[si] >> 3) << 10) | ((d[si + 1] >> 3) << 5) | (d[si + 2] >> 3);
          if (k2 !== bestKey) continue;
          sr += d[si]; sg += d[si + 1]; sb += d[si + 2]; sn++;
        }
      }
      for (kk = 0; kk < keys.length; kk++) counts[keys[kk]] = 0;
      if (!sn) continue;
      var bg = { r: sr / sn, g: sg / sn, b: sb / sn };
      for (var x = 0; x < bw; x++) {
        var i = ((y + y0) * W + (x + x0)) * 4;
        if (d[i + 3] < 150) continue;
        var dr = d[i] - bg.r, dg = d[i + 1] - bg.g, db = d[i + 2] - bg.b;
        ink[y * bw + x] = (dr * dr + dg * dg + db * db) > 900 ? 1 : 0;
      }
    }
    // Connected components of ink. The star is an isolated blob roughly its own size; the card's
    // cream margin beside the nameplate is a big rectangle, and a diamond template fits inside a
    // corner of it unless the blob itself is checked. One flood fill, then a bbox test per match.
    var comp = new Int32Array(bw * bh).fill(-1);
    var compBox = [];
    var stack = [];
    for (var cy = 0; cy < bh; cy++) {
      for (var cx = 0; cx < bw; cx++) {
        if (!ink[cy * bw + cx] || comp[cy * bw + cx] >= 0) continue;
        var id = compBox.length;
        var box = { x0: cx, y0: cy, x1: cx, y1: cy };
        comp[cy * bw + cx] = id;
        stack.push(cy * bw + cx);
        while (stack.length) {
          var at = stack.pop();
          var ax = at % bw, ay = (at / bw) | 0;
          if (ax < box.x0) box.x0 = ax; if (ax > box.x1) box.x1 = ax;
          if (ay < box.y0) box.y0 = ay; if (ay > box.y1) box.y1 = ay;
          if (ax > 0 && ink[at - 1] && comp[at - 1] < 0) { comp[at - 1] = id; stack.push(at - 1); }
          if (ax + 1 < bw && ink[at + 1] && comp[at + 1] < 0) { comp[at + 1] = id; stack.push(at + 1); }
          if (ay > 0 && ink[at - bw] && comp[at - bw] < 0) { comp[at - bw] = id; stack.push(at - bw); }
          if (ay + 1 < bh && ink[at + bw] && comp[at + bw] < 0) { comp[at + bw] = id; stack.push(at + bw); }
        }
        compBox.push(box);
      }
    }
    function blobFits(ox, oy, sc) {
      for (var k = 0; k < sc.on.length; k++) {
        var p = sc.on[k];
        var at = (oy + ((p / sc.sw) | 0)) * bw + ox + (p % sc.sw);
        if (!ink[at]) continue;
        var box = compBox[comp[at]];
        if (!box) return false;
        return (box.x1 - box.x0 + 1) <= sc.sw * 1.9 && (box.y1 - box.y0 + 1) <= sc.sh * 2.2;
      }
      return false;
    }

    var minWidth = o.minWidth == null ? 9 : o.minWidth;
    var maxWidth = o.maxWidth == null ? Math.min(34, bw) : Math.min(o.maxWidth, bw);
    var steps = o.steps == null ? 7 : Math.max(1, o.steps);
    if (maxWidth < minWidth) return null;
    // One sparse sample per scale: a sparkle has ~100 lit pixels and 64 of them score the same.
    /** @type {Array<{ sw: number, sh: number, on: number[], off: number[] }>} */
    var scales = [];
    for (var s = 0; s < steps; s++) {
      var sw = Math.round(minWidth + (maxWidth - minWidth) * (steps === 1 ? 0 : s / (steps - 1)));
      var sh = Math.max(4, Math.round(sw * mask.h / mask.w));
      if (sw > bw || sh > bh) continue;
      var on = [], off = [];
      for (var my = 0; my < sh; my++) {
        var sy = Math.min(mask.h - 1, Math.floor(my * mask.h / sh));
        for (var mx = 0; mx < sw; mx++) {
          var sx = Math.min(mask.w - 1, Math.floor(mx * mask.w / sw));
          (mask.data[sy * mask.w + sx] >= 0.5 ? on : off).push(my * sw + mx);
        }
      }
      if (on.length < 20) continue;
      var keep = function (list, cap) {
        if (list.length <= cap) return list;
        var step = Math.ceil(list.length / cap);
        var out = [];
        for (var i = 0; i < list.length; i += step) out.push(list[i]);
        return out;
      };
      scales.push({ sw: sw, sh: sh, on: keep(on, 72), off: keep(off, 40) });
    }
    if (!scales.length) return null;

    // Four silhouette anchors (top tip, bottom tail, left arm, right edge), measured from the
    // union rather than hard-coded: a horizontal plate edge can imitate a star's fill, but it
    // cannot be inked at the top and the bottom of the same small box, nor on both sides.
    // The sprite may not touch its frame's edges (a hand-built or re-cropped star can sit inset),
    // so the anchor bands come from the mask's own bounding box, not the frame border.
    var mbx0 = mask.w, mbx1 = -1, mby0 = mask.h, mby1 = -1;
    for (var by = 0; by < mask.h; by++) {
      for (var bx = 0; bx < mask.w; bx++) {
        if (mask.data[by * mask.w + bx] < 0.5) continue;
        if (bx < mbx0) mbx0 = bx;
        if (bx > mbx1) mbx1 = bx;
        if (by < mby0) mby0 = by;
        if (by > mby1) mby1 = by;
      }
    }
    if (mbx1 < mbx0 || mby1 < mby0) return null;
    var bandX = Math.max(1, Math.floor((mbx1 - mbx0 + 1) * 0.15));
    var bandY = Math.max(1, Math.floor((mby1 - mby0 + 1) * 0.15));

    function bandAnchor(y0b, y1b, x0b, x1b) {
      var sx = 0, sy = 0, n = 0;
      for (var yy = y0b; yy <= y1b; yy++) {
        for (var xx = x0b; xx <= x1b; xx++) {
          if (mask.data[yy * mask.w + xx] < 0.5) continue;
          sx += xx; sy += yy; n++;
        }
      }
      return n ? { x: sx / n / (mask.w - 1), y: sy / n / (mask.h - 1) } : null;
    }
    /** @type {Array<{ x: number, y: number }>} */
    var anchors = [];
    var anchorCandidates = [
      bandAnchor(mby0, mby0 + bandY, mbx0, mbx1),
      bandAnchor(mby1 - bandY, mby1, mbx0, mbx1),
      bandAnchor(mby0, mby1, mbx0, mbx0 + bandX),
      bandAnchor(mby0, mby1, mbx1 - bandX, mbx1),
    ];
    for (var ac = 0; ac < anchorCandidates.length; ac++) {
      var cand = anchorCandidates[ac];
      if (cand) anchors.push(cand);
    }
    if (anchors.length < 4) return null;

    function anchorInk(ox, oy, sc, tol) {
      for (var a = 0; a < anchors.length; a++) {
        var ax = ox + Math.round(anchors[a].x * (sc.sw - 1));
        var ay = oy + Math.round(anchors[a].y * (sc.sh - 1));
        var found = 0;
        for (var dy = -tol; dy <= tol && !found; dy++) {
          for (var dx = -tol; dx <= tol && !found; dx++) {
            var px = ax + dx, py = ay + dy;
            if (px < 0 || py < 0 || px >= bw || py >= bh) continue;
            if (ink[py * bw + px]) found = 1;
          }
        }
        if (!found) return false;
      }
      return true;
    }

    /** A solid patch or a window ringed by another colour is a corner, not a sparkle. */
    function shapePlausible(ox, oy, sc) {
      var grid = 0;
      for (var gy = 0; gy < 5; gy++) {
        for (var gx = 0; gx < 5; gx++) {
          grid += ink[(oy + ((gy * (sc.sh - 1) / 4) | 0)) * bw + ox + ((gx * (sc.sw - 1) / 4) | 0)];
        }
      }
      if (grid > 21) return false;                 // 84% solid: a plate area, not a sprite
      var ring = 0, ringN = 0, x, y;
      for (x = ox - 1; x <= ox + sc.sw; x++) {
        if (x < 0 || x >= bw) continue;
        if (oy > 0) { ring += ink[(oy - 1) * bw + x]; ringN++; }
        if (oy + sc.sh < bh) { ring += ink[(oy + sc.sh) * bw + x]; ringN++; }
      }
      for (y = oy; y < oy + sc.sh; y++) {
        if (ox > 0) { ring += ink[y * bw + ox - 1]; ringN++; }
        if (ox + sc.sw < bw) { ring += ink[y * bw + ox + sc.sw]; ringN++; }
      }
      // The printed name may sit on one side; more than half the ring means the window is inside
      // a larger ink region (a card corner or a solid block) rather than around an isolated star.
      return !ringN || ring / ringN <= 0.5;
    }

    function scoreAt(ox, oy, sc, tol) {
      if (!blobFits(ox, oy, sc)) return 0;
      if (!shapePlausible(ox, oy, sc)) return 0;
      if (!anchorInk(ox, oy, sc, tol)) return 0;
      var hit = 0, k, p;
      for (k = 0; k < sc.on.length; k++) {
        p = sc.on[k];
        hit += ink[(oy + ((p / sc.sw) | 0)) * bw + ox + (p % sc.sw)];
      }
      var cover = hit / sc.on.length;
      if (cover < 0.42) return 0;
      var stray = 0;
      for (k = 0; k < sc.off.length; k++) {
        p = sc.off[k];
        stray += ink[(oy + ((p / sc.sw) | 0)) * bw + ox + (p % sc.sw)];
      }
      var penalty = sc.off.length ? (stray / sc.off.length) : 0;
      return cover - penalty * 0.35;
    }

    // Coarse pass over every fourth pixel, then a 1 px refinement around the winner. A full
    // stride-1 scan is 30x the work for the same answer and would block the lightbox for ~90 ms.
    /** @type {{ ox: number, oy: number, score: number, sc: any } | null} */
    var coarse = null;
    for (var scIdx = 0; scIdx < scales.length; scIdx++) {
      var sc0 = scales[scIdx];
      for (var coy = 0; coy + sc0.sh <= bh; coy += 4) {
        for (var cox = 0; cox + sc0.sw <= bw; cox += 4) {
          var cScore = scoreAt(cox, coy, sc0, 2);
          if (!coarse || cScore > coarse.score) coarse = { ox: cox, oy: coy, score: cScore, sc: sc0 };
        }
      }
    }
    if (!coarse || coarse.score < 0.3) return null;

    /** @type {{ x: number, y: number, w: number, h: number, score: number } | null} */
    var best = null;
    for (var scJ = 0; scJ < scales.length; scJ++) {
      var scf = scales[scJ];
      var oy0 = Math.max(0, coarse.oy - 5), oy1 = Math.min(bh - scf.sh, coarse.oy + 5);
      var ox0 = Math.max(0, coarse.ox - 5), ox1 = Math.min(bw - scf.sw, coarse.ox + 5);
      for (var roy = oy0; roy <= oy1; roy++) {
        for (var rox = ox0; rox <= ox1; rox++) {
          var rScore = scoreAt(rox, roy, scf, 1);
          if (!best || rScore > best.score) {
            best = { x: rox + x0, y: roy + y0, w: scf.sw, h: scf.sh, score: +rScore.toFixed(3) };
          }
        }
      }
    }
    var minScore = o.minScore == null ? 0.52 : o.minScore;
    if (!best || best.score < minScore) return null;

    // Tighten the rect to the ink the match actually covers. A scale search can settle one step
    // small (the dense core scores a touch higher than the full sprite), and an overlay placed on
    // that smaller rect would leave the printed star's arms poking out. The component set inside
    // the box is the printed star, so its exact bounds win; the cap stops a touch of printed name
    // from stretching the box into a different shape.
    var obx0 = Math.max(0, (best.x - x0) - 1), oby0 = Math.max(0, (best.y - y0) - 1);
    var obx1 = Math.min(bw - 1, (best.x - x0) + best.w), oby1 = Math.min(bh - 1, (best.y - y0) + best.h);
    var seen = {};
    var bx0 = bw, by0 = bh, bx1 = -1, by1 = -1;
    for (y = oby0; y <= oby1; y++) {
      for (x = obx0; x <= obx1; x++) {
        var li = comp[y * bw + x];
        if (li < 0 || seen[li]) continue;
        seen[li] = 1;
        var cb = compBox[li];
        if (!cb) continue;
        if (cb.x0 < bx0) bx0 = cb.x0; if (cb.x1 > bx1) bx1 = cb.x1;
        if (cb.y0 < by0) by0 = cb.y0; if (cb.y1 > by1) by1 = cb.y1;
      }
    }
    if (bx1 >= bx0 && by1 >= by0) {
      var nw = bx1 - bx0 + 1, nh = by1 - by0 + 1;
      if (nw >= best.w * 0.75 && nh >= best.h * 0.75 && nw <= best.w * 1.6 && nh <= best.h * 1.6) {
        best = { x: bx0 + x0, y: by0 + y0, w: nw, h: nh, score: best.score };
      }
    }
    return best;
  }

  /**
   * Null-safe entry point: the match body wants a non-null image and mask, and TS keeps captured
   * variables at their declared (nullable) type inside closures, so the guard lives here.
   *
   * @param {{ data: Uint8Array | Uint8ClampedArray, w?: number, h?: number, width?: number, height?: number }} img
   * @param {{ w: number, h: number, data: Float32Array } | null} mask union silhouette
   * @param {{ x0: number, y0: number, x1: number, y1: number } | null} [bounds]
   * @param {{ minWidth?: number, maxWidth?: number, steps?: number, minScore?: number }} [opts]
   * @returns {{ x: number, y: number, w: number, h: number, score: number } | null}
   */
  function findStar(img, mask, bounds, opts) {
    if (!img || !mask || !mask.data || !img.data) return null;
    return findStarIn(img, mask, bounds, opts);
  }

  /**
   * Paint the star out by filling each covered column from the plate just above and below it.
   * A flat plate becomes a flat patch; a plate edge that runs through the star keeps its side,
   * because each column reads its own neighbouring colour instead of one global fill.
   *
   * @param {{ data: Uint8Array | Uint8ClampedArray, w?: number, h?: number, width?: number, height?: number }} img
   * @param {{ x: number, y: number, w: number, h: number }} hit
   * @param {{ w: number, h: number, data: Float32Array }} mask
   * @returns {{ data: Uint8ClampedArray, filled: number } | null}
   */
  function scrubStar(img, hit, mask) {
    if (!img || !hit || !mask || !img.data) return null;
    var W = img.w || img.width, H = img.h || img.height;
    if (!W || !H) return null;
    var out = new Uint8ClampedArray(img.data);
    var x0 = Math.max(0, hit.x | 0), y0 = Math.max(0, hit.y | 0);
    var w = Math.max(1, Math.min(W - x0, hit.w | 0));
    var h = Math.max(1, Math.min(H - y0, hit.h | 0));
    var covered = new Uint8Array(w * h);
    var filled = 0;
    for (var y = 0; y < h; y++) {
      var sy = Math.min(mask.h - 1, Math.floor(y * mask.h / h));
      for (var x = 0; x < w; x++) {
        var sx = Math.min(mask.w - 1, Math.floor(x * mask.w / w));
        if (mask.data[sy * mask.w + sx] >= 0.35) covered[y * w + x] = 1;
      }
    }
    for (var col = 0; col < w; col++) {
      var gx = x0 + col;
      // Nearest opaque plate sample above and below this column, outside the patch.
      var up = -1, down = -1;
      for (var ay = y0 - 2; ay >= Math.max(0, y0 - 8); ay--) {
        var ui = (ay * W + gx) * 4;
        if (out[ui + 3] > 180) { up = ay; break; }
      }
      for (var by = y0 + h + 1; by <= Math.min(H - 1, y0 + h + 8); by++) {
        var di = (by * W + gx) * 4;
        if (out[di + 3] > 180) { down = by; break; }
      }
      if (up < 0 && down < 0) continue;
      // Same column, nearest plate sample: a flat plate stays flat, and a plate edge running
      // through the star keeps its own side because every column reads its own neighbour.
      var midY = y0 + h / 2;
      var useUp = up >= 0 && (down < 0 || (midY - up) <= (down - midY));
      var src = ((useUp ? up : down) * W + gx) * 4;
      var r = out[src], g = out[src + 1], b = out[src + 2], a = out[src + 3];
      for (var row = 0; row < h; row++) {
        var c = row * w + col;
        if (!covered[c]) continue;
        var pi = ((y0 + row) * W + gx) * 4;
        out[pi] = r; out[pi + 1] = g; out[pi + 2] = b; out[pi + 3] = a;
        filled++;
      }
    }
    return { data: out, filled: filled };
  }

  return {
    maskFromAlpha,
    unionMasks,
    nameplateBounds,
    findStar,
    scrubStar,
  };
});

// @ts-check
/* src/receipt.js — pure run receipts for the Last run panel row.
 *
 * A receipt is an aggregate, never an attempt log: counts, intervals, pause buckets, reload
 * reasons, the best catch and the guard/blind snapshot. It takes plain state in and returns plain
 * data; no DOM, storage, clocks or fetch belong in this file.
 *
 * UMD: browser global AutoFishReceipt, CommonJS require('./src/receipt.js').
 */
/**
 * @param {any} root
 * @param {() => Record<string, any>} factory
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AutoFishReceipt = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = 1;
  var LIMIT = 5;
  var EVENT_CAP = 80;
  var RELOAD_CAP = 20;
  var KEY_PREFIX = 'autofish:receipt:v1:';
  var RARITY_RANK = { Common: 0, Uncommon: 1, Rare: 2, Epic: 3, Legendary: 4, Secret: 5, Halloween: 6, Christmas: 7 };

  /** @param {any} n @returns {number | null} */
  function finite(n) {
    return typeof n === 'number' && isFinite(n) ? n : null;
  }
  /** @param {any} n @returns {number} */
  function nonNegative(n) {
    var v = finite(n);
    return v == null ? 0 : Math.max(0, v);
  }
  /** @param {any} n @returns {number} */
  function integer(n) {
    var v = finite(n);
    return v == null ? 0 : Math.max(0, Math.round(v));
  }
  /** @param {any} v @param {number} [max] @returns {string} */
  function cleanText(v, max) {
    var s = v == null ? '' : String(v).replace(/\s+/g, ' ').trim();
    var cap = max == null ? 160 : max;
    return s.length > cap ? s.slice(0, cap) : s;
  }
  /** @param {any} value @returns {number | null} */
  function timestamp(value) {
    // exportRun() dates the run in ISO, while the panel and attempt rows use wall-clock ms. Accept
    // both so the documented export-only contract is real, not only the panel's numeric path.
    var n = finite(value);
    if (n == null && typeof value === 'string' && value) {
      var parsed = Date.parse(value);
      n = isFinite(parsed) ? parsed : null;
    }
    return n != null && n > 0 ? Math.round(n) : null;
  }

  /** A catch is "best" by weight when both have one; otherwise the rarer species wins. */
  function compareBest(a, b) {
    if (!a) return b || null;
    if (!b) return a;
    var aw = finite(a.weightKg), bw = finite(b.weightKg);
    if (aw != null || bw != null) {
      if (aw == null) return b;
      if (bw == null) return a;
      if (aw !== bw) return aw > bw ? a : b;
    }
    var ar = RARITY_RANK[a.rarity] == null ? -1 : RARITY_RANK[a.rarity];
    var br = RARITY_RANK[b.rarity] == null ? -1 : RARITY_RANK[b.rarity];
    if (ar !== br) return ar > br ? a : b;
    return (finite(a.at) || 0) >= (finite(b.at) || 0) ? a : b;
  }

  /** @param {any} v */
  function normalizeBest(v) {
    if (!v || typeof v !== 'object') return null;
    var species = cleanText(v.species, 80);
    if (!species) return null;
    var kg = finite(v.weightKg);
    return {
      species: species,
      rarity: cleanText(v.rarity, 24) || null,
      weightKg: kg == null ? null : +kg.toFixed(3),
      weight: cleanText(v.weight, 24) || null,
      at: timestamp(v.at),
    };
  }

  /** @param {any[]} attempts */
  function bestFromAttempts(attempts) {
    var best = null;
    for (var i = 0; i < attempts.length; i++) {
      var a = attempts[i];
      if (!a || a.verdict !== 'caught' || !a.species) continue;
      best = compareBest(best, normalizeBest({
        species: a.species, rarity: a.rarity, weightKg: a.weightKg,
        weight: a.weight, at: a.startAt,
      }));
    }
    return best;
  }

  /** @param {any} e */
  function normalizeEvent(e) {
    if (!e || typeof e !== 'object') return null;
    var at = timestamp(e.at);
    var type = cleanText(e.type, 20);
    if (at == null || !type) return null;
    var out = {
      at: at,
      type: type,
      reason: cleanText(e.reason, 40) || null,
    };
    if (type === 'pause' && e.ms != null) out.ms = Math.min(24 * 60 * 60 * 1000, nonNegative(e.ms));
    if (type === 'reload') {
      out.outcome = cleanText(e.outcome, 20) || 'reloaded';
      out.continued = e.continued == null
        ? !(out.outcome === 'reload-failed' || out.outcome === 'refused')
        : e.continued !== false;
    }
    return out;
  }

  /** @param {any[]} list */
  function normalizeEvents(list) {
    var out = [];
    /** @type {Record<string, number>} */
    var seen = {};
    for (var i = 0; i < list.length; i++) {
      var e = normalizeEvent(list[i]);
      if (!e) continue;
      // An optimistic reload event and its amended failure share at/reason; the later record is
      // the final one, so replace rather than keep both. Other event types keep their full key.
      var key = (e.type === 'reload' || e.type === 'pause')
        ? [e.at, e.type, e.reason].join('|')
        : [e.at, e.type, e.reason, e.outcome, e.ms].join('|');
      if (seen[key] != null) {
        out[seen[key]] = e;
        continue;
      }
      seen[key] = out.length;
      out.push(e);
    }
    out.sort(function (a, b) { return a.at - b.at; });
    return out.length > EVENT_CAP ? out.slice(out.length - EVENT_CAP) : out;
  }

  /** @param {any} r */
  function normalizeReload(r) {
    if (!r || typeof r !== 'object') return null;
    var at = timestamp(r.at);
    if (at == null) return null;
    var outcome = cleanText(r.outcome, 20) || 'reloaded';
    return {
      at: at,
      reason: cleanText(r.reason, 40) || 'unknown',
      outcome: outcome,
      continued: r.continued == null
        ? !(outcome === 'reload-failed' || outcome === 'refused')
        : r.continued !== false,
    };
  }

  /** @param {any[]} list */
  function normalizeReloads(list) {
    var out = [];
    /** @type {Record<string, number>} */
    var seen = {};
    for (var i = 0; i < list.length; i++) {
      var r = normalizeReload(list[i]);
      if (!r) continue;
      // One navigation per timestamp/reason. The amended outcome replaces the optimistic one.
      var key = [r.at, r.reason].join('|');
      if (seen[key] != null) {
        out[seen[key]] = r;
        continue;
      }
      seen[key] = out.length;
      out.push(r);
    }
    out.sort(function (a, b) { return a.at - b.at; });
    return out.length > RELOAD_CAP ? out.slice(out.length - RELOAD_CAP) : out;
  }

  /** Pause buckets are the close-out milliseconds recorded on pause events. */
  function pauseTotals(events) {
    var byReason = {};
    var total = 0;
    for (var i = 0; i < events.length; i++) {
      var e = events[i];
      if (e.type !== 'pause' || !finite(e.ms)) continue;
      var reason = e.reason || 'other';
      byReason[reason] = (byReason[reason] || 0) + e.ms;
      total += e.ms;
    }
    var rows = Object.keys(byReason).map(function (reason) {
      return { reason: reason, ms: Math.round(byReason[reason]) };
    }).sort(function (a, b) { return b.ms - a.ms || (a.reason < b.reason ? -1 : 1); });
    return { totalMs: Math.round(total), byReason: rows };
  }

  /** @param {any} value */
  function shallowFacts(value) {
    if (!value || typeof value !== 'object') return null;
    var out = {};
    for (var k in value) {
      if (!Object.prototype.hasOwnProperty.call(value, k)) continue;
      var v = value[k];
      if (v == null || typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') out[k] = v;
    }
    return out;
  }

  /**
   * Summarize one run. The export is the authority for attempts/caught/lost; session state is the
   * authority for the wall duration and the stop reason.
   *
   * @param {any} input
   * @returns {any | null} null when no start time exists (an idle panel has no receipt)
   */
  function summarize(input) {
    var i = input || {};
    var exp = i.export && typeof i.export === 'object' ? i.export : {};
    var session = i.session && typeof i.session === 'object' ? i.session : {};
    var run = i.run && typeof i.run === 'object' ? i.run : (exp.run && typeof exp.run === 'object' ? exp.run : {});
    var attempts = Array.isArray(i.attempts) ? i.attempts : (Array.isArray(exp.attempts) ? exp.attempts : []);
    var startedAt = timestamp(session.startedAt) || timestamp(exp.startedAt);
    if (startedAt == null) return null;
    var endedAt = timestamp(i.endedAt) || timestamp(exp.endedAt) || timestamp(i.now) || startedAt;
    if (endedAt < startedAt) endedAt = startedAt;
    var fishingMs = nonNegative(session.fishingMs);
    var durationMs = Math.max(fishingMs, endedAt - startedAt);
    var events = normalizeEvents(Array.isArray(i.events) ? i.events : []);
    // Explicit reload records are the authority when both shapes carry the same navigation: an
    // event without a `continued` flag must not overwrite an explicit `continued:false`.
    var reloads = normalizeReloads(events.filter(function (e) {
      return e.type === 'reload';
    }).concat(Array.isArray(i.reloads) ? i.reloads : []));
    var pauses = pauseTotals(events);
    // exportRun() merges the page's live ring with up to 250 stored rows from earlier runs, and its
    // `run` summary covers all of them. Scope timed attempts to this run before counting, or the row
    // labelled Last run silently reports the profile's history. If no attempt carries a wall clock
    // (legacy rows), fall back to the export's own summary rather than claiming zero.
    var scopedAttempts = attempts;
    var timedAttempts = [];
    for (var ai = 0; ai < attempts.length; ai++) {
      if (attempts[ai] && timestamp(attempts[ai].startAt) != null) timedAttempts.push(attempts[ai]);
    }
    var useAttempts = timedAttempts.length > 0;
    var runStart = /** @type {number} */ (startedAt);
    if (useAttempts) {
      scopedAttempts = timedAttempts.filter(function (a) {
        var at = timestamp(a.startAt);
        return at != null && at >= runStart;
      });
    }
    var attemptsCount, caught, lost, catchRate;
    if (useAttempts) {
      attemptsCount = scopedAttempts.length;
      caught = scopedAttempts.filter(function (a) { return a && a.verdict === 'caught'; }).length;
      lost = scopedAttempts.filter(function (a) { return a && a.verdict === 'lost'; }).length;
      catchRate = attemptsCount ? caught / attemptsCount : null;
    } else {
      attemptsCount = finite(run.attempts) != null ? integer(run.attempts) : attempts.length;
      caught = finite(run.caught) != null ? integer(run.caught) : attempts.filter(function (a) { return a && a.verdict === 'caught'; }).length;
      lost = finite(run.lost) != null ? integer(run.lost) : attempts.filter(function (a) { return a && a.verdict === 'lost'; }).length;
      catchRate = finite(run.catchRate);
      if (catchRate == null) catchRate = attemptsCount ? caught / attemptsCount : null;
    }
    var best = normalizeBest(i.bestCatch) || (useAttempts ? bestFromAttempts(scopedAttempts) : normalizeBest(run.bestCatch)) || bestFromAttempts(scopedAttempts);
    return {
      v: VERSION,
      version: cleanText(i.version || exp.version, 24) || null,
      profile: cleanText(i.profile || exp.profile, 40) || 'default',
      startedAt: startedAt,
      endedAt: endedAt,
      durationMs: Math.round(durationMs),
      fishingMs: Math.round(fishingMs),
      mode: cleanText(session.mode, 12) || null,
      stopReason: cleanText(session.stopReason || i.stopReason, 40) || null,
      catches: caught,
      attempts: attemptsCount,
      losses: lost,
      catchRate: catchRate == null ? null : +catchRate.toFixed(4),
      bestCatch: best,
      pauseMs: pauses.totalMs,
      pauses: pauses.byReason,
      reloads: reloads,
      reloadCount: reloads.length,
      events: events,
      guard: shallowFacts(i.guard || exp.guard),
      blind: shallowFacts(i.blind || exp.blind),
      lastBlindReload: shallowFacts(i.lastBlindReload),
      lastStall: shallowFacts(i.lastStall),
      lastResultMissing: shallowFacts(i.lastResultMissing),
      open: i.open === true,
    };
  }

  /** @param {any} v @returns {any | null} */
  function normalizeReceipt(v) {
    if (!v || typeof v !== 'object') return null;
    var startedAt = timestamp(v.startedAt);
    if (startedAt == null) return null;
    var r = summarize({
      startedAt: startedAt,
      endedAt: v.endedAt || startedAt,
      session: {
        startedAt: startedAt, fishingMs: v.fishingMs, mode: v.mode, stopReason: v.stopReason,
      },
      run: { attempts: v.attempts, caught: v.catches, lost: v.losses, catchRate: v.catchRate },
      events: Array.isArray(v.events) ? v.events : [],
      reloads: Array.isArray(v.reloads) ? v.reloads : [],
      bestCatch: v.bestCatch,
      version: v.version, profile: v.profile,
      guard: v.guard, blind: v.blind,
      lastBlindReload: v.lastBlindReload, lastStall: v.lastStall, lastResultMissing: v.lastResultMissing,
      open: v.open === true,
    });
    if (!r) return null;
    r.durationMs = Math.max(r.durationMs, nonNegative(v.durationMs));
    return r;
  }

  /**
   * Merge two receipts for the same startedAt. A reload can deliver the same page-run twice; the
   * later aggregate wins, while counts and pause buckets take the larger evidence.
   * @param {any} a
   * @param {any} b
   */
  function merge(a, b) {
    var left = normalizeReceipt(a);
    var right = normalizeReceipt(b);
    if (!left) return right;
    if (!right) return left;
    if (left.startedAt !== right.startedAt) return right;
    var events = normalizeEvents(left.events.concat(right.events));
    var reloads = normalizeReloads(left.reloads.concat(right.reloads));
    var pauses = pauseTotals(events);
    var attempts = Math.max(left.attempts, right.attempts);
    var catches = Math.max(left.catches, right.catches);
    var lost = Math.max(left.losses, right.losses);
    return {
      v: VERSION,
      version: right.version || left.version,
      profile: right.profile || left.profile,
      startedAt: left.startedAt,
      endedAt: Math.max(left.endedAt, right.endedAt),
      durationMs: Math.max(left.durationMs, right.durationMs),
      fishingMs: Math.max(left.fishingMs, right.fishingMs),
      mode: right.mode || left.mode,
      stopReason: right.stopReason || left.stopReason,
      catches: catches,
      attempts: attempts,
      losses: lost,
      catchRate: attempts ? +(catches / attempts).toFixed(4) : null,
      bestCatch: compareBest(normalizeBest(left.bestCatch), normalizeBest(right.bestCatch)),
      pauseMs: pauses.totalMs,
      pauses: pauses.byReason,
      reloads: reloads,
      reloadCount: reloads.length,
      events: events,
      guard: right.guard || left.guard,
      blind: right.blind || left.blind,
      lastBlindReload: right.lastBlindReload || left.lastBlindReload,
      lastStall: right.lastStall || left.lastStall,
      lastResultMissing: right.lastResultMissing || left.lastResultMissing,
      // Once a receipt is closed, a later draft from the same run cannot reopen it.
      open: left.open === false || right.open === false ? false : (left.open || right.open),
    };
  }

  /**
   * Upsert a receipt into the bounded per-profile list. Same startedAt is one run, however many
   * reloads it crossed. Invalid receipts are ignored rather than persisted.
   * @param {any[] | string | null} list
   * @param {any} receipt
   * @param {number} [limit]
   */
  function upsert(list, receipt, limit) {
    var cap = limit == null ? LIMIT : Math.max(1, Math.floor(limit));
    var next = normalizeList(list);
    var r = normalizeReceipt(receipt);
    if (!r) return next;
    var idx = -1;
    for (var i = 0; i < next.length; i++) {
      if (next[i].startedAt === r.startedAt) { idx = i; break; }
    }
    if (idx >= 0) next[idx] = merge(next[idx], r);
    else next.push(r);
    next.sort(function (a, b) { return b.startedAt - a.startedAt; });
    return next.slice(0, cap);
  }

  /**
   * Accept an absent, malformed or oversized stored value. A string is parsed defensively; a bad
   * entry is skipped, and duplicate startedAt values are merged.
   * @param {any[] | string | null} raw
   * @param {number} [limit]
   */
  function normalizeList(raw, limit) {
    var value = raw;
    if (typeof raw === 'string') {
      try { value = JSON.parse(raw); } catch (e) { return []; }
    }
    if (!Array.isArray(value)) return [];
    var out = [];
    for (var i = 0; i < value.length; i++) {
      var r = normalizeReceipt(value[i]);
      if (!r) continue;
      var idx = -1;
      for (var j = 0; j < out.length; j++) if (out[j].startedAt === r.startedAt) { idx = j; break; }
      if (idx >= 0) out[idx] = merge(out[idx], r);
      else out.push(r);
    }
    out.sort(function (a, b) { return b.startedAt - a.startedAt; });
    var cap = limit == null ? LIMIT : Math.max(1, Math.floor(limit));
    return out.slice(0, cap);
  }

  /** @param {string} profile */
  function keyFor(profile) {
    return KEY_PREFIX + (cleanText(profile, 40) || 'default');
  }

  /** Stable, human-readable JSON for Copy/Download. */
  function toJSON(receipt) {
    var r = normalizeReceipt(receipt);
    return JSON.stringify(r, null, 2);
  }

  return {
    VERSION: VERSION,
    LIMIT: LIMIT,
    EVENT_CAP: EVENT_CAP,
    RELOAD_CAP: RELOAD_CAP,
    KEY_PREFIX: KEY_PREFIX,
    keyFor: keyFor,
    summarize: summarize,
    merge: merge,
    upsert: upsert,
    normalizeList: normalizeList,
    normalizeReceipt: normalizeReceipt,
    toJSON: toJSON,
  };
});

// @ts-check
/**
 * lofi.town autofish v3 — continuous cast -> reel -> dial loop.
 *
 * Inject this whole file in the page, then:
 *   __fish.start()                    run (Space presses the dial)
 *   __fish.start({ press: false })    observe only, never press the dial
 *   __fish.start({ pressWith: 'pointer' })  press the dial with a pointer click instead
 *   __fish.status() / __fish.report() / __fish.stop()
 *
 * WHY THIS IS SHAPED THE WAY IT IS (everything below was measured live, see AUTOFISH.md):
 *
 *  - The game used to draw the world and the UI on two canvases. It has since merged both into the
 *    Pixi/WebGL renderer canvas: the old "UI layer" canvas is completely empty, and the prompt and
 *    the dial are painted into the renderer. Which canvas holds pixels is discovered at runtime
 *    (surfaces()/adoptSurface()), never assumed.
 *  - A WebGL buffer is cleared before each render, so a sample taken from requestAnimationFrame
 *    reads blank even when the screen is full. Detection therefore runs from a wrapper around the
 *    renderer's `render()`, immediately after the game has drawn (installPostRender()). rAF keeps
 *    the frame clock and the stall watchdog, and samples only when no Pixi renderer is reachable.
 *  - Scene-graph hit areas are unreliable — every node reports eventMode 'passive' with an
 *    empty _events map — yet synthetic pointer events dispatched on the canvas do reach the
 *    game. So the bubbles are located in pixels, not in the scene graph.
 *  - CAST! and REEL! are the same white bubble in the same place with different text, so
 *    the loop does not need to tell them apart: press any bubble that appears.
 *
 * Measured geometry at a 1620x1031 viewport (dpr 1):
 *   bubble     white 108x50, centred (810, 358)
 *   dial       centred (813, 407), outer radius ~91
 *   rim        light grey, saturation <= 22, luminance 158..246, alpha > 60
 *   pin        orange rgb(229,118,83), fixed at 0 deg = 12 oclock
 *   disc       base rgb(142,138,111) / wedge rgb(182,188,132), wedge 45-65 degrees
 *   rotation   ~125-140 deg/s
 *
 * Timing: the press is dispatched by a timer aimed at the moment the pin crosses the wedge,
 * not by the frame that happens to see it - at 746 deg/s the whole +/-6 deg window is 16 ms,
 * i.e. exactly one frame. Spin rate is a least-squares fit over the last ~200 ms of distinct
 * frames (unwrapped, no deadband, no 600 deg/s clamp). The acceptance window is the measured
 * arc minus a margin unless opts.trigger === 'angle'. Presses go through the pointer path,
 * the one proven to reach the game; 'space' stays available for A/B tests.
 */
(() => {
  if (window.__fish && window.__fish.stop) { try { window.__fish.stop(); } catch (e) {} }

  /**
   * build-userscript.js replaces 'dev' with package.json's version, so the header, __fish.version
   * and the panel cannot disagree. Served unbundled (the bookmarklet path) it stays 'dev', which is
   * the honest answer: that copy has no build step to stamp it.
   * @type {FishCore}
   */
  const F = { version: "3.9.108" };
  const now = () => performance.now();
  const { doctor, wilson, runSummary, pressAcceptSummary, predictionSummary, pressVerdictReport, resultMissingDue, createResultMissing } = /** @type {any} */ (window.AutoFishDiagnostics);
  const detectorHealthApi = /** @type {any} */ (window.AutoFishDetectorHealth) || {};
  const {
    SPECIES, TIER_ORDER, LOG_KEY, LOG_PREFIX, tidyName, normTier, parseWeightKg, splitVariant,
    speciesInfo, describeCatch, logDay, emptyLog, addToLog, trimLog, logSummary, unknownWorklist,
    speciesCompletion, csvCell, logCsv, DIAL_KEY,
    dialGeoFit, sameDial, createDialMemory, createLedger,
  } = /** @type {any} */ (window.AutoFishLedger);
  const {
    cssPoint, flipRows, glRowY, readScaleFor, detectorRead, promptBox, seatPromptBox, floodComponents, glyphMetrics,
    textSince, parseCard, READBACK_RETRY_MS, createReadbackState, readbackBegin, readbackOk,
    readbackFail, readbackStatus,
  } = /** @type {any} */ (window.AutoFishVision);
  const {
    wrap180, deltaOmega, fitOmega, planPress, sweepBias, omegaBand, widthBand, cardShapeOk,
    isCardSettled, isCardFramePlausible, cardInkMetrics, innerCardBox, stripCardScrim, stripCardSpecks, padCardBox, fitCardAspect, captureCropTouchesEdge, newTriangle, pressOutcome, castRecovery, perfRates, fitStable,
    firstPressGate, firstPressBudget, firstPressCanMature, markFirstPressForced, rearmReady,
    dialFallbackWait, dialGhost, dialStalled, ghostBlocked, spinAlive, lossDiagnostics,
  } = /** @type {any} */ (window.AutoFishTiming);
  const {
    cancelPend: loopCancelPend, stepFrame,
  } = /** @type {any} */ (window.AutoFishLoop);
  const AutoFishGift = /** @type {any} */ (window.AutoFishGift) || {};
  const {
    classifyPrompt: classifyGiftPrompt, classifyBoxArt, giftArtBands, clampBand, isGiftShaped, sameCandidate, readGiftDialog, planGiftClear,
  } = AutoFishGift;
  const { loadDialMemory, saveDialMemory } = createDialMemory(window, () => {
    const c = uiCssSize();
    return c ? { width: c.w, height: c.h } : uiCanvas;
  });
  const ledgerStore = createLedger(window);
  const { loadLedger, saveLedger, logProfiles, logKey } = ledgerStore;
  let logProfile = 'default';
  const _resultMissing = createResultMissing(F, function (msg, extra) { L(msg, extra); });
  const clearResultMissing = _resultMissing.clear;
  const markResultMissing = _resultMissing.mark;

  /* ---- performance probe -------------------------------------------------
   * Zen/Gecko pays far more for a canvas readback than Chromium does, and the only honest way to
   * tune that is to measure it on the machine that hurts. __fish.perf() reports frame gaps and the
   * average cost of each detector, so a change can be justified by numbers rather than a guess.
   */
  /** @type {FishPerf} */
  const perf = { gaps: [], n: 0, last: 0, startedAt: 0, stoppedAt: 0, snap: 0, snapN: 0, bubble: 0, bubbleN: 0, bubbleFinds: 0, bubbleSnapCalls: 0, bubbleBandHits: 0, bubbleBandMisses: 0, bubbleRotations: 0, bubbleCastHits: 0, bubbleBoxHits: 0, bubbleAltHits: 0, bubbleAnywhereHits: 0, bubbleMisses: 0, lock: 0, lockN: 0, sample: 0, sampleN: 0, card: 0, cardN: 0, readN: 0, readGL: 0, read2d: 0, readMB: 0, allocMB: 0, snapGL: 0, snap2d: 0, snapCache: 0, snapReal: 0, snapPhaseN: 0, snapDraw: 0, snapUp: 0, snapRead: 0, snapCmp: 0, ltN: 0, ltMax: 0, ltRing: [], lockMemo: 0, lockMemoN: 0, lockMemoSkipped: 0, lockMemoCold: 0, lockGrab: 0, lockMask: 0, lockScan: 0, lockRefine: 0 };
  /* lockDial is one timer around five different kinds of work - a remembered circle, a GPU readback,
   * a rim mask, a 4,950-circle scan and the 40-sample refinement - and the sum of the parts that had
   * been measured separately (readback 7-9 ms, mask 0.38 ms, coarse scan 0.75 ms) did not reach the
   * 35-44 ms a call the live probe reported. These five phases split the call itself so the missing
   * time names itself instead of being inferred. */
  /** How often the remembered circle may cost a readback. 500 ms still answers a stale hint well
   *  inside a reel (the dial persists across presses) at a third of the old read count. */
  /**
   * Long tasks, counted from outside the loop.
   *
   * The bot can see its own detector cost but not a stall it did not cause - and a 250 ms block
   * inside render() looks exactly like a 250 ms block from anywhere else. PerformanceObserver is
   * the cheapest honest witness: no readback, no timer, no allocation per entry beyond the ring.
   * 3.9.11's once-a-second stall was invisible for a day because nothing counted this.
   */
  /** @type {PerformanceObserver | null} */
  let ltObs = null;
  function watchLongTasks() {
    if (ltObs || typeof PerformanceObserver === 'undefined') return;
    try {
      ltObs = new PerformanceObserver(function (list) {
        const at = now();
        const entries = list.getEntries();
        for (const e of entries) {
          perf.ltN++;
          if (e.duration > perf.ltMax) perf.ltMax = e.duration;
          perf.ltRing.push({ t: at, ms: e.duration });
          if (perf.ltRing.length > 24) perf.ltRing.shift();
        }
      });
      ltObs.observe({ entryTypes: ['longtask'] });
    } catch (e) { ltObs = null; }
  }

  const MEMO_EVERY_MS = 500;
  /** The remembered circle can only help while a dial is actually on screen: it caches the last
   *  circle, and between dials there is nothing at that spot to verify. So an attempt also needs a
   *  dial to have been locked inside this window - a readback that can only fail is pure cost. */
  const MEMO_RECENT_MS = 2000;
  function resetPerf() {
    perf.gaps.length = 0; perf.n = 0; perf.last = 0; perf.startedAt = now(); perf.stoppedAt = 0;
    perf.snap = 0; perf.snapN = 0; perf.bubble = 0; perf.bubbleN = 0;
    perf.bubbleFinds = 0; perf.bubbleSnapCalls = 0; perf.bubbleBandHits = 0; perf.bubbleBandMisses = 0; perf.bubbleRotations = 0;
    perf.bubbleCastHits = 0; perf.bubbleBoxHits = 0; perf.bubbleAltHits = 0; perf.bubbleAnywhereHits = 0; perf.bubbleMisses = 0;
    perf.lock = 0; perf.lockN = 0; perf.sample = 0; perf.sampleN = 0;
    perf.card = 0; perf.cardN = 0;
    perf.readN = 0; perf.readGL = 0; perf.read2d = 0; perf.readMB = 0; perf.allocMB = 0;
    perf.snapGL = 0; perf.snap2d = 0; perf.snapCache = 0; perf.snapReal = 0;
    perf.ltN = 0; perf.ltMax = 0; perf.ltRing.length = 0;
    perf.lockMemo = 0; perf.lockMemoN = 0; perf.lockMemoSkipped = 0; perf.lockMemoCold = 0; perf.lockGrab = 0; perf.lockMask = 0; perf.lockScan = 0; perf.lockRefine = 0;
  }

  /* ---- detector health counters ---------------------------------------
   * Fixed scalars, never per-frame arrays. They explain a detector failure after it happens and
   * are read only by F.detectorHealth()/the panel; none of them feeds a detector predicate.
   */
  function emptyDetectorStats() {
    return {
      prompt: { hits: 0, confirmed: 0, refused: 0, glyphRefused: 0, tagBlocked: 0, lastPath: null },
      dial: { attempts: 0, hits: 0, memoHits: 0, samples: 0, invalid: 0, lastInvalid: null, anywhereTries: 0, anywhereFails: 0,
        lastR: /** @type {number | null} */ (null), lastAt: /** @type {number | null} */ (null) },
      card: { checks: 0, gateHits: 0, boxHits: 0, shapeHits: 0, parseFails: 0, parseFailStreak: 0, lastParseWhy: null, textFallbacks: 0 },
    };
  }
  let detectorStats = emptyDetectorStats();
  /** @type {any} */
  let lastCalibration = null;
  /** @type {any} */
  let calibrationBaseline = null;
  function resetDetectorStats() {
    detectorStats = emptyDetectorStats();
    lastCalibration = null;
    calibrationBaseline = null;
  }
  function notePromptSighting(b) {
    if (!b) return;
    const s = detectorStats.prompt;
    s.hits++;
    s.lastPath = b.alt ? 'alt' : (b.via || 'box');
  }
  function noteDialInvalid(reason) {
    const s = detectorStats.dial;
    s.invalid++;
    s.lastInvalid = reason || 'invalid';
  }
  /**
   * A real dial lock makes every earlier recovery failure history. Without this reset the health
   * report kept a cumulative `dial-recovery-failed` after a successful lock, which made a healthy
   * run look broken and hid the current failure.
   */
  function noteDialHit(geo, at) {
    const s = detectorStats.dial;
    s.hits++;
    s.anywhereTries = 0;
    s.anywhereFails = 0;
    s.lastInvalid = null;
    s.lastR = geo && geo.R > 0 ? Math.round(geo.R) : null;
    s.lastAt = finiteNumber(at) ? Math.round(at) : null;
  }
  /** @param {any} n */
  function finiteNumber(n) {
    return typeof n === 'number' && isFinite(n);
  }

  /* ---- timing core -----------------------------------------------------
   * Pure functions, no DOM and no state. tests/timing.test.js extracts this block by its
   * sentinels and runs it under node, so the maths is tested once and shipped once.
   */
  /* Timing math lives in src/timing.js (AutoFishTiming). */

  /* refreshLossDiagnostic lives in src/loop.js (AutoFishLoop). */

  /* ---- doctor ----------------------------------------------------------
   * One verdict about why fishing is or is not happening, from state the bot already collects:
   * no DOM, no timers, no reads. tests/doctor.test.js feeds it the states this project has actually
   * been in, so the classes that each cost a live debugging session are named instead of inferred.
   */

  /* ---- run statistics --------------------------------------------------
   * The numbers a long session has to produce: a catch rate with an interval, the press acceptance,
   * and the per-band split. Pure, so tests can check them against intervals this repo has already
   * published instead of trusting the arithmetic that quotes them.
   */

  /* ---- coordinate frame ------------------------------------------------
   * Detector geometry is CSS pixels with dpr-1 semantics since 3.9.97: one scale conversion
   * happens at the read boundary, so every box the detectors compute is CSS. Capture rectangles
   * and trophy crops are the exception and stay in backing-store pixels; cssPoint maps those at
   * the DOM boundary. Everything the DOM itself does - elementFromPoint, PointerEvent, the panel's
   * exclusion rect - is CSS.
   */
  /* cssPoint lives in src/vision.js (AutoFishVision). */

  /* ---- dial memory ------------------------------------------------------
   * The reel widget sits in one place for a whole session, so its circle is worth remembering: a
   * fresh start has no prompt to learn it from, and the old seed was a literal point measured at
   * one viewport. It is stored with the CSS surface size it was measured at; the detector reads
   * are CSS-space, so a dpr change does not invalidate the memory.
   */

  /* ---- catch log --------------------------------------------------------
   * A durable, server-free record of every parsed catch. The data helpers in the block below are
   * pure (no DOM, no storage), so tests/catchlog.test.js pulls them out under node; the browser
   * storage calls sit underneath.
   *
   * Why a catalogue: the catch card prints a rarity word only for non-common fish, so commons
   * arrive blank. The game ships its own fish table (name, tier, weight range, gold), extracted
   * by scripts/gen-catalogue.js - a lookup, never a pixel guess.
   */

  /* ------------------------------------------------------------- log ----- */
  F.events = [];
  function L(msg, extra) {
    F.events.push(Object.assign({ t: Math.round(now()), msg }, extra || {}));
    if (F.events.length > 600) F.events.shift();
  }

  /* -------------------------------------------------------- surfaces ----- */
  /** @type {HTMLCanvasElement | null} */
  let uiCanvas = null;
  /** @type {HTMLCanvasElement | null} */
  let gameCanvas = null;
  /** @type {HTMLCanvasElement | null} */
  let inkBuf = null;
  /** @type {CanvasRenderingContext2D | null} */
  let inkCtx = null;
  let uiBlank = 0, uiAdopted = false, uiCheckAt = 0;
  function surfaces() {
    const cans = [...document.querySelectorAll('canvas')];
    const app = window.__PIXI_DEVTOOLS__ && window.__PIXI_DEVTOOLS__.app;
    const renderer = app && app.renderer && app.renderer.canvas;
    // The overlay is the pointer-events-none canvas; the renderer is the world. Prefer the DOM
    // marker so a resize cannot leave us reading the world as if it were the prompt layer.
    const overlay = cans.find((c) => c !== renderer && c.parentElement &&
      String(c.parentElement.className || '').indexOf('pointer-events-none') !== -1);
    gameCanvas = renderer || cans.find((c) => c !== overlay) || cans[0];
    uiCanvas = overlay || cans.find((c) => c !== gameCanvas) || cans[1] || cans[0];
  }

  /**
   * Does this canvas draw anything, and how full is it? A 16x16 downscale answers both.
   *
   * Density is what separates the two layers: the world canvas is essentially full (measured live
   * 2026-11-02: 967,959 of 968,059 pixels painted) while the UI overlay is sparse (6,498, mostly
   * the prompt bubble). "Has ink" alone cannot tell them apart, and that is how the bot ended up
   * reading the world layer and reporting zero bubbles while a REEL! prompt was on screen.
   */
  function inkStats(c) {
    if (!c || !c.width || !c.isConnected) return { ink: false, density: 0 };
    if (!inkBuf) {
      inkBuf = document.createElement('canvas');
      inkBuf.width = 16; inkBuf.height = 16;
      inkCtx = inkBuf.getContext('2d', { willReadFrequently: true });
    }
    if (!inkCtx) return { ink: false, density: 0 };
    inkCtx.clearRect(0, 0, 16, 16);
    try { inkCtx.drawImage(c, 0, 0, 16, 16); } catch (e) { return { ink: false, density: 0 }; }
    const d = inkCtx.getImageData(0, 0, 16, 16).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
    return { ink: n > 0, density: n / 256 };
  }

  /**
   * The game used to paint the world on the renderer canvas and the prompts on a second 2D layer.
   * A game update can merge both into the renderer and leave an empty second canvas on top; the bot
   * then reads a fully transparent surface and sees no bubble at all. Measured live 2026-11-02: the
   * renderer canvas had 965,753 painted pixels, the second canvas had 0, and the status read
   * 0 bubbles while a CAST prompt was on screen. Adopt the candidate that actually has pixels, and
   * give the old layer back if the game ever starts drawing on it again.
   */
  let probingSurface = false;
  function adoptSurface() {
    // A blank current surface is not evidence that the layer moved: the sparse overlay is
    // legitimately blank between prompts. Ask the other canvas for a prompt, twice at the same
    // spot, before handing the read surface to the renderer. This is the same evidence rule used
    // by probeOtherSurface; the old blank-count swap was the reason a fullscreen resize could
    // leave the bot reading the world and mistaking cream ground for a catch card.
    if (probingSurface) return false;
    probingSurface = true;
    /** @type {any} */
    let found = null;
    try { found = probeOtherSurface(true); } finally { probingSurface = false; }
    return !!found;
  }

  /** The UI canvas read blank for several scans: if the other candidate has ink, the UI moved. */
  /**
   * Look for a prompt on the canvas the bot is NOT reading, and keep it if that is where the UI is.
   *
   * The game has shipped the prompt layer both merged into the renderer (2026-11-02: renderer 965k
   * painted, second canvas empty) and split onto its own sparse canvas (later the same day: world
   * 968k, overlay 6.5k). A surface pick can be right at load and wrong an hour later, so a miss is
   * not evidence of "no prompt" until the other canvas has been asked too.
   *
   * allowDense is only for adoptSurface(), after the current surface has already read blank for
   * four scans. The ordinary fallback still rejects a dense world canvas.
   */
  function probeOtherSurface(allowDense) {
    const cans = [...document.querySelectorAll('canvas')];
    const alt = cans.find((c) => c !== uiCanvas && c.isConnected && c.width);
    if (!alt) return null;
    const cur = uiCanvas;
    uiCanvas = alt; snapAt = 0;
    /** @type {any} */
    let found = null;
    try { if (snapshot() && bubbleGate()) found = bubbleInBox(); } catch (e) { found = null; }
    uiCanvas = cur; snapAt = 0;
    if (!found) { F.altHit = null; return null; }
    found.alt = true;
    // Two hits at the same spot before believing it. One white blob on the wrong surface is not a
    // prompt, and flipping on a single hit made the surface flap every few seconds (measured live
    // 2026-11-02: 11 'ui layer moved' in a 219-event buffer).
    const prev = F.altHit;
    const same = prev && Math.abs(prev.x - found.cx) <= 12 && Math.abs(prev.y - found.cy) <= 12 &&
      now() - prev.at < 2000;
    F.altHit = { x: found.cx, y: found.cy, at: now() };
    if (!same) return null;
    // Never adopt a dense layer through the ordinary fallback: the world canvas is always full, and
    // adopting it is what made the bot blind for fifteen minutes. The blank-current-surface path
    // may pass allowDense, but only after the prompt was found twice at the same spot.
    if (!allowDense && inkStats(alt).density >= 0.5) { F.altHit = null; return null; }
    gameCanvas = cur;
    uiCanvas = alt;
    uiAdopted = true;
    uiCheckAt = now();
    snapAt = 0;
    F.altHit = null;
    L('ui layer moved', { surface: 'the other canvas', cx: found.cx, cy: found.cy });
    return found;
  }

  function checkSurface() {
    if (uiAdopted && now() - uiCheckAt > 5000) {
      uiCheckAt = now();
      // Only hand it back to something overlay-shaped. The renderer canvas is the world and is
      // always full, so a bare "has ink" test flipped the bot onto it five seconds after every
      // adoption and left it blind for the rest of the session.
      const other = inkStats(gameCanvas);
      if (other.ink && other.density < 0.5) {
        const old = uiCanvas;
        uiCanvas = gameCanvas;
        gameCanvas = old;
        uiAdopted = false;
        snapAt = 0;
        L('ui layer moved', { surface: 'second canvas' });
        return true;
      }
    }
    if (uiBlank > 3) { uiBlank = 0; return adoptSurface(); }
    return false;
  }

  /** A window resize or fullscreen transition can replace the surface underneath us. Re-resolve it
   * instead of carrying a cached world canvas into the next scan. */
  function resetSurface() {
    surfaces();
    uiAdopted = false; uiCheckAt = 0; uiBlank = 0; F.altHit = null; snapAt = 0;
    F.lastBubble = null; F.lastBubbleAt = 0; F.lastCardRect = null;
    F.cardCheckAt = 0; F.cardScan = 0; F.lastCard = 0; F.cardWait = null; F.trophyWaitAt = 0; F.trophySettledAt = 0;
    if (F.gift) { F.gift.lastDomAt = 0; F.gift.lastDialog = null; }
    F.geo = null; F.bad = 0; F.pressesThisDial = 0; F.lastLockAt = 0;
    const css = uiCssSize();
    const cw = (css && css.w) || window.innerWidth;
    const ch = (css && css.h) || window.innerHeight;
    F.hint = { x: Math.round(cw / 2), y: Math.round(ch * 0.42) };
    L('surface resized', { w: cw, h: ch });
  }
  /** @type {(() => void) | null} */
  let surfaceWatch = null;
  function watchSurfaces() {
    if (surfaceWatch) return;
    surfaceWatch = function () { if (F.running) resetSurface(); };
    window.addEventListener('resize', surfaceWatch);
    document.addEventListener('fullscreenchange', surfaceWatch);
  }
  function unwatchSurfaces() {
    if (!surfaceWatch) return;
    window.removeEventListener('resize', surfaceWatch);
    document.removeEventListener('fullscreenchange', surfaceWatch);
    surfaceWatch = null;
  }

  function dataHasInk(d) {
    // every seventh pixel: a prompt is thousands of pixels, an empty layer is none
    for (let i = 3; i < d.length; i += 4 * 7) if (d[i] > 0) return true;
    return false;
  }

  /** The UI canvas's CSS box, so a canvas pixel can become a CSS pixel at the DOM boundary. */
  function uiFrame() {
    if (!uiCanvas || !uiCanvas.width || !uiCanvas.getBoundingClientRect) return null;
    const r = uiCanvas.getBoundingClientRect();
    return { left: r.left, top: r.top, w: r.width, h: r.height, cw: uiCanvas.width, ch: uiCanvas.height };
  }

  /**
   * The one detector coordinate space: CSS pixels, with the live backing-store ratio carried only so
   * a read can map its source rectangle. Every detector box is computed against this size; capture
   * keeps using `uiCanvas.width/height` and `cardBox()` in device space.
   */
  function uiCssSize() {
    const f = uiFrame();
    const dpr = canvasDpr();
    if (f && f.w > 0 && f.h > 0 && f.cw > 0 && f.ch > 0) {
      const size = detectorRead(f.w, f.h, dpr);
      return { w: size.w, h: size.h, sx: f.cw / f.w, sy: f.ch / f.h };
    }
    if (!uiCanvas || !uiCanvas.width || !uiCanvas.height) return null;
    const size = detectorRead(uiCanvas.width / dpr, uiCanvas.height / dpr, dpr);
    return { w: size.w, h: size.h, sx: dpr, sy: dpr };
  }

  /* --------------------------------------------------------- readback ----- */
  /* flipRows and glRowY live in src/vision.js (AutoFishVision). */

  /** @type {HTMLCanvasElement | null} */
  let glCanvasRef = null;
  /** @type {any} */
  let glCtx = null;
  /** @type {Uint8Array | null} */
  let glBuf = null;
  /** @type {Uint8Array | null} */
  let glRow = null;
  /** One health state for the full-resolution surface; reset when the canvas changes. */
  let glHealth = createReadbackState();
  /** The CSS-scale blit has its own health: a WebGL1 surface has no blit but still reads full-size. */
  let scaledHealth = createReadbackState();

  /**
   * The WebGL context that owns this canvas, or null for a 2D layer. Cached per canvas: a 2D
   * surface must not pay a failed getContext probe on every read. A transient failure cools the
   * path down instead of caching null forever; only an initial no-webgl answer is permanent.
   */
  function webglFor(c) {
    if (c !== glCanvasRef) {
      glCanvasRef = c; glCtx = null; glHealth = createReadbackState(); scaledHealth = createReadbackState();
    }
    if (!c) return null;
    if (glCtx) return glCtx;
    if (!readbackBegin(glHealth, now())) return null;
    const app = window.__PIXI_DEVTOOLS__ && window.__PIXI_DEVTOOLS__.app;
    let g = app && app.renderer && app.renderer.gl;
    if (!g || g.canvas !== c) {
      // A context already created under another type answers null here. That is the 2D answer.
      try { g = c.getContext('webgl2'); } catch (e) { g = null; }
      if (!g) { try { g = c.getContext('webgl'); } catch (e) { g = null; } }
    }
    glCtx = g && g.canvas === c && typeof g.readPixels === 'function' ? g : null;
    if (!glCtx) {
      // A surface that has never produced a context is a 2D canvas, not a transient failure:
      // probing it again every read was the bug this cache exists to avoid. A context that
      // worked before and is missing now gets the bounded retry instead.
      readbackFail(glHealth, now(), glHealth.ever ? 'no-context' : 'no-webgl', { permanent: !glHealth.ever });
    }
    return glCtx;
  }

  /** @type {HTMLCanvasElement | null} */
  let ubuf = null;
  /** @type {CanvasRenderingContext2D | null} */
  let uctx = null;
  /**
   * The allocating 2D read: copy one source rectangle into the reusable buffer at the target size.
   * The device read passes sx=sy=1; the CSS detector read passes the backing-store ratio. Keeping
   * allocation, clearing, copy and accounting here stops those two paths from drifting apart.
   */
  function readUICopy(x, y, w, h, sx, sy) {
    if (!ubuf) {
      ubuf = document.createElement('canvas');
      ubuf.width = 520; ubuf.height = 520;
      uctx = ubuf.getContext('2d', { willReadFrequently: true });
    }
    if (!uctx || !uiCanvas) return null;
    if (ubuf.width < w || ubuf.height < h) {
      ubuf.width = Math.max(ubuf.width, w);
      ubuf.height = Math.max(ubuf.height, h);
    }
    uctx.clearRect(0, 0, w, h);
    try { uctx.drawImage(uiCanvas, x * sx, y * sy, w * sx, h * sy, 0, 0, w, h); } catch (e) { return null; }
    perf.readN++; perf.read2d++;
    perf.readMB += (w * h * 4) / 1048576;
    perf.allocMB += (w * h * 4) / 1048576;
    return { d: uctx.getImageData(0, 0, w, h).data, w, h, x, y };
  }

  /** Device-space 2D read: capture and the dpr-1 fallback. */
  function readUI2d(x, y, w, h) { return readUICopy(x, y, w, h, 1, 1); }

  /** One reusable GPU target for a CSS-size blit. 1024 covers every detector box. */
  /** @type {any} */
  let blitGl = null, blitTex = null, blitFbo = null;
  let blitOff = false;
  const BLIT_MAX = 1024;
  function blitFboFor(gl) {
    if (blitGl === gl && blitFbo) return blitFbo;
    blitGl = gl; blitTex = null; blitFbo = null; blitOff = false;
    let prevTex = null, prevRead = null, prevDraw = null;
    try {
      prevTex = gl.getParameter(gl.TEXTURE_BINDING_2D);
      prevRead = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
      prevDraw = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
      blitTex = gl.createTexture();
      blitFbo = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, blitTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, BLIT_MAX, BLIT_MAX, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, blitFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, blitTex, 0);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      if (!ok) { blitOff = true; return null; }
      return blitFbo;
    } catch (e) {
      blitOff = true;
      return null;
    } finally {
      // The game owns this context: put back both bindings a caller could rely on.
      try { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, prevRead); } catch (e) {}
      try { gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, prevDraw); } catch (e) {}
      try { gl.bindTexture(gl.TEXTURE_2D, prevTex); } catch (e) {}
    }
  }

  /**
   * A dpr>1 read downscaled on the GPU by blitFramebuffer, then read at CSS size. WebGL1 has no
   * blit; that path falls through to the 2D copy. The FBO is allocated once and reused, so a steady
   * session allocates no pixel buffer per read beyond the existing `glBuf` growth.
   */
  function readUIScaledGl(gl, x, y, w, h, sx, sy) {
    if (!gl || blitOff || typeof gl.blitFramebuffer !== 'function' || !gl.READ_FRAMEBUFFER) return null;
    if (!readbackBegin(scaledHealth, now())) return null;
    if (w > BLIT_MAX || h > BLIT_MAX) return null;
    if (!blitFboFor(gl)) return null;
    const bw = gl.drawingBufferWidth, bh = gl.drawingBufferHeight;
    const sx0 = Math.round(x * sx), sy0 = Math.round(y * sy);
    const sw = Math.round(w * sx), sh = Math.round(h * sy);
    if (sx0 < 0 || sy0 < 0 || sw <= 0 || sh <= 0 || sx0 + sw > bw || sy0 + sh > bh) return null;
    const n = w * h * 4;
    if (!glBuf || glBuf.length < n) { glBuf = new Uint8Array(n); perf.allocMB += n / 1048576; }
    if (!glRow || glRow.length < w * 4) glRow = new Uint8Array(w * 4);
    const d = glBuf;
    let prevRead = null, prevDraw = null, ok = false;
    let scissorWas = false, scissorBox = null;
    try {
      prevRead = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
      prevDraw = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
      // A game can leave a scissor enabled; a blit would then copy only that clip. Save and clear it
      // for the copy, then restore the game's exact box.
      scissorWas = !!gl.isEnabled(gl.SCISSOR_TEST);
      if (scissorWas) {
        scissorBox = gl.getParameter(gl.SCISSOR_BOX);
        gl.disable(gl.SCISSOR_TEST);
      }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, blitFbo);
      gl.blitFramebuffer(sx0, bh - (sy0 + sh), sx0 + sw, bh - sy0, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.LINEAR);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, blitFbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      d.fill(0, 0, n);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d);
      ok = gl.getError() === gl.NO_ERROR;
    } catch (e) { ok = false; }
    finally {
      if (scissorWas) {
        try {
          if (scissorBox) gl.scissor(scissorBox[0], scissorBox[1], scissorBox[2], scissorBox[3]);
          gl.enable(gl.SCISSOR_TEST);
        } catch (e) {}
      }
      try { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, prevRead); } catch (e) {}
      try { gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, prevDraw); } catch (e) {}
    }
    if (!ok) return null;
    flipRows(d, w, h, glRow);
    perf.readN++; perf.readGL++;
    perf.readMB += n / 1048576;
    return { d, w, h, x, y };
  }

  /**
   * A CSS-space read for dpr>1. The source rectangle is mapped once from CSS to the backing store
   * and the copy is made at CSS size, so the detector buffer has exactly the dpr-1 semantics its
   * thresholds were calibrated against. At dpr 1 this function is never used: the direct GL read
   * (or its existing 2D fallback) is byte-for-byte the old path.
   */
  function readUIDetector2d(x, y, w, h, sx, sy) { return readUICopy(x, y, w, h, sx, sy); }

  /**
   * The allocation-free read. Measured live 2026-11-02 in BrowserOS neo: 121 getImageData calls
   * in 5 s allocated 40.4 MB, the JS heap climbed ~12 MB/s, and a major collection froze the
   * page for ~250 ms about once a second. readPixels writes into a buffer we own, so a steady
   * session reuses the same memory and allocates nothing per read. The buffer is cleared first:
   * a read that fails silently must look empty, not replay the previous frame as a ghost prompt.
   */
  function readUIgl(gl, x, y, w, h) {
    if ((gl.isContextLost && gl.isContextLost()) || !uiCanvas) return null;
    const bw = gl.drawingBufferWidth, bh = gl.drawingBufferHeight;
    if (x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > bw || y + h > bh) return null;
    const n = w * h * 4;
    if (!glBuf || glBuf.length < n) {
      glBuf = new Uint8Array(n);
      perf.allocMB += n / 1048576;
    }
    if (!glRow || glRow.length < w * 4) glRow = new Uint8Array(w * 4);
    const d = glBuf;
    let prev = null, ok = false;
    try {
      prev = gl.getParameter(gl.FRAMEBUFFER_BINDING);
      if (prev) gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
      d.fill(0, 0, n);
      gl.readPixels(x, glRowY(bh, y, h), w, h, gl.RGBA, gl.UNSIGNED_BYTE, d);
      ok = gl.getError() === gl.NO_ERROR;
    } catch (e) { ok = false; }
    finally { if (prev) { try { gl.bindFramebuffer(gl.FRAMEBUFFER, prev); } catch (e) {} } }
    if (!ok) return null;
    flipRows(d, w, h, glRow);
    perf.readN++; perf.readGL++;
    perf.readMB += n / 1048576;
    return { d, w, h, x, y };
  }

  /** Device-space read used only by capture paths (trophy crop, settle gate, text backstop). */
  function readUIDevice(x, y, w, h) {
    if (!uiCanvas || !uiCanvas.width) return null;
    x = Math.max(0, Math.round(x)); y = Math.max(0, Math.round(y));
    w = Math.min(uiCanvas.width - x, Math.round(w));
    h = Math.min(uiCanvas.height - y, Math.round(h));
    if (w <= 0 || h <= 0) return null;
    const gl = webglFor(uiCanvas);
    if (gl) {
      const r = readUIgl(gl, x, y, w, h);
      if (r) { readbackOk(glHealth); return r; }
      const lost = !!(gl.isContextLost && gl.isContextLost());
      readbackFail(glHealth, now(), lost ? 'context-lost' : 'gl-read');
      if (glHealth.off) {
        // Retire the context only after the health state has cooled the path. A single failed
        // read still retries on the next call, so a one-frame GPU hiccup costs no context probe.
        glCtx = null;
        L('readback fallback', { surface: '2d', reason: glHealth.reason, retryInMs: readbackStatus(glHealth, now(), 'gl').retryInMs });
      }
    }
    return readUI2d(x, y, w, h);
  }

  /** Read the UI layer for a detector. The rectangle is CSS space; the buffer is CSS size. */
  function readUI(x, y, w, h) {
    if (!uiCanvas || !uiCanvas.width || !uiCanvas.isConnected) surfaces();
    // The SPA can drop its canvases for a moment (route change, soft reload). Reporting "nothing
    // drawn" is correct there; touching a missing canvas would throw on every frame and the
    // panel would read a burst of errors as a broken session and stop it.
    if (!uiCanvas || !uiCanvas.width) return null;
    const c = uiCssSize();
    if (!c) return null;
    x = Math.max(0, Math.round(x)); y = Math.max(0, Math.round(y));
    w = Math.min(c.w - x, Math.round(w));
    h = Math.min(c.h - y, Math.round(h));
    if (w <= 0 || h <= 0) return null;
    if (c.sx === 1 && c.sy === 1) return readUIDevice(x, y, w, h);
    const gl = webglFor(uiCanvas);
    if (gl) {
      const r = readUIScaledGl(gl, x, y, w, h, c.sx, c.sy);
      if (r) { readbackOk(scaledHealth); return r; }
      if (typeof gl.blitFramebuffer !== 'function') {
        // WebGL1 has no blit: the 2D copy serves, and health must say so instead of claiming GL.
        if (!scaledHealth.permanent) readbackFail(scaledHealth, now(), 'no-blit', { permanent: true });
      } else if (!scaledHealth.off) {
        readbackFail(scaledHealth, now(), 'gl-scaled');
      }
    }
    return readUIDetector2d(x, y, w, h, c.sx, c.sy);
  }

  const PX = (r, x, y) => {
    const i = ((y - r.y) * r.w + (x - r.x)) * 4;
    return [r.d[i], r.d[i + 1], r.d[i + 2], r.d[i + 3]];
  };
  const LU = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  const SA = (c) => Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]);
  const RIM = (c) => c[3] > 60 && SA(c) <= 22 && LU(c) >= 158 && LU(c) <= 246;
  /**
   * Colour matching by nearest reference, not by saturation. The saturation test passed any
   * greenish pixel, which put several arcs on the ring: the run list then held up to four of
   * them and the tracked midpoint never crossed the pin. These two tones were measured off a
   * live dial, and the wedge has to win by a clear margin or the pixel counts as base.
   */
  const BASE_RGB = [142, 138, 111];
  const WEDGE_RGB = [182, 188, 132];
  const d2 = (c, r) => {
    const dr = c[0] - r[0], dg = c[1] - r[1], db = c[2] - r[2];
    return dr * dr + dg * dg + db * db;
  };
  const GRN = (c) => {
    if (c[3] <= 60) return false;
    const w = d2(c, WEDGE_RGB);
    return w < 1100 && w * 1.8 < d2(c, BASE_RGB);
  };
  // The pin paints over the wedge at 12 oclock, exactly where the wedge must be read,
  // so pin pixels are UNKNOWN rather than disc base: read as base they split the arc
  // in two precisely at the crossing.
  const PIN = (c) => c[3] > 60 && c[0] > 185 && c[1] > 85 && c[1] < 165
                    && c[2] < 135 && c[0] - c[1] > 55;

  /* --------------------------------------------------------- bubbles ----- */
  /* promptBox and seatPromptBox live in src/vision.js (AutoFishVision). */
  function bubbleInBox() {
    const scanRect = (r) => {
      if (!r) return null;
      // Column counts straight off the buffer. The old loop built a fresh 4-element array for every
      // pixel - 75,600 allocations per frame, i.e. ~6M/s at the loop rate. That GC pressure is what
      // made the page stutter, so this pass reads channels by index only.
      const d = r.d, w = r.w, h = r.h;
      const cols = new Array(w).fill(0);
      for (let y = 0, i = 0; y < h; y++) {
        for (let x = 0; x < w; x++, i += 4) {
          if (d[i + 3] > 120 && d[i] >= 225 && d[i + 1] >= 225 && d[i + 2] >= 225) cols[x]++;
        }
      }
      let s = -1;
      /** @type {any} */
      let best = null;
      for (let x = 0; x <= r.w; x++) {
        const on = x < r.w && cols[x] > 3;
        if (on && s < 0) s = x;
        if (!on && s >= 0) {
          const bw = x - s;                     // bubble width, not the buffer stride
          if (bw > 45 && bw < 150) {
            let y0 = 1e9, y1 = -1, n = 0;
            for (let y = 0; y < h; y++) {
              for (let xx = s, i = (y * w + s) * 4; xx < x; xx++, i += 4) {   // w = buffer width
                if (d[i + 3] > 120 && d[i] >= 225 && d[i + 1] >= 225 && d[i + 2] >= 225) { n++; if (y < y0) y0 = y; if (y > y1) y1 = y; }
              }
            }
            const bh = y1 - y0;                 // bubble height; h stays the buffer height
            // 25 was wide enough for a player's name tag, which is the same white-with-dark-text
            // shape one size smaller. Tapping one opened that player's profile mid-session (reported
            // live 2026-11-02). The prompt is ~108x50 at the reference size and scales with the
            // canvas, so 28 px at the bottom keeps it and drops a tag.
            const fill = n / Math.max(1, bw * bh);
            if (bh >= 28 && bh < 95 && fill >= 0.45 && (!best || n > best.n)) {
              best = { cx: Math.round((s + x - 1) / 2 + r.x), cy: Math.round((y0 + y1) / 2 + r.y), w: bw, h: bh, n, via: 'box' };
              var gm = glyphMetrics(d, w, s, x, y0, y1);
              best.glyph = gm.ok; best.gdark = +gm.dark.toFixed(3); best.gsoft = +gm.soft.toFixed(3);
              best.colored = +gm.colored.toFixed(3);
            }
          }
          s = -1;
        }
      }
      return best;
    };
    const c = uiCssSize();
    const box = promptBox(c && c.w, c && c.h);
    const r = readUI(box.x, box.y, box.w, box.h);
    const best = scanRect(r);
    if (best) return best;
    const sbox = seatPromptBox(F.lastGeo, c && c.w, c && c.h);
    if (!sbox || (sbox.x === box.x && sbox.y === box.y && sbox.w === box.w && sbox.h === box.h)) return null;
    return scanRect(readUI(sbox.x, sbox.y, sbox.w, sbox.h));
  }

  /**
   * Is anything prompt-bright inside the prompt box? Pure CPU on the shared snapshot, no readback.
   * The box scan below costs a ~360x210 GPU readback, and the box is empty for most of a session,
   * so the snapshot says "maybe" first and only then is the full-resolution read spent.
   */
  const BUBBLE_GATE_PX = 10;
  function bubbleGate() {
    const hasWhite = (box) => {
      const x0 = Math.max(0, Math.floor(box.x / SDOWN));
      const y0 = Math.max(0, Math.floor(box.y / SDOWN));
      const x1 = Math.min(sw, Math.ceil((box.x + box.w) / SDOWN));
      const y1 = Math.min(sh, Math.ceil((box.y + box.h) / SDOWN));
      let n = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0, i = (y * sw + x0) * 4; x < x1; x++, i += 4) {
          if (sdata[i + 3] > 120 && sdata[i] >= 225 && sdata[i + 1] >= 225 && sdata[i + 2] >= 225) {
            if (++n >= BUBBLE_GATE_PX) return true;
          }
        }
      }
      return false;
    };
    const c = uiCssSize();
    const box = promptBox(c && c.w, c && c.h);
    if (hasWhite(box)) return true;
    const sbox = seatPromptBox(F.lastGeo, c && c.w, c && c.h);
    return !!(sbox && hasWhite(sbox));
  }

  /* -------------------------------------------------- adaptive search ---- */
  /**
   * The prompts hang off the play area, not the window: the bubble floats above the player and
   * slides with the camera, so even a box that follows the viewport can miss when the camera has
   * moved. When the box misses, look for the same shapes anywhere on the UI layer, using a single
   * 1/4-scale read of the whole surface. Both searches stop at "not found" and return null, so a
   * resized window degrades to doing nothing rather than tapping blind.
   */
  const SDOWN = 4;
  /** @type {HTMLCanvasElement | null} */
  let sbuf = null;
  /** @type {CanvasRenderingContext2D | null} */
  let sctx = null;
  /** @type {any} */
  let sdata = null;
  let sw = 0, sh = 0;
  /** @type {any} */
  let sgl = null;
  /** @type {any} */
  let sglTex = null;
  /** @type {any} */
  let sglFbo = null;
  /** @type {HTMLCanvasElement | null} */
  let sglCanvas = null;
  /** @type {Uint8Array | null} */
  let sbytes = null;
  let sglChecked = false;
  /** One health state for the quarter-scale snapshot; the context, FBO and check are reset with it. */
  let sglHealth = createReadbackState();

  /**
   * The quarter-scale copy WITHOUT a fresh array every tick.
   *
   * getImageData always allocates, and a 242 KB array (1179x821 canvas at 1/4) lands in V8's
   * large-object space: at the 66 ms scan tick that is ~2 MB/s, 1.4 GB across an 11-minute session,
   * and the worst frame on the live run that prompted this was 287 ms - a major collection, not a
   * slow detector. Uploading the 2D copy into our own framebuffer and reading it back with
   * readPixels writes into a buffer we own, so a steady session allocates nothing after warm-up.
   * Verified live in BrowserOS neo at 1179x821: identical bytes to getImageData on 6762 sampled
   * pixels, no row flip needed, 1.30 ms a call against 1.65 ms, and 1.3 ms of it is the sync.
   * A one-off pixel comparison still guards it, so a browser that uploads the copy differently
   * falls back to getImageData instead of feeding the detectors mirrored pixels.
   */
  /**
   * (Re)create the framebuffer's storage and attach it.
   *
   * The order matters, and getting it wrong is silent: a texture attached BEFORE it has storage
   * leaves the framebuffer INCOMPLETE (36054), the completeness check fails, and the whole path
   * falls back to getImageData for the life of the page. That is exactly what 3.9.10 shipped -
   * the "allocation-free snapshot" never ran, while its own probe printed 36054 and was read as
   * success. Allocate the storage first, then attach.
   */
  function sglAttach(w, h) {
    sgl.bindTexture(sgl.TEXTURE_2D, sglTex);
    sgl.texImage2D(sgl.TEXTURE_2D, 0, sgl.RGBA, w, h, 0, sgl.RGBA, sgl.UNSIGNED_BYTE, null);
    sgl.bindFramebuffer(sgl.FRAMEBUFFER, sglFbo);
    sgl.framebufferTexture2D(sgl.FRAMEBUFFER, sgl.COLOR_ATTACHMENT0, sgl.TEXTURE_2D, sglTex, 0);
    sgl.viewport(0, 0, w, h);
    return sgl.checkFramebufferStatus(sgl.FRAMEBUFFER) === sgl.FRAMEBUFFER_COMPLETE;
  }

  /** Drop the offscreen GL handles; the health state decides when to build them again. */
  function sglReset() {
    sgl = null; sglCanvas = null; sglTex = null; sglFbo = null; sbytes = null; sglChecked = false;
  }

  function downscaleGl(w, h) {
    if (!readbackBegin(sglHealth, now())) return null;
    try {
      if (!sgl) {
        sglCanvas = document.createElement('canvas');
        sgl = sglCanvas.getContext('webgl2', { antialias: false, depth: false, stencil: false })
           || sglCanvas.getContext('webgl', { antialias: false, depth: false, stencil: false });
        if (!sgl) {
          // A browser with no WebGL is a deterministic 2D answer, but a previously working
          // context that cannot be recreated is a transient event and gets the cooldown.
          readbackFail(sglHealth, now(), sglHealth.ever ? 'no-context' : 'no-webgl', { permanent: !sglHealth.ever });
          L('downscale readback', { via: '2d', why: sglHealth.reason, retryInMs: readbackStatus(sglHealth, now(), 'gl').retryInMs });
          return null;
        }
        sglTex = sgl.createTexture();
        sglFbo = sgl.createFramebuffer();
        sgl.bindTexture(sgl.TEXTURE_2D, sglTex);
        sgl.texParameteri(sgl.TEXTURE_2D, sgl.TEXTURE_MIN_FILTER, sgl.NEAREST);
        sgl.texParameteri(sgl.TEXTURE_2D, sgl.TEXTURE_MAG_FILTER, sgl.NEAREST);
        sgl.texParameteri(sgl.TEXTURE_2D, sgl.TEXTURE_WRAP_S, sgl.CLAMP_TO_EDGE);
        sgl.texParameteri(sgl.TEXTURE_2D, sgl.TEXTURE_WRAP_T, sgl.CLAMP_TO_EDGE);
      }
      if (sgl.isContextLost && sgl.isContextLost()) {
        sglReset();
        readbackFail(sglHealth, now(), 'context-lost');
        if (sglHealth.off) L('downscale readback', { via: '2d', why: sglHealth.reason, retryInMs: readbackStatus(sglHealth, now(), 'gl').retryInMs });
        return null;
      }
      if (!sglCanvas) {
        readbackFail(sglHealth, now(), 'no-canvas');
        sglReset();
        if (sglHealth.off) L('downscale readback', { via: '2d', why: sglHealth.reason, retryInMs: readbackStatus(sglHealth, now(), 'gl').retryInMs });
        return null;
      }
      if (sglCanvas.width !== w || sglCanvas.height !== h) {
        sglCanvas.width = w; sglCanvas.height = h;
        sbytes = null;
        if (!sglAttach(w, h)) {
          sglReset();
          readbackFail(sglHealth, now(), 'fbo');
          if (sglHealth.off) L('downscale readback', { via: '2d', why: sglHealth.reason, retryInMs: readbackStatus(sglHealth, now(), 'gl').retryInMs });
          return null;
        }
      }
      const n = w * h * 4;
      if (!sbytes || sbytes.length !== n) sbytes = new Uint8Array(n);
      sgl.bindTexture(sgl.TEXTURE_2D, sglTex);
      const tUp = now();
      sgl.texImage2D(sgl.TEXTURE_2D, 0, sgl.RGBA, sgl.RGBA, sgl.UNSIGNED_BYTE, sbuf);
      perf.snapUp += now() - tUp;
      sgl.bindFramebuffer(sgl.FRAMEBUFFER, sglFbo);
      const tRead = now();
      sgl.readPixels(0, 0, w, h, sgl.RGBA, sgl.UNSIGNED_BYTE, sbytes);
      const err = sgl.getError();
      perf.snapRead += now() - tRead;
      if (err !== sgl.NO_ERROR) {
        readbackFail(sglHealth, now(), 'gl-error');
        if (sglHealth.off) L('downscale readback', { via: '2d', why: sglHealth.reason, retryInMs: readbackStatus(sglHealth, now(), 'gl').retryInMs });
        return null;
      }
      if (!sglChecked && sctx) {
        const tCmp = now();
        const ref = sctx.getImageData(0, 0, w, h).data;
        let bad = 0, seen = 0;
        for (let i = 0; i < ref.length; i += 4 * 17) { seen++; if (Math.abs(ref[i] - sbytes[i]) > 8) bad++; }
        perf.snapCmp += now() - tCmp;
        if (bad > seen * 0.02) {
          // Mirrored pixels are deterministic, not transient: retrying this would feed the
          // detectors upside-down data. Keep the permanent guard.
          readbackFail(sglHealth, now(), 'mismatch', { permanent: true });
          sglReset();
          L('downscale readback', { via: '2d', why: 'mismatch', bad, seen });
          return null;
        }
        sglChecked = true;
        L('downscale readback', { via: 'gl', w, h });
      }
      readbackOk(sglHealth);
      return sbytes;
    } catch (e) {
      sglReset();
      readbackFail(sglHealth, now(), 'exception');
      L('downscale readback', { via: '2d', why: String((e && e.message) || e), retryInMs: readbackStatus(sglHealth, now(), 'gl').retryInMs });
      return null;
    }
  }

  function downscale() {
    if (!uiCanvas || !uiCanvas.isConnected) surfaces();
    if (!uiCanvas || !uiCanvas.width) return false;
    const css = uiCssSize();
    if (!css) return false;
    const w = Math.max(1, Math.floor(css.w / SDOWN));
    const h = Math.max(1, Math.floor(css.h / SDOWN));
    if (!sbuf) {
      sbuf = document.createElement('canvas');
      sctx = sbuf.getContext('2d', { willReadFrequently: true });
    }
    if (sbuf.width !== w || sbuf.height !== h) { sbuf.width = w; sbuf.height = h; }
    if (!sctx) return false;
    const tDraw = now();
    sctx.clearRect(0, 0, w, h);
    try { sctx.drawImage(uiCanvas, 0, 0, w * SDOWN * css.sx, h * SDOWN * css.sy, 0, 0, w, h); } catch (e) {
      perf.snapDraw += now() - tDraw;
      perf.snapPhaseN++;
      return false;
    }
    perf.snapDraw += now() - tDraw;
    perf.snapPhaseN++;
    const glBytes = downscaleGl(w, h);
    if (glBytes) {
      sdata = glBytes;                          // reused buffer: nothing allocated per tick
      perf.snapGL++;
    } else {
      const tRead = now();
      sdata = sctx.getImageData(0, 0, w, h).data;
      perf.snapRead += now() - tRead;
      perf.snap2d++;
      perf.allocMB += (w * h * 4) / 1048576;    // getImageData always hands back a fresh copy
    }
    sw = w; sh = h;
    if (dataHasInk(sdata)) uiBlank = 0; else uiBlank++;
    checkSurface();
    return true;
  }

  /**
   * ONE shared quarter-scale look at the layer, refreshed at most once per scan tick.
   * Every detector used to pull its own copy - the prompt fallback and the card shape scan both
   * called downscale() on the same tick, i.e. two blocking readbacks for one frame of information -
   * and the two box scans added a full-resolution readback on top. They all read this buffer now,
   * and a full-resolution read is spent only to refine something the snapshot already found.
   */
  let snapAt = 0;
  function snapshot() {
    const t0 = now();
    try { return snapshotInner(); }
    finally { perf.snap += now() - t0; perf.snapN++; }
  }
  function snapshotInner() {
    const t = now();
    if (sdata && t - snapAt < ((F.opts && F.opts.scanTickMs) || 66)) { perf.snapCache++; return true; }
    if (!downscale()) return false;
    perf.snapReal++;
    snapAt = t;
    return true;
  }

  /**
   * Flat white on the downscaled surface, read by index. `spx()` used to build a 4-element array
   * per pixel tested - ~108k of them per whole-surface scan at 1680x1031 - which is exactly the
   * allocation pattern that cost the page 141 -> 27.6 fps in bubbleInBox.
   */
  const WHT_S = (d, i) => d[i + 3] > 120 && d[i] >= 225 && d[i + 1] >= 225 && d[i + 2] >= 225;

  /* floodComponents lives in src/vision.js (AutoFishVision). */

  /** @type {Uint8Array | null} */
  let seenBuf = null;
  function blobs(match, minPx) {
    const total = sw * sh;
    if (!seenBuf || seenBuf.length !== total) seenBuf = new Uint8Array(total);
    return floodComponents(sw, sh, sdata, match, minPx, seenBuf);
  }

  /** Dark glyphs on a white field — what separates a prompt from any other white blob. */
  function inkMix(r) {
    // Index reads only. A card is 304x420, so the array-per-pixel version allocated 127,000 arrays
    // per call and this runs on every whole-surface card scan.
    const d = r.d, n = r.w * r.h;
    let dark = 0, white = 0;
    for (let p = 0, i = 0; p < n; p++, i += 4) {
      if (d[i + 3] > 120) {
        if (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2] < 150) dark++;
        if (d[i] >= 225 && d[i + 1] >= 225 && d[i + 2] >= 225) white++;
      }
    }
    return n ? { dark: dark / n, white: white / n } : { dark: 0, white: 0 };
  }

  let promptAt = 0;
  /** Reused column counts: a band scan runs ~25 Hz and must not allocate per row. */
  /** @type {Int32Array | null} */
  let bandCols = null;

  /**
   * Find one prompt-shaped column run inside a rectangle of the shared quarter-scale snapshot.
   * The old fallback flood-filled the whole layer, then refined every component; this scans only the
   * requested band and spends a full-resolution read only on a run that already has the measured
   * width, height, aspect and fill. The thresholds are the ones bubbleAnywhere has used since the
   * prompt box was introduced; nothing is loosened to make a band hit.
   */
  function scanBand(x0, y0, x1, y1) {
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0));
    x1 = Math.min(sw, Math.ceil(x1)); y1 = Math.min(sh, Math.ceil(y1));
    if (x1 - x0 < 2 || y1 - y0 < 2 || !sdata) return null;
    const bw = x1 - x0;
    if (!bandCols || bandCols.length < bw) bandCols = new Int32Array(bw);
    const cols = bandCols;
    cols.fill(0, 0, bw);
    for (let y = y0; y < y1; y++) {
      for (let x = x0, i = (y * sw + x0) * 4; x < x1; x++, i += 4) {
        if (WHT_S(sdata, i)) cols[x - x0]++;
      }
    }
    /** @type {any} */
    let best = null;
    let run = -1;
    for (let x = 0; x <= bw; x++) {
      const on = x < bw && cols[x] >= 2;
      if (on && run < 0) run = x;
      if (on || run < 0) continue;
      const start = run, end = x;
      run = -1;
      let y0b = y1, y1b = y0, n = 0;
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0 + start, i = (yy * sw + xx) * 4; xx < x0 + end; xx++, i += 4) {
          if (!WHT_S(sdata, i)) continue;
          n++; if (yy < y0b) y0b = yy; if (yy > y1b) y1b = yy;
        }
      }
      if (n < 30) continue;
      const W = (end - start) * SDOWN, H = (y1b - y0b + 1) * SDOWN;
      if (W < 45 || W > 190 || H < 24 || H > 110) continue;
      const ar = W / H;
      if (ar < 1.05 || ar > 4.6) continue;
      if ((n * SDOWN * SDOWN) / (W * H) < 0.42) continue;
      const xCss = (x0 + start) * SDOWN, yCss = y0b * SDOWN;
      const r = readUI(xCss, yCss, W, H);
      if (!r) continue;
      const ink = inkMix(r);
      if (ink.white < 0.45 || ink.dark < 0.02 || ink.dark > 0.5) continue;
      const cand = {
        cx: Math.round(xCss + W / 2), cy: Math.round(yCss + H / 2), w: W, h: H,
        n: n * SDOWN * SDOWN, via: 'anywhere'
      };
      const gm = glyphMetrics(r.d, r.w, 0, r.w, 0, r.h);
      cand.glyph = gm.ok; cand.gdark = +gm.dark.toFixed(3); cand.gsoft = +gm.soft.toFixed(3);
      cand.colored = +gm.colored.toFixed(3);
      if (!best || cand.n > best.n) best = cand;
    }
    return best;
  }

  /** The measured prompt sits near (50%, 35%) of the surface; the last accepted bubble refines it. */
  function promptBandBox() {
    const css = uiCssSize();
    if (!css) return null;
    const b = F.lastBubble;
    const bx = b && isFinite(b.cx) ? b.cx : css.w * 0.5;
    const by = b && isFinite(b.cy) ? b.cy : css.h * 0.347;
    const bw = b && b.w > 0 ? b.w : 108;
    const bh = b && b.h > 0 ? b.h : 50;
    const W = Math.min(css.w, Math.max(360, bw * 5));
    const H = Math.min(css.h, Math.max(160, bh * 4));
    return {
      x: Math.max(0, Math.min(css.w - W, Math.round(bx - W / 2))),
      y: Math.max(0, Math.min(css.h - H, Math.round(by - H / 2))),
      w: W, h: H,
    };
  }

  /** Band-first pass: one cheap look where the prompt is expected before rotating the layer. */
  function bubbleBandFirst() {
    if (F.geo) return null;
    if (!snapshot()) return null;
    const band = promptBandBox();
    if (!band) return null;
    const c = scanBand(band.x / SDOWN, band.y / SDOWN, (band.x + band.w) / SDOWN, (band.y + band.h) / SDOWN);
    if (c) { perf.bubbleBandHits++; c.via = c.via || 'band'; return c; }
    perf.bubbleBandMisses++;
    return null;
  }

  /**
   * Bounded fallback: one horizontal third of the layer per call. Three calls cover every band, so
   * at the 40 ms findBubble throttle a prompt outside the measured band is still reached in ≤120 ms,
   * while each call reads only a third of the snapshot and never a whole-layer readback. The shared
   * snapshot is refreshed by findBubble; this function does not trigger a second downscale tick.
   */
  function bubbleAnywhere() {
    const t = now();
    if (t - promptAt < 40) return null;
    promptAt = t;
    if (F.geo) return null;                       // a dial on screen means the prompt is already gone
    if (!snapshot()) return null;                 // the same frame findBubble already asked for
    const N = 3;
    const i = (F.bubbleRot || 0) % N;
    F.bubbleRot = (i + 1) % N;
    const y0 = Math.floor(sh * i / N), y1 = Math.floor(sh * (i + 1) / N);
    perf.bubbleRotations++;
    const best = scanBand(0, y0, sw, y1);
    if (best) L('bubble anywhere', { cx: best.cx, cy: best.cy, w: best.w, h: best.h, band: i });
    return best;
  }

  /**
   * Reading the UI layer is a GPU readback, and it is not free: a 360x210 read measured ~2.1 ms
   * against the live game, which is most of a 144 Hz frame. The prompts it looks for (CAST!,
   * REEL!) stay on screen for seconds, so there is nothing to gain from scanning 84 times a
   * second - 25 Hz while idle and 11 Hz while a dial is locked (a dial on screen means the cast
   * prompt is gone) detects a prompt tens of milliseconds after it appears.
   *
   * The order is the point: the shared snapshot answers "is there anything there" for free, and
   * only a yes buys the full-resolution read that refines the centre.
   */
  /* glyphMetrics lives in src/vision.js (AutoFishVision). */

  /* ---- nearby-player guard -------------------------------------------------
   * A nearby player's name tag is the same white-with-dark-text shape one size
   * smaller than CAST!/REEL!. Tapping one opens that player's profile and the
   * run stalls behind the modal (reported live on BrowserOS-neo: bot beside
   * another player, tap opened the profile, no prompt, no dial).
   * Rule: a boxed sighting must repeat at the same spot before it may tap, and
   * since 3.9.33 it must also carry prompt glyphs (tall dark runs, not tag text);
   * an `anywhere` blob never confirms (the Space rung still casts); three
   * taps on one spot that never produce a dial suppress that spot for 30 s.
   * One record does both jobs: sightings continue through a block, so the
   * tap count cannot go stale while taps are held.
   */
  var BUBBLE_CONFIRM_PX = 12;
  var BUBBLE_CONFIRM_MS = 2000;
  var PLAYER_TAPS = 3;
  var PLAYER_BLOCK_MS = 30000;
  /** A player profile open over the game swallows inputs and hides prompts. DOM-visible
   * (the dialog's buttons), so no readback. Our own panel lives in closed shadow DOM,
   * which this scan cannot see, so no self-exclusion is needed. */
  F.profileOpen = function () {
    try {
      if (typeof document === 'undefined' || !document.querySelectorAll) return false;
      var bs = document.querySelectorAll('button');
      for (var i = 0; i < bs.length; i++) {
        var tx = (bs[i].textContent || '').trim();
        if (tx === 'Send DM' || tx === 'Burrows') return true;
      }
    } catch (e) {}
    return false;
  };

  /** A focused editable field (the game chat's "Send a message", the town search box) makes the
   * game ignore the synthetic Space. Only focus counts: an open, unfocused message log does not
   * block the keybind, so treating it as typing would hold a run that is fishing fine. */
  F.typingFocus = function () {
    try {
      if (typeof document === 'undefined') return false;
      var doc = /** @type {any} */ (document);
      var el = doc.activeElement;
      if (!el) return false;
      if (el.isContentEditable) return true;
      var tag = el.tagName;
      if (tag !== 'INPUT' && tag !== 'TEXTAREA') return false;
      var type = String(el.type || '').toLowerCase();
      return !(type === 'button' || type === 'checkbox' || type === 'radio' || type === 'submit' || type === 'range');
    } catch (e) { return false; }
  };

  /** Find the live game object in the React fiber tree. The tree is walked fresh for each caller;
   * callers that run per frame cache the result themselves. */
  function findGame() {
    try {
      var body = document.body;
      if (!body) return null;
      var key = /** @type {any} */ (null), ks = Object.keys(body);
      for (var i = 0; i < ks.length; i++) {
        if (ks[i].indexOf('__reactFiber$') === 0) { key = ks[i]; break; }
      }
      if (!key) return null;
      var root = /** @type {any} */ (body[key]), up = 0;
      while (root && root.return && up++ < 100) root = root.return;
      var stack = root ? [root] : [], n = 0, game = /** @type {any} */ (null);
      while (stack.length && !game && n++ < 5000) {
        var f = stack.pop();
        if (f.child) stack.push(f.child);
        if (f.sibling) stack.push(f.sibling);
        for (var h = f.memoizedState, j = 0; h && j < 40; h = h.next, j++) {
          var s = h.memoizedState;
          var o = s && typeof s === 'object' && s.current ? s.current : s;
          if (o && typeof o === 'object' && o.localPlayer) { game = o; break; }
        }
      }
      return game;
    } catch (e) { return null; }
  }

  /** Best-effort read of the game's own seat state: true only when the local player is
   * demonstrably seated (a seat id or a sit animation), null otherwise - including when the React
   * fiber tree or the game object cannot be read. The watchdog treats anything but true as
   * unknown, so this can delay a seat hold, never cause one. Verified live 2026-11-29: seated
   * reports animationState "sit_right" and currentSeatId "x440y336". */
  F.seatState = function () {
    try {
      var game = findGame();
      var lp = game && game.localPlayer;
      return lp && (lp.currentSeatId || /^sit/i.test(String(lp.animationState || ''))) ? true : null;
    } catch (e) { return null; }
  };

  /** The local player's animation state (sit_up, sit_right, idle_up, ...), or null. The seat
   * animation carries the facing: only sit_up faces this shoreline seat. */
  F.seatFacing = function () {
    try {
      var game = findGame();
      var lp = game && game.localPlayer;
      return lp && typeof lp.animationState === 'string' && lp.animationState ? lp.animationState : null;
    } catch (e) { return null; }
  };

  /**
   * The local player world position plus the seat/facing reads, all best-effort. The game
   * object is the one source; a page without it (login, mid-reload) reports null rather than a
   * guessed coordinate. Diagnostics and the travel planner read the same snapshot.
   */
  F.playerPos = function () {
    try {
      var game = castGame();
      var lp = game && game.localPlayer;
      var pos = lp && (lp.currentPos || lp.serverPos);
      var x = pos && typeof pos.x === 'number' && isFinite(pos.x) ? pos.x : null;
      var y = pos && typeof pos.y === 'number' && isFinite(pos.y) ? pos.y : null;
      if (x == null && y == null) return null;
      return {
        x: x, y: y,
        seat: lp && typeof lp.currentSeatId === 'string' && lp.currentSeatId ? lp.currentSeatId : null,
        anim: lp && typeof lp.animationState === 'string' && lp.animationState ? lp.animationState : null,
        cameraLeft: travelCameraLeft()
      };
    } catch (e) { return null; }
  };

  /* ------------------------------------ return to the fishing spot (3.9.94) ---- */
  /* The pure route lives in src/travel.js. This half reads the page and performs its actions; it
   * runs only after an auto-reload repair, and the core ignores input while travelActive() is true. */

  const Travel = (typeof window !== 'undefined' && window.AutoFishTravel) || null;
  const TRAVEL_VK = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 };
  /** @type {ReturnType<typeof setTimeout>|null} */
  var travelKeyTimer = null;
  /** @type {string|null} */
  var travelHeldKey = null;
  /** @type {ReturnType<typeof setTimeout>|null} */
  var faceSitTimer = null;
  /** @type {ReturnType<typeof setTimeout>|null} */
  var faceVerifyTimer = null;

  /** Cancel a pending face-the-shoreline re-seat, including the read-back that would follow it. */
  function faceCancel() {
    if (faceSitTimer) { clearTimeout(faceSitTimer); faceSitTimer = null; }
    if (faceVerifyTimer) { clearTimeout(faceVerifyTimer); faceVerifyTimer = null; }
  }

  /** Release a held travel key, if any. Safe to call at any time. */
  function travelRelease() {
    if (travelKeyTimer) { clearTimeout(travelKeyTimer); travelKeyTimer = null; }
    if (travelHeldKey) {
      travelKey(travelHeldKey, 'keyup');
      travelHeldKey = null;
    }
    pageFrameStop();   // the route is over: no sampler left running behind it
  }

  /** Dispatch one key event on both targets the game listens on. */
  function travelKey(key, type) {
    const vk = TRAVEL_VK[key] || 0;
    const init = { key: key, code: key, keyCode: vk, which: vk, bubbles: true, cancelable: true, composed: true };
    const targets = [window, document];
    for (var i = 0; i < targets.length; i++) {
      const ev = new KeyboardEvent(type, init);
      try {
        Object.defineProperty(ev, 'keyCode', { get: function () { return vk; } });
        Object.defineProperty(ev, 'which', { get: function () { return vk; } });
      } catch (e) { /* the init already carried both where the browser accepts them */ }
      try { targets[i].dispatchEvent(ev); } catch (e) {}
    }
  }

  function travelHold(key, ms) {
    travelRelease();
    travelKey(key, 'keydown');
    travelHeldKey = key;
    travelKeyTimer = setTimeout(function () {
      travelKeyTimer = null;
      if (travelHeldKey === key) { travelKey(key, 'keyup'); travelHeldKey = null; }
    }, Math.max(40, ms || 0));
  }

  /** The first visible button/link whose accessible name is exactly `name`. */
  function travelButton(name) {
    try {
      const bs = document.querySelectorAll('button,[role=button],a');
      for (var i = 0; i < bs.length; i++) {
        const b = bs[i];
        const label = (b.getAttribute('aria-label') || b.textContent || '').trim();
        if (label !== name) continue;
        const r = b.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) return /** @type {HTMLElement} */ (b);
      }
    } catch (e) {}
    return null;
  }

  /** The map's zone label (`Vivid Swamp`): a plain span that only exists while the map is open. */
  function travelLabel(zoneLabel) {
    try {
      const els = document.querySelectorAll('span,div');
      for (var i = 0; i < els.length; i++) {
        const el = els[i];
        if (el.children.length) continue;
        if ((el.textContent || '').trim() !== zoneLabel) continue;
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && r.left >= 0 && r.top >= 0) return /** @type {HTMLElement} */ (el);
      }
    } catch (e) {}
    return null;
  }

  /** A real pointer sequence at a viewport point. The topmost element can be a decorative
   * `pointer-events:none` overlay (the browser agent draws one), which would swallow the input
   * because the event is dispatched on it directly; skip those and press the first real target. */
  function travelClickPoint(x, y) {
    try {
      let hit = /** @type {any} */ (gameCanvas);
      const stack = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [document.elementFromPoint(x, y)];
      for (var i = 0; i < stack.length; i++) {
        const el = stack[i];
        if (!el) continue;
        let pe = '';
        try { pe = getComputedStyle(el).pointerEvents; } catch (e) { pe = ''; }
        if (pe === 'none') continue;
        hit = el;
        break;
      }
      if (!hit) return false;
      const b = {
        bubbles: true, cancelable: true, composed: true,
        clientX: x, clientY: y, screenX: x, screenY: y,
        pointerId: 1, pointerType: 'mouse', isPrimary: true, width: 1, height: 1,
      };
      hit.dispatchEvent(new PointerEvent('pointerover', Object.assign({}, b, { buttons: 0 })));
      hit.dispatchEvent(new PointerEvent('pointermove', Object.assign({}, b, { buttons: 0 })));
      hit.dispatchEvent(new PointerEvent('pointerdown', Object.assign({}, b, { buttons: 1, pressure: 0.5 })));
      hit.dispatchEvent(new PointerEvent('pointerup', Object.assign({}, b, { buttons: 0, pressure: 0 })));
      hit.dispatchEvent(new MouseEvent('click', b));
      return true;
    } catch (e) { return false; }
  }

  /** The camera's world-left edge, or null when the game does not expose its stage transform. */
  function travelCameraLeft() {
    try {
      const app = window.__PIXI_DEVTOOLS__ && window.__PIXI_DEVTOOLS__.app;
      const stage = app && app.stage;
      const world = stage && stage.children && stage.children[1];
      const m = world && world.worldTransform;
      const scale = (stage && stage.scale && stage.scale.x) || 1;
      if (!m || typeof m.tx !== 'number' || !isFinite(m.tx) || !(scale > 0)) return null;
      const left = -m.tx / scale;
      return isFinite(left) && left > -1000 && left < 8000 ? left : null;
    } catch (e) { return null; }
  }

  /** The game stage scale, read safely. Null means the page did not expose its stage. */
  function viewScaleNow() {
    try {
      const app = window.__PIXI_DEVTOOLS__ && window.__PIXI_DEVTOOLS__.app;
      const stage = app && app.stage;
      const s = stage && stage.scale && stage.scale.x;
      return typeof s === 'number' && isFinite(s) && s > 0 ? Math.round(s * 1000) / 1000 : null;
    } catch (e) { return null; }
  }

  /** Real frame deltas from the page itself, for the two cases the cheaper readings cannot cover: a
   * core that is not running (no perf.gaps yet, e.g. the tick before the repair run resumes) and a
   * game object that findGame() cannot read. One rAF callback per frame, started with the route and
   * stopped when it ends, so an idle bot samples nothing. */
  /** @type {{ gaps: number[], on: boolean, raf: number, last: number }} */
  const pageFrames = { gaps: [], on: false, raf: 0, last: 0 };

  /** One sampled frame. The first callback only seeds the clock, so the first rate needs two. */
  /** @param {number} [ts] */
  function pageFrameStep(ts) {
    const t = (typeof ts === 'number' && isFinite(ts)) ? ts : now();
    if (pageFrames.last) {
      const gap = t - pageFrames.last;
      // A restored or backgrounded tab can report one enormous gap; it is not a frame rate.
      if (gap > 0 && gap < 60000) {
        pageFrames.gaps.push(gap);
        if (pageFrames.gaps.length > 60) pageFrames.gaps.shift();
      }
    }
    pageFrames.last = t;
    if (!pageFrames.on) return;
    try { pageFrames.raf = window.requestAnimationFrame(pageFrameStep); } catch (e) { pageFrames.on = false; }
  }

  /** Start sampling if a page loop exists. A hidden tab never calls back, which reads as unknown. */
  function pageFrameSample() {
    if (pageFrames.on) return;
    if (typeof window.requestAnimationFrame !== 'function') return;
    pageFrames.on = true;
    pageFrames.last = 0;
    try { pageFrames.raf = window.requestAnimationFrame(pageFrameStep); } catch (e) { pageFrames.on = false; }
  }

  /** Stop sampling and drop the window: a finished route leaves no timer behind. */
  function pageFrameStop() {
    pageFrames.on = false;
    try {
      if (pageFrames.raf && typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(pageFrames.raf);
    } catch (e) { /* a cancelled frame is not a failure */ }
    pageFrames.raf = 0;
    pageFrames.last = 0;
    pageFrames.gaps.length = 0;
  }

  /** Mean of a gap window, the same shape the core's clock uses: the last second at 60 fps, the
   * last minute at 1. */
  /** @param {number[]} gaps */
  function meanGaps(gaps) {
    if (!gaps.length) return null;
    const n = Math.min(gaps.length, 60);
    let sum = 0;
    for (let i = gaps.length - n; i < gaps.length; i++) sum += gaps[i];
    return sum > 0 ? 1000 / (sum / n) : null;
  }

  /** The game's own frame rate, so a stalled page is named as such instead of as a failed walk.
   * Phaser reports it directly; the core's frame clock is the same rAF, so its recent gaps are the
   * fallback for a page where the game object is not readable yet (exactly the post-reload case). */
  function travelFps() {
    try {
      const game = castGame();
      const fps = game && game.loop && game.loop.actualFps;
      if (typeof fps === 'number' && isFinite(fps) && fps >= 0) return fps;
    } catch (e) { /* the game object can be mid-teardown */ }
    const coreFps = meanGaps(perf.gaps);
    if (coreFps != null) return coreFps;
    // No game object and no core clock (a stopped core after a reload): the sampler armed with the
    // route is the last reading, so a starved tab still bails early instead of spending the walk cap.
    return meanGaps(pageFrames.gaps);
  }

  /** Fresh observations for the planner. A throwing read must not end the route. */
  function travelObserve() {
    if (!Travel || !F.travel) return { playVisible: false, hud: false, mapOpen: false, cameraLeft: null, playerX: null, seated: false, prompt: false, fps: null };
    const label = travelLabel(Travel.spotOf(F.travel.spot).zoneLabel);
    let seated = null;
    try { seated = F.seatState(); } catch (e) { seated = null; }
    let prompt = false;
    try { prompt = !!F.findBubble(); } catch (e) { prompt = false; }
    // The player's world x is the zoom-independent walk reference; the camera is the fallback for
    // a page where the game object cannot be read. F.playerPos() is the same read Diagnostics shows.
    let playerX = null;
    try {
      const pp = F.playerPos ? F.playerPos() : null;
      if (pp && typeof pp.x === 'number' && isFinite(pp.x)) playerX = pp.x;
    } catch (e) { playerX = null; }
    return {
      playVisible: !!travelButton('Play'),
      hud: !!travelButton('World Map'),
      mapOpen: !!label,
      cameraLeft: travelCameraLeft(),
      playerX: playerX,
      seated: seated === true,
      prompt: prompt,
      fps: travelFps(),
    };
  }

  /** The armed spot, or null when the id is not one this build knows. */
  function travelSpot() {
    if (!Travel || !F.travel) return null;
    return (Travel.trySpot && Travel.trySpot(F.travel.spot)) || null;
  }

  F.travelActive = function () {
    return !!(F.travel && F.travel.state && F.travel.state.step !== 'done' && F.travel.state.step !== 'failed');
  };

  F.travelState = function () {
    const rec = F.travel || F.lastTravel;
    if (!rec) return null;
    const st = rec.state;
    const spot = (Travel && Travel.trySpot && Travel.trySpot(rec.spot)) || null;
    return {
      spot: rec.spot,
      label: spot ? spot.label : null,
      phase: st.step,
      reason: st.reason || null,
      elapsedMs: Math.round((rec.endedAt || now()) - rec.startedAt),
      actions: rec.actions || 0,
      lastAction: rec.lastAction || null,
    };
  };

  /** A finished route is kept for the panel and for nothing else. The record keeps what the panel
   * shows (spot, phase, actions, elapsed), and `F.travel` itself is cleared, so `travelSpot()` cannot
   * resolve a spot after the walk and a later seat fix or banner can never be steered by it. */
  function travelFinish() {
    F.lastTravel = {
      spot: F.travel.spot,
      state: F.travel.state,
      startedAt: F.travel.startedAt,
      endedAt: now(),
      actions: F.travel.actions,
      lastAction: F.travel.lastAction,
    };
    F.travel = null;
    return F.lastTravel;
  }

  /** Arm the route. Called by the panel before the continued run's startCore. An id this build
   * does not know is refused and logged instead of defaulting to another zone. */
  F.returnToSpot = function (spotId) {
    if (!Travel) { L('travel unavailable', {}); return false; }
    travelRelease();
    const wanted = (typeof spotId === 'string' && spotId) ? spotId : Travel.DEFAULT_SPOT;
    const spot = Travel.trySpot ? Travel.trySpot(wanted) : null;
    if (!spot) { L('travel unknown spot', { spot: wanted }); return false; }
    const t = now();
    F.travel = { spot: spot.id, state: Travel.start(spot.id, t), startedAt: t, holdUntil: 0, actions: 0, lastAction: null };
    pageFrameSample();   // frame history from the first tick, before the walk needs a reading
    L('travel start', { spot: spot.id });
    return true;
  };

  F.travelCancel = function (reason) {
    if (!F.travel) return false;
    travelRelease();
    F.travel.state.step = 'failed';
    F.travel.state.reason = reason || 'cancelled';
    L('travel cancelled', { reason: reason || 'cancelled' });
    travelFinish();
    return true;
  };

  /** One planning tick. The panel calls this from its timer; actions are synchronous except holds. */
  F.travelStep = function () {
    if (!Travel) return null;
    if (!F.travel) return F.travelState();   // a finished route is a record now, not a job
    const t = now();
    if (F.travel.holdUntil > t) return F.travelState();
    const st = F.travel.state;
    const spot = Travel.spotOf(F.travel.spot);
    let obs;
    try { obs = travelObserve(); } catch (e) { obs = {}; }
    const res = Travel.next(st, obs, t);
    const before = st.step;
    F.travel.state = res.state;
    if (res.state.step !== before) L('travel', { step: res.state.step, from: before });
    const a = res.action;
    if (!a || a.kind === 'wait') return F.travelState();
    let ok = true;
    if (a.kind === 'hold') {
      travelHold(a.key, a.ms);
      F.travel.holdUntil = t + a.ms + 40;
      L('travel hold', { key: a.key, ms: a.ms, cameraLeft: obs.cameraLeft == null ? null : Math.round(obs.cameraLeft) });
    } else if (a.kind === 'clickPlay' || a.kind === 'clickMap' || a.kind === 'sit') {
      const name = a.kind === 'clickPlay' ? 'Play' : a.kind === 'clickMap' ? 'World Map' : spot.seatLabel;
      const el = travelButton(name);
      ok = !!(el && F.clickElement(el));
    } else if (a.kind === 'clickZone') {
      // The zone tile is a DOM button (aria-label = the zone) under the map; pressing it is exact
      // and avoids the label-offset guess. The coordinate click remains for a canvas-only map.
      const tile = travelButton(spot.zoneLabel);
      if (tile) {
        ok = !!(F.clickElement(tile));
      } else {
        const label = travelLabel(spot.zoneLabel);
        if (label) {
          const r = label.getBoundingClientRect();
          ok = travelClickPoint(r.left + r.width * 0.42, r.top + r.height * 6.1);
        } else ok = false;
      }
    } else if (a.kind === 'done') {
      travelRelease();
      F.travel.actions++;
      F.travel.lastAction = a.kind;
      L('travel done', { ms: Math.round(t - F.travel.startedAt) });
      travelFinish();
      return F.travelState();
    } else if (a.kind === 'fail') {
      travelRelease();
      F.travel.actions++;
      F.travel.lastAction = a.kind;
      L('travel failed', { reason: a.reason, fps: obs.fps == null ? null : Math.round(obs.fps) });
      travelFinish();
      return F.travelState();
    }
    F.travel.actions++;
    F.travel.lastAction = a.kind + (ok === false ? ':miss' : '');
    if (ok === false) L('travel action missed', { action: a.kind, step: res.state.step });
    return F.travelState();
  };

  /**
   * Force a wrong-facing seat back toward the shoreline, water first. Live 2026-12-05: a seat clicked
   * while facing right reports animationState `sit_right`, seatState() true, isRaycastHittingWater(50)
   * false and no CAST prompt; the 45 s watchdog still treats it as seated. Standing the character and
   * stepping it toward the water sets `sit_up`, and the seat takes the prompt again.
   *
   * Live 2026-12-07, fishing away from Vivid Swamp: the old loop held ArrowUp up to three times and
   * re-seated the character facing away each time, because the key was hard-coded and nothing read
   * the result. The rules now: the game's raycast and the CAST prompt decide (a seat with either is
   * never stood up), a direction is only ever the live route's own face key or the next direction
   * this episode has not tried, the re-seat is read back, and a second dry answer ends in the named
   * `seat` pause instead of another walk.
   */
  F.faceSeat = function (t) {
    try {
      if (!F.running || F.paused) return false;
      if (F.travelActive && F.travelActive()) return false;
      if (F.seatState() !== true) return false;
      var anim = F.seatFacing();
      // An unreadable facing is no evidence either way; the water read below decides. `sit_up` is NOT
      // "already facing the water": live 2026-12-07 the ladder's first ArrowUp re-sat a dry seat
      // `sit_up`, and the old early return here threw the episode away at that point - the second
      // direction and the named pause never happened (`face shore`, `face shore dry`, then cast
      // retries forever). Only the game's water/prompt answers may close an episode.
      if (!anim) { F.faceTries = 0; F.faceTried = []; return false; }
      // The game's own answers outrank the animation: water under the seat, or a CAST prompt already
      // up, means the chair is fine and standing the character up only loses it.
      if (seatWater() === true) return false;
      if (facePrompt() === true) return false;
      if (t - (F.lastFaceAt || 0) < 5000) return false;
      if ((F.faceTries || 0) >= FACE_MAX_TRIES) return false;
      var faceKey = faceDirection();
      if (!faceKey) return false;
      F.lastFaceAt = t;
      F.faceTries = (F.faceTries || 0) + 1;
      F.faceTried = (F.faceTried || []).concat(faceKey);
      F.faceHoldUntil = t + 2200;   // stand, sit and read the seat back before any blind cast
      travelHold(faceKey, 600);
      faceCancel();                 // clear the timers of an earlier attempt before arming this one
      faceSitTimer = setTimeout(function () {
        faceSitTimer = null;
        try {
          if (!F.running || F.paused) return;
          var seat = travelButton('Sit in a portable seat');
          if (seat) F.clickElement(seat);
        } catch (e) {}
      }, 800);
      faceVerifyTimer = setTimeout(function () {
        faceVerifyTimer = null;
        faceVerify();
      }, 1700);
      L('face shore', { from: anim, dir: faceKey, holdMs: 600, try: F.faceTries });
      return true;
    } catch (e) { return false; }
  };

  /** Close the game's message log when its own close button is on screen. Escape does not close it
   * (checked live 2026-11-29), and only the once-a-minute seat probe calls this - never while the
   * player is actually typing. */
  F.closeChat = function (t) {
    if (t - (F.lastChatClose || 0) < 5000) return false;
    try {
      if (typeof document === 'undefined') return false;
      var doc = /** @type {any} */ (document);
      var bs = doc.querySelectorAll('button[aria-label="Close message log"]');
      for (var i = 0; i < bs.length; i++) {
        var r = bs[i].getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && r.width <= 64) {
          F.lastChatClose = t;
          bs[i].click();
          L('close chat overlay', { w: Math.round(r.width) });
          return true;
        }
      }
    } catch (e) {}
    return false;
  };

  /** Try to dismiss an open player profile. Unverified live: if the game does not bind
   * Escape, this is a no-op and the session pause holds the clock instead. */
  function tryEscapeProfile(t) {
    if (t - (F.lastProfileCheck || 0) <= 2000) return;
    F.lastProfileCheck = t;
    if (!F.profileOpen()) return;
    if (t - (F.lastEscape || 0) <= 5000) return;
    F.lastEscape = t;
    try {
      var escInit = { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true, composed: true };
      document.dispatchEvent(new KeyboardEvent('keydown', escInit));
      document.dispatchEvent(new KeyboardEvent('keyup', escInit));
    } catch (e) {}
    L('escape profile', {});
  }

  function bubbleConfirmed(b, t) {
    if (!b || b.via === 'anywhere') return false;
    if (b.glyph === false) { detectorStats.prompt.refused++; detectorStats.prompt.glyphRefused++; }
    if (b.glyph === false) return false;   // fail closed: a blob carrying opaque tag text never taps
    var p = F.bubblePrev;
    var same = !!p && Math.abs(p.x - b.cx) <= BUBBLE_CONFIRM_PX &&
      Math.abs(p.y - b.cy) <= BUBBLE_CONFIRM_PX && (t - p.at) <= BUBBLE_CONFIRM_MS;
    F.bubblePrev = { x: b.cx, y: b.cy, at: t, n: same ? p.n + 1 : 1,
      taps: same ? (p.taps || 0) : 0,
      blockedUntil: same ? (p.blockedUntil || 0) : 0 };
    var q = F.bubblePrev;
    if (q.blockedUntil && t < q.blockedUntil) return false;
    if (q.n === 2) detectorStats.prompt.confirmed++;
    return q.n >= 2;
  }
  function noteBubbleTap(t) {
    var q = F.bubblePrev;
    if (!q) return;
    q.taps += 1;
    if (q.taps >= PLAYER_TAPS) { q.blockedUntil = t + PLAYER_BLOCK_MS; detectorStats.prompt.tagBlocked++; }
  }

  /** The game object behind the canvas, cached for the page. The fiber walk is too expensive to
   * repeat per findBubble() call; a destroyed game or a missing local player invalidates it. */
  function castGame() {
    if (F.castGameRef && !F.castGameRef.destroyed && F.castGameRef.localPlayer) return F.castGameRef;
    F.castGameRef = findGame();
    return F.castGameRef;
  }

  /** True when a readable game object exists. A page that has none (the login screen, a reload that
   * is still loading) cannot be "blind": there is nothing on it to read. */
  F.hasGame = function () {
    try { return !!castGame(); } catch (e) { return false; }
  };

  // The holds the re-seat may try, cheapest first. Up leads because the one calibrated shoreline
  // (Vivid Swamp) sits on a south bank and a character that stands and steps north takes `sit_up`,
  // the facing that recovered the prompt on 2026-12-05. The rest are only reached after a verified
  // miss, so a wrong quarter costs one step instead of a second identical walk up the map.
  var FACE_DIRS = ['ArrowUp', 'ArrowLeft', 'ArrowRight', 'ArrowDown'];
  // Two attempts an episode: the direction this seat is given, then one different direction.
  var FACE_MAX_TRIES = 2;

  /** The CAST prompt as the detector reads it right now: true/false, or null when the frame cannot
   * be read. The loop's absence gate is what usually brings the re-seat here; reading it directly
   * means a seat that already has its prompt is never stood up, whatever the animation says. */
  function facePrompt() {
    try {
      if (typeof F.findBubble !== 'function') return null;
      return F.findBubble() ? true : false;
    } catch (e) { return null; }
  }

  /** The key for this attempt. A live route's own face key is the only stored key allowed: that
   * route just walked onto this seat, so its direction is evidence, not a guess. With no route, take
   * the next direction this episode has not tried, which is what stops a repeated ArrowUp. */
  function faceDirection() {
    var live = (F.travelActive && F.travelActive()) ? travelSpot() : null;
    if (live && live.faceKey) return live.faceKey;
    var tried = F.faceTried || [];
    for (var i = 0; i < FACE_DIRS.length; i++) if (tried.indexOf(FACE_DIRS[i]) < 0) return FACE_DIRS[i];
    return null;
  }

  /** Read the seat back after the re-sit. Water or a prompt ends the episode; a dry seat with an
   * untried direction is left to the next gated tick, and a dry seat with none hands the chair to
   * the named `seat` pause instead of standing the character up again. */
  function faceVerify() {
    try {
      if (!F.running || F.paused) return;
      var water = seatWater();
      var prompt = facePrompt();
      var tried = F.faceTried || [];
      var dir = tried.length ? tried[tried.length - 1] : null;
      if (water === true || prompt === true) {
        F.faceTries = 0; F.faceTried = [];
        L('face shore ok', { dir: dir, water: water, prompt: prompt });
        return;
      }
      L('face shore dry', { dir: dir, water: water, prompt: prompt, tries: F.faceTries || 0 });
      if ((F.faceTries || 0) < FACE_MAX_TRIES && faceDirection()) return;
      F.needsSeat = true;
      L('needs a seat', { why: 're-seat exhausted', dir: dir, tries: F.faceTries || 0 });
    } catch (e) {}
  }

  /** The game's own answer for the ground under the local player: true/false when the raycast is
   * readable, null when it is not. The re-seat prefers it to the animation state. */
  function seatWater() {
    try {
      const game = castGame();
      const lp = game && game.localPlayer;
      if (!lp || typeof lp.isRaycastHittingWater !== 'function') return null;
      const w = lp.isRaycastHittingWater(50);
      return w === true ? true : w === false ? false : null;
    } catch (e) { return null; }
  }

  /**
   * The game's CAST prompt is a Pixi button (`pixi-ui-elements/cast_button_*`) on FishingManager's
   * own UI stage, not one of the canvas blobs the pixel probe was tuned on. Live 2026-12-05 the
   * button was visibly on screen (`castUI.container.visible === true`, bounds 501,378,114,63) while
   * `findBubble()` returned null; the world stage does not contain it. Reading the game's own UI
   * node is exact: it is shown only for the local player seated within the fishing reach, and
   * hidden while the minigame runs. The pixel path stays as the fallback.
   */
  function castPromptBubble() {
    try {
      const game = castGame();
      if (!game) return null;
      // Identity against the live object list is the validity check: a scene rebuild replaces the
      // manager, and the old object then drops out of gameObjects regardless of the scene name.
      let fm = F.fishingMgr;
      if (!fm || fm.destroyed || !fm.castUI || (game.gameObjects || []).indexOf(fm) < 0) {
        fm = (game.gameObjects || []).find((o) => o && o.name === 'FishingManager') || null;
        F.fishingMgr = fm;
      }
      const c = fm && fm.castUI && fm.castUI.container;
      if (!c || !c.visible) return null;
      let sp = /** @type {any} */ (null);
      const stack = [c];
      let n = 0;
      while (stack.length && n++ < 400) {
        const node = stack.pop();
        const tex = node.texture && (node.texture.label || (node.texture.textureCacheIds && node.texture.textureCacheIds[0]));
        if (/cast_button/i.test(String(tex || ''))) { sp = node; break; }
        const kids = node.children;
        if (kids) for (let i = 0; i < kids.length; i++) stack.push(kids[i]);
      }
      if (!sp) return null;
      let p = /** @type {any} */ (sp);
      while (p) { if (!p.visible) return null; if (p === c) break; p = p.parent; }
      if (p !== c) return null;
      const b = sp.getBounds && sp.getBounds();
      if (!b || !(b.width >= 8) || !(b.height >= 8)) return null;
      const canvas = uiCanvas || gameCanvas || (game.app && game.app.renderer && game.app.renderer.canvas);
      if (!canvas) return null;
      const r = canvas.getBoundingClientRect();
      if (!r || !(r.width > 0) || !(r.height > 0) || !(canvas.width > 0) || !(canvas.height > 0)) return null;
      const sx = r.width / canvas.width, sy = r.height / canvas.height;
      const x = r.left + b.x * sx, y = r.top + b.y * sy, w = b.width * sx, h = b.height * sy;
      if (w < 8 || h < 8 || x + w < 0 || y + h < 0 || x > r.right || y > r.bottom) return null;
      return { cx: x + w / 2, cy: y + h / 2, w: w, h: h, x: x, y: y, via: 'cast-ui', glyph: true, kind: 'cast' };
    } catch (e) { return null; }
  }

  F.findBubble = function () {
    const t = now();
    if (t - (F.bubbleScanAt || 0) < (F.geo ? 90 : 40)) return null;
    F.bubbleScanAt = t;
    perf.bubbleFinds++;
    // The cast prompt is an exact game UI node, not a canvas readback: checking it first lets a
    // hidden prompt fall through to the pixel path without paying for a snapshot it does not need.
    const cast = castPromptBubble();
    if (cast) { perf.bubbleCastHits++; return cast; }
    if (!snapshot()) { perf.bubbleMisses++; return null; }
    perf.bubbleSnapCalls++;
    if (bubbleGate()) {
      const b = bubbleInBox();
      if (b) { perf.bubbleBoxHits++; return b; }
    }
    // The measured band is cheaper than a whole-layer pass and catches the camera drift that the
    // fixed box misses. It reuses the snapshot findBubble just refreshed.
    const band = bubbleBandFirst();
    if (band) return band;
    // This surface missed. Ask the other canvas before concluding there is no prompt; a miss costs
    // one boxed readback and it is throttled, while a wrong surface costs the whole session.
    if (t - (F.altAt || 0) > 300) {
      F.altAt = t;
      const alt = probeOtherSurface();
      if (alt) { perf.bubbleAltHits++; return alt; }
    }
    const anywhere = bubbleAnywhere();
    if (anywhere) perf.bubbleAnywhereHits++; else perf.bubbleMisses++;
    return anywhere;
  };

  /*
   * Gift art corroboration. A gift prompt floats above the box; a player's name tag does not. The
   * band above the bubble is read at most twice per half second and handed to the classifier, so
   * a Christmas prop or a gift-costumed player cannot pass the palette test alone. The cache holds
   * a few spots: a crowded pier has more than one tag on screen, and a single entry thrashed.
   */
  /** @type {Array<{ key: string, at: number, art: any }>} */
  var giftArtCache = [];
  function giftArtSample(b) {
    var t = now();
    var key = Math.round(b.cx) + ',' + Math.round(b.cy) + ',' + Math.round(b.w) + ',' + Math.round(b.h);
    for (var c = 0; c < giftArtCache.length; c++) {
      if (giftArtCache[c].key === key && t - giftArtCache[c].at < 500) return giftArtCache[c].art;
    }
    if (typeof classifyBoxArt !== 'function') return null;
    // The live box sits over its OPEN! label, so look up first and fall back to the band below.
    // Two reads at most, cached 500 ms. Geometry is pure (AutoFishGift.giftArtBands).
    var bands = typeof giftArtBands === 'function' ? giftArtBands(b) : null;
    if (!bands) return null;
    // The bands only clamp at 0; a prompt near an edge asks for pixels past the frame and the read
    // fails, which looks identical to "no box". Clamp to the real UI canvas before reading.
    var cssSize = typeof uiCssSize === 'function' ? uiCssSize() : null;
    var cw = cssSize ? cssSize.w : (typeof uiCanvas !== 'undefined' && uiCanvas ? uiCanvas.width : 0);
    var ch = cssSize ? cssSize.h : (typeof uiCanvas !== 'undefined' && uiCanvas ? uiCanvas.height : 0);
    var aboveBand = typeof clampBand === 'function' ? clampBand(bands.above, cw, ch) : bands.above;
    var belowBand = typeof clampBand === 'function' ? clampBand(bands.below, cw, ch) : bands.below;
    var above = aboveBand ? readUI(aboveBand.x, aboveBand.y, aboveBand.w, aboveBand.h) : null;
    var artAbove = above ? classifyBoxArt(above.d, above.w, above.h) : null;
    var art = artAbove;
    if ((!artAbove || !artAbove.ok) && belowBand) {
      var below = readUI(belowBand.x, belowBand.y, belowBand.w, belowBand.h);
      art = (below ? classifyBoxArt(below.d, below.w, below.h) : null) || artAbove;
    }
    giftArtCache.push({ key: key, at: t, art: art });
    if (giftArtCache.length > 4) giftArtCache.shift();
    return art;
  }

  /**
   * Tag a sighting for the gift gate without changing the detector's geometry. `colored` is the
   * saturated-ink share: zero for a neutral name tag, non-zero for the gift's purple OPEN!.
   * `art` is the box palette under the prompt, when it could be read.
   * @param {any} b
   */
  function tagBubble(b) {
    if (!b) return b;
    notePromptSighting(b);
    if (typeof classifyGiftPrompt !== 'function') { b.kind = 'unknown'; return b; }
    var near = typeof isGiftShaped === 'function' ? isGiftShaped(b) : false;
    var kind = classifyGiftPrompt(b);
    b.kind = kind;
    // A gift-shaped prompt pays for one readback: the live OPEN! has soft ink, so the box art is
    // the proof, not just a veto. A name tag is decided by its own opaque ink and never reads.
    if (near && b.glyph !== false) {
      var ignored = kind === 'gift' && typeof F.giftIgnored === 'function' && F.giftIgnored(b, now());
      if (!ignored) {
        var art = giftArtSample(b);
        if (art) { b.art = art; kind = classifyGiftPrompt(b, art); b.kind = kind; }
        else {
          // The read was attempted and produced nothing. That is uncertainty, not evidence of a
          // cast: classify again with the flag so a soft-ink gift prompt can be probed briefly.
          b.artUnreadable = true;
          kind = classifyGiftPrompt(b); b.kind = kind;
        }
      }
    }
    return b;
  }
  const findBubbleRaw = F.findBubble;
  F.findBubble = function () {
    return tagBubble(findBubbleRaw.apply(this, arguments));
  };

  /**
   * The catch card: a parchment panel that blocks the next cast until it is tapped away.
   * It is drawn on the same UI layer, so it is found by colour and area - a cream fill over a
   * wide centre rect. The dial cannot trip this: it covers well under the 45% threshold.
   */
  function canvasDpr() {
    const f = uiFrame();
    if (f && f.w > 0 && f.cw > 0) {
      const s = f.cw / f.w;
      if (isFinite(s) && s > 0) return Math.max(0.5, Math.min(4, s));
    }
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio : 1;
    return isFinite(dpr) && dpr > 0 ? Math.max(0.5, Math.min(4, dpr)) : 1;
  }

  /**
   * The catch card is drawn centered on the play canvas regardless of window width or fullscreen
   * size (measured live at both 1086x952 -> (498,406) and 1668x1028 -> (800,446)). Sizing from
   * canvas center + DPR keeps box detection centered across compact windows, fullscreen, and HiDPI.
   */
  function cardBoxAt(cw, ch, dpr) {
    const W = Math.max(1, Math.round(cw || 1179 * dpr));
    const H = Math.max(1, Math.round(ch || 821 * dpr));
    const s = Math.max(0.85, Math.min(1.15, H / (950 * dpr)));
    const w = Math.min(W, Math.max(Math.round(240 * dpr), Math.round(360 * dpr * s)));
    const h = Math.min(H, Math.max(Math.round(280 * dpr), Math.round(436 * dpr * s)));
    const x = Math.max(0, Math.min(W - w, Math.round(W * 0.48 - w / 2)));
    const y = Math.max(0, Math.min(H - h, Math.round(H * 0.44 - h / 2)));
    return { x, y, w, h };
  }

  /** Device-space box: the trophy crop and lastCardRect must stay full resolution. */
  function cardBox(cw, ch) { return cardBoxAt(cw, ch, canvasDpr()); }

  /** CSS-space box: the card detector sees the same geometry at every dpr. */
  function detectorCardBox() {
    const c = uiCssSize();
    return cardBoxAt(c && c.w, c && c.h, 1);
  }

  /**
   * Cheap "might a card be up?" test on the shared snapshot: a card is a big parchment panel, so a
   * sparse cream count over its box answers without a readback, and the full-resolution card read
   * only happens when this says yes. A tinted card can slip past it, which is why the shape scan
   * below still runs on every card tick.
   */
  function cardGate() {
    const box = detectorCardBox();
    const x0 = Math.max(0, Math.floor(box.x / SDOWN));
    const y0 = Math.max(0, Math.floor(box.y / SDOWN));
    const x1 = Math.min(sw, Math.ceil((box.x + box.w) / SDOWN));
    const y1 = Math.min(sh, Math.ceil((box.y + box.h) / SDOWN));
    let hit = 0, n = 0;
    for (let y = y0; y < y1; y += 2) {
      for (let x = x0, i = (y * sw + x0) * 4; x < x1; x += 2, i += 8) {
        n++;
        if (sdata[i + 3] > 60 && sdata[i] > 195 && sdata[i + 1] > 175 && sdata[i + 2] > 105 && sdata[i + 2] < 252) hit++;
      }
    }
    return n > 0 && hit / n >= 0.08;
  }

  function creamFraction(r) {
    const d = r.d, w = r.w, h = r.h;
    let hit = 0, n = 0;
    for (let y = 6; y < h - 6; y += 8) {
      for (let x = 6; x < w - 6; x += 8) {
        n++;
        const i = (y * w + x) * 4;
        if (d[i + 3] > 60 && d[i] > 225 && d[i + 1] > 200 && d[i + 2] > 130 && d[i + 2] < 238) hit++;
      }
    }
    return n ? hit / n : 0;
  }

  function cardInBox() {
    const box = detectorCardBox();
    const r = readUI(box.x, box.y, box.w, box.h);
    if (!r) return null;
    const frac = creamFraction(r);
    F.cardFrac = +frac.toFixed(2);    // the latch's evidence: how much parchment the box actually held
    if (frac < 0.2) return null;      // paper is 249,238,208 and covers ~28% once art and frame are excluded
    return {
      x: box.x, y: box.y, w: box.w, h: box.h,
      cx: Math.round(r.x + r.w / 2), cy: Math.round(r.y + r.h / 2),
      frac: +frac.toFixed(2), via: 'box',
      capture: cardBox(uiCanvas && uiCanvas.width, uiCanvas && uiCanvas.height),
    };
  }

  /**
   * A rare catch tints the card frame by rarity (epic is pink), so "is it cream?" is out on exactly
   * the catches worth recording. Every card, though, is a big solid opaque panel. The first shape
   * pass took the largest connected opaque blob and trusted its bounding box; an event card broke it
   * - its illustration spills far past the frame, so the blob measured 700x576 at 46% fill, was
   * rejected, and the bot sat in front of a card it could not see. Instead: find a solid seed the
   * size of the smallest card, grow it while it stays solid (spilt artwork cannot fill the grown
   * rectangle), and tap the seed's centre, which is inside the frame by construction. Bounded by the
   * largest card and by a share of the layer, so an opaque layer is not mistaken for a card, and a
   * card always prints text, so require ink.
   */
  const CARD_MIN_W = 180, CARD_MIN_H = 250, CARD_MAX_W = 760, CARD_MAX_H = 820;
  let shapeAt = 0;
  /** @type {Int32Array | null} */
  let cardI = null;                 // the integral image is reused: this runs up to 2.5x/s
  function cardByShape() {
    const t = now();
    if (t - shapeAt < 400) return null;
    shapeAt = t;
    if (!snapshot()) return null;              // shared quarter read, no second copy of the layer
    const stride = sw + 1;
    const need = stride * (sh + 1);
    // Row 0 and column 0 are never written by the pass below, so a reused buffer keeps its zeros.
    if (!cardI || cardI.length !== need) cardI = new Int32Array(need);
    /** @type {Int32Array} */
    const I = cardI;
    for (let y = 0; y < sh; y++) {
      let row = 0;
      for (let x = 0; x < sw; x++) {
        if (sdata[(y * sw + x) * 4 + 3] > 250) row++;
        I[(y + 1) * stride + x + 1] = I[y * stride + x + 1] + row;
      }
    }
    const sum = (x0, y0, x1, y1) => I[y1 * stride + x1] - I[y0 * stride + x1] - I[y1 * stride + x0] + I[y0 * stride + x0];
    const minW = CARD_MIN_W, minH = CARD_MIN_H;
    const maxW = CARD_MAX_W, maxH = CARD_MAX_H;
    const CW = Math.ceil(minW / SDOWN), CH = Math.ceil(minH / SDOWN);
    if (sw < CW || sh < CH) return null;
    /** @type {{ x: number, y: number, n: number } | null} */
    let seed = null;
    for (let y = 0; y + CH <= sh; y++) {
      for (let x = 0; x + CW <= sw; x++) {
        const n = sum(x, y, x + CW, y + CH);
        if (!seed || n > seed.n) seed = { x, y, n };
      }
    }
    if (!seed || seed.n / (CW * CH) < 0.94) return null;   // nothing card-sized and solid here
    if (I[sh * stride + sw] / (sw * sh) > 0.6) return null; // an opaque layer is the world, not a card
    const solid = (x0, y0, x1, y1) => sum(x0, y0, x1, y1) / ((x1 - x0) * (y1 - y0)) >= 0.88;
    let x0 = seed.x, y0 = seed.y, x1 = x0 + CW, y1 = y0 + CH;
    const MAXW = Math.floor(maxW / SDOWN), MAXH = Math.floor(maxH / SDOWN);
    let grew = true;
    for (let guard = 0; grew && guard < 4000; guard++) {
      grew = false;
      if (x1 < sw && x1 - x0 < MAXW && solid(x0, y0, x1 + 1, y1)) { x1++; grew = true; }
      if (x0 > 0 && x1 - x0 < MAXW && solid(x0 - 1, y0, x1, y1)) { x0--; grew = true; }
      if (y1 < sh && y1 - y0 < MAXH && solid(x0, y0, x1, y1 + 1)) { y1++; grew = true; }
      if (y0 > 0 && y1 - y0 < MAXH && solid(x0, y0 - 1, x1, y1)) { y0--; grew = true; }
    }
    const W = (x1 - x0) * SDOWN, H = (y1 - y0) * SDOWN;
    if (W < minW || W > maxW || H < minH || H > maxH) return null;
    const css = uiCssSize();
    if (!css || W * H > css.w * css.h * 0.7) return null;    // the layer itself is opaque, not a card
    const r = readUI(x0 * SDOWN, y0 * SDOWN, W, H);
    if (!r) return null;
    const ink = inkMix(r);
    const shape = cardShapeOk({ w: W, h: H, ink: ink.dark }, { minW: 250, maxInk: 0.46 });
    F.shapeWhy = shape.card ? null : shape.why;                        // the latch's evidence
    if (!shape.card) {                                                 // reel UI, not a card
      L('shape rejected', { why: shape.why, w: W, h: H, ink: +ink.dark.toFixed(3) });
      return null;
    }
    const fill = sum(x0, y0, x1, y1) / ((x1 - x0) * (y1 - y0));
    const cand = {
      x: x0 * SDOWN,
      y: y0 * SDOWN,
      cx: Math.round(seed.x * SDOWN + (CW * SDOWN) / 2),
      cy: Math.round(seed.y * SDOWN + (CH * SDOWN) / 2),
      w: W, h: H, frac: +fill.toFixed(2), via: 'shape',
      capture: {
        x: Math.round(x0 * SDOWN * css.sx), y: Math.round(y0 * SDOWN * css.sy),
        w: Math.round(W * css.sx), h: Math.round(H * css.sy),
      },
    };
    L('card by shape', { cx: cand.cx, cy: cand.cy, w: cand.w, h: cand.h, fill: cand.frac, ink: +ink.dark.toFixed(3) });
    return cand;
  }

  /**
   * A catch card waits for a tap, so finding it 38 times a second buys nothing: the idle branch of
   * step() asks every frame, and each ask re-reads a 365x405 box plus (every 400 ms) the whole
   * downscaled surface. That measured 157 ms of every second at 4.1 ms a call. 10 Hz is ten
   * chances before the cast prompt could matter.
   *
   * Both detectors now read the one shared snapshot: the box read is spent only when the snapshot
   * sees parchment, and the shape scan costs no readback at all until it has grown a candidate.
   */
  F.findCatch = function () {
    const t = now();
    if (t - (F.cardCheckAt || 0) < (F.opts.cardCheckMs || 100)) return null;
    F.cardCheckAt = t;
    F.cardLookAt = t;                       // the latch's evidence: how long ago a card was looked for
    detectorStats.card.checks++;
    if (!snapshot()) return null;
    if (cardGate()) {
      detectorStats.card.gateHits++;
      const c = cardInBox();
      if (c) { detectorStats.card.boxHits++; return c; }
    }
    const shape = cardByShape();
    if (shape) detectorStats.card.shapeHits++;
    return shape;
  };

  /**
   * Authoritative text backstop: if a catch card drew full species/price text into hookText() while
   * visual card detection missed (e.g. heavy illustration or odd viewport), synthesize the centered
   * card rect after a 250 ms visual grace so the catch is still logged, trophy-captured, and tapped.
   */
  function fallbackCatchCard(t) {
    const rec = F.parseCatch ? F.parseCatch() : null;
    if (!rec) { F.textCardAt = 0; return null; }
    if (!F.textCardAt) F.textCardAt = t;
    if (t - F.textCardAt < 250) return null;
    const ref = uiCanvas || gameCanvas;
    const box = detectorCardBox();
    F.stats.cardTextFallbacks = (F.stats.cardTextFallbacks || 0) + 1;
    detectorStats.card.textFallbacks++;
    const card = {
      x: box.x, y: box.y, w: box.w, h: box.h,
      cx: Math.round(box.x + box.w / 2),
      cy: Math.round(box.y + box.h / 2),
      frac: 1,
      via: 'text',
      capture: ref ? cardBox(ref.width, ref.height) : null,
    };
    L('catch card by text', { species: rec.species, rarity: rec.rarity || null, cx: card.cx, cy: card.cy, w: card.w, h: card.h });
    return card;
  }
  /**
   * Text capture. The card is canvas-drawn: no DOM node, no scene text, no local save. But every
   * string is drawn through CanvasRenderingContext2D.fillText (Pixi bakes Text nodes that way),
   * so patching fillText yields the exact words: species | weight | quality | value, with a
   * rarity line only on non-common fish. The patch installs once and its buffer survives
   * re-injection, so re-running the module never re-records old strings.
   */
  function hookText() {
    if (!window.__txtBuf) window.__txtBuf = [];
    if (window.__txtHook) return window.__txtBuf;
    window.__txtHook = true;
    const buf = window.__txtBuf;
    const patch = (proto) => {
      if (!proto || !proto.fillText) return;
      const orig = proto.fillText;
      proto.fillText = function (text, x, y) {
        try {
          buf.push({ t: now(), s: String(text).slice(0, 60) });
          if (buf.length > 600) buf.shift();
        } catch (e) {}
        return orig.apply(this, arguments);
      };
    };
    patch(window.CanvasRenderingContext2D && CanvasRenderingContext2D.prototype);
    patch(window.OffscreenCanvasRenderingContext2D && OffscreenCanvasRenderingContext2D.prototype);
    return buf;
  }

  /* textSince and parseCard live in src/vision.js (AutoFishVision). */

  F.parseCatch = function () {
    const out = parseCard(textSince(hookText(), F.txtAt || 0), normTier, function (name) {
      return speciesInfo(name).known;
    });
    F.parseWhy = out.why;
    if (out.rec) {
      // A readable card clears the streak; the total stays as evidence for the run.
      detectorStats.card.parseFailStreak = 0;
    } else if (out.why && out.why !== 'empty') {
      detectorStats.card.parseFails++;
      detectorStats.card.parseFailStreak++;
      detectorStats.card.lastParseWhy = out.why;
    }
    return out.rec || null;
  };

  /**
   * Catch log. One row per fish, POSTed to the local logger which appends it to catches.csv.
   * Species, rarity, weight and value are read from the card's own text, never inferred.
   */
  function isTrophyCatch(row) {
    return !!(row && (row.rarity === 'Epic' || row.rarity === 'Legendary' || row.rarity === 'Secret' ||
      row.rarity === 'Halloween' || row.rarity === 'Christmas' || row.shiny || row.golden));
  }

  /**
   * Read an arbitrary canvas region (used for trophy card capture on gameCanvas when uiCanvas
   * only holds a white silhouette/mask). Runs at most once per trophy catch.
   */
  function readCanvasPixels(c, x, y, w, h) {
    if (!c || !c.width || !c.height) return null;
    if (c === uiCanvas) return readUIDevice(x, y, w, h);
    x = Math.max(0, Math.round(x)); y = Math.max(0, Math.round(y));
    w = Math.min(c.width - x, Math.round(w));
    h = Math.min(c.height - y, Math.round(h));
    if (w <= 0 || h <= 0) return null;
    try {
      const app = window.__PIXI_DEVTOOLS__ && window.__PIXI_DEVTOOLS__.app;
      let g = app && app.renderer && app.renderer.gl;
      if (!g || g.canvas !== c) {
        try { g = c.getContext('webgl2'); } catch (e) { g = null; }
        if (!g) { try { g = c.getContext('webgl'); } catch (e) { g = null; } }
      }
      if (g && g.canvas === c && typeof g.readPixels === 'function' && !(g.isContextLost && g.isContextLost())) {
        const bw = g.drawingBufferWidth, bh = g.drawingBufferHeight;
        if (x + w <= bw && y + h <= bh) {
          const buf = new Uint8Array(w * h * 4);
          const row = new Uint8Array(w * 4);
          let prev = null, ok = false;
          try {
            prev = g.getParameter(g.FRAMEBUFFER_BINDING);
            if (prev) g.bindFramebuffer(g.FRAMEBUFFER, null);
            g.pixelStorei(g.PACK_ALIGNMENT, 1);
            g.readPixels(x, glRowY(bh, y, h), w, h, g.RGBA, g.UNSIGNED_BYTE, buf);
            ok = g.getError() === g.NO_ERROR;
          } catch (e) { ok = false; }
          finally { if (prev) { try { g.bindFramebuffer(g.FRAMEBUFFER, prev); } catch (e) {} } }
          if (ok) {
            flipRows(buf, w, h, row);
            return { d: buf, w, h, x, y };
          }
        }
      }
      const scratch = document.createElement('canvas');
      scratch.width = w; scratch.height = h;
      const sctx = scratch.getContext('2d', { willReadFrequently: true });
      if (!sctx) return null;
      sctx.drawImage(c, x, y, w, h, 0, 0, w, h);
      return { d: sctx.getImageData(0, 0, w, h).data, w, h, x, y };
    } catch (e) { return null; }
  }

  /** Pick the UI canvas once it holds settled card pixels; never fall back to gameCanvas when uiCanvas exists. */
  function pickSettledCardSurface(box, settle) {
    const inner = innerCardBox(box, 0.6);
    if (!inner) return null;
    if (uiCanvas) {
      const uiRaw = readUIDevice(inner.x, inner.y, inner.w, inner.h);
      return isCardSettled(uiRaw, settle) ? uiCanvas : null;
    }
    const gameRaw = gameCanvas ? readCanvasPixels(gameCanvas, inner.x, inner.y, inner.w, inner.h) : null;
    return isCardSettled(gameRaw, settle) ? gameCanvas : null;
  }

  /**
   * Capture the visible catch card from uiCanvas, strip connected outer semi-transparent scrim
   * to full transparency, verify the stripped card core is settled (never white flash or mid-flip),
   * and encode as lossless PNG.
   *
   * With `allowFallback` a frame that misses the settle gates but is still a plausible card
   * (isCardFramePlausible) goes through the same crop/scrub/encode path and is stored flagged as
   * `meta.fallback`, so a slow or art-dominant card is not lost. The stored PNG is padded to the
   * canonical 4:5 frame (fitCardAspect) so every record renders on one stage.
   */
  function captureCardBlob(card, targetCanvas, cb, opts) {
    const o = opts || {};
    const c = targetCanvas || uiCanvas;
    if (!c || typeof document === 'undefined' || !card) return cb(null, 'no-canvas-or-card');
    const base = (o.box && o.box.w && o.box.h) ? o.box : (F.lastCardRect || cardBox(c.width, c.height));
    const settle = o.settle || null;
    const gateFrac = o.gateFrac != null ? o.gateFrac : 0.6;
    const allowFallback = !!o.allowFallback;
    const inner = innerCardBox(base, gateFrac);
    const innerRaw = inner ? readCanvasPixels(c, inner.x, inner.y, inner.w, inner.h) : null;
    const innerMetrics = innerRaw ? cardInkMetrics(innerRaw) : null;
    const settled = !!innerMetrics && isCardSettled(innerRaw, settle);
    if (!settled && !(allowFallback && isCardFramePlausible(innerMetrics))) return cb(null, 'inner-not-settled');
    const fallback = !settled;
    // Large legendary/secret art can reach beyond the default 30% side / 36% top headroom.
    // Grow the read once or twice until no opaque content reaches its source edge; transparent
    // scrim padding must not count. If the canvas itself is the limit, report the last frame clipped.
    const growth = [0, 0.20, 0.40, 0.65];
    /** @type {{ clean: any, r: any, box: any, extra: number, clipped: boolean } | null} */
    let chosen = null;
    let lastBox = '';
    for (let i = 0; i < growth.length; i++) {
      const box = padCardBox(base, c.width, c.height, growth[i]) || base;
      const key = box.x + ',' + box.y + ',' + box.w + ',' + box.h;
      if (key === lastBox) break;
      lastBox = key;
      const r = readCanvasPixels(c, box.x, box.y, box.w, box.h);
      if (!r || !r.d || !r.w || !r.h) continue;
      const clean = stripCardScrim(r, { pad: 8 });
      if (!clean || !clean.d || !clean.w || !clean.h) continue;
      const clipped = captureCropTouchesEdge(clean, r.w, r.h);
      chosen = { clean: clean, r: r, box: box, extra: growth[i], clipped: clipped };
      if (!clipped) break;
      if (box.x <= 0 && box.y <= 0 && box.x + box.w >= c.width && box.y + box.h >= c.height) break;
    }
    if (!chosen) return cb(null, 'scrim-strip');
    const cleaned = stripCardSpecks(chosen.clean, { pad: 8, minFrac: 0.01 });
    if (!cleaned || !cleaned.d || !cleaned.w || !cleaned.h) return cb(null, 'speck-strip');
    const cleanInner = innerCardBox({ x: 0, y: 0, w: cleaned.w, h: cleaned.h }, 0.6);
    if (!cleanInner) return cb(null, 'no-inner-box');
    const cleanCore = new Uint8ClampedArray(cleanInner.w * cleanInner.h * 4);
    for (let y = 0; y < cleanInner.h; y++) {
      const srcStart = ((cleanInner.y + y) * cleaned.w + cleanInner.x) * 4;
      cleanCore.set(cleaned.d.subarray(srcStart, srcStart + cleanInner.w * 4), y * cleanInner.w * 4);
    }
    const core = { d: cleanCore, w: cleanInner.w, h: cleanInner.h };
    if (fallback ? !isCardFramePlausible(core) : !isCardSettled(core, settle)) return cb(null, 'post-strip-not-settled');
    try {
      const src = document.createElement('canvas');
      src.width = cleaned.w; src.height = cleaned.h;
      const sctx = src.getContext('2d');
      if (!sctx) return cb(null, 'no-2d-context');
      const img = sctx.createImageData(cleaned.w, cleaned.h);
      img.data.set(cleaned.d.subarray(0, cleaned.w * cleaned.h * 4));
      sctx.putImageData(img, 0, 0);
      const maxW = 480;
      const scale = cleaned.w > maxW ? maxW / cleaned.w : 1;
      const dw = Math.max(1, Math.round(cleaned.w * scale));
      const dh = Math.max(1, Math.round(cleaned.h * scale));
      // One canonical frame: pad with transparency instead of cropping or stretching the art, so
      // a legacy record and a new one occupy the same stage box.
      const frame = fitCardAspect(dw, dh) || { w: dw, h: dh, x: 0, y: 0 };
      const out = document.createElement('canvas');
      out.width = frame.w; out.height = frame.h;
      const octx = out.getContext('2d');
      if (!octx) return cb(null, 'no-output-context');
      octx.drawImage(src, frame.x, frame.y, dw, dh);
      if (out.toBlob) {
        out.toBlob((blob) => cb(
          blob && blob.size ? blob : null,
          blob && blob.size ? null : 'empty-png',
          {
            source: base, box: chosen.box, crop: chosen.clean.crop,
            output: { w: cleaned.w, h: cleaned.h }, extra: chosen.extra, clipped: chosen.clipped,
            encoded: { w: frame.w, h: frame.h, x: frame.x, y: frame.y },
            fallback: fallback ? 'inner-not-settled' : null,
            settled: !fallback,
            scrubbed: true,
            scrimPixels: (chosen.clean.stats && chosen.clean.stats.scrimPixels) || 0,
            edgeSpecks: (cleaned.stats && cleaned.stats.edgeSpecks) || 0,
            removed: (cleaned.stats && cleaned.stats.removed) || 0
          }
        ), 'image/png');
      } else {
        cb(null, 'encode-unavailable');
      }
    } catch (e) { cb(null, 'encode-exception'); }
  }

  /** Dark Secret/event cards can be almost entirely ink and still be fully settled. */
  function isDarkCaptureRarity(rarity) {
    return rarity === 'Secret' || rarity === 'Halloween' || rarity === 'Christmas';
  }

  /**
   * One retry only, for every rarity: a gate miss is usually a card still finishing its reveal
   * (a dark event card, or any art-dominant card that crowds the colour window). The retry grows
   * the gate sample and allows the flagged fallback, so even a second miss keeps the card.
   */
  function shouldRetryCapture(reason, attempt) {
    return reason === 'inner-not-settled' && attempt < 1;
  }

  /** Only the cream gate is relaxed; the white-flash, dark and opaque gates stay as they were. */
  function captureSettleOpts(rarity) {
    return isDarkCaptureRarity(rarity) ? { minCream: 0.02 } : undefined;
  }

  F.recordCatch = function (card) {
    const rec = F.parseCatch();
    if (!rec) return 'pending';
    const info = describeCatch(rec);
    // A parsed card is already a landed catch. Cue the panel now, before the card-reveal settle
    // wait below can hold the sound for up to 2.5 s. Keep the cue once per pending attempt: this
    // function runs every frame until the card is settled and must not retrigger the chime.
    if (F.pendingWin && !F.pendingWin.catchCueSent && typeof F.onCatchCue === 'function') {
      try {
        F.onCatchCue({ species: rec.species, rarity: info.rarity, shiny: info.shiny, golden: info.golden });
        F.pendingWin.catchCueSent = true;
      } catch (e) {}
    }
    const settleOpts = captureSettleOpts(info.rarity);
    /** @type {HTMLCanvasElement | null} */
    let cardSurface = null;
    /** @type {{ x: number, y: number, w: number, h: number } | null} */
    let trophyBox = null;
    if (isTrophyCatch({ rarity: info.rarity, shiny: info.shiny, golden: info.golden })) {
      const settleMs = F.opts && F.opts.trophySettleMs != null ? F.opts.trophySettleMs : 2500;
      const animMs = F.opts && F.opts.trophyAnimMs != null ? F.opts.trophyAnimMs : 450;
      const ref = uiCanvas || gameCanvas;
      trophyBox = F.lastCardRect || (ref ? cardBox(ref.width, ref.height) : null);
      const at = now();
      if (!F.trophyWaitAt) F.trophyWaitAt = at;
      cardSurface = pickSettledCardSurface(trophyBox, settleOpts);
      if (cardSurface) {
        if (!F.trophySettledAt) F.trophySettledAt = at;
        if (animMs > 0 && at - F.trophySettledAt < animMs && at - F.trophyWaitAt < settleMs) {
          return 'trophy-wait';
        }
      } else {
        F.trophySettledAt = 0;
        if (at - F.trophyWaitAt < settleMs) return 'trophy-wait';
        // Name the actual gate that failed; the old line only said "timeout", which cannot tell a
        // dark Secret card (low cream) from a white flash or a mid-flip frame.
        const inner = innerCardBox(trophyBox, 0.6);
        const raw = ref && inner ? readCanvasPixels(ref, inner.x, inner.y, inner.w, inner.h) : null;
        L('trophy settle timeout', {
          species: rec.species, rarity: info.rarity, elapsedMs: Math.round(at - F.trophyWaitAt),
          ink: raw ? cardInkMetrics(raw) : null,
        });
      }
    }
    F.trophyWaitAt = 0;
    F.trophySettledAt = 0;
    clearResultMissing('catch card');
    F.txtAt = now();
    // A parsed catch proves the character was seated and fishing, whatever the watchdog last
    // concluded. Without this, a long attempt or a slow card leaves the flag set and the session
    // pauses on seat until a prompt (or the seat probe) clears it.
    F.needsSeat = false;                                    // a parsed catch: the character is seated
    // The card prints a rarity word only for non-common fish. Fill the blank from the catalogue
    // and carry the source, never a pixel guess.
    if (!rec.rarity) rec.rarity = info.rarity;
    const row = Object.assign({ t: Date.now(), frac: card && card.frac }, rec);
    row.rarity = info.rarity;
    row.raritySource = info.derived ? 'catalogue' : 'card';
    row.shiny = info.shiny;
    row.golden = info.golden;
    row.profile = logProfile;
    // The panel already chimed from onCatchCue; do not replay the motif at the end of the settle
    // wait. If no early cue was available, onCatch keeps its fallback chime.
    row.catchCued = !!(F.pendingWin && F.pendingWin.catchCueSent);
    F.catches.push(row);
    // A sequence, not the ring's length: the session's no-catch clock (panel -> session.js) only
    // advances on a strictly larger fact, so a 400-row display ring froze it after 400 fish.
    F.stats.catchSeq = (F.stats.catchSeq || 0) + 1;
    if (F.catches.length > 400) F.catches.shift();
    L('catch logged', { species: row.species, rarity: row.rarity, derived: info.derived, shiny: info.shiny, quality: row.quality, weight: row.weight, value: row.value });
    // Local ledger: the only history the server-free install keeps. Never allowed to throw.
    try {
      const book = addToLog(loadLedger(), info, Date.now());
      trimLog(book, 60);
      if (!saveLedger(book)) L('ledger not saved (storage blocked or full)');
    } catch (e) { L('ledger failed', { err: String((e && e.message) || e) }); }
    // Parsed catch text is the only oracle in this system: it closes the fish attempt that earned it.
    if (F.pendingWin) {
      const pr = F.pendingWin;
      pr.cardMs = pr.closedAt != null ? Math.round(now() - pr.closedAt) : null;
      pr.landed = true;
      clearPendingWin();
    }
    if (F.attempt) {
      F.attempt.species = row.species;
      F.attempt.rarity = row.rarity;
      resolveAttempt('caught', now(), null);
    }
    if (F.logUrl) {
      try {
        fetch(F.logUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(row) }).catch(function () {});
      } catch (e) {}
    }
    if (typeof F.onCatch === 'function') { try { F.onCatch(row); } catch (e) {} }
    if (isTrophyCatch(row) && typeof F.onTrophy === 'function') {
      const finish = (blob, reason, meta) => {
        const why = blob ? null : (reason || 'no-png');
        if (!blob) L('trophy capture failed', { species: row.species, rarity: row.rarity, reason: why });
        else if (meta && meta.clipped) L('trophy capture edge-clipped', {
          species: row.species, rarity: row.rarity, extra: meta.extra, source: meta.source,
          box: meta.box, crop: meta.crop, output: meta.output
        });
        try { F.onTrophy(row, blob, why, meta); } catch (e) {}
      };
      /** @param {number} attempt */
      const runCapture = (attempt) => {
        try {
          captureCardBlob(card, cardSurface, (blob, reason, meta) => {
            // Any card can still be finishing its reveal at the settle deadline. One short retry on
            // the same card box, with a larger gate sample; the retry also accepts a flagged late
            // fallback, so a second gate miss still leaves a PNG.
            if (!blob && shouldRetryCapture(reason, attempt)) {
              setTimeout(() => {
                try { runCapture(attempt + 1); } catch (e) { finish(null, 'capture-threw', null); }
              }, 180);
              return;
            }
            finish(blob, reason, meta);
          }, {
            settle: settleOpts, box: trophyBox,
            allowFallback: attempt > 0, gateFrac: attempt > 0 ? 0.78 : 0.6
          });
        } catch (e) {
          L('trophy capture failed', { species: row.species, rarity: row.rarity, reason: 'capture-threw', err: String((e && e.message) || e) });
          finish(null, 'capture-threw', null);
        }
      };
      runCapture(0);
    }
    return 'logged';
  };


  /* --------------------------------------------------------- rim mask ---- */
  /**
   * The dial search tests ~99,000 rim samples per attempt (225 centres x 22 radii x 20 angles).
   * Measured live 2026-10-28: 83 ms per call, 8 calls a second - two thirds of the main thread, and
   * the reason the page fell to 16-32 fps whenever no dial was on screen. Three costs, all
   * removable without touching the geometry: Math.cos/sin per sample (measured 14 ms), a 4-element
   * array per sample (10 ms), and re-testing the same pixels for every candidate circle. So the
   * direction tables are built once, the predicates read the buffer by index, and one pass marks
   * every rim pixel for the search to count.
   */
  const RIM_C20 = new Float64Array(20), RIM_S20 = new Float64Array(20);
  for (let k = 0; k < 20; k++) { const a = k * Math.PI / 10; RIM_C20[k] = Math.cos(a); RIM_S20[k] = Math.sin(a); }
  const RIM_C40 = new Float64Array(40), RIM_S40 = new Float64Array(40);
  for (let k = 0; k < 40; k++) { const a = k * Math.PI / 20; RIM_C40[k] = Math.cos(a); RIM_S40[k] = Math.sin(a); }
  const DIAL_N = 72, DIAL_C = new Float64Array(DIAL_N), DIAL_S = new Float64Array(DIAL_N);
  for (let k = 0; k < DIAL_N; k++) { const a = k * 2 * Math.PI / DIAL_N; DIAL_C[k] = Math.cos(a); DIAL_S[k] = Math.sin(a); }
  const PIN_F = [], PIN_C = [], PIN_S = [];
  for (let f = 0.58; f <= 0.881; f += 0.075) {
    for (let deg = -9; deg <= 9.1; deg += 4.5) {
      const a = deg * Math.PI / 180;
      PIN_F.push(f); PIN_C.push(Math.cos(a)); PIN_S.push(Math.sin(a));
    }
  }
  const PIN_N = PIN_F.length;
  // Candidate offsets for the whole-surface recovery. The blob is an ARC, so its bbox centre can
  // sit anywhere from the dial centre out to ~0.9R from it (an 85-degree sector's bbox centre is
  // much closer than 0.7R) - sweeping every ring is what makes the guess independent of where the
  // wedge happens to be. Each ring is sampled every ~6 px of arc, so the nearest candidate is at
  // most 3 px from the true centre at any distance. Built once, like the rim tables.
  // A 3× dial can put the bbox centre far from the widget centre, so the recovery checks rings
  // out to 160 px; the normal 1× case still starts at 0 and costs the same early candidates.
  const ANNULUS = [];
  for (let dist = 0; dist <= 160; dist += 4) {
    const n = dist === 0 ? 1 : Math.max(12, Math.ceil(2 * Math.PI * dist / 6));
    for (let k = 0; k < n; k++) {
      const rad = (k / n) * Math.PI * 2;
      ANNULUS.push({ dx: dist * Math.cos(rad), dy: dist * Math.sin(rad) });
    }
  }

  /** RIM() read off the buffer: the same predicate, without allocating a pixel array. */
  function isRim(d, i) {
    if (d[i + 3] <= 60) return false;
    const r0 = d[i], g0 = d[i + 1], b0 = d[i + 2];
    const mx = r0 > g0 ? (r0 > b0 ? r0 : b0) : (g0 > b0 ? g0 : b0);
    const mn = r0 < g0 ? (r0 < b0 ? r0 : b0) : (g0 < b0 ? g0 : b0);
    if (mx - mn > 22) return false;
    const lu = 0.299 * r0 + 0.587 * g0 + 0.114 * b0;
    return lu >= 158 && lu <= 246;
  }
  /** GRN() by index: nearest-tone match, wedge has to win by the same margin. */
  function isGreen(d, i) {
    if (d[i + 3] <= 60) return false;
    const r0 = d[i], g0 = d[i + 1], b0 = d[i + 2];
    const wr = r0 - 182, wg = g0 - 188, wb = b0 - 132;
    const w = wr * wr + wg * wg + wb * wb;
    if (w >= 1100) return false;
    const br = r0 - 142, bg = g0 - 138, bb = b0 - 111;
    return w * 1.8 < br * br + bg * bg + bb * bb;
  }
  /** PIN() by index. */
  function isPin(d, i) {
    if (d[i + 3] <= 60) return false;
    const r0 = d[i], g0 = d[i + 1], b0 = d[i + 2];
    return r0 > 185 && g0 > 85 && g0 < 165 && b0 < 135 && r0 - g0 > 55;
  }
  /**
   * One pass per read: 1 where a rim pixel sits, indexed y * w + x.
   *
   * The buffer is reused. A fresh 420x420 Uint8Array per recovery blob measured 2.04 MB/s of
   * allocation on its own - the same large-object pressure that made the whole page hitch.
   * Only one mask is live at a time (every caller finishes with it before the next read).
   */
  /** @type {Uint8Array | null} */
  let rimMaskBuf = null;
  function rimMask(r) {
    const d = r.d, n = r.w * r.h;
    if (!rimMaskBuf || rimMaskBuf.length < n) rimMaskBuf = new Uint8Array(n);
    /** @type {Uint8Array} */
    const m = rimMaskBuf;
    m.fill(0, 0, n);
    for (let p = 0, i = 0; p < n; p++, i += 4) if (isRim(d, i)) m[p] = 1;
    return m;
  }
  /** How many of `steps` rim directions around (cx, cy, R) land on a rim pixel. */
  function rimHits(m, r, cx, cy, R, cos, sin, steps) {
    const w = r.w, h = r.h, ox = r.x, oy = r.y;
    let hit = 0;
    for (let k = 0; k < steps; k++) {
      const x = Math.round(cx + R * cos[k]) - ox, y = Math.round(cy + R * sin[k]) - oy;
      if (x >= 0 && y >= 0 && x < w && y < h && m[y * w + x]) hit++;
    }
    return hit;
  }

  /* ------------------------------------------------------------ dial ----- */
  /**
   * Find the dial near a hint: grey annulus + two-tone interior, else null.
   *
   * The widget sits in ONE place for a whole session, so a circle that locked before is tried first.
   * That matters because the hint can be wrong: false bubble detections (name tags, chat, the reel
   * panel) moved it 100 px off the real dial on 2026-10-29, and a +/-22 px search around a wrong
   * hint can never reach the dial. A hit costs one read and no mask; a miss falls through to the
   * search below with the same cost as before.
   */
  /**
   * Refine the best coarse circle and prove it is the dial. Shared by the hinted search and the
   * whole-surface recovery, so their validation can never diverge.
   */
  function finishLock(r, mask, best) {
    let bestR = best.R, bestN = -1;
    for (let R = Math.max(24, best.R - 8); R <= best.R + 8; R++) {
      const n = rimHits(mask, r, best.cx, best.cy, R, RIM_C40, RIM_S40, 40);
      if (n > bestN) { bestN = n; bestR = R; }
    }
    const geo = { cx: best.cx, cy: best.cy, R: bestR };
    const s = F.sample(geo);
    if (!s || !s.valid || s.ring < 0.75) return null;
    geo.width = s.width;
    return geo;
  }

  /**
   * The coarse scan: every candidate circle around the hint, scored by how many of its 20 rim samples
   * land on a rim pixel. Its own function because it was 30.28 ms a call in 3.8.2 while the same loop
   * standalone was 1.4 ms - living inside `lockDial` kept it out of optimised code, and function size
   * alone did not explain it (padding a bench function to 1,200 statements cost nothing).
   *
   * The scan is inlined over the mask rather than calling `rimHits` once per circle: on Gecko those
   * helper calls cost more than the whole search (31-33 ms against 8-11 ms, same answer, measured
   * 2026-10-29). 15/20, not 17 - see the note on the gate below.
   */
  function coarseScan(mask, rw, rh, ox, oy, hintX, hintY, half, step, C, S, rMin, rMax) {
    /** @type {{ cx: number, cy: number, R: number, score: number } | null} */
    let best = null;
    const lo = rMin == null ? 78 : Math.max(24, Math.round(rMin));
    const hi = rMax == null ? 120 : Math.max(lo, Math.round(rMax));
    for (let dy = -half; dy <= half; dy += step) {
      for (let dx = -half; dx <= half; dx += step) {
        const cx = Math.round(hintX + dx), cy = Math.round(hintY + dy);
        for (let R = lo; R <= hi; R += 2) {
          let hit = 0;
          for (let k = 0; k < 20; k++) {
            const x = Math.round(cx + R * C[k]) - ox, y = Math.round(cy + R * S[k]) - oy;
            if (x >= 0 && y >= 0 && x < rw && y < rh && mask[y * rw + x]) hit++;
          }
          // 15, not 17. The gate used to accept only 17 of 20 rim samples, and the live dial at a
          // 1680x1031 viewport measures EXACTLY 17 (R=96): one anti-aliased sample and the search
          // finds nothing while the dial is plainly on screen. Measured 2026-10-29: 1 lock in 20
          // minutes with the threshold at 17. The pin gate and the wedge requirement in sample()
          // are what reject non-dials, not this count.
          if (hit >= 15 && (!best || hit > best.score)) best = { cx, cy, R, score: hit };
        }
      }
    }
    return best;
  }

  /* The scan is also compiled as a standalone function at startup. In 3.8.2-3.8.5 the same loop took
   * 30 ms a call inside the userscript while the identical source eval'd in the page took 2.3 ms, and
   * 3.8.3's extraction into its own function changed nothing - so the difference is the instance's
   * compilation context, not the code. `new Function` gives the same source a fresh, small scope with
   * no closure at all (the direction tables are passed in for exactly that reason). If the page's CSP
   * forbids eval, the call throws and the literal function is used instead: same answer, old cost.
   */
  /** @type {any} */
  let scanDial = coarseScan;
  /** @type {any} */
  let scanCompiled = null;
  /** @type {string | null} */
  let scanCompileError = null;
  try {
    scanCompiled = new Function('"use strict"; return (' + coarseScan.toString() + ');')();
    scanDial = scanCompiled;
  } catch (e) {
    scanCompileError = String((e && e.message) || e);
  }

  F.lockDial = function (hintX, hintY, span) {
    detectorStats.dial.attempts++;
    const S = 240, hw = S / 2;
    // The span is how much the caller already distrusts its hint: +/-22 normally, wider after the
    // whole-surface recovery hands over a blob centre, and 2 px steps when the target is close.
    const half = span == null ? 22 : Math.max(0, Math.round(span));
    const step = half <= 12 ? 2 : 3;
    // The remembered circle is tried at most every memoEveryMs, not on every call. Tried every time
    // (3.8.6) it answered 38 of 4,611 calls - 0.8% - and cost 2.84 ms of a 6.48 ms call, because
    // step() asks for a dial ~4-6 times a second when there is nothing on screen. A miss is a full
    // sample() readback that the search below then repeats. Gating it keeps the recovery (a wrong
    // hint still finds the remembered widget, one gate-interval later) and drops the readback.
    const tNow = now();
    // Two conditions, counted separately: a dial must have been locked recently enough for the
    // remembered circle to still be a dial, and the readback itself is rate-limited.
    const recent = tNow - (F.lastLockAt || 0) <= MEMO_RECENT_MS;
    if (F.lastGeo && recent && tNow - (F.memoAt || 0) >= MEMO_EVERY_MS) {
      F.memoAt = tNow;
      const tMemo = now();
      const g = { cx: F.lastGeo.cx, cy: F.lastGeo.cy, R: F.lastGeo.R };
      const s = F.sample(g);
      perf.lockMemo += now() - tMemo;                 // the hit AND the miss: a miss still paid a read
      if (s && s.valid && s.ring >= 0.8) {
        g.width = s.width;
        if (!ghostBlocked(g, g.width, tNow, F.ghostGeo, F.opts)) {
          perf.lockMemoN++; F.lastLockAt = tNow;
          detectorStats.dial.memoHits++;
          noteDialHit(g, tNow);
          return g;
        }
      }
    } else if (F.lastGeo) {
      perf.lockMemoSkipped++;
      if (!recent) perf.lockMemoCold++;
    }
    const tGrab = now();
    const r = readUI(hintX - hw, hintY - hw, S, S);
    perf.lockGrab += now() - tGrab;
    if (!r) return null;
    // Mark the rim pixels once, then count them per candidate circle instead of re-testing the
    // same ~4,950 circles pixel by pixel (that was 83 ms a call; this is ~10 ms).
    const tMask = now();
    const mask = rimMask(r);
    perf.lockMask += now() - tMask;
    const rw = r.w, rh = r.h, ox = r.x, oy = r.y;
    const tScan = now();
    // A remembered radius is the strongest prior the hinted search has: the 3× live dial is
    // ~200 px, while the old 78–120 px band never contains it. ±25% keeps the search cheap and
    // still tolerates the fade-in/scale-in wobble.
    const lastR = Number(F.lastGeo && F.lastGeo.R) || Number(detectorStats.dial.lastR) || 0;
    const rMin = lastR > 0 ? Math.max(24, Math.round(lastR * 0.75)) : 78;
    const rMax = lastR > 0 ? Math.max(rMin, Math.round(lastR * 1.25)) : 120;
    const best = scanDial(mask, rw, rh, ox, oy, hintX, hintY, half, step, RIM_C20, RIM_S20, rMin, rMax);
    perf.lockScan += now() - tScan;
    if (!best) return null;
    const tRefine = now();
    const locked = finishLock(r, mask, best);
    perf.lockRefine += now() - tRefine;
    if (locked && ghostBlocked(locked, locked.width, tNow, F.ghostGeo, F.opts)) return null;
    if (locked) F.lastLockAt = tNow;                // a dial is up: the memo is worth a read again
    if (locked) noteDialHit(locked, tNow);
    return locked;
  };

  /** The wedge is the one green thing on the UI layer, and it has to survive a 4x downscale. */
  const GREEN_LOOSE = (d, i) => d[i + 3] > 60 && d[i + 1] > d[i + 2] + 30 && d[i + 1] >= d[i] - 5;

  /**
   * Is this blob's full-resolution bbox the right size to hold a wedge? The wedge is a sector up to
   * ~165 deg and ~0.55R-0.9R deep, so its bbox reaches ~1.8R per side - ~215 px at the largest dial.
   * The first version of this window capped H at 90 px from a guess, which rejects the real widget;
   * only specks and whole-surface washes are filtered here, and finishLock proves the circle.
   */
  function wedgeBoxOk(W, H, limit) {
    const cap = limit == null ? 340 : Math.max(24, Math.min(640, Math.round(limit)));
    return W >= 24 && H >= 24 && W <= cap && H <= cap;
  }

  /**
   * The 3× game view makes the wedge itself larger than the old 340 px cap. Scale the cap with the
   * visible canvas (575 px at 1285×822) but keep a ceiling: a full-layer green wash must still fail.
   */
  function wedgeLimit() {
    const css = uiCssSize();
    if (!css || !(css.w > 0) || !(css.h > 0)) return 340;
    return Math.max(340, Math.min(640, Math.round(0.7 * Math.min(css.w, css.h))));
  }

  function greenBlobs() {
    if (!snapshot()) return [];
    const out = [];
    const limit = wedgeLimit();
    // 6 quarter-scale pixels = 96 full-resolution ones. A 30-degree arc at the smallest dial is
    // still ~45 after the downscale; this only drops anti-aliasing speckle and thin fragments.
    for (const b of blobs(GREEN_LOOSE, 6)) {
      if (!wedgeBoxOk((b.x1 - b.x0 + 1) * SDOWN, (b.y1 - b.y0 + 1) * SDOWN, limit)) continue;
      out.push(b);
      if (out.length >= 3) break;
    }
    return out;
  }

  /**
   * Last-resort dial search. The hint can be wrong (no prompt yet, a false bubble earlier), and a
   * +/-22 px search around a wrong hint can never reach the widget: measured 2026-10-29, F.hint sat
   * at (739,369) while the dial was at (840,411). The wedge gives the position away: the dial's
   * centre lies somewhere on an annulus around the blob's bbox centre, so one boxed full-resolution
   * read tests that annulus with the same rim mask the normal search uses. Recovery
   * only: the caller gates it on a long stretch with no dial, and the throttle keeps it off the
   * per-frame path.
   */
  function dialAnywhere(force) {
    const t = now();
    // Backed off, not a fixed 900 ms: see dialFallbackWait. A panel recalibration passes force so
    // its own 10 s throttle owns the attempt instead of the per-frame fallback clock.
    if (!force && t - (F.dialAnyAt || 0) < dialFallbackWait(F.dialAnyFail, F.opts)) return null;
    F.dialAnyAt = t;
    detectorStats.dial.anywhereTries++;
    const greens = greenBlobs();
    if (!greens.length) {
      F.dialAnyFail = (F.dialAnyFail || 0) + 1;
      detectorStats.dial.anywhereFails++;
      return null;
    }
    for (const b of greens) {
      const bw = (b.x1 - b.x0 + 1) * SDOWN;
      const bh = (b.y1 - b.y0 + 1) * SDOWN;
      const gx = Math.round((b.x0 + b.x1 + 1) * SDOWN / 2);
      const gy = Math.round((b.y0 + b.y1 + 1) * SDOWN / 2);
      // The wedge bbox is ~1.8R per side. A 3× dial needs a much larger read and radius band
      // than the old 420 px / 80–116 px recovery; keep the old band as a fallback for 1× views.
      const rGuess = Math.max(bw, bh) / 1.8;
      const S = Math.max(420, Math.min(900, Math.round(2 * (1.7 * rGuess + 20))));
      const hw = S / 2;
      const r = readUI(gx - hw, gy - hw, S, S);
      if (!r) continue;
      const mask = rimMask(r);
      const rLo = Math.max(24, Math.round(rGuess * 0.55));
      const rHi = Math.max(rLo, Math.round(rGuess * 1.25));
      /** @type {number[]} */
      const radii = [];
      for (let R = rLo; R <= rHi; R += 4) radii.push(R);
      for (let R = 80; R <= 116; R += 4) if (radii.indexOf(R) < 0) radii.push(R);
      /** @type {{ cx: number, cy: number, R: number, score: number } | null} */
      let best = null;
      for (const off of ANNULUS) {
        const cx = Math.round(gx + off.dx);
        const cy = Math.round(gy + off.dy);
        for (const R of radii) {
          const hit = rimHits(mask, r, cx, cy, R, RIM_C20, RIM_S20, 20);
          if (hit >= 15 && (!best || hit > best.score)) best = { cx, cy, R, score: hit };
        }
      }
      if (!best) continue;
      // The annulus is a coarse grid: refine the centre before the rim count is allowed to decide.
      let fine = best;
      for (let dy = -4; dy <= 4; dy += 2) {
        for (let dx = -4; dx <= 4; dx += 2) {
          for (let R = Math.max(24, best.R - 4); R <= best.R + 4; R += 2) {
            const hit = rimHits(mask, r, best.cx + dx, best.cy + dy, R, RIM_C20, RIM_S20, 20);
            if (hit > fine.score) fine = { cx: best.cx + dx, cy: best.cy + dy, R, score: hit };
          }
        }
      }
      const geo = finishLock(r, mask, fine);
      if (geo) {
        if (ghostBlocked(geo, geo.width, t, F.ghostGeo, F.opts)) continue;
        F.dialAnyFail = 0;
        F.lastLockAt = t;
        noteDialHit(geo, t);
        F.lastGeo = { cx: geo.cx, cy: geo.cy, R: geo.R };
        F.hint = { x: geo.cx, y: geo.cy };
        try { saveDialMemory(geo); } catch (e) {}
        L('dial found anywhere', { cx: geo.cx, cy: geo.cy, R: geo.R, width: Math.round(geo.width) });
        return geo;
      }
    }
    F.dialAnyFail = (F.dialAnyFail || 0) + 1;
    detectorStats.dial.anywhereFails++;
    return null;
  }

  /** Current recovery evidence, not a lifetime total: a real lock clears the counters above. */
  F.dialRecovery = function () {
    const s = detectorStats.dial;
    const fails = s.anywhereFails || 0;
    const tries = Math.max(s.anywhereTries || 0, fails);
    return {
      failed: fails >= 3 && fails / Math.max(tries, 1) >= 0.5,
      fails: fails,
      tries: tries,
      lastR: s.lastR == null ? null : s.lastR,
      lastInvalid: s.lastInvalid || null,
    };
  };

  /** Forced whole-surface recalibration for the panel. It never presses. */
  F.recalibrateDial = function () {
    try {
      const geo = dialAnywhere(true);
      const r = F.dialRecovery();
      return { ok: !!geo, geo: geo || null, failed: r.failed, fails: r.fails, tries: r.tries, lastR: r.lastR, lastInvalid: r.lastInvalid };
    } catch (e) {
      const r = F.dialRecovery();
      return { ok: false, geo: null, failed: r.failed, fails: r.fails, tries: r.tries, lastR: r.lastR, lastInvalid: r.lastInvalid,
        error: String((e && e.message) || e) };
    }
  };

  /**
   * One frame of dial state. Re-tests the rim over a small radius band so the dial's
   * fade-in / scale-in cannot drop the lock, then reads the wedge at 0.69R.
   */
  const dialSamples = new Uint8Array(DIAL_N);
  F.sample = function (geo) {
    const pad = 14, half = Math.round(Math.max(geo.R, 100) + pad);
    const r = readUI(geo.cx - half, geo.cy - half, half * 2, half * 2);
    if (!r) return null;

    const d = r.d, rw = r.w, rh = r.h, ox = r.x, oy = r.y;
    let bestR = geo.R, bestHit = -1;
    for (let dR = -6; dR <= 8; dR += 2) {
      const R = geo.R + dR;
      let hit = 0;
      for (let k = 0; k < 20; k++) {
        const x = Math.round(geo.cx + R * RIM_C20[k]) - ox, y = Math.round(geo.cy + R * RIM_S20[k]) - oy;
        if (x >= 0 && y >= 0 && x < rw && y < rh && isRim(d, (y * rw + x) * 4)) hit++;
      }
      if (hit > bestHit) { bestHit = hit; bestR = R; }
    }
    const ring = bestHit / 20;
    if (bestHit >= 15) geo.R = bestR;

    const n = DIAL_N, rr = Math.round(geo.R * 0.69);        // 63px at the measured R~91
    const b = dialSamples;
    let greenN = 0;
    for (let k = 0; k < n; k++) {
      // 0 = 12 oclock, clockwise
      const x = Math.round(geo.cx + rr * DIAL_S[k]) - ox, y = Math.round(geo.cy - rr * DIAL_C[k]) - oy;
      const inside = x >= 0 && y >= 0 && x < rw && y < rh;
      // 1 = wedge, 2 = pin (wildcard), 0 = disc base. Only the pin own +-10 deg band is
      // blanked; a stray orange elsewhere must not manufacture a phantom arc.
      const nearPin = k <= 2 || k >= n - 2;
      const v = inside && isGreen(d, (y * rw + x) * 4) ? 1 : (nearPin ? 2 : 0);
      if (v === 1) greenN++;
      b[k] = v;
    }
    // The pin is fixed at 12 oclock and always painted, so it doubles as a geometry check:
    // if no orange appears anywhere in that band, this circle is not the dial.
    let pinN = 0;
    for (let k = 0; k < PIN_N; k++) {
      const pr = geo.R * PIN_F[k];
      const x = Math.round(geo.cx + pr * PIN_S[k]) - ox, y = Math.round(geo.cy - pr * PIN_C[k]) - oy;
      if (x >= 0 && y >= 0 && x < rw && y < rh && isPin(d, (y * rw + x) * 4)) pinN++;
    }
    if (!pinN) return { ring, valid: false, greenN, pin: false };
    if (greenN < 3) return { ring, valid: false, greenN };
    // Every circular run of non-zero samples (1 = wedge, 2 = pin wildcard).
    const runs = [];
    for (let i = 0; i < n; i++) {
      if (!b[i] || b[(i - 1 + n) % n]) continue;
      let len = 0;
      while (len < n && b[(i + len) % n]) len++;
      if (len < n) runs.push({ s: i, l: len });
    }
    if (!runs.length) return { ring, valid: false, greenN };

    // The pin paints over the wedge at 12 oclock, so it splits ONE arc into two runs. Merging
    // runs separated only by wildcards restores the real arc; without it the tracked midpoint
    // floored about 12 deg short of the pin and no press could ever be centred.
    const runsM = [];
    for (const r0 of runs) {
      const last = runsM[runsM.length - 1];
      if (last) {
        const gap = (r0.s - (last.s + last.l) + n) % n;
        let ok = gap > 0 && gap <= 4;
        for (let k = 0; k < gap && ok; k++) if (b[(last.s + last.l + k) % n] !== 2) ok = false;
        if (ok) { last.l += gap + r0.l; continue; }
      }
      runsM.push({ s: r0.s, l: r0.l });
    }
    if (runsM.length > 1) {
      const first = runsM[0], last = runsM[runsM.length - 1];
      const gap = (first.s - (last.s + last.l) + n) % n;
      let ok = gap > 0 && gap <= 4;
      for (let k = 0; k < gap && ok; k++) if (b[(last.s + last.l + k) % n] !== 2) ok = false;
      if (ok) { last.l += gap + first.l; runsM.shift(); }
    }

    // Trim wildcard-only edges, then keep only plausible wedge widths.
    const stepDeg = 360 / n;
    const cand = [];
    for (const r0 of runsM) {
      let s = r0.s, l = r0.l;
      while (l > 0 && b[s % n] === 2) { s++; l--; }
      while (l > 0 && b[(s + l - 1) % n] === 2) l--;
      if (l < 2) continue;
      const width = l * stepDeg;
      if (width < 30 || width > 200) continue;                        // merged arc is ~165 deg
      const start = (s % n) * stepDeg;
      cand.push({ start, width, mid: (start + width / 2) % 360 });
    }
    if (!cand.length) return { ring, valid: false, greenN, runs: runs.length };

    // Pick the arc that CONTINUES the tracked one. Choosing the longest run latched onto a
    // second green region about 125 deg away whenever noise nudged the lengths, which is why
    // the midpoint jumped instead of rotating.
    const dt = geo._mt == null ? 0 : now() - geo._mt;
    const step = geo._om != null && dt > 0 && dt < 200 ? geo._om * dt / 1000 : 0;
    const tracked = geo._mid != null;
    let best = cand[0], bestD = 0;
    if (tracked) {
      bestD = 1e9;
      const want = geo._mid + step;
      for (const c of cand) {
        let d = c.mid - want;
        while (d > 180) d -= 360;
        while (d < -180) d += 360;
        if (Math.abs(d) < bestD) { bestD = Math.abs(d); best = c; }
      }
      // Further than a quarter turn from where it should be: a different object, not a
      // rotation. Reject the frame instead of reporting a bogus angle.
      if (bestD > 90) return { ring, valid: false, greenN, jump: Math.round(bestD) };
    } else {
      for (const c of cand) if (c.width > best.width) best = c;
    }

    const start = best.start, width = best.width, mid = best.mid;

    // Spin rate: least-squares over the last ~200 ms of DISTINCT frames (unwrapped, no
    // deadband, no 600 deg/s clamp). The one-frame delta this replaces froze at slow spin,
    // held a stale fast value, and clipped the 746 deg/s dials this game actually uses.
    const tNow = now();
    if (!geo._hist) geo._hist = [];
    const hist = geo._hist;
    const lastPt = hist[hist.length - 1];
    if (!lastPt || tNow - lastPt.t >= 4 || Math.abs(wrap180(mid - lastPt.mid)) >= 0.2) {
      hist.push({ t: tNow, mid });
      while (hist.length > 12) hist.shift();
    }
    const fit = fitOmega(hist, { now: tNow, maxAgeMs: 200, limit: 1500, minSpanMs: 12 });
    const midOmega = fit ? fit.omega : null;      // d(mid)/dt, used to track the wedge
    const omega = deltaOmega(midOmega);           // d(delta)/dt, what planPress/newTriangle use
    geo._mid = mid; geo._mt = tNow; geo._om = midOmega; geo._fit = fit;

    // Signed distance from the wedge midpoint to the pin: 0 means aligned. Since delta = -mid,
    // its rate is -d(mid)/dt; that conversion is the one deltaOmega() exists for.
    const delta = wrap180(0 - mid);

    // Lead: where the midpoint will be when a dispatched event is processed.
    const lead = ((F.opts && F.opts.leadMs) || 0) / 1000;
    const pred = omega == null ? delta : wrap180(delta + omega * lead);

    return {
      ring, valid: true, start, width, mid, delta, pred, omega, t: tNow, fit,
      tracked, runs: runs.length, greenN, R: geo.R,
    };
  };

  // Count samples without touching their meaning. A miss and an invalid frame are different facts:
  // the first is a read failure, the second says the circle/palette was present but unreadable.
  const sampleRaw = F.sample;
  F.sample = function (geo) {
    const out = sampleRaw.apply(this, arguments);
    detectorStats.dial.samples++;
    if (!out) noteDialInvalid('read');
    else if (!out.valid) noteDialInvalid(out.pin === false ? 'no-pin' : (out.greenN < 3 ? 'no-green' : (out.jump != null ? 'jump' : 'no-wedge')));
    return out;
  };

  /* ------------------------------------------------------- pressing ----- */
  /* Dial/press state transitions and stepFrame live in src/loop.js (AutoFishLoop). */
  function cancelPend() {
    loopCancelPend(F, loopIo);
  }

  /**
   * The game can accept a winning attempt and then never deliver its `$fishing-result`: win()
   * disables input with the `waiting-for-result` reason and only onFishingResult clears it. No
   * amount of casting can recover that client-side lock, and the seat-hold probe would otherwise
   * keep pressing Space forever. Latch the missing result instead; only a fresh Start (after the
   * tab is reloaded) or a late card/prompt clears it. The game itself is never touched.
   */

  function clearPendingWin() {
    F.pendingWin = null;
    F.cardWait = null;
    F.trophyWaitAt = 0;
    F.trophySettledAt = 0;
    F.textCardAt = 0;
  }

  /**
   * A card-shaped panel arrived. That is a SIGHTING, not a catch: the panel that followed every
   * press turned out to be reel UI, so scoring off this function is what made 21 "wins" out of
   * 2 fish. Count it apart and let the parsed catch text decide.
   */
  function markShapeHit(t) {
    F.stats.shapeHits = (F.stats.shapeHits || 0) + 1;
    const rec = F.pendingWin;
    if (!rec) return;
    if (rec.cardMs == null && rec.closedAt != null) rec.cardMs = Math.round(t - rec.closedAt);
    rec.shapeSeen = true;
  }

  /* ----------------------------------------------------------- input ----- */
  function tap(x, y) {
    // Detectors and dial geometry now work in CSS pixels. cssPoint() still owns the canvas offset
    // and the backing-store mapping, so hand it the device-space equivalent of this CSS point.
    const c = uiCssSize();
    const sx = c ? c.sx : 1, sy = c ? c.sy : 1;
    const p = cssPoint(x * sx, y * sy, uiFrame());
    let el = document.elementFromPoint(p.x, p.y) || gameCanvas;
    // The panel sits above the game; if it covers the press point, aim at the canvas instead.
    if (el && el.closest && el.closest('#autofish-panel')) el = gameCanvas;
    if (!el) return false;
    const b = {
      bubbles: true, cancelable: true, composed: true,
      clientX: p.x, clientY: p.y, screenX: p.x, screenY: p.y,
      pointerId: 1, pointerType: 'mouse', isPrimary: true, width: 1, height: 1,
    };
    el.dispatchEvent(new PointerEvent('pointerover', Object.assign({}, b, { buttons: 0 })));
    el.dispatchEvent(new PointerEvent('pointermove', Object.assign({}, b, { buttons: 0 })));
    el.dispatchEvent(new PointerEvent('pointerdown', Object.assign({}, b, { buttons: 1, pressure: 0.5 })));
    el.dispatchEvent(new PointerEvent('pointerup', Object.assign({}, b, { buttons: 0, pressure: 0 })));
    return true;
  }

  function space(where) {
    const app = window.__PIXI_DEVTOOLS__ && window.__PIXI_DEVTOOLS__.app;
    const list = Array.isArray(where) ? where : [where];
    const target = function (w) {
      return w === 'canvas' ? (app ? app.renderer.canvas : gameCanvas)
        : w === 'document' ? document
        : w === 'body' ? document.body
        : window;
    };
    const init = {
      key: ' ', code: 'Space', keyCode: 32, which: 32, charCode: 32,
      bubbles: true, cancelable: true, composed: true,
    };
    // The game ignores a synthetic Space while the post-render hook is still on the stack. Send the
    // key pair from a normal task instead, so the post-catch REEL! prompt advances. A synthetic
    // event cannot report cancellation synchronously; return true like the old unprevented path.
    const key = function (type) {
      const ev = new KeyboardEvent(type, init);
      // Chrome ignores keyCode/which in the init dictionary. The game's input layer still reads
      // them, so define the legacy fields the same way travelKey() does.
      try {
        Object.defineProperty(ev, 'keyCode', { get: function () { return 32; } });
        Object.defineProperty(ev, 'which', { get: function () { return 32; } });
      } catch (e) { /* the init already carried both where the browser accepts them */ }
      return ev;
    };
    const fire = function () {
      for (let i = 0; i < list.length; i++) {
        try {
          const tgt = target(list[i]);
          tgt.dispatchEvent(key('keydown'));
          tgt.dispatchEvent(key('keyup'));
        } catch (e) { /* the target can disappear during a reload */ }
      }
    };
    try { setTimeout(fire, 0); } catch (e) { fire(); }
    return true;
  }

  /**
   * D2 (TASK-2026-11-28-missions-claim-d2): press one DOM element — the only new input path.
   * Same PointerEvent trust as tap() above, aimed at an element (the Quests claim control)
   * instead of canvas pixels. It decides nothing: whether to press is autoClaimPass()'s job,
   * and a hidden tab is refused here too, same rule as the rest of the bot.
   */
  F.pressElement = function (el) {
    if (!el || !el.dispatchEvent) return false;
    if (document.visibilityState !== 'visible') return false;
    /** @type {DOMRect | null} */
    let r = null;
    try { r = el.getBoundingClientRect(); } catch (e) { r = null; }
    const x = r ? r.left + r.width / 2 : 0;
    const y = r ? r.top + r.height / 2 : 0;
    const b = {
      bubbles: true, cancelable: true, composed: true,
      clientX: x, clientY: y, screenX: x, screenY: y,
      pointerId: 1, pointerType: 'mouse', isPrimary: true, width: 1, height: 1,
    };
    el.dispatchEvent(new PointerEvent('pointerover', Object.assign({}, b, { buttons: 0 })));
    el.dispatchEvent(new PointerEvent('pointermove', Object.assign({}, b, { buttons: 0 })));
    el.dispatchEvent(new PointerEvent('pointerdown', Object.assign({}, b, { buttons: 1, pressure: 0.5 })));
    el.dispatchEvent(new PointerEvent('pointerup', Object.assign({}, b, { buttons: 0, pressure: 0 })));
    return true;
  };

  /**
   * A gift control gets the same PointerEvent trust as pressElement plus one MouseEvent click: the
   * app's React buttons bind onClick, while the quest claim control answered the pointer sequence.
   * A detached or zero-size control is refused, so a stale cached dialog cannot be clicked.
   */
  F.clickElement = function (el) {
    if (!el || !el.dispatchEvent) return false;
    if (document.visibilityState !== 'visible') return false;
    if (el.isConnected === false) return false;
    try { if (el.getClientRects && !el.getClientRects().length) return false; } catch (e) { return false; }
    if (!F.pressElement(el)) return false;
    try {
      var r = el.getBoundingClientRect();
      var x = r.left + r.width / 2, y = r.top + r.height / 2;
      el.dispatchEvent(new MouseEvent('click', {
        bubbles: true, cancelable: true, composed: true,
        clientX: x, clientY: y, screenX: x, screenY: y, button: 0, buttons: 0,
      }));
    } catch (e) { /* the pointer sequence is still the primary path */ }
    return true;
  };

  /* ----------------------------------------------------------- gift ----- */
  /* The world gift box is a white OPEN! bubble, not CAST!/REEL!, and its claim step is a DOM
   * dialog. Without this state machine the bubble was read as a cast (or refused as a tag), the
   * seat watchdog fired, and the session paused on "sit on a chair" while nothing cleared the box.
   * This path is deliberately narrow: it taps only a classified gift prompt, clicks only an exact
   * claim control whose dialog proves a Town Key, and otherwise holds with an honest reason. */
  /** The one zeroed counter shape; the probe and both refusal paths share it. */
  function emptyGiftStats() {
    return { skipped: 0, tagRefused: 0, artRejected: 0 };
  }

  function emptyGiftState() {
    return {
      stage: 'none', since: 0, tries: 0, claimTries: 0, openTries: 0, boxTries: 0, actionTries: 0, lastActAt: 0,
      candidate: null, candidateAt: 0, clean: 0, blocked: false, blockedReason: '',
      // A blocked hold is bounded: blockedAt ages it, retryUsed grants one extra attempt, and
      // escaped means the run must stand down. clicks is the per-box dialog-control budget.
      blockedAt: 0, blockedReadAt: 0, retryUsed: false, retries: 0, escaped: false, escapedAt: 0,
      escapeReason: '', clicks: 0,
      // The 'gift?' probe: a soft-ink gift-shaped prompt whose art band could not be read.
      suspectSpot: null, suspectAt: 0, suspectUntil: 0, suspects: 0,
      refusedAt: 0, refusedSeenAt: 0, refusedSpot: null, dialogKey: '', lastDialog: null, lastDomAt: 0, dialogSeen: false,
      // A tap needs a repeated sighting at one spot; a close control is used once per box.
      sight: null, sightAt: 0, sightN: 0, closeTries: 0,
    };
  }

  /** Read-only gift facts: DOM dialog, the recent world prompt, and the bounded-attempt state. */
  F.readGift = function (dialog) {
    var d = dialog === undefined
      ? (typeof readGiftDialog === 'function' && typeof document !== 'undefined' ? readGiftDialog(document) : null)
      : dialog;
    var g = F.gift || {};
    var fresh = (F.opts && F.opts.giftPromptFreshMs) || 2500;
    var t = now();
    return {
      hidden: typeof document !== 'undefined' && document.visibilityState !== 'visible',
      profileOpen: typeof F.profileOpen === 'function' ? !!F.profileOpen() : false,
      focus: false,
      dialog: d || null,
      prompt: g.candidate && g.candidateAt && t - g.candidateAt <= fresh ? { kind: 'gift' } : null,
      refusedMs: g.refusedSeenAt ? t - g.refusedSeenAt : null,
      lastActAt: g.lastActAt || 0,
      // A dialog may be dismissed after this episode clicked its own Claim, or after its Open
      // produced the current single-step result card (no Claim control remains).
      claimed: (g.claimTries || 0) > 0,
      opened: (g.openTries || 0) > 0 || (!!F.giftResultPendingAt && t >= F.giftResultPendingAt &&
        t - F.giftResultPendingAt <= ((F.opts && F.opts.giftResultPendingMs) || 300000)),
      tries: g.tries || 0,
      openTries: g.openTries || 0,
      boxTries: g.boxTries || 0,
      actionTries: g.actionTries || 0,
      now: t,
    };
  };

  /**
   * Clear the gift surface. DOM reads are cached for a quarter second while a gift is known; the
   * claim step is read every frame so a just-closed dialog cannot be clicked from a stale cache.
   */
  F.tryClearGift = function (t) {
    if (!F.gift) return false;
    if (!F.running || F.paused) return false;
    if (typeof planGiftClear !== 'function') return false;
    var dialog = F.gift.lastDialog || null;
    var throttle = (F.gift.stage === 'claim' || F.gift.stage === 'open' || F.gift.stage === 'close') ? 0 : (F.giftOpen ? 250 : 500);
    if (!F.gift.lastDomAt || t - F.gift.lastDomAt >= throttle) {
      dialog = typeof readGiftDialog === 'function' && typeof document !== 'undefined' ? readGiftDialog(document) : null;
      F.gift.lastDomAt = t;
      F.gift.lastDialog = dialog;
    }
    if (dialog && F.giftEpisode) {
      // Plain data only: this is the passive record the next real gift box needs. A dialog is
      // proof the prompt was real, so its episode must never be ignored as a false positive.
      F.giftEpisode.dialogSeen = true;
      F.giftEpisode.dialog = {
        text: String(dialog.text || '').slice(0, 160),
        controls: (dialog.controls || []).slice(0, 12).map(function (c) {
          return { text: String(c.text || ''), className: String(c.className || '') };
        }),
        townKey: !!dialog.townKey,
        paid: !!dialog.paid,
        profile: !!dialog.profile,
        upsell: !!dialog.upsell,
      };
    }
    var read = F.readGift(dialog);
    var plan = planGiftClear(read);

    // The owner pressed Skip. Do not act on that box and do not re-block on it: the run resumes as
    // soon as the dialog is gone. A dialog already up is matched by key; one that opens after Skip
    // (key null) is only held when it would otherwise block, so a real Town-Key card still claims.
    if (dialog && dialog.visible && F.giftSkip) {
      if (t >= F.giftSkip.until) {
        F.giftSkip = null;
      } else if (F.giftSkip.key) {
        if (String(dialog.key || '') === F.giftSkip.key) return true;
      } else if (plan.action === 'blocked') {
        return true;
      }
    }

    var actionGap = F.opts && F.opts.giftActionGapMs != null ? F.opts.giftActionGapMs : 1500;
    // The gap starts at the prompt/box tap too, not only after an Open: the first Open must wait
    // the same 1.5 s as the following Claim. A dialog appearing immediately is not chased.
    if (F.gift.lastActAt && t - F.gift.lastActAt < actionGap &&
      (F.gift.stage === 'claim' || F.gift.stage === 'open' ||
        plan.action === 'click-open' || plan.action === 'click-claim')) return true;
    if (F.gift.stage === 'open' && (!read.dialog || !read.dialog.visible)) {
      // Opening closes the inventory modal before the game's reward transition reopens the result
      // card. Keep the episode (and its openTries) across that gap; clearing here loses the proof
      // that this box was opened and turns the result into a fresh claim-control-missing hold.
      var resultWait = (F.opts && F.opts.giftResultWaitMs) || 30000;
      if (t - (F.gift.lastActAt || 0) < resultWait) return true;
      F.clearGift('dialog-cleared');
      return false;
    }
    if (F.gift.stage === 'claim' || F.gift.stage === 'close') {
      if (!read.dialog || !read.dialog.visible) {
        F.clearGift('dialog-cleared');
        return false;                                      // let the prompt detector look again
      }
    }

    // A block is a hold on input, not a reason to stop observing: findBubble still runs after this
    // returns false, so a removed prompt can release the hold without ever pressing the water.
    if (F.gift.blocked) {
      // A block is a bounded hold, not a terminal state. While the dialog is still up a safe,
      // in-budget action may recover it (a disabled claim became enabled, a second step appeared);
      // one extra attempt is allowed at 30 s; at 180 s the hold escapes with its evidence. A
      // click-budget block never recovers: its whole point is that the budget is spent.
      if (!F.gift.blockedAt) F.gift.blockedAt = t;
      var blockedAge = t - F.gift.blockedAt;
      var retryMs = (F.opts && F.opts.giftBlockedRetryMs) || 30000;
      var escapeMs = (F.opts && F.opts.giftBlockedEscapeMs) || 180000;
      var replanMs = (F.opts && F.opts.giftBlockedReplanMs) || 2500;
      var dialogVisible = !!(read.dialog && read.dialog.visible);
      var actionable = plan.action === 'click-claim' || plan.action === 'click-open' || plan.action === 'click-close';
      var cap = plan.action === 'click-close' ? 1 : 3;
      var used = plan.action === 'click-close' ? (F.gift.closeTries || 0) : (F.gift.actionTries || 0);
      var budgetOut = F.gift.blockedReason === 'click-budget' || (F.gift.clicks || 0) >= 6;
      var canRecover = dialogVisible && actionable && used < cap && blockedAge >= replanMs && !budgetOut;
      var canRetry = dialogVisible && actionable && used >= cap && !F.gift.retryUsed &&
        blockedAge >= retryMs && !budgetOut;
      if (dialogVisible) F.gift.blockedReadAt = t;
      if (canRecover || canRetry) {
        if (canRetry) {
          F.gift.retryUsed = true; F.gift.retries = (F.gift.retries || 0) + 1;
          if (plan.action === 'click-close') F.gift.closeTries = cap - 1; else F.gift.actionTries = cap - 1;
          L('gift hold retry', { action: plan.action, retries: F.gift.retries, ageMs: blockedAge });
        } else {
          L('gift hold recovered', { action: plan.action, ageMs: blockedAge });
        }
        F.gift.blocked = false; F.gift.blockedReason = ''; F.gift.blockedAt = 0; F.gift.blockedReadAt = 0;
        F.gift.stage = 'recheck'; F.giftBlocked = false;
        // fall through to the action below
      } else if (dialogVisible) {
        if (blockedAge >= escapeMs && !F.gift.escaped) {
          F.gift.escaped = true; F.gift.escapedAt = t;
          F.gift.escapeReason = F.gift.blockedReason || plan.reason || 'blocked';
          F.gift.stage = 'escaped';
          F.endGiftEpisode('escaped:' + F.gift.escapeReason);
          L('gift escape', {
            reason: F.gift.escapeReason, ageMs: blockedAge, retries: F.gift.retries || 0,
            dialog: read.dialog && read.dialog.controls,
          });
        }
        // Never press into a dialog we could not finish. The session stops on giftEscaped; this
        // return keeps the loop held until it does (or the owner presses Skip).
        return true;
      } else {
        if (blockedAge >= escapeMs) {
          var escapeWhy = F.gift.blockedReason || plan.reason || 'blocked';
          if (F.gift.candidate) F.ignoreGiftCandidate(F.gift.candidate, t, 'escape:' + escapeWhy);
          F.clearGift('escape:' + escapeWhy);
          L('gift escape', { reason: escapeWhy, ageMs: blockedAge, dialog: false });
          return false;
        }
        var promptRecent = !!(read.prompt && read.prompt.kind === 'gift');
        var refusedRecent = read.refusedMs != null && read.refusedMs < ((F.opts && F.opts.giftUnreadableMs) || 5000);
        if (!promptRecent && !refusedRecent) {
          F.gift.clean = (F.gift.clean || 0) + 1;
          if (F.gift.clean >= 2) {
            if (F.giftEpisode && F.giftEpisode.taps > 0 && !F.giftEpisode.dialogSeen &&
              !(F.gift.openTries || F.gift.claimTries) && F.gift.candidate) {
              F.ignoreGiftCandidate(F.gift.candidate, t, 'no-dialog');
            }
            F.clearGift('cleared');
            return false;
          }
        } else {
          F.gift.clean = 0;
        }
        return false;
      }
    }

    if (plan.action === 'click-claim' || plan.action === 'click-open' || plan.action === 'click-close') {
      // Open + Claim share one budget so a dialog cannot loop forever across two controls. The
      // final Close has its own single try: a reward card that lingers keeps the prompt hidden,
      // but dismissing the wrong thing twice would be worse than the honest hold. Every attempted
      // control click counts against one box-wide budget, so even a failing click cannot loop.
      if ((F.gift.clicks || 0) >= 6) {
        F.gift.blocked = true; F.gift.blockedReason = 'click-budget'; F.gift.stage = 'blocked';
        F.gift.blockedAt = t; F.giftOpen = true; F.giftBlocked = true;
        F.endGiftEpisode('blocked:' + F.gift.blockedReason);
        L('gift blocked', { reason: F.gift.blockedReason, clicks: F.gift.clicks, controls: read.dialog && read.dialog.controls });
        return true;
      }
      if (plan.action === 'click-close' && (F.gift.closeTries || 0) >= 1) {
        F.gift.blocked = true; F.gift.blockedReason = 'close-attempts'; F.gift.stage = 'blocked';
        F.gift.blockedAt = t;
        F.giftOpen = true; F.giftBlocked = true;
        F.endGiftEpisode('blocked:' + F.gift.blockedReason);
        L('gift blocked', { reason: F.gift.blockedReason, controls: read.dialog && read.dialog.controls });
        return true;
      }
      if (plan.action !== 'click-close' && (F.gift.actionTries || 0) >= 3) {
        F.gift.blocked = true; F.gift.blockedReason = 'gift-action-attempts'; F.gift.stage = 'blocked';
        F.gift.blockedAt = t;
        F.giftOpen = true; F.giftBlocked = true;
        F.endGiftEpisode('blocked:' + F.gift.blockedReason);
        L('gift blocked', { reason: F.gift.blockedReason, controls: read.dialog && read.dialog.controls });
        return true;
      }
      var claim = read.dialog && read.dialog.claim;
      var open = read.dialog && read.dialog.open;
      var close = read.dialog && read.dialog.close;
      var control = plan.action === 'click-open' ? open : (plan.action === 'click-close' ? close : claim);
      F.gift.clicks = (F.gift.clicks || 0) + 1;       // attempts, not successes: a failing click is still spent
      var ok = typeof F.clickElement === 'function' ? F.clickElement(control) : F.pressElement(control);
      if (ok) {
        F.gift.stage = plan.action === 'click-open' ? 'open' : (plan.action === 'click-close' ? 'close' : 'claim');
        F.gift.lastActAt = t; F.gift.clean = 0;
        if (plan.action !== 'click-close') F.gift.actionTries = (F.gift.actionTries || 0) + 1;
        if (plan.action === 'click-open') {
          F.gift.openTries = (F.gift.openTries || 0) + 1;
          // The result can reopen after a reward transition longer than the live hold; keep the
          // proof of this Open so a late result card is still safe to dismiss.
          F.giftResultPendingAt = t;
        }
        else if (plan.action === 'click-close') F.gift.closeTries = (F.gift.closeTries || 0) + 1;
        else F.gift.claimTries = (F.gift.claimTries || 0) + 1;
        if (plan.action === 'click-close') F.giftResultPendingAt = 0;
        F.gift.dialogKey = (read.dialog && read.dialog.key) || '';
        F.giftOpen = true; F.giftBlocked = false;
        L(plan.action === 'click-open' ? 'gift open' : (plan.action === 'click-close' ? 'gift close' : 'gift claim'), {
          key: F.gift.dialogKey, try: F.gift.actionTries,
          openTries: F.gift.openTries, claimTries: F.gift.claimTries, closeTries: F.gift.closeTries,
          controls: read.dialog && read.dialog.controls,
        });
        return true;
      }
      F.gift.blocked = true;
      F.gift.blockedReason = plan.action === 'click-open' ? 'open-click-failed'
        : (plan.action === 'click-close' ? 'close-click-failed' : 'claim-click-failed');
      F.gift.blockedAt = t; F.gift.stage = 'blocked'; F.giftOpen = true; F.giftBlocked = true;
      F.endGiftEpisode('blocked:' + F.gift.blockedReason);
      L('gift blocked', { reason: F.gift.blockedReason, controls: read.dialog && read.dialog.controls });
      return true;
    }
    if (plan.action === 'blocked') {
      F.gift.blocked = true; F.gift.blockedReason = plan.reason; F.gift.stage = 'blocked';
      F.gift.blockedAt = t;
      F.giftOpen = true; F.giftBlocked = true;
      F.endGiftEpisode('blocked:' + plan.reason);
      L('gift blocked', { reason: plan.reason, controls: read.dialog && read.dialog.controls });
      return true;
    }
    if (read.dialog && read.dialog.visible) {
      // Profile/upsell dialogs are not ours to click. Do not cast behind them either.
      if (plan.action === 'none' && !F.giftOpen) return false;
      return true;
    }
    if (F.giftOpen) {
      var live = !!(read.prompt && read.prompt.kind === 'gift');
      if (!live) {
        F.gift.clean = (F.gift.clean || 0) + 1;
        if (F.gift.clean >= 2) {
          if (F.giftEpisode && F.giftEpisode.taps > 0 && !F.giftEpisode.dialogSeen &&
            !(F.gift.openTries || F.gift.claimTries) && F.gift.candidate) {
            F.ignoreGiftCandidate(F.gift.candidate, t, 'no-dialog');
          }
          F.clearGift('cleared');
          return false;
        }
      } else {
        F.gift.clean = 0;
      }
    }
    return false;
  };

  /**
   * A classified OPEN! prompt: tap it once, bounded. The loop calls this before its cast branch,
   * so a gift bubble never becomes a CAST/REEL press and never clears needsSeat by accident.
   */
  F.noteGiftPrompt = function (b, t) {
    if (!b || !F.gift) return false;
    // A gift-shaped prompt whose art band could not be read is not a cast. Probe it briefly.
    if (b.kind === 'gift?') return F.noteGiftSuspect(b, t);
    if (b.kind !== 'gift') return false;
    var g = F.gift;
    // A single frame is not a box. The cast prompt already needs the same spot twice before it may
    // be clicked; a gift prompt needs that too, or one stray frame with coloured ink becomes a tap.
    var confirmMs = (F.opts && F.opts.giftConfirmMs) || 1200;
    var sameSpot = !!(g.sight && sameCandidate(g.sight, b) && t - (g.sightAt || 0) <= confirmMs);
    g.sight = { cx: b.cx, cy: b.cy, w: b.w, h: b.h };
    g.sightAt = t;
    g.sightN = sameSpot ? (g.sightN || 1) + 1 : 1;
    g.candidate = { cx: b.cx, cy: b.cy, w: b.w, h: b.h, colored: b.colored, gdark: b.gdark, via: b.via, art: b.art || null };
    g.candidateAt = t;
    g.refusedAt = 0; g.refusedSeenAt = 0;
    if (g.blocked) return true;
    if (g.stage === 'none') { g.stage = 'prompt'; g.since = t; }
    if (!F.giftEpisode) {
      F.giftEpisode = {
        at: t,
        candidate: { cx: b.cx, cy: b.cy, w: b.w, h: b.h, colored: b.colored, gdark: b.gdark, glyph: b.glyph, via: b.via },
        taps: 0, dialogSeen: false, dialog: null, outcome: 'seen', endedAt: null, ignoredAt: null,
      };
      if (!F.giftHistory) F.giftHistory = [];
      F.giftHistory.push(F.giftEpisode);
      if (F.giftHistory.length > 12) F.giftHistory.shift();
    }
    if (g.sightN < 2) {
      L('gift candidate sighted', { cx: b.cx, cy: b.cy, w: b.w, h: b.h, art: b.art || null });
      return true;                                  // hold the frame; the next sighting may tap
    }
    F.giftOpen = true;
    var gap = F.opts && F.opts.giftOpenGapMs != null ? F.opts.giftOpenGapMs : 1500;
    var maxTries = F.opts && F.opts.giftOpenTries != null ? F.opts.giftOpenTries : 3;
    if (t - (F.gift.lastActAt || 0) < gap) return true;
    // One bounded fallback: the bubble is the label, but the box sprite below it can own the
    // click. The prompt was already classified as a gift, and 'anywhere' means it was not found
    // in the normal box channel, so that case gets no blind box tap.
    if ((F.gift.tries || 0) >= 1 && !(F.gift.boxTries || 0) && b.via !== 'anywhere') {
      var bx = Math.round(b.cx);
      var by = Math.round(b.cy + (b.h || 0) * 1.6);
      var cssSize = typeof uiCssSize === 'function' ? uiCssSize() : null;
      var cw = cssSize ? cssSize.w : (typeof uiCanvas !== 'undefined' && uiCanvas ? uiCanvas.width : 0);
      var ch = cssSize ? cssSize.h : (typeof uiCanvas !== 'undefined' && uiCanvas ? uiCanvas.height : 0);
      if (cw > 0) bx = Math.max(0, Math.min(cw - 1, bx));
      if (ch > 0) by = Math.max(0, Math.min(ch - 1, by));
      var boxOk = tap(bx, by);
      F.gift.lastActAt = t; F.gift.boxTries = 1; F.gift.clean = 0;
      if (F.giftEpisode) F.giftEpisode.taps = (F.giftEpisode.taps || 0) + 1;
      L('gift box tap', { x: bx, y: by, ok: boxOk, promptTries: F.gift.tries });
      return true;
    }
    if ((F.gift.tries || 0) >= maxTries) {
      F.gift.blocked = true; F.gift.blockedReason = 'open-attempts'; F.gift.stage = 'blocked';
      F.gift.blockedAt = t; F.giftBlocked = true;
      F.endGiftEpisode('blocked:' + F.gift.blockedReason);
      L('gift blocked', { reason: F.gift.blockedReason });
      return true;
    }
    var ok = tap(b.cx, b.cy);
    F.gift.lastActAt = t; F.gift.tries = (F.gift.tries || 0) + 1; F.gift.clean = 0;
    if (F.giftEpisode) F.giftEpisode.taps = (F.giftEpisode.taps || 0) + 1;
    L('gift prompt tap', { x: b.cx, y: b.cy, w: b.w, h: b.h, ok, tries: F.gift.tries });
    return true;
  };

  /**
   * A gift-shaped prompt whose art band could not be read: hold the frame and re-read instead of
   * casting through it. Bounded twice: 2.5 s of holding per spot, then the spot is allowed to cast
   * for 30 s. This path never taps, never sets giftOpen and never pauses the session.
   */
  F.noteGiftSuspect = function (b, t) {
    if (!b || !F.gift) return false;
    var g = F.gift;
    var at = typeof t === 'number' ? t : now();
    var spot = { cx: b.cx, cy: b.cy, w: b.w, h: b.h };
    var same = !!(g.suspectSpot && sameCandidate(g.suspectSpot, b));
    if (same && g.suspectUntil) {
      if (at < g.suspectUntil) return false;        // suppressed: let the cast path have this spot
      g.suspectSpot = spot; g.suspectAt = at; g.suspectUntil = 0;   // cooldown over: probe again
      return true;
    }
    if (!same) {
      g.suspectSpot = spot; g.suspectAt = at; g.suspectUntil = 0;
      g.suspects = (g.suspects || 0) + 1;
      L('gift suspect', { cx: b.cx, cy: b.cy, w: b.w, h: b.h, art: b.art || null });
      return true;
    }
    var holdMs = (F.opts && F.opts.giftSuspectMs) || 2500;
    if (at - (g.suspectAt || at) >= holdMs) {
      g.suspectUntil = at + ((F.opts && F.opts.giftSuspectCooldownMs) || 30000);
      L('gift suspect expired', { cx: b.cx, cy: b.cy, w: b.w, h: b.h, holdMs: at - (g.suspectAt || at) });
      return false;
    }
    return true;
  };

  /**
   * A white bubble refused by bubbleConfirmed is not necessarily harmless: an unreadable gift prompt
   * looks exactly like a name tag. After five seconds of one, hold rather than cast through it.
   * A normal player name tag also trips this, but only while it is on screen; the banner may say
   * "if it is a gift box" and no input is sent while held.
   */
  F.noteRefusedBubble = function (b, t) {
    if (!b || b.glyph !== false || !F.gift || b.kind === 'gift') return;
    if (!F.giftStats) F.giftStats = emptyGiftStats();
    // A name tag is not a gift box, and the previous rule turned every one of them into a hold:
    // five seconds of an opaque white bubble paused the run and told the owner to open a box that
    // did not exist. A hold now needs the box's own art under a gift-shaped prompt at one spot.
    var near = typeof isGiftShaped === 'function' ? isGiftShaped(b) : false;
    // The refused bubble's own ink is the other half of the proof. A neutral/coloured player name
    // is opaque dark text; the gift prompt's OPEN! is saturated. Neutral text can never hold, and a
    // coloured name still has to show a full-width box body in the art band above.
    var colored = Number(b.colored) >= 0.02;
    if (b.via !== 'box' || !near || !colored) {
      F.giftStats.tagRefused = Math.min(999, (F.giftStats.tagRefused || 0) + 1);
      return;
    }
    // Cheap rejects are done; only now does a hold candidate pay for its art readback.
    var art = b.art || giftArtSample(b);
    if (b.art == null && art) b.art = art;
    if (!art || art.ok !== true) {
      F.giftStats.tagRefused = Math.min(999, (F.giftStats.tagRefused || 0) + 1);
      if (art && art.ok === false) F.giftStats.artRejected = (F.giftStats.artRejected || 0) + 1;
      return;
    }
    if (!sameCandidate(F.gift.refusedSpot, b)) F.gift.refusedAt = t;
    F.gift.refusedSpot = { cx: b.cx, cy: b.cy, w: b.w, h: b.h };
    F.gift.refusedSeenAt = t;
    if (F.gift.blocked) return;
    if (t - (F.gift.refusedAt || t) > ((F.opts && F.opts.giftUnreadableMs) || 5000)) {
      F.gift.blocked = true; F.gift.blockedReason = 'prompt-unreadable';
      F.gift.blockedAt = t; F.gift.stage = 'blocked'; F.giftOpen = true; F.giftBlocked = true;
      L('gift blocked', { reason: F.gift.blockedReason, art: b.art || null });
    }
  };

  /**
   * Owner escape from a box the bot will not finish: ignore this candidate for the usual cooldown
   * and release the hold, so a Christmas reward the claim path refuses cannot trap the run. Never
   * clicks anything, so it is safe while a dialog is up.
   */
  F.skipGift = function (t) {
    if (!F.gift) return false;
    var at = typeof t === 'number' ? t : now();
    var cand = F.gift.candidate || F.gift.refusedSpot || F.lastBubble;
    if (cand) {
      F.ignoreGiftCandidate({ cx: cand.cx, cy: cand.cy, w: cand.w, h: cand.h, colored: cand.colored, gdark: cand.gdark }, at, 'skipped');
    }
    // A dialog that is already up is the other half of the trap: ignoring the prompt alone let the
    // very next frame re-block on the same reward card. Remember the exact dialog key so the clear
    // path can leave it alone (and never re-block on it) while the owner deals with it.
    // Read the dialog on screen first: lastDialog can be a frame or two behind, and skipping the
    // wrong key would let the live dialog re-block on the very next frame.
    /** @type {any} */
    var dlg = null;
    if (typeof readGiftDialog === 'function' && typeof document !== 'undefined') {
      try { dlg = readGiftDialog(document); } catch (e) { dlg = null; }
    }
    if (!dlg && F.gift) dlg = F.gift.lastDialog || null;
    var ignoreMs = F.opts && F.opts.giftIgnoreMs != null ? F.opts.giftIgnoreMs : 600000;
    F.giftSkip = {
      // A dialog already up is skipped by exact key; with none up, the box itself is skipped and
      // any dialog it opens inside the window is held instead of blocking the run.
      key: dlg && dlg.visible && dlg.key ? String(dlg.key) : null,
      until: at + ignoreMs,
    };
    if (!F.giftStats) F.giftStats = emptyGiftStats();
    F.giftStats.skipped = (F.giftStats.skipped || 0) + 1;
    F.clearGift('skipped');
    L('gift skipped', { cx: cand && cand.cx, cy: cand && cand.cy, w: cand && cand.w, h: cand && cand.h });
    return true;
  };

  /** Release a gift hold by hand (or from the bounded clear path). */
  F.clearGift = function (why) {
    if (F.giftEpisode) {
      F.giftEpisode.endedAt = now();
      // An ignored episode keeps its ignored:no-dialog outcome; every other clear is the final word.
      if (!F.giftEpisode.ignoredAt) F.giftEpisode.outcome = why || 'manual';
      F.giftEpisode = null;
    }
    F.gift = emptyGiftState();
    F.giftOpen = false; F.giftBlocked = false;
    L('gift cleared', { why: why || 'manual' });
    return F.gift;
  };

  /**
   * Remember a gift-shaped prompt whose tap produced no dialog. It is almost always a world sprite
   * or a name tag, not a claimable box; retrying it every 30 s starves the real cast prompt. The
   * cooldown is per candidate position/size, so a genuine gift elsewhere is unaffected.
   */
  F.ignoreGiftCandidate = function (candidate, t, why) {
    if (!candidate) return false;
    var at = typeof t === 'number' ? t : now();
    var ignoreMs = F.opts && F.opts.giftIgnoreMs != null ? F.opts.giftIgnoreMs : 600000;
    if (!F.giftIgnores) F.giftIgnores = [];
    F.giftIgnores = F.giftIgnores.filter(function (r) { return r.until > at; });
    /** @type {any} */ var hit = null;
    for (var i = 0; i < F.giftIgnores.length; i++) {
      if (sameCandidate(F.giftIgnores[i], candidate)) { hit = F.giftIgnores[i]; break; }
    }
    if (hit) {
      hit.until = at + ignoreMs;
      hit.misses = (hit.misses || 1) + 1;
      hit.why = why || hit.why;
    } else {
      F.giftIgnores.push({
        cx: candidate.cx, cy: candidate.cy, w: candidate.w, h: candidate.h,
        colored: candidate.colored, gdark: candidate.gdark,
        until: at + ignoreMs, misses: 1, why: why || 'no-dialog',
      });
      if (F.giftIgnores.length > 8) F.giftIgnores.shift();
    }
    if (F.giftEpisode) {
      F.giftEpisode.outcome = 'ignored:' + (why || 'no-dialog');
      F.giftEpisode.ignoredAt = at;
    }
    L('gift candidate ignored', {
      cx: candidate.cx, cy: candidate.cy, w: candidate.w, h: candidate.h,
      colored: candidate.colored, gdark: candidate.gdark,
      why: why || null, until: at + ignoreMs,
    });
    return true;
  };

  /** Record how a gift episode ended without touching the live hold or its candidate. */
  F.endGiftEpisode = function (outcome) {
    if (!F.giftEpisode) return false;
    F.giftEpisode.endedAt = now();
    F.giftEpisode.outcome = outcome;
    return true;
  };

  /** True while this exact gift candidate is in its fruitless-tap cooldown. */
  F.giftIgnored = function (b, t) {
    if (!b || b.kind !== 'gift') return false;
    var at = typeof t === 'number' ? t : now();
    if (!F.giftIgnores || !F.giftIgnores.length) return false;
    F.giftIgnores = F.giftIgnores.filter(function (r) { return r.until > at; });
    for (var i = 0; i < F.giftIgnores.length; i++) {
      if (sameCandidate(F.giftIgnores[i], b)) { F.lastGiftIgnored = F.giftIgnores[i]; return true; }
    }
    return false;
  };

  /** Read-only console evidence for the live gate: no clicks, no samples. */
  F.giftProbe = function () {
    var dom = typeof readGiftDialog === 'function' && typeof document !== 'undefined' ? readGiftDialog(document) : null;
    var g = F.gift || {};
    var b = F.gift && F.gift.candidate ? F.gift.candidate : F.lastBubble;
    function rect(el) {
      if (!el || !el.getBoundingClientRect) return null;
      try { var r = el.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; }
      catch (e) { return null; }
    }
    return {
      version: F.version,
      viewport: { w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio },
      canvas: uiCanvas ? { w: uiCanvas.width, h: uiCanvas.height, rect: rect(uiCanvas) } : null,
      profileOpen: typeof F.profileOpen === 'function' ? !!F.profileOpen() : false,
      dialog: dom ? {
        text: dom.text, townKey: dom.townKey, paid: dom.paid, profile: dom.profile, upsell: dom.upsell,
        claim: dom.claim ? { text: String(dom.claim.textContent || '').trim(), rect: rect(dom.claim) } : null,
        open: dom.open ? { text: String(dom.open.textContent || '').trim(), rect: rect(dom.open) } : null,
        controls: dom.controls || [], key: dom.key,
      } : null,
      candidate: b ? {
        cx: b.cx, cy: b.cy, w: b.w, h: b.h, via: b.via, glyph: b.glyph, gdark: b.gdark, gsoft: b.gsoft, colored: b.colored, kind: b.kind,
        boxPoint: { x: Math.round(b.cx), y: Math.round(b.cy + (b.h || 0) * 1.6) },
      } : null,
      gift: {
        open: !!F.giftOpen, blocked: !!F.giftBlocked, stage: g.stage || 'none',
        tries: g.tries || 0, openTries: g.openTries || 0, boxTries: g.boxTries || 0,
        actionTries: g.actionTries || 0, claimTries: g.claimTries || 0, closeTries: g.closeTries || 0,
        sightN: g.sightN || 0, reason: g.blockedReason || null,
      },
      stats: F.giftStats || emptyGiftStats(),
      skippedDialog: F.giftSkip ? { until: F.giftSkip.until } : null,
      history: (F.giftHistory || []).slice(-8),
      ignored: (F.giftIgnores || []).filter(function (r) { return r.until > now(); }).map(function (r) {
        return { cx: r.cx, cy: r.cy, w: r.w, h: r.h, until: r.until, misses: r.misses, why: r.why };
      }),
      needsSeat: !!F.needsSeat,
      lastBubble: F.lastBubble ? { cx: F.lastBubble.cx, cy: F.lastBubble.cy, w: F.lastBubble.w, h: F.lastBubble.h, via: F.lastBubble.via, glyph: F.lastBubble.glyph, gdark: F.lastBubble.gdark, gsoft: F.lastBubble.gsoft, colored: F.lastBubble.colored, kind: F.lastBubble.kind } : null,
    };
  };

  /* No movement keys are synthesised anywhere: a walk stands the character up out of the fishing
   * seat, and the seat is the only thing that produces a cast prompt (see castRecovery above). */

  /* ------------------------------------------------------------ loop ----- */
  F.start = function (opts) {
    F.opts = Object.assign({
      press: true,
      pressWith: 'pointer',         // 'pointer' | 'space' - the pointer path is the proven one
      spaceTarget: ['window', 'document'], // cast retries; dial presses stay pointer
      spaceTargetDial: 'document',  // dial presses listen on document
      trigger: 'contain',           // 'contain' = pin anywhere inside the arc | 'angle' = midpoint only
      midDeg: 6,                    // 'angle' window: press when the midpoint is this close to the pin
      marginDeg: 4,                 // 'contain' stays this far inside the drawn arc
      leadMs: 25,                   // dispatch -> game judgement latency
      biasMs: 0,                    // fixed extra delay; an active sweep overrides it per press
      schedHorizonMs: 40,           // furthest ahead a press is put on a timer (2-3 frames)
      replanMs: 8,                  // re-aim the timer only when the plan moved this much
      pressGapMs: 120,
      fastFirstPress: false,        // opt-in: tap the first pass on a hard dial instead of waiting for a stable fit
      firstPressMinN: 6,            // first press on a hard dial: enough fit points to trust it
      firstPressMinSpanMs: 150,     // ... spanning this long, with a residual under firstPressMaxRms
      firstPressMaxRms: 2,
      firstPressMaxWidthDeg: 60,    // a "hard dial" is narrower than this (deg of drawn arc)...
      firstPressFastOmega: 300,     // ...or spinning at least this fast (deg/s)
      firstPressMaxWaitMs: 2500,    // never hold a first press longer than this, even if the fit is noisy
      firstPressMaxTransitFrac: 0.4, // ...and never past this fraction of one pass (width / omega)
      firstPressAssumeOmega: 300,    // no fit at all on a narrow dial: assume at least this fast
      insideNowMs: 60,              // contain: pin past centre and still inside -> press now rather than wait a turn
      relockGraceMs: 450,           // hold a dial's geometry this long after a press (the ring blinks)
      maxPressPerDial: 30,          // safety cap on presses per dial lock (high-tier fish can take >12)
      maxRejectedPerDial: 5,        // stop re-arming if consecutive presses are rejected
      hitMs: 1500,                  // a press the game acts on ends the dial within this
      stallDialMs: 0,               // opt-in: name a narrow ring held this long 'stalled' instead of miss/ghost
      skipMs: 300,                  // an unpressed dial that lived this long lost a fish (fades are ~100 ms)
      attemptIdleMs: 25000,         // an attempt with no dial and no press this long is over
      resultMissingMs: 8000,        // a win-like attempt with no card or prompt this long -> the game is waiting for a result
      sweep: null,                  // e.g. { min: -60, max: 60, step: 15 } - one probe per press
      ab: null,                     // { arms: [{name:'contain',trigger:'contain'},{name:'angle',trigger:'angle',midDeg:6}] } - one arm per FISH
      bubbleDebounceMs: 900,
      castRungResetMs: 10000,       // the prompt was gone this long: the recovery ladder starts over
      castRetryMs: 5000,            // nothing has happened this long: cast with the game's own keybind
      seatWatchdogMs: 45000,        // no dial, no press, no prompt this long -> the character is not seated
      seatHoldRetryMs: 60000,       // a seat hold probes the keybind this often, so a stuck line can recover
      giftOpenGapMs: 1500,          // wait this long between OPEN! taps
      giftActionGapMs: 1500,        // and between the dialog's Open and Claim clicks
      giftOpenTries: 3,             // then hold; the owner can clear the box and resume
      giftIgnoreMs: 600000,         // a tapped gift with no dialog is ignored this long
      giftPromptFreshMs: 2500,      // a prompt sighting stays evidence this long
      giftUnreadableMs: 5000,       // an unreadable white bubble holds after this long
      lossGraceMs: 2500,            // a cast prompt right after a press may still be a win landing
      lossCardHoldMs: 8000,         // ...and a pending catch card gets this long to prove it before lost
      dialCheckMs: 120,
      dialFallbackMs: 2500,         // no dial this long -> one whole-surface search (0 disables)
      dialFallbackThrottleMs: 900,  // first recovery pass this soon after a cast...
      dialFallbackMaxMs: 6000,      // ...then doubling per fruitless pass, up to this
      pressGraceMs: 250,            // a press with no new triangle this long was not acted on
      cardCheckMs: 100,
      scanTickMs: 66,               // the shared quarter-scale grab is refreshed at most this often (~15 Hz)
      bubbleIdleMs: 50,             // an empty scene is prompt-scanned at most this often (~20 Hz)
      bubbleDeepIdleMs: 200,        // ...and after bubbleDeepIdleAfterMs, only this often (~5 Hz)
      bubbleDeepIdleAfterMs: 5000,
      maxMinutes: 240,
    }, opts || {});
    surfaces();
    watchSurfaces();
    F._hookTryAt = 0; F._rafN = 0; F._stepFrame = -1;
    F._postAt = now();
    installPostRender();     // detection has to run after the game's draw, not before it
    resetPerf();
    resetDetectorStats();
    watchLongTasks();
    F.stats = {
      bubbles: 0, dials: 0, presses: 0, dialsClosed: 0,
      hits: 0, misses: 0, noPress: 0, stalled: 0,
      attempts: 0, caught: 0, lost: 0, wins: 0, losses: 0, skipped: 0, ghosts: 0,
      frames: 0, errors: 0, cards: 0, catchSeq: 0,
      shapeHits: 0, cardTextFallbacks: 0, castRetries: 0, stalls: 0, pressAccepted: 0, pressRejected: 0, textGaps: 0, resultMissing: 0,
      firstPressHeld: 0, firstPressForced: 0, firstPressHeldForced: 0, holdPassesMax: 0, locksDisarmed: 0,
      seatVerified: 0, seatProbes: 0,
    };
    F.arms = {}; F.dialArm = null; F.armCfg = null; F.attempt = null; F.attempts = [];
    F.bands = {}; F.widths = {}; F.rarities = {};
    F.pressLog = []; F.pressProbe = null; F.predLog = []; F.predProbe = null;
    // Opt-in only. A userscript has no local server, and a hardcoded localhost POST turns every
    // catch into a failed request. The panel passes a URL only when the user turned POST catches on.
    F.geo = null; F.ghostGeo = null; F.catches = []; F.logUrl = (opts && opts.logUrl) ? String(opts.logUrl) : null;
    clearResultMissing('start');
    F.resultMissingAt = 0; F.resultMissingWallAt = 0; F.resultMissingAttempt = null;
    // A fresh start has no prompt to learn the widget from: prefer the circle the last run locked
    // (scaled if the canvas was a different size), else the middle of the play area. Never a
    // literal point measured at one viewport - dialAnywhere() is the backstop when this is wrong.
    if (!F.lastGeo) {
      const css = uiCssSize();
      const mem = dialGeoFit(loadDialMemory(), css && css.w, css && css.h);
      if (mem) { F.lastGeo = mem; L('dial remembered', { cx: mem.cx, cy: mem.cy, R: mem.R }); }
    }
    const hintCss = uiCssSize();
    F.hint = F.lastGeo
      ? { x: F.lastGeo.cx, y: F.lastGeo.cy }
      : { x: Math.round(((hintCss && hintCss.w) || window.innerWidth) / 2),
          y: Math.round(((hintCss && hintCss.h) || window.innerHeight) * 0.42) };
    F.txtAt = now(); F.cardWait = null; F.trophyWaitAt = 0; F.trophySettledAt = 0; F.textCardAt = 0;       // only text drawn from here on counts
    F.armed = true; F.lastPress = 0; F.lastDialCheck = 0; F.bad = 0; F.dialRejected = 0;
    F.pressStamp = null; F.dialBlinks = 0; F.pressWait = null; F.dialAnyAt = 0;
    F.pend = null; F.outcomes = []; F.sweep = {}; F.bands = {}; F.dialLastPress = null;
    F.bubbleMiss = 0; F.stallRetry = 0; F.lastSpaceTry = 0; F.lastCastTry = 0; F.needsSeat = false;
    F.nextBubbleAt = 0;
    F.faceTries = 0; F.faceTried = []; F.faceHoldUntil = 0; F.lastFaceAt = 0; F.faceCheckAt = 0;
    F.typing = false; F.typingAt = 0; F.seatGraceAt = 0; F.lastChatClose = 0; F.lossCardAt = 0;
    F.seatProbeAt = 0; F.seatProofLogged = false;
    F.bubblePrev = null; F.lastBubbleCause = null; F.lastDialCause = null; F.lastAttemptLoss = null;
    F.dialAnyFail = 0; F.dialAnyAt = 0;                       // recovery backoff starts fresh each run
    F.castHold = false;
    F.gift = emptyGiftState(); F.giftOpen = false; F.giftBlocked = false; F.giftResultPendingAt = 0;
    F.giftIgnores = []; F.giftHistory = []; F.giftEpisode = null; F.giftSkip = null;
    F.giftStats = emptyGiftStats();
    giftArtCache = [];
    F.geoTrace = []; F.geoReasons = {}; F.planReason = null;
    clearPendingWin();
    F.paused = false; F.lastBubble = null; F.lastBubbleAt = 0; F.lastCardRect = null;
    F._mask = null; F.maskStats.on = false;
    F.lastCard = 0; F.cardCheckAt = 0; F.cardScan = 0;
    F.pressesThisDial = 0;
    F.running = true; F.startedAt = now(); F.hiddenPauses = 0;
    F.lastTickAt = now(); F.stalled = false;
    L('start', { opts: F.opts, ui: !!uiCanvas, game: !!gameCanvas });
    if (!F._raf) F._raf = requestAnimationFrame(loop);
    if (F._stallTimer) clearInterval(F._stallTimer);
    F._stallTimer = setInterval(checkStall, 1000);
    return F.status();
  };

  F.stop = function () {
    F.running = false;
    if (F.travelActive && F.travelActive()) F.travelCancel('stopped');
    unwatchSurfaces();
    faceCancel();
    F.faceHoldUntil = 0; F.lastFaceAt = 0; F.faceCheckAt = 0; F.faceTries = 0; F.faceTried = [];
    F.castHold = false;      // a stopped core must not inherit a hold from the session that held it
    perf.stoppedAt = now();   // freeze the measurement window; a later perf() must not be diluted
    cancelPend();

    clearPendingWin();
    F.pressWait = null;
    if (F.attempt) { L('attempt abandoned', { n: F.attempt.n, presses: F.attempt.presses }); F.attempt = null; }
    if (F._raf) cancelAnimationFrame(F._raf);
    F._raf = null;
    if (F._stallTimer) { clearInterval(F._stallTimer); F._stallTimer = null; }
    F.stalled = false;
    clearResultMissing('stop');
    resetDetectorStats();
    L('stop', { stats: F.stats });
    return F.status();
  };

  /** Hold the loop where it is without ending the session: no presses until resume(). */
  F.pause = function () {
    F.paused = true;
    faceCancel();
    F.faceHoldUntil = 0;
    cancelPend();
    clearPendingWin();
    F.pressWait = null;
    F.geo = null; F.bad = 0; F.pressesThisDial = 0;   // re-lock on resume rather than press a stale wedge
    L('pause');
    return F.status();
  };

  F.resume = function () {
    F.paused = false;
    F.lastPress = 0; F.lastDialCheck = 0; F.bad = 0;
    L('resume');
    return F.status();
  };

  /**
   * Throttle cast retries without stopping the loop. A seat pause deliberately keeps the core alive
   * to spot the returning prompt, and an unthrottled retry would put a line in the water, removing
   * the prompt the hold is waiting for (measured live 2026-11-02: 69 retries, line out, no way back
   * without a manual reel). The hold still probes the keybind once a minute (seatHoldRetryMs).
   */
  F.holdCasts = function (on) {
    F.castHold = !!on;
    F.castHoldAt = F.castHold ? now() : 0;   // the seat-hold probe waits a full interval from here
    // Clearing the hold must not fire a retry on the very next frame: give the passive prompt
    // detector its usual window first, so a Resume does not start with a blind Space press.
    if (!F.castHold) F.lastCastTry = now();
    L('cast hold', { on: F.castHold });
    return F.castHold;
  };

  /** Fresh counters without restarting: used when a panel session begins on a live loop. */
  F.resetStats = function () {
    resetPerf();
    F.stats = {
      bubbles: 0, dials: 0, presses: 0, dialsClosed: 0,
      hits: 0, misses: 0, noPress: 0, stalled: 0,
      attempts: 0, caught: 0, lost: 0, wins: 0, losses: 0, skipped: 0, ghosts: 0,
      frames: 0, errors: 0, cards: 0, catchSeq: 0,
      shapeHits: 0, cardTextFallbacks: 0, castRetries: 0, stalls: 0, pressAccepted: 0, pressRejected: 0, textGaps: 0, resultMissing: 0,
      firstPressHeld: 0, firstPressForced: 0, firstPressHeldForced: 0, holdPassesMax: 0, locksDisarmed: 0,
      seatVerified: 0, seatProbes: 0,
    };
    F.arms = {}; F.dialArm = null; F.armCfg = null; F.attempt = null; F.attempts = [];
    F.ghostGeo = null;
    F.bubbleMiss = 0; F.stallRetry = 0;
    F.bubblePrev = null;
    F.gift = emptyGiftState(); F.giftOpen = false; F.giftBlocked = false; F.giftResultPendingAt = 0;
    F.sweep = {};
    F.bands = {}; F.widths = {}; F.rarities = {};
    F.pressLog = []; F.pressProbe = null; F.predLog = []; F.predProbe = null;
    clearPendingWin();
    F.catches = [];
    clearResultMissing('stats reset');
    return F.status();
  };

  /** Where the game is drawing right now, so overlays can keep clear of it. Rects are CSS {x,y,w,h}. */
  F.zones = function () {
    const f = uiFrame();
    const kx = f && f.cw ? f.w / f.cw : 1, ky = f && f.ch ? f.h / f.ch : 1;
    // Detector geometry is already CSS since 3.9.97. Only the capture rectangle (lastCardRect) is
    // still device-space, so only it converts; applying cssPoint to the others halved their size.
    const cssBox = (x, y, w, h) => ({ x: x, y: y, w: w, h: h });
    const deviceBox = (x, y, w, h) => {
      const p = cssPoint(x, y, f);
      return { x: p.x, y: p.y, w: w * kx, h: h * ky };
    };
    const bubble = F.lastBubble
      ? cssBox(F.lastBubble.cx - F.lastBubble.w / 2, F.lastBubble.cy - F.lastBubble.h / 2, F.lastBubble.w, F.lastBubble.h)
      : null;
    const dial = F.geo ? cssBox(F.geo.cx - F.geo.R, F.geo.cy - F.geo.R, F.geo.R * 2, F.geo.R * 2) : null;
    const hintZone = (!bubble && !dial && F.hint) ? cssBox(F.hint.x - 90, F.hint.y - 90, 180, 180) : null;
    const card = F.lastCardRect
      ? deviceBox(F.lastCardRect.x, F.lastCardRect.y, F.lastCardRect.w, F.lastCardRect.h)
      : null;
    return { bubble, dial, card, hintZone };
  };

  /**
   * Ask for one PNG of the UI layer on the next animation frame. The panel posts it to fishserve so
   * a run that never sees a prompt can be diagnosed from the pixels the bot actually looked at,
   * instead of from guesses about what went wrong.
   */
  F.captureUI = function () { F._shot = null; F._shotWanted = true; return true; };

  /**
   * One detection step, run immediately after the game's renderer has drawn. A WebGL buffer is
   * valid only until the next render clears it, which is why every read lives here and not in rAF.
   * The re-entry guard matters because step() taps the canvas, and a game that rendered from inside
   * a pointer handler would otherwise run the whole detector in the middle of itself. The frame
   * token keeps a renderer that draws twice in one frame from stepping twice on the same pixels.
   */
  function postRenderTick() {
    if (!F.running || F._inStep || F._stepFrame === F._rafN) return;
    F._stepFrame = F._rafN;
    F._postAt = now();
    F._inStep = true;
    try {
      takeShot();
      step();
    } catch (e) {
      F.stats.errors++;
      L('error', { e: String((e && e.message) || e) });
    } finally {
      F._inStep = false;
    }
  }

  /** The one place a pending diagnostic capture is consumed, on whichever surface is readable. */
  function takeShot() {
    if (!F._shotWanted || !uiCanvas) return;
    F._shotWanted = false;
    try { F._shot = uiCanvas.toDataURL('image/png'); } catch (e) { F._shot = 'ERR ' + ((e && e.message) || e); }
  }

  /** The prototype that owns render(), not a renderer instance: Pixi recreates instances on resize. */
  function renderProto() {
    const app = window.__PIXI_DEVTOOLS__ && window.__PIXI_DEVTOOLS__.app;
    if (!app || !app.renderer) return null;
    let p = Object.getPrototypeOf(app.renderer);
    while (p && !Object.prototype.hasOwnProperty.call(p, 'render')) p = Object.getPrototypeOf(p);
    return p && typeof p.render === 'function' ? p : null;
  }

  /**
   * Read the prompt layer where it is actually drawn. Measured live 2026-11-02: the renderer canvas
   * held 965,753 painted pixels and the old UI canvas held none, yet sampling the renderer from rAF
   * still read blank (222/222 swaps) while a post-render sample read ink 256/256. Patching the
   * prototype's render() survives Pixi replacing the renderer instance (a resize does), and the
   * canvas check keeps an overlay renderer from feeding a hidden surface into the step.
   */
  function installPostRender() {
    const proto = renderProto();
    if (!proto) return false;
    const prev = proto.render && proto.render.__autofishHook;
    if (prev) {
      // A re-pasted core inherits the one wrapper. loop() returns as soon as _postRender is true,
      // so a wrapper still owned by the stopped copy would report a live hook and never step.
      prev.owner = F;
      F._postTick = F._postTick || postRenderTick;
      F._maskTick = maskTick;
      F._postRender = true;
      F._postAt = now();
      return true;
    }
    const orig = proto.render;
    const hook = { owner: F };
    const wrapped = function () {
      const out = orig.apply(this, arguments);
      const owner = hook.owner;
      // 3.9.41: the focus mask is a clear of the prompt's own canvas, so it has to run for whichever
      // canvas this call drew - the prompt layer is not the app canvas. It is a no-op unless the
      // panel has armed a rect, and a plain property read otherwise.
      if (owner && this && this.canvas && typeof owner._maskTick === 'function') owner._maskTick(this.canvas);
      const app = window.__PIXI_DEVTOOLS__ && window.__PIXI_DEVTOOLS__.app;
      if (this && app && (this.canvas === app.renderer.canvas || this === app.renderer)) {
        if (owner && typeof owner._postTick === 'function') owner._postTick();
      }
      return out;
    };
    wrapped.__autofishPostRender = true;
    wrapped.__autofishHook = hook;
    try { proto.render = wrapped; } catch (e) { return false; }
    if (proto.render !== wrapped) return false;   // a frozen prototype must not look installed
    F._postTick = postRenderTick;
    F._maskTick = maskTick;
    F._postRender = true;
    F._postAt = now();
    L('post-render hook', { canvas: !!(uiCanvas && uiCanvas.width) });
    return true;
  }

  /* ------------------------------------------- focus prompt mask (3.9.41) ---- */
  /*
   * Clear the CAST!/REEL! bubble while a focus session holds the run.
   *
   * The prompt is painted into the game's canvas, so a page script cannot hide the sprite. It can
   * erase the pixels after the game has drawn them and before the browser composites, which is the
   * window this hook already owns. The erase is a scissor plus a colour clear on the canvas that
   * carries the prompt: nothing is drawn over the game, the bubble's pixels are simply removed and
   * the world layer underneath shows through.
   *
   * The scope is deliberately narrow. Only the surface the bot reads is ever cleared, and never
   * when that surface is the world canvas: in the merged layout one buffer holds the scenery and the
   * prompt together, so a clear there would leave a hole in the world instead of revealing it. In
   * that layout maskTarget() refuses and the prompt stays visible - the honest fallback, and the
   * reason this feature can be dropped without touching the pause.
   */
  F._mask = null;
  F.maskStats = { on: false, clears: 0, skips: 0, probes: 0, resolved: 0, rects: 0, dropped: 0, path: 'none', lastError: null };

  /**
   * The mask needs two things a paused core never sets up by itself: a resolved read surface and the
   * post-render hook. A page that has never fished has neither, so an arm would be refused and no
   * frame would ever reach maskTick (measured live 2026-11-17: 108 refusals, 0 probes after a reload
   * with the hold engaged at mount). Both calls are idempotent and cheap.
   */
  function ensureMaskLive() {
    if (!uiCanvas || !uiCanvas.isConnected || !uiCanvas.width) surfaces();
    if (!F._postRender) installPostRender();
  }

  /** The canvas the mask may clear, or null when clearing it would damage the world layer. */
  function maskTarget() {
    if (!uiCanvas || !uiCanvas.isConnected || !uiCanvas.width) return null;
    const app = window.__PIXI_DEVTOOLS__ && window.__PIXI_DEVTOOLS__.app;
    const world = app && app.renderer && app.renderer.canvas;
    if (world && world === uiCanvas) return null;
    return uiCanvas;
  }

  /**
   * Why the mask cannot act, so the panel can distinguish a merged layout from a surface that is
   * merely missing or not ready yet. Kept next to maskTarget() because the checks must stay in sync.
   */
  function maskTargetReason() {
    if (maskTarget()) return 'eligible';
    if (!uiCanvas || !uiCanvas.isConnected || !uiCanvas.width) return 'no-surface';
    return 'merged';
  }

  /** Erase one rect (canvas pixels, top-down) from a WebGL canvas, leaving the GL state as it was. */
  function clearPromptRect(gl, canvas, r) {
    const bw = gl.drawingBufferWidth || canvas.width;
    const bh = gl.drawingBufferHeight || canvas.height;
    const sx = bw / (canvas.width || bw);
    const sy = bh / (canvas.height || bh);
    // uiRects now reports CSS-space sprites; the clear itself is in backing-store pixels. A dpr-1
    // surface has _rectScale 1, and a test-extracted copy without it keeps the old direct mapping.
    const cssScale = F && typeof F._rectScale === 'number' && F._rectScale > 0 ? F._rectScale : 1;
    const w = Math.max(1, Math.round(r.w * sx * cssScale));
    const h = Math.max(1, Math.round(r.h * sy * cssScale));
    const x = Math.round(r.x * sx * cssScale);
    const y = Math.round(bh - (r.y + r.h) * sy * cssScale);   // GL's origin is bottom-left
    if (x < 0 || y < 0 || x + w > bw || y + h > bh) { F.maskStats.skips++; return false; }
    const hadScissor = gl.isEnabled(gl.SCISSOR_TEST);
    const box = hadScissor ? gl.getParameter(gl.SCISSOR_BOX) : null;
    const cc = gl.getParameter(gl.COLOR_CLEAR_VALUE);
    try {
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(x, y, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      F.maskStats.clears++;
      return true;
    } catch (e) {
      F.maskStats.lastError = String((e && e.message) || e);
      return false;
    } finally {
      // The game owns this context: it must not inherit our scissor or our clear colour.
      try {
        gl.clearColor(cc[0], cc[1], cc[2], cc[3]);
        if (hadScissor && box) gl.scissor(box[0], box[1], box[2], box[3]); else gl.disable(gl.SCISSOR_TEST);
      } catch (e) { F.maskStats.lastError = String((e && e.message) || e); }
    }
  }

  /**
   * Called by the render wrapper for every canvas it draws. Only the prompt surface is cleared, and
   * only while rects are armed, so an idle game pays one comparison a draw.
   */
  function maskTick(canvas) {
    const m = F._mask;
    if (!m || canvas !== uiCanvas) return;
    // A fullscreen modal painted onto the UI layer is dense, not UI: refuse it rather than punch a
    // hole through it. Density is the same boundary that tells the UI layer from the world.
    if (inkStats(canvas).density >= 0.5) {
      if (m.rects) {
        m.rects = null;
        F.maskStats.rects = 0;
        F.maskStats.dropped = (F.maskStats.dropped || 0) + 1;
      }
      m.hidden = false;
      return;
    }
    if (m.resolve) {
      // The game repaints this layer every frame, so the probe always reads the prompt and the lure
      // button before this tick clears them. Re-reading - not resolving once - is what keeps the
      // clear on a bubble that changes size or on an element that has just appeared.
      const t = now();
      if (t - (m.probeAt || 0) >= 300) {
        m.probeAt = t;
        F.maskStats.probes++;
        const rects = uiRects();
        if (rects && rects.length) {
          m.rects = rects;
          m.empty = 0;
          if (typeof uiCssSize === 'function') {
            const css = uiCssSize();
            F._rectScale = css && css.w ? canvas.width / css.w : 1;
          }
          F.maskStats.rects = rects.length;
          F.maskStats.resolved++;
        } else if (rects) {
          // Read fine, nothing on the layer: the prompt was dismissed or the view changed. Keep the
          // rects for one more probe - the layer is repainted every frame, so a single miss is a
          // timing artefact - then drop them. A stale rect left armed would erase whatever paints
          // there next, which is not a pixel of this feature.
          m.empty = (m.empty || 0) + 1;
          if (m.empty >= 2) {
            m.rects = null;
            F.maskStats.rects = 0;
            F.maskStats.dropped = (F.maskStats.dropped || 0) + 1;
          }
        }
      }
    }
    if (!m.rects || !m.rects.length) { m.hidden = false; return; }
    const gl = webglFor(canvas);
    if (!gl) { F.maskStats.skips++; F.maskStats.path = 'no-gl'; m.hidden = false; return; }
    F.maskStats.path = 'gl';
    let cleared = 0;
    for (let i = 0; i < m.rects.length; i++) {
      if (clearPromptRect(gl, canvas, m.rects[i])) cleared++;
    }
    // "hidden" is a claim about pixels: every armed rect cleared on this pass. A rect the canvas
    // refused (out of bounds) or threw on leaves part of the layer painted, so the panel must not
    // claim the prompt is gone.
    m.hidden = cleared === m.rects.length;
  }

  /** Any pixel the game actually painted on the UI layer. One threshold for the blob finder and the
   * full-resolution refinement: two copies of 24 would drift apart and leave a component unreachable. */
  const INK_ALPHA = 24;
  const ANY_INK = (d, i) => d[i + 3] > INK_ALPHA;

  /**
   * Every element on the UI layer, at its own pixel bounds.
   *
   * The layer is sparse: it holds the prompt bubble and the lure button side by side, transparent
   * everywhere else. Hiding the whole layer's content is what the hold promises, and a rect from the
   * detector's text box does not do it - measured live 2026-11-17, the bubble was 531,225,114,60 and
   * the lure button 651,234,48,48, while the cleared rect was 528,223,120,54: 6 px short of the
   * bubble's bottom border, and the button untouched. The shared quarter-scale snapshot finds the
   * blobs; each is then measured at full resolution through readUI, so the clear ends exactly on the
   * sprite's own edge instead of a rounded quarter-scale box.
   */
  // Both scratch buffers grow once to the largest window and are reused on every probe: this runs
  // while the core is paused, on a page the owner is using, so a fresh buffer per pass is not free.
  /** @type {Uint8Array | null} */
  let rectSeen = null, rectStack = null;
  const near4 = new Int32Array(4);
  function uiRects() {
    if (!uiCanvas || !uiCanvas.width) return null;
    if (!snapshot()) return null;
    // null means the probe could not read the layer; [] means it read it and found nothing. The
    // caller acts on the difference: an unreadable layer keeps its rects, an empty one drops them.
    const found = blobs(ANY_INK, 6);
    if (!found.length) return [];
    const out = [];
    for (let i = 0; i < found.length; i++) {
      const b = found[i];
      const qx = b.x0 * SDOWN, qy = b.y0 * SDOWN;
      const qw = (b.x1 - b.x0 + 1) * SDOWN, qh = (b.y1 - b.y0 + 1) * SDOWN;
      const pad = SDOWN * 3;
      const wx = Math.max(0, qx - pad), wy = Math.max(0, qy - pad);
      const css = typeof uiCssSize === 'function' ? uiCssSize() : null;
      const cw = css ? css.w : uiCanvas.width, ch = css ? css.h : uiCanvas.height;
      const wr = readUI(wx, wy, Math.min(cw, qx + qw + pad) - wx, Math.min(ch, qy + qh + pad) - wy);
      const fallback = { x: qx, y: qy, w: qw, h: qh };
      if (!wr) { out.push(fallback); continue; }
      // Only this blob's own pixels may set the bounds. The padded window overlaps the next
      // element (the prompt and the lure button sit 6 px apart), so a plain window bbox would bridge
      // the gap and stop being the sprite's bounds. A quarter-scale blob can merge two UI controls
      // that touch or nearly touch at full resolution (the frenzy button and the lure button share an
      // edge), so every disconnected full-resolution component inside the blob is refined; taking
      // only the first seed would drop the second control and leave the bait visible.
      const sx0 = Math.max(0, b.x0 * SDOWN - wr.x), sx1 = Math.min(wr.w - 1, (b.x1 + 1) * SDOWN - 1 - wr.x);
      const sy0 = Math.max(0, b.y0 * SDOWN - wr.y), sy1 = Math.min(wr.h - 1, (b.y1 + 1) * SDOWN - 1 - wr.y);
      const n = wr.w * wr.h;
      if (!rectSeen || !rectStack || rectSeen.length < n) {
        rectSeen = new Uint8Array(n);
        // @ts-expect-error tests/promptmask.test.js asserts 'let rectSeen = null, rectStack = null;' verbatim
        rectStack = new Int32Array(n);   // each pixel is pushed at most once, so n entries suffice
      }
      /** @type {Uint8Array} */
      const seen = rectSeen;
      seen.fill(0, 0, n);
      /** @type {Int32Array} */
      // @ts-expect-error rectStack initialized above alongside rectSeen (shared decl kept verbatim for promptmask.test.js)
      const stack = rectStack;
      let foundAny = false;
      for (let sy = sy0; sy <= sy1; sy++) {
        for (let sx = sx0; sx <= sx1; sx++) {
          const seed = sy * wr.w + sx;
          if (seen[seed] || wr.d[seed * 4 + 3] <= INK_ALPHA) continue;
          foundAny = true;
          let top = 0;
          stack[top++] = seed;
          seen[seed] = 1;
          let x0 = wr.w, y0 = wr.h, x1 = -1, y1 = -1;
          while (top > 0) {
            const q = stack[--top], px = q % wr.w, py = (q / wr.w) | 0;
            if (px < x0) x0 = px;
            if (px > x1) x1 = px;
            if (py < y0) y0 = py;
            if (py > y1) y1 = py;
            near4[0] = px > 0 ? q - 1 : -1;
            near4[1] = px < wr.w - 1 ? q + 1 : -1;
            near4[2] = py > 0 ? q - wr.w : -1;
            near4[3] = py < wr.h - 1 ? q + wr.w : -1;
            for (let k = 0; k < 4; k++) {
              const nb = near4[k];
              if (nb < 0 || seen[nb] || wr.d[nb * 4 + 3] <= INK_ALPHA) continue;
              seen[nb] = 1;
              stack[top++] = nb;
            }
          }
          out.push({ x: wr.x + x0, y: wr.y + y0, w: x1 - x0 + 1, h: y1 - y0 + 1 });
        }
      }
      if (!foundAny) out.push(fallback);
    }
    return out;
  }

  /**
   * Arm or disarm the mask. Any truthy spec arms it; null disarms. The geometry always comes from
   * the frame (uiRects), never from a caller's box: a detector box is the text, not the sprite.
   * Returns whether the mask can act on this surface at all.
   */
  F.setPromptMask = function (spec) {
    if (!spec) {
      F._mask = null;
      F.maskStats.on = false;
      return false;
    }
    ensureMaskLive();
    if (!maskTarget()) {
      F._mask = null;
      F.maskStats.on = false;
      F.maskStats.skips++;
      return false;
    }
    // A re-arm (the panel arms once a second) keeps the last rects, so the clear never blinks off,
    // and keeps probeAt, so the throttle still spaces the probes instead of forcing one per arm.
    const keep = F._mask;
    // Keep the rects and probe clock so the clear never blinks off on a re-arm, and the last clear
    // result so the panel does not flash "clear failed" between this arm and the next draw.
    F._mask = { resolve: true, rects: (keep && keep.rects) || null, probeAt: (keep && keep.probeAt) || 0, hidden: !!(keep && keep.hidden) };
    F.maskStats.on = true;
    return true;
  };

  /** What the mask is doing, for the panel and for a live probe. */
  F.promptMask = function () {
    const m = F._mask;
    const rects = m && m.rects;
    const target = maskTarget();
    return {
      on: !!(rects && rects.length),
      eligible: !!target,
      reason: target ? 'eligible' : maskTargetReason(),
      rect: rects ? rects[0] : null,
      rects: rects || null,
      // Whether the armed rects actually cleared; the panel claims "prompt hidden" only on this.
      hidden: !!(m && m.hidden && rects && rects.length),
      stats: F.maskStats,
    };
  };

  function loop() {
    if (!F.running) { F._raf = null; return; }
    F._raf = requestAnimationFrame(loop);
    F._rafN = (F._rafN || 0) + 1;
    const frameAt = now();
    if (perf.last) {
      perf.gaps.push(frameAt - perf.last);
      if (perf.gaps.length > 600) perf.gaps.shift();   // ~10 s at 60 fps
    }
    perf.last = frameAt; perf.n++;
    // With the render hook live, detection belongs after the game's draw: a sample here reads the
    // buffer the renderer has already cleared, which is the bug this replaced. rAF keeps only the
    // frame clock and re-tries the hook when the renderer was not reachable yet.
    if (!F._postRender && (!F._hookTryAt || frameAt - F._hookTryAt > 1000)) {
      F._hookTryAt = frameAt;
      installPostRender();
    }
    if (F._postRender) return;
    takeShot();
    try { step(); } catch (e) { F.stats.errors++; L('error', { e: String((e && e.message) || e) }); }
  }

  /**
   * A stolen animation frame is invisible from the inside. The browser can suspend rAF for an
   * occluded window while document.visibilityState still reads "visible"; the loop then simply
   * stops, the panel keeps saying RUNNING, and the session keeps charging its budget for nothing.
   * Measured live 2026-10-28: 10.7 minutes of silence while status() reported running: true.
   * One interval watches the tick clock and re-arms the frame - that is the whole repair.
   */
  const STALL_MS = 2000;
  function checkStall() {
    if (!F.running) return;
    // A hidden tab is not a stall: the game is frozen by design, and the panel's hidden-tab rule
    // already pauses the clock. Only a visible window owes frames.
    if (document.visibilityState !== 'visible') return;
    // A renderer the game replaced takes the hook with it; re-wrap a replaced one. A game that is
    // simply not drawing stays a stall - falling back to rAF would read the cleared buffer and
    // report a live scene as empty.
    if (F._postRender && now() - (F._postAt || 0) > 1000) installPostRender();
    const age = F.lastTickAt ? now() - F.lastTickAt : 0;
    if (age <= STALL_MS) {
      if (F.stalled) { F.stalled = false; L('loop resumed', { after: Math.round(age) }); }
      return;
    }
    if (!F.stalled) {
      F.stalled = true;
      F.stats.stalls = (F.stats.stalls || 0) + 1;
      L('loop stalled', { ms: Math.round(age) });
    }
    // The pending callback may never arrive, so drop it before asking again: otherwise a late
    // frame would start a second loop and every scan would run twice.
    if (F._raf) { try { cancelAnimationFrame(F._raf); } catch (e) {} }
    F._raf = requestAnimationFrame(loop);
  }

  /** @type {LoopIo} */
  const loopIo = {
    isVisible: () => document.visibilityState === 'visible',
    now,
    traveling: () => !!(F.travelActive && F.travelActive()),
    stop: () => F.stop(),
    findCatch: () => F.findCatch(),
    fallbackCatchCard: (t) => fallbackCatchCard(t),
    findBubble: () => F.findBubble(),
    tryClearGift: (t) => F.tryClearGift(t),
    giftIgnored: (b, t) => F.giftIgnored(b, t),
    noteGiftPrompt: (b, t) => F.noteGiftPrompt(b, t),
    noteRefusedBubble: (b, t) => F.noteRefusedBubble(b, t),
    sample: (geo) => F.sample(geo),
    lockDial: (hx, hy, span) => F.lockDial(hx, hy, span),
    dialAnywhere: () => dialAnywhere(),
    recordCatch: (card) => F.recordCatch(card),
    captureTextCursor: () => { F.txtAt = now(); },
    tap,
    space,
    clearPendingWin: () => {
      clearPendingWin();
      F.txtAt = now();
    },
    startAttempt,
    resolveAttempt,
    sameDial,
    saveDialMemory,
    tryEscapeProfile,
    log: L,
    noteBubbleTap,
    bubbleConfirmed,
    clearResultMissing,
    markResultMissing,
    markShapeHit,
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
  };

  function step() {
    stepFrame(F, now(), loopIo);
  }

  /* -------------------------------------------------------- attempts ----- */
  /**
   * One FISH, not one dial. The game grows a hidden level bar to 100 over several triangle
   * presses (see AUTOFISH.md: gain per press, 100 target), so a press that pays out no card
   * immediately is normal. The fish attempt is therefore the unit an A/B arm is chosen for and
   * the unit accuracy is scored on: it opens when a dial appears with none in progress and
   * closes at a parsed catch ("caught") or when the cast prompt / a long idle gap says the
   * minigame is over ("lost").
   */
  function startAttempt(t) {
    const arms = F.opts.ab && F.opts.ab.arms;
    const cfg = arms && arms.length ? arms[F.stats.attempts % arms.length] : null;
    const name = cfg ? (cfg.name || cfg.trigger || String(F.stats.attempts % arms.length)) : null;
    F.attempt = {
      n: F.stats.attempts + 1, startedAt: t, touched: t,
      presses: 0, dials: 0, skipped: 0, maxOmega: 0,
      pressAccepted: 0, pressRejected: 0, dialHits: 0, dialMisses: 0,
      widthSum: 0, widthN: 0, maxWidth: 0, minWidth: 0,
      arm: name, armCfg: cfg,
    };
    F.armCfg = cfg;
    F.dialArm = name;
    return F.attempt;
  }

  function resolveAttempt(verdict, t, why) {
    const a = F.attempt;
    if (!a) return null;
    F.attempt = null;
    a.verdict = verdict;
    a.why = why || null;
    a.ms = Math.round(t - a.startedAt);
    F.stats.attempts++;
    const key = verdict === 'caught' ? 'caught' : 'lost';
    F.stats[key]++;
    // wins/losses stay in the stats object because the HUD and older logs read them.
    F.stats.wins = F.stats.caught; F.stats.losses = F.stats.lost;
    a.avgWidth = a.widthN ? +(a.widthSum / a.widthN).toFixed(1) : null;
    a.widthBand = widthBand(a.avgWidth);
    a.pressAccepted = a.pressAccepted || 0;
    a.pressRejected = a.pressRejected || 0;
    a.dialHits = a.dialHits || 0;
    a.dialMisses = a.dialMisses || 0;
    a.pressHitRate = a.pressAccepted + a.pressRejected
      ? +(a.pressAccepted / (a.pressAccepted + a.pressRejected)).toFixed(3) : null;
    a.dialHitRate = a.dialHits + a.dialMisses
      ? +(a.dialHits / (a.dialHits + a.dialMisses)).toFixed(3) : null;
    const band = omegaBand(a.maxOmega || null);
    const b = F.bands[band] || (F.bands[band] = { band, attempts: 0, caught: 0, lost: 0, presses: 0 });
    b.attempts++; b[key]++; b.presses += a.presses;
    const wb = F.widths[a.widthBand] || (F.widths[a.widthBand] = { band: a.widthBand, attempts: 0, caught: 0, lost: 0, presses: 0, accepted: 0, rejected: 0, dialHits: 0, dialMisses: 0 });
    wb.attempts++; wb[key]++; wb.presses += a.presses;
    wb.accepted += a.pressAccepted; wb.rejected += a.pressRejected;
    wb.dialHits += a.dialHits; wb.dialMisses += a.dialMisses;
    // Rarity is only known when the card parsed. That is still enough to ask "how hard are the
    // legendary/secret fish that DO land", which is the calibration question for the narrow bands.
    if (verdict === 'caught' && a.rarity) {
      const r = F.rarities[a.rarity] || (F.rarities[a.rarity] = { rarity: a.rarity, caught: 0, presses: 0, widthSum: 0, widthN: 0 });
      r.caught++;
      r.presses += a.presses;
      if (a.avgWidth != null) { r.widthSum += a.avgWidth; r.widthN += 1; }
    }
    if (a.arm) {
      const c = F.arms[a.arm] || (F.arms[a.arm] = { arm: a.arm, attempts: 0, caught: 0, lost: 0, presses: 0, dials: 0 });
      c.attempts++; c[key]++; c.presses += a.presses; c.dials += a.dials;
    }
    a.wallAt = Date.now();
    saveRunRow(a);
    F.attempts.push(a);
    while (F.attempts.length > 200) F.attempts.shift();
    L(verdict === 'caught' ? 'attempt caught' : 'attempt lost', {
      n: a.n, ms: a.ms, presses: a.presses, dials: a.dials, skipped: a.skipped,
      arm: a.arm, band, width: a.avgWidth, widthBand: a.widthBand, why: a.why,
      lossDiag: a.lossDiag || null,
      species: a.species || null, rarity: a.rarity || null,
    });
    // A lost fish must stay attributable after the 8-entry tail expires: the reason, the
    // attempt number, and the dial score persist on status until the next loss (or start).
    if (verdict === 'lost') F.lastAttemptLoss = { n: a.n, why: a.why, ms: a.ms, dials: a.dials, presses: a.presses, dialHits: a.dialHits, dialMisses: a.dialMisses, avgWidth: a.avgWidth, lossDiag: a.lossDiag || null, at: t };
    return a;
  }

  /* ------------------------------------------------------- reporting ----- */
  F.status = function () {
    const book = loadLedger();
    // Callable before the first start(): the panel and the chip both poll it while idle, and a
    // status() that throws blanks the whole HUD.
    const s = F.stats || {};
    const frame = uiFrame();
    const verdicts = pressVerdictReport(s.pressVerdicts);
    return {
      running: !!F.running,
      paused: !!F.paused,
      stalled: !!F.stalled,
      postRender: !!F._postRender,
      lastTickAgoMs: F.lastTickAt ? Math.round(now() - F.lastTickAt) : null,
      runAgeMs: F.running && F.startedAt ? Math.round(now() - F.startedAt) : null,
      catchCount: s.catchSeq || 0,
      hidden: !!F.hidden,
      geo: F.geo ? { cx: F.geo.cx, cy: F.geo.cy, R: F.geo.R, width: F.geo.width && Math.round(F.geo.width) } : null,
      hint: F.hint,
      pxScale: frame && frame.cw ? +(frame.w / frame.cw).toFixed(3) : null,
      // Inlined (not a helper): status.test.js compiles this function with only F/now in scope.
      viewScale: (function () {
        try {
          const app = window.__PIXI_DEVTOOLS__ && window.__PIXI_DEVTOOLS__.app;
          const stage = app && app.stage;
          const s = stage && stage.scale && stage.scale.x;
          return typeof s === 'number' && isFinite(s) && s > 0 ? Math.round(s * 1000) / 1000 : null;
        } catch (e) { return null; }
      })(),
      needsSeat: !!F.needsSeat,
      typing: !!F.typing,
      resultMissing: !!F.resultMissing,
      resultMissingAt: F.resultMissingAt || null,
      resultMissingWallAt: F.resultMissingWallAt || null,
      resultMissingAttempt: F.resultMissingAttempt || null,
      lastResultMissing: F.lastResultMissing || null,
      // inlined (not a helper): status.test.js compiles F.status out of the core
      // with only F/now in scope, so a closure call would not resolve there.
      playerBlocked: !!(F.bubblePrev && F.bubblePrev.blockedUntil && now() < F.bubblePrev.blockedUntil),
      profileOpen: typeof F.profileOpen === 'function' ? !!F.profileOpen() : false,
      gift: F.gift ? {
        open: !!F.giftOpen,
        stage: F.gift.stage || 'none',
        tries: F.gift.tries || 0,
        blocked: !!F.gift.blocked,
        reason: F.gift.blockedReason || null,
        blockedMs: F.gift.blocked && F.gift.blockedAt ? Math.max(0, Math.round(now() - F.gift.blockedAt)) : 0,
        retries: F.gift.retries || 0,
        escaped: !!F.gift.escaped,
        escapeReason: F.gift.escapeReason || null,
        // Compact, plain-data evidence for the panel banner; DOM nodes stay out of the status.
        dialog: F.gift.lastDialog ? {
          text: String(F.gift.lastDialog.text || '').slice(0, 120),
          controls: (F.gift.lastDialog.controls || []).slice(0, 12).map(function (c) {
            return { text: String(c.text || ''), className: String(c.className || '') };
          }),
        } : null,
        prompt: F.gift.candidate ? {
          cx: F.gift.candidate.cx, cy: F.gift.candidate.cy, w: F.gift.candidate.w, h: F.gift.candidate.h,
          via: F.gift.candidate.via,
        } : null,
        boxPoint: F.gift.candidate ? {
          x: Math.round(F.gift.candidate.cx),
          y: Math.round(F.gift.candidate.cy + (F.gift.candidate.h || 0) * 1.6),
        } : null,
      } : null,
      giftOpen: !!F.giftOpen,
      giftBlocked: !!F.giftBlocked,
      giftEscaped: !!(F.gift && F.gift.escaped),
      travel: F.travelState ? F.travelState() : null,
      traveling: F.travelActive ? !!F.travelActive() : false,
      lastBubbleCause: F.lastBubbleCause || null,
      lastDialCause: F.lastDialCause || null,
      lastAttemptLoss: F.lastAttemptLoss || null,
      sinceBubbleMs: F.lastBubbleAt ? Math.round(now() - F.lastBubbleAt) : null,
      sinceDialMs: F.geoAt ? Math.round(now() - F.geoAt) : null,
      stats: F.stats || {},
      accuracy: {
        attempts: s.attempts || 0, caught: s.caught || 0, lost: s.lost || 0,
        presses: s.presses || 0, shapeHits: s.shapeHits || 0,
        pressAccepted: s.pressAccepted || 0, pressRejected: s.pressRejected || 0,
        firstPressHeld: s.firstPressHeld || 0, firstPressForced: s.firstPressForced || 0,
        firstPressHeldForced: s.firstPressHeldForced || 0,
        pressAcceptRate: s.pressAccepted + s.pressRejected
          ? +((s.pressAccepted || 0) / (s.pressAccepted + s.pressRejected)).toFixed(3) : null,
        pressVerdicts: verdicts,
        pressAcceptRateObserved: verdicts.observed.rate,
        openAttempt: F.attempt ? { n: F.attempt.n, presses: F.attempt.presses } : null,
        byWidth: F.widthReport(),
      },
      pressesThisDial: F.pressesThisDial,
      pendingMs: F.pend ? Math.round(F.pend.at - now()) : null,
      ledger: { total: book.total || 0, species: Object.keys(book.species || {}).length, shiny: book.shiny || 0 },
      logTail: F.events.slice(-8),
    };
  };

  /**
   * Why fishing is or is not happening, in one word plus one action: the state a support question
   * would otherwise need five console commands to reconstruct. Pure read - it takes no samples and
   * starts no timer, so a panel may poll it.
   */
  F.doctor = function (perfReport) {
    const s = F.stats || {};
    const p = perfReport || F.perf();
    const t = now();
    return doctor({
      running: !!F.running,
      paused: !!F.paused,
      hidden: !!F.hidden,
      stalled: !!F.stalled,
      runAgeMs: F.running && F.startedAt ? Math.round(t - F.startedAt) : null,
      lastTickAgoMs: F.lastTickAt ? Math.round(t - F.lastTickAt) : null,
      postRender: !!F._postRender,
      snapshot: p.snapshot,
      readback: p.readback,
      longtasks: p.longtasks,
      worstFrameMs: p.worst,
      needsSeat: !!F.needsSeat,
      resultMissing: !!F.resultMissing,
      profileOpen: typeof F.profileOpen === 'function' ? !!F.profileOpen() : false,
      giftOpen: !!F.giftOpen,
      giftBlocked: !!F.giftBlocked,
      giftStage: F.gift ? F.gift.stage : 'none',
      giftReason: F.gift ? (F.gift.blockedReason || null) : null,
      playerBlocked: !!(F.bubblePrev && F.bubblePrev.blockedUntil && t < F.bubblePrev.blockedUntil),
      sincePromptMs: F.lastBubbleAt ? Math.round(t - F.lastBubbleAt) : null,
      sinceDialMs: F.geoAt ? Math.round(t - F.geoAt) : null,
      accepted: s.pressAccepted || 0,
      rejected: s.pressRejected || 0,
      acceptRate: (s.pressAccepted || 0) + (s.pressRejected || 0)
        ? (s.pressAccepted || 0) / ((s.pressAccepted || 0) + (s.pressRejected || 0))
        : null,
      dials: s.dials || 0,
      held: s.firstPressHeld || 0,
      forced: s.firstPressForced || 0,
      holdPassesMax: s.holdPassesMax || 0,
    });
  };

  /**
   * Press acceptance per probe offset. Acceptance means the game spawned a new triangle, so this is
   * the one number a timing sweep can score: "dial closed soon after" only ever grades the press
   * that finished the fish. A sweep is still a slow calibration pass, not a normal mode.
   */
  F.sweepReport = function () {
    return Object.keys(F.sweep)
      .map((k) => F.sweep[k])
      .sort((a, b) => a.biasMs - b.biasMs)
      .map((r) => ({
        biasMs: r.biasMs, presses: r.presses || 0,
        accepted: r.accepted || 0, rejected: r.rejected || 0,
        acceptRate: r.presses ? +((r.accepted || 0) / r.presses).toFixed(2) : null,
      }));
  };

  /** Fish attempts caught/lost per closing speed band - the number that says WHERE fish are lost. */
  F.bandReport = function () {
    const order = ['slow', 'mid', 'fast', 'blur'];
    return order.filter((k) => F.bands && F.bands[k]).map((k) => {
      const b = F.bands[k];
      return { band: b.band, attempts: b.attempts, caught: b.caught, lost: b.lost, presses: b.presses,
        catchRate: b.attempts ? +(b.caught / b.attempts).toFixed(3) : null };
    });
  };
  /**
   * Per-arm performance for an interleaved A/B, scored on FISH: attempts caught against attempts
   * lost. Presses are reported too, because a faster arm that lands more presses per fish is only
   * better if it also catches more fish.
   */
  F.armReport = function () {
    return Object.keys(F.arms || {}).map((k) => {
      const a = F.arms[k];
      return { arm: a.arm, attempts: a.attempts, caught: a.caught, lost: a.lost, presses: a.presses,
        dials: a.dials,
        catchRate: a.attempts ? +(a.caught / a.attempts).toFixed(3) : null,
        pressesPerCatch: a.caught ? +(a.presses / a.caught).toFixed(2) : null };
    });
  };

  /** Fish attempts caught/lost per dial-width band - the rare-dial signal speed bands hide. */
  F.widthReport = function () {
    const order = ['narrow', 'mid', 'wide', 'full', 'unknown'];
    return order.filter((k) => F.widths && F.widths[k]).map((k) => {
      const b = F.widths[k];
      const accepted = b.accepted || 0;
      const rejected = b.rejected || 0;
      const dialHits = b.dialHits || 0;
      const dialMisses = b.dialMisses || 0;
      return { band: b.band, attempts: b.attempts, caught: b.caught, lost: b.lost, presses: b.presses,
        accepted, rejected,
        pressHitRate: accepted + rejected ? +(accepted / (accepted + rejected)).toFixed(3) : null,
        dialHits, dialMisses,
        dialHitRate: dialHits + dialMisses ? +(dialHits / (dialHits + dialMisses)).toFixed(3) : null,
        pressesPerAttempt: b.attempts ? +(b.presses / b.attempts).toFixed(2) : null,
        catchRate: b.attempts ? +(b.caught / b.attempts).toFixed(3) : null };
    });
  };

  /**
   * Caught fish per rarity, with the average dial width and presses it took. Losses cannot be
   * assigned a rarity (no card parsed), so this is a "what landed" report, not a fake catch rate.
   */
  F.rarityReport = function () {
    const tierRank = (r) => {
      const i = TIER_ORDER.indexOf(r);
      return i < 0 ? TIER_ORDER.length : i;
    };
    return Object.keys(F.rarities || {}).map((k) => {
      const r = F.rarities[k];
      return { rarity: r.rarity, caught: r.caught, presses: r.presses,
        avgWidth: r.widthN ? +(r.widthSum / r.widthN).toFixed(1) : null,
        pressesPerCatch: r.caught ? +(r.presses / r.caught).toFixed(2) : null };
    }).sort((a, b) => tierRank(a.rarity) - tierRank(b.rarity) || (a.rarity < b.rarity ? -1 : 1));
  };

  /**
   * The calibration surface: the live timing knobs plus the reports that say where fish are lost.
   * Call with no argument to read it; F.tune({ marginDeg: 6 }) applies a knob to the live run.
   * This is deliberately console-only: the panel's one-button flow must not silently re-time itself.
   */
  F.calibration = function () {
    const opts = F.opts || {};
    const widths = F.widthReport();
    const narrow = widths.filter((w) => w.band === 'narrow' && w.attempts >= 5)[0] || null;
    return {
      opts: {
        trigger: opts.trigger, pressWith: opts.pressWith, leadMs: opts.leadMs,
        marginDeg: opts.marginDeg, midDeg: opts.midDeg, biasMs: opts.biasMs,
        firstPressMinN: opts.firstPressMinN, firstPressMinSpanMs: opts.firstPressMinSpanMs,
        fastFirstPress: !!opts.fastFirstPress,
        firstPressMaxRms: opts.firstPressMaxRms, firstPressMaxWaitMs: opts.firstPressMaxWaitMs,
        insideNowMs: opts.insideNowMs, stallDialMs: opts.stallDialMs,
        firstPressMaxWidthDeg: opts.firstPressMaxWidthDeg, firstPressFastOmega: opts.firstPressFastOmega,
      },
      press: {
        accepted: (F.stats && F.stats.pressAccepted) || 0,
        rejected: (F.stats && F.stats.pressRejected) || 0,
        rate: F.accuracy ? F.accuracy().pressAcceptRate : null,
      },
      byWidth: widths,
      byBand: F.bandReport(),
      byRarity: F.rarityReport(),
      // Additive, memory-only: the last explicit calibration's palette verdict, null before one.
      detector: { lastCalibration: lastCalibration || null },
      note: narrow && narrow.catchRate != null && narrow.catchRate < 0.5
        ? 'narrow dials are losing more than half their fish; inspect marginDeg and leadMs before the general settings'
        : 'read byWidth/byBand after a session; a band needs five attempts before its rate means anything',
    };
  };

  /**
   * Read-only health projection for the panel and console: one state plus per-channel facts. It
   * calls F.doctor()/F.perf() only when asked, never from the tick, and never writes F.opts or a
   * threshold. A failure here must not be able to break the tick or the panel render.
   */
  F.detectorHealth = function (opts) {
    try {
      const o = opts || {};
      const t = now();
      const p = F.perf();
      // Reuse the one perf snapshot: doctor() would otherwise read the same counters again.
      const d = F.doctor(p);
      const rb = (p && p.readback && p.readback.health) || {};
      const rbCounts = (p && p.readback) || {};
      const snapCounts = (p && p.snapshot) || {};
      const facts = {
        at: t,
        phase: o.phase || (F.paused ? 'paused' : (F.running ? 'running' : 'idle')),
        pauseReason: o.pauseReason || null,
        running: !!F.running,
        paused: !!F.paused,
        visible: typeof document === 'undefined' || document.visibilityState === 'visible',
        stalled: !!F.stalled,
        hidden: !!F.hidden,
        needsSeat: !!F.needsSeat,
        giftOpen: !!F.giftOpen,
        giftBlocked: !!F.giftBlocked,
        typing: !!F.typing,
        profileOpen: typeof F.profileOpen === 'function' ? !!F.profileOpen() : false,
        traveling: typeof F.travelActive === 'function' ? !!F.travelActive() : false,
        resultMissing: !!F.resultMissing,
        runAgeMs: F.running && F.startedAt ? Math.round(t - F.startedAt) : null,
        sincePromptMs: F.lastBubbleAt ? Math.round(t - F.lastBubbleAt) : null,
        sinceDialMs: F.geoAt ? Math.round(t - F.geoAt) : null,
        pauseMs: Number(o.pauseMs) > 0 ? Math.round(Number(o.pauseMs)) : 0,
        viewScale: typeof viewScaleNow === 'function' ? viewScaleNow() : null,
        prompt: Object.assign({}, detectorStats.prompt),
        dial: Object.assign({}, detectorStats.dial),
        card: Object.assign({ pending: !!F.cardWait }, detectorStats.card),
        readback: {
          ui: rb.ui || {},
          snapshot: rb.snapshot || {},
          calls: rbCounts.calls || 0,
          gl: rbCounts.gl || 0,
          canvas2d: rbCounts.canvas2d || 0,
          snapshotGl: snapCounts.gl || 0,
          snapshotCanvas2d: snapCounts.canvas2d || 0,
        },
        calibration: lastCalibration,
        doctor: d,
      };
      return typeof detectorHealthApi.health === 'function'
        ? detectorHealthApi.health(facts)
        : { state: 'unavailable', reason: 'health-module-unavailable', severity: 'low',
          action: 'read __fish.doctor() and __fish.calibration()', findings: [], channels: {}, calibration: lastCalibration };
    } catch (e) {
      return { state: 'unavailable', reason: 'health-error', severity: 'low',
        action: 'read __fish.doctor() and __fish.calibration()', findings: [], channels: {}, calibration: lastCalibration };
    }
  };

  /** Apply numeric timing knobs, maxMinutes, or logUrl to the live run. Returns the calibration report. */
  F.tune = function (patch) {
    if (!patch || typeof patch !== 'object') return F.calibration();
    if (!F.opts) F.opts = {};
    if (patch.fastFirstPress != null) F.opts.fastFirstPress = !!patch.fastFirstPress;
    if (patch.logUrl !== undefined) F.logUrl = patch.logUrl ? String(patch.logUrl) : null;
    ['leadMs', 'marginDeg', 'midDeg', 'biasMs', 'pressGapMs', 'schedHorizonMs', 'maxMinutes',
      'firstPressMinN', 'firstPressMinSpanMs', 'firstPressMaxRms', 'firstPressMaxWaitMs',
      'firstPressMaxWidthDeg', 'firstPressFastOmega', 'insideNowMs', 'stallDialMs'].forEach((k) => {
      const n = Number(patch[k]);
      if (patch[k] != null && isFinite(n)) F.opts[k] = n;
    });
    return F.calibration();
  };

  /**
   * The honesty layer. A "win" here means a parsed catch card, nothing else: shape hits are
   * counted separately because they were once mistaken for wins and produced a 100% hit rate
   * against 2 real fish.
   */
  F.accuracy = function () {
    const s = F.stats || {};
    const presses = s.presses || 0;
    // Whole-session totals. The attempts ring is capped at 200, so deriving the headline from it
    // made accuracy() disagree with status() after 200 fish and divided session presses by a
    // ring-sized catch count. The ring now only feeds `recent`; the band reports use session maps.
    const attempts = s.attempts || 0;
    const caught = s.caught || 0;
    const lost = s.lost || 0;
    const verdicts = pressVerdictReport(s.pressVerdicts);
    return {
      attempts, caught, lost,
      catchRate: caught + lost ? +(caught / (caught + lost)).toFixed(3) : null,
      presses, pressesPerCatch: caught ? +(presses / caught).toFixed(2) : null,
      pressAccepted: s.pressAccepted || 0, pressRejected: s.pressRejected || 0,
      firstPressHeld: s.firstPressHeld || 0, firstPressForced: s.firstPressForced || 0,
      firstPressHeldForced: s.firstPressHeldForced || 0,
      pressAcceptRate: s.pressAccepted + s.pressRejected
        ? +((s.pressAccepted || 0) / (s.pressAccepted + s.pressRejected)).toFixed(3) : null,
      // The honest denominator: only verdicts where the spawn was actually seen.
      pressVerdicts: verdicts,
      pressAcceptRateObserved: verdicts.observed.rate,
      openAttempt: F.attempt ? { n: F.attempt.n, presses: F.attempt.presses, dials: F.attempt.dials, ms: Math.round(now() - F.attempt.startedAt) } : null,
      shapeHits: s.shapeHits || 0,
      // The last ten fish, each with its own denominator: presses the game answered with a new
      // triangle (accepted = inside the wedge), presses it did not, and dials that ended on a hit
      // or timed out instead. A narrow band with no accepted presses is the complaint, in numbers.
      recent: (F.attempts || []).slice(-10).map((a) => ({
        n: a.n, verdict: a.verdict, why: a.why || null,
        width: a.avgWidth, band: a.widthBand,
        presses: a.presses, accepted: a.pressAccepted || 0, rejected: a.pressRejected || 0,
        pressHitRate: a.pressHitRate == null ? null : a.pressHitRate,
        dials: a.dials, dialHits: a.dialHits || 0, dialMisses: a.dialMisses || 0,
        species: a.species || null, rarity: a.rarity || null,
      })),
      byBand: F.bandReport(), byArm: F.armReport(),
      byWidth: F.widthReport(), byRarity: F.rarityReport(),
      oracle: 'parsed catch text closes a fish attempt; a press alone is never a win or a loss',
    };
  };

  /**
   * The catch ledger, as the panel and the console read it. This is history, not a scoreboard: it
   * only ever contains catches whose card text parsed. It survives a reload because it lives in
   * localStorage, and it needs no server.
   */
  /** @type {string} */
  let logSummaryKey = '';
  /** @type {any} */
  let logSummaryVal = null;
  F.log = function () {
    const t = Date.now();
    const key = ledgerStore.getEpoch() + ':' + logDay(t);
    if (logSummaryVal && logSummaryKey === key) return logSummaryVal;
    const book = loadLedger();
    const summary = logSummary(book, t);
    // The raw unknown map is cumulative history; the worklist says what is still a gap today.
    summary.worklist = unknownWorklist(book);
    // The completion projection is cached with the summary (same ledger epoch/day), so the panel
    // reads 232 catalogue rows once per ledger change rather than once per paint.
    summary.completion = speciesCompletion(book);
    logSummaryKey = key;
    logSummaryVal = summary;
    return summary;
  };
  /** Which catch history the panel reads and writes. No argument reads it. */
  F.logProfile = function (name) {
    if (name === undefined) return logProfile;
    const next = String(name || '').trim().replace(/[^A-Za-z0-9 _-]/g, '').slice(0, 24) || 'default';
    if (next !== logProfile) {
      logProfile = next;
      ledgerStore.setProfile(next);
      F.txtAt = now();            // text drawn before the switch is another card
    }
    return logProfile;
  };
  /** Every profile this browser has a ledger for. */
  F.logProfiles = function () { return logProfiles(); };
  /** The same ledger as one CSV row per species (paste it anywhere). */
  F.logCsv = function () {
    return logCsv(loadLedger());
  };
  /** Wipe the local catch history. fishserve's own CSVs are untouched. */
  F.logReset = function () {
    saveLedger(emptyLog());
    return true;
  };

  /* ---- the run store ---------------------------------------------------
   * Attempts used to live only in the in-memory ring, so one reload or one lost seat destroyed a
   * long session's sample. They now persist per profile - the same convention as the ledger and the
   * budget - and exportRun() merges the store with the live ring.
   */
  const RUN_KEY = 'autofish:run:v1';
  const RUN_PREFIX = RUN_KEY + ':';
  const RUN_CAP = 250;

  function runStoreKey() { return RUN_PREFIX + logProfile; }

  /** The compact row both the store and the export use; one shape, one place. */
  function runRowOf(a) {
    const wall = a.wallAt != null ? a.wallAt : null;
    return {
      // The counter restarts with the page while the store does not, so n alone repeats after a
      // reload (measured live: n=1 three times in one run). The id pairs the wall clock with n and
      // is what the merge dedupes on.
      id: wall != null ? wall + '-' + (a.n || 0) : 'x-' + (a.n || 0),
      n: a.n, v: a.verdict || null, why: a.why || null, lossDiag: a.lossDiag || null, ms: a.ms || 0,
      p: a.presses || 0, pa: a.pressAccepted || 0, pr: a.pressRejected || 0,
      d: a.dials || 0, w: (a.avgWidth != null && isFinite(a.avgWidth)) ? +a.avgWidth.toFixed(1) : null,
      wb: a.widthBand || null, b: a.band || null,
      dl: Array.isArray(a.dialLog) && a.dialLog.length ? a.dialLog : null,
      sp: a.species || null, r: a.rarity || null,
      // Wall clock, captured once at resolve. performance.now() is a page-relative clock, so the
      // first export dated the run to 1970 - and a per-call Date.now() here would give the stored
      // row and its in-memory twin different keys and double-count the attempt.
      t: a.wallAt != null ? a.wallAt : (a.startedAt != null ? Math.round(a.startedAt) : null),
    };
  }

  function loadRunRows() {
    try {
      const raw = localStorage.getItem(runStoreKey());
      if (!raw) return [];
      const rows = JSON.parse(raw);
      return Array.isArray(rows) ? rows : [];
    } catch (e) { return []; }
  }

  /**
   * Persist one resolved attempt. Never throws: the page is mid-render inside the game's own frame,
   * and a storage failure must not take the fishing loop down with it.
   */
  function saveRunRow(a) {
    try {
      const rows = loadRunRows();
      rows.push(runRowOf(a));
      while (rows.length > RUN_CAP) rows.shift();
      localStorage.setItem(runStoreKey(), JSON.stringify(rows));
      F.runStoreError = null;
    } catch (e) {
      F.runStoreError = String((e && e.message) || e);
    }
  }

  /**
   * One blob for a finished run: every attempt, the interval around the rate, the environment it ran
   * in, and what the bot thought of itself at the end. Rendering it in a shell means the numbers in
   * README/STATE are recomputed from attempts instead of transcribed by hand.
   *
   *   copy(__fish.exportRun())      // JSON, paste it into the notebook review
   *   __fish.exportRun({ reset: true })   // export, then clear the stored run
   */
  F.exportRun = function (opts) {
    const o = opts || {};
    const rows = loadRunRows().concat((F.attempts || []).map(runRowOf));
    const seen = {}, merged = [];
    for (const r of rows) {
      if (!r || r.n == null) continue;
      const key = r.id || (r.n + ':' + (r.t || 0));
      if (seen[key]) continue;
      seen[key] = 1;
      merged.push(r);
    }
    // Rows from different pages have unrelated clocks: sort the timed ones by wall clock and keep
    // the rest in resolution order rather than pretending one clock covers both.
    const timed = merged.filter((r) => r.t != null && r.t > 1e12).map((r) => r.t).sort((a, b) => a - b);
    merged.sort((a, b) => {
      const at = a.t != null && a.t > 1e12, bt = b.t != null && b.t > 1e12;
      if (at && bt) return a.t - b.t || (a.n || 0) - (b.n || 0);
      if (at !== bt) return at ? 1 : -1;
      return (a.n || 0) - (b.n || 0);
    });
    const asAttempts = merged.map((r) => ({
      verdict: r.v, band: r.b, widthBand: r.wb, presses: r.p,
      pressAccepted: r.pa, pressRejected: r.pr, dials: r.d,
      avgWidth: r.w, ms: r.ms, species: r.sp, rarity: r.r, why: r.why, startAt: r.t, dialLog: r.dl,
    }));
    const p = F.perf();
    // The panel owns guard/blind state. A missing hook (an older panel) or a throwing one must
    // not make exportRun fail: the export is the night's only record.
    /** @type {any} */
    let panelState = null;
    try {
      panelState = typeof F.exportDiag === 'function' ? F.exportDiag() : null;
    } catch (e) {
      panelState = { error: String((e && e.message) || e) };
    }
    const out = {
      version: F.version,
      exportedAt: new Date().toISOString(),
      profile: logProfile,
      stored: loadRunRows().length,
      storeError: F.runStoreError || null,
      // A run that started before 3.9.15 carries page-clock timestamps for part of its rows; a
      // fabricated 1970 date is worse than an honest null.
      startedAt: timed.length ? new Date(timed[0]).toISOString() : null,
      endedAt: timed.length ? new Date(timed[timed.length - 1]).toISOString() : null,
      untimedRows: merged.length - timed.length,
      // Read-only mission snapshot (D1): what the Quests DOM shows, or null when it shows
      // nothing. Same contract as panelState above - a missing or throwing panel hook must
      // never fail the export, which is the night's only record.
      missions: (function () {
        try { return typeof F.exportMissions === 'function' ? F.exportMissions() : null; }
        catch (e) { return { error: String((e && e.message) || e) }; }
      })(),
      // D2 claim-handling state (additive, same contract as missions above): what the guarded
      // claim pass did last, or null when the panel has none.
      claims: (function () {
        try { return typeof F.exportClaimState === 'function' ? F.exportClaimState() : null; }
        catch (e) { return { error: String((e && e.message) || e) }; }
      })(),
      travel: F.travelState ? F.travelState() : null,
      presses: pressAcceptSummary(F.pressLog),
      prediction: predictionSummary(F.predLog),
      pressLog: (F.pressLog || []).slice(-60),
      run: runSummary(asAttempts, {
        cut: F.cutReason || null,
        locksDisarmed: (F.stats && F.stats.locksDisarmed) || 0,
        firstPressHeld: (F.stats && F.stats.firstPressHeld) || 0,
        firstPressForced: (F.stats && F.stats.firstPressForced) || 0,
        firstPressHeldForced: (F.stats && F.stats.firstPressHeldForced) || 0,
      }),
      perf: {
        fps: p.fps, p50: p.p50, p95: p.p95, worst: p.worst,
        longtasks: p.longtasks, snapshot: p.snapshot, readback: p.readback, rates: p.rates,
      },
      doctor: F.doctor ? F.doctor() : null,
      guard: panelState && panelState.guard ? panelState.guard : null,
      blind: panelState && panelState.blind ? panelState.blind : null,
      diagError: panelState && panelState.error ? panelState.error : null,
      opts: F.opts,
      attempts: merged,
    };
    if (o.reset) {
      try { localStorage.removeItem(runStoreKey()); } catch (e) {}
      F.attempts = [];
    }
    return JSON.stringify(out);
  };

  F.report = function () {
    return {
      version: F.version, accuracy: F.accuracy(), stats: F.stats, opts: F.opts,
      sweep: F.sweepReport(), bands: F.bandReport(), widths: F.widthReport(),
      rarities: F.rarityReport(), calibration: F.calibration(), outcomes: F.outcomes.slice(-60),
      attempts: (F.attempts || []).slice(-40),
      log: F.events.slice(-250),
      catchLog: F.log(),
    };
  };

  /** The timing maths, exposed so a live console can re-plan against a captured dial. */
  F.timing = { wrap180, fitOmega, planPress, sweepBias, omegaBand, widthBand, cardShapeOk, newTriangle, pressOutcome, castRecovery, cssPoint };

  /** The embedded species table, for a console that wants to check a rarity by hand. */
  F.catalogue = { count: SPECIES.length, tiers: TIER_ORDER.slice(), info: speciesInfo, describe: describeCatch };

  /** One-shot probes, safe to call from a normal task. */
  F.probeBubble = () => new Promise((res) => requestAnimationFrame(() => res(F.findBubble())));
  
  F.probeDial = (x, y) => new Promise((res) => requestAnimationFrame(() => res(F.lockDial(x, y))));
  F.probeDialAnywhere = () => new Promise((res) => requestAnimationFrame(() => res(dialAnywhere())));
  F.spaceTest = (where) => ({ consumed: !space(where || 'window') });

  /**
   * Colour calibration. Run this with a dial on screen: it reports the distinct RGB values
   * around the ring at several radii and how many degrees each occupies.
   *
   * The open question this exists to answer: the wedge colours seen in a screenshot
   * (base 142,138,111 / wedge 182,188,132) are NOT necessarily what the UI layer emits, and
   * a pin-colour test built on guessed thresholds produced zero detections in testing.
   * Run this first, then tighten GRN in this file to the values it prints.
   */
  F.calibrate = function () {
    return new Promise((res) => requestAnimationFrame(() => {
      const prior = calibrationBaseline;
      const report = (samples) => typeof detectorHealthApi.paletteReport === 'function'
        ? detectorHealthApi.paletteReport(samples, prior)
        : { status: 'unavailable', advice: 'detector-health module unavailable', baseline: false, samples: 0, palette: null, drift: null };
      const g = F.lockDial(F.hint.x, F.hint.y);
      if (!g) {
        const analysis = report([]);
        lastCalibration = analysis;
        return res({ error: 'no dial on screen', analysis, baseline: false });
      }
      const pad = 14, half = Math.round(g.R + pad);
      const r = readUI(g.cx - half, g.cy - half, half * 2, half * 2);
      if (!r) {
        const analysis = Object.assign(report([]), {
          status: 'unreadable',
          advice: 'the dial read failed; check the readback path',
        });
        lastCalibration = analysis;
        return res({ error: 'read failed', g, analysis, baseline: false });
      }
      const out = { geo: g, radii: {} };
      const samples = [];
      for (const f of [0.4, 0.5, 0.62, 0.74, 0.86]) {
        const rr = Math.round(g.R * f);
        const hist = {};
        for (let k = 0; k < 72; k++) {
          const a = k * 2 * Math.PI / 72;
          const c = PX(r, Math.round(g.cx + rr * Math.sin(a)), Math.round(g.cy - rr * Math.cos(a)));
          if (c[3] <= 60) continue;
          const key = c[0] + ',' + c[1] + ',' + c[2];
          hist[key] = (hist[key] || 0) + 1;
          samples.push({ r: f, angle: k * 5, rgb: [c[0], c[1], c[2]], a: c[3] });
        }
        out.radii['r=' + f] = Object.entries(hist)
          .sort((a, b) => b[1] - a[1]).slice(0, 6)
          .map(([k, n]) => ({ rgb: k, degrees: n * 5 }));
      }
      // Analysis only: the five radii × 72 angles and this one readback are unchanged.
      const analysis = report(samples);
      if (analysis.status === 'ok' && !prior) calibrationBaseline = analysis;
      lastCalibration = analysis;
      res(Object.assign(out, { analysis, baseline: !prior && analysis.status === 'ok' }));
    }));
  };

  /* Wrap the finished detectors last, so their numbers include everything they do. Two
   * performance.now() calls per call is noise against a readback measured at ~2.1 ms. */
  const PERF_KEYS = { findBubble: 'bubble', findCatch: 'card', lockDial: 'lock', sample: 'sample' };
  Object.keys(PERF_KEYS).forEach((name) => {
    const orig = F[name];
    if (typeof orig !== 'function') return;
    const key = PERF_KEYS[name];
    F[name] = function () {
      const t0 = now();
      try { return orig.apply(this, arguments); }
      finally { perf[key] += now() - t0; perf[key + 'N']++; }
    };
  });

  /** Long-task totals plus the ones inside the last ten seconds. */
  function longTaskReport() {
    const t = now();
    let n = 0, max = 0;
    for (const e of perf.ltRing) {
      if (t - e.t <= 10000) { n++; if (e.ms > max) max = e.ms; }
    }
    return { total: perf.ltN, maxMs: Math.round(perf.ltMax), inLast10s: n, max10sMs: Math.round(max) };
  }

  /** lockDial's five phases as ms, ms per call and share of the call. */
  function lockPhases() {
    const total = perf.lock || 0, n = perf.lockN || 0;
    const one = (ms, extra) => Object.assign({
      ms: +ms.toFixed(1),
      msPerCall: n ? +(ms / n).toFixed(2) : null,
      pct: total ? +(100 * ms / total).toFixed(1) : null,
    }, extra || {});
    return {
      memoTries: n,
      memo: one(perf.lockMemo, { hits: perf.lockMemoN, skipped: perf.lockMemoSkipped, cold: perf.lockMemoCold }),
      grab: one(perf.lockGrab),
      mask: one(perf.lockMask),
      scan: one(perf.lockScan),
      refine: one(perf.lockRefine),
    };
  }

  /** Compact phase timing: totals plus a per-call average, no per-frame arrays. */
  function phaseReport(total, samples) {
    return { ms: +total.toFixed(2), msPerCall: samples ? +(total / samples).toFixed(2) : null };
  }

  /**
   * Frame budget and per-detector cost, from the last ~10 s of frames.
   *
   * Measure with the bot stopped, then running, and compare: the difference is what the bot costs.
   * On Chromium the readback is cheap; on Gecko (Zen) the same numbers are often several times
   * larger, which is a browser fact, not a bug in the detector.
   */
  F.perf = function () {
    const gaps = perf.gaps.slice().sort((a, b) => a - b);
    const q = (p) => gaps.length ? +gaps[Math.min(gaps.length - 1, Math.floor(p * gaps.length))].toFixed(1) : null;
    const sum = gaps.reduce((s, v) => s + v, 0);
    // Measuring after a stop is normal (stop, then read the report): freeze at the stop.
    const end = (F.running || !perf.stoppedAt) ? now() : perf.stoppedAt;
    const uptime = perf.startedAt ? end - perf.startedAt : 0;
    const calls = { snapshot: perf.snapN, findBubble: perf.bubbleN, lockDial: perf.lockN, sample: perf.sampleN, findCatch: perf.cardN };
    const totals = { snapshot: perf.snap, findBubble: perf.bubble, lockDial: perf.lock, sample: perf.sample, findCatch: perf.card };
    const rates = perfRates(calls, totals, uptime);
    for (const key of Object.keys(rates)) {
      const r = rates[key];
      r.callsPerSec = r.callsPerSec == null ? null : +r.callsPerSec.toFixed(1);
      r.msPerCall = r.msPerCall == null ? null : +r.msPerCall.toFixed(2);
      r.msPerSec = r.msPerSec == null ? null : +r.msPerSec.toFixed(1);
      r.share = r.share == null ? null : +r.share.toFixed(3);
    }
    const healthAt = now();
    return {
      frames: perf.n,
      uptimeMs: Math.round(uptime),
      fps: gaps.length ? +(1000 / (sum / gaps.length)).toFixed(1) : null,
      p50: q(0.5), p95: q(0.95),
      worst: gaps.length ? +gaps[gaps.length - 1].toFixed(1) : null,
      // share is the fraction of wall time; findBubble includes its snapshot, so they overlap.
      rates,
      // Full-resolution reads served from the renderer. `gl` is the WebGL readPixels path and
      // allocates only when its buffer grows; `canvas2d` is the fallback and allocates every
      // call. `allocMB` also counts the shared quarter-scale snapshot, so it is the whole
      // canvas-readback garbage rate, not just this path.
      readback: {
        calls: perf.readN,
        gl: perf.readGL,
        canvas2d: perf.read2d,
        mb: +perf.readMB.toFixed(1),
        allocMB: +perf.allocMB.toFixed(2),
        allocMBPerSec: uptime ? +(perf.allocMB / (uptime / 1000)).toFixed(2) : null,
        bufferMB: glBuf ? +(glBuf.byteLength / 1048576).toFixed(2) : 0,
        readScale: +readScaleFor(canvasDpr()).toFixed(3),
        detector: (function () { const c = uiCssSize(); return c ? { w: c.w, h: c.h } : null; })(),
        // Which path is actually serving each read, why it is off, and how long until a probe.
        // The counters above say how often a path was used; this says whether it can be used.
        health: {
          ui: (function () {
            const c = uiCssSize();
            return readbackStatus(c && (c.sx !== 1 || c.sy !== 1) ? scaledHealth : glHealth,
              healthAt, uiCanvas ? (glCtx ? 'gl' : 'canvas2d') : 'none');
          })(),
          snapshot: readbackStatus(sglHealth, healthAt, uiCanvas ? (sgl ? 'gl' : 'canvas2d') : 'none'),
        },
      },
      // Where lockDial's ms go. `pct` is that phase's share of lockDial's own total, so the parts
      // account for the call instead of being compared against guesses. `memo.hits` counts the
      // calls the remembered circle answered - a high hit rate is the fast path working.
      // Which path served the quarter-scale snapshot. 3.9.10 shipped a GL path that never engaged
      // and left no trace; a counter is the difference between noticing in a minute and never.
      snapshot: { gl: perf.snapGL, canvas2d: perf.snap2d, cacheHits: perf.snapCache, realReads: perf.snapReal },
      bubbleScan: {
        finds: perf.bubbleFinds,
        // findBubble calls that reached a usable shared snapshot, not a refresh count; the actual
        // refresh count is snapshotPhases.samples.
        snapshotCalls: perf.bubbleSnapCalls,
        bandHits: perf.bubbleBandHits,
        bandMisses: perf.bubbleBandMisses,
        rotations: perf.bubbleRotations,
        // Why a scan ended where it did. The sum (cast + box + band + alt + anywhere + miss)
        // accounts for every non-throttled findBubble call.
        reasons: {
          cast: perf.bubbleCastHits,
          box: perf.bubbleBoxHits,
          band: perf.bubbleBandHits,
          alt: perf.bubbleAltHits,
          anywhere: perf.bubbleAnywhereHits,
          miss: perf.bubbleMisses,
        },
      },
      // Where a real quarter-scale refresh spends its time. Cached snapshot() calls do not
      // increment samples, so these are costs, not a per-detector loop average.
      snapshotPhases: {
        samples: perf.snapPhaseN,
        draw: phaseReport(perf.snapDraw, perf.snapPhaseN),
        upload: phaseReport(perf.snapUp, perf.snapPhaseN),
        read: phaseReport(perf.snapRead, perf.snapPhaseN),
        compare: phaseReport(perf.snapCmp, perf.snapPhaseN),
      },
      // Seen from outside the loop. A block the bot did not cause looks identical to one it did,
      // and only this counter separates them; inLast10s is what doctor() reads.
      longtasks: longTaskReport(),
      lockPhases: lockPhases(),
      // false means the page's CSP refused `new Function` and the in-script scan is in use.
      scanCompiled: !!scanCompiled,
      scanCompileError,
    };
  };

  surfaces();
  window.__fish = F;
  return { installed: F.version, ui: !!uiCanvas, game: !!gameCanvas };
})();

// @ts-check
/* session.js — pure session state machine for the AutoFish panel.
 * No DOM, no timers, no I/O: the panel feeds facts in and executes the actions out.
 * Browser global: AutoFishSession. CommonJS: require('./session.js').
 */
/**
 * @param {any} root
 * @param {() => AutoFishSessionApi} factory
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AutoFishSession = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /** @type {AutoFishSessionApi['DEFAULTS']} */
  var DEFAULTS = {
    mode: 'timed',
    durationMs: 60 * 60 * 1000,
    cooldownMs: 30 * 60 * 1000,
    dailyCapMs: 4 * 60 * 60 * 1000,
    hiddenStopMs: 2 * 60 * 1000,
    chain: false,
    window: { on: false, start: '21:00', stop: '23:00' }
  };

  /**
   * @param {Partial<SessionState>} [overrides]
   * @returns {SessionState}
   */
  function createState(overrides) {
    /** @type {SessionState} */
    var s = {
      mode: DEFAULTS.mode,
      phase: 'idle',
      durationMs: DEFAULTS.durationMs,
      cooldownMs: DEFAULTS.cooldownMs,
      dailyCapMs: DEFAULTS.dailyCapMs,
      hiddenStopMs: DEFAULTS.hiddenStopMs,
      chain: DEFAULTS.chain,
      window: { on: DEFAULTS.window.on, start: DEFAULTS.window.start, stop: DEFAULTS.window.stop },
      fishingMs: 0,
      todayMs: 0,
      carriedMs: 0,          // session time fished before the current local day began
      dayStartMs: 0,         // local midnight of the day todayMs belongs to
      startedAt: null,
      lastTickAt: null,
      pauseReason: null,
      pausedAt: null,
      hiddenSince: null,
      visibleSince: null,
      retryAt: null,
      retries: 0,
      seatOverrideUntil: null,
      giftSince: null,
      resultSince: null,
      stallSince: null,
      stallExhausted: false,   // the last cast-stall retry is spent; the panel owns the repair
      cooldownUntil: null,
      lastCatchAt: null,
      catchCount: 0,
      baseCatchCount: 0,     // catches already carried by a restored Flow run; a fresh core starts at 0
      errWindowAt: null,
      errCount: 0,
      errTotal: 0,
      stopReason: null,
      stalled: false,
      blindPauseMs: 0,       // deliberate pause time since the last prompt/dial
      blindPauseAt: null,    // start of a deliberate pause that is still open
      blindBubbleMs: null,
      blindDialMs: null,
      blindHiddenPause: false // this hidden episode was seen and credited by the reducer
    };
    if (overrides) {
      for (var k in overrides) {
        if (!Object.prototype.hasOwnProperty.call(overrides, k)) continue;
        if (k === 'window' && overrides.window) {
          s.window = { on: !!overrides.window.on, start: overrides.window.start, stop: overrides.window.stop };
        } else {
          /** @type {any} */ (s)[k] = /** @type {any} */ (overrides)[k];
        }
      }
    }
    return s;
  }

  /**
   * @param {SessionState} state
   * @returns {SessionState}
   */
  function clone(state) {
    /** @type {any} */
    var s = {};
    for (var k in state) if (Object.prototype.hasOwnProperty.call(state, k)) s[k] = /** @type {any} */ (state)[k];
    s.window = { on: state.window.on, start: state.window.start, stop: state.window.stop };
    return s;
  }

  /**
   * @param {number} at
   * @returns {number}
   */
  function minutesOfDay(at) {
    var d = new Date(at);
    return d.getHours() * 60 + d.getMinutes();
  }

  /**
   * @param {string} hhmm
   * @returns {number}
   */
  function parseClock(hhmm) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm));
    if (!m) return 0;
    return (Number(m[1]) % 24) * 60 + Number(m[2]);
  }

  /**
   * Is 'at' inside the configured clock window (local time)? A stop before start crosses midnight.
   * @param {ScheduleWindow | null | undefined} win
   * @param {number} at
   * @returns {boolean}
   */
  function withinWindow(win, at) {
    if (!win || !win.on) return true;
    var start = parseClock(win.start);
    var stop = parseClock(win.stop);
    var now = minutesOfDay(at);
    if (start === stop) return true;              // a 24h window, not an empty one
    if (start < stop) return now >= start && now < stop;
    return now >= start || now < stop;            // crosses midnight
  }

  /**
   * @param {SessionPhase} phase
   * @returns {boolean}
   */
  function isActive(phase) {
    return phase === 'running' || phase === 'paused' || phase === 'waiting';
  }

  /**
   * Local midnight for 'at'. A run can outlive the day it began, and only the time after this
   * instant belongs to the new day's cap.
   * @param {number} at
   * @returns {number}
   */
  function localDayStart(at) {
    var d = new Date(at);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  }

  /**
   * Credit [from, at] as fishing. The whole stretch is session time, but only its tail after local
   * midnight is today's, so one night that crosses midnight cannot spend two days' cap.
   * @param {SessionState} s
   * @param {number} from
   * @param {number} at
   * @returns {void}
   */
  function credit(s, from, at) {
    var delta = Math.max(0, at - from);
    if (!delta) return;
    var day = localDayStart(at);
    if (!s.dayStartMs) {
      s.dayStartMs = day;
    } else if (s.dayStartMs !== day) {
      // Everything fished before this midnight, plus the pre-midnight part of this stretch.
      s.carriedMs = (s.fishingMs || 0) + Math.max(0, Math.min(delta, day - from));
      s.dayStartMs = day;
    }
    s.fishingMs += delta;
  }

  /**
   * A paused run can cross midnight without fishing a frame; its carry still moves.
   * @param {SessionState} s
   * @param {number} at
   * @returns {void}
   */
  function rollDay(s, at) {
    var day = localDayStart(at);
    if (!s.dayStartMs) s.dayStartMs = day;
    else if (s.dayStartMs !== day) {
      s.carriedMs = s.fishingMs || 0;
      s.dayStartMs = day;
    }
  }

  /**
   * How much of the live session may spend the current day's cap.
   * @param {SessionState} s
   * @returns {number}
   */
  function todayFishingMs(s) {
    return Math.max(0, (s.fishingMs || 0) - (s.carriedMs || 0));
  }

  /**
   * @param {SessionState} s
   * @returns {boolean}
   */
  function isFlow(s) {
    return s.mode === 'flow';
  }

  /**
   * Explicit 0 means pause-only while hidden (never hard-stop); unset falls back to HIDDEN_STOP_MS.
   * @param {SessionState} s
   * @returns {number}
   */
  function hiddenLimitMs(s) {
    return typeof s.hiddenStopMs === 'number' ? s.hiddenStopMs : HIDDEN_STOP_MS;
  }

  /**
   * @param {SessionState} s
   * @param {number} at
   * @param {string | null | undefined} reason
   * @param {Record<string, unknown> | null} [diag]
   * @returns {SessionAction[]}
   */
  function stopSession(s, at, reason, diag) {
    if (s.phase === 'running' && s.lastTickAt != null) credit(s, s.lastTickAt, at);
    rollDay(s, at);
    // The session's minutes become today's minutes - but only the part fished after local midnight.
    // Keeping them in fishingMs meant a restart forgot them: the cap under-counted and the panel's
    // "today" dropped back to the base.
    var sessionMs = s.fishingMs;
    s.todayMs = (s.todayMs || 0) + todayFishingMs(s);
    s.fishingMs = 0;
    s.carriedMs = 0;
    // A schedule boundary is not a rest, and Flow mode never imposes a cooldown after Stop.
    var rest = !isFlow(s) && reason !== 'daily-cap' && reason !== 'window';
    s.phase = rest ? 'cooldown' : 'idle';
    s.cooldownUntil = rest ? at + s.cooldownMs : null;
    s.stopReason = reason || 'user';
    s.pauseReason = null;
    s.pausedAt = null;
    s.seatOverrideUntil = null;
    s.giftSince = null;
    s.resultSince = null;
    s.stallSince = null;
    s.stallExhausted = false;
    s.retryAt = null;
    s.lastTickAt = null;
    return [
      { type: 'stopCore' },
      { type: 'releaseWakeLock' },
      { type: 'sessionRow', reason: s.stopReason, minutes: Math.round(sessionMs / 60000), catches: s.catchCount, diag: diag || null },
      { type: 'persist' }
    ];
  }

  var NO_CATCH_MS = 10 * 60 * 1000;   // nothing bites for this long -> check the page
  var CAST_STALL_MS = 90 * 1000;       // post-catch, no prompt and no dial this long -> the cast never landed
  // cast-stall, player-block and profile-open share no-catch's bounded retry: pause, retry, then stop.
  /**
   * @param {PauseReason | null} reason
   * @returns {reason is 'no-catch' | 'cast-stall' | 'player-block' | 'profile-open'}
   */
  function retryable(reason) {
    return reason === 'no-catch' || reason === 'cast-stall' || reason === 'player-block' || reason === 'profile-open';
  }

  /**
   * Does this tick carry a prompt or a dial sighting fresh enough to end a cast-stall hold? The core
   * scans at ~4 Hz, so a live signal is a few hundred ms old at most; the 3 s window only absorbs
   * the panel's tick cadence, never a stale sighting from before the stall.
   * @param {Extract<SessionFact, { type: 'tick' }>} fact
   * @returns {boolean}
   */
  function signalReturned(fact) {
    return (typeof fact.sinceBubbleMs === 'number' && fact.sinceBubbleMs <= STALL_SIGNAL_MS) ||
      (typeof fact.sinceDialMs === 'number' && fact.sinceDialMs <= STALL_SIGNAL_MS);
  }

  var RETRY_DELAY_MS = 60 * 1000;
  var MAX_RETRIES = 3;
  var STALL_SIGNAL_MS = 3000;         // a prompt/dial this recent means the stall's cause is gone
  var HIDDEN_PAUSE_MS = 5000;         // the game freezes while the tab is hidden
  var HIDDEN_STOP_MS = 120 * 1000;
  var RESUME_AFTER_MS = 3000;         // stay back this long before trusting the tab again
  var ERR_WINDOW_MS = 60 * 1000;
  var ERR_LIMIT = 20;
  var SEAT_STOP_MS = 30 * 60 * 1000;   // an unseated character cannot bite; give up rather than sit there forever
  var GIFT_STOP_MS = 30 * 60 * 1000;   // an unopened gift box gates the prompt; do not wait forever
  var RESULT_STOP_MS = 10 * 60 * 1000; // a result that never arrives is not fishing: stop rather than hold forever
  var SEAT_OVERRIDE_MS = 15 * 1000;    // a Resume or retry runs this long despite the seat fact

  /**
   * A hold the user asked for, not a detector stall. Its time does not count as blindness.
   * @param {PauseReason | null} reason
   * @returns {boolean}
   */
  function deliberatePause(reason) {
    // A named hold. A result the game never sent is not a blind detector, so its time must not
    // count towards the blind warning either.
    return reason === 'hidden' || reason === 'user' || reason === 'seat' || reason === 'gift' || reason === 'focus' || reason === 'result-missing';
  }

  /**
   * @param {SessionState} s
   * @param {number} at
   * @returns {void}
   */
  function beginBlindPause(s, at) {
    if (s.blindPauseAt == null) s.blindPauseAt = at;
  }

  /**
   * @param {SessionState} s
   * @param {number} at
   * @returns {void}
   */
  function endBlindPause(s, at) {
    if (s.blindPauseAt == null) return;
    s.blindPauseMs = (s.blindPauseMs || 0) + Math.max(0, at - s.blindPauseAt);
    s.blindPauseAt = null;
  }

  /**
   * A new prompt or dial starts a fresh blind interval, so earlier deliberate pauses no longer count.
   * @param {SessionState} s
   * @param {Extract<SessionFact, { type: 'tick' }>} fact
   * @param {number} at
   * @returns {boolean} true when this tick brought a new prompt or dial sighting
   */
  function observeBlindSignals(s, fact, at) {
    var bubble = typeof fact.sinceBubbleMs === 'number' ? fact.sinceBubbleMs : null;
    var dial = typeof fact.sinceDialMs === 'number' ? fact.sinceDialMs : null;
    var fresh = (bubble != null && (s.blindBubbleMs == null || bubble < s.blindBubbleMs)) ||
                (dial != null && (s.blindDialMs == null || dial < s.blindDialMs));
    if (bubble != null) s.blindBubbleMs = bubble;
    if (dial != null) s.blindDialMs = dial;
    if (fresh) {
      s.blindPauseMs = 0;
      if (s.blindPauseAt != null) s.blindPauseAt = at;
    }
    return fresh;
  }

  /**
   * A new core has no pause history, even when a watchdog started it without a reducer action.
   * @param {SessionState} s
   * @returns {SessionState}
   */
  function clearBlindPause(s) {
    s.blindPauseMs = 0;
    s.blindPauseAt = null;
    s.blindBubbleMs = null;
    s.blindDialMs = null;
    s.blindHiddenPause = false;
    return s;
  }

  /**
   * @param {SessionState} s
   * @param {number} at
   * @param {PauseReason} reason
   * @returns {ReduceResult}
   */
  function paused(s, at, reason) {
    var wasDeliberate = deliberatePause(s.pauseReason);
    var willBeDeliberate = deliberatePause(reason);
    if (!wasDeliberate && willBeDeliberate) beginBlindPause(s, at);
    else if (wasDeliberate && !willBeDeliberate) endBlindPause(s, at);
    s.phase = 'paused';
    s.pauseReason = reason;
    s.pausedAt = at;
    s.lastTickAt = null;
    s.visibleSince = null;
    if (reason === 'hidden') s.blindHiddenPause = true;
    if (retryable(reason)) s.retryAt = at + RETRY_DELAY_MS;
    // 'seat', 'gift', 'result-missing' and 'cast-stall' are the pauses that must NOT stop the core:
    // the core is the only thing watching for the cast prompt (or the claim dialog, or the late
    // catch card) to come back, and it clears the fact when it does. Keeping it alive is only safe
    // if it cannot ACT while it waits: an unthrottled cast retry puts a line in the water, which
    // removes the prompt the pause is waiting for, so the two would wait forever (measured live
    // 2026-11-02: 69 retries, paused on seat, line out, no recovery). A gift box is the same shape.
    // A cast-stall is that shape in the other direction: the prompt the retry waits for can arrive
    // during the 60 s wait, and a stopped core could never see it (live 2026-12-01, 3.9.85: a REEL!
    // prompt on screen while the panel said "cast stalled — retrying" for a paused core).
    /** @type {SessionAction[]} */
    var actions = [];
    if (reason === 'seat' || reason === 'gift' || reason === 'result-missing' || reason === 'cast-stall') {
      if (reason === 'seat') { s.seatSince = at; s.giftSince = null; s.resultSince = null; s.stallSince = null; }
      else if (reason === 'gift') { s.giftSince = at; s.seatSince = null; s.resultSince = null; s.stallSince = null; }
      else if (reason === 'cast-stall') { s.stallSince = at; s.seatSince = null; s.giftSince = null; s.resultSince = null; }
      else { s.resultSince = at; s.seatSince = null; s.giftSince = null; s.stallSince = null; }
      actions.push({ type: 'holdCasts', on: true });
    } else {
      actions.push({ type: 'pauseCore' });
    }
    s.seatOverrideUntil = null;          // any new hold invalidates an earlier grace window
    if (reason === 'hidden') actions.push({ type: 'releaseWakeLock' });
    actions.push({ type: 'persist' });
    return { state: s, actions: actions };
  }

  /**
   * @param {SessionState} s
   * @param {number} at
   * @returns {ReduceResult}
   */
  function runningAgain(s, at) {
    var wasHold = s.pauseReason === 'seat' || s.pauseReason === 'gift' || s.pauseReason === 'result-missing' || s.pauseReason === 'cast-stall';
    if (deliberatePause(s.pauseReason)) endBlindPause(s, at);
    s.phase = 'running';
    s.pauseReason = null;
    s.pausedAt = null;
    s.retryAt = null;
    s.visibleSince = null;
    s.hiddenSince = null;
    s.seatSince = null;
    s.giftSince = null;
    s.stallSince = null;
    s.stallExhausted = false;
    s.lastTickAt = at;
    /** @type {SessionAction[]} */
    var actions = wasHold ? [{ type: 'holdCasts', on: false }] : [];
    return { state: s, actions: actions.concat([{ type: 'resumeCore' }, { type: 'wakeLock' }, { type: 'persist' }]) };
  }

  /**
   * @param {SessionState} s
   * @param {number} at
   * @param {Extract<SessionFact, { type: 'tick' }>} fact
   * @returns {ReduceResult}
   */
  function tickPaused(s, at, fact) {
    if (typeof fact.todayMs === 'number') s.todayMs = fact.todayMs;
    rollDay(s, at);
    // A user pause is an explicit hold: the tab coming back, a seat appearing or a catch landing
    // must not resume it behind the user's back. Only the Resume button (or a fresh Start) does.
    if (s.pauseReason === 'user') return { state: s, actions: [] };
    // A missing result is the game's own lock, not a temporary guard: no retry can clear it, and
    // the panel offers a reload. The core keeps watching (holdCasts) so a late result is still
    // seen; a bounded hold stops the session rather than sitting on it forever.
    if (s.pauseReason === 'result-missing') {
      // The game has not answered the last catch. The clock stays stopped - it is not fishing time -
      // but the core keeps watching, because a late card, prompt or dial is the only thing that can
      // clear the latch and a stopped core could never see one.
      if (!isFlow(s)) {
        if (s.window.on && !withinWindow(s.window, at)) return { state: s, actions: stopSession(s, at, 'window') };
        // The tick's todayMs is the pre-session base, so the hold must count its own fishing too -
        // the same sum the running branch uses, or the cap can never fire while held.
        if (typeof fact.todayMs === 'number' && s.todayMs + todayFishingMs(s) >= s.dailyCapMs) {
          return { state: s, actions: stopSession(s, at, 'daily-cap') };
        }
      }
      if (fact.resultMissing !== true) return runningAgain(s, at);
      if (s.resultSince != null && at - s.resultSince > RESULT_STOP_MS) {
        return { state: s, actions: stopSession(s, at, 'result-missing') };
      }
      return { state: s, actions: [] };
    }

    // A focus hold is a decision, not a guard: it takes over a hidden or seat pause before
    // those branches can resume or stop the run. The user hold above still wins.
    if (fact.focus) {
      if (s.pauseReason === 'focus') return { state: s, actions: [] };
      var wasHold = s.pauseReason === 'seat' || s.pauseReason === 'gift' || s.pauseReason === 'cast-stall';
      var focusPaused = paused(s, at, 'focus');
      s.seatSince = null;
      s.giftSince = null;
      s.stallSince = null;
      s.hiddenSince = null;
      if (wasHold) focusPaused.actions.unshift({ type: 'holdCasts', on: false });
      return focusPaused;
    }
    var visible = fact.visible !== false;
    if (s.pauseReason === 'hidden') {
      if (!visible) {
        if (s.hiddenSince == null) s.hiddenSince = at;
        var hiddenLimit = hiddenLimitMs(s);
        if (hiddenLimit > 0 && at - s.hiddenSince > hiddenLimit) return { state: s, actions: stopSession(s, at, 'hidden') };
        return { state: s, actions: [] };
      }
      if (s.visibleSince == null) { s.visibleSince = at; return { state: s, actions: [] }; }
      if (at - s.visibleSince >= RESUME_AFTER_MS) return runningAgain(s, at);
      return { state: s, actions: [] };
    }
    if (s.pauseReason === 'gift') {
      // The gift box gates the cast prompt, so this is the same shape as the seat hold: the
      // character's clock stops, the wall clock does not, and the core stays alive to clear it.
      if (!isFlow(s)) {
        if (s.window.on && !withinWindow(s.window, at)) {
          return { state: s, actions: stopSession(s, at, 'window') };
        }
        if (typeof fact.todayMs === 'number' && s.todayMs >= s.dailyCapMs) {
          return { state: s, actions: stopSession(s, at, 'daily-cap') };
        }
      }
      if (fact.gift === false) return runningAgain(s, at);
      // The hold escaped at 180 s: the box is still there and the bot will not press into it.
      // Stop now instead of waiting out the 30-minute backstop; the panel names the reason.
      if (fact.giftStuck === true) return { state: s, actions: stopSession(s, at, 'gift-blocked') };
      if (s.giftSince != null && at - s.giftSince > GIFT_STOP_MS) {
        return { state: s, actions: stopSession(s, at, 'gift-blocked') };
      }
      return { state: s, actions: [] };
    }
    if (s.pauseReason === 'seat') {
      // The character's clock stops, the wall clock does not: while the seat pause holds, the
      // schedule and the day's budget keep moving. Do not sit paused past a closed window or into a
      // cap that is already spent - that would resume straight into an immediate stop.
      if (!isFlow(s)) {
        if (s.window.on && !withinWindow(s.window, at)) {
          return { state: s, actions: stopSession(s, at, 'window') };
        }
        if (typeof fact.todayMs === 'number' && s.todayMs >= s.dailyCapMs) {
          return { state: s, actions: stopSession(s, at, 'daily-cap') };
        }
      }
      // still unseated: burn no time, but do not nag forever
      if (fact.seat === false) return runningAgain(s, at);
      if (s.seatSince != null && at - s.seatSince > SEAT_STOP_MS) {
        return { state: s, actions: stopSession(s, at, 'no-seat') };
      }
      return { state: s, actions: [] };
    }
    if (s.pauseReason === 'focus') {
      // A focus hold ends when the session does, never on a timer: the panel clears the fact.
      return runningAgain(s, at);
    }
    if (retryable(s.pauseReason)) {
      // A cast-stall hold keeps the core watching, so the prompt (or the dial) it was waiting for
      // can arrive while the session waits out its retry. Resuming on that sighting is the point of
      // the hold: the running branch then sees a live signal and the core is already acting on it.
      // The panel owns the spent budget. A tick that arrives while the repair is being decided
      // (or after the page is reloading) must not start another retry and turn one hand-off into a
      // loop; the repair clears the phase, so this only guards the same pause.
      if (s.pauseReason === 'cast-stall' && s.stallExhausted) return { state: s, actions: [] };
      // The hold stops the clock, the wall clock does not: do not resume into a boundary. This check
      // comes before the fresh-signal resume on purpose - a prompt arriving exactly as the window
      // closes must not start a tick that the next tick immediately stops.
      if (s.pauseReason === 'cast-stall' && !isFlow(s)) {
        if (s.window.on && !withinWindow(s.window, at)) {
          return { state: s, actions: stopSession(s, at, 'window') };
        }
        if (typeof fact.todayMs === 'number' && s.todayMs + todayFishingMs(s) >= s.dailyCapMs) {
          return { state: s, actions: stopSession(s, at, 'daily-cap') };
        }
      }
      if (s.pauseReason === 'cast-stall' && signalReturned(fact)) return runningAgain(s, at);
      if (s.retryAt != null && at >= s.retryAt) {
        if (s.retries >= MAX_RETRIES) {
          // Do not end the run here. A cast the game never answered is the one stall a reload can
          // repair, so the panel decides: with Auto-recover on it reloads and continues the same
          // run; otherwise it stops with the honest copy. Emit once, or every tick would reload.
          if (s.pauseReason === 'cast-stall') {
            if (s.stallExhausted) return { state: s, actions: [] };
            s.stallExhausted = true;
            return { state: s, actions: [{ type: 'stallExhausted' }] };
          }
          return { state: s, actions: stopSession(s, at, s.pauseReason) };
        }
        s.retries += 1;
        s.stallExhausted = false;
        s.lastCatchAt = at;
        // The seat fact can still be true because the watchdog saw a line already out, not a
        // standing character. A user Resume gets a grace window for exactly that reason; an
        // automatic retry needs one too, or its very next tick pauses on seat before the retry's
        // cast can bring the prompt back, leaving the seat probe to recover it a minute later.
        s.seatOverrideUntil = at + SEAT_OVERRIDE_MS;
        return runningAgain(s, at);
      }
    }
    return { state: s, actions: [] };
  }

  /**
   * @param {SessionState} state
   * @param {SessionFact} fact
   * @returns {ReduceResult}
   */
  function reduce(state, fact) {
    var s = clone(state);
    // A fact without an explicit clock used to fall back to 0, which made the next real tick credit
    // (now - 0) milliseconds of fishing time and stop the session as a daily-cap hit. Fall back to
    // the wall clock instead; every caller that cares passes its own at.
    var at = Number(fact.at) || Date.now();

    if (fact.type === 'config') {
      var patch = fact.patch || {};
      for (var k in patch) {
        if (!Object.prototype.hasOwnProperty.call(patch, k)) continue;
        if (k === 'window' && patch.window) {
          s.window = {
            on: patch.window.on === undefined ? s.window.on : !!patch.window.on,
            start: patch.window.start === undefined ? s.window.start : patch.window.start,
            stop: patch.window.stop === undefined ? s.window.stop : patch.window.stop
          };
        } else if (k === 'mode') {
          s.mode = patch.mode === 'flow' ? 'flow' : 'timed';
        } else {
          /** @type {any} */ (s)[k] = /** @type {any} */ (patch)[k];
        }
      }
      // Switching to Flow clears any timed cooldown or window wait so Start is immediately ready.
      if (isFlow(s) && (s.phase === 'cooldown' || s.phase === 'waiting')) {
        s.phase = 'idle';
        s.cooldownUntil = null;
        s.stopReason = null;
      }
      return { state: s, actions: [{ type: 'persist' }] };
    }

    if (fact.type === 'start') {
      if (isActive(s.phase)) return { state: s, actions: [] };
      if (!isFlow(s)) {
        if (s.cooldownUntil != null && at < s.cooldownUntil) {
          return { state: s, actions: [{ type: 'refuse', reason: 'cooldown' }] };
        }
        if (s.todayMs >= s.dailyCapMs) {
          return { state: s, actions: [{ type: 'refuse', reason: 'daily-cap' }] };
        }
      }
      // A Flow reload can continue the same run. The restored time is already in the local
      // budget, so it is carried rather than counted again as today's; only new fishing is.
      var restore = fact.restore && typeof fact.restore === 'object' ? fact.restore : null;
      s.fishingMs = restore ? Math.max(0, Number(restore.fishingMs) || 0) : 0;
      s.carriedMs = restore ? s.fishingMs : 0;
      s.dayStartMs = localDayStart(at);
      s.catchCount = restore ? Math.max(0, Number(restore.catchCount) || 0) : 0;
      // The new core's catch sequence starts at zero. Keep the restored catches as a base so the
      // first status tick cannot erase what Continue Flow just restored.
      s.baseCatchCount = s.catchCount;
      s.retries = 0;
      s.retryAt = null;
      s.errCount = 0;
      s.errWindowAt = null;
      s.errTotal = 0;
      s.pauseReason = null;
      s.pausedAt = null;
      clearBlindPause(s);
      s.seatOverrideUntil = null;
      s.giftSince = null;
      s.resultSince = null;
      s.stallSince = null;
      s.stallExhausted = false;
      s.hiddenSince = null;
      s.visibleSince = null;
      s.stopReason = null;
      s.startedAt = restore && typeof restore.startedAt === 'number' ? restore.startedAt : at;
      s.lastTickAt = at;
      s.lastCatchAt = at;
      if (!isFlow(s) && !withinWindow(s.window, at)) {
        s.phase = 'waiting';
        return { state: s, actions: [{ type: 'persist' }] };
      }
      s.phase = 'running';
      return {
        state: s,
        actions: [
          { type: 'startCore', maxMinutes: isFlow(s) ? 0 : Math.ceil(s.durationMs / 60000) + 2 },
          { type: 'wakeLock' },
          { type: 'persist' }
        ]
      };
    }

    if (fact.type === 'stop') {
      if (!isActive(s.phase)) return { state: s, actions: [] };
      return { state: s, actions: stopSession(s, at, fact.reason, fact.diag) };
    }

    if (fact.type === 'hidden-start') {
      // A new hidden episode. Do not clear the marker if the reducer is already inside the hidden
      // pause; only a fresh episode should hand the gap back to the visibility return.
      if (!(s.phase === 'paused' && s.pauseReason === 'hidden')) s.blindHiddenPause = false;
      return { state: s, actions: [] };
    }

    if (fact.type === 'hidden-return') {
      // If the reducer saw the hidden pause, it credits that pause on resume. The panel only fills
      // in a gap the reducer never saw (a throttled background tab). A user/seat/focus hold already
      // has its own pause credit, so it covers the gap as well.
      if (s.blindHiddenPause) return { state: s, actions: [] };
      var hiddenMs = Math.max(0, Number(fact.hiddenMs) || 0);
      var active = s.phase === 'running' || s.phase === 'paused';
      var covered = s.phase === 'paused' && deliberatePause(s.pauseReason);
      if (hiddenMs && active && !covered) s.blindPauseMs = (s.blindPauseMs || 0) + hiddenMs;
      return { state: s, actions: [] };
    }

    if (fact.type === 'pause') {
      // Pause is a hold, not a stop: the session, its length and today's budget all survive, and no
      // cooldown is started. Time up to this instant is credited; the hold itself is not fishing.
      if (s.phase !== 'running') return { state: s, actions: [] };
      if (s.lastTickAt != null) credit(s, s.lastTickAt, at);
      s.phase = 'paused';
      s.pauseReason = fact.reason === 'focus' ? 'focus' : 'user';
      if (deliberatePause(s.pauseReason)) beginBlindPause(s, at);
      s.pausedAt = at;
      s.lastTickAt = null;
      s.hiddenSince = null;
      s.visibleSince = null;
      s.seatSince = null;
      s.giftSince = null;
      s.retryAt = null;
      return { state: s, actions: [{ type: 'pauseCore' }, { type: 'releaseWakeLock' }, { type: 'persist' }] };
    }

    if (fact.type === 'resume') {
      if (s.phase !== 'paused') return { state: s, actions: [] };
      // Resume cannot deliver the game's missing result; it would re-pause on the next tick. Refuse
      // it explicitly so the panel can say to reload the game tab instead.
      if (s.pauseReason === 'result-missing') return { state: s, actions: [{ type: 'refuse', reason: 'result-missing' }] };
      rollDay(s, at);
      // Do not resume straight into a boundary: the next tick would stop the session immediately and
      // the user would see a resume that did nothing. The cap and the window are checked up front.
      if (!isFlow(s)) {
        if (s.todayMs + todayFishingMs(s) >= s.dailyCapMs) return { state: s, actions: [{ type: 'refuse', reason: 'daily-cap' }] };
        if (s.window.on && !withinWindow(s.window, at)) return { state: s, actions: [{ type: 'refuse', reason: 'window' }] };
      }
      if (deliberatePause(s.pauseReason)) endBlindPause(s, at);
      var fromSeat = s.pauseReason === 'seat';
      var fromHold = fromSeat || s.pauseReason === 'gift' || s.pauseReason === 'cast-stall';
      s.phase = 'running';
      s.pauseReason = null;
      s.pausedAt = null;
      // A hold is not a stretch without a bite: both the no-catch and cast-stall clocks start from
      // this, and leaving the pre-pause catch time here made the first tick after a long hold pause
      // again immediately (measured live 2026-11-24: resume, then pauseReason 'no-catch' 0.9 s later).
      s.lastCatchAt = at;
      s.retryAt = null;
      s.hiddenSince = null;
      s.visibleSince = null;
      s.seatSince = null;
      s.giftSince = null;
      s.stallSince = null;
      s.stallExhausted = false;
      // The seat fact comes from the core's own watchdog and can stay true while a line is already
      // out. Pausing again on the very next tick made Resume look broken; a short grace window lets
      // the user act (reel, or let the retry cast) before the seat hold is re-applied.
      s.seatOverrideUntil = fromSeat ? at + SEAT_OVERRIDE_MS : null;
      s.lastTickAt = at;
      /** @type {SessionAction[]} */
      var actions = fromHold ? [{ type: 'holdCasts', on: false }] : [];
      return { state: s, actions: actions.concat([{ type: 'resumeCore' }, { type: 'wakeLock' }, { type: 'persist' }]) };
    }

    if (fact.type === 'skip-cooldown') {
      // The cooldown is self-imposed, so it needs an escape hatch. The user still gets a confirmation
      // in the panel; this fact only clears the wait and lets the next start be a real start.
      if (s.phase !== 'cooldown') return { state: s, actions: [] };
      s.phase = 'idle';
      s.cooldownUntil = null;
      s.stopReason = null;
      return { state: s, actions: [{ type: 'persist' }] };
    }

    if (fact.type === 'tick') {
      var freshSignal = observeBlindSignals(s, fact, at);
      // The retry budget is per incident, not per session: a real prompt or dial proves the
      // game is responsive again, so old stalls must not make a later stall fatal. Leave retryAt
      // alone here; a scheduled retry still has to fire and will now resume with a zero budget.
      if (freshSignal && (s.phase === 'running' || s.phase === 'paused')) s.retries = 0;
      if (s.phase === 'cooldown') {
        if (s.cooldownUntil != null && at >= s.cooldownUntil) {
          // Optional chaining: rest, then run again, for an unattended night. It is still bounded
          // by the clock window and the daily cap, and a hidden tab never starts a run.
          var canChain = s.chain && fact.visible !== false && withinWindow(s.window, at) && (s.todayMs || 0) < s.dailyCapMs;
          if (canChain) {
            s.phase = 'running';
            s.cooldownUntil = null;
            s.stopReason = null;
            s.fishingMs = 0;
            s.carriedMs = 0;
            s.dayStartMs = localDayStart(at);
            s.catchCount = 0;
            s.retries = 0;
            s.errCount = 0;
            s.errTotal = 0;
            s.startedAt = at;
            s.lastTickAt = at;
            s.lastCatchAt = at;
            clearBlindPause(s);
            return {
              state: s,
              actions: [
                { type: 'startCore', maxMinutes: Math.ceil(s.durationMs / 60000) + 2 },
                { type: 'wakeLock' },
                { type: 'persist' }
              ]
            };
          }
          s.phase = 'idle';
          s.cooldownUntil = null;
          return { state: s, actions: [{ type: 'persist' }] };
        }
        return { state: s, actions: [] };
      }
      if (s.phase === 'waiting') {
        if (withinWindow(s.window, at)) {
          s.phase = 'running';
          s.startedAt = at;
          s.lastTickAt = at;
          clearBlindPause(s);
          return {
            state: s,
            actions: [
              { type: 'startCore', maxMinutes: Math.ceil(s.durationMs / 60000) + 2 },
              { type: 'wakeLock' },
              { type: 'persist' }
            ]
          };
        }
        return { state: s, actions: [] };
      }
      if (s.phase === 'paused') return tickPaused(s, at, fact);
      if (s.phase !== 'running') return { state: s, actions: [] };

      var visible = fact.visible !== false;
      if (typeof fact.todayMs === 'number') s.todayMs = fact.todayMs;

      // 0. a focus session is a hold the user asked for: credit the time fished so far, then stop
      // the clock and the core. Not retryable - nothing is broken, the player is focusing.
      if (fact.focus) {
        if (s.lastTickAt != null) credit(s, s.lastTickAt, at);
        return paused(s, at, 'focus');
      }

      // 1. the game only runs while the tab is visible: a hidden stretch is not fishing time
      if (!visible) {
        if (s.hiddenSince == null) s.hiddenSince = at;
        s.lastTickAt = at;
        var runHiddenLimit = hiddenLimitMs(s);
        if (runHiddenLimit > 0 && at - s.hiddenSince > runHiddenLimit) return { state: s, actions: stopSession(s, at, 'hidden') };
        if (at - s.hiddenSince > HIDDEN_PAUSE_MS) return paused(s, at, 'hidden');
        return { state: s, actions: [] };
      }
      s.hiddenSince = null;

      // 1a. A win-like attempt that never produced a catch card or a cast prompt leaves the game
      // waiting for its fishing result. It disables input until that result arrives, so no retry or
      // seat probe can help; pause the clock and the core with a distinct, non-retryable reason.
      if (fact.resultMissing === true) {
        if (s.lastTickAt != null) credit(s, s.lastTickAt, at);
        return paused(s, at, 'result-missing');
      }

      // 1b. a gift box gates the cast prompt: pause before crediting any time after it appeared,
      // and before the seat watchdog can misread the missing cast as a standing character. The
      // core stays alive with its casts held so it can open the box and claim the Town Key.
      if (fact.gift === true) {
        return paused(s, at, 'gift');
      }

      // 1c. not seated means the game will never offer a cast prompt: pause before crediting any
      // time, so an overnight session does not spend its budget waiting for a chair. A user Resume
      // buys a short grace window, so the same fact cannot re-pause the very next tick.
      if (fact.seat === true) {
        if (!(s.seatOverrideUntil != null && at < s.seatOverrideUntil)) return paused(s, at, 'seat');
      } else if (s.seatOverrideUntil != null) {
        s.seatOverrideUntil = null;      // seated again: the window has nothing left to override
      }

      // 1d. a stalled core is not fishing. The loop can lose its animation frames while the tab
      // still reads as visible (an occluded window), and the panel used to keep charging the budget
      // for frames that never happened - measured live 2026-10-28 at 10.7 minutes of silence.
      if (fact.stalled === true) {
        s.stalled = true;
        s.lastTickAt = at;                 // no credit: no frames, no fishing time
      } else {
        s.stalled = false;
        if (s.lastTickAt != null) credit(s, s.lastTickAt, at);
        s.lastTickAt = at;
      }

      // 2. catches (also the no-catch clock)
      if (typeof fact.catches === 'number') {
        var nextCatches = (s.baseCatchCount || 0) + fact.catches;
        if (nextCatches > s.catchCount) {
          s.lastCatchAt = at;
          // A landed fish is the strongest proof the game works; clear the incident budget so
          // the next unrelated stall gets its own retries instead of stopping a healthy run.
          s.retries = 0;
          s.retryAt = null;
          s.stallExhausted = false;
        }
        s.catchCount = nextCatches;
      }

      // 3. an error burst means the page changed under us
      if (typeof fact.errors === 'number') {
        var prevErr = s.errTotal || 0;
        if (fact.errors > prevErr) {
          if (s.errWindowAt == null || at - s.errWindowAt > ERR_WINDOW_MS) {
            s.errWindowAt = at;
            s.errCount = 0;
          }
          s.errCount += fact.errors - prevErr;
          if (s.errCount > ERR_LIMIT) return { state: s, actions: stopSession(s, at, 'errors') };
        }
        s.errTotal = fact.errors;
      }

      // 4. the clock window closing ends the session; 5. so does the daily cap; 6. duration.
      // Flow mode runs nonstop until manual Stop or a safety guard below.
      if (!isFlow(s)) {
        if (s.window.on && !withinWindow(s.window, at)) {
          return { state: s, actions: stopSession(s, at, 'window') };
        }
        if (typeof fact.todayMs === 'number' && s.todayMs + todayFishingMs(s) >= s.dailyCapMs) {
          return { state: s, actions: stopSession(s, at, 'daily-cap') };
        }

        // 6. duration
        if (s.fishingMs >= s.durationMs) {
          return { state: s, actions: stopSession(s, at, 'duration') };
        }
      }

      // 7. nothing has bitten in a while
      var sinceCatch = at - (s.lastCatchAt == null ? (s.startedAt || 0) : s.lastCatchAt);
      // A profile modal open over the game blocks prompts without stopping the clock: pause
      // with a named reason instead of burning the session as a generic no-catch.
      // a profile modal open over the game blocks prompts and swallows inputs: pause first,
      // before the tap-suppression backstop below ever gets its three fruitless taps
      if (fact.profileOpen === true) {
        return paused(s, at, 'profile-open');
      }
      if (fact.playerBlocked === true) {
        return paused(s, at, 'player-block');
      }
      // Post-catch, neither a prompt nor a dial for 90 s means the cast never landed
      // (missed reel, line out, or a modal swallowing inputs) — still short of the 10-minute
      // no-bite watchdog, so pause early with a distinct reason and the same bounded retry.
      if (sinceCatch > CAST_STALL_MS && sinceCatch <= NO_CATCH_MS &&
          typeof fact.sinceBubbleMs === 'number' && typeof fact.sinceDialMs === 'number' &&
          fact.sinceBubbleMs > CAST_STALL_MS && fact.sinceDialMs > CAST_STALL_MS) {
        return paused(s, at, 'cast-stall');
      }
      if (sinceCatch > NO_CATCH_MS) {
        if (s.retries >= MAX_RETRIES) return { state: s, actions: stopSession(s, at, 'no-catch') };
        return paused(s, at, 'no-catch');
      }
      return { state: s, actions: [] };
    }

    return { state: s, actions: [] };
  }

  /**
   * The panel owns the phase; the core owns the frames. A tick loop that threw before its dispatch
   * leaves the phase at `running` with a core that has stopped, and nothing used to revive it -
   * measured live 2026-11-24: `phase: running`, `fishingMs` no longer moving, core `running: false`.
   * This predicate is pure so the zombie case is testable without a page; panel.js asks it every
   * 5 s from a timer that is separate from the tick loop.
   * @param {SessionState | null | undefined} state
   * @param {CoreStatusLike | null | undefined} status
   * @returns {'revive' | null}
   */
  function coreGuard(state, status) {
    if (!state || state.phase !== 'running') return null;
    if (!status || typeof status.running !== 'boolean') return null;
    return status.running === false ? 'revive' : null;
  }

  var REVIVE_WINDOW_MS = 10 * 60 * 1000;   // rolling window for crash-loop accounting
  var REVIVE_CAP = 3;                      // restarts allowed inside it before the session stops
  var RELOAD_WINDOW_MS = 60 * 60 * 1000;   // rolling window for result-missing auto-reloads
  var RELOAD_CAP = 2;                      // page reloads allowed per hour before falling back manual

  /**
   * Prune timestamps older than `windowMs` and allow up to `cap` events per window.
   * @param {number[] | null | undefined} times
   * @param {number} now
   * @param {number} windowMs
   * @param {number} cap
   * @returns {ReviveGateResult}
   */
  function rollingGate(times, now, windowMs, cap) {
    /** @type {number[]} */
    var kept = [];
    (times || []).forEach(function (t) {
      if (typeof t === 'number' && now - t < windowMs) kept.push(t);
    });
    if (kept.length >= cap) return { allow: false, times: kept };
    kept.push(now);
    return { allow: true, times: kept };
  }

  /**
   * A core that keeps dying is not a liveness problem any more. Three restarts in ten minutes means
   * the game (or the page) is broken, and restarting it for hours hides that. The window is rolling
   * and times are pruned on every call; a refused revive is not recorded, so a stop at the cap keeps
   * the three timestamps that caused it. Pure, so the cap has a unit test.
   * @param {number[] | null | undefined} times
   * @param {number} now
   * @returns {ReviveGateResult}
   */
  function reviveGate(times, now) {
    return rollingGate(times, now, REVIVE_WINDOW_MS, REVIVE_CAP);
  }

  /**
   * Cap automatic `result-missing` reloads (2/hour) so an upstream outage never loops forever.
   * @param {number[] | null | undefined} times
   * @param {number} now
   * @returns {ReviveGateResult}
   */
  function reloadGate(times, now) {
    return rollingGate(times, now, RELOAD_WINDOW_MS, RELOAD_CAP);
  }

  var BLIND_WARN_MS = 3 * 60 * 1000;   // a detector this blind is not waiting for a bite

  /**
   * A blind detector is not a slow bite. doctor() names it after 45 s, but a real blind run pauses
   * as cast-stall at 90 s and keeps retrying, so this measures the silence itself: the newer of the
   * last prompt and the last dial, or the current core run when neither has been seen. The age is
   * capped at that run's own age (and the session's) because the core keeps `geoAt` across a new
   * session and a reload starts a fresh detector; without the cap, a dial from yesterday could make
   * a fresh run look blind at once. Deliberate user/seat/focus holds, and hidden gaps reported by the
   * panel's visibility return, are subtracted; cast-stall and no-catch are detector failures and
   * still count. A no-catch retry pauses the core between attempts (the core normally stays alive
   * but held, and may have stopped if it crashed), so a paused retry is an active run even when
   * `running` is false. Returns the raw silence age, or null; blindWarning applies the
   * three-minute boundary. Pure, so both the boundary and the raw age are testable.
   * @param {BlindFacts | null | undefined} s
   * @returns {number | null}
   */
  function blindSilence(s) {
    if (!s || s.stalled || s.visible === false) return null;
    var retryPause = s.phase === 'paused' &&
      (s.pauseReason === 'cast-stall' || s.pauseReason === 'no-catch');
    if (!s.running && !retryPause) return null;
    var active = s.phase === 'running' || retryPause;
    if (!active) return null;
    var sessionAge = typeof s.startedAt === 'number' && typeof s.now === 'number'
      ? s.now - s.startedAt : null;
    var runAge = typeof s.runAgeMs === 'number' ? s.runAgeMs : null;
    var cap = runAge != null ? runAge : sessionAge;
    if (sessionAge != null && cap != null) cap = Math.min(cap, sessionAge);
    /** @type {number[]} */
    var ages = [];
    if (typeof s.sinceBubbleMs === 'number') ages.push(s.sinceBubbleMs);
    if (typeof s.sinceDialMs === 'number') ages.push(s.sinceDialMs);
    var blindMs = ages.length ? Math.min.apply(null, ages) : cap;
    if (blindMs != null && cap != null) blindMs = Math.min(blindMs, cap);
    var pauseMs = typeof s.pauseMs === 'number' && isFinite(s.pauseMs) ? Math.max(0, s.pauseMs) : 0;
    if (blindMs != null) blindMs = Math.max(0, blindMs - pauseMs);
    return blindMs;
  }

  /**
   * The warning boundary: the same silence, or null while it is still a plausible bite wait.
   * @param {BlindFacts | null | undefined} s
   * @returns {number | null}
   */
  function blindWarning(s) {
    var blindMs = blindSilence(s);
    return blindMs != null && blindMs >= BLIND_WARN_MS ? blindMs : null;
  }

  return { DEFAULTS: DEFAULTS, MAX_RETRIES: MAX_RETRIES, CAST_STALL_MS: CAST_STALL_MS, createState: createState, reduce: reduce, withinWindow: withinWindow, parseClock: parseClock, coreGuard: coreGuard, reviveGate: reviveGate, reloadGate: reloadGate, blindSilence: blindSilence, blindWarning: blindWarning, clearBlindPause: clearBlindPause };
});

// @ts-check
/* layout.js — where the panel may sit so it never covers the fishing UI.
 * Pure geometry: no DOM. Browser global AutoFishLayout, CommonJS require('./layout.js').
 */
/**
 * @param {any} root
 * @param {() => AutoFishLayoutApi} factory
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AutoFishLayout = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MARGIN = 12;

  /**
   * @param {Rect | null | undefined} rect
   * @param {number} by
   * @returns {Rect | null}
   */
  function inflate(rect, by) {
    if (!rect) return null;
    return { x: rect.x - by, y: rect.y - by, w: rect.w + by * 2, h: rect.h + by * 2 };
  }

  /**
   * Strict overlap: rects that only share an edge do not intersect.
   * @param {Rect | null | undefined} a
   * @param {Rect | null | undefined} b
   * @returns {boolean}
   */
  function intersects(a, b) {
    if (!a || !b) return false;
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  }

  /**
   * @param {Array<Rect | null | undefined>} rects
   * @returns {Rect | null}
   */
  function unionRect(rects) {
    /** @type {Rect | null} */
    var out = null;
    for (var i = 0; i < rects.length; i++) {
      var r = rects[i];
      if (!r) continue;
      if (!out) { out = { x: r.x, y: r.y, w: r.w, h: r.h }; continue; }
      var x2 = Math.max(out.x + out.w, r.x + r.w);
      var y2 = Math.max(out.y + out.h, r.y + r.h);
      out.x = Math.min(out.x, r.x);
      out.y = Math.min(out.y, r.y);
      out.w = x2 - out.x;
      out.h = y2 - out.y;
    }
    return out;
  }

  /**
   * @param {Point} pos
   * @param {Size} size
   * @param {Size} viewport
   * @param {number} margin
   * @returns {Rect}
   */
  function clamp(pos, size, viewport, margin) {
    var maxX = Math.max(margin, viewport.w - size.w - margin);
    var maxY = Math.max(margin, viewport.h - size.h - margin);
    return {
      x: Math.min(Math.max(pos.x, margin), maxX),
      y: Math.min(Math.max(pos.y, margin), maxY),
      w: size.w,
      h: size.h
    };
  }

  /**
   * Choose a panel position. Returns { x, y, w, h } or the string 'pill'.
   * Candidate order: the preferred spot, the four corners, then the four sides of the
   * exclusion rect — first one that fits the viewport and clears the game wins.
   * @param {PlaceOpts} opts
   * @returns {PlaceResult}
   */
  function place(opts) {
    var size = { w: opts.panel.w, h: opts.panel.h };
    var viewport = opts.viewport;
    var margin = opts.margin == null ? MARGIN : opts.margin;
    // The game draws a HUD strip along the top; corners start below it so the panel does not cover
    // controls the player still needs to click.
    var topInset = opts.topInset || 0;
    var bottomInset = opts.bottomInset || 0;
    var top = margin + topInset;
    var exclude = opts.exclude || null;

    if (size.w + margin * 2 > viewport.w || size.h + margin * 2 > viewport.h) return 'pill';

    var right = viewport.w - size.w - margin;
    var bottom = Math.max(top, viewport.h - size.h - margin - bottomInset);
    // Top-left first: the game's coin and upgrade controls live in the top-right strip, and the
    // panel swallows pointer events, so parking over them would make them unclickable.
    /** @type {Point[]} */
    var corners = [
      { x: margin, y: top },
      { x: margin, y: bottom },
      { x: right, y: bottom },
      { x: right, y: top }
    ];

    /** @type {Point[]} */
    var candidates = [];
    if (opts.preferred) candidates.push({ x: opts.preferred.x, y: opts.preferred.y });
    candidates = candidates.concat(corners);
    if (exclude) {
      candidates.push({ x: exclude.x - size.w - margin, y: exclude.y });
      candidates.push({ x: exclude.x + exclude.w + margin, y: exclude.y });
      candidates.push({ x: exclude.x, y: exclude.y - size.h - margin });
      candidates.push({ x: exclude.x, y: exclude.y + exclude.h + margin });
    }

    for (var i = 0; i < candidates.length; i++) {
      var r = clamp(candidates[i], size, viewport, margin);
      if (r.x + r.w > viewport.w || r.y + r.h > viewport.h) continue;
      if (intersects(r, exclude)) continue;
      return r;
    }
    return 'pill';
  }

  return { MARGIN: MARGIN, inflate: inflate, intersects: intersects, unionRect: unionRect, place: place };
});

// @ts-check
/* panel.js — the AutoFish control panel, injected into the lofi.town page.
 *
 * Loaded by the bookmarklet (or the userscript) from fishserve. It pulls autofish.js, session.js
 * and layout.js from the same server if they are not already on the page, then renders a
 * shadow-DOM HUD that owns the session: start/stop, length, clock window, guards, wake lock.
 *
 * Nothing here talks to the game except through window.__fish.
 */
(function () {
  'use strict';

  if (window.__panel && window.__panel.mounted) return;

  // The server that served this file is the server we talk to. Deriving it from our own
  // <script src> means the bookmarklet can point at any port (WSL forwards Windows localhost
  // into the distro, and 8731 may already be taken on the Windows side).
  // null when the panel was inlined in the userscript: there is no server to talk to, and the
  // session clock must not depend on one. Only the bookmarklet path (a real <script src>) has one.
  var BASE = (function () {
    var s = /** @type {HTMLScriptElement | null} */ (document.currentScript);
    if (s && s.src) { try { return new URL(s.src).origin; } catch (e) { /* fall through */ } }
    return null;
  })();
  var PREF_KEY = 'autofish.prefs';
  var POS_KEY = 'autofish.panel';
  var LIVE_KEY = 'autofish.live';
  // The seat an auto-reload returns to. The routine lives in src/travel.js + autofish.js. It is a
  // validated setting, not a constant: '' means Off (no walk), and an unknown id is refused at both
  // ends rather than silently walking to another zone.
  var RETURN_SPOT_DEFAULT = 'vivid-swamp-marlins-rear';
  var returnSpotPref = RETURN_SPOT_DEFAULT;
  var BUDGET_KEY = 'autofish:budget:v1';
  var BUDGET_PREFIX = BUDGET_KEY + ':';
  var UPDATE_CACHE_KEY = 'autofish:update:v1';
  var UPDATE_CHECK_URL = 'https://api.github.com/repos/lowqualityloey/lofitown-autofishing-dist/releases/latest';
  var UPDATE_DOWNLOAD_URL = 'https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/latest/download/autofish.user.js';
  var UPDATE_TTL_MS = 6 * 3600 * 1000;
  var RELOAD_GUARD_KEY = 'autofish:reload-guard:v1';
  var BLIND_RELOAD_KEY = 'autofish:blind-reload:v1';
  // The Last run row is an aggregate store, not a second attempt log. Five receipts per profile,
  // written on pause/resume/stop/auto-reload transitions only. Same startedAt is one run across
  // any number of repairs, so a reload can never create a duplicate row.
  var RECEIPT_KEY_PREFIX = 'autofish:receipt:v1:';
  var RECEIPT_LIMIT = 5;
  // Keep the live transition buffer as bounded as the persisted copy; a long retry-heavy run must
  // not grow panel memory until it ends.
  var RECEIPT_EVENT_CAP = 80;
  /** @type {any[]} */
  var receiptRows = [];
  /** @type {any | null} */
  var receiptLatest = null;
  var receiptProfile = '';
  /** @type {any[]} */
  var receiptEvents = [];
  /** @type {any | null} */
  var receiptBest = null;
  /** @type {number | null} */
  var receiptRunStartedAt = null;
  /** @type {any | null} */
  var receiptOpenPause = null;
  var receiptBoxOpen = false;
  var speciesBoxOpen = false;
  var receiptStoreError = '';
  var RESULT_MISSING_RELOAD_GRACE_MS = 60000;   // long enough for a held run to recover on its own
  var TROPHY_DB = 'autofish:trophies:v1';
  var TROPHY_STORE = 'cards';
  var TROPHY_TTL_MS = 24 * 60 * 60 * 1000;
  var TROPHY_CAP = 40;
  // The list groups identical species+variant cards as xN, so a handful of copies is enough
  // history. Without this bound one common event fish could fill every slot.
  var TROPHY_GROUP_CAP = 3;
  var TICK_MS = 1000;
  var LB_IDLE_MS = 3000;
  var LB_BLUR_MS = 1500;
  var FLOW_RESUME_WINDOW_MS = 15 * 60 * 1000;
  var DEFAULT_CAPTURE_BASE = 'http://127.0.0.1:8731';

  /** @type {SessionState} */
  var state = /** @type {any} */ (null);
  var logScope = 'all';       // the rarity strip shows all-time or today
  var baseTodayMs = 0;        // fishing minutes already logged today before this session
  var budgetAt = 0;           // last periodic write of BUDGET_KEY
  var budgetDay = '';         // the local day BUDGET_KEY belongs to, for a rollover mid-run
  var banner = '';
  var bannerTone = '';        // '' | 'success'
  /** @type {number | null} */
  var bannerTimer = null;
  var clearConfirmUntil = 0;
  /** @type {number | null} */
  var clearConfirmTimer = null;
  var rareChimePref = false;
  var CHIME_TIER_KEYS = ['epic', 'legendary', 'secret', 'golden', 'shiny', 'halloween', 'christmas'];
  var CHIME_TIER_LABELS = {
    epic: 'Epic', legendary: 'Legendary', secret: 'Secret', golden: 'Golden',
    shiny: 'Shiny', halloween: 'Halloween', christmas: 'Christmas'
  };
  // The chips are seven items in a 244 px card. The full name lives in aria-label/title; the
  // visible label is the game's own three-letter tier shorthand, so no chip has to wrap.
  var CHIME_TIER_SHORT = {
    epic: 'EPI', legendary: 'LEG', secret: 'SEC', golden: 'GOL',
    shiny: 'SHI', halloween: 'HAL', christmas: 'CHR'
  };
  /** @type {Record<string, boolean>} */
  var rareChimeTiers = {};
  var rareChimeTiersStored = false;
  /** 60–180 percent. The game's own music is the reason a quiet motif is not a feature. */
  var chimeVolumePref = 100;
  CHIME_TIER_KEYS.forEach(function (kind) { rareChimeTiers[kind] = false; });
  /**
   * Migrate the old single boolean: on meant every motif, off meant silence. A stored tier map
   * wins once the owner has used the new grid.
   * @param {any} rawTiers
   * @param {boolean} legacyOn
   */
  function chimeTierPrefs(rawTiers, legacyOn) {
    var out = {};
    var map = rawTiers && typeof rawTiers === 'object' ? rawTiers : null;
    CHIME_TIER_KEYS.forEach(function (kind) { out[kind] = map ? !!map[kind] : !!legacyOn; });
    return out;
  }
  /** @param {boolean} master @param {Record<string, boolean>} tiers @param {string} kind */
  function chimeAllowed(master, tiers, kind) {
    return !!master && !!(tiers && tiers[kind]);
  }
  /** @type {any} */
  var audioCtx = null;
  /** @type {{ tag: string, url: string, checkedAt: number } | null} */
  var updateInfo = null;
  var updateChecking = false;
  var reloadBlocked = false;   // the 2/hour gate refused the auto-reload for the current hold
  var trophyCounts = { total: 0, missing: 0, Legendary: 0, Secret: 0, variant: 0, kept: 0, cap: TROPHY_CAP, slots: TROPHY_CAP, oldestAt: null, nextExpiryAt: null, evictAt: null };
  var trophyPopOpen = false;
  /** @type {{ card: HTMLElement, target: number, finish: () => void } | null} */
  var cardViewAnim = null;
  /** @type {ReturnType<typeof setTimeout> | null} */
  var cardViewTimer = null;
  /** True for the first list paint of one open, so rows animate in once and not per keystroke. */
  var trophyListFresh = false;
  var trophyFilter = 'all';
  var trophyQuery = '';
  var trophySort = 'newest';
  /** @type {string[]} */
  var trophyUrls = [];
  /** @type {any[]} */
  var trophyCurrentRows = [];
  var trophyLightboxOpen = false;
  var trophyLightboxSlide = '';
  var trophyLbHintSeen = false;
  /** @type {number | null} */
  var trophyLbHintTimer = null;
  /** @type {ReturnType<typeof setTimeout> | null} */
  var trophyLbCloseTimer = null;
  var trophyLightboxIdx = 0;
  var trophyLightboxRenderSeq = 0;
  /** @type {string | null} */
  var trophyLightboxUrl = null;
  /** @type {HTMLElement | null} */
  var trophyLightboxReturnEl = null;
  /** @type {number | null} */
  var trophyStatusTimer = null;
  /** @type {number | null} */
  var trophyLbIdleTimer = null;
  var trophyLbHover = false;
  var cleanConfirmUntil = 0;
  /** @type {number | null} */
  var cleanConfirmTimer = null;
  var trophyCleanBusy = false;
  /** @type {number | null} */
  var tickTimer = null;
  /** @type {number | null} */
  var placeTimer = null;
  var heartbeatAt = 0;
  var autoReloadAt = 0;       // a repair reload owns the next heartbeat; see writeHeartbeat()
  var diagSent = false;       // one UI frame per session, when a run never sees a prompt
  var diagAt = 0;
  /** @type {number | null} */
  var guardTimer = null;      // its own timer: a throw inside tick() must not also disable the check
  var TICK_GUARD_MS = 5000;
  var lastTickAt = 0;         // when tick() was last entered
  /** @type {number | null} */
  var hiddenAt = null;        // wall clock when the tab went hidden; visibility events survive timer throttling
  var tickErrors = 0;
  var lastTickError = '';
  var zombieRevives = 0;
  // The blind repair owns its own latch: a reload can take several timer ticks to navigate, and
  // the same warning must not dispatch a second stop or a second reload while it is in flight.
  var blindReloadBlocked = false;
  var dialRecalAt = 0;          // last forced dial recalibration (10 s throttle)
  var dialRecalFails = 0;       // consecutive recalibration failures in the current finding
  /** @type {any} */
  var lastBlindReload = null;
  var healthTickErrors = -1;   // tickErrors seen by the previous health check
  var panelErrorChecks = 0;    // consecutive health checks with a growing error count / dead tick
  /** @type {number[]} */
  var reviveTimes = [];       // rolling window for the crash-loop cap; an accepted Start clears it
  /** @type {StallEvidence | null} */
  var lastStall = null;       // the last paused cast-stall incident, kept after the hold and the stop
  var stallRecordedAt = 0;    // state.pausedAt of the incident already recorded
  /** @type {WakeLockSentinel | null} */
  var wakeSentinel = null;
  /** @type {Point | null} */
  var dragged = null;         // {x, y} once the user moved the panel
  /** @type {any} */
  var dragging = null;
  var placed = false;         // keep a clear position instead of snapping back when a card clears
  var collapsed = false;
  // The owner opened it. The game's zones can leave the layout no room, and that used to collapse
  // the panel again inside the same place() call - a pill that looks clickable and does nothing.
  // An overlapping panel the owner asked for beats a panel that refuses to open.
  var userExpanded = false;
  /** @type {HTMLDivElement | null} */
  var host = null;
  /** @type {ShadowRoot | null} */
  var root = null;
  /** @type {Record<string, any>} */
  var ui = {};

  /* ------------------------------------------------------------- deps ----- */

  /** @param {string} src @returns {Promise<void>} */
  function loadScriptFrom(src) {
    return new Promise(/** @param {(v?: void) => void} res */ function (res, rej) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = function () { res(); };
      s.onerror = function () { rej(new Error('cannot load ' + src)); };
      document.head.appendChild(s);
    });
  }

  /** One of our own files, from the server that served this panel. */
  function loadScript(name, url) {
    return loadScriptFrom(BASE + url + '?t=' + Date.now());
  }

  async function deps() {
    if (window.__fish && window.AutoFishSession && window.AutoFishLayout) return;
    if (!BASE) throw new Error('this panel has no server to load its dependencies from');
    if (!window.__fish) await loadScript('autofish', '/autofish.js');
    if (!window.AutoFishSession) await loadScript('session', '/session.js');
    if (!window.AutoFishLayout) await loadScript('layout', '/layout.js');
  }

  /* ------------------------------------------------------------ prefs ----- */

  function readJSON(key, fallback) {
    try { var v = JSON.parse(localStorage.getItem(key) || 'null'); return v || fallback; } catch (e) { return fallback; }
  }
  function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }

  /** The travel registry, or {} when this page has no travel module (a bare panel fetch). */
  function travelSpots() {
    try {
      var T = window.AutoFishTravel;
      return (T && T.SPOTS) ? T.SPOTS : {};
    } catch (e) { return {}; }
  }

  /** A known spot, or null. A saved pref or a reload heartbeat is data, not an instruction to walk
   * somewhere else: an unknown id must fail loudly, never fall back to another zone. */
  function resolveReturnSpot(id) {
    var spots = travelSpots();
    return (typeof id === 'string' && id && spots[id]) ? spots[id] : null;
  }

  function loadPrefs() {
    var p = readJSON(PREF_KEY, {});
    var prefs = {};
    prefs.mode = p.mode === 'flow' ? 'flow' : 'timed';
    ['durationMs', 'cooldownMs', 'dailyCapMs'].forEach(function (k) {
      if (typeof p[k] === 'number') prefs[k] = p[k];
    });
    if (p.window && p.window.start && p.window.stop) {
      prefs.window = { on: !!p.window.on, start: p.window.start, stop: p.window.stop };
    }
    prefs.resumeAfterReload = !!p.resumeAfterReload;
    prefs.autoRecover = p.autoRecover !== false;   // on by default: a stuck catch has no other exit
    // '' is a real choice (Off). Any other id must name a spot this build knows; an unknown value
    // is dropped back to the default here rather than walking the character to another zone.
    prefs.returnSpot = p.returnSpot === '' ? '' : (resolveReturnSpot(p.returnSpot) ? p.returnSpot : RETURN_SPOT_DEFAULT);
    var capOn = p.localCapture !== undefined ? !!p.localCapture : !!(p.postCatches || p.overnight);
    prefs.localCapture = capOn;
    prefs.postCatches = capOn;
    prefs.overnight = capOn;
    prefs.hideUpsell = !!p.hideUpsell;
    prefs.focusMode = !!p.focusMode;
    prefs.rareChime = !!p.rareChime;
    prefs.rareChimeTiers = chimeTierPrefs(p.rareChimeTiers, !!p.rareChime);
    prefs.rareChimeTiersStored = !!(p.rareChimeTiers && typeof p.rareChimeTiers === 'object');
    var chimeVol = Number(p.chimeVolume);
    prefs.chimeVolume = isFinite(chimeVol) ? Math.min(180, Math.max(60, Math.round(chimeVol / 5) * 5)) : 100;
    prefs.autoClaim = !!p.autoClaim;
    if (typeof p.overnightBase === 'string') prefs.overnightBase = p.overnightBase;
    if (typeof p.hiddenStopMs === 'number') prefs.hiddenStopMs = p.hiddenStopMs;
    prefs.chain = !!p.chain;
    if (p.profile) prefs.profile = String(p.profile);
    return prefs;
  }

  function savePrefs() {
    if (!window.__panel) window.__panel = {};
    var capOn = !!overnightPref;
    writeJSON(PREF_KEY, {
      mode: state.mode === 'flow' ? 'flow' : 'timed',
      durationMs: state.durationMs,
      cooldownMs: state.cooldownMs,
      dailyCapMs: state.dailyCapMs,
      hiddenStopMs: state.hiddenStopMs,
      chain: !!state.chain,
      window: state.window,
      resumeAfterReload: !!window.__panel.resumeAfterReload,
      autoRecover: autoRecoverOn(),
      returnSpot: returnSpotPref,
      localCapture: capOn,
      postCatches: capOn,
      overnight: capOn,
      hideUpsell: !!window.__panel.hideUpsell,
      focusMode: !!focusPref,
      rareChime: !!rareChimePref,
      rareChimeTiers: Object.assign({}, rareChimeTiers),
      chimeVolume: chimeVolumePref,
      autoClaim: !!autoClaimPref,
      overnightBase: captureBase || '',
      profile: (window.__fish && window.__fish.logProfile) ? window.__fish.logProfile() : 'default'
    });
  }

  /* ------------------------------------------------------------ budget ---- */
  /*
   * Today's fishing time and the cooldown are local facts, not server facts. They used to live
   * only in memory (cooldown) or only in fishserve's sessions.csv (today's minutes), so a reload
   * reset the cap to zero and skipped the cooldown entirely. The server is still written to, but
   * it is a mirror: the browser now knows the budget with or without it.
   */
  /** The budget follows the profile: two accounts in one browser must not share a daily cap. */
  function profileName() {
    try {
      var f = fish();
      return (f && f.logProfile) ? f.logProfile() : 'default';
    } catch (e) { return 'default'; }
  }

  /* ------------------------------------------------------------ receipts --- */

  /** The pure summarizer. A missing module degrades to no row, never to a page error. */
  function receiptApi() {
    return window.AutoFishReceipt || null;
  }

  function receiptKey(profile) {
    var api = receiptApi();
    if (api && api.keyFor) return api.keyFor(profile || profileName());
    return RECEIPT_KEY_PREFIX + (profile || profileName() || 'default');
  }

  /** Last completed receipt; an open draft is not a last run until it closes. */
  function setReceiptLatestFromRows() {
    receiptLatest = null;
    for (var i = 0; i < receiptRows.length; i++) {
      if (!receiptRows[i].open) { receiptLatest = receiptRows[i]; break; }
    }
  }

  /** Absent, malformed and oversized storage all read as an empty/short list. */
  function loadReceipts(profile) {
    receiptProfile = profile || profileName();
    receiptStoreError = '';
    /** @type {string | null} */
    var raw = null;
    try { raw = localStorage.getItem(receiptKey(receiptProfile)); } catch (e) { receiptStoreError = String((e && e.message) || e); }
    var api = receiptApi();
    receiptRows = api && api.normalizeList ? api.normalizeList(raw, RECEIPT_LIMIT) : [];
    setReceiptLatestFromRows();
  }

  /** Storage may be blocked or full; the panel keeps the in-memory list and says so once in Diagnostics. */
  function saveReceipts() {
    try {
      localStorage.setItem(receiptKey(receiptProfile), JSON.stringify(receiptRows));
      receiptStoreError = '';
      return true;
    } catch (e) {
      receiptStoreError = String((e && e.message) || e);
      return false;
    }
  }

  /** A fish only belongs to this run when it landed after the run's own start. */
  function updateReceiptBest(row) {
    if (!row || !state || !state.startedAt) return;
    var at = typeof row.t === 'number' ? row.t : Date.now();
    if (at < state.startedAt) return;
    var kg = typeof row.weightKg === 'number' && isFinite(row.weightKg) ? row.weightKg : null;
    if (kg == null && window.AutoFishLedger && window.AutoFishLedger.parseWeightKg) {
      try { kg = window.AutoFishLedger.parseWeightKg(row.weight); } catch (e) { kg = null; }
    }
    var api = receiptApi();
    if (!api) return;
    var candidate = {
      species: row.species || 'Unknown', rarity: row.rarity || null,
      weightKg: kg, weight: row.weight || null, at: at
    };
    receiptBest = api.merge(
      { startedAt: state.startedAt, endedAt: at, bestCatch: receiptBest, events: [], reloads: [] },
      { startedAt: state.startedAt, endedAt: at, bestCatch: candidate, events: [], reloads: [] }
    ).bestCatch;
  }

  function receiptExport() {
    try {
      var raw = fish() && fish().exportRun ? fish().exportRun() : null;
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  /** One shape for drafts and finals; the caller decides open/endedAt and the exact fishing time. */
  function buildReceipt(open, endedAt, session) {
    var api = receiptApi();
    if (!api || !api.summarize) return null;
    var exp = receiptExport();
    /** @type {FishStatus | null} */
    var status = null;
    try { status = fish() && fish().status ? fish().status() : null; } catch (e) { status = null; }
    var startedAt = (session && session.startedAt) || receiptRunStartedAt ||
      (exp && exp.startedAt ? Date.parse(exp.startedAt) : null);
    if (!startedAt) return null;
    var r = api.summarize({
      version: (fish() && fish().version) || (exp && exp.version) || null,
      profile: receiptProfile || profileName(),
      export: exp,
      session: {
        startedAt: startedAt,
        fishingMs: session && session.fishingMs != null ? session.fishingMs : 0,
        mode: (session && session.mode) || (state && state.mode),
        stopReason: (session && session.stopReason) || (state && state.stopReason),
      },
      endedAt: endedAt,
      events: receiptEvents.slice(),
      reloads: receiptEvents.filter(function (e) { return e.type === 'reload'; }),
      bestCatch: receiptBest,
      guard: guardDiag(),
      blind: blindDiag(),
      lastBlindReload: lastBlindReload,
      lastStall: lastStall,
      lastResultMissing: status ? (status.resultMissingAttempt || status.lastResultMissing) : null,
      open: !!open,
    });
    if (r) r.profile = receiptProfile || profileName();
    return r;
  }

  function receiptFishingMs(session) {
    var s = session || state;
    if (!s) return 0;
    var ms = typeof s.fishingMs === 'number' ? s.fishingMs : 0;
    if (s.phase === 'running' && s.lastTickAt != null) ms += Math.max(0, Date.now() - s.lastTickAt);
    return Math.max(0, ms);
  }

  function receiptNowSession() {
    return state ? {
      startedAt: state.startedAt, fishingMs: receiptFishingMs(state),
      mode: state.mode, stopReason: state.stopReason
    } : null;
  }

  /** Close the open pause bucket at a transition, never on a tick. */
  function closeReceiptPause(at) {
    if (!receiptOpenPause) return;
    receiptOpenPause.ms = Math.max(0, at - receiptOpenPause.at);
    receiptOpenPause = null;
  }

  function pushReceiptEvent(e) {
    receiptEvents.push(e);
    if (receiptEvents.length > RECEIPT_EVENT_CAP) {
      receiptEvents.splice(0, receiptEvents.length - RECEIPT_EVENT_CAP);
    }
  }

  function recordReceiptPause(at, reason) {
    closeReceiptPause(at);
    receiptOpenPause = { at: at, type: 'pause', reason: reason || 'other' };
    pushReceiptEvent(receiptOpenPause);
  }

  function recordReceiptResume(at) {
    closeReceiptPause(at);
    pushReceiptEvent({ at: at, type: 'resume', reason: null });
  }

  function recordReceiptReload(reason, outcome, continued, at) {
    closeReceiptPause(at);
    pushReceiptEvent({
      at: at || Date.now(), type: 'reload', reason: reason || 'unknown',
      outcome: outcome || 'reloaded', continued: continued !== false
    });
  }

  /** A navigation that throws must not leave the receipt claiming it reloaded. */
  function amendReceiptReload(outcome, continued, at) {
    for (var i = receiptEvents.length - 1; i >= 0; i--) {
      if (receiptEvents[i] && receiptEvents[i].type === 'reload') {
        receiptEvents[i].outcome = outcome;
        receiptEvents[i].continued = continued !== false;
        if (at) receiptEvents[i].at = at;
        break;
      }
    }
  }

  function persistReceiptDraft(at) {
    var api = receiptApi();
    if (!receiptRunStartedAt || !api) return;
    var r = buildReceipt(true, at || Date.now(), receiptNowSession());
    if (!r) return;
    receiptRows = api.upsert(receiptRows, r, RECEIPT_LIMIT);
    setReceiptLatestFromRows();
    saveReceipts();
  }

  function beginReceiptRun(startedAt, at) {
    if (!startedAt || receiptRunStartedAt === startedAt) return;
    /** @type {any} */
    var prior = null;
    for (var i = 0; i < receiptRows.length; i++) if (receiptRows[i].startedAt === startedAt) { prior = receiptRows[i]; break; }
    receiptEvents = prior && Array.isArray(prior.events) ? prior.events.slice() : [];
    receiptBest = prior ? prior.bestCatch : null;
    receiptRunStartedAt = startedAt;
    receiptOpenPause = null;
    // A run that was never resumed is still one stopped run. Close its draft when a new run begins,
    // rather than letting an invisible open row accumulate forever.
    var changed = false;
    for (var j = 0; j < receiptRows.length; j++) {
      if (receiptRows[j].open && receiptRows[j].startedAt !== startedAt) {
        receiptRows[j].open = false;
        receiptRows[j].stopReason = receiptRows[j].stopReason || 'reload';
        // A reload was recorded optimistically before navigation. If the next run has a different
        // start, the restored run did not continue: its last reload must say so, not "same run".
        var priorReloads = receiptRows[j].reloads || [];
        if (priorReloads.length) priorReloads[priorReloads.length - 1].continued = false;
        var priorEvents = receiptRows[j].events || [];
        for (var k = priorEvents.length - 1; k >= 0; k--) {
          if (priorEvents[k] && priorEvents[k].type === 'reload') {
            priorEvents[k].continued = false;
            break;
          }
        }
        changed = true;
      }
    }
    if (changed) saveReceipts();
  }

  /** The reducer says a run ended; the receipt finalizes once, with the exact pre-stop fishing time. */
  function finalizeReceipt(before, after, at) {
    if (!before || !before.startedAt) return;
    if (receiptRunStartedAt !== before.startedAt) beginReceiptRun(before.startedAt, at);
    closeReceiptPause(at);
    pushReceiptEvent({ at: at, type: 'stop', reason: (after && after.stopReason) || before.stopReason || 'user' });
    var fishingMs = receiptFishingMs(before);
    var api = receiptApi();
    if (!api) return;
    var r = buildReceipt(false, at, {
      startedAt: before.startedAt, fishingMs: fishingMs, mode: before.mode,
      stopReason: (after && after.stopReason) || before.stopReason || null
    });
    if (!r) return;
    receiptRows = api.upsert(receiptRows, r, RECEIPT_LIMIT);
    setReceiptLatestFromRows();
    saveReceipts();
    receiptRunStartedAt = null;
    receiptEvents = [];
    receiptBest = null;
    receiptOpenPause = null;
    markPanelDirty();
  }

  /** Observe only real phase changes; this is the one place transitions become receipt work. */
  function observeReceiptTransition(before, after, fact) {
    if (!before || !after) return;
    var at = Number(fact && fact.at) || Date.now();
    var wasActive = before.phase === 'running' || before.phase === 'paused' || before.phase === 'waiting';
    var isActive = after.phase === 'running' || after.phase === 'paused' || after.phase === 'waiting';
    if (after.startedAt && isActive && receiptRunStartedAt !== after.startedAt) {
      beginReceiptRun(after.startedAt, at);
      persistReceiptDraft(at);
    }
    if (wasActive && !isActive) { finalizeReceipt(before, after, at); return; }
    if (before.phase !== 'paused' && after.phase === 'paused') {
      recordReceiptPause(at, after.pauseReason);
      persistReceiptDraft(at);
    } else if (before.phase === 'paused' && after.phase === 'running') {
      recordReceiptResume(at);
      persistReceiptDraft(at);
    } else if (before.phase === 'paused' && after.phase === 'paused' && before.pauseReason !== after.pauseReason) {
      recordReceiptPause(at, after.pauseReason);
      persistReceiptDraft(at);
    }
  }
  function budgetKey() {
    var p = profileName();
    return p === 'default' ? BUDGET_KEY : BUDGET_PREFIX + p;
  }

  function loadBudget() {
    var b = readJSON(budgetKey(), null) || {};
    var today = dayKey();
    var ms = typeof b.ms === 'number' && isFinite(b.ms) ? b.ms : 0;
    if (b.day && b.day !== today) ms = 0;              // a new day starts at zero
    var cd = typeof b.cooldownUntil === 'number' && b.cooldownUntil > Date.now() ? b.cooldownUntil : null;
    return { day: today, ms: ms, cooldownUntil: cd };
  }

  /** The part of the live session that belongs to the current local day. A run that started before
   * midnight carries the rest; only today's share may spend today's cap or be stored under today. */
  function todaySessionMs() {
    return Math.max(0, (state.fishingMs || 0) - (state.carriedMs || 0));
  }

  function syncBudget() {
    if (!state) return;
    baseTodayMs = state.todayMs || 0;
    writeJSON(budgetKey(), {
      day: dayKey(),
      ms: Math.round((state.todayMs || 0) + todaySessionMs()),
      cooldownUntil: state.phase === 'cooldown' && state.cooldownUntil ? state.cooldownUntil : null
    });
  }

  /* ------------------------------------------------ cozier upsell hider --- */
  /*
   * A free account that joins a focus session gets a full-screen "Fish while you focus with
   * Cozier" modal. It cannot be dismissed — closing it re-mounts it within a second — and its
   * scrim covers the game canvas, so it also swallows every click meant for the water.
   *
   * Hiding it is COSMETIC ONLY. The game itself refuses the cast for a free account in a focus
   * session: measured 2026-10-28, 25+ minutes in-session with the modal hidden, real pointer
   * clicks and Space presses gave 0 dials, while the same bot fished normally outside a session.
   * What this buys is a clear view and working clicks while the session runs; it does not and
   * cannot restore focus fishing.
   *
   * The overlay root is React's own node and may be reused for other modals, so it is tagged only
   * while the upsell's description paragraph is actually on screen, and the tag is dropped again
   * as soon as it is gone. Off by default (pref `hideUpsell`).
   */
  var UPSELL_ID = 'focus-fishing-upgrade-description';
  var UPSELL_ATTR = 'data-autofish-upsell';
  var upsellOn = false;
  /** @type {number | null} */
  var upsellTimer = null;

  function upsellRoot() {
    var desc = document.getElementById(UPSELL_ID);
    if (!desc) return null;
    // display:none from our own tag would empty getClientRects() and make the sweep untag the root
    // it just tagged, i.e. show the modal again every 500 ms. A root we are hiding still counts.
    if (!desc.closest('[' + UPSELL_ATTR + ']') && !desc.getClientRects().length) return null;
    /** @type {HTMLElement | null} */
    var node = desc;
    /** @type {HTMLElement | null} */
    var top = null;
    while (node && node !== document.documentElement) {
      var style = getComputedStyle(node);
      if (style.position === 'fixed' && String(node.className || '').indexOf('inset-0') !== -1) top = node;
      node = node.parentElement;
    }
    return top;
  }

  function sweepUpsell() {
    var target = upsellRoot();
    var marked = document.querySelectorAll('[' + UPSELL_ATTR + ']');
    for (var i = 0; i < marked.length; i++) {
      if (marked[i] !== target) marked[i].removeAttribute(UPSELL_ATTR);
    }
    if (target && !target.hasAttribute(UPSELL_ATTR)) target.setAttribute(UPSELL_ATTR, '');
  }

  function renderUpsellToggle() {
    if (!ui.upsellToggle) return;
    ui.upsellToggle.textContent = upsellOn ? 'on' : 'off';
    ui.upsellToggle.style.color = upsellOn ? '#5ad18b' : '#9aa4ae';
    ui.upsellToggle.setAttribute('aria-pressed', upsellOn ? 'true' : 'false');
  }

  function setUpsellHidden(on) {
    upsellOn = !!on;
    if (window.__panel) window.__panel.hideUpsell = upsellOn;
    var css = document.getElementById('autofish-upsell-css');
    var marked = document.querySelectorAll('[' + UPSELL_ATTR + ']');
    if (upsellOn) {
      if (!css) {
        css = document.createElement('style');
        css.id = 'autofish-upsell-css';
        css.textContent = '[' + UPSELL_ATTR + ']{display:none!important}';
        document.head.appendChild(css);
      }
      sweepUpsell();
      if (!upsellTimer) upsellTimer = setInterval(sweepUpsell, 500);
    } else {
      if (upsellTimer) { clearInterval(upsellTimer); upsellTimer = null; }
      for (var i = 0; i < marked.length; i++) marked[i].removeAttribute(UPSELL_ATTR);
      if (css) css.remove();
    }
    renderUpsellToggle();
  }

  /* ---------------------------------------------- focus-session notice ---- */
  /*
   * The game publishes the session clock in the page title ("12:34 FOCUS | lofi.town") and drops it
   * when the session ends, so the title is the only signal a page script can see. It matters because
   * focus fishing is a Cozier perk: a free account can join a session and press Start, and the run
   * will look perfectly alive (presses climb, dials do not) while the game refuses every cast. Both
   * the bot and six hand inputs produced 0 dials in 25+ minutes on 2026-10-28.
   *
   * So the panel says it out loud instead of leaving the user to wonder. It does not refuse to
   * start: a Cozier subscriber can fish in a session, and the panel cannot read the account type.
   * The run watchdog already pauses after a run of no catches (pauseReason 'no-catch'), which keeps
   * a gated session from burning the whole budget.
   */
  var FOCUS_NOTE = 'focus session active — focus fishing needs Cozier, casts are refused; "Pause & hide in focus" (Session & guards) pauses the run and hides the prompt';

  function inFocusSession() {
    try { return /\bFOCUS\b/.test(document.title); } catch (e) { return false; }
  }

  /* ---------------------------------------------- focus mode (3.9.34) ---- */
  /*
   * The ask: stop fishing, run a focus session (solo or together), and do not see the REEL!/CAST!
   * bubble until the session ends. Two halves.
   *
   * The pause is exact: a 'focus' pause reason holds the clock and the core, is not retryable, and
   * only the toggle or the session ending lifts it (session.js).
   *
   * The bubble is painted into the game's canvas, so the only way to hide it is to erase its pixels
   * after the game draws them. 3.9.41 tries exactly that: while the hold is engaged the core clears
   * the prompt's rect in its post-render hook (gl scissor + clear), on the prompt's own canvas only.
   * Nothing is drawn over the game. Where the game merges the prompt into the world canvas the core
   * refuses - a clear there would leave a hole in the scenery - and the prompt stays visible, which
   * is the fallback. The hold itself is unchanged by any of this: it pauses, and the mask is only a
   * visual extra that can be dropped without touching the pause.
   */
  var focusOn = false;       // the hold is engaged right now
  var autoClaimPref = false; // D2: opt-in auto-claim of completed quests - off until the owner turns it on
  /** @type {Record<string, boolean>} */
  var claimDone = {};        // objectives already claimed this page-load (dedupe)
  /** @type {{ lastPass: any, log: any[] }} */
  var claimState = { lastPass: null, log: [] };
  /** @type {number | null} */
  var claimTimer = null;     // the 60 s claim scheduler, armed only while the pref is on
  var focusPref = false;     // the user's setting: pause in focus sessions. A session ending releases
                             // the hold; it must never change this, or the next session never engages.
  var focusSawSession = false;

  function renderFocusToggle() {
    if (!ui.focusToggle) return;
    ui.focusToggle.textContent = focusOn ? 'on' : 'off';
    ui.focusToggle.style.color = focusOn ? '#5ad18b' : '#9aa4ae';
    ui.focusToggle.setAttribute('aria-pressed', focusOn ? 'true' : 'false');
    renderFocusStatus();
  }

  /**
   * Say what the hide half is doing, without pretending. The core reports whether it can act on
   * this game layout at all; a merged world/UI canvas cannot be cleared without punching a hole in
   * the scenery, so the pause stays and the prompt is honestly still visible.
   */
  function renderFocusStatus() {
    if (!ui.focusStatus) return;
    if (!focusOn) {
      if (ui.focusStatus.className !== 'focus-status hide') ui.focusStatus.className = 'focus-status hide';
      if (ui.focusStatus.textContent !== '') ui.focusStatus.textContent = '';
      if (ui.focusStatus.hasAttribute('title')) ui.focusStatus.removeAttribute('title');
      return;
    }
    /** @type {any} */
    var pm = null;
    try { pm = (window.__fish && window.__fish.promptMask) ? window.__fish.promptMask() : null; } catch (e) { pm = null; }
    var line = 'prompt hidden';
    var tone = 'on';
    var title = 'the CAST!/REEL! bubble and the lure/bait icon are cleared on the game\'s sparse UI layer while this hold is on';
    if (pm && pm.reason === 'merged') {
      line = 'prompt visible — merged game layer';
      tone = 'warn';
      title = 'this game layout paints the prompt into the world canvas; hiding it would leave a hole in the scenery, so the pause stays and the prompt remains visible';
    } else if (pm && pm.eligible === false) {
      // The core has not found a usable UI layer yet. That is not proof the game merged its
      // canvases, so say what is actually known instead of claiming a merged layout.
      line = 'waiting for the game UI';
      tone = '';
      title = 'the game\'s UI canvas is not ready; the hold will hide the prompt when it finds one';
    } else if (pm && pm.on && !pm.hidden) {
      // The rects were found but their clear did not take (the canvas refused or threw), so the
      // prompt is still painted. Saying "prompt hidden" here would be a claim the panel cannot back up.
      line = 'prompt visible — the UI clear failed';
      tone = 'warn';
      title = 'the game UI layer was found, but clearing the prompt rects did not take effect; the pause stays and the prompt remains visible';
    } else if (!pm || !(pm.on || (pm.rects && pm.rects.length))) {
      line = 'waiting for the prompt';
      tone = '';
      title = 'the hold will hide the next CAST!/REEL! bubble and any sparse UI element it sees';
    }
    // This node is aria-live. A one-second render with the same state must not replace the text
    // node and make a screen reader announce the unchanged status again.
    if (ui.focusStatus.textContent !== line) ui.focusStatus.textContent = line;
    var nextClass = 'focus-status' + (tone ? ' ' + tone : '');
    if (ui.focusStatus.className !== nextClass) ui.focusStatus.className = nextClass;
    if (ui.focusStatus.title !== title) ui.focusStatus.title = title;
  }

  /**
   * Engage or release focus mode. opts.session records that the game's own session drove it, which
   * is what lets its end release the hold; a manual toggle stays until the user turns it off.
   */
  function setFocusMode(on, opts) {
    var o = opts || {};
    on = !!on;
    if (on === focusOn) return;
    focusOn = on;
    if (window.__panel) window.__panel.focusMode = on;
    if (on) {
      focusSawSession = !!o.session;
      if (state.phase === 'running') dispatch({ type: 'pause', at: Date.now(), reason: 'focus' });
      applyPromptMask();
    } else {
      focusSawSession = false;
      clearPromptMask();
      if (state.pauseReason === 'focus') dispatch({ type: 'resume', at: Date.now() });
    }
    renderFocusToggle();
    markPanelDirty();
  }

  /**
   * Called every tick: with the pref on, a session starting engages the hold; a session-driven hold
   * releases when it ends. A manual toggle is left alone in both directions.
   */
  function focusTick() {
    var session = inFocusSession();
    if (focusOn && session) focusSawSession = true;
    if (focusOn && focusSawSession && !session) setFocusMode(false);
    else if (!focusOn && session && focusPref) setFocusMode(true, { session: true });
    // The prompt can appear somewhere else between sessions, so the rect is refreshed every tick
    // while the hold is engaged. No rect (the detector has not seen one) means no mask at all.
    if (focusOn) applyPromptMask();
  }

  /**
   * Ask the core to erase the CAST!/REEL! bubble while the hold is engaged. The rect is the one the
   * detector already reports; the core refuses when the prompt shares the world canvas, because a
   * clear there would punch a hole in the scenery rather than reveal it.
   */
  function applyPromptMask() {
    // The core finds every element on every safe sparse UI layer itself - the prompt bubble and
    // the lure/bait button - so the panel only says "hide it while the hold is engaged", never where
    // it is.
    try { if (window.__fish && window.__fish.setPromptMask) window.__fish.setPromptMask({ resolve: true }); } catch (e) {}
  }

  function clearPromptMask() {
    try { if (window.__fish && window.__fish.setPromptMask) window.__fish.setPromptMask(null); } catch (e) {}
  }

  /* ------------------------------------------------- overnight capture ---- */
  /*
   * The night that died: the sampler was pasted into the console, the page reloaded, and the paste
   * went with it - data/runs jumps from 07:18Z to 15:01Z (2026-11-17), and the page's 250-row store
   * only reached back to 12:12Z, so 7 h 43 m of a 634-attempt run was never written down.
   *
   * So the setting lives here. mount() loads the sampler again whenever the page comes back, and a
   * line under the meters says whether it is armed, how many posts it has made and when it last
   * wrote one: an armed capture whose POSTs fail looks exactly like a quiet night otherwise.
   *
   * The sampler reads the page's __fish.exportRun() and posts back to the origin that served it, so
   * it has to come from that same fishserve. The bookmarklet path already knows the origin (BASE).
   * The inlined userscript has no server of its own, so it is told once and the address is kept
   * with the pref - a reload or a browser restart arms again without asking. The amber status line
   * asks for the address again, for a fishserve that moved.
   */
  var overnightPref = false;
  var captureBase = '';
  var captureState = 'off';     // off | arming | armed | error
  var captureError = '';
  var captureEditReady = false; // the amber line accepts a corrected address
  var captureDashReady = false; // the green armed line opens fishserve /dashboard
  var captureArming = false;    // one load in flight; a tick can ask again while it runs
  var captureRetryAt = 0;       // when the next self-heal attempt is due
  var captureRetries = 0;       // attempts since it was last healthy
  var CAPTURE_BACKOFF = [30000, 60000, 120000, 300000];
  // The sampler posts every five minutes, so two misses mean it is not writing. One constant
  // because the status line and the heal must agree on what "stale" means.
  var CAPTURE_STALE_MS = 11 * 60 * 1000;

  function captureStatus() {
    try { return window.__overnight ? window.__overnight.status() : null; } catch (e) { return null; }
  }

  /** The fishserve origin the sampler comes from, or '' when nothing has ever told this page. */
  function captureServer() {
    var base = String(captureBase || BASE || '').replace(/\/+$/, '');
    return /^https?:\/\/[^/]+:\d+$/.test(base) ? base : '';
  }

  function captureClearBackoff() {
    captureRetryAt = 0;
    captureRetries = 0;
  }

  function captureStale(st) {
    return !!(st && st.last && Date.now() - Date.parse(st.last.at) > CAPTURE_STALE_MS);
  }

  function syncCaptureUrl() {
    if (!window.__panel) window.__panel = {};
    var on = !!overnightPref;
    window.__panel.localCapture = on;
    window.__panel.overnight = on;
    window.__panel.postCatches = on;
    var server = BASE || captureServer();
    var post = (on && server) ? server + '/catch' : null;
    try { if (window.__fish && window.__fish.tune) window.__fish.tune({ logUrl: post }); } catch (e) {}
  }

  async function armOvernight() {
    if (captureArming) return false;     // the heal timer can come due while a load is in flight
    var server = captureServer();
    if (!server) {
      captureState = 'error';
      captureError = 'no address — click Local capture';
      renderCapture();
      return false;
    }
    var live = captureStatus();
    // A remount in the same page (the SPA can drop and rebuild the panel) must not stack a second
    // timer on the same run, and neither must a heal.
    if (live && !live.stopped) {
      captureState = 'armed';
      captureError = '';
      captureClearBackoff();
      renderCapture();
      return true;
    }
    captureArming = true;
    captureState = 'arming';
    captureError = '';
    renderCapture();
    try {
      // The sampler posts back to the origin that served it, not to a guessed port, so a fishserve
      // on another host or port is written where it was loaded from.
      window.__overnightBase = server;
      try {
        await loadScriptFrom(server + '/overnight.js?t=' + Date.now());
      } catch (e) {
        captureState = 'error';
        captureError = 'no answer at ' + server + ' — start "node fishserve.js", then retry; you can leave Local capture off';
        return false;
      }
      if (!captureStatus()) {
        // The sampler throws before it installs itself when __fish.exportRun is missing on the page.
        captureState = 'error';
        captureError = 'the sampler did not start — is the bot loaded on this page?';
        return false;
      }
      captureState = 'armed';
      captureClearBackoff();
      return true;
    } finally {
      captureArming = false;
      renderCapture();   // repaint with the flag down; the tick retries if this failed
    }
  }

  function disarmOvernight() {
    try { if (window.__overnight) window.__overnight.stop(); } catch (e) {}
    window.__overnight = null;
    captureState = 'off';
    captureError = '';
    captureClearBackoff();
    renderCapture();
  }

  /**
   * Show an in-panel Shadow DOM confirmation or text-input bar (replaces blocking OS prompt/confirm).
   * @param {{ msg: string, input?: boolean, value?: string, placeholder?: string, confirmLabel?: string, cancelLabel?: string, extraLabel?: string, danger?: boolean, onOk: (val: string) => void, onCancel?: () => void, onExtra?: () => void }} cfg
   */
  function showInlinePrompt(cfg) {
    if (!ui.inlinePrompt || !ui.inlinePromptMsg || !ui.inlinePromptIn || !ui.inlinePromptOk) return;
    ui.inlinePromptMsg.textContent = cfg.msg;
    ui.inlinePromptIn.classList.toggle('hide', !cfg.input);
    if (cfg.input) {
      ui.inlinePromptIn.value = cfg.value || '';
      ui.inlinePromptIn.placeholder = cfg.placeholder || '';
    }
    ui.inlinePromptOk.textContent = cfg.confirmLabel || 'OK';
    ui.inlinePromptOk.className = 'inline-prompt-btn ' + (cfg.danger ? 'danger' : 'ok');
    if (ui.inlinePromptCancel) ui.inlinePromptCancel.textContent = cfg.cancelLabel || 'Cancel';
    if (ui.inlinePromptExtra) {
      ui.inlinePromptExtra.textContent = cfg.extraLabel || '';
      ui.inlinePromptExtra.classList.toggle('hide', !cfg.extraLabel);
    }
    ui.inlinePromptOnOk = cfg.onOk;
    ui.inlinePromptOnCancel = cfg.onCancel || null;
    ui.inlinePromptOnExtra = cfg.onExtra || null;
    ui.inlinePrompt.classList.remove('hide');
    place();
    try {
      if (cfg.input) { ui.inlinePromptIn.focus(); ui.inlinePromptIn.select(); }
      else ui.inlinePromptOk.focus();
    } catch (e) {}
  }

  function hideInlinePrompt() {
    if (!ui.inlinePrompt) return;
    ui.inlinePromptOnOk = null;
    ui.inlinePromptOnCancel = null;
    ui.inlinePromptOnExtra = null;
    ui.inlinePrompt.classList.add('hide');
    place();
  }

  /** Ask the optional fishserve whether it is listening before the capture is armed. */
  async function probeCaptureServer(base) {
    if (!/^https?:\/\/[^/]+:\d+$/.test(base)) return false;
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { if (ctl) { try { ctl.abort(); } catch (e) {} } }, 2500) : null;
    try {
      var r = await fetch(base + '/overnight.js?probe=' + Date.now(), { cache: 'no-store', signal: ctl ? ctl.signal : undefined });
      return !!r.ok;
    } catch (e) {
      return false;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function openCapturePrompt(onDone) {
    var optional = 'You do not need Node.js to fish. Catch history is already local. The optional CSV/snapshot server needs Node and fishserve.js.';
    function ask(msg, value) {
      showInlinePrompt({
        msg: msg,
        input: true,
        value: value || DEFAULT_CAPTURE_BASE,
        placeholder: DEFAULT_CAPTURE_BASE,
        confirmLabel: 'Connect',
        extraLabel: 'Use default',
        onExtra: function () {
          if (ui.inlinePromptIn) { ui.inlinePromptIn.value = DEFAULT_CAPTURE_BASE; ui.inlinePromptIn.focus(); ui.inlinePromptIn.select(); }
        },
        onOk: async function (typed) {
          var base = String(typed == null ? '' : typed).trim().replace(/\/+$/, '');
          if (!/^https?:\/\/[^/]+:\d+$/.test(base)) {
            ask(optional + '\n\nThat is not a server address. Use a full http://host:PORT address, or leave Local capture off.', base);
            return;
          }
          if (!(await probeCaptureServer(base))) {
            ask('No server answered at ' + base + '. Start "node fishserve.js" in the AutoFish folder, then retry. You can leave Local capture off.\n\n' + optional, base);
            return;
          }
          captureBase = base;
          banner = '';
          onDone(base);
        }
      });
    }
    ask(optional, captureBase || DEFAULT_CAPTURE_BASE);
  }

  function editCaptureAddress() {
    if (BASE) return;                      // a served panel has only the origin that served it
    openCapturePrompt(function () {
      try { if (window.__overnight) window.__overnight.stop(); } catch (e) {}
      window.__overnight = null;
      captureState = 'off';
      captureError = '';
      captureClearBackoff();
      syncCaptureUrl();
      savePrefs();
      armOvernight();
      markPanelDirty();
    });
  }

  /**
   * The pref says on, so the sampler should be posting. When it is not - the script never came back
   * after a reload, fishserve was down when it did, or the last POST failed - fix it here instead of
   * waiting for someone to read a line under the meters at 3 a.m. A missing address is the one
   * exception: only the toggle can supply one, and a prompt nobody is looking at helps no one.
   *
   * A dead sampler is loaded again; a live one that cannot write is nudged with __overnight.now()
   * rather than stacked. Both wait on a backoff stamped before each attempt, so fishserve is asked
   * at most once per step (30 s at first, then 5 m) even while it is down. Called from tick(), not
   * render(): painting the panel must not start network work.
   */
  function healCapture() {
    if (!overnightPref || captureArming) return;
    if (!captureServer()) return;   // only the toggle can supply an address
    var st = captureStatus();
    var why = '';
    if (captureState === 'error') why = 'arm';
    else if (!st || st.stopped) why = 'dead';
    else if (st.lastError) why = 'post';
    else if (captureStale(st)) why = 'stale';
    if (!why) { captureClearBackoff(); return; }
    var now = Date.now();
    if (!captureRetryAt) { captureRetryAt = now + CAPTURE_BACKOFF[0]; return; }
    if (now < captureRetryAt) return;
    captureRetryAt = now + CAPTURE_BACKOFF[Math.min(captureRetries++, CAPTURE_BACKOFF.length - 1)];
    if (why === 'post' || why === 'stale') {
      // Its timer is still running, so forcing one snapshot retries the POST without loading a
      // second sampler over the first.
      try { if (window.__overnight) window.__overnight.now(); } catch (e) {}
      return;
    }
    armOvernight();
  }

  /** Eleven minutes is two missed five-minute posts: armed-but-dead, said out loud. */
  function renderCapture() {
    if (ui.captureToggle) {
      ui.captureToggle.textContent = overnightPref ? 'on' : 'off';
      ui.captureToggle.style.color = overnightPref ? '#5ad18b' : '#9aa4ae';
      ui.captureToggle.setAttribute('aria-pressed', overnightPref ? 'true' : 'false');
    }
    var st = captureStatus();
    var line = '';
    var tone = '';
    var armed = false;
    if (!overnightPref) {
      line = '';
    } else if (captureState === 'arming') {
      line = 'capture: loading the sampler from ' + (captureServer() || '?') + '…';
    } else if (captureState === 'error') {
      line = 'capture: ' + captureError;
      tone = 'warn';
    } else if (!st || st.stopped) {
      line = 'capture: the sampler is not running · re-arming';
      tone = 'warn';
    } else if (st.lastError) {
      line = 'capture armed · ' + st.posts + ' posted · last post failed: ' + st.lastError;
      tone = 'warn';
      armed = true;
    } else if (!st.last) {
      line = 'capture armed · first post in flight';
      tone = 'on';
      armed = true;
    } else {
      line = 'capture armed · ' + st.posts + (st.posts === 1 ? ' post' : ' posts') + ' · last ' +
        clockTime(st.last.at);
      if (captureStale(st)) { line += ' · stale (fishserve gone?)'; tone = 'warn'; }
      else tone = 'on';
      armed = true;
    }
    captureEditReady = !!(overnightPref && !BASE && tone === 'warn');
    captureDashReady = !!(overnightPref && armed && !captureEditReady && captureServer());
    if (captureDashReady) line += ' · ↗ dashboard';
    if (ui.captureLine) {
      ui.captureLine.textContent = line;
      ui.captureLine.className = 'capture' + (line ? '' : ' hide') + (tone ? ' ' + tone : '');
      ui.captureLine.title = overnightPref
        ? 'posts __fish.exportRun() to ' + (captureServer() || 'fishserve') + ' every five minutes; data/runs keeps one file per post' +
          (captureRetryAt ? '; retrying on a backoff (30 s to 5 m)' : '') +
          (captureEditReady ? '; click to change the fishserve address' : '') +
          (captureDashReady ? '; click to open overnight dashboard' : '')
        : 'sample this run every five minutes, and load the sampler again after a reload';
      ui.captureLine.style.cursor = (captureEditReady || captureDashReady) ? 'pointer' : '';
      if (captureEditReady || captureDashReady) {
        ui.captureLine.setAttribute('role', 'button');
        ui.captureLine.tabIndex = 0;
      } else {
        ui.captureLine.removeAttribute('role');
        ui.captureLine.tabIndex = -1;
      }
    }
    if (host) {
      if (!overnightPref) delete host.dataset.capture;
      else host.dataset.capture = armed ? (tone === 'warn' ? 'stale' : 'armed') : 'error';
    }
  }

  /* ------------------------------------------------------------ server ---- */

  function dayKey(d) {
    var p = function (n) { return String(n).padStart(2, '0'); };
    d = d || new Date();
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  async function loadToday() {
    // The local budget already answered; the server is only a mirror and may not exist at all.
    // An inlined userscript has no BASE of its own, so the address the owner gave "Overnight
    // capture" is the one server this page knows - the same fallback postSessionRow uses. Without
    // it the page wrote its session rows and never read them back, so a lost budget reset the day.
    // Rows carry a profile, so ask for this profile's day instead of summing every account.
    var local = baseTodayMs || 0;
    var origin = BASE || captureServer();
    if (!origin) return;
    try {
      var r = await fetch(origin + '/sessions?day=' + dayKey() + '&profile=' + encodeURIComponent(profileName()), { cache: 'no-store' });
      var j = await r.json();
      var server = (j.minutes || 0) * 60000;
      // Whichever knows about more fishing today wins; a failed fetch keeps the local budget.
      baseTodayMs = Math.max(local, server);
    } catch (e) { baseTodayMs = local; }
  }

  function postSessionRow(reason, minutes, catches, startedAt, note) {
    // fishserve is also where the overnight sampler posts. An inlined panel has no BASE of its own,
    // so the address the owner gave the capture is the one server this page knows; without it there
    // is nowhere to log and the local budget has to answer alone.
    var server = BASE || captureServer();
    if (!server) return;
    // Every profile logs its own row: sessions.csv ends with a profile column, so the morning
    // report can bound a named profile's night and loadToday() reads back only this profile.
    try {
      // The caller owns the start time: a reload row has no state.startedAt yet (mount has not run
      // a session), so the old || Date.now() fallback made every interrupted row claim to begin at
      // page load. Measured live 2026-11-21: started_at 05:08:07.212Z, logged 05:08:07.856Z.
      var started = new Date(startedAt || state.startedAt || Date.now()).toISOString();
      fetch(server + '/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ started_at: started, minutes: minutes, catches: catches, reason: reason, profile: profileName(), note: note || '' })
      }).then(function (r) {
        if (!r.ok) {
          banner = 'session log rejected the row';
          markPanelDirty();
        } else if (banner === 'session log offline — the session still works' || banner === 'session log rejected the row') {
          clearBannerState();
          markPanelDirty();
        }
      }).catch(function () { banner = 'session log offline — the session still works'; });
    } catch (e) { banner = 'session log offline — the session still works'; }
  }

  /**
   * Send one PNG of the game's UI layer to the local server. A run that pastes in the game but never
   * reacts is almost always looking at the wrong pixels; with the frame on disk the detector can be
   * corrected from what the game actually drew instead of from guesses.
   */
  function captureDiag(note) {
    if (!BASE) return;                       // no server: nothing to upload to, and no alarm to raise
    try {
      var f = fish();
      if (!f || !f.captureUI) { banner = 'this core cannot grab a frame'; return; }
      f.captureUI();
      setTimeout(function () {
        var shot = f._shot;
        if (typeof shot !== 'string' || shot.indexOf('data:image') !== 0) { banner = 'could not grab a frame to send'; return; }
        fetch(BASE + '/diag', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ note: note, png: shot, stats: f.stats, viewport: [window.innerWidth, window.innerHeight], dpr: window.devicePixelRatio })
        }).then(function (r) { banner = r.ok ? 'sent a game frame to ' + BASE + ' for diagnosis' : 'diagnosis upload was rejected'; })
          .catch(function () { banner = 'diagnosis upload failed (fishserve offline?)'; });
      }, 400);
    } catch (e) { banner = 'diagnosis failed: ' + ((e && e.message) || e); }
  }

  /* ---------------------------------------------------------- actions ----- */

  /** @returns {FishApi} */
  function fish() { return /** @type {FishApi} */ (/** @type {unknown} */ (window.__fish)); }

  /** The session's hold on a result the game never sent. The panel's chip, banner, primary
   * action and reload all key off this one fact: a stale core latch on an idle, seat-paused or
   * finished run is not a held clock, and saying it is was the lie 3.9.85 shipped. The short
   * window before the reducer has seen a new latch keeps Resume; the reducer refuses it with the
   * honest reason, which is a better answer than a reload the button did not name. */
  function resultMissingNow() {
    return !!(state && state.phase === 'paused' && state.pauseReason === 'result-missing');
  }

  /** Auto-recover is on unless the owner turned it off. One owner for that default: the reload,
   * the banner tail, the toggle and the saved pref all read it instead of re-spelling `=== false`. */
  function autoRecoverOn() {
    return !(window.__panel && window.__panel.autoRecover === false);
  }

  /** The reducer's retry budget, read from its one source so the copy and the behavior cannot
   * disagree about how many attempts a cast stall gets. */
  function stallRetryMax() {
    var api = window.AutoFishSession;
    return api && typeof api.MAX_RETRIES === 'number' && api.MAX_RETRIES > 0 ? api.MAX_RETRIES : 3;
  }

  /** The stall threshold the reducer uses, for the banner copy. */
  function castStallMs() {
    var api = window.AutoFishSession;
    return api && typeof api.CAST_STALL_MS === 'number' && api.CAST_STALL_MS > 0 ? api.CAST_STALL_MS : 90000;
  }

  /** Which build this tab is running. The bundle stamps __fish.version from package.json. */
  function versionLabel() {
    var api = fish();
    var v = api && api.version;
    if (!v) return '';
    return v === 'dev' ? 'dev' : 'v' + v;
  }

  /* --------------------------------------------------- update check badge ---- */

  function parseSemver(v) {
    var m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(v || '').trim());
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
  }

  function isNewerVer(remoteTag, localTag) {
    if (!remoteTag || !localTag || localTag === 'dev') return false;
    var r = parseSemver(remoteTag);
    var l = parseSemver(localTag);
    if (!r || !l) return false;
    for (var i = 0; i < 3; i++) {
      if (r[i] > l[i]) return true;
      if (r[i] < l[i]) return false;
    }
    return false;
  }

  function renderVerBadge() {
    if (!ui.ver) return;
    var api = fish();
    var local = (api && api.version) || '';
    var hasUpdate = !BASE && updateInfo && isNewerVer(updateInfo.tag, local);
    if (hasUpdate && updateInfo) {
      ui.ver.setAttribute('href', updateInfo.url || UPDATE_DOWNLOAD_URL);
      ui.ver.className = 'ver update';
      ui.ver.title = 'Update available: ' + versionLabel() + ' → ' + updateInfo.tag + ' — opens the install/update page';
      ui.ver.setAttribute('aria-label', 'Update AutoFish from ' + versionLabel() + ' to ' + updateInfo.tag);
      ui.ver.removeAttribute('aria-disabled');
      ui.ver.tabIndex = 0;
      // At 264px a six-character target (for example 3.9.85) pushes the minimize button out of
      // the header. The visible label stays short; the target lives in title/aria-label above.
      if (ui.verLabel) ui.verLabel.textContent = 'Update';
    } else {
      ui.ver.removeAttribute('href');
      ui.ver.className = 'ver';
      ui.ver.title = 'build ' + (local || 'unknown');
      ui.ver.setAttribute('aria-disabled', 'true');
      ui.ver.removeAttribute('aria-label');
      ui.ver.tabIndex = -1;
      if (ui.verLabel) ui.verLabel.textContent = versionLabel();
    }
  }

  async function checkForUpdate(force) {
    if (BASE || updateChecking || typeof fetch !== 'function') return;
    var cached = readJSON(UPDATE_CACHE_KEY, null);
    if (!force && cached && cached.tag && cached.checkedAt && Date.now() - cached.checkedAt < UPDATE_TTL_MS) {
      updateInfo = cached;
      renderVerBadge();
      return;
    }
    updateChecking = true;
    try {
      var res = await fetch(UPDATE_CHECK_URL, { headers: { Accept: 'application/vnd.github+json' } });
      if (!res || !res.ok) return;
      var data = await res.json();
      if (!data || !data.tag_name) return;
      var downloadUrl = UPDATE_DOWNLOAD_URL;
      if (Array.isArray(data.assets)) {
        for (var i = 0; i < data.assets.length; i++) {
          var a = data.assets[i];
          if (a && a.name === 'autofish.user.js' && a.browser_download_url) {
            downloadUrl = a.browser_download_url;
            break;
          }
        }
      }
      updateInfo = { tag: String(data.tag_name), url: downloadUrl, checkedAt: Date.now() };
      writeJSON(UPDATE_CACHE_KEY, updateInfo);
      renderVerBadge();
    } catch (e) { /* network/CSP failures stay quiet */ } finally {
      updateChecking = false;
    }
  }

  /* ---------------------------------------------- Web Audio catch chimes ---- */
  /**
   * One short, soft motif per tier. The old gate sounded on plain Rare and missed Epic; the
   * optional bass/shimmer/partial layers are deliberately quiet. The compressor below is the
   * ceiling, not a loudness feature. Step and tail are seconds; partials are simultaneous overtones.
   * @type {Record<string, {
   *   wave: OscillatorType, notes: number[], step: number, tail: number, gain: number,
   *   cutoff?: number, detune?: number,
   *   bass?: { freq: number, gain: number },
   *   shimmer?: { freq: number, at: number, gain: number },
   *   echo?: { detune: number, gain: number },
   *   partials?: Array<{ mul: number, gain: number, tail?: number }>
   * }>}
   */
  var CHIME_PROFILES = {
    epic:      { wave: 'triangle', notes: [659.25, 987.77], step: 0.10, tail: 0.38, gain: 0.052, cutoff: 5200, shimmer: { freq: 1318.51, at: 0.04, gain: 0.010 } },
    legendary: { wave: 'triangle', notes: [880.00, 1108.73, 1318.51], step: 0.085, tail: 0.55, gain: 0.058, cutoff: 5000, bass: { freq: 440.00, gain: 0.018 } },
    secret:    { wave: 'sine', notes: [587.33, 698.46, 880.00, 1046.50], step: 0.095, tail: 0.50, gain: 0.050, cutoff: 4600 },
    golden:    { wave: 'triangle', notes: [783.99, 987.77, 1174.66], step: 0.075, tail: 0.62, gain: 0.052, cutoff: 5000, bass: { freq: 392.00, gain: 0.018 } },
    shiny:     { wave: 'sine', notes: [1174.66, 1760.00], step: 0.09, tail: 0.30, gain: 0.038, cutoff: 7000, detune: 5, echo: { detune: -5, gain: 0.012 } },
    // A low minor toll with a quiet high shimmer and inharmonic bell partials: haunted, not harsh.
    halloween: {
      wave: 'sine', notes: [329.63, 440.00, 523.25], step: 0.16, tail: 0.68, gain: 0.040, cutoff: 2800,
      bass: { freq: 110.00, gain: 0.012 }, shimmer: { freq: 1046.50, at: 0.12, gain: 0.005 },
      partials: [{ mul: 2.01, gain: 0.006, tail: 0.55 }, { mul: 3.01, gain: 0.003, tail: 0.45 }]
    },
    // A bright E5–C5 doorbell with octave/fifth overtones and a short echo: festive bells.
    christmas: {
      wave: 'sine', notes: [659.25, 523.25], step: 0.20, tail: 0.65, gain: 0.045, cutoff: 6000,
      bass: { freq: 130.81, gain: 0.012 }, echo: { detune: 4, gain: 0.009 },
      partials: [{ mul: 2, gain: 0.007, tail: 0.50 }, { mul: 3, gain: 0.0035, tail: 0.40 }]
    }
  };

  function isEventRarity(rarity) {
    return rarity === 'Halloween' || rarity === 'Christmas';
  }

  /**
   * Which motif a catch earns. Golden and shiny are evaluated before the base tier: the variant
   * is the rare part. Plain Rare/Uncommon/Common stay silent by design.
   * @returns {string | null}
   */
  function chimeKindFor(row) {
    if (!row) return null;
    if (row.golden) return 'golden';
    if (row.rarity === 'Secret') return 'secret';
    if (row.rarity === 'Legendary') return 'legendary';
    if (row.rarity === 'Halloween') return 'halloween';
    if (row.rarity === 'Christmas') return 'christmas';
    if (row.shiny) return 'shiny';
    if (row.rarity === 'Epic') return 'epic';
    return null;
  }

  /** Eviction protection is deliberately narrower than the chime gate: Epics may evict first. */
  function isProtectedTrophyRow(row) {
    if (!row) return false;
    return row.rarity === 'Legendary' || row.rarity === 'Secret' ||
      isEventRarity(row.rarity) || !!row.shiny || !!row.golden;
  }

  function isTrophyCatchRow(row) {
    if (!row) return false;
    return row.rarity === 'Epic' || row.rarity === 'Legendary' || row.rarity === 'Secret' ||
      isEventRarity(row.rarity) || !!row.shiny || !!row.golden;
  }

  /*
   * The alternates. The owner's complaint was measurable in the old profiles: Shiny was the
   * quietest motif in the set (gain 0.038, two short notes, tail 0.30), Epic had no body under it,
   * and Christmas was a soft doorbell rather than bells. These keep the same gentle wave set and
   * low-pass ceiling, and add three things the renderer now supports: a slower attack for a swell,
   * inharmonic strikes for jingle harmonics, and a longer tail where the sound needs to ring.
   */
  var CHIME_PROFILES_ALT = {
    epic: {
      wave: 'triangle', notes: [659.25, 987.77, 1318.51], step: 0.115, tail: 1.10, gain: 0.070, cutoff: 5600,
      attack: 0.055, bass: { freq: 82.41, gain: 0.024 },
      partials: [{ mul: 2, gain: 0.010, tail: 0.80 }, { mul: 3, gain: 0.005, tail: 0.60 }],
      strikes: [{ freq: 2637.02, at: 0.26, tail: 0.34, gain: 0.010, wave: 'sine' }],
    },
    shiny: {
      wave: 'sine', notes: [1318.51, 1760.00, 2637.02], step: 0.075, tail: 0.55, gain: 0.062, cutoff: 9000,
      detune: 4, echo: { detune: -6, gain: 0.020 },
      partials: [{ mul: 2.01, gain: 0.010, tail: 0.60 }, { mul: 2.99, gain: 0.006, tail: 0.45 }, { mul: 4.01, gain: 0.003, tail: 0.35 }],
      shimmer: { freq: 3520.00, at: 0.10, gain: 0.006 },
      strikes: [
        { freq: 3520.00, at: 0.00, tail: 0.18, gain: 0.006, wave: 'sine' },
        { freq: 3520.00, at: 0.19, tail: 0.16, gain: 0.005, wave: 'sine' },
      ],
    },
    christmas: {
      wave: 'sine', notes: [659.25, 523.25], step: 0.22, tail: 0.80, gain: 0.058, cutoff: 7600,
      bass: { freq: 130.81, gain: 0.014 }, echo: { detune: 5, gain: 0.014 },
      partials: [{ mul: 2, gain: 0.010, tail: 0.60 }, { mul: 3, gain: 0.005, tail: 0.45 }],
      // Three jingle bursts of inharmonic high partials, then the warm E5→C5 bell over them.
      strikes: [
        { freq: 2093.00, at: 0.00, tail: 0.16, gain: 0.017, wave: 'sine' },
        { freq: 2637.02, at: 0.045, tail: 0.14, gain: 0.013, wave: 'sine' },
        { freq: 3135.96, at: 0.090, tail: 0.12, gain: 0.009, wave: 'sine' },
        { freq: 2093.00, at: 0.25, tail: 0.16, gain: 0.014, wave: 'sine' },
        { freq: 2637.02, at: 0.295, tail: 0.14, gain: 0.011, wave: 'sine' },
        { freq: 3135.96, at: 0.340, tail: 0.12, gain: 0.008, wave: 'sine' },
        { freq: 2093.00, at: 0.55, tail: 0.16, gain: 0.012, wave: 'sine' },
        { freq: 2637.02, at: 0.595, tail: 0.14, gain: 0.009, wave: 'sine' },
      ],
    },
  };

  /** The permanent voice set: the brighter alternates where they exist, the shipped motif otherwise. */
  function chimeVoice(kind) {
    if (CHIME_PROFILES_ALT[kind]) return CHIME_PROFILES_ALT[kind];
    return CHIME_PROFILES[kind];
  }

  /** Percent into a linear gain, clamped to the shipped range. */
  function chimeVolumeGain() {
    var pct = Number(chimeVolumePref);
    if (!isFinite(pct)) pct = 100;
    return Math.min(1.8, Math.max(0.6, pct / 100));
  }

  function unlockAudio() {
    try {
      var Ctx = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
      if (!Ctx) return null;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended' && audioCtx.resume) audioCtx.resume().catch(function () {});
      return audioCtx;
    } catch (e) { return null; }
  }

  /** @type {GainNode | null} */
  var chimeBus = null;

  /**
   * A single soft ceiling for every motif: a gentle compressor after a master gain. The master
   * carries the owner's volume (60–180%) and the compressor only stops a chord from clipping; its
   * threshold sits above the old −20 dB so a louder voice is not immediately squashed back down.
   * @param {AudioContext} ctx
   * @returns {AudioNode}
   */
  function chimeOutput(ctx) {
    var vol = 0.72 * chimeVolumeGain();
    if (chimeBus) {
      // A volume change while a motif is ringing must not need a new audio graph.
      try { chimeBus.gain.setTargetAtTime(vol, ctx.currentTime, 0.02); }
      catch (e) { try { chimeBus.gain.value = vol; } catch (e2) {} }
      return chimeBus;
    }
    try {
      var master = ctx.createGain();
      master.gain.setValueAtTime(vol, ctx.currentTime);
      try {
        var comp = ctx.createDynamicsCompressor();
        comp.threshold.setValueAtTime(-14, ctx.currentTime);
        comp.knee.setValueAtTime(20, ctx.currentTime);
        comp.ratio.setValueAtTime(2.5, ctx.currentTime);
        comp.attack.setValueAtTime(0.005, ctx.currentTime);
        comp.release.setValueAtTime(0.15, ctx.currentTime);
        master.connect(comp);
        comp.connect(ctx.destination);
      } catch (e) {
        master.connect(ctx.destination);
      }
      chimeBus = master;
      return master;
    } catch (e) {
      return ctx.destination;
    }
  }

  /**
   * @param {AudioContext} ctx
   * @param {AudioNode} out
   * @param {number} freq
   * @param {number} at
   * @param {{ wave: OscillatorType, tail: number, gain: number, cutoff?: number, detune?: number, attack?: number }} opts
   */
  function playChimeTone(ctx, out, freq, at, opts) {
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = opts.wave;
    if (opts.detune) osc.detune.setValueAtTime(opts.detune, at);
    osc.frequency.setValueAtTime(freq, at);
    /** @type {AudioNode} */
    var source = osc;
    if (opts.cutoff) {
      try {
        var filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(opts.cutoff, at);
        filter.Q.setValueAtTime(0.7, at);
        source.connect(filter);
        source = filter;
      } catch (e) {}
    }
    source.connect(gain);
    gain.connect(out);
    var attackOpt = Number(opts.attack) || 0;
    var attack = attackOpt > 0 ? Math.min(attackOpt, opts.tail * 0.6) : 0.014;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, opts.gain), at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + opts.tail);
    osc.start(at);
    osc.stop(at + opts.tail + 0.03);
  }

  /**
   * @param {string} kind
   * @param {boolean} [force] previews may play before the toggle has been enabled
   */
  function playCatchChime(kind, force) {
    if (!force && !chimeAllowed(rareChimePref, rareChimeTiers, kind)) return;
    var profile = chimeVoice(kind);
    if (!profile) return;
    var ctx = unlockAudio();
    if (!ctx) return;
    try {
      var t = ctx.currentTime;
      var out = chimeOutput(ctx);
      // Bell partials are simultaneous overtones of each note, not extra melody notes. They stay
      // well under the fundamental so a motif reads as a chime rather than an alarm.
      var playNote = function (freq, at, tail, gain, detune) {
        playChimeTone(ctx, out, freq, at, {
          wave: profile.wave, tail: tail, gain: gain,
          cutoff: profile.cutoff, detune: detune, attack: profile.attack
        });
        if (profile.partials) {
          profile.partials.forEach(function (p) {
            playChimeTone(ctx, out, freq * p.mul, at, {
              wave: 'sine', tail: Math.min(tail, p.tail || tail), gain: p.gain,
              cutoff: profile.cutoff, attack: profile.attack
            });
          });
        }
      };
      profile.notes.forEach(function (freq, idx) {
        playNote(freq, t + idx * profile.step, profile.tail, profile.gain, profile.detune);
      });
      var echo = profile.echo;
      if (echo) {
        var echoGain = echo.gain;
        var echoDetune = echo.detune;
        profile.notes.forEach(function (freq, idx) {
          playChimeTone(ctx, out, freq, t + idx * profile.step + 0.008, {
            wave: profile.wave, tail: profile.tail, gain: echoGain,
            cutoff: profile.cutoff, detune: echoDetune
          });
        });
      }
      if (profile.bass) {
        playChimeTone(ctx, out, profile.bass.freq, t, {
          wave: 'sine', tail: profile.tail + 0.08, gain: profile.bass.gain, cutoff: 1600
        });
      }
      if (profile.shimmer) {
        playChimeTone(ctx, out, profile.shimmer.freq, t + profile.shimmer.at, {
          wave: 'sine', tail: 0.24, gain: profile.shimmer.gain, cutoff: 7000
        });
      }
      // Inharmonic jingles: short, fast-decaying partials that read as bells or sleigh bells
      // rather than as extra melody notes. Scheduled after the motif so they sit on top of it.
      if (profile.strikes) {
        profile.strikes.forEach(function (st) {
          playChimeTone(ctx, out, st.freq, t + st.at, {
            wave: st.wave || 'sine', tail: st.tail, gain: st.gain,
            cutoff: profile.cutoff || 7600, attack: 0.004
          });
        });
      }
    } catch (e) {}
  }

  /* --------------------------------------------------- ledger CSV download ---- */

  function clearBannerState() {
    if (bannerTimer) { clearTimeout(bannerTimer); bannerTimer = null; }
    banner = '';
    bannerTone = '';
  }

  function showTempBanner(msg, tone, ttlMs) {
    clearBannerState();
    banner = msg || '';
    bannerTone = tone || '';
    markPanelDirty();
    if (ttlMs && ttlMs > 0) {
      bannerTimer = setTimeout(function () {
        bannerTimer = null;
        if (banner === msg) {
          clearBannerState();
          markPanelDirty();
        }
      }, ttlMs);
    }
  }

  function downloadLedgerCsv() {
    var f = fish();
    var csv = (f && f.logCsv) ? f.logCsv() : '';
    if (!csv || csv.indexOf('\n') < 0) {
      showTempBanner('no catch history to export yet', '', 4000);
      return;
    }
    try {
      var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'autofish-' + profileName() + '-' + dayKey() + '.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 1000);
      showTempBanner('downloaded ' + a.download, 'success', 4000);
    } catch (e) {
      showTempBanner('CSV download unavailable in this browser', '', 4000);
    }
  }

  /* ----------------------------------------------- IndexedDB trophy viewer ---- */

  /** @returns {Promise<IDBDatabase>} */
  function openTrophyDb() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined') return reject(new Error('no indexedDB'));
      try {
        var req = indexedDB.open(TROPHY_DB, 1);
        req.onupgradeneeded = function () {
          var db = req.result;
          if (!db.objectStoreNames.contains(TROPHY_STORE)) {
            var store = db.createObjectStore(TROPHY_STORE, { keyPath: 'id' });
            store.createIndex('at', 'at', { unique: false });
            store.createIndex('profile', 'profile', { unique: false });
          }
        };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error || new Error('idb open error')); };
      } catch (e) { reject(e); }
    });
  }

  /** kept cards leave the 24h TTL alone; the hard cap still applies. */
  function trophyEvictionRank(rec) {
    if (rec && rec.keep) return 2;
    return rec && isProtectedTrophyRow(rec) ? 1 : 0;
  }

  function trophyEvictionOrder(a, b) {
    var pa = trophyEvictionRank(a), pb = trophyEvictionRank(b);
    if (pa !== pb) return pa - pb;
    return (Number(a && a.at) || 0) - (Number(b && b.at) || 0);
  }

  /** One visual group: the same species, rarity and variant the list renders as one row. */
  function trophyGroupKey(rec) {
    return String((rec && rec.species) || '') + '|' + String((rec && rec.rarity) || '') +
      '|' + (rec && rec.shiny ? 's' : '') + '|' + (rec && rec.golden ? 'g' : '');
  }

  /**
   * Decide which records one trophy write removes, without touching IndexedDB.
   *
   * `keepId` is the card this write just captured. It must survive even when every other slot
   * is protection-ranked: with 40 event cards saved, the newcomer (an ordinary Epic) sorted
   * first and was deleted in the same transaction, which is why the EPI tab stayed empty.
   * Duplicates are thinned only when the store is actually over the cap, so simply opening the
   * viewer never deletes anything.
   * @param {any[]} rows
   * @param {string} prof
   * @param {number} now
   * @param {string} [keepId]
   */
  function trophyPrunePlan(rows, prof, now, keepId) {
    var all = Array.isArray(rows) ? rows.filter(Boolean) : [];
    var target = String(prof || 'default');
    var cutoff = now - TROPHY_TTL_MS;
    /** @type {any[]} */
    var remove = [];
    /** @type {any[]} */
    var kept = [];
    all.forEach(function (rec) {
      if (rec.id === keepId) { kept.push(rec); return; }
      var expired = typeof rec.at !== 'number' || rec.at < cutoff;
      if (!rec.keep && expired) { remove.push(rec.id); return; }
      if ((rec.profile || 'default') === target) kept.push(rec);
    });
    if (kept.length > TROPHY_CAP) {
      var perGroup = {};
      kept.slice().sort(function (a, b) { return (Number(b.at) || 0) - (Number(a.at) || 0); })
        .forEach(function (rec) {
          var key = trophyGroupKey(rec);
          perGroup[key] = (perGroup[key] || 0) + 1;
          if (perGroup[key] > TROPHY_GROUP_CAP && rec.id !== keepId) remove.push(rec.id);
        });
      if (remove.length) {
        var gone = {};
        remove.forEach(function (id) { gone[id] = 1; });
        kept = kept.filter(function (rec) { return !gone[rec.id]; });
      }
    }
    kept.sort(trophyEvictionOrder);
    while (kept.length > TROPHY_CAP) {
      var victim = -1;
      for (var i = 0; i < kept.length; i++) {
        if (kept[i].id !== keepId) { victim = i; break; }
      }
      if (victim < 0) break;
      remove.push(kept.splice(victim, 1)[0].id);
    }
    return { remove: remove, kept: kept };
  }

  /** Count, retention boundary and likely next eviction for one profile. */
  function trophyRetention(rows, now) {
    var list = Array.isArray(rows) ? rows.filter(Boolean) : [];
    var kept = 0, missing = 0, oldestAt = null, nextExpiryAt = null;
    list.forEach(function (rec) {
      if (rec.keep) kept++;
      // A clipped card deliberately has no PNG and renders species art; it is not a
      // missing screenshot that the owner needs to repair.
      if (!rec.blob && !rec.captureClipped) missing++;
      if (typeof rec.at === 'number' && isFinite(rec.at)) {
        if (oldestAt == null || rec.at < oldestAt) oldestAt = rec.at;
        if (!rec.keep) {
          var expiry = rec.at + TROPHY_TTL_MS;
          if (nextExpiryAt == null || expiry < nextExpiryAt) nextExpiryAt = expiry;
        }
      }
    });
    // Predict with the pruner's own plan, not a rank-only sort: a full store of one event fish is
    // trimmed by group first, so naming the oldest ordinary card would name a card that survives.
    // The probe card stands in for the next capture and is excluded from being its own victim.
    /** @type {any} */
    var evictAt = null;
    if (list.length >= TROPHY_CAP) {
      var probe = { id: '__next-capture', at: now, profile: (list[0] && list[0].profile) || 'default', species: '', rarity: '' };
      var plan = trophyPrunePlan(list.concat([probe]), probe.profile, now, probe.id);
      /** @type {Record<string, boolean>} */
      var gone = {};
      plan.remove.forEach(function (id) { gone[id] = true; });
      list.filter(function (rec) { return gone[rec.id]; })
        .sort(function (a, b) { return (Number(a.at) || 0) - (Number(b.at) || 0); })
        .forEach(function (rec) { if (!evictAt) evictAt = rec; });
    }
    return {
      total: list.length,
      cap: TROPHY_CAP,
      slots: Math.max(0, TROPHY_CAP - list.length),
      kept: kept,
      missing: missing,
      oldestAt: oldestAt,
      nextExpiryAt: nextExpiryAt,
      evictAt: evictAt,
    };
  }

  function trophySpan(ms) {
    if (typeof ms !== 'number' || !isFinite(ms) || ms <= 0) return 'soon';
    var mins = Math.ceil(ms / 60000);
    if (mins < 60) return mins + 'm';
    var hours = Math.floor(mins / 60), rest = mins % 60;
    return hours + 'h' + (rest ? ' ' + rest + 'm' : '');
  }

  function trophyRetentionText(info, now) {
    if (!info || !info.total) return '0/' + TROPHY_CAP + ' saved · cards expire 24h after catch';
    var parts = [info.total + '/' + info.cap + ' saved'];
    if (info.kept) parts.push(info.kept + ' kept');
    if (info.evictAt) parts.push('next capture evicts ' + (info.evictAt.species || 'the oldest'));
    else if (info.slots === 1) parts.push('1 slot left');
    else parts.push(info.slots + ' slots left');
    if (info.nextExpiryAt != null) parts.push('oldest expires in ' + trophySpan(info.nextExpiryAt - now));
    if (info.missing) parts.push(info.missing + ' missing');
    return parts.join(' · ');
  }

  /**
   * Run one IndexedDB readwrite operation against the trophy store and always close the DB handle.
   * @template T
   * @param {(store: IDBObjectStore, tx: IDBTransaction) => Promise<T>} work
   * @param {T} fallback
   * @returns {Promise<T>}
   */
  async function withTrophyStore(work, fallback) {
    /** @type {IDBDatabase | null} */
    var db = null;
    try {
      db = await openTrophyDb();
      var tx = db.transaction(TROPHY_STORE, 'readwrite');
      return await work(tx.objectStore(TROPHY_STORE), tx);
    } catch (e) {
      return fallback;
    } finally {
      if (db) try { db.close(); } catch (e) {}
    }
  }

  /**
   * Read and prune trophy records synchronously inside one IDBRequest.onsuccess callback so
   * Chromium's IDBTransaction stays active for every store.delete() instead of throwing
   * TransactionInactiveError across Promise microtasks.
   */
  function pruneTrophiesInStore(store, prof, now, keepId) {
    return new Promise(function (resolve) {
      try {
        var r = store.getAll();
        r.onsuccess = function () {
          var all = Array.isArray(r.result) ? r.result : [];
          // Ordinary cards evict first, then rare/variant cards, then kept cards. A kept card
          // survives the 24h TTL, but the hard cap still has the final say.
          var plan = trophyPrunePlan(all, prof, now, keepId);
          plan.remove.forEach(function (id) {
            if (id == null) return;
            try { store.delete(id); } catch (e) {}
          });
          var keptForProf = plan.kept.sort(function (a, b) { return (Number(b.at) || 0) - (Number(a.at) || 0); });
          resolve(keptForProf);
        };
        r.onerror = function () { resolve([]); };
      } catch (e) { resolve([]); }
    });
  }

  async function saveTrophyCard(row, blob, reason, meta) {
    if (!row || !isTrophyCatchRow(row)) return;
    await withTrophyStore(async function (store, tx) {
      var txDone = new Promise(function (res) { tx.oncomplete = res; tx.onerror = res; tx.onabort = res; });
      var at = typeof row.t === 'number' ? row.t : Date.now();
      var prof = String(row.profile || profileName() || 'default');
      var clipped = !!(meta && meta.clipped);
      // A late capture that passed the plausibility gate keeps its PNG and is flagged so the UI
      // can say the card may be mid-animation. It is not an error: captureError stays null.
      var fallback = meta && meta.fallback ? String(meta.fallback) : null;
      var id = at + ':' + Math.random().toString(36).slice(2, 7);
      store.put({
        id: id,
        at: at,
        profile: prof,
        species: String(row.species || 'Unknown'),
        rarity: String(row.rarity || ''),
        quality: String(row.quality || ''),
        weight: String(row.weight || ''),
        value: String(row.value || ''),
        shiny: !!row.shiny,
        golden: !!row.golden,
        // A clipped capture keeps its metadata but never stores the cut PNG. The list and
        // lightbox use the species-art fallback, and the cleanup pass has no cut image to keep.
        blob: clipped ? null : (blob || null),
        captureClipped: clipped,
        captureFallback: clipped ? null : fallback,
        captureClean: meta && meta.scrubbed ? {
          scrimPixels: Number(meta.scrimPixels) || 0,
          edgeSpecks: Number(meta.edgeSpecks) || 0,
          removed: Number(meta.removed) || 0,
          scrubbedAt: Date.now(),
        } : null,
        captureMeta: meta ? {
          source: meta.source || null,
          box: meta.box || null,
          crop: meta.crop || null,
          output: meta.output || null,
          encoded: meta.encoded || null,
          fallback: fallback,
          extra: Number(meta.extra) || 0,
          clipped: clipped,
        } : null,
        captureError: clipped ? 'edge-clipped' : (blob ? null : String(reason || 'no-png')),
      });
      await pruneTrophiesInStore(store, prof, Date.now(), id);
      await txDone;
    }, undefined);
    await refreshTrophyCounts();
    if (trophyPopOpen) renderTrophyPop();
  }

  async function listTrophyCards(prof) {
    var target = String(prof || profileName() || 'default');
    var rows = await withTrophyStore(async function (store, tx) {
      var txDone = new Promise(function (res) { tx.oncomplete = res; tx.onerror = res; tx.onabort = res; });
      var found = await pruneTrophiesInStore(store, target, Date.now());
      await txDone;
      return found;
    }, []);
    await markAlreadyScrubbed(rows);
    return rows;
  }

  async function clearTrophyCards(prof) {
    var target = String(prof || profileName() || 'default');
    await withTrophyStore(async function (store, tx) {
      var txDone = new Promise(function (res) { tx.oncomplete = res; tx.onerror = res; tx.onabort = res; });
      await new Promise(function (resolve) {
        try {
          var r = store.getAll();
          r.onsuccess = function () {
            var rows = Array.isArray(r.result) ? r.result : [];
            rows.forEach(function (rec) {
              if ((rec.profile || 'default') === target) {
                try { store.delete(rec.id); } catch (e) {}
              }
            });
            resolve(undefined);
          };
          r.onerror = function () { resolve(undefined); };
        } catch (e) { resolve(undefined); }
      });
      await txDone;
    }, undefined);
    await refreshTrophyCounts();
    if (trophyPopOpen) renderTrophyPop();
  }

  async   function resetCleanConfirm() {
    cleanConfirmUntil = 0;
    if (cleanConfirmTimer) { clearTimeout(cleanConfirmTimer); cleanConfirmTimer = null; }
    if (ui.trophyClean) {
      ui.trophyClean.textContent = 'clean';
      ui.trophyClean.classList.remove('armed');
    }
  }

  /** Decode a stored PNG without assuming createImageBitmap exists in every browser. */
  function decodeTrophyImage(blob) {
    return new Promise(function (resolve) {
      function fromElement() {
        if (typeof Image === 'undefined' || typeof URL === 'undefined') return resolve(null);
        var url = URL.createObjectURL(blob);
        var img = new Image();
        img.onload = function () { try { URL.revokeObjectURL(url); } catch (e) {} resolve(img); };
        img.onerror = function () { try { URL.revokeObjectURL(url); } catch (e) {} resolve(null); };
        img.src = url;
      }
      try {
        if (typeof createImageBitmap === 'function') {
          createImageBitmap(blob).then(resolve, fromElement);
        } else {
          fromElement();
        }
      } catch (e) {
        fromElement();
      }
    });
  }

  /** Run the same speck cleanup used at capture time over one already-saved PNG. */
  async function cleanTrophyBlob(blob) {
    var timing = window.AutoFishTiming;
    if (!timing || typeof timing.stripCardSpecks !== 'function' || typeof timing.stripCardScrim !== 'function') return null;
    var img = await decodeTrophyImage(blob);
    if (!img) return null;
    try {
      var source = /** @type {any} */ (img);
      var w = source.width || source.naturalWidth || 0;
      var h = source.height || source.naturalHeight || 0;
      if (!w || !h) return null;
      var canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      var ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(source, 0, 0, w, h);
      var frame = ctx.getImageData(0, 0, w, h);
      // Saved cards from older builds still carry the enclosed dim-scrim shadow the capture
      // pass now clears, so run the same scrim pass before the speck pass.
      var scrim = timing.stripCardScrim({ d: frame.data, w: w, h: h }, { pad: 8 });
      if (!scrim || !scrim.d || !scrim.w || !scrim.h || !scrim.stats) return null;
      var cleaned = timing.stripCardSpecks({ d: scrim.d, w: scrim.w, h: scrim.h }, { pad: 8, minFrac: 0.01 });
      if (!cleaned || !cleaned.d || !cleaned.w || !cleaned.h || !cleaned.stats) return null;
      var stats = Object.assign({}, cleaned.stats, {
        scrimPixels: (scrim.stats && scrim.stats.scrimPixels) || 0,
      });
      if (!cleaned.stats.removed && !cleaned.stats.edgeSpecks && !stats.scrimPixels) return { skipped: true, stats: stats };
      var out = document.createElement('canvas');
      out.width = cleaned.w;
      out.height = cleaned.h;
      var outCtx = out.getContext('2d');
      if (!outCtx) return null;
      var image = outCtx.createImageData(cleaned.w, cleaned.h);
      image.data.set(cleaned.d);
      outCtx.putImageData(image, 0, 0);
      var nextBlob = await new Promise(function (resolve) {
        try { out.toBlob(resolve, 'image/png'); } catch (e) { resolve(null); }
      });
      if (!nextBlob) return null;
      return { blob: nextBlob, stats: stats, w: cleaned.w, h: cleaned.h };
    } catch (e) {
      return null;
    } finally {
      if (img && typeof img.close === 'function') { try { img.close(); } catch (e) {} }
    }
  }

  /**
   * Backfill the capture-scrub marker for cards saved before it existed.
   *
   * New captures write `captureClean` at save. 3.9.80/3.9.81 already scrubbed at capture but
   * recorded nothing, so they looked legacy to `needsTrophyClean()`. Run the saved-card pass once
   * over an unmarked PNG: no changes means it was already scrubbed, so mark it and stop flagging
   * it. A genuine legacy card still changes, stays eligible for Clean, and carries
   * `scrubCheckedAt` so the list does not decode it again.
   */
  async function markAlreadyScrubbed(rows) {
    if (typeof window === 'undefined' || !window.AutoFishTiming) return;
    var pending = (Array.isArray(rows) ? rows : []).filter(function (rec) {
      return rec && rec.blob && !rec.captureClean && !rec.cleanedAt && !rec.scrubCheckedAt;
    });
    for (var i = 0; i < pending.length; i++) {
      var rec = pending[i];
      /** @type {any} */
      var result = null;
      try { result = await cleanTrophyBlob(rec.blob); } catch (e) { result = null; }
      // An unreadable card keeps no verdict: it stays legacy work and is retried on a later read.
      if (!result) continue;
      rec.scrubCheckedAt = Date.now();
      if (result.skipped) {
        rec.captureClean = {
          scrimPixels: 0, edgeSpecks: 0, removed: 0, backfilled: true,
        };
      }
      await withTrophyStore(async function (store, tx) {
        var txDone = new Promise(function (res) { tx.oncomplete = res; tx.onerror = res; tx.onabort = res; });
        store.put(rec);
        await txDone;
      }, undefined);
    }
  }

  /** Cards never cleaned, or cleaned before the attached-edge pass, need one run. */
  function needsTrophyClean(rec) {
    if (!rec || !rec.blob || rec.captureClean) return false;
    return !rec.cleanedAt || !rec.cleanStats ||
      rec.cleanStats.edgeSpecks == null || rec.cleanStats.scrimPixels == null;
  }

  async function cleanSavedTrophies(prof) {
    if (trophyCleanBusy) return;
    trophyCleanBusy = true;
    if (ui.trophyClean) ui.trophyClean.disabled = true;
    try {
      var rows = await listTrophyCards(prof);
      // Cards cleaned before the attached-edge pass have stats without edgeSpecks. Include
      // them so the fix can reach the existing store; new-version cleans skip normally.
      var targets = rows.filter(needsTrophyClean);
      if (!targets.length) {
        showTrophyStatus('No saved cards need cleaning.', 4000);
        return;
      }
      var cleaned = 0, already = 0, failed = 0;
      for (var i = 0; i < targets.length; i++) {
        var rec = targets[i];
        showTrophyStatus('cleaning ' + (i + 1) + '/' + targets.length + '…', 0);
        var result = await cleanTrophyBlob(rec.blob);
        if (!result) { failed++; continue; }
        var finished = result;
        if (finished.skipped) {
          await withTrophyStore(async function (store, tx) {
            var txDone = new Promise(function (res) { tx.oncomplete = res; tx.onerror = res; tx.onabort = res; });
            store.put(Object.assign({}, rec, { cleanedAt: Date.now(), cleanStats: finished.stats }));
            await txDone;
          }, undefined);
          already++;
          continue;
        }
        await withTrophyStore(async function (store, tx) {
          var txDone = new Promise(function (res) { tx.oncomplete = res; tx.onerror = res; tx.onabort = res; });
          store.put(Object.assign({}, rec, {
            backupBlob: rec.backupBlob || rec.blob,
            blob: finished.blob,
            cleanedAt: Date.now(),
            cleanStats: finished.stats,
            captureError: null,
          }));
          await txDone;
        }, undefined);
        cleaned++;
      }
      showTrophyStatus('cleaned ' + cleaned + ' · ' + already + ' already clean · ' + failed + ' failed', 7000);
      await refreshTrophyCounts();
    } finally {
      trophyCleanBusy = false;
      if (ui.trophyClean) ui.trophyClean.disabled = false;
      resetCleanConfirm();
      if (trophyPopOpen) await renderTrophyPop();
    }
  }

  async function restoreTrophyOriginals(prof) {
    if (trophyCleanBusy) return;
    trophyCleanBusy = true;
    if (ui.trophyRestore) ui.trophyRestore.disabled = true;
    try {
      var rows = await listTrophyCards(prof);
      var targets = rows.filter(function (r) { return r.backupBlob; });
      if (!targets.length) {
        showTrophyStatus('No original card images to restore.', 4000);
        return;
      }
      await withTrophyStore(async function (store, tx) {
        var txDone = new Promise(function (res) { tx.oncomplete = res; tx.onerror = res; tx.onabort = res; });
        targets.forEach(function (rec) {
          store.put(Object.assign({}, rec, {
            blob: rec.backupBlob,
            backupBlob: null,
            cleanedAt: null,
            cleanStats: null,
          }));
        });
        await txDone;
      }, undefined);
      showTrophyStatus('restored ' + targets.length + ' original card image' + (targets.length === 1 ? '' : 's') + '.', 6000);
      await refreshTrophyCounts();
    } finally {
      trophyCleanBusy = false;
      if (ui.trophyRestore) ui.trophyRestore.disabled = false;
      if (trophyPopOpen) await renderTrophyPop();
    }
  }

  async function refreshTrophyCounts() {
    var rows = await listTrophyCards(profileName());
    var info = trophyRetention(rows, Date.now());
    var next = { total: rows.length, missing: info.missing, Legendary: 0, Secret: 0, variant: 0,
      kept: info.kept, cap: info.cap, slots: info.slots, oldestAt: info.oldestAt,
      nextExpiryAt: info.nextExpiryAt, evictAt: info.evictAt, backups: 0 };
    rows.forEach(function (r) {
      if (r.rarity === 'Legendary') next.Legendary++;
      if (r.rarity === 'Secret') next.Secret++;
      if (r.shiny || r.golden) next.variant++;
      if (r.backupBlob) next.backups++;
    });
    trophyCounts = next;
    renderLog();
  }

  function showTrophyStatus(msg, ttlMs) {
    if (!ui.trophyStatus) return;
    ui.trophyStatus.textContent = msg;
    ui.trophyStatus.classList.remove('hide');
    if (trophyStatusTimer) clearTimeout(trophyStatusTimer);
    trophyStatusTimer = null;
    if (ttlMs && ttlMs > 0) {
      trophyStatusTimer = setTimeout(function () {
        if (trophyPopOpen && ui.trophyStatus) ui.trophyStatus.classList.add('hide');
      }, ttlMs);
    }
  }

  async function setTrophyKeep(rec, keep) {
    if (!rec || !rec.id) return;
    var next = !!keep;
    // Keep is also available inside a grouped lightbox. The list re-render below resets
    // trophyCurrentRows to the whole filtered set, so hold the open sequence and its index.
    var lightboxRows = trophyLightboxOpen ? trophyCurrentRows.slice() : null;
    var lightboxIdx = trophyLightboxIdx;
    await withTrophyStore(async function (store, tx) {
      var txDone = new Promise(function (res) { tx.oncomplete = res; tx.onerror = res; tx.onabort = res; });
      store.put(Object.assign({}, rec, { keep: next }));
      await txDone;
    }, undefined);
    rec.keep = next;
    await refreshTrophyCounts();
    if (trophyPopOpen) await renderTrophyPop();
    if (trophyLightboxOpen && lightboxRows) {
      trophyCurrentRows = lightboxRows;
      var at = -1;
      for (var i = 0; i < lightboxRows.length; i++) {
        if (lightboxRows[i] && lightboxRows[i].id === rec.id) { at = i; break; }
      }
      trophyLightboxIdx = at >= 0 ? at : Math.max(0, Math.min(lightboxIdx, lightboxRows.length - 1));
    }
    if (trophyLightboxOpen) {
      // The saved PNG did not change; only its chrome did. Recreating the object URL here
      // could make an already-painted card flash back through its decode error, so update the
      // Keep button, badge and expiry line in place. A different current card still repaints.
      var keepRec = trophyCurrentRows[trophyLightboxIdx];
      if (keepRec && keepRec.id === rec.id) renderTrophyLightboxChrome(keepRec, trophyCurrentRows);
      else renderTrophyLightbox();
    }
    showTrophyStatus(next ? 'Kept — survives 24h expiry; the 40-card cap still applies.' : 'Kept card released to 24h expiry.', 5000);
  }

  function revokeTrophyUrls() {
    while (trophyUrls.length) {
      var u = trophyUrls.pop();
      try { if (u) URL.revokeObjectURL(u); } catch (e) {}
    }
  }

  function resetClearConfirm() {
    clearConfirmUntil = 0;
    if (clearConfirmTimer) { clearTimeout(clearConfirmTimer); clearConfirmTimer = null; }
    if (ui.trophyClear) {
      ui.trophyClear.textContent = 'clear';
      ui.trophyClear.classList.remove('armed');
    }
  }

  function revokeLightboxUrl() {
    if (trophyLightboxUrl) {
      try { URL.revokeObjectURL(trophyLightboxUrl); } catch (e) {}
      trophyLightboxUrl = null;
    }
  }

  var FISH_ATLAS_PACKS = [
    { json: 'sheet-fish-standard-0.json', base: 'fish', shiny: 'fish-shiny', ui: 'fish-ui' },
    { json: 'sheet-fish-swamp-0.json', base: 'swamp-fish', shiny: 'swamp-fish-shiny', ui: 'swamp-fish-ui' },
    { json: 'sheet-fish-arctic-0.json', base: 'arctic-fish', shiny: 'arctic-fish-shiny', ui: 'arctic-fish-ui' },
    { json: 'sheet-fish-volcanic-0.json', base: 'volcanic-fish', shiny: 'volcanic-fish-shiny', ui: 'volcanic-fish-ui' }
  ];
  var UI_ATLAS_FRAMES = {
    'fishing-misc/Fish-Tier-Rare': 'ui:tier-rare',
    'fishing-misc/Fish-Tier-Epic': 'ui:tier-epic',
    'fishing-misc/Fish-Tier-Legendary': 'ui:tier-legendary',
    'fishing-misc/Fish-Tier-Secret': 'ui:tier-secret',
    // The game's own sparkle: the exact seven frames its shiny card animates. Keeping all seven
    // means the lightbox can move, not just show a different still.
    'shiny-star/star1': 'ui:star1',
    'shiny-star/star2': 'ui:star2',
    'shiny-star/star3': 'ui:star3',
    'shiny-star/star4': 'ui:star4',
    'shiny-star/star5': 'ui:star5',
    'shiny-star/star6': 'ui:star6',
    'shiny-star/star7': 'ui:star7'
  };
  /** @type {Promise<Record<string, { pngUrl: string, frame: { x: number, y: number, w: number, h: number }, frames: { x: number, y: number, w: number, h: number }[] }>> | null} */
  var fishAtlasPromise = null;
  /** @type {Record<string, Promise<HTMLImageElement | null>>} */
  var fishAtlasImages = {};
  /** @type {Record<string, string>} */
  var fishSpriteCache = {};

  function atlasOrigin() {
    if (typeof location !== 'undefined' && /lofi\.town$/i.test(location.hostname || '')) return location.origin;
    return 'https://app.lofi.town';
  }

  function loadFishAtlas() {
    if (fishAtlasPromise) return fishAtlasPromise;
    fishAtlasPromise = (async function () {
      /** @type {Record<string, { pngUrl: string, frame: { x: number, y: number, w: number, h: number }, frames: { x: number, y: number, w: number, h: number }[] }>} */
      var index = {};
      if (typeof fetch !== 'function') return index;
      var origin = atlasOrigin();
      await Promise.all(FISH_ATLAS_PACKS.map(async function (pack) {
        try {
          var res = await fetch(origin + '/texture-packs/' + pack.json);
          if (!res.ok) return;
          var json = await res.json();
          var fileId = json && json.meta && json.meta.png_file_id;
          var frames = json && json.frames;
          if (!fileId || !frames) return;
          var pngUrl = 'https://utfs.io/a/3c8oj5o1o1/' + fileId;
          // Natural key order keeps Billy-Bass-1..29 in animation order even when the JSON
          // object is not authored that way. Every frame is retained; the first stays the static
          // species sprite used by the list and by every single-frame species.
          Object.keys(frames).sort(function (a, b) {
            return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
          }).forEach(function (k) {
            var slash = k.indexOf('/');
            if (slash < 0) return;
            var prefix = k.slice(0, slash);
            var kind = prefix === pack.shiny ? 'shiny' : (prefix === pack.base ? 'base' : (prefix === pack.ui ? 'ui' : ''));
            if (!kind) return;
            var rest = k.slice(slash + 1);
            var subSlash = rest.indexOf('/');
            var speciesKey = (subSlash >= 0 ? rest.slice(0, subSlash) : rest).toLowerCase();
            var mapKey = kind + ':' + speciesKey;
            var fr = frames[k] && frames[k].frame;
            if (!fr || !(fr.w > 0) || !(fr.h > 0)) return;
            var slot = index[mapKey];
            if (!slot) {
              index[mapKey] = { pngUrl: pngUrl, frame: fr, frames: [fr] };
            } else if (slot.pngUrl === pngUrl && slot.frames.indexOf(fr) < 0) {
              slot.frames.push(fr);
            }
          });
        } catch (e) {}
      }).concat([(async function () {
        try {
          var res = await fetch(origin + '/texture-packs/sheet-ui-fishing-0.json');
          if (!res.ok) return;
          var json = await res.json();
          var fileId = json && json.meta && json.meta.png_file_id;
          var frames = json && json.frames;
          if (!fileId || !frames) return;
          var pngUrl = 'https://utfs.io/a/3c8oj5o1o1/' + fileId;
          Object.keys(UI_ATLAS_FRAMES).forEach(function (fk) {
            var fr = frames[fk] && frames[fk].frame;
            if (fr && fr.w > 0 && fr.h > 0) index[UI_ATLAS_FRAMES[fk]] = { pngUrl: pngUrl, frame: fr, frames: [fr] };
          });
        } catch (e) {}
      })()]));
      return index;
    })();
    return fishAtlasPromise;
  }

  function loadAtlasImage(url) {
    if (Object.prototype.hasOwnProperty.call(fishAtlasImages, url)) return fishAtlasImages[url];
    fishAtlasImages[url] = new Promise(function (resolve) {
      if (typeof Image === 'undefined') return resolve(null);
      var img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = url;
    });
    return fishAtlasImages[url];
  }

  async function cropAtlasEntry(cacheKey, hit) {
    if (!hit) return null;
    if (fishSpriteCache[cacheKey]) return fishSpriteCache[cacheKey];
    var sheetImg = await loadAtlasImage(hit.pngUrl);
    if (!sheetImg || typeof document === 'undefined') return null;
    try {
      var c = document.createElement('canvas');
      c.width = hit.frame.w;
      c.height = hit.frame.h;
      var ctx = c.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(sheetImg, hit.frame.x, hit.frame.y, hit.frame.w, hit.frame.h, 0, 0, hit.frame.w, hit.frame.h);
      var url = c.toDataURL('image/png');
      fishSpriteCache[cacheKey] = url;
      return url;
    } catch (e) {
      return null;
    }
  }

  /** @type {Record<string, { url: string, count: number, w: number, h: number, frameW: number, frameH: number }>} */
  var fishStripCache = {};

  /**
   * Composite every retained frame into one horizontal strip. Billy Bass is the only species with
   * more than one frame, but both his base and shiny rows are built the same way, so the lightbox
   * never depends on the pack's optional single strip asset.
   */
  async function cropAtlasStrip(cacheKey, hit) {
    if (!hit || !hit.frames || hit.frames.length < 2) return null;
    if (fishStripCache[cacheKey]) return fishStripCache[cacheKey];
    var sheetImg = await loadAtlasImage(hit.pngUrl);
    if (!sheetImg || typeof document === 'undefined') return null;
    try {
      var frames = hit.frames;
      var frameW = frames[0].w;
      var frameH = frames[0].h;
      var totalW = 0;
      var maxH = 0;
      for (var i = 0; i < frames.length; i++) {
        // Uniform frames are what the CSS steps() animation assumes; anything else stays still.
        if (frames[i].w !== frameW || frames[i].h !== frameH) return null;
        totalW += frames[i].w;
        if (frames[i].h > maxH) maxH = frames[i].h;
      }
      if (!(totalW > 0) || !(maxH > 0)) return null;
      var c = document.createElement('canvas');
      c.width = totalW;
      c.height = maxH;
      var ctx = c.getContext('2d');
      if (!ctx) return null;
      var x = 0;
      for (var j = 0; j < frames.length; j++) {
        var fr = frames[j];
        ctx.drawImage(sheetImg, fr.x, fr.y, fr.w, fr.h, x, 0, fr.w, fr.h);
        x += fr.w;
      }
      var url = c.toDataURL('image/png');
      var out = { url: url, count: frames.length, w: totalW, h: maxH, frameW: frameW, frameH: frameH };
      fishStripCache[cacheKey] = out;
      return out;
    } catch (e) {
      return null;
    }
  }

  /** @type {Promise<any> | null} */
  var trophyStarAssetsPromise = null;
  /** @type {Record<string, any>} */
  var trophyStarFixes = {};

  /**
   * Crop the seven twinkle frames once: their alpha masks for matching, and one strip data URL for
   * the overlay and for the downloaded still. CORS-clean because the atlas is fetched with
   * crossOrigin='anonymous', the same path the species sprites already use.
   */
  function trophyStarAssets() {
    if (trophyStarAssetsPromise) return trophyStarAssetsPromise;
    trophyStarAssetsPromise = (async function () {
      var lib = window.AutoFishTrophyStar;
      if (!lib || typeof document === 'undefined') return null;
      var atlas = await loadFishAtlas();
      var hits = [];
      for (var i = 1; i <= 7; i++) {
        var hit = atlas['ui:star' + i];
        if (!hit) return null;
        hits.push(hit);
      }
      var sheet = await loadAtlasImage(hits[0].pngUrl);
      if (!sheet) return null;
      // Star5 is one row shorter than its six siblings (20x15 against 20x16). Every frame is
      // cropped into the same 20x16 cell so the union mask and the strip stay on one grid.
      var fw = hits[0].frame.w, fh = hits[0].frame.h;
      var masks = [];
      var bright = 0, brightLuma = -1;
      for (var k = 0; k < hits.length; k++) {
        var fr = hits[k].frame;
        var c = document.createElement('canvas');
        c.width = fw; c.height = fh;
        var cx = c.getContext('2d', { willReadFrequently: true });
        if (!cx) return null;
        cx.drawImage(sheet, fr.x, fr.y, fr.w, fr.h, 0, 0, fr.w, fr.h);
        var pix = cx.getImageData(0, 0, fw, fh).data;
        masks.push(lib.maskFromAlpha(pix, fw, fh));
        // The shipped capture should keep the brightest frame, measured rather than assumed: the
        // seven twinkle frames differ in brightness and the middle index is not the brightest.
        var sum = 0, n = 0;
        for (var p = 0; p < pix.length; p += 4) {
          if (pix[p + 3] < 128) continue;
          sum += 0.2126 * pix[p] + 0.7152 * pix[p + 1] + 0.0722 * pix[p + 2];
          n++;
        }
        var luma = n ? sum / n : 0;
        if (luma > brightLuma) { brightLuma = luma; bright = k; }
      }
      var union = lib.unionMasks(masks);
      if (!union) return null;
      // A stored capture is at most 480 px wide, so a 6x strip is still small and stays crisp.
      var scale = 6;
      var strip = document.createElement('canvas');
      strip.width = fw * hits.length * scale;
      strip.height = fh * scale;
      var sctx = strip.getContext('2d');
      if (!sctx) return null;
      sctx.imageSmoothingEnabled = false;
      for (var j = 0; j < hits.length; j++) {
        var f = hits[j].frame;
        sctx.drawImage(sheet, f.x, f.y, f.w, f.h, j * fw * scale, 0, fw * scale, fh * scale);
      }
      return { union: union, strip: strip.toDataURL('image/png'), frames: hits.length, w: fw, h: fh, scale: scale, bright: bright };
    })().catch(function () { return null; });
    return trophyStarAssetsPromise;
  }

  /** @param {Blob} blob */
  async function blobBitmap(blob) {
    if (typeof createImageBitmap === 'function') {
      try { return await createImageBitmap(blob); } catch (e) {}
    }
    if (typeof Image === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) return null;
    return new Promise(function (resolve) {
      var url = URL.createObjectURL(blob);
      var im = new Image();
      im.onload = function () { try { URL.revokeObjectURL(url); } catch (e) {} resolve(im); };
      im.onerror = function () { try { URL.revokeObjectURL(url); } catch (e) {} resolve(null); };
      im.src = url;
    });
  }

  function trophyStarKey(rec) {
    return [rec && rec.at, rec && rec.species, rec && rec.weight, rec && rec.value, rec && rec.rarity].join('|');
  }

  /**
   * Find and scrub the flat star on a shiny capture. Non-destructive: the stored blob is never
   * rewritten; the corrected pixels live in a canvas and a data URL for this viewing only. A match
   * below the confidence floor returns null, and the caller shows the untouched capture.
   */
  function prepareTrophyStar(rec) {
    var key = trophyStarKey(rec);
    if (Object.prototype.hasOwnProperty.call(trophyStarFixes, key)) return trophyStarFixes[key];
    var keys = Object.keys(trophyStarFixes);
    if (keys.length >= 16) delete trophyStarFixes[keys[0]];
    trophyStarFixes[key] = (async function () {
      var lib = window.AutoFishTrophyStar;
      if (!rec || !rec.shiny || !rec.blob || rec.captureClipped || !lib || typeof document === 'undefined') return null;
      var assets = await trophyStarAssets();
      if (!assets) return null;
      var bitmap = await blobBitmap(rec.blob);
      if (!bitmap) return null;
      var w = bitmap.width, h = bitmap.height;
      if (!w || !h) return null;
      var c = document.createElement('canvas');
      c.width = w; c.height = h;
      var cx = c.getContext('2d', { willReadFrequently: true });
      if (!cx) return null;
      cx.drawImage(bitmap, 0, 0, w, h);
      var frame;
      try { frame = cx.getImageData(0, 0, w, h); } catch (e) { return null; }
      // A stored capture is at most 480 px wide and the printed star measures 12–18% of its
      // width (60 px on the 380 px reference card). An earlier 1.8–6% window found only an 8x6
      // fragment of the real sprite, so the range has to reach a fifth of the card.
      var hit = lib.findStar(frame, assets.union, lib.nameplateBounds(w, h), {
        minWidth: Math.max(11, Math.round(w * 0.03)),
        maxWidth: Math.max(20, Math.round(w * 0.2)),
        steps: 12,
        minScore: 0.72,
      });
      if (!hit) return null;
      var scrubbed = lib.scrubStar(frame, hit, assets.union);
      if (!scrubbed || !scrubbed.filled) return null;
      var out = cx.createImageData(w, h);
      out.data.set(scrubbed.data);
      cx.putImageData(out, 0, 0);
      // Only the encoded copy is kept: sixteen cached canvases would pin ~10 MB for the session.
      return { ok: true, url: c.toDataURL('image/png'), w: w, h: h, hit: hit, assets: assets };
    })().catch(function () { return null; });
    return trophyStarFixes[key];
  }

  /**
   * Swap the capture for its scrubbed copy and sit the animated strip exactly over the old star.
   * Only runs while this render's image is still the one mounted, so a fast next/prev cannot leave
   * a star on the wrong card.
   */
  function mountTrophyStar(img, rec, renderSeq) {
    if (!rec || !rec.shiny) return;
    var run = function () {
      prepareTrophyStar(rec).then(function (fix) {
        if (!trophyLightboxImageCurrent(img, renderSeq)) return;
        if (!fix || !fix.ok) return;                     // low confidence: never a blind overlay
        if (img.src !== fix.url) img.src = fix.url;
        if (ui.trophyLbStar) { try { ui.trophyLbStar.remove(); } catch (e) {} }
        ui.trophyLbStar = null;
        var stage = ui.trophyLbStage;
        if (!stage) return;
        var ir = img.getBoundingClientRect(), sr = stage.getBoundingClientRect();
        if (ir.width < 8 || ir.height < 8) return;
        var star = el('span', 'trophy-star');
        star.setAttribute('aria-hidden', 'true');
        star.style.left = (ir.left - sr.left + (fix.hit.x / fix.w) * ir.width) + 'px';
        star.style.top = (ir.top - sr.top + (fix.hit.y / fix.h) * ir.height) + 'px';
        var starW = Math.max(8, (fix.hit.w / fix.w) * ir.width);
        star.style.width = starW + 'px';
        star.style.height = Math.max(6, (fix.hit.h / fix.h) * ir.height) + 'px';
        // One frame is exactly one element width inside the 7x strip, so pixel offsets keep the
        // twinkle frame-aligned (percentage keyframes drift by up to 0.86 frame across seven steps).
        star.style.setProperty('--star-w', starW + 'px');
        star.style.setProperty('--star-rest', (-(fix.assets.bright || 0) * starW) + 'px');
        star.style.backgroundImage = 'url("' + fix.assets.strip + '")';
        stage.appendChild(star);
        ui.trophyLbStar = star;
      });
    };
    if (img.complete && img.naturalWidth) run();
    else img.addEventListener('load', run, { once: true });
  }

  function trophySpriteQuery(rec) {
    if (!rec || !rec.species || typeof document === 'undefined') return null;
    var raw = String(rec.species);
    var base = raw.replace(/^(Shiny|Golden)\s+/i, '').trim();
    try {
      if (window.AutoFishLedger && window.AutoFishLedger.speciesInfo) {
        var info = window.AutoFishLedger.speciesInfo(raw);
        if (info && info.base) base = info.base;
      }
    } catch (e) {}
    if (!base) return null;
    var cands = [base.toLowerCase()];
    var qm = base.replace(/\?/g, '-questionMark').toLowerCase();
    if (qm !== cands[0]) cands.push(qm);
    return {
      cacheKey: (rec.shiny ? 'shiny:' : 'base:') + base.toLowerCase(),
      cands: cands,
      order: rec.shiny ? ['shiny', 'base', 'ui'] : ['base', 'ui']
    };
  }

  function findTrophyAtlasHit(atlas, query) {
    var order = query.order;
    var cands = query.cands;
    for (var i = 0; i < order.length; i++) {
      for (var j = 0; j < cands.length; j++) {
        var hit = atlas[order[i] + ':' + cands[j]];
        if (hit) return hit;
      }
    }
    return null;
  }

  async function resolveTrophySprite(rec) {
    var query = trophySpriteQuery(rec);
    if (!query) return null;
    if (fishSpriteCache[query.cacheKey]) return fishSpriteCache[query.cacheKey];
    var atlas = await loadFishAtlas();
    return cropAtlasEntry(query.cacheKey, findTrophyAtlasHit(atlas, query));
  }

  /**
   * The animated species art. Returns null unless the species has more than one atlas frame, so
   * every still sprite keeps its existing path and only Billy Bass gets a strip.
   */
  async function resolveTrophySpriteAnimation(rec) {
    var query = trophySpriteQuery(rec);
    if (!query) return null;
    var cacheKey = 'strip:' + query.cacheKey;
    if (fishStripCache[cacheKey]) return fishStripCache[cacheKey];
    var atlas = await loadFishAtlas();
    var hit = findTrophyAtlasHit(atlas, query);
    if (!hit || !hit.frames || hit.frames.length < 2) return null;
    return cropAtlasStrip(cacheKey, hit);
  }

  function clearTrophyLbIdle() {
    if (trophyLbIdleTimer) {
      clearTimeout(trophyLbIdleTimer);
      trophyLbIdleTimer = null;
    }
  }

  /** One stable filename: species, rarity, and the day the card was caught. */
  function trophyDownloadName(rec, at) {
    var slug = function (text, fallback) {
      var out = String(text == null ? '' : text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      return out || fallback;
    };
    return 'autofish-' + slug(rec && rec.species, 'trophy') + '-' + slug(rec && rec.rarity, 'unknown') + '-' + dayKey(new Date(at || Date.now())) + '.png';
  }

  /** @param {Blob | null} blob @param {any} rec */
  function saveTrophyBlob(blob, rec) {
    if (!blob) return;
    if (typeof URL === 'undefined' || !URL.createObjectURL || !document.body) return;
    var url = URL.createObjectURL(blob);
    try {
      var a = document.createElement('a');
      a.href = url;
      a.download = trophyDownloadName(rec, rec.at);
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } finally {
      setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 1000);
    }
  }

  /**
   * Download the card. A shiny card whose star was located is composited with the brightest frame,
   * so the saved PNG matches the lightbox instead of keeping the flat baked star. Everything else
   * saves the stored blob unchanged.
   */
  function downloadTrophyPng(rec) {
    if (!rec || rec.captureClipped || !rec.blob) return;
    if (typeof URL === 'undefined' || !URL.createObjectURL || !document.body) return;
    if (!rec.shiny || typeof window.AutoFishTrophyStar === 'undefined') { saveTrophyBlob(rec.blob, rec); return; }
    prepareTrophyStar(rec).then(function (fix) {
      if (!fix || !fix.ok || typeof document === 'undefined') { saveTrophyBlob(rec.blob, rec); return; }
      try {
        var c = document.createElement('canvas');
        c.width = fix.w; c.height = fix.h;
        var got = c.getContext('2d');
        if (!got) { saveTrophyBlob(rec.blob, rec); return; }
        var dcx = /** @type {CanvasRenderingContext2D} */ (got);
        var done = function (blob) { saveTrophyBlob(blob || rec.blob, rec); };
        var base = new Image();
        base.onload = function () {
          try { dcx.drawImage(base, 0, 0, fix.w, fix.h); } catch (e) {}
          var strip = new Image();
          strip.onload = function () {
            try {
              dcx.imageSmoothingEnabled = false;
              var s = fix.assets.scale;
              var frameIdx = fix.assets.bright || 0;
              dcx.drawImage(strip, frameIdx * fix.assets.w * s, 0, fix.assets.w * s, fix.assets.h * s,
                fix.hit.x, fix.hit.y, fix.hit.w, fix.hit.h);
            } catch (e) {}
            c.toBlob(done, 'image/png');
          };
          strip.onerror = function () { c.toBlob(done, 'image/png'); };
          strip.src = fix.assets.strip;
        };
        base.onerror = function () { saveTrophyBlob(rec.blob, rec); };
        base.src = fix.url;
      } catch (e) {
        saveTrophyBlob(rec.blob, rec);
      }
    }).catch(function () { saveTrophyBlob(rec.blob, rec); });
  }

  /**
   * Hide the nav and the whole dock (Keep, Download, Close) together. A pointer or focus inside
   * the dock keeps it up, and focus moves to the lightbox before anything focused disappears.
   */
  function setTrophyLbChromeHidden(hidden) {
    if (!ui.trophyLightbox) return;
    hidden = !!hidden;
    var active = (root && root.activeElement) || document.activeElement;
    var dockFocused = !!(ui.trophyLbFoot && active && ui.trophyLbFoot.contains(active));
    if (hidden && (trophyLbHover || dockFocused)) {
      armTrophyLbIdle(LB_IDLE_MS);
      return;
    }
    if (hidden && active && (active === ui.trophyLbPrev || active === ui.trophyLbNext || active === ui.trophyLbKeep ||
      active === ui.trophyLbDownload || active === ui.trophyLbClose)) {
      try { ui.trophyLightbox.focus(); } catch (e) {}
    }
    ui.trophyLightbox.classList.toggle('chrome-idle', hidden);
    if (ui.trophyLbPrev) ui.trophyLbPrev.setAttribute('aria-hidden', hidden ? 'true' : 'false');
    if (ui.trophyLbNext) ui.trophyLbNext.setAttribute('aria-hidden', hidden ? 'true' : 'false');
    if (ui.trophyLbFoot) ui.trophyLbFoot.setAttribute('aria-hidden', hidden ? 'true' : 'false');
  }

  function armTrophyLbIdle(ms) {
    clearTrophyLbIdle();
    if (!trophyLightboxOpen) return;
    trophyLbIdleTimer = setTimeout(function () {
      trophyLbIdleTimer = null;
      if (trophyLightboxOpen) setTrophyLbChromeHidden(true);
    }, ms);
  }

  function showTrophyLbChrome() {
    if (!trophyLightboxOpen) return;
    setTrophyLbChromeHidden(false);
    armTrophyLbIdle(LB_IDLE_MS);
  }

  /** A pointer resting on the card or the dock is reading, not idling. */
  function setTrophyLbHover(on) {
    trophyLbHover = !!on;
    if (on) showTrophyLbChrome();
    else if (trophyLightboxOpen) armTrophyLbIdle(LB_IDLE_MS);
  }

  function onPanelBlur() {
    if (trophyLightboxOpen) armTrophyLbIdle(LB_BLUR_MS);
  }

  function onPanelFocus() {
    if (trophyLightboxOpen) showTrophyLbChrome();
  }

  function closeTrophyLightbox() {
    trophyLightboxOpen = false;
    trophyLbHover = false;
    clearTrophyLbIdle();
    if (trophyLbHintTimer) { clearTimeout(trophyLbHintTimer); trophyLbHintTimer = null; }
    if (ui.trophyLbHint) ui.trophyLbHint.classList.add('hide');
    setTrophyLbChromeHidden(false);
    var finish = function () {
      if (trophyLightboxOpen) return;
      revokeLightboxUrl();
      if (ui.trophyLbStage) ui.trophyLbStage.textContent = '';
      if (ui.trophyLightbox) {
        ui.trophyLightbox.classList.add('hide');
        ui.trophyLightbox.classList.remove('lb-closing', 'lb-opening');
      }
    };
    if (trophyLbCloseTimer) { clearTimeout(trophyLbCloseTimer); trophyLbCloseTimer = null; }
    if (ui.trophyLightbox && !reducedMotion()) {
      ui.trophyLightbox.classList.remove('lb-opening');
      ui.trophyLightbox.classList.add('lb-closing');
      trophyLbCloseTimer = setTimeout(function () {
        trophyLbCloseTimer = null;
        finish();
      }, 180);
    } else {
      finish();
    }
    var target = trophyLightboxReturnEl;
    trophyLightboxReturnEl = null;
    try {
      if (target && target.isConnected) target.focus();
      else if (ui.trophyRowBtn) ui.trophyRowBtn.focus();
    } catch (e) {}
  }

  function trophyMissingDetails(rec, note) {
    var normalized = rec && typeof rec === 'object' ? rec : {};
    var why = normalized.captureError
      ? String(normalized.captureError)
      : (!normalized.blob ? 'Captured before failure reasons were recorded.' : '');
    return { note: note || 'No card screenshot saved', why: why };
  }

  function trophyMissingNode(rec, note) {
    var detail = trophyMissingDetails(rec, note);
    var fallbackEl = el('div', 'trophy-lb-missing');
    fallbackEl.setAttribute('role', 'img');
    fallbackEl.setAttribute('aria-label', (rec && rec.species ? rec.species : 'Trophy') + ' catch card unavailable');
    fallbackEl.appendChild(el('div', 'trophy-lb-missing-label', (rec && rec.species) || 'Trophy'));
    fallbackEl.appendChild(el('div', 'trophy-lb-missing-note', detail.note));
    if (detail.why) fallbackEl.appendChild(el('div', 'trophy-lb-missing-why', detail.why));
    return fallbackEl;
  }

  function trophyMissingThumb(thumb, rec, note) {
    var detail = trophyMissingDetails(rec, note);
    thumb.textContent = '';
    var miss = uiIcon('image_not_supported', 'sm');
    miss.classList.add('trophy-none');
    thumb.appendChild(miss);
    thumb.title = detail.note + (detail.why ? ' · ' + detail.why : '');
  }

  function trophyLightboxImageCurrent(img, renderSeq) {
    return renderSeq === trophyLightboxRenderSeq &&
      trophyLightboxOpen &&
      !!ui.trophyLbStage &&
      !!img &&
      img.isConnected &&
      img.parentNode === ui.trophyLbStage;
  }

  function buildTrophyBadges(rec, container) {
    /** @param {string} text @param {string} color @param {string} [title] */
    function addBadge(text, color, title) {
      var b = el('span', 'trophy-badge', text);
      b.style.color = color;
      b.style.borderColor = color;
      if (title) b.title = title;
      container.appendChild(b);
    }
    if (rec.rarity) addBadge(rec.rarity, TIER_COLORS[rec.rarity] || '#aab4bf');
    if (rec.shiny) addBadge('Shiny', '#8be9fd');
    if (rec.golden) addBadge('Golden', '#ffd970');
    if (rec.keep) addBadge('Kept', '#5ad18b');
    if (rec.captureClipped) addBadge('Art cropped', '#f2c14e');
    // A stored card whose settle gate missed but which is still a real frame. The PNG is shown as
    // normal; the badge explains why the card may look mid-animation.
    if (rec.captureFallback) addBadge('Late capture', '#f2c14e', 'Saved after the settle gate timed out; the card may be mid-animation.');
  }

  function trophyLightboxStageCurrent(stage, renderSeq) {
    return renderSeq === trophyLightboxRenderSeq &&
      trophyLightboxOpen &&
      !!ui.trophyLbStage &&
      !!stage &&
      ui.trophyLbStage === stage &&
      stage.isConnected;
  }

  function trophySpriteFallback(rec, stage, renderSeq, note, slide, unavailableNote) {
    var unavailable = unavailableNote || 'Card art was clipped; species art unavailable.';
    // Old harness slices do not define the animation resolver; keep the still path in that case.
    var animPromise = Promise.resolve().then(function () {
      return typeof resolveTrophySpriteAnimation === 'function'
        ? resolveTrophySpriteAnimation(rec)
        : null;
    }).catch(function () { return null; });
    Promise.all([resolveTrophySprite(rec), animPromise]).then(function (found) {
      if (!trophyLightboxStageCurrent(stage, renderSeq)) return;
      var url = found[0];
      var anim = found[1];
      var moving = !!(anim && anim.url && anim.count > 1);
      if (!url && !moving) {
        stage.appendChild(trophyMissingNode(rec, unavailable));
        return;
      }
      var wrap = el('div', 'trophy-lb-fallback' + (slide ? ' slide-' + slide : ''));
      if (anim && anim.url && anim.count > 1) {
        // The strip is a data URL composited from the same atlas; the list thumb keeps using the
        // static first frame, so only the open lightbox pays for the animation.
        var billy = el('span', 'trophy-lb-billy');
        billy.setAttribute('role', 'img');
        billy.setAttribute('aria-label', rec.species + ' species art');
        billy.style.backgroundImage = 'url("' + anim.url + '")';
        billy.style.backgroundSize = (anim.count * 100) + '% 100%';
        billy.style.setProperty('aspect-ratio', anim.frameW + ' / ' + anim.frameH);
        billy.style.setProperty('--billy-frames', String(anim.count));
        wrap.appendChild(billy);
      } else {
        var img = document.createElement('img');
        img.className = 'trophy-lb-img trophy-sprite';
        img.src = url || '';
        img.alt = rec.species + ' species art';
        img.onerror = function () {
          if (!trophyLightboxStageCurrent(stage, renderSeq)) return;
          stage.textContent = '';
          stage.appendChild(trophyMissingNode(rec, unavailable));
        };
        wrap.appendChild(img);
      }
      wrap.appendChild(el('div', 'trophy-lb-clipped-note', note));
      stage.appendChild(wrap);
    }).catch(function () {
      if (!trophyLightboxStageCurrent(stage, renderSeq)) return;
      stage.appendChild(trophyMissingNode(rec, unavailable));
    });
  }

  /** Paint the stage for one lightbox record; clipped/missing records never touch a blob URL. */
  function paintTrophyLightboxArt(rec, stage, renderSeq, slide) {
    if (rec.captureClipped) {
      trophySpriteFallback(rec, stage, renderSeq,
        'Card capture reached the screen edge; showing species art instead.', slide);
    } else if (rec.blob && typeof URL !== 'undefined' && URL.createObjectURL) {
      var img = document.createElement('img');
      img.className = 'trophy-lb-img' + (slide ? ' slide-' + slide : '');
      trophyLightboxUrl = URL.createObjectURL(rec.blob);
      img.src = trophyLightboxUrl;
      img.alt = rec.species + ' catch card';
      img.onerror = function () {
        // A revoked image can report an error after the lightbox has moved on. Ignore any
        // error that does not belong to the image currently mounted for this render.
        if (!trophyLightboxImageCurrent(img, renderSeq)) return;
        revokeLightboxUrl();
        stage.textContent = '';
        stage.appendChild(trophyMissingNode(rec, 'Card screenshot could not be read.'));
      };
      stage.appendChild(img);
      if (typeof mountTrophyStar === 'function') mountTrophyStar(img, rec, renderSeq);
    } else {
      // A missing screenshot (including a settle failure) still has species art to show.
      trophySpriteFallback(rec, stage, renderSeq,
        'No card screenshot saved; showing species art instead.', slide,
        'No card screenshot saved; species art unavailable.');
    }
  }

  /** Update the Keep state, download state, badges and expiry without touching the card image. */
  function renderTrophyLightboxChrome(rec, rows) {
    if (!ui.trophyLightbox || !rec) return;
    if (ui.trophyLbPrev) ui.trophyLbPrev.classList.toggle('hide', rows.length <= 1);
    if (ui.trophyLbNext) ui.trophyLbNext.classList.toggle('hide', rows.length <= 1);
    if (ui.trophyLbKeep) {
      ui.trophyLbKeep.textContent = rec.keep ? 'Kept' : 'Keep';
      ui.trophyLbKeep.setAttribute('aria-pressed', rec.keep ? 'true' : 'false');
      ui.trophyLbKeep.title = rec.keep
        ? 'Kept cards survive 24h expiry; the 40-card cap still applies. Click to release.'
        : 'Keep this card past 24h; the 40-card cap still applies';
    }
    if (ui.trophyLbDownload) {
      var canDownload = !!(rec.blob && !rec.captureClipped);
      ui.trophyLbDownload.disabled = !canDownload;
      ui.trophyLbDownload.setAttribute('aria-disabled', canDownload ? 'false' : 'true');
      ui.trophyLbDownload.title = canDownload ? 'Download the saved full-art PNG' : 'No saved PNG for this card';
    }
    if (ui.trophyLbMeta) {
      ui.trophyLbMeta.textContent = '';
      var spName = el('b', null, rec.species);
      ui.trophyLbMeta.appendChild(spName);
      var lbBadges = el('div', 'trophy-badges');
      buildTrophyBadges(rec, lbBadges);
      if (lbBadges.childNodes.length) ui.trophyLbMeta.appendChild(lbBadges);
      var expiry = rec.keep ? 'kept' : (rec.at ? 'expires in ' + trophySpan(rec.at + TROPHY_TTL_MS - Date.now()) : '');
      var details = [rec.weight, rec.value, rec.at ? clockTime(rec.at) : '', expiry, (trophyLightboxIdx + 1) + ' of ' + rows.length].filter(Boolean);
      details.forEach(function (txt) {
        ui.trophyLbMeta.appendChild(el('span', 'trophy-lb-sep', '·'));
        ui.trophyLbMeta.appendChild(el('span', null, txt));
      });
    }
  }

  function renderTrophyLightbox() {
    if (!ui.trophyLightbox || !trophyLightboxOpen) return;
    var renderSeq = ++trophyLightboxRenderSeq;
    var slide = trophyLightboxSlide;
    trophyLightboxSlide = '';
    var rows = trophyCurrentRows;
    if (!rows.length) { closeTrophyLightbox(); return; }
    if (trophyLightboxIdx < 0) trophyLightboxIdx = rows.length - 1;
    if (trophyLightboxIdx >= rows.length) trophyLightboxIdx = 0;
    var rec = rows[trophyLightboxIdx];
    renderTrophyLightboxChrome(rec, rows);
    if (ui.trophyLbStage) {
      revokeLightboxUrl();
      ui.trophyLbStage.textContent = '';
      ui.trophyLbStar = null;
      paintTrophyLightboxArt(rec, ui.trophyLbStage, renderSeq, slide);
    }
  }

  /**
   * @param {number} idx
   * @param {HTMLElement | null} [trigger]
   */
  function openTrophyLightbox(idx, trigger) {
    if (!trophyCurrentRows.length || !ui.trophyLightbox) return;
    trophyLightboxIdx = idx || 0;
    trophyLightboxOpen = true;
    trophyLbHover = false;
    trophyLightboxReturnEl = trigger || null;
    trophyLightboxSlide = '';
    if (trophyLbCloseTimer) { clearTimeout(trophyLbCloseTimer); trophyLbCloseTimer = null; }
    if (ui.trophyLightbox) ui.trophyLightbox.classList.remove('lb-closing');
    if (ui.trophyLbHint && !trophyLbHintSeen) {
      trophyLbHintSeen = true;
      ui.trophyLbHint.classList.remove('hide');
      if (trophyLbHintTimer) clearTimeout(trophyLbHintTimer);
      trophyLbHintTimer = setTimeout(function () { if (ui.trophyLbHint) ui.trophyLbHint.classList.add('hide'); }, 6000);
    }
    ui.trophyLightbox.classList.remove('hide', 'lb-opening');
    ui.trophyLightbox.classList.add('lb-opening');
    setTrophyLbChromeHidden(false);
    renderTrophyLightbox();
    try { ui.trophyLightbox.focus(); } catch (e) {}
    showTrophyLbChrome();
  }

  /**
   * Swap the card between the run view and the trophy view. The popover fades either way; what
   * used to jump was the card's own height, because `.pop-open` hides the run body in one frame.
   * Freeze the current height, let the caller toggle the view, measure the new height, then animate.
   * Anything without layout (jsdom) or with reduced motion takes the instant path.
   */
  function swapCardView(apply, after) {
    var card = ui.card;
    var done = typeof after === 'function' ? after : function () {};
    // A reopen during the closing fade supersedes that fade instead of stacking two listeners.
    if (cardViewAnim && cardViewAnim.finish) cardViewAnim.finish();
    var startH = card && card.getBoundingClientRect ? card.getBoundingClientRect().height : 0;
    if (!card || !(startH > 0) || reducedMotion() || typeof requestAnimationFrame !== 'function') {
      apply();
      done();
      return;
    }
    if (cardViewTimer) { clearTimeout(cardViewTimer); cardViewTimer = null; }
    var finished = false;
    function finish() {
      if (finished) return;
      finished = true;
      if (cardViewTimer) { clearTimeout(cardViewTimer); cardViewTimer = null; }
      card.removeEventListener('transitionend', onEnd);
      card.classList.remove('view-anim');
      card.style.height = '';
      cardViewAnim = null;
      done();
    }
    function onEnd(e) {
      if (e && (e.target !== card || (e.propertyName && e.propertyName !== 'height'))) return;
      finish();
    }
    card.classList.add('view-anim');
    card.style.height = startH.toFixed(2) + 'px';
    apply();
    card.style.height = 'auto';
    var endH = card.getBoundingClientRect().height;
    card.style.height = startH.toFixed(2) + 'px';
    void card.offsetHeight;
    if (!(endH > 0) || Math.abs(endH - startH) < 1) { finish(); return; }
    cardViewAnim = { card: card, target: endH, finish: finish };
    card.addEventListener('transitionend', onEnd);
    requestAnimationFrame(function () {
      if (finished || !cardViewAnim || cardViewAnim.card !== card) return;
      card.style.height = cardViewAnim.target.toFixed(2) + 'px';
    });
    cardViewTimer = setTimeout(finish, 260);
  }

  /**
   * The trophy list paints after its IndexedDB read, so the first height measurement can be the
   * loading placeholder. Re-aim the running height transition at the real content height instead
   * of letting the card jump a second time.
   */
  function retargetCardView() {
    if (!cardViewAnim) return;
    var view = cardViewAnim;
    var card = view.card;
    var current = card.getBoundingClientRect().height;
    card.style.height = 'auto';
    var target = card.getBoundingClientRect().height;
    card.style.height = current.toFixed(2) + 'px';
    void card.offsetHeight;
    if (!(target > 0)) return;
    view.target = target;
    if (cardViewTimer) { clearTimeout(cardViewTimer); cardViewTimer = null; }
    cardViewTimer = setTimeout(function () {
      cardViewTimer = null;
      if (cardViewAnim === view) view.finish();
    }, 260);
    requestAnimationFrame(function () {
      if (cardViewAnim !== view) return;
      card.style.height = target.toFixed(2) + 'px';
    });
  }

  function closeTrophyPop() {
    if (trophyLightboxOpen) closeTrophyLightbox();
    trophyPopOpen = false;
    resetClearConfirm();
    resetCleanConfirm();
    // The rows, status and object URLs stay alive until the fade finishes: clearing them first
    // made the closing popover flash empty while it faded.
    var finishClose = function () {
      if (trophyPopOpen) return;
      trophyCurrentRows = [];
      revokeTrophyUrls();
      if (ui.trophyStatus) ui.trophyStatus.classList.add('hide');
      if (ui.trophyList) ui.trophyList.textContent = '';
      if (ui.trophyPop) {
        ui.trophyPop.classList.add('hide');
        ui.trophyPop.classList.remove('closing', 'opening');
      }
      place();
    };
    if (ui.trophyPop) {
      ui.trophyPop.classList.remove('opening');
      ui.trophyPop.classList.add('closing');
      swapCardView(function () {
        // The popover becomes an absolute layer over the returning run view while it fades out.
        if (ui.card) ui.card.classList.remove('pop-open');
      }, finishClose);
    } else {
      finishClose();
    }
  }

  function matchesTrophyFilter(rec, filter) {
    if (filter === 'Epic') return rec.rarity === 'Epic';
    if (filter === 'Legendary') return rec.rarity === 'Legendary';
    if (filter === 'Secret') return rec.rarity === 'Secret';
    if (filter === 'event') return isEventRarity(rec.rarity);
    if (filter === 'variant') return !!(rec.shiny || rec.golden);
    return true;
  }

  function trophyFilterCounts(rows) {
    var counts = { all: 0, Epic: 0, Legendary: 0, Secret: 0, event: 0, variant: 0 };
    (Array.isArray(rows) ? rows : []).forEach(function (rec) {
      if (!rec) return;
      counts.all++;
      if (rec.rarity === 'Epic') counts.Epic++;
      if (rec.rarity === 'Legendary') counts.Legendary++;
      if (rec.rarity === 'Secret') counts.Secret++;
      if (isEventRarity(rec.rarity)) counts.event++;
      if (rec.shiny || rec.golden) counts.variant++;
    });
    return counts;
  }

  function trophyFilterName(filter) {
    if (filter === 'Epic') return 'Epic trophy';
    if (filter === 'Legendary') return 'Legendary trophy';
    if (filter === 'Secret') return 'Secret trophy';
    if (filter === 'event') return 'Halloween/Christmas';
    if (filter === 'variant') return 'Shiny or Golden';
    return 'trophy';
  }

  function eventLedgerCounts() {
    var out = { Halloween: 0, Christmas: 0 };
    try {
      /** @type {any} */
      var book = (fish() && fish().log) ? fish().log() : null;
      /** @type {any[]} */
      var rows = (book && Array.isArray(book.byRarity)) ? book.byRarity : [];
      rows.forEach(function (r) {
        if (r && Object.prototype.hasOwnProperty.call(out, r.rarity)) out[r.rarity] = r.n || 0;
      });
      return out;
    } catch (e) {
      return null;
    }
  }

  function trophyEmptyText(filter, ledger) {
    if (filter === 'event') {
      var msg = 'No Halloween/Christmas cards saved in the last 24h. Event card capture starts with this build.';
      if (ledger && (ledger.Halloween || ledger.Christmas)) {
        msg += ' All-time ledger: ' + (ledger.Halloween || 0) + ' Halloween · ' + (ledger.Christmas || 0) + ' Christmas caught.';
      }
      return msg;
    }
    if (filter === 'variant') return 'No Shiny or Golden trophy cards saved in the last 24h.';
    if (filter !== 'all') return 'No ' + trophyFilterName(filter) + ' cards saved in the last 24h.';
    return 'No saved trophy cards in the last 24h. Only Epic, Legendary, Secret, event, Shiny and Golden catches are saved.';
  }

  function trophyWeightKg(rec) {
    var text = String(rec && rec.weight || '');
    try {
      var ledger = window.AutoFishLedger;
      if (ledger && typeof ledger.parseWeightKg === 'function') {
        var parsed = ledger.parseWeightKg(text);
        if (typeof parsed === 'number' && isFinite(parsed)) return parsed;
      }
    } catch (e) {}
    var m = /([0-9]+(?:\.[0-9]+)?)\s*(kg|g|t|lb)\b/i.exec(text);
    if (!m) return -1;
    var n = Number(m[1]);
    var unit = String(m[2]).toLowerCase();
    if (!isFinite(n)) return -1;
    if (unit === 'g') return n / 1000;
    if (unit === 't') return n * 1000;
    if (unit === 'lb') return n * 0.45359237;
    return n;
  }

  function trophyRarityRank(rec) {
    var order = { Common: 0, Uncommon: 1, Rare: 2, Epic: 3, Legendary: 4, Secret: 5, Halloween: 6, Christmas: 7 };
    return order[rec && rec.rarity] != null ? order[rec.rarity] : -1;
  }

  function trophySortDiff(a, b, sort) {
    var diff = 0;
    if (sort === 'rarity') diff = trophyRarityRank(b) - trophyRarityRank(a);
    else if (sort === 'weight') diff = trophyWeightKg(b) - trophyWeightKg(a);
    else diff = (Number(b && b.at) || 0) - (Number(a && a.at) || 0);
    if (diff) return diff;
    return (Number(b && b.at) || 0) - (Number(a && a.at) || 0);
  }

  function sortTrophyRows(rows, sort) {
    var copy = (Array.isArray(rows) ? rows : []).slice();
    copy.sort(function (a, b) { return trophySortDiff(a, b, sort); });
    return copy;
  }

  function groupTrophyRows(rows, sort) {
    /** @type {any[]} */
    var groups = [];
    var seen = {};
    (Array.isArray(rows) ? rows : []).forEach(function (rec) {
      if (!rec) return;
      var key = String(rec.species || '') + '|' + String(rec.rarity || '') +
        '|' + (rec.shiny ? 'shiny' : '') + '|' + (rec.golden ? 'golden' : '');
      if (!seen[key]) {
        seen[key] = { key: key, records: [], species: rec.species || 'Unknown' };
        groups.push(seen[key]);
      }
      seen[key].records.push(rec);
    });
    groups.forEach(function (group) {
      group.records.sort(function (a, b) { return (Number(b.at) || 0) - (Number(a.at) || 0); });
      group.count = group.records.length;
      group.rec = group.records[0];
    });
    // The row renders group.rec, so a group must be ordered by that visible representative,
    // not by whichever hidden member happened to sort first.
    if (sort) groups.sort(function (a, b) { return trophySortDiff(a.rec, b.rec, sort); });
    return groups;
  }

  /**
   * Paint one trophy-list thumbnail. A clipped record deliberately has no blob, so it must
   * enter the species-sprite branch and still degrade to the shared placeholder if that art fails.
   */
  function paintTrophyThumb(thumb, item, rec) {
    var thumbBroken = false;
    if (rec.blob && !rec.captureClipped && typeof URL !== 'undefined' && URL.createObjectURL) {
      var img = document.createElement('img');
      img.className = 'trophy-img';
      var objUrl = URL.createObjectURL(rec.blob);
      trophyUrls.push(objUrl);
      img.src = objUrl;
      img.alt = '';
      img.onerror = function () {
        thumbBroken = true;
        try { URL.revokeObjectURL(objUrl); } catch (e) {}
        var at = trophyUrls.indexOf(objUrl);
        if (at >= 0) trophyUrls.splice(at, 1);
        if (thumb.isConnected) trophyMissingThumb(thumb, rec, 'Card screenshot could not be read.');
      };
      thumb.appendChild(img);
    } else if (!rec.captureClipped) {
      trophyMissingThumb(thumb, rec, 'No card screenshot saved');
    }
    // 3.9.82 replaced the capture with the species sprite once the game atlas resolved; that is
    // the crisp list thumb the owner asked to keep, and the only image a missing or clipped
    // record has. A failed lookup leaves a readable capture alone instead of blanking it.
    resolveTrophySprite(rec).then(function (spriteUrl) {
      if (!spriteUrl || thumbBroken || !trophyPopOpen || !thumb.isConnected) {
        if (rec.captureClipped && thumb.isConnected) {
          item.title = 'Card art was clipped; species art unavailable.';
          trophyMissingThumb(thumb, rec, 'Card art was clipped; species art unavailable.');
        }
        return;
      }
      thumb.textContent = '';
      var sp = document.createElement('img');
      sp.className = 'trophy-img trophy-sprite';
      sp.src = spriteUrl;
      sp.alt = '';
      sp.onerror = function () {
        if (!trophyPopOpen || !thumb.isConnected || rec.blob) return;
        var note = rec.captureClipped
          ? 'Card art was clipped; species art unavailable.'
          : 'No card screenshot saved; species art unavailable.';
        item.title = note;
        trophyMissingThumb(thumb, rec, note);
      };
      if (rec.captureClipped) item.title = 'Card art was clipped; showing species art instead.';
      else if (!rec.blob) item.title = 'No card screenshot saved; showing species art instead.';
      thumb.appendChild(sp);
    }).catch(function () {
      if (rec.captureClipped && trophyPopOpen && thumb.isConnected) {
        item.title = 'Card art was clipped; species art unavailable.';
        trophyMissingThumb(thumb, rec, 'Card art was clipped; species art unavailable.');
      }
    });
  }

  async function renderTrophyPop() {
    if (!ui.trophyPop || !ui.trophyList || !trophyPopOpen) return;
    var freshRows = trophyListFresh;
    trophyListFresh = false;
    revokeTrophyUrls();
    var trophyHeading = 'Trophy cards · 24h from catch · ' + profileName();
    if (ui.trophyTitle) ui.trophyTitle.textContent = trophyHeading;
    if (ui.trophyPop) ui.trophyPop.setAttribute('aria-label', trophyHeading);
    ui.trophyList.textContent = '';
    ui.trophyList.appendChild(el('div', 'trophy-empty', 'Loading trophy cards…'));
    var allForProf = await listTrophyCards(profileName());
    var counts = trophyFilterCounts(allForProf);
    if (ui.trophyTabs) {
      ui.trophyTabs.forEach(function (btn) {
        var on = btn.dataset.filter === trophyFilter;
        var n = counts[btn.dataset.filter] || 0;
        var label = btn.dataset.label || btn.textContent || 'Trophy';
        btn.textContent = label + ' ' + n;
        btn.setAttribute('aria-label', 'Show ' + label + ' trophy cards (' + n + ')');
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    if (ui.trophyClear) ui.trophyClear.disabled = !allForProf.length;
    var info = trophyRetention(allForProf, Date.now());
    var cleanable = allForProf.filter(needsTrophyClean).length;
    if (ui.trophyHint) {
      var hintText = trophyRetentionText(info, Date.now());
      if (cleanable) hintText += ' · ' + cleanable + ' to clean';
      ui.trophyHint.textContent = hintText;
      ui.trophyHint.title = 'Each card expires 24h after its catch time. Kept cards survive expiry; the 40-card cap still applies.' +
        (cleanable ? ' · ' + cleanable + ' old card image' + (cleanable === 1 ? '' : 's') + ' can be cleaned; originals are kept.' : '') +
        (info.missing ? ' · ' + info.missing + ' missing screenshot' + (info.missing === 1 ? '' : 's') : '');
    }
    if (ui.trophyClean) {
      ui.trophyClean.disabled = trophyCleanBusy || !cleanable;
      ui.trophyClean.title = cleanable
        ? 'clean ' + cleanable + ' saved card image' + (cleanable === 1 ? '' : 's') + '; originals are kept for restore'
        : 'all saved card images are already clean';
    }
    if (ui.trophyRestore) {
      var backups = allForProf.filter(function (r) { return r.backupBlob; }).length;
      ui.trophyRestore.disabled = trophyCleanBusy || !backups;
      ui.trophyRestore.title = backups
        ? 'restore ' + backups + ' original card image' + (backups === 1 ? '' : 's')
        : 'no original card images to restore';
    }
    var rows = allForProf.filter(function (r) {
      return matchesTrophyFilter(r, trophyFilter);
    });
    var query = String(trophyQuery || '').trim().toLowerCase();
    if (query) rows = rows.filter(function (r) { return String(r.species || '').toLowerCase().indexOf(query) >= 0; });
    // Apply the stored cap again at render time: a legacy/failed-prune store must not grow the
    // catch row list past it.
    rows = sortTrophyRows(rows, trophySort).slice(0, TROPHY_CAP);
    var groups = groupTrophyRows(rows, trophySort);
    if (!trophyPopOpen || !ui.trophyList) return;
    trophyCurrentRows = rows;
    ui.trophyList.textContent = '';
    if (!rows.length) {
      var empty = query
        ? 'No saved trophy cards match “' + String(trophyQuery || '').trim() + '”.'
        : trophyEmptyText(trophyFilter, eventLedgerCounts());
      ui.trophyList.appendChild(el('div', 'trophy-empty', empty));
      place();
      return;
    }
    groups.forEach(function (group, groupIndex) {
      var rec = group.rec;
      var item = /** @type {HTMLButtonElement} */ (el('button', 'trophy-item'));
      item.type = 'button';
      if (freshRows) {
        item.classList.add('enter');
        var rowDelay = Math.min(groupIndex, 6) * 12;
        if (rowDelay) item.style.animationDelay = rowDelay + 'ms';
      }
      item.setAttribute('aria-label', 'Preview ' + rec.species + (rec.rarity ? ' (' + rec.rarity + ')' : '') + ' catch card' + (group.count > 1 ? '; ' + group.count + ' in this group' : ''));
      item.title = 'Click to view full card preview' + (group.count > 1 ? ' · ' + group.count + ' cards in this group' : '');
      var thumb = el('div', rec.golden ? 'trophy-thumb golden' : 'trophy-thumb');
      paintTrophyThumb(thumb, item, rec);
      item.appendChild(thumb);
      var info = el('div', 'trophy-info');
      info.appendChild(el('div', 'trophy-name', rec.species));
      var badges = el('div', 'trophy-badges');
      buildTrophyBadges(rec, badges);
      if (group.count > 1) badges.appendChild(el('span', 'trophy-badge trophy-count', '×' + group.count));
      if (badges.childNodes.length) info.appendChild(badges);
      var sub = [rec.weight, rec.value, rec.at ? clockTime(rec.at) : ''].filter(Boolean).join(' · ');
      info.appendChild(el('div', 'trophy-sub', sub || 'captured trophy'));
      item.appendChild(info);
      item.addEventListener('click', function () {
        trophyCurrentRows = group.records.slice();
        openTrophyLightbox(0, item);
      });
      ui.trophyList.appendChild(item);
    });
    retargetCardView();
    place();
  }

  function openTrophyPop(filter) {
    trophyFilter = filter || 'all';
    trophyPopOpen = true;
    trophyListFresh = true;
    resetClearConfirm();
    if (ui.trophyStatus) ui.trophyStatus.classList.add('hide');
    swapCardView(function () {
      if (ui.card) ui.card.classList.add('pop-open');
      if (ui.trophyPop) {
        ui.trophyPop.classList.remove('hide', 'closing', 'opening');
        void ui.trophyPop.offsetWidth;
        ui.trophyPop.classList.add('opening');
        try { ui.trophyPop.focus(); } catch (e) {}
      }
    }, function () {
      place();
    });
    renderTrophyPop();
  }

  /* ----------------------------------- bounded result-missing auto-reload ---- */

  function maybeAutoReloadResultMissing(status) {
    if (!resultMissingNow()) { reloadBlocked = false; return; }
    if (!autoRecoverOn()) return;
    var now = Date.now();
    // The grace belongs to the latch, not to this panel's tick history: a remount 55 s into a hold
    // must not restart the 60 s. Both sides must be wall clocks: status.resultMissingAt is the
    // core's performance.now() stamp, and comparing it with Date.now() made the grace look already
    // spent (the 3.9.88 audit's ~8 s reload). Prefer the wall stamp written with the latch; an old
    // core falls back to the session's own wall-clock hold time.
    var since = (status && typeof status.resultMissingWallAt === 'number' && status.resultMissingWallAt > 0)
      ? status.resultMissingWallAt
      : (state.resultSince || state.pausedAt || now);
    if (now - since < RESULT_MISSING_RELOAD_GRACE_MS) return;
    var gateFn = window.AutoFishSession && window.AutoFishSession.reloadGate;
    var gate = gateFn ? gateFn(readJSON(RELOAD_GUARD_KEY, []), now) : { allow: false, times: [] };
    if (!gate.allow) { reloadBlocked = true; return; }
    reloadBlocked = false;
    writeJSON(RELOAD_GUARD_KEY, gate.times);
    // Do not post the interrupted row here. The reloaded page owns it: checkInterrupted() either
    // offers Continue Flow (whose final stop row keeps the same run) or posts the one reload row
    // before starting clean. Posting before navigation as well double-counted the run whenever the
    // POST won the race against location.reload().
    writeJSON(LIVE_KEY, Object.assign(liveHeartbeat(), {
      pauseReason: 'result-missing',
      autoReload: true,
      // undefined is dropped by JSON.stringify, so Off writes no field at all.
      returnSpot: returnSpotPref || undefined,
    }));
    recordReceiptReload('result-missing', 'reloaded', true, now);
    persistReceiptDraft(now);
    autoReloadAt = now;
    heartbeatAt = now;
    try { window.location.reload(); } catch (e) {
      amendReceiptReload('reload-failed', false, now);
      persistReceiptDraft(now);
      banner = 'reload the game tab to clear the stuck catch';
    }
  }

  /* ------------------------------------ blind / panel-error repair ---- */

  /** One hold owns the frame: a blind or panel-error reload must not fire under it. */
  function repairHold(status) {
    if (status && (status.needsSeat || status.typing || status.profileOpen || status.playerBlocked)) return true;
    if (status && status.gift && status.gift.open) return true;
    return !!(focusOn || inFocusSession());
  }

  /**
   * A prompt sighting owns the loop. The core must tap it and wait for its dial; no detector,
   * stall, blind, crash or threat stop may end this state. A fresh `lastBubbleCause` covers the
   * case where the core saw the prompt a moment ago and the panel's own read is between frames.
   */
  function promptOnScreen(status) {
    try {
      var f = (typeof window !== 'undefined' && window.__fish) || null;
      if (f && typeof f.findBubble === 'function' && f.findBubble()) return true;
    } catch (e) {}
    return !!(status && typeof status.sinceBubbleMs === 'number' && status.sinceBubbleMs < 60000);
  }

  /** A stop that cannot be true while a prompt is on screen. */
  function promptBlocksStop(reason) {
    return reason === 'detector' || reason === 'cast-stall' || reason === 'no-catch' ||
      reason === 'core-crash' || reason === 'player-block' || reason === 'profile-open' ||
      reason === 'result-missing';
  }

  /**
   * The live dial-recovery finding, or null. A dial-recovery failure is a view-scale mismatch,
   * not a blind page: the panel recalibrates instead of reloading.
   */
  function dialRecoveryFinding() {
    try {
      var h = detectorHealthNow();
      var findings = h && h.findings;
      if (!findings) return null;
      for (var i = 0; i < findings.length; i++) {
        if (findings[i] && findings[i].code === 'dial-recovery-failed') return findings[i];
      }
    } catch (e) {}
    return null;
  }

  /**
   * One forced whole-surface dial recalibration, throttled to 10 s. Success keeps the run; three
   * failures stop with `detector` because a reload cannot change the view scale.
   */
  function maybeRecalibrateDial(status, now) {
    var finding = dialRecoveryFinding();
    if (!finding) { dialRecalFails = 0; return false; }
    if (!state || !status) return false;
    if (state.phase !== 'running' && state.phase !== 'paused') return false;
    if (document.visibilityState !== 'visible') return false;
    if (!gameReadable() || repairHold(status)) return false;
    // A prompt is not a missing dial. Do not spend a recalibration failure while it is visible.
    if (promptOnScreen(status)) { dialRecalFails = 0; return false; }
    now = now || Date.now();
    if (now - dialRecalAt < 10000) return false;
    dialRecalAt = now;
    /** @type {any} */
    var r = null;
    try {
      var f = fish();
      if (f && typeof f.recalibrateDial === 'function') r = f.recalibrateDial();
    } catch (e) { r = null; }
    if (r && r.ok) {
      dialRecalFails = 0;
      banner = 'dial found at this view size — fishing resumes';
      try { markPanelDirty(); } catch (e) {}
      return true;
    }
    dialRecalFails += 1;
    if (dialRecalFails >= 3) {
      banner = 'dial not found at this view size — stopped; recalibrate or reset the game view';
      dispatch({ type: 'stop', at: now, reason: 'detector', diag: guardDiag() });
    }
    return true;
  }

  /** Running with a live detector, or a retryable detector pause, with no hold in the way. */
  function blindRepairEligible(status) {
    if (!state || !status) return false;
    if (!gameReadable()) return false;
    if (document.visibilityState !== 'visible') return false;
    if (repairHold(status)) return false;
    if (promptOnScreen(status)) return false;
    // A dial-recovery failure means the widget is too large for the fixed search, not that the
    // page is blind. Reloading cannot fix the view scale; the recalibration path owns this.
    if (dialRecoveryFinding()) return false;
    if (state.phase === 'running') return !!status.running && !status.stalled;
    if (state.phase !== 'paused') return false;
    if (state.pauseReason !== 'no-catch' && state.pauseReason !== 'cast-stall') return false;
    // A spent cast-stall is already owned by the stall repair; a blind reload here would race it.
    if (state.pauseReason === 'cast-stall' && state.stallExhausted) return false;
    return true;
  }

  /** A persistent tick failure is repairable in any active phase except an explicit user hold. */
  function panelErrorEligible(status) {
    if (!state || !activePhase()) return false;
    if (state.phase === 'paused' && state.pauseReason === 'user') return false;
    if (document.visibilityState !== 'visible') return false;
    if (promptOnScreen(status)) return false;
    return !(status && repairHold(status));
  }

  /** True when the page has a readable game. A page without one (login screen, a reload still
   * loading) has nothing to read, so silence there is not a blind detector: reloading it would only
   * repeat the silence. Live 2026-12-07 that loop dragged a seated character to the return seat. */
  function gameReadable() {
    try {
      var f = (typeof window !== 'undefined' && window.__fish) || null;
      if (!f || !f.hasGame) return true;   // no core to ask: not a reason to block a repair
      return f.hasGame() !== false;
    } catch (e) { return false; }
  }

  /** The bounded reload gate, with the one shape every repair path uses. */
  function repairGate(now) {
    var gateFn = window.AutoFishSession && window.AutoFishSession.reloadGate;
    return gateFn ? gateFn(readJSON(RELOAD_GUARD_KEY, []), now) : { allow: false, times: [] };
  }

  /** The exact run travels with every repair reload, so the reloaded page can continue it. */
  function writeRepairHeartbeat(why) {
    writeJSON(LIVE_KEY, Object.assign(liveHeartbeat(), {
      pauseReason: why,
      autoReload: true,
      autoReloadWhy: why,
      returnSpot: returnSpotPref || undefined
    }));
  }

  /** Restore the last repair so a page that reloaded can still explain the navigation. */
  function restoreBlindReload() {
    lastBlindReload = readJSON(BLIND_RELOAD_KEY, null);
    if (!lastBlindReload || typeof lastBlindReload !== 'object') lastBlindReload = null;
  }

  /** A compact record of the last repair decision; never a promise that the reload navigated. */
  function recordBlindReload(why, outcome, status, blindMs, extra) {
    var facts = status ? blindFacts(status) : null;
    lastBlindReload = Object.assign({
      at: Date.now(),
      why: why,
      outcome: outcome,
      phase: state ? state.phase : null,
      pauseReason: state ? state.pauseReason : null,
      blindMs: blindMs == null ? null : Math.round(blindMs),
      sinceBubbleMs: facts ? facts.sinceBubbleMs : null,
      sinceDialMs: facts ? facts.sinceDialMs : null,
      tickErrors: tickErrors,
      lastTickError: lastTickError || null,
      retries: state ? (state.retries || 0) : 0
    }, extra || {});
    // Persist the decision before the navigation so the reloaded page can still explain why it
    // reopened. A refused gate or a failed reload overwrites it with the honest outcome.
    writeJSON(BLIND_RELOAD_KEY, lastBlindReload);
  }

  /**
   * The 3-minute blind repair. This is deliberately owned by health(), not the tick loop: a tick
   * that throws must not be able to disable the thing that repairs a blind detector. It runs
   * through the same 2/hour gate as every other reload; a refused gate stops the run instead of
   * leaving it blind forever.
   */
  function maybeAutoReloadBlind(status, now) {
    now = now || Date.now();
    if (!window.AutoFishSession || !state) return false;
    /** @type {number | null} */
    var blindMs = null;
    try {
      if (window.AutoFishSession.blindWarning) blindMs = window.AutoFishSession.blindWarning(blindFacts(status));
    } catch (e) { blindMs = null; }
    if (blindMs == null) { blindReloadBlocked = false; return false; }
    if (!autoRecoverOn() || !blindRepairEligible(status) || blindReloadBlocked) return false;
    if (now - autoReloadAt < 5000) return false;
    runRepairReload('detector-blind', status, blindMs, now, function () {
      blindReloadBlocked = true;
    });
    return true;
  }

  /**
   * The panel-error safety net. Three consecutive health checks with a growing tick-error count,
   * or a tick loop that has been dead for three guard intervals, reload and continue. A single
   * transient throw is not enough. The H1 investigation suggested this seam; the 2026-12-06
   * screenshot itself is explained by the no-catch retry ladder, so this is a backstop.
   */
  function maybeAutoReloadPanelError(status, now) {
    now = now || Date.now();
    if (!state || !panelErrorEligible(status)) { panelErrorChecks = 0; return false; }
    if (!autoRecoverOn()) { panelErrorChecks = 0; return false; }
    if (now - autoReloadAt < 5000) return false;
    var grew = healthTickErrors >= 0 && tickErrors > healthTickErrors;
    // Advance the baseline every check. Without this, one transient throw stays "growing" on every
    // later check and a healthy run reloads after three intervals.
    healthTickErrors = tickErrors;
    var stale = !!lastTickAt && now - lastTickAt > TICK_GUARD_MS * 3;
    if (!grew && !stale) { panelErrorChecks = 0; return false; }
    panelErrorChecks += 1;
    if (panelErrorChecks < 3) return false;
    panelErrorChecks = 0;
    runRepairReload('panel-error', status, null, now);
    return true;
  }

  /**
   * One reload transaction for the blind and panel-error repairs. The caller owns eligibility and
   * the per-arm latch/streak; this function owns the gate, continuation heartbeat, navigation and
   * the rollback that keeps a failed navigation from spending a gate slot. The optional onLatch
   * callback pins the blind caller's latch at the exact pre-helper points, including a throwing stop
   * or heartbeat; the panel arm passes none.
   */
  function runRepairReload(why, status, blindMs, now, onLatch) {
    var gate = repairGate(now);
    if (!gate.allow) {
      if (onLatch) onLatch();
      recordBlindReload(why, 'refused', status, blindMs);
      banner = why === 'detector-blind'
        ? 'detector blind for ' + Math.floor(blindMs / 60000) + ' min — auto-reload limit reached; reload the game tab'
        : 'panel error persisted — auto-reload limit reached; reload the game tab';
      recordReceiptReload(why, 'refused', false, now);
      dispatch({ type: 'stop', at: now, reason: why, diag: guardDiag() });
      return 'refused';
    }
    var priorGateTimes = readJSON(RELOAD_GUARD_KEY, []);
    writeJSON(RELOAD_GUARD_KEY, gate.times);
    recordBlindReload(why, 'reloaded', status, blindMs);
    if (onLatch) onLatch();
    autoReloadAt = now;
    heartbeatAt = now;
    writeRepairHeartbeat(why);
    recordReceiptReload(why, 'reloaded', true, now);
    persistReceiptDraft(now);
    try {
      window.location.reload();
      return 'reloaded';
    } catch (e) {
      // A refused navigation did not spend a reload; put the gate back so repeated attempts
      // cannot exhaust the 2/hour budget without a single page load.
      writeJSON(RELOAD_GUARD_KEY, priorGateTimes);
      recordBlindReload(why, 'reload-failed', status, blindMs);
      amendReceiptReload('reload-failed', false, now);
      persistReceiptDraft(now);
      banner = why === 'detector-blind'
        ? 'detector blind — the page would not reload; reload the game tab'
        : 'panel error — the page would not reload; reload the game tab';
      dispatch({ type: 'stop', at: now, reason: why, diag: guardDiag() });
      return 'reload-failed';
    }
  }

  /** The manual escape hatch for the blind/panel-error line. It never consumes the 2/hour gate. */
  function manualReloadGame() {
    if (!state || (state.phase !== 'running' && state.phase !== 'paused')) return;
    var now = Date.now();
        recordBlindReload('manual', 'reloaded', null, null);
    autoReloadAt = now;
    heartbeatAt = now;
    writeRepairHeartbeat('manual');
    recordReceiptReload('manual', 'reloaded', true, now);
    persistReceiptDraft(now);
    try {
      window.location.reload();
    } catch (e) {
      recordBlindReload('manual', 'reload-failed', null, null);
      amendReceiptReload('reload-failed', false, now);
      persistReceiptDraft(now);
      banner = 'the page would not reload; reload the game tab';
      markPanelDirty();
    }
  }

  /** The profile picker: every ledger or budget key that exists, plus the one in use. */
  function fillProfiles() {
    if (!ui.profile) return;
    var f = fish();
    var current = (f && f.logProfile) ? f.logProfile() : 'default';
    var names = [];
    try { names = (f && f.logProfiles) ? f.logProfiles() : []; } catch (e) { names = []; }
    // A profile that has a budget/cooldown but no catch yet has no ledger key, so logProfiles()
    // would drop it as soon as the user switches away. Keep those selectable too.
    try {
      var st = window.localStorage;
      for (var i = 0; i < (st.length || 0); i++) {
        var k = st.key(i);
        if (k && k.indexOf(BUDGET_PREFIX) === 0) {
          var n = k.slice(BUDGET_PREFIX.length);
          if (n && names.indexOf(n) < 0) names.push(n);
        }
      }
    } catch (e) { /* a blocked store simply has no discoverable profiles */ }
    if (names.indexOf('default') < 0) names.unshift('default');
    if (names.indexOf(current) < 0) names.push(current);
    ui.profile.textContent = '';
    names.forEach(function (name) {
      var opt = document.createElement('option');
      opt.value = name;
      opt.textContent = name;
      ui.profile.appendChild(opt);
    });
    ui.profile.value = current;
  }

  function activePhase() {
    return state && (state.phase === 'running' || state.phase === 'paused' || state.phase === 'waiting');
  }

  /**
   * A profile is a history partition, so it owns its day budget and its cooldown too. Switching one
   * mid-session would silently move the cap underneath a live run, so it is only allowed while idle.
   */
  function switchProfile(name) {
    var f = fish();
    if (!f || !f.logProfile) return false;
    if (activePhase()) {
      banner = 'stop the session before switching profiles';
      markPanelDirty();
      return false;
    }
    f.logProfile(name);
    savePrefs();
    var b = loadBudget();
    baseTodayMs = b.ms;
    budgetDay = b.day;
    state.todayMs = b.ms;
    state.fishingMs = 0;
    state.catchCount = 0;
    var flow = state.mode === 'flow';
    state.cooldownUntil = flow ? null : b.cooldownUntil;
    state.phase = (!flow && b.cooldownUntil) ? 'cooldown' : 'idle';
    state.stopReason = null;
    state.pauseReason = null;
    state.startedAt = null;
    state.lastTickAt = null;
    banner = '';
    syncBudget();
    loadReceipts(profileName());
    fillProfiles();
    refreshTrophyCounts();
    if (trophyPopOpen) renderTrophyPop();
    renderLog();
    markPanelDirty();
    return true;
  }

  /** @satisfies {Record<SessionAction['type'], (a: any) => void>} */
  var RUNNERS = {
    startCore: function (a) {
      // A new core has a fresh detector. The watchdog starts it without a reducer action, so clear
      // the old pause credit here rather than carrying it across the restart.
      if (window.AutoFishSession && state && window.AutoFishSession.clearBlindPause) {
        window.AutoFishSession.clearBlindPause(state);
      }
      // A second Start in the same page must see the minutes the first session just logged; the
      // reducer has already reset fishingMs, so the day's total has to come from the store.
      baseTodayMs = loadBudget().ms;
      // A core restart (including the watchdog's) starts a fresh catch sequence. Pin the session
      // count as its base, or the first tick reports zero and wipes a continued Flow's catches.
      state.baseCatchCount = state.catchCount || 0;
      var server = BASE || captureServer();
      var post = (window.__panel && (window.__panel.localCapture || window.__panel.postCatches) && server) ? server + '/catch' : null;
      fish().start({
        maxMinutes: a.maxMinutes,
        logUrl: post,
      });
    },
    stopCore: function () { try { fish().stop(); } catch (e) {} },
    pauseCore: function () { try { fish().pause(); } catch (e) {} },
    resumeCore: function () { try { fish().resume(); } catch (e) {} },
    // A seat pause leaves the core running to watch for the prompt. This flag forbids the one act
    // that would destroy what it is watching for: a cast retry that puts a line in the water.
    holdCasts: function (a) { try { fish().holdCasts(!!a.on); } catch (e) {} },
    // The last retry is spent. A reload is the only thing that can repair a cast the game never
    // answered, so it is the same bounded repair as a stuck catch: with Auto-recover on and the
    // 2/hour gate free, the page reloads and the reloaded page continues the same run; otherwise
    // the session ends with a line that says what to do.
    stallExhausted: function () {
      var at = Date.now();
      // A visible or just-seen prompt is the next cast, not an exhausted stall. Resume the prompt
      // path and never end the run on this hand-off.
      if (state && promptOnScreen(fish() && fish().status ? fish().status() : null)) {
        if (state.phase === 'paused') dispatch({ type: 'resume', at: at });
        banner = 'prompt visible — waiting for the dial';
        return;
      }
      // The dial is present but the fixed radius band cannot see it. This is the one repair a
      // reload cannot make: try the view-scale recalibration once, then stop honestly.
      /** @type {any} */
      var dialFinding = null;
      try { if (typeof dialRecoveryFinding === 'function') dialFinding = dialRecoveryFinding(); } catch (e) {}
      if (dialFinding) {
        /** @type {any} */
        var recal = null;
        try {
          recal = (window.__fish && typeof window.__fish.recalibrateDial === 'function')
            ? window.__fish.recalibrateDial() : null;
        } catch (e) { recal = null; }
        if (recal && recal.ok) {
          dispatch({ type: 'resume', at: at });
          banner = 'dial found at this view size — fishing resumes';
          return;
        }
        banner = 'dial not found at this view size — stopped; recalibrate or reset the game view';
        dispatch({ type: 'stop', at: at, reason: 'detector', diag: guardDiag() });
        return;
      }
      if (autoRecoverOn()) {
        var gateFn = window.AutoFishSession && window.AutoFishSession.reloadGate;
        var gate = gateFn ? gateFn(readJSON(RELOAD_GUARD_KEY, []), at) : { allow: false, times: [] };
        if (gate.allow) {
          writeJSON(RELOAD_GUARD_KEY, gate.times);
          // No row here: this is a repair, not the end of the run. The reloaded page continues the
          // same run, and an interrupted row would count the run twice.
          writeJSON(LIVE_KEY, Object.assign(liveHeartbeat(), {
            pauseReason: 'cast-stall',
            autoReload: true,
            autoReloadWhy: 'cast-stall',
            returnSpot: returnSpotPref || undefined
          }));
          autoReloadAt = at;
          heartbeatAt = at;
          recordReceiptReload('cast-stall', 'reloaded', true, at);
          persistReceiptDraft(at);
          try { window.location.reload(); return; } catch (e) {
            amendReceiptReload('reload-failed', false, at);
            persistReceiptDraft(at);
            /* a refused reload ends the run below */
          }
        }
      }
      // The stop has to carry its own fact: the banner outranks the worded last-stop line, and
      // without the silence it would say "no prompt" while hiding how long that silence was.
      var stalledFor = lastStall && typeof lastStall.sinceBubbleMs === 'number'
        ? ' for ' + Math.max(1, Math.round(lastStall.sinceBubbleMs / 60000)) + ' min'
        : '';
      banner = 'cast stalled — ' + stallRetryMax() + ' retries and still no prompt' + stalledFor + '; reload the game tab';
      dispatch({ type: 'stop', at: at, reason: 'cast-stall' });
    },
    wakeLock: function () { acquireWakeLock(); },
    releaseWakeLock: function () { releaseWakeLock(); },
    persist: function () { savePrefs(); writeHeartbeat(); syncBudget(); },
    sessionRow: function (a) { postSessionRow(a.reason, a.minutes, a.catches, undefined, guardNote(a.diag)); },
    refuse: function (a) {
      if (a.reason === 'cooldown') banner = 'cooling down — wait for the timer, or use Start now';
      else if (a.reason === 'result-missing') banner = 'the game has not answered the last catch — reload the game tab to recover';
      else if (a.reason === 'window') banner = 'clock window is closed — start after ' + state.window.start;
      else banner = 'daily cap reached — no more fishing today';
    }
  };

  function apply(actions) {
    (actions || []).forEach(function (a) {
      var run = RUNNERS[a.type];
      if (run) { try { run(a); } catch (e) { banner = 'action ' + a.type + ' failed: ' + e.message; } }
    });
    markPanelDirty();
  }

  function dispatch(fact) {
    // A prompt-visible state owns the loop. Drop a stop that contradicts it, and resume a paused
    // run so the core can tap the prompt and wait for the dial.
    if (fact && fact.type === 'stop' && promptBlocksStop(fact.reason) && promptOnScreen(fish() && fish().status ? fish().status() : null)) {
      if (state && state.phase === 'paused') dispatch({ type: 'resume', at: Date.now() });
      banner = 'prompt visible — waiting for the dial';
      markPanelDirty();
      return { state: state, actions: [] };
    }
    // Only an accepted Start begins a new crash-loop budget. A refused Start during cooldown used
    // to clear the window too, erasing the evidence of the loop that put the session there.
    var startedAt = state.startedAt;
    var out = /** @type {AutoFishSessionApi} */ (window.AutoFishSession).reduce(state, fact);
    if (fact.type === 'start' && out.state.startedAt !== startedAt) reviveTimes = [];
    // Clear stale pre-start/reload/info banners when a run explicitly starts, resumes, or is
    // manually stopped by the user; refused actions and programmatic stops keep their alerts.
    var clearsBanner = (fact.type === 'stop' && fact.reason === 'user') ||
      (out.actions || []).some(function (a) { return a.type === 'startCore' || a.type === 'resumeCore'; });
    if (clearsBanner) clearBannerState();
    var receiptBefore = state;
    state = out.state;
    apply(out.actions);
    observeReceiptTransition(receiptBefore, state, fact);
    return out;
  }

  /* -------------------------------------------------------- wake lock ----- */

  async function acquireWakeLock() {
    if (!navigator.wakeLock) { banner = 'this browser cannot hold the screen awake'; return; }
    try {
      wakeSentinel = await navigator.wakeLock.request('screen');
      wakeSentinel.addEventListener('release', function () { wakeSentinel = null; });
    } catch (e) {
      wakeSentinel = null;
      banner = 'screen may sleep — the game freezes when it does';
    }
  }

  function releaseWakeLock() {
    if (wakeSentinel) { try { wakeSentinel.release(); } catch (e) {} wakeSentinel = null; }
  }

  /* --------------------------------------------------------- heartbeat ---- */

  /** The one live-run shape every heartbeat consumer reads. */
  function liveHeartbeat() {
    // The exact run travels with the heartbeat, not just rounded minutes: a Flow reload offers
    // to continue the same run, and "2h 14m" has to mean 2h 14m rather than the nearest hour.
    return {
      startedAt: state.startedAt,
      phase: state.phase,
      mode: state.mode,
      minutes: Math.round(state.fishingMs / 60000),
      fishingMs: state.fishingMs,
      catches: state.catchCount,
      catchCount: state.catchCount,
      // The day's total including this run. A continued run spends the same budget, and the reloaded
      // page must not restart the day from the last 10 s budget write.
      todayMs: (state.todayMs || 0) + todaySessionMs(),
      at: Date.now()
    };
  }

  function writeHeartbeat() {
    if (state.phase === 'running' || state.phase === 'paused' || state.phase === 'waiting') {
      // A repair reload is the one writer that must win. It is about to navigate, and a periodic or
      // persist heartbeat landing after it would strip autoReload from the saved run - the reloaded
      // page would then post an interrupted row and end the run instead of continuing it.
      if (Date.now() - autoReloadAt < 5000) return;
      writeJSON(LIVE_KEY, liveHeartbeat());
    } else {
      // Every stop owns the clear, including a Timed stop that rests in cooldown: a refused reload
      // must not leave a resumable repair heartbeat for the next page to continue.
      try { localStorage.removeItem(LIVE_KEY); } catch (e) {}
    }
  }

  function checkInterrupted() {
    var live = readJSON(LIVE_KEY, null);
    if (!live) return '';
    try { localStorage.removeItem(LIVE_KEY); } catch (e) {}
    var minutes = typeof live.minutes === 'number' ? live.minutes : 0;
    var catches = typeof live.catches === 'number' ? live.catches : 0;
    var startedAt = typeof live.startedAt === 'number' ? live.startedAt : null;
    var resumeOn = loadPrefs().resumeAfterReload;

    // An auto-reload is a repair, not an interruption: it is the same run, so it continues without a
    // question and without a row, in both modes. The reload exists so a stuck catch cannot cost the
    // rest of the session. A refused start (cooldown, cap, window) falls through to the plain
    // interrupted-row path below, which is the honest answer for a run that cannot legally continue.
    if (live.autoReload === true && typeof live.at === 'number' && Date.now() - live.at <= FLOW_RESUME_WINDOW_MS) {
      var heldMs = typeof live.fishingMs === 'number' ? live.fishingMs : minutes * 60000;
      var heldCatches = typeof live.catchCount === 'number' ? live.catchCount : catches;
      // The mode is the run's, not this page's cached setting: a reload must not silently turn a
      // Flow run into a Timed one (or the reverse).
      if (live.mode === 'flow' || live.mode === 'timed') state.mode = live.mode;
      if (typeof live.todayMs === 'number' && live.todayMs > state.todayMs) {
        state.todayMs = live.todayMs;
        baseTodayMs = Math.max(baseTodayMs, live.todayMs);
      }
      // Arm the walk back before the core starts: the first frame after a reload is Main Town,
      // and a cast there is a wasted line plus a 45 s seat watchdog.
      var spotId = (typeof live.returnSpot === 'string' && live.returnSpot) ? live.returnSpot : null;
      var spot = spotId ? resolveReturnSpot(spotId) : null;
      // A seated character is already fishing. A repair reload never leaves one seated, so this is
      // the re-mounted page case: walking it across the world to the calibrated seat would stand it
      // up out of a chair the owner chose (live 2026-12-07: the walk was mistaken for the bot
      // fishing in the wrong zone).
      var seated = false;
      try {
        var core = fish();
        seated = !!(core && ((core.seatState && core.seatState() === true) || (core.findBubble && core.findBubble())));
      } catch (e) { seated = false; }
      var armed = false;
      if (spot && !seated) { try { armed = !!(fish() && fish().returnToSpot && fish().returnToSpot(spot.id)); } catch (e) { armed = false; } }
      var cont = dispatch({ type: 'start', at: Date.now(), restore: { fishingMs: heldMs, catchCount: heldCatches, startedAt: startedAt } });
      var continued = (cont.actions || []).some(function (a) { return a.type === 'startCore'; });
      if (continued && (state.phase === 'running' || state.phase === 'waiting')) {
        var done = live.autoReloadWhy === 'cast-stall'
          ? 'game reloaded after a stuck cast · run continued'
          : live.autoReloadWhy === 'detector-blind'
            ? 'game reloaded after a blind detector · run continued'
            : live.autoReloadWhy === 'panel-error'
              ? 'game reloaded after a panel error · run continued'
              : live.autoReloadWhy === 'manual'
                ? 'game reloaded manually · run continued'
                : 'game reloaded after a stuck catch · run continued';
        if (armed && spot) showTempBanner(done + ' · returning to the ' + spot.label, '', 12000);
        else if (spot && seated) showTempBanner(done + ' · already seated — not travelling', 'success', 8000);
        else if (spotId) showTempBanner(done + ' · unknown return seat "' + spotId + '" — not travelling; sit manually', 'warn', 12000);
        else showTempBanner(done, 'success', 8000);
        return done;
      }
      if (!continued && armed) { try { if (fish() && fish().travelCancel) fish().travelCancel('run not continued'); } catch (e) {} }
    }

    // Flow has no duration limit, so a reload can cost a multi-hour run. Offer the same run back
    // only while its last heartbeat is recent and the setting is on; a stale or paused run is not
    // silently relabelled as current.
    var freshFlow = resumeOn && live.mode === 'flow' &&
      typeof live.at === 'number' && Date.now() - live.at <= FLOW_RESUME_WINDOW_MS &&
      (live.phase === 'running' || live.autoReload);
    if (freshFlow) {
      var fishingMs = typeof live.fishingMs === 'number' ? live.fishingMs : minutes * 60000;
      var catchCount = typeof live.catchCount === 'number' ? live.catchCount : catches;
      showInlinePrompt({
        msg: 'Flow was interrupted by a reload with ' + minutesText(fishingMs) + ' and ' + catchCount +
          ' catches. Continue where it left off, or start a fresh run?',
        confirmLabel: 'Continue Flow',
        cancelLabel: 'Start fresh',
        onOk: function () {
          var out = dispatch({ type: 'start', at: Date.now(), restore: { fishingMs: fishingMs, catchCount: catchCount, startedAt: startedAt } });
          var accepted = (out.actions || []).some(function (a) { return a.type === 'startCore'; });
          if (accepted && (state.phase === 'running' || state.phase === 'waiting')) {
            showTempBanner('Flow continued · ' + minutesText(fishingMs) + ' · ' + catchCount + ' catches', 'success', 8000);
          }
        },
        onCancel: function () {
          postSessionRow('reload', minutes, catches, startedAt);
          if (state.phase === 'cooldown') return;
          if (state.mode !== 'flow' && state.todayMs >= state.dailyCapMs) return;
          dispatch({ type: 'start', at: Date.now() });
        }
      });
      return 'flow interrupted — continue or start fresh';
    }

    // The row is dated by the session's own start, not by this page load. fishserve buckets a row
    // on localDay(started_at), so an honest start files an overnight record under the day it began
    // and keeps those minutes out of today's cap. The old fallback made every interrupted row claim
    // to start now (live 2026-11-21: started_at 05:08:07.212Z, logged 05:08:07.856Z), which is how
    // a 110 minute night was counted against a 5.4 minute day.
    postSessionRow('reload', minutes, catches, startedAt);
    if (!resumeOn) return 'session interrupted by a reload — not resumed';
    // A hold is explicit: a reload must not turn a paused session into a running one, except a
    // bounded result-missing auto-reload where waiting-for-result forced the pause itself.
    if (live.phase === 'paused' && !live.autoReload) return 'paused session ended by the reload — start again when ready';
    if (state.phase === 'cooldown') return 'session ended by the reload — cooling down';
    if (state.mode !== 'flow' && state.todayMs >= state.dailyCapMs) return 'session ended by the reload — daily cap reached';
    // start() itself honours the clock window: outside it the session waits instead of fishing.
    dispatch({ type: 'start', at: Date.now() });
    return state.phase === 'waiting' ? 'waiting for the clock window after the reload' : 'session resumed after the reload';
  }

  /* -------------------------------------------------------------- DOM ----- */

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  // Lucide static icon paths, ISC licensed. They are inlined so the userscript keeps its
  // offline, zero-dependency contract: no lucide-react, icon font, CDN or runtime package.
  // https://lucide.dev/license
  var UI_ICONS = {
    play_arrow: [['polygon', { points: '6 3 20 12 6 21 6 3' }]],
    pause: [
      ['rect', { x: '14', y: '4', width: '4', height: '16', rx: '1' }],
      ['rect', { x: '6', y: '4', width: '4', height: '16', rx: '1' }]
    ],
    stop: [['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2' }]],
    refresh: [
      ['path', { d: 'M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1.06 6.67 2.93L21 8' }],
      ['path', { d: 'M21 3v5h-5' }]
    ],
    schedule: [
      ['circle', { cx: '12', cy: '12', r: '10' }],
      ['polyline', { points: '12 6 12 12 16 14' }]
    ],
    trophy: [
      ['path', { d: 'M6 9H4.5a2.5 2.5 0 0 1 0-5H6' }],
      ['path', { d: 'M18 9h1.5a2.5 2.5 0 0 0 0-5H18' }],
      ['path', { d: 'M4 22h16' }],
      ['path', { d: 'M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22' }],
      ['path', { d: 'M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22' }],
      ['path', { d: 'M18 2H6v7a6 6 0 0 0 12 0V2Z' }]
    ],
    download: [
      ['path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }],
      ['polyline', { points: '7 10 12 15 17 10' }],
      ['line', { x1: '12', x2: '12', y1: '15', y2: '3' }]
    ],
    tune: [
      ['line', { x1: '21', x2: '14', y1: '4', y2: '4' }],
      ['line', { x1: '10', x2: '3', y1: '4', y2: '4' }],
      ['line', { x1: '21', x2: '12', y1: '12', y2: '12' }],
      ['line', { x1: '8', x2: '3', y1: '12', y2: '12' }],
      ['line', { x1: '21', x2: '16', y1: '20', y2: '20' }],
      ['line', { x1: '12', x2: '3', y1: '20', y2: '20' }],
      ['line', { x1: '14', x2: '14', y1: '2', y2: '6' }],
      ['line', { x1: '8', x2: '8', y1: '10', y2: '14' }],
      ['line', { x1: '16', x2: '16', y1: '18', y2: '22' }]
    ],
    monitor_heart: [['path', { d: 'M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2' }]],
    flag: [
      ['path', { d: 'M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z' }],
      ['line', { x1: '4', x2: '4', y1: '22', y2: '15' }]
    ],
    chevron_right: [['path', { d: 'm9 18 6-6-6-6' }]],
    chevron_left: [['path', { d: 'm15 18-6-6 6-6' }]],
    close: [
      ['path', { d: 'M18 6 6 18' }],
      ['path', { d: 'm6 6 12 12' }]
    ],
    remove: [['path', { d: 'M5 12h14' }]],
    image_not_supported: [
      ['line', { x1: '2', x2: '22', y1: '2', y2: '22' }],
      ['path', { d: 'M10.41 10.41a2 2 0 1 1-2.83-2.83' }],
      ['line', { x1: '13.5', x2: '6', y1: '13.5', y2: '21' }],
      ['line', { x1: '18', x2: '21', y1: '12', y2: '15' }],
      ['path', { d: 'M3.59 3.59A2 2 0 0 0 3 5v14a2 2 0 0 0 2 2h14a2 2 0 0 0 1.41-.59' }],
      ['path', { d: 'M21 15V5a2 2 0 0 0-2-2H9' }]
    ]
  };

  /** @param {Element} svg @param {string} name */
  function fillIcon(svg, name) {
    (UI_ICONS[name] || []).forEach(function (def) {
      var node = document.createElementNS('http://www.w3.org/2000/svg', def[0]);
      Object.keys(def[1]).forEach(function (key) { node.setAttribute(key, def[1][key]); });
      svg.appendChild(node);
    });
  }

  /**
   * @param {string} name
   * @param {string} [cls]
   */
  function uiIcon(name, cls) {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('class', 'msi' + (cls ? ' ' + cls : ''));
    fillIcon(svg, name);
    return svg;
  }

  /**
   * @param {HTMLElement | null} btn
   * @param {string} iconName
   * @param {string} label
   */
  function setButtonAction(btn, iconName, label) {
    if (!btn) return;
    var icon = btn.querySelector('.msi');
    if (icon && UI_ICONS[iconName]) {
      while (icon.firstChild) icon.removeChild(icon.firstChild);
      fillIcon(icon, iconName);
    }
    var lab = btn.querySelector('.btn-label');
    if (lab) lab.textContent = label;
  }

  /**
   * One pointer listener shape for every specular control, one rAF for all of them. Writes only two
   * CSS variables, and only while a pointer is actually over the control.
   */
  var specularQueued = 0;
  /** @type {any} */
  var specularTarget = null;
  /** @type {PointerEvent | null} */
  var specularEvent = null;
  /** @param {PointerEvent} e */
  function specularMove(e) {
    if (typeof requestAnimationFrame !== 'function') return;
    specularTarget = /** @type {any} */ (e.currentTarget);
    specularEvent = e;
    if (specularQueued) return;
    specularQueued = requestAnimationFrame(function () {
      specularQueued = 0;
      var t = specularTarget, ev = specularEvent;
      if (!t || !ev || !t.isConnected) return;
      var r = t.getBoundingClientRect();
      if (!r.width || !r.height) return;
      t.style.setProperty('--mx', (((ev.clientX - r.left) / r.width) * 100).toFixed(1) + '%');
      t.style.setProperty('--my', (((ev.clientY - r.top) / r.height) * 100).toFixed(1) + '%');
    });
  }
  /** @param {HTMLElement | null | undefined} node */
  function wireSpecular(node) {
    if (node) node.addEventListener('pointermove', specularMove, { passive: true });
  }

  // 29 explicit stops: background-position percentages plus steps() drift by up to 1.79 frames
  // across the loop; one stop per frame keeps every frame on screen for exactly 1/29 of the cycle.
  var BILLY_FRAME_COUNT = 29;
  var BILLY_KEYFRAMES = (function () {
    var pct = function (value) {
      return value.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
    };
    var out = [];
    for (var i = 0; i < BILLY_FRAME_COUNT; i++) {
      out.push(pct((i / BILLY_FRAME_COUNT) * 100) + '%{background-position-x:' + pct((i / (BILLY_FRAME_COUNT - 1)) * 100) + '%}');
    }
    return out.join('');
  })();

  var CSS = [
    '/* motion: transitions animate paint properties only (opacity, transform, color, background-color, border-color); the measured accordion height and the animated card-view height are the sole layout exceptions, and visibility is a discrete focus gate */',
    ':host{all:initial;--af-bg:rgba(17,23,28,.82);--af-glass:rgba(17,23,28,.78);--af-glass-strong:rgba(17,23,28,.94);--af-glass-pop:rgba(17,23,28,.82);--af-glass-control:rgba(17,23,28,.72);--af-scrim:rgba(6,10,14,.64);--af-stroke:rgba(255,255,255,.16);--af-surface:rgba(255,255,255,.06);--af-surface-hi:rgba(255,255,255,.11);--af-text:#f0f4f7;--af-muted:#aab6c1;--af-dim:#94a1ac;--af-accent:#5ad18b;--af-warn:#f2c14e;--af-bad:#ff8fa3;--af-gold:#ffd970;--af-sky:#8be9fd;--af-highlight:inset 0 1px 0 rgba(255,255,255,.12);--af-shadow:0 18px 48px rgba(0,0,0,.50);--af-shadow-sm:0 10px 28px rgba(0,0,0,.44);--af-ease:cubic-bezier(.22,1,.36,1);--af-fast:120ms;--af-base:180ms;--af-ctl:transform var(--af-fast) var(--af-ease),background-color var(--af-fast) var(--af-ease),border-color var(--af-fast) var(--af-ease),color var(--af-fast) var(--af-ease),opacity var(--af-fast) var(--af-ease)}',
    '.wrap{position:relative;font:12px/1.45 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--af-text);user-select:none;-webkit-user-select:none}',
    '.card{position:relative;width:264px;max-width:calc(100vw - 24px);background:linear-gradient(145deg,rgba(255,255,255,.075),rgba(255,255,255,.018) 38%,transparent 62%),var(--af-bg);border:1px solid var(--af-stroke);border-radius:16px;box-shadow:var(--af-shadow),var(--af-highlight);backdrop-filter:blur(16px) saturate(1.15);-webkit-backdrop-filter:blur(16px) saturate(1.15);overflow:hidden}',
    // The card swaps between the run view and the trophy view. Its height is animated inline by
    // swapCardView(); without this rule the body/popover swap would resize the panel in one frame.
    '.card.view-anim{transition:height var(--af-base) var(--af-ease)}',
    '.head{display:flex;align-items:center;gap:8px;padding:9px 10px;background:rgba(255,255,255,.06);border-bottom:1px solid rgba(255,255,255,.06);cursor:grab}',
    '.head:active{cursor:grabbing}',
    '.dot{width:8px;height:8px;border-radius:50%;background:#5a6470;flex:none}',
    '.dot.running{background:var(--af-accent);box-shadow:0 0 0 3px rgba(90,209,139,.18)}',
    '.dot.waiting{background:var(--af-warn)}.dot.paused{background:#f08a4b}.dot.cooldown{background:#7aa2f7}',
    '.title{font-weight:600;letter-spacing:.2px;flex:1}',
    '.ver{flex:none;display:inline-flex;align-items:center;gap:3px;box-sizing:border-box;min-height:28px;padding:0 2px;border:1px solid transparent;border-radius:99px;color:var(--af-muted);font-size:11px;font-weight:600;line-height:1;letter-spacing:.3px;font-variant-numeric:tabular-nums;text-decoration:none;white-space:nowrap;cursor:default;transition:var(--af-ctl)}',
    '.ver .msi{display:none}',
    '.ver.update{cursor:pointer;color:#e6fff0;background:linear-gradient(180deg,rgba(90,209,139,.30),rgba(90,209,139,.13));border-color:rgba(90,209,139,.55);box-shadow:inset 0 1px 0 rgba(255,255,255,.18),0 4px 14px rgba(90,209,139,.14);padding:0 6px}',
    '.ver.update .msi{display:block;width:12px;height:12px;stroke-width:2}',
    '.ver.update .ver-label{font-weight:600}',
    '.ver.update:hover{background:linear-gradient(180deg,rgba(90,209,139,.40),rgba(90,209,139,.20));border-color:rgba(90,209,139,.75);box-shadow:inset 0 1px 0 rgba(255,255,255,.22),0 5px 16px rgba(90,209,139,.20);transform:translateY(-1px)}',
    '.ver.update:active{transform:translateY(1px) scale(.98)}',
    '.ver.update:focus-visible{outline:2px solid #5ad18b;outline-offset:2px}',
    '.chip{font-size:11px;letter-spacing:.5px;text-transform:uppercase;color:#aab4bf;border:1px solid rgba(255,255,255,.12);border-radius:99px;padding:1px 7px}',
    '.icon{border:0;background:transparent;color:var(--af-muted);font-size:13px;cursor:pointer;padding:2px 4px;min-height:28px;min-width:28px;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;gap:3px;transition:var(--af-ctl)}',
    '.icon:active{transform:scale(.96)}',
    '.msi{width:15px;height:15px;flex:none;fill:none;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round;display:block}',
    '.msi.sm{width:12px;height:12px}',
    '.msi.lg{width:18px;height:18px}',
    '.btn-label{min-width:0}',
    '.icon:hover{background:rgba(255,255,255,.08);color:var(--af-text)}',
    'button:focus-visible,.pill:focus-visible,[role="button"]:focus-visible,.sel:focus-visible,select:focus-visible{outline:2px solid #5ad18b;outline-offset:2px;border-radius:6px}',
    '.body{padding:10px;display:flex;flex-direction:column;gap:9px;max-height:calc(100vh - 70px);overflow-y:auto;scrollbar-gutter:stable}',
    // Old engines have no gutter property: reserve the same 6px as a pad instead of letting the
    // bar appear and shrink the content mid-session.
    '@supports not (scrollbar-gutter: stable){.body{padding-right:16px}}',
    '.body>*{flex:none}',
    '@media (min-height:480px){.body{max-height:calc(100vh - 180px)}}',
    '.body,.trophy-list,.perfjson{scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.18) transparent}',
    '.body::-webkit-scrollbar,.trophy-list::-webkit-scrollbar,.perfjson::-webkit-scrollbar{width:6px;height:6px}',
    '.body::-webkit-scrollbar-track,.trophy-list::-webkit-scrollbar-track,.perfjson::-webkit-scrollbar-track{background:transparent}',
    '.body::-webkit-scrollbar-thumb,.trophy-list::-webkit-scrollbar-thumb,.perfjson::-webkit-scrollbar-thumb{background:rgba(255,255,255,.16);border-radius:99px}',
    '.body::-webkit-scrollbar-thumb:hover,.trophy-list::-webkit-scrollbar-thumb:hover,.perfjson::-webkit-scrollbar-thumb:hover{background:rgba(255,255,255,.28)}',
    '.body::-webkit-scrollbar-button,.trophy-list::-webkit-scrollbar-button,.perfjson::-webkit-scrollbar-button{display:none;width:0;height:0}',
    '.row{display:flex;align-items:center;gap:6px}',
    '.row.tappable{cursor:pointer;border-radius:6px;padding:1px 4px;margin:0 -4px;transition:transform var(--af-fast) var(--af-ease)}',
    '.row.tappable:hover .label{color:#e8ecef}',
    '.row.tappable:hover .icon{background:rgba(255,255,255,.08);color:var(--af-text)}',
    '.row.tappable:active{transform:scale(.995)}',
    '.label{flex:1;color:#aab4bf}',
    '.seat-select{flex:none;max-width:152px;min-height:28px;background:var(--af-surface);color:#cfd6dd;border:1px solid rgba(255,255,255,.12);border-radius:7px;font:inherit;font-size:11px;padding:2px 3px}',
    '.step{display:flex;align-items:center;gap:4px;background:var(--af-surface);border-radius:9px;padding:2px}',
    '.step button{border:0;background:transparent;color:#cfd6dd;width:28px;height:28px;border-radius:7px;cursor:pointer;font-size:14px;line-height:1;transition:transform var(--af-fast) var(--af-ease)}',
    '.step button:hover{background:var(--af-surface-hi)}',
    '.step button:active{transform:scale(.94)}',
    '.step button:disabled{opacity:.3;cursor:default}',
    '.val{min-width:64px;width:64px;min-height:28px;text-align:center;font:inherit;font-variant-numeric:tabular-nums;color:#e8ecef;background:transparent;border:1px solid transparent;border-radius:7px;padding:2px 3px;outline:none}',
    '.val:hover{border-color:rgba(255,255,255,.12)}',
    '.val:focus{border-color:rgba(90,209,139,.55);background:rgba(255,255,255,.06)}',
    '.val[aria-invalid]{border-color:#a33a3a;background:rgba(163,58,58,.12)}',
    // Four glass stat tiles: a label over a tabular number, an inner rim, and one accent tile for
    // the number that matters most (time left). No layout shift: the same grid, same four leaves.
    '.meters{display:grid;grid-template-columns:1fr 1fr;gap:6px;padding-top:2px;border-top:1px solid rgba(255,255,255,.08)}',
    '.m{position:relative;display:flex;flex-direction:column;gap:1px;min-width:0;padding:5px 7px 6px;border-radius:10px;color:#93a0ab;background:linear-gradient(160deg,rgba(255,255,255,.075),rgba(255,255,255,.022) 55%,rgba(255,255,255,.008));border:1px solid rgba(255,255,255,.085);box-shadow:inset 0 1px 0 rgba(255,255,255,.10),0 1px 2px rgba(0,0,0,.16)}',
    '.m span{font-size:9.5px;letter-spacing:.09em;text-transform:uppercase;color:#93a0ab;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.m b{color:#f2f6f9;font-weight:650;font-size:13px;line-height:18px;font-variant-numeric:tabular-nums;letter-spacing:-.01em;white-space:nowrap}',
    '.m.hero{background:linear-gradient(160deg,rgba(90,209,139,.17),rgba(255,255,255,.03) 64%);border-color:rgba(90,209,139,.30);box-shadow:inset 0 1px 0 rgba(255,255,255,.14),0 2px 10px rgba(90,209,139,.08)}',
    '.m.hero span{color:#a9e8c4}',
    '.m.hero b{font-size:15px;line-height:18px}',
    '.actions{display:flex;gap:6px;position:relative}',
    // Specular glass: an inner top highlight, a gradient rim, and a sheen that follows the pointer
    // (--mx/--my written by one shared rAF listener). Opacity only, so hover costs a paint, not layout.
    '.primary,.secondary{position:relative;overflow:hidden;isolation:isolate}',
    '.primary::after,.secondary::after{content:"";position:absolute;inset:-40%;pointer-events:none;background:radial-gradient(120px circle at var(--mx,50%) var(--my,0%),rgba(255,255,255,.20),transparent 62%);opacity:0;transition:opacity 160ms var(--af-ease)}',
    '.primary:hover::after,.secondary:hover::after{opacity:1}',
    '.primary{flex:1;border:1px solid rgba(255,255,255,.14);border-radius:10px;padding:9px;font:inherit;font-weight:600;cursor:pointer;background:linear-gradient(180deg,#37916a,#2b7152);color:#eafff2;display:inline-flex;align-items:center;justify-content:center;gap:6px;box-shadow:inset 0 1px 0 rgba(255,255,255,.22),inset 0 -1px 0 rgba(0,0,0,.18),0 4px 14px rgba(0,0,0,.22);transition:transform var(--af-fast) var(--af-ease),border-color var(--af-fast) var(--af-ease)}',
    '.primary:hover{background:linear-gradient(180deg,#3d9d73,#2f7b59);border-color:rgba(255,255,255,.22);box-shadow:inset 0 1px 0 rgba(255,255,255,.26),0 6px 18px rgba(0,0,0,.26)}',
    '.primary:active{transform:translateY(1px) scale(.995)}',
    '.primary.stop{background:linear-gradient(180deg,rgba(172,64,64,.96),rgba(128,40,40,.96));border-color:rgba(255,150,150,.26);color:#ffecec}',
    '.primary.stop:hover{background:linear-gradient(180deg,#c04d4d,#923333);border-color:rgba(255,170,170,.38)}',
    '.primary:disabled{opacity:.45;cursor:default}',
    '.secondary{flex:none;border:1px solid rgba(255,255,255,.12);border-radius:10px;padding:9px 10px;font:inherit;font-weight:600;cursor:pointer;background:linear-gradient(180deg,rgba(255,255,255,.13),rgba(255,255,255,.07));color:#dfe5ea;display:inline-flex;align-items:center;justify-content:center;gap:6px;box-shadow:inset 0 1px 0 rgba(255,255,255,.14);transition:transform var(--af-fast) var(--af-ease),border-color var(--af-fast) var(--af-ease)}',
    '.secondary:hover{background:linear-gradient(180deg,rgba(255,255,255,.19),rgba(255,255,255,.10));border-color:rgba(255,255,255,.20)}',
    '.secondary:active{transform:translateY(1px) scale(.995)}',
    '.secondary:disabled{opacity:.45;cursor:default}',
    '.banner{font-size:11px;color:#f2c14e;background:rgba(242,193,78,.10);border-bottom:1px solid rgba(242,193,78,.22);padding:6px 10px}',
    '.banner:empty{display:none}',
    '.banner.seat{color:#ffc0b0;background:rgba(255,120,90,.14);border-bottom-color:rgba(255,120,90,.34)}',
    '.banner.gift{color:#ffd7ec;background:rgba(255,120,190,.14);border-bottom-color:rgba(255,120,190,.36)}',
    '.banner.focus{color:#cfe0ff;background:rgba(122,162,247,.12);border-bottom-color:rgba(122,162,247,.30)}',
    '.banner.typing{color:#cfe0ff;background:rgba(122,162,247,.12);border-bottom-color:rgba(122,162,247,.30)}',
    '.banner.info{color:#cfd6dd;background:rgba(255,255,255,.05);border-bottom-color:rgba(255,255,255,.12)}',
    // The hold's escape hatch. A real 28px button, outside the banner's status text, so the
    // status line stays a sentence and the action is reachable by keyboard and screen reader.
    '.gift-bar{display:flex;justify-content:flex-end;gap:6px;padding:0 10px 7px;background:rgba(255,120,190,.10);border-bottom:1px solid rgba(255,120,190,.28)}',
    '.gift-bar.hide{display:none}',
    '.gift-skip{min-height:28px;padding:3px 10px;border-radius:8px;border:1px solid rgba(255,190,220,.30);background:rgba(255,255,255,.07);color:#ffd7ec;font:inherit;font-size:11px;font-weight:600;cursor:pointer;transition:var(--af-ctl)}',
    '.gift-skip:hover{background:rgba(255,255,255,.14);border-color:rgba(255,190,220,.50)}',
    '.gift-skip:active{transform:scale(.97)}',
    '.dot.stalled{background:#ff6b6b;box-shadow:0 0 0 3px rgba(255,107,107,.20)}',
    '.banner.stall{color:#ffb3b3;background:rgba(255,90,90,.14);border-bottom-color:rgba(255,90,90,.34)}',
    '.banner.result{color:#ffd0a0;background:rgba(255,145,80,.14);border-bottom-color:rgba(255,145,80,.34)}',
    '.banner.blind{color:#ffc9a8;background:rgba(255,120,60,.14);border-bottom-color:rgba(255,120,60,.34)}',
    '.banner.panel-error{color:#ffb3b3;background:rgba(255,90,90,.16);border-bottom-color:rgba(255,90,90,.38)}',
    '.banner.success{color:#5ad18b;background:rgba(90,209,139,.12);border-bottom-color:rgba(90,209,139,.34)}',
    // The human escape hatch for a blind detector or a panel error. It sits below the status line,
    // never inside it, and uses the same neutral glass as the other secondary controls.
    '.reload-bar{display:flex;justify-content:flex-end;padding:0 10px 7px;background:rgba(255,255,255,.035);border-bottom:1px solid rgba(255,255,255,.10)}',
    '.reload-bar.hide{display:none}',
    '.reload-game{min-height:28px;padding:3px 10px;border-radius:8px;border:1px solid rgba(255,255,255,.16);background:linear-gradient(145deg,rgba(255,255,255,.12),rgba(255,255,255,.035) 45%,transparent 70%),rgba(17,23,28,.78);box-shadow:var(--af-highlight);backdrop-filter:blur(12px) saturate(1.1);-webkit-backdrop-filter:blur(12px) saturate(1.1);color:#dfe5ea;font:inherit;font-size:11px;font-weight:600;cursor:pointer;transition:var(--af-ctl)}',
    '.reload-game:hover{background:linear-gradient(145deg,rgba(255,255,255,.18),rgba(255,255,255,.055) 45%,transparent 70%),rgba(23,29,36,.86);border-color:rgba(255,255,255,.28);color:#f2f6f9}',
    '.reload-game:active{transform:scale(.97)}',
    '.reload-game:focus-visible{outline:2px solid rgba(90,209,139,.72);outline-offset:2px}',
    '.inline-prompt{display:flex;flex-direction:column;gap:6px;padding:8px 10px;background:rgba(255,255,255,.06);border-bottom:1px solid rgba(255,255,255,.12)}',
    '.inline-prompt.hide{display:none}',
    '.inline-prompt-msg{font-size:11px;color:#dfe5ea;line-height:1.35;white-space:pre-line}',
    '.inline-prompt-in{width:100%;box-sizing:border-box;min-height:28px;background:rgba(12,16,20,.92);border:1px solid rgba(255,255,255,.18);border-radius:7px;color:var(--af-text);font:inherit;font-size:11.5px;padding:5px 7px;outline:none}',
    '.inline-prompt-in:focus{border-color:var(--af-accent)}',
    '.inline-prompt-acts{display:flex;gap:6px;justify-content:flex-end}',
    '.inline-prompt-btn{border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.08);color:var(--af-text);font:inherit;font-size:11px;font-weight:600;padding:4px 10px;min-height:28px;border-radius:7px;cursor:pointer;transition:transform var(--af-fast) var(--af-ease)}',
    '.inline-prompt-btn:hover{background:rgba(255,255,255,.14)}',
    '.inline-prompt-btn:active{transform:scale(.97)}',
    '.inline-prompt-btn.ok{background:#2f7d5a;border-color:#2f7d5a;color:#eafff2}',
    '.inline-prompt-btn.danger{background:#a33a3a;border-color:#a33a3a;color:#ffecec}',
    '.logbox{display:flex;flex-direction:column;gap:4px;padding-top:6px;border-top:1px solid rgba(255,255,255,.08)}',
    // Spotlight row: the same button, one soft radial light that follows the pointer, a rim that
    // brightens, a count pill that glows, and a chevron that eases right. Focus ring is unchanged.
    '.trophy-bar{position:relative;display:flex;align-items:center;gap:8px;width:100%;min-height:36px;padding:6px 9px;border:1px solid rgba(255,255,255,.12);border-radius:10px;background:linear-gradient(160deg,rgba(255,255,255,.075),rgba(255,255,255,.022) 58%,rgba(255,255,255,.008));color:#dfe5ea;font:inherit;font-size:11.5px;font-weight:600;text-align:left;cursor:pointer;overflow:hidden;isolation:isolate;box-shadow:inset 0 1px 0 rgba(255,255,255,.10);transition:var(--af-ctl)}',
    '.trophy-bar::before{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(150px circle at var(--mx,50%) var(--my,50%),rgba(255,217,112,.16),transparent 62%);opacity:0;transition:opacity 160ms var(--af-ease)}',
    '.trophy-bar:hover{background:linear-gradient(160deg,rgba(255,255,255,.10),rgba(255,255,255,.035) 58%);border-color:rgba(255,255,255,.24);box-shadow:inset 0 1px 0 rgba(255,255,255,.16)}',
    '.trophy-bar:hover::before{opacity:1}',
    '.trophy-bar:hover .trophy-bar-count{color:#fff0c4;background:rgba(255,217,112,.14);box-shadow:0 0 12px rgba(255,217,112,.24)}',
    '.trophy-bar:hover .msi:last-child{transform:translateX(1.5px)}',
    '.trophy-bar .msi:last-child{transition:transform var(--af-fast) var(--af-ease)}',
    '.trophy-bar:active{transform:scale(.995)}',
    '.trophy-bar .trophy-bar-label{flex:1;min-width:0}',
    '.trophy-bar .trophy-bar-count{min-width:22px;padding:1px 6px;border-radius:99px;background:rgba(255,255,255,.08);color:#aab4bf;font-size:11px;font-variant-numeric:tabular-nums;text-align:center;transition:background-color var(--af-fast) var(--af-ease),color var(--af-fast) var(--af-ease)}',
    '.trophy-bar.has-cards .trophy-bar-count{color:#8fe6c0;background:rgba(126,231,199,.10)}',
    '.trophy-bar .msi{flex:none}',
    '.loghead{display:flex;align-items:center;gap:4px}',
    '.logmeta{font-size:11px;color:var(--af-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.logmeta.clickable,.tier.clickable{cursor:pointer;border-radius:6px;padding:1px 3px;transition:var(--af-ctl)}',
    '.logmeta.clickable{text-decoration:underline;text-decoration-style:dotted;text-underline-offset:3px}',
    '.tier.clickable{padding:0}',
    '.tier.clickable span{text-decoration:underline;text-decoration-style:dotted;text-underline-offset:2px}',
    '.logmeta.clickable:hover,.tier.clickable:hover{background:rgba(255,255,255,.10);color:var(--af-text)}',
    '.logmeta.clickable:active,.tier.clickable:active{background:rgba(255,255,255,.16);transform:scale(.97)}',
    '.icon.csv{font-size:11px;font-weight:600;padding:3px 7px;color:#b8c2cc;gap:4px}',
    '.icon.danger{font-size:11px;font-weight:600;color:var(--af-bad);padding:2px 6px}.icon.danger:disabled{opacity:.35;cursor:default}.icon.danger.armed{background:rgba(255,107,107,.16);color:#ffb3b3}',
    // While the panel is dragged the card is composited by transform and the live blur is off, so
    // moving it cannot repaint the game underneath on every pointer event.
    ':host(.dragging){will-change:transform}',
    ':host(.dragging) .card,:host(.dragging) .pill,:host(.dragging) .card *{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}',
    '.strip{display:flex;gap:4px}',
    '.tier{flex:1;display:flex;flex-direction:column;align-items:center;line-height:1.25}',
    '.tier b{font-size:11px;font-weight:600;font-variant-numeric:tabular-nums}',
    '.tier span{font-size:11px;letter-spacing:.3px;text-transform:uppercase;color:var(--af-muted)}',
    '.last{font-size:11px;color:var(--af-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.sel{background:var(--af-glass-control);border:1px solid rgba(255,255,255,.14);border-radius:8px;color:var(--af-text);font:inherit;font-size:11px;padding:2px 4px;min-height:28px;max-width:104px;transition:var(--af-ctl)}',
    '.sel:hover{border-color:rgba(255,255,255,.24);background:rgba(255,255,255,.10)}',
    '.sel:active{transform:scale(.99)}',
    '.sel option{background:#12161c;color:var(--af-text)}',
    '.perfbox{display:flex;flex-direction:column;gap:2px;padding:6px 7px;margin-top:2px;border:1px solid rgba(255,255,255,.07);cursor:pointer;border-radius:8px;transition:transform var(--af-fast) var(--af-ease)}',
    '.perfbox:hover{background:rgba(255,255,255,.05);border-color:rgba(255,255,255,.14)}',
    '.perfbox:active{transform:scale(.995)}',
    '.speciesbox{display:flex;flex-direction:column;padding:0 7px;margin-top:2px;border:1px solid rgba(255,255,255,.07);border-radius:8px}',
    '.species-head{display:flex;align-items:center;gap:5px;width:100%;min-height:28px;padding:4px 0;border:0;background:transparent;color:var(--af-muted);font:inherit;font-size:11px;text-align:left;cursor:pointer;border-radius:6px}',
    '.species-head:hover{color:var(--af-text);background:rgba(255,255,255,.05)}',
    '.species-head:focus-visible{outline:2px solid rgba(90,209,139,.55);outline-offset:2px}',
    '.species-title{font-weight:600;letter-spacing:.2px;white-space:nowrap}',
    '.species-summary{color:var(--af-muted);font-size:11px;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.species-head .chev{width:12px;height:12px;flex:none;transition:transform var(--af-fast) var(--af-ease)}',
    '.speciesbox.open .species-head .chev{transform:rotate(90deg)}',
    '.species-body{display:none;flex-direction:column;gap:4px;padding:0 0 6px}',
    '.speciesbox.open .species-body{display:flex}',
    '.species-line{font-size:11px;line-height:1.35;color:var(--af-muted);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}',
    '.species-tiers{display:flex;flex-direction:column;gap:3px}',
    '.species-tier{display:grid;grid-template-columns:58px 38px minmax(0,1fr);align-items:center;gap:5px;font-size:11px;line-height:1.2}',
    '.species-tier-name{color:var(--af-muted);white-space:nowrap}',
    '.species-tier-count{color:var(--af-muted);font-variant-numeric:tabular-nums;text-align:right;white-space:nowrap}',
    '.species-tier-track{height:4px;border-radius:99px;background:rgba(255,255,255,.08);overflow:hidden}',
    '.species-tier-fill{height:100%;border-radius:99px;min-width:0}',
    '.species-missing{max-height:132px;overflow:auto;padding-right:2px;font-size:11px;line-height:1.4;color:var(--af-muted);overflow-wrap:anywhere}',
    '.species-missing:focus-visible{outline:2px solid rgba(90,209,139,.55);outline-offset:2px}',
    '.receiptbox{display:flex;flex-direction:column;padding:6px 7px;margin-top:4px;border:1px solid rgba(255,255,255,.07);border-radius:8px}',
    '.receipt-head{display:flex;align-items:center;gap:5px;width:100%;min-height:28px;padding:0;border:0;background:transparent;color:var(--af-muted);font:inherit;font-size:11px;text-align:left;cursor:pointer;border-radius:6px}',
    '.receipt-head:hover{color:var(--af-text);background:rgba(255,255,255,.05)}',
    '.receipt-head:focus-visible{outline:2px solid rgba(90,209,139,.55);outline-offset:2px}',
    '.receipt-title{font-weight:600;letter-spacing:.2px;white-space:nowrap}',
    '.receipt-summary{color:var(--af-muted);font-size:11px;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.receipt-head .chev{width:12px;height:12px;flex:none;transition:transform var(--af-fast) var(--af-ease)}',
    '.receiptbox.open .receipt-head .chev{transform:rotate(90deg)}',
    '.receipt-body{display:none;flex-direction:column;gap:3px;padding-top:4px}',
    '.receiptbox.open .receipt-body{display:flex}',
    '.receipt-line{font-size:11px;line-height:1.35;color:var(--af-muted);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}',
    '.receipt-actions{display:flex;gap:5px;padding-top:2px}',
    '.receipt-btn{font-size:11px;padding:4px 7px;min-height:28px;flex:1 1 0}',
    '.perf{font-size:11px;color:var(--af-muted);font-variant-numeric:tabular-nums;letter-spacing:.2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.capture{font-size:11px;color:var(--af-muted);font-variant-numeric:tabular-nums;letter-spacing:.2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;border-radius:4px;transition:var(--af-ctl)}',
    '.capture[role="button"]{text-decoration:underline;text-decoration-style:dotted;text-underline-offset:3px;display:inline-block}',
    '.capture[role="button"]:hover{color:var(--af-text)}',
    '.capture[role="button"]:active{color:var(--af-accent);transform:scale(.97)}',
    '.capture.on{color:var(--af-accent)}.capture.warn{color:var(--af-warn)}',
    '.subhead{font-size:11px;font-weight:600;letter-spacing:.4px;text-transform:uppercase;color:#8b95a0;padding-top:4px;border-top:1px solid rgba(255,255,255,.06)}',
    '.subhead:first-child{padding-top:0;border-top:0}',
    '.chime-tiers-label{font-size:11px;color:#8b95a0;letter-spacing:.2px;margin-top:-2px}',
    // Three columns fit the full labels; the seventh (Christmas) sits centred on its own row.
    // Firefox has no GPU backdrop blur: every glass panel repaints the game under it. Keep the
    // gradient recipe, drop the live filter, and use the same opaque fallback the no-support rule uses.
    // Firefox has no GPU backdrop blur and older engines lack the property entirely; one block
    // owns the opaque fallback for both, so the later glass rules cannot leave a translucent state.
    '@supports ((not (backdrop-filter: blur(1px))) or (-moz-appearance:none)){.card,.pill,.chime-tier,.icon.mode,.reload-game,.trophy-lb-dock,.trophy-lb-nav,.trophy-lb-keep,.trophy-lb-download,.trophy-lb-close,.trophy-lb-hint,.trophy-lb-clipped-note{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;background-color:rgba(18,22,28,.96)!important}.card{background-color:rgba(18,22,28,.97)!important}.chime-tier.on,.icon.mode.flow-on{background-color:rgba(30,35,42,.96)!important}.reload-game,.trophy-lb-dock,.trophy-lb-nav,.trophy-lb-keep,.trophy-lb-download,.trophy-lb-close,.trophy-lb-hint,.trophy-lb-clipped-note{background-color:rgba(18,22,28,.92)!important}}',
    '.chime-tiers{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px}',
    // No ellipsis or hidden overflow on a chip: a narrow frame may wrap a label, but it can never
    // turn "Legendary" into "Legend…". Three tracks leave room for the longest label un-wrapped.
    // 4px side padding leaves enough track for the longest short label. The old 6px padding wrapped
    // "Halloween" onto a second line at the live 264px panel width.
    '.chime-tier{position:relative;min-width:0;border:1px solid var(--af-stroke);background:linear-gradient(145deg,rgba(255,255,255,.075),rgba(255,255,255,.018) 38%,transparent 62%),var(--af-glass-control);box-shadow:var(--af-highlight);backdrop-filter:blur(12px) saturate(1.1);-webkit-backdrop-filter:blur(12px) saturate(1.1);color:#aab4bf;font:inherit;font-size:11px;line-height:1.15;padding:4px;min-height:30px;border-radius:8px;cursor:pointer;white-space:normal;overflow:visible;isolation:isolate;text-overflow:clip;transition:var(--af-ctl)}',
    '.chime-tier:last-child{grid-column:2}',
    '.chime-tier:hover{background:linear-gradient(145deg,rgba(255,255,255,.12),rgba(255,255,255,.035) 38%,transparent 62%),rgba(17,23,28,.84);border-color:rgba(255,255,255,.26);color:#e8ecef;transform:translateY(-1px)}',
    '.chime-tier:focus-visible{outline:2px solid rgba(90,209,139,.72);outline-offset:2px;border-color:rgba(90,209,139,.52)}',
    '.chime-tier:disabled{opacity:.42;cursor:default;background:linear-gradient(145deg,rgba(255,255,255,.035),transparent 55%),rgba(17,23,28,.80);border-color:rgba(255,255,255,.08);color:#7f8993}',
    '.focus-status{font-size:11px;color:#8b95a0;padding:0 2px 2px;margin-top:-4px}',
    '.focus-status.on{color:#5ad18b}',
    '.focus-status.warn{color:#f2c14e}',
    '.chime-tier:active{transform:scale(.97)}',
    '.chime-tier::before{content:"";position:absolute;inset:0;pointer-events:none;border-radius:inherit;background:radial-gradient(120px circle at var(--mx,50%) var(--my,50%),rgba(255,217,112,.16),transparent 62%);opacity:0;transition:opacity 160ms var(--af-ease)}',
    '.chime-tier:hover::before{opacity:1}',
    // Selected is a brighter glass, not a green fill and not a dot: the label already says on/off
    // through aria-pressed, and the seven short labels are the only content the chip needs.
    '.chime-tier.on{border-color:rgba(255,255,255,.30);background:linear-gradient(145deg,rgba(255,255,255,.16),rgba(255,255,255,.045) 42%,transparent 70%),rgba(17,23,28,.78);box-shadow:var(--af-highlight),inset 0 1px 0 rgba(255,255,255,.16);color:#f2f6f9}',
    '.chime-vol{display:flex;align-items:center;gap:6px;flex:1 1 auto;min-width:0}',
    '.chime-vol-range{appearance:none;-webkit-appearance:none;flex:1 1 auto;min-width:0;width:100%;height:28px;margin:0;padding:0;background:transparent;cursor:pointer;accent-color:var(--af-accent)}',
    '.chime-vol-range:focus-visible{outline:2px solid rgba(90,209,139,.55);outline-offset:3px;border-radius:99px}',
    '.chime-vol-range::-webkit-slider-runnable-track{height:4px;border-radius:99px;background:linear-gradient(90deg,rgba(90,209,139,.85) 0 var(--vol-pct,33.3%),rgba(255,255,255,.14) var(--vol-pct,33.3%) 100%)}',
    '.chime-vol-range::-webkit-slider-thumb{appearance:none;-webkit-appearance:none;width:14px;height:14px;margin-top:-5px;border-radius:50%;background:#eafff4;border:2px solid var(--af-accent);box-shadow:0 1px 4px rgba(0,0,0,.35)}',
    '.chime-vol-range::-moz-range-track{height:4px;border-radius:99px;background:linear-gradient(90deg,rgba(90,209,139,.85) 0 var(--vol-pct,33.3%),rgba(255,255,255,.14) var(--vol-pct,33.3%) 100%)}',
    '.chime-vol-range::-moz-range-thumb{width:14px;height:14px;border-radius:50%;background:#eafff4;border:2px solid var(--af-accent);box-shadow:0 1px 4px rgba(0,0,0,.35)}',
    '.chime-vol-num{flex:none;min-width:38px;text-align:right;font-variant-numeric:tabular-nums;color:#e8ecef;font-size:11px}',
    '.timedgrp{display:flex;flex-direction:column;gap:9px}',
    // A static glass word: normal case, no wide tracking, no motion. It shares the chime/trophy
    // glass recipe (gradient, inner highlight, blur); Flow is a brighter neutral, never mint.
    // Base .icon owns a transform transition for the small icon buttons. Override it here: the Mode
    // pill must not inherit that transition, and it has no press transform of its own.
    '.icon.mode{display:inline-flex;position:relative;isolation:isolate;align-items:center;justify-content:center;width:auto;min-height:28px;padding:4px 11px;font-size:11px;font-weight:600;letter-spacing:normal;text-transform:none;border:1px solid var(--af-stroke);border-radius:8px;color:#aab4bf;background:linear-gradient(145deg,rgba(255,255,255,.075),rgba(255,255,255,.018) 38%,transparent 62%),var(--af-glass-control);box-shadow:var(--af-highlight);backdrop-filter:blur(12px) saturate(1.1);-webkit-backdrop-filter:blur(12px) saturate(1.1);transition-property:none}',
    '.icon.mode:hover{color:#e8ecef;border-color:rgba(255,255,255,.26);background:linear-gradient(145deg,rgba(255,255,255,.12),rgba(255,255,255,.035) 38%,transparent 62%),rgba(17,23,28,.84)}',
    '.icon.mode:active{transform:none}',
    '.icon.mode.flow-on{color:#e8ecef;border-color:rgba(255,255,255,.30);background:linear-gradient(145deg,rgba(255,255,255,.15),rgba(255,255,255,.045) 42%,transparent 70%),rgba(17,23,28,.78);box-shadow:var(--af-highlight),inset 0 1px 0 rgba(255,255,255,.14)}',
    '.icon.mode .mode-name{line-height:1}',
    '.icon.mode::before{content:"";position:absolute;inset:0;pointer-events:none;border-radius:inherit;background:radial-gradient(110px circle at var(--mx,50%) var(--my,50%),rgba(255,217,112,.14),transparent 62%);opacity:0;transition:opacity 160ms var(--af-ease)}',
    '.icon.mode:hover::before{opacity:1}',
    '.perfjson{margin:4px 0 0;max-height:150px;overflow:auto;font:10px/1.35 ui-monospace,SFMono-Regular,Menlo,monospace;color:#cfd6dd;white-space:pre-wrap;word-break:break-word;user-select:text;-webkit-user-select:text}',
    '.sec{border-top:1px solid rgba(255,255,255,.08)}',
    '.sechead{display:flex;align-items:center;gap:7px;width:100%;border:0;background:transparent;color:#aab4bf;font:inherit;font-size:11px;letter-spacing:.3px;padding:8px 0 7px;cursor:pointer;text-align:left;transition:transform var(--af-fast) var(--af-ease)}',
    '.sechead:hover{color:#e8ecef;background:rgba(255,255,255,.035)}',
    '.sechead:active{transform:scale(.995)}',
    '.sechead:focus-visible{outline:2px solid rgba(90,209,139,.55);outline-offset:2px;border-radius:6px}',
    '.chev{flex:none;display:inline-block;font-size:11px;color:#8b95a0;transition:transform var(--af-fast) var(--af-ease)}',
    '.sec.open .chev{transform:rotate(90deg)}',
    '.secbody{display:flex;flex-direction:column;gap:8px;padding-bottom:9px;max-height:0;opacity:0;overflow:hidden;pointer-events:none;transition:max-height var(--af-base) var(--af-ease),opacity var(--af-fast) var(--af-ease)}',
    '.secbody.is-open{max-height:1000px;opacity:1;overflow:visible;pointer-events:auto;padding-bottom:9px}',
    '.missions-scope{display:flex;flex-direction:column;gap:3px}',
    '.missions-head{font-size:11px;color:#8b95a0;letter-spacing:.3px}',
    '.missions-row{display:flex;gap:6px;align-items:baseline;font-size:11px}',
    '.missions-objective{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#dfe5ea}',
    '.missions-status{flex:none;color:#aab4bf}',
    '.missions-status.done{color:#5ad18b}',
    '.missions-status.claimable{color:#5ad18b;font-weight:700}',
    '.missions-reward{flex:none;color:#e8c766}',
    '.missions-empty{font-size:11px;color:#8b95a0}',
    '.pill{width:48px;height:48px;padding:0;color:var(--af-text);border-radius:14px;background:var(--af-glass);border:1px solid var(--af-stroke);box-shadow:var(--af-shadow-sm),var(--af-highlight);backdrop-filter:blur(16px) saturate(1.15);-webkit-backdrop-filter:blur(16px) saturate(1.15);display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:16px;transition:var(--af-ctl)}',
    '.pill:hover{border-color:rgba(255,255,255,.30);box-shadow:var(--af-shadow-sm),0 0 0 1px rgba(255,255,255,.06),var(--af-highlight)}',
    '.pill:active{transform:scale(.96)}',
    '.trophy-pop{position:absolute;inset:0;z-index:10;background:linear-gradient(155deg,rgba(255,255,255,.07),transparent 42%),var(--af-glass-pop);min-height:280px;max-height:440px;display:flex;flex-direction:column;gap:6px;padding:10px;opacity:1;transform:translateY(0) scale(1);transition:opacity var(--af-base) var(--af-ease),transform var(--af-base) var(--af-ease)}',
    '.trophy-pop.closing{opacity:0;transform:translateY(4px) scale(.985);pointer-events:none}',
    '@keyframes trophy-pop-in{from{opacity:0;transform:translateY(5px) scale(.985)}to{opacity:1;transform:translateY(0) scale(1)}}',
    '.trophy-pop.opening{animation:trophy-pop-in var(--af-base) var(--af-ease) both}',
    '.card.pop-open .body,.card.pop-open .banner,.card.pop-open .reload-bar,.card.pop-open .gift-bar{display:none!important}',
    '.card.pop-open .trophy-pop{position:relative;inset:auto}',
    '.trophy-status{font-size:11px;color:#5ad18b;padding:2px 0}',
    '.trophy-head{display:flex;align-items:center;gap:6px}',
    '.trophy-title{flex:1;font-weight:600;font-size:11.5px;color:#e8ecef}',
    '.trophy-tabs{display:flex;flex-wrap:wrap;gap:4px}',
    '.trophy-tab{border:1px solid transparent;background:rgba(255,255,255,.06);color:var(--af-muted);font:inherit;font-size:11px;padding:4px 8px;min-height:28px;border-radius:99px;cursor:pointer;transition:var(--af-ctl)}',
    '.trophy-tab:hover{background:rgba(255,255,255,.11);color:#e8ecef}',
    '.trophy-tab:active{transform:scale(.97)}',
    '.trophy-tab.active{background:rgba(90,209,139,.18);border-color:rgba(90,209,139,.28);color:#5ad18b}',
    '.trophy-toolbar{display:flex;align-items:center;gap:4px}',
    '.trophy-search{flex:1;min-width:0;box-sizing:border-box;background:var(--af-glass-control);border:1px solid rgba(255,255,255,.14);border-radius:7px;color:var(--af-text);font:inherit;font-size:11px;padding:4px 7px;min-height:28px;outline:none}',
    '.trophy-search:focus{border-color:var(--af-accent)}',
    '.trophy-search::placeholder{color:#6f7983}',
    '.trophy-sort{flex:none;max-width:78px;font-size:11px}',
    '.trophy-count{color:#cfd6dd;border-color:rgba(255,255,255,.18)}',
    '.trophy-list{flex:1;overflow-y:auto;overflow-x:hidden;display:flex;flex-direction:column;gap:5px;padding-right:4px}',
    '.trophy-foot{display:flex;align-items:center;justify-content:space-between;gap:4px;padding-top:6px;border-top:1px solid rgba(255,255,255,.08);font-size:11px;color:#8b95a0}',
    '.trophy-hint{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.trophy-actions{display:flex;align-items:center;gap:1px;flex:none}',
    '.trophy-actions .icon{font-size:11px;padding:2px 4px}',
    '.trophy-actions .icon:disabled{opacity:.3;cursor:default}',
    '.trophy-item{width:100%;font:inherit;text-align:left;cursor:pointer;display:flex;align-items:center;gap:8px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:9px;padding:6px;color:inherit;transition:var(--af-ctl)}',
    '.trophy-item:active{transform:scale(.995)}',
    // Rows fade in once per open (not on every filter or search keystroke). `backwards` lets the
    // shared :active transform take over the moment the entrance finishes.
    '@keyframes trophy-row-in{from{opacity:0;transform:translateY(3px)}to{opacity:1;transform:none}}',
    '.trophy-item.enter{animation:trophy-row-in var(--af-fast) var(--af-ease) backwards}',
    '.trophy-item:hover{background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.18)}',
    '.trophy-thumb{width:46px;height:52px;flex:none;border-radius:6px;background:rgba(0,0,0,.32);border:1px solid rgba(255,255,255,.06);display:flex;align-items:center;justify-content:center;overflow:hidden}',
    '.trophy-thumb.golden{border-color:rgba(255,217,112,.55);background:radial-gradient(circle,rgba(255,217,112,.16),rgba(0,0,0,.36));box-shadow:inset 0 0 10px rgba(255,217,112,.22)}',
    '.trophy-img{max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;display:block}',
    '.trophy-sprite{image-rendering:pixelated}',
    '.trophy-none{opacity:.55}',
    '.trophy-info{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}',
    '.trophy-name{font-size:11.5px;font-weight:600;color:#e8ecef;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.trophy-badges{display:flex;flex-wrap:wrap;gap:3px}',
    '.trophy-badge{font-size:11px;font-weight:600;letter-spacing:.2px;padding:0 5px;border-radius:99px;border:1px solid;background:rgba(255,255,255,.04);line-height:1.45}',
    '.trophy-sub{font-size:11px;color:#9aa4ae;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.trophy-empty{font-size:11px;color:#8b95a0;text-align:center;padding:24px 8px}',
    '.trophy-lightbox{position:fixed;inset:0;z-index:20;background:var(--af-scrim);backdrop-filter:none;-webkit-backdrop-filter:none;display:flex;align-items:center;justify-content:center;padding:24px;cursor:pointer;font:12px/1.45 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--af-text);user-select:none;-webkit-user-select:none}',
    '@keyframes trophy-lb-in{from{opacity:0}to{opacity:1}}',
    '.trophy-lightbox.lb-opening{animation:trophy-lb-in var(--af-base) var(--af-ease) both}',
    '.trophy-lightbox.lb-closing{opacity:0;pointer-events:none;transition:opacity var(--af-base) var(--af-ease)}',
    // The lightbox geometry is fixed: the shell has one height, the row is centred, and a hidden nav
    // keeps its slot. Stage x/y therefore cannot move between one-record and many-record groups.
    '.trophy-lb-shell{display:flex;flex-direction:column;align-items:center;gap:16px;width:min(94vw,660px);height:min(92vh,784px);cursor:default}',
    '.trophy-lb-row{display:flex;align-items:center;justify-content:center;gap:12px;width:100%}',
    // One fixed 4:5 stage for every record: a card, a padded card and a sprite all share the box,
    // so the lightbox does not resize or jump between records. 74vh*.8 is the width whose 4:5
    // height is exactly 74vh, so the aspect and the height cap bind together.
    '.trophy-lb-stage{display:flex;align-items:center;justify-content:center;flex:0 0 auto;width:min(82vw,calc(74vh*.8),520px,calc(100% - 96px));aspect-ratio:4/5;max-height:74vh;position:relative;z-index:0}',
    '.trophy-lb-img{max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;display:block}',
    '.trophy-lb-img.trophy-sprite{min-width:220px;min-height:220px;image-rendering:pixelated}',
    '.trophy-lb-nav{width:36px;height:36px;border-radius:99px;border:1px solid var(--af-stroke);background:var(--af-glass-control);box-shadow:var(--af-highlight);backdrop-filter:blur(12px) saturate(1.1);-webkit-backdrop-filter:blur(12px) saturate(1.1);color:var(--af-text);font:inherit;font-size:18px;line-height:1;display:flex;align-items:center;justify-content:center;cursor:pointer;flex:none;opacity:1;position:relative;z-index:2;transition:opacity var(--af-base) var(--af-ease),background-color var(--af-fast) var(--af-ease),transform var(--af-fast) var(--af-ease),visibility 0s}',
    '.trophy-lb-nav:hover{background:rgba(255,255,255,.18)}',
    '.trophy-lb-nav:active{transform:scale(.94)}',
    // Reserve the 36px button + 12px gap even when a group has one card; visibility keeps layout.
    '.trophy-lb-nav.hide{display:flex;visibility:hidden;pointer-events:none}',
    '.trophy-lb-dock{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:6px;width:auto;max-width:calc(100% - 32px);min-width:0;box-sizing:border-box;padding:6px 10px;border-radius:16px;background:var(--af-glass-control);box-shadow:var(--af-highlight);backdrop-filter:blur(12px) saturate(1.1);-webkit-backdrop-filter:blur(12px) saturate(1.1);border:1px solid var(--af-stroke);opacity:1;position:relative;z-index:2;transition:opacity var(--af-base) var(--af-ease),transform var(--af-base) var(--af-ease),visibility 0s}',
    '.trophy-lb-hint{align-self:center;font-size:11px;color:#cfd6dd;background:var(--af-glass-control);border:1px solid var(--af-stroke);border-radius:99px;padding:4px 10px;box-shadow:var(--af-highlight);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);pointer-events:none;animation:trophy-lb-in var(--af-base) var(--af-ease) both}',
    '@media (max-height:720px){.trophy-lb-hint{display:none!important}}',
    '.trophy-lightbox.chrome-idle .trophy-lb-nav,.trophy-lightbox.chrome-idle .trophy-lb-dock{opacity:0;visibility:hidden;pointer-events:none;transition:opacity var(--af-base) var(--af-ease),transform var(--af-base) var(--af-ease),visibility 0s linear var(--af-base)}',
    '.trophy-lightbox.chrome-idle .trophy-lb-nav{transform:scale(.92)}',
    '.trophy-lightbox.chrome-idle .trophy-lb-dock{transform:translateY(6px)}',
    '.trophy-lb-meta{display:flex;align-items:center;flex-wrap:wrap;justify-content:center;gap:6px;flex:1 1 auto;max-width:100%;min-width:0;padding:0;border:0;background:none;box-shadow:none;backdrop-filter:none;-webkit-backdrop-filter:none;font-size:11.5px;color:#dfe5ea;font-variant-numeric:tabular-nums;cursor:default;position:relative;z-index:2}',
    '.trophy-lb-meta b{min-width:0;overflow-wrap:anywhere}',
    '.trophy-lb-meta .trophy-badges{gap:4px}',
    '.trophy-lb-sep{color:var(--af-dim)}',
    '.trophy-lb-keep,.trophy-lb-download{border:1px solid rgba(255,255,255,.16);background:var(--af-glass-control);box-shadow:var(--af-highlight);backdrop-filter:blur(12px) saturate(1.1);-webkit-backdrop-filter:blur(12px) saturate(1.1);color:#cfd6dd;min-height:28px;padding:2px 9px;border-radius:99px;font:inherit;font-size:11px;cursor:pointer;flex:none;transition:var(--af-ctl)}',
    '.trophy-lb-keep:hover,.trophy-lb-download:hover{background:rgba(255,255,255,.15)}',
    '.trophy-lb-keep:active,.trophy-lb-download:active{transform:scale(.97)}',
    '.trophy-lb-keep[aria-pressed="true"]{background:rgba(90,209,139,.18);border-color:rgba(90,209,139,.45);color:#5ad18b}',
    '.trophy-lb-download:disabled,.trophy-lb-download[aria-disabled="true"]{opacity:.4;cursor:default;transform:none}',
    '.trophy-lb-close{border:0;background:var(--af-glass-strong);box-shadow:var(--af-highlight);backdrop-filter:blur(12px) saturate(1.1);-webkit-backdrop-filter:blur(12px) saturate(1.1);color:var(--af-muted);width:28px;height:28px;border-radius:99px;font-size:12px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;margin-left:2px;transition:var(--af-ctl)}',
    '.trophy-lb-close:active{transform:scale(.94)}',
    '.trophy-lb-close:hover{background:rgba(255,255,255,.22);color:var(--af-text)}',
    '.trophy-lb-missing{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;width:min(76vw,300px);max-width:100%;aspect-ratio:4/5;padding:24px;box-sizing:border-box;text-align:center;color:#cfd6dd;background:linear-gradient(160deg,rgba(34,39,47,.96),rgba(18,22,28,.96));border:2px dashed rgba(255,255,255,.18);border-radius:14px;box-shadow:var(--af-shadow)}',
    '.trophy-lb-missing-label{font-size:15px;font-weight:600;color:#e8ecef;overflow-wrap:anywhere}',
    '.trophy-lb-missing-note{font-size:11.5px;color:#aab4bf}',
    '.trophy-lb-missing-why{font-size:11px;color:#8b95a0;overflow-wrap:anywhere}',
    '.trophy-lb-fallback{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;max-width:100%}',
    // Billy Bass only: one 50x28 frame at a time from a 29-frame strip, lightbox-only. The list
    // thumb keeps the first-frame sprite, so the animation never runs behind a closed lightbox.
    '.trophy-lb-billy{display:block;flex:none;width:220px;max-width:100%;aspect-ratio:50/28;background-repeat:no-repeat;background-position:0 0;background-size:2900% 100%;image-rendering:pixelated;animation:trophy-billy-move 1.2s steps(1,end) infinite}',
    '@keyframes trophy-billy-move{' + BILLY_KEYFRAMES + '}',
    '.trophy-lb-clipped-note{max-width:min(76vw,340px);text-align:center;font-size:11px;color:#cfd6dd;background:var(--af-glass-control);border:1px solid var(--af-stroke);border-radius:10px;padding:5px 9px;box-shadow:var(--af-highlight);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px)}',
    '@keyframes trophy-lb-slide-next{from{opacity:0;transform:translateX(12px)}to{opacity:1;transform:translateX(0)}}',
    '@keyframes trophy-lb-slide-prev{from{opacity:0;transform:translateX(-12px)}to{opacity:1;transform:translateX(0)}}',
    '.trophy-lb-img.slide-next,.trophy-lb-fallback.slide-next{animation:trophy-lb-slide-next var(--af-base) var(--af-ease) both}',
    '.trophy-lb-img.slide-prev,.trophy-lb-fallback.slide-prev{animation:trophy-lb-slide-prev var(--af-base) var(--af-ease) both}',
    // The game's own twinkle, seven frames at steps(7). The capture's flat star is scrubbed in
    // memory and this sits exactly over its rect; a low-confidence match never gets here.
    '.trophy-star{--star-w:20px;--star-rest:0px;position:absolute;left:0;top:0;pointer-events:none;image-rendering:pixelated;background-repeat:no-repeat;background-size:700% 100%;filter:drop-shadow(0 0 3px rgba(255,217,112,.5));animation:trophy-star-twinkle .7s steps(7) infinite;z-index:1}',
    '@keyframes trophy-star-twinkle{from{background-position:0 0}to{background-position:calc(-7 * var(--star-w)) 0}}',

    '@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important;scroll-behavior:auto!important}.trophy-star{animation:none!important;background-position:var(--star-rest) 0}.trophy-lb-billy{animation:none!important;background-position:0 0}}',
    '.trophy-lightbox.hide{display:none}',
    '.hide{display:none}',
    '.sr-only{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0}'
  ].join('\n');

  // The eight rarity tiers the game uses, in ascending order. The strip shows all of them so an
  // empty tier reads as "none yet" instead of vanishing.
  var TIER_NAMES = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Secret', 'Halloween', 'Christmas'];
  var TIER_COLORS = {
    Common: '#aab4bf', Uncommon: '#7fd6a1', Rare: '#6cb6ff', Epic: '#b58cff',
    Legendary: '#f2c14e', Secret: '#ff8fa3', Halloween: '#ff9f5a', Christmas: '#8fe3e0'
  };

  function build() {
    ui = {};
    accordionSections = [];
    host = document.createElement('div');
    host.id = 'autofish-panel';
    host.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;';
    root = host.attachShadow({ mode: 'closed' });

    var style = document.createElement('style');
    style.textContent = CSS;
    root.appendChild(style);


    var wrap = el('div', 'wrap');
    var card = el('div', 'card');

    var head = el('div', 'head');
    var dot = el('div', 'dot');
    var title = el('div', 'title', 'AutoFish');
    var ver = el('a', 'ver');
    ver.target = '_blank';
    ver.rel = 'noopener noreferrer';
    ver.tabIndex = -1;
    ver.setAttribute('aria-disabled', 'true');
    ver.title = 'build ' + ((fish() && fish().version) || 'unknown');
    var verIcon = uiIcon('download', 'sm');
    var verLabel = el('span', 'ver-label', versionLabel());
    ver.append(verIcon, verLabel);
    var chip = el('div', 'chip', 'idle');
    var min = el('button', 'icon');
    min.type = 'button';
    min.appendChild(uiIcon('remove', 'sm'));
    min.title = 'collapse';
    min.setAttribute('aria-label', 'Collapse AutoFish panel');
    head.append(dot, title, ver, chip, min);

    var body = el('div', 'body');

    // Two tiers. A running session asks one question at a glance - is it working, and how much
    // budget is left - so the counters, the ledger and the Start/Pause pair stay on the surface,
    // while everything decided once (lengths, guards, profile, frame report) folds away below.
    var setSec = section('Session & guards', 'tune');
    var diagSec = section('Diagnostics', 'monitor_heart');
    // D1: read-only mission awareness. Collapsed by default like every tier-2 fold; the
    // reader never clicks anything in the game (HARD-2) and never claims (D2 stays out).
    var missionsSec = section('Missions', 'flag');
    ui.missionsRows = el('div', 'missions-body');
    missionsSec.body.appendChild(ui.missionsRows);

    setSec.body.appendChild(el('div', 'subhead', 'Schedule'));

    var modeRow = el('div', 'row');
    var modeLabel = el('div', 'label', 'Mode');
    var modeToggle = el('button', 'icon mode');
    modeToggle.type = 'button';
    modeToggle.title = 'Flow: fish nonstop until Stop · Timed: bounded by session, cooldown and daily cap';
    modeToggle.setAttribute('aria-label', 'Mode: Timed. Switch to Flow.');
    modeToggle.setAttribute('aria-pressed', 'false');
    // The mode control is a word in a static glass pill: no wave, no gradient, no motion.
    var modeName = el('span', 'mode-name', 'Timed');
    wireSpecular(modeToggle);
    modeToggle.append(modeName);
    modeRow.append(modeLabel, modeToggle);
    setSec.body.appendChild(modeRow);

    var timedWrap = el('div', 'timedgrp');
    timedWrap.append(
      stepperRow('Session', 'dur'),
      stepperRow('Cooldown', 'cool'),
      stepperRow('Daily time cap', 'cap')
    );

    // clock window
    var winRow = el('div', 'row');
    var winLabel = el('div', 'label', 'Clock window');
    var winToggle = el('button', 'icon', 'off');
    winToggle.type = 'button';
    winToggle.title = 'run only between two times';
    winRow.append(winLabel, winToggle);
    timedWrap.appendChild(winRow);

    var timeRow = el('div', 'row');
    timeRow.appendChild(stepper('from', 15));
    timeRow.appendChild(stepper('to', 15));
    timedWrap.appendChild(timeRow);

    // Rest, then run again in Timed mode.
    var chainRow = el('div', 'row');
    var chainLabel = el('div', 'label', 'Auto-start next run');
    var chainToggle = el('button', 'icon', 'off');
    chainToggle.type = 'button';
    chainToggle.title = 'after the cooldown, start the next session on its own (still bounded by the window and the cap)';
    chainRow.append(chainLabel, chainToggle);
    timedWrap.appendChild(chainRow);
    setSec.body.appendChild(timedWrap);

    setSec.body.appendChild(el('div', 'subhead', 'Safety guards'));
    setSec.body.appendChild(stepperRow('Stop when hidden', 'hidden'));

    // cosmetic only: quietens the in-session Cozier upsell, see setUpsellHidden()
    var upsellRow = el('div', 'row');
    var upsellLabel = el('div', 'label', 'Hide Cozier popup');
    var upsellToggle = el('button', 'icon', upsellOn ? 'on' : 'off');
    upsellToggle.type = 'button';
    upsellToggle.title = 'hide the in-session Cozier upsell (cosmetic: a free account still cannot fish in focus)';
    upsellRow.append(upsellLabel, upsellToggle);
    setSec.body.appendChild(upsellRow);

    // Pause & hide in focus: stop the run and clear the game's own prompt sprites while a focus
    // session is active. One toggle: hiding only makes sense while the run is held.
    var focusRow = el('div', 'row');
    var focusLabel = el('div', 'label', 'Pause & hide in focus');
    var focusToggle = el('button', 'icon', focusOn ? 'on' : 'off');
    focusToggle.type = 'button';
    focusToggle.title = 'pause autofish and hide the CAST!/REEL! bubble plus the lure/bait icon on the game\'s separate sparse UI layer while a focus session is active';
    focusRow.append(focusLabel, focusToggle);
    setSec.body.appendChild(focusRow);
    var focusStatus = el('div', 'focus-status hide', '');
    focusStatus.setAttribute('role', 'status');
    focusStatus.setAttribute('aria-live', 'polite');
    setSec.body.appendChild(focusStatus);

    // D2: claiming is a real game input, so it is opt-in and stays off until the owner turns it
    // on. The pass it arms stands down in focus sessions and Cozier upsells (HARD-1).
    var claimRow = el('div', 'row');
    var claimLabel = el('div', 'label', 'Auto-claim missions');
    var claimToggle = el('button', 'icon', autoClaimPref ? 'on' : 'off');
    claimToggle.type = 'button';
    claimToggle.title = 'claim completed quests via their own claim buttons (off by default; stands down in focus sessions and Cozier upsells)';
    claimRow.append(claimLabel, claimToggle);
    setSec.body.appendChild(claimRow);

    var reloadRow = el('div', 'row');
    var reloadLabel = el('div', 'label', 'Resume after reload');
    var reloadToggle = el('button', 'icon', (window.__panel && window.__panel.resumeAfterReload) ? 'on' : 'off');
    reloadToggle.type = 'button';
    reloadToggle.title = 'start a session again after a page reload; a stuck catch has its own guard below';
    reloadRow.append(reloadLabel, reloadToggle);
    setSec.body.appendChild(reloadRow);

    // The only exit from a game that never sends its fishing result is a reload, so it is a guard
    // of its own: on by default, bounded (<=2/h), and the run continues where it left off.
    var recoverRow = el('div', 'row');
    var recoverLabel = el('div', 'label', 'Auto-recover a stuck game');
    var recoverToggle = el('button', 'icon', (window.__panel && window.__panel.autoRecover === false) ? 'off' : 'on');
    recoverToggle.type = 'button';
    recoverToggle.title = 'after 60 s with no result, or a cast that never lands, reload the game tab (<=2/h) and continue the same run; off leaves the clock held for a manual Reload game';
    recoverRow.append(recoverLabel, recoverToggle);
    setSec.body.appendChild(recoverRow);

    // Where a repair reload walks back to. A native select keeps the 264 px glass panel and its
    // keyboard behaviour; Off writes no returnSpot, so the repair reload still continues the run
    // and the existing manual seat hold explains the missing seat.
    var seatRow = el('div', 'row');
    var seatRowLabel = el('div', 'label', 'Repair return spot');
    var seatSelect = /** @type {HTMLSelectElement} */ (el('select', 'seat-select'));
    seatSelect.setAttribute('aria-label', 'Repair return spot');
    seatSelect.title = 'where an auto-reload walks back to before the run continues; Off skips the walk and leaves the manual seat hold';
    var seatSpots = travelSpots();
    Object.keys(seatSpots).forEach(function (id) {
      var spotDef = seatSpots[id];
      var opt = document.createElement('option');
      opt.value = id;
      opt.textContent = spotDef.menuLabel || spotDef.label || spotDef.zoneLabel || id;
      seatSelect.appendChild(opt);
    });
    var seatOff = document.createElement('option');
    seatOff.value = '';
    seatOff.textContent = 'Off — stay put';
    seatSelect.appendChild(seatOff);
    seatSelect.value = returnSpotPref;
    seatRow.append(seatRowLabel, seatSelect);
    setSec.body.appendChild(seatRow);

    setSec.body.appendChild(el('div', 'subhead', 'Alerts & capture'));

    var chimeRow = el('div', 'row');
    var chimeLabel = el('div', 'label', 'Rare catch chime');
    var chimeToggle = el('button', 'icon', rareChimePref ? 'on' : 'off');
    chimeToggle.type = 'button';
    chimeToggle.title = 'play a short Web Audio motif for Epic, Legendary, Secret, Golden, Shiny, or HAL/CHR catches; plain Rare is silent';
    chimeRow.append(chimeLabel, chimeToggle);
    setSec.body.appendChild(chimeRow);

    // The master switch silences everything; this grid chooses which of the seven motifs may
    // sound. It stays compact so the 264px panel keeps its original HUD footprint.
    var chimeTiersLabel = el('div', 'chime-tiers-label', 'Chime tiers');
    var chimeTiers = el('div', 'chime-tiers');
    chimeTiers.setAttribute('role', 'group');
    chimeTiers.setAttribute('aria-label', 'Catch chime tiers');
    ui.chimeTierButtons = {};
    CHIME_TIER_KEYS.forEach(function (kind) {
      var tierBtn = el('button', 'chime-tier', CHIME_TIER_SHORT[kind]);
      tierBtn.type = 'button';
      tierBtn.dataset.kind = kind;
      tierBtn.setAttribute('aria-label', CHIME_TIER_LABELS[kind] + ' catch chime');
      tierBtn.setAttribute('aria-pressed', rareChimeTiers[kind] ? 'true' : 'false');
      tierBtn.title = 'audition and toggle the ' + CHIME_TIER_LABELS[kind] + ' catch motif';
      wireSpecular(tierBtn);
      tierBtn.addEventListener('click', function () {
        rareChimeTiers[kind] = !rareChimeTiers[kind];
        rareChimeTiersStored = true;
        if (window.__panel) window.__panel.rareChimeTiers = Object.assign({}, rareChimeTiers);
        syncChimeTierButtons();
        savePrefs();
        if (rareChimeTiers[kind]) {
          unlockAudio();
          playCatchChime(kind, true);
        }
      });
      ui.chimeTierButtons[kind] = tierBtn;
      chimeTiers.appendChild(tierBtn);
    });
    setSec.body.appendChild(chimeTiersLabel);
    setSec.body.appendChild(chimeTiers);

    // Level only. The brighter voices are the permanent set now; there is no style choice to
    // explain or lose on a reload.
    var chimeVolRow = el('div', 'row');
    var chimeVolLabel = el('div', 'label', 'Chime volume');
    var chimeVolBox = el('div', 'chime-vol');
    var chimeVolRange = /** @type {HTMLInputElement} */ (el('input', 'chime-vol-range'));
    chimeVolRange.type = 'range';
    chimeVolRange.min = '60';
    chimeVolRange.max = '180';
    chimeVolRange.step = '5';
    chimeVolRange.value = String(chimeVolumePref);
    chimeVolRange.setAttribute('aria-label', 'Catch chime volume');
    chimeVolRange.setAttribute('aria-valuetext', chimeVolumePref + ' percent');
    chimeVolRange.title = 'Catch chime volume — 60% to 180%; double-click for 100%';
    var chimeVolNum = el('span', 'chime-vol-num', chimeVolumePref + '%');
    chimeVolNum.setAttribute('aria-hidden', 'true');
    var normalizeChimeVolume = function (value) {
      var num = Number(value);
      if (!isFinite(num)) return chimeVolumePref;
      return Math.min(180, Math.max(60, Math.round(num / 5) * 5));
    };
    var previewChimeVolume = function () {
      unlockAudio();
      playCatchChime('epic', true);
    };
    // Drag and arrow keys update the visible number immediately; persistence and the audible
    // preview wait for the committed change, so a drag is one setting and one sound.
    chimeVolRange.addEventListener('input', function () {
      chimeVolumePref = normalizeChimeVolume(chimeVolRange.value);
      syncChimeControls(false);           // no live-region churn on every drag frame
    });
    chimeVolRange.addEventListener('change', function () {
      chimeVolumePref = normalizeChimeVolume(chimeVolRange.value);
      syncChimeControls();
      savePrefs();
      previewChimeVolume();
    });
    chimeVolRange.addEventListener('dblclick', function () {
      chimeVolumePref = 100;
      syncChimeControls();
      savePrefs();
      previewChimeVolume();
    });
    chimeVolBox.append(chimeVolRange, chimeVolNum);
    var chimeVolStatus = el('span', 'sr-only chime-vol-status', '');
    chimeVolStatus.setAttribute('role', 'status');
    chimeVolStatus.setAttribute('aria-live', 'polite');
    chimeVolRow.append(chimeVolLabel, chimeVolBox, chimeVolStatus);
    setSec.body.appendChild(chimeVolRow);
    ui.chimeVolRange = chimeVolRange;
    ui.chimeVolNum = chimeVolNum;
    ui.chimeVolStatus = chimeVolStatus;
    syncChimeControls();

    // Unified fishserve opt-in: streams catches to catches.csv and loads the 5-minute sampler.
    var captureRow = el('div', 'row');
    var captureLabel = el('div', 'label', 'Local capture');
    var captureToggle = el('button', 'icon', overnightPref ? 'on' : 'off');
    captureToggle.type = 'button';
    captureToggle.title = 'optional (needs "node fishserve.js"): stream catches.csv & 5m snapshots; Catch history already saves in your browser';
    // The row is the control, not the 14 px switch: the status line tells the owner to click
    // capture, and that has to work wherever on the row they click.
    captureRow.style.cursor = 'pointer';
    captureRow.title = captureToggle.title;
    captureRow.append(captureLabel, captureToggle);
    setSec.body.appendChild(captureRow);

    // One ledger per profile, because two accounts in one browser used to share one history.
    var profRow = el('div', 'row');
    var profLabel = el('div', 'label', 'Profile');
    var profSel = document.createElement('select');
    profSel.className = 'sel';
    profSel.setAttribute('aria-label', 'Active catch profile');
    profSel.title = 'which catch history this panel reads and writes';
    var profAdd = el('button', 'icon', '+');
    profAdd.type = 'button';
    profAdd.setAttribute('aria-label', 'New profile');
    profAdd.title = 'new profile with its own catch history and daily budget';
    var profReset = el('button', 'icon danger', 'clear');
    profReset.type = 'button';
    profReset.setAttribute('aria-label', 'Clear profile catch history');
    profReset.title = 'clear this profile’s catch history (cannot be undone)';
    profRow.append(profLabel, profSel, profAdd, profReset);
    setSec.body.appendChild(profRow);
    function bindRowTap(row, btn) {
      row.className = 'row tappable';
      row.addEventListener('click', function (e) {
        var tgt = /** @type {HTMLElement | null} */ (e.target);
        if (tgt && tgt.closest && tgt.closest('button,select,input')) return;
        btn.click();
      });
    }
    bindRowTap(modeRow, modeToggle);
    bindRowTap(winRow, winToggle);
    bindRowTap(chainRow, chainToggle);
    bindRowTap(upsellRow, upsellToggle);
    bindRowTap(focusRow, focusToggle);
    bindRowTap(claimRow, claimToggle);
    bindRowTap(reloadRow, reloadToggle);
    bindRowTap(recoverRow, recoverToggle);
    bindRowTap(chimeRow, chimeToggle);
    [
      [modeLabel, modeToggle],
      [winLabel, winToggle],
      [chainLabel, chainToggle],
      [upsellLabel, upsellToggle],
      [focusLabel, focusToggle],
      [claimLabel, claimToggle],
      [reloadLabel, reloadToggle],
      [recoverLabel, recoverToggle],
      [chimeLabel, chimeToggle],
      [captureLabel, captureToggle]
    ].forEach(function (pair, i) {
      var id = 'af-lbl-' + i;
      pair[0].id = id;
      pair[1].setAttribute('aria-labelledby', id);
    });

    var meters = el('div', 'meters');
    meters.append(
      meter('left', 'Timer'), meter('catches'), meter('presses'), meter('today')
    );
    if (meters.firstElementChild) meters.firstElementChild.classList.add('hero');
    body.appendChild(meters);

    // Always on the surface while capture is on, not folded into the settings: the whole point is
    // to see that the night is being written down without opening anything.
    var captureLine = el('div', 'capture hide', '');
    body.appendChild(captureLine);

    // Pause/Resume is the primary action while a session is alive; Stop is separate because it is
    // the one that starts the cooldown. Putting it ahead of Catch history keeps the main control
    // in one steady place at the top of the card.
    var primary = el('button', 'primary');
    primary.type = 'button';
    primary.append(uiIcon('play_arrow'), el('span', 'btn-label', 'Start'));
    var secondary = el('button', 'secondary hide');
    secondary.type = 'button';
    secondary.append(uiIcon('stop'), el('span', 'btn-label', 'Stop'));
    var actions = el('div', 'actions');
    actions.append(primary, secondary);
    wireSpecular(primary);
    wireSpecular(secondary);
    body.appendChild(actions);

    // Trophy cards used to be a small icon beside CSV. A full-width, labeled row is the one place
    // the owner can see the saved collection without knowing what the icon means.
    var trophyRowBtn = el('button', 'trophy-bar');
    wireSpecular(trophyRowBtn);
    trophyRowBtn.type = 'button';
    trophyRowBtn.appendChild(uiIcon('trophy', 'sm'));
    trophyRowBtn.appendChild(el('span', 'trophy-bar-label', 'Trophy cards'));
    var trophyRowCount = el('span', 'trophy-bar-count', '0');
    trophyRowBtn.appendChild(trophyRowCount);
    trophyRowBtn.appendChild(uiIcon('chevron_right', 'sm'));
    trophyRowBtn.title = 'view saved Legendary, Secret, Epic, event, Shiny, and Golden catch cards (kept 24h)';
    trophyRowBtn.setAttribute('aria-label', 'View 24-hour trophy cards (0 saved)');
    body.appendChild(trophyRowBtn);

    // Species completion is a projection of the local ledger, not another collection: one row,
    // collapsed by default, with no storage and no network. It sits beside Trophy cards because
    // both answer "what have I collected?" without opening a drawer first.
    var speciesBox = el('div', 'speciesbox hide');
    var speciesHead = el('button', 'species-head');
    speciesHead.type = 'button';
    speciesHead.setAttribute('aria-expanded', 'false');
    var speciesChev = uiIcon('chevron_right', 'chev');
    var speciesTitle = el('span', 'species-title', 'Species');
    var speciesSummary = el('span', 'species-summary', '0/232 · 0%');
    speciesHead.append(speciesChev, speciesTitle, speciesSummary);
    var speciesBody = el('div', 'species-body');
    speciesBody.setAttribute('aria-hidden', 'true');
    var speciesTiers = el('div', 'species-tiers');
    var speciesTierRows = TIER_NAMES.map(function (name) {
      var row = el('div', 'species-tier');
      var label = el('span', 'species-tier-name', name);
      label.style.color = TIER_COLORS[name] || '';
      var count = el('span', 'species-tier-count', '0/0');
      var track = el('div', 'species-tier-track');
      var fill = el('div', 'species-tier-fill');
      fill.style.background = TIER_COLORS[name] || '#9aa4ae';
      fill.style.width = '0%';
      track.appendChild(fill);
      row.append(label, count, track);
      speciesTiers.appendChild(row);
      return { name: name, row: row, count: count, fill: fill };
    });
    var speciesVariants = el('div', 'species-line', 'Shiny 0 · Golden 0 · Unknown 0');
    var speciesNew = el('div', 'species-line species-new hide', '');
    var speciesNote = el('div', 'species-line species-note', 'local ledger · not a game-wide dex');
    var speciesMissing = el('div', 'species-missing', '');
    speciesMissing.tabIndex = 0;
    speciesMissing.setAttribute('role', 'region');
    speciesMissing.setAttribute('aria-label', 'Missing species, scrollable list');
    speciesBody.append(speciesTiers, speciesVariants, speciesNew, speciesNote, speciesMissing);
    speciesBox.append(speciesHead, speciesBody);
    body.appendChild(speciesBox);
    speciesHead.addEventListener('click', function () {
      speciesBoxOpen = !speciesBoxOpen;
      speciesBox.classList.toggle('open', speciesBoxOpen);
      speciesHead.setAttribute('aria-expanded', speciesBoxOpen ? 'true' : 'false');
      speciesBody.setAttribute('aria-hidden', speciesBoxOpen ? 'false' : 'true');
      // No place() here: the row is read-only, and place() can persist a collapsed position when
      // the frame is too narrow. Expanding an inline body must not write localStorage.
    });

    // Catch history. The core writes it on every parsed catch; the panel only reads it, so a
    // reload of the game still shows yesterday's ledger.
    var logBox = el('div', 'logbox');
    var strip = el('div', 'strip');
    /** @type {Array<{ name: string, num: HTMLElement, cell?: HTMLElement }>} */
    var tierCells = TIER_NAMES.map(function (name) {
      var cell = el('div', 'tier');
      var num = el('b', null, '0');
      var tag = el('span', null, name.slice(0, 3));
      cell.title = name + ' caught';
      cell.style.color = TIER_COLORS[name];
      cell.append(num, tag);
      strip.appendChild(cell);
      return { name: name, num: num };
    });
    // A catch the catalogue does not know is logged as Unknown. It used to have no cell at all, so
    // the strip read all zeros while the ledger filled - which looks exactly like "not recording".
    var unknownCell = el('div', 'tier');
    var unknownNum = el('b', null, '0');
    var unknownTag = el('span', null, 'UNK');
    unknownCell.title = 'caught and logged, but the card printed no rarity and the species is not in the built-in catalogue';
    unknownCell.style.color = TIER_COLORS.Common;
    unknownCell.style.display = 'none';
    unknownCell.append(unknownNum, unknownTag);
    strip.appendChild(unknownCell);
    tierCells.push({ name: 'Unknown', num: unknownNum, cell: unknownCell });
    var logHead = el('div', 'loghead');
    var logLabel = el('div', 'label', 'Catch history');
    var logCsvBtn = el('button', 'icon csv');
    logCsvBtn.type = 'button';
    logCsvBtn.appendChild(uiIcon('download', 'sm'));
    logCsvBtn.appendChild(el('span', 'btn-label', 'CSV'));
    logCsvBtn.title = 'download catch history as CSV';
    logCsvBtn.setAttribute('aria-label', 'Download catch history as CSV');
    var logToggle = el('button', 'icon', 'all');
    logToggle.type = 'button';
    logToggle.title = 'switch the rarity strip between all-time and today';
    logHead.append(logLabel, logCsvBtn, logToggle);
    var logTotal = el('div', 'last', 'all 0 · today 0');
    var logMeta = el('div', 'logmeta', '');
    var lastCatch = el('div', 'last', 'no catches yet');
    logBox.append(logHead, logTotal, strip, logMeta, lastCatch);
    body.appendChild(logBox);

    // The frame report, on screen. DevTools is not always within reach - Zen takes no synthetic
    // keystrokes, so __fish.perf() cannot be read there - and these are the numbers that decide
    // whether a build needs another detour. Same source; a click expands the whole report.
    var perfBox = el('div', 'perfbox');
    perfBox.setAttribute('role', 'button');
    perfBox.tabIndex = 0;
    perfBox.setAttribute('aria-expanded', 'false');
    var perfLine = el('div', 'perf', 'No frames measured yet');
    var accLine = el('div', 'perf', 'No attempts yet');
    var accMore = el('div', 'perf', '');
    var perfMore = el('div', 'perf', '');
    // The four detector shares are split over two lines: at 9.5px the single line reached 241-252 px
    // in the 244 px card once the shares were three digits wide, and a second line cannot be
    // outgrown by a digit the way a single one can.
    var perfRate = el('div', 'perf', '');
    // One category-only line: state and channel verdicts, never ticking ages. The detailed ages
    // and counts live in the expanded JSON, so a dirty/rAF paint does not become a 1 Hz ticker.
    var detectorLine = el('div', 'perf detector hide', '');
    var diagHold = el('div', 'perf diag-hold hide', '');
    var diagStall = el('div', 'perf diag-stall hide', '');
    var diagGift = el('div', 'perf diag-gift hide', '');
    var diagTravel = el('div', 'perf diag-stall hide', '');
    var diagPos = el('div', 'perf diag-pos diag-stall hide', '');
    var diagBlind = el('div', 'perf diag-stall hide', '');
    var perfJson = el('pre', 'perfjson hide', '');
    perfBox.title = 'frame budget, detector health and fish accuracy; click or press Enter for the full health/calibration report';
    perfBox.append(perfLine, accLine, accMore, perfMore, perfRate, diagHold, diagStall, diagGift, diagTravel, diagPos, diagBlind, perfJson);
    // Keep the detector category directly after the per-detector shares and above the hold evidence.
    perfBox.insertBefore(detectorLine, diagHold);
    diagSec.body.appendChild(perfBox);

    // Last run is a collapsed read-only row inside Diagnostics. It never appears until a run has
    // actually stopped, and it is not the overnight report: Copy/Download only serialize this page's
    // aggregate receipt. No fetch, no server.
    var receiptBox = el('div', 'receiptbox hide');
    var receiptHead = el('button', 'receipt-head');
    receiptHead.type = 'button';
    receiptHead.setAttribute('aria-expanded', 'false');
    var receiptChev = uiIcon('chevron_right', 'chev');
    var receiptTitle = el('span', 'receipt-title', 'Last run');
    var receiptSummary = el('span', 'receipt-summary', '');
    receiptHead.append(receiptChev, receiptTitle, receiptSummary);
    var receiptBody = el('div', 'receipt-body');
    receiptBody.setAttribute('aria-hidden', 'true');
    var receiptStats = el('div', 'receipt-line', '');
    var receiptNew = el('div', 'receipt-line hide', '');
    var receiptPause = el('div', 'receipt-line', '');
    var receiptReloads = el('div', 'receipt-line', '');
    var receiptHealth = el('div', 'receipt-line', '');
    var receiptActions = el('div', 'receipt-actions');
    var receiptCopyBtn = el('button', 'secondary receipt-btn', 'Copy');
    receiptCopyBtn.type = 'button';
    receiptCopyBtn.title = 'copy the last receipt as JSON (local only)';
    var receiptDownloadBtn = el('button', 'secondary receipt-btn', 'Download JSON');
    receiptDownloadBtn.type = 'button';
    receiptDownloadBtn.title = 'save the last receipt as JSON (local only)';
    receiptActions.append(receiptCopyBtn, receiptDownloadBtn);
    receiptBody.append(receiptStats, receiptNew, receiptPause, receiptReloads, receiptHealth, receiptActions);
    receiptBox.append(receiptHead, receiptBody);
    diagSec.body.appendChild(receiptBox);
    ui.receiptBox = receiptBox;
    ui.receiptHead = receiptHead;
    ui.receiptSummary = receiptSummary;
    ui.receiptBody = receiptBody;
    ui.receiptStats = receiptStats;
    ui.receiptNew = receiptNew;
    ui.receiptPause = receiptPause;
    ui.receiptReloads = receiptReloads;
    ui.receiptHealth = receiptHealth;
    receiptHead.addEventListener('click', function () {
      receiptBoxOpen = !receiptBoxOpen;
      receiptBox.classList.toggle('open', receiptBoxOpen);
      receiptHead.setAttribute('aria-expanded', receiptBoxOpen ? 'true' : 'false');
      receiptBody.setAttribute('aria-hidden', receiptBoxOpen ? 'false' : 'true');
      place();
    });
    receiptCopyBtn.addEventListener('click', copyReceipt);
    receiptDownloadBtn.addEventListener('click', downloadReceipt);

    // Tier 2 lives below the run view, never above it.
    body.append(setSec.el, diagSec.el, missionsSec.el);

    var bannerEl = el('div', 'banner');
    bannerEl.setAttribute('role', 'status');
    bannerEl.setAttribute('aria-live', 'polite');

    // The blind/panel-error escape hatch. It is outside the status text so the sentence stays a
    // sentence and the action is a real keyboard-reachable button. A manual reload is the owner's
    // action, not a repair the gate can refuse.
    var reloadBarEl = el('div', 'reload-bar hide');
    var reloadGameBtn = /** @type {HTMLButtonElement} */ (el('button', 'reload-game', 'Reload game'));
    reloadGameBtn.type = 'button';
    reloadGameBtn.title = 'reload the page and continue this run';
    reloadGameBtn.setAttribute('aria-label', 'Reload the game page and continue this run');
    reloadGameBtn.addEventListener('click', manualReloadGame);
    reloadBarEl.appendChild(reloadGameBtn);

    var trophyPop = el('div', 'trophy-pop hide');
    trophyPop.setAttribute('role', 'dialog');
    trophyPop.setAttribute('aria-modal', 'true');
    trophyPop.setAttribute('aria-label', 'Trophy cards · 24h from catch');
    trophyPop.tabIndex = -1;
    var trophyHead = el('div', 'trophy-head');
    var trophyTitle = el('div', 'trophy-title', 'Trophy cards · 24h from catch');
    var trophyClose = el('button', 'icon');
    trophyClose.type = 'button';
    trophyClose.appendChild(uiIcon('close', 'sm'));
    trophyClose.setAttribute('aria-label', 'Close trophy viewer');
    trophyClose.title = 'close trophy viewer (Esc)';
    trophyHead.append(trophyTitle, trophyClose);
    var trophyTabsWrap = el('div', 'trophy-tabs');
    /** @type {HTMLButtonElement[]} */
    var trophyTabs = [
      { id: 'all', label: 'All' },
      { id: 'Epic', label: 'EPI' },
      { id: 'Legendary', label: 'LEG' },
      { id: 'Secret', label: 'SEC' },
      { id: 'event', label: 'HAL/CHR' },
      { id: 'variant', label: 'Shiny/Gold' }
    ].map(function (spec) {
      var btn = /** @type {HTMLButtonElement} */ (el('button', 'trophy-tab', spec.label));
      btn.type = 'button';
      btn.dataset.filter = spec.id;
      btn.dataset.label = spec.label;
      btn.setAttribute('aria-label', 'Show ' + spec.label + ' trophy cards');
      btn.addEventListener('click', function () {
        trophyFilter = spec.id;
        renderTrophyPop();
      });
      trophyTabsWrap.appendChild(btn);
      return btn;
    });
    var trophyToolbar = el('div', 'trophy-toolbar');
    var trophySearch = /** @type {HTMLInputElement} */ (el('input', 'trophy-search'));
    trophySearch.type = 'search';
    trophySearch.placeholder = 'find species';
    trophySearch.autocomplete = 'off';
    trophySearch.spellcheck = false;
    trophySearch.setAttribute('aria-label', 'Find trophy cards by species');
    var trophySortSel = /** @type {HTMLSelectElement} */ (el('select', 'sel trophy-sort'));
    trophySortSel.setAttribute('aria-label', 'Sort trophy cards');
    [['newest', 'Newest'], ['rarity', 'Rarity'], ['weight', 'Weight']].forEach(function (opt) {
      var o = document.createElement('option');
      o.value = opt[0];
      o.textContent = opt[1];
      trophySortSel.appendChild(o);
    });
    trophySortSel.value = trophySort;
    trophyToolbar.append(trophySearch, trophySortSel);
    var trophyList = el('div', 'trophy-list');
    var trophyStatus = el('div', 'trophy-status hide', '');
    trophyStatus.setAttribute('role', 'status');
    trophyStatus.setAttribute('aria-live', 'polite');
    var trophyFoot = el('div', 'trophy-foot');
    var trophyHint = el('span', 'trophy-hint', 'Auto-expires after 24h');
    var trophyActions = el('div', 'trophy-actions');
    var trophyClean = el('button', 'icon csv trophy-clean', 'clean');
    trophyClean.type = 'button';
    trophyClean.setAttribute('aria-label', 'Clean saved trophy card images');
    trophyClean.title = 'remove detached sparkles from saved cards; originals are kept for restore';
    var trophyRestore = el('button', 'icon csv trophy-restore', 'restore');
    trophyRestore.type = 'button';
    trophyRestore.setAttribute('aria-label', 'Restore original saved trophy card images');
    trophyRestore.title = 'restore the original PNGs saved before cleanup';
    trophyRestore.disabled = true;
    var trophyClear = el('button', 'icon csv danger', 'clear');
    trophyClear.type = 'button';
    trophyClear.setAttribute('aria-label', 'Clear saved trophy cards for this profile');
    trophyClear.title = 'click twice to clear saved trophy cards for this profile';
    trophyActions.append(trophyClean, trophyRestore, trophyClear);
    trophyFoot.append(trophyHint, trophyActions);
    trophyPop.append(trophyHead, trophyTabsWrap, trophyToolbar, trophyStatus, trophyList, trophyFoot);

    var inlinePrompt = el('div', 'inline-prompt hide');
    var inlinePromptMsg = el('div', 'inline-prompt-msg', '');
    var inlinePromptIn = /** @type {HTMLInputElement} */ (el('input', 'inline-prompt-in'));
    inlinePromptIn.type = 'text';
    inlinePromptIn.autocomplete = 'off';
    inlinePromptIn.spellcheck = false;
    var inlinePromptActs = el('div', 'inline-prompt-acts');
    var inlinePromptCancel = el('button', 'inline-prompt-btn', 'Cancel');
    inlinePromptCancel.type = 'button';
    var inlinePromptExtra = el('button', 'inline-prompt-btn hide', 'Use default');
    inlinePromptExtra.type = 'button';
    var inlinePromptOk = el('button', 'inline-prompt-btn ok', 'OK');
    inlinePromptOk.type = 'button';
    inlinePromptActs.append(inlinePromptCancel, inlinePromptExtra, inlinePromptOk);
    inlinePrompt.append(inlinePromptMsg, inlinePromptIn, inlinePromptActs);

    // The gift hold's escape hatch: a real button, one press, never inside the banner's status
    // text. A Christmas box that only offers a reward the claim path refuses can no longer trap
    // the run for thirty minutes.
    var giftBarEl = el('div', 'gift-bar hide');
    var giftSkipBtn = el('button', 'gift-skip', 'Skip box');
    giftSkipBtn.type = 'button';
    giftSkipBtn.title = 'ignore this box for 10 minutes and keep casting';
    giftSkipBtn.setAttribute('aria-label', 'Skip this gift box and resume casting');
    giftSkipBtn.addEventListener('click', function () {
      try {
        var f = window.__fish;
        if (f && typeof f.skipGift === 'function') f.skipGift();
      } catch (e) {}
      banner = ''; bannerTone = '';
      if (bannerTimer) { clearTimeout(bannerTimer); bannerTimer = null; }
      markPanelDirty();
    });
    giftBarEl.appendChild(giftSkipBtn);

    card.append(head, bannerEl, reloadBarEl, giftBarEl, body, trophyPop);
    card.insertBefore(inlinePrompt, body);
    var pill = el('button', 'pill hide', '🎣');
    pill.type = 'button';
    pill.title = 'Expand AutoFish panel';
    pill.setAttribute('aria-label', 'Expand AutoFish panel');
    wrap.append(card, pill);

    var trophyLightbox = el('div', 'trophy-lightbox hide');
    trophyLightbox.setAttribute('role', 'dialog');
    trophyLightbox.setAttribute('aria-modal', 'true');
    trophyLightbox.setAttribute('aria-label', 'Trophy catch card preview');
    trophyLightbox.tabIndex = -1;
    var trophyLbShell = el('div', 'trophy-lb-shell');
    var trophyLbRow = el('div', 'trophy-lb-row');
    var trophyLbPrev = /** @type {HTMLButtonElement} */ (el('button', 'trophy-lb-nav'));
    trophyLbPrev.type = 'button';
    trophyLbPrev.appendChild(uiIcon('chevron_left', 'lg'));
    trophyLbPrev.setAttribute('aria-label', 'Previous trophy card');
    trophyLbPrev.title = 'Previous (Left arrow)';
    var trophyLbStage = el('div', 'trophy-lb-stage');
    var trophyLbNext = /** @type {HTMLButtonElement} */ (el('button', 'trophy-lb-nav'));
    trophyLbNext.type = 'button';
    trophyLbNext.appendChild(uiIcon('chevron_right', 'lg'));
    trophyLbNext.setAttribute('aria-label', 'Next trophy card');
    trophyLbNext.title = 'Next (Right arrow)';
    var trophyLbMeta = el('div', 'trophy-lb-meta');
    var trophyLbKeep = /** @type {HTMLButtonElement} */ (el('button', 'trophy-lb-keep', 'Keep'));
    trophyLbKeep.type = 'button';
    trophyLbKeep.setAttribute('aria-label', 'Keep this trophy card past 24h expiry');
    trophyLbKeep.setAttribute('aria-pressed', 'false');
    var trophyLbDownload = /** @type {HTMLButtonElement} */ (el('button', 'trophy-lb-download', 'Download art'));
    trophyLbDownload.type = 'button';
    trophyLbDownload.setAttribute('aria-label', 'Download this trophy card’s full art as a PNG');
    trophyLbDownload.title = 'Download the saved full-art PNG';
    var trophyLbClose = /** @type {HTMLButtonElement} */ (el('button', 'trophy-lb-close'));
    trophyLbClose.type = 'button';
    trophyLbClose.appendChild(uiIcon('close', 'sm'));
    trophyLbClose.setAttribute('aria-label', 'Close trophy preview');
    trophyLbClose.title = 'Close (Esc)';
    // One glass dock: metadata and every action share the same surface. The card keeps a 16px gap
    // above it (the shell's gap) so the dock never reads as part of the capture.
    var trophyLbFoot = el('div', 'trophy-lb-dock');
    var trophyLbHint = el('div', 'trophy-lb-hint hide', '← → browse · Keep saves · Esc closes');
    trophyLbRow.append(trophyLbPrev, trophyLbStage, trophyLbNext);
    trophyLbFoot.append(trophyLbMeta, trophyLbKeep, trophyLbDownload, trophyLbClose);
    // The hint follows the dock, not the stage: showing it can only grow the shell downward and can
    // never move the stage or the meta line when it appears or clears.
    trophyLbShell.append(trophyLbRow, trophyLbFoot, trophyLbHint);
    trophyLightbox.appendChild(trophyLbShell);

    root.append(wrap, trophyLightbox);

    document.documentElement.appendChild(host);

    // stepperRow()/stepper()/meter() registered their pieces on ui as they built the DOM;
    // merge rather than replace, or every one of those references is lost.
    Object.assign(ui, {
      wrap: wrap, card: card, head: head, body: body, dot: dot, ver: ver, verIcon: verIcon, verLabel: verLabel, chip: chip, minBtn: min,
      inlinePrompt: inlinePrompt, inlinePromptMsg: inlinePromptMsg, inlinePromptIn: inlinePromptIn, inlinePromptOk: inlinePromptOk, inlinePromptCancel: inlinePromptCancel, inlinePromptExtra: inlinePromptExtra,
      modeToggle: modeToggle, modeName: modeName, timedWrap: timedWrap,
      winToggle: winToggle, timeRow: timeRow, upsellToggle: upsellToggle,
      focusToggle: focusToggle, focusStatus: focusStatus,
      claimToggle: claimToggle,
      chainToggle: chainToggle, reloadToggle: reloadToggle, recoverToggle: recoverToggle, chimeToggle: chimeToggle,
      captureToggle: captureToggle, captureLine: captureLine,
      profile: profSel, profileAdd: profAdd, profileReset: profReset,
      primary: primary, secondary: secondary, banner: bannerEl, pill: pill,
      reloadBar: reloadBarEl, reloadGame: reloadGameBtn,
      giftBar: giftBarEl, giftSkip: giftSkipBtn,
      tierCells: tierCells, unknownCell: unknownCell, lastCatch: lastCatch,
      trophyRowBtn: trophyRowBtn, trophyRowCount: trophyRowCount,
      speciesBox: speciesBox, speciesHead: speciesHead, speciesSummary: speciesSummary, speciesBody: speciesBody,
      speciesTierRows: speciesTierRows, speciesVariants: speciesVariants, speciesNew: speciesNew, speciesNote: speciesNote, speciesMissing: speciesMissing,
      logCsvBtn: logCsvBtn, logToggle: logToggle, logTotal: logTotal, logMeta: logMeta,
      trophyPop: trophyPop, trophyTitle: trophyTitle, trophyStatus: trophyStatus, trophyTabs: trophyTabs, trophyList: trophyList, trophyHint: trophyHint,
      trophySearch: trophySearch, trophySortSel: trophySortSel, trophyLbHint: trophyLbHint,
      trophyClear: trophyClear, trophyClean: trophyClean, trophyRestore: trophyRestore,
      trophyLightbox: trophyLightbox, trophyLbStage: trophyLbStage, trophyLbPrev: trophyLbPrev, trophyLbNext: trophyLbNext, trophyLbFoot: trophyLbFoot, trophyLbMeta: trophyLbMeta, trophyLbKeep: trophyLbKeep, trophyLbDownload: trophyLbDownload, trophyLbClose: trophyLbClose,
      diagPos: diagPos,
      perfLine: perfLine, accLine: accLine, accMore: accMore, perfMore: perfMore, perfRate: perfRate, detectorLine: detectorLine, diagHold: diagHold, diagStall: diagStall, diagGift: diagGift, diagTravel: diagTravel, diagBlind: diagBlind, perfJson: perfJson
    });

    inlinePromptCancel.addEventListener('click', function () {
      var cb = ui.inlinePromptOnCancel;
      hideInlinePrompt();
      if (cb) cb();
    });
    inlinePromptExtra.addEventListener('click', function () {
      var cb = ui.inlinePromptOnExtra;
      if (cb) cb();
    });
    inlinePromptOk.addEventListener('click', function () {
      var cb = ui.inlinePromptOnOk;
      var val = inlinePromptIn.value;
      hideInlinePrompt();
      if (cb) cb(val);
    });
    inlinePromptIn.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); inlinePromptOk.click(); }
      else if (e.key === 'Escape') { e.preventDefault(); hideInlinePrompt(); }
    });

    // stop the game seeing our clicks (bubble phase: our handlers already ran)
    // Keyboard events are part of the island: typing "betta" in the trophy search must not reach
    // the game's document-level hotkeys. Bubble phase, so the panel's own handlers run first.
    ['pointerdown', 'pointerup', 'click', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'wheel', 'keydown', 'keyup', 'keypress'].forEach(function (type) {
      if (host) host.addEventListener(type, function (e) { e.stopPropagation(); }, false);
    });
    if (host) host.addEventListener('contextmenu', function (e) {
      // Native Copy Image / Save Image As only needs the browser menu. Shadow DOM retargets
      // e.target to the host, so the real path decides: the lightbox image is allowed, every
      // other right-click stays swallowed before the game can see it.
      var path = (e.composedPath && e.composedPath()) || [];
      var first = /** @type {any} */ (path[0]);
      var nativeImage = !!(first && first.classList && first.classList.contains('trophy-lb-img'));
      if (!nativeImage) e.preventDefault();
    });

    min.addEventListener('click', function () { userExpanded = false; setCollapsed(true); });
    pill.addEventListener('click', function () { userExpanded = true; setCollapsed(false); });
    perfBox.addEventListener('click', function () { togglePerf(); });
    perfBox.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      togglePerf();
    });
    function togglePerf() {
      // Expand, then read: the report is a snapshot of the last ~10 s, not a live feed.
      var hidden = perfJson.classList.toggle('hide');
      perfBox.setAttribute('aria-expanded', hidden ? 'false' : 'true');
      if (!hidden) {
        try {
          var f = fish();
          var rep = {
            perf: f.perf(),
            accuracy: f.accuracy ? f.accuracy() : null,
            calibration: f.calibration ? f.calibration() : null,
            detectorHealth: detectorHealthNow(),
          };
          perfJson.textContent = JSON.stringify(rep, null, 1);
        } catch (e) { perfJson.textContent = String((e && e.message) || e); }
      }
      place();
    }
    primary.addEventListener('click', function () {
      unlockAudio();
      var at = Date.now();
      if (state.phase === 'running') dispatch({ type: 'pause', at: at });
      else if (state.phase === 'paused') {
        // The only recovery from a missing game result is a page reload. Do not offer a Resume
        // that the reducer has to refuse: make the action the button names.
        if (resultMissingNow()) {
          recordReceiptReload('result-missing', 'reloaded', true, at);
          persistReceiptDraft(at);
          try { window.location.reload(); } catch (e) {
            amendReceiptReload('reload-failed', false, at);
            persistReceiptDraft(at);
            banner = 'reload the game tab to clear the stuck catch';
            markPanelDirty();
          }
          return;
        }
        dispatch({ type: 'resume', at: at });
      }
      else if (state.phase === 'waiting') dispatch({ type: 'stop', at: at, reason: 'user' });
      else dispatch({ type: 'start', at: at });
    });
    secondary.addEventListener('click', function () {
      var at = Date.now();
      if (state.phase === 'cooldown') {
        showInlinePrompt({
          msg: 'Skip this self-imposed cooldown and start fishing now?',
          confirmLabel: 'Start now',
          onOk: function () {
            var nowAt = Date.now();
            dispatch({ type: 'skip-cooldown', at: nowAt });
            dispatch({ type: 'start', at: nowAt });
          }
        });
        return;
      }
      dispatch({ type: 'stop', at: at, reason: 'user' });
    });
    modeToggle.addEventListener('click', function () {
      var next = state.mode === 'flow' ? 'timed' : 'flow';
      dispatch({ type: 'config', at: Date.now(), patch: { mode: next } });
      try {
        if (window.__fish && window.__fish.tune && (state.phase === 'running' || state.phase === 'paused')) {
          window.__fish.tune({ maxMinutes: next === 'flow' ? 0 : Math.ceil(state.durationMs / 60000) + 2 });
        }
      } catch (e) {}
      savePrefs();
      markPanelDirty();
    });
    winToggle.addEventListener('click', function () {
      dispatch({ type: 'config', at: Date.now(), patch: { window: { on: !state.window.on } } });
      savePrefs();
    });
    upsellToggle.addEventListener('click', function () {
      setUpsellHidden(!upsellOn);
      savePrefs();
    });
    focusToggle.addEventListener('click', function () {
      focusPref = !focusOn;   // the setting, not the live hold
      setFocusMode(focusPref);
      savePrefs();
    });
    claimToggle.addEventListener('click', function () {
      autoClaimPref = !autoClaimPref;
      if (autoClaimPref) armClaimPasses(); else disarmClaimPasses();
      savePrefs();
      renderClaimToggle();
    });
    chainToggle.addEventListener('click', function () {
      dispatch({ type: 'config', at: Date.now(), patch: { chain: !state.chain } });
      savePrefs();
    });
    reloadToggle.addEventListener('click', function () {
      if (window.__panel) window.__panel.resumeAfterReload = !window.__panel.resumeAfterReload;
      savePrefs();
      markPanelDirty();
    });
    recoverToggle.addEventListener('click', function () {
      if (window.__panel) window.__panel.autoRecover = !autoRecoverOn();
      savePrefs();
      markPanelDirty();
    });
    seatSelect.addEventListener('change', function () {
      var next = String(seatSelect.value || '');
      returnSpotPref = (next && resolveReturnSpot(next)) ? next : '';
      seatSelect.value = returnSpotPref;
      savePrefs();
      markPanelDirty();
    });
    chimeToggle.addEventListener('click', function () {
      rareChimePref = !rareChimePref;
      if (window.__panel) window.__panel.rareChime = rareChimePref;
      if (rareChimePref) {
        unlockAudio();
        // A first-time enable should not leave the master on with every motif muted. Once a tier
        // map has been saved, an all-muted choice is deliberate and must survive a master-cycle.
        var anyTier = CHIME_TIER_KEYS.some(function (kind) { return rareChimeTiers[kind]; });
        if (!anyTier && !rareChimeTiersStored) {
          CHIME_TIER_KEYS.forEach(function (kind) { rareChimeTiers[kind] = true; });
          rareChimeTiersStored = true;
        }
        syncChimeTierButtons();
        if (window.__panel) window.__panel.rareChimeTiers = Object.assign({}, rareChimeTiers);
        playCatchChime('legendary', true);
      }
      savePrefs();
      markPanelDirty();
    });
    captureRow.addEventListener('click', function () {
      if (!overnightPref && !captureServer()) {
        openCapturePrompt(function () {
          overnightPref = true;
          captureClearBackoff();
          syncCaptureUrl();
          savePrefs();
          armOvernight();
          markPanelDirty();
        });
        return;
      }
      var next = !overnightPref;
      overnightPref = next;
      captureClearBackoff();
      syncCaptureUrl();
      savePrefs();
      if (next) armOvernight(); else disarmOvernight();
      markPanelDirty();
    });
    // An amber line is the one place that knows the address is the problem; clicking it asks for a
    // corrected origin without needing to turn the capture off first (or hand-edit the stored pref).
    // A healthy green line opens the local fishserve dashboard in a new tab.
    captureLine.addEventListener('click', function () {
      if (captureEditReady) editCaptureAddress();
      else if (captureDashReady && captureServer()) window.open(captureServer() + '/dashboard', '_blank', 'noopener');
    });
    captureLine.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (captureEditReady) {
        e.preventDefault();
        editCaptureAddress();
      } else if (captureDashReady && captureServer()) {
        e.preventDefault();
        window.open(captureServer() + '/dashboard', '_blank', 'noopener');
      }
    });
    profSel.addEventListener('change', function () {
      if (!switchProfile(profSel.value)) {
        profSel.value = profileName();
        markPanelDirty();
      }
    });
    profAdd.addEventListener('click', function () {
      if (activePhase()) { banner = 'stop the session before switching profiles'; markPanelDirty(); return; }
      showInlinePrompt({
        msg: 'New profile name (its own catch history and daily budget):',
        input: true,
        value: 'alt',
        placeholder: 'profile name',
        confirmLabel: 'Create',
        onOk: function (rawName) {
          var name = String(rawName || '').trim();
          if (!name) return;
          switchProfile(name);
        }
      });
    });
    profReset.addEventListener('click', function () {
      var f = fish();
      if (!f || !f.logReset) return;
      var name = f.logProfile();
      showInlinePrompt({
        msg: 'Clear the catch history for "' + name + '"? This cannot be undone.',
        confirmLabel: 'Clear history',
        danger: true,
        onOk: function () {
          if (f.logReset) f.logReset();
          banner = 'catch history cleared for ' + name;
          renderLog();
          markPanelDirty();
        }
      });
    });
    trophyRowBtn.addEventListener('click', function () { openTrophyPop('all'); });
    logCsvBtn.addEventListener('click', downloadLedgerCsv);
    logToggle.addEventListener('click', function () {
      logScope = logScope === 'today' ? 'all' : 'today';
      renderLog();
    });
    tierCells.forEach(function (cell) {
      // HAL and CHR share the existing combined event filter instead of adding a second tab to
      // the 264px viewer. Both cells open it, from a pointer or the keyboard.
      var eventCell = cell.name === 'Halloween' || cell.name === 'Christmas';
      if (!eventCell && cell.name !== 'Epic' && cell.name !== 'Legendary' && cell.name !== 'Secret') return;
      var target = eventCell ? 'event' : cell.name;
      var box = cell.num.parentElement;
      if (!box) return;
      box.classList.add('clickable');
      box.setAttribute('role', 'button');
      box.setAttribute('aria-label', eventCell
        ? 'View 24-hour Halloween and Christmas trophy cards'
        : 'View 24-hour ' + cell.name + ' trophy cards');
      box.title = eventCell
        ? 'Halloween and Christmas caught · click to view saved cards (24h)'
        : 'View saved ' + cell.name + ' trophy cards (24h)';
      box.tabIndex = 0;
      box.addEventListener('click', function () { openTrophyPop(target); });
      box.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        openTrophyPop(target);
      });
    });
    logMeta.classList.add('clickable');
    logMeta.setAttribute('role', 'button');
    logMeta.setAttribute('aria-label', 'View 24-hour Shiny and Golden trophy cards');
    logMeta.tabIndex = 0;
    logMeta.addEventListener('click', function () { openTrophyPop('variant'); });
    logMeta.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      openTrophyPop('variant');
    });
    function closePopWithFocus() {
      closeTrophyPop();
      try { if (ui.trophyRowBtn) ui.trophyRowBtn.focus(); } catch (e) {}
    }
    trophyClose.addEventListener('click', closePopWithFocus);
    trophySearch.addEventListener('input', function () {
      trophyQuery = trophySearch.value;
      renderTrophyPop();
    });
    trophySortSel.addEventListener('change', function () {
      trophySort = trophySortSel.value || 'newest';
      renderTrophyPop();
    });
    trophyLbMeta.addEventListener('click', function (e) { e.stopPropagation(); });
    // A pointer resting on the card or the dock is still reading. One hover flag covers both, so a
    // return within the window cancels the leave timer and a close/reopen starts clean.
    [trophyLbFoot, trophyLbStage].forEach(function (el) {
      el.addEventListener('pointerenter', function () { setTrophyLbHover(true); });
      el.addEventListener('pointerleave', function () { setTrophyLbHover(false); });
    });
    trophyLbFoot.addEventListener('focusin', function () { showTrophyLbChrome(); });
    trophyLbFoot.addEventListener('focusout', function () {
      if (trophyLightboxOpen) armTrophyLbIdle(LB_IDLE_MS);
    });
    trophyLightbox.addEventListener('pointermove', function () { showTrophyLbChrome(); });
    trophyLightbox.addEventListener('pointerdown', function () { showTrophyLbChrome(); });
    trophyLightbox.addEventListener('wheel', function () { showTrophyLbChrome(); }, { passive: true });
    trophyLightbox.addEventListener('focusin', function () { showTrophyLbChrome(); });
    trophyLightbox.addEventListener('pointerleave', function () {
      if (trophyLightboxOpen) armTrophyLbIdle(LB_IDLE_MS);
    });
    trophyLbKeep.addEventListener('click', function (e) {
      e.stopPropagation();
      var rec = trophyCurrentRows[trophyLightboxIdx];
      if (rec) setTrophyKeep(rec, !rec.keep);
    });
    trophyLbDownload.addEventListener('click', function (e) {
      e.stopPropagation();
      downloadTrophyPng(trophyCurrentRows[trophyLightboxIdx]);
    });
    trophyLbPrev.addEventListener('click', function (e) {
      e.stopPropagation();
      trophyLightboxIdx--;
      trophyLightboxSlide = 'prev';
      renderTrophyLightbox();
    });
    trophyLbNext.addEventListener('click', function (e) {
      e.stopPropagation();
      trophyLightboxIdx++;
      trophyLightboxSlide = 'next';
      renderTrophyLightbox();
    });
    trophyLbClose.addEventListener('click', function (e) {
      e.stopPropagation();
      closeTrophyLightbox();
    });
    trophyLightbox.addEventListener('click', function (e) {
      if (e.target !== trophyLightbox) {
        showTrophyLbChrome();
        return;
      }
      closeTrophyLightbox();
    });
    trophyLightbox.addEventListener('keydown', function (e) {
      if (!trophyLightboxOpen) return;
      showTrophyLbChrome();
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        trophyLightboxIdx--;
        trophyLightboxSlide = 'prev';
        renderTrophyLightbox();
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        trophyLightboxIdx++;
        trophyLightboxSlide = 'next';
        renderTrophyLightbox();
        return;
      }
      if (e.key === 'Escape' || ((e.key === 'Enter' || e.key === ' ') && e.target === trophyLightbox)) {
        e.preventDefault();
        e.stopPropagation();
        closeTrophyLightbox();
        return;
      }
      if (e.key === 'Tab') {
        var lbFocusables = Array.prototype.filter.call(
          trophyLightbox.querySelectorAll('button:not(:disabled)'),
          function (b) {
            return !b.classList.contains('hide') && b.offsetParent !== null &&
              window.getComputedStyle(b).visibility !== 'hidden';
          }
        );
        if (!lbFocusables.length) {
          e.preventDefault();
          trophyLightbox.focus();
          return;
        }
        var lbFirst = lbFocusables[0], lbLast = lbFocusables[lbFocusables.length - 1];
        var lbActive = (root && root.activeElement) || document.activeElement;
        if (e.shiftKey && (lbActive === lbFirst || !trophyLightbox.contains(lbActive))) {
          e.preventDefault();
          lbLast.focus();
        } else if (!e.shiftKey && (lbActive === lbLast || !trophyLightbox.contains(lbActive))) {
          e.preventDefault();
          lbFirst.focus();
        }
      }
    });
    wrap.addEventListener('keydown', function (e) {
      if (trophyLightboxOpen || !trophyPopOpen) return;
      if (e.key === 'Escape' && trophyPopOpen) {
        e.preventDefault();
        e.stopPropagation();
        closePopWithFocus();
        return;
      }
      if (e.key === 'Tab') {
        var focusables = Array.prototype.filter.call(
          trophyPop.querySelectorAll('button:not(:disabled)'),
          function (b) { return b.offsetParent !== null; }
        );
        if (!focusables.length) {
          e.preventDefault();
          trophyPop.focus();
          return;
        }
        var first = focusables[0];
        var last = focusables[focusables.length - 1];
        var active = (root && root.activeElement) || document.activeElement;
        if (e.shiftKey && (active === first || !trophyPop.contains(active))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && (active === last || !trophyPop.contains(active))) {
          e.preventDefault();
          first.focus();
        }
      }
    });
    trophyClean.addEventListener('click', function () {
      if (trophyCleanBusy) return;
      if (Date.now() > cleanConfirmUntil) {
        cleanConfirmUntil = Date.now() + 3000;
        trophyClean.textContent = 'clean?';
        trophyClean.classList.add('armed');
        if (cleanConfirmTimer) clearTimeout(cleanConfirmTimer);
        cleanConfirmTimer = setTimeout(resetCleanConfirm, 3000);
        return;
      }
      resetCleanConfirm();
      cleanSavedTrophies(profileName());
    });
    trophyRestore.addEventListener('click', function () {
      if (trophyCleanBusy) return;
      restoreTrophyOriginals(profileName());
    });
    trophyClear.addEventListener('click', function () {
      if (Date.now() > clearConfirmUntil) {
        clearConfirmUntil = Date.now() + 3000;
        trophyClear.textContent = 'confirm?';
        trophyClear.classList.add('armed');
        if (clearConfirmTimer) clearTimeout(clearConfirmTimer);
        clearConfirmTimer = setTimeout(resetClearConfirm, 3000);
        return;
      }
      resetClearConfirm();
      clearTrophyCards(profileName());
      trophyStatus.textContent = 'Cleared saved trophy cards.';
      trophyStatus.classList.remove('hide');
      if (trophyStatusTimer) clearTimeout(trophyStatusTimer);
      trophyStatusTimer = setTimeout(function () {
        if (trophyPopOpen) trophyStatus.classList.add('hide');
      }, 3000);
    });
    head.addEventListener('pointerdown', startDrag);
    fillProfiles();

    restorePosition();
    markPanelDirty();
  }

  /**
   * One folded tier-2 block: a header the user can open, and the rows it owns.
   *
   * The panel used to put ten controls, a ledger and a frame report in one column, so the one
   * decision a running session asks - Start or Pause - carried the same weight as the daily cap.
   * A real <button> header (never a div, so Enter and Space work) keeps the rows in the DOM but
   * out of the glance. place() is re-run because opening one changes the card's height.
   */
  /** @type {Array<{ box: HTMLElement, rows: HTMLElement, toggle: HTMLElement }>} */
  var accordionSections = [];

  function reducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function setSectionOpen(entry, open) {
    var rows = entry.rows;
    entry.box.classList.toggle('open', open);
    entry.toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    // max-height/opacity keeps the section out of sight, but only inert removes its controls
    // from the tab order and the accessibility tree while it is closed.
    rows.toggleAttribute('inert', !open);
    rows.setAttribute('aria-hidden', open ? 'false' : 'true');
    if (open) {
      rows.classList.add('is-open');
      if (reducedMotion()) { rows.style.maxHeight = 'none'; return; }
      rows.style.maxHeight = rows.scrollHeight + 'px';
      var done = function (e) {
        if (e.propertyName !== 'max-height') return;
        rows.removeEventListener('transitionend', done);
        if (rows.classList.contains('is-open')) rows.style.maxHeight = 'none';
      };
      rows.addEventListener('transitionend', done);
    } else {
      if (reducedMotion()) { rows.classList.remove('is-open'); rows.style.maxHeight = ''; return; }
      if (rows.classList.contains('is-open')) {
        rows.style.maxHeight = rows.scrollHeight + 'px';
        // Force the browser to accept the starting height before collapsing it.
        void rows.offsetHeight;
        rows.classList.remove('is-open');
        rows.style.maxHeight = '0px';
      }
    }
  }

  /**
   * @param {string} title
   * @param {string} [iconName]
   */
  function section(title, iconName) {
    var box = el('div', 'sec');
    var toggle = el('button', 'sechead');
    var chev = uiIcon('chevron_right', 'chev');
    var name = el('span', null, title);
    toggle.append(chev);
    if (iconName) toggle.append(uiIcon(iconName, 'sm'));
    toggle.append(name);
    toggle.setAttribute('aria-expanded', 'false');
    var rows = el('div', 'secbody');
    rows.setAttribute('inert', '');
    rows.setAttribute('aria-hidden', 'true');
    var entry = { box: box, rows: rows, toggle: toggle };
    accordionSections.push(entry);
    toggle.addEventListener('click', function () {
      var open = !box.classList.contains('open');
      if (open) {
        accordionSections.forEach(function (other) {
          if (other !== entry && other.box.classList.contains('open')) setSectionOpen(other, false);
        });
      }
      setSectionOpen(entry, open);
      place();
    });
    box.append(toggle, rows);
    return { el: box, body: rows };
  }

  function meter(name, labelText) {
    var row = el('div', 'm');
    var label = el('span', null, labelText || name);
    var value = el('b', null, '—');
    row.append(label, value);
    ui['m' + name.charAt(0).toUpperCase() + name.slice(1)] = value;
    return row;
  }

  function stepperRow(labelText, key) {
    var row = el('div', 'row');
    var label = el('div', 'label', labelText);
    var box = el('div', 'step');
    var minus = el('button', null, '−');
    minus.type = 'button';
    minus.setAttribute('aria-label', 'Decrease ' + labelText);
    var val = el('input', 'val');
    var plus = el('button', null, '+');
    plus.type = 'button';
    plus.setAttribute('aria-label', 'Increase ' + labelText);
    var conf = keyConf(key);
    var hints = {
      dur: 'one session length; Pause holds it without ending it',
      cool: 'rest after Stop or a finished run; a daily-cap or clock-window stop does not use it',
      cap: 'maximum fishing TIME per day, not a fish count; 24 h is allowed',
      hidden: 'stop the run after the tab stays hidden this long (off pauses without stopping)'
    };
    label.title = hints[key] || '';
    val.type = 'text';
    val.inputMode = 'text';
    val.autocomplete = 'off';
    val.spellcheck = false;
    val.title = (conf.min === 0 ? 'off' : minutesText(conf.min)) + ' – ' + minutesText(conf.max) + ' — type a value (90, 1h 30) or use the buttons';
    val.setAttribute('aria-label', labelText + ' duration');
    box.append(minus, val, plus);
    row.append(label, box);
    ui[key] = { val: val, minus: minus, plus: plus, key: key };
    bindStep(minus, plus, key, -1, 1);
    bindTyped(val, key);
    return row;
  }

  function stepper(labelText, minutes) {
    var label = el('input', 'val');
    label.type = 'text';
    label.inputMode = 'text';
    label.autocomplete = 'off';
    label.spellcheck = false;
    label.title = 'HH:MM — type a time or use the buttons';
    label.setAttribute('aria-label', 'clock window ' + labelText);
    var box = el('div', 'step');
    var minus = el('button', null, '−');
    minus.type = 'button';
    minus.setAttribute('aria-label', 'Earlier clock ' + labelText);
    var plus = el('button', null, '+');
    plus.type = 'button';
    plus.setAttribute('aria-label', 'Later clock ' + labelText);
    box.style.flex = '1';
    box.append(minus, label, plus);
    ui['time_' + labelText] = { val: label, minus: minus, plus: plus, which: labelText, step: minutes };
    bindClock(minus, plus, labelText, minutes, label);
    return box;
  }

  /** Press-and-hold with acceleration, so 5-minute steps can still cross an hour. */
  function bindStep(minus, plus, key, dl, dr) {
    /** @type {number | null} */
    var timer = null;
    var speed = 0;
    function apply(delta) {
      var conf = keyConf(key);
      var next = clamp(state[conf.field] + delta * conf.unit, conf.min, conf.max);
      if (next === state[conf.field]) return;
      var patch = {};
      patch[conf.field] = next;
      dispatch({ type: 'config', at: Date.now(), patch: patch });
      // pointerdown prevents the default focus change, so the input can still be focused here and
      // render() would leave its stale text alone. The stepper owns this value; write it directly.
      if (ui[key] && ui[key].val) ui[key].val.value = stepperText(key, next);
      savePrefs();
    }
    function hold(delta) {
      apply(delta);
      speed = 0;
      timer = setInterval(function () {
        speed++;
        if (speed % 4 === 0) apply(delta);          // ~4x after a second of holding
      }, 60);
    }
    function stop() { if (timer) clearInterval(timer); timer = null; }
    [[minus, dl], [plus, dr]].forEach(function (pair) {
      var btn = pair[0], delta = pair[1];
      btn.addEventListener('pointerdown', function (e) { e.preventDefault(); hold(delta); });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (t) { btn.addEventListener(t, stop); });
    });
    // a release outside the button must stop the repeat too, or the value keeps climbing
    document.addEventListener('pointerup', stop, true);
    document.addEventListener('pointercancel', stop, true);
  }

  /** "90", "90 min", "1h 30", "1:30" -> minutes. Null means the text is not a duration. */
  function parseMinutes(text) {
    var s = String(text == null ? '' : text).trim().toLowerCase().replace(/\s+/g, ' ');
    if (!s) return null;
    var m = /^(\d+)\s*(?:m|min|mins|minute|minutes)?$/.exec(s);
    if (m) return Number(m[1]);
    m = /^(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)$/.exec(s);
    if (m) return Math.round(Number(m[1]) * 60);
    m = /^(\d+)\s*h\s*(\d{1,2})?\s*(?:m|min|mins)?$/.exec(s);
    if (m) return Number(m[1]) * 60 + (m[2] ? Number(m[2]) : 0);
    m = /^(\d+):(\d{1,2})$/.exec(s);
    if (m) return Number(m[1]) * 60 + Number(m[2]);
    return null;
  }

  /** Typing is the shortcut the steppers never had: exact minutes, no 40 clicks to 50. */
  function bindTyped(input, key) {
    function commit() {
      var conf = keyConf(key);
      var raw = String(input.value || '').trim().toLowerCase();
      var minutes = (key === 'hidden' && (raw === 'off' || raw === 'none')) ? 0 : parseMinutes(input.value);
      if (minutes == null) {
        input.value = stepperText(key, state[conf.field]);
        input.removeAttribute('aria-invalid');
        showTempBanner('invalid duration — try 90, 1h 30, or off', '', 4000);
        return;
      }
      input.removeAttribute('aria-invalid');
      var next = clamp(Math.round(minutes * 60000), conf.min, conf.max);
      if (next !== state[conf.field]) {
        var patch = {};
        patch[conf.field] = next;
        dispatch({ type: 'config', at: Date.now(), patch: patch });
        savePrefs();
      }
      input.value = stepperText(key, next);
      markPanelDirty();
    }
    input.addEventListener('focus', function () { input.select(); });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); input.blur(); } });
    input.addEventListener('input', function () { input.removeAttribute('aria-invalid'); });
    // 'change' already fires on blur when the value changed. Keeping a second blur commit would
    // immediately re-parse the restored old value and clear the aria-invalid marker, so a rejected
    // entry would look like it had been accepted.
    input.addEventListener('change', commit);
  }

  // Ranges are for people who want to leave it fishing overnight: a 12 h session and a
  // 24 h daily cap are reachable, and the cooldown can go down to one minute. keyConf is the
  // single source of those bounds: the steppers and the typed inputs both read it.
  function keyConf(key) {
    if (key === 'dur') return { field: 'durationMs', min: 5 * 60000, max: 720 * 60000, unit: 5 * 60000 };
    if (key === 'cool') return { field: 'cooldownMs', min: 1 * 60000, max: 120 * 60000, unit: 1 * 60000 };
    if (key === 'hidden') return { field: 'hiddenStopMs', min: 0, max: 60 * 60000, unit: 1 * 60000 };
    return { field: 'dailyCapMs', min: 30 * 60000, max: 1440 * 60000, unit: 60 * 60000 };
  }

  function stepperText(key, ms) {
    return (key === 'hidden' && ms === 0) ? 'off' : minutesText(ms);
  }

  function clamp(v, lo, hi) { return Math.min(Math.max(v, lo), hi); }

  /** Strict version for a typed clock value: a typo must not silently become midnight. */
  function parseClockInput(text) {
    var m = /^(\d{1,2}):(\d{1,2})$/.exec(String(text == null ? '' : text).trim());
    if (!m) return null;
    var h = Number(m[1]), min = Number(m[2]);
    if (h > 23 || min > 59) return null;
    return clockText(h * 60 + min);
  }
  function clockText(minutesOfDay) {
    var m = ((minutesOfDay % 1440) + 1440) % 1440;
    return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  }

  function bindClock(minus, plus, which, stepMinutes, input) {
    function key() { return which === 'from' ? 'start' : 'stop'; }
    function apply(next) {
      if (next === state.window[key()]) return;
      var patch = { window: { on: state.window.on, start: state.window.start, stop: state.window.stop } };
      patch.window[key()] = next;
      dispatch({ type: 'config', at: Date.now(), patch: patch });
      savePrefs();
      input.value = next;   // same focus issue as the minute steppers
    }
    function nudge(delta) {
      var next = clockText(/** @type {AutoFishSessionApi} */ (window.AutoFishSession).parseClock(state.window[key()]) + delta * stepMinutes);
      apply(next);
    }
    minus.addEventListener('click', function () { nudge(-1); });
    plus.addEventListener('click', function () { nudge(1); });
    input.addEventListener('focus', function () { input.select(); });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); input.blur(); } });
    input.addEventListener('change', commit);
    input.addEventListener('input', function () { input.removeAttribute('aria-invalid'); });
    function commit() {
      var next = parseClockInput(input.value);
      if (!next) {
        input.value = state.window[key()];
        input.removeAttribute('aria-invalid');
        showTempBanner('invalid time — enter HH:MM (24-hour)', '', 4000);
        return;
      }
      input.removeAttribute('aria-invalid');
      apply(next);
      input.value = state.window[key()];
    }
  }

  /* ------------------------------------------------------------ render ---- */

  function minutesText(ms) {
    var total = Math.max(0, Math.round(ms / 60000));
    if (total >= 60) return Math.floor(total / 60) + 'h ' + String(total % 60).padStart(2, '0');
    return total + ' min';
  }

  /** True while the user is editing this field; a tick must not overwrite a half-typed value. */
  function focused(node) {
    try { return !!root && root.activeElement === node; } catch (e) { return false; }
  }

  /**
   * The UNK cell's tooltip. The raw unknown map is cumulative, so a name the catalogue has since
   * learned keeps its old count; the worklist is what makes today's gap legible - normally one
   * open name behind every historical one.
   */
  function unknownTitle(w) {
    if (!w || !w.names) return 'caught and logged, but the card printed no rarity and the species is not in the built-in catalogue';
    var open = w.open || [];
    var rest = w.names - open.length;
    if (!open.length) return 'no open gaps - all ' + w.names + ' historical unknown names are resolved, fragments or non-fish';
    if (open.length > 1) {
      var catches = open.reduce(function (sum, e) { return sum + e.n; }, 0);
      return open.length + ' open gaps · ' + catches + ' catches · ' + rest + ' of ' + w.names +
        ' historical names are resolved, fragments or non-fish';
    }
    var top = open[0];
    var when = top.last ? new Date(top.last).toLocaleDateString([], { day: 'numeric', month: 'short' }) : '';
    return '1 open gap · ' + top.name + ' (' + top.n + ' catches' + (when ? ', last ' + when : '') + ') · ' +
      rest + ' of ' + w.names + ' historical names are resolved, fragments or non-fish';
  }

  /** The already-cached F.log() summary; never scan localStorage from this file. */
  function currentLog() {
    try { return (fish() && fish().log) ? fish().log() : null; } catch (e) { return null; }
  }

  /** One receipt boundary, one ledger projection. Absent or malformed means "do not claim". */
  function receiptNewSpecies(r, c) {
    var api = /** @type {any} */ (window.AutoFishLedger);
    if (!r || !c || typeof r.endedAt !== 'number' || !isFinite(r.endedAt) || !api || !api.speciesNewSince) return null;
    try { return api.speciesNewSince(c, r.startedAt, r.endedAt); } catch (e) { return null; }
  }

  /**
   * Species is a read-only completion row. Its head is always 0/232 rather than absent when the
   * ledger is empty; if an older core has no completion projection there is nothing honest to
   * show, so the row stays hidden until the matching core provides one.
   */
  function renderSpecies(book) {
    if (!ui.speciesBox) return;
    var c = (book && book.completion) || null;
    ui.speciesBox.classList.toggle('hide', !c);
    if (!c) return;
    // Never claim 100% while even one catalogue species is missing: 231/232 rounds to 99.6 and
    // would otherwise print/announce 100% beside a one-name missing list.
    var pct = c.caught >= c.total ? 100 : Math.min(99, Math.round(c.pct || 0));
    ui.speciesSummary.textContent = c.caught + '/' + c.total + ' · ' + pct + '%';
    ui.speciesHead.setAttribute('aria-label', 'Species completion: ' + c.caught + ' of ' + c.total + ' catalogue species, ' + pct + ' percent');
    ui.speciesHead.title = c.caught + ' of ' + c.total + ' catalogue species in this browser profile\'s local ledger; not a game-wide dex';
    ui.speciesNote.textContent = profileName() + ' · local ledger · not a game-wide dex';
    var tiers = c.byRarity || [];
    ui.speciesTierRows.forEach(function (row) {
      /** @type {SpeciesTierCompletion | null} */
      var tier = null;
      for (var i = 0; i < tiers.length; i++) if (tiers[i].rarity === row.name) { tier = tiers[i]; break; }
      var caught = tier ? tier.caught : 0, total = tier ? tier.total : 0;
      row.count.textContent = caught + '/' + total;
      row.fill.style.width = (tier ? tier.pct : 0) + '%';
      row.count.title = row.name + ': ' + caught + ' of ' + total + ' caught';
      row.row.setAttribute('role', 'group');
      row.row.setAttribute('aria-label', row.name + ': ' + caught + ' of ' + total + ' caught');
    });
    var v = c.variants || { shiny: 0, golden: 0 };
    ui.speciesVariants.textContent = 'Shiny ' + (v.shiny || 0) + ' · Golden ' + (v.golden || 0) + ' · Unknown ' + (c.unknown || 0);
    var n = receiptNewSpecies(receiptLatest, c);
    ui.speciesNew.classList.toggle('hide', n == null);
    ui.speciesNew.textContent = n == null ? '' : 'Last run +' + n + ' new species';
    if (!c.caught) {
      // A fresh profile has no names to list yet: keep the missing set empty in the UI while the
      // head still says how many catalogue species remain to find.
      ui.speciesMissing.textContent = 'No species caught yet · ' + c.total + ' to find';
      ui.speciesMissing.title = 'the local ledger has no species yet; the catalogue has ' + c.total + ' species';
    } else if (c.missing && c.missing.length) {
      ui.speciesMissing.textContent = 'Missing ' + c.missing.length + ': ' + c.missing.join(' · ');
      ui.speciesMissing.title = 'missing catalogue species in catalogue order (Common to Christmas)';
    } else {
      ui.speciesMissing.textContent = 'All ' + c.total + ' species caught';
      ui.speciesMissing.title = 'every catalogue species is in this profile\'s local ledger';
    }
  }

  /**
   * The ledger is the panel's only real history: fill the rarity strip and the last-catch line.
   * Everything here is a read - a broken ledger must never make the panel throw.
   */
  function renderLog() {
    if (!ui.tierCells) return;
    /** @type {any} */
    var book = null;
    try { book = (fish() && fish().log) ? fish().log() : null; } catch (e) { book = null; }
    renderSpecies(book);
    var today = (book && book.today) || { n: 0, shiny: 0, golden: 0, byRarity: [] };
    var rows = (logScope === 'today' ? today.byRarity : (book && book.byRarity)) || [];
    /** @type {Record<string, number>} */
    var byTier = {};
    rows.forEach(function (r) { byTier[r.rarity] = r.n || 0; });
    ui.tierCells.forEach(function (cell) {
      var n = byTier[cell.name] || 0;
      cell.num.textContent = String(n);
      cell.num.style.opacity = n ? '1' : '.78';
      // UNK only takes space when it has something to say
      if (cell.cell) cell.cell.style.display = n ? '' : 'none';
      if ((cell.name === 'Legendary' || cell.name === 'Secret') && cell.num.parentElement) {
        var saved = cell.name === 'Legendary' ? trophyCounts.Legendary : trophyCounts.Secret;
        cell.num.parentElement.title = cell.name + ' caught · click to view saved cards (24h: ' + saved + ')';
      } else if ((cell.name === 'Halloween' || cell.name === 'Christmas') && cell.num.parentElement) {
        cell.num.parentElement.title = cell.name + ' caught · click to view saved Halloween and Christmas cards (24h)';
      }
    });
    if (ui.unknownCell) ui.unknownCell.title = unknownTitle(book && book.worklist);
    if (ui.trophyRowBtn) {
      var missingCards = trophyCounts.missing || 0;
      var savedTotal = trophyCounts.total || 0;
      if (ui.trophyRowCount) ui.trophyRowCount.textContent = String(savedTotal);
      ui.trophyRowBtn.classList.toggle('has-cards', !!savedTotal);
      ui.trophyRowBtn.setAttribute('aria-label', 'View 24-hour trophy cards (' + savedTotal + ' saved)');
      ui.trophyRowBtn.title = 'view saved Legendary, Secret, Epic, event, Shiny, and Golden catch cards (kept 24h)' +
        (missingCards ? ' · ' + missingCards + ' missing screenshot' + (missingCards === 1 ? '' : 's') : '');
    }
    if (ui.logToggle) {
      ui.logToggle.textContent = logScope === 'today' ? 'today' : 'all';
      ui.logToggle.style.color = logScope === 'today' ? '#5ad18b' : '#9aa4ae';
      ui.logToggle.setAttribute('aria-pressed', logScope === 'today' ? 'true' : 'false');
      ui.logToggle.title = logScope === 'today'
        ? 'showing today — click for all-time'
        : 'showing all-time — click for today';
    }
    var daysKept = (book && book.days) || 0;
    var dayWord = daysKept === 1 ? ' day kept' : ' days kept';
    if (ui.logTotal) {
      ui.logTotal.textContent = 'all ' + (book && book.total || 0) + ' · today ' + (today.n || 0) + ' · ' + daysKept + dayWord;
      ui.logTotal.title = 'all-time total ' + (book && book.total || 0) + ' (' + (book && book.shiny || 0) + ' shiny · ' + (book && book.golden || 0) + ' golden) across ' + daysKept + dayWord;
    }
    if (ui.logMeta) {
      var savedCards = Math.max(0, (trophyCounts.total || 0) - (trophyCounts.missing || 0));
      ui.logMeta.textContent = 'today ' + (today.shiny || 0) + ' shiny · ' + (today.golden || 0) + ' golden' +
        (trophyCounts.total ? ' · ' + savedCards + (savedCards === 1 ? ' card' : ' cards') : '') +
        (trophyCounts.missing ? ' · ' + trophyCounts.missing + ' missing' : '');
      ui.logMeta.title = 'profile ' + profileName() + ' · history is stored in this browser · click to view saved trophy cards (24h)';
    }
    var last = book && book.last;
    if (!last) {
      ui.lastCatch.textContent = 'no catches yet';
      ui.lastCatch.title = 'the ledger fills as the bot lands fish';
      return;
    }
    var bits = [last.species];
    if (last.weight) bits.push(last.weight);
    if (last.rarity && last.rarity !== 'Unknown') bits.push((last.derived ? '~' : '') + last.rarity);
    else if (last.rarity === 'Unknown') bits.push('rarity unknown');
    if (last.at) bits.push(clockTime(last.at));
    ui.lastCatch.textContent = bits.join(' · ');
    ui.lastCatch.title = last.rarity === 'Unknown'
      ? 'caught and logged, but the card printed no rarity and the species is not in the built-in catalogue'
      : 'last catch' + (last.derived ? ' — rarity from the built-in catalogue, the card printed none' : '');
  }

  /** Read-only health projection, null-safe when a console-only/older core has no API. */
  function detectorHealthNow() {
    try {
      var f = fish();
      if (!f || typeof f.detectorHealth !== 'function') return null;
      return f.detectorHealth({
        phase: state && state.phase,
        pauseReason: state && state.pauseReason,
        pauseMs: state && state.blindPauseMs,
      });
    } catch (e) { return null; }
  }

  /** Category-only channel label; the evidence stays in the expanded JSON/title. */
  function detectorChannelLabel(c) {
    if (!c || !c.state) return '–';
    if (c.state === 'degraded') return 'weak';
    if (c.state === 'permanent' || c.state === 'unavailable') return 'failed';
    if (c.state === 'ok') return 'ok';
    if (c.state === 'held') return 'held';
    return '–';
  }

  /**
   * One compact Diagnostics line. It intentionally carries no ages or counters: those change on
   * nearly every scan and would turn the 3.9.97 dirty/rAF paint back into a ticker. The expanded
   * JSON has the full health/calibration report.
   */
  function renderDetectorHealth() {
    if (!ui.detectorLine) return;
    var h = detectorHealthNow();
    var text = '';
    if (h && h.state && !h.held && h.state !== 'held' && h.state !== 'unavailable' && h.channels) {
      var ch = h.channels || {};
      var prompt = detectorChannelLabel(ch.prompt);
      var dial = detectorChannelLabel(ch.dial);
      var card = detectorChannelLabel(ch.card);
      var rb = ch.readback || {};
      var uiPath = rb.ui && rb.ui.path ? rb.ui.path : '–';
      var snapPath = rb.snapshot && rb.snapshot.path ? rb.snapshot.path : '–';
      text = 'Detector: ' + h.state + ' · prompt ' + prompt + ' · dial ' + dial;
      if (card !== 'ok' && card !== '–') text += ' · card ' + card;
      text += ' · ' + uiPath + '/' + snapPath;
    }
    if (ui.detectorLine.textContent !== text) ui.detectorLine.textContent = text;
    ui.detectorLine.classList.toggle('hide', !text);
    var bits = [];
    if (h && h.action) bits.push(h.action);
    if (h && h.findings && h.findings.length) {
      bits.push(h.findings.map(function (x) { return x.code + (x.evidence && x.evidence.lastReason ? '=' + x.evidence.lastReason : ''); }).join(', '));
    }
    if (h && h.silenceMs != null) bits.push('silence ' + Math.round(h.silenceMs / 1000) + ' s');
    if (h && h.channels && h.channels.dial && h.channels.dial.lastR != null) bits.push('dial R ' + h.channels.dial.lastR);
    if (h && h.viewScale != null) bits.push('view ' + h.viewScale + '×');
    if (h && h.calibration && h.calibration.advice) bits.push('calibration ' + h.calibration.status + ': ' + h.calibration.advice);
    ui.detectorLine.title = bits.join(' · ');
  }

  /**
   * The same numbers as __fish.perf(), where a screenshot can read them: fps and the frame
   * percentiles, then each detector's share of wall time in ms per second. The share is the
   * currency that decides a fix - 8 ms/s is noise, 800 ms/s is the frame.
   */
  function renderPerf() {
    if (!ui.perfLine) return;
    if (ui.accLine) {
      /** @type {any} */
      var a = null;
      try { a = (fish() && fish().accuracy) ? fish().accuracy() : null; } catch (e) { a = null; }
      if (!a || (!a.attempts && !a.presses)) {
        ui.accLine.textContent = 'No attempts yet';
        if (ui.accMore) ui.accMore.textContent = '';
      } else {
        var n = (a.caught || 0) + (a.lost || 0);
        var rate = a.catchRate == null ? '' : ' · ' + Math.round(a.catchRate * 100) + '%';
        var narrow = (a.byWidth || []).filter(function (w) { return w.band === 'narrow'; })[0];
        var pv = a.pressVerdicts && a.pressVerdicts.observed;
        var sent = pv ? pv.total : (a.pressAccepted || 0) + (a.pressRejected || 0);
        var hit = pv ? pv.accepted : (a.pressAccepted || 0);
        var inferred = a.pressVerdicts ? a.pressVerdicts.assumed.total + a.pressVerdicts.timing.total : 0;
        ui.accLine.textContent = 'Caught ' + (a.caught || 0) + ' of ' + n + rate;
        // Two counts, both said as "x of y" so neither needs a legend: which dials it missed,
        // and whether the presses landed.
        var detail = [];
        if (narrow) detail.push('rare dials ' + narrow.caught + ' of ' + narrow.attempts);
        if (sent) detail.push(hit + ' of ' + sent + ' presses landed');
        if (ui.accMore) ui.accMore.textContent = detail.join(' · ');
        ui.accLine.title = 'fish landed out of fish attempted; the rate is catches over attempts';
        if (ui.accMore) {
          ui.accMore.title = 'rare dials are the narrow ones the rare fish paint; "presses landed" counts only the presses the game answered with a new triangle (' + inferred + ' inferred verdicts excluded)';
        }
      }
    }
    /** @type {any} */
    var p = null;
    try { p = (fish() && fish().perf) ? fish().perf() : null; } catch (e) { p = null; }
    if (!p || !p.frames) { ui.perfLine.textContent = 'No frames measured yet'; ui.perfMore.textContent = ''; ui.perfRate.textContent = ''; return; }
    ui.perfLine.textContent = p.fps + ' fps · ' + p.p50 + ' ms typical · ' + p.p95 + ' ms slow · ' + p.worst + ' ms worst';
    var r = p.rates || {};
    // Whole ms only: the tenths pushed this line to 256 px in a 244 px card and clipped the last
    // field on a live run, and at these magnitudes a tenth was never the deciding digit.
    function share(key) { return (r[key] && r[key].msPerSec != null) ? Math.round(r[key].msPerSec) : '–'; }
    ui.perfMore.textContent = 'per second: scan ' + share('snapshot') + ' · bubble ' + share('findBubble');
    ui.perfRate.textContent = 'dial ' + share('lockDial') + ' · card ' + share('findCatch') + ' ms';
  }

  /** One line from the latch's own evidence: the fact that separates a silent game from a card the
   * bot could not read. It stays after the hold clears, so a recovered hold is still readable. */
  function holdEvidenceText(ev) {
    if (!ev) return '';
    var parse = ev.parseWhy && ev.parseWhy !== 'ok' ? ev.parseWhy : '';
    // 'empty' is the game drawing no card at all (a real client lock); any other parse failure is
    // a card the scanners saw but could not read - the fact a live report could not tell apart.
    var bits = ['last hold: ' + (parse === 'empty' ? 'no card text at all' : 'no card')];
    if (parse && parse !== 'empty') bits.push('parse ' + parse);
    if (ev.shapeWhy) bits.push('shape ' + ev.shapeWhy);
    if (typeof ev.cardFrac === 'number') bits.push('cream ' + ev.cardFrac);
    if (typeof ev.sinceDialCloseMs === 'number') bits.push((ev.sinceDialCloseMs / 1000).toFixed(1) + ' s after the dial');
    return bits.join(' · ');
  }

  function renderDiagHold(status) {
    if (!ui.diagHold) return;
    var ev = status && (status.resultMissingAttempt || status.lastResultMissing);
    var text = holdEvidenceText(ev);
    if (ui.diagHold.textContent !== text) ui.diagHold.textContent = text;
    ui.diagHold.classList.toggle('hide', !text);
    ui.diagHold.title = text ? 'what the catch-card detectors reported when the result went missing' : '';
  }

  function renderDiagGift(status) {
    if (!ui.diagGift) return;
    var text = giftDiagText(status);
    if (ui.diagGift.textContent !== text) ui.diagGift.textContent = text;
    ui.diagGift.classList.toggle('hide', !text);
    ui.diagGift.title = text ? 'what the gift classifier read from the blocking dialog' : '';
  }

  /* ------------------------------------------------------- last receipt --- */

  var RECEIPT_RELOAD_WHY = {
    'result-missing': 'stuck catch',
    'detector-blind': 'blind detector',
    'panel-error': 'panel error',
    'cast-stall': 'stuck cast',
    manual: 'manual',
    reload: 'page reload'
  };

  function receiptStopText(reason) {
    return reason ? (STOP_WHY[reason] || reason) : 'stopped';
  }

  function receiptPauseText(r) {
    if (!r || !r.pauses || !r.pauses.length) return 'Pause: none';
    return 'Pause: ' + r.pauses.map(function (p) {
      return (PAUSE_WHY[p.reason] || p.reason) + ' ' + minutesText(p.ms);
    }).join(' · ');
  }

  function receiptReloadText(r) {
    if (!r || !r.reloads || !r.reloads.length) return 'Reloads: none';
    return 'Reloads: ' + r.reloads.map(function (x) {
      var why = RECEIPT_RELOAD_WHY[x.reason] || x.reason;
      if (x.outcome === 'refused') return why + ' refused';
      if (x.outcome === 'reload-failed') return why + ' failed';
      return why + (x.continued === false ? ' stopped run' : ' same run');
    }).join(' · ');
  }

  function renderReceipt() {
    if (!ui.receiptBox) return;
    var r = receiptLatest;
    ui.receiptBox.classList.toggle('hide', !r);
    if (!r) { ui.receiptSummary.textContent = ''; if (ui.receiptNew) ui.receiptNew.classList.add('hide'); return; }
    var rate = r.catchRate == null ? '–' : Math.round(r.catchRate * 100) + '%';
    var best = r.bestCatch
      ? ' · best ' + r.bestCatch.species + (r.bestCatch.weightKg != null ? ' ' + r.bestCatch.weightKg + ' kg' : (r.bestCatch.rarity ? ' (' + r.bestCatch.rarity + ')' : ''))
      : '';
    var stop = r.stopReason ? receiptStopText(r.stopReason) : '';
    ui.receiptSummary.textContent = minutesText(r.durationMs) + ' · ' +
      r.catches + '/' + r.attempts + ' caught' + (stop ? ' · ' + stop : '');
    ui.receiptStats.textContent = 'Duration ' + minutesText(r.durationMs) + ' · fished ' + minutesText(r.fishingMs) +
      ' · ' + r.catches + ' caught · ' + r.attempts + ' attempts · ' + r.losses + ' lost · ' + rate + best;
    var newSpecies = receiptNewSpecies(r, (currentLog() || {}).completion);
    if (ui.receiptNew) {
      ui.receiptNew.classList.toggle('hide', newSpecies == null);
      ui.receiptNew.textContent = newSpecies == null ? '' : 'new species +' + newSpecies;
      ui.receiptNew.title = 'base species whose first ledger catch is inside this run\'s start and end; variants do not double-count';
    }
    ui.receiptPause.textContent = receiptPauseText(r);
    ui.receiptReloads.textContent = receiptReloadText(r);
    var guard = r.guard || {};
    var blind = r.blind || {};
    ui.receiptHealth.textContent = 'Guard ticks ' + (guard.tickErrors == null ? '–' : guard.tickErrors) +
      ' · revives ' + (guard.revives == null ? '–' : guard.revives) +
      ' · blind ' + (blind.warning ? 'warning' : 'ok') +
      ' · v' + (r.version || '?') + (receiptStoreError ? ' · storage ' + receiptStoreError : '');
    ui.receiptStats.title = 'counts come from this run\'s __fish.exportRun() attempts; duration includes pauses, fished does not';
  }

  function receiptJSON() {
    var api = receiptApi();
    return api && receiptLatest ? api.toJSON(receiptLatest) : '';
  }

  function copyReceipt() {
    var text = receiptJSON();
    if (!text) { banner = 'no finished run to copy yet'; markPanelDirty(); return; }
    function copied() { showTempBanner('last run copied as JSON', 'success', 3000); }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(ta);
      var ok = false;
      try { ta.select(); ok = document.execCommand('copy'); } catch (e) { ok = false; }
      try { ta.remove(); } catch (e) {}
      if (ok) copied();
      else { banner = 'could not copy — use Download JSON'; markPanelDirty(); }
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(copied, fallback);
      } else fallback();
    } catch (e) { fallback(); }
  }

  function downloadReceipt() {
    var text = receiptJSON();
    if (!text) { banner = 'no finished run to download yet'; markPanelDirty(); return; }
    try {
      var stamp = new Date(receiptLatest.startedAt).toISOString().slice(0, 10);
      var name = 'autofish-receipt-' + String(receiptProfile || 'default').replace(/[^A-Za-z0-9_-]+/g, '-') + '-' + stamp + '.json';
      var blob = new Blob([text], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { try { a.remove(); } catch (e) {} try { URL.revokeObjectURL(url); } catch (e) {} }, 0);
      showTempBanner('last run JSON downloaded', 'success', 3000);
    } catch (e) {
      banner = 'could not download the receipt';
      markPanelDirty();
    }
  }

  /**
   * Record the first tick of each cast-stall incident. The 3.9.85 report could only show that the
   * panel was paused: no numbers said whether the game had gone silent, a profile was swallowing
   * input, the chair was unverified or the prompt was simply outside the detector's boxes. These are
   * the facts that separate those causes, and they stay after the hold clears so a stopped run can
   * still be explained. One record per incident (keyed by pausedAt), never per tick.
   */
  function recordStall(status) {
    if (!state || state.phase !== 'paused' || state.pauseReason !== 'cast-stall') return;
    var at = state.pausedAt || Date.now();
    if (stallRecordedAt === at) return;
    stallRecordedAt = at;
    /** @type {any} */
    var acc = null;
    try { acc = (fish() && fish().accuracy) ? fish().accuracy() : null; } catch (e) { acc = null; }
    var obs = acc && acc.pressVerdicts && acc.pressVerdicts.observed;
    /** @type {any} */
    var seat = null;
    try { seat = (fish() && fish().seatState) ? fish().seatState() : null; } catch (e) { seat = null; }
    var rm = status && (status.resultMissingAttempt || status.lastResultMissing);
    /** @type {any} */
    var loss = status && status.lastAttemptLoss;
    lastStall = {
      at: at,
      sinceBubbleMs: status && typeof status.sinceBubbleMs === 'number' ? status.sinceBubbleMs : null,
      sinceDialMs: status && typeof status.sinceDialMs === 'number' ? status.sinceDialMs : null,
      retries: state.retries || 0,
      presses: acc ? acc.presses || 0 : (status && status.stats ? status.stats.presses || 0 : null),
      pressesLanded: obs ? obs.accepted : (acc && typeof acc.pressAccepted === 'number' ? acc.pressAccepted : null),
      dials: status && status.stats && typeof status.stats.dials === 'number' ? status.stats.dials : null,
      lastBubbleCause: status ? status.lastBubbleCause || null : null,
      lastDialCause: status ? status.lastDialCause || null : null,
      needsSeat: !!(status && status.needsSeat),
      seat: seat === true ? 'seated' : 'unknown',
      profileOpen: !!(status && status.profileOpen),
      playerBlocked: !!(status && status.playerBlocked),
      typing: !!(status && status.typing),
      visible: document.visibilityState === 'visible',
      attemptWhy: loss && loss.why ? String(loss.why) : '',
      parseWhy: rm && rm.parseWhy ? String(rm.parseWhy) : null
    };
    if (window.__panel) window.__panel.lastStall = lastStall;
  }

  /** One Diagnostics line from the stall's own facts. */
  function stallEvidenceText(ev) {
    if (!ev) return '';
    var bits = ['last stall: ' + (typeof ev.sinceBubbleMs === 'number'
      ? 'no prompt for ' + Math.round(ev.sinceBubbleMs / 1000) + ' s'
      : 'no prompt seen')];
    bits.push(typeof ev.sinceDialMs === 'number' && ev.sinceDialMs > 0 ? 'no dial' : 'no dial seen');
    bits.push(ev.seat === 'seated' ? 'seated' : 'seat unknown');
    bits.push(ev.profileOpen ? 'profile open' : 'no profile');
    if (typeof ev.presses === 'number') bits.push(ev.presses + ' presses');
    if (typeof ev.pressesLanded === 'number') bits.push(ev.pressesLanded + ' landed');
    if (ev.playerBlocked) bits.push('player blocked');
    if (ev.typing) bits.push('typing');
    if (ev.visible === false) bits.push('tab hidden');
    if (ev.attemptWhy) bits.push('last loss ' + ev.attemptWhy);
    return bits.join(' · ');
  }

  function renderDiagStall() {
    if (!ui.diagStall) return;
    var text = stallEvidenceText(lastStall);
    if (ui.diagStall.textContent !== text) ui.diagStall.textContent = text;
    ui.diagStall.classList.toggle('hide', !text);
    ui.diagStall.title = text ? 'what the detectors and the page showed when the cast never landed' : '';
  }

  /** One Diagnostics line for the reload repair's walk; hidden when no walk has run. */
  function renderDiagTravel() {
    if (!ui.diagTravel) return;
    /** @type {any} */
    var t = null;
    try { t = fish() && fish().travelState ? fish().travelState() : null; } catch (e) { t = null; }
    var text = '';
    if (t) {
      var secs = Math.max(0, Math.round((t.elapsedMs || 0) / 1000));
      text = t.phase === 'failed'
        ? 'return to seat failed: ' + (t.reason || 'unknown') + ' · sit manually'
        : t.phase === 'done'
          ? 'returned to the seat in ' + secs + ' s · fishing'
          : 'return to seat: ' + t.phase + ' · ' + secs + ' s' + (t.lastAction ? ' · ' + t.lastAction : '');
    }
    if (ui.diagTravel.textContent !== text) ui.diagTravel.textContent = text;
    ui.diagTravel.classList.toggle('hide', !text);
    ui.diagTravel.title = text ? 'the reload repair walking back to the Vivid Swamp seat' : '';
  }

  /** The game's own player position line; empty when the game object cannot be read. */
  /** @param {any} pp */
  function diagPosText(pp) {
    if (!pp || typeof pp.x !== 'number' || typeof pp.y !== 'number') return '';
    var bits = ['player ' + Math.round(pp.x) + ', ' + Math.round(pp.y)];
    if (pp.seat) bits.push('seat ' + pp.seat);
    bits.push(pp.anim || 'standing');
    if (typeof pp.cameraLeft === 'number' && isFinite(pp.cameraLeft)) bits.push('cam ' + Math.round(pp.cameraLeft));
    return bits.join(' · ');
  }

  function renderDiagPos() {
    if (!ui.diagPos) return;
    /** @type {any} */
    var pp = null;
    try { pp = fish() && fish().playerPos ? fish().playerPos() : null; } catch (e) { pp = null; }
    var text = diagPosText(pp);
    if (ui.diagPos.textContent !== text) ui.diagPos.textContent = text;
    ui.diagPos.classList.toggle('hide', !text);
    ui.diagPos.title = text ? 'local player position reported by the game, not a detector scan' : '';
  }

  /** One Diagnostics line for the last blind/panel repair, including a refused gate. */
  function renderDiagBlind() {
    if (!ui.diagBlind) return;
    /** @type {any} */
    var r = lastBlindReload;
    var text = '';
    if (r) {
      var age = r.blindMs == null ? '' : ' · blind ' + Math.max(1, Math.round(r.blindMs / 60000)) + ' min';
      text = 'blind repair: ' + r.outcome + ' · ' + (r.why === 'manual' ? 'manual reload' : r.why) + age;
      if (r.outcome === 'refused') text += ' · gate full';
      if (r.phase) text += ' · ' + r.phase + (r.pauseReason ? '/' + r.pauseReason : '');
      if (r.tickErrors) text += ' · tickErrors ' + r.tickErrors;
      if (r.at) {
        var ageMin = Math.max(0, Math.round((Date.now() - r.at) / 60000));
        text += ' · ' + (ageMin < 1 ? 'just now' : ageMin + ' min ago');
      }
    }
    if (ui.diagBlind.textContent !== text) ui.diagBlind.textContent = text;
    ui.diagBlind.classList.toggle('hide', !text);
    if (!text) {
      ui.diagBlind.title = '';
    } else {
      var details = [];
      if (r.sinceBubbleMs != null) details.push('bubble ' + Math.round(r.sinceBubbleMs / 1000) + ' s');
      if (r.sinceDialMs != null) details.push('dial ' + Math.round(r.sinceDialMs / 1000) + ' s');
      if (r.retries) details.push('retries ' + r.retries);
      if (r.lastTickError) details.push('last tick error: ' + r.lastTickError);
      ui.diagBlind.title = 'the last blind or panel repair decision' + (details.length ? ' · ' + details.join(' · ') : '');
    }
  }

  /** The chair warning is only for a seat problem; a gift hold or focus owns the banner. */
  function seatNoteFor(status, phase, focusOn) {
    if (status && status.typing) return '';        // focus in a text field is not a missing chair
    if (status && status.gift && status.gift.open) return '';
    if (status && status.needsSeat && !focusOn && (phase === 'running' || phase === 'paused')) {
      return 'clock paused — nothing to bite: sit on a chair by the water';
    }
    return '';
  }

  /**
   * The gift box is not a chair problem. Say what the bot is doing while it can, and say exactly
   * what the owner must do when it deliberately stops touching the box.
   */
  function giftNoteFor(status, phase, focusOn) {
    if (!status || !status.gift || !status.gift.open) return '';
    if (focusOn || (phase !== 'running' && phase !== 'paused')) return '';
    var reason = status.gift.reason;
    if (status.gift.blocked) {
      if (reason === 'prompt-unreadable') {
        return 'white prompt blocking the view — if it is a gift box, open and claim it; otherwise move spots';
      }
      if (reason === 'claim-not-town-key') return 'gift box — claim it yourself; the bot only auto-claims a Town Key';
      if (reason === 'paid-dialog') return 'gift box — this is a paid dialog; close it yourself, then resume';
      if (reason === 'claim-control-missing') return 'gift box — claim control not found; claim it yourself';
      return 'gift box — open it and claim the Town Key to continue';
    }
    if (status.gift.stage === 'claim') return 'gift box — claiming the Town Key';
    return 'gift box — opening it; the clock is paused';
  }

  /**
   * The banner keeps its short sentence; the title/accessible name carry the evidence that used to
   * require __fish.giftProbe(): stage, reason, control labels/classes, and the prompt/box points.
   */
  function giftBannerDiag(status) {
    var g = status && status.gift;
    if (!g) return '';
    var bits = [];
    if (g.stage) bits.push('stage=' + g.stage);
    if (g.reason) bits.push('reason=' + g.reason);
    var d = g.dialog;
    if (d) {
      if (d.text) bits.push('dialog="' + String(d.text).slice(0, 60) + '"');
      var controls = (d.controls || []).slice(0, 6).map(function (c) {
        var cls = String((c && c.className) || '').split(/\s+/).filter(Boolean)[0];
        return String((c && c.text) || '?') + (cls ? ' [' + cls + ']' : '');
      });
      if (controls.length) bits.push('controls=' + controls.join(', '));
    }
    var p = g.prompt;
    if (p) bits.push('prompt=' + [p.cx, p.cy, p.w, p.h].join(','));
    if (g.boxPoint) bits.push('box=' + g.boxPoint.x + ',' + g.boxPoint.y);
    return bits.join(' · ');
  }

  /**
   * The gift facts a diagnostics copy must carry: the raw blocked reason and the dialog text the
   * classifier actually read. The banner phrases the reason for a player; this keeps the evidence.
   * Read-only, null-safe, and additive to exportRun().
   */
  function giftExportDiag(g) {
    if (!g) return null;
    var d = g.dialog || null;
    return {
      open: !!g.open,
      blocked: !!g.blocked,
      stage: g.stage || null,
      reason: g.reason || null,
      blockedMs: Number(g.blockedMs) || 0,
      retries: Number(g.retries) || 0,
      escaped: !!g.escaped,
      escapeReason: g.escapeReason || null,
      dialog: d && d.text ? String(d.text).slice(0, 160) : null,
      controls: (d && d.controls ? d.controls : []).slice(0, 8).map(function (c) {
        return { text: String((c && c.text) || ''), className: String((c && c.className) || '') };
      }),
    };
  }

  /**
   * One Diagnostics line for a gift hold: the raw reason token, the dialog text and the first
   * control labels/classes. The banner names the consequence; this is the evidence a report needs.
   */
  function giftDiagText(status) {
    var g = status && status.gift;
    if (!g || !g.open) return '';
    var bits = ['gift: ' + (g.blocked ? 'blocked' : (g.stage || 'open'))];
    if (g.reason) bits.push('reason=' + g.reason);
    if (g.blocked && g.blockedMs) bits.push('age=' + Math.round(g.blockedMs / 1000) + 's');
    if (g.retries) bits.push('retries=' + g.retries);
    if (g.escaped) bits.push('escaped=' + (g.escapeReason || 'yes'));
    var d = g.dialog;
    if (d && d.text) bits.push('dialog="' + String(d.text).slice(0, 80) + '"');
    var controls = (d && d.controls ? d.controls : []).slice(0, 4).map(function (c) {
      var cls = String((c && c.className) || '').split(/\s+/).filter(Boolean)[0];
      return String((c && c.text) || '?') + (cls ? ' [' + cls + ']' : '');
    });
    if (controls.length) bits.push('controls=' + controls.join(', '));
    return bits.join(' · ');
  }

  /* The phase chip says "paused"; it never said why or since when, and that answer lived in
   * __panel.state. This is the same fact, in the place the player is already looking. */
  /** @satisfies {Record<PauseReason, string>} */
  var PAUSE_WHY = {
    user: 'you paused it',
    hidden: 'the tab was hidden',
    seat: 'the character was standing',
    focus: 'a focus session is running',
    'no-catch': 'nothing bit for 10 minutes',
    'cast-stall': 'the cast never landed',
    'gift': 'a gift box is blocking the prompt',
    'player-block': 'a nearby player blocked the spot',
    'profile-open': 'a player profile was open',
    'result-missing': 'the game is waiting for a fishing result'
  };

  /** Stop reasons that are not pause reasons need words too: `last stop: cast-stall` was the one
   * line a stopped player could not read. The pause map supplies every shared reason. */
  /** @type {Record<string, string>} */
  var STOP_WHY = Object.assign({}, PAUSE_WHY, {
    duration: 'the timer finished',
    'daily-cap': 'the daily cap was reached',
    window: 'the clock window closed',
    errors: 'too many errors',
    'no-seat': 'the character never sat down',
    'gift-blocked': 'the gift box could not be cleared',
    'core-crash': 'the fishing core kept stopping',
    detector: 'the dial could not be found at this view size',
    'detector-blind': 'the detector stayed blind and the reload limit was reached',
    'panel-error': 'the panel kept failing and the reload limit was reached'
  });

  function clockTime(at) {
    // Trophy rows, the lightbox and pause notes all read a wall-clock catch time; AM/PM is
    // easier to scan than 24h in a narrow 264px panel.
    return new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });
  }

  /** '' unless the run is paused: the reason in plain words plus the clock time it happened. */
  function pauseNoteFor(s, now) {
    if (!s || s.phase !== 'paused' || !s.pauseReason) return '';
    now = now || Date.now();
    var line = 'paused';
    if (s.pausedAt) {
      line += ' ' + clockTime(s.pausedAt);
      var age = now - s.pausedAt;
      if (age >= 90 * 60 * 1000) line += ' (' + Math.round(age / 3600000) + 'h ago)';
      else if (age >= 90 * 1000) line += ' (' + Math.round(age / 60000) + ' min ago)';
    }
    line += ' · ' + (PAUSE_WHY[s.pauseReason] || s.pauseReason);
    if (s.pauseReason === 'user') line += ' · press Resume';
    else if (s.retryAt) line += ' · retrying ' + clockTime(s.retryAt);
    return line;
  }

  /** Keep the style/volume rows and the outside test hooks on one source of truth. */
  var chimeUiCache = '';
  /** 60 is empty and 180 is full; one decimal is enough for a 4px track. */
  function chimeVolumePct(value) {
    return (Math.round(((value - 60) / 120) * 1000) / 10) + '%';
  }
  function syncChimeControls(announce) {
    var key = String(chimeVolumePref);
    if (window.__panel) {
      window.__panel.chimeVolume = chimeVolumePref;
    }
    if (chimeUiCache !== key) {
      chimeUiCache = key;
      if (ui.chimeVolRange) {
        ui.chimeVolRange.value = String(chimeVolumePref);
        ui.chimeVolRange.setAttribute('aria-valuetext', chimeVolumePref + ' percent');
        ui.chimeVolRange.style.setProperty('--vol-pct', chimeVolumePct(chimeVolumePref));
      }
      if (ui.chimeVolNum) ui.chimeVolNum.textContent = chimeVolumePref + '%';
    }
    // The sr-only status is a commit announcement, not a drag-time ticker.
    if (announce !== false && ui.chimeVolStatus) ui.chimeVolStatus.textContent = 'Chime volume ' + chimeVolumePref + ' percent';
  }

  /** Pending audition timers, so a second style change replaces the first instead of stacking. */
  var auditionTimers = [];

  /** Preview the permanent voice set: the three alternates audition in order. */
  function auditionChime() {
    try { unlockAudio(); } catch (e) {}
    auditionTimers.forEach(function (id) { clearTimeout(id); });
    auditionTimers = [];
    ['shiny', 'epic', 'christmas'].forEach(function (kind, i) {
      auditionTimers.push(setTimeout(function () { playCatchChime(kind, true); }, i * 620));
    });
  }

  function syncChimeTierButtons() {
    if (!ui.chimeTierButtons) return;
    var master = !!rareChimePref;
    CHIME_TIER_KEYS.forEach(function (kind) {
      var btn = ui.chimeTierButtons[kind];
      if (!btn) return;
      var on = !!rareChimeTiers[kind];
      // The master switch silences everything. Grey the tiers out too, or a lit grid beside an
      // "off" master reads as a broken switch. The stored choices are untouched: turning the
      // master back on restores exactly what was selected before.
      btn.disabled = !master;
      btn.textContent = CHIME_TIER_SHORT[kind];
      btn.setAttribute('aria-label', CHIME_TIER_LABELS[kind] + ' catch chime');
      btn.setAttribute('aria-disabled', master ? 'false' : 'true');
      btn.classList.toggle('on', on && master);
      btn.setAttribute('aria-pressed', (on && master) ? 'true' : 'false');
      btn.title = master
        ? 'audition and toggle the ' + CHIME_TIER_LABELS[kind] + ' catch motif'
        : 'turn on Rare catch chime first';
    });
  }

  function render() {
    if (!ui.card) return;
    try { renderMissions(); } catch (e) { /* display-only; a game UI change reads as no quests */ }
    var phase = state.phase;
    /** @type {FishStatus | null} */
    var status = preStatus;
    if (!status) {
      try { status = fish() && fish().status ? fish().status() : null; } catch (e) {}
    }
    // A stalled core still looks like "running" from the outside - the phase never changed, the
    // frames did. Say what is actually happening, in the place the phase is printed.
    var stalled = !!(status && status.running && status.stalled);
    // The core's own verdict, and only a high-severity one: the chip is the phase label the owner
    // reads at a glance, so a warning would be noise next to it. A named failure ("detector-blind",
    // "snapshot-fallback") is worth more than "running" when the bot has silently stopped working.
    /** @type {any} */
    var doc = null;
    try { doc = (fish() && fish().doctor) ? fish().doctor() : null; } catch (e) { doc = null; }
    var alarm = !!(doc && doc.severity === 'high' && !stalled);
    // The doctor's verdict for a stuck catch is the honest one, but the chip is what the player reads
    // at a glance: name the state instead of the detector's internal id.
    var chipMissing = resultMissingNow();
    ui.chip.textContent = stalled ? 'stalled' : (chipMissing ? 'no result' : (alarm ? doc.verdict : phase));
    ui.chip.title = alarm ? doc.action : '';
    ui.dot.className = 'dot ' + (stalled ? 'stalled' : phase);
    var flow = state.mode === 'flow';
    if (ui.modeToggle) {
      if (ui.modeName) ui.modeName.textContent = flow ? 'Flow' : 'Timed';
      ui.modeToggle.classList.toggle('flow-on', flow);
      ui.modeToggle.setAttribute('aria-label', 'Mode: ' + (flow ? 'Flow' : 'Timed') + '. Switch to ' + (flow ? 'Timed' : 'Flow') + '.');
      ui.modeToggle.setAttribute('aria-pressed', flow ? 'true' : 'false');
    }
    if (ui.timedWrap) ui.timedWrap.style.display = flow ? 'none' : '';
    ui.winToggle.textContent = state.window.on ? 'on' : 'off';
    ui.winToggle.style.color = state.window.on ? '#5ad18b' : '#9aa4ae';
    ui.winToggle.setAttribute('aria-pressed', state.window.on ? 'true' : 'false');
    ui.timeRow.style.display = state.window.on ? '' : 'none';
    renderUpsellToggle();
    renderFocusToggle();
    renderCapture();

    if (!focused(ui.dur.val)) ui.dur.val.value = minutesText(state.durationMs);
    if (!focused(ui.cool.val)) ui.cool.val.value = minutesText(state.cooldownMs);
    if (!focused(ui.cap.val)) ui.cap.val.value = minutesText(state.dailyCapMs);
    if (!focused(ui.hidden.val)) ui.hidden.val.value = stepperText('hidden', state.hiddenStopMs);
    ui.chainToggle.textContent = state.chain ? 'on' : 'off';
    ui.chainToggle.style.color = state.chain ? '#5ad18b' : '#9aa4ae';
    ui.chainToggle.setAttribute('aria-pressed', state.chain ? 'true' : 'false');
    if (ui.reloadToggle) {
      var reloadOn = !!(window.__panel && window.__panel.resumeAfterReload);
      ui.reloadToggle.textContent = reloadOn ? 'on' : 'off';
      ui.reloadToggle.style.color = reloadOn ? '#5ad18b' : '#9aa4ae';
      ui.reloadToggle.setAttribute('aria-pressed', reloadOn ? 'true' : 'false');
    }
    if (ui.recoverToggle) {
      var recoverOn = autoRecoverOn();
      ui.recoverToggle.textContent = recoverOn ? 'on' : 'off';
      ui.recoverToggle.style.color = recoverOn ? '#5ad18b' : '#9aa4ae';
      ui.recoverToggle.setAttribute('aria-pressed', recoverOn ? 'true' : 'false');
    }
    if (ui.chimeToggle) {
      ui.chimeToggle.textContent = rareChimePref ? 'on' : 'off';
      ui.chimeToggle.style.color = rareChimePref ? '#5ad18b' : '#9aa4ae';
      ui.chimeToggle.setAttribute('aria-pressed', rareChimePref ? 'true' : 'false');
    }
    syncChimeTierButtons();
    renderVerBadge();
    if (!focused(ui.time_from.val)) ui.time_from.val.value = state.window.start;
    if (!focused(ui.time_to.val)) ui.time_to.val.value = state.window.stop;

    /** @type {Record<string, any>} */
    var stats = (status && status.stats) || {};

    // A long-blind detector is not a slow bite: after the doctor's 45 s warning the session pauses
    // as cast-stall and retries, so the age of the silence has to outlive those pauses. The note
    // stays in the banner chain below, ahead of the cast-stall retry and any transient log-offline
    // line, so it remains visible until the detector sees something again.
    /** @type {number | null} */
    var blindMs = null;
    try {
      if (window.AutoFishSession && window.AutoFishSession.blindWarning) {
        blindMs = window.AutoFishSession.blindWarning(blindFacts(status));
      }
    } catch (e) {}
    var blindNote = '';
    if (blindMs != null) {
      blindNote = 'detector blind for ' + Math.floor(blindMs / 60000) + ' min — reload the game tab, then sit on a chair by the water';
    }

    if (flow) {
      if (phase === 'running') ui.mLeft.textContent = minutesText(state.fishingMs) + ' flow';
      else if (phase === 'paused') ui.mLeft.textContent = minutesText(state.fishingMs) + ' paused';
      else ui.mLeft.textContent = 'flow';
    } else {
      if (phase === 'running') ui.mLeft.textContent = minutesText(state.durationMs - state.fishingMs) + ' left';
      else if (phase === 'paused') ui.mLeft.textContent = minutesText(state.durationMs - state.fishingMs) + ' paused';
      else if (phase === 'cooldown' && state.cooldownUntil) ui.mLeft.textContent = minutesText(state.cooldownUntil - Date.now()) + ' cooling';
      else if (phase === 'waiting') ui.mLeft.textContent = 'at ' + state.window.start;
      else ui.mLeft.textContent = minutesText(state.durationMs);
    }
          ui.mCatches.textContent = String(state.catchCount || 0);
    ui.mPresses.textContent = String(stats.presses || 0);
    ui.mToday.textContent = flow
      ? minutesText((state.todayMs || 0) + todaySessionMs())
      : minutesText((state.todayMs || 0) + todaySessionMs()) + ' / ' + minutesText(state.dailyCapMs);
    renderLog();
    renderPerf();
    renderDetectorHealth();
    renderDiagHold(status);
    renderDiagStall();
    renderDiagGift(status);
        renderDiagTravel();
    renderDiagPos();
    renderDiagBlind();
    renderReceipt();


    var resultMissing = chipMissing;
    var primary = ui.primary;
    var secondary = ui.secondary;
    secondary.className = 'secondary hide';
    secondary.disabled = false;
    primary.disabled = false;
    primary.className = 'primary';
    primary.title = '';
    secondary.title = '';
    if (phase === 'running') {
      setButtonAction(primary, 'pause', 'Pause');
      primary.title = 'hold this session without ending it' + (flow ? '' : ' or starting the cooldown');
      setButtonAction(secondary, 'stop', 'Stop');
      secondary.className = 'secondary';
      secondary.title = flow ? 'end the session' : 'end the session and start the cooldown';
    } else if (phase === 'paused') {
      setButtonAction(secondary, 'stop', 'Stop');
      secondary.className = 'secondary';
      secondary.title = flow ? 'end the session' : 'end the session and start the cooldown';
      if (resultMissing) {
        setButtonAction(primary, 'refresh', 'Reload game');
        primary.title = 'reload the game tab to clear the stuck catch';
      } else {
        setButtonAction(primary, 'play_arrow', 'Resume');
        primary.title = 'continue the same session, with its remaining time';
      }
    } else if (phase === 'waiting') {
      setButtonAction(primary, 'stop', 'Stop');
      primary.className = 'primary stop';
      primary.title = 'stop waiting for the clock window';
    } else if (phase === 'cooldown') {
      var left = state.cooldownUntil ? state.cooldownUntil - Date.now() : 0;
      setButtonAction(primary, 'schedule', left > 0 ? 'Cooling down ' + minutesText(left) : 'Start');
      primary.disabled = left > 0;
      if (left > 0) {
        primary.title = 'the cooldown is self-imposed; use Start now to skip it';
        setButtonAction(secondary, 'play_arrow', 'Start now');
        secondary.className = 'secondary';
        secondary.title = 'skip the rest of the cooldown and start fishing';
      }
    } else {
      setButtonAction(primary, 'play_arrow', 'Start');
      primary.title = 'start a session';
    }

    // The single most confusing stop: the core is running but the game will not bite because the
    // character is standing up. Fishing in lofi.town is seat-based (the CAST! prompt is only emitted
    // from the sit-down path), so nothing the bot can click will start a cast - only sitting down
    // again will. Say that plainly, ahead of the log-offline chatter.
    // A stall outranks everything: the session is not running however the phase reads, and the
    // clock has stopped, so the player needs to know before the budget does.
    var stallNote = stalled ? 'loop stalled — the game stopped giving the bot frames; the clock is paused' : '';
    // A missing result is not a seat or cast problem: the game already disabled input while it
    // waits for a result that never arrived. Say what to do instead of letting the seat probe run.
    var resultNote = '';
    if (resultMissing) {
      // The old copy claimed an "input lock" the panel never measured. Say what is known: the game
      // has not answered the last catch, the clock is held, and what the panel will do about it.
      // Wall time on both sides, like the reload grace: a performance.now() stamp here printed a
      // ~1.8e9 s hold in the 3.9.88 audit.
      var heldAt = status && typeof status.resultMissingWallAt === 'number' && status.resultMissingWallAt > 0
        ? status.resultMissingWallAt
        : (state.resultSince || (state.pausedAt != null ? state.pausedAt : Date.now()));
      var heldSecs = Math.max(0, Math.round((Date.now() - heldAt) / 1000));
      var recovering = autoRecoverOn();
      var tail = ' — reload the game to recover';
      if (reloadBlocked) tail = ' — reload cap (2/hour) reached; reload the game to recover';
      else if (recovering) tail = ' — reloading to recover';
      resultNote = 'no result for ' + heldSecs + ' s — the game has not answered the last catch; the clock is held' + tail;
    }
    var giftNote = giftNoteFor(status, phase, focusOn);
    if (ui.giftBar) ui.giftBar.classList.toggle('hide', !giftNote);
    // A focused text field is a deliberate pause, not a seat problem: the game ignores the cast
    // key while it has focus, and the run resumes on its own when focus leaves.
    var typingNote = status && status.typing
      ? 'typing — paused: a text field has focus, fishing resumes when it does not'
      : '';
    var seatNote = seatNoteFor(status, phase, focusOn);
    // A focus session outranks the log-offline chatter: the run will look alive while the game
    // refuses every cast, which is the most expensive way to spend a budget.
    var focus = inFocusSession();
    // The bot's own focus hold outranks the notice: this one is a decision, not a warning.
    var focusModeNote = focusOn ? 'paused for this focus session (toggle off to resume)' : '';
    var focusNote = focus ? FOCUS_NOTE : '';
    // A tap landing where no dial follows means a nearby player's name tag or an open
    // profile is swallowing the cast: pause the clock and say to move spots. A cast that
    // never lands (no prompt, no dial 90 s after a catch) gets its own retry line.
    var playerNote = '';
    if ((status && (status.playerBlocked || status.profileOpen)) || state.pauseReason === 'player-block' || state.pauseReason === 'profile-open') {
      if (phase === 'running' || phase === 'paused') playerNote = 'player in the way — move spots or close the profile';
    }
    var castNote = '';
    if (state.pauseReason === 'cast-stall' && (phase === 'running' || phase === 'paused')) {
      // Say the measured silence and which retry this pause is waiting for. The old line guessed at
      // a profile popup the panel already names itself (playerNote), and never said the retry was
      // bounded - the friend's 3.9.85 report could not tell a repair from a frozen bot.
      var maxTries = stallRetryMax();
      var usedTries = state.retries || 0;
      var retryCopy = usedTries >= maxTries
        ? maxTries + ' retries used'
        : 'retrying ' + (usedTries + 1) + ' of ' + maxTries;
      castNote = 'cast stalled — no prompt or dial for ' + Math.round(castStallMs() / 1000) + ' s; ' + retryCopy;
    }
    var pauseNote = pauseNoteFor(state);
    // A stop is the thing the player most needs to understand, and it used to be invisible: the
    // phase went back to idle and nothing said whether the tab, the clock or the cap ended it.
    var stopNote = '';
    if (!stallNote && !seatNote && !focusNote && !banner && (phase === 'idle' || phase === 'cooldown') && state.stopReason) {
      stopNote = 'last stop: ' + (STOP_WHY[state.stopReason] || state.stopReason);
      if (state.stopReason === 'cast-stall' && lastStall && typeof lastStall.sinceBubbleMs === 'number') {
        stopNote += ' · no prompt for ' + Math.max(1, Math.round(lastStall.sinceBubbleMs / 60000)) + ' min';
      }
      if (phase === 'cooldown' && state.cooldownUntil) {
        stopNote += ' · start after ' + clockTime(state.cooldownUntil);
      } else if (state.window.on) {
        stopNote += ' · window ' + state.window.start + '–' + state.window.stop;
      }
      if (state.chain) stopNote += ' · chaining on';
    }
    // A panel exception must not be hidden by the blind warning: the blind line says the detector
    // is silent, while the panel-error line says why the panel cannot act on it. Keep the error
    // above blind in both the text and the colour chain.
    var panelErrorVisible = banner.indexOf('panel error') === 0;
    var note = stallNote || resultNote || typingNote || giftNote || seatNote || focusModeNote || focusNote || playerNote || (panelErrorVisible ? banner : '') || blindNote || castNote || pauseNote || banner || stopNote;
    ui.banner.textContent = note;
    if (ui.reloadBar) {
      var reloadHatch = !!(blindNote || panelErrorVisible) && (phase === 'running' || phase === 'paused');
      ui.reloadBar.classList.toggle('hide', !reloadHatch);
    }
    var giftDiag = giftNote ? giftBannerDiag(status) : '';
    ui.banner.title = giftDiag ? 'gift diagnostics — ' + giftDiag : '';
    if (giftDiag) ui.banner.setAttribute('aria-label', note + '. ' + giftDiag);
    else ui.banner.removeAttribute('aria-label');
    if (stallNote) ui.banner.className = 'banner stall';
    else if (resultNote) ui.banner.className = 'banner result';
    else if (typingNote) ui.banner.className = 'banner typing';
    else if (giftNote) ui.banner.className = 'banner gift';
    else if (seatNote) ui.banner.className = 'banner seat';
    else if (playerNote) ui.banner.className = 'banner seat';
    else if (panelErrorVisible) ui.banner.className = 'banner panel-error';
    else if (blindNote) ui.banner.className = 'banner blind';
    else if ((focus || focusOn) && !banner) ui.banner.className = 'banner focus';
    else if ((pauseNote || stopNote) && !banner) ui.banner.className = 'banner info';
    else if (banner && bannerTone === 'success') ui.banner.className = 'banner success';
    else ui.banner.className = 'banner';
    ui.banner.style.display = note ? '' : 'none';

    // Observable from the outside even though the shadow root is closed.
    if (host) {
      host.dataset.phase = phase;
      host.dataset.catches = String(state.catchCount || 0);
      if (status && status.needsSeat) host.dataset.needsSeat = '1'; else delete host.dataset.needsSeat;
      if (status && status.typing) host.dataset.typing = '1'; else delete host.dataset.typing;
      if (status && status.gift && status.gift.open) host.dataset.gift = '1'; else delete host.dataset.gift;
      if (status && status.giftBlocked) host.dataset.giftBlocked = '1'; else delete host.dataset.giftBlocked;
      if (chipMissing) host.dataset.resultMissing = '1'; else delete host.dataset.resultMissing;
      if (state.pauseReason) host.dataset.pauseReason = state.pauseReason; else delete host.dataset.pauseReason;
      if (focus) host.dataset.focus = '1'; else delete host.dataset.focus;
      if (focusOn) host.dataset.focusMode = '1'; else delete host.dataset.focusMode;
      if (stalled) host.dataset.stalled = '1'; else delete host.dataset.stalled;
      if (blindMs != null) host.dataset.blind = '1'; else delete host.dataset.blind;
      if ((status && status.playerBlocked) || state.pauseReason === 'player-block') host.dataset.playerBlocked = '1'; else delete host.dataset.playerBlocked;
      if ((status && status.profileOpen) || state.pauseReason === 'profile-open') host.dataset.profileOpen = '1'; else delete host.dataset.profileOpen;
    }

    place();
  }

  /* ------------------------------------------------------------ layout ---- */

  function zoneRect() {
    var f = fish();
    var L = window.AutoFishLayout;
    if (!f || !f.zones || !L) return null;
    try {
      var z = f.zones();
      return L.unionRect([z.bubble, z.dial, z.card, z.hintZone]);
    } catch (e) { return null; }
  }

  /**
   * Cap the scrolling body so the whole card, including the header, banner and inline prompt,
   * fits inside the live viewport with the same 12 px margin AutoFishLayout uses. The body keeps
   * its own scrollbar; this only decides how much of it can render at once.
   */
  function fitBodyToViewport() {
    if (!ui.body || collapsed) return;
    var cardRect = ui.card.getBoundingClientRect();
    var bodyRect = ui.body.getBoundingClientRect();
    var chrome = Math.max(0, cardRect.height - bodyRect.height);
    // 84 px is AutoFishLayout's normal top (12 px margin + 72 px HUD inset); keep a 12 px
    // bottom margin as well, so an expanded card never has to jump to the viewport edge.
    var targetBody = Math.max(0, window.innerHeight - 84 - 12 - chrome);
    var style = getComputedStyle(ui.body);
    var padding = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
    // max-height applies to the content box; subtract the body's own vertical padding so the
    // rendered body (and therefore the card) never exceeds the target.
    ui.body.style.maxHeight = Math.max(0, Math.round(targetBody - padding)) + 'px';
  }

  function place() {
    if (!host || dragging || cardViewAnim) return;
    var L = window.AutoFishLayout;
    if (!L) return;
    fitBodyToViewport();
    var size = collapsed ? { w: 48, h: 48 } : { w: 264, h: ui.card.getBoundingClientRect().height || 300 };
    var zone = zoneRect();
    var exclude = zone ? L.inflate(zone, 12) : null;
    // If the current position still clears the fishing UI, stay there. Recomputing the preferred
    // corner every 250 ms made the panel jump left/right every time a catch card appeared.
    if (placed) {
      var current = host.getBoundingClientRect();
      var sameSize = Math.abs(current.width - size.w) < 1 && Math.abs(current.height - size.h) < 1;
      var inside = current.left >= 0 && current.top >= 0 &&
        current.right <= window.innerWidth && current.bottom <= window.innerHeight;
      if (sameSize && inside && !L.intersects({ x: current.left, y: current.top, w: current.width, h: current.height }, exclude)) return;
    }
    var res = L.place({
      panel: size,
      viewport: { w: window.innerWidth, h: window.innerHeight },
      exclude: exclude,
      topInset: 72,
      bottomInset: 88,
      preferred: dragged || null
    });
    if (res === 'pill') {
      if (!collapsed) {
        if (!userExpanded) { setCollapsed(true); return; }
        // No room that clears the game, but the owner opened this on purpose: take the top-left
        // corner below the HUD strip when it fits, otherwise slide up just enough to keep the
        // whole card on-screen rather than bounce back to a pill.
        res = {
          x: 12,
          y: Math.max(12, Math.min(84, window.innerHeight - size.h - 12)),
          w: size.w,
          h: size.h
        };
      } else {
        res = { x: window.innerWidth - 60, y: 12, w: 48, h: 48 };
      }
    }
    host.style.left = Math.round(res.x) + 'px';
    host.style.top = Math.round(res.y) + 'px';
    placed = true;
  }

  function restorePosition() {
    var pos = readJSON(POS_KEY, null);
    if (pos && typeof pos.x === 'number' && typeof pos.y === 'number') dragged = { x: pos.x, y: pos.y };
    if (pos && pos.collapsed) setCollapsed(true);
  }

  function setCollapsed(next) {
    collapsed = next;
    ui.card.classList.toggle('hide', collapsed);
    ui.pill.classList.toggle('hide', !collapsed);
    var pos = readJSON(POS_KEY, {}) || {};
    pos.collapsed = collapsed;
    writeJSON(POS_KEY, pos);
    place();
  }

  function startDrag(e) {
    if (!host || (e.button != null && e.button !== 0)) return;
    // The head is the drag handle AND the home of the collapse button and update link.
    // setPointerCapture(host) retargets the later pointerup to the host, so the browser computes
    // the click against the host and the child's own handler never runs - a dead control that looks
    // alive. Leave every interactive child alone: no drag, no capture, and its click lands normally.
    if (e.target && e.target.closest && e.target.closest('button,a,input,select,textarea,[role="button"]')) return;
    var r = host.getBoundingClientRect();
    dragging = {
      dx: e.clientX - r.left, dy: e.clientY - r.top,
      baseX: r.left, baseY: r.top, x: r.left, y: r.top,
      w: r.width, h: r.height,
      pointerX: e.clientX, pointerY: e.clientY, raf: 0
    };
    try { host.setPointerCapture(e.pointerId); } catch (ignored) {}
    host.classList.add('dragging');
    // Capture phase on purpose: the host swallows pointerup in the bubble phase so the game never
    // sees it, and a bubble-phase window listener here would never run - the drag would follow the
    // pointer forever. Capture runs before the host handler.
    window.addEventListener('pointermove', onDrag, true);
    window.addEventListener('pointerup', endDrag, true);
    window.addEventListener('pointercancel', endDrag, true);
    window.addEventListener('blur', endDrag, true);
  }

  /**
   * One move per animation frame, written as a transform. A raw pointermove used to set left/top
   * directly, so every event forced layout plus a blurred repaint of the game under the card.
   * Clamping still uses the same viewport edges; left/top are committed in endDrag.
   */
  function onDrag(e) {
    if (!dragging || !host) return;
    dragging.pointerX = e.clientX;
    dragging.pointerY = e.clientY;
    if (dragging.raf) return;
    dragging.raf = requestAnimationFrame(function () {
      dragging.raf = 0;
      if (!dragging || !host) return;
      var x = Math.max(12, Math.min(Math.max(12, window.innerWidth - dragging.w - 12), dragging.pointerX - dragging.dx));
      var y = Math.max(12, Math.min(Math.max(12, window.innerHeight - dragging.h - 12), dragging.pointerY - dragging.dy));
      dragging.x = x;
      dragging.y = y;
      host.style.transform = 'translate3d(' + Math.round(x - dragging.baseX) + 'px,' +
        Math.round(y - dragging.baseY) + 'px,0)';
    });
  }

  function endDrag(e) {
    window.removeEventListener('pointermove', onDrag, true);
    window.removeEventListener('pointerup', endDrag, true);
    window.removeEventListener('pointercancel', endDrag, true);
    window.removeEventListener('blur', endDrag, true);
    if (dragging && dragging.raf) { cancelAnimationFrame(dragging.raf); dragging.raf = 0; }
    if (dragging && host) {
      // A pointerup can arrive before the pending frame: clamp the release point here so the
      // committed left/top is where the pointer let go, not the last painted frame.
      if (e && typeof e.clientX === 'number') {
        dragging.pointerX = e.clientX;
        dragging.pointerY = e.clientY;
      }
      var x = Math.max(12, Math.min(Math.max(12, window.innerWidth - dragging.w - 12), dragging.pointerX - dragging.dx));
      var y = Math.max(12, Math.min(Math.max(12, window.innerHeight - dragging.h - 12), dragging.pointerY - dragging.dy));
      dragging.x = x;
      dragging.y = y;
      dragged = { x: x, y: y };
      host.style.transform = '';
      host.style.left = Math.round(x) + 'px';
      host.style.top = Math.round(y) + 'px';
      host.classList.remove('dragging');
    }
    dragging = null;
    // Layout may clamp or re-place the card after the release. Persist the position that is
    // actually rendered, not the raw pointer drop, so the stored position matches the screen.
    place();
    if (host) {
      var finalX = parseFloat(host.style.left);
      var finalY = parseFloat(host.style.top);
      if (isFinite(finalX) && isFinite(finalY)) {
        dragged = { x: finalX, y: finalY };
        writeJSON(POS_KEY, { x: Math.round(finalX), y: Math.round(finalY), collapsed: collapsed });
      }
    }
  }

  /* -------------------------------------------------------------- loop ---- */

  /* Tick cost attribution: eight marks, a 240-entry ring, and no DOM. The report is diagnostic
   * only; the panel does not read it. */
  var TICK_PHASES = ['focus', 'heal', 'status', 'dispatch', 'stall', 'diag', 'heartbeat', 'render'];
  /** @type {number[]} */
  var tickPerfRing = [];
  var tickPerf = {
    calls: 0, totalMs: 0, last: 0, worst: 0, ring: tickPerfRing, pendingPaintMs: 0,
    phases: { focus: 0, heal: 0, status: 0, dispatch: 0, stall: 0, diag: 0, heartbeat: 0, render: 0 }
  };

  /** Close one phase at now, accumulating into the per-tick map. */
  function tickMark(tp, name, from) {
    var t = performance.now();
    var start = from == null ? tp.at : from;
    tp.phases[name] = (tp.phases[name] || 0) + Math.max(0, t - start);
    tp.at = t;
  }

  function recordTick(ms, phases) {
    // Paint runs in rAF after the tick, so its cost is carried into the next sample. The published
    // p50/p95/worst are therefore per-loop-frame budgets, not tick-only numbers that can hide a
    // multi-millisecond paint; phases.render still gets its own attribution.
    var frameMs = ms + tickPerf.pendingPaintMs;
    tickPerf.pendingPaintMs = 0;
    tickPerf.calls++;
    tickPerf.last = frameMs;
    tickPerf.totalMs += frameMs;
    if (frameMs > tickPerf.worst) tickPerf.worst = frameMs;
    tickPerf.ring.push(frameMs);
    if (tickPerf.ring.length > 240) tickPerf.ring.shift();
    for (var i = 0; i < TICK_PHASES.length; i++) {
      var k = TICK_PHASES[i];
      if (phases[k]) tickPerf.phases[k] += phases[k];
    }
  }

  /** Read-only tick attribution for __panel.tickPerf(). */
  var panelDirty = false, panelRaf = 0, pendingStatus = null;
  /** @type {string | null} */
  var lastPanelSig = null;
  var panelPaints = 0, panelSkips = 0;

  /** Queue at most one paint per animation frame. The tick no longer renders inline. */
  function schedulePanelPaint() {
    if (panelRaf) return;
    if (typeof requestAnimationFrame !== 'function') { paintPanel(); return; }
    panelRaf = requestAnimationFrame(function () {
      panelRaf = 0;
      paintPanel();
    });
  }

  function markPanelDirty(status) {
    panelDirty = true;
    if (status) pendingStatus = status;
    schedulePanelPaint();
  }

  /** Paint only when dirty, and only while visible. Timing is real paint time, not queue time. */
  function paintPanel() {
    if (!panelDirty) { panelSkips++; return; }
    if (document.visibilityState !== 'visible') { panelDirty = false; panelSkips++; return; }
    panelDirty = false;
    var s = pendingStatus;
    pendingStatus = null;
    preStatus = s || null;
    var started = performance.now();
    try { render(); } catch (e) {
      // A paint failure is a panel failure, but re-marking here would make rAF retry every frame.
      // Record it and let the next 1 Hz tick's changed banner schedule the retry.
      tickErrors++;
      lastTickError = 'paint: ' + ((e && e.message) || e);
      if (banner.indexOf('panel error') === -1) banner = 'panel error — ' + lastTickError;
    } finally {
      preStatus = null;
      var paintMs = Math.max(0, performance.now() - started);
      tickPerf.phases.render = (tickPerf.phases.render || 0) + paintMs;
      tickPerf.pendingPaintMs += paintMs;
      panelPaints++;
    }
  }

  /** A cheap signature of what the paint actually displays. An unchanged idle tick is skipped. */
  function panelSignature(status) {
    var st = status && status.stats ? status.stats : {};
    return [
      state.phase, state.pauseReason, state.mode, state.fishingMs, state.todayMs, state.catchCount,
      state.durationMs, state.cooldownUntil, state.window.on, state.stopReason, state.retries,
      status && status.running, status && status.stalled, status && status.needsSeat,
      status && status.giftOpen, status && status.resultMissing, status && status.playerBlocked,
      status && status.profileOpen, status && status.typing, status && status.catchCount,
      st.presses, st.errors, st.bubbles, st.dials,
      // The status line rounds these to minutes; a raw millisecond counter would repaint every tick
      // while the visible text never changed.
      status && status.sinceBubbleMs != null ? Math.floor(status.sinceBubbleMs / 60000) : null,
      status && status.sinceDialMs != null ? Math.floor(status.sinceDialMs / 60000) : null,
      status && status.resultMissing ? Math.floor((Date.now() - (status.resultMissingWallAt || state.resultSince || Date.now())) / 1000) : null,
      state.chain, inFocusSession(),
      status && status.gift ? status.gift.stage : null,
      status && status.gift ? status.gift.blocked : null,
      // Diagnostics are displayed too. Include their rendered evidence, not only the summary flags:
      // a blocked gift can keep stage/blocked while its reason, age or dialog changes.
      giftDiagText(status),
      holdEvidenceText(status && (status.resultMissingAttempt || status.lastResultMissing)),
      stallEvidenceText(lastStall),
      lastBlindReload ? [lastBlindReload.outcome, lastBlindReload.why, lastBlindReload.blindMs,
        lastBlindReload.phase, lastBlindReload.pauseReason, lastBlindReload.tickErrors,
        lastBlindReload.at ? Math.floor((Date.now() - lastBlindReload.at) / 60000) : null].join('~') : '',
      (function () {
        try {
          var t = fish() && fish().travelState ? fish().travelState() : null;
          return t ? [t.phase, t.reason, t.elapsedMs != null ? Math.floor(t.elapsedMs / 1000) : null, t.lastAction].join('~') : '';
        } catch (e) { return ''; }
      })(),
            (function () {
        try {
          return window.AutoFishMissions ? missionSignature(window.AutoFishMissions.readQuests(document)) : '';
        } catch (e) { return ''; }
      })(),
      profileName(),
      (function () {
        var log = currentLog();
        var c = log && log.completion;
        return c ? [c.caught, c.total, c.missing.length, c.variants.shiny, c.variants.golden, c.unknown,
          (log && (log.updatedAt || log.since)) || null].join('~') : '';
      })(),
      receiptLatest ? [receiptLatest.startedAt, receiptLatest.endedAt, receiptLatest.catches,
        receiptLatest.attempts, receiptLatest.losses, receiptLatest.pauseMs, receiptLatest.reloadCount,
        receiptLatest.version, receiptStoreError].join('~') : '',
      banner, banner.indexOf('panel error') === 0, focusOn, rareChimePref, window.__panel && window.__panel.resumeAfterReload,
    ].join('|');
  }

  function markPanelDirtyIfChanged(status) {
    var sig = panelSignature(status);
    if (sig === lastPanelSig && !panelDirty) { panelSkips++; return; }
    lastPanelSig = sig;
    markPanelDirty(status);
  }

  function tickPerfReport() {
    var ring = tickPerf.ring.slice().sort(function (a, b) { return a - b; });
    function pct(p) {
      return ring.length ? +ring[Math.min(ring.length - 1, Math.floor(p * ring.length))].toFixed(2) : null;
    }
    /** @type {any} */
    var phases = {};
    for (var i = 0; i < TICK_PHASES.length; i++) {
      var k = TICK_PHASES[i];
      var total = tickPerf.phases[k] || 0;
      phases[k] = {
        totalMs: +total.toFixed(2),
        avgMs: tickPerf.calls ? +(total / tickPerf.calls).toFixed(3) : null,
        share: tickPerf.totalMs ? +(total / tickPerf.totalMs).toFixed(3) : 0
      };
    }
    return {
      calls: tickPerf.calls,
      p50: pct(0.5), p95: pct(0.95),
      worst: +tickPerf.worst.toFixed(2),
      last: +tickPerf.last.toFixed(2),
      paints: panelPaints,
      skips: panelSkips,
      phases: phases
    };
  }

  function tick() {
    lastTickAt = Date.now();
    var started = performance.now();
    /** @type {{ at: number, phases: Record<string, number> }} */
    var tp = { at: started, phases: {} };
    try { tickOnce(tp); } catch (e) { noteTickError('tick', e); }
    recordTick(performance.now() - started, tp.phases);
  }

  /**
   * A panel that stops ticking looks exactly like a healthy run with a frozen session clock: the
   * phase stays `running` and nothing restarts the core. Measured live 2026-11-24: the core had
   * stopped while the panel still read RUNNING. Neither the silent throw nor the zombie state was
   * visible anywhere, so both are now recorded and the banner says so.
   */
  function noteTickError(where, e) {
    tickErrors++;
    lastTickError = where + ': ' + ((e && e.message) || e);
    if (banner.indexOf('panel error') === -1) banner = 'panel error — ' + lastTickError;
    try { markPanelDirty(); } catch (ignored) {}
  }

  /** What the row should carry when the guard gives up: enough to diagnose the night without the tab. */
  function guardDiag() {
    /** @type {any} */
    var doctor = null;
    try { doctor = fish() && fish().doctor ? fish().doctor().verdict : null; } catch (e) {}
    return {
      revives: zombieRevives,
      windowRevives: reviveTimes.length,
      tickErrors: tickErrors,
      lastTickError: lastTickError,
      doctor: doctor,
      tickAgoMs: lastTickAt ? Date.now() - lastTickAt : null
    };
  }

  /** One line, no commas: fishserve writes it as the sessions.csv note column. */
  function guardNote(d) {
    if (!d) return '';
    var bits = ['guard revives=' + d.revives, 'windowRevives=' + d.windowRevives, 'tickErrors=' + d.tickErrors];
    if (d.lastTickError) bits.push('lastError=' + String(d.lastTickError).slice(0, 90));
    if (d.doctor) bits.push('doctor=' + d.doctor);
    if (d.tickAgoMs != null) bits.push('tickAgoMs=' + d.tickAgoMs);
    return bits.join(' ').slice(0, 200);
  }

  /** The inputs the banner and the export share, so a new signal cannot reach only one of them. */
  function blindFacts(status) {
    return {
      phase: state.phase,
      pauseReason: state.pauseReason,
      running: !!(status && status.running),
      stalled: !!(status && status.stalled),
      visible: document.visibilityState === 'visible',
      sinceBubbleMs: status ? status.sinceBubbleMs : null,
      sinceDialMs: status ? status.sinceDialMs : null,
      startedAt: state.startedAt,
      runAgeMs: status ? status.runAgeMs : null,
      pauseMs: state.blindPauseMs || 0,
      now: Date.now()
    };
  }

  /**
   * The guard/blind snapshot for __fish.exportRun(). The banner uses blindWarning(); the export
   * also carries the raw silence below three minutes, because a five-minute sampler can otherwise
   * miss a warning that rose and fell between posts.
   */
  function blindDiag() {
    if (!state) return { phase: null, pauseReason: null, silenceMs: null, warning: false };
    /** @type {FishStatus | null} */
    var status = null;
    try { status = fish() && fish().status ? fish().status() : null; } catch (e) {}
    var facts = blindFacts(status);
    /** @type {any} */
    var out = Object.assign({}, facts, { silenceMs: null, warning: false });
    try {
      if (window.AutoFishSession) {
        if (window.AutoFishSession.blindSilence) out.silenceMs = window.AutoFishSession.blindSilence(facts);
        if (window.AutoFishSession.blindWarning) out.warning = window.AutoFishSession.blindWarning(facts) != null;
      }
    } catch (e) {
      out.error = String((e && e.message) || e);
    }
    return out;
  }

  /** Last Quests reads per scope, so the fold keeps both tabs' last known state. */
  var missionsCache = { daily: null, weekly: null };
  var missionsSig = '';

  /**
   * Read-only Quests display (D1). The source of truth is the game's own DOM, read through
   * AutoFishMissions.readQuests: nothing is clicked, and .cozy-missions-claim is observed,
   * never activated (HARD-1/HARD-2). A closed or reshaped game UI reads as "no quests", never
   * as an error, so a game update cannot break the session loop from here.
   */
  function missionSignature(read) {
    if (!read) return '';
    var list = Array.isArray(read.missions) ? read.missions : [];
    return [read.scope, read.countdown, list.map(function (q) {
      q = q || {};
      return [q.objective, q.progress, q.complete, q.reward].join('~');
    }).join(';')].join('|');
  }

  function renderMissions() {
    var rowsBox = ui.missionsRows;
    if (!rowsBox) return;
    /** @type {any} */
    var read = null;
    try {
      if (window.AutoFishMissions) read = window.AutoFishMissions.readQuests(document);
    } catch (e) { read = null; }
    if (read && (read.scope === 'daily' || read.scope === 'weekly')) missionsCache[read.scope] = read;
    var sig = missionSignature(read);
    if (sig === missionsSig && rowsBox.firstChild) return;
    missionsSig = sig;
    var keepTop = rowsBox.scrollTop;
    var scopes = ['daily', 'weekly'];
    var blocks = [];
    for (var i = 0; i < scopes.length; i++) {
      if (missionsCache[scopes[i]]) blocks.push(missionsBlock(missionsCache[scopes[i]]));
    }
    rowsBox.innerHTML = '';
    if (!blocks.length) {
      rowsBox.append(el('div', 'missions-empty', "open the game's Missions panel (app menu) — quests are read-only"));
      rowsBox.scrollTop = keepTop;
      return;
    }
    for (var j = 0; j < blocks.length; j++) rowsBox.append(blocks[j]);
    rowsBox.scrollTop = keepTop;
  }

  /** One scope block: a countdown head plus its mission rows. */
  function missionsBlock(read) {
    var box = el('div', 'missions-scope');
    box.append(el('div', 'missions-head', (read.scope || '?') + (read.countdown ? ' · resets in ' + read.countdown : '')));
    var list = Array.isArray(read.missions) ? read.missions : [];
    for (var i = 0; i < list.length; i++) {
      var q = list[i] || {};
      var row = el('div', 'missions-row');
      row.append(el('span', 'missions-objective', String(q.objective || '')));
      var claimable = !!(read.claims && read.claims.planned && read.claims.planned.indexOf(i) !== -1);
      row.append(el('span', 'missions-status' + (q.complete ? ' done' : '') + (claimable ? ' claimable' : ''),
        q.complete ? (claimable ? '\u2713 claimable' : '\u2713 Complete') : String(q.progress || '\u2014')));
      row.append(el('span', 'missions-reward', q.reward ? String(q.reward) + 'c' : '\u2014'));
      box.append(row);
    }
    return box;
  }

  /** Read-only Quests read for __fish.exportRun() (D1); null when the Quests panel shows nothing. */
  function exportMissions() {
    if (!window.AutoFishMissions) return null;
    /** @type {any} */
    var read = null;
    try { read = window.AutoFishMissions.readQuests(document); } catch (e) { return null; }
    return read || null;
  }

  /* ------ D2 claim handling (TASK-2026-11-28-missions-claim-d2) ------
   * The one place that ever presses a claim control. Every decision lives here; the core only
   * knows how to press one element (F.pressElement). HARD-1: the pass stands down while a focus
   * session runs or the Cozier upsell overlay is on screen, and it never presses anything
   * outside the Quests panel's own .cozy-missions-claim controls. Off by default (autoClaimPref).
   */
  var CLAIM_CHECK_MS = 60000;

  function renderClaimToggle() {
    if (!ui.claimToggle) return;
    ui.claimToggle.textContent = autoClaimPref ? 'on' : 'off';
    ui.claimToggle.style.color = autoClaimPref ? '#5ad18b' : '#9aa4ae';
    ui.claimToggle.setAttribute('aria-pressed', autoClaimPref ? 'true' : 'false');
  }

  function armClaimPasses() {
    if (claimTimer) return;
    claimTimer = setInterval(function () {
      try { autoClaimPass(); } catch (e) { /* a claim problem must never reach the session */ }
    }, CLAIM_CHECK_MS);
  }

  function disarmClaimPasses() {
    if (!claimTimer) return;
    clearInterval(claimTimer);
    claimTimer = null;
  }

  /** Record a pass result in claimState (capped log) and return it. */
  function finishClaimPass(res) {
    claimState.lastPass = res;
    claimState.log.push(res);
    if (claimState.log.length > 20) claimState.log = claimState.log.slice(-20);
    return res;
  }

  /**
   * One guarded claim pass; records an honest reason and clicks nothing unless every guard
   * holds: pref on, tab visible, no focus-session hold (HARD-1), no Cozier upsell overlay
   * (HARD-1), a fresh non-ambiguous plan, and controls that are still present, inside the
   * Quests panel, rendered and not disabled. One click per objective per page-load.
   */
  function autoClaimPass() {
    var base = { at: new Date().toISOString(), planned: 0, clicked: 0, ok: false, reason: '' };
    if (!autoClaimPref) { base.reason = 'auto-claim off'; return finishClaimPass(base); }
    if (document.visibilityState !== 'visible') { base.reason = 'tab hidden'; return finishClaimPass(base); }
    if (focusOn) { base.reason = 'focus session active - HARD-1 stand-down'; return finishClaimPass(base); }
    if (upsellRoot()) { base.reason = 'Cozier upsell overlay on screen - HARD-1 stand-down'; return finishClaimPass(base); }
    /** @type {any} */
    var read = null;
    try { if (window.AutoFishMissions) read = window.AutoFishMissions.readQuests(document); } catch (e) { read = null; }
    if (!read || !read.claims || !read.claims.count) {
      base.reason = read && read.claims ? read.claims.reason : 'no quests read';
      return finishClaimPass(base);
    }
    if (read.claims.ambiguous) { base.reason = 'ambiguous: ' + read.claims.reason; return finishClaimPass(base); }
    var btns = document.querySelectorAll('.cozy-missions-claim');
    if (!btns.length || btns.length !== read.claims.count) { base.reason = 'claim controls changed since read'; return finishClaimPass(base); }
    var press = fish().pressElement;
    if (typeof press !== 'function') { base.reason = 'core lacks pressElement'; return finishClaimPass(base); }
    base.planned = read.claims.planned.length;
    for (var i = 0; i < read.claims.planned.length; i++) {
      var q = read.missions[read.claims.planned[i]];
      var btn = /** @type {HTMLElement | null} */ (btns[i] || null);
      if (!q || !q.objective || claimDone[q.objective] || !btn) continue;
      if (!btn.closest('.cozy-missions-panel')) continue;
      if (btn.getClientRects && !btn.getClientRects().length) continue;
      var bbtn = /** @type {any} */ (btn);
      if (bbtn.disabled) continue;
      claimDone[q.objective] = true;
      if (press.call(fish(), btn)) base.clicked++;
    }
    base.ok = true;
    base.reason = base.clicked ? 'claimed ' + base.clicked + ' mission(s)' : 'nothing eligible this pass';
    return finishClaimPass(base);
  }

  /** D2 claim state for __fish.exportRun(); additive and null-safe. */
  function exportClaimState() {
    return { pref: !!autoClaimPref, lastPass: claimState.lastPass, log: claimState.log.slice(-20) };
  }

  /** What exportRun() adds when the panel is mounted; null fields when it is not. */
  function exportDiag() {
    // The gift evidence is read from the live status at export time, so the copy reflects the
    // hold as it stands, not the last painted tick.
    /** @type {any} */
    var gift = null;
    try {
      var f = fish();
      var st = f && typeof f.status === 'function' ? f.status() : null;
      gift = giftExportDiag(st && st.gift);
    } catch (e) { gift = null; }
    /** @type {any} */
    var travel = null;
    try { travel = fish() && fish().travelState ? fish().travelState() : null; } catch (e) { travel = null; }
    return { guard: guardDiag(), blind: blindDiag(), stall: lastStall, gift: gift, travel: travel, blindReload: lastBlindReload };
  }

  /**
   * Health-state paints are deliberately outside the tick loop: a five-second read can notice a
   * category transition without turning a dirty/rAF panel back into a 1 Hz ticker. The counters and
   * the comparison are read-only.
   */
  var detectorPaintKey = '';
  var detectorPaintAt = 0;
  function refreshDetectorHealth() {
    if (!state || (state.phase !== 'running' && state.phase !== 'paused')) return;
    var now = Date.now();
    if (now - detectorPaintAt < 5000) return;
    detectorPaintAt = now;
    var h = detectorHealthNow();
    var ch = (h && h.channels) || {};
    var key = h ? [h.state,
      ch.prompt && ch.prompt.state, ch.dial && ch.dial.state, ch.card && ch.card.state,
      ch.readback && ch.readback.state, h.calibration && h.calibration.status].join('|') : '';
    if (key !== detectorPaintKey) {
      detectorPaintKey = key;
      try { markPanelDirty(); } catch (e) {}
    }
  }

  /**
   * Runs on a timer that is not the tick loop. Two facts are enough: the phase says running while
   * the core reports stopped (revive it), or no tick has been entered for a full guard interval
   * (record it). The predicate lives in session.js so the zombie case has a unit test.
   */
  function health() {
    try {
      if (!state) return;
      var now = Date.now();
      /** @type {FishStatus | null} */
      var status = null;
      try { status = fish() && fish().status ? fish().status() : null; } catch (e) {}
      // Read the detector before re-entering tick(). A throwing tick must not be able to starve
      // the blind repair; this is the whole reason the repair lives on the guard timer. A dial
      // found too large for the fixed band is repaired in place, never by a reload.
      try {
        if (typeof maybeRecalibrateDial === 'function' && maybeRecalibrateDial(status, now)) return;
      } catch (e) {}
      if (maybeAutoReloadBlind(status, now)) return;
      // Keep the health read non-essential: an older/console-only extraction or a throwing health
      // projection must not stop the blind repair or the silent-tick re-entry below.
      try { refreshDetectorHealth(); } catch (e) {}
      // A hidden tab throttles intervals, so silence there is the browser, not a broken panel.
      var silent = state.phase === 'running' && lastTickAt &&
        now - lastTickAt > TICK_GUARD_MS &&
        document.visibilityState === 'visible';
      if (silent) {
        noteTickError('watchdog', new Error('no tick for ' + (now - lastTickAt) + ' ms'));
        tick();                       // re-enter it: reporting a dead loop is not enough
      }
      if (!window.AutoFishSession) return;
      if (window.AutoFishSession.coreGuard(state, status) === 'revive') {
        // A core that keeps dying is not a liveness problem any more: after three restarts in ten
        // minutes the game is the problem, and an honest stop beats restarting for hours.
        var gate = window.AutoFishSession.reviveGate(reviveTimes, Date.now());
        reviveTimes = gate.times;
        if (!gate.allow) {
          banner = 'the fishing core kept stopping — session stopped';
          dispatch({ type: 'stop', at: Date.now(), reason: 'core-crash', diag: guardDiag() });
          return;
        }
        banner = 'the fishing core had stopped — restarted';
        RUNNERS.startCore({ maxMinutes: state.mode === 'flow' ? 0 : Math.ceil(state.durationMs / 60000) + 2 });
        zombieRevives++;
        try { markPanelDirty(); } catch (e) {}
      }
      // The panel-error arm is last: it sees the tick error count after the silent re-entry above.
      maybeAutoReloadPanelError(status, Date.now());
    } catch (e) { /* a watchdog that can throw is not a watchdog */ }
  }

  /** @type {FishStatus | null} */
  var preStatus = null;
  /** Reuse a status snapshot read by tickOnce() so the paint skips a duplicate poll. */
  function renderWithStatus(s) {
    markPanelDirtyIfChanged(s || null);
  }

  /** @param {{ at: number, phases: Record<string, number> }} tp */
  function tickOnce(tp) {
    // The reload repair's walk home. It runs before the status read so the same tick sees the new
    // phase; the core ignores input while it is active (loopIo.traveling).
    try {
      var f0 = fish();
      var travelBefore = f0 && f0.travelState ? f0.travelState() : null;
      if (f0 && f0.travelStep) f0.travelStep();
      var travelAfter = f0 && f0.travelState ? f0.travelState() : null;
      if (travelAfter && travelBefore && travelAfter.phase !== travelBefore.phase) {
        var travelWhere = travelAfter.label || 'seat';
        if (travelAfter.phase === 'done') showTempBanner('back at the ' + travelWhere + ' · fishing', 'success', 8000);
        else if (travelAfter.phase === 'failed') banner = 'return to the ' + travelWhere + ' failed — ' + (travelAfter.reason || 'unknown') + '; sit manually';
      }
    } catch (e) { noteTickError('travel', e); }
    tickMark(tp, 'travel');
    // A focus session ending releases a hold it started; a manual toggle is never touched here.
    try { focusTick(); } catch (e) { noteTickError('focus', e); }
    tickMark(tp, 'focus');
    // Outside render(): a dead or failing overnight capture is retried from the heartbeat, so a
    // repaint (a toggle, a dispatch) can never start a sampler load or a POST of its own.
    try { healCapture(); } catch (e) { noteTickError('capture', e); }
    tickMark(tp, 'heal');
    // A run that crosses midnight starts the new day at zero, the same way a reload does.
    var dayNow = dayKey();
    if (budgetDay && dayNow !== budgetDay) {
      budgetDay = dayNow;
      baseTodayMs = 0;
      state.todayMs = 0;
    }
    var statusAt = performance.now();
    /** @type {FishStatus | null} */
    var status = null;
    try { status = fish() && fish().status ? fish().status() : null; } catch (e) {}
    tickMark(tp, 'status', statusAt);

    if (state.phase === 'idle' || state.phase === 'cooldown') {
      // keep wall clocks honest and let a cooldown end on its own
      if (state.phase === 'cooldown' && state.cooldownUntil && Date.now() >= state.cooldownUntil) {
        var cdDispatchAt = performance.now();
        dispatch({ type: 'tick', at: Date.now(), visible: document.visibilityState === 'visible', catches: 0, errors: 0, todayMs: baseTodayMs, seat: false, gift: false, focus: focusOn });
        tickMark(tp, 'dispatch', cdDispatchAt);
        banner = '';
      } else {
        renderWithStatus(status);
      }
      return;
    }

    var dispatchAt = performance.now();
    dispatch({
      type: 'tick',
      at: Date.now(),
      visible: document.visibilityState === 'visible',
      catches: status ? status.catchCount || 0 : 0,
      errors: status && status.stats ? status.stats.errors || 0 : 0,
      todayMs: baseTodayMs,
      // the seat fact drives the reducer: unseated pauses the clock, a prompt resumes it
      seat: !!(status && status.needsSeat),
      // a gift box is never a cast prompt and never a seat problem; it holds the clock and the
      // core alive so the core can clear it, and releases both when the box is gone
      gift: !!(status && status.giftOpen),
      giftStuck: !!(status && status.giftEscaped),
      // the game can hold itself in waiting-for-result; the reducer owns this distinct pause
      resultMissing: !!(status && status.resultMissing),
      // a stalled core - or one that has stopped altogether - is not fishing time
      stalled: !!(status && (!status.running || status.stalled)),
      // cast-stall vs no-bite split + nearby-player guard: the reducer pauses with a named
      // reason instead of burning the session as a generic no-catch
      sinceBubbleMs: status && typeof status.sinceBubbleMs === 'number' ? status.sinceBubbleMs : null,
      sinceDialMs: status && typeof status.sinceDialMs === 'number' ? status.sinceDialMs : null,
      playerBlocked: !!(status && status.playerBlocked),
      profileOpen: !!(status && status.profileOpen),
      // the focus hold: a Start pressed during a session must not fish, and a session ending
      // is what resumes. The reducer owns the clock; this fact only reports the hold's state.
      focus: focusOn
    });
    tickMark(tp, 'dispatch', dispatchAt);

    // The first tick of a cast-stall incident is the only one whose facts describe the stall itself
    // (why it paused), so record it before the retry loop can rewrite them.
    recordStall(status);
    tickMark(tp, 'stall');

    // 20 s running with zero prompts found means the detector is blind; grab one frame so the
    // shape of the real bubble can be measured rather than guessed. Once per session.
    if (!diagSent && state.phase === 'running' && status && status.stats && !status.stats.bubbles) {
      if (!diagAt) diagAt = Date.now();
      if (Date.now() - diagAt > 20000) { diagSent = true; captureDiag('no-prompt-after-20s'); }
    }
    tickMark(tp, 'diag');

    if (Date.now() - heartbeatAt > 30000) { heartbeatAt = Date.now(); writeHeartbeat(); }
    if (Date.now() - budgetAt > 10000) { budgetAt = Date.now(); syncBudget(); }
    tickMark(tp, 'heartbeat');
    if (banner && state.phase === 'running' && banner.indexOf('offline') === -1) { /* keep guard text visible */ }

    maybeAutoReloadResultMissing(status);
    renderWithStatus(status);
  }

  /* ------------------------------------------------------------- mount ---- */

  async function mount() {
    try {
      await mountInner();
    } catch (e) {
      // Never fail silently: a half-built panel is worse than none, and the game keeps running.
      window.__panel = window.__panel || {};
      window.__panel.mountError = String((e && e.stack) || e);
      console.error('AutoFish: panel failed to mount —', e);
      try { if (host && host.parentNode) host.parentNode.removeChild(host); } catch (ignored) {}
    }
  }

  async function mountInner() {
    try { await deps(); } catch (e) {
      alert('AutoFish: start fishserve first (node fishserve.js), then click the bookmarklet again.');
      throw e;
    }

    var S = /** @type {AutoFishSessionApi} */ (window.AutoFishSession);
    var prefs = loadPrefs();
    // A successful repair navigates away before its in-memory record can be seen. Recover the last
    // decision from storage so Diagnostics can still explain the reload that just happened.
    restoreBlindReload();
    // Resolved here, before loadToday(): captureServer() reads this, and the day's read-back would
    // otherwise see no address on an inlined install and stay silent on the very first mount.
    captureBase = BASE || prefs.overnightBase || '';
    // The ledger key is per profile, and the choice has to survive a reload with the history it names.
    if (prefs.profile && fish() && fish().logProfile) fish().logProfile(prefs.profile);
    var budget = loadBudget();
    var win = prefs.window || S.DEFAULTS.window;
    var flow = prefs.mode === 'flow';
    state = S.createState({
      mode: flow ? 'flow' : 'timed',
      window: { on: !!win.on, start: win.start, stop: win.stop },
      durationMs: prefs.durationMs || S.DEFAULTS.durationMs,
      cooldownMs: prefs.cooldownMs || S.DEFAULTS.cooldownMs,
      dailyCapMs: prefs.dailyCapMs || S.DEFAULTS.dailyCapMs,
      hiddenStopMs: typeof prefs.hiddenStopMs === 'number' ? prefs.hiddenStopMs : S.DEFAULTS.hiddenStopMs,
      chain: !!prefs.chain,
      todayMs: budget.ms,
      cooldownUntil: flow ? null : budget.cooldownUntil,
      phase: (!flow && budget.cooldownUntil) ? 'cooldown' : 'idle'
    });
    baseTodayMs = budget.ms;
    budgetDay = budget.day;
    window.__panel = window.__panel || {};
    window.__panel.resumeAfterReload = !!prefs.resumeAfterReload;
    window.__panel.autoRecover = prefs.autoRecover !== false;
    returnSpotPref = prefs.returnSpot;   // loadPrefs already validated it ('' is Off)

    await loadToday();
    state.todayMs = baseTodayMs;
    syncBudget();

    // A core already running from a previous session is not ours to guess about.
    /** @type {FishStatus | null} */
    var before = null;
    try { before = fish().status ? fish().status() : null; } catch (e) {}
    if (before && before.running) { try { fish().stop(); } catch (e) {} banner = 'stopped a session that was already running'; }

    loadReceipts(profileName());
    build();
    if (prefs.hideUpsell) setUpsellHidden(true); // cosmetic: see setUpsellHidden()
    // The setting is adopted; the hold is not. Engaging it here paused a page that has no focus
    // session and armed the prompt mask, and nothing could lift it: focusTick only auto-releases a
    // hold it saw a session drive (`focusSawSession`), which a page-load hold never is. Measured
    // live 2026-11-17 (3.9.43): title `lofi.town`, running:true, paused:true, one rect masked and
    // zero dial presses until the toggle was clicked. focusTick() engages the hold when a session
    // actually exists, which is what "pause in focus sessions" means.
    focusPref = !!prefs.focusMode;
    rareChimePref = !!prefs.rareChime;
    rareChimeTiers = Object.assign({}, prefs.rareChimeTiers || {});
    rareChimeTiersStored = !!prefs.rareChimeTiersStored;
    CHIME_TIER_KEYS.forEach(function (kind) { rareChimeTiers[kind] = !!rareChimeTiers[kind]; });
    syncChimeTierButtons();
    chimeVolumePref = prefs.chimeVolume;
    syncChimeControls();
    autoClaimPref = !!prefs.autoClaim;
    if (autoClaimPref) armClaimPasses();
    renderClaimToggle();
    overnightPref = !!(prefs.localCapture || prefs.overnight || prefs.postCatches);
    syncCaptureUrl();
    captureClearBackoff();
    // The night a reload used to end: with the setting on, mount loads the sampler again. It posts
    // once immediately, so the capture line proves the path before the tab is left alone. After
    // that tick() heals it - a dead sampler or a failing post is retried on a backoff.
    if (overnightPref) armOvernight();
    mountAdoption();
    var interruptedNotice = checkInterrupted();
    if (interruptedNotice && interruptedNotice !== 'session resumed after the reload') {
      banner = interruptedNotice;
    }
    refreshTrophyCounts();
    if (!BASE) setTimeout(function () { checkForUpdate(false); }, 1500);

    tickTimer = setInterval(tick, TICK_MS);
    guardTimer = setInterval(health, TICK_GUARD_MS);
    placeTimer = setInterval(place, 250);
    window.addEventListener('resize', place);
    window.addEventListener('blur', onPanelBlur);
    window.addEventListener('focus', onPanelFocus);
    hiddenAt = document.visibilityState === 'hidden' ? Date.now() : null;
    document.addEventListener('visibilitychange', onVisible);

    window.__panel.mounted = true;
    window.__panel.rareChime = rareChimePref;
    window.__panel.rareChimeTiers = Object.assign({}, rareChimeTiers);
    window.__panel.auditionChime = auditionChime;
    window.__panel.state = function () { return state; };
        window.__panel.lastStall = lastStall;
    window.__panel.lastBlindReload = function () { return lastBlindReload; };
    window.__panel.receipts = function () { return receiptRows.slice(); };
    window.__panel.lastReceipt = function () { return receiptLatest; };
    window.__panel.species = function () { return (currentLog() || {}).completion || null; };
    window.__panel.copyReceipt = copyReceipt;
    window.__panel.downloadReceipt = downloadReceipt;
    window.__panel.lastTravel = function () { try { return fish().travelState ? fish().travelState() : null; } catch (e) { return null; } };
    window.__panel.dispatch = dispatch;
    window.__panel.unmount = unmount;
    window.__panel.captureDiag = captureDiag;
    window.__panel.focus = inFocusSession;
    window.__panel.focusMode = focusOn;
    window.__panel.setFocusMode = setFocusMode;
    window.__panel.armOvernight = armOvernight;
    window.__panel.openTrophies = openTrophyPop;
    window.__panel.checkUpdate = checkForUpdate;
    window.__panel.tickPerf = tickPerfReport;
    window.__panel.previewChime = function (kind) { playCatchChime(String(kind || 'legendary'), true); };
    if (fish()) {
      fish().exportDiag = exportDiag;
      fish().exportMissions = exportMissions;
      fish().exportClaimState = exportClaimState;
      fish().onCatchCue = function (row) {
        var kind = chimeKindFor(row);
        if (kind) playCatchChime(kind);
      };
      fish().onCatch = function (row) {
        // The core cues the chime as soon as the catch is parsed; this fallback covers an older
        // core that only calls onCatch after its trophy settle wait.
        if (!row || !row.catchCued) {
          var kind = chimeKindFor(row);
          if (kind) playCatchChime(kind);
        }
        updateReceiptBest(row);
      };
      fish().onTrophy = function (row, blob, reason, meta) {
        saveTrophyCard(row, blob, reason, meta);
      };
    }
    window.__panel.guard = function () {
      return { lastTickAt: lastTickAt, tickErrors: tickErrors, lastTickError: lastTickError, zombieRevives: zombieRevives, lastBlindReload: lastBlindReload };
    };
    tick();
    if (interruptedNotice === 'session resumed after the reload') {
      showTempBanner(interruptedNotice, 'success', 8000);
    }
  }

  function onVisible() {
    if (document.visibilityState === 'visible') {
      var hiddenMs = hiddenAt != null ? Math.max(0, Date.now() - hiddenAt) : 0;
      hiddenAt = null;
      // A throttled background tab can miss every hidden tick. This visibility event still knows the
      // wall time; the reducer decides whether a deliberate hold already covers it.
      if (hiddenMs && state) {
        try { dispatch({ type: 'hidden-return', at: Date.now(), hiddenMs: hiddenMs }); }
        catch (e) { noteTickError('hidden-return', e); }
      }
      if (state && (state.phase === 'running' || state.phase === 'waiting')) acquireWakeLock();
      markPanelDirty();
    } else {
      hiddenAt = Date.now();
      if (state) {
        try { dispatch({ type: 'hidden-start', at: Date.now() }); }
        catch (e) { noteTickError('hidden-start', e); }
      }
    }
  }

  function mountAdoption() {
    // The page can drop our host on navigation inside the SPA; put it back.
    if (/** @type {any} */ (mount).timer) clearInterval(/** @type {any} */ (mount).timer);
    /** @type {any} */ (mount).timer = setInterval(function () {
      if (!host || !document.documentElement.contains(host)) {
        try { if (host) document.documentElement.appendChild(host); } catch (e) {}
      }
    }, 2000);
  }

  function unmount() {
    closeTrophyPop();
    if (trophyLbHintTimer) { clearTimeout(trophyLbHintTimer); trophyLbHintTimer = null; }
    if (trophyLbCloseTimer) { clearTimeout(trophyLbCloseTimer); trophyLbCloseTimer = null; }
    if (cardViewTimer) { clearTimeout(cardViewTimer); cardViewTimer = null; }
    cardViewAnim = null;
    clearPromptMask();
    if (bannerTimer) { clearTimeout(bannerTimer); bannerTimer = null; }
    if (tickTimer) clearInterval(tickTimer);
    if (guardTimer) clearInterval(guardTimer);
    if (placeTimer) clearInterval(placeTimer);
    if (/** @type {any} */ (mount).timer) clearInterval(/** @type {any} */ (mount).timer);

    window.removeEventListener('resize', place);
    window.removeEventListener('blur', onPanelBlur);
    window.removeEventListener('focus', onPanelFocus);
    document.removeEventListener('visibilitychange', onVisible);
    hiddenAt = null;
    releaseWakeLock();
    if (host && host.parentNode) host.parentNode.removeChild(host);
    if (window.__panel) window.__panel.mounted = false;
  }

  mount();
})();


(function () {
  'use strict';
  var KEY = 'autofish:on';
  function remembered() {
    try { return localStorage.getItem(KEY) === 'on'; } catch (e) { return false; }
  }
  function remember(on) {
    try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch (e) {}
  }
  function panelUp() { return !!(window.__panel && window.__panel.mounted); }

  var el = null;
  function paint() {
    if (!el) return;
    if (panelUp()) { try { el.remove(); } catch (e) {} el = null; return; }
    // A chip that goes blank because one status() read threw is worse than a stale label.
    try {
      var Api = window.__fish;
      if (!Api) { el.textContent = '🐟 AutoFish · waiting for the game'; return; }
      var st = Api.status();
      var acc = st.accuracy || {};
      var label = st.running ? 'on' : 'off';
      el.textContent = '🐟 AutoFish · ' + label + ' · ' + (acc.caught || 0) + ' caught';
      el.style.background = st.running ? '#b9f6c9' : '#f1e6c9';
    } catch (e) {
      el.textContent = '🐟 AutoFish · ready';
    }
  }

  function makeChip() {
    var node = document.createElement('div');
    node.id = 'autofish-chip';
    node.style.cssText = [
      'position:fixed', 'left:14px', 'bottom:54px', 'z-index:2147483647',
      'font:600 12px/1.25 ui-sans-serif,system-ui,-apple-system,sans-serif',
      'color:#0f2f1c', 'background:#f1e6c9', 'border:1px solid rgba(15,47,28,.25)',
      'border-radius:999px', 'padding:7px 12px', 'cursor:pointer',
      '-webkit-user-select:none', 'user-select:none', 'box-shadow:0 2px 10px rgba(0,0,0,.25)',
      'white-space:nowrap'
    ].join(';');
    node.title = 'AutoFish: click to start or stop';
    (document.body || document.documentElement).appendChild(node);
    return node;
  }

  function toggle() {
    var Api = window.__fish;
    if (!Api) return;
    if (Api.running) { Api.stop(); remember(false); }
    else { Api.start(); remember(true); }
    paint();
  }

  function showChip() {
    if (el || panelUp()) return;
    el = makeChip();
    el.addEventListener('click', toggle);
    setInterval(paint, 1000);
    if (remembered()) { try { window.__fish.start(); } catch (e) {} }
    paint();
  }

  // The panel's mount is async (it reads prefs and today's minutes), so give it a moment before
  // deciding it failed. These timers are the only thing the chip waits on.
  [800, 2000, 4000].forEach(function (ms) {
    setTimeout(function () { if (!panelUp()) showChip(); }, ms);
  });
})();

})();
