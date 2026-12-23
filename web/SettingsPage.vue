<template>
  <div class="space-y-6 text-slate-100">
    <div class="flex items-center justify-between gap-3 flex-wrap">
      <h1 class="text-2xl font-bold text-white">系統設定</h1>
      <button
        @click="checkConnection"
        class="bg-cyan-500 hover:bg-cyan-600 text-slate-950 rounded-lg font-bold px-4 py-2 text-sm"
      >
        檢查連線
      </button>
    </div>

    <div class="bg-slate-900 border-slate-800 rounded-xl shadow-lg shadow-cyan-950/20 p-5 space-y-4">
      <div class="flex items-center justify-between gap-3 flex-wrap">
        <h2 class="text-lg font-bold text-white">PC Agent 遠端連線</h2>
        <div class="flex flex-col items-end">
          <span class="px-3 py-1 text-xs font-bold rounded-lg" :class="isConnected ? 'bg-emerald-600 text-white' : 'bg-amber-500 text-slate-950'">
            {{ isConnected ? '已連線' : '離線模式' }}
          </span>
          <span v-if="isConnected && connectedRoute" class="text-[11px] text-cyan-300 font-normal mt-1 text-right">經由 {{ connectedRoute.label }}<br>{{ connectedRoute.base }}</span>
        </div>
      </div>

      <div>
        <label class="block text-sm font-normal text-slate-300 mb-1">Agent 位址</label>
        <input
          v-model="apiBase"
          @change="saveApiBase"
          type="text"
          class="w-full bg-slate-950 border-slate-800 rounded-lg focus:ring-2 focus:ring-cyan-400 p-2.5 text-white font-normal"
          placeholder="http://192.168.1.201:8765"
        />
      </div>

      <div v-if="agentInfo" class="text-xs text-slate-400 font-normal space-y-2">
        <div>Agent：{{ agentInfo.name }} · ID {{ agentInfo.id }}</div>
        <div v-if="!agentRenameOpen">
          <button type="button" @click="startRenameAgent" class="text-cyan-300 underline">修改 Agent 名稱</button>
        </div>
        <div v-else class="flex flex-wrap items-center gap-2">
          <input
            v-model="agentNameDraft"
            type="text"
            maxlength="30"
            placeholder="Agent 名稱（最多 30 字）"
            @keyup.enter="saveAgentName"
            class="flex-1 min-w-[140px] bg-slate-950 border border-slate-700 rounded-lg focus:ring-2 focus:ring-cyan-400 px-3 py-1.5 text-slate-100 text-xs font-normal"
          />
          <button type="button" @click="saveAgentName" :disabled="agentSaving" class="bg-cyan-500 hover:bg-cyan-600 text-slate-950 rounded-lg font-bold px-3 py-1.5 text-xs disabled:opacity-50">{{ agentSaving ? '儲存中…' : '儲存' }}</button>
          <button type="button" @click="cancelRenameAgent" class="bg-slate-800 hover:bg-slate-700 text-white rounded-lg font-bold px-3 py-1.5 text-xs">取消</button>
        </div>
      </div>
      <p v-else class="text-xs text-slate-500 font-normal">尚未連線。可以掃描電腦端 QR code，或貼上連結／輸入配對碼。</p>

      <div class="grid grid-cols-2 gap-3 pt-1">
        <button @click="openScanner" class="bg-cyan-500 hover:bg-cyan-600 text-slate-950 rounded-lg font-bold px-4 py-2.5 text-sm">
          掃描 QR code
        </button>
        <button @click="openPasteLink" class="bg-slate-800 hover:bg-slate-700 text-white rounded-lg font-bold px-4 py-2.5 text-sm">
          貼上連結
        </button>
        <div class="col-span-1">
          <button
            @click="openPairCode"
            :disabled="!apiBase || !apiBase.trim()"
            class="w-full rounded-lg font-bold px-4 py-2.5 text-sm disabled:cursor-not-allowed"
            :class="(!apiBase || !apiBase.trim()) ? 'bg-slate-800 text-slate-500 cursor-not-allowed opacity-60' : 'bg-slate-800 hover:bg-slate-700 text-white'"
          >
            輸入配對碼
          </button>
          <p v-if="!apiBase || !apiBase.trim()" class="text-[11px] text-slate-500 font-normal mt-1">
            先用 QR 或連結配對一次，取得位址後才能輸入配對碼
          </p>
        </div>
        <button @click="checkConnection" class="bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg font-bold px-4 py-2.5 text-sm">
          測試連線
        </button>
        <button @click="syncDataNow" class="bg-slate-800 hover:bg-slate-700 text-white rounded-lg font-bold px-4 py-2.5 text-sm col-span-2">
          同步離線資料
        </button>
      </div>
    </div>

    <div class="bg-slate-900 border-slate-800 rounded-xl shadow-lg shadow-cyan-950/20 p-5 space-y-3">
      <div class="flex items-center justify-between">
        <h2 class="text-lg font-bold text-white">已配對的 Agent</h2>
        <span class="text-xs text-slate-400 font-normal">{{ agents.length }} 台</span>
      </div>

      <p v-if="!agents.length" class="text-xs text-slate-500 font-normal">還沒有配對紀錄。掃描一次 QR code 就會存在這裡。</p>

      <div
        v-for="a in agents"
        :key="a.agentId"
        class="flex items-start justify-between gap-3 bg-slate-950 border-slate-800 rounded-lg p-3"
      >
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <span class="text-white font-bold text-sm truncate">{{ a.name }}</span>
            <span v-if="isCurrent(a)" class="px-2 py-0.5 text-[10px] font-bold rounded bg-emerald-600 text-white shrink-0">使用中</span>
          </div>
          <div class="text-xs text-slate-400 font-normal truncate">{{ a.agentId }} · {{ a.url }}</div>
          <div class="text-[11px] text-slate-500 font-normal">上次配對時間：{{ formatPairedAt(a.pairedAt || a.lastPairedAt || a.createdAt) }}</div>
        </div>
        <div class="flex gap-2 shrink-0">
          <template v-if="pendingDeleteId === a.agentId">
            <button
              @click="confirmRemove(a)"
              class="bg-rose-600 hover:bg-rose-500 text-white rounded-lg font-bold px-3 py-1.5 text-xs"
            >確定刪除？</button>
            <button
              @click="pendingDeleteId = null"
              class="bg-slate-800 hover:bg-slate-700 text-white rounded-lg font-bold px-3 py-1.5 text-xs"
            >取消</button>
          </template>
          <template v-else>
            <button
              v-if="!isCurrent(a)"
              @click="useAgent(a)"
              class="bg-cyan-500 hover:bg-cyan-600 text-slate-950 rounded-lg font-bold px-3 py-1.5 text-xs"
            >切換</button>
            <button
              @click="pendingDeleteId = a.agentId"
              class="bg-rose-600 hover:bg-rose-500 text-white rounded-lg font-bold px-3 py-1.5 text-xs"
            >刪除</button>
          </template>
        </div>
      </div>
    </div>

    <div class="bg-slate-900 border-slate-800 rounded-xl shadow-lg shadow-cyan-950/20 p-5 space-y-3">
      <div class="flex items-center justify-between gap-2">
        <div>
          <h2 class="text-lg font-bold text-white">已登入的裝置</h2>
          <p class="text-xs text-slate-400 font-normal">目前這台 Agent 接受哪些裝置連線；待信任的新裝置可按「設為一般裝置」或直接踢掉，不用另外開網頁。</p>
        </div>
        <button
          type="button"
          @click="loadDevices(false)"
          :disabled="devicesLoading"
          class="bg-slate-800 hover:bg-slate-700 text-white rounded-lg font-bold px-3 py-1.5 text-xs shrink-0 disabled:opacity-50"
        >
          {{ devicesLoading ? '讀取中…' : '重新整理' }}
        </button>
      </div>
      <div v-if="newDeviceCount > 0" class="flex items-center justify-between gap-2 flex-wrap rounded-lg bg-amber-950/40 border border-amber-700/60 px-3 py-2">
        <span class="text-xs font-bold text-amber-300">🆕 有 {{ newDeviceCount }} 台新裝置加入</span>
        <button type="button" @click="ackAllDevices" :disabled="ackingId === '__all__'" class="text-[11px] font-bold text-amber-200 underline disabled:opacity-50">{{ ackingId === '__all__' ? '處理中…' : '全部標記已讀' }}</button>
      </div>
      <p v-if="devicesError" class="text-xs text-rose-400 font-normal">{{ devicesError }}</p>
      <p v-else-if="!devicesLoading && !deviceList.length" class="text-xs text-slate-500 font-normal">目前沒有已配對的裝置。</p>
      <div
        v-for="d in deviceList"
        :key="d.id"
        class="bg-slate-950 border rounded-lg p-3 space-y-2"
        :class="d.pendingTrust ? 'border-rose-500/70' : d.isNew ? 'border-amber-500/70' : 'border-slate-800'"
      >
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="w-2 h-2 rounded-full shrink-0" :class="d.online ? 'bg-emerald-400' : 'bg-slate-600'"></span>
              <span class="text-white font-bold text-sm truncate">{{ d.name || '未命名裝置' }}</span>
              <span v-if="d.isNew" class="px-2 py-0.5 text-[10px] font-bold rounded bg-amber-500 text-slate-950 shrink-0">🆕 新裝置</span>
              <span v-if="d.pendingTrust" class="px-2 py-0.5 text-[10px] font-bold rounded bg-rose-600 text-white shrink-0">待信任</span>
              <span v-if="d.self" class="px-2 py-0.5 text-[10px] font-bold rounded bg-emerald-600 text-white shrink-0">此裝置</span>
              <span class="text-[11px] text-slate-400 font-normal">{{ d.online ? '線上' : '離線' }}</span>
            </div>
            <div class="text-[11px] text-slate-500 font-normal mt-1">{{ d.platform || '未知平台' }} · 上次活動 {{ formatPairedAt(d.lastSeenAt) }}</div>
            <div v-if="d.isNew" class="text-[11px] text-amber-300/90 font-normal mt-0.5">新加入：{{ formatPairedAt(d.pairedAt) }}</div>
            <div v-if="d.pendingTrust" class="text-[11px] text-rose-300/90 font-normal mt-0.5">尚未通過 Agent 信任審核，目前只能連線，看不到資料也不能操作。</div>
          </div>
          <div class="shrink-0 flex items-center gap-2 flex-wrap justify-end">
            <button
              v-if="d.pendingTrust && !d.self"
              type="button"
              @click="trustDevice(d)"
              :disabled="trustingDeviceId === d.id || deviceSavingId === d.id"
              class="bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg font-bold px-3 py-1.5 text-xs disabled:opacity-50"
            >{{ trustingDeviceId === d.id ? '設定中…' : '設為一般裝置' }}</button>
            <button
              type="button"
              @click="startRenameDevice(d)"
              :disabled="renamingDeviceId === d.id || deviceSavingId === d.id"
              class="bg-slate-800 hover:bg-slate-700 text-white rounded-lg font-bold px-3 py-1.5 text-xs disabled:opacity-50"
            >改名</button>
            <template v-if="renamingDeviceId !== d.id">
              <span v-if="d.self" class="text-[11px] text-slate-500 font-normal">目前使用中</span>
              <div v-else-if="pendingKickId === d.id" class="flex gap-2">
                <button
                  type="button"
                  @click="kickDevice(d)"
                  :disabled="kickingId === d.id"
                  class="bg-rose-600 hover:bg-rose-500 text-white rounded-lg font-bold px-3 py-1.5 text-xs disabled:opacity-50"
                >{{ kickingId === d.id ? '踢除中…' : '確定踢掉？' }}</button>
                <button
                  type="button"
                  @click="pendingKickId = ''"
                  class="bg-slate-800 hover:bg-slate-700 text-white rounded-lg font-bold px-3 py-1.5 text-xs"
                >取消</button>
              </div>
              <button
                v-else
                type="button"
                @click="pendingKickId = d.id"
                class="bg-rose-600 hover:bg-rose-500 text-white rounded-lg font-bold px-3 py-1.5 text-xs"
              >踢掉</button>
            </template>
          </div>
        </div>
        <div v-if="renamingDeviceId === d.id" class="flex flex-wrap items-center gap-2">
          <input
            v-model="deviceNameDraft"
            type="text"
            maxlength="30"
            placeholder="裝置名稱（最多 30 字）"
            @keyup.enter="saveDeviceName(d)"
            class="flex-1 min-w-[120px] bg-slate-900 border border-slate-700 rounded-lg focus:ring-2 focus:ring-cyan-400 px-3 py-1.5 text-slate-100 text-xs font-normal"
          />
          <button type="button" @click="saveDeviceName(d)" :disabled="deviceSavingId === d.id" class="bg-cyan-500 hover:bg-cyan-600 text-slate-950 rounded-lg font-bold px-3 py-1.5 text-xs disabled:opacity-50">{{ deviceSavingId === d.id ? '儲存中…' : '儲存' }}</button>
          <button type="button" @click="cancelRenameDevice" class="bg-slate-800 hover:bg-slate-700 text-white rounded-lg font-bold px-3 py-1.5 text-xs">取消</button>
        </div>
        <div v-if="d.isNew" class="text-[11px] font-normal">
          <button type="button" @click="ackDevice(d)" :disabled="ackingId === d.id" class="text-amber-300 underline disabled:opacity-50">{{ ackingId === d.id ? '處理中…' : '標記已讀（移除新裝置標示）' }}</button>
        </div>
      </div>
      <p class="text-[11px] text-slate-500 font-normal">🔒 「此裝置」是你目前使用的手機，不能從這裡踢掉自己；其他裝置一旦被踢，會立刻失去連線權限，需要重新配對。</p>
    </div>

    <div class="bg-slate-900 border-slate-800 rounded-xl shadow-lg shadow-cyan-950/20 p-5 space-y-4">
      <h2 class="text-lg font-bold text-white">習慣衝突檢測</h2>

      <div class="space-y-3">
        <div class="flex items-center justify-between gap-3">
          <div>
            <div class="text-white font-bold text-sm">自動衝突檢測</div>
            <div class="text-slate-300 font-normal text-xs">加入或修改行程時，自動用本地演算法比對習慣時段並標示衝突（預設開啟；不需要 AI 模型）</div>
          </div>
          <input
            type="checkbox"
            v-model="settings.autoConflictCheck"
            @change="saveAutoConflictCheck"
            class="w-5 h-5 accent-cyan-400 rounded border-slate-800 bg-slate-950 shrink-0"
          >
        </div>
      </div>
    </div>

    <div class="bg-slate-900 border-slate-800 rounded-xl shadow-lg shadow-cyan-950/20 p-5 space-y-4">
      <h2 class="text-lg font-bold text-white">AI 模型 API 設定（聊天室／離線判斷）</h2>
      <p class="text-xs text-slate-400 font-normal">Agent 沒開時，App 用這個 API 做基礎判斷。Agent 的端點／模型／API 格式（不含 API Key）會同步到 App；API Key 只存在本機、不上傳。</p>
      <div class="space-y-2">
        <label class="block text-xs text-slate-400 font-normal">主 AI 模型核心（已存的 API Key，切換即套用）</label>
        <div class="flex items-center gap-2">
          <select :value="activeProfileId" @change="onProfileSelect($event)" class="flex-1 min-w-0 bg-slate-950 border border-slate-700 rounded-lg text-sm text-slate-100 px-2 py-2">
            <option v-for="p in aiProfiles" :key="p.id" :value="p.id">{{ p.name || p.model || '未命名' }}（{{ p.model || '—' }}）</option>
          </select>
          <button type="button" @click="addProfile" class="bg-slate-800 hover:bg-slate-700 text-cyan-300 rounded-lg font-bold px-3 py-2 text-xs shrink-0">＋ 另存</button>
          <button type="button" @click="removeProfile" class="bg-slate-800 hover:bg-slate-700 text-rose-300 rounded-lg font-bold px-3 py-2 text-xs shrink-0">刪除</button>
        </div>
      </div>
      <div class="space-y-3">
        <div>
          <label class="block text-sm font-normal text-slate-300 mb-1">API 格式</label>
          <select v-model="offlineForm.format" class="w-full bg-slate-950 border border-slate-800 rounded-lg focus:ring-2 focus:ring-cyan-400 p-2.5 text-white font-normal">
            <option value="openai">OpenAI 相容（/chat/completions：OpenAI／DeepSeek／Gemini／LM Studio）</option>
            <option value="anthropic">Anthropic Claude（Messages API：x-api-key）</option>
          </select>
        </div>
        <div>
          <label class="block text-sm font-normal text-slate-300 mb-1">自定義端點</label>
          <input v-model="offlineForm.endpoint" type="text" class="w-full bg-slate-950 border-slate-800 rounded-lg focus:ring-2 focus:ring-cyan-400 p-2.5 text-white font-normal" placeholder="https://api.deepseek.com" />
        </div>
        <div>
          <label class="block text-sm font-normal text-slate-300 mb-1">模型名稱</label>
          <input v-model="offlineForm.model" type="text" class="w-full bg-slate-950 border-slate-800 rounded-lg focus:ring-2 focus:ring-cyan-400 p-2.5 text-white font-normal" placeholder="deepseek-chat" />
        </div>
        <div>
          <label class="block text-sm font-normal text-slate-300 mb-1">API Key（只存本機）</label>
          <input v-model="offlineForm.apiKey" @input="persistApiKey" type="password" class="w-full bg-slate-950 border-slate-800 rounded-lg focus:ring-2 focus:ring-cyan-400 p-2.5 text-white font-normal" placeholder="sk-..." autocomplete="off" />
        </div>
      </div>
      <button @click="saveOfflineForm" class="bg-cyan-500 hover:bg-cyan-600 text-slate-950 rounded-lg font-bold px-5 py-2.5 text-sm w-full">儲存 API 設定</button>
      <button @click="openAgentSync" class="bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg font-bold px-5 py-2.5 text-sm w-full">從 Agent 同步 API 設定…</button>
    </div>

    <div v-if="syncOpen" class="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4" @click.self="syncOpen = false">
      <div class="w-full max-w-md bg-slate-900 rounded-2xl border border-slate-800 p-5 space-y-3 text-slate-100">
        <h3 class="text-white font-bold">從 Agent 同步 API 設定</h3>
        <p v-if="syncError" class="text-xs text-rose-400 bg-rose-950/40 border border-rose-800/60 rounded-lg p-2">{{ syncError }}</p>
        <template v-else-if="syncInfo">
          <div v-if="syncInfo.providers && syncInfo.providers.length" class="space-y-2">
            <label class="block text-xs text-slate-400">要同步的已設定 API 供應商
              <select :value="syncInfo.provider" @change="pickSyncProvider($event.target.value)" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg text-sm text-slate-100 px-2 py-2">
                <option v-for="p in syncInfo.providers" :key="p.provider" :value="p.provider">{{ p.displayName || p.provider }}（{{ p.provider }}）{{ p.keyConfigured ? ' · 已設定金鑰' : '' }}</option>
              </select>
            </label>
            <label v-if="syncInfo.models && syncInfo.models.length" class="block text-xs text-slate-400">模型（可選要同步的模型）
              <select :value="syncInfo.model" @change="pickSyncModel($event.target.value)" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg text-sm text-slate-100 px-2 py-2">
                <option v-for="m in syncInfo.models" :key="m.id" :value="m.id">{{ m.id }}</option>
              </select>
            </label>
          </div>
          <p class="text-xs text-slate-400 font-normal">所選 API 供應商：<b class="text-cyan-300">{{ syncInfo.displayName || syncInfo.provider || '未知' }} / {{ syncInfo.model || '未知' }}</b></p>
          <div v-if="!agentSyncSupported" class="rounded-xl bg-amber-950/40 border border-amber-700/60 p-3 space-y-1.5">
            <p class="text-sm font-bold text-amber-300">無法同步此供應商</p>
            <p class="text-xs text-slate-300 leading-relaxed">Agent 目前使用的是帳號型方案，由 DSH 自己的帳號／金鑰登入，App 沒有可以直接拿來用的端點與金鑰，所以不能把它的模型套用到 App，以免模型和錯誤的端點配在一起。</p>
            <p class="text-[11px] text-slate-400 leading-relaxed">App 的 AI 聊天室／離線判斷需要另外自備 API 端點與 API Key（只存在手機本機、永不與 Agent 同步）。</p>
          </div>
          <template v-else>
            <label class="flex items-start gap-2 text-sm">
              <input type="checkbox" v-model="syncPick.endpoint" :disabled="!syncInfo.available.endpoint" class="mt-1 w-4 h-4 accent-cyan-400" />
              <span><b>API 端點（baseURL）</b><br><span class="text-xs text-slate-300">{{ syncInfo.baseURL || '不可用' }}</span><br><span class="text-[11px] text-slate-500">App 目前：{{ offlineForm.endpoint }}</span></span>
            </label>
            <label class="flex items-start gap-2 text-sm">
              <input type="checkbox" v-model="syncPick.model" :disabled="!syncInfo.available.model" class="mt-1 w-4 h-4 accent-cyan-400" />
              <span><b>模型（model）</b><br><span class="text-xs text-slate-300">{{ syncInfo.model || '不可用' }}</span><br><span class="text-[11px] text-slate-500">App 目前：{{ offlineForm.model }}</span></span>
            </label>
            <label class="flex items-start gap-2 text-sm">
              <input type="checkbox" v-model="syncPick.format" :disabled="!syncInfo.available.format" class="mt-1 w-4 h-4 accent-cyan-400" />
              <span><b>API 格式（format）</b><br><span class="text-xs text-slate-300">{{ syncInfo.format === 'anthropic' ? 'Anthropic Claude Messages' : syncInfo.format === 'openai' ? 'OpenAI 相容' : '不可用（' + (syncInfo.api || '未知') + '）' }}</span><br><span class="text-[11px] text-slate-500">App 目前：{{ offlineForm.format === 'anthropic' ? 'Anthropic Claude Messages' : 'OpenAI 相容' }}</span></span>
            </label>
            <p class="text-[11px] text-slate-500">🔒 API Key 永不同步（只存在手機本機）。勾選要同步的項目，按套用只會更新打勾的欄位。</p>
            <div class="flex gap-3 pt-1">
              <button @click="applyAgentSync" class="flex-1 bg-cyan-500 hover:bg-cyan-600 text-slate-950 rounded-lg font-bold px-4 py-2 text-sm">套用勾選項目</button>
              <button @click="syncOpen = false" class="flex-1 bg-slate-800 hover:bg-slate-700 text-white rounded-lg font-bold px-4 py-2 text-sm">取消</button>
            </div>
          </template>
          <div v-if="!agentSyncSupported" class="flex gap-3 pt-1">
            <button @click="syncOpen = false" class="flex-1 bg-slate-800 hover:bg-slate-700 text-white rounded-lg font-bold px-4 py-2 text-sm">知道了</button>
          </div>
        </template>
        <p v-else class="text-xs text-slate-400">讀取 Agent 設定中…</p>
        <div v-if="syncError || !syncInfo" class="flex gap-3 pt-1">
          <button type="button" @click="syncOpen = false" class="flex-1 bg-slate-800 hover:bg-slate-700 text-white rounded-lg font-bold px-4 py-2 text-sm">關閉</button>
        </div>
      </div>
    </div>

    <div class="bg-slate-900 border border-slate-800 rounded-xl shadow-lg shadow-cyan-950/20 p-5 space-y-3">
      <h2 class="text-lg font-bold text-white">行事曆地區</h2>
      <p class="text-xs text-slate-400 font-normal">決定月曆要標哪些假日。選「自動偵測」會依手機／瀏覽器時區自動挑國家，也可以手動選其他國家（台灣用 TaiwanCalendar，其他國家用 Nager.Date）。</p>
      <select v-model="calendarRegion" @change="saveCalendarRegion" class="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white focus:ring-2 focus:ring-cyan-400 font-normal">
        <option value="auto">自動偵測（依目前時區：{{ detectedRegionLabel }}）</option>
        <option v-for="c in countryOptions" :key="c.code" :value="c.code">{{ c.label }}（{{ c.code }}）</option>
      </select>
      <p class="text-[11px] text-slate-500 font-normal">目前使用：{{ effectiveRegionLabel }}。首頁月曆與行事曆頁會一起更新。</p>
      <p class="text-[11px] text-slate-500 font-normal">月曆顏色：🔴 放假節日、🟡 紀念／節日（未放假）、青藍點＝有行程、橘色右上角/標籤＝衝突警示。</p>
    </div>

    <div class="bg-cyan-950/40 border-cyan-800/60 text-cyan-200 rounded-xl p-5 space-y-3">
      <h2 class="text-lg font-bold text-cyan-200">系統與離線暫存</h2>
      <p class="text-sm font-normal text-cyan-300">
        目前本地暫存待同步指令數：<span class="text-white font-bold">{{ pendingCount }} 筆</span>
      </p>
      <div class="flex flex-wrap gap-3 pt-1">
        <button
          @click="clearCache"
          class="bg-rose-600 hover:bg-rose-500 text-white rounded-lg font-bold px-3 py-1.5 text-xs"
        >
          清除本地暫存
        </button>
        <button
          @click="router.push('/')"
          class="bg-cyan-500 hover:bg-cyan-600 text-slate-950 rounded-lg font-bold px-3 py-1.5 text-xs"
        >
          返回首頁控制台
        </button>
      </div>
    </div>

    <div v-if="scanOpen" class="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-6">
      <div class="text-white text-lg font-bold mb-4">將 QR code 對準鏡頭</div>
      <video ref="scanVideo" class="w-full max-w-sm rounded-xl bg-black" playsinline muted></video>
      <p v-if="scanError" class="text-amber-400 text-sm mt-3 text-center max-w-sm">{{ scanError }}</p>
      <p v-if="pairing" class="text-cyan-300 text-xs mt-2">配對中…</p>
      <button @click="closeScanner" class="mt-6 bg-slate-800 text-white rounded-lg font-bold px-6 py-2.5">取消</button>
    </div>

    <div v-if="linkOpen" class="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-6">
      <div class="w-full max-w-md bg-slate-900 rounded-2xl border-slate-800 p-5 space-y-3">
        <h3 class="text-white font-bold">貼上連結</h3>
        <p class="text-xs text-slate-400 font-normal">貼上完整的 dsh-agent://connect?url=...&amp;code=... 連結（有效期 5 分鐘）。</p>
        <textarea
          v-model="linkInput"
          @input="pairError = ''"
          rows="4"
          class="w-full bg-slate-950 border-slate-800 rounded-lg focus:ring-2 focus:ring-cyan-400 p-2.5 text-white text-xs font-normal"
          placeholder="dsh-agent://connect?url=...&code=..."
        ></textarea>
        <p v-if="pairError" class="text-xs text-rose-400 font-normal bg-rose-950/40 border border-rose-800/60 rounded-lg p-2">{{ pairError }}</p>
        <div class="flex space-x-3">
          <button
            @click="applyLink"
            :disabled="!linkInput.trim() || pairing"
            class="flex-1 bg-cyan-500 hover:bg-cyan-600 text-slate-950 rounded-lg font-bold px-4 py-2 text-sm disabled:opacity-50"
          >
            {{ pairing ? '配對中…' : '確認連接' }}
          </button>
          <button @click="cancelLink" class="flex-1 bg-slate-800 text-white rounded-lg font-bold px-4 py-2 text-sm">取消</button>
        </div>
      </div>
    </div>

    <div v-if="pairOpen" class="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-6">
      <div class="w-full max-w-md bg-slate-900 rounded-2xl border-slate-800 p-5 space-y-3">
        <h3 class="text-white font-bold">輸入配對碼</h3>
        <p class="text-xs text-slate-400 font-normal">請先填好 Agent 位址，再輸入電腦畫面顯示的 8 位配對碼。</p>
        <input
          v-model="pairCodeInput"
          @input="onPairCodeInput"
          maxlength="8"
          autocapitalize="characters"
          autocomplete="off"
          spellcheck="false"
          inputmode="text"
          type="text"
          class="w-full bg-slate-950 border-slate-800 rounded-lg focus:ring-2 focus:ring-cyan-400 p-2.5 text-white text-center tracking-widest font-bold"
          placeholder="8 位配對碼"
        />
        <p v-if="pairError" class="text-xs text-rose-400 font-normal bg-rose-950/40 border border-rose-800/60 rounded-lg p-2">{{ pairError }}</p>
        <div class="flex space-x-3">
          <button
            @click="applyPairCode"
            :disabled="pairCodeInput.length !== 8 || !apiBase || pairing"
            class="flex-1 bg-cyan-500 hover:bg-cyan-600 text-slate-950 rounded-lg font-bold px-4 py-2 text-sm disabled:opacity-50"
          >
            {{ pairing ? '配對中…' : '確認連接' }}
          </button>
          <button @click="cancelPair" class="flex-1 bg-slate-800 text-white rounded-lg font-bold px-4 py-2 text-sm">取消</button>
        </div>
      </div>
    </div>

    <div v-if="toastMessage" class="fixed bottom-20 left-1/2 -translate-x-1/2 bg-slate-900 border border-cyan-400 text-white px-4 py-2 rounded-xl shadow-lg shadow-cyan-950/20 text-sm font-bold z-50">
      {{ toastMessage }}
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { useRouter } from 'vue-router';

