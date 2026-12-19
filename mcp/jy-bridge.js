/**
 * Persistent Local HTTP <-> STDIO Bridge for Official @capcut/jianying-mcp
 * Keeps ONE warm STDIO connection to Jianying MCP so Floating Companion UI
 * can query drafts, check state, arrange split-screen layout, insert GPU-rendered
 * lyrics overlays straight into the active Jianying timeline, and run video editing tasks in real time.
 */
'use strict';

const http = require('http');
const path = require('path');
const { spawn } = require('child_process');
const crypto = require('crypto');

const PORT = Number(process.env.JY_BRIDGE_PORT || 18643);
const NODE_EXE = process.execPath;
const NODE_DIR = path.dirname(NODE_EXE);
const NPX_CLI = path.join(NODE_DIR, 'node_modules', 'npm', 'bin', 'npx-cli.js');

class JianyingMcpClient {
  constructor() {
    this.proc = null;
    this.buf = '';
    this.nextId = 1;
    this.pending = new Map();
    this.readyPromise = null;
    this.serverInfo = null;
    this.tools = [];
    this.lastError = null;
  }

  ensureConnected() {
    if (this.proc && !this.proc.killed && this.readyPromise) {
      return this.readyPromise;
    }
    this.readyPromise = this._connect();
    return this.readyPromise;
  }

  _connect() {
    return new Promise((resolve, reject) => {
      this.buf = '';
      this.lastError = null;
      const env = {
        ...process.env,
        PATH: `${NODE_DIR};${process.env.PATH || 'C:\\Windows\\system32;C:\\Windows'}`
      };

      const child = spawn(NODE_EXE, [
        NPX_CLI,
        '-y',
        '--registry=https://registry.npmjs.org/',
        '@capcut/jianying-mcp@latest'
      ], {
        stdio: ['pipe', 'pipe', 'pipe'],
        env
      });

      this.proc = child;
      let settled = false;

      child.stderr.on('data', chunk => {
        const s = chunk.toString('utf8').trim();
        if (s) process.stderr.write('[jy-mcp] ' + s + '\n');
      });

      child.on('exit', (code, sig) => {
        this.proc = null;
        this.readyPromise = null;
        const err = new Error(`jianying-mcp exited (code=${code}, sig=${sig})`);
        this.lastError = err.message;
        for (const [, p] of this.pending) p.reject(err);
        this.pending.clear();
        if (!settled) { settled = true; reject(err); }
      });

      child.stdout.on('data', chunk => {
        this.buf += chunk.toString('utf8');
        let nl;
        while ((nl = this.buf.indexOf('\n')) >= 0) {
          const line = this.buf.slice(0, nl).trim();
          this.buf = this.buf.slice(nl + 1);
          if (!line) continue;
          let msg;
          try { msg = JSON.parse(line); } catch { continue; }
          if (msg.id != null && this.pending.has(msg.id)) {
            const p = this.pending.get(msg.id);
            this.pending.delete(msg.id);
            if (msg.error) p.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
            else p.resolve(msg.result);
          }
        }
      });

      this._rpc('initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'kinetic-lyrics-companion', version: '2.0.0' }
      }, 30000).then(async initRes => {
        this.serverInfo = initRes && initRes.serverInfo;
        this._notify('notifications/initialized');
        const listRes = await this._rpc('tools/list', {}, 15000);
        this.tools = (listRes && listRes.tools) || [];
        if (!settled) { settled = true; resolve(this); }
      }).catch(err => {
        this.lastError = err.message;
        try { child.kill(); } catch {}
        this.proc = null;
        this.readyPromise = null;
        if (!settled) { settled = true; reject(err); }
      });
    });
  }

  _notify(method, params) {
    if (!this.proc || this.proc.killed) return;
    const msg = { jsonrpc: '2.0', method };
    if (params !== undefined) msg.params = params;
    this.proc.stdin.write(JSON.stringify(msg) + '\n');
  }

  _rpc(method, params, timeoutMs = 45000) {
    return new Promise((resolve, reject) => {
      if (!this.proc || this.proc.killed) {
        return reject(new Error('jianying-mcp process is not running'));
      }
      const id = this.nextId++;
      const timer = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`RPC timeout (${method})`));
        }
      }, timeoutMs);
      this.pending.set(id, {
        resolve: v => { clearTimeout(timer); resolve(v); },
        reject: e => { clearTimeout(timer); reject(e); }
      });
      this.proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params: params || {} }) + '\n');
    });
  }

  async callTool(name, args = {}, timeoutMs = 60000) {
    await this.ensureConnected();
    const res = await this._rpc('tools/call', { name, arguments: args }, timeoutMs);
    // Unwrap JSON text content when possible
    let parsed = null;
    let rawText = '';
    if (res && Array.isArray(res.content)) {
      rawText = res.content.filter(c => c && c.type === 'text' && c.text).map(c => c.text).join('\n');
      try { parsed = JSON.parse(rawText); } catch {}
    }
    return {
      isError: !!(res && res.isError),
      data: parsed || res,
      rawText
    };
  }
}

