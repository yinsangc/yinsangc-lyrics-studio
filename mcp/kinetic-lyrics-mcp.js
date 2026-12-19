/**
 * Yinsangc Lyrics Studio — Official Local STDIO MCP Server for Antigravity
 * Enables Antigravity to inspect live LRC/audio analysis, list installed Windows fonts,
 * push real-time typography/font/layout/rhythm updates directly into the Floating Companion UI,
 * trigger hardware GPU-accelerated MP4 / Alpha MOV renders, and hand the rendered path straight to Jianying MCP!
 */
'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');
const crypto = require('crypto');

const ROOT_DIR = path.resolve(__dirname, '..');
const SERVER_PS1 = path.join(ROOT_DIR, 'server.ps1');
const DESKTOP_EXE = path.join(ROOT_DIR, 'YinsangcLyricsStudio.exe');
const DEFAULT_PORT = Number(process.env.KINETIC_STUDIO_PORT || 18642);

let activePort = DEFAULT_PORT;

function httpReq(port, reqPath, method = 'GET', bodyObj = null, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const payload = bodyObj != null ? Buffer.from(JSON.stringify(bodyObj), 'utf8') : null;
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path: reqPath,
      method,
      headers: payload ? {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': payload.length
      } : {},
      timeout: timeoutMs
    }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch {}
        resolve({ status: res.statusCode, json, text });
      });
    });
    req.on('timeout', () => { req.destroy(new Error('HTTP timeout')); });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function findRunningStudioPort() {
  const tryPorts = [activePort];
  for (let p = DEFAULT_PORT; p < DEFAULT_PORT + 10; p++) {
    if (!tryPorts.includes(p)) tryPorts.push(p);
  }
  let fallbackPort = null;
  let bestConnected = null;
  for (const p of tryPorts) {
    try {
      const r = await httpReq(p, '/api/config', 'GET', null, 1200);
      if (r.status === 200 && r.json && r.json.ok) {
        if (fallbackPort == null) fallbackPort = p;
        const st = await httpReq(p, '/api/studio/state', 'GET', null, 1200).catch(() => null);
        const connected = !!(st && st.json && st.json.connected);
        const updatedAt = (st && st.json && Number(st.json.updatedAt)) || 0;
        if (connected && (!bestConnected || updatedAt > bestConnected.updatedAt)) {
          bestConnected = { port: p, updatedAt };
        }
      }
    } catch {}
  }
  if (bestConnected) {
    activePort = bestConnected.port;
    return bestConnected.port;
  }
  if (fallbackPort != null) {
    activePort = fallbackPort;
    return fallbackPort;
  }
  return null;
}

async function ensureStudioRunning(mode = 'full') {
  let port = await findRunningStudioPort();
  if (port) return { port, launched: false };

  if (fs.existsSync(DESKTOP_EXE)) {
    const exeArgs = ['--port', String(DEFAULT_PORT)];
    if (mode === 'float' || mode === 'compact') exeArgs.push('--float');
    const child = spawn(DESKTOP_EXE, exeArgs, {
      detached: true,
      stdio: 'ignore'
    });
    child.unref();
  } else {
    const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', SERVER_PS1, '-Port', String(DEFAULT_PORT)];
    if (mode === 'float' || mode === 'compact') args.push('-FloatApp');
    const child = spawn('powershell.exe', args, {
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    });
    child.unref();
  }

  for (let i = 0; i < 40; i++) {
    await new Promise(r => setTimeout(r, 350));
    port = await findRunningStudioPort();
    if (port) return { port, launched: true };
  }
  throw new Error(`无法启动 Yinsangc Lyrics Studio 本地服务，请检查 ${SERVER_PS1}`);
}

async function dispatchLiveCommand(type, payload = {}, waitResult = true, timeoutMs = 20000) {
  const port = await findRunningStudioPort();
  if (!port) {
    throw new Error('Yinsangc Lyrics Studio 未运行。请先调用 launch_studio 启动悬浮伴侣窗口。');
  }
  const cmdId = 'cmd_' + Date.now() + '_' + crypto.randomBytes(3).toString('hex');
  const post = await httpReq(port, '/api/studio/command', 'POST', {
    id: cmdId,
    type,
    payload
  }, 10000);
  if (!post.json || !post.json.ok) {
    throw new Error((post.json && post.json.error) || '发送实时指令失败');
  }
  if (!waitResult) return { dispatched: true, id: cmdId, seq: post.json.seq };

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise(r => setTimeout(r, 260));
    try {
      const r = await httpReq(port, `/api/studio/command-result?id=${encodeURIComponent(cmdId)}`, 'GET', null, 4000);
      if (r.status === 200 && r.json && r.json.ready) {
        if (!r.json.ok) throw new Error(r.json.error || '工作台执行指令失败');
        return r.json.result || { ok: true };
      }
    } catch (e) {
      if (e.message && !e.message.includes('timeout')) throw e;
    }
  }
  throw new Error(`等待工作台前端响应超时（${Math.round(timeoutMs / 1000)}s）。请确认悬浮伴侣浏览器窗口已打开。`);
}