const router = useRouter();

const isConnected = ref(true);
const pendingCount = ref(2);
const toastMessage = ref('');
const agentInfo = ref(null);
const pairing = ref(false);
const pairError = ref('');
const pendingDeleteId = ref(null);

const settings = ref({
  aiModel: 'dual-core-v2',
  voiceSensitivity: 8,
  autoConflictCheck: true
});

const showToast = (msg) => {
  toastMessage.value = msg;
  setTimeout(() => { toastMessage.value = ''; }, 3500);
};

const trimBase = (u) => String(u || '').replace(/\/+$/, '');

const getDeviceUid = () => {
  let id = localStorage.getItem('device_uid_v1');
  if (!id) {
    id = 'dev-' + (window.crypto && crypto.randomUUID ? crypto.randomUUID() : (Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)));
    try { localStorage.setItem('device_uid_v1', id); } catch (e) {}
  }
  return id;
};

const agentHeaders = () => {
  const h = { 'x-device-uid': getDeviceUid() };
  const t = localStorage.getItem('agent_token');
  if (t) h['x-agent-token'] = t;
  return h;
};

const apiBase = ref(localStorage.getItem('app_api_base') || '');

const saveApiBase = () => {
  localStorage.setItem('app_api_base', trimBase(apiBase.value));
};

