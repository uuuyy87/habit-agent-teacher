<template>
  <div class="bg-slate-950 min-h-screen">
    <div class="mx-auto w-full max-w-md px-4 py-6" :style="isWide ? 'max-width: 960px' : ''">
      <div class="flex flex-col h-[calc(100dvh-3rem)] min-h-0">
        <header class="flex items-center justify-between gap-2 pb-3">
          <div class="flex items-center gap-2 min-w-0">
            <button
              v-if="!isWide"
              type="button"
              aria-label="開啟歷史對話"
              class="bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-cyan-400 text-lg font-bold focus:ring-2 focus:ring-cyan-400 shrink-0"
              @click="drawerOpen = true"
            >
              ☰
            </button>
            <h1 class="text-2xl font-bold text-white truncate">AI 聊天室</h1>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <button
              v-if="showJumpBottom"
              type="button"
              aria-label="跳到最下面"
              class="bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-cyan-400 text-sm font-bold focus:ring-2 focus:ring-cyan-400"
              @click="scrollToBottomBtn"
            >
              ↓ 最下
            </button>
            <button
              type="button"
              aria-label="返回首頁"
              class="bg-slate-900 border-slate-800 rounded-lg px-3 py-2 text-cyan-400 text-sm font-bold focus:ring-2 focus:ring-cyan-400"
              @click="goHome"
            >
              首頁
            </button>
          </div>
        </header>

        <div class="flex-1 min-h-0 flex gap-4">
          <!-- iPad／寬螢幕：歷史對話側欄固定顯示（兩欄式） -->
          <aside v-if="isWide" class="shrink-0 flex flex-col min-h-0" style="width: 224px; border-right: 1px solid #1e293b; padding-right: 12px" aria-label="歷史對話側欄">
            <div class="flex items-center justify-between gap-2 mb-2">
              <h2 class="text-base font-bold text-white">歷史對話</h2>
              <button type="button" class="bg-cyan-500 hover:bg-cyan-600 text-slate-950 rounded-lg font-bold px-2.5 py-1.5 text-xs shrink-0" @click="newConversation">＋ 新對話</button>
            </div>
            <ul class="flex-1 min-h-0 overflow-y-auto space-y-2 pb-2">
              <li v-for="c in conversations" :key="'side-' + c.id" class="rounded-xl border p-2" :class="c.id === activeId ? 'bg-cyan-950/50 border-cyan-500/70' : 'bg-slate-900 border-slate-800'">
                <button type="button" class="w-full text-left" @click="switchConversation(c.id)">
                  <p class="text-sm font-bold truncate" :class="c.id === activeId ? 'text-cyan-200' : 'text-white'">{{ c.title || '新對話' }}</p>
                  <p class="text-[11px] text-slate-400 font-normal mt-0.5">{{ fmtTime(c.updatedAt) }}</p>
                </button>
              </li>
            </ul>
          </aside>

          <div class="flex-1 min-w-0 flex flex-col min-h-0">
            <div ref="listEl" class="flex-1 min-h-0 overflow-y-auto space-y-3 pb-3" @scroll="onListScroll">
          <div v-if="!messages.length" class="flex flex-col items-center justify-center h-full text-center gap-3">
            <div class="text-5xl" aria-hidden="true">🤖</div>
            <h2 class="text-lg font-bold text-white">AI 聊天室</h2>
            <p class="text-slate-300 font-normal text-sm">說一句話，讓我幫你安排習慣與行程</p>
          </div>

          <template v-for="m in messages" :key="m.id">
            <div v-if="m.role === 'user'" :id="'msg-' + m.id" class="flex justify-end">
              <div
                class="max-w-[85%] bg-cyan-500 text-slate-950 rounded-xl px-3 py-2 text-sm font-normal transition"
                :class="highlightId === m.id ? 'ring-2 ring-cyan-400' : ''"
              >
                {{ m.text }}
              </div>
            </div>

            <div v-else :id="'msg-' + m.id" class="flex flex-col items-start gap-2">
              <div class="max-w-[90%] bg-slate-900 border border-slate-800 rounded-xl shadow-lg shadow-cyan-950/20 px-3 py-2 text-slate-100 text-sm font-normal transition" :class="highlightId === m.id ? 'ring-2 ring-cyan-400' : ''">
                {{ m.text }}
              </div>

              <div v-if="m.thinking" class="max-w-[90%]">
                <button
                  type="button"
                  class="text-cyan-400 text-xs font-bold focus:ring-2 focus:ring-cyan-400 rounded-lg px-1"
                  :aria-expanded="openThinking[m.id] ? 'true' : 'false'"
                  @click="toggleThinking(m.id)"
                >
                  {{ openThinking[m.id] ? '隱藏思考' : '顯示思考' }}
                </button>
                <div v-if="openThinking[m.id]" class="mt-1 bg-cyan-950/40 border-cyan-800/60 text-cyan-200 rounded-xl px-3 py-2 text-xs font-normal">
                  {{ m.thinking }}
                </div>
              </div>

              <div v-if="m.action && !m.action.resolved" class="w-full max-w-[90%] bg-slate-900 border border-slate-800 rounded-xl shadow-lg shadow-cyan-950/20 p-3">
                <p class="text-cyan-400 text-xs font-bold">{{ m.action.title }}</p>
                <p class="text-slate-300 font-normal text-sm mt-1">{{ m.action.text }}</p>
                <div class="flex gap-2 mt-3">
                  <button
                    type="button"
                    class="bg-cyan-500 hover:bg-cyan-600 text-slate-950 rounded-lg font-bold px-3 py-1.5 text-sm focus:ring-2 focus:ring-cyan-400"
                    @click="confirmAction(m)"
                  >
                    確認
                  </button>
                  <button
                    type="button"
                    class="bg-rose-600 hover:bg-rose-500 text-white rounded-lg px-3 py-1.5 text-sm font-bold focus:ring-2 focus:ring-cyan-400"
                    @click="cancelAction(m)"
                  >
                    取消
                  </button>
                </div>
              </div>

              <button
                v-if="m.pairedQuestion"
                type="button"
                class="inline-flex items-center gap-1 min-h-11 px-3 py-2 text-sm font-bold text-cyan-400 bg-slate-900 border border-slate-700 rounded-xl active:bg-slate-800 focus:ring-2 focus:ring-cyan-400" style="min-height: 44px; min-width: 34vw"
                @mouseenter="showPreview(m)"
                @mouseleave="hidePreview"
                @pointerdown="startChipPress(m, $event)"
                @pointerup="endChipPress"
                @pointercancel="endChipPress"
                @click="jumpToQuestion(m)"
              >
                ↩ 對應提問：{{ m.pairedQuestion.slice(0, 30) }}…
              </button>
            </div>
          </template>
          <div v-if="aiSending" class="flex justify-start">
            <div class="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-300 text-xs font-normal">AI 正在回覆…</div>
          </div>
        </div>

        <div class="pt-2 space-y-2">
          <div class="flex flex-wrap gap-2">
            <button
              v-for="s in suggestions"
              :key="s"
              type="button"
              class="bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5 text-xs font-bold text-cyan-400 focus:ring-2 focus:ring-cyan-400"
              @click="fillSuggestion(s)"
            >
              {{ s }}
            </button>
          </div>

          <!-- 收音／轉文字面板：保留下方輸入列與麥克風停止按鈕可見、可點 -->
          <div
            v-if="recording || transcribing"
            class="bg-slate-900 border border-cyan-700/60 rounded-xl px-4 py-3 flex flex-col items-center gap-2"
            role="status"
            aria-live="polite"
          >
            <template v-if="recording">
              <div class="flex items-end gap-1 h-10" aria-hidden="true">
                <span v-for="n in 7" :key="n" class="wave-bar w-1.5 bg-cyan-400 rounded-full"></span>
              </div>
              <p class="text-white text-xl font-bold tabular-nums">{{ timerText }}</p>
              <p class="text-xs font-bold" :class="recordingMode === 'hold' && cancelArmed ? 'text-rose-400' : 'text-slate-300 font-normal'">
                {{ recordingMode === 'hold' ? (cancelArmed ? '放開取消收音' : '收音中… 鬆手完成，上滑取消') : '收音中… 輕點右側麥克風按鈕（停止圖示）完成' }}
              </p>
              <button
                type="button"
                class="text-[11px] text-slate-400 underline"
                @click="stopRecording(true)"
              >
                取消收音
              </button>
            </template>
            <template v-else>
              <div class="text-cyan-300 text-sm font-bold">正在把語音轉成文字…</div>
              <p class="text-xs text-slate-300 font-normal">由本地 Agent 的語音模型辨識，完成後文字會放進輸入框</p>
            </template>
          </div>

          <div v-if="speechError" class="bg-rose-950/40 border border-rose-800/60 text-rose-200 rounded-xl px-3 py-2 text-xs font-normal" role="alert">
            {{ speechError }}
          </div>

          <div class="flex items-end gap-2">
            <textarea
              ref="taEl"
              v-model="input"
              rows="1"
              aria-label="輸入訊息"
              placeholder="輸入訊息…（長按可語音）"
              :readonly="recording || transcribing"
              class="flex-1 min-w-0 resize-none bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-100 font-normal focus:ring-2 focus:ring-cyan-400"
              @input="autoGrow"
              @keydown.enter.exact.prevent="send"
              @pointerdown="inputPressStart"
              @pointermove="inputPressMove"
              @pointerup="inputPressEnd"
              @pointercancel="inputPressCancel"
              @pointerleave="inputPressEnd"
              @contextmenu.prevent
            ></textarea>

            <button
              type="button"
              :aria-label="recording ? (recordingMode === 'hold' ? '長按收音中' : '停止收音') : '單按開始語音輸入'"
              :title="recording ? (recordingMode === 'hold' ? '放開輸入框完成，上滑取消' : '停止收音') : '單按麥克風開始／停止收音；長按輸入框也能收音'"
              :disabled="transcribing"
              class="bg-slate-900 border rounded-lg p-2 focus:ring-2 focus:ring-cyan-400 shrink-0 transition-colors disabled:opacity-50"
              :class="recording ? 'border-rose-500 text-rose-400 bg-rose-950/40' : 'border-slate-800 text-cyan-400'"
              @click="onMicClick"
            >
              <svg v-if="!recording" viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z" />
                <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
              </svg>
              <svg v-else viewBox="0 0 24 24" class="w-5 h-5" fill="currentColor" aria-hidden="true">
                <rect x="6" y="6" width="12" height="12" rx="2" />
              </svg>
            </button>

            <button
              type="button"
              aria-label="送出訊息"
              :disabled="recording || transcribing || !input.trim()"
              class="bg-cyan-500 hover:bg-cyan-600 text-slate-950 rounded-lg font-bold px-3 py-2 text-sm focus:ring-2 focus:ring-cyan-400 disabled:opacity-40 shrink-0"
              @click="send"
            >
              送出
            </button>
          </div>
          </div>
          </div>
        </div>
      </div>
    </div>

    <div
      v-if="preview"
      class="fixed z-40 max-w-[16rem] bg-slate-900 border border-slate-800 rounded-xl shadow-lg shadow-cyan-950/20 p-3 text-xs text-slate-300 font-normal"
      :style="{ left: preview.x + 'px', top: preview.y + 'px' }"
    >
      {{ preview.text }}
    </div>

    <div
      v-if="zoomActive"
      class="fixed right-16 top-1/2 -translate-y-1/2 z-40 w-56 bg-slate-900 border border-slate-800 rounded-xl shadow-lg shadow-cyan-950/20 p-3"
    >
      <p class="text-cyan-400 text-xs font-bold">{{ zoomIndex + 1 }}/{{ userQuestions.length }}</p>
      <p class="text-slate-300 font-normal text-xs mt-1">{{ userQuestions[zoomIndex]?.text }}</p>
    </div>

    <div
      class="fixed right-1 top-1/2 -translate-y-1/2 z-30 flex flex-col items-center justify-center gap-1.5 w-11 min-h-[132px] py-4 bg-slate-900 border border-slate-800 rounded-2xl shadow-lg shadow-cyan-950/20 touch-none select-none" style="width: 44px; min-height: 132px"
      role="slider"
      aria-label="提問變焦撥盤：輕點跳下一個提問，長按上下滑動選擇"
      :aria-valuenow="zoomIndex + 1"
      :aria-valuemax="userQuestions.length"
      @pointerdown="zoomDown"
      @pointermove="zoomMove"
      @pointerup="zoomUp"
      @pointercancel="zoomCancel"
    >
      <span v-for="n in 9" :key="n" class="w-3 h-0.5 bg-cyan-400/60 rounded-full"></span>
    </div>

    <div v-if="drawerOpen" class="fixed inset-0 z-50 flex">
      <aside class="w-72 max-w-[80%] bg-slate-900 border-r border-slate-800 p-4 overflow-y-auto">
        <div class="flex items-center justify-between mb-3">
          <h2 class="text-lg font-bold text-white">歷史對話</h2>
          <button
            type="button"
            aria-label="關閉歷史對話"
            class="text-cyan-400 text-sm font-bold focus:ring-2 focus:ring-cyan-400 rounded-lg px-2"
            @click="drawerOpen = false"
          >
            關閉
          </button>
        </div>
        <button
          type="button"
          class="w-full bg-cyan-500 hover:bg-cyan-600 text-slate-950 rounded-lg font-bold py-2 text-sm focus:ring-2 focus:ring-cyan-400"
          @click="newConversation"
        >
          新增對話
        </button>
        <ul class="mt-3 space-y-2">
          <li v-for="c in conversations" :key="c.id" class="bg-slate-900 border border-slate-800 rounded-xl shadow-lg shadow-cyan-950/20 p-3">
            <button type="button" class="w-full text-left" @click="switchConversation(c.id)">
              <p class="text-sm font-bold text-white truncate">{{ c.title || '新對話' }}</p>
              <p class="text-xs text-slate-300 font-normal">{{ fmtTime(c.updatedAt) }}</p>
            </button>
            <div v-if="confirmDeleteId === c.id" class="mt-2 flex items-center gap-2">
              <span class="text-xs text-slate-300 font-normal">確定刪除？</span>
              <button type="button" class="text-xs font-bold text-cyan-400 focus:ring-2 focus:ring-cyan-400 rounded-lg px-1" @click="confirmDeleteId = null">取消</button>
              <button type="button" class="bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold px-2 py-1" @click="deleteConversation(c.id)">刪除</button>
            </div>
            <button
              v-else
              type="button"
              aria-label="刪除對話"
              class="mt-2 text-xs font-bold text-rose-500 focus:ring-2 focus:ring-cyan-400 rounded-lg px-1"
              @click="confirmDeleteId = c.id"
            >
              刪除
            </button>
          </li>
        </ul>
      </aside>
      <div class="flex-1 bg-slate-950/80" @click="drawerOpen = false"></div>
    </div>

    <div
      v-if="toast"
      class="fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] bg-cyan-950/40 border border-cyan-800/60 text-cyan-200 rounded-xl px-4 py-2 text-sm font-bold"
      role="status"
    >
      {{ toast }}
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { useRouter, useRoute } from 'vue-router';

