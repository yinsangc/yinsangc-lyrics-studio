/**
 * Yinsangc Lyrics Studio — Jianying Draft Timeline & Bound Video Preview Synchronizer
 * Renders plaintext draft video/photo timelines, draft-bound original/proxy videos,
 * or Jianying 12.0.0 encrypted draft high-res cover references strictly for preview
 * (NEVER burned into exported lyric videos!).
 */
(function (global) {
  'use strict';

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  const state = {
    draftName: '',
    mode: 'none',        // 'none' | 'timeline' | 'bound_video' | 'encrypted' | 'empty'
    isEncrypted: false,
    notice: '',
    canvasW: 1920,
    canvasH: 1080,
    durationSec: 0,
    clips: [],
    coverImg: null,
    boundVideoUrl: '',
    boundVideoPath: '',
    videoPool: new Map(), // mediaUrl -> { el, lastUsed }
    photoPool: new Map(), // mediaUrl -> HTMLImageElement
    onFrameCb: null,
    lastSyncT: -1
  };

  function releaseMediaPools() {
    for (const entry of state.videoPool.values()) {
      try {
        entry.el.pause();
        entry.el.removeAttribute('src');
        entry.el.load();
      } catch {}
    }
    state.videoPool.clear();
    state.photoPool.clear();
    state.coverImg = null;
  }

  function ensurePhoto(url) {
    if (!url) return null;
    if (state.photoPool.has(url)) return state.photoPool.get(url);
    const img = new Image();
    img.onload = () => { if (state.onFrameCb) state.onFrameCb(); };
    img.src = url;
    state.photoPool.set(url, img);
    return img;
  }

  function ensureVideo(url) {
    if (!url) return null;
    if (state.videoPool.has(url)) {
      const e = state.videoPool.get(url);
      e.lastUsed = Date.now();
      return e.el;
    }
    // Keep at most 4 active video elements to prevent decoder bloat
    if (state.videoPool.size >= 4) {
      let oldestKey = null, oldestTs = Infinity;
      for (const [k, v] of state.videoPool.entries()) {
        if (v.lastUsed < oldestTs) { oldestTs = v.lastUsed; oldestKey = k; }
      }
      if (oldestKey) {
        const old = state.videoPool.get(oldestKey);
        try { old.el.pause(); old.el.removeAttribute('src'); old.el.load(); } catch {}
        state.videoPool.delete(oldestKey);
      }
    }
    const el = document.createElement('video');
    el.muted = true;
    el.playsInline = true;
    el.preload = 'auto';
    el.addEventListener('loadeddata', () => { if (state.onFrameCb) state.onFrameCb(); });
    el.addEventListener('seeked', () => { if (state.onFrameCb) state.onFrameCb(); });
    el.src = url;
    state.videoPool.set(url, { el, lastUsed: Date.now() });
    return el;
  }

  async function loadDraft(draftName, onFrameCb) {
    if (onFrameCb) state.onFrameCb = onFrameCb;
    releaseMediaPools();
    state.draftName = draftName || '';
    state.mode = 'none';
    state.clips = [];
    state.notice = '';
    state.boundVideoUrl = '';
    state.boundVideoPath = '';
    if (!draftName) return { ok: false, error: '未选择草稿' };

    const resp = await fetch(`/api/drafts/timeline?draft=${encodeURIComponent(draftName)}&_t=${Date.now()}`, { cache: 'no-store' });
    const data = await resp.json();
    if (!data || !data.ok) {
      state.notice = (data && data.error) || '加载草稿失败';
      return data || { ok: false, error: state.notice };
    }

    state.mode = data.mode || 'empty';
    state.isEncrypted = !!data.isEncrypted;
    state.notice = data.notice || '';
    state.canvasW = Number(data.canvasWidth) || 1920;
    state.canvasH = Number(data.canvasHeight) || 1080;
    state.durationSec = Number(data.durationSec) || 0;
    state.clips = Array.isArray(data.clips) ? data.clips.filter(c => c && c.exists && c.mediaUrl) : [];
    state.boundVideoUrl = data.boundVideoUrl || '';
    state.boundVideoPath = data.boundVideo || '';

    if (data.coverUrl) {
      state.coverImg = ensurePhoto(data.coverUrl);
    }
    if (state.mode === 'bound_video' && state.boundVideoUrl) {
      ensureVideo(state.boundVideoUrl);
    } else if (state.mode === 'timeline' && state.clips.length) {
      const first = state.clips[0];
      if (first.type === 'photo') ensurePhoto(first.mediaUrl);
      else ensureVideo(first.mediaUrl);
    }
    if (state.onFrameCb) state.onFrameCb();
    return data;
  }

  function getActiveClipsAt(t) {
    if (state.mode !== 'timeline' || !state.clips.length) return [];
    const active = [];
    for (const c of state.clips) {
      if (t >= c.targetStart - 0.01 && t < c.targetStart + c.targetDur + 0.01) {
        active.push(c);
      }
    }
    active.sort((a, b) => (a.trackIndex || 0) - (b.trackIndex || 0));
    return active;
  }

  function syncVideoElement(el, targetSec, speed, isPlaying) {
    if (!el || el.readyState < 1) return;
    const dur = isFinite(el.duration) && el.duration > 0 ? el.duration : 99999;
    const clampedT = clamp(targetSec, 0, Math.max(0, dur - 0.04));
    const rate = clamp(Number(speed) || 1.0, 0.25, 4.0);
    if (Math.abs((el.playbackRate || 1) - rate) > 0.02) {
      try { el.playbackRate = rate; } catch {}
    }
    if (isPlaying) {
      if (Math.abs(el.currentTime - clampedT) > 0.20) {
        try { el.currentTime = clampedT; } catch {}
      }
      if (el.paused) el.play().catch(() => {});
    } else {
      if (!el.paused) { try { el.pause(); } catch {} }
      if (Math.abs(el.currentTime - clampedT) > 0.03) {
        try { el.currentTime = clampedT; } catch {}
      }
    }
  }

  function syncToTime(t, isPlaying) {
    state.lastSyncT = t;
    const activeUrls = new Set();

    if (state.mode === 'bound_video' && state.boundVideoUrl) {
      const el = ensureVideo(state.boundVideoUrl);
      activeUrls.add(state.boundVideoUrl);
      syncVideoElement(el, t, 1.0, isPlaying);
    } else if (state.mode === 'timeline') {
      const active = getActiveClipsAt(t);
      for (const c of active) {
        if (c.type === 'photo') {
          ensurePhoto(c.mediaUrl);
        } else {
          const el = ensureVideo(c.mediaUrl);
          activeUrls.add(c.mediaUrl);
          const localOff = Math.max(0, t - c.targetStart) * (c.speed || 1.0);
          syncVideoElement(el, (c.sourceStart || 0) + localOff, c.speed || 1.0, isPlaying);
        }
      }
      // Pre-warm next upcoming video clip within 1.0s ahead for seamless cuts
      for (const c of state.clips) {
        if (c.type !== 'photo' && c.targetStart > t && c.targetStart - t <= 1.0 && !activeUrls.has(c.mediaUrl)) {
          const el = ensureVideo(c.mediaUrl);
          if (el && el.readyState >= 1 && Math.abs(el.currentTime - (c.sourceStart || 0)) > 0.08) {
            try { el.currentTime = c.sourceStart || 0; } catch {}
          }
          break;
        }
      }
    }

    // Pause inactive pooled videos so zero stray decoders run
    for (const [url, entry] of state.videoPool.entries()) {
      if (!activeUrls.has(url) && !entry.el.paused) {
        try { entry.el.pause(); } catch {}
      }
    }
  }

  function pauseAll() {
    for (const entry of state.videoPool.values()) {
      try { if (!entry.el.paused) entry.el.pause(); } catch {}
    }
  }

  function drawMediaFitted(ctx, media, W, H, clip) {
    const mw = media.videoWidth || media.naturalWidth || media.width || 0;
    const mh = media.videoHeight || media.naturalHeight || media.height || 0;
    if (mw < 2 || mh < 2) return false;
    const scBase = Math.min(W / mw, H / mh);
    const arRatio = (mw / mh) / (W / Math.max(1, H));
    const sc = (arRatio >= 0.90 && arRatio <= 1.11) ? Math.max(W / mw, H / mh) : scBase;
    const dw = mw * sc;
    const dh = mh * sc;

    ctx.save();
    const tx = clip ? (Number(clip.tx) || 0) * (W * 0.5) : 0;
    const ty = clip ? -(Number(clip.ty) || 0) * (H * 0.5) : 0;
    const sx = clip ? (Number(clip.scaleX) || 1) : 1;
    const sy = clip ? (Number(clip.scaleY) || 1) : 1;
    const rot = clip ? (Number(clip.rot) || 0) : 0;
    const alpha = clip ? clamp(Number(clip.alpha ?? 1), 0, 1) : 1;

    ctx.globalAlpha = alpha;
    ctx.translate(W * 0.5 + tx, H * 0.5 + ty);
    if (rot) ctx.rotate((rot * Math.PI) / 180);
    if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
    ctx.drawImage(media, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();
    return true;
  }

  function drawToCanvas(ctx, W, H, t, dim = 0.12) {
    ctx.fillStyle = '#09090d';
    ctx.fillRect(0, 0, W, H);
    let drewAny = false;

    if (state.mode === 'bound_video' && state.boundVideoUrl) {
      const entry = state.videoPool.get(state.boundVideoUrl);
      if (entry && entry.el && entry.el.readyState >= 2) {
        drewAny = drawMediaFitted(ctx, entry.el, W, H, null);
      } else if (state.coverImg && state.coverImg.complete && state.coverImg.naturalWidth > 0) {
        drewAny = drawMediaFitted(ctx, state.coverImg, W, H, null);
      }
    } else if (state.mode === 'timeline') {
      const active = getActiveClipsAt(t);
      for (const c of active) {
        if (c.type === 'photo') {
          const img = state.photoPool.get(c.mediaUrl);
          if (img && img.complete && img.naturalWidth > 0) {
            if (drawMediaFitted(ctx, img, W, H, c)) drewAny = true;
          }
        } else {
          const entry = state.videoPool.get(c.mediaUrl);
          if (entry && entry.el && entry.el.readyState >= 2) {
            if (drawMediaFitted(ctx, entry.el, W, H, c)) drewAny = true;
          }
        }
      }
    } else if (state.mode === 'encrypted' && state.coverImg && state.coverImg.complete && state.coverImg.naturalWidth > 0) {
      drewAny = drawMediaFitted(ctx, state.coverImg, W, H, null);
    }

    if (drewAny) {
      const d = clamp(Number(dim ?? 0.12), 0, 0.75);
      if (d > 0.005) {
        ctx.fillStyle = `rgba(0,0,0,${d.toFixed(2)})`;
        ctx.fillRect(0, 0, W, H);
      }
      // Subtle unobtrusive badge when showing encrypted cover fallback so user knows why it's static
      if (state.mode === 'encrypted') {
        ctx.save();
        ctx.fillStyle = 'rgba(11,13,20,0.72)';
        const bw = Math.min(W * 0.62, 660), bh = Math.max(28, Math.round(H * 0.036));
        ctx.fillRect((W - bw) / 2, H - bh - 14, bw, bh);
        ctx.fillStyle = 'rgba(253,230,138,0.92)';
        ctx.font = `600 ${Math.max(12, Math.round(H * 0.017))}px "Microsoft YaHei UI", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🔒 剪映 12.0.0 加密草稿（当前显示高清封面 · 点「关联原片」60fps同步 或 切「窗口捕获」看实时画面）', W / 2, H - bh / 2 - 14);
        ctx.restore();
      }
      return true;
    }

    ctx.save();
    ctx.fillStyle = 'rgba(148,163,184,0.75)';
    ctx.font = `600 ${Math.round(Math.min(W, H) * 0.026)}px "Microsoft YaHei UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const msg = state.draftName
      ? (state.mode === 'timeline' ? '当前时间点在草稿主视频轨之外（空黑段）' : '请在上方点「🎞️ 关联原片」或切换到「📡 窗口捕获」查看剪映实时画面')
      : '📂 请在上方下拉框选择一个剪映草稿，或切换到「📡 窗口捕获」';
    ctx.fillText(msg, W / 2, H * 0.5);
    ctx.restore();
    return false;
  }

  function getInfo() {
    return {
      draftName: state.draftName,
      mode: state.mode,
      isEncrypted: state.isEncrypted,
      clipCount: state.clips.length,
      boundVideoPath: state.boundVideoPath,
      notice: state.notice
    };
  }

  global.KLDraftPreview = {
    loadDraft,
    syncToTime,
    pauseAll,
    drawToCanvas,
    getInfo,
    releaseMediaPools
  };
})(window);
