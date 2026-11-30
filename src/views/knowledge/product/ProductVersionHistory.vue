<template>
  <section aria-label="成品历史版本">
    <el-alert v-if="error" :title="error" type="error" :closable="false" class="mb8">
      <el-button link type="primary" @click="load">重试</el-button>
    </el-alert>
    <el-table v-loading="loading" :data="rows" row-key="versionId" empty-text="暂无历史版本">
      <el-table-column label="版本" width="110">
        <template #default="{ row }">第 {{ row.versionNo }} 版</template>
      </el-table-column>
      <el-table-column label="说明" prop="note" min-width="245" />
      <el-table-column label="创建时间" width="180">
        <template #default="{ row }">{{ row.createdAt ? parseTime(row.createdAt) : '—' }}</template>
      </el-table-column>
      <el-table-column label="操作" width="130">
        <template #default="{ row }">
          <el-button link type="primary" :loading="reading === row.versionId" @click="read(row)">查看此版</el-button>
        </template>
      </el-table-column>
    </el-table>
    <pagination v-if="total > query.pageSize" v-model:page="query.pageNum" v-model:limit="query.pageSize" :total="total" @pagination="load" />
  </section>
</template>

<script setup>
import { getProductWorkVersion, listProductWorkVersions } from '@/api/knowledge/product-library'
import { createRequestGeneration } from '@/utils/request-generation'

const props = defineProps({ workId: { type: String, required: true } })
const emit = defineEmits(['select'])
const requests = createRequestGeneration()
const details = createRequestGeneration()
const query = reactive({ pageNum: 1, pageSize: 20 })
const rows = ref([])
const total = ref(0)
const error = ref('')
const loading = ref(false)
const reading = ref('')

async function load() {
  const ticket = requests.start()
  loading.value = true
  error.value = ''
  try {
    const { data } = await listProductWorkVersions(props.workId, { ...query })
    if (!requests.current(ticket)) return
    rows.value = data.rows
    total.value = data.total
  } catch (failure) {
    if (requests.current(ticket)) error.value = failure.message || '读取成品版本列表失败'
  } finally {
    if (requests.current(ticket)) loading.value = false
  }
}

async function read(row) {
  const ticket = details.start()
  reading.value = row.versionId
  error.value = ''
  try {
    const { data } = await getProductWorkVersion(props.workId, row.versionId)
    if (details.current(ticket)) emit('select', data)
  } catch (failure) {
    if (details.current(ticket)) error.value = failure.message || '读取成品版本失败'
  } finally {
    if (details.current(ticket)) reading.value = ''
  }
}

onMounted(load)
onBeforeUnmount(() => {
  requests.invalidate()
  details.invalidate()
})
</script>
