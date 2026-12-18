// 把 DSH 真正的 approval/request 橋接到手機 App 的審核中心。
// 手機在線時（最近有輪詢 /api/notifications）才由手機優先審核；
// 手機不在線或停止輪詢時，立刻／很快退回 DSH 原本的電腦端審核提示。
import { randomUUID } from 'node:crypto';

export const DEFAULT_POLL_WINDOW_MS = 15000;
export const DEFAULT_MAX_WAIT_MS = 120000;
export const DEFAULT_CHECK_INTERVAL_MS = 3000;

const OUTCOMES = new Set(['allowed-once', 'rejected', 'cancelled', 'unavailable']);
const MODE_LABELS = {
  'read-only': '唯讀',
  'workspace-write': '工作區寫入',
  'danger-full-access': '完全存取',
};
const TOOL_LABELS = {
  pwsh: '執行 PowerShell 命令',
  bash: '執行 Shell 命令',
  write: '寫入檔案',
  edit: '編輯檔案',
  'apply-patch': '套用檔案修補',
  apply_patch: '套用檔案修補',
  'str-replace-editor': '編輯檔案',
  read: '讀取檔案',
};

function sliceChars(text, max) {
  return [...String(text ?? '')].slice(0, max).join('');
}

function normalizeOutcome(value) {
  return OUTCOMES.has(value) ? value : 'unavailable';
}

function toolLabel(name) {
  return TOOL_LABELS[name] || `使用 ${name || '工具'}`;
}

function localizedDisplay(display) {
  if (!display || typeof display !== 'object') return '';
  return String(display.zh || display['zh-CN'] || display['zh-TW'] || display.en || '').trim();
}

function parseEscalation(reason) {
  const m = /^escalate sandbox to ([^\s:]+)/.exec(String(reason || ''));
  return m ? { requestedMode: m[1] } : null;
}

function justificationFrom(text) {
  const m = /(?:权限|權限)[：:]\s*([\s\S]+)$/.exec(String(text || ''))
    || /permissions:\s*([\s\S]+)$/i.exec(String(text || ''));
  return m ? m[1].trim() : '';
}

function findToolCall(agent, callId) {
  if (!agent || !callId) return null;
  const session = agent.session;
  if (!session) return null;
  const readers = [session.snapshotEvents, session.ownEvents];
  for (const read of readers) {
    if (typeof read !== 'function') continue;
    try {
      const events = read.call(session);
      if (!Array.isArray(events)) continue;
      for (let i = events.length - 1; i >= 0; i--) {
        const event = events[i];
        if (event && event.type === 'tool/call' && event.data && event.data.callId === callId) {
          return event.data;
        }
      }
    } catch {
      /* 讀不到工具呼叫時只顯示工具名稱，不影響審核 */
    }
  }
  return null;
}

function summarizeToolCall(toolName, args, cwd) {
  if (!args || typeof args !== 'object') return '';
  const lines = [];
  const command = args.command ?? args.cmd ?? args.script;
  if (typeof command === 'string' && command.trim()) {
    lines.push('命令：' + sliceChars(command.trim(), 600));
    if (typeof args.workdir === 'string' && args.workdir.trim()) {
      lines.push('工作目錄：' + sliceChars(args.workdir.trim(), 240));
    }
    return sliceChars(lines.join('\n'), 900);
  }
  const file = args.file_path ?? args.path ?? args.target_file ?? (typeof args.file === 'string' ? args.file : null);
  if (typeof file === 'string' && file.trim()) {
    lines.push('檔案：' + sliceChars(file.trim(), 400));
    if (cwd) lines.push('工作區：' + sliceChars(cwd, 300));
    return sliceChars(lines.join('\n'), 900);
  }
  if (args.patch || args.input || args.diff) {
    return '（這次會修改檔案內容，請在電腦端 DSH 查看完整差異）';
  }
  try {
    const brief = JSON.stringify(args);
    if (brief && brief !== '{}') lines.push('參數：' + sliceChars(brief, 500));
  } catch {
    /* ignore */
  }
  return sliceChars(lines.join('\n'), 900);
}

/**
 * 把 DSH 的 ApprovalRequest 轉成 App 可顯示的審核通知。
 * 注意：DSH 的 approval/request 只帶工具名稱、callId、原因與本地化說明；
 * 實際命令／檔案路徑會從同一 session 的 tool/call 事件補上，方便手機判斷。
 */
