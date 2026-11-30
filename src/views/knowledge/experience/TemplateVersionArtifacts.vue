<template>
  <section class="version-artifacts" aria-label="模板成品预览">
    <div class="preview-heading">
      <div>
        <h3>成品预览</h3>
        <p v-if="version">模板第 {{ sample?.versionNo ?? version.versionNo }} 版</p>
      </div>
      <div v-if="version" class="sample-actions">
        <el-button link @click="$emit('show-version', sample?.templateVersionId || version.id)">版本配置</el-button>
        <el-button v-if="job" link type="primary" @click="openJob(job)">查看生成任务</el-button>
        <el-button v-if="job" link :aria-expanded="historyOpen" @click="toggleHistory">{{ historyOpen ? '收起生成记录' : '全部生成记录' }}</el-button>
      </div>
    </div>

    <p v-if="!version" class="preview-note">暂无模板版本</p>
    <p v-else-if="loading" class="preview-note" role="status">正在查找此版本的成品</p>
    <el-alert v-else-if="error" :title="error" type="error" :closable="false">
      <el-button link type="primary" @click="load">重试</el-button>
    </el-alert>
    <template v-else-if="sample">
      <div v-if="sampleOptions.length > 1" class="sample-actions sample-options" role="group" aria-label="选择预览样张">
        <el-button v-for="item in sampleOptions" :key="item.key" size="small"
          :type="sample.key === item.key ? 'primary' : undefined" :aria-pressed="sample.key === item.key"
          @click="selectedSampleKey = item.key">{{ item.selectionLabel || '已归档成品' }}</el-button>
      </div>
      <div class="sample-heading">
        <strong>{{ sample.title }}</strong>
        <span>{{ sample.label }}{{ sample.role === 'COMBINED' ? '题目与解析' : sample.role ? label('audienceRole', sample.role) : '' }}</span>
      </div>
      <file-inline-preview
        :key="sample.key"
        :file-key="sample.key"
        :file-name="sample.fileName || sample.title"
        :content-type="sample.contentType"
        :load-blob="sample.read"
      />
    </template>
    <p v-else class="preview-note">{{ emptyState }}</p>

    <div v-if="historyOpen" class="sample-history">
      <el-alert v-if="historyError" :title="historyError" type="warning" :closable="false">
        <el-button link @click="loadHistory(historyPage)">重试</el-button>
      </el-alert>
      <el-table v-loading="historyLoading" :data="history" row-key="id" empty-text="本版本暂无生成记录">
        <el-table-column label="任务编号" prop="id" width="110" />
        <el-table-column label="生成时间" prop="createTime" min-width="140" />
        <el-table-column label="操作" min-width="165">
          <template #default="{ row }">
            <el-button v-if="canPreviewRenders" link type="primary" @click="openJob(row, true)">预览 PDF</el-button>
            <el-button link type="primary" @click="openJob(row)">查看任务</el-button>
          </template>
        </el-table-column>
      </el-table>
      <el-pagination v-if="historyTotal > historySize" layout="prev, pager, next" :current-page="historyPage"
        :page-size="historySize" :total="historyTotal" @current-change="loadHistory" />
    </div>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { getAssetBlob, getRecord } from '@/api/knowledge'
import { getExperienceVersion, getRenderJob, getRenderOutputBlob, getTemplateArchivedSample, listRenderJobs } from '@/api/knowledge/experience'
import useUserStore from '@/store/modules/user'
import { checkPermi } from '@/utils/permission'
import { createRequestGeneration } from '@/utils/request-generation'
import FileInlinePreview from '../components/FileInlinePreview.vue'
import { label } from '../components/labels'

const props = defineProps({ experience: { type: Object, required: true }, version: Object, allowOtherVersion: Boolean })
const emit = defineEmits(['select-job', 'show-version'])
const user = useUserStore()
const loading = ref(false)
const error = ref('')
const emptyState = ref('')
const sampleOptions = shallowRef([])
const selectedSampleKey = ref('')
const sample = computed(() => sampleOptions.value.find(item => item.key === selectedSampleKey.value) || sampleOptions.value[0])
const job = shallowRef(null)
const requests = createRequestGeneration()
const historyRequests = createRequestGeneration()
const historyOpen = ref(false)
const historyLoading = ref(false)
const historyError = ref('')
const history = shallowRef([])
const historyPage = ref(1)
const historyTotal = ref(0)
const historySize = 10
const canQueryRenders = computed(() => checkPermi(['knowledge:render:query']))
const canPreviewRenders = computed(() => checkPermi(['knowledge:render:download']))
const canReadArchive = computed(() => checkPermi(['knowledge:product:query']) && checkPermi(['knowledge:asset:download']))
const canReadSource = computed(() => checkPermi(['knowledge:asset:query']) && checkPermi(['knowledge:asset:download']))
const sourcePreviewKeys = [
  ['book-sample', '整册排版样张'],
  ['practice-sample', '四种专项页'],
  ['segment-cover-sample', '线段计算封面']
]
const inlineSourceMimeType = /^(application\/pdf|image\/(png|jpeg|webp|gif))$/

