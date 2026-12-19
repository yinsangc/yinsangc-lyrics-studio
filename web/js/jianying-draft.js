/**
 * Jianying Pro (剪映专业版 大陆版 12.0.0) Dual-Mode Draft Generator (Route C)
 * Generates 100% spec-compliant plaintext `draft_content.json`, `draft_meta_info.json`,
 * `draft_agency_config.json`, and `draft_virtual_store.json`:
 *   - Mode A: Native Editable Multi-Track Text Segments + Style (Color/Stroke/Shadow/Box) + Keyframes
 *   - Mode B: 100% Fidelity Transparent Alpha Overlay Video (.mov / .webm) + Background Video + Audio
 *   - Mode C: Hybrid (Both Transparent Overlay Track + Native Editable Text Tracks in ONE draft!)
 */
(function (global) {
  'use strict';

  const { getFontSpec } = global.KLLayout;

  function uuid() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return crypto.randomUUID().toUpperCase();
    }
    const hex = '0123456789ABCDEF';
    let s = '';
    for (let i = 0; i < 36; i++) {
      if (i === 8 || i === 13 || i === 18 || i === 23) s += '-';
      else if (i === 14) s += '4';
      else if (i === 19) s += hex[(Math.random() * 4) | 8];
      else s += hex[(Math.random() * 16) | 0];
    }
    return s;
  }

  const toUs = sec => Math.max(0, Math.round((sec || 0) * 1_000_000));
  const toFrameUs = (sec, fps) => {
    const f = Math.max(1, Number(fps) || 30);
    const frames = Math.max(0, Math.round((sec || 0) * f));
    return Math.round((frames * 1_000_000) / f);
  };
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const MAIN_ANCHOR_FILENAME = '_kl_main_anchor.png';
  const MAIN_ANCHOR_PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAAzSURBVDhPpcihEQAwEASh67/pTwGrmAgM23afEiqhEiqhEiqhEiqhEiqhEiqhEiqhEuQBm8z/Adxo4dwAAAAASUVORK5CYII=';

  function hexToRgbFloat(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '#ffffff').trim());
    if (!m) return [1.0, 1.0, 1.0];
    const n = parseInt(m[1], 16);
    return [
      Number((((n >> 16) & 255) / 255).toFixed(4)),
      Number((((n >> 8) & 255) / 255).toFixed(4)),
      Number(((n & 255) / 255).toFixed(4))
    ];
  }

  function normSlash(p) {
    return String(p || '').replace(/\\/g, '/').replace(/\/+$/, '');
  }

  function ratioString(w, h) {
    const g = (a, b) => (b === 0 ? a : g(b, a % b));
    const d = g(Math.round(w), Math.round(h)) || 1;
    const rw = Math.round(w / d), rh = Math.round(h / d);
    if (rw === 16 && rh === 9) return '16:9';
    if (rw === 9 && rh === 16) return '9:16';
    if (rw === 1 && rh === 1) return '1:1';
    if (rw === 4 && rh === 3) return '4:3';
    if (rw === 3 && rh === 4) return '3:4';
    return 'custom';
  }

  // Jianying normalized coordinates: origin at canvas center, X in [-1, 1] (right +), Y in [-1, 1] (up +)
  function pxToJyPos(xPx, yPx, W, H) {
    return {
      x: Number(((xPx / W) * 2 - 1).toFixed(5)),
      y: Number((1 - (yPx / H) * 2).toFixed(5))
    };
  }

  function makeKeyframePoint(timeOffsetUs, value) {
    return {
      curveType: 'Line',
      graphID: '',
      id: uuid(),
      left_control: { x: 0.0, y: 0.0 },
      right_control: { x: 0.0, y: 0.0 },
      time_offset: Math.max(0, Math.round(timeOffsetUs)),
      values: [Number(value.toFixed(5))]
    };
  }

  function makeKeyframeTrack(propertyType, points) {
    if (!points || points.length < 2) return null;
    // Deduplicate identical time offsets (keep last) and sort ascending
    const map = new Map();
    for (const pt of points) map.set(pt.time_offset, pt);
    const sorted = [...map.values()].sort((a, b) => a.time_offset - b.time_offset);
    // Skip constant-value tracks
    const v0 = sorted[0].values[0];
    if (sorted.every(p => Math.abs(p.values[0] - v0) < 1e-4)) return null;
    return {
      id: uuid(),
      keyframe_list: sorted,
      material_id: '',
      property_type: propertyType
    };
  }

  function makeSpeedMaterial() {
    const id = uuid();
    return {
      id,
      material: {
        curve_speed: null,
        id,
        mode: 0,
        speed: 1.0,
        type: 'speed'
      }
    };
  }

  function makeCanvasMaterial() {
    const id = uuid();
    return {
      id,
      material: {
        album_image: '',
        blur: 0.0,
        color: '',
        id,
        image: '',
        image_id: '',
        image_name: '',
        source_platform: 0,
        team_id: '',
        type: 'canvas_color'
      }
    };
  }

  function makeSoundChannelMapping() {
    const id = uuid();
    return {
      id,
      material: {
        audio_channel_mapping: 0,
        id,
        is_config_open: false,
        type: 'none'
      }
    };
  }

  function makeVocalSeparation() {
    const id = uuid();
    return {
      id,
      material: {
        choice: 0,
        id,
        production_path: '',
        removed_sounds: [],
        time_range: null,
        type: 'vocal_separation'
      }
    };
  }

  function makeMaterialAnimation() {
    const id = uuid();
    return {
      id,
      material: {
        animations: [],
        id,
        multi_language_current: 'none',
        type: 'sticker_animation'
      }
    };
  }

  /**
   * Build a Jianying 12.0.0 Native Text Material + Segment with Keyframes
   */
  function buildTextEntry(u, line, plan, opts) {
    const W = plan.width;
    const H = plan.height;
    const packId = plan.config.fontPack || 'editorial';
    const fontOpts = {
      customFonts: plan.config.customFonts,
      letterSpacingDelta: plan.config.letterSpacingDelta,
      weightOverride: plan.config.fontWeightOverride,
      fontRole: u.fontRole,
      customFontFamily: u.customFontFamily || line.fontFamily || ''
    };
    const spec = getFontSpec(u.font, packId, fontOpts);
    const rawStr = u.displayText || u.text || '';
    const textStr = u.verticalCJK ? [...rawStr].join('\n') : rawStr;
    const utf16Len = textStr.length;

    const layerGroup = u.layerGroup || (u.deco ? 'bg' : (u.isAccent ? 'hero' : 'mid'));
    const fontRole = u.fontRole || 'clean_sans';
    const layerMul = (opts.layerScales && opts.layerScales[layerGroup]) ? opts.layerScales[layerGroup] : 1.0;

    const baseDiv = Math.min(W, H) * 0.01; // 10.8 for 1080p (both 16:9 and 9:16)
    const jyFontSize = Number(clamp((u.fs / baseDiv) * (opts.jyFontScale || 1.0) * layerMul, 2.5, 52.0).toFixed(1));

    const isBox = !!(u.mg && u.mg.box);
    const textHex = isBox ? '#0b0b0d' : (u.isAccent ? (line.accentColor || '#ff4d6d') : (line.textColor || '#f4f1ea'));
    const textRgb = hexToRgbFloat(textHex);
    const boxHex = (isBox && u.mg.boxAccent) ? (line.accentColor || '#ff4d6d') : (line.textColor || '#f4f1ea');

    const isOutline = !!u.isOutline;
    const fillAlpha = isOutline ? 0.0 : 1.0;
    const useShadow = !!plan.config.videoReadability && !u.isGhost && !isBox;

    // Build Jianying rich-text `styles` entry
    const styleObj = {
      fill: {
        alpha: fillAlpha,
        content: {
          render_type: 'solid',
          solid: {
            alpha: fillAlpha,
            color: textRgb
          }
        }
      },
      range: [0, utf16Len],
      size: jyFontSize,
      bold: !!spec.jyBold,
      italic: !!spec.jyItalic,
      underline: false,
      useLetterColor: !isOutline
    };

    let checkFlag = 7;
    if (isOutline) {
      checkFlag |= 8;
      styleObj.strokes = [{
        content: { solid: { color: textRgb } },
        width: u.isGhost ? 0.05 : 0.08
      }];
    } else if (plan.config.videoReadability && !isBox) {
      checkFlag |= 8;
      styleObj.strokes = [{
        content: { solid: { color: [0.0, 0.0, 0.0] } },
        width: 0.045
      }];
    }

    if (useShadow) {
      checkFlag |= 32;
      styleObj.shadows = [{
        alpha: 0.78,
        angle: -45.0,
        content: { solid: { color: [0.0, 0.0, 0.0] } },
        diffuse: 0.25,
        distance: 5.0,
        feather: 0.0
      }];
    }

    if (isBox) {
      checkFlag |= 16;
    }

    const contentJson = JSON.stringify({
      styles: [styleObj],
      text: textStr
    });

    const matId = uuid();
    const animObj = makeMaterialAnimation();

    const textMaterial = {
      add_type: 0,
      alignment: 1,
      background_alpha: isBox ? 1.0 : 0.0,
      background_color: isBox ? boxHex : '',
      background_fill: '',
      background_height: isBox ? 0.14 : 0.14,
      background_horizontal_offset: 0.0,
      background_round_radius: isBox ? 0.06 : 0.0,
      background_style: isBox ? 1 : 0,
      background_vertical_offset: 0.0,
      background_width: isBox ? 0.14 : 0.14,
      base_content: '',
      bold_width: spec.jyBold ? 0.008 : 0.0,
      border_alpha: (isOutline || (plan.config.videoReadability && !isBox)) ? 1.0 : 0.0,
      border_color: isOutline ? textHex : '#000000',
      border_width: isOutline ? 0.08 : 0.045,
      caption_template_info: {
        category_id: '',
        category_name: '',
        effect_id: '',
        is_new: false,
        path: '',
        request_id: '',
        resource_id: '',
        resource_name: '',
        source_platform: 0
      },
      check_flag: checkFlag,
      combo_info: { text_templates: [] },
      content: contentJson,
      fixed_height: -1.0,
      fixed_width: -1.0,
      font_category_id: '',
      font_category_name: '',
      font_id: '',
      font_name: '',
      font_path: '',
      font_resource_id: '',
      font_size: jyFontSize,
      font_source_platform: 0,
      font_team_id: '',
      font_title: 'none',
      font_url: '',
      fonts: [],
      force_apply_line_max_width: false,
      global_alpha: Number(clamp(u.op ?? 1.0, 0.05, 1.0).toFixed(3)),
      group_id: '',
      has_shadow: useShadow,
      id: matId,
      initial_scale: 1.0,
      inner_padding: -1.0,
      is_rich_text: false,
      italic_degree: spec.jyItalic ? 10 : 0,
      ktv_color: '',
      language: '',
      layer_weight: 1,
      letter_spacing: Number(Math.max(0, (spec.ls || 0) * 0.25).toFixed(3)),
      line_feed: 1,
      line_max_width: 0.88,
      line_spacing: 0.02,
      multi_language_current: 'none',
      name: '',
      original_size: [],
      preset_category: '',
      preset_category_id: '',
      preset_has_set_alignment: false,
      preset_id: '',
      preset_index: 0,
      preset_name: '',
      recognize_task_id: '',
      recognize_type: 0,
      relevance_segment: [],
      shadow_alpha: useShadow ? 0.78 : 0.0,
      shadow_angle: -45.0,
      shadow_color: '#000000',
      shadow_distance: 5.0,
      shadow_point: { x: 0.636, y: -0.636 },
      shadow_smoothing: 0.45,
      shape_clip_x: false,
      shape_clip_y: false,
      source_from: '',
      style_name: '',
      sub_type: 0,
      subtitle_keywords: null,
      subtitle_template_original_fontsize: 0.0,
      text_alpha: fillAlpha,
      text_color: textHex,
      text_curve: null,
      text_preset_resource_id: '',
      text_size: Math.round(jyFontSize * 2),
      text_to_audio_ids: [],
      tts_auto_update: false,
      type: 'text',
      typesetting: 0,
      underline: false,
      underline_offset: 0.22,
      underline_width: 0.05,
      use_effect_default_color: false,
      words: { end_time: [], start_time: [], text: [] }
    };

    // Timing in microseconds
    const lead = u.mg ? (u.mg.lead ?? 0.14) : Math.min(0.20, u.entryDur * 0.4);
    const segStartSec = Math.max(0, u.t - lead);
    const segEndSec = Math.max(segStartSec + 0.25, u.endT);
    const startUs = toUs(segStartSec);
    const durUs = Math.max(250_000, toUs(segEndSec - segStartSec));

    const posEnd = pxToJyPos(u.x, u.y, W, H);
    const fr = u.from || { x: u.x, y: u.y, r: u.r || 0, sx: 1, sy: 1, alpha: 0 };
    const posStart = pxToJyPos(fr.x ?? u.x, fr.y ?? u.y, W, H);
    const rotEnd = Number((u.r || 0).toFixed(2));
    const rotStart = Number((fr.r ?? rotEnd).toFixed(2));
    const sxStart = clamp(fr.sx ?? fr.s ?? 1, 0.05, 5.0);
    const syStart = clamp(fr.sy ?? fr.s ?? 1, 0.05, 5.0);
    const targetAlpha = clamp(u.op ?? 1.0, 0.05, 1.0);
    const startAlpha = u.carried ? targetAlpha : (fr.alpha === 0 ? 0.0 : targetAlpha);

    // Keyframes (native Jianying motion!)
    // keyframeMode: 'easy_resize' (pos+rot+alpha, NO scale lock -> easy resize in Jianying!) | 'full' | 'static'
    const kfMode = opts.keyframeMode || (opts.enableKeyframes === false ? 'static' : 'easy_resize');
    const commonKeyframes = [];
    if (kfMode !== 'static') {
      const allowScaleKF = kfMode === 'full';
      const entUs = Math.min(Math.round(durUs * 0.55), toUs(Math.max(0.14, u.entryDur || 0.42)));
      const exitDurUs = Math.min(Math.round(durUs * 0.28), toUs(0.26));
      const exitStartUs = Math.max(entUs + 20_000, durUs - exitDurUs);

      const pxPts = [makeKeyframePoint(0, posStart.x), makeKeyframePoint(entUs, posEnd.x)];
      const pyPts = [makeKeyframePoint(0, posStart.y), makeKeyframePoint(entUs, posEnd.y)];
      const sxPts = allowScaleKF ? [makeKeyframePoint(0, sxStart), makeKeyframePoint(entUs, 1.0)] : [];
      const syPts = allowScaleKF ? [makeKeyframePoint(0, syStart), makeKeyframePoint(entUs, 1.0)] : [];
      const rotPts = [makeKeyframePoint(0, rotStart), makeKeyframePoint(entUs, rotEnd)];
      const alpPts = [makeKeyframePoint(0, startAlpha), makeKeyframePoint(Math.round(entUs * 0.65), targetAlpha)];

      // Add elastic overshoot keyframe for bouncy/stutter transitions (only in 'full' scale-KF mode)
      if (allowScaleKF && ['pop', 'drop', 'rubber', 'squash', 'collide', 'gravity', 'stutter', 'flashcut', 'lb_hop', 'lb_bounce', 'lb_shutter'].includes(line.theme) && !u.carried) {
        const midUs = Math.round(entUs * 0.72);
        const peakS = (line.theme === 'stutter' || line.theme === 'lb_shutter') ? 0.96 : (line.theme === 'lb_hop' || line.theme === 'lb_bounce') ? 1.06 : 1.12;
        sxPts.splice(1, 0, makeKeyframePoint(midUs, peakS));
        syPts.splice(1, 0, makeKeyframePoint(midUs, peakS));
      }

      // Add native Jianying bottom-bar active-word gentle hop keyframe when in kinetic letterbox mode!
      if (line.letterboxZone && u.mg && u.mg.lbActiveHop && u.unitWords && u.unitWords.length) {
        const hopOffsetUs = toUs(Math.max(0, u.unitWords[0].t - segStartSec));
        if (hopOffsetUs >= entUs && hopOffsetUs + 320_000 < exitStartUs) {
          const hopNormY = Number((Math.min(20, u.mg.lbHopPx || 14) / Math.max(1, H) * 2).toFixed(5));
          pyPts.push(
            makeKeyframePoint(hopOffsetUs, posEnd.y),
            makeKeyframePoint(hopOffsetUs + 140_000, posEnd.y + hopNormY),
            makeKeyframePoint(hopOffsetUs + 340_000, posEnd.y)
          );
        }
      }

      // Add native Word-FX keyframes right when the word is sung (kept gentle inside bottom letterbox!)
      if (u.fx && u.unitWords && u.unitWords.length && !(u.mg && u.mg.lbStill)) {
        const fxOffset = toUs(Math.max(0, u.unitWords[0].t - segStartSec));
        if (fxOffset > entUs && fxOffset + 320_000 < exitStartUs) {
          if (allowScaleKF && (u.fx === 'boom' || u.fx === 'big' || u.fx === 'pulse')) {
            const peak = line.letterboxZone ? 1.08 : (u.fx === 'boom' ? 1.38 : u.fx === 'big' ? 1.28 : 1.18);
            sxPts.push(makeKeyframePoint(fxOffset, 1.0), makeKeyframePoint(fxOffset + 140_000, peak), makeKeyframePoint(fxOffset + 340_000, 1.0));
            syPts.push(makeKeyframePoint(fxOffset, 1.0), makeKeyframePoint(fxOffset + 140_000, peak), makeKeyframePoint(fxOffset + 340_000, 1.0));
          } else if (u.fx === 'spin' && !line.letterboxZone) {
            rotPts.push(makeKeyframePoint(fxOffset, rotEnd), makeKeyframePoint(fxOffset + 450_000, rotEnd + 360));
          } else if (u.fx === 'dash') {
            pxPts.push(makeKeyframePoint(fxOffset, posEnd.x - (line.letterboxZone ? 0.025 : 0.06)), makeKeyframePoint(fxOffset + 220_000, posEnd.x));
          } else if (u.fx === 'float' || u.fx === 'ripple') {
            pyPts.push(makeKeyframePoint(fxOffset, posEnd.y), makeKeyframePoint(fxOffset + 220_000, posEnd.y + (line.letterboxZone ? 0.012 : 0.025)), makeKeyframePoint(fxOffset + 440_000, posEnd.y));
          } else if (u.fx === 'shake') {
            const sh = line.letterboxZone ? 0.012 : 0.03;
            pxPts.push(
              makeKeyframePoint(fxOffset, posEnd.x),
              makeKeyframePoint(fxOffset + 70_000, posEnd.x - sh),
              makeKeyframePoint(fxOffset + 140_000, posEnd.x + sh),
              makeKeyframePoint(fxOffset + 210_000, posEnd.x - sh * 0.65),
              makeKeyframePoint(fxOffset + 280_000, posEnd.x)
            );
          }
        }
      }

      // Smooth fade/drift exit (strictly stays inside bottom black bar on letterbox lines!)
      if (exitStartUs < durUs - 20_000) {
        alpPts.push(makeKeyframePoint(exitStartUs, targetAlpha), makeKeyframePoint(durUs, 0.0));
        if (line.letterboxZone) {
          if (line.theme === 'lb_pan_whip') {
            pxPts.push(makeKeyframePoint(exitStartUs, posEnd.x), makeKeyframePoint(durUs, posEnd.x + (line.letterboxZone.clipBottomBar ? 0.05 : 0.09)));
          } else if (line.theme === 'lb_glide') {
            pxPts.push(makeKeyframePoint(exitStartUs, posEnd.x), makeKeyframePoint(durUs, posEnd.x + 0.04));
          } else if (line.theme === 'lb_hop' || line.theme === 'lb_bounce' || line.theme === 'lb_mask_rise') {
            pyPts.push(makeKeyframePoint(exitStartUs, posEnd.y), makeKeyframePoint(durUs, posEnd.y - 0.018));
          } else if (line.theme === 'lb_karaoke_wave' && !line.letterboxZone.clipBottomBar) {
            pyPts.push(makeKeyframePoint(exitStartUs, posEnd.y), makeKeyframePoint(durUs, posEnd.y + 0.015));
          } else if (allowScaleKF && (line.theme === 'lb_lens_bloom' || line.theme === 'lb_track_expand')) {
            sxPts.push(makeKeyframePoint(exitStartUs, 1.0), makeKeyframePoint(durUs, 1.02));
            syPts.push(makeKeyframePoint(exitStartUs, 1.0), makeKeyframePoint(durUs, 1.02));
          }
        } else if (allowScaleKF && line.theme === 'zoom') {
          sxPts.push(makeKeyframePoint(exitStartUs, 1.0), makeKeyframePoint(durUs, 1.35));
          syPts.push(makeKeyframePoint(exitStartUs, 1.0), makeKeyframePoint(durUs, 1.35));
        } else if (allowScaleKF && ['blurfocus', 'focuspull', 'breathe'].includes(line.theme)) {
          sxPts.push(makeKeyframePoint(exitStartUs, 1.0), makeKeyframePoint(durUs, 1.035));
          syPts.push(makeKeyframePoint(exitStartUs, 1.0), makeKeyframePoint(durUs, 1.035));
        } else if (line.theme === 'breeze') {
          pxPts.push(makeKeyframePoint(exitStartUs, posEnd.x), makeKeyframePoint(durUs, posEnd.x + 0.06));
          pyPts.push(makeKeyframePoint(exitStartUs, posEnd.y), makeKeyframePoint(durUs, posEnd.y + 0.04));
        } else if (line.theme === 'dash') {
          pxPts.push(makeKeyframePoint(exitStartUs, posEnd.x), makeKeyframePoint(durUs, posEnd.x + 0.32));
        } else if (line.theme === 'rise') {
          pyPts.push(makeKeyframePoint(exitStartUs, posEnd.y), makeKeyframePoint(durUs, posEnd.y + 0.14));
        } else if (line.theme === 'drop' || line.theme === 'gravity') {
          pyPts.push(makeKeyframePoint(exitStartUs, posEnd.y), makeKeyframePoint(durUs, posEnd.y - 0.22));
        }
      }

      const pairs = [
        ['KFTypePositionX', pxPts],
        ['KFTypePositionY', pyPts],
        ['KFTypeRotation', rotPts],
        ['KFTypeAlpha', alpPts]
      ];
      if (allowScaleKF) {
        pairs.push(['KFTypeScaleX', sxPts], ['KFTypeScaleY', syPts]);
      }

      for (const [ktype, pts] of pairs) {
        const kf = makeKeyframeTrack(ktype, pts);
        if (kf) commonKeyframes.push(kf);
      }
    }

    const seg = {
      caption_info: null,
      cartoon: false,
      clip: {
        alpha: targetAlpha,
        flip: { horizontal: false, vertical: !!u.isMirror },
        rotation: rotEnd,
        scale: { x: 1.0, y: 1.0 },
        transform: { x: posEnd.x, y: posEnd.y }
      },
      common_keyframes: commonKeyframes,
      enable_adjust: false,
      enable_color_correct_adjust: false,
      enable_color_curves: true,
      enable_color_match_adjust: false,
      enable_color_wheels: true,
      enable_lut: false,
      enable_smart_color_adjust: false,
      extra_material_refs: [animObj.id],
      group_id: '',
      hdr_settings: null,
      id: uuid(),
      intensifies_audio: false,
      is_placeholder: false,
      is_tone_modify: false,
      keyframe_refs: [],
      last_nonzero_volume: 1.0,
      material_id: matId,
      render_index: 14000,
      responsive_layout: {
        enable: false,
        horizontal_pos_layout: 0,
        size_layout: 0,
        target_follow: '',
        vertical_pos_layout: 0
      },
      reverse: false,
      source_timerange: null,
      speed: 1.0,
      target_timerange: {
        start: startUs,
        duration: durUs
      },
      template_id: '',
      template_scene: 'default',
      track_attribute: 0,
      track_render_index: 0,
      uniform_scale: { on: true, value: 1.0 },
      visible: true,
      volume: 1.0
    };

    return {
      textMaterial,
      animMaterial: animObj.material,
      segment: seg,
      startUs,
      endUs: startUs + durUs,
      layerGroup,
      fontRole
    };
  }

  /**
   * Build a Jianying 12.0.0 Video / Photo Segment (for User Background Video, Main-Track Black Anchor, OR Per-Line Lyrics Layer)
   */
  function buildVideoEntry({ path, name, width, height, durationSec, startSec = 0, blendMode = 'normal', renderIndex = 0, trackRenderIndex = 0, mute = false, materialType = 'video', fps = 30 }) {
    const matId = uuid();
    const isPhoto = materialType === 'photo';
    const durUs = Math.max(100_000, toFrameUs(durationSec, fps));
    const startUs = toFrameUs(startSec, fps);
    const matDurUs = isPhoto ? Math.max(10_800_000_000, durUs) : durUs;
    const sp = makeSpeedMaterial();
    const cv = makeCanvasMaterial();
    const sc = makeSoundChannelMapping();
    const vs = makeVocalSeparation();

    const cleanPath = normSlash(path);
    const matName = name || cleanPath.split('/').pop() || (isPhoto ? 'anchor.png' : 'video.mov');

    const videoMaterial = {
      aigc_type: 'none',
      audio_fade: null,
      cartoon_path: '',
      category_id: '',
      category_name: 'local',
      check_flag: 63487,
      crop: {
        lower_left_x: 0.0, lower_left_y: 1.0,
        lower_right_x: 1.0, lower_right_y: 1.0,
        upper_left_x: 0.0, upper_left_y: 0.0,
        upper_right_x: 1.0, upper_right_y: 0.0
      },
      crop_ratio: 'free',
      crop_scale: 1.0,
      duration: matDurUs,
      extra_type_option: 0,
      formula_id: '',
      freeze: null,
      has_audio: isPhoto ? false : !mute,
      height: Math.round(height),
      id: matId,
      intensifies_audio_path: '',
      intensifies_path: '',
      is_ai_generate_content: false,
      is_copyright: false,
      is_text_edit_overdub: false,
      is_unified_beauty_mode: false,
      local_id: '',
      local_material_id: '',
      material_id: '',
      material_name: matName,
      material_url: '',
      matting: { flag: 0, has_use_quick_brush: false, has_use_quick_eraser: false, interactiveTime: [], path: '', strokes: [] },
      media_path: '',
      object_locked: null,
      origin_material_id: '',
      path: cleanPath,
      picture_from: 'none',
      picture_set_category_id: '',
      picture_set_category_name: '',
      request_id: '',
      reverse_intensifies_path: '',
      reverse_path: '',
      smart_motion: null,
      source: 0,
      source_platform: 0,
      stable: { matrix_path: '', stable_level: 0, time_range: { duration: 0, start: 0 } },
      team_id: '',
      type: isPhoto ? 'photo' : 'video',
      video_algorithm: { algorithms: [], deflicker: null, motion_blur_config: null, noise_reduction: null, path: '', quality_enhance: null, time_range: null },
      width: Math.round(width)
    };

    const segment = {
      caption_info: null,
      cartoon: false,
      clip: {
        alpha: 1.0,
        flip: { horizontal: false, vertical: false },
        rotation: 0.0,
        scale: { x: 1.0, y: 1.0 },
        transform: { x: 0.0, y: 0.0 }
      },
      common_keyframes: [],
      enable_adjust: true,
      enable_color_correct_adjust: false,
      enable_color_curves: true,
      enable_color_match_adjust: false,
      enable_color_wheels: true,
      enable_lut: true,
      enable_smart_color_adjust: false,
      extra_material_refs: [sp.id, cv.id, sc.id, vs.id],
      group_id: '',
      hdr_settings: { intensity: 1.0, mode: 1, nits: 1000 },
      id: uuid(),
      intensifies_audio: false,
      is_placeholder: false,
      is_tone_modify: false,
      keyframe_refs: [],
      last_nonzero_volume: (mute || isPhoto) ? 0.0 : 1.0,
      material_id: matId,
      render_index: renderIndex,
      responsive_layout: { enable: false, horizontal_pos_layout: 0, size_layout: 0, target_follow: '', vertical_pos_layout: 0 },
      reverse: false,
      source_timerange: { duration: durUs, start: 0 },
      speed: 1.0,
      target_timerange: { duration: durUs, start: startUs },
      template_id: '',
      template_scene: 'default',
      track_attribute: 0,
      track_render_index: trackRenderIndex,
      uniform_scale: { on: true, value: 1.0 },
      visible: true,
      volume: (mute || isPhoto) ? 0.0 : 1.0
    };

    if (blendMode && blendMode !== 'normal') {
      segment.blend_mode = blendMode;
    }

    return {
      videoMaterial,
      speed: sp.material,
      canvas: cv.material,
      soundChannel: sc.material,
      vocalSep: vs.material,
      segment,
      metaEntry: {
        create_time: Math.floor(Date.now() / 1000),
        duration: matDurUs,
        extra_info: matName,
        file_Path: cleanPath,
        height: Math.round(height),
        id: uuid(),
        import_time: Math.floor(Date.now() / 1000),
        import_time_ms: Date.now() * 1000,
        item_source: 1,
        md5: '',
        metetype: isPhoto ? 'photo' : 'video',
        roughcut_time_range: { duration: matDurUs, start: 0 },
        sub_time_range: { duration: -1, start: -1 },
        type: 0,
        width: Math.round(width)
      }
    };
  }

  function buildAudioEntry({ path, name, durationSec, startSec = 0 }) {
    const matId = uuid();
    const durUs = Math.max(100_000, toUs(durationSec));
    const startUs = toUs(startSec);
    const sp = makeSpeedMaterial();
    const sc = makeSoundChannelMapping();
    const vs = makeVocalSeparation();
    const cleanPath = normSlash(path);
    const matName = name || cleanPath.split('/').pop() || 'audio.mp3';

    const audioMaterial = {
      app_id: 0,
      category_id: '',
      category_name: 'local',
      check_flag: 1,
      copyright_limit_type: 'none',
      duration: durUs,
      effect_id: '',
      formula_id: '',
      id: matId,
      intensifies_path: '',
      is_ai_clone_tone: false,
      is_text_edit_overdub: false,
      is_ugc: false,
      local_material_id: '',
      music_id: '',
      name: matName,
      path: cleanPath,
      query: '',
      request_id: '',
      resource_id: '',
      search_id: '',
      source_from: '',
      source_platform: 0,
      team_id: '',
      text_id: '',
      tone_category_id: '',
      tone_category_name: '',
      tone_effect_id: '',
      tone_effect_name: '',
      tone_platform: '',
      tone_second_category_id: '',
      tone_second_category_name: '',
      tone_speaker: '',
      tone_type: '',
      type: 'extract_music',
      video_id: '',
      wave_points: []
    };

    const segment = {
      caption_info: null,
      cartoon: false,
      clip: null,
      common_keyframes: [],
      enable_adjust: false,
      enable_color_correct_adjust: false,
      enable_color_curves: true,
      enable_color_match_adjust: false,
      enable_color_wheels: true,
      enable_lut: false,
      enable_smart_color_adjust: false,
      extra_material_refs: [sp.id, sc.id, vs.id],
      group_id: '',
      hdr_settings: null,
      id: uuid(),
      intensifies_audio: false,
      is_placeholder: false,
      is_tone_modify: false,
      keyframe_refs: [],
      last_nonzero_volume: 1.0,
      material_id: matId,
      render_index: 0,
      responsive_layout: { enable: false, horizontal_pos_layout: 0, size_layout: 0, target_follow: '', vertical_pos_layout: 0 },
      reverse: false,
      source_timerange: { duration: durUs, start: 0 },
      speed: 1.0,
      target_timerange: { duration: durUs, start: startUs },
      template_id: '',
      template_scene: 'default',
      track_attribute: 0,
      track_render_index: 0,
      uniform_scale: { on: true, value: 1.0 },
      visible: true,
      volume: 1.0
    };

    return {
      audioMaterial,
      speed: sp.material,
      soundChannel: sc.material,
      vocalSep: vs.material,
      segment,
      metaEntry: {
        create_time: Math.floor(Date.now() / 1000),
        duration: durUs,
        extra_info: matName,
        file_Path: cleanPath,
        height: 0,
        id: uuid(),
        import_time: Math.floor(Date.now() / 1000),
        import_time_ms: Date.now() * 1000,
        item_source: 1,
        md5: '',
        metetype: 'music',
        roughcut_time_range: { duration: durUs, start: 0 },
        sub_time_range: { duration: -1, start: -1 },
        type: 0,
        width: 0
      }
    };
  }

  /**
   * Pack overlapping segments greedily into minimum non-overlapping Jianying tracks
   * with a frame-safe minimum gap so Jianying's frame-grid snapping never causes lane collisions or shifts!
   */
  function packIntoNonOverlappingTracks(entries, minGapUs = 5_000) {
    const sorted = entries.slice().sort((a, b) =>
      a.startUs - b.startUs ||
      (a.trackOrder || 0) - (b.trackOrder || 0) ||
      a.endUs - b.endUs
    );
    const lanes = []; // each lane: { endUs, segments[] }
    const lastLaneByGroup = new Map();
    for (const item of sorted) {
      const minStartLane = (item.orderGroup && lastLaneByGroup.has(item.orderGroup))
        ? (lastLaneByGroup.get(item.orderGroup) + 1)
        : 0;
      let placedLane = -1;
      for (let li = minStartLane; li < lanes.length; li++) {
        if (item.startUs >= lanes[li].endUs + minGapUs) {
          lanes[li].segments.push(item.segment);
          lanes[li].endUs = item.endUs;
          placedLane = li;
          break;
        }
      }
      if (placedLane < 0) {
        while (lanes.length < minStartLane) lanes.push({ endUs: -1, segments: [] });
        placedLane = lanes.length;
        lanes.push({ endUs: item.endUs, segments: [item.segment] });
      }
      if (item.orderGroup) lastLaneByGroup.set(item.orderGroup, placedLane);
    }
    return lanes.filter(l => l.segments.length > 0);
  }

  /**
   * Build all Jianying 12.0.0 Draft files!
   * @param {Object} params
   *   - plan: output from KLLayout.planTimeline()
   *   - draftName: string
   *   - draftRootPath: string (e.g. "C:/Users/.../com.lveditor.draft")
   *   - exportMode: 'native' | 'overlay' | 'hybrid'
   *   - textGranularity: 'word' | 'line'
   *   - hideTextInHybrid: boolean (hide native text track eye icon initially when overlay is active)
   *   - fps: 30 | 60
   *   - jyFontScale: number (default 1.0)
   *   - enableKeyframes: boolean
   *   - bgVideo: { path, name, width, height, duration } | null
   *   - overlayVideo: { path, name, width, height, duration, blendMode } | null
   *   - audioFile: { path, name, duration } | null
   */
  function generateDraftPackage(params) {
    const {
      plan,
      draftName = '动态歌词排版草稿',
      draftRootPath = '',
      exportMode = 'hybrid',
      textGranularity = 'word',
      trackGrouping = 'semantic', // 'semantic' (层关系分轨) | 'fontRole' (字形批量改字体分轨) | 'compact' (最少轨)
      keyframeMode = 'easy_resize', // 'easy_resize' | 'full' | 'static'
      layerScales = { bg: 1.0, mid: 1.0, hero: 1.06, accent_note: 1.0 },
      hideTextInHybrid = false,
      fps = 30,
      jyFontScale = 1.0,
      enableKeyframes = true,
      bgVideo = null,
      overlayVideo = null,
      overlayClips = null, // Optional array of per-line overlay clips: [{ path, name, width, height, duration, startSec, blendMode }]
      audioFile = null
    } = params;

    const draftId = uuid();
    const nowUs = Date.now() * 1000;
    const W = plan.width;
    const H = plan.height;
    const cleanRoot = normSlash(draftRootPath || 'D:/JianyingPro Drafts');
    const draftFoldPath = `${cleanRoot}/${draftName}`;

    const materials = {
      ai_translates: [],
      audio_balances: [],
      audio_effects: [],
      audio_fades: [],
      audio_track_indexes: [],
      audios: [],
      beats: [],
      canvases: [],
      chromas: [],
      color_curves: [],
      digital_humans: [],
      drafts: [],
      effects: [],
      flowers: [],
      green_screens: [],
      handwrites: [],
      hsl: [],
      images: [],
      log_color_wheels: [],
      loudnesses: [],
      manual_deformations: [],
      masks: [],
      material_animations: [],
      material_colors: [],
      multi_language_refs: [],
      placeholders: [],
      plugin_effects: [],
      primary_color_wheels: [],
      realtime_denoises: [],
      shapes: [],
      smart_crops: [],
      smart_relights: [],
      sound_channel_mappings: [],
      speeds: [],
      stickers: [],
      tail_leaders: [],
      text_templates: [],
      texts: [],
      time_marks: [],
      transitions: [],
      video_effects: [],
      video_trackings: [],
      videos: [],
      vocal_beautifys: [],
      vocal_separations: []
    };

    const tracks = [];
    const metaVideos = [];
    const metaAudios = [];
    let maxDurationUs = toFrameUs(plan.totalDuration, fps);
    if (bgVideo && bgVideo.duration) maxDurationUs = Math.max(maxDurationUs, toFrameUs(bgVideo.duration, fps));
    if (overlayVideo && overlayVideo.duration) maxDurationUs = Math.max(maxDurationUs, toFrameUs(overlayVideo.duration, fps));
    if (audioFile && audioFile.duration) maxDurationUs = Math.max(maxDurationUs, toFrameUs(audioFile.duration, fps));
    if (Array.isArray(overlayClips)) {
      for (const clip of overlayClips) {
        if (!clip || !clip.path) continue;
        const cEnd = toFrameUs(Math.max(0, Number(clip.startSec || 0)), fps) + Math.max(100_000, toFrameUs(Math.max(0.25, Number(clip.duration || 1.0)), fps));
        maxDurationUs = Math.max(maxDurationUs, cEnd);
      }
    }
    let mainAnchorSegment = null;

    // 1. Dedicated Main Video Track (tracks[0] — ALWAYS occupied from 00:00.00!)
    // CRITICAL FOR JIANYING 12.0.0: If tracks[0] is missing when no bgVideo is loaded, Jianying promotes
    // the first per-line lyric track into the Main Track and collapses gaps / drags PiP tracks out of sync!
    if (bgVideo && bgVideo.path) {
      const v = buildVideoEntry({
        path: bgVideo.path,
        name: bgVideo.name,
        width: bgVideo.width || W,
        height: bgVideo.height || H,
        durationSec: bgVideo.duration || plan.totalDuration,
        startSec: 0,
        renderIndex: 0,
        trackRenderIndex: 0,
        mute: false,
        fps
      });
      materials.videos.push(v.videoMaterial);
      materials.speeds.push(v.speed);
      materials.canvases.push(v.canvas);
      materials.sound_channel_mappings.push(v.soundChannel);
      materials.vocal_separations.push(v.vocalSep);
      metaVideos.push(v.metaEntry);
      maxDurationUs = Math.max(maxDurationUs, v.segment.target_timerange.duration);

      tracks.push({
        attribute: 0,
        flag: 0,
        id: uuid(),
        is_default_name: true,
        name: '',
        segments: [v.segment],
        type: 'video'
      });
    } else {
      // Continuous 00:00.00 -> end black-matte photo anchor on Main Track (tracks[0]) so ALL per-line lyric tracks
      // stay strictly on independent PiP overlay tracks (tracks[1+]) with ZERO main-track magnetic snap or linkage shift!
      const anchorPath = `${draftFoldPath}/Resources/${MAIN_ANCHOR_FILENAME}`;
      const anchor = buildVideoEntry({
        path: anchorPath,
        name: '主轨防错位黑底占位（可替换为你的MV）',
        width: 16,
        height: 16,
        durationSec: Math.max(1.0, maxDurationUs / 1_000_000),
        startSec: 0,
        renderIndex: 0,
        trackRenderIndex: 0,
        mute: true,
        materialType: 'photo',
        fps
      });
      mainAnchorSegment = anchor.segment;
      materials.videos.push(anchor.videoMaterial);
      materials.speeds.push(anchor.speed);
      materials.canvases.push(anchor.canvas);
      materials.sound_channel_mappings.push(anchor.soundChannel);
      materials.vocal_separations.push(anchor.vocalSep);
      metaVideos.push(anchor.metaEntry);

      tracks.push({
        attribute: 0,
        flag: 0,
        id: uuid(),
        is_default_name: true,
        name: '',
        segments: [anchor.segment],
        type: 'video'
      });
    }

    // 2. Transparent Alpha / Screen Overlay Video Track(s) — Strictly Independent PiP Tracks (tracks[1+])!
    if ((exportMode === 'overlay' || exportMode === 'hybrid') && Array.isArray(overlayClips) && overlayClips.length) {
      const clipEntries = [];
      for (const clip of overlayClips) {
        if (!clip || !clip.path) continue;
        const startSec = Math.max(0, Number(clip.startSec || 0));
        const durSec = Math.max(0.25, Number(clip.duration || 1.0));
        const ov = buildVideoEntry({
          path: clip.path,
          name: clip.name,
          width: clip.width || W,
          height: clip.height || H,
          durationSec: durSec,
          startSec,
          blendMode: clip.blendMode || 'normal',
          renderIndex: 10000,
          trackRenderIndex: 1,
          mute: true,
          fps
        });
        materials.videos.push(ov.videoMaterial);
        materials.speeds.push(ov.speed);
        materials.canvases.push(ov.canvas);
        materials.sound_channel_mappings.push(ov.soundChannel);
        materials.vocal_separations.push(ov.vocalSep);
        metaVideos.push(ov.metaEntry);
        const startUs = ov.segment.target_timerange.start;
        const endUs = startUs + ov.segment.target_timerange.duration;
        maxDurationUs = Math.max(maxDurationUs, endUs);
        clipEntries.push({
          startUs,
          endUs,
          trackOrder: Number(clip.splitTrackOrder) || 0,
          orderGroup: clip.splitGroupKey || '',
          segment: ov.segment
        });
      }
      // Guarantee >= 1.5 frames safety margin between clips on the same PiP lane to avoid Jianying frame-snap collisions!
      const pipMinGapUs = Math.max(50_000, Math.ceil(1_500_000 / Math.max(1, Number(fps) || 30)));
      const lanes = packIntoNonOverlappingTracks(clipEntries, pipMinGapUs);
      lanes.forEach((lane, idx) => {
        lane.segments.forEach(s => {
          s.render_index = 10000 + idx;
          s.track_render_index = idx + 1;
        });
        tracks.push({
          attribute: 0,
          flag: 0,
          id: uuid(),
          is_default_name: false,
          name: lanes.length > 1 ? `动态歌词逐句素材轨 ${idx + 1}` : '动态歌词逐句素材轨',
          segments: lane.segments,
          type: 'video'
        });
      });
    } else if ((exportMode === 'overlay' || exportMode === 'hybrid') && overlayVideo && overlayVideo.path) {
      const ov = buildVideoEntry({
        path: overlayVideo.path,
        name: overlayVideo.name,
        width: overlayVideo.width || W,
        height: overlayVideo.height || H,
        durationSec: overlayVideo.duration || plan.totalDuration,
        startSec: 0,
        blendMode: overlayVideo.blendMode || 'normal',
        renderIndex: 10000,
        trackRenderIndex: 1,
        mute: true,
        fps
      });
      materials.videos.push(ov.videoMaterial);
      materials.speeds.push(ov.speed);
      materials.canvases.push(ov.canvas);
      materials.sound_channel_mappings.push(ov.soundChannel);
      materials.vocal_separations.push(ov.vocalSep);
      metaVideos.push(ov.metaEntry);
      maxDurationUs = Math.max(maxDurationUs, ov.segment.target_timerange.duration);

      tracks.push({
        attribute: 0,
        flag: 0,
        id: uuid(),
        is_default_name: false,
        name: '动态歌词透明特效轨',
        segments: [ov.segment],
        type: 'video'
      });
    }

    // 3. Audio Track (optional)
    if (audioFile && audioFile.path) {
      const a = buildAudioEntry({
        path: audioFile.path,
        name: audioFile.name,
        durationSec: audioFile.duration || plan.totalDuration,
        startSec: 0
      });
      materials.audios.push(a.audioMaterial);
      materials.speeds.push(a.speed);
      materials.sound_channel_mappings.push(a.soundChannel);
      materials.vocal_separations.push(a.vocalSep);
      metaAudios.push(a.metaEntry);
      maxDurationUs = Math.max(maxDurationUs, a.segment.target_timerange.duration);

      tracks.push({
        attribute: 0,
        flag: 0,
        id: uuid(),
        is_default_name: true,
        name: '',
        segments: [a.segment],
        type: 'audio'
      });
    }

    // 4. Native Editable Text Tracks (Mode A / Mode C) — Grouped cleanly for Jianying Font / Size / Layer editing!
    let textSegmentCount = 0;
    let textTrackCount = 0;
    const layerTrackSummary = [];
    if (exportMode === 'native' || exportMode === 'hybrid') {
      const textEntries = [];
      const entryOpts = { jyFontScale, enableKeyframes, keyframeMode, layerScales };

      for (const line of plan.lines) {
        if (line.isBreak && !line.units.length) continue;

        if (textGranularity === 'line' && !line.isBreak && line.text) {
          const singleUnit = {
            text: line.text,
            displayText: line.text,
            font: 'f-black',
            fontRole: line.fontRole && line.fontRole !== 'auto' ? line.fontRole : 'clean_sans',
            layerGroup: line.chorus ? 'hero' : 'mid',
            fs: Math.min(W, H) * (plan.isPortrait ? 0.068 : 0.062) * (plan.config.fontScale || 1),
            x: line.region.x + line.region.w / 2,
            y: line.region.y + line.region.h / 2,
            r: 0,
            isAccent: !!line.chorus,
            isOutline: false,
            isGhost: false,
            isMirror: false,
            op: 1,
            t: line.t,
            endT: line.end,
            entryDur: 0.4,
            from: { x: line.region.x + line.region.w / 2, y: line.region.y + line.region.h / 2 + H * 0.04, r: 0, sx: 0.92, sy: 0.92, alpha: 0 }
          };
          textEntries.push(buildTextEntry(singleUnit, line, plan, entryOpts));
        } else {
          for (const u of line.units) {
            if (!u.text || !u.text.trim()) continue;
            textEntries.push(buildTextEntry(u, line, plan, entryOpts));
          }
        }
      }

      for (const te of textEntries) {
        materials.texts.push(te.textMaterial);
        materials.material_animations.push(te.animMaterial);
        maxDurationUs = Math.max(maxDurationUs, te.endUs);
      }

      const trackAttr = (exportMode === 'hybrid' && hideTextInHybrid) ? 1 : 0;

      if (trackGrouping === 'semantic') {
        // Strict bottom-to-top semantic z-order: Background Giant -> Regular Body -> Hero Accent -> Adlib/Notes
        const groups = [
          { key: 'bg',          label: '【底层-背景大字】', baseRender: 12000 },
          { key: 'mid',         label: '【中层-常规主词】', baseRender: 14000 },
          { key: 'hero',        label: '【顶层-重点爆词】', baseRender: 16000 },
          { key: 'accent_note', label: '【角标-和声情绪】', baseRender: 18000 }
        ];
        for (const grp of groups) {
          const subset = textEntries.filter(e => e.layerGroup === grp.key);
          if (!subset.length) continue;
          const lanes = packIntoNonOverlappingTracks(subset);
          lanes.forEach((lane, idx) => {
            lane.segments.forEach(s => { s.render_index = grp.baseRender + idx; });
            tracks.push({
              attribute: trackAttr,
              flag: 0,
              id: uuid(),
              is_default_name: false,
              name: lanes.length > 1 ? `${grp.label}轨${idx + 1}` : grp.label,
              segments: lane.segments,
              type: 'text'
            });
            textTrackCount++;
          });
          layerTrackSummary.push(`${grp.label}×${lanes.length}轨(${subset.length}词)`);
        }
      } else if (trackGrouping === 'fontRole') {
        // Group strictly by font family role for 1-click batch font swapping in Jianying 12!
        const cf = (plan.config && plan.config.customFonts) || {};
        const tag = (base, key) => cf[key] ? `${base.slice(0, -1)}·${cf[key]}】` : base;
        const groups = [
          { key: 'clean_sans',      label: tag('【字体-现代黑体】', 'clean_sans'),      baseRender: 14000 },
          { key: 'editorial_serif', label: tag('【字体-文艺衬线】', 'editorial_serif'), baseRender: 15000 },
          { key: 'bold_display',    label: tag('【字体-冲击粗体】', 'bold_display'),    baseRender: 16000 },
          { key: 'mono_code',       label: tag('【字体-等宽角标】', 'mono_code'),       baseRender: 17000 }
        ];
        for (const grp of groups) {
          const subset = textEntries.filter(e => e.fontRole === grp.key);
          if (!subset.length) continue;
          const lanes = packIntoNonOverlappingTracks(subset);
          lanes.forEach((lane, idx) => {
            lane.segments.forEach(s => { s.render_index = grp.baseRender + idx; });
            tracks.push({
              attribute: trackAttr,
              flag: 0,
              id: uuid(),
              is_default_name: false,
              name: lanes.length > 1 ? `${grp.label}轨${idx + 1}` : grp.label,
              segments: lane.segments,
              type: 'text'
            });
            textTrackCount++;
          });
          layerTrackSummary.push(`${grp.label}×${lanes.length}轨(${subset.length}词)`);
        }
      } else {
        const lanes = packIntoNonOverlappingTracks(textEntries);
        lanes.forEach((lane, idx) => {
          lane.segments.forEach(s => { s.render_index = 14000 + idx; });
          tracks.push({
            attribute: trackAttr,
            flag: 0,
            id: uuid(),
            is_default_name: false,
            name: `可编辑歌词轨 ${idx + 1}`,
            segments: lane.segments,
            type: 'text'
          });
          textTrackCount++;
        });
        layerTrackSummary.push(`合并精简×${lanes.length}轨`);
      }

      textSegmentCount = textEntries.length;
    }

    // Ensure main-track black anchor covers full final maxDurationUs (after text & audio tracks are measured too!)
    if (mainAnchorSegment && maxDurationUs > mainAnchorSegment.target_timerange.duration) {
      mainAnchorSegment.source_timerange.duration = maxDurationUs;
      mainAnchorSegment.target_timerange.duration = maxDurationUs;
    }

    const platformInfo = {
      app_id: 3704,
      app_source: 'lv',
      app_version: '12.0.0',
      device_id: 'kinetic-lyrics-studio',
      hard_disk_id: '',
      mac_address: '',
      os: 'windows',
      os_version: '10.0.22631'
    };

    const draftContent = {
      canvas_config: {
        height: Math.round(H),
        ratio: ratioString(W, H),
        width: Math.round(W)
      },
      color_space: 0,
      config: {
        adjust_max_index: 1,
        attachment_info: [],
        combination_max_index: 1,
        export_range: null,
        extract_audio_last_index: 1,
        lyrics_recognition_id: '',
        lyrics_sync: false,
        lyrics_taskinfo: [],
        maintrack_adsorb: false,
        material_save_mode: 0,
        multi_language_current: 'none',
        multi_language_list: [],
        multi_language_main: 'none',
        multi_language_mode: 'none',
        original_sound_last_index: 1,
        record_audio_last_index: 1,
        sticker_max_index: 1,
        subtitle_keywords_config: null,
        subtitle_recognition_id: '',
        subtitle_sync: false,
        subtitle_taskinfo: [],
        system_font_list: [],
        video_mute: false,
        zoom_info_params: null
      },
      cover: null,
      create_time: Math.floor(Date.now() / 1000),
      duration: maxDurationUs,
      extra_info: null,
      fps: Number(fps),
      free_render_index_mode_on: false,
      group_container: null,
      id: draftId,
      is_drop_frame_timecode: false,
      keyframe_graph_list: [],
      keyframes: {
        adjusts: [], audios: [], effects: [], filters: [], handwrites: [], stickers: [], texts: [], videos: []
      },
      last_modified_platform: platformInfo,
      lyrics_effects: [],
      materials,
      mutable_config: null,
      name: draftName,
      new_version: '110.0.0',
      path: '',
      platform: platformInfo,
      relationships: [],
      render_index_track_mode_on: true,
      retouch_cover: null,
      source: 'default',
      static_cover_image_path: '',
      time_marks: null,
      tracks,
      update_time: Math.floor(Date.now() / 1000),
      version: 360000
    };

    const draftMetaInfo = {
      cloud_package_completed_time: '',
      draft_cloud_capcut_purchase_info: '',
      draft_cloud_last_action_download: false,
      draft_cloud_materials: [],
      draft_cloud_purchase_info: '',
      draft_cloud_template_id: '',
      draft_cloud_tutorial_info: '',
      draft_cloud_videocut_purchase_info: '',
      draft_cover: 'draft_cover.jpg',
      draft_deeplink_url: '',
      draft_enterprise_info: { draft_enterprise_extra: '', draft_enterprise_id: '', draft_enterprise_name: '', enterprise_material: [] },
      draft_fold_path: draftFoldPath,
      draft_id: draftId,
      draft_is_ae_produce: false,
      draft_is_ai_packaging_used: false,
      draft_is_ai_shorts: false,
      draft_is_ai_translate: false,
      draft_is_article_video_draft: false,
      draft_is_from_deeplink: 'false',
      draft_is_invisible: false,
      draft_materials: [
        { type: 0, value: metaVideos },
        { type: 1, value: [] },
        { type: 2, value: [] },
        { type: 3, value: metaAudios },
        { type: 6, value: [] },
        { type: 7, value: [] },
        { type: 8, value: [] }
      ],
      draft_materials_copied_info: [],
      draft_name: draftName,
      draft_need_rename_folder: false,
      draft_new_version: '',
      draft_removable_storage_device: '',
      draft_root_path: cleanRoot,
      draft_segment_extra_info: [],
      draft_timeline_materials_size_: 0,
      draft_type: '',
      tm_draft_cloud_completed: '',
      tm_draft_cloud_modified: 0,
      tm_draft_cloud_space_id: -1,
      tm_draft_create: nowUs,
      tm_draft_modified: nowUs,
      tm_draft_removed: 0,
      tm_duration: maxDurationUs
    };

    const draftAgencyConfig = {
      marterials: null,
      use_converter: false,
      video_resolution: Math.min(W, H)
    };

    const draftVirtualStore = {
      draft_materials: [],
      draft_virtual_store: [
        { type: 0, value: [{ creation_time: Math.floor(Date.now() / 1000), display_name: '', filter_type: 0, id: '', import_time: Math.floor(Date.now() / 1000), import_time_us: nowUs, sort_sub_type: 0, sort_type: 0 }] },
        { type: 1, value: [] },
        { type: 2, value: [] }
      ]
    };

    return {
      draftId,
      draftName,
      draftFoldPath,
      needMainAnchor: !!(mainAnchorSegment),
      stats: {
        width: W,
        height: H,
        fps,
        durationSec: maxDurationUs / 1_000_000,
        textSegmentCount,
        textTrackCount,
        totalTrackCount: tracks.length,
        layerTrackSummary
      },
      files: {
        'draft_content.json': JSON.stringify(draftContent, null, 2),
        'draft_meta_info.json': JSON.stringify(draftMetaInfo, null, 2),
        'draft_agency_config.json': JSON.stringify(draftAgencyConfig, null, 2),
        'draft_virtual_store.json': JSON.stringify(draftVirtualStore, null, 2)
      }
    };
  }

  global.KLJianying = {
    generateDraftPackage,
    pxToJyPos,
    hexToRgbFloat,
    MAIN_ANCHOR_FILENAME,
    MAIN_ANCHOR_PNG_B64
  };
})(window);