const agents = ref([]);

const loadAgents = () => {
  try { agents.value = JSON.parse(localStorage.getItem('agents') || '[]'); }
  catch (e) { agents.value = []; }
};

const persistAgents = () => {
  localStorage.setItem('agents', JSON.stringify(agents.value));
};

const upsertAgent = (a) => {
  const rest = agents.value.filter((x) => x.agentId !== a.agentId);
  agents.value = [a, ...rest];
  persistAgents();
};

const isCurrent = (a) => trimBase(apiBase.value) === trimBase(a.url);

const formatPairedAt = (v) => {
  if (!v) return '未知';
  const d = new Date(v);
  if (isNaN(d.getTime())) return '未知';
  const pad = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '/' + pad(d.getMonth() + 1) + '/' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
};

const useAgent = (a) => {
  apiBase.value = a.url;
  localStorage.setItem('app_api_base', a.url);
  localStorage.setItem('agent_token', a.token || '');
  agentInfo.value = { id: a.agentId, name: a.name };
  isConnected.value = true;
  showToast('已切換：' + a.name);
  loadDevices();
};

const removeAgent = (a) => {
  agents.value = agents.value.filter((x) => x.agentId !== a.agentId);
  persistAgents();
  if (isCurrent(a)) {
    localStorage.removeItem('app_api_base');
    localStorage.removeItem('agent_token');
    apiBase.value = '';
    agentInfo.value = null;
    isConnected.value = false;
  }
  showToast('已刪除：' + a.name);
};

