<template>
  <el-drawer v-model="open" :title="experience.name + ' · 关联成品'" size="min(1080px, 100vw)"
    append-to-body destroy-on-close :show-close="!saving" :close-on-press-escape="!saving" :close-on-click-modal="!saving">
    <div class="binding-toolbar">
      <el-form inline @submit.prevent="search">
        <el-form-item label="成品">
          <el-input v-model="query.keyword" clearable maxlength="100" placeholder="名称或成品编号" @clear="search" />
        </el-form-item>
        <el-form-item label="模板版本" class="binding-version">
          <template-product-version-select :experience-id="experienceId" :model-value="query.templateVersionId"
            placeholder="全部版本" @update:model-value="selectVersion" />
        </el-form-item>
        <el-form-item>
          <el-button native-type="submit" type="primary" icon="Search">搜索</el-button>
          <el-button :disabled="loading" icon="Refresh" @click="load">刷新</el-button>
        </el-form-item>
      </el-form>
      <el-button v-if="canManage" type="primary" plain icon="Plus" :disabled="saving" @click="editBinding()">绑定成品</el-button>
    </div>
    <el-alert v-if="error" :title="error" type="error" :closable="false" class="mb8">
      <el-button link type="primary" @click="load">重新读取</el-button>
    </el-alert>
    <el-table v-loading="loading" :data="rows" :row-key="row => String(row.productId)" :empty-text="emptyText">
      <el-table-column label="成品" min-width="240">
        <template #default="{ row }">
          <el-link :href="productHref(row.productId)" type="primary" target="_blank" rel="noopener noreferrer">{{ row.title }}</el-link>
          <div class="product-meta">#{{ row.productId }}<span v-if="row.productVersionNo"> · 成品第 {{ row.productVersionNo }} 版</span><span v-if="row.audienceRole"> · {{ audienceLabel(row.audienceRole) }}</span></div>
        </template>
      </el-table-column>
      <el-table-column label="模板版本" min-width="120">
        <template #default="{ row }">{{ row.templateVersionId ? (row.versionNo == null ? '#' + row.templateVersionId : '第 ' + row.versionNo + ' 版') : '仅关联目录' }}</template>
      </el-table-column>
      <el-table-column label="关联依据" min-width="150">
        <template #default="{ row }">
          <el-tag v-for="source in templateProductSourceLabels(row.source)" :key="source" class="relation-tag" size="small" type="info">{{ source }}</el-tag>
          <span v-if="!row.source">—</span>
        </template>
      </el-table-column>
      <el-table-column label="发布状态" width="100">
        <template #default="{ row }">
          <el-tag v-if="row.publishedInSale" size="small" type="success">在售</el-tag>
          <span v-else>{{ publicationLabel(row.publicationStatus) }}</span>
        </template>
      </el-table-column>
      <el-table-column label="操作" :width="canManage ? 188 : 86">
        <template #default="{ row }">
          <el-button v-if="row.assetId && canPreview" link type="primary" :disabled="saving" @click="showPreview(row)">预览</el-button>
          <el-button v-if="canManage && row.manageable !== false" link type="primary" :disabled="saving" @click="editBinding(row)">修改绑定</el-button>
          <el-button v-if="canManage && row.manageable !== false" link type="danger" :disabled="saving" @click="removeBinding(row)">解绑</el-button>
        </template>
      </el-table-column>
    </el-table>
    <pagination v-show="total > 0" v-model:page="query.pageNum" v-model:limit="query.pageSize" :total="total" :page-sizes="[10, 20, 50, 100]" @pagination="load" />

    <el-dialog :key="editor.edit ? 'edit-binding' : 'add-binding'" v-model="editorOpen" :title="editor.edit ? '修改成品绑定' : '绑定成品'"
      width="min(575px, calc(100vw - 20px))" append-to-body destroy-on-close
      :show-close="!saving" :close-on-click-modal="!saving" :close-on-press-escape="!saving">
      <el-form label-position="top" :disabled="saving">
        <el-form-item label="成品编号">
          <el-input v-model="editor.productId" :disabled="editor.edit" placeholder="输入正式成品编号，或在下方选择"
            inputmode="numeric" maxlength="19" @input="typeProductId" @keydown.enter.prevent="lookup">
            <template #append><el-button :loading="lookingUp" @click="lookup">{{ candidate ? '重新核对' : '核对成品' }}</el-button></template>
          </el-input>
        </el-form-item>
        <record-picker v-if="!editor.edit" type="product" :model-value="pickedIds" :multiple="false" :disabled="saving" @update:model-value="pickProduct" />
        <p v-if="candidate" class="candidate-title">
          已核对 {{ candidate.title }}（#{{ candidate.id }}）
          <span v-if="binding?.state === 'EXCLUDED'" class="product-meta">此前已解绑</span>
        </p>
        <el-form-item label="绑定到模板版本">
          <template-product-version-select :key="lookupCounter" v-model="editor.templateVersionId" :experience-id="experienceId"
            :disabled="!candidate || saving" :selected-label="editor.versionLabel" placeholder="仅关联模板目录" />
        </el-form-item>
      </el-form>
      <el-alert v-if="mutationError" :title="mutationError" type="error" :closable="false" />
      <template #footer>
        <el-button :disabled="saving" @click="editorOpen = false">取消</el-button>
        <el-button type="primary" :loading="saving" :disabled="!candidate || !binding || lookingUp || needsLookup" @click="saveBinding">保存绑定</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="previewOpen" :title="preview ? preview.title + ' · 成品预览' : '成品预览'"
      width="min(900px, calc(100vw - 20px))" append-to-body destroy-on-close>
      <div v-loading="previewLoading">
        <el-alert v-if="previewError" :title="previewError" type="warning" :closable="false">
          <el-link v-if="preview" :href="productHref(preview.productId)" type="primary" target="_blank" rel="noopener noreferrer">打开成品详情</el-link>
        </el-alert>
        <file-inline-preview v-else-if="preview && asset" :file-key="String(preview.assetId)"
          :file-name="asset.originalName || preview.title" :content-type="asset.contentType || ''" :load-blob="previewBlob" />
      </div>
    </el-dialog>
  </el-drawer>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { getAssetBlob, getRecord } from '@/api/knowledge'
