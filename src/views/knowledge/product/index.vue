<template>
  <div class="app-container knowledge-page">
    <el-radio-group v-model="browseMode" class="mb8" aria-label="成品范围">
      <el-radio-button value="work">主成品</el-radio-button>
      <el-radio-button value="archive">试迁与历史文件</el-radio-button>
    </el-radio-group>
    <legacy-product-files v-if="browseMode === 'archive'" :initial-action="archiveLink" browse-only @deleted="deletedFromArchive" />
    <template v-else>
      <el-form v-show="showSearch" inline :model="query" @submit.prevent="search">
        <el-form-item label="成品名称"><el-input v-model="query.title" clearable placeholder="请输入资料名称" @keyup.enter="search" /></el-form-item>
        <library-catalog-filters :query="query" @change="setFilter" />
        <el-form-item label="包含内容"><el-select v-model="query.containsRole" clearable style="width:160px"><el-option v-for="role in fileRoles" :key="role.value" :label="role.label" :value="role.value" /></el-select></el-form-item>
        <el-form-item><el-button type="primary" icon="Search" @click="search">搜索</el-button><el-button icon="Refresh" @click="reset">重置</el-button></el-form-item>
      </el-form>
      <el-row class="toolbar" :gutter="10">
        <el-col :span="1.5"><el-button v-hasPermi="['knowledge:product:add']" type="primary" plain icon="Plus" @click="openLegacy({ mode: 'create' })">归档主成品</el-button></el-col>
        <el-col :span="1.5"><el-button v-hasPermi="['knowledge:product:query']" plain @click="openLegacy({ mode: 'list' })">文件整理</el-button></el-col>
        <el-col :span="20" class="toolbar-note">每条记录是一份完整资料，默认展示当前有效版本。</el-col>
        <right-toolbar v-model:show-search="showSearch" @query-table="load" />
      </el-row>
      <el-alert v-if="error" :title="error" type="error" :closable="false" class="mb8"><el-button link type="primary" @click="load">重试</el-button></el-alert>
      <el-table v-loading="loading" :data="rows" row-key="id" empty-text="没有匹配的已完成主成品，请调整筛选条件">
        <el-table-column label="主成品" prop="title" min-width="250"><template #default="{ row }"><el-button link type="primary" class="work-title" @click="detailRef.show(row.id)">{{ row.title }}</el-button></template></el-table-column>
        <el-table-column label="学科" width="100"><template #default="{ row }">{{ label('subject', row.subject) }}</template></el-table-column>
        <el-table-column label="成品分类" min-width="140"><template #default="{ row }">{{ resourceTypeLabel(row.resourceType) }}</template></el-table-column>
        <el-table-column label="当前版本" width="110"><template #default="{ row }">第 {{ row.currentVersionNo }} 版</template></el-table-column>
        <el-table-column label="包含内容" min-width="260"><template #default="{ row }"><el-tag v-for="role in row.contentTypes || []" :key="role" class="content-tag">{{ roleLabel(role) }}</el-tag></template></el-table-column>
        <el-table-column label="关联成品" width="100"><template #default="{ row }">{{ row.relatedCount || 0 }} 份</template></el-table-column>
        <el-table-column label="更新时间" width="170"><template #default="{ row }">{{ row.updatedAt ? parseTime(row.updatedAt) : '—' }}</template></el-table-column>
        <el-table-column label="操作" width="115" fixed="right"><template #default="{ row }"><el-button v-hasPermi="['knowledge:product:query']" link type="primary" @click="detailRef.show(row.id)">查看成品</el-button></template></el-table-column>
      </el-table>
      <pagination v-show="total > 0" v-model:page="query.pageNum" v-model:limit="query.pageSize" :total="total" @pagination="load" />
    </template>
    <product-library-detail ref="detailRef" @changed="load" @metadata="showMetadata" @upload-answer="uploadAnswer" />
    <el-dialog v-if="legacyOpen" v-model="legacyOpen" title="文件归档与整理" width="96%" append-to-body destroy-on-close>
      <el-alert title="这里维护原始文件及待归属内容；成品库按主成品展示，配套答案归属后在对应题目下查看。" type="info" :closable="false" class="mb8" />
      <legacy-product-files :initial-action="legacyAction" @saved="saved" @deleted="deletedFromFiles" />
    </el-dialog>
  </div>
