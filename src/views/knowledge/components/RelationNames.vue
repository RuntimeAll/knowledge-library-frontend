<template>
  <div class="relation-names">
    <ul v-if="detail && items.length" class="relation-details">
      <li v-for="item in items" :key="String(item.id)">
        <span class="relation-name">{{ item.title || item.name || `编号 ${item.id}` }}</span>
        <router-link v-if="to" class="relation-action" :to="to(item)" :aria-label="`继续处理考点 ${item.title || item.name}`">
          继续处理
        </router-link>
      </li>
    </ul>
    <template v-else>
      <el-tag v-for="item in items" :key="String(item.id)">{{ item.title || item.name || `编号 ${item.id}` }}</el-tag>
    </template>
    <span v-if="!items.length" :class="detail ? 'detail-empty' : 'empty'">
      {{ detail && ids.length ? (loading ? '正在读取名称' : '当前无法读取名称') : '未关联' }}
    </span>
  </div>
</template>
<script setup>
import { getReferenceRecord } from '@/api/knowledge/reference-requests'
const props = defineProps({
  type: String,
  ids: { type: Array, default: () => [] },
  hideUnreadable: Boolean,
  to: Function,
  detail: Boolean
})
const items = ref([]), loading = ref(false)
let generation = 0
watch(
  () => props.ids,
  async (ids) => {
    const ticket = ++generation
    items.value = []
    loading.value = Boolean(ids.length)
    const result = await Promise.all(
      (ids || []).map((id) =>
        getReferenceRecord(props.type, id)
          .then((r) => r.data)
          .catch(() => props.hideUnreadable ? null : { id, title: `编号 ${id}（无法读取）` })
      )
    )
    if (ticket === generation) {
      items.value = result.filter(item => item && (!props.hideUnreadable || item.name || item.title))
      loading.value = false
    }
  },
  { immediate: true, deep: true }
)
</script>
<style scoped>
.relation-names {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.relation-details { display: grid; gap: 6px; padding: 0; margin: 0; width: 100%; list-style: none; }
.relation-details li { display: flex; flex-wrap: wrap; align-items: baseline; gap: 3px 12px; font-size: 14px; line-height: 1.6; }
.relation-name { min-width: 0; overflow-wrap: anywhere; color: var(--el-text-color-primary); }
.relation-action { color: var(--el-color-primary-dark-2); text-decoration: underline; text-underline-offset: 3px; }
.relation-action:hover, .relation-action:focus-visible { text-decoration-thickness: 2px; }
.detail-empty { font-size: 14px; color: var(--el-text-color-regular); }
.empty {
  color: #909399;
}
</style>