const router = useRouter();
const route = useRoute();
const KEY = 'chat_conversations_v1';
const suggestions = ['幫我加習慣', '幫我排行程', '檢查衝突'];

const conversations = ref([]);
const activeId = ref('');
const input = ref('');
const listEl = ref(null);
const taEl = ref(null);
const drawerOpen = ref(false);
const confirmDeleteId = ref(null);
const toast = ref('');
const openThinking = ref({});
const highlightId = ref(null);
const preview = ref(null);

const recording = ref(false);
const recordingMode = ref('');
const cancelArmed = ref(false);
const transcribing = ref(false);
const aiSending = ref(false);
const isWide = ref(false);
const updateWide = () => { try { isWide.value = window.innerWidth >= 768; } catch (e) { isWide.value = false; } };
const speechError = ref('');
const elapsed = ref(0);
let recTimer = null;
let pressTimer = null;
let pressStartX = 0;
let pressStartY = 0;
let pressPointerId = null;
let pressTarget = null;
let mediaStream = null;
let audioCtx = null;
let sourceNode = null;
let procNode = null;
let captureRate = 48000;
let pcmChunks = [];
let captureReady = false;
let toastTimer = null;
let chipTimer = null;
let hlTimer = null;

const zoomActive = ref(false);
const zoomIndex = ref(0);
let zoomTimer = null;
let zoomStartY = 0;
let zoomStartIndex = 0;