</template>
<script setup>
import { useProductResourceTypes } from './productResourceTypes'
const { resourceTypeLabel } = useProductResourceTypes()
import { listProductWorks } from '@/api/knowledge/product-library'
import { createRequestGeneration } from '@/utils/request-generation'
import useUserStore from '@/store/modules/user'
import LibraryCatalogFilters from './LibraryCatalogFilters.vue'
import { label } from '../components/labels'
import ProductLibraryDetail from './ProductLibraryDetail.vue'
import LegacyProductFiles from './LegacyProductFiles.vue'
import { fileRoles, roleLabel, libraryQuery, newLibraryQuery } from './libraryState'
const query = reactive(newLibraryQuery()), rows = ref([]), total = ref(0), loading = ref(false), error = ref(''), showSearch = ref(true), detailRef = ref()
const route = useRoute(), router = useRouter(), browseMode = ref('work'), archiveLink = ref(null)
const legacyOpen = ref(false), legacyAction = ref(null), generation = createRequestGeneration(), user = useUserStore()
defineOptions({ name: 'KnowledgeProduct' })
async function load() {
  const ticket = generation.start()
  loading.value = true
  error.value = ''
  try {
    await nextTick()
    if (!generation.current(ticket)) return
    const { data } = await listProductWorks(libraryQuery(query))
    if (!generation.current(ticket)) return
    rows.value = data.rows || []
    total.value = Number(data.total || 0)
  } catch (failure) { if (generation.current(ticket)) { rows.value = []; total.value = 0; error.value = failure.message || '成品库读取失败，请重试' } }
  finally { if (generation.current(ticket)) loading.value = false }
}
function search() { query.pageNum = 1; load() }
function setFilter(field, value) { query[field] = value }
function reset() { Object.keys(query).forEach(key => delete query[key]); Object.assign(query, newLibraryQuery()); load() }
function openLegacy(action) { legacyAction.value = action; legacyOpen.value = true }
function showMetadata(file) { openLegacy({ mode: 'detail', row: { id: file.productId } }) }
function uploadAnswer(work) { openLegacy({ mode: 'answer', work }) }
function saved() { load(); detailRef.value?.reload() }
function deletedFromArchive(id) {
  if (route.query.productId !== id) return
  const query = { ...route.query }
  delete query.productId
  router.replace({ path: route.path, query, hash: route.hash })
}
function deletedFromFiles() {
  if (legacyAction.value?.mode === 'detail') {
    legacyOpen.value = false
    detailRef.value?.close()
  }
  load()
}
let activated = false
function openRouteProduct() {
  if (route.path !== '/knowledge/product') return
  const productId = route.query.productId
  if (typeof productId === 'string' && /^[1-9]\d*$/.test(productId)) {
    browseMode.value = 'archive'
    archiveLink.value = { mode: 'detail', row: { id: productId } }
  } else {
    archiveLink.value = null
  }
}
watch(() => [route.path, route.query.productId], openRouteProduct)
onMounted(() => {
  openRouteProduct()
  if (browseMode.value === 'work') load()
})
watch(browseMode, mode => {
  if (mode === 'work') load()
})
onActivated(() => { if (activated && browseMode.value === 'work') load(); activated = true })
watch(() => [user.id, user.token], () => {
  generation.invalidate()
  rows.value = []
  total.value = 0
  archiveLink.value = null
  legacyOpen.value = false
  if (user.token && browseMode.value === 'work') search()
})
onBeforeUnmount(generation.invalidate)
</script>
<style scoped>.toolbar{align-items:center;row-gap:8px;margin-bottom:14px}.toolbar-note{color:#909399;font-size:13px;flex:1}.content-tag{margin:3px 5px 3px 0}.work-title{white-space:normal;text-align:left;line-height:1.5}</style>
