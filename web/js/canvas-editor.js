/**
 * Yinsangc Lyrics Studio — Direct Canvas Per-Word WYSIWYG Editor,
 * Right-Click Native Context Menu & Word-to-Word Template Library.
 *
 * Strictly edits visual/layout/effect properties per word; NEVER alters LRC timeline!
 */
(function (global) {
  'use strict';

  const STORAGE_KEY_TEMPLATES = 'kl:wordTemplates_v1';

  const BUILTIN_WORD_TEMPLATES = [
    {
      id: 'tpl_neon_hero',
      name: '🔥 霓虹爆词',
      builtin: true,
      style: { isAccent: true, isOutline: false, scale: 1.26, glowStrength: 2.1, fx: 'boom', entryStyle: 'pop', zOrder: 1 }
    },
    {
      id: 'tpl_glitch_red',
      name: '⚡ 故障红字',
      builtin: true,
      style: { color: '#ff2a6d', isOutline: false, scale: 1.18, skewX: -9, glowStrength: 1.65, fx: 'glitch', entryStyle: 'slam', zOrder: 1 }
    },
    {
      id: 'tpl_mag_pill',
      name: '🏷 杂志反白标',
      builtin: true,
      style: { bgPill: 'solid', isOutline: false, scale: 1.08, fontWeight: '800', entryStyle: 'pop' }
    },
    {
      id: 'tpl_accent_pill',
      name: '💛 强调色块标',
      builtin: true,
      style: { bgPill: 'accent', isOutline: false, scale: 1.12, fontWeight: '800', fx: 'pulse', entryStyle: 'pop' }
    },
    {
      id: 'tpl_cyber_outline',
      name: '⬜ 赛博空心霓虹',
      builtin: true,
      style: { isOutline: true, isAccent: true, scale: 1.24, glowStrength: 1.9, fx: 'neon_flicker', entryStyle: 'blur' }
    },
    {
      id: 'tpl_cinema_gold',
      name: '✨ 电影金边漂浮',
      builtin: true,
      style: { color: '#ffd166', strokeWidth: 2, strokeColor: '#1a1204', glowStrength: 1.35, shadowStrength: 1.5, fx: 'float', entryStyle: 'rise' }
    }
  ];

  const BG_PILL_OPTIONS = [
    { value: 'none',      label: '无底块' },
    { value: 'solid',     label: '实底反白标' },
    { value: 'accent',    label: '强调色底块' },
    { value: 'outline',   label: '空心线框' },
    { value: 'underline', label: '粗下划线' },
    { value: 'highlight', label: '荧光笔斜条' }
  ];

  const STYLE_TEMPLATE_KEYS = [
    'scale', 'rotateDeg', 'skewX', 'zOrder',
    'fontFamily', 'fontWeight', 'letterSpacing',
    'color', 'isAccent', 'isOutline', 'opacity',
    'fx', 'entryStyle',
    'glowStrength', 'glowColor', 'strokeWidth', 'strokeColor',
    'shadowStrength', 'blurPx', 'bgPill', 'bgPillColor',
    'perspective'
  ];

  const WORD_3D_PRESETS = {
    flat:       { label: '平铺恢复', pitch: 0,   yaw: 0,   depth: 58, quad: null },
    left_wall:  { label: '左墙面',   pitch: 0,   yaw: 36,  depth: 62, quad: null },
    right_wall: { label: '右墙面',   pitch: 0,   yaw: -36, depth: 62, quad: null },
    floor:      { label: '地面透视', pitch: 44,  yaw: 0,   depth: 66, quad: null },
    sky:        { label: '仰视巨幕', pitch: -34, yaw: 0,   depth: 60, quad: null },
    hero_tilt:  { label: '斜冲张力', pitch: -16, yaw: 28,  depth: 68, quad: null }
  };

  let host = null;
  let overlayEl = null;
  let svgEl = null;
  let hintBadgeEl = null;
  let quickBarEl = null;
  let popoverEl = null;
  let decoQuickBarEl = null;
  let decoPopoverEl = null;
  let ctxMenuEl = null;

  // Interactive selection & drag state (unified words + all layout deco elements)
  let hoveredKey = null; // "lineId:wordIdx"
  let selectedKeys = []; // ["lineId:wordIdx", ...]
  let hoveredDecoKey = null; // "lineId:decoIdx"
  let selectedDecoKeys = []; // ["lineId:decoIdx", ...]
  let word3DModeKey = null; // "lineId:wordIdx" when dragging a word's 4 3D corners
  let shiftKeyHeld = false;
  let copiedWordTpl = null; // { name, style }
  let customTemplates = [];
  let dragOp = null; // { mode: 'marquee'|'move'|'group_move'|'scale'|'group_scale'|'rotate'|'group_rotate'|'pin3d'|'deco_move'|'deco_scale'|'deco_edge_x'|'deco_edge_y'|'deco_rotate', ... }
  let activePopoverKey = null;
  let activeDecoPopoverKey = null;

  const keyOf = (lineId, wordIdx) => `${lineId}:${wordIdx}`;
  const parseKey = k => {
    const [l, w] = String(k || '').split(':');
    return { lineId: Number(l), wordIdx: Number(w) };
  };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  function loadCustomTemplates() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_TEMPLATES);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) customTemplates = parsed.filter(t => t && t.name && t.style);
    } catch {
      customTemplates = [];
    }
    const fromCfg = host && host.getConfig && host.getConfig().wordTemplates;
    if (Array.isArray(fromCfg) && fromCfg.length) {
      const seen = new Set(customTemplates.map(t => t.id));
      for (const t of fromCfg) {
        if (t && t.id && !seen.has(t.id)) {
          customTemplates.push(t);
          seen.add(t.id);
        }
      }
    }
  }

  function saveCustomTemplates() {
    try {
      localStorage.setItem(STORAGE_KEY_TEMPLATES, JSON.stringify(customTemplates));
    } catch {}
    if (host && host.saveWordTemplates) {
      host.saveWordTemplates(customTemplates);
    }
  }

  function getAllTemplates() {
    return [...BUILTIN_WORD_TEMPLATES, ...customTemplates];
  }

  function getLiveBoxes() {
    if (!global.KLRenderer || typeof global.KLRenderer.getLastWordBoxes !== 'function') return [];
    return global.KLRenderer.getLastWordBoxes() || [];
  }

  function getLiveDecoBoxes() {
    if (!global.KLRenderer || typeof global.KLRenderer.getLastDecoBoxes !== 'function') return [];
    return global.KLRenderer.getLastDecoBoxes() || [];
  }

  function findBox(lineId, wordIdx) {
    return getLiveBoxes().find(b => b.lineId === lineId && b.wordIdx === wordIdx) || null;
  }

  function findDecoBox(lineId, decoIdx) {
    return getLiveDecoBoxes().find(b => b.lineId === lineId && b.decoIdx === decoIdx) || null;
  }

  function parseDecoKey(k) {
    const [l, d] = String(k || '').split(':');
    return { lineId: Number(l), decoIdx: Number(d) };
  }

  function getDecoOverride(lineId, decoIdx) {
    if (!host || !host.getDecoOverride) return {};
    return host.getDecoOverride(lineId, decoIdx) || {};
  }

  function setDecoOverride(lineId, decoIdx, patch, opts) {
    if (!host || !host.setDecoOverride) return;
    host.setDecoOverride(lineId, decoIdx, patch, opts);
  }

  function hitTestAny(pt) {
    if (!pt || !global.KLRenderer) return null;
    // 1. Check foreground decos (zOrder > 0) first
    const decoHit = global.KLRenderer.hitTestDeco ? global.KLRenderer.hitTestDeco(pt.x, pt.y, 10) : null;
    if (decoHit && (Number(decoHit.zOrder) || 0) > 0) return { kind: 'deco', box: decoHit };
    // 2. Check lyric words & decorative text units
    const wordHit = global.KLRenderer.hitTestWord ? global.KLRenderer.hitTestWord(pt.x, pt.y, 8) : null;
    if (wordHit) return { kind: 'word', box: wordHit };
    // 3. Check background/standard decos (vertical lines, horizontal rules, 35MM labels, brackets, cards...)
    if (decoHit) return { kind: 'deco', box: decoHit };
    return null;
  }

  function clientToCanvasPt(clientX, clientY) {
    const canvas = host && host.getCanvas ? host.getCanvas() : document.getElementById('previewCanvas');
    const plan = host && host.getPlan ? host.getPlan() : null;
    if (!canvas || !plan) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * plan.width,
      y: ((clientY - rect.top) / rect.height) * plan.height,
      rect
    };
  }

  function canvasToOverlayPct(x, y) {
    const plan = host && host.getPlan ? host.getPlan() : null;
    if (!plan) return { x: 0, y: 0 };
    return { x: (x / plan.width) * 1000, y: (y / plan.height) * 1000 };
  }

  function canvasToViewport(x, y) {
    const canvas = host && host.getCanvas ? host.getCanvas() : document.getElementById('previewCanvas');
    const plan = host && host.getPlan ? host.getPlan() : null;
    if (!canvas || !plan) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: rect.left + (x / plan.width) * rect.width,
      y: rect.top + (y / plan.height) * rect.height
    };
  }

  function getWordOverride(lineId, wordIdx) {
    if (!host || !host.getWordOverride) return {};
    return host.getWordOverride(lineId, wordIdx) || {};
  }

  function setWordOverride(lineId, wordIdx, patch, opts) {
    if (!host || !host.setWordOverride) return;
    host.setWordOverride(lineId, wordIdx, patch, opts);
  }

  function extractWordTemplate(lineId, wordIdx) {
    const wOv = getWordOverride(lineId, wordIdx);
    const box = findBox(lineId, wordIdx);
    const style = {};
    for (const k of STYLE_TEMPLATE_KEYS) {
      if (wOv[k] !== undefined && wOv[k] !== null && wOv[k] !== '') {
        style[k] = typeof wOv[k] === 'object' ? JSON.parse(JSON.stringify(wOv[k])) : wOv[k];
      }
    }
    // Capture effective accent/outline even if inherited from layout so template reproduces look cleanly
    if (style.isAccent === undefined && box && box.isAccent) style.isAccent = true;
    if (style.isOutline === undefined && box && box.isOutline) style.isOutline = true;
    return {
      sourceWord: box ? box.text : `词#${wordIdx + 1}`,
      style
    };
  }

  function applyWordTemplateToTargets(targets, tplStyle, label) {
    if (!targets || !targets.length || !tplStyle) return 0;
    const cleanPatch = {};
    for (const k of STYLE_TEMPLATE_KEYS) {
      cleanPatch[k] = (tplStyle[k] !== undefined)
        ? (typeof tplStyle[k] === 'object' && tplStyle[k] !== null ? JSON.parse(JSON.stringify(tplStyle[k])) : tplStyle[k])
        : null;
    }
    if (host && host.batchSetWordOverrides) {
      host.batchSetWordOverrides(targets.map(t => ({ lineId: t.lineId, wordIdx: t.wordIdx, patch: cleanPatch })), label || '套用词样式模板');
    } else {
      for (const t of targets) setWordOverride(t.lineId, t.wordIdx, cleanPatch, { silent: true });
    }
    return targets.length;
  }

  function setWord3DMode(lineId, wordIdx, enable) {
    if (!enable || lineId == null || wordIdx == null) {
      word3DModeKey = null;
      showHint('');
      renderOverlay();
      updateQuickBar();
      syncPopover3DControls();
      return;
    }
    const k = keyOf(lineId, wordIdx);
    selectedKeys = [k];
    selectedDecoKeys = [];
    hideDecoQuickBar();
    hideDecoPopover();
    word3DModeKey = k;
    if (host && host.ensureLineSelected) host.ensureLineSelected(lineId);
    renderOverlay();
    updateQuickBar();
    syncPopover3DControls();
  }

  function getSelectedTargets() {
    return selectedKeys.map(parseKey).filter(t => Number.isFinite(t.lineId) && Number.isFinite(t.wordIdx));
  }

  function getSelectedDecoTargets() {
    return selectedDecoKeys.map(parseDecoKey).filter(t => Number.isFinite(t.lineId) && Number.isFinite(t.decoIdx));
  }

  function getTotalSelectedCount() {
    return selectedKeys.length + selectedDecoKeys.length;
  }

  function isMixedSelection() {
    return selectedKeys.length > 0 && selectedDecoKeys.length > 0;
  }

  function hasAnySelection() {
    return selectedKeys.length > 0 || selectedDecoKeys.length > 0;
  }

  function rectsIntersect(a, b) {
    if (!a || !b) return false;
    return !(a.x1 < b.x0 || a.x0 > b.x1 || a.y1 < b.y0 || a.y0 > b.y1);
  }

  function computeMarqueeHits(rect) {
    const boxes = getLiveBoxes();
    const decoBoxes = getLiveDecoBoxes();
    const hitWords = [];
    const hitDecos = [];
    for (const b of boxes) {
      if (b && b.aabb && rectsIntersect(b.aabb, rect)) hitWords.push(b);
    }
    for (const db of decoBoxes) {
      const boxRect = db && (db.hitAabb || db.aabb);
      if (boxRect && rectsIntersect(boxRect, rect)) hitDecos.push(db);
    }
    // Keep unified selection cleanly scoped to one lyric line
    const lineCounts = new Map();
    for (const b of hitWords) lineCounts.set(b.lineId, (lineCounts.get(b.lineId) || 0) + 1);
    for (const db of hitDecos) lineCounts.set(db.lineId, (lineCounts.get(db.lineId) || 0) + 1);
    let targetLineId = null;
    if (lineCounts.size === 1) {
      targetLineId = lineCounts.keys().next().value;
    } else if (lineCounts.size > 1) {
      const activeId = host && host.getActiveLineId ? host.getActiveLineId() : null;
      if (activeId != null && lineCounts.has(activeId)) {
        targetLineId = activeId;
      } else {
        let bestC = -1;
        for (const [lid, cnt] of lineCounts.entries()) {
          if (cnt > bestC) { bestC = cnt; targetLineId = lid; }
        }
      }
    }
    const wordKeys = targetLineId == null ? [] : hitWords.filter(b => b.lineId === targetLineId).map(b => keyOf(b.lineId, b.wordIdx));
    const decoKeys = targetLineId == null ? [] : hitDecos.filter(db => db.lineId === targetLineId).map(db => keyOf(db.lineId, db.decoIdx));
    return { lineId: targetLineId, wordKeys, decoKeys };
  }

  function computeSelectionUnionBounds(wordBoxes, decoBoxes) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const b of (wordBoxes || [])) {
      if (!b || !b.aabb) continue;
      if (b.aabb.x0 < x0) x0 = b.aabb.x0;
      if (b.aabb.y0 < y0) y0 = b.aabb.y0;
      if (b.aabb.x1 > x1) x1 = b.aabb.x1;
      if (b.aabb.y1 > y1) y1 = b.aabb.y1;
    }
    for (const db of (decoBoxes || [])) {
      const r = db && ((db.w < 14 || db.h < 14) ? (db.hitAabb || db.aabb) : db.aabb);
      if (!r) continue;
      if (r.x0 < x0) x0 = r.x0;
      if (r.y0 < y0) y0 = r.y0;
      if (r.x1 > x1) x1 = r.x1;
      if (r.y1 > y1) y1 = r.y1;
    }
    if (!Number.isFinite(x0)) return null;
    return { x0, y0, x1, y1, cx: (x0 + x1) * 0.5, cy: (y0 + y1) * 0.5, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
  }

  function applyMixedBatch(wordPatch, decoPatch, label, liveDrag = false) {
    const words = wordPatch ? getSelectedTargets().map(t => ({ lineId: t.lineId, wordIdx: t.wordIdx, patch: wordPatch })) : [];
    const decos = decoPatch ? getSelectedDecoTargets().map(t => ({ lineId: t.lineId, decoIdx: t.decoIdx, patch: decoPatch })) : [];
    if (!words.length && !decos.length) return;
    if (host && host.batchSetMixedOverrides) {
      host.batchSetMixedOverrides({ words, decos }, liveDrag ? null : label, { liveDrag });
    } else {
      if (words.length && host && host.batchSetWordOverrides) host.batchSetWordOverrides(words, liveDrag ? null : label, { liveDrag });
      for (const d of decos) setDecoOverride(d.lineId, d.decoIdx, d.patch, { liveDrag, label: liveDrag ? null : label });
    }
  }

  function syncActiveQuickBars() {
    if (selectedKeys.length > 0) {
      hideDecoQuickBar();
      hideDecoPopover();
      updateQuickBar();
    } else if (selectedDecoKeys.length > 0) {
      hideQuickBar();
      hidePopover();
      updateDecoQuickBar();
    } else {
      hideQuickBar();
      hidePopover();
      hideDecoQuickBar();
      hideDecoPopover();
    }
  }

  function clearSelection(hideUi = true) {
    selectedKeys = [];
    selectedDecoKeys = [];
    word3DModeKey = null;
    activePopoverKey = null;
    activeDecoPopoverKey = null;
    showHint('');
    if (hideUi) {
      hideQuickBar();
      hidePopover();
      hideDecoQuickBar();
      hideDecoPopover();
    }
    renderOverlay();
  }

  function setMixedSelection(wordKeys, decoKeys, { showQuick = true } = {}) {
    selectedKeys = [...new Set(wordKeys || [])];
    selectedDecoKeys = [...new Set(decoKeys || [])];
    if (getTotalSelectedCount() !== 1) word3DModeKey = null;
    const firstLine = selectedKeys.length
      ? parseKey(selectedKeys[0]).lineId
      : (selectedDecoKeys.length ? parseDecoKey(selectedDecoKeys[0]).lineId : null);
    if (firstLine != null && host && host.ensureLineSelected) host.ensureLineSelected(firstLine);
    renderOverlay();
    if (showQuick) syncActiveQuickBars();
    else { hideQuickBar(); hideDecoQuickBar(); }
    if (activePopoverKey && !selectedKeys.includes(activePopoverKey)) hidePopover();
    if (activeDecoPopoverKey && !selectedDecoKeys.includes(activeDecoPopoverKey)) hideDecoPopover();
  }

  function selectWord(lineId, wordIdx, { additive = false, showQuick = true } = {}) {
    const k = keyOf(lineId, wordIdx);
    if (word3DModeKey && word3DModeKey !== k) {
      word3DModeKey = null;
    }
    if (additive) {
      // Allow unified multi-select of words + layout elements within the same lyric line!
      const sameLineWords = selectedKeys.filter(sk => parseKey(sk).lineId === lineId);
      selectedDecoKeys = selectedDecoKeys.filter(dk => parseDecoKey(dk).lineId === lineId);
      if (sameLineWords.includes(k)) {
        selectedKeys = sameLineWords.filter(sk => sk !== k);
      } else {
        selectedKeys = [...sameLineWords, k];
      }
      if (getTotalSelectedCount() > 1) word3DModeKey = null;
    } else {
      selectedDecoKeys = [];
      hideDecoQuickBar();
      hideDecoPopover();
      selectedKeys = [k];
    }
    if (host && host.ensureLineSelected) host.ensureLineSelected(lineId);
    renderOverlay();
    if (showQuick) syncActiveQuickBars();
    else { hideQuickBar(); hideDecoQuickBar(); }
    if (activePopoverKey && !selectedKeys.includes(activePopoverKey)) {
      hidePopover();
    }
  }

  function selectDeco(lineId, decoIdx, { additive = false, showQuick = true } = {}) {
    const k = keyOf(lineId, decoIdx);
    word3DModeKey = null;
    if (additive) {
      // Allow unified multi-select of words + layout elements within the same lyric line!
      selectedKeys = selectedKeys.filter(sk => parseKey(sk).lineId === lineId);
      const sameLineDecos = selectedDecoKeys.filter(dk => parseDecoKey(dk).lineId === lineId);
      if (sameLineDecos.includes(k)) {
        selectedDecoKeys = sameLineDecos.filter(dk => dk !== k);
      } else {
        selectedDecoKeys = [...sameLineDecos, k];
      }
    } else {
      selectedKeys = [];
      hideQuickBar();
      hidePopover();
      selectedDecoKeys = [k];
    }
    if (host && host.ensureLineSelected) host.ensureLineSelected(lineId);
    renderOverlay();
    if (showQuick) syncActiveQuickBars();
    else { hideQuickBar(); hideDecoQuickBar(); }
    if (activeDecoPopoverKey && !selectedDecoKeys.includes(activeDecoPopoverKey)) hideDecoPopover();
  }

  // ---- SVG Selection / Hover / Handles / Snap Guides Overlay ----
  function renderOverlay() {
    if (!overlayEl || !svgEl) return;
    const cornerActive = host && host.isCornerPinActive && host.isCornerPinActive();
    overlayEl.style.pointerEvents = cornerActive ? 'none' : 'auto';
    if (cornerActive) {
      svgEl.innerHTML = '';
      hideQuickBar();
      hidePopover();
      return;
    }

    const plan = host && host.getPlan ? host.getPlan() : null;
    if (!plan) { svgEl.innerHTML = ''; return; }

    const boxes = getLiveBoxes();
    const boxMap = new Map(boxes.map(b => [keyOf(b.lineId, b.wordIdx), b]));
    const decoBoxes = getLiveDecoBoxes();
    const decoMap = new Map(decoBoxes.map(b => [keyOf(b.lineId, b.decoIdx), b]));
    // Prune stale selections not on current visible line
    const visibleSelected = selectedKeys.filter(k => boxMap.has(k));
    const visibleSelectedDecos = selectedDecoKeys.filter(k => decoMap.has(k));
    const visibleWordSet = new Set(visibleSelected);
    const visibleDecoSet = new Set(visibleSelectedDecos);
    const totalVisible = visibleSelected.length + visibleSelectedDecos.length;
    const parts = [];

    // 1. Subtle indicator dots on words / layout elements that already have custom edits
    for (const b of boxes) {
      const k = keyOf(b.lineId, b.wordIdx);
      if (b.hasWordEdit && !visibleWordSet.has(k) && hoveredKey !== k) {
        const p = canvasToOverlayPct(b.aabb.x1, b.aabb.y0);
        parts.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.2" fill="#22d3ee" opacity="0.72"/>`);
      }
    }
    for (const db of decoBoxes) {
      const dk = keyOf(db.lineId, db.decoIdx);
      if ((db.hasEdit || db.isCustom) && !visibleDecoSet.has(dk) && hoveredDecoKey !== dk) {
        const p = canvasToOverlayPct(db.aabb.x1, db.aabb.y0);
        parts.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.2" fill="#fbbf24" opacity="0.82"/>`);
      }
    }

    // 2. Hover dashed quad (cyan for words, amber-gold for layout elements)
    if (hoveredKey && !visibleWordSet.has(hoveredKey) && boxMap.has(hoveredKey) && !dragOp) {
      const hb = boxMap.get(hoveredKey);
      const pts = hb.corners.map(c => {
        const p = canvasToOverlayPct(c.x, c.y);
        return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      }).join(' ');
      parts.push(`<polygon points="${pts}" fill="rgba(34,211,238,0.06)" stroke="rgba(34,211,238,0.85)" stroke-width="1.6" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/>`);
    } else if (hoveredDecoKey && !visibleDecoSet.has(hoveredDecoKey) && decoMap.has(hoveredDecoKey) && !dragOp) {
      const hdb = decoMap.get(hoveredDecoKey);
      const useQ = (hdb.w < 14 || hdb.h < 14) ? (hdb.hitCorners || hdb.corners) : hdb.corners;
      const pts = useQ.map(c => {
        const p = canvasToOverlayPct(c.x, c.y);
        return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      }).join(' ');
      parts.push(`<polygon points="${pts}" fill="rgba(251,191,36,0.09)" stroke="rgba(251,191,36,0.92)" stroke-width="1.7" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/>`);
    }

    // 3. Magnetic alignment snap guides during drag
    if (dragOp && dragOp.guides && dragOp.guides.length) {
      for (const g of dragOp.guides) {
        if (g.axis === 'x') {
          const px = (g.pos / plan.width) * 1000;
          parts.push(`<line x1="${px.toFixed(1)}" y1="0" x2="${px.toFixed(1)}" y2="1000" stroke="#ff4d6d" stroke-width="1.5" stroke-dasharray="6 4" vector-effect="non-scaling-stroke"/>`);
        } else {
          const py = (g.pos / plan.height) * 1000;
          parts.push(`<line x1="0" y1="${py.toFixed(1)}" x2="1000" y2="${py.toFixed(1)}" stroke="#ff4d6d" stroke-width="1.5" stroke-dasharray="6 4" vector-effect="non-scaling-stroke"/>`);
        }
      }
    }

    // 3.5 Live Shift+Left-Drag Marquee Box & Real-Time Preview Highlights
    if (dragOp && dragOp.mode === 'marquee' && dragOp.moved && dragOp.curPt) {
      const mx0 = Math.min(dragOp.startPt.x, dragOp.curPt.x);
      const my0 = Math.min(dragOp.startPt.y, dragOp.curPt.y);
      const mx1 = Math.max(dragOp.startPt.x, dragOp.curPt.x);
      const my1 = Math.max(dragOp.startPt.y, dragOp.curPt.y);
      const previewHits = computeMarqueeHits({ x0: mx0, y0: my0, x1: mx1, y1: my1 });
      for (const wk of previewHits.wordKeys) {
        const wb = boxMap.get(wk);
        if (!wb) continue;
        const pts = wb.corners.map(c => { const p = canvasToOverlayPct(c.x, c.y); return `${p.x.toFixed(1)},${p.y.toFixed(1)}`; }).join(' ');
        parts.push(`<polygon points="${pts}" fill="rgba(34,211,238,0.16)" stroke="#22d3ee" stroke-width="2" vector-effect="non-scaling-stroke"/>`);
      }
      for (const dk of previewHits.decoKeys) {
        const db = decoMap.get(dk);
        if (!db) continue;
        const useQ = (db.w < 16 || db.h < 16) ? (db.hitCorners || db.corners) : db.corners;
        const pts = useQ.map(c => { const p = canvasToOverlayPct(c.x, c.y); return `${p.x.toFixed(1)},${p.y.toFixed(1)}`; }).join(' ');
        parts.push(`<polygon points="${pts}" fill="rgba(251,191,36,0.18)" stroke="#fbbf24" stroke-width="2" vector-effect="non-scaling-stroke"/>`);
      }
      const p0 = canvasToOverlayPct(mx0, my0);
      const p1 = canvasToOverlayPct(mx1, my1);
      parts.push(`<rect x="${p0.x.toFixed(1)}" y="${p0.y.toFixed(1)}" width="${Math.max(1, p1.x - p0.x).toFixed(1)}" height="${Math.max(1, p1.y - p0.y).toFixed(1)}" fill="rgba(56,189,248,0.12)" stroke="#38bdf8" stroke-width="1.8" stroke-dasharray="6 4" rx="2" vector-effect="non-scaling-stroke"/>`);
    }

    // 4. Selected word(s) & selected layout element(s) crisp quads
    const primaryBox = visibleSelected.length ? boxMap.get(visibleSelected[visibleSelected.length - 1]) : null;
    const singleDecoBox = (visibleSelected.length === 0 && visibleSelectedDecos.length === 1) ? decoMap.get(visibleSelectedDecos[0]) : null;
    const is3DDragActive = !!(primaryBox && totalVisible === 1 && word3DModeKey === visibleSelected[0]);
    for (const sk of visibleSelected) {
      const sb = boxMap.get(sk);
      const pts = sb.corners.map(c => {
        const p = canvasToOverlayPct(c.x, c.y);
        return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      }).join(' ');
      if (is3DDragActive) {
        parts.push(`<polygon points="${pts}" fill="rgba(236,72,153,0.10)" stroke="#f472b6" stroke-width="2.2" vector-effect="non-scaling-stroke"/>`);
        // Draw 3x3 vanishing-point perspective grid inside the word's warped quad
        if (global.KLRenderer && global.KLRenderer.makeUnitQuadProjector) {
          const proj = global.KLRenderer.makeUnitQuadProjector(sb.corners);
          for (const f of [1 / 3, 2 / 3]) {
            const h0 = canvasToOverlayPct(proj(0, f).x, proj(0, f).y);
            const h1 = canvasToOverlayPct(proj(1, f).x, proj(1, f).y);
            const v0 = canvasToOverlayPct(proj(f, 0).x, proj(f, 0).y);
            const v1 = canvasToOverlayPct(proj(f, 1).x, proj(f, 1).y);
            parts.push(`<line x1="${h0.x.toFixed(1)}" y1="${h0.y.toFixed(1)}" x2="${h1.x.toFixed(1)}" y2="${h1.y.toFixed(1)}" stroke="rgba(244,114,182,0.55)" stroke-width="1.2" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>`);
            parts.push(`<line x1="${v0.x.toFixed(1)}" y1="${v0.y.toFixed(1)}" x2="${v1.x.toFixed(1)}" y2="${v1.y.toFixed(1)}" stroke="rgba(244,114,182,0.55)" stroke-width="1.2" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>`);
          }
        }
      } else {
        parts.push(`<polygon points="${pts}" fill="rgba(34,211,238,0.08)" stroke="#22d3ee" stroke-width="2" vector-effect="non-scaling-stroke"/>`);
      }
    }
    for (const dk of visibleSelectedDecos) {
      const db = decoMap.get(dk);
      const useQ = (db.w < 16 || db.h < 16) ? (db.hitCorners || db.corners) : db.corners;
      const pts = useQ.map(c => {
        const p = canvasToOverlayPct(c.x, c.y);
        return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      }).join(' ');
      parts.push(`<polygon points="${pts}" fill="rgba(251,191,36,0.10)" stroke="#fbbf24" stroke-width="2" vector-effect="non-scaling-stroke"/>`);
    }

    // Remove stale dynamic handle DOM nodes & rebuild cleanly
    overlayEl.querySelectorAll('.we-handle, .we-rot-stem').forEach(el => el.remove());

    if (totalVisible >= 2 && !(dragOp && dragOp.mode === 'marquee' && dragOp.moved)) {
      // Unified Group Bounding Box + Group Scale & Rotate Handles for multi-word, multi-deco, OR mixed word+deco selections!
      const visWordBoxes = visibleSelected.map(k => boxMap.get(k));
      const visDecoBoxes = visibleSelectedDecos.map(k => decoMap.get(k));
      const ub = computeSelectionUnionBounds(visWordBoxes, visDecoBoxes);
      if (ub) {
        const pad = Math.max(8, Math.min(plan.width, plan.height) * 0.008);
        const gx0 = ub.x0 - pad, gy0 = ub.y0 - pad, gx1 = ub.x1 + pad, gy1 = ub.y1 + pad;
        const gp0 = canvasToOverlayPct(gx0, gy0);
        const gp1 = canvasToOverlayPct(gx1, gy1);
        parts.push(`<rect x="${gp0.x.toFixed(1)}" y="${gp0.y.toFixed(1)}" width="${Math.max(2, gp1.x - gp0.x).toFixed(1)}" height="${Math.max(2, gp1.y - gp0.y).toFixed(1)}" fill="rgba(168,85,247,0.04)" stroke="#c084fc" stroke-width="1.6" stroke-dasharray="6 4" rx="2" vector-effect="non-scaling-stroke"/>`);

        const topMid = { x: (gx0 + gx1) * 0.5, y: gy0 };
        const stemLen = Math.max(30, plan.height * 0.042);
        const rotPt = { x: topMid.x, y: topMid.y - stemLen };
        const pTop = canvasToOverlayPct(topMid.x, topMid.y);
        const pRot = canvasToOverlayPct(rotPt.x, rotPt.y);
        parts.push(`<line x1="${pTop.x.toFixed(1)}" y1="${pTop.y.toFixed(1)}" x2="${pRot.x.toFixed(1)}" y2="${pRot.y.toFixed(1)}" stroke="#c084fc" stroke-width="1.6" vector-effect="non-scaling-stroke"/>`);

        const groupCorners = [
          { x: gx0, y: gy0 }, { x: gx1, y: gy0 }, { x: gx1, y: gy1 }, { x: gx0, y: gy1 }
        ];
        groupCorners.forEach((pt, idx) => {
          const h = document.createElement('div');
          h.className = 'we-handle we-handle-scale we-handle-group';
          h.dataset.role = 'group_scale';
          h.dataset.corner = String(idx);
          h.title = '拖拽整体等比缩放已选全部词与排版元素（保持相对间距）';
          h.style.left = `${(pt.x / plan.width) * 100}%`;
          h.style.top = `${(pt.y / plan.height) * 100}%`;
          overlayEl.appendChild(h);
        });
        const rh = document.createElement('div');
        rh.className = 'we-handle we-handle-rotate we-handle-group-rot';
        rh.dataset.role = 'group_rotate';
        rh.title = '拖拽整体旋转已选全部词与排版元素（自动吸附 0°/15°/45°/90°）';
        rh.style.left = `${(rotPt.x / plan.width) * 100}%`;
        rh.style.top = `${(rotPt.y / plan.height) * 100}%`;
        rh.textContent = '↻';
        overlayEl.appendChild(rh);
      }
    } else if (primaryBox && totalVisible === 1 && is3DDragActive) {
      const pinLabels = ['TL', 'TR', 'BR', 'BL'];
      for (let ci = 0; ci < 4; ci++) {
        const pt = primaryBox.corners[ci];
        const h = document.createElement('div');
        h.className = 'we-handle we-handle-3d';
        h.dataset.role = 'pin3d';
        h.dataset.corner = String(ci);
        h.title = `拖动 ${pinLabels[ci]} 角点调整此词 3D 透视`;
        h.style.left = `${(pt.x / plan.width) * 100}%`;
        h.style.top = `${(pt.y / plan.height) * 100}%`;
        h.textContent = pinLabels[ci];
        overlayEl.appendChild(h);
      }
    } else if (primaryBox && totalVisible === 1) {
      const [c0, c1, c2, c3] = primaryBox.corners;
      const topMid = { x: (c0.x + c1.x) * 0.5, y: (c0.y + c1.y) * 0.5 };
      const botMid = { x: (c2.x + c3.x) * 0.5, y: (c2.y + c3.y) * 0.5 };
      let nx = topMid.x - botMid.x, ny = topMid.y - botMid.y;
      const nLen = Math.hypot(nx, ny) || 1;
      nx /= nLen; ny /= nLen;
      const stemLen = Math.max(30, plan.height * 0.042);
      const rotPt = { x: topMid.x + nx * stemLen, y: topMid.y + ny * stemLen };
      const pTop = canvasToOverlayPct(topMid.x, topMid.y);
      const pRot = canvasToOverlayPct(rotPt.x, rotPt.y);
      parts.push(`<line x1="${pTop.x.toFixed(1)}" y1="${pTop.y.toFixed(1)}" x2="${pRot.x.toFixed(1)}" y2="${pRot.y.toFixed(1)}" stroke="#22d3ee" stroke-width="1.6" vector-effect="non-scaling-stroke"/>`);

      // 4 corner scale handles
      const cornersMeta = [
        { pt: c0, role: 'scale', idx: 0, title: '拖拽等比缩放此词' },
        { pt: c1, role: 'scale', idx: 1, title: '拖拽等比缩放此词' },
        { pt: c2, role: 'scale', idx: 2, title: '拖拽等比缩放此词' },
        { pt: c3, role: 'scale', idx: 3, title: '拖拽等比缩放此词' }
      ];
      for (const cm of cornersMeta) {
        const h = document.createElement('div');
        h.className = 'we-handle we-handle-scale';
        h.dataset.role = 'scale';
        h.dataset.corner = String(cm.idx);
        h.title = cm.title;
        h.style.left = `${(cm.pt.x / plan.width) * 100}%`;
        h.style.top = `${(cm.pt.y / plan.height) * 100}%`;
        overlayEl.appendChild(h);
      }
      // Top rotation handle
      const rh = document.createElement('div');
      rh.className = 'we-handle we-handle-rotate';
      rh.dataset.role = 'rotate';
      rh.title = '拖拽旋转此词（自动吸附 0°/15°/45°/90°）';
      rh.style.left = `${(rotPt.x / plan.width) * 100}%`;
      rh.style.top = `${(rotPt.y / plan.height) * 100}%`;
      rh.textContent = '↻';
      overlayEl.appendChild(rh);
    } else if (singleDecoBox) {
      // Selected single layout element (vertical/horizontal line, 35MM label, brackets, card, etc.) -> amber handles
      const useQ = (singleDecoBox.w < 16 || singleDecoBox.h < 16) ? (singleDecoBox.hitCorners || singleDecoBox.corners) : singleDecoBox.corners;
      const [c0, c1, c2, c3] = useQ;

      const topMid = { x: (c0.x + c1.x) * 0.5, y: (c0.y + c1.y) * 0.5 };
      const botMid = { x: (c2.x + c3.x) * 0.5, y: (c2.y + c3.y) * 0.5 };
      const leftMid = { x: (c0.x + c3.x) * 0.5, y: (c0.y + c3.y) * 0.5 };
      const rightMid = { x: (c1.x + c2.x) * 0.5, y: (c1.y + c2.y) * 0.5 };
      let nx = topMid.x - botMid.x, ny = topMid.y - botMid.y;
      const nLen = Math.hypot(nx, ny) || 1;
      nx /= nLen; ny /= nLen;
      const stemLen = Math.max(28, plan.height * 0.038);
      const rotPt = { x: topMid.x + nx * stemLen, y: topMid.y + ny * stemLen };
      const pTop = canvasToOverlayPct(topMid.x, topMid.y);
      const pRot = canvasToOverlayPct(rotPt.x, rotPt.y);
      parts.push(`<line x1="${pTop.x.toFixed(1)}" y1="${pTop.y.toFixed(1)}" x2="${pRot.x.toFixed(1)}" y2="${pRot.y.toFixed(1)}" stroke="#fbbf24" stroke-width="1.6" vector-effect="non-scaling-stroke"/>`);

      // Smart non-crowded handles tailored to element shape (thin vertical/horizontal lines vs full boxes/labels!)
      const isVertLine = singleDecoBox.type === 'line' && singleDecoBox.axis === 'y';
      const isHorizLine = singleDecoBox.type === 'line' && singleDecoBox.axis !== 'y';
      const addHandle = (pt, cls, role, title, cornerIdx = null) => {
        const h = document.createElement('div');
        h.className = `we-handle ${cls}`;
        h.dataset.role = role;
        if (cornerIdx != null) h.dataset.corner = String(cornerIdx);
        h.title = title;
        h.style.left = `${(pt.x / plan.width) * 100}%`;
        h.style.top = `${(pt.y / plan.height) * 100}%`;
        overlayEl.appendChild(h);
      };
      if (isVertLine) {
        addHandle(topMid, 'we-handle-edge we-handle-edge-y', 'deco_edge_y', '拖拽拉长 / 缩短竖线');
        addHandle(botMid, 'we-handle-edge we-handle-edge-y', 'deco_edge_y', '拖拽拉长 / 缩短竖线');
        addHandle(rightMid, 'we-handle-edge we-handle-edge-x', 'deco_edge_x', '拖拽调整竖线粗细');
      } else if (isHorizLine) {
        addHandle(leftMid, 'we-handle-edge we-handle-edge-x', 'deco_edge_x', '拖拽拉长 / 缩短横线');
        addHandle(rightMid, 'we-handle-edge we-handle-edge-x', 'deco_edge_x', '拖拽拉长 / 缩短横线');
        addHandle(botMid, 'we-handle-edge we-handle-edge-y', 'deco_edge_y', '拖拽调整横线粗细');
      } else {
        [c0, c1, c2, c3].forEach((pt, idx) => addHandle(pt, 'we-handle-scale we-handle-deco', 'deco_scale', '拖拽等比缩放此排版元素', idx));
        if (singleDecoBox.w >= 72 && singleDecoBox.h >= 44) {
          addHandle(topMid, 'we-handle-edge we-handle-edge-y', 'deco_edge_y', '拖拽调整高度');
          addHandle(botMid, 'we-handle-edge we-handle-edge-y', 'deco_edge_y', '拖拽调整高度');
          addHandle(leftMid, 'we-handle-edge we-handle-edge-x', 'deco_edge_x', '拖拽调整宽度');
          addHandle(rightMid, 'we-handle-edge we-handle-edge-x', 'deco_edge_x', '拖拽调整宽度');
        }
      }

      // Top rotation handle
      const rh = document.createElement('div');
      rh.className = 'we-handle we-handle-rotate we-handle-deco-rot';
      rh.dataset.role = 'deco_rotate';
      rh.title = '拖拽旋转此排版元素（自动吸附 0°/15°/45°/90°）';
      rh.style.left = `${(rotPt.x / plan.width) * 100}%`;
      rh.style.top = `${(rotPt.y / plan.height) * 100}%`;
      rh.textContent = '↻';
      overlayEl.appendChild(rh);
    }

    svgEl.innerHTML = parts.join('');

    // Keep Quick Bars positioned smoothly around selection when not dragging
    const unionBox = totalVisible >= 2
      ? computeSelectionUnionBounds(visibleSelected.map(k => boxMap.get(k)), visibleSelectedDecos.map(k => decoMap.get(k)))
      : null;
    if (visibleSelected.length && !dragOp && quickBarEl && quickBarEl.style.display !== 'none') {
      positionQuickBar(unionBox ? { aabb: unionBox } : (primaryBox || boxMap.get(visibleSelected[0])));
    } else if (!visibleSelected.length && quickBarEl && quickBarEl.style.display !== 'none') {
      hideQuickBar();
    }
    if (!visibleSelected.length && visibleSelectedDecos.length && !dragOp && decoQuickBarEl && decoQuickBarEl.style.display !== 'none') {
      positionDecoQuickBar(unionBox ? { aabb: unionBox } : decoMap.get(visibleSelectedDecos[0]));
    } else if ((visibleSelected.length || !visibleSelectedDecos.length) && decoQuickBarEl && decoQuickBarEl.style.display !== 'none') {
      hideDecoQuickBar();
    }
  }

  function showHint(text, canvasX, canvasY) {
    if (!hintBadgeEl) return;
    if (!text) {
      hintBadgeEl.style.display = 'none';
      return;
    }
    const plan = host && host.getPlan ? host.getPlan() : null;
    if (!plan) return;
    hintBadgeEl.textContent = text;
    hintBadgeEl.style.display = 'block';
    hintBadgeEl.style.left = `${clamp((canvasX / plan.width) * 100, 8, 92)}%`;
    hintBadgeEl.style.top = `${clamp((canvasY / plan.height) * 100, 6, 94)}%`;
  }

  // ---- Floating Quick Word Action Bar ----
  function positionQuickBar(box) {
    if (!quickBarEl || !box) return;
    const topPt = canvasToViewport((box.aabb.x0 + box.aabb.x1) * 0.5, box.aabb.y0);
    const botPt = canvasToViewport((box.aabb.x0 + box.aabb.x1) * 0.5, box.aabb.y1);
    const stageEl = document.getElementById('stagePanel');
    const stageRect = stageEl ? stageEl.getBoundingClientRect() : { left: 12, right: window.innerWidth - 12 };
    quickBarEl.style.display = 'flex';
    const bw = quickBarEl.offsetWidth || 540;
    const bh = quickBarEl.offsetHeight || 36;
    const minLeft = Math.max(12, stageRect.left + 8);
    const maxLeft = Math.min(window.innerWidth - bw - 12, Math.max(minLeft, stageRect.right - bw - 8));
    let left = clamp(topPt.x - bw / 2, minLeft, maxLeft);
    let top = topPt.y - bh - 36;
    if (top < 54) top = Math.min(window.innerHeight - bh - 12, botPt.y + 16);
    quickBarEl.style.left = `${Math.round(left)}px`;
    quickBarEl.style.top = `${Math.round(top)}px`;
  }

  function hideQuickBar() {
    if (quickBarEl) quickBarEl.style.display = 'none';
  }

  function updateQuickBar() {
    if (!quickBarEl) return;
    const targets = getSelectedTargets();
    const decoTargets = getSelectedDecoTargets();
    if (!targets.length) { hideQuickBar(); return; }
    const primary = targets[targets.length - 1];
    const box = findBox(primary.lineId, primary.wordIdx);
    if (!box) { hideQuickBar(); return; }

    const wOv = getWordOverride(primary.lineId, primary.wordIdx);
    const cfg = host && host.getConfig ? host.getConfig() : {};
    const mixed = decoTargets.length > 0;

    const tagEl = quickBarEl.querySelector('#wqWordTag');
    if (tagEl) {
      tagEl.classList.toggle('mixed-tag', mixed);
      tagEl.textContent = mixed
        ? `🧩 ${targets.length}词+${decoTargets.length}元素`
        : (targets.length > 1
          ? `已选 ${targets.length} 词`
          : `「${String(box.text || '').slice(0, 10)}」`);
    }
    const colEl = quickBarEl.querySelector('#wqColor');
    if (colEl) colEl.value = wOv.color || (box.isAccent ? (cfg.accentColor || '#ff4d6d') : (cfg.textColor || '#f4f1ea'));

    const accBtn = quickBarEl.querySelector('#wqAccent');
    if (accBtn) accBtn.classList.toggle('active', wOv.isAccent !== undefined ? !!wOv.isAccent : !!box.isAccent);

    const outBtn = quickBarEl.querySelector('#wqOutline');
    if (outBtn) outBtn.classList.toggle('active', wOv.isOutline !== undefined ? !!wOv.isOutline : !!box.isOutline);

    const pillSel = quickBarEl.querySelector('#wqBgPill');
    if (pillSel) pillSel.value = wOv.bgPill || 'none';

    const fxSel = quickBarEl.querySelector('#wqFx');
    if (fxSel) fxSel.value = wOv.fx || 'auto';

    const btn3D = quickBarEl.querySelector('#wqWord3D');
    if (btn3D) {
      const k = keyOf(primary.lineId, primary.wordIdx);
      const in3D = !mixed && targets.length === 1 && word3DModeKey === k;
      const has3D = !!(wOv.perspective && (wOv.perspective.quad || Math.abs(wOv.perspective.pitch || 0) >= 0.5 || Math.abs(wOv.perspective.yaw || 0) >= 0.5));
      btn3D.classList.toggle('wq-3d-active', in3D);
      btn3D.classList.toggle('active', !in3D && has3D);
      btn3D.textContent = in3D ? '✅ 退出3D' : '🧊 3D拖角';
    }

    const pasteBtn = quickBarEl.querySelector('#wqPasteTpl');
    if (pasteBtn) {
      pasteBtn.disabled = !copiedWordTpl;
      pasteBtn.title = copiedWordTpl ? `粘贴词模板（来自「${copiedWordTpl.sourceWord}」 · Ctrl+Alt+V）` : '先复制一个词的样式模板';
    }

    const visW = targets.map(t => findBox(t.lineId, t.wordIdx)).filter(Boolean);
    const visD = decoTargets.map(t => findDecoBox(t.lineId, t.decoIdx)).filter(Boolean);
    const unionB = (visW.length + visD.length >= 2) ? computeSelectionUnionBounds(visW, visD) : null;
    positionQuickBar(unionB ? { aabb: unionB } : box);
  }

  // ---- Floating Word Detail Popover ----
  function hidePopover() {
    activePopoverKey = null;
    if (popoverEl) popoverEl.style.display = 'none';
  }

  function populateFontSelect(selEl, currentVal) {
    if (!selEl) return;
    const fonts = (host && host.getInstalledFonts) ? host.getInstalledFonts() : [];
    const cur = String(currentVal || '').trim();
    const opts = ['<option value="">跟随本句字体</option>'];
    const common = ['Microsoft YaHei', 'SimHei', 'KaiTi', 'SimSun', 'Impact', 'Georgia', 'Arial Black', 'Segoe UI', 'Consolas'];
    const merged = [...new Set([...common, ...fonts.slice(0, 80)])];
    if (cur && !merged.includes(cur)) merged.unshift(cur);
    for (const f of merged) {
      const esc = f.replace(/"/g, '&quot;');
      opts.push(`<option value="${esc}"${f === cur ? ' selected' : ''}>${f}</option>`);
    }
    selEl.innerHTML = opts.join('');
    selEl.value = cur;
  }

  function syncPopoverTimingAnd3D(lineId, wordIdx) {
    if (!popoverEl) return;
    const box = findBox(lineId, wordIdx);
    const wOv = getWordOverride(lineId, wordIdx);
    const unlocked = !!wOv.timeUnlocked;
    const lockBtn = popoverEl.querySelector('#btnToggleWordTimeLock');
    const timingBox = popoverEl.querySelector('#wpTimingBox');
    if (lockBtn) {
      lockBtn.classList.toggle('unlocked', unlocked);
      lockBtn.textContent = unlocked ? '🔓 时间轴已解锁' : '🔒 时间轴锁定';
    }
    if (timingBox) timingBox.style.display = unlocked ? 'flex' : 'none';
    const tOff = Number(wOv.tOffset) || 0;
    const durMul = Math.round((Number(wOv.entryDurMul) || 1) * 100);
    const setV = (id, v) => { const el = popoverEl.querySelector('#' + id); if (el) el.value = String(v); };
    const setT = (id, t) => { const el = popoverEl.querySelector('#' + id); if (el) el.textContent = t; };
    setV('wpTOffset', tOff.toFixed(2));
    setT('wpTOffsetVal', `${tOff >= 0 ? '+' : ''}${tOff.toFixed(2)}s`);
    setV('wpEntryDurMul', durMul);
    setT('wpEntryDurVal', `${durMul}%`);
    if (box && global.KLParser && global.KLParser.formatTime) {
      setT('wpWordTimeVal', `${global.KLParser.formatTime(box.t)} (${tOff >= 0 ? '+' : ''}${tOff.toFixed(2)}s)`);
    }
    syncPopover3DControls(lineId, wordIdx);
  }

  function syncPopover3DControls(lineId, wordIdx) {
    if (!popoverEl) return;
    if (lineId == null || wordIdx == null) {
      if (!activePopoverKey) return;
      const p = parseKey(activePopoverKey);
      lineId = p.lineId; wordIdx = p.wordIdx;
    }
    const wOv = getWordOverride(lineId, wordIdx);
    const wp = wOv.perspective || {};
    const yaw = Math.round(Number(wp.yaw) || 0);
    const pitch = Math.round(Number(wp.pitch) || 0);
    const depth = Math.round(Number(wp.depth != null ? wp.depth : 58));
    const setV = (id, v) => { const el = popoverEl.querySelector('#' + id); if (el) el.value = String(v); };
    const setT = (id, t) => { const el = popoverEl.querySelector('#' + id); if (el) el.textContent = t; };
    setV('wp3DYaw', yaw); setT('wp3DYawVal', `${yaw}°`);
    setV('wp3DPitch', pitch); setT('wp3DPitchVal', `${pitch}°`);
    setV('wp3DDepth', depth); setT('wp3DDepthVal', `${depth}%`);
    const btn = popoverEl.querySelector('#btnWpToggle3DDrag');
    if (btn) {
      const active = word3DModeKey === keyOf(lineId, wordIdx);
      btn.classList.toggle('btn-primary', active);
      btn.textContent = active ? '✅ 退出画布 3D 拖角' : '🧊 画布拖此词 4 角';
    }
    const sec = popoverEl.querySelector('#wp3DSection');
    if (sec && (wp.quad || Math.abs(yaw) >= 1 || Math.abs(pitch) >= 1 || word3DModeKey === keyOf(lineId, wordIdx))) {
      sec.open = true;
    }
  }

  function openWordPopover(lineId, wordIdx, anchorPt) {
    if (!popoverEl) return;
    const box = findBox(lineId, wordIdx);
    const wOv = getWordOverride(lineId, wordIdx);
    const cfg = host && host.getConfig ? host.getConfig() : {};
    activePopoverKey = keyOf(lineId, wordIdx);

    const titleEl = popoverEl.querySelector('#wpTitle');
    if (titleEl) {
      const wCnt = selectedKeys.length;
      const dCnt = selectedDecoKeys.length;
      if (wCnt > 0 && dCnt > 0) {
        titleEl.textContent = `🧩 联动精调 ${wCnt} 词 + ${dCnt} 元素`;
      } else if (wCnt > 1) {
        titleEl.textContent = `批量精调 ${wCnt} 个词`;
      } else {
        titleEl.textContent = (box && box.isDecoText)
          ? `精调装饰字「${box.text}」`
          : `精调词「${box ? box.text : `#${wordIdx + 1}`}」`;
      }
    }
    const decoTxtRow = popoverEl.querySelector('#wpDecoTextRow');
    const decoTxtInp = popoverEl.querySelector('#wpDecoText');
    if (decoTxtRow && decoTxtInp) {
      const isDecoTxt = !!(box && box.isDecoText) || wordIdx < 0;
      decoTxtRow.style.display = isDecoTxt ? 'flex' : 'none';
      if (isDecoTxt) decoTxtInp.value = (wOv.customText != null ? wOv.customText : (box ? box.text : ''));
    }

    populateFontSelect(popoverEl.querySelector('#wpFont'), wOv.fontFamily || '');
    const setV = (id, v) => { const el = popoverEl.querySelector('#' + id); if (el) el.value = String(v); };
    const setT = (id, t) => { const el = popoverEl.querySelector('#' + id); if (el) el.textContent = t; };

    syncPopoverTimingAnd3D(lineId, wordIdx);

    setV('wpWeight', wOv.fontWeight || 'auto');
    setV('wpColor', wOv.color || (box && box.isAccent ? (cfg.accentColor || '#ff4d6d') : (cfg.textColor || '#f4f1ea')));
    setV('wpFx', wOv.fx || 'auto');
    setV('wpEntry', wOv.entryStyle || 'inherit');
    setV('wpBgPill', wOv.bgPill || 'none');
    setV('wpBgPillColor', wOv.bgPillColor || (cfg.accentColor || '#ff4d6d'));

    const sc = Math.round((Number(wOv.scale) || 1) * 100);
    setV('wpScale', sc); setT('wpScaleVal', `${sc}%`);
    const rot = Math.round(Number(wOv.rotateDeg) || 0);
    setV('wpRotate', rot); setT('wpRotateVal', `${rot}°`);
    const skew = Math.round(Number(wOv.skewX) || 0);
    setV('wpSkew', skew); setT('wpSkewVal', `${skew}°`);
    const ls = Math.round((Number(wOv.letterSpacing) || 0) * 100);
    setV('wpLs', ls); setT('wpLsVal', `${ls > 0 ? '+' : ''}${ls}%`);
    const op = Math.round((wOv.opacity != null ? Number(wOv.opacity) : 1) * 100);
    setV('wpOpacity', op); setT('wpOpacityVal', `${op}%`);
    const gl = Math.round((wOv.glowStrength != null ? Number(wOv.glowStrength) : 1) * 100);
    setV('wpGlow', gl); setT('wpGlowVal', `${gl}%`);
    setV('wpGlowColor', wOv.glowColor || wOv.color || (cfg.accentColor || '#ff4d6d'));
    const sw = Number(wOv.strokeWidth != null ? wOv.strokeWidth : 0);
    setV('wpStroke', sw); setT('wpStrokeVal', `${sw}px`);
    setV('wpStrokeColor', wOv.strokeColor || '#000000');
    const sh = Math.round((wOv.shadowStrength != null ? Number(wOv.shadowStrength) : 1) * 100);
    setV('wpShadow', sh); setT('wpShadowVal', `${sh}%`);
    const bl = Number(wOv.blurPx || 0);
    setV('wpBlur', bl); setT('wpBlurVal', `${bl}px`);
    setV('wpZOrder', Number(wOv.zOrder) || 0);

    popoverEl.style.display = 'flex';
    const pw = popoverEl.offsetWidth || 310;
    const ph = popoverEl.offsetHeight || 430;
    let x = anchorPt ? anchorPt.x + 14 : (window.innerWidth - pw) / 2;
    let y = anchorPt ? anchorPt.y - 40 : (window.innerHeight - ph) / 2;
    if (box && !anchorPt) {
      const vp = canvasToViewport(box.aabb.x1, box.aabb.y0);
      x = vp.x + 18;
      y = vp.y - 20;
    }
    if (x + pw > window.innerWidth - 12) x = Math.max(12, x - pw - 40);
    if (y + ph > window.innerHeight - 12) y = Math.max(54, window.innerHeight - ph - 12);
    popoverEl.style.left = `${Math.round(clamp(x, 12, window.innerWidth - pw - 12))}px`;
    popoverEl.style.top = `${Math.round(clamp(y, 54, window.innerHeight - ph - 12))}px`;
  }

  // ---- Floating Deco Quick Bar & Detail Popover (Lines / 35MM Labels / Brackets / Cards / Custom Elements) ----
  function hideDecoQuickBar() {
    if (decoQuickBarEl) decoQuickBarEl.style.display = 'none';
  }

  function positionDecoQuickBar(box) {
    if (!decoQuickBarEl || !box) return;
    const topPt = canvasToViewport((box.aabb.x0 + box.aabb.x1) * 0.5, box.aabb.y0);
    const botPt = canvasToViewport((box.aabb.x0 + box.aabb.x1) * 0.5, box.aabb.y1);
    const stageEl = document.getElementById('stagePanel');
    const stageRect = stageEl ? stageEl.getBoundingClientRect() : { left: 12, right: window.innerWidth - 12 };
    decoQuickBarEl.style.display = 'flex';
    const bw = decoQuickBarEl.offsetWidth || 380;
    const bh = decoQuickBarEl.offsetHeight || 36;
    const minLeft = Math.max(12, stageRect.left + 8);
    const maxLeft = Math.min(window.innerWidth - bw - 12, Math.max(minLeft, stageRect.right - bw - 8));
    let left = clamp(topPt.x - bw / 2, minLeft, maxLeft);
    let top = topPt.y - bh - 36;
    if (top < 54) top = Math.min(window.innerHeight - bh - 12, botPt.y + 18);
    decoQuickBarEl.style.left = `${Math.round(left)}px`;
    decoQuickBarEl.style.top = `${Math.round(top)}px`;
  }

  function updateDecoQuickBar() {
    if (!decoQuickBarEl || !selectedDecoKeys.length || selectedKeys.length > 0) { hideDecoQuickBar(); return; }
    const dTargets = getSelectedDecoTargets();
    if (!dTargets.length) { hideDecoQuickBar(); return; }
    const primary = dTargets[dTargets.length - 1];
    const box = findDecoBox(primary.lineId, primary.decoIdx);
    if (!box) { hideDecoQuickBar(); return; }
    const dOv = getDecoOverride(primary.lineId, primary.decoIdx);
    const cfg = host && host.getConfig ? host.getConfig() : {};

    const tagEl = decoQuickBarEl.querySelector('#dqElemTag');
    if (tagEl) {
      if (dTargets.length > 1) {
        tagEl.textContent = `🧩 已选 ${dTargets.length} 元素`;
      } else {
        const icon = box.type === 'line' ? (box.axis === 'y' ? '📏' : '➖')
          : box.type === 'label' ? '🏷'
          : box.type === 'brackets' ? '⛶'
          : box.type === 'card' ? '▭'
          : box.type === 'ring' ? '◯'
          : '✦';
        const txtShort = box.type === 'label' && box.text ? ` ${String(box.text).slice(0, 12)}` : ` ${box.decoLabel}`;
        tagEl.textContent = `${icon}${txtShort}`;
      }
    }
    const colEl = decoQuickBarEl.querySelector('#dqColor');
    if (colEl) {
      const col = (dOv.color && /^#[0-9a-f]{6}$/i.test(dOv.color)) ? dOv.color
        : (box.color && /^#[0-9a-f]{6}$/i.test(box.color) ? box.color : (cfg.accentColor || '#ff4d6d'));
      colEl.value = col;
    }
    const zBtn = decoQuickBarEl.querySelector('#dqZOrder');
    if (zBtn) {
      const isTop = (Number(dOv.zOrder != null ? dOv.zOrder : box.zOrder) || 0) > 0;
      zBtn.classList.toggle('active', isTop);
      zBtn.textContent = isTop ? '🔻 置底' : '🔝 置顶';
    }
    const hideBtn = decoQuickBarEl.querySelector('#dqHide');
    if (hideBtn) hideBtn.textContent = (dTargets.length === 1 && box.isCustom) ? '🗑 删除' : '👁 隐藏';

    const visD = dTargets.map(t => findDecoBox(t.lineId, t.decoIdx)).filter(Boolean);
    const unionB = visD.length >= 2 ? computeSelectionUnionBounds([], visD) : null;
    positionDecoQuickBar(unionB ? { aabb: unionB } : box);
  }

  function hideDecoPopover() {
    activeDecoPopoverKey = null;
    if (decoPopoverEl) decoPopoverEl.style.display = 'none';
  }

  function openDecoPopover(lineId, decoIdx, anchorPt, { focusText = false } = {}) {
    if (!decoPopoverEl) return;
    const box = findDecoBox(lineId, decoIdx);
    if (!box) return;
    const dOv = getDecoOverride(lineId, decoIdx);
    const cfg = host && host.getConfig ? host.getConfig() : {};
    activeDecoPopoverKey = keyOf(lineId, decoIdx);

    const setV = (id, v) => { const el = decoPopoverEl.querySelector('#' + id); if (el) el.value = String(v); };
    const setT = (id, t) => { const el = decoPopoverEl.querySelector('#' + id); if (el) el.textContent = t; };

    setT('dpTitle', selectedDecoKeys.length > 1 ? `🧩 批量编辑 ${selectedDecoKeys.length} 个排版元素` : `编辑排版元素 · ${box.decoLabel}`);

    const isTextElem = box.type === 'label' || box.type === 'ticker';
    const txtGrp = decoPopoverEl.querySelector('#dpTextGroup');
    if (txtGrp) txtGrp.style.display = isTextElem ? 'flex' : 'none';
    if (isTextElem) {
      setV('dpText', dOv.text != null ? dOv.text : (box.text || ''));
      populateFontSelect(decoPopoverEl.querySelector('#dpFont'), dOv.fontFamily || box.fontFamily || '');
      const fs = Math.round(Number(dOv.fs) || Number(box.fs) || 14);
      setV('dpFs', fs);
      setT('dpFsVal', `${fs}px`);
    }

    const col = (dOv.color && /^#[0-9a-f]{6}$/i.test(dOv.color)) ? dOv.color
      : (box.color && /^#[0-9a-f]{6}$/i.test(box.color) ? box.color : (cfg.accentColor || '#ff4d6d'));
    setV('dpColor', col);

    const op = Math.round((dOv.opacity != null ? Number(dOv.opacity) : (box.opacity ?? 0.9)) * 100);
    setV('dpOpacity', op); setT('dpOpacityVal', `${op}%`);

    const sx = Math.round((Number(dOv.scaleX) || 1) * 100);
    const sy = Math.round((Number(dOv.scaleY) || 1) * 100);
    setV('dpScaleX', sx); setT('dpScaleXVal', `${sx}%`);
    setV('dpScaleY', sy); setT('dpScaleYVal', `${sy}%`);

    const thickVal = dOv.thickness != null ? Number(dOv.thickness) : 0;
    setV('dpThickness', thickVal);
    setT('dpThicknessVal', thickVal > 0 ? `${thickVal}px` : '默认');

    const rot = Math.round(Number(dOv.rotateDeg) || 0);
    setV('dpRotate', rot); setT('dpRotateVal', `${rot}°`);

    const gl = Math.round((Number(dOv.glowStrength) || 0) * 100);
    setV('dpGlow', gl); setT('dpGlowVal', `${gl}%`);

    setV('dpZOrder', (Number(dOv.zOrder != null ? dOv.zOrder : box.zOrder) || 0) > 0 ? 1 : 0);

    const hideBtn = decoPopoverEl.querySelector('#btnDpHide');
    if (hideBtn) hideBtn.textContent = box.isCustom ? '🗑 删除此自定义元素' : '👁 隐藏此元素';

    decoPopoverEl.style.display = 'flex';
    const pw = decoPopoverEl.offsetWidth || 310;
    const ph = decoPopoverEl.offsetHeight || 360;
    let x = anchorPt ? anchorPt.x + 14 : (window.innerWidth - pw) / 2;
    let y = anchorPt ? anchorPt.y - 40 : (window.innerHeight - ph) / 2;
    if (!anchorPt) {
      const vp = canvasToViewport(box.aabb.x1, box.aabb.y0);
      x = vp.x + 18;
      y = vp.y - 20;
    }
    if (x + pw > window.innerWidth - 12) x = Math.max(12, x - pw - 40);
    if (y + ph > window.innerHeight - 12) y = Math.max(54, window.innerHeight - ph - 12);
    if (y < 54) y = 54;
    decoPopoverEl.style.left = `${Math.round(x)}px`;
    decoPopoverEl.style.top = `${Math.round(y)}px`;

    if (focusText && isTextElem) {
      const inp = decoPopoverEl.querySelector('#dpText');
      if (inp) { inp.focus(); inp.select(); }
    }
  }

  function alignSelectedGroup(mode) {
    const plan = host && host.getPlan ? host.getPlan() : null;
    if (!plan) return;
    const wTargets = getSelectedTargets();
    const dTargets = getSelectedDecoTargets();
    const wBoxes = wTargets.map(t => ({ t, box: findBox(t.lineId, t.wordIdx), ov: getWordOverride(t.lineId, t.wordIdx) })).filter(x => x.box);
    const dBoxes = dTargets.map(t => ({ t, box: findDecoBox(t.lineId, t.decoIdx), ov: getDecoOverride(t.lineId, t.decoIdx) })).filter(x => x.box);
    const ub = computeSelectionUnionBounds(wBoxes.map(x => x.box), dBoxes.map(x => x.box));
    if (!ub) return;

    const words = [];
    const decos = [];
    const addDelta = (entry, isWord, dpxX, dpxY) => {
      const patch = {};
      if (Math.abs(dpxX) > 0.1) patch.dx = (Number(entry.ov.dx) || 0) + dpxX / plan.width;
      if (Math.abs(dpxY) > 0.1) patch.dy = (Number(entry.ov.dy) || 0) + dpxY / plan.height;
      if (!Object.keys(patch).length) return;
      if (isWord) words.push({ lineId: entry.t.lineId, wordIdx: entry.t.wordIdx, patch });
      else decos.push({ lineId: entry.t.lineId, decoIdx: entry.t.decoIdx, patch });
    };

    const labelMap = {
      canvas_cx: '所选整体水平居中',
      canvas_cy: '所选整体垂直居中',
      left: '左边缘对齐',
      center_x: '水平中心对齐',
      right: '右边缘对齐',
      top: '顶边缘对齐',
      center_y: '垂直中心对齐',
      bottom: '底边缘对齐'
    };

    const all = [...wBoxes.map(x => ({ ...x, isWord: true })), ...dBoxes.map(x => ({ ...x, isWord: false }))];
    for (const item of all) {
      const r = (!item.isWord && (item.box.w < 14 || item.box.h < 14)) ? (item.box.hitAabb || item.box.aabb) : item.box.aabb;
      if (mode === 'canvas_cx') addDelta(item, item.isWord, plan.width * 0.5 - ub.cx, 0);
      else if (mode === 'canvas_cy') addDelta(item, item.isWord, 0, plan.height * 0.5 - ub.cy);
      else if (mode === 'left') addDelta(item, item.isWord, ub.x0 - r.x0, 0);
      else if (mode === 'center_x') addDelta(item, item.isWord, ub.cx - item.box.cx, 0);
      else if (mode === 'right') addDelta(item, item.isWord, ub.x1 - r.x1, 0);
      else if (mode === 'top') addDelta(item, item.isWord, 0, ub.y0 - r.y0);
      else if (mode === 'center_y') addDelta(item, item.isWord, 0, ub.cy - item.box.cy);
      else if (mode === 'bottom') addDelta(item, item.isWord, 0, ub.y1 - r.y1);
    }
    if ((words.length || decos.length) && host && host.batchSetMixedOverrides) {
      host.batchSetMixedOverrides({ words, decos }, labelMap[mode] || '批量对齐');
      syncActiveQuickBars();
    }
  }

  function hideSelectedMixedItems(label = '隐藏所选词与排版元素') {
    const wTargets = getSelectedTargets();
    const dTargets = getSelectedDecoTargets();
    const words = wTargets.map(t => ({ lineId: t.lineId, wordIdx: t.wordIdx, patch: { hidden: true } }));
    const decos = [];
    const removeCustomDecos = [];
    for (const dt of dTargets) {
      const box = findDecoBox(dt.lineId, dt.decoIdx);
      if (box && box.isCustom && box.customId) {
        removeCustomDecos.push({ lineId: dt.lineId, customId: box.customId });
      } else {
        decos.push({ lineId: dt.lineId, decoIdx: dt.decoIdx, patch: { hidden: true } });
      }
    }
    if (host && host.batchSetMixedOverrides) {
      host.batchSetMixedOverrides({ words, decos, removeCustomDecos }, label);
    }
    clearSelection(true);
    if (host && host.toast) {
      const parts = [];
      if (wTargets.length) parts.push(`${wTargets.length} 词`);
      if (dTargets.length) parts.push(`${dTargets.length} 元素`);
      host.toast(`👁 已隐藏/删除 ${parts.join(' + ')}（按 Ctrl+Z 可一键恢复）`);
    }
  }

  function openMixedContextMenu(clientX, clientY) {
    const wTargets = getSelectedTargets();
    const dTargets = getSelectedDecoTargets();
    const cfg = host && host.getConfig ? host.getConfig() : {};
    const primaryW = wTargets[wTargets.length - 1];
    const primaryWBox = primaryW ? findBox(primaryW.lineId, primaryW.wordIdx) : null;
    const fxOpts = (global.KLLayout && global.KLLayout.WORD_FX_OPTIONS) || [];
    const presetSub = getAllTemplates().map(tpl => ({
      label: tpl.name,
      action: () => {
        const cnt = applyWordTemplateToTargets(wTargets, tpl.style, `套用词模板「${tpl.name}」`);
        syncActiveQuickBars();
        if (host && host.toast) host.toast(`✨ 已将「${tpl.name}」套用到选中的 ${cnt} 个词（时间轴不变）`);
      }
    }));

    const items = [
      { type: 'header', label: `🧩 已框选 ${wTargets.length} 词 + ${dTargets.length} 个排版元素` },
      {
        label: '🎛 联动精调（颜色 / 缩放 / 旋转 / 透明 / 发光）…',
        action: () => { if (primaryW) openWordPopover(primaryW.lineId, primaryW.wordIdx, { x: clientX, y: clientY }); }
      },
      { type: 'sep' },
      {
        label: '🎨 全部统一换为当前强调色',
        action: () => {
          applyMixedBatch({ isAccent: true, color: null }, { color: cfg.accentColor || '#ff4d6d' }, '词与元素统一强调色');
          syncActiveQuickBars();
        }
      },
      {
        label: '⬜ 全部统一换为主字浅色',
        action: () => {
          applyMixedBatch({ isAccent: false, color: cfg.textColor || '#f4f1ea' }, { color: cfg.textColor || '#f4f1ea' }, '词与元素统一主字色');
          syncActiveQuickBars();
        }
      },
      {
        label: '📐 整体对齐与层级',
        submenu: [
          { label: '↔ 整体水平居中于画布', action: () => alignSelectedGroup('canvas_cx') },
          { label: '↕ 整体垂直居中于画布', action: () => alignSelectedGroup('canvas_cy') },
          { type: 'sep' },
          { label: '⬅ 左边缘相互对齐', action: () => alignSelectedGroup('left') },
          { label: '↔ 水平中心相互对齐', action: () => alignSelectedGroup('center_x') },
          { label: '➡ 右边缘相互对齐', action: () => alignSelectedGroup('right') },
          { label: '⬆ 顶边缘相互对齐', action: () => alignSelectedGroup('top') },
          { label: '↕ 垂直中心相互对齐', action: () => alignSelectedGroup('center_y') },
          { label: '⬇ 底边缘相互对齐', action: () => alignSelectedGroup('bottom') },
          { type: 'sep' },
          { label: '🔝 全部置于顶层前景', action: () => { applyMixedBatch({ zOrder: 1 }, { zOrder: 1 }, '所选全部置顶'); syncActiveQuickBars(); } },
          { label: '🔻 全部置于底层', action: () => { applyMixedBatch({ zOrder: -1 }, { zOrder: 0 }, '所选全部置底'); syncActiveQuickBars(); } },
          { label: '↺ 还原全部位置与旋转角度', action: () => { applyMixedBatch({ dx: 0, dy: 0, rotateDeg: 0 }, { dx: 0, dy: 0, rotateDeg: 0 }, '还原所选位置与角度'); syncActiveQuickBars(); } }
        ]
      },
      { type: 'sep' },
      {
        label: `⚡ 批量设置所选 ${wTargets.length} 词动效`,
        submenu: fxOpts.map(o => ({
          label: o.label,
          action: () => {
            host.batchSetWordOverrides(wTargets.map(t => ({ lineId: t.lineId, wordIdx: t.wordIdx, patch: { fx: o.value } })), `批量设置词效：${o.label}`);
            syncActiveQuickBars();
          }
        }))
      },
      { label: `⭐ 为所选 ${wTargets.length} 词套用词模板`, submenu: presetSub },
      {
        label: copiedWordTpl ? `📥 粘贴词模板到所选词（${copiedWordTpl.sourceWord}）` : '📥 粘贴词样式模板',
        disabled: !copiedWordTpl,
        action: () => {
          applyWordTemplateToTargets(wTargets, copiedWordTpl.style, '粘贴词样式模板');
          syncActiveQuickBars();
        }
      },
      { type: 'sep' },
      {
        label: `👁 一起隐藏 / 删除所选（${wTargets.length}词+${dTargets.length}元素）`,
        shortcut: 'Delete',
        danger: true,
        action: () => hideSelectedMixedItems('批量隐藏所选词与排版元素')
      },
      {
        label: '↺ 一起重置所选词与元素全部改动',
        danger: true,
        action: () => {
          if (host && host.resetMixedOverrides) host.resetMixedOverrides({ words: wTargets, decos: dTargets });
          hidePopover();
          syncActiveQuickBars();
        }
      }
    ];
    if (primaryWBox) {
      items.push({ type: 'sep' }, { label: '✂ 本句排版折行（不改文案）', submenu: buildWrapSubmenu(primaryWBox.lineId) });
    }
    openContextMenu(clientX, clientY, items);
  }

  function openDecoContextMenu(clientX, clientY, box) {
    const dk = keyOf(box.lineId, box.decoIdx);
    if (selectedKeys.length > 0 && selectedDecoKeys.includes(dk)) {
      openMixedContextMenu(clientX, clientY);
      return;
    }
    if (!selectedDecoKeys.includes(dk)) {
      selectDeco(box.lineId, box.decoIdx, { additive: false, showQuick: true });
    }
    const dTargets = getSelectedDecoTargets();
    const multi = dTargets.length > 1;
    const dOv = getDecoOverride(box.lineId, box.decoIdx);
    const cfg = host && host.getConfig ? host.getConfig() : {};
    const isTop = (Number(dOv.zOrder != null ? dOv.zOrder : box.zOrder) || 0) > 0;
    const isTextElem = !multi && (box.type === 'label' || box.type === 'ticker');
    const applyAllDecos = (patch, label) => {
      applyMixedBatch(null, patch, label);
      updateDecoQuickBar();
    };

    const items = [
      { type: 'header', label: multi ? `🧩 已选中 ${dTargets.length} 个排版元素` : `排版元素 · ${box.decoLabel}${box.isMeta ? '（场景角标）' : ''}` },
      {
        label: isTextElem ? '✏ 编辑文字 / 字体 / 样式…' : (multi ? '🎛 批量精调所选元素…' : '🎛 打开元素精调浮窗…'),
        shortcut: '双击元素',
        action: () => openDecoPopover(box.lineId, box.decoIdx, { x: clientX, y: clientY }, { focusText: isTextElem })
      },
      { type: 'sep' },
      {
        label: '🎨 换为当前强调色',
        action: () => applyAllDecos({ color: cfg.accentColor || '#ff4d6d' }, '更改排版元素颜色')
      },
      {
        label: '⬜ 换为主字浅色',
        action: () => applyAllDecos({ color: cfg.textColor || '#f4f1ea' }, '更改排版元素颜色')
      },
      {
        label: isTop ? '🔻 移至歌词下方' : '🔝 置于歌词上方',
        checked: isTop,
        action: () => applyAllDecos({ zOrder: isTop ? 0 : 1 }, '调整排版元素层级')
      },
      {
        label: '↔ 水平对齐画布中心',
        action: () => alignSelectedGroup('canvas_cx')
      },
      {
        label: '↕ 垂直对齐画布中心',
        action: () => alignSelectedGroup('canvas_cy')
      },
      ...(multi ? [{
        label: '📐 多元素相互对齐',
        submenu: [
          { label: '⬅ 左边缘对齐', action: () => alignSelectedGroup('left') },
          { label: '↔ 水平中心对齐', action: () => alignSelectedGroup('center_x') },
          { label: '➡ 右边缘对齐', action: () => alignSelectedGroup('right') },
          { label: '⬆ 顶边缘对齐', action: () => alignSelectedGroup('top') },
          { label: '↕ 垂直中心对齐', action: () => alignSelectedGroup('center_y') },
          { label: '⬇ 底边缘对齐', action: () => alignSelectedGroup('bottom') }
        ]
      }] : []),
      { type: 'sep' },
      {
        label: multi ? `👁 批量隐藏 / 删除这 ${dTargets.length} 个元素` : (box.isCustom ? '🗑 删除此自定义元素' : '👁 隐藏此排版元素'),
        shortcut: 'Delete',
        danger: true,
        action: () => hideSelectedMixedItems(multi ? '批量隐藏排版元素' : `隐藏${box.decoLabel}`)
      },
      {
        label: multi ? `↺ 重置这 ${dTargets.length} 个元素全部改动` : '↺ 重置此元素全部改动',
        action: () => {
          if (multi && host && host.resetMixedOverrides) {
            host.resetMixedOverrides({ words: [], decos: dTargets });
          } else if (host && host.resetDecoOverride) {
            host.resetDecoOverride(box.lineId, box.decoIdx);
          }
          updateDecoQuickBar();
          hideDecoPopover();
        }
      }
    ];
    openContextMenu(clientX, clientY, items);
  }

  // ---- Native-Styled Right-Click Context Menu Engine ----
  function hideContextMenu() {
    if (ctxMenuEl) {
      ctxMenuEl.style.display = 'none';
      ctxMenuEl.innerHTML = '';
    }
  }

  function renderMenuItems(container, items) {
    for (const it of items) {
      if (it.type === 'sep') {
        const d = document.createElement('div');
        d.className = 'ctx-sep';
        container.appendChild(d);
        continue;
      }
      if (it.type === 'header') {
        const h = document.createElement('div');
        h.className = 'ctx-header';
        h.textContent = it.label;
        container.appendChild(h);
        continue;
      }
      const row = document.createElement('div');
      row.className = 'ctx-item' + (it.disabled ? ' disabled' : '') + (it.danger ? ' danger' : '') + (it.submenu ? ' has-sub' : '');
      const checkMark = it.checked ? '<span class="ctx-check">✓</span>' : '<span class="ctx-check"></span>';
      const rightHint = it.submenu
        ? '<span class="ctx-arrow">▸</span>'
        : (it.shortcut ? `<span class="ctx-kbd">${it.shortcut}</span>` : '');
      row.innerHTML = `${checkMark}<span class="ctx-lbl">${it.label}</span>${rightHint}`;

      if (it.onDelete && !it.disabled) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'ctx-mini-del';
        delBtn.textContent = '✕';
        delBtn.title = '删除此自定义词模板';
        delBtn.addEventListener('click', ev => {
          ev.stopPropagation();
          it.onDelete();
          hideContextMenu();
        });
        row.appendChild(delBtn);
      }

      if (it.submenu && !it.disabled) {
        const sub = document.createElement('div');
        sub.className = 'ctx-submenu';
        renderMenuItems(sub, it.submenu);
        row.appendChild(sub);
        row.addEventListener('mouseenter', () => {
          sub.classList.remove('flip-left', 'flip-up');
          const r = row.getBoundingClientRect();
          const sw = sub.offsetWidth || 210;
          const sh = sub.offsetHeight || 260;
          if (r.right + sw > window.innerWidth - 8) sub.classList.add('flip-left');
          if (r.top + sh > window.innerHeight - 8) sub.classList.add('flip-up');
        });
      } else if (!it.disabled && typeof it.action === 'function') {
        row.addEventListener('click', ev => {
          ev.stopPropagation();
          hideContextMenu();
          it.action();
        });
      }
      container.appendChild(row);
    }
  }

  function openContextMenu(clientX, clientY, items) {
    if (!ctxMenuEl) return;
    hideQuickBar();
    ctxMenuEl.innerHTML = '';
    renderMenuItems(ctxMenuEl, items);
    ctxMenuEl.style.display = 'block';
    const mw = ctxMenuEl.offsetWidth || 236;
    const mh = ctxMenuEl.offsetHeight || 320;
    const left = clamp(clientX + 2, 8, window.innerWidth - mw - 8);
    const top = clamp(clientY + 2, 8, window.innerHeight - mh - 8);
    ctxMenuEl.style.left = `${Math.round(left)}px`;
    ctxMenuEl.style.top = `${Math.round(top)}px`;
  }

  function buildWrapSubmenu(lineId) {
    const curWrap = host && host.getLineWrapRows ? host.getLineWrapRows(lineId) : 0;
    const opts = [
      { v: 0, label: '自动（跟随版式）' },
      { v: 1, label: '强制 1 行（不折行）' },
      { v: 2, label: '排版折成 2 行' },
      { v: 3, label: '排版折成 3 行' },
      { v: 4, label: '排版折成 4 行' }
    ];
    return opts.map(o => ({
      label: o.label,
      checked: curWrap === o.v,
      action: () => host && host.setLineWrapRows && host.setLineWrapRows(lineId, o.v)
    }));
  }

  function openWordContextMenu(clientX, clientY, box) {
    const k = keyOf(box.lineId, box.wordIdx);
    if (selectedDecoKeys.length > 0 && selectedKeys.includes(k)) {
      openMixedContextMenu(clientX, clientY);
      return;
    }
    if (!selectedKeys.includes(k)) {
      selectWord(box.lineId, box.wordIdx, { additive: false, showQuick: true });
    }
    const targets = getSelectedTargets();
    const multi = targets.length > 1;
    const wOv = getWordOverride(box.lineId, box.wordIdx);
    const curAcc = wOv.isAccent !== undefined ? !!wOv.isAccent : !!box.isAccent;
    const curOut = wOv.isOutline !== undefined ? !!wOv.isOutline : !!box.isOutline;
    const curFx = wOv.fx || 'auto';
    const curEntry = wOv.entryStyle || 'inherit';
    const curPill = wOv.bgPill || 'none';
    const curFont = wOv.fontFamily || '';
    const curUnlocked = !!wOv.timeUnlocked;
    const curInWord3D = word3DModeKey === keyOf(box.lineId, box.wordIdx);

    const applyToSelected = (patch, label) => {
      if (host && host.batchSetWordOverrides) {
        host.batchSetWordOverrides(targets.map(t => ({ lineId: t.lineId, wordIdx: t.wordIdx, patch })), label);
      }
      updateQuickBar();
    };

    const fxOpts = (global.KLLayout && global.KLLayout.WORD_FX_OPTIONS) || [];
    const entryOpts = (global.KLLayout && global.KLLayout.WORD_ENTRY_OPTIONS) || [];
    const quickFonts = ['', 'Microsoft YaHei', 'SimHei', 'KaiTi', 'SimSun', 'Impact', 'Georgia', 'Arial Black', 'Consolas', ...((host && host.getInstalledFonts) ? host.getInstalledFonts().slice(0, 12) : [])];
    const uniqueFonts = [...new Set(quickFonts)];

    const presetSub = getAllTemplates().map(tpl => ({
      label: tpl.name,
      action: () => {
        const cnt = applyWordTemplateToTargets(targets, tpl.style, `套用词模板「${tpl.name}」`);
        updateQuickBar();
        if (host && host.toast) host.toast(`✨ 已将「${tpl.name}」套用到 ${cnt} 个词（时间轴不变）`);
      },
      onDelete: tpl.builtin ? null : () => {
        customTemplates = customTemplates.filter(t => t.id !== tpl.id);
        saveCustomTemplates();
        if (host && host.toast) host.toast(`🗑 已删除词模板「${tpl.name}」`);
      }
    }));

    const items = [
      { type: 'header', label: multi ? `已选中 ${targets.length} 个词 · ${curUnlocked ? '时间轴已解锁' : '时间轴锁定'}` : `词「${String(box.text || '').slice(0, 14)}」· ${curUnlocked ? '时间轴已解锁' : '时间轴锁定'}` },
      {
        label: '🎨 打开此词精调浮窗…',
        shortcut: '双击词',
        action: () => openWordPopover(box.lineId, box.wordIdx, { x: clientX, y: clientY })
      },
      {
        label: curInWord3D ? '✅ 退出此词 3D 四角拖拽' : '🧊 开启此词 3D 四角拖拽',
        checked: curInWord3D,
        action: () => {
          setWord3DMode(box.lineId, box.wordIdx, !curInWord3D);
          if (!curInWord3D && host && host.toast) host.toast(`🧊 已开启词「${box.text}」的 3D 四角拖拽，直接拖 TL/TR/BR/BL（按 Esc 退出）`);
        }
      },
      {
        label: '🧊 单字 3D 透视预设',
        submenu: Object.entries(WORD_3D_PRESETS).map(([pk, p]) => ({
          label: p.label,
          action: () => {
            if (pk === 'flat') applyToSelected({ perspective: null }, '重置单词 3D 透视');
            else applyToSelected({ perspective: { pitch: p.pitch, yaw: p.yaw, depth: p.depth, quad: null } }, `单字 3D：${p.label}`);
          }
        }))
      },
      {
        label: curUnlocked ? '🔒 重新锁定此词时间轴' : '🔓 解锁此词时间轴并编辑…',
        checked: curUnlocked,
        action: () => {
          const next = !curUnlocked;
          setWordOverride(box.lineId, box.wordIdx, { timeUnlocked: next ? true : null }, { label: next ? '解锁单词时间轴' : '锁定单词时间轴' });
          if (next) {
            openWordPopover(box.lineId, box.wordIdx, { x: clientX, y: clientY });
            if (host && host.toast) host.toast(`🔓 已解锁词「${box.text}」时间轴，可单独调整入场偏移与速率`);
          } else {
            syncPopoverTimingAnd3D(box.lineId, box.wordIdx);
            if (host && host.toast) host.toast(`🔒 已重新锁定词「${box.text}」时间轴`);
          }
        }
      },
      { type: 'sep' },
      {
        label: '✨ 设为重点强调色',
        checked: curAcc,
        action: () => applyToSelected({ isAccent: !curAcc, color: null }, '切换单词强调色')
      },
      {
        label: '⬜ 切换空心描边字',
        checked: curOut,
        action: () => applyToSelected({ isOutline: !curOut }, '切换单词空心描边')
      },
      {
        label: '⚡ 单词动效',
        submenu: fxOpts.map(o => ({
          label: o.label,
          checked: curFx === o.value,
          action: () => applyToSelected({ fx: o.value }, `设置词效：${o.label}`)
        }))
      },
      {
        label: '🎬 单词入场方式',
        submenu: entryOpts.map(o => ({
          label: o.label,
          checked: curEntry === o.value,
          action: () => applyToSelected({ entryStyle: o.value }, `设置词入场：${o.label}`)
        }))
      },
      {
        label: '🏷 底色标签 / 高亮',
        submenu: BG_PILL_OPTIONS.map(o => ({
          label: o.label,
          checked: curPill === o.value,
          action: () => applyToSelected({ bgPill: o.value }, `设置词底块：${o.label}`)
        }))
      },
      {
        label: '🔤 快速换此词字体',
        submenu: uniqueFonts.map(f => ({
          label: f || '跟随本句默认字体',
          checked: curFont === f,
          action: () => applyToSelected({ fontFamily: f }, f ? `换词字体：${f}` : '恢复本句默认字体')
        }))
      },
      { type: 'sep' },
      {
        label: '📋 复制此词样式模板',
        shortcut: 'Ctrl+Alt+C',
        action: () => {
          copiedWordTpl = extractWordTemplate(box.lineId, box.wordIdx);
          updateQuickBar();
          if (host && host.toast) host.toast(`📋 已复制词「${copiedWordTpl.sourceWord}」的样式模板，右键任意词即可粘贴`);
        }
      },
      {
        label: copiedWordTpl ? `📥 粘贴词模板（${copiedWordTpl.sourceWord}）` : '📥 粘贴词样式模板',
        shortcut: 'Ctrl+Alt+V',
        disabled: !copiedWordTpl,
        action: () => {
          const cnt = applyWordTemplateToTargets(targets, copiedWordTpl.style, '粘贴词样式模板');
          updateQuickBar();
          if (host && host.toast) host.toast(`📥 已粘贴词模板到 ${cnt} 个词（保留原位置与时间轴）`);
        }
      },
      {
        label: '⚡ 将此词模板套用到本句全部词',
        action: () => {
          const tpl = extractWordTemplate(box.lineId, box.wordIdx);
          const allWords = getLiveBoxes().filter(b => b.lineId === box.lineId).map(b => ({ lineId: b.lineId, wordIdx: b.wordIdx }));
          const cnt = applyWordTemplateToTargets(allWords, tpl.style, '将词模板套用到本句全部词');
          updateQuickBar();
          if (host && host.toast) host.toast(`⚡ 已将「${tpl.sourceWord}」的模板统一套用到本句 ${cnt} 个词！`);
        }
      },
      {
        label: '⭐ 套用词模板库',
        submenu: presetSub
      },
      {
        label: '💾 存为常用词模板…',
        action: () => {
          const tpl = extractWordTemplate(box.lineId, box.wordIdx);
          const defaultName = `我的词模板 · ${String(box.text || '').slice(0, 8)}`;
          const name = window.prompt('给这个词样式模板起个名字（后续可在右键任意词时一键套用）：', defaultName);
          if (!name || !name.trim()) return;
          customTemplates.push({ id: 'tpl_' + Date.now(), name: '⭐ ' + name.trim(), builtin: false, style: tpl.style });
          saveCustomTemplates();
          if (host && host.toast) host.toast(`💾 已存入词模板库「${name.trim()}」`);
        }
      },
      { type: 'sep' },
      {
        label: '📐 位置与层级',
        submenu: [
          {
            label: '↔ 水平对齐画布中心',
            action: () => {
              const plan = host.getPlan();
              if (!plan) return;
              const curDx = Number(wOv.dx) || 0;
              const deltaDx = (plan.width * 0.5 - box.cx) / plan.width;
              applyToSelected({ dx: curDx + deltaDx }, '单词水平居中');
            }
          },
          {
            label: '↕ 垂直对齐画布中心',
            action: () => {
              const plan = host.getPlan();
              if (!plan) return;
              const curDy = Number(wOv.dy) || 0;
              const deltaDy = (plan.height * 0.5 - box.cy) / plan.height;
              applyToSelected({ dy: curDy + deltaDy }, '单词垂直居中');
            }
          },
          { label: '🔝 置于顶层前景', checked: (Number(wOv.zOrder) || 0) > 0, action: () => applyToSelected({ zOrder: 1 }, '单词置顶') },
          { label: '🔻 置于底层背景', checked: (Number(wOv.zOrder) || 0) < 0, action: () => applyToSelected({ zOrder: -1 }, '单词置底') },
          { label: '↺ 恢复默认层级', checked: (Number(wOv.zOrder) || 0) === 0, action: () => applyToSelected({ zOrder: 0 }, '恢复默认层级') },
          { type: 'sep' },
          { label: '↺ 仅还原此词位置 / 角度', action: () => applyToSelected({ dx: 0, dy: 0, rotateDeg: 0, skewX: 0 }, '还原单词位置') }
        ]
      },
      {
        label: '👁 隐藏此元素（不改歌词原文）',
        action: () => {
          applyToSelected({ hidden: true }, '隐藏元素');
          clearSelection(true);
        }
      },
      {
        label: '↺ 重置此词全部改动',
        danger: true,
        action: () => {
          if (host && host.resetWordOverrides) host.resetWordOverrides(targets);
          updateQuickBar();
          hidePopover();
        }
      },
      { type: 'sep' },
      { label: '✂ 本句排版折行（不改文案）', submenu: buildWrapSubmenu(box.lineId) },
      { label: '📋 复制整句样式', action: () => host && host.copyLineStyle && host.copyLineStyle(box.lineId) },
      { label: '📐 开启本句 3D 透视四角拖拽', action: () => host && host.toggleCornerPin && host.toggleCornerPin(true) }
    ];

    openContextMenu(clientX, clientY, items);
  }

  function openCanvasContextMenu(clientX, clientY) {
    const lineId = host && host.getActiveLineId ? host.getActiveLineId() : null;
    const isPlaying = host && host.isPlaying && host.isPlaying();
    const guidesOn = !!(document.getElementById('chkGuides') && document.getElementById('chkGuides').checked);
    const cornerOn = !!(host && host.isCornerPinActive && host.isCornerPinActive());
    const leftHidden = document.body.classList.contains('hide-left-panel');
    const rightHidden = document.body.classList.contains('hide-right-panel');

    const items = [
      { type: 'header', label: lineId != null ? `画布快捷操作 · 第 #${lineId + 1} 句` : '画布快捷操作' },
      { label: isPlaying ? '⏸ 暂停预览' : '▶ 播放预览', shortcut: '空格', action: () => host && host.togglePlay && host.togglePlay() },
      { label: '📐 3D 透视四角拖拽模式', checked: cornerOn, action: () => host && host.toggleCornerPin && host.toggleCornerPin() },
      { label: '📏 安全区辅助线', checked: guidesOn, action: () => { const c = document.getElementById('chkGuides'); if (c) { c.checked = !c.checked; c.dispatchEvent(new Event('change')); } } },
      { type: 'sep' }
    ];

    if (lineId != null) {
      const clickPt = clientToCanvasPt(clientX, clientY);
      const plan = host && host.getPlan ? host.getPlan() : null;
      const xFrac = (clickPt && plan) ? clamp(clickPt.x / plan.width, 0.06, 0.94) : 0.5;
      const yFrac = (clickPt && plan) ? clamp(clickPt.y / plan.height, 0.08, 0.92) : 0.5;
      const lineMetaOn = host && host.isLineMetaLabelsVisible ? host.isLineMetaLabelsVisible(lineId) : false;
      const hiddenCount = host && host.getHiddenElementsCount ? host.getHiddenElementsCount(lineId) : 0;

      items.push(
        {
          label: '🧩 全选本句全部词与排版元素',
          shortcut: 'Shift+框选',
          action: () => {
            const wKeys = getLiveBoxes().filter(b => b.lineId === lineId).map(b => keyOf(b.lineId, b.wordIdx));
            const dKeys = getLiveDecoBoxes().filter(db => db.lineId === lineId).map(db => keyOf(db.lineId, db.decoIdx));
            if (wKeys.length || dKeys.length) {
              setMixedSelection(wKeys, dKeys, { showQuick: true });
              if (host && host.toast) host.toast(`🧩 已全选本句 ${wKeys.length} 词 + ${dKeys.length} 个排版元素，可直接拖拽/缩放/旋转`);
            }
          }
        },
        {
          label: '🏷️ 显示本句场景/时间码角标 (35MM等)',
          checked: lineMetaOn,
          action: () => host && host.toggleLineMetaLabels && host.toggleLineMetaLabels(lineId)
        },
        {
          label: '➕ 添加排版装饰元素',
          submenu: [
            { label: '📏 添加竖线（可自由拉长/调色）', action: () => host && host.addCustomDeco && host.addCustomDeco(lineId, 'vline', xFrac, yFrac) },
            { label: '➖ 添加横线（可自由拉宽/调色）', action: () => host && host.addCustomDeco && host.addCustomDeco(lineId, 'hline', xFrac, yFrac) },
            { label: '🏷 添加自定义角标文字（双击改字）', action: () => host && host.addCustomDeco && host.addCustomDeco(lineId, 'label', xFrac, yFrac) }
          ]
        },
        ...(hiddenCount > 0 ? [{
          label: `↺ 恢复本句已隐藏的 ${hiddenCount} 个元素`,
          action: () => host && host.restoreHiddenDecos && host.restoreHiddenDecos(lineId)
        }] : []),
        { type: 'sep' },
        { label: '✂ 本句排版折行（不改文案）', submenu: buildWrapSubmenu(lineId) },
        { label: '🎲 本句适配换版式', action: () => { const b = document.getElementById('btnShuffleLine'); if (b) b.click(); } },
        { label: '📋 复制本句样式', action: () => host && host.copyLineStyle && host.copyLineStyle(lineId) },
        { label: '📥 粘贴整句样式到此句', disabled: !(host && host.hasCopiedLineStyle && host.hasCopiedLineStyle()), action: () => host && host.pasteLineStyle && host.pasteLineStyle(lineId) },
        { label: '↺ 重置本句全部词与元素微调', danger: true, action: () => host && host.resetAllWordsOnLine && host.resetAllWordsOnLine(lineId) },
        { type: 'sep' }
      );
    }

    items.push(
      { label: leftHidden ? '◧ 显示左侧栏' : '◧ 隐藏左侧栏', action: () => host && host.toggleLeftPanel && host.toggleLeftPanel() },
      { label: rightHidden ? '◨ 显示右侧栏' : '◨ 隐藏右侧栏', action: () => host && host.toggleRightPanel && host.toggleRightPanel() }
    );

    openContextMenu(clientX, clientY, items);
  }

  function openLineItemContextMenu(clientX, clientY, lineId) {
    if (host && host.ensureLineSelected) host.ensureLineSelected(lineId);
    const items = [
      { type: 'header', label: `第 #${lineId + 1} 句快捷操作` },
      { label: '⬆ 沿用上一句样式', disabled: lineId <= 0, action: () => { const b = document.getElementById('btnInheritPrevStyle'); if (b && !b.disabled) b.click(); } },
      { label: '⬇ 把本句样式套到下一句', action: () => { const b = document.getElementById('btnApplyStyleNext'); if (b && !b.disabled) b.click(); } },
      { type: 'sep' },
      { label: '📋 复制本句样式', action: () => host && host.copyLineStyle && host.copyLineStyle(lineId) },
      { label: '📥 粘贴样式到此句', disabled: !(host && host.hasCopiedLineStyle && host.hasCopiedLineStyle()), action: () => host && host.pasteLineStyle && host.pasteLineStyle(lineId) },
      { label: '✂ 排版折行（不改文案）', submenu: buildWrapSubmenu(lineId) },
      { type: 'sep' },
      { label: '➕ 在此句下方插入一句', action: () => { const b = document.getElementById('btnInsertAfterLine'); if (b) b.click(); } },
      { label: '🎬 单独导出此句素材', action: () => { const b = document.getElementById('btnExportThisLine'); if (b) b.click(); } },
      { label: '↺ 重置此句全部单词微调', action: () => host && host.resetAllWordsOnLine && host.resetAllWordsOnLine(lineId) },
      { label: '🗑 删除此句', danger: true, action: () => { const b = document.getElementById('btnDeleteLine'); if (b) b.click(); } }
    ];
    openContextMenu(clientX, clientY, items);
  }

  // ---- Pointer Dragging (Shift+Drag Marquee / Move with Magnetic Snap / Group Scale & Rotate / 3D Pins) ----
  function buildGroupMoveItems(lineId, pt) {
    const wTargets = getSelectedTargets();
    const dTargets = getSelectedDecoTargets();
    const wordItems = wTargets.map(t => {
      const b = findBox(t.lineId, t.wordIdx);
      const wOv = getWordOverride(t.lineId, t.wordIdx);
      return {
        lineId: t.lineId,
        wordIdx: t.wordIdx,
        origDx: Number(wOv.dx) || 0,
        origDy: Number(wOv.dy) || 0,
        origCx: b ? b.cx : pt.x,
        origCy: b ? b.cy : pt.y,
        origScale: Number(wOv.scale) || 1.0,
        origRot: Number(wOv.rotateDeg) || 0
      };
    });
    const decoItems = dTargets.map(t => {
      const b = findDecoBox(t.lineId, t.decoIdx);
      const dOv = getDecoOverride(t.lineId, t.decoIdx);
      return {
        lineId: t.lineId,
        decoIdx: t.decoIdx,
        origDx: Number(dOv.dx) || 0,
        origDy: Number(dOv.dy) || 0,
        origCx: b ? b.cx : pt.x,
        origCy: b ? b.cy : pt.y,
        origScaleX: Number(dOv.scaleX) || 1.0,
        origScaleY: Number(dOv.scaleY) || 1.0,
        origRot: Number(dOv.rotateDeg) || 0
      };
    });
    const wBoxes = wTargets.map(t => findBox(t.lineId, t.wordIdx)).filter(Boolean);
    const dBoxes = dTargets.map(t => findDecoBox(t.lineId, t.decoIdx)).filter(Boolean);
    const ub = computeSelectionUnionBounds(wBoxes, dBoxes);
    const selWSet = new Set(selectedKeys);
    const selDSet = new Set(selectedDecoKeys);
    const siblings = [
      ...getLiveBoxes().filter(b => b.lineId === lineId && !selWSet.has(keyOf(b.lineId, b.wordIdx))),
      ...getLiveDecoBoxes().filter(db => db.lineId === lineId && !selDSet.has(keyOf(db.lineId, db.decoIdx)))
    ];
    return { wordItems, decoItems, unionBounds: ub, siblings };
  }

  function onOverlayPointerDown(ev) {
    if (ev.button !== 0) return; // Right-click handled by contextmenu
    if (host && host.isCornerPinActive && host.isCornerPinActive()) return;
    hideContextMenu();

    const plan = host && host.getPlan ? host.getPlan() : null;
    if (!plan) return;

    const capturePtr = pid => { try { overlayEl.setPointerCapture(pid); } catch {} };
    const handleEl = ev.target && ev.target.closest ? ev.target.closest('.we-handle') : null;
    if (handleEl) {
      const role = String(handleEl.dataset.role || '');
      const pt = clientToCanvasPt(ev.clientX, ev.clientY);
      if (!pt) return;

      if ((role === 'group_scale' || role === 'group_rotate') && getTotalSelectedCount() >= 2) {
        ev.preventDefault();
        ev.stopPropagation();
        const firstLine = selectedKeys.length ? parseKey(selectedKeys[0]).lineId : parseDecoKey(selectedDecoKeys[0]).lineId;
        const g = buildGroupMoveItems(firstLine, pt);
        if (!g.unionBounds) return;
        const gcx = g.unionBounds.cx;
        const gcy = g.unionBounds.cy;
        dragOp = {
          mode: role,
          startPt: pt,
          groupCx: gcx,
          groupCy: gcy,
          startDist: Math.max(12, Math.hypot(pt.x - gcx, pt.y - gcy)),
          startAngle: Math.atan2(pt.y - gcy, pt.x - gcx),
          wordItems: g.wordItems,
          decoItems: g.decoItems,
          moved: false,
          guides: []
        };
        capturePtr(ev.pointerId);
        return;
      }

      if (selectedDecoKeys.length === 1 && selectedKeys.length === 0 && role.startsWith('deco_')) {
        ev.preventDefault();
        ev.stopPropagation();
        const target = parseDecoKey(selectedDecoKeys[0]);
        const box = findDecoBox(target.lineId, target.decoIdx);
        if (!box) return;
        const dOv = getDecoOverride(target.lineId, target.decoIdx);
        dragOp = {
          mode: role,
          target,
          box,
          startPt: pt,
          cx: box.cx,
          cy: box.cy,
          startDist: Math.max(10, Math.hypot(pt.x - box.cx, pt.y - box.cy)),
          startAngle: Math.atan2(pt.y - box.cy, pt.x - box.cx),
          origScaleX: Number(dOv.scaleX) || 1.0,
          origScaleY: Number(dOv.scaleY) || 1.0,
          origThick: Number(dOv.thickness) || Number(box.thickness) || (box.axis === 'y' ? box.w : box.h) || 2,
          origRot: Number(dOv.rotateDeg) || 0,
          moved: false,
          guides: []
        };
        capturePtr(ev.pointerId);
        return;
      }

      if (selectedKeys.length === 1 && selectedDecoKeys.length === 0) {
        ev.preventDefault();
        ev.stopPropagation();
        const target = parseKey(selectedKeys[0]);
        const box = findBox(target.lineId, target.wordIdx);
        if (!box) return;
        const wOv = getWordOverride(target.lineId, target.wordIdx);
        if (role === 'pin3d') {
          const cornerIdx = Number(handleEl.dataset.corner) || 0;
          const baseQuad = (box.normQuad && box.normQuad.length === 4)
            ? box.normQuad.map(q => ({ x: Number(q.x), y: Number(q.y) }))
            : [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
          dragOp = {
            mode: 'pin3d',
            target,
            cornerIdx,
            startPt: pt,
            tm: box.tm || { a: 1, b: 0, c: 0, d: 1, e: box.cx, f: box.cy },
            hw: Math.max(12, box.hw || box.w * 0.5),
            hh: Math.max(12, box.hh || box.h * 0.5),
            quad: baseQuad,
            depth: Number((wOv.perspective && wOv.perspective.depth) ?? 58),
            moved: false,
            guides: []
          };
          capturePtr(ev.pointerId);
          return;
        }
        dragOp = {
          mode: role,
          target,
          startPt: pt,
          cx: box.cx,
          cy: box.cy,
          startDist: Math.max(12, Math.hypot(pt.x - box.cx, pt.y - box.cy)),
          startAngle: Math.atan2(pt.y - box.cy, pt.x - box.cx),
          origScale: Number(wOv.scale) || 1.0,
          origRot: Number(wOv.rotateDeg) || 0,
          moved: false,
          guides: []
        };
        capturePtr(ev.pointerId);
        return;
      }
    }

    // 2. Hit-test visible words & layout elements on canvas
    const pt = clientToCanvasPt(ev.clientX, ev.clientY);
    if (!pt) return;
    const anyHit = hitTestAny(pt);

    // 3. Shift + Left Mouse Button -> Drag to Marquee Box-Select words & layout elements together (or Shift+Click to toggle-add!)
    if (ev.shiftKey) {
      ev.preventDefault();
      dragOp = {
        mode: 'marquee',
        startPt: pt,
        curPt: pt,
        shiftHit: anyHit,
        moved: false,
        guides: []
      };
      overlayEl.style.cursor = 'crosshair';
      capturePtr(ev.pointerId);
      return;
    }

    if (!anyHit) {
      clearSelection(true);
      return;
    }

    // 4. Ctrl/Cmd + Click -> Toggle-add/remove word or layout element into unified mixed selection
    if (ev.ctrlKey || ev.metaKey) {
      ev.preventDefault();
      if (anyHit.kind === 'deco') {
        selectDeco(anyHit.box.lineId, anyHit.box.decoIdx, { additive: true, showQuick: true });
      } else {
        selectWord(anyHit.box.lineId, anyHit.box.wordIdx, { additive: true, showQuick: true });
      }
      return;
    }

    ev.preventDefault();
    const isDecoHit = anyHit.kind === 'deco';
    const hitKey = isDecoHit
      ? keyOf(anyHit.box.lineId, anyHit.box.decoIdx)
      : keyOf(anyHit.box.lineId, anyHit.box.wordIdx);
    const alreadySelected = isDecoHit
      ? selectedDecoKeys.includes(hitKey)
      : selectedKeys.includes(hitKey);

    if (!alreadySelected) {
      if (isDecoHit) selectDeco(anyHit.box.lineId, anyHit.box.decoIdx, { additive: false, showQuick: true });
      else selectWord(anyHit.box.lineId, anyHit.box.wordIdx, { additive: false, showQuick: true });
    } else {
      syncActiveQuickBars();
    }

    // 5. Multi-selection / Mixed selection -> Unified Group Move (words + layout elements move rigidly together!)
    if (getTotalSelectedCount() > 1) {
      const g = buildGroupMoveItems(anyHit.box.lineId, pt);
      dragOp = {
        mode: 'group_move',
        startPt: pt,
        wordItems: g.wordItems,
        decoItems: g.decoItems,
        anchorCx: g.unionBounds ? g.unionBounds.cx : anyHit.box.cx,
        anchorCy: g.unionBounds ? g.unionBounds.cy : anyHit.box.cy,
        siblings: g.siblings,
        moved: false,
        guides: []
      };
      capturePtr(ev.pointerId);
      return;
    }

    // 6. Single deco move
    if (isDecoHit) {
      const dBox = anyHit.box;
      const dOv = getDecoOverride(dBox.lineId, dBox.decoIdx);
      const siblings = [
        ...getLiveBoxes().filter(b => b.lineId === dBox.lineId),
        ...getLiveDecoBoxes().filter(b => b.lineId === dBox.lineId && b.decoIdx !== dBox.decoIdx)
      ];
      dragOp = {
        mode: 'deco_move',
        target: { lineId: dBox.lineId, decoIdx: dBox.decoIdx },
        box: dBox,
        startPt: pt,
        origDx: Number(dOv.dx) || 0,
        origDy: Number(dOv.dy) || 0,
        origCx: dBox.cx,
        origCy: dBox.cy,
        siblings,
        moved: false,
        guides: []
      };
      capturePtr(ev.pointerId);
      return;
    }

    // 7. Single word move
    const hit = anyHit.box;
    const wOv = getWordOverride(hit.lineId, hit.wordIdx);
    const items = [{
      lineId: hit.lineId,
      wordIdx: hit.wordIdx,
      origDx: Number(wOv.dx) || 0,
      origDy: Number(wOv.dy) || 0,
      origCx: hit.cx,
      origCy: hit.cy
    }];
    const siblings = [
      ...getLiveBoxes().filter(b => b.lineId === hit.lineId && b.wordIdx !== hit.wordIdx),
      ...getLiveDecoBoxes().filter(db => db.lineId === hit.lineId)
    ];
    dragOp = {
      mode: 'move',
      startPt: pt,
      items,
      primaryIdx: 0,
      siblings,
      moved: false,
      guides: []
    };
    capturePtr(ev.pointerId);
  }

  function onOverlayPointerMove(ev) {
    if (host && host.isCornerPinActive && host.isCornerPinActive()) return;
    const pt = clientToCanvasPt(ev.clientX, ev.clientY);
    const plan = host && host.getPlan ? host.getPlan() : null;
    if (!pt || !plan) return;

    if (!dragOp) {
      const anyHit = hitTestAny(pt);
      const nextWordH = (anyHit && anyHit.kind === 'word') ? keyOf(anyHit.box.lineId, anyHit.box.wordIdx) : null;
      const nextDecoH = (anyHit && anyHit.kind === 'deco') ? keyOf(anyHit.box.lineId, anyHit.box.decoIdx) : null;
      overlayEl.style.cursor = (ev.shiftKey || shiftKeyHeld) ? 'crosshair' : (anyHit ? 'grab' : 'default');
      if (nextWordH !== hoveredKey || nextDecoH !== hoveredDecoKey) {
        hoveredKey = nextWordH;
        hoveredDecoKey = nextDecoH;
        renderOverlay();
      }
      return;
    }

    ev.preventDefault();
    const distMoved = Math.hypot(pt.x - dragOp.startPt.x, pt.y - dragOp.startPt.y);
    if (distMoved > (dragOp.mode === 'marquee' ? 4 : 3)) dragOp.moved = true;
    if (!dragOp.moved) return;

    hideQuickBar();
    hideDecoQuickBar();

    if (dragOp.mode === 'marquee') {
      overlayEl.style.cursor = 'crosshair';
      dragOp.curPt = pt;
      const r = {
        x0: Math.min(dragOp.startPt.x, pt.x),
        y0: Math.min(dragOp.startPt.y, pt.y),
        x1: Math.max(dragOp.startPt.x, pt.x),
        y1: Math.max(dragOp.startPt.y, pt.y)
      };
      const hits = computeMarqueeHits(r);
      const wN = hits.wordKeys.length;
      const dN = hits.decoKeys.length;
      const summary = (wN + dN) > 0
        ? `框选：${wN > 0 ? `${wN} 词` : ''}${wN > 0 && dN > 0 ? ' + ' : ''}${dN > 0 ? `${dN} 元素` : ''}（松开一起移动/编辑）`
        : '拖动框选词与排版元素…';
      showHint(summary, Math.min(plan.width - 60, Math.max(60, pt.x)), Math.max(36, pt.y - 34));
      renderOverlay();
      return;
    }

    if (dragOp.mode === 'group_move') {
      overlayEl.style.cursor = 'grabbing';
      let deltaX = pt.x - dragOp.startPt.x;
      let deltaY = pt.y - dragOp.startPt.y;
      const guides = [];
      if (!ev.altKey) {
        const candX = dragOp.anchorCx + deltaX;
        const candY = dragOp.anchorCy + deltaY;
        const snapPx = Math.max(8, plan.width * 0.007);
        let bestX = null, bestDX = snapPx;
        for (const tx of [plan.width * 0.5, ...dragOp.siblings.map(s => s.cx)]) {
          const d = Math.abs(candX - tx);
          if (d < bestDX) { bestDX = d; bestX = tx; }
        }
        if (bestX != null) { deltaX = bestX - dragOp.anchorCx; guides.push({ axis: 'x', pos: bestX }); }
        let bestY = null, bestDY = snapPx;
        for (const ty of [plan.height * 0.5, ...dragOp.siblings.map(s => s.cy)]) {
          const d = Math.abs(candY - ty);
          if (d < bestDY) { bestDY = d; bestY = ty; }
        }
        if (bestY != null) { deltaY = bestY - dragOp.anchorCy; guides.push({ axis: 'y', pos: bestY }); }
      }
      dragOp.guides = guides;
      const ddx = deltaX / plan.width;
      const ddy = deltaY / plan.height;
      const words = dragOp.wordItems.map(it => ({
        lineId: it.lineId,
        wordIdx: it.wordIdx,
        patch: { dx: it.origDx + ddx, dy: it.origDy + ddy }
      }));
      const decos = dragOp.decoItems.map(it => ({
        lineId: it.lineId,
        decoIdx: it.decoIdx,
        patch: { dx: it.origDx + ddx, dy: it.origDy + ddy }
      }));
      if (host && host.batchSetMixedOverrides) {
        host.batchSetMixedOverrides({ words, decos }, null, { liveDrag: true });
      }
      const wN = words.length, dN = decos.length;
      const tag = `${wN > 0 ? `${wN}词` : ''}${wN > 0 && dN > 0 ? '+' : ''}${dN > 0 ? `${dN}元素` : ''}`;
      showHint(`联动移动 ${tag} · ΔX ${deltaX >= 0 ? '+' : ''}${Math.round(deltaX)} · ΔY ${deltaY >= 0 ? '+' : ''}${Math.round(deltaY)}`, dragOp.anchorCx + deltaX, Math.max(40, dragOp.anchorCy + deltaY - 58));
      renderOverlay();
      return;
    }

    if (dragOp.mode === 'group_scale') {
      const curDist = Math.max(10, Math.hypot(pt.x - dragOp.groupCx, pt.y - dragOp.groupCy));
      let mul = clamp(curDist / dragOp.startDist, 0.25, 4.0);
      if (!ev.altKey && Math.abs(mul - 1.0) < 0.03) mul = 1.0;
      mul = Math.round(mul * 100) / 100;
      const words = dragOp.wordItems.map(it => ({
        lineId: it.lineId,
        wordIdx: it.wordIdx,
        patch: {
          scale: Math.round(clamp(it.origScale * mul, 0.30, 3.20) * 100) / 100,
          dx: it.origDx + ((it.origCx - dragOp.groupCx) * (mul - 1)) / plan.width,
          dy: it.origDy + ((it.origCy - dragOp.groupCy) * (mul - 1)) / plan.height
        }
      }));
      const decos = dragOp.decoItems.map(it => ({
        lineId: it.lineId,
        decoIdx: it.decoIdx,
        patch: {
          scaleX: Math.round(clamp(it.origScaleX * mul, 0.15, 6.0) * 100) / 100,
          scaleY: Math.round(clamp(it.origScaleY * mul, 0.15, 6.0) * 100) / 100,
          dx: it.origDx + ((it.origCx - dragOp.groupCx) * (mul - 1)) / plan.width,
          dy: it.origDy + ((it.origCy - dragOp.groupCy) * (mul - 1)) / plan.height
        }
      }));
      if (host && host.batchSetMixedOverrides) {
        host.batchSetMixedOverrides({ words, decos }, null, { liveDrag: true });
      }
      showHint(`整体缩放 ${Math.round(mul * 100)}%（保持间距）`, dragOp.groupCx, Math.max(40, dragOp.groupCy - 65));
      renderOverlay();
      return;
    }

    if (dragOp.mode === 'group_rotate') {
      const curAngle = Math.atan2(pt.y - dragOp.groupCy, pt.x - dragOp.groupCx);
      let deltaDeg = ((curAngle - dragOp.startAngle) * 180) / Math.PI;
      while (deltaDeg > 180) deltaDeg -= 360;
      while (deltaDeg < -180) deltaDeg += 360;
      if (!ev.altKey) {
        for (const snapDeg of [-180, -90, -45, -30, -15, 0, 15, 30, 45, 90, 180]) {
          if (Math.abs(deltaDeg - snapDeg) < 3.5) { deltaDeg = snapDeg; break; }
        }
      }
      deltaDeg = Math.round(deltaDeg);
      const rad = (deltaDeg * Math.PI) / 180;
      const cosA = Math.cos(rad), sinA = Math.sin(rad);
      const wrapDeg = d => { let r = d; while (r > 180) r -= 360; while (r < -180) r += 360; return Math.round(r); };
      const words = dragOp.wordItems.map(it => {
        const rx = it.origCx - dragOp.groupCx, ry = it.origCy - dragOp.groupCy;
        const ncx = dragOp.groupCx + rx * cosA - ry * sinA;
        const ncy = dragOp.groupCy + rx * sinA + ry * cosA;
        return {
          lineId: it.lineId,
          wordIdx: it.wordIdx,
          patch: {
            dx: it.origDx + (ncx - it.origCx) / plan.width,
            dy: it.origDy + (ncy - it.origCy) / plan.height,
            rotateDeg: wrapDeg(it.origRot + deltaDeg)
          }
        };
      });
      const decos = dragOp.decoItems.map(it => {
        const rx = it.origCx - dragOp.groupCx, ry = it.origCy - dragOp.groupCy;
        const ncx = dragOp.groupCx + rx * cosA - ry * sinA;
        const ncy = dragOp.groupCy + rx * sinA + ry * cosA;
        return {
          lineId: it.lineId,
          decoIdx: it.decoIdx,
          patch: {
            dx: it.origDx + (ncx - it.origCx) / plan.width,
            dy: it.origDy + (ncy - it.origCy) / plan.height,
            rotateDeg: wrapDeg(it.origRot + deltaDeg)
          }
        };
      });
      if (host && host.batchSetMixedOverrides) {
        host.batchSetMixedOverrides({ words, decos }, null, { liveDrag: true });
      }
      showHint(`整体旋转 ${deltaDeg >= 0 ? '+' : ''}${deltaDeg}°`, dragOp.groupCx, Math.max(40, dragOp.groupCy - 65));
      renderOverlay();
      return;
    }

    if (dragOp.mode === 'move') {
      overlayEl.style.cursor = 'grabbing';
      let deltaX = pt.x - dragOp.startPt.x;
      let deltaY = pt.y - dragOp.startPt.y;
      const guides = [];

      // Magnetic snapping to canvas center & sibling word centers (hold Alt to bypass)
      if (!ev.altKey && dragOp.items.length) {
        const prim = dragOp.items[dragOp.primaryIdx] || dragOp.items[0];
        const candX = prim.origCx + deltaX;
        const candY = prim.origCy + deltaY;
        const snapPx = Math.max(8, plan.width * 0.007);

        let bestSnapX = null, bestDistX = snapPx;
        const xTargets = [plan.width * 0.5, ...dragOp.siblings.map(s => s.cx)];
        for (const tx of xTargets) {
          const d = Math.abs(candX - tx);
          if (d < bestDistX) { bestDistX = d; bestSnapX = tx; }
        }
        if (bestSnapX != null) {
          deltaX = bestSnapX - prim.origCx;
          guides.push({ axis: 'x', pos: bestSnapX });
        }

        let bestSnapY = null, bestDistY = snapPx;
        const yTargets = [plan.height * 0.5, ...dragOp.siblings.map(s => s.cy)];
        for (const ty of yTargets) {
          const d = Math.abs(candY - ty);
          if (d < bestDistY) { bestDistY = d; bestSnapY = ty; }
        }
        if (bestSnapY != null) {
          deltaY = bestSnapY - prim.origCy;
          guides.push({ axis: 'y', pos: bestSnapY });
        }
      }

      dragOp.guides = guides;
      const ddx = deltaX / plan.width;
      const ddy = deltaY / plan.height;
      const updates = dragOp.items.map(it => ({
        lineId: it.lineId,
        wordIdx: it.wordIdx,
        patch: { dx: it.origDx + ddx, dy: it.origDy + ddy }
      }));
      if (host && host.batchSetWordOverrides) {
        host.batchSetWordOverrides(updates, null, { liveDrag: true });
      }
      const prim = dragOp.items[dragOp.primaryIdx] || dragOp.items[0];
      showHint(`X ${Math.round(prim.origCx + deltaX)} · Y ${Math.round(prim.origCy + deltaY)}（时间轴不变）`, prim.origCx + deltaX, Math.max(40, prim.origCy + deltaY - 58));
      renderOverlay();
    } else if (dragOp.mode === 'scale') {
      const curDist = Math.max(10, Math.hypot(pt.x - dragOp.cx, pt.y - dragOp.cy));
      let nextScale = clamp(dragOp.origScale * (curDist / dragOp.startDist), 0.30, 3.20);
      if (!ev.altKey && Math.abs(nextScale - 1.0) < 0.04) nextScale = 1.0;
      nextScale = Math.round(nextScale * 100) / 100;
      setWordOverride(dragOp.target.lineId, dragOp.target.wordIdx, { scale: nextScale }, { liveDrag: true });
      showHint(`缩放 ${Math.round(nextScale * 100)}%`, dragOp.cx, Math.max(40, dragOp.cy - 65));
      renderOverlay();
    } else if (dragOp.mode === 'rotate') {
      const curAngle = Math.atan2(pt.y - dragOp.cy, pt.x - dragOp.cx);
      let deg = dragOp.origRot + ((curAngle - dragOp.startAngle) * 180) / Math.PI;
      while (deg > 180) deg -= 360;
      while (deg < -180) deg += 360;
      if (!ev.altKey) {
        for (const snapDeg of [-180, -90, -45, -30, -15, 0, 15, 30, 45, 90, 180]) {
          if (Math.abs(deg - snapDeg) < 4) { deg = snapDeg; break; }
        }
      }
      deg = Math.round(deg);
      setWordOverride(dragOp.target.lineId, dragOp.target.wordIdx, { rotateDeg: deg }, { liveDrag: true });
      showHint(`旋转 ${deg}°`, dragOp.cx, Math.max(40, dragOp.cy - 65));
      renderOverlay();
    } else if (dragOp.mode === 'pin3d') {
      // Map dragged canvas pixel back into word's exact local normalized coordinates via inverse affine tm!
      const m = dragOp.tm;
      const det = m.a * m.d - m.b * m.c;
      const dx = pt.x - m.e;
      const dy = pt.y - m.f;
      let lx = dx, ly = dy;
      if (Math.abs(det) > 1e-5) {
        lx = (m.d * dx - m.c * dy) / det;
        ly = (-m.b * dx + m.a * dy) / det;
      }
      const nx = clamp((lx + dragOp.hw) / (dragOp.hw * 2), -1.1, 2.1);
      const ny = clamp((ly + dragOp.hh) / (dragOp.hh * 2), -1.1, 2.1);
      dragOp.quad[dragOp.cornerIdx] = { x: Math.round(nx * 1000) / 1000, y: Math.round(ny * 1000) / 1000 };
      const nextPersp = {
        pitch: 0,
        yaw: 0,
        depth: dragOp.depth,
        quad: dragOp.quad.map(q => ({ x: q.x, y: q.y }))
      };
      setWordOverride(dragOp.target.lineId, dragOp.target.wordIdx, { perspective: nextPersp }, { liveDrag: true });
      const labels = ['TL', 'TR', 'BR', 'BL'];
      showHint(`🧊 ${labels[dragOp.cornerIdx]} (${Math.round(nx * 100)}%, ${Math.round(ny * 100)}%)`, pt.x, Math.max(40, pt.y - 38));
      renderOverlay();
    } else if (dragOp.mode === 'deco_move') {
      overlayEl.style.cursor = 'grabbing';
      let deltaX = pt.x - dragOp.startPt.x;
      let deltaY = pt.y - dragOp.startPt.y;
      const guides = [];
      if (!ev.altKey) {
        const candX = dragOp.origCx + deltaX;
        const candY = dragOp.origCy + deltaY;
        const snapPx = Math.max(8, plan.width * 0.007);
        let bestX = null, bestDX = snapPx;
        for (const tx of [plan.width * 0.5, ...dragOp.siblings.map(s => s.cx)]) {
          const d = Math.abs(candX - tx);
          if (d < bestDX) { bestDX = d; bestX = tx; }
        }
        if (bestX != null) { deltaX = bestX - dragOp.origCx; guides.push({ axis: 'x', pos: bestX }); }
        let bestY = null, bestDY = snapPx;
        for (const ty of [plan.height * 0.5, ...dragOp.siblings.map(s => s.cy)]) {
          const d = Math.abs(candY - ty);
          if (d < bestDY) { bestDY = d; bestY = ty; }
        }
        if (bestY != null) { deltaY = bestY - dragOp.origCy; guides.push({ axis: 'y', pos: bestY }); }
      }
      dragOp.guides = guides;
      setDecoOverride(dragOp.target.lineId, dragOp.target.decoIdx, {
        dx: dragOp.origDx + deltaX / plan.width,
        dy: dragOp.origDy + deltaY / plan.height
      }, { liveDrag: true });
      showHint(`${dragOp.box.decoLabel} · X ${Math.round(dragOp.origCx + deltaX)} · Y ${Math.round(dragOp.origCy + deltaY)}`, dragOp.origCx + deltaX, Math.max(40, dragOp.origCy + deltaY - 52));
      renderOverlay();
    } else if (dragOp.mode === 'deco_scale') {
      const curDist = Math.max(8, Math.hypot(pt.x - dragOp.cx, pt.y - dragOp.cy));
      const mul = curDist / dragOp.startDist;
      let nextSX = clamp(dragOp.origScaleX * mul, 0.15, 6.0);
      let nextSY = clamp(dragOp.origScaleY * mul, 0.15, 6.0);
      if (!ev.altKey && Math.abs(nextSX - 1.0) < 0.04 && Math.abs(nextSY - 1.0) < 0.04) { nextSX = 1; nextSY = 1; }
      nextSX = Math.round(nextSX * 100) / 100;
      nextSY = Math.round(nextSY * 100) / 100;
      setDecoOverride(dragOp.target.lineId, dragOp.target.decoIdx, { scaleX: nextSX, scaleY: nextSY }, { liveDrag: true });
      showHint(`缩放 ${Math.round(((nextSX + nextSY) * 0.5) * 100)}%`, dragOp.cx, Math.max(40, dragOp.cy - 60));
      renderOverlay();
    } else if (dragOp.mode === 'deco_edge_x' || dragOp.mode === 'deco_edge_y') {
      const rad = -((dragOp.origRot || 0) * Math.PI) / 180;
      const cosR = Math.cos(rad), sinR = Math.sin(rad);
      const localStart = {
        x: (dragOp.startPt.x - dragOp.cx) * cosR - (dragOp.startPt.y - dragOp.cy) * sinR,
        y: (dragOp.startPt.x - dragOp.cx) * sinR + (dragOp.startPt.y - dragOp.cy) * cosR
      };
      const localCur = {
        x: (pt.x - dragOp.cx) * cosR - (pt.y - dragOp.cy) * sinR,
        y: (pt.x - dragOp.cx) * sinR + (pt.y - dragOp.cy) * cosR
      };
      const isLine = dragOp.box.type === 'line';
      const isVertLine = isLine && dragOp.box.axis === 'y';
      const isHorizLine = isLine && dragOp.box.axis !== 'y';
      if (dragOp.mode === 'deco_edge_x') {
        if (isVertLine) {
          const deltaPx = (Math.abs(localCur.x) - Math.abs(localStart.x)) * 0.6;
          const nextTh = Math.round(clamp(dragOp.origThick + deltaPx, 1, 48) * 2) / 2;
          setDecoOverride(dragOp.target.lineId, dragOp.target.decoIdx, { thickness: nextTh }, { liveDrag: true });
          showHint(`竖线粗细 ${nextTh}px`, dragOp.cx, Math.max(40, dragOp.cy - 56));
        } else {
          const ratio = Math.max(6, Math.abs(localCur.x)) / Math.max(8, Math.abs(localStart.x));
          const nextSX = Math.round(clamp(dragOp.origScaleX * ratio, 0.15, 6.0) * 100) / 100;
          setDecoOverride(dragOp.target.lineId, dragOp.target.decoIdx, { scaleX: nextSX }, { liveDrag: true });
          showHint(`宽度 ${Math.round(nextSX * 100)}%`, dragOp.cx, Math.max(40, dragOp.cy - 56));
        }
      } else {
        if (isHorizLine) {
          const deltaPx = (Math.abs(localCur.y) - Math.abs(localStart.y)) * 0.6;
          const nextTh = Math.round(clamp(dragOp.origThick + deltaPx, 1, 48) * 2) / 2;
          setDecoOverride(dragOp.target.lineId, dragOp.target.decoIdx, { thickness: nextTh }, { liveDrag: true });
          showHint(`横线粗细 ${nextTh}px`, dragOp.cx, Math.max(40, dragOp.cy - 56));
        } else {
          const ratio = Math.max(6, Math.abs(localCur.y)) / Math.max(8, Math.abs(localStart.y));
          const nextSY = Math.round(clamp(dragOp.origScaleY * ratio, 0.15, 6.0) * 100) / 100;
          setDecoOverride(dragOp.target.lineId, dragOp.target.decoIdx, { scaleY: nextSY }, { liveDrag: true });
          showHint(`长度 ${Math.round(nextSY * 100)}%`, dragOp.cx, Math.max(40, dragOp.cy - 56));
        }
      }
      renderOverlay();
    } else if (dragOp.mode === 'deco_rotate') {
      const curAngle = Math.atan2(pt.y - dragOp.cy, pt.x - dragOp.cx);
      let deg = dragOp.origRot + ((curAngle - dragOp.startAngle) * 180) / Math.PI;
      while (deg > 180) deg -= 360;
      while (deg < -180) deg += 360;
      if (!ev.altKey) {
        for (const snapDeg of [-180, -90, -45, -30, -15, 0, 15, 30, 45, 90, 180]) {
          if (Math.abs(deg - snapDeg) < 4) { deg = snapDeg; break; }
        }
      }
      deg = Math.round(deg);
      setDecoOverride(dragOp.target.lineId, dragOp.target.decoIdx, { rotateDeg: deg }, { liveDrag: true });
      showHint(`旋转 ${deg}°`, dragOp.cx, Math.max(40, dragOp.cy - 60));
      renderOverlay();
    }
  }

  function onOverlayPointerUp(ev) {
    if (!dragOp) return;
    const finished = dragOp;
    dragOp = null;
    try { overlayEl.releasePointerCapture(ev.pointerId); } catch {}
    overlayEl.style.cursor = (ev.shiftKey || shiftKeyHeld) ? 'crosshair' : 'default';
    showHint('');

    if (finished.mode === 'marquee') {
      if (finished.moved && finished.curPt) {
        const r = {
          x0: Math.min(finished.startPt.x, finished.curPt.x),
          y0: Math.min(finished.startPt.y, finished.curPt.y),
          x1: Math.max(finished.startPt.x, finished.curPt.x),
          y1: Math.max(finished.startPt.y, finished.curPt.y)
        };
        const hits = computeMarqueeHits(r);
        if (hits.wordKeys.length || hits.decoKeys.length) {
          setMixedSelection(hits.wordKeys, hits.decoKeys, { showQuick: true });
          if (hits.wordKeys.length && hits.decoKeys.length && host && host.toast) {
            host.toast(`🧩 已框选 ${hits.wordKeys.length} 词 + ${hits.decoKeys.length} 元素，可直接拖拽挪动、拖角缩放/旋转或右键一起编辑`);
          }
        } else {
          clearSelection(true);
        }
      } else if (finished.shiftHit) {
        // Pure Shift+Click (<= 4px drag): toggle-add/remove clicked word or layout element into unified selection!
        if (finished.shiftHit.kind === 'deco') {
          selectDeco(finished.shiftHit.box.lineId, finished.shiftHit.box.decoIdx, { additive: true, showQuick: true });
        } else {
          selectWord(finished.shiftHit.box.lineId, finished.shiftHit.box.wordIdx, { additive: true, showQuick: true });
        }
      } else {
        clearSelection(true);
      }
      return;
    }

    if (finished.moved && host && host.commitWordEdit) {
      const lbl = finished.mode === 'group_move' ? '画布联动移动词与排版元素'
        : finished.mode === 'group_scale' ? '画布整体缩放词与排版元素'
        : finished.mode === 'group_rotate' ? '画布整体旋转词与排版元素'
        : finished.mode === 'move' ? '画布拖拽调整单词位置'
        : finished.mode === 'scale' ? '画布缩放单词'
        : finished.mode === 'pin3d' ? '画布 3D 拖拽单词四角'
        : finished.mode === 'rotate' ? '画布旋转单词'
        : finished.mode === 'deco_move' ? '画布拖拽排版元素'
        : finished.mode === 'deco_rotate' ? '画布旋转排版元素'
        : '画布调整排版元素尺寸';
      host.commitWordEdit(lbl);
    }
    renderOverlay();
    syncActiveQuickBars();
    if (activePopoverKey) syncPopover3DControls();
    if (activeDecoPopoverKey && decoPopoverEl && decoPopoverEl.style.display !== 'none') {
      const p = parseDecoKey(activeDecoPopoverKey);
      openDecoPopover(p.lineId, p.decoIdx);
    }
  }

  function onOverlayDblClick(ev) {
    if (host && host.isCornerPinActive && host.isCornerPinActive()) return;
    const pt = clientToCanvasPt(ev.clientX, ev.clientY);
    if (!pt) return;
    const anyHit = hitTestAny(pt);
    if (!anyHit) return;
    ev.preventDefault();
    if (anyHit.kind === 'deco') {
      selectDeco(anyHit.box.lineId, anyHit.box.decoIdx, { showQuick: true });
      openDecoPopover(anyHit.box.lineId, anyHit.box.decoIdx, { x: ev.clientX, y: ev.clientY }, { focusText: anyHit.box.type === 'label' || anyHit.box.type === 'ticker' });
      return;
    }
    selectWord(anyHit.box.lineId, anyHit.box.wordIdx, { additive: false, showQuick: true });
    openWordPopover(anyHit.box.lineId, anyHit.box.wordIdx, { x: ev.clientX, y: ev.clientY });
  }

  // ---- Wire Quick Bar & Popover Controls ----
  function bindQuickBarAndPopover() {
    if (quickBarEl) {
      // Populate Quick Bar FX & BgPill dropdowns dynamically from single source of truth
      const fxSel = quickBarEl.querySelector('#wqFx');
      if (fxSel && global.KLLayout && global.KLLayout.WORD_FX_OPTIONS) {
        fxSel.innerHTML = global.KLLayout.WORD_FX_OPTIONS.map(o => `<option value="${o.value}">${o.label}</option>`).join('');
      }
      const pillSel = quickBarEl.querySelector('#wqBgPill');
      if (pillSel) {
        pillSel.innerHTML = BG_PILL_OPTIONS.map(o => `<option value="${o.value}">${o.label}</option>`).join('');
      }

      const applySel = (patch, label, liveDrag = false, decoPatch = null) => {
        const targets = getSelectedTargets();
        const dTargets = decoPatch ? getSelectedDecoTargets() : [];
        if (!targets.length && !dTargets.length) return;
        if (dTargets.length && host && host.batchSetMixedOverrides) {
          host.batchSetMixedOverrides({
            words: targets.map(t => ({ lineId: t.lineId, wordIdx: t.wordIdx, patch })),
            decos: dTargets.map(t => ({ lineId: t.lineId, decoIdx: t.decoIdx, patch: decoPatch }))
          }, liveDrag ? null : label, { liveDrag });
        } else if (targets.length) {
          host.batchSetWordOverrides(targets.map(t => ({ lineId: t.lineId, wordIdx: t.wordIdx, patch })), label, { liveDrag });
        }
        updateQuickBar();
      };

      const colEl = quickBarEl.querySelector('#wqColor');
      if (colEl) {
        colEl.addEventListener('input', () => applySel({ color: colEl.value }, null, true, { color: colEl.value }));
        colEl.addEventListener('change', () => { host.commitWordEdit(isMixedSelection() ? '更改词与元素颜色' : '更改单词颜色'); updateQuickBar(); });
      }
      const accBtn = quickBarEl.querySelector('#wqAccent');
      if (accBtn) accBtn.addEventListener('click', () => {
        const next = !accBtn.classList.contains('active');
        const cfg = host && host.getConfig ? host.getConfig() : {};
        applySel(
          { isAccent: next, color: null },
          isMixedSelection() ? '切换词与元素强调色' : '切换单词强调色',
          false,
          { color: next ? (cfg.accentColor || '#ff4d6d') : (cfg.textColor || '#f4f1ea') }
        );
      });
      const outBtn = quickBarEl.querySelector('#wqOutline');
      if (outBtn) outBtn.addEventListener('click', () => {
        const next = !outBtn.classList.contains('active');
        applySel({ isOutline: next }, '切换单词空心描边');
      });
      if (pillSel) pillSel.addEventListener('change', () => applySel({ bgPill: pillSel.value }, '设置单词底色块'));
      if (fxSel) fxSel.addEventListener('change', () => applySel({ fx: fxSel.value }, '设置单词特效'));

      const btn3D = quickBarEl.querySelector('#wqWord3D');
      if (btn3D) btn3D.addEventListener('click', () => {
        const targets = getSelectedTargets();
        if (!targets.length) return;
        const p = targets[targets.length - 1];
        const k = keyOf(p.lineId, p.wordIdx);
        const wantOn = word3DModeKey !== k;
        setWord3DMode(p.lineId, p.wordIdx, wantOn);
        if (wantOn && host && host.toast) host.toast('🧊 已开启单字 3D 四角拖拽，直接拖 TL/TR/BR/BL 变形（按 Esc 退出）');
      });

      const detBtn = quickBarEl.querySelector('#wqDetail');
      if (detBtn) detBtn.addEventListener('click', () => {
        const targets = getSelectedTargets();
        if (!targets.length) return;
        const p = targets[targets.length - 1];
        openWordPopover(p.lineId, p.wordIdx);
      });
      const copyBtn = quickBarEl.querySelector('#wqCopyTpl');
      if (copyBtn) copyBtn.addEventListener('click', () => {
        const targets = getSelectedTargets();
        if (!targets.length) return;
        const p = targets[targets.length - 1];
        copiedWordTpl = extractWordTemplate(p.lineId, p.wordIdx);
        updateQuickBar();
        host.toast(`📋 已复制词「${copiedWordTpl.sourceWord}」的样式模板`);
      });
      const pasteBtn = quickBarEl.querySelector('#wqPasteTpl');
      if (pasteBtn) pasteBtn.addEventListener('click', () => {
        if (!copiedWordTpl) return;
        const targets = getSelectedTargets();
        if (!targets.length) return;
        const cnt = applyWordTemplateToTargets(targets, copiedWordTpl.style, '粘贴词样式模板');
        updateQuickBar();
        host.toast(`📥 已粘贴词模板到 ${cnt} 个词（时间轴与位置不变）`);
      });
      const rstBtn = quickBarEl.querySelector('#wqResetWord');
      if (rstBtn) rstBtn.addEventListener('click', () => {
        const targets = getSelectedTargets();
        const dTargets = getSelectedDecoTargets();
        if (!targets.length && !dTargets.length) return;
        if (dTargets.length && host && host.resetMixedOverrides) {
          host.resetMixedOverrides({ words: targets, decos: dTargets });
        } else {
          host.resetWordOverrides(targets);
        }
        updateQuickBar();
        hidePopover();
      });
    }

    if (popoverEl) {
      const fxSel = popoverEl.querySelector('#wpFx');
      if (fxSel && global.KLLayout && global.KLLayout.WORD_FX_OPTIONS) {
        fxSel.innerHTML = global.KLLayout.WORD_FX_OPTIONS.map(o => `<option value="${o.value}">${o.label}</option>`).join('');
      }
      const entrySel = popoverEl.querySelector('#wpEntry');
      if (entrySel && global.KLLayout && global.KLLayout.WORD_ENTRY_OPTIONS) {
        entrySel.innerHTML = global.KLLayout.WORD_ENTRY_OPTIONS.map(o => `<option value="${o.value}">${o.label}</option>`).join('');
      }
      const pillSel = popoverEl.querySelector('#wpBgPill');
      if (pillSel) {
        pillSel.innerHTML = BG_PILL_OPTIONS.map(o => `<option value="${o.value}">${o.label}</option>`).join('');
      }

      const buildDecoMirrorPatch = (wordPatch) => {
        const dp = {};
        if ('color' in wordPatch) dp.color = wordPatch.color;
        if ('opacity' in wordPatch) dp.opacity = wordPatch.opacity;
        if ('glowStrength' in wordPatch) dp.glowStrength = wordPatch.glowStrength;
        if ('rotateDeg' in wordPatch) dp.rotateDeg = wordPatch.rotateDeg;
        if ('scale' in wordPatch) { dp.scaleX = wordPatch.scale; dp.scaleY = wordPatch.scale; }
        if ('zOrder' in wordPatch) dp.zOrder = (Number(wordPatch.zOrder) || 0) > 0 ? 1 : 0;
        if ('fontFamily' in wordPatch) dp.fontFamily = wordPatch.fontFamily;
        return Object.keys(dp).length ? dp : null;
      };

      const applyPop = (patch, label, liveDrag = false) => {
        const targets = getSelectedTargets();
        if (!targets.length && activePopoverKey) targets.push(parseKey(activePopoverKey));
        const dTargets = getSelectedDecoTargets();
        if (!targets.length && !dTargets.length) return;
        const decoPatch = dTargets.length ? buildDecoMirrorPatch(patch) : null;
        if (dTargets.length && decoPatch && host && host.batchSetMixedOverrides) {
          const decoEntries = [];
          for (const dt of dTargets) {
            const p = { ...decoPatch };
            if ('fontFamily' in p) {
              const db = findDecoBox(dt.lineId, dt.decoIdx);
              if (!db || (db.type !== 'label' && db.type !== 'ticker')) delete p.fontFamily;
            }
            if (Object.keys(p).length) decoEntries.push({ lineId: dt.lineId, decoIdx: dt.decoIdx, patch: p });
          }
          host.batchSetMixedOverrides({
            words: targets.map(t => ({ lineId: t.lineId, wordIdx: t.wordIdx, patch })),
            decos: decoEntries
          }, liveDrag ? null : label, { liveDrag });
        } else if (targets.length) {
          host.batchSetWordOverrides(targets.map(t => ({ lineId: t.lineId, wordIdx: t.wordIdx, patch })), label, { liveDrag });
        }
        updateQuickBar();
      };

      const bindSel = (id, key, label, transform) => {
        const el = popoverEl.querySelector('#' + id);
        if (!el) return;
        el.addEventListener('change', () => applyPop({ [key]: transform ? transform(el.value) : el.value }, label));
      };
      const bindRange = (id, valId, key, label, toVal, fmt) => {
        const el = popoverEl.querySelector('#' + id);
        const vEl = popoverEl.querySelector('#' + valId);
        if (!el) return;
        el.addEventListener('input', () => {
          const v = toVal(Number(el.value));
          if (vEl) vEl.textContent = fmt(Number(el.value));
          applyPop({ [key]: v }, null, true);
        });
        el.addEventListener('change', () => host.commitWordEdit(label));
      };
      const bindCol = (id, key, label) => {
        const el = popoverEl.querySelector('#' + id);
        if (!el) return;
        el.addEventListener('input', () => applyPop({ [key]: el.value }, null, true));
        el.addEventListener('change', () => host.commitWordEdit(label));
      };

      bindSel('wpFont', 'fontFamily', '更换单词字体');
      bindSel('wpWeight', 'fontWeight', '调整单词字重');
      bindCol('wpColor', 'color', '更改单词颜色');
      bindSel('wpFx', 'fx', '切换单词动效');
      bindSel('wpEntry', 'entryStyle', '切换单词入场方式');
      bindSel('wpBgPill', 'bgPill', '切换单词底色块');
      bindCol('wpBgPillColor', 'bgPillColor', '更改底色块颜色');
      bindRange('wpScale', 'wpScaleVal', 'scale', '缩放单词', v => v / 100, v => `${v}%`);
      bindRange('wpRotate', 'wpRotateVal', 'rotateDeg', '旋转单词', v => v, v => `${v}°`);
      bindRange('wpSkew', 'wpSkewVal', 'skewX', '倾斜单词', v => v, v => `${v}°`);
      bindRange('wpLs', 'wpLsVal', 'letterSpacing', '调整单词字间距', v => v / 100, v => `${v > 0 ? '+' : ''}${v}%`);
      bindRange('wpOpacity', 'wpOpacityVal', 'opacity', '调整单词透明度', v => v / 100, v => `${v}%`);
      bindRange('wpGlow', 'wpGlowVal', 'glowStrength', '调整单词发光', v => v / 100, v => `${v}%`);
      bindCol('wpGlowColor', 'glowColor', '更改单词发光色');
      bindRange('wpStroke', 'wpStrokeVal', 'strokeWidth', '调整单词描边', v => v, v => `${v}px`);
      bindCol('wpStrokeColor', 'strokeColor', '更改单词描边色');
      bindRange('wpShadow', 'wpShadowVal', 'shadowStrength', '调整单词阴影', v => v / 100, v => `${v}%`);
      bindRange('wpBlur', 'wpBlurVal', 'blurPx', '调整单词模糊', v => v, v => `${v}px`);
      bindSel('wpZOrder', 'zOrder', '调整单词层级', v => Number(v) || 0);

      // Per-Word Timeline Unlock Toggle & Timing Sliders
      const getPopTarget = () => {
        const targets = getSelectedTargets();
        if (targets.length) return targets[targets.length - 1];
        return activePopoverKey ? parseKey(activePopoverKey) : null;
      };
      const lockBtn = popoverEl.querySelector('#btnToggleWordTimeLock');
      if (lockBtn) lockBtn.addEventListener('click', () => {
        const t = getPopTarget();
        if (!t) return;
        const cur = !!getWordOverride(t.lineId, t.wordIdx).timeUnlocked;
        const next = !cur;
        setWordOverride(t.lineId, t.wordIdx, { timeUnlocked: next ? true : null }, { label: next ? '解锁单词时间轴' : '锁定单词时间轴' });
        syncPopoverTimingAnd3D(t.lineId, t.wordIdx);
        host.toast(next ? '🔓 已解锁此词时间轴，可单独微调入场时间与快慢' : '🔒 已重新锁定此词时间轴（已调偏移已安全保留）');
      });
      const tOffEl = popoverEl.querySelector('#wpTOffset');
      if (tOffEl) {
        tOffEl.addEventListener('input', () => {
          const t = getPopTarget();
          if (!t) return;
          const v = Number(tOffEl.value) || 0;
          const lbl = popoverEl.querySelector('#wpTOffsetVal');
          if (lbl) lbl.textContent = `${v >= 0 ? '+' : ''}${v.toFixed(2)}s`;
          setWordOverride(t.lineId, t.wordIdx, { timeUnlocked: true, tOffset: Math.abs(v) < 0.005 ? null : v }, { liveDrag: true });
          syncPopoverTimingAnd3D(t.lineId, t.wordIdx);
        });
        tOffEl.addEventListener('change', () => host.commitWordEdit('微调单词入场时间'));
      }
      const durEl = popoverEl.querySelector('#wpEntryDurMul');
      if (durEl) {
        durEl.addEventListener('input', () => {
          const t = getPopTarget();
          if (!t) return;
          const pct = Number(durEl.value) || 100;
          const lbl = popoverEl.querySelector('#wpEntryDurVal');
          if (lbl) lbl.textContent = `${pct}%`;
          setWordOverride(t.lineId, t.wordIdx, { timeUnlocked: true, entryDurMul: pct === 100 ? null : pct / 100 }, { liveDrag: true });
        });
        durEl.addEventListener('change', () => host.commitWordEdit('微调单词入场时长'));
      }
      const snapTimeBtn = popoverEl.querySelector('#btnWpSnapTimeNow');
      if (snapTimeBtn) snapTimeBtn.addEventListener('click', () => {
        const t = getPopTarget();
        if (!t) return;
        const box = findBox(t.lineId, t.wordIdx);
        if (!box) return;
        const nowT = host && host.getCurrentTime ? host.getCurrentTime() : box.t;
        const baseT = box.origT != null ? box.origT : box.t;
        const off = clamp(Math.round((nowT - baseT) * 50) / 50, -1.5, 1.5);
        setWordOverride(t.lineId, t.wordIdx, { timeUnlocked: true, tOffset: Math.abs(off) < 0.005 ? null : off }, { label: '单词入场对齐当前播放头' });
        syncPopoverTimingAnd3D(t.lineId, t.wordIdx);
        host.toast(`⏱ 已将此词入场偏移设为 ${off >= 0 ? '+' : ''}${off.toFixed(2)}s`);
      });
      const resetTimeBtn = popoverEl.querySelector('#btnWpResetTime');
      if (resetTimeBtn) resetTimeBtn.addEventListener('click', () => {
        const t = getPopTarget();
        if (!t) return;
        setWordOverride(t.lineId, t.wordIdx, { tOffset: null, entryDurMul: null }, { label: '还原单词原始时间轴' });
        syncPopoverTimingAnd3D(t.lineId, t.wordIdx);
        host.toast('↺ 已还原此词原始 LRC 时间轴');
      });

      // Per-Word 3D Perspective Presets, Sliders & Canvas 4-Corner Drag Toggle
      popoverEl.querySelectorAll('.wp-3d-preset').forEach(btn => {
        btn.addEventListener('click', () => {
          const t = getPopTarget();
          if (!t) return;
          const pk = btn.dataset.wpersp;
          const p = WORD_3D_PRESETS[pk];
          if (!p) return;
          if (pk === 'flat') {
            setWordOverride(t.lineId, t.wordIdx, { perspective: null }, { label: '重置单词 3D 透视' });
          } else {
            setWordOverride(t.lineId, t.wordIdx, { perspective: { pitch: p.pitch, yaw: p.yaw, depth: p.depth, quad: null } }, { label: `单字 3D：${p.label}` });
          }
          syncPopover3DControls(t.lineId, t.wordIdx);
          updateQuickBar();
        });
      });
      const updateWord3DSlider = (field, val, liveDrag) => {
        const t = getPopTarget();
        if (!t) return;
        const cur = (getWordOverride(t.lineId, t.wordIdx).perspective) || { pitch: 0, yaw: 0, depth: 58, quad: null };
        const next = { pitch: Number(cur.pitch) || 0, yaw: Number(cur.yaw) || 0, depth: Number(cur.depth ?? 58), quad: null };
        next[field] = val;
        const isFlat = Math.abs(next.pitch) < 0.5 && Math.abs(next.yaw) < 0.5;
        setWordOverride(t.lineId, t.wordIdx, { perspective: isFlat ? null : next }, { liveDrag, label: liveDrag ? null : '调整单词 3D 透视' });
        syncPopover3DControls(t.lineId, t.wordIdx);
        updateQuickBar();
      };
      for (const [id, field] of [['wp3DYaw', 'yaw'], ['wp3DPitch', 'pitch'], ['wp3DDepth', 'depth']]) {
        const el = popoverEl.querySelector('#' + id);
        if (!el) continue;
        el.addEventListener('input', () => updateWord3DSlider(field, Number(el.value), true));
        el.addEventListener('change', () => host.commitWordEdit('调整单词 3D 透视'));
      }
      const btnToggle3D = popoverEl.querySelector('#btnWpToggle3DDrag');
      if (btnToggle3D) btnToggle3D.addEventListener('click', () => {
        const t = getPopTarget();
        if (!t) return;
        const active = word3DModeKey === keyOf(t.lineId, t.wordIdx);
        setWord3DMode(t.lineId, t.wordIdx, !active);
      });
      const btnReset3D = popoverEl.querySelector('#btnWpReset3D');
      if (btnReset3D) btnReset3D.addEventListener('click', () => {
        const t = getPopTarget();
        if (!t) return;
        setWordOverride(t.lineId, t.wordIdx, { perspective: null }, { label: '重置单词 3D 透视' });
        setWord3DMode(null, null, false);
        syncPopover3DControls(t.lineId, t.wordIdx);
        host.toast('↺ 已重置此词 3D 透视');
      });

      const closeBtn = popoverEl.querySelector('#btnCloseWordPopover');
      if (closeBtn) closeBtn.addEventListener('click', hidePopover);
      const saveTplBtn = popoverEl.querySelector('#btnPopSaveWordTpl');
      if (saveTplBtn) saveTplBtn.addEventListener('click', () => {
        const targets = getSelectedTargets();
        if (!targets.length) return;
        const p = targets[targets.length - 1];
        const tpl = extractWordTemplate(p.lineId, p.wordIdx);
        const name = window.prompt('输入新词模板名称：', `词模板 · ${tpl.sourceWord}`);
        if (!name || !name.trim()) return;
        customTemplates.push({ id: 'tpl_' + Date.now(), name: '⭐ ' + name.trim(), builtin: false, style: tpl.style });
        saveCustomTemplates();
        host.toast(`💾 已保存词模板「${name.trim()}」`);
      });
      const decoTextInp = popoverEl.querySelector('#wpDecoText');
      if (decoTextInp) {
        decoTextInp.addEventListener('input', () => applyPop({ customText: decoTextInp.value }, null, true));
        decoTextInp.addEventListener('change', () => host.commitWordEdit('修改装饰文字'));
      }
      const hideBtn = popoverEl.querySelector('#btnPopHideWord');
      if (hideBtn) hideBtn.addEventListener('click', () => {
        if (selectedDecoKeys.length) {
          hideSelectedMixedItems('隐藏所选词与排版元素');
        } else {
          applyPop({ hidden: true }, '隐藏元素');
          clearSelection(true);
        }
      });
      const rstBtn = popoverEl.querySelector('#btnPopResetWord');
      if (rstBtn) rstBtn.addEventListener('click', () => {
        const targets = getSelectedTargets();
        const dTargets = getSelectedDecoTargets();
        if (!targets.length && !dTargets.length) return;
        if (dTargets.length && host && host.resetMixedOverrides) {
          host.resetMixedOverrides({ words: targets, decos: dTargets });
        } else {
          host.resetWordOverrides(targets);
        }
        hidePopover();
        updateQuickBar();
      });
    }

    // ---- Wire Deco Quick Bar & Deco Detail Popover (Supports Single & Multi-Deco Selection) ----
    const getActiveDecoTargets = () => {
      const list = getSelectedDecoTargets();
      if (list.length) return list;
      if (activeDecoPopoverKey) return [parseDecoKey(activeDecoPopoverKey)];
      return [];
    };
    const getActiveDecoTarget = () => {
      const list = getActiveDecoTargets();
      return list.length ? list[list.length - 1] : null;
    };
    const applyDecoPatch = (patch, label, liveDrag = false) => {
      const list = getActiveDecoTargets();
      if (!list.length) return;
      if (list.length > 1 && host && host.batchSetMixedOverrides) {
        host.batchSetMixedOverrides({
          words: [],
          decos: list.map(t => ({ lineId: t.lineId, decoIdx: t.decoIdx, patch }))
        }, liveDrag ? null : label, { liveDrag });
      } else {
        const t = list[0];
        setDecoOverride(t.lineId, t.decoIdx, patch, { liveDrag, label: liveDrag ? null : label });
      }
      updateDecoQuickBar();
    };

    if (decoQuickBarEl) {
      const colEl = decoQuickBarEl.querySelector('#dqColor');
      if (colEl) {
        colEl.addEventListener('input', () => applyDecoPatch({ color: colEl.value }, null, true));
        colEl.addEventListener('change', () => host.commitWordEdit('更改排版元素颜色'));
      }
      const accBtn = decoQuickBarEl.querySelector('#dqAccent');
      if (accBtn) accBtn.addEventListener('click', () => {
        const cfg = host && host.getConfig ? host.getConfig() : {};
        applyDecoPatch({ color: cfg.accentColor || '#ff4d6d' }, '排版元素设为强调色');
      });
      const zBtn = decoQuickBarEl.querySelector('#dqZOrder');
      if (zBtn) zBtn.addEventListener('click', () => {
        const t = getActiveDecoTarget();
        if (!t) return;
        const cur = getDecoOverride(t.lineId, t.decoIdx);
        const isTop = (Number(cur.zOrder) || 0) > 0;
        applyDecoPatch({ zOrder: isTop ? 0 : 1 }, '切换排版元素层级');
      });
      const detBtn = decoQuickBarEl.querySelector('#dqDetail');
      if (detBtn) detBtn.addEventListener('click', () => {
        const t = getActiveDecoTarget();
        if (t) openDecoPopover(t.lineId, t.decoIdx);
      });
      const hideBtn = decoQuickBarEl.querySelector('#dqHide');
      if (hideBtn) hideBtn.addEventListener('click', () => {
        if (!getActiveDecoTargets().length) return;
        hideSelectedMixedItems('隐藏排版元素');
      });
      const rstBtn = decoQuickBarEl.querySelector('#dqReset');
      if (rstBtn) rstBtn.addEventListener('click', () => {
        const list = getActiveDecoTargets();
        if (!list.length) return;
        if (list.length > 1 && host && host.resetMixedOverrides) {
          host.resetMixedOverrides({ words: [], decos: list });
        } else if (host && host.resetDecoOverride) {
          host.resetDecoOverride(list[0].lineId, list[0].decoIdx);
        }
        updateDecoQuickBar();
        hideDecoPopover();
      });
    }

    if (decoPopoverEl) {
      const bindDecoRange = (id, valId, key, label, toVal, fmt) => {
        const el = decoPopoverEl.querySelector('#' + id);
        const vEl = decoPopoverEl.querySelector('#' + valId);
        if (!el) return;
        el.addEventListener('input', () => {
          const raw = Number(el.value);
          if (vEl) vEl.textContent = fmt(raw);
          applyDecoPatch({ [key]: toVal(raw) }, null, true);
        });
        el.addEventListener('change', () => host.commitWordEdit(label));
      };
      const dpText = decoPopoverEl.querySelector('#dpText');
      if (dpText) {
        dpText.addEventListener('input', () => applyDecoPatch({ text: dpText.value }, null, true));
        dpText.addEventListener('change', () => host.commitWordEdit('修改角标文本'));
      }
      const dpFont = decoPopoverEl.querySelector('#dpFont');
      if (dpFont) dpFont.addEventListener('change', () => applyDecoPatch({ fontFamily: dpFont.value }, '更换角标字体'));
      bindDecoRange('dpFs', 'dpFsVal', 'fs', '调整角标字号', v => v, v => `${v}px`);
      const dpCol = decoPopoverEl.querySelector('#dpColor');
      if (dpCol) {
        dpCol.addEventListener('input', () => applyDecoPatch({ color: dpCol.value }, null, true));
        dpCol.addEventListener('change', () => host.commitWordEdit('更改排版元素颜色'));
      }
      bindDecoRange('dpOpacity', 'dpOpacityVal', 'opacity', '调整排版元素透明度', v => v / 100, v => `${v}%`);
      bindDecoRange('dpScaleX', 'dpScaleXVal', 'scaleX', '调整排版元素宽度', v => v / 100, v => `${v}%`);
      bindDecoRange('dpScaleY', 'dpScaleYVal', 'scaleY', '调整排版元素长度', v => v / 100, v => `${v}%`);
      bindDecoRange('dpThickness', 'dpThicknessVal', 'thickness', '调整线条粗细', v => v > 0 ? v : null, v => v > 0 ? `${v}px` : '默认');
      bindDecoRange('dpRotate', 'dpRotateVal', 'rotateDeg', '旋转排版元素', v => v, v => `${v}°`);
      bindDecoRange('dpGlow', 'dpGlowVal', 'glowStrength', '调整排版元素发光', v => v / 100, v => `${v}%`);
      const dpZ = decoPopoverEl.querySelector('#dpZOrder');
      if (dpZ) dpZ.addEventListener('change', () => applyDecoPatch({ zOrder: Number(dpZ.value) || 0 }, '调整排版元素层级'));

      const closeBtn = decoPopoverEl.querySelector('#btnCloseDecoPopover');
      if (closeBtn) closeBtn.addEventListener('click', hideDecoPopover);
      const hideBtn = decoPopoverEl.querySelector('#btnDpHide');
      if (hideBtn) hideBtn.addEventListener('click', () => {
        if (!getActiveDecoTargets().length) return;
        hideSelectedMixedItems('隐藏排版元素');
      });
      const rstBtn = decoPopoverEl.querySelector('#btnDpReset');
      if (rstBtn) rstBtn.addEventListener('click', () => {
        const list = getActiveDecoTargets();
        if (!list.length) return;
        if (list.length > 1 && host && host.resetMixedOverrides) {
          host.resetMixedOverrides({ words: [], decos: list });
        } else if (host && host.resetDecoOverride) {
          host.resetDecoOverride(list[0].lineId, list[0].decoIdx);
        }
        hideDecoPopover();
        updateDecoQuickBar();
      });
    }
  }

  // ---- Global Right-Click & Keyboard Shortcuts ----
  function bindGlobalListeners() {
    document.addEventListener('contextmenu', ev => {
      // Allow normal browser text-editing menu strictly inside text inputs/textareas
      const tag = ev.target && ev.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (ev.target && ev.target.isContentEditable)) {
        return;
      }
      ev.preventDefault();

      // 1. Right-click inside canvas / word overlay (supports words, deco text, vertical lines, 35MM labels, brackets, cards...)
      if (ev.target && ev.target.closest && ev.target.closest('#canvasFrame')) {
        const pt = clientToCanvasPt(ev.clientX, ev.clientY);
        const anyHit = (pt && !(host && host.isCornerPinActive && host.isCornerPinActive())) ? hitTestAny(pt) : null;
        if (anyHit && anyHit.kind === 'word') {
          openWordContextMenu(ev.clientX, ev.clientY, anyHit.box);
        } else if (anyHit && anyHit.kind === 'deco') {
          openDecoContextMenu(ev.clientX, ev.clientY, anyHit.box);
        } else {
          openCanvasContextMenu(ev.clientX, ev.clientY);
        }
        return;
      }

      // 2. Right-click on a line item in #linesList
      const lineItem = ev.target && ev.target.closest ? ev.target.closest('#linesList .line-item') : null;
      if (lineItem && lineItem.dataset.id != null) {
        openLineItemContextMenu(ev.clientX, ev.clientY, Number(lineItem.dataset.id));
        return;
      }

      // 3. Everywhere else in the desktop studio: cleanly show canvas/studio menu instead of browser chrome!
      openCanvasContextMenu(ev.clientX, ev.clientY);
    });

    document.addEventListener('pointerdown', ev => {
      if (ctxMenuEl && ctxMenuEl.style.display !== 'none' && !ctxMenuEl.contains(ev.target)) {
        hideContextMenu();
      }
      if (popoverEl && popoverEl.style.display !== 'none' && !popoverEl.contains(ev.target) && !(quickBarEl && quickBarEl.contains(ev.target)) && !(overlayEl && overlayEl.contains(ev.target))) {
        hidePopover();
      }
      if (decoPopoverEl && decoPopoverEl.style.display !== 'none' && !decoPopoverEl.contains(ev.target) && !(decoQuickBarEl && decoQuickBarEl.contains(ev.target)) && !(overlayEl && overlayEl.contains(ev.target))) {
        hideDecoPopover();
      }
    });

    document.addEventListener('keyup', ev => {
      if (ev.key === 'Shift') {
        shiftKeyHeld = false;
        if (overlayEl && !dragOp) overlayEl.style.cursor = (hoveredKey || hoveredDecoKey) ? 'grab' : 'default';
      }
    });
    window.addEventListener('blur', () => {
      shiftKeyHeld = false;
    });

    document.addEventListener('keydown', ev => {
      if (ev.key === 'Shift') {
        shiftKeyHeld = true;
        if (overlayEl && !dragOp) overlayEl.style.cursor = 'crosshair';
      }
      const tag = ev.target && ev.target.tagName;
      const inEditable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (ev.target && ev.target.isContentEditable);

      // Escape is handled in app.js unified priority waterfall via KLCanvasEditor.handleEscape()
      if (inEditable) return;

      const targets = getSelectedTargets();
      const dTargets = getSelectedDecoTargets();
      if (!targets.length && !dTargets.length) return;

      // Arrow keys -> Nudge ALL selected words + layout elements together atomically without touching timeline!
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(ev.key)) {
        ev.preventDefault();
        const plan = host.getPlan();
        if (!plan) return;
        const stepPx = ev.shiftKey ? 14 : 3;
        const ddx = ev.key === 'ArrowLeft' ? -stepPx / plan.width : ev.key === 'ArrowRight' ? stepPx / plan.width : 0;
        const ddy = ev.key === 'ArrowUp' ? -stepPx / plan.height : ev.key === 'ArrowDown' ? stepPx / plan.height : 0;
        const words = targets.map(t => {
          const cur = getWordOverride(t.lineId, t.wordIdx);
          return { lineId: t.lineId, wordIdx: t.wordIdx, patch: { dx: (Number(cur.dx) || 0) + ddx, dy: (Number(cur.dy) || 0) + ddy } };
        });
        const decos = dTargets.map(dt => {
          const cur = getDecoOverride(dt.lineId, dt.decoIdx);
          return { lineId: dt.lineId, decoIdx: dt.decoIdx, patch: { dx: (Number(cur.dx) || 0) + ddx, dy: (Number(cur.dy) || 0) + ddy } };
        });
        const lbl = (words.length && decos.length) ? '键盘联动微调词与排版元素位置'
          : (decos.length ? '键盘微调排版元素位置' : '键盘微调单词位置');
        if (host && host.batchSetMixedOverrides) {
          host.batchSetMixedOverrides({ words, decos }, lbl);
        }
        renderOverlay();
        syncActiveQuickBars();
        return;
      }

      // Delete/Backspace -> Hide/remove mixed or deco selection; reset or hide pure word selection
      if (ev.key === 'Delete' || ev.key === 'Backspace') {
        ev.preventDefault();
        if (dTargets.length > 0) {
          hideSelectedMixedItems(targets.length ? '隐藏所选词与排版元素' : '隐藏排版元素');
          return;
        }
        const allDecoTxt = targets.every(t => t.wordIdx < 0);
        if (allDecoTxt) {
          host.batchSetWordOverrides(targets.map(t => ({ lineId: t.lineId, wordIdx: t.wordIdx, patch: { hidden: true } })), '隐藏装饰文字');
          clearSelection(true);
        } else {
          host.resetWordOverrides(targets);
          updateQuickBar();
        }
        return;
      }

      if (!targets.length) return;

      // Ctrl+Alt+C -> Copy word template
      if (ev.ctrlKey && ev.altKey && (ev.key === 'c' || ev.key === 'C')) {
        ev.preventDefault();
        const p = targets[targets.length - 1];
        copiedWordTpl = extractWordTemplate(p.lineId, p.wordIdx);
        updateQuickBar();
        host.toast(`📋 已复制词「${copiedWordTpl.sourceWord}」的样式模板`);
        return;
      }
      // Ctrl+Alt+V -> Paste word template
      if (ev.ctrlKey && ev.altKey && (ev.key === 'v' || ev.key === 'V')) {
        ev.preventDefault();
        if (!copiedWordTpl) return;
        const cnt = applyWordTemplateToTargets(targets, copiedWordTpl.style, '粘贴词样式模板');
        updateQuickBar();
        host.toast(`📥 已粘贴词模板到 ${cnt} 个词（时间轴不变）`);
        return;
      }
    });
  }

  function init(hostBridge) {
    host = hostBridge;
    overlayEl = document.getElementById('wordStageOverlay');
    svgEl = document.getElementById('wordStageSvg');
    hintBadgeEl = document.getElementById('wordStageHint');
    quickBarEl = document.getElementById('wordQuickBar');
    popoverEl = document.getElementById('wordDetailPopover');
    decoQuickBarEl = document.getElementById('decoQuickBar');
    decoPopoverEl = document.getElementById('decoDetailPopover');
    ctxMenuEl = document.getElementById('studioCtxMenu');

    loadCustomTemplates();
    bindQuickBarAndPopover();
    bindGlobalListeners();

    if (overlayEl) {
      overlayEl.addEventListener('pointerdown', onOverlayPointerDown);
      overlayEl.addEventListener('pointermove', onOverlayPointerMove);
      overlayEl.addEventListener('pointerup', onOverlayPointerUp);
      overlayEl.addEventListener('pointercancel', onOverlayPointerUp);
      overlayEl.addEventListener('dblclick', onOverlayDblClick);
      overlayEl.addEventListener('pointerleave', () => {
        if (!dragOp && (hoveredKey || hoveredDecoKey)) { hoveredKey = null; hoveredDecoKey = null; renderOverlay(); }
      });
    }
  }

  function handleEscape() {
    if (ctxMenuEl && ctxMenuEl.style.display !== 'none') { hideContextMenu(); return true; }
    if (word3DModeKey) { setWord3DMode(null, null, false); return true; }
    if (popoverEl && popoverEl.style.display !== 'none') { hidePopover(); return true; }
    if (decoPopoverEl && decoPopoverEl.style.display !== 'none') { hideDecoPopover(); return true; }
    if (selectedKeys.length || selectedDecoKeys.length) { clearSelection(true); return true; }
    return false;
  }

  function syncSelectionUI() {
    renderOverlay();
    syncActiveQuickBars();
    if (selectedKeys.length && activePopoverKey && popoverEl && popoverEl.style.display !== 'none') {
      const p = parseKey(activePopoverKey);
      openWordPopover(p.lineId, p.wordIdx);
    } else if (!selectedKeys.length) {
      hidePopover();
    }
    if (!selectedKeys.length && selectedDecoKeys.length && activeDecoPopoverKey && decoPopoverEl && decoPopoverEl.style.display !== 'none') {
      const p = parseDecoKey(activeDecoPopoverKey);
      openDecoPopover(p.lineId, p.decoIdx);
    } else if (!selectedDecoKeys.length || selectedKeys.length) {
      hideDecoPopover();
    }
  }

  global.KLCanvasEditor = {
    init,
    renderOverlay,
    selectWord,
    selectDeco,
    setMixedSelection,
    setWord3DMode,
    clearSelection,
    handleEscape,
    syncSelectionUI,
    hideContextMenu,
    hidePopover,
    hideDecoPopover,
    getSelectedTargets,
    getSelectedDecoTargets,
    isMixedSelection,
    hasAnySelection,
    getAllTemplates,
    extractWordTemplate,
    openWordPopover,
    openDecoPopover
  };
})(window);