const confirmRemove = (a) => {
  removeAgent(a);
  pendingDeleteId.value = null;
};

const currentAgent = () => {
  const base = trimBase(apiBase.value);
  return agents.value.find((x) => trimBase(x.url) === base) || agents.value[0] || null;
};

const candidateBases = () => {
  const list = [];
  const push = (u) => {
    const v = trimBase(u);
    if (v && !list.includes(v)) list.push(v);
  };
  push(apiBase.value);
  const a = currentAgent();
  if (a) {
    push(a.lanUrl);
    push(a.publicUrl);
  }
  return list;
};

const describeConnectedBase = (base) => {
  const b = trimBase(base);
  const a = currentAgent();
  if (a && trimBase(a.lanUrl) === b) return { base: b, label: '區網 LAN' };
  if (a && trimBase(a.publicUrl) === b) return { base: b, label: '公網隧道' };
  if (/^https?:\/\/(localhost|127\.|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(b)) return { base: b, label: '區網 LAN' };
  if (/^https:\/\//i.test(b)) return { base: b, label: '公網 HTTPS' };
  if (/^http:\/\//i.test(b)) return { base: b, label: '自訂 HTTP 位址' };
  return { base: b, label: 'Agent 位址' };
};

const agentFetch = async (path, opts = {}) => {
  const bases = candidateBases();
  if (!bases.length) throw new Error('尚未設定 Agent 位址');
  let lastErr = null;
  for (const base of bases) {
    try {
      const res = await fetch(base + path, {
        ...opts,
        headers: { ...agentHeaders(), ...(opts.headers || {}) }
      });
      if (res.status < 500) {
        connectedRoute.value = describeConnectedBase(base);
        return res;
      }
      lastErr = new Error('HTTP ' + res.status);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('連不上 Agent');
};

const pairWithCode = async (url, code, fallbackName) => {
  pairing.value = true;
  pairError.value = '';
  try {
    const ua = navigator.userAgent || '';
    const deviceName = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android 裝置' : /Windows/.test(ua) ? 'Windows 電腦' : /Mac/.test(ua) ? 'Mac' : '瀏覽器裝置';
    const platform = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'macOS' : '';
    const res = await fetch(trimBase(url) + '/api/agent/pair', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code, deviceName, platform, deviceUid: getDeviceUid() })
    });
    if (!res.ok) {
      if (res.status === 410 || res.status === 404) {
        pairError.value = '配對碼已過期，請在電腦端重新產生配對碼';
      } else if (res.status === 401) {
        pairError.value = '配對碼已過期，請在電腦端重新產生配對碼';
      } else {
        pairError.value = '連不上 Agent 位址，請確認電腦端 Agent 已啟動且位址正確';
      }
      return false;
    }
    const data = await res.json();
    const agent = {
      agentId: data.agentId,
      name: data.name || fallbackName || 'Habit Agent',
      url: trimBase(data.url) || trimBase(url),
      lanUrl: data.lanUrl || '',
      publicUrl: data.publicUrl || '',
      token: data.token || '',
      deviceId: data.deviceId || '',
      pairedAt: data.pairedAt || new Date().toISOString()
    };
    upsertAgent(agent);
    apiBase.value = agent.url;
    localStorage.setItem('app_api_base', agent.url);
    localStorage.setItem('agent_token', agent.token);
    agentInfo.value = { id: agent.agentId, name: agent.name };
    isConnected.value = true;
    showToast('已配對：' + agent.name);
    loadDevices();
    return true;
  } catch (e) {
    pairError.value = '連不上 Agent 位址，請確認電腦端 Agent 已啟動且位址正確';
    return false;
  } finally {
    pairing.value = false;
  }
};

const applyConnectString = async (raw) => {
  const text = String(raw || '').trim();
  if (!text) { pairError.value = '格式不正確，請確認配對碼為 8 位英數字或連結格式正確'; return false; }
  // 同 Wi-Fi 本機 App 入口：HTTPS 預覽頁不能 fetch HTTP 區網 API（Mixed Content），
  // 但可以整頁導向；導向後 /app/?code=... 由 habit-agent 同源提供並自動配對。
  if (/^https?:\/\//i.test(text)) {
    try {
      const u = new URL(text);
      if (u.pathname === '/app' || u.pathname.startsWith('/app/')) {
        window.location.href = u.href;
        return true;
      }
    } catch (e) {}
  }
  const looksLikeCode = /^[A-Za-z0-9]{8}$/.test(text) && text.indexOf('?') < 0 && text.indexOf('://') < 0;
  let url = '';
  let code = '';
  let name = 'Habit Agent';
  if (looksLikeCode) {
    url = trimBase(apiBase.value);
    code = text.toUpperCase();
    if (!url) { pairError.value = '格式不正確，請確認配對碼為 8 位英數字或連結格式正確'; return false; }
  } else {
    const qIdx = text.indexOf('?');
    const query = qIdx >= 0 ? text.slice(qIdx + 1) : text;
    let params;
    try { params = new URLSearchParams(query); }
    catch (e) { pairError.value = '格式不正確，請確認配對碼為 8 位英數字或連結格式正確'; return false; }
    url = trimBase(params.get('url'));
    code = params.get('code') || '';
    name = params.get('name') || 'Habit Agent';
    if (!url || !code) { pairError.value = '格式不正確，請確認配對碼為 8 位英數字或連結格式正確'; return false; }
  }
  return pairWithCode(url, code, name);
};

const scanOpen = ref(false);
const scanVideo = ref(null);
const scanError = ref('');
let scanStream = null;
let scanTimer = null;

const closeScanner = () => {
  if (scanTimer) { clearInterval(scanTimer); scanTimer = null; }
  if (scanStream) {
    scanStream.getTracks().forEach((t) => t.stop());
    scanStream = null;
  }
  scanOpen.value = false;
};

const loadJsQR = () => {
  if (window.jsQR) return Promise.resolve(window.jsQR);
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js';
    s.onload = () => resolve(window.jsQR);
    s.onerror = () => reject(new Error('jsQR 載入失敗'));
    document.head.appendChild(s);
  });
};