async function renderRecords(versionId, pageNum, pageSize) {
  const records = await listRenderJobs({ pageNum, pageSize, templateVersionId: versionId, status: 'SUCCEEDED' })
  if (records.rows.some(row => String(row.templateVersionId) !== versionId || row.status !== 'SUCCEEDED')) {
    throw new Error('成品所属模板版本不正确')
  }
  return records
}

async function findRender(versionId) {
  const { rows } = await renderRecords(versionId, 1, 1)
  const candidate = rows[0]
  if (!candidate) return null
  const { data: detail } = await getRenderJob(candidate.id)
  if (String(detail.id) !== String(candidate.id) || String(detail.templateVersionId) !== versionId || detail.status !== 'SUCCEEDED') {
    throw new Error('成品所属模板版本不正确')
  }
  return detail
}

function renderSample(detail) {
  const outputs = (detail.outputs || []).filter(output => output.assetId)
  const output = outputs.find(item => item.outputKey === 'STUDENT')
    || outputs.find(item => item.outputKey === 'INLINE_ANSWER')
  if (!output) return null
  return {
    key: `render-${detail.id}-${output.outputKey}`,
    title: detail.configSnapshot?.parameters?.title || '已生成的实际成品',
    role: output.outputKey,
    contentType: 'application/pdf',
    read: () => getRenderOutputBlob(detail.id, output.outputKey)
  }
}

async function readVerifiedAsset(id, sha256) {
  const blob = await getAssetBlob(id)
  const bytes = await blob.arrayBuffer()
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), byte => byte.toString(16).padStart(2, '0')).join('')
  if (hash !== sha256) throw new Error('文件与保存的版本不匹配')
  return blob
}

async function archiveSample(experienceId, versionId) {
  const { data: file } = await getTemplateArchivedSample(experienceId, props.allowOtherVersion ? undefined : versionId)
  if (!file) return null
  if (!props.allowOtherVersion && String(file.templateVersionId) !== versionId) {
    throw new Error('归档文件所属模板版本不正确')
  }
  return {
    key: `archive-${file.templateVersionId}-${file.assetId}`,
    title: file.title,
    fileName: file.fileName,
    label: '已归档 · ',
    role: file.audienceRole,
    contentType: 'application/pdf',
    versionNo: file.versionNo,
    templateVersionId: String(file.templateVersionId),
    read: () => readVerifiedAsset(file.assetId, file.sha256)
  }
}

async function sourceFileSample(versionId, entry, caption) {
  if (!entry?.assetId || !/^[a-f0-9]{64}$/.test(entry.sha256 || '') || !inlineSourceMimeType.test(entry.mimeType || '')) return null
  const { data: asset } = await getRecord('asset', entry.assetId)
  if (!asset || String(asset.assetId) !== String(entry.assetId) || asset.status !== 'READY'
    || asset.sha256 !== entry.sha256 || asset.contentType !== entry.mimeType) return null
  return {
    key: `source-${versionId}-${entry.resourceKey}-${entry.assetId}`,
    title: asset.originalName || caption,
    fileName: asset.originalName,
    label: caption,
    selectionLabel: caption,
    contentType: entry.mimeType,
    read: () => readVerifiedAsset(entry.assetId, entry.sha256)
  }
}

async function sourceSamples(experienceId, versionId, allowOriginal) {
  const { data: version } = await getExperienceVersion(versionId)
  if (String(version.id) !== versionId || String(version.experienceId) !== experienceId) {
    throw new Error('源文件所属模板版本不正确')
  }
  const assets = (version.assets || []).filter(item => item.assetRole === 'TEMPLATE_SOURCE')
  const previews = (await Promise.all(sourcePreviewKeys.map(([key, caption]) =>
    sourceFileSample(versionId, assets.find(item => item.resourceKey === key), caption)
  ))).filter(Boolean)
  if (previews.length || !allowOriginal) return previews

  const entryKey = version.definition?.source?.entryResourceKey
  const original = await sourceFileSample(versionId, assets.find(item => item.resourceKey === entryKey), '模板原件')
  return original ? [original] : []
}

