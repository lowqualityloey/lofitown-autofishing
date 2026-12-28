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

      // Cool white ambient particles (winter snow, sparkles) are drawn behind the card, so they
      // survive the dark-scrim pass as opaque pure-white blobs near the frame edge. Live cards
      // carried 3x3 specks outside the frame (Shiny Mackerel, Manta Ray) and tall 12-15x45 bars
      // over the frame (White Lobster), so the gate is scale-aware and no longer requires a single
      // compact blob: tiny specks, tall thin bars and frame-overlap particles are matched by shape,
      // edge proximity and the rebuilt card body. Interior white art, wide card trim and small
      // detail inside the card rectangle stay protected.
      const q = Math.max(1, Math.min(w, h) / 380);
      const whiteMin = 236;
      const whiteMinSide = Math.max(2, Math.round(2 * q));
      const whiteMinArea = Math.max(4, Math.round(4 * q * q));
      const whiteMaxSide = Math.max(28, Math.round(48 * q));
      const whiteMaxArea = Math.max(512, Math.round(1024 * q * q));
      const whiteAspect = 4.2;
      const whiteAt = new Int32Array(n);
      const white = new Uint8Array(n);
      let nearWhite = 0;
      let solidMinX = w, solidMinY = h, solidMaxX = -1, solidMaxY = -1;
      for (let p = 0; p < n; p++) {
        if (d[p * 4 + 3] <= minAlpha) continue;
        if (d[p * 4] >= whiteMin && d[p * 4 + 1] >= whiteMin && d[p * 4 + 2] >= whiteMin) { white[p] = 1; nearWhite++; }
        else {
          const x = p % w, y = (p - x) / w;
          if (x < solidMinX) solidMinX = x;
          if (x > solidMaxX) solidMaxX = x;
          if (y < solidMinY) solidMinY = y;
          if (y > solidMaxY) solidMaxY = y;
        }
      }
      const solidW = solidMaxX >= solidMinX ? solidMaxX - solidMinX + 1 : w;
      const solidH = solidMaxY >= solidMinY ? solidMaxY - solidMinY + 1 : h;
      const edgeBand = Math.max(8, Math.round(14 * q));
      const tinySide = 10 * q;
      let whiteCount = 0;
      const whiteCandidates = [];
      for (let p0 = 0; p0 < n && nearWhite; p0++) {
        if (whiteAt[p0] || !white[p0]) continue;
        const id = ++whiteCount;
        let area = 0, touches = false, outsideCard = 0;
        let wMinX = w, wMinY = h, wMaxX = -1, wMaxY = -1;
        let head = 0, tail = 1;
        whiteAt[p0] = id;
        stack[0] = p0;
        while (head < tail) {
          const at = stack[head++];
          const x = at % w, y = (at - x) / w;
          area++;
          if (x < wMinX) wMinX = x;
          if (x > wMaxX) wMaxX = x;
          if (y < wMinY) wMinY = y;
          if (y > wMaxY) wMaxY = y;
          if (x < solidMinX || x > solidMaxX || y < solidMinY || y > solidMaxY) outsideCard++;
          if (!touches) {
            if (!x || !y || x + 1 >= w || y + 1 >= h) touches = true;
            else if (d[(at - 1) * 4 + 3] <= minAlpha || d[(at + 1) * 4 + 3] <= minAlpha ||
                     d[(at - w) * 4 + 3] <= minAlpha || d[(at + w) * 4 + 3] <= minAlpha) touches = true;
          }
          if (x > 0) { const q = at - 1; if (!whiteAt[q] && white[q]) { whiteAt[q] = id; stack[tail++] = q; } }
          if (x + 1 < w) { const q = at + 1; if (!whiteAt[q] && white[q]) { whiteAt[q] = id; stack[tail++] = q; } }
          if (y > 0) { const q = at - w; if (!whiteAt[q] && white[q]) { whiteAt[q] = id; stack[tail++] = q; } }
          if (y + 1 < h) { const q = at + w; if (!whiteAt[q] && white[q]) { whiteAt[q] = id; stack[tail++] = q; } }
        }
        const bw = wMaxX - wMinX + 1, bh = wMaxY - wMinY + 1;
        const sideMin = Math.min(bw, bh), sideMax = Math.max(bw, bh);
        if (area < whiteMinArea || area > whiteMaxArea) continue;
        if (sideMin < whiteMinSide || sideMax > whiteMaxSide) continue;
        if (sideMax > sideMin * whiteAspect) continue;
        if (area * 100 < bw * bh * 50) continue;
        // Edge proximity: the component protrudes outside the non-white card rectangle or sits in
        // the border band. Interior white art is never a snow particle.
        const gapX = wMinX > solidMaxX ? wMinX - solidMaxX : (solidMinX > wMaxX ? solidMinX - wMaxX : 0);
        const gapY = wMinY > solidMaxY ? wMinY - solidMaxY : (solidMinY > wMaxY ? solidMinY - wMaxY : 0);
        const nearEdge = outsideCard > 0 || gapX <= edgeBand || gapY <= edgeBand;
        if (!nearEdge) continue;
        // Tiny specks must lie mostly outside the card rectangle: a flush white detail inside the
        // card (for example an 8x8 top-edge highlight) is card art, not an outside particle.
        if (sideMin < tinySide && outsideCard * 2 < area) continue;
        // Wide trim spans much of the card; an edge particle is a small fraction of it. A
        // component mostly outside the card rectangle is already not trim.
        if (outsideCard * 2 < area &&
            (bw * 5 >= solidW || bh * 5 >= solidH)) continue;
        whiteCandidates.push({ id, area });
      }
      if (whiteCandidates.length) {
        // Card body with near-white pixels left out: erode by coreR, keep the largest core,
        // dilate by coreR. Only built when a shape candidate exists, so cards without particles
        // pay one cheap near-white scan.
        const wCore = new Uint8Array(n), wAt = new Int32Array(n);
        let wLargest = 0, wLargestArea = 0, wAreas = 0;
        for (let y = coreR; y < h - coreR; y++) {
          for (let x = coreR; x < w - coreR; x++) {
            const p = y * w + x;
            if (white[p] || d[p * 4 + 3] <= minAlpha) continue;
            let solid = true;
            for (let dy = -coreR; dy <= coreR && solid; dy++) {
              for (let dx = -coreR; dx <= coreR; dx++) {
                const q = p + dy * w + dx;
                if (white[q] || d[q * 4 + 3] <= minAlpha) { solid = false; break; }
              }
            }
            if (solid) wCore[p] = 1;
          }
        }
        for (let p = 0; p < n; p++) {
          if (wAt[p] || !wCore[p]) continue;
          const id = ++wAreas;
          wAt[p] = id;
          let head = 0, tail = 1, area = 0;
          stack[0] = p;
          while (head < tail) {
            const at = stack[head++];
            area++;
            const x = at % w, y = (at - x) / w;
            if (x > 0) { const q = at - 1; if (!wAt[q] && wCore[q]) { wAt[q] = id; stack[tail++] = q; } }
            if (x + 1 < w) { const q = at + 1; if (!wAt[q] && wCore[q]) { wAt[q] = id; stack[tail++] = q; } }
            if (y > 0) { const q = at - w; if (!wAt[q] && wCore[q]) { wAt[q] = id; stack[tail++] = q; } }
            if (y + 1 < h) { const q = at + w; if (!wAt[q] && wCore[q]) { wAt[q] = id; stack[tail++] = q; } }
          }
          if (area > wLargestArea) { wLargestArea = area; wLargest = id; }
        }
        if (wLargest) {
          const wBody = new Uint8Array(n);
          for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
              if (wAt[y * w + x] !== wLargest) continue;
              for (let dy = -coreR; dy <= coreR; dy++) {
                for (let dx = -coreR; dx <= coreR; dx++) {
                  const nx = x + dx, ny = y + dy;
                  if (nx >= 0 && nx < w && ny >= 0 && ny < h) wBody[ny * w + nx] = 1;
                }
              }
            }
          }
          const whiteClear = new Uint8Array(whiteCount + 1);
          for (const c of whiteCandidates) {
            let outside = 0;
            for (let p = 0; p < n; p++) if (whiteAt[p] === c.id && !wBody[p]) outside++;
            if (outside * 2 >= c.area) { whiteClear[c.id] = 1; whiteSpecks++; whitePixels += c.area; }
          }
          if (whiteSpecks) {
            for (let p = 0; p < n; p++) {
              if (!whiteAt[p] || !whiteClear[whiteAt[p]]) continue;
              const i = p * 4;
              d[i] = 0; d[i + 1] = 0; d[i + 2] = 0; d[i + 3] = 0;
            }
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
      stats: { components: areas.length - 1, kept, removed, largest: largestArea, maxRemoved, minFrac, edgeSpecks, edgePixels, whiteSpecks, whitePixels },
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
    padCardBox,
    fitCardAspect,
    captureCropTouchesEdge,
    pressOutcome,
    castRecovery,
    perfRates,
  };
});
