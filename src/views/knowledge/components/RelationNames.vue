<template>
  <div class="relation-names">
    <el-tag v-for="item in items" :key="String(item.id)">
      {{ item.title || item.name || `编号 ${item.id}` }}
    </el-tag>
    <span v-if="!items.length" class="empty">未关联</span>
  </div>
</template>
<script setup>
import { getReferenceRecord } from '@/api/knowledge/reference-requests'
const props = defineProps({
  type: String,
  ids: { type: Array, default: () => [] },
  hideUnreadable: Boolean
})
const items = ref([])
let generation = 0
watch(
  () => props.ids,
  async (ids) => {
    const ticket = ++generation
    items.value = []
    const result = await Promise.all(
      (ids || []).map((id) =>
        getReferenceRecord(props.type, id)
          .then((r) => r.data)
          .catch(() => props.hideUnreadable ? null : { id, title: `编号 ${id}（无法读取）` })
      )
    )
    if (ticket === generation) items.value = result.filter(item => item && (!props.hideUnreadable || item.name || item.title))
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
.empty {
  color: #909399;
}
</style>
