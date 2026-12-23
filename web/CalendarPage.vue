<template>
  <div class="space-y-6 pb-24">
    <div class="flex flex-wrap items-center justify-between gap-4">
      <h1 class="text-2xl font-bold text-white">行事曆與行程管理</h1>
      <button 
        @click="openCreateModal" 
        class="bg-cyan-500 hover:bg-cyan-600 text-slate-950 rounded-lg font-bold px-4 py-2 transition-colors">
        新增行程
      </button>
    </div>

    <div v-if="isLoading" class="space-y-4">
      <div class="bg-slate-900 border-slate-800 rounded-xl shadow-lg shadow-cyan-950/20 p-6 animate-pulse space-y-4">
        <div class="h-6 bg-slate-800 rounded w-1/3"></div>
        <div class="grid grid-cols-7 gap-2">
          <div v-for="i in 35" :key="i" class="h-10 bg-slate-800 rounded"></div>
        </div>
      </div>
    </div>

    <div v-else-if="errorMessage" class="bg-rose-600/20 border border-rose-500/50 text-rose-200 rounded-xl p-4 flex justify-between items-center">
      <span>{{ errorMessage }}</span>
      <button @click="loadSchedules" class="bg-rose-600 hover:bg-rose-500 text-white rounded-lg px-3 py-1 font-bold">重試</button>
    </div>

    <div v-else class="space-y-6">
      <div class="bg-slate-900 border-slate-800 rounded-xl shadow-lg shadow-cyan-950/20 p-4 space-y-4">
        <div class="flex items-center justify-between gap-2 text-white">
          <button @click="prevMonth" class="px-3 py-1 bg-slate-800 rounded-lg hover:bg-slate-700 font-bold" aria-label="上個月">&lt;</button>
          <div class="flex items-center gap-2">
            <select :value="currentYear" @change="onYearSelect($event)" class="bg-slate-950 border border-slate-800 rounded-lg px-2 py-1.5 text-sm font-bold text-cyan-400">
              <option v-for="y in viewYearOptions" :key="y" :value="y">{{ y }} 年</option>
            </select>
            <select :value="currentMonth" @change="onMonthSelect($event)" class="bg-slate-950 border border-slate-800 rounded-lg px-2 py-1.5 text-sm font-bold text-cyan-400">
              <option v-for="m in 12" :key="m" :value="m - 1">{{ m }} 月</option>
            </select>
          </div>
          <button @click="nextMonth" class="px-3 py-1 bg-slate-800 rounded-lg hover:bg-slate-700 font-bold" aria-label="下個月">&gt;</button>
        </div>
        <p class="text-[11px] text-slate-500 font-normal">可直接選年份、月份跳到該月；假日資料會自動抓取該年份（Agent → 公開行事曆 → 本機快取）。</p>
        <div class="grid grid-cols-7 gap-1 text-center text-slate-400 font-bold text-sm">
          <span>日</span><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span>
        </div>
        <div class="grid grid-cols-7 gap-1">
          <button
            v-for="(dayObj, idx) in calendarDays"
            :key="idx"
            @click="selectDate(dayObj)"
            :disabled="!dayObj.isCurrentMonth"
            :title="holidayNameOnDate(dayObj.dateStr) || observanceNameOnDate(dayObj.dateStr)"
            class="h-12 rounded-lg flex flex-col items-center justify-center text-sm transition-colors relative"
            :class="[
              !dayObj.isCurrentMonth ? 'text-slate-600 opacity-40 cursor-default' : 'text-slate-200 hover:bg-slate-800',
              isSelectedDate(dayObj.dateStr) ? 'bg-cyan-500/20 border border-cyan-400 text-white font-bold' : '',
              isHolidayOnDate(dayObj.dateStr) ? 'text-rose-300' : '',
              isObservanceOnDate(dayObj.dateStr) ? 'text-amber-300' : ''
            ]"
          >
            <span>{{ dayObj.day }}</span>
            <span v-if="hasSchedulesOnDate(dayObj.dateStr)" class="absolute bottom-1 w-1.5 h-1.5 rounded-full bg-cyan-400"></span>
            <span v-if="isHolidayOnDate(dayObj.dateStr)" class="absolute top-1 left-1 w-1.5 h-1.5 rounded-full bg-rose-400" title="放假節日"></span>
            <span v-else-if="isObservanceOnDate(dayObj.dateStr)" class="absolute top-1 left-1 w-1.5 h-1.5 rounded-full bg-amber-300" title="紀念／節日（未放假）"></span>
            <span v-if="hasConflictOnDate(dayObj.dateStr)" class="absolute top-1 right-1 w-2 h-2 rounded-full bg-amber-500" title="衝突警示（與習慣時段重疊）"></span>
          </button>
        </div>
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400 font-normal pt-1">
          <span>🔴 放假節日{{ calendarRegionLabel ? '（' + calendarRegionLabel + '）' : '' }}</span>
          <span>🟡 紀念／節日（未放假）</span>
          <span class="text-cyan-400">● 左下＝有行程</span>
          <span class="text-amber-400">● 右上＝衝突警示（本地演算法比對習慣時段，{{ autoConflictCheck ? '已開啟' : '已關閉' }}）</span>
        </div>
        <p v-if="selectedHolidayName" class="text-[11px] text-rose-300 font-normal">{{ selectedDateStr }}：{{ selectedHolidayName }}（放假）</p>
        <p v-else-if="selectedObservanceName" class="text-[11px] text-amber-300 font-normal">{{ selectedDateStr }}：{{ selectedObservanceName }}（紀念／節日，未放假）</p>
        <p v-if="holidaySource === 'public' || holidaySource === 'cache'" class="text-[11px] text-amber-300/90 font-normal">{{ holidaySource === 'public' ? 'Agent 未連線：假日資料已改由公開行事曆直接取得（並存本機快取）。' : 'Agent 與公開行事曆都連不上：顯示本機快取的假日資料。' }}</p>
        <p v-if="holidayError" class="text-[11px] text-rose-300 font-normal">{{ holidayError }}</p>
      </div>

      <div class="bg-slate-900 border-slate-800 rounded-xl shadow-lg shadow-cyan-950/20 p-4 space-y-4">
        <div class="flex items-center justify-between">
          <h2 class="text-lg font-bold text-white">{{ selectedDateStr }} 行程清單</h2>
          <span class="text-sm text-cyan-400 font-normal">共 {{ selectedDateSchedules.length }} 筆</span>
        </div>

        <div v-if="selectedDateSchedules.length === 0" class="text-center py-8 text-slate-400 font-normal">
          當日無行程紀錄，可點擊上方「新增行程」或點選日期新增。
        </div>

        <div v-else class="space-y-3">
          <div 
            v-for="sch in selectedDateSchedules" 
            :key="sch.schedule_id"
            class="bg-cyan-950/40 border-cyan-800/60 text-cyan-200 rounded-xl p-4 border flex flex-wrap items-center justify-between gap-3"
          >
            <div class="space-y-1">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="font-bold text-white text-base">{{ sch.title }}</span>
                <span v-if="sch.has_conflict" class="bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs px-2 py-0.5 rounded-lg font-bold">
                  AI 衝突警示
                </span>
                <span v-if="sch.sync_status === 'pending_sync'" class="bg-amber-500 text-slate-950 text-xs px-2 py-0.5 rounded-lg font-bold">
                  ☁️ 待同步
                </span>
                <span v-else class="text-xs text-slate-400 font-normal">(已同步)</span>
              </div>
              <div class="text-sm text-cyan-300 font-normal whitespace-nowrap tabular-nums">
                時間：{{ sch.schedule_time }}
              </div>
            </div>
            <div class="flex items-center gap-2">
              <button @click="openEditModal(sch)" class="bg-cyan-500 hover:bg-cyan-600 text-slate-950 font-bold px-3 py-1.5 rounded-lg text-sm">
                修改
              </button>
              <button @click="promptDelete(sch)" class="bg-rose-600 hover:bg-rose-500 text-white font-bold px-3 py-1.5 rounded-lg text-sm">
                刪除
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 新增/修改行程 Modal -->
    <div v-if="isModalOpen" class="fixed inset-0 bg-slate-950/80 flex items-center justify-center p-4 z-50">
      <div class="bg-slate-900 rounded-2xl border border-slate-800 w-full max-w-md p-6 space-y-4 shadow-lg shadow-cyan-950/20">
        <h2 class="text-lg font-bold text-white">{{ isEditing ? '修改行程' : '新增行程' }}</h2>
        
        <form @submit.prevent="saveSchedule" class="space-y-4">
          <div class="space-y-1">
            <label class="text-sm text-slate-300 font-normal">行程標題</label>
            <input 
              v-model="form.title" 
              type="text" 
              required 
              placeholder="請輸入行程標題" 
              class="border-slate-800 rounded-lg focus:ring-2 focus:ring-cyan-400 w-full bg-slate-950 text-white p-2.5 border"
            />
          </div>

          <div class="space-y-1">
            <label class="text-sm text-slate-300 font-normal">行程時間</label>
            <div class="grid grid-cols-3 gap-2">
              <select :value="formParts.year" @change="setFormPart('year', $event.target.value)" class="border-slate-800 rounded-lg focus:ring-2 focus:ring-cyan-400 w-full bg-slate-950 text-white p-2 border text-sm font-normal">
                <option v-for="y in formYearOptions" :key="y" :value="y">{{ y }} 年</option>
              </select>
              <select :value="formParts.month" @change="setFormPart('month', $event.target.value)" class="border-slate-800 rounded-lg focus:ring-2 focus:ring-cyan-400 w-full bg-slate-950 text-white p-2 border text-sm font-normal">
                <option v-for="m in 12" :key="m" :value="m">{{ m }} 月</option>
              </select>
              <select :value="formParts.day" @change="setFormPart('day', $event.target.value)" class="border-slate-800 rounded-lg focus:ring-2 focus:ring-cyan-400 w-full bg-slate-950 text-white p-2 border text-sm font-normal">
                <option v-for="d in formDaysInMonth" :key="d" :value="d">{{ d }} 日</option>
              </select>
            </div>
            <div class="grid grid-cols-2 gap-2 mt-2">
              <select :value="formParts.hour" @change="setFormPart('hour', $event.target.value)" class="border-slate-800 rounded-lg focus:ring-2 focus:ring-cyan-400 w-full bg-slate-950 text-white p-2 border text-sm font-normal">
                <option v-for="h in 24" :key="h" :value="h - 1">{{ pad2(h - 1) }} 時</option>
              </select>
              <select :value="formParts.minute" @change="setFormPart('minute', $event.target.value)" class="border-slate-800 rounded-lg focus:ring-2 focus:ring-cyan-400 w-full bg-slate-950 text-white p-2 border text-sm font-normal">
                <option v-for="mi in 60" :key="mi" :value="mi - 1">{{ pad2(mi - 1) }} 分</option>
              </select>
            </div>
            <p class="text-[11px] text-slate-500 font-normal mt-1">直接選年、月、日、時、分；日期超過當月天數會自動調整到月底。</p>
          </div>

          <div class="flex items-center gap-2 pt-2">
            <input v-model="form.has_conflict" type="checkbox" id="conflict-chk" class="rounded border-slate-800 bg-slate-950 text-cyan-500 focus:ring-cyan-400" />
            <label for="conflict-chk" class="text-sm text-slate-300 font-normal">保留衝突標記（只在自動檢測關閉時使用）</label>
          </div>
          <p class="text-[11px] text-slate-400 font-normal leading-relaxed">儲存時會用本地演算法比對習慣：相同星期且時段重疊（以開始後 60 分鐘計），就在該行程標示橘色「衝突警示」。不需要 AI 模型；設定頁「自動衝突檢測」預設開啟。</p>

          <div class="flex justify-end gap-3 pt-4">
            <button type="button" @click="closeModal" class="px-4 py-2 bg-slate-800 text-slate-300 rounded-lg hover:bg-slate-700 font-bold">
              取消
            </button>
            <button type="submit" class="bg-cyan-500 hover:bg-cyan-600 text-slate-950 font-bold px-4 py-2 rounded-lg">
              確認儲存
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- 刪除確認 Modal -->
    <div v-if="isDeleteModalOpen" class="fixed inset-0 bg-slate-950/80 flex items-center justify-center p-4 z-50">
      <div class="bg-slate-900 rounded-2xl border border-slate-800 w-full max-w-sm p-6 space-y-4 shadow-lg shadow-cyan-950/20">
        <h2 class="text-lg font-bold text-white">確認刪除</h2>
        <p class="text-slate-300 font-normal text-sm">您確定要刪除此行程嗎？此動作無法復原。</p>
        <div class="flex justify-end gap-3 pt-2">
          <button @click="closeDeleteModal" class="px-4 py-2 bg-slate-800 text-slate-300 rounded-lg hover:bg-slate-700 font-bold">
            取消
          </button>
          <button @click="executeDelete" class="bg-rose-600 hover:bg-rose-500 text-white font-bold px-4 py-2 rounded-lg">
            確定刪除
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';

