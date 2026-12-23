<template>
  <div class="inline-file-preview">
    <p v-if="!enabled" class="preview-note">当前账号无原件预览权限</p>
    <p v-else-if="!loadBlob" class="preview-note">没有可预览的文件</p>
    <pdf-preview v-else-if="kind === 'pdf'" :key="fileKey" :load-blob="loadPdf" inline @preview-state="emit('preview-state', $event)" />
    <div v-else v-loading="loading" class="preview-media">
      <el-alert v-if="error" :title="error" type="warning" show-icon :closable="false">
        <el-button link type="primary" @click="loadMedia">重试预览</el-button>
      </el-alert>
      <img v-else-if="kind === 'image' && url" :src="url" :alt="fileName" class="preview-image" @load="emit('preview-state', 'ready')"
        referrerpolicy="no-referrer" @error="error = '图片预览失败，请下载原件查看。'" />
      <video v-else-if="kind === 'video' && url" :src="url" controls preload="metadata" class="preview-video" @loadedmetadata="emit('preview-state', 'ready')"
        @error="error = '视频预览失败，请下载原件查看。'" />
      <iframe v-else-if="kind === 'html' && html" :srcdoc="html" sandbox="" referrerpolicy="no-referrer"
        :title="fileName || 'HTML 原件预览'" class="preview-html" @load="emit('preview-state', 'ready')" />
      <p v-else-if="!loading" class="preview-note">此格式可下载查看</p>
    </div>
  </div>
</template>

<script setup>
import { computed, defineAsyncComponent, onBeforeUnmount, ref, watch } from 'vue'
import { isStaticPreviewSvg, rasterImageType } from './previewImage'

const PdfPreview = defineAsyncComponent(() => import('./PdfPreview.vue'))
const props = defineProps({
  fileKey: { type: String, required: true },
  fileName: { type: String, default: '' },
  contentType: { type: String, default: '' },
  loadBlob: Function,
  enabled: { type: Boolean, default: true }
})
const kind = computed(() => {
  const type = (props.contentType || '').toLowerCase().split(';')[0].trim()
  const name = (props.fileName || '').toLowerCase()
  if (type === 'application/pdf' || /\.pdf$/.test(name)) return 'pdf'
  if (type.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg)$/.test(name)) return 'image'
  if (type === 'text/html' || /\.html?$/.test(name)) return 'html'
  if (type.startsWith('video/') || /\.(mp4|webm)$/.test(name)) return 'video'
  return ''
})
const url = ref(''), html = ref(''), loading = ref(false), error = ref('')
const emit = defineEmits(['preview-state'])
watch([loading, error, kind], () => {
  if (error.value || !kind.value) emit('preview-state', 'failed')
  else if (loading.value) emit('preview-state', 'loading')
}, { immediate: true })
let generation = 0

async function loadFile() {
  const blob = await props.loadBlob()
  if (!(blob instanceof Blob) || !blob.size) throw new Error('文件内容为空')
  if (blob.type.includes('json')) throw new Error('当前文件无法读取')
  return blob
}

async function loadPdf() {
  const blob = await loadFile()
  const header = await blob.slice(0, 1024).text()
  if (!header.includes('%PDF-')) throw new Error('无法识别 PDF 原件')
  return blob
}

function clearPreview() {
  generation++
  if (url.value) URL.revokeObjectURL(url.value)
  url.value = ''
  html.value = ''
  loading.value = false
  error.value = ''
}

async function loadMedia() {
  clearPreview()
  if (!props.enabled || !props.loadBlob || !['image', 'video', 'html'].includes(kind.value)) return
  const ticket = generation
  const mode = kind.value
  const declared = (props.contentType || '').toLowerCase().split(';')[0].trim()
    || (/\.mp4$/i.test(props.fileName) ? 'video/mp4' : /\.webm$/i.test(props.fileName) ? 'video/webm' : '')
  loading.value = true
  try {
    const blob = await loadFile()
    if (ticket !== generation) return
    if (mode === 'html') {
      const markup = await blob.text()
      if (ticket !== generation) return
      html.value = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; font-src data:; form-action 'none'; base-uri 'none'">${markup}`
    } else {
      const detected = mode === 'image'
        ? rasterImageType(new Uint8Array(await blob.slice(0, 12).arrayBuffer()))
        : declared
      const type = mode === 'image' && !detected && declared === 'image/svg+xml' && blob.size <= 8 * 1024 * 1024
        && isStaticPreviewSvg(await blob.text()) ? declared : detected
      if (ticket !== generation) return
      if (!type || mode === 'video' && !['video/mp4', 'video/webm'].includes(type)) throw new Error('无法识别文件格式')
      url.value = URL.createObjectURL(new Blob([blob], { type }))
    }
  } catch {
    if (ticket === generation) error.value = '文件预览失败，请重试或下载原件查看。'
  } finally {
    if (ticket === generation) loading.value = false
  }
}

watch(() => [props.fileKey, kind.value, props.enabled], loadMedia, { immediate: true })
onBeforeUnmount(clearPreview)
</script>

<style scoped>
.inline-file-preview { min-width: 0; }
.preview-note { margin: 0; padding: 18px 12px; color: var(--el-text-color-secondary); }
.preview-media { min-width: 0; background: var(--el-fill-color-light); border-radius: 8px; overflow: hidden; }
.preview-image, .preview-video { display: block; max-width: 100%; max-height: 52vh; margin: 0 auto; object-fit: contain; }
.preview-html { display: block; width: 100%; height: clamp(240px, 48vh, 520px); border: 0; background: white; }
</style>
