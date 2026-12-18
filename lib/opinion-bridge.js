// AI 需要「使用者的意見／確認」時，送到手機 App 並等待回覆。
// 這不是 DSH 的工具權限放行；回覆只代表使用者對 AI 問題的意見（可附補充文字），
// 由發起詢問的 DSH 工具直接取回，不會兌現任何 allowed-once 權限。
import { randomUUID } from 'node:crypto';

export const DEFAULT_OPINION_TIMEOUT_MS = 5 * 60 * 1000;
export const MIN_OPINION_TIMEOUT_MS = 10 * 1000;
export const MAX_OPINION_TIMEOUT_MS = 30 * 60 * 1000;
const MAX_COMMENT_CHARS = 1000;
const MAX_OPTIONS = 20;
const MAX_OPTION_LABEL_CHARS = 80;
const MAX_OPTION_DESC_CHARS = 300;

function sliceChars(text, max) {
  return [...String(text ?? '')].slice(0, max).join('');
}

// 正規化選項清單：[{ label, description }]；label 不可空白、重複，超過上限的丟棄。
// 沒有任何有效選項時回傳 []，呼叫端據此維持原本「同意／不同意」流程。
export function normalizeOptions(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    if (out.length >= MAX_OPTIONS) break;
    const label = sliceChars(String((item && item.label) ?? '').trim(), MAX_OPTION_LABEL_CHARS);
    if (!label || seen.has(label)) continue;
    seen.add(label);
    const description = sliceChars(String((item && item.description) ?? '').trim(), MAX_OPTION_DESC_CHARS);
    out.push(description ? { label, description } : { label });
  }
  return out;
}

export class OpinionBridge {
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
    this.log = options.log || (() => {});
    this.pending = new Map();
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

  /** DSH 重啟時，舊的意見詢問已不可能回到原本等待中的工具，標成取消避免假按鈕。 */
  async recoverStale() {
    const list = await this.readJson(this.file, []);
    if (!Array.isArray(list)) return 0;
    let changed = 0;
    const nowIso = new Date(this.now()).toISOString();
    for (const item of list) {
      if (
        item &&
        item.kind === 'user_opinion' &&
        (item.audit_status === 'pending_audit' || item.audit_status === 'local_pending')
      ) {
        item.audit_status = 'cancelled';
        item.decidedAt = nowIso;
        item.decidedBy = 'system';
        item.decisionOutcome = 'cancelled';
        item.statusNote = 'DSH 已重新啟動，原本的意見請求已失效';
        changed++;
      }
    }
    if (changed) await this.writeJson(this.file, list);
    return changed;
  }

  /**
   * 建立一則 user_opinion 通知並等待手機回覆。
   * 有 options 時為選項卡片（multiSelect 預設 false 單選），decision 回傳所選 label（或 label 陣列）；
   * 沒有 options 時維持原本 approved/rejected 的同意／不同意流程。
   * @returns {Promise<{id:string,status:'answered'|'timeout'|'cancelled'|'error',decision?:string|string[],selected?:string|string[],approved:boolean|null,comment:string,decidedAt?:string,message:string}>}
   */
  async ask(options = {}) {
    const title = sliceChars(String(options.title ?? '').trim(), 80) || 'AI 想聽你的意見';
    const content = sliceChars(String(options.content ?? '').trim(), 2000);
    if (!content) throw new Error('content is required');
    const choices = normalizeOptions(options.options);
    const multiSelect = choices.length > 0 && options.multiSelect === true;
    const rawTimeout = Number(options.timeoutMs);
    const timeoutMs = Number.isFinite(rawTimeout)
      ? Math.min(MAX_OPINION_TIMEOUT_MS, Math.max(10, rawTimeout))
      : DEFAULT_OPINION_TIMEOUT_MS;
    const now = this.now();
    const id = 'ask-' + randomUUID();
    const item = {
      id,
      title,
      content,
      source: 'agent-ask',
      kind: 'user_opinion',
      audit_status: 'pending_audit',
      createdAt: new Date(now).toISOString(),
      ...(choices.length ? { options: choices, multiSelect } : {}),
    };
    let resolveResult;
    const result = new Promise((resolve) => {
      resolveResult = resolve;
    });
    const pending = {
      id,
      state: 'waiting',
      createdAt: now,
      resolve: resolveResult,
      timer: null,
      options: choices,
      multiSelect,
    };
    this.pending.set(id, pending);
    try {
      await this.addItem(item);
    } catch (error) {
      this.log('persist opinion notification failed:', error);
      this.pending.delete(id);
      return {
        id,
        status: 'error',
        approved: null,
        comment: '',
        message: '無法寫入通知檔，使用者沒有收到這次意見請求。',
      };
    }
    if (pending.state !== 'waiting') return result;
    pending.timer = this.setTimeout(() => {
      void this._expire(pending);
    }, timeoutMs);
    if (pending.timer && typeof pending.timer.unref === 'function') pending.timer.unref();
    return result;
  }

  async _expire(pending) {
    if (pending.state !== 'waiting') return;
    pending.state = 'expired';
    this.pending.delete(pending.id);
    const nowIso = new Date(this.now()).toISOString();
    if (pending.timer) this.clearTimeout(pending.timer);
    try {
      await this.updateItem(pending.id, {
        audit_status: 'expired',
        decidedAt: nowIso,
        decidedBy: 'system',
        decisionOutcome: 'timeout',
        statusNote: '使用者未在時限內回覆，AI 已繼續',
      });
    } catch {
      /* 即使寫檔失敗，也要讓等待中的工具結束 */
    }
    pending.resolve({
      id: pending.id,
      status: 'timeout',
      approved: null,
      comment: '',
      decidedAt: nowIso,
      message: '使用者在時限內未回覆，未取得意見；請不要假裝使用者同意了。',
    });
  }

