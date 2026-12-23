import { fileURLToPath } from 'node:url';
import { readFile, writeFile, mkdir, appendFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve, extname, sep } from 'node:path';
import { createServer } from 'node:http';
import { networkInterfaces, homedir } from 'node:os';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { HabitStore, ScheduleStore } from './lib/store.js';
import { newHabit, checkFit } from './lib/logic.js';
import { ApprovalBridge } from './lib/approval-bridge.js';
import { OpinionBridge } from './lib/opinion-bridge.js';

// 方案 B：插件自己起独立 HTTP server（不经过 DSH webServer 的认证层），
// App / 外部浏览器直接连这个端口即可，免认证。
export const inject = ['tools'];

// schemastery 由 DSH profile 提供，linked 插件自己解析不到，沿 profile 取
let z = null;
try {
  z = (await import('@deepseek-ai/schemastery')).default;
} catch {
  try {
    const profileRequire = createRequire(
      join(homedir(), '.dsh', 'profiles', 'desktop', 'package.json'),
    );
    z = profileRequire('@deepseek-ai/schemastery');
  } catch {
    z = null;
  }
}

export const Config = z
  ? z.object({
      autoTunnel: z.boolean().default(true),
      publicBaseUrl: z.string().default(''),
      tunnelToken: z.string().role('secret').default(''),
    })
  : {};

const FILE = fileURLToPath(new URL('./data/habits.json', import.meta.url));
const SETTINGS_FILE = fileURLToPath(new URL('./data/settings.json', import.meta.url));
const AGENT_FILE = fileURLToPath(new URL('./data/agent.json', import.meta.url));
const SERVER_FILE = fileURLToPath(new URL('./data/server.json', import.meta.url));
const PAIRING_FILE = fileURLToPath(new URL('./data/pairing.json', import.meta.url));
const TUNNEL_FILE = fileURLToPath(new URL('./data/tunnel.json', import.meta.url));
const TUNNEL_LOG = fileURLToPath(new URL('./data/tunnel.log', import.meta.url));
const CONFIG_FILE = fileURLToPath(new URL('./data/tunnel-config.json', import.meta.url));
const DEVICES_FILE = fileURLToPath(new URL('./data/devices.json', import.meta.url));
const NOTIFICATIONS_FILE = fileURLToPath(new URL('./data/notifications.json', import.meta.url));
const SECURITY_FILE = fileURLToPath(new URL('./data/security.json', import.meta.url));
const SCHEDULES_FILE = fileURLToPath(new URL('./data/schedules.json', import.meta.url));
const WEB_DIR = fileURLToPath(new URL('./web/', import.meta.url));

const WEB_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.vue': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

// 同 Wi-Fi 直連：由 Agent 自己的 HTTP server 提供 App 靜態檔（/app/），
// 讓 App 與 API 同源，避免 HTTPS 預覽頁 fetch 區網 HTTP 被 Mixed Content 擋住。
async function serveWebApp(req, res, pathname) {
  const method = req.method || 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    res.writeHead(405, { ...CORS, allow: 'GET, HEAD', 'content-type': 'text/plain; charset=utf-8' });
    res.end('method not allowed');
    return;
  }
  const root = resolve(WEB_DIR);
  let rel = pathname.slice('/app/'.length);
  try {
    rel = decodeURIComponent(rel);
  } catch {
    res.writeHead(400, { ...CORS, 'content-type': 'text/plain; charset=utf-8' });
    res.end('bad request');
    return;
  }
  if (!rel || rel.endsWith('/')) rel += 'index.html';
  const file = resolve(root, rel);
  if (file !== root && !file.startsWith(root + sep)) {
    res.writeHead(403, { ...CORS, 'content-type': 'text/plain; charset=utf-8' });
    res.end('forbidden');
    return;
  }
  let data;
  try {
    data = await readFile(file);
  } catch {
    res.writeHead(404, { ...CORS, 'content-type': 'text/plain; charset=utf-8' });
    res.end('not found');
    return;
  }
  const type = WEB_MIME[extname(file).toLowerCase()] || 'application/octet-stream';
  res.writeHead(200, {
    ...CORS,
    'content-type': type,
    'cache-control': 'no-cache, no-store, must-revalidate',
    'content-length': data.length,
  });
  res.end(method === 'HEAD' ? undefined : data);
}