export function buildApprovalNotification(req, now = Date.now()) {
  const session = req?.agent?.session;
  const toolName = String(req?.toolName || 'tool');
  const label = toolLabel(toolName);
  const call = findToolCall(req?.agent, req?.callId);
  let args = null;
  if (call && typeof call.arguments === 'string' && call.arguments.trim()) {
    try {
      args = JSON.parse(call.arguments);
    } catch {
      args = null;
    }
  }
  const cwd = String(session?.header?.cwd || '');
  const details = summarizeToolCall(toolName, args, cwd);
  const reason = String(req?.reason || '').trim();
  const display = localizedDisplay(req?.displayReason);
  const escalation = parseEscalation(reason);
  const parts = [];
  let justification = '';

  if (escalation) {
    justification = justificationFrom(display);
    if (!justification && reason) {
      const idx = reason.indexOf(': ');
      justification = (idx >= 0 ? reason.slice(idx + 2) : reason).trim();
    }
    const mode = escalation.requestedMode;
    parts.push(`AI 想在這次操作（${label}）使用「${MODE_LABELS[mode] || mode}」權限。`);
    if (justification) parts.push('理由：' + justification);
  } else {
    parts.push(display || reason || 'DSH 需要你核准這次操作。');
  }
  if (details) parts.push(details);

  return {
    id: 'dsh-' + randomUUID(),
    title: (escalation ? 'DSH 權限請求：' : 'DSH 需要你的核准：') + label,
    content: sliceChars(parts.join('\n\n'), 3000),
    source: 'dsh-approval',
    kind: 'dsh_approval',
    audit_status: 'pending_audit',
    createdAt: new Date(now).toISOString(),
    toolName,
    toolLabel: label,
    sessionId: String(session?.id || req?.agent?.id || ''),
    cwd,
    callId: req?.callId || null,
    reason: sliceChars(reason, 1200),
    requestedMode: escalation?.requestedMode || null,
    details,
  };
}

export class ApprovalBridge {
  constructor(options = {}) {
    if (typeof options.notificationsFile !== 'string' || !options.notificationsFile) {
      throw new Error('notificationsFile is required');
    }
    this.file = options.notificationsFile;
    this.readJson = options.readJson;
    this.writeJson = options.writeJson;
    this.now = options.now || (() => Date.now());
    this.setTimeout = options.setTimeout || setTimeout;
    this.clearTimeout = options.clearTimeout || clearTimeout;
    this.pollWindowMs = options.pollWindowMs ?? DEFAULT_POLL_WINDOW_MS;
    this.maxWaitMs = options.maxWaitMs ?? DEFAULT_MAX_WAIT_MS;
    this.checkIntervalMs = options.checkIntervalMs ?? DEFAULT_CHECK_INTERVAL_MS;
    this.log = options.log || (() => {});
    this.pending = new Map();
    this.lastPhonePollAt = 0;
  }

  /** App 每次帶 token 讀取通知或送出審核時呼叫，代表手機端在線。 */
  notePhonePoll() {
    this.lastPhonePollAt = this.now();
  }

  isPhoneActive() {
    return this.lastPhonePollAt > 0 && this.now() - this.lastPhonePollAt <= this.pollWindowMs;
  }

  async addItem(item) {
    const list = await this.readJson(this.file, []);
    const rows = Array.isArray(list) ? list : [];
    rows.unshift(item);
    await this.writeJson(this.file, rows);
    return item;
  }

  async updateItem(id, patch) {
    const list = await this.readJson(this.file, []);
    if (!Array.isArray(list)) return null;
    const item = list.find((n) => n && n.id === id);
    if (!item) return null;
    Object.assign(item, patch);
    await this.writeJson(this.file, list);
    return item;
  }

