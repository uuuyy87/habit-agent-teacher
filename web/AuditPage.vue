<template>
  <div class="space-y-6 pb-24">
    <div class="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 class="text-2xl font-bold text-white">審核與通知中心</h1>
        <p class="text-slate-300 font-normal">處理 DSH 的權限請求（允許一次／拒絕），以及 AI 需要你意見或請你確認草稿的詢問（同意／不同意，可補充意見）。</p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          class="bg-cyan-500 hover:bg-cyan-600 text-slate-950 rounded-lg font-bold px-4 py-2 flex items-center gap-2"
          @click="loadNotifications()"
        >
          <span>重新整理</span>
        </button>
      </div>
    </div>

    <div v-if="isLoading" class="space-y-4">
      <div v-for="i in 3" :key="i" class="bg-slate-900 border-slate-800 rounded-xl shadow-lg shadow-cyan-950/20 p-5 animate-pulse space-y-3">
        <div class="h-5 bg-slate-800 rounded w-1/3"></div>
        <div class="h-4 bg-slate-800 rounded w-full"></div>
        <div class="flex gap-2 pt-2">
          <div class="h-9 bg-slate-800 rounded w-24"></div>
          <div class="h-9 bg-slate-800 rounded w-24"></div>
        </div>
      </div>
    </div>

    <div v-else-if="errorMessage" class="bg-rose-950/40 border border-rose-800/60 text-rose-200 rounded-xl p-5 text-center space-y-3">
      <p class="font-bold">載入發生錯誤</p>
      <p class="text-sm">{{ errorMessage }}</p>
      <button type="button" class="bg-rose-600 hover:bg-rose-500 text-white rounded-lg px-4 py-2 font-bold" @click="loadNotifications()">
        重新載入
      </button>
    </div>

    <div v-else-if="notifications.length === 0" class="bg-slate-900 border-slate-800 rounded-xl shadow-lg shadow-cyan-950/20 p-8 text-center space-y-4">
      <div class="text-4xl">📭</div>
      <p class="text-lg font-bold text-white">目前沒有待審核的請求</p>
      <p class="text-slate-300 font-normal">DSH 需要權限，或 AI 想問你意見、請你確認草稿時，會在這裡出現通知。</p>
    </div>

    <div v-else class="space-y-4">
      <div 
        v-for="item in notifications" 
        :key="item.notification_id"
        :id="'audit-' + item.notification_id"
        class="bg-slate-900 border-slate-800 rounded-xl shadow-lg shadow-cyan-950/20 p-5 space-y-4 transition-all"
        :class="focusId && focusId === String(item.notification_id) ? 'ring-2 ring-amber-400' : ''"
      >
        <div class="flex items-start justify-between gap-3">
          <div class="space-y-1 min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-xs px-2 py-0.5 rounded font-bold" :class="getStatusBadgeClass(item.audit_status)">
                {{ getStatusLabel(item.audit_status, item) }}
              </span>
              <span v-if="item.kind === 'dsh_approval'" class="text-[10px] px-2 py-0.5 rounded bg-indigo-900/60 text-indigo-300 font-bold">DSH 權限請求</span>
              <span v-if="item.kind === 'user_opinion'" class="text-[10px] px-2 py-0.5 rounded bg-violet-900/60 text-violet-300 font-bold">AI 意見詢問</span>
              <span class="text-slate-300 font-normal text-xs">ID: #{{ item.notification_id }}</span>
              <span v-if="item.remote" class="text-[10px] px-2 py-0.5 rounded bg-cyan-900/60 text-cyan-300 font-bold">來自 PC Agent</span>
              <button
                type="button"
                class="text-[11px] px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 font-bold focus:ring-2 focus:ring-cyan-400"
                @click="jumpToChat(item)"
              >
                ↩ 跳到聊天室對應訊息
              </button>
            </div>
            <p class="text-white font-bold text-base mt-1 leading-relaxed">{{ item.title || '審核通知' }}</p>
            <p class="text-slate-200 font-normal text-sm mt-1 leading-relaxed whitespace-pre-wrap break-words">{{ item.content }}</p>
            <p v-if="item.statusNote" class="text-xs text-amber-300 font-normal">{{ item.statusNote }}</p>
            <p v-if="item.comment" class="text-xs text-cyan-200 font-normal whitespace-pre-wrap break-words">你的補充意見：{{ item.comment }}</p>
          </div>
        </div>

        <div v-if="item.audit_status === 'pending_audit'" class="pt-2 border-t border-slate-800">
          <template v-if="hasOptions(item)">
            <div class="flex items-center justify-between gap-2 mb-2">
              <span class="text-xs text-slate-300 font-normal">{{ item.multiSelect ? '請選擇一項或多項（可複選）' : '請選擇一項' }}</span>
              <span v-if="item.multiSelect" class="text-[11px] text-cyan-300 font-normal">已選 {{ selectedLabels(item).length }} 項</span>
            </div>
            <div class="space-y-2">
              <button
                v-for="(opt, oi) in optionsOf(item)"
                :key="oi + ':' + opt.label"
                type="button"
                class="w-full text-left rounded-xl border px-4 py-3 transition-colors flex items-start gap-3"
                :class="isOptionSelected(item, opt.label) ? 'bg-cyan-950/60 border-cyan-400 text-white' : 'bg-slate-950/60 border-slate-700 text-slate-200 hover:border-slate-500'"
                @click="toggleOption(item, opt.label)"
              >
                <span
                  class="mt-0.5 flex-shrink-0 w-4 h-4 border flex items-center justify-center text-[10px] font-bold"
                  :class="[item.multiSelect ? 'rounded' : 'rounded-full', isOptionSelected(item, opt.label) ? 'bg-cyan-400 border-cyan-400 text-slate-950' : 'border-slate-500 text-transparent']"
                >{{ isOptionSelected(item, opt.label) ? '✓' : '' }}</span>
                <span class="min-w-0">
                  <span class="block text-sm font-bold break-words">{{ opt.label }}</span>
                  <span v-if="opt.description" class="block text-xs text-slate-300 font-normal mt-0.5 whitespace-pre-wrap break-words">{{ opt.description }}</span>
                </span>
              </button>
            </div>
            <div class="flex justify-end pt-3">
              <button
                type="button"
                class="bg-cyan-500 hover:bg-cyan-600 text-slate-950 rounded-lg px-4 py-2 font-bold text-sm disabled:opacity-40 disabled:cursor-not-allowed"
                :disabled="!canSubmitOptions(item)"
                @click="openOptionConfirm(item)"
              >
                送出選擇
              </button>
            </div>
          </template>
          <div v-else class="flex flex-wrap items-center gap-3">
            <button 
              type="button"
              class="bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg px-4 py-2 font-bold text-sm flex items-center gap-1.5"
              @click="openConfirmModal(item, 'approved')"
            >
              <span>{{ item.kind === 'dsh_approval' ? '允許一次' : item.kind === 'user_opinion' ? '同意' : '核准' }}</span>
            </button>
            <button 
              type="button"
              class="bg-rose-600 hover:bg-rose-500 text-white rounded-lg px-4 py-2 font-bold text-sm flex items-center gap-1.5"
              @click="openConfirmModal(item, 'rejected')"
            >
              <span>{{ item.kind === 'user_opinion' ? '不同意' : '拒絕' }}</span>
            </button>
          </div>
        </div>
        <div v-else class="text-xs text-slate-300 font-normal pt-2 border-t border-slate-800 flex justify-between items-center gap-2">
          <span>{{ item.kind === 'dsh_approval' ? dshResultText(item) : item.kind === 'user_opinion' ? userOpinionResultText(item) : '處理狀態已完成更新並歸檔' }}</span>
          <button 
            v-if="item.kind !== 'dsh_approval' && item.kind !== 'user_opinion'"
            type="button"
            class="text-cyan-400 hover:underline font-bold"
            @click="openConfirmModal(item, 'archived')"
          >
            手動重新歸檔
          </button>
        </div>
      </div>
    </div>

    <div v-if="showModal" class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4">
      <div class="bg-slate-900 rounded-2xl border border-slate-800 p-6 max-w-md w-full shadow-lg shadow-cyan-950/20 space-y-5">
        <h3 class="text-lg font-bold text-white">{{ selectedItem?.kind === 'dsh_approval' ? (targetStatus === 'approved' ? '確認允許這一次操作？' : '確認拒絕這次操作？') : selectedItem?.kind === 'user_opinion' ? (hasOptions(selectedItem) ? '確認送出選擇？' : (targetStatus === 'approved' ? '確認回覆：同意' : '確認回覆：不同意')) : '確認執行審核動作' }}</h3>
        <p v-if="selectedItem?.kind === 'dsh_approval'" class="text-slate-300 font-normal text-sm leading-relaxed">
          你即將對 DSH 的權限請求按「<span class="text-white font-bold">{{ targetStatus === 'approved' ? '允許一次' : '拒絕' }}</span>」。允許只對這一次操作有效；之後 DSH 再需要權限時會重新詢問。這會立即回傳給 PC 上的 DSH，AI 會依結果繼續或停止。
        </p>
        <p v-else-if="selectedItem?.kind === 'user_opinion' && hasOptions(selectedItem)" class="text-slate-300 font-normal text-sm leading-relaxed">
          你即將回覆 AI「<span class="text-white font-bold">{{ formatDecision(optionDecision) }}</span>」。AI 會收到你的選擇與下方補充意見後繼續。
        </p>
        <p v-else-if="selectedItem?.kind === 'user_opinion'" class="text-slate-300 font-normal text-sm leading-relaxed">
          你即將回覆 AI「<span class="text-white font-bold">{{ targetStatus === 'approved' ? '同意' : '不同意' }}</span>」。AI 會收到你的決定與下方補充意見後繼續；同意的意思以 AI 在問題內容中的說明為準。
        </p>
        <p v-else class="text-slate-300 font-normal text-sm leading-relaxed">
          您即將針對通知 <span class="text-cyan-400 font-bold">#{{ selectedItem?.notification_id }}</span> 執行「<span class="text-white font-bold">{{ getStatusLabel(targetStatus) }}</span>」操作。此動作將立即回傳給 PC Agent 執行後續動作並自動歸檔。確定要繼續嗎？
        </p>
        <div class="bg-cyan-950/40 border-cyan-800/60 text-cyan-200 rounded-xl p-3 text-xs whitespace-pre-wrap break-words max-h-48 overflow-y-auto">
          <p v-if="selectedItem?.title" class="font-bold mb-1">{{ selectedItem.title }}</p>
          {{ selectedItem?.content }}
        </div>
        <div v-if="selectedItem?.kind === 'user_opinion'" class="space-y-1">
          <label for="opinion-comment" class="block text-xs text-slate-300 font-bold">補充意見（選填）</label>
          <textarea
            id="opinion-comment"
            v-model="opinionComment"
            rows="3"
            maxlength="1000"
            placeholder="例如：可以，但請把時間改成下午三點；或寫下你想給 AI 的建議"
            class="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
          ></textarea>
        </div>
        <div class="flex items-center justify-end gap-3 pt-2">
          <button 
            type="button"
            class="bg-slate-800 hover:bg-slate-700 text-white rounded-lg px-4 py-2 font-bold text-sm"
            @click="closeConfirmModal"
          >
            取消
          </button>
          <button 
            type="button"
            class="bg-cyan-500 hover:bg-cyan-600 text-slate-950 rounded-lg px-4 py-2 font-bold text-sm"
            @click="confirmAction"
          >
            {{ selectedItem?.kind === 'user_opinion' ? (hasOptions(selectedItem) ? '確認送出' : '送出回覆') : '確認送出' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, onUnmounted, nextTick } from 'vue';
import { useRoute, useRouter } from 'vue-router';

const route = useRoute();
const router = useRouter();
const notifications = ref([]);
const focusId = ref('');
const isLoading = ref(true);
const errorMessage = ref('');

const showModal = ref(false);
const selectedItem = ref(null);
const targetStatus = ref('');
const opinionComment = ref('');
const optionSelections = ref({});
const optionDecision = ref(null);

const trimBase = (u) => String(u || '').replace(/\/+$/, '');
const agentHeaders = () => {
  const t = localStorage.getItem('agent_token');
  return t ? { 'x-agent-token': t } : {};
};
const agentCandidates = () => {
  const list = [];
  const push = (u) => {
    const v = trimBase(u);
    if (v && !list.includes(v)) list.push(v);
  };
  push(localStorage.getItem('app_api_base'));
  try {
    const arr = JSON.parse(localStorage.getItem('agents') || '[]');
    const cur = arr.find((x) => trimBase(x.url) === trimBase(localStorage.getItem('app_api_base'))) || arr[0];
    if (cur) {
      push(cur.lanUrl);
      push(cur.publicUrl);
    }
  } catch (e) {}
  return list;
};
const agentFetch = async (path, opts = {}) => {
  const bases = agentCandidates();
  if (!bases.length) throw new Error('尚未設定 Agent 位址');
  let lastErr = null;
  for (const base of bases) {
    try {
      const res = await fetch(base + path, {
        ...opts,
        headers: { ...agentHeaders(), ...(opts.headers || {}) }
      });
      if (res.status < 500) return res;
      lastErr = new Error('HTTP ' + res.status);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('連不上 Agent');
};
const toLocalShape = (n, remote) => ({
  notification_id: n.id || n.notification_id,
  title: n.title || '',
  content: n.content || '',
  audit_status: n.audit_status || 'pending_audit',
  created_at: n.createdAt || n.created_at || '',
  remote: !!remote,
  kind: n.kind || '',
  source: n.source || '',
  statusNote: n.statusNote || '',
  decisionOutcome: n.decisionOutcome || '',
  decidedAt: n.decidedAt || '',
  comment: n.comment || '',
  options: Array.isArray(n.options) ? n.options : [],
  multiSelect: n.multiSelect === true,
  decision: n.decision !== undefined ? n.decision : (n.selected !== undefined ? n.selected : null)
});

// 選項型意見詢問：options=[{label, description}]，multiSelect=true 可複選，否則單選。
const hasOptions = (item) => !!item && item.kind === 'user_opinion' && optionsOf(item).length > 0;
const optionsOf = (item) => {
  const raw = item && Array.isArray(item.options) ? item.options : [];
  return raw
    .map((o) => (typeof o === 'string' ? { label: o, description: '' } : { label: String((o && o.label) || ''), description: String((o && o.description) || '') }))
    .filter((o) => o.label);
};
const selectedLabels = (item) => {
  if (!item || item.kind !== 'user_opinion') return [];
  const labels = optionsOf(item).map((o) => o.label);
  const cur = optionSelections.value[item.notification_id];
  if (item.multiSelect === true) return (Array.isArray(cur) ? cur : []).filter((l) => labels.includes(l));
  return typeof cur === 'string' && labels.includes(cur) ? [cur] : [];
};
const isOptionSelected = (item, label) => selectedLabels(item).includes(label);
const toggleOption = (item, label) => {
  if (!hasOptions(item)) return;
  const key = item.notification_id;
  const cur = selectedLabels(item);
  if (item.multiSelect === true) {
    const next = cur.includes(label) ? cur.filter((l) => l !== label) : cur.concat(label);
    optionSelections.value = { ...optionSelections.value, [key]: next };
  } else {
    optionSelections.value = { ...optionSelections.value, [key]: label };
  }
};
const canSubmitOptions = (item) => selectedLabels(item).length > 0;
const decisionValue = (item) => {
  const picked = selectedLabels(item);
  return item && item.multiSelect === true ? picked : (picked[0] || '');
};
const formatDecision = (d) => (Array.isArray(d) ? d.join('、') : String(d == null ? '' : d));
const choiceText = (item) => {
  if (!item || optionsOf(item).length === 0) return '';
  const d = item.decision !== undefined && item.decision !== null && item.decision !== ''
    ? item.decision
    : item.selected;
  if (Array.isArray(d)) return d.join('、');
  return typeof d === 'string' ? d : '';
};

const loadNotifications = async (silent = false) => {
  if (!silent) isLoading.value = true;
  errorMessage.value = '';
  try {
    let localRows = [];
    try {
      const res = await window.dataStore.list('wa326503b8b1489a8_1_notification', { limit: 100 });
      localRows = res.rows || [];
    } catch (e) { /* local dataStore 失敗不影響遠端 */ }
    let remoteRows = [];
    let remoteOk = false;
    try {
      const r = await agentFetch('/api/notifications', { cache: 'no-store' });
      if (r.ok) {
        const list = await r.json();
        if (Array.isArray(list)) {
          remoteRows = list;
          remoteOk = true;
        }
      }
    } catch (e) { /* Agent 離線：只顯示本地 */ }
    // 把本地待審核但遠端沒有的通知推上 PC Agent，讓 PC 端也能審
    if (remoteOk) {
      const remoteIds = new Set(remoteRows.map((n) => n.id));
      for (const it of localRows) {
        if (it.audit_status !== 'pending_audit' || remoteIds.has(it.notification_id)) continue;
        try {
          const res = await agentFetch('/api/notifications', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id: it.notification_id, title: '審核通知', content: it.content || '', source: 'app' })
          });
          if (res.ok) {
            const created = await res.json();
            remoteRows.unshift(created);
          }
        } catch (e) { /* ignore */ }
      }
    }
    const merged = remoteRows.map((n) => toLocalShape(n, true));
    const seen = new Set(merged.map((n) => n.notification_id));
    for (const it of localRows) {
      if (!seen.has(it.notification_id)) {
        merged.push(toLocalShape(it, false));
        seen.add(it.notification_id);
      }
    }
    notifications.value = merged;
    if (!merged.length && !remoteOk && !localRows.length) errorMessage.value = '';
  } catch (err) {
    errorMessage.value = err.message || '無法取得推播通知資料';
  } finally {
    if (!silent) isLoading.value = false;
  }
};