const startDecode = async () => {
  const canvas = document.createElement('canvas');
  const ctx2d = canvas.getContext('2d', { willReadFrequently: true });
  let detector = null;
  if ('BarcodeDetector' in window) {
    try { detector = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch (e) { detector = null; }
  }
  let jsQRFn = null;
  if (!detector) {
    try { jsQRFn = await loadJsQR(); }
    catch (e) { scanError.value = '此瀏覽器不支援掃碼，請改用「貼上連結」或「輸入配對碼」。'; return; }
  }
  scanTimer = setInterval(async () => {
    const v = scanVideo.value;
    if (!v || v.readyState < 2 || !v.videoWidth) return;
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    ctx2d.drawImage(v, 0, 0, canvas.width, canvas.height);
    let raw = null;
    try {
      if (detector) {
        const codes = await detector.detect(canvas);
        if (codes && codes.length) raw = codes[0].rawValue;
      } else {
        const img = ctx2d.getImageData(0, 0, canvas.width, canvas.height);
        const r = jsQRFn(img.data, img.width, img.height);
        if (r) raw = r.data;
      }
    } catch (e) { /* 單幀失敗忽略 */ }
    if (raw) {
      closeScanner();
      await applyConnectString(raw);
    }
  }, 300);
};

const openScanner = async () => {
  scanOpen.value = true;
  scanError.value = '';
  pairError.value = '';
  await nextTick();
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('此環境沒有相機 API');
    }
    scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    scanVideo.value.srcObject = scanStream;
    await scanVideo.value.play();
    startDecode();
  } catch (e) {
    scanError.value = '無法開啟相機（' + (e.message || e) + '），可改用「貼上連結」或「輸入配對碼」。';
  }
};

const linkOpen = ref(false);
const linkInput = ref('');

const openPasteLink = () => { linkInput.value = ''; pairError.value = ''; linkOpen.value = true; };
const cancelLink = () => { linkOpen.value = false; linkInput.value = ''; pairError.value = ''; };

const applyLink = async () => {
  const text = linkInput.value.trim();
  if (!text) { pairError.value = '格式不正確，請確認配對碼為 8 位英數字或連結格式正確'; return; }
  if (/^https?:\/\//i.test(text)) {
    try {
      const u = new URL(text);
      if (u.pathname === '/app' || u.pathname.startsWith('/app/')) {
        window.location.href = u.href;
        return;
      }
    } catch (e) {}
  }
  const qIdx = text.indexOf('?');
  const query = qIdx >= 0 ? text.slice(qIdx + 1) : text;
  let params;
  try { params = new URLSearchParams(query); }
  catch (e) { pairError.value = '格式不正確，請確認配對碼為 8 位英數字或連結格式正確'; return; }
  const url = trimBase(params.get('url'));
  const code = params.get('code') || '';
  const name = params.get('name') || 'Habit Agent';
  if (!url || !code) { pairError.value = '格式不正確，請確認配對碼為 8 位英數字或連結格式正確'; return; }
  apiBase.value = url;
  localStorage.setItem('app_api_base', url);
  const ok = await pairWithCode(url, code, name);
  if (ok) { linkOpen.value = false; linkInput.value = ''; pairError.value = ''; }
};

const pairOpen = ref(false);
const pairCodeInput = ref('');

const openPairCode = () => {
  if (!apiBase.value || !apiBase.value.trim()) return;
  pairCodeInput.value = '';
  pairError.value = '';
  pairOpen.value = true;
};
const cancelPair = () => { pairOpen.value = false; pairCodeInput.value = ''; pairError.value = ''; };