// 讀 DSH profile 的模型供應商設定（只回非機密欄位；絕不讀取或回傳任何金鑰）
function parseDshLlmProfile(opts = {}) {
  const candidates = [];
  if (process.env.DSH_PROFILE_DIR) candidates.push(join(process.env.DSH_PROFILE_DIR, 'cordis.patch.yml'));
  const prof = process.env.DSH_PROFILE || 'desktop';
  candidates.push(join(homedir(), '.dsh', 'profiles', prof, 'cordis.patch.yml'));
  candidates.push(join(homedir(), '.dsh', 'profiles', 'desktop', 'cordis.patch.yml'));
  const file = candidates.find((p) => existsSync(p));
  if (!file) return { provider: null, model: null, error: 'profile config not found' };
  let lines;
  try {
    lines = readFileSync(file, 'utf8').split(/\r?\n/);
  } catch {
    return { provider: null, model: null, error: 'read failed' };
  }
  const blocks = {};
  let curId = null;
  let buf = [];
  for (const line of lines) {
    const m = /^- id:\s*(\S+)\s*$/.exec(line);
    if (m) {
      if (curId) blocks[curId] = buf;
      curId = m[1];
      buf = [];
      continue;
    }
    if (/^-\s/.test(line)) {
      if (curId) blocks[curId] = buf;
      curId = null;
      buf = [];
      continue;
    }
    if (curId) buf.push(line);
  }
  if (curId) blocks[curId] = buf;
  const indentOf = (s) => (s.match(/^ */) || [''])[0].length;
  const getVal = (arr, key) => {
    for (const ln of arr) {
      const mm = new RegExp('^\\s{4}' + key + ':\\s*(.+?)\\s*$').exec(ln);
      if (mm) return mm[1].replace(/^["']|["']$/g, '');
    }
    return null;
  };
  const def = blocks['agent-default-model'] || [];
  const provider = getVal(def, 'provider');
  const model = getVal(def, 'model');
  const pi = blocks['llm-pi-ai'] || [];
  const provList = [];
  let curProv = null;
  let inProviders = false;
  let inModels = false;
  let curModel = null;
  for (const ln of pi) {
    if (!inProviders) {
      if (/^\s{4}providers:\s*$/.test(ln)) inProviders = true;
      continue;
    }
    if (!ln.trim()) continue;
    const ind = indentOf(ln);
    if (ind <= 4) break;
    if (ind === 6 && /^[A-Za-z0-9_.-]+:\s*$/.test(ln.trim())) {
      const name = ln.trim().replace(/:\s*$/, '');
      curProv = { name, fields: {}, models: [] };
      provList.push(curProv);
      inModels = false;
      curModel = null;
      continue;
    }
    if (!curProv) continue;
    if (ind === 8) {
      const m2 = /^\s*([A-Za-z0-9_.-]+):\s*(.*)$/.exec(ln);
      if (m2) {
        const k = m2[1];
        const v = String(m2[2] || '').trim().replace(/^["']|["']$/g, '');
        if (k === 'models') { inModels = true; curModel = null; }
        else { curProv.fields[k] = v; inModels = false; }
      }
      continue;
    }
    if (inModels && ind >= 10) {
      const mm = /^\s*-\s+id:\s*(.+?)\s*$/.exec(ln);
      if (mm) {
        curModel = { id: mm[1].replace(/^["']|["']$/g, ''), name: '' };
        curProv.models.push(curModel);
        continue;
      }
      const mn = /^\s+name:\s*(.+?)\s*$/.exec(ln);
      if (mn && curModel && !curModel.name) curModel.name = mn[1].replace(/^["']|["']$/g, '');
    }
  }
  const toFormat = (api) => (api === 'openai-completions' ? 'openai' : api === 'anthropic-messages' ? 'anthropic' : null);
  const makeInfo = (p, chosenModel) => {
    const pf = p ? p.fields : {};
    const api = pf.api || null;
    const baseURL = pf.baseURL || null;
    const format = toFormat(api);
    const models = p ? p.models.map((m) => ({ id: m.id, name: m.name || m.id })) : [];
    if (p && p.name === provider && model && !models.some((m) => m.id === model)) models.unshift({ id: model, name: model });
    const isDefault = p && p.name === provider;
    const preferred = models.find((m) => !/embed|ocr|whisper|tts|rerank/i.test(m.id)) || models[0] || null;
    const chosen = chosenModel || (isDefault && model && models.some((m) => m.id === model) ? model : (preferred ? preferred.id : (isDefault ? model : null)));
    const syncSupported = !!(chosen && baseURL && format);
    const accountBased = p ? (p.name === 'deepseek-account' || (!api && !baseURL)) : true;
    return {
      provider: p ? p.name : null,
      model: chosen || null,
      displayName: (p && (pf.displayName || p.name)) || (p ? p.name : null),
      accountBased,
      api,
      format,
      baseURL,
      keyConfigured: !!(p && pf.apiKeyEnv),
      apiKeyEnv: (p && pf.apiKeyEnv) || null,
      syncSupported,
      syncUnsupportedReason: syncSupported ? null : accountBased ? 'account-provider' : 'incomplete-config',
      available: {
        endpoint: syncSupported && !!baseURL,
        model: syncSupported && !!chosen,
        format: syncSupported && !!format,
      },
      models,
      source: 'dsh-profile',
    };
  };
  const providers = provList
    .map((p) => makeInfo(p))
    .filter((x) => x.syncSupported || x.provider === provider);
  const wantProvider = opts && opts.provider ? String(opts.provider) : '';
  if (wantProvider) {
    const chosen = provList.find((p) => p.name === wantProvider);
    if (!chosen) return { error: 'provider not found', provider: wantProvider, providers, source: 'dsh-profile' };
    return { ...makeInfo(chosen, opts && opts.model ? String(opts.model) : undefined), providers, source: 'dsh-profile' };
  }
  const prov = provList.find((p) => p.name === provider) || null;
  return { ...makeInfo(prov, undefined), providers, source: 'dsh-profile' };
}

function logTunnel(msg) {
  appendFile(TUNNEL_LOG, new Date().toISOString() + ' ' + msg + '\n').catch(() => {});
}

const DEFAULT_PORTS = [8765, 8766, 8767, 8768, 8769, 8770];
const PAIRING_TTL_MS = 5 * 60 * 1000; // 配對碼 5 分鐘有效

// ---------------- cloudflared 隧道（常駐） ----------------

let tunnelUrl = null;
let tunnelChild = null;
let tunnelStopped = true;
let tunnelSpec = null;
let tunnelRetryTimer = null;
let tunnelRetryDelay = 3000;

function findCloudflared() {
  const candidates = [
    process.env.CLOUDFLARED_PATH,
    // 插件自帶的二進位（profile 的 node_modules 會被 plugin_manager 的 pnpm install 清掉，不能長期依賴）
    join(dirname(fileURLToPath(import.meta.url)), 'bin', 'cloudflared.exe'),
    join(
      homedir(),
      '.dsh',
      'profiles',
      'desktop',
      'node_modules',
      'cloudflared',
      'bin',
      'cloudflared.exe',
    ),
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p)) || 'cloudflared';
}

function startTunnel(port, cfg = {}) {
  tunnelStopped = false;
  tunnelSpec = { port, cfg };
  tunnelRetryDelay = 3000;
  launchTunnel();
}

function scheduleTunnelRetry() {
  if (tunnelStopped || !tunnelSpec || tunnelRetryTimer) return;
  logTunnel('retry in ' + tunnelRetryDelay + 'ms');
  tunnelRetryTimer = setTimeout(() => {
    tunnelRetryTimer = null;
    launchTunnel();
  }, tunnelRetryDelay);
  tunnelRetryDelay = Math.min(tunnelRetryDelay * 2, 30000);
}

function launchTunnel() {
  if (tunnelStopped || !tunnelSpec) return null;
  const { port, cfg } = tunnelSpec;
  const bin = findCloudflared();
  const named = cfg.mode === 'named' && cfg.hostname && cfg.token;
  logTunnel('start bin=' + bin + ' port=' + port + ' mode=' + (named ? 'named' : 'quick'));
  let child;
  const args = named
    ? ['tunnel', '--no-autoupdate', 'run', '--token', cfg.token]
    : ['tunnel', '--url', 'http://127.0.0.1:' + port, '--no-autoupdate'];
  try {
    child = spawn(bin, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
  } catch (e) {
    logTunnel('spawn throw: ' + ((e && e.message) || e));
    console.log('[habit-agent] cloudflared not available, skip tunnel');
    scheduleTunnelRetry();
    return null;
  }
  tunnelChild = child;
  logTunnel('spawned pid=' + (child && child.pid));
  if (named) {
    tunnelUrl = 'https://' + cfg.hostname;
    logTunnel('named url=' + tunnelUrl);
    writeJson(TUNNEL_FILE, {
      url: tunnelUrl,
      port,
      mode: 'named',
      startedAt: new Date().toISOString(),
    }).catch(() => {});
  }
  let settled = false;
  let buf = '';
  let tail = '';
  const scan = (chunk) => {
    tail = (tail + chunk.toString()).slice(-400);
    if (settled) return;
    buf += chunk.toString();
    const m = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i.exec(buf);
    if (m) {
      settled = true;
      tunnelRetryDelay = 3000;
      tunnelUrl = m[0];
      logTunnel('url=' + tunnelUrl);
      writeJson(TUNNEL_FILE, { url: tunnelUrl, port, startedAt: new Date().toISOString() }).catch(
        () => {},
      );
      console.log('[habit-agent] public tunnel:', tunnelUrl);
    }
  };
  child.stdout.on('data', scan);
  child.stderr.on('data', scan);
  child.on('error', (e) => {
    logTunnel('child error: ' + ((e && e.message) || e));
    console.log('[habit-agent] cloudflared spawn failed, skip tunnel');
    if (tunnelChild === child) tunnelChild = null;
    scheduleTunnelRetry();
  });
  child.on('exit', (code) => {
    logTunnel(
      'child exit code=' + code + ' settled=' + settled + ' tail=' + tail.replace(/\s+/g, ' ').slice(-240),
    );
    if (tunnelChild === child) tunnelChild = null;
    if (settled || named) tunnelUrl = null;
    scheduleTunnelRetry();
  });
  return child;
}

function stopTunnel() {
  tunnelStopped = true;
  tunnelSpec = null;
  if (tunnelRetryTimer) {
    clearTimeout(tunnelRetryTimer);
    tunnelRetryTimer = null;
  }
  if (tunnelChild) {
    try {
      tunnelChild.kill();
    } catch {
      /* ignore */
    }
    tunnelChild = null;
  }
  tunnelUrl = null;
}

// ---------- 工具 ----------

function lanIpCandidates() {
  const scored = [];
  for (const [name, list] of Object.entries(networkInterfaces())) {
    for (const ni of list || []) {
      if (ni.family !== 'IPv4' || ni.internal) continue;
      const ip = ni.address;
      if (/^169\.254\./.test(ip)) continue; // APIPA：通常沒有真的連上網路
      let score = 0;
      if (/^192\.168\./.test(ip)) score += 30;
      else if (/^10\./.test(ip)) score += 20;
      else if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) score += 15;
      else score -= 10;
      if (/wi-?fi|wlan|wireless|ethernet|乙太|無線/i.test(name)) score += 20;
      if (/vethernet|hyper-v|wsl|virtualbox|vmware|vbox|docker|tailscale|zerotier|loopback|bluetooth|tap|tun/i.test(name)) score -= 40;
      scored.push({ ip, score });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.map((x) => x.ip);
}

function lanIp() {
  return lanIpCandidates()[0] || '127.0.0.1';
}

async function readJson(file, fallback = null) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

async function writeJson(file, data) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(data, null, 2), 'utf8');
}

async function readAgent() {
  return readJson(AGENT_FILE);
}

async function ensureAgent() {
  let a = await readAgent();
  if (a) return a;
  a = {
    id: crypto.randomUUID().slice(0, 8),
    name: 'Habit Agent',
    token: crypto.randomUUID().replace(/-/g, ''),
  };
  await writeJson(AGENT_FILE, a);
  return a;
}

// ---------- 一次性配對碼（5 分鐘有效、用過即失效） ----------

async function ensurePairing(force = false) {
  const now = Date.now();
  if (!force) {
    const p = await readJson(PAIRING_FILE);
    if (p && p.expiresAt > now && !p.used) return p;
  }
  const p = {
    code: crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase(),
    createdAt: now,
    expiresAt: now + PAIRING_TTL_MS,
    used: false,
  };
  await writeJson(PAIRING_FILE, p);
  return p;
}

async function consumePairing(code) {
  if (!code) return null;
  const p = await readJson(PAIRING_FILE);
  if (!p || p.code !== String(code).toUpperCase()) return null;
  if (p.used || p.expiresAt <= Date.now()) return null;
  p.used = true;
  p.usedAt = Date.now();
  await writeJson(PAIRING_FILE, p);
  return p;
}

function connectString(base, agent, pairing) {
  return (
    'dsh-agent://connect?url=' +
    encodeURIComponent(base) +
    '&code=' +
    pairing.code +
    '&name=' +
    encodeURIComponent(agent.name) +
    '&exp=' +
    pairing.expiresAt
  );
}

async function readSettings() {
  return readJson(SETTINGS_FILE, {});
}

async function writeSettings(s) {
  await writeJson(SETTINGS_FILE, s);
}

// 裝置白名單：預設開啟；可從 Agent 插件頁或 App 設定關閉。
async function readSecurity() {
  const saved = await readJson(SECURITY_FILE, null);
  return {
    deviceApproval: saved && typeof saved.deviceApproval === 'boolean' ? saved.deviceApproval : true,
  };
}

async function writeSecurity(next) {
  const current = await readSecurity();
  const merged = { ...current, ...(next || {}) };
  await writeJson(SECURITY_FILE, merged);
  return merged;
}

function normalizeDeviceUid(raw) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return '';
  if (!/^[A-Za-z0-9_.:-]{8,80}$/.test(s)) return '';
  return s;
}

function requestDeviceUid(req) {
  const raw = req && req.headers ? req.headers['x-device-uid'] : '';
  return normalizeDeviceUid(Array.isArray(raw) ? raw[0] : raw);
}

function deviceTrusted(device, security) {
  if (!security || security.deviceApproval === false) return true;
  return !device || device.trusted !== false;
}

// 既有裝置（升級前就在 devices.json）一律視為已信任；新配對裝置才會依白名單設定為待信任。
async function migrateExistingDevices() {
  const list = await readJson(DEVICES_FILE, []);
  if (!Array.isArray(list)) return;
  let changed = 0;
  for (const d of list) {
    if (d && typeof d.trusted !== 'boolean') {
      d.trusted = true;
      d.trustedAt = d.trustedAt || d.pairedAt || new Date().toISOString();
      d.trustedBy = d.trustedBy || 'migration';
      changed++;
    }
  }
  if (changed) await writeJson(DEVICES_FILE, list);
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'content-type, x-agent-token, x-device-uid',
  'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
};

// 這些端點不需要 token（配對流程本身、健康檢查、QR 頁）
const PUBLIC_PATHS = new Set([
  '/api/health',
  '/api/agent/qr',
  '/api/agent/qr-page',
  '/api/agent/status',
  '/api/agent/pair',
  '/api/holidays',
  '/api/holidays/countries',
]);

function requestToken(req) {
  const header = req.headers['x-agent-token'];
  if (header) return String(header);
  const qs = (req.url || '').split('?')[1] || '';
  const m = /(?:^|&)token=([^&]+)/.exec(qs);
  return m ? decodeURIComponent(m[1]) : '';
}

// 顯示名稱（Agent／裝置）：去掉控制字元、合併空白、限制長度；回傳空字串代表無效。
function normalizeDisplayName(raw, maxLen = 30) {
  const s = String(raw == null ? '' : raw)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return '';
  return [...s].slice(0, maxLen).join('');
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...CORS });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

/**
 * 計算對外可用的 base URL。
 * - 走隧道時，Host 已經是公網域名，原樣用。
 * - 從本機 127.0.0.1/localhost 訪問時，換成 LAN IP（手機才連得到）。
 */
function requestBase(req) {
  const host = req.headers.host || '';
  const proto = req.headers['x-forwarded-proto'] || 'http';
  const port = req.socket?.localPort;
  if (/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i.test(host)) {
    return proto + '://' + lanIp() + (port ? ':' + port : '');
  }
  return proto + '://' + host;
}

// ---------- HTTP 路由（純函式，方便測試） ----------

/**
 * 建立請求處理器。deps: { store }
 * 回傳 async (req, res) => void
 */
export function createApiHandler(store, deps = {}) {
  const approvalBridge = deps.approvalBridge || null;
  const opinionBridge = deps.opinionBridge || null;
  const scheduleStore = deps.schedules || new ScheduleStore(SCHEDULES_FILE);

  function normalizeScheduleTime(raw) {
    const s = String(raw == null ? '' : raw).trim();
    if (!s) return '';
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) return s.replace('T', ' ') + ':00';
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(s)) return s.replace('T', ' ').slice(0, 19);
    return s;
  }

  // 行程欄位比照 App 既有的 schedule 資料表：schedule_id / title / schedule_time / has_conflict / sync_status。
  // 另外容錯接受 start（= schedule_time）與 note、end；partial=true 時只處理有帶到的欄位。
  function readScheduleFields(body, partial = false) {
    const out = {};
    if (body.title !== undefined || !partial) {
      if (typeof body.title !== 'string' || !body.title.trim()) return { error: 'title is required' };
      out.title = body.title.trim();
    }
    if (body.schedule_time !== undefined || body.start !== undefined || !partial) {
      const rawTime = body.schedule_time !== undefined ? body.schedule_time : body.start;
      const time = normalizeScheduleTime(rawTime);
      if (typeof rawTime !== 'string' || !time) return { error: 'schedule_time is required' };
      out.schedule_time = time;
    }
    if (body.end !== undefined) {
      if (body.end !== null && typeof body.end !== 'string') return { error: 'end must be a string' };
      out.end = typeof body.end === 'string' ? normalizeScheduleTime(body.end) : '';
    }
    if (body.note !== undefined) {
      if (body.note !== null && typeof body.note !== 'string') return { error: 'note must be a string' };
      out.note = body.note == null ? '' : body.note;
    }
    if (body.has_conflict !== undefined) out.has_conflict = body.has_conflict ? 1 : 0;
    if (body.sync_status !== undefined) {
      if (typeof body.sync_status !== 'string') return { error: 'sync_status must be a string' };
      out.sync_status = body.sync_status;
    }
    return { fields: out };
  }

  // 跨 App 行程同步：GET/POST /api/schedules、GET/PUT/DELETE /api/schedules/:id（皆需 token）
  async function handleSchedules(req, res) {
    const method = req.method || 'GET';
    const pathname = (req.url || '').split('?')[0];
    const m = /^\/api\/schedules(?:\/([^/]+))?$/.exec(pathname);
    let id = null;
    try {
      id = m && m[1] ? decodeURIComponent(m[1]) : null;
    } catch {
      sendJson(res, 400, { error: 'invalid schedule id' });
      return;
    }
    if (!id) {
      if (method === 'GET') {
        sendJson(res, 200, await scheduleStore.list());
        return;
      }
      if (method === 'POST') {
        let body;
        try {
          body = JSON.parse(await readBody(req));
        } catch {
          sendJson(res, 400, { error: 'invalid JSON' });
          return;
        }
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
          sendJson(res, 400, { error: 'invalid body' });
          return;
        }
        const parsed = readScheduleFields(body);
        if (parsed.error) {
          sendJson(res, 400, { error: parsed.error });
          return;
        }
        const newId = 'sch-' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
        const nowIso = new Date().toISOString();
        const schedule = {
          id: newId,
          schedule_id: newId,
          ...parsed.fields,
          has_conflict: parsed.fields.has_conflict ?? 0,
          sync_status: parsed.fields.sync_status ?? 'synced',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        await scheduleStore.add(schedule);
        sendJson(res, 200, schedule);
        return;
      }
      sendJson(res, 405, { error: 'method not allowed' });
      return;
    }
    if (method === 'GET') {
      const schedule = await scheduleStore.get(id);
      if (!schedule) {
        sendJson(res, 404, { error: 'schedule not found' });
        return;
      }
      sendJson(res, 200, schedule);
      return;
    }
    if (method === 'PUT') {
      let body;
      try {
        body = JSON.parse(await readBody(req));
      } catch {
        sendJson(res, 400, { error: 'invalid JSON' });
        return;
      }
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        sendJson(res, 400, { error: 'invalid body' });
        return;
      }
      const parsed = readScheduleFields(body, true);
      if (parsed.error) {
        sendJson(res, 400, { error: parsed.error });
        return;
      }
      const updated = await scheduleStore.update(id, { ...parsed.fields, updatedAt: new Date().toISOString() });
      if (!updated) {
        sendJson(res, 404, { error: 'schedule not found' });
        return;
      }
      sendJson(res, 200, updated);
      return;
    }
    if (method === 'DELETE') {
      const removed = await scheduleStore.remove(id);
      if (!removed) {
        sendJson(res, 404, { error: 'schedule not found' });
        return;
      }
      sendJson(res, 200, { ok: true, id });
      return;
    }
    sendJson(res, 405, { error: 'method not allowed' });
  }
  // DSH 內建的語音轉文字服務（experimental speech-to-text，預設 sensevoice-local 本地模型）。
  // 以 getter 延遲取得，避免插件啟動時服務尚未就緒；沒注入時退回 deps.speechToText（測試用）。
  const getSpeechToText = () => {
    try {
      const s = typeof deps.getSpeechToText === 'function' ? deps.getSpeechToText() : deps.speechToText;
      return s || null;
    } catch {
      return null;
    }
  };

  async function handleStt(req, res) {
    if ((req.method || 'GET') !== 'POST') {
      sendJson(res, 405, { error: 'method not allowed' });
      return;
    }
    let raw;
    try {
      raw = await new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;
        const limit = 6 * 1024 * 1024;
        req.on('data', (chunk) => {
          size += chunk.length;
          if (size > limit) {
            reject(Object.assign(new Error('payload too large'), { code: 'TOO_LARGE' }));
            try { req.destroy(); } catch {}
            return;
          }
          chunks.push(chunk);
        });
        req.on('end', () => resolve(Buffer.concat(chunks)));
        req.on('error', reject);
      });
    } catch (e) {
      if (e && e.code === 'TOO_LARGE') {
        sendJson(res, 413, { error: 'audio_too_large', message: '錄音檔太大，請縮短錄音時間。' });
        return;
      }
      sendJson(res, 400, { error: 'bad_request' });
      return;
    }
    let body;
    try {
      body = JSON.parse(raw.toString('utf8'));
    } catch {
      sendJson(res, 400, { error: 'invalid_json' });
      return;
    }
    const b64 = String((body && body.audio) || '').trim();
    if (!b64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) {
      sendJson(res, 400, { error: 'missing_audio', message: '請提供 base64 編碼的 WAV 錄音（audio 欄位）。' });
      return;
    }
    const audio = Buffer.from(b64, 'base64');
    if (!audio.length || audio.length > 4 * 1024 * 1024) {
      sendJson(res, 413, { error: 'audio_too_large', message: '錄音檔超過 4MB，請縮短錄音時間。' });
      return;
    }
    const speech = getSpeechToText();
    if (!speech || typeof speech.resolve !== 'function' || typeof speech.transcribe !== 'function') {
      sendJson(res, 503, {
        error: 'speech_unavailable',
        message: 'DSH 的語音轉文字服務尚未就緒（需啟用 speech-to-text 插件的 sensevoice-local 或 deepseek-asr）。',
      });
      return;
    }
    try {
      // 若本地模型尚未暖機，先請 DSH 準備（下載/載入），等待進入 ready 狀態再轉寫。
      const snap = typeof speech.snapshot === 'function' ? speech.snapshot() : null;
      const selection = snap && snap.selection ? snap.selection.providerId : undefined;
      const pick = () => {
        if (!snap) return null;
        const cur = typeof speech.snapshot === 'function' ? speech.snapshot() : snap;
        const list = (cur && cur.providers) || [];
        return list.find((p) => p.id === (cur.selection && cur.selection.providerId)) || list.find((p) => p.id === selection) || list[0] || null;
      };
      let provider = pick();
      let phase = provider && provider.preparation ? provider.preparation.phase : 'ready';
      if (provider && phase !== 'ready' && phase !== 'standby') {
        if (phase === 'unavailable' || phase === 'failed') {
          sendJson(res, 503, {
            error: 'speech_unavailable',
            message: `語音辨識服務目前無法使用（${phase}）：${(provider.preparation && provider.preparation.message) || '請在電腦端確認語音輸入模型已就緒'}`,
          });
          return;
        }
        if (phase === 'unprepared' || phase === 'cancelled') {
          try { speech.prepare(provider.id); } catch {}
        }
        const deadline = Date.now() + 30000;
        while (Date.now() < deadline) {
          await new Promise((r) => setTimeout(r, 250));
          provider = pick();
          phase = provider && provider.preparation ? provider.preparation.phase : 'ready';
          if (phase === 'ready' || phase === 'standby') break;
          if (phase === 'failed' || phase === 'unavailable') break;
        }
      }
      if (phase !== 'ready' && phase !== 'standby' && provider) {
        sendJson(res, 503, {
          error: 'speech_not_ready',
          phase,
          message: `語音辨識模型尚未就緒（${phase}），請稍後再試或在電腦端完成語音模型準備。`,
        });
        return;
      }
      const language = typeof body.language === 'string' && body.language ? body.language : 'auto';
      const spec = speech.resolve({ audio: new Uint8Array(audio), language });
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(new Error('speech transcription timeout')), 60000);
      let result;
      try {
        result = await speech.transcribe(spec, controller.signal);
      } finally {
        clearTimeout(timer);
      }
      const text = String((result && result.text) || '').trim();
      sendJson(res, 200, {
        ok: true,
        text,
        audioSeconds: result && result.audioSeconds,
        inferenceSeconds: result && result.inferenceSeconds,
        provider: provider && provider.id,
      });
    } catch (e) {
      const msg = String((e && e.message) || e || 'transcription failed');
      sendJson(res, 502, { error: 'stt_failed', message: `語音轉文字失敗：${msg}` });
    }
  }
  async function handleHealth(req, res) {
    const agent = await ensureAgent();
    let pendingAudits = 0;
    try {
      const list = await readJson(NOTIFICATIONS_FILE, []);
      if (Array.isArray(list)) {
        pendingAudits = list.filter((n) => n && n.audit_status === 'pending_audit').length;
      }
    } catch {
      /* 健康檢查不能因通知檔讀取失敗而失敗 */
    }
    sendJson(res, 200, {
      ok: true,
      service: 'habit-agent',
      agentId: agent.id,
      port: req.socket?.localPort,
      lanIp: lanIp(),
      localAppUrl: 'http://' + lanIp() + (req.socket?.localPort ? ':' + req.socket.localPort : '') + '/app/',
      publicUrl: tunnelUrl,
      pendingAudits,
      time: new Date().toISOString(),
    });
  }

  async function handleHabits(req, res) {
    const method = req.method || 'GET';
    if (method === 'GET') {
      sendJson(res, 200, await store.list());
      return;
    }
    if (method === 'POST') {
      let body;
      try {
        body = JSON.parse(await readBody(req));
      } catch {
        sendJson(res, 400, { error: 'invalid JSON' });
        return;
      }
      const missing = ['name', 'weekday', 'startTime', 'durationMinutes'].filter(
        (k) => body?.[k] === undefined,
      );
      if (missing.length) {
        sendJson(res, 400, { error: `missing fields: ${missing.join(', ')}` });
        return;
      }
      if (
        typeof body.name !== 'string' ||
        !Array.isArray(body.weekday) ||
        typeof body.startTime !== 'string' ||
        !Number.isInteger(body.durationMinutes)
      ) {
        sendJson(res, 400, { error: 'invalid field types' });
        return;
      }
      const habit = newHabit(body);
      await store.add(habit);
      sendJson(res, 200, habit);
      return;
    }
    sendJson(res, 405, { error: 'method not allowed' });
  }

  async function handleFit(req, res) {
    if ((req.method || 'POST') !== 'POST') {
      sendJson(res, 405, { error: 'method not allowed' });
      return;
    }
    let body;
    try {
      body = JSON.parse(await readBody(req));
    } catch {
      sendJson(res, 400, { error: 'invalid JSON' });
      return;
    }
    const habit = await store.get(body?.habitId);
    if (!habit) {
      sendJson(res, 404, { error: 'habit not found' });
      return;
    }
    if (!body?.event?.start || !body?.event?.end) {
      sendJson(res, 400, { error: 'event.start and event.end required' });
      return;
    }
    sendJson(res, 200, checkFit(habit, body.event));
  }

  // 回傳 DSH Agent 目前的模型供應商設定（非機密；供 App「從 Agent 同步」勾選用）
  async function handleAgentLlm(req, res) {
    if ((req.method || 'GET') !== 'GET') {
      sendJson(res, 405, { error: 'method not allowed' });
      return;
    }
    try {
      const q = new URL(req.url || '/', 'http://127.0.0.1').searchParams;
      const provider = q.get('provider') || '';
      const model = q.get('model') || '';
      const info = parseDshLlmProfile(provider ? { provider, ...(model ? { model } : {}) } : {});
      if (info && info.error === 'provider not found') {
        sendJson(res, 404, info);
        return;
      }
      sendJson(res, 200, info);
    } catch (e) {
      sendJson(res, 500, { error: String((e && e.message) || e) });
    }
  }

  async function handleSettings(req, res) {
    const method = req.method || 'GET';
    if (method === 'GET') {
      sendJson(res, 200, await readSettings());
      return;
    }
    if (method === 'POST') {
      let body;
      try {
        body = JSON.parse(await readBody(req));
      } catch {
        sendJson(res, 400, { error: 'invalid JSON' });
        return;
      }
      const allowed = {};
      for (const k of ['endpoint', 'model', 'params', 'format']) {
        if (body?.[k] !== undefined) allowed[k] = body[k];
      }
      await writeSettings(allowed);
      sendJson(res, 200, allowed);
      return;
    }
    sendJson(res, 405, { error: 'method not allowed' });
  }

  async function handleAgentInfo(req, res) {
    if ((req.method || 'GET') !== 'GET') {
      sendJson(res, 405, { error: 'method not allowed' });
      return;
    }
    sendJson(res, 200, await ensureAgent());
  }

  // 替 Agent 改名（PC 插件設定卡與 App 設定頁共用；保留 id 與 token 不變）
  async function handleAgentRename(req, res) {
    if ((req.method || 'POST') !== 'POST') {
      sendJson(res, 405, { error: 'method not allowed' });
      return;
    }
    let body;
    try {
      body = JSON.parse(await readBody(req));
    } catch {
      sendJson(res, 400, { error: 'invalid JSON' });
      return;
    }
    const name = normalizeDisplayName(body && body.name, 30);
    if (!name) {
      sendJson(res, 400, { error: 'name is required (1-30 characters)' });
      return;
    }
    const agent = await ensureAgent();
    agent.name = name;
    await writeJson(AGENT_FILE, agent);
    sendJson(res, 200, { ok: true, id: agent.id, name: agent.name });
  }

  async function handleAgentQr(req, res) {
    if ((req.method || 'GET') !== 'GET') {
      sendJson(res, 405, { error: 'method not allowed' });
      return;
    }
    const agent = await ensureAgent();
    const pairing = await ensurePairing(false);
    const base = requestBase(req);
    const localBase = 'http://' + lanIp() + (req.socket?.localPort ? ':' + req.socket.localPort : '');
    const localAppUrl =
      localBase + '/app/?code=' + encodeURIComponent(pairing.code) +
      '&name=' + encodeURIComponent(agent.name || 'Habit Agent') +
      '&url=' + encodeURIComponent(localBase);
    sendJson(res, 200, {
      connect: connectString(base, agent, pairing),
      lanConnect: connectString(localBase, agent, pairing),
      publicConnect: tunnelUrl ? connectString(tunnelUrl, agent, pairing) : '',
      localAppUrl,
      code: pairing.code,
      expiresAt: pairing.expiresAt,
      ttlSeconds: Math.max(0, Math.round((pairing.expiresAt - Date.now()) / 1000)),
      publicUrl: tunnelUrl,
    });
  }

  // 給 QR 頁輪詢用：目前這組配對碼是否已被使用
  async function handleAgentStatus(req, res) {
    if ((req.method || 'GET') !== 'GET') {
      sendJson(res, 405, { error: 'method not allowed' });
      return;
    }
    const agent = await ensureAgent();
    const p = await readJson(PAIRING_FILE);
    sendJson(res, 200, {
      agentId: agent.id,
      name: agent.name,
      paired: !!(p && p.used),
      code: p ? p.code : null,
      expiresAt: p ? p.expiresAt : null,
      usedAt: p && p.usedAt ? p.usedAt : null,
    });
  }

  // 插件設置頁卡片存這裡：mode / publicBaseUrl / tunnelToken
  async function handleAgentConfig(req, res) {
    const method = req.method || 'GET';
    if (method === 'GET') {
      const c = await readJson(CONFIG_FILE, {});
      sendJson(res, 200, {
        autoTunnel: c.autoTunnel !== false,
        publicBaseUrl: c.publicBaseUrl || '',
        hasToken: !!c.tunnelToken,
      });
      return;
    }
    if (method === 'POST') {
      let body;
      try {
        body = JSON.parse(await readBody(req));
      } catch {
        sendJson(res, 400, { error: 'invalid JSON' });
        return;
      }
      const out = {
        autoTunnel: body.autoTunnel !== false,
        publicBaseUrl: String(body.publicBaseUrl || ''),
        tunnelToken: String(body.tunnelToken || ''),
      };
      await writeJson(CONFIG_FILE, out);
      sendJson(res, 200, { ok: true });
      return;
    }
    sendJson(res, 405, { error: 'method not allowed' });
  }

  // 行事曆（假日／補班）：TW 用 TaiwanCalendar，其他地區用 Nager.Date
  async function getHolidays(region, year) {
    const cacheFile = fileURLToPath(
      new URL(`./data/holidays-${region}-${year}.json`, import.meta.url),
    );
    const cached = await readJson(cacheFile, null);
    if (Array.isArray(cached) && cached.length > 0 && cached.every((x) => x && x.kind)) return cached;
    let list = [];
    if (region === 'TW') {
      const r = await fetch(
        `https://cdn.jsdelivr.net/gh/ruyut/TaiwanCalendar@master/data/${year}.json`,
      );
      if (!r.ok) throw new Error('taiwancal ' + r.status);
      const data = await r.json();
      list = data.map((x) => {
        const name = String(x.description || '').trim();
        const dayOff = !!x.isHoliday;
        return {
          date: x.date,
          isHoliday: dayOff,
          kind: dayOff ? (name ? 'holiday' : 'weekend') : 'workday',
          name,
        };
      });
    } else {
      const r = await fetch(`https://date.nager.at/api/v3/PublicHolidays/${year}/${region}`);
      if (!r.ok) throw new Error('nager ' + r.status);
      const data = await r.json();
      const byDate = new Map();
      for (const x of data) {
        const types = Array.isArray(x.types) ? x.types : [];
        const dayOff = types.length === 0 || types.includes('Public') || types.includes('Bank');
        const item = {
          date: x.date.replace(/-/g, ''),
          isHoliday: dayOff,
          kind: dayOff ? 'holiday' : 'observance',
          name: x.localName || x.name || '',
          types,
        };
        const prev = byDate.get(item.date);
        if (!prev || (dayOff && !prev.isHoliday)) byDate.set(item.date, item);
      }
      list = [...byDate.values()];
    }
    await writeJson(cacheFile, list);
    return list;
  }

  async function handleHolidays(req, res) {
    if ((req.method || 'GET') !== 'GET') {
      sendJson(res, 405, { error: 'method not allowed' });
      return;
    }
    const qs = (req.url || '').split('?')[1] || '';
    const params = new URLSearchParams(qs);
    const region = (params.get('region') || 'TW').toUpperCase();
    const year = Number(params.get('year')) || new Date().getFullYear();
    try {
      const holidays = await getHolidays(region, year);
      sendJson(res, 200, { region, year, holidays });
    } catch (e) {
      sendJson(res, 502, { error: String((e && e.message) || e) });
    }
  }

  // 可選國家清單：Nager.Date 支援的國家（快取一天），另補上台灣
  async function handleHolidayCountries(req, res) {
    if ((req.method || 'GET') !== 'GET') {
      sendJson(res, 405, { error: 'method not allowed' });
      return;
    }
    const cacheFile = fileURLToPath(new URL('./data/holidays-countries.json', import.meta.url));
    const cached = await readJson(cacheFile, null);
    if (cached && cached.at && Date.now() - cached.at < 24 * 3600 * 1000) {
      sendJson(res, 200, cached.countries);
      return;
    }
    try {
      const r = await fetch('https://date.nager.at/api/v3/AvailableCountries');
      if (!r.ok) throw new Error('nager countries ' + r.status);
      const data = await r.json();
      const countries = data
        .filter((x) => x && x.countryCode)
        .map((x) => ({ code: String(x.countryCode).toUpperCase(), name: x.name || x.countryCode }))
        .sort((a, b) => a.code.localeCompare(b.code));
      if (!countries.some((c) => c.code === 'TW')) countries.unshift({ code: 'TW', name: 'Taiwan' });
      await writeJson(cacheFile, { at: Date.now(), countries });
      sendJson(res, 200, countries);
    } catch (e) {
      if (cached && cached.countries) {
        sendJson(res, 200, cached.countries);
        return;
      }
      sendJson(res, 502, { error: String((e && e.message) || e) });
    }
  }

  // 用配對碼換取長期憑證（一次性）
  async function handleAgentPair(req, res) {
    if ((req.method || 'POST') !== 'POST') {
      sendJson(res, 405, { error: 'method not allowed' });
      return;
    }
    let body;
    try {
      body = JSON.parse(await readBody(req));
    } catch {
      sendJson(res, 400, { error: 'invalid JSON' });
      return;
    }
    const pairing = await consumePairing(body && body.code);
    if (!pairing) {
      sendJson(res, 401, { error: 'pairing code invalid or expired', code: (body && body.code) || null });
      return;
    }
    const agent = await ensureAgent();
    const port = req.socket?.localPort;
    const security = await readSecurity();
    const devices = await readJson(DEVICES_FILE, []);
    const deviceUid = normalizeDeviceUid(body && (body.deviceUid || body.device_uid));
    const existing = deviceUid ? devices.find((d) => d && d.deviceUid === deviceUid) : null;
    const nowIso = new Date().toISOString();
    let device;
    if (existing) {
      // 同一台 App 重新掃 QR（例如換網路、換公網網址）沿用原本的裝置紀錄與 token，不新增一台。
      device = existing;
      device.lastSeenAt = nowIso;
      const newName = normalizeDisplayName(body && body.deviceName, 30);
      if (newName) device.name = newName;
      if (body && body.platform) device.platform = String(body.platform).slice(0, 80);
      if (security.deviceApproval === false) {
        device.trusted = true;
        device.trustedAt = device.trustedAt || nowIso;
        device.trustedBy = device.trustedBy || 'auto_off';
      }
    } else {
      device = {
        id: 'dev-' + crypto.randomUUID().replace(/-/g, '').slice(0, 10),
        name: normalizeDisplayName(body && body.deviceName, 30) || '未命名裝置',
        platform: String((body && body.platform) || '').slice(0, 80),
        token: crypto.randomUUID().replace(/-/g, ''),
        pairedAt: nowIso,
        lastSeenAt: nowIso,
        isNew: true,
        ...(deviceUid ? { deviceUid } : {}),
        trusted: security.deviceApproval === false,
        ...(security.deviceApproval === false
          ? { trustedAt: nowIso, trustedBy: 'auto_off' }
          : {}),
      };
      devices.push(device);
    }
    await writeJson(DEVICES_FILE, devices);
    const trusted = deviceTrusted(device, security);
    sendJson(res, 200, {
      agentId: agent.id,
      name: agent.name,
      url: requestBase(req),
      lanUrl: 'http://' + lanIp() + (port ? ':' + port : ''),
      publicUrl: tunnelUrl,
      token: device.token,
      deviceId: device.id,
      pairedAt: device.pairedAt,
      trusted,
      pendingTrust: !trusted,
      deviceUid: device.deviceUid || null,
    });
  }

  // 讓 App 知道「這台裝置現在是否可以正常使用」：未信任裝置只允許呼叫這支與 /api/health。
  async function handleAgentMe(req, res) {
    if ((req.method || 'GET') !== 'GET') {
      sendJson(res, 405, { error: 'method not allowed' });
      return;
    }
    const auth = req.__agentAuth || { kind: 'agent', trusted: true };
    const security = await readSecurity();
    if (auth.kind === 'agent') {
      sendJson(res, 200, {
        isAgent: true,
        trusted: true,
        pendingTrust: false,
        deviceApproval: security.deviceApproval,
      });
      return;
    }
    const devices = await readJson(DEVICES_FILE, []);
    const d = devices.find((x) => x.id === auth.deviceId);
    if (!d) {
      sendJson(res, 401, { error: 'device not found' });
      return;
    }
    const trusted = deviceTrusted(d, security);
    sendJson(res, 200, {
      isAgent: false,
      deviceId: d.id,
      name: d.name,
      platform: d.platform || '',
      trusted,
      pendingTrust: !trusted,
      deviceApproval: security.deviceApproval,
      pairedAt: d.pairedAt || null,
    });
  }

  // 裝置白名單設定（只有主 token 或已信任裝置能呼叫）
  async function handleSecurity(req, res) {
    const method = req.method || 'GET';
    if (method === 'GET') {
      sendJson(res, 200, await readSecurity());
      return;
    }
    if (method === 'POST') {
      let body;
      try {
        body = JSON.parse(await readBody(req));
      } catch {
        sendJson(res, 400, { error: 'invalid JSON' });
        return;
      }
      if (!body || typeof body.deviceApproval !== 'boolean') {
        sendJson(res, 400, { error: 'deviceApproval must be boolean' });
        return;
      }
      const next = await writeSecurity({ deviceApproval: body.deviceApproval });
      if (body.deviceApproval === false) {
        // 關閉白名單時把目前所有裝置都視為已信任；之後重新開啟只影響新配對的裝置。
        const devices = await readJson(DEVICES_FILE, []);
        let changed = 0;
        const nowIso = new Date().toISOString();
        for (const d of devices) {
          if (d && d.trusted === false) {
            d.trusted = true;
            d.trustedAt = nowIso;
            d.trustedBy = 'auto_off';
            changed++;
          }
        }
        if (changed) await writeJson(DEVICES_FILE, devices);
      }
      sendJson(res, 200, next);
      return;
    }
    sendJson(res, 405, { error: 'method not allowed' });
  }

  // 設備清單 / 踢掉設備（GET 列表、POST {id} 撤銷單台、POST {all:true} 一次踢掉全部）
  async function handleDevices(req, res) {
    const method = req.method || 'GET';
    const devices = await readJson(DEVICES_FILE, []);
    const security = await readSecurity();
    // 這個路由一定需要 token；未信任裝置在 handle() 已被 403 擋掉，到這裡的是主 token 或已信任裝置。
    const auth = req.__agentAuth || { kind: 'agent', trusted: true };
    const tokIsDevice = auth.kind === 'device';
    if (method === 'GET') {
      const now = Date.now();
      sendJson(
        res,
        200,
        devices.map((d) => ({
          id: d.id,
          name: d.name,
          platform: d.platform,
          pairedAt: d.pairedAt,
          lastSeenAt: d.lastSeenAt,
          online: now - new Date(d.lastSeenAt).getTime() < 60000,
          self: tokIsDevice && d.id === auth.deviceId,
          isNew: d.isNew === true,
          trusted: d.trusted !== false,
          pendingTrust: security.deviceApproval !== false && d.trusted === false,
        })),
      );
      return;
    }
    if (method === 'POST') {
      let body;
      try {
        body = JSON.parse(await readBody(req));
      } catch {
        sendJson(res, 400, { error: 'invalid JSON' });
        return;
      }
      // 白名單核准：{ id, action:'trust' } / 取消信任 { id, action:'untrust' }
      if (body && (body.action === 'trust' || body.action === 'untrust')) {
        const target = devices.find((d) => d.id === body.id);
        if (!target) {
          sendJson(res, 404, { error: 'device not found' });
          return;
        }
        if (body.action === 'untrust') {
          if (tokIsDevice && target.id === auth.deviceId) {
            sendJson(res, 400, { error: 'cannot untrust the device making this request' });
            return;
          }
          target.trusted = false;
          delete target.trustedAt;
          delete target.trustedBy;
        } else {
          target.trusted = true;
          target.trustedAt = new Date().toISOString();
          target.trustedBy = tokIsDevice ? 'device' : 'agent';
        }
        await writeJson(DEVICES_FILE, devices);
        sendJson(res, 200, { ok: true, id: target.id, trusted: target.trusted === true });
        return;
      }
      // 裝置改名：{ id, action:'rename', name }（改名同時視為已看過新裝置標記）
      if (body && body.action === 'rename') {
        const target = devices.find((d) => d.id === body.id);
        if (!target) {
          sendJson(res, 404, { error: 'device not found' });
          return;
        }
        const name = normalizeDisplayName(body.name, 30);
        if (!name) {
          sendJson(res, 400, { error: 'name is required (1-30 characters)' });
          return;
        }
        target.name = name;
        target.isNew = false;
        target.renamedAt = new Date().toISOString();
        await writeJson(DEVICES_FILE, devices);
        sendJson(res, 200, { ok: true, id: target.id, name: target.name, isNew: false });
        return;
      }
      // 標記新裝置已讀：{ id, action:'ack' } 或 { action:'ackAll' }
      if (body && body.action === 'ack') {
        const target = devices.find((d) => d.id === body.id);
        if (!target) {
          sendJson(res, 404, { error: 'device not found' });
          return;
        }
        target.isNew = false;
        await writeJson(DEVICES_FILE, devices);
        sendJson(res, 200, { ok: true, id: target.id, isNew: false });
        return;
      }
      if (body && body.action === 'ackAll') {
        let cleared = 0;
        for (const d of devices) {
          if (d.isNew) {
            d.isNew = false;
            cleared += 1;
          }
        }
        await writeJson(DEVICES_FILE, devices);
        sendJson(res, 200, { ok: true, cleared });
        return;
      }
      if (body && body.all === true) {
        if (tokIsDevice) {
          sendJson(res, 400, { error: 'cannot revoke all devices from a paired device' });
          return;
        }
        await writeJson(DEVICES_FILE, []);
        sendJson(res, 200, { ok: true, revoked: devices.length });
        return;
      }
      if (tokIsDevice && devices.some((d) => d.id === (body && body.id) && d.id === auth.deviceId)) {
        sendJson(res, 400, { error: 'cannot revoke the device making this request' });
        return;
      }
      const rest = devices.filter((d) => d.id !== (body && body.id));
      if (rest.length === devices.length) {
        sendJson(res, 404, { error: 'device not found' });
        return;
      }
      await writeJson(DEVICES_FILE, rest);
      sendJson(res, 200, { ok: true });
      return;
    }
    sendJson(res, 405, { error: 'method not allowed' });
  }

  // 通訊審核遠端化：通知建立、列出、審核（App 與遠端 Web 管理頁共用）
  async function handleNotifications(req, res) {
    const method = req.method || 'GET';
    const pathname = (req.url || '').split('?')[0];
    if (pathname === '/api/notifications/decide') {
      if (method !== 'POST') {
        sendJson(res, 405, { error: 'method not allowed' });
        return;
      }
      let body;
      try {
        body = JSON.parse(await readBody(req));
      } catch {
        sendJson(res, 400, { error: 'invalid JSON' });
        return;
      }
      const list = await readJson(NOTIFICATIONS_FILE, []);
      const item = list.find((n) => n.id === (body && body.id));
      const status = String((body && body.status) || '');
      if (status !== 'approved' && status !== 'rejected') {
        sendJson(res, 400, { error: 'status must be approved or rejected' });
        return;
      }
      const notificationId = String((body && body.id) || '');
      const comment = typeof (body && body.comment) === 'string'
        ? [...body.comment.trim()].slice(0, 1000).join('')
        : '';
      // DSH 真正的權限審核：必須由等候中的 bridge 兌現成 allowed-once／rejected；
      // 已退回電腦端或已結案的請求，不能在手機上補按鈕偷放行。
      if (approvalBridge) {
        const decided = await approvalBridge.decide(notificationId, status);
        if (decided.handled) {
          if (decided.status === 200) {
            sendJson(res, 200, decided.item || {
              id: notificationId,
              audit_status: status,
              decisionOutcome: decided.outcome || (status === 'approved' ? 'allowed-once' : 'rejected'),
            });
          } else {
            sendJson(res, decided.status || 409, { error: decided.error || 'conflict', item: decided.item || null });
          }
          return;
        }
      }
      // AI 詢問使用者的意見／確認：把回覆（同意／不同意＋可選 comment）交給等待中的 ask_user_opinion。
      // 若該詢問帶 options，使用者的選擇放在 selected（兼容 decision／option／selectedOptions 別名）。
      if (opinionBridge) {
        const b = body || {};
        const selection =
          b.selected !== undefined
            ? b.selected
            : b.decision !== undefined
              ? b.decision
              : b.option !== undefined
                ? b.option
                : b.selectedOptions;
        const decided = await opinionBridge.decide(notificationId, status, comment, selection);
        if (decided.handled) {
          if (decided.status === 200) {
            sendJson(res, 200, decided.item || {
              id: notificationId,
              audit_status: status,
              comment: decided.comment || comment,
              ...(decided.decision !== undefined ? { decision: decided.decision, selected: decided.selected } : {}),
            });
          } else {
            sendJson(res, decided.status || 409, { error: decided.error || 'conflict', item: decided.item || null });
          }
          return;
        }
      }
      if (!item) {
        sendJson(res, 404, { error: 'notification not found' });
        return;
      }
      item.audit_status = status;
      item.decidedAt = new Date().toISOString();
      await writeJson(NOTIFICATIONS_FILE, list);
      sendJson(res, 200, item);
      return;
    }
    if (method === 'GET') {
      const list = await readJson(NOTIFICATIONS_FILE, []);
      sendJson(res, 200, list);
      return;
    }
    if (method === 'POST') {
      let body;
      try {
        body = JSON.parse(await readBody(req));
      } catch {
        sendJson(res, 400, { error: 'invalid JSON' });
        return;
      }
      const list = await readJson(NOTIFICATIONS_FILE, []);
      const id = String(
        (body && (body.id || body.notification_id)) ||
          'ntf-' + crypto.randomUUID().replace(/-/g, '').slice(0, 10),
      );
      if (list.some((n) => n.id === id)) {
        sendJson(res, 200, list.find((n) => n.id === id));
        return;
      }
      const item = {
        id,
        title: String((body && (body.title || body.subject)) || '通訊審核通知'),
        content: String((body && body.content) || ''),
        source: String((body && body.source) || 'app'),
        audit_status: 'pending_audit',
        createdAt: new Date().toISOString(),
      };
      list.unshift(item);
      await writeJson(NOTIFICATIONS_FILE, list);
      sendJson(res, 200, item);
      return;
    }
    sendJson(res, 405, { error: 'method not allowed' });
  }

  // 遠端 Web 管理頁：可在電腦／手機瀏覽器開，查看待審核通知並核准/拒絕、看裝置清單
  async function handleAdminPage(req, res) {
    if ((req.method || 'GET') !== 'GET') {
      sendJson(res, 405, { error: 'method not allowed' });
      return;
    }
    const html =
      '<!doctype html><html><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>遠端管理頁 · 雙核 AI 通訊管家</title>' +
      '<style>' +
      'body{margin:0;background:#0f172a;color:#e2e8f0;font-family:-apple-system,Segoe UI,sans-serif;padding:20px}' +
      'h1{font-size:20px;margin:0 0 4px}h2{font-size:15px;margin:22px 0 8px;color:#7dd3fc}' +
      '.sub{color:#94a3b8;font-size:13px;margin:0 0 14px}' +
      '.card{background:#1e293b;border:1px solid #334155;border-radius:12px;padding:12px;margin-bottom:10px}' +
      '.row{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}' +
      '.pill{font-size:11px;font-weight:700;padding:2px 8px;border-radius:6px}' +
      '.pending{background:#f59e0b;color:#0f172a}.approved{background:#059669;color:#fff}.rejected{background:#e11d48;color:#fff}' +
      'button{border:0;border-radius:8px;font-weight:700;font-size:13px;padding:8px 14px;cursor:pointer}' +
      '.ok{background:#06b6d4;color:#0f172a}.no{background:#475569;color:#fff}.danger{background:#ef4444;color:#fff}' +
      '.muted{color:#94a3b8;font-size:12px}' +
      '</style></head><body>' +
      '<h1>雙核 AI 通訊管家 · 遠端管理頁</h1>' +
      '<p class="sub">待審核通知與已連線裝置（每 5 秒自動更新）· <a href="/api/agent/qr-page" style="color:#7dd3fc">掃碼配對頁</a></p>' +
      '<div class="row"><h2>通訊審核</h2><button class="no" onclick="load()">立即更新</button></div>' +
      '<div id="ntfList"><div class="card muted">載入中…</div></div>' +
      '<h2>已連線裝置</h2>' +
      '<div id="devList"><div class="card muted">載入中…</div></div>' +
      '<script>' +
      'function esc(s){return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}' +
      'var T=new URLSearchParams(location.search).get("token")||"";' +
      'function H(extra){return Object.assign({"x-agent-token":T},extra||{});}' +
      'function stLabel(s){return s==="approved"?"已核准":s==="rejected"?"已拒絕":s==="local_pending"?"請在電腦端完成":s==="cancelled"?"已取消":s==="unavailable"?"無法審核":"待審核";}' +
      'function stCls(s){return s==="approved"?"approved":(s==="rejected"||s==="cancelled"||s==="unavailable")?"rejected":"pending";}' +
      'function decide(id,status){fetch("/api/notifications/decide",{method:"POST",headers:H({"content-type":"application/json"}),body:JSON.stringify({id:id,status:status})}).then(function(r){return r.json().then(function(j){if(!r.ok&&j&&j.error)alert(j.error);}).catch(function(){});}).then(function(){load();}).catch(function(){});}' +
      'function kick(id){if(!confirm("確定踢掉這台裝置？撤銷後要重新配對。"))return;fetch("/api/agent/devices",{method:"POST",headers:H({"content-type":"application/json"}),body:JSON.stringify({id:id})}).then(function(){load();}).catch(function(){});}' +
      'function load(){' +
      'Promise.all([fetch("/api/notifications",{cache:"no-store",headers:H()}).then(function(r){return r.json();}),fetch("/api/agent/devices",{cache:"no-store"}).then(function(r){return r.json();})]).then(function(res){' +
      'var list=Array.isArray(res[0])?res[0]:[];var devs=Array.isArray(res[1])?res[1]:[];' +
      'var pending=list.filter(function(n){return n.audit_status==="pending_audit";}).length;' +
      'document.title=(pending?"("+pending+") ":"")+"遠端管理頁 · 雙核 AI 通訊管家";' +
      'var box=document.getElementById("ntfList");' +
      'if(!list.length){box.innerHTML="<div class=\\"card muted\\">目前沒有通知</div>";}else{box.innerHTML=list.map(function(n){' +
      'var okLabel=n.kind==="dsh_approval"?"允許一次":"核准";' +
      'var btns=n.audit_status==="pending_audit"?("<div class=\\"row\\" style=\\"margin-top:8px\\"><span class=\\"muted\\">#"+esc(n.id)+" · "+esc(n.createdAt||"")+"</span><span><button class=\\"ok\\" onclick=\\"decide(\'"+esc(n.id)+"\',\'approved\')\\">"+okLabel+"</button> <button class=\\"danger\\" onclick=\\"decide(\'"+esc(n.id)+"\',\'rejected\')\\">拒絕</button></span></div>"):("<div class=\\"muted\\" style=\\"margin-top:8px\\">#"+esc(n.id)+" · 已處理 "+esc(n.decidedAt||"")+"</div>");' +
      'return "<div class=\\"card\\"><div class=\\"row\\"><b>"+esc(n.title||"通知")+"</b><span class=\\"pill "+stCls(n.audit_status)+"\\">"+stLabel(n.audit_status)+"</span></div><div style=\\"margin-top:6px;white-space:pre-wrap\\">"+esc(n.content)+"</div>"+btns+"</div>";' +
      '}).join("");}' +
      'var dbox=document.getElementById("devList");' +
      'if(!devs.length){dbox.innerHTML="<div class=\\"card muted\\">尚無已連接裝置</div>";}else{dbox.innerHTML=devs.map(function(d){' +
      'return "<div class=\\"card\\"><div class=\\"row\\"><span><span style=\\"color:"+(d.online?"#22c55e":"#64748b")+"\\">●</span> "+esc(d.name)+" <span class=\\"muted\\">"+esc(d.platform||"")+" · 上次活動 "+esc(d.lastSeenAt||"")+"</span></span><button class=\\"danger\\" onclick=\\"kick(\'"+esc(d.id)+"\')\\">踢掉</button></div></div>";' +
      '}).join("");}' +
      '}).catch(function(){document.getElementById("ntfList").innerHTML="<div class=\\"card muted\\">連不到 Agent</div>";});}' +
      'load();setInterval(load,5000);' +
      '</scr' + 'ipt></body></html>';
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', ...CORS });
    res.end(html);
  }

  async function handleQrPage(req, res) {
    if ((req.method || 'GET') !== 'GET') {
      sendJson(res, 405, { error: 'method not allowed' });
      return;
    }
    const force = ((req.url || '').split('?')[1] || '').includes('refresh=1');
    const agent = await ensureAgent();
    const pairing = await ensurePairing(force);
    const port = req.socket?.localPort;
    const lanBase = 'http://' + lanIp() + (port ? ':' + port : '');
    const localAppUrl =
      lanBase + '/app/?code=' + encodeURIComponent(pairing.code) +
      '&name=' + encodeURIComponent(agent.name || 'Habit Agent') +
      '&url=' + encodeURIComponent(lanBase);
    const connectLocal = connectString(lanBase, agent, pairing);
    const connectPublic = tunnelUrl ? connectString(tunnelUrl, agent, pairing) : '';
    const makeQr = (data) =>
      'https://api.qrserver.com/v1/create-qr-code/?size=320x320&data=' + encodeURIComponent(data);
    const qrLocal = makeQr(localAppUrl);
    const qrOther = makeQr(connectPublic || connectLocal);
    const escHtml = (s) =>
      String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const expiresAt = pairing.expiresAt;
    const publicCard = tunnelUrl
      ? '<div style="max-width:560px;margin:0 auto 18px;background:#111c32;border:1px solid #334155;border-radius:16px;padding:18px">' +
        '<div style="font-size:14px;font-weight:700;color:#cbd5e1;margin-bottom:6px">方式 2｜跨網路／用已開啟的 App 內建掃碼（公網隧道）</div>' +
        '<p style="color:#94a3b8;font-size:12px;line-height:1.5;margin:0 0 10px">只有不在同一個 Wi-Fi，或要用 App 內建掃碼跨網路時才用這個。它走公網隧道。</p>' +
        '<img id="qr" src="' + qrOther + '" width="220" height="220" alt="App 內建掃碼 QR code" style="background:#fff;padding:10px;border-radius:14px" />' +
        '<div style="margin-top:10px"><button id="cpyPublic" style="background:#0f172a;color:#94a3b8;border:1px solid #334155;font-weight:700;padding:8px 14px;border-radius:9px;font-size:12px;cursor:pointer">複製公網連結</button></div>' +
        '</div>'
      : '';
    const html =
      '<!doctype html><html><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>掃碼連接 · Habit Agent</title></head>' +
      '<body style="margin:0;background:#0f172a;color:#fff;font-family:-apple-system,Segoe UI,sans-serif;text-align:center;padding:36px 20px">' +
      '<div id="pairArea">' +
      '<h2 style="margin:0 0 6px">雙核 AI 通訊管家</h2>' +
      '<p style="color:#94a3b8;margin:0 0 18px">配對碼 5 分鐘內有效、只能用一次；同 Wi-Fi 請掃上面「方式 1」</p>' +
      '<div style="max-width:560px;margin:0 auto 18px;background:#1e293b;border:1px solid #334155;border-radius:16px;padding:18px">' +
      '<div style="font-size:16px;font-weight:700;color:#34d399;margin-bottom:6px">方式 1｜同 Wi-Fi 直接開本機 App（免公網）</div>' +
      '<p style="color:#cbd5e1;font-size:13px;line-height:1.5;margin:0 0 12px">手機／iPad 連同一個 Wi-Fi，用相機或 Safari 掃這個 QR。App 直接由這台電腦提供並自動配對，不經過公網隧道。</p>' +
      '<img id="qrLocal" src="' + qrLocal + '" width="320" height="320" alt="同 Wi-Fi 本機 App QR code" style="background:#fff;padding:10px;border-radius:14px" />' +
      '<div style="margin:10px 0 0;word-break:break-all;font-size:11px;color:#7dd3fc"><a href="' + escHtml(localAppUrl) + '" style="color:#7dd3fc">' + escHtml(localAppUrl) + '</a></div>' +
      '</div>' +
      publicCard +
      '<p style="margin:18px 0 6px;font-size:15px;color:#e2e8f0">配對碼 <b id="code" style="color:#7dd3fc;letter-spacing:2px">' + pairing.code + '</b>' +
      ' · <span id="count">--</span></p>' +
      '<p id="expired" style="display:none;color:#fbbf24;font-size:14px">配對碼已過期，請按下方按鈕重新產生</p>' +
      '<div style="margin:16px 0;display:flex;gap:10px;justify-content:center;flex-wrap:wrap">' +
      '<button id="cpyCode" style="background:#1e293b;color:#7dd3fc;border:1px solid #334155;font-weight:700;padding:11px 18px;border-radius:10px;font-size:14px;cursor:pointer">複製配對碼</button>' +
      '<button id="cpyLink" title="同 Wi-Fi 開啟本機 App 用" style="background:#1e293b;color:#7dd3fc;border:1px solid #334155;font-weight:700;padding:11px 18px;border-radius:10px;font-size:14px;cursor:pointer">複製同 Wi-Fi 連結</button>' +
      '<button onclick="location.href=\'/api/agent/qr-page?refresh=1\'" ' +
      'style="background:#06b6d4;color:#0f172a;border:0;font-weight:700;padding:11px 22px;border-radius:10px;font-size:14px;cursor:pointer">' +
      '重新產生配對碼</button></div>' +
      '<p id="toast" style="height:20px;margin:0 0 6px;color:#34d399;font-size:13px"></p>' +
      '<p style="margin:8px 0 8px;color:#94a3b8;font-size:13px">Agent：' + agent.name + ' · ID ' + agent.id + '</p>' +
      '<div style="max-width:560px;margin:0 auto;background:#1e293b;border-radius:10px;padding:12px">' +
      '<div style="font-size:12px;color:#64748b;text-align:left;margin-bottom:6px">同 Wi-Fi 連結（手動貼到手機瀏覽器，或 App 的「貼上連結」）</div>' +
      '<code style="display:block;word-break:break-all;font-size:12px;color:#7dd3fc;text-align:left">' +
      escHtml(localAppUrl) +
      '</code><div style="font-size:11px;color:#64748b;text-align:left;margin-top:8px;word-break:break-all">App 內建掃碼／公網連接串：' + escHtml(connectPublic || connectLocal) + '</div>' +
      '</div>' +
      '<p style="color:#334155;font-size:12px;margin-top:24px">Habit Agent · local server</p>' +
      '</div>' +
      '<div id="pairedDone" style="display:none;max-width:420px;margin:40px auto 0;background:#1e293b;border:1px solid #334155;border-radius:16px;padding:28px 22px;text-align:center">' +
      '<div style="width:64px;height:64px;border-radius:50%;background:#059669;display:flex;align-items:center;justify-content:center;font-size:34px;margin:0 auto 14px">✓</div>' +
      '<h2 style="margin:0 0 8px;font-size:22px">已配對成功</h2>' +
      '<p id="doneAgent" style="color:#94a3b8;margin:0 0 6px;font-size:14px"></p>' +
      '<p style="color:#64748b;margin:0 0 20px;font-size:13px">這台裝置已經連上 Agent。要配對另一台，請按下方按鈕產生新的 QR code。</p>' +
      '<button onclick="location.href=\'/api/agent/qr-page?refresh=1\'" style="background:#06b6d4;color:#0f172a;border:0;font-weight:700;padding:12px 26px;border-radius:10px;font-size:14px;cursor:pointer">配對下一台</button>' +
      '</div>' +
      '<div id="paired" style="display:none;position:fixed;inset:0;background:#0f172a;color:#fff;flex-direction:column;align-items:center;justify-content:center;padding:40px 24px;text-align:center;z-index:10">' +
      '<div style="width:96px;height:96px;border-radius:50%;background:#059669;display:flex;align-items:center;justify-content:center;font-size:52px;margin-bottom:22px">✓</div>' +
      '<h2 style="margin:0 0 10px;font-size:24px">已配對成功</h2>' +
      '<p id="pairedAgent" style="color:#94a3b8;margin:0 0 6px;font-size:14px"></p>' +
      '<p style="color:#64748b;margin:0 0 26px;font-size:13px">這台手機已經連上 Agent</p>' +
      '<button onclick="location.href=\'/api/agent/qr-page?refresh=1\'" style="background:#06b6d4;color:#0f172a;border:0;font-weight:700;padding:12px 26px;border-radius:10px;font-size:14px;cursor:pointer">配對下一台</button>' +
      '</div>' +
      '<script>' +
      '(function(){' +
      'var code=' + JSON.stringify(pairing.code) + ';' +
      'var link=' + JSON.stringify(localAppUrl) + ';' +
      'var publicLink=' + JSON.stringify(connectPublic) + ';' +
      'function toast(m){var el=document.getElementById("toast");el.textContent=m;setTimeout(function(){el.textContent="";},1600);}' +
      'function fallback(t){var ta=document.createElement("textarea");ta.value=t;ta.style.position="fixed";ta.style.opacity="0";document.body.appendChild(ta);ta.select();try{document.execCommand("copy");toast("已複製");}catch(e){toast("複製失敗，請手動選取");}document.body.removeChild(ta);}' +
      'function copy(t){if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t).then(function(){toast("已複製");}).catch(function(){fallback(t);});}else{fallback(t);}}' +
      'document.getElementById("cpyCode").onclick=function(){copy(code);};' +
      'document.getElementById("cpyLink").onclick=function(){copy(link);};' +
      'var cp=document.getElementById("cpyPublic");if(cp)cp.onclick=function(){copy(publicLink);};' +
      'var end=' + expiresAt + ';' +
      'var c=document.getElementById("count");var e=document.getElementById("expired");' +
      'function tick(){var left=Math.max(0,Math.round((end-Date.now())/1000));' +
      'c.textContent=left;if(left<=0){c.textContent=0;e.style.display="block";clearInterval(t);}}' +
      'var t=setInterval(tick,500);tick();' +
      'var pairedEl=document.getElementById("paired");var shown=false;' +
      'function checkPaired(){fetch("/api/agent/status",{cache:"no-store"}).then(function(r){return r.json();}).then(function(d){' +
      'if(d&&d.paired&&!shown){shown=true;var who=(d.name||"")+" · "+(d.agentId||"");document.getElementById("pairedAgent").textContent=who;document.getElementById("doneAgent").textContent=who;document.getElementById("pairArea").style.display="none";document.getElementById("pairedDone").style.display="block";pairedEl.style.display="flex";setTimeout(function(){pairedEl.style.display="none";},3000);}' +
      '}).catch(function(){});}' +
      'setInterval(checkPaired,2000);checkPaired();' +
      '})();' +
      '</scr' + 'ipt>' +
      '</body></html>';
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...CORS });
    res.end(html);
  }

  const routes = new Map([
    ['/api/health', handleHealth],
    ['/api/habits', handleHabits],
    ['/api/fit', handleFit],
    ['/api/settings', handleSettings],
    ['/api/agent/llm', handleAgentLlm],
    ['/api/agent/rename', handleAgentRename],
    ['/api/agent/info', handleAgentInfo],
    ['/api/agent/qr', handleAgentQr],
    ['/api/agent/status', handleAgentStatus],
    ['/api/agent/config', handleAgentConfig],
    ['/api/holidays', handleHolidays],
    ['/api/holidays/countries', handleHolidayCountries],
    ['/api/agent/devices', handleDevices],
    ['/api/agent/me', handleAgentMe],
    ['/api/agent/security', handleSecurity],
    ['/api/notifications', handleNotifications],
    ['/api/notifications/decide', handleNotifications],
    ['/api/stt', handleStt],
    ['/api/agent/admin', handleAdminPage],
    ['/api/agent/pair', handleAgentPair],
    ['/api/agent/qr-page', handleQrPage],
  ]);

  return async function handle(req, res) {
    const rawUrl = req.url || '/';
    const queryAt = rawUrl.indexOf('?');
    const pathname = queryAt >= 0 ? rawUrl.slice(0, queryAt) : rawUrl;
    const rawQuery = queryAt >= 0 ? rawUrl.slice(queryAt) : '';
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS);
      res.end();
      return;
    }
    // 本機 App 靜態檔（/app/）：公開、免 token；由同一個 server 提供，讓 App 與 API 同源。
    if (pathname === '/app') {
      res.writeHead(302, { ...CORS, location: '/app/' + rawQuery });
      res.end();
      return;
    }
    if (pathname.startsWith('/app/')) {
      await serveWebApp(req, res, pathname);
      return;
    }

    // token 校驗：主 token（agent.json）或任一已配對設備的 token
    let auth = null;
    if (!PUBLIC_PATHS.has(pathname)) {
      const agent = await ensureAgent();
      const tok = requestToken(req);
      if (tok === agent.token) {
        auth = { kind: 'agent', trusted: true };
      } else if (tok) {
        const devices = await readJson(DEVICES_FILE, []);
        const dev = devices.find((d) => d.token === tok);
        if (dev) {
          dev.lastSeenAt = new Date().toISOString();
          const uid = requestDeviceUid(req);
          if (uid && !dev.deviceUid) dev.deviceUid = uid;
          const security = await readSecurity();
          auth = { kind: 'device', deviceId: dev.id, trusted: deviceTrusted(dev, security) };
          await writeJson(DEVICES_FILE, devices);
        }
      }
      if (!auth) {
        sendJson(res, 401, { error: 'missing or invalid agent token' });
        return;
      }
      req.__agentAuth = auth;
      // 白名單開啟時，未信任的新裝置只能「連上」與查自己的等待狀態；
      // 看不到通知、習慣、裝置清單，也不能審核或改任何設定。
      if (auth.kind === 'device' && !auth.trusted) {
        const allowedForPending = new Set(['/api/health', '/api/agent/me']);
        if (!allowedForPending.has(pathname)) {
          sendJson(res, 403, {
            error: 'device_pending_trust',
            message: '此裝置尚未通過 Agent 的信任審核，請在電腦 DSH 插件頁或已信任裝置的 App 設定中核准。',
          });
          return;
        }
      }
    }

    // 帶 token 的通知讀取／審核代表「有審核介面正在在線等候」：
    // 手機 App 或電腦 DSH 的插件審核卡都算；真實 DSH 權限請求優先送給這張共用審核卡，
    // 兩邊（App／DSH 插件卡）都按得到，誰先按都算；都沒人輪詢時才 15 秒後退回原生提示。
    if (
      approvalBridge &&
      (pathname === '/api/notifications' || pathname === '/api/notifications/decide')
    ) {
      approvalBridge.notePhonePoll();
    }

    if (pathname === '/api/schedules' || pathname.startsWith('/api/schedules/')) {
      try {
        await handleSchedules(req, res);
      } catch (e) {
        sendJson(res, 500, { error: String((e && e.message) || e) });
      }
      return;
    }
    const h = routes.get(pathname);
    if (!h) {
      sendJson(res, 404, { error: 'not found', path: pathname });
      return;
    }
    try {
      await h(req, res);
    } catch (e) {
      sendJson(res, 500, { error: String((e && e.message) || e) });
    }
  };
}

