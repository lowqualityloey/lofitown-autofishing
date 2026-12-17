// @ts-check
/* src/detector-health.js — pure phase-aware detector health and dial-palette analysis.
 *
 * Observation only: this module never changes a threshold, a scan interval or a recovery gate,
 * never reads storage and never calls the network. The core owns the counters; the panel owns the
 * phase/opportunity facts it passes in. UMD: browser global AutoFishDetectorHealth. The frozen
 * threshold owner lives at this module's top level so the core in the same script/closure
 * shares the same object without needing a second browser global.
 */
/** The one frozen threshold owner shared by the health API and the core's calibration fallback. */
const detectorHealthThresholds = Object.freeze({
  blindMs: 45000,
  blindRepairMs: 180000,
  driftRgb: 24,
  minSamples: 12,
  minChannelShare: 0.04,
});
/**
 * @param {any} root
 * @param {() => Record<string, any>} factory
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.AutoFishDetectorHealth = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const BLIND_MS = detectorHealthThresholds.blindMs;
  const BLIND_REPAIR_MS = detectorHealthThresholds.blindRepairMs;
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
  const DRIFT_RGB = detectorHealthThresholds.driftRgb;
  const MIN_SAMPLES = detectorHealthThresholds.minSamples;
  const MIN_CHANNEL_SHARE = detectorHealthThresholds.minChannelShare;
  const THRESHOLDS = detectorHealthThresholds;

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
      thresholds: Object.assign({}, THRESHOLDS),
    };
  }

  // Shared by health() and inputKey() so the cache key and the report cannot disagree on a
  // finding boundary. These are diagnostic thresholds local to this module.
  const BAD_COUNT = 3;
  const BAD_SHARE = 0.5;
  const DIAL_SAMPLE_MIN = 6;
  const DIAL_FAILURE_MS = 30000;
  const CARD_PARSE_STREAK = 2;

  /** @param {any} prompt */
  function promptGlyphBad(prompt) {
    const confirmed = finite(prompt && prompt.confirmed) || 0;
    const refused = finite(prompt && prompt.glyphRefused) || 0;
    return refused >= BAD_COUNT && refused / Math.max(confirmed + refused, 1) >= BAD_SHARE;
  }
  /** @param {any} prompt */
  function promptTagBad(prompt) {
    const confirmed = finite(prompt && prompt.confirmed) || 0;
    const blocked = finite(prompt && prompt.tagBlocked) || 0;
    return blocked >= BAD_COUNT && blocked / Math.max(confirmed + blocked, 1) >= BAD_SHARE;
  }
  /** @param {any} dial */
  function dialInvalidBad(dial) {
    const invalid = finite(dial && dial.invalid) || 0;
    const samples = finite(dial && dial.samples) || 0;
    return invalid >= BAD_COUNT && samples >= DIAL_SAMPLE_MIN && invalid / samples >= BAD_SHARE;
  }
  /** @param {any} dial @param {any} at */
  function dialAnywhereBad(dial, at) {
    const fails = finite(dial && dial.anywhereFails) || 0;
    const tries = Math.max(finite(dial && dial.anywhereTries) || 0, fails);
    const lastFailAt = finite(dial && dial.lastFailAt);
    const lastDialAt = finite(dial && dial.lastAt);
    const failAge = lastFailAt != null && finite(at) != null ? Math.max(0, at - lastFailAt) : null;
    const currentFailure = lastFailAt != null && failAge != null && failAge <= DIAL_FAILURE_MS &&
      (lastDialAt == null || lastDialAt < lastFailAt);
    return fails >= BAD_COUNT && fails / tries >= BAD_SHARE && currentFailure;
  }
  /** @param {any} card */
  function cardParseBad(card) {
    return (finite(card && card.parseFailStreak) || 0) >= CARD_PARSE_STREAK;
  }
  /** @param {any} f */
  function readbackFlags(f) {
    const readback = f.readback && typeof f.readback === 'object' ? f.readback : {};
    const ui = readback.ui && typeof readback.ui === 'object' ? readback.ui : {};
    const snap = readback.snapshot && typeof readback.snapshot === 'object' ? readback.snapshot : {};
    const known = !!(f.readback && typeof f.readback === 'object');
    const permanent = !!(ui.permanent || snap.permanent);
    const fallback = !!(ui.path === 'canvas2d' || snap.path === 'canvas2d');
    const unavailable = known &&
      (!ui.path || ui.path === 'none') &&
      (!snap.path || snap.path === 'none');
    return { ui: ui, snap: snap, known: known, permanent: permanent, fallback: fallback, unavailable: unavailable };
  }
  /** @param {any} f */
  function healthLifecycle(f) {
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
    const active = !f.stalled && (f.visible !== false || !!f.pipActive) && (coreRunning || retryPause);
    /** @type {string | null} */
    let hold = null;
    if (f.hidden && !f.pipActive) hold = 'hidden';
    else if (f.stalled) hold = 'stalled';
    else if (f.needsSeat) hold = 'seat';
    else if (f.giftBlocked) hold = 'gift-blocked';
    else if (f.giftOpen) hold = 'gift';
    else if (f.typing) hold = 'typing';
    else if (f.profileOpen) hold = 'profile-open';
    else if (f.traveling) hold = 'traveling';
    else if (!active) hold = phase === 'paused' ? (f.pauseReason || 'paused')
      : (f.paused ? (f.pauseReason || 'paused') : 'idle');
    return {
      sincePrompt: sincePrompt, sinceDial: sinceDial, runAge: runAge, pauseMs: pauseMs,
      silenceMs: silenceMs, promptAge: promptAge, dialAge: dialAge, phase: phase, active: active, hold: hold,
    };
  }

  /**
   * Cheap raw-input key for the panel's detector-health cache. It uses the same lifecycle and
   * finding predicates as health(), plus the doctor's verdict/severity/action, and includes only
   * values that can change the displayed line/title or report state. No report object, finding
   * list, channel object or formatted string is built.
   * @param {any} facts
   */
  function inputKey(facts) {
    const f = facts && typeof facts === 'object' ? facts : {};
    const prompt = f.prompt && typeof f.prompt === 'object' ? f.prompt : {};
    const dial = f.dial && typeof f.dial === 'object' ? f.dial : {};
    const card = f.card && typeof f.card === 'object' ? f.card : {};
    const doctor = f.doctor && typeof f.doctor === 'object' ? f.doctor : {};
    const calibration = f.calibration && typeof f.calibration === 'object' ? f.calibration : null;
    const lc = healthLifecycle(f);
    const rb = readbackFlags(f);
    const hold = lc.hold;
    const promptBad = !!hold ? false : (promptGlyphBad(prompt) || promptTagBad(prompt));
    const dialInvalid = !hold && dialInvalidBad(dial);
    const dialAnywhere = !hold && dialAnywhereBad(dial, f.at);
    const cardParse = !hold && cardParseBad(card);
    const promptRecent = lc.promptAge != null && lc.promptAge <= BLIND_MS;
    const dialRecent = lc.dialAge != null && lc.dialAge <= BLIND_MS;
    const noSignals = lc.sincePrompt == null && lc.sinceDial == null;
    const parts = [
      'phase=' + (lc.phase == null ? '' : lc.phase), 'pr=' + (f.pauseReason == null ? '' : String(f.pauseReason)),
      'hold=' + (hold == null ? '' : hold), 'active=' + (lc.active ? 1 : 0),
      'flags=' + [
        !!f.running, !!f.paused, f.visible !== false, !!f.stalled, !!f.hidden, !!f.pipActive, !!f.pipSlow, !!f.needsSeat,
        !!f.giftOpen, !!f.giftBlocked, !!f.typing, !!f.profileOpen, !!f.traveling,
        !!f.resultMissing, !!card.pending,
      ].join(','),
      'ages=' + [
        lc.runAge == null ? 'n' : Math.floor(lc.runAge / 1000),
        lc.sincePrompt == null ? 'n' : Math.floor(lc.sincePrompt / 1000),
        lc.sinceDial == null ? 'n' : Math.floor(lc.sinceDial / 1000),
        lc.silenceMs == null ? 'n' : Math.round(lc.silenceMs / 1000),
      ].join(','),
      'bounds=' + [
        promptRecent, dialRecent, noSignals,
        lc.runAge != null && lc.runAge >= BLIND_MS,
        lc.runAge != null && lc.runAge < WARMUP_MS,
        lc.silenceMs != null && lc.silenceMs > BLIND_MS,
        lc.silenceMs != null && lc.silenceMs >= BLIND_REPAIR_MS,
        lc.dialAge != null && lc.promptAge != null && lc.dialAge > lc.promptAge,
      ].join(','),
      'view=' + (finite(f.viewScale) == null ? '' : String(finite(f.viewScale))),
      'cal=' + (calibration ? String(calibration.status || '') + ':' + String(calibration.advice || '') : ''),
      'rb=' + [rb.ui.path || '', !!rb.ui.permanent, rb.snap.path || '', !!rb.snap.permanent, rb.known].join(','),
      'find=' + [
        rb.permanent, !rb.permanent && rb.unavailable, !rb.permanent && !rb.unavailable && rb.fallback,
        !!f.resultMissing, !hold && promptRecent, !hold && dialRecent,
        promptBad && promptGlyphBad(prompt), promptBad && promptTagBad(prompt),
        dialInvalid, dialAnywhere, cardParse,
        dialInvalid ? String(dial.lastInvalid || '') : '',
        calibration && calibration.status === 'drift', calibration && calibration.status === 'weak',
      ].join(','),
      'dialR=' + (finite(dial.lastR) == null ? '' : String(finite(dial.lastR))),
      'doc=' + [String(doctor.verdict || ''), String(doctor.severity || ''), String(doctor.action || '')].join('|'),
    ];
    return parts.join(';');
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
    const lc = healthLifecycle(f);
    const sincePrompt = lc.sincePrompt;
    const sinceDial = lc.sinceDial;
    const runAge = lc.runAge;
    const silenceMs = lc.silenceMs;
    const promptAge = lc.promptAge;
    const dialAge = lc.dialAge;
    const active = lc.active;
    const hold = lc.hold;

    const findings = [];
    /** @param {string} channel @param {'low'|'medium'|'high'} severity @param {string} code @param {string} action @param {any} evidence */
    function finding(channel, severity, code, action, evidence) {
      findings.push({ channel: channel, severity: severity, code: code, action: action, evidence: evidence });
    }

    const rbFlags = readbackFlags(f);
    const readbackPermanent = rbFlags.permanent;
    // A recovered transient failure is history, not a current finding. Only the path actually
    // serving the read now (or a permanent failure) is degraded; the fail counts stay in JSON.
    const readbackFallback = rbFlags.fallback;
    const readbackUnavailable = rbFlags.unavailable;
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
    if (f.hidden && f.pipActive && f.pipSlow) {
      finding('pip', 'medium', 'pip-slow', 'PiP is below 15 fps: switch back to the tab or close PiP',
        { pipSlow: true });
    }

    if (hold) {
      // A deliberate hold is not detector blindness. Keep real readback/result evidence above, but
      // do not turn a paused or blocked phase into a prompt/dial/card failure.
    } else {
      // Recovered branches must become healthy again: compare each failure with its own sample
      // denominator, or use the card's current streak, instead of treating an old count as today's.
      const confirmed = finite(prompt.confirmed) || 0;
      const glyphRefused = finite(prompt.glyphRefused) || 0;
      if (promptGlyphBad(prompt)) {
        finding('prompt', 'medium', 'prompt-glyph-refused', 'check the prompt glyph/theme; the prompt was seen but refused',
          { refused: glyphRefused, confirmed: confirmed, lastPath: prompt.lastPath || null });
      }
      const tagBlocked = finite(prompt.tagBlocked) || 0;
      if (promptTagBad(prompt)) {
        finding('prompt', 'medium', 'prompt-tag-blocked', 'check the prompt tag/theme; the prompt was seen but blocked',
          { blocked: tagBlocked, confirmed: confirmed, lastPath: prompt.lastPath || null });
      }
      const dialInvalid = finite(dial.invalid) || 0;
      if (dialInvalidBad(dial)) {
        finding('dial', 'medium', 'dial-invalid', 'center the dial and check the readback path',
          { invalid: dialInvalid, samples: dial.samples, lastReason: dial.lastInvalid || null });
      }
      const anywhereFails = finite(dial.anywhereFails) || 0;
      const anywhereTries = Math.max(finite(dial.anywhereTries) || 0, anywhereFails);
      const lastFailAt = finite(dial.lastFailAt);
      const lastDialAt = finite(dial.lastAt);
      // A failure is current only with a timestamp, inside 30 s, and not superseded by a later dial
      // lock. Cumulative counters or a no-live-dial window alone are history, not a finding.
      const failAge = lastFailAt != null && finite(f.at) != null ? Math.max(0, f.at - lastFailAt) : null;
      if (dialAnywhereBad(dial, f.at)) {
        finding('dial', 'medium', 'dial-recovery-failed',
          'the dial was not found at this view size; recalibrate or reset the game view',
          { fails: anywhereFails, tries: anywhereTries, lastR: finite(dial.lastR), viewScale: viewScale, lastFailAt: lastFailAt, failAgeMs: failAge, lastAt: lastDialAt });
      }
      const parseStreak = finite(card.parseFailStreak) || 0;
      if (cardParseBad(card)) {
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
    const pipFinding = findings.some(function (x) { return x.code === 'pip-slow'; });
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
    } else if (readbackFinding || channelFinding || pipFinding || doctorFinding || (calibration && calibration.status === 'weak')) {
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
      visible: f.visible !== false,
      hidden: !!f.hidden,
      pipActive: !!f.pipActive,
      pipSlow: !!f.pipSlow,
      runAgeMs: runAge,
      silenceMs: silenceMs,
      pauseMs: lc.pauseMs,
      phase: lc.phase,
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
          lastFailAt: finite(dial.lastFailAt),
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
    DRIFT_RGB: DRIFT_RGB,
    MIN_SAMPLES: MIN_SAMPLES,
    MIN_CHANNEL_SHARE: MIN_CHANNEL_SHARE,
    THRESHOLDS: THRESHOLDS,
    PALETTE: PALETTE,
    classify: classify,
    paletteReport: paletteReport,
    inputKey: inputKey,
    health: health,
  };
});