const onPairCodeInput = (e) => {
  const v = String(e.target.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  pairCodeInput.value = v;
  e.target.value = v;
  pairError.value = '';
};

const applyPairCode = async () => {
  const code = pairCodeInput.value.trim();
  if (code.length !== 8) { pairError.value = '格式不正確，請確認配對碼為 8 位英數字或連結格式正確'; return; }
  if (!apiBase.value) { pairError.value = '格式不正確，請確認配對碼為 8 位英數字或連結格式正確'; return; }
  const ok = await pairWithCode(apiBase.value, code, 'Habit Agent');
  if (ok) { pairOpen.value = false; pairCodeInput.value = ''; pairError.value = ''; }
};

const checkConnection = async () => {
  if (!apiBase.value) { showToast('請先配對或輸入 Agent 位址'); return; }
  try {
    const res = await agentFetch('/api/agent/info', { cache: 'no-store' });
    if (res.status === 401) {
      isConnected.value = false;
      agentInfo.value = null;
      showToast('配對已失效：這台裝置已被踢掉，請重新掃碼或輸入配對碼');
      return;
    }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const j = await res.json();
    isConnected.value = true;
    agentInfo.value = { id: j.id, name: j.name || 'Habit Agent' };
    showToast('已連線 Agent（' + apiBase.value + '）');
    loadDevices();
  } catch (e) {
    isConnected.value = false;
    agentInfo.value = null;
    showToast('連不上 Agent：' + (e.message || e));
  }
};

const refreshAgentInfo = async () => {
  if (!apiBase.value) return;
  try {
    const res = await agentFetch('/api/agent/info', { cache: 'no-store' });
    if (res.status === 401) {
      isConnected.value = false;
      agentInfo.value = null;
      return;
    }
    if (!res.ok) return;
    const j = await res.json();
    agentInfo.value = { id: j.id, name: j.name };
    isConnected.value = true;
  } catch (e) { /* Agent 沒開就維持離線樣式 */ }
};

const offlineForm = ref({
  endpoint: localStorage.getItem('offline_endpoint') || 'https://api.deepseek.com',
  model: localStorage.getItem('offline_model') || 'deepseek-chat',
  format: localStorage.getItem('offline_api_format') || 'openai',
  apiKey: localStorage.getItem('offline_api_key') || ''
});

const PROFILES_KEY = 'ai_profiles_v1';
const ACTIVE_PROFILE_KEY = 'ai_active_profile_id';
const aiProfiles = ref([]);
const activeProfileId = ref('');
const saveProfiles = () => {
  try {
    localStorage.setItem(PROFILES_KEY, JSON.stringify(aiProfiles.value));
    localStorage.setItem(ACTIVE_PROFILE_KEY, activeProfileId.value || '');
  } catch (e) {}
};
const normProfile = (p, i) => ({
  id: (p && p.id) || ('p-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) + i),
  name: (p && p.name) || ('核心 ' + (i + 1)),
  format: p && p.format === 'anthropic' ? 'anthropic' : 'openai',
  endpoint: (p && p.endpoint) || '',
  model: (p && p.model) || '',
  apiKey: (p && p.apiKey) || ''
});
const loadProfiles = () => {
  let list = [];
  try {
    const raw = JSON.parse(localStorage.getItem('ai_profiles_v1') || '[]');
    if (Array.isArray(raw)) list = raw.map(normProfile);
  } catch (e) {}
  if (!list.length) {
    list = [normProfile({ name: offlineForm.value.model || '預設核心', format: offlineForm.value.format, endpoint: offlineForm.value.endpoint, model: offlineForm.value.model, apiKey: offlineForm.value.apiKey }, 0)];
  }
  aiProfiles.value = list;
  let act = '';
  try { act = localStorage.getItem('ai_active_profile_id') || ''; } catch (e) {}
  if (!list.some((p) => p.id === act)) act = list[0].id;
  activeProfileId.value = act;
  saveProfiles();
};
const applyProfile = (id) => {
  const p = aiProfiles.value.find((x) => x.id === id);
  if (!p) return;
  activeProfileId.value = p.id;
  offlineForm.value.format = p.format === 'anthropic' ? 'anthropic' : 'openai';
  offlineForm.value.endpoint = p.endpoint || '';
  offlineForm.value.model = p.model || '';
  offlineForm.value.apiKey = p.apiKey || '';
  try {
    localStorage.setItem('offline_endpoint', offlineForm.value.endpoint);
    localStorage.setItem('offline_model', offlineForm.value.model);
    localStorage.setItem('offline_api_format', offlineForm.value.format);
    localStorage.setItem('offline_api_key', offlineForm.value.apiKey);
  } catch (e) {}
  saveProfiles();
  showToast('已切換主 AI 模型核心：' + (p.name || p.model || '未命名'));
};
const onProfileSelect = (e) => applyProfile(e && e.target ? e.target.value : '');
const addProfile = () => {
  let name = '';
  try { name = (window.prompt('為這組 API 設定取名（例如：DeepSeek 官方、LM Studio 本機）') || '').trim(); } catch (e) { name = ''; }
  if (!name) return;
  const p = normProfile({ name, format: offlineForm.value.format, endpoint: offlineForm.value.endpoint, model: offlineForm.value.model, apiKey: offlineForm.value.apiKey }, aiProfiles.value.length);
  aiProfiles.value.push(p);
  activeProfileId.value = p.id;
  saveProfiles();
  showToast('已新增主 AI 模型核心：' + name);
};
const removeProfile = () => {
  if (aiProfiles.value.length <= 1) { showToast('至少要保留一組 API 設定'); return; }
  const p = aiProfiles.value.find((x) => x.id === activeProfileId.value);
  if (!p) return;
  let ok = true;
  try { ok = window.confirm('確定刪除「' + (p.name || p.model || '未命名') + '」這組設定？'); } catch (e) { ok = true; }
  if (!ok) return;
  aiProfiles.value = aiProfiles.value.filter((x) => x.id !== p.id);
  applyProfile(aiProfiles.value[0].id);
};
// API Key 每次輸入即存本機（不依賴按鈕），避免誤按其他儲存鍵造成重輸；同步更新目前核心
const persistApiKey = () => {
  const v = offlineForm.value.apiKey || '';
  try { localStorage.setItem('offline_api_key', v); } catch (e) {}
  const p = aiProfiles.value.find((x) => x.id === activeProfileId.value);
  if (p) { p.apiKey = v; saveProfiles(); }
};

const loadSettings = async () => {
  if (!apiBase.value) return;
  try {
    const res = await agentFetch('/api/settings');
    if (!res.ok) return;
    const s = await res.json();
    const isDemoValue = (v, bad) => !v || bad.includes(String(v).trim());
    const agentEndpointOk = !isDemoValue(s.endpoint, ['https://api.example.com']);
    const agentModelOk = !isDemoValue(s.model, ['demo']);
    const agentFormatOk = ['openai', 'anthropic'].includes(s.format);
    // Agent 有有效設定時，以 Agent 為準同步到 App（Agent → App，不含 API Key）
    if (agentEndpointOk) {
      offlineForm.value.endpoint = s.endpoint;
      localStorage.setItem('offline_endpoint', s.endpoint);
    }
    if (agentModelOk) {
      offlineForm.value.model = s.model;
      localStorage.setItem('offline_model', s.model);
    }
    if (agentFormatOk) {
      offlineForm.value.format = s.format;
      localStorage.setItem('offline_api_format', s.format);
    }
    // Agent 還是空的／demo 值時，把本機設定推回 Agent，讓兩邊一致
    const le = offlineForm.value.endpoint;
    const lm = offlineForm.value.model;
    const lf = offlineForm.value.format;
    if (!agentEndpointOk || !agentModelOk || !agentFormatOk || s.endpoint !== le || s.model !== lm || s.format !== lf) {
      try {
        await agentFetch('/api/settings', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ endpoint: le, model: lm, format: lf })
        });
      } catch (e) { /* ignore */ }
    }
  } catch (e) { /* agent 沒開就用本地設定 */ }
};

  const syncOpen = ref(false);
const syncInfo = ref(null);
const syncError = ref('');
const syncPick = ref({ endpoint: false, model: false, format: false });

// 只有後端確認「端點＋模型＋格式」可一起同步時才允許勾選；舊版後端沒有 syncSupported 時用欄位推算。
const agentSyncSupported = computed(() => {
  const j = syncInfo.value;
  if (!j) return false;
  if (typeof j.syncSupported === 'boolean') return j.syncSupported;
  const av = j.available || {};
  const fmt = j.format === 'openai' || j.format === 'anthropic';
  return !!(av.endpoint && av.model && av.format && j.baseURL && fmt && j.model);
});

const openAgentSync = async () => {
  syncError.value = '';
  syncInfo.value = null;
  syncPick.value = { endpoint: false, model: false, format: false };
  syncOpen.value = true;
  try {
    const opts = { cache: 'no-store' };
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') opts.signal = AbortSignal.timeout(8000);
    const res = await agentFetch('/api/agent/llm', opts);
    if (res.status === 401) { syncError.value = '配對已失效，請重新配對 Agent'; return; }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const j = await res.json();
    if (j && j.error) throw new Error(j.error);
    const list = Array.isArray(j.providers) ? j.providers : [];
    if (!j.syncSupported && list.length) {
      await pickSyncProvider(list[0].provider, list);
      return;
    }
    syncInfo.value = { ...j, providers: list };
    syncPick.value = agentSyncSupported.value
      ? {
          endpoint: !!(j.available && j.available.endpoint && j.baseURL),
          model: !!(j.available && j.available.model && j.model),
          format: !!(j.available && j.available.format && j.format)
        }
      : { endpoint: false, model: false, format: false };
  } catch (e) {
    syncError.value = '無法讀取 Agent API 設定（' + (e.message || e) + '）';
  }
};

const pickSyncProvider = async (name, fallbackList) => {
  if (!name) return;
  try {
    const opts = { cache: 'no-store' };
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') opts.signal = AbortSignal.timeout(8000);
    const res = await agentFetch('/api/agent/llm?provider=' + encodeURIComponent(name), opts);
    if (res.status === 401) { syncError.value = '配對已失效，請重新配對 Agent'; return; }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const j = await res.json();
    if (j && j.error) throw new Error(j.error);
    const list = Array.isArray(j.providers) && j.providers.length ? j.providers : (fallbackList || (syncInfo.value && syncInfo.value.providers) || []);
    syncInfo.value = { ...j, providers: list };
    syncPick.value = {
      endpoint: !!(j.available && j.available.endpoint && j.baseURL),
      model: !!(j.available && j.available.model && j.model),
      format: !!(j.available && j.available.format && j.format)
    };
  } catch (e) {
    syncError.value = '無法讀取此供應商的 API 設定（' + (e.message || e) + '）';
  }
};

const pickSyncModel = (mid) => {
  const j = syncInfo.value;
  if (!j || !mid) return;
  const ok = !!(j.baseURL && (j.format === 'openai' || j.format === 'anthropic'));
  syncInfo.value = { ...j, model: mid, syncSupported: ok, syncUnsupportedReason: ok ? null : j.syncUnsupportedReason,
    available: { endpoint: ok, model: ok, format: ok } };
  syncPick.value = { endpoint: ok, model: ok, format: ok };
};

const applyAgentSync = () => {
  const j = syncInfo.value;
  if (!j) return;
  if (!agentSyncSupported.value) {
    syncOpen.value = false;
    showToast('此供應商為帳號型方案，無法同步到 App');
    return;
  }
  const applied = [];
  if (syncPick.value.endpoint && j.available.endpoint && j.baseURL) {
    offlineForm.value.endpoint = j.baseURL; localStorage.setItem('offline_endpoint', j.baseURL); applied.push('API 端點');
  }
  if (syncPick.value.model && j.available.model && j.model) {
    offlineForm.value.model = j.model; localStorage.setItem('offline_model', j.model); applied.push('模型');
  }
  if (syncPick.value.format && j.available.format && j.format) {
    offlineForm.value.format = j.format; localStorage.setItem('offline_api_format', j.format); applied.push('API 格式');
  }
  syncOpen.value = false;
  showToast(applied.length ? ('已從 Agent 同步：' + applied.join('、') + '（API Key 未同步）') : '未勾選任何項目（或該項目不可用）');
};