const isLoading = ref(true);
const errorMessage = ref('');
const schedules = ref([]);

const pad2 = (n) => String(n).padStart(2, '0');
const localDateStr = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const currentDate = ref(new Date());
const selectedDateStr = ref(localDateStr(new Date()));

const isModalOpen = ref(false);
const isEditing = ref(false);
const currentEditId = ref(null);

const isDeleteModalOpen = ref(false);
const pendingDeleteSchedule = ref(null);

const form = ref({
  title: '',
  schedule_time: '',
  has_conflict: false,
  sync_status: 'synced'
});

const currentYear = computed(() => currentDate.value.getFullYear());
const currentMonth = computed(() => currentDate.value.getMonth());
const viewYearOptions = computed(() => {
  const base = new Date().getFullYear();
  const ys = [];
  for (let y = base - 3; y <= base + 6; y++) ys.push(y);
  if (!ys.includes(currentYear.value)) ys.push(currentYear.value);
  return ys.sort((a, b) => a - b);
});
const formParts = computed(() => {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(form.value.schedule_time || '');
  const now = new Date();
  if (!m) return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate(), hour: now.getHours(), minute: now.getMinutes() };
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]), hour: Number(m[4]), minute: Number(m[5]) };
});
const formDaysInMonth = computed(() => new Date(formParts.value.year, formParts.value.month, 0).getDate());
const formYearOptions = computed(() => {
  const base = new Date().getFullYear();
  const ys = [];
  for (let y = base - 3; y <= base + 6; y++) ys.push(y);
  if (!ys.includes(formParts.value.year)) ys.push(formParts.value.year);
  return ys.sort((a, b) => a - b);
});
const setFormPart = (part, value) => {
  const p = { ...formParts.value, [part]: Number(value) };
  if (!Number.isFinite(p[part])) return;
  const maxD = new Date(p.year, p.month, 0).getDate();
  if (p.day > maxD) p.day = maxD;
  form.value.schedule_time = `${p.year}-${pad2(p.month)}-${pad2(p.day)}T${pad2(p.hour)}:${pad2(p.minute)}`;
};

