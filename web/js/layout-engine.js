/**
 * Kinetic Lyrics Layout & Choreography Planning Engine
 * Ports all 38 Kinetic COMPS + 15 MG_SHOTS (+ Stream & Break) from Kinetic Lyrics
 * with 16:9 / 9:16 / 1:1 responsive safe-area, CJK typography & per-line override support.
 */
(function (global) {
  'use strict';

  const { CJK_RE, RTL_RE, hashStr, seeded } = global.KLParser;

  // Font packs (maps internal class names -> real Canvas font stacks & Jianying style hints)
  const FONT_PACKS = {
    editorial: {
      name: '杂志现代混排（推荐）',
      fonts: {
        'f-cond':   { family: '"Bahnschrift", "Microsoft YaHei UI", "PingFang SC", "SimHei", sans-serif', weight: '700', style: 'normal', upper: true,  ls: -0.01, lh: 0.92, stretch: 0.86, jyBold: true,  jyItalic: false },
        'f-black':  { family: '"Segoe UI Black", "Microsoft YaHei", "PingFang SC", "SimHei", sans-serif', weight: '900', style: 'normal', upper: false, ls: -0.03, lh: 0.96, stretch: 1.0,  jyBold: true,  jyItalic: false },
        'f-impact': { family: 'Impact, "Microsoft YaHei", "SimHei", sans-serif',                            weight: '900', style: 'normal', upper: true,  ls: 0.0,   lh: 0.92, stretch: 0.92, jyBold: true,  jyItalic: false },
        'f-serif':  { family: 'Georgia, "Songti SC", "SimSun", "STSong", serif',                            weight: '400', style: 'italic', upper: false, ls: -0.01, lh: 0.98, stretch: 1.0,  jyBold: false, jyItalic: true  },
        'f-mono':   { family: 'Consolas, "Cascadia Mono", "Microsoft YaHei UI", monospace',                 weight: '500', style: 'normal', upper: true,  ls: 0.22,  lh: 1.18, stretch: 1.0,  jyBold: false, jyItalic: false },
        'mg-big':   { family: '"Bahnschrift", Impact, "Microsoft YaHei UI", "SimHei", sans-serif',          weight: '800', style: 'normal', upper: true,  ls: -0.01, lh: 0.92, stretch: 0.88, jyBold: true,  jyItalic: false },
        'mg-blk':   { family: '"Segoe UI Black", "Microsoft YaHei", "SimHei", sans-serif',                  weight: '900', style: 'normal', upper: false, ls: -0.03, lh: 0.98, stretch: 1.0,  jyBold: true,  jyItalic: false },
        'mg-mono':  { family: 'Consolas, "Microsoft YaHei UI", monospace',                                  weight: '600', style: 'normal', upper: true,  ls: 0.22,  lh: 1.25, stretch: 1.0,  jyBold: false, jyItalic: false },
        'mg-mono2': { family: 'Consolas, "Microsoft YaHei UI", monospace',                                  weight: '500', style: 'normal', upper: false, ls: 0.04,  lh: 1.25, stretch: 1.0,  jyBold: false, jyItalic: false }
      }
    },
    cinema: {
      name: '电影文艺衬线',
      fonts: {
        'f-cond':   { family: '"STZhongsong", "SimSun", Georgia, serif',                weight: '700', style: 'normal', upper: true,  ls: 0.06,  lh: 0.98, stretch: 1.0,  jyBold: true,  jyItalic: false },
        'f-black':  { family: '"Microsoft YaHei", "STZhongsong", Georgia, serif',       weight: '900', style: 'normal', upper: false, ls: 0.02,  lh: 1.0,  stretch: 1.0,  jyBold: true,  jyItalic: false },
        'f-impact': { family: '"SimSun", Georgia, "Times New Roman", serif',            weight: '700', style: 'normal', upper: true,  ls: 0.05,  lh: 0.95, stretch: 0.96, jyBold: true,  jyItalic: false },
        'f-serif':  { family: '"KaiTi", "STKaiti", Georgia, serif',                     weight: '400', style: 'italic', upper: false, ls: 0.02,  lh: 1.02, stretch: 1.0,  jyBold: false, jyItalic: true  },
        'f-mono':   { family: 'Consolas, "FangSong", "STFangsong", monospace',          weight: '400', style: 'normal', upper: true,  ls: 0.24,  lh: 1.2,  stretch: 1.0,  jyBold: false, jyItalic: false },
        'mg-big':   { family: '"STZhongsong", "SimSun", Georgia, serif',                weight: '800', style: 'normal', upper: true,  ls: 0.04,  lh: 0.96, stretch: 0.95, jyBold: true,  jyItalic: false },
        'mg-blk':   { family: '"Microsoft YaHei", "SimSun", serif',                     weight: '900', style: 'normal', upper: false, ls: 0.0,   lh: 1.0,  stretch: 1.0,  jyBold: true,  jyItalic: false },
        'mg-mono':  { family: 'Consolas, "FangSong", monospace',                        weight: '600', style: 'normal', upper: true,  ls: 0.22,  lh: 1.25, stretch: 1.0,  jyBold: false, jyItalic: false },
        'mg-mono2': { family: 'Consolas, "FangSong", monospace',                        weight: '500', style: 'normal', upper: false, ls: 0.04,  lh: 1.25, stretch: 1.0,  jyBold: false, jyItalic: false }
      }
    },
    bold: {
      name: '说唱街头强冲击',
      fonts: {
        'f-cond':   { family: 'Impact, "YouYuan", "Microsoft YaHei", "SimHei", sans-serif',      weight: '900', style: 'normal', upper: true,  ls: -0.02, lh: 0.9,  stretch: 0.84, jyBold: true,  jyItalic: false },
        'f-black':  { family: '"Segoe UI Black", "Microsoft YaHei", "SimHei", sans-serif',       weight: '900', style: 'normal', upper: true,  ls: -0.04, lh: 0.92, stretch: 1.0,  jyBold: true,  jyItalic: false },
        'f-impact': { family: 'Impact, "Microsoft YaHei", "SimHei", sans-serif',                 weight: '900', style: 'normal', upper: true,  ls: -0.01, lh: 0.88, stretch: 0.88, jyBold: true,  jyItalic: false },
        'f-serif':  { family: '"Microsoft YaHei UI", "Segoe UI", sans-serif',                    weight: '700', style: 'italic', upper: true,  ls: 0.04,  lh: 0.96, stretch: 1.0,  jyBold: true,  jyItalic: true  },
        'f-mono':   { family: 'Consolas, "Cascadia Mono", "SimHei", monospace',                  weight: '700', style: 'normal', upper: true,  ls: 0.2,   lh: 1.15, stretch: 1.0,  jyBold: true,  jyItalic: false },
        'mg-big':   { family: 'Impact, "Microsoft YaHei", "SimHei", sans-serif',                 weight: '900', style: 'normal', upper: true,  ls: -0.02, lh: 0.9,  stretch: 0.86, jyBold: true,  jyItalic: false },
        'mg-blk':   { family: '"Segoe UI Black", "Microsoft YaHei", "SimHei", sans-serif',       weight: '900', style: 'normal', upper: true,  ls: -0.03, lh: 0.94, stretch: 1.0,  jyBold: true,  jyItalic: false },
        'mg-mono':  { family: 'Consolas, "SimHei", monospace',                                   weight: '700', style: 'normal', upper: true,  ls: 0.2,   lh: 1.2,  stretch: 1.0,  jyBold: true,  jyItalic: false },
        'mg-mono2': { family: 'Consolas, "SimHei", monospace',                                   weight: '600', style: 'normal', upper: false, ls: 0.04,  lh: 1.2,  stretch: 1.0,  jyBold: true,  jyItalic: false }
      }
    },
    guofeng: {
      name: '国风宋楷雅致',
      fonts: {
        'f-cond':   { family: '"STZhongsong", "FangSong", "SimSun", Georgia, serif',             weight: '700', style: 'normal', upper: false, ls: 0.08,  lh: 1.02, stretch: 1.0,  jyBold: true,  jyItalic: false },
        'f-black':  { family: '"STKaiti", "KaiTi", "STSong", "SimSun", serif',                   weight: '700', style: 'normal', upper: false, ls: 0.06,  lh: 1.04, stretch: 1.0,  jyBold: false, jyItalic: false },
        'f-impact': { family: '"STXingkai", "KaiTi", "STZhongsong", serif',                      weight: '700', style: 'normal', upper: false, ls: 0.06,  lh: 1.0,  stretch: 1.0,  jyBold: true,  jyItalic: false },
        'f-serif':  { family: '"FangSong", "STFangsong", "SimSun", Georgia, serif',              weight: '400', style: 'normal', upper: false, ls: 0.08,  lh: 1.06, stretch: 1.0,  jyBold: false, jyItalic: false },
        'f-mono':   { family: '"FangSong", "SimSun", Consolas, serif',                           weight: '400', style: 'normal', upper: false, ls: 0.22,  lh: 1.22, stretch: 1.0,  jyBold: false, jyItalic: false },
        'mg-big':   { family: '"STZhongsong", "SimSun", Georgia, serif',                         weight: '700', style: 'normal', upper: false, ls: 0.06,  lh: 1.0,  stretch: 1.0,  jyBold: true,  jyItalic: false },
        'mg-blk':   { family: '"STKaiti", "KaiTi", "SimSun", serif',                             weight: '700', style: 'normal', upper: false, ls: 0.05,  lh: 1.02, stretch: 1.0,  jyBold: false, jyItalic: false },
        'mg-mono':  { family: '"FangSong", Consolas, serif',                                     weight: '400', style: 'normal', upper: false, ls: 0.20,  lh: 1.25, stretch: 1.0,  jyBold: false, jyItalic: false },
        'mg-mono2': { family: '"FangSong", Consolas, serif',                                     weight: '400', style: 'normal', upper: false, ls: 0.06,  lh: 1.25, stretch: 1.0,  jyBold: false, jyItalic: false }
      }
    },
    cyber: {
      name: '赛博冷感机械',
      fonts: {
        'f-cond':   { family: '"Bahnschrift", "Cascadia Code", "Microsoft YaHei UI", sans-serif', weight: '800', style: 'normal', upper: true,  ls: 0.04,  lh: 0.92, stretch: 0.88, jyBold: true,  jyItalic: false },
        'f-black':  { family: '"Cascadia Code", "Consolas", "Microsoft YaHei", sans-serif',       weight: '800', style: 'normal', upper: true,  ls: 0.02,  lh: 0.96, stretch: 0.96, jyBold: true,  jyItalic: false },
        'f-impact': { family: 'Impact, "Bahnschrift", "SimHei", sans-serif',                      weight: '900', style: 'normal', upper: true,  ls: 0.03,  lh: 0.9,  stretch: 0.88, jyBold: true,  jyItalic: false },
        'f-serif':  { family: '"Cascadia Mono", Consolas, "DengXian", monospace',                 weight: '400', style: 'italic', upper: false, ls: 0.08,  lh: 1.02, stretch: 1.0,  jyBold: false, jyItalic: true  },
        'f-mono':   { family: '"Cascadia Mono", Consolas, "Microsoft YaHei UI", monospace',       weight: '600', style: 'normal', upper: true,  ls: 0.26,  lh: 1.18, stretch: 1.0,  jyBold: false, jyItalic: false },
        'mg-big':   { family: '"Bahnschrift", Impact, "SimHei", sans-serif',                      weight: '800', style: 'normal', upper: true,  ls: 0.04,  lh: 0.92, stretch: 0.88, jyBold: true,  jyItalic: false },
        'mg-blk':   { family: '"Cascadia Code", "Microsoft YaHei", sans-serif',                   weight: '800', style: 'normal', upper: true,  ls: 0.02,  lh: 0.96, stretch: 0.96, jyBold: true,  jyItalic: false },
        'mg-mono':  { family: '"Cascadia Mono", Consolas, monospace',                             weight: '600', style: 'normal', upper: true,  ls: 0.24,  lh: 1.24, stretch: 1.0,  jyBold: false, jyItalic: false },
        'mg-mono2': { family: '"Cascadia Mono", Consolas, monospace',                             weight: '500', style: 'normal', upper: false, ls: 0.06,  lh: 1.24, stretch: 1.0,  jyBold: false, jyItalic: false }
      }
    },
    minimal: {
      name: '极简无衬线高级',
      fonts: {
        'f-cond':   { family: '"DengXian", "Segoe UI Semibold", "Microsoft YaHei UI", sans-serif', weight: '600', style: 'normal', upper: false, ls: 0.08,  lh: 1.0,  stretch: 1.0,  jyBold: false, jyItalic: false },
        'f-black':  { family: '"Microsoft YaHei UI", "DengXian", "Segoe UI", sans-serif',          weight: '700', style: 'normal', upper: false, ls: 0.04,  lh: 1.02, stretch: 1.0,  jyBold: true,  jyItalic: false },
        'f-impact': { family: '"Segoe UI", "Microsoft YaHei UI", "DengXian", sans-serif',          weight: '800', style: 'normal', upper: true,  ls: 0.06,  lh: 0.96, stretch: 0.96, jyBold: true,  jyItalic: false },
        'f-serif':  { family: '"DengXian Light", "Segoe UI Light", Georgia, sans-serif',           weight: '300', style: 'italic', upper: false, ls: 0.06,  lh: 1.04, stretch: 1.0,  jyBold: false, jyItalic: true  },
        'f-mono':   { family: 'Consolas, "DengXian", monospace',                                   weight: '400', style: 'normal', upper: true,  ls: 0.24,  lh: 1.22, stretch: 1.0,  jyBold: false, jyItalic: false },
        'mg-big':   { family: '"Microsoft YaHei UI", "Segoe UI", sans-serif',                      weight: '700', style: 'normal', upper: false, ls: 0.06,  lh: 0.98, stretch: 1.0,  jyBold: true,  jyItalic: false },
        'mg-blk':   { family: '"DengXian", "Microsoft YaHei UI", sans-serif',                      weight: '700', style: 'normal', upper: false, ls: 0.04,  lh: 1.0,  stretch: 1.0,  jyBold: true,  jyItalic: false },
        'mg-mono':  { family: 'Consolas, "DengXian", monospace',                                   weight: '400', style: 'normal', upper: true,  ls: 0.22,  lh: 1.25, stretch: 1.0,  jyBold: false, jyItalic: false },
        'mg-mono2': { family: 'Consolas, "DengXian", monospace',                                   weight: '400', style: 'normal', upper: false, ls: 0.05,  lh: 1.25, stretch: 1.0,  jyBold: false, jyItalic: false }
      }
    },
    sport: {
      name: '运动竞技硬朗（Nike / Strava 风格）',
      fonts: {
        'f-cond':   { family: '"Bahnschrift", Impact, "Microsoft YaHei", "SimHei", sans-serif',     weight: '800', style: 'normal', upper: true,  ls: -0.02, lh: 0.88, stretch: 0.85, jyBold: true,  jyItalic: false },
        'f-black':  { family: 'Impact, "Segoe UI Black", "Microsoft YaHei", "SimHei", sans-serif',  weight: '900', style: 'normal', upper: true,  ls: -0.03, lh: 0.90, stretch: 0.88, jyBold: true,  jyItalic: false },
        'f-impact': { family: 'Impact, "Bahnschrift", "SimHei", sans-serif',                        weight: '900', style: 'italic', upper: true,  ls: -0.02, lh: 0.88, stretch: 0.86, jyBold: true,  jyItalic: true  },
        'f-serif':  { family: '"Bahnschrift", "Microsoft YaHei UI", sans-serif',                    weight: '600', style: 'italic', upper: true,  ls: 0.04,  lh: 0.94, stretch: 0.92, jyBold: true,  jyItalic: true  },
        'f-mono':   { family: '"Cascadia Mono", Consolas, "Microsoft YaHei UI", monospace',         weight: '700', style: 'normal', upper: true,  ls: 0.24,  lh: 1.16, stretch: 1.0,  jyBold: true,  jyItalic: false },
        'mg-big':   { family: '"Bahnschrift", Impact, "Microsoft YaHei", "SimHei", sans-serif',     weight: '900', style: 'normal', upper: true,  ls: -0.02, lh: 0.88, stretch: 0.86, jyBold: true,  jyItalic: false },
        'mg-blk':   { family: 'Impact, "Segoe UI Black", "Microsoft YaHei", "SimHei", sans-serif',  weight: '900', style: 'normal', upper: true,  ls: -0.03, lh: 0.90, stretch: 0.88, jyBold: true,  jyItalic: false },
        'mg-mono':  { family: '"Cascadia Mono", Consolas, "Microsoft YaHei UI", monospace',         weight: '700', style: 'normal', upper: true,  ls: 0.24,  lh: 1.22, stretch: 1.0,  jyBold: true,  jyItalic: false },
        'mg-mono2': { family: '"Cascadia Mono", Consolas, "Microsoft YaHei UI", monospace',         weight: '600', style: 'normal', upper: true,  ls: 0.12,  lh: 1.22, stretch: 1.0,  jyBold: false, jyItalic: false }
      }
    },
    narrative: {
      name: '叙事胶片人文（电影字幕 / 杂志）',
      fonts: {
        'f-cond':   { family: '"STZhongsong", "SimSun", Georgia, serif',                            weight: '600', style: 'normal', upper: false, ls: 0.08,  lh: 1.04, stretch: 1.0,  jyBold: false, jyItalic: false },
        'f-black':  { family: '"DengXian", "Microsoft YaHei UI", "Segoe UI", sans-serif',           weight: '600', style: 'normal', upper: false, ls: 0.06,  lh: 1.04, stretch: 1.0,  jyBold: false, jyItalic: false },
        'f-impact': { family: '"STZhongsong", "SimSun", Georgia, serif',                            weight: '700', style: 'normal', upper: false, ls: 0.07,  lh: 1.0,  stretch: 1.0,  jyBold: true,  jyItalic: false },
        'f-serif':  { family: '"STZhongsong", "STKaiti", "SimSun", Georgia, serif',                 weight: '400', style: 'normal', upper: false, ls: 0.09,  lh: 1.08, stretch: 1.0,  jyBold: false, jyItalic: false },
        'f-mono':   { family: 'Consolas, "FangSong", "DengXian", monospace',                        weight: '400', style: 'normal', upper: true,  ls: 0.26,  lh: 1.24, stretch: 1.0,  jyBold: false, jyItalic: false },
        'mg-big':   { family: '"STZhongsong", "SimSun", Georgia, serif',                            weight: '600', style: 'normal', upper: false, ls: 0.08,  lh: 1.04, stretch: 1.0,  jyBold: false, jyItalic: false },
        'mg-blk':   { family: '"DengXian", "Microsoft YaHei UI", "STZhongsong", sans-serif',        weight: '600', style: 'normal', upper: false, ls: 0.06,  lh: 1.04, stretch: 1.0,  jyBold: false, jyItalic: false },
        'mg-mono':  { family: 'Consolas, "FangSong", monospace',                                    weight: '500', style: 'normal', upper: true,  ls: 0.26,  lh: 1.26, stretch: 1.0,  jyBold: false, jyItalic: false },
        'mg-mono2': { family: '"FangSong", Consolas, "DengXian", serif',                            weight: '400', style: 'normal', upper: false, ls: 0.10,  lh: 1.26, stretch: 1.0,  jyBold: false, jyItalic: false }
      }
    }
  };

  // Layout catalog with Chinese labels for UI selector
  const LAYOUT_OPTIONS = [
    { value: 'auto',             label: '自动编排（全库智能匹配）',         group: 'smart' },
    { value: 'auto_sport',       label: '🏃 自动·运动动感风（竞技/HUD）',   group: 'smart' },
    { value: 'auto_narrative',   label: '🎬 自动·叙事电影风（字幕/故事）',   group: 'smart' },
    { value: 'auto_letterbox',     label: '🎞️ 自动·黑边旅拍叙事（黑边+画内 · 可跳可静）', group: 'smart' },
    { value: 'auto_letterbox_bar', label: '🎞️ 自动·纯下黑边叙事（仅限下黑边 · 0侵入）',   group: 'smart' },
    { value: 'auto_calm',          label: '☁️ 自动·平缓治愈风（雾感/留白）',               group: 'smart' },
    { value: 'classic',            label: '经典随机（主视觉轮换）',                       group: 'smart' },
    // 10 Cinema Letterbox & Travel-Film Narrative layouts (5 pure bottom-bar + 5 in-frame/cross-border/dual-bar travel!)
    { value: 'lb_still',         label: '黑边：静谧电影字幕 (Letterbox Still)',   group: 'letterbox' },
    { value: 'lb_hop',           label: '黑边：逐词轻跳律动 (Letterbox Hop)',     group: 'letterbox' },
    { value: 'lb_stage',         label: '黑边：叙事左右对位 (Letterbox Stage)',   group: 'letterbox' },
    { value: 'lb_strip',         label: '黑边：胶片时码音轨 (Letterbox Strip)',   group: 'letterbox' },
    { value: 'lb_pulse',         label: '黑边：情绪高光弹跃 (Letterbox Pulse)',   group: 'letterbox' },
    { value: 'lb_corner',        label: '旅拍：画内角落批注 (Travel Corner)',     group: 'letterbox' },
    { value: 'lb_vertical',      label: '旅拍：画侧日系竖排诗 (Travel Vertical)', group: 'letterbox' },
    { value: 'lb_crossbar',      label: '旅拍：跨黑边破框标题 (Cross-Border)',    group: 'letterbox' },
    { value: 'lb_skyline',       label: '旅拍：画内大留白居中 (Scenic Breath)',   group: 'letterbox' },
    { value: 'lb_dualbar',       label: '旅拍：上下黑边呼应 (Dual-Bar Narrative)',group: 'letterbox' },
    // 5 Sport / Athletic layouts
    { value: 'hud',              label: '运动：HUD 遥测框 (HUD Telemetry)', group: 'sport' },
    { value: 'sprint',           label: '运动：斜切疾驰 (Sprint Slash)',    group: 'sport' },
    { value: 'ticker',           label: '运动：赛场跑马双带 (Ticker)',      group: 'sport' },
    { value: 'scoreboard',       label: '运动：计分牌快切 (Scoreboard)',    group: 'sport' },
    { value: 'momentum',         label: '运动：惯性冲刺阶 (Momentum)',      group: 'sport' },
    // 5 Narrative / Cinematic Storytelling layouts
    { value: 'cinema_sub',       label: '叙事：电影胶片字幕 (Cinema Sub)',  group: 'narrative' },
    { value: 'editorial_margin', label: '叙事：杂志边注排版 (Margin Grid)', group: 'narrative' },
    { value: 'chapter_card',     label: '叙事：章节序幕卡 (Chapter Card)',  group: 'narrative' },
    { value: 'diary',            label: '叙事：散文手记错落 (Poetic Diary)',group: 'narrative' },
    { value: 'storyboard',       label: '叙事：画幅双栏分镜 (Storyboard)',  group: 'narrative' },
    // 5 Calm / Gentle / Ambient layouts
    { value: 'horizon',          label: '平缓：海平线呼吸 (Horizon)',       group: 'calm' },
    { value: 'mist',             label: '平缓：薄雾散焦浮现 (Mist Focus)',  group: 'calm' },
    { value: 'drift',            label: '平缓：微风斜飘散落 (Gentle Drift)',group: 'calm' },
    { value: 'whisper',          label: '平缓：角落低语留白 (Whisper)',     group: 'calm' },
    { value: 'ripple',           label: '平缓：水波涟漪浮字 (Ripple)',      group: 'calm' },
    // 38 Kinetic layouts
    { value: 'flow',        label: '大小词流排 (Flow)',          group: 'kinetic' },
    { value: 'stack',       label: '对齐块堆叠 (Stack)',         group: 'kinetic' },
    { value: 'hero',        label: '单巨字主视觉 (Hero)',        group: 'kinetic' },
    { value: 'stair',       label: '阶梯错落 (Stair)',           group: 'kinetic' },
    { value: 'column',      label: '等宽竖列 (Column)',          group: 'kinetic' },
    { value: 'split',       label: '对角分屏 (Split)',           group: 'kinetic' },
    { value: 'grid',        label: '网格矩阵 (Grid)',            group: 'kinetic' },
    { value: 'diag',        label: '斜切残影 (Diag)',            group: 'kinetic' },
    { value: 'center',      label: '极简居中 (Center)',          group: 'kinetic' },
    { value: 'zigzag',      label: '横竖交错 (Zigzag)',          group: 'kinetic' },
    { value: 'cross',       label: '十字穿插 (Cross)',           group: 'kinetic' },
    { value: 'frame',       label: '四边环框 (Frame)',           group: 'kinetic' },
    { value: 'tower',       label: '侧柱高塔 (Tower)',           group: 'kinetic' },
    { value: 'chaos',       label: '混沌多角度 (Chaos)',         group: 'kinetic' },
    { value: 'arc',         label: '彩虹弧线 (Arc)',             group: 'kinetic' },
    { value: 'pyramid',     label: '金字塔阶梯 (Pyramid)',       group: 'kinetic' },
    { value: 'initial',     label: '首字下沉 (Initial)',         group: 'kinetic' },
    { value: 'caps',        label: '杂志封面 (Caps)',            group: 'kinetic' },
    { value: 'climb',       label: '渐大爬升 (Climb)',           group: 'kinetic' },
    { value: 'wave',        label: '波浪律动 (Wave)',            group: 'kinetic' },
    { value: 'sandwich',    label: '上下夹心 (Sandwich)',        group: 'kinetic' },
    { value: 'billboard',   label: '巨字海报底 (Billboard)',     group: 'kinetic' },
    { value: 'spiral',      label: '螺旋向心 (Spiral)',          group: 'kinetic' },
    { value: 'corner',      label: '直角转折 (Corner)',          group: 'kinetic' },
    { value: 'echo',        label: '三重回声 (Echo)',            group: 'kinetic' },
    { value: 'mirror',      label: '水面镜像 (Mirror)',          group: 'kinetic' },
    { value: 'quote',       label: '巨型引号 (Quote)',           group: 'kinetic' },
    { value: 'typewriter',  label: '打字机块 (Typewriter)',      group: 'kinetic' },
    { value: 'headline',    label: '杂志头版 (Headline)',        group: 'kinetic' },
    { value: 'pillars',     label: '双竖柱 (Pillars)',           group: 'kinetic' },
    { value: 'banners',     label: '竖挂旗帜 (Banners)',         group: 'kinetic' },
    { value: 'fan',         label: '放射扇形 (Fan)',             group: 'kinetic' },
    { value: 'ransom',      label: '拼贴剪报 (Ransom)',          group: 'kinetic' },
    { value: 'tilt',        label: '正反斜排 (Tilt)',            group: 'kinetic' },
    { value: 'bookends',    label: '左右书挡 (Bookends)',        group: 'kinetic' },
    { value: 'diamond',     label: '菱形阵列 (Diamond)',         group: 'kinetic' },
    { value: 'ring',        label: '中心环绕 (Ring)',            group: 'kinetic' },
    { value: 'scatter',     label: '九宫散落 (Scatter)',         group: 'kinetic' },
    // 15 MG layouts
    { value: 'barreveal',   label: 'MG：色条擦除 (Bar Reveal)',  group: 'mg' },
    { value: 'slamin',      label: 'MG：左右猛击 (Slam In)',     group: 'mg' },
    { value: 'giant',       label: 'MG：巨字网格 (Giant)',       group: 'mg' },
    { value: 'boxed',       label: 'MG：线框聚焦 (Boxed)',       group: 'mg' },
    { value: 'steps',       label: 'MG：台阶色条 (Steps)',       group: 'mg' },
    { value: 'editorial',   label: 'MG：刊头下划线 (Editorial)', group: 'mg' },
    { value: 'splitscreen', label: 'MG：中线分屏 (SplitScreen)', group: 'mg' },
    { value: 'band',        label: 'MG：描边填色带 (Band)',      group: 'mg' },
    { value: 'typeon',      label: 'MG：光标打字 (Type-on)',     group: 'mg' },
    { value: 'marquee',     label: 'MG：三行反向跑马 (Marquee)', group: 'mg' },
    { value: 'crescendo',   label: 'MG：阶梯渐强 (Crescendo)',   group: 'mg' },
    { value: 'sides',       label: 'MG：中轴双侧 (Sides)',       group: 'mg' },
    { value: 'highlighter', label: 'MG：荧光笔划过 (Highlight)', group: 'mg' },
    { value: 'chapter',     label: 'MG：巨号章节 (Chapter)',     group: 'mg' },
    { value: 'rapid',       label: 'MG：说唱快切 (Rapid)',       group: 'mg' },
    { value: 'stamp',       label: 'MG：色块印章 (Stamp)',       group: 'mg' }
  ];

  const TRANSITION_OPTIONS = [
    { value: 'mixed',     label: '智能混搭（全部31种）' },
    { value: 'sport',     label: '🏃 运动动感混搭（抽帧/疾驰/频闪）' },
    { value: 'narrative',       label: '🎬 叙事电影混搭（帘幕/拉焦/柔打字）' },
    { value: 'letterbox_auto',   label: '🎞️ 黑边旅拍·可跳可静（主静副动+旅拍动效）' },
    { value: 'letterbox_travel', label: '✈️ 旅拍胶片混搭（遮罩/舒展/甩镜/快门/流光）' },
    { value: 'letterbox_still',  label: '🎞️ 黑边旅拍·纯静电影（舒展/拉焦/淡入）' },
    { value: 'letterbox_hop',    label: '🎞️ 黑边旅拍·律动轻跳（轻跳/弹跃/快门/流光）' },
    { value: 'calm',            label: '☁️ 平缓治愈混搭（薄雾/微风/呼吸）' },
    { value: 'energetic', label: '动感卡点混搭' },
    { value: 'smooth',    label: '丝滑氛围混搭' },
    { value: 'letters',   label: '逐字瀑布/波浪/柔现' },
    // New Sport / Narrative / Calm signature effects
    { value: 'stutter',   label: '🏃 抽帧定格卡点 (Stutter Cut)' },
    { value: 'dash',      label: '🏃 疾驰斜切拉影 (Speed Dash)' },
    { value: 'flashcut',  label: '🏃 频闪脉冲切入 (Flash Cut)' },
    { value: 'inkreveal', label: '🎬 胶片帘幕渐显 (Soft Curtain)' },
    { value: 'focuspull', label: '🎬 镜头拉焦入画 (Rack Focus)' },
    { value: 'typefade',  label: '🎬 逐字柔现打字 (Soft Type Fade)' },
    { value: 'blurfocus', label: '☁️ 薄雾柔焦缓现 (Mist Blur)' },
    { value: 'breeze',    label: '☁️ 微风轻飘浮入 (Breeze Drift)' },
    { value: 'breathe',   label: '☁️ 慢息光晕呼吸 (Soft Breathe)' },
    // Cinema Letterbox & Travel-Film narrative effects (10 kinetic & still film motions)
    { value: 'lb_fade',         label: '🎞️ 黑边静现淡入 (Letterbox Still)' },
    { value: 'lb_track_expand', label: '✈️ 电影字距舒展 (Cinematic Track Expand)' },
    { value: 'lb_lens_bloom',   label: '✈️ 逆光光晕拉焦 (Sunflare Rack Focus)' },
    { value: 'lb_mask_rise',    label: '✈️ 遮罩地平线升起 (Horizon Mask Rise)' },
    { value: 'lb_glide',        label: '🎞️ 黑边滑轨切入 (Letterbox Glide)' },
    { value: 'lb_pan_whip',     label: '✈️ 运镜同向横扫 (Match-Cut Whip Pan)' },
    { value: 'lb_karaoke_wave', label: '✈️ 逐词浮浪流光 (Karaoke Wave Glow)' },
    { value: 'lb_hop',          label: '🎞️ 黑边逐词轻跳 (Letterbox Hop)' },
    { value: 'lb_shutter',      label: '✈️ 胶片快门帧切 (Film Shutter Cut)' },
    { value: 'lb_bounce',       label: '🎞️ 黑边节拍弹跃 (Letterbox Bounce)' },
    // Classic 22 transitions
    { value: 'slam',      label: '侧向撞击 (Slam)' },
    { value: 'drop',      label: '高空坠落 (Drop)' },
    { value: 'zoom',      label: '大字砸入 (Zoom)' },
    { value: 'spin',      label: '旋转放大 (Spin)' },
    { value: 'fade',      label: '柔缓淡入 (Fade)' },
    { value: 'wipe',      label: '水平擦除 (Wipe)' },
    { value: 'rise',      label: '遮罩升起 (Rise)' },
    { value: 'pop',       label: '弹性弹出 (Pop)' },
    { value: 'collide',   label: '双词碰撞 (Collide)' },
    { value: 'gravity',   label: '重力掉落 (Gravity)' },
    { value: 'flip',      label: '3D 翻牌 (Flip)' },
    { value: 'swing',     label: '3D 开门 (Swing)' },
    { value: 'stretch',   label: '横向拉伸 (Stretch)' },
    { value: 'squash',    label: '压扁回弹 (Squash)' },
    { value: 'rubber',    label: '橡皮筋弹跳 (Rubber)' },
    { value: 'skew',      label: '斜切冲刺 (Skew)' },
    { value: 'fly',       label: '四面飞入 (Fly)' },
    { value: 'orbit',     label: '轨道旋入 (Orbit)' },
    { value: 'split',     label: '中缝展开 (Split)' },
    { value: 'iris',      label: '光圈展开 (Iris)' },
    { value: 'cascade',   label: '逐字坠落 (Cascade)' },
    { value: 'wave',      label: '逐字波浪 (Wave)' }
  ];

  const MGLAY = {
    barreveal: 'bars', slamin: 'slam', giant: 'hero', boxed: 'frame',
    steps: 'steps', editorial: 'headline', splitscreen: 'split', band: 'band',
    typeon: 'type', marquee: 'marquee', crescendo: 'crescendo', sides: 'columns',
    highlighter: 'highlight', chapter: 'counter', rapid: 'rapid', stamp: 'stamp',
    // New Sport / Narrative / Calm MG shots
    hud: 'hud', ticker: 'ticker', scoreboard: 'scoreboard',
    cinema_sub: 'cinema_sub', editorial_margin: 'editorial_margin',
    chapter_card: 'chapter_card', storyboard: 'storyboard',
    horizon: 'horizon', ripple: 'ripple',
    // Cinema Letterbox & Travel-Film Narrative MG shots
    lb_still: 'lb_still', lb_hop: 'lb_hop', lb_stage: 'lb_stage',
    lb_strip: 'lb_strip', lb_pulse: 'lb_pulse',
    lb_corner: 'lb_corner', lb_vertical: 'lb_vertical', lb_crossbar: 'lb_crossbar',
    lb_skyline: 'lb_skyline', lb_dualbar: 'lb_dualbar'
  };

  const LETTERBOX_BOTTOM_LAYOUTS = new Set(['lb_still', 'lb_hop', 'lb_stage', 'lb_strip', 'lb_pulse']);
  const LETTERBOX_FRAME_LAYOUTS  = new Set(['lb_corner', 'lb_vertical', 'lb_crossbar', 'lb_skyline', 'lb_dualbar']);
  const LETTERBOX_LAYOUTS        = new Set([...LETTERBOX_BOTTOM_LAYOUTS, ...LETTERBOX_FRAME_LAYOUTS]);

  function isLetterboxLayout(name) {
    return name === 'auto_letterbox' || name === 'auto_letterbox_bar' || LETTERBOX_LAYOUTS.has(name);
  }

  function isBottomOnlyLetterboxLayout(name) {
    return name === 'auto_letterbox_bar' || LETTERBOX_BOTTOM_LAYOUTS.has(name);
  }

  /**
   * Compute exact bottom black-bar safe zone for CinemaScope 2.35:1 / 2.39:1 letterbox framing.
   * On 16:9 (1920x1080): bottom 12.2% (y = 948..1080, 132px tall) sits strictly inside both 2.35:1 (131.5px) & 2.39:1 (138px) bars!
   */
  function getCinemaLetterboxZone(FW, FH, safeVerticalUI) {
    const aspect = FW / Math.max(1, FH);
    if (aspect >= 2.05) {
      const barH = FH * 0.16;
      const topY = FH - barH;
      return { x: FW * 0.045, y: topY, w: FW * 0.91, h: barH, clipY: topY, barH, cy: topY + barH * 0.50, mode: 'native_scope' };
    }
    if (aspect < 0.95) {
      const barH = FH * 0.092;
      const topY = safeVerticalUI ? FH * 0.728 : FH * 0.865;
      return { x: FW * 0.045, y: topY, w: FW * 0.91, h: barH, clipY: topY, barH, cy: topY + barH * 0.50, mode: 'portrait_bar' };
    }
    if (aspect <= 1.15) {
      const barH = FH * 0.155;
      const topY = FH - barH;
      return { x: FW * 0.045, y: topY, w: FW * 0.91, h: barH, clipY: topY, barH, cy: topY + barH * 0.50, mode: 'square_bar' };
    }
    if (aspect < 1.55) {
      const barH = FH * 0.175;
      const topY = FH - barH;
      return { x: FW * 0.045, y: topY, w: FW * 0.91, h: barH, clipY: topY, barH, cy: topY + barH * 0.50, mode: 'classic_bar' };
    }
    const barH = FH * 0.122;
    const topY = FH - barH;
    return { x: FW * 0.045, y: topY, w: FW * 0.91, h: barH, clipY: topY, barH, cy: topY + barH * 0.50, mode: 'scope_16x9' };
  }

  const SMALL_EN = new Set('a an the to of in on at by for and or but so if is am are was be i my me you your we our it its it\'s i\'m i\'ll you\'re that this with from as up oh ooh yeah no do don\'t can just like'.split(' '));
  const SMALL_ZH = new Set('的 了 着 过 在 和 与 或 但 而 也 都 就 还 把 被 给 让 从 向 到 对 为 是 有 这 那 我 你 他 她 它 们 啊 呀 呢 吧 哦 嗯 啦 吗 么 之 乎 啊'.split(' '));

  function isSmall(w) {
    const clean = String(w || '').toLowerCase().replace(/[^\p{L}']/gu, '');
    return SMALL_EN.has(clean) || SMALL_ZH.has(clean);
  }

  const WORD_FX = [
    [/^(fall|falls|falling|fell|drop|drops|dropping|down|sink|sinking|crash|crashing|gravity|坠落|掉落|下沉|跌落|下落)$/i, 'fall'],
    [/^(rise|rising|rose|up|high|higher|fly|flying|float|floating|sky|heaven|lift|soar|升起|飞翔|起飞|天空|浮起|漂浮)$/i, 'rise'],
    [/^(spin|spinning|turn|turning|around|twist|round|roll|rolling|circle|world|旋转|转动|转身|轮回|世界)$/i, 'spin'],
    [/^(shake|shaking|tremble|shiver|scared|nervous|rage|angry|fire|burn|burning|crazy|insane|颤抖|燃烧|疯狂|火焰|咆哮)$/i, 'shake'],
    [/^(explode|exploding|boom|bang|blow|blowing|burst|blast|bomb|kaboom|pop|爆炸|爆发|炸裂|瞬间|冲破)$/i, 'boom'],
    [/^(whisper|whispers|quiet|small|little|soft|softly|shh|tiny|silent|silence|安静|轻轻|悄悄|微弱|沉默)$/i, 'small'],
    [/^(loud|louder|big|bigger|huge|scream|screaming|shout|giant|massive|everything|forever|永远|全部|巨大|呐喊)$/i, 'big'],
    [/^(fade|fading|gone|disappear|vanish|away|lost|goodbye|ghost|empty|消失|告别|空荡|遗忘|散去)$/i, 'fade'],
    [/^(stretch|long|longer|slow|slowly|wait|waiting|慢慢|漫长|等待|拉长)$/i, 'stretch'],
    [/^(heart|heartbeat|love|loving|beat|beating|pulse|alive|心跳|心脏|热爱|心动|脉搏)$/i, 'pulse'],
    [/^(run|running|rush|sprint|fast|speed|chase|chasing|race|go|move|奔跑|冲刺|疾驰|加速|追逐|狂奔)$/i, 'dash'],
    [/^(breathe|breath|wind|breeze|cloud|clouds|mist|fog|dream|dreaming|soft|gentle|呼吸|微风|清风|云朵|薄雾|迷雾|梦境|温柔|轻风)$/i, 'float'],
    [/^(ripple|ripples|wave|waves|water|rain|raining|ocean|sea|tear|tears|tide|涟漪|海浪|流水|下雨|雨水|大海|眼泪|潮汐)$/i, 'ripple']
  ];

  function detectWordFx(w) {
    const clean = String(w || '').trim().replace(/[^\p{L}']/gu, '');
    for (const [re, k] of WORD_FX) {
      if (re.test(clean)) return k;
    }
    return null;
  }

  const SCENES = {
    verse:  {
      region: (n, port) => port ? { x: 0.04, y: 0.08, w: 0.92, h: 0.72 } : (n % 2 ? { x: 0.04, y: 0.06, w: 0.64, h: 0.88 } : { x: 0.32, y: 0.06, w: 0.64, h: 0.88 }),
      layouts: ['flow', 'cinema_sub', 'editorial_margin', 'barreveal', 'stair', 'split', 'editorial', 'diary', 'column', 'grid', 'highlighter', 'caps', 'initial', 'steps', 'climb', 'splitscreen', 'sandwich', 'typewriter', 'chapter', 'quote', 'corner', 'sides', 'tilt', 'horizon'],
      themes: ['fade', 'rise', 'wipe', 'inkreveal', 'focuspull', 'slam', 'skew', 'fly'],
      chaos: 0.6
    },
    pre:    {
      region: (n, port) => port ? { x: 0.05, y: 0.1, w: 0.9, h: 0.72 } : { x: 0.14, y: 0.1, w: 0.72, h: 0.8 },
      layouts: ['center', 'momentum', 'storyboard', 'crescendo', 'stack', 'zigzag', 'slamin', 'flow', 'arc', 'stamp', 'pyramid', 'climb', 'boxed', 'wave', 'echo', 'fan', 'diamond', 'hud'],
      themes: ['zoom', 'stretch', 'pop', 'iris', 'dash', 'focuspull'],
      chaos: 0.8
    },
    chorus: {
      region: (n, port) => port ? { x: 0.02, y: 0.06, w: 0.96, h: 0.76 } : { x: 0, y: 0, w: 1, h: 1 },
      layouts: ['hero', 'sprint', 'hud', 'ticker', 'scoreboard', 'slamin', 'stack', 'diag', 'band', 'cross', 'frame', 'giant', 'tower', 'marquee', 'flow', 'arc', 'stamp', 'pyramid', 'billboard', 'boxed', 'wave', 'headline', 'editorial', 'banners', 'ransom', 'bookends'],
      themes: ['collide', 'slam', 'stutter', 'dash', 'flashcut', 'gravity', 'zoom', 'flip', 'split'],
      chaos: 1.2
    },
    bridge: {
      region: (n, port) => port ? { x: 0.08, y: 0.14, w: 0.84, h: 0.62 } : { x: 0.24, y: 0.18, w: 0.52, h: 0.64 },
      layouts: ['mist', 'horizon', 'ripple', 'whisper', 'drift', 'chapter_card', 'center', 'typeon', 'hero', 'flow', 'column', 'highlighter', 'arc', 'initial', 'barreveal', 'billboard', 'mirror', 'quote', 'ring', 'spiral'],
      themes: ['blurfocus', 'breeze', 'breathe', 'fade', 'iris', 'wave', 'cascade', 'orbit'],
      chaos: 0.25
    }
  };

  // Dedicated Style Choreography Pools (for auto_sport / auto_narrative / auto_calm)
  const STYLE_SCENES = {
    auto_sport: {
      verse:  {
        region: (n, port) => port ? { x: 0.03, y: 0.08, w: 0.94, h: 0.72 } : { x: 0.05, y: 0.06, w: 0.90, h: 0.88 },
        layouts: ['hud', 'ticker', 'scoreboard', 'sprint', 'barreveal', 'sides', 'steps'],
        themes: ['stutter', 'dash', 'slam', 'skew'],
        chaos: 0.25
      },
      pre:    {
        region: (n, port) => port ? { x: 0.03, y: 0.08, w: 0.94, h: 0.72 } : { x: 0.06, y: 0.06, w: 0.88, h: 0.88 },
        layouts: ['momentum', 'scoreboard', 'hud', 'crescendo', 'sprint', 'steps'],
        themes: ['dash', 'stutter', 'stretch', 'flashcut'],
        chaos: 0.35
      },
      chorus: {
        region: (n, port) => port ? { x: 0.02, y: 0.06, w: 0.96, h: 0.76 } : { x: 0, y: 0, w: 1, h: 1 },
        layouts: ['sprint', 'hud', 'ticker', 'scoreboard', 'momentum', 'slamin', 'band', 'diag', 'stamp'],
        themes: ['flashcut', 'stutter', 'dash', 'collide', 'slam'],
        chaos: 0.45
      },
      bridge: {
        region: (n, port) => port ? { x: 0.04, y: 0.10, w: 0.92, h: 0.68 } : { x: 0.10, y: 0.10, w: 0.80, h: 0.80 },
        layouts: ['hud', 'ticker', 'boxed', 'typeon', 'scoreboard'],
        themes: ['stutter', 'wipe', 'dash'],
        chaos: 0.15
      }
    },
    auto_narrative: {
      verse:  {
        region: (n, port) => port ? { x: 0.04, y: 0.08, w: 0.92, h: 0.72 } : { x: 0.04, y: 0.05, w: 0.92, h: 0.90 },
        layouts: ['cinema_sub', 'editorial_margin', 'diary', 'storyboard', 'quote', 'typewriter'],
        themes: ['inkreveal', 'focuspull', 'typefade', 'fade', 'rise'],
        chaos: 0.0
      },
      pre:    {
        region: (n, port) => port ? { x: 0.04, y: 0.08, w: 0.92, h: 0.72 } : { x: 0.06, y: 0.06, w: 0.88, h: 0.88 },
        layouts: ['storyboard', 'chapter_card', 'editorial_margin', 'editorial', 'cinema_sub'],
        themes: ['focuspull', 'inkreveal', 'rise', 'wipe'],
        chaos: 0.0
      },
      chorus: {
        region: (n, port) => port ? { x: 0.03, y: 0.07, w: 0.94, h: 0.74 } : { x: 0.04, y: 0.05, w: 0.92, h: 0.90 },
        layouts: ['chapter_card', 'storyboard', 'cinema_sub', 'editorial_margin', 'headline', 'diary', 'billboard'],
        themes: ['focuspull', 'inkreveal', 'rise', 'fade'],
        chaos: 0.0
      },
      bridge: {
        region: (n, port) => port ? { x: 0.05, y: 0.10, w: 0.90, h: 0.68 } : { x: 0.08, y: 0.08, w: 0.84, h: 0.84 },
        layouts: ['diary', 'cinema_sub', 'chapter_card', 'whisper', 'quote'],
        themes: ['typefade', 'blurfocus', 'inkreveal', 'fade'],
        chaos: 0.0
      }
    },
    auto_letterbox: {
      // Viral Travel-Film Letterbox Narrative Pool: weaves pure bottom-bar subtitles with scenic in-frame corners, vertical poetry, cross-border titles & dual-bar counterpoint!
      verse:  {
        region: () => ({ x: 0, y: 0, w: 1, h: 1 }),
        layouts: ['lb_still', 'lb_corner', 'lb_strip', 'lb_vertical', 'lb_stage', 'lb_dualbar'],
        themes: ['lb_fade', 'lb_track_expand', 'lb_mask_rise', 'lb_lens_bloom', 'lb_karaoke_wave', 'lb_glide'],
        chaos: 0.0
      },
      pre:    {
        region: () => ({ x: 0, y: 0, w: 1, h: 1 }),
        layouts: ['lb_crossbar', 'lb_stage', 'lb_corner', 'lb_dualbar', 'lb_strip', 'lb_hop'],
        themes: ['lb_mask_rise', 'lb_pan_whip', 'lb_karaoke_wave', 'lb_hop', 'lb_track_expand'],
        chaos: 0.0
      },
      chorus: {
        region: () => ({ x: 0, y: 0, w: 1, h: 1 }),
        layouts: ['lb_crossbar', 'lb_skyline', 'lb_hop', 'lb_pulse', 'lb_corner', 'lb_dualbar'],
        themes: ['lb_hop', 'lb_bounce', 'lb_shutter', 'lb_pan_whip', 'lb_karaoke_wave', 'lb_mask_rise'],
        chaos: 0.0
      },
      bridge: {
        region: () => ({ x: 0, y: 0, w: 1, h: 1 }),
        layouts: ['lb_vertical', 'lb_skyline', 'lb_still', 'lb_dualbar', 'lb_corner'],
        themes: ['lb_lens_bloom', 'lb_track_expand', 'lb_fade', 'lb_karaoke_wave'],
        chaos: 0.0
      }
    },
    auto_letterbox_bar: {
      // Strict Bottom-Black-Bar-Only Pool (zero intrusion into movie picture)
      verse:  {
        region: () => ({ x: 0, y: 0, w: 1, h: 1 }),
        layouts: ['lb_still', 'lb_strip', 'lb_stage'],
        themes: ['lb_fade', 'lb_track_expand', 'lb_mask_rise', 'lb_lens_bloom', 'lb_glide'],
        chaos: 0.0
      },
      pre:    {
        region: () => ({ x: 0, y: 0, w: 1, h: 1 }),
        layouts: ['lb_stage', 'lb_strip', 'lb_hop'],
        themes: ['lb_mask_rise', 'lb_karaoke_wave', 'lb_pan_whip', 'lb_hop'],
        chaos: 0.0
      },
      chorus: {
        region: () => ({ x: 0, y: 0, w: 1, h: 1 }),
        layouts: ['lb_hop', 'lb_pulse', 'lb_stage', 'lb_strip'],
        themes: ['lb_hop', 'lb_bounce', 'lb_shutter', 'lb_karaoke_wave', 'lb_pan_whip'],
        chaos: 0.0
      },
      bridge: {
        region: () => ({ x: 0, y: 0, w: 1, h: 1 }),
        layouts: ['lb_still', 'lb_stage', 'lb_strip'],
        themes: ['lb_lens_bloom', 'lb_track_expand', 'lb_fade', 'typefade'],
        chaos: 0.0
      }
    },
    auto_calm: {
      verse:  {
        region: (n, port) => port ? { x: 0.04, y: 0.08, w: 0.92, h: 0.72 } : { x: 0.04, y: 0.06, w: 0.92, h: 0.88 },
        layouts: ['horizon', 'mist', 'whisper', 'drift', 'ripple', 'cinema_sub'],
        themes: ['blurfocus', 'breeze', 'breathe', 'fade'],
        chaos: 0.0
      },
      pre:    {
        region: (n, port) => port ? { x: 0.04, y: 0.08, w: 0.92, h: 0.72 } : { x: 0.06, y: 0.06, w: 0.88, h: 0.88 },
        layouts: ['drift', 'horizon', 'ripple', 'mist', 'whisper'],
        themes: ['breeze', 'breathe', 'blurfocus', 'iris'],
        chaos: 0.0
      },
      chorus: {
        region: (n, port) => port ? { x: 0.04, y: 0.08, w: 0.92, h: 0.72 } : { x: 0.04, y: 0.06, w: 0.92, h: 0.88 },
        layouts: ['horizon', 'ripple', 'mist', 'drift', 'mirror', 'quote'],
        themes: ['breathe', 'blurfocus', 'breeze', 'fade'],
        chaos: 0.0
      },
      bridge: {
        region: (n, port) => port ? { x: 0.05, y: 0.10, w: 0.90, h: 0.68 } : { x: 0.08, y: 0.08, w: 0.84, h: 0.84 },
        layouts: ['whisper', 'mist', 'horizon', 'ripple', 'drift'],
        themes: ['blurfocus', 'breathe', 'breeze'],
        chaos: 0.0
      }
    }
  };

  const THEME_SETS = {
    mixed: ['slam', 'drop', 'zoom', 'spin', 'fade', 'wipe', 'rise', 'pop', 'collide', 'gravity', 'flip', 'swing', 'stretch', 'squash', 'rubber', 'skew', 'fly', 'orbit', 'split', 'iris', 'cascade', 'wave', 'stutter', 'dash', 'flashcut', 'inkreveal', 'focuspull', 'typefade', 'blurfocus', 'breeze', 'breathe'],
    sport: ['stutter', 'dash', 'flashcut', 'slam', 'skew', 'stretch', 'collide'],
    narrative: ['inkreveal', 'focuspull', 'typefade', 'rise', 'wipe', 'fade'],
    letterbox_auto: ['lb_fade', 'lb_track_expand', 'lb_lens_bloom', 'lb_mask_rise', 'lb_glide', 'lb_pan_whip', 'lb_karaoke_wave', 'lb_hop', 'lb_shutter', 'lb_bounce'],
    letterbox_travel: ['lb_mask_rise', 'lb_track_expand', 'lb_karaoke_wave', 'lb_pan_whip', 'lb_shutter', 'lb_lens_bloom'],
    letterbox_still: ['lb_fade', 'lb_track_expand', 'lb_lens_bloom', 'inkreveal', 'typefade'],
    letterbox_hop: ['lb_hop', 'lb_bounce', 'lb_karaoke_wave', 'lb_shutter', 'lb_pan_whip', 'lb_mask_rise'],
    calm: ['blurfocus', 'breeze', 'breathe', 'fade', 'iris', 'rise'],
    energetic: ['stutter', 'dash', 'flashcut', 'collide', 'gravity', 'slam', 'drop', 'pop', 'spin', 'zoom', 'stretch', 'squash', 'rubber', 'fly', 'flip', 'skew'],
    smooth: ['blurfocus', 'breeze', 'breathe', 'inkreveal', 'focuspull', 'fade', 'wipe', 'rise', 'zoom', 'iris', 'split', 'swing', 'cascade', 'wave', 'orbit'],
    letters: ['cascade', 'wave', 'typefade']
  };
  const WORD_FX_OPTIONS = [
    { value: 'auto',         label: '自动（按词义）' },
    { value: 'none',         label: '无词效（静态）' },
    { value: 'boom',         label: '💥 冲击爆裂 (Boom)' },
    { value: 'shake',        label: '⚡ 震动抖击 (Shake)' },
    { value: 'pulse',        label: '💓 节奏脉冲 (Pulse)' },
    { value: 'glitch',       label: '🌈 故障色散 (Glitch)' },
    { value: 'neon_flicker', label: '💡 霓虹闪烁 (Neon)' },
    { value: 'spin',         label: '🌀 旋转落位 (Spin)' },
    { value: 'big',          label: '🔍 弹跳放大 (Pop Big)' },
    { value: 'stretch',      label: '↔ 横向拉伸 (Stretch)' },
    { value: 'dash',         label: '💨 疾驰切入 (Dash)' },
    { value: 'fall',         label: '⬇ 重力坠落 (Fall)' },
    { value: 'rise',         label: '⬆ 轻盈升起 (Rise)' },
    { value: 'float',        label: '☁ 悬浮漂移 (Float)' },
    { value: 'ripple',       label: '〰 水波荡漾 (Ripple)' }
  ];

  const WORD_ENTRY_OPTIONS = [
    { value: 'inherit', label: '跟随本句转场' },
    { value: 'pop',     label: '弹跳放大入场' },
    { value: 'slam',    label: '侧向猛击入场' },
    { value: 'rise',    label: '下方平滑升起' },
    { value: 'drop',    label: '顶部坠落弹停' },
    { value: 'dash',    label: '斜切拉影疾驰' },
    { value: 'blur',    label: '光学散焦拉实' },
    { value: 'spin',    label: '旋入定格' },
    { value: 'fade',    label: '纯粹渐变淡入' }
  ];

  const CUSTOM_LAYOUTS = {};
  function registerLayout(key, def) {
    if (!key || !def || typeof def.build !== 'function') return false;
    CUSTOM_LAYOUTS[key] = def;
    if (!LAYOUT_OPTIONS.some(o => o.value === key)) {
      LAYOUT_OPTIONS.push({
        value: key,
        label: def.label || `扩展：${key}`,
        group: def.group || 'custom'
      });
    }
    return true;
  }

  function buildWordEntryFrom(entryStyle, cx, cy, fs, r, FW, FH) {
    switch (entryStyle) {
      case 'pop':   return { x: cx, y: cy, r, s: 0.25, sx: 0.25, sy: 0.25, alpha: 0 };
      case 'slam':  return { x: cx - FW * 0.28, y: cy, r, s: 1.12, sx: 1.12, sy: 1.12, alpha: 0 };
      case 'rise':  return { x: cx, y: cy + Math.max(46, fs * 0.85), r, s: 1, sx: 1, sy: 1, alpha: 0 };
      case 'drop':  return { x: cx, y: cy - Math.max(70, fs * 1.15), r: r - 8, s: 1, sx: 1, sy: 1, alpha: 0 };
      case 'dash':  return { x: cx - FW * 0.24, y: cy, r, s: 1, sx: 1.18, sy: 0.94, skewX: -0.38, dashTrail: true, alpha: 0 };
      case 'blur':  return { x: cx, y: cy + Math.max(18, fs * 0.22), r, s: 1.06, sx: 1.06, sy: 1.06, blurFrom: 14, alpha: 0 };
      case 'spin':  return { x: cx, y: cy, r: r - 65, s: 0.38, sx: 0.38, sy: 0.38, alpha: 0 };
      case 'fade':  return { x: cx, y: cy, r, s: 1, sx: 1, sy: 1, alpha: 0 };
      default:      return null;
    }
  }

  const SINGLE_THEMES = new Set([
    ...THEME_SETS.mixed,
    'lb_fade', 'lb_track_expand', 'lb_lens_bloom', 'lb_mask_rise', 'lb_glide',
    'lb_pan_whip', 'lb_karaoke_wave', 'lb_hop', 'lb_shutter', 'lb_bounce'
  ]);

  // Offscreen canvas for accurate text measurement
  let _mCanvas = null, _mCtx = null;
  function getMeasCtx() {
    if (!_mCtx) {
      _mCanvas = document.createElement('canvas');
      _mCanvas.width = 4;
      _mCanvas.height = 4;
      _mCtx = _mCanvas.getContext('2d');
    }
    return _mCtx;
  }

  function fontKeyToRole(fontKey) {
    if (fontKey === 'f-serif') return 'editorial_serif';
    if (fontKey === 'f-mono' || fontKey === 'mg-mono' || fontKey === 'mg-mono2') return 'mono_code';
    if (fontKey === 'f-impact' || fontKey === 'f-cond' || fontKey === 'mg-big') return 'bold_display';
    return 'clean_sans';
  }

  function quoteFontName(name) {
    const clean = String(name || '').trim().replace(/["']/g, '');
    if (!clean) return '';
    return /\s|[^\x20-\x7e]/.test(clean) ? `"${clean}"` : clean;
  }

  function getFontSpec(fontKey, packId, fontOpts) {
    const pack = FONT_PACKS[packId] || FONT_PACKS.editorial;
    const base = pack.fonts[fontKey] || pack.fonts['f-black'];
    if (!fontOpts) return base;

    const role = (fontOpts.fontRole && fontOpts.fontRole !== 'auto')
      ? fontOpts.fontRole
      : fontKeyToRole(fontKey);
    const customFonts = fontOpts.customFonts || {};
    const customFam = String(fontOpts.customFontFamily || customFonts[role] || '').trim();
    const lsDelta = Number(fontOpts.letterSpacingDelta || 0);
    const wOver = fontOpts.weightOverride && fontOpts.weightOverride !== 'auto' ? String(fontOpts.weightOverride) : '';
    const forceNoUpper = !!customFam && /kai|song|fang|serif|楷|宋|仿|隶|行|手写/i.test(customFam);

    if (!customFam && !lsDelta && !wOver) return base;

    const spec = { ...base };
    if (customFam) {
      spec.family = `${quoteFontName(customFam)}, ${base.family}`;
      spec.resolvedFamilyName = customFam;
      if (forceNoUpper) spec.upper = false;
      // Avoid squashing calligraphic/serif custom fonts horizontally
      if (/kai|song|fang|serif|楷|宋|仿|隶|行/i.test(customFam)) {
        spec.stretch = Math.max(0.96, spec.stretch);
      }
    }
    if (lsDelta) {
      spec.ls = Math.max(-0.18, Math.min(0.55, (spec.ls || 0) + lsDelta));
    }
    if (wOver) {
      spec.weight = wOver;
      spec.jyBold = Number(wOver) >= 700;
    }
    return spec;
  }

  function formatDisplayText(text, fontKey, packId, fontOpts) {
    const spec = getFontSpec(fontKey, packId, fontOpts);
    const s = String(text || '');
    return spec.upper ? s.toUpperCase() : s;
  }

  function buildCanvasFont(fontKey, sizePx, packId, fontOpts) {
    const spec = getFontSpec(fontKey, packId, fontOpts);
    return `${spec.style} ${spec.weight} ${sizePx}px ${spec.family}`;
  }

  function measureTextBox(text, fontKey, packId, fontOpts) {
    const spec = getFontSpec(fontKey, packId, fontOpts);
    const disp = formatDisplayText(text, fontKey, packId, fontOpts);
    const ctx = getMeasCtx();
    ctx.font = buildCanvasFont(fontKey, 100, packId, fontOpts);
    const m = ctx.measureText(disp);
    const isCJK = CJK_RE.test(disp);
    const effLs = Math.abs(spec.ls || 0) >= 0.004 ? spec.ls * 100 : 0;
    const extraLs = Math.max(0, [...disp].length - 1) * effLs;
    const stretch = isCJK ? Math.max(0.94, spec.stretch) : spec.stretch;
    const rawW = (m.width + extraLs) * stretch;
    const w = Math.max(12, rawW);
    const h = Math.max(70, 100 * (spec.lh || 0.94));
    return { w, h, stretch, extraLs };
  }

  let _activeManualGroups = null;
  let _activeBreakSet = null;
  let _activeManualWordCount = 0;
  let _activeForceSingleRow = false;

  /**
   * Partition words into `targetRows` visually balanced rows, strongly preferring natural
   * phrase breaks after punctuation (commas, periods, semicolons) and avoiding dangling glue words.
   */
  const GLUE_WORD_RE = /^(the|a|an|in|on|at|to|of|for|and|or|but|then|that|with|my|your|our|we|i|的|了|在|和|与|把|被)$/i;
  const PUNCT_END_RE = /[,，、;；.。!！?？:：—–]$/;

  function buildBalancedWordRows(words, targetRows) {
    const n = Array.isArray(words) ? words.length : 0;
    if (!n) return [];
    const R = Math.max(1, Math.min(Math.round(Number(targetRows) || 1), n));
    if (R === 1) return [words.map((_, i) => i)];

    const wLen = words.map(w => {
      const s = String(w || '');
      return CJK_RE.test(s) ? [...s].length * 1.75 : (s.length + 1.25);
    });
    const pref = [0];
    for (let i = 0; i < n; i++) pref.push(pref[i] + wLen[i]);
    const totalW = Math.max(1, pref[n]);
    const ideal = totalW / R;

    // DP: dp[r][i] = min cost to partition words[0..i-1] into r rows
    const INF = 1e12;
    const dp = Array.from({ length: R + 1 }, () => new Float64Array(n + 1).fill(INF));
    const prev = Array.from({ length: R + 1 }, () => new Int16Array(n + 1).fill(-1));
    dp[0][0] = 0;

    for (let r = 1; r <= R; r++) {
      for (let i = r; i <= n - (R - r); i++) {
        for (let j = r - 1; j < i; j++) {
          if (dp[r - 1][j] >= INF) continue;
          const rw = pref[i] - pref[j];
          const ratio = (rw - ideal) / ideal;
          let cost = ratio * ratio;
          if (r < R) {
            const lastWord = String(words[i - 1] || '');
            if (PUNCT_END_RE.test(lastWord)) cost -= 0.42;
            else if (GLUE_WORD_RE.test(lastWord)) cost += 0.22;
          }
          const cand = dp[r - 1][j] + cost;
          if (cand < dp[r][i]) {
            dp[r][i] = cand;
            prev[r][i] = j;
          }
        }
      }
    }

    const groups = [];
    let cur = n;
    for (let r = R; r >= 1; r--) {
      const start = Math.max(0, prev[r][cur]);
      const g = [];
      for (let k = start; k < cur; k++) g.push(k);
      groups.unshift(g);
      cur = start;
    }
    return groups.filter(g => g.length > 0);
  }

  function chunk(ids, words, maxChars) {
    if (_activeForceSingleRow) return [ids.slice()];
    const rows = [];
    let cur = [], len = 0;
    for (const i of ids) {
      const w = words[i];
      const l = CJK_RE.test(w) ? [...w].length * 1.65 : w.length;
      const forceBreak = !!(_activeBreakSet && _activeBreakSet.has(i));
      const allowAutoWrap = !_activeManualGroups;
      if (cur.length && (forceBreak || (allowAutoWrap && len + l > maxChars))) {
        rows.push(cur);
        cur = [];
        len = 0;
      }
      cur.push(i);
      len += l + 1;
    }
    if (cur.length) rows.push(cur);
    return rows;
  }

  const upr = d => {
    let x = ((d + 180) % 360 + 360) % 360 - 180;
    return Math.abs(x) > 90 ? x + (x > 0 ? -180 : 180) : x;
  };

  /**
   * Main Planner: takes prepared lyric lines + Studio config -> returns complete deterministic Plan
   */
  function planTimeline(lines, config) {
    const cfg = Object.assign({
      width: 1920,
      height: 1080,
      safeVerticalUI: true,
      layout: 'auto',
      transition: 'mixed',
      camera: 'auto',
      camAmount: 50,
      chaos: 0.35,
      choreo: true,
      carry: true,
      chorusBg: true,
      fontPack: 'editorial',
      customFonts: {
        bold_display: '',
        clean_sans: '',
        editorial_serif: '',
        mono_code: ''
      },
      letterSpacingDelta: 0,
      fontWeightOverride: 'auto',
      accentColor: '#ff4d6d',
      textColor: '#f4f1ea',
      fontScale: 1.0,
      beatSnap: true,
      showMetaLabels: false,
      audio: null,
      title: '',
      artist: '',
      overrides: {} // lineId -> { layout, transition, accent, yOffset, scale, pacing, heroWord, layerRole, fontRole, beatSnap, directorNote, secType }
    }, config);

    const FW = cfg.width;
    const FH = cfg.height;
    const isPortrait = FW < FH * 0.95;
    const isCinema = FW / Math.max(1, FH) >= 2.05;

    // Effective safe stage rect (9:16 leaves short-video UI room; 2.39:1 cinema uses classic widescreen margins)
    const baseScene = (isPortrait && cfg.safeVerticalUI)
      ? { x: FW * 0.04, y: FH * 0.10, w: FW * 0.92, h: FH * 0.72 }
      : isCinema
        ? { x: FW * 0.05, y: FH * 0.05, w: FW * 0.90, h: FH * 0.90 }
        : { x: FW * 0.03, y: FH * 0.04, w: FW * 0.94, h: FH * 0.92 };

    let W = baseScene.w;
    let H = baseScene.h;
    let RNG = null;

    const RR = () => (RNG ? RNG() : Math.random());
    const rnd = (a, b) => a + RR() * (b - a);
    const pick = a => a[Math.floor(RR() * a.length)];
    const shuffle = a => {
      const out = a.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(RR() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    };
    let activeLineFontOpts = {
      customFonts: cfg.customFonts || {},
      letterSpacingDelta: cfg.letterSpacingDelta || 0,
      weightOverride: cfg.fontWeightOverride || 'auto',
      fontRole: 'auto',
      customFontFamily: ''
    };
    const measure = (text, font) => measureTextBox(text, font, cfg.fontPack, activeLineFontOpts);

    // ---- 38 Kinetic COMPS ----
    function compStack(words) {
      const font = pick(['f-cond', 'f-impact', 'f-black']);
      const maxC = isPortrait ? (words.length > 5 ? 9 : 7) : (words.length > 6 ? 14 : 9);
      const rows = chunk(words.map((_, i) => i), words, maxC);
      const bw = W * rnd(isPortrait ? 0.68 : 0.48, isPortrait ? 0.86 : 0.64);
      const us = rows.map(r => {
        const txt = r.map(i => words[i]).join(CJK_RE.test(words.join('')) ? '' : ' ');
        const m = measure(txt, font);
        const fs = Math.min((100 * bw) / m.w, H * (isPortrait ? 0.16 : 0.32));
        return { ids: r, font, fs, w: (m.w * fs) / 100, h: (m.h * fs) / 100 };
      });
      let tot = us.reduce((a, u) => a + u.h, 0);
      const k = Math.min(1, (H * 0.76) / Math.max(1, tot));
      us.forEach(u => { u.fs *= k; u.w *= k; u.h *= k; });
      tot *= k;
      const align = pick(['left', 'center', 'right']);
      const left = (W - bw * k) / 2;
      const acc = Math.floor(RR() * us.length);
      let y = (H - tot) / 2;
      us.forEach((u, i) => {
        u.y = y + u.h / 2;
        y += u.h;
        u.x = align === 'left' ? left + u.w / 2 : align === 'right' ? left + bw * k - u.w / 2 : W / 2;
        u.r = 0;
        u.mods = (i === acc ? 'acc ' : '') + (i % 2 && RR() < 0.6 ? 'outline' : '');
        const side = i % 2 ? 1 : -1;
        u.from = { x: u.x + side * W * 0.7, y: u.y, r: 0, s: 1 };
      });
      return us;
    }

    function compHero(words) {
      let hi = 0;
      words.forEach((w, i) => { if (w.length > words[hi].length) hi = i; });
      const font = pick(['f-impact', 'f-cond', 'f-black', 'f-serif']);
      const m = measure(words[hi], font);
      const fs = Math.min((100 * W * 0.84) / m.w, (100 * H * (isPortrait ? 0.28 : 0.48)) / m.h);
      const h = (m.h * fs) / 100;
      const r = (words.length > 4 || isPortrait) ? pick([0, 0, -4, 4]) : pick([0, 0, -4, 4, -90]);
      const vert = r === -90;
      const fsv = vert ? Math.min(fs, (100 * H * 0.82) / m.w) : fs;
      const hx = W / 2;
      const us = [{
        ids: [hi], font, fs: fsv, x: hx, y: H / 2, r,
        mods: pick(['', 'acc', 'outline', 'outline acc']),
        from: { x: hx, y: H / 2, r: r + rnd(-20, 20), s: 2.4 }
      }];
      const sm = 'f-mono';
      const ids = words.map((_, i) => i);
      const before = ids.slice(0, hi);
      const after = ids.slice(hi + 1);
      const hw = (m.w * fs) / 100;
      const off = vert ? 0 : h / 2 + Math.abs(Math.sin((r * Math.PI) / 180)) * hw / 2;
      const vh = (m.h * fsv) / 100;
      const sep = CJK_RE.test(words.join('')) ? '' : ' ';
      const side = (grp, dir) => {
        if (!grp.length) return;
        const mm = measure(grp.map(i => words[i]).join(sep), sm);
        const f = Math.min(H * (isPortrait ? 0.04 : 0.05), (100 * W * 0.78) / mm.w);
        const sw = (mm.w * f) / 100;
        const y = vert ? H / 2 : H / 2 + dir * (off + f * 1.05);
        const x = vert ? W / 2 + dir * (vh / 2 + sw / 2 + W * 0.02) : W / 2;
        us.push({ ids: grp, font: sm, fs: f, x, y, r: 0, mods: '', from: { x, y: y + dir * 70, r: 0, s: 1 } });
      };
      side(before, -1);
      side(after, 1);
      return us;
    }

    function compScatter(words) {
      const cols = isPortrait ? 2 : 3;
      const rows = Math.max(3, Math.ceil(words.length / cols));
      const cw = (W * 0.82) / cols;
      const ch = (H * 0.78) / rows;
      const cells = shuffle([...Array(cols * rows).keys()]);
      return words.map((w, i) => {
        const c = cells[i % cells.length];
        const cx = W * 0.09 + ((c % cols) + 0.5) * cw + rnd(-0.05, 0.05) * cw;
        const cy = H * 0.11 + (Math.floor(c / cols) + 0.5) * ch + rnd(-0.04, 0.04) * ch;
        const r = pick(isPortrait ? [0, 0, 0, -7, 7] : [0, 0, 0, -90, 90, -7, 7]);
        const font = pick(['f-cond', 'f-serif', 'f-impact', 'f-black', 'f-mono']);
        const m = measure(w, font);
        const vert = Math.abs(r) === 90;
        const fs = Math.min((100 * (vert ? ch * 0.88 : cw * 0.86)) / m.w, (100 * (vert ? cw : ch) * 0.68) / m.h, H * 0.24);
        return { ids: [i], font, fs, x: cx, y: cy, r, mods: pick(['', '', 'outline', 'acc']), from: { x: cx + rnd(-120, 120), y: cy + rnd(-120, 120), r: r + rnd(-45, 45), s: 0.1 } };
      });
    }

    function compDiag(words) {
      const sep = CJK_RE.test(words.join('')) ? '' : ' ';
      const t = words.join(sep);
      const font = pick(['f-cond', 'f-impact', 'f-black']);
      const m = measure(t, font);
      const r = pick([-11, -7, 7, 11]);
      const fs = Math.min((100 * W * 0.92) / m.w, (100 * H * (isPortrait ? 0.16 : 0.26)) / m.h);
      const rad = (r * Math.PI) / 180;
      const dx = Math.cos(rad) * W;
      const dy = Math.sin(rad) * W;
      const ox = -Math.sin(rad) * ((m.h * fs) / 100) * 1.06;
      const oy = Math.cos(rad) * ((m.h * fs) / 100) * 1.06;
      const us = [{ ids: words.map((_, i) => i), font, fs, x: W / 2, y: H / 2, r, mods: pick(['', 'acc']), from: { x: W / 2 - dx, y: H / 2 - dy, r, s: 1 } }];
      for (const k of [-2, -1, 1, 2]) {
        us.push({ deco: true, text: t, font, fs, x: W / 2 + k * ox, y: H / 2 + k * oy, r, op: 0.30 / Math.abs(k), mods: 'ghost', from: { x: W / 2 + k * ox + k * dx * 0.5, y: H / 2 + k * oy + k * dy * 0.5, r, s: 1 } });
      }
      return us;
    }

    function compCenter(words) {
      const f = pick(['f-cond', 'f-black']);
      const sep = CJK_RE.test(words.join('')) ? '' : ' ';
      if (_activeManualGroups && _activeManualGroups.length >= 2) {
        const rows = _activeManualGroups;
        const us = rows.map(r => {
          const txt = r.map(i => words[i]).join(sep);
          const m = measure(txt, f);
          const fs = Math.min((100 * W * 0.84) / Math.max(1, m.w), H * (isPortrait ? 0.14 : 0.24));
          return { ids: r, font: f, fs, w: (m.w * fs) / 100, h: (m.h * fs) / 100 };
        });
        const commonFs = Math.min(...us.map(u => u.fs));
        us.forEach(u => {
          const txt = u.ids.map(i => words[i]).join(sep);
          const m = measure(txt, f);
          u.fs = commonFs;
          u.w = (m.w * commonFs) / 100;
          u.h = (m.h * commonFs) / 100;
        });
        let tot = us.reduce((a, u) => a + u.h * 1.12, 0);
        const k = Math.min(1, (H * 0.74) / Math.max(1, tot));
        us.forEach(u => { u.fs *= k; u.w *= k; u.h *= k; });
        tot *= k;
        let y = (H - tot) / 2;
        return us.map(u => {
          const cy = y + (u.h * 1.12) / 2;
          y += u.h * 1.12;
          return { ids: u.ids, font: f, fs: u.fs, x: W / 2, y: cy, r: 0, mods: '', from: { x: W / 2, y: cy, r: 0, s: 1 } };
        });
      }
      const t = words.join(sep);
      const m = measure(t, f);
      const fs = Math.min((100 * W * 0.86) / m.w, (100 * H * (isPortrait ? 0.16 : 0.3)) / m.h);
      if (!_activeForceSingleRow && fs < H * (isPortrait ? 0.045 : 0.07) && words.length > 3) return compStack(words);
      return [{ ids: words.map((_, i) => i), font: f, fs, x: W / 2, y: H / 2, r: 0, mods: '', from: { x: W / 2, y: H / 2, r: 0, s: 1 } }];
    }

    function compFlow(words) {
      const bigF = pick(['f-cond', 'f-black', 'f-impact']);
      const smF = pick(['f-serif', 'f-mono']);
      const maxW = W * 0.86;
      const lay = base => {
        const rows = [];
        let row = [], rw = 0;
        words.forEach((w, i) => {
          const sm = isSmall(w) && words.length > 2;
          const f = sm ? smF : bigF;
          const fs = sm ? base * 0.46 : base;
          const m = measure(w, f);
          const ww = (m.w * fs) / 100;
          const hh = (m.h * fs) / 100;
          const gap = base * 0.16;
          const forceBreak = !!(_activeBreakSet && _activeBreakSet.has(i));
          const allowAutoWrap = !_activeForceSingleRow && !_activeManualGroups;
          if (row.length && (forceBreak || (allowAutoWrap && rw + gap + ww > maxW))) {
            rows.push({ row, rw });
            row = [];
            rw = 0;
          }
          row.push({ i, f, fs, ww, hh });
          rw += (row.length > 1 ? gap : 0) + ww;
        });
        if (row.length) rows.push({ row, rw });
        return rows;
      };
      let base = H * (isPortrait ? 0.20 : 0.36);
      let rows;
      for (let k = 0; k < 30; k++) {
        rows = lay(base);
        const th = rows.reduce((a, r) => a + Math.max(...r.row.map(x => x.hh)), 0) * 1.05;
        if (th <= H * 0.78 && rows.every(r => r.rw <= maxW)) break;
        base *= 0.9;
      }
      const tot = rows.reduce((a, r) => a + Math.max(...r.row.map(x => x.hh)) * 1.05, 0);
      const us = [];
      let y = (H - tot) / 2;
      let longest = -1, lw = 0;
      words.forEach((w, i) => { if (!isSmall(w) && w.length > lw) { lw = w.length; longest = i; } });
      for (const r of rows) {
        const rh = Math.max(...r.row.map(x => x.hh));
        let x = (W - r.rw) / 2;
        for (const c of r.row) {
          us.push({ ids: [c.i], font: c.f, fs: c.fs, x: x + c.ww / 2, y: y + rh - c.hh / 2, r: 0, mods: c.i === longest ? 'acc' : '', from: { x: x + c.ww / 2, y: y + rh - c.hh / 2, r: 0, s: 1 } });
          x += c.ww + base * 0.16;
        }
        y += rh * 1.05;
      }
      return us;
    }

    function compStair(words) {
      const f = pick(['f-cond', 'f-black']);
      const n = words.length;
      const ms = words.map(w => measure(w, f));
      const pad = Math.min(W, H) * 0.028;
      let fs = Math.min((100 * (H * 0.8 - pad * n)) / Math.max(1, n) / ms[0].h, H * (isPortrait ? 0.14 : 0.28));
      for (let k = 0; k < 30; k++) {
        const mw = (Math.max(...ms.map(m => m.w)) * fs) / 100;
        if (mw <= W * 0.84 - (n - 1) * W * 0.025 && n * ((ms[0].h * fs) / 100 + pad) <= H * 0.84) break;
        fs *= 0.92;
      }
      const rowH = (ms[0].h * fs) / 100 + pad;
      const step = Math.max(0, (W * 0.84 - (Math.max(...ms.map(m => m.w)) * fs) / 100) / Math.max(1, n - 1));
      const top = (H - rowH * n) / 2;
      return words.map((w, i) => {
        const ww = (ms[i].w * fs) / 100;
        const x = W * 0.08 + i * step + ww / 2;
        const y = top + rowH * (i + 0.5);
        return { ids: [i], font: f, fs, x, y, r: 0, mods: i % 2 ? 'outline' : (i === n - 1 ? 'acc' : ''), from: { x, y, r: 0, s: 1 } };
      });
    }

    function compColumn(words) {
      const f = pick(['f-cond', 'f-impact', 'f-black']);
      const colW = W * rnd(isPortrait ? 0.56 : 0.30, isPortrait ? 0.72 : 0.42);
      const cx = isPortrait ? W / 2 : pick([W * 0.32, W / 2, W * 0.68]);
      const us = words.map((w, i) => {
        const m = measure(w, f);
        const fs = (100 * colW) / m.w;
        return { ids: [i], font: f, fs, h: (m.h * fs) / 100 };
      });
      const pad = Math.min(W, H) * 0.022;
      let tot = us.reduce((a, u) => a + u.h + pad, 0);
      const k = Math.min(1, (H * 0.82) / Math.max(1, tot));
      us.forEach(u => { u.fs *= k; u.h *= k; });
      tot = us.reduce((a, u) => a + u.h + pad, 0);
      let y = (H - tot) / 2;
      const maxH = Math.max(...us.map(q => q.h));
      return us.map((u, i) => {
        const yy = y + u.h / 2 + pad / 2;
        y += u.h + pad;
        return { ids: u.ids, font: f, fs: u.fs, x: cx, y: yy, r: 0, mods: i % 3 === 1 ? 'outline' : (u.h === maxH ? 'acc' : ''), from: { x: cx, y: yy, r: 0, s: 1 } };
      });
    }

    function compSplit(words) {
      const fa = pick(['f-serif', 'f-cond']);
      const fb = fa === 'f-serif' ? pick(['f-cond', 'f-black']) : 'f-serif';
      const sep = CJK_RE.test(words.join('')) ? '' : ' ';
      if (_activeForceSingleRow) {
        const allIds = words.map((_, i) => i);
        const m = measure(words.join(sep), fa);
        const fs = Math.min((100 * W * 0.86) / Math.max(1, m.w), H * (isPortrait ? 0.14 : 0.24));
        return [{ ids: allIds, font: fa, fs, x: W / 2, y: H / 2, r: 0, mods: '', from: { x: W / 2, y: H / 2, r: 0, s: 1 } }];
      }
      const groups = (_activeManualGroups && _activeManualGroups.length >= 2)
        ? _activeManualGroups
        : buildBalancedWordRows(words, Math.min(2, words.length));
      if (groups.length >= 2) {
        if (groups.length === 2) {
          const idsA = groups[0], idsB = groups[1];
          const txtA = idsA.map(i => words[i]).join(sep);
          const txtB = idsB.map(i => words[i]).join(sep);
          const ma = measure(txtA, fa);
          const mb = measure(txtB || ' ', fb);
          const fsa = Math.min((100 * W * 0.76) / Math.max(1, ma.w), H * (isPortrait ? 0.16 : 0.28));
          const fsb = Math.min((100 * W * 0.76) / Math.max(1, mb.w), H * (isPortrait ? 0.16 : 0.28));
          const wa = (ma.w * fsa) / 100;
          const wb = (mb.w * fsb) / 100;
          const out = [{ ids: idsA, font: fa, fs: fsa, x: W * 0.07 + wa / 2, y: H * 0.34, r: 0, mods: '', from: { x: W * 0.07 + wa / 2, y: H * 0.34, r: 0, s: 1 } }];
          if (idsB.length) out.push({ ids: idsB, font: fb, fs: fsb, x: W * 0.93 - wb / 2, y: H * 0.66, r: 0, mods: 'acc', from: { x: W * 0.93 - wb / 2, y: H * 0.66, r: 0, s: 1 } });
          return out;
        }
        // 3+ rows: stack first half cleanly top-left, second half cleanly bottom-right!
        const splitAt = Math.ceil(groups.length / 2);
        const topG = groups.slice(0, splitAt);
        const botG = groups.slice(splitAt);
        const out = [];
        const placeBlock = (rowGroups, font, alignRight, yCenter, mods) => {
          const items = rowGroups.map(ids => {
            const m = measure(ids.map(i => words[i]).join(sep), font);
            const fs = Math.min((100 * W * 0.72) / Math.max(1, m.w), H * (isPortrait ? 0.11 : 0.16));
            return { ids, m, fs };
          });
          const fs = Math.min(...items.map(it => it.fs));
          const rowsData = items.map(it => ({ ids: it.ids, w: (it.m.w * fs) / 100, h: (it.m.h * fs) / 100 }));
          const lh = Math.max(...rowsData.map(r => r.h)) * 1.16;
          const y0 = yCenter - ((rowsData.length - 1) * lh) / 2;
          rowsData.forEach((r, ri) => {
            const x = alignRight ? (W * 0.93 - r.w / 2) : (W * 0.07 + r.w / 2);
            const y = y0 + ri * lh;
            out.push({ ids: r.ids, font, fs, x, y, r: 0, mods, from: { x, y, r: 0, s: 1 } });
          });
        };
        placeBlock(topG, fa, false, H * 0.30, '');
        placeBlock(botG, fb, true, H * 0.70, 'acc');
        return out;
      }
      const m = measure(words.join(sep), fa);
      const fs = Math.min((100 * W * 0.76) / Math.max(1, m.w), H * (isPortrait ? 0.16 : 0.28));
      const wa = (m.w * fs) / 100;
      return [{ ids: words.map((_, i) => i), font: fa, fs, x: W * 0.07 + wa / 2, y: H * 0.5, r: 0, mods: '', from: { x: W * 0.07 + wa / 2, y: H * 0.5, r: 0, s: 1 } }];
    }

    function compGrid(words) {
      const n = words.length;
      const cols = isPortrait ? 2 : (n <= 4 ? 2 : 3);
      const rows = Math.ceil(n / cols);
      const cw = (W * 0.84) / cols;
      const ch = (H * 0.78) / rows;
      const f = pick(['f-cond', 'f-black']);
      return words.map((w, i) => {
        const c = i % cols, r = Math.floor(i / cols);
        const turned = !isPortrait && (i % 4 === 3) && w.length > 3;
        const m = measure(w, f);
        const fs = Math.min((100 * (turned ? ch : cw) * 0.86) / m.w, (100 * (turned ? cw : ch) * 0.70) / m.h);
        const x = W * 0.08 + (c + 0.5) * cw;
        const y = H * 0.11 + (r + 0.5) * ch;
        return { ids: [i], font: f, fs, x, y, r: turned ? -90 : 0, mods: i % 3 === 2 ? 'outline' : '', from: { x, y, r: turned ? -90 : 0, s: 1 } };
      });
    }

    function compZigzag(words) {
      const f = pick(['f-cond', 'f-black', 'f-impact']);
      const dir = pick([-90, 90]);
      const ms = words.map(w => measure(w, f));
      const gap = 0.12;
      const foot = fs => {
        let w = 0, h = 0;
        ms.forEach((m, i) => {
          const v = i % 2 === 1;
          w += ((v ? m.h : m.w) * fs) / 100 + (i ? gap * fs : 0);
          h = Math.max(h, ((v ? m.w : m.h) * fs) / 100);
        });
        return { w, h };
      };
      let fs = H * (isPortrait ? 0.25 : 0.45);
      for (let k = 0; k < 40; k++) {
        const F = foot(fs);
        if (F.w <= W * 0.88 && F.h <= H * 0.82) break;
        fs *= 0.92;
      }
      const F = foot(fs);
      let x = (W - F.w) / 2;
      return words.map((w, i) => {
        const v = i % 2 === 1;
        const m = ms[i];
        const fw = ((v ? m.h : m.w) * fs) / 100;
        const cx = x + fw / 2;
        x += fw + gap * fs;
        return { ids: [i], font: f, fs, x: cx, y: H / 2, r: v ? dir : 0, mods: v ? (i % 4 === 1 ? 'acc' : 'outline') : '', from: { x: cx, y: H / 2, r: v ? dir : 0, s: 1 } };
      });
    }

    function compCross(words) {
      let li = 0;
      words.forEach((w, i) => { if (w.length > words[li].length) li = i; });
      const sf = pick(['f-cond', 'f-impact']);
      const hf = pick(['f-serif', 'f-black', 'f-mono']);
      const dir = pick([-90, 90]);
      const sm = measure(words[li], sf);
      const sfs = Math.min((100 * H * 0.78) / sm.w, (100 * W * 0.22) / sm.h);
      const thick = (sm.h * sfs) / 100;
      const sx = W * pick([0.4, 0.5, 0.6]);
      const L = words.slice(0, li), Rr = words.slice(li + 1);
      const sep = CJK_RE.test(words.join('')) ? '' : ' ';
      const side = (arr, room) => {
        if (!arr.length) return 0;
        const m = measure(arr.join(sep), hf);
        return Math.min((100 * Math.max(40, room)) / m.w, (100 * H * 0.16) / m.h);
      };
      const roomL = sx - thick / 2 - W * 0.05;
      const roomR = W - (sx + thick / 2) - W * 0.05;
      const fl = side(L, roomL), fr = side(Rr, roomR), gap = W * 0.02;
      const us = [{ ids: [li], font: sf, fs: sfs, x: sx, y: H / 2, r: dir, mods: 'acc', from: { x: sx, y: H / 2, r: dir, s: 1 } }];
      if (L.length) {
        const w = (measure(L.join(sep), hf).w * fl) / 100;
        const x = sx - thick / 2 - gap - w / 2;
        us.push({ ids: L.map((_, i) => i), font: hf, fs: fl, x, y: H / 2, r: 0, mods: '', from: { x, y: H / 2, r: 0, s: 1 } });
      }
      if (Rr.length) {
        const w = (measure(Rr.join(sep), hf).w * fr) / 100;
        const x = sx + thick / 2 + gap + w / 2;
        us.push({ ids: Rr.map((_, i) => i + li + 1), font: hf, fs: fr, x, y: H / 2, r: 0, mods: '', from: { x, y: H / 2, r: 0, s: 1 } });
      }
      return us;
    }

    function compFrame(words) {
      let li = 0;
      words.forEach((w, i) => { if (w.length > words[li].length) li = i; });
      const rest = words.map((_, i) => i).filter(i => i !== li);
      const f = pick(['f-mono', 'f-cond']);
      const cf = pick(['f-black', 'f-serif', 'f-impact']);
      const mx = W * 0.06, my = H * 0.07, band = Math.min(W, H) * 0.09;
      const sides = [[], [], [], []];
      rest.forEach((id, k) => sides[Math.min(3, Math.floor((k * 4) / Math.max(1, rest.length)))].push(id));
      const geo = [
        { x: W / 2, y: my + band / 2, r: 0, len: W - 2 * mx - 2 * band },
        { x: W - mx - band / 2, y: H / 2, r: 90, len: H - 2 * my - 2 * band },
        { x: W / 2, y: H - my - band / 2, r: 0, len: W - 2 * mx - 2 * band },
        { x: mx + band / 2, y: H / 2, r: -90, len: H - 2 * my - 2 * band }
      ];
      const sep = CJK_RE.test(words.join('')) ? '' : ' ';
      const us = [];
      sides.forEach((ids, k) => {
        if (!ids.length) return;
        const t = ids.map(i => words[i]).join(sep);
        const m = measure(t, f);
        const g = geo[k];
        const fs = Math.min((100 * g.len * 0.88) / m.w, (100 * band * 0.78) / m.h);
        us.push({ ids, font: f, fs, x: g.x, y: g.y, r: g.r, mods: k === 1 ? 'acc' : '', from: { x: g.x, y: g.y, r: g.r, s: 1 } });
      });
      const cm = measure(words[li], cf);
      const cfs = Math.min((100 * (W - 2 * mx - 2 * band) * 0.78) / cm.w, (100 * (H - 2 * my - 2 * band) * 0.65) / cm.h);
      us.push({ ids: [li], font: cf, fs: cfs, x: W / 2, y: H / 2, r: 0, mods: pick(['', 'outline']), from: { x: W / 2, y: H / 2, r: 0, s: 1 } });
      return us;
    }

    function compTower(words) {
      let li = 0;
      words.forEach((w, i) => { if (w.length > words[li].length) li = i; });
      const f = pick(['f-cond', 'f-impact']);
      const left = pick([true, false]);
      const m = measure(words[li], f);
      const fs = Math.min((100 * H * 0.82) / m.w, (100 * W * 0.24) / m.h);
      const thick = (m.h * fs) / 100;
      const tx = left ? W * 0.05 + thick / 2 : W * 0.95 - thick / 2;
      const us = [{ ids: [li], font: f, fs, x: tx, y: H / 2, r: left ? -90 : 90, mods: 'acc', from: { x: tx, y: H / 2, r: left ? -90 : 90, s: 1 } }];
      const rest = words.map((_, i) => i).filter(i => i !== li);
      if (!rest.length) return us;
      const rx0 = left ? tx + thick / 2 + W * 0.04 : W * 0.06;
      const rx1 = left ? W * 0.94 : tx - thick / 2 - W * 0.04;
      const rw = Math.max(120, rx1 - rx0);
      const sub = rest.map(i => words[i]);
      const w0 = W, h0 = H;
      W = rw; H = h0 * 0.84;
      let st;
      try { st = compStack(sub); } finally { W = w0; H = h0; }
      for (const u of st) {
        u.ids = u.ids.map(k => rest[k]);
        u.x += rx0;
        u.y += H * 0.08;
        u.from = { x: u.x, y: u.y, r: u.r || 0, s: 1 };
        us.push(u);
      }
      return us;
    }

    function compChaos(words) {
      const n = words.length;
      const cols = isPortrait ? 2 : (n <= 4 ? 2 : n <= 6 ? 3 : 4);
      const rows = Math.ceil(n / cols);
      const cw = (W * 0.86) / cols;
      const ch = (H * 0.80) / rows;
      const cells = shuffle([...Array(cols * rows).keys()]);
      return words.map((w, i) => {
        const c = cells[i];
        const r = pick(isPortrait ? [0, 0, -8, 8, -14, 14] : [0, 0, 0, 90, -90, -7, 7]);
        const f = pick(['f-cond', 'f-serif', 'f-impact', 'f-black', 'f-mono']);
        const m = measure(w, f);
        const vert = Math.abs(r) === 90;
        const big = 0.58 + Math.min(0.42, w.length / 12);
        const fs = Math.min((100 * (vert ? ch : cw) * 0.9 * big) / m.w, (100 * (vert ? cw : ch) * 0.78 * big) / m.h);
        const x = W * 0.07 + ((c % cols) + 0.5) * cw;
        const y = H * 0.1 + (Math.floor(c / cols) + 0.5) * ch;
        return { ids: [i], font: f, fs, x, y, r, mods: pick(['', '', 'outline', 'acc']), from: { x, y, r, s: 1 } };
      });
    }

    function compArc(words) {
      const f = pick(['f-cond', 'f-black', 'f-impact']);
      const down = RR() < 0.35;
      const ms = words.map(w => measure(w, f));
      const n = words.length;
      const span = (Math.min(100, 46 + n * 9) * Math.PI) / 180;
      const gap = 0.26;
      let fs = H * (isPortrait ? 0.2 : 0.38), R = 300, L = 100, hh = 50;
      for (let k = 0; k < 50; k++) {
        hh = (ms[0].h * fs) / 100;
        L = ms.reduce((a, m) => a + (m.w * fs) / 100, 0) + gap * fs * (n - 1);
        R = L / span;
        const ew = 2 * R * Math.sin(span / 2) + hh * 1.1;
        const eh = R * (1 - Math.cos(span / 2)) + hh * 1.5;
        if (ew <= W * 0.90 && eh <= H * 0.76) break;
        fs *= 0.94;
      }
      const eh = R * (1 - Math.cos(span / 2)) + hh;
      const top = (H - eh) / 2;
      const cy = down ? top + eh - hh / 2 - R : top + hh / 2 + R;
      let acc = -span / 2, big = 0;
      ms.forEach((m, i) => { if (m.w > ms[big].w) big = i; });
      return ms.map((m, i) => {
        const ww = (m.w * fs) / 100;
        const a = acc + (ww / 2) / R;
        acc += (ww + gap * fs) / R;
        const x = W / 2 + R * Math.sin(a);
        const y = down ? cy + R * Math.cos(a) : cy - R * Math.cos(a);
        const r = ((down ? -a : a) * 180) / Math.PI;
        return { ids: [i], font: f, fs, x, y, r, mods: i === big ? 'acc' : (i % 3 === 1 ? 'outline' : ''), from: { x: W / 2, y: cy, r: 0, s: 0.2 } };
      });
    }

    function compPyramid(words) {
      const f = pick(['f-cond', 'f-black', 'f-impact']);
      const n = words.length;
      const sizes = [];
      let left = n, k = 1;
      while (left > 0) { sizes.push(Math.min(k, left)); left -= k; k++; }
      if (sizes.length > 1 && sizes[sizes.length - 1] < sizes[sizes.length - 2] - 1) {
        const l = sizes.pop(); sizes[sizes.length - 1] += l;
      }
      const inv = RR() < 0.3;
      if (inv) sizes.reverse();
      const rows = [];
      let i = 0;
      for (const z of sizes) { rows.push(words.slice(i, i + z).map((_, j) => i + j)); i += z; }
      const sep = CJK_RE.test(words.join('')) ? '' : ' ';
      const R = rows.length;
      const us = rows.map((r, j) => {
        const t = r.map(q => words[q]).join(sep);
        const m = measure(t, f);
        const frac = R > 1 ? (inv ? 1 - j / (R - 1) : j / (R - 1)) : 1;
        const tw = W * (0.34 + 0.56 * frac);
        const fs = Math.min((100 * tw) / m.w, (100 * H * (isPortrait ? 0.16 : 0.28)) / m.h);
        return { ids: r, font: f, fs, w: (m.w * fs) / 100, h: (m.h * fs) / 100 };
      });
      let tot = us.reduce((a, u) => a + u.h, 0) * 1.05;
      const sc = Math.min(1, (H * 0.80) / Math.max(1, tot));
      us.forEach(u => { u.fs *= sc; u.w *= sc; u.h *= sc; });
      tot *= sc;
      let y = (H - tot) / 2;
      const tip = inv ? R - 1 : 0;
      return us.map((u, j) => {
        const yy = y + u.h / 2;
        y += u.h * 1.05;
        return { ids: u.ids, font: u.font, fs: u.fs, x: W / 2, y: yy, r: 0, mods: j === tip ? 'acc' : (j % 2 ? 'outline' : ''), from: { x: W / 2, y: inv ? -H * 0.2 : H * 1.2, r: 0, s: 1 } };
      });
    }

    function compInitial(words) {
      const cf = pick(['f-serif', 'f-black', 'f-impact']);
      const ch = ([...(words[0] || 'A')][0]) || 'A';
      const cm = measure(ch, cf);
      const cfs = Math.min((100 * H * (isPortrait ? 0.36 : 0.78)) / cm.h, (100 * W * 0.34) / cm.w);
      const cw = (cm.w * cfs) / 100;
      const left = RR() < 0.65;
      const cx = left ? W * 0.05 + cw / 2 : W * 0.95 - cw / 2;
      const us = [{ deco: true, text: ch, font: cf, fs: cfs, x: cx, y: H / 2, r: 0, op: 0.9, mods: 'acc', from: { x: cx, y: H / 2, r: 0, s: 1.4 } }];
      const rx0 = left ? cx + cw / 2 + W * 0.04 : W * 0.05;
      const rx1 = left ? W * 0.95 : cx - cw / 2 - W * 0.04;
      const rw = Math.max(120, rx1 - rx0);
      const w0 = W, h0 = H;
      W = rw; H = h0 * 0.78;
      let st;
      try { st = words.length <= 3 ? compStair(words) : compStack(words); } finally { W = w0; H = h0; }
      for (const u of st) {
        u.x += rx0; u.y += H * 0.11;
        u.from = { x: u.x, y: u.y, r: u.r || 0, s: 1 };
        u.mods = (u.mods || '').replace('acc', '').trim();
        us.push(u);
      }
      return us;
    }

    function compCaps(words) {
      const fa = pick(['f-black', 'f-impact', 'f-cond']);
      const fb = pick(['f-serif', 'f-mono']);
      const n = words.length;
      const pad = H * 0.014;
      const us = words.map((w, i) => {
        const sm = isSmall(w) && n > 2;
        const f = sm ? fb : (i % 2 ? fb : fa);
        const m = measure(w, f);
        const tw = sm ? W * 0.26 : (i % 2 ? W * 0.56 : W * 0.80);
        const fs = Math.min((100 * tw) / m.w, (100 * H * (isPortrait ? 0.16 : 0.30)) / m.h);
        return { ids: [i], font: f, fs, w: (m.w * fs) / 100, h: (m.h * fs) / 100, sm };
      });
      let tot = us.reduce((a, u) => a + u.h + pad, 0);
      const k = Math.min(1, (H * 0.78) / Math.max(1, tot));
      us.forEach(u => { u.fs *= k; u.w *= k; u.h *= k; });
      tot = us.reduce((a, u) => a + u.h + pad, 0);
      let y = (H - tot) / 2;
      let big = 0;
      us.forEach((u, i) => { if (u.fs * u.w > us[big].fs * us[big].w) big = i; });
      return us.map((u, i) => {
        const yy = y + u.h / 2;
        y += u.h + pad;
        const side = u.sm ? 0.5 : (i % 2 ? 0.70 : 0.32);
        const x = Math.min(W * 0.94 - u.w / 2, Math.max(W * 0.06 + u.w / 2, W * side));
        return { ids: u.ids, font: u.font, fs: u.fs, x, y: yy, r: 0, mods: i === big ? 'acc' : (u.font === fb && !u.sm ? '' : (i % 3 === 2 ? 'outline' : '')), from: { x: i % 2 ? W * 1.3 : -W * 0.3, y: yy, r: 0, s: 1 } };
      });
    }

    function compClimb(words) {
      const f = pick(['f-cond', 'f-black', 'f-impact']);
      const n = words.length;
      const ms = words.map(w => measure(w, f));
      const mir = RR() < 0.4;
      const grow = i => 0.55 + (0.45 * i) / Math.max(1, n - 1);
      let fs = H * (isPortrait ? 0.16 : 0.28);
      for (let k = 0; k < 40; k++) {
        const mw = Math.max(...ms.map((m, i) => (m.w * fs * grow(i)) / 100));
        const th = ms.reduce((a, m, i) => a + (m.h * fs * grow(i)) / 100, 0) * 1.04;
        if (mw <= W * 0.68 && th <= H * 0.78) break;
        fs *= 0.93;
      }
      const hs = ms.map((m, i) => ((m.h * fs * grow(i)) / 100) * 1.04);
      const ws = ms.map((m, i) => (m.w * fs * grow(i)) / 100);
      const tot = hs.reduce((a, b) => a + b, 0);
      let y = (H - tot) / 2;
      return words.map((w, i) => {
        const t0 = n > 1 ? i / (n - 1) : 0.5;
        const t = mir ? 1 - t0 : t0;
        const x0 = W * 0.06 + ws[i] / 2, x1 = W * 0.94 - ws[i] / 2;
        const x = x0 + (x1 - x0) * t;
        const yy = y + hs[i] / 2;
        y += hs[i];
        return { ids: [i], font: f, fs: fs * grow(i), x, y: yy, r: 0, mods: i === n - 1 ? 'acc' : (i % 2 ? 'outline' : ''), from: { x: x - W * 0.15, y: yy - H * 0.18, r: 0, s: 1 } };
      });
    }

    function compWave(words) {
      const f = pick(['f-cond', 'f-black', 'f-impact', 'f-serif']);
      const n = words.length;
      const ms = words.map(w => measure(w, f));
      const gap = 0.36, ph = rnd(0, Math.PI);
      let fs = H * (isPortrait ? 0.14 : 0.28);
      for (let k = 0; k < 40; k++) {
        const tw = ms.reduce((a, m) => a + (m.w * fs) / 100, 0) + gap * fs * (n - 1);
        if (tw <= W * 0.90 && (ms[0].h * fs) / 100 <= H * 0.28) break;
        fs *= 0.94;
      }
      const tw = ms.reduce((a, m) => a + (m.w * fs) / 100, 0) + gap * fs * (n - 1);
      const A = Math.min(H * 0.16, (H * 0.8 - (ms[0].h * fs) / 100) / 2);
      let x = (W - tw) / 2, big = 0;
      ms.forEach((m, i) => { if (m.w > ms[big].w) big = i; });
      return words.map((w, i) => {
        const ww = (ms[i].w * fs) / 100;
        const cx = x + ww / 2;
        x += ww + gap * fs;
        const t = (cx / W) * Math.PI * 1.6 + ph;
        const y = H / 2 + A * Math.sin(t);
        const r = Math.cos(t) * 6;
        return { ids: [i], font: f, fs, x: cx, y, r, mods: i === big ? 'acc' : (i % 3 === 2 ? 'outline' : ''), from: { x: cx, y: y + (i % 2 ? H * 0.28 : -H * 0.28), r: 0, s: 1 } };
      });
    }

    function compSandwich(words) {
      const n = words.length;
      const bf = pick(['f-black', 'f-impact', 'f-cond']);
      const sf = pick(['f-mono', 'f-serif']);
      const big = (idx, yf, fromY) => {
        const m = measure(words[idx], bf);
        const fs = Math.min((100 * W * 0.84) / m.w, (100 * H * (isPortrait ? 0.18 : 0.30)) / m.h);
        return { ids: [idx], font: bf, fs, x: W / 2, y: H * yf, r: 0, h: (m.h * fs) / 100, mods: '', from: { x: W / 2, y: fromY, r: 0, s: 1 } };
      };
      const top = big(0, 0.26, -H * 0.25);
      const bot = big(n - 1, 0.74, H * 1.25);
      bot.mods = 'acc';
      const mid = words.map((_, i) => i).slice(1, -1);
      const room = Math.max(H * 0.16, H * 0.48 - (top.h + bot.h) / 2);
      const us = [top, bot];
      const sep = CJK_RE.test(words.join('')) ? '' : ' ';
      if (mid.length) {
        const rows = chunk(mid, words, isPortrait ? 10 : 18);
        const rh = Math.max(H * 0.03, (room * 0.82) / rows.length);
        rows.forEach((r, j) => {
          const m = measure(r.map(i => words[i]).join(sep), sf);
          const fs = Math.min((100 * W * 0.76) / m.w, (100 * rh * 0.88) / m.h);
          const y = H / 2 + (j - (rows.length - 1) / 2) * rh;
          us.push({ ids: r, font: sf, fs, x: W / 2, y, r: 0, mods: '', from: { x: W / 2, y, r: 0, s: 0.2 } });
        });
      }
      top.y = Math.min(top.y, H / 2 - room / 2 - top.h / 2);
      bot.y = Math.max(bot.y, H / 2 + room / 2 + bot.h / 2);
      return us.map(u => { const o = { ...u }; delete o.h; return o; });
    }

    function compBillboard(words) {
      let k = 0;
      words.forEach((w, i) => { if ((!isSmall(w) && w.length > words[k].length) || isSmall(words[k])) k = i; });
      const df = pick(['f-black', 'f-impact']);
      const dm = measure(words[k], df);
      const dfs = Math.min((100 * W * 0.94) / dm.w, (100 * H * (isPortrait ? 0.36 : 0.68)) / dm.h);
      const us = [{ deco: true, text: words[k], font: df, fs: dfs, x: W / 2, y: H / 2, r: 0, op: 0.18, mods: 'outline', from: { x: W / 2, y: H / 2, r: 0, s: 1.15 } }];
      const w0 = W, h0 = H;
      W = w0 * 0.86; H = h0 * 0.62;
      let st;
      try { st = words.length <= 3 ? compCenter(words) : compStack(words); } finally { W = w0; H = h0; }
      for (const u of st) { u.x += W * 0.07; u.y += H * 0.19; u.from = { x: u.x, y: u.y, r: 0, s: 1 }; us.push(u); }
      return us;
    }

    function compSpiral(words) {
      const f = pick(['f-cond', 'f-black', 'f-impact']);
      const ms = words.map(w => measure(w, f));
      const n = words.length, cx = W / 2, cy = H / 2;
      const R0 = Math.min(W, H) * 0.36, gap = 0.4;
      const sx = Math.min(1.25, (W * 0.4) / R0);
      let fs = Math.min(W, H) * 0.16, ok = false;
      for (let k = 0; k < 50 && !ok; k++) {
        let th = -Math.PI * 0.95, R = R0; ok = true;
        for (const m of ms) {
          const ww = (m.w * fs) / 100 + gap * fs;
          th += ww / R;
          R = R0 * (1 - (0.42 * (th + Math.PI * 0.95)) / (Math.PI * 2));
          if (R < R0 * 0.4) ok = false;
        }
        if (!ok) fs *= 0.93;
      }
      let th = -Math.PI * 0.95, R = R0;
      return ms.map((m, i) => {
        const ww = (m.w * fs) / 100;
        const a = th + (ww / 2) / R;
        th += (ww + gap * fs) / R;
        R = R0 * (1 - (0.42 * (th + Math.PI * 0.95)) / (Math.PI * 2));
        const rr = R0 * (1 - (0.42 * (a + Math.PI * 0.95)) / (Math.PI * 2));
        const x = cx + rr * Math.cos(a) * sx;
        const y = cy + rr * Math.sin(a);
        return { ids: [i], font: f, fs, x, y, r: upr((a * 180) / Math.PI + 90), mods: i === n - 1 ? 'acc' : (i % 3 === 1 ? 'outline' : ''), from: { x: cx, y: cy, r: 0, s: 0.15 } };
      });
    }

    function compCorner(words) {
      const f = pick(['f-cond', 'f-black', 'f-impact']);
      const n = words.length, h = Math.ceil(n / 2);
      const A = words.map((_, i) => i).slice(0, h);
      const B = words.map((_, i) => i).slice(h);
      const sep = CJK_RE.test(words.join('')) ? '' : ' ';
      const ma = measure(A.map(i => words[i]).join(sep), f);
      const fa = Math.min((100 * W * 0.78) / ma.w, (100 * H * (isPortrait ? 0.14 : 0.22)) / ma.h);
      const ha = (ma.h * fa) / 100, wa = (ma.w * fa) / 100;
      const us = [{ ids: A, font: f, fs: fa, x: W * 0.05 + wa / 2, y: H * 0.08 + ha / 2, r: 0, mods: '', from: { x: -W * 0.3, y: H * 0.08 + ha / 2, r: 0, s: 1 } }];
      if (B.length) {
        const mb = measure(B.map(i => words[i]).join(sep), f);
        const fb = Math.min((100 * (H * 0.84 - ha)) / mb.w, (100 * W * 0.22) / mb.h);
        const hb = (mb.h * fb) / 100, wb = (mb.w * fb) / 100;
        us.push({ ids: B, font: f, fs: fb, x: W * 0.95 - hb / 2, y: H * 0.08 + ha + H * 0.03 + wb / 2, r: 90, mods: 'acc', from: { x: W * 0.95 - hb / 2, y: H * 1.25, r: 90, s: 1 } });
      }
      return us;
    }

    function compEcho(words) {
      const f = pick(['f-cond', 'f-black', 'f-impact']);
      const sep = CJK_RE.test(words.join('')) ? '' : ' ';
      const t = words.join(sep);
      const m = measure(t, f);
      const fs = Math.min((100 * W * 0.86) / m.w, (100 * H * (isPortrait ? 0.14 : 0.22)) / m.h);
      const h = (m.h * fs) / 100;
      const us = [];
      const y3 = H * 0.56 + h * 0.5;
      [[0.5, 0.22, 2.25], [0.72, 0.45, 1.2]].forEach(([k, op, d]) => {
        us.push({ deco: true, text: t, font: f, fs: fs * k, x: W / 2, y: y3 - h * d, r: 0, op, mods: '', from: { x: W / 2, y: y3, r: 0, s: k } });
      });
      us.push({ ids: words.map((_, i) => i), font: f, fs, x: W / 2, y: y3, r: 0, mods: 'acc', from: { x: W / 2, y: H * 0.5, r: 0, s: 0.5 } });
      return us;
    }

    function compMirror(words) {
      const f = pick(['f-cond', 'f-black', 'f-serif', 'f-impact']);
      const sep = CJK_RE.test(words.join('')) ? '' : ' ';
      const t = words.join(sep);
      const m = measure(t, f);
      const fs = Math.min((100 * W * 0.86) / m.w, (100 * H * (isPortrait ? 0.16 : 0.28)) / m.h);
      const h = (m.h * fs) / 100, y = H * 0.44;
      return [
        { ids: words.map((_, i) => i), font: f, fs, x: W / 2, y, r: 0, mods: '', from: { x: W / 2, y: y - H * 0.18, r: 0, s: 1 } },
        { deco: true, text: t, font: f, fs, x: W / 2, y: y + h * 1.02, r: 0, op: 0.28, mods: 'mirror', from: { x: W / 2, y: y + h * 1.02 + H * 0.18, r: 0, s: 1 } }
      ];
    }

    function compQuote(words) {
      const f = 'f-serif';
      const rows = chunk(words.map((_, i) => i), words, isPortrait ? 9 : (words.length > 6 ? 16 : 12));
      const qm = measure('“', f);
      const qfs = Math.min(H * (isPortrait ? 0.25 : 0.48), (100 * H * 0.45) / qm.h);
      const qw = (qm.w * qfs) / 100;
      const tw = Math.max(W * 0.55, W * 0.9 - 2 * qw);
      const sep = CJK_RE.test(words.join('')) ? '' : ' ';
      const us = [];
      let tot = 0;
      const rs = rows.map(r => {
        const m = measure(r.map(i => words[i]).join(sep), f);
        const fs = Math.min((100 * tw) / m.w, (100 * H * (isPortrait ? 0.12 : 0.22)) / m.h);
        tot += (m.h * fs) / 100;
        return { r, fs, h: (m.h * fs) / 100 };
      });
      const k = Math.min(1, (H * 0.64) / Math.max(1, tot));
      let y = (H - tot * k) / 2;
      rs.forEach((o, j) => {
        const hh = o.h * k;
        us.push({ ids: o.r, font: f, fs: o.fs * k, x: W / 2, y: y + hh / 2, r: 0, mods: j === rs.length - 1 ? 'acc' : '', from: { x: W / 2, y: y + hh / 2 + H * 0.05, r: 0, s: 1 } });
        y += hh;
      });
      us.push({ deco: true, text: '“', font: f, fs: qfs, x: W * 0.06 + qw / 2, y: H * 0.30, r: 0, op: 0.5, mods: 'acc', from: { x: W * 0.06 + qw / 2, y: H * 0.30, r: 0, s: 1.3 } });
      us.push({ deco: true, text: '”', font: f, fs: qfs, x: W * 0.94 - qw / 2, y: H * 0.72, r: 0, op: 0.5, mods: 'acc', from: { x: W * 0.94 - qw / 2, y: H * 0.72, r: 0, s: 1.3 } });
      return us;
    }

    function compTypewriter(words) {
      const f = 'f-mono';
      const rows = chunk(words.map((_, i) => i), words, isPortrait ? 10 : 14);
      const sep = CJK_RE.test(words.join('')) ? '' : ' ';
      let fs = H * (isPortrait ? 0.08 : 0.13);
      for (let k = 0; k < 40; k++) {
        const mw = (Math.max(...rows.map(r => measure(r.map(i => words[i]).join(sep), f).w)) * fs) / 100;
        if (mw <= W * 0.76 && rows.length * fs * 1.28 <= H * 0.68) break;
        fs *= 0.93;
      }
      const lh = fs * 1.28;
      const top = (H - rows.length * lh) / 2;
      const x0 = W * 0.10;
      const us = [];
      let lastEnd = 0, lastY = 0;
      rows.forEach((r, j) => {
        const t = r.map(i => words[i]).join(sep);
        const w = (measure(t, f).w * fs) / 100;
        const y = top + lh * (j + 0.5);
        us.push({ ids: r, font: f, fs, x: x0 + w / 2, y, r: 0, mods: j === rows.length - 1 ? 'acc' : '', from: { x: x0 + w / 2, y, r: 0, s: 1 } });
        lastEnd = x0 + w;
        lastY = y;
      });
      us.push({ deco: true, text: '▌', font: f, fs, x: lastEnd + fs * 0.45, y: lastY, r: 0, op: 0.85, mods: 'acc', from: { x: lastEnd + fs * 0.45, y: lastY, r: 0, s: 1 } });
      return us;
    }

    function compHeadline(words) {
      let k = 0;
      words.forEach((w, i) => { if ((!isSmall(w) && w.length > words[k].length) || isSmall(words[k])) k = i; });
      const before = words.map((_, i) => i).slice(0, k);
      const after = words.map((_, i) => i).slice(k + 1);
      const hf = pick(['f-black', 'f-impact', 'f-cond']);
      const hm = measure(words[k], hf);
      const hfs = Math.min((100 * W * 0.86) / hm.w, (100 * H * (isPortrait ? 0.22 : 0.40)) / hm.h);
      const hh = (hm.h * hfs) / 100;
      const us = [{ ids: [k], font: hf, fs: hfs, x: W / 2, y: H / 2, r: 0, mods: 'acc', from: { x: W / 2, y: H / 2, r: 0, s: 1.3 } }];
      const sep = CJK_RE.test(words.join('')) ? '' : ' ';
      const side = (ids, dir, f) => {
        if (!ids.length) return;
        const m = measure(ids.map(i => words[i]).join(sep), f);
        const fs = Math.min((100 * W * 0.78) / m.w, H * (isPortrait ? 0.05 : 0.07));
        const y = H / 2 + dir * (hh / 2 + fs * 0.95);
        us.push({ ids, font: f, fs, x: W / 2, y, r: 0, mods: '', from: { x: W / 2, y: y + dir * H * 0.1, r: 0, s: 1 } });
      };
      side(before, -1, 'f-mono');
      side(after, 1, 'f-serif');
      return us;
    }

    function compPillars(words) {
      const f = pick(['f-cond', 'f-black', 'f-impact']);
      const n = words.length, h = Math.ceil(n / 2);
      const G = [words.map((_, i) => i).slice(0, h), words.map((_, i) => i).slice(h)].filter(g => g.length);
      const sep = CJK_RE.test(words.join('')) ? '' : ' ';
      const us = [];
      G.forEach((g, j) => {
        const m = measure(g.map(i => words[i]).join(sep), f);
        const fs = Math.min((100 * H * 0.78) / m.w, (100 * W * 0.22) / m.h);
        const x = G.length > 1 ? W * (j ? 0.64 : 0.36) : W / 2;
        us.push({ ids: g, font: f, fs, x, y: H / 2, r: -90, mods: j ? 'acc' : 'outline', from: { x, y: j ? -H * 0.35 : H * 1.35, r: -90, s: 1 } });
      });
      return us;
    }

    function compBanners(words) {
      const f = pick(['f-cond', 'f-impact', 'f-black']);
      const n = words.length;
      const ms = words.map(w => measure(w, f));
      const cw = (W * 0.86) / Math.max(1, n);
      const fs = Math.min(...ms.map(m => Math.min((100 * H * 0.72) / m.w, (100 * cw * 0.82) / m.h)));
      const maxLen = Math.max(...ms.map(m => (m.w * fs) / 100));
      return words.map((w, i) => {
        const len = (ms[i].w * fs) / 100;
        const x = W * 0.07 + cw * (i + 0.5);
        const y = H * 0.1 + len / 2;
        return { ids: [i], font: f, fs, x, y, r: 90, mods: i % 2 ? 'outline' : (len === maxLen ? 'acc' : ''), from: { x, y: -len, r: 90, s: 1 } };
      });
    }

    function compFan(words) {
      const f = pick(['f-cond', 'f-black', 'f-impact']);
      const n = words.length;
      const ms = words.map(w => measure(w, f));
      const ox = W / 2, oy = H * 0.94;
      const spread = (Math.min(140, 30 + n * 20) * Math.PI) / 180;
      let fs = Math.min(W, H) * 0.2;
      const maxW = Math.max(...ms.map(m => m.w));
      for (let k = 0; k < 40; k++) {
        if ((maxW * fs) / 100 + H * 0.12 + (ms[0].h * fs) / 100 <= Math.min(H * 0.80, W * 0.44)) break;
        fs *= 0.93;
      }
      const inner = H * 0.12;
      return words.map((w, i) => {
        const a = -Math.PI / 2 - spread / 2 + spread * (n > 1 ? i / (n - 1) : 0.5);
        const len = (ms[i].w * fs) / 100;
        const d = inner + len / 2;
        const x = ox + d * Math.cos(a), y = oy + d * Math.sin(a);
        const rr = upr((a * 180) / Math.PI);
        return { ids: [i], font: f, fs, x, y, r: rr, mods: i === n - 1 ? 'acc' : (i % 2 ? 'outline' : ''), from: { x: ox, y: oy, r: rr, s: 0.2 } };
      });
    }

    function compRansom(words) {
      const faces = ['f-cond', 'f-serif', 'f-impact', 'f-black', 'f-mono'];
      const maxW = W * 0.86;
      const wcfg = words.map((w, i) => ({
        f: faces[(i * 3 + hashStr(w)) % faces.length],
        k: 0.62 + ((hashStr(w) >>> 3) % 45) / 100,
        r: ((hashStr(w) >>> 5) % 9) - 4
      }));
      const lay = base => {
        const rows = []; let row = [], rw = 0;
        words.forEach((w, i) => {
          const c = wcfg[i], m = measure(w, c.f), fs = base * c.k;
          const ww = (m.w * fs) / 100, hh = (m.h * fs) / 100, gap = base * 0.18;
          if (row.length && rw + gap + ww > maxW) { rows.push({ row, rw }); row = []; rw = 0; }
          row.push({ i, c, fs, ww, hh });
          rw += (row.length > 1 ? gap : 0) + ww;
        });
        if (row.length) rows.push({ row, rw });
        return rows;
      };
      let base = H * (isPortrait ? 0.18 : 0.28), rows;
      for (let k = 0; k < 40; k++) {
        rows = lay(base);
        const th = rows.reduce((a, r) => a + Math.max(...r.row.map(x => x.hh)) * 1.12, 0);
        if (th <= H * 0.78 && rows.every(r => r.rw <= maxW)) break;
        base *= 0.92;
      }
      const tot = rows.reduce((a, r) => a + Math.max(...r.row.map(x => x.hh)) * 1.12, 0);
      const us = [];
      let y = (H - tot) / 2;
      for (const r of rows) {
        const rh = Math.max(...r.row.map(x => x.hh)) * 1.12;
        let x = (W - r.rw) / 2;
        for (const c of r.row) {
          us.push({ ids: [c.i], font: c.c.f, fs: c.fs, x: x + c.ww / 2, y: y + rh / 2, r: c.c.r, mods: c.i % 4 === 1 ? 'acc' : (c.i % 4 === 3 ? 'outline' : ''), from: { x: x + c.ww / 2, y: y + rh / 2, r: c.c.r * 4, s: 0.1 } });
          x += c.ww + base * 0.18;
        }
        y += rh;
      }
      return us;
    }

    function compTilt(words) {
      const st = compStack(words);
      st.forEach((u, i) => {
        u.r = i % 2 ? 3.8 : -3.8;
        u.fs *= 0.92;
        u.from = { x: u.x + (i % 2 ? W * 0.6 : -W * 0.6), y: u.y, r: u.r * 3, s: 1 };
      });
      return st;
    }

    function compBookends(words) {
      const n = words.length;
      const f = pick(['f-cond', 'f-impact']);
      const side = (idx, left) => {
        const m = measure(words[idx], f);
        const fs = Math.min((100 * H * 0.80) / m.w, (100 * W * 0.16) / m.h);
        const th = (m.h * fs) / 100;
        const x = left ? W * 0.04 + th / 2 : W * 0.96 - th / 2;
        return { u: { ids: [idx], font: f, fs, x, y: H / 2, r: left ? -90 : 90, mods: left ? '' : 'acc', from: { x: left ? -W * 0.2 : W * 1.2, y: H / 2, r: left ? -90 : 90, s: 1 } }, th };
      };
      const a = side(0, true), b = side(n - 1, false);
      const mid = words.map((_, i) => i).slice(1, -1);
      const us = [a.u, b.u];
      if (mid.length) {
        const x0 = W * 0.04 + a.th + W * 0.04, x1 = W * 0.96 - b.th - W * 0.04;
        const w0 = W, h0 = H;
        W = Math.max(120, x1 - x0); H = h0 * 0.78;
        let st;
        try { st = compStack(mid.map(i => words[i])); } finally { W = w0; H = h0; }
        for (const u of st) {
          u.ids = u.ids.map(k => mid[k]);
          u.x += x0; u.y += H * 0.11;
          u.from = { x: u.x, y: u.y, r: 0, s: 1 };
          u.mods = (u.mods || '').replace('acc', '').trim();
          us.push(u);
        }
      }
      return us;
    }

    function compDiamond(words) {
      const f = pick(['f-cond', 'f-black', 'f-impact']);
      const n = words.length, sizes = [];
      let l = n, k = 1, up = true;
      while (l > 0) {
        sizes.push(Math.min(k, l));
        l -= k;
        if (up && k >= Math.ceil(Math.sqrt(n))) up = false;
        k += up ? 1 : -1;
        if (k < 1) k = 1;
      }
      const rows = [];
      let i = 0;
      for (const z of sizes) { rows.push(words.slice(i, i + z).map((_, j) => i + j)); i += z; }
      const sep = CJK_RE.test(words.join('')) ? '' : ' ';
      const R = rows.length, mid = (R - 1) / 2;
      const us = rows.map((r, j) => {
        const m = measure(r.map(q => words[q]).join(sep), f);
        const frac = R > 1 ? 1 - Math.abs(j - mid) / Math.max(1, mid) : 1;
        const tw = W * (0.3 + 0.56 * frac);
        const fs = Math.min((100 * tw) / m.w, (100 * H * (isPortrait ? 0.15 : 0.24)) / m.h);
        return { ids: r, fs, h: (m.h * fs) / 100 };
      });
      let tot = us.reduce((a, u) => a + u.h, 0) * 1.05;
      const sc = Math.min(1, (H * 0.80) / Math.max(1, tot));
      tot *= sc;
      let y = (H - tot) / 2;
      return us.map((u, j) => {
        const hh = u.h * sc, yy = y + hh / 2;
        y += hh * 1.05;
        return { ids: u.ids, font: f, fs: u.fs * sc, x: W / 2, y: yy, r: 0, mods: Math.abs(j - mid) < 0.6 ? 'acc' : (j % 2 ? 'outline' : ''), from: { x: W / 2, y: H / 2, r: 0, s: 0.2 } };
      });
    }

    function compRing(words) {
      const cf = pick(['f-black', 'f-impact', 'f-serif']);
      const rf = pick(['f-cond', 'f-mono']);
      const cm = measure(words[0], cf);
      const cfs = Math.min((100 * W * 0.42) / cm.w, (100 * H * (isPortrait ? 0.16 : 0.28)) / cm.h);
      const us = [{ ids: [0], font: cf, fs: cfs, x: W / 2, y: H / 2, r: 0, mods: 'acc', from: { x: W / 2, y: H / 2, r: 0, s: 0.3 } }];
      const rest = words.map((_, i) => i).slice(1);
      const rx = W * 0.36, ry = H * (isPortrait ? 0.26 : 0.35);
      rest.forEach((id, j) => {
        const a = -Math.PI / 2 + (j * 2 * Math.PI) / rest.length;
        const m = measure(words[id], rf);
        const fs = Math.min((100 * W * 0.24) / m.w, H * 0.09);
        const x = W / 2 + rx * Math.cos(a), y = H / 2 + ry * Math.sin(a);
        us.push({ ids: [id], font: rf, fs, x, y, r: 0, mods: j % 2 ? 'outline' : '', from: { x: W / 2, y: H / 2, r: 0, s: 0.1 } });
      });
      return us;
    }

    // ---- 6 New Kinetic COMPS (Sport / Narrative / Calm) ----
    function compSprint(words) {
      // Nike / Athletic forward-slanted sprint with velocity outline ghost & speed streaks
      const f = pick(['f-impact', 'f-cond', 'f-black']);
      const sep = CJK_RE.test(words.join('')) ? '' : ' ';
      const rows = chunk(words.map((_, i) => i), words, isPortrait ? 8 : 13);
      let keyRow = 0, maxLen = -1;
      rows.forEach((r, idx) => {
        const l = r.map(i => words[i]).join('').length;
        if (l > maxLen) { maxLen = l; keyRow = idx; }
      });
      const baseSkew = -0.17;
      const bw = W * (isPortrait ? 0.84 : 0.72);
      const us = [];
      const rowData = rows.map(r => {
        const txt = r.map(i => words[i]).join(sep);
        const m = measure(txt, f);
        const fs = Math.min((100 * bw) / m.w, (100 * H * (isPortrait ? 0.15 : 0.24)) / m.h);
        return { ids: r, txt, fs, w: (m.w * fs) / 100, h: (m.h * fs) / 100 };
      });
      const pad = Math.min(W, H) * 0.028;
      let tot = rowData.reduce((a, u) => a + u.h + pad, 0);
      const sc = Math.min(1, (H * 0.72) / Math.max(1, tot));
      rowData.forEach(u => { u.fs *= sc; u.w *= sc; u.h *= sc; });
      tot = rowData.reduce((a, u) => a + u.h + pad, 0);
      let y = (H - tot) / 2;
      const decos = [];
      rowData.forEach((u, i) => {
        const yy = y + u.h / 2;
        y += u.h + pad;
        const shift = (i - (rowData.length - 1) / 2) * W * (isPortrait ? 0.04 : 0.06);
        const cx = Math.min(W * 0.90 - u.w / 2, Math.max(W * 0.10 + u.w / 2, W * 0.5 + shift));
        if (i === keyRow) {
          // Velocity trailing outline ghost behind hero sprint row
          us.push({
            deco: true, text: u.txt, font: f, fs: u.fs,
            x: cx - Math.max(18, u.fs * 0.24), y: yy + u.fs * 0.04, r: -2,
            op: 0.26, mods: 'outline ghost', baseSkewX: baseSkew,
            from: { x: cx - W * 0.45, y: yy, r: -2, s: 1 }
          });
          // Sharp athletic speed streaks above & below
          decos.push({ type: 'line', x: Math.max(W * 0.04, cx - u.w * 0.56), y: yy - u.h * 0.62, w: Math.min(W * 0.88, u.w * 0.68), h: Math.max(3, H * 0.0045), t: 0, dur: 0.26, axis: 'x', colorKind: 'accent', relLine: true });
          decos.push({ type: 'line', x: Math.max(W * 0.04, cx - u.w * 0.18), y: yy + u.h * 0.60, w: Math.min(W * 0.88, u.w * 0.72), h: Math.max(2, H * 0.003), t: 0.08, dur: 0.28, axis: 'x', colorKind: 'soft', relLine: true });
        }
        us.push({
          ids: u.ids, font: f, fs: u.fs, x: cx, y: yy, r: -2,
          mods: i === keyRow ? 'acc' : '', baseSkewX: baseSkew,
          from: { x: cx - W * 0.55, y: yy, r: -2, s: 1 }
        });
      });
      return { units: us, decos };
    }

    function compMomentum(words) {
      // Forward accelerating diagonal athletic surge (scales up & leans forward into peak word)
      const f = pick(['f-cond', 'f-impact', 'f-black']);
      const n = words.length;
      const groups = n > 6 ? chunk(words.map((_, i) => i), words, isPortrait ? 6 : 8) : words.map((_, i) => [i]);
      const sep = CJK_RE.test(words.join('')) ? '' : ' ';
      const mCount = groups.length;
      const grow = i => 0.62 + (0.48 * i) / Math.max(1, mCount - 1);
      const texts = groups.map(g => g.map(idx => words[idx]).join(sep));
      const ms = texts.map(t => measure(t, f));
      let fs = H * (isPortrait ? 0.14 : 0.24);
      for (let k = 0; k < 40; k++) {
        const mw = Math.max(...ms.map((m, i) => (m.w * fs * grow(i)) / 100));
        const th = ms.reduce((a, m, i) => a + (m.h * fs * grow(i)) / 100, 0) * 1.12;
        if (mw <= W * 0.72 && th <= H * 0.76) break;
        fs *= 0.93;
      }
      const hs = ms.map((m, i) => ((m.h * fs * grow(i)) / 100) * 1.12);
      const ws = ms.map((m, i) => (m.w * fs * grow(i)) / 100);
      const tot = hs.reduce((a, b) => a + b, 0);
      let y = (H - tot) / 2;
      const decos = [];
      const us = groups.map((g, i) => {
        const frac = mCount > 1 ? i / (mCount - 1) : 0.5;
        const x0 = W * 0.08 + ws[i] / 2;
        const x1 = W * 0.92 - ws[i] / 2;
        const cx = x0 + (x1 - x0) * frac;
        const yy = y + hs[i] / 2;
        y += hs[i];
        if (i === mCount - 1) {
          decos.push({ type: 'line', x: W * 0.06, y: yy, w: Math.max(20, cx - ws[i] / 2 - W * 0.08), h: Math.max(3, H * 0.004), t: 0.06, dur: 0.30, axis: 'x', colorKind: 'accent', relLine: true });
        }
        return {
          ids: g, font: f, fs: fs * grow(i), x: cx, y: yy, r: 0,
          mods: i === mCount - 1 ? 'acc' : (i === 0 && mCount > 2 ? 'outline' : ''),
          baseSkewX: -0.14,
          from: { x: cx - W * 0.32, y: yy + H * 0.08, r: 0, s: 1 }
        };
      });
      return { units: us, decos };
    }

    function compDiary(words) {
      // Intimate poetic diary / narrative stanza with gentle ragged left indents & serif/mono pairing
      const fMain = 'f-serif';
      const sep = CJK_RE.test(words.join('')) ? '' : ' ';
      const maxC = isPortrait ? 9 : 14;
      const rows = chunk(words.map((_, i) => i), words, maxC);
      const ms = rows.map(r => measure(r.map(i => words[i]).join(sep), fMain));
      let fs = H * (isPortrait ? 0.062 : 0.095);
      for (let k = 0; k < 35; k++) {
        const mw = (Math.max(...ms.map(m => m.w)) * fs) / 100;
        const th = rows.length * fs * 1.48;
        if (mw <= W * 0.72 && th <= H * 0.64) break;
        fs *= 0.93;
      }
      const lh = fs * 1.48;
      const tot = rows.length * lh;
      const top = (H - tot) / 2;
      const baseLeft = W * (isPortrait ? 0.11 : 0.16);
      const indents = [0, W * 0.06, W * 0.025, W * 0.085];
      const decos = [
        { type: 'line', x: baseLeft - W * 0.028, y: top - fs * 0.15, w: Math.max(1.5, W * 0.0018), h: tot + fs * 0.3, t: 0, dur: 0.65, axis: 'y', colorKind: 'soft', relLine: true }
      ];
      const us = rows.map((r, j) => {
        const ww = (ms[j].w * fs) / 100;
        const ind = indents[j % indents.length];
        const xLeft = Math.min(W * 0.90 - ww, baseLeft + ind);
        const yy = top + lh * (j + 0.5);
        return {
          ids: r, font: fMain, fs, x: xLeft + ww / 2, y: yy, r: 0,
          mods: j === rows.length - 1 ? 'acc' : '',
          from: { x: xLeft + ww / 2, y: yy + H * 0.025, r: 0, s: 1 }
        };
      });
      return { units: us, decos };
    }

    function compMist(words) {
      // Calm airy soft-focus mist composition (wide breathing negative space + gentle scale breath)
      const f = 'f-serif';
      const sep = CJK_RE.test(words.join('')) ? '' : ' ';
      const maxC = isPortrait ? 10 : 18;
      const rows = chunk(words.map((_, i) => i), words, maxC);
      const ms = rows.map(r => measure(r.map(i => words[i]).join(sep), f));
      let fs = H * (isPortrait ? 0.064 : 0.102);
      for (let k = 0; k < 35; k++) {
        const mw = (Math.max(...ms.map(m => m.w)) * fs) / 100;
        const th = rows.length * fs * 1.52;
        if (mw <= W * 0.78 && th <= H * 0.58) break;
        fs *= 0.93;
      }
      const lh = fs * 1.52;
      const top = (H - rows.length * lh) / 2;
      return rows.map((r, j) => {
        const yy = top + lh * (j + 0.5);
        return {
          ids: r, font: f, fs, x: W / 2, y: yy, r: 0,
          mods: '',
          softBlur: true,
          ambient: 'breathe',
          from: { x: W / 2, y: yy + H * 0.018, r: 0, s: 0.96 }
        };
      });
    }

    function compDrift(words) {
      // Calm gentle breeze diagonal float across open negative space
      const f = pick(['f-serif', 'f-cond']);
      const sep = CJK_RE.test(words.join('')) ? '' : ' ';
      const groups = words.length > 5
        ? chunk(words.map((_, i) => i), words, isPortrait ? 5 : 7)
        : words.map((_, i) => [i]);
      const gCount = groups.length;
      const texts = groups.map(g => g.map(i => words[i]).join(sep));
      const ms = texts.map(t => measure(t, f));
      let fs = H * (isPortrait ? 0.068 : 0.105);
      for (let k = 0; k < 35; k++) {
        const mw = (Math.max(...ms.map(m => m.w)) * fs) / 100;
        const th = gCount * ((ms[0].h * fs) / 100) * 1.65;
        if (mw <= W * 0.62 && th <= H * 0.72) break;
        fs *= 0.93;
      }
      const lh = Math.max(fs * 1.42, (H * 0.56) / Math.max(1, gCount));
      const top = (H - gCount * lh) / 2;
      const reverseDir = RR() < 0.4;
      let keyG = 0;
      texts.forEach((t, i) => { if (t.length > texts[keyG].length) keyG = i; });
      return groups.map((g, i) => {
        const frac = gCount > 1 ? i / (gCount - 1) : 0.5;
        const ww = (ms[i].w * fs) / 100;
        const tPos = reverseDir ? (1 - frac) : frac;
        const xMin = W * 0.12 + ww / 2;
        const xMax = W * 0.88 - ww / 2;
        const cx = xMin + (xMax - xMin) * (0.15 + 0.70 * tPos);
        const yy = top + lh * (i + 0.5);
        return {
          ids: g, font: f, fs: i === keyG ? fs * 1.12 : fs * 0.92,
          x: cx, y: yy, r: 0,
          mods: i === keyG ? 'acc' : '',
          op: i === keyG ? 1 : 0.84,
          ambient: 'float',
          from: { x: cx - W * 0.06, y: yy + H * 0.025, r: 0, s: 1 }
        };
      });
    }

    function compWhisper(words) {
      // Intimate corner whisper leaving ~80% of scenic background open!
      const f = pick(['f-serif', 'f-cond']);
      const sep = CJK_RE.test(words.join('')) ? '' : ' ';
      const maxC = isPortrait ? 10 : 16;
      const rows = chunk(words.map((_, i) => i), words, maxC);
      const ms = rows.map(r => measure(r.map(i => words[i]).join(sep), f));
      let fs = H * (isPortrait ? 0.048 : 0.068);
      for (let k = 0; k < 30; k++) {
        const mw = (Math.max(...ms.map(m => m.w)) * fs) / 100;
        const th = rows.length * fs * 1.44;
        if (mw <= W * (isPortrait ? 0.76 : 0.56) && th <= H * 0.34) break;
        fs *= 0.92;
      }
      const lh = fs * 1.44;
      const tot = rows.length * lh;
      const corner = Math.floor(RR() * 3); // 0: bottom-left, 1: upper-left, 2: bottom-right
      const isRight = !isPortrait && corner === 2;
      const anchorX = isRight ? W * 0.92 : W * 0.09;
      const top = corner === 1 ? H * 0.16 : (H * (isPortrait ? 0.74 : 0.76) - tot);
      const decos = [
        {
          type: 'line',
          x: isRight ? anchorX + W * 0.016 : anchorX - W * 0.020,
          y: top + fs * 0.08,
          w: Math.max(2, W * 0.0022),
          h: Math.max(fs * 0.9, tot - fs * 0.16),
          t: 0, dur: 0.55, axis: 'y', colorKind: 'accent', relLine: true
        }
      ];
      const us = rows.map((r, j) => {
        const ww = (ms[j].w * fs) / 100;
        const cx = isRight ? (anchorX - ww / 2) : (anchorX + ww / 2);
        const yy = top + lh * (j + 0.5);
        return {
          ids: r, font: f, fs, x: cx, y: yy, r: 0,
          mods: '',
          op: 0.94,
          ambient: 'breathe',
          from: { x: cx + (isRight ? 18 : -18), y: yy, r: 0, s: 1 }
        };
      });
      return { units: us, decos };
    }

    const COMPS = {
      zigzag: compZigzag, cross: compCross, frame: compFrame, tower: compTower, chaos: compChaos,
      stack: compStack, hero: compHero, scatter: compScatter, diag: compDiag, center: compCenter,
      flow: compFlow, stair: compStair, column: compColumn, split: compSplit, grid: compGrid,
      arc: compArc, pyramid: compPyramid, initial: compInitial, caps: compCaps, climb: compClimb,
      wave: compWave, sandwich: compSandwich, billboard: compBillboard, spiral: compSpiral,
      corner: compCorner, echo: compEcho, mirror: compMirror, quote: compQuote,
      typewriter: compTypewriter, headline: compHeadline, pillars: compPillars, banners: compBanners,
      fan: compFan, ransom: compRansom, tilt: compTilt, bookends: compBookends,
      diamond: compDiamond, ring: compRing,
      // New Sport / Narrative / Calm Kinetic layouts
      sprint: compSprint, momentum: compMomentum, diary: compDiary,
      mist: compMist, drift: compDrift, whisper: compWhisper
    };

    // ---- Collision avoidance & viewport fitting ----
    function boxOf(u, words) {
      const sep = CJK_RE.test(words.join('')) ? '' : ' ';
      const txt = u.deco ? u.text : u.ids.map(i => words[i]).join(sep);
      const m = measure(txt, u.font);
      const k = u.fs / 100;
      const w = m.w * k, h = m.h * k;
      const a = Math.abs(((u.r || 0) * Math.PI) / 180);
      const c = Math.cos(a), sn = Math.sin(a);
      const bw = w * c + h * sn, bh = w * sn + h * c;
      return { x0: u.x - bw / 2, x1: u.x + bw / 2, y0: u.y - bh / 2, y1: u.y + bh / 2, w, h };
    }

    function fitUnits(units, words) {
      const margin = Math.min(W, H) * 0.025;
      for (const u of units) {
        if (u.deco) continue;
        for (let k = 0; k < 10; k++) {
          const b = boxOf(u, words);
          const bw = b.x1 - b.x0, bh = b.y1 - b.y0;
          if (bw > W - 2 * margin || bh > H - 2 * margin) {
            u.fs *= 0.90;
            continue;
          }
          if (b.x0 < margin) u.x += margin - b.x0;
          if (b.x1 > W - margin) u.x -= b.x1 - (W - margin);
          if (b.y0 < margin) u.y += margin - b.y0;
          if (b.y1 > H - margin) u.y -= b.y1 - (H - margin);
          break;
        }
      }
      return units;
    }

    function declutter(units, words) {
      const real = units.filter(u => !u.deco);
      if (real.length < 2) return fitUnits(units, words);
      const pad = Math.min(W, H) * 0.014;
      real.forEach(u => { u.fs0 = u.fs0 || u.fs; });
      for (let it = 0; it < 70; it++) {
        let hit = false;
        const B = real.map(u => boxOf(u, words));
        for (let i = 0; i < real.length; i++) {
          for (let j = i + 1; j < real.length; j++) {
            const a = B[i], b = B[j];
            if (a.x0 < b.x1 + pad && b.x0 < a.x1 + pad && a.y0 < b.y1 + pad && b.y0 < a.y1 + pad) {
              hit = true;
              const big = (a.w * a.h > b.w * b.h) ? i : j;
              const sm = big === i ? j : i;
              if (real[big].fs > real[big].fs0 * 0.52) real[big].fs *= 0.92;
              if (real[sm].fs > real[sm].fs0 * 0.62) real[sm].fs *= 0.97;
              const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
              const oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
              const ui = real[i], uj = real[j];
              if (ox < oy) {
                const d = (ui.x < uj.x ? -1 : 1) * (ox + pad) * 0.3;
                ui.x += d; uj.x -= d;
              } else {
                const d = (ui.y < uj.y ? -1 : 1) * (oy + pad) * 0.3;
                ui.y += d; uj.y -= d;
              }
            }
          }
        }
        if (!hit) break;
      }
      return fitUnits(units, words);
    }

    // ---- Motion-Graphics (MG) Shot Builder (produces identical unified unit + deco geometry!) ----
    function mgFit(words, font, box, maxRows, cap) {
      const isCJK = CJK_RE.test(words.join(''));
      const ww = words.map(w => measure(w, font).w);
      const rawSp = measure('n n', font).w - measure('nn', font).w;
      const sp = isCJK ? 16 : Math.max(16, Math.min(30, rawSp * 0.88));
      const lh = getFontSpec(font, cfg.fontPack).lh || 0.96;
      const n = words.length;
      if ((_activeForceSingleRow || (_activeManualGroups && _activeManualGroups.length >= 2)) && n === _activeManualWordCount) {
        const rows = _activeForceSingleRow ? [words.map((_, idx) => idx)] : _activeManualGroups;
        const rw = rows.map(rr => rr.reduce((a, k, j) => a + ww[k] + (j ? sp : 0), 0));
        const mw = Math.max(...rw, 1);
        let fs = Math.min((box.w * 100) / mw, (box.h * 100) / Math.max(1, rows.length * lh * 100));
        if (cap) fs = Math.min(fs, cap);
        const k = fs / 100;
        return {
          rows,
          rowW: rw.map(x => x * k),
          fs,
          ww: ww.map(x => x * k),
          sp: sp * k,
          lh: fs * lh
        };
      }
      let best = null;
      for (let r = 1; r <= Math.min(maxRows, n); r++) {
        const tot = ww.reduce((a, b) => a + b, 0) + sp * (n - 1);
        const target = tot / r;
        const rows = [];
        let cur = [], cw = 0;
        for (let k = 0; k < n; k++) {
          const add = (cur.length ? sp : 0) + ww[k];
          if (cur.length && cw + add / 2 > target && rows.length < r - 1 && n - k >= r - 1 - rows.length) {
            rows.push(cur); cur = []; cw = 0;
          }
          cur.push(k);
          cw += (cur.length > 1 ? sp : 0) + ww[k];
        }
        rows.push(cur);
        const rw = rows.map(rr => rr.reduce((a, k, j) => a + ww[k] + (j ? sp : 0), 0));
        const mw = Math.max(...rw);
        let fs = Math.min((box.w * 100) / Math.max(1, mw), (box.h * 100) / Math.max(1, rows.length * lh * 100));
        if (cap) fs = Math.min(fs, cap);
        if (!best || fs > best.fs * 1.06) best = { rows, rw, fs };
      }
      const k = best.fs / 100;
      return {
        rows: best.rows,
        rowW: best.rw.map(x => x * k),
        fs: best.fs,
        lh: lh * best.fs,
        ww: ww.map(x => x * k),
        sp: sp * k
      };
    }

    function buildMGShot(mgType, L, box, mgDir, secLabel, themeName, linePacing, lineBeatSnap, lineHeroWord) {
      const words = L.words;
      const times = L.wordTimes;
      const n = words.length;
      let keyIdx = 0, kb = -1;
      words.forEach((w, k) => {
        const sc = [...w].length + (isSmall(w) ? -4 : 0);
        if (sc > kb) { kb = sc; keyIdx = k; }
      });
      if (lineHeroWord) {
        const hMatch = words.findIndex(w => {
          const lw = String(w || '').toLowerCase();
          return lw.includes(lineHeroWord) || lineHeroWord.includes(lw);
        });
        if (hMatch >= 0) keyIdx = hMatch;
      }

      const units = [];
      const decos = []; // { type: 'line'|'label'|'cursor'|'brackets'|'card'|'ring'|'ticker'|'dot', ... }
      const fmtTc = sec => {
        const s = Math.max(0, Number(sec) || 0);
        const mm = String(Math.floor(s / 60)).padStart(2, '0');
        const ss = String(Math.floor(s % 60)).padStart(2, '0');
        const ds = String(Math.floor((s % 1) * 10));
        return `${mm}:${ss}.${ds}`;
      };
      const addItem = (ids, text, xLeft, yTop, fs, font, o) => {
        const isVertCjk = !!o.verticalCJK;
        const m = measure(text, font);
        const w = isVertCjk ? (fs * 1.12) : ((m.w * fs) / 100);
        const h = isVertCjk ? Math.max(fs, [...String(text || '')].length * fs * 1.16) : ((m.h * fs) / 100);
        const cx = xLeft + w / 2;
        const cy = yTop + h / 2;
        units.push({
          ids: ids || [],
          deco: !ids || !ids.length,
          text,
          font,
          fs,
          x: cx,
          y: cy,
          w,
          h,
          r: o.tilt || 0,
          verticalCJK: isVertCjk,
          mods: (o.isKey ? 'acc ' : '') + (o.outline ? 'outline ' : '') + (o.ghost ? 'ghost ' : '') + (o.mirror ? 'mirror ' : ''),
          op: o.op ?? 1,
          t: o.t ?? L.t,
          baseSkewX: o.baseSkewX || 0,
          ambient: o.ambient || '',
          softBlur: !!o.softBlur,
          mg: {
            kind: o.kind || 'up',
            dir: o.dir || 1,
            dur: o.dur || 0.36,
            lead: o.lead ?? 0.16,
            bar: !!o.bar,
            hl: !!o.hl,
            box: !!o.box,
            boxAccent: !!o.boxAccent,
            fill: o.kind === 'fill',
            fillDur: o.fillDur || 0.45,
            punch: !!o.punch,
            lbActiveHop: !!o.lbActiveHop,
            lbHopPx: o.lbHopPx || 0,
            lbKaraokeDim: !!o.lbKaraokeDim,
            lbStill: !!o.lbStill
          },
          from: {
            x: cx + (o.kind === 'side' || o.kind === 'slam' || o.kind === 'dash' ? -(o.dir || 1) * W * 0.25
              : o.kind === 'lb_pan_whip' ? -(o.dir || 1) * Math.min(W * 0.14, 180)
              : o.kind === 'lb_glide' ? -(o.dir || 1) * Math.min(W * 0.055, 56) : 0),
            y: cy + (o.kind === 'up' || o.kind === 'curtain' ? h * 0.5
              : o.kind === 'lb_mask_rise' ? Math.min(h * 0.92, 42)
              : (o.kind === 'lb_hop' || o.kind === 'lb_bounce') ? Math.min(20, o.lbHopPx || h * 0.38) : 0),
            r: o.tilt || 0,
            s: o.kind === 'pop' || o.kind === 'stutter' ? 1.32 : 1
          }
        });
        return { w, h, cx, cy };
      };

      const capScale = isPortrait ? 0.62 : 1.0;

      if (mgType === 'bars') {
        const f = 'mg-big';
        const fit = mgFit(words, f, { x: 0, y: 0, w: box.w, h: box.h * 0.8 }, n <= 4 ? 2 : n <= 8 ? 3 : 4, H * 0.22 * capScale);
        const y0 = box.y + (box.h - fit.rows.length * fit.lh) / 2;
        let maxR = 0;
        fit.rows.forEach((row, r) => {
          let x = box.x;
          for (const k of row) {
            addItem([k], words[k], x, y0 + r * fit.lh, fit.fs, f, { isKey: k === keyIdx, t: times[k], kind: 'bar', dir: 1, bar: true });
            x += fit.ww[k] + fit.sp;
          }
          maxR = Math.max(maxR, fit.rowW[r]);
        });
        decos.push({ type: 'line', x: box.x, y: y0 + fit.rows.length * fit.lh + fit.fs * 0.08, w: maxR, h: Math.max(3, H * 0.004), t: times[n - 1] + 0.12, dur: 0.45, axis: 'x', colorKind: 'line' });
        if (secLabel) decos.push({ type: 'label', text: secLabel, x: box.x, y: box.y - H * 0.015, fs: Math.max(14, Math.min(W, H) * 0.02), t: L.t - 0.1 });
      } else if (mgType === 'slam') {
        const f = 'mg-big';
        const fit = mgFit(words, f, box, 3, H * 0.28 * capScale);
        const y0 = box.y + (box.h - fit.rows.length * fit.lh) / 2;
        fit.rows.forEach((row, r) => {
          let x = box.x + (box.w - fit.rowW[r]) / 2;
          const d = (r % 2 ? -1 : 1) * mgDir;
          for (const k of row) {
            addItem([k], words[k], x, y0 + r * fit.lh, fit.fs, f, { isKey: k === keyIdx, t: times[k], kind: 'slam', dir: d, dur: 0.36, punch: k === keyIdx && L.chorus });
            x += fit.ww[k] + fit.sp;
          }
        });
      } else if (mgType === 'hero') {
        const f = 'mg-big';
        const fit = mgFit(words, f, box, 2, H * 0.42 * capScale);
        const y0 = box.y + (box.h - fit.rows.length * fit.lh) / 2;
        for (let k = 1; k < 4; k++) {
          decos.push({ type: 'line', x: (W * k) / 4, y: 0, w: 1.5, h: H, t: L.t - 0.1 + k * 0.05, dur: 0.65, axis: 'y', colorKind: 'soft' });
        }
        fit.rows.forEach((row, r) => {
          let x = box.x + (box.w - fit.rowW[r]) / 2;
          for (const k of row) {
            addItem([k], words[k], x, y0 + r * fit.lh, fit.fs, f, { isKey: k === keyIdx || n === 1, t: times[k], kind: 'up', dur: 0.42, punch: true });
            x += fit.ww[k] + fit.sp;
          }
        });
      } else if (mgType === 'frame') {
        const kf = 'mg-big', sf = 'mg-big';
        const before = words.slice(0, keyIdx), after = words.slice(keyIdx + 1);
        const sTarget = Math.max(Math.min(W, H) * 0.036, Math.min(H * 0.075, box.h * 0.075));
        const sFit = ws => ws.length ? mgFit(ws, sf, { x: 0, y: 0, w: box.w * 0.86, h: sTarget * 2.1 }, 2, sTarget) : null;
        const fb = sFit(before), fa = sFit(after);
        const hS = f => f ? f.rows.length * f.lh : 0;
        let kfit = mgFit([words[keyIdx]], kf, { x: 0, y: 0, w: box.w * 0.84, h: box.h * 0.48 }, 1, H * 0.30 * capScale);
        const pad0 = kfit.fs * 0.14, gap = pad0 * 1.45;
        const tot = hS(fb) + (fb ? gap : 0) + kfit.lh + (fa ? gap : 0) + hS(fa);
        let y = box.y + (box.h - tot) / 2;
        const addSmall = (f, ws, y0, baseIdx) => {
          f.rows.forEach((row, ri) => {
            let x = box.x + (box.w - f.rowW[ri]) / 2;
            row.forEach(wi => {
              addItem([baseIdx + wi], ws[wi], x, y0 + ri * f.lh, f.fs, sf, { isKey: false, t: times[baseIdx + wi], kind: 'up', dur: 0.3 });
              x += f.ww[wi] + f.sp;
            });
          });
        };
        if (fb) { addSmall(fb, before, y, 0); y += hS(fb) + gap; }
        const kx = box.x + (box.w - kfit.rowW[0]) / 2, ky = y;
        const kit = addItem([keyIdx], words[keyIdx], kx, ky, kfit.fs, kf, { isKey: true, t: times[keyIdx], kind: 'pop', dur: 0.36, punch: true });
        if (fa) addSmall(fa, after, ky + kfit.lh + gap, keyIdx + 1);
        const bx = kx - pad0, by = ky - pad0 * 0.55, bw = kit.w + pad0 * 2, bh = kfit.lh + pad0 * 1.1;
        const lw = Math.max(3, Math.min(W, H) * 0.005);
        const bt = times[keyIdx] + 0.06;
        decos.push({ type: 'line', x: bx, y: by, w: bw, h: lw, t: bt, dur: 0.28, axis: 'x', colorKind: 'line' });
        decos.push({ type: 'line', x: bx + bw - lw, y: by, w: lw, h: bh, t: bt + 0.1, dur: 0.28, axis: 'y', colorKind: 'line' });
        decos.push({ type: 'line', x: bx, y: by + bh - lw, w: bw, h: lw, t: bt + 0.2, dur: 0.28, axis: 'x', origin: 1, colorKind: 'line' });
        decos.push({ type: 'line', x: bx, y: by, w: lw, h: bh, t: bt + 0.3, dur: 0.28, axis: 'y', origin: 1, colorKind: 'line' });
      } else if (mgType === 'steps') {
        const f = 'mg-big';
        const stepX = box.w * 0.065;
        const longest = words.reduce((a, b) => a.length > b.length ? a : b, words[0] || '');
        const fit = mgFit([longest], f, { x: 0, y: 0, w: Math.max(120, box.w - stepX * (n - 1)), h: box.h / Math.max(1, n) }, 1, H * 0.18 * capScale);
        const y0 = box.y + (box.h - n * fit.lh) / 2;
        words.forEach((w, k) => addItem([k], w, box.x + stepX * k, y0 + k * fit.lh, fit.fs, f, { isKey: k === keyIdx, t: times[k], kind: 'bar', dir: 1, bar: true }));
      } else if (mgType === 'headline') {
        const kf = 'mg-big';
        const kick = words.slice(0, keyIdx), tail = words.slice(keyIdx + 1);
        const kfit = mgFit([words[keyIdx]], kf, { x: 0, y: 0, w: box.w * 0.92, h: box.h * 0.48 }, 1, H * 0.34 * capScale);
        const ky = box.y + (box.h - kfit.lh) / 2;
        const kx = box.x;
        const mfs = Math.max(16, Math.min(H * 0.032, kfit.fs * 0.16));
        if (kick.length) {
          let x = kx;
          const fit = mgFit(kick, 'mg-mono', { x: 0, y: 0, w: box.w * 0.9, h: mfs * 1.4 }, 1, mfs);
          kick.forEach((w, j) => {
            addItem([j], w, x, ky - fit.lh * 1.35, fit.fs, 'mg-mono', { isKey: false, t: times[j], kind: 'side', dir: 1, dur: 0.3 });
            x += fit.ww[j] + fit.sp;
          });
        }
        addItem([keyIdx], words[keyIdx], kx, ky, kfit.fs, kf, { isKey: true, t: times[keyIdx], kind: 'up', dur: 0.4, punch: L.chorus });
        if (tail.length) {
          const tfs = Math.min(kfit.fs * 0.34, H * 0.075);
          const fit = mgFit(tail, 'mg-big', { x: 0, y: 0, w: box.w * 0.9, h: tfs * 1.3 }, 1, tfs);
          let x = kx;
          const ty = ky + kfit.lh + tfs * 0.22;
          tail.forEach((w, j) => {
            addItem([keyIdx + 1 + j], w, x, ty, fit.fs, 'mg-big', { isKey: false, t: times[keyIdx + 1 + j], kind: 'up', dur: 0.3 });
            x += fit.ww[j] + fit.sp;
          });
          decos.push({ type: 'line', x: kx, y: ty + fit.lh + tfs * 0.16, w: Math.min(box.w, fit.rowW[0]), h: Math.max(3, H * 0.004), t: times[n - 1] + 0.08, dur: 0.45, axis: 'x', colorKind: 'line' });
        }
      } else if (mgType === 'split') {
        const f = 'mg-big';
        const h1 = Math.ceil(n / 2);
        const A = words.slice(0, h1), B = words.slice(h1);
        const fa = mgFit(A, f, { x: 0, y: 0, w: box.w, h: box.h * 0.40 }, 1, H * 0.24 * capScale);
        const fb = B.length ? mgFit(B, f, { x: 0, y: 0, w: box.w, h: box.h * 0.40 }, 1, H * 0.24 * capScale) : fa;
        const fs = Math.min(fa.fs, fb.fs);
        const mid = box.y + box.h / 2;
        const k1 = fs / fa.fs, k2 = fs / fb.fs;
        let x = box.x;
        A.forEach((w, j) => {
          addItem([j], w, x, mid - fa.lh * k1 - H * 0.015, fs, f, { isKey: j === keyIdx, t: times[j], kind: 'side', dir: -1, dur: 0.36 });
          x += (fa.ww[j] + fa.sp) * k1;
        });
        if (B.length) {
          x = box.x + box.w - fb.rowW[0] * k2;
          B.forEach((w, j) => {
            addItem([h1 + j], w, x, mid + H * 0.015, fs, f, { isKey: h1 + j === keyIdx, t: times[h1 + j], kind: 'side', dir: 1, dur: 0.36 });
            x += (fb.ww[j] + fb.sp) * k2;
          });
        }
        decos.push({ type: 'line', x: box.x, y: mid - 1.5, w: box.w, h: Math.max(2.5, H * 0.003), t: L.t - 0.1, dur: 0.55, axis: 'x', colorKind: 'line' });
      } else if (mgType === 'band' || mgType === 'marquee') {
        const f = 'mg-big';
        const fit = mgFit(words, f, { x: 0, y: 0, w: W * 0.88, h: box.h * 0.30 }, 1, H * 0.22 * capScale);
        const y = box.y + (box.h - fit.lh) / 2;
        let x = (W - fit.rowW[0]) / 2;
        const sep = L.isCJK ? '' : ' ';
        const fullTxt = words.join(sep);
        for (const dy of [-1, 1]) {
          addItem([], fullTxt, x, y + dy * fit.lh * 1.12, fit.fs, f, { isKey: false, outline: true, op: mgType === 'marquee' ? 0.24 : 0.18, t: L.t, kind: 'fadeup', dur: 0.35 });
        }
        words.forEach((w, k) => {
          const nextW = times[k + 1] ?? (L.t + L.dur * 0.85);
          addItem([k], w, x, y, fit.fs, f, { isKey: k === keyIdx, t: times[k], kind: 'fill', fillDur: Math.max(0.22, (nextW - times[k]) * 0.9), lead: 0.04 });
          x += fit.ww[k] + fit.sp;
        });
      } else if (mgType === 'type') {
        const f = 'mg-mono2';
        const fit = mgFit(words, f, box, 4, H * 0.085);
        const y0 = box.y + (box.h - fit.rows.length * fit.lh) / 2;
        let lastX = box.x, lastY = y0;
        fit.rows.forEach((row, r) => {
          let x = box.x;
          for (const k of row) {
            addItem([k], words[k], x, y0 + r * fit.lh, fit.fs, f, { isKey: k === keyIdx, t: times[k], kind: 'cut', dur: 0.06, lead: 0.02 });
            x += fit.ww[k] + fit.sp;
            lastX = x; lastY = y0 + r * fit.lh;
          }
        });
        decos.push({ type: 'cursor', x: lastX + fit.fs * 0.1, y: lastY + fit.lh * 0.1, w: fit.fs * 0.5, h: fit.lh * 0.78, t: L.t });
      } else if (mgType === 'stamp') {
        const f = 'mg-big';
        const fit = mgFit(words, f, { x: 0, y: 0, w: box.w * 0.80, h: box.h * 0.76 }, n <= 3 ? 2 : 3, H * 0.18 * capScale);
        const y0 = box.y + (box.h - fit.rows.length * fit.lh * 1.18) / 2;
        const tiltMax = 1.5 + 5 * cfg.chaos;
        fit.rows.forEach((row, r) => {
          const rw = fit.rowW[r] + fit.fs * 0.36 * row.length;
          let x = box.x + (box.w - rw) / 2;
          for (const k of row) {
            const isKey = k === keyIdx;
            const it = addItem([k], words[k], x, y0 + r * fit.lh * 1.18, fit.fs, f, {
              isKey, t: times[k], kind: 'pop', dur: 0.3, box: true, boxAccent: isKey, tilt: (RR() * 2 - 1) * tiltMax, punch: isKey && L.chorus
            });
            x += it.w + fit.fs * 0.36 + fit.sp * 0.6;
          }
        });
      } else if (mgType === 'crescendo') {
        const f = 'mg-big';
        const sc = k => 0.44 + (0.56 * k) / Math.max(1, n - 1);
        const longest = words.reduce((a, b) => a.length > b.length ? a : b, words[0] || '');
        const fit = mgFit([longest], f, { x: 0, y: 0, w: box.w * 0.65, h: (box.h / Math.max(1, n)) * 1.55 }, 1, H * 0.26 * capScale);
        let tot = 0;
        for (let k = 0; k < n; k++) tot += fit.lh * sc(k);
        const k0 = Math.min(1, box.h / Math.max(1, tot));
        let y = box.y + (box.h - tot * k0) / 2;
        words.forEach((w, k) => {
          const fs = fit.fs * sc(k) * k0;
          const ww = (measure(w, f).w * fs) / 100;
          const x = box.x + (box.w - ww) * (k / Math.max(1, n - 1));
          addItem([k], w, x, y, fs, f, { isKey: k === keyIdx, t: times[k], kind: 'up', dur: 0.36, punch: k === n - 1 && L.chorus });
          y += fit.lh * sc(k) * k0;
        });
      } else if (mgType === 'columns') {
        const f = 'mg-big';
        const longest = words.reduce((a, b) => a.length > b.length ? a : b, words[0] || '');
        const fit = mgFit([longest], f, { x: 0, y: 0, w: box.w * 0.72, h: box.h / Math.max(1, n) }, 1, H * 0.20 * capScale);
        const y0 = box.y + (box.h - n * fit.lh) / 2;
        words.forEach((w, k) => {
          const ww = (measure(w, f).w * fit.fs) / 100;
          const right = k % 2 === 1;
          const x = right ? box.x + box.w - ww : box.x;
          addItem([k], w, x, y0 + k * fit.lh, fit.fs, f, { isKey: k === keyIdx, t: times[k], kind: 'side', dir: right ? -1 : 1, dur: 0.34 });
        });
        decos.push({ type: 'line', x: box.x + box.w / 2, y: box.y, w: Math.max(1.5, H * 0.002), h: box.h, t: L.t - 0.1, dur: 0.65, axis: 'y', colorKind: 'soft' });
      } else if (mgType === 'highlight') {
        const f = 'mg-big';
        const fit = mgFit(words, f, { x: 0, y: 0, w: box.w * 0.90, h: box.h * 0.70 }, n <= 5 ? 2 : 3, H * 0.18 * capScale);
        const y0 = box.y + (box.h - fit.rows.length * fit.lh * 1.12) / 2;
        fit.rows.forEach((row, r) => {
          let x = box.x;
          for (const k of row) {
            addItem([k], words[k], x, y0 + r * fit.lh * 1.12, fit.fs, f, { isKey: false, hl: true, t: times[k], kind: 'fadeup', dur: 0.26 });
            x += fit.ww[k] + fit.sp;
          }
        });
      } else if (mgType === 'counter') {
        const num = String((L.ctx.k || 0) + 1).padStart(2, '0');
        const fs = Math.min(H * 0.56, W * 0.42);
        const m = measure(num, 'mg-big');
        const nw = (m.w * fs) / 100;
        addItem([], num, box.x + box.w - nw, box.y + (box.h - fs * 0.9) / 2, fs, 'mg-big', { outline: true, op: 0.42, t: L.t - 0.1, kind: 'up', dur: 0.55 });
        const sub = buildMGShot('bars', L, { x: box.x, y: box.y, w: box.w * 0.72, h: box.h }, mgDir, '');
        units.push(...sub.units);
        decos.push(...sub.decos);
      } else if (mgType === 'hud') {
        // Sport HUD Telemetry Frame (Nike / Strava inspired tracking bracket + live BPM/TC readout)
        const f = 'mg-big';
        const innerBox = { x: box.x + box.w * 0.06, y: box.y + box.h * 0.16, w: box.w * 0.88, h: box.h * 0.66 };
        const fit = mgFit(words, f, innerBox, n <= 4 ? 2 : 3, H * 0.22 * capScale);
        const totH = fit.rows.length * fit.lh;
        const y0 = innerBox.y + (innerBox.h - totH) / 2;
        const maxRW = Math.max(...fit.rowW);
        const padX = Math.max(24, fit.fs * 0.42);
        const padY = Math.max(20, fit.fs * 0.36);
        const fx = Math.max(box.x, box.x + (box.w - maxRW) / 2 - padX);
        const fy = Math.max(box.y + H * 0.06, y0 - padY);
        const fw = Math.min(box.w, maxRW + padX * 2);
        const fh = Math.min(box.h * 0.82, totH + padY * 2);

        const bpmVal = (cfg.targetBpm && Number(cfg.targetBpm) > 0)
          ? Math.round(Number(cfg.targetBpm))
          : ((cfg.audio && cfg.audio.bpm) ? Math.round(cfg.audio.bpm) : 98);
        const splitIdx = String((L.ctx.k || 0) + 1).padStart(2, '0');
        const labelFs = Math.max(13, Math.min(W, H) * 0.020);
        decos.push({ type: 'card', x: fx, y: fy, w: fw, h: fh, t: L.t - 0.12, dur: 0.26, fillAlpha: 0.18, strokeAlpha: 0.22, colorKind: 'soft' });
        decos.push({ type: 'brackets', x: fx, y: fy, w: fw, h: fh, len: Math.min(fw, fh) * 0.16, lw: Math.max(3, Math.min(W, H) * 0.004), t: L.t - 0.10, dur: 0.30, colorKind: 'accent' });
        decos.push({ type: 'dot', x: fx + labelFs * 0.55, y: fy - labelFs * 0.72, r: Math.max(4, labelFs * 0.24), t: L.t - 0.08, colorKind: 'accent' });
        decos.push({ type: 'label', text: `TRACK ${splitIdx}  ·  ${fmtTc(L.t)}  ·  ${bpmVal} BPM`, x: fx + labelFs * 1.25, y: fy - labelFs * 1.22, fs: labelFs, t: L.t - 0.08 });
        decos.push({ type: 'line', x: fx + padX * 0.5, y: fy + fh + Math.max(8, H * 0.012), w: fw - padX, h: Math.max(2.5, H * 0.003), t: L.t, dur: Math.max(0.45, L.dur * 0.85), axis: 'x', colorKind: 'accent' });

        fit.rows.forEach((row, r) => {
          let x = box.x + (box.w - fit.rowW[r]) / 2;
          for (const k of row) {
            addItem([k], words[k], x, y0 + r * fit.lh, fit.fs, f, {
              isKey: k === keyIdx, t: times[k], kind: 'stutter', dir: mgDir, dur: 0.24, lead: 0.06, punch: k === keyIdx
            });
            x += fit.ww[k] + fit.sp;
          }
        });
      } else if (mgType === 'ticker') {
        // Sport Stadium Dual Ticker Rails + Sharp Central Kinetic Line
        const f = 'mg-big';
        const sep = L.isCJK ? '' : ' ';
        const railTxt = `${words.join(sep).toUpperCase()}  ///  ${fmtTc(L.t)}  ///  PACE  ///  `;
        const railFs = Math.max(15, Math.min(W, H) * 0.025);
        const topY = box.y + box.h * 0.14;
        const botY = box.y + box.h * 0.86;
        decos.push({ type: 'line', x: 0, y: topY - railFs * 0.85, w: W, h: Math.max(1.5, H * 0.002), t: L.t - 0.12, dur: 0.35, axis: 'x', colorKind: 'soft' });
        decos.push({ type: 'ticker', text: railTxt, x: 0, y: topY, fs: railFs, speed: Math.max(110, W * 0.085), dir: -1, op: 0.30, t: L.t - 0.1 });
        decos.push({ type: 'line', x: 0, y: topY + railFs * 0.85, w: W, h: Math.max(1.5, H * 0.002), t: L.t - 0.10, dur: 0.35, axis: 'x', colorKind: 'accent' });
        decos.push({ type: 'line', x: 0, y: botY - railFs * 0.85, w: W, h: Math.max(1.5, H * 0.002), t: L.t - 0.10, dur: 0.35, axis: 'x', colorKind: 'soft' });
        decos.push({ type: 'ticker', text: railTxt, x: 0, y: botY, fs: railFs, speed: Math.max(110, W * 0.085), dir: 1, op: 0.24, t: L.t - 0.1 });

        const midBox = { x: box.x, y: topY + railFs * 1.3, w: box.w, h: Math.max(80, botY - topY - railFs * 2.6) };
        const fit = mgFit(words, f, midBox, n <= 5 ? 2 : 3, H * 0.22 * capScale);
        const y0 = midBox.y + (midBox.h - fit.rows.length * fit.lh * 1.08) / 2;
        fit.rows.forEach((row, r) => {
          let x = midBox.x + (midBox.w - fit.rowW[r]) / 2;
          for (const k of row) {
            const isKey = k === keyIdx;
            addItem([k], words[k], x, y0 + r * fit.lh * 1.08, fit.fs, f, {
              isKey, t: times[k], kind: 'dash', dir: r % 2 ? -1 : 1, dur: 0.28, lead: 0.08,
              box: isKey, boxAccent: isKey, baseSkewX: -0.08, punch: isKey
            });
            x += fit.ww[k] + fit.sp;
          }
        });
      } else if (mgType === 'scoreboard') {
        // Sports Broadcast Split-Flap Scoreboard Slots
        const f = 'mg-big';
        const sep = L.isCJK ? '' : ' ';
        const slotGroups = n > 5 ? chunk(words.map((_, i) => i), words, isPortrait ? 5 : 8) : words.map((_, i) => [i]);
        const sCount = slotGroups.length;
        const cols = isPortrait ? Math.min(2, sCount) : Math.min(sCount, sCount <= 4 ? sCount : 3);
        const rowsN = Math.ceil(sCount / cols);
        const gapX = Math.max(14, box.w * 0.025);
        const gapY = Math.max(14, box.h * 0.032);
        const cardW = (box.w * 0.92 - gapX * (cols - 1)) / cols;
        const cardH = Math.min(box.h * 0.36, (box.h * 0.68 - gapY * (rowsN - 1)) / rowsN);
        const gridW = cols * cardW + (cols - 1) * gapX;
        const gridH = rowsN * cardH + (rowsN - 1) * gapY;
        const gx0 = box.x + (box.w - gridW) / 2;
        const gy0 = box.y + (box.h - gridH) / 2;

        const lblFs = Math.max(13, Math.min(W, H) * 0.019);
        decos.push({ type: 'label', text: `SPLIT ${String((L.ctx.k || 0) + 1).padStart(2, '0')}  /  ${fmtTc(L.t)}`, x: gx0, y: gy0 - lblFs * 1.5, fs: lblFs, t: L.t - 0.1 });

        let keySlot = 0;
        slotGroups.forEach((g, idx) => { if (g.includes(keyIdx)) keySlot = idx; });

        slotGroups.forEach((g, idx) => {
          const c = idx % cols, r = Math.floor(idx / cols);
          const cx = gx0 + c * (cardW + gapX);
          const cy = gy0 + r * (cardH + gapY);
          const txt = g.map(i => words[i]).join(sep);
          const m = measure(txt, f);
          const fs = Math.min((100 * cardW * 0.84) / m.w, (100 * cardH * 0.68) / m.h, H * 0.17 * capScale);
          const tw = (m.w * fs) / 100, th = (m.h * fs) / 100;
          const tSlot = Math.min(...g.map(i => times[i] ?? L.t));
          const isKey = idx === keySlot;
          decos.push({
            type: 'card', x: cx, y: cy, w: cardW, h: cardH, t: tSlot - 0.08, dur: 0.22,
            fillAlpha: isKey ? 0.32 : 0.22, strokeAlpha: isKey ? 0.85 : 0.38,
            accentTop: isKey, colorKind: isKey ? 'accent' : 'line'
          });
          // Mid split-flap horizontal seam
          decos.push({ type: 'line', x: cx + 4, y: cy + cardH / 2, w: cardW - 8, h: 1.5, t: tSlot - 0.05, dur: 0.20, axis: 'x', colorKind: 'soft' });
          addItem(g, txt, cx + (cardW - tw) / 2, cy + (cardH - th) / 2, fs, f, {
            isKey, t: tSlot, kind: 'stutter', dur: 0.22, lead: 0.05, punch: isKey
          });
        });
      } else if (mgType === 'cinema_sub') {
        // Art-House / A24 Cinema Film Subtitle (lower-third safe zone, delicate wide-tracked serif, scene timecode)
        const f = 'f-serif';
        const subBox = {
          x: box.x + box.w * 0.05,
          y: box.y + box.h * (isPortrait ? 0.66 : 0.68),
          w: box.w * 0.90,
          h: box.h * (isPortrait ? 0.22 : 0.24)
        };
        const fit = mgFit(words, f, subBox, isPortrait ? 3 : 2, H * (isPortrait ? 0.052 : 0.068));
        const totH = fit.rows.length * fit.lh * 1.18;
        const y0 = subBox.y + (subBox.h - totH) / 2;
        const ruleW = Math.min(subBox.w * 0.56, Math.max(...fit.rowW) * 0.72);
        const capFs = Math.max(12, Math.min(W, H) * 0.017);
        const sceneNum = String((L.ctx.k || 0) + 1).padStart(2, '0');
        const capTxt = `${secLabel || ('SCENE ' + sceneNum)}  ·  ${fmtTc(L.t)}`;
        const capW = (measure(capTxt, 'mg-mono').w * capFs) / 100;
        decos.push({ type: 'label', text: capTxt, x: subBox.x + (subBox.w - capW) / 2, y: y0 - capFs * 2.1, fs: capFs, t: L.t - 0.14 });
        decos.push({ type: 'line', x: subBox.x + (subBox.w - ruleW) / 2, y: y0 - capFs * 0.55, w: ruleW, h: Math.max(1.2, H * 0.0018), t: L.t - 0.10, dur: 0.60, axis: 'x', colorKind: 'soft' });
        fit.rows.forEach((row, r) => {
          let x = subBox.x + (subBox.w - fit.rowW[r]) / 2;
          const sep = L.isCJK ? '' : ' ';
          const rowTxt = row.map(k => words[k]).join(sep);
          addItem(row, rowTxt, x, y0 + r * fit.lh * 1.18, fit.fs, f, {
            isKey: false, t: times[row[0]] ?? L.t, kind: 'mist', dur: 0.62, lead: 0.18
          });
        });
      } else if (mgType === 'editorial_margin') {
        // Swiss Print Editorial 2-Column Margin Grid (left index rail + vertical hairline + asymmetric right stanza)
        const f = 'f-serif';
        const railW = box.w * (isPortrait ? 0.18 : 0.22);
        const dividerX = box.x + railW;
        const contentBox = {
          x: dividerX + box.w * 0.05,
          y: box.y + box.h * 0.16,
          w: box.w - railW - box.w * 0.09,
          h: box.h * 0.68
        };
        const fit = mgFit(words, f, contentBox, isPortrait ? 4 : 3, H * (isPortrait ? 0.088 : 0.125));
        const totH = fit.rows.length * fit.lh * 1.16;
        const y0 = contentBox.y + (contentBox.h - totH) / 2;

        const numTxt = `NO.${String((L.ctx.k || 0) + 1).padStart(2, '0')}`;
        const metaFs = Math.max(13, Math.min(W, H) * 0.019);
        decos.push({ type: 'label', text: numTxt, x: box.x + box.w * 0.02, y: y0, fs: metaFs, t: L.t - 0.12 });
        decos.push({ type: 'label', text: fmtTc(L.t), x: box.x + box.w * 0.02, y: y0 + metaFs * 1.55, fs: metaFs * 0.88, t: L.t - 0.06 });
        decos.push({ type: 'line', x: dividerX, y: Math.max(box.y, y0 - fit.fs * 0.25), w: Math.max(1.5, W * 0.0018), h: totH + fit.fs * 0.5, t: L.t - 0.12, dur: 0.55, axis: 'y', colorKind: 'soft' });

        fit.rows.forEach((row, r) => {
          let x = contentBox.x;
          for (const k of row) {
            addItem([k], words[k], x, y0 + r * fit.lh * 1.16, fit.fs, f, {
              isKey: k === keyIdx, t: times[k], kind: 'curtain', dur: 0.48, lead: 0.14
            });
            x += fit.ww[k] + fit.sp;
          }
        });
      } else if (mgType === 'chapter_card') {
        // Archival Documentary / Literary Chapter Title Card
        const f = 'f-serif';
        const innerBox = { x: box.x + box.w * 0.10, y: box.y + box.h * 0.24, w: box.w * 0.80, h: box.h * 0.52 };
        const fit = mgFit(words, f, innerBox, isPortrait ? 3 : 2, H * (isPortrait ? 0.088 : 0.135));
        const totH = fit.rows.length * fit.lh * 1.2;
        const y0 = innerBox.y + (innerBox.h - totH) / 2;
        const ruleW = Math.min(box.w * 0.88, Math.max(W * 0.34, Math.max(...fit.rowW) * 1.08));
        const rx = box.x + (box.w - ruleW) / 2;
        const capFs = Math.max(13, Math.min(W, H) * 0.018);
        const capTxt = `CHAPTER ${String((L.ctx.k || 0) + 1).padStart(2, '0')}  —  ${(L._effectiveSecType || (L.sec ? L.sec.type : 'VERSE')).toUpperCase()}`;
        const capW = (measure(capTxt, 'mg-mono').w * capFs) / 100;

        decos.push({ type: 'label', text: capTxt, x: box.x + (box.w - capW) / 2, y: y0 - capFs * 2.5, fs: capFs, t: L.t - 0.15 });
        decos.push({ type: 'line', x: rx, y: y0 - capFs * 0.80, w: ruleW, h: Math.max(1.2, H * 0.0016), t: L.t - 0.12, dur: 0.58, axis: 'x', colorKind: 'soft' });
        decos.push({ type: 'line', x: rx, y: y0 + totH + capFs * 0.45, w: ruleW, h: Math.max(1.2, H * 0.0016), t: L.t - 0.06, dur: 0.58, axis: 'x', origin: 1, colorKind: 'soft' });

        fit.rows.forEach((row, r) => {
          const sep = L.isCJK ? '' : ' ';
          const rowTxt = row.map(k => words[k]).join(sep);
          const x = box.x + (box.w - fit.rowW[r]) / 2;
          addItem(row, rowTxt, x, y0 + r * fit.lh * 1.2, fit.fs, f, {
            isKey: row.includes(keyIdx) && fit.rows.length > 1,
            t: times[row[0]] ?? L.t, kind: 'curtain', dur: 0.58, lead: 0.16
          });
        });
      } else if (mgType === 'storyboard') {
        // Film Storyboard Viewfinder Split: Setup (upper-left) & Payoff (lower-right) inside subtle crop frame
        const fx = box.x + box.w * 0.04, fy = box.y + box.h * 0.08, fw = box.w * 0.92, fh = box.h * 0.84;
        decos.push({ type: 'brackets', x: fx, y: fy, w: fw, h: fh, len: Math.min(fw, fh) * 0.09, lw: Math.max(2, Math.min(W, H) * 0.0025), t: L.t - 0.14, dur: 0.45, colorKind: 'soft' });
        const midY = fy + fh * 0.50;
        decos.push({ type: 'line', x: fx + fw * 0.06, y: midY, w: fw * 0.88, h: Math.max(1.2, H * 0.0018), t: L.t - 0.08, dur: 0.55, axis: 'x', colorKind: 'soft' });
        const lblFs = Math.max(12, Math.min(W, H) * 0.017);
        decos.push({ type: 'label', text: `FRAME ${String((L.ctx.k || 0) + 1).padStart(2, '0')}  ·  ${fmtTc(L.t)}`, x: fx + fw * 0.06, y: fy + fh * 0.05, fs: lblFs, t: L.t - 0.12 });

        const h1 = Math.max(1, Math.ceil(n / 2));
        const A = words.slice(0, h1), B = words.slice(h1);
        const sep = L.isCJK ? '' : ' ';
        const topBox = { x: fx + fw * 0.06, y: fy + fh * 0.18, w: fw * 0.84, h: fh * 0.26 };
        const fa = mgFit(A, 'f-cond', topBox, 2, H * (isPortrait ? 0.072 : 0.105));
        const ya = topBox.y + (topBox.h - fa.rows.length * fa.lh) / 2;
        fa.rows.forEach((row, r) => {
          const txt = row.map(k => A[k]).join(sep);
          addItem(row, txt, topBox.x, ya + r * fa.lh, fa.fs, 'f-cond', {
            isKey: false, t: times[row[0]] ?? L.t, kind: 'curtain', dur: 0.46, lead: 0.14
          });
        });
        if (B.length) {
          const botBox = { x: fx + fw * 0.10, y: midY + fh * 0.08, w: fw * 0.84, h: fh * 0.34 };
          const fb = mgFit(B, 'f-serif', botBox, 2, H * (isPortrait ? 0.095 : 0.145));
          const yb = botBox.y + (botBox.h - fb.rows.length * fb.lh) / 2;
          fb.rows.forEach((row, r) => {
            const txt = row.map(k => B[k]).join(sep);
            const rx = botBox.x + botBox.w - fb.rowW[r];
            addItem(row.map(k => h1 + k), txt, rx, yb + r * fb.lh, fb.fs, 'f-serif', {
              isKey: true, t: times[h1 + row[0]] ?? L.t, kind: 'mist', dur: 0.56, lead: 0.14
            });
          });
        }
      } else if (mgType === 'horizon') {
        // Calm Breathing Horizon: single razor-thin line, serene lyric above, whisper reflection below
        const f = 'f-serif';
        const horizonY = box.y + box.h * 0.54;
        const fit = mgFit(words, f, { x: box.x + box.w * 0.06, y: box.y + box.h * 0.14, w: box.w * 0.88, h: box.h * 0.34 }, isPortrait ? 3 : 2, H * (isPortrait ? 0.074 : 0.112));
        const totH = fit.rows.length * fit.lh * 1.15;
        const y0 = horizonY - totH - fit.fs * 0.30;
        const sep = L.isCJK ? '' : ' ';

        decos.push({ type: 'line', x: box.x + box.w * 0.05, y: horizonY, w: box.w * 0.90, h: Math.max(1.5, H * 0.002), t: L.t - 0.16, dur: 0.85, axis: 'x', colorKind: 'soft' });
        fit.rows.forEach((row, r) => {
          const txt = row.map(k => words[k]).join(sep);
          const x = box.x + (box.w - fit.rowW[r]) / 2;
          const yy = y0 + r * fit.lh * 1.15;
          addItem(row, txt, x, yy, fit.fs, f, {
            isKey: false, t: times[row[0]] ?? L.t, kind: 'mist', dur: 0.72, lead: 0.20, ambient: 'breathe'
          });
        });
        // Subtle water-horizon reflection of the last row
        const lastRow = fit.rows[fit.rows.length - 1];
        const reflTxt = lastRow.map(k => words[k]).join(sep);
        const rx = box.x + (box.w - fit.rowW[fit.rows.length - 1]) / 2;
        addItem([], reflTxt, rx, horizonY + fit.fs * 0.28, fit.fs, f, {
          ghost: true, mirror: true, op: 0.16, t: L.t + 0.08, kind: 'mist', dur: 0.90, lead: 0.15, ambient: 'breathe'
        });
      } else if (mgType === 'ripple') {
        // Calm Water Ripple: serene centered lyric + concentric hairline rings expanding behind key word
        const f = 'f-serif';
        const fit = mgFit(words, f, { x: box.x + box.w * 0.08, y: box.y + box.h * 0.22, w: box.w * 0.84, h: box.h * 0.56 }, isPortrait ? 3 : 2, H * (isPortrait ? 0.080 : 0.118));
        const totH = fit.rows.length * fit.lh * 1.24;
        const y0 = box.y + (box.h - totH) / 2;
        let ringX = box.x + box.w / 2, ringY = box.y + box.h / 2, ringT = L.t;

        fit.rows.forEach((row, r) => {
          let x = box.x + (box.w - fit.rowW[r]) / 2;
          for (const k of row) {
            const isKey = k === keyIdx;
            const it = addItem([k], words[k], x, y0 + r * fit.lh * 1.24, fit.fs, f, {
              isKey, t: times[k], kind: 'mist', dur: 0.68, lead: 0.18, ambient: 'float'
            });
            if (isKey) { ringX = it.cx; ringY = it.cy; ringT = times[k] ?? L.t; }
            x += fit.ww[k] + fit.sp;
          }
        });
        const maxR = Math.min(W, H) * (isPortrait ? 0.34 : 0.30);
        decos.push({ type: 'ring', x: ringX, y: ringY, r0: Math.max(18, fit.fs * 0.45), r1: maxR * 0.72, lw: 1.8, t: ringT - 0.05, dur: Math.max(1.2, L.dur * 0.85), colorKind: 'accent' });
        decos.push({ type: 'ring', x: ringX, y: ringY, r0: Math.max(14, fit.fs * 0.32), r1: maxR, lw: 1.2, t: ringT + 0.18, dur: Math.max(1.3, L.dur * 0.90), colorKind: 'soft' });
        decos.push({ type: 'ring', x: ringX, y: ringY, r0: Math.max(12, fit.fs * 0.25), r1: maxR * 1.22, lw: 0.9, t: ringT + 0.40, dur: Math.max(1.4, L.dur * 0.95), colorKind: 'soft' });
      } else if (LETTERBOX_LAYOUTS.has(mgType)) {
        // =========================================================================
        // Cinema Letterbox & Travel-Film Narrative System (10 layouts · 10 film motions · Kinetic & Still!)
        //   Bottom-Bar 5: lb_still, lb_hop, lb_stage, lb_strip, lb_pulse (strictly inside 2.35:1/2.39:1 bottom bar)
        //   Travel-Film In-Frame / Cross-Border / Dual-Bar 5: lb_corner, lb_vertical, lb_crossbar, lb_skyline, lb_dualbar
        // =========================================================================
        const LB_STILL_SET = new Set(['lb_fade', 'lb_track_expand', 'lb_lens_bloom', 'fade', 'inkreveal', 'focuspull', 'typefade', 'blurfocus', 'breeze', 'breathe']);
        const LB_HOP_SET   = new Set(['lb_hop', 'lb_bounce', 'lb_shutter', 'lb_karaoke_wave', 'pop', 'rubber', 'wave', 'cascade', 'squash', 'stutter', 'drop', 'gravity', 'collide']);
        const LB_GLIDE_SET = new Set(['lb_glide', 'lb_mask_rise', 'lb_pan_whip', 'wipe', 'rise', 'slam', 'dash', 'skew', 'split', 'stretch']);

        const resolveLbMotion = (defaultMode) => {
          if (themeName === 'lb_fade')         return { kind: 'lb_still',        activeHop: false, bounceAmp: 0,    dur: 0.56, lead: 0.16, karaokeDim: false, isStill: true };
          if (themeName === 'lb_track_expand') return { kind: 'lb_track_expand', activeHop: false, bounceAmp: 0,    dur: 0.68, lead: 0.18, karaokeDim: false, isStill: true };
          if (themeName === 'lb_lens_bloom')   return { kind: 'lb_lens_bloom',   activeHop: false, bounceAmp: 0,    dur: 0.72, lead: 0.20, karaokeDim: false, isStill: true };
          if (themeName === 'lb_mask_rise')    return { kind: 'lb_mask_rise',    activeHop: false, bounceAmp: 0.35, dur: 0.44, lead: 0.14, karaokeDim: false, isStill: false };
          if (themeName === 'lb_pan_whip')     return { kind: 'lb_pan_whip',     activeHop: false, bounceAmp: 0.55, dur: 0.36, lead: 0.10, karaokeDim: false, isStill: false };
          if (themeName === 'lb_karaoke_wave') return { kind: 'lb_karaoke_wave', activeHop: true,  bounceAmp: 0.72, dur: 0.42, lead: 0.12, karaokeDim: true,  isStill: false };
          if (themeName === 'lb_shutter')      return { kind: 'lb_shutter',      activeHop: true,  bounceAmp: 0.85, dur: 0.26, lead: 0.06, karaokeDim: true,  isStill: false };
          if (themeName === 'lb_hop')          return { kind: 'lb_hop',          activeHop: true,  bounceAmp: 1.0,  dur: 0.34, lead: 0.10, karaokeDim: true,  isStill: false };
          if (themeName === 'lb_bounce')       return { kind: 'lb_bounce',       activeHop: true,  bounceAmp: 1.22, dur: 0.32, lead: 0.08, karaokeDim: true,  isStill: false };
          if (themeName === 'lb_glide')        return { kind: 'lb_glide',        activeHop: !!lineBeatSnap && (L._effectiveSecType === 'chorus' || linePacing === 'snap'), bounceAmp: 0.55, dur: 0.40, lead: 0.12, karaokeDim: false, isStill: false };
          if (themeName === 'inkreveal')       return { kind: 'curtain',         activeHop: false, bounceAmp: 0,    dur: 0.52, lead: 0.14, karaokeDim: false, isStill: true };
          if (themeName === 'focuspull' || themeName === 'blurfocus') return { kind: 'mist', activeHop: false, bounceAmp: 0, dur: 0.58, lead: 0.16, karaokeDim: false, isStill: true };
          if (themeName === 'typefade')        return { kind: 'lb_typefade',     activeHop: false, bounceAmp: 0,    dur: 0.40, lead: 0.10, karaokeDim: false, isStill: true };
          if (LB_STILL_SET.has(themeName))     return { kind: 'lb_still',        activeHop: false, bounceAmp: 0,    dur: 0.54, lead: 0.16, karaokeDim: false, isStill: true };
          if (LB_HOP_SET.has(themeName))       return { kind: 'lb_hop',          activeHop: true,  bounceAmp: 1.0,  dur: 0.34, lead: 0.10, karaokeDim: true,  isStill: false };
          if (LB_GLIDE_SET.has(themeName))     return { kind: 'lb_glide',        activeHop: false, bounceAmp: 0.45, dur: 0.40, lead: 0.12, karaokeDim: false, isStill: false };
          if (linePacing === 'float')          return { kind: 'lb_track_expand', activeHop: false, bounceAmp: 0,    dur: 0.64, lead: 0.18, karaokeDim: false, isStill: true };
          if (linePacing === 'snap')           return { kind: 'lb_shutter',      activeHop: true,  bounceAmp: 1.15, dur: 0.28, lead: 0.08, karaokeDim: true,  isStill: false };
          if (defaultMode === 'still')         return { kind: 'lb_still',        activeHop: false, bounceAmp: 0,    dur: 0.56, lead: 0.16, karaokeDim: false, isStill: true };
          if (defaultMode === 'track')         return { kind: 'lb_track_expand', activeHop: false, bounceAmp: 0,    dur: 0.66, lead: 0.18, karaokeDim: false, isStill: true };
          if (defaultMode === 'bloom')         return { kind: 'lb_lens_bloom',   activeHop: false, bounceAmp: 0,    dur: 0.68, lead: 0.18, karaokeDim: false, isStill: true };
          if (defaultMode === 'mask')          return { kind: 'lb_mask_rise',    activeHop: false, bounceAmp: 0.4,  dur: 0.44, lead: 0.14, karaokeDim: false, isStill: false };
          if (defaultMode === 'whip')          return { kind: 'lb_pan_whip',     activeHop: false, bounceAmp: 0.55, dur: 0.36, lead: 0.10, karaokeDim: false, isStill: false };
          if (defaultMode === 'wave')          return { kind: 'lb_karaoke_wave', activeHop: true,  bounceAmp: 0.72, dur: 0.42, lead: 0.12, karaokeDim: true,  isStill: false };
          if (defaultMode === 'bounce')        return { kind: 'lb_bounce',       activeHop: true,  bounceAmp: 1.18, dur: 0.32, lead: 0.08, karaokeDim: true,  isStill: false };
          if (defaultMode === 'glide')         return { kind: 'lb_glide',        activeHop: !!lineBeatSnap && L._effectiveSecType === 'chorus', bounceAmp: L._effectiveSecType === 'chorus' ? 0.6 : 0, dur: 0.40, lead: 0.12, karaokeDim: false, isStill: false };
          return { kind: 'lb_hop', activeHop: true, bounceAmp: 1.0, dur: 0.34, lead: 0.10, karaokeDim: true, isStill: false };
        };

        // Dedicated bottom-bar fitter: strongly prefers crisp 1-line cinema subtitle, wraps to 2 compact lines only when needed
        const lbFit = (ws, font, subBox, maxRows, maxFs, tightCjk) => {
          const isCJK = CJK_RE.test(ws.join(''));
          const ww = ws.map(w => measure(w, font).w);
          const rawSp = measure('n n', font).w - measure('nn', font).w;
          const sp = isCJK ? (tightCjk ? 5 : 10) : Math.max(15, Math.min(28, rawSp * 0.90));
          const lh = getFontSpec(font, cfg.fontPack).lh || 1.02;
          const cnt = ws.length;
          let best = null;
          const minSingleFs = Math.min(maxFs * 0.68, Math.max(22, subBox.h * 0.24));
          for (let r = 1; r <= Math.min(maxRows, cnt); r++) {
            const tot = ww.reduce((a, b) => a + b, 0) + sp * Math.max(0, cnt - 1);
            const target = tot / r;
            const rows = [];
            let cur = [], cw = 0;
            for (let k = 0; k < cnt; k++) {
              const add = (cur.length ? sp : 0) + ww[k];
              if (cur.length && cw + add / 2 > target && rows.length < r - 1 && cnt - k >= r - 1 - rows.length) {
                rows.push(cur); cur = []; cw = 0;
              }
              cur.push(k);
              cw += (cur.length > 1 ? sp : 0) + ww[k];
            }
            rows.push(cur);
            const rw = rows.map(rr => rr.reduce((a, k, j) => a + ww[k] + (j ? sp : 0), 0));
            const mw = Math.max(...rw, 1);
            const rowGap = r > 1 ? 1.16 : 1.0;
            let fs = Math.min((subBox.w * 100) / mw, (subBox.h * 100) / Math.max(1, r * lh * rowGap * 100), maxFs);
            if (!best) {
              best = { rows, rw, fs, rowGap };
            } else if (best.rows.length === 1 && best.fs >= minSingleFs) {
              // Keep clean single-line cinema subtitle whenever readable!
              continue;
            } else if (fs > best.fs * 1.12) {
              best = { rows, rw, fs, rowGap };
            }
          }
          const k = best.fs / 100;
          return {
            rows: best.rows,
            rowW: best.rw.map(x => x * k),
            fs: best.fs,
            lh: lh * best.fs * best.rowGap,
            ww: ww.map(x => x * k),
            sp: sp * k
          };
        };

        const sep = L.isCJK ? '' : ' ';
        const safeBox = {
          x: box.x,
          y: box.y + box.h * 0.08,
          w: box.w,
          h: box.h * 0.84
        };
        // Cinema subtitle cap: ~38-44px on 1080p (leaves generous headroom inside the 132px bottom black bar for kinetic hops!)
        const baseCapFs = Math.max(20, Math.min(safeBox.h * (isPortrait ? 0.36 : 0.42), FW * (isPortrait ? 0.044 : 0.025)));

        if (mgType === 'lb_still') {
          // 1. Pure Art-House Cinema Subtitle (Static poise, optical dissolve, zero visual clutter)
          const mot = resolveLbMotion('still');
          const f = 'f-serif';
          const fit = lbFit(words, f, { x: safeBox.x + safeBox.w * 0.04, y: safeBox.y, w: safeBox.w * 0.92, h: safeBox.h }, 2, baseCapFs, true);
          const totH = fit.rows.length * fit.lh;
          const y0 = safeBox.y + (safeBox.h - totH) / 2;
          const headroom = Math.max(6, (box.h - totH) * 0.36);
          const hopPx = Math.min(18, headroom * mot.bounceAmp);

          if (mot.isStill) {
            // Join full row for razor-sharp kerning and serene stillness
            fit.rows.forEach((row, r) => {
              const rowTxt = row.map(k => words[k]).join(sep);
              const mRow = measure(rowTxt, f);
              const rw = (mRow.w * fit.fs) / 100;
              const rx = safeBox.x + (safeBox.w - rw) / 2;
              addItem(row, rowTxt, rx, y0 + r * fit.lh, fit.fs, f, {
                isKey: false, t: times[row[0]] ?? L.t,
                kind: mot.kind, dur: mot.dur, lead: mot.lead,
                lbActiveHop: false, lbHopPx: 0, lbStill: true
              });
            });
          } else {
            // User explicitly paired lb_still with a kinetic transition -> keep exact clean still geometry but hop word-by-word!
            fit.rows.forEach((row, r) => {
              let x = safeBox.x + (safeBox.w - fit.rowW[r]) / 2;
              for (const k of row) {
                addItem([k], words[k], x, y0 + r * fit.lh, fit.fs, f, {
                  isKey: k === keyIdx, t: times[k],
                  kind: mot.kind, dir: 1, dur: mot.dur, lead: mot.lead,
                  lbActiveHop: mot.activeHop, lbHopPx: hopPx, lbKaraokeDim: mot.karaokeDim
                });
                x += fit.ww[k] + fit.sp;
              }
            });
          }
          // Whisper-thin centered cinema divider above/below only if subtle accent is appropriate (super minimal!)
          const ruleW = Math.min(safeBox.w * 0.14, Math.max(36, Math.max(...fit.rowW) * 0.16));
          decos.push({
            type: 'line',
            x: safeBox.x + (safeBox.w - ruleW) / 2,
            y: Math.min(box.y + box.h - 3, y0 + totH + Math.max(6, box.h * 0.08)),
            w: ruleW, h: 1.4,
            t: L.t - 0.08, dur: 0.65, axis: 'x', colorKind: 'soft'
          });
        } else if (mgType === 'lb_hop') {
          // 2. Rhythmic Word-by-Word Baseline Hop (Each word hops cleanly on its vocal timestamp inside the bottom black bar!)
          const mot = resolveLbMotion('hop');
          const f = 'f-cond';
          const fit = lbFit(words, f, { x: safeBox.x + safeBox.w * 0.03, y: safeBox.y, w: safeBox.w * 0.94, h: safeBox.h }, 2, baseCapFs * 1.04, true);
          const totH = fit.rows.length * fit.lh;
          const y0 = safeBox.y + (safeBox.h - totH) / 2 + (mot.activeHop ? Math.min(4, box.h * 0.03) : 0);
          const headroom = Math.max(8, (box.h - totH) * 0.42);
          const hopPx = Math.min(20, headroom * Math.max(0.75, mot.bounceAmp));

          fit.rows.forEach((row, r) => {
            const itemWs = row.map(k => (k === keyIdx ? fit.ww[k] * 1.08 : fit.ww[k]));
            const exactRowW = itemWs.reduce((a, b) => a + b, 0) + fit.sp * Math.max(0, row.length - 1);
            let x = safeBox.x + (safeBox.w - exactRowW) / 2;
            row.forEach((k, j) => {
              const isKey = k === keyIdx;
              const fsz = isKey ? fit.fs * 1.08 : fit.fs;
              const yShift = isKey ? -(fsz - fit.fs) * 0.12 : 0;
              addItem([k], words[k], x, y0 + r * fit.lh + yShift, fsz, f, {
                isKey, t: times[k],
                kind: mot.kind, dir: 1, dur: mot.dur, lead: mot.lead,
                punch: isKey && !mot.isStill,
                lbActiveHop: mot.activeHop, lbHopPx: hopPx, lbKaraokeDim: mot.karaokeDim, lbStill: mot.isStill
              });
              x += itemWs[j] + fit.sp;
            });
          });
          // Delicate rhythm progress rail along the bottom rim of the black bar
          const maxRW = Math.min(safeBox.w * 0.88, Math.max(...fit.rowW));
          const railX = safeBox.x + (safeBox.w - maxRW) / 2;
          const railY = box.y + box.h - Math.max(4, box.h * 0.045);
          decos.push({ type: 'line', x: railX, y: railY, w: maxRW, h: 1.5, t: L.t, dur: Math.max(0.4, L.dur * 0.90), axis: 'x', colorKind: mot.isStill ? 'soft' : 'accent' });
        } else if (mgType === 'lb_stage') {
          // 3. Narrative Call-and-Response Split (Setup left | subtle hairline | Payoff right — inside the bottom black bar!)
          const mot = resolveLbMotion(L._effectiveSecType === 'chorus' ? 'hop' : 'glide');
          const fSetup = 'f-serif';
          const fPay = 'f-cond';
          if (n <= 1) {
            const fit = lbFit(words, fPay, safeBox, 1, baseCapFs * 1.08, true);
            const y0 = safeBox.y + (safeBox.h - fit.lh) / 2;
            const rx = safeBox.x + (safeBox.w - fit.rowW[0]) / 2;
            addItem([0], words[0], rx, y0, fit.fs, fPay, {
              isKey: true, t: times[0] ?? L.t, kind: mot.kind, dir: 1, dur: mot.dur, lead: mot.lead,
              lbActiveHop: mot.activeHop, lbHopPx: Math.min(18, box.h * 0.14 * mot.bounceAmp), lbStill: mot.isStill
            });
            const dashW = Math.min(42, safeBox.w * 0.04);
            const midY = y0 + fit.lh * 0.50;
            decos.push({ type: 'line', x: rx - dashW - 18, y: midY, w: dashW, h: 1.4, t: L.t - 0.06, dur: 0.38, axis: 'x', origin: 1, colorKind: 'soft' });
            decos.push({ type: 'line', x: rx + fit.rowW[0] + 18, y: midY, w: dashW, h: 1.4, t: L.t - 0.06, dur: 0.38, axis: 'x', colorKind: 'soft' });
          } else {
            // Find natural narrative split (prefer internal punctuation near midpoint, else balanced char weight)
            let splitAt = -1;
            const lo = Math.max(1, Math.floor(n * 0.25));
            const hi = Math.min(n - 1, Math.ceil(n * 0.75));
            for (let k = lo; k <= hi; k++) {
              if (/[,，、;；—…?!？！.。]$/.test(words[k - 1] || '')) {
                splitAt = k;
                break;
              }
            }
            if (splitAt < 1) {
              const charLens = words.map(w => [...w].length + 1);
              const totalC = charLens.reduce((a, b) => a + b, 0);
              let acc = 0;
              splitAt = Math.ceil(n / 2);
              for (let k = 1; k < n; k++) {
                acc += charLens[k - 1];
                if (acc >= totalC * 0.46) { splitAt = k; break; }
              }
            }
            const A = words.slice(0, splitAt);
            const B = words.slice(splitAt);
            const gapMid = Math.max(28, safeBox.w * 0.032);
            const halfW = (safeBox.w - gapMid * 2) / 2;
            const midX = safeBox.x + safeBox.w / 2;
            const leftBox  = { x: safeBox.x, y: safeBox.y, w: halfW, h: safeBox.h };
            const rightBox = { x: midX + gapMid, y: safeBox.y, w: halfW, h: safeBox.h };

            const fa = lbFit(A, fSetup, leftBox, 2, baseCapFs * 0.96, true);
            const fb = lbFit(B, fPay, rightBox, 2, baseCapFs * 1.02, true);
            const sharedFs = Math.min(fa.fs, fb.fs);
            const kA = sharedFs / Math.max(1, fa.fs);
            const kB = sharedFs / Math.max(1, fb.fs);
            const totHA = fa.rows.length * fa.lh * kA;
            const totHB = fb.rows.length * fb.lh * kB;
            const yA0 = safeBox.y + (safeBox.h - totHA) / 2;
            const yB0 = safeBox.y + (safeBox.h - totHB) / 2;
            const headroom = Math.max(8, (box.h - Math.max(totHA, totHB)) * 0.38);
            const hopPx = Math.min(18, headroom * Math.max(0.7, mot.bounceAmp));

            // Center editorial hairline divider
            const divH = Math.min(safeBox.h * 0.56, Math.max(24, Math.max(totHA, totHB) * 0.85));
            decos.push({
              type: 'line',
              x: midX - 0.75, y: safeBox.y + (safeBox.h - divH) / 2,
              w: 1.5, h: divH,
              t: (times[splitAt] ?? L.t) - 0.08, dur: 0.38, axis: 'y', colorKind: 'accent'
            });

            // Setup half (right-aligned toward center divider for tight editorial tension!)
            fa.rows.forEach((row, r) => {
              if (mot.isStill) {
                const txt = row.map(k => A[k]).join(sep);
                const rw = (measure(txt, fSetup).w * sharedFs) / 100;
                addItem(row, txt, midX - gapMid - rw, yA0 + r * fa.lh * kA, sharedFs, fSetup, {
                  isKey: false, op: 0.88, t: times[row[0]] ?? L.t,
                  kind: mot.kind, dir: -1, dur: mot.dur, lead: mot.lead, lbStill: true
                });
              } else {
                const rowW = fa.rowW[r] * kA;
                let x = midX - gapMid - rowW;
                for (const k of row) {
                  addItem([k], A[k], x, yA0 + r * fa.lh * kA, sharedFs, fSetup, {
                    isKey: k === keyIdx, op: 0.88, t: times[k],
                    kind: mot.kind, dir: -1, dur: mot.dur, lead: mot.lead,
                    lbActiveHop: mot.activeHop, lbHopPx: hopPx * 0.85, lbKaraokeDim: mot.karaokeDim
                  });
                  x += (fa.ww[k] + fa.sp) * kA;
                }
              }
            });

            // Payoff half (left-aligned outward from center divider!)
            fb.rows.forEach((row, r) => {
              if (mot.isStill) {
                const txt = row.map(k => B[k]).join(sep);
                const hasKey = row.some(k => splitAt + k === keyIdx);
                addItem(row.map(k => splitAt + k), txt, midX + gapMid, yB0 + r * fb.lh * kB, sharedFs, fPay, {
                  isKey: hasKey, op: 1.0, t: times[splitAt + row[0]] ?? L.t,
                  kind: mot.kind, dir: 1, dur: mot.dur, lead: mot.lead, lbStill: true
                });
              } else {
                let x = midX + gapMid;
                for (const k of row) {
                  const gk = splitAt + k;
                  const isKey = gk === keyIdx;
                  addItem([gk], B[k], x, yB0 + r * fb.lh * kB, sharedFs, fPay, {
                    isKey, op: 1.0, t: times[gk],
                    kind: mot.kind, dir: 1, dur: mot.dur, lead: mot.lead,
                    punch: isKey,
                    lbActiveHop: mot.activeHop, lbHopPx: hopPx, lbKaraokeDim: mot.karaokeDim
                  });
                  x += (fb.ww[k] + fb.sp) * kB;
                }
              }
            });
          }
        } else if (mgType === 'lb_strip') {
          // 4. Documentary / 35mm Film Timecode Strip (Left index/timecode rail + left-aligned narrative ribbon + bottom scrubber)
          const mot = resolveLbMotion(L._effectiveSecType === 'chorus' ? 'hop' : 'glide');
          const f = 'f-serif';
          const railW = L._showMeta ? (safeBox.w * (isPortrait ? 0.13 : 0.155)) : (safeBox.w * 0.018);
          const divX = safeBox.x + railW;
          const txtBox = {
            x: divX + safeBox.w * 0.028,
            y: safeBox.y,
            w: safeBox.w - railW - safeBox.w * 0.04,
            h: safeBox.h
          };
          const fit = lbFit(words, f, txtBox, 2, baseCapFs * 0.98, true);
          const totH = fit.rows.length * fit.lh;
          const y0 = txtBox.y + (txtBox.h - totH) / 2;
          const headroom = Math.max(7, (box.h - totH) * 0.38);
          const hopPx = Math.min(17, headroom * Math.max(0.7, mot.bounceAmp));

          // Left film index & timecode metadata (whisper-subtle, inside the black bar!)
          const sceneNo = String((L.ctx.k || 0) + 1).padStart(2, '0');
          const metaFs = Math.max(12, Math.min(17, box.h * 0.135));
          const metaTxt = isPortrait ? sceneNo : `${sceneNo}  ·  ${fmtTc(L.t)}`;
          decos.push({ type: 'label', text: metaTxt, x: safeBox.x, y: safeBox.y + (safeBox.h - metaFs) / 2, fs: metaFs, t: L.t - 0.10 });
          const tickH = Math.min(safeBox.h * 0.50, Math.max(22, totH * 0.82));
          decos.push({ type: 'line', x: divX, y: safeBox.y + (safeBox.h - tickH) / 2, w: 1.4, h: tickH, t: L.t - 0.08, dur: 0.40, axis: 'y', colorKind: 'accent' });

          fit.rows.forEach((row, r) => {
            let x = txtBox.x;
            for (const k of row) {
              const isKey = k === keyIdx;
              addItem([k], words[k], x, y0 + r * fit.lh, fit.fs, f, {
                isKey, t: times[k],
                kind: mot.kind, dir: 1, dur: mot.dur, lead: mot.lead,
                lbActiveHop: mot.activeHop, lbHopPx: hopPx, lbKaraokeDim: mot.karaokeDim, lbStill: mot.isStill
              });
              x += fit.ww[k] + fit.sp;
            }
          });
          // Smooth film progress line beneath the narrative track
          const progW = Math.min(txtBox.w, Math.max(...fit.rowW, txtBox.w * 0.35));
          decos.push({
            type: 'line',
            x: txtBox.x, y: box.y + box.h - Math.max(4, box.h * 0.05),
            w: progW, h: 1.4, t: L.t, dur: Math.max(0.4, L.dur * 0.90), axis: 'x', colorKind: 'soft'
          });
        } else if (mgType === 'lb_pulse') {
          // 5. lb_pulse — Narrative Climax Hero Spotlight & Bounce (Hero word enlarges + accent underline sweep + beat spring inside the black bar!)
          const mot = resolveLbMotion('bounce');
          const fBase = 'f-serif';
          const fHero = 'f-cond';
          const fit = lbFit(words, fBase, { x: safeBox.x + safeBox.w * 0.04, y: safeBox.y, w: safeBox.w * 0.92, h: safeBox.h }, 2, baseCapFs * 0.98, true);
          const heroScale = fit.rows.length === 1 ? 1.18 : 1.12;
          const heroFs = Math.min(safeBox.h * 0.50, fit.fs * heroScale);
          const totH = fit.rows.length * fit.lh;
          const y0 = safeBox.y + (safeBox.h - totH) / 2;
          const headroom = Math.max(8, (box.h - Math.max(totH, heroFs * 1.05)) * 0.42);
          const hopPx = Math.min(20, headroom * Math.max(0.85, mot.bounceAmp));

          fit.rows.forEach((row, r) => {
            // Recompute exact row width accounting for enlarged hero word
            const itemWs = row.map(k => {
              const isK = k === keyIdx;
              const ff = isK ? fHero : fBase;
              const fsz = isK ? heroFs : fit.fs;
              return (measure(words[k], ff).w * fsz) / 100;
            });
            const exactRowW = itemWs.reduce((a, b) => a + b, 0) + fit.sp * Math.max(0, row.length - 1);
            let x = safeBox.x + (safeBox.w - exactRowW) / 2;
            row.forEach((k, j) => {
              const isKey = k === keyIdx;
              const ff = isKey ? fHero : fBase;
              const fsz = isKey ? heroFs : fit.fs;
              const yShift = isKey ? -(heroFs - fit.fs) * 0.14 : 0;
              const it = addItem([k], words[k], x, y0 + r * fit.lh + yShift, fsz, ff, {
                isKey, op: isKey ? 1.0 : 0.86, t: times[k],
                kind: isKey ? mot.kind : (mot.isStill ? mot.kind : 'lb_glide'),
                dir: k < keyIdx ? -1 : 1,
                dur: isKey ? mot.dur : Math.max(0.32, mot.dur * 1.05),
                lead: mot.lead,
                punch: isKey && !mot.isStill,
                lbActiveHop: mot.activeHop,
                lbHopPx: isKey ? hopPx : hopPx * 0.65,
                lbKaraokeDim: mot.karaokeDim,
                lbStill: mot.isStill
              });
              if (isKey) {
                // Sleek animated accent underline beneath ONLY the narrative hero word!
                const ulY = Math.min(box.y + box.h - 4, it.cy + it.h * 0.56 + 3);
                decos.push({
                  type: 'line',
                  x: it.cx - it.w * 0.50, y: ulY,
                  w: it.w, h: Math.max(2, box.h * 0.018),
                  t: (times[k] ?? L.t) - 0.02, dur: 0.34, axis: 'x', colorKind: 'accent'
                });
              }
              x += itemWs[j] + fit.sp;
            });
          });
        } else if (mgType === 'lb_corner') {
          // 6. Travel-Film In-Frame Corner Callout (Sam Kolder / B站旅拍热门角落批注：竖锚线 + 胶片时码 + 角落留白字轨)
          const mot = resolveLbMotion(L._effectiveSecType === 'chorus' ? 'whip' : 'mask');
          const z = getCinemaLetterboxZone(FW, FH, cfg.safeVerticalUI);
          const hasTopBar = (FW / Math.max(1, FH) < 2.05) && !isPortrait;
          const picTop = hasTopBar ? z.barH : (isPortrait ? FH * 0.11 : 0);
          const picBot = z.clipY;
          const picH = Math.max(140, picBot - picTop);
          const cornerIdx = (hashStr((L.text || '') + '|tc|' + L.id) % 3); // 0: bottom-left, 1: upper-left, 2: bottom-right
          const isRight = !isPortrait && cornerIdx === 2;
          const isUpper = cornerIdx === 1;

          const f = 'f-serif';
          const maxCornerW = FW * (isPortrait ? 0.78 : 0.46);
          const maxCornerH = picH * (isPortrait ? 0.24 : 0.32);
          const cornerCapFs = Math.max(22, Math.min(FH * (isPortrait ? 0.032 : 0.044), FW * 0.028));
          const fit = lbFit(words, f, { x: 0, y: 0, w: maxCornerW, h: maxCornerH }, isPortrait ? 3 : 2, cornerCapFs, true);
          const totH = fit.rows.length * fit.lh;
          const maxRW = Math.max(...fit.rowW, 80);

          const marginX = FW * (isPortrait ? 0.075 : 0.068);
          const marginY = Math.max(24, picH * 0.085);
          const metaFs = Math.max(12, Math.min(16, Math.min(FW, FH) * 0.0145));
          const metaGap = L._showMeta ? (metaFs * 1.45) : 0;
          const blockH = metaGap + totH;

          const anchorX = isRight ? (FW - marginX) : marginX;
          const topY = isUpper ? (picTop + marginY) : (picBot - marginY - blockH);
          const textXBase = isRight ? (anchorX - FW * 0.016) : (anchorX + FW * 0.016);
          const textY0 = topY + metaGap;

          // Animated vertical editorial anchor line along corner edge
          decos.push({
            type: 'line',
            x: anchorX, y: topY + 2,
            w: Math.max(2, FW * 0.0016), h: Math.max(28, blockH - 4),
            t: L.t - 0.12, dur: 0.44, axis: 'y', colorKind: 'accent'
          });
          // Crisp minimalist travel film metadata stamp (35MM · SCENE 04 · 00:18.5 — hidden by default unless showMetaLabels is enabled)
          const sceneNum = String((L.ctx.k || 0) + 1).padStart(2, '0');
          const metaTxt = `35MM  ·  SCENE ${sceneNum}  ·  ${fmtTc(L.t)}`;
          const metaW = (measure(metaTxt, 'mg-mono').w * metaFs) / 100;
          decos.push({
            type: 'label', isMeta: true, text: metaTxt,
            x: isRight ? (textXBase - metaW) : textXBase,
            y: L._showMeta ? topY : (topY - metaFs * 1.5),
            fs: metaFs, t: L.t - 0.10
          });

          const hopPx = Math.min(18, fit.fs * 0.42 * Math.max(0.65, mot.bounceAmp));
          fit.rows.forEach((row, r) => {
            const rowW = fit.rowW[r];
            let x = isRight ? (textXBase - rowW) : textXBase;
            for (const k of row) {
              const isKey = k === keyIdx;
              addItem([k], words[k], x, textY0 + r * fit.lh, fit.fs, f, {
                isKey, op: isKey ? 1.0 : 0.94, t: times[k],
                kind: mot.kind, dir: isRight ? -1 : 1, dur: mot.dur, lead: mot.lead,
                punch: isKey && !mot.isStill,
                lbActiveHop: mot.activeHop, lbHopPx: hopPx, lbKaraokeDim: mot.karaokeDim, lbStill: mot.isStill
              });
              x += fit.ww[k] + fit.sp;
            }
          });
        } else if (mgType === 'lb_vertical') {
          // 7. Travel-Film Vertical Margin Poetry (日系/东方旅拍画侧竖排长句：左右留白边缘 + 细竖线 + 序号印记)
          const mot = resolveLbMotion(L._effectiveSecType === 'chorus' ? 'wave' : 'bloom');
          const z = getCinemaLetterboxZone(FW, FH, cfg.safeVerticalUI);
          const hasTopBar = (FW / Math.max(1, FH) < 2.05) && !isPortrait;
          const picTop = hasTopBar ? z.barH : (isPortrait ? FH * 0.11 : 0);
          const picBot = z.clipY;
          const picH = Math.max(180, picBot - picTop);
          const onRight = (hashStr((L.text || '') + '|tv|' + L.id) % 2) === 0;
          const f = 'f-serif';

          if (L.isCJK) {
            // True Japanese / Chinese vertical columns inside left or right scenic margin!
            const totalChars = words.reduce((s, w) => s + [...w].length, 0);
            const colCount = totalChars > 10 ? 2 : 1;
            const cols = [];
            if (colCount === 1) {
              cols.push(words.map((_, k) => k));
            } else {
              const halfC = Math.ceil(totalChars / 2);
              let acc = 0, splitK = Math.ceil(n / 2);
              for (let k = 0; k < n - 1; k++) {
                acc += [...words[k]].length;
                if (acc >= halfC) { splitK = k + 1; break; }
              }
              cols.push(words.slice(0, splitK).map((_, j) => j));
              cols.push(words.slice(splitK).map((_, j) => splitK + j));
            }
            const maxColChars = Math.max(...cols.map(col => col.reduce((s, k) => s + [...words[k]].length, 0)), 1);
            const availH = picH * 0.74;
            const fs = Math.max(22, Math.min(FH * (isPortrait ? 0.028 : 0.040), availH / (maxColChars * 1.18 + 1.2)));
            const colGap = fs * 1.62;
            const marginX = FW * (isPortrait ? 0.10 : 0.085);
            const railOffset = fs * 0.92;
            const wordGapY = fs * 0.22;
            const hopPx = Math.min(14, fs * 0.34 * Math.max(0.6, mot.bounceAmp));

            // Traditional right-to-left reading order when placed on right margin; left-to-right on left margin
            const firstColX = onRight ? (FW - marginX) : marginX;
            const colStepX = onRight ? -colGap : colGap;

            let maxColH = 0;
            const colHeights = cols.map(col =>
              col.reduce((s, k) => s + [...words[k]].length * fs * 1.16, 0) + Math.max(0, col.length - 1) * wordGapY
            );
            maxColH = Math.max(...colHeights, fs * 3);
            const startY = picTop + (picH - maxColH) * 0.44;

            // Delicate vertical guide hairline & subtle film frame index above column
            const railX = onRight ? (firstColX + railOffset) : (firstColX - railOffset);
            const idxTxt = String((L.ctx.k || 0) + 1).padStart(2, '0');
            const idxFs = Math.max(12, Math.min(16, fs * 0.42));
            decos.push({ type: 'label', text: idxTxt, x: railX - idxFs * 0.65, y: startY - idxFs * 1.85, fs: idxFs, t: L.t - 0.10 });
            decos.push({
              type: 'line',
              x: railX, y: startY,
              w: 1.4, h: Math.min(picH * 0.76, maxColH + fs * 0.4),
              t: L.t - 0.12, dur: 0.55, axis: 'y', colorKind: 'soft'
            });

            cols.forEach((col, cIdx) => {
              const colX = firstColX + cIdx * colStepX;
              let y = startY + cIdx * fs * 0.55;
              for (const k of col) {
                const isKey = k === keyIdx;
                const it = addItem([k], words[k], colX - (fs * 1.12) / 2, y, fs, f, {
                  isKey, verticalCJK: true, op: isKey ? 1.0 : 0.92, t: times[k],
                  kind: mot.kind, dir: onRight ? -1 : 1, dur: mot.dur, lead: mot.lead,
                  punch: isKey && !mot.isStill,
                  lbActiveHop: mot.activeHop, lbHopPx: hopPx, lbKaraokeDim: mot.karaokeDim, lbStill: mot.isStill
                });
                y += it.h + wordGapY;
              }
            });
          } else {
            // Clean Editorial Side-Stack for English / Latin travel films (crisp stacked phrases along left/right negative space!)
            const sideW = FW * (isPortrait ? 0.56 : 0.28);
            const fsCap = Math.max(20, Math.min(FH * 0.036, FW * 0.024));
            const fit = lbFit(words, f, { x: 0, y: 0, w: sideW, h: picH * 0.62 }, Math.min(5, Math.max(2, Math.ceil(n / 2))), fsCap, false);
            const totH = fit.rows.length * fit.lh * 1.14;
            const startY = picTop + (picH - totH) * 0.46;
            const anchorX = onRight ? (FW * 0.925) : (FW * 0.075);
            const txtXBase = onRight ? (anchorX - FW * 0.015) : (anchorX + FW * 0.015);
            const idxFs = Math.max(12, Math.min(15, Math.min(FW, FH) * 0.014));
            const idxTxt = `NOTE ${String((L.ctx.k || 0) + 1).padStart(2, '0')}`;
            const idxW = (measure(idxTxt, 'mg-mono').w * idxFs) / 100;
            decos.push({ type: 'label', text: idxTxt, x: onRight ? (txtXBase - idxW) : txtXBase, y: startY - idxFs * 1.9, fs: idxFs, t: L.t - 0.10 });
            decos.push({ type: 'line', x: anchorX, y: startY - idxFs * 0.3, w: 1.6, h: totH + idxFs * 0.6, t: L.t - 0.12, dur: 0.48, axis: 'y', colorKind: 'accent' });

            const hopPx = Math.min(15, fit.fs * 0.38 * Math.max(0.6, mot.bounceAmp));
            fit.rows.forEach((row, r) => {
              let x = onRight ? (txtXBase - fit.rowW[r]) : txtXBase;
              for (const k of row) {
                const isKey = k === keyIdx;
                addItem([k], words[k], x, startY + r * fit.lh * 1.14, fit.fs, f, {
                  isKey, op: isKey ? 1.0 : 0.90, t: times[k],
                  kind: mot.kind, dir: onRight ? -1 : 1, dur: mot.dur, lead: mot.lead,
                  lbActiveHop: mot.activeHop, lbHopPx: hopPx, lbKaraokeDim: mot.karaokeDim, lbStill: mot.isStill
                });
                x += fit.ww[k] + fit.sp;
              }
            });
          }
        } else if (mgType === 'lb_crossbar') {
          // 8. Travel-Film Cross-Border Title (标志性「半压正片、半入下黑边」跨界破框排版！)
          const mot = resolveLbMotion(L._effectiveSecType === 'chorus' ? 'mask' : 'track');
          const z = getCinemaLetterboxZone(FW, FH, cfg.safeVerticalUI);
          const borderY = z.clipY;
          const barH = z.barH;
          const fHero = 'f-cond';
          const fSub  = 'f-serif';

          // Split into bold Cross-Border Hero Phrase (straddling y = borderY) & Bottom-Bar Narrative Sub-line
          let heroIds = [];
          let subIds = [];
          if (n <= 3) {
            heroIds = words.map((_, k) => k);
          } else {
            // Prefer keeping the hero keyword + immediate neighbor (2-3 words) as the big cross-border title!
            let splitAt = -1;
            const lo = Math.max(1, Math.floor(n * 0.3));
            const hi = Math.min(n - 1, Math.ceil(n * 0.7));
            for (let k = lo; k <= hi; k++) {
              if (/[,，、;；—…?!？！.。]$/.test(words[k - 1] || '')) { splitAt = k; break; }
            }
            if (splitAt > 0) {
              const partA = words.slice(0, splitAt).map((_, j) => j);
              const partB = words.slice(splitAt).map((_, j) => splitAt + j);
              // Put the punchier/key-containing half astride the black-bar horizon!
              if (partB.includes(keyIdx)) { heroIds = partB; subIds = partA; }
              else { heroIds = partA; subIds = partB; }
            } else {
              const half = Math.max(1, Math.min(3, Math.ceil(n * 0.42)));
              heroIds = words.slice(0, half).map((_, j) => j);
              subIds = words.slice(half).map((_, j) => half + j);
            }
          }

          const heroWords = heroIds.map(k => words[k]);
          const heroCapFs = Math.max(30, Math.min(FH * (isPortrait ? 0.044 : 0.068), FW * 0.045));
          const hFit = lbFit(heroWords, fHero, { x: FW * 0.08, y: 0, w: FW * 0.84, h: heroCapFs * 1.35 }, 1, heroCapFs, true);
          const heroY = borderY - hFit.lh * 0.72; // 72% inside luminous film picture, 28% grounded into bottom black bar!
          const heroW = hFit.rowW[0];
          const heroX0 = (FW - heroW) / 2;

          // Horizon hairline flanking left & right of the cross-border hero title right along y = borderY!
          const sideGap = Math.max(18, hFit.fs * 0.42);
          const leftRuleW = Math.max(24, heroX0 - FW * 0.05 - sideGap);
          if (leftRuleW > 24) {
            decos.push({ type: 'line', x: FW * 0.05, y: borderY, w: leftRuleW, h: 1.5, t: L.t - 0.10, dur: 0.48, axis: 'x', origin: 1, colorKind: 'accent' });
            decos.push({ type: 'line', x: heroX0 + heroW + sideGap, y: borderY, w: leftRuleW, h: 1.5, t: L.t - 0.10, dur: 0.48, axis: 'x', colorKind: 'accent' });
          }

          const hopPx = Math.min(18, hFit.fs * 0.30 * Math.max(0.65, mot.bounceAmp));
          let hx = heroX0;
          heroIds.forEach((k, j) => {
            const isKey = k === keyIdx;
            addItem([k], words[k], hx, heroY, hFit.fs, fHero, {
              isKey, op: 1.0, t: times[k],
              kind: mot.kind, dir: 1, dur: mot.dur, lead: mot.lead,
              punch: isKey && !mot.isStill,
              lbActiveHop: mot.activeHop, lbHopPx: hopPx, lbKaraokeDim: mot.karaokeDim, lbStill: mot.isStill
            });
            hx += hFit.ww[j] + hFit.sp;
          });

          // Supporting phrase (or cinema chapter stamp when short) nestled cleanly inside the bottom black bar!
          const subAreaTop = borderY + hFit.lh * 0.34;
          const subAreaH = Math.max(26, (z.clipY + barH) - subAreaTop - Math.max(6, barH * 0.06));
          if (subIds.length) {
            const subWords = subIds.map(k => words[k]);
            const subCapFs = Math.max(18, Math.min(subAreaH * 0.72, FH * 0.028));
            const sFit = lbFit(subWords, fSub, { x: FW * 0.06, y: subAreaTop, w: FW * 0.88, h: subAreaH }, 1, subCapFs, true);
            const sy = subAreaTop + (subAreaH - sFit.lh) / 2;
            let sx0 = (FW - sFit.rowW[0]) / 2;
            subIds.forEach((k, j) => {
              addItem([k], words[k], sx0, sy, sFit.fs, fSub, {
                isKey: false, op: 0.86, t: times[k],
                kind: mot.isStill ? mot.kind : 'lb_glide', dir: 1, dur: mot.dur, lead: mot.lead,
                lbActiveHop: false, lbHopPx: 0, lbKaraokeDim: false, lbStill: mot.isStill
              });
              sx0 += sFit.ww[j] + sFit.sp;
            });
          } else {
            const tagFs = Math.max(12, Math.min(16, subAreaH * 0.45));
            const tagTxt = `CHAPTER ${String((L.ctx.k || 0) + 1).padStart(2, '0')}  ·  ${fmtTc(L.t)}`;
            const tagW = (measure(tagTxt, 'mg-mono').w * tagFs) / 100;
            decos.push({ type: 'label', text: tagTxt, x: (FW - tagW) / 2, y: subAreaTop + (subAreaH - tagFs) / 2, fs: tagFs, t: L.t - 0.06 });
          }
        } else if (mgType === 'lb_skyline') {
          // 9. Travel-Film Scenic Center Breath (画内航拍/天空大留白居中诗 + 下黑边精致胶片尾标呼应！)
          const mot = resolveLbMotion(L._effectiveSecType === 'chorus' ? 'wave' : 'track');
          const z = getCinemaLetterboxZone(FW, FH, cfg.safeVerticalUI);
          const hasTopBar = (FW / Math.max(1, FH) < 2.05) && !isPortrait;
          const picTop = hasTopBar ? z.barH : (isPortrait ? FH * 0.11 : 0);
          const picBot = z.clipY;
          const picH = Math.max(180, picBot - picTop);
          const f = 'f-serif';

          const skyBox = { x: FW * 0.09, y: picTop + picH * 0.24, w: FW * 0.82, h: picH * 0.44 };
          const skyCapFs = Math.max(26, Math.min(FH * (isPortrait ? 0.038 : 0.056), FW * 0.038));
          const fit = lbFit(words, f, skyBox, isPortrait ? 3 : 2, skyCapFs, true);
          const totH = fit.rows.length * fit.lh * 1.18;
          const y0 = picTop + picH * 0.44 - totH / 2;
          const maxRW = Math.max(...fit.rowW, 80);
          const hopPx = Math.min(18, fit.fs * 0.36 * Math.max(0.6, mot.bounceAmp));

          // Symmetrical delicate horizontal breath ticks flanking the centered scenic title
          const tickW = Math.min(54, Math.max(24, FW * 0.03));
          const tickGap = Math.max(22, fit.fs * 0.55);
          const midY = y0 + totH * 0.50;
          if ((FW - maxRW) / 2 > tickW + tickGap + 24) {
            decos.push({ type: 'line', x: (FW - maxRW) / 2 - tickGap - tickW, y: midY, w: tickW, h: 1.4, t: L.t - 0.08, dur: 0.48, axis: 'x', origin: 1, colorKind: 'soft' });
            decos.push({ type: 'line', x: (FW + maxRW) / 2 + tickGap, y: midY, w: tickW, h: 1.4, t: L.t - 0.08, dur: 0.48, axis: 'x', colorKind: 'soft' });
          }

          fit.rows.forEach((row, r) => {
            let x = (FW - fit.rowW[r]) / 2;
            for (const k of row) {
              const isKey = k === keyIdx;
              addItem([k], words[k], x, y0 + r * fit.lh * 1.18, fit.fs, f, {
                isKey, op: 1.0, t: times[k],
                kind: mot.kind, dir: 1, dur: mot.dur, lead: mot.lead,
                punch: isKey && !mot.isStill,
                ambient: mot.isStill ? 'breathe' : '',
                lbActiveHop: mot.activeHop, lbHopPx: hopPx, lbKaraokeDim: mot.karaokeDim, lbStill: mot.isStill
              });
              x += fit.ww[k] + fit.sp;
            }
          });

          // Quiet bottom-black-bar cinema anchor linking the scenic breath title to the letterbox frame!
          const footFs = Math.max(12, Math.min(16, z.barH * 0.13));
          const footTxt = `${secLabel || ('SCENE ' + String((L.ctx.k || 0) + 1).padStart(2, '0'))}  —  ${fmtTc(L.t)}`;
          const footW = (measure(footTxt, 'mg-mono').w * footFs) / 100;
          decos.push({ type: 'label', text: footTxt, x: (FW - footW) / 2, y: z.clipY + z.barH * 0.36, fs: footFs, t: L.t - 0.10 });
          const footLineW = Math.min(FW * 0.24, Math.max(110, footW * 1.35));
          decos.push({ type: 'line', x: (FW - footLineW) / 2, y: z.clipY + z.barH * 0.68, w: footLineW, h: 1.3, t: L.t, dur: Math.max(0.45, L.dur * 0.88), axis: 'x', colorKind: 'accent' });
        } else if (mgType === 'lb_dualbar') {
          // 10. Travel-Film Dual-Bar Counterpoint (上黑边起句 + 中间正片100%全空 + 下黑边落句呼应！)
          const mot = resolveLbMotion(L._effectiveSecType === 'chorus' ? 'whip' : 'glide');
          const z = getCinemaLetterboxZone(FW, FH, cfg.safeVerticalUI);
          const hasTopBar = (FW / Math.max(1, FH) < 2.05) && !isPortrait;
          const topZoneY = hasTopBar ? 0 : (isPortrait ? FH * 0.08 : FH * 0.02);
          const topZoneH = z.barH;
          const botZoneY = z.clipY;
          const botZoneH = z.barH;
          const barPadX = FW * 0.055;
          const barCapFs = Math.max(20, Math.min(botZoneH * 0.38, FW * 0.024));
          const fTop = 'f-serif';
          const fBot = 'f-cond';

          let splitAt = -1;
          if (n >= 2) {
            const lo = Math.max(1, Math.floor(n * 0.25));
            const hi = Math.min(n - 1, Math.ceil(n * 0.75));
            for (let k = lo; k <= hi; k++) {
              if (/[,，、;；—…?!？！.。]$/.test(words[k - 1] || '')) { splitAt = k; break; }
            }
            if (splitAt < 1) splitAt = Math.ceil(n / 2);
          }

          const metaFs = Math.max(12, Math.min(16, topZoneH * 0.135));
          const metaTxt = `REEL ${String((L.ctx.k || 0) + 1).padStart(2, '0')}  ·  ${fmtTc(L.t)}`;
          const metaW = (measure(metaTxt, 'mg-mono').w * metaFs) / 100;

          if (n <= 1) {
            // Single word -> top bar holds metadata + hairline, bottom bar holds centered hero word
            decos.push({ type: 'label', text: metaTxt, x: (FW - metaW) / 2, y: topZoneY + (topZoneH - metaFs) / 2, fs: metaFs, t: L.t - 0.10 });
            const fb = lbFit(words, fBot, { x: barPadX, y: botZoneY + botZoneH * 0.1, w: FW - barPadX * 2, h: botZoneH * 0.8 }, 1, barCapFs * 1.08, true);
            const bx = (FW - fb.rowW[0]) / 2;
            const by = botZoneY + (botZoneH - fb.lh) / 2;
            addItem([0], words[0], bx, by, fb.fs, fBot, {
              isKey: true, op: 1.0, t: times[0] ?? L.t, kind: mot.kind, dir: 1, dur: mot.dur, lead: mot.lead,
              lbActiveHop: mot.activeHop, lbHopPx: Math.min(18, botZoneH * 0.15 * mot.bounceAmp), lbStill: mot.isStill
            });
          } else {
            const A = words.slice(0, splitAt);
            const B = words.slice(splitAt);
            const topW = FW - barPadX * 2 - metaW - FW * 0.04;
            const botW = FW - barPadX * 2;
            const fa = lbFit(A, fTop, { x: barPadX, y: topZoneY + topZoneH * 0.10, w: Math.max(180, topW), h: topZoneH * 0.80 }, 2, barCapFs * 0.94, true);
            const fb = lbFit(B, fBot, { x: barPadX, y: botZoneY + botZoneH * 0.10, w: botW, h: botZoneH * 0.80 }, 2, barCapFs * 1.04, true);
            const topTotH = fa.rows.length * fa.lh;
            const botTotH = fb.rows.length * fb.lh;
            const topY0 = topZoneY + (topZoneH - topTotH) / 2;
            const botY0 = botZoneY + (botZoneH - botTotH) / 2;
            const hopPxTop = Math.min(14, (topZoneH - topTotH) * 0.35 * Math.max(0.6, mot.bounceAmp));
            const hopPxBot = Math.min(18, (botZoneH - botTotH) * 0.38 * Math.max(0.7, mot.bounceAmp));

            // Top bar: left-aligned setup phrase + right-aligned film reel metadata
            decos.push({ type: 'label', text: metaTxt, x: FW - barPadX - metaW, y: topZoneY + (topZoneH - metaFs) / 2, fs: metaFs, t: L.t - 0.10 });
            fa.rows.forEach((row, r) => {
              let x = barPadX;
              for (const k of row) {
                addItem([k], A[k], x, topY0 + r * fa.lh, fa.fs, fTop, {
                  isKey: k === keyIdx, op: 0.88, t: times[k],
                  kind: mot.kind, dir: 1, dur: mot.dur, lead: mot.lead,
                  lbActiveHop: mot.activeHop, lbHopPx: hopPxTop, lbKaraokeDim: mot.karaokeDim, lbStill: mot.isStill
                });
                x += fa.ww[k] + fa.sp;
              }
            });

            // Bottom bar: right-aligned payoff phrase + left-to-right progress hairline on bottom rim
            fb.rows.forEach((row, r) => {
              let x = FW - barPadX - fb.rowW[r];
              for (const k of row) {
                const gk = splitAt + k;
                const isKey = gk === keyIdx;
                addItem([gk], B[k], x, botY0 + r * fb.lh, fb.fs, fBot, {
                  isKey, op: 1.0, t: times[gk],
                  kind: mot.kind, dir: -1, dur: mot.dur, lead: mot.lead,
                  punch: isKey && !mot.isStill,
                  lbActiveHop: mot.activeHop, lbHopPx: hopPxBot, lbKaraokeDim: mot.karaokeDim, lbStill: mot.isStill
                });
                x += fb.ww[k] + fb.sp;
              }
            });
            const botRuleW = Math.min(botW, Math.max(...fb.rowW, FW * 0.24));
            decos.push({
              type: 'line',
              x: FW - barPadX - botRuleW, y: botZoneY + botZoneH - Math.max(4, botZoneH * 0.05),
              w: botRuleW, h: 1.5, t: times[splitAt] ?? L.t, dur: Math.max(0.35, L.end - (times[splitAt] ?? L.t)),
              axis: 'x', origin: 1, colorKind: 'accent'
            });
          }
        }
      } else { // rapid
        const f = 'mg-big';
        const fit = mgFit(words, f, box, n > 14 ? 4 : 3, H * 0.18 * capScale);
        const y0 = box.y + (box.h - fit.rows.length * fit.lh) / 2;
        fit.rows.forEach((row, r) => {
          let x = box.x + (box.w - fit.rowW[r]) / 2;
          for (const k of row) {
            addItem([k], words[k], x, y0 + r * fit.lh, fit.fs, f, { isKey: k === keyIdx, t: times[k], kind: 'cut', dur: 0.08, lead: 0.03 });
            x += fit.ww[k] + fit.sp;
          }
        });
      }

      return { units, decos };
    }

    // ---- Transition initial transform generator ----
    function computeEntryFrom(theme, u, idx) {
      const r0 = u.r || 0;
      switch (theme) {
        case 'slam':    return { x: u.x + (idx % 2 ? 1 : -1) * W * 0.65, y: u.y, r: r0, s: 1, sx: 1, sy: 1, alpha: 0 };
        case 'drop':    return { x: u.x, y: -H * 0.35, r: r0 + rnd(-8, 8), s: 1, sx: 1, sy: 1, alpha: 0 };
        case 'zoom':    return { x: u.x, y: u.y, r: r0, s: 2.6, sx: 2.6, sy: 2.6, alpha: 0 };
        case 'spin':    return { x: u.x, y: u.y, r: r0 + pick([-1, 1]) * 140, s: 0.18, sx: 0.18, sy: 0.18, alpha: 0 };
        case 'fade':    return { x: u.x, y: u.y + H * 0.035, r: r0, s: 1.04, sx: 1.04, sy: 1.04, alpha: 0 };
        case 'wipe':    return { x: u.x, y: u.y, r: r0, s: 1, sx: 1, sy: 1, alpha: 1, clip: 'wipe' };
        case 'rise':    return { x: u.x, y: u.y + H * 0.06, r: r0, s: 1, sx: 1, sy: 1, alpha: 1, clip: 'rise' };
        case 'pop':     return { x: u.x, y: u.y, r: r0, s: 0.28, sx: 0.28, sy: 0.28, alpha: 0 };
        case 'collide': return { x: u.x + (idx % 2 ? 1 : -1) * W * 0.5, y: u.y, r: r0, s: 1, sx: 1, sy: 1, alpha: 0, collide: true };
        case 'gravity': return { x: u.x + rnd(-W * 0.03, W * 0.03), y: -H * 0.4 - idx * H * 0.06, r: r0 + rnd(-14, 14), s: 1, sx: 1, sy: 1, alpha: 0 };
        case 'flip':    return { x: u.x, y: u.y, r: r0, s: 1, sx: 1, sy: 0.05, alpha: 0, rot3d: 'x' };
        case 'swing':   return { x: u.x, y: u.y, r: r0, s: 1, sx: 0.05, sy: 1, alpha: 0, rot3d: 'y' };
        case 'stretch': return { x: u.x + (idx % 2 ? 1 : -1) * W * 0.25, y: u.y, r: r0, s: 1, sx: 2.6, sy: 0.4, alpha: 0 };
        case 'squash':  return { x: u.x, y: u.y, r: r0, s: 1, sx: 1.35, sy: 0.05, alpha: 0 };
        case 'rubber':  return { x: u.x, y: u.y, r: r0, s: 1, sx: 0.25, sy: 1.75, alpha: 0 };
        case 'skew':    return { x: u.x, y: u.y + H * 0.22, r: r0, s: 1, sx: 1, sy: 1, skewX: -0.5, alpha: 0 };
        case 'fly': {
          const a = RR() * Math.PI * 2, d = Math.max(W, H) * 0.72;
          return { x: u.x + Math.cos(a) * d, y: u.y + Math.sin(a) * d, r: r0 + rnd(-90, 90), s: 0.55, sx: 0.55, sy: 0.55, alpha: 0 };
        }
        case 'orbit': {
          const cx = W / 2, cy = H / 2, dx = u.x - cx, dy = u.y - cy, a = pick([-1, 1]) * 1.25;
          return { x: cx + dx * Math.cos(a) - dy * Math.sin(a), y: cy + dx * Math.sin(a) + dy * Math.cos(a), r: r0 + a * 55, s: 0.5, sx: 0.5, sy: 0.5, alpha: 0 };
        }
        case 'split':   return { x: u.x, y: u.y, r: r0, s: 1, sx: 1, sy: 1, alpha: 1, clip: 'split' };
        case 'iris':    return { x: u.x, y: u.y, r: r0, s: 1.08, sx: 1.08, sy: 1.08, alpha: 1, clip: 'iris' };
        case 'cascade': return { x: u.x, y: u.y - u.fs * 0.5, r: r0 - 10, s: 1, sx: 1, sy: 1, alpha: 0, letters: 'cascade' };
        case 'wave':    return { x: u.x, y: u.y + u.fs * 0.45, r: r0, s: 0.65, sx: 0.65, sy: 0.65, alpha: 0, letters: 'wave' };
        // 9 New Sport / Narrative / Calm signature transitions
        case 'stutter':   return { x: u.x + (idx % 2 ? 1 : -1) * W * 0.16, y: u.y, r: r0, s: 1.34, sx: 1.34, sy: 1.34, alpha: 0, stutter: true };
        case 'dash':      return { x: u.x - (idx % 2 ? -1 : 1) * W * 0.48, y: u.y, r: r0, s: 1, sx: 1.22, sy: 0.92, skewX: (idx % 2 ? 0.52 : -0.52), alpha: 0, dashTrail: true };
        case 'flashcut':  return { x: u.x, y: u.y, r: r0, s: 1.18, sx: 1.18, sy: 1.18, alpha: 0, flashCut: true };
        case 'inkreveal': return { x: u.x, y: u.y + H * 0.015, r: r0, s: 1, sx: 1, sy: 1, alpha: 1, clip: 'curtain', trackSettle: 0.07 };
        case 'focuspull': return { x: u.x, y: u.y, r: r0, s: 1.09, sx: 1.09, sy: 1.09, alpha: 0, blurFrom: 11 };
        case 'typefade':  return { x: u.x, y: u.y, r: r0, s: 1, sx: 1, sy: 1, alpha: 0, letters: 'typefade' };
        case 'blurfocus': return { x: u.x, y: u.y + H * 0.018, r: r0, s: 0.95, sx: 0.95, sy: 0.95, alpha: 0, blurFrom: 15 };
        case 'breeze':    return { x: u.x - W * 0.038, y: u.y + H * 0.022, r: r0, s: 0.98, sx: 0.98, sy: 0.98, alpha: 0, ambientFloat: true };
        case 'breathe':   return { x: u.x, y: u.y + H * 0.012, r: r0, s: 0.96, sx: 0.96, sy: 0.96, alpha: 0, softGlow: true, ambientBreathe: true };
        // Cinema Letterbox & Travel-Film narrative transitions (10 kinetic & still film motions)
        case 'lb_fade':         return { x: u.x, y: u.y, r: r0, s: 1, sx: 1, sy: 1, alpha: 0, trackSettle: 0.025 };
        case 'lb_track_expand': return { x: u.x, y: u.y, r: r0, s: 0.97, sx: 0.97, sy: 0.97, alpha: 0, blurFrom: 5, trackSettle: -0.07 };
        case 'lb_lens_bloom':   return { x: u.x, y: u.y + 4, r: r0, s: 1.04, sx: 1.04, sy: 1.04, alpha: 0, blurFrom: 13, softGlow: true, ambientBreathe: true };
        case 'lb_mask_rise':    return { x: u.x, y: u.y + Math.min(40, u.fs * 0.92), r: r0, s: 1, sx: 1, sy: 1, alpha: 1, clip: 'rise' };
        case 'lb_glide':        return { x: u.x - (idx % 2 ? -1 : 1) * Math.min(54, W * 0.045), y: u.y, r: r0, s: 1, sx: 1, sy: 1, alpha: 0 };
        case 'lb_pan_whip':     return { x: u.x - (idx % 2 ? -1 : 1) * Math.min(180, W * 0.14), y: u.y, r: r0, s: 1, sx: 1.08, sy: 0.96, skewX: (idx % 2 ? 0.24 : -0.24), alpha: 0, dashTrail: true };
        case 'lb_karaoke_wave': return { x: u.x, y: u.y + Math.min(12, u.fs * 0.25), r: r0, s: 0.98, sx: 0.98, sy: 0.98, alpha: 0, softGlow: true };
        case 'lb_hop':          return { x: u.x, y: u.y + Math.min(20, u.fs * 0.42), r: r0, s: 0.96, sx: 0.95, sy: 1.05, alpha: 0 };
        case 'lb_shutter':      return { x: u.x, y: u.y, r: r0, s: 1.05, sx: 1.05, sy: 1.05, alpha: 0, stutter: true };
        case 'lb_bounce':       return { x: u.x, y: u.y + Math.min(24, u.fs * 0.50), r: r0, s: 0.92, sx: 0.90, sy: 1.12, alpha: 0 };
        default:        return { x: u.x, y: u.y + H * 0.04, r: r0, s: 1, sx: 1, sy: 1, alpha: 0 };
      }
    }

    // ---- Auto Layout & Theme selection ----
    let prevLay = '', lastTheme = '';
    const kindAt = {};
    let mgDir = 1;
    let chorusN = 0, verseN = 0, inChorus = false, afterBreak = true;
    const seedNum = Math.max(0, Number(cfg.randomSeed) || 0);
    const seedSalt = seedNum ? ('|rs:' + seedNum) : '';

    function chooseLayout(L, forcedLayout) {
      const words = L.words;
      const n = words.length;
      const activeLayout = forcedLayout && forcedLayout !== 'auto' ? forcedLayout : cfg.layout;
      if (L.ctx.adlibOnly) return isLetterboxLayout(activeLayout) ? 'lb_still' : 'center';
      const rtl = L.isRTL, cjk = L.isCJK;
      const fitsAny = name => ({
        stair: n <= 7, column: n <= 7, grid: n <= 9, zigzag: n >= 2 && n <= 6, cross: n >= 3 && n <= 10,
        frame: n >= 4 && n <= 10, tower: n >= 3 && n <= 9, chaos: n >= 2 && n <= 9, arc: n >= 3 && n <= 8,
        pyramid: n >= 3 && n <= 10, caps: n >= 3 && n <= 7, climb: n >= 3 && n <= 7, wave: n >= 3 && n <= 7,
        sandwich: n >= 3 && n <= 12, billboard: n >= 2 && n <= 9, spiral: n >= 3 && n <= 5, corner: n >= 2 && n <= 10,
        echo: n >= 2 && n <= 7, mirror: n >= 2 && n <= 8, quote: n >= 3 && n <= 14, typewriter: n >= 2 && n <= 16,
        headline: n >= 2 && n <= 10, pillars: n >= 3 && n <= 10, banners: n >= 3 && n <= 7, fan: n >= 3 && n <= 5,
        ransom: n >= 3 && n <= 10, tilt: n >= 3 && n <= 10, bookends: n >= 3 && n <= 9, diamond: n >= 4 && n <= 12,
        ring: n >= 4 && n <= 7, initial: n >= 2 && n <= 12 && !rtl,
        barreveal: n >= 2 && n <= 12, slamin: n >= 2 && n <= 9, giant: n <= 2, boxed: n >= 2 && n <= 7 && !rtl,
        steps: n >= 3 && n <= 5 && !rtl, editorial: n >= 3 && n <= 9 && !rtl, splitscreen: n >= 3 && n <= 10 && !rtl,
        band: n >= 3 && n <= 9 && !rtl, typeon: n >= 2 && n <= 14 && !rtl, marquee: n >= 3 && n <= 9 && !rtl,
        crescendo: n >= 3 && n <= 6 && !rtl, sides: n >= 3 && n <= 6 && !rtl, highlighter: n >= 3 && n <= 12 && !rtl,
        chapter: n >= 3 && n <= 8 && !rtl, rapid: n >= 2, stamp: n >= 2 && n <= 9,
        // New Sport / Narrative / Calm layouts (flexible across word counts!)
        hud: n >= 1 && n <= 16 && !rtl, sprint: n >= 1 && n <= 14, ticker: n >= 1 && n <= 14 && !rtl,
        scoreboard: n >= 1 && n <= 12 && !rtl, momentum: n >= 2 && n <= 12,
        cinema_sub: n >= 1 && n <= 24, editorial_margin: n >= 1 && n <= 18 && !rtl,
        chapter_card: n >= 1 && n <= 18, diary: n >= 1 && n <= 20, storyboard: n >= 2 && n <= 18 && !rtl,
        horizon: n >= 1 && n <= 18, mist: n >= 1 && n <= 18, drift: n >= 1 && n <= 14,
        whisper: n >= 1 && n <= 18, ripple: n >= 1 && n <= 16,
        lb_still: n >= 1 && n <= 28, lb_hop: n >= 1 && n <= 24,
        lb_stage: n >= 1 && n <= 24 && !rtl, lb_strip: n >= 1 && n <= 24 && !rtl,
        lb_pulse: n >= 1 && n <= 24,
        lb_corner: n >= 1 && n <= 24 && !rtl, lb_vertical: n >= 1 && n <= 20 && !rtl,
        lb_crossbar: n >= 1 && n <= 22 && !rtl, lb_skyline: n >= 1 && n <= 22,
        lb_dualbar: n >= 1 && n <= 24 && !rtl
      }[name] ?? true);

      const styleMap = STYLE_SCENES[activeLayout] || null;
      if (!styleMap && activeLayout !== 'auto' && activeLayout !== 'classic' && (COMPS[activeLayout] || MGLAY[activeLayout])) {
        return fitsAny(activeLayout) ? activeLayout : (MGLAY[activeLayout] ? 'cinema_sub' : 'flow');
      }
      if (activeLayout === 'classic') {
        const opts = n <= 2 ? ['hero', 'diag'] : n <= 7 ? ['hero', 'scatter', 'stack', 'diag', 'flow'] : ['stack', 'flow'];
        const f = opts.filter(o => o !== prevLay);
        return (f.length ? f : opts)[hashStr(L.text + '|' + L.id + seedSalt) % (f.length ? f.length : opts.length)];
      }

      // Dedicated Style Auto Pool (auto_sport / auto_narrative / auto_calm) — stay strictly in style!
      if (styleMap) {
        const secKey = (L.sec && styleMap[L.sec.type]) ? L.sec.type : 'verse';
        const sScn = styleMap[secKey] || styleMap.verse;
        const pool = sScn.layouts.filter(fitsAny);
        const arr = pool.length ? pool : sScn.layouts;
        const h0 = hashStr((L.text || '').toLowerCase() + '|' + activeLayout + seedSalt);
        const j = seedNum
          ? (h0 + L.id * 7 + (L.rep || 0) * 3)
          : (L.chorus ? h0 + (L.rep || 0) * 3 : (L.ctx.k || 0) + (L.rep || 0));
        let pickL = arr[j % arr.length];
        if (pickL === prevLay && arr.length > 1) pickL = arr[(j + 1) % arr.length];
        return pickL;
      }

      // Auto weaving: avoid 2 MG in a row or 3 Kinetic in a row
      const a = kindAt[L.id - 1], b = kindAt[L.id - 2];
      const wantKind = a === 'm' ? 'k' : (a === 'k' && b === 'k' ? 'm' : null);
      const fits = name => fitsAny(name) && (!wantKind || (wantKind === 'm') === !!MGLAY[name]);
      const kf = arr => { const f = arr.filter(fits); return f.length ? f : arr.filter(fitsAny); };

      const scn = (cfg.choreo && L.sec) ? SCENES[L.sec.type] : null;
      if (scn && !(L.dur < 1.4) && n > 2) {
        const pool = kf(scn.layouts);
        if (pool.length) {
          const h0 = hashStr((L.text || '').toLowerCase() + seedSalt);
          const j = seedNum
            ? (h0 + L.id * 5 + (L.rep || 0) * 3)
            : (L.chorus ? h0 + (L.rep || 0) * 3 : (L.sec.i || 0) + (L.sec.num || 1) * 2 + (L.rep || 0));
          let pickL = pool[j % pool.length];
          if (pickL === prevLay && pool.length > 1) pickL = pool[(j + 1) % pool.length];
          return pickL;
        }
      }

      const h = hashStr(words.join(' ').toLowerCase() + seedSalt);
      const chaosEff = scn ? Math.min(1, cfg.chaos * scn.chaos) : cfg.chaos;
      if (chaosEff > 0 && n >= 3 && !(L.dur < 1.4) && (h % 100) < chaosEff * 100) {
        const pool = kf(['zigzag', 'cross', 'frame', 'tower', 'chaos', 'crescendo', 'sides']);
        if (pool.length) {
          let pickL = pool[((h >>> 8) + (L.rep || 0)) % pool.length];
          if (pickL === prevLay && pool.length > 1) pickL = pool[((h >>> 8) + (L.rep || 0) + 1) % pool.length];
          return pickL;
        }
      }

      if (n <= 2) return ((wantKind === 'm' || (h % 2 === 1)) && fits('giant')) ? 'giant' : 'hero';
      if (L.dur < 1.4) return (n >= 4 && fits('rapid')) ? 'rapid' : (n <= 6 ? 'center' : 'flow');
      if (L.ctx.first && !seedNum) return n <= 6 ? 'hero' : 'diag';
      if (L.ctx.last && !seedNum) return n <= 9 ? 'stack' : 'flow';

      const basePool = n <= 4
        ? ['stair', 'barreveal', 'hud', 'sprint', 'cinema_sub', 'horizon', 'ripple', 'column', 'grid', 'split', 'arc', 'boxed', 'initial', 'climb', 'steps', 'billboard', 'headline', 'crescendo', 'echo', 'mirror', 'sides', 'corner', 'pillars', 'slamin', 'banners', 'fan', 'chapter', 'ring', 'stamp']
        : n <= 7
          ? ['flow', 'barreveal', 'hud', 'sprint', 'ticker', 'scoreboard', 'cinema_sub', 'editorial_margin', 'chapter_card', 'diary', 'storyboard', 'horizon', 'mist', 'drift', 'whisper', 'ripple', 'stair', 'split', 'column', 'editorial', 'grid', 'arc', 'pyramid', 'caps', 'splitscreen', 'initial', 'climb', 'band', 'wave', 'sandwich', 'highlighter', 'billboard', 'spiral', 'marquee', 'corner', 'echo', 'slamin', 'mirror', 'quote', 'typeon', 'typewriter', 'headline', 'chapter', 'pillars', 'banners', 'fan', 'ransom', 'tilt', 'bookends', 'diamond', 'ring', 'stamp']
          : ['flow', 'cinema_sub', 'editorial_margin', 'diary', 'horizon', 'mist', 'whisper', 'barreveal', 'split', 'stack', 'highlighter', 'pyramid', 'initial', 'splitscreen', 'sandwich', 'quote', 'typewriter', 'ransom', 'tilt', 'diamond', 'corner', 'pillars'];

      const pool = kf(basePool);
      const baseIdx = seedNum ? (h + L.id * 5) : (L.ctx.k + (L.rep || 0));
      let pickL = pool[baseIdx % pool.length];
      if (pickL === prevLay && pool.length > 1) pickL = pool[(baseIdx + 1) % pool.length];
      return pickL;
    }

    function chooseTheme(L, forcedTheme, linePacing) {
      const th = forcedTheme && forcedTheme !== 'auto' ? forcedTheme : cfg.transition;
      if (SINGLE_THEMES.has(th)) return th;
      const activeStyle = STYLE_SCENES[cfg.layout];
      const scnMap = activeStyle || SCENES;
      const secKey = L._effectiveSecType || (L.sec ? L.sec.type : 'verse');
      const scn = (cfg.choreo && secKey) ? scnMap[secKey] : (activeStyle ? activeStyle.verse : null);
      let set = THEME_SETS[th] || THEME_SETS.mixed;
      if (th === 'letterbox_auto') {
        if (linePacing === 'float' || secKey === 'bridge') {
          set = ['lb_lens_bloom', 'lb_track_expand', 'lb_fade', 'lb_karaoke_wave'];
        } else if (linePacing === 'snap' || secKey === 'chorus') {
          set = ['lb_hop', 'lb_bounce', 'lb_shutter', 'lb_pan_whip', 'lb_karaoke_wave', 'lb_mask_rise'];
        } else if (linePacing === 'build' || secKey === 'pre') {
          set = ['lb_mask_rise', 'lb_pan_whip', 'lb_karaoke_wave', 'lb_hop'];
        } else {
          // Narrative travel verse: cinema stillness & editorial mask/track/wave breathing
          set = ['lb_track_expand', 'lb_mask_rise', 'lb_fade', 'lb_karaoke_wave', 'lb_lens_bloom', 'lb_glide'];
        }
      } else if (th === 'mixed' && scn) {
        set = scn.themes;
      }
      const h = hashStr((L.text || '').toLowerCase() + '|th|' + (L.rep || 0) + seedSalt);
      let pickT = set[h % set.length];
      if (pickT === lastTheme && set.length > 1) pickT = set[(h + 1) % set.length];
      lastTheme = pickT;
      return pickT;
    }

    const globalLbZone = getCinemaLetterboxZone(FW, FH, cfg.safeVerticalUI);
    const globalIsLetterbox = isLetterboxLayout(cfg.layout);

    // ---- Plan every line in order ----
    const plannedLines = [];
    let prevCarryPool = [];

    for (let i = 0; i < lines.length; i++) {
      const L = lines[i];
      const ov = (cfg.overrides && cfg.overrides[L.id]) || {};

      // Instrumental break (only show song-title card on real >= 3.0s mid-song interludes, NEVER on short end-markers or trailing silence after final lyric!)
      if (!L.text || L.inst) {
        inChorus = false;
        afterBreak = true;
        prevCarryPool = [];
        const hasMoreLyrics = lines.slice(i + 1).some(x => x && x.text && !x.inst);
        const showBreakCard = cfg.insertBreaks && L.dur >= 3.0 && hasMoreLyrics;
        const brBox = globalIsLetterbox ? globalLbZone : baseScene;
        const bUnits = [];
        if (showBreakCard) {
          const bTitle = cfg.title || '♪';
          const bSub = cfg.artist || '';
          const bm = measure(bTitle, 'f-serif');
          const bfs = globalIsLetterbox
            ? Math.min((100 * brBox.w * 0.45) / bm.w, brBox.h * 0.30, 34)
            : Math.min((100 * brBox.w * 0.55) / bm.w, brBox.h * 0.14);
          const bh = (bm.h * bfs) / 100;
          const bCenterY = globalIsLetterbox ? (brBox.y + brBox.h * (bSub ? 0.38 : 0.50)) : (brBox.y + brBox.h * 0.48);
          bUnits.push({
            ids: [], deco: true, text: bTitle, font: 'f-serif', fs: bfs,
            x: brBox.x + brBox.w / 2, y: bCenterY, r: 0,
            mods: 'ghost', op: globalIsLetterbox ? 0.52 : 0.65, t: L.t, endT: L.end, entryDur: 0.45,
            from: { x: brBox.x + brBox.w / 2, y: bCenterY + (globalIsLetterbox ? 0 : brBox.h * 0.04), r: 0, s: 1, sx: 1, sy: 1, alpha: 0 }
          });
          if (bSub) {
            const sf = globalIsLetterbox
              ? Math.min(brBox.h * 0.16, 16, (100 * brBox.w * 0.45) / measure(bSub, 'f-mono').w)
              : Math.min(brBox.h * 0.032, (100 * brBox.w * 0.45) / measure(bSub, 'f-mono').w);
            const subY = globalIsLetterbox ? (bCenterY + bh * 0.55 + sf * 0.85) : (bCenterY + bh / 2 + sf * 1.5);
            bUnits.push({
              ids: [], deco: true, text: bSub, font: 'f-mono', fs: sf,
              x: brBox.x + brBox.w / 2, y: subY, r: 0,
              mods: '', op: globalIsLetterbox ? 0.42 : 0.55, t: L.t + 0.2, endT: L.end, entryDur: 0.45,
              from: { x: brBox.x + brBox.w / 2, y: subY + (globalIsLetterbox ? 0 : brBox.h * 0.03), r: 0, s: 1, sx: 1, sy: 1, alpha: 0 }
            });
          }
        }
        plannedLines.push({
          id: L.id, _uid: L._uid || null, _breakKey: L._breakKey || null, _afterUid: L._afterUid || null,
          isBreak: true, text: '', words: [], t: L.t, end: L.end, dur: L.dur,
          exitDur: Math.min(0.24, Math.max(0.08, L.dur * 0.15)),
          vocalEnd: Math.max(L.t, L.end - 0.24),
          layout: 'break', engine: 'kinetic', theme: globalIsLetterbox ? 'lb_fade' : 'fade', secType: 'break', secLabel: 'INTERLUDE',
          panel: 'none', accentColor: cfg.accentColor, units: bUnits, decos: [], region: brBox,
          letterboxZone: globalIsLetterbox ? { ...globalLbZone, clipBottomBar: true, inFrameTravel: false } : null
        });
        continue;
      }

      // Section tracking (allow AI Director secType override!)
      const effectiveSecType = (ov.secType && ['verse', 'pre', 'chorus', 'bridge'].includes(ov.secType))
        ? ov.secType
        : (L.sec ? L.sec.type : 'verse');
      L._effectiveSecType = effectiveSecType;
      const isCh = effectiveSecType === 'chorus';
      const chorusStart = isCh && !inChorus;
      const chorusEnd = !isCh && inChorus;
      if (chorusStart) chorusN++;
      if (!isCh && (chorusEnd || afterBreak)) verseN++;
      const secChange = (chorusStart || chorusEnd || afterBreak) && i > 0;
      inChorus = isCh;
      afterBreak = false;
      const secLabel = chorusStart ? ('CHORUS ' + String(chorusN).padStart(2, '0')) : (secChange ? ('VERSE ' + String(verseN).padStart(2, '0')) : '');
      const panel = (cfg.choreo && cfg.chorusBg && isCh) ? (chorusN % 2 ? 'accent' : 'paper') : 'none';

      // Sub-region for choreography (respects style-specific region framing for auto_sport/auto_narrative/auto_calm)
      const activeStyleMap = STYLE_SCENES[cfg.layout] || null;
      const scn = activeStyleMap
        ? (activeStyleMap[effectiveSecType] || activeStyleMap.verse)
        : (cfg.choreo ? SCENES[effectiveSecType] : null);
      let region = baseScene;
      if (scn) {
        const rr = scn.region((L.sec && L.sec.num) || 1, isPortrait);
        region = {
          x: baseScene.x + baseScene.w * rr.x,
          y: baseScene.y + baseScene.h * rr.y,
          w: baseScene.w * rr.w,
          h: baseScene.h * rr.h
        };
      }

      const layName = chooseLayout(L, ov.layout);
      const isLineLetterbox = isLetterboxLayout(layName);
      const isLineBottomOnly = isBottomOnlyLetterboxLayout(layName);
      let lineLetterboxZone = isLineLetterbox
        ? { ...globalLbZone, clipBottomBar: isLineBottomOnly, inFrameTravel: !isLineBottomOnly }
        : null;
      if (isLineBottomOnly) {
        region = { x: globalLbZone.x, y: globalLbZone.y, w: globalLbZone.w, h: globalLbZone.h };
      } else if (isLineLetterbox) {
        // In-frame / cross-border / dual-bar travel-film layouts use full canvas coordinates
        region = { x: 0, y: 0, w: FW, h: FH };
      }
      const effectivePanel = isLineLetterbox ? 'none' : panel;
      const isMG = !!MGLAY[layName];
      kindAt[L.id] = isMG ? 'm' : 'k';
      prevLay = layName;
      const linePacing = ov.pacing || 'normal';
      const themeName = chooseTheme(L, ov.transition, linePacing);
      const lineAccent = ov.accent || cfg.accentColor;
      const lineScale = (ov.scale || 1.0) * (cfg.fontScale || 1.0);
      const lineXOffset = (ov.xOffset || 0) * FW;
      const lineYOffset = (ov.yOffset || 0) * FH;
      const lineLetterSpacing = Number.isFinite(Number(ov.letterSpacing)) ? Number(ov.letterSpacing) : 0;
      const lineSpacingMul = Number.isFinite(Number(ov.lineSpacing)) ? Math.max(0.55, Math.min(1.8, Number(ov.lineSpacing))) : 1.0;
      const lineWrapRows = Number.isFinite(Number(ov.wrapRows)) ? Math.max(0, Math.min(4, Math.round(Number(ov.wrapRows)))) : 0;
      const lineWrapAlign = ['left', 'center', 'right'].includes(ov.wrapAlign) ? ov.wrapAlign : 'auto';
      const lineRotateDeg = Number.isFinite(Number(ov.rotateDeg)) ? Number(ov.rotateDeg) : 0;
      const lineOpacity = Number.isFinite(Number(ov.opacity)) ? Math.max(0.15, Math.min(1.0, Number(ov.opacity))) : 1.0;
      const lineGlowStrength = ov.glowStrength != null ? Number(ov.glowStrength) : null;
      const lineStrokeWidth = ov.strokeWidth != null ? Number(ov.strokeWidth) : null;
      const lineShadowStrength = ov.shadowStrength != null ? Number(ov.shadowStrength) : null;
      const lineLayerRole = ov.layerRole || 'standard';
      const lineFontRole = ov.fontRole || 'auto';
      const lineFontFamily = String(ov.fontFamily || '').trim();
      const effectiveLineLsDelta = (cfg.letterSpacingDelta || 0) + lineLetterSpacing;
      activeLineFontOpts = {
        customFonts: cfg.customFonts || {},
        letterSpacingDelta: effectiveLineLsDelta,
        weightOverride: cfg.fontWeightOverride || 'auto',
        fontRole: lineFontRole,
        customFontFamily: lineFontFamily
      };
      const lineHeroWord = (ov.heroWord || '').trim().toLowerCase();
      const lineBeatSnap = (ov.beatSnap != null) ? !!ov.beatSnap : !!cfg.beatSnap;

      const effBpmForExit = (cfg.targetBpm && Number(cfg.targetBpm) > 0)
        ? Number(cfg.targetBpm)
        : ((cfg.audio && cfg.audio.bpm) ? Number(cfg.audio.bpm) : 100);
      const isCalmExit = ['lb_fade', 'lb_lens_bloom', 'lb_track_expand', 'blurfocus', 'breeze', 'breathe', 'fade', 'focuspull', 'inkreveal', 'typefade'].includes(themeName) || effBpmForExit <= 92;
      const isFastExit = ['stutter', 'flashcut', 'dash', 'lb_shutter'].includes(themeName) || effBpmForExit >= 132;
      const lineExitDur = isCalmExit
        ? Math.min(0.32, Math.max(0.10, L.dur * 0.20))
        : isFastExit
          ? Math.min(0.18, Math.max(0.08, L.dur * 0.14))
          : Math.min(0.26, Math.max(0.08, L.dur * 0.17));
      const safeExitStart = Math.max(L.t + 0.12, L.end - lineExitDur - 0.04);
      const maxWordStartT = Math.max(L.t, safeExitStart - Math.min(0.20, L.dur * 0.16));

      // Align word timestamps directly to the song's REAL vocal onsets & comma breath pauses!
      //  - Explicit word-timed lyrics (YRC / QRC / Enhanced <mm:ss.xx> / user Tap-Sync) are preserved 100% verbatim!
      //  - Standard line-level LRC + loaded real audio -> Center-Channel Vocal Isolation + Viterbi DP Forced Aligner!
      //  - Fallback (no audio / instrumental) -> Linguistic Syllable + Function-Word + Punctuation-Pause Prior
      //    (never lets bass-drum beatSnap pull word 0 away from L.t!).
      let snappedWordTimes;
      let acousticVocalEnd = null;
      let vocalAligned = false;
      const useVocalSync = cfg.vocalSync !== false;
      if (L.hasWordTimes) {
        snappedWordTimes = L.wordTimes.map(wt => Math.max(L.t, Math.min(maxWordStartT, wt)));
      } else if (useVocalSync && cfg.audio && !cfg.audio.synthetic && typeof cfg.audio.alignLineWords === 'function' && L.words && L.words.length > 0) {
        const va = cfg.audio.alignLineWords(L.words, L.t, L.end, { maxWordStartT, pacing: linePacing });
        if (va && Array.isArray(va.wordTimes) && va.wordTimes.length === L.words.length) {
          snappedWordTimes = va.wordTimes.map((wt, idx) =>
            idx === 0 ? Math.max(L.t, Math.min(maxWordStartT, wt)) : Math.max(L.t, Math.min(maxWordStartT, wt))
          );
          if (Number.isFinite(va.vocalEnd)) acousticVocalEnd = va.vocalEnd;
          vocalAligned = !!va.aligned;
        }
      }
      if (!snappedWordTimes) {
        snappedWordTimes = L.wordTimes.map((wt, idx) => {
          let tVal = wt;
          // Never pull word 0 away from L.t! For middle words, only subtle beat snap if no vocal alignment is available.
          if (idx > 0 && lineBeatSnap && !L.hasWordTimes && cfg.audio && !cfg.audio.synthetic && typeof cfg.audio.nearestBeat === 'function') {
            tVal = cfg.audio.nearestBeat(wt, linePacing === 'snap' ? 0.11 : 0.08);
          }
          return Math.max(L.t, Math.min(maxWordStartT, tVal));
        });
      }
      const lastWordT = snappedWordTimes.length ? snappedWordTimes[snappedWordTimes.length - 1] : L.t;
      const naturalVocalSpan = L.hasWordTimes
        ? Math.max(0.45, (lastWordT - L.t) + 0.45)
        : (acousticVocalEnd != null
            ? Math.max(0.40, acousticVocalEnd - L.t)
            : Math.min(L.dur, Math.max(0.90, L.words.length * 0.36 + 0.55)));
      const lineVocalEnd = Math.min(safeExitStart, L.t + naturalVocalSpan);
      const lineShowMeta = (ov.showMetaLabels === true || ov.showMetaLabels === false)
        ? ov.showMetaLabels
        : !!cfg.showMetaLabels;
      const LForBuild = { ...L, wordTimes: snappedWordTimes, _showMeta: lineShowMeta };

      // Seed deterministic RNG per line & publish active layout/manual line breaks for all layout builders
      RNG = seeded(hashStr(L.words.join(' ').toLowerCase() + '|' + layName + '|' + (L.rep || 0)));
      const hasManualBreaks = Array.isArray(L.manualGroups) && L.manualGroups.length >= 2;
      _activeForceSingleRow = !hasManualBreaks && lineWrapRows === 1;
      if (hasManualBreaks) {
        _activeManualGroups = L.manualGroups;
      } else if (lineWrapRows >= 2 && L.words && L.words.length >= 2) {
        _activeManualGroups = buildBalancedWordRows(L.words, lineWrapRows);
      } else {
        _activeManualGroups = null;
      }
      _activeManualWordCount = L.words ? L.words.length : 0;
      _activeBreakSet = _activeManualGroups ? new Set(_activeManualGroups.slice(1).map(g => g[0])) : null;
      W = region.w;
      H = region.h;

      let units = [];
      let decos = [];
      try {
        if (isMG) {
          mgDir = -mgDir;
          const mgBox = isLineBottomOnly
            ? { x: W * 0.015, y: H * 0.05, w: W * 0.97, h: H * 0.90 }
            : isLineLetterbox
              ? { x: 0, y: 0, w: W, h: H }
              : { x: W * 0.04, y: H * 0.06, w: W * 0.92, h: H * 0.88 };
          const built = buildMGShot(MGLAY[layName], LForBuild, mgBox, mgDir, secLabel, themeName, linePacing, lineBeatSnap, lineHeroWord);
          units = built.units;
          decos = built.decos;
        } else if (CUSTOM_LAYOUTS[layName] && typeof CUSTOM_LAYOUTS[layName].build === 'function') {
          const built = CUSTOM_LAYOUTS[layName].build({
            words: L.words, line: LForBuild, W, H, isPortrait, measure, pick, rnd,
            accentColor: lineAccent, textColor: cfg.textColor
          });
          if (Array.isArray(built)) units = built;
          else if (built) {
            units = built.units || [];
            decos = (built.decos || []).map(d => d.relLine ? { ...d, t: L.t + (d.t || 0) } : d);
          }
        } else {
          const fn = COMPS[layName] || COMPS.flow;
          const nativeWrapLayouts = new Set(['center', 'flow', 'stack', 'split', 'sandwich', 'editorial', 'quote', 'poster']);
          if (lineWrapRows >= 1 && !nativeWrapLayouts.has(layName) && L.words && L.words.length >= 1) {
            // Universal layout-wrap reflow for scatter/diagonal/stair/corner kinetic layouts while preserving their font & tilt flavor!
            const probe = fn(L.words);
            const probeUnits = (Array.isArray(probe) ? probe : (probe && probe.units) || []).filter(u => !u.deco);
            const sampleFont = (probeUnits[0] && probeUnits[0].font) || 'f-cond';
            const slantDeg = (layName === 'diag' || layName === 'tilt') ? -7 : 0;
            const sepW = L.isCJK ? '' : ' ';
            const rowsToPlace = lineWrapRows === 1
              ? [L.words.map((_, wi) => wi)]
              : (_activeManualGroups && _activeManualGroups.length >= 2 ? _activeManualGroups : buildBalancedWordRows(L.words, lineWrapRows));
            const rowItems = rowsToPlace.map(ids => {
              const txt = ids.map(wi => L.words[wi]).join(sepW);
              const m = measure(txt, sampleFont);
              const fs = Math.min((100 * W * 0.84) / Math.max(1, m.w), H * (isPortrait ? 0.14 : 0.24));
              return { ids, m, fs };
            });
            const commonFs = Math.min(...rowItems.map(it => it.fs));
            const sized = rowItems.map(it => ({ ids: it.ids, w: (it.m.w * commonFs) / 100, h: (it.m.h * commonFs) / 100 }));
            const lh = Math.max(...sized.map(r => r.h)) * 1.18;
            let totalH = sized.length * lh;
            const scaleK = Math.min(1, (H * 0.78) / Math.max(1, totalH));
            const finalFs = commonFs * scaleK;
            const finalLh = lh * scaleK;
            const y0 = (H - finalLh * sized.length) / 2 + finalLh / 2;
            const accRowIdx = sized.length > 1 ? (sized.length - 1) : 0;
            units = sized.map((r, ri) => {
              const rw = r.w * scaleK;
              let rx = W / 2;
              if (layName === 'stair' && lineWrapAlign === 'auto' && sized.length > 1) {
                const spanX = Math.max(0, W * 0.76 - rw);
                rx = W * 0.12 + (spanX * ri) / (sized.length - 1) + rw / 2;
              }
              const ry = y0 + ri * finalLh;
              return {
                ids: r.ids,
                font: sampleFont,
                fs: finalFs,
                x: rx,
                y: ry,
                r: slantDeg,
                mods: ri === accRowIdx && sized.length > 1 ? 'acc' : '',
                from: { x: rx, y: ry, r: slantDeg, s: 1 }
              };
            });
            if (!Array.isArray(probe) && probe && probe.decos) {
              decos = probe.decos.map(d => d.relLine ? { ...d, t: L.t + (d.t || 0) } : d);
            }
          } else {
            const built = fn(L.words);
            if (Array.isArray(built)) {
              units = declutter(built, L.words);
            } else {
              units = declutter(built.units || [], L.words);
              decos = (built.decos || []).map(d => d.relLine ? { ...d, t: L.t + (d.t || 0) } : d);
            }
          }
          if (isCh) {
            let big = null;
            for (const u of units) if (!u.deco && (!big || u.fs > big.fs)) big = u;
            if (big) big.mods = (big.mods || '').replace('outline', '').trim() + ' acc';
          }
          if (L.ctx.adlibOnly) {
            for (const u of units) { u.fs *= 0.65; u.mods = ''; u.font = 'f-serif'; }
          }
        }
        // Apply explicit horizontal row alignment override ('left' | 'center' | 'right') cleanly per visual row!
        if (lineWrapAlign !== 'auto') {
          const textUnits = units.filter(u => !u.deco);
          if (textUnits.length) {
            const sepA = L.isCJK ? '' : ' ';
            const avgFs = textUnits.reduce((s, u) => s + (u.fs || 48), 0) / textUnits.length;
            const tol = Math.max(18, avgFs * 0.48);
            const sortedByY = textUnits.slice().sort((a, b) => a.y - b.y || a.x - b.x);
            const vRows = [];
            for (const u of sortedByY) {
              const lastR = vRows[vRows.length - 1];
              if (!lastR || Math.abs(u.y - lastR.cy) > tol) {
                vRows.push({ cy: u.y, items: [u] });
              } else {
                lastR.items.push(u);
                lastR.cy = lastR.items.reduce((s, it) => s + it.y, 0) / lastR.items.length;
              }
            }
            for (const r of vRows) {
              let minX = Infinity, maxX = -Infinity;
              for (const u of r.items) {
                const txt = u.text || (u.ids ? u.ids.map(wi => L.words[wi]).join(sepA) : '');
                const uw = u.w || ((measure(txt, u.font).w * u.fs) / 100);
                if (u.x - uw / 2 < minX) minX = u.x - uw / 2;
                if (u.x + uw / 2 > maxX) maxX = u.x + uw / 2;
              }
              const rowW = Math.max(1, maxX - minX);
              const curCenter = (minX + maxX) / 2;
              const targetCenter = lineWrapAlign === 'left'
                ? (W * 0.08 + rowW / 2)
                : (lineWrapAlign === 'right' ? (W * 0.92 - rowW / 2) : (W / 2));
              const dx = targetCenter - curCenter;
              for (const u of r.items) {
                u.x += dx;
                if (u.from && Number.isFinite(u.from.x)) u.from.x += dx;
              }
            }
          }
        }
        // Apply AI Director fontRole override cleanly
        if (lineFontRole && lineFontRole !== 'auto') {
          const fMap = {
            bold_display: isMG ? 'mg-blk' : 'f-impact',
            editorial_serif: 'f-serif',
            clean_sans: isMG ? 'mg-big' : 'f-cond',
            mono_code: isMG ? 'mg-mono' : 'f-mono'
          };
          const targetFont = fMap[lineFontRole];
          if (targetFont) {
            for (const u of units) if (!u.deco) u.font = targetFont;
          }
        }
        // Apply AI Director heroWord emphasis override!
        if (lineHeroWord) {
          let matchedHero = false;
          for (const u of units) {
            if (u.deco) continue;
            const uTxt = u.ids.map(id => L.words[id]).join('').toLowerCase();
            if (uTxt.includes(lineHeroWord) || lineHeroWord.includes(uTxt)) {
              u.mods = ((u.mods || '').replace(/\boutline\b/g, '').trim() + ' acc').trim();
              u._aiHero = true;
              matchedHero = true;
            }
          }
          if (matchedHero) {
            for (const u of units) {
              if (!u.deco && !u._aiHero) u.mods = (u.mods || '').replace(/\bacc\b/g, '').trim();
            }
          }
        }
      } finally {
        RNG = null;
      }

      // Translate region-local coords -> full canvas pixel coords & enrich each unit
      const sep = L.isCJK ? '' : ' ';
      const nextCarryPool = [];
      const pacingMul = linePacing === 'snap' ? 0.56 : linePacing === 'float' ? 1.48 : linePacing === 'build' ? 0.88 : 1.0;
      const fast = (L.dur < 2.2 ? Math.max(0.32, L.dur / 2.2) : 1.0) * pacingMul;

      // Check shared-word carry eligibility
      const prevLine = lines[i - 1];
      let allowCarry = cfg.carry && !isMG && !isLineLetterbox && prevCarryPool.length > 0;
      if (allowCarry && prevLine && prevLine.text) {
        const norm = t => t.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean);
        const pa = norm(prevLine.text), pb = norm(L.text);
        const shared = pb.filter(w => pa.includes(w)).length;
        if (pb.length && shared / pb.length > 0.65) allowCarry = false;
      }

      // Keep word spacing & MG deco geometry proportional when global/per-line fontScale != 1.0
      // (prevents shrunk words from drifting apart into awkward gaps or oversized words from colliding!)
      if (Math.abs(lineScale - 1.0) > 0.005 && units.length > 0) {
        const nonDecoS = units.filter(u => !u.deco);
        const refS = nonDecoS.length ? nonDecoS : units;
        let sumX = 0, sumY = 0;
        for (const u of refS) { sumX += u.x; sumY += u.y; }
        const sMidX = sumX / refS.length;
        const sMidY = sumY / refS.length;
        const posScale = lineScale <= 1.0 ? Math.max(0.55, lineScale) : Math.min(1.22, lineScale);
        for (const u of units) {
          u.x = sMidX + (u.x - sMidX) * posScale;
          u.y = sMidY + (u.y - sMidY) * posScale;
          if (u.mg && u.from) {
            u.from.x = sMidX + (u.from.x - sMidX) * posScale;
            u.from.y = sMidY + (u.from.y - sMidY) * posScale;
          }
        }
        for (const d of decos) {
          d.x = sMidX + (d.x - sMidX) * posScale;
          d.y = sMidY + (d.y - sMidY) * posScale;
          if (d.type === 'line') {
            if (d.axis === 'y') d.h = Math.max(4, (d.h || 0) * posScale);
            else d.w = Math.max(8, (d.w || 0) * posScale);
          } else if (d.type === 'card' || d.type === 'brackets') {
            d.w = Math.max(12, (d.w || 0) * posScale);
            d.h = Math.max(12, (d.h || 0) * posScale);
          } else if (d.type === 'label' && d.fs) {
            d.fs = Math.max(11, d.fs * posScale);
          }
        }
      }

      // Apply per-line row/word spacing spread around the line's composition center
      if (Math.abs(lineSpacingMul - 1.0) > 0.005 && units.length > 1) {
        const nonDeco = units.filter(u => !u.deco);
        const ref = nonDeco.length ? nonDeco : units;
        let sumX = 0, sumY = 0;
        for (const u of ref) { sumX += u.x; sumY += u.y; }
        const midX = sumX / ref.length;
        const midY = sumY / ref.length;
        const xSpread = 1 + (lineSpacingMul - 1) * 0.45;
        for (const u of units) {
          if (u.deco) continue;
          u.y = midY + (u.y - midY) * lineSpacingMul;
          u.x = midX + (u.x - midX) * xSpread;
          if (u.mg && u.from) {
            u.from.y = midY + (u.from.y - midY) * lineSpacingMul;
            u.from.x = midX + (u.from.x - midX) * xSpread;
          }
        }
      }

      const finalUnits = units.map((u, uIdx) => {
        const text = u.deco ? u.text : u.ids.map(id => L.words[id]).join(sep);
        const fs = Math.max(14, u.fs * lineScale);
        const cx = region.x + u.x + lineXOffset;
        const cy = region.y + u.y + lineYOffset;
        const isVertCjk = !!u.verticalCJK;
        const m = measure(text, u.font);
        const w = isVertCjk ? (fs * 1.12) : ((m.w * fs) / 100);
        const h = isVertCjk ? Math.max(fs, [...String(text || '')].length * fs * 1.16) : ((m.h * fs) / 100);
        const tStart = u.t != null ? u.t : (u.deco ? L.t : Math.min(...u.ids.map(id => snappedWordTimes[id] ?? L.t)));
        const key = u.deco ? null : text.toLowerCase().replace(/[^\p{L}\p{N}' ]/gu, '').trim();

        let from = u.mg
          ? { x: region.x + u.from.x + lineXOffset, y: region.y + u.from.y + lineYOffset, r: u.from.r || 0, s: u.from.s || 1, sx: u.from.s || 1, sy: u.from.s || 1, alpha: 0 }
          : null;

        if (!from) {
          RNG = seeded(hashStr(text + '|' + uIdx + '|' + themeName));
          const ef = computeEntryFrom(themeName, { ...u, x: cx, y: cy, fs }, uIdx);
          RNG = null;
          from = ef;
        }

        let carried = false;
        if (allowCarry && key && !u.deco) {
          const match = prevCarryPool.find(o => o.key === key && !o.used);
          if (match) {
            match.used = true;
            carried = true;
            from = { x: match.x, y: match.y, r: match.r, s: match.fs / fs, sx: match.fs / fs, sy: match.fs / fs, alpha: 1 };
          }
        }

        const unitWords = u.deco ? [] : u.ids.map(id => ({
          id,
          word: L.words[id],
          t: snappedWordTimes[id] ?? L.t,
          nextT: snappedWordTimes[id + 1] ?? L.end,
          fx: detectWordFx(L.words[id])
        }));

        const isAccFlag = /\bacc\b/.test(u.mods || '') || !!u._aiHero;
        const isOutFlag = /\b(outline|ghost)\b/.test(u.mods || '');
        const isGhostFlag = /\bghost\b/.test(u.mods || '');
        const isMirrorFlag = /\bmirror\b/.test(u.mods || '');

        // Semantic Layer Group for Jianying 12.0.0 Layer Management!
        // 'bg' (背景大字/残影) | 'mid' (常规主词) | 'hero' (重点爆词) | 'accent_note' (角标/引号/和声)
        let layerGroup = 'mid';
        if (u.deco) {
          layerGroup = (u.text === '“' || u.text === '”' || u.text === '▌') ? 'accent_note' : 'bg';
        } else if (lineLayerRole === 'whisper_note' || L.ctx.adlibOnly) {
          layerGroup = 'accent_note';
        } else if (lineLayerRole === 'hero_solo' || isAccFlag) {
          layerGroup = 'hero';
        } else if (lineLayerRole === 'bg_emphasis' && (isGhostFlag || isOutFlag)) {
          layerGroup = 'bg';
        }

        // Semantic Font Role tag for Jianying batch font-swapping!
        const inferredFontRole = (lineFontRole && lineFontRole !== 'auto')
          ? lineFontRole
          : fontKeyToRole(u.font);
        const unitFontOpts = {
          customFonts: cfg.customFonts || {},
          letterSpacingDelta: effectiveLineLsDelta,
          weightOverride: cfg.fontWeightOverride || 'auto',
          fontRole: inferredFontRole,
          customFontFamily: lineFontFamily
        };
        const resolvedSpec = getFontSpec(u.font, cfg.fontPack, unitFontOpts);

        const buildScale = (linePacing === 'build' && units.length > 1) ? (1.15 - 0.5 * (uIdx / (units.length - 1))) : 1.0;
        const themeDurMul = ['stutter', 'flashcut', 'dash', 'lb_shutter'].includes(themeName)
          ? 0.68
          : ['blurfocus', 'breeze', 'breathe', 'lb_lens_bloom', 'lb_track_expand'].includes(themeName)
            ? 1.32
            : ['inkreveal', 'focuspull', 'typefade', 'lb_fade'].includes(themeName)
              ? 1.15
              : ['lb_hop', 'lb_bounce', 'lb_pan_whip'].includes(themeName)
                ? 0.85
                : 1.0;

        const effBpmForEntry = (cfg.targetBpm && Number(cfg.targetBpm) > 0)
          ? Number(cfg.targetBpm)
          : ((cfg.audio && cfg.audio.bpm) ? Number(cfg.audio.bpm) : 100);
        const bpmPaceMul = Math.max(0.60, Math.min(1.38, 105 / Math.max(60, effBpmForEntry)));

        const rawEntryDur = Math.max(0.10, (u.mg ? u.mg.dur : (0.60 * themeDurMul)) * fast * buildScale * bpmPaceMul);
        const unitT = carried ? L.t : tStart;
        // Strict zero-overhang deadline: EVERY word entrance MUST finish BEFORE its vocal slot ends AND before line exit starts!
        const lastUnitWordNextT = unitWords.length ? (unitWords[unitWords.length - 1].nextT || safeExitStart) : safeExitStart;
        const slotEndT = Math.min(lastUnitWordNextT, safeExitStart);
        const finishDeadline = unitWords.length
          ? Math.min(safeExitStart, unitT + Math.max(0.06, (slotEndT - unitT) * 0.90))
          : safeExitStart;
        const afterT = Math.max(0.04, finishDeadline - unitT);
        // Exact inverse of canvas-renderer's lead formula so (tStart + clampedEntryDur) <= finishDeadline to 0ms!
        // Word 0 starts strictly at L.t (lead = 0); subsequent words use a tight micro-lead <= 0.05s.
        const isFirstWord = (!u.deco && u.ids && u.ids.includes(0));
        const unitEffLead = isFirstWord ? 0 : Math.min(0.05, Math.max(0, unitT - L.t));
        const maxDurByDeadline = Math.max(0.06, afterT + unitEffLead);
        const clampedEntryDur = Math.max(0.06, Math.min(rawEntryDur, maxDurByDeadline));

        const rec = {
          uid: `${L.id}_${uIdx}`,
          ids: u.ids || [],
          wordIdx: (!u.deco && u.ids && u.ids.length === 1) ? u.ids[0] : -1,
          deco: !!u.deco,
          text,
          displayText: formatDisplayText(text, u.font, cfg.fontPack, unitFontOpts),
          font: u.font,
          fontRole: inferredFontRole,
          customFontFamily: lineFontFamily,
          resolvedFontName: resolvedSpec.resolvedFamilyName || '',
          layerGroup,
          fs,
          x: cx,
          y: cy,
          w,
          h,
          r: u.r || 0,
          verticalCJK: isVertCjk,
          baseSkewX: u.baseSkewX || 0,
          ambient: u.ambient || '',
          softBlur: !!u.softBlur,
          mods: (u.mods || '').trim(),
          isAccent: isAccFlag,
          isOutline: isOutFlag,
          isGhost: isGhostFlag,
          isMirror: isMirrorFlag,
          op: u.op ?? 1,
          t: unitT,
          lineT: L.t,
          endT: L.end,
          entryDur: clampedEntryDur,
          pacing: linePacing,
          from,
          carried,
          mg: u.mg || null,
          unitWords,
          fx: (!u.deco && u.ids.length === 1) ? detectWordFx(L.words[u.ids[0]]) : null
        };

        if (!u.deco && key) {
          nextCarryPool.push({ key, x: cx, y: cy, r: u.r || 0, fs, used: false });
        }
        return rec;
      });

      // ---- Explode multi-word phrase units into exact per-word units (pixel-identical baseline, 0ms timeline drift!) ----
      // Ensures EVERY single word in ALL 74 layouts can be clicked, dragged, styled & templated directly on the canvas!
      const explodedUnits = [];
      for (const rec of finalUnits) {
        if (rec.deco || !rec.ids || rec.ids.length <= 1) {
          explodedUnits.push(rec);
          continue;
        }
        const uFontOpts = {
          customFonts: cfg.customFonts || {},
          letterSpacingDelta: effectiveLineLsDelta,
          weightOverride: cfg.fontWeightOverride || 'auto',
          fontRole: rec.fontRole,
          customFontFamily: rec.customFontFamily || ''
        };
        const spec = getFontSpec(rec.font, cfg.fontPack, uFontOpts);
        const mCtx = getMeasCtx();
        mCtx.font = buildCanvasFont(rec.font, rec.fs, cfg.fontPack, uFontOpts);
        const dispFull = rec.displayText || formatDisplayText(rec.text, rec.font, cfg.fontPack, uFontOpts);
        const isCJKPhrase = CJK_RE.test(dispFull);
        const stretch = isCJKPhrase ? Math.max(0.94, spec.stretch) : spec.stretch;
        const lsPx = Math.abs(spec.ls || 0) >= 0.004 ? spec.ls * rec.fs : 0;
        const measSpan = str => {
          const d = formatDisplayText(str, rec.font, cfg.fontPack, uFontOpts);
          const chars = [...d];
          const rawW = mCtx.measureText(d).width + Math.max(0, chars.length - 1) * lsPx;
          return rawW * stretch;
        };
        const sepW = sep ? ((mCtx.measureText(sep).width + lsPx) * stretch) : lsPx;
        const wordWidths = rec.ids.map(wid => Math.max(6, measSpan(L.words[wid] || '')));
        const totalPhraseW = wordWidths.reduce((a, b) => a + b, 0) + Math.max(0, rec.ids.length - 1) * sepW;
        const rad = ((rec.r || 0) * Math.PI) / 180;
        const cosR = Math.cos(rad), sinR = Math.sin(rad);
        const frRad = (((rec.from && rec.from.r) ?? rec.r ?? 0) * Math.PI) / 180;
        const frCos = Math.cos(frRad), frSin = Math.sin(frRad);
        const frSx = (rec.from && (rec.from.sx ?? rec.from.s)) || 1;
        let curX = -totalPhraseW / 2;

        for (let k = 0; k < rec.ids.length; k++) {
          const wid = rec.ids[k];
          const wText = L.words[wid] || '';
          const ww = wordWidths[k];
          const localDx = curX + ww / 2;
          curX += ww + sepW;
          const wx = rec.x + localDx * cosR;
          const wy = rec.y + localDx * sinR;
          const childFrom = rec.from ? {
            ...rec.from,
            x: rec.from.x + localDx * frSx * frCos,
            y: rec.from.y + localDx * frSx * frSin
          } : null;
          const uwMatch = (rec.unitWords || []).find(uw => uw.id === wid) || {
            id: wid,
            word: wText,
            t: snappedWordTimes[wid] ?? L.t,
            nextT: snappedWordTimes[wid + 1] ?? L.end,
            fx: detectWordFx(wText)
          };
          explodedUnits.push({
            ...rec,
            uid: `${rec.uid}_w${wid}`,
            ids: [wid],
            wordIdx: wid,
            text: wText,
            displayText: formatDisplayText(wText, rec.font, cfg.fontPack, uFontOpts),
            x: wx,
            y: wy,
            w: ww,
            h: rec.h,
            from: childFrom,
            unitWords: [uwMatch],
            fx: detectWordFx(wText)
          });
        }
      }

      // Add ad-lib side note BEFORE assigning deco indices & applying per-word overrides so ad-lib is editable on canvas too!
      if (L.adlib) {
        const afs = isLineLetterbox
          ? Math.max(12, Math.min(18, globalLbZone.h * 0.14))
          : Math.max(18, Math.min(FH * 0.028, FW * 0.04));
        const adText = `(${L.adlib})`;
        const am = measure(adText, 'f-mono');
        const aw = (am.w * afs) / 100;
        const ax = isLineLetterbox
          ? (globalLbZone.x + globalLbZone.w - aw / 2 - FW * 0.01)
          : (baseScene.x + baseScene.w - aw / 2 - FW * 0.02);
        const ay = isLineLetterbox
          ? (globalLbZone.y + globalLbZone.h * 0.24)
          : (baseScene.y + FH * 0.05);
        const adT = Math.min(L.t + 0.25, maxWordStartT);
        const adAfter = Math.max(0.04, safeExitStart - adT);
        const adEntryDur = Math.max(0.06, Math.min(0.45, adAfter + 0.04));
        explodedUnits.push({
          uid: `${L.id}_adlib`,
          ids: [], deco: true, text: adText, displayText: adText.toLowerCase(),
          font: 'f-mono', fontRole: 'mono_code', layerGroup: 'accent_note',
          fs: afs, x: ax, y: ay, w: aw, h: (am.h * afs) / 100, r: 0,
          mods: 'adlib', isAccent: false, isOutline: false, isGhost: false, isMirror: false,
          op: 0.54, t: adT, lineT: L.t, endT: L.end, entryDur: adEntryDur,
          pacing: 'float',
          from: { x: ax + (isLineLetterbox ? 18 : 40), y: ay, r: 0, s: 1, sx: 1, sy: 1, alpha: 0 },
          carried: false, mg: null, unitWords: [], fx: null
        });
      }

      // Assign stable negative wordIdx (-1, -2, ...) to all decorative text units (quotes, ghosts, mirror, drop-cap, ad-lib)
      // so EVERY visible text element in any layout can be freely clicked, moved, scaled, rotated, recolored, 3D-warped or hidden!
      let decoUnitSeq = 0;
      for (const u of explodedUnits) {
        if (u.deco && u.wordIdx == null) {
          decoUnitSeq++;
          u.wordIdx = -decoUnitSeq;
        }
      }

      // ---- Apply Per-Word Canvas Direct Overrides (strictly visual/layout; NEVER alters LRC timeline unless unlocked!) ----
      const wordOvMap = (ov.words && typeof ov.words === 'object') ? ov.words : null;
      if (wordOvMap) {
        for (const u of explodedUnits) {
          if (u.wordIdx == null) continue;
          const wOv = wordOvMap[u.wordIdx] || wordOvMap[String(u.wordIdx)];
          if (!wOv || typeof wOv !== 'object') continue;
          u.hasWordEdit = true;
          if (wOv.hidden) u.hidden = true;
          if (u.deco && typeof wOv.customText === 'string') {
            u.text = wOv.customText;
          }
          const dxPx = (Number(wOv.dx) || 0) * FW;
          const dyPx = (Number(wOv.dy) || 0) * FH;
          if (dxPx || dyPx) {
            u.x += dxPx;
            u.y += dyPx;
            if (u.from) {
              if (Number.isFinite(u.from.x)) u.from.x += dxPx;
              if (Number.isFinite(u.from.y)) u.from.y += dyPx;
            }
          }
          const wScale = Number(wOv.scale);
          if (Number.isFinite(wScale) && wScale > 0 && Math.abs(wScale - 1) > 0.002) {
            u.fs = Math.max(12, u.fs * Math.max(0.25, Math.min(3.5, wScale)));
          }
          const wRot = Number(wOv.rotateDeg);
          if (Number.isFinite(wRot) && Math.abs(wRot) > 0.01) {
            u.r = (u.r || 0) + wRot;
            if (u.from && Number.isFinite(u.from.r)) u.from.r += wRot;
          }
          const wSkew = Number(wOv.skewX);
          if (Number.isFinite(wSkew) && Math.abs(wSkew) > 0.01) {
            u.baseSkewX = (u.baseSkewX || 0) + Math.tan((Math.max(-40, Math.min(40, wSkew)) * Math.PI) / 180);
          }
          if (wOv.fontFamily != null && String(wOv.fontFamily).trim()) {
            u.customFontFamily = String(wOv.fontFamily).trim();
          }
          if (wOv.fontWeight && wOv.fontWeight !== 'auto') {
            u.wordWeight = String(wOv.fontWeight);
          }
          if (Number.isFinite(Number(wOv.letterSpacing)) && Math.abs(Number(wOv.letterSpacing)) > 0.001) {
            u.wordLetterSpacing = Number(wOv.letterSpacing);
          }
          // Re-measure box whenever size, font, weight, tracking, or custom deco text changed
          if ((u.deco && typeof wOv.customText === 'string') || (Number.isFinite(wScale) && Math.abs(wScale - 1) > 0.002) || wOv.fontFamily || u.wordWeight || u.wordLetterSpacing) {
            const wFontOpts = {
              customFonts: cfg.customFonts || {},
              letterSpacingDelta: effectiveLineLsDelta + (u.wordLetterSpacing || 0),
              weightOverride: u.wordWeight || cfg.fontWeightOverride || 'auto',
              fontRole: u.fontRole,
              customFontFamily: u.customFontFamily || ''
            };
            const wm = measureTextBox(u.text, u.font, cfg.fontPack, wFontOpts);
            if (u.verticalCJK) {
              u.w = u.fs * 1.12;
              u.h = Math.max(u.fs, [...String(u.text || '')].length * u.fs * 1.16);
            } else {
              u.w = (wm.w * u.fs) / 100;
              u.h = (wm.h * u.fs) / 100;
            }
            u.displayText = formatDisplayText(u.text, u.font, cfg.fontPack, wFontOpts);
            const wSpec = getFontSpec(u.font, cfg.fontPack, wFontOpts);
            u.resolvedFontName = wSpec.resolvedFamilyName || u.resolvedFontName;
          }
          if (typeof wOv.color === 'string' && /^#[0-9a-f]{6}$/i.test(wOv.color.trim())) {
            u.wordColor = wOv.color.trim();
          }
          if (typeof wOv.isAccent === 'boolean') {
            u.isAccent = wOv.isAccent;
            if (wOv.isAccent) u.layerGroup = 'hero';
          }
          if (typeof wOv.isOutline === 'boolean') {
            u.isOutline = wOv.isOutline;
          }
          if (Number.isFinite(Number(wOv.opacity))) {
            u.op = Math.max(0.05, Math.min(1.0, (u.op ?? 1) * Number(wOv.opacity)));
          }
          if (Number.isFinite(Number(wOv.zOrder)) && Number(wOv.zOrder) !== 0) {
            u.wordZ = Number(wOv.zOrder);
            if (u.wordZ > 0) u.layerGroup = 'hero';
            else if (u.wordZ < 0) u.layerGroup = 'bg';
          }
          if (wOv.fx && wOv.fx !== 'auto') {
            u.fx = wOv.fx === 'none' ? null : String(wOv.fx);
            u.wordFxExplicit = true;
          }
          if (wOv.entryStyle && wOv.entryStyle !== 'inherit') {
            const customFrom = buildWordEntryFrom(wOv.entryStyle, u.x, u.y, u.fs, u.r || 0, FW, FH);
            if (customFrom) {
              u.mg = null; // Use clean kinetic entry trajectory while keeping u.t 100% locked!
              u.from = customFrom;
              u.wordEntryStyle = wOv.entryStyle;
            }
          }
          // Visual effects bag (glow, stroke, shadow, blur, bgPill)
          const ws = {};
          if (wOv.glowStrength != null && Number.isFinite(Number(wOv.glowStrength))) ws.glowStrength = Number(wOv.glowStrength);
          if (typeof wOv.glowColor === 'string' && /^#[0-9a-f]{6}$/i.test(wOv.glowColor.trim())) ws.glowColor = wOv.glowColor.trim();
          if (wOv.strokeWidth != null && Number.isFinite(Number(wOv.strokeWidth))) ws.strokeWidth = Number(wOv.strokeWidth);
          if (typeof wOv.strokeColor === 'string' && /^#[0-9a-f]{6}$/i.test(wOv.strokeColor.trim())) ws.strokeColor = wOv.strokeColor.trim();
          if (wOv.shadowStrength != null && Number.isFinite(Number(wOv.shadowStrength))) ws.shadowStrength = Number(wOv.shadowStrength);
          if (wOv.blurPx != null && Number.isFinite(Number(wOv.blurPx)) && Number(wOv.blurPx) > 0) ws.blurPx = Number(wOv.blurPx);
          if (wOv.bgPill && wOv.bgPill !== 'none') ws.bgPill = String(wOv.bgPill);
          if (typeof wOv.bgPillColor === 'string' && /^#[0-9a-f]{6}$/i.test(wOv.bgPillColor.trim())) ws.bgPillColor = wOv.bgPillColor.trim();
          if (Object.keys(ws).length) u.wordStyle = ws;

          // Per-word 3D perspective (yaw/pitch/depth or local-normalized 4-corner quad)
          if (wOv.perspective && typeof wOv.perspective === 'object') {
            const wp = wOv.perspective;
            const hasQ = Array.isArray(wp.quad) && wp.quad.length === 4;
            const wPitch = Number(wp.pitch) || 0;
            const wYaw = Number(wp.yaw) || 0;
            const wDepth = Number(wp.depth != null ? wp.depth : 58);
            if (hasQ || Math.abs(wPitch) >= 0.5 || Math.abs(wYaw) >= 0.5) {
              u.wordPerspective = {
                pitch: wPitch,
                yaw: wYaw,
                depth: wDepth,
                quad: hasQ ? wp.quad.map(pt => ({ x: Number(pt.x) || 0, y: Number(pt.y) || 0 })) : null
              };
            }
          }

          // Per-word timing overrides (strictly opt-in via unlock toggle; NEVER touched by drag/style edits!)
          u.origT = u.t;
          u.origEntryDur = u.entryDur;
          if (wOv.timeUnlocked) u.timeUnlocked = true;
          const tOff = Number(wOv.tOffset);
          if (Number.isFinite(tOff) && Math.abs(tOff) >= 0.004) {
            const minT = Math.max(0, L.t - 0.80);
            const maxT = Math.max(minT + 0.04, L.end - 0.06);
            u.t = Math.max(minT, Math.min(maxT, u.t + tOff));
            u.wordTimeEdited = true;
            if (u.unitWords && u.unitWords.length) {
              u.unitWords = u.unitWords.map(uw => ({
                ...uw,
                t: Math.max(minT, Math.min(maxT, uw.t + tOff))
              }));
            }
          }
          const durMul = Number(wOv.entryDurMul);
          if (Number.isFinite(durMul) && durMul > 0 && Math.abs(durMul - 1) >= 0.02) {
            u.entryDur = Math.max(0.06, Math.min(2.6, u.entryDur * Math.max(0.25, Math.min(3.0, durMul))));
            u.wordTimeEdited = true;
          }
        }
      }
      finalUnits.length = 0;
      for (const eu of explodedUnits) finalUnits.push(eu);

      // Build finalDecos with stable decoIdx, isMeta tagging, and optional user-added custom elements
      const decoLabelFor = d => {
        if (d.type === 'line') return d.axis === 'y' ? '竖线' : '横线';
        if (d.type === 'label') return d.isCustom ? '自定义角标' : '场景/时间码角标';
        if (d.type === 'brackets') return '四角取景框';
        if (d.type === 'card') return '装饰底框';
        if (d.type === 'ring') return '光晕波纹环';
        if (d.type === 'cursor') return '打字光标';
        if (d.type === 'ticker') return '滚动字幕条';
        if (d.type === 'dot') return '信号圆点';
        return '排版元素';
      };

      const decoAnimDeadline = Math.max(L.t + 0.14, Math.min(safeExitStart, lineVocalEnd + 0.20));
      const finalDecos = decos.map((d, idx) => {
        const rawDt0 = d.relLine ? (L.t + (Number(d.t) || 0)) : (d.t != null ? Number(d.t) : L.t);
        const dt0 = Math.min(rawDt0, Math.max(L.t - 0.12, decoAnimDeadline - 0.10));
        const rawDur = d.dur != null ? Number(d.dur) : 0.42;
        const maxDecoDur = Math.max(0.06, decoAnimDeadline - dt0);
        return {
          ...d,
          decoIdx: idx,
          isMeta: d.isMeta != null ? !!d.isMeta : (d.type === 'label' && !d.isCustom),
          decoLabel: decoLabelFor(d),
          t: dt0,
          dur: Math.min(rawDur, maxDecoDur),
          x: region.x + d.x + lineXOffset,
          y: region.y + d.y + lineYOffset
        };
      });

      if (Array.isArray(ov.extraDecos) && ov.extraDecos.length) {
        for (const cd of ov.extraDecos) {
          if (!cd || !cd.type) continue;
          const idx = finalDecos.length;
          const cDt0 = Math.min(cd.t != null ? Number(cd.t) : (L.t - 0.08), Math.max(L.t - 0.12, decoAnimDeadline - 0.10));
          const cRawDur = cd.dur != null ? Number(cd.dur) : 0.36;
          finalDecos.push({
            ...cd,
            decoIdx: idx,
            isCustom: true,
            isMeta: false,
            decoLabel: decoLabelFor({ ...cd, isCustom: true }),
            t: cDt0,
            dur: Math.min(cRawDur, Math.max(0.06, decoAnimDeadline - cDt0)),
            x: (Number(cd.xFrac) || 0.5) * FW,
            y: (Number(cd.yFrac) || 0.5) * FH,
            w: cd.w != null ? Number(cd.w) : (cd.wFrac != null ? Number(cd.wFrac) * FW : undefined),
            h: cd.h != null ? Number(cd.h) : (cd.hFrac != null ? Number(cd.hFrac) * FH : undefined)
          });
        }
      }

      const decoOvMap = (ov.decoOverrides && typeof ov.decoOverrides === 'object') ? ov.decoOverrides : {};

      // If user manually dragged a word or deco above the bottom black bar in WYSIWYG canvas editor, relax bottom-bar clip so their drag is never hidden!
      const hasDecoOutsideBar = lineLetterboxZone && lineLetterboxZone.clipBottomBar && Object.values(decoOvMap).some(dov => dov && Math.abs(Number(dov.dy) || 0) > 0.02);
      if (lineLetterboxZone && lineLetterboxZone.clipBottomBar && (hasDecoOutsideBar || finalUnits.some(u => u.hasWordEdit && (u.y - u.h * 0.5) < lineLetterboxZone.clipY - 4))) {
        lineLetterboxZone = { ...lineLetterboxZone, clipBottomBar: false };
      }

      prevCarryPool = nextCarryPool;

      plannedLines.push({
        id: L.id,
        _uid: L._uid || null,
        _hasEndHint: !!L._hasEndHint,
        isBreak: false,
        text: L.text,
        words: L.words,
        wordTimes: snappedWordTimes,
        t: L.t,
        end: L.end,
        dur: L.dur,
        exitDur: lineExitDur,
        vocalEnd: lineVocalEnd,
        vocalAligned,
        hasWordTimes: !!L.hasWordTimes,
        fast,
        layout: layName,
        engine: isMG ? 'mg' : 'kinetic',
        theme: themeName,
        secType: effectiveSecType,
        secLabel,
        chorus: isCh,
        panel: effectivePanel,
        secChange,
        letterboxZone: lineLetterboxZone,
        pacing: linePacing,
        layerRole: lineLayerRole,
        fontRole: lineFontRole,
        fontFamily: lineFontFamily,
        heroWord: lineHeroWord,
        directorNote: ov.directorNote || '',
        letterSpacing: lineLetterSpacing,
        xOffset: ov.xOffset || 0,
        yOffset: ov.yOffset || 0,
        lineSpacing: lineSpacingMul,
        wrapRows: lineWrapRows,
        wrapAlign: lineWrapAlign,
        rotateDeg: lineRotateDeg,
        opacity: lineOpacity,
        glowStrength: lineGlowStrength,
        strokeWidth: lineStrokeWidth,
        shadowStrength: lineShadowStrength,
        showMetaLabels: (ov.showMetaLabels === true || ov.showMetaLabels === false) ? ov.showMetaLabels : null,
        decoOverrides: decoOvMap,
        extraDecos: Array.isArray(ov.extraDecos) ? ov.extraDecos : [],
        perspective: ov.perspective ? {
          pitch: Number(ov.perspective.pitch) || 0,
          yaw: Number(ov.perspective.yaw) || 0,
          depth: Number(ov.perspective.depth) || 55,
          quad: Array.isArray(ov.perspective.quad) && ov.perspective.quad.length === 4
            ? ov.perspective.quad.map(p => ({ x: Number(p.x) || 0, y: Number(p.y) || 0 }))
            : null
        } : null,
        splitExport: (ov.splitExport === 'layers' || ov.splitExport === 'chunks') ? ov.splitExport : 'none',
        customVisual: ov.customVisual !== undefined ? ov.customVisual : (cfg.customVisual || null),
        accentColor: lineAccent,
        textColor: cfg.textColor,
        region,
        units: finalUnits,
        decos: finalDecos
      });
    }

    _activeManualGroups = null;
    _activeBreakSet = null;
    _activeManualWordCount = 0;
    _activeForceSingleRow = false;

    // ---- Choreographed Line-to-Line Seam Transition Pass ----
    // Unifies live preview, full video export, and Jianying per-line clip export:
    //  1) Same-zone / overlapping lines (e.g. letterbox bottom bar, centered blocks, panel takeovers) ->
    //     ZERO messy text collision (baton_clean) + matched flow direction + smooth 0->1 entrance!
    //  2) Spatially disjoint back-to-back kinetic lines (bounding boxes < 12% overlap) ->
    //     Silky brief spatial relay (~0.08-0.11s) where prev steps aside with soft optical defocus while
    //     cur glides cleanly into an unoccupied region (still 100% gone by prev.end -> ZERO overhang!).
    //  3) Genuine gaps (>= 0.22s) -> clean silent breath with comfortable pre-lead entrance.
    const computeLineBBox = ln => {
      if (!ln || !ln.units || !ln.units.length) return null;
      const real = ln.units.filter(u => !u.deco && !u.hidden);
      const list = real.length ? real : ln.units.filter(u => !u.hidden);
      if (!list.length) return null;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const u of list) {
        const hw = Math.max(12, (u.w || 40) * 0.5);
        const hh = Math.max(12, (u.h || 32) * 0.5);
        if (u.x - hw < minX) minX = u.x - hw;
        if (u.x + hw > maxX) maxX = u.x + hw;
        if (u.y - hh < minY) minY = u.y - hh;
        if (u.y + hh > maxY) maxY = u.y + hh;
      }
      if (!Number.isFinite(minX)) return null;
      const pad = Math.round(Math.min(FW, FH) * 0.018);
      minX -= pad; minY -= pad; maxX += pad; maxY += pad;
      const w = Math.max(1, maxX - minX);
      const h = Math.max(1, maxY - minY);
      return { minX, minY, maxX, maxY, cx: (minX + maxX) * 0.5, cy: (minY + maxY) * 0.5, w, h, area: w * h };
    };
    const bboxOverlapRatio = (a, b) => {
      if (!a || !b) return 1;
      const ix = Math.max(0, Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX));
      const iy = Math.max(0, Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY));
      if (ix <= 0 || iy <= 0) return 0;
      return (ix * iy) / Math.max(1, Math.min(a.area, b.area));
    };
    const inferLineFlowDir = ln => {
      if (!ln || !ln.units || !ln.units.length) return { dx: 0, dy: 0 };
      const u = ln.units.find(x => !x.deco && !x.hidden) || ln.units[0];
      if (!u) return { dx: 0, dy: 0 };
      if (u.mg) {
        const k = u.mg.kind;
        if (k === 'up' || k === 'fadeup' || k === 'curtain' || k === 'lb_mask_rise' || k === 'lb_hop' || k === 'lb_bounce' || k === 'lb_karaoke_wave' || k === 'lb_typefade') {
          return { dx: 0, dy: -1 };
        }
        if (k === 'side' || k === 'slam' || k === 'dash' || k === 'bar' || k === 'lb_pan_whip' || k === 'lb_glide') {
          return { dx: u.mg.dir || 1, dy: 0 };
        }
        return { dx: 0, dy: 0 };
      }
      if (u.from) {
        const vx = (u.x || 0) - (u.from.x ?? u.x ?? 0);
        const vy = (u.y || 0) - (u.from.y ?? u.y ?? 0);
        const mag = Math.hypot(vx, vy);
        if (mag > 8) return { dx: vx / mag, dy: vy / mag };
      }
      return { dx: 0, dy: 0 };
    };

    for (const ln of plannedLines) {
      // Strictly start every line AT its exact LRC timestamp ln.t (zero premature lead before LRC!)
      ln.enterStart = ln.t;
      ln.exitEnd = (!ln.units || !ln.units.length) ? ln.t : ln.end;
      ln.seamIn = { mode: 'lrc_exact', leadUsed: 0 };
      ln.seamOut = { mode: 'clean', flowDx: 0, flowDy: 0, awayDx: 0, awayDy: 0, softBlur: 0, recedeScale: 1 };
    }

    const visibleLines = plannedLines.filter(ln => (ln.units && ln.units.length > 0));
    const bboxCache = new Map();
    for (const ln of visibleLines) bboxCache.set(ln.id, computeLineBBox(ln));

    for (let vi = 1; vi < visibleLines.length; vi++) {
      const prev = visibleLines[vi - 1];
      const cur = visibleLines[vi];
      const gap = cur.t - prev.end;
      const curFlow = inferLineFlowDir(cur);

      // Every line starts strictly at cur.t per the LRC file; prev finishes cleanly BY prev.end!
      cur.enterStart = cur.t;

      if (gap >= 0.06) {
        cur.seamIn = { mode: 'clean', leadUsed: 0 };
        prev.exitEnd = prev.end;
        prev.seamOut = { mode: 'clean', flowDx: curFlow.dx * 0.45, flowDy: curFlow.dy * 0.45, awayDx: 0, awayDy: 0, softBlur: 0, recedeScale: 1 };
        continue;
      }

      const prevBox = bboxCache.get(prev.id);
      const curBox = bboxCache.get(cur.id);
      const overlap = bboxOverlapRatio(prevBox, curBox);
      const bothBottomBar = !!(
        prev.letterboxZone && prev.letterboxZone.clipBottomBar !== false &&
        cur.letterboxZone && cur.letterboxZone.clipBottomBar !== false
      );
      const hasPanelClash = (prev.panel && prev.panel !== 'none') || (cur.panel && cur.panel !== 'none');
      const mustSeparate = bothBottomBar || hasPanelClash || prev.isBreak || cur.isBreak || overlap >= 0.12;

      // Tiny 1-frame optical breath on tight same-zone seams; disjoint kinetic lines hand off smoothly at prev.end === cur.t
      const seamBreath = mustSeparate && gap < 0.025 ? Math.min(0.020, Math.max(0.012, (prev.dur || 1) * 0.015)) : 0;
      prev.exitEnd = Math.max(prev.t + 0.12, prev.end - seamBreath);
      cur.seamIn = { mode: mustSeparate ? 'baton_clean' : 'flow_handoff', leadUsed: 0 };

      let awayDx = 0, awayDy = 0;
      if (!mustSeparate && prevBox && curBox) {
        const rx = prevBox.cx - curBox.cx;
        const ry = prevBox.cy - curBox.cy;
        const mag = Math.hypot(rx, ry);
        if (mag > 12) { awayDx = rx / mag; awayDy = ry / mag; }
      }
      prev.seamOut = {
        mode: mustSeparate ? 'baton_clean' : 'flow_handoff',
        flowDx: curFlow.dx,
        flowDy: curFlow.dy,
        awayDx,
        awayDy,
        softBlur: 0,
        recedeScale: mustSeparate ? 0.992 : 0.975
      };
    }

    const totalDuration = plannedLines.length ? Math.max(...plannedLines.map(l => l.end)) + 0.6 : 10;

    return {
      width: FW,
      height: FH,
      isPortrait,
      isCinema,
      totalDuration,
      config: cfg,
      lines: plannedLines
    };
  }

  function getCompatibleLayoutsForLine(L, moodKey = 'pop_narrative') {
    const n = (L && L.words && L.words.length) ? L.words.length : 4;
    const moodPools = {
      calm: ['horizon', 'mist', 'drift', 'whisper', 'ripple', 'cinema_sub', 'diary', 'editorial_margin', 'flow', 'center', 'quote', 'arc', 'mirror', 'wave', 'typeon'],
      guofeng: ['horizon', 'mist', 'cinema_sub', 'editorial_margin', 'chapter_card', 'diary', 'quote', 'echo', 'mirror', 'pillars', 'banners', 'stair', 'flow', 'center'],
      pop_narrative: ['lb_still', 'lb_hop', 'lb_stage', 'lb_strip', 'lb_pulse', 'lb_corner', 'lb_vertical', 'lb_crossbar', 'lb_skyline', 'lb_dualbar', 'cinema_sub', 'editorial_margin', 'chapter_card', 'storyboard', 'diary', 'flow', 'stair', 'split', 'barreveal', 'editorial', 'highlighter', 'headline', 'billboard', 'sandwich', 'band', 'crescendo', 'boxed'],
      hype: ['hud', 'sprint', 'ticker', 'scoreboard', 'momentum', 'slamin', 'barreveal', 'giant', 'billboard', 'diag', 'stamp', 'rapid', 'steps', 'splitscreen', 'crescendo', 'zigzag', 'cross', 'hero']
    };
    const raw = moodPools[moodKey] || moodPools.pop_narrative;
    return raw.filter(name => {
      if (name === 'giant') return n <= 3;
      if (name === 'rapid') return n >= 2;
      if (['stair', 'column', 'caps', 'climb', 'wave', 'boxed', 'echo', 'banners'].includes(name)) return n <= 7;
      if (['steps', 'crescendo', 'sides', 'spiral', 'fan'].includes(name)) return n >= 2 && n <= 6;
      if (['zigzag', 'cross', 'grid', 'billboard', 'slamin', 'stamp'].includes(name)) return n >= 2 && n <= 9;
      return true;
    });
  }

  global.KLLayout = {
    FONT_PACKS,
    LAYOUT_OPTIONS,
    TRANSITION_OPTIONS,
    WORD_FX_OPTIONS,
    WORD_ENTRY_OPTIONS,
    MGLAY,
    registerLayout,
    isLetterboxLayout,
    isBottomOnlyLetterboxLayout,
    getCinemaLetterboxZone,
    getFontSpec,
    fontKeyToRole,
    formatDisplayText,
    buildCanvasFont,
    measureTextBox,
    getCompatibleLayoutsForLine,
    planTimeline
  };
})(window);
