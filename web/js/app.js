/**
 * Yinsangc Lyrics Studio — Main Interactive Controller
 */
(function () {
  'use strict';

  const $ = id => document.getElementById(id);

  // Studio Application State
  const state = {
    bridgeOnline: false,
    draftRoot: '',
    assetExportDir: '',
    lastExportedFolder: '',

    rawLrcText: '',
    lrcFileName: '',
    lrcSource: 'demo', // 'demo' | 'user' | 'auto'
    lrcMeta: { title: '', artist: '', album: '', offsetMs: 0 },
    rawLines: [],
    lines: [],
    plan: null,

    // User media references (diskPath is populated when picked via local PowerShell bridge)
    audio: null,         // KLAudio analyzer object
    audioFileInfo: null, // { name, diskPath, duration, url }
    coverPalette: null,  // { accentColor, textColor, dominantColor, swatches, coverDataUrl, sourceFormat }
    videoFileInfo: null, // { name, diskPath, duration, width, height, url }
    aiAlign: { ready: false, hasVocalSepModel: false, running: false, jobId: '' },

    // Canvas & global config
    config: {
      width: 1920,
      height: 1080,
      rhythmZone: 'auto', // 'auto' | 'slow_ballad' | 'mid_groove' | 'dance_pop' | 'fast_kinetic'
      targetBpm: 0,       // 0 = auto-follow real audio BPM or lyric cadence; >0 = user/AI chosen BPM
      layout: 'auto',
      transition: 'mixed',
      camera: 'auto',
      camAmount: 55,
      chaos: 0.35,
      choreo: true,
      vocalSync: true,
      beatSnap: true,
      carry: true,
      chorusBg: false,
      videoReadability: true,
      safeVerticalUI: true,
      dropTrans: false,
      insertBreaks: true,
      suppressedBreaks: [],
      fontPack: 'editorial',
      customFonts: {
        bold_display: '',
        clean_sans: '',
        editorial_serif: '',
        mono_code: ''
      },
      letterSpacingDelta: 0,
      fontWeightOverride: 'auto',
      glowStrength: 1.0,
      strokeWidth: 0,
      strokeColor: '#000000',
      shadowStrength: 1.0,
      accentColor: '#ff4d6d',
      textColor: '#f4f1ea',
      autoCoverColor: (() => { try { return localStorage.getItem('kl:autoCoverColor') !== '0'; } catch (e) { return true; } })(),
      fontScale: 1.0,
      offsetMs: 0,
      reactivity: 0.65,
      videoDim: 0.22,
      randomSeed: 0,
      showMetaLabels: false,
      customVisual: null,
      overrides: {}
    },
    directorBlueprint: null,
    systemFonts: [],
    customLibrary: {
      layouts: [],
      effects: [],
      cameras: [],
      fontPacks: [],
      stylePresets: []
    },
    blueprintsCache: [],
    rendersCache: {
      data: null,
      selected: new Set(),
      openGroups: new Set(),
      loading: false
    },
    activeLibCat: 'all',
    pendingSaveSource: null,
    history: {
      steps: [],
      cursor: -1,
      persistent: [],
      restoring: false
    },

    // Conversational AI Director state
    chat: {
      mode: 'local', // 'local' | 'jianying' | 'antigravity' | 'gemini'
      messages: [],
      geminiInteractionId: null,
      sending: false
    },

    // Preview state
    bgMode: 'dark',
    showSafeGuides: false,
    playing: false,
    rafId: 0,
    replanRafId: 0,
    pendingRebuildList: false,
    currentTime: 0,
    lastRafWall: 0,
    selectedLineId: null,
    activeLineIdx: -1,
    cornerPinActive: false,
    splitSoloKey: null,
    copiedLineStyle: null,
    dirtyLineIds: new Set(),
    checkedLineIds: new Set(),
    lastCheckedLineIdx: -1,

    // Floating Companion Overlay state
    floatMode: false,

    // Real-time MCP Live Bus & Direct Jianying MCP Control state
    live: {
      cmdSeq: 0,
      pollTimer: null,
      pushTimer: null,
      stateRev: 1,
      lastPushedRev: 0,
      lastRenderedVideo: null,
      lastPerLineClips: null,
      pushedLineClipMap: {},
      clipRegistry: {},
      renderSigCache: {},
      pendingDirectorRequest: null,
      jyProjects: [],
      jyNoticeShown: false
    },

    // Export modal state
    exportTab: 'draft', // 'assets' | 'draft'
    assetScope: 'all_lines', // 'all_lines' | 'selected_or_dirty' | 'current_line' | 'full_video'
    exportMode: 'hybrid',
    reuseRenderCache: true,
    exportCancel: false,
    exporting: false
  };

  const canvas = $('previewCanvas');
  const ctx = canvas.getContext('2d', { alpha: true });
  const bgVideoEl = $('bgVideoEl');
  const bgAudioEl = $('bgAudioEl');
  let _cachedSynthBpm = 98;
  let _cachedSynthAudio = window.KLAudio.createSyntheticAudio(98);
  function getEffectiveTempoInfo() {
    if (window.KLDirector && window.KLDirector.getEffectiveBpmAndZone) {
      return window.KLDirector.getEffectiveBpmAndZone({ lines: state.lines, audio: state.audio, config: state.config });
    }
    const b = (state.config.targetBpm > 0) ? state.config.targetBpm : ((state.audio && state.audio.bpm) || 98);
    return { bpm: b, zone: window.KLAudio.classifyBpmZone(b), source: state.audio && !state.audio.synthetic ? 'audio' : 'default', isReal: !!(state.audio && !state.audio.synthetic) };
  }
  function getEffectiveAudioSource() {
    if (state.audio && !state.audio.synthetic) return state.audio;
    const eff = getEffectiveTempoInfo();
    if (_cachedSynthBpm !== eff.bpm) {
      _cachedSynthBpm = eff.bpm;
      _cachedSynthAudio = window.KLAudio.createSyntheticAudio(eff.bpm);
    }
    return _cachedSynthAudio;
  }

  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._tm);
    toast._tm = setTimeout(() => t.classList.remove('show'), 3200);
  }

  // ---- Populate Dropdowns ----
  function populateSelects() {
    const fillLayout = (el, includeAutoLabel) => {
      el.innerHTML = '';
      const gSmart = document.createElement('optgroup'); gSmart.label = '智能编排（全库 / 风格流派池）';
      const gLb    = document.createElement('optgroup'); gLb.label    = '🎞️ 电影黑边旅拍叙事 (10种 · 黑边+画内 · 可跳可静)';
      const gSport = document.createElement('optgroup'); gSport.label = '🏃 运动动感风 (5种)';
      const gNarr  = document.createElement('optgroup'); gNarr.label  = '🎬 叙事电影风 (5种)';
      const gCalm  = document.createElement('optgroup'); gCalm.label  = '☁️ 平缓治愈风 (5种)';
      const gKin   = document.createElement('optgroup'); gKin.label   = '动态字体排版 (38种)';
      const gMG    = document.createElement('optgroup'); gMG.label    = 'MG 运动图形 (16种)';
      for (const opt of window.KLLayout.LAYOUT_OPTIONS) {
        if (includeAutoLabel && ['auto_sport', 'auto_narrative', 'auto_letterbox', 'auto_letterbox_bar', 'auto_calm', 'classic'].includes(opt.value)) continue;
        const o = document.createElement('option');
        o.value = opt.value;
        o.textContent = (opt.value === 'auto' && includeAutoLabel) ? includeAutoLabel : opt.label;
        if (opt.group === 'smart') gSmart.appendChild(o);
        else if (opt.group === 'letterbox') gLb.appendChild(o);
        else if (opt.group === 'sport') gSport.appendChild(o);
        else if (opt.group === 'narrative') gNarr.appendChild(o);
        else if (opt.group === 'calm') gCalm.appendChild(o);
        else if (opt.group === 'kinetic') gKin.appendChild(o);
        else gMG.appendChild(o);
      }
      el.appendChild(gSmart);
      el.appendChild(gLb);
      el.appendChild(gSport);
      el.appendChild(gNarr);
      el.appendChild(gCalm);
      el.appendChild(gKin);
      el.appendChild(gMG);
    };
    fillLayout($('selLayout'));
    fillLayout($('inspLayout'), '跟随全局设置 (自动)');

    const fillTrans = (el, firstAuto) => {
      el.innerHTML = '';
      if (firstAuto) {
        const o = document.createElement('option');
        o.value = 'auto';
        o.textContent = '跟随全局设置 (自动)';
        el.appendChild(o);
      }
      for (const opt of window.KLLayout.TRANSITION_OPTIONS) {
        const o = document.createElement('option');
        o.value = opt.value;
        o.textContent = opt.label;
        el.appendChild(o);
      }
    };
    fillTrans($('selTransition'), false);
    fillTrans($('inspTransition'), true);
    injectCustomLibraryIntoControls();
  }

  // ---- Custom AI Component Library (Layouts / Effects / Cameras / Font Packs / Style Presets) ----
  function normalizeCustomLibrary(raw) {
    const src = (raw && typeof raw === 'object') ? raw : {};
    return {
      layouts: Array.isArray(src.layouts) ? src.layouts : [],
      effects: Array.isArray(src.effects) ? src.effects : [],
      cameras: Array.isArray(src.cameras) ? src.cameras : [],
      fontPacks: Array.isArray(src.fontPacks) ? src.fontPacks : [],
      stylePresets: Array.isArray(src.stylePresets) ? src.stylePresets : []
    };
  }

  function getCustomLibraryTotalCount() {
    const lib = state.customLibrary || {};
    return (lib.layouts?.length || 0) + (lib.effects?.length || 0) + (lib.cameras?.length || 0) + (lib.fontPacks?.length || 0) + (lib.stylePresets?.length || 0);
  }

  async function loadCustomLibrary() {
    let loaded = null;
    if (state.bridgeOnline) {
      try {
        const r = await fetch('/api/custom-library', { cache: 'no-store' });
        if (r.ok) loaded = await r.json();
      } catch (e) {}
    }
    if (!loaded) {
      try {
        const ls = localStorage.getItem('kl:customLibrary');
        if (ls) loaded = JSON.parse(ls);
      } catch (e) {}
    }
    state.customLibrary = normalizeCustomLibrary(loaded);
    injectCustomLibraryIntoControls();
    renderCustomLibraryManager();
  }

  async function saveCustomLibrary() {
    const payload = JSON.stringify(state.customLibrary, null, 2);
    if (state.bridgeOnline) {
      try {
        await fetch('/api/custom-library', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload
        });
      } catch (e) {}
    } else {
      try { localStorage.setItem('kl:customLibrary', payload); } catch (e) {}
    }
    injectCustomLibraryIntoControls();
    renderCustomLibraryManager();
    pushLiveStudioState();
  }

  function injectCustomLibraryIntoControls() {
    const lib = state.customLibrary || {};
    const upsertGroup = (selectEl, label, items) => {
      if (!selectEl) return;
      const prevVal = selectEl.value;
      const old = selectEl.querySelector('optgroup[data-custom-group="1"]');
      if (old) old.remove();
      if (items && items.length) {
        const grp = document.createElement('optgroup');
        grp.dataset.customGroup = '1';
        grp.label = label;
        for (const it of items) {
          const o = document.createElement('option');
          o.value = 'custom:' + it.id;
          o.textContent = '⭐ ' + it.name;
          grp.appendChild(o);
        }
        selectEl.insertBefore(grp, selectEl.firstChild);
      }
      if (prevVal && [...selectEl.options].some(o => o.value === prevVal)) {
        selectEl.value = prevVal;
      }
    };

    upsertGroup($('selLayout'), '⭐ 我的 AI 收藏版式', lib.layouts);
    upsertGroup($('inspLayout'), '⭐ 我的 AI 收藏版式', lib.layouts);
    upsertGroup($('selTransition'), '⭐ 我的 AI 收藏特效', lib.effects);
    upsertGroup($('inspTransition'), '⭐ 我的 AI 收藏特效', lib.effects);
    upsertGroup($('selCamera'), '⭐ 我的 AI 收藏运镜', lib.cameras);
    upsertGroup($('selFontPack'), '⭐ 我的 AI 收藏字体组', lib.fontPacks);

    const pRow = $('presetRow');
    if (pRow) {
      for (const old of [...pRow.querySelectorAll('.preset-chip.custom-chip')]) old.remove();
      for (const sp of (lib.stylePresets || [])) {
        const btn = document.createElement('button');
        btn.className = 'preset-chip custom-chip';
        btn.dataset.customPreset = sp.id;
        btn.textContent = '⭐ ' + sp.name;
        btn.title = sp.desc || '我收藏的自定义整套风格预设';
        pRow.appendChild(btn);
      }
    }
    if ($('libTabCount')) $('libTabCount').textContent = String(getCustomLibraryTotalCount());
  }

  function applyCustomComponent(cat, item, { forLine = false } = {}) {
    if (!item) return;

    if (cat === 'layouts') {
      const base = item.baseLayout || 'auto';
      if (forLine && state.selectedLineId != null) {
        const linePatch = { layout: window.KLDirector.VALID_LAYOUTS.has(base) ? base : 'auto' };
        if (item.customVisual !== undefined) linePatch.customVisual = item.customVisual;
        if (item.scale) linePatch.scale = item.scale;
        if (item.layerRole) linePatch.layerRole = item.layerRole;
        setLineOverride(linePatch);
      } else {
        state.config.layout = base;
        if (item.customVisual !== undefined) state.config.customVisual = item.customVisual;
        if (Number.isFinite(Number(item.letterSpacingDelta))) state.config.letterSpacingDelta = Number(item.letterSpacingDelta);
        syncAllControlsFromConfig();
        replanOnly();
        markAllLinesDirty();
      }
      toast(`⭐ 已应用收藏排版「${item.name}」`);
    } else if (cat === 'effects') {
      const baseTr = item.baseTransition || 'mixed';
      if (forLine && state.selectedLineId != null) {
        const linePatch = { transition: window.KLDirector.VALID_TRANSITIONS.has(baseTr) ? baseTr : 'auto' };
        if (item.pacing) linePatch.pacing = item.pacing;
        if (item.customVisual !== undefined) linePatch.customVisual = item.customVisual;
        setLineOverride(linePatch);
      } else {
        state.config.transition = baseTr;
        if (typeof item.beatSnap === 'boolean') state.config.beatSnap = item.beatSnap;
        if (item.customVisual !== undefined) state.config.customVisual = item.customVisual;
        syncAllControlsFromConfig();
        replanOnly();
        markAllLinesDirty();
      }
      toast(`⭐ 已应用收藏特效「${item.name}」`);
    } else if (cat === 'cameras') {
      state.config.camera = item.camera || 'auto';
      if (Number.isFinite(Number(item.camAmount))) state.config.camAmount = Number(item.camAmount);
      if (typeof item.beatSnap === 'boolean') state.config.beatSnap = item.beatSnap;
      syncAllControlsFromConfig();
      drawNow();
      markAllLinesDirty();
      toast(`⭐ 已应用收藏运镜「${item.name}」（${state.config.camera} · ${state.config.camAmount}%）`);
    } else if (cat === 'fontPacks') {
      state.config.fontPack = item.baseFontPack || 'editorial';
      if (item.customFonts) {
        state.config.customFonts = {
          bold_display: item.customFonts.bold_display || '',
          clean_sans: item.customFonts.clean_sans || '',
          editorial_serif: item.customFonts.editorial_serif || '',
          mono_code: item.customFonts.mono_code || ''
        };
      }
      if (item.fontWeightOverride) state.config.fontWeightOverride = item.fontWeightOverride;
      if (Number.isFinite(Number(item.letterSpacingDelta))) state.config.letterSpacingDelta = Number(item.letterSpacingDelta);
      if (item.accentColor) state.config.accentColor = item.accentColor;
      if (item.textColor) state.config.textColor = item.textColor;
      syncAllControlsFromConfig();
      replanOnly();
      markAllLinesDirty();
      updateChatContextBar();
      toast(`⭐ 已应用收藏字体组合「${item.name}」`);
    } else if (cat === 'stylePresets') {
      if (item.layout) state.config.layout = item.layout;
      if (item.transition) state.config.transition = item.transition;
      if (item.camera) state.config.camera = item.camera;
      if (Number.isFinite(Number(item.camAmount))) state.config.camAmount = Number(item.camAmount);
      if (typeof item.beatSnap === 'boolean') state.config.beatSnap = item.beatSnap;
      if (Number.isFinite(Number(item.chaos))) state.config.chaos = Number(item.chaos);
      if (item.fontPack) state.config.fontPack = item.fontPack;
      if (item.customFonts) state.config.customFonts = { ...state.config.customFonts, ...item.customFonts };
      if (item.fontWeightOverride) state.config.fontWeightOverride = item.fontWeightOverride;
      if (Number.isFinite(Number(item.letterSpacingDelta))) state.config.letterSpacingDelta = Number(item.letterSpacingDelta);
      if (item.accentColor) state.config.accentColor = item.accentColor;
      if (item.textColor) state.config.textColor = item.textColor;
      if (item.customVisual !== undefined) state.config.customVisual = item.customVisual;
      syncAllControlsFromConfig();
      replanOnly();
      markAllLinesDirty();
      updateChatContextBar();
      toast(`⭐ 已应用整套自定义预设「${item.name}」`);
    }
    recordSessionStep(`应用收藏：${item.name}`);
    updateUndoBtn();
  }

  // ---- Dual-Layer History Engine (Session Undo/Redo Timeline + Cross-Restart Persistent History) ----
  function updateHistoryTabBadge() {
    const el = $('histTabCount');
    if (el) el.textContent = String((state.history.persistent || []).length);
    const btnU = $('btnHistUndo');
    const btnR = $('btnHistRedo');
    if (btnU) btnU.disabled = state.history.cursor <= 0;
    if (btnR) btnR.disabled = state.history.cursor < 0 || state.history.cursor >= state.history.steps.length - 1;
  }

  async function loadPersistentHistory() {
    let items = null;
    if (state.bridgeOnline) {
      try {
        const r = await fetch('/api/history', { cache: 'no-store' });
        if (r.ok) {
          const d = await r.json();
          if (d && Array.isArray(d.items)) items = d.items;
        }
      } catch (e) {}
    }
    if (!items) {
      try {
        const ls = localStorage.getItem('kl:history');
        if (ls) {
          const parsed = JSON.parse(ls);
          if (parsed && Array.isArray(parsed.items)) items = parsed.items;
        }
      } catch (e) {}
    }
    state.history.persistent = Array.isArray(items) ? items : [];
    updateHistoryTabBadge();
    renderHistoryTab();
  }

  let _histSaveTimer = 0;
  async function savePersistentHistory(immediate = false) {
    updateHistoryTabBadge();
    if ($('blueprintModal') && $('blueprintModal').classList.contains('open')) {
      renderHistoryTab();
    }
    const flush = async () => {
      _histSaveTimer = 0;
      const items = state.history.persistent || [];
      if (state.bridgeOnline) {
        try {
          await fetch('/api/history', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items })
          });
        } catch (e) {}
      } else {
        // Offline pure-web fallback: cap to 8 recent items to avoid blocking localStorage quota!
        try { localStorage.setItem('kl:history', JSON.stringify({ items: items.slice(0, 8) })); } catch (e) {}
      }
    };
    clearTimeout(_histSaveTimer);
    if (immediate) return flush();
    _histSaveTimer = setTimeout(flush, 250);
  }

  function recordSessionStep(label = '修改排版') {
    if (state.history.restoring) return;
    if (!state.lines.length && !state.history.steps.length) return;
    const snap = cloneConfigSnapshot();
    const rawSnap = cloneRawLines(state.rawLines);
    const fp = JSON.stringify(snap) + '||' + JSON.stringify(rawSnap);
    const curStep = state.history.cursor >= 0 ? state.history.steps[state.history.cursor] : null;
    if (curStep && curStep._fp === fp) return;

    if (state.history.cursor < state.history.steps.length - 1) {
      state.history.steps = state.history.steps.slice(0, state.history.cursor + 1);
    }
    state.history.steps.push({
      id: 'step_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      label: String(label || '修改排版').slice(0, 36),
      timeStr: new Date().toTimeString().slice(0, 8),
      songTitle: (state.lrcMeta && state.lrcMeta.title) || '当前歌词',
      lineCount: state.lines.filter(l => l.text).length,
      fontPack: snap.fontPack,
      camera: snap.camera,
      accentColor: snap.accentColor,
      motif: snap.customVisual && snap.customVisual.motif ? snap.customVisual.motif : '',
      config: snap,
      rawLines: rawSnap,
      _fp: fp
    });
    if (state.history.steps.length > 50) {
      state.history.steps.shift();
    }
    state.history.cursor = state.history.steps.length - 1;
    updateUndoBtn();
    updateHistoryTabBadge();
    if ($('blueprintModal') && $('blueprintModal').classList.contains('open')) {
      renderHistoryTab();
    }
  }

  function jumpToSessionStep(targetIdx) {
    const steps = state.history.steps || [];
    if (targetIdx < 0 || targetIdx >= steps.length) return;
    const step = steps[targetIdx];
    state.history.restoring = true;
    try {
      state.config = typeof structuredClone === 'function' ? structuredClone(step.config) : JSON.parse(JSON.stringify(step.config));
      state.history.cursor = targetIdx;
      for (const b of $('ratioGroup').children) {
        b.classList.toggle('active', Number(b.dataset.w) === state.config.width && Number(b.dataset.h) === state.config.height);
      }
      syncAllControlsFromConfig();
      if (Array.isArray(step.rawLines)) {
        state.rawLines = cloneRawLines(step.rawLines);
        ensureRawLineUids();
        syncRawLrcTextFromRawLines();
        rebuildFromLrc(true);
      } else {
        replanOnly();
      }
      if (state.selectedLineId != null && (!state.plan || !state.plan.lines.some(x => x.id === state.selectedLineId))) {
        state.selectedLineId = null;
        updateInspector();
      }
      markAllLinesDirty();
      updateChatContextBar();
      updateUndoBtn();
      updateHistoryTabBadge();
      renderHistoryTab();
      if (window.KLCanvasEditor && window.KLCanvasEditor.syncSelectionUI) {
        window.KLCanvasEditor.syncSelectionUI();
      }
      toast(`⏪ 已切到第 #${targetIdx + 1} 步：${step.label}`);
    } finally {
      state.history.restoring = false;
    }
  }

  function undoStep() {
    if (state.history.cursor > 0) {
      jumpToSessionStep(state.history.cursor - 1);
      return true;
    }
    toast('已经回到本次编辑的最早一步');
    return false;
  }

  function redoStep() {
    if (state.history.cursor >= 0 && state.history.cursor < state.history.steps.length - 1) {
      jumpToSessionStep(state.history.cursor + 1);
      return true;
    }
    toast('当前已是最新一步');
    return false;
  }

  async function recordPersistentHistory({ kind = 'snapshot', label = '排版快照', note = '' } = {}) {
    if (state.history.restoring || !state.lines.length) return null;
    const snap = cloneConfigSnapshot();
    const songTitle = (state.lrcMeta && state.lrcMeta.title) || (state.lrcFileName || '未命名歌曲').replace(/\.[^.]+$/, '');
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const displayTime = `${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const cfgFp = JSON.stringify(snap);

    const list = state.history.persistent || (state.history.persistent = []);
    const head = list[0];
    if (head && head.songTitle === songTitle && head.kind === kind && head._fp === cfgFp) {
      head.displayTime = displayTime;
      head.savedAt = now.toISOString();
      head.ts = Date.now();
      await savePersistentHistory();
      return head;
    }

    const entry = {
      id: 'hist_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      kind, // 'ai' | 'export' | 'load' | 'snapshot' | 'style'
      label: String(label || '排版快照').slice(0, 40),
      note: String(note || `${snap.fontPack}字体 · ${snap.camera}运镜${snap.customVisual && snap.customVisual.motif ? ' · ' + snap.customVisual.motif : ''}`).slice(0, 80),
      songTitle,
      artist: (state.lrcMeta && state.lrcMeta.artist) || '',
      lrcFileName: state.lrcFileName || `${songTitle}.lrc`,
      lrcSource: state.lrcSource || 'user',
      rawLrcText: (state.rawLrcText || '').slice(0, 120000),
      audioDiskPath: (state.audioFileInfo && state.audioFileInfo.diskPath) || '',
      videoDiskPath: (state.videoFileInfo && state.videoFileInfo.diskPath) || '',
      lineCount: state.lines.filter(l => l.text).length,
      width: snap.width,
      height: snap.height,
      fontPack: snap.fontPack,
      camera: snap.camera,
      accentColor: snap.accentColor,
      motif: snap.customVisual && snap.customVisual.motif ? snap.customVisual.motif : '',
      savedAt: now.toISOString(),
      displayTime,
      ts: Date.now(),
      config: snap,
      _fp: cfgFp
    };
    list.unshift(entry);
    if (list.length > 40) list.length = 40;
    await savePersistentHistory();
    return entry;
  }

  function restorePersistentHistoryItem(item, { styleOnly = false } = {}) {
    if (!item || !item.config) return;
    state.history.restoring = true;
    try {
      if (!styleOnly && item.rawLrcText) {
        loadLrcContent(item.rawLrcText, item.lrcFileName || `${item.songTitle}.lrc`, {
          silentHistory: true,
          source: item.lrcSource || ''
        });
        state.config = JSON.parse(JSON.stringify(item.config));
        for (const b of $('ratioGroup').children) {
          b.classList.toggle('active', Number(b.dataset.w) === state.config.width && Number(b.dataset.h) === state.config.height);
        }
      } else {
        const c = item.config;
        for (const k of ['layout', 'transition', 'camera', 'camAmount', 'beatSnap', 'chaos', 'chorusBg', 'safeVerticalUI', 'fontPack', 'fontScale', 'fontWeightOverride', 'letterSpacingDelta', 'accentColor', 'textColor', 'customFonts', 'customVisual']) {
          if (c[k] !== undefined) state.config[k] = JSON.parse(JSON.stringify(c[k]));
        }
      }
      syncAllControlsFromConfig();
      replanOnly();
      markAllLinesDirty();
      updateChatContextBar();
    } finally {
      state.history.restoring = false;
    }
    recordSessionStep(styleOnly ? `套用历史风格：${item.songTitle}` : `恢复历史现场：${item.songTitle}`);
    if ($('blueprintModal')) $('blueprintModal').classList.remove('open');
    toast(styleOnly
      ? `🎨 已套用历史风格「${item.songTitle}」（保留当前歌词）`
      : `⏪ 已完整恢复历史现场「${item.songTitle}」（共 ${item.lineCount} 句）！`);
  }

  function renderHistoryTab() {
    updateHistoryTabBadge();
    const sBox = $('sessionHistoryList');
    if (sBox) {
      const steps = state.history.steps || [];
      if (!steps.length) {
        sBox.innerHTML = '<div style="font-size:11.5px;color:var(--text-2);padding:12px;text-align:center">载入歌词并开始调整后，每一步都会自动出现在这里。</div>';
      } else {
        sBox.innerHTML = '';
        for (let i = steps.length - 1; i >= 0; i--) {
          const st = steps[i];
          const isCur = i === state.history.cursor;
          const isFuture = i > state.history.cursor;
          const row = document.createElement('div');
          row.className = 'hist-step-row' + (isCur ? ' current' : '') + (isFuture ? ' future' : '');
          const swatch = /^#[0-9a-f]{6}$/i.test(st.accentColor || '') ? st.accentColor : '#ff4d6d';
          row.innerHTML = `
            <div class="hist-step-left">
              <span class="hist-step-idx">#${i + 1}</span>
              <span class="bp-swatch" style="background:${swatch};color:${swatch}"></span>
              <span class="hist-step-label" title="${escapeHtml(st.label)}">${escapeHtml(st.label)}</span>
              <span class="hist-step-meta">${escapeHtml(st.fontPack || '')}${st.motif ? ' · ' + escapeHtml(st.motif) : ''} · ${escapeHtml(st.timeStr || '')}</span>
            </div>
            ${isCur ? '<span class="hist-cur-pill">● 当前</span>' : `<button class="btn-xs btn-ai" data-jump="${i}">${isFuture ? '↪️ 前进到此步' : '⏪ 回到此步'}</button>`}
          `;
          const jBtn = row.querySelector('[data-jump]');
          if (jBtn) jBtn.addEventListener('click', () => jumpToSessionStep(i));
          sBox.appendChild(row);
        }
      }
    }

    const pBox = $('persistentHistoryList');
    if (!pBox) return;
    const q = (($('inpHistSearch') && $('inpHistSearch').value) || '').trim().toLowerCase();
    const list = (state.history.persistent || []).filter(it => {
      if (!q) return true;
      return [it.songTitle, it.label, it.note, it.fontPack, it.camera, it.motif]
        .some(s => String(s || '').toLowerCase().includes(q));
    });
    if (!list.length) {
      pBox.innerHTML = `<div style="font-size:12px;color:var(--text-2);padding:18px;text-align:center">${q ? '未找到匹配的历史记录' : '暂无永久历史记录：当你载入歌曲、使用 AI 设计、导出草稿或点上方「📸 存一条快照」后，会自动保存在这里！'}</div>`;
      return;
    }

    const kindBadge = {
      ai: { cls: 'kind-ai', text: '🤖 AI设计' },
      export: { cls: 'kind-export', text: '🚀 导出草稿' },
      load: { cls: '', text: '🎵 载入歌曲' },
      style: { cls: 'kind-ai', text: '🎨 风格套用' },
      snapshot: { cls: '', text: '📸 手动快照' }
    };

    pBox.innerHTML = '';
    for (const item of list) {
      const kb = kindBadge[item.kind] || kindBadge.snapshot;
      const swatch = /^#[0-9a-f]{6}$/i.test(item.accentColor || '') ? item.accentColor : '#ff4d6d';
      const tags = [
        item.lineCount ? `📝 ${item.lineCount} 句` : '',
        item.fontPack ? `🔤 ${item.fontPack}` : '',
        item.camera ? `📷 ${item.camera}` : '',
        item.motif ? `✨ ${item.motif}` : '',
        (item.width && item.height) ? `📐 ${item.width}x${item.height}` : ''
      ].filter(Boolean);

      const card = document.createElement('div');
      card.className = 'bp-card';
      card.innerHTML = `
        <div class="bp-card-main">
          <div class="bp-card-head">
            <span class="bp-swatch" style="background:${swatch};color:${swatch}"></span>
            <span class="hist-kind-pill ${kb.cls}">${kb.text}</span>
            <span class="bp-card-title" title="${escapeHtml(item.songTitle)}">${escapeHtml(item.songTitle)}</span>
            <span class="bp-card-date">${escapeHtml(item.displayTime || '')}</span>
          </div>
          <div class="bp-card-summary">${escapeHtml(item.label)}${item.note ? ' · ' + escapeHtml(item.note) : ''}</div>
          <div class="bp-card-tags">${tags.map(t => `<span class="bp-tag">${escapeHtml(t)}</span>`).join('')}</div>
        </div>
        <div class="bp-card-actions">
          <button class="btn-xs btn-ai" data-act="restore" title="完整恢复当时的歌词、全局配置与全部逐句微调">⏪ 恢复现场</button>
          <button class="btn-xs btn-free-outline" data-act="style" title="只把这条历史记录的风格/字体/运镜/图形套用到当前歌曲">🎨 仅套用风格</button>
          <button class="btn-xs" data-act="tobp" title="把这条历史记录正式转存到蓝图库">💾 存为蓝图</button>
          <button class="btn-xs btn-credit-warn" data-act="del" title="删除此条历史记录">🗑️ 删除</button>
        </div>
      `;

      card.querySelector('[data-act="restore"]').addEventListener('click', () => restorePersistentHistoryItem(item, { styleOnly: false }));
      card.querySelector('[data-act="style"]').addEventListener('click', () => restorePersistentHistoryItem(item, { styleOnly: true }));
      card.querySelector('[data-act="tobp"]').addEventListener('click', async () => {
        try {
          const bpLines = Object.entries((item.config && item.config.overrides) || {}).map(([idStr, ov]) => ({ id: Number(idStr), ...ov }));
          const bp = {
            schema: 'kinetic-lyrics-director-v1',
            songTitle: `${item.songTitle} · 历史转存`,
            directorSummary: `从历史记录转存（${item.displayTime || ''} · ${item.label}）`,
            savedAt: new Date().toISOString(),
            global: item.config,
            lines: bpLines
          };
          const safeBase = (item.songTitle || 'history').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 36);
          const fileName = `${safeBase}_hist_${Date.now().toString(36)}.json`;
          if (state.bridgeOnline) {
            const r = await fetch('/api/blueprints/save', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ fileName, content: JSON.stringify(bp, null, 2) })
            });
            const d = await r.json();
            if (!d.ok) throw new Error(d.error || '转存失败');
            await refreshBlueprintsList();
            toast(`✅ 已将历史记录「${item.songTitle}」转存至蓝图库！`);
          } else {
            downloadBlob(new Blob([JSON.stringify(bp, null, 2)], { type: 'application/json' }), fileName);
            toast('✅ 已导出历史蓝图 JSON！');
          }
        } catch (e) { toast('转存蓝图失败：' + e.message); }
      });
      card.querySelector('[data-act="del"]').addEventListener('click', async () => {
        state.history.persistent = (state.history.persistent || []).filter(x => x.id !== item.id);
        await savePersistentHistory();
        toast('🗑️ 已删除该条历史记录');
      });
      pBox.appendChild(card);
    }
  }

  // ---- Active Workspace Auto-Save & Auto-Restore (prevents accidental refresh from wiping song back to demo!) ----
  const ACTIVE_WORKSPACE_KEY = 'kl:activeWorkspace_v1';
  let _wsSaveTimer = 0;
  let _wsBootRestoring = false;

  function saveActiveWorkspaceSnapshot({ immediate = false, forceDemo = false } = {}) {
    if (_wsBootRestoring) return;
    const flush = () => {
      _wsSaveTimer = 0;
      if (!state.rawLrcText || !state.lines.length) return;
      const isDemo = forceDemo || state.lrcSource === 'demo' || /demo_lyrics\.lrc|内置示例/i.test(String(state.lrcFileName || ''));
      const payload = {
        version: 1,
        savedAt: Date.now(),
        isDemo: !!isDemo,
        songTitle: (state.lrcMeta && state.lrcMeta.title) || '',
        lrcFileName: state.lrcFileName || '',
        lrcSource: state.lrcSource || (isDemo ? 'demo' : 'user'),
        rawLrcText: String(state.rawLrcText || '').slice(0, 120000),
        audioDiskPath: (state.audioFileInfo && state.audioFileInfo.diskPath) || '',
        videoDiskPath: (state.videoFileInfo && state.videoFileInfo.diskPath) || '',
        currentTime: Number((state.currentTime || 0).toFixed(2)),
        config: cloneConfigSnapshot()
      };
      try {
        localStorage.setItem(ACTIVE_WORKSPACE_KEY, JSON.stringify(payload));
      } catch (e) {}
    };
    clearTimeout(_wsSaveTimer);
    if (immediate) return flush();
    _wsSaveTimer = setTimeout(flush, 420);
  }

  async function tryRestoreLastWorkspace() {
    let candidate = null;
    try {
      const raw = localStorage.getItem(ACTIVE_WORKSPACE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.rawLrcText && parsed.config) {
          if (parsed.isDemo) return false; // User intentionally switched to built-in demo
          candidate = parsed;
        }
      }
    } catch (e) {}

    // Cross-port fallback: if Studio restarted on a new port (new localStorage origin),
    // recover the most recent non-demo session from persisted presets/history.json (within 24h).
    if (!candidate && Array.isArray(state.history.persistent) && state.history.persistent.length) {
      const recentCutoff = Date.now() - 24 * 3600 * 1000;
      const histItem = state.history.persistent.find(it =>
        it && it.rawLrcText && it.config &&
        (Number(it.ts) || 0) >= recentCutoff &&
        !/demo_lyrics\.lrc|内置示例|霓虹心跳/i.test(String(it.lrcFileName || it.songTitle || ''))
      );
      if (histItem) {
        candidate = {
          version: 1,
          savedAt: histItem.ts || Date.now(),
          isDemo: false,
          songTitle: histItem.songTitle || '',
          lrcFileName: histItem.lrcFileName || `${histItem.songTitle || '恢复歌词'}.lrc`,
          lrcSource: histItem.lrcSource || 'user',
          rawLrcText: histItem.rawLrcText,
          audioDiskPath: histItem.audioDiskPath || '',
          videoDiskPath: histItem.videoDiskPath || '',
          currentTime: 0,
          config: histItem.config
        };
      }
    }

    if (!candidate || !candidate.rawLrcText || !candidate.config) return false;

    _wsBootRestoring = true;
    state.history.restoring = true;
    try {
      loadLrcContent(candidate.rawLrcText, candidate.lrcFileName || '恢复歌词.lrc', {
        silentHistory: true,
        source: candidate.lrcSource || 'user'
      });
      const restoredCfg = JSON.parse(JSON.stringify(candidate.config));
      state.config = { ...state.config, ...restoredCfg };
      if ($('ratioGroup')) {
        for (const b of $('ratioGroup').children) {
          b.classList.toggle('active', Number(b.dataset.w) === state.config.width && Number(b.dataset.h) === state.config.height);
        }
      }
      syncAllControlsFromConfig();
      replanOnly();
      if (Number.isFinite(Number(candidate.currentTime)) && Number(candidate.currentTime) > 0 && state.plan) {
        seekTo(Math.min(state.plan.totalDuration, Number(candidate.currentTime)));
      }
      updateChatContextBar();
    } catch (e) {
      console.warn('Workspace auto-restore failed, falling back to demo:', e);
      return false;
    } finally {
      state.history.restoring = false;
      _wsBootRestoring = false;
    }

    const restoredLabel = candidate.songTitle || (candidate.lrcFileName || '').replace(/\.[^.]+$/, '') || '上次歌曲';
    toast(`♻️ 已自动恢复上次工作现场《${restoredLabel}》`);
    saveActiveWorkspaceSnapshot({ immediate: true });

    // Restore local audio / video seamlessly via bridge WITHOUT overwriting restored layout/overrides!
    if (state.bridgeOnline && candidate.audioDiskPath) {
      (async () => {
        try {
          const r = await fetch('/api/allow-media', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: candidate.audioDiskPath })
          });
          const d = await r.json();
          if (!d || !d.ok || !d.path) return;
          const streamUrl = '/api/local-media?path=' + encodeURIComponent(d.path);
          const resp = await fetch(streamUrl);
          if (!resp.ok) return;
          const buf = await resp.arrayBuffer();
          await handleAudioBuffer(buf, d.name, streamUrl, d.path, {
            autoRecognizeLyrics: false,
            preserveConfig: true,
            silent: true
          });
        } catch (e) {}
      })();
    }
    if (state.bridgeOnline && candidate.videoDiskPath) {
      (async () => {
        try {
          const r = await fetch('/api/allow-media', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: candidate.videoDiskPath })
          });
          const d = await r.json();
          if (!d || !d.ok || !d.path) return;
          const streamUrl = '/api/local-media?path=' + encodeURIComponent(d.path);
          await attachVideoPreview(streamUrl, d.name, d.path, { silent: true });
        } catch (e) {}
      })();
    }
    return true;
  }

  // ---- Local PowerShell Bridge Detection ----
  async function checkBridge({ deferLiveBus = false } = {}) {
    try {
      const r = await fetch('/api/config', { cache: 'no-store' });
      if (!r.ok) throw new Error('status ' + r.status);
      const data = await r.json();
      if (data && data.ok) {
        state.bridgeOnline = true;
        state.draftRoot = data.draftRoot || '';
        state.assetExportDir = data.assetExportDir || data.rendersDir || '';
        $('inpDraftRoot').value = state.draftRoot;
        if ($('inpAssetDir')) $('inpAssetDir').value = state.assetExportDir;
        $('bridgeBadge').classList.add('connected');
        $('bridgeLabel').textContent = '已连剪映';
        loadSystemFonts();
        loadClipRegistry();
        loadCustomLibrary();
        await loadPersistentHistory();
        refreshBlueprintsList();
        refreshAiAlignStatus();
        if (!deferLiveBus) {
          startLiveCommandBus();
          pushLiveStudioState();
        }
        return true;
      }
    } catch (e) {}
    state.bridgeOnline = false;
    $('bridgeBadge').classList.remove('connected');
    $('bridgeLabel').textContent = '纯网页';
    loadCustomLibrary();
    await loadPersistentHistory();
    loadSystemFonts();
    return false;
  }

  // ---- System Installed Fonts & Custom Local Font Loader ----
  const FALLBACK_FONTS = [
    { family: 'Microsoft YaHei', zhName: '微软雅黑', label: '微软雅黑 (Microsoft YaHei)', isCjk: true },
    { family: 'Microsoft YaHei UI', zhName: '微软雅黑 UI', label: '微软雅黑 UI (Microsoft YaHei UI)', isCjk: true },
    { family: 'SimHei', zhName: '黑体', label: '黑体 (SimHei)', isCjk: true },
    { family: 'SimSun', zhName: '宋体', label: '宋体 (SimSun)', isCjk: true },
    { family: 'KaiTi', zhName: '楷体', label: '楷体 (KaiTi)', isCjk: true },
    { family: 'FangSong', zhName: '仿宋', label: '仿宋 (FangSong)', isCjk: true },
    { family: 'DengXian', zhName: '等线', label: '等线 (DengXian)', isCjk: true },
    { family: 'STZhongsong', zhName: '华文中宋', label: '华文中宋 (STZhongsong)', isCjk: true },
    { family: 'STKaiti', zhName: '华文楷体', label: '华文楷体 (STKaiti)', isCjk: true },
    { family: 'Impact', zhName: 'Impact', label: 'Impact', isCjk: false },
    { family: 'Bahnschrift', zhName: 'Bahnschrift', label: 'Bahnschrift', isCjk: false },
    { family: 'Georgia', zhName: 'Georgia', label: 'Georgia', isCjk: false },
    { family: 'Consolas', zhName: 'Consolas', label: 'Consolas', isCjk: false }
  ];

  function renderSystemFontsDatalist() {
    const dl = $('systemFontsDatalist');
    if (!dl) return;
    dl.innerHTML = '';
    for (const f of state.systemFonts) {
      const o = document.createElement('option');
      o.value = f.family;
      if (f.label && f.label !== f.family) o.label = f.label;
      dl.appendChild(o);
    }
    if (typeof updateCollapseSummaryTags === 'function') updateCollapseSummaryTags();
  }

  async function loadSystemFonts() {
    if (state.bridgeOnline) {
      try {
        const r = await fetch('/api/system-fonts', { cache: 'no-store' });
        const d = await r.json();
        if (d && d.ok && Array.isArray(d.fonts) && d.fonts.length) {
          state.systemFonts = d.fonts;
          renderSystemFontsDatalist();
          return;
        }
      } catch (e) {}
    }
    state.systemFonts = FALLBACK_FONTS.slice();
    renderSystemFontsDatalist();
  }

  function resolveUserFontName(raw) {
    const val = String(raw || '').trim();
    if (!val) return '';
    const low = val.toLowerCase();
    const hit = state.systemFonts.find(f =>
      (f.family && f.family.toLowerCase() === low) ||
      (f.zhName && f.zhName.toLowerCase() === low) ||
      (f.label && f.label.toLowerCase() === low)
    );
    return hit ? hit.family : val;
  }

  function syncAllControlsFromConfig() {
    const c = state.config;
    if ($('selLayout') && c.layout) $('selLayout').value = c.layout;
    if ($('selTransition') && c.transition) $('selTransition').value = c.transition;
    $('colAccent').value = c.accentColor;
    $('colAccentHex').textContent = c.accentColor + ' 强调';
    $('colText').value = c.textColor;
    $('colTextHex').textContent = c.textColor + ' 主字';
    if ($('chkAutoCoverColor')) $('chkAutoCoverColor').checked = c.autoCoverColor !== false;
    updateCoverSwatchSelection();
    $('selFontPack').value = c.fontPack;
    if ($('selVisualMotif')) {
      $('selVisualMotif').value = (c.customVisual && c.customVisual.motif && c.customVisual.motif !== 'none') ? c.customVisual.motif : 'none';
    }
    if ($('chkShowMetaLabels')) {
      $('chkShowMetaLabels').checked = !!c.showMetaLabels;
    }
    $('selCamera').value = c.camera;
    $('rngCamAmt').value = c.camAmount;
    $('valCamAmt').textContent = c.camAmount + '%';
    if ($('rngChaos') && c.chaos != null) {
      const chPct = Math.round(c.chaos * 100);
      $('rngChaos').value = chPct;
      $('valChaos').textContent = chPct + '%';
    }
    $('rngFontScale').value = Math.round((c.fontScale || 1) * 100);
    $('valFontScale').textContent = Math.round((c.fontScale || 1) * 100) + '%';
    $('chkBeatSnap').checked = !!c.beatSnap;
    if ($('chkVocalSync')) $('chkVocalSync').checked = c.vocalSync !== false;
    $('chkSafeVert').checked = !!c.safeVerticalUI;
    $('chkChorusBg').checked = !!c.chorusBg;
    const cf = c.customFonts || {};
    if ($('inpFontBold')) $('inpFontBold').value = cf.bold_display || '';
    if ($('inpFontSans')) $('inpFontSans').value = cf.clean_sans || '';
    if ($('inpFontSerif')) $('inpFontSerif').value = cf.editorial_serif || '';
    if ($('inpFontMono')) $('inpFontMono').value = cf.mono_code || '';
    if ($('selFontWeight')) $('selFontWeight').value = c.fontWeightOverride || 'auto';
    if ($('rngLetterSpacing')) {
      const lsPct = Math.round((c.letterSpacingDelta || 0) * 100);
      $('rngLetterSpacing').value = lsPct;
      $('valLetterSpacing').textContent = (lsPct > 0 ? '+' : '') + lsPct + '%';
    }
    if ($('rngGlowStrength')) {
      const gv = Math.round((c.glowStrength != null ? c.glowStrength : 1.0) * 100);
      $('rngGlowStrength').value = gv;
      if ($('valGlowStrength')) $('valGlowStrength').textContent = gv + '%';
    }
    if ($('rngShadowStrength')) {
      const sv = Math.round((c.shadowStrength != null ? c.shadowStrength : 1.0) * 100);
      $('rngShadowStrength').value = sv;
      if ($('valShadowStrength')) $('valShadowStrength').textContent = sv + '%';
    }
    if ($('rngStrokeWidth')) {
      const sw = Number(c.strokeWidth || 0);
      $('rngStrokeWidth').value = sw;
      if ($('valStrokeWidth')) $('valStrokeWidth').textContent = sw + ' px';
    }
    if ($('colStroke')) $('colStroke').value = c.strokeColor || '#000000';
    updateRhythmZoneUI();
  }

  function updateRhythmZoneUI() {
    const eff = getEffectiveTempoInfo();
    const sel = $('selRhythmZone');
    if (sel) sel.value = state.config.rhythmZone || 'auto';
    const desc = $('bpmZoneDesc');
    if (desc && eff.zone) {
      const prefix = (state.config.rhythmZone || 'auto') === 'auto' ? '✨ AI 定速' : '🎼 视觉速度';
      desc.textContent = `${prefix} ${eff.bpm} BPM · ${eff.zone.label.split('·')[0].trim()}`;
      desc.title = eff.reason || eff.zone.summary || desc.textContent;
    }
    if ($('audioModeLabel')) {
      if (state.audio && !state.audio.synthetic) {
        const overrideHint = eff.bpm !== state.audio.bpm ? ` → AI视觉 ${eff.bpm} BPM` : '';
        $('audioModeLabel').textContent = `真实音频 · ${state.audio.bpm} BPM${overrideHint}`;
      } else {
        $('audioModeLabel').textContent = `AI 视觉节奏 · ${eff.bpm} BPM`;
      }
    }
  }

  function applyRhythmZoneSelection(zoneId, explicitBpm = 0, { applyStyle = true } = {}) {
    const valid = ['auto', 'slow_ballad', 'mid_groove', 'dance_pop', 'fast_kinetic'];
    const zId = valid.includes(zoneId) ? zoneId : 'auto';
    state.config.rhythmZone = zId;
    if (explicitBpm > 0) {
      state.config.targetBpm = Math.max(55, Math.min(210, Math.round(explicitBpm)));
    } else if (zId === 'auto') {
      state.config.targetBpm = 0;
    } else {
      const rec = window.KLDirector.GOLDEN_BPM_RECIPES[zId];
      state.config.targetBpm = rec ? rec.bpm : 98;
    }

    const eff = getEffectiveTempoInfo();
    const targetZoneId = zId === 'auto' ? (eff.zone ? eff.zone.id : 'mid_groove') : zId;
    const rec = applyStyle ? window.KLDirector.GOLDEN_BPM_RECIPES[targetZoneId] : null;
    if (rec) {
      state.config.layout = rec.layout;
      state.config.transition = rec.transition;
      state.config.fontPack = rec.fontPack;
      state.config.camera = rec.camera;
      state.config.camAmount = rec.camAmount;
      state.config.chaos = rec.chaos;
      state.config.beatSnap = rec.beatSnap;
      state.config.fontScale = rec.fontScale;
      state.config.fontWeightOverride = rec.fontWeightOverride;
      state.config.letterSpacingDelta = rec.letterSpacingDelta;
      state.config.glowStrength = rec.glowStrength;
      state.config.strokeWidth = rec.strokeWidth;
      state.config.shadowStrength = rec.shadowStrength;
      const keepCoverPal = state.coverPalette && state.config.autoCoverColor !== false;
      state.config.accentColor = keepCoverPal ? state.coverPalette.accentColor : rec.accentColor;
      state.config.textColor = keepCoverPal ? state.coverPalette.textColor : rec.textColor;
      state.config.customVisual = (rec.customVisual && rec.customVisual.motif && rec.customVisual.motif !== 'none')
        ? {
            ...rec.customVisual,
            motifColor: keepCoverPal ? state.coverPalette.accentColor : rec.customVisual.motifColor,
            customTag: rec.customVisual.customTag ? `${rec.customVisual.customTag.split('·')[0].trim()} · ${eff.bpm} BPM` : ''
          }
        : null;
      // Clear per-line layout/transition locks so the new rhythm zone breathes cleanly across the song
      for (const id of Object.keys(state.config.overrides || {})) {
        const ov = state.config.overrides[id];
        if (!ov) continue;
        delete ov.layout;
        delete ov.transition;
      }
      for (const x of $('presetRow').children) x.classList.remove('active');
    }

    syncAllControlsFromConfig();
    replanOnly();
    markAllLinesDirty();
    updateChatContextBar();
    pushLiveStudioState();
    const labelTxt = zId === 'auto'
      ? `自动节奏 (${eff.bpm} BPM · ${eff.zone.label})`
      : `${eff.bpm} BPM · ${eff.zone.label}`;
    recordSessionStep(`节奏区间：${labelTxt}`);
    toast(`🎼 已切换至 ${labelTxt}`);
  }

  // ---- Recompile LRC -> Plan ----
  let _rawLineUidSeq = 1;
  function ensureRawLineUids() {
    for (const rl of (state.rawLines || [])) {
      if (rl && !rl._uid) rl._uid = 'rl_' + (_rawLineUidSeq++);
    }
  }

  function getTotalOffsetSec() {
    return (((state.lrcMeta && state.lrcMeta.offsetMs) || 0) + (state.config.offsetMs || 0)) / 1000;
  }

  function cloneRawLines(list) {
    const src = list || state.rawLines || [];
    return typeof structuredClone === 'function' ? structuredClone(src) : JSON.parse(JSON.stringify(src));
  }

  function syncRawLrcTextFromRawLines() {
    if (window.KLParser && window.KLParser.serializeLRC) {
      state.rawLrcText = window.KLParser.serializeLRC(state.rawLines, state.lrcMeta);
    }
  }

  function rebuildFromLrc(keepOverrides = true) {
    if (!keepOverrides) {
      state.config.overrides = {};
      state.config.suppressedBreaks = [];
    }
    ensureRawLineUids();
    if (!state.rawLines.length) {
      state.lines = [];
      replanOnly();
      return;
    }

    const prevOvByUid = new Map();
    const prevDirtyUids = new Set();
    const prevCheckedUids = new Set();
    let prevSelUid = null;
    if (keepOverrides && Array.isArray(state.lines) && state.lines.length) {
      for (const L of state.lines) {
        if (!L._uid) continue;
        if (state.config.overrides[L.id]) prevOvByUid.set(L._uid, state.config.overrides[L.id]);
        if (state.dirtyLineIds.has(L.id)) prevDirtyUids.add(L._uid);
        if (state.checkedLineIds.has(L.id)) prevCheckedUids.add(L._uid);
        if (L.id === state.selectedLineId) prevSelUid = L._uid;
      }
    }

    const offsetSec = getTotalOffsetSec();
    const effBpm = (state.audio && !state.audio.synthetic && state.audio.bpm)
      ? state.audio.bpm
      : (Number(state.config.targetBpm) || 0);
    const baseLines = window.KLParser.prepLines(state.rawLines, {
      dropTrans: state.config.dropTrans,
      insertBreaks: state.config.insertBreaks,
      suppressedBreaks: state.config.suppressedBreaks,
      offsetSec,
      audio: state.audio,
      bpm: effBpm
    });

    // Remap line overrides / selection cleanly by _uid whenever break count shifts (e.g. after audio vocal-end detection!)
    if (keepOverrides && prevOvByUid.size > 0) {
      const remappedOv = {};
      const remappedDirty = new Set();
      const remappedChecked = new Set();
      let remappedSel = null;
      for (const L of baseLines) {
        if (!L._uid) continue;
        if (prevOvByUid.has(L._uid)) remappedOv[L.id] = prevOvByUid.get(L._uid);
        if (prevDirtyUids.has(L._uid)) remappedDirty.add(L.id);
        if (prevCheckedUids.has(L._uid)) remappedChecked.add(L.id);
        if (prevSelUid && L._uid === prevSelUid) remappedSel = L.id;
      }
      state.config.overrides = remappedOv;
      state.dirtyLineIds = remappedDirty;
      state.checkedLineIds = remappedChecked;
      if (remappedSel != null) state.selectedLineId = remappedSel;
    }

    // Apply any per-line text edits saved in overrides
    for (const L of baseLines) {
      const ov = state.config.overrides[L.id];
      if (ov && typeof ov.text === 'string' && ov.text.trim() !== '' && ov.text !== L.text) {
        L.text = ov.text.trim();
        const pm = window.KLParser.parseManualLineGroups ? window.KLParser.parseManualLineGroups(L.text) : { words: window.KLParser.tokenize(L.text), manualGroups: null };
        L.words = pm.words;
        L.manualGroups = pm.manualGroups;
        L.wordTimes = window.KLParser.wordTimes(L.words, L.t, L.end);
      }
    }

    state.lines = baseLines;
    replanOnly();
  }

  function updateCollapseSummaryTags() {
    const cf = state.config.customFonts || {};
    const activeFonts = [...new Set(Object.values(cf).filter(Boolean))];
    const fontTag = $('sysFontCountTag');
    if (fontTag) {
      fontTag.textContent = activeFonts.length
        ? activeFonts.slice(0, 2).join(' / ')
        : `本机 ${state.systemFonts.length} 款`;
    }
    const swTag = $('switchesSummaryTag');
    if (swTag) {
      const checks = ['chkChoreo', 'chkVocalSync', 'chkBeatSnap', 'chkCarry', 'chkReadability', 'chkSafeVert', 'chkChorusBg', 'chkDropTrans', 'chkBreaks'];
      const onCnt = checks.filter(id => $(id) && $(id).checked).length;
      swTag.textContent = `${onCnt}/${checks.length} 开启`;
    }
    const moodTag = $('songMoodTag');
    if (moodTag && window.KLDirector && window.KLDirector.detectSongMood) {
      const m = window.KLDirector.detectSongMood({ lines: state.lines, audio: state.audio, config: state.config });
      moodTag.textContent = `${m.label}·${m.bpm}BPM`;
    }
    updateRhythmZoneUI();
  }

  function replanOnly(opts = {}) {
    const rebuildList = opts.rebuildList !== false;
    if (canvas.width !== state.config.width) canvas.width = state.config.width;
    if (canvas.height !== state.config.height) canvas.height = state.config.height;

    const effTempo = getEffectiveTempoInfo();
    const plan = window.KLLayout.planTimeline(state.lines, {
      ...state.config,
      targetBpm: effTempo.bpm,
      audio: state.audio,
      title: state.lrcMeta.title || 'Yinsangc Lyrics',
      artist: state.lrcMeta.artist || ''
    });

    // Extend total duration if loaded audio/video is longer
    if (state.audioFileInfo && state.audioFileInfo.duration > plan.totalDuration) {
      plan.totalDuration = state.audioFileInfo.duration;
    }
    if (state.videoFileInfo && state.videoFileInfo.duration > plan.totalDuration) {
      plan.totalDuration = state.videoFileInfo.duration;
    }

    state.plan = plan;
    $('seekSlider').max = plan.totalDuration.toFixed(2);
    if (state.currentTime > plan.totalDuration) state.currentTime = 0;

    if (rebuildList) {
      renderTimelineMarkers();
      renderLinesList();
      updateInspector();
    }
    updateStatsTag();
    updateCollapseSummaryTags();
    drawNow();
    saveActiveWorkspaceSnapshot();
  }

  // Coalesce high-frequency slider drags to 1 RAF/frame and avoid tearing down #linesList DOM while dragging!
  function scheduleReplan({ rebuildList = false } = {}) {
    if (rebuildList) state.pendingRebuildList = true;
    if (state.replanRafId) return;
    state.replanRafId = requestAnimationFrame(() => {
      state.replanRafId = 0;
      const doList = state.pendingRebuildList;
      state.pendingRebuildList = false;
      replanOnly({ rebuildList: doList });
    });
  }

  // Zero-replan <0.3ms fast path for live color picker dragging
  function applyColorsFast(singleLineId = null) {
    if (!state.plan) return;
    state.plan.config.accentColor = state.config.accentColor;
    state.plan.config.textColor = state.config.textColor;
    for (const L of state.plan.lines) {
      if (singleLineId != null && L.id !== singleLineId) continue;
      const ov = state.config.overrides[L.id];
      L.accentColor = (ov && ov.accent) || state.config.accentColor;
      L.textColor = state.config.textColor;
    }
    updateCoverSwatchSelection();
    drawNow();
    pushLiveStudioState();
  }

  function updateCoverSwatchSelection() {
    const row = $('coverSwatchesRow');
    if (!row) return;
    const acc = String(state.config.accentColor || '').toLowerCase();
    const txt = String(state.config.textColor || '').toLowerCase();
    for (const btn of row.querySelectorAll('.cover-swatch')) {
      const c = String(btn.dataset.color || '').toLowerCase();
      btn.classList.toggle('is-accent', c === acc);
      btn.classList.toggle('is-text', c === txt && c !== acc);
    }
  }

  function applyCoverPaletteColors(pal, { recordStep = false, showToast = false } = {}) {
    if (!pal || !pal.accentColor) return;
    state.config.accentColor = pal.accentColor;
    if (pal.textColor) state.config.textColor = pal.textColor;
    if (state.config.customVisual && state.config.customVisual.motif && state.config.customVisual.motif !== 'none') {
      state.config.customVisual.motifColor = pal.accentColor;
    }
    $('colAccent').value = state.config.accentColor;
    $('colAccentHex').textContent = state.config.accentColor + ' 强调';
    $('colText').value = state.config.textColor;
    $('colTextHex').textContent = state.config.textColor + ' 主字';
    applyColorsFast();
    markAllLinesDirty();
    if (recordStep) recordSessionStep(`封面主色：${state.config.accentColor}`);
    if (showToast) toast(`🎨 已应用专辑封面配色：强调 ${state.config.accentColor} / 主字 ${state.config.textColor}`);
  }

  function renderCoverPaletteUI() {
    const bar = $('coverPaletteBar');
    const img = $('coverThumbImg');
    const row = $('coverSwatchesRow');
    const lbl = $('coverPaletteLabel');
    if (!bar || !row) return;
    const pal = state.coverPalette;
    if (!pal || !Array.isArray(pal.swatches) || !pal.swatches.length) {
      bar.style.display = 'none';
      if (img) img.removeAttribute('src');
      row.innerHTML = '';
      return;
    }
    bar.style.display = 'flex';
    if (img) {
      if (pal.coverDataUrl) {
        img.src = pal.coverDataUrl;
        img.style.display = 'block';
      } else {
        img.style.display = 'none';
      }
    }
    if (lbl) {
      lbl.textContent = '封面色板 · 左强调/右主字';
      lbl.title = `已从 ${pal.sourceFormat || '内嵌'} 专辑封面提取主色：左键设为强调色，右键设为主字色`;
    }
    row.innerHTML = '';
    for (const hex of pal.swatches) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cover-swatch';
      btn.dataset.color = hex;
      btn.style.background = hex;
      btn.title = `${hex} — 左键设为强调色，右键设为主字色`;
      btn.addEventListener('click', () => {
        state.config.accentColor = hex;
        if (state.config.customVisual && state.config.customVisual.motif && state.config.customVisual.motif !== 'none') {
          state.config.customVisual.motifColor = hex;
        }
        $('colAccent').value = hex;
        $('colAccentHex').textContent = hex + ' 强调';
        applyColorsFast();
        markAllLinesDirty();
        recordSessionStep(`封面强调色：${hex}`);
        toast(`🎨 强调色已设为封面色 ${hex}`);
      });
      btn.addEventListener('contextmenu', e => {
        e.preventDefault();
        state.config.textColor = hex;
        $('colText').value = hex;
        $('colTextHex').textContent = hex + ' 主字';
        applyColorsFast();
        markAllLinesDirty();
        recordSessionStep(`封面主字色：${hex}`);
        toast(`🎨 主字色已设为封面色 ${hex}`);
      });
      row.appendChild(btn);
    }
    updateCoverSwatchSelection();
  }

  function updateStatsTag() {
    const real = state.lines.filter(l => l.text);
    const wordSynced = state.rawLines.some(l => l.wt && l.wt.length);
    const chCount = real.filter(l => l.chorus).length;
    $('lrcStatTag').textContent = real.length
      ? `${real.length} 句${wordSynced ? '·逐字' : ''}`
      : '未载入';
    $('lineCountLabel').textContent = `${state.plan ? state.plan.lines.length : 0} 句`;
    $('exportSummaryHint').textContent = `画幅 ${state.config.width}×${state.config.height} · 时长 ${window.KLParser.formatTime(state.plan ? state.plan.totalDuration : 0)}`;
    if (typeof updateChatContextBar === 'function') updateChatContextBar();
    if (typeof pushLiveStudioState === 'function') pushLiveStudioState();
  }

  function renderTimelineMarkers() {
    const box = $('timelineMarkers');
    box.innerHTML = '';
    if (!state.plan || !state.plan.totalDuration) return;
    const total = state.plan.totalDuration;
    const colors = { verse: '#64748b', pre: '#fbbf24', chorus: '#ff4d6d', bridge: '#a78bfa', break: '#22d3ee' };
    for (const L of state.plan.lines) {
      const d = document.createElement('div');
      d.className = 'timeline-marker';
      d.style.left = ((L.t / total) * 100).toFixed(2) + '%';
      d.style.width = Math.max(0.4, ((L.dur / total) * 100)).toFixed(2) + '%';
      d.style.background = colors[L.secType] || '#64748b';
      box.appendChild(d);
    }
  }

  const SEC_CN = { verse: '主歌', pre: '导歌', chorus: '副歌', bridge: '桥段', break: '间奏' };
  const PACE_TAG = { snap: '⚡卡点', build: '📈蓄力', float: '☁️缓入', normal: '' };
  const LAYER_TAG = { bg_emphasis: '底层大字', hero_solo: '顶层爆词', whisper_note: '轻语角标', standard: '' };

  function getRenderableLines() {
    if (!state.plan || !Array.isArray(state.plan.lines)) return [];
    return state.plan.lines.filter(l => (!l.isBreak && l.text) || (l.isBreak && l.units && l.units.length));
  }

  function markLineDirty(lineId) {
    if (lineId == null || !Number.isFinite(Number(lineId))) return;
    state.dirtyLineIds.add(Number(lineId));
    updateLineSelectionUI();
  }

  function markLinesDirty(ids) {
    if (!Array.isArray(ids)) return;
    for (const id of ids) {
      if (Number.isFinite(Number(id))) state.dirtyLineIds.add(Number(id));
    }
    updateLineSelectionUI();
  }

  function markAllLinesDirty() {
    for (const L of getRenderableLines()) {
      state.dirtyLineIds.add(L.id);
    }
    updateLineSelectionUI();
  }

  function clearDirtyLines(ids) {
    if (!ids) {
      state.dirtyLineIds.clear();
    } else {
      for (const id of ids) state.dirtyLineIds.delete(Number(id));
    }
    updateLineSelectionUI();
  }

  function getTargetReplaceSelection() {
    const validLines = getRenderableLines();
    const validMap = new Map(validLines.map(l => [l.id, l]));
    const checked = [...state.checkedLineIds].filter(id => validMap.has(id)).sort((a, b) => a - b);
    if (checked.length) {
      return { ids: checked, lines: checked.map(id => validMap.get(id)), source: 'checked', label: '勾选' };
    }
    const dirty = [...state.dirtyLineIds].filter(id => validMap.has(id)).sort((a, b) => a - b);
    if (dirty.length) {
      return { ids: dirty, lines: dirty.map(id => validMap.get(id)), source: 'dirty', label: '已改' };
    }
    if (state.selectedLineId != null && validMap.has(state.selectedLineId)) {
      return { ids: [state.selectedLineId], lines: [validMap.get(state.selectedLineId)], source: 'selected', label: '当前句' };
    }
    return { ids: [], lines: [], source: 'none', label: '' };
  }

  function renderChatJyLinePicker() {
    const box = $('chatJyLinePicker');
    const list = $('chatJyPickerList');
    const info = $('chatJyPickerInfo');
    if (!box || !list) return;
    const validLines = getRenderableLines();
    const dirtyCount = validLines.filter(l => state.dirtyLineIds.has(l.id)).length;
    const checkedCount = validLines.filter(l => state.checkedLineIds.has(l.id)).length;
    if (info) {
      info.textContent = checkedCount
        ? `已勾选 ${checkedCount} 句（已改 ${dirtyCount} 句）`
        : (dirtyCount ? `检测到 ${dirtyCount} 句已修改 · 可直接替换或手动勾选` : `勾选任意单句/多句单独渲染替换`);
    }
    if (box.style.display === 'none') return;

    list.innerHTML = '';
    validLines.forEach((L, idx) => {
      const isDirty = state.dirtyLineIds.has(L.id);
      const isChecked = state.checkedLineIds.has(L.id);
      const row = document.createElement('label');
      row.className = 'jy-picker-row' + (isDirty ? ' dirty' : '') + (isChecked ? ' checked' : '');
      row.innerHTML = `
        <input type="checkbox" class="line-chk" ${isChecked ? 'checked' : ''}>
        <span class="jy-picker-time">#${idx + 1} ${window.KLParser.formatTime(L.t)}</span>
        <span class="jy-picker-text">${L.isBreak ? '♪ 间奏歌名页' : escapeHtml(L.text)}</span>
        ${isDirty ? '<span class="dirty-pill">已改</span>' : ''}
      `;
      const chk = row.querySelector('input');
      chk.addEventListener('change', () => {
        if (chk.checked) state.checkedLineIds.add(L.id);
        else state.checkedLineIds.delete(L.id);
        updateLineSelectionUI();
      });
      list.appendChild(row);
    });
  }

  function updateLineSelectionUI() {
    const validLines = getRenderableLines();
    const validIds = new Set(validLines.map(l => l.id));
    for (const id of [...state.dirtyLineIds]) if (!validIds.has(id)) state.dirtyLineIds.delete(id);
    for (const id of [...state.checkedLineIds]) if (!validIds.has(id)) state.checkedLineIds.delete(id);

    const dirtyCount = state.dirtyLineIds.size;
    const checkedCount = state.checkedLineIds.size;
    const target = getTargetReplaceSelection();

    const dirtyPill = $('dirtyCountPill');
    if (dirtyPill) {
      dirtyPill.style.display = dirtyCount ? 'inline-flex' : 'none';
      dirtyPill.textContent = `● 已改 ${dirtyCount} 句`;
    }
    const chkText = $('checkedCountText');
    if (chkText) {
      if (checkedCount) chkText.textContent = `已选 ${checkedCount} 句（可单独渲染替换）`;
      else if (dirtyCount) chkText.textContent = `未勾选（将默认替换 ${dirtyCount} 句已改）`;
      else chkText.textContent = '勾选单句/多句可单独渲染替换';
    }

    const btnChatRep = $('btnChatJyReplaceSelected');
    if (btnChatRep) {
      const strat = ($('selChatJyReplaceMode') && $('selChatJyReplaceMode').value) || 'inplace_lossless';
      const isFree = strat === 'inplace_lossless';
      if (target.ids.length) {
        btnChatRep.textContent = isFree
          ? `🔒 0积分换源${target.label} (${target.ids.length})`
          : `💳 MCP替换${target.label} (${target.ids.length})`;
        btnChatRep.disabled = false;
      } else {
        btnChatRep.textContent = isFree ? '🔒 0积分换源 (0)' : '💳 MCP替换 (0)';
        btnChatRep.disabled = true;
      }
    }
    const btnPickToggle = $('btnChatJyTogglePicker');
    if (btnPickToggle) {
      const badgeCnt = checkedCount || dirtyCount;
      btnPickToggle.textContent = badgeCnt ? `☑ 挑句(${badgeCnt})` : '☑ 挑句';
    }

    // Sync checkboxes & dirty pills in right-hand #linesList without full DOM teardown when possible
    const listEl = $('linesList');
    if (listEl) {
      for (const el of listEl.children) {
        const id = Number(el.dataset.id);
        const isDirty = state.dirtyLineIds.has(id);
        const isChecked = state.checkedLineIds.has(id);
        el.classList.toggle('dirty', isDirty);
        el.classList.toggle('checked', isChecked);
        const chk = el.querySelector('.line-chk');
        if (chk) chk.checked = isChecked;
        const dp = el.querySelector('.dirty-pill');
        if (dp) dp.style.display = isDirty ? 'inline-flex' : 'none';
      }
    }

    renderChatJyLinePicker();
    if (typeof updateStyleCopyButtonsUI === 'function') updateStyleCopyButtonsUI();
  }

  function renderLinesList() {
    const list = $('linesList');
    list.innerHTML = '';
    if (!state.plan) return;
    const banner = $('directorBanner');
    if (state.directorBlueprint && state.directorBlueprint.directorSummary) {
      banner.innerHTML = `<strong>🧠 导演思路：</strong>${escapeHtml(state.directorBlueprint.directorSummary)}`;
      banner.classList.add('show');
    } else {
      banner.classList.remove('show');
    }

    if (!state.plan.lines.length) {
      const empty = document.createElement('div');
      empty.className = 'lines-empty-box';
      empty.innerHTML = '<div>当前没有歌词</div><button class="btn btn-sm btn-add-line" id="btnAddFirstLine">＋ 添加第一句歌词</button>';
      const addFirst = empty.querySelector('#btnAddFirstLine');
      if (addFirst) addFirst.addEventListener('click', () => addLyricLine({ atCurrentTime: true }));
      list.appendChild(empty);
      updateLineSelectionUI();
      return;
    }

    state.plan.lines.forEach((L, idx) => {
      const ov = state.config.overrides[L.id];
      const hasPersp = !!(window.KLRenderer && window.KLRenderer.hasActivePerspective && window.KLRenderer.hasActivePerspective(L.perspective));
      const splitMode = (L.splitExport === 'layers' || L.splitExport === 'chunks') ? L.splitExport : 'none';
      const hasCustom = !!(hasPersp || splitMode !== 'none' || (ov && (ov.layout && ov.layout !== 'auto' || ov.transition && ov.transition !== 'auto' || ov.text || ov.yOffset || (ov.scale && ov.scale !== 1) || ov.accent || ov.heroWord || (ov.pacing && ov.pacing !== 'normal') || (ov.layerRole && ov.layerRole !== 'standard') || ov.fontFamily)));
      const isDirty = state.dirtyLineIds.has(L.id);
      const isChecked = state.checkedLineIds.has(L.id);
      const el = document.createElement('div');
      el.className = 'line-item'
        + (L.id === state.selectedLineId ? ' selected' : '')
        + (isDirty ? ' dirty' : '')
        + (isChecked ? ' checked' : '');
      el.dataset.id = L.id;

      const layObj = window.KLLayout.LAYOUT_OPTIONS.find(x => x.value === L.layout);
      const layShort = layObj ? layObj.label.replace(/\s*\(.*\)/, '') : L.layout;
      const paceBadge = PACE_TAG[L.pacing] ? `<span class="lay-pill">${PACE_TAG[L.pacing]}</span>` : '';
      const layerBadge = LAYER_TAG[L.layerRole] ? `<span class="lay-pill" style="color:#67e8f9;border-color:rgba(34,211,238,0.35)">${LAYER_TAG[L.layerRole]}</span>` : '';
      const perspBadge = hasPersp ? `<span class="lay-pill persp-tag" title="本句已开启 3D 透视 / 四角贴面">3D</span>` : '';
      const splitBadge = splitMode === 'layers'
        ? `<span class="lay-pill split-tag" title="本句导出时按前景/主词/背景拆成多条独立素材">拆层</span>`
        : (splitMode === 'chunks' ? `<span class="lay-pill split-tag" title="本句导出时按行/词块拆成多块独立素材">分块</span>` : '');
      const noteHtml = L.directorNote ? `<div class="line-note">${escapeHtml(L.directorNote)}</div>` : '';
      const timeRangeTip = `${window.KLParser.formatTime(L.t)} → ${window.KLParser.formatTime(L.end)}（${L.dur.toFixed(2)}s）`;
      const delBtnHtml = L.isBreak
        ? '<button class="btn-line-del" title="删除此间奏停顿（不展示歌名页，可按 Ctrl+Z 撤销）">×</button>'
        : '<button class="btn-line-del" title="删除此句（可按 Ctrl+Z 撤销）">×</button>';

      el.innerHTML = `
        <div class="line-meta">
          <div class="line-chk-wrap">
            <input type="checkbox" class="line-chk" title="勾选此句用于单独渲染替换（支持 Shift 连选）" ${isChecked ? 'checked' : ''}>
            <span class="line-time" title="${timeRangeTip}">#${idx + 1} ${window.KLParser.formatTime(L.t)}</span>
          </div>
          <div class="line-badges">
            <span class="dirty-pill" style="display:${isDirty ? 'inline-flex' : 'none'}">● 已改</span>
            <span class="sec-pill sec-${L.secType}">${SEC_CN[L.secType] || '主歌'}</span>
            ${perspBadge}${splitBadge}${paceBadge}${layerBadge}
            <span class="lay-pill ${hasCustom ? 'custom' : ''}">${layShort}</span>
            ${delBtnHtml}
          </div>
        </div>
        <div class="line-text">${L.isBreak ? '♪ 间奏停顿（自动展示歌名）' : escapeHtml(L.text).replace(/\r?\n/g, ' <span class="line-br-tag">↵</span> ')}</div>
        ${noteHtml}
      `;
      const delBtn = el.querySelector('.btn-line-del');
      if (delBtn) {
        delBtn.addEventListener('click', ev => {
          ev.stopPropagation();
          deleteLyricLine(L.id);
        });
      }
      const chk = el.querySelector('.line-chk');
      chk.addEventListener('click', ev => {
        ev.stopPropagation();
        if (ev.shiftKey && state.lastCheckedLineIdx >= 0 && state.plan) {
          const lo = Math.min(state.lastCheckedLineIdx, idx);
          const hi = Math.max(state.lastCheckedLineIdx, idx);
          for (let k = lo; k <= hi; k++) {
            const item = state.plan.lines[k];
            if (item) {
              if (chk.checked) state.checkedLineIds.add(item.id);
              else state.checkedLineIds.delete(item.id);
            }
          }
        } else {
          if (chk.checked) state.checkedLineIds.add(L.id);
          else state.checkedLineIds.delete(L.id);
        }
        state.lastCheckedLineIdx = idx;
        updateLineSelectionUI();
      });
      el.addEventListener('click', () => {
        if (state.selectedLineId !== L.id) {
          state.splitSoloKey = null;
          if (state.cornerPinActive) setCornerPinMode(false);
        }
        state.selectedLineId = L.id;
        seekTo(L.t + Math.min(0.45, L.dur * 0.35));
        highlightSelectedListItem();
        updateInspector();
        updateLineSelectionUI();
      });
      list.appendChild(el);
    });
    updateLineSelectionUI();
  }

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function highlightSelectedListItem() {
    for (const el of $('linesList').children) {
      const id = Number(el.dataset.id);
      el.classList.toggle('selected', id === state.selectedLineId);
      el.classList.toggle('playing', state.plan && state.activeLineIdx >= 0 && state.plan.lines[state.activeLineIdx]?.id === id);
    }
  }

  // ---- One-Click Live Word Tap-to-Sync ("随歌敲词") ----
  state.tapSync = { active: false, lineId: null, words: [], times: [], lineT: 0, lineEnd: 0 };

  function updateTapSyncButtonUI(L) {
    const btn = $('btnTapSyncLine');
    const clr = $('btnTapSyncClear');
    if (!btn) return;
    const isRec = !!(state.tapSync && state.tapSync.active && L && state.tapSync.lineId === L.id);
    const hasWt = !!(L && L.hasWordTimes);
    btn.classList.toggle('is-recording', isRec);
    btn.classList.toggle('has-word-times', !isRec && hasWt);
    btn.textContent = isRec ? '⏺ 敲词中' : (hasWt ? '🎹 已对词' : '🎹 敲词');
    if (clr) clr.style.display = hasWt ? 'inline-flex' : 'none';
    if (state.tapSync && state.tapSync.active && L && state.tapSync.lineId !== L.id) {
      stopTapSyncLine(false);
    }
  }

  function renderTapSyncBar() {
    const bar = $('tapSyncBar');
    const box = $('tapSyncWords');
    const st = $('tapSyncStatus');
    if (!bar || !box) return;
    const ts = state.tapSync;
    if (!ts || !ts.active) {
      bar.style.display = 'none';
      return;
    }
    bar.style.display = 'block';
    const idx = ts.times.length;
    const curW = ts.words[idx] || '';
    if (st) {
      st.innerHTML = idx < ts.words.length
        ? `🎹 敲第 <b>${idx + 1}/${ts.words.length}</b> 词「<b>${escapeHtml(curW)}</b>」· 按 <b>K</b> / <b>空格</b> / <b>Enter</b>（退格撤回）`
        : '✅ 本句全部词已完成敲点！';
    }
    box.innerHTML = ts.words.map((w, i) => {
      const cls = i < idx ? 'tap-word-chip done' : (i === idx ? 'tap-word-chip active' : 'tap-word-chip');
      const tTag = i < idx ? ` <small>${(ts.times[i] - ts.lineT).toFixed(2)}s</small>` : '';
      return `<span class="${cls}">${escapeHtml(w)}${tTag}</span>`;
    }).join('');
  }

  function startTapSyncLine() {
    const L = state.plan && state.plan.lines.find(x => x.id === state.selectedLineId);
    if (!L || L.isBreak || !L.words || !L.words.length) {
      toast('请先选中一句有词的歌词');
      return;
    }
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    state.tapSync = {
      active: true,
      lineId: L.id,
      words: L.words.slice(),
      times: [],
      lineT: L.t,
      lineEnd: L.end
    };
    updateTapSyncButtonUI(L);
    renderTapSyncBar();
    const preRoll = Math.max(0, L.t - 0.65);
    seekTo(preRoll);
    if (!state.playing) togglePlay();
    toast(`随歌敲词已开始（已提前 0.65s 预卷）：唱到高亮词就按 K / 空格 / Enter！`);
  }

  function recordTapSyncWord() {
    const ts = state.tapSync;
    if (!ts || !ts.active) return;
    const idx = ts.times.length;
    if (idx >= ts.words.length) {
      stopTapSyncLine(true);
      return;
    }
    // Compensate ~35ms human ear-to-finger reaction latency so highlight hits right ON the vocal onset!
    const rawTap = Math.max(0, state.currentTime - 0.035);
    const prevT = idx > 0 ? ts.times[idx - 1] : Math.max(0, ts.lineT - 0.25);
    const clampedT = idx === 0
      ? Math.max(Math.max(0, ts.lineT - 0.25), Math.min(ts.lineEnd - 0.12, rawTap))
      : Math.max(prevT + 0.05, Math.min(ts.lineEnd - 0.06, rawTap));
    ts.times.push(clampedT);
    renderTapSyncBar();
    if (ts.times.length >= ts.words.length) {
      stopTapSyncLine(true);
    }
  }

  function stopTapSyncLine(commit) {
    const ts = state.tapSync;
    if (!ts || !ts.active) return;
    const lineId = ts.lineId;
    const words = ts.words.slice();
    const times = ts.times.slice();
    state.tapSync = { active: false, lineId: null, words: [], times: [], lineT: 0, lineEnd: 0 };
    if (state.playing) togglePlay();
    renderTapSyncBar();
    const L = state.plan && state.plan.lines.find(x => x.id === lineId);
    if (commit && L && times.length > 0) {
      const rawIdx = findRawLineIndexForPlanLine(L);
      if (rawIdx >= 0 && state.rawLines[rawIdx]) {
        const offsetSec = getTotalOffsetSec();
        if (times.length < words.length) {
          const lastT = times[times.length - 1];
          const rem = words.slice(times.length);
          const rest = window.KLParser.wordTimes(rem, Math.min(L.end - 0.12, lastT + 0.12), L.end);
          for (const rt of rest) times.push(rt);
        }
        const baseWt = times.map(tVal => Number(Math.max(0, tVal - offsetSec).toFixed(3)));
        state.rawLines[rawIdx].explicitWords = words;
        state.rawLines[rawIdx].wt = baseWt;
        if (Math.abs(baseWt[0] - state.rawLines[rawIdx].t) <= 0.35) {
          state.rawLines[rawIdx].t = baseWt[0];
        }
        syncRawLrcTextFromRawLines();
        state.dirtyLineIds.add(lineId);
        rebuildFromLrc(true);
        recordSessionStep(`第 ${lineId + 1} 句 · 随歌敲词精对 (${words.length} 词)`);
        seekTo(Math.max(0, L.t - 0.25));
        toast(`✅ 已记录本句 ${words.length} 个词的精确唱词时间（支持 LRC/剪映导出）！`);
      }
    }
    const curL = state.plan && state.plan.lines.find(x => x.id === state.selectedLineId);
    updateTapSyncButtonUI(curL);
  }

  function clearSelectedLineWordTimes() {
    const L = state.plan && state.plan.lines.find(x => x.id === state.selectedLineId);
    if (!L || L.isBreak) return;
    const rawIdx = findRawLineIndexForPlanLine(L);
    if (rawIdx >= 0 && state.rawLines[rawIdx]) {
      state.rawLines[rawIdx].wt = null;
      state.rawLines[rawIdx].explicitWords = null;
      syncRawLrcTextFromRawLines();
      state.dirtyLineIds.add(L.id);
      rebuildFromLrc(true);
      recordSessionStep(`第 ${L.id + 1} 句 · 恢复自动对词`);
      toast('已清除本句手动逐词点位，恢复人声自动对词');
    }
  }

  function updateInspector() {
    const L = state.plan && state.plan.lines.find(x => x.id === state.selectedLineId);
    if (!L || L.isBreak) {
      const isBrk = !!(L && L.isBreak);
      $('inspHeader').textContent = isBrk
        ? `间奏停顿 · ${window.KLParser.formatTime(L.t)} → ${window.KLParser.formatTime(L.end)}（可点右侧删间奏或插一句）`
        : '点击上方任意一句歌词微调';
      $('inspBody').style.display = 'none';
      $('btnResetLine').style.display = 'none';
      if ($('btnInsertAfterLine')) $('btnInsertAfterLine').style.display = isBrk ? 'inline-flex' : 'none';
      if ($('btnDeleteLine')) {
        $('btnDeleteLine').style.display = isBrk ? 'inline-flex' : 'none';
        $('btnDeleteLine').textContent = isBrk ? '🗑 删间奏' : '🗑 删句';
        $('btnDeleteLine').title = isBrk ? '删除此间奏停顿（保留空拍，可按 Ctrl+Z 撤销）' : '删除此句歌词（支持 Ctrl+Z 撤销）';
      }
      return;
    }
    const ov = state.config.overrides[L.id] || {};
    $('inspHeader').textContent = `微调第 ${L.id + 1} 句 · ${window.KLParser.formatTime(L.t)}`;
    $('inspBody').style.display = 'block';
    $('btnResetLine').style.display = 'inline-flex';
    if ($('btnInsertAfterLine')) $('btnInsertAfterLine').style.display = 'inline-flex';
    if ($('btnDeleteLine')) {
      $('btnDeleteLine').style.display = 'inline-flex';
      $('btnDeleteLine').textContent = '🗑 删句';
      $('btnDeleteLine').title = '删除此句歌词（支持 Ctrl+Z 撤销）';
    }
    if (document.activeElement !== $('inspText')) {
      $('inspText').value = ov.text != null ? ov.text : L.text;
    }
    updateTapSyncButtonUI(L);
    updateStyleCopyButtonsUI();
    if ($('inspStartTime')) $('inspStartTime').value = window.KLParser.formatTime(L.t);
    if ($('inspEndTime')) {
      $('inspEndTime').value = window.KLParser.formatTime(L.end);
      $('inspEndTime').classList.toggle('is-custom', !!L._hasEndHint);
    }
    if ($('inspDurTag')) $('inspDurTag').textContent = `${L.dur.toFixed(2)}s`;
    $('inspLayout').value = ov.layout || 'auto';
    $('inspTransition').value = ov.transition || 'auto';
    if ($('inspWrapRows')) $('inspWrapRows').value = String(ov.wrapRows != null ? ov.wrapRows : 0);
    if ($('inspWrapAlign')) $('inspWrapAlign').value = ov.wrapAlign || 'auto';
    if ($('inspMetaLabels')) {
      $('inspMetaLabels').value = ov.showMetaLabels === true ? 'show' : (ov.showMetaLabels === false ? 'hide' : 'auto');
    }
    if ($('btnRestoreLineDecos')) {
      const hidCnt = getHiddenElementsCountForLine(L.id);
      const hasDecoEdits = !!((ov.decoOverrides && Object.keys(ov.decoOverrides).length) || (ov.extraDecos && ov.extraDecos.length));
      $('btnRestoreLineDecos').textContent = hidCnt > 0 ? `↺ 恢复 ${hidCnt} 个隐藏元素` : (hasDecoEdits ? '↺ 重置本句装饰微调' : '↺ 恢复本句装饰元素');
      $('btnRestoreLineDecos').disabled = !hidCnt && !hasDecoEdits;
    }
    $('inspHeroWord').value = ov.heroWord || '';
    $('inspPacing').value = ov.pacing || 'normal';
    $('inspLayerRole').value = ov.layerRole || 'standard';
    $('inspFontRole').value = ov.fontRole || 'auto';
    if ($('inspFontFamily')) $('inspFontFamily').value = ov.fontFamily || '';
    const sc = Math.round((ov.scale || 1) * 100);
    $('inspScale').value = sc;
    $('inspScaleVal').textContent = sc + '%';
    const lsPct = Math.round((ov.letterSpacing || 0) * 100);
    if ($('inspLetterSpacing')) {
      $('inspLetterSpacing').value = lsPct;
      $('inspLsVal').textContent = (lsPct > 0 ? '+' : '') + lsPct + '%';
    }
    const xPct = Math.round((ov.xOffset || 0) * 100);
    if ($('inspX')) {
      $('inspX').value = xPct;
      $('inspXVal').textContent = (xPct > 0 ? '+' : '') + xPct + '%';
    }
    const yPct = Math.round((ov.yOffset || 0) * 100);
    $('inspY').value = yPct;
    $('inspYVal').textContent = (yPct > 0 ? '+' : '') + yPct + '%';
    const lspPct = Math.round((ov.lineSpacing != null ? ov.lineSpacing : 1.0) * 100);
    if ($('inspLineSpacing')) {
      $('inspLineSpacing').value = lspPct;
      $('inspLineSpVal').textContent = lspPct + '%';
    }
    const rotDeg = Math.round(ov.rotateDeg || 0);
    if ($('inspRotate')) {
      $('inspRotate').value = rotDeg;
      $('inspRotVal').textContent = (rotDeg > 0 ? '+' : '') + rotDeg + '°';
    }
    if ($('inspGlow')) {
      if (ov.glowStrength != null) {
        const gPct = Math.round(ov.glowStrength * 100);
        $('inspGlow').value = gPct;
        $('inspGlowVal').textContent = gPct + '%';
      } else {
        $('inspGlow').value = Math.round((state.config.glowStrength != null ? state.config.glowStrength : 1.0) * 100);
        $('inspGlowVal').textContent = '跟随全局';
      }
    }
    if ($('inspStroke')) {
      if (ov.strokeWidth != null) {
        $('inspStroke').value = ov.strokeWidth;
        $('inspStrokeVal').textContent = ov.strokeWidth + ' px';
      } else {
        $('inspStroke').value = Number(state.config.strokeWidth || 0);
        $('inspStrokeVal').textContent = '跟随全局';
      }
    }
    if ($('inspShadow')) {
      if (ov.shadowStrength != null) {
        const shPct = Math.round(ov.shadowStrength * 100);
        $('inspShadow').value = shPct;
        $('inspShadowVal').textContent = shPct + '%';
      } else {
        $('inspShadow').value = Math.round((state.config.shadowStrength != null ? state.config.shadowStrength : 1.0) * 100);
        $('inspShadowVal').textContent = '跟随全局';
      }
    }
    const opPct = Math.round((ov.opacity != null ? ov.opacity : 1.0) * 100);
    if ($('inspOpacity')) {
      $('inspOpacity').value = opPct;
      $('inspOpVal').textContent = opPct + '%';
    }
    $('inspAccent').value = ov.accent || state.config.accentColor;
    updatePerspectiveAndSplitInspectorUI(L, ov);
  }

  function getAdjacentNonBreakLine(curId, dir = -1) {
    if (!state.plan || !Array.isArray(state.plan.lines)) return null;
    const real = state.plan.lines.filter(l => l && !l.isBreak && l.text);
    const idx = real.findIndex(l => l.id === curId);
    if (idx < 0) return null;
    return real[idx + dir] || null;
  }

  function extractLineStyleSnapshot(L) {
    if (!L || L.isBreak) return null;
    const ov = state.config.overrides[L.id] || {};
    const deep = v => (v == null ? v : JSON.parse(JSON.stringify(v)));
    const snap = {
      layout: (ov.layout && ov.layout !== 'auto') ? ov.layout : (L.layout || 'auto'),
      transition: (ov.transition && ov.transition !== 'auto') ? ov.transition : (L.theme || 'auto'),
      pacing: ov.pacing || L.pacing || 'normal',
      layerRole: ov.layerRole || L.layerRole || 'standard',
      fontRole: ov.fontRole || L.fontRole || 'auto',
      fontFamily: ov.fontFamily != null ? ov.fontFamily : (L.fontFamily || ''),
      scale: ov.scale != null ? Number(ov.scale) : 1.0,
      letterSpacing: ov.letterSpacing != null ? Number(ov.letterSpacing) : 0,
      xOffset: ov.xOffset != null ? Number(ov.xOffset) : 0,
      yOffset: ov.yOffset != null ? Number(ov.yOffset) : 0,
      lineSpacing: ov.lineSpacing != null ? Number(ov.lineSpacing) : 1.0,
      wrapRows: ov.wrapRows != null ? Number(ov.wrapRows) : 0,
      wrapAlign: ov.wrapAlign || 'auto',
      rotateDeg: ov.rotateDeg != null ? Number(ov.rotateDeg) : 0,
      opacity: ov.opacity != null ? Number(ov.opacity) : 1.0,
      glowStrength: ov.glowStrength !== undefined ? ov.glowStrength : null,
      strokeWidth: ov.strokeWidth !== undefined ? ov.strokeWidth : null,
      shadowStrength: ov.shadowStrength !== undefined ? ov.shadowStrength : null,
      accent: ov.accent || undefined,
      beatSnap: ov.beatSnap,
      customVisual: ov.customVisual !== undefined ? deep(ov.customVisual) : undefined,
      showMetaLabels: ov.showMetaLabels !== undefined ? ov.showMetaLabels : undefined,
      decoOverrides: ov.decoOverrides ? deep(ov.decoOverrides) : undefined,
      extraDecos: ov.extraDecos ? deep(ov.extraDecos) : undefined,
      perspective: ov.perspective ? deep(ov.perspective) : (L.perspective ? deep(L.perspective) : null),
      splitExport: ov.splitExport || L.splitExport || 'none'
    };
    return { sourceLineNum: L.id + 1, sourceLayout: snap.layout, style: snap };
  }

  function applyLineStyleSnapshot(targetIds, styleSnap, { historyLabel = '粘贴单句样式', selectId = null } = {}) {
    if (!styleSnap || !styleSnap.style || !Array.isArray(targetIds) || !targetIds.length) return 0;
    const deep = v => (v == null ? v : JSON.parse(JSON.stringify(v)));
    let applied = 0;
    for (const rawId of targetIds) {
      const id = Number(rawId);
      const L = state.plan && state.plan.lines.find(x => x.id === id);
      if (!L || L.isBreak) continue;
      const prev = state.config.overrides[id] || {};
      const next = { ...prev, ...deep(styleSnap.style) };
      // Strictly preserve target line's own text, heroWord, secType and timestamps!
      if (prev.text !== undefined) next.text = prev.text; else delete next.text;
      if (prev.heroWord !== undefined) next.heroWord = prev.heroWord; else delete next.heroWord;
      if (prev.secType !== undefined) next.secType = prev.secType; else delete next.secType;
      if (next.accent === undefined) delete next.accent;
      if (next.customVisual === undefined) delete next.customVisual;
      if (next.showMetaLabels === undefined) delete next.showMetaLabels;
      if (next.decoOverrides === undefined) delete next.decoOverrides;
      if (next.extraDecos === undefined) delete next.extraDecos;
      if (next.beatSnap === undefined) delete next.beatSnap;
      if (next.glowStrength == null) delete next.glowStrength;
      if (next.strokeWidth == null) delete next.strokeWidth;
      if (next.shadowStrength == null) delete next.shadowStrength;
      state.config.overrides[id] = next;
      state.dirtyLineIds.add(id);
      applied++;
    }
    if (!applied) return 0;
    state.splitSoloKey = null;
    if (state.cornerPinActive) setCornerPinMode(false);
    if (selectId != null) state.selectedLineId = Number(selectId);
    replanOnly();
    if (selectId != null && state.plan) {
      const targetL = state.plan.lines.find(x => x.id === Number(selectId));
      if (targetL) seekTo(targetL.t + Math.min(0.45, targetL.dur * 0.35));
    }
    highlightSelectedListItem();
    updateInspector();
    updateLineSelectionUI();
    recordSessionStep(historyLabel);
    updateUndoBtn();
    return applied;
  }

  function updateStyleCopyButtonsUI() {
    const prevBtn = $('btnInheritPrevStyle');
    const nextBtn = $('btnApplyStyleNext');
    const pasteBtn = $('btnPasteLineStyle');
    const curId = state.selectedLineId;
    const prevL = curId != null ? getAdjacentNonBreakLine(curId, -1) : null;
    const nextL = curId != null ? getAdjacentNonBreakLine(curId, 1) : null;
    if (prevBtn) {
      prevBtn.disabled = !prevL;
      prevBtn.title = prevL
        ? `一键把上一句（#${prevL.id + 1}）的版式/动效/字体/配色/3D透视/拆轨复制到本句`
        : '已经是第一句，没有上一句可沿用';
    }
    if (nextBtn) {
      nextBtn.disabled = !nextL;
      nextBtn.title = nextL
        ? `直接把本句样式复制到下一句（#${nextL.id + 1}）并跳转预览`
        : '已经是最后一句';
    }
    if (pasteBtn) {
      const hasClip = !!(state.copiedLineStyle && state.copiedLineStyle.style);
      const checkedOther = [...state.checkedLineIds].filter(id => id !== curId);
      const multiChecked = state.checkedLineIds.size >= 2;
      pasteBtn.disabled = !hasClip;
      pasteBtn.classList.toggle('has-clip', hasClip);
      if (hasClip && multiChecked) {
        pasteBtn.textContent = `📥 粘到勾选(${state.checkedLineIds.size})`;
        pasteBtn.title = `把已复制的第 #${state.copiedLineStyle.sourceLineNum} 句样式一键批量粘贴到已勾选的 ${state.checkedLineIds.size} 句`;
      } else {
        pasteBtn.textContent = '📥 粘贴样式';
        pasteBtn.title = hasClip
          ? `将已复制的第 #${state.copiedLineStyle.sourceLineNum} 句样式粘贴到本句（勾选多句时可批量粘贴）`
          : '先点「📋 复制样式」，再选中目标句（或勾选多句）点此粘贴';
      }
    }
  }

  function updatePerspectiveAndSplitInspectorUI(L, ov) {
    const p = (ov && ov.perspective) || (L && L.perspective) || null;
    const hasPersp = !!(window.KLRenderer && window.KLRenderer.hasActivePerspective && window.KLRenderer.hasActivePerspective(p));
    const hasQuad = !!(p && Array.isArray(p.quad) && p.quad.length === 4);
    const pitch = Math.round((p && Number(p.pitch)) || 0);
    const yaw = Math.round((p && Number(p.yaw)) || 0);
    const depth = Math.round((p && p.depth != null ? Number(p.depth) : 55));
    if ($('inspPerspPitch')) {
      $('inspPerspPitch').value = pitch;
      $('inspPerspPitchVal').textContent = hasQuad ? '四角贴面' : ((pitch > 0 ? '+' : '') + pitch + '°');
    }
    if ($('inspPerspYaw')) {
      $('inspPerspYaw').value = yaw;
      $('inspPerspYawVal').textContent = hasQuad ? '四角贴面' : ((yaw > 0 ? '+' : '') + yaw + '°');
    }
    if ($('inspPerspDepth')) {
      $('inspPerspDepth').value = depth;
      $('inspPerspDepthVal').textContent = depth + '%';
    }
    const splitMode = ((ov && ov.splitExport) || (L && L.splitExport) || 'none');
    if ($('inspSplitExport')) $('inspSplitExport').value = splitMode;

    const pinBtn = $('btnToggleCornerPin');
    if (pinBtn) {
      pinBtn.classList.toggle('active', !!state.cornerPinActive);
      pinBtn.textContent = state.cornerPinActive ? '✅ 退出四角贴面' : (hasQuad ? '📐 编辑四角贴面' : '📐 画布拖四角贴面');
    }

    const box = $('inspPerspBox');
    const sum = $('inspPerspSummary');
    const activeTags = [];
    if (hasQuad) activeTags.push('四角贴面');
    else if (hasPersp) activeTags.push(`3D(${pitch}°/${yaw}°)`);
    if (splitMode === 'layers') activeTags.push('按前后景拆层');
    else if (splitMode === 'chunks') activeTags.push('按词块分块');
    if (box) box.classList.toggle('is-active', activeTags.length > 0);
    if (sum) {
      sum.textContent = activeTags.length
        ? `📐 3D 透视与拆轨 · 已开：${activeTags.join(' + ')}`
        : '📐 3D 透视与拆轨导出（仅对本句生效）';
    }

    const prevRow = $('inspSplitPreviewRow');
    if (prevRow) {
      const parts = (L && splitMode !== 'none' && window.KLRenderer && window.KLRenderer.getLineSplitPlan)
        ? window.KLRenderer.getLineSplitPlan(L, splitMode)
        : null;
      if (!parts || !parts.length) {
        if (splitMode !== 'none' && L) {
          prevRow.style.display = 'flex';
          prevRow.innerHTML = '<span>本句词块过少（仅 1 个视觉单元），导出时自动保持单素材。</span>';
        } else {
          prevRow.style.display = 'none';
          prevRow.innerHTML = '';
        }
        state.splitSoloKey = null;
      } else {
        if (state.splitSoloKey && !parts.some(pt => pt.key === state.splitSoloKey)) {
          state.splitSoloKey = null;
        }
        prevRow.style.display = 'flex';
        const chipsHtml = [
          `<button type="button" class="split-solo-chip ${!state.splitSoloKey ? 'active' : ''}" data-solo="">全部 (${parts.length}轨)</button>`,
          ...parts.map(pt =>
            `<button type="button" class="split-solo-chip ${state.splitSoloKey === pt.key ? 'active' : ''}" data-solo="${pt.key}" title="点击在画布单独预览「${pt.label}」内容：${escapeHtml(pt.previewText)}">${escapeHtml(pt.label)}：${escapeHtml(pt.previewText || '元素')}</button>`
          )
        ].join('');
        prevRow.innerHTML = `
          <div>导出时本句自动拆出 <strong>${parts.length}</strong> 条独立素材（其他句不受影响），点下方可独奏预览：</div>
          <div class="split-solo-chips">${chipsHtml}</div>
        `;
        prevRow.querySelectorAll('.split-solo-chip').forEach(btn => {
          btn.addEventListener('click', () => {
            const k = btn.dataset.solo || '';
            state.splitSoloKey = k || null;
            updatePerspectiveAndSplitInspectorUI(L, ov);
            drawNow();
          });
        });
      }
    }
    renderCornerPinOverlay();
  }

  function setCornerPinMode(enabled) {
    const L = state.plan && state.plan.lines.find(x => x.id === state.selectedLineId);
    const wantOn = !!enabled && !!L && !L.isBreak;
    state.cornerPinActive = wantOn;
    if (wantOn && L) {
      if (state.playing) togglePlay();
      // Jump playhead right onto the selected line so user sees it live while dragging corners!
      if (state.currentTime < L.t || state.currentTime > L.end) {
        seekTo(L.t + Math.min(0.45, L.dur * 0.4));
      }
      const ov = state.config.overrides[L.id] || {};
      const curP = ov.perspective || L.perspective || { pitch: 0, yaw: 0, depth: 55, quad: null };
      if (!Array.isArray(curP.quad) || curP.quad.length !== 4) {
        const W = state.plan.width, H = state.plan.height;
        const { dst } = window.KLRenderer.computePerspectiveQuadPx(L, W, H);
        const initQuad = dst.map(pt => ({
          x: Number((pt.x / W).toFixed(4)),
          y: Number((pt.y / H).toFixed(4))
        }));
        applyLineRenderPropsFast({ perspective: { ...curP, quad: initQuad } });
      }
    }
    renderCornerPinOverlay();
    if (L) updatePerspectiveAndSplitInspectorUI(L, state.config.overrides[L.id] || {});
  }

  function renderCornerPinOverlay() {
    const ovEl = $('cornerPinOverlay');
    const svg = $('cornerPinSvg');
    if (!ovEl || !svg) return;
    const L = state.plan && state.plan.lines.find(x => x.id === state.selectedLineId);
    if (!state.cornerPinActive || !L || L.isBreak || !state.plan) {
      ovEl.style.display = 'none';
      return;
    }
    const W = state.plan.width, H = state.plan.height;
    const { dst } = window.KLRenderer.computePerspectiveQuadPx(L, W, H);
    const normPts = dst.map(pt => ({ x: pt.x / W, y: pt.y / H }));
    ovEl.style.display = 'block';

    // Position the 4 corner handle buttons
    ovEl.querySelectorAll('.corner-pin-handle').forEach(btn => {
      const idx = Number(btn.dataset.pin);
      const pt = normPts[idx];
      if (!pt) return;
      btn.style.left = (pt.x * 100).toFixed(3) + '%';
      btn.style.top = (pt.y * 100).toFixed(3) + '%';
    });

    // Draw exact projective wireframe + 3x3 perspective vanishing grid inside SVG (0..1000 viewBox)
    const sPts = normPts.map(pt => ({ x: pt.x * 1000, y: pt.y * 1000 }));
    const proj = window.KLRenderer.makeUnitQuadProjector ? window.KLRenderer.makeUnitQuadProjector(sPts) : null;
    const polyStr = sPts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const gridLines = [];
    if (proj) {
      for (const f of [1 / 3, 2 / 3]) {
        const a = proj(f, 0), b = proj(f, 1);
        const c = proj(0, f), d = proj(1, f);
        gridLines.push(`<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="rgba(34,211,238,0.42)" stroke-width="1.5" stroke-dasharray="6 5"/>`);
        gridLines.push(`<line x1="${c.x.toFixed(1)}" y1="${c.y.toFixed(1)}" x2="${d.x.toFixed(1)}" y2="${d.y.toFixed(1)}" stroke="rgba(34,211,238,0.42)" stroke-width="1.5" stroke-dasharray="6 5"/>`);
      }
    }
    svg.innerHTML = `
      <polygon points="${polyStr}" fill="rgba(34,211,238,0.06)" stroke="#22d3ee" stroke-width="2.2"/>
      ${gridLines.join('')}
    `;
  }

  function initCornerPinDragHandlers() {
    const ovEl = $('cornerPinOverlay');
    if (!ovEl) return;
    ovEl.querySelectorAll('.corner-pin-handle').forEach(btn => {
      btn.addEventListener('pointerdown', ev => {
        if (!state.cornerPinActive || state.selectedLineId == null || !state.plan) return;
        ev.preventDefault();
        ev.stopPropagation();
        const pinIdx = Number(btn.dataset.pin);
        const rect = $('previewCanvas').getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        btn.classList.add('dragging');
        btn.setPointerCapture(ev.pointerId);

        const L = state.plan.lines.find(x => x.id === state.selectedLineId);
        if (!L) return;
        const W = state.plan.width, H = state.plan.height;
        const ov = state.config.overrides[L.id] || {};
        const baseP = ov.perspective || L.perspective || { pitch: 0, yaw: 0, depth: 55, quad: null };
        let quad = (Array.isArray(baseP.quad) && baseP.quad.length === 4)
          ? baseP.quad.map(p => ({ x: p.x, y: p.y }))
          : window.KLRenderer.computePerspectiveQuadPx(L, W, H).dst.map(pt => ({ x: pt.x / W, y: pt.y / H }));

        const onMove = me => {
          const nx = Math.max(-0.25, Math.min(1.25, (me.clientX - rect.left) / rect.width));
          const ny = Math.max(-0.25, Math.min(1.25, (me.clientY - rect.top) / rect.height));
          quad[pinIdx] = { x: Number(nx.toFixed(4)), y: Number(ny.toFixed(4)) };
          applyLineRenderPropsFast({
            perspective: {
              pitch: baseP.pitch || 0,
              yaw: baseP.yaw || 0,
              depth: baseP.depth != null ? baseP.depth : 55,
              quad: quad.map(p => ({ x: p.x, y: p.y }))
            }
          });
          renderCornerPinOverlay();
        };
        const onUp = () => {
          btn.classList.remove('dragging');
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          renderLinesList();
          updateInspector();
          recordSessionStep(`第 ${(state.selectedLineId ?? 0) + 1} 句四角贴面`);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      });
    });
  }

  function setLineOverride(patch, { fast = false } = {}) {
    if (state.selectedLineId == null) return;
    const prev = state.config.overrides[state.selectedLineId] || {};
    state.config.overrides[state.selectedLineId] = { ...prev, ...patch };
    state.dirtyLineIds.add(Number(state.selectedLineId));
    if ('text' in patch) rebuildFromLrc(true);
    else if (fast) {
      scheduleReplan({ rebuildList: false });
      updateLineSelectionUI();
    } else replanOnly();
  }

  // ---- Per-Word Direct Canvas Override Helpers (strictly visual/layout; NEVER alters LRC timeline!) ----
  function getWordOverrideForLine(lineId, wordIdx) {
    const ov = state.config.overrides && state.config.overrides[lineId];
    return (ov && ov.words && ov.words[wordIdx]) ? ov.words[wordIdx] : {};
  }

  function applyWordPatchInternal(lineId, wordIdx, patch) {
    const id = Number(lineId);
    const wi = Number(wordIdx);
    if (!Number.isFinite(id) || !Number.isFinite(wi)) return false;
    const prevLine = state.config.overrides[id] || {};
    const prevWords = prevLine.words ? { ...prevLine.words } : {};
    const cur = prevWords[wi] ? { ...prevWords[wi] } : {};
    for (const [k, v] of Object.entries(patch || {})) {
      if (v === null || v === undefined || v === '' || (k === 'fx' && v === 'auto') || (k === 'entryStyle' && v === 'inherit') || (k === 'bgPill' && v === 'none') || (k === 'fontWeight' && v === 'auto')) {
        delete cur[k];
      } else {
        cur[k] = v;
      }
    }
    if (Object.keys(cur).length === 0) delete prevWords[wi];
    else prevWords[wi] = cur;
    const nextLine = { ...prevLine };
    if (Object.keys(prevWords).length === 0) delete nextLine.words;
    else nextLine.words = prevWords;
    state.config.overrides[id] = nextLine;
    state.dirtyLineIds.add(id);
    return true;
  }

  function setWordOverrideForLine(lineId, wordIdx, patch, { liveDrag = false, label = null } = {}) {
    if (!applyWordPatchInternal(lineId, wordIdx, patch)) return;
    if (liveDrag) {
      scheduleReplan({ rebuildList: false });
    } else {
      replanOnly();
      if (label) {
        recordSessionStep(label);
        updateUndoBtn();
      }
      saveActiveWorkspaceSnapshot();
    }
  }

  function batchSetWordOverridesForLines(entries, label = null, { liveDrag = false } = {}) {
    if (!Array.isArray(entries) || !entries.length) return;
    for (const e of entries) applyWordPatchInternal(e.lineId, e.wordIdx, e.patch);
    if (liveDrag) {
      scheduleReplan({ rebuildList: false });
    } else {
      replanOnly();
      if (label) {
        recordSessionStep(label);
        updateUndoBtn();
      }
      saveActiveWorkspaceSnapshot();
    }
  }

  function resetWordOverridesForTargets(targets) {
    if (!Array.isArray(targets) || !targets.length) return;
    for (const t of targets) {
      const id = Number(t.lineId);
      const wi = Number(t.wordIdx);
      const ov = state.config.overrides && state.config.overrides[id];
      if (ov && ov.words && (wi in ov.words)) {
        const nw = { ...ov.words };
        delete nw[wi];
        const nextLine = { ...ov };
        if (Object.keys(nw).length) nextLine.words = nw;
        else delete nextLine.words;
        state.config.overrides[id] = nextLine;
        state.dirtyLineIds.add(id);
      }
    }
    replanOnly();
    recordSessionStep('重置单词样式与位置');
    updateUndoBtn();
    saveActiveWorkspaceSnapshot();
    toast('↺ 已重置所选单词的全部样式与位置（时间轴不变）');
  }

  function resetAllWordsOnLine(lineId) {
    const id = Number(lineId);
    const ov = state.config.overrides && state.config.overrides[id];
    const hasAny = !!(ov && ((ov.words && Object.keys(ov.words).length) || (ov.decoOverrides && Object.keys(ov.decoOverrides).length) || (ov.extraDecos && ov.extraDecos.length)));
    if (!hasAny) {
      toast('本句当前没有单独修改过的词或排版元素');
      return;
    }
    const nextLine = { ...ov };
    delete nextLine.words;
    delete nextLine.decoOverrides;
    delete nextLine.extraDecos;
    state.config.overrides[id] = nextLine;
    state.dirtyLineIds.add(id);
    replanOnly();
    updateInspector();
    recordSessionStep(`重置第 ${id + 1} 句全部词与元素微调`);
    updateUndoBtn();
    saveActiveWorkspaceSnapshot();
    toast(`↺ 已重置第 #${id + 1} 句全部词与排版元素的画布微调`);
  }

  // ---- Per-Element Layout Deco Override Helpers (Vertical Lines, 35MM Labels, Brackets, Cards, Custom Elements) ----
  function getDecoOverrideForLine(lineId, decoIdx) {
    const ov = state.config.overrides && state.config.overrides[lineId];
    return (ov && ov.decoOverrides && (ov.decoOverrides[decoIdx] || ov.decoOverrides[String(decoIdx)])) || {};
  }

  function applyDecoPatchInternal(lineId, decoIdx, patch) {
    const id = Number(lineId);
    const di = Number(decoIdx);
    if (!Number.isFinite(id) || !Number.isFinite(di) || di < 0) return false;
    const prevLine = state.config.overrides[id] || {};
    const prevDecos = prevLine.decoOverrides ? { ...prevLine.decoOverrides } : {};
    const cur = prevDecos[di] ? { ...prevDecos[di] } : {};
    for (const [k, v] of Object.entries(patch || {})) {
      if (v === null || v === undefined || (k !== 'text' && v === '')) {
        delete cur[k];
      } else {
        cur[k] = v;
      }
    }
    if (Object.keys(cur).length === 0) delete prevDecos[di];
    else prevDecos[di] = cur;
    const nextLine = { ...prevLine };
    if (Object.keys(prevDecos).length === 0) delete nextLine.decoOverrides;
    else nextLine.decoOverrides = prevDecos;
    state.config.overrides[id] = nextLine;
    state.dirtyLineIds.add(id);
    return true;
  }

  function setDecoOverrideForLine(lineId, decoIdx, patch, { liveDrag = false, label = null } = {}) {
    if (!applyDecoPatchInternal(lineId, decoIdx, patch)) return;
    if (liveDrag) {
      scheduleReplan({ rebuildList: false });
    } else {
      replanOnly({ rebuildList: false });
      updateInspector();
      if (label) {
        recordSessionStep(label);
        updateUndoBtn();
      }
      saveActiveWorkspaceSnapshot();
    }
  }

  function batchSetMixedOverridesForLines({ words = [], decos = [], removeCustomDecos = [] } = {}, label = null, { liveDrag = false } = {}) {
    let changed = false;
    if (Array.isArray(words)) {
      for (const e of words) {
        if (applyWordPatchInternal(e.lineId, e.wordIdx, e.patch)) changed = true;
      }
    }
    if (Array.isArray(decos)) {
      for (const e of decos) {
        if (applyDecoPatchInternal(e.lineId, e.decoIdx, e.patch)) changed = true;
      }
    }
    if (Array.isArray(removeCustomDecos) && removeCustomDecos.length) {
      for (const r of removeCustomDecos) {
        const id = Number(r.lineId);
        const prev = state.config.overrides && state.config.overrides[id];
        if (!prev || !Array.isArray(prev.extraDecos)) continue;
        const nextList = prev.extraDecos.filter(d => d.customId !== r.customId);
        if (nextList.length !== prev.extraDecos.length) {
          const nextLine = { ...prev };
          if (nextList.length) nextLine.extraDecos = nextList;
          else delete nextLine.extraDecos;
          state.config.overrides[id] = nextLine;
          state.dirtyLineIds.add(id);
          changed = true;
        }
      }
    }
    if (!changed) return;
    if (liveDrag) {
      scheduleReplan({ rebuildList: false });
    } else {
      replanOnly({ rebuildList: false });
      updateInspector();
      if (label) {
        recordSessionStep(label);
        updateUndoBtn();
      }
      saveActiveWorkspaceSnapshot();
    }
  }

  function resetMixedOverridesForTargets({ words = [], decos = [] } = {}) {
    let changed = false;
    for (const t of (words || [])) {
      const id = Number(t.lineId);
      const wi = Number(t.wordIdx);
      const ov = state.config.overrides && state.config.overrides[id];
      if (ov && ov.words && (wi in ov.words)) {
        const nw = { ...ov.words };
        delete nw[wi];
        const nextLine = { ...ov };
        if (Object.keys(nw).length) nextLine.words = nw;
        else delete nextLine.words;
        state.config.overrides[id] = nextLine;
        state.dirtyLineIds.add(id);
        changed = true;
      }
    }
    for (const t of (decos || [])) {
      const id = Number(t.lineId);
      const di = Number(t.decoIdx);
      const ov = state.config.overrides && state.config.overrides[id];
      if (ov && ov.decoOverrides && (di in ov.decoOverrides || String(di) in ov.decoOverrides)) {
        const nd = { ...ov.decoOverrides };
        delete nd[di];
        delete nd[String(di)];
        const nextLine = { ...ov };
        if (Object.keys(nd).length) nextLine.decoOverrides = nd;
        else delete nextLine.decoOverrides;
        state.config.overrides[id] = nextLine;
        state.dirtyLineIds.add(id);
        changed = true;
      }
    }
    if (!changed) return;
    replanOnly({ rebuildList: false });
    updateInspector();
    recordSessionStep('重置所选词与排版元素');
    updateUndoBtn();
    saveActiveWorkspaceSnapshot();
    toast('↺ 已重置所选词与排版元素的全部样式与位置（时间轴不变）');
  }

  function resetDecoOverrideForLine(lineId, decoIdx) {
    const id = Number(lineId);
    const di = Number(decoIdx);
    const ov = state.config.overrides && state.config.overrides[id];
    if (ov && ov.decoOverrides && (di in ov.decoOverrides || String(di) in ov.decoOverrides)) {
      const nd = { ...ov.decoOverrides };
      delete nd[di];
      delete nd[String(di)];
      const nextLine = { ...ov };
      if (Object.keys(nd).length) nextLine.decoOverrides = nd;
      else delete nextLine.decoOverrides;
      state.config.overrides[id] = nextLine;
      state.dirtyLineIds.add(id);
      replanOnly({ rebuildList: false });
      updateInspector();
      recordSessionStep('重置排版元素');
      updateUndoBtn();
      saveActiveWorkspaceSnapshot();
      toast('↺ 已还原该排版元素默认位置与样式');
    }
  }

  function getHiddenElementsCountForLine(lineId) {
    const ov = state.config.overrides && state.config.overrides[lineId];
    if (!ov) return 0;
    let cnt = 0;
    if (ov.decoOverrides) {
      for (const v of Object.values(ov.decoOverrides)) if (v && v.hidden) cnt++;
    }
    if (ov.words) {
      for (const v of Object.values(ov.words)) if (v && v.hidden) cnt++;
    }
    return cnt;
  }

  function restoreHiddenDecosForLine(lineId) {
    const id = Number(lineId);
    const ov = state.config.overrides && state.config.overrides[id];
    if (!ov) return;
    const nextLine = { ...ov };
    let restored = 0;
    if (ov.decoOverrides) {
      const nd = {};
      for (const [k, v] of Object.entries(ov.decoOverrides)) {
        if (!v) continue;
        if (v.hidden) {
          restored++;
          const copy = { ...v };
          delete copy.hidden;
          if (Object.keys(copy).length) nd[k] = copy;
        } else {
          nd[k] = v;
        }
      }
      if (Object.keys(nd).length) nextLine.decoOverrides = nd;
      else delete nextLine.decoOverrides;
    }
    if (ov.words) {
      const nw = {};
      for (const [k, v] of Object.entries(ov.words)) {
        if (!v) continue;
        if (v.hidden) {
          restored++;
          const copy = { ...v };
          delete copy.hidden;
          if (Object.keys(copy).length) nw[k] = copy;
        } else {
          nw[k] = v;
        }
      }
      if (Object.keys(nw).length) nextLine.words = nw;
      else delete nextLine.words;
    }
    if (!restored && (ov.decoOverrides || ov.extraDecos)) {
      delete nextLine.decoOverrides;
      delete nextLine.extraDecos;
      state.config.overrides[id] = nextLine;
      state.dirtyLineIds.add(id);
      replanOnly({ rebuildList: false });
      updateInspector();
      recordSessionStep(`重置第 ${id + 1} 句装饰元素微调`);
      updateUndoBtn();
      saveActiveWorkspaceSnapshot();
      toast('↺ 已重置本句全部装饰元素微调');
      return;
    }
    state.config.overrides[id] = nextLine;
    state.dirtyLineIds.add(id);
    replanOnly({ rebuildList: false });
    updateInspector();
    recordSessionStep(`恢复第 ${id + 1} 句隐藏元素`);
    updateUndoBtn();
    saveActiveWorkspaceSnapshot();
    toast(`↺ 已恢复本句 ${restored} 个隐藏元素`);
  }

  function isLineMetaLabelsVisible(lineId) {
    const ov = state.config.overrides && state.config.overrides[lineId];
    if (ov && typeof ov.showMetaLabels === 'boolean') return ov.showMetaLabels;
    return !!state.config.showMetaLabels;
  }

  function toggleLineMetaLabels(lineId) {
    const id = Number(lineId);
    const next = !isLineMetaLabelsVisible(id);
    const prev = state.config.overrides[id] || {};
    state.config.overrides[id] = { ...prev, showMetaLabels: next };
    state.dirtyLineIds.add(id);
    replanOnly({ rebuildList: false });
    updateInspector();
    recordSessionStep(next ? `显示第 ${id + 1} 句场景/时间码角标` : `隐藏第 ${id + 1} 句场景/时间码角标`);
    updateUndoBtn();
    saveActiveWorkspaceSnapshot();
    toast(next ? '🏷️ 已显示本句场景/时间码角标（可在画布直接拖拽或双击改字）' : '已隐藏本句场景/时间码角标');
  }

  function addCustomDecoForLine(lineId, kind, xFrac = 0.5, yFrac = 0.5) {
    const id = Number(lineId);
    const prev = state.config.overrides[id] || {};
    const list = Array.isArray(prev.extraDecos) ? prev.extraDecos.slice() : [];
    const cid = 'cd_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
    const W = (state.plan && state.plan.width) || 1920;
    const H = (state.plan && state.plan.height) || 1080;
    let item = null;
    if (kind === 'vline') {
      item = { customId: cid, type: 'line', axis: 'y', xFrac, yFrac: Math.max(0.05, yFrac - 0.08), w: Math.max(3, Math.round(W * 0.002)), h: Math.round(H * 0.16), dur: 0.36, colorKind: 'accent' };
    } else if (kind === 'hline') {
      item = { customId: cid, type: 'line', axis: 'x', xFrac: Math.max(0.05, xFrac - 0.10), yFrac, w: Math.round(W * 0.20), h: Math.max(3, Math.round(H * 0.003)), dur: 0.36, colorKind: 'accent' };
    } else {
      item = { customId: cid, type: 'label', text: '35MM · SCENE 01', xFrac: Math.max(0.05, xFrac - 0.05), yFrac, fs: Math.max(14, Math.round(Math.min(W, H) * 0.018)), colorKind: 'soft' };
    }
    list.push(item);
    state.config.overrides[id] = { ...prev, extraDecos: list };
    state.dirtyLineIds.add(id);
    replanOnly({ rebuildList: false });
    updateInspector();
    recordSessionStep(kind === 'vline' ? '添加竖线装饰' : kind === 'hline' ? '添加横线装饰' : '添加自定义角标文字');
    updateUndoBtn();
    saveActiveWorkspaceSnapshot();
    // Auto-select the newly added element after one frame so user can drag/edit immediately!
    const targetL = state.plan && state.plan.lines.find(l => l.id === id);
    const newDeco = targetL && targetL.decos && targetL.decos.find(d => d.customId === cid);
    if (newDeco && window.KLCanvasEditor && window.KLCanvasEditor.selectDeco) {
      setTimeout(() => {
        window.KLCanvasEditor.selectDeco(id, newDeco.decoIdx, { showQuick: true });
        if (kind === 'label' && window.KLCanvasEditor.openDecoPopover) {
          window.KLCanvasEditor.openDecoPopover(id, newDeco.decoIdx, null, { focusText: true });
        }
      }, 40);
    }
    toast(kind === 'label' ? '🏷 已添加自定义角标，直接输入文字或拖拽位置！' : '✨ 已添加线条，可直接在画布拖拽/拉长/调粗细/换色！');
  }

  function removeCustomDecoForLine(lineId, customId) {
    const id = Number(lineId);
    const prev = state.config.overrides[id];
    if (!prev || !Array.isArray(prev.extraDecos)) return;
    const nextList = prev.extraDecos.filter(d => d.customId !== customId);
    const nextLine = { ...prev };
    if (nextList.length) nextLine.extraDecos = nextList;
    else delete nextLine.extraDecos;
    state.config.overrides[id] = nextLine;
    state.dirtyLineIds.add(id);
    replanOnly({ rebuildList: false });
    updateInspector();
    recordSessionStep('删除自定义排版元素');
    updateUndoBtn();
    saveActiveWorkspaceSnapshot();
    toast('🗑 已删除自定义排版元素');
  }

  // Zero-replan live draw fast path for purely visual render properties (rotation, glow, stroke, shadow, opacity)!
  function applyLineRenderPropsFast(patch) {
    if (state.selectedLineId == null) return;
    const id = Number(state.selectedLineId);
    const prev = state.config.overrides[id] || {};
    state.config.overrides[id] = { ...prev, ...patch };
    state.dirtyLineIds.add(id);
    if (state.plan && state.plan.lines) {
      const L = state.plan.lines.find(x => x.id === id);
      if (L) Object.assign(L, patch);
    }
    drawNow();
  }

  // ---- Lyric Line CRUD (Add / Delete / Edit Time & Text) with Stable _uid Override Remapping ----
  function findRawLineIndexForPlanLine(L) {
    if (!L || !state.rawLines || !state.rawLines.length) return -1;
    if (L._uid) {
      const exact = state.rawLines.findIndex(r => r._uid === L._uid);
      if (exact >= 0) return exact;
      if (String(L._uid).endsWith('__2')) {
        const baseUid = String(L._uid).slice(0, -3);
        const baseIdx = state.rawLines.findIndex(r => r._uid === baseUid);
        if (baseIdx >= 0) return baseIdx;
      }
    }
    const offsetSec = getTotalOffsetSec();
    let bestIdx = -1, bestDiff = Infinity;
    for (let i = 0; i < state.rawLines.length; i++) {
      const r = state.rawLines[i];
      const diff = Math.abs((r.t + offsetSec) - L.t) + (r.text === L.text ? 0 : 0.25);
      if (diff < bestDiff) { bestDiff = diff; bestIdx = i; }
    }
    return bestIdx;
  }

  function mutateRawLines(mutatorFn, { historyLabel = '修改歌词', targetUid = null, seekToTarget = false, markAllDirty = false } = {}) {
    ensureRawLineUids();
    const ovByUid = new Map();
    const dirtyUids = new Set();
    const checkedUids = new Set();
    let prevSelectedUid = null;
    for (const L of (state.lines || [])) {
      if (!L._uid) continue;
      const ov = state.config.overrides[L.id];
      if (ov) ovByUid.set(L._uid, ov);
      if (state.dirtyLineIds.has(L.id)) dirtyUids.add(L._uid);
      if (state.checkedLineIds.has(L.id)) checkedUids.add(L._uid);
      if (L.id === state.selectedLineId) prevSelectedUid = L._uid;
    }

    const res = mutatorFn(state.rawLines) || {};
    ensureRawLineUids();
    state.rawLines.sort((a, b) => (a.t || 0) - (b.t || 0));
    syncRawLrcTextFromRawLines();

    const offsetSec = getTotalOffsetSec();
    const effBpmMut = (state.audio && !state.audio.synthetic && state.audio.bpm)
      ? state.audio.bpm
      : (Number(state.config.targetBpm) || 0);
    const baseLines = state.rawLines.length
      ? window.KLParser.prepLines(state.rawLines, {
          dropTrans: state.config.dropTrans,
          insertBreaks: state.config.insertBreaks,
          suppressedBreaks: state.config.suppressedBreaks,
          offsetSec,
          audio: state.audio,
          bpm: effBpmMut
        })
      : [];

    const nextOverrides = {};
    const nextDirty = new Set();
    const nextChecked = new Set();
    const wantUid = res.selectUid !== undefined ? res.selectUid : (targetUid || prevSelectedUid);
    let nextSelectedId = null;

    for (const L of baseLines) {
      if (!L._uid) continue;
      if (ovByUid.has(L._uid)) {
        const ov = ovByUid.get(L._uid);
        if (res.clearTextOvForUid && res.clearTextOvForUid === L._uid && ov.text != null) {
          const copy = { ...ov };
          delete copy.text;
          if (Object.keys(copy).length) nextOverrides[L.id] = copy;
        } else {
          nextOverrides[L.id] = ov;
        }
      }
      if (dirtyUids.has(L._uid) || (res.dirtyUid && res.dirtyUid === L._uid)) nextDirty.add(L.id);
      if (checkedUids.has(L._uid)) nextChecked.add(L.id);
      if (wantUid && L._uid === wantUid) nextSelectedId = L.id;
    }

    state.config.overrides = nextOverrides;
    state.dirtyLineIds = nextDirty;
    state.checkedLineIds = nextChecked;
    state.selectedLineId = nextSelectedId;
    state.lines = baseLines;
    replanOnly();
    if (markAllDirty) markAllLinesDirty();

    const targetLine = nextSelectedId != null && state.plan
      ? state.plan.lines.find(x => x.id === nextSelectedId)
      : null;
    if (seekToTarget && targetLine) {
      seekTo(targetLine.t + Math.min(0.45, targetLine.dur * 0.35));
    }
    highlightSelectedListItem();
    updateInspector();
    updateLineSelectionUI();
    pushLiveStudioState();
    if (historyLabel) recordSessionStep(historyLabel);
    return targetLine;
  }

  function addLyricLine({ afterLineId = null, atCurrentTime = false } = {}) {
    ensureRawLineUids();
    const offsetSec = getTotalOffsetSec();
    const planLines = (state.plan && state.plan.lines) || [];
    let displayT = Math.max(0, Number((state.currentTime || 0.5).toFixed(2)));

    if (!atCurrentTime) {
      const refId = afterLineId != null ? afterLineId : state.selectedLineId;
      const curIdx = refId != null ? planLines.findIndex(x => x.id === refId) : -1;
      if (curIdx >= 0) {
        const cur = planLines[curIdx];
        const farFromPlayhead = afterLineId == null && Math.abs((state.currentTime || 0) - cur.t) > Math.max(2.0, cur.dur + 1.2);
        if (farFromPlayhead && !cur.isBreak) {
          displayT = Math.max(0, Number((state.currentTime || 0).toFixed(2)));
        } else if (cur.isBreak) {
          displayT = Number(Math.max(cur.t, state.currentTime || cur.t).toFixed(2));
        } else {
          const nextReal = planLines.slice(curIdx + 1).find(x => !x.isBreak);
          if (nextReal && nextReal.t > cur.t + 0.5) {
            const gap = nextReal.t - cur.t;
            displayT = Number((cur.t + Math.min(2.6, Math.max(0.4, gap * 0.5))).toFixed(2));
          } else if (nextReal) {
            displayT = Number((cur.t + 0.4).toFixed(2));
          } else {
            displayT = Number((Math.max(cur.end || (cur.t + 3.0), cur.t + 2.5)).toFixed(2));
          }
        }
      } else if (planLines.length && state.currentTime < 0.05) {
        const last = planLines[planLines.length - 1];
        displayT = Number((last.end || (last.t + 3.0)).toFixed(2));
      }
    }

    const newUid = 'rl_' + (_rawLineUidSeq++);
    const rawT = Math.max(0, Math.round((displayT - offsetSec) * 100) / 100);
    const added = mutateRawLines(rawLines => {
      rawLines.push({
        _uid: newUid,
        t: rawT,
        endHint: null,
        text: '新歌词内容',
        wt: null,
        explicitWords: null,
        manual: true
      });
      return { selectUid: newUid, dirtyUid: newUid };
    }, { historyLabel: `添加歌词 ${window.KLParser.formatTime(displayT)}`, seekToTarget: true });

    if (added) {
      const rowEl = $('linesList') && $('linesList').querySelector(`.line-item[data-id="${added.id}"]`);
      if (rowEl && rowEl.scrollIntoView) rowEl.scrollIntoView({ block: 'nearest' });
      const txtEl = $('inspText');
      if (txtEl) {
        txtEl.focus();
        txtEl.select();
      }
      toast(`＋ 已在第 #${added.id + 1} 句（${window.KLParser.formatTime(added.t)}）插入新歌词，可直接输入文本！`);
    }
  }

  function deleteLyricLine(lineId) {
    if (!state.plan) return;
    const L = state.plan.lines.find(x => x.id === lineId);
    if (!L) return;
    if (L.isBreak) {
      const offsetSec = getTotalOffsetSec();
      const planLines = state.plan.lines || [];
      const curIdx = planLines.findIndex(x => x.id === lineId);
      const nextReal = planLines.slice(curIdx + 1).find(x => !x.isBreak) || planLines.slice(0, curIdx).reverse().find(x => !x.isBreak) || null;
      const nextSelectUid = nextReal ? nextReal._uid : null;
      const rawIdx = L._uid ? state.rawLines.findIndex(r => r._uid === L._uid) : -1;
      const breakTimeStr = window.KLParser.formatTime(L.t);

      mutateRawLines(rawLines => {
        if (!Array.isArray(state.config.suppressedBreaks)) state.config.suppressedBreaks = [];
        if (rawIdx >= 0 && rawLines[rawIdx] && !String(rawLines[rawIdx].text || '').trim()) {
          // Explicit empty LRC timestamp line (e.g. trailing [01:24.07] or mid-song empty marker)
          const rawBreak = rawLines[rawIdx];
          const prevRaw = rawIdx > 0 ? rawLines[rawIdx - 1] : null;
          if (prevRaw && String(prevRaw.text || '').trim()) {
            if (prevRaw.endHint == null && rawBreak.t > prevRaw.t + 0.35) {
              prevRaw.endHint = Math.round(rawBreak.t * 100) / 100;
            }
            const supKey = 't:' + Math.round(Math.max(0, prevRaw.t || 0) * 100);
            if (!state.config.suppressedBreaks.includes(supKey)) {
              state.config.suppressedBreaks.push(supKey);
            }
          }
          rawLines.splice(rawIdx, 1);
        } else {
          // Auto-generated long-gap interlude break: suppress this specific break key & preserve clean exit time for preceding lyric
          const supKey = L._breakKey || ('t:' + Math.round(Math.max(0, L.t - offsetSec) * 100));
          if (!state.config.suppressedBreaks.includes(supKey)) {
            state.config.suppressedBreaks.push(supKey);
          }
          let prevRaw = L._afterUid ? (rawLines.find(r => r._uid === L._afterUid) || null) : null;
          if (!prevRaw && curIdx > 0) {
            const prevPlan = planLines.slice(0, curIdx).reverse().find(x => !x.isBreak);
            if (prevPlan && prevPlan._uid) prevRaw = rawLines.find(r => r._uid === prevPlan._uid) || null;
          }
          if (prevRaw && prevRaw.endHint == null) {
            const rawBreakT = Math.max(prevRaw.t + 0.35, Math.round((L.t - offsetSec) * 100) / 100);
            prevRaw.endHint = rawBreakT;
          }
        }
        return { selectUid: nextSelectUid };
      }, { historyLabel: `删除间奏停顿 ${breakTimeStr}` });

      toast(`🗑 已删除 ${breakTimeStr} 间奏停顿（保留空拍不显示歌名，可按 Ctrl+Z 撤销）`);
      return;
    }
    const rawIdx = findRawLineIndexForPlanLine(L);
    if (rawIdx < 0) return;

    const realLines = state.plan.lines.filter(x => !x.isBreak);
    const pos = realLines.findIndex(x => x.id === lineId);
    const fallbackLine = realLines[pos + 1] || realLines[pos - 1] || null;
    const nextSelectUid = fallbackLine ? fallbackLine._uid : null;
    const previewTxt = (L.text || '').slice(0, 12);

    mutateRawLines(rawLines => {
      rawLines.splice(rawIdx, 1);
      return { selectUid: nextSelectUid };
    }, { historyLabel: `删除第 ${lineId + 1} 句歌词` });

    toast(`🗑 已删除第 ${lineId + 1} 句「${previewTxt}」（可按 Ctrl+Z 撤销）`);
  }

  function updateSelectedLineTiming({ startDisplaySec = null, endDisplaySec = null, clearEnd = false, historyLabel = '调整歌词时间' } = {}) {
    if (state.selectedLineId == null || !state.plan) return;
    const L = state.plan.lines.find(x => x.id === state.selectedLineId);
    if (!L || L.isBreak) return;
    const rawIdx = findRawLineIndexForPlanLine(L);
    if (rawIdx < 0) return;

    const offsetSec = getTotalOffsetSec();
    let clampedNotice = '';
    const updated = mutateRawLines(rawLines => {
      const rl = rawLines[rawIdx];
      if (!rl) return {};
      if (startDisplaySec != null && Number.isFinite(startDisplaySec)) {
        const newRawT = Math.max(0, Math.round((startDisplaySec - offsetSec) * 100) / 100);
        const dt = newRawT - (rl.t || 0);
        rl.t = newRawT;
        rl.manual = true;
        if (Array.isArray(rl.wt) && rl.wt.length) {
          rl.wt = rl.wt.map(w => Math.max(0, Math.round((w + dt) * 100) / 100));
        }
        if (rl.endHint != null && rl.endHint <= rl.t + 0.35) {
          rl.endHint = Math.round((rl.t + Math.max(0.35, L.dur || 2.0)) * 100) / 100;
        }
      }
      if (clearEnd) {
        rl.endHint = null;
      } else if (endDisplaySec != null && Number.isFinite(endDisplaySec)) {
        let newRawEnd = Math.round((endDisplaySec - offsetSec) * 100) / 100;
        if (newRawEnd < rl.t + 0.35) {
          newRawEnd = Math.round((rl.t + 0.35) * 100) / 100;
          clampedNotice = '结束时间不能早于开始时间，已自动保持至少 0.35s';
        }
        if (Array.isArray(rl.wt) && rl.wt.length > 1) {
          const oldSpan = Math.max(0.35, (L.end - offsetSec) - rl.t);
          const newSpan = Math.max(0.35, newRawEnd - rl.t);
          const ratio = newSpan / oldSpan;
          rl.wt = rl.wt.map(w => Math.max(rl.t, Math.round((rl.t + (w - rl.t) * ratio) * 100) / 100));
        }
        rl.endHint = newRawEnd;
        rl.manual = true;
      }
      return { selectUid: rl._uid, dirtyUid: rl._uid };
    }, { historyLabel, seekToTarget: true });

    if (clampedNotice) toast(clampedNotice);
    else if (updated) {
      const rowEl = $('linesList') && $('linesList').querySelector(`.line-item[data-id="${updated.id}"]`);
      if (rowEl && rowEl.scrollIntoView) rowEl.scrollIntoView({ block: 'nearest' });
    }
  }

  function updateSelectedLineText(newText, { silentHistory = false } = {}) {
    if (state.selectedLineId == null || !state.plan) return;
    const L = state.plan.lines.find(x => x.id === state.selectedLineId);
    if (!L || L.isBreak) return;
    const trimmed = String(newText || '').replace(/\r\n/g, '\n').trim();
    if (!trimmed) {
      if (!silentHistory) {
        toast('歌词文本不能为空；如要移除此句请点「🗑 删句」');
        updateInspector();
      }
      return;
    }
    const rawIdx = findRawLineIndexForPlanLine(L);
    if (rawIdx < 0) {
      setLineOverride({ text: trimmed });
      if (!silentHistory) recordSessionStep(`第 ${L.id + 1} 句 · 改文案`);
      return;
    }
    mutateRawLines(rawLines => {
      const rl = rawLines[rawIdx];
      if (!rl) return {};
      rl.text = trimmed;
      rl.wt = null;
      rl.explicitWords = null;
      rl.manual = true;
      return { selectUid: rl._uid, dirtyUid: rl._uid, clearTextOvForUid: rl._uid };
    }, { historyLabel: silentHistory ? '' : `第 ${L.id + 1} 句 · 改文案` });
    // Prune any out-of-range per-word overrides after lyric text word count changed
    if (state.plan && state.selectedLineId != null) {
      const updatedL = state.plan.lines.find(x => x.id === state.selectedLineId);
      const ov = state.config.overrides[state.selectedLineId];
      if (updatedL && ov && ov.words) {
        const maxW = (updatedL.words && updatedL.words.length) || 0;
        let pruned = false;
        for (const k of Object.keys(ov.words)) {
          if (Number(k) >= maxW) { delete ov.words[k]; pruned = true; }
        }
        if (pruned) {
          if (!Object.keys(ov.words).length) delete ov.words;
          replanOnly();
        }
      }
    }
  }

  function exportCurrentLrcFile() {
    if (!state.rawLines || !state.rawLines.length) {
      toast('当前没有可导出的歌词');
      return;
    }
    syncRawLrcTextFromRawLines();
    const baseName = ((state.lrcMeta && state.lrcMeta.title) || (state.lrcFileName || 'lyrics').replace(/\.[^.]+$/, '')).replace(/[\\/:*?"<>|]/g, '_') || 'lyrics';
    const blob = new Blob([state.rawLrcText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${baseName}_edited.lrc`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(`💾 已导出修改后的歌词：${baseName}_edited.lrc`);
  }

  // ---- Load LRC / Demo ----
  function loadLrcContent(text, fileName, { silentHistory = false, source = '' } = {}) {
    const parsed = window.KLParser.parseLRC(text);
    if (!parsed.rawLines.length) {
      toast('未在该文件中找到有效的时间轴歌词（请检查 [00:00.00] 格式）');
      return;
    }
    const cleanName = fileName || '已导入歌词.lrc';
    const isBuiltInDemo = /demo_lyrics\.lrc|内置示例/i.test(String(cleanName));
    const isAutoMatch = /\(自动匹配\.lrc\)|\(人声自动打轴\.lrc\)/i.test(String(cleanName));
    state.lrcSource = source || (isBuiltInDemo ? 'demo' : (isAutoMatch ? 'auto' : 'user'));
    state.rawLrcText = text;
    state.lrcFileName = cleanName;
    state.lrcMeta = parsed.meta;
    state.rawLines = parsed.rawLines;
    ensureRawLineUids();
    state.selectedLineId = null;
    state.dirtyLineIds.clear();
    state.checkedLineIds.clear();
    state.lastCheckedLineIdx = -1;
    state.live.pushedLineClipMap = {};
    $('lrcFilePill').style.display = 'flex';
    $('lrcFileName').textContent = state.lrcSource === 'user'
      ? `🔒 ${cleanName}`
      : (state.lrcSource === 'auto' ? `🌐 ${cleanName}` : cleanName);
    $('lrcFileName').title = state.lrcSource === 'user'
      ? '已锁定为你提供的本地歌词文件（载入音频不会覆盖你的时间轴）'
      : (state.lrcSource === 'auto' ? '手动选用的在线曲库歌词（拖入本地 .lrc 可立即替换）' : '内置示例歌词（请拖入你自己的 .lrc / .srt 文件）');

    const baseName = (parsed.meta.title || cleanName.replace(/\.[^.]+$/, '')).replace(/[\\/:*?"<>|]/g, '_');
    $('inpDraftName').value = `动态歌词_${baseName}`;
    if ($('inpAssetSubdir')) $('inpAssetSubdir').value = `${baseName}_素材包`;

    rebuildFromLrc(false);
    if (state.plan.lines.length) {
      const L0 = state.plan.lines[0];
      seekTo(Math.max(0, L0.t + Math.min(L0.dur * 0.72, 2.2)));
    } else {
      seekTo(0);
    }
    if (!silentHistory) {
      state.history.steps = [];
      state.history.cursor = -1;
      const tLabel = parsed.meta.title || cleanName.replace(/\.[^.]+$/, '');
      recordSessionStep(`载入歌词：${tLabel}`);
      if (!isBuiltInDemo) {
        recordPersistentHistory({ kind: 'load', label: `载入歌曲《${tLabel}》` });
      }
    }
    toast(`已载入 ${state.lines.filter(l => l.text).length} 句歌词，自动编排完成！`);
  }

  async function loadDemoLrc() {
    try {
      const r = await fetch('/sample/demo_lyrics.lrc');
      if (r.ok) {
        const txt = await r.text();
        loadLrcContent(txt, 'demo_lyrics.lrc (内置双语示例)');
        return;
      }
    } catch (e) {}
    // Inline fallback if opened as static file without server
    const fallback = `[ti:霓虹心跳 Neon Heartbeat]\n[ar:Kinetic Studio Demo]\n[00:00.50]<00:00.50>深夜的 <00:01.05>霓虹灯 <00:01.70>在雨里 <00:02.35>轻轻闪烁\n[00:03.60]<00:03.60>每一声 <00:04.20>心跳 <00:04.80>都像在 <00:05.35>呼唤你的名字\n[00:06.80]<00:06.80>Tonight <00:07.25>we <00:07.55>light <00:07.95>the <00:08.20>city <00:08.65>up\n[00:09.60]<00:09.60>Every <00:10.05>heartbeat <00:10.70>never <00:11.20>stops\n[00:12.60]<00:12.60>把所有 <00:13.20>遗憾 <00:13.75>全部 <00:14.25>甩在身后\n[00:15.40]<00:15.40>Tonight <00:15.85>we <00:16.15>light <00:16.55>the <00:16.80>city <00:17.25>up\n[00:18.20]<00:18.20>Every <00:18.65>heartbeat <00:19.30>never <00:19.80>stops`;
    loadLrcContent(fallback, '内置示例.lrc');
  }

  // ---- Load Local Audio & Video (Native Bridge Path Picker, Drag-Drop OR Browser File Input) ----
  async function saveDroppedUpload(fileOrBuf, fileName) {
    if (!state.bridgeOnline) return '';
    try {
      const sz = fileOrBuf && (typeof fileOrBuf.size === 'number' ? fileOrBuf.size : (typeof fileOrBuf.byteLength === 'number' ? fileOrBuf.byteLength : 0));
      if (sz > 0) {
        const chk = await fetch(`/api/check-upload?file=${encodeURIComponent(fileName)}&size=${sz}`, { cache: 'no-store' });
        const cd = await chk.json();
        if (cd && cd.ok && cd.exists && cd.path) return cd.path;
      }
      const r = await fetch('/api/save-upload?file=' + encodeURIComponent(fileName), {
        method: 'POST',
        body: fileOrBuf
      });
      const d = await r.json();
      if (d && d.ok && d.path) return d.path;
    } catch (e) {}
    return '';
  }

  async function searchOnlineSyncedLyrics({ track, artist, q, duration }) {
    if (!state.bridgeOnline) return { ok: false, items: [] };
    const qs = new URLSearchParams();
    if (track) qs.set('track', track);
    if (artist) qs.set('artist', artist);
    if (q) qs.set('q', q);
    if (duration > 1) qs.set('duration', Number(duration).toFixed(1));
    try {
      const r = await fetch('/api/lyrics-search?' + qs.toString(), { cache: 'no-store' });
      return await r.json();
    } catch (e) {
      return { ok: false, items: [], error: e.message };
    }
  }

  // ---- Local Offline Neural Vocal Separation + CTC Forced Alignment (Scheme 1 Primary) ----
  async function refreshAiAlignStatus() {
    const btn = $('btnLocalAiAlign');
    if (!state.bridgeOnline) {
      state.aiAlign.ready = false;
      state.aiAlign.hasVocalSepModel = false;
      if (btn) {
        btn.classList.remove('ready');
        btn.title = '请通过 YinsangcLyricsStudio.exe 或本地服务启动以使用离线神经网络逐词对齐';
      }
      return false;
    }
    try {
      const r = await fetch('/api/ai-align/status', { cache: 'no-store' });
      const d = await r.json();
      state.aiAlign.ready = !!(d && d.ok && d.ready);
      state.aiAlign.hasVocalSepModel = !!(d && d.hasVocalSepModel);
      if (btn) {
        btn.classList.toggle('ready', state.aiAlign.ready);
        btn.title = state.aiAlign.ready
          ? (state.aiAlign.hasVocalSepModel
            ? '离线就绪 · 本机 GPU 人声分离 (Kim_Vocal_2) + SenseVoice CTC 神经网络逐词强对齐（100% 离线，零积分，严格保留你的本地歌词与每句起始时间）'
            : '离线就绪 · SenseVoice CTC 神经网络逐词强对齐（100% 离线）')
          : '未检测到外置 models/ 离线模型包（需包含 models/aligner 与 models/sensevoice）';
      }
      return state.aiAlign.ready;
    } catch (e) {
      state.aiAlign.ready = false;
      if (btn) btn.classList.remove('ready');
      return false;
    }
  }

  function setAiAlignUiProgress(visible, pct, msg) {
    const box = $('aiAlignProgressBox');
    const btn = $('btnLocalAiAlign');
    if (box) box.style.display = visible ? 'block' : 'none';
    if (btn) {
      btn.disabled = !!visible;
      btn.textContent = visible ? '⏳ 本地 AI 精对中...' : '🧠 本地 AI 逐词精对';
    }
    if (visible) {
      const clamped = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
      if ($('aiAlignPctText')) $('aiAlignPctText').textContent = `${clamped}%`;
      if ($('aiAlignBarFill')) $('aiAlignBarFill').style.width = `${clamped}%`;
      if ($('aiAlignStageText') && msg) $('aiAlignStageText').textContent = msg;
    }
  }

  async function cancelLocalAiWordAlignment() {
    if (!state.aiAlign.running) {
      setAiAlignUiProgress(false);
      return;
    }
    const jid = state.aiAlign.jobId;
    state.aiAlign.running = false;
    state.aiAlign.jobId = '';
    setAiAlignUiProgress(false);
    try {
      await fetch('/api/ai-align/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId: jid })
      });
    } catch (e) {}
    toast('已取消本地 AI 逐词精对');
  }

  async function runLocalAiWordAlignment() {
    if (state.aiAlign.running) return;
    if (!state.bridgeOnline) {
      toast('请通过 YinsangcLyricsStudio.exe 或本地服务运行以调用离线 GPU 模型');
      return;
    }
    if (!state.aiAlign.ready) {
      const okNow = await refreshAiAlignStatus();
      if (!okNow) {
        toast('未检测到外置 models/ 离线模型包，请确认 models/aligner 与 models/sensevoice 已就绪');
        return;
      }
    }
    if (!state.audioFileInfo) {
      toast('请先拖入或载入歌曲音频文件，本地 AI 才能分离人声并精准对齐');
      return;
    }
    const planLines = (state.plan && state.plan.lines ? state.plan.lines : state.lines || [])
      .filter(L => L && !L.isBreak && !L.inst && L.text && Array.isArray(L.words) && L.words.length > 0);
    if (!planLines.length) {
      toast('当前还没有可对齐的歌词行，请先载入 .lrc 歌词');
      return;
    }

    // Ensure audio has a real local disk path (upload blob fallback if loaded via pure browser File)
    let diskPath = state.audioFileInfo.diskPath || '';
    if (!diskPath && state.audioFileInfo.url) {
      try {
        setAiAlignUiProgress(true, 2, '正在缓存音频到本地供离线引擎读取...');
        const blob = await fetch(state.audioFileInfo.url).then(r => r.blob());
        diskPath = await saveDroppedUpload(blob, state.audioFileInfo.name || 'song_audio.mp3');
        if (diskPath) state.audioFileInfo.diskPath = diskPath;
      } catch (e) {}
    }
    if (!diskPath) {
      setAiAlignUiProgress(false);
      toast('未能获取原曲磁盘路径，请重新拖入音频文件后再试');
      return;
    }

    state.aiAlign.running = true;
    state.aiAlign.jobId = '';
    setAiAlignUiProgress(true, 2, '🚀 正在启动离线 GPU 人声分离与 CTC 逐词引擎...');

    try {
      const payloadLines = planLines.map(L => ({
        id: L.id,
        t: Number(L.t) || 0,
        end: Number(L.end) || ((Number(L.t) || 0) + 3),
        text: L.text || '',
        words: L.words.slice()
      }));

      const startRes = await fetch('/api/ai-align/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioPath: diskPath,
          useVocalSep: true,
          lines: payloadLines
        })
      }).then(r => r.json());

      if (!startRes || !startRes.ok || !startRes.jobId) {
        throw new Error((startRes && startRes.error) || '无法启动本地 AI 对齐引擎');
      }
      const jobId = startRes.jobId;
      state.aiAlign.jobId = jobId;

      // Poll async progress every 250ms until done or cancelled
      let finalRes = null;
      while (state.aiAlign.running && state.aiAlign.jobId === jobId) {
        await new Promise(r => setTimeout(r, 250));
        if (!state.aiAlign.running || state.aiAlign.jobId !== jobId) return;
        const poll = await fetch('/api/ai-align/poll?jobId=' + encodeURIComponent(jobId), { cache: 'no-store' }).then(r => r.json());
        if (!poll || !poll.ok) {
          throw new Error((poll && poll.error) || '轮询本地 AI 进度失败');
        }
        if (poll.cancelled) return;
        setAiAlignUiProgress(true, poll.pct || 5, poll.msg || '正在离线计算...');
        if (poll.done) {
          if (!poll.alignedOk || !poll.result || !poll.result.ok) {
            throw new Error(poll.error || (poll.result && poll.result.error) || '本地 AI 对齐未返回有效结果');
          }
          finalRes = poll.result;
          break;
        }
      }

      if (!finalRes || !Array.isArray(finalRes.lines) || !finalRes.lines.length) return;

      // Map neural word timings + acapella sustain vocalEnd back onto state.rawLines cleanly
      const offsetSec = getTotalOffsetSec();
      const byPlanId = new Map();
      for (const L of planLines) byPlanId.set(L.id, L);

      const groupedByRawIdx = new Map();
      for (const item of finalRes.lines) {
        const planLine = byPlanId.get(item.id);
        if (!planLine || !Array.isArray(item.wordTimes) || item.wordTimes.length !== planLine.words.length) continue;
        const rawIdx = findRawLineIndexForPlanLine(planLine);
        if (rawIdx < 0 || !state.rawLines[rawIdx]) continue;
        if (!groupedByRawIdx.has(rawIdx)) groupedByRawIdx.set(rawIdx, []);
        groupedByRawIdx.get(rawIdx).push({ planLine, aligned: item });
      }

      let appliedCount = 0;
      for (const [rawIdx, parts] of groupedByRawIdx.entries()) {
        const rawLine = state.rawLines[rawIdx];
        if (!rawLine) continue;
        parts.sort((a, b) => (a.planLine.t || 0) - (b.planLine.t || 0));
        const mergedWords = [];
        const mergedWt = [];
        let maxVocalEnd = 0;
        for (const p of parts) {
          for (let wi = 0; wi < p.planLine.words.length; wi++) {
            mergedWords.push(p.planLine.words[wi]);
            const rawWt = Math.max(0, Number(((p.aligned.wordTimes[wi] || p.planLine.t) - offsetSec).toFixed(3)));
            mergedWt.push(rawWt);
          }
          if (Number.isFinite(p.aligned.vocalEnd) && p.aligned.vocalEnd > maxVocalEnd) {
            maxVocalEnd = p.aligned.vocalEnd;
          }
        }
        if (!mergedWords.length || mergedWords.length !== mergedWt.length) continue;
        // Enforce strict monotonic word times anchored at rawLine.t
        mergedWt[0] = Math.max(0, Number((rawLine.t || 0).toFixed(3)));
        for (let wi = 1; wi < mergedWt.length; wi++) {
          if (mergedWt[wi] < mergedWt[wi - 1] + 0.03) mergedWt[wi] = Number((mergedWt[wi - 1] + 0.03).toFixed(3));
        }
        rawLine.explicitWords = mergedWords;
        rawLine.wt = mergedWt;

        // Apply clean-acapella vocalEnd when followed by a genuine vocal pause (>= 1.2s) or on the final outro line
        const lastWtAbs = mergedWt[mergedWt.length - 1] + offsetSec;
        const nextRaw = state.rawLines[rawIdx + 1];
        const nextRawAbs = nextRaw ? ((nextRaw.t || 0) + offsetSec) : null;
        if (maxVocalEnd > lastWtAbs + 0.15) {
          if (nextRawAbs == null) {
            rawLine.endHint = Math.max(0.25, Number((Math.max(lastWtAbs + 0.55, maxVocalEnd + 0.35) - offsetSec).toFixed(3)));
          } else if (nextRawAbs - maxVocalEnd >= 1.2) {
            const targetEndAbs = Math.min(nextRawAbs - 0.15, maxVocalEnd + 0.30);
            if (targetEndAbs > (rawLine.t + offsetSec) + 0.4) {
              rawLine.endHint = Math.max(0.25, Number((targetEndAbs - offsetSec).toFixed(3)));
            }
          } else if (rawLine.endHint != null && (rawLine.endHint + offsetSec) < maxVocalEnd) {
            rawLine.endHint = undefined;
          }
        }
        appliedCount++;
      }

      syncRawLrcTextFromRawLines();
      markAllLinesDirty();
      rebuildFromLrc(true);
      updateInspector();
      recordSessionStep(`本地 AI 神经网络逐词精对 (${appliedCount} 句)`);
      updateUndoBtn();
      saveActiveWorkspaceSnapshot({ immediate: true });

      const secStr = ((Number(finalRes.totalMs) || 0) / 1000).toFixed(1);
      const devStr = finalRes.sepDevice || 'Local-ONNX';
      toast(`✅ 本地 AI 逐词精对完成！（${finalRes.ctcAlignedCount || appliedCount}/${planLines.length} 句 · ${devStr} · ${secStr}s，已写入精确逐词时间轴）`);
    } catch (e) {
      toast(`本地 AI 逐词精对失败：${e.message || e}`);
    } finally {
      state.aiAlign.running = false;
      state.aiAlign.jobId = '';
      setAiAlignUiProgress(false);
    }
  }

  // ---- Optional On-Demand Word-Level Lyrics Search (Scheme 3 Secondary — Never Auto-Overwrites) ----
  function openWordLyricsSearch() {
    const box = $('wordLyricsBox');
    if (!box) return;
    const willOpen = box.style.display === 'none';
    box.style.display = willOpen ? 'block' : 'none';
    if (!willOpen) return;

    const inp = $('inpWordLyricsQuery');
    if (inp) {
      let guess = '';
      if (state.audioFileInfo && state.audioFileInfo.meta && state.audioFileInfo.meta.title) {
        guess = [state.audioFileInfo.meta.title, state.audioFileInfo.meta.artist].filter(Boolean).join(' ');
      } else if (state.lrcMeta && state.lrcMeta.title) {
        guess = [state.lrcMeta.title, state.lrcMeta.artist].filter(Boolean).join(' ');
      } else if (state.audioFileInfo && state.audioFileInfo.name) {
        guess = state.audioFileInfo.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ');
      } else if (state.lrcFileName && !/demo_lyrics|内置示例/i.test(state.lrcFileName)) {
        guess = state.lrcFileName.replace(/\.[^.]+$/, '').replace(/\s*\(.*?\)\s*/g, ' ').trim();
      }
      if (guess) inp.value = guess;
      inp.focus();
      if (guess) runWordLyricsSearch();
    }
  }

  async function runWordLyricsSearch() {
    const listEl = $('wordLyricsList');
    const inp = $('inpWordLyricsQuery');
    if (!listEl || !inp) return;
    const q = inp.value.trim();
    if (!q) {
      listEl.innerHTML = '<div class="word-search-hint">请输入歌名或歌手关键词</div>';
      return;
    }
    if (!state.bridgeOnline) {
      listEl.innerHTML = '<div class="word-search-hint">请通过本地应用或服务运行以联网检索逐字歌词</div>';
      return;
    }
    listEl.innerHTML = '<div class="word-search-hint">🔎 正在检索逐字歌词 (YRC / LRC)...</div>';
    try {
      const qs = new URLSearchParams({ q });
      if (state.audioFileInfo && state.audioFileInfo.duration > 1) {
        qs.set('duration', Number(state.audioFileInfo.duration).toFixed(1));
      }
      const d = await fetch('/api/lyrics/word-search?' + qs.toString(), { cache: 'no-store' }).then(r => r.json());
      const items = (d && Array.isArray(d.items)) ? d.items : [];
      if (!items.length) {
        listEl.innerHTML = '<div class="word-search-hint">未找到匹配歌词，建议使用左侧「🧠 本地 AI 逐词精对」离线对齐你的原词</div>';
        return;
      }
      listEl.innerHTML = '';
      for (const item of items) {
        const row = document.createElement('div');
        row.className = 'word-search-item' + (item.hasWordTimes ? ' has-yrc' : '');
        const meta = document.createElement('div');
        meta.className = 'word-search-meta';
        const title = document.createElement('div');
        title.className = 'word-search-title';
        title.textContent = item.trackName || '未知曲目';
        const sub = document.createElement('div');
        sub.className = 'word-search-sub';
        const badge = document.createElement('span');
        badge.className = item.hasWordTimes ? 'word-badge-yrc' : 'word-badge-lrc';
        badge.textContent = item.hasWordTimes ? '✨ 逐字YRC' : '普通LRC';
        const info = document.createElement('span');
        const durTxt = item.duration > 0 ? window.KLParser.formatTime(item.duration).slice(0, 5) : '';
        info.textContent = [item.artistName, durTxt].filter(Boolean).join(' · ');
        sub.appendChild(badge);
        sub.appendChild(info);
        meta.appendChild(title);
        meta.appendChild(sub);

        const pickBtn = document.createElement('button');
        pickBtn.className = 'btn-xs' + (item.hasWordTimes ? ' btn-accent-xs' : '');
        pickBtn.textContent = '选用';
        pickBtn.title = item.hasWordTimes ? '载入此逐字 YRC 歌词（支持 Ctrl+Z 撤销）' : '载入此 LRC 歌词（支持 Ctrl+Z 撤销）';
        pickBtn.addEventListener('click', () => {
          const prevRawText = state.rawLrcText;
          const rawTxt = item.hasWordTimes ? item.yrc : item.lrc;
          const labelName = `${item.trackName || q}${item.artistName ? ' - ' + item.artistName : ''}${item.hasWordTimes ? ' (逐字YRC)' : ' (在线LRC)'}`;
          loadLrcContent(rawTxt, labelName, { source: 'auto' });
          if ($('wordLyricsBox')) $('wordLyricsBox').style.display = 'none';
          saveActiveWorkspaceSnapshot({ immediate: true });
          if (prevRawText && item.hasWordTimes) {
            toast(`✨ 已选用逐字 YRC 歌词《${item.trackName}》`);
          }
        });

        row.appendChild(meta);
        row.appendChild(pickBtn);
        listEl.appendChild(row);
      }
    } catch (e) {
      listEl.innerHTML = `<div class="word-search-hint">搜索失败：${e.message || e}</div>`;
    }
  }

  async function handleAudioBuffer(arrayBuffer, name, url, diskPath, opts = {}) {
    const autoRecognizeLyrics = opts.autoRecognizeLyrics !== false;
    const preserveConfig = !!opts.preserveConfig;
    const silent = !!opts.silent;
    if (!silent) toast(`正在识别「${name}」音频频谱、BPM 与曲风…`);
    try {
      const meta = window.KLAudio.extractAudioMetadata(arrayBuffer, name);
      const [analyzed, coverPalette] = await Promise.all([
        window.KLAudio.analyzeAudioArrayBuffer(arrayBuffer, 30),
        window.KLAudio.extractCoverPaletteFromAudio
          ? window.KLAudio.extractCoverPaletteFromAudio(arrayBuffer, name).catch(() => null)
          : Promise.resolve(null)
      ]);
      state.audio = analyzed;
      state.coverPalette = coverPalette || null;
      if (coverPalette && analyzed && analyzed.profile) {
        analyzed.profile.coverPalette = {
          accentColor: coverPalette.accentColor,
          textColor: coverPalette.textColor,
          dominantColor: coverPalette.dominantColor,
          swatches: coverPalette.swatches,
          sourceFormat: coverPalette.sourceFormat
        };
        analyzed.profile.recommendedAccent = coverPalette.accentColor;
      }
      state.audioFileInfo = { name, diskPath: diskPath || '', duration: analyzed.duration, url, meta };
      // Reset manual BPM override ONLY for newly loaded songs (never clobber restored session config!)
      if (!preserveConfig) {
        state.config.rhythmZone = 'auto';
        state.config.targetBpm = 0;
      }
      bgAudioEl.src = url;
      $('audioPill').style.display = 'flex';
      $('audioName').textContent = `🎵 ${meta.title || name} (${analyzed.bpm} BPM)${diskPath ? '' : ' · 预览'}`;
      const aiTempo = window.KLDirector.decideAiVisualTempo({ lines: state.lines, audio: analyzed, meta });
      const detectedZone = aiTempo.zone || window.KLAudio.classifyBpmZone(analyzed.bpm);
      const rec = detectedZone && window.KLDirector && window.KLDirector.GOLDEN_BPM_RECIPES[detectedZone.id];
      const hasCustomDesign = preserveConfig || !!state.directorBlueprint || Object.keys(state.config.overrides || {}).length > 0;
      if (rec && !hasCustomDesign) {
        state.config.layout = rec.layout;
        state.config.transition = rec.transition;
        state.config.fontPack = rec.fontPack;
        state.config.camera = rec.camera;
        state.config.camAmount = rec.camAmount;
        state.config.chaos = rec.chaos;
        state.config.beatSnap = rec.beatSnap;
        state.config.fontScale = rec.fontScale;
        state.config.letterSpacingDelta = rec.letterSpacingDelta;
        state.config.glowStrength = rec.glowStrength;
        state.config.strokeWidth = rec.strokeWidth;
        state.config.shadowStrength = rec.shadowStrength;
        if (state.config.autoCoverColor !== false && !coverPalette) {
          state.config.accentColor = rec.accentColor;
          state.config.textColor = rec.textColor;
        }
        state.config.customVisual = (rec.customVisual && rec.customVisual.motif && rec.customVisual.motif !== 'none')
          ? { ...rec.customVisual, customTag: rec.customVisual.customTag ? `${rec.customVisual.customTag.split('·')[0].trim()} · ${aiTempo.bpm} BPM` : '' }
          : null;
      }
      // Automatically apply embedded album cover dominant palette when autoCoverColor is enabled (skip when restoring saved session!)
      let coverColorApplied = false;
      if (!preserveConfig && coverPalette && state.config.autoCoverColor !== false) {
        state.config.accentColor = coverPalette.accentColor;
        state.config.textColor = coverPalette.textColor;
        if (state.config.customVisual && state.config.customVisual.motif && state.config.customVisual.motif !== 'none') {
          state.config.customVisual.motifColor = coverPalette.accentColor;
        }
        coverColorApplied = true;
      }
      renderCoverPaletteUI();
      syncAllControlsFromConfig();
      if (state.rawLines && state.rawLines.length) rebuildFromLrc(true);
      else replanOnly();
      updateChatContextBar();
      pushLiveStudioState();
      saveActiveWorkspaceSnapshot({ immediate: true });

      if (!silent) {
        toast(coverColorApplied
          ? `🎧 识别完成（${analyzed.bpm} BPM · ${detectedZone.label}）· 🎨 已自动拾取封面主色 ${coverPalette.accentColor}！`
          : `🎧 识别完成（原曲 ${analyzed.bpm} BPM）：AI 已自定视觉速度 ${aiTempo.bpm} BPM · ${detectedZone.label}！`);
      }

      if (autoRecognizeLyrics) {
        await runAutoMusicRecognitionCard({ name, meta, analyzed, diskPath, coverPalette, coverColorApplied });
      }
      return { meta, analyzed, coverPalette };
    } catch (e) {
      if (!silent) toast('音频解码失败：' + e.message);
      return null;
    }
  }

  async function runAutoMusicRecognitionCard({ name, meta, analyzed, diskPath, coverPalette, coverColorApplied }) {
    const prof = analyzed.profile || {};
    const dropStr = analyzed.dropTimes.length ? analyzed.dropTimes.slice(0, 6).map(t => `${t}s`).join(' / ') : '无明显突跃';
    const durStr = window.KLParser.formatTime(analyzed.duration);
    const keepUserLrc = (state.lrcSource === 'user' && Array.isArray(state.rawLines) && state.rawLines.length > 0);

    // Strictly respect user-provided lyrics & timeline:
    // NEVER silently auto-load or auto-overwrite canvas lyrics with online LRCLIB results!
    // Online search / AI transcription remains strictly opt-in via manual buttons below.
    let statusLines = [
      `### 🎧 已载入你提供的音频：${meta.title || name}`,
      `- **节拍与曲风**：**${analyzed.bpm} BPM** · ${prof.vibeLabel || '流行律动'}（时长 ${durStr}）`,
      `- **声学特征**：${prof.timbreDesc || ''}；${prof.dynamicDesc || ''}（Drop 爆点：${dropStr}）`
    ];
    if (coverPalette && coverPalette.accentColor) {
      statusLines.push(coverColorApplied
        ? `- **🎨 专辑封面配色已自动应用**：强调色 \`${coverPalette.accentColor}\` · 主字色 \`${coverPalette.textColor}\`（可在左侧「配色与质感调试」点击封面色点微调）`
        : `- **🎨 已提取专辑封面主色**：\`${coverPalette.accentColor}\`（当前已关闭自动应用，可在左侧「配色与质感调试」一键应用）`);
    }

    if (keepUserLrc) {
      statusLines.push(`- **🔒 已锁定你提供的本地歌词**：\`${state.lrcFileName}\`（共 ${state.lines.filter(l => l.text).length} 句，1:1 严格保留原时间轴，已同步本音频节拍）`);
    } else {
      statusLines.push(`- **📄 等待你提供的本地歌词文件**：为避免在线歌词时间轴错拍，本插件**不会自动覆盖或套用在线歌词**；请直接将你的 \`.lrc / .srt\` 文件拖入左侧窗口（如手头没有本地歌词，也可在下方手动点「搜曲库」或「贴纯歌词打轴」）。`);
    }

    ensureWelcomeChat();
    $('aiDrawer').classList.add('open');
    state.chat.messages.push({
      id: 'recog_' + Date.now(),
      role: 'assistant',
      senderLabel: '🎧 音乐识别引擎',
      timeStr: new Date().toTimeString().slice(0, 5),
      text: statusLines.join('\n'),
      badges: [
        `🎵 ${analyzed.bpm} BPM`,
        prof.vibeLabel ? `✨ ${prof.vibeLabel.split('·')[0].trim()}` : '🎧 真实音频',
        ...(coverPalette && coverPalette.accentColor ? [`🎨 封面 ${coverPalette.accentColor}`] : []),
        keepUserLrc ? '🔒 已锁定本地歌词' : '📄 请拖入你的 .lrc'
      ],
      musicCard: {
        query: meta.searchQuery || meta.title || '',
        duration: analyzed.duration,
        meta,
        diskPath: diskPath || '',
        activeId: null,
        candidates: []
      }
    });
    renderChatMessages();
    renderQuickChips([
      '由 AI 自己决定最合适的视觉速度与排版',
      '按这首歌的曲风给我换一套更高级的字体',
      '副歌爆发更狠，多加底层背景大字',
      '帮我把当前方案存成蓝图'
    ]);
  }

  async function handleDroppedFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;

    const lrcFiles = [];
    const audioFiles = [];
    const videoFiles = [];
    const fontFiles = [];

    for (const f of files) {
      const ext = (f.name.split('.').pop() || '').toLowerCase();
      if (['lrc', 'srt', 'txt'].includes(ext)) lrcFiles.push(f);
      else if (['mp3', 'wav', 'm4a', 'flac', 'ogg', 'aac', 'wma', 'opus'].includes(ext) || (f.type && f.type.startsWith('audio/'))) audioFiles.push(f);
      else if (['mp4', 'mov', 'webm', 'mkv', 'm4v'].includes(ext) || (f.type && f.type.startsWith('video/'))) videoFiles.push(f);
      else if (['ttf', 'otf', 'woff2', 'woff'].includes(ext)) fontFiles.push(f);
    }

    if (!lrcFiles.length && !audioFiles.length && !videoFiles.length && !fontFiles.length) {
      toast('不支持该文件格式，请拖入音乐 (.mp3/.wav/.m4a/.flac)、视频 (.mp4/.mov)、歌词 (.lrc/.srt) 或字体 (.ttf/.otf)');
      return;
    }

    // 1. Load dropped fonts first
    for (const ff of fontFiles) {
      try {
        const cleanName = ff.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9\u4e00-\u9fa5_\-\s]/g, '').trim() || ('CustomFont_' + Date.now());
        const face = new FontFace(cleanName, await ff.arrayBuffer());
        await face.load();
        document.fonts.add(face);
        if (!state.systemFonts.some(x => x.family === cleanName)) {
          state.systemFonts.unshift({ family: cleanName, zhName: cleanName, label: cleanName + ' (已拖入)', isCjk: true });
          renderSystemFontsDatalist();
        }
        state.config.customFonts = { ...(state.config.customFonts || {}), clean_sans: cleanName, bold_display: cleanName };
        syncAllControlsFromConfig();
        replanOnly();
        markAllLinesDirty();
        toast(`🔤 已加载拖入字体「${cleanName}」！`);
      } catch (e) { toast('字体加载失败：' + e.message); }
    }

    // 2. Load dropped LRC/SRT if present (if also dropping audio, skip online auto-search since user supplied exact .lrc!)
    const userProvidedLrc = lrcFiles.length > 0;
    if (userProvidedLrc) {
      const f = lrcFiles[0];
      loadLrcContent(await f.text(), f.name);
    }

    // 3. Load dropped Audio file -> save to uploads/ + analyze BPM/vibe/drops + auto-recognize lyrics!
    if (audioFiles.length) {
      const f = audioFiles[0];
      const buf = await f.arrayBuffer();
      const diskPath = await saveDroppedUpload(buf, f.name);
      const url = diskPath ? ('/api/local-media?path=' + encodeURIComponent(diskPath)) : URL.createObjectURL(f);
      await handleAudioBuffer(buf, f.name, url, diskPath, { autoRecognizeLyrics: !userProvidedLrc });
    }

    // 4. Load dropped Video file -> attach preview + ALSO extract audio track for beat/lyrics recognition if no audio dropped!
    if (videoFiles.length) {
      const f = videoFiles[0];
      const buf = await f.arrayBuffer();
      const diskPath = await saveDroppedUpload(buf, f.name);
      const url = diskPath ? ('/api/local-media?path=' + encodeURIComponent(diskPath)) : URL.createObjectURL(f);
      await attachVideoPreview(url, f.name, diskPath);
      if (!audioFiles.length) {
        try {
          await handleAudioBuffer(buf, f.name, url, diskPath, { autoRecognizeLyrics: !userProvidedLrc });
        } catch (e) {}
      }
    }
  }

  async function pickLocalMedia(kind) {
    // If local PowerShell bridge is online, use Windows native file dialog to get exact local disk path!
    if (state.bridgeOnline) {
      try {
        const r = await fetch('/api/pick-file', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind })
        });
        const data = await r.json();
        if (!data.ok || !data.path) return;
        const streamUrl = '/api/local-media?path=' + encodeURIComponent(data.path);
        if (kind === 'audio') {
          const resp = await fetch(streamUrl);
          const ab = await resp.arrayBuffer();
          await handleAudioBuffer(ab, data.name, streamUrl, data.path);
        } else {
          await attachVideoPreview(streamUrl, data.name, data.path);
        }
        return;
      } catch (e) {
        console.warn('Bridge pick-file fallback:', e);
      }
    }
    if (kind === 'audio') $('audioFileInput').click();
    else $('videoFileInput').click();
  }

  async function attachVideoPreview(url, name, diskPath, opts = {}) {
    const silent = !!opts.silent;
    bgVideoEl.src = url;
    bgVideoEl.muted = true;
    await new Promise((resolve, reject) => {
      bgVideoEl.onloadedmetadata = resolve;
      bgVideoEl.onerror = () => reject(new Error('视频无法在浏览器中解码预览'));
    });
    state.videoFileInfo = {
      name,
      diskPath: diskPath || '',
      duration: bgVideoEl.duration || 0,
      width: bgVideoEl.videoWidth || state.config.width,
      height: bgVideoEl.videoHeight || state.config.height,
      url
    };
    $('videoPill').style.display = 'flex';
    $('videoName').textContent = `🎞️ ${name} (${bgVideoEl.videoWidth}×${bgVideoEl.videoHeight})`;

    // Switch preview background to video automatically
    setBgMode('video');
    replanOnly();
    saveActiveWorkspaceSnapshot({ immediate: true });
    if (!silent) toast(`已载入背景视频：${name}`);

    // If no separate audio is loaded yet, try extracting beat FFT from the video file too!
    if (!state.audioFileInfo) {
      try {
        const resp = await fetch(url);
        const ab = await resp.arrayBuffer();
        if (ab.byteLength < 120 * 1024 * 1024) {
          const analyzed = await window.KLAudio.analyzeAudioArrayBuffer(ab, 30);
          state.audio = analyzed;
          $('audioModeLabel').textContent = '视频音轨卡点';
          if (!silent) toast('已自动提取视频音轨节奏！');
        }
      } catch (e) {}
    }
  }

  function setBgMode(mode) {
    state.bgMode = mode;
    for (const b of $('bgModeControl').children) {
      b.classList.toggle('active', b.dataset.bg === mode);
    }
    const bar = $('liveCaptureBar');
    if (bar) bar.style.display = mode === 'live' ? 'flex' : 'none';
    if (mode !== 'live') {
      if (typeof stopLiveCapture === 'function') stopLiveCapture(true);
      if (window.KLDraftPreview) window.KLDraftPreview.pauseAll();
    } else if (liveCap.cfg.sourceMode === 'draft' && window.KLDraftPreview) {
      window.KLDraftPreview.syncToTime(state.currentTime, state.playing);
    }
    drawNow();
    requestAnimationFrame(() => refreshPreviewFrameSize());
  }

  // ---- Playback & Rendering Loop ----
  function seekTo(t) {
    const maxT = state.plan ? state.plan.totalDuration : 0;
    state.currentTime = Math.max(0, Math.min(maxT, t));
    $('seekSlider').value = state.currentTime.toFixed(2);
    if (state.audioFileInfo && isFinite(bgAudioEl.duration)) {
      try { bgAudioEl.currentTime = Math.min(bgAudioEl.duration, state.currentTime); } catch (e) {}
    }
    if (state.videoFileInfo && isFinite(bgVideoEl.duration)) {
      try { bgVideoEl.currentTime = Math.min(bgVideoEl.duration, state.currentTime); } catch (e) {}
    }
    if (state.bgMode === 'live' && liveCap.cfg.sourceMode === 'draft' && window.KLDraftPreview) {
      window.KLDraftPreview.syncToTime(state.currentTime, state.playing);
    }
    drawNow();
  }

  function stopRafLoop() {
    if (state.rafId) {
      cancelAnimationFrame(state.rafId);
      state.rafId = 0;
    }
  }

  function startRafLoop() {
    stopRafLoop();
    state.lastRafWall = performance.now();
    state.rafId = requestAnimationFrame(rafLoop);
  }

  function togglePlay() {
    if (!state.plan) return;
    state.playing = !state.playing;
    $('btnPlay').textContent = state.playing ? '❚❚' : '▶';
    if (state.playing) {
      _lastAudioClockVal = -1;
      if (window.KLCanvasEditor && window.KLCanvasEditor.clearSelection) {
        try { window.KLCanvasEditor.renderOverlay(); } catch (e) {}
      }
      if (state.cornerPinActive) setCornerPinMode(false);
      if (state.currentTime >= state.plan.totalDuration - 0.05) seekTo(0);
      if (state.audioFileInfo) { bgAudioEl.currentTime = state.currentTime; bgAudioEl.play().catch(() => {}); }
      if (state.videoFileInfo) { bgVideoEl.currentTime = state.currentTime; bgVideoEl.play().catch(() => {}); }
      if (state.bgMode === 'live' && liveCap.cfg.sourceMode === 'draft' && window.KLDraftPreview) {
        window.KLDraftPreview.syncToTime(state.currentTime, true);
      }
      startRafLoop();
    } else {
      stopRafLoop();
      _lastAudioClockVal = -1;
      try { bgAudioEl.pause(); } catch (e) {}
      try { bgVideoEl.pause(); } catch (e) {}
      if (window.KLDraftPreview) window.KLDraftPreview.pauseAll();
      drawNow(true);
    }
  }

  let _lastRenderErrToastTs = 0;
  let _lastHudDomTs = 0;
  let _lastAudioClockVal = -1;
  function drawNow(forceHud = true) {
    if (!state.plan) return;
    const audioSource = getEffectiveAudioSource();
    let soloOpts = {};
    if (state.splitSoloKey && state.selectedLineId != null && !state.playing) {
      const selLine = state.plan.lines.find(x => x.id === state.selectedLineId);
      const parts = selLine && window.KLRenderer.getLineSplitPlan ? window.KLRenderer.getLineSplitPlan(selLine, selLine.splitExport) : null;
      const hitPart = parts && parts.find(p => p.key === state.splitSoloKey);
      if (hitPart) {
        soloOpts = { onlyLineId: selLine.id, unitFilter: hitPart };
      }
    }
    let curIdx = -1;
    try {
      curIdx = window.KLRenderer.renderFrame(ctx, state.plan, state.currentTime, {
        bgMode: state.bgMode,
        videoEl: state.videoFileInfo ? bgVideoEl : null,
        liveSourceMode: liveCap.cfg.sourceMode || 'window',
        liveCaptureImg: liveCap.bitmap,
        liveCaptureDim: liveCap.cfg.dim,
        audio: audioSource,
        showSafeGuides: state.showSafeGuides,
        allowBgPanels: state.config.chorusBg,
        livePreview: true,
        skipHitCapture: state.playing,
        ...soloOpts
      });
      if (state.bgMode === 'live' && liveCap.cfg.sourceMode === 'draft' && window.KLDraftPreview) {
        window.KLDraftPreview.syncToTime(state.currentTime, state.playing);
      }
    } catch (err) {
      try {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        if (typeof ctx.filter === 'string') ctx.filter = 'none';
        ctx.globalAlpha = 1;
      } catch (e) {}
      console.error('[KineticLyrics] renderFrame recovered from error:', err);
      const nowMs = Date.now();
      if (nowMs - _lastRenderErrToastTs > 5000) {
        _lastRenderErrToastTs = nowMs;
        toast('⚠️ 单帧渲染异常已自动恢复，播放未中断');
      }
    }
    // Skip SVG edit-handle DOM churn during active playback (redraws immediately on pause/seek!)
    if (!state.playing && window.KLCanvasEditor && window.KLCanvasEditor.renderOverlay) {
      window.KLCanvasEditor.renderOverlay();
    }

    const nowHud = performance.now();
    if (forceHud || !state.playing || (nowHud - _lastHudDomTs) >= 50) {
      _lastHudDomTs = nowHud;
      const total = state.plan.totalDuration;
      if ($('timecode').dataset.editing !== '1') {
        $('timecode').textContent = `${window.KLParser.formatTime(state.currentTime)} / ${window.KLParser.formatTime(total)}`;
      }
      $('seekSlider').value = state.currentTime.toFixed(2);
      const a = audioSource.sampleAt(state.currentTime);
      $('beatFill').style.width = Math.min(100, Math.round((a.low * 0.6 + a.kick * 0.7) * 100)) + '%';
    }

    if (curIdx !== state.activeLineIdx) {
      state.activeLineIdx = curIdx;
      const L = curIdx >= 0 ? state.plan.lines[curIdx] : null;
      if (L) {
        const layObj = window.KLLayout.LAYOUT_OPTIONS.find(x => x.value === L.layout);
        const layLabel = layObj ? layObj.label.replace(/\s*\(.*\)/, '') : L.layout;
        $('activeBadge').textContent = `${SEC_CN[L.secType] || ''} · ${layLabel} · ${L.theme}`;
      } else {
        $('activeBadge').textContent = '空拍 / 过渡';
      }
      highlightSelectedListItem();
    }
  }

  function rafLoop(now) {
    state.rafId = 0;
    if (!state.playing || !state.plan) return;

    try {
      const dt = Math.min(0.08, Math.max(0, (now - state.lastRafWall) / 1000));
      state.lastRafWall = now;

      // High-Resolution Audio-Visual PLL Clock:
      // Eliminates Windows WebView2/Chromium audio.currentTime 25-40ms chunk quantization stutter!
      if (state.audioFileInfo && !bgAudioEl.paused) {
        const audioT = bgAudioEl.currentTime;
        state.currentTime += dt;
        if (audioT !== _lastAudioClockVal) {
          _lastAudioClockVal = audioT;
          const drift = audioT - state.currentTime;
          if (Math.abs(drift) > 0.14) {
            state.currentTime = audioT;
          } else {
            // Smooth monotonic phase lock (never steps backwards visibly!)
            state.currentTime = Math.max(state.currentTime - 0.002, state.currentTime + drift * 0.24);
          }
        } else if (Math.abs(audioT - state.currentTime) > 0.18) {
          state.currentTime = audioT;
        }
      } else {
        state.currentTime += dt;
      }

      if (state.currentTime >= state.plan.totalDuration) {
        state.currentTime = state.plan.totalDuration;
        drawNow(true);
        togglePlay();
        return;
      }
      drawNow(false);
    } catch (err) {
      console.error('[KineticLyrics] rafLoop recovered from error:', err);
    }
    if (state.playing) {
      state.rafId = requestAnimationFrame(rafLoop);
    }
  }

  // ---- Export Workflow (Tab 1: Direct Video Assets for Manual Timeline | Tab 2: Jianying 12.0.0 Draft) ----
  function updateAssetExportScopeUI() {
    const cards = $('assetScopeCards');
    if (cards) {
      for (const c of cards.children) {
        c.classList.toggle('active', c.dataset.scope === state.assetScope);
      }
    }
    const target = getTargetReplaceSelection();
    if ($('assetScopeSelHint')) {
      $('assetScopeSelHint').textContent = target.ids.length
        ? `将仅导出${target.label}的 ${target.ids.length} 句素材，极速局部出片`
        : '尚未勾选或修改任何句子（可在右侧列表勾选单句/多句）';
    }
    const selLine = state.plan && state.plan.lines.find(x => x.id === state.selectedLineId && !x.isBreak);
    if ($('assetScopeCurHint')) {
      $('assetScopeCurHint').textContent = selLine
        ? `仅导出第 ${selLine.id + 1} 句：「${(selLine.text || '').slice(0, 14)}」`
        : '请先在右侧点击选中任意一句歌词';
    }
  }

  function switchExportModalTab(tabName) {
    const isAssets = tabName === 'assets';
    state.exportTab = isAssets ? 'assets' : 'draft';
    if ($('exportPaneAssets')) $('exportPaneAssets').style.display = isAssets ? 'flex' : 'none';
    if ($('exportPaneDraft')) $('exportPaneDraft').style.display = isAssets ? 'none' : 'flex';
    const tabs = $('exportModalTabs');
    if (tabs) {
      for (const b of tabs.children) b.classList.toggle('active', b.dataset.extab === state.exportTab);
    }
    if ($('exportModalTitle')) {
      $('exportModalTitle').textContent = isAssets
        ? '📦 直接导出独立视频素材（人工调时间轴 · 0积分）'
        : '🚀 导出到剪映专业版 12.0.0（大陆版）';
    }
    if ($('btnRunExport')) {
      $('btnRunExport').textContent = isAssets ? '📦 开始直接导出素材' : '🚀 开始生成剪映草稿';
    }
    if ($('btnOpenDraftFolder')) {
      $('btnOpenDraftFolder').textContent = isAssets ? '📂 打开素材文件夹' : '📂 打开草稿文件夹';
    }
    if (isAssets) updateAssetExportScopeUI();
    else updateExportModalUI();
  }

  function openExportModal(tabName = 'draft', scopeOverride = null) {
    if (state.playing) togglePlay();
    if (scopeOverride) state.assetScope = scopeOverride;
    if ($('inpAssetDir') && !$('inpAssetDir').value.trim() && state.assetExportDir) {
      $('inpAssetDir').value = state.assetExportDir;
    }
    switchExportModalTab(tabName);
    $('exportModal').classList.add('open');
    probeAndShowGpuStatus();
  }

  async function runDirectAssetExport() {
    if (state.exporting) return;
    if (!state.plan || !state.plan.lines.length) { toast('请先载入音乐或 .lrc 歌词！'); return; }

    const scope = state.assetScope || 'all_lines';
    const fps = Number(($('selAssetFps') && $('selAssetFps').value) || 30);
    const format = ($('selAssetFmt') && $('selAssetFmt').value) || 'gpu_mp4_screen';
    const exportDir = ($('inpAssetDir') && $('inpAssetDir').value.trim()) || state.assetExportDir || '';
    const subdir = ($('inpAssetSubdir') && $('inpAssetSubdir').value.trim()) || '';
    const autoOpen = !$('chkAssetOpenFolder') || $('chkAssetOpenFolder').checked;
    const writeGuide = !$('chkAssetWriteGuide') || $('chkAssetWriteGuide').checked;
    const isMov = format === 'mov_alpha';
    const isGreen = format === 'gpu_mp4_green';
    const fmtHint = isMov ? '真透明 MOV（拖进剪映直接透明）' : (isGreen ? '绿幕 MP4（色度抠图去绿底）' : '黑底 MP4（混合模式选「滤色」）');

    let targetLineIds = null;
    if (scope === 'selected_or_dirty') {
      const target = getTargetReplaceSelection();
      if (!target.ids.length) {
        toast('当前没有勾选或修改过的句子，请先勾选句子或切换为「全部逐句独立素材」');
        return;
      }
      targetLineIds = target.ids;
    } else if (scope === 'current_line') {
      const selLine = state.plan.lines.find(x => x.id === state.selectedLineId && !x.isBreak);
      if (!selLine) {
        toast('请先在右侧列表点击选中要导出的那一句歌词！');
        return;
      }
      targetLineIds = [selLine.id];
    }

    if (!beginRenderTask(`🧩 正在导出独立素材（${fps} fps）…`, { fromModal: true })) return;
    $('btnOpenDraftFolder').style.display = 'none';
    $('exportResultBox').classList.remove('show');
    $('exportProgressBox').classList.add('show');

    try {
      const targetMode = (state.bridgeOnline && exportDir) ? 'folder' : (state.bridgeOnline ? 'renders' : 'blob');
      let finalFolder = '';
      const useCache = state.reuseRenderCache !== false;

      if (scope === 'full_video') {
        updateRenderTask(5, `🎞️ 正在准备整曲单条视频（${fps} fps）…`, { toModal: true });
        const songSafe = (state.lrcMeta.title || 'kinetic_lyrics').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 30);
        const out = await renderVideoToRendersDir({
          format,
          fps,
          fileName: `${songSafe}_整曲歌词_${fps}fps.${isMov ? 'mov' : 'mp4'}`,
          exportDir,
          renderSubdir: subdir,
          streamTarget: targetMode,
          reuseCache: useCache,
          onProgress: (done, total, t, spd) => {
            updateRenderTask(5 + (done / Math.max(1, total)) * 90, `⚡ GPU 渲染整曲 ${done}/${total} (${spd || '--'} fps · ${fps}fps)…`, { toModal: true });
          }
        });
        if (targetMode === 'blob' && out.blob) {
          downloadBlob(out.blob, out.fileName);
        } else if (out.path) {
          finalFolder = out.path.replace(/\/[^/]+$/, '');
        }
        state.lastExportedFolder = finalFolder;
        const reuseTag = out.reused ? '⚡ 秒级复用已渲染缓存（0 秒重渲）' : `GPU 均速 <strong>${out.avgFps} fps</strong>`;
        updateRenderTask(100, out.reused ? '⚡ 已直接复用已渲染整曲视频！' : '✅ 整曲视频素材导出完成！', { toModal: true });
        $('exportResultBox').innerHTML = `
          <strong>✅ 已直接导出整曲动效视频（0 积分 · 可直接拖进剪映人工对轨）！</strong><br>
          文件：<code>${escapeHtml(out.fileName)}</code>（<strong>${fps} fps</strong> · ${reuseTag} · ${fmtHint}）<br>
          ${finalFolder ? `保存目录：<code>${escapeHtml(finalFolder)}</code>` : '已触发浏览器下载'}
        `;
        $('exportResultBox').classList.add('show');
        recordPersistentHistory({ kind: 'export', label: `直接导出整曲素材 (${fps}fps)`, note: fmtHint });
      } else {
        updateRenderTask(4, `🧩 正在检查缓存并导出独立单句素材（${fps} fps）…`, { toModal: true });
        const batch = await renderPerLineClips({
          lineIds: targetLineIds,
          format,
          fps,
          target: targetMode,
          exportDir,
          renderSubdir: subdir,
          cleanManualNames: true,
          reuseCache: useCache,
          onProgress: (info) => {
            const cachePrefix = info.reused ? '⚡ 复用缓存' : '🧩 渲染';
            updateRenderTask(
              4 + (info.overallProgress || 0) * 88,
              `${cachePrefix} ${info.clipIdx}/${info.clipTotal}${info.reusedCount ? ` (已复用 ${info.reusedCount})` : ''} · ${info.linePreview}…`,
              { toModal: true }
            );
          }
        });

        if (targetMode === 'blob') {
          for (const c of batch.clips) if (c.blob) downloadBlob(c.blob, c.fileName);
        } else if (batch.clips.length) {
          finalFolder = batch.clips[0].path.replace(/\/[^/]+$/, '');
        }

        if (state.bridgeOnline && writeGuide && batch.clips.length) {
          const guideLines = [
            `============================================================`,
            `Yinsangc Lyrics Studio · 人工调时间轴独立台词素材参考表`,
            `歌曲：${state.lrcMeta.title || 'Untitled'} | 帧率：${fps} fps | 格式：${fmtHint}`,
            `画幅：${state.config.width}×${state.config.height} | 导出时间：${new Date().toLocaleString()}`,
            `============================================================`,
            `导入剪映提示：`,
            `1. 全选本文件夹里的视频文件，直接拖入剪映媒体库，再按个人手感拖到主视频上方轨；`,
            `2. ${fmtHint}；`,
            `3. 每条素材均已单独隔离进出场动效，相邻句放上下交错两条画中画轨就不会互相裁切淡出！`,
            `------------------------------------------------------------`,
            ...batch.clips.map(c =>
              `#${String(c.lineNum).padStart(2, '0')} | 参考时间 [${window.KLParser.formatTime(c.clipStart)} ~ ${window.KLParser.formatTime(c.clipEnd)}] (${c.duration}s) | ${c.fileName} | ${c.text}`
            )
          ];
          const wr = await fetch('/api/renders/write-text', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              dir: exportDir || undefined,
              subdir: subdir || undefined,
              fileName: '00_台词时间参考.txt',
              content: guideLines.join('\r\n')
            })
          });
          const wrData = await wr.json();
          if (wrData && wrData.folder) finalFolder = wrData.folder;
        }

        if (state.bridgeOnline && batch.clips.length) {
          saveDraftClipsToRegistry('manual:' + (subdir || state.lrcMeta.title || 'assets'), subdir || state.lrcMeta.title || '手动素材包', batch.clips);
          clearDirtyLines(batch.clips.map(c => c.lineId));
        }

        state.lastExportedFolder = finalFolder;
        const reuseSummary = formatReuseSummary(batch);
        updateRenderTask(100, `✅ 已导出 ${batch.count} 条独立台词素材（${reuseSummary}）！`, { toModal: true });
        $('exportResultBox').innerHTML = `
          <strong>✅ 已直接导出 ${batch.count} 条独立台词素材（0 积分 · 可直接拖进剪映人工调时间轴）！</strong><br>
          参数：<strong>${fps} fps</strong> · ${reuseSummary} · ${fmtHint}<br>
          ${finalFolder ? `保存目录：<code>${escapeHtml(finalFolder)}</code>${writeGuide ? '（含 <code>00_台词时间参考.txt</code>）' : ''}` : '已触发浏览器下载'}
        `;
        $('exportResultBox').classList.add('show');
        recordPersistentHistory({ kind: 'export', label: `直接导出独立素材 (${batch.count}句)`, note: `${fps}fps · ${fmtHint}` });
      }

      if (state.bridgeOnline && finalFolder) {
        $('btnOpenDraftFolder').style.display = 'inline-flex';
        if (autoOpen) {
          fetch('/api/open-folder', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: finalFolder })
          }).catch(() => {});
        }
      }
      toast('✅ 独立视频素材已导出，拖进剪映即可自由人工调时间轴！');
    } catch (e) {
      if (e.message === 'USER_CANCELLED') {
        setProgress(0, '⏹ 已终止渲染（临时文件已清理）');
        toast('⏹ 已终止素材渲染');
      } else {
        setProgress(0, '导出素材失败：' + e.message);
        toast('导出素材失败：' + e.message);
      }
    } finally {
      endRenderTask();
    }
  }

  function updateExportModalUI() {
    for (const card of $('exportModeCards').children) {
      card.classList.toggle('active', card.dataset.mode === state.exportMode);
    }
    const needNative = state.exportMode === 'native' || state.exportMode === 'hybrid';
    const needOverlay = state.exportMode === 'overlay' || state.exportMode === 'hybrid';
    $('nativeOptsGroup').style.display = needNative ? 'block' : 'none';
    $('overlayOptsGroup').style.display = needOverlay ? 'block' : 'none';
    $('rowHideTextInHybrid').style.display = state.exportMode === 'hybrid' ? 'flex' : 'none';
  }

  function formatShortGpuName(raw) {
    if (!raw) return '';
    // Extract concise adapter name from ANGLE string like "ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11 vs_5_0 ps_5_0, D3D11)"
    const m = /ANGLE\s*\([^,]+,\s*([^,(]+?)(?:\s*\(|\s*Direct3D|\s*OpenGL|\s*Vulkan|,)/i.exec(raw);
    return (m ? m[1] : raw).trim();
  }

  async function probeAndShowGpuStatus() {
    const badge = $('gpuStatusBadge');
    const txt = $('gpuStatusText');
    if (!badge || !txt || !window.KLGpuEncoder) return;
    badge.className = 'gpu-badge';
    txt.textContent = '正在检测本机显卡 WebCodecs 硬件编码器…';
    const fps = Number($('selExportFps').value) || 30;
    try {
      const probe = await window.KLGpuEncoder.probeGpuSupport(state.config.width, state.config.height, fps);
      const shortGpu = formatShortGpuName(probe.gpuName);
      if (probe.supported && probe.hardware) {
        badge.className = 'gpu-badge gpu-ok';
        txt.textContent = `⚡ GPU 硬件加速就绪 · ${shortGpu || '硬件编码器'} · WebCodecs H.264 (${probe.codec}, ${state.config.width}×${state.config.height}@${fps}fps)`;
      } else if (probe.supported) {
        badge.className = 'gpu-badge gpu-soft';
        txt.textContent = `🟡 WebCodecs 编码就绪（系统自动调度）· ${shortGpu || '标准编码'} (${probe.codec})`;
      } else {
        badge.className = 'gpu-badge gpu-off';
        txt.textContent = `⚪ ${probe.reason || '当前环境不支持 WebCodecs GPU 编码'}，已建议使用真透明 .mov`;
        if ($('selOverlayFmt').value.startsWith('gpu_mp4')) {
          $('selOverlayFmt').value = 'mov_alpha';
        }
      }
    } catch (e) {
      badge.className = 'gpu-badge gpu-off';
      txt.textContent = '⚪ GPU 编码器探测失败：' + e.message;
    }
  }

  // ---- Unified Stream Writer (with Clean Abort) + Global Render Lock & Stop Bar ----
  function createVideoStreamWriter(initQueryString) {
    if (!state.bridgeOnline || !initQueryString) return null;
    let streamToken = '';
    let closed = false;
    return {
      async init(prefixBytes) {
        const r = await fetch(`/api/video-stream/init?${initQueryString}`, {
          method: 'POST',
          body: prefixBytes
        });
        const d = await r.json();
        if (!d.ok) throw new Error(d.error || '初始化视频写入流失败');
        streamToken = d.token;
      },
      async append(chunkBytes) {
        if (!streamToken || closed) return;
        const r = await fetch(`/api/video-stream/append?token=${encodeURIComponent(streamToken)}`, {
          method: 'POST',
          body: chunkBytes
        });
        const d = await r.json();
        if (!d.ok) throw new Error(d.error || '写入视频帧数据失败');
      },
      async finish(finalPrefix, moovBytes) {
        closed = true;
        const r = await fetch(`/api/video-stream/finish?token=${encodeURIComponent(streamToken)}&prefixLen=${finalPrefix.byteLength}`, {
          method: 'POST',
          body: new Blob([finalPrefix, moovBytes])
        });
        const d = await r.json();
        if (!d.ok) {
          const err = new Error(d.error || '封装成品视频失败');
          if (d.locked) err.locked = true;
          if (d.path) err.lockedPath = d.path;
          throw err;
        }
        return d;
      },
      async abort() {
        if (!streamToken || closed) return;
        closed = true;
        const tok = streamToken;
        streamToken = '';
        try {
          await fetch(`/api/video-stream/abort?token=${encodeURIComponent(tok)}`, { method: 'POST' });
        } catch (e) {}
      }
    };
  }

  function setProgress(pct, msg) {
    if ($('exportProgressBox')) $('exportProgressBox').classList.add('show');
    if ($('exportProgressFill')) $('exportProgressFill').style.width = Math.min(100, Math.max(0, pct)).toFixed(1) + '%';
    if ($('exportProgressPct')) $('exportProgressPct').textContent = Math.round(pct) + '%';
    if ($('exportProgressMsg')) $('exportProgressMsg').textContent = msg;
  }

  function beginRenderTask(label = '⚡ 正在渲染…', { fromModal = false } = {}) {
    if (state.exporting) {
      toast('⏳ 已有渲染任务正在进行，如需停止请点下方「⏹ 终止渲染」');
      return false;
    }
    state.exporting = true;
    state.exportCancel = false;
    state.splitSoloKey = null;
    if (state.cornerPinActive) setCornerPinMode(false);
    for (const id of ['btnRunExport', 'btnJyZeroCreditDraft', 'btnJyZeroCreditPack', 'btnChatJyReplaceSelected', 'btnChatJyPushLyrics']) {
      if ($(id)) $(id).disabled = true;
    }
    if (fromModal && $('btnCancelRender')) $('btnCancelRender').style.display = 'inline-flex';
    const bar = $('globalRenderBar');
    if (bar && !fromModal) {
      bar.style.display = 'flex';
      if ($('globalRenderMsg')) $('globalRenderMsg').textContent = label;
      if ($('globalRenderPct')) $('globalRenderPct').textContent = '0%';
      if ($('globalRenderFill')) $('globalRenderFill').style.width = '2%';
      if ($('btnGlobalCancelRender')) {
        $('btnGlobalCancelRender').disabled = false;
        $('btnGlobalCancelRender').textContent = '⏹ 终止渲染';
      }
    }
    return true;
  }

  function updateRenderTask(pct, msg, { toModal = false } = {}) {
    const p = Math.min(100, Math.max(0, Number(pct) || 0));
    if ($('globalRenderFill')) $('globalRenderFill').style.width = p.toFixed(1) + '%';
    if ($('globalRenderPct')) $('globalRenderPct').textContent = Math.round(p) + '%';
    if ($('globalRenderMsg') && msg) $('globalRenderMsg').textContent = msg;
    if (toModal || ($('exportModal') && $('exportModal').classList.contains('open'))) {
      setProgress(p, msg);
    }
  }

  function cancelActiveRender() {
    if (!state.exporting) return;
    state.exportCancel = true;
    if ($('globalRenderMsg')) $('globalRenderMsg').textContent = '⏹ 正在终止渲染并清理临时文件…';
    if ($('btnGlobalCancelRender')) {
      $('btnGlobalCancelRender').disabled = true;
      $('btnGlobalCancelRender').textContent = '终止中…';
    }
    if ($('exportProgressMsg')) $('exportProgressMsg').textContent = '⏹ 正在终止渲染…';
    toast('⏹ 正在终止渲染…');
  }

  function endRenderTask() {
    state.exporting = false;
    state.exportCancel = false;
    if ($('globalRenderBar')) $('globalRenderBar').style.display = 'none';
    if ($('btnCancelRender')) $('btnCancelRender').style.display = 'none';
    if ($('btnGlobalCancelRender')) {
      $('btnGlobalCancelRender').disabled = false;
      $('btnGlobalCancelRender').textContent = '⏹ 终止渲染';
    }
    for (const id of ['btnRunExport', 'btnJyZeroCreditDraft', 'btnJyZeroCreditPack', 'btnChatJyPushLyrics']) {
      if ($(id)) $(id).disabled = false;
    }
    updateLineSelectionUI();
  }

  function formatReuseSummary(batch) {
    if (!batch) return '';
    const reused = Number(batch.reusedCount || 0);
    const rendered = Number(batch.renderedCount != null ? batch.renderedCount : (batch.count - reused));
    if (reused > 0 && rendered === 0) return `⚡ 全部 ${reused} 句秒级复用缓存（0 重渲）`;
    if (reused > 0) return `⚡ 复用 ${reused} 句 · 仅新渲 ${rendered} 句（均速 ${batch.avgFps} fps）`;
    return `GPU 均速 ${batch.avgFps} fps`;
  }

  async function runExport() {
    if (!state.plan || !state.plan.lines.length) {
      toast('请先导入 .lrc 歌词文件！');
      return;
    }
    const draftRoot = ($('inpDraftRoot').value || '').trim();
    const rawName = ($('inpDraftName').value || '动态歌词排版').trim().replace(/[\\/:*?"<>|]/g, '_');
    const ratioTag = formatRatioFileTag(state.config.width, state.config.height);
    const stamp = new Date().toTimeString().slice(0, 8).replace(/:/g, '');
    const draftName = `${rawName}_${ratioTag}_${stamp}`;
    const fps = Number($('selExportFps').value) || 30;
    const overlayFmt = $('selOverlayFmt').value;
    const clipMode = ($('selOverlayClipMode') && $('selOverlayClipMode').value) || 'per_line';
    const needOverlay = state.exportMode === 'overlay' || state.exportMode === 'hybrid';
    const useCache = state.reuseRenderCache !== false;

    if (!beginRenderTask(`🚀 正在导出剪映草稿「${draftName}」…`, { fromModal: true })) return;
    $('btnOpenDraftFolder').style.display = 'none';
    $('exportResultBox').classList.remove('show');

    try {
      let overlayInfo = null;
      let overlayClips = null;
      let downloadedVideoBlob = null;
      let downloadedClipBlobs = [];
      let renderPerfNote = '';
      let overlayFileName = overlayFmt === 'gpu_mp4_screen'
        ? 'kinetic_lyrics_gpu_screen.mp4'
        : overlayFmt === 'gpu_mp4_green'
          ? 'kinetic_lyrics_gpu_green.mp4'
          : overlayFmt === 'mov_alpha'
            ? 'kinetic_lyrics_alpha.mov'
            : 'kinetic_lyrics_screen.webm';

      if (needOverlay) {
        const audioSource = getEffectiveAudioSource();
        const sharedSubdir = makeDraftSubdir('', state.lrcMeta.title || rawName);

        if (clipMode === 'per_line' && overlayFmt !== 'webm_screen') {
          updateRenderTask(2, `⚡ 正在检查已渲染缓存并按「一句一素材」导出（${fps} fps）…`, { toModal: true });
          const batchRes = await renderPerLineClips({
            lineIds: null,
            format: overlayFmt,
            fps,
            // Store/reuse in unified renders/<song>/ when bridge is online so Draft Export, Zero-Credit Draft & Asset Export all share 1 cache + support 0-credit lossless swap!
            target: state.bridgeOnline ? 'renders' : 'blob',
            renderSubdir: sharedSubdir,
            reuseCache: useCache,
            onProgress: (info) => {
              const pct = 2 + (info.overallProgress || 0) * 88;
              const prefix = info.reused ? '⚡ 复用缓存' : '🧩 逐句渲染';
              updateRenderTask(pct, `${prefix} ${info.clipIdx}/${info.clipTotal}${info.reusedCount ? ` (已复用 ${info.reusedCount})` : ''} · ${info.linePreview}…`, { toModal: true });
            }
          });
          overlayClips = batchRes.clips.map(c => ({
            path: c.path || `${(draftRoot || 'D:/JianyingPro Drafts').replace(/\\/g, '/')}/${draftName}/Resources/${c.fileName}`,
            name: c.fileName,
            width: c.width,
            height: c.height,
            duration: c.duration,
            startSec: c.clipStart,
            splitTrackOrder: c.splitTrackOrder || 0,
            splitGroupKey: c.splitKey ? `L${c.lineId}` : '',
            blendMode: c.blendMode === 'screen' ? 'screen' : 'normal'
          }));
          downloadedClipBlobs = batchRes.clips.filter(c => c.blob).map(c => ({ fileName: c.fileName, blob: c.blob }));
          const mb = (batchRes.totalBytes / (1024 * 1024)).toFixed(1);
          renderPerfNote = `🧩 一句一素材（共 <strong>${batchRes.count}</strong> 条独立视频 · ${formatReuseSummary(batchRes)} · ${fps} fps · ${mb} MB）`;
          if (state.bridgeOnline && draftRoot) {
            saveDraftClipsToRegistry('draft:' + draftName, draftName, batchRes.clips);
          }
          clearDirtyLines();
        } else if (overlayFmt === 'gpu_mp4_screen' || overlayFmt === 'gpu_mp4_green' || overlayFmt === 'mov_alpha') {
          const isMov = overlayFmt === 'mov_alpha';
          const isGreen = overlayFmt === 'gpu_mp4_green';
          updateRenderTask(2, isMov ? '🎬 正在准备 32-bit 预乘真透明 .mov…' : '⚡ 正在准备本机 GPU 硬件编码 MP4…', { toModal: true });
          const res = await renderVideoToRendersDir({
            format: overlayFmt,
            fps,
            fileName: overlayFileName,
            renderSubdir: sharedSubdir,
            streamTarget: state.bridgeOnline ? 'renders' : 'blob',
            reuseCache: useCache,
            onProgress: (done, total, t, speedFps, isHw) => {
              const pct = 2 + (done / Math.max(1, total)) * 88;
              const tag = isMov ? '🎬 预乘透明 .mov' : (isHw ? '⚡ GPU 硬件加速' : '🎬 WebCodecs 编码');
              updateRenderTask(pct, `${tag} ${speedFps || '--'} fps · 帧 ${done} / ${total} (${window.KLParser.formatTime(t)})…`, { toModal: true });
            }
          });
          const mb = ((res.bytes || 0) / (1024 * 1024)).toFixed(1);
          const reuseTxt = res.reused ? '⚡ 秒级复用已渲染缓存' : `均速 <strong>${res.avgFps} fps</strong>`;
          renderPerfNote = isMov
            ? `🎬 32-bit 预乘真透明 .mov（${reuseTxt} · ${mb} MB）`
            : `⚡ GPU 硬件 H.264 MP4（${reuseTxt} · ${mb} MB${isGreen ? ' · 绿幕底，进剪映点色度抠图' : ' · 已自动设滤色混合'}）`;

          if (res.path) {
            overlayInfo = {
              path: res.path,
              name: res.fileName,
              width: res.width,
              height: res.height,
              duration: res.duration,
              blendMode: isMov ? 'normal' : (isGreen ? 'normal' : 'screen')
            };
          } else {
            downloadedVideoBlob = res.blob;
            overlayInfo = {
              path: `${(draftRoot || 'D:/JianyingPro Drafts').replace(/\\/g, '/')}/${draftName}/Resources/${overlayFileName}`,
              name: overlayFileName,
              width: res.width,
              height: res.height,
              duration: res.duration,
              blendMode: isMov ? 'normal' : (isGreen ? 'normal' : 'screen')
            };
          }
        } else {
          // Fast black-screen WebM fallback
          updateRenderTask(5, '正在实时录制极速黑底滤色 WebM…', { toModal: true });
          const res = await window.KLMovMuxer.renderFastWebm({
            plan: state.plan,
            audio: audioSource,
            fps,
            blackScreen: true,
            allowBgPanels: state.config.chorusBg,
            isCancelled: () => state.exportCancel,
            onProgress: (done, total, t) => {
              const pct = 5 + (done / total) * 82;
              updateRenderTask(pct, `正在录制动效流 ${done} / ${total} (${window.KLParser.formatTime(t)})…`, { toModal: true });
            }
          });
          if (state.bridgeOnline && draftRoot) {
            updateRenderTask(89, '正在保存 WebM 动效文件到剪映草稿资源夹…', { toModal: true });
            const r = await fetch(`/api/save-resource?root=${encodeURIComponent(draftRoot)}&draft=${encodeURIComponent(draftName)}&file=${encodeURIComponent(overlayFileName)}`, {
              method: 'POST',
              body: res.blob
            });
            const d = await r.json();
            if (!d.ok) throw new Error(d.error || '保存 WebM 失败');
            overlayInfo = {
              path: d.path,
              name: overlayFileName,
              width: state.plan.width,
              height: state.plan.height,
              duration: res.duration,
              blendMode: 'screen'
            };
          } else {
            downloadedVideoBlob = res.blob;
            overlayInfo = {
              path: `${(draftRoot || 'D:/JianyingPro Drafts').replace(/\\/g, '/')}/${draftName}/Resources/${overlayFileName}`,
              name: overlayFileName,
              width: state.plan.width,
              height: state.plan.height,
              duration: res.duration,
              blendMode: 'screen'
            };
          }
        }
      }

      setProgress(93, '正在生成剪映 12.0.0 工程文件 (draft_content.json)…');
      const pkg = window.KLJianying.generateDraftPackage({
        plan: state.plan,
        draftName,
        draftRootPath: draftRoot || 'D:/JianyingPro Drafts',
        exportMode: state.exportMode,
        textGranularity: $('selGranularity').value,
        trackGrouping: $('selTrackGrouping').value,
        keyframeMode: $('selKeyframeMode').value,
        layerScales: {
          bg: Number($('rngLayerBg').value) / 100,
          mid: Number($('rngLayerMid').value) / 100,
          hero: Number($('rngLayerHero').value) / 100,
          accent_note: 1.0
        },
        hideTextInHybrid: $('chkHideTextHybrid').checked,
        fps,
        jyFontScale: Number($('rngJyFontScale').value) / 100,
        enableKeyframes: $('selKeyframeMode').value !== 'static',
        bgVideo: (state.videoFileInfo && state.videoFileInfo.diskPath) ? {
          path: state.videoFileInfo.diskPath,
          name: state.videoFileInfo.name,
          width: state.videoFileInfo.width,
          height: state.videoFileInfo.height,
          duration: state.videoFileInfo.duration
        } : null,
        overlayVideo: overlayInfo,
        overlayClips,
        audioFile: (state.audioFileInfo && state.audioFileInfo.diskPath) ? {
          path: state.audioFileInfo.diskPath,
          name: state.audioFileInfo.name,
          duration: state.audioFileInfo.duration
        } : null
      });

      if (state.bridgeOnline && draftRoot) {
        const r = await fetch('/api/export-draft', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            draftRoot,
            draftName,
            files: pkg.files
          })
        });
        const res = await r.json();
        if (!res.ok) throw new Error(res.error || '写入剪映草稿失败');

        state.lastExportedFolder = res.folder;
        setProgress(100, '导出完成！');
        $('btnOpenDraftFolder').style.display = 'inline-flex';
        $('exportResultBox').innerHTML = `
          <strong>✅ 已成功写入剪映 12.0.0 草稿目录！</strong><br>
          草稿名称：<code>${escapeHtml(draftName)}</code><br>
          保存路径：<code>${escapeHtml(res.folder)}</code><br>
          ${renderPerfNote ? '动效视频：' + renderPerfNote + '<br>' : ''}
          轨道分层：${escapeHtml((pkg.stats.layerTrackSummary || []).join(' · ') || ('共 ' + pkg.stats.totalTrackCount + ' 轨'))}（共 ${pkg.stats.textSegmentCount} 词，画幅 ${pkg.stats.width}×${pkg.stats.height}）<br>
          <strong>剪映 12.0.0 后期微调提示：</strong>重启/刷新剪映首页打开该项目即可；框选单条语义轨可<strong>一键批量换字体/字号</strong>，拖入人物抠像到「底层背景大字轨」上方即可做出人物穿行歌词效果！
        `;
        $('exportResultBox').classList.add('show');
        recordPersistentHistory({ kind: 'export', label: `导出新草稿「${draftName}」` });
        toast('剪映草稿已生成，请打开剪映 12.0.0 查看！');
      } else {
        // Fallback: browser folder picker or direct download
        if (window.showDirectoryPicker) {
          setProgress(96, '请选择您的剪映草稿根目录以直接写入…');
          const rootHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
          const draftHandle = await rootHandle.getDirectoryHandle(draftName, { create: true });
          for (const [fname, content] of Object.entries(pkg.files)) {
            const fh = await draftHandle.getFileHandle(fname, { create: true });
            const w = await fh.createWritable();
            await w.write(content);
            await w.close();
          }
          if (downloadedVideoBlob) {
            const resDir = await draftHandle.getDirectoryHandle('Resources', { create: true });
            const vh = await resDir.getFileHandle(overlayFileName, { create: true });
            const w = await vh.createWritable();
            await w.write(downloadedVideoBlob);
            await w.close();
          } else if (downloadedClipBlobs.length) {
            const resDir = await draftHandle.getDirectoryHandle('Resources', { create: true });
            for (const item of downloadedClipBlobs) {
              const vh = await resDir.getFileHandle(item.fileName, { create: true });
              const w = await vh.createWritable();
              await w.write(item.blob);
              await w.close();
            }
          }
          setProgress(100, '导出完成！');
          $('exportResultBox').innerHTML = `<strong>✅ 已通过浏览器直接写入文件夹：</strong> <code>${escapeHtml(draftName)}</code><br>刷新剪映 12.0.0 即可打开！`;
          $('exportResultBox').classList.add('show');
        } else {
          // Download JSON & video directly
          downloadBlob(new Blob([pkg.files['draft_content.json']], { type: 'application/json' }), `${draftName}_draft_content.json`);
          downloadBlob(new Blob([pkg.files['draft_meta_info.json']], { type: 'application/json' }), `${draftName}_draft_meta_info.json`);
          if (downloadedVideoBlob) downloadBlob(downloadedVideoBlob, overlayFileName);
          setProgress(100, '已触发浏览器文件下载！');
        }
      }
    } catch (e) {
      if (e.message === 'USER_CANCELLED') {
        setProgress(0, '⏹ 已终止渲染（临时文件已清理）');
        toast('⏹ 已终止导出');
      } else {
        setProgress(0, '导出出错：' + e.message);
        toast('导出失败：' + e.message);
      }
    } finally {
      endRenderTask();
    }
  }

  function downloadBlob(blob, filename) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  // ---- Real-Time MCP Live Bus + Direct Local Jianying MCP Control ----
  function buildLiveStudioSnapshot() {
    const a = state.audio;
    const realLines = (state.plan && state.plan.lines ? state.plan.lines : []).filter(l => !l.isBreak && l.text);
    return {
      songTitle: state.lrcMeta.title || 'Untitled',
      artist: state.lrcMeta.artist || '',
      lrcFileName: state.lrcFileName || '',
      lrcSource: state.lrcSource || 'demo',
      lrcOffsetMs: (state.lrcMeta && Number(state.lrcMeta.offsetMs)) || 0,
      userOffsetMs: Number(state.config.offsetMs) || 0,
      width: state.config.width,
      height: state.config.height,
      totalDuration: state.plan ? Number(state.plan.totalDuration.toFixed(2)) : 0,
      currentTime: Number((state.currentTime || 0).toFixed(2)),
      playing: !!state.playing,
      floatMode: !!state.floatMode,
      selectedLineId: state.selectedLineId,
      hasRealAudio: !!(a && !a.synthetic),
      audioDiskPath: (state.audioFileInfo && state.audioFileInfo.diskPath) || '',
      audioMeta: (state.audioFileInfo && state.audioFileInfo.meta) || null,
      coverPalette: state.coverPalette ? {
        accentColor: state.coverPalette.accentColor,
        textColor: state.coverPalette.textColor,
        dominantColor: state.coverPalette.dominantColor,
        swatches: state.coverPalette.swatches,
        sourceFormat: state.coverPalette.sourceFormat
      } : null,
      bpm: getEffectiveTempoInfo().bpm,
      bpmSource: getEffectiveTempoInfo().source,
      goldenBpmZone: getEffectiveTempoInfo().zone,
      bpmCandidates: (a && a.profile && a.profile.bpmCandidates) || [getEffectiveTempoInfo().bpm],
      audioProfile: (a && !a.synthetic && a.profile) ? a.profile : getEffectiveAudioSource().profile,
      config: {
        rhythmZone: state.config.rhythmZone || 'auto',
        targetBpm: Number(state.config.targetBpm) || 0,
        layout: state.config.layout,
        transition: state.config.transition,
        fontPack: state.config.fontPack,
        customFonts: state.config.customFonts,
        fontScale: state.config.fontScale,
        letterSpacingDelta: state.config.letterSpacingDelta,
        fontWeightOverride: state.config.fontWeightOverride,
        accentColor: state.config.accentColor,
        textColor: state.config.textColor,
        camera: state.config.camera,
        camAmount: state.config.camAmount,
        beatSnap: state.config.beatSnap,
        safeVerticalUI: state.config.safeVerticalUI,
        chorusBg: state.config.chorusBg,
        customVisual: state.config.customVisual || null
      },
      customLibrary: {
        layouts: (state.customLibrary.layouts || []).slice(0, 15).map(x => ({ name: x.name, baseLayout: x.baseLayout, motif: x.customVisual && x.customVisual.motif })),
        effects: (state.customLibrary.effects || []).slice(0, 15).map(x => ({ name: x.name, baseTransition: x.baseTransition, motif: x.customVisual && x.customVisual.motif })),
        cameras: (state.customLibrary.cameras || []).slice(0, 15).map(x => ({ name: x.name, camera: x.camera, camAmount: x.camAmount })),
        fontPacks: (state.customLibrary.fontPacks || []).slice(0, 15).map(x => ({ name: x.name, baseFontPack: x.baseFontPack, customFonts: x.customFonts, accentColor: x.accentColor })),
        stylePresets: (state.customLibrary.stylePresets || []).slice(0, 15).map(x => ({ name: x.name, layout: x.layout, transition: x.transition, camera: x.camera, fontPack: x.fontPack }))
      },
      pendingDirectorRequest: state.live.pendingDirectorRequest || null,
      linesCount: realLines.length,
      dirtyLineIds: [...state.dirtyLineIds].sort((a, b) => a - b),
      checkedLineIds: [...state.checkedLineIds].sort((a, b) => a - b),
      linesSummary: realLines.slice(0, 300).map((l, idx) => {
        const nextL = realLines[idx + 1];
        const gapAfter = nextL ? Number(Math.max(0, nextL.t - l.end).toFixed(2)) : 0;
        return {
          id: l.id,
          t: Number(l.t.toFixed(3)),
          end: Number(l.end.toFixed(3)),
          dur: Number(l.dur.toFixed(2)),
          gapAfter,
          hasWordTimes: !!l.hasWordTimes,
          text: l.text,
          secType: l.secType,
          layout: l.layout,
          pacing: l.pacing,
          heroWord: l.heroWord || '',
          layerRole: l.layerRole || 'standard',
          fontRole: l.fontRole || 'auto',
          fontFamily: l.fontFamily || '',
          perspective: l.perspective || null,
          splitExport: l.splitExport || 'none',
          customVisual: l.customVisual || null,
          dirty: state.dirtyLineIds.has(l.id)
        };
      }),
      lastRenderedVideo: state.live.lastRenderedVideo,
      lastPerLineClips: state.live.lastPerLineClips
    };
  }

  async function sendLiveStudioStateNow() {
    if (!state.bridgeOnline) return;
    const rev = state.live.stateRev;
    try {
      await fetch('/api/studio/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildLiveStudioSnapshot())
      });
      state.live.lastPushedRev = rev;
    } catch (e) {}
  }

  function pushLiveStudioState(immediate = false) {
    state.live.stateRev++;
    if (!state.bridgeOnline) return;
    clearTimeout(state.live.pushTimer);
    if (immediate) return sendLiveStudioStateNow();
    state.live.pushTimer = setTimeout(sendLiveStudioStateNow, 200);
  }

  function computeLineClipRange(L, fps = 30) {
    const f = Math.max(1, Number(fps) || 30);
    // Strict LRC start: clip begins right at L.t (enterStart === L.t) and ends cleanly at exitEnd <= L.end!
    const enterStart = (L && L.enterStart != null) ? L.enterStart : (L.t || 0);
    const exitEnd = (L && L.exitEnd != null) ? L.exitEnd : (L.end || 0);
    const clipStart = Math.max(0, Math.ceil(enterStart * f - 1e-6) / f);
    let clipEnd = Math.ceil(exitEnd * f - 1e-6) / f;
    const minFrames = Math.max(3, Math.ceil(0.15 * f));
    if (Math.round((clipEnd - clipStart) * f) < minFrames) {
      clipEnd = clipStart + minFrames / f;
    }
    return {
      clipStart: Number(clipStart.toFixed(6)),
      clipEnd: Number(clipEnd.toFixed(6)),
      duration: Number((clipEnd - clipStart).toFixed(6))
    };
  }

  function formatCompactTimeTag(sec) {
    const s = Math.max(0, sec || 0);
    const m = Math.floor(s / 60);
    const rem = Math.floor(s % 60);
    const cs = Math.floor((s - Math.floor(s)) * 100);
    return `${String(m).padStart(2, '0')}m${String(rem).padStart(2, '0')}s${String(cs).padStart(2, '0')}`;
  }

  function normalizeDraftNameKey(name) {
    return String(name || '').replace(/^[🎬➕✨\s]+/, '').trim();
  }

  function makeDraftSubdir(projectId, projectName) {
    const cleanPName = normalizeDraftNameKey(projectName);
    const isPlaceholder = !cleanPName || /正在读取|未检测到|新建草稿|请选择|加载中/i.test(cleanPName);
    const raw = (projectId && projectId !== '__new__')
      ? ('jy_' + String(projectId).slice(0, 24))
      : ((!isPlaceholder ? cleanPName : '') || state.lrcMeta.title || 'lyrics_clips');
    return raw.replace(/[^A-Za-z0-9_\-\u4e00-\u9fa5]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 42) || 'lyrics_clips';
  }

  // ---- Content-Addressed Render Cache (Zero Redundant Rendering Across Drafts / Packs / Edits!) ----
  const RENDER_ENGINE_VER = 6; // Bumped when canvas/MOV rendering output changes (v6: strict LRC line start & 60fps zero-stutter rendering)

  function hashRenderPayload(str) {
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b1;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= (c + (i & 255));
      h2 = Math.imul(h2, 0x85ebca6b);
    }
    return `kl${RENDER_ENGINE_VER}_${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
  }

  function computeLineRenderSig(L, plan, { format, fps, allowBgPanels, splitKey = '' }) {
    if (!L || !plan) return '';
    const cfg = plan.config || {};
    const round2 = v => Math.round((Number(v) || 0) * 100);
    const range = computeLineClipRange(L, fps);
    const audioKey = (state.audio && !state.audio.synthetic && state.audioFileInfo)
      ? `${state.audioFileInfo.name || ''}|${round2(state.audioFileInfo.duration)}|${state.audio.bpm || 0}`
      : `synth|${getEffectiveTempoInfo().bpm}`;
    const pObj = L.perspective && window.KLRenderer && window.KLRenderer.hasActivePerspective && window.KLRenderer.hasActivePerspective(L.perspective)
      ? {
          p: round2(L.perspective.pitch),
          y: round2(L.perspective.yaw),
          d: round2(L.perspective.depth ?? 55),
          q: Array.isArray(L.perspective.quad) && L.perspective.quad.length === 4
            ? L.perspective.quad.map(pt => [Math.round((Number(pt.x) || 0) * 10000), Math.round((Number(pt.y) || 0) * 10000)])
            : null
        }
      : null;
    const payload = {
      v: RENDER_ENGINE_VER,
      fmt: format,
      fps: Number(fps) || 30,
      w: plan.width,
      h: plan.height,
      bgP: !!allowBgPanels,
      sp: splitKey || '',
      audioKey,
      cs: round2(range.clipStart),
      ce: round2(range.clipEnd),
      g: {
        fp: cfg.fontPack || 'editorial',
        cf: cfg.customFonts || {},
        ls: round2(cfg.letterSpacingDelta),
        fw: cfg.fontWeightOverride || 'auto',
        gl: round2(cfg.glowStrength ?? 1),
        sh: round2(cfg.shadowStrength ?? 1),
        sw: round2(cfg.strokeWidth ?? 0),
        sc: cfg.strokeColor || '#000000',
        vr: !!cfg.videoReadability,
        cam: cfg.camera || 'auto',
        camA: round2(cfg.camAmount ?? 50),
        re: round2(cfg.reactivity ?? 0.65),
        sm: !!cfg.showMetaLabels,
        vs: cfg.vocalSync !== false,
        cv: cfg.customVisual || null
      },
      l: {
        txt: L.text || '',
        brk: !!L.isBreak,
        t: round2(L.t),
        end: round2(L.end),
        es: round2(L.enterStart),
        ee: round2(L.exitEnd),
        si: L.seamIn ? L.seamIn.mode : '',
        so: L.seamOut ? `${L.seamOut.mode}|${round2(L.seamOut.flowDx)}|${round2(L.seamOut.flowDy)}|${round2(L.seamOut.awayDx)}|${round2(L.seamOut.awayDy)}` : '',
        lay: L.layout || '',
        th: L.theme || '',
        pan: L.panel || 'none',
        acc: L.accentColor || '',
        tc: L.textColor || '',
        rot: round2(L.rotateDeg),
        op: round2(L.opacity ?? 1),
        gl: L.glowStrength == null ? null : round2(L.glowStrength),
        sh: L.shadowStrength == null ? null : round2(L.shadowStrength),
        sw: L.strokeWidth == null ? null : round2(L.strokeWidth),
        ls: round2(L.letterSpacing),
        persp: pObj,
        cv: L.customVisual || null,
        u: (L.units || []).map(u => [
          u.text || '', u.font || '', u.fontRole || '', u.customFontFamily || '',
          round2(u.x), round2(u.y), round2(u.fs), round2(u.r), round2(u.op),
          round2(u.t), round2(u.entryDur), u.mods || '', u.fx || '', u.mg ? u.mg.kind : '',
          u.wordColor || '', u.wordWeight || '', round2(u.wordLetterSpacing), round2(u.baseSkewX),
          u.hidden ? 1 : 0, u.wordZ || 0, u.wordEntryStyle || '', u.wordStyle ? JSON.stringify(u.wordStyle) : '',
          u.wordPerspective ? JSON.stringify(u.wordPerspective) : ''
        ]),
        d: (L.decos || []).map(d => [d.type, d.text || '', round2(d.x), round2(d.y), round2(d.w), round2(d.h), round2(d.t), d.colorKind || '', d.isMeta ? 1 : 0]),
        lm: L.showMetaLabels === true ? 1 : (L.showMetaLabels === false ? 0 : -1),
        do: L.decoOverrides && Object.keys(L.decoOverrides).length ? JSON.stringify(L.decoOverrides) : ''
      }
    };
    return hashRenderPayload(JSON.stringify(payload));
  }

  function computeFullRenderSig(plan, opts) {
    if (!plan || !plan.lines) return '';
    const lineSigs = plan.lines.map(L => computeLineRenderSig(L, plan, opts));
    return hashRenderPayload(`FULL|${RENDER_ENGINE_VER}|${opts.format}|${opts.fps}|${Math.round((plan.totalDuration || 0) * 100)}|${lineSigs.join(',')}`);
  }

  async function buildReusableCacheIndex(format, fps) {
    const candidates = new Map(); // sig -> { path, winPath, fileName, bytes, duration, width, height, fps, format, blendMode, updatedAt }
    const addCand = (sig, entry, ts) => {
      if (!sig || !entry) return;
      const p = entry.path || (entry.winPath ? entry.winPath.replace(/\\/g, '/') : '');
      if (!p) return;
      if (entry.format && entry.format !== format) return;
      if (entry.fps && Number(entry.fps) !== Number(fps)) return;
      const prev = candidates.get(sig);
      if (!prev || (ts || 0) >= (prev.updatedAt || 0)) {
        candidates.set(sig, {
          path: p,
          winPath: entry.winPath || p.replace(/\//g, '\\'),
          fileName: entry.fileName || p.split('/').pop(),
          bytes: Number(entry.bytes) || 0,
          duration: Number(entry.duration) || 0,
          width: Number(entry.width) || 0,
          height: Number(entry.height) || 0,
          fps: Number(entry.fps) || Number(fps),
          format: entry.format || format,
          blendMode: entry.blendMode || (format === 'mov_alpha' ? 'normal' : (format === 'gpu_mp4_green' ? 'chroma_green' : 'screen')),
          updatedAt: ts || 0
        });
      }
    };

    // 1. Persisted registry clips across ALL drafts & asset packs
    for (const proj of Object.values(state.live.clipRegistry || {})) {
      if (!proj || !proj.clips) continue;
      for (const c of Object.values(proj.clips)) {
        if (c && c.renderSig) addCand(c.renderSig, c, proj.updatedAt || 1);
      }
    }
    // 2. Current session render cache (includes full-song renders & freshly rendered clips)
    for (const [sig, c] of Object.entries(state.live.renderSigCache || {})) {
      addCand(sig, c, c.updatedAt || Date.now());
    }

    if (!candidates.size || !state.bridgeOnline) return new Map();

    // Batch-verify on disk in ONE fast HTTP call so deleted/moved files never false-hit!
    try {
      const uniquePaths = Array.from(new Set(Array.from(candidates.values()).map(c => c.path)));
      const r = await fetch('/api/renders/check-files', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paths: uniquePaths })
      });
      const d = await r.json();
      const existing = (d && d.ok && d.existing) ? d.existing : {};
      const verified = new Map();
      for (const [sig, c] of candidates.entries()) {
        const norm = c.path.replace(/\\/g, '/').toLowerCase();
        if (existing[norm] > 128) {
          c.bytes = existing[norm];
          verified.set(sig, c);
        }
      }
      return verified;
    } catch (e) {
      return new Map();
    }
  }

  async function copyCachedClipToTarget({ srcPath, target, dir = '', subdir = '', fileName = '', draftRoot = '', draftName = '' }) {
    const r = await fetch('/api/renders/copy-cached', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ srcPath, target, dir, subdir, fileName, draftRoot, draftName })
    });
    const d = await r.json();
    if (!d || !d.ok) throw new Error((d && d.error) || '复用缓存复制失败');
    return d;
  }

  async function loadClipRegistry() {
    if (!state.bridgeOnline) return;
    try {
      const r = await fetch('/api/clip-registry', { cache: 'no-store' });
      const d = await r.json();
      if (d && typeof d === 'object' && !Array.isArray(d)) {
        state.live.clipRegistry = d;
        updateChatJyLinkBadge();
      }
    } catch (e) {}
  }

  async function saveClipRegistry() {
    if (!state.bridgeOnline) return;
    try {
      await fetch('/api/clip-registry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(state.live.clipRegistry || {}, null, 2)
      });
    } catch (e) {}
  }

  function getDraftClipMap(projectId, projectName) {
    const reg = state.live.clipRegistry || {};
    if (projectId && reg[projectId] && reg[projectId].clips) {
      return reg[projectId].clips;
    }
    const cleanName = normalizeDraftNameKey(projectName);
    if (cleanName) {
      if (reg['draft:' + cleanName] && reg['draft:' + cleanName].clips) {
        return reg['draft:' + cleanName].clips;
      }
      for (const entry of Object.values(reg)) {
        if (entry && entry.clips && normalizeDraftNameKey(entry.draftName) === cleanName) {
          return entry.clips;
        }
      }
    }
    return state.live.pushedLineClipMap || {};
  }

  function saveDraftClipsToRegistry(projectId, projectName, clips) {
    const key = (projectId && projectId !== '__new__') ? String(projectId) : ('draft:' + (normalizeDraftNameKey(projectName) || state.lrcMeta.title || 'default'));
    const reg = state.live.clipRegistry || (state.live.clipRegistry = {});
    const existing = reg[key] || {
      projectId: key,
      draftName: normalizeDraftNameKey(projectName) || state.lrcMeta.title || '',
      songTitle: state.lrcMeta.title || '',
      updatedAt: Date.now(),
      clips: {}
    };
    existing.draftName = normalizeDraftNameKey(projectName) || existing.draftName;
    existing.songTitle = state.lrcMeta.title || existing.songTitle;
    existing.updatedAt = Date.now();
    for (const c of clips || []) {
      const rec = {
        lineId: c.lineId,
        lineNum: c.lineNum,
        version: c.version || 1,
        fileName: c.fileName,
        winPath: c.winPath || (c.path ? c.path.replace(/\//g, '\\') : ''),
        path: c.path || '',
        clipStart: c.clipStart,
        clipEnd: c.clipEnd,
        duration: c.duration,
        trackIndex: c.trackIndex,
        width: c.width,
        height: c.height,
        fps: c.fps,
        format: c.format,
        bytes: c.bytes || 0,
        renderSig: c.renderSig || '',
        splitKey: c.splitKey || '',
        splitLabel: c.splitLabel || '',
        text: c.text || ''
      };
      const clipKey = c.splitKey ? `${c.lineId}:${c.splitKey}` : String(c.lineId);
      existing.clips[clipKey] = rec;
      state.live.pushedLineClipMap[clipKey] = rec;
      if (rec.renderSig && rec.path) {
        state.live.renderSigCache[rec.renderSig] = { ...rec, updatedAt: Date.now() };
      }
    }
    reg[key] = existing;
    updateChatJyLinkBadge();
    saveClipRegistry();
  }

  function updateChatJyLinkBadge() {
    const badge = $('chatJyLinkBadge');
    const sel = $('selChatJyDraft');
    if (!badge || !sel) return;
    const pid = sel.value || '';
    const pname = sel.selectedIndex >= 0 ? sel.options[sel.selectedIndex].textContent : '';
    let map = (pid && pid !== '__new__') ? getDraftClipMap(pid, pname) : {};
    if (!Object.keys(map || {}).length && state.live.pushedLineClipMap && Object.keys(state.live.pushedLineClipMap).length) {
      map = state.live.pushedLineClipMap;
    }
    const cnt = Object.keys(map || {}).length;
    if (cnt > 0) {
      badge.textContent = `🟢 已关联 ${cnt} 句`;
      badge.classList.add('linked');
      badge.title = `已持久化关联 ${cnt} 句独立歌词素材，随时可直接「🔒 0积分换源」（100% 保留挪动位置、层级与蒙版）`;
    } else {
      badge.textContent = '未关联';
      badge.classList.remove('linked');
      badge.title = '点「🆓 0积分逐句草稿」或「📂 0积分素材包」后将自动关联本曲全部独立歌词句';
    }
  }

  function makeLineClipFileName(L, seqNum, clipStart, format, fps, version = 1, splitTag = '') {
    const ext = format === 'mov_alpha' ? 'mov' : 'mp4';
    const rawSnippet = (L.isBreak ? 'interlude' : (L.text || 'line'))
      .replace(/[\\/:*?"<>|\s.,!?，。！？、；：'""()（）[\]【】]+/g, '')
      .slice(0, 10) || 'line';
    const numStr = String(seqNum).padStart(2, '0');
    const verStr = `v${Math.max(1, Number(version) || 1)}`;
    const spPart = splitTag ? `_${splitTag}` : '';
    return `KL_L${numStr}_${rawSnippet}${spPart}_${verStr}.${ext}`;
  }

  async function renderVideoToRendersDir({
    format = 'gpu_mp4_screen',
    fps = 30,
    fileName = '',
    renderSubdir = '',
    exportDir = '',
    startTime = 0,
    endTime = null,
    onlyLineId = null,
    unitFilter = null,
    streamTarget = 'renders', // 'renders' | 'folder' | 'draft' | 'inplace' | 'blob'
    inPlaceDestPath = '',
    draftRoot = '',
    draftName = '',
    reuseCache = false,
    onProgress
  }) {
    if (!state.plan || !state.plan.lines.length) throw new Error('当前画布没有歌词，请先载入 .lrc');
    if ((streamTarget === 'renders' || streamTarget === 'inplace' || streamTarget === 'folder') && !state.bridgeOnline) {
      throw new Error('需要本地桥接运行才能输出到本机目录');
    }

    const isMov = format === 'mov_alpha';
    const isGreen = format === 'gpu_mp4_green';
    const ext = isMov ? 'mov' : 'mp4';
    const baseSafe = (fileName || (state.lrcMeta.title || 'kinetic_lyrics') + '_' + format + '_' + fps + 'fps_' + new Date().toTimeString().slice(0, 8).replace(/:/g, ''))
      .replace(/[\\/:*?"<>|\s]+/g, '_')
      .replace(/\.(mp4|mov)$/i, '');
    const outFile = `${baseSafe}.${ext}`;

    // Whole-song cache reuse check (when rendering full video & reuseCache is enabled)
    let fullSig = '';
    if (onlyLineId == null && reuseCache && state.bridgeOnline && streamTarget !== 'inplace' && streamTarget !== 'blob') {
      fullSig = computeFullRenderSig(state.plan, { format, fps, allowBgPanels: state.config.chorusBg });
      const idx = await buildReusableCacheIndex(format, fps);
      const hit = idx.get(fullSig);
      if (hit && hit.path) {
        let finalPath = hit.path;
        let finalBytes = hit.bytes;
        if (streamTarget === 'folder' || streamTarget === 'draft') {
          const copied = await copyCachedClipToTarget({
            srcPath: hit.path,
            target: streamTarget,
            dir: exportDir,
            subdir: renderSubdir,
            fileName: outFile,
            draftRoot,
            draftName
          });
          finalPath = copied.path;
          finalBytes = copied.bytes;
        }
        const reusedInfo = {
          ok: true,
          reused: true,
          inPlace: false,
          backupPath: '',
          path: finalPath,
          winPath: finalPath.replace(/\//g, '\\'),
          fileName: finalPath.split('/').pop(),
          format,
          fps,
          blendMode: isMov ? 'normal' : (isGreen ? 'chroma_green' : 'screen'),
          hardware: true,
          avgFps: 999,
          bytes: finalBytes,
          totalFrames: Math.max(1, Math.ceil((hit.duration || state.plan.totalDuration) * fps)),
          duration: hit.duration || state.plan.totalDuration,
          width: hit.width || (isMov ? state.plan.width : (state.plan.width & ~1)),
          height: hit.height || (isMov ? state.plan.height : (state.plan.height & ~1)),
          renderSig: fullSig,
          blob: null
        };
        if (streamTarget === 'renders') {
          state.live.lastRenderedVideo = reusedInfo;
          pushLiveStudioState();
        }
        return reusedInfo;
      }
    }

    let streamWriter = null;
    if (streamTarget === 'draft' && state.bridgeOnline && draftRoot && draftName) {
      streamWriter = createVideoStreamWriter(`root=${encodeURIComponent(draftRoot)}&draft=${encodeURIComponent(draftName)}&file=${encodeURIComponent(outFile)}`);
    } else if (streamTarget === 'renders' || streamTarget === 'inplace' || streamTarget === 'folder') {
      const qs = streamTarget === 'inplace'
        ? `target=inplace&destPath=${encodeURIComponent(inPlaceDestPath)}`
        : streamTarget === 'folder'
          ? `target=folder&dir=${encodeURIComponent(exportDir)}&file=${encodeURIComponent(outFile)}${renderSubdir ? '&subdir=' + encodeURIComponent(renderSubdir) : ''}`
          : `target=renders&file=${encodeURIComponent(outFile)}${renderSubdir ? '&subdir=' + encodeURIComponent(renderSubdir) : ''}`;
      streamWriter = createVideoStreamWriter(qs);
    }

    const audioSource = getEffectiveAudioSource();
    let res;
    if (isMov) {
      res = await window.KLMovMuxer.renderAlphaMov({
        plan: state.plan,
        audio: audioSource,
        fps,
        startTime,
        endTime,
        onlyLineId,
        unitFilter,
        allowBgPanels: state.config.chorusBg,
        streamWriter,
        isCancelled: () => state.exportCancel,
        onProgress
      });
    } else {
      res = await window.KLGpuEncoder.renderGpuMp4({
        plan: state.plan,
        audio: audioSource,
        fps,
        startTime,
        endTime,
        onlyLineId,
        unitFilter,
        bgStyle: isGreen ? 'green_chroma' : 'black_screen',
        allowBgPanels: state.config.chorusBg,
        streamWriter,
        isCancelled: () => state.exportCancel,
        onProgress
      });
    }

    const outPath = (res.result && res.result.path) ? res.result.path : '';
    const info = {
      ok: true,
      reused: false,
      inPlace: !!(res.result && res.result.inPlace),
      backupPath: (res.result && res.result.backupPath) || '',
      path: outPath,
      winPath: outPath ? outPath.replace(/\//g, '\\') : '',
      fileName: outPath ? outPath.split('/').pop() : outFile,
      format,
      fps,
      blendMode: isMov ? 'normal' : (isGreen ? 'chroma_green' : 'screen'),
      hardware: !!res.hardware,
      avgFps: res.avgFps,
      bytes: res.bytes,
      totalFrames: res.totalFrames || 0,
      duration: Number((res.totalFrames ? (res.totalFrames / fps) : (res.duration || 0)).toFixed(6)),
      width: isMov ? state.plan.width : (state.plan.width & ~1),
      height: isMov ? state.plan.height : (state.plan.height & ~1),
      renderSig: fullSig,
      blob: res.blob || null
    };
    if (onlyLineId == null && outPath) {
      const sigSave = fullSig || computeFullRenderSig(state.plan, { format, fps, allowBgPanels: state.config.chorusBg });
      info.renderSig = sigSave;
      state.live.renderSigCache[sigSave] = { ...info, updatedAt: Date.now() };
    }
    if (onlyLineId == null && streamTarget === 'renders') {
      state.live.lastRenderedVideo = info;
      pushLiveStudioState();
    }
    return info;
  }

  async function renderPerLineClips({
    lineIds = null,
    format = 'gpu_mp4_screen',
    fps = 30,
    target = 'renders', // 'renders' | 'folder' | 'draft' | 'blob'
    exportDir = '',
    renderSubdir = '',
    cleanManualNames = false,
    prevClipMap = null,
    bumpVersion = false,
    draftRoot = '',
    draftName = '',
    reuseCache = state.reuseRenderCache !== false,
    onProgress
  }) {
    const allLines = getRenderableLines();
    if (!allLines.length) throw new Error('当前画布没有可渲染的歌词句');

    const indexMap = new Map(allLines.map((l, i) => [l.id, i]));
    let targetLines;
    if (Array.isArray(lineIds) && lineIds.length) {
      const idSet = new Set(lineIds.map(Number));
      targetLines = allLines.filter(l => idSet.has(l.id));
    } else {
      targetLines = allLines.slice();
    }
    if (!targetLines.length) throw new Error('未找到匹配的目标歌词句');

    // Batch-verify existing rendered clips on disk ONCE before rendering so unchanged lines reuse in 0ms!
    const cacheIndex = (reuseCache && state.bridgeOnline && target !== 'blob' && !bumpVersion)
      ? await buildReusableCacheIndex(format, fps)
      : null;

    // Expand ONLY lines that explicitly opted into per-line splitExport ('layers' | 'chunks');
    // all normal lines stay 1 job (zero extra render time or track clutter!).
    const renderJobs = [];
    for (let i = 0; i < targetLines.length; i++) {
      const L = targetLines[i];
      const globalIdx = indexMap.get(L.id) ?? i;
      const seqNum = globalIdx + 1;
      const splitParts = (L.splitExport && L.splitExport !== 'none' && window.KLRenderer && window.KLRenderer.getLineSplitPlan)
        ? window.KLRenderer.getLineSplitPlan(L, L.splitExport)
        : null;
      if (splitParts && splitParts.length >= 2) {
        for (const part of splitParts) {
          renderJobs.push({ L, globalIdx, seqNum, splitPart: part });
        }
      } else {
        renderJobs.push({ L, globalIdx, seqNum, splitPart: null });
      }
    }

    const clips = [];
    let totalFrames = 0;
    let renderedFrames = 0;
    let totalBytes = 0;
    let reusedCount = 0;
    let renderedCount = 0;
    const wall0 = performance.now();

    for (let i = 0; i < renderJobs.length; i++) {
      if (state.exportCancel) throw new Error('USER_CANCELLED');
      const { L, globalIdx, seqNum, splitPart } = renderJobs[i];
      const splitKey = splitPart ? splitPart.key : '';
      const splitLabel = splitPart ? splitPart.label : '';
      const splitTag = splitPart ? splitPart.shortTag : '';
      const range = computeLineClipRange(L, fps);
      const prevKey = splitKey ? `${L.id}:${splitKey}` : String(L.id);
      const prev = prevClipMap ? (prevClipMap[prevKey] || prevClipMap[L.id] || null) : null;
      const nextVersion = bumpVersion && prev ? ((Number(prev.version) || 1) + 1) : 1;
      const ext = format === 'mov_alpha' ? 'mov' : 'mp4';
      const cleanSnip = (L.isBreak ? '间奏歌名' : (L.text || '台词'))
        .replace(/[\\/:*?"<>|\s.,!?，。！？、；：'""()（）[\]【】]+/g, '')
        .slice(0, 14) || '台词';
      const fileName = cleanManualNames
        ? `${String(seqNum).padStart(2, '0')}_${cleanSnip}${splitLabel ? '_' + splitLabel : ''}.${ext}`
        : makeLineClipFileName(L, seqNum, range.clipStart, format, fps, nextVersion, splitTag);
      const basePreview = (L.isBreak ? '♪ 间奏歌名页' : (L.text || '')).slice(0, 14);
      const linePreview = splitLabel ? `${basePreview}[${splitLabel}]` : basePreview;
      const lineSig = computeLineRenderSig(L, state.plan, { format, fps, allowBgPanels: state.config.chorusBg, splitKey });

      // Check content-addressed render cache hit!
      const cachedHit = cacheIndex ? cacheIndex.get(lineSig) : null;
      if (cachedHit && cachedHit.path) {
        let reusePath = cachedHit.path;
        let reuseBytes = cachedHit.bytes;
        let reuseFileName = cachedHit.fileName;
        // When user explicitly exports to a custom folder (or draft Resources), copy cached file in <5ms instead of re-rendering!
        if (target === 'folder' || target === 'draft') {
          const copied = await copyCachedClipToTarget({
            srcPath: cachedHit.path,
            target,
            dir: exportDir,
            subdir: renderSubdir,
            fileName,
            draftRoot,
            draftName
          });
          reusePath = copied.path;
          reuseBytes = copied.bytes;
          reuseFileName = reusePath.split('/').pop();
        }
        reusedCount++;
        const clipFrames = Math.max(1, Math.ceil(range.duration * fps));
        totalFrames += clipFrames;
        totalBytes += reuseBytes || 0;
        const reusedClip = {
          lineId: L.id,
          lineNum: seqNum,
          version: nextVersion,
          prevFileName: prev ? prev.fileName : '',
          text: (L.isBreak ? '♪ 间奏歌名页' : (L.text || '')) + (splitLabel ? ` [${splitLabel}]` : ''),
          splitKey,
          splitLabel,
          splitTrackOrder: splitPart ? splitPart.trackOrder : 0,
          clipStart: range.clipStart,
          clipEnd: range.clipEnd,
          duration: cachedHit.duration || range.duration,
          trackIndex: splitPart ? (splitPart.trackOrder + 1) : ((globalIdx % 2) + 1),
          path: reusePath,
          winPath: reusePath.replace(/\//g, '\\'),
          fileName: reuseFileName,
          format,
          fps,
          blendMode: cachedHit.blendMode,
          width: cachedHit.width || (format === 'mov_alpha' ? state.plan.width : (state.plan.width & ~1)),
          height: cachedHit.height || (format === 'mov_alpha' ? state.plan.height : (state.plan.height & ~1)),
          avgFps: 999,
          bytes: reuseBytes,
          renderSig: lineSig,
          reused: true,
          blob: null
        };
        clips.push(reusedClip);
        if (onProgress) {
          onProgress({
            clipIdx: i + 1,
            clipTotal: renderJobs.length,
            lineNum: seqNum,
            linePreview,
            frameDone: clipFrames,
            frameTotal: clipFrames,
            speedFps: '缓存复用',
            isHw: true,
            reused: true,
            reusedCount,
            renderedCount,
            overallProgress: (i + 1) / renderJobs.length
          });
        }
        continue;
      }

      const rendered = await renderVideoToRendersDir({
        format,
        fps,
        fileName,
        exportDir,
        renderSubdir,
        startTime: range.clipStart,
        endTime: range.clipEnd,
        onlyLineId: L.id,
        unitFilter: splitPart || null,
        streamTarget: target,
        draftRoot,
        draftName,
        onProgress: (done, total, t, speedFps, isHw) => {
          if (onProgress) {
            const subFrac = total > 0 ? done / total : 1;
            onProgress({
              clipIdx: i + 1,
              clipTotal: renderJobs.length,
              lineNum: seqNum,
              linePreview,
              frameDone: done,
              frameTotal: total,
              speedFps,
              isHw,
              reused: false,
              reusedCount,
              renderedCount,
              overallProgress: (i + subFrac) / renderJobs.length
            });
          }
        }
      });

      const clipFrames = Math.max(1, Math.ceil(range.duration * fps));
      totalFrames += clipFrames;
      renderedFrames += clipFrames;
      totalBytes += rendered.bytes || 0;
      renderedCount++;

      const newClip = {
        lineId: L.id,
        lineNum: seqNum,
        version: nextVersion,
        prevFileName: prev ? prev.fileName : '',
        text: (L.isBreak ? '♪ 间奏歌名页' : (L.text || '')) + (splitLabel ? ` [${splitLabel}]` : ''),
        splitKey,
        splitLabel,
        splitTrackOrder: splitPart ? splitPart.trackOrder : 0,
        clipStart: range.clipStart,
        clipEnd: range.clipEnd,
        duration: rendered.duration || range.duration,
        trackIndex: splitPart ? (splitPart.trackOrder + 1) : ((globalIdx % 2) + 1),
        path: rendered.path,
        winPath: rendered.winPath,
        fileName: rendered.fileName,
        format,
        fps,
        blendMode: rendered.blendMode,
        width: rendered.width,
        height: rendered.height,
        avgFps: rendered.avgFps,
        bytes: rendered.bytes,
        renderSig: lineSig,
        reused: false,
        blob: rendered.blob || null
      };
      clips.push(newClip);
      if (newClip.path && lineSig) {
        state.live.renderSigCache[lineSig] = { ...newClip, updatedAt: Date.now() };
      }
    }

    const elapsedSec = Math.max(0.05, (performance.now() - wall0) / 1000);
    const out = {
      ok: true,
      perLine: true,
      format,
      fps,
      count: clips.length,
      reusedCount,
      renderedCount,
      avgFps: renderedFrames > 0 ? Math.round(renderedFrames / elapsedSec) : 999,
      totalBytes,
      clips
    };
    if (target === 'renders') {
      state.live.lastPerLineClips = {
        format,
        fps,
        count: clips.length,
        reusedCount,
        renderedCount,
        avgFps: out.avgFps,
        clips: clips.map(c => ({
          lineId: c.lineId,
          lineNum: c.lineNum,
          version: c.version,
          text: c.text,
          clipStart: c.clipStart,
          clipEnd: c.clipEnd,
          trackIndex: c.trackIndex,
          fileName: c.fileName,
          winPath: c.winPath,
          blendMode: c.blendMode,
          reused: !!c.reused
        }))
      };
      pushLiveStudioState();
    }
    return out;
  }

  /**
   * Mode 2: Physical In-Place Lossless Media Swap (0 Jianying credits, 100% preserves moved timeline position, track/layer, masks, keyframes & effects!)
   */
  async function replaceClipsInPlaceLossless({ projectId, projectName, lineIds, format = 'gpu_mp4_screen', fps = 30, onStatus }) {
    if (!state.bridgeOnline) throw new Error('物理无损换源需要本地桥接运行');
    const allLines = getRenderableLines();
    const indexMap = new Map(allLines.map((l, i) => [l.id, i]));
    const regMap = getDraftClipMap(projectId, projectName);
    const idSet = new Set((lineIds || []).map(Number));
    const targetLines = allLines.filter(l => idSet.has(l.id));
    if (!targetLines.length) throw new Error('未找到匹配的目标歌词句');

    const missingNums = [];
    const workItems = [];
    for (const L of targetLines) {
      const seqNum = (indexMap.get(L.id) ?? 0) + 1;
      const splitParts = (L.splitExport && L.splitExport !== 'none' && window.KLRenderer && window.KLRenderer.getLineSplitPlan)
        ? window.KLRenderer.getLineSplitPlan(L, L.splitExport)
        : null;
      if (splitParts && splitParts.length >= 2) {
        for (const part of splitParts) {
          const reg = regMap[`${L.id}:${part.key}`] || null;
          if (!reg || !reg.winPath) missingNums.push(`#${seqNum}[${part.label}]`);
          else workItems.push({ L, seqNum, reg, splitPart: part });
        }
      } else {
        const reg = regMap[String(L.id)] || regMap[L.id] || null;
        if (!reg || !reg.winPath) {
          missingNums.push('#' + seqNum);
        } else {
          workItems.push({ L, seqNum, reg, splitPart: null });
        }
      }
    }
    if (missingNums.length) {
      throw new Error(`以下句子/拆层尚未关联到本机稳定素材路径（${missingNums.join('、')}）。请先点「🆓 0积分逐句草稿」或「📂 0积分素材包」生成一次，即可永久支持 0 积分物理无损换源！`);
    }

    const swapped = [];
    const warnings = [];
    let totalFrames = 0;
    const wall0 = performance.now();

    for (let i = 0; i < workItems.length; i++) {
      if (state.exportCancel) throw new Error('USER_CANCELLED');
      const { L, seqNum, reg, splitPart } = workItems[i];
      const splitKey = splitPart ? splitPart.key : '';
      const splitLabel = splitPart ? splitPart.label : '';
      const range = computeLineClipRange(L, fps);
      // Strictly preserve container format (.mp4 vs .mov) to match Jianying's stored material metadata!
      const isRegMov = /\.mov$/i.test(reg.winPath);
      const effFormat = isRegMov ? 'mov_alpha' : (format === 'mov_alpha' ? (reg.format || 'gpu_mp4_screen') : format);
      const newW = isRegMov ? state.plan.width : (state.plan.width & ~1);
      const newH = isRegMov ? state.plan.height : (state.plan.height & ~1);

      if (reg.duration && Math.abs(range.duration - reg.duration) > 0.25) {
        warnings.push(`第${seqNum}句时长由 ${reg.duration}s 变为 ${range.duration}s`);
      }
      if ((reg.width && reg.width !== newW) || (reg.height && reg.height !== newH)) {
        warnings.push(`第${seqNum}句画幅由 ${reg.width}×${reg.height} 变为 ${newW}×${newH}`);
      }

      try {
        const rendered = await renderVideoToRendersDir({
          format: effFormat,
          fps,
          fileName: reg.fileName,
          startTime: range.clipStart,
          endTime: range.clipEnd,
          onlyLineId: L.id,
          unitFilter: splitPart || null,
          streamTarget: 'inplace',
          inPlaceDestPath: reg.winPath,
          onProgress: (done, total, t, spd) => {
            if (onStatus) {
              const pct = 5 + ((i + (total > 0 ? done / total : 1)) / workItems.length) * 90;
              onStatus(pct, `🔒 物理无损换源 ${i + 1}/${workItems.length} (${spd || '--'} fps · ${fps}fps) · 第${seqNum}句${splitLabel ? `[${splitLabel}]` : ''}…`);
            }
          }
        });
        totalFrames += Math.max(1, Math.ceil(range.duration * fps));
        swapped.push({
          ...reg,
          splitKey,
          splitLabel,
          duration: rendered.duration || range.duration,
          width: rendered.width,
          height: rendered.height,
          fps,
          format: effFormat,
          bytes: rendered.bytes,
          renderSig: computeLineRenderSig(L, state.plan, { format: effFormat, fps, allowBgPanels: state.config.chorusBg, splitKey }),
          backupPath: rendered.backupPath || '',
          text: (L.isBreak ? '♪ 间奏歌名页' : (L.text || '')) + (splitLabel ? ` [${splitLabel}]` : '')
        });
      } catch (err) {
        if (err && err.locked) {
          return {
            ok: false,
            locked: true,
            lockedLineNum: seqNum,
            lockedFile: reg.fileName,
            lockedPath: reg.winPath,
            swappedSoFar: swapped,
            error: err.message
          };
        }
        throw err;
      }
    }

    const elapsedSec = Math.max(0.05, (performance.now() - wall0) / 1000);
    saveDraftClipsToRegistry(projectId, projectName, swapped);
    clearDirtyLines(swapped.map(c => c.lineId));
    if (onStatus) onStatus(100, `🔒 已完成 ${swapped.length} 句物理无损换源！`);
    return {
      ok: true,
      inPlace: true,
      fps,
      count: swapped.length,
      avgFps: Math.round(totalFrames / elapsedSec),
      swapped,
      swappedPaths: swapped.map(c => c.winPath),
      warnings
    };
  }

  function chunkArray(arr, maxLen = 10) {
    const out = [];
    for (let i = 0; i < arr.length; i += maxLen) {
      out.push(arr.slice(i, i + maxLen));
    }
    return out;
  }

  function buildJyClipsBatchPrompt({ clips, batchIdx, totalBatches, mode = 'insert', format = 'gpu_mp4_screen', fps = 30, prevClipMap = {} }) {
    const isMov = format === 'mov_alpha';
    const isGreen = format === 'gpu_mp4_green';
    const blendShort = isMov
      ? '32-bit真透明MOV，无需混合模式'
      : isGreen
        ? '纯绿幕底，全部开启色度抠图去绿底'
        : '纯黑底霓虹字，混合模式保持「滤色」(Screen)';

    const lines = [];
    if (mode === 'replace') {
      lines.push(`【按原素材名原地替换 ${clips.length} 句动态歌词（保留用户挪动后的时间位置与轨道层级）${totalBatches > 1 ? ` · 第 ${batchIdx + 1}/${totalBatches} 批` : ''}】`);
      lines.push(`⚠️ 重要规则：用户可能已在剪映时间线中手动挪动了以下歌词片段的时间位置、调整了轨道层级或添加了缩放/蒙版/特效！`);
      lines.push(`请勿按原始歌词时间点去删除或新建！请在整个时间线的所有视频/画中画轨道中，优先按「原素材文件名」精准找到对应片段，直接原地替换该片段的视频素材源为新素材（若需替换片段，严格放在旧片段当前所在的轨道层级和当前起始时间点，完整保留其当前位置、轨道层级、缩放位移、混合模式与特效，切勿挪回旧时间，其余未列出的素材完全不动；${blendShort}，${fps}fps）：`);
    } else {
      lines.push(`【一句一素材插入动态歌词${totalBatches > 1 ? ` · 第 ${batchIdx + 1}/${totalBatches} 批，共 ${totalBatches} 批` : ''}】`);
      lines.push(`⚠️ 防主轨吸附与联动错位铁律：严禁将任何歌词素材放到主视频轨（主轨保持原样不动）；请先确保不触发主轨磁吸或轨道联动偏移，所有歌词必须放在主轨上方的独立画中画轨（歌词轨1/轨2交替），严格按每句标明的绝对时间轴起点 [start] 精确定位并保留句间空隙，严禁自动前移吸附或首尾顺延拼接！`);
      lines.push(`请将附带的 ${clips.length} 条独立单句动态歌词素材分别作为独立画中画片段摆放，不要合并成整条，全部占满画布不裁切，${blendShort}（${fps}fps）：`);
    }

    for (const c of clips) {
      const startStr = window.KLParser.formatTime(c.clipStart);
      const endStr = window.KLParser.formatTime(c.clipEnd);
      const shortTxt = (c.text || '').replace(/\s+/g, ' ').slice(0, 12);
      if (mode === 'replace') {
        const prev = prevClipMap ? (prevClipMap[String(c.lineId)] || prevClipMap[c.lineId] || null) : null;
        const oldName = c.prevFileName || (prev && prev.fileName) || '';
        if (oldName) {
          lines.push(`- 第${c.lineNum}句 | 按原素材名找:${oldName} → 原地替换为:${c.fileName}（保当前轨与时间；初插参考${startStr}）| 词:${shortTxt}`);
        } else {
          lines.push(`- 第${c.lineNum}句 | 查找含L${String(c.lineNum).padStart(2, '0')}或对应歌词「${shortTxt}」的现有片段 → 原地替换为:${c.fileName}（参考${startStr}~${endStr}，若已挪动以剪映当前位置层级为准）`);
        }
      } else {
        lines.push(`- 第${c.lineNum}句 [${startStr}~${endStr}] 歌词轨${c.trackIndex} | 文件:${c.fileName} | 词:${shortTxt}`);
      }
    }

    let prompt = lines.join('\n');
    // Strict Jianying MCP maxLength (2999 chars) safety guard
    if (prompt.length > 2900) {
      prompt = prompt.slice(0, 2890) + '…';
    }
    return prompt;
  }

  async function reportMcpCommandResult(id, ok, result, error) {
    try {
      await fetch('/api/studio/command-result', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, ok, result: result || null, error: error || null })
      });
    } catch (e) {}
  }

  async function handleIncomingMcpCommand(cmd) {
    const id = cmd.id || '';
    const type = cmd.type || '';
    const p = cmd.payload || {};
    try {
      if (type === 'apply_lyrics_design') {
        const cleanPatch = window.KLDirector.normalizeChatPatch(p.patch);
        let before = null;
        if (cleanPatch) before = applyChatPatch(cleanPatch, { pushUndo: true });
        if (state.live.pendingDirectorRequest) {
          state.live.pendingDirectorRequest = null;
          updateAgPendingUI();
        }
        ensureWelcomeChat();
        state.chat.messages.push({
          id: 'mcp_' + Date.now(),
          role: 'assistant',
          senderLabel: '⚡ Antigravity 实时直连',
          timeStr: new Date().toTimeString().slice(0, 5),
          text: p.reply || '已通过实时 MCP 将新的字体与排版方案同步到当前画布！',
          badges: Array.isArray(p.badges) ? p.badges : ['⚡ MCP 实时生效'],
          patch: cleanPatch,
          applied: !!cleanPatch,
          snapshotBefore: before
        });
        renderChatMessages();
        if (Array.isArray(p.suggestions) && p.suggestions.length) renderQuickChips(p.suggestions);
        toast('⚡ Antigravity 已实时更新歌词画布！');
        pushLiveStudioState();
        return await reportMcpCommandResult(id, true, {
          applied: !!cleanPatch,
          fontPack: state.config.fontPack,
          customFonts: state.config.customFonts,
          customVisual: state.config.customVisual || null,
          accentColor: state.config.accentColor,
          linesCount: state.plan ? state.plan.lines.length : 0
        });
      }

      if (type === 'load_lyrics_file') {
        const r = await fetch('/api/local-text', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: p.path })
        });
        const d = await r.json();
        if (!d.ok) throw new Error(d.error || '读取歌词文件失败');
        loadLrcContent(d.text, d.name);
        pushLiveStudioState();
        return await reportMcpCommandResult(id, true, {
          name: d.name,
          title: state.lrcMeta.title,
          linesCount: state.lines.filter(l => l.text).length
        });
      }

      if (type === 'load_media_file') {
        const r = await fetch('/api/allow-media', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: p.path })
        });
        const d = await r.json();
        if (!d.ok) throw new Error(d.error || '读取音视频失败');
        const streamUrl = '/api/local-media?path=' + encodeURIComponent(d.path);
        if (p.kind === 'audio') {
          const resp = await fetch(streamUrl);
          const buf = await resp.arrayBuffer();
          await handleAudioBuffer(buf, d.name, streamUrl, d.path, { autoRecognizeLyrics: false });
        } else {
          await attachVideoPreview(streamUrl, d.name, d.path);
        }
        pushLiveStudioState();
        return await reportMcpCommandResult(id, true, {
          kind: p.kind,
          name: d.name,
          bpm: state.audio ? state.audio.bpm : 118,
          audioProfile: state.audio ? state.audio.profile : null
        });
      }

      if (type === 'control_preview') {
        if (p.action === 'play' && !state.playing) togglePlay();
        else if (p.action === 'pause' && state.playing) togglePlay();
        else if (p.action === 'seek' && Number.isFinite(Number(p.timeSec))) seekTo(Number(p.timeSec));
        else if (p.action === 'ratio' && p.width && p.height) {
          state.config.width = Number(p.width);
          state.config.height = Number(p.height);
          for (const b of $('ratioGroup').children) {
            b.classList.toggle('active', Number(b.dataset.w) === state.config.width && Number(b.dataset.h) === state.config.height);
          }
          replanOnly();
        } else if (p.action === 'float_mode') {
          await setFloatCompanionMode(p.enabled !== false, true);
        }
        pushLiveStudioState();
        return await reportMcpCommandResult(id, true, {
          width: state.config.width,
          height: state.config.height,
          currentTime: state.currentTime,
          playing: state.playing,
          floatMode: state.floatMode
        });
      }

      if (type === 'render_lyrics_video') {
        const fmt = p.format || 'gpu_mp4_screen';
        const fps = Number(p.fps || 30);
        const wantLineIds = Array.isArray(p.lineIds) && p.lineIds.length ? p.lineIds.map(Number).filter(Number.isFinite) : null;
        const wantPerLine = !!p.perLine || !!wantLineIds;

        if (!beginRenderTask(`⚡ Antigravity 渲染动态歌词（${fps} fps）…`)) {
          return await reportMcpCommandResult(id, false, null, '当前已有渲染任务正在运行');
        }
        try {
          if (wantPerLine) {
            toast(`⚡ Antigravity 正在按「一句一素材」GPU 渲染（${fps} fps）…`);
            const batch = await renderPerLineClips({
              lineIds: wantLineIds,
              format: fmt,
              fps,
              target: 'renders',
              renderSubdir: makeDraftSubdir('', state.lrcMeta.title || 'lyrics_clips'),
              onProgress: (info) => {
                const txt = `${info.reused ? '⚡ 复用' : '🧩 渲染'} ${info.clipIdx}/${info.clipTotal} (${info.speedFps || '--'} · ${fps}fps)…`;
                updateRenderTask(5 + (info.overallProgress || 0) * 92, txt);
                if ($('chatStatusHint')) $('chatStatusHint').textContent = txt;
              }
            });
            if ($('chatStatusHint')) $('chatStatusHint').textContent = 'Enter 发送 · Shift+Enter 换行';
            toast(`✅ 逐句渲染完成：共 ${batch.count} 条（${formatReuseSummary(batch)}）！`);
            return await reportMcpCommandResult(id, true, {
              ok: true,
              perLine: true,
              format: batch.format,
              fps: batch.fps,
              count: batch.count,
              reusedCount: batch.reusedCount,
              renderedCount: batch.renderedCount,
              avgFps: batch.avgFps,
              totalBytes: batch.totalBytes,
              clips: batch.clips.map(c => ({
                lineId: c.lineId,
                lineNum: c.lineNum,
                text: c.text,
                clipStart: c.clipStart,
                clipEnd: c.clipEnd,
                duration: c.duration,
                trackIndex: c.trackIndex,
                fileName: c.fileName,
                winPath: c.winPath,
                blendMode: c.blendMode,
                reused: !!c.reused
              }))
            });
          }

          toast(`⚡ Antigravity 正在调用 GPU 渲染动态歌词视频（${fps} fps）…`);
          const out = await renderVideoToRendersDir({
            format: fmt,
            fps,
            fileName: p.fileName || '',
            reuseCache: state.reuseRenderCache !== false,
            onProgress: (done, total, t, spd) => {
              const txt = `⚡ GPU 渲染中 ${done}/${total} (${spd || '--'} fps · ${fps}fps)…`;
              updateRenderTask(5 + (done / Math.max(1, total)) * 92, txt);
              if ($('chatStatusHint')) $('chatStatusHint').textContent = txt;
            }
          });
          if ($('chatStatusHint')) $('chatStatusHint').textContent = 'Enter 发送 · Shift+Enter 换行';
          toast(out.reused ? '⚡ 秒级复用已渲染整曲视频！' : `✅ GPU 渲染完成（${out.avgFps} fps）！`);
          return await reportMcpCommandResult(id, true, out);
        } finally {
          endRenderTask();
        }
      }

      if (type === 'export_jianying_draft') {
        if (p.draftName) $('inpDraftName').value = p.draftName;
        if (p.mode) state.exportMode = p.mode;
        if (p.overlayFormat && $('selOverlayFmt')) $('selOverlayFmt').value = p.overlayFormat;
        if (p.clipMode && $('selOverlayClipMode')) $('selOverlayClipMode').value = p.clipMode;
        if (p.trackGrouping && $('selTrackGrouping')) $('selTrackGrouping').value = p.trackGrouping;
        if (p.keyframeMode && $('selKeyframeMode')) $('selKeyframeMode').value = p.keyframeMode;
        if (p.fps && $('selExportFps')) $('selExportFps').value = String(p.fps);
        updateExportModalUI();
        await runExport();
        return await reportMcpCommandResult(id, true, { folder: state.lastExportedFolder });
      }

      await reportMcpCommandResult(id, false, null, '未知实时指令: ' + type);
    } catch (err) {
      await reportMcpCommandResult(id, false, null, err && err.message ? err.message : String(err));
    }
  }

  let _bumpLivePollFast = null;
  function bumpLiveCommandBusFast() {
    if (typeof _bumpLivePollFast === 'function') _bumpLivePollFast();
  }

  function startLiveCommandBus() {
    if (state.live.pollTimer) {
      clearTimeout(state.live.pollTimer);
      state.live.pollTimer = null;
    }
    if (state.live.pollWorker) {
      try { state.live.pollWorker.terminate(); } catch (e) {}
      state.live.pollWorker = null;
    }
    let busy = false;
    let seqSynced = false;
    let lastActivityTs = Date.now();
    let lastHeartbeatTs = 0;

    const getPollIntervalMs = () => {
      if (state.live.pendingDirectorRequest || (Date.now() - lastActivityTs < 20000)) return 450;
      if (document.hidden) return 2500;
      return 1200;
    };

    const scheduleNext = (delayMs) => {
      if (state.live.pollTimer) clearTimeout(state.live.pollTimer);
      state.live.pollTimer = setTimeout(pollTick, delayMs != null ? delayMs : getPollIntervalMs());
    };

    _bumpLivePollFast = () => {
      lastActivityTs = Date.now();
      if (!busy) scheduleNext(120);
    };

    const pollTick = async () => {
      if (!state.bridgeOnline) {
        scheduleNext(3000);
        return;
      }
      const now = Date.now();
      // Only push snapshot when THIS tab's state actually changed, OR keepalive heartbeat when tab is VISIBLE
      // (prevents an idle/hidden background tab sitting on demo lyrics from overwriting the active tab!)
      const hasLocalChange = state.live.stateRev !== state.live.lastPushedRev;
      const shouldHeartbeat = !document.hidden && (now - lastHeartbeatTs >= 30000);
      if (hasLocalChange || shouldHeartbeat) {
        lastHeartbeatTs = now;
        sendLiveStudioStateNow();
      }
      if (busy) {
        scheduleNext();
        return;
      }
      busy = true;
      try {
        if (!seqSynced) {
          const initR = await fetch('/api/studio/commands?since=9999999', { cache: 'no-store' });
          const initD = await initR.json();
          if (initD && initD.ok && Number.isFinite(Number(initD.seq))) {
            state.live.cmdSeq = Number(initD.seq);
          }
          seqSynced = true;
          lastHeartbeatTs = Date.now();
          await sendLiveStudioStateNow();
          return;
        }
        const r = await fetch(`/api/studio/commands?since=${state.live.cmdSeq}`, { cache: 'no-store' });
        const d = await r.json();
        if (d && d.ok && Array.isArray(d.commands) && d.commands.length) {
          lastActivityTs = Date.now();
          for (const cmd of d.commands) {
            if (cmd.seq > state.live.cmdSeq) state.live.cmdSeq = cmd.seq;
            await handleIncomingMcpCommand(cmd);
          }
        }
      } catch (e) {} finally {
        busy = false;
        scheduleNext();
      }
    };

    if (!state.live._visBound) {
      state.live._visBound = true;
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && typeof _bumpLivePollFast === 'function') _bumpLivePollFast();
      });
    }
    pollTick();
  }

  // ---- Direct Local Jianying MCP Actions (Real-Time Draft List, Split Screen, Insert Lyrics, Edit) ----
  async function refreshJyProjects(silent = false) {
    if (!state.bridgeOnline) return;
    const sels = [$('selChatJyDraft')].filter(Boolean);
    if (!silent) {
      for (const s of sels) s.innerHTML = '<option value="">正在连接本机剪映 MCP…</option>';
    }
    try {
      const r = await fetch('/api/jy/projects?pageSize=20&kind=editor', { cache: 'no-store' });
      const d = await r.json();
      const projects = (d && d.data && Array.isArray(d.data.projects)) ? d.data.projects : [];
      state.live.jyProjects = projects;
      for (const s of sels) {
        const prev = s.value;
        s.innerHTML = '';
        if (!projects.length) {
          const o = document.createElement('option');
          o.value = '__new__';
          o.textContent = '✨ 新建剪映多轨草稿';
          s.appendChild(o);
        } else {
          for (const p of projects) {
            const o = document.createElement('option');
            o.value = p.project_id;
            o.textContent = `🎬 ${p.draft_name || p.project_id}`;
            s.appendChild(o);
          }
          const oNew = document.createElement('option');
          oNew.value = '__new__';
          oNew.textContent = '➕ 新建剪映草稿并制作';
          s.appendChild(oNew);
          if (prev && [...s.options].some(o => o.value === prev)) s.value = prev;
        }
      }
      if (!silent) toast(`✅ 已实时同步本机剪映 ${projects.length} 个最近草稿`);
      updateChatJyLinkBadge();
    } catch (e) {
      for (const s of sels) s.innerHTML = '<option value="">连接剪映 MCP 失败（请确认已安装剪映）</option>';
    }
  }

  async function pollJyTaskToBubble(taskId, msgObj, onUpdate) {
    let cursor = undefined;
    let syncToken = undefined;
    for (let i = 0; i < 120; i++) {
      const qs = new URLSearchParams({ kind: 'editor', taskId });
      if (cursor !== undefined) qs.set('cursor', String(cursor));
      if (syncToken) qs.set('syncToken', syncToken);
      const r = await fetch('/api/jy/task?' + qs.toString(), { cache: 'no-store' });
      const d = await r.json();
      const data = d && d.data ? d.data : {};
      const status = data.status || data.taskStatus || '';
      if (data.nextCursor !== undefined) cursor = data.nextCursor;
      if (data.syncToken) syncToken = data.syncToken;

      const replyTxt = data.lastMessage || data.answer || data.summary || '';
      if (onUpdate) onUpdate(status, replyTxt, data);

      if (['completed', 'failed', 'cancelled', 'canceled'].includes(String(status).toLowerCase())) {
        return { status, replyTxt, data };
      }
      const waitMs = Math.max(1500, Math.min(8000, Number((data.heartbeat && data.heartbeat.pollAfterMs) || 2500)));
      await new Promise(res => setTimeout(res, waitMs));
    }
    return { status: 'timeout', replyTxt: '剪映仍在后台处理，请在剪映专业版窗口查看实时进度。', data: {} };
  }

  async function pushLyricsToLiveJianying({
    projectId,
    projectName,
    format = 'gpu_mp4_screen',
    fps = 30,
    clipMode = 'per_line', // 'per_line' | 'full'
    mode = 'insert',       // 'insert' | 'replace'
    lineIds = null,
    fromChat = false,
    onStatus = null
  }) {
    if (!state.plan || !state.plan.lines.length) { toast('请先载入 .lrc 歌词！'); return; }
    if (!state.bridgeOnline) { toast('请通过「启动剪映歌词排版插件.bat」启动以开启实时插入'); return; }

    const effectivePerLine = mode === 'replace' || clipMode === 'per_line';
    const isGreen = format === 'gpu_mp4_green';
    const isMov = format === 'mov_alpha';
    const progMsg = (pct, txt) => {
      if (!fromChat) setProgress(pct, txt);
      else if ($('chatStatusHint')) $('chatStatusHint').textContent = txt;
      if (onStatus) onStatus(pct, txt);
    };

    try {
      state.exportCancel = false;
      const hostConversationId = 'kl_studio_' + String((projectId && projectId !== '__new__') ? projectId : ('new_' + Date.now())).replace(/[^A-Za-z0-9_-]/g, '_');

      if (!effectivePerLine) {
        // ---- Full Single-Video Mode ----
        progMsg(5, `⚡ 第 1/2 步：正在检查缓存并准备整曲动态歌词（${fps} fps）…`);
        const rendered = await renderVideoToRendersDir({
          format,
          fps,
          reuseCache: state.reuseRenderCache !== false,
          onProgress: (done, total, t, spd) => {
            const pct = 5 + (done / total) * 55;
            progMsg(pct, `⚡ GPU 渲染整曲 ${done}/${total} (${spd || '--'} fps · ${fps}fps)…`);
          }
        });

        progMsg(65, `✂️ 第 2/2 步：正在通过剪映 MCP 实时插入「${projectName || '当前剪映草稿'}」…`);
        const blendInstr = isMov
          ? `这是一条带 32-bit 透明通道的动态歌词 .mov 视频（${fps}fps），请把它作为画中画直接叠加到主视频轨道最上方（从时间线 00:00 开始对齐，占满画面不裁切）。`
          : isGreen
            ? `这是一条纯绿幕底动态歌词视频（${fps}fps），请把它作为画中画叠加到主视频轨道最上方（从 00:00 对齐占满画面），并开启色度抠图去除绿色背景。`
            : `这是一条纯黑底霓虹发光动态歌词视频（${fps}fps），请把它作为画中画直接叠加到主视频轨道最上方（从时间线 00:00 开始对齐，占满画面），并将该视频片段的混合模式设为「滤色」(Screen) 使其黑底透明叠加。`;

        const subResp = await fetch('/api/jy/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: 'editor',
            projectId: (projectId && projectId !== '__new__') ? projectId : undefined,
            hostConversationId,
            draftName: state.lrcMeta.title || '动态歌词MV',
            user_request: blendInstr,
            attachments: [{ path: rendered.winPath, name: rendered.fileName }]
          })
        });
        const subData = await subResp.json();
        if (!subData.ok) throw new Error(subData.error || (subData.rawText || '提交剪映 MCP 失败'));

        const payload = subData.data || {};
        const taskId = payload.taskId || payload.task_id || '';
        let done = { status: 'submitted', replyTxt: subData.rawText || '' };
        if (taskId) {
          progMsg(78, '⏳ 剪映多轨 Agent 正在将歌词轨道写入时间线…');
          done = await pollJyTaskToBubble(taskId, null, (st) => {
            progMsg(86, `⏳ 剪映执行中 (${st || 'running'})…`);
          });
        }
        clearDirtyLines();
        progMsg(100, '✅ 已实时插入剪映时间线！');
        toast(`✅ 动态歌词（${fps} fps）已实时插入剪映草稿「${projectName || '当前工程'}」！`);
        if (!fromChat) {
          $('exportResultBox').innerHTML = `
            <strong>⚡ 已实时插入剪映时间线（整曲单条 · ${fps} fps）！</strong><br>
            目标草稿：<code>${escapeHtml(projectName || projectId || '新建草稿')}</code><br>
            GPU 渲染：<strong>${rendered.avgFps} fps</strong> · <code>${escapeHtml(rendered.winPath)}</code><br>
            剪映回执：${escapeHtml(done.replyTxt || done.status || '已完成')}
          `;
          $('exportResultBox').classList.add('show');
        }
        return { perLine: false, mode, fps, format, rendered, done };
      }

      // ---- Per-Line Individual Clips Mode (Insert All OR Selective Replace Modified/Checked Lines!) ----
      const targetIds = (Array.isArray(lineIds) && lineIds.length) ? lineIds : null;
      const actionLabel = mode === 'replace' ? '按名原地替换' : '插入';
      const prevMap = getDraftClipMap(projectId, projectName);
      const renderSubdir = makeDraftSubdir(projectId, projectName);
      progMsg(4, `🧩 第 1/2 步：正在按「一句一素材」渲染（${fps} fps）…`);

      const batchRender = await renderPerLineClips({
        lineIds: targetIds,
        format,
        fps,
        target: 'renders',
        renderSubdir,
        prevClipMap: prevMap,
        bumpVersion: mode === 'replace',
        reuseCache: state.reuseRenderCache !== false,
        onProgress: (info) => {
          const pct = 4 + (info.overallProgress || 0) * 56;
          progMsg(pct, `${info.reused ? '⚡ 复用缓存' : '🧩 GPU 渲染'} ${info.clipIdx}/${info.clipTotal}${info.reusedCount ? ` (已复用 ${info.reusedCount})` : ''} · ${info.linePreview}…`);
        }
      });

      const batches = chunkArray(batchRender.clips, 10); // Strictly <= 10 attachments per Jianying MCP call!
      let activeProjectId = (projectId && projectId !== '__new__') ? projectId : undefined;
      const batchReceipts = [];

      for (let bi = 0; bi < batches.length; bi++) {
        if (state.exportCancel) throw new Error('USER_CANCELLED');
        const chunk = batches[bi];
        const basePct = 62 + (bi / batches.length) * 35;
        progMsg(basePct, `✂️ 第 2/2 步：正在向剪映提交第 ${bi + 1}/${batches.length} 批（本批 ${chunk.length} 句）…`);

        const promptText = buildJyClipsBatchPrompt({
          clips: chunk,
          batchIdx: bi,
          totalBatches: batches.length,
          mode,
          format,
          fps,
          prevClipMap: prevMap
        });

        const attachments = chunk.map(c => ({ path: c.winPath, name: c.fileName }));
        const subResp = await fetch('/api/jy/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: 'editor',
            projectId: activeProjectId,
            hostConversationId,
            draftName: state.lrcMeta.title || '动态歌词MV',
            user_request: promptText,
            attachments
          })
        });
        const subData = await subResp.json();
        if (!subData.ok) throw new Error(subData.error || (subData.rawText || `第 ${bi + 1} 批提交剪映 MCP 失败`));

        const payload = subData.data || {};
        if (!activeProjectId && (payload.projectId || payload.project_id)) {
          activeProjectId = payload.projectId || payload.project_id;
        }
        const taskId = payload.taskId || payload.task_id || '';
        let done = { status: 'submitted', replyTxt: subData.rawText || '' };
        if (taskId) {
          done = await pollJyTaskToBubble(taskId, null, (st) => {
            progMsg(basePct + 18 / batches.length, `⏳ 剪映正在${actionLabel}第 ${bi + 1}/${batches.length} 批 (${st || 'running'})…`);
          });
          if (!activeProjectId && done.data && (done.data.projectId || done.data.project_id)) {
            activeProjectId = done.data.projectId || done.data.project_id;
          }
          if (['failed', 'cancelled', 'canceled'].includes(String(done.status).toLowerCase())) {
            throw new Error(`第 ${bi + 1}/${batches.length} 批剪映执行未完成 (${done.status})：${done.replyTxt || ''}`);
          }
        }

        // Persist exact clip IDs & paths into _clip_registry.json for future name-anchored & lossless replacements!
        saveDraftClipsToRegistry(activeProjectId || projectId, projectName, chunk);
        clearDirtyLines(chunk.map(c => c.lineId));
        batchReceipts.push({ batch: bi + 1, count: chunk.length, status: done.status, replyTxt: done.replyTxt });
      }

      progMsg(100, `✅ 已完成${actionLabel} ${batchRender.count} 句独立歌词素材！`);
      toast(`✅ 已成功${actionLabel} ${batchRender.count} 句独立素材（${fps} fps）到剪映草稿！`);
      const lastReply = batchReceipts.map(b => b.replyTxt).filter(Boolean).slice(-1)[0] || '全部批次已完成';
      if (!fromChat) {
        $('exportResultBox').innerHTML = `
          <strong>⚡ 已按「一句一素材」${actionLabel}到剪映时间线（${fps} fps）！</strong><br>
          目标草稿：<code>${escapeHtml(projectName || activeProjectId || '新建草稿')}</code><br>
          独立素材：共 <strong>${batchRender.count} 句</strong>（分 ${batches.length} 批提交，每批 ≤10 句 · 均速 <strong>${batchRender.avgFps} fps</strong>）<br>
          剪映回执：${escapeHtml(lastReply)}
        `;
        $('exportResultBox').classList.add('show');
      }
      return {
        perLine: true,
        mode,
        fps,
        format,
        batchRender,
        batchesCount: batches.length,
        batchReceipts,
        done: { status: 'completed', replyTxt: lastReply }
      };
    } catch (e) {
      if (e.message !== 'USER_CANCELLED') {
        progMsg(0, '实时操作失败：' + e.message);
        toast('实时操作剪映失败：' + e.message);
      }
      throw e;
    }
  }

  /**
   * 0-Credit Pure Local Per-Line Jianying 12.0.0 Draft Generator (0 Jianying Credits!)
   * Renders clips into stable renders/<key>/KL_L01_..._v1.mp4 so they stay permanently linked
   * for 0-credit Physical In-Place Lossless Swap even after Ctrl+A -> Ctrl+C -> Ctrl+V into any existing MV draft!
   */
  async function runZeroCreditLyricsDraft() {
    if (!state.plan || !state.plan.lines.length) { toast('请先载入音乐或 .lrc 歌词！'); return; }
    if (!state.bridgeOnline) { toast('请使用「启动剪映歌词排版插件.bat」启动以启用 0 积分一键生成草稿'); return; }
    const draftRoot = ($('inpDraftRoot') && $('inpDraftRoot').value.trim()) || state.draftRoot || '';
    if (!draftRoot) { toast('未检测到剪映草稿根目录，请点右上角「🚀 导出新草稿」先选定目录'); return; }

    const fps = Number(($('selChatJyFps') && $('selChatJyFps').value) || 30);
    const format = ($('selChatJyFmt') && $('selChatJyFmt').value) || 'gpu_mp4_screen';
    const clipMode = ($('selChatJyClipMode') && $('selChatJyClipMode').value) || 'per_line';
    const fmtLabel = format === 'mov_alpha' ? '真透明 MOV' : (format === 'gpu_mp4_green' ? 'GPU 绿幕 MP4' : 'GPU 黑底滤色 MP4');
    const isMov = format === 'mov_alpha';
    const isGreen = format === 'gpu_mp4_green';
    const blendMode = isMov ? 'normal' : (isGreen ? 'chroma_green' : 'screen');

    const sel = $('selChatJyDraft');
    const selectedProjectId = sel && sel.value && sel.value !== '__new__' ? sel.value : '';
    const selectedProjectName = (selectedProjectId && sel && sel.selectedIndex >= 0) ? sel.options[sel.selectedIndex].textContent : '';

    const cleanSong = (state.lrcMeta.title || '动态歌词').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 26) || '动态歌词';
    const tsTag = new Date().toTimeString().slice(0, 5).replace(':', '');
    const draftName = `KL_0积分歌词_${cleanSong}_${tsTag}`;
    const renderSubdir = makeDraftSubdir(selectedProjectId, selectedProjectName || cleanSong);

    if (!beginRenderTask(`🆓 正在准备 0 积分逐句草稿「${draftName}」…`)) return;

    ensureWelcomeChat();
    const statusMsg = {
      id: 'jy_free_draft_' + Date.now(),
      role: 'assistant',
      senderLabel: '🆓 0积分逐句草稿（纯本地免费）',
      timeStr: new Date().toTimeString().slice(0, 5),
      text: `⏳ 正在以 **${fps} fps · ${fmtLabel}** 检查已渲染缓存并生成 0 积分剪映草稿 \`${draftName}\`…`,
      badges: ['🆓 0 剪映积分', `🎞️ ${fps} fps`, clipMode === 'per_line' ? '🧩 一句一素材' : '🎞️ 整曲单条']
    };
    state.chat.messages.push(statusMsg);
    renderChatMessages();

    try {
      let overlayVideo = null;
      let overlayClips = null;
      let renderedClips = [];
      let avgFps = 0;
      let reuseNote = '';
      const useCache = state.reuseRenderCache !== false;

      if (clipMode === 'per_line') {
        const batch = await renderPerLineClips({
          format,
          fps,
          target: 'renders',
          renderSubdir,
          reuseCache: useCache,
          onProgress: (info) => {
            const prefix = info.reused ? '⚡ 复用缓存' : '🆓 GPU 渲染';
            const hintTxt = `${prefix} ${info.clipIdx}/${info.clipTotal}${info.reusedCount ? ` (已复用 ${info.reusedCount})` : ''} · ${info.linePreview}…`;
            updateRenderTask(4 + (info.overallProgress || 0) * 88, hintTxt);
            if ($('chatStatusHint')) $('chatStatusHint').textContent = hintTxt;
            if (info.clipIdx === 1 || info.clipIdx === info.clipTotal || info.clipIdx % 3 === 0) {
              statusMsg.text = `⏳ ${hintTxt}`;
              updateChatMessageText(statusMsg);
            }
          }
        });
        renderedClips = batch.clips;
        avgFps = batch.avgFps;
        reuseNote = formatReuseSummary(batch);
        overlayClips = batch.clips.map(c => ({
          path: c.path, // Stable path under renders/<key>/ so Ctrl+C/V keeps lossless swap link forever!
          name: c.fileName,
          width: c.width,
          height: c.height,
          duration: c.duration,
          startSec: c.clipStart,
          splitTrackOrder: c.splitTrackOrder || 0,
          splitGroupKey: c.splitKey ? `L${c.lineId}` : '',
          blendMode
        }));
      } else {
        const single = await renderVideoToRendersDir({
          format,
          fps,
          renderSubdir,
          fileName: `KL_Full_${cleanSong}_v1.${isMov ? 'mov' : 'mp4'}`,
          reuseCache: useCache,
          onProgress: (done, total, t, spd) => {
            const hintTxt = `🆓 GPU 渲染整曲 ${done}/${total} (${spd || '--'} fps)…`;
            updateRenderTask(4 + (done / Math.max(1, total)) * 88, hintTxt);
            if ($('chatStatusHint')) $('chatStatusHint').textContent = hintTxt;
          }
        });
        avgFps = single.avgFps;
        reuseNote = single.reused ? '⚡ 秒级复用已渲染整曲视频' : `GPU 均速 ${single.avgFps} fps`;
        overlayVideo = {
          path: single.path,
          name: single.fileName,
          width: single.width,
          height: single.height,
          duration: single.duration || state.plan.totalDuration,
          blendMode
        };
      }

      updateRenderTask(95, '📝 正在写入剪映 12.0.0 草稿工程…');

      const pkg = window.KLJianying.generateDraftPackage({
        plan: state.plan,
        draftName,
        draftRootPath: draftRoot,
        exportMode: 'overlay',
        fps,
        bgVideo: (state.videoFileInfo && state.videoFileInfo.diskPath) ? {
          path: state.videoFileInfo.diskPath,
          name: state.videoFileInfo.name,
          width: state.videoFileInfo.width,
          height: state.videoFileInfo.height,
          duration: state.videoFileInfo.duration
        } : null,
        overlayVideo,
        overlayClips,
        audioFile: (state.audioFileInfo && state.audioFileInfo.diskPath) ? {
          path: state.audioFileInfo.diskPath,
          name: state.audioFileInfo.name,
          duration: state.audioFileInfo.duration
        } : null
      });

      const resp = await fetch('/api/export-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ draftRoot, draftName, files: pkg.files })
      });
      const res = await resp.json();
      if (!res.ok) throw new Error(res.error || '写入剪映草稿失败');

      state.lastExportedFolder = res.folder;
      const rendersFolder = renderedClips.length
        ? renderedClips[0].path.replace(/\/[^/]+$/, '')
        : (overlayVideo ? overlayVideo.path.replace(/\/[^/]+$/, '') : res.folder);

      if (renderedClips.length) {
        // Register under BOTH the newly generated draft AND currently selected MV draft for instant 0-credit lossless swap!
        saveDraftClipsToRegistry('draft:' + draftName, draftName, renderedClips);
        if (selectedProjectId) {
          saveDraftClipsToRegistry(selectedProjectId, selectedProjectName, renderedClips);
        }
        clearDirtyLines(renderedClips.map(c => c.lineId));
      }

      const mvHint = selectedProjectId
        ? `\n- **零错位保护已开启**：草稿已自动关闭「主轨磁吸 (\`maintrack_adsorb: false\`)」并在主轨垫入 \`00:00.00\` 全程黑底锚点，所有逐句歌词均在独立画中画轨，打开绝不吸附错位！\n- **并入你已有 MV 草稿「${normalizeDraftNameKey(selectedProjectName)}」（0 积分防错位推荐做法）**：\n  1. **最稳方式**：直接在剪映打开本草稿 \`${draftName}\`，把你的 MV 视频拖到最底层主轨替换掉那条黑底占位即可（零偏移）！\n  2. **若要复制到已有 MV 草稿**：先在目标 MV 草稿时间线左上角把 **「主轨磁吸」和「自动联动」点灭**，再从本草稿连同 \`00:00\` 黑底锚点一起 \`Ctrl+A\` → \`Ctrl+C\` → 回到 MV 草稿 \`00:00\` 处 \`Ctrl+V\`，最后删掉黑底锚点即可 100% 毫秒对齐！`
        : `\n- **零错位保护已开启**：草稿已自动关闭「主轨磁吸」并在主轨垫入 \`00:00.00\` 全程黑底占位，所有逐句歌词都在上方独立画中画轨，打开绝不吸附错位！\n- **叠加你的 MV**：直接打开 \`${draftName}\` 把 MV 拖到主轨替换黑底占位；或先在目标 MV 草稿关闭「主轨磁吸/联动」后，全选连同黑底锚点从 \`00:00\` 复制粘贴再删黑底占位即可！`;

      statusMsg.text = [
        `✅ **0 积分逐句歌词草稿已生成（消耗 0 剪映积分）！**`,
        `- 草稿名称：\`${draftName}\`（${renderedClips.length ? `共 **${renderedClips.length} 句**交替双画中画轨` : '整曲单条'} · **${fps} fps** · ${reuseNote || `GPU 均速 **${avgFps} fps**`}）`,
        `- 稳定素材目录：\`${rendersFolder}\`（直接挂载，不重复占空间）`,
        mvHint,
        `- **后续单句修改**：无论你在剪映把某句挪到哪里或换了层级，改完点 **「🔒 0积分换源」** 即可 0 积分原位更新画面！`
      ].join('\n');
      statusMsg.zeroCreditActions = {
        draftFolder: res.folder,
        rendersFolder,
        draftName
      };
      renderChatMessages();
      recordPersistentHistory({ kind: 'export', label: `0积分逐句草稿「${draftName}」`, note: `${fps}fps · ${renderedClips.length || 1}条素材` });
      toast(`🆓 已生成 0 积分逐句草稿「${draftName}」！`);
      refreshJyProjects(true);
    } catch (e) {
      if (e.message === 'USER_CANCELLED') {
        statusMsg.text = '⏹ **已手动终止渲染**（未完成的临时文件已自动清理，已渲染完成的句子已自动保留到缓存，下次直接复用）。';
        renderChatMessages();
        toast('⏹ 已终止 0 积分草稿渲染');
      } else {
        statusMsg.text = `❌ 0 积分草稿生成失败：\`${e.message}\``;
        renderChatMessages();
        toast('0 积分草稿生成失败：' + e.message);
      }
    } finally {
      if ($('chatStatusHint')) $('chatStatusHint').textContent = 'Enter 发送 · Shift+Enter 换行';
      endRenderTask();
    }
  }

  function cloneConfigSnapshot() {
    return typeof structuredClone === 'function'
      ? structuredClone(state.config)
      : JSON.parse(JSON.stringify(state.config));
  }

  function applyDirectorBlueprint(bp, label, { styleOnly = false } = {}) {
    if (!styleOnly) state.directorBlueprint = bp;

    if (bp.global) {
      if (bp.global.rhythmZone) state.config.rhythmZone = bp.global.rhythmZone;
      if (bp.global.targetBpm != null) state.config.targetBpm = Number(bp.global.targetBpm) || 0;
      if (bp.global.layout) state.config.layout = bp.global.layout;
      if (bp.global.transition) state.config.transition = bp.global.transition;
      state.config.accentColor = bp.global.accentColor || state.config.accentColor;
      state.config.textColor = bp.global.textColor || state.config.textColor;
      state.config.fontPack = bp.global.fontPack || state.config.fontPack;
      state.config.camera = bp.global.camera || state.config.camera;
      state.config.camAmount = bp.global.camAmount ?? state.config.camAmount;
      state.config.beatSnap = bp.global.beatSnap !== false;
      if (typeof bp.global.chorusBg === 'boolean') state.config.chorusBg = bp.global.chorusBg;
      if (typeof bp.global.safeVerticalUI === 'boolean') state.config.safeVerticalUI = bp.global.safeVerticalUI;
      if (bp.global.chaos != null) state.config.chaos = bp.global.chaos;
      if (bp.global.fontScale != null) state.config.fontScale = bp.global.fontScale;
      if (bp.global.fontWeightOverride) state.config.fontWeightOverride = bp.global.fontWeightOverride;
      if (bp.global.letterSpacingDelta != null) state.config.letterSpacingDelta = bp.global.letterSpacingDelta;
      if (bp.global.glowStrength != null) state.config.glowStrength = bp.global.glowStrength;
      if (bp.global.strokeWidth != null) state.config.strokeWidth = bp.global.strokeWidth;
      if (bp.global.strokeColor) state.config.strokeColor = bp.global.strokeColor;
      if (bp.global.shadowStrength != null) state.config.shadowStrength = bp.global.shadowStrength;
      if (bp.global.customFonts) {
        state.config.customFonts = { ...state.config.customFonts, ...bp.global.customFonts };
      }
      if ('customVisual' in bp.global) {
        state.config.customVisual = bp.global.customVisual;
      }
      syncAllControlsFromConfig();
    }

    if (!styleOnly) {
      const newOv = {};
      for (const [idStr, item] of Object.entries(bp.linesMap || {})) {
        const id = Number(idStr);
        const prev = state.config.overrides[id] || {};
        newOv[id] = {
          ...prev,
          secType: item.secType || prev.secType,
          layout: item.layout || 'auto',
          transition: item.transition || 'auto',
          pacing: item.pacing || 'normal',
          heroWord: item.heroWord || '',
          layerRole: item.layerRole || 'standard',
          fontRole: item.fontRole || 'auto',
          fontFamily: item.fontFamily != null ? item.fontFamily : (prev.fontFamily || ''),
          scale: item.scale || 1.0,
          xOffset: item.xOffset || 0.0,
          yOffset: item.yOffset || 0.0,
          letterSpacing: item.letterSpacing || 0,
          lineSpacing: item.lineSpacing || 1.0,
          wrapRows: item.wrapRows || 0,
          wrapAlign: item.wrapAlign || 'auto',
          rotateDeg: item.rotateDeg || 0,
          opacity: item.opacity != null ? item.opacity : 1.0,
          glowStrength: item.glowStrength !== undefined ? item.glowStrength : prev.glowStrength,
          strokeWidth: item.strokeWidth !== undefined ? item.strokeWidth : prev.strokeWidth,
          shadowStrength: item.shadowStrength !== undefined ? item.shadowStrength : prev.shadowStrength,
          accent: item.accent || undefined,
          beatSnap: item.beatSnap,
          directorNote: item.directorNote || '',
          customVisual: item.customVisual !== undefined ? item.customVisual : prev.customVisual,
          words: item.words ? JSON.parse(JSON.stringify(item.words)) : (prev.words || undefined)
        };
      }
      state.config.overrides = newOv;
    }

    replanOnly();
    markAllLinesDirty();
    updateChatContextBar();
    recordSessionStep(styleOnly ? `套用蓝图风格：${label || bp.songTitle || '蓝图'}` : `载入蓝图：${label || bp.songTitle || '蓝图'}`);
    recordPersistentHistory({ kind: 'style', label: styleOnly ? `套用蓝图风格「${label || bp.songTitle || '蓝图'}」` : `载入蓝图「${label || bp.songTitle || '蓝图'}」` });
    updateUndoBtn();
    toast(styleOnly
      ? `🎨 已套用蓝图全局风格：${label || bp.songTitle || 'AI 风格'}（保留当前歌曲歌词）`
      : `✨ 已完整载入蓝图：${label || bp.songTitle || 'AI 导演方案'}（共 ${bp.lines.length} 句）！`);
  }

  function applyChatPatch(patch) {
    if (!patch) return false;
    const before = cloneConfigSnapshot();

    let touchedGlobal = false;
    if (patch.global) {
      const g = patch.global;
      const gKeys = Object.keys(g).filter(k => g[k] !== undefined && g[k] !== null);
      if (gKeys.length) touchedGlobal = true;
      if (g.rhythmZone) state.config.rhythmZone = g.rhythmZone;
      if (g.targetBpm != null) state.config.targetBpm = Number(g.targetBpm) || 0;
      if (g.layout) state.config.layout = g.layout;
      if (g.transition) state.config.transition = g.transition;
      if (g.accentColor) state.config.accentColor = g.accentColor;
      if (g.textColor) state.config.textColor = g.textColor;
      if (g.fontPack) state.config.fontPack = g.fontPack;
      if (g.camera) state.config.camera = g.camera;
      if (g.camAmount != null) state.config.camAmount = g.camAmount;
      if (typeof g.beatSnap === 'boolean') state.config.beatSnap = g.beatSnap;
      if (typeof g.chorusBg === 'boolean') state.config.chorusBg = g.chorusBg;
      if (typeof g.safeVerticalUI === 'boolean') state.config.safeVerticalUI = g.safeVerticalUI;
      if (g.fontScale != null) state.config.fontScale = g.fontScale;
      if (g.chaos != null) state.config.chaos = g.chaos;
      if (g.letterSpacingDelta != null) state.config.letterSpacingDelta = g.letterSpacingDelta;
      if (g.glowStrength != null) state.config.glowStrength = g.glowStrength;
      if (g.strokeWidth != null) state.config.strokeWidth = g.strokeWidth;
      if (g.shadowStrength != null) state.config.shadowStrength = g.shadowStrength;
      if (g.fontWeightOverride) state.config.fontWeightOverride = g.fontWeightOverride;
      if (g.customFonts) {
        state.config.customFonts = { ...(state.config.customFonts || {}), ...g.customFonts };
      }
      if ('customVisual' in g) {
        const cv = g.customVisual;
        state.config.customVisual = (cv && cv.motif && cv.motif !== 'none') ? cv : null;
        if (!state.config.customVisual) {
          for (const id of Object.keys(state.config.overrides || {})) {
            if (state.config.overrides[id] && 'customVisual' in state.config.overrides[id]) {
              delete state.config.overrides[id].customVisual;
            }
          }
        }
        touchedGlobal = true;
      }
      if (g.layout && window.KLLayout.isLetterboxLayout && window.KLLayout.isLetterboxLayout(g.layout) && !(Array.isArray(patch.lines) && patch.lines.length)) {
        for (const id of Object.keys(state.config.overrides || {})) {
          const ov = state.config.overrides[id];
          if (!ov) continue;
          if (ov.layout && !window.KLLayout.isLetterboxLayout(ov.layout)) delete ov.layout;
          if (g.transition) delete ov.transition;
          delete ov.xOffset;
          delete ov.yOffset;
          delete ov.rotateDeg;
        }
      }
      syncAllControlsFromConfig();
    }

    let singleEditedId = null;
    const editedLineIds = [];
    if (Array.isArray(patch.lines) && patch.lines.length) {
      for (const item of patch.lines) {
        const id = Number(item.id);
        const prev = state.config.overrides[id] || {};
        const merged = { ...prev };
        for (const k of ['secType', 'layout', 'transition', 'pacing', 'heroWord', 'layerRole', 'fontRole', 'fontFamily', 'scale', 'xOffset', 'yOffset', 'letterSpacing', 'lineSpacing', 'wrapRows', 'wrapAlign', 'rotateDeg', 'opacity', 'accent', 'beatSnap', 'directorNote']) {
          if (item[k] !== undefined && item[k] !== null) merged[k] = item[k];
        }
        if ('customVisual' in item) merged.customVisual = item.customVisual;
        state.config.overrides[id] = merged;
        if (Number.isFinite(id)) editedLineIds.push(id);
      }
      if (patch.lines.length === 1) singleEditedId = Number(patch.lines[0].id);
    }

    replanOnly();
    if (touchedGlobal) markAllLinesDirty();
    else if (editedLineIds.length) markLinesDirty(editedLineIds);
    updateChatContextBar();
    recordSessionStep(singleEditedId != null ? `AI 修改第 ${singleEditedId + 1} 句` : 'AI 导演设计更新');
    recordPersistentHistory({ kind: 'ai', label: singleEditedId != null ? `AI 微调第 ${singleEditedId + 1} 句` : 'AI 导演 6 维设计方案' });
    updateUndoBtn();

    // If user tweaked one specific line, jump playhead straight to it so they see it live!
    if (singleEditedId != null && state.plan) {
      const target = state.plan.lines.find(l => l.id === singleEditedId);
      if (target) {
        state.selectedLineId = target.id;
        seekTo(target.t + Math.min(0.65, target.dur * 0.45));
        highlightSelectedListItem();
        updateInspector();
      }
    }
    return before;
  }

  function undoLastChatStep(specificSnapshot) {
    if (!specificSnapshot) {
      undoStep();
      return;
    }
    state.config = typeof structuredClone === 'function'
      ? structuredClone(specificSnapshot)
      : JSON.parse(JSON.stringify(specificSnapshot));
    syncAllControlsFromConfig();
    replanOnly();
    markAllLinesDirty();
    updateChatContextBar();
    recordSessionStep('撤销 AI 方案');
    updateUndoBtn();
    toast('↩️ 已恢复到应用该方案前的状态');
  }

  function updateUndoBtn() {
    const canUndo = state.history.cursor > 0;
    const show = canUndo ? 'inline-flex' : 'none';
    const btn = $('btnUndoChat');
    if (btn) btn.style.display = show;
    const btnQ = $('btnUndoQuick');
    if (btnQ) btnQ.style.display = show;
    updateHistoryTabBadge();
  }

  function runSongAwareShuffle(mode = 'layout_only') {
    if (!state.lines.length) {
      toast('请先载入音乐或 .lrc 歌词！');
      return;
    }

    const pick = window.KLDirector.pickSongAwareShuffle({
      lines: state.lines,
      audio: state.audio,
      config: state.config,
      mode
    });
    Object.assign(state.config, pick.changes);
    // Clear per-line layout/transition locks so shuffled choreography applies cleanly across the song (preserve text edits!)
    for (const id of Object.keys(state.config.overrides || {})) {
      const ov = state.config.overrides[id];
      if (!ov) continue;
      delete ov.layout;
      delete ov.transition;
    }
    syncAllControlsFromConfig();
    for (const x of $('presetRow').children) x.classList.remove('active');
    replanOnly();
    markAllLinesDirty();
    updateChatContextBar();
    recordSessionStep(`智能随机：${pick.label}`);
    updateUndoBtn();
    toast(`🎲 ${pick.label}（不满意可点 ↩️ 撤销）`);
  }

  function shuffleSelectedLine() {
    if (state.selectedLineId == null || !state.plan) return;
    const L = state.plan.lines.find(x => x.id === state.selectedLineId);
    if (!L || L.isBreak) return;
    const mood = window.KLDirector.detectSongMood({ lines: state.lines, audio: state.audio });
    const pool = window.KLLayout.getCompatibleLayoutsForLine(L, mood.id);
    if (!pool.length) return;
    const cands = pool.filter(x => x !== L.layout);
    const nextLay = (cands.length ? cands : pool)[Math.floor(Math.random() * (cands.length ? cands.length : pool.length))];
    setLineOverride({ layout: nextLay });
    recordSessionStep(`第 ${L.id + 1} 句换版式：${nextLay}`);
    updateUndoBtn();
    const layObj = window.KLLayout.LAYOUT_OPTIONS.find(x => x.value === nextLay);
    toast(`🎲 第 ${L.id + 1} 句已按「${mood.label}」换版式：${layObj ? layObj.label.replace(/\s*\(.*\)/, '') : nextLay}`);
  }

  function shuffleSelectedLineStyle() {
    if (state.selectedLineId == null || !state.plan) return;
    const L = state.plan.lines.find(x => x.id === state.selectedLineId);
    if (!L || L.isBreak) return;
    const res = window.KLDirector.pickSingleLineStyleShuffle({
      line: L,
      lines: state.lines,
      audio: state.audio,
      config: state.config
    });
    setLineOverride(res.patch);
    recordSessionStep(`第 ${L.id + 1} 句抽风格：${res.patch.layout}`);
    updateUndoBtn();
    const layObj = window.KLLayout.LAYOUT_OPTIONS.find(x => x.value === res.patch.layout);
    const motifHint = res.patch.customVisual ? ` + ${res.patch.customVisual.motif}` : '';
    toast(`🎨 第 ${L.id + 1} 句已按「${res.mood.label}」抽配：${layObj ? layObj.label.replace(/\s*\(.*\)/, '') : res.patch.layout}${motifHint}`);
  }

  function updateAgPendingUI() {
    const box = $('agPendingBox');
    const txt = $('agPendingText');
    const st = $('agSyncStatus');
    const req = state.live.pendingDirectorRequest;
    if (!box || !txt) return;
    if (req) {
      box.style.display = 'flex';
      txt.textContent = `🟣 待反重力实时响应：${req.modeLabel}${req.scope === 'line' ? `（第 ${req.targetLineNum} 句）` : ''}`;
      if (st) st.textContent = '🟣 已将请求写入实时 MCP 状态，去 Antigravity 主对话框粘贴 1 句话（Ctrl+V）即可让反重力直推画布！';
    } else {
      box.style.display = 'none';
      if (st) st.textContent = '🟢 实时 MCP 通道已就绪：点左侧「⚡ 反重力搭配一套 / 🧠 反重力识别设计」（或单句微调区按钮），或直接在 Antigravity 对话里说即可实时驱动画布！';
    }
  }

  async function triggerAntigravityDirector(mode) {
    if (!state.lines.length) {
      toast('请先载入音乐或 .lrc 歌词！');
      return;
    }
    const isLine = mode === 'ag_line_curate' || mode === 'ag_line_original';
    const isOriginal = mode === 'ag_original' || mode === 'ag_line_original';
    let targetLine = null;
    let targetNum = 0;
    if (isLine) {
      targetLine = state.plan && state.plan.lines.find(x => x.id === state.selectedLineId);
      if (!targetLine || targetLine.isBreak) {
        toast('请先在右侧点击选中要微调的那一句歌词！');
        return;
      }
      const realLines = getRenderableLines();
      targetNum = realLines.findIndex(x => x.id === targetLine.id) + 1 || (targetLine.id + 1);
    }

    const mood = window.KLDirector.detectSongMood({ lines: state.lines, audio: state.audio, config: state.config });
    const effTempo = getEffectiveTempoInfo();
    const title = state.lrcMeta.title || '当前歌曲';
    const bpm = effTempo.bpm;
    const modeLabel = mode === 'ag_curate' ? '⚡ 反重力搭配一套'
      : mode === 'ag_original' ? '🧠 反重力识别设计一套'
      : mode === 'ag_line_curate' ? '⚡ 反重力配本句'
      : '🧠 反重力原创本句';

    let promptText = '';
    if (mode === 'ag_curate') {
      promptText = `请通过 kinetic-lyrics MCP 响应我刚点击的「⚡ 反重力搭配一套」：读取当前歌曲《${title}》的音频特征、歌词停留时长、本机字体与我已收藏的 customLibrary，**先由你（AI）自主决定最适合本曲的视觉速度（global.rhythmZone + global.targetBpm，不要盲从原始音频 BPM），再锁定整首歌唯一统一的视觉大方向（全曲只用 3~5 个同源核心版式 + 2~3 个同源动效 + 统一字体/配色，重复副歌视觉呼应，严禁跨风格杂糅）**，从【视觉速度 + 排版结构 + 特效动效 + 虚拟运镜 + 字体风格组合 + 色彩氛围 + 逐句层级】全方位搭配并实时推送到画布（0 积分）！`;
    } else if (mode === 'ag_original') {
      promptText = `请通过 kinetic-lyrics MCP 响应我刚点击的「🧠 反重力识别设计」：深度识别《${title}》的真实节奏、歌词停留时长、Drop 爆点、意境与我收藏的 customLibrary，**先由你（AI）自主决定最适合本曲的视觉速度（global.rhythmZone + global.targetBpm），并保证整首歌大方向高度统一（锁定单一美学风格、3~5 个同源版式与统一字体配色，默认无外框纯净歌词 customVisual.motif="none"，靠留白/字号/速率/层级拉开主副歌反差）**，全方位原创设计并实时推送到画布！`;
    } else if (mode === 'ag_line_curate') {
      promptText = `请通过 kinetic-lyrics MCP 响应我刚点击的「⚡ 反重力配本句」：严格贴合整首歌当前已确立的统一风格大方向与 AI 视觉速度，结合前后句节奏为第 ${targetNum} 句（id=${targetLine.id}，「${targetLine.text}」）搭配最协调的版式、动效与卡点速率并实时推送到画布！`;
    } else {
      promptText = `请通过 kinetic-lyrics MCP 响应我刚点击的「🧠 反重力原创本句」：在严格服从整首歌统一美学大方向、视觉速度与色系的前提下，针对第 ${targetNum} 句（id=${targetLine.id}，「${targetLine.text}」）的词意做点睛升级（同系版式、动效与呼应图形 customVisual），并实时推送到画布！`;
    }

    state.live.pendingDirectorRequest = {
      id: 'agreq_' + Date.now(),
      mode,
      modeLabel,
      scope: isLine ? 'line' : 'song',
      originalDesign: isOriginal,
      targetLineId: targetLine ? targetLine.id : null,
      targetLineNum: targetLine ? targetNum : null,
      targetLineText: targetLine ? targetLine.text : '',
      songTitle: title,
      bpm,
      mood: mood.id,
      moodLabel: mood.label,
      hasRealAudio: !!(state.audio && !state.audio.synthetic),
      audioDiskPath: (state.audioFileInfo && state.audioFileInfo.diskPath) || '',
      promptText,
      createdAt: Date.now()
    };

    // Open AI drawer directly to the Antigravity live MCP tab IMMEDIATELY (zero latency!)
    updateAgPendingUI();
    $('aiDrawer').classList.add('open');
    ensureWelcomeChat();
    const agTab = document.querySelector('.chat-mode-btn[data-mode="antigravity"]');
    if (agTab) agTab.click();

    const cardMsg = {
      id: 'ag_req_msg_' + Date.now(),
      role: 'assistant',
      senderLabel: modeLabel,
      timeStr: new Date().toTimeString().slice(0, 5),
      text: [
        `🟣 **已向反重力实时 MCP 挂起「${modeLabel}」请求**${isLine ? `（第 ${targetNum} 句：「${targetLine.text}」）` : `（《${title}》· ${bpm} BPM · ${mood.label}）`}！`,
        `- **触发口令已复制到剪贴板**：直接切到 **Antigravity 主对话框按 \`Ctrl+V\` 发送**，我会立即通过 \`kinetic-lyrics\` MCP 读取本曲状态并把方案直接推回你的画布！`,
        isOriginal
          ? `- 模式说明：反重力会结合音频特征与词意，启用专属图形视觉层（\`customVisual\`）+ 本机字体 + 定制动效进行原创设计。`
          : `- 模式说明：反重力会从 79 种版式、41 种动效与 328 款本机字体中精选最契合本曲的一套搭配。`
      ].join('\n'),
      badges: [modeLabel, isOriginal ? '🧠 原创图形视觉' : '⚡ 全库精准搭配', '⚡ 实时 MCP'],
      agActions: {
        promptText,
        previewLocal: () => {
          if (isLine) shuffleSelectedLineStyle();
          else runSongAwareShuffle('full_style');
        }
      }
    };
    state.chat.messages.push(cardMsg);
    renderChatMessages();

    // Push live state immediately & copy prompt without ever blocking the UI
    bumpLiveCommandBusFast();
    pushLiveStudioState(true);
    let copied = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await Promise.race([
          navigator.clipboard.writeText(promptText).then(() => { copied = true; }),
          new Promise(r => setTimeout(r, 350))
        ]);
      }
    } catch (e) {}
    toast(copied ? `🟣 ${modeLabel}：已挂起 MCP 请求并复制口令，切到 Antigravity 粘贴发送即刻生效！` : `🟣 已挂起「${modeLabel}」实时 MCP 请求，点「📋 复制口令」发给反重力即可！`);
  }

  function updateChatContextBar() {
    const a = state.audio;
    const prof = a && a.profile;
    const eff = getEffectiveTempoInfo();
    const vibeEl = $('chatCtxVibe');
    const metaEl = $('chatCtxMeta');
    if (!vibeEl || !metaEl) return;
    if (a && !a.synthetic && prof) {
      vibeEl.textContent = `🎧 ${eff.bpm} BPM · ${eff.zone.label} · Drop ${prof.dropCount}处`;
    } else {
      vibeEl.textContent = `🎼 ${eff.bpm} BPM · ${eff.zone.label}（${eff.source === 'lyrics' ? '歌词流速自动匹配' : '已选定节奏'}）`;
    }
    const ratio = formatRatioLabel(state.config.width, state.config.height);
    const lineCnt = state.lines ? state.lines.filter(l => l.text).length : 0;
    const cf = state.config.customFonts || {};
    const customNames = Object.values(cf).filter(Boolean);
    const fontInfo = customNames.length ? ` · 字体: ${[...new Set(customNames)].slice(0, 2).join('/')}` : ` · ${state.config.fontPack}`;
    metaEl.textContent = `${ratio} · ${lineCnt} 句${fontInfo}`;
  }

  function renderChatMarkdown(rawText) {
    const escaped = escapeHtml(rawText || '');
    const lines = escaped.split(/\r?\n/);
    let html = '';
    let inUl = false;
    const inlineFmt = s => s
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

    for (const ln of lines) {
      const trim = ln.trim();
      if (/^###\s+/.test(trim)) {
        if (inUl) { html += '</ul>'; inUl = false; }
        html += `<h3>${inlineFmt(trim.replace(/^###\s+/, ''))}</h3>`;
      } else if (/^[-•]\s+/.test(trim)) {
        if (!inUl) { html += '<ul>'; inUl = true; }
        html += `<li>${inlineFmt(trim.replace(/^[-•]\s+/, ''))}</li>`;
      } else if (!trim) {
        if (inUl) { html += '</ul>'; inUl = false; }
      } else {
        if (inUl) { html += '</ul>'; inUl = false; }
        html += `<p style="margin:3px 0">${inlineFmt(trim)}</p>`;
      }
    }
    if (inUl) html += '</ul>';
    return html;
  }

  function renderQuickChips(chips) {
    const box = $('chatQuickChips');
    if (!box) return;
    const list = (chips && chips.length) ? chips : [
      '由 AI 自己决定最合适的视觉速度与排版',
      '主词换微软雅黑，文艺衬线换楷体',
      '副歌爆发更狠，多加底层背景大字',
      '换成电影文艺感配色与字体'
    ];
    box.innerHTML = '';
    for (const text of list.slice(0, 4)) {
      const b = document.createElement('button');
      b.className = 'chat-chip';
      b.textContent = text;
      b.addEventListener('click', () => sendChatMessage(text));
      box.appendChild(b);
    }
  }

  function renderChatMessages() {
    const box = $('chatMessages');
    if (!box) return;
    box.innerHTML = '';

    for (const msg of state.chat.messages) {
      const wrap = document.createElement('div');
      wrap.className = 'chat-msg ' + (msg.role === 'user' ? 'user' : 'assistant');

      const bubble = document.createElement('div');
      bubble.className = 'chat-bubble';
      const bodyDiv = document.createElement('div');
      bodyDiv.className = 'chat-body-text';
      bodyDiv.innerHTML = msg.role === 'user' ? escapeHtml(msg.text).replace(/\n/g, '<br>') : renderChatMarkdown(msg.text);
      msg._bodyEl = bodyDiv;
      bubble.appendChild(bodyDiv);

      if (msg.badges && msg.badges.length) {
        const bRow = document.createElement('div');
        bRow.className = 'chat-badges';
        for (const bd of msg.badges) {
          const sp = document.createElement('span');
          sp.className = 'chat-badge';
          sp.textContent = bd;
          bRow.appendChild(sp);
        }
        bubble.appendChild(bRow);
      }

      if (msg.patch) {
        const act = document.createElement('div');
        act.className = 'chat-card-actions';
        const btnApply = document.createElement('button');
        btnApply.className = 'btn btn-sm ' + (msg.applied ? '' : 'btn-ai');
        btnApply.textContent = msg.applied ? '✅ 已生效（点击重用）' : '✨ 应用此方案';
        btnApply.addEventListener('click', () => {
          const before = applyChatPatch(msg.patch, { pushUndo: true });
          msg.snapshotBefore = before;
          msg.applied = true;
          renderChatMessages();
          toast('✨ 已将此轮方案同步到画布！');
        });
        act.appendChild(btnApply);

        const btnSave = document.createElement('button');
        btnSave.className = 'btn btn-sm btn-free-outline';
        btnSave.textContent = '💾 存入组件库 / 蓝图';
        btnSave.title = '可将本次 AI 设计的排版、特效、运镜、字体组合或完整蓝图自由勾选收藏，以后随时复用';
        btnSave.addEventListener('click', () => {
          openSavePresetModal({
            label: msg.senderLabel || 'AI 设计方案',
            patch: msg.patch
          });
        });
        act.appendChild(btnSave);

        if (msg.applied && msg.snapshotBefore) {
          const btnRev = document.createElement('button');
          btnRev.className = 'btn btn-sm btn-ghost';
          btnRev.textContent = '↩️ 撤销此步';
          btnRev.addEventListener('click', () => {
            undoLastChatStep(msg.snapshotBefore);
            msg.applied = false;
            renderChatMessages();
          });
          act.appendChild(btnRev);
        }
        bubble.appendChild(act);
      }

      if (msg.zeroCreditActions) {
        const za = msg.zeroCreditActions;
        const act = document.createElement('div');
        act.className = 'chat-card-actions';
        if (za.draftFolder) {
          const bOpenD = document.createElement('button');
          bOpenD.className = 'btn btn-sm btn-free-outline';
          bOpenD.textContent = '📂 打开草稿文件夹';
          bOpenD.addEventListener('click', () => {
            fetch('/api/open-folder', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ path: za.draftFolder })
            }).catch(() => {});
          });
          act.appendChild(bOpenD);
        }
        if (za.rendersFolder) {
          const bOpenR = document.createElement('button');
          bOpenR.className = 'btn btn-sm';
          bOpenR.textContent = '📁 打开素材目录';
          bOpenR.addEventListener('click', () => {
            fetch('/api/open-folder', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ path: za.rendersFolder })
            }).catch(() => {});
          });
          act.appendChild(bOpenR);
        }
        if (za.draftName) {
          const bRef = document.createElement('button');
          bRef.className = 'btn btn-sm btn-ghost';
          bRef.textContent = '↻ 刷新剪映草稿';
          bRef.addEventListener('click', () => refreshJyProjects(false));
          act.appendChild(bRef);
        }
        bubble.appendChild(act);
      }

      if (msg.agActions) {
        const aa = msg.agActions;
        const act = document.createElement('div');
        act.className = 'chat-card-actions';
        const bCopy = document.createElement('button');
        bCopy.className = 'btn btn-sm btn-ag';
        bCopy.textContent = '📋 复制口令发给反重力';
        bCopy.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(aa.promptText);
            toast('✅ 已复制！切到 Antigravity 聊天框按 Ctrl+V 发送即可实时推送画布');
          } catch (e) {
            toast('口令：' + aa.promptText);
          }
        });
        act.appendChild(bCopy);
        if (aa.previewLocal) {
          const bPrev = document.createElement('button');
          bPrev.className = 'btn btn-sm btn-ghost';
          bPrev.textContent = '✨ 先看本地即刻预览';
          bPrev.addEventListener('click', () => aa.previewLocal());
          act.appendChild(bPrev);
        }
        bubble.appendChild(act);
      }

      if (msg.replaceActions) {
        const ra = msg.replaceActions;
        const act = document.createElement('div');
        act.className = 'chat-card-actions';
        if (ra.retryLossless) {
          const bRetry = document.createElement('button');
          bRetry.className = 'btn btn-sm btn-amber';
          bRetry.textContent = '🔁 已退回剪映首页，重试无损换源';
          bRetry.addEventListener('click', () => {
            if ($('selChatJyReplaceMode')) $('selChatJyReplaceMode').value = 'inplace_lossless';
            ra.retryLossless();
          });
          act.appendChild(bRetry);
        }
        if (ra.fallbackMcp) {
          const bMcp = document.createElement('button');
          bMcp.className = 'btn btn-sm btn-ai';
          bMcp.textContent = '⚡ 改走 MCP 按名原地替换（免退草稿）';
          bMcp.addEventListener('click', () => {
            if ($('selChatJyReplaceMode')) $('selChatJyReplaceMode').value = 'mcp_by_name';
            ra.fallbackMcp();
          });
          act.appendChild(bMcp);
        }
        if (Array.isArray(ra.restorePaths) && ra.restorePaths.length) {
          const bRest = document.createElement('button');
          bRest.className = 'btn btn-sm btn-ghost';
          bRest.textContent = '↩️ 还原上一版视频源';
          bRest.addEventListener('click', async () => {
            bRest.disabled = true;
            try {
              const r = await fetch('/api/clip-registry/restore-bak', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ paths: ra.restorePaths })
              });
              const d = await r.json();
              if (!d.ok) throw new Error(d.error || '还原失败');
              toast(`↩️ 已还原 ${d.restored} 条上一版视频源（退回剪映首页再进草稿即刷新）`);
            } catch (err) {
              toast('还原失败：' + err.message);
            } finally {
              bRest.disabled = false;
            }
          });
          act.appendChild(bRest);
        }
        bubble.appendChild(act);
      }

      if (msg.musicCard) {
        const mc = msg.musicCard;
        const rBox = document.createElement('div');
        rBox.className = 'recog-box';

        // 1. Candidate synced/plain lyrics list from LRCLIB
        const renderCandList = (holder) => {
          holder.innerHTML = '';
          for (const c of (mc.candidates || []).slice(0, 4)) {
            const row = document.createElement('div');
            row.className = 'recog-cand' + (mc.activeId === c.id ? ' active' : '');
            const tag = c.hasSynced ? '⏱ 同步LRC' : '📝 纯文本';
            const durTxt = c.duration > 1 ? window.KLParser.formatTime(c.duration) : '';
            row.innerHTML = `<div class="recog-cand-meta" title="${escapeHtml(c.trackName + ' - ' + c.artistName)}">${tag} · <strong>${escapeHtml(c.trackName)}</strong> ${escapeHtml(c.artistName ? '- ' + c.artistName : '')} ${durTxt}</div>`;
            const useBtn = document.createElement('button');
            useBtn.className = 'btn btn-sm ' + (mc.activeId === c.id ? '' : 'btn-ai');
            useBtn.textContent = mc.activeId === c.id ? '当前' : '选用';
            useBtn.addEventListener('click', () => {
              if (c.hasSynced && c.syncedLyrics) {
                loadLrcContent(c.syncedLyrics, `${c.trackName} - ${c.artistName} (LRCLIB.lrc)`);
              } else if (c.plainLyrics) {
                const lrc = window.KLAudio.alignPlainLyricsToAudio(c.plainLyrics, state.audio, mc.meta);
                loadLrcContent(lrc, `${c.trackName} (自动打轴.lrc)`);
              }
              mc.activeId = c.id;
              renderChatMessages();
            });
            row.appendChild(useBtn);
            holder.appendChild(row);
          }
        };

        const candHolder = document.createElement('div');
        candHolder.style.display = 'flex';
        candHolder.style.flexDirection = 'column';
        candHolder.style.gap = '4px';
        renderCandList(candHolder);
        rBox.appendChild(candHolder);

        // 2. Manual keyword re-search row
        const sRow = document.createElement('div');
        sRow.className = 'recog-row';
        const sInp = document.createElement('input');
        sInp.type = 'text';
        sInp.value = mc.query || '';
        sInp.placeholder = '输入歌名 / 歌手重新匹配同步歌词…';
        const sBtn = document.createElement('button');
        sBtn.className = 'btn btn-sm';
        sBtn.textContent = '🔍 搜歌词';
        const doSearch = async () => {
          const q = sInp.value.trim();
          if (!q) return;
          mc.query = q;
          sBtn.disabled = true;
          sBtn.textContent = '搜索中…';
          const res = await searchOnlineSyncedLyrics({ q, duration: mc.duration });
          mc.candidates = (res && Array.isArray(res.items)) ? res.items.slice(0, 5) : [];
          sBtn.disabled = false;
          sBtn.textContent = '🔍 搜歌词';
          if (!mc.candidates.length) toast(`未搜到「${q}」的在线歌词，可点下方 AI 听歌扒词或粘贴纯歌词打轴`);
          else toast(`找到 ${mc.candidates.length} 个候选歌词版本，点击「选用」即可生效`);
          renderCandList(candHolder);
        };
        sBtn.addEventListener('click', doSearch);
        sInp.addEventListener('keydown', e => { if (e.key === 'Enter') doSearch(); });
        sRow.appendChild(sInp);
        sRow.appendChild(sBtn);
        rBox.appendChild(sRow);

        // 3. Action buttons: Optimize Typography | Gemini 4 Transcribe | Paste Plain Lyrics Auto-Align | Jianying ASR
        const aRow = document.createElement('div');
        aRow.className = 'recog-row';

        const btnOpt = document.createElement('button');
        btnOpt.className = 'btn btn-sm btn-ai';
        btnOpt.textContent = '✨ AI 自定视觉速度与排版';
        btnOpt.addEventListener('click', () => sendChatMessage('帮我识别当前歌曲，由 AI 自己决定最合适的视觉速度、字体与整体排版方案'));
        aRow.appendChild(btnOpt);

        const btnGem = document.createElement('button');
        btnGem.className = 'btn btn-sm';
        btnGem.textContent = '🎤 Gemini 4 听歌扒词';
        btnGem.addEventListener('click', async () => {
          const key = ($('inpGeminiKey') && $('inpGeminiKey').value.trim()) || '';
          if (!key) {
            toast('请先点顶部「💎 Gemini 4」填入你的 Gemini API Key，再点听歌扒词！');
            const gemTab = document.querySelector('.chat-mode-btn[data-mode="gemini"]');
            if (gemTab) gemTab.click();
            return;
          }
          if (!state.audio || state.audio.synthetic) { toast('请先载入真实音频'); return; }
          btnGem.disabled = true;
          btnGem.textContent = '🎧 正在听歌打轴…';
          try {
            const wav = state.audio.getCompactWavBase64();
            const res = await window.KLDirector.requestGeminiAudioTranscribeLrc({
              apiKey: key,
              baseUrl: $('inpGeminiBase') ? $('inpGeminiBase').value.trim() : '',
              model: $('selGeminiModel') ? $('selGeminiModel').value : 'gemini-4-hydrogen',
              audioBase64: wav.base64,
              audioMimeType: wav.mimeType,
              durationSec: state.audio.duration,
              hintTitle: mc.meta && mc.meta.title,
              hintArtist: mc.meta && mc.meta.artist
            });
            loadLrcContent(res.lrcText, `${res.title || 'AI听歌识别'} (Gemini4.lrc)`);
            toast(`✅ Gemini 4 听歌扒词完成，共生成 ${res.lineCount} 句时间轴歌词！`);
          } catch (e) {
            toast('Gemini 4 听歌识别失败：' + e.message);
          } finally {
            btnGem.disabled = false;
            btnGem.textContent = '🎤 Gemini 4 听歌扒词';
          }
        });
        aRow.appendChild(btnGem);

        const plainWrap = document.createElement('div');
        plainWrap.className = 'recog-plain-box';
        const plainTa = document.createElement('textarea');
        plainTa.rows = 4;
        plainTa.placeholder = '粘贴任意无时间轴的纯歌词文本（每行一句），我将按音频人声频段能量与鼓点自动生成 .lrc 时间轴！';
        const plainGo = document.createElement('button');
        plainGo.className = 'btn btn-sm btn-primary';
        plainGo.textContent = '⚡ 按音频人声能量自动打轴并排版';
        plainGo.addEventListener('click', () => {
          const txt = plainTa.value.trim();
          if (!txt) { toast('请先粘贴歌词文本'); return; }
          const lrc = window.KLAudio.alignPlainLyricsToAudio(txt, state.audio, mc.meta);
          if (!lrc) { toast('未找到有效歌词行'); return; }
          loadLrcContent(lrc, `${(mc.meta && mc.meta.title) || '粘贴歌词'} (人声自动打轴.lrc)`);
          plainWrap.classList.remove('open');
        });
        plainWrap.appendChild(plainTa);
        plainWrap.appendChild(plainGo);

        const btnPlain = document.createElement('button');
        btnPlain.className = 'btn btn-sm';
        btnPlain.textContent = '📝 贴纯歌词自动打轴';
        btnPlain.addEventListener('click', () => plainWrap.classList.toggle('open'));
        aRow.appendChild(btnPlain);

        if (mc.diskPath && state.bridgeOnline) {
          const btnJyAsr = document.createElement('button');
          btnJyAsr.className = 'btn btn-sm';
          btnJyAsr.textContent = '✂️ 剪映识别字幕';
          btnJyAsr.addEventListener('click', async () => {
            btnJyAsr.disabled = true;
            btnJyAsr.textContent = '⏳ 正在提交剪映…';
            try {
              const winP = mc.diskPath.replace(/\//g, '\\');
              const r = await fetch('/api/jy/submit', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  kind: 'editor',
                  draftName: (mc.meta && mc.meta.title) || '音乐识别字幕',
                  user_request: '请导入附带的音乐文件，并对其进行歌词/人声字幕识别，保留清晰时间轴字幕。',
                  attachments: [{ path: winP }]
                })
              });
              const d = await r.json();
              if (!d.ok) throw new Error(d.error || '提交剪映失败');
              toast('✅ 已把音乐提交到剪映专业版进行人声字幕识别！');
            } catch (e) {
              toast('提交剪映失败：' + e.message);
            } finally {
              btnJyAsr.disabled = false;
              btnJyAsr.textContent = '✂️ 剪映识别字幕';
            }
          });
          aRow.appendChild(btnJyAsr);
        }

        rBox.appendChild(aRow);
        rBox.appendChild(plainWrap);
        bubble.appendChild(rBox);
      }

      wrap.appendChild(bubble);
      const meta = document.createElement('div');
      meta.className = 'chat-meta';
      meta.textContent = `${msg.senderLabel || (msg.role === 'user' ? '你' : 'AI 导演')} · ${msg.timeStr || ''}`;
      wrap.appendChild(meta);
      box.appendChild(wrap);
    }

    box.scrollTop = box.scrollHeight;
  }

  function updateChatMessageText(msg) {
    if (!msg) return;
    if (msg._bodyEl && msg._bodyEl.isConnected) {
      msg._bodyEl.innerHTML = msg.role === 'user'
        ? escapeHtml(msg.text).replace(/\n/g, '<br>')
        : renderChatMarkdown(msg.text);
      const box = $('chatMessages');
      if (box && (box.scrollHeight - box.scrollTop - box.clientHeight < 140)) {
        box.scrollTop = box.scrollHeight;
      }
      return;
    }
    renderChatMessages();
  }

  function ensureWelcomeChat() {
    if (state.chat.messages.length) return;
    const nowStr = new Date().toTimeString().slice(0, 5);
    state.chat.messages.push({
      id: 'welcome',
      role: 'assistant',
      senderLabel: 'AI 排版导演',
      timeStr: nowStr,
      text: [
        '你好！我是你的 **歌词节奏与排版协同导演**，左侧画布随时保持实时预览，你可以像跟剪辑搭档聊天一样随时指挥我：',
        '- **🤖 AI 自主决定视觉速度**：点上方「AI 自定视觉速度与排版」或直接说「你来定合适的视觉速度」，我会综合歌词停留时长、词速与音频动态，在 70-85 慢板留白 / 90-105 杂志律动 / 120-128 几何舞曲 / 140-175 极速飞词 中自主选定最佳速度与整套设计',
        '- **🔤 自由改字体**：直接说「主词换微软雅黑、衬线换楷体」或「国风宋楷 / 电影文艺字体」，自动匹配你电脑已装字体',
        '- **🔥 调动效与层级**：说「副歌再炸一点、多加底层背景大字方便进剪映插抠像」或「第 3 句换阶梯错落」',
        '- **🤝 想让我本人（Antigravity）亲自深度编舞**：把顶部模式切到「🤝 Antigravity 对话」即可实时双向同步！'
      ].join('\n'),
      badges: ['支持本机全量字体', '支持实时撤回']
    });
    renderChatMessages();
    renderQuickChips();
  }

  async function sendChatMessage(rawText) {
    const text = String(rawText || '').trim();
    if (!text || state.chat.sending) return;
    if (!state.lines.length) {
      toast('请先载入 .lrc 歌词文件！');
      return;
    }

    ensureWelcomeChat();
    const nowStr = new Date().toTimeString().slice(0, 5);
    state.chat.messages.push({
      id: 'u_' + Date.now(),
      role: 'user',
      senderLabel: '你',
      timeStr: nowStr,
      text
    });
    renderChatMessages();

    const mode = state.chat.mode;
    state.chat.sending = true;
    $('btnSendChat').disabled = true;

    try {
      if (mode === 'local') {
        $('chatStatusHint').textContent = '正在分析音频与排版…';
        const res = window.KLDirector.runLocalChatTurn({
          userMessage: text,
          plan: state.plan,
          lines: state.lines,
          audio: state.audio,
          config: state.config,
          systemFonts: state.systemFonts,
          customLibrary: state.customLibrary
        });
        const msgObj = {
          id: 'a_' + Date.now(),
          role: 'assistant',
          senderLabel: '✨ 智能导演',
          timeStr: new Date().toTimeString().slice(0, 5),
          text: res.reply,
          badges: res.changesSummary || [],
          patch: res.patch || null,
          applied: false
        };
        if (res.patch) {
          msgObj.snapshotBefore = applyChatPatch(res.patch, { pushUndo: true });
          msgObj.applied = true;
        }
        state.chat.messages.push(msgObj);
        renderChatMessages();
        if (res.suggestions) renderQuickChips(res.suggestions);
        $('chatStatusHint').textContent = 'Enter 发送 · Shift+Enter 换行';
      } else if (mode === 'jianying') {
        if (!state.bridgeOnline) {
          toast('请使用「启动剪映歌词排版插件.bat」启动以直控本地剪映 MCP');
          return;
        }
        if (!state.live.jyNoticeShown) {
          state.live.jyNoticeShown = true;
          state.chat.messages.push({
            id: 'jy_notice_' + Date.now(),
            role: 'assistant',
            senderLabel: '剪映服务告知',
            timeStr: new Date().toTimeString().slice(0, 5),
            text: '为完成你的创作任务，本次操作将向本机剪映提供任务要求、所需素材及必要账号和设备信息，相关调用可能消耗「剪映积分」。由剪映完成后实时反馈进度与结果。'
          });
        }
        const sel = $('selChatJyDraft');
        const projectId = sel && sel.value && sel.value !== '__new__' ? sel.value : undefined;
        const projLabel = sel && sel.selectedIndex >= 0 ? sel.options[sel.selectedIndex].textContent : '新建草稿';
        const waitMsg = {
          id: 'jy_run_' + Date.now(),
          role: 'assistant',
          senderLabel: `✂️ 剪映直控 (${projLabel})`,
          timeStr: new Date().toTimeString().slice(0, 5),
          text: '⏳ 正在实时向剪映专业版提交剪辑任务…',
          badges: ['⚡ 直连剪映 MCP']
        };
        state.chat.messages.push(waitMsg);
        renderChatMessages();
        $('chatStatusHint').textContent = '正在实时连接剪映专业版执行…';

        const r = await fetch('/api/jy/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: 'editor',
            projectId,
            draftName: state.lrcMeta.title || '剪映创作',
            user_request: text
          })
        });
        const d = await r.json();
        if (!d.ok) throw new Error(d.error || d.rawText || '剪映任务提交失败');
        const taskId = (d.data && (d.data.taskId || d.data.task_id)) || '';
        if (taskId) {
          const fin = await pollJyTaskToBubble(taskId, waitMsg, (st, txt) => {
            waitMsg.text = `⏳ 剪映正在处理（状态：\`${st || 'running'}\`）…${txt ? '\n\n' + txt : ''}`;
            updateChatMessageText(waitMsg);
          });
          waitMsg.text = `✅ **剪映执行状态**：\`${fin.status}\`\n\n${fin.replyTxt || '已在剪映工程中完成处理，请查看右侧剪映时间线！'}`;
          waitMsg.badges = ['✂️ 剪映实时完成', projLabel];
          renderChatMessages();
        } else {
          waitMsg.text = `✅ 已提交到剪映：${d.rawText || '请查看剪映窗口'}`;
          renderChatMessages();
        }
        $('chatStatusHint').textContent = 'Enter 发送 · Shift+Enter 换行';
      } else if (mode === 'antigravity') {
        await pushLiveStudioState(true);
        state.chat.messages.push({
          id: 'ag_live_' + Date.now(),
          role: 'assistant',
          senderLabel: '⚡ Antigravity 实时 MCP',
          timeStr: new Date().toTimeString().slice(0, 5),
          text: state.bridgeOnline
            ? `🟢 当前歌曲节奏与歌词状态已通过实时 MCP 同步就绪！\n\n直接在 **Antigravity 主对话框** 告诉我你的想法（例如：「${text}」），我会直接通过 \`kinetic-lyrics\` MCP 修改这里的画布字体与排版，并联动剪映 MCP 完成剪辑与插入，全程无需复制粘贴！`
            : '当前为纯网页模式，请通过「启动剪映歌词排版插件.bat」启动以开启实时 MCP 通道。',
          badges: ['⚡ kinetic-lyrics MCP', '✂️ 剪映 MCP']
        });
        renderChatMessages();
        $('chatStatusHint').textContent = 'Enter 发送 · Shift+Enter 换行';
      } else if (mode === 'gemini') {
        const key = $('inpGeminiKey').value.trim();
        const baseUrl = $('inpGeminiBase').value.trim();
        const model = $('selGeminiModel').value;
        if (!key) {
          toast('请先在上方填入 Gemini API Key');
          $('chatStatusHint').textContent = '请先填入 Gemini API Key';
          return;
        }
        try {
          localStorage.setItem('kl:geminiKey', key);
          localStorage.setItem('kl:geminiBase', baseUrl);
        } catch (e) {}

        const brief = window.KLDirector.buildRhythmBrief({
          lines: state.lines,
          meta: state.lrcMeta,
          config: state.config,
          audio: state.audio,
          userPrompt: text,
          customLibrary: state.customLibrary
        });
        let audioB64 = null, audioMime = null;
        if (!state.chat.geminiInteractionId && $('chkSendAudio').checked && state.audio && !state.audio.synthetic) {
          $('chatStatusHint').textContent = '正在编码 12kHz WAV 音频供 Gemini 4 首轮聆听…';
          const wav = state.audio.getCompactWavBase64();
          if (wav && wav.bytes <= 12 * 1024 * 1024) {
            audioB64 = wav.base64;
            audioMime = wav.mimeType;
          }
        }
        $('chatStatusHint').textContent = `正在等待 ${model} 回复${audioB64 ? '（含真实听歌）' : ''}…`;
        const res = await window.KLDirector.requestGeminiChatTurn({
          apiKey: key,
          baseUrl,
          model,
          userMessage: text,
          previousInteractionId: state.chat.geminiInteractionId,
          brief,
          systemFonts: state.systemFonts,
          audioBase64: audioB64,
          audioMimeType: audioMime
        });
        state.chat.geminiInteractionId = res.interactionId;
        const msgObj = {
          id: 'g_' + Date.now(),
          role: 'assistant',
          senderLabel: `💎 ${model}`,
          timeStr: new Date().toTimeString().slice(0, 5),
          text: res.reply,
          badges: res.changesSummary || [],
          patch: res.patch || null,
          applied: false
        };
        if (res.patch) {
          msgObj.snapshotBefore = applyChatPatch(res.patch, { pushUndo: true });
          msgObj.applied = true;
        }
        state.chat.messages.push(msgObj);
        renderChatMessages();
        if (res.suggestions && res.suggestions.length) renderQuickChips(res.suggestions);
        $('chatStatusHint').textContent = 'Gemini 4 多轮记忆已连接 · Enter 发送';
      }
    } catch (e) {
      state.chat.messages.push({
        id: 'err_' + Date.now(),
        role: 'assistant',
        senderLabel: '系统提示',
        timeStr: new Date().toTimeString().slice(0, 5),
        text: `请求失败：\`${e.message}\``
      });
      renderChatMessages();
      $('chatStatusHint').textContent = '发送出错，请重试';
    } finally {
      state.chat.sending = false;
      $('btnSendChat').disabled = false;
    }
  }

  // ---- Unified Blueprint Manager, Custom Component Library, Dual-Layer History & Renders Cache Modal ----
  function switchBlueprintModalTab(tabName) {
    const active = ['blueprints', 'library', 'history', 'renders'].includes(tabName) ? tabName : 'blueprints';
    if ($('bpPaneBlueprints')) $('bpPaneBlueprints').style.display = active === 'blueprints' ? 'block' : 'none';
    if ($('bpPaneLibrary')) $('bpPaneLibrary').style.display = active === 'library' ? 'block' : 'none';
    if ($('bpPaneHistory')) $('bpPaneHistory').style.display = active === 'history' ? 'block' : 'none';
    if ($('bpPaneRenders')) $('bpPaneRenders').style.display = active === 'renders' ? 'block' : 'none';
    const tabs = $('bpModalTabs');
    if (tabs) {
      for (const b of tabs.children) b.classList.toggle('active', b.dataset.bptab === active);
    }
    if (active === 'blueprints') refreshBlueprintsList();
    else if (active === 'library') renderCustomLibraryManager();
    else if (active === 'renders') refreshRendersManager();
    else renderHistoryTab();
  }

  function openBlueprintModal(tabName = 'blueprints') {
    const modal = $('blueprintModal');
    if (!modal) return;
    if ($('inpSaveBpTitle')) {
      const defTitle = (state.lrcMeta && state.lrcMeta.title) ? `${state.lrcMeta.title} · 排版蓝图` : `动态歌词蓝图_${new Date().toTimeString().slice(0, 5).replace(':', '')}`;
      $('inpSaveBpTitle').value = defTitle;
    }
    if ($('inpSaveBpNote')) {
      const motifStr = state.config.customVisual && state.config.customVisual.motif ? ` + ${state.config.customVisual.motif}` : '';
      $('inpSaveBpNote').value = `${state.config.fontPack}字体 · ${state.config.camera}运镜${motifStr}`;
    }
    modal.classList.add('open');
    switchBlueprintModalTab(tabName);
    if (tabName !== 'renders' && state.bridgeOnline) {
      refreshRendersManager({ silent: true });
    }
  }

  // ---- Tab 4: Renders Folder & Cache Cleanup Manager ----
  function formatFileSize(bytes) {
    const b = Math.max(0, Number(bytes) || 0);
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
    if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`;
    return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }

  function getAllRenderFilesFlat() {
    const d = state.rendersCache.data;
    if (!d) return [];
    const out = [];
    for (const g of (d.groups || [])) {
      for (const f of (g.files || [])) out.push(f);
    }
    for (const f of (d.looseFiles || [])) out.push(f);
    return out;
  }

  function updateRendersSelectionUI() {
    const allFiles = getAllRenderFilesFlat();
    const sel = state.rendersCache.selected;
    let selCount = 0;
    let selBytes = 0;
    let selLinked = 0;
    for (const f of allFiles) {
      if (sel.has(f.relPath)) {
        selCount++;
        selBytes += Number(f.bytes) || 0;
        if (f.inRegistry) selLinked++;
      }
    }
    const delBtn = $('btnDeleteSelectedRenders');
    if (delBtn) {
      delBtn.disabled = selCount === 0;
      delBtn.textContent = selCount > 0
        ? `🗑 删除所选 (${selCount} 项 · ${formatFileSize(selBytes)})`
        : '🗑 删除所选 (0 项 · 0 MB)';
      delBtn.dataset.linkedCount = String(selLinked);
    }
    const box = $('rendersListBox');
    if (!box) return;
    // Sync individual file checkboxes & row highlight
    box.querySelectorAll('input.render-file-chk').forEach(chk => {
      const checked = sel.has(chk.dataset.rel);
      chk.checked = checked;
      const row = chk.closest('.render-file-row');
      if (row) row.classList.toggle('selected', checked);
    });
    // Sync group-level checkboxes (checked / indeterminate)
    box.querySelectorAll('input.render-group-chk').forEach(gChk => {
      const groupKey = gChk.dataset.group;
      const groupFiles = groupKey === '__loose__'
        ? ((state.rendersCache.data && state.rendersCache.data.looseFiles) || [])
        : (((state.rendersCache.data && state.rendersCache.data.groups) || []).find(g => g.relPath === groupKey)?.files || []);
      if (!groupFiles.length) {
        gChk.checked = false;
        gChk.indeterminate = false;
        return;
      }
      let hit = 0;
      for (const f of groupFiles) if (sel.has(f.relPath)) hit++;
      gChk.checked = hit === groupFiles.length;
      gChk.indeterminate = hit > 0 && hit < groupFiles.length;
    });
  }

  async function refreshRendersManager({ silent = false } = {}) {
    const box = $('rendersListBox');
    if (!state.bridgeOnline) {
      if ($('rendersTabCount')) $('rendersTabCount').textContent = '--';
      if (!silent && box) {
        box.innerHTML = '<div style="font-size:12px;color:var(--text-2);padding:20px;text-align:center">未连接到本地后端服务，请通过「启动剪映歌词排版插件.bat」启动以管理本地 renders 素材。</div>';
      }
      return;
    }
    state.rendersCache.loading = true;
    try {
      const r = await fetch('/api/renders/list');
      const d = await r.json();
      if (!d.ok) throw new Error(d.error || '读取 renders 目录失败');
      state.rendersCache.data = d;
      const validPaths = new Set(getAllRenderFilesFlat().map(f => f.relPath));
      for (const p of Array.from(state.rendersCache.selected)) {
        if (!validPaths.has(p)) state.rendersCache.selected.delete(p);
      }
      if ($('rendersTabCount')) {
        $('rendersTabCount').textContent = d.totalFiles > 0 ? formatFileSize(d.totalBytes) : '0';
      }
      if ($('rendersSummaryText')) {
        $('rendersSummaryText').textContent = `共 ${d.totalFiles} 个文件 · 占用 ${formatFileSize(d.totalBytes)}`;
      }
      if ($('rendersDirHint') && d.rendersDir) {
        $('rendersDirHint').textContent = `目录：${d.rendersDir}（勾选文件或整组直接删除释放空间）`;
      }
      const paneVisible = $('bpPaneRenders') && $('bpPaneRenders').style.display !== 'none';
      if (!silent || paneVisible) {
        renderRendersManager();
      }
    } catch (e) {
      if (!silent && box) {
        box.innerHTML = `<div style="font-size:12px;color:#fda4af;padding:18px;text-align:center">扫描 renders 失败：${escapeHtml(e.message)}</div>`;
      }
    } finally {
      state.rendersCache.loading = false;
    }
  }

  function buildRenderFileRowEl(f) {
    const sel = state.rendersCache.selected;
    const isChecked = sel.has(f.relPath);
    const extClean = String(f.ext || '').replace(/^\./, '').toLowerCase();
    const extCls = extClean === 'mov' ? 'mov' : (extClean === 'mp4' ? 'mp4' : 'other');
    const isHeavy = (Number(f.bytes) || 0) >= 20 * 1024 * 1024;
    const draftsTitle = (f.linkedDrafts && f.linkedDrafts.length)
      ? `关联草稿：${f.linkedDrafts.join('、')}`
      : '未关联任何已知剪映草稿，可放心删除';

    const row = document.createElement('div');
    row.className = 'render-file-row' + (isChecked ? ' selected' : '');
    row.innerHTML = `
      <input type="checkbox" class="render-chk render-file-chk" data-rel="${escapeHtml(f.relPath)}" ${isChecked ? 'checked' : ''}>
      <span class="render-ext-badge ${extCls}">${escapeHtml(extClean || 'FILE')}</span>
      <span class="render-file-name" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</span>
      <span class="render-file-lyric" title="${escapeHtml(f.lyricText || draftsTitle)}">${f.lyricText ? escapeHtml(f.lyricText) : (f.inRegistry ? '🔗 已关联草稿' : '未关联')}</span>
      <span class="render-link-badge ${f.inRegistry ? 'linked' : 'unlinked'}" title="${escapeHtml(draftsTitle)}">${f.inRegistry ? '🔗 关联' : '⚪ 游离'}</span>
      <span class="render-file-size ${isHeavy ? 'heavy' : ''}">${formatFileSize(f.bytes)}</span>
      <span class="render-file-time">${escapeHtml(f.lastModified || '')}</span>
      <button class="btn-xs btn-credit-warn render-del-one" title="删除此文件">🗑</button>
    `;

    const chk = row.querySelector('input.render-file-chk');
    chk.addEventListener('change', () => {
      if (chk.checked) state.rendersCache.selected.add(f.relPath);
      else state.rendersCache.selected.delete(f.relPath);
      updateRendersSelectionUI();
    });
    row.querySelector('.render-del-one').addEventListener('click', () => {
      deleteRenderRelPaths([f.relPath], {
        label: `文件「${f.name}」（${formatFileSize(f.bytes)}）`,
        hasLinkedCount: f.inRegistry ? 1 : 0
      });
    });
    return row;
  }

  function renderRendersManager() {
    const box = $('rendersListBox');
    if (!box) return;
    const d = state.rendersCache.data;
    if (!d) {
      box.innerHTML = '<div style="font-size:12px;color:var(--text-2);padding:20px;text-align:center">点击「↻ 刷新」扫描 renders 目录…</div>';
      updateRendersSelectionUI();
      return;
    }
    const groups = d.groups || [];
    const loose = d.looseFiles || [];
    if (!groups.length && !loose.length) {
      box.innerHTML = '<div style="font-size:12px;color:var(--text-2);padding:24px;text-align:center">✨ renders 目录当前非常干净，没有任何多余渲染素材文件！</div>';
      updateRendersSelectionUI();
      return;
    }

    box.innerHTML = '';

    // 1. Subfolder groups
    for (const g of groups) {
      const card = document.createElement('div');
      card.className = 'render-group-card';
      const linkedDrafts = g.linkedDrafts || [];
      const linkBadgeHtml = linkedDrafts.length
        ? `<span class="render-link-badge linked" title="该目录素材正被以下剪映草稿引用：${escapeHtml(linkedDrafts.join('、'))}">🔗 关联草稿：${escapeHtml(linkedDrafts.slice(0, 2).join(' / '))}${linkedDrafts.length > 2 ? ` 等${linkedDrafts.length}个` : ''}</span>`
        : `<span class="render-link-badge unlinked" title="该目录未关联任何已知剪映草稿，可放心整组删除">⚪ 未关联草稿（可安全清理）</span>`;

      const parts = [`${g.fileCount} 个文件`, `总计 ${formatFileSize(g.totalBytes)}`];
      if (g.movCount > 0) parts.push(`🎬 .mov ${g.movCount}个 (${formatFileSize(g.movBytes)})`);
      if (g.mp4Count > 0) parts.push(`⚡ .mp4 ${g.mp4Count}个 (${formatFileSize(g.mp4Bytes)})`);
      if (g.lastModified) parts.push(`更新 ${g.lastModified}`);

      const head = document.createElement('div');
      head.className = 'render-group-head';
      head.innerHTML = `
        <div class="render-group-left">
          <input type="checkbox" class="render-chk render-group-chk" data-group="${escapeHtml(g.relPath)}" title="全选 / 取消全选该分组内全部文件">
          <div class="render-group-meta">
            <div class="render-group-title-row">
              <span class="render-group-name">📁 ${escapeHtml(g.name)}</span>
              ${linkBadgeHtml}
            </div>
            <div class="render-group-stats">${parts.map(p => `<span>${escapeHtml(p)}</span>`).join('')}</div>
          </div>
        </div>
        <div class="render-group-actions">
          <button class="btn-xs render-open-grp" title="在资源管理器中打开此文件夹">📂 打开</button>
          <button class="btn-xs btn-credit-warn render-del-grp" title="直接删除整个文件夹及其全部文件">🗑 删整组</button>
        </div>
      `;
      card.appendChild(head);

      const gChk = head.querySelector('input.render-group-chk');
      gChk.addEventListener('change', () => {
        for (const f of (g.files || [])) {
          if (gChk.checked) state.rendersCache.selected.add(f.relPath);
          else state.rendersCache.selected.delete(f.relPath);
        }
        updateRendersSelectionUI();
      });
      head.querySelector('.render-open-grp').addEventListener('click', () => {
        if (!state.bridgeOnline || !g.fullPath) return;
        fetch('/api/open-folder', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: g.fullPath })
        }).catch(() => {});
      });
      head.querySelector('.render-del-grp').addEventListener('click', () => {
        const linkedCount = (g.files || []).filter(f => f.inRegistry).length;
        deleteRenderRelPaths([g.relPath], {
          label: `整个文件夹「${g.name}」（共 ${g.fileCount} 个文件 · ${formatFileSize(g.totalBytes)}）`,
          hasLinkedCount: linkedCount
        });
      });

      if ((g.files || []).length > 0) {
        const details = document.createElement('details');
        details.className = 'render-group-details';
        if (state.rendersCache.openGroups.has(g.relPath)) details.open = true;
        details.addEventListener('toggle', () => {
          if (details.open) state.rendersCache.openGroups.add(g.relPath);
          else state.rendersCache.openGroups.delete(g.relPath);
        });
        const sum = document.createElement('summary');
        sum.className = 'render-group-summary';
        sum.innerHTML = `<span>▾ 展开逐个勾选文件（${g.fileCount} 个）</span><span style="color:var(--text-2);font-size:10px">点击展开/收起</span>`;
        details.appendChild(sum);

        const listEl = document.createElement('div');
        listEl.className = 'render-file-list';
        for (const f of g.files) listEl.appendChild(buildRenderFileRowEl(f));
        details.appendChild(listEl);
        card.appendChild(details);
      }

      box.appendChild(card);
    }

    // 2. Root loose files card
    if (loose.length > 0) {
      const looseBytes = loose.reduce((acc, f) => acc + (Number(f.bytes) || 0), 0);
      const card = document.createElement('div');
      card.className = 'render-group-card';
      const head = document.createElement('div');
      head.className = 'render-group-head';
      head.innerHTML = `
        <div class="render-group-left">
          <input type="checkbox" class="render-chk render-group-chk" data-group="__loose__" title="全选 / 取消全选根目录零散文件">
          <div class="render-group-meta">
            <div class="render-group-title-row">
              <span class="render-group-name">📄 根目录零散渲染文件</span>
              <span class="render-link-badge unlinked">${loose.length} 个文件 · ${formatFileSize(looseBytes)}</span>
            </div>
            <div class="render-group-stats"><span>整曲预览或临时输出视频，不需要可直接删除</span></div>
          </div>
        </div>
      `;
      card.appendChild(head);
      const gChk = head.querySelector('input.render-group-chk');
      gChk.addEventListener('change', () => {
        for (const f of loose) {
          if (gChk.checked) state.rendersCache.selected.add(f.relPath);
          else state.rendersCache.selected.delete(f.relPath);
        }
        updateRendersSelectionUI();
      });
      const listEl = document.createElement('div');
      listEl.className = 'render-file-list';
      listEl.style.borderTop = '1px solid rgba(255,255,255,0.06)';
      for (const f of loose) listEl.appendChild(buildRenderFileRowEl(f));
      card.appendChild(listEl);
      box.appendChild(card);
    }

    updateRendersSelectionUI();
  }

  async function deleteRenderRelPaths(relPaths, { label = '', hasLinkedCount = 0 } = {}) {
    if (!state.bridgeOnline) { toast('请先启动本地后端服务'); return; }
    const list = (relPaths || []).filter(Boolean);
    if (!list.length) return;
    let msg = `确定永久删除 ${label || `所选 ${list.length} 项`} 吗？\n删除后无法恢复（将直接从本地硬盘释放空间）。`;
    if (hasLinkedCount > 0) {
      msg += `\n\n⚠️ 注意：其中包含 ${hasLinkedCount} 个已关联剪映草稿的素材！如果对应草稿还在编辑中，删除后剪映会提示「媒体丢失」。`;
    }
    if (!window.confirm(msg)) return;

    try {
      const r = await fetch('/api/renders/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ relPaths: list })
      });
      const d = await r.json();
      if (!d.ok) throw new Error(d.error || '删除失败');
      for (const p of list) state.rendersCache.selected.delete(p);
      await loadClipRegistry();
      await refreshRendersManager();
      if (d.lockedFiles && d.lockedFiles.length > 0) {
        toast(`⚠️ 已删除 ${d.deletedCount} 个（释放 ${formatFileSize(d.freedBytes)}），另有 ${d.lockedFiles.length} 个正被剪映占用，请先关闭该草稿再删！`);
      } else {
        toast(`✅ 已删除 ${d.deletedCount} 个素材，释放 ${formatFileSize(d.freedBytes)} 空间！`);
      }
    } catch (e) {
      toast('删除失败：' + e.message);
    }
  }

  async function saveCurrentBlueprintToDisk({ title = '', summary = '' } = {}) {
    if (!state.plan || !state.lines.length) {
      toast('当前画布没有歌词，无法存入蓝图！');
      return null;
    }
    const bp = window.KLDirector.buildBlueprintFromStudioState({
      plan: state.plan,
      lines: state.lines,
      overrides: state.config.overrides,
      meta: state.lrcMeta,
      config: state.config,
      audio: state.audio,
      title: title || (state.lrcMeta && state.lrcMeta.title) || '我的歌词蓝图',
      summary
    });
    const safeBase = (bp.songTitle || 'blueprint').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40) || 'blueprint';
    const ts = new Date().toISOString().slice(5, 16).replace(/[-:T]/g, '');
    const fileName = `${safeBase}_${ts}.json`;
    const jsonStr = JSON.stringify(bp, null, 2);

    if (state.bridgeOnline) {
      const r = await fetch('/api/blueprints/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName, content: jsonStr })
      });
      const d = await r.json();
      if (!d.ok) throw new Error(d.error || '保存蓝图失败');
      await refreshBlueprintsList();
      return { ok: true, file: d.file, bp };
    } else {
      downloadBlob(new Blob([jsonStr], { type: 'application/json' }), fileName);
      return { ok: true, file: fileName, bp, downloaded: true };
    }
  }

  function renderBlueprintsCards() {
    const box = $('blueprintsList');
    if (!box) return;
    const q = (($('inpBpSearch') && $('inpBpSearch').value) || '').trim().toLowerCase();
    const list = (state.blueprintsCache || []).filter(item => {
      if (!q) return true;
      return [item.title, item.file, item.summary, item.fontPack, item.camera, item.motif, item.layout]
        .some(s => String(s || '').toLowerCase().includes(q));
    });

    if (!list.length) {
      box.innerHTML = `<div style="font-size:12px;color:var(--text-2);padding:18px;text-align:center">${q ? '未搜到匹配的蓝图' : '蓝图库暂无文件，点击上方「💾 存入蓝图」即可把本次排版永久保存下来！'}</div>`;
      return;
    }

    box.innerHTML = '';
    for (const item of list) {
      const card = document.createElement('div');
      card.className = 'bp-card';
      const swatchColor = /^#[0-9a-f]{6}$/i.test(item.accentColor || '') ? item.accentColor : '#ff4d6d';
      const tags = [
        item.lineCount ? `📝 ${item.lineCount} 句` : '',
        item.fontPack ? `🔤 ${item.fontPack}` : '',
        item.camera ? `📷 ${item.camera}` : '',
        item.motif && item.motif !== 'none' ? `✨ ${item.motif}` : '',
        item.ratio ? `📐 ${item.ratio}` : ''
      ].filter(Boolean);

      card.innerHTML = `
        <div class="bp-card-main">
          <div class="bp-card-head">
            <span class="bp-swatch" style="background:${swatchColor};color:${swatchColor}"></span>
            <span class="bp-card-title" title="${escapeHtml(item.title)} (${escapeHtml(item.file)})">${escapeHtml(item.title)}</span>
            <span class="bp-card-date">${escapeHtml(item.modified || '')}</span>
          </div>
          <div class="bp-card-summary">${escapeHtml(item.summary || item.file)}</div>
          <div class="bp-card-tags">${tags.map(t => `<span class="bp-tag">${escapeHtml(t)}</span>`).join('')}</div>
        </div>
        <div class="bp-card-actions">
          <button class="btn-xs btn-ai" data-act="load" title="载入完整蓝图（含全局与逐句排版）">✨ 完整载入</button>
          <button class="btn-xs btn-free-outline" data-act="style" title="仅套用该蓝图的字体、配色、运镜、版式策略与原创图形，保留当前歌曲歌词">🎨 仅套用风格</button>
          <button class="btn-xs" data-act="rename" title="重命名此蓝图">✏️ 重命名</button>
          <button class="btn-xs" data-act="export" title="下载此蓝图 .json 文件">⬇️ 导出</button>
          <button class="btn-xs btn-credit-warn" data-act="delete" title="从蓝图库删除此蓝图">🗑️ 删除</button>
        </div>
      `;

      const loadBpObj = async () => {
        const resp = await fetch('/api/blueprints/load?file=' + encodeURIComponent(item.file));
        if (!resp.ok) throw new Error('读取蓝图失败');
        const txt = await resp.text();
        return { txt, bp: window.KLDirector.normalizeBlueprint(txt) };
      };

      card.querySelector('[data-act="load"]').addEventListener('click', async () => {
        try {
          const { bp } = await loadBpObj();
          applyDirectorBlueprint(bp, item.title, { styleOnly: false });
          $('blueprintModal').classList.remove('open');
        } catch (e) { toast('载入蓝图失败：' + e.message); }
      });
      card.querySelector('[data-act="style"]').addEventListener('click', async () => {
        try {
          const { bp } = await loadBpObj();
          applyDirectorBlueprint(bp, item.title, { styleOnly: true });
          $('blueprintModal').classList.remove('open');
        } catch (e) { toast('套用蓝图风格失败：' + e.message); }
      });
      card.querySelector('[data-act="rename"]').addEventListener('click', async () => {
        const nextName = window.prompt('输入蓝图新名称：', item.title);
        if (!nextName || !nextName.trim() || nextName.trim() === item.title) return;
        try {
          const r = await fetch('/api/blueprints/rename', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fileName: item.file, newTitle: nextName.trim() })
          });
          const d = await r.json();
          if (!d.ok) throw new Error(d.error || '重命名失败');
          toast(`✅ 已重命名为「${nextName.trim()}」`);
          await refreshBlueprintsList();
        } catch (e) { toast('重命名失败：' + e.message); }
      });
      card.querySelector('[data-act="export"]').addEventListener('click', async () => {
        try {
          const { txt } = await loadBpObj();
          downloadBlob(new Blob([txt], { type: 'application/json' }), item.file);
          toast(`⬇️ 已导出 ${item.file}`);
        } catch (e) { toast('导出失败：' + e.message); }
      });
      card.querySelector('[data-act="delete"]').addEventListener('click', async () => {
        if (!window.confirm(`确定要从本地蓝图库删除「${item.title}」(${item.file}) 吗？`)) return;
        try {
          const r = await fetch('/api/blueprints/delete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fileName: item.file })
          });
          const d = await r.json();
          if (!d.ok) throw new Error(d.error || '删除失败');
          toast(`🗑️ 已删除蓝图「${item.title}」`);
          await refreshBlueprintsList();
        } catch (e) { toast('删除失败：' + e.message); }
      });

      box.appendChild(card);
    }
  }

  async function refreshBlueprintsList() {
    const box = $('blueprintsList');
    if (!state.bridgeOnline) {
      state.blueprintsCache = [];
      if ($('bpTabCount')) $('bpTabCount').textContent = '0';
      if (box) box.innerHTML = '<div style="font-size:12px;color:var(--text-2);padding:14px;text-align:center">纯网页模式下可直接点击「📂 导入 JSON」或「📋 粘贴 JSON」，本地启动后自动管理 blueprints 文件夹。</div>';
      return;
    }
    try {
      const r = await fetch('/api/blueprints', { cache: 'no-store' });
      const d = await r.json();
      state.blueprintsCache = (d && d.ok && Array.isArray(d.items)) ? d.items : [];
      if ($('bpTabCount')) $('bpTabCount').textContent = String(state.blueprintsCache.length);
      renderBlueprintsCards();
    } catch (e) {
      if (box) box.innerHTML = '<div style="font-size:12px;color:var(--text-2);padding:14px;text-align:center">读取蓝图库失败</div>';
    }
  }

  function renderCustomLibraryManager() {
    const box = $('customLibraryList');
    if ($('libTabCount')) $('libTabCount').textContent = String(getCustomLibraryTotalCount());
    if (!box) return;
    const lib = state.customLibrary || {};
    const catMeta = {
      layouts: { label: '📐 排版', color: '#22d3ee' },
      effects: { label: '✨ 特效', color: '#c084fc' },
      cameras: { label: '📷 运镜', color: '#34d399' },
      fontPacks: { label: '🔤 字体组', color: '#fbbf24' },
      stylePresets: { label: '🎛️ 整套预设', color: '#fb7185' }
    };
    const cats = state.activeLibCat === 'all'
      ? ['stylePresets', 'layouts', 'effects', 'cameras', 'fontPacks']
      : [state.activeLibCat];

    const entries = [];
    for (const c of cats) {
      for (const it of (lib[c] || [])) entries.push({ cat: c, item: it });
    }

    if (!entries.length) {
      box.innerHTML = '<div style="font-size:12px;color:var(--text-2);padding:20px;text-align:center">暂无收藏组件。每次 AI 设计后点击卡片上的 <strong>「💾 存入组件库 / 蓝图」</strong>，或点右上角 <strong>「＋ 将当前画布存为组件…」</strong> 即可永久存入并出现在左侧下拉栏！</div>';
      return;
    }

    box.innerHTML = '';
    for (const { cat, item } of entries) {
      const cm = catMeta[cat] || { label: cat, color: '#22d3ee' };
      const tags = [];
      if (cat === 'layouts') {
        tags.push(`基版式:${item.baseLayout || 'auto'}`);
        if (item.customVisual && item.customVisual.motif) tags.push(`图形:${item.customVisual.motif}`);
        if (Number.isFinite(Number(item.letterSpacingDelta))) tags.push(`字距:${Math.round(item.letterSpacingDelta * 100)}%`);
      } else if (cat === 'effects') {
        tags.push(`转场:${item.baseTransition || 'mixed'}`);
        if (item.pacing) tags.push(`节奏:${item.pacing}`);
        if (item.customVisual && item.customVisual.motif) tags.push(`图形:${item.customVisual.motif}`);
        if (typeof item.beatSnap === 'boolean') tags.push(item.beatSnap ? '踩鼓点' : '柔和无震');
      } else if (cat === 'cameras') {
        tags.push(`运镜:${item.camera || 'auto'}`);
        tags.push(`强度:${item.camAmount ?? 55}%`);
      } else if (cat === 'fontPacks') {
        tags.push(`基包:${item.baseFontPack || 'editorial'}`);
        const fNames = Object.values(item.customFonts || {}).filter(Boolean);
        if (fNames.length) tags.push(`字体:${[...new Set(fNames)].slice(0, 2).join('/')}`);
        if (item.accentColor) tags.push(`强调:${item.accentColor}`);
      } else if (cat === 'stylePresets') {
        if (item.layout) tags.push(`版式:${item.layout}`);
        if (item.transition) tags.push(`特效:${item.transition}`);
        if (item.camera) tags.push(`运镜:${item.camera}`);
        if (item.fontPack) tags.push(`字体:${item.fontPack}`);
        if (item.customVisual && item.customVisual.motif) tags.push(`图形:${item.customVisual.motif}`);
      }

      const card = document.createElement('div');
      card.className = 'lib-card';
      card.innerHTML = `
        <div class="lib-card-main">
          <div class="lib-card-head">
            <span class="lib-type-pill">${cm.label}</span>
            <span class="lib-card-title">${escapeHtml(item.name)}</span>
            <span class="bp-card-date">${escapeHtml(item.createdAt ? item.createdAt.slice(0, 10) : '')}</span>
          </div>
          <div class="bp-card-tags">${tags.map(t => `<span class="bp-tag">${escapeHtml(t)}</span>`).join('')}</div>
        </div>
        <div class="lib-card-actions">
          <button class="btn-xs btn-ai" data-act="apply">▶ 应用</button>
          <button class="btn-xs" data-act="rename">✏️ 重命名</button>
          <button class="btn-xs btn-credit-warn" data-act="delete">🗑️ 删除</button>
        </div>
      `;

      card.querySelector('[data-act="apply"]').addEventListener('click', () => {
        applyCustomComponent(cat, item, { forLine: false });
        $('blueprintModal').classList.remove('open');
      });
      card.querySelector('[data-act="rename"]').addEventListener('click', async () => {
        const nextName = window.prompt('输入组件新名称：', item.name);
        if (!nextName || !nextName.trim()) return;
        item.name = nextName.trim();
        await saveCustomLibrary();
        toast(`✅ 已重命名为「${item.name}」`);
      });
      card.querySelector('[data-act="delete"]').addEventListener('click', async () => {
        if (!window.confirm(`确定删除收藏组件「${item.name}」吗？`)) return;
        state.customLibrary[cat] = (state.customLibrary[cat] || []).filter(x => x.id !== item.id);
        await saveCustomLibrary();
        toast(`🗑️ 已删除组件「${item.name}」`);
      });
      box.appendChild(card);
    }
  }

  function openSavePresetModal({ label = '当前画布配置', patch = null } = {}) {
    const g = (patch && patch.global) ? patch.global : {};
    const firstLine = (patch && Array.isArray(patch.lines) && patch.lines.length) ? patch.lines[0] : null;
    const eff = {
      layout: g.layout || (firstLine && firstLine.layout && firstLine.layout !== 'auto' ? firstLine.layout : state.config.layout),
      transition: g.transition || (firstLine && firstLine.transition && firstLine.transition !== 'auto' ? firstLine.transition : state.config.transition),
      pacing: (firstLine && firstLine.pacing) || 'normal',
      camera: g.camera || state.config.camera,
      camAmount: g.camAmount != null ? g.camAmount : state.config.camAmount,
      beatSnap: typeof g.beatSnap === 'boolean' ? g.beatSnap : state.config.beatSnap,
      chaos: g.chaos != null ? g.chaos : state.config.chaos,
      fontPack: g.fontPack || state.config.fontPack,
      customFonts: { ...(state.config.customFonts || {}), ...(g.customFonts || {}) },
      fontWeightOverride: g.fontWeightOverride || state.config.fontWeightOverride,
      letterSpacingDelta: g.letterSpacingDelta != null ? g.letterSpacingDelta : state.config.letterSpacingDelta,
      accentColor: g.accentColor || state.config.accentColor,
      textColor: g.textColor || state.config.textColor,
      customVisual: ('customVisual' in g) ? g.customVisual : (firstLine && firstLine.customVisual ? firstLine.customVisual : state.config.customVisual)
    };
    state.pendingSaveSource = { label, eff, patch };

    const songPrefix = ((state.lrcMeta && state.lrcMeta.title) || '我的风格').slice(0, 10);
    const motifStr = eff.customVisual && eff.customVisual.motif ? eff.customVisual.motif : '纯净';
    const fNames = Object.values(eff.customFonts || {}).filter(Boolean);
    const fontHint = fNames.length ? [...new Set(fNames)].slice(0, 2).join('+') : eff.fontPack;

    if ($('savePresetSourceHint')) {
      $('savePresetSourceHint').textContent = `来源：${label}（自由勾选要存入的维度，存入后自动出现在左侧对应下拉栏，且可供 AI 下次识别设计参考）：`;
    }
    if ($('chkSaveLayout')) $('chkSaveLayout').checked = true;
    if ($('chkSaveEffect')) $('chkSaveEffect').checked = true;
    if ($('chkSaveCamera')) $('chkSaveCamera').checked = true;
    if ($('chkSaveFontPack')) $('chkSaveFontPack').checked = true;
    if ($('chkSaveStylePreset')) $('chkSaveStylePreset').checked = false;
    if ($('chkSaveBlueprint')) $('chkSaveBlueprint').checked = true;

    if ($('inpSaveLayoutName')) $('inpSaveLayoutName').value = `${songPrefix}·${eff.layout}排版`;
    if ($('descSaveLayout')) $('descSaveLayout').textContent = `版式：${eff.layout} · 图形：${motifStr} · 字距：${Math.round((eff.letterSpacingDelta || 0) * 100)}%`;

    if ($('inpSaveEffectName')) $('inpSaveEffectName').value = `${songPrefix}·${eff.transition}特效`;
    if ($('descSaveEffect')) $('descSaveEffect').textContent = `转场：${eff.transition} · 图形：${motifStr} · 踩鼓点：${eff.beatSnap ? '开' : '关'}`;

    if ($('inpSaveCameraName')) $('inpSaveCameraName').value = `${songPrefix}·${eff.camera}运镜`;
    if ($('descSaveCamera')) $('descSaveCamera').textContent = `模式：${eff.camera} · 强度：${eff.camAmount}% · 踩鼓点：${eff.beatSnap ? '开' : '关'}`;

    if ($('inpSaveFontPackName')) $('inpSaveFontPackName').value = `${songPrefix}·${fontHint.slice(0, 12)}`;
    if ($('descSaveFontPack')) $('descSaveFontPack').textContent = `基包：${eff.fontPack} · 字体：${fontHint} · 强调色：${eff.accentColor}`;

    if ($('inpSaveStylePresetName')) $('inpSaveStylePresetName').value = `${songPrefix}整套`;
    if ($('descSaveStylePreset')) $('descSaveStylePreset').textContent = `打包 ${eff.layout} + ${eff.transition} + ${eff.camera} + ${eff.fontPack} + ${motifStr} 为快捷按钮`;

    if ($('inpSaveBlueprintName')) $('inpSaveBlueprintName').value = `${songPrefix} · ${label.replace(/^[✨⚡🧠💎\s]+/, '').slice(0, 14)}`;
    if ($('descSaveBlueprint')) $('descSaveBlueprint').textContent = `保存当前全部 ${getRenderableLines().length} 句排版、字体、运镜、图形与逐句覆盖到 blueprints 文件夹`;

    if ($('savePresetModal')) $('savePresetModal').classList.add('open');
  }

  async function confirmSavePresetsFromModal() {
    const src = state.pendingSaveSource;
    if (!src) return;
    const eff = src.eff;
    const nowIso = new Date().toISOString();
    const uid = () => Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    const savedNames = [];
    let libDirty = false;

    if ($('chkSaveLayout') && $('chkSaveLayout').checked) {
      const name = ($('inpSaveLayoutName').value || '').trim() || `自定义排版_${eff.layout}`;
      state.customLibrary.layouts.unshift({
        id: 'lay_' + uid(),
        name,
        baseLayout: eff.layout,
        customVisual: eff.customVisual || null,
        letterSpacingDelta: eff.letterSpacingDelta,
        createdAt: nowIso
      });
      savedNames.push('📐排版');
      libDirty = true;
    }
    if ($('chkSaveEffect') && $('chkSaveEffect').checked) {
      const name = ($('inpSaveEffectName').value || '').trim() || `自定义特效_${eff.transition}`;
      state.customLibrary.effects.unshift({
        id: 'eff_' + uid(),
        name,
        baseTransition: eff.transition,
        pacing: eff.pacing,
        beatSnap: eff.beatSnap,
        customVisual: eff.customVisual || null,
        createdAt: nowIso
      });
      savedNames.push('✨特效');
      libDirty = true;
    }
    if ($('chkSaveCamera') && $('chkSaveCamera').checked) {
      const name = ($('inpSaveCameraName').value || '').trim() || `自定义运镜_${eff.camera}`;
      state.customLibrary.cameras.unshift({
        id: 'cam_' + uid(),
        name,
        camera: eff.camera,
        camAmount: eff.camAmount,
        beatSnap: eff.beatSnap,
        createdAt: nowIso
      });
      savedNames.push('📷运镜');
      libDirty = true;
    }
    if ($('chkSaveFontPack') && $('chkSaveFontPack').checked) {
      const name = ($('inpSaveFontPackName').value || '').trim() || `自定义字体组_${eff.fontPack}`;
      state.customLibrary.fontPacks.unshift({
        id: 'fnt_' + uid(),
        name,
        baseFontPack: eff.fontPack,
        customFonts: eff.customFonts,
        fontWeightOverride: eff.fontWeightOverride,
        letterSpacingDelta: eff.letterSpacingDelta,
        accentColor: eff.accentColor,
        textColor: eff.textColor,
        createdAt: nowIso
      });
      savedNames.push('🔤字体组');
      libDirty = true;
    }
    if ($('chkSaveStylePreset') && $('chkSaveStylePreset').checked) {
      const name = ($('inpSaveStylePresetName').value || '').trim() || `自定义整套预设`;
      state.customLibrary.stylePresets.unshift({
        id: 'sty_' + uid(),
        name,
        layout: eff.layout,
        transition: eff.transition,
        camera: eff.camera,
        camAmount: eff.camAmount,
        beatSnap: eff.beatSnap,
        chaos: eff.chaos,
        fontPack: eff.fontPack,
        customFonts: eff.customFonts,
        fontWeightOverride: eff.fontWeightOverride,
        letterSpacingDelta: eff.letterSpacingDelta,
        accentColor: eff.accentColor,
        textColor: eff.textColor,
        customVisual: eff.customVisual || null,
        createdAt: nowIso
      });
      savedNames.push('🎛️整套预设');
      libDirty = true;
    }

    if (libDirty) await saveCustomLibrary();

    if ($('chkSaveBlueprint') && $('chkSaveBlueprint').checked) {
      const bpTitle = ($('inpSaveBlueprintName').value || '').trim() || `${state.lrcMeta.title || '动态歌词'} · AI蓝图`;
      try {
        await saveCurrentBlueprintToDisk({
          title: bpTitle,
          summary: `来自 ${src.label}（${eff.layout} / ${eff.transition} / ${eff.camera} / ${eff.fontPack}）`
        });
        savedNames.push('📚蓝图');
      } catch (e) {
        toast('存入蓝图失败：' + e.message);
      }
    }

    if (!savedNames.length) {
      toast('请至少勾选一项要存入的内容');
      return;
    }
    if ($('savePresetModal')) $('savePresetModal').classList.remove('open');
    toast(`✅ 已存入：${savedNames.join(' · ')}（已自动加入左侧选项与蓝图库！）`);
  }

  // ---- Wire Events ----
  function bindEvents() {
    // Aspect ratio buttons
    $('ratioGroup').addEventListener('click', e => {
      const b = e.target.closest('.ratio-btn');
      if (!b) return;
      for (const x of $('ratioGroup').children) x.classList.remove('active');
      b.classList.add('active');
      state.config.width = Number(b.dataset.w);
      state.config.height = Number(b.dataset.h);
      replanOnly();
      if (typeof refreshPreviewFrameSize === 'function') refreshPreviewFrameSize();
      markAllLinesDirty();
      recordSessionStep(`切换画幅：${b.textContent}`);
      toast(`已切换画幅：${b.textContent} (${state.config.width}×${state.config.height})`);
    });

    // Smart Unified Dropzone + Whole-Window Drag & Drop (Audio / Video / LRC / Font)
    const dz = $('lrcDropzone');
    dz.addEventListener('click', () => $('lrcFileInput').click());
    $('btnReloadLrc').addEventListener('click', () => $('lrcFileInput').click());
    dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('dragover'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
    dz.addEventListener('drop', async e => {
      e.preventDefault(); e.stopPropagation();
      dz.classList.remove('dragover');
      if ($('globalDropOverlay')) $('globalDropOverlay').classList.remove('active');
      await handleDroppedFiles(e.dataTransfer && e.dataTransfer.files);
    });

    // Whole-window drag & drop (works in both Full Studio & 475px Floating Companion!)
    let dragDepth = 0;
    const dropOverlay = $('globalDropOverlay');
    window.addEventListener('dragenter', e => {
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
      e.preventDefault();
      dragDepth++;
      if (dropOverlay) dropOverlay.classList.add('active');
    });
    window.addEventListener('dragover', e => {
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    });
    window.addEventListener('dragleave', e => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0 && dropOverlay) dropOverlay.classList.remove('active');
    });
    window.addEventListener('drop', async e => {
      e.preventDefault();
      dragDepth = 0;
      if (dropOverlay) dropOverlay.classList.remove('active');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        await handleDroppedFiles(e.dataTransfer.files);
      }
    });

    $('lrcFileInput').addEventListener('change', async e => {
      if (e.target.files && e.target.files.length) {
        await handleDroppedFiles(e.target.files);
      }
      e.target.value = '';
    });

    $('btnLoadDemo').addEventListener('click', async () => {
      await loadDemoLrc();
      saveActiveWorkspaceSnapshot({ immediate: true, forceDemo: true });
    });

    // Audio & Video pickers
    $('btnPickAudio').addEventListener('click', () => pickLocalMedia('audio'));
    $('btnPickVideo').addEventListener('click', () => pickLocalMedia('video'));
    $('audioFileInput').addEventListener('change', async e => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      await handleDroppedFiles([f]);
      e.target.value = '';
    });
    $('videoFileInput').addEventListener('change', async e => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      await handleDroppedFiles([f]);
      e.target.value = '';
    });
    $('btnClearAudio').addEventListener('click', () => {
      state.audio = null; state.audioFileInfo = null; state.coverPalette = null;
      bgAudioEl.pause(); bgAudioEl.removeAttribute('src');
      $('audioPill').style.display = 'none';
      $('audioModeLabel').textContent = '模拟节拍';
      renderCoverPaletteUI();
      replanOnly();
    });
    $('btnClearVideo').addEventListener('click', () => {
      state.videoFileInfo = null;
      bgVideoEl.pause(); bgVideoEl.removeAttribute('src');
      $('videoPill').style.display = 'none';
      if (state.bgMode === 'video') setBgMode('dark');
      replanOnly();
    });

    // Local Offline Neural Aligner (Scheme 1 Primary) & Optional Word-Level Lyrics Search (Scheme 3)
    if ($('btnLocalAiAlign')) $('btnLocalAiAlign').addEventListener('click', () => runLocalAiWordAlignment());
    if ($('btnCancelAiAlign')) $('btnCancelAiAlign').addEventListener('click', () => cancelLocalAiWordAlignment());
    if ($('btnWordLyricsSearch')) $('btnWordLyricsSearch').addEventListener('click', () => openWordLyricsSearch());
    if ($('btnRunWordSearch')) $('btnRunWordSearch').addEventListener('click', () => runWordLyricsSearch());
    if ($('btnCloseWordSearch')) $('btnCloseWordSearch').addEventListener('click', () => { if ($('wordLyricsBox')) $('wordLyricsBox').style.display = 'none'; });
    if ($('inpWordLyricsQuery')) {
      $('inpWordLyricsQuery').addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); runWordLyricsSearch(); }
      });
    }

    // Presets
    const PRESETS = {
      balanced:  { layout: 'auto',           transition: 'mixed',          camera: 'auto',    chaos: 0.35, camAmount: 55, fontPack: 'editorial', beatSnap: true,  letterSpacingDelta: 0.00 },
      letterbox: { layout: 'auto_letterbox', transition: 'letterbox_auto', camera: 'off',     chaos: 0.00, camAmount: 18, fontPack: 'narrative', beatSnap: true,  chorusBg: false, letterSpacingDelta: 0.05, accentColor: '#e8c07d', textColor: '#f5f0e6', customVisual: null },
      sport:     { layout: 'auto_sport',     transition: 'sport',          camera: 'sport',   chaos: 0.30, camAmount: 72, fontPack: 'sport',     beatSnap: true,  letterSpacingDelta: -0.01 },
      narrative: { layout: 'auto_narrative', transition: 'narrative',      camera: 'subtle',  chaos: 0.05, camAmount: 30, fontPack: 'narrative', beatSnap: false, letterSpacingDelta: 0.06 },
      calm:      { layout: 'auto_calm',      transition: 'calm',           camera: 'breathe', chaos: 0.04, camAmount: 28, fontPack: 'cinema',    beatSnap: false, letterSpacingDelta: 0.08 },
      minimal:   { layout: 'flow',           transition: 'smooth',         camera: 'subtle',  chaos: 0.05, camAmount: 30, fontPack: 'minimal',   beatSnap: false, letterSpacingDelta: 0.05 },
      hype:      { layout: 'auto',           transition: 'energetic',      camera: 'tiktok',  chaos: 0.65, camAmount: 80, fontPack: 'bold',      beatSnap: true,  letterSpacingDelta: 0.00 },
      chaos:     { layout: 'auto',           transition: 'mixed',          camera: 'tiktok',  chaos: 0.95, camAmount: 85, fontPack: 'bold',      beatSnap: true,  letterSpacingDelta: 0.00 }
    };
    // Compact AI Visual Rhythm Mode selector (defaults to 'auto' where AI autonomously decides visual speed!)
    if ($('selRhythmZone')) {
      $('selRhythmZone').addEventListener('change', e => {
        applyRhythmZoneSelection(e.target.value, 0, { applyStyle: true });
      });
    }

    $('presetRow').addEventListener('click', e => {
      const chip = e.target.closest('.preset-chip');
      if (!chip) return;
      if (chip.dataset.customPreset) {
        const found = (state.customLibrary.stylePresets || []).find(x => x.id === chip.dataset.customPreset);
        if (!found) return;
        for (const x of $('presetRow').children) x.classList.remove('active');
        chip.classList.add('active');
        applyCustomComponent('stylePresets', found);
        return;
      }
      const p = PRESETS[chip.dataset.preset];
      if (!p) return;
      for (const x of $('presetRow').children) x.classList.remove('active');
      chip.classList.add('active');
      Object.assign(state.config, p);
      if (chip.dataset.preset === 'letterbox' && state.config.overrides) {
        for (const id of Object.keys(state.config.overrides)) {
          const ov = state.config.overrides[id];
          if (!ov) continue;
          delete ov.layout;
          delete ov.transition;
          delete ov.xOffset;
          delete ov.yOffset;
          delete ov.rotateDeg;
        }
      }
      syncAllControlsFromConfig();
      replanOnly();
      markAllLinesDirty();
      recordSessionStep(`切换预设：${chip.textContent.trim()}`);
      if (chip.dataset.preset === 'letterbox') {
        toast('🎞️ 已切至黑边旅拍叙事（10 版式 × 10 动效）：黑边+画内留白联动、可跳可静（如需仅限下黑边可切「纯下黑边叙事」）！');
      }
    });

    // Song-Aware Smart Shuffle + Antigravity Co-Design + Quick Undo (Global & Per-Line)
    if ($('btnShuffleLayout')) $('btnShuffleLayout').addEventListener('click', () => runSongAwareShuffle('layout_only'));
    if ($('btnShuffleStyle')) $('btnShuffleStyle').addEventListener('click', () => runSongAwareShuffle('full_style'));
    if ($('btnAgSongCurate')) $('btnAgSongCurate').addEventListener('click', () => triggerAntigravityDirector('ag_curate'));
    if ($('btnAgSongOriginal')) $('btnAgSongOriginal').addEventListener('click', () => triggerAntigravityDirector('ag_original'));
    if ($('btnUndoQuick')) $('btnUndoQuick').addEventListener('click', () => undoStep());
    if ($('btnShuffleLine')) $('btnShuffleLine').addEventListener('click', shuffleSelectedLine);
    if ($('btnShuffleLineStyle')) $('btnShuffleLineStyle').addEventListener('click', shuffleSelectedLineStyle);
    if ($('btnAgLineCurate')) $('btnAgLineCurate').addEventListener('click', () => triggerAntigravityDirector('ag_line_curate'));
    if ($('btnAgLineOriginal')) $('btnAgLineOriginal').addEventListener('click', () => triggerAntigravityDirector('ag_line_original'));
    if ($('btnAgCopyPrompt')) {
      $('btnAgCopyPrompt').addEventListener('click', async () => {
        const req = state.live.pendingDirectorRequest;
        if (!req || !req.promptText) return;
        try {
          await navigator.clipboard.writeText(req.promptText);
          toast('✅ 已复制触发口令，切到 Antigravity 对话框按 Ctrl+V 发送即可！');
        } catch (e) { toast('复制失败：' + e.message); }
      });
    }
    if ($('btnAgClearPending')) {
      $('btnAgClearPending').addEventListener('click', () => {
        state.live.pendingDirectorRequest = null;
        updateAgPendingUI();
        pushLiveStudioState();
      });
    }

    // Global selects & sliders (fast RAF-coalesced drag + zero-replan color updates + custom component support!)
    $('selLayout').addEventListener('change', e => {
      const v = e.target.value;
      if (v.startsWith('custom:')) {
        const item = (state.customLibrary.layouts || []).find(x => x.id === v.slice(7));
        if (item) applyCustomComponent('layouts', item, { forLine: false });
        return;
      }
      state.config.layout = v;
      if (window.KLLayout.isLetterboxLayout && window.KLLayout.isLetterboxLayout(v) && state.config.overrides) {
        for (const id of Object.keys(state.config.overrides)) {
          const ov = state.config.overrides[id];
          if (!ov) continue;
          if (ov.layout && !window.KLLayout.isLetterboxLayout(ov.layout)) delete ov.layout;
          delete ov.xOffset;
          delete ov.yOffset;
          delete ov.rotateDeg;
        }
      }
      replanOnly(); markAllLinesDirty(); recordSessionStep(`切换版式：${v}`);
    });
    $('selTransition').addEventListener('change', e => {
      const v = e.target.value;
      if (v.startsWith('custom:')) {
        const item = (state.customLibrary.effects || []).find(x => x.id === v.slice(7));
        if (item) applyCustomComponent('effects', item, { forLine: false });
        return;
      }
      state.config.transition = v;
      if (/^(letterbox_|lb_)/.test(v) && state.config.overrides) {
        for (const id of Object.keys(state.config.overrides)) {
          if (state.config.overrides[id]) delete state.config.overrides[id].transition;
        }
      }
      replanOnly(); markAllLinesDirty(); recordSessionStep(`切换动效：${v}`);
    });
    $('selCamera').addEventListener('change', e => {
      const v = e.target.value;
      if (v.startsWith('custom:')) {
        const item = (state.customLibrary.cameras || []).find(x => x.id === v.slice(7));
        if (item) applyCustomComponent('cameras', item, { forLine: false });
        return;
      }
      state.config.camera = v; drawNow(); markAllLinesDirty(); recordSessionStep(`切换运镜：${v}`);
    });
    $('selFontPack').addEventListener('change', e => {
      const v = e.target.value;
      if (v.startsWith('custom:')) {
        const item = (state.customLibrary.fontPacks || []).find(x => x.id === v.slice(7));
        if (item) applyCustomComponent('fontPacks', item, { forLine: false });
        return;
      }
      state.config.fontPack = v; replanOnly(); markAllLinesDirty(); recordSessionStep(`切换字体组：${v}`);
    });
    if ($('selVisualMotif')) {
      $('selVisualMotif').addEventListener('change', e => {
        const v = e.target.value || 'none';
        if (v === 'none') {
          state.config.customVisual = null;
          // Also strip any per-line customVisual overrides so old blueprints cleanly lose all borders!
          for (const id of Object.keys(state.config.overrides || {})) {
            if (state.config.overrides[id] && 'customVisual' in state.config.overrides[id]) {
              delete state.config.overrides[id].customVisual;
            }
          }
        } else {
          state.config.customVisual = {
            motif: v,
            motifColor: state.config.accentColor || '#ff4d6d',
            motifOpacity: v === 'editorial_grid' ? 0.36 : 0.48,
            customTag: ''
          };
        }
        replanOnly({ rebuildList: false });
        markAllLinesDirty();
        pushLiveStudioState();
        recordSessionStep(v === 'none' ? '关闭画面外框/装饰图形' : `切换画面装饰：${v}`);
        toast(v === 'none' ? '✨ 已去除外框与装饰图形，保持纯净歌词' : `✨ 已开启画面装饰：${e.target.options[e.target.selectedIndex].text}`);
      });
    }
    if ($('chkShowMetaLabels')) {
      $('chkShowMetaLabels').addEventListener('change', e => {
        state.config.showMetaLabels = !!e.target.checked;
        replanOnly({ rebuildList: false });
        markAllLinesDirty();
        updateInspector();
        pushLiveStudioState();
        recordSessionStep(state.config.showMetaLabels ? '开启场景/时间码角标 (35MM等)' : '关闭场景/时间码角标 (默认隐藏)');
        updateUndoBtn();
        saveActiveWorkspaceSnapshot();
        toast(state.config.showMetaLabels ? '🏷️ 已开启场景/时间码角标，可直接画布拖拽或双击改字！' : '✨ 已隐藏全部默认场景/时间码角标');
      });
    }

    $('colAccent').addEventListener('input', e => {
      state.config.accentColor = e.target.value;
      $('colAccentHex').textContent = e.target.value + ' 强调';
      applyColorsFast();
    });
    $('colAccent').addEventListener('change', () => { markAllLinesDirty(); recordSessionStep(`强调色：${state.config.accentColor}`); });

    $('colText').addEventListener('input', e => {
      state.config.textColor = e.target.value;
      $('colTextHex').textContent = e.target.value + ' 主字';
      applyColorsFast();
    });
    $('colText').addEventListener('change', () => { markAllLinesDirty(); recordSessionStep(`主字色：${state.config.textColor}`); });

    if ($('chkAutoCoverColor')) {
      $('chkAutoCoverColor').checked = state.config.autoCoverColor !== false;
      $('chkAutoCoverColor').addEventListener('change', e => {
        state.config.autoCoverColor = !!e.target.checked;
        try { localStorage.setItem('kl:autoCoverColor', state.config.autoCoverColor ? '1' : '0'); } catch (err) {}
        if (state.config.autoCoverColor && state.coverPalette) {
          applyCoverPaletteColors(state.coverPalette, { recordStep: true, showToast: true });
        } else {
          toast(state.config.autoCoverColor ? '🎨 已开启：载入音乐时自动拾取封面主色' : '已关闭：载入音乐时保持当前歌词颜色');
        }
      });
    }
    if ($('btnApplyCoverPalette')) {
      $('btnApplyCoverPalette').addEventListener('click', () => {
        if (state.coverPalette) {
          applyCoverPaletteColors(state.coverPalette, { recordStep: true, showToast: true });
        }
      });
    }

    $('rngFontScale').addEventListener('input', e => {
      state.config.fontScale = Number(e.target.value) / 100;
      $('valFontScale').textContent = e.target.value + '%';
      scheduleReplan({ rebuildList: false });
    });
    $('rngFontScale').addEventListener('change', () => { replanOnly(); markAllLinesDirty(); recordSessionStep(`整体字号 ${Math.round(state.config.fontScale * 100)}%`); });

    if ($('rngGlowStrength')) {
      $('rngGlowStrength').addEventListener('input', e => {
        const v = Number(e.target.value);
        state.config.glowStrength = v / 100;
        if ($('valGlowStrength')) $('valGlowStrength').textContent = v + '%';
        if (state.plan) state.plan.config.glowStrength = state.config.glowStrength;
        drawNow();
      });
      $('rngGlowStrength').addEventListener('change', () => { markAllLinesDirty(); recordSessionStep(`全局发光 ${Math.round(state.config.glowStrength * 100)}%`); });
    }
    if ($('rngShadowStrength')) {
      $('rngShadowStrength').addEventListener('input', e => {
        const v = Number(e.target.value);
        state.config.shadowStrength = v / 100;
        if ($('valShadowStrength')) $('valShadowStrength').textContent = v + '%';
        if (state.plan) state.plan.config.shadowStrength = state.config.shadowStrength;
        drawNow();
      });
      $('rngShadowStrength').addEventListener('change', () => { markAllLinesDirty(); recordSessionStep(`全局投影 ${Math.round(state.config.shadowStrength * 100)}%`); });
    }
    if ($('rngStrokeWidth')) {
      $('rngStrokeWidth').addEventListener('input', e => {
        const v = Number(e.target.value);
        state.config.strokeWidth = v;
        if ($('valStrokeWidth')) $('valStrokeWidth').textContent = v + ' px';
        if (state.plan) state.plan.config.strokeWidth = v;
        drawNow();
      });
      $('rngStrokeWidth').addEventListener('change', () => { markAllLinesDirty(); recordSessionStep(`全局描边 ${state.config.strokeWidth}px`); });
    }
    if ($('colStroke')) {
      $('colStroke').addEventListener('input', e => {
        state.config.strokeColor = e.target.value;
        if (state.plan) state.plan.config.strokeColor = e.target.value;
        drawNow();
      });
      $('colStroke').addEventListener('change', () => { markAllLinesDirty(); recordSessionStep(`描边色 ${state.config.strokeColor}`); });
    }

    $('rngChaos').addEventListener('input', e => {
      state.config.chaos = Number(e.target.value) / 100;
      $('valChaos').textContent = e.target.value + '%';
      scheduleReplan({ rebuildList: false });
    });
    $('rngChaos').addEventListener('change', () => { replanOnly(); markAllLinesDirty(); recordSessionStep(`狂野度 ${Math.round(state.config.chaos * 100)}%`); });

    $('rngCamAmt').addEventListener('input', e => {
      state.config.camAmount = Number(e.target.value);
      $('valCamAmt').textContent = e.target.value + '%';
      drawNow();
    });
    $('rngCamAmt').addEventListener('change', () => { markAllLinesDirty(); recordSessionStep(`运镜强度 ${state.config.camAmount}%`); });

    let offsetTimer = 0;
    $('rngOffset').addEventListener('input', e => {
      state.config.offsetMs = Number(e.target.value);
      $('valOffset').textContent = (state.config.offsetMs > 0 ? '+' : '') + state.config.offsetMs + ' ms';
      clearTimeout(offsetTimer);
      offsetTimer = setTimeout(() => rebuildFromLrc(true), 50);
    });
    $('rngOffset').addEventListener('change', () => { clearTimeout(offsetTimer); rebuildFromLrc(true); markAllLinesDirty(); });

    // Switches
    $('chkChoreo').addEventListener('change', e => { state.config.choreo = e.target.checked; replanOnly(); markAllLinesDirty(); });
    if ($('chkVocalSync')) {
      $('chkVocalSync').addEventListener('change', e => {
        state.config.vocalSync = e.target.checked;
        replanOnly();
        markAllLinesDirty();
        toast(e.target.checked ? '已开启人声自动对词：按原歌人声起音与气口精准对齐' : '已关闭人声自动对词：改用音节比例分配');
      });
    }
    $('chkBeatSnap').addEventListener('change', e => { state.config.beatSnap = e.target.checked; replanOnly(); markAllLinesDirty(); });
    $('chkCarry').addEventListener('change', e => { state.config.carry = e.target.checked; replanOnly(); markAllLinesDirty(); });
    $('chkReadability').addEventListener('change', e => { state.config.videoReadability = e.target.checked; drawNow(); updateCollapseSummaryTags(); markAllLinesDirty(); });
    $('chkSafeVert').addEventListener('change', e => { state.config.safeVerticalUI = e.target.checked; replanOnly(); markAllLinesDirty(); });
    $('chkChorusBg').addEventListener('change', e => { state.config.chorusBg = e.target.checked; replanOnly(); markAllLinesDirty(); });
    $('chkDropTrans').addEventListener('change', e => { state.config.dropTrans = e.target.checked; rebuildFromLrc(true); markAllLinesDirty(); });
    $('chkBreaks').addEventListener('change', e => {
      state.config.insertBreaks = e.target.checked;
      if (state.config.insertBreaks) state.config.suppressedBreaks = [];
      mutateRawLines(() => {}, { historyLabel: state.config.insertBreaks ? '开启间奏停顿' : '关闭间奏停顿', markAllDirty: true });
    });

    // Preview toolbar
    $('bgModeControl').addEventListener('click', e => {
      const b = e.target.closest('.seg-btn');
      if (!b) return;
      if (b.dataset.bg === 'video' && !state.videoFileInfo) {
        if ($('btnPickVideo')) $('btnPickVideo').click();
        else toast('请先在左侧点击「载入背景视频」');
        return;
      }
      setBgMode(b.dataset.bg);
      if (b.dataset.bg === 'live') {
        if (liveCap.cfg.sourceMode === 'draft') {
          ensureDraftPreviewListLoaded();
        } else if (!liveCap.bitmap && !liveCap.active) {
          captureLiveFrameOnce({ silentNotFound: false });
        }
      }
    });
    $('chkGuides').addEventListener('change', e => { state.showSafeGuides = e.target.checked; drawNow(); });
    initLiveCaptureControls();

    // Help / Shortcuts Modal (F1 / ? / topbar button)
    const toggleHelpModal = force => {
      const m = $('helpModal');
      if (!m) return;
      const show = typeof force === 'boolean' ? force : (m.style.display === 'none');
      m.style.display = show ? 'flex' : 'none';
    };
    if ($('btnOpenHelp')) $('btnOpenHelp').addEventListener('click', () => toggleHelpModal(true));
    if ($('btnCloseHelp')) $('btnCloseHelp').addEventListener('click', () => toggleHelpModal(false));
    if ($('btnCloseHelpOk')) $('btnCloseHelpOk').addEventListener('click', () => toggleHelpModal(false));
    if ($('helpModal')) $('helpModal').addEventListener('click', e => { if (e.target === $('helpModal')) toggleHelpModal(false); });
    if ($('captureCropModal')) $('captureCropModal').addEventListener('click', e => { if (e.target === $('captureCropModal')) $('captureCropModal').style.display = 'none'; });

    // Transport
    $('btnPlay').addEventListener('click', togglePlay);
    $('btnBack5').addEventListener('click', () => seekTo(state.currentTime - 5));
    $('btnFwd5').addEventListener('click', () => seekTo(state.currentTime + 5));
    $('seekSlider').addEventListener('input', e => seekTo(Number(e.target.value)));

    document.addEventListener('keydown', e => {
      // Live Tap-to-Sync word capture takes top priority when active!
      if (state.tapSync && state.tapSync.active) {
        if (e.key === 'Escape') {
          e.preventDefault();
          stopTapSyncLine(false);
          return;
        }
        if (e.key === 'Backspace') {
          e.preventDefault();
          if (state.tapSync.times.length > 0) {
            state.tapSync.times.pop();
            renderTapSyncBar();
          }
          return;
        }
        if (e.code === 'Space' || e.key === 'Enter' || e.key.toLowerCase() === 'k') {
          e.preventDefault();
          recordTapSyncWord();
          return;
        }
      }
      if (e.key === 'F1') {
        e.preventDefault();
        const m = $('helpModal');
        if (m) m.style.display = m.style.display === 'none' ? 'flex' : 'none';
        return;
      }
      if (e.key === 'Escape') {
        // Unified single-step Escape waterfall: never double-close two layers on one press!
        if (window.KLCanvasEditor && window.KLCanvasEditor.handleEscape && window.KLCanvasEditor.handleEscape()) {
          return;
        }
        if (state.cornerPinActive) {
          setCornerPinMode(false);
          return;
        }
        if ($('helpModal') && $('helpModal').style.display !== 'none') {
          $('helpModal').style.display = 'none';
          return;
        }
        if ($('captureCropModal') && $('captureCropModal').style.display !== 'none') {
          $('captureCropModal').style.display = 'none';
          return;
        }
        if ($('savePresetModal') && $('savePresetModal').classList.contains('open')) {
          $('savePresetModal').classList.remove('open');
          return;
        }
        if ($('blueprintModal') && $('blueprintModal').classList.contains('open')) {
          $('blueprintModal').classList.remove('open');
          return;
        }
        if ($('exportModal') && $('exportModal').classList.contains('open') && !state.exporting) {
          $('exportModal').classList.remove('open');
          return;
        }
        if (document.body.classList.contains('stage-expanded')) {
          setStageExpanded(false);
          return;
        }
        return;
      }
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redoStep();
        else undoStep();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redoStep();
        return;
      }
      // Ctrl+Shift+C / V -> Copy / Paste Current Line Style!
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        if ($('btnCopyLineStyle')) $('btnCopyLineStyle').click();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        if ($('btnPasteLineStyle') && !$('btnPasteLineStyle').disabled) $('btnPasteLineStyle').click();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const hasWordSel = !!(window.KLCanvasEditor && (
        (window.KLCanvasEditor.hasAnySelection && window.KLCanvasEditor.hasAnySelection()) ||
        (window.KLCanvasEditor.getSelectedTargets && window.KLCanvasEditor.getSelectedTargets().length > 0)
      ));
      if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
      else if (e.code === 'ArrowLeft' && !hasWordSel) { e.preventDefault(); seekTo(state.currentTime - (e.shiftKey ? 5 : 1)); }
      else if (e.code === 'ArrowRight' && !hasWordSel) { e.preventDefault(); seekTo(state.currentTime + (e.shiftKey ? 5 : 1)); }
      else if ((e.code === 'ArrowUp' || e.code === 'ArrowDown') && !hasWordSel && state.plan && state.plan.lines) {
        e.preventDefault();
        const real = state.plan.lines.filter(x => !x.isBreak);
        if (!real.length) return;
        const curIdx = real.findIndex(x => x.id === state.selectedLineId);
        const nextIdx = e.code === 'ArrowUp'
          ? (curIdx > 0 ? curIdx - 1 : 0)
          : (curIdx >= 0 && curIdx < real.length - 1 ? curIdx + 1 : 0);
        const target = real[nextIdx];
        if (target) {
          state.selectedLineId = target.id;
          highlightSelectedListItem();
          updateInspector();
          seekTo(target.t + Math.min(0.65, target.dur * 0.45));
        }
      }
      else if (e.key === '[') { e.preventDefault(); toggleSidePanel('left'); }
      else if (e.key === ']') { e.preventDefault(); toggleSidePanel('right'); }
      else if (e.key === 'Tab') { e.preventDefault(); setStageExpanded(!document.body.classList.contains('stage-expanded')); }
      else if (e.key === 'g' || e.key === 'G') {
        e.preventDefault();
        if ($('chkGuides')) { $('chkGuides').checked = !$('chkGuides').checked; $('chkGuides').dispatchEvent(new Event('change')); }
      }
      else if ((e.key === 's' || e.key === 'S') && state.bgMode === 'live' && liveCap.cfg.sourceMode === 'window') {
        e.preventDefault();
        captureLiveFrameOnce({ silentNotFound: false });
      }
      else if (e.key === '?') {
        e.preventDefault();
        const m = $('helpModal');
        if (m) m.style.display = m.style.display === 'none' ? 'flex' : 'none';
      }
    });

    // Per-line inspector & Lyric CRUD / Timing Controls
    const recLineStep = desc => recordSessionStep(`第 ${(state.selectedLineId ?? 0) + 1} 句 · ${desc}`);
    if ($('btnAddLine')) $('btnAddLine').addEventListener('click', () => addLyricLine());
    if ($('btnExportLrc')) $('btnExportLrc').addEventListener('click', exportCurrentLrcFile);
    if ($('btnInsertAfterLine')) {
      $('btnInsertAfterLine').addEventListener('click', () => addLyricLine({ afterLineId: state.selectedLineId }));
    }
    if ($('btnDeleteLine')) {
      $('btnDeleteLine').addEventListener('click', () => {
        if (state.selectedLineId != null) deleteLyricLine(state.selectedLineId);
      });
    }
    let _inspTextTimer = 0;
    $('inspText').addEventListener('input', e => {
      clearTimeout(_inspTextTimer);
      const val = e.target.value;
      _inspTextTimer = setTimeout(() => {
        if (val.trim()) updateSelectedLineText(val, { silentHistory: true });
      }, 150);
    });
    $('inspText').addEventListener('change', e => {
      clearTimeout(_inspTextTimer);
      updateSelectedLineText(e.target.value);
    });
    $('inspText').addEventListener('keydown', e => {
      // Allow plain Enter to insert a manual line break; Ctrl+Enter commits and exits!
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        e.target.blur();
      }
    });

    if ($('btnInheritPrevStyle')) {
      $('btnInheritPrevStyle').addEventListener('click', () => {
        if (state.selectedLineId == null) return;
        const prevL = getAdjacentNonBreakLine(state.selectedLineId, -1);
        if (!prevL) { toast('当前已是第一句，没有上一句可沿用'); return; }
        const snap = extractLineStyleSnapshot(prevL);
        if (applyLineStyleSnapshot([state.selectedLineId], snap, { historyLabel: `第 ${state.selectedLineId + 1} 句沿用上句样式` })) {
          toast(`⬆ 已将第 #${prevL.id + 1} 句样式完整复制到本句（已保留本句文案与时间轴）`);
        }
      });
    }
    if ($('btnCopyLineStyle')) {
      $('btnCopyLineStyle').addEventListener('click', () => {
        if (state.selectedLineId == null || !state.plan) return;
        const L = state.plan.lines.find(x => x.id === state.selectedLineId);
        const snap = extractLineStyleSnapshot(L);
        if (!snap) return;
        state.copiedLineStyle = snap;
        updateStyleCopyButtonsUI();
        toast(`📋 已复制第 #${L.id + 1} 句样式！选中任意句（或勾选多句）点「📥 粘贴样式」即可应用`);
      });
    }
    if ($('btnPasteLineStyle')) {
      $('btnPasteLineStyle').addEventListener('click', () => {
        if (!state.copiedLineStyle || state.selectedLineId == null) return;
        const targets = state.checkedLineIds.size >= 2
          ? [...state.checkedLineIds]
          : [state.selectedLineId];
        const cnt = applyLineStyleSnapshot(targets, state.copiedLineStyle, {
          historyLabel: targets.length > 1
            ? `批量粘贴 #${state.copiedLineStyle.sourceLineNum} 句样式到 ${targets.length} 句`
            : `第 ${state.selectedLineId + 1} 句粘贴 #${state.copiedLineStyle.sourceLineNum} 句样式`
        });
        if (cnt > 0) {
          toast(cnt > 1
            ? `📥 已将第 #${state.copiedLineStyle.sourceLineNum} 句样式批量粘贴到 ${cnt} 句！`
            : `📥 已将第 #${state.copiedLineStyle.sourceLineNum} 句样式粘贴到本句！`);
        }
      });
    }
    if ($('btnApplyStyleNext')) {
      $('btnApplyStyleNext').addEventListener('click', () => {
        if (state.selectedLineId == null || !state.plan) return;
        const curL = state.plan.lines.find(x => x.id === state.selectedLineId);
        const nextL = getAdjacentNonBreakLine(state.selectedLineId, 1);
        if (!curL || !nextL) { toast('当前已是最后一句'); return; }
        const snap = extractLineStyleSnapshot(curL);
        state.copiedLineStyle = snap;
        if (applyLineStyleSnapshot([nextL.id], snap, {
          historyLabel: `第 ${curL.id + 1} 句样式复制到第 ${nextL.id + 1} 句`,
          selectId: nextL.id
        })) {
          toast(`⬇ 已将第 #${curL.id + 1} 句样式复制到第 #${nextL.id + 1} 句并跳转预览！`);
        }
      });
    }

    const commitStartTimeInput = () => {
      const el = $('inspStartTime');
      if (!el || state.selectedLineId == null) return;
      const sec = window.KLParser.parseTimeInput(el.value);
      if (!Number.isFinite(sec)) {
        toast('时间格式无效，请输入如 00:12.50 或 12.5');
        updateInspector();
        return;
      }
      updateSelectedLineTiming({ startDisplaySec: sec, historyLabel: `改第 ${(state.selectedLineId ?? 0) + 1} 句开始时间` });
    };
    const commitEndTimeInput = () => {
      const el = $('inspEndTime');
      if (!el || state.selectedLineId == null) return;
      const raw = el.value.trim();
      if (!raw) {
        updateSelectedLineTiming({ clearEnd: true, historyLabel: `恢复第 ${(state.selectedLineId ?? 0) + 1} 句自动结束` });
        toast('已恢复自动衔接下一句结束时间');
        return;
      }
      const sec = window.KLParser.parseTimeInput(raw);
      if (!Number.isFinite(sec)) {
        toast('时间格式无效，请输入如 00:15.20 或 15.2（留空恢复自动）');
        updateInspector();
        return;
      }
      updateSelectedLineTiming({ endDisplaySec: sec, historyLabel: `改第 ${(state.selectedLineId ?? 0) + 1} 句结束时间` });
    };
    const nudgeLineTime = (which, deltaSec) => {
      const L = state.plan && state.plan.lines.find(x => x.id === state.selectedLineId);
      if (!L || L.isBreak) return;
      if (which === 'start') {
        const nextT = Math.max(0, Math.round((L.t + deltaSec) * 100) / 100);
        updateSelectedLineTiming({ startDisplaySec: nextT, historyLabel: `微调第 ${L.id + 1} 句开始时间` });
      } else {
        const nextEnd = Math.max(L.t + 0.35, Math.round((L.end + deltaSec) * 100) / 100);
        updateSelectedLineTiming({ endDisplaySec: nextEnd, historyLabel: `微调第 ${L.id + 1} 句结束时间` });
      }
    };
    if ($('inspStartTime')) {
      $('inspStartTime').addEventListener('change', commitStartTimeInput);
      $('inspStartTime').addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const step = e.shiftKey ? 0.5 : 0.1;
          nudgeLineTime('start', e.key === 'ArrowUp' ? step : -step);
        }
      });
    }
    if ($('inspEndTime')) {
      $('inspEndTime').addEventListener('change', commitEndTimeInput);
      $('inspEndTime').addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const step = e.shiftKey ? 0.5 : 0.1;
          nudgeLineTime('end', e.key === 'ArrowUp' ? step : -step);
        }
      });
    }
    if ($('btnStartMinus')) $('btnStartMinus').addEventListener('click', e => nudgeLineTime('start', e.shiftKey ? -0.5 : -0.1));
    if ($('btnStartPlus'))  $('btnStartPlus').addEventListener('click',  e => nudgeLineTime('start', e.shiftKey ?  0.5 :  0.1));
    if ($('btnEndMinus'))   $('btnEndMinus').addEventListener('click',   e => nudgeLineTime('end',   e.shiftKey ? -0.5 : -0.1));
    if ($('btnEndPlus'))    $('btnEndPlus').addEventListener('click',    e => nudgeLineTime('end',   e.shiftKey ?  0.5 :  0.1));
    if ($('btnSnapStartNow')) {
      $('btnSnapStartNow').addEventListener('click', () => {
        const cur = Math.max(0, Math.round((state.currentTime || 0) * 100) / 100);
        updateSelectedLineTiming({ startDisplaySec: cur, historyLabel: `开始时间对齐 ${window.KLParser.formatTime(cur)}` });
        toast(`⏱ 已将本句开始时间设为 ${window.KLParser.formatTime(cur)}`);
      });
    }
    if ($('btnSnapEndNow')) {
      $('btnSnapEndNow').addEventListener('click', () => {
        const cur = Math.max(0, Math.round((state.currentTime || 0) * 100) / 100);
        updateSelectedLineTiming({ endDisplaySec: cur, historyLabel: `结束时间对齐 ${window.KLParser.formatTime(cur)}` });
        toast(`⏱ 已将本句结束时间设为 ${window.KLParser.formatTime(cur)}`);
      });
    }
    $('inspLayout').addEventListener('change', e => {
      const v = e.target.value;
      if (v.startsWith('custom:')) {
        const item = (state.customLibrary.layouts || []).find(x => x.id === v.slice(7));
        if (item) applyCustomComponent('layouts', item, { forLine: true });
        return;
      }
      setLineOverride({ layout: v }); recLineStep(`版式:${v}`);
    });
    $('inspTransition').addEventListener('change', e => {
      const v = e.target.value;
      if (v.startsWith('custom:')) {
        const item = (state.customLibrary.effects || []).find(x => x.id === v.slice(7));
        if (item) applyCustomComponent('effects', item, { forLine: true });
        return;
      }
      setLineOverride({ transition: v }); recLineStep(`动效:${v}`);
    });
    if ($('inspWrapRows')) {
      $('inspWrapRows').addEventListener('change', e => {
        const v = Number(e.target.value) || 0;
        setLineOverride({ wrapRows: v });
        recLineStep(v === 0 ? '排版折行:自动' : `排版折成${v}行`);
        toast(v === 0 ? '排版折行已恢复自动' : `已将本句排版折成 ${v} 行（不改动原歌词文本）`);
      });
    }
    if ($('inspWrapAlign')) {
      $('inspWrapAlign').addEventListener('change', e => {
        const v = e.target.value || 'auto';
        setLineOverride({ wrapAlign: v });
        recLineStep(`行对齐:${v}`);
      });
    }
    if ($('inspMetaLabels')) {
      $('inspMetaLabels').addEventListener('change', e => {
        const v = e.target.value;
        const val = v === 'show' ? true : (v === 'hide' ? false : undefined);
        setLineOverride({ showMetaLabels: val });
        recLineStep(`场景角标:${v}`);
      });
    }
    if ($('btnRestoreLineDecos')) {
      $('btnRestoreLineDecos').addEventListener('click', () => {
        if (state.selectedLineId != null) restoreHiddenDecosForLine(state.selectedLineId);
      });
    }
    $('inspHeroWord').addEventListener('change', e => { setLineOverride({ heroWord: e.target.value.trim() }); recLineStep('爆词'); });
    $('inspPacing').addEventListener('change', e => { setLineOverride({ pacing: e.target.value }); recLineStep(`节奏:${e.target.value}`); });
    $('inspLayerRole').addEventListener('change', e => { setLineOverride({ layerRole: e.target.value }); recLineStep(`层级:${e.target.value}`); });
    $('inspFontRole').addEventListener('change', e => { setLineOverride({ fontRole: e.target.value }); recLineStep(`字形:${e.target.value}`); });
    if ($('inspFontFamily')) {
      $('inspFontFamily').addEventListener('change', e => { setLineOverride({ fontFamily: resolveUserFontName(e.target.value) }); recLineStep('改字体'); });
    }

    // Custom System & Local Font Studio events
    const bindRoleFont = (id, roleKey) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('change', e => {
        const resolved = resolveUserFontName(e.target.value);
        e.target.value = resolved;
        state.config.customFonts = { ...(state.config.customFonts || {}), [roleKey]: resolved };
        replanOnly();
        markAllLinesDirty();
        updateChatContextBar();
        recordSessionStep(`更换本机字体：${resolved || '默认'}`);
      });
    };
    bindRoleFont('inpFontBold', 'bold_display');
    bindRoleFont('inpFontSans', 'clean_sans');
    bindRoleFont('inpFontSerif', 'editorial_serif');
    bindRoleFont('inpFontMono', 'mono_code');

    if ($('selFontWeight')) {
      $('selFontWeight').addEventListener('change', e => {
        state.config.fontWeightOverride = e.target.value;
        replanOnly();
        markAllLinesDirty();
      });
    }
    if ($('rngLetterSpacing')) {
      $('rngLetterSpacing').addEventListener('input', e => {
        const v = Number(e.target.value);
        $('valLetterSpacing').textContent = (v > 0 ? '+' : '') + v + '%';
        state.config.letterSpacingDelta = v / 100;
        scheduleReplan({ rebuildList: false });
      });
      $('rngLetterSpacing').addEventListener('change', () => { replanOnly(); markAllLinesDirty(); });
    }
    if ($('btnLoadLocalFont')) {
      $('btnLoadLocalFont').addEventListener('click', () => $('fontFileInput').click());
      $('fontFileInput').addEventListener('change', async e => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        try {
          const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9\u4e00-\u9fa5_\-\s]/g, '').trim() || ('CustomFont_' + Date.now());
          const buf = await file.arrayBuffer();
          const face = new FontFace(cleanName, buf);
          await face.load();
          document.fonts.add(face);
          if (!state.systemFonts.some(f => f.family === cleanName)) {
            state.systemFonts.unshift({ family: cleanName, zhName: cleanName, label: cleanName + ' (已导入)', isCjk: true });
            renderSystemFontsDatalist();
          }
          state.config.customFonts = {
            ...(state.config.customFonts || {}),
            clean_sans: cleanName,
            bold_display: cleanName
          };
          syncAllControlsFromConfig();
          replanOnly();
          markAllLinesDirty();
          updateChatContextBar();
          recordSessionStep(`导入字体：${cleanName}`);
          toast(`✅ 已导入本地字体「${cleanName}」并立即应用到画布！`);
        } catch (err) {
          toast('加载字体文件失败：' + err.message);
        }
        e.target.value = '';
      });
    }
    if ($('btnResetFonts')) {
      $('btnResetFonts').addEventListener('click', () => {
        state.config.customFonts = { bold_display: '', clean_sans: '', editorial_serif: '', mono_code: '' };
        state.config.letterSpacingDelta = 0;
        state.config.fontWeightOverride = 'auto';
        syncAllControlsFromConfig();
        replanOnly();
        markAllLinesDirty();
        updateChatContextBar();
        recordSessionStep('重置字体搭配');
        toast('已恢复当前字体风格组的默认搭配');
      });
    }
    $('inspScale').addEventListener('input', e => {
      $('inspScaleVal').textContent = e.target.value + '%';
      setLineOverride({ scale: Number(e.target.value) / 100 }, { fast: true });
    });
    $('inspScale').addEventListener('change', () => { replanOnly(); recordSessionStep(`第 ${(state.selectedLineId ?? 0) + 1} 句字号`); });
    if ($('inspLetterSpacing')) {
      $('inspLetterSpacing').addEventListener('input', e => {
        const v = Number(e.target.value);
        $('inspLsVal').textContent = (v > 0 ? '+' : '') + v + '%';
        setLineOverride({ letterSpacing: v / 100 }, { fast: true });
      });
      $('inspLetterSpacing').addEventListener('change', () => { replanOnly(); recordSessionStep(`第 ${(state.selectedLineId ?? 0) + 1} 句字间距`); });
    }
    if ($('inspX')) {
      $('inspX').addEventListener('input', e => {
        const v = Number(e.target.value);
        $('inspXVal').textContent = (v > 0 ? '+' : '') + v + '%';
        setLineOverride({ xOffset: v / 100 }, { fast: true });
      });
      $('inspX').addEventListener('change', () => { replanOnly(); recordSessionStep(`第 ${(state.selectedLineId ?? 0) + 1} 句位置X`); });
    }
    $('inspY').addEventListener('input', e => {
      const v = Number(e.target.value);
      $('inspYVal').textContent = (v > 0 ? '+' : '') + v + '%';
      setLineOverride({ yOffset: v / 100 }, { fast: true });
    });
    $('inspY').addEventListener('change', () => { replanOnly(); recordSessionStep(`第 ${(state.selectedLineId ?? 0) + 1} 句位置Y`); });
    if ($('inspLineSpacing')) {
      $('inspLineSpacing').addEventListener('input', e => {
        const v = Number(e.target.value);
        $('inspLineSpVal').textContent = v + '%';
        setLineOverride({ lineSpacing: v / 100 }, { fast: true });
      });
      $('inspLineSpacing').addEventListener('change', () => { replanOnly(); recordSessionStep(`第 ${(state.selectedLineId ?? 0) + 1} 句行距`); });
    }
    if ($('inspRotate')) {
      $('inspRotate').addEventListener('input', e => {
        const v = Number(e.target.value);
        $('inspRotVal').textContent = (v > 0 ? '+' : '') + v + '°';
        applyLineRenderPropsFast({ rotateDeg: v });
      });
      $('inspRotate').addEventListener('change', () => { updateLineSelectionUI(); recordSessionStep(`第 ${(state.selectedLineId ?? 0) + 1} 句倾斜`); });
    }
    if ($('inspGlow')) {
      $('inspGlow').addEventListener('input', e => {
        const v = Number(e.target.value);
        $('inspGlowVal').textContent = v + '%';
        applyLineRenderPropsFast({ glowStrength: v / 100 });
      });
      $('inspGlow').addEventListener('change', () => { updateLineSelectionUI(); recordSessionStep(`第 ${(state.selectedLineId ?? 0) + 1} 句发光`); });
    }
    if ($('inspStroke')) {
      $('inspStroke').addEventListener('input', e => {
        const v = Number(e.target.value);
        $('inspStrokeVal').textContent = v + ' px';
        applyLineRenderPropsFast({ strokeWidth: v });
      });
      $('inspStroke').addEventListener('change', () => { updateLineSelectionUI(); recordSessionStep(`第 ${(state.selectedLineId ?? 0) + 1} 句描边`); });
    }
    if ($('inspShadow')) {
      $('inspShadow').addEventListener('input', e => {
        const v = Number(e.target.value);
        $('inspShadowVal').textContent = v + '%';
        applyLineRenderPropsFast({ shadowStrength: v / 100 });
      });
      $('inspShadow').addEventListener('change', () => { updateLineSelectionUI(); recordSessionStep(`第 ${(state.selectedLineId ?? 0) + 1} 句投影`); });
    }
    if ($('inspOpacity')) {
      $('inspOpacity').addEventListener('input', e => {
        const v = Number(e.target.value);
        $('inspOpVal').textContent = v + '%';
        applyLineRenderPropsFast({ opacity: v / 100 });
      });
      $('inspOpacity').addEventListener('change', () => { updateLineSelectionUI(); recordSessionStep(`第 ${(state.selectedLineId ?? 0) + 1} 句透明度`); });
    }

    // Per-Line Opt-In 3D Perspective / Corner-Pin & Split Track Export Controls
    const updateLinePerspFromSliders = ({ clearQuad = true } = {}) => {
      if (state.selectedLineId == null) return;
      const id = Number(state.selectedLineId);
      const prev = (state.config.overrides[id] && state.config.overrides[id].perspective) || {};
      const pitch = Number($('inspPerspPitch') ? $('inspPerspPitch').value : 0) || 0;
      const yaw = Number($('inspPerspYaw') ? $('inspPerspYaw').value : 0) || 0;
      const depth = Number($('inspPerspDepth') ? $('inspPerspDepth').value : 55) || 55;
      const quad = clearQuad ? null : (prev.quad || null);
      const isNeutral = Math.abs(pitch) < 0.5 && Math.abs(yaw) < 0.5 && !quad;
      if (clearQuad && state.cornerPinActive) state.cornerPinActive = false;
      applyLineRenderPropsFast({ perspective: isNeutral ? null : { pitch, yaw, depth, quad } });
      const L = state.plan && state.plan.lines.find(x => x.id === id);
      if (L) updatePerspectiveAndSplitInspectorUI(L, state.config.overrides[id] || {});
    };
    if ($('inspPerspPitch')) {
      $('inspPerspPitch').addEventListener('input', () => updateLinePerspFromSliders({ clearQuad: true }));
      $('inspPerspPitch').addEventListener('change', () => { renderLinesList(); recordSessionStep(`第 ${(state.selectedLineId ?? 0) + 1} 句 3D 俯仰`); });
    }
    if ($('inspPerspYaw')) {
      $('inspPerspYaw').addEventListener('input', () => updateLinePerspFromSliders({ clearQuad: true }));
      $('inspPerspYaw').addEventListener('change', () => { renderLinesList(); recordSessionStep(`第 ${(state.selectedLineId ?? 0) + 1} 句 3D 侧立`); });
    }
    if ($('inspPerspDepth')) {
      $('inspPerspDepth').addEventListener('input', () => updateLinePerspFromSliders({ clearQuad: false }));
      $('inspPerspDepth').addEventListener('change', () => { renderLinesList(); recordSessionStep(`第 ${(state.selectedLineId ?? 0) + 1} 句透视强度`); });
    }
    const PERSP_PRESETS = {
      left_wall:  { pitch: 0,   yaw: 34,  depth: 62, label: '左墙面透视' },
      right_wall: { pitch: 0,   yaw: -34, depth: 62, label: '右墙面透视' },
      floor:      { pitch: 42,  yaw: 0,   depth: 66, label: '地面躺平透视' },
      ceiling:    { pitch: -36, yaw: 0,   depth: 62, label: '仰视天顶透视' }
    };
    document.querySelectorAll('.persp-preset-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        if (state.selectedLineId == null) return;
        const p = PERSP_PRESETS[btn.dataset.persp];
        if (!p) return;
        if (state.cornerPinActive) state.cornerPinActive = false;
        applyLineRenderPropsFast({ perspective: { pitch: p.pitch, yaw: p.yaw, depth: p.depth, quad: null } });
        const L = state.plan && state.plan.lines.find(x => x.id === state.selectedLineId);
        if (L && (state.currentTime < L.t || state.currentTime > L.end)) {
          seekTo(L.t + Math.min(0.45, L.dur * 0.35));
        }
        renderLinesList();
        updateInspector();
        recordSessionStep(`第 ${(state.selectedLineId ?? 0) + 1} 句：${p.label}`);
        toast(`📐 已为第 ${(state.selectedLineId ?? 0) + 1} 句开启「${p.label}」（仅本句生效）`);
      });
    });
    if ($('btnResetPersp')) {
      $('btnResetPersp').addEventListener('click', () => {
        if (state.selectedLineId == null) return;
        if (state.cornerPinActive) state.cornerPinActive = false;
        applyLineRenderPropsFast({ perspective: null });
        renderLinesList();
        updateInspector();
        recordSessionStep(`第 ${(state.selectedLineId ?? 0) + 1} 句重置透视`);
        toast('已重置本句 3D 透视');
      });
    }
    if ($('btnToggleCornerPin')) {
      $('btnToggleCornerPin').addEventListener('click', () => {
        if (state.selectedLineId == null) return;
        setCornerPinMode(!state.cornerPinActive);
      });
    }
    if ($('inspSplitExport')) {
      $('inspSplitExport').addEventListener('change', e => {
        if (state.selectedLineId == null) return;
        const mode = e.target.value || 'none';
        state.splitSoloKey = null;
        applyLineRenderPropsFast({ splitExport: mode });
        renderLinesList();
        updateInspector();
        const L = state.plan && state.plan.lines.find(x => x.id === state.selectedLineId);
        const parts = (L && mode !== 'none' && window.KLRenderer.getLineSplitPlan) ? window.KLRenderer.getLineSplitPlan(L, mode) : null;
        recordSessionStep(`第 ${(state.selectedLineId ?? 0) + 1} 句拆轨：${mode}`);
        toast(mode === 'none'
          ? `第 ${(state.selectedLineId ?? 0) + 1} 句已恢复单素材整句导出`
          : `🗂️ 第 ${(state.selectedLineId ?? 0) + 1} 句导出时将拆出 ${parts ? parts.length : 1} 条独立素材（其他句不受影响）`);
      });
    }
    initCornerPinDragHandlers();

    if ($('btnExportThisLine')) {
      $('btnExportThisLine').addEventListener('click', () => {
        if (state.selectedLineId == null) { toast('请先选中要导出的句子'); return; }
        openExportModal('assets', 'current_line');
      });
    }
    $('inspAccent').addEventListener('input', e => {
      if (state.selectedLineId == null) return;
      const prev = state.config.overrides[state.selectedLineId] || {};
      state.config.overrides[state.selectedLineId] = { ...prev, accent: e.target.value };
      state.dirtyLineIds.add(Number(state.selectedLineId));
      applyColorsFast(state.selectedLineId);
      updateLineSelectionUI();
    });
    $('btnResetLine').addEventListener('click', () => {
      if (state.selectedLineId == null) return;
      const targetId = Number(state.selectedLineId);
      state.splitSoloKey = null;
      if (state.cornerPinActive) setCornerPinMode(false);
      delete state.config.overrides[targetId];
      state.dirtyLineIds.add(targetId);
      rebuildFromLrc(true);
      toast('已重置此句为自动编排（已标为待替换）');
    });
    if ($('btnTapSyncLine')) {
      $('btnTapSyncLine').addEventListener('click', () => {
        if (state.tapSync && state.tapSync.active) stopTapSyncLine(state.tapSync.times.length > 0);
        else startTapSyncLine();
      });
    }
    if ($('btnTapSyncHit')) $('btnTapSyncHit').addEventListener('click', recordTapSyncWord);
    if ($('btnTapSyncRestart')) $('btnTapSyncRestart').addEventListener('click', startTapSyncLine);
    if ($('btnTapSyncClear')) $('btnTapSyncClear').addEventListener('click', () => { stopTapSyncLine(false); clearSelectedLineWordTimes(); });
    if ($('btnTapSyncStop')) $('btnTapSyncStop').addEventListener('click', () => stopTapSyncLine(false));

    $('btnJumpLine').addEventListener('click', () => {
      const L = state.plan && state.plan.lines.find(x => x.id === state.selectedLineId);
      if (L) seekTo(L.t + Math.min(0.45, L.dur * 0.35));
    });

    // Export modal (Direct Assets Tab & Jianying Draft Tab)
    if ($('btnToggleFloat')) {
      $('btnToggleFloat').addEventListener('click', () => setFloatCompanionMode(!state.floatMode, true));
    }
    if ($('btnOpenAssetExport')) {
      $('btnOpenAssetExport').addEventListener('click', () => openExportModal('assets'));
    }
    $('btnOpenExport').addEventListener('click', () => openExportModal('draft'));
    if ($('exportModalTabs')) {
      $('exportModalTabs').addEventListener('click', e => {
        const b = e.target.closest('.bp-tab-btn');
        if (!b || state.exporting) return;
        switchExportModalTab(b.dataset.extab);
      });
    }
    if ($('assetScopeCards')) {
      $('assetScopeCards').addEventListener('click', e => {
        const c = e.target.closest('.mode-card');
        if (!c) return;
        state.assetScope = c.dataset.scope;
        updateAssetExportScopeUI();
      });
    }
    if ($('inpAssetDir')) {
      $('inpAssetDir').addEventListener('change', async e => {
        const v = e.target.value.trim();
        if (!v) return;
        state.assetExportDir = v;
        if (state.bridgeOnline) {
          try {
            await fetch('/api/config/asset-dir', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ assetExportDir: v })
            });
            toast('✅ 已记住素材导出目录：' + v);
          } catch (err) {}
        }
      });
    }
    if ($('btnPickAssetDir')) {
      $('btnPickAssetDir').addEventListener('click', async () => {
        if (!state.bridgeOnline) {
          toast('纯网页模式下点击「开始直接导出素材」将自动触发浏览器下载');
          return;
        }
        try {
          const r = await fetch('/api/pick-folder', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ purpose: 'assets', initialPath: $('inpAssetDir').value.trim() || state.assetExportDir })
          });
          const d = await r.json();
          if (d.ok && d.path) {
            $('inpAssetDir').value = d.path;
            state.assetExportDir = d.path;
            toast('✅ 已选定并记住素材导出目录：' + d.path);
          }
        } catch (e) {}
      });
    }
    // Unified N-way Sync for FPS, Format, ClipMode & Smart Render Cache checkboxes across Export Modal & Jianying Bar
    const syncSelectGroup = (ids, onSync) => {
      const els = ids.map(id => $(id)).filter(Boolean);
      for (const el of els) {
        el.addEventListener('change', () => {
          const val = el.value;
          for (const other of els) {
            if (other !== el && [...other.options].some(o => o.value === val)) other.value = val;
          }
          if (onSync) onSync(val);
        });
      }
    };
    syncSelectGroup(['selChatJyFps', 'selExportFps', 'selAssetFps'], () => {
      if ($('exportModal') && $('exportModal').classList.contains('open')) probeAndShowGpuStatus();
    });
    syncSelectGroup(['selChatJyFmt', 'selOverlayFmt', 'selAssetFmt']);
    syncSelectGroup(['selChatJyClipMode', 'selOverlayClipMode']);

    const syncCacheChecks = ['chkReuseRenderCache', 'chkAssetReuseCache', 'chkChatJyReuseCache'].map(id => $(id)).filter(Boolean);
    for (const chk of syncCacheChecks) {
      chk.addEventListener('change', () => {
        state.reuseRenderCache = !!chk.checked;
        for (const other of syncCacheChecks) other.checked = state.reuseRenderCache;
        toast(state.reuseRenderCache ? '⚡ 已开启「复用已渲染素材」（未改动句子跳过重渲）' : '🔁 已关闭缓存复用（每次强制重新渲染全部句子）');
      });
    }

    // Line Selection Quick Toolbar (Right Panel + Compact Jianying Picker)
    const selectDirtyLines = () => {
      state.checkedLineIds.clear();
      for (const id of state.dirtyLineIds) state.checkedLineIds.add(id);
      updateLineSelectionUI();
      if (!state.checkedLineIds.size) toast('当前没有标记为「已改」的句子，可直接勾选任意句');
      else toast(`已勾选 ${state.checkedLineIds.size} 句修改过的歌词`);
    };
    const selectAllLines = () => {
      state.checkedLineIds.clear();
      for (const L of getRenderableLines()) state.checkedLineIds.add(L.id);
      updateLineSelectionUI();
    };
    const clearCheckedLines = () => {
      state.checkedLineIds.clear();
      updateLineSelectionUI();
    };
    if ($('btnLinesSelDirty')) $('btnLinesSelDirty').addEventListener('click', selectDirtyLines);
    if ($('btnLinesSelAll')) $('btnLinesSelAll').addEventListener('click', selectAllLines);
    if ($('btnLinesSelNone')) $('btnLinesSelNone').addEventListener('click', clearCheckedLines);
    if ($('btnPickerSelDirty')) $('btnPickerSelDirty').addEventListener('click', selectDirtyLines);
    if ($('btnPickerSelAll')) $('btnPickerSelAll').addEventListener('click', selectAllLines);
    if ($('btnPickerSelNone')) $('btnPickerSelNone').addEventListener('click', clearCheckedLines);
    if ($('btnChatJyTogglePicker')) {
      $('btnChatJyTogglePicker').addEventListener('click', () => {
        const box = $('chatJyLinePicker');
        if (!box) return;
        const show = box.style.display === 'none';
        box.style.display = show ? 'block' : 'none';
        if (show) renderChatJyLinePicker();
      });
    }
    $('btnCloseExport').addEventListener('click', () => {
      if (!state.exporting) $('exportModal').classList.remove('open');
    });
    $('exportModeCards').addEventListener('click', e => {
      const c = e.target.closest('.mode-card');
      if (!c) return;
      state.exportMode = c.dataset.mode;
      updateExportModalUI();
    });
    $('rngJyFontScale').addEventListener('input', e => {
      $('valJyFontScale').textContent = (Number(e.target.value) / 100).toFixed(2) + 'x';
    });
    $('rngLayerBg').addEventListener('input', e => {
      $('valLayerBg').textContent = (Number(e.target.value) / 100).toFixed(2) + 'x';
    });
    $('rngLayerMid').addEventListener('input', e => {
      $('valLayerMid').textContent = (Number(e.target.value) / 100).toFixed(2) + 'x';
    });
    $('rngLayerHero').addEventListener('input', e => {
      $('valLayerHero').textContent = (Number(e.target.value) / 100).toFixed(2) + 'x';
    });

    // ---- Docked Conversational AI Co-Director Drawer Events ----
    try {
      const savedKey = localStorage.getItem('kl:geminiKey');
      const savedBase = localStorage.getItem('kl:geminiBase');
      if (savedKey) $('inpGeminiKey').value = savedKey;
      if (savedBase) $('inpGeminiBase').value = savedBase;
    } catch (e) {}

    $('btnOpenAI').addEventListener('click', () => {
      const drawer = $('aiDrawer');
      const willOpen = !drawer.classList.contains('open');
      drawer.classList.toggle('open', willOpen);
      if (willOpen) {
        ensureWelcomeChat();
        updateChatContextBar();
        refreshBlueprintsList();
      }
    });
    $('btnCloseAI').addEventListener('click', () => {
      $('aiDrawer').classList.remove('open');
    });

    $('chatModeRow').addEventListener('click', e => {
      const b = e.target.closest('.chat-mode-btn');
      if (!b) return;
      for (const x of $('chatModeRow').children) x.classList.remove('active');
      b.classList.add('active');
      state.chat.mode = b.dataset.mode;
      $('chatGeminiBar').style.display = state.chat.mode === 'gemini' ? 'block' : 'none';
      $('chatAgBar').style.display = state.chat.mode === 'antigravity' ? 'block' : 'none';
      if ($('chatJyBar')) $('chatJyBar').style.display = state.chat.mode === 'jianying' ? 'block' : 'none';
      if (state.chat.mode === 'jianying') {
        refreshJyProjects(true);
        renderQuickChips([
          '把当前视频里的口播停顿和语气词剪掉',
          '给当前视频整体调成电影暖色调并加柔和转场',
          '帮我识别当前视频里的字幕并纠错',
          '把背景音乐音量调柔和并加片尾淡出'
        ]);
      } else {
        renderQuickChips();
      }
    });

    if ($('btnChatJyRefresh')) $('btnChatJyRefresh').addEventListener('click', () => refreshJyProjects(false));
    if ($('btnChatJySplit')) {
      $('btnChatJySplit').addEventListener('click', async () => {
        try {
          const r = await fetch('/api/jy/layout', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ preset: 'side_by_side' })
          });
          const d = await r.json();
          toast(d.ok ? '🪟 已发送剪映左右分屏指令！' : ('分屏失败：' + (d.error || '')));
        } catch (e) { toast('分屏请求失败：' + e.message); }
      });
    }
    if ($('btnChatJyOpen')) {
      $('btnChatJyOpen').addEventListener('click', async () => {
        const sel = $('selChatJyDraft');
        const projectId = sel ? sel.value : '';
        if (!projectId || projectId === '__new__') { toast('请先在下拉框选一个已有的剪映草稿'); return; }
        try {
          const r = await fetch('/api/jy/open', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ kind: 'editor', projectId })
          });
          const d = await r.json();
          toast(d.ok ? '✅ 已在剪映专业版中打开所选草稿！' : ('打开失败：' + (d.error || '')));
        } catch (e) { toast('打开失败：' + e.message); }
      });
    }
    if ($('selChatJyDraft')) {
      $('selChatJyDraft').addEventListener('change', updateChatJyLinkBadge);
    }
    if ($('selChatJyReplaceMode')) {
      $('selChatJyReplaceMode').addEventListener('change', updateLineSelectionUI);
    }
    if ($('btnJyZeroCreditDraft')) {
      $('btnJyZeroCreditDraft').addEventListener('click', runZeroCreditLyricsDraft);
    }
    if ($('btnJyZeroCreditPack')) {
      $('btnJyZeroCreditPack').addEventListener('click', () => openExportModal('assets'));
    }
    const runChatJyRenderPush = async (pushMode, overrideReplaceStrategy = null) => {
      const sel = $('selChatJyDraft');
      const projectId = sel ? sel.value : '';
      const projectName = (sel && sel.selectedIndex >= 0 && sel.value && sel.value !== '__new__')
        ? sel.options[sel.selectedIndex].textContent
        : (state.lrcMeta.title || '当前关联歌词素材');
      const replaceStrategy = overrideReplaceStrategy || (($('selChatJyReplaceMode') && $('selChatJyReplaceMode').value) || 'inplace_lossless');
      const isLosslessSwap = pushMode === 'replace' && replaceStrategy === 'inplace_lossless';
      if (!isLosslessSwap && !projectId) { toast('请先等待或刷新剪映草稿列表'); return; }
      if (!isLosslessSwap && pushMode === 'replace' && projectId === '__new__') {
        toast('MCP 替换请先在上方下拉框选择一个已有的剪映草稿（或改用「🔒 0积分物理无损换源」）！');
        return;
      }

      const fps = Number(($('selChatJyFps') && $('selChatJyFps').value) || ($('selExportFps') && $('selExportFps').value) || 30);
      const format = ($('selChatJyFmt') && $('selChatJyFmt').value) || 'gpu_mp4_screen';
      const clipMode = pushMode === 'replace' ? 'per_line' : (($('selChatJyClipMode') && $('selChatJyClipMode').value) || 'per_line');
      const fmtLabel = format === 'mov_alpha' ? '真透明 MOV' : (format === 'gpu_mp4_green' ? 'GPU 绿幕 MP4' : 'GPU 黑底滤色 MP4');

      let targetIds = null;
      let targetDesc = clipMode === 'per_line' ? `全部 ${getRenderableLines().length} 句（一句一素材）` : '整曲单条视频';
      if (pushMode === 'replace') {
        const target = getTargetReplaceSelection();
        if (!target.ids.length) {
          toast('请先修改或点击「☑ 挑句」勾选要替换的歌词句！');
          return;
        }
        targetIds = target.ids;
        targetDesc = `${target.label}的 ${target.ids.length} 句（#${target.ids.map(id => {
          const idx = getRenderableLines().findIndex(l => l.id === id);
          return idx >= 0 ? (idx + 1) : (id + 1);
        }).join(', #')}）`;
      }

      if (!beginRenderTask(isLosslessSwap ? `🔒 0 积分无损换源（${targetDesc}）…` : `⚡ 渲染并同步到剪映（${targetDesc}）…`)) return;

      ensureWelcomeChat();
      if (!isLosslessSwap && !state.live.jyNoticeShown) {
        state.live.jyNoticeShown = true;
        state.chat.messages.push({
          id: 'jy_notice_' + Date.now(),
          role: 'assistant',
          senderLabel: '剪映服务告知',
          timeStr: new Date().toTimeString().slice(0, 5),
          text: '为完成你的创作任务，本次操作将向本机剪映提供任务要求、所需素材及必要账号和设备信息，相关调用可能消耗「剪映积分」。由剪映完成后实时反馈进度与结果。'
        });
      }

      const statusMsg = {
        id: 'jy_push_' + Date.now(),
        role: 'assistant',
        senderLabel: isLosslessSwap
          ? '🔒 物理无损换源（0 积分）'
          : (pushMode === 'replace' ? '🔄 MCP 按名原地替换' : '⚡ GPU 实时插入剪映'),
        timeStr: new Date().toTimeString().slice(0, 5),
        text: isLosslessSwap
          ? `⏳ 正在以 **${fps} fps** 本地 GPU 渲染 ${targetDesc} 并原子原地覆写原视频源（不动剪映轨道层级与位置）…`
          : `⏳ 正在以 **${fps} fps · ${fmtLabel}** 渲染 ${targetDesc}，准备${pushMode === 'replace' ? '按原素材名原地替换' : '实时插入'} **${projectName}**…`,
        badges: isLosslessSwap
          ? [`🎞️ ${fps} fps`, '🔒 0积分无损换源', '保位置/层级/蒙版']
          : [`🎞️ ${fps} fps`, clipMode === 'per_line' ? '🧩 一句一素材' : '🎞️ 整曲单条', '✂️ 剪映 MCP']
      };
      state.chat.messages.push(statusMsg);
      renderChatMessages();

      try {
        if (isLosslessSwap) {
          const swapRes = await replaceClipsInPlaceLossless({
            projectId,
            projectName,
            lineIds: targetIds,
            format,
            fps,
            onStatus: (pct, txt) => {
              updateRenderTask(pct, txt);
              if ($('chatStatusHint')) $('chatStatusHint').textContent = txt;
              if (pct > 0 && pct < 100) {
                statusMsg.text = `⏳ ${txt}\n- 目标草稿：**${projectName}** · ${targetDesc}`;
                updateChatMessageText(statusMsg);
              }
            }
          });
          if (swapRes.locked) {
            statusMsg.text = `⚠️ **文件正被剪映占用（原文件完好未损坏）**\n- 占用文件：\`${swapRes.lockedFile}\`（第 ${swapRes.lockedLineNum} 句）\n- 原因：剪映当前正打开此草稿并锁定了该视频文件。\n- **两秒解决**：在剪映左上角退回首页，点下方 **「🔁 重试无损换源」** 即可 0 积分 100% 保全位置/层级/蒙版完成替换；或者直接点 **「⚡ 改走 MCP 按名原地替换」** 免退草稿！`;
            statusMsg.replaceActions = {
              retryLossless: () => runChatJyRenderPush('replace', 'inplace_lossless'),
              fallbackMcp: () => runChatJyRenderPush('replace', 'mcp_by_name')
            };
            renderChatMessages();
            toast('剪映正占用该文件：退回剪映首页点重试，或一键改走 MCP 替换！');
            return;
          }
          const sampleFiles = swapRes.swapped.slice(0, 4).map(c => `\`${c.fileName}\``).join('、') + (swapRes.count > 4 ? ` 等共 ${swapRes.count} 条` : '');
          const warnNote = swapRes.warnings && swapRes.warnings.length
            ? `\n- ⚠️ 提示：${swapRes.warnings.join('；')}（若剪映内出现尾部截断/黑帧，可切回「⚡ MCP按名原地替换」更新片段时长）`
            : '';
          statusMsg.text = `✅ **物理无损换源完成（0 积分 · 100% 保留剪映挪动位置、轨道层级、缩放与蒙版）！**\n- 已原地更新 **${swapRes.count} 句**（**${fps} fps** · GPU 均速 **${swapRes.avgFps} fps**）：${sampleFiles}${warnNote}\n- **刷新画面**：若剪映正开着此草稿，在剪映退回首页再点进草稿（约 2 秒）即可看到最新歌词动效！`;
          statusMsg.replaceActions = { restorePaths: swapRes.swappedPaths };
          renderChatMessages();
          toast(`🔒 已无损原地替换 ${swapRes.count} 句视频源（0 积分）！`);
          return;
        }

        const out = await pushLyricsToLiveJianying({
          projectId,
          projectName,
          format,
          fps,
          clipMode,
          mode: pushMode,
          lineIds: targetIds,
          fromChat: true,
          onStatus: (pct, txt) => {
            updateRenderTask(pct, txt);
            if (pct > 0 && pct < 100) {
              statusMsg.text = `⏳ ${txt}\n- 参数：**${fps} fps** · ${fmtLabel} · ${targetDesc}`;
              updateChatMessageText(statusMsg);
            }
          }
        });
        if (out.perLine) {
          const sampleNames = out.batchRender.clips.slice(0, 4).map(c => `\`${c.fileName}\``).join('、') + (out.batchRender.count > 4 ? ` 等共 ${out.batchRender.count} 条` : '');
          statusMsg.text = pushMode === 'replace'
            ? `✅ **已按原素材名原地替换剪映草稿「${projectName}」中的 ${out.batchRender.count} 句！**\n- 替换方式：**按原文件名定位，保留你在剪映里挪动的时间点与轨道层级**（**${fps} fps** · ${formatReuseSummary(out.batchRender)}）\n- 新版本素材：${sampleNames}\n- 剪映回执：${out.done.replyTxt || out.done.status || '完成'}`
            : `✅ **已逐句插入剪映草稿「${projectName}」并建立永久关联！**\n- 渲染参数：**${fps} fps** · ${fmtLabel} · 共 **${out.batchRender.count} 句**独立素材（分 ${out.batchesCount} 批提交 · ${formatReuseSummary(out.batchRender)}）\n- 轨道排布：交替双画中画轨（后续无论你怎么挪动时间或层级，均可「按名原地替换」或「🔒 0 积分物理无损换源」！）\n- 素材文件：${sampleNames}\n- 剪映回执：${out.done.replyTxt || out.done.status || '完成'}`;
        } else {
          statusMsg.text = `✅ **已实时插入剪映草稿「${projectName}」！**\n- 渲染参数：**${fps} fps** · ${fmtLabel} · ${out.rendered.reused ? '⚡ 秒级复用已渲染缓存' : `GPU 编码均速 **${out.rendered.avgFps} fps**`}\n- 成品路径：\`${out.rendered.winPath}\`\n- 剪映回执：${out.done.replyTxt || out.done.status || '完成'}`;
        }
        renderChatMessages();
      } catch (e) {
        if (e.message === 'USER_CANCELLED') {
          statusMsg.text = '⏹ **已手动终止渲染**（未完成的临时文件已清理，原有剪映素材未受损）。';
          renderChatMessages();
          toast('⏹ 已终止渲染');
        } else {
          statusMsg.text = `❌ ${pushMode === 'replace' ? '替换' : '插入'}失败：\`${e.message}\``;
          renderChatMessages();
        }
      } finally {
        if ($('chatStatusHint')) $('chatStatusHint').textContent = 'Enter 发送 · Shift+Enter 换行';
        endRenderTask();
      }
    };

    if ($('btnChatJyPushLyrics')) {
      $('btnChatJyPushLyrics').addEventListener('click', () => runChatJyRenderPush('insert'));
    }
    if ($('btnChatJyReplaceSelected')) {
      $('btnChatJyReplaceSelected').addEventListener('click', () => runChatJyRenderPush('replace'));
    }

    $('btnChatAudit').addEventListener('click', () => {
      sendChatMessage('帮我识别当前歌曲，由 AI 自己决定最合适的视觉速度、字体与整体排版方案');
    });

    $('btnSendChat').addEventListener('click', () => {
      const inp = $('chatInput');
      const v = inp.value.trim();
      if (!v) return;
      inp.value = '';
      sendChatMessage(v);
    });
    $('chatInput').addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        const v = e.target.value.trim();
        if (!v) return;
        e.target.value = '';
        sendChatMessage(v);
      }
    });
    $('btnUndoChat').addEventListener('click', () => undoStep());

    $('btnResetChat').addEventListener('click', () => {
      state.chat.messages = [];
      state.chat.geminiInteractionId = null;
      ensureWelcomeChat();
      toast('已开启新的 AI 导演对话');
    });

    if ($('btnOpenHistory')) {
      $('btnOpenHistory').addEventListener('click', () => openBlueprintModal('history'));
    }
    if ($('btnHistUndo')) {
      $('btnHistUndo').addEventListener('click', () => undoStep());
    }
    if ($('btnHistRedo')) {
      $('btnHistRedo').addEventListener('click', () => redoStep());
    }
    if ($('btnHistSnapNow')) {
      $('btnHistSnapNow').addEventListener('click', async () => {
        const item = await recordPersistentHistory({ kind: 'snapshot', label: '手动保存快照' });
        if (item) toast(`📸 已存入永久历史「${item.songTitle}」！`);
      });
    }
    if ($('inpHistSearch')) {
      $('inpHistSearch').addEventListener('input', renderHistoryTab);
    }
    if ($('btnHistClearAll')) {
      $('btnHistClearAll').addEventListener('click', async () => {
        if (!state.history.persistent.length) return;
        if (!window.confirm('确定清空全部永久历史记录吗？（不会删除蓝图库与自定义组件库）')) return;
        state.history.persistent = [];
        await savePersistentHistory();
        toast('🧹 已清空永久历史记录');
      });
    }
    if ($('btnOpenBlueprints')) {
      $('btnOpenBlueprints').addEventListener('click', () => openBlueprintModal('blueprints'));
    }
    if ($('btnToggleBpDrawer')) {
      $('btnToggleBpDrawer').addEventListener('click', () => openBlueprintModal('blueprints'));
    }
    if ($('btnCloseBlueprints')) {
      $('btnCloseBlueprints').addEventListener('click', () => $('blueprintModal').classList.remove('open'));
    }
    if ($('bpModalTabs')) {
      $('bpModalTabs').addEventListener('click', e => {
        const b = e.target.closest('.bp-tab-btn');
        if (!b) return;
        switchBlueprintModalTab(b.dataset.bptab);
      });
    }
    if ($('btnOpenRendersFromExport')) {
      $('btnOpenRendersFromExport').addEventListener('click', () => {
        if ($('exportModal')) $('exportModal').classList.remove('open');
        openBlueprintModal('renders');
      });
    }
    if ($('btnOpenRendersFromJy')) {
      $('btnOpenRendersFromJy').addEventListener('click', () => openBlueprintModal('renders'));
    }
    if ($('btnRefreshRenders')) {
      $('btnRefreshRenders').addEventListener('click', () => refreshRendersManager());
    }
    if ($('btnOpenRendersDir')) {
      $('btnOpenRendersDir').addEventListener('click', () => {
        const dir = state.rendersCache.data && state.rendersCache.data.rendersDir;
        if (!state.bridgeOnline || !dir) return;
        fetch('/api/open-folder', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: dir })
        }).catch(() => {});
      });
    }
    if ($('btnRendersSelMov')) {
      $('btnRendersSelMov').addEventListener('click', () => {
        state.rendersCache.selected.clear();
        let hit = 0;
        for (const f of getAllRenderFilesFlat()) {
          if (String(f.ext || '').toLowerCase() === '.mov') {
            state.rendersCache.selected.add(f.relPath);
            hit++;
          }
        }
        updateRendersSelectionUI();
        toast(hit > 0 ? `已勾选全部 ${hit} 个大体积 .mov 文件` : '当前目录中没有 .mov 文件');
      });
    }
    if ($('btnRendersSelUnlinked')) {
      $('btnRendersSelUnlinked').addEventListener('click', () => {
        state.rendersCache.selected.clear();
        let hit = 0;
        for (const f of getAllRenderFilesFlat()) {
          if (!f.inRegistry) {
            state.rendersCache.selected.add(f.relPath);
            hit++;
          }
        }
        updateRendersSelectionUI();
        toast(hit > 0 ? `已勾选全部 ${hit} 个未关联草稿的旧文件` : '所有渲染文件当前都已关联草稿');
      });
    }
    if ($('btnRendersSelAll')) {
      $('btnRendersSelAll').addEventListener('click', () => {
        for (const f of getAllRenderFilesFlat()) state.rendersCache.selected.add(f.relPath);
        updateRendersSelectionUI();
      });
    }
    if ($('btnRendersSelNone')) {
      $('btnRendersSelNone').addEventListener('click', () => {
        state.rendersCache.selected.clear();
        updateRendersSelectionUI();
      });
    }
    if ($('btnDeleteSelectedRenders')) {
      $('btnDeleteSelectedRenders').addEventListener('click', () => {
        const paths = Array.from(state.rendersCache.selected);
        if (!paths.length) return;
        const allFiles = getAllRenderFilesFlat();
        let totalBytes = 0;
        let linkedCount = 0;
        for (const f of allFiles) {
          if (state.rendersCache.selected.has(f.relPath)) {
            totalBytes += Number(f.bytes) || 0;
            if (f.inRegistry) linkedCount++;
          }
        }
        deleteRenderRelPaths(paths, {
          label: `已勾选的 ${paths.length} 个文件（共 ${formatFileSize(totalBytes)}）`,
          hasLinkedCount: linkedCount
        });
      });
    }
    if ($('btnSaveCurrentBp')) {
      $('btnSaveCurrentBp').addEventListener('click', async () => {
        const title = ($('inpSaveBpTitle') && $('inpSaveBpTitle').value.trim()) || '';
        const note = ($('inpSaveBpNote') && $('inpSaveBpNote').value.trim()) || '';
        try {
          const res = await saveCurrentBlueprintToDisk({ title, summary: note });
          if (res && res.ok) toast(`✅ 已将本次排版存入蓝图「${res.bp.songTitle}」！`);
        } catch (e) {
          toast('存入蓝图失败：' + e.message);
        }
      });
    }
    if ($('inpBpSearch')) {
      $('inpBpSearch').addEventListener('input', renderBlueprintsCards);
    }
    if ($('btnTogglePasteBp')) {
      $('btnTogglePasteBp').addEventListener('click', () => {
        const r = $('bpPasteRow');
        if (r) r.style.display = r.style.display === 'none' ? 'flex' : 'none';
      });
    }
    if ($('libCatTabs')) {
      $('libCatTabs').addEventListener('click', e => {
        const b = e.target.closest('.lib-cat-btn');
        if (!b) return;
        for (const x of $('libCatTabs').children) x.classList.remove('active');
        b.classList.add('active');
        state.activeLibCat = b.dataset.cat || 'all';
        renderCustomLibraryManager();
      });
    }
    if ($('btnOpenSaveCurrentPreset')) {
      $('btnOpenSaveCurrentPreset').addEventListener('click', () => {
        openSavePresetModal({ label: '当前画布配置', patch: null });
      });
    }
    if ($('btnCloseSavePreset')) {
      $('btnCloseSavePreset').addEventListener('click', () => $('savePresetModal').classList.remove('open'));
    }
    if ($('btnCancelSavePreset')) {
      $('btnCancelSavePreset').addEventListener('click', () => $('savePresetModal').classList.remove('open'));
    }
    if ($('btnConfirmSavePreset')) {
      $('btnConfirmSavePreset').addEventListener('click', confirmSavePresetsFromModal);
    }
    if ($('btnRefreshBps')) $('btnRefreshBps').addEventListener('click', refreshBlueprintsList);

    if ($('btnApplyPastedBp')) {
      $('btnApplyPastedBp').addEventListener('click', async () => {
        const raw = $('txtPasteBlueprint').value.trim();
        if (!raw) { toast('请先粘贴导演蓝图 JSON'); return; }
        try {
          const bp = window.KLDirector.normalizeBlueprint(raw);
          applyDirectorBlueprint(bp, bp.songTitle || '自定义导演蓝图');
          if (state.bridgeOnline) {
            const fname = (bp.songTitle || 'director').replace(/[\\/:*?"<>|]/g, '_') + '_director.json';
            await fetch('/api/blueprints/save', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ fileName: fname, content: JSON.stringify(bp, null, 2) })
            });
            refreshBlueprintsList();
          }
          $('txtPasteBlueprint').value = '';
          if ($('bpPasteRow')) $('bpPasteRow').style.display = 'none';
          if ($('blueprintModal')) $('blueprintModal').classList.remove('open');
        } catch (e) {
          toast('蓝图解析失败：' + e.message);
        }
      });
    }

    if ($('btnImportBpFile')) $('btnImportBpFile').addEventListener('click', () => $('bpFileInput').click());
    if ($('bpFileInput')) {
      $('bpFileInput').addEventListener('change', async e => {
        const f = e.target.files && e.target.files[0];
        if (!f) return;
        try {
          const txt = await f.text();
          const bp = window.KLDirector.normalizeBlueprint(txt);
          applyDirectorBlueprint(bp, f.name);
          if (state.bridgeOnline) {
            await fetch('/api/blueprints/save', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ fileName: f.name, content: JSON.stringify(bp, null, 2) })
            });
            refreshBlueprintsList();
          }
          if ($('blueprintModal')) $('blueprintModal').classList.remove('open');
        } catch (err) {
          toast('导入蓝图失败：' + err.message);
        }
        e.target.value = '';
      });
    }
    if ($('inpDraftRoot')) {
      $('inpDraftRoot').addEventListener('change', async e => {
        const v = e.target.value.trim();
        if (!v) return;
        state.draftRoot = v;
        if (state.bridgeOnline) {
          try {
            await fetch('/api/config/draft-root', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ draftRoot: v })
            });
            toast('✅ 已永久记住剪映草稿目录：' + v);
          } catch (err) {}
        }
      });
    }
    $('btnPickDraftRoot').addEventListener('click', async () => {
      if (!state.bridgeOnline) {
        toast('纯网页模式下请点击「开始生成剪映草稿」，届时将由浏览器选择草稿目录');
        return;
      }
      try {
        const r = await fetch('/api/pick-folder', { method: 'POST' });
        const d = await r.json();
        if (d.ok && d.path) {
          $('inpDraftRoot').value = d.path;
          state.draftRoot = d.path;
          toast('✅ 已更新并记住剪映草稿目录：' + d.path);
        }
      } catch (e) {}
    });
    $('btnRunExport').addEventListener('click', () => {
      if (state.exportTab === 'assets') runDirectAssetExport();
      else runExport();
    });
    $('btnCancelRender').addEventListener('click', cancelActiveRender);
    if ($('btnGlobalCancelRender')) $('btnGlobalCancelRender').addEventListener('click', cancelActiveRender);
    $('btnOpenDraftFolder').addEventListener('click', async () => {
      if (!state.bridgeOnline || !state.lastExportedFolder) return;
      await fetch('/api/open-folder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: state.lastExportedFolder })
      });
    });
  }

  // ---- Double-Click Inline Numeric Editors (All Sliders + Timecode) ----
  function initDoubleClickNumericEditors() {
    const specs = [
      { labelId: 'valLetterSpacing',  inputId: 'rngLetterSpacing',  hardMin: -18, hardMax: 55, step: 1, mode: 'int' },
      { labelId: 'valFontScale',      inputId: 'rngFontScale',      hardMin: 30,  hardMax: 250, step: 5, mode: 'int' },
      { labelId: 'valGlowStrength',   inputId: 'rngGlowStrength',   hardMin: 0,   hardMax: 250, step: 5, mode: 'int' },
      { labelId: 'valShadowStrength', inputId: 'rngShadowStrength', hardMin: 0,   hardMax: 250, step: 5, mode: 'int' },
      { labelId: 'valStrokeWidth',    inputId: 'rngStrokeWidth',    hardMin: 0,   hardMax: 12,  step: 0.5, mode: 'float' },
      { labelId: 'valChaos',          inputId: 'rngChaos',          hardMin: 0,   hardMax: 100, step: 5, mode: 'int' },
      { labelId: 'valCamAmt',         inputId: 'rngCamAmt',         hardMin: 0,   hardMax: 150, step: 5, mode: 'int' },
      { labelId: 'valOffset',         inputId: 'rngOffset',         hardMin: -10000, hardMax: 10000, step: 20, mode: 'int' },
      { labelId: 'inspScaleVal',      inputId: 'inspScale',         hardMin: 30,  hardMax: 250, step: 5, mode: 'int' },
      { labelId: 'inspLsVal',         inputId: 'inspLetterSpacing', hardMin: -18, hardMax: 55,  step: 1, mode: 'int' },
      { labelId: 'inspXVal',          inputId: 'inspX',             hardMin: -50, hardMax: 50,  step: 1, mode: 'int' },
      { labelId: 'inspYVal',          inputId: 'inspY',             hardMin: -50, hardMax: 50,  step: 1, mode: 'int' },
      { labelId: 'inspLineSpVal',     inputId: 'inspLineSpacing',   hardMin: 55,  hardMax: 180, step: 2, mode: 'int' },
      { labelId: 'inspRotVal',        inputId: 'inspRotate',        hardMin: -45, hardMax: 45,  step: 1, mode: 'int' },
      { labelId: 'inspGlowVal',       inputId: 'inspGlow',          hardMin: 0,   hardMax: 250, step: 5, mode: 'int' },
      { labelId: 'inspStrokeVal',     inputId: 'inspStroke',        hardMin: 0,   hardMax: 12,  step: 0.5, mode: 'float' },
      { labelId: 'inspShadowVal',     inputId: 'inspShadow',        hardMin: 0,   hardMax: 250, step: 5, mode: 'int' },
      { labelId: 'inspOpVal',         inputId: 'inspOpacity',       hardMin: 15,  hardMax: 100, step: 2, mode: 'int' },
      { labelId: 'inspPerspPitchVal', inputId: 'inspPerspPitch',    hardMin: -65, hardMax: 65,  step: 1, mode: 'int' },
      { labelId: 'inspPerspYawVal',   inputId: 'inspPerspYaw',      hardMin: -65, hardMax: 65,  step: 1, mode: 'int' },
      { labelId: 'inspPerspDepthVal', inputId: 'inspPerspDepth',    hardMin: 15,  hardMax: 100, step: 2, mode: 'int' },
      { labelId: 'valJyFontScale',    inputId: 'rngJyFontScale',    hardMin: 30,  hardMax: 250, step: 5, mode: 'mul' },
      { labelId: 'valLayerBg',        inputId: 'rngLayerBg',        hardMin: 30,  hardMax: 250, step: 5, mode: 'mul' },
      { labelId: 'valLayerMid',       inputId: 'rngLayerMid',       hardMin: 30,  hardMax: 250, step: 5, mode: 'mul' },
      { labelId: 'valLayerHero',      inputId: 'rngLayerHero',      hardMin: 30,  hardMax: 250, step: 5, mode: 'mul' }
    ];

    for (const sp of specs) {
      const lbl = $(sp.labelId);
      const rng = $(sp.inputId);
      if (!lbl || !rng) continue;
      lbl.classList.add('num-editable');
      lbl.title = '双击直接输入数字（Enter 确认 · Esc 取消）';

      lbl.addEventListener('dblclick', e => {
        e.preventDefault();
        e.stopPropagation();
        if (lbl.dataset.editing === '1') return;
        lbl.dataset.editing = '1';

        const prevText = lbl.textContent;
        const curRaw = Number(rng.value);
        const initVal = sp.mode === 'mul' ? (curRaw / 100).toFixed(2) : String(curRaw);

        const inp = document.createElement('input');
        inp.type = 'text';
        inp.className = 'num-inline-edit';
        inp.value = initVal;
        lbl.textContent = '';
        lbl.appendChild(inp);
        inp.focus();
        inp.select();

        let finished = false;
        const finish = (commit) => {
          if (finished) return;
          finished = true;
          lbl.dataset.editing = '0';
          if (commit) {
            const cleaned = inp.value.trim().replace(/[%xXmsMSpxPX°\s]/g, '');
            const parsed = Number(cleaned);
            if (Number.isFinite(parsed)) {
              let sliderVal = parsed;
              if (sp.mode === 'mul') {
                // Accept both multiplier (e.g. 1.25) and percentage integer (e.g. 125)
                sliderVal = Math.abs(parsed) <= 10 ? Math.round(parsed * 100) : Math.round(parsed);
              } else if (sp.mode === 'float') {
                sliderVal = Math.round(parsed * 2) / 2;
              } else {
                sliderVal = Math.round(parsed);
              }
              sliderVal = Math.max(sp.hardMin, Math.min(sp.hardMax, sliderVal));
              if (sliderVal < Number(rng.min)) rng.min = String(sliderVal);
              if (sliderVal > Number(rng.max)) rng.max = String(sliderVal);
              rng.value = String(sliderVal);
              rng.dispatchEvent(new Event('input', { bubbles: true }));
              rng.dispatchEvent(new Event('change', { bubbles: true }));
              return;
            }
          }
          lbl.textContent = prevText;
        };

        inp.addEventListener('keydown', ev => {
          ev.stopPropagation();
          if (ev.key === 'Enter') { ev.preventDefault(); finish(true); }
          else if (ev.key === 'Escape') { ev.preventDefault(); finish(false); }
          else if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
            ev.preventDefault();
            const cur = Number(inp.value.trim().replace(/[%xXmsMSpxPX°\s]/g, ''));
            if (Number.isFinite(cur)) {
              const delta = (ev.key === 'ArrowUp' ? 1 : -1) * (sp.mode === 'mul' ? 0.05 : sp.step);
              inp.value = sp.mode === 'mul' ? (cur + delta).toFixed(2)
                : sp.mode === 'float' ? (Math.round((cur + delta) * 2) / 2).toFixed(1)
                : String(Math.round(cur + delta));
              inp.select();
            }
          }
        });
        inp.addEventListener('blur', () => finish(true));
      });
    }

    // Also enable double-click on transport #timecode to jump to exact time (e.g. 1:25 or 42.5)
    const tc = $('timecode');
    if (tc) {
      tc.classList.add('num-editable');
      tc.title = '双击输入秒数或 分:秒（如 01:15 或 12.5）精准跳转';
      tc.addEventListener('dblclick', e => {
        e.preventDefault();
        if (tc.dataset.editing === '1') return;
        tc.dataset.editing = '1';
        const prevText = tc.textContent;
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.className = 'num-inline-edit wide';
        inp.value = (state.currentTime || 0).toFixed(2);
        tc.textContent = '';
        tc.appendChild(inp);
        inp.focus();
        inp.select();

        let done = false;
        const finish = (commit) => {
          if (done) return;
          done = true;
          tc.dataset.editing = '0';
          if (commit) {
            const raw = inp.value.trim();
            let sec = NaN;
            if (raw.includes(':')) {
              const parts = raw.split(':').map(Number);
              if (parts.length === 2 && parts.every(Number.isFinite)) sec = parts[0] * 60 + parts[1];
            } else {
              sec = Number(raw);
            }
            if (Number.isFinite(sec) && sec >= 0) {
              seekTo(sec);
              return;
            }
          }
          tc.textContent = prevText;
        };
        inp.addEventListener('keydown', ev => {
          ev.stopPropagation();
          if (ev.key === 'Enter') { ev.preventDefault(); finish(true); }
          else if (ev.key === 'Escape') { ev.preventDefault(); finish(false); }
        });
        inp.addEventListener('blur', () => finish(true));
      });
    }
  }

  function formatRatioLabel(w, h) {
    const ww = Number(w) || 1920, hh = Number(h) || 1080;
    const ar = ww / Math.max(1, hh);
    if (ar >= 2.1) return '2.39:1';
    if (Math.abs(ar - 16 / 9) < 0.05) return '16:9';
    if (Math.abs(ar - 9 / 16) < 0.05) return '9:16';
    if (Math.abs(ar - 4 / 3) < 0.05) return '4:3';
    if (Math.abs(ar - 1) < 0.05) return '1:1';
    return `${ww}×${hh}`;
  }

  function formatRatioFileTag(w, h) {
    const lbl = formatRatioLabel(w, h);
    if (lbl === '2.39:1') return '239x100';
    return lbl.replace(':', 'x');
  }

  // ---- Draggable Workspace Splitters + Resizable Preview Display Window ----
  let _previewZoomScale = null; // null = auto-fit 100%, number (0.35..2.20) = custom display size multiplier
  const LAYOUT_STORAGE_KEY = 'kl_ui_layout_sizes_v1';

  function loadSavedLayoutSizes() {
    try { return JSON.parse(localStorage.getItem(LAYOUT_STORAGE_KEY) || '{}') || {}; }
    catch { return {}; }
  }
  function saveLayoutSizes(patch) {
    try {
      const cur = loadSavedLayoutSizes();
      localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify({ ...cur, ...patch }));
    } catch {}
  }

  function computeFittedCanvasSize() {
    const wrap = $('canvasWrap');
    const cW = Math.max(1, state.config.width || 1920);
    const cH = Math.max(1, state.config.height || 1080);
    if (!wrap) return { w: 640, h: 360 };
    const pad = state.floatMode ? 16 : 36;
    const availW = Math.max(120, wrap.clientWidth - pad);
    const availH = Math.max(80, wrap.clientHeight - pad);
    const ar = cW / cH;
    let fitW = availW;
    let fitH = fitW / ar;
    if (fitH > availH) {
      fitH = availH;
      fitW = fitH * ar;
    }
    return { w: Math.max(100, Math.round(fitW)), h: Math.max(60, Math.round(fitH)) };
  }

  function refreshPreviewFrameSize() {
    const frame = $('canvasFrame');
    const wrap = $('canvasWrap');
    const btnVal = $('btnStageZoomReset');
    if (!frame || !wrap || !canvas) return;
    if (state.floatMode || _previewZoomScale == null) {
      frame.classList.remove('custom-size');
      wrap.classList.remove('is-custom-zoom');
      canvas.style.width = '';
      canvas.style.height = '';
      if (btnVal) btnVal.textContent = '适应';
      return;
    }
    const fit = computeFittedCanvasSize();
    const w = Math.max(160, Math.round(fit.w * _previewZoomScale));
    const h = Math.max(90, Math.round(fit.h * _previewZoomScale));
    frame.classList.add('custom-size');
    wrap.classList.add('is-custom-zoom');
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    if (btnVal) btnVal.textContent = `${Math.round(_previewZoomScale * 100)}%`;
  }

  function setPreviewZoom(scale) {
    if (scale == null) {
      _previewZoomScale = null;
    } else {
      _previewZoomScale = Math.max(0.35, Math.min(2.2, Math.round(scale * 100) / 100));
    }
    refreshPreviewFrameSize();
  }

  function setStageExpanded(expanded) {
    const on = !!expanded;
    document.body.classList.toggle('stage-expanded', on);
    const btn = $('btnStageExpand');
    if (btn) {
      btn.classList.toggle('active', on);
      btn.textContent = on ? '⊡' : '⛶';
      btn.title = on ? '还原左右侧栏 (快捷键 Tab / Esc)' : '纯净大画布：一键收起左右侧栏 (快捷键 Tab)';
    }
    requestAnimationFrame(() => refreshPreviewFrameSize());
  }

  function setSidePanelHidden(side, hidden, persist = true) {
    const cls = side === 'left' ? 'hide-left-panel' : 'hide-right-panel';
    const btn = $(side === 'left' ? 'btnToggleLeftPanel' : 'btnToggleRightPanel');
    if (document.body.classList.contains('stage-expanded') && !hidden) {
      setStageExpanded(false);
    }
    document.body.classList.toggle(cls, !!hidden);
    if (btn) {
      btn.classList.toggle('panel-hidden-active', !!hidden);
      btn.title = side === 'left'
        ? (hidden ? '显示左侧栏 (快捷键 [ )' : '隐藏左侧栏 (快捷键 [ )')
        : (hidden ? '显示右侧栏 (快捷键 ] )' : '隐藏右侧栏 (快捷键 ] )');
    }
    if (persist) {
      try { localStorage.setItem(side === 'left' ? 'kl:hideLeft' : 'kl:hideRight', hidden ? '1' : '0'); } catch {}
    }
    requestAnimationFrame(() => refreshPreviewFrameSize());
  }

  function toggleSidePanel(side) {
    const cls = side === 'left' ? 'hide-left-panel' : 'hide-right-panel';
    setSidePanelHidden(side, !document.body.classList.contains(cls), true);
  }

  function clampWorkspaceSplittersForViewport() {
    if (state.floatMode || document.body.classList.contains('stage-expanded')) return;
    const vw = window.innerWidth || 1440;
    const minStage = vw < 960 ? 200 : 280;
    const rootStyle = document.documentElement.style;
    const curL = parseInt(rootStyle.getPropertyValue('--left-w'), 10) || (vw < 1080 ? 250 : 300);
    const curR = parseInt(rootStyle.getPropertyValue('--right-w'), 10) || (vw < 1080 ? 260 : 320);
    if (curL + curR + minStage + 12 > vw) {
      const avail = Math.max(360, vw - minStage - 12);
      const ratioL = curL / Math.max(1, curL + curR);
      const nextL = Math.max(190, Math.round(avail * ratioL));
      const nextR = Math.max(190, avail - nextL);
      rootStyle.setProperty('--left-w', nextL + 'px');
      rootStyle.setProperty('--right-w', nextR + 'px');
    }
  }

  function initWorkspaceResizers() {
    const saved = loadSavedLayoutSizes();
    if (saved.leftW >= 200 && saved.leftW <= 460) {
      document.documentElement.style.setProperty('--left-w', saved.leftW + 'px');
    }
    if (saved.rightW >= 210 && saved.rightW <= 500) {
      document.documentElement.style.setProperty('--right-w', saved.rightW + 'px');
    }
    if (saved.floatStageH >= 130 && saved.floatStageH <= 520) {
      document.documentElement.style.setProperty('--float-stage-h', saved.floatStageH + 'px');
    }
    clampWorkspaceSplittersForViewport();

    // 1. Left & Right Workspace Panel Splitters
    const bindColResizer = (elId, side) => {
      const el = $(elId);
      if (!el) return;
      el.addEventListener('pointerdown', ev => {
        if (state.floatMode || document.body.classList.contains('stage-expanded')) return;
        ev.preventDefault();
        el.classList.add('dragging');
        el.setPointerCapture(ev.pointerId);
        const startX = ev.clientX;
        const prop = side === 'left' ? '--left-w' : '--right-w';
        const panelEl = document.querySelector(side === 'left' ? '.panel-left' : '.panel-right');
        const startW = panelEl ? panelEl.getBoundingClientRect().width : (side === 'left' ? 300 : 320);
        const otherEl = document.querySelector(side === 'left' ? '.panel-right' : '.panel-left');
        const otherW = otherEl ? otherEl.getBoundingClientRect().width : 300;
        const minW = side === 'left' ? 200 : 210;
        const maxW = Math.max(minW, Math.min(side === 'left' ? 460 : 500, (window.innerWidth || 1440) - otherW - 240));
        let finalW = startW;

        const onMove = me => {
          const dx = me.clientX - startX;
          finalW = Math.round(Math.max(minW, Math.min(maxW, startW + (side === 'left' ? dx : -dx))));
          document.documentElement.style.setProperty(prop, finalW + 'px');
          refreshPreviewFrameSize();
        };
        const onUp = () => {
          el.classList.remove('dragging');
          el.removeEventListener('pointermove', onMove);
          el.removeEventListener('pointerup', onUp);
          el.removeEventListener('pointercancel', onUp);
          saveLayoutSizes(side === 'left' ? { leftW: finalW } : { rightW: finalW });
        };
        el.addEventListener('pointermove', onMove);
        el.addEventListener('pointerup', onUp);
        el.addEventListener('pointercancel', onUp);
      });
      el.addEventListener('dblclick', () => {
        const defW = side === 'left' ? 300 : 320;
        document.documentElement.style.setProperty(side === 'left' ? '--left-w' : '--right-w', defW + 'px');
        saveLayoutSizes(side === 'left' ? { leftW: defW } : { rightW: defW });
        refreshPreviewFrameSize();
      });
    };
    bindColResizer('resizerLeft', 'left');
    bindColResizer('resizerRight', 'right');

    // 2. Compact Companion Mode Horizontal Preview Height Resizer
    const fRes = $('resizerFloatStage');
    if (fRes) {
      fRes.addEventListener('pointerdown', ev => {
        if (!state.floatMode) return;
        ev.preventDefault();
        fRes.classList.add('dragging');
        fRes.setPointerCapture(ev.pointerId);
        const startY = ev.clientY;
        const ws = document.querySelector('.workspace');
        const startH = ws ? ws.getBoundingClientRect().height : 214;
        const maxH = Math.max(180, Math.round((window.innerHeight || 760) * 0.68));
        let finalH = startH;

        const onMove = me => {
          finalH = Math.round(Math.max(130, Math.min(maxH, startH + (me.clientY - startY))));
          document.documentElement.style.setProperty('--float-stage-h', finalH + 'px');
        };
        const onUp = () => {
          fRes.classList.remove('dragging');
          fRes.removeEventListener('pointermove', onMove);
          fRes.removeEventListener('pointerup', onUp);
          fRes.removeEventListener('pointercancel', onUp);
          saveLayoutSizes({ floatStageH: finalH });
        };
        fRes.addEventListener('pointermove', onMove);
        fRes.addEventListener('pointerup', onUp);
        fRes.addEventListener('pointercancel', onUp);
      });
      fRes.addEventListener('dblclick', () => {
        document.documentElement.style.setProperty('--float-stage-h', '214px');
        saveLayoutSizes({ floatStageH: 214 });
      });
    }

    // 3. Direct Canvas Corner Drag-Resize Handle + Toolbar Zoom/Expand Buttons + Ctrl+Wheel
    const handle = $('canvasResizeHandle');
    if (handle) {
      handle.addEventListener('pointerdown', ev => {
        if (state.floatMode) return;
        ev.preventDefault();
        handle.classList.add('dragging');
        handle.setPointerCapture(ev.pointerId);
        const startX = ev.clientX;
        const startY = ev.clientY;
        const rect = canvas.getBoundingClientRect();
        const fit = computeFittedCanvasSize();
        const startScale = _previewZoomScale != null ? _previewZoomScale : Math.max(0.35, rect.width / Math.max(1, fit.w));

        const onMove = me => {
          const dx = me.clientX - startX;
          const dy = me.clientY - startY;
          const rx = dx / Math.max(120, fit.w);
          const ry = dy / Math.max(80, fit.h);
          const deltaScale = (Math.abs(rx) >= Math.abs(ry) ? rx : ry) * 2.0;
          setPreviewZoom(startScale + deltaScale);
        };
        const onUp = () => {
          handle.classList.remove('dragging');
          handle.removeEventListener('pointermove', onMove);
          handle.removeEventListener('pointerup', onUp);
          handle.removeEventListener('pointercancel', onUp);
        };
        handle.addEventListener('pointermove', onMove);
        handle.addEventListener('pointerup', onUp);
        handle.addEventListener('pointercancel', onUp);
      });
      handle.addEventListener('dblclick', () => setPreviewZoom(null));
    }

    if ($('btnStageZoomOut')) {
      $('btnStageZoomOut').addEventListener('click', () => setPreviewZoom((_previewZoomScale ?? 1.0) - 0.15));
    }
    if ($('btnStageZoomIn')) {
      $('btnStageZoomIn').addEventListener('click', () => setPreviewZoom((_previewZoomScale ?? 1.0) + 0.15));
    }
    if ($('btnStageZoomReset')) {
      $('btnStageZoomReset').addEventListener('click', () => setPreviewZoom(null));
    }
    if ($('btnToggleLeftPanel')) {
      $('btnToggleLeftPanel').addEventListener('click', () => toggleSidePanel('left'));
    }
    if ($('btnToggleRightPanel')) {
      $('btnToggleRightPanel').addEventListener('click', () => toggleSidePanel('right'));
    }
    try {
      if (localStorage.getItem('kl:hideLeft') === '1') setSidePanelHidden('left', true, false);
      if (localStorage.getItem('kl:hideRight') === '1') setSidePanelHidden('right', true, false);
    } catch {}
    if ($('btnStageExpand')) {
      $('btnStageExpand').addEventListener('click', () => {
        setStageExpanded(!document.body.classList.contains('stage-expanded'));
      });
    }
    if ($('canvasWrap')) {
      $('canvasWrap').addEventListener('wheel', ev => {
        if (!ev.ctrlKey || state.floatMode) return;
        ev.preventDefault();
        const step = ev.deltaY < 0 ? 0.1 : -0.1;
        setPreviewZoom((_previewZoomScale ?? 1.0) + step);
      }, { passive: false });
    }

    window.addEventListener('resize', () => {
      clampWorkspaceSplittersForViewport();
      refreshPreviewFrameSize();
    });
  }

  // ---- Unified Compact Companion Mode Toggle (Normal Window Z-Order, NO Forced TopMost) ----
  async function setFloatCompanionMode(enabled, syncWindow = true) {
    state.floatMode = !!enabled;
    if (state.floatMode) setStageExpanded(false);
    document.body.classList.toggle('float-mode', state.floatMode);
    refreshPreviewFrameSize();
    const btn = $('btnToggleFloat');
    if (btn) btn.textContent = state.floatMode ? '🗖 完整工作台' : '🪟 精简侧栏';

    if (state.floatMode) {
      $('aiDrawer').classList.add('open');
      ensureWelcomeChat();
      updateChatContextBar();
      refreshBlueprintsList();
    }

    if (syncWindow && state.bridgeOnline) {
      try {
        await fetch('/api/window/topmost', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            enabled: false,
            dockRight: state.floatMode,
            expand: !state.floatMode
          })
        });
      } catch (e) {}
    }
    if (syncWindow) {
      toast(state.floatMode
        ? '🪟 已切换为精简伴侣侧栏（普通窗口，不强制置顶）'
        : '🗖 已切换回完整工作台');
    }
  }

  // ---- Live Jianying / NLE Window Preview Capture (Single Snapshot + Continuous Live Feed + Interactive Crop) ----
  const DEFAULT_JY_CROP = { x: 0.28, y: 0.08, w: 0.44, h: 0.48 };
  const LIVE_CAP_KEY = 'kl:liveCaptureCfg_v1';
  const liveCap = {
    bitmap: null,
    active: false,
    inFlight: false,
    timer: 0,
    fpsTimes: [],
    lastTitle: '',
    lastW: 0,
    lastH: 0,
    cfg: (() => {
      try {
        const raw = localStorage.getItem(LIVE_CAP_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        if (parsed && parsed.crop) {
          return {
            sourceMode: parsed.sourceMode === 'draft' ? 'draft' : 'window',
            draftName: parsed.draftName || '',
            hwnd: parsed.hwnd || 'auto',
            crop: {
              x: Math.max(0, Math.min(0.95, Number(parsed.crop.x) || 0)),
              y: Math.max(0, Math.min(0.95, Number(parsed.crop.y) || 0)),
              w: Math.max(0.05, Math.min(1, Number(parsed.crop.w) || 0.44)),
              h: Math.max(0.05, Math.min(1, Number(parsed.crop.h) || 0.48))
            },
            dim: Number.isFinite(Number(parsed.dim)) ? Math.max(0, Math.min(0.65, Number(parsed.dim))) : 0.12
          };
        }
      } catch {}
      return { sourceMode: 'window', draftName: '', hwnd: 'auto', crop: { ...DEFAULT_JY_CROP }, dim: 0.12 };
    })()
  };

  function saveLiveCapCfg() {
    try { localStorage.setItem(LIVE_CAP_KEY, JSON.stringify(liveCap.cfg)); } catch {}
  }

  function setLiveCapStatus(txt, isErr = false) {
    const el = $('liveCaptureStatus');
    if (!el) return;
    el.textContent = txt;
    el.style.color = isErr ? '#fca5a5' : '#94a3b8';
  }

  function updateLiveCaptureBtnUI() {
    const btn = $('btnCaptureLive');
    if (!btn) return;
    btn.classList.toggle('live-on', liveCap.active);
    btn.textContent = liveCap.active ? '🔴 停止捕获' : '📡 持续捕获';
  }

  async function decodeBlobToDrawable(blob) {
    if (typeof createImageBitmap === 'function') {
      return await createImageBitmap(blob);
    }
    return await new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = e => { URL.revokeObjectURL(url); reject(e); };
      img.src = url;
    });
  }

  async function fetchLiveCaptureFrame({ highRes = false, silent = false, fromLiveLoop = false } = {}) {
    if (liveCap.inFlight) return { ok: false, skipped: true };
    liveCap.inFlight = true;
    try {
      const c = liveCap.cfg.crop;
      const cropStr = `${c.x.toFixed(4)},${c.y.toFixed(4)},${c.w.toFixed(4)},${c.h.toFixed(4)}`;
      const maxW = highRes ? 1920 : 1280;
      const q = highRes ? 92 : 76;
      const url = `/api/capture/frame?hwnd=${encodeURIComponent(liveCap.cfg.hwnd || 'auto')}&crop=${cropStr}&maxW=${maxW}&q=${q}&_t=${Date.now()}`;
      const resp = await fetch(url, { cache: 'no-store' });
      if (fromLiveLoop && !liveCap.active) return { ok: false, cancelled: true };
      if (!resp.ok) {
        let errObj = null;
        try { errObj = await resp.json(); } catch {}
        const msg = (errObj && errObj.error) || `无法捕获目标窗口 (HTTP ${resp.status})`;
        setLiveCapStatus(msg, true);
        if (!silent) toast('⚠️ ' + msg);
        return { ok: false, code: (errObj && errObj.code) || 'err', error: msg };
      }
      const blob = await resp.blob();
      if (fromLiveLoop && !liveCap.active) return { ok: false, cancelled: true };
      const drawable = await decodeBlobToDrawable(blob);
      if (fromLiveLoop && !liveCap.active) {
        if (drawable && typeof drawable.close === 'function') { try { drawable.close(); } catch {} }
        return { ok: false, cancelled: true };
      }
      const prev = liveCap.bitmap;
      liveCap.bitmap = drawable;
      if (prev && typeof prev.close === 'function') {
        try { prev.close(); } catch {}
      }
      const rawTitle = resp.headers.get('X-Capture-Title') || '';
      try { liveCap.lastTitle = decodeURIComponent(rawTitle); } catch { liveCap.lastTitle = rawTitle; }
      liveCap.lastW = Number(resp.headers.get('X-Capture-Width')) || drawable.width || 0;
      liveCap.lastH = Number(resp.headers.get('X-Capture-Height')) || drawable.height || 0;

      const shortTitle = (liveCap.lastTitle || '剪映窗口').slice(0, 18);
      if (liveCap.active) {
        const now = performance.now();
        liveCap.fpsTimes.push(now);
        while (liveCap.fpsTimes.length && now - liveCap.fpsTimes[0] > 1500) liveCap.fpsTimes.shift();
        const fps = liveCap.fpsTimes.length >= 2
          ? Math.round(((liveCap.fpsTimes.length - 1) * 1000) / Math.max(1, now - liveCap.fpsTimes[0]))
          : 1;
        setLiveCapStatus(`🔴 实时中 ${fps}fps · ${shortTitle} (${liveCap.lastW}×${liveCap.lastH})`);
      } else {
        setLiveCapStatus(`📷 已抓拍 · ${shortTitle} (${liveCap.lastW}×${liveCap.lastH})`);
      }
      drawNow();
      return { ok: true, width: liveCap.lastW, height: liveCap.lastH, title: liveCap.lastTitle };
    } catch (err) {
      const msg = '本地桥接未响应，无法捕获窗口';
      setLiveCapStatus(msg, true);
      if (!silent) toast('⚠️ ' + msg);
      return { ok: false, error: msg };
    } finally {
      liveCap.inFlight = false;
    }
  }

  async function captureLiveFrameOnce({ silentNotFound = false } = {}) {
    if (liveCap.active) stopLiveCapture(true);
    if (state.bgMode !== 'live') setBgMode('live');
    setLiveCapStatus('📷 正在抓拍剪映画面…');
    const r = await fetchLiveCaptureFrame({ highRes: true, silent: silentNotFound });
    if (r.ok && !silentNotFound) {
      toast(`📷 已抓拍当前预览帧（${r.width}×${r.height}），可直接排版/3D贴面（导出自动隐藏）`);
    }
    return r;
  }

  function scheduleNextLiveTick(delayMs = 80) {
    clearTimeout(liveCap.timer);
    if (!liveCap.active) return;
    liveCap.timer = setTimeout(async () => {
      if (!liveCap.active) return;
      const renderingExport = $('globalRenderBar') && $('globalRenderBar').style.display !== 'none';
      if (document.hidden || renderingExport) {
        scheduleNextLiveTick(350);
        return;
      }
      const r = await fetchLiveCaptureFrame({ highRes: false, silent: true, fromLiveLoop: true });
      if (!liveCap.active) return;
      // Back off gently if Jianying is temporarily closed or minimized
      scheduleNextLiveTick(r.ok ? 80 : 900);
    }, delayMs);
  }

  async function startLiveCapture() {
    if (state.bgMode !== 'live') setBgMode('live');
    liveCap.active = true;
    liveCap.fpsTimes = [];
    updateLiveCaptureBtnUI();
    setLiveCapStatus('📡 正在连接剪映实时画面…');
    const first = await fetchLiveCaptureFrame({ highRes: false, silent: false });
    if (!first.ok && first.code === 'not_found') {
      liveCap.active = false;
      updateLiveCaptureBtnUI();
      return;
    }
    if (liveCap.active) {
      toast('📡 已开启剪映持续实时捕获（拖动剪映时间轴将同步更新幕布底图）');
      scheduleNextLiveTick(80);
    }
  }

  function stopLiveCapture(silent = false) {
    const wasOn = liveCap.active;
    liveCap.active = false;
    clearTimeout(liveCap.timer);
    liveCap.timer = 0;
    updateLiveCaptureBtnUI();
    if (wasOn && !silent) {
      setLiveCapStatus(liveCap.bitmap ? `⏸ 已停止实时捕获（保留最后一帧 ${liveCap.lastW}×${liveCap.lastH}）` : '已停止捕获');
      toast('⏸ 已停止持续捕获，保留当前参考画面');
    }
  }

  // ---- Interactive Visual Crop Modal for Selecting Exact Jianying Player Viewport ----
  const cropModalState = {
    img: null,
    rect: { ...DEFAULT_JY_CROP },
    hwnd: 'auto',
    drag: null
  };

  function drawCropModalCanvas() {
    const cvs = $('captureCropCanvas');
    if (!cvs) return;
    const cctx = cvs.getContext('2d');
    const W = cvs.width, H = cvs.height;
    cctx.clearRect(0, 0, W, H);
    if (!cropModalState.img) return;
    cctx.drawImage(cropModalState.img, 0, 0, W, H);

    const r = cropModalState.rect;
    const rx = Math.round(r.x * W);
    const ry = Math.round(r.y * H);
    const rw = Math.round(r.w * W);
    const rh = Math.round(r.h * H);

    // Dim outside selected crop region
    cctx.save();
    cctx.fillStyle = 'rgba(0, 0, 0, 0.62)';
    cctx.fillRect(0, 0, W, ry);
    cctx.fillRect(0, ry + rh, W, H - (ry + rh));
    cctx.fillRect(0, ry, rx, rh);
    cctx.fillRect(rx + rw, ry, W - (rx + rw), rh);

    // Crisp cyan border + rule-of-thirds guides
    cctx.strokeStyle = '#22d3ee';
    cctx.lineWidth = 2.5;
    cctx.strokeRect(rx + 1, ry + 1, Math.max(2, rw - 2), Math.max(2, rh - 2));

    cctx.strokeStyle = 'rgba(34, 211, 238, 0.35)';
    cctx.lineWidth = 1;
    cctx.setLineDash([5, 4]);
    for (const f of [1 / 3, 2 / 3]) {
      cctx.beginPath();
      cctx.moveTo(rx + rw * f, ry); cctx.lineTo(rx + rw * f, ry + rh);
      cctx.moveTo(rx, ry + rh * f); cctx.lineTo(rx + rw, ry + rh * f);
      cctx.stroke();
    }
    cctx.setLineDash([]);

    // 4 corner handles
    cctx.fillStyle = '#22d3ee';
    const hs = 9;
    for (const [hx, hy] of [[rx, ry], [rx + rw, ry], [rx + rw, ry + rh], [rx, ry + rh]]) {
      cctx.fillRect(hx - hs / 2, hy - hs / 2, hs, hs);
    }
    cctx.restore();

    const meta = $('cropRectMeta');
    if (meta) {
      meta.textContent = `已选区域：X ${Math.round(r.x * 100)}% · Y ${Math.round(r.y * 100)}% · 宽 ${Math.round(r.w * 100)}% × 高 ${Math.round(r.h * 100)}%（按窗口比例自动适应缩放）`;
    }
  }

  async function refreshCropModalShot() {
    const msgEl = $('cropEmptyMsg');
    const cvs = $('captureCropCanvas');
    if (msgEl) { msgEl.textContent = '正在抓取目标窗口完整画面…'; msgEl.style.display = 'flex'; }
    try {
      const resp = await fetch(`/api/capture/frame?hwnd=${encodeURIComponent(cropModalState.hwnd || 'auto')}&full=1&maxW=1120&q=84&_t=${Date.now()}`, { cache: 'no-store' });
      if (!resp.ok) {
        let errObj = null;
        try { errObj = await resp.json(); } catch {}
        cropModalState.img = null;
        if (msgEl) {
          msgEl.textContent = (errObj && errObj.error) || '未捕获到目标窗口，请在上方下拉框切换已有窗口或先打开剪映草稿';
          msgEl.style.display = 'flex';
        }
        return;
      }
      const blob = await resp.blob();
      const drawable = await decodeBlobToDrawable(blob);
      const prev = cropModalState.img;
      cropModalState.img = drawable;
      if (prev && typeof prev.close === 'function') { try { prev.close(); } catch {} }
      cvs.width = drawable.width || 960;
      cvs.height = drawable.height || 540;
      if (msgEl) msgEl.style.display = 'none';
      drawCropModalCanvas();
    } catch {
      if (msgEl) { msgEl.textContent = '抓取画面失败，请确认本地服务在线'; msgEl.style.display = 'flex'; }
    }
  }

  async function openCaptureCropModal() {
    cropModalState.rect = { ...liveCap.cfg.crop };
    cropModalState.hwnd = liveCap.cfg.hwnd || 'auto';
    $('captureCropModal').style.display = 'flex';

    // Populate open desktop windows list (Jianying / NLEs sorted first!)
    const sel = $('selCaptureWindow');
    if (sel) {
      sel.innerHTML = '<option value="auto">✨ 自动识别剪映专业版 (JianyingPro)</option>';
      try {
        const res = await fetch('/api/capture/windows', { cache: 'no-store' });
        const data = await res.json();
        if (data && data.ok && Array.isArray(data.windows)) {
          for (const w of data.windows) {
            const opt = document.createElement('option');
            opt.value = String(w.hwnd);
            const tag = w.isJianying ? '🎬 [剪映] ' : (w.isNle ? '🎞️ [剪辑] ' : '🪟 ');
            const minTag = w.minimized ? ' (已最小化)' : ` (${w.width}×${w.height})`;
            opt.textContent = `${tag}${String(w.title || w.process).slice(0, 42)}${minTag}`;
            sel.appendChild(opt);
          }
        }
      } catch {}
      sel.value = cropModalState.hwnd;
      if (sel.value !== cropModalState.hwnd) sel.value = 'auto';
    }
    await refreshCropModalShot();
  }

  function autoTrimCropDarkBorders() {
    const cvs = $('captureCropCanvas');
    if (!cvs || !cropModalState.img) return;
    const W = cvs.width, H = cvs.height;
    const tmp = document.createElement('canvas');
    tmp.width = W; tmp.height = H;
    const tctx = tmp.getContext('2d', { willReadFrequently: true });
    tctx.drawImage(cropModalState.img, 0, 0, W, H);
    const r = cropModalState.rect;
    const x0 = Math.max(0, Math.round(r.x * W));
    const y0 = Math.max(0, Math.round(r.y * H));
    const rw = Math.max(16, Math.min(W - x0, Math.round(r.w * W)));
    const rh = Math.max(16, Math.min(H - y0, Math.round(r.h * H)));
    const data = tctx.getImageData(x0, y0, rw, rh).data;

    const rowHasContent = y => {
      let bright = 0;
      for (let x = 0; x < rw; x += 3) {
        const idx = (y * rw + x) * 4;
        const luma = data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114;
        if (luma > 26) bright++;
      }
      return bright >= Math.max(4, rw * 0.03);
    };
    const colHasContent = x => {
      let bright = 0;
      for (let y = 0; y < rh; y += 3) {
        const idx = (y * rw + x) * 4;
        const luma = data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114;
        if (luma > 26) bright++;
      }
      return bright >= Math.max(4, rh * 0.03);
    };

    let top = 0, bot = rh - 1, left = 0, right = rw - 1;
    while (top < rh * 0.45 && !rowHasContent(top)) top++;
    while (bot > rh * 0.55 && !rowHasContent(bot)) bot--;
    while (left < rw * 0.45 && !colHasContent(left)) left++;
    while (right > rw * 0.55 && !colHasContent(right)) right--;

    if (right - left >= 24 && bot - top >= 24) {
      cropModalState.rect = {
        x: (x0 + left) / W,
        y: (y0 + top) / H,
        w: (right - left + 1) / W,
        h: (bot - top + 1) / H
      };
      drawCropModalCanvas();
      toast('🤖 已自动裁掉边缘深色黑边！');
    } else {
      toast('选区画面已经很紧凑，无需去黑边');
    }
  }

  let _draftListLoaded = false;

  function setLiveDraftStatus(txt, isWarn = false) {
    const el = $('liveDraftStatus');
    if (!el) return;
    el.textContent = txt;
    el.style.color = isWarn ? '#fde68a' : '#94a3b8';
  }

  function applyLiveSourceModeUI() {
    const m = liveCap.cfg.sourceMode === 'draft' ? 'draft' : 'window';
    if ($('btnLiveModeDraft')) $('btnLiveModeDraft').classList.toggle('active', m === 'draft');
    if ($('btnLiveModeWin')) $('btnLiveModeWin').classList.toggle('active', m === 'window');
    if ($('liveDraftControls')) $('liveDraftControls').style.display = m === 'draft' ? 'inline-flex' : 'none';
    if ($('liveWinControls')) $('liveWinControls').style.display = m === 'window' ? 'inline-flex' : 'none';
  }

  async function setLiveSourceMode(mode, { triggerAction = true } = {}) {
    const next = mode === 'draft' ? 'draft' : 'window';
    liveCap.cfg.sourceMode = next;
    saveLiveCapCfg();
    applyLiveSourceModeUI();

    if (next === 'draft') {
      stopLiveCapture(true);
      if (triggerAction) await ensureDraftPreviewListLoaded();
    } else {
      if (window.KLDraftPreview) window.KLDraftPreview.pauseAll();
      if (triggerAction && state.bgMode === 'live' && !liveCap.bitmap && !liveCap.active) {
        await captureLiveFrameOnce({ silentNotFound: true });
      }
    }
    drawNow();
  }

  async function refreshPreviewDraftList(autoLoadSelected = true) {
    const sel = $('selPreviewDraft');
    if (!sel) return;
    setLiveDraftStatus('正在扫描剪映草稿目录…');
    try {
      const resp = await fetch('/api/drafts/list?_t=' + Date.now(), { cache: 'no-store' });
      const data = await resp.json();
      if (!data || !data.ok || !Array.isArray(data.drafts) || !data.drafts.length) {
        sel.innerHTML = '<option value="">未在草稿目录找到草稿</option>';
        setLiveDraftStatus('草稿目录为空，请检查剪映草稿路径', true);
        return;
      }
      _draftListLoaded = true;
      sel.innerHTML = '';
      for (const d of data.drafts) {
        const opt = document.createElement('option');
        opt.value = d.name;
        const badge = d.boundVideo ? '🎞️ ' : (d.isEncrypted ? '🔒 ' : '🔓 ');
        opt.textContent = `${badge}${d.name}`;
        opt.title = `${d.name} (${d.modifiedAt})${d.boundVideo ? ' · 已关联原片' : (d.isEncrypted ? ' · 剪映加密草稿' : ' · 明文草稿')}`;
        sel.appendChild(opt);
      }
      const want = liveCap.cfg.draftName && data.drafts.some(d => d.name === liveCap.cfg.draftName)
        ? liveCap.cfg.draftName
        : data.drafts[0].name;
      sel.value = want;
      liveCap.cfg.draftName = want;
      saveLiveCapCfg();
      if (autoLoadSelected && want) {
        await loadSelectedPreviewDraft(want);
      }
    } catch {
      setLiveDraftStatus('读取草稿列表失败', true);
    }
  }

  async function ensureDraftPreviewListLoaded() {
    if (!_draftListLoaded) {
      await refreshPreviewDraftList(true);
    } else if (liveCap.cfg.draftName && window.KLDraftPreview && window.KLDraftPreview.getInfo().draftName !== liveCap.cfg.draftName) {
      await loadSelectedPreviewDraft(liveCap.cfg.draftName);
    }
  }

  async function loadSelectedPreviewDraft(draftName) {
    if (!draftName || !window.KLDraftPreview) return;
    liveCap.cfg.draftName = draftName;
    saveLiveCapCfg();
    setLiveDraftStatus(`正在同步「${draftName.slice(0, 14)}」…`);
    const info = await window.KLDraftPreview.loadDraft(draftName, () => {
      if (state.bgMode === 'live' && liveCap.cfg.sourceMode === 'draft') drawNow();
    });
    if (!info || !info.ok) {
      setLiveDraftStatus((info && info.error) || '加载草稿失败', true);
      return;
    }
    window.KLDraftPreview.syncToTime(state.currentTime, state.playing);
    if (info.mode === 'timeline') {
      const cnt = (info.clips || []).filter(c => c.exists).length;
      setLiveDraftStatus(`✅ 60fps 原片同步 · ${cnt} 段素材 (${info.canvasWidth}×${info.canvasHeight})`);
    } else if (info.mode === 'bound_video') {
      const bn = (info.boundVideo || '').split('/').pop() || '原片视频';
      setLiveDraftStatus(`🎞️ 60fps 已绑原片 · ${bn.slice(0, 18)}`);
    } else if (info.mode === 'encrypted') {
      setLiveDraftStatus('🔒 加密草稿（显示高清封面 · 点「关联原片」或切「窗口捕获」）', true);
    } else {
      setLiveDraftStatus('草稿主轨暂无视频素材，可点「关联原片」', true);
    }
    drawNow();
  }

  async function runAutoDetectPlayerViewport({ inModal = false } = {}) {
    const hwnd = inModal ? (cropModalState.hwnd || 'auto') : (liveCap.cfg.hwnd || 'auto');
    if (!inModal) setLiveCapStatus('🎯 正在自动定位剪映播放器视口…');
    try {
      const resp = await fetch(`/api/capture/detect-viewport?hwnd=${encodeURIComponent(hwnd)}&_t=${Date.now()}`, { cache: 'no-store' });
      const data = await resp.json();
      if (!resp.ok || !data || !data.ok) {
        const msg = (data && data.error) || '未检测到剪映专业版窗口';
        if (!inModal) setLiveCapStatus(msg, true);
        toast('⚠️ ' + msg);
        return false;
      }
      if (inModal) {
        cropModalState.rect = { ...data.crop };
        drawCropModalCanvas();
        toast(`🎯 自动定位完成（${data.method === 'child_hwnd' || data.method === 'child_hwnd+trim' ? '控件识别' : '视觉视口识别'}），可直接点确认或再微调`);
      } else {
        liveCap.cfg.crop = { ...data.crop };
        saveLiveCapCfg();
        if (liveCap.active) {
          await fetchLiveCaptureFrame({ highRes: false, silent: false });
        } else {
          await captureLiveFrameOnce({ silentNotFound: false });
        }
        toast(`🎯 已自动定位播放器区域（${Math.round(data.crop.w * 100)}%×${Math.round(data.crop.h * 100)}%）`);
      }
      return true;
    } catch {
      toast('⚠️ 自动定位失败，请确认本地桥接在线');
      return false;
    }
  }

  function initLiveCaptureControls() {
    applyLiveSourceModeUI();
    if ($('btnLiveModeDraft')) $('btnLiveModeDraft').addEventListener('click', () => setLiveSourceMode('draft'));
    if ($('btnLiveModeWin')) $('btnLiveModeWin').addEventListener('click', () => setLiveSourceMode('window'));
    if ($('selPreviewDraft')) {
      $('selPreviewDraft').addEventListener('change', () => {
        const v = $('selPreviewDraft').value;
        if (v) loadSelectedPreviewDraft(v);
      });
    }
    if ($('btnReloadPreviewDraft')) {
      $('btnReloadPreviewDraft').addEventListener('click', () => refreshPreviewDraftList(true));
    }
    if ($('btnBindDraftVideo')) {
      $('btnBindDraftVideo').addEventListener('click', async () => {
        const draftName = ($('selPreviewDraft') && $('selPreviewDraft').value) || liveCap.cfg.draftName;
        if (!draftName) { toast('请先在下拉框选择一个剪映草稿'); return; }
        try {
          const resp = await fetch('/api/drafts/bind-video', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ draft: draftName })
          });
          const data = await resp.json();
          if (data && data.ok) {
            toast(`🎞️ 已为草稿「${draftName}」关联原片视频，正在开启 60fps 时间轴同步！`);
            await refreshPreviewDraftList(false);
            if ($('selPreviewDraft')) $('selPreviewDraft').value = draftName;
            await loadSelectedPreviewDraft(draftName);
          }
        } catch {
          toast('⚠️ 关联视频失败');
        }
      });
    }
    if ($('btnAutoDetectPlayer')) {
      $('btnAutoDetectPlayer').addEventListener('click', () => runAutoDetectPlayerViewport({ inModal: false }));
    }
    if ($('btnModalAutoDetect')) {
      $('btnModalAutoDetect').addEventListener('click', () => runAutoDetectPlayerViewport({ inModal: true }));
    }

    const dimEl = $('rngLiveDim');
    const dimVal = $('liveDimVal');
    if (dimEl) {
      const pct = Math.round((liveCap.cfg.dim ?? 0.12) * 100);
      dimEl.value = String(pct);
      if (dimVal) dimVal.textContent = `${pct}%`;
      dimEl.addEventListener('input', () => {
        const v = Number(dimEl.value) || 0;
        liveCap.cfg.dim = v / 100;
        if (dimVal) dimVal.textContent = `${v}%`;
        drawNow();
      });
      dimEl.addEventListener('change', saveLiveCapCfg);
    }

    if ($('btnCaptureOnce')) {
      $('btnCaptureOnce').addEventListener('click', () => captureLiveFrameOnce({ silentNotFound: false }));
    }
    if ($('btnCaptureLive')) {
      $('btnCaptureLive').addEventListener('click', () => {
        if (liveCap.active) stopLiveCapture(false);
        else startLiveCapture();
      });
    }
    if ($('btnCaptureCrop')) {
      $('btnCaptureCrop').addEventListener('click', openCaptureCropModal);
    }

    const closeCrop = () => { $('captureCropModal').style.display = 'none'; };
    if ($('btnCloseCaptureCrop')) $('btnCloseCaptureCrop').addEventListener('click', closeCrop);
    if ($('btnCancelCaptureCrop')) $('btnCancelCaptureCrop').addEventListener('click', closeCrop);
    if ($('selCaptureWindow')) {
      $('selCaptureWindow').addEventListener('change', () => {
        cropModalState.hwnd = $('selCaptureWindow').value || 'auto';
        refreshCropModalShot();
      });
    }
    if ($('btnRefreshCropShot')) $('btnRefreshCropShot').addEventListener('click', refreshCropModalShot);
    if ($('btnAutoTrimCrop')) $('btnAutoTrimCrop').addEventListener('click', autoTrimCropDarkBorders);
    if ($('btnResetDefaultCrop')) {
      $('btnResetDefaultCrop').addEventListener('click', () => {
        cropModalState.rect = { ...DEFAULT_JY_CROP };
        drawCropModalCanvas();
      });
    }
    if ($('btnConfirmCaptureCrop')) {
      $('btnConfirmCaptureCrop').addEventListener('click', async () => {
        liveCap.cfg.hwnd = cropModalState.hwnd || 'auto';
        liveCap.cfg.crop = { ...cropModalState.rect };
        saveLiveCapCfg();
        closeCrop();
        if (liveCap.active) {
          await fetchLiveCaptureFrame({ highRes: false, silent: false });
        } else {
          await captureLiveFrameOnce({ silentNotFound: false });
        }
      });
    }

    // Interactive mouse drag to draw / move / resize crop box on #captureCropCanvas
    const cvs = $('captureCropCanvas');
    if (cvs) {
      const toNorm = ev => {
        const b = cvs.getBoundingClientRect();
        return {
          x: Math.max(0, Math.min(1, (ev.clientX - b.left) / Math.max(1, b.width))),
          y: Math.max(0, Math.min(1, (ev.clientY - b.top) / Math.max(1, b.height)))
        };
      };
      cvs.addEventListener('pointerdown', ev => {
        if (!cropModalState.img) return;
        ev.preventDefault();
        const pt = toNorm(ev);
        const r = cropModalState.rect;
        const tol = 0.032;
        const corners = [
          { id: 'tl', x: r.x, y: r.y },
          { id: 'tr', x: r.x + r.w, y: r.y },
          { id: 'br', x: r.x + r.w, y: r.y + r.h },
          { id: 'bl', x: r.x, y: r.y + r.h }
        ];
        const hitC = corners.find(c => Math.hypot(pt.x - c.x, pt.y - c.y) <= tol);
        if (hitC) {
          cropModalState.drag = { mode: hitC.id, start: pt, orig: { ...r } };
        } else if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) {
          cropModalState.drag = { mode: 'move', start: pt, orig: { ...r } };
        } else {
          cropModalState.drag = { mode: 'draw', start: pt, orig: { ...r } };
        }
        cvs.setPointerCapture(ev.pointerId);
      });
      cvs.addEventListener('pointermove', ev => {
        if (!cropModalState.drag) return;
        const pt = toNorm(ev);
        const d = cropModalState.drag;
        const o = d.orig;
        if (d.mode === 'draw') {
          const x0 = Math.min(d.start.x, pt.x), y0 = Math.min(d.start.y, pt.y);
          const x1 = Math.max(d.start.x, pt.x), y1 = Math.max(d.start.y, pt.y);
          cropModalState.rect = { x: x0, y: y0, w: Math.max(0.05, x1 - x0), h: Math.max(0.05, y1 - y0) };
        } else if (d.mode === 'move') {
          const nx = Math.max(0, Math.min(1 - o.w, o.x + (pt.x - d.start.x)));
          const ny = Math.max(0, Math.min(1 - o.h, o.y + (pt.y - d.start.y)));
          cropModalState.rect = { x: nx, y: ny, w: o.w, h: o.h };
        } else {
          let x0 = o.x, y0 = o.y, x1 = o.x + o.w, y1 = o.y + o.h;
          if (d.mode === 'tl' || d.mode === 'bl') x0 = Math.min(x1 - 0.05, Math.max(0, pt.x));
          if (d.mode === 'tr' || d.mode === 'br') x1 = Math.max(x0 + 0.05, Math.min(1, pt.x));
          if (d.mode === 'tl' || d.mode === 'tr') y0 = Math.min(y1 - 0.05, Math.max(0, pt.y));
          if (d.mode === 'bl' || d.mode === 'br') y1 = Math.max(y0 + 0.05, Math.min(1, pt.y));
          cropModalState.rect = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
        }
        drawCropModalCanvas();
      });
      const endDrag = ev => {
        if (!cropModalState.drag) return;
        cropModalState.drag = null;
        try { cvs.releasePointerCapture(ev.pointerId); } catch {}
      };
      cvs.addEventListener('pointerup', endDrag);
      cvs.addEventListener('pointercancel', endDrag);
    }
  }

  // ---- Init (Sequential boot: bridge -> auto-restore last workspace -> fallback demo -> live MCP bus!) ----
  populateSelects();
  bindEvents();
  initWorkspaceResizers();
  initDoubleClickNumericEditors();
  if (window.KLCanvasEditor && window.KLCanvasEditor.init) {
    window.KLCanvasEditor.init({
      getCanvas: () => $('previewCanvas'),
      getPlan: () => state.plan,
      getConfig: () => state.config,
      getCurrentTime: () => state.currentTime || 0,
      getInstalledFonts: () => (state.installedFonts || state.systemFonts || []).map(f => typeof f === 'string' ? f : (f && (f.family || f.name)) || '').filter(Boolean),
      getActiveLineId: () => {
        if (state.activeLineIdx >= 0 && state.plan && state.plan.lines[state.activeLineIdx] && !state.plan.lines[state.activeLineIdx].isBreak) {
          return state.plan.lines[state.activeLineIdx].id;
        }
        return state.selectedLineId;
      },
      ensureLineSelected: lineId => {
        if (state.selectedLineId !== lineId) {
          state.selectedLineId = lineId;
          highlightSelectedListItem();
          updateInspector();
        }
      },
      isCornerPinActive: () => !!state.cornerPinActive,
      toggleCornerPin: forceVal => setCornerPinMode(typeof forceVal === 'boolean' ? forceVal : !state.cornerPinActive),
      isPlaying: () => !!state.playing,
      togglePlay: () => { const b = $('btnPlay'); if (b) b.click(); },
      getWordOverride: (lineId, wordIdx) => getWordOverrideForLine(lineId, wordIdx),
      setWordOverride: (lineId, wordIdx, patch, opts) => setWordOverrideForLine(lineId, wordIdx, patch, opts),
      batchSetWordOverrides: (entries, label, opts) => batchSetWordOverridesForLines(entries, label, opts),
      batchSetMixedOverrides: (payload, label, opts) => batchSetMixedOverridesForLines(payload, label, opts),
      resetMixedOverrides: payload => resetMixedOverridesForTargets(payload),
      commitWordEdit: label => {
        replanOnly();
        if (label) { recordSessionStep(label); updateUndoBtn(); }
        saveActiveWorkspaceSnapshot();
      },
      resetWordOverrides: targets => resetWordOverridesForTargets(targets),
      resetAllWordsOnLine: lineId => resetAllWordsOnLine(lineId),
      getDecoOverride: (lineId, decoIdx) => getDecoOverrideForLine(lineId, decoIdx),
      setDecoOverride: (lineId, decoIdx, patch, opts) => setDecoOverrideForLine(lineId, decoIdx, patch, opts),
      resetDecoOverride: (lineId, decoIdx) => resetDecoOverrideForLine(lineId, decoIdx),
      restoreHiddenDecos: lineId => restoreHiddenDecosForLine(lineId),
      getHiddenElementsCount: lineId => getHiddenElementsCountForLine(lineId),
      isLineMetaLabelsVisible: lineId => isLineMetaLabelsVisible(lineId),
      toggleLineMetaLabels: lineId => toggleLineMetaLabels(lineId),
      addCustomDeco: (lineId, kind, xFrac, yFrac) => addCustomDecoForLine(lineId, kind, xFrac, yFrac),
      removeCustomDeco: (lineId, customId) => removeCustomDecoForLine(lineId, customId),
      getLineWrapRows: lineId => {
        const ov = state.config.overrides && state.config.overrides[lineId];
        return (ov && Number(ov.wrapRows)) || 0;
      },
      setLineWrapRows: (lineId, rows) => {
        state.selectedLineId = lineId;
        setLineOverride({ wrapRows: rows });
        updateInspector();
        recordSessionStep(rows ? `第 ${lineId + 1} 句排版折成 ${rows} 行` : `第 ${lineId + 1} 句恢复自动折行`);
        updateUndoBtn();
        saveActiveWorkspaceSnapshot();
      },
      copyLineStyle: lineId => {
        if (!state.plan) return;
        const L = state.plan.lines.find(x => x.id === lineId);
        if (!L || L.isBreak) return;
        state.copiedLineStyle = extractLineStyleSnapshot(L);
        updateInspector();
        toast(`📋 已复制第 #${lineId + 1} 句整句样式`);
      },
      hasCopiedLineStyle: () => !!state.copiedLineStyle,
      pasteLineStyle: lineId => {
        if (!state.copiedLineStyle) return;
        applyLineStyleSnapshot([lineId], state.copiedLineStyle, { historyLabel: `粘贴整句样式到第 ${lineId + 1} 句`, selectId: lineId });
      },
      toggleLeftPanel: () => toggleSidePanel('left'),
      toggleRightPanel: () => toggleSidePanel('right'),
      saveWordTemplates: tpls => {
        state.config.wordTemplates = tpls;
        saveActiveWorkspaceSnapshot();
      },
      toast: msg => toast(msg)
    });
  }
  window.addEventListener('beforeunload', () => saveActiveWorkspaceSnapshot({ immediate: true }));
  updateCollapseSummaryTags();
  if (new URLSearchParams(location.search).get('mode') === 'float') {
    setFloatCompanionMode(true, false);
  }
  (async () => {
    const bridgeOk = await checkBridge({ deferLiveBus: true });
    const restored = await tryRestoreLastWorkspace();
    if (!restored) {
      await loadDemoLrc();
    }
    if (bridgeOk) {
      startLiveCommandBus();
      pushLiveStudioState(true);
    }
  })();
})();