const calendarDays = computed(() => {
  const year = currentYear.value;
  const month = currentMonth.value;
  const firstDayIndex = new Date(year, month, 1).getDay();
  const lastDay = new Date(year, month + 1, 0).getDate();
  
  const days = [];
  const prevLastDay = new Date(year, month, 0).getDate();
  
  for (let i = firstDayIndex - 1; i >= 0; i--) {
    const d = prevLastDay - i;
    const m = month === 0 ? 11 : month - 1;
    const y = month === 0 ? year - 1 : year;
    days.push({
      day: d,
      dateStr: `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      isCurrentMonth: false
    });
  }

  for (let i = 1; i <= lastDay; i++) {
    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(i).padStart(2, '0')}`;
    days.push({
      day: i,
      dateStr,
      isCurrentMonth: true
    });
  }

  const remaining = 42 - days.length;
  for (let i = 1; i <= remaining; i++) {
    const m = month === 11 ? 0 : month + 1;
    const y = month === 11 ? year + 1 : year;
    days.push({
      day: i,
      dateStr: `${y}-${String(m + 1).padStart(2, '0')}-${String(i).padStart(2, '0')}`,
      isCurrentMonth: false
    });
  }

  return days;
});

const selectedDateSchedules = computed(() => {
  return schedules.value.filter(s => {
    if (!s.schedule_time) return false;
    return s.schedule_time.slice(0, 10) === selectedDateStr.value;
  });
});

async function loadSchedules() {
  isLoading.value = true;
  errorMessage.value = '';
  try {
    const res = await window.dataStore.list('wa326503b8b1489a8_0_schedule', { limit: 100 });
    const localRows = res.rows || [];
    const remoteRows = await fetchRemoteSchedules();
    schedules.value = remoteRows ? mergeSchedules(localRows, remoteRows) : localRows;
  } catch (err) {
    errorMessage.value = '讀取行程失敗，請檢查網路或稍後再試。';
  } finally {
    isLoading.value = false;
  }
}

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

// 跨 App 行程同步：以 schedule_id 去重、後端優先，本地只補後端沒有的；任何同步失敗都靜默容錯。
const SCHEDULE_TABLE = 'wa326503b8b1489a8_0_schedule';
const scheduleKey = (s) => String((s && (s.schedule_id || s.id)) || '');
const mergeSchedules = (localRows, remoteRows) => {
  const remote = (Array.isArray(remoteRows) ? remoteRows : [])
    .filter((r) => r && (r.schedule_id || r.id))
    .map((r) => ({ ...r, schedule_id: r.schedule_id || r.id }));
  const remoteIds = new Set(remote.map(scheduleKey));
  return remote.concat((Array.isArray(localRows) ? localRows : []).filter((s) => !remoteIds.has(scheduleKey(s))));
};
const fetchRemoteSchedules = async () => {
  try {
    const res = await agentFetch('/api/schedules', { cache: 'no-store' });
    if (!res.ok) return null;
    const list = await res.json();
    return Array.isArray(list) ? list : null;
  } catch (e) {
    return null; // Agent 離線／失敗：只用本地行程
  }
};
const syncCreateSchedule = async (localId, payload) => {
  try {
    const res = await agentFetch('/api/schedules', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) return;
    const remote = await res.json().catch(() => null);
    const remoteId = remote && (remote.schedule_id || remote.id);
    // 後端會配發新的 id：把本地那筆的 schedule_id 對齊，避免下次載入重複顯示。
    if (remoteId && localId && String(remoteId) !== String(localId)) {
      try {
        await window.dataStore.update(SCHEDULE_TABLE, { schedule_id: localId }, { schedule_id: remoteId });
      } catch (e) { /* 對齊失敗不影響本地資料 */ }
    }
  } catch (e) { /* Agent 離線：保留本地行程，不阻斷操作 */ }
};
const syncUpdateSchedule = async (sid, payload) => {
  if (!sid) return;
  try {
    const res = await agentFetch('/api/schedules/' + encodeURIComponent(sid), {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload)
    });
    // 後端沒有這筆（例如之前離線新增、尚未上傳）：改用 POST 補建，並對齊本地 id。
    if (res.status === 404) await syncCreateSchedule(sid, payload);
  } catch (e) { /* Agent 離線：保留本地修改，不阻斷操作 */ }
};
const syncDeleteSchedule = async (sid) => {
  if (!sid) return;
  try {
    await agentFetch('/api/schedules/' + encodeURIComponent(sid), { method: 'DELETE' });
  } catch (e) { /* Agent 離線：本地已刪除，不阻斷操作 */ }
};

const holidays = ref([]);
const holidayError = ref('');
const holidaySource = ref('');
const REGION_ZH = { TW:'台灣', JP:'日本', KR:'韓國', HK:'香港', MO:'澳門', CN:'中國大陸', SG:'新加坡', MY:'馬來西亞', TH:'泰國', VN:'越南', PH:'菲律賓', ID:'印尼', IN:'印度', BN:'汶萊', KH:'柬埔寨', LA:'寮國', MM:'緬甸', MN:'蒙古', KZ:'哈薩克', US:'美國', CA:'加拿大', MX:'墨西哥', BR:'巴西', AR:'阿根廷', CL:'智利', CO:'哥倫比亞', PE:'秘魯', GB:'英國', IE:'愛爾蘭', FR:'法國', DE:'德國', ES:'西班牙', PT:'葡萄牙', IT:'義大利', NL:'荷蘭', BE:'比利時', LU:'盧森堡', CH:'瑞士', AT:'奧地利', SE:'瑞典', NO:'挪威', DK:'丹麥', FI:'芬蘭', IS:'冰島', PL:'波蘭', CZ:'捷克', SK:'斯洛伐克', HU:'匈牙利', SI:'斯洛維尼亞', HR:'克羅埃西亞', RS:'塞爾維亞', BA:'波士尼亞與赫塞哥維納', ME:'蒙特內哥羅', MK:'北馬其頓', AL:'阿爾巴尼亞', GR:'希臘', RO:'羅馬尼亞', BG:'保加利亞', UA:'烏克蘭', BY:'白俄羅斯', MD:'摩爾多瓦', RU:'俄羅斯', TR:'土耳其', CY:'賽普勒斯', MT:'馬爾他', EE:'愛沙尼亞', LV:'拉脫維亞', LT:'立陶宛', AU:'澳洲', NZ:'紐西蘭', FJ:'斐濟', PG:'巴布亞紐幾內亞', EG:'埃及', ZA:'南非', NG:'奈及利亞', KE:'肯亞', MA:'摩洛哥', TN:'突尼西亞', DZ:'阿爾及利亞', ET:'衣索比亞', GH:'迦納', TZ:'坦尚尼亞', UG:'烏干達', ZW:'辛巴威', ZM:'尚比亞', MZ:'莫三比克', AO:'安哥拉', SN:'塞內加爾', CI:'象牙海岸', CM:'喀麥隆', IL:'以色列', IQ:'伊拉克', AZ:'亞塞拜然', GE:'喬治亞', AM:'亞美尼亞', PK:'巴基斯坦', BD:'孟加拉', LK:'斯里蘭卡', NP:'尼泊爾' };
const TZ_REGION = {
  'Asia/Taipei': 'TW', 'Asia/Tokyo': 'JP', 'Asia/Seoul': 'KR', 'Asia/Hong_Kong': 'HK', 'Asia/Macau': 'MO',
  'Asia/Shanghai': 'CN', 'Asia/Chongqing': 'CN', 'Asia/Urumqi': 'CN', 'Asia/Harbin': 'CN',
  'Asia/Singapore': 'SG', 'Asia/Kuala_Lumpur': 'MY', 'Asia/Kuching': 'MY', 'Asia/Bangkok': 'TH',
  'Asia/Ho_Chi_Minh': 'VN', 'Asia/Saigon': 'VN', 'Asia/Manila': 'PH',
  'Asia/Jakarta': 'ID', 'Asia/Pontianak': 'ID', 'Asia/Makassar': 'ID', 'Asia/Jayapura': 'ID',
  'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'Asia/Dhaka': 'BD', 'Asia/Karachi': 'PK', 'Asia/Kathmandu': 'NP',
  'Asia/Colombo': 'LK', 'Asia/Yangon': 'MM', 'Asia/Phnom_Penh': 'KH', 'Asia/Vientiane': 'LA', 'Asia/Brunei': 'BN',
  'Asia/Ulaanbaatar': 'MN', 'Asia/Hovd': 'MN', 'Asia/Almaty': 'KZ', 'Asia/Aqtobe': 'KZ', 'Asia/Atyrau': 'KZ',
  'Asia/Oral': 'KZ', 'Asia/Qostanay': 'KZ', 'Asia/Qyzylorda': 'KZ', 'Asia/Tashkent': 'UZ', 'Asia/Samarkand': 'UZ',
  'Asia/Bishkek': 'KG', 'Asia/Dushanbe': 'TJ', 'Asia/Ashgabat': 'TM', 'Asia/Kabul': 'AF', 'Asia/Nicosia': 'CY',
  'Asia/Dubai': 'AE', 'Asia/Riyadh': 'SA', 'Asia/Qatar': 'QA', 'Asia/Kuwait': 'KW', 'Asia/Bahrain': 'BH',
  'Asia/Muscat': 'OM', 'Asia/Jerusalem': 'IL', 'Asia/Tel_Aviv': 'IL', 'Asia/Amman': 'JO', 'Asia/Beirut': 'LB',
  'Asia/Damascus': 'SY', 'Asia/Baghdad': 'IQ', 'Asia/Tehran': 'IR', 'Asia/Baku': 'AZ', 'Asia/Tbilisi': 'GE', 'Asia/Yerevan': 'AM',
  'Europe/London': 'GB', 'Europe/Dublin': 'IE', 'Europe/Paris': 'FR', 'Europe/Berlin': 'DE', 'Europe/Madrid': 'ES',
  'Europe/Lisbon': 'PT', 'Atlantic/Azores': 'PT', 'Atlantic/Madeira': 'PT', 'Europe/Rome': 'IT', 'Europe/Amsterdam': 'NL',
  'Europe/Brussels': 'BE', 'Europe/Vienna': 'AT', 'Europe/Zurich': 'CH', 'Europe/Stockholm': 'SE', 'Europe/Oslo': 'NO',
  'Europe/Copenhagen': 'DK', 'Europe/Helsinki': 'FI', 'Europe/Warsaw': 'PL', 'Europe/Prague': 'CZ', 'Europe/Bratislava': 'SK',
  'Europe/Budapest': 'HU', 'Europe/Bucharest': 'RO', 'Europe/Sofia': 'BG', 'Europe/Athens': 'GR', 'Europe/Istanbul': 'TR',
  'Europe/Moscow': 'RU', 'Europe/Kaliningrad': 'RU', 'Europe/Samara': 'RU', 'Asia/Yekaterinburg': 'RU', 'Asia/Novosibirsk': 'RU',
  'Asia/Krasnoyarsk': 'RU', 'Asia/Irkutsk': 'RU', 'Asia/Yakutsk': 'RU', 'Asia/Vladivostok': 'RU', 'Asia/Magadan': 'RU', 'Asia/Kamchatka': 'RU',
  'Europe/Kyiv': 'UA', 'Europe/Kiev': 'UA', 'Europe/Minsk': 'BY', 'Europe/Chisinau': 'MD', 'Europe/Riga': 'LV', 'Europe/Vilnius': 'LT',
  'Europe/Tallinn': 'EE', 'Europe/Ljubljana': 'SI', 'Europe/Zagreb': 'HR', 'Europe/Belgrade': 'RS', 'Europe/Sarajevo': 'BA',
  'Europe/Skopje': 'MK', 'Europe/Podgorica': 'ME', 'Europe/Tirane': 'AL', 'Europe/Malta': 'MT', 'Europe/Luxembourg': 'LU',
  'Europe/Reykjavik': 'IS', 'Europe/Andorra': 'AD', 'Europe/Monaco': 'MC', 'Europe/Vaduz': 'LI', 'Europe/San_Marino': 'SM', 'Europe/Vatican': 'VA',
  'America/New_York': 'US', 'America/Chicago': 'US', 'America/Denver': 'US', 'America/Los_Angeles': 'US', 'America/Phoenix': 'US',
  'America/Anchorage': 'US', 'America/Detroit': 'US', 'America/Boise': 'US', 'America/Juneau': 'US', 'America/Nome': 'US', 'America/Sitka': 'US',
  'America/Indiana/Indianapolis': 'US', 'America/Indiana/Knox': 'US', 'America/Kentucky/Louisville': 'US', 'America/Honolulu': 'US', 'Pacific/Honolulu': 'US',
  'America/Toronto': 'CA', 'America/Vancouver': 'CA', 'America/Edmonton': 'CA', 'America/Winnipeg': 'CA', 'America/Halifax': 'CA',
  'America/St_Johns': 'CA', 'America/Regina': 'CA', 'America/Whitehorse': 'CA', 'America/Yellowknife': 'CA', 'America/Iqaluit': 'CA', 'America/Moncton': 'CA', 'America/Glace_Bay': 'CA',
  'America/Mexico_City': 'MX', 'America/Tijuana': 'MX', 'America/Monterrey': 'MX', 'America/Cancun': 'MX', 'America/Chihuahua': 'MX', 'America/Mazatlan': 'MX', 'America/Merida': 'MX',
  'America/Bogota': 'CO', 'America/Lima': 'PE', 'America/Santiago': 'CL', 'America/Argentina/Buenos_Aires': 'AR', 'America/Buenos_Aires': 'AR',
  'America/Argentina/Cordoba': 'AR', 'America/Cordoba': 'AR', 'America/Argentina/Mendoza': 'AR', 'America/Mendoza': 'AR', 'America/Argentina/Salta': 'AR', 'America/Argentina/Tucuman': 'AR',
  'America/Sao_Paulo': 'BR', 'America/Manaus': 'BR', 'America/Fortaleza': 'BR', 'America/Recife': 'BR', 'America/Bahia': 'BR', 'America/Belem': 'BR', 'America/Cuiaba': 'BR', 'America/Porto_Velho': 'BR', 'America/Rio_Branco': 'BR', 'America/Noronha': 'BR',
  'America/Caracas': 'VE', 'America/Guayaquil': 'EC', 'America/La_Paz': 'BO', 'America/Asuncion': 'PY', 'America/Montevideo': 'UY',
  'America/Panama': 'PA', 'America/Costa_Rica': 'CR', 'America/Guatemala': 'GT', 'America/El_Salvador': 'SV', 'America/Tegucigalpa': 'HN', 'America/Managua': 'NI',
  'America/Havana': 'CU', 'America/Santo_Domingo': 'DO', 'America/Puerto_Rico': 'PR', 'America/Jamaica': 'JM', 'America/Port-au-Prince': 'HT',
  'America/Port_of_Spain': 'TT', 'America/Barbados': 'BB', 'America/Nassau': 'BS', 'America/Belize': 'BZ', 'America/Guyana': 'GY', 'America/Paramaribo': 'SR',
  'America/Aruba': 'AW', 'America/Curacao': 'CW', 'America/Cayenne': 'GF', 'America/Martinique': 'MQ', 'America/Guadeloupe': 'GP',
  'Australia/Sydney': 'AU', 'Australia/Melbourne': 'AU', 'Australia/Brisbane': 'AU', 'Australia/Perth': 'AU', 'Australia/Adelaide': 'AU',
  'Australia/Darwin': 'AU', 'Australia/Hobart': 'AU', 'Australia/Canberra': 'AU', 'Australia/Lord_Howe': 'AU', 'Australia/Broken_Hill': 'AU', 'Australia/Eucla': 'AU', 'Australia/Lindeman': 'AU',
  'Pacific/Auckland': 'NZ', 'Pacific/Fiji': 'FJ', 'Pacific/Port_Moresby': 'PG', 'Pacific/Noumea': 'NC', 'Pacific/Tahiti': 'PF', 'Pacific/Saipan': 'MP',
  'Africa/Cairo': 'EG', 'Africa/Johannesburg': 'ZA', 'Africa/Lagos': 'NG', 'Africa/Nairobi': 'KE', 'Africa/Casablanca': 'MA', 'Africa/El_Aaiun': 'MA',
  'Africa/Tunis': 'TN', 'Africa/Algiers': 'DZ', 'Africa/Addis_Ababa': 'ET', 'Africa/Accra': 'GH', 'Africa/Dar_es_Salaam': 'TZ', 'Africa/Kampala': 'UG',
  'Africa/Harare': 'ZW', 'Africa/Lusaka': 'ZM', 'Africa/Maputo': 'MZ', 'Africa/Luanda': 'AO', 'Africa/Dakar': 'SN', 'Africa/Abidjan': 'CI',
  'Africa/Douala': 'CM', 'Africa/Kinshasa': 'CD', 'Africa/Brazzaville': 'CG', 'Africa/Porto-Novo': 'BJ', 'Africa/Ouagadougou': 'BF', 'Africa/Bamako': 'ML',
  'Africa/Niamey': 'NE', 'Africa/Nouakchott': 'MR', 'Africa/Lome': 'TG', 'Africa/Libreville': 'GA', 'Africa/Maseru': 'LS', 'Africa/Mbabane': 'SZ',
  'Africa/Gaborone': 'BW', 'Africa/Windhoek': 'NA', 'Africa/Antananarivo': 'MG', 'Africa/Kigali': 'RW', 'Africa/Bujumbura': 'BI', 'Africa/Juba': 'SS',
  'Africa/Khartoum': 'SD', 'Africa/Tripoli': 'LY', 'Africa/Mogadishu': 'SO', 'Africa/Asmara': 'ER', 'Africa/Djibouti': 'DJ', 'Indian/Mauritius': 'MU', 'Indian/Maldives': 'MV',
};
const REGION_PREFIX = [['Australia/', 'AU'], ['America/Argentina/', 'AR'], ['America/Indiana/', 'US'], ['America/Kentucky/', 'US'], ['America/North_Dakota/', 'US']];
const detectRegion = () => {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (TZ_REGION[tz]) return TZ_REGION[tz];
    for (const [p, r] of REGION_PREFIX) { if (tz.startsWith(p)) return r; }
    return 'TW';
  } catch (e) { return 'TW'; }
};
const calendarRegion = ref('TW');
const calendarRegionLabel = computed(() => REGION_ZH[calendarRegion.value] || calendarRegion.value);
const resolveRegion = () => {
  const saved = localStorage.getItem('calendar_region') || 'auto';
  return saved === 'auto' ? detectRegion() : saved;
};
const HOLIDAY_CACHE_PREFIX = 'holidays_cache_v1_';
const readHolidayCache = (region, year) => {
  try {
    const raw = localStorage.getItem(HOLIDAY_CACHE_PREFIX + region + '_' + year);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    return obj && Array.isArray(obj.list) && obj.list.length ? obj : null;
  } catch (e) { return null; }
};
const writeHolidayCache = (region, year, list) => {
  try { localStorage.setItem(HOLIDAY_CACHE_PREFIX + region + '_' + year, JSON.stringify({ list, at: Date.now() })); } catch (e) {}
};
const mapTaiwanCalendar = (data) => (Array.isArray(data) ? data : []).map((x) => {
  const name = String(x.description || x.name || '').trim();
  const off = !!x.isHoliday;
  return { date: x.date, isHoliday: off, kind: off ? (name ? 'holiday' : 'weekend') : 'workday', name };
});
const mapNagerHolidays = (data) => {
  const byDate = new Map();
  for (const x of Array.isArray(data) ? data : []) {
    const types = Array.isArray(x.types) ? x.types : [];
    const off = types.length === 0 || types.includes('Public') || types.includes('Bank');
    const item = { date: String(x.date || '').replace(/-/g, ''), isHoliday: off, kind: off ? 'holiday' : 'observance', name: x.localName || x.name || '', types };
    const prev = byDate.get(item.date);
    if (!prev || (off && !prev.isHoliday)) byDate.set(item.date, item);
  }
  return [...byDate.values()];
};
const fetchHolidaysFromPublic = async (region, year) => {
  if (region === 'TW') {
    const urls = [
      'https://cdn.jsdelivr.net/gh/ruyut/TaiwanCalendar@master/data/' + year + '.json',
      'https://raw.githubusercontent.com/ruyut/TaiwanCalendar/master/data/' + year + '.json'
    ];
    let lastErr = null;
    for (const u of urls) {
      try {
        const r = await fetch(u, { cache: 'no-store' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const list = mapTaiwanCalendar(await r.json());
        if (list.length) return list;
      } catch (e) { lastErr = e; }
    }
    if (lastErr && String(lastErr.message || '').includes('404')) throw new Error(year + ' 年的台灣行事曆尚未公布');
    throw lastErr || new Error('TaiwanCalendar 沒有資料');
  }
  const r = await fetch('https://date.nager.at/api/v3/PublicHolidays/' + year + '/' + encodeURIComponent(region), { cache: 'no-store' });
  if (!r.ok) throw new Error('Nager.Date HTTP ' + r.status);
  return mapNagerHolidays(await r.json());
};
let holidayReqSeq = 0;
const loadHolidays = async (yearArg) => {
  const seq = ++holidayReqSeq;
  holidayError.value = '';
  const region = resolveRegion();
  const year = Number(yearArg) || currentYear.value || new Date().getFullYear();
  let got = false;
  let lastErr = null;
  try {
    const res = await agentFetch('/api/holidays?region=' + encodeURIComponent(region) + '&year=' + year);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const jj = await res.json();
    if (seq !== holidayReqSeq) return;
    calendarRegion.value = jj.region || region;
    holidays.value = jj.holidays || [];
    writeHolidayCache(calendarRegion.value, year, holidays.value);
    holidaySource.value = 'agent';
    got = true;
  } catch (e) { lastErr = e; }
  if (!got) {
    try {
      const list = await fetchHolidaysFromPublic(region, year);
      if (!list || !list.length) throw new Error('公開資料源沒有資料');
      if (seq !== holidayReqSeq) return;
      calendarRegion.value = region;
      holidays.value = list;
      writeHolidayCache(region, year, list);
      holidaySource.value = 'public';
      got = true;
    } catch (e) { lastErr = e; }
  }
  if (!got) {
    if (seq !== holidayReqSeq) return;
    const cached = readHolidayCache(region, year);
    if (cached) {
      calendarRegion.value = region;
      holidays.value = cached.list;
      holidaySource.value = 'cache';
      got = true;
    }
  }
  if (!got) {
    if (seq !== holidayReqSeq) return;
    holidayError.value = '假日資料目前無法取得（Agent 與公開行事曆都連不上：' + (lastErr && lastErr.message ? lastErr.message : '未知錯誤') + '），不影響行程';
  }
};
const isHolidayOnDate = (dateStr) => {
  const key = String(dateStr || '').replace(/-/g, '');
  return holidays.value.some((h) => h.date === key && h.kind === 'holiday');
};
const holidayNameOnDate = (dateStr) => {
  const key = String(dateStr || '').replace(/-/g, '');
  const h = holidays.value.find((x) => x.date === key && x.kind === 'holiday');
  return h ? h.name : '';
};
const isObservanceOnDate = (dateStr) => {
  const key = String(dateStr || '').replace(/-/g, '');
  return holidays.value.some((h) => h.date === key && h.kind === 'observance');
};
const observanceNameOnDate = (dateStr) => {
  const key = String(dateStr || '').replace(/-/g, '');
  const h = holidays.value.find((x) => x.date === key && x.kind === 'observance');
  return h ? h.name : '';
};
const selectedHolidayName = computed(() => holidayNameOnDate(selectedDateStr.value));
const selectedObservanceName = computed(() => observanceNameOnDate(selectedDateStr.value));
const autoConflictCheck = ref(localStorage.getItem('auto_conflict_check') !== '0');
const conflictHabits = ref([]);
const loadConflictHabits = async () => {
  try {
    const res = await agentFetch('/api/habits');
    if (res.ok) {
      const list = await res.json();
      conflictHabits.value = Array.isArray(list) ? list : [];
      try { localStorage.setItem('conflict_habits_cache_v1', JSON.stringify(conflictHabits.value)); } catch (e) {}
      return;
    }
  } catch (e) {}
  try {
    const raw = localStorage.getItem('conflict_habits_cache_v1');
    const c = raw ? JSON.parse(raw) : [];
    conflictHabits.value = Array.isArray(c) ? c : [];
  } catch (e) { conflictHabits.value = []; }
};
async function computeConflict() {
  autoConflictCheck.value = localStorage.getItem('auto_conflict_check') !== '0';
  if (!autoConflictCheck.value) return !!form.value.has_conflict;
  if (!conflictHabits.value.length) return false;
  const start = new Date(form.value.schedule_time || '');
  if (isNaN(start.getTime())) return false;
  const end = new Date(start.getTime() + 60 * 60000);
  for (const h of conflictHabits.value) {
    try {
      const res = await agentFetch('/api/fit', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ habitId: h.id, event: { title: form.value.title, start: start.toISOString(), end: end.toISOString() } })
      });
      if (res.ok) {
        const r = await res.json();
        if (r.fit === false) return true;
      }
    } catch (e) { /* ignore */ }
  }
  return false;
}
const onRegionChanged = () => {
  loadHolidays();
};
const onSchedulesChanged = () => {
  if (!isLoading.value) loadSchedules();
};
const onVisibilityChange = () => {
  if (document.visibilityState !== 'visible') return;
  loadHolidays();
  if (!isLoading.value) loadSchedules();
};

