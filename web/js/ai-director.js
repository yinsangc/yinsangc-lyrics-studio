/**
 * AI Rhythm Director & Choreography Blueprint Engine
 * Supports 3 seamless modes:
 *   1. Antigravity Chat Co-Director (Zero API key): Export compact Rhythm Brief JSON -> paste/send to Antigravity -> import/load Director Blueprint JSON
 *   2. Direct Gemini 4 API (gemini-4-neon / gemini-4-hydrogen / gemini-4-carbon via Interactions API /v1/interactions):
 *      Sends lyrics + rhythm telemetry + optional compact audio WAV directly to Gemini 4 with strict JSON Schema output!
 *   3. Local Rhythm Smart Optimizer (Offline fallback): Uses real BPM, energy curve & Drop peaks to tune pacing, beatSnap & hero emphasis automatically.
 */
(function (global) {
  'use strict';

  const VALID_LAYOUTS = new Set([
    'flow', 'stack', 'hero', 'stair', 'column', 'split', 'grid', 'diag', 'center',
    'zigzag', 'cross', 'frame', 'tower', 'chaos', 'arc', 'pyramid', 'initial', 'caps',
    'climb', 'wave', 'sandwich', 'billboard', 'spiral', 'corner', 'echo', 'mirror',
    'quote', 'typewriter', 'headline', 'pillars', 'banners', 'fan', 'ransom', 'tilt',
    'bookends', 'diamond', 'ring', 'scatter',
    'barreveal', 'slamin', 'giant', 'boxed', 'steps', 'editorial', 'splitscreen',
    'band', 'typeon', 'marquee', 'crescendo', 'sides', 'highlighter', 'chapter',
    'rapid', 'stamp',
    // New Sport / Narrative / Calm / Cinema Letterbox & Travel-Film layouts
    'hud', 'sprint', 'ticker', 'scoreboard', 'momentum',
    'cinema_sub', 'editorial_margin', 'chapter_card', 'diary', 'storyboard',
    'lb_still', 'lb_hop', 'lb_stage', 'lb_strip', 'lb_pulse',
    'lb_corner', 'lb_vertical', 'lb_crossbar', 'lb_skyline', 'lb_dualbar',
    'horizon', 'mist', 'drift', 'whisper', 'ripple'
  ]);

  const VALID_GLOBAL_LAYOUTS = new Set([
    'auto', 'auto_sport', 'auto_narrative', 'auto_letterbox', 'auto_letterbox_bar', 'auto_calm', 'classic', ...VALID_LAYOUTS
  ]);

  const VALID_TRANSITIONS = new Set([
    'slam', 'drop', 'zoom', 'spin', 'fade', 'wipe', 'rise', 'pop', 'collide',
    'gravity', 'flip', 'swing', 'stretch', 'squash', 'rubber', 'skew', 'fly',
    'orbit', 'split', 'iris', 'cascade', 'wave',
    // New Sport / Narrative / Calm / Letterbox & Travel-Film effects
    'stutter', 'dash', 'flashcut',
    'inkreveal', 'focuspull', 'typefade',
    'blurfocus', 'breeze', 'breathe',
    'lb_fade', 'lb_track_expand', 'lb_lens_bloom', 'lb_mask_rise', 'lb_glide',
    'lb_pan_whip', 'lb_karaoke_wave', 'lb_hop', 'lb_shutter', 'lb_bounce'
  ]);

  const VALID_GLOBAL_TRANSITIONS = new Set([
    'mixed', 'sport', 'narrative', 'letterbox_auto', 'letterbox_travel', 'letterbox_still', 'letterbox_hop', 'calm', 'energetic', 'smooth', 'letters', ...VALID_TRANSITIONS
  ]);

  const VALID_FONT_PACKS = new Set(['editorial', 'sport', 'narrative', 'cinema', 'bold', 'guofeng', 'cyber', 'minimal']);
  const VALID_CAMERAS = new Set(['auto', 'sport', 'breathe', 'follow', 'tiktok', 'subtle', 'off']);

  const VALID_PACING = new Set(['snap', 'normal', 'float', 'build']);
  const VALID_LAYER_ROLES = new Set(['bg_emphasis', 'standard', 'hero_solo', 'whisper_note']);
  const VALID_FONT_ROLES = new Set(['auto', 'bold_display', 'editorial_serif', 'clean_sans', 'mono_code']);
  const VALID_MOTIFS = new Set(['none', 'cinema_bars', 'vinyl_pulse', 'ink_brush', 'neon_horizon', 'editorial_grid', 'lyric_echo', 'hud_telemetry', 'star_dust']);
  const VALID_RHYTHM_ZONES = new Set(['auto', 'slow_ballad', 'mid_groove', 'dance_pop', 'fast_kinetic']);

  /**
   * 4 Golden BPM Typography Recipes (matched to visual dwell-time & kinetic pacing theory)
   */
  const GOLDEN_BPM_RECIPES = {
    slow_ballad: {
      id: 'slow_ballad',
      bpm: 78,
      label: '🌙 70-85 BPM 慢板留白 · 衬线/日系竖排',
      layout: 'auto_calm',
      transition: 'calm',
      fontPack: 'cinema',
      camera: 'breathe',
      camAmount: 24,
      chaos: 0.05,
      beatSnap: false,
      fontScale: 0.90,
      fontWeightOverride: '400',
      letterSpacingDelta: 0.08,
      glowStrength: 0.72,
      strokeWidth: 0,
      shadowStrength: 0.75,
      accentColor: '#e8c07d',
      textColor: '#f7f3eb',
      customVisual: null
    },
    mid_groove: {
      id: 'mid_groove',
      bpm: 98,
      label: '🎷 90-105 BPM 中速律动 · 杂志网格/复古霓虹',
      layout: 'auto_narrative',
      transition: 'mixed',
      fontPack: 'editorial',
      camera: 'follow',
      camAmount: 46,
      chaos: 0.24,
      beatSnap: true,
      fontScale: 1.00,
      fontWeightOverride: 'auto',
      letterSpacingDelta: 0.03,
      glowStrength: 0.90,
      strokeWidth: 0,
      shadowStrength: 0.85,
      accentColor: '#ff4d6d',
      textColor: '#f4f1ea',
      customVisual: null
    },
    dance_pop: {
      id: 'dance_pop',
      bpm: 124,
      label: '⚡ 120-128 BPM 标准舞曲 · 强几何底鼓卡点',
      layout: 'auto_sport',
      transition: 'sport',
      fontPack: 'sport',
      camera: 'sport',
      camAmount: 72,
      chaos: 0.42,
      beatSnap: true,
      fontScale: 1.08,
      fontWeightOverride: '800',
      letterSpacingDelta: 0.00,
      glowStrength: 1.05,
      strokeWidth: 0,
      shadowStrength: 0.85,
      accentColor: '#22d3ee',
      textColor: '#ffffff',
      customVisual: null
    },
    fast_kinetic: {
      id: 'fast_kinetic',
      bpm: 155,
      label: '🔥 140-175 BPM 极速飞词 · 黑白红撞色斜切',
      layout: 'auto',
      transition: 'energetic',
      fontPack: 'bold',
      camera: 'tiktok',
      camAmount: 86,
      chaos: 0.72,
      beatSnap: true,
      fontScale: 1.15,
      fontWeightOverride: '900',
      letterSpacingDelta: -0.02,
      glowStrength: 1.10,
      strokeWidth: 0,
      shadowStrength: 0.90,
      accentColor: '#ff1e42',
      textColor: '#ffffff',
      customVisual: null
    }
  };

  /**
   * AI Visual Tempo Decider — weighs 5 signals (lyric dwell time, singing word pace, acoustic punch/drops,
   * lyric mood cues, and octave-locked real audio BPM) so AI autonomously chooses the ideal visual speed
   * instead of blindly copying raw audio BPM!
   */
  function decideAiVisualTempo({ lines = [], audio = null, meta = null } = {}) {
    const zones = (global.KLAudio && global.KLAudio.GOLDEN_BPM_ZONES) || {
      slow_ballad:  { id: 'slow_ballad',  label: '慢板抒情 · 留白衬线', rangeText: '70 - 85 BPM',   defaultBpm: 78 },
      mid_groove:   { id: 'mid_groove',   label: '中速律动 · 杂志霓虹', rangeText: '90 - 105 BPM',  defaultBpm: 98 },
      dance_pop:    { id: 'dance_pop',    label: '标准舞曲 · 几何卡点', rangeText: '120 - 128 BPM', defaultBpm: 124 },
      fast_kinetic: { id: 'fast_kinetic', label: '极速狂飙 · 动态飞词', rangeText: '140 - 175 BPM', defaultBpm: 155 }
    };

    const realLines = (lines || []).filter(l => l && l.text && !l.isBreak && (l.dur || 0) > 0.25);
    const hasRealAudio = !!(audio && !audio.synthetic && Number(audio.bpm) > 0);
    const prof = (hasRealAudio && audio.profile) || null;
    const lyricEst = (global.KLAudio && global.KLAudio.estimateBpmFromLyrics)
      ? global.KLAudio.estimateBpmFromLyrics(realLines)
      : { bpm: 98, avgDur: 3.0, avgWps: 2.0 };

    const medDur = lyricEst.avgDur || 3.0;
    const medWps = lyricEst.avgWps || 2.0;
    const allText = realLines.map(l => l.text).join(' ') + ' ' + ((meta && meta.title) || '');

    // Semantic mood bias from lyrics (poetic/calm vs groovy/urban vs intense/rock)
    const calmHits = (allText.match(/烟雨|晚风|温柔|回忆|遗憾|安静|月光|孤独|慢|细雨|思念|星空|长夜|流年|微风|纸伞|长安|江南|whisper|slow|rain|moon|dream|quiet/gi) || []).length;
    const grooveHits = (allText.match(/霓虹|街角|摇摆|律动|午夜|节奏|城市|复古|微醺|咖啡|groove|city|neon|night|vibe|chill|funk|disco/gi) || []).length;
    const hypeHits = (allText.match(/燃烧|冲破|狂飙|极速|爆炸|呐喊|疾驰|巅峰|轰鸣|破晓|热血|撕裂|fire|rush|overdrive|thunder|scream|hyper|boom|wild/gi) || []).length;

    // 1. Compute Lyric Visual Speed Score (0..100): dwell time + word pace + lyric mood
    const paceNorm = Math.max(0, Math.min(1, (medWps - 1.15) / 2.65));
    const dwellNorm = Math.max(0, Math.min(1, (4.3 - medDur) / 3.1));
    let lyricScore = (paceNorm * 0.58 + dwellNorm * 0.42) * 100;
    if (calmHits >= 2) lyricScore -= Math.min(20, calmHits * 4);
    if (hypeHits >= 2) lyricScore += Math.min(20, hypeHits * 5);
    else if (grooveHits >= 2 && lyricScore < 42) lyricScore += 8;
    lyricScore = Math.max(0, Math.min(100, lyricScore));

    // 2. Compute Acoustic Visual Speed Score (0..100) when real audio is loaded
    let finalScore = lyricScore;
    let rawBpm = lyricEst.bpm;
    let punch = 0.40, drops = 0, brightness = 0.45, contrast = 0.35;
    if (hasRealAudio) {
      rawBpm = Math.round(Number(audio.bpm));
      punch = prof ? Number(prof.punchiness || 0.45) : 0.45;
      drops = prof ? Number(prof.dropCount || 0) : 0;
      brightness = prof ? Number(prof.brightness || 0.45) : 0.45;
      contrast = prof ? Number(prof.dynamicContrast || 0.35) : 0.35;

      const effectiveRawForScore = (rawBpm <= 88 && punch >= 0.62 && (drops >= 2 || lyricScore >= 80)) ? (rawBpm * 2) : rawBpm;
      const bpmNorm = Math.max(0, Math.min(1, (effectiveRawForScore - 68) / 96));
      let audioScore = (bpmNorm * 0.52 + punch * 0.28 + Math.min(1, drops / 3) * 0.12 + brightness * 0.08) * 100;
      // If acoustic punchiness is very gentle, resist double-time inflation!
      if (punch < 0.32 && drops === 0) audioScore = Math.min(audioScore, 36);
      // Blend audio + lyric visual feel (60% audio feel + 40% lyric dwell/cadence when lyrics exist)
      finalScore = realLines.length ? (audioScore * 0.60 + lyricScore * 0.40) : audioScore;
    }

    // 3. Pick Golden BPM Zone from composite visual score
    let zoneId = 'mid_groove';
    if (finalScore < 28) zoneId = 'slow_ballad';
    else if (finalScore < 56) zoneId = 'mid_groove';
    else if (finalScore < 79) zoneId = 'dance_pop';
    else zoneId = 'fast_kinetic';

    const zone = zones[zoneId] || zones.mid_groove;

    // 4. Choose musically phase-locked target visual BPM inside the chosen Golden Zone!
    // If real audio is loaded, prefer rawBpm or its exact half/double octave if it lands cleanly in the chosen zone!
    const zRanges = {
      slow_ballad:  [70, 85, 78],
      mid_groove:   [90, 108, 98],
      dance_pop:    [118, 130, 124],
      fast_kinetic: [140, 175, 155]
    };
    const [zLo, zHi, zDef] = zRanges[zoneId];
    let chosenBpm = zDef;
    let octaveNote = '';

    if (hasRealAudio) {
      const cands = [
        { b: rawBpm, tag: '' },
        { b: Math.round(rawBpm / 2), tag: `（由原曲 ${rawBpm} BPM 半速视觉化，拉长呼吸留白）` },
        { b: Math.round(rawBpm * 2), tag: `（由原曲 ${rawBpm} BPM 倍速视觉化，强化快切张力）` }
      ];
      const inRange = cands.find(c => c.b >= zLo && c.b <= zHi);
      if (inRange) {
        chosenBpm = inRange.b;
        octaveNote = inRange.tag;
      } else {
        // Clamp closest candidate gently into the zone
        const nearest = cands.slice().sort((a, b) => Math.abs(a.b - zDef) - Math.abs(b.b - zDef))[0];
        chosenBpm = Math.max(zLo, Math.min(zHi, nearest.b));
        octaveNote = chosenBpm !== rawBpm ? `（原曲 ${rawBpm} BPM → AI 视觉调速为 ${chosenBpm} BPM）` : '';
      }
    } else {
      // Smoothly map finalScore within zone range so different songs get distinct, natural visual BPMs!
      const bandBounds = { slow_ballad: [0, 28], mid_groove: [28, 56], dance_pop: [56, 79], fast_kinetic: [79, 100] };
      const [sLo, sHi] = bandBounds[zoneId];
      const frac = Math.max(0, Math.min(1, (finalScore - sLo) / Math.max(1, sHi - sLo)));
      chosenBpm = Math.round(zLo + frac * (zHi - zLo));
    }

    // 5. Craft a concise, transparent Chinese reason explaining AI's visual speed choice
    let reason = '';
    if (zoneId === 'slow_ballad') {
      reason = `单句均留 ${medDur.toFixed(1)}s、词速舒缓${hasRealAudio ? `且鼓点克制` : ''} → AI 决定 **${chosenBpm} BPM 慢板留白**${octaveNote}（衬线留白 / 日系竖排 / 模糊渐显）`;
    } else if (zoneId === 'mid_groove') {
      reason = `单句均留 ${medDur.toFixed(1)}s、律动均衡（${medWps.toFixed(1)}词/秒）→ AI 决定 **${chosenBpm} BPM 中速律动**${octaveNote}（杂志网格 / 复古霓虹 / 反拍微跳）`;
    } else if (zoneId === 'dance_pop') {
      reason = `节奏明快饱满${drops ? `（含 ${drops} 处 Drop 爆点）` : ''} → AI 决定 **${chosenBpm} BPM 标准舞曲**${octaveNote}（粗黑强几何模块 / 底鼓缩放遮罩）`;
    } else {
      reason = `信息密度极高（${medWps.toFixed(1)}词/秒）情绪爆发强 → AI 决定 **${chosenBpm} BPM 极速飞词**${octaveNote}（满屏动态拆词 / 高对比撞色斜切）`;
    }

    return {
      bpm: chosenBpm,
      rawBpm,
      zone,
      zoneId,
      score: Math.round(finalScore),
      reason,
      source: 'ai',
      isReal: hasRealAudio
    };
  }

  function getEffectiveBpmAndZone({ lines = [], audio = null, config = {} } = {}) {
    const classify = (global.KLAudio && global.KLAudio.classifyBpmZone)
      ? global.KLAudio.classifyBpmZone
      : (b => ({ id: b <= 87 ? 'slow_ballad' : b <= 114 ? 'mid_groove' : b <= 136 ? 'dance_pop' : 'fast_kinetic', label: `${b} BPM`, rangeText: '' }));
    const cfgZone = (config && config.rhythmZone && VALID_RHYTHM_ZONES.has(config.rhythmZone)) ? config.rhythmZone : 'auto';
    const manualBpm = (config && Number(config.targetBpm) >= 55 && Number(config.targetBpm) <= 210) ? Math.round(Number(config.targetBpm)) : 0;

    if (manualBpm > 0) {
      const z = cfgZone !== 'auto' ? ((global.KLAudio && global.KLAudio.GOLDEN_BPM_ZONES && global.KLAudio.GOLDEN_BPM_ZONES[cfgZone]) || classify(manualBpm)) : classify(manualBpm);
      return { bpm: manualBpm, zone: z, source: 'ai_or_manual', reason: `已按设定视觉速度 ${manualBpm} BPM（${z.label}）编排`, isReal: !!(audio && !audio.synthetic) };
    }
    if (cfgZone !== 'auto' && GOLDEN_BPM_RECIPES[cfgZone]) {
      const recBpm = GOLDEN_BPM_RECIPES[cfgZone].bpm;
      const z = (global.KLAudio && global.KLAudio.GOLDEN_BPM_ZONES && global.KLAudio.GOLDEN_BPM_ZONES[cfgZone]) || classify(recBpm);
      return { bpm: recBpm, zone: z, source: 'zone', reason: `已锁定 ${z.label}（${z.rangeText}）`, isReal: !!(audio && !audio.synthetic) };
    }
    // Default ('auto'): Let AI autonomously decide the best visual speed & Golden BPM Zone!
    return decideAiVisualTempo({ lines, audio });
  }

  function normalizeCustomVisual(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const out = {};
    if (raw.motif && VALID_MOTIFS.has(String(raw.motif).toLowerCase())) out.motif = String(raw.motif).toLowerCase();
    if (/^#[0-9a-f]{6}$/i.test(String(raw.motifColor || ''))) out.motifColor = raw.motifColor;
    if (Number.isFinite(Number(raw.motifOpacity))) out.motifOpacity = Math.max(0.1, Math.min(1.0, Number(raw.motifOpacity)));
    if (Number.isFinite(Number(raw.glowIntensity))) out.glowIntensity = Math.max(0, Math.min(2.2, Number(raw.glowIntensity)));
    if (typeof raw.customTag === 'string') out.customTag = raw.customTag.trim().slice(0, 32);
    return Object.keys(out).length ? out : null;
  }

  /**
   * Build compact Rhythm & Lyrics Telemetry Brief for Antigravity or Gemini 4
   */
  function buildRhythmBrief({ lines, meta, config, audio, userPrompt, customLibrary }) {
    const isRealAudio = !!(audio && !audio.synthetic);
    const lineBriefs = lines.map((L, idx) => {
      const prev = lines[idx - 1];
      const next = lines[idx + 1];
      const gapBefore = prev ? Number(Math.max(0, L.t - prev.end).toFixed(2)) : Number(L.t.toFixed(2));
      const gapAfter = next ? Number(Math.max(0, next.t - L.end).toFixed(2)) : 0;
      const acoustic = audio ? audio.analyzeLineWindow(L.t, L.end) : null;
      return {
        id: L.id,
        t: Number(L.t.toFixed(2)),
        end: Number(L.end.toFixed(2)),
        dur: Number(L.dur.toFixed(2)),
        text: L.text || '',
        isBreak: !!L.inst || !L.text,
        words: L.words || [],
        autoSection: L.sec ? L.sec.type : (L.text ? 'verse' : 'break'),
        isRepeatedChorus: !!L.chorus,
        paceWps: Number(((L.words ? L.words.length : 0) / Math.max(0.35, L.dur)).toFixed(2)),
        gapBefore,
        gapAfter,
        rhythm: acoustic
      };
    });

    const libSummary = customLibrary ? {
      layouts: (customLibrary.layouts || []).slice(0, 12).map(x => ({ name: x.name, baseLayout: x.baseLayout, motif: x.customVisual && x.customVisual.motif })),
      effects: (customLibrary.effects || []).slice(0, 12).map(x => ({ name: x.name, baseTransition: x.baseTransition, pacing: x.pacing, motif: x.customVisual && x.customVisual.motif })),
      cameras: (customLibrary.cameras || []).slice(0, 12).map(x => ({ name: x.name, camera: x.camera, camAmount: x.camAmount })),
      fontPacks: (customLibrary.fontPacks || []).slice(0, 12).map(x => ({ name: x.name, baseFontPack: x.baseFontPack, customFonts: x.customFonts, accentColor: x.accentColor })),
      stylePresets: (customLibrary.stylePresets || []).slice(0, 12).map(x => ({ name: x.name, fontPack: x.fontPack, layout: x.layout, transition: x.transition, camera: x.camera }))
    } : undefined;

    const effTempo = getEffectiveBpmAndZone({ lines, audio, config });

    return {
      schema: 'kinetic-lyrics-rhythm-brief-v1',
      song: {
        title: (meta && meta.title) || 'Untitled',
        artist: (meta && meta.artist) || '',
        aspectRatio: config.width > config.height ? '16:9 横屏' : config.width < config.height ? '9:16 竖屏' : '1:1 方形',
        resolution: `${config.width}x${config.height}`,
        hasRealAudio: isRealAudio,
        bpm: effTempo.bpm,
        bpmSource: effTempo.source,
        goldenBpmZone: effTempo.zone,
        bpmCandidates: (audio && audio.profile && audio.profile.bpmCandidates) || [effTempo.bpm],
        dropTimesSec: (audio && audio.dropTimes) ? audio.dropTimes : [],
        coverPalette: (audio && audio.profile && audio.profile.coverPalette) ? audio.profile.coverPalette : null,
        audioProfile: (audio && audio.profile) ? audio.profile : (global.KLAudio ? global.KLAudio.createSyntheticAudio(effTempo.bpm).profile : null)
      },
      currentTypography: {
        rhythmZone: config.rhythmZone || 'auto',
        targetBpm: config.targetBpm || 0,
        layout: config.layout || 'auto',
        transition: config.transition || 'mixed',
        camera: config.camera || 'auto',
        camAmount: config.camAmount != null ? config.camAmount : 55,
        beatSnap: config.beatSnap !== false,
        fontPack: config.fontPack || 'editorial',
        customFonts: config.customFonts || {},
        fontWeightOverride: config.fontWeightOverride || 'auto',
        fontScale: config.fontScale || 1.0,
        letterSpacingDelta: config.letterSpacingDelta || 0,
        accentColor: config.accentColor || '#ff4d6d',
        textColor: config.textColor || '#f4f1ea',
        customVisual: config.customVisual || null
      },
      customLibrary: libSummary,
      userCreativeBrief: (userPrompt || '').trim() || '请从「排版结构 + 特效动效与原创图形 + 虚拟运镜 + 字体风格组合 + 色彩氛围 + 逐句层级」六个维度全方位统筹设计电影级动态歌词编舞：主歌克制呼吸、导歌推近蓄力、副歌踩重鼓点爆发，并在剪映中形成清晰的底层大字/中层主词/顶层爆词层关系。',
      availableLayouts: [...VALID_LAYOUTS],
      availableTransitions: [...VALID_TRANSITIONS],
      availableMotifs: [...VALID_MOTIFS],
      lines: lineBriefs
    };
  }

  /**
   * Build the full System Instruction + User Prompt for Gemini 4 or Antigravity Chat
   */
  function buildDirectorSystemInstruction() {
    return [
      '你是顶级 MV 动态字体（Kinetic Typography）导演兼剪映高级视觉编舞师。',
      '你将收到一首歌的逐句歌词时间戳、声学节奏数据（BPM、每句能量等级 energyLevel、重鼓点 kickCount/strongBeats、Drop 爆发点、流速 paceWps、前后留白）、用户收藏的自定义组件库（customLibrary）以及可选的真实歌曲音频。',
      '你的任务是从【六个维度全方位统筹】设计一份高级、连贯、有电影感与戏剧张力的「AI 导演编舞蓝图 JSON（kinetic-lyrics-director-v1）」：',
      '',
      '【第一铁律 · 全曲风格大方向高度统一（One Song, One Art Direction）】：',
      '0. 整首歌必须先确立 **1 个唯一视觉美学大方向**（例如：胶片叙事 / 平缓治愈 / 国风留白 / 都市杂志 / 赛博竞速 / 街头冲击），并在 directorSummary 首句明确写出本曲视觉母题！',
      '   - **版式收敛（3~5 个同源核心版式）**：全曲只围绕同属一个视觉家族的 3~5 个核心版式演进，**严禁跨风格杂糅**（例如抒情胶片歌里绝不突然跳出 hud/scoreboard/ransom/spiral；国风歌里绝不混入赛博跑马灯）；',
      '   - **动效统一（2~3 个同源动效语法）**：全曲转场动效出自同一运动气质（如治愈系只用 blurfocus/breeze/breathe；电影系只用 inkreveal/focuspull/typefade；运动赛博只用 stutter/dash/flashcut），绝不前一句淡入下一句乱转；',
      '   - **字体与色彩一致**：全曲坚持 1 套统一字体组合（主歌稳健主字 + 副歌/爆词加重或衬线呼应，不逐句乱换字形）和 1 套统一配色（不逐句改成五颜六色），只允许在核心高潮/双声部处用极克制的副强调色点睛；',
      '   - **重复副歌视觉呼应**：重复出现的副歌金句应复现同款标志性副歌版式，形成 MV 级记忆锚点；',
      '   - **如何做出主副歌层次反差**：不靠乱换风格，而是靠 **留白呼吸 vs 视觉体量（scale）、节奏速率（float → build → snap）、以及剪映层级角色（standard → bg_emphasis 底层巨字 / hero_solo 顶层爆词）** 来制造高级起伏！',
      '',
      '【黄金 BPM 视觉节奏铁律（按歌曲真实 BPM 或最契合体感自主选定节奏区间，严禁把所有歌都按同一种速度硬塞！）】：',
      '- **70-85 BPM（`slow_ballad` 慢板抒情 / Lo-fi / R&B）**：每拍 0.70-0.85s、停顿充裕 → 极简大留白、宋体/衬线体、偏小字号置角落或底部电影字幕感（`cinema_sub`/`editorial_margin`/`whisper`/`mist`）或日系竖排长句（`column`），搭配模糊渐显（`blurfocus`/`fade`/`breeze`）+ 轻柔呼吸运镜，关闭硬卡点（`beatSnap: false`）。',
      '- **90-105 BPM（`mid_groove` 中速律动 / Hip-Hop / City Pop / 复古流行）**：每拍 0.57-0.66s、点头感强 → Bento 杂志网格分块（`grid`/`editorial`/`split`/`barreveal`/`stair`）或复古霓虹描边投影，跟随第 2/4 拍反拍轻跳（`wipe`/`rise`/`pop`/`wave`）+ 柔和跟拍运镜。',
      '- **120-128 BPM（`dance_pop` 标准舞曲 / House / 流行电音）**：每拍 0.47-0.50s、每 4 拍重音规整 → 粗黑体强几何模块拼接（`billboard`/`boxed`/`band`/`hud`/`sprint`/`scoreboard`）塞满画面制造大小反差，随底鼓 Kick 做规律缩放、倾斜与遮罩切换（`zoom`/`slam`/`stutter`/`dash`/`flashcut`）。',
      '- **140-175 BPM（`fast_kinetic` 极速狂飙 / DnB / 日系摇滚 / 术力口）**：每拍 0.34-0.43s、信息密度极高 → 拆词拆字满屏 Kinetic Typography 飞舞（`diag`/`rapid`/`scatter`/`tilt`/`zigzag`/`chaos`/`ransom`/`stamp`）、高对比黑白红撞色、斜切构图与强烈缩放旋转残影（`flashcut`/`collide`/`spin`/`skew`）。',
      '- **由你（AI）自主决定最合适的视觉速度！不要盲从原始音频 BPM 数值**（例如抒情歌即使鼓机检测出 144 双倍速，若歌词停留长、情绪舒缓，也应果断在 `global.rhythmZone` / `global.targetBpm` 选定半速 `72 BPM` 慢板留白；反之高密快歌可主动提速到 `150+ BPM` 飞词），并在 `directorSummary` / `reply` 中写明你的选速判断！',
      '',
      '六维度全方位设计细则：',
      '1. 【排版结构 Layout & 层级】：在统一视觉家族内统筹 global.layout 与逐句 layout、scale、yOffset、layerRole（bg_emphasis / standard / hero_solo / whisper_note），结合横竖屏防遮挡，连续两句微调构图避免呆板；',
      '2. 【特效动效与背景装饰 Transition & Motif】：统筹 global.transition 与逐句 transition、pacing（snap/normal/float/build）、beatSnap、heroWord；**默认 `customVisual.motif` 设为 `"none"`（保持纯净无外框，最适合叠在剪映视频上！）**，仅当用户明确要求加外框/电影黑边/星尘/频谱/水墨等装饰图形时才启用对应 motif；',
      '3. 【虚拟运镜 Camera】：根据 BPM 与曲风设定统一 global.camera（auto/sport/breathe/follow/tiktok/subtle/off）与 camAmount（0~100）；',
      '4. 【字体风格组合 Typography】：统筹 global.fontPack + 基于用户本机已安装字体的 4 角色 customFonts + fontWeightOverride + letterSpacingDelta；',
      '5. 【色彩与视觉氛围 Palette】：确立统一的 accentColor、textColor、motifColor，保证滤色叠底到剪映视频上清晰高级；若 brief.song.coverPalette 存在（从歌曲内置专辑封面自动提取的主色板），默认优先沿用其 accentColor 与 textColor，让歌词与专辑封面视觉高度统一；',
      '6. 【融合用户收藏库 Custom Library】：若输入中包含用户收藏的 customLibrary，优先在匹配大方向时复用或演进。',
      '7. 必须为 brief.lines 中的每一句（非 break 句）生成对应的设计条目，并给出简明犀利的中文 directorNote（12~30字）。'
    ].join('\n');
  }

  /**
   * Strict JSON Schema for Gemini 4 Interactions API `response_format`
   */
  function getDirectorJsonSchema() {
    return {
      type: 'object',
      properties: {
        schema: { type: 'string' },
        songTitle: { type: 'string' },
        bpm: { type: 'integer' },
        directorSummary: { type: 'string' },
        global: {
          type: 'object',
          properties: {
            rhythmZone: { type: 'string', enum: ['auto', 'slow_ballad', 'mid_groove', 'dance_pop', 'fast_kinetic'] },
            targetBpm: { type: 'integer' },
            layout: { type: 'string' },
            transition: { type: 'string' },
            accentColor: { type: 'string' },
            textColor: { type: 'string' },
            fontPack: { type: 'string', enum: ['editorial', 'sport', 'narrative', 'cinema', 'bold', 'guofeng', 'cyber', 'minimal'] },
            fontWeightOverride: { type: 'string' },
            letterSpacingDelta: { type: 'number' },
            camera: { type: 'string', enum: ['auto', 'sport', 'breathe', 'follow', 'tiktok', 'subtle', 'off'] },
            camAmount: { type: 'integer' },
            beatSnap: { type: 'boolean' },
            customVisual: {
              type: 'object',
              properties: {
                motif: { type: 'string', enum: ['none', 'cinema_bars', 'vinyl_pulse', 'ink_brush', 'neon_horizon', 'editorial_grid', 'lyric_echo', 'hud_telemetry', 'star_dust'] },
                motifColor: { type: 'string' },
                motifOpacity: { type: 'number' },
                customTag: { type: 'string' }
              }
            }
          },
          required: ['accentColor', 'textColor', 'fontPack', 'camera', 'camAmount', 'beatSnap']
        },
        lines: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'integer' },
              secType: { type: 'string', enum: ['verse', 'pre', 'chorus', 'bridge'] },
              layout: { type: 'string' },
              transition: { type: 'string' },
              pacing: { type: 'string', enum: ['snap', 'normal', 'float', 'build'] },
              heroWord: { type: 'string' },
              layerRole: { type: 'string', enum: ['bg_emphasis', 'standard', 'hero_solo', 'whisper_note'] },
              fontRole: { type: 'string', enum: ['auto', 'bold_display', 'editorial_serif', 'clean_sans', 'mono_code'] },
              scale: { type: 'number' },
              yOffset: { type: 'number' },
              accent: { type: 'string' },
              beatSnap: { type: 'boolean' },
              directorNote: { type: 'string' }
            },
            required: ['id', 'secType', 'layout', 'transition', 'pacing', 'heroWord', 'layerRole', 'fontRole', 'scale', 'yOffset', 'beatSnap', 'directorNote']
          }
        }
      },
      required: ['schema', 'directorSummary', 'global', 'lines']
    };
  }

  /**
   * Format a ready-to-paste prompt for Antigravity Chat Co-Director mode!
   */
  function buildAntigravityChatPrompt(brief) {
    return [
      '请作为我的 **AI 歌词节奏导演**，分析下面这首歌的歌词与音乐节奏数据包，为我设计一份 **Kinetic Lyrics Director Blueprint JSON**（schema: `kinetic-lyrics-director-v1`）。',
      '请直接输出纯 JSON（或存到程序目录 `blueprints/` 文件夹让我一键载入），每句包含：`id, secType, layout, transition, pacing (snap/normal/float/build), heroWord, layerRole (bg_emphasis/standard/hero_solo/whisper_note), fontRole (bold_display/editorial_serif/clean_sans/mono_code), scale, yOffset, accent, beatSnap, directorNote`。',
      '',
      '```json',
      JSON.stringify(brief, null, 2),
      '```'
    ].join('\n');
  }

  /**
   * Sanitize & validate any incoming Director Blueprint JSON (from Antigravity, file, or Gemini 4 API)
   */
  function normalizeBlueprint(raw) {
    let obj = raw;
    if (typeof raw === 'string') {
      // Strip optional markdown code fences if user pasted directly from chat
      const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
      const clean = fenced ? fenced[1].trim() : raw.trim();
      obj = JSON.parse(clean);
    }
    if (!obj || typeof obj !== 'object' || !Array.isArray(obj.lines)) {
      throw new Error('蓝图格式不正确：缺少 lines 数组');
    }

    const g = obj.global || obj.globalStyle || {};
    const safeHex = (v, fb) => /^#[0-9a-f]{6}$/i.test(String(v || '').trim()) ? String(v).trim() : fb;

    const cleanGlobal = {
      rhythmZone: (g.rhythmZone && VALID_RHYTHM_ZONES.has(String(g.rhythmZone))) ? String(g.rhythmZone) : undefined,
      targetBpm: (Number.isFinite(Number(g.targetBpm)) && Number(g.targetBpm) >= 55 && Number(g.targetBpm) <= 210) ? Math.round(Number(g.targetBpm)) : undefined,
      layout: (g.layout && VALID_GLOBAL_LAYOUTS.has(String(g.layout).toLowerCase())) ? String(g.layout).toLowerCase() : undefined,
      transition: (g.transition && VALID_GLOBAL_TRANSITIONS.has(String(g.transition).toLowerCase())) ? String(g.transition).toLowerCase() : undefined,
      accentColor: safeHex(g.accentColor, '#ff4d6d'),
      textColor: safeHex(g.textColor, '#f4f1ea'),
      fontPack: VALID_FONT_PACKS.has(g.fontPack) ? g.fontPack : 'editorial',
      camera: VALID_CAMERAS.has(g.camera) ? g.camera : 'auto',
      camAmount: Number.isFinite(Number(g.camAmount)) ? Math.max(0, Math.min(100, Math.round(Number(g.camAmount)))) : 58,
      beatSnap: g.beatSnap !== false,
      chorusBg: typeof g.chorusBg === 'boolean' ? g.chorusBg : undefined,
      safeVerticalUI: typeof g.safeVerticalUI === 'boolean' ? g.safeVerticalUI : undefined,
      chaos: Number.isFinite(Number(g.chaos)) ? Math.max(0, Math.min(1, Number(g.chaos))) : undefined,
      fontScale: Number.isFinite(Number(g.fontScale)) ? Math.max(0.6, Math.min(1.5, Number(g.fontScale))) : undefined,
      fontWeightOverride: (g.fontWeightOverride && ['auto', '300', '400', '600', '700', '800', '900'].includes(String(g.fontWeightOverride))) ? String(g.fontWeightOverride) : undefined,
      letterSpacingDelta: Number.isFinite(Number(g.letterSpacingDelta)) ? Math.max(-0.18, Math.min(0.50, Number(g.letterSpacingDelta))) : undefined,
      glowStrength: Number.isFinite(Number(g.glowStrength)) ? Math.max(0, Math.min(2.5, Number(g.glowStrength))) : undefined,
      strokeWidth: Number.isFinite(Number(g.strokeWidth)) ? Math.max(0, Math.min(12, Number(g.strokeWidth))) : undefined,
      strokeColor: /^#[0-9a-f]{6}$/i.test(String(g.strokeColor || '')) ? String(g.strokeColor).trim() : undefined,
      shadowStrength: Number.isFinite(Number(g.shadowStrength)) ? Math.max(0, Math.min(2.5, Number(g.shadowStrength))) : undefined,
      customFonts: (g.customFonts && typeof g.customFonts === 'object') ? {
        bold_display: String(g.customFonts.bold_display || '').trim(),
        clean_sans: String(g.customFonts.clean_sans || '').trim(),
        editorial_serif: String(g.customFonts.editorial_serif || '').trim(),
        mono_code: String(g.customFonts.mono_code || '').trim()
      } : undefined,
      customVisual: g.customVisual === null ? null : normalizeCustomVisual(g.customVisual),
      width: Number.isFinite(Number(g.width)) && Number(g.width) > 100 ? Number(g.width) : undefined,
      height: Number.isFinite(Number(g.height)) && Number(g.height) > 100 ? Number(g.height) : undefined
    };

    const cleanLines = {};
    for (const item of obj.lines) {
      if (item == null || item.id == null) continue;
      const id = Number(item.id);
      const lay = String(item.layout || '').toLowerCase();
      const tr = String(item.transition || '').toLowerCase();
      cleanLines[id] = {
        id,
        secType: ['verse', 'pre', 'chorus', 'bridge'].includes(item.secType) ? item.secType : null,
        layout: VALID_LAYOUTS.has(lay) ? lay : 'auto',
        transition: VALID_TRANSITIONS.has(tr) ? tr : 'auto',
        pacing: VALID_PACING.has(item.pacing) ? item.pacing : 'normal',
        heroWord: String(item.heroWord || '').trim(),
        layerRole: VALID_LAYER_ROLES.has(item.layerRole) ? item.layerRole : 'standard',
        fontRole: VALID_FONT_ROLES.has(item.fontRole) ? item.fontRole : 'auto',
        fontFamily: String(item.fontFamily || '').trim(),
        scale: Number.isFinite(Number(item.scale)) ? Math.max(0.65, Math.min(1.5, Number(item.scale))) : 1.0,
        xOffset: Number.isFinite(Number(item.xOffset)) ? Math.max(-0.45, Math.min(0.45, Number(item.xOffset))) : 0.0,
        yOffset: Number.isFinite(Number(item.yOffset)) ? Math.max(-0.45, Math.min(0.45, Number(item.yOffset))) : 0.0,
        letterSpacing: Number.isFinite(Number(item.letterSpacing)) ? Math.max(-0.18, Math.min(0.50, Number(item.letterSpacing))) : 0,
        lineSpacing: Number.isFinite(Number(item.lineSpacing)) ? Math.max(0.55, Math.min(1.8, Number(item.lineSpacing))) : 1.0,
        rotateDeg: Number.isFinite(Number(item.rotateDeg)) ? Math.max(-45, Math.min(45, Number(item.rotateDeg))) : 0,
        opacity: Number.isFinite(Number(item.opacity)) ? Math.max(0.15, Math.min(1.0, Number(item.opacity))) : 1.0,
        glowStrength: item.glowStrength != null && Number.isFinite(Number(item.glowStrength)) ? Math.max(0, Math.min(2.5, Number(item.glowStrength))) : null,
        strokeWidth: item.strokeWidth != null && Number.isFinite(Number(item.strokeWidth)) ? Math.max(0, Math.min(12, Number(item.strokeWidth))) : null,
        shadowStrength: item.shadowStrength != null && Number.isFinite(Number(item.shadowStrength)) ? Math.max(0, Math.min(2.5, Number(item.shadowStrength))) : null,
        accent: /^#[0-9a-f]{6}$/i.test(String(item.accent || '')) ? item.accent : null,
        beatSnap: item.beatSnap !== false,
        directorNote: String(item.directorNote || '').trim(),
        customVisual: item.customVisual === null ? null : normalizeCustomVisual(item.customVisual)
      };
    }

    return {
      schema: 'kinetic-lyrics-director-v1',
      songTitle: String(obj.songTitle || ''),
      bpm: Number(obj.bpm) || 0,
      directorSummary: String(obj.directorSummary || 'AI 导演编舞蓝图已应用'),
      global: cleanGlobal,
      linesMap: cleanLines,
      lines: Object.values(cleanLines)
    };
  }

  /**
   * Serialize the entire current studio state into a complete, reusable kinetic-lyrics-director-v1 blueprint JSON
   */
  function buildBlueprintFromStudioState({ plan, lines = [], overrides = {}, meta = {}, config = {}, audio = null, title = '', summary = '' }) {
    const plannedLines = (plan && Array.isArray(plan.lines) ? plan.lines : []).filter(l => l && !l.isBreak && l.text);
    const serializedLines = plannedLines.map(L => {
      const ov = (overrides && overrides[L.id]) || {};
      const entry = {
        id: L.id,
        text: L.text,
        secType: ov.secType || (L.sec && L.sec.type) || (L.chorus ? 'chorus' : 'verse'),
        layout: ov.layout && ov.layout !== 'auto' ? ov.layout : (L.layout || 'auto'),
        transition: ov.transition && ov.transition !== 'auto' ? ov.transition : (L.theme || 'auto'),
        pacing: ov.pacing || L.pacing || 'normal',
        heroWord: ov.heroWord !== undefined ? ov.heroWord : (L.heroWord || ''),
        layerRole: ov.layerRole || L.layerRole || 'standard',
        fontRole: ov.fontRole || L.fontRole || 'auto',
        fontFamily: ov.fontFamily || L.fontFamily || '',
        scale: Number((ov.scale != null ? ov.scale : (L.scale || 1.0)).toFixed(2)),
        xOffset: Number((ov.xOffset != null ? ov.xOffset : (L.xOffset || 0)).toFixed(3)),
        yOffset: Number((ov.yOffset != null ? ov.yOffset : (L.yOffset || 0)).toFixed(3)),
        letterSpacing: Number((ov.letterSpacing != null ? ov.letterSpacing : (L.letterSpacing || 0)).toFixed(3)),
        lineSpacing: Number((ov.lineSpacing != null ? ov.lineSpacing : (L.lineSpacing || 1.0)).toFixed(2)),
        rotateDeg: Number((ov.rotateDeg != null ? ov.rotateDeg : (L.rotateDeg || 0)).toFixed(1)),
        opacity: Number((ov.opacity != null ? ov.opacity : (L.opacity || 1.0)).toFixed(2)),
        glowStrength: ov.glowStrength != null ? Number(ov.glowStrength) : null,
        strokeWidth: ov.strokeWidth != null ? Number(ov.strokeWidth) : null,
        shadowStrength: ov.shadowStrength != null ? Number(ov.shadowStrength) : null,
        accent: ov.accent || L.accent || null,
        beatSnap: ov.beatSnap != null ? ov.beatSnap : (config.beatSnap !== false),
        directorNote: ov.directorNote || L.directorNote || ''
      };
      const lcv = ov.customVisual !== undefined ? ov.customVisual : (L.customVisual || null);
      if (lcv) entry.customVisual = normalizeCustomVisual(lcv);
      return entry;
    });

    const songTitle = String(title || (meta && meta.title) || '我的歌词排版蓝图').trim();
    const effTempo = getEffectiveBpmAndZone({ lines, audio, config });
    const bpm = effTempo.bpm;
    const motifName = config.customVisual && config.customVisual.motif ? ` · 图形:${config.customVisual.motif}` : '';
    const defaultSummary = `完整排版蓝图（${serializedLines.length} 句 · ${bpm} BPM · 字体:${config.fontPack || 'editorial'} · 运镜:${config.camera || 'auto'}${motifName}）`;

    return {
      schema: 'kinetic-lyrics-director-v1',
      songTitle,
      artist: (meta && meta.artist) || '',
      bpm,
      savedAt: new Date().toISOString(),
      directorSummary: String(summary || defaultSummary).trim(),
      global: {
        rhythmZone: config.rhythmZone || 'auto',
        targetBpm: Number(config.targetBpm) || 0,
        layout: config.layout || 'auto',
        transition: config.transition || 'mixed',
        camera: config.camera || 'auto',
        camAmount: config.camAmount != null ? config.camAmount : 55,
        beatSnap: config.beatSnap !== false,
        chorusBg: config.chorusBg !== false,
        safeVerticalUI: config.safeVerticalUI !== false,
        chaos: Number((config.chaos != null ? config.chaos : 0.35).toFixed(2)),
        fontPack: config.fontPack || 'editorial',
        fontScale: Number((config.fontScale != null ? config.fontScale : 1.0).toFixed(2)),
        fontWeightOverride: config.fontWeightOverride || 'auto',
        letterSpacingDelta: Number((config.letterSpacingDelta != null ? config.letterSpacingDelta : 0).toFixed(3)),
        glowStrength: Number((config.glowStrength != null ? config.glowStrength : 1.0).toFixed(2)),
        strokeWidth: Number((config.strokeWidth != null ? config.strokeWidth : 0).toFixed(1)),
        strokeColor: config.strokeColor || '#000000',
        shadowStrength: Number((config.shadowStrength != null ? config.shadowStrength : 1.0).toFixed(2)),
        accentColor: config.accentColor || '#ff4d6d',
        textColor: config.textColor || '#f4f1ea',
        customFonts: {
          bold_display: (config.customFonts && config.customFonts.bold_display) || '',
          clean_sans: (config.customFonts && config.customFonts.clean_sans) || '',
          editorial_serif: (config.customFonts && config.customFonts.editorial_serif) || '',
          mono_code: (config.customFonts && config.customFonts.mono_code) || ''
        },
        customVisual: config.customVisual ? normalizeCustomVisual(config.customVisual) : null,
        width: config.width || 1920,
        height: config.height || 1080
      },
      lines: serializedLines
    };
  }

  /**
   * Direct Gemini 4 Interactions API call via local server proxy (/api/ai-direct)
   * Uses official `POST /v1/interactions` with `gemini-4-neon` / `gemini-4-hydrogen` / `gemini-4-carbon`
   */
  async function requestGeminiDirector({ apiKey, baseUrl, model, brief, audioBase64, audioMimeType }) {
    if (!apiKey || !apiKey.trim()) {
      throw new Error('请先输入 Gemini API Key');
    }
    const chosenModel = model || 'gemini-4-hydrogen';
    const inputParts = [
      {
        type: 'text',
        text: '以下是需要你编舞的歌曲歌词与声学节奏数据包，请结合音频（如有）与歌词情感输出完整的 JSON 导演蓝图：\n\n' + JSON.stringify(brief)
      }
    ];
    if (audioBase64) {
      inputParts.push({
        type: 'audio',
        data: audioBase64,
        mime_type: audioMimeType || 'audio/wav'
      });
    }

    const payload = {
      model: chosenModel,
      system_instruction: buildDirectorSystemInstruction(),
      input: inputParts,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: getDirectorJsonSchema()
      }
    };

    const targetEndpoint = (baseUrl && baseUrl.trim())
      ? baseUrl.trim().replace(/\/+$/, '')
      : 'https://generativelanguage.googleapis.com/v1/interactions';

    // Route through local PowerShell bridge if available (avoids CORS & handles large audio cleanly)
    let rawResp;
    try {
      const r = await fetch('/api/ai-direct', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: targetEndpoint,
          apiKey: apiKey.trim(),
          payload
        })
      });
      if (r.status === 404) throw new Error('NO_BRIDGE');
      const data = await r.json();
      if (!data.ok) throw new Error(data.error || ('HTTP ' + data.status));
      rawResp = JSON.parse(data.body);
    } catch (err) {
      if (err.message !== 'NO_BRIDGE') throw err;
      // Direct browser fetch fallback when running without local bridge
      const r = await fetch(targetEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey.trim()
        },
        body: JSON.stringify(payload)
      });
      if (!r.ok) {
        const txt = await r.text();
        throw new Error(`Gemini API 错误 (${r.status}): ${txt.slice(0, 240)}`);
      }
      rawResp = await r.json();
    }

    // Extract text from Interactions API `steps` -> trailing `model_output`
    let outputText = '';
    if (rawResp && Array.isArray(rawResp.steps)) {
      for (let i = rawResp.steps.length - 1; i >= 0; i--) {
        const step = rawResp.steps[i];
        if (step && step.type === 'model_output' && Array.isArray(step.content)) {
          outputText = step.content.filter(c => c && c.type === 'text' && c.text).map(c => c.text).join('');
          if (outputText) break;
        }
      }
    } else if (rawResp && typeof rawResp.output_text === 'string') {
      outputText = rawResp.output_text;
    }

    if (!outputText) {
      throw new Error('Gemini 未返回有效的文本编舞数据');
    }
    return normalizeBlueprint(outputText);
  }

  /**
   * Cohesive Song-Level Art Direction Families (One Song = One Unified Visual Language!)
   * Every family stays strictly within 4-5 sibling layouts + 2-3 sibling transitions + 1 unified font/camera/motif grammar.
   */
  const SONG_ART_DIRECTIONS = {
    guofeng_ink: {
      id: 'guofeng_ink',
      label: '国风留白水墨系',
      globalLayout: 'auto_narrative',
      globalTransition: 'narrative',
      fontPack: 'guofeng',
      camera: 'breathe',
      camAmount: 28,
      beatSnap: false,
      fontWeightOverride: '400',
      letterSpacingDelta: 0.08,
      accentColor: '#e05252',
      textColor: '#f5efe6',
      motif: 'none',
      customTag: '',
      verseFontRole: 'editorial_serif',
      chorusFontRole: 'editorial_serif',
      pools: {
        verse:  ['diary', 'editorial_margin', 'cinema_sub'],
        pre:    ['chapter_card', 'editorial_margin'],
        chorus: ['ripple', 'chapter_card'],
        bridge: ['mist', 'whisper'],
        fast:   ['editorial_margin', 'diary']
      },
      signatureChorusLayout: 'ripple',
      transitions: {
        verse:  ['inkreveal', 'breeze'],
        pre:    ['focuspull', 'inkreveal'],
        chorus: ['breathe', 'inkreveal'],
        bridge: ['blurfocus', 'breeze'],
        drop:   ['focuspull']
      }
    },
    calm_poetic: {
      id: 'calm_poetic',
      label: '薄雾治愈抒情系',
      globalLayout: 'auto_calm',
      globalTransition: 'calm',
      fontPack: 'cinema',
      camera: 'breathe',
      camAmount: 28,
      beatSnap: false,
      fontWeightOverride: '400',
      letterSpacingDelta: 0.07,
      accentColor: '#e8c07d',
      textColor: '#f7f3eb',
      motif: 'none',
      customTag: '',
      verseFontRole: 'editorial_serif',
      chorusFontRole: 'editorial_serif',
      pools: {
        verse:  ['cinema_sub', 'editorial_margin', 'column', 'mist'],
        pre:    ['drift', 'horizon'],
        chorus: ['ripple', 'horizon', 'column'],
        bridge: ['whisper', 'mist'],
        fast:   ['horizon', 'drift']
      },
      signatureChorusLayout: 'ripple',
      transitions: {
        verse:  ['blurfocus', 'breeze'],
        pre:    ['breeze', 'breathe'],
        chorus: ['breathe', 'blurfocus'],
        bridge: ['blurfocus', 'fade'],
        drop:   ['breathe']
      }
    },
    narrative_film: {
      id: 'narrative_film',
      label: '胶片电影叙事系',
      globalLayout: 'auto_narrative',
      globalTransition: 'narrative',
      fontPack: 'narrative',
      camera: 'subtle',
      camAmount: 34,
      beatSnap: false,
      fontWeightOverride: 'auto',
      letterSpacingDelta: 0.05,
      accentColor: '#e8c07d',
      textColor: '#f4f1ea',
      motif: 'none',
      customTag: '',
      verseFontRole: 'clean_sans',
      chorusFontRole: 'editorial_serif',
      pools: {
        verse:  ['cinema_sub', 'editorial_margin', 'diary'],
        pre:    ['storyboard', 'editorial_margin'],
        chorus: ['chapter_card', 'storyboard'],
        bridge: ['diary', 'whisper'],
        fast:   ['cinema_sub', 'editorial_margin']
      },
      signatureChorusLayout: 'chapter_card',
      transitions: {
        verse:  ['inkreveal', 'typefade'],
        pre:    ['focuspull', 'inkreveal'],
        chorus: ['focuspull', 'rise'],
        bridge: ['typefade', 'fade'],
        drop:   ['focuspull']
      }
    },
    urban_editorial: {
      id: 'urban_editorial',
      label: '都市杂志流行系',
      globalLayout: 'auto_narrative',
      globalTransition: 'mixed',
      fontPack: 'editorial',
      camera: 'follow',
      camAmount: 48,
      beatSnap: true,
      fontWeightOverride: 'auto',
      letterSpacingDelta: 0.03,
      accentColor: '#ff4d6d',
      textColor: '#f4f1ea',
      motif: 'none',
      customTag: '',
      verseFontRole: 'clean_sans',
      chorusFontRole: 'bold_display',
      pools: {
        verse:  ['grid', 'editorial', 'split', 'barreveal'],
        pre:    ['stair', 'crescendo', 'flow'],
        chorus: ['billboard', 'boxed', 'band'],
        bridge: ['quote', 'editorial'],
        fast:   ['stack', 'barreveal']
      },
      signatureChorusLayout: 'billboard',
      transitions: {
        verse:  ['wipe', 'rise'],
        pre:    ['rise', 'pop'],
        chorus: ['slam', 'pop'],
        bridge: ['fade', 'rise'],
        drop:   ['slam']
      }
    },
    cyber_sport: {
      id: 'cyber_sport',
      label: '赛博动感竞速系',
      globalLayout: 'auto_sport',
      globalTransition: 'sport',
      fontPack: 'cyber',
      camera: 'sport',
      camAmount: 74,
      beatSnap: true,
      fontWeightOverride: '800',
      letterSpacingDelta: 0.02,
      accentColor: '#22d3ee',
      textColor: '#f0f9ff',
      motif: 'none',
      customTag: '',
      verseFontRole: 'clean_sans',
      chorusFontRole: 'bold_display',
      pools: {
        verse:  ['hud', 'momentum'],
        pre:    ['ticker', 'momentum'],
        chorus: ['sprint', 'scoreboard', 'hud'],
        bridge: ['hud', 'boxed'],
        fast:   ['rapid', 'sprint']
      },
      signatureChorusLayout: 'sprint',
      transitions: {
        verse:  ['stutter', 'dash'],
        pre:    ['dash', 'flashcut'],
        chorus: ['flashcut', 'stutter'],
        bridge: ['stutter', 'wipe'],
        drop:   ['flashcut']
      }
    },
    street_bold: {
      id: 'street_bold',
      label: '街头强冲击燃系',
      globalLayout: 'auto_sport',
      globalTransition: 'energetic',
      fontPack: 'bold',
      camera: 'tiktok',
      camAmount: 78,
      beatSnap: true,
      fontWeightOverride: '900',
      letterSpacingDelta: -0.01,
      accentColor: '#bef264',
      textColor: '#ffffff',
      motif: 'none',
      customTag: '',
      verseFontRole: 'clean_sans',
      chorusFontRole: 'bold_display',
      pools: {
        verse:  ['stack', 'barreveal'],
        pre:    ['steps', 'crescendo'],
        chorus: ['billboard', 'slamin', 'stamp'],
        bridge: ['boxed', 'stack'],
        fast:   ['rapid', 'stamp']
      },
      signatureChorusLayout: 'billboard',
      transitions: {
        verse:  ['slam', 'wipe'],
        pre:    ['zoom', 'rise'],
        chorus: ['collide', 'slam'],
        bridge: ['drop', 'fade'],
        drop:   ['collide']
      }
    },
    fast_kinetic: {
      id: 'fast_kinetic',
      label: '极速飞词撞色系（140-175 BPM）',
      globalLayout: 'auto',
      globalTransition: 'energetic',
      fontPack: 'bold',
      camera: 'tiktok',
      camAmount: 86,
      beatSnap: true,
      fontWeightOverride: '900',
      letterSpacingDelta: -0.02,
      accentColor: '#ff1e42',
      textColor: '#ffffff',
      motif: 'none',
      customTag: '',
      verseFontRole: 'bold_display',
      chorusFontRole: 'bold_display',
      pools: {
        verse:  ['diag', 'tilt', 'zigzag'],
        pre:    ['rapid', 'scatter'],
        chorus: ['chaos', 'ransom', 'stamp', 'diag'],
        bridge: ['tilt', 'boxed'],
        fast:   ['rapid', 'scatter', 'stamp']
      },
      signatureChorusLayout: 'diag',
      transitions: {
        verse:  ['flashcut', 'skew', 'spin'],
        pre:    ['zoom', 'dash'],
        chorus: ['collide', 'flashcut', 'spin'],
        bridge: ['skew', 'drop'],
        drop:   ['collide']
      }
    }
  };

  function resolveSongArtDirection({ lines = [], audio = null, config = {} } = {}) {
    const eff = getEffectiveBpmAndZone({ lines, audio, config });
    const mood = detectSongMood({ lines, audio, config });
    const prof = (audio && audio.profile) || {};
    if (mood.id === 'guofeng') return SONG_ART_DIRECTIONS.guofeng_ink;
    // Map cleanly across the 4 Golden BPM Zones first!
    if (eff.zone && eff.zone.id === 'slow_ballad') {
      return prof.vibeId === 'acoustic_folk' ? SONG_ART_DIRECTIONS.narrative_film : SONG_ART_DIRECTIONS.calm_poetic;
    }
    if (eff.zone && eff.zone.id === 'fast_kinetic') {
      return SONG_ART_DIRECTIONS.fast_kinetic;
    }
    if (eff.zone && eff.zone.id === 'dance_pop') {
      return (prof.vibeId === 'rock_anthem' || prof.vibeId === 'hiphop_trap') ? SONG_ART_DIRECTIONS.street_bold : SONG_ART_DIRECTIONS.cyber_sport;
    }
    // mid_groove (90-105 BPM): Bento / Magazine / City Pop / Hip-Hop groove
    if (prof.vibeId === 'hiphop_trap') return SONG_ART_DIRECTIONS.street_bold;
    if (prof.vibeId === 'cinematic_ballad' || mood.id === 'calm') return SONG_ART_DIRECTIONS.narrative_film;
    return SONG_ART_DIRECTIONS.urban_editorial;
  }

  /**
   * Local Rhythm-Aware Cohesive Director (Locks the ENTIRE song into 1 unified Art Direction!)
   */
  function generateLocalRhythmBlueprint(brief, forcedDirection = null) {
    const fakeAudio = {
      synthetic: !(brief.song && brief.song.hasRealAudio),
      bpm: (brief.song && brief.song.bpm) || 118,
      profile: brief.song && brief.song.audioProfile
    };
    const dir = forcedDirection || resolveSongArtDirection({ lines: brief.lines || [], audio: fakeAudio, config: brief.currentTypography || {} });
    const isPortrait = brief.song && String(brief.song.aspectRatio || '').includes('9:16');

    let prevLay = '';
    const pickCohesive = (pool, seed) => {
      let arr = pool.slice();
      if (isPortrait) {
        const safe = arr.filter(x => !['ticker', 'storyboard'].includes(x));
        if (safe.length) arr = safe;
      }
      const fresh = arr.filter(x => x !== prevLay);
      const list = fresh.length ? fresh : arr;
      prevLay = list[seed % list.length];
      return prevLay;
    };

    // Track repeated chorus lines so identical hooks echo the exact same signature chorus layout!
    const chorusHookLayouts = new Map();
    const lines = [];
    for (const L of brief.lines) {
      if (L.isBreak || !L.text) continue;
      const e = L.rhythm ? L.rhythm.energyLevel : 'medium';
      const hasDrop = !!(L.rhythm && L.rhythm.hasDrop);
      const isFast = L.paceWps >= 3.4 || L.dur < 1.35;

      let secType = L.autoSection;
      if (!['verse', 'pre', 'chorus', 'bridge'].includes(secType)) secType = 'verse';
      const normKey = String(L.text || '').toLowerCase().replace(/[\s,.!?，。！？、]/g, '');

      let layout, transition, pacing, layerRole, fontRole, scale = 1.0, note = '';
      if (isFast) {
        layout = pickCohesive(dir.pools.fast, L.id);
        transition = dir.transitions.verse[L.id % dir.transitions.verse.length];
        pacing = dir.beatSnap ? 'snap' : 'normal';
        layerRole = 'hero_solo';
        fontRole = dir.chorusFontRole;
        note = `${dir.label}快句：同源快切卡拍，保持风格连贯`;
      } else if (hasDrop || secType === 'chorus' || e === 'climax') {
        if (L.isRepeatedChorus && chorusHookLayouts.has(normKey)) {
          layout = chorusHookLayouts.get(normKey);
          prevLay = layout;
        } else if (hasDrop || (L.isRepeatedChorus && !chorusHookLayouts.size)) {
          layout = dir.signatureChorusLayout;
          prevLay = layout;
          if (normKey) chorusHookLayouts.set(normKey, layout);
        } else {
          layout = pickCohesive(dir.pools.chorus, L.id);
          if (L.isRepeatedChorus && normKey) chorusHookLayouts.set(normKey, layout);
        }
        const trPool = hasDrop ? dir.transitions.drop : dir.transitions.chorus;
        transition = trPool[L.id % trPool.length];
        pacing = dir.beatSnap ? 'snap' : 'normal';
        layerRole = (layout === 'billboard' || layout === 'chapter_card' || layout === 'ripple' || layout === 'sprint') ? 'bg_emphasis' : 'standard';
        fontRole = dir.chorusFontRole;
        scale = hasDrop ? 1.12 : 1.06;
        note = hasDrop ? `${dir.label} Drop 高潮：核心招牌版式放大层级` : `${dir.label}副歌：延续同系招牌版式并强化爆词呼应`;
      } else if (secType === 'pre') {
        layout = pickCohesive(dir.pools.pre, L.id);
        transition = dir.transitions.pre[L.id % dir.transitions.pre.length];
        pacing = dir.beatSnap ? 'build' : 'normal';
        layerRole = 'standard';
        fontRole = dir.verseFontRole;
        note = `${dir.label}导歌蓄力：同系阶梯推进，平稳过渡到副歌`;
      } else if (secType === 'bridge' || e === 'quiet') {
        layout = pickCohesive(dir.pools.bridge, L.id);
        transition = dir.transitions.bridge[L.id % dir.transitions.bridge.length];
        pacing = 'float';
        layerRole = L.words.length <= 3 ? 'whisper_note' : 'standard';
        fontRole = dir.verseFontRole;
        scale = 0.94;
        note = `${dir.label}留白呼吸段：收缩体量留白，不跳脱全曲风格`;
      } else {
        layout = pickCohesive(dir.pools.verse, L.id);
        transition = dir.transitions.verse[L.id % dir.transitions.verse.length];
        pacing = dir.beatSnap ? 'normal' : 'float';
        layerRole = 'standard';
        fontRole = dir.verseFontRole;
        note = `${dir.label}主歌叙事：稳定节奏与同源构图，建立全曲基调`;
      }

      let heroWord = L.words[0] || '';
      for (const w of L.words) if (w.length > heroWord.length) heroWord = w;

      lines.push({
        id: L.id,
        secType,
        layout,
        transition,
        pacing,
        heroWord,
        layerRole,
        fontRole,
        scale,
        yOffset: 0,
        beatSnap: dir.beatSnap && (pacing === 'snap' || pacing === 'build'),
        directorNote: note
      });
    }

    const coreLayouts = [...new Set(lines.map(x => x.layout))];
    const coverPal = (brief.song && brief.song.coverPalette) || (brief.song && brief.song.audioProfile && brief.song.audioProfile.coverPalette) || null;
    const chosenAccent = (coverPal && coverPal.accentColor) ? coverPal.accentColor : dir.accentColor;
    const chosenText = (coverPal && coverPal.textColor) ? coverPal.textColor : dir.textColor;
    return normalizeBlueprint({
      schema: 'kinetic-lyrics-director-v1',
      songTitle: brief.song.title,
      bpm: brief.song.bpm,
      directorSummary: `全曲统一视觉方向：【${dir.label}】（${brief.song.bpm} BPM）· 精选 ${coreLayouts.length} 个同源核心版式与统一字体/色彩/图形语法${coverPal ? `（已融合专辑封面主色 ${chosenAccent}）` : ''}，以留白与层级拉开主副歌反差。`,
      global: {
        layout: dir.globalLayout,
        transition: dir.globalTransition,
        accentColor: chosenAccent,
        textColor: chosenText,
        fontPack: dir.fontPack,
        fontWeightOverride: dir.fontWeightOverride,
        letterSpacingDelta: dir.letterSpacingDelta,
        camera: dir.camera,
        camAmount: dir.camAmount,
        beatSnap: dir.beatSnap,
        customVisual: (dir.motif && dir.motif !== 'none') ? {
          motif: dir.motif,
          motifColor: chosenAccent,
          motifOpacity: 0.48,
          customTag: dir.customTag || ''
        } : null
      },
      lines
    });
  }

  // =========================================================================
  // Conversational Multi-Turn Co-Director + Audio & Typography Aesthetic Audit
  // =========================================================================

  const LAYOUT_ZH_ALIASES = [
    // Cinema Letterbox & Travel-Film Narrative layouts
    ['黑边静谧|黑边纯静|纯静黑边|黑边字幕', 'lb_still'],
    ['黑边轻跳|黑边逐词跳|黑边跳动|黑边律动', 'lb_hop'],
    ['黑边对位|黑边分镜|黑边左右', 'lb_stage'],
    ['黑边时码|黑边音轨|胶片音轨', 'lb_strip'],
    ['黑边高光|黑边弹跃|黑边节拍', 'lb_pulse'],
    ['角落批注|旅拍角落|画内角落', 'lb_corner'],
    ['日系竖排诗|画侧竖排|旅拍竖排', 'lb_vertical'],
    ['跨黑边|破框标题|破框|跨界黑边', 'lb_crossbar'],
    ['画内大留白|航拍留白|居中诗', 'lb_skyline'],
    ['上下黑边呼应|双黑边|上下呼应', 'lb_dualbar'],
    // New Sport / Narrative / Calm layouts
    ['HUD|遥测框|遥测|数据框', 'hud'],
    ['斜切疾驰|疾驰|冲刺斜切', 'sprint'],
    ['赛场跑马|跑马双带|双带跑马', 'ticker'],
    ['计分牌|翻牌|赛场快切', 'scoreboard'],
    ['惯性冲刺|冲刺阶|动量', 'momentum'],
    ['电影胶片字幕|电影字幕|胶片字幕|下三分之一', 'cinema_sub'],
    ['杂志边注|边注排版|边注', 'editorial_margin'],
    ['章节序幕|序幕卡|章节卡', 'chapter_card'],
    ['散文手记|手记|散文|日记', 'diary'],
    ['画幅双栏|双栏分镜|分镜', 'storyboard'],
    ['海平线呼吸|海平线', 'horizon'],
    ['薄雾散焦|薄雾|雾感', 'mist'],
    ['微风斜飘|斜飘|微风', 'drift'],
    ['角落低语|低语留白|低语', 'whisper'],
    ['水波涟漪|涟漪|水波', 'ripple'],
    // Existing 54 layouts
    ['海报底|海报|背景大字|巨字底', 'billboard'],
    ['阶梯错落|阶梯', 'stair'],
    ['堆叠|对齐块', 'stack'],
    ['单巨字|巨字主视觉|大字居中', 'hero'],
    ['极简居中|居中', 'center'],
    ['斜切残影|斜切', 'diag'],
    ['对角分屏|分屏', 'split'],
    ['网格矩阵|网格', 'grid'],
    ['等宽竖列|竖列|竖排', 'column'],
    ['横竖交错|交错', 'zigzag'],
    ['十字穿插|十字', 'cross'],
    ['四边环框|环框', 'frame'],
    ['彩虹弧线|弧线', 'arc'],
    ['金字塔', 'pyramid'],
    ['首字下沉', 'initial'],
    ['杂志封面', 'caps'],
    ['渐大爬升|爬升', 'climb'],
    ['波浪', 'wave'],
    ['上下夹心|夹心', 'sandwich'],
    ['螺旋', 'spiral'],
    ['三重回声|回声|残影', 'echo'],
    ['水面镜像|镜像', 'mirror'],
    ['巨型引号|引号', 'quote'],
    ['打字机', 'typewriter'],
    ['杂志头版|头版', 'headline'],
    ['双竖柱|竖柱', 'pillars'],
    ['拼贴|剪报', 'ransom'],
    ['中心环绕|环绕', 'ring'],
    ['色条擦除|色条', 'barreveal'],
    ['左右猛击|猛击', 'slamin'],
    ['巨字网格', 'giant'],
    ['线框聚焦|线框', 'boxed'],
    ['台阶色条', 'steps'],
    ['刊头下划线|刊头', 'editorial'],
    ['描边填色|填色带', 'band'],
    ['光标打字', 'typeon'],
    ['跑马灯|跑马', 'marquee'],
    ['阶梯渐强|渐强', 'crescendo'],
    ['荧光笔', 'highlighter'],
    ['章节', 'chapter'],
    ['说唱快切|快切', 'rapid'],
    ['印章|色块印章', 'stamp'],
    ['词流|流排', 'flow']
  ];

  /**
   * Pick best matching installed Windows font from systemFonts list (excluding ExtB/ExtG supplemental-only fonts)
   */
  function pickInstalledFont(systemFonts, candidates) {
    const list = (Array.isArray(systemFonts) ? systemFonts : []).filter(f => !/Ext[B-G]\b|Emoji|Symbol|Wingdings|Webdings/i.test(f.family || ''));
    for (const cand of candidates) {
      const exactHit = typeof cand === 'string'
        ? list.find(f => (f.family || '').toLowerCase() === cand.toLowerCase() || (f.zhName || '').toLowerCase() === cand.toLowerCase())
        : null;
      if (exactHit) return exactHit.family;
      const re = cand instanceof RegExp ? cand : new RegExp(cand, 'i');
      const hit = list.find(f => re.test(f.family || '') || re.test(f.zhName || '') || re.test(f.label || ''));
      if (hit) return hit.family;
    }
    return '';
  }

  /**
   * Match a user-mentioned font name in natural Chinese/English against installed systemFonts
   */
  function matchMentionedFont(msg, systemFonts) {
    const list = (Array.isArray(systemFonts) ? systemFonts : []).filter(f => !/Ext[B-G]\b|Emoji|Symbol/i.test(f.family || ''));
    const low = msg.toLowerCase();

    // 1. Direct exact/substring match on installed fonts (longest match wins)
    let best = null;
    for (const f of list) {
      const names = [f.zhName, f.family].filter(x => x && x.length >= 2);
      for (const nm of names) {
        if (low.includes(nm.toLowerCase())) {
          if (!best || nm.length > best.len) best = { family: f.family, label: f.zhName || f.family, len: nm.length };
        }
      }
    }
    if (best) return best;

    // 2. Semantic Chinese font category aliases -> pick best installed Windows font!
    const aliases = [
      { re: /楷体|手写|书法|毛笔|行楷|行书|古风字/, cands: ['KaiTi', 'STKaiti', 'STXingkai', 'FZShuTi', 'FangSong'] },
      { re: /仿宋|纤细|细宋|诗意/, cands: ['FangSong', 'STFangsong', 'DengXian Light', 'SimSun'] },
      { re: /思源宋|源宋|宋体|明体|复古宋|衬线字/, cands: ['Source Han Serif CN', 'Noto Serif CJK SC', 'STZhongsong', 'STSong', 'SimSun', 'NSimSun', 'Georgia'] },
      { re: /微软雅黑|雅黑/, cands: ['Microsoft YaHei', 'Microsoft YaHei UI'] },
      { re: /思源黑|源黑|现代黑|无衬线|黑体|哥特/, cands: ['Source Han Sans CN', 'Noto Sans CJK SC', 'Alibaba PuHuiTi', 'Microsoft YaHei', 'Microsoft YaHei UI', 'SimHei', 'DengXian'] },
      { re: /幼圆|圆体|可爱|圆润/, cands: ['YouYuan', 'STHupo', 'Microsoft YaHei UI'] },
      { re: /等线/, cands: ['DengXian', 'Microsoft YaHei UI'] },
      { re: /等宽|代码|机械|像素|mono/i, cands: ['Cascadia Code', 'Cascadia Mono', 'Consolas', 'JetBrains Mono', 'Courier New'] },
      { re: /超粗|冲击字|海报字|impact/i, cands: ['Impact', 'Segoe UI Black', 'Bahnschrift', 'STHupo', 'SimHei', 'Microsoft YaHei'] }
    ];
    for (const a of aliases) {
      if (a.re.test(msg)) {
        const fam = pickInstalledFont(list, a.cands) || a.cands[a.cands.length - 1];
        const hit = list.find(f => f.family === fam);
        return { family: fam, label: (hit && hit.zhName) || fam };
      }
    }
    return null;
  }

  /**
   * Deep Audio Recognition + Holistic 6-Dimension Typography Design Audit
   * Considers Layout + Transition/Motif + Camera + Font Pack/Installed Fonts + Palette + Custom Library!
   */
  function auditAudioAndTypography({ plan, lines, audio, config, systemFonts, customLibrary }) {
    const isRealAudio = !!(audio && !audio.synthetic);
    const effTempo = getEffectiveBpmAndZone({ lines: lines || [], audio, config });
    const baseSynthProf = (global.KLAudio && global.KLAudio.createSyntheticAudio)
      ? global.KLAudio.createSyntheticAudio(effTempo.bpm).profile
      : null;
    const prof = (audio && audio.profile && isRealAudio)
      ? { ...audio.profile, bpm: effTempo.bpm, bpmZone: effTempo.zone, bpmZoneId: effTempo.zone.id }
      : (baseSynthProf || {
          bpm: effTempo.bpm,
          bpmZone: effTempo.zone,
          bpmZoneId: effTempo.zone.id,
          vibeId: 'urban_pop',
          vibeLabel: effTempo.zone.label,
          tempoFeel: effTempo.zone.label,
          timbreDesc: '未载入真实音频',
          dynamicDesc: '按歌词流速估算',
          centroidHz: 1500,
          brightness: 0.45,
          bassRatio: 0.34,
          punchiness: 0.45,
          dynamicContrast: 0.35,
          kickCount: 0,
          dropCount: 0,
          dropTimes: [],
          recommendedFontPack: 'editorial',
          recommendedAccent: '#ff4d6d',
          recommendedCamera: 'follow',
          recommendedPreset: 'balanced',
          rationale: effTempo.zone.summary || ''
        });

    const mood = detectSongMood({ lines: lines || [], audio, config });
    const realLines = (plan && plan.lines ? plan.lines : []).filter(l => !l.isBreak && l.text);
    const isPortrait = config.width < config.height;
    const cjkRatio = realLines.length
      ? realLines.filter(l => /[\u4e00-\u9fa5]/.test(l.text)).length / realLines.length
      : 0.5;

    // Layout diversity & repetition check
    let consecutiveDup = 0;
    const usedLayouts = new Set();
    let longLines = 0;
    let bgLayers = 0;
    let heroSet = 0;
    for (let i = 0; i < realLines.length; i++) {
      const L = realLines[i];
      usedLayouts.add(L.layout);
      if (i > 0 && L.layout === realLines[i - 1].layout) consecutiveDup++;
      if ((L.text || '').length >= (isPortrait ? 14 : 24)) longLines++;
      if (L.layerRole === 'bg_emphasis' || (L.units && L.units.some(u => u.layerGroup === 'bg'))) bgLayers++;
      if (L.heroWord) heroSet++;
    }

    // Recommend real installed 4-role Windows fonts tailored to mood + audio vibe + CJK ratio!
    const recCustomFonts = {};
    if (mood.id === 'guofeng') {
      recCustomFonts.bold_display = pickInstalledFont(systemFonts, ['华文中宋', 'STZhongsong', '思源宋体', 'Source Han Serif', '宋体', 'SimSun']);
      recCustomFonts.editorial_serif = pickInstalledFont(systemFonts, ['华文楷体', '楷体', 'KaiTi', 'STKaiti', '华文中宋', 'STZhongsong']);
      recCustomFonts.clean_sans = pickInstalledFont(systemFonts, ['仿宋', 'FangSong', '楷体', 'KaiTi', '华文楷体', 'SimSun']);
      recCustomFonts.mono_code = pickInstalledFont(systemFonts, ['Cascadia Mono', 'Consolas', 'Courier New']);
    } else if (prof.vibeId === 'cinematic_ballad' || mood.id === 'calm') {
      recCustomFonts.editorial_serif = pickInstalledFont(systemFonts, ['思源宋体', 'Source Han Serif', '华文中宋', 'STZhongsong', '楷体', 'KaiTi', '宋体', 'SimSun']);
      recCustomFonts.clean_sans = pickInstalledFont(systemFonts, ['仿宋', 'FangSong', '等线', 'DengXian', '微软雅黑', 'Microsoft YaHei UI']);
      recCustomFonts.bold_display = pickInstalledFont(systemFonts, ['华文中宋', 'STZhongsong', '宋体', 'SimSun', 'Georgia']);
      recCustomFonts.mono_code = pickInstalledFont(systemFonts, ['Cascadia Mono', 'Consolas', 'Courier New']);
    } else if (prof.vibeId === 'cyber_edm' || prof.vibeId === 'hiphop_trap' || prof.vibeId === 'rock_anthem' || mood.id === 'hype') {
      recCustomFonts.bold_display = pickInstalledFont(systemFonts, ['Impact', 'Segoe UI Black', 'Bahnschrift', '黑体', 'SimHei', '微软雅黑', 'Microsoft YaHei']);
      recCustomFonts.clean_sans = pickInstalledFont(systemFonts, ['思源黑体', 'Source Han Sans', '微软雅黑', 'Microsoft YaHei', '黑体', 'SimHei']);
      recCustomFonts.editorial_serif = pickInstalledFont(systemFonts, ['Georgia', '华文中宋', 'STZhongsong', 'SimSun']);
      recCustomFonts.mono_code = pickInstalledFont(systemFonts, ['Cascadia Code', 'Consolas', 'Courier New']);
    } else {
      recCustomFonts.bold_display = pickInstalledFont(systemFonts, ['思源黑体 Heavy', 'Bahnschrift', 'Segoe UI Black', '黑体', '微软雅黑', 'Microsoft YaHei']);
      recCustomFonts.clean_sans = pickInstalledFont(systemFonts, ['思源黑体', 'Source Han Sans', '微软雅黑', 'Microsoft YaHei UI', '等线', 'DengXian']);
      recCustomFonts.editorial_serif = pickInstalledFont(systemFonts, ['思源宋体', 'Source Han Serif', '华文中宋', 'STZhongsong', '楷体', 'KaiTi', '宋体', 'SimSun', 'Georgia']);
      recCustomFonts.mono_code = pickInstalledFont(systemFonts, ['Cascadia Mono', 'Consolas', 'Courier New']);
    }

    // Holistic 6-dimension selection anchored to ONE unified Song Art Direction + AI Visual Speed Decision!
    const aiTempo = decideAiVisualTempo({ lines: lines || [], audio });
    const artDir = resolveSongArtDirection({ lines: lines || [], audio, config: { ...config, rhythmZone: 'auto', targetBpm: 0 } });
    const recLayout = artDir.globalLayout;
    const recTransition = artDir.globalTransition;
    const recFontPack = artDir.fontPack;
    const coverPal = (prof && prof.coverPalette) || null;
    const recAccent = (coverPal && coverPal.accentColor)
      ? coverPal.accentColor
      : ((artDir.id === 'guofeng_ink' || artDir.id === 'cyber_sport' || artDir.id === 'fast_kinetic')
          ? artDir.accentColor
          : (prof.recommendedAccent || artDir.accentColor));
    const recTextColor = (coverPal && coverPal.textColor) ? coverPal.textColor : artDir.textColor;
    const recCamera = artDir.camera;
    const recCamAmount = artDir.camAmount;
    const recBeatSnap = artDir.beatSnap;
    const recWeight = artDir.fontWeightOverride;
    const recSpacing = artDir.letterSpacingDelta;
    const recVisual = (artDir.motif && artDir.motif !== 'none') ? {
      motif: artDir.motif,
      motifColor: recAccent,
      motifOpacity: 0.48,
      customTag: artDir.customTag || ''
    } : null;

    const customLibTotal = customLibrary
      ? ((customLibrary.layouts || []).length + (customLibrary.effects || []).length + (customLibrary.cameras || []).length + (customLibrary.fontPacks || []).length + (customLibrary.stylePresets || []).length)
      : 0;

    // Build concrete unified 6-dimension optimization patch from the single locked Art Direction!
    const brief = buildRhythmBrief({
      lines: lines || [],
      meta: { title: (plan && plan.config && plan.config.title) || '' },
      config: { ...config, rhythmZone: 'auto', targetBpm: 0 },
      audio,
      userPrompt: '',
      customLibrary
    });
    const baseBp = generateLocalRhythmBlueprint(brief, artDir);
    const linePatches = baseBp.lines;
    const coreLayouts = [...new Set(linePatches.map(x => x.layout))];

    const issues = [];
    if (!isRealAudio) {
      issues.push(`当前未载入音频，AI 已按歌词停留时长与流速自主定速为 **${aiTempo.bpm} BPM**（载入本地音乐可叠加真实鼓点与 Drop 爆点识别）。`);
    }
    if (usedLayouts.size > 6) {
      issues.push(`当前画布混用了 **${usedLayouts.size} 种版式**，全曲风格偏散；已为你收敛锁定为 **【${artDir.label}】** 的 **${coreLayouts.length} 个同源核心版式**（\`${coreLayouts.join(' / ')}\`），确保整首歌大方向高度统一！`);
    }
    if (isPortrait && longLines > 0) {
      issues.push(`当前为 **9:16 竖屏**，检测到 **${longLines} 句较长歌词**，建议收紧字号至 92%~96% 防止贴边拥挤。`);
    }
    if (bgLayers < Math.max(1, Math.floor(realLines.length * 0.2))) {
      issues.push('底层「背景大字」层次偏少，已统一将副歌高潮句升级为底层大字层，进剪映可直接插人物抠像穿行其中。');
    }
    if (cjkRatio >= 0.4 && (!config.customFonts || !config.customFonts.editorial_serif)) {
      issues.push(`本曲含中文歌词（占比 ${Math.round(cjkRatio * 100)}%），已全曲统一指定为你电脑已装的中文质感字体（**${recCustomFonts.editorial_serif || '华文中宋/宋体'}** + **${recCustomFonts.bold_display || '微软雅黑粗体'}**）。`);
    }
    if (!config.customVisual || !config.customVisual.motif || config.customVisual.motif === 'none') {
      issues.push(`已全曲统一叠加专属视觉母题 \`${recVisual.motif}\`，建立整首歌一致的视觉记忆点。`);
    }

    const zoneRec = GOLDEN_BPM_RECIPES[aiTempo.zoneId] || GOLDEN_BPM_RECIPES.mid_groove;
    const patch = {
      global: {
        rhythmZone: 'auto',
        targetBpm: 0,
        layout: recLayout,
        transition: recTransition,
        camera: recCamera,
        camAmount: recCamAmount,
        beatSnap: recBeatSnap,
        chaos: zoneRec.chaos,
        fontPack: recFontPack,
        fontWeightOverride: recWeight,
        accentColor: recAccent,
        textColor: recTextColor,
        fontScale: isPortrait && longLines > 2 ? Math.min(0.94, zoneRec.fontScale) : zoneRec.fontScale,
        letterSpacingDelta: recSpacing,
        glowStrength: zoneRec.glowStrength,
        strokeWidth: zoneRec.strokeWidth,
        shadowStrength: zoneRec.shadowStrength,
        customFonts: recCustomFonts,
        customVisual: recVisual
      },
      lines: linePatches
    };

    return {
      isRealAudio,
      aiTempo,
      mood,
      artDir,
      coreLayouts,
      profile: prof,
      customLibTotal,
      metrics: {
        lineCount: realLines.length,
        uniqueLayouts: usedLayouts.size,
        consecutiveDup,
        longLines,
        bgLayers,
        heroSet,
        cjkRatio: Number(cjkRatio.toFixed(2))
      },
      issues,
      recommendedFonts: recCustomFonts,
      patch
    };
  }

  /**
   * Normalize a partial or full conversational patch safely
   */
  function normalizeChatPatch(rawPatch) {
    if (!rawPatch || typeof rawPatch !== 'object') return null;
    const out = {};
    if (rawPatch.global && typeof rawPatch.global === 'object') {
      const g = rawPatch.global;
      const cg = {};
      if (g.rhythmZone && VALID_RHYTHM_ZONES.has(String(g.rhythmZone))) cg.rhythmZone = String(g.rhythmZone);
      if (g.targetBpm != null && Number.isFinite(Number(g.targetBpm))) {
        const tb = Math.round(Number(g.targetBpm));
        cg.targetBpm = tb <= 0 ? 0 : Math.max(55, Math.min(210, tb));
      }
      if (g.layout && VALID_GLOBAL_LAYOUTS.has(String(g.layout).toLowerCase())) cg.layout = String(g.layout).toLowerCase();
      if (g.transition && VALID_GLOBAL_TRANSITIONS.has(String(g.transition).toLowerCase())) cg.transition = String(g.transition).toLowerCase();
      if (/^#[0-9a-f]{6}$/i.test(String(g.accentColor || ''))) cg.accentColor = g.accentColor;
      if (/^#[0-9a-f]{6}$/i.test(String(g.textColor || ''))) cg.textColor = g.textColor;
      if (VALID_FONT_PACKS.has(g.fontPack)) cg.fontPack = g.fontPack;
      if (VALID_CAMERAS.has(g.camera)) cg.camera = g.camera;
      if (Number.isFinite(Number(g.camAmount))) cg.camAmount = Math.max(0, Math.min(100, Math.round(Number(g.camAmount))));
      if (typeof g.beatSnap === 'boolean') cg.beatSnap = g.beatSnap;
      if (typeof g.chorusBg === 'boolean') cg.chorusBg = g.chorusBg;
      if (typeof g.safeVerticalUI === 'boolean') cg.safeVerticalUI = g.safeVerticalUI;
      if (Number.isFinite(Number(g.fontScale))) cg.fontScale = Math.max(0.6, Math.min(1.5, Number(g.fontScale)));
      if (Number.isFinite(Number(g.chaos))) cg.chaos = Math.max(0, Math.min(1, Number(g.chaos)));
      if (Number.isFinite(Number(g.letterSpacingDelta))) cg.letterSpacingDelta = Math.max(-0.18, Math.min(0.50, Number(g.letterSpacingDelta)));
      if (Number.isFinite(Number(g.glowStrength))) cg.glowStrength = Math.max(0, Math.min(2.5, Number(g.glowStrength)));
      if (Number.isFinite(Number(g.strokeWidth))) cg.strokeWidth = Math.max(0, Math.min(12, Number(g.strokeWidth)));
      if (Number.isFinite(Number(g.shadowStrength))) cg.shadowStrength = Math.max(0, Math.min(2.5, Number(g.shadowStrength)));
      if (g.fontWeightOverride && ['auto', '300', '400', '600', '700', '800', '900'].includes(String(g.fontWeightOverride))) {
        cg.fontWeightOverride = String(g.fontWeightOverride);
      }
      if (g.customFonts && typeof g.customFonts === 'object') {
        const cf = {};
        for (const k of ['bold_display', 'clean_sans', 'editorial_serif', 'mono_code']) {
          if (typeof g.customFonts[k] === 'string') cf[k] = g.customFonts[k].trim();
        }
        if (Object.keys(cf).length) cg.customFonts = cf;
      }
      if (g.customVisual === null) {
        cg.customVisual = null;
      } else if (g.customVisual && typeof g.customVisual === 'object') {
        const cv = normalizeCustomVisual(g.customVisual);
        if (cv) cg.customVisual = cv;
      }
      if (Object.keys(cg).length) out.global = cg;
    }

    if (Array.isArray(rawPatch.lines) && rawPatch.lines.length) {
      const cleanLines = [];
      for (const item of rawPatch.lines) {
        if (!item || item.id == null) continue;
        const cl = { id: Number(item.id) };
        if (['verse', 'pre', 'chorus', 'bridge'].includes(item.secType)) cl.secType = item.secType;
        if (item.layout && (item.layout === 'auto' || VALID_LAYOUTS.has(String(item.layout).toLowerCase()))) cl.layout = String(item.layout).toLowerCase();
        if (item.transition && (item.transition === 'auto' || VALID_TRANSITIONS.has(String(item.transition).toLowerCase()))) cl.transition = String(item.transition).toLowerCase();
        if (VALID_PACING.has(item.pacing)) cl.pacing = item.pacing;
        if (typeof item.heroWord === 'string') cl.heroWord = item.heroWord.trim();
        if (VALID_LAYER_ROLES.has(item.layerRole)) cl.layerRole = item.layerRole;
        if (VALID_FONT_ROLES.has(item.fontRole)) cl.fontRole = item.fontRole;
        if (typeof item.fontFamily === 'string') cl.fontFamily = item.fontFamily.trim();
        if (Number.isFinite(Number(item.scale))) cl.scale = Math.max(0.6, Math.min(1.5, Number(item.scale)));
        if (Number.isFinite(Number(item.yOffset))) cl.yOffset = Math.max(-0.35, Math.min(0.35, Number(item.yOffset)));
        if (/^#[0-9a-f]{6}$/i.test(String(item.accent || ''))) cl.accent = item.accent;
        if (typeof item.beatSnap === 'boolean') cl.beatSnap = item.beatSnap;
        if (typeof item.directorNote === 'string') cl.directorNote = item.directorNote.trim();
        if (item.customVisual === null) cl.customVisual = null;
        else if (item.customVisual && typeof item.customVisual === 'object') {
          const lcv = normalizeCustomVisual(item.customVisual);
          if (lcv) cl.customVisual = lcv;
        }
        cleanLines.push(cl);
      }
      if (cleanLines.length) out.lines = cleanLines;
    }
    return (out.global || out.lines) ? out : null;
  }

  /**
   * Built-in Instant Conversational Co-Director (works offline with ZERO API key!)
   */
  function runLocalChatTurn({ userMessage, plan, lines, audio, config, systemFonts, customLibrary }) {
    const msg = String(userMessage || '').trim();
    const realLines = (plan && plan.lines ? plan.lines : []).filter(l => !l.isBreak && l.text);

    // 1. Audio recognition, AI visual tempo decision & holistic 6-dimension layout aesthetic audit intent
    if (/识别音频|识别当前歌曲|分析音频|分析节奏|视觉速度|自定速度|自己决定|自主决定|自动定速|怎么更好看|排版建议|诊断|帮我看看|整体优化|重新编舞|听歌|全方位设计/i.test(msg) && !/第\s*\d+\s*句/.test(msg)) {
      const audit = auditAudioAndTypography({ plan, lines, audio, config, systemFonts, customLibrary });
      const p = audit.profile;
      const g = audit.patch.global;
      const dropStr = p.dropTimes && p.dropTimes.length ? p.dropTimes.map(t => `${t}s`).join(' / ') : '无明显突跃';
      const rf = audit.recommendedFonts;
      const fontSummary = [
        rf.bold_display ? `爆词「${rf.bold_display}」` : '',
        rf.clean_sans ? `主词「${rf.clean_sans}」` : '',
        rf.editorial_serif ? `衬线「${rf.editorial_serif}」` : ''
      ].filter(Boolean).join(' + ');

      const replyParts = [
        `### 🎧 音频识别 & AI 视觉速度决策`,
        `- **🎼 AI 自定视觉速度**：${audit.aiTempo ? audit.aiTempo.reason : `**${p.bpm} BPM** · ${p.tempoFeel}`}`,
        `- **曲风与动态**：${p.vibeLabel}；${p.timbreDesc}；${p.dynamicDesc}（Drop 爆点：${dropStr}）`,
        ``,
        `### 🎨 排版诊断（共 ${audit.metrics.lineCount} 句 · 已用 ${audit.metrics.uniqueLayouts} 种版式）`,
        ...(audit.issues.length ? audit.issues.map(x => `- ${x}`) : ['- 当前版式分布较均衡，已在此基础上进行 6 维度全方位升级！']),
        ``,
        `### ✨ 全方位 6 维统筹方案（全曲统一方向：**${audit.artDir.label}**）`,
        `- **📐 排版与层级（高度统一）**：全曲收敛至 **${audit.coreLayouts.length} 个同源核心版式**（\`${audit.coreLayouts.join(' / ')}\`），重复副歌自动呼应同款招牌版式，靠留白与底层大字拉开起伏`,
        `- **✨ 特效与原创图形**：同源转场族 \`${g.transition}\` + 贯穿全曲的视觉母题 \`${g.customVisual ? g.customVisual.motif : 'none'}\``,
        `- **📷 虚拟运镜**：\`${g.camera}\`（强度 ${g.camAmount}% · 节拍卡点 ${g.beatSnap ? '开' : '关'}）`,
        `- **🔤 字体风格组合**：\`${g.fontPack}\` + ${fontSummary || '本机匹配字体'}（字距 ${g.letterSpacingDelta >= 0 ? '+' : ''}${Math.round(g.letterSpacingDelta * 100)}%）`,
        `- **🎨 色彩氛围**：全曲统一强调色 \`${g.accentColor}\` · 主字 \`${g.textColor}\`${audit.customLibTotal > 0 ? `\n- **⭐ 自定义收藏库**：检测到你已收藏 ${audit.customLibTotal} 项组件，应用后也可点下方「💾 存入组件库 / 蓝图」把这套新方案拆解收藏！` : '\n- 💡 应用后可点击下方 **「💾 存入组件库 / 蓝图」**，自由勾选存入新排版、特效、运镜、字体组合或完整蓝图！'}`
      ];

      return {
        reply: replyParts.join('\n'),
        changesSummary: [
          `🤖 视觉速度:${audit.aiTempo ? audit.aiTempo.bpm : p.bpm} BPM`,
          `📐 排版:${g.layout} (${audit.patch.lines.length}句)`,
          `✨ 特效:${g.transition} + ${g.customVisual ? g.customVisual.motif : '无图形'}`,
          `📷 运镜:${g.camera} ${g.camAmount}%`,
          `🔤 字体:${g.fontPack}`,
          `🎨 ${g.accentColor}`
        ],
        patch: normalizeChatPatch(audit.patch),
        suggestions: [
          '把衬线字体换成楷体，更有文艺感',
          '副歌爆发再狠一点，多加背景大字层',
          '加上水墨笔刷或黑胶律动原创氛围图形',
          '配色改成冰蓝赛博风格'
        ]
      };
    }

    // 2. Iterative natural-language editing (Fonts, Style, Colors, Pacing, Camera, Single-Line!)
    const gPatch = {};
    const linePatchesMap = new Map();
    const addLinePatch = (id, kv) => {
      const prev = linePatchesMap.get(id) || { id };
      linePatchesMap.set(id, { ...prev, ...kv });
    };
    const notes = [];
    const badges = [];

    // Check targeted line reference (e.g. "第3句", "第三句", "第一句", "最后一句")
    let targetLine = null;
    const cnNum = { '一': 1, '二': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10 };
    const mLineNum = msg.match(/第\s*(\d+|[一二两三四五六七八九十])\s*[句行]/);
    if (mLineNum && realLines.length) {
      const idx = /^\d+$/.test(mLineNum[1]) ? Number(mLineNum[1]) - 1 : (cnNum[mLineNum[1]] || 1) - 1;
      if (idx >= 0 && idx < realLines.length) targetLine = realLines[idx];
    } else if (/最后一句|尾句/.test(msg) && realLines.length) {
      targetLine = realLines[realLines.length - 1];
    } else if (/开场|首句/.test(msg) && realLines.length) {
      targetLine = realLines[0];
    }

    // 0. Explicit BPM or Golden BPM Rhythm Zone intent in natural chat!
    const mExplicitBpm = msg.match(/(\d{2,3})\s*(?:bpm|拍)/i);
    if (/ai自己决定|ai决定|自动决定|自动节奏|自动识别节奏|按歌曲原本(?:节奏|bpm)|你(?:来|自己)?(?:定|选)(?:视觉)?(?:速度|节奏)/i.test(msg)) {
      const aiT = decideAiVisualTempo({ lines: lines || [], audio });
      const rec = GOLDEN_BPM_RECIPES[aiT.zoneId] || GOLDEN_BPM_RECIPES.mid_groove;
      Object.assign(gPatch, {
        rhythmZone: 'auto',
        targetBpm: 0,
        layout: rec.layout,
        transition: rec.transition,
        fontPack: rec.fontPack,
        camera: rec.camera,
        camAmount: rec.camAmount,
        chaos: rec.chaos,
        beatSnap: rec.beatSnap,
        fontScale: rec.fontScale,
        fontWeightOverride: rec.fontWeightOverride,
        letterSpacingDelta: rec.letterSpacingDelta,
        glowStrength: rec.glowStrength,
        strokeWidth: rec.strokeWidth,
        shadowStrength: rec.shadowStrength,
        accentColor: rec.accentColor,
        textColor: rec.textColor,
        customVisual: { ...rec.customVisual, customTag: `${rec.customVisual.customTag.split('·')[0].trim()} · ${aiT.bpm} BPM` }
      });
      notes.push(`**🤖 已交由 AI 自主定速**：${aiT.reason}。`);
      badges.push(`🤖 AI定速 ${aiT.bpm} BPM`);
    } else if (mExplicitBpm || /慢板|日系竖排|lo-?fi|70.*85|中速律动|city\s*pop|bento|杂志网格|90.*105|标准舞曲|house|120.*128|极速|术力口|vocaloid|dnb|drum.*bass|日系摇滚|140.*175|满屏飞词/i.test(msg)) {
      const numBpm = mExplicitBpm ? Math.max(60, Math.min(190, Number(mExplicitBpm[1]))) : 0;
      let zoneId = 'mid_groove';
      if (numBpm) {
        zoneId = numBpm <= 87 ? 'slow_ballad' : numBpm <= 114 ? 'mid_groove' : numBpm <= 136 ? 'dance_pop' : 'fast_kinetic';
      } else if (/慢板|日系竖排|lo-?fi|70.*85/i.test(msg)) zoneId = 'slow_ballad';
      else if (/极速|术力口|vocaloid|dnb|drum.*bass|日系摇滚|140.*175|满屏飞词/i.test(msg)) zoneId = 'fast_kinetic';
      else if (/标准舞曲|house|120.*128/i.test(msg)) zoneId = 'dance_pop';
      else zoneId = 'mid_groove';

      const rec = GOLDEN_BPM_RECIPES[zoneId];
      const useBpm = numBpm || rec.bpm;
      Object.assign(gPatch, {
        rhythmZone: zoneId,
        targetBpm: useBpm,
        layout: rec.layout,
        transition: rec.transition,
        fontPack: rec.fontPack,
        camera: rec.camera,
        camAmount: rec.camAmount,
        chaos: rec.chaos,
        beatSnap: rec.beatSnap,
        fontScale: rec.fontScale,
        fontWeightOverride: rec.fontWeightOverride,
        letterSpacingDelta: rec.letterSpacingDelta,
        glowStrength: rec.glowStrength,
        strokeWidth: rec.strokeWidth,
        shadowStrength: rec.shadowStrength,
        accentColor: rec.accentColor,
        textColor: rec.textColor,
        customVisual: (rec.customVisual && rec.customVisual.motif && rec.customVisual.motif !== 'none')
          ? { ...rec.customVisual, customTag: rec.customVisual.customTag ? `${rec.customVisual.customTag.split('·')[0].trim()} · ${useBpm} BPM` : '' }
          : null
      });
      if (/日系竖排|竖排/.test(msg)) {
        gPatch.layout = 'column';
      }
      notes.push(`已切换到 **${rec.label}**（设定视觉节奏 **${useBpm} BPM**），同步匹配对应字号留白、动效语法、运镜与质感！`);
      badges.push(`🎼 ${useBpm} BPM · ${zoneId}`);
    }

    // 0.6. Explicit border / visual motif removal or toggle commands
    if (/(不要|去掉|去除|取消|关闭|删掉|移除|隐藏).*(边框|外框|框线|画框|黑边|装饰|网格|标签|水印|图形)|纯净歌词|无边框/.test(msg)) {
      gPatch.customVisual = null;
      notes.push('已 **关闭全屏装饰外框与角标**，保持画面纯净无边框（也可随时在左侧「画面装饰图形」自由开关）。');
      badges.push('✨ 无边框纯净');
    } else if (/加.*电影黑边|上下黑边/.test(msg)) {
      gPatch.customVisual = { motif: 'cinema_bars', motifColor: gPatch.accentColor || config.accentColor || '#e8c07d', motifOpacity: 0.55, customTag: '' };
      notes.push('已开启 **🎬 电影上下黑边** 装饰层。');
      badges.push('🎬 电影黑边');
    } else if (/加.*星尘|加.*粒子/.test(msg)) {
      gPatch.customVisual = { motif: 'star_dust', motifColor: gPatch.accentColor || config.accentColor || '#e8c07d', motifOpacity: 0.55, customTag: '' };
      notes.push('已开启 **✨ 星尘微光粒子** 背景氛围。');
      badges.push('✨ 星尘微光');
    } else if (/加.*水墨|水墨晕染/.test(msg)) {
      gPatch.customVisual = { motif: 'ink_brush', motifColor: gPatch.accentColor || config.accentColor || '#e05252', motifOpacity: 0.52, customTag: '' };
      notes.push('已开启 **🖌️ 国风水墨晕染** 背景氛围。');
      badges.push('🖌️ 水墨晕染');
    } else if (/加.*频谱|加.*音律/.test(msg)) {
      gPatch.customVisual = { motif: 'hud_telemetry', motifColor: gPatch.accentColor || config.accentColor || '#22d3ee', motifOpacity: 0.52, customTag: '' };
      notes.push('已开启 **📊 底部音律频谱** 装饰层。');
      badges.push('📊 音律频谱');
    } else if (/加.*外框|加.*边框|加.*杂志网格/.test(msg)) {
      gPatch.customVisual = { motif: 'editorial_grid', motifColor: gPatch.accentColor || config.accentColor || '#ff4d6d', motifOpacity: 0.42, customTag: '' };
      notes.push('已开启 **📐 杂志四角外框** 装饰层。');
      badges.push('📐 杂志外框');
    }

    // A. Style packs (match explicit style intent without colliding with role names like "文艺衬线")
    if (/下方黑边|底部黑边|纯下黑边|黑边叙事|黑边旅拍|旅拍黑边|旅拍模板|黑边歌词|电影黑边排版|黑边.*(可跳可静|纯静|轻跳|弹跃)/.test(msg)) {
      const wantStillOnly = /纯静|静止|不要跳|稳态|只静/.test(msg) && !/可跳可静/.test(msg);
      const wantHopOnly = /全程跳|全跳|一直跳|都要跳/.test(msg) && !/可跳可静/.test(msg);
      const wantBottomOnly = /仅限下黑边|只放.*下.*黑边|纯下黑边|不要进画面|别进画面/.test(msg);
      gPatch.layout = wantStillOnly ? 'lb_still' : (wantHopOnly ? 'lb_hop' : (wantBottomOnly ? 'auto_letterbox_bar' : 'auto_letterbox'));
      gPatch.transition = wantStillOnly ? 'letterbox_still' : (wantHopOnly ? 'letterbox_hop' : 'letterbox_auto');
      gPatch.fontPack = 'narrative';
      gPatch.camera = 'off';
      gPatch.camAmount = 18;
      gPatch.chorusBg = false;
      gPatch.beatSnap = !wantStillOnly;
      gPatch.accentColor = gPatch.accentColor || '#e8c07d';
      gPatch.textColor = gPatch.textColor || '#f5f0e6';
      gPatch.letterSpacingDelta = 0.05;
      const serif = pickInstalledFont(systemFonts, ['思源宋体', 'Source Han Serif CN', '华文中宋', 'STZhongsong', '宋体', 'STSong', 'SimSun', 'Georgia']);
      gPatch.customFonts = { ...(gPatch.customFonts || {}), editorial_serif: serif || 'STZhongsong' };
      notes.push(wantStillOnly
        ? '已切换为 **🎞️ 电影黑边旅拍·纯静稳态**（0 位移电影字距舒展 / 逆光拉焦 / 静现淡入）。'
        : wantHopOnly
          ? '已切换为 **🎞️ 电影黑边旅拍·灵动轻跳**（逐词轻跳 / 节拍弹跃 / 35mm 快门切 / 浮浪流光）。'
          : wantBottomOnly
            ? '已切换为 **🎞️ 纯下黑边叙事（0 侵入正片）**：全部歌词严格锁定在 2.35:1 / 2.39:1 下方黑边内，可跳可静！'
            : '已切换为 **🎞️ 黑边旅拍叙事（黑边+画内 · 10版式 × 10动效）**：融合下黑边字幕与热门旅拍的「画内角落批注 / 画侧日系竖排 / 跨黑边破框 / 画内大留白 / 上下黑边呼应」，搭配字距舒展、遮罩升起、快门帧切、同向甩镜与逐词浮浪流光！');
      badges.push(wantStillOnly ? '🎞️ 黑边纯静' : wantHopOnly ? '🎞️ 黑边轻跳' : (wantBottomOnly ? '🎞️ 纯下黑边' : '✈️ 黑边旅拍·黑边+画内'));
    } else if (/运动风|跑步|健身|竞技|体育|户外运动|耐克|Nike|Strava|HUD风格/i.test(msg)) {
      gPatch.layout = 'auto_sport';
      gPatch.transition = 'sport';
      gPatch.fontPack = 'sport';
      gPatch.camera = 'sport';
      gPatch.camAmount = 72;
      gPatch.beatSnap = true;
      gPatch.accentColor = gPatch.accentColor || '#c8ff00';
      gPatch.letterSpacingDelta = -0.01;
      notes.push('切换为 **🏃 运动动感风**（HUD 遥测框 / 斜切疾驰 / 赛场跑马双带 / 计分牌快切 / 惯性冲刺），配抽帧定格与疾驰拉影特效 + 荧光运动黄绿强调色！');
      badges.push('🏃 运动动感风');
    } else if (/叙事风|叙事感|故事感|纪录片|电影字幕|人文|独白|散文/.test(msg)) {
      gPatch.layout = 'auto_narrative';
      gPatch.transition = 'narrative';
      gPatch.fontPack = 'narrative';
      gPatch.camera = 'subtle';
      gPatch.camAmount = 30;
      gPatch.beatSnap = false;
      gPatch.accentColor = gPatch.accentColor || '#e8c07d';
      gPatch.letterSpacingDelta = 0.06;
      const serif = pickInstalledFont(systemFonts, ['思源宋体', 'Source Han Serif CN', '华文中宋', 'STZhongsong', '宋体', 'STSong', 'SimSun', 'Georgia']);
      gPatch.customFonts = { ...(gPatch.customFonts || {}), editorial_serif: serif || 'STZhongsong' };
      notes.push('切换为 **🎬 叙事电影风**（电影胶片字幕 / 杂志边注 / 章节序幕卡 / 散文手记 / 画幅双栏分镜），配胶片帘幕渐显、镜头拉焦与逐字柔现！');
      badges.push('🎬 叙事电影风');
    } else if (/平缓|舒缓|治愈|柔缓|温柔|安静|薄雾|微风|氛围感|松弛/.test(msg)) {
      gPatch.layout = 'auto_calm';
      gPatch.transition = 'calm';
      gPatch.fontPack = 'cinema';
      gPatch.camera = 'breathe';
      gPatch.camAmount = 28;
      gPatch.beatSnap = false;
      gPatch.accentColor = gPatch.accentColor || '#93c5fd';
      gPatch.letterSpacingDelta = 0.08;
      notes.push('切换为 **☁️ 平缓治愈风**（海平线呼吸 / 薄雾散焦 / 微风斜飘 / 角落低语 / 水波涟漪），配薄雾柔焦、微风飘入与平缓呼吸推镜（自动抑制生硬震动）！');
      badges.push('☁️ 平缓治愈风');
    } else if (/国风|古风|水墨|诗意|宋楷/.test(msg)) {
      gPatch.fontPack = 'guofeng';
      gPatch.accentColor = gPatch.accentColor || '#d97757';
      gPatch.letterSpacingDelta = 0.06;
      const kai = pickInstalledFont(systemFonts, ['华文楷体', '楷体', 'KaiTi', 'STKaiti', '华文中宋', 'STZhongsong']);
      const song = pickInstalledFont(systemFonts, ['华文中宋', 'STZhongsong', '宋体', 'STSong', 'SimSun']);
      gPatch.customFonts = { ...(gPatch.customFonts || {}), bold_display: song || 'STZhongsong', editorial_serif: kai || 'KaiTi', clean_sans: kai || 'KaiTi' };
      notes.push('切换为 **国风宋楷雅致** 字体体系，适当拉宽字距增加书法留白感，并配暖朱砂强调色。');
      badges.push('🔤 国风宋楷');
    } else if (/赛博|科技|未来|冷感|电音/.test(msg)) {
      gPatch.fontPack = 'cyber';
      gPatch.accentColor = gPatch.accentColor || '#00e5ff';
      gPatch.camera = 'tiktok';
      gPatch.camAmount = 74;
      notes.push('切换为 **赛博冷感机械** 风格：硬朗等宽/无衬线 + 冰蓝霓虹强调色 + 卡点运镜。');
      badges.push('⚡ 赛博冷感');
    } else if (/电影感|文艺感|文艺风|胶片|高级衬线/.test(msg)) {
      gPatch.fontPack = 'cinema';
      gPatch.accentColor = gPatch.accentColor || '#e8c07d';
      gPatch.camera = 'subtle';
      gPatch.camAmount = 38;
      gPatch.letterSpacingDelta = 0.05;
      const serif = pickInstalledFont(systemFonts, ['思源宋体', 'Source Han Serif CN', '华文中宋', 'STZhongsong', '宋体', 'STSong', 'SimSun', 'Georgia']);
      gPatch.customFonts = { ...(gPatch.customFonts || {}), editorial_serif: serif || 'SimSun', bold_display: serif || 'STZhongsong' };
      notes.push('调整为 **电影文艺衬线** 质感：用衬线体搭配暖金强调色与克制慢推运镜。');
      badges.push('🎬 电影文艺');
    } else if (/极简|高级感|杂志风|克制/.test(msg)) {
      gPatch.fontPack = 'minimal';
      gPatch.camera = 'follow';
      gPatch.camAmount = 42;
      gPatch.letterSpacingDelta = 0.05;
      notes.push('切换为 **极简无衬线高级** 视觉，收紧视觉噪音、拉宽字距留出呼吸空间。');
      badges.push('✨ 极简高级');
    } else if (/说唱|嘻哈|街头|潮酷|霸气/.test(msg)) {
      gPatch.fontPack = 'bold';
      gPatch.accentColor = gPatch.accentColor || '#ff5722';
      gPatch.camera = 'tiktok';
      gPatch.camAmount = 80;
      notes.push('切换为 **街头强冲击** 粗体体系 + 烈焰橙红强调色 + 强卡点运镜。');
      badges.push('🔥 街头冲击');
    }

    // Specific clause-by-clause font swaps (supports multi-role commands like "主词换微软雅黑，文艺衬线换楷体"!)
    const clauses = msg.split(/[，,。；;、\n]+/).map(s => s.trim()).filter(Boolean);
    for (const clause of clauses) {
      if (!/换|改|用|字体|字形|宋体|楷体|黑体|仿宋|雅黑|等线|幼圆|等宽|思源|站酷|impact|georgia|consolas|bahnschrift/i.test(clause)) continue;
      const hitFont = matchMentionedFont(clause, systemFonts);
      if (!hitFont) continue;

      if (targetLine && clauses.length <= 2) {
        addLinePatch(targetLine.id, { fontFamily: hitFont.family, directorNote: `对话指定字体：${hitFont.label}` });
        notes.push(`已将第 **${realLines.indexOf(targetLine) + 1} 句**「${targetLine.text}」单独指定为 **${hitFont.label}**。`);
        badges.push(`🔤 第${realLines.indexOf(targetLine) + 1}句→${hitFont.label}`);
      } else {
        const cf = { ...(gPatch.customFonts || {}) };
        let rolesHit = [];
        if (/重点|爆词|大字|标题|副歌/.test(clause)) { cf.bold_display = hitFont.family; rolesHit.push('冲击爆词'); }
        if (/主词|正文|主字|常规/.test(clause)) { cf.clean_sans = hitFont.family; rolesHit.push('常规主词'); }
        if (/衬线|抒情|文艺|斜体/.test(clause)) { cf.editorial_serif = hitFont.family; rolesHit.push('文艺衬线'); }
        if (/角标|等宽|小字|和声/.test(clause)) { cf.mono_code = hitFont.family; rolesHit.push('等宽角标'); }
        if (!rolesHit.length) {
          if (/kai|song|fang|serif|楷|宋|仿/i.test(hitFont.family + hitFont.label)) {
            cf.editorial_serif = hitFont.family;
            cf.clean_sans = hitFont.family;
            rolesHit = ['常规主词', '文艺衬线'];
          } else if (/mono|consolas|code|courier/i.test(hitFont.family)) {
            cf.mono_code = hitFont.family;
            rolesHit = ['等宽角标'];
          } else {
            cf.bold_display = hitFont.family;
            cf.clean_sans = hitFont.family;
            rolesHit = ['冲击爆词', '常规主词'];
          }
        }
        gPatch.customFonts = cf;
        notes.push(`已匹配本机字体 **${hitFont.label}** → **${rolesHit.join(' / ')}**。`);
        badges.push(`🔤 ${rolesHit.join('+')}→${hitFont.label}`);
      }
    }

    // B. Color palette mentions
    const hexMatch = msg.match(/#[0-9a-f]{6}\b/i);
    const audioCoverPal = (audio && audio.profile && audio.profile.coverPalette) || null;
    if (hexMatch) {
      gPatch.accentColor = hexMatch[0].toLowerCase();
      notes.push(`已将全局强调色设为 \`${gPatch.accentColor}\`。`);
      badges.push(`🎨 ${gPatch.accentColor}`);
    } else if (/封面.*(配色|主色|颜色|色彩)|拾取封面|专辑封面色/.test(msg)) {
      if (audioCoverPal && audioCoverPal.accentColor) {
        gPatch.accentColor = audioCoverPal.accentColor;
        gPatch.textColor = audioCoverPal.textColor || '#f4f1ea';
        notes.push(`已应用歌曲专辑封面主色：强调色 \`${gPatch.accentColor}\` / 主字色 \`${gPatch.textColor}\`。`);
        badges.push(`🎨 封面主色 ${gPatch.accentColor}`);
      } else {
        notes.push('当前载入的音频文件未检测到内置专辑封面图片，你可以直接拖入带封面的 `.flac` / `.mp3` / `.m4a` 文件。');
      }
    } else if (/冰蓝|青蓝|青色|赛博蓝|电光蓝/.test(msg)) {
      gPatch.accentColor = '#00e5ff'; notes.push('强调色已切换为电光冰蓝 `#00e5ff`。'); badges.push('🎨 冰蓝');
    } else if (/霓虹粉|玫红|粉红|桃红/.test(msg)) {
      gPatch.accentColor = '#ff4d6d'; notes.push('强调色已切换为霓虹玫粉 `#ff4d6d`。'); badges.push('🎨 霓虹粉');
    } else if (/鎏金|金色|暖金|琥珀|香槟/.test(msg)) {
      gPatch.accentColor = '#f5c469'; notes.push('强调色已切换为电影暖金 `#f5c469`。'); badges.push('🎨 暖金');
    } else if (/暗紫|梦幻紫|紫色|霓虹紫/.test(msg)) {
      gPatch.accentColor = '#a855f7'; notes.push('强调色已切换为霓虹暗紫 `#a855f7`。'); badges.push('🎨 霓虹紫');
    } else if (/荧光绿|青绿|毒液绿|薄荷绿/.test(msg)) {
      gPatch.accentColor = '#34d399'; notes.push('强调色已切换为薄荷荧光绿 `#34d399`。'); badges.push('🎨 荧光绿');
    } else if (/中国红|烈焰红|正红|血红/.test(msg)) {
      gPatch.accentColor = '#ef4444'; notes.push('强调色已切换为烈焰红 `#ef4444`。'); badges.push('🎨 烈焰红');
    } else if (/黑白|纯白|极简白/.test(msg)) {
      gPatch.accentColor = '#ffffff'; gPatch.textColor = '#e5e7eb'; notes.push('切换为高冷黑白极简配色。'); badges.push('🎨 极简黑白');
    }

    // C. Font size & letter spacing
    if (/字号.*(大|放|醒目)|放大一点|大一点|更大/.test(msg) && !targetLine) {
      const mPct = msg.match(/(\d{2,3})\s*%/);
      const cur = config.fontScale || 1.0;
      gPatch.fontScale = mPct ? Math.max(0.6, Math.min(1.45, Number(mPct[1]) > 50 ? Number(mPct[1]) / 100 : cur + Number(mPct[1]) / 100)) : Math.min(1.4, Number((cur + 0.12).toFixed(2)));
      notes.push(`全局字号缩放调整为 **${Math.round(gPatch.fontScale * 100)}%**，画面冲击力更强。`);
      badges.push(`🔠 字号 ${Math.round(gPatch.fontScale * 100)}%`);
    } else if (/字号.*(小|缩|精致)|小一点|更小/.test(msg) && !targetLine) {
      const cur = config.fontScale || 1.0;
      gPatch.fontScale = Math.max(0.68, Number((cur - 0.10).toFixed(2)));
      notes.push(`全局字号收缩至 **${Math.round(gPatch.fontScale * 100)}%**，留白更精致。`);
      badges.push(`🔠 字号 ${Math.round(gPatch.fontScale * 100)}%`);
    }
    if (/字距.*(宽|拉|大|疏|呼吸)/.test(msg)) {
      gPatch.letterSpacingDelta = Math.min(0.22, Number(((config.letterSpacingDelta || 0) + 0.06).toFixed(2)));
      notes.push(`已加宽全局字距（+${Math.round(gPatch.letterSpacingDelta * 100)}%），增强杂志呼吸感。`);
      badges.push('↔️ 宽字距');
    } else if (/字距.*(紧|窄|密|缩)/.test(msg)) {
      gPatch.letterSpacingDelta = Math.max(-0.04, Number(((config.letterSpacingDelta || 0) - 0.03).toFixed(2)));
      notes.push('已收紧字距，让粗体词块更有凝聚力。');
      badges.push('↔️ 紧字距');
    }

    // D. Pacing, Chorus explosion, Verse breathing, Camera, Layering, Portrait
    if (/副歌.*(炸|猛|爆发|卡点|强|狠)|卡点更狠|更有冲击/.test(msg)) {
      const chPool = ['billboard', 'hero', 'slamin', 'diag', 'band', 'stamp'];
      let cnt = 0;
      for (const L of realLines) {
        if (L.chorus || L.secType === 'chorus') {
          addLinePatch(L.id, {
            layout: chPool[cnt % chPool.length],
            transition: cnt % 2 === 0 ? 'collide' : 'slam',
            pacing: 'snap',
            beatSnap: true,
            scale: 1.12,
            layerRole: (cnt % 2 === 0) ? 'bg_emphasis' : 'hero_solo',
            directorNote: '副歌强爆发：踩重鼓切入并强化视觉落差'
          });
          cnt++;
        }
      }
      gPatch.beatSnap = true;
      gPatch.camAmount = Math.min(95, (config.camAmount || 55) + 18);
      notes.push(`已将 **${cnt} 句副歌** 升级为「重鼓强卡点 + 巨字撞击/斜切爆发」，并提高卡点运镜强度至 ${gPatch.camAmount}%。`);
      badges.push(`🔥 副歌爆发×${cnt}句`);
    }

    if (/主歌.*(慢|留白|柔和|克制|呼吸|轻)|不要太乱/.test(msg)) {
      const vPool = ['center', 'flow', 'quote', 'mirror', 'typewriter'];
      let cnt = 0;
      for (const L of realLines) {
        if (!L.chorus && L.secType !== 'chorus') {
          addLinePatch(L.id, {
            layout: vPool[cnt % vPool.length],
            transition: cnt % 2 === 0 ? 'fade' : 'rise',
            pacing: 'float',
            scale: 0.94,
            directorNote: '主歌克制留白：慢漂浮入场，为副歌爆发蓄势'
          });
          cnt++;
        }
      }
      notes.push(`已将 **${cnt} 句主歌** 切换为克制留白版式与抒情慢漂浮速率，主副歌反差更高级。`);
      badges.push(`☁️ 主歌留白×${cnt}句`);
    }

    if (/抠像|背景大字|人物穿行|层关系|分层/.test(msg)) {
      const bgPool = ['billboard', 'diag', 'echo', 'initial', 'chapter'];
      let cnt = 0;
      for (const L of realLines) {
        if (L.chorus || L.secType === 'chorus' || (L.words && L.words.length <= 4)) {
          addLinePatch(L.id, {
            layout: bgPool[cnt % bgPool.length],
            layerRole: 'bg_emphasis',
            directorNote: '背景巨字层：进剪映可直接在上方插入人物抠像'
          });
          cnt++;
        }
      }
      notes.push(`已为 **${cnt} 句核心歌词** 开启「底层背景巨字」层级（导出剪映时会自动归入【底层-背景大字】轨，直接把人物抠像拖到它上面即可做出穿行效果！）。`);
      badges.push(`📐 背景大字层×${cnt}句`);
    }

    if (/竖屏|抖音|防遮挡|安全区/.test(msg)) {
      gPatch.safeVerticalUI = true;
      gPatch.fontScale = Math.min(config.fontScale || 1.0, 0.95);
      const vertPool = ['stack', 'stair', 'hero', 'column', 'crescendo', 'stamp'];
      let cnt = 0;
      for (const L of realLines) {
        if ((L.text || '').length >= 10) {
          addLinePatch(L.id, { layout: vertPool[cnt % vertPool.length], yOffset: -0.05 });
          cnt++;
        }
      }
      notes.push(`已开启 **9:16 竖屏抖音防遮挡安全区**，并将 ${cnt} 句较长歌词微上移并改为竖屏友好版式。`);
      badges.push('📱 竖屏防遮挡');
    }

    if (/关.*运镜|不要运镜|静态构图/.test(msg)) {
      gPatch.camera = 'off'; gPatch.camAmount = 0;
      notes.push('已关闭虚拟摄像机运镜，保持稳重静态构图。');
      badges.push('📷 关闭运镜');
    } else if (/运镜.*(猛|大|强|动感)|卡点运镜/.test(msg)) {
      gPatch.camera = 'tiktok'; gPatch.camAmount = 82;
      notes.push('已切换为高动感卡点运镜（强度 82%）。');
      badges.push('📷 强卡点运镜');
    } else if (/运镜.*(轻|柔|慢|小)/.test(msg)) {
      gPatch.camera = 'subtle'; gPatch.camAmount = 32;
      notes.push('已调低为轻柔电影微动运镜（强度 32%）。');
      badges.push('📷 轻柔运镜');
    }

    // D2. Custom Visual Motifs (8 bespoke procedural visual motifs!)
    const motifAliases = [
      [/电影黑边|宽画幅|电影边框|cinema_bars/i, 'cinema_bars', '电影宽画幅黑边'],
      [/黑胶|唱片|音波环|vinyl_pulse/i, 'vinyl_pulse', '黑胶脉动环'],
      [/水墨|笔刷|墨迹|ink_brush/i, 'ink_brush', '水墨笔刷'],
      [/霓虹地平线|网格地平线|蒸汽波|neon_horizon/i, 'neon_horizon', '霓虹地平线'],
      [/杂志网格|装帧线|editorial_grid/i, 'editorial_grid', '杂志装帧网格'],
      [/歌词回声|残影装饰|lyric_echo/i, 'lyric_echo', '歌词回声光带'],
      [/HUD|遥测|准星|hud_telemetry/i, 'hud_telemetry', 'HUD 遥测框'],
      [/星尘|星光|粒子|萤火|star_dust/i, 'star_dust', '星尘微粒']
    ];
    if (/去掉.*图形|关闭.*图形|不要.*装饰|清除.*特效图形/.test(msg)) {
      if (targetLine) addLinePatch(targetLine.id, { customVisual: null });
      else gPatch.customVisual = null;
      notes.push('已关闭原创画布装饰图形，回归纯净字体画面。');
      badges.push('✨ 关闭图形');
    } else {
      for (const [re, motifId, zh] of motifAliases) {
        if (re.test(msg)) {
          const cv = { motif: motifId, motifColor: gPatch.accentColor || config.accentColor || '#ff4d6d', motifOpacity: 0.65 };
          if (targetLine) {
            addLinePatch(targetLine.id, { customVisual: cv });
            notes.push(`已为第 **${realLines.indexOf(targetLine) + 1} 句** 叠加原创氛围图形「**${zh}**」。`);
          } else {
            gPatch.customVisual = cv;
            notes.push(`已为全局叠加原创氛围图形「**${zh}**」（支持 GPU 导出与剪映叠加）。`);
          }
          badges.push(`✨ 图形:${zh}`);
          break;
        }
      }
    }

    // E. Single-line specific layout / heroWord / scale / layer changes
    if (targetLine) {
      const idx1 = realLines.indexOf(targetLine) + 1;
      for (const [pat, lay] of LAYOUT_ZH_ALIASES) {
        if (new RegExp(pat).test(msg)) {
          addLinePatch(targetLine.id, { layout: lay, directorNote: `对话指定版式：${lay}` });
          notes.push(`第 **${idx1} 句** 版式已锁定为 \`${lay}\`。`);
          badges.push(`📐 第${idx1}句→${lay}`);
          break;
        }
      }
      const mHero = msg.match(/(?:爆词|重点词|强调词)(?:设为|改为|用|是)?\s*[「“"']?([^\s，。,！!？」”"']+)[」”"']?/);
      if (mHero && mHero[1]) {
        addLinePatch(targetLine.id, { heroWord: mHero[1] });
        notes.push(`第 **${idx1} 句** 重点爆词已设为「**${mHero[1]}**」。`);
        badges.push(`⭐ 第${idx1}句爆词:${mHero[1]}`);
      }
      if (/放大|大一点|更大/.test(msg)) {
        addLinePatch(targetLine.id, { scale: 1.24 });
        notes.push(`第 **${idx1} 句** 字号已单独放大至 124%。`);
        badges.push(`🔠 第${idx1}句 124%`);
      } else if (/缩小|小一点/.test(msg)) {
        addLinePatch(targetLine.id, { scale: 0.84 });
        notes.push(`第 **${idx1} 句** 字号已收缩至 84%。`);
        badges.push(`🔠 第${idx1}句 84%`);
      }
      if (/背景大字|底层/.test(msg)) {
        addLinePatch(targetLine.id, { layerRole: 'bg_emphasis', layout: 'billboard' });
        notes.push(`第 **${idx1} 句** 已设为「底层背景大字」角色。`);
      } else if (/置顶|顶层|爆词层/.test(msg)) {
        addLinePatch(targetLine.id, { layerRole: 'hero_solo' });
        notes.push(`第 **${idx1} 句** 已推至「顶层爆词」角色。`);
      } else if (/角标|轻语/.test(msg)) {
        addLinePatch(targetLine.id, { layerRole: 'whisper_note' });
        notes.push(`第 **${idx1} 句** 已设为「角标轻语」角色。`);
      }
    }

    const patch = normalizeChatPatch({
      global: Object.keys(gPatch).length ? gPatch : undefined,
      lines: linePatchesMap.size ? [...linePatchesMap.values()] : undefined
    });

    if (!patch) {
      // Friendly conversational guidance + offer immediate audio/layout diagnosis
      return {
        reply: [
          `我听到了你的想法：「${msg}」。你可以直接这样跟我聊，我会立刻改好并同步到左侧预览：`,
          `- **🤖 让 AI 自主定速排版**：发「由 AI 自己决定最合适的视觉速度与排版」`,
          `- **🔤 直接改字体**：发「主词换成微软雅黑，衬线换成楷体」或「换成国风宋楷 / 电影文艺字体」`,
          `- **🔥 调节奏与分层**：发「主歌留白慢一点，副歌爆发更狠，多加背景大字方便剪映插抠像」`,
          `- **🎯 精修单句**：发「第 3 句换成阶梯错落，字号放大一点，爆词设为心跳」`,
          ``,
          `如果想让我本人（**Antigravity**）做更深度的逐句创意编舞，可以把聊天框顶部切到 **「🤝 Antigravity 实时对话」** 哦！`
        ].join('\n'),
        changesSummary: [],
        patch: null,
        suggestions: [
          '由 AI 自己决定最合适的视觉速度与排版',
          '主词换成微软雅黑，文艺衬线换成楷体',
          '主歌留白慢一点，副歌爆发更狠',
          '给我一套电影文艺感的高级配色与字体'
        ]
      };
    }

    return {
      reply: `好的，已经按你的要求调好这一版：\n\n${notes.map(n => `- ${n}`).join('\n')}\n\n左侧画布已同步更新，看看手感合不合心意？不满意随时继续说，也可以点「↩️ 撤销」回到上一版。`,
      changesSummary: badges,
      patch,
      suggestions: [
        '再帮我看看整体排版还有哪里可以更高级',
        '把重点爆词字体换成 Impact / 超粗黑体',
        '副歌多加底层背景大字，方便剪映插抠像',
        '配色换鎏金电影感试试'
      ]
    };
  }

  /**
   * Stateful Multi-Turn Gemini 4 Interactions API Chat (`previous_interaction_id`)
   */
  function getChatTurnJsonSchema() {
    return {
      type: 'object',
      properties: {
        reply: { type: 'string' },
        changesSummary: { type: 'array', items: { type: 'string' } },
        suggestions: { type: 'array', items: { type: 'string' } },
        patch: {
          type: 'object',
          properties: {
            global: {
              type: 'object',
              properties: {
                rhythmZone: { type: 'string', enum: ['auto', 'slow_ballad', 'mid_groove', 'dance_pop', 'fast_kinetic'] },
                targetBpm: { type: 'integer' },
                layout: { type: 'string' },
                transition: { type: 'string' },
                accentColor: { type: 'string' },
                textColor: { type: 'string' },
                fontPack: { type: 'string', enum: ['editorial', 'sport', 'narrative', 'cinema', 'bold', 'guofeng', 'cyber', 'minimal'] },
                camera: { type: 'string', enum: ['auto', 'sport', 'breathe', 'follow', 'tiktok', 'subtle', 'off'] },
                camAmount: { type: 'integer' },
                beatSnap: { type: 'boolean' },
                fontScale: { type: 'number' },
                letterSpacingDelta: { type: 'number' },
                fontWeightOverride: { type: 'string' },
                customVisual: {
                  type: 'object',
                  properties: {
                    motif: { type: 'string', enum: ['none', 'cinema_bars', 'vinyl_pulse', 'ink_brush', 'neon_horizon', 'editorial_grid', 'lyric_echo', 'hud_telemetry', 'star_dust'] },
                    motifColor: { type: 'string' },
                    motifOpacity: { type: 'number' },
                    customTag: { type: 'string' }
                  }
                },
                customFonts: {
                  type: 'object',
                  properties: {
                    bold_display: { type: 'string' },
                    clean_sans: { type: 'string' },
                    editorial_serif: { type: 'string' },
                    mono_code: { type: 'string' }
                  }
                }
              }
            },
            lines: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'integer' },
                  secType: { type: 'string', enum: ['verse', 'pre', 'chorus', 'bridge'] },
                  layout: { type: 'string' },
                  transition: { type: 'string' },
                  pacing: { type: 'string', enum: ['snap', 'normal', 'float', 'build'] },
                  heroWord: { type: 'string' },
                  layerRole: { type: 'string', enum: ['bg_emphasis', 'standard', 'hero_solo', 'whisper_note'] },
                  fontRole: { type: 'string', enum: ['auto', 'bold_display', 'editorial_serif', 'clean_sans', 'mono_code'] },
                  fontFamily: { type: 'string' },
                  scale: { type: 'number' },
                  yOffset: { type: 'number' },
                  accent: { type: 'string' },
                  beatSnap: { type: 'boolean' },
                  directorNote: { type: 'string' }
                },
                required: ['id']
              }
            }
          }
        }
      },
      required: ['reply', 'changesSummary', 'suggestions']
    };
  }

  async function requestGeminiChatTurn({ apiKey, baseUrl, model, userMessage, previousInteractionId, brief, systemFonts, audioBase64, audioMimeType }) {
    if (!apiKey || !apiKey.trim()) throw new Error('请先输入 Gemini API Key');
    const chosenModel = model || 'gemini-4-hydrogen';
    const fontListSample = (systemFonts || []).slice(0, 60).map(f => f.family + (f.zhName && f.zhName !== f.family ? `(${f.zhName})` : '')).join(', ');

    const inputParts = [];
    if (!previousInteractionId) {
      inputParts.push({
        type: 'text',
        text: [
          '这是本次协同会话的歌曲数据包与用户本机可用字体列表，请结合音频（如有）与歌词停留时长，**先由你（AI）自主决定最适合本曲的视觉速度（global.rhythmZone + global.targetBpm，不要盲从原始音频 BPM 数值）**，再以自然对话口吻向用户说明你的选速理由与排版设计思路，并在 patch 中返回具体可执行的参数修改（仅填写需要修改的字段，未改动行无需重复输出）：',
          `用户本机可用字体示例：${fontListSample || 'Microsoft YaHei, SimSun, KaiTi, Impact, Georgia, Consolas'}`,
          `歌曲数据包：${JSON.stringify(brief)}`,
          `用户本轮要求：${userMessage}`
        ].join('\n\n')
      });
      if (audioBase64) {
        inputParts.push({ type: 'audio', data: audioBase64, mime_type: audioMimeType || 'audio/wav' });
      }
    } else {
      inputParts.push({ type: 'text', text: `用户本轮追问/修改要求：${userMessage}\n请直接以对话口吻回复并在 patch 中给出增量修改（如有）。` });
    }

    const payload = {
      model: chosenModel,
      system_instruction: buildDirectorSystemInstruction() + '\n\n你现在处于多轮对话式协同模式：请用自然、有审美品味的中文在 reply 中解释你自主决定的视觉速度（为何选慢板/中速/舞曲/极速）与排版设计思路，在 patch 中给出精准修改（含 global.rhythmZone / global.targetBpm 与 customFonts / fontFamily），并在 suggestions 中给出 3 条下一步可聊的建议。',
      input: inputParts,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: getChatTurnJsonSchema()
      }
    };
    if (previousInteractionId) payload.previous_interaction_id = previousInteractionId;

    const targetEndpoint = (baseUrl && baseUrl.trim())
      ? baseUrl.trim().replace(/\/+$/, '')
      : 'https://generativelanguage.googleapis.com/v1/interactions';

    let rawResp;
    try {
      const r = await fetch('/api/ai-direct', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: targetEndpoint, apiKey: apiKey.trim(), payload })
      });
      if (r.status === 404) throw new Error('NO_BRIDGE');
      const data = await r.json();
      if (!data.ok) throw new Error(data.error || ('HTTP ' + data.status));
      rawResp = JSON.parse(data.body);
    } catch (err) {
      if (err.message !== 'NO_BRIDGE') throw err;
      const r = await fetch(targetEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey.trim() },
        body: JSON.stringify(payload)
      });
      if (!r.ok) throw new Error(`Gemini API 错误 (${r.status}): ${(await r.text()).slice(0, 220)}`);
      rawResp = await r.json();
    }

    let outputText = '';
    if (rawResp && Array.isArray(rawResp.steps)) {
      for (let i = rawResp.steps.length - 1; i >= 0; i--) {
        const step = rawResp.steps[i];
        if (step && step.type === 'model_output' && Array.isArray(step.content)) {
          outputText = step.content.filter(c => c && c.type === 'text' && c.text).map(c => c.text).join('');
          if (outputText) break;
        }
      }
    } else if (rawResp && typeof rawResp.output_text === 'string') {
      outputText = rawResp.output_text;
    }
    if (!outputText) throw new Error('Gemini 未返回有效对话数据');

    const fenced = outputText.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const parsed = JSON.parse(fenced ? fenced[1].trim() : outputText.trim());
    return {
      interactionId: rawResp.id || previousInteractionId || null,
      reply: String(parsed.reply || '已按要求更新方案。'),
      changesSummary: Array.isArray(parsed.changesSummary) ? parsed.changesSummary : [],
      suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions : [],
      patch: normalizeChatPatch(parsed.patch)
    };
  }

  /**
   * Direct Gemini 4 Multimodal Audio -> Synced LRC Lyrics Transcription
   * Listens directly to compact 12kHz WAV audio and returns timestamped [mm:ss.xx] LRC!
   */
  async function requestGeminiAudioTranscribeLrc({ apiKey, baseUrl, model, audioBase64, audioMimeType, durationSec, hintTitle, hintArtist }) {
    if (!apiKey || !apiKey.trim()) throw new Error('请先在「💎 Gemini 4」模式中填入 Gemini API Key');
    if (!audioBase64) throw new Error('当前没有可供听歌识别的音频数据');
    const chosenModel = model || 'gemini-4-hydrogen';

    const schema = {
      type: 'object',
      properties: {
        title: { type: 'string' },
        artist: { type: 'string' },
        language: { type: 'string' },
        lines: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              t: { type: 'number', description: 'Line start time in seconds' },
              text: { type: 'string', description: 'Exact sung lyric text for this line' }
            },
            required: ['t', 'text']
          }
        }
      },
      required: ['lines']
    };

    const payload = {
      model: chosenModel,
      system_instruction: '你是专业音乐听译与 LRC 歌词打轴师。请仔细聆听提供的歌曲音频，逐句准确听写出演唱的歌词文本（保留中英文原语言，不要编造没唱出来的句子），并给出每一句人声开唱时的精确时间（秒，保留两位小数）。严格按 JSON Schema 输出。',
      input: [
        {
          type: 'text',
          text: `请听写这首歌的歌词并逐句打时间轴（总时长约 ${Number(durationSec || 0).toFixed(1)} 秒${hintTitle ? '，参考歌名：' + hintTitle : ''}${hintArtist ? '，参考歌手：' + hintArtist : ''}）。`
        },
        {
          type: 'audio',
          data: audioBase64,
          mime_type: audioMimeType || 'audio/wav'
        }
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema
      }
    };

    const targetEndpoint = (baseUrl && baseUrl.trim())
      ? baseUrl.trim().replace(/\/+$/, '')
      : 'https://generativelanguage.googleapis.com/v1/interactions';

    let rawResp;
    try {
      const r = await fetch('/api/ai-direct', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: targetEndpoint, apiKey: apiKey.trim(), payload })
      });
      if (r.status === 404) throw new Error('NO_BRIDGE');
      const data = await r.json();
      if (!data.ok) throw new Error(data.error || ('HTTP ' + data.status));
      rawResp = JSON.parse(data.body);
    } catch (err) {
      if (err.message !== 'NO_BRIDGE') throw err;
      const r = await fetch(targetEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey.trim() },
        body: JSON.stringify(payload)
      });
      if (!r.ok) throw new Error(`Gemini API 错误 (${r.status}): ${(await r.text()).slice(0, 220)}`);
      rawResp = await r.json();
    }

    let outputText = '';
    if (rawResp && Array.isArray(rawResp.steps)) {
      for (let i = rawResp.steps.length - 1; i >= 0; i--) {
        const step = rawResp.steps[i];
        if (step && step.type === 'model_output' && Array.isArray(step.content)) {
          outputText = step.content.filter(c => c && c.type === 'text' && c.text).map(c => c.text).join('');
          if (outputText) break;
        }
      }
    } else if (rawResp && typeof rawResp.output_text === 'string') {
      outputText = rawResp.output_text;
    }
    if (!outputText) throw new Error('Gemini 未返回有效的听写结果');

    const fenced = outputText.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const parsed = JSON.parse(fenced ? fenced[1].trim() : outputText.trim());
    const lines = (Array.isArray(parsed.lines) ? parsed.lines : [])
      .filter(l => l && typeof l.text === 'string' && l.text.trim())
      .sort((a, b) => Number(a.t || 0) - Number(b.t || 0));
    if (!lines.length) throw new Error('未从音频中识别到有效人声歌词');

    const fmtTag = sec => {
      const s = Math.max(0, Number(sec) || 0);
      const m = Math.floor(s / 60);
      const r = s - m * 60;
      return `[${String(m).padStart(2, '0')}:${r < 10 ? '0' : ''}${r.toFixed(2)}]`;
    };
    const lrcLines = [];
    if (parsed.title || hintTitle) lrcLines.push(`[ti:${parsed.title || hintTitle}]`);
    if (parsed.artist || hintArtist) lrcLines.push(`[ar:${parsed.artist || hintArtist}]`);
    for (const l of lines) lrcLines.push(`${fmtTag(l.t)}${l.text.trim()}`);
    return {
      title: parsed.title || hintTitle || '',
      artist: parsed.artist || hintArtist || '',
      lineCount: lines.length,
      lrcText: lrcLines.join('\n')
    };
  }

  /**
   * Detect song mood from real audio BPM/energy/vibe + lyric cues so shuffle ALWAYS stays harmonious!
   */
  function detectSongMood({ lines = [], audio = null, config = {} } = {}) {
    const prof = (audio && audio.profile) || null;
    const isReal = !!(audio && !audio.synthetic && prof);
    const eff = getEffectiveBpmAndZone({ lines, audio, config });
    const bpm = eff.bpm;
    const zone = eff.zone;
    const allText = (lines || []).filter(l => l && l.text).map(l => l.text).join(' ');
    const guofengHits = (allText.match(/烟雨|江湖|长安|青衫|红尘|素颜|明月|孤城|江南|竹林|天涯|纸伞|灯火|清风|桃花|醉卧|古道|青山|沧海|琵琶/g) || []).length;
    if (guofengHits >= 2) {
      return { id: 'guofeng', label: '国风诗意', bpm, zone, isReal };
    }
    if (zone && zone.id === 'slow_ballad') {
      return { id: 'calm', label: '慢板抒情', bpm, zone, isReal };
    }
    if (zone && (zone.id === 'dance_pop' || zone.id === 'fast_kinetic')) {
      return { id: 'hype', label: zone.id === 'fast_kinetic' ? '极速狂飙' : '舞曲卡点', bpm, zone, isReal };
    }
    if (isReal) {
      const vibe = String(prof.vibeId || '');
      const punch = Number(prof.punchiness || 0.45);
      const drops = Number(prof.dropCount || 0);
      if (vibe.includes('ballad') || vibe.includes('calm') || vibe.includes('acoustic')) {
        return { id: 'calm', label: '慢板抒情', bpm, zone, isReal };
      }
      if (vibe.includes('hiphop') || vibe.includes('trap') || vibe.includes('rock') || (punch >= 0.62 && drops >= 2)) {
        return { id: 'hype', label: '街头律动', bpm, zone, isReal };
      }
      return { id: 'pop_narrative', label: '中速律动', bpm, zone, isReal };
    }
    return { id: 'pop_narrative', label: '中速律动', bpm, zone, isReal: false };
  }

  const MOOD_SHUFFLE_POOLS = {
    calm: {
      layouts: ['auto_calm', 'auto_narrative'],
      transitions: ['calm', 'narrative', 'smooth'],
      recipes: [
        { name: '薄雾治愈 · 暖米金', fontPack: 'cinema',    accentColor: '#f6ad55', textColor: '#f7f3eb', camera: 'breathe', camAmount: 28, layout: 'auto_calm',      transition: 'calm',      chaos: 0.05, beatSnap: false, letterSpacingDelta: 0.08 },
        { name: '胶片叙事 · 琥珀灰', fontPack: 'narrative', accentColor: '#e2a36b', textColor: '#f4f1ea', camera: 'subtle',  camAmount: 30, layout: 'auto_narrative', transition: 'narrative', chaos: 0.06, beatSnap: false, letterSpacingDelta: 0.06 },
        { name: '月色清冷 · 冰蓝白', fontPack: 'minimal',   accentColor: '#7dd3fc', textColor: '#f1f5f9', camera: 'breathe', camAmount: 24, layout: 'auto_calm',      transition: 'smooth',    chaos: 0.04, beatSnap: false, letterSpacingDelta: 0.07 },
        { name: '柔光晚风 · 玫瑰粉', fontPack: 'cinema',    accentColor: '#fda4af', textColor: '#faf5f0', camera: 'breathe', camAmount: 32, layout: 'auto_narrative', transition: 'calm',      chaos: 0.08, beatSnap: false, letterSpacingDelta: 0.05 }
      ]
    },
    guofeng: {
      layouts: ['auto_narrative', 'auto_calm'],
      transitions: ['narrative', 'calm', 'smooth'],
      recipes: [
        { name: '国风朱砂 · 宋楷雅致', fontPack: 'guofeng',   accentColor: '#e05252', textColor: '#f5efe6', camera: 'breathe', camAmount: 30, layout: 'auto_narrative', transition: 'narrative', chaos: 0.06, beatSnap: false, letterSpacingDelta: 0.08 },
        { name: '烟雨青瓷 · 淡墨青',   fontPack: 'guofeng',   accentColor: '#5eead4', textColor: '#f3f1ea', camera: 'breathe', camAmount: 26, layout: 'auto_calm',      transition: 'calm',      chaos: 0.05, beatSnap: false, letterSpacingDelta: 0.09 },
        { name: '长安鎏金 · 电影衬线', fontPack: 'cinema',    accentColor: '#fbbf24', textColor: '#faf4e8', camera: 'subtle',  camAmount: 32, layout: 'auto_narrative', transition: 'narrative', chaos: 0.08, beatSnap: false, letterSpacingDelta: 0.06 }
      ]
    },
    pop_narrative: {
      layouts: ['auto', 'auto_narrative', 'auto_calm'],
      transitions: ['mixed', 'narrative', 'smooth'],
      recipes: [
        { name: '都市杂志 · 霓虹玫红', fontPack: 'editorial', accentColor: '#ff4d6d', textColor: '#f4f1ea', camera: 'auto',    camAmount: 52, layout: 'auto',           transition: 'mixed',     chaos: 0.32, beatSnap: true,  letterSpacingDelta: 0.00 },
        { name: '胶片故事 · 暖橙电影', fontPack: 'narrative', accentColor: '#fb923c', textColor: '#f7f3eb', camera: 'subtle',  camAmount: 36, layout: 'auto_narrative', transition: 'narrative', chaos: 0.14, beatSnap: true,  letterSpacingDelta: 0.05 },
        { name: '极简高级 · 电光青蓝', fontPack: 'minimal',   accentColor: '#22d3ee', textColor: '#f8fafc', camera: 'follow',  camAmount: 42, layout: 'auto',           transition: 'smooth',    chaos: 0.20, beatSnap: true,  letterSpacingDelta: 0.04 },
        { name: '氛围爵士 · 紫罗兰金', fontPack: 'cinema',    accentColor: '#c084fc', textColor: '#f5f3ff', camera: 'auto',    camAmount: 45, layout: 'auto_narrative', transition: 'mixed',     chaos: 0.24, beatSnap: true,  letterSpacingDelta: 0.03 }
      ]
    },
    hype: {
      layouts: ['auto_sport', 'auto'],
      transitions: ['sport', 'energetic', 'mixed'],
      recipes: [
        { name: '运动冲刺 · 荧光酸柠', fontPack: 'sport',     accentColor: '#bef264', textColor: '#ffffff', camera: 'sport',   camAmount: 74, layout: 'auto_sport',     transition: 'sport',     chaos: 0.35, beatSnap: true,  letterSpacingDelta: -0.01 },
        { name: '街头爆点 · 烈焰绯红', fontPack: 'bold',      accentColor: '#ff3b5c', textColor: '#ffffff', camera: 'tiktok',  camAmount: 78, layout: 'auto',           transition: 'energetic', chaos: 0.58, beatSnap: true,  letterSpacingDelta: 0.00 },
        { name: '赛博电音 · 极客霓虹青', fontPack: 'cyber',   accentColor: '#22d3ee', textColor: '#f0f9ff', camera: 'sport',   camAmount: 72, layout: 'auto_sport',     transition: 'sport',     chaos: 0.45, beatSnap: true,  letterSpacingDelta: 0.02 },
        { name: '暗夜狂飙 · 熔岩琥珀', fontPack: 'sport',     accentColor: '#f97316', textColor: '#fffbeb', camera: 'tiktok',  camAmount: 80, layout: 'auto',           transition: 'mixed',     chaos: 0.65, beatSnap: true,  letterSpacingDelta: -0.01 }
      ]
    }
  };

  function pickSongAwareShuffle({ lines = [], audio = null, config = {}, mode = 'layout_only' } = {}) {
    const mood = detectSongMood({ lines, audio, config });
    const pool = MOOD_SHUFFLE_POOLS[mood.id] || MOOD_SHUFFLE_POOLS.pop_narrative;
    const nextSeed = (Number(config.randomSeed) || 0) + 1 + Math.floor(Math.random() * 7);

    if (mode === 'layout_only') {
      const layChoices = pool.layouts;
      const transChoices = pool.transitions;
      const curIdx = layChoices.indexOf(config.layout);
      const nextLayout = layChoices[(curIdx + 1) % layChoices.length];
      const nextTrans = transChoices[nextSeed % transChoices.length];
      return {
        mood,
        label: `按「${mood.label}」重新洗牌版式与动效`,
        changes: {
          randomSeed: nextSeed,
          layout: nextLayout,
          transition: nextTrans
        }
      };
    }

    // Full song-aware style bundle (fontPack + colors + camera + layout + transition + fresh seed)
    const recipes = pool.recipes;
    const filtered = recipes.filter(r => !(r.fontPack === config.fontPack && r.accentColor.toLowerCase() === String(config.accentColor || '').toLowerCase()));
    const list = filtered.length ? filtered : recipes;
    const picked = list[nextSeed % list.length];
    return {
      mood,
      label: `适配「${mood.label}」· ${picked.name}`,
      changes: {
        randomSeed: nextSeed,
        layout: picked.layout,
        transition: picked.transition,
        camera: picked.camera,
        camAmount: picked.camAmount,
        fontPack: picked.fontPack,
        accentColor: picked.accentColor,
        textColor: picked.textColor,
        chaos: picked.chaos,
        beatSnap: picked.beatSnap,
        letterSpacingDelta: picked.letterSpacingDelta,
        // Clear custom font overrides so the newly rolled fontPack shines immediately (undoable!)
        customFonts: { bold_display: '', clean_sans: '', editorial_serif: '', mono_code: '' }
      }
    };
  }

  function pickSingleLineStyleShuffle({ line, lines = [], audio = null, config = {} } = {}) {
    const mood = detectSongMood({ lines, audio, config });
    const compatible = (global.KLLayout && global.KLLayout.getCompatibleLayoutsForLine)
      ? global.KLLayout.getCompatibleLayoutsForLine(line, mood.id)
      : ['flow', 'cinema_sub', 'stair', 'barreveal'];
    const cands = compatible.filter(l => l !== line.layout);
    const nextLay = (cands.length ? cands : compatible)[Math.floor(Math.random() * (cands.length ? cands.length : compatible.length))];

    const moodStyleSets = {
      calm: {
        transitions: ['blurfocus', 'breeze', 'breathe', 'inkreveal', 'focuspull', 'fade'],
        accents: ['#f6ad55', '#e2a36b', '#7dd3fc', '#fda4af', '#c4b5fd'],
        pacings: ['float', 'normal'],
        motifs: ['star_dust', 'cinema_bars', 'vinyl_pulse', 'none']
      },
      guofeng: {
        transitions: ['inkreveal', 'blurfocus', 'breeze', 'focuspull', 'fade'],
        accents: ['#e05252', '#5eead4', '#fbbf24', '#f5c469'],
        pacings: ['float', 'normal'],
        motifs: ['ink_brush', 'star_dust', 'cinema_bars', 'none']
      },
      pop_narrative: {
        transitions: ['focuspull', 'inkreveal', 'rise', 'wipe', 'pop', 'wave', 'typefade'],
        accents: ['#ff4d6d', '#fb923c', '#22d3ee', '#c084fc', '#fbbf24'],
        pacings: ['normal', 'build', 'snap'],
        motifs: ['editorial_grid', 'vinyl_pulse', 'cinema_bars', 'lyric_echo', 'none']
      },
      hype: {
        transitions: ['stutter', 'dash', 'flashcut', 'slam', 'zoom', 'pop', 'collide'],
        accents: ['#bef264', '#ff3b5c', '#22d3ee', '#f97316', '#facc15'],
        pacings: ['snap', 'build'],
        motifs: ['hud_telemetry', 'neon_horizon', 'lyric_echo', 'none']
      }
    };
    const s = moodStyleSets[mood.id] || moodStyleSets.pop_narrative;
    const pickRand = arr => arr[Math.floor(Math.random() * arr.length)];
    const tCands = s.transitions.filter(t => t !== line.theme);
    const nextTrans = pickRand(tCands.length ? tCands : s.transitions);
    const nextAccent = pickRand(s.accents);
    const nextPacing = line.chorus ? (mood.id === 'calm' ? 'normal' : 'snap') : pickRand(s.pacings);
    const nextScale = line.chorus ? Number((1.06 + Math.random() * 0.14).toFixed(2)) : Number((0.96 + Math.random() * 0.12).toFixed(2));
    const nextMotif = pickRand(s.motifs);
    return {
      mood,
      patch: {
        layout: nextLay,
        transition: nextTrans,
        pacing: nextPacing,
        accent: nextAccent,
        scale: nextScale,
        customVisual: nextMotif === 'none' ? null : { motif: nextMotif, motifColor: nextAccent, motifOpacity: 0.65 }
      }
    };
  }

  global.KLDirector = {
    VALID_LAYOUTS,
    VALID_TRANSITIONS,
    VALID_MOTIFS,
    VALID_RHYTHM_ZONES,
    GOLDEN_BPM_RECIPES,
    decideAiVisualTempo,
    getEffectiveBpmAndZone,
    detectSongMood,
    pickSongAwareShuffle,
    pickSingleLineStyleShuffle,
    buildRhythmBrief,
    buildBlueprintFromStudioState,
    buildDirectorSystemInstruction,
    buildAntigravityChatPrompt,
    getDirectorJsonSchema,
    normalizeBlueprint,
    normalizeChatPatch,
    auditAudioAndTypography,
    runLocalChatTurn,
    requestGeminiDirector,
    requestGeminiChatTurn,
    requestGeminiAudioTranscribeLrc,
    generateLocalRhythmBlueprint
  };
})(window);
