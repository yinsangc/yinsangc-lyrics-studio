/**
 * Deterministic Canvas 2D Renderer for Kinetic Lyrics (16:9 / 9:16 / 1:1)
 * Supports true RGBA Alpha transparent export, live video preview overlay,
 * all 38 Kinetic + 16 MG layouts, 22 transitions, Word FX, Follow/TikTok Camera & Audio reactivity.
 */
(function (global) {
  'use strict';

  const { getFontSpec, buildCanvasFont, formatDisplayText, isLetterboxLayout, getCinemaLetterboxZone } = global.KLLayout;
  const { CJK_RE, hashStr } = global.KLParser;

  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, t) => a + (b - a) * t;

  // Easing functions matching original CSS cubic-beziers
  const easeOutExpo = x => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
  const easeOutCubic = x => 1 - Math.pow(1 - x, 3);
  const easeInCubic = x => x * x * x;
  const easeInOutQuad = x => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
  const easeInOutSine = x => -(Math.cos(Math.PI * clamp(x)) - 1) / 2;
  const easeInOutCubic = x => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const easeOutBack = (x, s = 1.55) => {
    const c3 = s + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2);
  };
  const easeOutElasticSoft = x => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    return 1 - Math.pow(2, -9 * x) * Math.cos(x * Math.PI * 2.4);
  };

  function getEasing(theme, r) {
    const x = clamp(r);
    switch (theme) {
      case 'drop':
      case 'pop':
      case 'squash':
      case 'gravity':   return easeOutBack(x, 1.7);
      case 'rubber':
      case 'lb_bounce': return easeOutElasticSoft(x);
      case 'lb_hop':    return easeOutBack(x, 1.45);
      case 'fade':
      case 'lb_fade':
      case 'lb_track_expand':
      case 'lb_lens_bloom':
      case 'blurfocus':
      case 'breeze':
      case 'breathe':
      case 'inkreveal': return easeOutCubic(x);
      case 'stutter':   return easeOutExpo(x);
      case 'lb_shutter': return easeOutCubic(x);
      case 'slam':
      case 'dash':
      case 'flashcut':
      case 'stretch':
      case 'lb_glide':
      case 'lb_mask_rise':
      case 'lb_pan_whip':
      case 'skew':      return easeOutExpo(x);
      case 'lb_karaoke_wave':
      default:          return easeOutCubic(x);
    }
  }

  const LAYER_Z = { bg: 0, mid: 1, hero: 2, accent_note: 3 };
  const hexRgbCache = new Map();
  function hexToRgba(hex, alpha) {
    const key = String(hex || '#ff4d6d').trim().toLowerCase();
    let rgb = hexRgbCache.get(key);
    if (!rgb) {
      const m = /^#?([0-9a-f]{6})$/i.exec(key);
      if (!m) {
        rgb = '255,77,109';
      } else {
        const n = parseInt(m[1], 16);
        rgb = `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
      }
      if (hexRgbCache.size > 128) hexRgbCache.clear();
      hexRgbCache.set(key, rgb);
    }
    return `rgba(${rgb},${alpha})`;
  }

  const spacedTextCache = new Map();
  function drawSpacedText(ctx, text, x, y, spec, fs, mode, strokeW) {
    if (spec && spec.verticalCJK) {
      const chars = [...String(text || '')];
      const stepY = fs * 1.16;
      const y0 = y - ((chars.length - 1) * stepY) / 2;
      for (let i = 0; i < chars.length; i++) {
        const ch = chars[i];
        const cy = y0 + i * stepY;
        if (/^[—–…\-~～|丨]$/.test(ch)) {
          ctx.save();
          ctx.translate(x, cy);
          ctx.rotate(Math.PI / 2);
          if (mode === 'stroke') ctx.strokeText(ch, 0, 0);
          else ctx.fillText(ch, 0, 0);
          ctx.restore();
        } else {
          if (mode === 'stroke') ctx.strokeText(ch, x, cy);
          else ctx.fillText(ch, x, cy);
        }
      }
      return;
    }
    const rawLs = Number(spec.ls || 0);
    const ls = Math.abs(rawLs) >= 0.004 ? rawLs * fs : 0;
    if (!ls) {
      if (mode === 'stroke') ctx.strokeText(text, x, y);
      else ctx.fillText(text, x, y);
      return;
    }
    const cacheKey = ctx.font + '|' + text;
    let entry = spacedTextCache.get(cacheKey);
    if (!entry) {
      const chars = [...text];
      const widths = new Float32Array(chars.length);
      let sumW = 0;
      for (let i = 0; i < chars.length; i++) {
        const w = ctx.measureText(chars[i]).width;
        widths[i] = w;
        sumW += w;
      }
      entry = { chars, widths, sumW };
      if (spacedTextCache.size > 512) spacedTextCache.clear();
      spacedTextCache.set(cacheKey, entry);
    }
    const { chars, widths, sumW } = entry;
    const totalW = sumW + ls * Math.max(0, chars.length - 1);
    let cx = x - totalW / 2;
    for (let i = 0; i < chars.length; i++) {
      const mid = cx + widths[i] / 2;
      if (mode === 'stroke') ctx.strokeText(chars[i], mid, y);
      else ctx.fillText(chars[i], mid, y);
      cx += widths[i] + ls;
    }
  }

  const checkerPatternCache = new Map();
  function getCheckerPattern(ctx, sz) {
    let pat = checkerPatternCache.get(sz);
    if (!pat) {
      const tile = (typeof OffscreenCanvas !== 'undefined')
        ? new OffscreenCanvas(sz * 2, sz * 2)
        : Object.assign(document.createElement('canvas'), { width: sz * 2, height: sz * 2 });
      const tctx = tile.getContext('2d');
      tctx.fillStyle = '#18181f';
      tctx.fillRect(0, 0, sz * 2, sz * 2);
      tctx.fillStyle = '#24242e';
      tctx.fillRect(0, 0, sz, sz);
      tctx.fillRect(sz, sz, sz, sz);
      pat = ctx.createPattern(tile, 'repeat');
      if (checkerPatternCache.size > 8) checkerPatternCache.clear();
      checkerPatternCache.set(sz, pat);
    }
    return pat;
  }

  const CUSTOM_WORD_FX = {};
  function registerWordFx(name, fn) {
    if (!name || typeof fn !== 'function') return false;
    CUSTOM_WORD_FX[name] = fn;
    return true;
  }

  function computeWordFxTransform(fx, dt, holdDur) {
    const out = { dx: 0, dy: 0, sx: 1, sy: 1, rot: 0, alphaMul: 1, glitchAmt: 0, neonBoost: 0 };
    if (!fx || dt < 0) return out;
    const avail = Math.max(0.12, Number(holdDur) || 0.45);
    const fitDur = defDur => Math.max(0.12, Math.min(defDur, avail));
    // Smooth damp for continuous effects once the word's vocal slot ends (never vibrate after singing finishes!)
    const contEnv = dt <= avail ? 1 : clamp(1 - (dt - avail) / 0.16);
    if (CUSTOM_WORD_FX[fx]) {
      try { Object.assign(out, CUSTOM_WORD_FX[fx](dt, avail) || {}); } catch {}
      return out;
    }
    switch (fx) {
      case 'fall': {
        const p = clamp(dt / fitDur(0.55));
        const e = easeOutBack(p, 1.3);
        out.dy = lerp(-0.55, 0, e);
        out.rot = lerp(-7, 0, e);
        break;
      }
      case 'rise': {
        const p = clamp(dt / fitDur(0.65));
        const e = easeOutCubic(p);
        out.dy = lerp(0.45, 0, e);
        out.alphaMul = lerp(0.35, 1, e);
        break;
      }
      case 'spin': {
        const p = clamp(dt / fitDur(0.58));
        const e = easeOutCubic(p);
        out.rot = lerp(-360, 0, e);
        out.sx = out.sy = lerp(0.65, 1, e);
        break;
      }
      case 'shake': {
        const d = fitDur(0.45);
        if (dt < d) {
          const decay = 1 - dt / d;
          out.dx = Math.sin(dt * 75) * 0.08 * decay;
          out.dy = Math.cos(dt * 62) * 0.04 * decay;
        }
        break;
      }
      case 'boom': {
        const p = clamp(dt / fitDur(0.45));
        const s = p < 0.4 ? lerp(1.85, 0.94, p / 0.4) : lerp(0.94, 1.0, (p - 0.4) / 0.6);
        out.sx = out.sy = s;
        break;
      }
      case 'small': {
        const p = clamp(dt / fitDur(0.42));
        out.sx = out.sy = lerp(1, 0.8, easeOutCubic(p));
        out.alphaMul = lerp(1, 0.75, p);
        break;
      }
      case 'big': {
        const p = clamp(dt / fitDur(0.48));
        out.sx = out.sy = lerp(1.42, 1, easeOutBack(p, 1.2));
        break;
      }
      case 'fade': {
        const p = clamp(dt / avail);
        out.alphaMul = lerp(1, 0.42, p);
        break;
      }
      case 'stretch': {
        const p = clamp(dt / fitDur(0.55));
        out.sx = lerp(1.55, 1, easeOutCubic(p));
        break;
      }
      case 'pulse': {
        const d = fitDur(0.65);
        if (dt < d) {
          const s = 1 + 0.16 * Math.abs(Math.sin(dt * Math.PI * 2.2)) * (1 - dt / d);
          out.sx = out.sy = s;
        }
        break;
      }
      case 'dash': {
        const p = clamp(dt / fitDur(0.38));
        const e = easeOutExpo(p);
        out.dx = lerp(-0.35, 0, e);
        out.sx = lerp(1.22, 1, e);
        break;
      }
      case 'float': {
        out.dy = Math.sin(dt * 2.1) * 0.065 * contEnv;
        out.alphaMul = lerp(0.82, 1, clamp(dt / fitDur(0.45)));
        break;
      }
      case 'ripple': {
        const d = fitDur(0.70);
        const p = clamp(dt / d);
        const wave = Math.sin(dt * Math.PI * 3.0) * (1 - p);
        out.sy = 1 + wave * 0.08;
        out.sx = 1 - wave * 0.05;
        out.dy = wave * 0.04;
        break;
      }
      case 'glitch': {
        if (contEnv > 0.01) {
          const cyc = (dt % 1.45);
          const burst = ((cyc < 0.34) ? (1 - cyc / 0.34) : (cyc > 0.72 && cyc < 0.88 ? 0.65 : 0.14)) * contEnv;
          const step = Math.floor(dt * 28);
          const jitter = Math.sin(step * 12.9898) * 0.048 * burst;
          out.dx = jitter;
          out.dy = Math.cos(step * 78.233) * 0.016 * burst;
          out.glitchAmt = burst;
        }
        break;
      }
      case 'neon_flicker': {
        if (contEnv > 0.01) {
          const pulse = 0.78 + 0.22 * Math.sin(dt * 11.5);
          const dip = ((Math.floor(dt * 16) * 37) % 19 === 0) ? 0.58 : 1.0;
          out.alphaMul = lerp(1, clamp(pulse * dip, 0.48, 1.0), contEnv);
          out.neonBoost = (0.85 + 0.55 * Math.abs(Math.sin(dt * 5.2))) * contEnv;
        }
        break;
      }
    }
    return out;
  }

  /**
   * Draw bespoke Antigravity original visual motif layer behind a lyric line (deterministic 60fps & GPU-exportable!)
   */
  function drawCustomVisualMotif(ctx, cv, line, plan, t, audio, exitAlpha, accCol, textCol) {
    if (!cv || !cv.motif || cv.motif === 'none') return;
    const W = plan.width, H = plan.height;
    const enterP = clamp((t - (line.t - 0.18)) / 0.42);
    const e = easeOutCubic(enterP);
    const alpha = clamp(exitAlpha * e * (cv.motifOpacity ?? 0.72));
    if (alpha <= 0.005) return;

    const col = cv.motifColor || accCol || '#ff4d6d';
    const low = audio ? audio.low : 0.25;
    const mid = audio ? audio.mid : 0.30;
    const kick = audio ? audio.kick : 0;
    const cx = line.region ? (line.region.x + line.region.w / 2) : (W * 0.5);
    const cy = line.region ? (line.region.y + line.region.h / 2) : (H * 0.5);
    const minDim = Math.min(W, H);

    ctx.save();
    ctx.globalAlpha = alpha;

    switch (cv.motif) {
      case 'cinema_bars': {
        const lbSpec = getCinemaLetterboxZone ? getCinemaLetterboxZone(W, H, plan.config.safeVerticalUI) : { barH: H * 0.122 };
        const barH = Math.round(W / Math.max(1, H) >= 2.05 ? H * 0.065 : lbSpec.barH);
        ctx.fillStyle = 'rgba(0,0,0,0.92)';
        ctx.fillRect(0, 0, W, barH * e);
        ctx.fillRect(0, H - barH * e, W, barH * e);
        ctx.strokeStyle = hexToRgba(col, 0.36);
        ctx.lineWidth = Math.max(1.2, minDim * 0.0014);
        ctx.beginPath();
        ctx.moveTo(W * 0.04, barH * e); ctx.lineTo(W * 0.96, barH * e);
        ctx.moveTo(W * 0.04, H - barH * e); ctx.lineTo(W * 0.96, H - barH * e);
        ctx.stroke();
        if (cv.customTag) {
          ctx.font = `600 ${Math.round(minDim * 0.016)}px Consolas, "Microsoft YaHei UI", monospace`;
          ctx.fillStyle = hexToRgba(textCol, 0.72);
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          ctx.fillText(cv.customTag, W * 0.95, barH * 0.5);
        }
        break;
      }
      case 'vinyl_pulse': {
        const baseR = minDim * (0.20 + low * 0.04 + kick * 0.05);
        for (let k = 0; k < 4; k++) {
          const rr = baseR + k * minDim * 0.068 + ((t * 28) % (minDim * 0.068));
          const ringA = Math.max(0.06, 0.52 - k * 0.12);
          ctx.strokeStyle = hexToRgba(k % 2 === 0 ? col : textCol, ringA);
          ctx.lineWidth = k === 0 ? 2.5 : 1.3;
          ctx.beginPath();
          ctx.arc(cx, cy, rr * e, 0, Math.PI * 2);
          ctx.stroke();
        }
        break;
      }
      case 'ink_brush': {
        const bw = (line.region ? line.region.w * 0.82 : W * 0.65) * easeOutExpo(enterP);
        const bh = minDim * 0.058;
        const grad = ctx.createLinearGradient(cx - bw / 2, cy, cx + bw / 2, cy);
        grad.addColorStop(0, hexToRgba(col, 0.0));
        grad.addColorStop(0.22, hexToRgba(col, 0.34));
        grad.addColorStop(0.75, hexToRgba(col, 0.28));
        grad.addColorStop(1, hexToRgba(col, 0.0));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(cx, cy + bh * 0.55, bw * 0.52, bh * (0.48 + low * 0.14), -0.025, 0, Math.PI * 2);
        ctx.fill();
        if (cv.customTag) {
          const sx = Math.min(W * 0.90, cx + bw * 0.44);
          const sy = cy - bh * 0.85;
          ctx.strokeStyle = hexToRgba(col, 0.85);
          ctx.lineWidth = 2;
          ctx.strokeRect(sx - 16, sy - 24, 32, 48);
          ctx.font = `700 ${Math.round(minDim * 0.016)}px "KaiTi", "SimSun", serif`;
          ctx.fillStyle = hexToRgba(col, 0.9);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(cv.customTag.slice(0, 2), sx, sy);
        }
        break;
      }
      case 'neon_horizon': {
        const yBase = H * 0.72;
        ctx.strokeStyle = hexToRgba(col, 0.48 + kick * 0.35);
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(0, yBase); ctx.lineTo(W, yBase);
        ctx.stroke();
        ctx.lineWidth = 1.1;
        for (let i = 1; i <= 5; i++) {
          const yy = yBase + Math.pow(i / 5, 1.7) * (H - yBase);
          ctx.strokeStyle = hexToRgba(col, 0.32 - i * 0.045);
          ctx.beginPath();
          ctx.moveTo(0, yy); ctx.lineTo(W, yy);
          ctx.stroke();
        }
        const beamH = minDim * (0.008 + kick * 0.012);
        const bg = ctx.createLinearGradient(0, yBase - beamH * 3, 0, yBase + beamH * 3);
        bg.addColorStop(0, 'rgba(0,0,0,0)');
        bg.addColorStop(0.5, hexToRgba(col, 0.45));
        bg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = bg;
        ctx.fillRect(0, yBase - beamH * 3, W, beamH * 6);
        break;
      }
      case 'editorial_grid': {
        const mX = W * 0.06, mY = H * 0.08;
        ctx.strokeStyle = hexToRgba(textCol, 0.22);
        ctx.lineWidth = 1;
        ctx.strokeRect(mX, mY, W - mX * 2, H - mY * 2);
        // 4 corner registration crosshairs
        ctx.strokeStyle = hexToRgba(col, 0.72);
        ctx.lineWidth = 1.8;
        const cSz = 14;
        for (const [px, py] of [[mX, mY], [W - mX, mY], [mX, H - mY], [W - mX, H - mY]]) {
          ctx.beginPath();
          ctx.moveTo(px - cSz, py); ctx.lineTo(px + cSz, py);
          ctx.moveTo(px, py - cSz); ctx.lineTo(px, py + cSz);
          ctx.stroke();
        }
        if (cv.customTag) {
          ctx.font = `600 ${Math.round(minDim * 0.016)}px Consolas, monospace`;
          ctx.fillStyle = hexToRgba(col, 0.85);
          ctx.textAlign = 'left';
          ctx.textBaseline = 'bottom';
          ctx.fillText(cv.customTag, mX + 10, mY - 8);
        }
        break;
      }
      case 'lyric_echo': {
        if (line.text) {
          const fs = Math.round(minDim * 0.13);
          ctx.font = `900 ${fs}px "Microsoft YaHei", "Segoe UI Black", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const drift = Math.sin(t * 2.2) * 18 + kick * 22;
          for (let k = 1; k <= 2; k++) {
            ctx.strokeStyle = hexToRgba(k === 1 ? col : textCol, 0.16 / k);
            ctx.lineWidth = 2;
            ctx.strokeText(line.text.slice(0, 14), cx + drift * k * 0.6, cy - k * fs * 0.52);
            ctx.strokeText(line.text.slice(0, 14), cx - drift * k * 0.6, cy + k * fs * 0.52);
          }
        }
        break;
      }
      case 'hud_telemetry': {
        const bars = 18;
        const totalW = W * 0.56;
        const x0 = (W - totalW) / 2;
        const barW = (totalW / bars) * 0.55;
        const yBot = H * 0.90;
        ctx.fillStyle = hexToRgba(col, 0.58);
        for (let i = 0; i < bars; i++) {
          const ph = Math.abs(Math.sin(t * 6.5 + i * 0.62));
          const bh = minDim * (0.014 + (0.025 + low * 0.045 + kick * 0.04) * ph);
          ctx.fillRect(x0 + i * (totalW / bars), yBot - bh, barW, bh);
        }
        if (cv.customTag) {
          ctx.font = `700 ${Math.round(minDim * 0.017)}px Consolas, monospace`;
          ctx.fillStyle = hexToRgba(col, 0.85);
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillText(cv.customTag, W * 0.06, H * 0.06);
        }
        break;
      }
      case 'star_dust': {
        const count = 22;
        for (let i = 0; i < count; i++) {
          const seed = (i + 1) * 137.508 + (line.id || 0) * 19;
          const bx = ((Math.sin(seed) * 0.5 + 0.5) * W + Math.cos(t * 0.35 + i) * 24 + W) % W;
          const by = ((Math.cos(seed * 1.3) * 0.5 + 0.5) * H - ((t * 14 + i * 17) % (H * 0.15)) + H) % H;
          const r = minDim * (0.003 + (i % 4) * 0.0022) * (0.85 + mid * 0.5);
          const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.9 + i * 1.1));
          ctx.fillStyle = hexToRgba(i % 3 === 0 ? col : textCol, tw * 0.65);
          ctx.beginPath();
          ctx.arc(bx, by, r, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
    }

    // Draw foreground-ordered layout elements (zOrder > 0) above lyric text!
    drawDecosPass('front');

    ctx.restore();
  }

  // =========================================================================
  // Per-Line Opt-In 3D Perspective / Corner Pin & Split Layer/Chunk Helpers
  // (Zero overhead on normal lines without perspective or splitExport!)
  // =========================================================================
  let _perspScratch = null;
  let _perspScratchCtx = null;
  let _wordPerspScratch = null;
  let _wordPerspScratchCtx = null;

  function getWordPerspScratch(W, H) {
    const cw = Math.max(64, Math.min(2400, Math.ceil(W)));
    const ch = Math.max(64, Math.min(2400, Math.ceil(H)));
    if (!_wordPerspScratch) {
      _wordPerspScratch = document.createElement('canvas');
      _wordPerspScratchCtx = _wordPerspScratch.getContext('2d', { alpha: true });
    }
    if (_wordPerspScratch.width < cw || _wordPerspScratch.height < ch) {
      _wordPerspScratch.width = Math.max(_wordPerspScratch.width, cw);
      _wordPerspScratch.height = Math.max(_wordPerspScratch.height, ch);
    }
    _wordPerspScratchCtx.setTransform(1, 0, 0, 1, 0, 0);
    _wordPerspScratchCtx.clearRect(0, 0, cw, ch);
    return { canvas: _wordPerspScratch, ctx: _wordPerspScratchCtx, w: cw, h: ch };
  }

  function computeWordLocalPerspQuad(u, wp, sx = 1, sy = 1) {
    const hw = Math.max(14, (u.w * Math.abs(sx)) * 0.5);
    const hh = Math.max(14, (u.h * Math.abs(sy)) * 0.5);
    const padX = Math.max(46, (u.fs || 48) * 0.68 * Math.abs(sx));
    const padY = Math.max(38, (u.fs || 48) * 0.58 * Math.abs(sy));
    let textDst;
    if (wp && Array.isArray(wp.quad) && wp.quad.length === 4) {
      textDst = wp.quad.map(pt => ({
        x: -hw + (Number(pt.x) || 0) * (hw * 2),
        y: -hh + (Number(pt.y) || 0) * (hh * 2)
      }));
    } else {
      const pitchDeg = clamp(Number(wp && wp.pitch) || 0, -68, 68);
      const yawDeg = clamp(Number(wp && wp.yaw) || 0, -68, 68);
      const depth = clamp(Number(wp && wp.depth != null ? wp.depth : 58), 10, 100);
      const pr = (pitchDeg * Math.PI) / 180;
      const yr = (yawDeg * Math.PI) / 180;
      const cosP = Math.cos(pr), sinP = Math.sin(pr);
      const cosY = Math.cos(yr), sinY = Math.sin(yr);
      const F = Math.max(hw * 2, hh * 2, (u.fs || 48) * 2.4) * (2.60 - (depth / 100) * 1.65);
      const srcPts = [
        { x: -hw, y: -hh },
        { x: hw, y: -hh },
        { x: hw, y: hh },
        { x: -hw, y: hh }
      ];
      textDst = srcPts.map(pt => {
        const y1 = pt.y * cosP;
        const z1 = -pt.y * sinP;
        const x2 = pt.x * cosY - z1 * sinY;
        const z2 = pt.x * sinY + z1 * cosY;
        const sc = F / Math.max(F * 0.28, F + z2);
        return { x: x2 * sc, y: y1 * sc };
      });
    }
    const uPad = padX / Math.max(8, hw * 2);
    const vPad = padY / Math.max(8, hh * 2);
    const proj = makeUnitQuadProjector(textDst);
    const safePt = (uu, vv, fallback) => {
      const pt = proj(uu, vv);
      if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y) || Math.hypot(pt.x, pt.y) > Math.max(hw, hh) * 8) {
        return fallback;
      }
      return pt;
    };
    const paddedDst = [
      safePt(-uPad, -vPad, { x: textDst[0].x - padX, y: textDst[0].y - padY }),
      safePt(1 + uPad, -vPad, { x: textDst[1].x + padX, y: textDst[1].y - padY }),
      safePt(1 + uPad, 1 + vPad, { x: textDst[2].x + padX, y: textDst[2].y + padY }),
      safePt(-uPad, 1 + vPad, { x: textDst[3].x - padX, y: textDst[3].y + padY })
    ];
    return {
      hw, hh, padX, padY,
      srcW: (hw + padX) * 2,
      srcH: (hh + padY) * 2,
      textDst,
      paddedDst,
      normQuad: textDst.map(pt => ({ x: (pt.x + hw) / (hw * 2), y: (pt.y + hh) / (hh * 2) }))
    };
  }

  function getPerspScratch(W, H) {
    if (!_perspScratch) {
      _perspScratch = document.createElement('canvas');
      _perspScratchCtx = _perspScratch.getContext('2d', { alpha: true });
    }
    if (_perspScratch.width !== W || _perspScratch.height !== H) {
      _perspScratch.width = W;
      _perspScratch.height = H;
    }
    _perspScratchCtx.setTransform(1, 0, 0, 1, 0, 0);
    _perspScratchCtx.clearRect(0, 0, W, H);
    return { canvas: _perspScratch, ctx: _perspScratchCtx };
  }

  function hasActivePerspective(p) {
    if (!p || typeof p !== 'object') return false;
    if (Array.isArray(p.quad) && p.quad.length === 4) return true;
    return Math.abs(Number(p.pitch) || 0) >= 0.5 || Math.abs(Number(p.yaw) || 0) >= 0.5;
  }

  function getLinePerspectiveSourceBox(line, W, H) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const units = (line && line.units) || [];
    for (const u of units) {
      const hw = Math.max(24, (u.w || u.fs || 40) * 0.58);
      const hh = Math.max(20, (u.h || u.fs || 40) * 0.68);
      if (u.x - hw < x0) x0 = u.x - hw;
      if (u.x + hw > x1) x1 = u.x + hw;
      if (u.y - hh < y0) y0 = u.y - hh;
      if (u.y + hh > y1) y1 = u.y + hh;
    }
    for (const d of ((line && line.decos) || [])) {
      if (Number.isFinite(d.x) && Number.isFinite(d.y)) {
        const dw = Math.max(10, d.w || 20);
        const dh = Math.max(10, d.h || 20);
        if (d.x - dw * 0.5 < x0) x0 = d.x - dw * 0.5;
        if (d.x + dw > x1) x1 = d.x + dw;
        if (d.y - dh * 0.5 < y0) y0 = d.y - dh * 0.5;
        if (d.y + dh > y1) y1 = d.y + dh;
      }
    }
    if (!Number.isFinite(x0) || !Number.isFinite(y0)) {
      return { x0: W * 0.14, y0: H * 0.24, x1: W * 0.86, y1: H * 0.76 };
    }
    // Generous glow & entry-motion padding so animated glyphs never clip inside the 3D plane
    const padX = Math.max(96, W * 0.085);
    const padY = Math.max(76, H * 0.095);
    x0 -= padX; x1 += padX;
    y0 -= padY; y1 += padY;
    const minW = W * 0.28;
    const minH = H * 0.22;
    if (x1 - x0 < minW) {
      const cx = (x0 + x1) * 0.5;
      x0 = cx - minW * 0.5;
      x1 = cx + minW * 0.5;
    }
    if (y1 - y0 < minH) {
      const cy = (y0 + y1) * 0.5;
      y0 = cy - minH * 0.5;
      y1 = cy + minH * 0.5;
    }
    x0 = clamp(x0, 0, W - 16);
    y0 = clamp(y0, 0, H - 16);
    x1 = clamp(x1, x0 + 16, W);
    y1 = clamp(y1, y0 + 16, H);
    return { x0, y0, x1, y1 };
  }

  function computePerspectiveQuadPx(line, W, H) {
    const box = getLinePerspectiveSourceBox(line, W, H);
    const p = line && line.perspective;
    if (p && Array.isArray(p.quad) && p.quad.length === 4) {
      return {
        box,
        dst: p.quad.map(pt => ({ x: (Number(pt.x) || 0) * W, y: (Number(pt.y) || 0) * H }))
      };
    }
    const pitchDeg = clamp(Number(p && p.pitch) || 0, -68, 68);
    const yawDeg = clamp(Number(p && p.yaw) || 0, -68, 68);
    const depth = clamp(Number(p && p.depth != null ? p.depth : 55), 10, 100);
    const pr = (pitchDeg * Math.PI) / 180;
    const yr = (yawDeg * Math.PI) / 180;
    const cosP = Math.cos(pr), sinP = Math.sin(pr);
    const cosY = Math.cos(yr), sinY = Math.sin(yr);
    const F = Math.max(W, H) * (2.55 - (depth / 100) * 1.72);
    const cx = (box.x0 + box.x1) * 0.5;
    const cy = (box.y0 + box.y1) * 0.5;
    const srcPts = [
      { x: box.x0, y: box.y0 },
      { x: box.x1, y: box.y0 },
      { x: box.x1, y: box.y1 },
      { x: box.x0, y: box.y1 }
    ];
    const dst = srcPts.map(pt => {
      const x0 = pt.x - cx;
      const y0 = pt.y - cy;
      // Rotate around X (pitch: + tilts top backward -> floor perspective)
      const y1 = y0 * cosP;
      const z1 = -y0 * sinP;
      // Rotate around Y (yaw: + puts left closer, right farther -> left wall perspective)
      const x2 = x0 * cosY - z1 * sinY;
      const z2 = x0 * sinY + z1 * cosY;
      const scale = F / Math.max(F * 0.28, F + z2);
      return { x: cx + x2 * scale, y: cy + y1 * scale };
    });
    return { box, dst };
  }

  function makeUnitQuadProjector(dstQuad) {
    const [p0, p1, p2, p3] = dstQuad;
    const dx1 = p1.x - p2.x, dy1 = p1.y - p2.y;
    const dx2 = p3.x - p2.x, dy2 = p3.y - p2.y;
    const sx = p0.x - p1.x + p2.x - p3.x;
    const sy = p0.y - p1.y + p2.y - p3.y;
    const det = dx1 * dy2 - dx2 * dy1;
    let g = 0, h = 0;
    if (Math.abs(det) > 1e-6) {
      g = (sx * dy2 - dx2 * sy) / det;
      h = (dx1 * sy - sx * dy1) / det;
    }
    const a = p1.x - p0.x + g * p1.x;
    const b = p3.x - p0.x + h * p3.x;
    const c = p0.x;
    const d = p1.y - p0.y + g * p1.y;
    const e = p3.y - p0.y + h * p3.y;
    const f = p0.y;
    return (u, v) => {
      const denom = g * u + h * v + 1;
      const inv = Math.abs(denom) > 1e-5 ? (1 / denom) : 1;
      return {
        x: (a * u + b * v + c) * inv,
        y: (d * u + e * v + f) * inv
      };
    };
  }

  function drawPerspectiveQuadMesh(dstCtx, srcCanvas, box, dstQuad) {
    const bw = box.x1 - box.x0;
    const bh = box.y1 - box.y0;
    if (bw < 4 || bh < 4 || !dstQuad || dstQuad.length !== 4) return;
    const proj = makeUnitQuadProjector(dstQuad);
    const NX = 14;
    const NY = 10;
    const grid = new Array((NY + 1) * (NX + 1));
    for (let j = 0; j <= NY; j++) {
      const v = j / NY;
      for (let i = 0; i <= NX; i++) {
        grid[j * (NX + 1) + i] = proj(i / NX, v);
      }
    }

    const drawTexturedTri = (su0, sv0, su1, sv1, su2, sv2, d0, d1, d2) => {
      const area2 = Math.abs((d1.x - d0.x) * (d2.y - d0.y) - (d2.x - d0.x) * (d1.y - d0.y));
      if (area2 < 0.25) return;
      const denom = (su1 - su0) * (sv2 - sv0) - (su2 - su0) * (sv1 - sv0);
      if (Math.abs(denom) < 1e-5) return;
      const invD = 1 / denom;
      const a = ((d1.x - d0.x) * (sv2 - sv0) - (d2.x - d0.x) * (sv1 - sv0)) * invD;
      const b = ((d1.y - d0.y) * (sv2 - sv0) - (d2.y - d0.y) * (sv1 - sv0)) * invD;
      const c = ((su1 - su0) * (d2.x - d0.x) - (su2 - su0) * (d1.x - d0.x)) * invD;
      const d = ((su1 - su0) * (d2.y - d0.y) - (su2 - su0) * (d1.y - d0.y)) * invD;
      const e = d0.x - a * su0 - c * sv0;
      const f = d0.y - b * su0 - d * sv0;
      if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c) || !Number.isFinite(d) || !Number.isFinite(e) || !Number.isFinite(f)) return;

      // Expand clip triangle ~0.35px outward from centroid to prevent hairline Skia AA seams
      const cx = (d0.x + d1.x + d2.x) / 3;
      const cy = (d0.y + d1.y + d2.y) / 3;
      const dilate = pt => {
        const vx = pt.x - cx, vy = pt.y - cy;
        const len = Math.hypot(vx, vy) || 1;
        const k = 0.35 / len;
        return { x: pt.x + vx * k, y: pt.y + vy * k };
      };
      const c0 = dilate(d0), c1 = dilate(d1), c2 = dilate(d2);

      dstCtx.save();
      dstCtx.beginPath();
      dstCtx.moveTo(c0.x, c0.y);
      dstCtx.lineTo(c1.x, c1.y);
      dstCtx.lineTo(c2.x, c2.y);
      dstCtx.closePath();
      dstCtx.clip();
      dstCtx.transform(a, b, c, d, e, f);
      dstCtx.drawImage(srcCanvas, 0, 0);
      dstCtx.restore();
    };

    const cols = NX + 1;
    for (let j = 0; j < NY; j++) {
      const sy0 = box.y0 + (j / NY) * bh;
      const sy1 = box.y0 + ((j + 1) / NY) * bh;
      for (let i = 0; i < NX; i++) {
        const sx0 = box.x0 + (i / NX) * bw;
        const sx1 = box.x0 + ((i + 1) / NX) * bw;
        const q00 = grid[j * cols + i];
        const q10 = grid[j * cols + i + 1];
        const q01 = grid[(j + 1) * cols + i];
        const q11 = grid[(j + 1) * cols + i + 1];
        drawTexturedTri(sx0, sy0, sx1, sy0, sx0, sy1, q00, q10, q01);
        drawTexturedTri(sx1, sy1, sx0, sy1, sx1, sy0, q11, q01, q10);
      }
    }
  }

  /**
   * Compute deterministic per-line split plan for opt-in multi-track export ('layers' | 'chunks').
   * Returns null when splitMode is 'none' or line has < 2 separable parts.
   */
  function getLineSplitPlan(line, splitMode) {
    const mode = splitMode || (line && line.splitExport) || 'none';
    if (!line || (mode !== 'layers' && mode !== 'chunks')) return null;
    const units = Array.isArray(line.units) ? line.units : [];
    if (units.length < 2) return null;

    if (mode === 'layers') {
      const bgIdx = new Set();
      const midIdx = new Set();
      const heroIdx = new Set();
      units.forEach((u, idx) => {
        const g = u.layerGroup || 'mid';
        if (g === 'bg') bgIdx.add(idx);
        else if (g === 'hero' || g === 'accent_note') heroIdx.add(idx);
        else midIdx.add(idx);
      });

      const nonEmptyCount = (bgIdx.size > 0 ? 1 : 0) + (midIdx.size > 0 ? 1 : 0) + (heroIdx.size > 0 ? 1 : 0);
      if (nonEmptyCount < 2) {
        // Fallback when all words share 1 semantic layer: promote accent/largest/key word(s) to Foreground ('hero')
        bgIdx.clear(); midIdx.clear(); heroIdx.clear();
        const scored = units.map((u, idx) => ({
          idx,
          score: (u.isAccent ? 1000 : 0) + (u.deco ? -500 : 0) + (u.fs || 0) * 3 + String(u.text || '').length * 8
        })).sort((a, b) => b.score - a.score);
        const heroTake = Math.max(1, Math.min(2, Math.floor(units.length * 0.38)));
        const heroChosen = new Set(scored.slice(0, heroTake).map(s => s.idx));
        units.forEach((_, idx) => {
          if (heroChosen.has(idx)) heroIdx.add(idx);
          else midIdx.add(idx);
        });
      }

      const summarize = idxSet => [...idxSet].map(i => units[i] && units[i].text).filter(Boolean).join(' ').slice(0, 14);
      const parts = [];
      if (bgIdx.size) parts.push({ key: 'bg', label: '背景层', shortTag: 'bg', trackOrder: 0, includeDecos: false, unitIndices: bgIdx, previewText: summarize(bgIdx) });
      if (midIdx.size) parts.push({ key: 'mid', label: '主词层', shortTag: 'mid', trackOrder: 1, includeDecos: true, unitIndices: midIdx, previewText: summarize(midIdx) });
      if (heroIdx.size) parts.push({ key: 'hero', label: '前景层', shortTag: 'hero', trackOrder: 2, includeDecos: false, unitIndices: heroIdx, previewText: summarize(heroIdx) });
      if (parts.length && !parts.some(p => p.includeDecos)) parts[0].includeDecos = true;
      return parts.length >= 2 ? parts : null;
    }

    // mode === 'chunks': split into 2~3 clean visual blocks (by visual rows first, else left-to-right halves/thirds)
    const contentItems = [];
    const decoItems = [];
    let fsSum = 0;
    units.forEach((u, idx) => {
      if (u.deco) decoItems.push({ u, idx });
      else {
        contentItems.push({ u, idx });
        fsSum += (u.fs || 40);
      }
    });
    const baseItems = contentItems.length >= 2 ? contentItems : units.map((u, idx) => ({ u, idx }));
    const avgFs = baseItems.length ? (fsSum / Math.max(1, contentItems.length) || 48) : 48;

    const byY = baseItems.slice().sort((a, b) => a.u.y - b.u.y || a.u.x - b.u.x);
    const rows = [];
    for (const item of byY) {
      const lastRow = rows[rows.length - 1];
      if (!lastRow || Math.abs(item.u.y - lastRow.cy) > Math.max(24, avgFs * 0.55)) {
        rows.push({ cy: item.u.y, items: [item] });
      } else {
        lastRow.items.push(item);
        lastRow.cy = lastRow.items.reduce((s, it) => s + it.u.y, 0) / lastRow.items.length;
      }
    }

    let groups = [];
    if (rows.length >= 2 && rows.length <= 3) {
      groups = rows.map(r => r.items);
    } else if (rows.length > 3) {
      groups = [[], [], []];
      rows.forEach((r, ri) => {
        const gi = Math.min(2, Math.floor((ri * 3) / rows.length));
        groups[gi].push(...r.items);
      });
      groups = groups.filter(g => g.length > 0);
    } else {
      const byX = baseItems.slice().sort((a, b) => a.u.x - b.u.x || a.u.y - b.u.y);
      const k = byX.length >= 6 ? 3 : 2;
      for (let gi = 0; gi < k; gi++) {
        const lo = Math.floor((gi * byX.length) / k);
        const hi = Math.floor(((gi + 1) * byX.length) / k);
        const slice = byX.slice(lo, hi);
        if (slice.length) groups.push(slice);
      }
    }

    if (groups.length < 2) return null;

    if (contentItems.length >= 2 && decoItems.length) {
      const centers = groups.map(g => ({
        x: g.reduce((s, it) => s + it.u.x, 0) / g.length,
        y: g.reduce((s, it) => s + it.u.y, 0) / g.length
      }));
      for (const d of decoItems) {
        let bestGi = 0, bestDist = Infinity;
        for (let gi = 0; gi < centers.length; gi++) {
          const dist = Math.hypot(d.u.x - centers[gi].x, d.u.y - centers[gi].y);
          if (dist < bestDist) { bestDist = dist; bestGi = gi; }
        }
        groups[bestGi].push(d);
      }
    }

    return groups.map((g, gi) => {
      const idxSet = new Set(g.map(it => it.idx));
      const txt = g.filter(it => !it.u.deco).map(it => it.u.text).filter(Boolean).join(' ').slice(0, 14);
      return {
        key: `part${gi + 1}`,
        label: `分块${gi + 1}`,
        shortTag: `p${gi + 1}`,
        trackOrder: gi,
        includeDecos: gi === 0,
        unitIndices: idxSet,
        previewText: txt || `区块${gi + 1}`
      };
    });
  }

  let _lastWordBoxes = [];
  let _lastDecoBoxes = [];

  function getLastWordBoxes() {
    return _lastWordBoxes;
  }

  function getLastDecoBoxes() {
    return _lastDecoBoxes;
  }

  function pointInQuad(px, py, q) {
    if (!q || q.length !== 4) return false;
    let pos = 0, neg = 0;
    for (let i = 0; i < 4; i++) {
      const a = q[i], b = q[(i + 1) % 4];
      const cross = (b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x);
      if (cross > 0) pos++;
      else if (cross < 0) neg++;
      if (pos > 0 && neg > 0) return false;
    }
    return true;
  }

  function hitTestWord(canvasX, canvasY, padPx = 6) {
    for (let i = _lastWordBoxes.length - 1; i >= 0; i--) {
      const b = _lastWordBoxes[i];
      if (!b || !b.aabb) continue;
      if (canvasX < b.aabb.x0 - padPx || canvasX > b.aabb.x1 + padPx || canvasY < b.aabb.y0 - padPx || canvasY > b.aabb.y1 + padPx) continue;
      if (pointInQuad(canvasX, canvasY, b.corners)) return b;
      // Generous fallback for thin punctuation/short words within padded AABB
      if ((b.aabb.x1 - b.aabb.x0) < 42 || (b.aabb.y1 - b.aabb.y0) < 34) return b;
    }
    return null;
  }

  function hitTestDeco(canvasX, canvasY, padPx = 8) {
    for (let i = _lastDecoBoxes.length - 1; i >= 0; i--) {
      const b = _lastDecoBoxes[i];
      if (!b || !b.hitAabb) continue;
      if (canvasX < b.hitAabb.x0 - padPx || canvasX > b.hitAabb.x1 + padPx || canvasY < b.hitAabb.y0 - padPx || canvasY > b.hitAabb.y1 + padPx) continue;
      if (pointInQuad(canvasX, canvasY, b.hitCorners || b.corners)) return b;
      if ((b.hitAabb.x1 - b.hitAabb.x0) < 44 || (b.hitAabb.y1 - b.hitAabb.y0) < 44) return b;
    }
    return null;
  }

  /**
   * Draw one planned line onto ctx at global timestamp t
   * Uses true 3D projective homography ONLY on lines with active perspective enabled!
   */
  function drawLine(ctx, line, plan, t, audio, opts, exitProgress, captureList) {
    if (!hasActivePerspective(line && line.perspective)) {
      drawLineContent(ctx, line, plan, t, audio, opts, exitProgress, captureList, null);
      return;
    }
    const W = plan.width;
    const H = plan.height;
    const { canvas: sCanvas, ctx: sCtx } = getPerspScratch(W, H);
    const { box, dst } = computePerspectiveQuadPx(line, W, H);
    const perspProj = captureList ? { box, proj: makeUnitQuadProjector(dst) } : null;
    drawLineContent(sCtx, line, plan, t, audio, opts, exitProgress, captureList, perspProj);
    drawPerspectiveQuadMesh(ctx, sCanvas, box, dst);
  }

  function drawLineContent(ctx, line, plan, t, audio, opts, exitProgress, captureList, perspProj) {
    const unitFilter = opts && opts.unitFilter ? opts.unitFilter : null;
    const drawDecos = !unitFilter || unitFilter.includeDecos !== false;
    const W = plan.width;
    const H = plan.height;
    const packId = plan.config.fontPack || 'editorial';
    const react = (plan.config.reactivity ?? 0.65);
    const kick = (audio ? audio.kick : 0) * react;
    const drop = (audio ? audio.drop : 0) * react;

    // Determine palette based on chorus takeover (never take over screen on bottom-letterbox lines!)
    const lbZone = line.letterboxZone || null;
    const usePanel = drawDecos && !lbZone && opts.allowBgPanels && line.panel && line.panel !== 'none';
    const textCol = usePanel ? '#0b0b0d' : (line.textColor || '#f4f1ea');
    const accCol = (usePanel && line.panel === 'accent') ? '#f4f1ea' : (line.accentColor || '#ff4d6d');
    const softCol = usePanel ? 'rgba(11,11,13,0.45)' : 'rgba(244,241,234,0.45)';
    const boxBg = usePanel ? '#0b0b0d' : textCol;
    const boxText = usePanel ? (line.panel === 'paper' ? '#efece6' : '#f4f1ea') : '#0b0b0d';

    ctx.save();

    const lineEnterStart = (line.enterStart != null) ? line.enterStart : line.t;
    const lineExitEnd = (line.exitEnd != null) ? line.exitEnd : line.end;

    // Optional chorus background panel takeover
    if (usePanel) {
      const panAlpha = exitProgress > 0
        ? clamp(1 - easeInOutSine(clamp(exitProgress)) * 1.12)
        : clamp((t - lineEnterStart) / 0.22);
      ctx.save();
      ctx.globalAlpha = clamp(panAlpha) * (opts.panelOpacity ?? 0.92);
      ctx.fillStyle = line.panel === 'accent' ? (line.accentColor || '#ff4d6d') : '#efece6';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // Optional Antigravity bespoke original visual motif layer (drawn behind lyrics, honors exitAlpha!)
    const lineCv = line.customVisual || plan.config.customVisual || null;
    if (drawDecos && lineCv && lineCv.motif && lineCv.motif !== 'none') {
      const motifExit = exitProgress > 0 ? clamp(1 - easeInOutSine(clamp(exitProgress)) * 1.15) : 1;
      drawCustomVisualMotif(ctx, lineCv, line, plan, t, audio, motifExit, accCol, textCol);
    }

    // Strict cinema bottom-letterbox hard clip ONLY on bottom-bar-only lines (guarantees ZERO pixel bleed into movie picture;
    // travel-film in-frame / cross-border / dual-bar lines draw cleanly across bars & scenic negative space!)
    const isStrictBottomBar = !!(lbZone && lbZone.clipBottomBar !== false);
    if (isStrictBottomBar) {
      ctx.beginPath();
      ctx.rect(0, lbZone.clipY, W, Math.max(1, lbZone.barH));
      ctx.clip();
    }

    // ---- Virtual Camera Transform (settles cleanly once vocals finish so no lingering drift/shake!) ----
    const lineExitDur = line.exitDur || Math.min(0.26, Math.max(0.08, (line.dur || 1) * 0.17));
    const lineExitStart = Math.max(line.t + 0.08, lineExitEnd - lineExitDur);
    const lineVocalEnd = Math.min(lineExitStart, line.vocalEnd || lineExitStart);
    const vocalSettle = (t <= lineVocalEnd)
      ? (t >= lineExitStart - 0.08 ? clamp((lineExitStart - t) / 0.08) : 1)
      : clamp(1 - (t - lineVocalEnd) / 0.26) * clamp((lineExitStart - t) / 0.10);

    const camMode = plan.config.camera || 'auto';
    const camAmt = clamp((plan.config.camAmount ?? 50) / 50, 0, 1.5);
    let camTx = 0, camTy = 0, camScale = 1, camRot = 0;

    if (lbZone) {
      // Letterbox & Travel-film camera: locked still on calm themes; subtle drift settles cleanly when vocals end
      const isLbStillTheme = ['lb_fade', 'lb_track_expand', 'lb_lens_bloom', 'inkreveal', 'focuspull', 'typefade', 'blurfocus', 'fade'].includes(line.theme);
      if (camMode !== 'off' && camAmt > 0 && !line.isBreak && !isLbStillTheme) {
        const lineAge = Math.max(0, t - line.t);
        const lbActiveSpan = Math.max(0.45, Math.min(line.dur, (lineVocalEnd - line.t) + 0.35));
        const frac = clamp(lineAge / lbActiveSpan);
        const h = hashStr(line.text + '|cam|' + line.id);
        const dir = (h & 1) ? 1 : -1;
        if (isStrictBottomBar) {
          camTx += dir * Math.min(14, W * 0.008) * Math.min(0.8, camAmt) * (frac - 0.5);
          if (kick > 0.12 && vocalSettle > 0.02) {
            camScale *= 1 + Math.min(0.018, 0.012 * kick * Math.min(1, camAmt)) * vocalSettle;
          }
        } else {
          // Gentle travel-film Ken Burns breath inside the 2.39:1 picture frame
          const k = Math.min(0.85, camAmt * 0.6);
          camScale *= 1 + 0.022 * k * frac;
          camTx += dir * Math.min(18, W * 0.010) * k * (frac - 0.5);
          if (kick > 0.14 && vocalSettle > 0.02) {
            camScale *= 1 + Math.min(0.015, 0.010 * kick * k) * vocalSettle;
          }
        }
      }
    } else if (camMode !== 'off' && camAmt > 0 && !line.isBreak) {
      const lineAge = Math.max(0, t - line.t);
      const camActiveSpan = Math.max(0.45, Math.min(line.dur, (lineVocalEnd - line.t) + 0.35));
      const frac = clamp(lineAge / camActiveSpan);
      const h = hashStr(line.text + '|cam|' + line.id);
      const dir = (h & 1) ? 1 : -1;

      if (camMode === 'follow' || (camMode === 'auto' && line.engine === 'kinetic')) {
        // Find active unit being sung & smoothly focus toward it, then zoom out near line end
        const realUnits = line.units.filter(u => !u.deco);
        if (realUnits.length >= 2 && line.dur >= 1.6) {
          let activeU = realUnits[0];
          for (const u of realUnits) if (t >= u.t - 0.1) activeU = u;
          const reveal = clamp((t - (line.end - 0.85)) / 0.65);
          const zoomAmt = 1 + 0.14 * camAmt * (1 - easeInOutCubic(reveal));
          camScale *= zoomAmt;
          const pull = (1 - easeInOutCubic(reveal)) * 0.16 * camAmt;
          camTx += (W / 2 - activeU.x) * pull;
          camTy += (H / 2 - activeU.y) * pull;
        } else {
          // Gentle slow push-in
          camScale *= 1 + 0.045 * camAmt * frac;
        }
      } else if (camMode === 'sport') {
        // Athletic kinetic forward momentum + tight kick punch
        const k = 0.85 * camAmt;
        const enterP = clamp(lineAge / 0.36);
        const e = easeOutExpo(enterP);
        camTx += dir * W * 0.09 * k * (1 - e);
        camScale *= (1 + 0.11 * k * (1 - e)) * (1 + 0.025 * k * frac);
        camRot += -dir * 1.1 * k * (1 - e);
      } else if (camMode === 'breathe') {
        // Ultra-calm meditative slow Ken Burns drift + gentle buoyancy (settles cleanly after vocals finish)
        const k = 0.65 * camAmt;
        camScale *= 1 + 0.036 * k * frac;
        camTx += Math.sin(t * 0.55 + h * 0.01) * W * 0.008 * k * vocalSettle;
        camTy += Math.cos(t * 0.72 + h * 0.01) * H * 0.008 * k * vocalSettle;
      } else if (camMode === 'tiktok' || camMode === 'subtle' || camMode === 'auto') {
        const k = (camMode === 'subtle' ? 0.45 : 0.85) * camAmt;
        const enterP = clamp(lineAge / 0.52);
        const mv = ['whip', 'punch', 'rise', 'dutch'][h % 4];
        if (mv === 'whip') {
          camTx += dir * W * 0.12 * k * (1 - easeOutExpo(enterP));
        } else if (mv === 'punch') {
          camScale *= 1 + 0.16 * k * (1 - easeOutExpo(enterP));
        } else if (mv === 'rise') {
          camTy += H * 0.08 * k * (1 - easeOutExpo(enterP));
        } else {
          camRot += dir * 2.2 * k * frac;
          camScale *= 1 + 0.035 * k * frac;
        }
      }

      // Beat kick punch & drop shake (damped cleanly when vocals settle!)
      const isCalmCam = camMode === 'breathe' || ['blurfocus', 'breeze', 'breathe'].includes(line.theme);
      const kickScale = camMode === 'sport' ? 0.036 : isCalmCam ? 0.004 : (camMode === 'subtle' ? 0.012 : 0.028);
      if (kick > 0.05 && vocalSettle > 0.02) {
        camScale *= 1 + kickScale * kick * camAmt * vocalSettle;
      }
      if (drop > 0.1 && !isCalmCam && vocalSettle > 0.02) {
        const dropK = (camMode === 'subtle' ? 0.35 : 1.0) * vocalSettle;
        camTx += Math.sin(t * 95) * 14 * drop * camAmt * dropK;
        camTy += Math.cos(t * 82) * 10 * drop * camAmt * dropK;
        camScale *= 1 + 0.06 * drop * camAmt * dropK;
      }
    }

    // ---- Line Exit Transform (60fps GPU-clean optical dissolve — zero per-word Gaussian blur readbacks!) ----
    let exitAlpha = 1;
    let exitBlurPx = 0;
    if (exitProgress > 0) {
      const p = clamp(exitProgress);
      const epAlpha = easeInOutSine(p);
      const epMove = easeInOutQuad(p);
      const seamOut = line.seamOut || null;
      exitAlpha = clamp(1 - epAlpha);
      if (lbZone) {
        // Refined cinema/travel exit transitions with matched flow (pure GPU alpha + transform -> silky 60/120fps!)
        const flowDirX = (seamOut && seamOut.flowDx) ? Math.sign(seamOut.flowDx) : 1;
        if (line.theme === 'lb_pan_whip') {
          camTx += flowDirX * Math.min(isStrictBottomBar ? 42 : 76, W * (isStrictBottomBar ? 0.024 : 0.042)) * epMove;
        } else if (line.theme === 'lb_glide') {
          camTx += flowDirX * Math.min(34, W * 0.020) * epMove;
        } else if (line.theme === 'lb_hop' || line.theme === 'lb_bounce' || line.theme === 'lb_mask_rise') {
          camTy -= Math.min(13, lbZone.barH * 0.10) * epMove;
        } else if (line.theme === 'lb_shutter') {
          camScale *= lerp(1, 0.985, epMove);
        } else if (line.theme === 'lb_lens_bloom' || line.theme === 'blurfocus' || line.theme === 'focuspull') {
          if (!opts.livePreview) exitBlurPx = epMove * 6.5;
          camScale *= lerp(1, 1.018, epMove);
        } else if (line.theme === 'lb_track_expand') {
          camScale *= lerp(1, 1.014, epMove);
        } else if (line.theme === 'lb_karaoke_wave') {
          if (!isStrictBottomBar) camTy -= 8 * epMove;
        }
      } else {
        switch (line.theme) {
          case 'zoom':
            camScale *= lerp(1, 1.28, epMove);
            break;
          case 'spin':
            camRot += lerp(0, 14, epMove);
            camScale *= lerp(1, 0.72, epMove);
            break;
          case 'drop':
          case 'gravity':
            camTy += H * 0.16 * epMove;
            break;
          case 'slam':
          case 'dash': {
            const sDir = (seamOut && seamOut.flowDx) ? Math.sign(seamOut.flowDx) : 1;
            camTx += sDir * W * 0.22 * epMove;
            break;
          }
          case 'stutter':
            camScale *= lerp(1, 0.93, epMove);
            break;
          case 'rise':
            camTy -= H * 0.11 * epMove;
            break;
          case 'blurfocus':
          case 'focuspull':
            if (!opts.livePreview) exitBlurPx = epMove * 8.0;
            camScale *= lerp(1, 1.025, epMove);
            break;
          case 'breeze':
            camTx += W * 0.036 * epMove;
            camTy -= H * 0.018 * epMove;
            break;
          case 'breathe':
            camScale *= lerp(1, 1.025, epMove);
            break;
          default:
            if (seamOut && (Math.abs(seamOut.flowDx || 0) > 0.15 || Math.abs(seamOut.flowDy || 0) > 0.15)) {
              camTx += (seamOut.flowDx || 0) * Math.min(26, W * 0.015) * epMove;
              camTy += (seamOut.flowDy || 0) * Math.min(20, H * 0.018) * epMove;
            } else {
              camTy -= H * 0.020 * epMove;
            }
        }
        if (seamOut && (seamOut.mode === 'flow_handoff' || seamOut.mode === 'baton_clean')) {
          if (seamOut.awayDx || seamOut.awayDy) {
            camTx += (seamOut.awayDx || 0) * Math.min(30, W * 0.016) * epMove;
            camTy += (seamOut.awayDy || 0) * Math.min(22, H * 0.020) * epMove;
          }
          camScale *= lerp(1, seamOut.recedeScale || 0.985, epMove);
        }
      }
    }

    if (line.rotateDeg) {
      camRot += Number(line.rotateDeg);
    }

    const pivotX = W / 2;
    const pivotY = isStrictBottomBar ? lbZone.cy : (H / 2);
    ctx.translate(pivotX + camTx, pivotY + camTy);
    if (camRot) ctx.rotate((camRot * Math.PI) / 180);
    if (camScale !== 1) ctx.scale(camScale, camScale);
    ctx.translate(-pivotX, -pivotY);

    // ---- Draw MG Decorations (lines / labels / cursors / brackets / cards / rings / tickers / dots) ----
    // Supports full per-element overrides (drag/scale/rotate/thickness/color/opacity/text/font/glow/zOrder/hide)
    // and optional auto-meta label visibility (default OFF unless enabled globally, per-line, or per-element!)
    const decoOvMap = (line.decoOverrides && typeof line.decoOverrides === 'object') ? line.decoOverrides : null;
    const captureWords = captureList && captureList.words ? captureList.words : (Array.isArray(captureList) ? captureList : null);
    const captureDecos = captureList && captureList.decos ? captureList.decos : null;

    const recordDecoBox = (d, dIdx, cx, cy, bw, bh, rotDeg, extraMeta) => {
      if (!captureDecos || exitProgress > 0.05) return;
      const tm = ctx.getTransform();
      const hw = Math.max(2, bw * 0.5);
      const hh = Math.max(2, bh * 0.5);
      const hitHw = Math.max(12, hw + 5);
      const hitHh = Math.max(12, hh + 5);
      const xformPts = (wHalf, hHalf) => [
        { x: tm.a * (-wHalf) + tm.c * (-hHalf) + tm.e, y: tm.b * (-wHalf) + tm.d * (-hHalf) + tm.f },
        { x: tm.a * (wHalf)  + tm.c * (-hHalf) + tm.e, y: tm.b * (wHalf)  + tm.d * (-hHalf) + tm.f },
        { x: tm.a * (wHalf)  + tm.c * (hHalf)  + tm.e, y: tm.b * (wHalf)  + tm.d * (hHalf)  + tm.f },
        { x: tm.a * (-wHalf) + tm.c * (hHalf)  + tm.e, y: tm.b * (-wHalf) + tm.d * (hHalf)  + tm.f }
      ];
      const projectList = pts => perspProj ? pts.map(pt => {
        const pbw = Math.max(1, perspProj.box.x1 - perspProj.box.x0);
        const pbh = Math.max(1, perspProj.box.y1 - perspProj.box.y0);
        return perspProj.proj((pt.x - perspProj.box.x0) / pbw, (pt.y - perspProj.box.y0) / pbh);
      }) : pts;
      const corners = projectList(xformPts(hw, hh));
      const hitCorners = projectList(xformPts(hitHw, hitHh));
      const cRaw = { x: tm.e, y: tm.f };
      const cPt = perspProj
        ? perspProj.proj(
            (cRaw.x - perspProj.box.x0) / Math.max(1, perspProj.box.x1 - perspProj.box.x0),
            (cRaw.y - perspProj.box.y0) / Math.max(1, perspProj.box.y1 - perspProj.box.y0)
          )
        : cRaw;
      const toAabb = q => ({
        x0: Math.min(q[0].x, q[1].x, q[2].x, q[3].x),
        y0: Math.min(q[0].y, q[1].y, q[2].y, q[3].y),
        x1: Math.max(q[0].x, q[1].x, q[2].x, q[3].x),
        y1: Math.max(q[0].y, q[1].y, q[2].y, q[3].y)
      });
      captureDecos.push({
        kind: 'deco',
        lineId: line.id,
        decoIdx: dIdx,
        type: d.type,
        axis: d.axis || null,
        isMeta: !!d.isMeta,
        isCustom: !!d.isCustom,
        customId: d.customId || null,
        decoLabel: d.decoLabel || d.type,
        cx: cPt.x,
        cy: cPt.y,
        w: bw,
        h: bh,
        rot: rotDeg + camRot,
        corners,
        hitCorners,
        aabb: toAabb(corners),
        hitAabb: toAabb(hitCorners),
        ...extraMeta
      });
    };

    const drawDecosPass = zPass => {
      if (!drawDecos) return;
      const list = line.decos || [];
      for (let i = 0; i < list.length; i++) {
        const d = list[i];
        const dIdx = d.decoIdx != null ? d.decoIdx : i;
        const dOv = decoOvMap ? (decoOvMap[dIdx] || decoOvMap[String(dIdx)] || null) : null;
        if (dOv && dOv.hidden) continue;

        // Auto-generated meta/timecode stamps (e.g. "35MM · SCENE 02 · 02:20.8") are OFF by default!
        const isMetaLabel = d.isMeta != null ? !!d.isMeta : (d.type === 'label' && !d.isCustom);
        if (isMetaLabel) {
          const showMeta = (dOv && typeof dOv.visible === 'boolean')
            ? dOv.visible
            : (typeof line.showMetaLabels === 'boolean' ? line.showMetaLabels : !!plan.config.showMetaLabels);
          if (!showMeta) continue;
        }

        const zOrder = (dOv && Number.isFinite(Number(dOv.zOrder))) ? Number(dOv.zOrder) : (Number(d.zOrder) || 0);
        if (zPass === 'back' && zOrder > 0) continue;
        if (zPass === 'front' && zOrder <= 0) continue;

        const dxPx = dOv ? (Number(dOv.dx) || 0) * W : 0;
        const dyPx = dOv ? (Number(dOv.dy) || 0) * H : 0;
        const scaleX = dOv && Number.isFinite(Number(dOv.scaleX)) && Number(dOv.scaleX) > 0 ? clamp(Number(dOv.scaleX), 0.1, 8.0) : 1;
        const scaleY = dOv && Number.isFinite(Number(dOv.scaleY)) && Number(dOv.scaleY) > 0 ? clamp(Number(dOv.scaleY), 0.1, 8.0) : 1;
        const rotDeg = dOv && Number.isFinite(Number(dOv.rotateDeg)) ? Number(dOv.rotateDeg) : (Number(d.rotateDeg) || 0);
        const customCol = (dOv && typeof dOv.color === 'string' && /^#[0-9a-f]{6}$/i.test(dOv.color.trim())) ? dOv.color.trim() : null;
        const customOp = (dOv && dOv.opacity != null && Number.isFinite(Number(dOv.opacity))) ? clamp(Number(dOv.opacity), 0.05, 1.0) : null;
        const customThick = (dOv && dOv.thickness != null && Number.isFinite(Number(dOv.thickness)) && Number(dOv.thickness) > 0) ? clamp(Number(dOv.thickness), 0.5, 48) : null;
        const customGlow = (dOv && dOv.glowStrength != null && Number.isFinite(Number(dOv.glowStrength))) ? clamp(Number(dOv.glowStrength), 0, 2.5) : 0;
        const hasEdit = !!(dOv && Object.keys(dOv).length);

        const defaultCol = d.colorKind === 'soft' ? softCol : (d.colorKind === 'accent' ? accCol : textCol);
        const effCol = customCol || d.color || defaultCol;
        const dRawT = d.t != null ? Number(d.t) : line.t;
        const dStart = Math.max(lineEnterStart, dRawT);
        const dShift = Math.max(0, dStart - dRawT);
        const dEffDur = Math.max(0.08, Math.min(Math.max(0.08, lineExitStart - dStart), (d.dur != null ? Number(d.dur) : 0.42) - dShift * 0.55));

        if (d.type === 'line') {
          const p = clamp((t - dStart) / Math.max(0.05, dEffDur));
          if (p <= 0) continue;
          const e = easeOutExpo(p);
          const baseW = Number(d.w) || 2;
          const baseH = Number(d.h) || 2;
          let effW = baseW * scaleX;
          let effH = baseH * scaleY;
          if (customThick != null) {
            if (d.axis === 'y') effW = customThick;
            else effH = customThick;
          }
          const cx = d.x + baseW * 0.5 + dxPx;
          const cy = d.y + baseH * 0.5 + dyPx;
          ctx.save();
          ctx.translate(cx, cy);
          if (rotDeg) ctx.rotate((rotDeg * Math.PI) / 180);
          ctx.globalAlpha = exitAlpha * clamp(p * 2.8) * (customOp != null ? customOp : (d.colorKind === 'soft' ? 0.35 : 0.92));
          ctx.fillStyle = effCol;
          if (customGlow > 0.05) {
            ctx.shadowColor = effCol;
            ctx.shadowBlur = 12 * customGlow;
          }
          if (d.axis === 'y') {
            const dh = effH * e;
            const dy = d.origin === 1 ? (effH * 0.5 - dh) : (-effH * 0.5);
            ctx.fillRect(-effW * 0.5, dy, effW, dh);
          } else {
            const dw = effW * e;
            const dx = d.origin === 1 ? (effW * 0.5 - dw) : (-effW * 0.5);
            ctx.fillRect(dx, -effH * 0.5, dw, effH);
          }
          recordDecoBox(d, dIdx, cx, cy, effW, effH, rotDeg, {
            color: effCol, baseW, baseH, thickness: d.axis === 'y' ? effW : effH,
            opacity: customOp != null ? customOp : (d.colorKind === 'soft' ? 0.35 : 0.92),
            hasEdit, zOrder
          });
          ctx.restore();
        } else if (d.type === 'label') {
          const p = clamp((t - dStart) / Math.max(0.08, Math.min(0.35, lineExitStart - dStart)));
          if (p <= 0) continue;
          const effText = (dOv && dOv.text != null) ? String(dOv.text) : String(d.text || '');
          const effFs = Math.max(8, (dOv && Number(dOv.fs) > 0 ? Number(dOv.fs) : (Number(d.fs) || 14)) * ((scaleX + scaleY) * 0.5));
          const effFontFamily = (dOv && dOv.fontFamily) ? String(dOv.fontFamily) : (d.fontFamily || '');
          ctx.save();
          ctx.font = buildCanvasFont('mg-mono', effFs, packId, {
            customFonts: plan.config.customFonts,
            letterSpacingDelta: plan.config.letterSpacingDelta,
            weightOverride: plan.config.fontWeightOverride,
            fontRole: 'mono_code',
            customFontFamily: effFontFamily
          });
          const textW = Math.max(20, ctx.measureText(effText || ' ').width);
          const textH = Math.max(12, effFs * 1.18);
          const slideX = -(1 - easeOutExpo(p)) * 24;
          const cx = d.x + textW * 0.5 + dxPx;
          const cy = d.y + textH * 0.5 + dyPx;
          ctx.translate(cx, cy);
          if (rotDeg) ctx.rotate((rotDeg * Math.PI) / 180);
          ctx.globalAlpha = exitAlpha * (customOp != null ? customOp : 0.78) * easeOutCubic(p);
          ctx.fillStyle = customCol || d.color || softCol;
          if (customGlow > 0.05) {
            ctx.shadowColor = customCol || d.color || accCol;
            ctx.shadowBlur = 10 * customGlow;
          }
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(effText, slideX, 0);
          recordDecoBox(d, dIdx, cx, cy, textW, textH, rotDeg, {
            text: effText, origText: d.text, fs: Math.round(effFs), fontFamily: effFontFamily,
            color: customCol || d.color || softCol,
            opacity: customOp != null ? customOp : 0.78,
            hasEdit, zOrder
          });
          ctx.restore();
        } else if (d.type === 'cursor') {
          if (t < dStart) continue;
          const cFade = clamp((t - dStart) / 0.14);
          const blink = vocalSettle > 0.05 ? ((Math.floor(t * 2.4) % 2 === 0) ? 0.95 : 0.2) : 0.55;
          const effW = (Number(d.w) || 12) * scaleX;
          const effH = (Number(d.h) || 36) * scaleY;
          const cx = d.x + (Number(d.w) || 12) * 0.5 + dxPx;
          const cy = d.y + (Number(d.h) || 36) * 0.5 + dyPx;
          ctx.save();
          ctx.translate(cx, cy);
          if (rotDeg) ctx.rotate((rotDeg * Math.PI) / 180);
          ctx.globalAlpha = exitAlpha * cFade * (customOp != null ? customOp : blink);
          ctx.fillStyle = customCol || accCol;
          if (customGlow > 0.05) { ctx.shadowColor = customCol || accCol; ctx.shadowBlur = 12 * customGlow; }
          ctx.fillRect(-effW * 0.5, -effH * 0.5, effW, effH);
          recordDecoBox(d, dIdx, cx, cy, effW, effH, rotDeg, { color: customCol || accCol, opacity: customOp ?? 0.9, hasEdit, zOrder });
          ctx.restore();
        } else if (d.type === 'brackets') {
          const p = clamp((t - dStart) / Math.max(0.06, dEffDur));
          if (p <= 0) continue;
          const e = easeOutExpo(p);
          const effW = (Number(d.w) || 120) * scaleX;
          const effH = (Number(d.h) || 80) * scaleY;
          const len = (d.len || 28) * Math.min(scaleX, scaleY) * e;
          const lw = customThick != null ? customThick : (d.lw || 3);
          const spread = (1 - e) * 16;
          const bw = effW + spread * 2, bh = effH + spread * 2;
          const bx = -bw * 0.5, by = -bh * 0.5;
          const cx = d.x + (Number(d.w) || 120) * 0.5 + dxPx;
          const cy = d.y + (Number(d.h) || 80) * 0.5 + dyPx;
          ctx.save();
          ctx.translate(cx, cy);
          if (rotDeg) ctx.rotate((rotDeg * Math.PI) / 180);
          ctx.globalAlpha = exitAlpha * (customOp != null ? customOp : (d.colorKind === 'soft' ? 0.55 : 0.92)) * e;
          ctx.strokeStyle = effCol;
          ctx.lineWidth = lw;
          ctx.lineCap = 'square';
          if (customGlow > 0.05) { ctx.shadowColor = effCol; ctx.shadowBlur = 12 * customGlow; }
          ctx.beginPath();
          ctx.moveTo(bx, by + len); ctx.lineTo(bx, by); ctx.lineTo(bx + len, by);
          ctx.moveTo(bx + bw - len, by); ctx.lineTo(bx + bw, by); ctx.lineTo(bx + bw, by + len);
          ctx.moveTo(bx + bw, by + bh - len); ctx.lineTo(bx + bw, by + bh); ctx.lineTo(bx + bw - len, by + bh);
          ctx.moveTo(bx + len, by + bh); ctx.lineTo(bx, by + bh); ctx.lineTo(bx, by + bh - len);
          ctx.stroke();
          recordDecoBox(d, dIdx, cx, cy, effW, effH, rotDeg, { color: effCol, thickness: lw, opacity: customOp ?? 0.9, hasEdit, zOrder });
          ctx.restore();
        } else if (d.type === 'card') {
          const p = clamp((t - dStart) / Math.max(0.06, dEffDur));
          if (p <= 0) continue;
          const e = easeOutExpo(p);
          const effW = (Number(d.w) || 120) * scaleX;
          const effH = (Number(d.h) || 80) * scaleY;
          const cx = d.x + (Number(d.w) || 120) * 0.5 + dxPx;
          const cy = d.y + (Number(d.h) || 80) * 0.5 + dyPx;
          const lw = customThick != null ? customThick : (d.colorKind === 'accent' ? 2.2 : 1.5);
          ctx.save();
          ctx.translate(cx, cy);
          if (rotDeg) ctx.rotate((rotDeg * Math.PI) / 180);
          ctx.globalAlpha = exitAlpha * e * (customOp != null ? customOp : 1);
          if (d.fillAlpha) {
            ctx.fillStyle = customCol ? hexToRgba(customCol, d.fillAlpha) : (usePanel ? `rgba(11,11,13,${d.fillAlpha})` : `rgba(14,16,22,${d.fillAlpha})`);
            ctx.fillRect(-effW * 0.5, -effH * 0.5, effW, effH);
          }
          if (d.strokeAlpha) {
            ctx.strokeStyle = customCol || (d.colorKind === 'accent' ? hexToRgba(accCol, d.strokeAlpha) : (d.colorKind === 'soft' ? softCol : textCol));
            ctx.lineWidth = lw;
            ctx.strokeRect(-effW * 0.5, -effH * 0.5, effW, effH);
          }
          if (d.accentTop) {
            ctx.fillStyle = customCol || accCol;
            ctx.fillRect(-effW * 0.5, -effH * 0.5, effW * e, Math.max(3, H * 0.004));
          }
          recordDecoBox(d, dIdx, cx, cy, effW, effH, rotDeg, { color: effCol, thickness: lw, opacity: customOp ?? 1, hasEdit, zOrder });
          ctx.restore();
        } else if (d.type === 'ring') {
          const p = clamp((t - dStart) / Math.max(0.10, dEffDur));
          if (p <= 0 || p >= 1) continue;
          const e = easeOutCubic(p);
          const avgS = (scaleX + scaleY) * 0.5;
          const rad = lerp(d.r0 || 20, d.r1 || 200, e) * avgS;
          const ringAlpha = Math.sin(p * Math.PI) * (customOp != null ? customOp : (d.colorKind === 'accent' ? 0.55 : 0.30));
          const cx = d.x + dxPx;
          const cy = d.y + dyPx;
          const lw = customThick != null ? customThick : (d.lw || 1.4);
          ctx.save();
          ctx.translate(cx, cy);
          if (rotDeg) ctx.rotate((rotDeg * Math.PI) / 180);
          ctx.globalAlpha = exitAlpha * ringAlpha;
          ctx.strokeStyle = effCol;
          ctx.lineWidth = lw;
          if (customGlow > 0.05) { ctx.shadowColor = effCol; ctx.shadowBlur = 12 * customGlow; }
          ctx.beginPath();
          ctx.arc(0, 0, Math.max(2, rad), 0, Math.PI * 2);
          ctx.stroke();
          recordDecoBox(d, dIdx, cx, cy, rad * 2, rad * 2, rotDeg, { color: effCol, thickness: lw, opacity: customOp ?? 0.55, hasEdit, zOrder });
          ctx.restore();
        } else if (d.type === 'ticker') {
          const p = clamp((t - dStart) / Math.max(0.08, Math.min(0.35, lineExitStart - dStart)));
          if (p <= 0) continue;
          const effText = (dOv && dOv.text != null) ? String(dOv.text) : (d.text || 'PACE /// ');
          const effFs = Math.max(10, (dOv && Number(dOv.fs) > 0 ? Number(dOv.fs) : (d.fs || 20)) * ((scaleX + scaleY) * 0.5));
          const effFontFamily = (dOv && dOv.fontFamily) ? String(dOv.fontFamily) : '';
          const cy = d.y + dyPx;
          const cx = W * 0.5 + dxPx;
          ctx.save();
          ctx.translate(cx, cy);
          if (rotDeg) ctx.rotate((rotDeg * Math.PI) / 180);
          ctx.globalAlpha = exitAlpha * (customOp != null ? customOp : (d.op ?? 0.28)) * easeOutCubic(p);
          ctx.font = buildCanvasFont('mg-mono', effFs, packId, {
            customFonts: plan.config.customFonts,
            letterSpacingDelta: plan.config.letterSpacingDelta,
            weightOverride: plan.config.fontWeightOverride,
            fontRole: 'mono_code',
            customFontFamily: effFontFamily
          });
          ctx.fillStyle = customCol || textCol;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          const chunkW = Math.max(120, ctx.measureText(effText).width);
          const scrollElapsed = Math.max(0, Math.min(t, lineVocalEnd + 0.15) - dStart);
          const shift = ((scrollElapsed * (d.speed || 120) * (d.dir || -1)) % chunkW + chunkW) % chunkW;
          for (let tx = -W * 0.6 - chunkW + shift; tx < W * 0.6 + chunkW; tx += chunkW) {
            ctx.fillText(effText, tx, 0);
          }
          recordDecoBox(d, dIdx, cx, cy, W * 0.92, effFs * 1.4, rotDeg, {
            text: effText, origText: d.text, fs: Math.round(effFs), fontFamily: effFontFamily,
            color: customCol || textCol, opacity: customOp ?? (d.op ?? 0.28), hasEdit, zOrder
          });
          ctx.restore();
        } else if (d.type === 'dot') {
          if (t < dStart) continue;
          const dotFade = clamp((t - dStart) / 0.14);
          const pulse = 0.55 + 0.45 * Math.sin((t - dStart) * 6.0) * vocalSettle;
          const rad = Math.max(2, (d.r || 5) * ((scaleX + scaleY) * 0.5));
          const cx = d.x + dxPx;
          const cy = d.y + dyPx;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.globalAlpha = exitAlpha * dotFade * (customOp != null ? customOp : pulse);
          ctx.fillStyle = effCol;
          ctx.shadowColor = hexToRgba(effCol, 0.75);
          ctx.shadowBlur = customGlow > 0 ? 12 * customGlow : 10;
          ctx.beginPath();
          ctx.arc(0, 0, rad, 0, Math.PI * 2);
          ctx.fill();
          recordDecoBox(d, dIdx, cx, cy, rad * 2, rad * 2, 0, { color: effCol, opacity: customOp ?? 0.9, hasEdit, zOrder });
          ctx.restore();
        }
      }
    };

    drawDecosPass('back');

    // Effective visual polish knobs (inherit global when line override is null)
    const lineOpacityMul = Number.isFinite(Number(line.opacity)) ? clamp(Number(line.opacity), 0.1, 1.0) : 1.0;
    const effGlowMul = clamp(line.glowStrength != null ? Number(line.glowStrength) : (plan.config.glowStrength != null ? Number(plan.config.glowStrength) : 1.0), 0, 2.5);
    const effShadowMul = clamp(line.shadowStrength != null ? Number(line.shadowStrength) : (plan.config.shadowStrength != null ? Number(plan.config.shadowStrength) : 1.0), 0, 2.5);
    const effStrokePx = Math.max(0, Math.min(12, line.strokeWidth != null ? Number(line.strokeWidth) : (plan.config.strokeWidth != null ? Number(plan.config.strokeWidth) : 0)));
    const effStrokeColor = plan.config.strokeColor || '#000000';
    const resScale = Math.max(0.6, Math.min(2.0, W / 1920));

    // ---- Draw Every Lyric Unit (strictly bottom -> top semantic layer + per-word zOrder, cached once per line!) ----
    let orderedUnits = line._orderedUnits;
    if (!orderedUnits) {
      orderedUnits = line.units.map((u, idx) => { u._origIdx = idx; return u; })
        .sort((a, b) => ((LAYER_Z[a.layerGroup] ?? 1) + (a.wordZ || 0) * 4) - ((LAYER_Z[b.layerGroup] ?? 1) + (b.wordZ || 0) * 4));
      line._orderedUnits = orderedUnits;
    }
    const effLsDelta = (plan.config.letterSpacingDelta || 0) + (line.letterSpacing || 0);
    for (const u of orderedUnits) {
      if (u.hidden) continue;
      if (unitFilter && unitFilter.unitIndices && !unitFilter.unitIndices.has(u._origIdx)) continue;
      // Strict LRC line-start timing: word 0 starts strictly at lineEnterStart (L.t);
      // subsequent words use a subtle <=50ms micro-lead strictly >= L.t so animations stay silky & never start early!
      const isFirstWord = (!u.deco && u.ids && u.ids.includes(0));
      const lead = isFirstWord ? 0 : Math.min(0.05, u.mg ? (u.mg.lead ?? 0.05) : (u.entryDur * 0.18));
      const rawStart = u.t - lead;
      const tStart = Math.max(lineEnterStart, rawStart);
      if (t < tStart - 0.001) continue;
      const maxEffDur = Math.max(0.08, lineExitStart - tStart);
      const effEntryDur = Math.max(0.08, Math.min(maxEffDur, u.entryDur));
      const rawP = clamp((t - tStart) / effEntryDur);
      if (rawP <= 0.0005 && t <= tStart && !u.carried) continue;
      const unitLsDelta = effLsDelta + (u.wordLetterSpacing || 0);
      const unitWeight = u.wordWeight || plan.config.fontWeightOverride;
      let rc = u._rc;
      if (!rc || rc.lsDelta !== unitLsDelta || rc.packId !== packId || rc.weight !== unitWeight) {
        const unitFontOpts = {
          customFonts: plan.config.customFonts,
          letterSpacingDelta: unitLsDelta,
          weightOverride: unitWeight,
          fontRole: u.fontRole,
          customFontFamily: u.customFontFamily || line.fontFamily || ''
        };
        const spec = getFontSpec(u.font, packId, unitFontOpts);
        const disp = u.displayText || formatDisplayText(u.text, u.font, packId, unitFontOpts);
        const isCJK = CJK_RE.test(disp);
        rc = {
          lsDelta: unitLsDelta,
          weight: unitWeight,
          packId,
          spec,
          disp,
          isCJK,
          stretchX: isCJK ? Math.max(0.94, spec.stretch) : spec.stretch,
          fontStr: buildCanvasFont(u.font, u.fs, packId, unitFontOpts),
          floatPhase: (hashStr(u.uid || u.text) % 628) / 100
        };
        u._rc = rc;
      }
      const { spec, disp, isCJK, stretchX, fontStr, floatPhase } = rc;

      // Active sung word highlight & word FX (smooth 65ms illumination ramp across vocal attack!)
      let isSung = t >= u.t - 0.03;
      let sungMix = clamp((t - (u.t - 0.035)) / 0.065);
      let isHot = false;
      let wfx = { dx: 0, dy: 0, sx: 1, sy: 1, rot: 0, alphaMul: 1, glitchAmt: 0, neonBoost: 0 };
      if (!u.deco && u.unitWords && u.unitWords.length) {
        const lastW = u.unitWords[u.unitWords.length - 1];
        const firstW = u.unitWords[0];
        isSung = t >= firstW.t - 0.03;
        sungMix = clamp((t - (firstW.t - 0.035)) / 0.065);
        isHot = t >= firstW.t - 0.02 && t < (lastW.nextT || line.end);
        const fxOriginT = u.wordFxExplicit ? Math.min(firstW.t, u.t) : firstW.t;
        if (u.fx && t >= fxOriginT - 0.02) {
          const wordAvail = Math.max(0.12, Math.min(lastW.nextT || lineExitStart, lineExitStart) - fxOriginT);
          wfx = computeWordFxTransform(u.fx, Math.max(0, t - fxOriginT), wordAvail);
        }
      } else if (u.deco && u.wordFxExplicit && u.fx && t >= u.t - 0.02) {
        wfx = computeWordFxTransform(u.fx, Math.max(0, t - u.t), Math.max(0.16, lineExitStart - u.t));
      }

      // Compute position, scale, rotation, skew, alpha, clip, blur & special athletic/calm FX
      let x = u.x, y = u.y, rot = u.r || 0, sx = 1, sy = 1, skewX = u.baseSkewX || 0;
      let alpha = u.op * exitAlpha * wfx.alphaMul * lineOpacityMul;
      let clipMode = null;
      let clipP = rawP;
      let mgBarP = null;
      let mgFillP = null;
      let mgHlP = null;
      let blurPx = exitBlurPx;
      let flashOutline = false;
      let flashAccent = false;
      let dashTrailDir = 0;
      let extraSpecLs = 0;
      let calmGlowBoost = false;

      if (u.mg) {
        const k = u.mg.kind;
        if (k === 'up') {
          const e = easeOutExpo(rawP);
          y = u.y + (1 - e) * u.h * 1.05;
          clipMode = 'box';
        } else if (k === 'side') {
          const e = easeOutExpo(rawP);
          x = u.x - (1 - e) * u.w * 1.05 * u.mg.dir;
          clipMode = 'box';
        } else if (k === 'slam') {
          const e = easeOutBack(rawP, 1.35);
          x = u.x - (1 - e) * Math.max(u.w, W * 0.25) * u.mg.dir;
          alpha *= rawP > 0 ? 1 : 0;
        } else if (k === 'pop') {
          const e = easeOutExpo(rawP);
          sx = sy = lerp(1.35, 1, e);
          alpha *= clamp(rawP * 3);
        } else if (k === 'fadeup') {
          const e = easeOutExpo(rawP);
          y = u.y + (1 - e) * u.h * 0.25;
          alpha *= e;
        } else if (k === 'cut') {
          const e = easeOutExpo(rawP);
          sx = sy = lerp(1.08, 1, e);
          alpha *= rawP > 0 ? 1 : 0;
        } else if (k === 'stutter') {
          // Smooth high-energy athletic elastic punch (replaces choppy 4-step stop-motion!)
          const e = easeOutBack(rawP, 1.55);
          sx = sy = lerp(1.22, 1.0, e);
          alpha *= clamp(rawP * 3.8);
          if (rawP > 0.02 && rawP < 0.24) flashAccent = true;
        } else if (k === 'dash') {
          const e = easeOutExpo(rawP);
          x = u.x - (1 - e) * W * 0.34 * u.mg.dir;
          skewX += (1 - e) * -0.44 * u.mg.dir;
          alpha *= clamp(rawP * 3.5);
          if (rawP < 0.85) dashTrailDir = u.mg.dir;
        } else if (k === 'mist') {
          const e = easeOutCubic(rawP);
          y = u.y + (1 - e) * u.h * 0.14;
          sx = sy = lerp(0.97, 1, e);
          alpha *= e;
          blurPx = Math.max(blurPx, (1 - e) * 9.5);
        } else if (k === 'curtain') {
          const e = easeOutCubic(rawP);
          y = u.y + (1 - e) * u.h * 0.24;
          clipMode = 'curtain';
          clipP = e;
          alpha *= clamp(e * 1.35);
        } else if (k === 'bar') {
          mgBarP = rawP;
          clipMode = 'box';
          const b = clamp(rawP * 2 - 1);
          x = u.x - (1 - easeOutExpo(b)) * u.w * 0.14 * u.mg.dir;
          alpha *= b > 0 ? 1 : 0;
        } else if (k === 'fill') {
          const effFillDur = Math.max(0.10, Math.min(u.mg.fillDur || 0.35, Math.max(0.10, lineExitStart - u.t)));
          mgFillP = clamp((t - u.t) / effFillDur);
        } else if (k === 'lb_still') {
          // Pure cinema stillness: responsive ease-out optical fade + micro tracking settle right on L.t!
          const e = easeOutCubic(rawP);
          alpha *= e;
          extraSpecLs = (1 - e) * 0.025;
        } else if (k === 'lb_track_expand') {
          // Viral travel-film signature: smooth ease-out letter-spacing expansion right from L.t!
          const e = easeOutCubic(rawP);
          alpha *= clamp(e * 1.15);
          sx = sy = lerp(0.97, 1.0, e);
          if (!u.verticalCJK) extraSpecLs = lerp(-0.065, 0, e);
          blurPx = Math.max(blurPx, (1 - e) * 5.2);
        } else if (k === 'lb_lens_bloom') {
          // Vintage anamorphic golden-hour rack focus + translucent halation bloom right from L.t!
          const e = easeOutCubic(rawP);
          alpha *= clamp(e * 1.15);
          sx = sy = lerp(1.045, 1.0, e);
          y = u.y + (1 - e) * Math.min(6, u.h * 0.10);
          blurPx = Math.max(blurPx, (1 - e) * 13.5);
          calmGlowBoost = true;
        } else if (k === 'lb_mask_rise') {
          // Crisp track-matte baseline reveal: glides smoothly upward out of an invisible horizontal film edge!
          const e = easeOutExpo(rawP);
          y = u.y + (1 - e) * Math.min(u.h * 1.05, 48);
          if (rawP < 0.99) clipMode = 'box';
          alpha *= clamp(rawP * 2.4);
        } else if (k === 'lb_pan_whip') {
          // Sam Kolder / travel-vlog match-cut whip pan: exponential horizontal sweep + subtle velocity streak & skew!
          const e = easeOutExpo(rawP);
          const whipDist = Math.min(W * 0.13, Math.max(64, u.w * 0.65));
          x = u.x - (1 - e) * whipDist * (u.mg.dir || 1);
          skewX += (1 - e) * -0.24 * (u.mg.dir || 1);
          sx = lerp(1.09, 1.0, e);
          alpha *= clamp(rawP * 3.0);
          if (rawP < 0.72) dashTrailDir = u.mg.dir || 1;
        } else if (k === 'lb_karaoke_wave') {
          // Sunlit karaoke luminosity wave: quiet cinema silver until sung, then catches a silky float wave + warm glow (clamped to word slot!)
          const e = easeOutCubic(rawP);
          y = u.y + (1 - e) * Math.min(10, u.h * 0.22);
          alpha *= e;
          if (!u.deco && u.unitWords && u.unitWords.length) {
            const w0 = u.unitWords[0];
            const wEnd = Math.min(u.unitWords[u.unitWords.length - 1].nextT || lineExitStart, lineExitStart);
            const span = Math.max(0.12, Math.min(0.56, Math.max(0.08, wEnd - w0.t) * 0.92 + 0.04));
            const dtW = t - w0.t;
            if (dtW >= -0.04 && dtW < span - 0.04) {
              const hp = clamp((dtW + 0.04) / span);
              const wave = Math.sin(hp * Math.PI);
              const lift = Math.min(12, (u.mg.lbHopPx || 11) * 0.78);
              y -= wave * lift;
              sx *= 1 + wave * (u.isAccent ? 0.055 : 0.032);
              sy *= 1 + wave * (u.isAccent ? 0.055 : 0.032);
              calmGlowBoost = true;
            }
          }
        } else if (k === 'lb_shutter') {
          // 35mm optical gate quick reveal: smooth exponential exposure snap (replaces jerky 3-step freeze!)
          const e = easeOutExpo(rawP);
          alpha *= clamp(e * 1.25);
          sx = sy = lerp(1.045, 1.0, e);
          y = u.y + (1 - e) * Math.min(6, u.h * 0.12);
          if (rawP > 0.02 && rawP < 0.22) {
            if (u.isAccent) flashAccent = true;
            else calmGlowBoost = true;
          }
          if (u.mg.lbActiveHop && !u.deco && u.unitWords && u.unitWords.length) {
            const w0 = u.unitWords[0];
            const wEnd = Math.min(u.unitWords[u.unitWords.length - 1].nextT || lineExitStart, lineExitStart);
            const span = Math.max(0.10, Math.min(0.28, Math.max(0.08, wEnd - w0.t) * 0.92 + 0.02));
            const dtW = t - w0.t;
            if (dtW >= -0.02 && dtW < span - 0.02) {
              const hp = clamp((dtW + 0.02) / span);
              const snapArc = Math.sin(hp * Math.PI);
              y -= snapArc * Math.min(10, (u.mg.lbHopPx || 10) * 0.62);
            }
          }
        } else if (k === 'lb_typefade') {
          // Delicate sequential narrative subtitle reveal inside bottom black bar
          const e = easeOutCubic(rawP);
          y = u.y + (1 - e) * Math.min(7, u.h * 0.14);
          alpha *= e;
        } else if (k === 'lb_glide') {
          // Crisp horizontal film-rail glide along the bottom black bar
          const e = easeOutExpo(rawP);
          const glideDist = Math.min(W * 0.048, Math.max(20, u.w * 0.26));
          x = u.x - (1 - e) * glideDist * (u.mg.dir || 1);
          alpha *= clamp(rawP * 2.4);
          if (u.mg.lbActiveHop && !u.deco && u.unitWords && u.unitWords.length) {
            const w0 = u.unitWords[0];
            const wEnd = Math.min(u.unitWords[u.unitWords.length - 1].nextT || lineExitStart, lineExitStart);
            const span = Math.max(0.10, Math.min(0.38, Math.max(0.08, wEnd - w0.t) * 0.92 + 0.02));
            const dtW = t - w0.t;
            if (dtW >= -0.02 && dtW < span - 0.02) {
              const hp = clamp((dtW + 0.02) / span);
              const arc = Math.sin(Math.pow(hp, 0.78) * Math.PI) * (1 - hp * 0.45);
              y -= arc * Math.min(10, (u.mg.lbHopPx || 10) * 0.60);
            }
          }
        } else if (k === 'lb_hop') {
          // Rhythmic word-level spring hop strictly inside the bottom black bar (clamped to word vocal slot!)
          const hopPx = u.mg.lbHopPx || Math.min(18, u.h * 0.40);
          const e = easeOutBack(rawP, 1.45);
          y = u.y + (1 - e) * hopPx * 0.92;
          const ramp = clamp(rawP * 1.45);
          sx = lerp(0.95, 1, ramp);
          sy = lerp(1.06, 1, ramp);
          alpha *= clamp(rawP * 2.8);
          if (u.mg.lbActiveHop && !u.deco && u.unitWords && u.unitWords.length) {
            const w0 = u.unitWords[0];
            const wEnd = Math.min(u.unitWords[u.unitWords.length - 1].nextT || lineExitStart, lineExitStart);
            const span = Math.max(0.12, Math.min(0.44, Math.max(0.08, wEnd - w0.t) * 0.92 + 0.02));
            const dtW = t - w0.t;
            if (dtW >= -0.02 && dtW < span - 0.02) {
              const hp = clamp((dtW + 0.02) / span);
              const arc = Math.sin(Math.pow(hp, 0.72) * Math.PI) * Math.pow(1 - hp * 0.42, 1.15);
              y -= arc * hopPx * (u.isAccent ? 1.14 : 0.86);
              const popS = 1 + arc * (u.isAccent ? 0.075 : 0.042);
              sx *= popS;
              sy *= popS;
            }
          }
        } else if (k === 'lb_bounce') {
          // Lively narrative climax elastic bounce strictly bounded inside the bottom black bar (clamped to word vocal slot!)
          const hopPx = u.mg.lbHopPx || Math.min(20, u.h * 0.46);
          const e = easeOutElasticSoft(rawP);
          y = u.y + (1 - e) * hopPx * 1.02;
          const stretchPhase = rawP < 0.42 ? Math.sin((rawP / 0.42) * Math.PI) : 0;
          sx = 1 - stretchPhase * 0.065;
          sy = 1 + stretchPhase * 0.095;
          alpha *= clamp(rawP * 3.2);
          if (u.mg.lbActiveHop && !u.deco && u.unitWords && u.unitWords.length) {
            const w0 = u.unitWords[0];
            const wEnd = Math.min(u.unitWords[u.unitWords.length - 1].nextT || lineExitStart, lineExitStart);
            const span = Math.max(0.12, Math.min(0.48, Math.max(0.08, wEnd - w0.t) * 0.92 + 0.02));
            const dtW = t - w0.t;
            if (dtW >= -0.02 && dtW < span - 0.02) {
              const hp = clamp((dtW + 0.02) / span);
              const arc = Math.sin(Math.pow(hp, 0.64) * Math.PI) * Math.pow(1 - hp * 0.34, 1.1);
              y -= arc * hopPx * (u.isAccent ? 1.20 : 0.90);
              const popS = 1 + arc * (u.isAccent ? 0.09 : 0.048);
              sx *= popS;
              sy *= popS;
            }
          }
          if (u.mg.punch && rawP >= 1 && kick > 0.08 && vocalSettle > 0.02) {
            y -= Math.min(hopPx * 0.42, kick * 9) * vocalSettle;
            sx *= 1 + 0.038 * kick * vocalSettle;
            sy *= 1 + 0.038 * kick * vocalSettle;
          }
        }
        if (u.mg.hl) {
          const effHlDur = Math.max(0.10, Math.min(0.32, Math.max(0.10, lineExitStart - (u.t - 0.05))));
          mgHlP = easeOutExpo(clamp((t - u.t + 0.05) / effHlDur));
        }
        if (u.mg.lbKaraokeDim && !u.deco) {
          alpha *= lerp(0.54, 1.0, easeOutCubic(sungMix));
        }
        if (u.mg.punch && rawP >= 1 && kick > 0.05 && k !== 'lb_bounce' && vocalSettle > 0.02) {
          sx *= 1 + (lbZone ? 0.028 : 0.045) * kick * vocalSettle;
          sy *= 1 + (lbZone ? 0.028 : 0.045) * kick * vocalSettle;
        }
      } else {
        // Kinetic entrance animation
        const e = getEasing(u.carried ? 'fade' : line.theme, rawP);
        const fr = u.from || { x: u.x, y: u.y, r: u.r || 0, sx: 1, sy: 1, alpha: 0 };
        x = lerp(fr.x, u.x, e);
        y = lerp(fr.y, u.y, e);
        rot = lerp(fr.r ?? rot, u.r || 0, e);
        sx = lerp(fr.sx ?? fr.s ?? 1, 1, e);
        sy = lerp(fr.sy ?? fr.s ?? 1, 1, e);
        if (fr.skewX) skewX += lerp(fr.skewX, 0, e);
        if (fr.clip) {
          clipMode = fr.clip;
          clipP = fr.clip === 'curtain' ? easeOutCubic(rawP) : easeOutExpo(rawP);
        }
        if (fr.stutter && rawP < 1) {
          // Smooth crisp micro-punch pulse (zero stair-step freeze!)
          const punch = Math.sin(rawP * Math.PI) * (1 - rawP);
          sx *= 1 + 0.06 * punch;
          sy *= 1 - 0.04 * punch;
        }
        if (fr.dashTrail && rawP < 0.88) {
          dashTrailDir = fr.x < u.x ? 1 : -1;
        }
        if (fr.flashCut && rawP > 0.02 && rawP < 0.46) {
          const tick = Math.floor(rawP * 14) % 3;
          if (tick === 0) flashOutline = true;
          else if (tick === 1) flashAccent = true;
        }
        if (fr.blurFrom && rawP < 0.99) {
          blurPx = Math.max(blurPx, (1 - e) * fr.blurFrom);
        }
        if (fr.trackSettle && rawP < 0.99) {
          extraSpecLs = (1 - e) * fr.trackSettle;
        }
        if (fr.softGlow) {
          calmGlowBoost = true;
        }
        if (fr.alpha === 0) {
          const alphaRamp = (fr.blurFrom || fr.softGlow || fr.ambientFloat) ? 1.35 : 2.4;
          alpha *= clamp(rawP * alphaRamp);
        }
        if (fr.collide && rawP < 0.99) {
          // Overshoot impact squash around 45%
          if (rawP > 0.35 && rawP < 0.65) {
            const p = Math.sin(((rawP - 0.35) / 0.3) * Math.PI);
            sx *= 1 - 0.22 * p;
            sy *= 1 + 0.22 * p;
          }
        }
        // Smooth karaoke illumination right on the sung syllable (eliminates jarring 1-frame dim->bright pop!)
        if (!u.deco && !u.carried) {
          const dimBase = (fr.blurFrom || fr.softGlow || fr.ambientFloat) ? 0.65 : 0.42;
          alpha *= lerp(dimBase, 1.0, easeOutCubic(sungMix));
        }
      }

      // Per-unit soft-focus mist boost (for Mist layout even if paired with fade/rise)
      if (u.softBlur && rawP < 0.99) {
        blurPx = Math.max(blurPx, (1 - easeInOutCubic(rawP)) * 8.5);
      }

      // Continuous living ambient motion for Calm / Breeze / Breathe styles (settles smoothly when vocals end!)
      const frRef = u.from || {};
      const ambMode = u.ambient || (frRef.ambientFloat ? 'float' : (frRef.ambientBreathe ? 'breathe' : ''));
      if (ambMode === 'float' && vocalSettle > 0.01) {
        y += Math.sin(t * 1.45 + floatPhase) * Math.min(10, u.fs * 0.055) * vocalSettle;
        x += Math.cos(t * 0.95 + floatPhase) * Math.min(7, u.fs * 0.035) * vocalSettle;
      } else if (ambMode === 'breathe' && vocalSettle > 0.01) {
        const bWave = Math.sin(Math.max(0, t - u.t) * 1.55) * vocalSettle;
        sx *= 1 + bWave * 0.015;
        sy *= 1 + bWave * 0.015;
      }

      // Apply Word FX offsets (damped strictly inside bottom black bar for letterbox lines!)
      if (lbZone) {
        const isStillUnit = !!(u.mg && u.mg.lbStill);
        if (!isStillUnit) {
          x += clamp(wfx.dx, -0.18, 0.18) * u.fs;
          y += clamp(wfx.dy, -0.22, 0.22) * u.fs;
          sx *= clamp(wfx.sx, 0.90, 1.12);
          sy *= clamp(wfx.sy, 0.90, 1.12);
          rot += clamp(wfx.rot, -3.5, 3.5);
        }
      } else {
        x += wfx.dx * u.fs;
        y += wfx.dy * u.fs;
        sx *= wfx.sx;
        sy *= wfx.sy;
        rot += wfx.rot;
      }

      // Mirror flip
      if (u.isMirror) sy *= -1;

      ctx.save();

      // MG mask box clip (in un-moved target coordinates)
      if (clipMode === 'box') {
        const padX = u.fs * 0.22, padY = u.fs * 0.22;
        ctx.translate(u.x, u.y);
        if (u.r) ctx.rotate((u.r * Math.PI) / 180);
        ctx.beginPath();
        ctx.rect(-u.w / 2 - padX, -u.h / 2 - padY, u.w + padX * 2, u.h + padY * 2);
        ctx.clip();
        if (u.r) ctx.rotate((-u.r * Math.PI) / 180);
        ctx.translate(-u.x, -u.y);
      }

      // Apply transform around unit center
      ctx.translate(x, y);
      if (rot) ctx.rotate((rot * Math.PI) / 180);
      if (skewX) ctx.transform(1, 0, skewX, 1, 0, 0);

      // Compute optional per-word 3D perspective geometry once per frame (zero overhead on flat words!)
      const hasWord3D = hasActivePerspective(u.wordPerspective);
      const word3DGeom = hasWord3D ? computeWordLocalPerspQuad(u, u.wordPerspective, sx, sy) : null;

      // Capture exact live screen-space quad for direct canvas word selection & 3D corner dragging
      if (captureWords && u.wordIdx != null && exitProgress <= 0.05) {
        const tm = ctx.getTransform();
        const hw = Math.max(12, (u.w * Math.abs(sx)) * 0.5);
        const hh = Math.max(12, (u.h * Math.abs(sy)) * 0.5);
        const localQuad = word3DGeom ? word3DGeom.textDst : [
          { x: -hw, y: -hh },
          { x: hw, y: -hh },
          { x: hw, y: hh },
          { x: -hw, y: hh }
        ];
        const rawCorners = localQuad.map(pt => ({
          x: tm.a * pt.x + tm.c * pt.y + tm.e,
          y: tm.b * pt.x + tm.d * pt.y + tm.f
        }));
        const corners = perspProj
          ? rawCorners.map(pt => {
              const bw = Math.max(1, perspProj.box.x1 - perspProj.box.x0);
              const bh = Math.max(1, perspProj.box.y1 - perspProj.box.y0);
              return perspProj.proj((pt.x - perspProj.box.x0) / bw, (pt.y - perspProj.box.y0) / bh);
            })
          : rawCorners;
        const cCenterRaw = { x: tm.e, y: tm.f };
        const cCenter = perspProj
          ? perspProj.proj(
              (cCenterRaw.x - perspProj.box.x0) / Math.max(1, perspProj.box.x1 - perspProj.box.x0),
              (cCenterRaw.y - perspProj.box.y0) / Math.max(1, perspProj.box.y1 - perspProj.box.y0)
            )
          : cCenterRaw;
        captureWords.push({
          lineId: line.id,
          wordIdx: u.wordIdx,
          isDecoText: !!u.deco,
          uid: u.uid,
          text: u.text,
          cx: cCenter.x,
          cy: cCenter.y,
          w: u.w * Math.abs(sx),
          h: u.h * Math.abs(sy),
          hw,
          hh,
          rot: rot + camRot,
          tm: { a: tm.a, b: tm.b, c: tm.c, d: tm.d, e: tm.e, f: tm.f },
          hasWord3D,
          normQuad: word3DGeom ? word3DGeom.normQuad : [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }],
          corners,
          aabb: {
            x0: Math.min(corners[0].x, corners[1].x, corners[2].x, corners[3].x),
            y0: Math.min(corners[0].y, corners[1].y, corners[2].y, corners[3].y),
            x1: Math.max(corners[0].x, corners[1].x, corners[2].x, corners[3].x),
            y1: Math.max(corners[0].y, corners[1].y, corners[2].y, corners[3].y)
          },
          hasWordEdit: !!u.hasWordEdit,
          wordTimeEdited: !!u.wordTimeEdited,
          timeUnlocked: !!u.timeUnlocked,
          origT: u.origT != null ? u.origT : u.t,
          t: u.t,
          isAccent: !!u.isAccent,
          isOutline: !!u.isOutline,
          fs: u.fs
        });
      }

      // Per-word static blur override
      const uStyle = u.wordStyle || null;
      if (uStyle && uStyle.blurPx > 0) {
        blurPx = Math.max(blurPx, uStyle.blurPx);
      }

      // If this word has active 3D perspective, route glyph drawing into a tiny word scratch canvas then warp!
      const outCtx = ctx;
      let wordScratch = null;
      if (hasWord3D && word3DGeom) {
        wordScratch = getWordPerspScratch(word3DGeom.srcW, word3DGeom.srcH);
        ctx = wordScratch.ctx;
        ctx.save();
        ctx.translate(word3DGeom.srcW * 0.5, word3DGeom.srcH * 0.5);
      }

      // Kinetic & Editorial clip reveals (wipe / rise / split / iris / curtain)
      if (clipMode && clipMode !== 'box' && clipP < 0.995) {
        const bw = u.w * 1.25, bh = u.h * 1.45;
        ctx.beginPath();
        if (clipMode === 'wipe' || clipMode === 'curtain') {
          ctx.rect(-bw / 2, -bh / 2, bw * clipP, bh);
        } else if (clipMode === 'rise') {
          const ch = bh * clipP;
          ctx.rect(-bw / 2, bh / 2 - ch, bw, ch);
        } else if (clipMode === 'split') {
          const cw = bw * clipP;
          ctx.rect(-cw / 2, -bh / 2, cw, bh);
        } else if (clipMode === 'iris') {
          const rad = Math.hypot(bw / 2, bh / 2) * clipP;
          ctx.arc(0, 0, Math.max(0.5, rad), 0, Math.PI * 2);
        }
        ctx.clip();
      }

      // Performance: avoid expensive per-word ctx.filter Gaussian blur readbacks during real-time 60fps preview!
      // Animated optical focus-pull renders smoothly via GPU-fast halo bloom in live preview, while export keeps full blur.
      const hasStaticWordBlur = !!(uStyle && uStyle.blurPx > 0);
      const useRealBlur = (!opts.livePreview || hasStaticWordBlur) && blurPx >= 0.85 && typeof ctx.filter === 'string';
      if (useRealBlur) {
        ctx.filter = `blur(${Math.min(20, Math.round(blurPx * 2) / 2).toFixed(1)}px)`;
      } else if (opts.livePreview && blurPx >= 1.2) {
        calmGlowBoost = true;
      }

      // Draw MG Marker Highlighter behind word
      if (mgHlP != null && mgHlP > 0.005) {
        ctx.save();
        ctx.globalAlpha = exitAlpha * 0.92;
        ctx.fillStyle = accCol;
        const hw = (u.w + u.fs * 0.16) * mgHlP;
        const hh = u.h * 0.88;
        ctx.fillRect(-u.w / 2 - u.fs * 0.08, -hh / 2, hw, hh);
        ctx.restore();
      }

      // Draw MG Solid Stamp Box behind word
      if (u.mg && u.mg.box) {
        ctx.save();
        ctx.globalAlpha = clamp(alpha);
        ctx.scale(sx, sy);
        ctx.fillStyle = u.mg.boxAccent ? accCol : boxBg;
        const bw = u.w + u.fs * 0.34;
        const bh = u.h + u.fs * 0.2;
        ctx.fillRect(-bw / 2, -bh / 2, bw, bh);
        ctx.restore();
      }

      // Draw Per-Word Background Pill / Highlight / Underline decoration
      if (uStyle && uStyle.bgPill && uStyle.bgPill !== 'none') {
        const pillMode = uStyle.bgPill;
        const pillCol = uStyle.bgPillColor || (pillMode === 'solid' ? textCol : accCol);
        const padX = u.fs * 0.24;
        const padY = u.fs * 0.12;
        const pw = u.w + padX * 2;
        const ph = u.h + padY * 2;
        const rad = Math.min(18, u.fs * 0.18);
        ctx.save();
        ctx.globalAlpha = clamp(alpha * (pillMode === 'highlight' ? 0.78 : 0.94));
        ctx.scale(sx, sy);
        if (pillMode === 'underline') {
          const barH = Math.max(4, u.fs * 0.085);
          ctx.fillStyle = pillCol;
          ctx.fillRect(-u.w * 0.52, u.h * 0.40, u.w * 1.04, barH);
        } else if (pillMode === 'highlight') {
          ctx.fillStyle = pillCol;
          ctx.transform(1, 0, -0.18, 1, 0, 0);
          ctx.fillRect(-pw * 0.5, -u.h * 0.36, pw, u.h * 0.78);
        } else {
          ctx.beginPath();
          if (typeof ctx.roundRect === 'function') ctx.roundRect(-pw / 2, -ph / 2, pw, ph, rad);
          else ctx.rect(-pw / 2, -ph / 2, pw, ph);
          if (pillMode === 'outline') {
            ctx.strokeStyle = pillCol;
            ctx.lineWidth = Math.max(2, u.fs * 0.036);
            ctx.stroke();
          } else {
            ctx.fillStyle = pillCol;
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // Setup typography
      ctx.scale(sx * stretchX, sy);
      ctx.font = fontStr;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const pillForcesContrast = !!(uStyle && (uStyle.bgPill === 'solid' || uStyle.bgPill === 'accent') && !u.wordColor);
      const mainColor = u.wordColor
        ? u.wordColor
        : pillForcesContrast
          ? '#0b0b0d'
          : ((u.mg && u.mg.box)
              ? boxText
              : ((u.isAccent || flashAccent) ? accCol : textCol));
      const effectiveSpec = (extraSpecLs || u.verticalCJK)
        ? { ...spec, ls: (spec.ls || 0) + extraSpecLs, verticalCJK: !!u.verticalCJK }
        : spec;
      const effectiveOutline = u.isOutline || flashOutline;
      const uGlowMul = (uStyle && uStyle.glowStrength != null) ? clamp(uStyle.glowStrength, 0, 2.5) : effGlowMul;
      const uGlowCol = (uStyle && uStyle.glowColor) ? uStyle.glowColor : (u.wordColor || (u.isAccent ? accCol : textCol));
      const uShadowMul = (uStyle && uStyle.shadowStrength != null) ? clamp(uStyle.shadowStrength, 0, 2.5) : effShadowMul;
      const uStrokePx = (uStyle && uStyle.strokeWidth != null) ? clamp(uStyle.strokeWidth, 0, 12) : effStrokePx;
      const uStrokeColor = (uStyle && uStyle.strokeColor) ? uStyle.strokeColor : effStrokeColor;

      // Refined readability drop shadow / tasteful active glow / calm bloom / neon flicker
      const isBlackMatte = opts.bgMode === 'black';
      let activeShadow = null;
      if (wfx.neonBoost > 0 && !u.isGhost && !usePanel) {
        activeShadow = {
          color: hexToRgba(uGlowCol, clamp(0.75 * wfx.neonBoost, 0, 0.96)),
          blur: Math.max(10, u.fs * 0.24 * wfx.neonBoost),
          ox: 0,
          oy: 0
        };
      } else if (calmGlowBoost && !u.isGhost && !usePanel && uGlowMul > 0.02) {
        const bloomPulse = 0.70 + 0.30 * Math.sin(t * 1.8);
        activeShadow = {
          color: hexToRgba(uGlowCol, clamp(0.36 * bloomPulse * uGlowMul, 0, 0.82)),
          blur: Math.max(5, u.fs * 0.16 * bloomPulse * uGlowMul),
          ox: 0,
          oy: 0
        };
      } else if (isHot && !u.isGhost && !usePanel && uGlowMul > 0.02) {
        activeShadow = {
          color: hexToRgba(uGlowCol, clamp(0.42 * uGlowMul, 0, 0.85)),
          blur: Math.max(4, u.fs * (0.085 + (audio ? audio.mid : 0.25) * 0.065) * uGlowMul),
          ox: 0,
          oy: 0
        };
      } else if (!u.isGhost && !usePanel && uGlowMul > 1.08) {
        // Explicit user glow boost shows clean neon bloom on steady words
        const boost = uGlowMul - 0.90;
        activeShadow = {
          color: hexToRgba(uGlowCol, clamp(0.38 * boost, 0, 0.88)),
          blur: Math.max(6, u.fs * 0.14 * boost),
          ox: 0,
          oy: 0
        };
      } else if (plan.config.videoReadability && !isBlackMatte && !u.isGhost && !usePanel && uShadowMul > 0.02) {
        // Clean cinema-grade soft drop shadow (subtle & crisp, zero grey soot halo)
        activeShadow = {
          color: `rgba(0,0,0,${clamp(0.44 * uShadowMul, 0, 0.78).toFixed(2)})`,
          blur: Math.max(3, u.fs * 0.072 * uShadowMul),
          ox: 0,
          oy: Math.max(1.5, u.fs * 0.024 * Math.min(1.5, uShadowMul))
        };
      }
      if (activeShadow) {
        ctx.shadowColor = activeShadow.color;
        ctx.shadowBlur = activeShadow.blur;
        ctx.shadowOffsetX = activeShadow.ox;
        ctx.shadowOffsetY = activeShadow.oy;
      }

      // Glitch chromatic RGB split channels behind word when glitch FX is active
      if (wfx.glitchAmt > 0.05) {
        const shift = Math.max(2, u.fs * 0.055 * wfx.glitchAmt);
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0)';
        ctx.shadowBlur = 0;
        ctx.globalAlpha = clamp(alpha * 0.72 * wfx.glitchAmt);
        ctx.fillStyle = '#00f5ff';
        drawSpacedText(ctx, disp, -shift, -shift * 0.25, effectiveSpec, u.fs, 'fill');
        ctx.fillStyle = '#ff2a6d';
        drawSpacedText(ctx, disp, shift, shift * 0.25, effectiveSpec, u.fs, 'fill');
        ctx.restore();
      }

      // Athletic speed-dash velocity echo trails during rapid entry
      if (dashTrailDir && rawP > 0.04 && rawP < 0.86) {
        const trailDecay = 1 - rawP / 0.86;
        for (const stepIdx of [2, 1]) {
          ctx.save();
          ctx.globalAlpha = clamp(alpha * 0.22 * trailDecay / stepIdx);
          ctx.lineWidth = Math.max(1.5, u.fs * 0.018);
          ctx.strokeStyle = accCol;
          drawSpacedText(ctx, disp, -dashTrailDir * stepIdx * u.fs * 0.28 * trailDecay, 0, effectiveSpec, u.fs, 'stroke');
          ctx.restore();
        }
      }

      // Letter-by-letter cascade / wave / soft narrative typefade support
      if (!u.mg && u.from && u.from.letters && rawP < 1) {
        const chars = [...disp];
        const isSoftType = u.from.letters === 'typefade';
        const lsPx = Math.abs(Number(effectiveSpec.ls || 0)) >= 0.004 ? Number(effectiveSpec.ls) * u.fs : 0;
        const widths = chars.map(ch => ctx.measureText(ch).width);
        const totalW = widths.reduce((a, b) => a + b, 0) + lsPx * Math.max(0, chars.length - 1);
        let lx = -totalW / 2;
        for (let ci = 0; ci < chars.length; ci++) {
          const delay = isSoftType
            ? (ci / Math.max(1, chars.length)) * Math.min(0.42, u.entryDur * 0.55)
            : (ci % 14) * 0.032;
          const durC = isSoftType ? 0.34 : 0.42;
          const cp = clamp((t - (u.t - (isSoftType ? 0.16 : 0.12) + delay)) / durC);
          if (cp <= 0) { lx += widths[ci] + lsPx; continue; }
          const ce = isSoftType ? easeOutCubic(cp) : easeOutBack(cp, 1.45);
          ctx.save();
          const midX = lx + widths[ci] / 2;
          if (u.from.letters === 'cascade') {
            ctx.translate(midX, lerp(-u.fs * 0.65, 0, ce));
            ctx.rotate((lerp(-14, 0, ce) * Math.PI) / 180);
          } else if (isSoftType) {
            ctx.translate(midX, lerp(u.fs * 0.18, 0, ce));
          } else {
            ctx.translate(midX, lerp(u.fs * 0.5, 0, ce));
            const cs = lerp(0.55, 1, ce);
            ctx.scale(cs, cs);
          }
          ctx.globalAlpha = clamp(alpha * (isSoftType ? ce : clamp(cp * 2.5)));
          if (effectiveOutline) {
            ctx.lineWidth = Math.max(1.8, u.fs * 0.022);
            ctx.strokeStyle = mainColor;
            ctx.strokeText(chars[ci], 0, 0);
          } else {
            ctx.fillStyle = mainColor;
            ctx.fillText(chars[ci], 0, 0);
          }
          ctx.restore();
          lx += widths[ci] + lsPx;
        }
      } else if (mgFillP != null) {
        // MG Outline -> Left-to-right solid fill
        ctx.globalAlpha = clamp(exitAlpha * u.op);
        ctx.lineWidth = Math.max(1.8, u.fs * 0.022);
        ctx.strokeStyle = textCol;
        drawSpacedText(ctx, disp, 0, 0, effectiveSpec, u.fs, 'stroke');

        if (mgFillP > 0.005) {
          ctx.save();
          const unstretchedW = u.w / stretchX;
          ctx.beginPath();
          ctx.rect(-unstretchedW * 0.55, -u.h * 0.8, unstretchedW * 1.1 * mgFillP, u.h * 1.6);
          ctx.clip();
          ctx.fillStyle = u.isAccent ? accCol : textCol;
          drawSpacedText(ctx, disp, 0, 0, effectiveSpec, u.fs, 'fill');
          ctx.restore();
        }
      } else {
        ctx.globalAlpha = clamp(alpha);
        if (effectiveOutline) {
          ctx.lineWidth = Math.max(1.6, u.fs * (u.isGhost ? 0.015 : 0.022));
          ctx.strokeStyle = mainColor;
          drawSpacedText(ctx, disp, 0, 0, effectiveSpec, u.fs, 'stroke');
        } else {
          // Only draw stroke when user explicitly sets strokeWidth > 0 (NEVER force black WordArt outlines!)
          if (uStrokePx > 0.05 && !(u.mg && u.mg.box)) {
            ctx.lineWidth = Math.max(1.2, uStrokePx * 2 * resScale);
            ctx.strokeStyle = uStrokeColor;
            ctx.lineJoin = 'round';
            ctx.miterLimit = 2;
            drawSpacedText(ctx, disp, 0, 0, effectiveSpec, u.fs, 'stroke');
            // Avoid double-casting glow/shadow on fill pass after stroked pass
            ctx.shadowColor = 'rgba(0,0,0,0)';
            ctx.shadowBlur = 0;
            ctx.shadowOffsetX = 0;
            ctx.shadowOffsetY = 0;
          }
          ctx.fillStyle = mainColor;
          drawSpacedText(ctx, disp, 0, 0, effectiveSpec, u.fs, 'fill');
        }
      }

      if (useRealBlur) ctx.filter = 'none';
      if (wordScratch && word3DGeom) {
        ctx.restore();
        ctx = outCtx;
        drawPerspectiveQuadMesh(
          ctx,
          wordScratch.canvas,
          { x0: 0, y0: 0, x1: word3DGeom.srcW, y1: word3DGeom.srcH },
          word3DGeom.paddedDst
        );
      }
      ctx.restore();

      // MG Bar Reveal sweep bar drawn OVER the text slot
      if (mgBarP != null && mgBarP > 0 && mgBarP < 1) {
        ctx.save();
        ctx.translate(u.x, u.y);
        if (u.r) ctx.rotate((u.r * Math.PI) / 180);
        const a = clamp(mgBarP * 2);
        const b = clamp(mgBarP * 2 - 1);
        const bw = u.w + u.fs * 0.16;
        const bh = u.h + u.fs * 0.12;
        ctx.fillStyle = accCol;
        ctx.globalAlpha = exitAlpha;
        if (a < 1) {
          const wNow = bw * easeOutExpo(a);
          ctx.fillRect(-bw / 2, -bh / 2, wNow, bh);
        } else {
          const wNow = bw * (1 - easeOutExpo(b));
          ctx.fillRect(bw / 2 - wNow, -bh / 2, wNow, bh);
        }
        ctx.restore();
      }
    }

    // Draw foreground-ordered layout elements (zOrder > 0) above lyric text!
    drawDecosPass('front');

    ctx.restore();
  }

  /**
   * Render one complete deterministic frame at timestamp `t` (in seconds)
   */
  function renderFrame(ctx, plan, t, options) {
    const opts = Object.assign({
      bgMode: 'dark',           // 'transparent' | 'checker' | 'dark' | 'black' | 'green' | 'video' | 'live'
      videoEl: null,
      liveSourceMode: 'window', // 'window' | 'draft'
      liveCaptureImg: null,
      liveCaptureDim: 0.12,
      audio: null,
      showSafeGuides: false,
      allowBgPanels: false,
      panelOpacity: 0.92,
      onlyLineId: null          // When set, isolates rendering strictly to one lyric line (for per-line clip export!)
    }, options);

    const W = plan.width;
    const H = plan.height;
    const audio = opts.audio ? opts.audio.sampleAt(t) : { low: 0.2, mid: 0.3, high: 0.2, tot: 0.3, kick: 0, drop: 0 };

    // Pre-locate active line(s) using choreographed [enterStart, exitEnd] bounds (100% parity across preview, export & clips!)
    //  - Same-zone / letterbox lines (baton_clean) & silent gaps (clean): at most 1 line active -> ZERO messy overlap!
    //  - Disjoint back-to-back kinetic lines (choreographed_relay): brief ~0.08-0.11s spatial relay (prev receding underneath, cur emerging on top!)
    //  - Every line reaches exitAlpha=0 strictly BY exitEnd <= line.end -> ZERO post-vocal overhang!
    const lines = plan.lines || [];
    const getEnterStart = ln => (ln && ln.enterStart != null) ? ln.enterStart : ((ln && ln.t) || 0);
    const getExitEnd = ln => (ln && ln.exitEnd != null) ? ln.exitEnd : ((ln && ln.end) || 0);
    const getExitDur = ln => (ln && ln.exitDur) ? ln.exitDur : Math.min(0.26, Math.max(0.08, ((ln && ln.dur) || 1) * 0.17));

    const activeIndices = [];
    if (opts.onlyLineId != null) {
      if (!plan._lineIndexById) {
        const map = new Map();
        for (let i = 0; i < lines.length; i++) map.set(lines[i].id, i);
        plan._lineIndexById = map;
      }
      const idx = plan._lineIndexById.has(opts.onlyLineId) ? plan._lineIndexById.get(opts.onlyLineId) : -1;
      if (idx >= 0) {
        const target = lines[idx];
        if (t >= getEnterStart(target) && t < getExitEnd(target)) activeIndices.push(idx);
      }
    } else {
      for (let i = 0; i < lines.length; i++) {
        const L = lines[i];
        if ((!L.units || !L.units.length) && (!L.decos || !L.decos.length)) continue;
        if (t >= getEnterStart(L) && t < getExitEnd(L)) {
          activeIndices.push(i);
          if (activeIndices.length >= 2) break;
        }
      }
    }
    const curIdx = activeIndices.length ? activeIndices[activeIndices.length - 1] : -1;
    const activeLine = curIdx >= 0 ? lines[curIdx] : null;

    // 1. Clear / Background
    ctx.clearRect(0, 0, W, H);
    if (opts.bgMode === 'black') {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, W, H);
    } else if (opts.bgMode === 'green') {
      ctx.fillStyle = '#00ff00';
      ctx.fillRect(0, 0, W, H);
    } else if (opts.bgMode === 'dark') {
      ctx.fillStyle = '#09090d';
      ctx.fillRect(0, 0, W, H);
      // Soft reactive radial spotlight behind lyrics (like original Wallpaper Engine)
      const rad = Math.max(W, H) * (0.58 + audio.low * 0.12);
      const g = ctx.createRadialGradient(W * 0.5, H * 0.46, 0, W * 0.5, H * 0.46, rad);
      const a0 = 0.22 + audio.low * 0.16 + audio.kick * 0.18;
      g.addColorStop(0, hexToRgba(plan.config.accentColor || '#ff4d6d', Math.min(0.65, a0)));
      g.addColorStop(0.45, hexToRgba(plan.config.accentColor || '#ff4d6d', Math.min(0.28, a0 * 0.4)));
      g.addColorStop(1, 'rgba(9,9,13,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      // Render authentic 2.35:1 / 2.39:1 top & bottom black bars ONLY when the global layout is letterbox
      // OR the currently visible line is a letterbox layout (never bleed black bars onto kinetic shots!)
      const isLbFrame = isLetterboxLayout && (isLetterboxLayout(plan.config.layout) || !!(activeLine && activeLine.letterboxZone));
      if (isLbFrame && getCinemaLetterboxZone && W / Math.max(1, H) < 2.05) {
        const z = getCinemaLetterboxZone(W, H, plan.config.safeVerticalUI);
        ctx.save();
        ctx.fillStyle = '#000000';
        if (W >= H * 0.95) ctx.fillRect(0, 0, W, z.barH);
        ctx.fillRect(0, z.clipY, W, z.barH);
        ctx.strokeStyle = 'rgba(255,255,255,0.11)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        if (W >= H * 0.95) {
          ctx.moveTo(0, z.barH + 0.5); ctx.lineTo(W, z.barH + 0.5);
        }
        ctx.moveTo(0, z.clipY - 0.5); ctx.lineTo(W, z.clipY - 0.5);
        ctx.stroke();
        ctx.restore();
      }
    } else if (opts.bgMode === 'video' && opts.videoEl && opts.videoEl.readyState >= 2) {
      // Cover-fit video into canvas
      const vw = opts.videoEl.videoWidth || W;
      const vh = opts.videoEl.videoHeight || H;
      const sc = Math.max(W / vw, H / vh);
      const dw = vw * sc, dh = vh * sc;
      ctx.drawImage(opts.videoEl, (W - dw) / 2, (H - dh) / 2, dw, dh);
      if (plan.config.videoDim > 0) {
        ctx.fillStyle = `rgba(0,0,0,${clamp(plan.config.videoDim)})`;
        ctx.fillRect(0, 0, W, H);
      }
    } else if (opts.bgMode === 'live') {
      if (opts.liveSourceMode === 'draft' && global.KLDraftPreview) {
        global.KLDraftPreview.drawToCanvas(ctx, W, H, t, opts.liveCaptureDim);
      } else {
        ctx.fillStyle = '#09090d';
        ctx.fillRect(0, 0, W, H);
        const img = opts.liveCaptureImg;
        if (img && (img.width || img.naturalWidth)) {
          const iw = img.width || img.naturalWidth;
          const ih = img.height || img.naturalHeight;
          // If aspect matches closely (<=10%), fill edge-to-edge cleanly; otherwise contain so zero MV framing is cropped!
          const arRatio = (iw / Math.max(1, ih)) / (W / Math.max(1, H));
          const sc = (arRatio >= 0.90 && arRatio <= 1.11)
            ? Math.max(W / iw, H / ih)
            : Math.min(W / iw, H / ih);
          const dw = iw * sc, dh = ih * sc;
          ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
          const dim = clamp(Number(opts.liveCaptureDim ?? 0.12), 0, 0.75);
          if (dim > 0.005) {
            ctx.fillStyle = `rgba(0,0,0,${dim.toFixed(2)})`;
            ctx.fillRect(0, 0, W, H);
          }
        } else {
          ctx.save();
          ctx.fillStyle = 'rgba(148,163,184,0.72)';
          ctx.font = `600 ${Math.round(Math.min(W, H) * 0.028)}px "Microsoft YaHei UI", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('📡 请点上方「📷 抓拍一次」「📡 持续捕获」或切到「📂 草稿同步」预览剪映画面', W / 2, H * 0.46);
          ctx.fillStyle = 'rgba(100,116,139,0.78)';
          ctx.font = `500 ${Math.round(Math.min(W, H) * 0.019)}px "Microsoft YaHei UI", sans-serif`;
          ctx.fillText('仅用于幕布排版参考，导出视频或草稿时自动隐藏 · 支持「🎯 自动定位」精准对齐播放器', W / 2, H * 0.53);
          ctx.restore();
        }
      }
    } else if (opts.bgMode === 'checker') {
      const sz = Math.max(16, Math.round(Math.min(W, H) / 36));
      ctx.fillStyle = getCheckerPattern(ctx, sz) || '#18181f';
      ctx.fillRect(0, 0, W, H);
    }

    // 2. Render active line(s) (skip expensive per-word getTransform hit capture during active 60fps playback!)
    const captureList = (opts.onlyLineId == null && opts.bgMode !== 'transparent' && !opts.skipHitCapture) ? { words: [], decos: [] } : null;
    const computeExitP = ln => {
      if (!ln) return 0;
      const eEnd = getExitEnd(ln);
      const eDur = getExitDur(ln);
      const eStart = Math.max(ln.t + 0.05, eEnd - eDur);
      return t > eStart ? clamp((t - eStart) / Math.max(0.05, eEnd - eStart)) : 0;
    };
    if (opts.onlyLineId != null) {
      // Isolated single-line clip mode: uses exact same [enterStart, exitEnd] bounds as live preview!
      if (curIdx >= 0) {
        const target = lines[curIdx];
        drawLine(ctx, target, plan, t, audio, opts, computeExitP(target), null);
      }
    } else {
      for (let ai = 0; ai < activeIndices.length; ai++) {
        const idx = activeIndices[ai];
        const ln = lines[idx];
        // Only capture interactive canvas hitboxes from the foreground active line
        const isFront = (ai === activeIndices.length - 1);
        drawLine(ctx, ln, plan, t, audio, opts, computeExitP(ln), isFront ? captureList : null);
      }
    }
    if (captureList) {
      _lastWordBoxes = captureList.words;
      _lastDecoBoxes = captureList.decos;
    }

    // 3. Optional UI / Cinema safe zone guide (preview only!)
    if (opts.showSafeGuides) {
      ctx.save();
      ctx.strokeStyle = 'rgba(0, 229, 255, 0.35)';
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 8]);
      if (plan.isPortrait) {
        ctx.strokeRect(W * 0.04, H * 0.10, W * 0.92, H * 0.72);
        ctx.fillStyle = 'rgba(0, 229, 255, 0.06)';
        ctx.fillRect(0, H * 0.82, W, H * 0.18); // bottom caption UI zone
        ctx.fillRect(W * 0.86, H * 0.48, W * 0.14, H * 0.34); // right icon bar
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(0, 229, 255, 0.65)';
        ctx.font = '600 22px "Microsoft YaHei UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('抖音 / 视频号 底部文案避让区（导出隐藏）', W / 2, H * 0.91);
      } else {
        // Action-safe (94%) & Title-safe (88%) cinema guides for 16:9 / 2.39:1 / 4:3 / 1:1
        const showLbGuide = isLetterboxLayout && (isLetterboxLayout(plan.config.layout) || (curIdx >= 0 && lines[curIdx] && lines[curIdx].letterboxZone));
        if (showLbGuide && getCinemaLetterboxZone) {
          const z = getCinemaLetterboxZone(W, H, plan.config.safeVerticalUI);
          ctx.fillStyle = 'rgba(251, 191, 36, 0.08)';
          ctx.fillRect(0, z.clipY, W, H - z.clipY);
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.62)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          if (W / Math.max(1, H) < 2.05) {
            ctx.moveTo(0, z.barH); ctx.lineTo(W, z.barH);
          }
          ctx.moveTo(0, z.clipY); ctx.lineTo(W, z.clipY);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = 'rgba(251, 191, 36, 0.82)';
          ctx.font = '600 17px "Microsoft YaHei UI", sans-serif';
          ctx.textAlign = 'right';
          ctx.fillText(
            (curIdx >= 0 && lines[curIdx] && lines[curIdx].letterboxZone && lines[curIdx].letterboxZone.inFrameTravel)
              ? '2.35:1 / 2.39:1 电影黑边旅拍参考框（黑边+画内，导出自动隐藏参考线）'
              : '2.35:1 / 2.39:1 电影下方黑边歌词区（导出自动隐藏参考线）',
            W * 0.96, z.clipY - 10
          );
        } else {
          ctx.strokeRect(W * 0.05, H * 0.06, W * 0.90, H * 0.88);
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.30)';
          ctx.strokeRect(W * 0.08, H * 0.10, W * 0.84, H * 0.80);
          ctx.setLineDash([]);
          ctx.fillStyle = 'rgba(0, 229, 255, 0.62)';
          ctx.font = '600 18px "Microsoft YaHei UI", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(plan.isCinema ? '2.39:1 电影宽银幕字幕安全区（导出隐藏）' : '横屏字幕安全区辅助线（导出隐藏）', W / 2, H * 0.96);
        }
      }
      ctx.restore();
    }

    return curIdx;
  }

  global.KLRenderer = {
    renderFrame,
    registerWordFx,
    getLastWordBoxes,
    getLastDecoBoxes,
    hitTestWord,
    hitTestDeco,
    hexToRgba,
    hasActivePerspective,
    getLinePerspectiveSourceBox,
    computePerspectiveQuadPx,
    computeWordLocalPerspQuad,
    makeUnitQuadProjector,
    getLineSplitPlan
  };
})(window);