const active = computed(() => conversations.value.find(c => c.id === activeId.value) || null);
const messages = computed(() => active.value ? active.value.messages : []);
const userQuestions = computed(() => messages.value.filter(m => m.role === 'user'));
const timerText = computed(() => {
  const s = Math.floor(elapsed.value / 1000);
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
});

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function showToast(t) {
  toast.value = t;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.value = ''; }, 1800);
}

function fmtTime(ts) {
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    const arr = raw ? JSON.parse(raw) : [];
    conversations.value = Array.isArray(arr) ? arr : [];
  } catch (e) {
    conversations.value = [];
  }
  if (!conversations.value.length) {
    const c = { id: uid(), title: '', createdAt: Date.now(), updatedAt: Date.now(), messages: [] };
    conversations.value.push(c);
  }
  activeId.value = conversations.value[0].id;
}

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(conversations.value)); } catch (e) {}
}

function newConversation() {
  const c = { id: uid(), title: '', createdAt: Date.now(), updatedAt: Date.now(), messages: [] };
  conversations.value.unshift(c);
  activeId.value = c.id;
  drawerOpen.value = false;
  persist();
}

function switchConversation(id) {
  activeId.value = id;
  drawerOpen.value = false;
}

function deleteConversation(id) {
  conversations.value = conversations.value.filter(c => c.id !== id);
  confirmDeleteId.value = null;
  if (!conversations.value.length) {
    const c = { id: uid(), title: '', createdAt: Date.now(), updatedAt: Date.now(), messages: [] };
    conversations.value.push(c);
  }
  if (activeId.value === id) activeId.value = conversations.value[0].id;
  persist();
}