function setViewDate(year, month) {
  const y = Number(year);
  const m = Number(month);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return;
  const prevYear = currentYear.value;
  const next = new Date(y, m, 1);
  currentDate.value = next;
  const ny = next.getFullYear();
  const nm = next.getMonth();
  const now = new Date();
  const day = ny === now.getFullYear() && nm === now.getMonth() ? now.getDate() : 1;
  selectedDateStr.value = localDateStr(new Date(ny, nm, day));
  if (ny !== prevYear) loadHolidays();
}

function prevMonth() {
  setViewDate(currentYear.value, currentMonth.value - 1);
}

function nextMonth() {
  setViewDate(currentYear.value, currentMonth.value + 1);
}

function onYearSelect(e) {
  setViewDate(Number(e.target.value), currentMonth.value);
}

function onMonthSelect(e) {
  setViewDate(currentYear.value, Number(e.target.value));
}

function selectDate(dayObj) {
  if (dayObj.isCurrentMonth) {
    selectedDateStr.value = dayObj.dateStr;
  }
}

function isSelectedDate(dateStr) {
  return selectedDateStr.value === dateStr;
}

function hasSchedulesOnDate(dateStr) {
  return schedules.value.some(s => s.schedule_time && s.schedule_time.slice(0, 10) === dateStr);
}