const TOOLS = [
  {
    name: 'launch_studio',
    description: '启动或检测一体化 Yinsangc Lyrics Studio（完整工作台与精简侧栏伴侣已整合，可在窗内一键切换，非强置顶）。调用其他实时操作前若工作台未开，先调此工具。',
    inputSchema: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['full', 'float', 'compact'], description: 'full=完整三栏工作台（默认），compact/float=右侧精简伴侣侧栏（非强置顶）' }
      }
    }
  },
  {
    name: 'get_studio_state',
    description: '实时读取工作台当前状态：已载入的 .lrc 文件名与来源（lrcFileName / lrcSource: "user"|"demo"|"auto"）、完整不截断的逐句歌词与精确时间轴（t/end/dur/gapAfter/text）、真实音频路径与高精度频谱分析（BPM/goldenBpmZone/Drop爆点/专辑封面色板 coverPalette）、画幅、排版/动效/运镜/字体配置、自定义组件库与待响应反重力请求。⚠️ 铁律：设计前必须核对 lrcSource==="user" 且 hasRealAudio===true，严格以用户提供的本地歌词与歌曲文件为准，严禁擅自用在线歌词替代！',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'list_system_fonts',
    description: '获取用户 Windows 电脑实际已安装的中英文字体列表（用于为歌词挑选真实存在的质感字体）。',
    inputSchema: {
      type: 'object',
      properties: {
        filter: { type: 'string', description: '可选关键字过滤（如 宋、楷、黑、思源、Impact、Serif）' },
        cjkOnly: { type: 'boolean', description: '是否仅返回中文字体' },
        limit: { type: 'integer', description: '返回条数上限（默认 60）' }
      }
    }
  },
  {
    name: 'load_lyrics_file',
    description: '将本机 .lrc 或 .srt 歌词文件直接载入正在运行的悬浮伴侣画布中。',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '本机 .lrc / .srt 文件的绝对路径' }
      },
      required: ['path']
    }
  },
  {
    name: 'load_media_file',
    description: '将用户提供的本机音频或背景视频文件直接载入工作台（载入音频会自动离线提取真实 BPM、曲风、Drop 爆点与专辑封面主色，且绝对不覆盖用户已载入的本地 .lrc 歌词与时间轴）。',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['audio', 'video'] },
        path: { type: 'string', description: '本机音视频绝对路径' }
      },
      required: ['kind', 'path']
    }
  },
  {
    name: 'apply_lyrics_design',
    description: '实时推送全方位 6 维歌词设计（排版结构 + 特效动效与原创图形 customVisual + 虚拟运镜 + 本机 4 角色字体组合 + 色彩氛围 + 逐句层级）到工作台画布。⚠️ 第 0 铁律：必须 100% 基于用户提供的真实音频文件与本地 .lrc 逐句时间轴（t/end/dur/gapAfter）设计，严禁篡改原歌词时间轴或套用在线歌词！第一美学铁律：整首歌锁定 1 个唯一视觉大方向，只用 3~5 个同源核心版式 + 2~3 个同源动效 + 统一字体/配色/图形母题（优先融合封面色板），严禁跨风格杂糅！',
    inputSchema: {
      type: 'object',
      properties: {
        reply: { type: 'string', description: '展示在悬浮伴侣聊天框中的中文导演说明' },
        badges: { type: 'array', items: { type: 'string' }, description: '简短变更标签，如 ["🔤 华文中宋+微软雅黑", "🔥 副歌强卡点"]' },
        suggestions: { type: 'array', items: { type: 'string' }, description: '推荐给用户的 2~4 条下一步快捷短语' },
        patch: {
          type: 'object',
          description: '增量修改对象，包含 global（rhythmZone: "auto"|"slow_ballad"|"mid_groove"|"dance_pop"|"fast_kinetic" / targetBpm: 60..195 / layout/transition/fontPack/customFonts/accentColor/textColor/camera/camAmount/beatSnap/fontScale/letterSpacingDelta/glowStrength/strokeWidth/shadowStrength/fontWeightOverride/safeVerticalUI/chorusBg/customVisual）与 lines 数组（id/secType/layout/transition/pacing/heroWord/layerRole/fontRole/fontFamily/scale/xOffset/yOffset/letterSpacing/lineSpacing/rotateDeg/opacity/glowStrength/strokeWidth/shadowStrength/accent/beatSnap/directorNote/customVisual）。AI 应根据 4 大黄金 BPM 区间（70-85 慢板留白衬线日系竖排 / 90-105 杂志网格复古霓虹反拍 / 120-128 标准舞曲粗黑强几何底鼓缩放 / 140-175 极速满屏飞词黑白红撞色斜切）主动匹配最合适的节奏与视觉风格！'
        }
      },
      required: ['patch']
    }
  },
  {
    name: 'control_preview',
    description: '实时控制悬浮伴侣画布：播放/暂停、跳转秒数、切换 16:9/9:16/1:1/4:3 画幅，或开关置顶悬浮模式。',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['play', 'pause', 'seek', 'ratio', 'float_mode'] },
        timeSec: { type: 'number', description: 'seek 时的目标秒数' },
        width: { type: 'integer', description: 'ratio 时的画幅宽（如 1920 或 1080）' },
        height: { type: 'integer', description: 'ratio 时的画幅高（如 1080 或 1920）' },
        enabled: { type: 'boolean', description: 'float_mode 时 true=置顶悬浮，false=展开完整工作台' }
      },
      required: ['action']
    }
  },
  {
    name: 'render_lyrics_video',
    description: '实时触发工作台使用本机 GPU 硬件加速（NVENC / AMF / QSV）渲染动态歌词视频（支持 24/30/60 fps、黑底滤色 MP4、绿幕 MP4 或 32-bit 真透明 MOV）。支持整曲单条输出，也支持 perLine=true「一句一个独立素材」模式，以及传入 lineIds 仅渲染修改过的单句/多句用于剪映精准替换！返回本机绝对路径与精确起止时间，可直接分批（≤10个/批）作为 attachments 交给剪映 MCP 插入或替换！',
    inputSchema: {
      type: 'object',
      properties: {
        format: { type: 'string', enum: ['gpu_mp4_screen', 'gpu_mp4_green', 'mov_alpha'], description: '默认 gpu_mp4_screen（NVENC 黑底滤色极速 MP4）' },
        fps: { type: 'integer', enum: [24, 30, 60], description: '帧率：24 / 30（默认） / 60' },
        perLine: { type: 'boolean', description: 'true=按句切分为一句一个独立素材（方便在剪映单独移动/删改/替换）；false=整曲单条视频（默认 false；若传入 lineIds 则自动按句输出）' },
        lineIds: { type: 'array', items: { type: 'integer' }, description: '可选：仅渲染指定的单句或多个歌词行 id（如修改过的 dirtyLineIds），便于极速局部渲染并替换剪映草稿中的旧片段' },
        fileName: { type: 'string', description: '可选自定义输出文件名（整曲模式不含路径）' }
      }
    }
  },
  {
    name: 'export_jianying_draft',
    description: '在工作台中一键生成完整的剪映 12.0.0 双轨/原生/透明草稿并写入本机剪映草稿根目录（支持一句一素材交替双画中画轨）。',
    inputSchema: {
      type: 'object',
      properties: {
        draftName: { type: 'string', description: '新草稿名称（可选）' },
        mode: { type: 'string', enum: ['hybrid', 'native', 'overlay'], description: 'hybrid=双轨合体，native=原生分层文字，overlay=仅动效层' },
        overlayFormat: { type: 'string', enum: ['gpu_mp4_screen', 'mov_alpha', 'gpu_mp4_green'] },
        clipMode: { type: 'string', enum: ['per_line', 'full'], description: 'per_line=一句一素材交替双轨（默认），full=整曲单条视频' },
        trackGrouping: { type: 'string', enum: ['semantic', 'fontRole', 'compact'] },
        keyframeMode: { type: 'string', enum: ['easy_resize', 'full', 'static'] },
        fps: { type: 'integer', enum: [24, 30, 60] }
      }
    }
  }
];