function autoGrow() {
  const el = taEl.value;
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 120) + 'px';
}

function fillSuggestion(s) {
  input.value = s;
  nextTick(autoGrow);
}

function scrollBottom() {
  nextTick(() => {
    if (listEl.value) listEl.value.scrollTop = listEl.value.scrollHeight;
  });
}

// 聊天室捲動：按了「↓ 最下」跳到最下面（列表不在底部時才顯示按鈕）
const showJumpBottom = ref(false);
function onListScroll(e) {
  const el = e && e.target ? e.target : listEl.value;
  if (!el) { showJumpBottom.value = false; return; }
  showJumpBottom.value = (el.scrollHeight - el.scrollTop - el.clientHeight) > 160;
}
function scrollToBottomBtn() {
  const el = listEl.value;
  if (!el) return;
  if (el.scrollTo) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  else el.scrollTop = el.scrollHeight;
  showJumpBottom.value = false;
}

function mockReply(text) {
  const t = text || '';
  if (t.includes('習慣')) {
    return {
      text: '好的，我幫你建立一個每日習慣。',
      thinking: '使用者提到「習慣」，判斷為新增習慣意圖，建議時間為晚間 21:00，時長 30 分鐘。',
      action: { title: '動作確認卡', text: '新增習慣：每天晚上 9 點閱讀 30 分鐘', resolved: false }
    };
  }
  if (t.includes('衝突')) {
    return {
      text: '我檢查了你的行程，週五下午有兩個時段重疊，建議調整其中一個。',
      thinking: '比對行程時間區間，發現 14:00-15:00 與 14:30-16:00 重疊。',
      action: { title: '動作確認卡', text: '調整行程：將「客戶會議」改至 16:30', resolved: false }
    };
  }
  if (t.includes('行程')) {
    return {
      text: '已為你草擬行程安排，請確認是否加入行事曆。',
      thinking: '解析日期與時間關鍵字，安排於下週一上午 10:00。',
      action: { title: '動作確認卡', text: '新增行程：下週一 10:00 專案討論', resolved: false }
    };
  }
  return { text: '收到，我會幫你記下來並安排後續處理。' };
}

// ---------- Function calling：讓 ChatPage 的真 AI 真的能寫入習慣／行程 ----------
const AI_TOOLS = [
  {
    name: 'list_habits',
    description: '列出 Agent 本地習慣庫（data/habits.json）的全部習慣（含 id、name、weekday、startTime、durationMinutes）。',
    parameters: { type: 'object', properties: {}, required: [] }
  },
  {
    name: 'add_habit',
    description: '新增一個習慣到 Agent 本地習慣庫。weekday 是星期幾陣列（0=週日、1=週一…6=週六），startTime 為 24 小時制 HH:MM，durationMinutes 為分鐘數。',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: '習慣名稱，例如「運動」' },
        weekday: { type: 'array', items: { type: 'integer' }, description: '星期幾（0=日..6=六），可多個' },
        startTime: { type: 'string', description: '開始時間 HH:MM（24小時制）' },
        durationMinutes: { type: 'integer', description: '持續分鐘數' },
        priority: { type: 'string', enum: ['high', 'medium', 'low'], description: '優先級（高／中／低；衝突時誰讓，預設 medium）' }
      },
      required: ['name', 'weekday', 'startTime', 'durationMinutes']
    }
  },
  {
    name: 'list_schedules',
    description: '列出 Agent 本地行程庫（/api/schedules）的行程（schedule_id、title、schedule_time、has_conflict、sync_status）。',
    parameters: { type: 'object', properties: {}, required: [] }
  },
  {
    name: 'add_schedule',
    description: '新增一個行程到 Agent 行程庫（/api/schedules），App 首頁／行事曆會同步顯示。schedule_time 格式 "YYYY-MM-DD HH:MM:SS"（台北時間）。',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: '行程標題' },
        schedule_time: { type: 'string', description: '開始時間 "YYYY-MM-DD HH:MM:SS"' }
      },
      required: ['title', 'schedule_time']
    }
  },
  {
    name: 'check_fit',
    description: '檢查某個行程時段是否與指定習慣時間衝突（呼叫 /api/fit）。habit_id 由 list_habits 的 id 取得；start/end 為 ISO 時間字串（如 2026-12-18T15:00:00+08:00）。',
    parameters: {
      type: 'object',
      properties: {
        habit_id: { type: 'string' },
        start: { type: 'string' },
        end: { type: 'string' }
      },
      required: ['habit_id', 'start', 'end']
    }
  }
];
const OPENAI_TOOLS = AI_TOOLS.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }));
const ANTHROPIC_TOOLS = AI_TOOLS.map(t => ({ name: t.name, description: t.description, input_schema: t.parameters }));

