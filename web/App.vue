<template>
  <div class="bg-slate-950 h-screen flex flex-col">
    <!-- 裝置白名單：未通過 Agent 信任前只顯示等待畫面，不載入任何 App 功能 -->
    <div v-if="pendingTrust" class="fixed inset-0 z-[200] bg-slate-950 flex items-center justify-center p-6">
      <div class="w-full max-w-md bg-slate-900 border border-amber-600/60 rounded-2xl p-6 space-y-4 text-center">
        <div class="text-4xl">🔒</div>
        <h1 class="text-xl font-bold text-white">{{ pendingTrust.expired ? '配對已失效' : '此裝置等待信任' }}</h1>
        <p v-if="pendingTrust.expired" class="text-sm text-slate-300 font-normal">這台裝置的配對已失效（可能已被踢掉）。請重新掃描 QR code 或輸入配對碼。</p>
        <p v-else class="text-sm text-slate-300 font-normal">這台裝置已連上 Agent，但還沒通過裝置白名單審核。請在電腦 DSH 的 habit-agent 插件設定頁，或已信任裝置的 App「設定 → 已登入的裝置」按「設為一般裝置」。</p>
        <p v-if="!pendingTrust.expired" class="text-xs text-slate-400 font-normal">裝置 ID：{{ pendingTrust.deviceId || '—' }} · 名稱：{{ pendingTrust.name || '未命名裝置' }}</p>
        <button type="button" @click="checkTrust" class="bg-cyan-500 hover:bg-cyan-600 text-slate-950 rounded-lg font-bold px-4 py-2 text-sm">重新檢查</button>
      </div>
    </div>

    <!-- 同 Wi-Fi 本機 App（由 habit-agent 的 /app/ 提供）：先完成 QR 自動配對再載入頁面 -->
    <div v-if="!bootReady" class="fixed inset-0 z-[300] bg-slate-950 flex items-center justify-center p-6">
      <div class="w-full max-w-md bg-slate-900 border border-slate-700 rounded-2xl p-6 space-y-3 text-center">
        <div class="text-3xl">{{ bootError ? '⚠️' : '🔗' }}</div>
        <h1 class="text-lg font-bold text-white">{{ bootError ? '同 Wi-Fi 配對未完成' : '正在連線本機 Agent…' }}</h1>
        <p class="text-sm text-slate-300 font-normal break-words">{{ bootError || '正在用 QR 的配對碼連接同一台電腦上的 Agent。' }}</p>
        <button v-if="bootError" type="button" @click="finishBootWithError" class="bg-cyan-500 hover:bg-cyan-600 text-slate-950 rounded-lg font-bold px-4 py-2 text-sm">改為手動設定</button>
      </div>
    </div>

    <!-- SLOT ABOVE -->
    <div class="flex-1 min-h-0 overflow-y-auto">
      <div class="mx-auto w-full max-w-md px-4 py-6" :style="route.path === '/chat' && wideScreen ? 'max-width: 960px' : ''">
        <router-view v-if="bootReady"></router-view>
      </div>
    </div>
    <!-- SLOT BELOW -->

    <!-- 全域待審核通知提示：任何頁面都會跳出，按「立即審核」帶到權限審核頁 -->
    <div
      v-if="bootReady && alertItem && route.path !== '/audit'"
      class="fixed bottom-[5.2rem] left-1/2 -translate-x-1/2 z-[70] w-[min(92vw,26rem)] bg-amber-950/95 border border-amber-500/70 rounded-2xl shadow-2xl p-4 space-y-2 text-slate-100"
    >
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-bold text-amber-300">{{ alertItem.kind === 'user_opinion' ? '💬 AI 需要你的意見' : alertItem.kind === 'dsh_approval' ? '🔔 DSH 需要你的審核' : '🔔 有新通知' }}（待審核 {{ pendingCount }} 則）</span>
        <button type="button" @click="dismissAlert" class="text-[11px] text-slate-300 underline">稍後</button>
      </div>
      <p class="text-sm font-bold text-white break-words">{{ alertItem.title || (alertItem.kind === 'user_opinion' ? 'AI 想聽你的意見' : alertItem.kind === 'dsh_approval' ? 'DSH 權限請求' : '請查看通知') }}</p>
      <p class="text-xs text-slate-200 font-normal break-words line-clamp-3">{{ alertItem.content }}</p>
      <div class="flex gap-2 pt-1">
        <button type="button" @click="goAudit" class="flex-1 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg font-bold px-3 py-2 text-sm">{{ alertItem.kind === 'user_opinion' ? '立即回覆' : '立即審核' }}</button>
        <button type="button" @click="dismissAlert" class="bg-slate-800 hover:bg-slate-700 text-white rounded-lg font-bold px-3 py-2 text-xs">稍後處理</button>
      </div>
    </div>

    <bottom-navigation v-if="bootReady" :current-tab="currentTab" :pending-count="pendingCount" @switchTab="handleSwitchTab"></bottom-navigation>
  </div>
