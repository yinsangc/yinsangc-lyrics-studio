---
name: kinetic-lyrics-director
description: >-
  Use when the user wants kinetic lyrics typography, LRC lyric animation, audio beat/rhythm analysis,
  custom Windows font pairing, or floating companion co-editing alongside Jianying Pro (剪映专业版)
  and Jianying MCP (jianying-create). Combines the real-time kinetic-lyrics MCP server
  (mcp/kinetic-lyrics-mcp.js) with official Jianying MCP so one conversation handles both live
  video editing and live kinetic lyrics typography with zero copy-paste.
---

# Yinsangc Lyrics Studio × 剪映 MCP 全实时联合导演工作流

当用户需要「动态歌词排版 / .lrc 卡点歌词 / 改歌词字体 / 识别音频给排版建议」，或同时需要「剪映剪辑视频调整 + 实时叠加高燃动态歌词」时，按本技能直接调度 **两大实时 MCP**（全程零复制粘贴）：

## 1. 两大实时 MCP 工具分工
- **`kinetic-lyrics` MCP（动态歌词实时引擎，位于仓库 `mcp/kinetic-lyrics-mcp.js`）**：
  - `launch_studio({ mode: "full" | "compact" })` — 启动/检测一体化 Yinsangc Lyrics Studio（完整工作台与精简侧栏整合为单入口，非强置顶，窗内一键切换）。
  - `get_studio_state()` — 实时读取当前画布载入的 `.lrc` 逐句歌词、真实音频分析（BPM/曲风氛围/音色明暗/Drop 爆点）、画幅、字体设置、**已修改待替换句 ID（`dirtyLineIds`）** 与 **已勾选句 ID（`checkedLineIds`）**。
  - `list_system_fonts({ filter?, cjkOnly? })` — 查询用户本机已安装的数百款中英文字体，精准匹配真实存在的字体名。
  - `load_lyrics_file({ path })` / `load_media_file({ kind, path })` — 直接载入本地歌词或音视频（自动离线提取音频频谱、BPM/曲风/Drop；用户也可直接把音乐/视频/歌词/字体拖入窗口任意位置自动识别）。
  - `apply_lyrics_design({ reply, badges, suggestions, patch })` — **毫秒级实时推送**字体、配色、79 种版式（含电影黑边旅拍叙事 `auto_letterbox`、`auto_letterbox_bar` 及下黑边 5 套 `lb_still`/`lb_hop`/`lb_stage`/`lb_strip`/`lb_pulse` + 旅拍画内/跨界/双黑边 5 套 `lb_corner`/`lb_vertical`/`lb_crossbar`/`lb_skyline`/`lb_dualbar`、运动 HUD/疾驰/计分牌、叙事胶片字幕/边注/分镜、平缓海平线/薄雾/微风/涟漪及 `auto_sport`/`auto_narrative`/`auto_calm` 风格流派池）、41 种动效、主副歌速率、剪映分层角色与单句精修到画布并显示导演卡片。
  - `control_preview({ action, ... })` — 实时控制播放、跳转秒数、切换 16:9/9:16/2.39:1/1:1/4:3 或开关悬浮置顶。
  - `render_lyrics_video({ format: "gpu_mp4_screen" | "gpu_mp4_green" | "mov_alpha", fps: 24 | 30 | 60, perLine?: boolean, lineIds?: number[] })` — 触发本机 GPU（NVENC / AMF / QSV）硬件极速渲染动态歌词叠加层（支持 **24/30/60 fps**、**`perLine: true` 一句一个独立素材** 隔离渲染，或传 **`lineIds`** 仅局部渲染修改过的单句/多句），返回成品视频本机绝对路径与精确 `[clipStart, clipEnd]` 起止时间（默认位于程序目录 `renders/`）。
  - `export_jianying_draft(...)` — 一键生成剪映 12.0.0 语义分层草稿。
- **`jianying` MCP（官方剪映工程直控，可选联动）**：
  - 负责查询/打开/新建剪映草稿、设置左右分屏（`set_editor_window_layout`）、多轨剪辑粗剪、裁剪/变速/转场/调色/防抖/去水词/混音/字幕纠错与导出成片。