// 呼叫 Agent 的既有 API（先試 apiBase→lanUrl→publicUrl，再用 /api/...）；失敗回 {error}
async function executeToolCall(name, args) {
  const a = args && typeof args === 'object' ? args : {};
  try {
    if (name === 'list_habits') {
      try {
        const res = await sttAgentFetch('/api/habits');
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const list = await res.json();
        try { localStorage.setItem('habits_cache_v1', JSON.stringify(list)); } catch (e) {}
        return list;
      } catch (e) {
        // Agent 離線：改讀 App 本地習慣快取（habits_cache_v1），讓 AI 仍能判斷
        try {
          const cached = JSON.parse(localStorage.getItem('habits_cache_v1') || '[]');
          if (Array.isArray(cached)) return cached;
        } catch (err) {}
        throw e;
      }
    }
    if (name === 'add_habit') {
      const rawWeek = a.weekday !== undefined ? a.weekday : a.weekdays;
      let weekday = Array.isArray(rawWeek) ? rawWeek.map(Number) : (rawWeek === undefined ? [] : [Number(rawWeek)]);
      weekday = weekday.filter(n => Number.isInteger(n) && n >= 0 && n <= 6);
      const body = {
        name: String(a.name || '').trim(),
        weekday,
        startTime: String(a.startTime || '09:00'),
        durationMinutes: Math.max(1, Math.round(Number(a.durationMinutes) || 30)),
        priority: a.priority === 'high' || a.priority === 'low' ? a.priority : 'medium'
      };
      if (!body.name) throw new Error('name 必填');
      if (!body.weekday.length) throw new Error('weekday 必填（0..6）');
      if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(body.startTime)) throw new Error('startTime 需為 HH:MM');
      const res = await sttAgentFetch('/api/habits', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    }
    if (name === 'list_schedules') {
      const res = await sttAgentFetch('/api/schedules');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const list = await res.json();
      return Array.isArray(list) ? list.slice(-40) : list;
    }
    if (name === 'add_schedule') {
      const body = { title: String(a.title || '').trim(), schedule_time: String(a.schedule_time || a.time || '').trim() };
      if (!body.title) throw new Error('title 必填');
      if (!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(body.schedule_time)) throw new Error('schedule_time 需為 YYYY-MM-DD HH:MM:SS');
      const res = await sttAgentFetch('/api/schedules', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    }
    if (name === 'check_fit') {
      const body = { habitId: a.habit_id || a.habitId, event: { start: a.start, end: a.end } };
      if (!body.habitId) throw new Error('habit_id 必填');
      const res = await sttAgentFetch('/api/fit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    }
    return { error: 'unknown tool: ' + name };
  } catch (e) {
    return { error: String((e && e.message) || e) };
  }
}

function buildAiSystemPrompt() {
  let nowText = '';
  try {
    nowText = new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false });
  } catch (e) {
    nowText = new Date().toString();
  }
  return '你是「雙核 AI 通訊管家」的 AI 助理（繁體中文、回答精簡）。現在時間（台北）：' + nowText + '。'
    + '你可以呼叫工具真的新增習慣（add_habit → 寫進 habit-agent 的本地習慣庫 habits.json）、新增行程（add_schedule → 寫進 /api/schedules，App 首頁與行事曆會同步顯示）、查詢（list_habits／list_schedules）、以及檢查行程與習慣衝突（check_fit）。'
    + '當使用者要求加習慣、加行程、查衝突時，請務必實際呼叫工具，並依工具回傳的結果回覆；沒成功就據實說失敗。'
    + '使用者找你閒聊或問你是誰時，不需呼叫工具、直接簡短回答。星期代碼：0=週日、1=週一…6=週六。行程時間用 "YYYY-MM-DD HH:MM:SS"（台北時間）。'
    + '習慣有優先級 priority（high 高＝盡量保留、衝突時行程讓；medium 中＝預設；low 低＝可犧牲、衝突時習慣讓）；使用者指定優先級時，add_habit 要帶上 priority。';
}

function chatApiConfig() {
  try {
    const endpoint = String(localStorage.getItem('offline_endpoint') || '').trim();
    const model = String(localStorage.getItem('offline_model') || '').trim();
    const format = localStorage.getItem('offline_api_format') === 'anthropic' ? 'anthropic' : 'openai';
    const apiKey = String(localStorage.getItem('offline_api_key') || '').trim();
    if (!endpoint || !model || !apiKey) return null;
    return { endpoint, model, format, apiKey };
  } catch (e) { return null; }
}

// 真 API 回覆（含 function calling）：依「主 AI 模型核心」呼叫 OpenAI 相容或 Anthropic Messages API
async function requestAiReply(conv) {
  const cfg = chatApiConfig();
  if (!cfg) return null;
  const base = cfg.endpoint.replace(/\/+$/, '');
  const sys = buildAiSystemPrompt();
  const history = conv.messages
    .filter(x => x && (x.role === 'user' || x.role === 'ai') && typeof x.text === 'string' && x.text.trim())
    .slice(-12)
    .map(x => ({ role: x.role === 'ai' ? 'assistant' : 'user', content: x.text }));
  const opts = { method: 'POST' };
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') opts.signal = AbortSignal.timeout(60000);
  const MAX_STEPS = 5;

  if (cfg.format === 'anthropic') {
    const url = /\/v1$/.test(base) ? base + '/messages' : base + '/v1/messages';
    const msgs = [];
    for (const m of history) {
      const last = msgs[msgs.length - 1];
      if (last && last.role === m.role) last.content = String(last.content) + '\n' + m.content;
      else msgs.push({ role: m.role, content: m.content });
    }
    let thinking = '';
    const called = [];
    for (let step = 0; step < MAX_STEPS; step++) {
      const res = await fetch(url, {
        ...opts,
        headers: {
          'content-type': 'application/json',
          'x-api-key': cfg.apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true'
        },
        body: JSON.stringify({ model: cfg.model, max_tokens: 1024, system: sys, tools: ANTHROPIC_TOOLS, messages: msgs })
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      const blocks = Array.isArray(data && data.content) ? data.content : [];
      const text = blocks.filter(c => c && c.type === 'text' && c.text).map(c => c.text).join('\n').trim();
      const th = blocks.filter(c => c && c.type === 'thinking' && c.thinking).map(c => c.thinking).join('\n').trim();
      if (th) thinking = thinking ? thinking + '\n' + th : th;
      const toolUses = blocks.filter(c => c && c.type === 'tool_use');
      if (toolUses.length) {
        msgs.push({ role: 'assistant', content: blocks });
        const results = [];
        for (const tu of toolUses) {
          const out = await executeToolCall(tu.name, tu.input || {});
          called.push(tu.name + (out && out.error ? '（失敗：' + out.error + '）' : ''));
          results.push({ type: 'tool_result', tool_use_id: tu.id, content: JSON.stringify(out) });
        }
        msgs.push({ role: 'user', content: results });
        continue;
      }
      return { text: text || '（AI 沒有回覆內容）', thinking };
    }
    return { text: '（AI 工具呼叫次數過多，已停止；已呼叫：' + called.join('、') + '）', thinking };
  }

  // OpenAI 相容
  const messages = [{ role: 'system', content: sys }, ...history];
  let thinking = '';
  for (let step = 0; step < MAX_STEPS; step++) {
    const res = await fetch(base + '/chat/completions', {
      ...opts,
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + cfg.apiKey },
      body: JSON.stringify({ model: cfg.model, messages, tools: OPENAI_TOOLS, tool_choice: 'auto', stream: false })
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    const msg = data && data.choices && data.choices[0] && data.choices[0].message ? data.choices[0].message : {};
    if (typeof msg.reasoning_content === 'string' && msg.reasoning_content.trim()) {
      thinking = thinking ? thinking + '\n' + msg.reasoning_content.trim() : msg.reasoning_content.trim();
    }
    const calls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
    if (calls.length) {
      messages.push({ role: 'assistant', content: msg.content || '', tool_calls: calls });
      for (const tc of calls) {
        let args = {};
        try { args = JSON.parse((tc.function && tc.function.arguments) || '{}'); } catch (e) { args = {}; }
        const out = await executeToolCall((tc.function && tc.function.name) || '', args);
        messages.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify(out) });
      }
      continue;
    }
    const text = typeof msg.content === 'string' ? msg.content.trim() : '';
    return { text: text || '（AI 沒有回覆內容）', thinking };
  }
  return { text: '（AI 工具呼叫次數過多，已停止）', thinking };
}

async function send() {
  if (recording.value || transcribing.value || aiSending.value) return;
  const text = input.value.trim();
  if (!text || !active.value) return;
  const conv = active.value;
  const userMsg = { id: uid(), role: 'user', text };
  conv.messages.push(userMsg);
  if (!conv.title) conv.title = text.slice(0, 20);
  conv.updatedAt = Date.now();
  input.value = '';
  nextTick(autoGrow);
  scrollBottom();
  persist();

  const pushAi = (r) => {
    conv.messages.push({
      id: uid(),
      role: 'ai',
      text: r.text,
      thinking: r.thinking || '',
      action: r.action || null,
      pairedQuestion: text,
      pairedQuestionId: userMsg.id
    });
    conv.updatedAt = Date.now();
    persist();
    scrollBottom();
  };

  if (chatApiConfig()) {
    aiSending.value = true;
    scrollBottom();
    try {
      const r = await requestAiReply(conv);
      pushAi(r || { text: '（沒有取得回覆）' });
    } catch (e) {
      pushAi({ text: '無法取得 AI 回覆：' + ((e && e.message) || e) + '。請到設定頁確認「主 AI 模型核心」的端點、模型與 API Key。' });
    } finally {
      aiSending.value = false;
    }
    return;
  }

  setTimeout(() => { pushAi(mockReply(text)); }, 500);
}

function toggleThinking(id) {
  openThinking.value = { ...openThinking.value, [id]: !openThinking.value[id] };
}

function confirmAction(m) {
  m.action.resolved = true;
  showToast('已確認（示範）');
  persist();
}

function cancelAction(m) {
  m.action.resolved = true;
  showToast('已取消（示範）');
  persist();
}

function showPreview(m) {
  preview.value = { text: m.pairedQuestion, x: 16, y: 120 };
}

function hidePreview() {
  preview.value = null;
}

function startChipPress(m, e) {
  clearTimeout(chipTimer);
  chipTimer = setTimeout(() => showPreview(m), 400);
}

function endChipPress() {
  clearTimeout(chipTimer);
  hidePreview();
}

function jumpToQuestion(m) {
  // 優先以提問訊息 id 對應（重複文字也能跳到正確那則）；舊紀錄沒有 id 才退回文字比對
  const target = (m.pairedQuestionId && messages.value.find(x => x.id === m.pairedQuestionId && x.role === 'user'))
    || messages.value.find(x => x.role === 'user' && x.text === m.pairedQuestion);
  hidePreview();
  if (!target) { showToast('找不到對應的提問'); return; }
  highlightId.value = target.id;
  clearTimeout(hlTimer);
  hlTimer = setTimeout(() => { highlightId.value = null; }, 2000);
  nextTick(() => {
    const el = document.getElementById('msg-' + target.id);
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  });
}

function inputPressStart(e) {
  if (recording.value || transcribing.value) return;
  pressStartX = e.clientX;
  pressStartY = e.clientY;
  pressPointerId = e.pointerId;
  pressTarget = e.currentTarget || taEl.value;
  clearTimeout(pressTimer);
  pressTimer = setTimeout(() => { startRecording('hold'); }, 450);
}

function inputPressMove(e) {
  if (recording.value) {
    if (recordingMode.value === 'hold') {
      cancelArmed.value = (pressStartY - e.clientY) > 60;
    }
    return;
  }
  if (!pressTimer) return;
  if (Math.abs(e.clientX - pressStartX) > 12 || Math.abs(e.clientY - pressStartY) > 12) {
    clearTimeout(pressTimer);
    pressTimer = null;
  }
}

function inputPressEnd() {
  clearTimeout(pressTimer);
  pressTimer = null;
  if (recording.value && recordingMode.value === 'hold') {
    stopRecording(cancelArmed.value);
  }
}

function inputPressCancel() {
  clearTimeout(pressTimer);
  pressTimer = null;
  if (recording.value && recordingMode.value === 'hold') {
    stopRecording(true);
  }
}

// ---------- 實際語音轉文字：瀏覽器收 PCM → 16k 單聲道 WAV → 本地 Agent（DSH SenseVoice）辨識 ----------
const sttAgentCandidates = () => {
  const list = [];
  const push = (u) => {
    const v = String(u || '').replace(/\/+$/, '');
    if (v && !list.includes(v)) list.push(v);
  };
  push(localStorage.getItem('app_api_base'));
  try {
    const arr = JSON.parse(localStorage.getItem('agents') || '[]');
    const cur = Array.isArray(arr) ? arr[0] : null;
    if (cur) {
      push(cur.url);
      push(cur.lanUrl);
      push(cur.publicUrl);
    }
  } catch (e) {}
  return list;
};

const sttAgentFetch = async (path, opts = {}) => {
  const bases = sttAgentCandidates();
  if (!bases.length) throw new Error('尚未設定 Agent 位址，請先到設定頁配對');
  const token = localStorage.getItem('agent_token');
  let lastErr = null;
  for (const base of bases) {
    try {
      const res = await fetch(base + path, {
        ...opts,
        headers: { ...(token ? { 'x-agent-token': token } : {}), ...(opts.headers || {}) },
      });
      return res;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('連不上本地 Agent');
};

const micErrorMessage = (err) => {
  const name = (err && err.name) || '';
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
    return '麥克風權限被拒絕：請在瀏覽器／App 設定允許麥克風後再試一次。';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return '找不到可用的麥克風裝置。';
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return '麥克風無法開啟（' + (name || 'NotReadableError') + '）：可能被其他 App 或分頁佔用，或此 App／WebView 沒有麥克風權限或硬體被系統保留。請關閉其他錄音程式、確認系統與 App 已允許麥克風後重試。';
  }
  return '無法開始收音：' + ((err && err.message) || '未知錯誤');
};

function releaseCapture() {
  try { if (procNode) { procNode.onaudioprocess = null; procNode.disconnect(); } } catch (e) {}
  try { if (sourceNode) sourceNode.disconnect(); } catch (e) {}
  try { if (mediaStream && mediaStream.getTracks) mediaStream.getTracks().forEach((t) => { try { t.stop(); } catch (e) {} }); } catch (e) {}
  try { if (audioCtx && audioCtx.state !== 'closed') audioCtx.close(); } catch (e) {}
  procNode = null; sourceNode = null; mediaStream = null; audioCtx = null; captureReady = false;
}

function downsampleTo16k(input, inRate) {
  if (!input.length) return new Float32Array(0);
  if (inRate === 16000) return input;
  const ratio = inRate / 16000;
  const outLen = Math.max(1, Math.floor(input.length / ratio));
  const out = new Float32Array(outLen);
  let offset = 0;
  for (let i = 0; i < outLen; i++) {
    const next = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0, count = 0;
    for (let j = offset; j < next; j++) { sum += input[j]; count++; }
    out[i] = count ? sum / count : 0;
    offset = next;
  }
  return out;
}

function encodeWav16k(samples) {
  const dataLen = samples.length * 2;
  const buf = new ArrayBuffer(44 + dataLen);
  const view = new DataView(buf);
  const writeStr = (off, str) => { for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i)); };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataLen, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true);
  view.setUint32(28, 32000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataLen, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Uint8Array(buf);
}

function uint8ToBase64(u8) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < u8.length; i += chunk) {
    binary += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function transcribeChunks(chunks, rate) {
  transcribing.value = true;
  speechError.value = '';
  try {
    const total = chunks.reduce((n, c) => n + c.length, 0);
    if (!total) throw new Error('沒有收到聲音，請再試一次');
    const merged = new Float32Array(total);
    let off = 0;
    for (const c of chunks) { merged.set(c, off); off += c.length; }
    const wav = encodeWav16k(downsampleTo16k(merged, rate));
    const res = await sttAgentFetch('/api/stt', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ audio: uint8ToBase64(wav), language: 'zh' }),
    });
    let data = null;
    try { data = await res.json(); } catch (e) {}
    if (!res.ok) throw new Error((data && (data.message || data.error)) || ('HTTP ' + res.status));
    const text = String((data && data.text) || '').trim();
    if (!text) {
      showToast('沒有辨識到語音，請再試一次');
      return;
    }
    input.value = input.value.trim() ? input.value.replace(/\s+$/, '') + ' ' + text : text;
    nextTick(() => {
      autoGrow();
      if (taEl.value && taEl.value.focus) taEl.value.focus();
    });
    showToast('已轉成文字，請確認後送出');
  } catch (err) {
    speechError.value = '語音轉文字失敗：' + ((err && err.message) || '未知錯誤');
  } finally {
    transcribing.value = false;
  }
}

