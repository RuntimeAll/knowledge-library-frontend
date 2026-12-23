<template>
  <div class="knowledge-page">
    <resource-list
      ref="listRef"
      type="product"
      :default-query="{ historyMode: 'LATEST' }"
      :action-width="browseOnly ? 190 : 420"
      :show-add="!browseOnly"
      :show-selection="!browseOnly"
      :show-edit="!browseOnly"
      :show-delete="!browseOnly"
      @add="edit()"
      @edit="edit"
      @detail="detail"
    >
      <template #filters="{ query }"><catalog-filters :query="query" kind="product" /></template>
      <template #columns>
        <catalog-columns kind="product" />
        <el-table-column label="版本" width="100">
          <template #default="{ row }">第 {{ row.versionNo || 1 }} 版</template>
        </el-table-column>
        <el-table-column
          label="备注"
          prop="remark"
          min-width="180"
          show-overflow-tooltip
        />
      </template>
      <template #actions="{ row }">
        <el-button v-if="row.renderJobId" v-hasPermi="['knowledge:render:query']" link type="primary" @click="renderJobRef.show(row.renderJobId)">生成依据</el-button>
        <el-button
          v-if="!browseOnly"
          v-hasPermi="['knowledge:product:add']"
          link
          type="primary"
          @click="newVersion(row)"
        >
          另存新版本
        </el-button>
        <el-button
          v-hasPermi="['knowledge:product:query']"
          link
          type="primary"
          @click="showVersions(row)"
        >
          历史版本
        </el-button>
      </template>
    </resource-list>
    <el-dialog
      v-model="open"
      :title="dialogTitle"
      width="min(1000px, calc(100vw - 24px))"
      append-to-body
      destroy-on-close
      :show-close="!deleting"
      :close-on-press-escape="!deleting"
      :close-on-click-modal="!deleting"
    >
      <template #header="{ titleId, titleClass }">
        <div class="file-detail-heading">
          <span :id="titleId" :class="titleClass">{{ dialogTitle }}</span>
          <product-delete-button v-if="open && readonly && form.id" :product="form" @busy="deleting = $event" @deleted="deletedFromDetail" />
        </div>
      </template>
      <product-delivery v-if="open && readonly && form.id" :key="'product-' + form.id" :file="form" />
      <source-files-preview v-if="open && readonly" :asset-ids="assetIds" heading="冻结原件预览" />
      <el-alert
        v-if="!readonly && !browseOnly"
        title="这里整理成品的文件与历史记录。修改文件元数据不改变原件；答案文件请明确归属题目主成品。"
        type="info"
        :closable="false"
        class="mb8"
      />
      <el-alert v-if="archivePending" title="上次归档结果待核对。重试将查回同一份文件，输入和已上传原件已保留。" type="warning" :closable="false" class="mb8" />
      <el-alert v-if="form.renderJobId" type="success" :closable="false" class="mb8">
        <template #title>由资料模板生成 · 任务 {{ form.renderJobId }} · {{ label('audienceRole', form.renderOutputKey) }}</template>
        <el-button v-hasPermi="['knowledge:render:query']" link type="primary" @click="renderJobRef.show(form.renderJobId)">查看模板版本、冻结题单与来源 / 复制配置重新生成</el-button>
      </el-alert>
      <product-archive-evidence v-if="readonly" :snapshot-json="form.snapshotJson" @navigate="open = false" />
      <el-form
        ref="formRef"
        :model="form"
        label-width="100px"
        :disabled="readonly || saving || !!archivePending"
        :rules="rules"
      >
        <el-form-item label="文件名称" prop="title">
          <el-input v-model="form.title" maxlength="300" show-word-limit />
        </el-form-item>
        <catalog-form :model="form" kind="product" :readonly="readonly"><template #resource-type><el-col :span="12"><el-form-item label="成品分类"><product-resource-type-select v-model="form.profile.resourceType" :disabled="readonly" /></el-form-item></el-col></template></catalog-form>
        <el-form-item v-if="!form.id && !readonly" label="对应主成品">
          <product-work-picker v-model="primaryWork" :disabled="saving || !!archivePending" />
          <span class="parent-note">答案文件须选择对应的题目成品；其他主内容可留空。</span>
        </el-form-item>
        <el-form-item label="关联历史题单">
          <relation-names v-if="form.id || readonly" type="material" :ids="materialIds" />
          <record-picker
            v-else
            v-model="materialIds"
            type="material"
            :multiple="false"
            @change="loadMaterialContents"
          />
          <el-button v-if="!form.id && !readonly && materialIds.length" link type="primary" :loading="materialLoading" @click="loadMaterialContents()">读取历史题单与参考来源</el-button>
        </el-form-item>
        <product-contents :model="form" :readonly="readonly || !!form.id" @busy="contentsLoading = $event" />
        <el-form-item label="备注">
          <el-input v-model="form.remark" type="textarea" :rows="3" />
        </el-form-item>
      </el-form>
      <template v-if="!readonly">
        <el-divider content-position="left">
          {{ form.id ? '冻结原件' : '上传本版本原件' }}
        </el-divider>
        <asset-files
          v-model="assetIds"
          purpose="PRODUCT_ORIGINAL"
          :single="true"
          :editable="!saving && !archivePending"
          :frozen="!!form.id"
          @busy="uploading = $event"
        />
      </template>
      <div v-if="form.previousProductId" class="version-note">
        上一版本编号：{{ form.previousProductId }}
        <el-button link type="primary" @click="showPrevious">
          查看上一版本原件
        </el-button>
      </div>
      <template #footer>
        <el-button
          v-if="!readonly"
          type="primary"
          :loading="saving"
          :disabled="uploading || contentsLoading || materialLoading"
          @click="save"
        >
          {{ archivePending ? '重试原归档' : '保存' }}
        </el-button>
        <el-button
          v-if="readonly && !browseOnly"
          v-hasPermi="['knowledge:product:add']"
          type="primary"
          @click="newVersion(form)"
        >
          另存新版本
        </el-button>
        <el-button :disabled="deleting" @click="open = false">关闭</el-button>
      </template>
    </el-dialog>
    <el-dialog
      v-model="previousOpen"
      title="历史版本原件"
      width="min(1000px, calc(100vw - 24px))"
      append-to-body
      destroy-on-close
    >
      <p>{{ previous.title }} · 第 {{ previous.versionNo || 1 }} 版</p>
      <product-delivery v-if="previousOpen && previous?.id" :key="'prior-' + previous.id" :file="previous" />
      <source-files-preview v-if="previousOpen" :asset-ids="previous.assetId ? [previous.assetId] : []" heading="冻结原件预览" />
      <product-archive-evidence :snapshot-json="previous.snapshotJson" @navigate="closeVersionDialogs" />
      <el-descriptions :column="2" border class="mb8"><el-descriptions-item label="成品分类">{{ label('resourceType', previous.profile?.resourceType) }}</el-descriptions-item><el-descriptions-item label="使用角色">{{ label('audienceRole', previous.profile?.audienceRole) }}</el-descriptions-item></el-descriptions>
      <outline-scopes :model-value="previous.outlineScopes || []" readonly />
      <product-contents :model="previous" readonly />
      <el-button v-if="previous.renderJobId" v-hasPermi="['knowledge:render:query']" link type="primary" @click="renderJobRef.show(previous.renderJobId)">查看本版本生成依据</el-button>
      <el-button
        v-if="previous.previousProductId"
        link
        type="primary"
        @click="loadPrevious(previous.previousProductId)"
      >
        继续查看更早版本
      </el-button>
    </el-dialog>
    <el-dialog
      v-model="versionsOpen"
      title="文件历史版本"
      width="850px"
      append-to-body
    >
      <el-table v-loading="versionsLoading" :data="versions">
        <el-table-column label="版本" width="90">
          <template #default="{ row }">第 {{ row.versionNo }} 版</template>
        </el-table-column>
        <el-table-column label="文件名称" prop="title" min-width="200" />
        <el-table-column label="创建时间" prop="createTime" width="170" />
        <el-table-column label="操作" width="110">
          <template #default="{ row }">
            <el-button link type="primary" @click="loadPrevious(row.id)">
              查看原件
            </el-button>
          </template>
        </el-table-column>
      </el-table>
      <pagination v-show="versionsTotal > 0" :total="versionsTotal" v-model:page="versionQuery.pageNum" v-model:limit="versionQuery.pageSize" @pagination="loadVersions" />
    </el-dialog>
    <render-job-detail ref="renderJobRef" @copy="copyRenderConfig" />
    <generate-dialog ref="generateRef" @created="listRef.reload()" />
  </div>
