<template>
  <el-select
    :model-value="modelValue"
    :placeholder="placeholder"
    :loading="loading"
    :disabled="disabled"
    clearable
    value-on-clear=""
    style="width: 100%"
    @update:model-value="value => $emit('update:modelValue', value || '')"
    @visible-change="visible => { if (visible && !loaded && !loading) load(1) }"
  >
    <el-option
      v-if="modelValue && !rows.some(row => String(row.id) === modelValue)"
      :label="selectedLabel || ('版本编号 ' + modelValue)"
      :value="modelValue"
    />
    <el-option v-for="row in rows" :key="row.id" :label="versionLabel(row)" :value="String(row.id)" />
    <template #footer>
      <div v-if="error" class="version-options-footer">
        <span>{{ error }}</span>
        <el-button link type="primary" @click.stop="load(page)">重试</el-button>
      </div>
      <div v-else-if="total > pageSize" class="version-options-footer">
        <el-button link :disabled="page <= 1 || loading" @click.stop="load(page - 1)">上一批</el-button>
        <span>{{ page }} / {{ Math.ceil(total / pageSize) }}</span>
        <el-button link :disabled="page * pageSize >= total || loading" @click.stop="load(page + 1)">下一批</el-button>
      </div>
    </template>
  </el-select>
</template>

<script setup>
import { onBeforeUnmount, ref, watch } from 'vue'
import { listExperienceVersions } from '@/api/knowledge/experience'
import { createRequestGeneration } from '@/utils/request-generation'
import { label } from '../components/labels'

const props = defineProps({
  modelValue: { type: String, default: '' },
  experienceId: { type: String, required: true },
  placeholder: { type: String, required: true },
  selectedLabel: { type: String, default: '' },
  disabled: Boolean
})
defineEmits(['update:modelValue'])

const pageSize = 10
const page = ref(1), total = ref(0), rows = ref([])
const loading = ref(false), error = ref(''), loaded = ref(false)
const requests = createRequestGeneration()

function versionLabel(row) {
  return '第 ' + row.versionNo + ' 版 · ' + label('experienceVersionStatus', row.status) + ' · #' + row.id
}

async function load(pageNum) {
  if (!props.experienceId || pageNum < 1) return
  const ticket = requests.start()
  page.value = pageNum
  error.value = ''
  loading.value = true
  try {
    const response = await listExperienceVersions(props.experienceId, { pageNum, pageSize })
    if (!requests.current(ticket)) return
    rows.value = response.rows || []
    total.value = Number(response.total || 0)
    loaded.value = true
  } catch {
    if (requests.current(ticket)) error.value = '读取版本失败'
  } finally {
    if (requests.current(ticket)) loading.value = false
  }
}

watch(() => props.experienceId, () => {
  requests.invalidate()
  page.value = 1
  total.value = 0
  rows.value = []
  loading.value = false
  error.value = ''
  loaded.value = false
})
onBeforeUnmount(requests.invalidate)
</script>

<style scoped>
.version-options-footer { display: flex; align-items: center; justify-content: center; gap: 8px; }
</style>