  /** DSH 重新啟動時，舊的待審核請求已不可能再放行，標成已取消以免手機一直顯示可按。 */
  async recoverStale() {
    const list = await this.readJson(this.file, []);
    if (!Array.isArray(list)) return 0;
    let changed = 0;
    const nowIso = new Date(this.now()).toISOString();
    for (const item of list) {
      if (
        item &&
        item.kind === 'dsh_approval' &&
        (item.audit_status === 'pending_audit' || item.audit_status === 'local_pending')
      ) {
        item.audit_status = 'cancelled';
        item.decidedAt = nowIso;
        item.decidedBy = 'system';
        item.decisionOutcome = 'cancelled';
        item.statusNote = 'DSH 已重新啟動，原本的權限請求已失效';
        changed++;
      }
    }
    if (changed) await this.writeJson(this.file, list);
    return changed;
  }

  /**
   * 掛在 DSH 的 approval/request waterfall 上（prepend）。
   * 手機在線：送手機並等待；手機在線但沒人回：改成電腦端 DSH 本地提示。
   * 手機不在線：原樣交給下一個 answerer（DSH 內建的電腦端審核 UI）。
   */
  handleRequest(req, next) {
    if (!req || !req.agent || typeof next !== 'function') return next();
    if (req.signal && req.signal.aborted) return next();
    if (!this.isPhoneActive()) return next();
    return this._waitRemote(req, next);
  }

  async _waitRemote(req, next) {
    let item;
    try {
      item = buildApprovalNotification(req, this.now());
    } catch (error) {
      this.log('build approval notification failed:', error);
      return next();
    }
    let resolveResult;
    const result = new Promise((resolve) => {
      resolveResult = resolve;
    });
    const pending = {
      id: item.id,
      state: 'remote_wait',
      createdAt: this.now(),
      req,
      next,
      timers: [],
      resolve: resolveResult,
    };
    this.pending.set(item.id, pending);
    try {
      await this.addItem(item);
    } catch (error) {
      this.log('persist approval notification failed:', error);
      this.pending.delete(item.id);
      return next();
    }

    pending.cleanup = () => {
      for (const timer of pending.timers) this.clearTimeout(timer);
      pending.timers.length = 0;
      if (pending.onAbort) {
        try {
          req.signal?.removeEventListener('abort', pending.onAbort);
        } catch {
          /* ignore */
        }
      }
    };

    const onAbort = () => {
      if (this._settle(pending, 'cancelled', {
        audit_status: 'cancelled',
        decidedAt: new Date(this.now()).toISOString(),
        decidedBy: 'system',
        decisionOutcome: 'cancelled',
        statusNote: 'AI 已取消或工作已中止',
      })) {
        pending.next = null;
      }
    };
    if (req.signal) {
      req.signal.addEventListener('abort', onAbort, { once: true });
      pending.onAbort = onAbort;
    }

    const tick = () => {
      if (pending.state !== 'remote_wait') return;
      const now = this.now();
      if (req.signal && req.signal.aborted) {
        onAbort();
        return;
      }
      // 手機 App 不再輪詢（被關掉、手機休眠）→ 不要讓 AI 一直卡著，退回電腦端提示。
      if (now - this.lastPhonePollAt > this.pollWindowMs) {
        void this._fallbackToLocal(pending);
        return;
      }
      if (now - pending.createdAt > this.maxWaitMs) {
        void this._fallbackToLocal(pending);
        return;
      }
      const timer = this.setTimeout(tick, this.checkIntervalMs);
      if (timer && typeof timer.unref === 'function') timer.unref();
      pending.timers.push(timer);
    };
    const first = this.setTimeout(
      tick,
      Math.min(this.checkIntervalMs, Math.max(50, this.pollWindowMs)),
    );
    if (first && typeof first.unref === 'function') first.unref();
    pending.timers.push(first);

    if (req.signal && req.signal.aborted) {
      onAbort();
      return result;
    }
    return result;
  }

  _settle(pending, outcome, patch) {
    if (!pending || (pending.state !== 'remote_wait' && pending.state !== 'local_wait')) {
      return false;
    }
    pending.state = 'done';
    this.pending.delete(pending.id);
    try {
      pending.cleanup?.();
    } catch {
      /* ignore */
    }
    pending.resolve(normalizeOutcome(outcome));
    if (patch) void this.updateItem(pending.id, patch).catch(() => {});
    return true;
  }