function hasConflictOnDate(dateStr) {
  return schedules.value.some(s => s.schedule_time && s.schedule_time.slice(0, 10) === dateStr && s.has_conflict);
}

function openCreateModal() {
  isEditing.value = false;
  currentEditId.value = null;
  form.value = {
    title: '',
    schedule_time: `${selectedDateStr.value}T09:00`,
    has_conflict: false,
    sync_status: 'synced'
  };
  isModalOpen.value = true;
}

function openEditModal(sch) {
  isEditing.value = true;
  currentEditId.value = sch.schedule_id;
  form.value = {
    title: sch.title,
    schedule_time: sch.schedule_time ? sch.schedule_time.replace(' ', 'T').slice(0, 16) : '',
    has_conflict: Boolean(sch.has_conflict),
    sync_status: sch.sync_status || 'synced'
  };
  isModalOpen.value = true;
}

function closeModal() {
  isModalOpen.value = false;
}

async function saveSchedule() {
  try {
    const conflict = await computeConflict();
    const payload = {
      title: form.value.title,
      schedule_time: form.value.schedule_time.includes('T') ? form.value.schedule_time.replace('T', ' ') + ':00' : form.value.schedule_time,
      has_conflict: conflict ? 1 : 0,
      sync_status: form.value.sync_status
    };

    if (isEditing.value && currentEditId.value !== null) {
      const sid = currentEditId.value;
      try {
        await window.dataStore.update(SCHEDULE_TABLE, { schedule_id: sid }, payload);
      } catch (e) { /* 後端獨有、本地還沒有的行程：仍要 PUT 回 Agent */ }
      isModalOpen.value = false;
      await syncUpdateSchedule(sid, payload);
    } else {
      const created = await window.dataStore.create(SCHEDULE_TABLE, payload);
      isModalOpen.value = false;
      let localId = created && (created.schedule_id || created.id);
      if (!localId) {
        try {
          const r = await window.dataStore.list(SCHEDULE_TABLE, { limit: 100 });
          const hit = (r.rows || []).filter((x) => x.title === payload.title && x.schedule_time === payload.schedule_time).slice(-1)[0];
          localId = hit && (hit.schedule_id || hit.id);
        } catch (e) {}
      }
      await syncCreateSchedule(localId, payload);
    }
    await loadSchedules();
    window.dispatchEvent(new Event('habit-schedule-changed'));
  } catch (err) {
    alert('操作失敗，請保留原資料並重試。');
  }
}