</template>

<script>
// MobiWebX 本地儲存後端（dataBackend=localstorage）的 data-store.js 沒有 setTestKey，
// 但輸出的 AppVirtualRoot.vue 會呼叫 window.dataStore?.setTestKey(...) 而造成白屏；
// 在 App.vue 模組載入階段補上 no-op，確保所有頁面能正常掛載。
if (typeof window !== 'undefined' && window.dataStore && typeof window.dataStore.setTestKey !== 'function') {
  try { window.dataStore.setTestKey = function () {}; } catch (e) {}
}
</script>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import BottomNavigation from './BottomNavigation.vue';

const router = useRouter();
const route = useRoute();

const currentTab = computed(() => route.path || '/');
const pendingCount = ref(0);
const alertItem = ref(null);
const pendingList = ref([]);
const pendingTrust = ref(null);
const isLocalHttpApp = (() => {
  try { return location.protocol === 'http:' && /^\/app\/?$/.test(location.pathname); } catch (e) { return false; }
})();
const bootReady = ref(!isLocalHttpApp);
const bootError = ref('');
let bootTimer = null;
const wideScreen = ref(false);
const updateWideScreen = () => { try { wideScreen.value = window.innerWidth >= 768; } catch (e) { wideScreen.value = false; } };
const ALERT_KEY = 'audit_alerted_ids_v1';
let alertedIds = new Set();
try {
  const saved = JSON.parse(localStorage.getItem(ALERT_KEY) || '[]');
  if (Array.isArray(saved)) alertedIds = new Set(saved.map(String));
} catch (e) {}
let auditPollTimer = null;

const getDeviceUid = () => {
  let id = localStorage.getItem('device_uid_v1');
  if (!id) {
    id = 'dev-' + (window.crypto && crypto.randomUUID ? crypto.randomUUID() : (Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)));
    try { localStorage.setItem('device_uid_v1', id); } catch (e) {}
  }
  return id;
};

const normalizeBase = (u) => String(u || '').replace(/\/+$/, '');

const readStoredAgents = () => {
  try {
    const arr = JSON.parse(localStorage.getItem('agents') || '[]');
    return Array.isArray(arr) ? arr.filter((x) => x && typeof x === 'object') : [];
  } catch (e) { return []; }
};

const startAuditPolling = () => {
  if (auditPollTimer || !bootReady.value) return;
  checkTrust();
  pollAuditNotifications();
  auditPollTimer = setInterval(() => {
    checkTrust();
    pollAuditNotifications();
  }, 5000);
};

const finishBootWithError = () => {
  try { history.replaceState(null, '', location.pathname + '#/settings'); } catch (e) {}
  bootError.value = '';
  bootReady.value = true;
  if (router.currentRoute.value.path !== '/settings') router.replace('/settings');
  startAuditPolling();
};

