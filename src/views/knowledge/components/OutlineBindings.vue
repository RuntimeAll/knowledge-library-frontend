<template>
  <div class="outline-bindings">
    <div v-for="binding in bindings" :key="`${binding.outlineId}-${binding.nodeId || 'root'}`">
      <router-link class="outline-link" :to="{ path: '/knowledge/outline', query: { outlineId: binding.outlineId, nodeId: binding.nodeId || undefined } }">
        {{ binding.outlineTitle }}
      </router-link>
      <div class="binding-detail">
        {{ bindingLabels(binding).join(' · ') }}
        <span v-if="binding.edition"> · {{ binding.edition }}</span>
        <div>{{ binding.nodeTitle || '待定位章节' }}</div>
      </div>
    </div>
    <span v-if="!bindings.length" class="binding-detail">尚未挂载教材大纲</span>
  </div>
</template>
<script setup>
import { dictionaries, loadDictionary, loadOutlineOptions } from './labels'
defineProps({ bindings: { type: Array, default: () => [] } })
loadDictionary('subject')
loadOutlineOptions()
function bindingLabels(binding) {
  const fields = { subject: '学科', textbookVersion: '教材', grade: '年级', term: '学期' }
  return Object.entries(fields).flatMap(([field, name]) => {
    const value = binding[field]
    return value ? [dictionaries[field]?.[value] || `${name} ${value}`] : []
  })
}
</script>
<style scoped>
.outline-bindings { display: flex; flex-direction: column; gap: 8px; }
.outline-link { color: var(--el-color-primary-dark-2); line-height: 1.8; }
.outline-link:hover { text-decoration: underline; }
.binding-detail { color: var(--el-text-color-regular); font-size: 12px; line-height: 1.6; }
</style>
