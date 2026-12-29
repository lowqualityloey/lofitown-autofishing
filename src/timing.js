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

  /**
   * Two-frame similarity check for a card that may still be scaling in. A Secret card can pass
   * the 2% cream gate while the reveal is still scaling it up, and a size-only box from the inner
   * gate sample saturates once the card fills that sample. This samples the inner read on a fixed
   * 3 px grid: a frame that differs by more than the small pixel tolerance replaces the reference
   * and resets the hold; a matching frame at least 180 ms later is ready. The longer hold rejects a
   * bounce that pauses near its overshoot peak. The state reuses one sample buffer per catch, so
   * waiting allocates once, not once per tick, and adds no canvas read.
   * @param {{ w: number, h: number, data: Uint8Array, at: number } | null | undefined} state
   * @param {{ d?: Uint8Array | Uint8ClampedArray, w?: number, h?: number } | null | undefined} r
   * @param {number} at
   */
  function cardFrameSteady(state, r, at) {
    if (!r || !r.d || !r.w || !r.h) return { state: null, ready: false };
    const w = r.w | 0, h = r.h | 0;
    if (w <= 0 || h <= 0 || r.d.length < w * h * 4) return { state: null, ready: false };
    const step = 3, holdMs = 180, maxMean = 1.5, maxChanged = 0.04, diffPx = 8;
    const off = Math.min(step >> 1, Math.floor((Math.min(w, h) - 1) / 2));
    const cols = Math.floor((w - 1 - off) / step) + 1;
    const rows = Math.floor((h - 1 - off) / step) + 1;
    if (!(cols > 0) || !(rows > 0)) return { state: null, ready: false };
    const t = Number(at) || 0;
    const n = cols * rows;
    const need = n * 4;
    const source = r.d;
    const prev = state && state.w === w && state.h === h && state.data && state.data.length === need ? state : null;
    if (!prev) {
      const data = new Uint8Array(need);
      let di = 0;
      for (let gy = 0; gy < rows; gy++) {
        let si = ((off + gy * step) * w + off) * 4;
        for (let gx = 0; gx < cols; gx++, si += step * 4, di += 4) {
          data[di] = source[si]; data[di + 1] = source[si + 1]; data[di + 2] = source[si + 2]; data[di + 3] = source[si + 3];
        }
      }
      return { state: { w, h, data, at: t }, ready: false };
    }
    const ref = prev.data;
    let sum = 0, changed = 0, di = 0;
    for (let gy = 0; gy < rows; gy++) {
      let si = ((off + gy * step) * w + off) * 4;
      for (let gx = 0; gx < cols; gx++, si += step * 4, di += 4) {
        const dr = Math.abs(ref[di] - source[si]);
        const dg = Math.abs(ref[di + 1] - source[si + 1]);
        const db = Math.abs(ref[di + 2] - source[si + 2]);
        const da = Math.abs(ref[di + 3] - source[si + 3]);
        sum += dr + dg + db;
        if (dr > diffPx || dg > diffPx || db > diffPx || da > diffPx) changed++;
      }
    }
    if (sum / (n * 3) > maxMean || changed / n > maxChanged) {
      di = 0;
      for (let gy = 0; gy < rows; gy++) {
        let si = ((off + gy * step) * w + off) * 4;
        for (let gx = 0; gx < cols; gx++, si += step * 4, di += 4) {
          ref[di] = source[si]; ref[di + 1] = source[si + 1]; ref[di + 2] = source[si + 2]; ref[di + 3] = source[si + 3];
        }
      }
      prev.at = t;
      return { state: prev, ready: false };
    }
    return { state: prev, ready: t - (Number(prev.at) || 0) >= holdMs };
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
   * Detect the catch card's outer frame rectangle from the opaque silhouette of a cleaned crop.
   *
   * Rev 4 protects card art by never clearing a bright pixel inside this rectangle. The frame
   * width is the mode of the longest opaque horizontal run over the rows close to the widest run;
   * the frame height is the mode of the longest opaque vertical run over the card columns. Using
   * the mode ignores fish art that widens single rows or columns (Whale Shark tail row, fins).
   * A fully opaque image (no transparent padding) returns the whole image, which keeps every pixel
   * protected. Returns null when the silhouette does not look like a portrait card (run < 40 px,
   * frame < 120 px, aspect outside 0.60..1.0), so the caller falls back to the opened opaque body.
   * @param {{ d?: Uint8Array | Uint8ClampedArray, w?: number, h?: number } | null | undefined} r
   * @param {{ minAlpha?: number }} [o]
   * @returns {{ x0: number, y0: number, x1: number, y1: number } | null}
   */
  function cardFrameRect(r, o) {
    if (!r || !r.d || !r.w || !r.h) return null;
    const w = r.w | 0, h = r.h | 0, n = w * h;
    if (n <= 0 || r.d.length < n * 4) return null;
    const minAlpha = o && o.minAlpha != null ? o.minAlpha : 16;
    const d = r.d;
    const rowLen = new Int32Array(h), rowX0 = new Int32Array(h), rowX1 = new Int32Array(h);
    let wMax = 0;
    for (let y = 0; y < h; y++) {
      let best = 0, bx0 = 0, bx1 = 0, x = 0;
      const base = y * w;
      while (x < w) {
        if (d[(base + x) * 4 + 3] <= minAlpha) { x++; continue; }
        const s = x;
        while (x < w && d[(base + x) * 4 + 3] > minAlpha) x++;
        if (x - s > best) { best = x - s; bx0 = s; bx1 = x - 1; }
      }
      rowLen[y] = best; rowX0[y] = bx0; rowX1[y] = bx1;
      if (best > wMax) wMax = best;
    }
    const colLen = new Int32Array(w), colY0 = new Int32Array(w), colY1 = new Int32Array(w);
    let hMax = 0;
    for (let x = 0; x < w; x++) {
      let best = 0, by0 = 0, by1 = 0, y = 0;
      while (y < h) {
        if (d[(y * w + x) * 4 + 3] <= minAlpha) { y++; continue; }
        const s = y;
        while (y < h && d[(y * w + x) * 4 + 3] > minAlpha) y++;
        if (y - s > best) { best = y - s; by0 = s; by1 = y - 1; }
      }
      colLen[x] = best; colY0[x] = by0; colY1[x] = by1;
      if (best > hMax) hMax = best;
    }
    if (wMax < 40 || hMax < 40) return null;
    /** @param {number[]} vals */
    const modeOf = (vals) => {
      let best = 0, bestN = 0;
      const seen = new Map();
      for (let i = 0; i < vals.length; i++) {
        const c = (seen.get(vals[i]) || 0) + 1;
        seen.set(vals[i], c);
        if (c > bestN) { bestN = c; best = vals[i]; }
      }
      return best;
    };
    const wideLen = [];
    for (let y = 0; y < h; y++) if (rowLen[y] >= 0.6 * wMax) wideLen.push(rowLen[y]);
    if (!wideLen.length) return null;
    const wCard = modeOf(wideLen);
    const wideX0 = [], wideX1 = [];
    for (let y = 0; y < h; y++) {
      if (rowLen[y] >= 0.6 * wMax && Math.abs(rowLen[y] - wCard) <= 2) { wideX0.push(rowX0[y]); wideX1.push(rowX1[y]); }
    }
    if (!wideX0.length) return null;
    const x0 = modeOf(wideX0), x1 = modeOf(wideX1);
    const tallLen = [];
    for (let x = Math.max(0, x0); x <= Math.min(w - 1, x1); x++) if (colLen[x] >= 0.6 * hMax) tallLen.push(colLen[x]);
    if (!tallLen.length) return null;
    const hCard = modeOf(tallLen);
    const tallY0 = [], tallY1 = [];
    for (let x = Math.max(0, x0); x <= Math.min(w - 1, x1); x++) {
      if (colLen[x] >= 0.6 * hMax && Math.abs(colLen[x] - hCard) <= 2) { tallY0.push(colY0[x]); tallY1.push(colY1[x]); }
    }
    if (!tallY0.length) return null;
    const y0 = modeOf(tallY0), y1 = modeOf(tallY1);
    const W = x1 - x0 + 1, H = y1 - y0 + 1;
    if (W < 120 || H < 120) return null;
    const aspect = W / H;
    if (aspect < 0.6 || aspect > 1.0) return null;
    if (x0 < 0 || y0 < 0 || x1 >= w || y1 >= h) return null;
    return { x0: x0, y0: y0, x1: x1, y1: y1 };
  }

  /**
   * Approximate rev-4 repair for card PNGs already cleaned by rev 1..3 without a backup.
   *
   * Rev-3 cleanup erased pure-white frame trim bars (measured 12x45 slots and 3x6 notches) from
   * Legendary and Secret pillar bands; those pixels are gone from the PNG. Stored evidence (9
   * cards, 2026-12-29) shows every erased slot is a transparent vertical run inside the left or
   * right pillar band between the pillar top and bottom: each such run is filled opaque white,
   * the colour of the erased trim. The scan is limited to the outer t px columns of the card
   * frame rectangle (t = max(6, round(0.055 * frame width))) and rows between pillar top + t and
   * pillar bottom - t, so rounded corners, fish-art gaps and the parchment interior are never
   * touched. Runs longer than max(48, 0.2 * frame height) px are skipped. Returns a new buffer
   * and stats; holes are 0 when no rectangle is found or no run is enclosed.
   * @param {{ d?: Uint8Array | Uint8ClampedArray, w?: number, h?: number } | null | undefined} r
   * @param {{ minAlpha?: number }} [o]
   */
  function repairCardFrameHoles(r, o) {
    if (!r || !r.d || !r.w || !r.h) return null;
    const w = r.w | 0, h = r.h | 0, n = w * h;
    if (n <= 0 || r.d.length < n * 4) return null;
    const minAlpha = o && o.minAlpha != null ? o.minAlpha : 16;
    const d = new Uint8ClampedArray(n * 4);
    d.set(r.d.length === n * 4 ? r.d : r.d.subarray(0, n * 4));
    const stats = { holesFilled: 0, holePixels: 0 };
    const rect = cardFrameRect({ d: d, w: w, h: h }, { minAlpha: minAlpha });
    if (!rect) return { d: d, w: w, h: h, stats: stats };
    const x0 = rect.x0, y0 = rect.y0, x1 = rect.x1, y1 = rect.y1;
    const W = x1 - x0 + 1, H = y1 - y0 + 1;
    const t = Math.max(6, Math.round(0.055 * W));
    /** @param {number} x @param {number} from @param {number} step */
    const firstOpaque = (x, from, step) => {
      for (let y = from; y >= y0 && y <= y1; y += step) if (d[(y * w + x) * 4 + 3] > minAlpha) return y;
      return -1;
    };
    const topA = firstOpaque(x0, y0, 1), topB = firstOpaque(x1, y0, 1);
    const botA = firstOpaque(x0, y1, -1), botB = firstOpaque(x1, y1, -1);
    if (topA < 0 || topB < 0 || botA < 0 || botB < 0) return { d: d, w: w, h: h, stats: stats };
    const pTop = Math.max(topA, topB), pBot = Math.min(botA, botB);
    if (pBot - pTop < 2 * t) return { d: d, w: w, h: h, stats: stats };
    const maxRun = Math.max(48, Math.round(0.2 * H));
    const fill = new Uint8Array(n);
    for (let y = pTop + t; y <= pBot - t; y++) {
      for (let k = 0; k < t; k++) {
        for (let c = 0; c < 2; c++) {
          const x = c === 0 ? x0 + k : x1 - k;
          if (c === 1 && x0 + k === x) continue;
          const p = y * w + x;
          if (fill[p] || d[p * 4 + 3] > minAlpha) continue;
          let ya = y - 1;
          while (ya >= pTop && d[(ya * w + x) * 4 + 3] <= minAlpha) ya--;
          if (ya < pTop) continue;
          let yb = y + 1;
          while (yb <= pBot && d[(yb * w + x) * 4 + 3] <= minAlpha) yb++;
          if (yb > pBot || yb - ya - 1 > maxRun) continue;
          fill[p] = 1;
          d[p * 4] = 255; d[p * 4 + 1] = 255; d[p * 4 + 2] = 255; d[p * 4 + 3] = 255;
          stats.holePixels++;
        }
      }
    }
    const stack = new Int32Array(n);
    for (let p0 = 0; p0 < n; p0++) {
      if (fill[p0] !== 1) continue;
      stats.holesFilled++;
      let head = 0, tail = 1;
      stack[0] = p0; fill[p0] = 2;
      while (head < tail) {
        const at = stack[head++];
        const x = at % w, y = (at - x) / w;
        if (x > 0) { const q = at - 1; if (fill[q] === 1) { fill[q] = 2; stack[tail++] = q; } }
        if (x + 1 < w) { const q = at + 1; if (fill[q] === 1) { fill[q] = 2; stack[tail++] = q; } }
        if (y > 0) { const q = at - w; if (fill[q] === 1) { fill[q] = 2; stack[tail++] = q; } }
        if (y + 1 < h) { const q = at + w; if (fill[q] === 1) { fill[q] = 2; stack[tail++] = q; } }
      }
    }
    return { d: d, w: w, h: h, stats: stats };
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
    let edgeSpecks = 0, edgePixels = 0, whiteSpecks = 0, whitePixels = 0;
    let blueSpecks = 0, bluePixels = 0, repairedPixels = 0;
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

    // Rev 4: bright and cool ambient particles (white snow sparkles, pale-blue and cyan circles
    // and pluses) sit outside or across the card frame, while Legendary and Secret cards carry
    // pure-white trim bars and blocks inside the frame. The pass finds the card frame rectangle
    // first (cardFrameRect) and never clears a pixel inside it. Candidates are near-white
    // (r,g,b >= 236) or cool-bright (g >= 190, b >= 200, r >= 120, b >= r + 6) pixels outside the
    // rectangle; a pale rim (e.g. the cyan circle outline) joins a candidate outside the
    // rectangle only. Pixels of a kept detached component other than the card itself (area at
    // least minFrac of the largest, e.g. a pale detached fin) are never candidates. Rev-3 scale gates apply, plus an exposure rule: at least half of the
    // component's perimeter edges must touch transparency (measured particles 0.67..0.97; sticker
    // badge blocks and enclosed fish highlights 0.00..0.33), and the bottom-right stamp badge
    // zone is exempt. When a particle also covers art inside the frame (a 12x12 plus over a 3-px
    // outline), the in-frame bright part is repaired from opaque neighbours when it is at most
    // 30 % of the particle; otherwise (sparkle fused with a white frame line) it stays untouched.
    const q = Math.max(1, Math.min(w, h) / 380);
    const bright = new Uint8Array(n);
    const cool = new Uint8Array(n);
    const rim = new Uint8Array(n);
    let brightCount = 0;
    for (let p = 0; p < n; p++) {
      const i = p * 4;
      if (d[i + 3] <= minAlpha) continue;
      const rr = d[i], gg = d[i + 1], bb = d[i + 2];
      const isWhite = rr >= 236 && gg >= 236 && bb >= 236;
      const isCool = gg >= 190 && bb >= 200 && rr >= 120 && bb >= rr + 6;
      if (isWhite || isCool) {
        bright[p] = 1;
        brightCount++;
        if (isCool) cool[p] = 1;
      } else if (gg >= 150 && bb >= 170 && bb >= rr + 30 && rr < 150) {
        rim[p] = 1;
      }
    }
    if (brightCount) {
      const rect = cardFrameRect({ d: d, w: w, h: h }, { minAlpha: minAlpha });
      // protect marks pixels no candidate may touch: the card frame rectangle, or the opened
      // opaque body (erode 2, largest core, dilate 2) when no rectangle is found (fail safe).
      const protect = new Uint8Array(n);
      if (rect) {
        for (let y = rect.y0; y <= rect.y1; y++) protect.fill(1, y * w + rect.x0, y * w + rect.x1 + 1);
      } else if (largestCore) {
        for (let y = coreR; y < h - coreR; y++) {
          for (let x = coreR; x < w - coreR; x++) {
            if (coreAt[y * w + x] !== largestCore) continue;
            for (let dy = -coreR; dy <= coreR; dy++) {
              for (let dx = -coreR; dx <= coreR; dx++) protect[(y + dy) * w + x + dx] = 1;
            }
          }
        }
      } else {
        for (let p = 0; p < n; p++) if (d[p * 4 + 3] > minAlpha) protect[p] = 1;
      }
      const cand = new Uint8Array(n);
      let candCount = 0;
      for (let p = 0; p < n; p++) {
        if (bright[p] && !protect[p] && !(comp[p] && comp[p] !== largest && keep[comp[p]])) { cand[p] = 1; candCount++; }
      }
      for (let p = 0; p < n && candCount; p++) {
        if (!rim[p] || protect[p] || cand[p]) continue;
        const x = p % w, y = (p - x) / w;
        if ((x > 0 && cand[p - 1]) || (x + 1 < w && cand[p + 1]) || (y > 0 && cand[p - w]) || (y + 1 < h && cand[p + w])) {
          cand[p] = 1;
          candCount++;
        }
      }
      if (candCount) {
        const minSide = Math.max(2, Math.round(2 * q));
        const minArea = Math.max(4, Math.round(4 * q * q));
        const maxSide = Math.max(28, Math.round(48 * q));
        const maxArea = Math.max(512, Math.round(1024 * q * q));
        const at = new Int32Array(n);
        const inMark = new Uint8Array(n);
        const pts = [];
        let candId = 0;
        for (let p0 = 0; p0 < n; p0++) {
          if (at[p0] || !cand[p0]) continue;
          const id = ++candId;
          pts.length = 0;
          let head = 0, tail = 1;
          at[p0] = id;
          stack[0] = p0;
          let bx0 = w, by0 = h, bx1 = -1, by1 = -1;
          while (head < tail) {
            const p = stack[head++];
            pts.push(p);
            const x = p % w, y = (p - x) / w;
            if (x < bx0) bx0 = x;
            if (x > bx1) bx1 = x;
            if (y < by0) by0 = y;
            if (y > by1) by1 = y;
            if (x > 0) { const nx = p - 1; if (!at[nx] && cand[nx]) { at[nx] = id; stack[tail++] = nx; } }
            if (x + 1 < w) { const nx = p + 1; if (!at[nx] && cand[nx]) { at[nx] = id; stack[tail++] = nx; } }
            if (y > 0) { const nx = p - w; if (!at[nx] && cand[nx]) { at[nx] = id; stack[tail++] = nx; } }
            if (y + 1 < h) { const nx = p + w; if (!at[nx] && cand[nx]) { at[nx] = id; stack[tail++] = nx; } }
          }
          const area = pts.length;
          const bw = bx1 - bx0 + 1, bh = by1 - by0 + 1;
          const sideMin = Math.min(bw, bh), sideMax = Math.max(bw, bh);
          if (area < minArea || area > maxArea) continue;
          if (sideMin < minSide || sideMax > maxSide) continue;
          if (sideMax > sideMin * 4.2) continue;
          if (area * 100 < bw * bh * 40) continue;
          let per = 0, exposed = 0;
          for (let k = 0; k < area; k++) {
            const p = pts[k];
            const x = p % w, y = (p - x) / w;
            for (let e = 0; e < 4; e++) {
              const nx = e === 0 ? (x > 0 ? p - 1 : -1) : e === 1 ? (x + 1 < w ? p + 1 : -1) :
                e === 2 ? (y > 0 ? p - w : -1) : (y + 1 < h ? p + w : -1);
              if (nx < 0) { per++; continue; }
              if (cand[nx]) continue;
              per++;
              if (d[nx * 4 + 3] <= minAlpha) exposed++;
            }
          }
          if (!per || exposed * 2 < per) continue;
          if (rect) {
            const rw = rect.x1 - rect.x0 + 1, rh = rect.y1 - rect.y0 + 1;
            if (bx0 >= rect.x1 - Math.round(0.20 * rw) && by0 >= rect.y1 - Math.round(0.20 * rh)) continue;
          }
          let coolPx = 0;
          for (let k = 0; k < area; k++) if (cool[pts[k]]) coolPx++;
          whiteSpecks++;
          whitePixels += area;
          if (coolPx) { blueSpecks++; bluePixels += area; }
          // In-frame part of the particle: bright pixels inside protect connected to the outside
          // part. Repair only when it is at most 30 % of the particle (7 * in > 3 * area aborts).
          if (rect) {
            const inPart = [];
            let over = false;
            for (let k = 0; k < area && !over; k++) {
              const p = pts[k];
              const x = p % w, y = (p - x) / w;
              for (let e = 0; e < 4; e++) {
                const nx = e === 0 ? (x > 0 ? p - 1 : -1) : e === 1 ? (x + 1 < w ? p + 1 : -1) :
                  e === 2 ? (y > 0 ? p - w : -1) : (y + 1 < h ? p + w : -1);
                if (nx < 0 || !protect[nx] || !bright[nx] || inMark[nx]) continue;
                inMark[nx] = 1;
                inPart.push(nx);
              }
            }
            for (let k = 0; k < inPart.length && !over; k++) {
              if (inPart.length * 7 > area * 3) { over = true; break; }
              const p = inPart[k];
              const x = p % w, y = (p - x) / w;
              for (let e = 0; e < 4; e++) {
                const nx = e === 0 ? (x > 0 ? p - 1 : -1) : e === 1 ? (x + 1 < w ? p + 1 : -1) :
                  e === 2 ? (y > 0 ? p - w : -1) : (y + 1 < h ? p + w : -1);
                if (nx < 0 || !protect[nx] || !bright[nx] || inMark[nx]) continue;
                inMark[nx] = 1;
                inPart.push(nx);
              }
            }
            if (inPart.length * 7 > area * 3) over = true;
            if (!over && inPart.length) {
              const colMode = bh >= bw;
              for (let k = 0; k < inPart.length; k++) {
                const p = inPart[k];
                const x = p % w, y = (p - x) / w;
                let src = -1;
                if (colMode) {
                  for (let yy = y - 1; yy >= rect.y0 && src < 0; yy--) {
                    const nx = yy * w + x;
                    if (d[nx * 4 + 3] > minAlpha && !inMark[nx]) src = nx;
                  }
                  for (let yy = y + 1; yy <= rect.y1 && src < 0; yy++) {
                    const nx = yy * w + x;
                    if (d[nx * 4 + 3] > minAlpha && !inMark[nx]) src = nx;
                  }
                } else {
                  for (let xx = x - 1; xx >= rect.x0 && src < 0; xx--) {
                    const nx = y * w + xx;
                    if (d[nx * 4 + 3] > minAlpha && !inMark[nx]) src = nx;
                  }
                  for (let xx = x + 1; xx <= rect.x1 && src < 0; xx++) {
                    const nx = y * w + xx;
                    if (d[nx * 4 + 3] > minAlpha && !inMark[nx]) src = nx;
                  }
                }
                if (src < 0) continue;
                d[p * 4] = d[src * 4]; d[p * 4 + 1] = d[src * 4 + 1];
                d[p * 4 + 2] = d[src * 4 + 2]; d[p * 4 + 3] = d[src * 4 + 3];
                repairedPixels++;
              }
            }
            for (let k = 0; k < inPart.length; k++) inMark[inPart[k]] = 0;
          }
          for (let k = 0; k < area; k++) {
            const i = pts[k] * 4;
            d[i] = 0; d[i + 1] = 0; d[i + 2] = 0; d[i + 3] = 0;
          }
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
      stats: { components: areas.length - 1, kept, removed, largest: largestArea, maxRemoved, minFrac, edgeSpecks, edgePixels, whiteSpecks, whitePixels, blueSpecks, bluePixels, repairedPixels, holesFilled: 0, holePixels: 0 },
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
    cardFrameSteady,
    innerCardBox,
    stripCardScrim,
    stripCardSpecks,
    cardFrameRect,
    repairCardFrameHoles,
    padCardBox,
    fitCardAspect,
    captureCropTouchesEdge,
    pressOutcome,
    castRecovery,
    perfRates,
  };
});