import { getExperienceProductBinding, listExperienceProducts, saveExperienceProductBinding } from '@/api/knowledge/experience-products'
import { createRequestGeneration } from '@/utils/request-generation'
import { checkPermi } from '@/utils/permission'
import useUserStore from '@/store/modules/user'
import { label } from '../components/labels'
import FileInlinePreview from '../components/FileInlinePreview.vue'
import RecordPicker from '../components/RecordPicker.vue'
import TemplateProductVersionSelect from './TemplateProductVersionSelect.vue'
import { templateProductBindingPayload, templateProductId, templateProductRelationError, templateProductSourceLabels } from './template-products-state'

const router = useRouter()
const user = useUserStore()
const open = ref(false), experience = shallowRef({})
const experienceId = computed(() => String(experience.value.id || ''))
const canManage = computed(() => experience.value.status !== 'ARCHIVED'
  && checkPermi(['knowledge:experience:edit']) && checkPermi(['knowledge:product:query']))
const canPreview = computed(() => checkPermi(['knowledge:asset:query']) && checkPermi(['knowledge:asset:download']))
const query = reactive({ keyword: '', templateVersionId: '', pageNum: 1, pageSize: 10 })
const rows = shallowRef([]), total = ref(0), loading = ref(false), error = ref('')
const editorOpen = ref(false), editor = ref({}), pickedIds = ref([])
const lookingUp = ref(false), candidate = shallowRef(null), binding = shallowRef(null), lookupCounter = ref(0)
const saving = ref(false), needsLookup = ref(false), mutationError = ref('')
const previewOpen = ref(false), preview = shallowRef(null), asset = shallowRef(null), previewError = ref(''), previewLoading = ref(false)
const lists = createRequestGeneration(), lookups = createRequestGeneration(), previews = createRequestGeneration()
const emptyText = computed(() => error.value ? '关联成品读取失败' : query.keyword || query.templateVersionId ? '未找到符合筛选条件的成品' : '还没有关联成品')

