<template>
  <div class="work-picker">
    <el-tag v-if="modelValue" :closable="!disabled" @close="$emit('update:modelValue', null)">{{ modelValue.title }}</el-tag>
    <el-button plain type="primary" :disabled="disabled" @click="show">{{ modelValue ? '更换主成品' : '选择主成品' }}</el-button>
    <el-dialog v-model="open" title="选择主成品" width="820px" append-to-body>
      <el-form inline @submit.prevent="search">
        <el-form-item label="成品名称"><el-input v-model="query.title" clearable @keyup.enter="search" /></el-form-item>
        <el-form-item><el-button type="primary" @click="search">搜索</el-button></el-form-item>
      </el-form>
      <el-alert v-if="error" :title="error" type="error" :closable="false" class="mb8" />
      <el-table v-loading="loading" :data="rows" empty-text="没有匹配的主成品">
        <el-table-column label="成品" prop="title" min-width="220" />
        <el-table-column label="学科" width="90"><template #default="{ row }">{{ label('subject', row.subject) }}</template></el-table-column>
        <el-table-column label="成品分类" min-width="120"><template #default="{ row }">{{ resourceTypeLabel(row.resourceType) }}</template></el-table-column>
        <el-table-column label="当前版本" width="100"><template #default="{ row }">第 {{ row.currentVersionNo }} 版</template></el-table-column>
        <el-table-column label="操作" width="85"><template #default="{ row }"><el-button link type="primary" :disabled="excludeIds.some(id => String(id) === String(row.id))" @click="choose(row)">选择</el-button></template></el-table-column>
      </el-table>
      <pagination v-show="total > 0" v-model:page="query.pageNum" v-model:limit="query.pageSize" :total="total" @pagination="load" />
      <template #footer><el-button @click="open = false">关闭</el-button></template>
    </el-dialog>
  </div>
</template>
<script setup>
import { useProductResourceTypes } from './productResourceTypes'
const { resourceTypeLabel } = useProductResourceTypes()
import { listProductWorks } from '@/api/knowledge/product-library'
import { createRequestGeneration } from '@/utils/request-generation'
import useUserStore from '@/store/modules/user'
import { label } from '../components/labels'
import { libraryQuery, newLibraryQuery } from './libraryState'
const props = defineProps({ modelValue: Object, disabled: Boolean, excludeIds: { type: Array, default: () => [] } })
const emit = defineEmits(['update:modelValue'])
const open = ref(false), loading = ref(false), error = ref(''), rows = ref([]), total = ref(0), query = reactive(newLibraryQuery())
const generation = createRequestGeneration(), user = useUserStore()
async function load() {
  const ticket = generation.start()
  loading.value = true
  error.value = ''
  try {
    const { data } = await listProductWorks(libraryQuery(query))
    if (!generation.current(ticket)) return
    rows.value = data.rows || []
    total.value = Number(data.total || 0)
  } catch (failure) {
    if (generation.current(ticket)) { rows.value = []; total.value = 0; error.value = failure.message || '读取失败，请重试' }
  } finally { if (generation.current(ticket)) loading.value = false }
}
function search() { query.pageNum = 1; load() }
function show() { open.value = true; search() }
function choose(row) {
  if (props.disabled || props.excludeIds.some(id => String(id) === String(row.id))) return
  emit('update:modelValue', row)
  open.value = false
}
watch(open, visible => { if (!visible) generation.invalidate() })
watch(() => [user.id, user.token], () => { generation.invalidate(); rows.value = []; open.value = false })
onBeforeUnmount(generation.invalidate)
</script>
<style scoped>.work-picker{display:flex;gap:8px;align-items:center;flex-wrap:wrap}</style>