const getStatusBadgeClass = (status) => {
  switch (status) {
    case 'pending_audit':
      return 'bg-amber-500 text-slate-950';
    case 'approved':
      return 'bg-emerald-600 text-white';
    case 'rejected':
      return 'bg-rose-600 text-white';
    case 'local_pending':
      return 'bg-amber-700 text-white';
    case 'cancelled':
    case 'expired':
    case 'unavailable':
      return 'bg-slate-700 text-slate-200';
    case 'archived':
      return 'bg-slate-700 text-slate-300';
    default:
      return 'bg-slate-800 text-slate-300';
  }
};

const getStatusLabel = (status, item = null) => {
  switch (status) {
    case 'pending_audit':
      return '待審核';
    case 'approved':
      return item && item.kind === 'dsh_approval'
        ? '已允許一次'
        : item && item.kind === 'user_opinion'
          ? (choiceText(item) ? '已回覆：' + choiceText(item) : '已回覆：同意')
          : '已核准';
    case 'rejected':
      return item && item.kind === 'user_opinion' ? '已回覆：不同意' : '已拒絕';
    case 'local_pending':
      return '請在電腦端完成';
    case 'cancelled':
      return '已取消';
    case 'unavailable':
      return '無法審核';
    case 'expired':
      return '已逾時未回覆';
    case 'archived':
      return '已歸檔';
    default:
      return status;
  }
};