async function handleToolCall(name, args = {}) {
  switch (name) {
    case 'launch_studio': {
      const mode = args.mode || 'full';
      const info = await ensureStudioRunning(mode);
      // Wait briefly for browser tab to report initial state if freshly launched
      if (info.launched) {
        for (let i = 0; i < 16; i++) {
          await new Promise(r => setTimeout(r, 300));
          const st = await httpReq(info.port, '/api/studio/state', 'GET', null, 2000).catch(() => null);
          if (st && st.json && st.json.connected) break;
        }
      }
      const st = await httpReq(info.port, '/api/studio/state', 'GET', null, 3000).catch(() => ({ json: null }));
      const isCompact = mode === 'float' || mode === 'compact';
      return {
        ok: true,
        url: `http://127.0.0.1:${info.port}/${isCompact ? '?mode=float' : ''}`,
        launched: info.launched,
        mode,
        uiConnected: !!(st.json && st.json.connected),
        songTitle: st.json && st.json.state ? st.json.state.songTitle : ''
      };
    }

    case 'get_studio_state': {
      const port = await findRunningStudioPort();
      if (!port) {
        return { ok: false, running: false, message: 'Yinsangc Lyrics Studio 当前未启动，可调用 launch_studio 启动悬浮伴侣。' };
      }
      const r = await httpReq(port, '/api/studio/state', 'GET', null, 5000);
      return { ok: true, running: true, port, ...(r.json || {}) };
    }

    case 'list_system_fonts': {
      const port = await findRunningStudioPort() || (await ensureStudioRunning('float')).port;
      const r = await httpReq(port, '/api/system-fonts', 'GET', null, 8000);
      let list = (r.json && Array.isArray(r.json.fonts)) ? r.json.fonts : [];
      if (args.cjkOnly) list = list.filter(f => f.isCjk);
      if (args.filter) {
        const q = String(args.filter).toLowerCase();
        list = list.filter(f =>
          (f.family || '').toLowerCase().includes(q) ||
          (f.zhName || '').toLowerCase().includes(q) ||
          (f.label || '').toLowerCase().includes(q)
        );
      }
      const limit = Math.min(200, Math.max(1, Number(args.limit || 60)));
      return { ok: true, totalMatched: list.length, fonts: list.slice(0, limit) };
    }

    case 'load_lyrics_file': {
      return await dispatchLiveCommand('load_lyrics_file', { path: args.path }, true, 15000);
    }

    case 'load_media_file': {
      return await dispatchLiveCommand('load_media_file', { kind: args.kind, path: args.path }, true, 45000);
    }

    case 'apply_lyrics_design': {
      return await dispatchLiveCommand('apply_lyrics_design', {
        reply: args.reply || '',
        badges: args.badges || [],
        suggestions: args.suggestions || [],
        patch: args.patch || {}
      }, true, 15000);
    }

    case 'control_preview': {
      return await dispatchLiveCommand('control_preview', args, true, 10000);
    }

    case 'render_lyrics_video': {
      return await dispatchLiveCommand('render_lyrics_video', {
        format: args.format || 'gpu_mp4_screen',
        fps: Number(args.fps || 30),
        perLine: !!args.perLine,
        lineIds: Array.isArray(args.lineIds) ? args.lineIds.map(Number).filter(Number.isFinite) : null,
        fileName: args.fileName || ''
      }, true, 300000);
    }

    case 'export_jianying_draft': {
      return await dispatchLiveCommand('export_jianying_draft', args, true, 300000);
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

// ---- JSON-RPC 2.0 STDIO Transport ----
function writeMsg(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

let inBuf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => {
  inBuf += chunk;
  let nl;
  while ((nl = inBuf.indexOf('\n')) >= 0) {
    const line = inBuf.slice(0, nl).trim();
    inBuf = inBuf.slice(nl + 1);
    if (!line) continue;
    let req;
    try { req = JSON.parse(line); } catch { continue; }
    handleRpc(req);
  }
});

async function handleRpc(req) {
  const { id, method, params } = req;
  try {
    if (method === 'initialize') {
      return writeMsg({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: (params && params.protocolVersion) || '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'kinetic-lyrics-mcp', version: '2.0.0' }
        }
      });
    }
    if (method === 'notifications/initialized') return;
    if (method === 'ping') {
      return writeMsg({ jsonrpc: '2.0', id, result: {} });
    }
    if (method === 'tools/list') {
      return writeMsg({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
    }
    if (method === 'tools/call') {
      const toolName = params && params.name;
      const toolArgs = (params && params.arguments) || {};
      try {
        const result = await handleToolCall(toolName, toolArgs);
        return writeMsg({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
            isError: false
          }
        });
      } catch (err) {
        return writeMsg({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify({ ok: false, error: err && err.message ? err.message : String(err) }) }],
            isError: true
          }
        });
      }
    }
    if (id != null) {
      writeMsg({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
    }
  } catch (err) {
    if (id != null) {
      writeMsg({ jsonrpc: '2.0', id, error: { code: -32000, message: err && err.message ? err.message : String(err) } });
    }
  }
}