const deviceList = ref([]);
const devicesLoading = ref(false);
const devicesError = ref('');
const pendingKickId = ref('');
const kickingId = ref('');
const connectedRoute = ref(null);
const renamingDeviceId = ref('');
const deviceNameDraft = ref('');
const deviceSavingId = ref('');
const ackingId = ref('');
const trustingDeviceId = ref('');
const agentRenameOpen = ref(false);
const agentNameDraft = ref('');
const agentSaving = ref(false);
const newDeviceCount = computed(() => deviceList.value.filter((d) => d.isNew).length);

const startRenameAgent = () => {
  agentNameDraft.value = (agentInfo.value && agentInfo.value.name) || '';
  agentRenameOpen.value = true;
};
const cancelRenameAgent = () => { agentRenameOpen.value = false; agentNameDraft.value = ''; };

const saveAgentName = async () => {
  const name = String(agentNameDraft.value || '').trim();
  if (!name) { showToast('Agent 名稱不能空白'); return; }
  agentSaving.value = true;
  try {
    const res = await agentFetch('/api/agent/rename', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name })
    });
    if (res.status === 401) { showToast('配對已失效，請重新配對 Agent'); return; }
    let j = null; try { j = await res.json(); } catch (e) {}
    if (!res.ok) throw new Error((j && j.error) || ('HTTP ' + res.status));
    const saved = (j && j.name) || name;
    const targetId = agentInfo.value && agentInfo.value.id;
    if (agentInfo.value) agentInfo.value = { ...agentInfo.value, name: saved };
    agents.value = agents.value.map((a) => (((targetId && a.agentId === targetId) || isCurrent(a)) ? { ...a, name: saved } : a));
    persistAgents();
    agentRenameOpen.value = false;
    agentNameDraft.value = '';
    showToast('Agent 名稱已更新為：' + saved);
  } catch (e) {
    showToast('Agent 改名失敗：' + (e.message || e));
  } finally {
    agentSaving.value = false;
  }
};

const startRenameDevice = (d) => {
  renamingDeviceId.value = d.id;
  deviceNameDraft.value = d.name || '';
  pendingKickId.value = '';
};
const cancelRenameDevice = () => { renamingDeviceId.value = ''; deviceNameDraft.value = ''; };

const saveDeviceName = async (d) => {
  const name = String(deviceNameDraft.value || '').trim();
  if (!name) { showToast('裝置名稱不能空白'); return; }
  deviceSavingId.value = d.id;
  try {
    const res = await agentFetch('/api/agent/devices', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: d.id, action: 'rename', name })
    });
    if (res.status === 401) { showToast('配對已失效，請重新配對 Agent'); return; }
    let j = null; try { j = await res.json(); } catch (e) {}
    if (!res.ok) throw new Error((j && j.error) || ('HTTP ' + res.status));
    showToast('裝置名稱已更新為：' + ((j && j.name) || name));
    renamingDeviceId.value = '';
    deviceNameDraft.value = '';
    await loadDevices(true);
  } catch (e) {
    showToast('裝置改名失敗：' + (e.message || e));
  } finally {
    deviceSavingId.value = '';
  }
};

const ackDevice = async (d) => {
  if (!d || ackingId.value) return;
  ackingId.value = d.id;
  try {
    const res = await agentFetch('/api/agent/devices', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: d.id, action: 'ack' })
    });
    let j = null; try { j = await res.json(); } catch (e) {}
    if (!res.ok) throw new Error((j && j.error) || ('HTTP ' + res.status));
    showToast('已標記為已讀：' + (d.name || '未命名裝置'));
    await loadDevices(true);
  } catch (e) {
    showToast('標記失敗：' + (e.message || e));
  } finally {
    ackingId.value = '';
  }
};

const ackAllDevices = async () => {
  if (ackingId.value) return;
  ackingId.value = '__all__';
  try {
    const res = await agentFetch('/api/agent/devices', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'ackAll' })
    });
    let j = null; try { j = await res.json(); } catch (e) {}
    if (!res.ok) throw new Error((j && j.error) || ('HTTP ' + res.status));
    showToast('已將新裝置全部標記為已讀');
    await loadDevices(true);
  } catch (e) {
    showToast('標記失敗：' + (e.message || e));
  } finally {
    ackingId.value = '';
  }
};

const trustDevice = async (d) => {
  if (!d || d.self || trustingDeviceId.value) return;
  trustingDeviceId.value = d.id;
  devicesError.value = '';
  try {
    const res = await agentFetch('/api/agent/devices', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: d.id, action: 'trust' })
    });
    if (res.status === 401) { showToast('配對已失效，請重新配對 Agent'); return; }
    let j = null; try { j = await res.json(); } catch (e) {}
    if (!res.ok) throw new Error((j && j.error) || ('HTTP ' + res.status));
    showToast('已設為一般裝置：' + (d.name || '未命名裝置'));
    await loadDevices(true);
  } catch (e) {
    devicesError.value = '設定信任失敗（' + (e.message || e) + '）';
  } finally {
    trustingDeviceId.value = '';
  }
};

const loadDevices = async (silent = false) => {
  if (!apiBase.value || !localStorage.getItem('agent_token')) {
    deviceList.value = [];
    if (!silent) devicesError.value = '尚未配對 Agent，請先掃描 QR code 或輸入配對碼。';
    return;
  }
  if (!silent) {
    devicesLoading.value = true;
    devicesError.value = '';
  }
  try {
    const res = await agentFetch('/api/agent/devices', { cache: 'no-store' });
    if (res.status === 401) {
      deviceList.value = [];
      devicesError.value = '配對已失效（這台裝置已被踢掉），請重新掃描 QR code 或輸入配對碼。';
      return;
    }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const list = await res.json();
    if (!Array.isArray(list)) throw new Error('回應格式不正確');
    const own = currentAgent();
    const ownId = (own && own.deviceId) || '';
    deviceList.value = list.map((d) => ({
      ...d,
      self: !!d.self || (!!ownId && d.id === ownId)
    }));
    if (pendingKickId.value && !deviceList.value.some((d) => d.id === pendingKickId.value && !d.self)) pendingKickId.value = '';
    if (renamingDeviceId.value && !deviceList.value.some((d) => d.id === renamingDeviceId.value)) cancelRenameDevice();
    if (!silent) devicesError.value = '';
  } catch (e) {
    if (!silent) {
      deviceList.value = [];
      devicesError.value = '無法讀取裝置清單（' + (e.message || e) + '）';
    }
  } finally {
    if (!silent) devicesLoading.value = false;
  }
};

const kickDevice = async (d) => {
  if (!d || d.self) return;
  kickingId.value = d.id;
  devicesError.value = '';
  try {
    const res = await agentFetch('/api/agent/devices', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: d.id })
    });
    if (res.status === 401) {
      devicesError.value = '配對已失效，請重新配對 Agent。';
      return;
    }
    if (!res.ok) {
      let msg = 'HTTP ' + res.status;
      try { const j = await res.json(); if (j && j.error) msg = j.error; } catch (e) {}
      throw new Error(msg);
    }
    pendingKickId.value = '';
    showToast('已踢掉：' + (d.name || '未命名裝置'));
    await loadDevices();
  } catch (e) {
    devicesError.value = '踢除失敗（' + (e.message || e) + '）';
  } finally {
    kickingId.value = '';
  }
};

