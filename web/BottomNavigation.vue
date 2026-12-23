<template>
  <nav class="bg-slate-900 border-t border-slate-800 shadow-lg shadow-cyan-950/25 px-2 py-2 w-full">
    <div class="flex items-center justify-around max-w-lg mx-auto">
      <button 
        type="button"
        @click="handleSelect('/')"
        :class="[
          'flex flex-col items-center justify-center py-1 px-3 rounded-xl transition-all duration-200',
          currentTab === '/' ? 'text-cyan-400 bg-cyan-950/40 border border-cyan-800/60' : 'text-slate-300 hover:text-cyan-300'
        ]"
      >
        <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5 mb-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
        </svg>
        <span class="text-xs font-normal">首頁</span>
      </button>

      <button 
        type="button"
        @click="handleSelect('/calendar')"
        :class="[
          'flex flex-col items-center justify-center py-1 px-3 rounded-xl transition-all duration-200',
          currentTab === '/calendar' ? 'text-cyan-400 bg-cyan-950/40 border border-cyan-800/60' : 'text-slate-300 hover:text-cyan-300'
        ]"
      >
        <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5 mb-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
        <span class="text-xs font-normal">行事曆</span>
      </button>

      <button 
        type="button"
        @click="handleSelect('/audit')"
        :class="[
          'flex flex-col items-center justify-center py-1 px-3 rounded-xl transition-all duration-200',
          currentTab === '/audit' ? 'text-cyan-400 bg-cyan-950/40 border border-cyan-800/60' : 'text-slate-300 hover:text-cyan-300'
        ]"
      >
        <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5 mb-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
        </svg>
        <span class="text-xs font-normal">審核中心</span>
      </button>

      <button 
        type="button"
        @click="handleSelect('/chat')"
        :class="[
          'flex flex-col items-center justify-center py-1 px-2 rounded-xl transition-all duration-200',
          currentTab === '/chat' ? 'text-cyan-400 bg-cyan-950/40 border border-cyan-800/60' : 'text-slate-400 hover:text-cyan-300'
        ]"
      >
        <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5 mb-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 10h.01M12 10h.01M16 10h.01M21 12a8 8 0 01-8 8H8l-4 3v-5.5A8 8 0 0121 12z" />
        </svg>
        <span class="text-xs font-normal">AI 聊天</span>
      </button>

      <button 
        type="button"
        @click="handleSelect('/settings')"
        :class="[
          'flex flex-col items-center justify-center py-1 px-3 rounded-xl transition-all duration-200',
          currentTab === '/settings' ? 'text-cyan-400 bg-cyan-950/40 border border-cyan-800/60' : 'text-slate-300 hover:text-cyan-300'
        ]"
      >
        <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5 mb-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
        <span class="text-xs font-normal">設定</span>
      </button>
    </div>
  </nav>
</template>

<script setup>
const props = defineProps({
  currentTab: {
    type: String,
    default: '/'
  }
});

const emit = defineEmits(['switchTab']);

const handleSelect = (path) => {
  emit('switchTab', path);
};
</script>