// 由同一個 habit-agent 的 /app/ 提供時，直接綁定 current origin，繞過 HTTPS→HTTP Mixed Content；
// QR 若帶 code 參數，先用一次性配對碼自動配對（沿用同裝置 deviceUid），成功後重新整理回首頁。
const localBoot = async () => {
  if (!isLocalHttpApp) return;
  const origin = window.location.origin;
  const params = new URLSearchParams(window.location.search || '');
  const code = String(params.get('code') || '').trim().toUpperCase();
  if (code) {
    try {
      const ua = navigator.userAgent || '';
      const deviceName = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android 裝置' : /Windows/.test(ua) ? 'Windows 電腦' : /Mac/.test(ua) ? 'Mac' : '瀏覽器裝置';
      const platform = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'macOS' : '';
      const res = await fetch(origin + '/api/agent/pair', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code, deviceName, platform, deviceUid: getDeviceUid() }),
      });
      if (!res.ok) {
        if (res.status === 401 || res.status === 404 || res.status === 410) {
          bootError.value = '配對碼已失效或已被使用。請在電腦端按「重新產生配對碼」，再掃新的同 Wi-Fi QR。';
        } else {
          bootError.value = '連不上本機 Agent（HTTP ' + res.status + '）。請確認和電腦在同一個 Wi-Fi，且 DSH 與 habit-agent 正在執行。';
        }
        return;
      }
      const data = await res.json();
      if (!data || !data.token) {
        bootError.value = 'Agent 沒有回傳有效的配對結果，請在電腦端重新產生 QR 再試。';
        return;
      }
      const agent = {
        agentId: data.agentId,
        name: data.name || params.get('name') || 'Habit Agent',
        url: origin,
        lanUrl: data.lanUrl || origin,
        publicUrl: data.publicUrl || '',
        token: data.token,
        deviceId: data.deviceId || '',
        pairedAt: data.pairedAt || new Date().toISOString(),
      };
      const rest = readStoredAgents().filter((x) => x.agentId !== agent.agentId && normalizeBase(x.url) !== origin);
      localStorage.setItem('agents', JSON.stringify([agent, ...rest]));
      localStorage.setItem('app_api_base', origin);
      localStorage.setItem('agent_token', agent.token);
      try { history.replaceState(null, '', location.pathname); } catch (e) {}
      window.location.replace(location.pathname);
      return;
    } catch (e) {
      bootError.value = '連不上本機 Agent。請確認 iPad／手機和電腦在同一個 Wi-Fi，且 habit-agent 正在執行。';
      return;
    }
  }

  // 沒有 QR code：找本機已配對過的 Agent；找到就沿用 token，否則清掉舊 token 並帶到手動配對頁。
  const stored = readStoredAgents();
  let localAgent = stored.find((x) => normalizeBase(x.url) === origin || normalizeBase(x.lanUrl) === origin) || null;
  try {
    const r = await fetch(origin + '/api/health', { cache: 'no-store' });
    if (r.ok) {
      const h = await r.json();
      if (h && h.agentId) localAgent = stored.find((x) => x.agentId === h.agentId) || localAgent;
    }
  } catch (e) {}
  localStorage.setItem('app_api_base', origin);
  if (localAgent && localAgent.token) {
    localAgent.url = origin;
    localAgent.lanUrl = origin;
    const rest = stored.filter((x) => x !== localAgent);
    localStorage.setItem('agents', JSON.stringify([localAgent, ...rest]));
    localStorage.setItem('agent_token', localAgent.token);
    bootReady.value = true;
    return;
  }
  localStorage.removeItem('agent_token');
  bootReady.value = true;
  if (router.currentRoute.value.path !== '/settings') router.replace('/settings');
};

const agentHeaders = () => {
  const h = { 'x-device-uid': getDeviceUid() };
  const t = localStorage.getItem('agent_token');
  if (t) h['x-agent-token'] = t;
  return h;
};

