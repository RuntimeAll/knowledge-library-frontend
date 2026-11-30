<template>
  <router-view />
</template>

<script setup>
import useSettingsStore from '@/store/modules/settings'
import { handleThemeStyle } from '@/utils/theme'

onMounted(() => {
  if (import.meta.env.VITE_APP_BASE_API === '/dev-api' && window.location.port === '5273') {
    document.documentElement.classList.add('knowledge-dev-admin')
  }
  nextTick(() => {
    // 初始化主题样式
    handleThemeStyle(useSettingsStore().theme)
  })
})
</script>
