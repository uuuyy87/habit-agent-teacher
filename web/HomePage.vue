<template>
  <div class="space-y-6 pb-20">
    <div class="flex items-center justify-between">
      <h1 class="text-2xl font-bold text-white">雙核 AI 通訊管家</h1>
      <div class="flex items-center space-x-2">
        <button :class="backendMode === 'api' ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300'" class="px-2 py-1 text-xs font-bold rounded-lg" @click="toggleBackendMode">{{ backendMode === 'api' ? '後端：本地 Agent' : '後端：本地儲存' }}</button>
        <button :class="isOnline ? 'bg-emerald-600 text-white' : 'bg-amber-500 text-slate-950'" class="px-3 py-1 text-xs font-bold rounded-lg transition-colors flex items-center space-x-1" @click="toggleConnectionMode">
        <span class="w-2 h-2 rounded-full" :class="isOnline ? 'bg-white' : 'bg-slate-950'"></span>
        <span>{{ isOnline ? ('已連線 · ' + (connectedRoute ? connectedRoute.label : 'Agent')) : '離線模式 (待同步)' }}</span>
      </button>
      </div>
    </div>

    <div v-if="!isOnline" class="bg-cyan-950/40 border-cyan-800/60 text-cyan-200 rounded-xl p-3 text-sm flex items-center justify-between">
      <span>目前處於離線狀態，所有輸入與操作將暫存於本地，連線後將自動同步至 PC Agent。</span>
      <span class="font-bold underline cursor-pointer" @click="syncOfflineData">立即同步</span>
    </div>

    <div v-if="isLoading" class="space-y-4 animate-pulse">
      <div class="h-48 bg-slate-900 border-slate-800 rounded-xl shadow-lg shadow-cyan-950/20"></div>
      <div class="h-32 bg-slate-900 border-slate-800 rounded-xl shadow-lg shadow-cyan-950/20"></div>
    </div>

    <template v-else>
      <div class="bg-slate-900 border-slate-800 rounded-xl shadow-lg shadow-cyan-950/20 p-4 space-y-4">
        <div class="flex items-center justify-between">
          <h2 class="text-lg font-bold text-white">月曆與行程檢視</h2>
          <button class="bg-cyan-500 hover:bg-cyan-600 text-slate-950 rounded-lg font-bold px-3 py-1 text-xs" @click="openScheduleModal()">新增行程</button>
        </div>
        <div class="grid grid-cols-7 gap-1 text-center text-xs text-slate-300 font-normal">
          <div v-for="d in ['日','一','二','三','四','五','六']" :key="d" class="py-1 font-bold text-cyan-400">{{ d }}</div>
          <div v-for="day in calendarDays" :key="day.dateStr" @click="!day.isEmpty && (selectedDate = day.dateStr)" class="py-2 rounded-lg transition-colors flex flex-col items-center justify-center" :class="[day.isEmpty ? 'pointer-events-none' : 'cursor-pointer', selectedDate === day.dateStr ? 'bg-cyan-500 text-slate-950 font-bold' : 'hover:bg-slate-800 text-slate-300']">
            <span>{{ day.dayNum }}</span>
            <span v-if="day.hasSchedule" class="w-1.5 h-1.5 rounded-full bg-cyan-400 mt-0.5"></span>
            <span v-else class="w-1.5 h-1.5 mt-0.5"></span>
            <span v-if="day.isHoliday" class="w-1 h-1 rounded-full bg-rose-400 mt-0.5" title="放假節日"></span>
            <span v-else-if="day.isObservance" class="w-1 h-1 rounded-full bg-amber-300 mt-0.5" title="紀念／節日（未放假）"></span>
            <span v-else class="w-1 h-1 mt-0.5"></span>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400 font-normal pt-1">
          <span>🔴 放假節日</span>
          <span>🟡 紀念／節日（未放假）</span>
          <span class="text-cyan-400">● 有行程</span>
          <span class="text-amber-400">衝突警示＝本地演算法比對習慣時段（{{ autoConflictCheck ? '已開啟' : '已關閉' }}）</span>
        </div>
        <p v-if="selectedHolidayName" class="text-[11px] text-rose-300 font-normal">{{ selectedDate }}：{{ selectedHolidayName }}（放假）</p>
        <p v-else-if="selectedObservanceName" class="text-[11px] text-amber-300 font-normal">{{ selectedDate }}：{{ selectedObservanceName }}（紀念／節日，未放假）</p>
        <p v-if="holidaySource === 'public' || holidaySource === 'cache'" class="text-[11px] text-amber-300/90 font-normal">{{ holidaySource === 'public' ? 'Agent 未連線：假日資料已改由公開行事曆直接取得（並存本機快取）。' : 'Agent 與公開行事曆都連不上：顯示本機快取的假日資料。' }}</p>
        <p v-if="holidayError" class="text-[11px] text-rose-300 font-normal">{{ holidayError }}</p>
        <div class="border-t border-slate-800 pt-3 space-y-2">
          <div class="flex justify-between items-center text-sm font-bold text-cyan-400">
            <span>{{ selectedDate }} 行程清單</span>
            <span class="text-xs text-slate-300 font-normal">{{ currentDaySchedules.length }} 個行程</span>
          </div>
          <div v-if="currentDaySchedules.length === 0" class="text-xs text-slate-300 font-normal py-4 text-center">當日無行程紀錄，點擊上方新增行程。</div>
          <div v-for="sch in currentDaySchedules" :key="sch.schedule_id" class="bg-cyan-950/40 border-cyan-800/60 text-cyan-200 rounded-xl p-3 flex items-center justify-between text-sm">
            <div>
              <div class="font-bold flex items-center space-x-2">
                <span>{{ sch.title }}</span>
                <span v-if="sch.has_conflict" class="bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg px-1.5 py-0.5 text-[10px]">衝突警示</span>
                <span v-if="sch.sync_status === 'pending_sync'" class="bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded px-1.5 py-0.5 text-[10px]">☁️ 待同步</span>
              </div>
              <div class="text-xs text-slate-300 font-normal">{{ sch.schedule_time }}</div>
            </div>
            <div class="flex space-x-2">
              <button class="text-cyan-400 text-xs font-bold" @click="openScheduleModal(sch)">編輯</button>
              <button class="text-rose-500 text-xs font-bold" @click="promptDeleteSchedule(sch)">刪除</button>
            </div>
          </div>
        </div>
      </div>

      <div class="bg-slate-900 border-slate-800 rounded-xl shadow-lg shadow-cyan-950/20 p-4 space-y-3">
        <div class="flex items-center justify-between">
          <h2 class="text-lg font-bold text-white">習慣追蹤（本地 Agent）</h2>
          <span class="text-xs text-cyan-400">{{ habits.length }} 個習慣</span>
        </div>
        <div v-if="habitError" class="text-xs text-rose-300 bg-rose-950/40 border border-rose-800/60 rounded-lg p-2">{{ habitError }}</div>
        <div v-else-if="habits.length === 0" class="text-xs text-slate-300 font-normal py-2">尚無習慣。</div>
        <div v-for="h in habits" :key="h.id" class="bg-cyan-950/40 border-cyan-800/60 text-cyan-200 rounded-xl p-3 text-sm">
          <div class="font-bold flex items-center gap-2">
            <span>{{ h.name }}</span>
            <span class="text-[10px] px-1.5 py-0.5 rounded font-bold" :class="h.priority === 'high' ? 'bg-rose-500 text-slate-950' : h.priority === 'low' ? 'bg-slate-700 text-slate-200' : 'bg-amber-500 text-slate-950'">{{ h.priority === 'high' ? '優先級 高' : h.priority === 'low' ? '優先級 低' : '優先級 中' }}</span>
          </div>
          <div class="text-xs text-slate-300 font-normal">週{{ ['日','一','二','三','四','五','六'][h.weekday?.[0]] ?? '?' }} {{ h.startTime }} 起 {{ h.durationMinutes }} 分鐘</div>
        </div>
        <button v-if="backendMode === 'api'" class="bg-cyan-500 hover:bg-cyan-600 text-slate-950 rounded-lg font-bold px-3 py-1 text-xs" @click="openHabitForm">+ 新增習慣</button>
        <div v-else class="text-xs text-slate-400 font-normal">切到「後端：本地 Agent」才能讀寫習慣。</div>
      </div>

      <div class="bg-slate-900 border-slate-800 rounded-xl shadow-lg shadow-cyan-950/20 p-4 space-y-3">
        <div class="flex items-center justify-between">
          <h2 class="text-lg font-bold text-white">推播通知與審核</h2>
          <span class="text-xs text-cyan-400">{{ pendingNotifications.length }} 則待審核</span>
        </div>
        <div v-if="pendingNotifications.length === 0" class="text-xs text-slate-300 font-normal py-2">目前沒有需要審核的推播通知。</div>
        <div v-for="notif in pendingNotifications" :key="notif.notification_id" class="bg-cyan-950/40 border-cyan-800/60 text-cyan-200 rounded-xl p-3 space-y-3">
          <div class="text-sm text-slate-300 font-normal">{{ notif.content }}</div>
          <div class="flex space-x-2 justify-end">
            <button class="bg-rose-600 hover:bg-rose-500 text-white rounded-lg px-3 py-1 text-xs font-bold" @click="confirmAudit(notif, 'rejected')">拒絕</button>
            <button class="bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg px-3 py-1 text-xs font-bold" @click="confirmAudit(notif, 'approved')">核准發送</button>
          </div>
        </div>
      </div>

      <div class="bg-slate-900 border-slate-800 rounded-xl shadow-lg shadow-cyan-950/20 p-4 space-y-3">
        <h2 class="text-lg font-bold text-white">AI 對話與指令輸入</h2>
        <div class="space-y-2 max-h-48 overflow-y-auto pr-1">
          <div v-for="conv in conversations" :key="conv.conversation_id" class="text-xs p-2 rounded-lg" :class="conv.input_type === 'voice' ? 'bg-cyan-950/40 border border-cyan-800/60 text-cyan-200' : 'bg-slate-800 text-slate-300'">
            <div class="font-bold text-cyan-400 mb-0.5">{{ conv.input_type === 'voice' ? '語音指令' : '文字指令' }} <span v-if="conv.sync_status === 'pending_sync'" class="text-[10px] font-normal text-amber-400">(待同步)</span></div>
            <div>{{ conv.input_content }}</div>
          </div>
        </div>

        <!-- 收音／轉文字面板：在輸入列上方，不遮住麥克風與送出按鈕 -->
        <div
          v-if="recording || transcribing"
          class="bg-slate-950/60 border border-cyan-700/60 rounded-xl px-4 py-3 flex flex-col items-center gap-2"
          role="status"
          aria-live="polite"
        >
          <template v-if="recording">
            <div class="flex items-end gap-1 h-10" aria-hidden="true">
              <span v-for="n in 7" :key="n" class="wave-bar w-1.5 bg-cyan-400 rounded-full"></span>
            </div>
            <p class="text-white text-xl font-bold tabular-nums">{{ homeTimerText }}</p>
            <p class="text-xs font-bold" :class="recordingMode === 'hold' && cancelArmed ? 'text-rose-400' : 'text-slate-300 font-normal'">
              {{ recordingMode === 'hold' ? (cancelArmed ? '放開取消收音' : '收音中… 鬆手完成，上滑取消') : '收音中… 輕點右側麥克風按鈕（停止圖示）完成' }}
            </p>
            <button type="button" class="text-[11px] text-slate-400 underline" @click="stopRecording(true)">取消收音</button>
          </template>
          <template v-else>
            <div class="text-cyan-300 text-sm font-bold">正在把語音轉成文字…</div>
            <p class="text-xs text-slate-300 font-normal">由本地 Agent 的語音模型辨識，完成後文字會放進輸入框</p>
          </template>
        </div>

        <div v-if="speechError" class="bg-rose-950/40 border border-rose-800/60 text-rose-200 rounded-xl px-3 py-2 text-xs font-normal" role="alert">
          {{ speechError }}
        </div>

        <div class="flex items-end gap-2 pt-2">
          <input
            ref="homeInputEl"
            v-model="inputContent"
            type="text"
            placeholder="手動輸入行程或指令…（長按可語音）"
            :readonly="recording || transcribing"
            class="flex-1 min-w-0 bg-slate-950 border-slate-800 rounded-lg focus:ring-2 focus:ring-cyan-400 text-sm text-white px-3 py-2 border font-normal"
            @keyup.enter="sendConversation('text')"
            @pointerdown="inputPressStart"
            @pointermove="inputPressMove"
            @pointerup="inputPressEnd"
            @pointercancel="inputPressCancel"
            @pointerleave="inputPressEnd"
            @contextmenu.prevent
          />
          <button
            type="button"
            :aria-label="recording ? (recordingMode === 'hold' ? '長按收音中' : '停止收音') : '單按開始語音輸入'"
            :title="recording ? (recordingMode === 'hold' ? '放開輸入框完成，上滑取消' : '停止收音') : '單按麥克風開始／停止收音；長按輸入框也能收音'"
            :disabled="transcribing"
            class="rounded-lg p-2.5 border flex items-center justify-center transition-colors shrink-0 disabled:opacity-50"
            :class="recording ? 'border-rose-500 text-rose-400 bg-rose-950/40' : 'bg-cyan-950/40 border-cyan-800/60 text-cyan-400 hover:bg-cyan-900'"
            @click="onMicClick"
          >
            <svg v-if="!recording" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"/></svg>
            <svg v-else class="w-5 h-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" /></svg>
          </button>
          <button class="bg-slate-800 text-slate-300 rounded-lg font-bold px-3 py-2 text-sm hover:bg-slate-700 shrink-0 disabled:opacity-40" :disabled="recording || transcribing || !inputContent.trim()" @click="sendConversation('text')">送出</button>
        </div>
        <div class="flex justify-end">
          <button class="bg-slate-800 text-slate-300 rounded-lg font-bold px-3 py-1.5 text-xs hover:bg-slate-700" @click="offlineJudge">離線判斷</button>
        </div>
      </div>
    </template>

    <div v-if="showModal" class="fixed inset-0 bg-slate-950/80 flex items-center justify-center p-4 z-50">
      <div class="bg-slate-900 rounded-2xl border border-slate-800 p-6 w-full max-w-md space-y-4 shadow-lg shadow-cyan-950/20">
        <h3 class="text-lg font-bold text-white">{{ editingSchedule ? '編輯行程' : '新增行程' }}</h3>
        <div class="space-y-3">
          <div>
            <label class="block text-xs text-slate-300 font-normal mb-1">行程標題</label>
            <input v-model="formTitle" type="text" class="w-full bg-slate-950 border-slate-800 rounded-lg focus:ring-2 focus:ring-cyan-400 text-sm text-white px-3 py-2 border font-normal" placeholder="請輸入行程標題" />
          </div>
          <div>
            <label class="block text-xs text-slate-300 font-normal mb-1">行程時間</label>
            <div class="grid grid-cols-3 gap-2">
              <select :value="formParts.year" @change="setFormPart('year', $event.target.value)" class="w-full bg-slate-950 border border-slate-800 rounded-lg focus:ring-2 focus:ring-cyan-400 text-sm text-white px-2 py-2 font-normal">
                <option v-for="y in formYearOptions" :key="y" :value="y">{{ y }} 年</option>
              </select>
              <select :value="formParts.month" @change="setFormPart('month', $event.target.value)" class="w-full bg-slate-950 border border-slate-800 rounded-lg focus:ring-2 focus:ring-cyan-400 text-sm text-white px-2 py-2 font-normal">
                <option v-for="m in 12" :key="m" :value="m">{{ m }} 月</option>
              </select>
              <select :value="formParts.day" @change="setFormPart('day', $event.target.value)" class="w-full bg-slate-950 border border-slate-800 rounded-lg focus:ring-2 focus:ring-cyan-400 text-sm text-white px-2 py-2 font-normal">
                <option v-for="d in formDaysInMonth" :key="d" :value="d">{{ d }} 日</option>
              </select>
            </div>
            <div class="grid grid-cols-2 gap-2 mt-2">
              <select :value="formParts.hour" @change="setFormPart('hour', $event.target.value)" class="w-full bg-slate-950 border border-slate-800 rounded-lg focus:ring-2 focus:ring-cyan-400 text-sm text-white px-2 py-2 font-normal">
                <option v-for="h in 24" :key="h" :value="h - 1">{{ pad2(h - 1) }} 時</option>
              </select>
              <select :value="formParts.minute" @change="setFormPart('minute', $event.target.value)" class="w-full bg-slate-950 border border-slate-800 rounded-lg focus:ring-2 focus:ring-cyan-400 text-sm text-white px-2 py-2 font-normal">
                <option v-for="mi in 60" :key="mi" :value="mi - 1">{{ pad2(mi - 1) }} 分</option>
              </select>
            </div>
            <p class="text-[11px] text-slate-500 font-normal mt-1">直接選年、月、日、時、分；日期超過當月天數會自動調整到月底。</p>
          </div>
          <div class="flex items-center space-x-2">
            <input v-model="formConflict" type="checkbox" id="conflictCheck" class="rounded border-slate-800 bg-slate-950 text-cyan-500 focus:ring-cyan-400" />
            <label for="conflictCheck" class="text-xs text-slate-300 font-normal">保留衝突標記（只在自動檢測關閉時使用）</label>
          </div>
          <p class="text-[11px] text-slate-400 font-normal leading-relaxed">儲存時會用本地演算法比對習慣：相同星期且時段重疊，就在該行程標示橘色「衝突警示」。不需要 AI 模型，也不用切到後端模式；可在設定頁「自動衝突檢測」開關（預設開啟）。</p>
        </div>
        <div class="flex justify-end space-x-3 pt-2">
          <button class="bg-slate-800 text-slate-300 px-4 py-2 text-sm rounded-lg font-bold hover:bg-slate-700" @click="showModal = false">取消</button>
          <button class="bg-cyan-500 hover:bg-cyan-600 text-slate-950 rounded-lg font-bold px-4 py-2 text-sm" @click="saveSchedule">儲存</button>
        </div>
      </div>
    </div>

    <div v-if="showDeleteModal" class="fixed inset-0 bg-slate-950/80 flex items-center justify-center p-4 z-50">
      <div class="bg-slate-900 rounded-2xl border border-slate-800 p-6 w-full max-w-md space-y-4 shadow-lg shadow-cyan-950/20">
        <h3 class="text-lg font-bold text-white">確認刪除</h3>
        <p class="text-sm text-slate-300 font-normal">您確定要刪除此行程嗎？此動作無法復原。</p>
        <div class="flex justify-end space-x-3 pt-2">
          <button class="bg-slate-800 text-slate-300 px-4 py-2 text-sm rounded-lg font-bold hover:bg-slate-700" @click="showDeleteModal = false">取消</button>
          <button class="bg-rose-600 hover:bg-rose-500 text-white rounded-lg font-bold px-4 py-2 text-sm" @click="confirmDeleteSchedule">確定刪除</button>
        </div>
      </div>
    </div>

    <div v-if="showAuditModal" class="fixed inset-0 bg-slate-950/80 flex items-center justify-center p-4 z-50">
      <div class="bg-slate-900 rounded-2xl border border-slate-800 p-6 w-full max-w-md space-y-4 shadow-lg shadow-cyan-950/20">
        <h3 class="text-lg font-bold text-white">確認審核動作</h3>
        <p class="text-sm text-slate-300 font-normal">您確定要執行「{{ auditActionType === 'approved' ? '核准發送' : '拒絕' }}」此筆通知嗎？確認後將回傳 PC Agent 並自動歸檔。</p>
        <div class="flex justify-end space-x-3 pt-2">
          <button class="bg-slate-800 text-slate-300 px-4 py-2 text-sm rounded-lg font-bold hover:bg-slate-700" @click="showAuditModal = false">取消</button>
          <button :class="auditActionType === 'approved' ? 'bg-emerald-600 hover:bg-emerald-500 text-white' : 'bg-rose-600 hover:bg-rose-500 text-white'" class="rounded-lg font-bold px-4 py-2 text-sm" @click="executeAudit">確認執行</button>
        </div>
      </div>
    </div>

    <div v-if="showHabitModal" class="fixed inset-0 bg-slate-950/80 flex items-center justify-center p-4 z-50">
      <div class="bg-slate-900 rounded-2xl border border-slate-800 p-6 w-full max-w-md space-y-4 shadow-lg shadow-cyan-950/20">
        <h3 class="text-lg font-bold text-white">新增習慣</h3>
        <div class="space-y-3">
          <div>
            <label class="block text-xs text-slate-300 font-normal mb-1">習慣名稱</label>
            <input v-model="habitFormName" type="text" class="w-full bg-slate-950 border-slate-800 rounded-lg focus:ring-2 focus:ring-cyan-400 text-sm text-white px-3 py-2 border font-normal" placeholder="例如：運動" />
          </div>
          <div>
            <label class="block text-xs text-slate-300 font-normal mb-1">星期</label>
            <select v-model.number="habitFormWeekday" class="w-full bg-slate-950 border-slate-800 rounded-lg focus:ring-2 focus:ring-cyan-400 text-sm text-white px-3 py-2 border font-normal">
              <option :value="0">週日</option><option :value="1">週一</option><option :value="2">週二</option><option :value="3">週三</option><option :value="4">週四</option><option :value="5">週五</option><option :value="6">週六</option>
            </select>
          </div>
          <div>
            <label class="block text-xs text-slate-300 font-normal mb-1">開始時間</label>
            <input v-model="habitFormStart" type="time" class="w-full bg-slate-950 border-slate-800 rounded-lg focus:ring-2 focus:ring-cyan-400 text-sm text-white px-3 py-2 border font-normal" />
          </div>
          <div>
            <label class="block text-xs text-slate-300 font-normal mb-1">時長（分鐘）</label>
            <input v-model.number="habitFormDuration" type="number" min="5" step="5" class="w-full bg-slate-950 border-slate-800 rounded-lg focus:ring-2 focus:ring-cyan-400 text-sm text-white px-3 py-2 border font-normal" />
          </div>
          <div>
            <label class="block text-xs text-slate-300 font-normal mb-1">優先級（衝突時誰讓）</label>
            <select v-model="habitFormPriority" class="w-full bg-slate-950 border-slate-800 rounded-lg focus:ring-2 focus:ring-cyan-400 text-sm text-white px-3 py-2 border font-normal">
              <option value="high">高 — 盡量保留，衝突時行程讓</option>
              <option value="medium">中 — 預設，衝突時自行決定</option>
              <option value="low">低 — 可犧牲，衝突時習慣讓</option>
            </select>
          </div>
        </div>
        <div class="flex justify-end space-x-3 pt-2">
          <button class="bg-slate-800 text-slate-300 px-4 py-2 text-sm rounded-lg font-bold hover:bg-slate-700" @click="showHabitModal = false">取消</button>
          <button class="bg-cyan-500 hover:bg-cyan-600 text-slate-950 rounded-lg font-bold px-4 py-2 text-sm" @click="saveHabit">儲存</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, nextTick, onMounted, onUnmounted } from 'vue';