async function startRecording(mode = 'tap') {
  pressTimer = null;
  clearTimeout(pressTimer);
  if (recording.value || transcribing.value) return;
  recordingMode.value = mode;
  cancelArmed.value = false;
  speechError.value = '';
  if (mode === 'hold' && pressTarget && pressTarget.setPointerCapture && pressPointerId !== null) {
    try { pressTarget.setPointerCapture(pressPointerId); } catch (e) {}
  }
  try {
    if (taEl.value && taEl.value.blur) taEl.value.blur();
  } catch (e) {}
  try {
    const sel = window.getSelection && window.getSelection();
    if (sel && sel.removeAllRanges) sel.removeAllRanges();
  } catch (e) {}
  recording.value = true;
  elapsed.value = 0;
  pcmChunks = [];
  captureReady = false;
  clearInterval(recTimer);
  recTimer = setInterval(() => {
    elapsed.value += 100;
    if (elapsed.value >= 60000 && recording.value) stopRecording(false);
  }, 100);
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('此瀏覽器不支援麥克風收音（需要 HTTPS 或 localhost 環境）');
    }
    // 先在 pointer/click 手勢內同步建立並唤醒 AudioContext（iOS Safari 需要手勢才能啟動音訊）。
    try {
      const AC0 = window.AudioContext || window.webkitAudioContext;
      if (AC0) {
        audioCtx = new AC0();
        if (audioCtx.state === 'suspended') { try { audioCtx.resume(); } catch (e) {} }
      }
    } catch (e) {}
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    mediaStream = stream;
    if (!recording.value) { releaseCapture(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw new Error('此瀏覽器不支援音訊擷取（AudioContext）');
    if (!audioCtx || audioCtx.state === 'closed') audioCtx = new AC();
    if (audioCtx.state === 'suspended') { try { await audioCtx.resume(); } catch (e) {} }
    captureRate = audioCtx.sampleRate || 48000;
    sourceNode = audioCtx.createMediaStreamSource(stream);
    procNode = audioCtx.createScriptProcessor(4096, 1, 1);
    procNode.onaudioprocess = (ev) => {
      if (!recording.value) return;
      const ch = ev.inputBuffer.getChannelData(0);
      pcmChunks.push(new Float32Array(ch));
    };
    sourceNode.connect(procNode);
    const muteGain = audioCtx.createGain();
    muteGain.gain.value = 0;
    procNode.connect(muteGain);
    muteGain.connect(audioCtx.destination);
    captureReady = true;
  } catch (err) {
    if (recording.value) {
      recording.value = false;
      recordingMode.value = '';
      cancelArmed.value = false;
      clearInterval(recTimer);
      recTimer = null;
      releaseCapture();
      speechError.value = micErrorMessage(err);
    }
  }
}