## 2. 零粘贴一站式合体流程（原文件锁定第 0 铁律 + 全曲风格统一 + 0 积分优先 + 6 维 AI 设计）
1. **读状态 & 严格遵守「原文件锁定第 0 铁律 + 全曲大方向统一性」**：调用 `kinetic-lyrics/get_studio_state` 与 `kinetic-lyrics/list_system_fonts`（若未启动先调 `launch_studio`），查看 `lrcFileName` / `lrcSource`、`audioDiskPath` / `hasRealAudio`、完整的 `linesSummary`（每句真实 `t / end / dur / gapAfter`）、`coverPalette`、`customLibrary` 和 `pendingDirectorRequest`：
   - **第 0 铁律（歌词与歌曲文件 100% 严格以用户提供的为准）**：
     - **严禁私自搜索、套用、替换或编造在线歌词/音频**：插件载入音频时默认关闭自动覆盖在线歌词；AI 也绝不可擅自用在线曲库替换用户的 `.lrc`，更不可修改用户的原曲或时间轴。
     - **先验原文件再设计**：
       - 若用户在对话中给出了本地 `.lrc / .srt` 或音频文件路径，**第一时间**调用 `load_lyrics_file` 与 `load_media_file` 载入用户原文件后再读 `get_studio_state()`；
       - 若读到 `lrcSource !== "user"` 或 `hasRealAudio === false`，**先明确提醒用户拖入/提供其本地 `.lrc` 歌词与歌曲原文件**，不要拿示例歌词瞎配。
     - **逐句编排严格紧扣原 `.lrc` 时间轴 + 原音频频谱/封面**：每句的 `layout / transition / pacing / scale / layerRole` 必须逐条对照 `linesSummary` 中真实的 `id / t / end / dur / gapAfter / text` 及原音频真实的 `bpm / dropTimesSec / coverPalette`。
   - **第一美学铁律（一首歌 = 一套统一视觉大方向，严禁跨风格拼凑）**：
     - **先定黄金 BPM 视觉节奏区间（支持 `global.rhythmZone` + `global.targetBpm` 主动选速）**：
       - **`slow_ballad`（70–85 BPM 慢板 / 抒情 / Lo-fi / R&B）**：大留白 + 宋体/衬线体 + 角落电影字幕感（`cinema_sub`/`editorial_margin`/`whisper`/`mist`）或日系竖排长句（`column`），配模糊渐显呼吸动效（`blurfocus`/`breeze`/`breathe`）、关硬卡点（`beatSnap: false`）。
       - **`mid_groove`（90–105 BPM 中速律动 / Hip-Hop / City Pop / 复古流行）**：Bento 杂志网格区块（`grid`/`editorial`/`split`/`barreveal`/`stair`）或复古霓虹描边投影，跟随反拍轻跳（`wipe`/`rise`/`pop`/`wave`）+ 柔和跟拍运镜。
       - **`dance_pop`（120–128 BPM 标准舞曲 / House / 流行电音）**：粗黑体强几何模块拼接（`billboard`/`boxed`/`band`/`hud`/`sprint`/`scoreboard`）塞满画面造大小反差，随底鼓缩放倾斜遮罩（`zoom`/`slam`/`stutter`/`dash`/`flashcut`）。
       - **`fast_kinetic`（140–175 BPM 极速 / DnB / 日系摇滚 / 术力口）**：拆词拆字满屏飞舞（`diag`/`rapid`/`scatter`/`tilt`/`zigzag`/`chaos`/`ransom`/`stamp`）、黑白红高对比撞色与强烈旋转残影（`flashcut`/`collide`/`spin`/`skew`）。
     - **先定唯一大方向**：为整首歌确立 1 个清晰统一的视觉家族，并在 `reply` 开头明确点出；全曲围绕同家族 **3~5 个核心版式** + **2~3 个同源动效** 演进，锁定统一字体体系与配色，默认 `customVisual: { motif: "none" }` 保持画面纯净无边框。
     - **重复副歌视觉呼应**：重复副歌金句复现同一款招牌副歌版式，形成 MV 记忆锚点；通过体量（`scale`）、速率（`float → build → snap`）与层级（`standard → bg_emphasis`）拉开情绪起伏。
   - **全方位 6 维度统筹**：① 排版结构、② 特效动效与原创图形、③ 虚拟运镜、④ 本机 4 角色字体组合、⑤ 色彩氛围、⑥ 结合用户已收藏的 `customLibrary`。
2. **实时精调**：通过 `kinetic-lyrics/apply_lyrics_design` 直接把 6 维方案与单句修改推送到画布，边聊边看实时效果。
3. **0 积分优先导入剪映原则**：
   - 优先使用 `export_jianying_draft` 或界面中的 **「0 积分逐句草稿」/「0 积分素材包」/「0 积分物理无损换源」**，零积分消耗且 100% 保留剪映内手动调整的轨道位置、缩放与蒙版。
   - 仅当用户明确要求通过剪映云端 MCP 自动插轨时，再调用 `render_lyrics_video({ perLine: true, fps })` 分批（≤10 个/批）交给 `jianying/open_and_submit_task`。
