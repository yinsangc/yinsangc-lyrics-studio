# Yinsangc Lyrics Studio · 动态歌词排版桌面工作台

> 专为短视频 / MV / 剪映创作者打造的原生 Windows **动态歌词排版（Kinetic Lyrics Typography）** 桌面工作台。  
> 支持 **剪映专业版 12.0.0 零积分全链路直连**、**通用真透明素材包导出（PR / DaVinci Resolve / AE / CapCut）**、**79 种动态版式 × 41 种动效**、**画布逐词直编与 3D 透视四角贴面**、**GPU 硬件加速离线渲染**、**本地 AI 人声分离与毫秒级逐词精对**，以及 **Antigravity MCP / Gemini 实时 AI 导演协同**。

![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11%20x64-0078D6?style=flat-square)
![Runtime](https://img.shields.io/badge/Desktop-.NET%208%20%2B%20WebView2-512BD4?style=flat-square)
![Jianying](https://img.shields.io/badge/Jianying%20Pro-12.0.0%200%E7%A7%AF%E5%88%86%E7%9B%B4%E8%BF%9E-111827?style=flat-square)
![MCP](https://img.shields.io/badge/AI%20Director-MCP%20%2B%20Gemini-10B981?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-F59E0B?style=flat-square)
[![LINUX DO](https://img.shields.io/badge/Community-LINUX%20DO-1E293B?style=flat-square)](https://linux.do)

---

## 核心亮点

- **79 种专业排版版式 × 41 种动效 × 5 大画幅**  
  涵盖 `16:9` / `9:16` / `2.39:1` 电影宽银幕 / `1:1` / `4:3`；内置电影黑边旅拍叙事、运动 HUD、杂志 Bento 网格、极速飞词、平缓治愈等风格池，自动提取音频 BPM / Drop 爆点与专辑封面主色调色板。
- **幕布逐词直编 & 全局原生右键菜单**  
  全库 79 种版式均支持逐词拆解点选、磁吸拖拽、多词多选、双击单字精调（独立本机 Windows 字体、15 种词效、8 种入场、5 种底色标签、发光/描边/阴影），支持**单词时间轴锁定/解锁**、**词样式模板跨词复制粘贴**与**装饰元素（竖线/横线/角标）幕布直编**。
- **单字 & 整句 3D 透视四角拖拽 + 拆轨导出**  
  画布直接拖拽 `TL / TR / BR / BL` 四角实现实时 3D 透视投影贴面，并支持按**语义层级（背景 / 主词 / 前景）**或**视觉分块**拆为多条透明视频轨，轻松在剪映里做出人物抠像穿梭歌词的景深效果。
- **剪映专业版 12.0.0 零积分全链路 + 多剪辑软件通用导出**  
  - **0 积分逐句草稿**：GPU 硬件加速（WebCodecs `NVENC / AMF / QSV`，`24/30/60 fps`）渲染黑底滤色 MP4 / 绿幕 MP4 / 32-bit 真透明 RGBA QuickTime `.mov`，自动缓存复用未改动的句子，直接写入剪映本地草稿（防主轨吸附错位）。
  - **0 积分物理无损换源**：改完某几句仅局部重渲并原子覆写源文件，100% 保留你在剪映里已手动调整好的轨道位置、缩放、蒙版与关键帧。
  - **剪映画面实时底图预览**：支持「草稿同步 60fps 对齐」与「窗口捕获（支持剪映 / PR / 达芬奇 / AE 画面抓拍与实时捕获）」，导出自动隐藏底图。
- **本地离线 AI 人声分离 + 毫秒级逐词强制对齐（强烈推荐附加模型！）**  
  内置纯 C# `.NET 8` + DirectML GPU 加速对齐引擎（`aligner-src/`），结合 **UVR5 MDX-Net (`Kim_Vocal_2`)** 人声分离与 **SenseVoiceSmall INT8 CTC Viterbi 强制对齐**，将普通整行 `.lrc` 自动精对到每个字词的真实开口毫秒点（支持中/英/日/韩/粤语，严格保留原歌词文字绝不篡改）。
- **AI 导演实时协同（Antigravity MCP + Gemini + 本地引擎）**  
  附带标准 STDIO MCP 服务（`mcp/kinetic-lyrics-mcp.js`）与剪映桥接服务（`mcp/jy-bridge.js`），可在 AI 对话中读取歌曲频谱、本机字体与时间轴，毫秒级推送 6 维整曲/单句设计方案到桌面画布。

---

## 快速开始

### 方式一：下载 Releases 便携版（推荐，免编译双击即用）

1. 前往本仓库右侧 **[Releases](https://github.com/yinsangc/yinsangc-lyrics-studio/releases)** 下载最新版 `YinsangcLyricsStudio-v*-win-x64.zip`。
2. 解压到任意纯英文或常规目录，直接双击 **`YinsangcLyricsStudio.exe`** 即可启动原生暗色桌面程序（Windows 10/11 默认自带 Microsoft Edge WebView2 Runtime）。
3. 把本地音频（`.mp3 / .flac / .wav / .m4a`）与 `.lrc / .srt` 歌词文件拖入窗口即可开始创作；详细鼠标交互与快捷键见 [`操作说明与快捷键清单.md`](./操作说明与快捷键清单.md)（程序内按 **`F1`** 也可随时呼出）。

> [!TIP]
> **强烈建议附加本地 AI 大模型（解锁「逐词毫秒精对」）**：  
> 为了让 Releases 压缩包与源码仓库保持轻巧，安装包默认**未内置约 500 MB 的本地 AI 人声分离与语音对齐大模型**。基础动态排版、AI 导演、GPU 渲染与剪映导出均已开箱即用；如果你希望把整行 `.lrc` 一键升级为**精准卡拍到每一个字的逐词时间轴**，强烈建议按下方「[附加本地 AI 逐词精对模型](#附加本地-ai-逐词精对模型强烈推荐)」章节配置 `models/` 目录！

### 方式二：免编译直接从源码运行（零安装依赖）

如果你只是想直接体验或二次开发前端版式，Windows 下甚至**无需安装 .NET SDK 或 Node.js**：

```powershell
git clone https://github.com/yinsangc/yinsangc-lyrics-studio.git
cd yinsangc-lyrics-studio
.\启动剪映歌词排版插件.bat
```

脚本会在没有 `.exe` 时自动回退到 `server.ps1` 启动本地服务并拉起 Edge / Chrome 应用窗口。

### 方式三：从源码编译独立桌面 `.exe`

环境要求：**Windows 10/11 (x64)** + **[.NET 8 SDK](https://dotnet.microsoft.com/download/dotnet/8.0)**

```powershell
powershell -ExecutionPolicy Bypass -File desktop\build-exe.ps1
```

约十余秒即可自动从 `server.ps1` 提取后端桥接源码并打包生成单文件桌面程序 `YinsangcLyricsStudio.exe`。  
日常修改 `web/` 下的排版、动效、UI 样式时**无需重编 `.exe`**，在程序内按 **`F5`** 即可热重载生效！

---

## 附加本地 AI 逐词精对模型（强烈推荐）

启用该模块后，工作台可直接在本机离线完成 **人声伴奏分离（UVR5 MDX-Net） → 16kHz 纯净人声提取 → SenseVoiceSmall CTC 逐词强制对齐**，大幅提升卡点歌词精度（支持 DirectML GPU 加速，无独显亦自动回退 CPU）。

### 1. 一键下载开源 ONNX 模型

在仓库根目录运行附带的下载脚本（默认从 Hugging Face 拉取；国内网络推荐加 `-UseHfMirror` 走镜像加速）：

```powershell
# 标准下载（Hugging Face）
powershell -ExecutionPolicy Bypass -File scripts\download-models.ps1

# 国内网络镜像加速（hf-mirror.com）
powershell -ExecutionPolicy Bypass -File scripts\download-models.ps1 -UseHfMirror
```

脚本会自动下载以下开源模型并放到正确目录：
- **SenseVoiceSmall INT8 ONNX**（`model.int8.onnx` ~228 MB + `tokens.txt`）：来自 [`csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17`](https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17)（基于阿里通义 [FunAudioLLM/SenseVoice](https://github.com/FunAudioLLM/SenseVoice)）
- **UVR5 MDX-Net Kim_Vocal_2**（`Kim_Vocal_2.onnx` ~64 MB，可选但强烈推荐）：来自 [`seanghay/uvr_models`](https://huggingface.co/seanghay/uvr_models)（基于 [Ultimate Vocal Remover](https://github.com/Anjok07/ultimatevocalremovergui)）

### 2. 编译本地对齐器（需 .NET 8 SDK）

```powershell
powershell -ExecutionPolicy Bypass -File aligner-src\build-aligner.ps1
```

编译完成后会自动运行内置 STFT 自检，最终 `models/` 目录结构应如下：

```text
models/
├── Kim_Vocal_2.onnx                 # UVR5 人声分离模型（可选，有则显著提升复杂编曲对词精度）
├── aligner/
│   └── YinsangcVocalAligner.exe     # 由 aligner-src/build-aligner.ps1 编译生成（含 DirectML 运行库）
└── sensevoice/
    ├── model.int8.onnx              # SenseVoiceSmall INT8 多语种 CTC 模型（必需）
    └── tokens.txt                   # 25,055 词表文件（必需）
```

配置完毕后重启工作台，即可在界面中直接调用离线 AI 逐词精对！

---

## AI 导演联动：接入 Antigravity / MCP 客户端

环境要求：**Node.js 18+**（零额外 `npm install` 依赖，纯原生 Node 标准库实现）。

在你的 MCP 配置文件（如 Antigravity / Claude Desktop / Cursor 等支持 STDIO MCP 的客户端）中添加：

```json
{
  "mcpServers": {
    "kinetic-lyrics": {
      "command": "node",
      "args": ["<你的仓库绝对路径>/mcp/kinetic-lyrics-mcp.js"]
    }
  }
}
```

> 可选：如果你使用 Antigravity，可将仓库内的 [`skills/kinetic-lyrics-director/SKILL.md`](./skills/kinetic-lyrics-director/SKILL.md) 复制到你的本地技能目录，实现「读取音频与 LRC → 6 维导演统一设计 → 实时推送画布 → 0 积分导入剪映」的完整对话工作流。

---

## 常用快捷键速查

完整图文操作说明请查看 [`操作说明与快捷键清单.md`](./操作说明与快捷键清单.md)。

| 快捷键 / 操作 | 功能 |
|---|---|
| `左键点词 / 拖拽` | 选中单词并自由移位（带红/青磁吸辅助线，按住 `Alt` 临时关闭吸附） |
| `Ctrl / Shift + 点词` | 同句多选多个词，批量移位或批量粘贴词模板 |
| `双击画布上的词` | 打开单字精调浮窗（独立字体 / 15 种词效 / 解锁单词时间轴 / 3D 透视） |
| `鼠标右键` | 按光标位置弹出「单词 / 装饰元素 / 空白画布 / 歌词句」专属菜单 |
| `Ctrl + Alt + C` / `V` | 复制 / 粘贴单词样式模板（自动保留目标词原位置与原时间轴） |
| `Ctrl + Shift + C` / `V` | 复制 / 粘贴整句样式（支持批量应用到勾选句） |
| `↑ ↓ ← →` / `Shift + 方向键` | 未选词时控进度与切句；已选词时做 `3px / 14px` 像素微调 |
| `Space` / `Ctrl + Z` / `Ctrl + Y` | 播放暂停 / 撤销 / 重做 |
| `[` / `]` / `Tab` / `G` | 显隐左栏 / 右栏 / 纯净大画布 / 安全区辅助线 |
| `F1` / `F5` / `F11` / `Esc` | 快捷键指南 / 热重载 `web/` / 全屏 / 逐层退出当前编辑态 |

---

## 项目目录结构与扩展开发

```text
yinsangc-lyrics-studio/
├── 启动剪映歌词排版插件.bat          # 快捷启动入口（优先启动 .exe，否则回退 server.ps1）
├── server.ps1                        # 本地桥接后端单一源码（同时供桌面壳构建与脚本直启）
├── web/                              # 前端核心引擎（修改后按 F5 热重载，无需重编 .exe）
│   ├── index.html                    # 工作台界面结构
│   ├── styles.css                    # 暗色工作台与交互样式
│   └── js/
│       ├── lrc-parser.js             # LRC/SRT 时间轴解析、逐词拆分与手工换行
│       ├── layout-engine.js          # 79 种排版引擎、语义折行与 registerLayout 扩展口
│       ├── canvas-renderer.js        # 确定性渲染、单字/整句 3D 透视、词效与 registerWordFx
│       ├── canvas-editor.js          # 幕布直编、磁吸拖拽、3D 四角拖柄、右键菜单与词模板库
│       ├── audio-analyzer.js         # 离线 FFT / BPM / Drop 爆点分析与专辑封面取色
│       ├── ai-director.js            # 6 维 AI 导演引擎（本地 / MCP / Gemini 4）
│       ├── gpu-encoder.js            # WebCodecs GPU 硬件加速视频编码管线
│       ├── mov-muxer.js              # 32-bit RGBA 真透明 QuickTime .mov 封装器
│       ├── draft-preview.js          # 剪映草稿 60fps 画面同步与窗口捕获预览
│       ├── jianying-draft.js         # 剪映 12.0.0 草稿生成器（语义分层 / 拆轨 / 防吸附）
│       ├── nle-adapters.js           # 多剪辑软件导出适配器注册中心 (KLNleRegistry)
│       └── app.js                    # 主状态管理、导出调度、渲染缓存签名与 MCP 总线
├── desktop/                          # .NET 8 + WebView2 原生 Windows 桌面壳工程
│   ├── build-exe.ps1                 # 一键从 server.ps1 同步并打包单文件 .exe
│   ├── MainForm.cs / Program.cs      # 暗色标题栏、WebView2 宿主、生命周期与热重载
│   ├── JsonCompat.cs                 # .NET 8 System.Text.Json 兼容层
│   └── make-icon.ps1 / app.ico       # 应用图标生成脚本与图标资源
├── aligner-src/                      # .NET 8 + ONNX Runtime DirectML 离线人声分离与 CTC 对词源码
│   ├── build-aligner.ps1             # 一键编译并运行 STFT 自检
│   ├── MdxVocalSeparator.cs          # UVR5 MDX-Net Kim_Vocal_2 人声分离与 7680 点混合基 FFT
│   ├── SenseVoiceCtcAligner.cs       # SenseVoiceSmall INT8 CTC Viterbi 强制逐词对齐
│   ├── KaldiFbank.cs / AudioLoader.cs# 80 维 Kaldi Fbank 特征提取与 NAudio 音频解码
│   └── Program.cs                    # CLI 入口与进度流输出
├── mcp/                              # AI 协同 MCP 服务
│   ├── kinetic-lyrics-mcp.js         # 本地 STDIO MCP 服务（控制画布 / 字体 / 渲染 / 草稿）
│   └── jy-bridge.js                  # 官方 @capcut/jianying-mcp 持久化本地 HTTP 桥接
├── scripts/
│   └── download-models.ps1           # 一键下载 SenseVoiceSmall + Kim_Vocal_2 开源模型
├── skills/
│   └── kinetic-lyrics-director/      # Antigravity 联合导演技能模板 (SKILL.md)
├── sample/
│   └── demo_lyrics.lrc               # 开箱体验示范歌词
├── blueprints/
│   └── demo_neon_heartbeat_director.json  # 官方示范导演蓝图
└── 操作说明与快捷键清单.md            # 详细 5 步创作流程与交互速查手册
```

### 二次开发扩展口

1. **新增版式或词效（免重编译 `.exe`）**：在 `web/js/` 添加模块并在 `web/index.html` 引入，调用 `window.KLLayout.registerLayout(key, { label, group, build })` 或 `window.KLRenderer.registerWordFx(name, fn)`，按 **`F5`** 即刻生效。
2. **接入更多剪辑软件（PR / DaVinci / AE / CapCut 等）**：在 `web/js/nle-adapters.js` 通过 `window.KLNleRegistry.register({ id, name, capabilities, buildPackage })` 注册自定义导出适配器。

---

## 开源协议与致谢

本项目基于 **[MIT License](./LICENSE)** 完整开源，无闭源组件。

- **社区认可与交流**：本项目已分享并认可 **[LINUX DO 社区](https://linux.do)**，欢迎佬友们提 Issue / PR 一起交流折腾！

可选离线 AI 逐词精对模块依赖以下优秀开源项目（用户自行下载模型并遵循其各自许可协议）：
- [FunAudioLLM/SenseVoice](https://github.com/FunAudioLLM/SenseVoice) & [k2-fsa/sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) — 多语种语音识别与 ONNX 量化模型
- [Ultimate Vocal Remover (UVR5)](https://github.com/Anjok07/ultimatevocalremovergui) — MDX-Net 人声分离模型
- [ONNX Runtime DirectML](https://github.com/microsoft/onnxruntime) & [Microsoft Edge WebView2](https://developer.microsoft.com/en-us/microsoft-edge/webview2/)