function stopRecording(cancel = false) {
  if (!recording.value) return;
  const mode = recordingMode.value;
  const isCancel = cancel === true || (mode === 'hold' && cancelArmed.value);
  recording.value = false;
  recordingMode.value = '';
  cancelArmed.value = false;
  clearInterval(recTimer);
  recTimer = null;
  if (pressTarget && pressPointerId !== null && pressTarget.releasePointerCapture) {
    try { pressTarget.releasePointerCapture(pressPointerId); } catch (e) {}
  }
  pressPointerId = null;
  pressTarget = null;
  const hadAudio = captureReady && pcmChunks.length > 0;
  const chunks = pcmChunks;
  const rate = captureRate;
  pcmChunks = [];
  releaseCapture();
  if (isCancel) {
    showToast('已取消收音');
    return;
  }
  if (!hadAudio) {
    showToast('沒有收到聲音，請再試一次');
    return;
  }
  transcribeChunks(chunks, rate);
}

function onMicClick() {
  if (transcribing.value) {
    showToast('正在轉成文字，請稍候…');
    return;
  }
  if (recording.value) {
    if (recordingMode.value === 'hold') {
      showToast('正在長按收音，請放開輸入框完成');
      return;
    }
    stopRecording(false);
    return;
  }
  startRecording('tap');
}