// ---------- 監聽 ----------

function listenOn(server, port, host = '0.0.0.0') {
  return new Promise((resolve, reject) => {
    const onError = (e) => {
      server.off('listening', onListening);
      reject(e);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve(server.address().port);
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });
}

async function listenWithFallback(server, ports) {
  for (const p of ports) {
    try {
      return await listenOn(server, p);
    } catch (e) {
      if (e && e.code !== 'EADDRINUSE') throw e;
    }
  }
  return await listenOn(server, 0); // 全部被佔用時交給系統隨機分配
}

// ---------- 插件入口 ----------

export function apply(ctx, config) {
  const store = new HabitStore(FILE);
  const cfg = config || {};
  const ports = Array.isArray(cfg.ports) && cfg.ports.length ? cfg.ports : DEFAULT_PORTS;
  const tunnelEnabled = cfg.autoTunnel !== false;
  const namedHost = String(cfg.publicBaseUrl || '')
    .replace(/^https?:\/\//, '')
    .replace(/\/+$/, '');
  const namedToken = String(cfg.tunnelToken || '');
  const scheduleStore = new ScheduleStore(SCHEDULES_FILE);
  const approvalBridge = new ApprovalBridge({
    notificationsFile: NOTIFICATIONS_FILE,
    readJson,
    writeJson,
    log: (...args) => console.warn('[habit-agent]', ...args),
  });
  const opinionBridge = new OpinionBridge({
    notificationsFile: NOTIFICATIONS_FILE,
    readJson,
    writeJson,
    log: (...args) => console.warn('[habit-agent]', ...args),
  });
  // 上次 DSH 執行留下的 pending 已不可能再兌現，先標成取消，避免手機顯示可按的假按鈕。
  void approvalBridge.recoverStale().catch(() => {});
  void opinionBridge.recoverStale().catch(() => {});
  // 升級白名單前就在 devices.json 的舊裝置保留為已信任，避免現在使用中的手機被鎖住。
  void migrateExistingDevices().catch(() => {});

  ctx.effect(() => {
    const disposers = [];

    // ---- Tools（給 agent 用，與 HTTP API 共用同一份邏輯與資料）----
    disposers.push(
      ctx.tools.register({
        name: 'record_habit',
        description: '記錄一個習慣（星期幾、開始時間、時長、優先級）存入本地習慣庫；使用者提到新的固定作息／習慣時可主動呼叫（需要時記錄），不需等使用者明說「幫我記」。',
        parameters: {
          type: 'object',
          properties: {
            name: { type: 'string', description: '習慣名稱，例如「運動」' },
            weekday: { type: 'array', items: { type: 'integer' }, description: '星期幾（0=日..6=六），可多個' },
            startTime: { type: 'string', description: '開始時間 HH:MM（24小時制）' },
            durationMinutes: { type: 'integer', description: '持續分鐘數' },
            priority: { type: 'string', enum: ['high', 'medium', 'low'], description: '習慣優先級（高＝盡量保留、衝突時行程讓；中＝預設；低＝可犧牲）；省略預設 medium' },
          },
          required: ['name', 'weekday', 'startTime', 'durationMinutes'],
        },
        output: {
          schema: { type: 'object' },
          render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
        },
        execute: async (args) => {
          const habit = newHabit(args);
          await store.add(habit);
          return habit;
        },
      }),
    );

    disposers.push(
      ctx.tools.register({
        name: 'query_habits',
        description: '查詢所有已記錄的習慣。',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        output: {
          schema: { type: 'array' },
          render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
        },
        execute: async () => store.list(),
      }),
    );

    disposers.push(
      ctx.tools.register({
        name: 'check_fit',
        description: '檢查一個行程（title/start/end）與某習慣是否時間衝突。',
        parameters: {
          type: 'object',
          properties: {
            habitId: { type: 'string', description: '習慣 id（先用 query_habits 取得）' },
            event: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                start: { type: 'string', description: 'ISO 時間' },
                end: { type: 'string', description: 'ISO 時間' },
              },
              required: ['start', 'end'],
            },
          },
          required: ['habitId', 'event'],
        },
        output: {
          schema: { type: 'object' },
          render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
        },
        execute: async (args) => {
          const habit = await store.get(args.habitId);
          if (!habit) throw new Error('habit not found');
          return checkFit(habit, args.event);
        },
      }),
    );

    // ---- AI 詢問使用者意見／確認草稿（不是 DSH 權限放行）----
    // 建立 kind=user_opinion 的通知並等待手機回覆，回傳決定與可選 comment 給模型。
    disposers.push(
      ctx.tools.register({
        name: 'ask_user_opinion',
        description:
          '當你需要手機使用者提供意見、確認草稿、決定是否發送訊息或做取捨時使用（這不是 DSH 工具權限升級）。會建立一則「AI 需要你的意見」通知到 App 並等待回覆；使用者在 App 按「同意」或「不同意」，也可留下補充意見。若提供 options（[{label, description}]），App 改顯示選項卡片讓使用者選擇：單選時 decision 為所選 label，多選（multiSelect:true）時為 label 陣列；省略 options 則維持同意／不同意。回傳 { id, status, decision, approved, comment, decidedAt, message }；status 為 "answered" 表示取得回覆，"timeout" 表示使用者未在時限內回覆（未取得同意，請不要假裝同意），"cancelled" 表示請求被取消。title 與 content 請用繁體中文清楚說明你要問什麼，以及各選項代表什麼。',
        parameters: {
          type: 'object',
          properties: {
            title: { type: 'string', description: '通知標題（繁體中文，例如：草稿回覆請你確認）' },
            content: { type: 'string', description: '要問使用者的完整內容或草稿；請說明同意與不同意分別代表什麼' },
            options: {
              type: 'array',
              description: '可選的選項清單 [{label, description}]；提供時 App 顯示選項卡片，decision 回傳所選 label；省略則維持同意／不同意',
              items: {
                type: 'object',
                properties: {
                  label: { type: 'string', description: '選項文字（回傳給你的值）' },
                  description: { type: 'string', description: '選項的補充說明（可選）' },
                },
                required: ['label'],
              },
            },
            multiSelect: { type: 'boolean', description: '是否可多選；僅在提供 options 時有效，預設 false（單選）' },
            timeoutSeconds: {
              type: 'integer',
              description: '等待回覆的秒數，預設 300 秒，範圍 10–1800 秒',
              minimum: 10,
              maximum: 1800,
            },
          },
          required: ['title', 'content'],
          additionalProperties: false,
        },
        output: {
          schema: { type: 'object' },
          render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
        },
        execute: async (args) => {
          const raw = args && args.timeoutSeconds !== undefined ? Number(args.timeoutSeconds) : NaN;
          const seconds = Number.isFinite(raw) ? Math.min(1800, Math.max(10, Math.round(raw))) : 300;
          return opinionBridge.ask({
            title: args && args.title,
            content: args && args.content,
            options: args && args.options,
            multiSelect: args && args.multiSelect === true,
            timeoutMs: seconds * 1000,
          });
        },
      }),
    );

    // ---- 真正的 DSH 權限審核（approval/request waterfall）----
    // prepend 讓我們先於 DSH 內建的瀏覽器審核橋接器看到請求：
    // 手機在線時由手機優先，並在手機不再回應時退回電腦端 DSH 原生提示。
    disposers.push(
      ctx.on(
        'approval/request',
        (req, next) => approvalBridge.handleRequest(req, next),
        { prepend: true },
      ),
    );

    // ---- 獨立 HTTP server（免 DSH 認證）----
    const server = createServer(createApiHandler(store, {
      approvalBridge,
      opinionBridge,
      schedules: scheduleStore,
      // DSH 的語音轉文字服務（若此版本沒有則回 503，不影響其他功能）。
      // 注意：插件未宣告 inject 時直接讀 ctx.speechToText 會丟 AccessError，要用 ctx.get() 無需 inject 的反射讀取。
      getSpeechToText: () => {
        try {
          if (ctx && typeof ctx.get === 'function') {
            const s = ctx.get('speechToText');
            if (s) return s;
          }
        } catch {}
        try {
          const root = ctx && ctx.root;
          if (root && typeof root.get === 'function') return root.get('speechToText') || null;
        } catch {}
        return null;
      },
    }));
    let localProxy = null;
    let closed = false;

    (async () => {
      const port = await listenWithFallback(server, ports);
      if (closed) {
        server.close();
        return;
      }
      const ip = lanIp();
      const info = {
        port,
        lanIp: ip,
        localBase: 'http://127.0.0.1:' + port,
        lanBase: 'http://' + ip + ':' + port,
        startedAt: new Date().toISOString(),
      };
      await writeJson(SERVER_FILE, info);
      console.log(
        `[habit-agent] HTTP API listening on http://127.0.0.1:${port} (LAN: http://${ip}:${port})`,
      );
      // 只綁 127.0.0.1 的 DSH 插件專用代理：client.js 的審核卡與設定頁靠它帶著主 token 呼叫主 server。
      // 這個 port 不會被 cloudflared 公開，遠端裝置無法透過 tunnel 呼叫。
      localProxy = createServer(async (req, res) => {
        const localCors = {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': 'content-type',
          'access-control-allow-methods': 'GET, POST, OPTIONS',
        };
        const sendLocal = (status, data) => {
          res.writeHead(status, { ...localCors, 'content-type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify(data));
        };
        if (req.method === 'OPTIONS') {
          res.writeHead(204, localCors);
          res.end();
          return;
        }
        const rawUrl = req.url || '/';
        const rawPath = rawUrl.split('?')[0];
        if (rawPath === '/api/local/ping') {
          sendLocal(200, { ok: true });
          return;
        }
        if (!rawPath.startsWith('/api/local/')) {
          sendLocal(404, { error: 'not found' });
          return;
        }
        const targetPath = rawUrl.replace(/^\/api\/local/, '/api');
        try {
          const agent = await ensureAgent();
          const method = req.method || 'GET';
          const body = ['POST', 'PUT', 'PATCH'].includes(method) ? await readBody(req) : undefined;
          const upstream = await fetch(`http://127.0.0.1:${port}${targetPath}`, {
            method,
            headers: {
              'x-agent-token': agent.token,
              ...(body !== undefined
                ? { 'content-type': req.headers['content-type'] || 'application/json' }
                : {}),
            },
            ...(body !== undefined ? { body } : {}),
          });
          const text = await upstream.text();
          res.writeHead(upstream.status, {
            ...localCors,
            'content-type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
          });
          res.end(text);
        } catch (e) {
          sendLocal(502, { error: String((e && e.message) || e) });
        }
      });
      for (const candidate of [8766, 8767, 8768, 8769]) {
        try {
          await listenOn(localProxy, candidate, '127.0.0.1');
          console.log(
            `[habit-agent] local DSH review proxy listening on http://127.0.0.1:${candidate}`,
          );
          break;
        } catch (e) {
          if (!e || e.code !== 'EADDRINUSE') {
            console.warn('[habit-agent] local proxy listen failed:', e && e.message);
          }
        }
      }
      const saved = await readJson(CONFIG_FILE, null);
      const eff = saved && typeof saved === 'object' ? saved : null;
      const tEnabled = eff ? eff.autoTunnel !== false : tunnelEnabled;
      const tHost = eff ? String(eff.publicBaseUrl || '') : namedHost;
      const tToken = eff ? String(eff.tunnelToken || '') : namedToken;
      if (tEnabled) {
        startTunnel(port, {
          mode: tHost && tToken ? 'named' : 'quick',
          hostname: tHost,
          token: tToken,
        });
      }
    })().catch((e) => console.error('[habit-agent] failed to start HTTP server:', e));
    return () => {
      closed = true;
      stopTunnel();
      approvalBridge.dispose();
      opinionBridge.dispose();
      for (const d of disposers) {
        try {
          d();
        } catch {
          /* ignore */
        }
      }
      try {
        server.close();
      } catch {
        /* ignore */
      }
      try {
        localProxy?.close();
      } catch {
        /* ignore */
      }
    };
  });

  console.log('[habit-agent] loaded');
}