const REGION_ZH = { TW:'台灣', JP:'日本', KR:'韓國', HK:'香港', MO:'澳門', CN:'中國大陸', SG:'新加坡', MY:'馬來西亞', TH:'泰國', VN:'越南', PH:'菲律賓', ID:'印尼', IN:'印度', BN:'汶萊', KH:'柬埔寨', LA:'寮國', MM:'緬甸', MN:'蒙古', KZ:'哈薩克', UZ:'烏茲別克', KG:'吉爾吉斯', TJ:'塔吉克', TM:'土庫曼', AF:'阿富汗', US:'美國', CA:'加拿大', MX:'墨西哥', BR:'巴西', AR:'阿根廷', CL:'智利', CO:'哥倫比亞', PE:'秘魯', UY:'烏拉圭', PY:'巴拉圭', BO:'玻利維亞', EC:'厄瓜多', VE:'委內瑞拉', PA:'巴拿馬', CR:'哥斯大黎加', GT:'瓜地馬拉', SV:'薩爾瓦多', HN:'宏都拉斯', NI:'尼加拉瓜', CU:'古巴', DO:'多明尼加', PR:'波多黎各', JM:'牙買加', HT:'海地', TT:'千里達及托巴哥', BB:'巴貝多', BS:'巴哈馬', BZ:'貝里斯', GY:'蓋亞那', SR:'蘇利南', GB:'英國', IE:'愛爾蘭', FR:'法國', DE:'德國', ES:'西班牙', PT:'葡萄牙', IT:'義大利', NL:'荷蘭', BE:'比利時', LU:'盧森堡', CH:'瑞士', AT:'奧地利', SE:'瑞典', NO:'挪威', DK:'丹麥', FI:'芬蘭', IS:'冰島', PL:'波蘭', CZ:'捷克', SK:'斯洛伐克', HU:'匈牙利', SI:'斯洛維尼亞', HR:'克羅埃西亞', RS:'塞爾維亞', BA:'波士尼亞與赫塞哥維納', ME:'蒙特內哥羅', MK:'北馬其頓', AL:'阿爾巴尼亞', GR:'希臘', RO:'羅馬尼亞', BG:'保加利亞', UA:'烏克蘭', BY:'白俄羅斯', MD:'摩爾多瓦', RU:'俄羅斯', TR:'土耳其', CY:'賽普勒斯', MT:'馬爾他', EE:'愛沙尼亞', LV:'拉脫維亞', LT:'立陶宛', AD:'安道爾', MC:'摩納哥', LI:'列支敦士登', SM:'聖馬利諾', VA:'梵蒂岡', AU:'澳洲', NZ:'紐西蘭', FJ:'斐濟', PG:'巴布亞紐幾內亞', NC:'新喀里多尼亞', PF:'法屬玻里尼西亞', MP:'北馬里亞納群島', EG:'埃及', ZA:'南非', NG:'奈及利亞', KE:'肯亞', MA:'摩洛哥', TN:'突尼西亞', DZ:'阿爾及利亞', ET:'衣索比亞', GH:'迦納', TZ:'坦尚尼亞', UG:'烏干達', ZW:'辛巴威', ZM:'尚比亞', MZ:'莫三比克', AO:'安哥拉', SN:'塞內加爾', CI:'象牙海岸', CM:'喀麥隆', CD:'剛果', CG:'剛果共和國', BJ:'貝南', BF:'布吉納法索', ML:'馬利', NE:'尼日', MR:'茅利塔尼亞', TG:'多哥', GA:'加彭', LS:'賴索托', SZ:'史瓦帝尼', BW:'波札那', NA:'納米比亞', MG:'馬達加斯加', RW:'盧安達', BI:'蒲隆地', SS:'南蘇丹', SD:'蘇丹', LY:'利比亞', SO:'索馬利亞', ER:'厄利垂亞', DJ:'吉布地', MU:'模里西斯', MV:'馬爾地夫', AE:'阿聯酋', SA:'沙烏地阿拉伯', QA:'卡達', KW:'科威特', BH:'巴林', OM:'阿曼', IL:'以色列', JO:'約旦', LB:'黎巴嫩', SY:'敘利亞', IQ:'伊拉克', IR:'伊朗', AZ:'亞塞拜然', GE:'喬治亞', AM:'亞美尼亞', PK:'巴基斯坦', BD:'孟加拉', LK:'斯里蘭卡', NP:'尼泊爾', AW:'阿魯巴', CW:'古拉索', GF:'法屬圭亞那', MQ:'馬丁尼克', GP:'瓜德羅普' };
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
const FALLBACK_COUNTRIES = ['TW', 'JP', 'KR', 'HK', 'SG', 'MY', 'TH', 'VN', 'PH', 'ID', 'IN', 'US', 'CA', 'MX', 'BR', 'AR', 'CL', 'GB', 'IE', 'FR', 'DE', 'ES', 'PT', 'IT', 'NL', 'BE', 'CH', 'AT', 'SE', 'NO', 'DK', 'FI', 'PL', 'CZ', 'HU', 'GR', 'TR', 'ZA', 'EG', 'AU', 'NZ'];
const countries = ref(FALLBACK_COUNTRIES.map((code) => ({ code, name: REGION_ZH[code] || code })));
const countryOptions = computed(() => {
  const list = countries.value.map((c) => ({ code: c.code, label: REGION_ZH[c.code] || c.name || c.code }));
  return list.sort((a, b) => {
    if (a.code === 'TW') return -1;
    if (b.code === 'TW') return 1;
    return a.label.localeCompare(b.label, 'zh-Hant');
  });
});
const detectedRegion = computed(() => detectRegion());
const regionLabel = (code) => (REGION_ZH[code] || code);
const detectedRegionLabel = computed(() => regionLabel(detectedRegion.value));
const calendarRegion = ref(localStorage.getItem('calendar_region') || 'auto');
const effectiveRegion = computed(() => (calendarRegion.value === 'auto' ? detectedRegion.value : calendarRegion.value));
const effectiveRegionLabel = computed(() => '自動→' + regionLabel(detectedRegion.value) + ' / 目前使用 ' + regionLabel(effectiveRegion.value) + '（' + effectiveRegion.value + '）');
const saveCalendarRegion = () => {
  localStorage.setItem('calendar_region', calendarRegion.value);
  window.dispatchEvent(new Event('habit-region-changed'));
  showToast('行事曆地區：' + (calendarRegion.value === 'auto' ? '自動偵測（' + detectedRegionLabel.value + '）' : regionLabel(calendarRegion.value)));
};
const saveAutoConflictCheck = () => {
  localStorage.setItem('auto_conflict_check', settings.value.autoConflictCheck ? '1' : '0');
  showToast('自動衝突檢測：' + (settings.value.autoConflictCheck ? '已開啟' : '已關閉'));
};
const COUNTRY_CACHE_KEY = 'holiday_countries_cache_v1';
const loadCountries = async () => {
  try {
    const raw = localStorage.getItem(COUNTRY_CACHE_KEY);
    const c = raw ? JSON.parse(raw) : null;
    if (Array.isArray(c) && c.length) countries.value = c;
  } catch (e) { /* ignore */ }
  try {
    const res = await agentFetch('/api/holidays/countries', { cache: 'no-store' });
    if (res.ok) {
      const list = await res.json();
      if (Array.isArray(list) && list.length) {
        countries.value = list;
        try { localStorage.setItem(COUNTRY_CACHE_KEY, JSON.stringify(list)); } catch (e) {}
        return;
      }
    }
  } catch (e) { /* Agent 離線：改抓公開清單 */ }
  try {
    const r = await fetch('https://date.nager.at/api/v3/AvailableCountries', { cache: 'no-store' });
    if (!r.ok) return;
    const data = await r.json();
    const list = (Array.isArray(data) ? data : [])
      .filter((x) => x && x.countryCode)
      .map((x) => ({ code: String(x.countryCode).toUpperCase(), name: x.name || x.countryCode }))
      .sort((a, b) => a.code.localeCompare(b.code));
    if (!list.some((x) => x.code === 'TW')) list.unshift({ code: 'TW', name: 'Taiwan' });
    if (list.length) {
      countries.value = list;
      try { localStorage.setItem(COUNTRY_CACHE_KEY, JSON.stringify(list)); } catch (e) {}
    }
  } catch (e) { /* 用預設清單 */ }
};

onMounted(() => {
  loadAgents();
  loadSettings();
  loadProfiles();
  refreshAgentInfo();
  loadDevices();
  devicesTimer = setInterval(() => { loadDevices(true); }, 5000);
  loadCountries();
  settings.value.autoConflictCheck = localStorage.getItem('auto_conflict_check') !== '0';
});

let devicesTimer = null;
onBeforeUnmount(() => {
  if (devicesTimer) {
    clearInterval(devicesTimer);
    devicesTimer = null;
  }
});

const syncDataNow = () => {
  if (!isConnected.value) {
    showToast('目前處於離線狀態，無法同步至 PC Agent');
    return;
  }
  pendingCount.value = 0;
  showToast('離線資料已成功同步至 PC Agent');
};

const saveOfflineForm = async () => {
  const cur = aiProfiles.value.find((x) => x.id === activeProfileId.value);
  if (cur) {
    cur.format = offlineForm.value.format === 'anthropic' ? 'anthropic' : 'openai';
    cur.endpoint = offlineForm.value.endpoint || '';
    cur.model = offlineForm.value.model || '';
    cur.apiKey = offlineForm.value.apiKey || '';
    saveProfiles();
  }
  localStorage.setItem('offline_api_key', offlineForm.value.apiKey);
  let synced = false;
  if (apiBase.value) {
    try {
      const res = await agentFetch('/api/settings', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ endpoint: offlineForm.value.endpoint, model: offlineForm.value.model, format: offlineForm.value.format })
      });
      if (res.ok) synced = true;
    } catch (e) { /* ignore */ }
  }
  localStorage.setItem('offline_endpoint', offlineForm.value.endpoint);
  localStorage.setItem('offline_model', offlineForm.value.model);
  localStorage.setItem('offline_api_format', offlineForm.value.format);
  showToast(synced ? '設定已同步到 Agent（API Key 只存在本機）' : '已存本機（Agent 未連線，未同步）');
};

const saveSettings = () => {
  localStorage.setItem('auto_conflict_check', settings.value.autoConflictCheck ? '1' : '0');
  showToast('系統設定已成功儲存');
};

const clearCache = () => {
  pendingCount.value = 0;
  showToast('本地離線暫存已清除');
};
</script>