function zoomDown(e) {
  e.preventDefault();
  if (e.currentTarget && e.currentTarget.setPointerCapture) {
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) {}
  }
  zoomStartY = e.clientY;
  zoomStartIndex = zoomIndex.value;
  clearTimeout(zoomTimer);
  zoomTimer = setTimeout(() => {
    zoomActive.value = true;
    zoomIndex.value = Math.min(zoomStartIndex, Math.max(0, userQuestions.value.length - 1));
  }, 350);
}

function zoomMove(e) {
  if (!zoomActive.value) return;
  const total = userQuestions.value.length;
  if (!total) return;
  const delta = Math.round((zoomStartY - e.clientY) / 40);
  zoomIndex.value = Math.max(0, Math.min(total - 1, zoomStartIndex + delta));
}

function jumpToUserIndex(idx) {
  const total = userQuestions.value.length;
  if (!total) return;
  const i = Math.max(0, Math.min(total - 1, idx));
  zoomIndex.value = i;
  const q = userQuestions.value[i];
  if (!q) return;
  highlightId.value = q.id;
  clearTimeout(hlTimer);
  hlTimer = setTimeout(() => { highlightId.value = null; }, 2000);
  nextTick(() => {
    const el = document.getElementById('msg-' + q.id);
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  });
}

function zoomUp() {
  clearTimeout(zoomTimer);
  if (zoomActive.value) {
    jumpToUserIndex(zoomIndex.value);
  } else {
    // 輕點一下：直接跳到下一個提問（循環），不必長按
    const total = userQuestions.value.length;
    if (total) jumpToUserIndex((zoomIndex.value + 1) % total);
  }
  zoomActive.value = false;
}

function zoomCancel() {
  clearTimeout(zoomTimer);
  zoomActive.value = false;
}

function goHome() {
  router.push('/');
}

watch(messages, () => { persist(); }, { deep: true });

const onVoiceVisibilityChange = () => {
  if (document.visibilityState !== 'visible' && recording.value) stopRecording(true);
};
const onVoicePageHide = () => { if (recording.value) stopRecording(true); };

onMounted(() => {
  load();
  updateWide();
  window.addEventListener('resize', updateWide);
  document.addEventListener('visibilitychange', onVoiceVisibilityChange);
  window.addEventListener('pagehide', onVoicePageHide);
  scrollBottom();
  // 從審核中心「跳到聊天室對應訊息」帶來的 deep link：?conv=<對話id>&msg=<訊息id>
  const qconv = route && route.query && route.query.conv ? String(route.query.conv) : '';
  const qmsg = route && route.query && route.query.msg ? String(route.query.msg) : '';
  if (qconv && conversations.value.some((c) => c.id === qconv)) {
    activeId.value = qconv;
    drawerOpen.value = false;
  }
  if (qmsg) {
    nextTick(() => {
      const target = messages.value.find((x) => x.id === qmsg);
      if (!target) return;
      highlightId.value = qmsg;
      clearTimeout(hlTimer);
      hlTimer = setTimeout(() => { highlightId.value = null; }, 2500);
      nextTick(() => {
        const el = document.getElementById('msg-' + qmsg);
        if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      });
    });
  }
});
onBeforeUnmount(() => {
  clearInterval(recTimer);
  releaseCapture();
  window.removeEventListener('resize', updateWide);
  document.removeEventListener('visibilitychange', onVoiceVisibilityChange);
  window.removeEventListener('pagehide', onVoicePageHide);
  clearTimeout(pressTimer);
  clearTimeout(toastTimer);
  clearTimeout(chipTimer);
  clearTimeout(hlTimer);
  clearTimeout(zoomTimer);
});
</script>

<style>
@keyframes wave {
  0%, 100% { height: 20%; }
  50% { height: 100%; }
}
.wave-bar {
  height: 20%;
  animation: wave 0.9s ease-in-out infinite;
}
.wave-bar:nth-child(2) { animation-delay: 0.1s; }
.wave-bar:nth-child(3) { animation-delay: 0.2s; }
.wave-bar:nth-child(4) { animation-delay: 0.3s; }
.wave-bar:nth-child(5) { animation-delay: 0.4s; }
.wave-bar:nth-child(6) { animation-delay: 0.5s; }
.wave-bar:nth-child(7) { animation-delay: 0.6s; }
</style>