const saveAlerted = () => {
  try { localStorage.setItem(ALERT_KEY, JSON.stringify([...alertedIds].slice(-200))); } catch (e) {}
};

const auditCandidates = () => {
  const list = [];
  const push = (u) => {
    const v = String(u || '').replace(/\/+$/, '');
    if (v && !list.includes(v)) list.push(v);
  };
  push(localStorage.getItem('app_api_base'));
  try {
    const arr = JSON.parse(localStorage.getItem('agents') || '[]');
    const cur = arr.find((x) => String(x.url || '').replace(/\/+$/, '') === String(localStorage.getItem('app_api_base') || '').replace(/\/+$/, '')) || arr[0];
    if (cur) {
      push(cur.lanUrl);
      push(cur.publicUrl);
    }
  } catch (e) {}
  return list;
};

const pickAlert = () => {
  const pending = pendingList.value;
  const unseen = pending.find((n) => !alertedIds.has(String(n.id)));
  if (route.path === '/audit') { alertItem.value = null; return; }
  if (unseen) {
    alertItem.value = unseen;
  } else if (alertItem.value) {
    const same = pending.find((n) => String(n.id) === String(alertItem.value.id));
    alertItem.value = same || null;
  }
};

const pollAuditNotifications = async () => {
  if (pendingTrust.value) return;
  const bases = auditCandidates();
  for (const base of bases) {
    try {
      const res = await fetch(base + '/api/notifications', { cache: 'no-store', headers: agentHeaders() });
      if (!res.ok) continue;
      const list = await res.json();
      if (!Array.isArray(list)) continue;
      pendingList.value = list.filter((n) => n && n.audit_status === 'pending_audit');
      pendingCount.value = pendingList.value.length;
      pickAlert();
      return;
    } catch (e) { /* 換下一個候選位址 */ }
  }
};

const checkTrust = async () => {
  if (!localStorage.getItem('agent_token')) {
    pendingTrust.value = null;
    return;
  }
  const bases = auditCandidates();
  for (const base of bases) {
    try {
      const res = await fetch(base + '/api/agent/me', { cache: 'no-store', headers: agentHeaders() });
      if (res.status === 401) {
        pendingTrust.value = { expired: true };
        return;
      }
      if (!res.ok) continue;
      const me = await res.json();
      const wasPending = !!pendingTrust.value && !pendingTrust.value.expired;
      const next = me && me.pendingTrust
        ? { expired: false, deviceId: me.deviceId || '', name: me.name || '' }
        : null;
      pendingTrust.value = next;
      if (wasPending && !next) window.location.reload();
      return;
    } catch (e) { /* 換下一個候選位址 */ }
  }
};

const dismissAlert = () => {
  if (alertItem.value) {
    alertedIds.add(String(alertItem.value.id));
    saveAlerted();
  }
  alertItem.value = null;
  pickAlert();
};

const goAudit = () => {
  const focus = alertItem.value ? String(alertItem.value.id || alertItem.value.notification_id || '') : '';
  if (alertItem.value) {
    alertedIds.add(String(alertItem.value.id));
    saveAlerted();
  }
  alertItem.value = null;
  if (focus) router.push({ path: '/audit', query: { focus } });
  else if (route.path !== '/audit') router.push('/audit');
};

onMounted(async () => {
  updateWideScreen();
  window.addEventListener('resize', updateWideScreen);
  await localBoot();
  startAuditPolling();
});
onUnmounted(() => {
  if (auditPollTimer) clearInterval(auditPollTimer);
  if (bootTimer) clearTimeout(bootTimer);
  window.removeEventListener('resize', updateWideScreen);
});

const handleSwitchTab = (path) => {
  if (['/', '/calendar', '/audit', '/chat', '/settings'].includes(path)) {
    router.push(path);
  }
};
</script>
