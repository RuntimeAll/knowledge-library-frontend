<template>
  <div class="app-container">
    <h1 class="page-title">卷库</h1>
    <el-form inline @submit.prevent="search">
      <el-form-item label="名称" for="composition-title">
        <el-input id="composition-title" v-model="filters.title" clearable placeholder="输入卷名或组合名" />
      </el-form-item>
      <el-form-item label="类型">
        <el-select v-model="filters.type" clearable placeholder="全部类型" aria-label="类型" class="filter-select">
          <el-option v-for="(name, code) in compositionTypes" :key="code" :label="name" :value="code" />
        </el-select>
      </el-form-item>
      <el-form-item label="状态">
        <el-select v-model="filters.status" clearable placeholder="全部状态" aria-label="状态" class="filter-select">
          <el-option v-for="(name, code) in compositionStatuses" :key="code" :label="name" :value="code" />
        </el-select>
      </el-form-item>
      <el-form-item>
        <el-button native-type="submit" type="primary" icon="Search">搜索</el-button>
        <el-button @click="reset">重置</el-button>
      </el-form-item>
    </el-form>
    <div class="mb8">
      <el-button v-hasPermi="['knowledge:material:add']" type="primary" icon="Plus" @click="editor?.show()">新增卷</el-button>
    </div>
    <el-alert v-if="error" :title="error" :closable="false" type="error" class="mb8">
      <el-button link type="primary" @click="load">重试</el-button>
    </el-alert>
    <el-table v-loading="loading" :data="rows" row-key="id" empty-text="没有符合条件的卷或组合">
      <el-table-column label="编号" prop="id" width="90" />
      <el-table-column label="名称" min-width="270">
        <template #default="{ row }">
          <el-button v-if="canQuery" class="record-title" link type="primary" @click="openDetail(row)">
            {{ row.title }}
          </el-button>
          <span v-else>{{ row.title }}</span>
        </template>
      </el-table-column>
      <el-table-column label="类型" width="120">
        <template #default="{ row }">{{ compositionTypes[row.type] || row.type || '—' }}</template>
      </el-table-column>
      <el-table-column label="状态" width="110">
        <template #default="{ row }">
          <el-tag :type="row.status === 'FINALIZED' ? 'success' : 'info'">{{ compositionStatuses[row.status] || row.status || '—' }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="结构版本" width="115">
        <template #default="{ row }">第 {{ row.structureVersion }} 版</template>
      </el-table-column>
      <el-table-column label="题位数" prop="positionCount" width="95" />
      <el-table-column label="计分方式" width="125">
        <template #default="{ row }">{{ scoringModes[row.scoringMode] || '—' }}</template>
      </el-table-column>
      <el-table-column label="操作" width="286" fixed="right">
        <template #default="{ row }">
          <div class="row-actions">
            <el-button v-if="canQuery" link type="primary" @click="openDetail(row)">详情与版本</el-button>
            <el-button v-if="canQuery" v-hasPermi="['knowledge:material:edit']"
              link type="primary" :disabled="!!inFlight" @click="editor?.show(row)">
              {{ row.status === 'FINALIZED' ? '新建修订' : '编辑草稿' }}
            </el-button>
            <template v-if="row.status === 'DRAFT'">
              <el-button v-hasPermi="['knowledge:material:edit']" link type="success"
                :disabled="!!inFlight" @click="finalizeDraft(row)">定稿</el-button>
              <el-button v-hasPermi="['knowledge:material:remove']" link type="danger"
                :disabled="!!inFlight" @click="removeDraft(row)">删除草稿</el-button>
            </template>
          </div>
        </template>
      </el-table-column>
    </el-table>
    <pagination v-show="total > 0" v-model:page="filters.pageNum" v-model:limit="filters.pageSize" :total="total" @pagination="load" />
    <composition-editor ref="editor" @saved="onSaved" @stale="reloadCurrent" />
    <composition-detail ref="detail" enable-version-list show-file-preview :can-read-question="canReadQuestion" />
  </div>
</template>

<script setup name="KnowledgeCompositions">
import { deleteCompositionDraft, listCompositions, submitComposition } from '@/api/knowledge/material'
import useUserStore from '@/store/modules/user'
import { checkPermi } from '@/utils/permission'
import { createRequestGeneration } from '@/utils/request-generation'
import { ElMessage, ElMessageBox } from 'element-plus'
import CompositionDetail from '../material/CompositionDetail.vue'
import CompositionEditor from './CompositionEditor.vue'
import { compositionSchema } from './editing'
import { compositionStatuses, compositionTypes, scoringModes } from './labels.js'

const route = useRoute()
const user = useUserStore()
const detail = ref()
const editor = ref()
const inFlight = ref('')
const canQuery = computed(() => checkPermi(['knowledge:material:query']))
const canReadQuestion = computed(() => checkPermi(['knowledge:question:query']))
const filters = reactive({ pageNum: 1, pageSize: 10, title: '', type: '', status: '' })
const rows = ref([])
const total = ref(0)
const loading = ref(false)
const error = ref('')
const requests = createRequestGeneration()

async function load() {
  const request = requests.start()
  loading.value = true
  error.value = ''
  try {
    const result = await listCompositions({
      pageNum: filters.pageNum,
      pageSize: filters.pageSize,
      title: filters.title.trim() || undefined,
      type: filters.type || undefined,
      status: filters.status || undefined
    })
    if (!requests.current(request)) return
    rows.value = result.rows
    total.value = result.total
  } catch (failure) {
    if (!requests.current(request)) return
    rows.value = []
    total.value = 0
    error.value = failure.message || '卷库查询失败'
  } finally {
    if (requests.current(request)) loading.value = false
  }
}

function search() {
  filters.pageNum = 1
  return load()
}

function reset() {
  Object.assign(filters, { title: '', type: '', status: '' })
  return search()
}

function openDetail(row) {
  if (canQuery.value) detail.value?.showById(row.id, row.structureVersion)
}

function onSaved() {
  ElMessage.success('已保存为新的草稿版本')
  reloadCurrent()
}

async function reloadCurrent() {
  await load()
  if (!rows.value.length && !error.value && filters.pageNum > 1) search()
}

function finalizeDraft(row) {
  return actOnDraft(row, '确认定稿', '定稿后可在新版本继续修订。', () => submitComposition({
    schemaVersion: compositionSchema,
    operation: 'FINALIZE',
    idempotencyKey: `composition-admin-finalize-${row.id}-${row.structureVersion}`,
    compositionId: String(row.id),
    expectedStructureVersion: row.structureVersion
  }), '已定稿')
}

function removeDraft(row) {
  return actOnDraft(row, '确认删除草稿', '将删除这份卷及未定稿的结构版本。', () => deleteCompositionDraft(
    row.id, row.structureVersion
  ), '已删除草稿')
}

async function actOnDraft(row, title, note, submit, success) {
  if (inFlight.value) return
  inFlight.value = row.id
  const token = user.token
  try {
    try {
      await ElMessageBox.confirm(note, title, { type: 'warning', confirmButtonText: '确认', cancelButtonText: '取消' })
    } catch {
      return
    }
    if (token !== user.token) return
    await submit()
    if (token !== user.token) return
    ElMessage.success(success)
    await reloadCurrent()
  } catch (failure) {
    if (failure.businessCode === 409) await reloadCurrent()
  } finally {
    inFlight.value = ''
  }
}

function openLinkedComposition() {
  if (route.path !== '/knowledge/compositions' || !/^[1-9]\d*$/.test(String(route.query.compositionId ?? ''))) return
  const version = /^\d{1,10}$/.test(String(route.query.structureVersion ?? '')) ? Number(route.query.structureVersion) : undefined
  openDetail({ id: route.query.compositionId, structureVersion: version })
}

watch(() => [route.query.compositionId, route.query.structureVersion], openLinkedComposition)
watch(() => [user.id, user.token], () => {
  requests.invalidate()
  detail.value?.close()
  editor.value?.close()
  rows.value = []
  total.value = 0
  if (user.token) search()
})
onMounted(() => {
  load()
  openLinkedComposition()
})
onBeforeUnmount(requests.invalidate)
</script>

<style scoped>
.page-title { margin: 0 0 14px; color: var(--el-text-color-primary); font-size: 21px; }
.filter-select { width: 138px; }
.row-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.row-actions :deep(.el-button + .el-button) { margin-left: 0; }
.record-title { height: auto; min-height: 30px; line-height: 1.5; white-space: normal; text-align: left; }
</style>