  /**
   * App 送出使用者的意見回覆。只對仍在等待中的 user_opinion 有效。
   * 一般詢問：status 為 'approved'／'rejected'。
   * 選項詢問（ask 時有 options）：第四個參數 selection 傳所選 label（多選傳 label 陣列），
   * 必須是通知 options 裡的 label，且單選只能選一個；不合法時回 400 且不消耗這次詢問。
   * @returns {{handled:false}|{handled:true,status:number,item?:object,error?:string,comment?:string,decision?:string|string[],selected?:string|string[],alreadyDecided?:boolean}}
   */
  async decide(id, status, comment = '', selection) {
    if (status !== 'approved' && status !== 'rejected') return { handled: false };
    const text = sliceChars(String(comment ?? '').trim(), MAX_COMMENT_CHARS);
    const pending = this.pending.get(id);
    if (pending && pending.state === 'waiting') {
      const choices = pending.options || [];
      let decision;
      let approved;
      let outcome;
      let statusNote;
      let answer;
      if (choices.length) {
        const labels = choices.map((o) => o.label);
        const raw = Array.isArray(selection) ? selection : selection === undefined || selection === null || selection === '' ? [] : [selection];
        const picked = [];
        for (const value of raw) {
          if (typeof value !== 'string' || !labels.includes(value)) {
            return { handled: true, status: 400, error: 'selected 必須是此詢問 options 裡的 label' };
          }
          if (!picked.includes(value)) picked.push(value);
        }
        if (!picked.length) {
          return { handled: true, status: 400, error: '此詢問需要選擇選項，請在 selected 帶入所選 label' };
        }
        if (!pending.multiSelect && picked.length > 1) {
          return { handled: true, status: 400, error: '此詢問為單選，selected 只能帶一個 label' };
        }
        answer = pending.multiSelect ? picked : picked[0];
        decision = answer;
        approved = true;
        outcome = 'answered';
        statusNote = '已回覆：' + (Array.isArray(answer) ? answer.join('、') : answer);
      } else {
        decision = status;
        approved = status === 'approved';
        outcome = approved ? 'agreed' : 'disagreed';
        statusNote = approved ? '已回覆：同意' : '已回覆：不同意';
      }
      pending.state = 'answered';
      this.pending.delete(id);
      if (pending.timer) this.clearTimeout(pending.timer);
      const nowIso = new Date(this.now()).toISOString();
      const patch = {
        audit_status: status,
        decidedAt: nowIso,
        decidedBy: 'phone',
        decisionOutcome: outcome,
        statusNote,
        ...(choices.length ? { decision: answer, selected: answer } : {}),
        ...(text ? { comment: text } : {}),
      };
      let item = null;
      try {
        item = await this.updateItem(id, patch);
      } catch {
        /* 即使寫檔失敗，等待中的工具仍可收到這次回覆 */
      }
      pending.resolve({
        id,
        status: 'answered',
        decision,
        ...(choices.length ? { selected: answer } : {}),
        approved,
        comment: text,
        decidedAt: nowIso,
        message: choices.length
          ? `使用者已選擇：${Array.isArray(answer) ? answer.join('、') : answer}`
          : approved
            ? '使用者回覆同意。'
            : '使用者回覆不同意。',
      });
      return { handled: true, status: 200, item, comment: text, ...(choices.length ? { decision: answer, selected: answer } : {}) };
    }

    const list = await this.readJson(this.file, []);
    const item = Array.isArray(list) ? list.find((n) => n && n.id === id) : null;
    if (pending && pending.state === 'expired') {
      return {
        handled: true,
        status: 409,
        error: '此意見請求已逾時，AI 已經繼續；若仍需要你的意見，請重新詢問。',
        item,
      };
    }
    if (item && item.kind === 'user_opinion') {
      if (item.audit_status === 'pending_audit') {
        return {
          handled: true,
          status: 409,
          error: '此意見請求目前不在等待中，可能已失效；請確認 AI 是否仍在等待。',
          item,
        };
      }
      if (item.audit_status === 'expired') {
        return {
          handled: true,
          status: 409,
          error: '此意見請求已逾時，AI 已經繼續；若仍需要你的意見，請重新詢問。',
          item,
        };
      }
      return { handled: true, status: 200, item, alreadyDecided: true };
    }
    return { handled: false };
  }

  /** 插件卸載／重載時，等待中的意見詢問一律以取消結束，不讓工具永久卡住。 */
  dispose() {
    const nowIso = new Date(this.now()).toISOString();
    for (const pending of [...this.pending.values()]) {
      if (pending.state !== 'waiting') continue;
      pending.state = 'done';
      this.pending.delete(pending.id);
      if (pending.timer) this.clearTimeout(pending.timer);
      pending.resolve({
        id: pending.id,
        status: 'cancelled',
        approved: null,
        comment: '',
        decidedAt: nowIso,
        message: '插件已重新載入，這次意見請求已取消，AI 沒有收到使用者的回覆。',
      });
      void this.updateItem(pending.id, {
        audit_status: 'cancelled',
        decidedAt: nowIso,
        decidedBy: 'system',
        decisionOutcome: 'cancelled',
        statusNote: '插件已重新載入，原本的意見請求已失效',
      }).catch(() => {});
    }
    this.pending.clear();
  }
}