async function load() {
  const ticket = requests.start()
  const version = props.version
  resetHistory()
  sampleOptions.value = []
  selectedSampleKey.value = ''
  job.value = null
  loading.value = false
  error.value = ''
  emptyState.value = ''
  if (!version?.id || !user.token) return
  const fromSource = props.experience.experienceType === 'SOURCE_TEMPLATE'
  const draft = version.status === 'DRAFT'
  if (draft && !fromSource) {
    emptyState.value = '此草稿暂无实际成品'
    return
  }
  const versionId = String(version.id)
  loading.value = true
  try {
    const experienceId = String(props.experience.id)
    const detail = !fromSource && canQueryRenders.value ? await findRender(versionId) : null
    if (!requests.current(ticket)) return
    const rendered = detail && canPreviewRenders.value ? renderSample(detail) : null
    const archived = !draft && !rendered && canReadArchive.value ? await archiveSample(experienceId, versionId) : null
    if (!requests.current(ticket)) return
    const source = fromSource && canReadSource.value
      ? await sourceSamples(experienceId, versionId, !draft && !archived).catch(cause => {
        if (!archived) throw cause
        return []
      })
      : []
    if (!requests.current(ticket)) return
    job.value = archived ? null : detail
    const preferred = rendered || archived
    sampleOptions.value = preferred ? [preferred, ...source] : source
    if (fromSource) {
      emptyState.value = draft
        ? (canReadSource.value ? '此草稿尚未关联样卷。可在「版本配置」查看源文件。' : '当前账号无权查看样卷')
        : '本版本暂无已关联的成品。源文件可从「查看与取源」取得。'
    } else if (!canQueryRenders.value && !canReadArchive.value) {
      emptyState.value = '当前账号无权查看成品'
    } else {
      emptyState.value = detail && !canPreviewRenders.value
        ? '当前账号可查看生成任务，文件预览需下载权限'
        : '本版本暂无可预览的实际成品'
    }
  } catch {
    if (requests.current(ticket)) error.value = '本版本的成品读取失败，请重试。'
  } finally {
    if (requests.current(ticket)) loading.value = false
  }
}

function resetHistory() {
  historyRequests.invalidate()
  historyOpen.value = false
  historyLoading.value = false
  historyError.value = ''
  history.value = []
  historyPage.value = 1
  historyTotal.value = 0
}

function toggleHistory() {
  if (historyOpen.value) {
    resetHistory()
    return
  }
  historyOpen.value = true
  loadHistory(1)
}

async function loadHistory(page) {
  const versionId = props.version?.id
  if (!versionId || !historyOpen.value || !canQueryRenders.value) return
  const ticket = historyRequests.start()
  historyPage.value = page
  historyLoading.value = true
  historyError.value = ''
  try {
    const { rows, total } = await renderRecords(String(versionId), page, historySize)
    if (!historyRequests.current(ticket)) return
    history.value = rows
    historyTotal.value = Number(total || 0)
  } catch {
    if (historyRequests.current(ticket)) {
      history.value = []
      historyError.value = '本版本的生成记录读取失败，请重试。'
    }
  } finally {
    if (historyRequests.current(ticket)) historyLoading.value = false
  }
}

function openJob(row, preview = false) {
  const versionId = String(props.version?.id)
  if (!canQueryRenders.value || String(row.templateVersionId) !== versionId) return
  emit('select-job', row.id, { templateVersionId: versionId, preview })
}

watch(
  [() => props.version?.id, () => props.version?.status, () => props.version?.rowVersion, () => props.allowOtherVersion, () => user.token, canQueryRenders, canPreviewRenders, canReadArchive, canReadSource],
  load,
  { immediate: true }
)
onBeforeUnmount(() => {
  requests.invalidate()
  historyRequests.invalidate()
})
</script>

<style scoped>
.version-artifacts { padding-bottom: 18px; margin-bottom: 18px; border-bottom: 1px solid var(--el-border-color-light); }
.preview-heading, .sample-heading { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 6px 16px; }
.preview-heading h3 { margin: 0 0 6px; font-size: 17px; }
.preview-heading p, .preview-note, .sample-heading span { color: var(--el-text-color-secondary); font-size: 13px; }
.preview-heading p { margin: 0; }
.preview-note { margin: 12px 0 0; }
.sample-heading { margin: 12px 0; }
.sample-actions { display: flex; flex-wrap: wrap; }
.sample-options { margin-top: 12px; }
.sample-history { margin-top: 12px; }
.sample-heading strong { min-width: 0; overflow-wrap: anywhere; }
</style>
