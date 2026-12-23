<template>
  <el-dialog v-model="open" :title="work?.title || '主成品详情'" width="min(1100px, calc(100vw - 24px))" append-to-body destroy-on-close>
    <div v-loading="loading" class="detail-body">
      <el-alert v-if="error" :title="error" type="error" :closable="false" class="mb8" />
      <template v-if="open && work">
        <div class="version-toolbar">
          <span>{{ selectedVersion ? `历史版本 · 第 ${selectedVersion.versionNo} 版` : version ? `当前版 · 第 ${version.versionNo} 版` : '暂无可用版本' }}</span>
          <div class="version-actions">
            <el-button size="small" plain :aria-expanded="historyOpen" @click="historyOpen = !historyOpen">历史版本</el-button>
            <el-button v-if="selectedVersion" size="small" link type="primary" @click="selectedVersion = null">返回当前版</el-button>
          </div>
        </div>
        <product-version-history v-if="historyOpen" :key="work.id" :work-id="work.id" @select="viewVersion" />
        <product-content-files
          :version-id="version?.id"
          :key="version?.id"
          :work-id="work.id"
          :files="version?.files || []"
          @download="download"
          @metadata="$emit('metadata', $event)"
        />
        <dl class="work-summary">
          <div><dt>学科</dt><dd>{{ label('subject', work.subject) }}</dd></div>
          <div><dt>成品分类</dt><dd>{{ resourceTypeLabel(work.resourceType) }}</dd></div>
        </dl>
        <div v-if="!selectedVersion" class="content-actions">
          <el-button v-hasPermi="['knowledge:product:edit']" plain @click="bundleRef.show(work)">配套内容归属</el-button>
          <el-button v-hasPermi="['knowledge:product:add']" plain @click="$emit('upload-answer', work)">上传配套答案</el-button>
        </div>
        <el-divider content-position="left">关联成品</el-divider>
        <el-table :data="work.related || []" empty-text="尚未建立关联成品">
          <el-table-column label="成品名称" prop="title" min-width="240" />
          <el-table-column label="关系" width="140"><template #default="{ row }">{{ relationLabel(row) }}</template></el-table-column>
          <el-table-column label="当前版本" width="100"><template #default="{ row }">第 {{ row.currentVersionNo }} 版</template></el-table-column>
          <el-table-column label="操作" width="100"><template #default="{ row }"><el-button link type="primary" @click="show(row.workId)">查看成品</el-button></template></el-table-column>
        </el-table>
        <el-button v-hasPermi="['knowledge:product:edit']" class="mt12" plain type="primary" @click="relationRef.show(work)">挂接关联成品</el-button>
      </template>
    </div>
    <template #footer><el-button :disabled="loading" @click="load">刷新当前成品</el-button><el-button @click="open = false">关闭</el-button></template>
    <product-relation-editor ref="relationRef" @saved="changed" />
    <product-bundle-editor ref="bundleRef" @saved="changed" />
  </el-dialog>
</template>
<script setup>
import { ElMessage } from 'element-plus'
import { getProductWork, downloadProductWorkFile } from '@/api/knowledge/product-library'
import { createRequestGeneration } from '@/utils/request-generation'
import useUserStore from '@/store/modules/user'
import { label } from '../components/labels'
import ProductContentFiles from './ProductContentFiles.vue'
import ProductVersionHistory from './ProductVersionHistory.vue'
import ProductRelationEditor from './ProductRelationEditor.vue'
import ProductBundleEditor from './ProductBundleEditor.vue'
import { useProductResourceTypes } from './productResourceTypes'

const { resourceTypeLabel } = useProductResourceTypes()
const emit = defineEmits(['changed', 'metadata', 'upload-answer'])
const open = ref(false), loading = ref(false), error = ref(''), id = ref(''), work = ref(null), relationRef = ref(), bundleRef = ref()
const historyOpen = ref(false), selectedVersion = ref(null)
const version = computed(() => selectedVersion.value || work.value?.currentVersion)
const generation = createRequestGeneration(), user = useUserStore()
async function load() {
  if (!id.value) return
  const ticket = generation.start()
  loading.value = true
  error.value = ''
  try {
    const { data } = await getProductWork(id.value)
    if (generation.current(ticket)) work.value = data
  } catch (failure) { if (generation.current(ticket)) error.value = failure.message || '当前成品读取失败，请重试' }
  finally { if (generation.current(ticket)) loading.value = false }
}
function show(value) {
  id.value = String(value)
  work.value = null
  historyOpen.value = false
  selectedVersion.value = null
  open.value = true
  load()
}
function viewVersion(value) {
  selectedVersion.value = value
  historyOpen.value = false
}
async function download(file) {
  try { await downloadProductWorkFile(id.value, file) } catch (failure) { ElMessage.error(failure.message || '下载失败') }
}
function relationLabel(row) {
  return { SOURCE: '基于它改编', DERIVED: '由本成品派生', RELATED: '相关资料' }[row.direction] || '关联资料'
}
async function changed() { await load(); emit('changed') }
watch(open, value => { if (!value) generation.invalidate() })
watch(() => [user.id, user.token], () => { generation.invalidate(); work.value = null; open.value = false })
onBeforeUnmount(generation.invalidate)
defineExpose({ show, reload: load, close: () => { open.value = false } })
</script>
<style scoped>
.detail-body { min-height: 200px; }
.version-toolbar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px 16px; margin-bottom: 12px; }
.version-actions, .content-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.content-actions { margin-top: 12px; }
.work-summary { display: flex; flex-wrap: wrap; gap: 8px 24px; margin: 20px 0 0; }
.work-summary div { display: flex; gap: 8px; }
.work-summary dt { color: var(--el-text-color-secondary); }
.work-summary dd { margin: 0; }
.mt12 { margin-top: 12px; }
</style>