</template>
<script setup name="LegacyProductFiles">
import ResourceList from '../components/ResourceList.vue'
import ProductDelivery from './delivery/ProductDelivery.vue'
import ProductArchiveEvidence from './ProductArchiveEvidence.vue'
import ProductDeleteButton from './ProductDeleteButton.vue'
import RecordPicker from '../components/RecordPicker.vue'
import AssetFiles from '../components/AssetFiles.vue'
import SourceFilesPreview from '../source/SourceFilesPreview.vue'
import CatalogForm from '../components/CatalogForm.vue'
import CatalogFilters from '../components/CatalogFilters.vue'
import CatalogColumns from '../components/CatalogColumns.vue'
import ProductContents from '../components/ProductContents.vue'
import OutlineScopes from '../components/OutlineScopes.vue'
import RelationNames from '../components/RelationNames.vue'
import RenderJobDetail from '../components/RenderJobDetail.vue'
import GenerateDialog from '../components/GenerateDialog.vue'
import { label } from '../components/labels'
import { prepareCatalog, catalogPayload, pickFields } from '../components/catalog'
import { getRecord, saveRecord, listRecords } from '@/api/knowledge'
import { ElMessage } from 'element-plus'
import ProductWorkPicker from './ProductWorkPicker.vue'
import ProductResourceTypeSelect from './ProductResourceTypeSelect.vue'
import { archiveProductFile } from '@/api/knowledge/product-library'
import { isConfirmedBusinessError } from '@/utils/business-error'
import useUserStore from '@/store/modules/user'
import { libraryCommand, pendingKey, readPending } from './libraryState'
import { createRequestGeneration } from '@/utils/request-generation'
const props = defineProps({ initialAction: { type: Object, default: null }, browseOnly: Boolean })
const emit = defineEmits(['saved', 'deleted'])
const listRef = ref(),
  renderJobRef = ref(),
  generateRef = ref(),
  formRef = ref(),
  open = ref(false),
  readonly = ref(false),
  deleting = ref(false),
  saving = ref(false),
  uploading = ref(false),
  contentsLoading = ref(false),
  materialLoading = ref(false),
  form = ref({}),
  assetIds = ref([]),
  materialIds = ref([]),
  previous = ref({}),
  previousOpen = ref(false)
