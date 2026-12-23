<template>
  <section :aria-label="heading" class="source-files">
    <h3>{{ heading }}</h3>
    <p v-if="!fileIds.length" class="file-note">暂无附件</p>
    <p v-else-if="!canQuery" class="file-note">当前账号无权查看附件</p>
    <p v-else-if="loading" class="file-note" role="status">正在读取附件</p>
    <template v-else-if="currentFile">
      <div class="file-toolbar">
        <el-select
          v-if="files.length > 1"
          v-model="selectedId"
          aria-label="切换附件"
          class="file-picker"
        >
          <el-option
            v-for="file in files"
            :key="file.assetId"
            :label="file.originalName"
            :value="file.assetId"
          />
        </el-select>
        <span v-else class="file-name">{{ currentFile.originalName }}</span>
        <el-button v-if="canDownload && fileReady" link type="primary" @click="download">
          下载
        </el-button>
      </div>
      <p v-if="!fileReady" class="file-note">
        {{ currentFile.unavailable ? '附件信息读取失败，请重新打开详情重试。' : '附件尚不可用。' }}
      </p>
      <file-inline-preview
        v-else-if="canDownload"
        :key="currentFile.assetId"
          @preview-state="fileState"
          :file-key="currentFile.assetId"
        :file-name="currentFile.originalName"
        :content-type="currentFile.contentType"
        :load-blob="loadFile"
      />
      <template v-else-if="isImage(currentFile)">
        <img
          v-if="imageUrl"
          :key="imageUrl"
          :src="imageUrl"
          :alt="currentFile.originalName"
          class="source-image"
          referrerpolicy="no-referrer"
          @load="fileState('ready')" @error="imageFailed"
        />
        <p v-else class="file-note" role="status">
          {{ imageError ? '图片预览加载失败。' : '正在加载图片' }}
        </p>
      </template>
      <p v-else class="file-note">当前账号无权预览此附件</p>
    </template>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { downloadKnowledge, getAssetBlob, getRecord, knowledgeRequest } from '@/api/knowledge'
import useUserStore from '@/store/modules/user'
import { checkPermi } from '@/utils/permission'
import { createRequestGeneration } from '@/utils/request-generation'
import FileInlinePreview from '../components/FileInlinePreview.vue'

const props = defineProps({
  assetIds: { type: Array, default: () => [] },
  attachments: { type: Array, default: () => [] },
  heading: { type: String, default: '原件与附件' }
})

const user = useUserStore()
const canQuery = computed(() => Boolean(user.token) && checkPermi(['knowledge:asset:query']))
const canDownload = computed(() => checkPermi(['knowledge:asset:download']))
const attachments = computed(() => props.attachments || [])
const fileIds = computed(() => [...new Set([
  ...(props.assetIds || []),
  ...attachments.value.map(file => file.assetId)
].filter(Boolean).map(String))])
const originalIds = computed(() => new Set(
  attachments.value.filter(file => file.role === 'ORIGINAL').map(file => String(file.assetId))
))
const requests = createRequestGeneration()
const imageRequests = createRequestGeneration()
const files = ref([])
const loading = ref(false)
const selectedId = ref('')
const imageUrl = ref('')
const imageError = ref(false)
const currentFile = computed(() => files.value.find(file => file.assetId === selectedId.value))
const fileReady = computed(() => currentFile.value?.status === 'READY')

const emit = defineEmits(['preview-state'])
function fileState(state) {
  emit('preview-state', state)
}
watch([loading, currentFile, imageError], () => {
  if (loading.value) return fileState('loading')
  fileState(imageError.value || !fileReady.value || !canPreview(currentFile.value) ? 'failed' : 'loading')
}, { flush: 'sync' })

function isImage(file) {
  return /^image\//i.test(file.contentType || '')
}

function canPreview(file) {
  if (file.status !== 'READY') return false
  return isImage(file) || (canDownload.value &&
    (/pdf|html|^video\//i.test(file.contentType || '') ||
      /\.(pdf|html?|png|jpe?g|gif|webp|svg|mp4|webm)$/i.test(file.originalName)))
}

watch([() => user.token, canQuery, () => fileIds.value.join(',')], async ([, allowed]) => {
  const ticket = requests.start()
  const previousId = selectedId.value
  files.value = []
  selectedId.value = ''
  loading.value = Boolean(allowed && fileIds.value.length)
  if (!loading.value) return

  try {
    const ids = fileIds.value
    const results = await Promise.allSettled(ids.map(id => getRecord('asset', id)))
    if (!requests.current(ticket)) return
    files.value = results.map((result, index) => {
      const assetId = ids[index]
      const data = result.status === 'fulfilled' ? result.value.data : null
      return {
        ...data,
        assetId,
        originalName: data?.originalName || '文件 ' + assetId,
        contentType: data?.contentType || '',
        unavailable: !data
      }
    })
    const ordered = [
      ...files.value.filter(file => originalIds.value.has(file.assetId)),
      ...files.value.filter(file => !originalIds.value.has(file.assetId))
    ]
    selectedId.value = (
      ordered.find(file => file.assetId === previousId) ||
      ordered.find(canPreview) ||
      ordered.find(file => file.status === 'READY') ||
      ordered[0]
    )?.assetId || ''
  } finally {
    if (requests.current(ticket)) loading.value = false
  }
}, { immediate: true, flush: 'sync' })

function loadFile() {
  return getAssetBlob(currentFile.value.assetId)
}

async function download() {
  const { assetId, originalName } = currentFile.value
  try {
    await downloadKnowledge('/asset/' + assetId + '/content', originalName)
  } catch (error) {
    ElMessage.error(error.message || '下载失败')
  }
}

function imageFailed() {
  imageUrl.value = ''
  imageError.value = true
}

watch([currentFile, canDownload], async ([file, downloadAllowed]) => {
  const ticket = imageRequests.start()
  imageUrl.value = ''
  imageError.value = false
  if (downloadAllowed || file?.status !== 'READY' || !isImage(file)) return

  try {
    const result = await knowledgeRequest('/asset/' + file.assetId + '/preview')
    if (!imageRequests.current(ticket)) return
    imageUrl.value = result.data?.url || ''
    imageError.value = !imageUrl.value
  } catch {
    if (imageRequests.current(ticket)) imageFailed()
  }
}, { flush: 'sync' })

onBeforeUnmount(() => {
  requests.invalidate()
  imageRequests.invalidate()
})
</script>

<style scoped>
.source-files h3 {
  margin: 0 0 10px;
  color: var(--el-text-color-primary);
  font-size: 15px;
}
.file-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 12px;
  margin-bottom: 12px;
}
.file-picker {
  flex: 1 1 240px;
  max-width: 500px;
  min-width: 0;
}
.file-name {
  overflow-wrap: anywhere;
}
.file-note {
  margin: 8px 0;
  color: var(--el-text-color-secondary);
}
.source-image {
  display: block;
  max-width: 100%;
  max-height: 65vh;
  margin: 0 auto;
  object-fit: contain;
}
</style>