const dshResultText = (item) => {
  switch (item.audit_status) {
    case 'approved':
      return '已允許這一次操作，AI 可以繼續。';
    case 'rejected':
      return '已拒絕，AI 不會執行這次操作。';
    case 'local_pending':
      return '已改由電腦端 DSH 的權限提示處理，請在電腦上完成。';
    case 'cancelled':
      return '這次請求已取消或失效。';
    case 'unavailable':
      return '沒有可用的審核介面，AI 不會執行。';
    default:
      return '這次權限請求已結案。';
  }
};

const userOpinionResultText = (item) => {
  const picked = choiceText(item);
  switch (item.audit_status) {
    case 'approved':
      return picked
        ? '已回覆：' + picked + '，AI 會收到你的選擇並繼續。'
        : '已回覆同意，AI 會收到你的決定並繼續。';
    case 'rejected':
      return '已回覆不同意，AI 會收到你的決定並繼續。';
    case 'expired':
      return '未在時限內收到你的回覆，AI 已繼續而未取得意見。';
    case 'cancelled':
      return '這次意見請求已取消或失效。';
    default:
      return '這次意見詢問已結案。';
  }
};

const openConfirmModal = (item, status) => {
  selectedItem.value = item;
  targetStatus.value = status;
  opinionComment.value = '';
  optionDecision.value = null;
  showModal.value = true;
};