  async _fallbackToLocal(pending) {
    if (pending.state !== 'remote_wait') return;
    pending.state = 'local_wait';
    for (const timer of pending.timers) this.clearTimeout(timer);
    pending.timers.length = 0;
    await this.updateItem(pending.id, {
      audit_status: 'local_pending',
      statusNote: '手機未即時回應，已改由電腦端 DSH 提示審核',
      decidedBy: 'local',
    }).catch(() => {});
    if (pending.state !== 'local_wait') return;

    let outcome = 'unavailable';
    try {
      outcome = normalizeOutcome(await pending.next());
    } catch (error) {
      this.log('local approval prompt failed:', error);
      outcome = 'unavailable';
    }
    if (pending.state !== 'local_wait') return;
    const auditStatus =
      outcome === 'allowed-once'
        ? 'approved'
        : outcome === 'rejected'
          ? 'rejected'
          : outcome === 'cancelled'
            ? 'cancelled'
            : 'unavailable';
    // 先把「電腦端已處理」寫進通知檔，再讓 DSH 的 waterfall 拿到結果，
    // 如此 App 下一次輪詢 / 測試 await 後都不會還看到舊的待審核狀態。
    await this.updateItem(pending.id, {
      audit_status: auditStatus,
      decidedAt: new Date(this.now()).toISOString(),
      decidedBy: 'local',
      decisionOutcome: outcome,
      statusNote:
        outcome === 'unavailable'
          ? '電腦端沒有可用的審核介面'
          : outcome === 'cancelled'
            ? '電腦端審核已取消'
            : '已於電腦端完成審核',
    }).catch(() => {});
    if (pending.state !== 'local_wait') return;
    this._settle(pending, outcome, null);
  }

  /**
   * App 送出核准／拒絕。只對仍在 remote_wait 的 DSH 權限請求有效；
   * 已改由電腦端處理或已結案時回傳 conflict，不讓手機的按鈕偷偷放行。
   */
  async decide(id, status) {
    if (status !== 'approved' && status !== 'rejected') return { handled: false };
    const pending = this.pending.get(id);
    if (pending && pending.state === 'remote_wait') {
      const outcome = status === 'approved' ? 'allowed-once' : 'rejected';
      const patch = {
        audit_status: status,
        decidedAt: new Date(this.now()).toISOString(),
        decidedBy: 'phone',
        decisionOutcome: outcome,
        statusNote: status === 'approved' ? '已允許這一次操作' : '已拒絕，AI 不會執行',
      };
      pending.state = 'done';
      this.pending.delete(id);
      try {
        pending.cleanup?.();
      } catch {
        /* ignore */
      }
      pending.resolve(outcome);
      let item = null;
      try {
        item = await this.updateItem(id, patch);
      } catch {
        /* 即使寫檔失敗，已送出的 DSH 決定仍然有效 */
      }
      return { handled: true, status: 200, item, outcome };
    }

    const list = await this.readJson(this.file, []);
    const item = Array.isArray(list) ? list.find((n) => n && n.id === id) : null;
    if (pending && pending.state === 'local_wait') {
      return {
        handled: true,
        status: 409,
        error: '此 DSH 權限請求已改由電腦端處理，請在電腦上的 DSH 提示中操作。',
        item,
      };
    }
    if (item && item.kind === 'dsh_approval') {
      if (item.audit_status === 'pending_audit' || item.audit_status === 'local_pending') {
        return {
          handled: true,
          status: 409,
          error: '此 DSH 權限請求目前不在手機端等待中，請在電腦上的 DSH 提示中操作，或重新整理。',
          item,
        };
      }
      return { handled: true, status: 200, item, alreadyDecided: true };
    }
    return { handled: false };
  }

  /** 插件卸載時，所有等待中的手機審核都將失效，讓 DSH 的 waterfall 不會永久卡住。 */
  dispose() {
    const nowIso = new Date(this.now()).toISOString();
    for (const pending of [...this.pending.values()]) {
      if (pending.state !== 'remote_wait' && pending.state !== 'local_wait') continue;
      pending.state = 'done';
      this.pending.delete(pending.id);
      try {
        pending.cleanup?.();
      } catch {
        /* ignore */
      }
      pending.resolve('cancelled');
      void this.updateItem(pending.id, {
        audit_status: 'cancelled',
        decidedAt: nowIso,
        decidedBy: 'system',
        decisionOutcome: 'cancelled',
        statusNote: '插件已重新載入，原本的權限請求已失效',
      }).catch(() => {});
    }
    this.pending.clear();
  }
}