function promptDelete(sch) {
  pendingDeleteSchedule.value = sch;
  isDeleteModalOpen.value = true;
}

function closeDeleteModal() {
  isDeleteModalOpen.value = false;
  pendingDeleteSchedule.value = null;
}

async function executeDelete() {
  if (!pendingDeleteSchedule.value) return;
  const sid = pendingDeleteSchedule.value.schedule_id || pendingDeleteSchedule.value.id;
  try {
    try {
      await window.dataStore.remove(SCHEDULE_TABLE, { schedule_id: sid });
    } catch (e) { /* 後端獨有、本地沒有的行程：仍要 DELETE 到 Agent */ }
    isDeleteModalOpen.value = false;
    pendingDeleteSchedule.value = null;
    await syncDeleteSchedule(sid);
    await loadSchedules();
    window.dispatchEvent(new Event('habit-schedule-changed'));
  } catch (err) {
    alert('刪除行程失敗，請重試。');
  }
}

onMounted(() => {
  loadSchedules();
  loadHolidays();
  autoConflictCheck.value = localStorage.getItem('auto_conflict_check') !== '0';
  loadConflictHabits();
  window.addEventListener('habit-region-changed', onRegionChanged);
  window.addEventListener('storage', onRegionChanged);
  window.addEventListener('habit-schedule-changed', onSchedulesChanged);
  window.addEventListener('focus', onVisibilityChange);
  document.addEventListener('visibilitychange', onVisibilityChange);
});

onUnmounted(() => {
  window.removeEventListener('habit-region-changed', onRegionChanged);
  window.removeEventListener('storage', onRegionChanged);
  window.removeEventListener('habit-schedule-changed', onSchedulesChanged);
  window.removeEventListener('focus', onVisibilityChange);
  document.removeEventListener('visibilitychange', onVisibilityChange);
});
</script>