const openOptionConfirm = (item) => {
  if (!canSubmitOptions(item)) return;
  selectedItem.value = item;
  targetStatus.value = 'approved';
  opinionComment.value = '';
  optionDecision.value = decisionValue(item);
  showModal.value = true;
};

const closeConfirmModal = () => {
  showModal.value = false;
  selectedItem.value = null;
  targetStatus.value = '';
  opinionComment.value = '';
  optionDecision.value = null;
};

const confirmAction = async () => {
  if (!selectedItem.value) return;
  const item = selectedItem.value;
  const status = targetStatus.value;
  const key = { notification_id: item.notification_id };
  const comment = item.kind === 'user_opinion' ? opinionComment.value.trim() : '';
  const isOptionReply = hasOptions(item);
  const selected = isOptionReply ? optionDecision.value : undefined;
  const patch = {
    content: item.content,
    audit_status: status === 'archived' ? 'archived' : status,
    ...(comment ? { comment } : {}),
    ...(isOptionReply ? { decision: selected, selected } : {})
  };
  try {
    if (status === 'approved' || status === 'rejected') {
      try {
        const r = await agentFetch('/api/notifications/decide', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            id: item.notification_id,
            status,
            ...(item.kind === 'user_opinion' ? { comment } : {}),
            ...(isOptionReply ? { selected } : {})
          })
        });
        if (!r.ok) {
          let msg = 'HTTP ' + r.status;
          try { const j = await r.json(); if (j && j.error) msg = j.error; } catch (e) {}
          throw new Error(msg);
        }
      } catch (e) {
        if (item.remote) throw new Error('無法回傳審核結果到 Agent：' + (e.message || e));
      }
    }
    try {
      await window.dataStore.update('wa326503b8b1489a8_1_notification', key, patch);
    } catch (e) {
      // 遠端通知可能不在本地 dataStore，更新失敗不算錯誤
      if (!item.remote) throw e;
    }
    closeConfirmModal();
    await loadNotifications();
  } catch (err) {
    alert('更新審核狀態失敗：' + (err.message || '未知錯誤'));
  }
};

