<template>
  <div class="app-container">
    <el-form inline @submit.prevent="search">
      <el-form-item label="资料名称"><el-input v-model="query.keyword" clearable placeholder="搜索发布资料" @keyup.enter="search" /></el-form-item>
      <el-form-item label="状态"><el-select v-model="query.status" clearable placeholder="全部状态" style="width:140px"><el-option v-for="(label, value) in publicationStates" :key="value" :label="label" :value="value" /></el-select></el-form-item>
      <el-form-item><el-button type="primary" icon="Search" @click="search">查询</el-button><el-button @click="reset">重置</el-button></el-form-item>
    </el-form>
    <el-row class="mb8"><el-button v-hasPermi="['knowledge:publication:add']" type="primary" plain icon="Plus" @click="router.push('/knowledge/publication/create')">新增发布资料</el-button></el-row>
    <el-alert v-if="error" :title="error" type="error" :closable="false" class="mb8"><el-button link @click="load">重新加载</el-button></el-alert>
    <el-table v-loading="loading" :data="rows" row-key="id" empty-text="暂无发布资料，制作完成后可在这里登记">
      <el-table-column label="资料名称" min-width="240"><template #default="{ row }"><el-button v-if="canQuery" link type="primary" @click="open(row)">{{ row.title }}</el-button><span v-else>{{ row.title }}</span></template></el-table-column>
      <el-table-column label="状态" width="100"><template #default="{ row }"><el-tag :type="row.status === 'ON_SALE' ? 'success' : row.status === 'DELETED' ? 'info' : 'warning'">{{ publicationStates[row.status] || row.status }}</el-tag></template></el-table-column>
      <el-table-column label="成品 / 图片 / 关联题库题目" width="210"><template #default="{ row }">{{ row.productCount || 0 }} / {{ row.imageCount || 0 }} / {{ row.questionCount || 0 }}</template></el-table-column>
      <el-table-column label="取用状态" width="120"><template #default="{ row }">{{ shareStates[row.shareState] || '未生成' }}</template></el-table-column>
      <el-table-column label="更新时间" prop="updateTime" width="190" />
      <el-table-column label="操作" min-width="330"><template #default="{ row }"><el-button v-hasPermi="['knowledge:publication:query']" link type="primary" @click="open(row)">管理</el-button><publication-download-actions v-if="row.deliveryMode === 'OSS_DOWNLOAD'" :publication="row" /><el-button v-else-if="row.shareUrl" link type="success" @click="copyLink(row.shareUrl)">复制分享链接</el-button></template></el-table-column>
    </el-table>
    <pagination v-show="total > 0" :total="total" v-model:page="query.pageNum" v-model:limit="query.pageSize" @pagination="load" />
  </div>
</template>
<script setup>
defineOptions({ name: 'PublicationList' })
import { ref, reactive, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { checkPermi } from '@/utils/permission'
import { listPublications } from '@/api/knowledge/publication'
import { publicationStates, shareStates } from './publicationState'
import { createRequestGeneration } from '@/utils/request-generation'
import PublicationDownloadActions from './components/PublicationDownloadActions.vue'
const canQuery = computed(() => checkPermi(['knowledge:publication:query']))
const router = useRouter(), query = reactive({ keyword: '', status: '', pageNum: 1, pageSize: 20 })
const rows = ref([]), total = ref(0), loading = ref(false), error = ref(''), requests = createRequestGeneration()
onMounted(load); onBeforeUnmount(requests.invalidate)
async function load() {
  const ticket = requests.start(); loading.value = true; error.value = ''
  try { const result = await listPublications({ ...query, keyword: query.keyword || undefined, status: query.status || undefined }); if (requests.current(ticket)) { rows.value = result.rows || []; total.value = Number(result.total || 0) } }
  catch (failure) { if (requests.current(ticket)) { error.value = failure.message; rows.value = [] } }
  finally { if (requests.current(ticket)) loading.value = false }
}
function search() { query.pageNum = 1; load() }
function reset() { Object.assign(query, { keyword: '', status: '', pageNum: 1 }); load() }
function open(row) { router.push(`/knowledge/publication/detail/${encodeURIComponent(row.id)}`) }
async function copyLink(url) {
  try { await navigator.clipboard.writeText(url); ElMessage.success('分享链接已复制') }
  catch { await ElMessageBox.prompt('请复制分享链接', '分享链接', { inputValue: url, inputType: 'textarea', showCancelButton: false }).catch(() => {}) }
}
</script>