function audienceLabel(value) {
  return ({ MAIN: '主件', ANSWER_INLINE: '原位答案', COMBINED: '题目与解析', ANSWER_ONLY: '独立答案' })[value] || label('audienceRole', value)
}

function publicationLabel(value) {
  return ({ ON_SALE: '在售', PREPARING: '准备中', WITHDRAWN: '已撤回', DELETED: '已删除', NOT_ON_SALE: '未发售' })[value] || '—'
}

function productHref(productId) {
  return router.resolve({ path: '/knowledge/product', query: { productId: String(productId) } }).href
}

function show(row) {
  experience.value = row
  Object.assign(query, { keyword: '', templateVersionId: '', pageNum: 1, pageSize: 10 })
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
  if (!open.value || !experienceId.value) return
  const ticket = lists.start()
  const params = { pageNum: query.pageNum, pageSize: query.pageSize,
    keyword: query.keyword.trim() || undefined, templateVersionId: query.templateVersionId || undefined }
  loading.value = true
  error.value = ''
  try {
    const response = await listExperienceProducts(experienceId.value, params)
    if (!lists.current(ticket)) return
    const count = Number(response.total)
    if (!Array.isArray(response.rows) || !Number.isSafeInteger(count) || count < 0) throw new Error('分页结果不可读取')
    rows.value = response.rows
    total.value = count
    const lastPage = Math.max(1, Math.ceil(count / query.pageSize))
    if (!rows.value.length && query.pageNum > lastPage) {
      query.pageNum = lastPage
      return load()
    }
  } catch (err) {
    if (!lists.current(ticket)) return
    rows.value = []
    total.value = 0
    error.value = err.message || '读取关联成品失败'
  } finally {
    if (lists.current(ticket)) loading.value = false
  }
}

function clearLookup() {
  lookups.invalidate()
  lookingUp.value = false
  candidate.value = null
  binding.value = null
  mutationError.value = ''
  needsLookup.value = false
}

function editBinding(row) {
  clearLookup()
  editor.value = { edit: Boolean(row), productId: row ? String(row.productId) : '', templateVersionId: '',
    versionLabel: row?.versionNo != null ? '第 ' + row.versionNo + ' 版' : '' }
  pickedIds.value = []
  editorOpen.value = true
  if (row) lookup()
}

function typeProductId() {
  pickedIds.value = []
  clearLookup()
}

function pickProduct(ids) {
  pickedIds.value = ids
  editor.value.productId = String(ids[0] || '')
  clearLookup()
  if (editor.value.productId) lookup()
}

async function lookup() {
  clearLookup()
  const productId = templateProductId(editor.value.productId)
  if (!productId) {
    mutationError.value = '请输入或选择有效的成品编号'
    return
  }
  const ticket = lookups.start()
  lookingUp.value = true
  try {
    const [product, current] = await Promise.all([getRecord('product', productId), getExperienceProductBinding(experienceId.value, productId)])
    if (!lookups.current(ticket)) return
    if (String(product.data?.id) !== productId || !['UNLINKED', 'BOUND', 'EXCLUDED'].includes(current.data?.state)) {
      throw new Error('成品或绑定无法核对')
    }
    templateProductBindingPayload('EXCLUDED', current.data.rowVersion)
    editor.value.templateVersionId = current.data.templateVersionId ? String(current.data.templateVersionId) : ''
    lookupCounter.value++
    candidate.value = product.data
    binding.value = current.data
  } catch (err) {
    if (lookups.current(ticket)) mutationError.value = templateProductRelationError(err, '无法读取该成品')
  } finally {
    if (lookups.current(ticket)) lookingUp.value = false
  }
}