let auditTimer = null;
let focusTimer = null;

// 從審核中心卡片跳到 ChatPage 對應提問／AI 回覆：在 chat_conversations_v1 找最相關的訊息，
// 找不到就退到最近對話的最後一則訊息；ChatPage 會依 ?conv=&msg= 切換對話、捲動並高亮。
const jumpToChat = (item) => {
  let convs = [];
  try {
    const raw = JSON.parse(localStorage.getItem('chat_conversations_v1') || '[]');
    if (Array.isArray(raw)) convs = raw;
  } catch (e) {}
  const title = String((item && item.title) || '').trim();
  const content = String((item && item.content) || '').trim();
  const scoreOf = (text) => {
    const t = String(text || '').trim();
    if (!t) return 0;
    let score = 0;
    if (title.length >= 4 && (t.includes(title) || title.includes(t.slice(0, Math.min(t.length, 12))))) score += 5;
    if (content.length >= 6) {
      const probe = content.slice(0, 12);
      if (t.includes(probe) || (t.length >= 6 && content.includes(t))) score += 4;
    }
    for (const kw of ['習慣', '行程', '衝突', '審核', '意見', '同意', '請你']) {
      if (title.includes(kw) && t.includes(kw)) score += 1;
    }
    return score;
  };
  const sorted = convs.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  let best = null;
  for (const c of sorted) {
    const msgs = Array.isArray(c.messages) ? c.messages : [];
    for (const m of msgs) {
      const s = scoreOf(m && m.text);
      if (s > 0 && (!best || s > best.score)) best = { score: s, conv: c, msg: m };
    }
  }
  if (best) {
    router.push({ path: '/chat', query: { conv: best.conv.id, msg: best.msg.id } });
    return;
  }
  const first = sorted.find((c) => Array.isArray(c.messages) && c.messages.length);
  if (first) {
    const last = first.messages[first.messages.length - 1];
    router.push({ path: '/chat', query: { conv: first.id, msg: last.id } });
  } else {
    router.push('/chat');
  }
};
// 從全域通知／其他頁面帶 ?focus=<notification_id> 進來時，捲到對應的那一筆審核／意見並高亮
const applyFocusFromRoute = async () => {
  const raw = route && route.query ? route.query.focus : '';
  const id = raw ? String(Array.isArray(raw) ? raw[0] : raw) : '';
  if (!id) return;
  focusId.value = id;
  await nextTick();
  const el = document.getElementById('audit-' + id);
  if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  clearTimeout(focusTimer);
  focusTimer = setTimeout(() => { if (focusId.value === id) focusId.value = ''; }, 4000);
};
onMounted(async () => {
  await loadNotifications();
  applyFocusFromRoute();
  auditTimer = setInterval(() => loadNotifications(true), 5000);
});
onUnmounted(() => {
  if (auditTimer) clearInterval(auditTimer);
  clearTimeout(focusTimer);
});
</script>
