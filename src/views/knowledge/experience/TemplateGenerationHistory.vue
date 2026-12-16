<template>
  <el-drawer v-model="open" :title="experience.name + ' · 生成记录'" size="min(980px, 100vw)"
    append-to-body destroy-on-close>
    <el-form inline @submit.prevent="search">
      <el-form-item label="模板版本">
        <template-product-version-select :experience-id="String(experience.id)" :model-value="query.templateVersionId"
          placeholder="全部版本" style="width:195px" @update:model-value="selectVersion" />
      </el-form-item>
      <el-form-item label="任务状态">
        <enum-select v-model="query.status" field="renderStatus" clearable style="width:180px" />
      </el-form-item>
      <el-form-item>
        <el-button native-type="submit" type="primary" icon="Search">搜索</el-button>
        <el-button icon="Refresh" @click="load">刷新</el-button>
      </el-form-item>
    </el-form>
    <el-alert v-if="error" :title="error" type="error" :closable="false" class="mb8">
      <el-button link type="primary" @click="load">重新读取</el-button>
    </el-alert>
    <el-table v-loading="loading" :data="rows" row-key="id"
      :empty-text="error ? '生成记录读取失败' : '没有符合条件的生成记录'">
      <el-table-column label="任务编号" prop="id" width="100" />
      <el-table-column label="模板版本编号" prop="templateVersionId" width="132" />
      <el-table-column label="状态" width="105">
        <template #default="{ row }">{{ label('renderStatus', row.status) }}</template>
      </el-table-column>
      <el-table-column label="创建时间" prop="createTime" width="158" />
      <el-table-column label="失败原因" prop="errorMessage" min-width="180" show-overflow-tooltip />
      <el-table-column label="操作" width="142">
        <template #default="{ row }">
          <el-button link type="primary" @click="$emit('select-job', row.id, { templateVersionId: row.templateVersionId })">查看任务与成品</el-button>
        </template>
      </el-table-column>
    </el-table>
    <pagination v-show="total > 0" :total="total" v-model:page="query.pageNum" v-model:limit="query.pageSize"
      :auto-scroll="false" @pagination="load" />
  </el-drawer>
</template>

<script setup>
import { listRenderJobs } from '@/api/knowledge/experience'
import { createRequestGeneration } from '@/utils/request-generation'
import EnumSelect from '../components/EnumSelect.vue'
import { label } from '../components/labels'
import TemplateProductVersionSelect from './TemplateProductVersionSelect.vue'

defineEmits(['select-job'])

const open = ref(false)
const experience = shallowRef({})
const rows = shallowRef([]), total = ref(0), loading = ref(false), error = ref('')
const query = reactive({ status: undefined, templateVersionId: '', pageNum: 1, pageSize: 10 })
const requests = createRequestGeneration()
let pending

function show(row, templateVersionId) {
  experience.value = row
  Object.assign(query, { status: undefined, templateVersionId: String(templateVersionId || ''), pageNum: 1, pageSize: 10 })
  rows.value = []
  total.value = 0
  open.value = true
  load()
}

function search() {
  query.pageNum = 1
  load()
}

function selectVersion(id) {
  query.templateVersionId = id
  search()
}

async function load() {
  if (!open.value || experience.value.experienceType !== 'LAYOUT') return
  const params = { ...query, experienceId: String(experience.value.id), templateVersionId: query.templateVersionId || undefined }
  const key = JSON.stringify(params)
  if (pending === key) return
  pending = key
  const ticket = requests.start()
  loading.value = true
  error.value = ''
  try {
    const response = await listRenderJobs(params)
    if (!requests.current(ticket)) return
    if (!Array.isArray(response.rows) || response.rows.some(row => String(row.experienceId) !== params.experienceId
        || (params.templateVersionId && String(row.templateVersionId) !== params.templateVersionId))) {
      throw new Error('服务返回的记录与所选模板不一致，请刷新重试')
    }
    total.value = Number(response.total || 0)
    rows.value = response.rows
    if (!rows.value.length && total.value && query.pageNum > Math.ceil(total.value / query.pageSize)) {
      query.pageNum = Math.ceil(total.value / query.pageSize)
      await load()
    }
  } catch (failure) {
    if (!requests.current(ticket)) return
    rows.value = []
    total.value = 0
    error.value = failure.message || '生成记录读取失败，请重试'
  } finally {
    if (requests.current(ticket)) {
      pending = undefined
      loading.value = false
    }
  }
}

function close() {
  requests.invalidate()
  pending = undefined
  loading.value = false
  open.value = false
}

watch(open, value => { if (!value) close() })
onBeforeUnmount(close)
defineExpose({ show, close, load })
</script>