const isLoading = ref(true);
const isOnline = ref(true);
const connectedRoute = ref(null);
const schedules = ref([]);
const notifications = ref([]);
const conversations = ref([]);

const pad2 = (n) => String(n).padStart(2, '0');
const localDateStr = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const selectedDate = ref(localDateStr(new Date()));
const showModal = ref(false);
const editingSchedule = ref(null);
const formTitle = ref('');
const formTime = ref('');
const formParts = computed(() => {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(formTime.value || '');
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
  formTime.value = `${p.year}-${pad2(p.month)}-${pad2(p.day)}T${pad2(p.hour)}:${pad2(p.minute)}`;
};
const formConflict = ref(false);

const showDeleteModal = ref(false);
const scheduleToDelete = ref(null);

const showAuditModal = ref(false);
const activeNotification = ref(null);
const auditActionType = ref('');
const inputContent = ref('');
const recording = ref(false);
const recordingMode = ref('');
const cancelArmed = ref(false);
const transcribing = ref(false);
const speechError = ref('');
const elapsed = ref(0);
const homeInputEl = ref(null);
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
const homeTimerText = computed(() => {
  const s = Math.floor(elapsed.value / 1000);
  return pad2(Math.floor(s / 60)) + ':' + pad2(s % 60);
});

const backendMode = ref('local');
const apiBase = ref(localStorage.getItem('app_api_base') || '');

const agentHeaders = () => {
  const t = localStorage.getItem('agent_token');
  return t ? { 'x-agent-token': t } : {};
};

const agentCandidates = () => {
  const list = [];
  const push = (u) => {
    const v = String(u || '').replace(/\/+$/, '');
    if (v && !list.includes(v)) list.push(v);
  };
  push(apiBase.value);
  try {
    const arr = JSON.parse(localStorage.getItem('agents') || '[]');
    const base = String(apiBase.value || '').replace(/\/+$/, '');
    const cur = arr.find((x) => String(x.url || '').replace(/\/+$/, '') === base) || arr[0];
    if (cur) {
      push(cur.lanUrl);
      push(cur.publicUrl);
    }
  } catch (e) {}
  return list;
};

const routeInfo = (base) => {
  const b = String(base || '').replace(/\/+$/, '');
  let a = null;
  try {
    const arr = JSON.parse(localStorage.getItem('agents') || '[]');
    a = arr.find((x) => String(x.url || '').replace(/\/+$/, '') === b) || arr.find((x) => String(x.lanUrl || '').replace(/\/+$/, '') === b) || arr.find((x) => String(x.publicUrl || '').replace(/\/+$/, '') === b);
  } catch (e) {}
  if (a && String(a.lanUrl || '').replace(/\/+$/, '') === b) return { base: b, label: '區網 LAN' };
  if (a && String(a.publicUrl || '').replace(/\/+$/, '') === b) return { base: b, label: '公網隧道' };
  if (/^https?:\/\/(localhost|127\.|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(b)) return { base: b, label: '區網 LAN' };
  if (/^https:\/\//i.test(b)) return { base: b, label: '公網 HTTPS' };
  if (/^http:\/\//i.test(b)) return { base: b, label: '自訂位址' };
  return { base: b, label: 'Agent 位址' };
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
      if (res.status < 500 || res.status === 502 || res.status === 503) {
        connectedRoute.value = routeInfo(base);
        return res;
      }
      lastErr = new Error('HTTP ' + res.status);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('連不上 Agent');
};
const habits = ref([]);
const habitError = ref('');

const toggleBackendMode = async () => {
  backendMode.value = backendMode.value === 'local' ? 'api' : 'local';
  if (backendMode.value === 'api') await loadHabits();
};

const loadHabits = async () => {
  habitError.value = '';
  try {
    const res = await agentFetch('/api/habits');
    if (res.status === 401) {
      habitError.value = '這台裝置的配對已失效（可能已被電腦端踢掉），請到設定頁重新配對';
      habits.value = [];
      return;
    }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    habits.value = await res.json();
    // 本地存一份習慣快取，離線時給 App 顯示、AI（list_habits）與演算法讀
    try { localStorage.setItem('habits_cache_v1', JSON.stringify(habits.value)); } catch (e) {}
  } catch (e) {
    let cached = [];
    try {
      const raw = JSON.parse(localStorage.getItem('habits_cache_v1') || '[]');
      if (Array.isArray(raw)) cached = raw;
    } catch (err) {}
    if (cached.length) {
      habits.value = cached;
      habitError.value = 'Agent 離線：顯示本機快取的習慣（' + cached.length + ' 個）';
    } else {
      habitError.value = '連不到本地 Agent（' + e.message + '）';
      habits.value = [];
    }
  }
};

const showHabitModal = ref(false);
const habitFormName = ref('');
const habitFormWeekday = ref(1);
const habitFormStart = ref('09:00');
const habitFormDuration = ref(30);
const habitFormPriority = ref('medium');

const openHabitForm = () => {
  habitFormName.value = '';
  habitFormWeekday.value = 1;
  habitFormStart.value = '09:00';
  habitFormDuration.value = 30;
  habitFormPriority.value = 'medium';
  showHabitModal.value = true;
};

const saveHabit = async () => {
  if (!habitFormName.value.trim()) return;
  habitError.value = '';
  try {
    const res = await agentFetch('/api/habits', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: habitFormName.value,
        weekday: [habitFormWeekday.value],
        startTime: habitFormStart.value,
        durationMinutes: habitFormDuration.value,
        priority: habitFormPriority.value
      })
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    showHabitModal.value = false;
    await loadHabits();
    loadConflictHabits();
  } catch (e) {
    habitError.value = '記錄習慣失敗（' + e.message + '）';
  }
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

const loadData = async () => {
  isLoading.value = true;
  try {
    const [sRes, nRes, cRes] = await Promise.all([
      window.dataStore.list('wa326503b8b1489a8_0_schedule', { limit: 100 }),
      window.dataStore.list('wa326503b8b1489a8_1_notification', { limit: 100 }),
      window.dataStore.list('wa326503b8b1489a8_2_ai_conversation', { limit: 100 })
    ]);
    const localSchedules = sRes.rows || [];
    const remoteSchedules = await fetchRemoteSchedules();
    schedules.value = remoteSchedules ? mergeSchedules(localSchedules, remoteSchedules) : localSchedules;
    const localRows = nRes.rows || [];
    let remoteRows = [];
    let remoteOk = false;
    try {
      const rr = await agentFetch('/api/notifications', { cache: 'no-store' });
      if (rr.ok) {
        const list = await rr.json();
        if (Array.isArray(list)) {
          remoteRows = list;
          remoteOk = true;
        }
      }
    } catch (e) { /* Agent 離線：只顯示本地通知 */ }
    // 本地有待審核但 Agent 的 notifications.json 還沒有 → 主動推上 Agent，讓 PC dock 也能看到
    if (remoteOk) {
      const remoteIds = new Set(remoteRows.map((n) => n.id));
      for (const it of localRows) {
        if (it.audit_status !== 'pending_audit' || remoteIds.has(it.notification_id)) continue;
        try {
          const res = await agentFetch('/api/notifications', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id: it.notification_id, title: '通訊審核通知', content: it.content || '', source: 'app' })
          });
          if (res.ok) {
            const created = await res.json();
            remoteRows.unshift(created);
          }
        } catch (e) { /* ignore */ }
      }
    }
    const remoteMerged = remoteRows.map((n) => ({
      notification_id: n.id || n.notification_id,
      title: n.title || '',
      content: n.content || '',
      audit_status: n.audit_status || 'pending_audit',
      remote: true
    }));
    const seenIds = new Set(remoteMerged.map((n) => n.notification_id));
    notifications.value = remoteMerged.concat(localRows.filter((n) => !seenIds.has(n.notification_id)));
    conversations.value = cRes.rows || [];
  } catch (err) {
    console.error('Failed to load data', err);
  } finally {
    isLoading.value = false;
  }
};

const holidays = ref([]);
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
const resolveRegion = () => {
  const saved = localStorage.getItem('calendar_region') || 'auto';
  return saved === 'auto' ? detectRegion() : saved;
};
const calendarRegion = ref(resolveRegion());
const holidayError = ref('');
const holidaySource = ref('');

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

const loadHolidays = async () => {
  holidayError.value = '';
  const region = calendarRegion.value;
  const year = new Date().getFullYear();
  let got = false;
  let lastErr = null;
  try {
    const res = await agentFetch('/api/holidays?region=' + encodeURIComponent(region) + '&year=' + year);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const jj = await res.json();
    holidays.value = jj.holidays || [];
    writeHolidayCache(region, year, holidays.value);
    holidaySource.value = 'agent';
    got = true;
  } catch (e) { lastErr = e; }
  if (!got) {
    try {
      const list = await fetchHolidaysFromPublic(region, year);
      if (!list || !list.length) throw new Error('公開資料源沒有資料');
      holidays.value = list;
      writeHolidayCache(region, year, list);
      holidaySource.value = 'public';
      got = true;
    } catch (e) { lastErr = e; }
  }
  if (!got) {
    const cached = readHolidayCache(region, year);
    if (cached) {
      holidays.value = cached.list;
      holidaySource.value = 'cache';
      got = true;
    }
  }
  if (!got) {
    holidayError.value = '假日資料目前無法取得（Agent 與公開行事曆都連不上：' + (lastErr && lastErr.message ? lastErr.message : '未知錯誤') + '），不影響行程';
  }
};

const onRegionChanged = () => {
  calendarRegion.value = resolveRegion();
  loadHolidays();
};
const autoConflictCheck = ref(localStorage.getItem('auto_conflict_check') !== '0');
const conflictHabits = ref([]);
const loadConflictHabits = async () => {
  try {
    const res = await agentFetch('/api/habits');
    if (res.ok) {
      const list = await res.json();
      conflictHabits.value = Array.isArray(list) ? list : [];
      try { localStorage.setItem('conflict_habits_cache_v1', JSON.stringify(conflictHabits.value)); } catch (e) {}
      try { localStorage.setItem('habits_cache_v1', JSON.stringify(conflictHabits.value)); } catch (e) {}
      return;
    }
  } catch (e) {}
  try {
    const raw = localStorage.getItem('conflict_habits_cache_v1');
    const c = raw ? JSON.parse(raw) : [];
    conflictHabits.value = Array.isArray(c) ? c : [];
  } catch (e) { conflictHabits.value = []; }
};
const onSchedulesChanged = () => {
  if (!isLoading.value) loadData();
};
const onVisibilityChange = () => {
  if (document.visibilityState !== 'visible') {
    if (recording.value) stopRecording(true);
    return;
  }
  onRegionChanged();
  if (!isLoading.value) loadData();
};
const onVoicePageHide = () => { if (recording.value) stopRecording(true); };

onMounted(() => {
  loadData();
  loadHolidays();
  autoConflictCheck.value = localStorage.getItem('auto_conflict_check') !== '0';
  loadConflictHabits();
  loadHabits();
  window.addEventListener('habit-region-changed', onRegionChanged);
  window.addEventListener('storage', onRegionChanged);
  window.addEventListener('habit-schedule-changed', onSchedulesChanged);
  window.addEventListener('focus', onVisibilityChange);
  window.addEventListener('pagehide', onVoicePageHide);
  document.addEventListener('visibilitychange', onVisibilityChange);
});

onUnmounted(() => {
  clearInterval(recTimer);
  clearTimeout(pressTimer);
  releaseCapture();
  window.removeEventListener('habit-region-changed', onRegionChanged);
  window.removeEventListener('storage', onRegionChanged);
  window.removeEventListener('habit-schedule-changed', onSchedulesChanged);
  window.removeEventListener('focus', onVisibilityChange);
  window.removeEventListener('pagehide', onVoicePageHide);
  document.removeEventListener('visibilitychange', onVisibilityChange);
});

const toggleConnectionMode = () => {
  isOnline.value = !isOnline.value;
};

const syncOfflineData = async () => {
  try {
    for (const s of schedules.value.filter(x => x.sync_status === 'pending_sync')) {
      const sid = s.schedule_id || s.id;
      await window.dataStore.update(SCHEDULE_TABLE, { schedule_id: sid }, { sync_status: 'synced' });
      // 離線期間新增、尚未上傳的行程：補 PUT（後端沒有時自動改 POST），同步失敗仍靜默。
      await syncUpdateSchedule(sid, { title: s.title, schedule_time: s.schedule_time, has_conflict: s.has_conflict ? 1 : 0, sync_status: 'synced' });
    }
    for (const c of conversations.value.filter(x => x.sync_status === 'pending_sync')) {
      await window.dataStore.update('wa326503b8b1489a8_2_ai_conversation', { conversation_id: c.conversation_id }, { sync_status: 'synced' });
    }
    await loadData();
  } catch (err) {
    console.error('Sync failed', err);
  }
};

const calendarDays = computed(() => {
  const days = [];
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  for (let b = 0; b < firstDay; b++) {
    days.push({ dayNum: '', dateStr: 'blank-' + b, hasSchedule: false, isEmpty: true, isHoliday: false, isObservance: false });
  }
  const holMap = {};
  for (const hh of holidays.value) holMap[hh.date] = hh;
  const totalDays = new Date(year, month + 1, 0).getDate();
  for (let i = 1; i <= totalDays; i++) {
    const dStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(i).padStart(2, '0')}`;
    const hasSch = schedules.value.some(s => s.schedule_time && s.schedule_time.startsWith(dStr));
    const hol = holMap[dStr.replace(/-/g, '')];
    const isOff = !!(hol && hol.kind === 'holiday');
    const isObs = !!(hol && hol.kind === 'observance');
    days.push({ dayNum: i, dateStr: dStr, hasSchedule: hasSch, isHoliday: isOff, holiday: (isOff && hol.name) || '', isObservance: isObs, observance: (isObs && hol.name) || '' });
  }
  return days;
});

const currentDaySchedules = computed(() => {
  return schedules.value.filter(s => s.schedule_time && s.schedule_time.startsWith(selectedDate.value));
});

const selectedHolidayName = computed(() => {
  const key = selectedDate.value.replace(/-/g, '');
  const h = holidays.value.find((x) => x.date === key && x.kind === 'holiday');
  return h ? h.name : '';
});
const selectedObservanceName = computed(() => {
  const key = selectedDate.value.replace(/-/g, '');
  const h = holidays.value.find((x) => x.date === key && x.kind === 'observance');
  return h ? h.name : '';
});

const pendingNotifications = computed(() => {
  return notifications.value.filter(n => n.audit_status === 'pending_audit');
});

const openScheduleModal = (sch = null) => {
  if (sch) {
    editingSchedule.value = sch;
    formTitle.value = sch.title;
    formTime.value = sch.schedule_time ? sch.schedule_time.replace(' ', 'T').substring(0, 16) : '';
    formConflict.value = Boolean(sch.has_conflict);
  } else {
    editingSchedule.value = null;
    formTitle.value = '';
    formTime.value = `${selectedDate.value}T09:00`;
    formConflict.value = false;
  }
  showModal.value = true;
};

const saveSchedule = async () => {
  if (!formTitle.value.trim() || !formTime.value) return;
  const syncStatus = isOnline.value ? 'synced' : 'pending_sync';
  autoConflictCheck.value = localStorage.getItem('auto_conflict_check') !== '0';
  let conflict = autoConflictCheck.value ? false : formConflict.value;
  if (autoConflictCheck.value && conflictHabits.value.length > 0) {
    const start = new Date(formTime.value);
    const end = new Date(start.getTime() + 60 * 60000);
    for (const h of conflictHabits.value) {
      try {
        const res = await agentFetch('/api/fit', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ habitId: h.id, event: { title: formTitle.value, start: start.toISOString(), end: end.toISOString() } })
        });
        if (res.ok) {
          const r = await res.json();
          if (r.fit === false) {
            conflict = true;
            habitError.value = '⚠️ 與習慣「' + h.name + '」時間重疊（本地演算法檢出衝突）';
            break;
          }
        }
      } catch (e) { /* ignore */ }
    }
  }
  const payload = {
    title: formTitle.value,
    schedule_time: formTime.value.replace('T', ' ') + ':00',
    has_conflict: conflict ? 1 : 0,
    sync_status: syncStatus
  };
  try {
    if (editingSchedule.value) {
      const sid = editingSchedule.value.schedule_id || editingSchedule.value.id;
      try {
        await window.dataStore.update(SCHEDULE_TABLE, { schedule_id: sid }, payload);
      } catch (e) { /* 後端獨有、本地還沒有的行程：仍要 PUT 回 Agent */ }
      showModal.value = false;
      await syncUpdateSchedule(sid, payload);
    } else {
      const created = await window.dataStore.create(SCHEDULE_TABLE, payload);
      showModal.value = false;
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
    await loadData();
    window.dispatchEvent(new Event('habit-schedule-changed'));
  } catch (err) {
    console.error('Failed to save schedule', err);
  }
};

const promptDeleteSchedule = (sch) => {
  scheduleToDelete.value = sch;
  showDeleteModal.value = true;
};

const confirmDeleteSchedule = async () => {
  if (!scheduleToDelete.value) return;
  const sid = scheduleToDelete.value.schedule_id || scheduleToDelete.value.id;
  try {
    try {
      await window.dataStore.remove(SCHEDULE_TABLE, { schedule_id: sid });
    } catch (e) { /* 後端獨有、本地沒有的行程：仍要 DELETE 到 Agent */ }
    showDeleteModal.value = false;
    scheduleToDelete.value = null;
    await syncDeleteSchedule(sid);
    await loadData();
    window.dispatchEvent(new Event('habit-schedule-changed'));
  } catch (err) {
    console.error('Failed to delete schedule', err);
  }
};

const confirmAudit = (notif, type) => {
  activeNotification.value = notif;
  auditActionType.value = type;
  showAuditModal.value = true;
};

const executeAudit = async () => {
  if (!activeNotification.value) return;
  const n = activeNotification.value;
  const status = auditActionType.value;
  try {
    try {
      const r = await agentFetch('/api/notifications/decide', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: n.notification_id, status })
      });
      if (!r.ok) {
        let msg = 'HTTP ' + r.status;
        try { const j = await r.json(); if (j && j.error) msg = j.error; } catch (e) {}
        throw new Error(msg);
      }
    } catch (e) {
      if (n.remote) throw new Error('無法回傳審核結果到 Agent：' + (e.message || e));
    }
    try {
      await window.dataStore.update('wa326503b8b1489a8_1_notification', { notification_id: n.notification_id }, {
        content: n.content,
        audit_status: 'archived'
      });
    } catch (e) {
      if (!n.remote) throw e;
    }
    showAuditModal.value = false;
    activeNotification.value = null;
    await loadData();
  } catch (err) {
    console.error('Failed to update notification audit status', err);
    alert('審核失敗：' + (err.message || '未知錯誤') + '\n請確認 Agent 連線後再試一次。');
  }
};

const sendConversation = async (type) => {
  if (recording.value || transcribing.value) return;
  if (!inputContent.value.trim()) return;
  const content = inputContent.value;
  const syncStatus = isOnline.value ? 'synced' : 'pending_sync';
  try {
    await window.dataStore.create('wa326503b8b1489a8_2_ai_conversation', {
      input_content: content,
      input_type: type,
      sync_status: syncStatus
    });
    inputContent.value = '';
    await loadData();
  } catch (err) {
    console.error('Failed to send conversation', err);
  }
};

const offlineJudge = async () => {
  const endpoint = localStorage.getItem('offline_endpoint') || 'https://api.deepseek.com';
  const model = localStorage.getItem('offline_model') || 'deepseek-chat';
  const format = localStorage.getItem('offline_api_format') || 'openai';
  const apiKey = localStorage.getItem('offline_api_key');
  if (!apiKey) {
    habitError.value = '請先到設定頁配置離線判斷的 API Key';
    return;
  }
  habitError.value = '離線判斷中...';
  try {
    const prompt = inputContent.value.trim() || '請幫我判斷目前的行程安排是否合理，並給出簡短建議';
    const base = endpoint.replace(/\/+$/, '');
    let reply = '（無回應）';
    if (format === 'anthropic') {
      // Anthropic Claude Messages API
      const url = /\/v1$/.test(base) ? base + '/messages' : base + '/v1/messages';
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01'
        },
        body: JSON.stringify({
          model,
          max_tokens: 200,
          messages: [{ role: 'user', content: prompt }]
        })
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      const parts = Array.isArray(data?.content) ? data.content : [];
      const text = parts.filter((c) => c && c.type === 'text' && c.text).map((c) => c.text).join('\n');
      if (text) reply = text;
    } else {
      // OpenAI 相容 Chat Completions（OpenAI、DeepSeek、Gemini、LM Studio 等）
      const res = await fetch(base + '/chat/completions', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + apiKey },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: prompt }],
          max_tokens: 200
        })
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      reply = data?.choices?.[0]?.message?.content || '（無回應）';
    }
    habitError.value = '離線判斷結果：' + reply;
  } catch (e) {
    habitError.value = '離線判斷失敗（' + e.message + '）';
  }
};

// ---------- 實際語音轉文字（首頁）：長按輸入框或單按麥克風 → 收 PCM → 經 Agent 用本地 SenseVoice 辨識 ----------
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
    const res = await agentFetch('/api/stt', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ audio: uint8ToBase64(wav), language: 'zh' }),
    });
    let data = null;
    try { data = await res.json(); } catch (e) {}
    if (!res.ok) throw new Error((data && (data.message || data.error)) || ('HTTP ' + res.status));
    const text = String((data && data.text) || '').trim();
    if (!text) {
      speechError.value = '沒有辨識到語音，請再試一次。';
      return;
    }
    inputContent.value = inputContent.value.trim() ? inputContent.value.replace(/\s+$/, '') + ' ' + text : text;
    nextTick(() => { if (homeInputEl.value && homeInputEl.value.focus) homeInputEl.value.focus(); });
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
    if (homeInputEl.value && homeInputEl.value.blur) homeInputEl.value.blur();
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
  if (isCancel) return;
  if (!hadAudio) {
    speechError.value = '沒有收到聲音，請再試一次。';
    return;
  }
  transcribeChunks(chunks, rate);
}

function inputPressStart(e) {
  if (recording.value || transcribing.value) return;
  pressStartX = e.clientX;
  pressStartY = e.clientY;
  pressPointerId = e.pointerId;
  pressTarget = e.currentTarget || homeInputEl.value;
  clearTimeout(pressTimer);
  pressTimer = setTimeout(() => { startRecording('hold'); }, 450);
}

function inputPressMove(e) {
  if (recording.value) {
    if (recordingMode.value === 'hold') cancelArmed.value = (pressStartY - e.clientY) > 60;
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
  if (recording.value && recordingMode.value === 'hold') stopRecording(cancelArmed.value);
}

function inputPressCancel() {
  clearTimeout(pressTimer);
  pressTimer = null;
  if (recording.value && recordingMode.value === 'hold') stopRecording(true);
}

function onMicClick() {
  if (transcribing.value) return;
  if (recording.value) {
    if (recordingMode.value === 'hold') return;
    stopRecording(false);
    return;
  }
  startRecording('tap');
}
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