const mcp = new JianyingMcpClient();

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      const txt = Buffer.concat(chunks).toString('utf8').trim();
      if (!txt) return resolve({});
      try { resolve(JSON.parse(txt)); } catch (e) { reject(e); }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, obj) {
  const buf = Buffer.from(JSON.stringify(obj), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': buf.length,
    'Cache-Control': 'no-store'
  });
  res.end(buf);
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const p = u.pathname;
  const method = req.method.toUpperCase();

  try {
    if (p === '/health' && method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        connected: !!(mcp.proc && !mcp.proc.killed && mcp.serverInfo),
        serverInfo: mcp.serverInfo,
        toolsCount: mcp.tools.length,
        lastError: mcp.lastError
      });
    }

    if (p === '/projects' && method === 'GET') {
      const pageSize = Math.min(50, Math.max(1, Number(u.searchParams.get('pageSize') || 20)));
      const query = u.searchParams.get('query') || undefined;
      const kind = u.searchParams.get('kind') || undefined;
      const args = { pageSize };
      if (query) args.query = query;
      if (kind) args.kind = kind;
      const out = await mcp.callTool('list_projects', args);
      return sendJson(res, 200, { ok: !out.isError, ...out });
    }

    if (p === '/state' && method === 'GET') {
      const kind = u.searchParams.get('kind') || 'editor';
      const out = await mcp.callTool('get_jianying_state', { kind });
      return sendJson(res, 200, { ok: !out.isError, ...out });
    }

    if (p === '/open' && method === 'POST') {
      const body = await readJsonBody(req);
      const out = await mcp.callTool('open_project', {
        kind: body.kind || 'editor',
        projectId: body.projectId
      });
      return sendJson(res, 200, { ok: !out.isError, ...out });
    }

    if (p === '/layout' && method === 'POST') {
      const body = await readJsonBody(req);
      const out = await mcp.callTool('set_editor_window_layout', {
        preset: body.preset || 'side_by_side'
      });
      return sendJson(res, 200, { ok: !out.isError, ...out });
    }

    if (p === '/submit' && method === 'POST') {
      const body = await readJsonBody(req);
      const kind = body.kind || 'editor';
      const requestId = body.requestId || crypto.randomUUID();
      const attachments = Array.isArray(body.attachments) ? body.attachments : [];
      if (attachments.length > 10) {
        return sendJson(res, 400, { ok: false, error: `单批 attachments 最多 10 个，当前传入 ${attachments.length} 个` });
      }
      const userReq = String(body.user_request || '').trim();
      if (!userReq) return sendJson(res, 400, { ok: false, error: 'user_request 不能为空' });
      const hostConversationId = String(
        body.hostConversationId || ('kl_studio_' + String(body.projectId || 'new').replace(/[^A-Za-z0-9_-]/g, '_'))
      ).slice(0, 120);

      let out;
      if (body.projectId) {
        const args = {
          kind,
          projectId: body.projectId,
          requestId,
          hostConversationId,
          user_request: userReq,
          skillVersion: '1.0.0'
        };
        if (attachments.length) args.attachments = attachments;
        if (body.context) args.context = body.context;
        if (body.preserveWindowLayout === true) args.preserveWindowLayout = true;
        out = await mcp.callTool('open_and_submit_task', args, 90000);
      } else {
        const args = {
          kind,
          requestId,
          hostConversationId,
          user_request: userReq,
          skillVersion: '1.0.0'
        };
        if (body.draftName) args.name = body.draftName;
        if (attachments.length) args.attachments = attachments;
        if (body.context) args.context = body.context;
        out = await mcp.callTool('create_and_submit_task', args, 90000);
      }
      return sendJson(res, 200, { ok: !out.isError, requestId, hostConversationId, ...out });
    }

    if (p === '/task' && method === 'GET') {
      const kind = u.searchParams.get('kind') || 'editor';
      const taskId = u.searchParams.get('taskId') || '';
      const cursor = u.searchParams.get('cursor');
      const syncToken = u.searchParams.get('syncToken');
      if (!taskId) return sendJson(res, 400, { ok: false, error: '缺少 taskId' });
      const args = { kind, taskId };
      if (cursor != null && cursor !== '') args.cursor = Number.isFinite(Number(cursor)) ? Number(cursor) : cursor;
      if (syncToken) args.syncToken = syncToken;
      const out = await mcp.callTool('get_task', args, 45000);
      return sendJson(res, 200, { ok: !out.isError, ...out });
    }

    if (p === '/tool' && method === 'POST') {
      const body = await readJsonBody(req);
      if (!body.name) return sendJson(res, 400, { ok: false, error: '缺少 tool name' });
      const out = await mcp.callTool(body.name, body.arguments || {}, Number(body.timeoutMs || 60000));
      return sendJson(res, 200, { ok: !out.isError, ...out });
    }

    sendJson(res, 404, { ok: false, error: 'Not Found' });
  } catch (err) {
    sendJson(res, 500, { ok: false, error: err && err.message ? err.message : String(err) });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`JY_BRIDGE_LISTENING http://127.0.0.1:${PORT}`);
  // Warm up connection in background immediately so first UI click is instant!
  mcp.ensureConnected().then(() => {
    console.log(`JY_BRIDGE_MCP_READY ${mcp.serverInfo && mcp.serverInfo.version} (${mcp.tools.length} tools)`);
  }).catch(e => {
    console.error('JY_BRIDGE_WARMUP_WARN:', e.message);
  });
});

process.on('SIGINT', () => {
  try { if (mcp.proc) mcp.proc.kill(); } catch {}
  process.exit(0);
});