const primaryWork = ref(null)
const archivePending = ref(null), user = useUserStore()
const archiveStorageKey = computed(() => pendingKey(user.id, 'archive', props.initialAction?.work?.id || 'new'))
const saveRequests = createRequestGeneration(), editRequests = createRequestGeneration(), previousRequests = createRequestGeneration(), versionRequests = createRequestGeneration()
const rules = {
  title: [{ required: true, message: '请填写文件名称', trigger: 'blur' }]
}
const versions = ref([]),
  versionsOpen = ref(false)
const versionsLoading = ref(false), versionsTotal = ref(0), versionQuery = reactive({ pageNum:1, pageSize:10, rootProductId:undefined, historyMode:'ANY' })
const dialogTitle = computed(() =>
  readonly.value
    ? '文件详情'
    : form.value.id
      ? '编辑文件元数据'
      : form.value.previousProductId
        ? '另存文件新版本'
        : '归档成品文件'
)
function copyRenderConfig(job) { generateRef.value.show({ request: job.configSnapshot, previousOutputs: job.outputs }) }
async function edit(row, view = false, parent = null) {
  const ticket = editRequests.start()
  saveRequests.invalidate()
  saving.value = false
  readonly.value = view
  primaryWork.value = parent
  let record = row?.id ? (await getRecord('product', row.id)).data : { title: '', questionRefs:[], referenceSources:[] }
  if (!editRequests.current(ticket)) return
  if (parent && !row?.id) {
    const main = (await getRecord('product', parent.mainProductId)).data
    if (!editRequests.current(ticket)) return
    record = { title: `${parent.title} - 解析卷`, profile: { ...main.profile, audienceRole:'INLINE_ANSWER', catalogStatus:'DRAFT' },
      outlineScopes:main.outlineScopes, declaredKpIds:main.declaredKpIds, regions:main.regions, questionRefs:main.questionRefs, referenceSources:main.referenceSources }
  }
  form.value = prepareCatalog(record, 'product')
  archivePending.value = !row?.id ? readPending(sessionStorage, archiveStorageKey.value) : null
  if (archivePending.value) {
    form.value = prepareCatalog(archivePending.value.payload.product, 'product')
    primaryWork.value = archivePending.value.editorParent || parent
  }
  assetIds.value = form.value.assetId ? [form.value.assetId] : []
  materialIds.value = form.value.materialId ? [form.value.materialId] : []
  open.value = true
}
function detail(row) {
  return edit(row, true)
}
async function newVersion(row) {
  if (readPending(sessionStorage, archiveStorageKey.value)) return edit()
  const ticket = editRequests.start()
  saveRequests.invalidate()
  saving.value = false
  const original = (await getRecord('product', row.id)).data
  if (!editRequests.current(ticket)) return
  primaryWork.value = null
  archivePending.value = null
  readonly.value = false
  form.value = prepareCatalog({
    title: original.title,
    materialId: original.materialId,
    previousProductId: original.id,
    profile: { ...original.profile, catalogStatus:'DRAFT', provenanceStatus:'UNKNOWN' },
    outlineScopes: original.outlineScopes,
    declaredKpIds: original.declaredKpIds,
    regions: original.regions,
    questionRefs: [],
    referenceSources: [],
    remark: ''
  }, 'product')
  materialIds.value = original.materialId ? [original.materialId] : []
  assetIds.value = []
  open.value = true
}
async function save() {
  if (uploading.value || contentsLoading.value || materialLoading.value || saving.value) return
  const ticket = saveRequests.start(), storageKey = archiveStorageKey.value
  if (!archivePending.value && !(await formRef.value.validate().catch(() => false))) return
  if (!saveRequests.current(ticket)) return
  if (!assetIds.value.length) return ElMessage.warning('请先上传成品原件')
  if (!form.value.id && ['INLINE_ANSWER', 'ANSWER_ONLY'].includes(form.value.profile?.audienceRole) && !primaryWork.value?.mainProductId) return ElMessage.warning('请先选择答案对应的题目主成品')
  if (form.value.regions.some(region => !region.regionCode)) return ElMessage.warning('请补齐区域或移除空白区域行')
  saving.value = true
  try {
    const payload = {
      ...pickFields(form.value, ['id','rowVersion','title','remark','previousProductId']),
      ...catalogPayload(form.value, 'product'),
      assetId: assetIds.value[0],
      materialId: materialIds.value[0] || null
    }
    if (!form.value.id) {
      if (primaryWork.value?.mainProductId) payload.primaryProductId = String(primaryWork.value.mainProductId)
      payload.questionRefs = (form.value.questionRefs || []).map(row => pickFields(row, ['seq','questionId','questionRowVersion','stemHash','itemLocator']))
      payload.referenceSources = (form.value.referenceSources || []).map(row => pickFields(row, ['sourceId','note']))
    }
    if (form.value.id) await saveRecord('product', payload)
    else {
      if (!archivePending.value) {
        const command = { ...libraryCommand(null, { product: payload }), editorParent: primaryWork.value }
        sessionStorage.setItem(storageKey, JSON.stringify(command))
        archivePending.value = command
      }
      await archiveProductFile(archivePending.value.payload.operationKey, archivePending.value.payload.product)
      sessionStorage.removeItem(storageKey)
      if (!saveRequests.current(ticket)) return
      archivePending.value = null
    }
    if (!saveRequests.current(ticket)) return
    ElMessage.success('文件保存成功')
    open.value = false
    listRef.value.reload()
    emit('saved')
  } catch (failure) {
    if (isConfirmedBusinessError(failure)) sessionStorage.removeItem(storageKey)
    if (!saveRequests.current(ticket)) return
    if (isConfirmedBusinessError(failure)) archivePending.value = null
    ElMessage.error(failure.message || '归档结果待核对，请重试原提交')
  } finally {
    if (saveRequests.current(ticket)) saving.value = false
  }
}
let materialGeneration = 0
watch(() => form.value, () => { ++materialGeneration; materialLoading.value = false })
async function loadMaterialContents() {
  const ticket = ++materialGeneration
  const id = materialIds.value[0]
  if (!id) { materialLoading.value = false; return }
  materialLoading.value = true
  try {
    const material = (await getRecord('material', id)).data
    if (ticket !== materialGeneration) return
    form.value.questionRefs = (material.questions || []).map((question, index) => ({ seq:index + 1, questionId:question.id, questionTitle:question.title, questionRowVersion:question.rowVersion, stemHash:question.stemHash, itemLocator:'' }))
    form.value.referenceSources = (material.referenceSources || []).map(source => ({ sourceId:source.sourceId, note:source.note || '' }))
  } finally { if (ticket === materialGeneration) materialLoading.value = false }
}
async function loadPrevious(id) {
  const ticket = previousRequests.start()
  const response = await getRecord('product', id)
  if (!previousRequests.current(ticket)) return
  previous.value = response.data
  previousOpen.value = true
}
function showPrevious() {
  return loadPrevious(form.value.previousProductId)
}
async function showVersions(row) {
  versionQuery.rootProductId = row.rootProductId || row.id
  versionQuery.pageNum = 1
  versionsOpen.value = true
  await loadVersions()
}
async function loadVersions() {
  const ticket = versionRequests.start()
  versionsLoading.value = true
  try {
    const response = await listRecords('product', versionQuery)
    if (!versionRequests.current(ticket)) return
    versions.value = response.rows || []; versionsTotal.value = Number(response.total || 0)
  } finally { if (versionRequests.current(ticket)) versionsLoading.value = false }
}
function closeVersionDialogs() {
  open.value = false
  previousOpen.value = false
  versionsOpen.value = false
}
function deletedFromDetail(id) {
  deleting.value = false
  open.value = false
  listRef.value.reload()
  emit('deleted', id)
}
watch(() => props.initialAction, async action => {
  try {
    if (action?.mode === 'create') await edit()
    if (action?.mode === 'detail') await detail(action.row)
    if (action?.mode === 'answer') {
      const main = action.work?.currentVersion?.files?.find(file => file.role === 'MAIN')
      if (main) await edit(null, false, { ...action.work, mainProductId: main.productId })
    }
  } catch (failure) { ElMessage.error(failure.message || '文件信息读取失败，请重试') }
}, { immediate: true })
function invalidateRequests() { saveRequests.invalidate(); editRequests.invalidate(); previousRequests.invalidate(); versionRequests.invalidate(); ++materialGeneration }
watch(() => [user.id, user.token], () => { invalidateRequests(); saving.value = false; deleting.value = false; open.value = false; previousOpen.value = false; versionsOpen.value = false; archivePending.value = null })
onBeforeUnmount(invalidateRequests)
</script>
<style scoped>
.file-detail-heading { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; padding-right: 30px; }
.file-detail-heading button { margin-left: auto; }
.parent-note{margin-left:10px;color:#909399;font-size:12px}
.version-note {
  margin-top: 16px;
  color: #606266;
}
</style>