async function applyBinding(productId, state, rowVersion, templateVersionId) {
  if (saving.value || !productId || !canManage.value) return
  const owner = experienceId.value
  const payload = templateProductBindingPayload(state, rowVersion, templateVersionId)
  saving.value = true
  mutationError.value = ''
  try {
    await saveExperienceProductBinding(owner, productId, payload)
    if (experienceId.value !== owner || !open.value) return
    const { data: stored } = await getExperienceProductBinding(owner, productId)
    if (experienceId.value !== owner || !open.value) return
    if (stored?.state !== state || (state === 'BOUND' && String(stored?.templateVersionId || '') !== String(templateVersionId || ''))) {
      throw new Error('关联保存结果暂未确认，请刷新后核对')
    }
    editorOpen.value = false
    ElMessage.success(state === 'EXCLUDED' ? '已解绑成品' : '成品绑定已保存')
    await load()
  } catch (err) {
    if (experienceId.value !== owner || !open.value) return
    const message = templateProductRelationError(err, '操作未确认，请重新读取关联')
    if (editorOpen.value) {
      mutationError.value = message
      needsLookup.value = true
      await load()
    } else {
      await load()
      error.value = message
    }
  } finally {
    if (experienceId.value === owner) saving.value = false
  }
}

function saveBinding() {
  if (!candidate.value || !binding.value || needsLookup.value) return
  return applyBinding(templateProductId(candidate.value.id), 'BOUND', binding.value.rowVersion, editor.value.templateVersionId)
}

async function removeBinding(row) {
  const owner = experienceId.value
  try {
    await ElMessageBox.confirm('解除与「' + row.title + '」的关联？本模板将不再列出该成品。', '解除绑定', { type: 'warning', confirmButtonText: '确认解绑' })
  } catch {
    return
  }
  if (!open.value || experienceId.value !== owner) return
  await applyBinding(templateProductId(row.productId), 'EXCLUDED', row.rowVersion)
}

async function showPreview(row) {
  const ticket = previews.start()
  preview.value = row
  previewOpen.value = true
  asset.value = null
  previewLoading.value = true
  previewError.value = ''
  try {
    const { data } = await getRecord('asset', row.assetId)
    if (!previews.current(ticket)) return
    if (!data || String(data.assetId ?? data.id) !== String(row.assetId)) throw new Error('文件编号无法核对')
    asset.value = data
  } catch (err) {
    if (previews.current(ticket)) previewError.value = err.message || '成品预览不可用'
  } finally {
    if (previews.current(ticket)) previewLoading.value = false
  }
}
function previewBlob() {
  return getAssetBlob(preview.value.assetId)
}

watch(editorOpen, value => { if (!value) clearLookup() })
watch(previewOpen, value => { if (!value) previews.invalidate() })
watch(open, value => {
  if (value) return
  lists.invalidate()
  editorOpen.value = false
  previewOpen.value = false
})
watch(() => [user.id, user.token], () => { open.value = false; saving.value = false })
function refreshOnReturn() {
  if (document.visibilityState === 'visible' && open.value && !editorOpen.value && !saving.value) load()
}
onMounted(() => document.addEventListener('visibilitychange', refreshOnReturn))
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', refreshOnReturn)
  open.value = false
  lists.invalidate()
  lookups.invalidate()
  previews.invalidate()
})
defineExpose({ show })
</script>

<style scoped>
.binding-toolbar { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px 12px; flex-wrap: wrap; }
.binding-toolbar :deep(.el-form) { display: flex; flex-wrap: wrap; align-items: center; }
.binding-version :deep(.el-form-item__content) { min-width: 155px; }
.product-meta { color: var(--el-text-color-secondary); font-size: 12px; }
.relation-tag { margin: 2px 4px 2px 0; }
.candidate-title { margin: 8px 0 18px; font-weight: 600; }
.candidate-title .product-meta { margin-left: 10px; font-weight: 400; }
</style>
