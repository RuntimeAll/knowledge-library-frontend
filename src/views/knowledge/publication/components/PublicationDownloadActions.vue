<template>
  <span v-if="available" class="publication-download-actions">
    <el-button link type="primary" :loading="busy" :disabled="disabled || busy" @click="perform('download')">下载发布包</el-button>
    <el-button link type="success" :disabled="disabled || busy" @click="perform('copy')">复制下载链接</el-button>
    <small>链接 10 分钟有效</small>
  </span>
</template>
<script setup>
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { getPublicationDownload } from '@/api/knowledge/publication'
import { checkPermi } from '@/utils/permission'
import useUserStore from '@/store/modules/user'
import { createRequestGeneration } from '@/utils/request-generation'
import { writeClipboardText } from '@/publication/media'
import { canDownloadPublication, checkedDownload } from '../publicationState'
const props = defineProps({ publication: Object, disabled: Boolean })
const busy = ref(false), requests = createRequestGeneration(), user = useUserStore()
const available = computed(() => checkPermi(['knowledge:publication:query']) && canDownloadPublication(props.publication))
watch(() => [user.id, user.name, props.publication?.id, props.publication?.rowVersion, props.publication?.status, props.publication?.shareState, props.publication?.deliveryMode], () => { requests.invalidate(); busy.value = false })
onBeforeUnmount(requests.invalidate)
async function attemptCopy(download) {
  const text = download.then(data => data.url)
  text.catch(() => {})
  try { await writeClipboardText(navigator.clipboard, text); return true } catch { return false }
}
async function perform(action) {
  if (!available.value || busy.value || props.disabled) return
  const ticket = requests.start(), identity = props.publication.id
  busy.value = true
  // Always request a fresh signature; never retain signed URLs on the row or in browser storage.
  const download = getPublicationDownload(identity).then(({ data }) => {
    if (!requests.current(ticket) || !available.value || props.publication.id !== identity) throw new Error('资料已变化，请重新读取后下载')
    return checkedDownload(data)
  })
  // Invoke the clipboard in the click stack so WebKit keeps the user gesture while the request resolves.
  const copyAttempt = action === 'copy' ? attemptCopy(download) : null
  try {
    const data = await download
    if (action === 'download') {
      window.location.assign(data.url)
      ElMessage.info('已请求下载，请在浏览器下载列表查看')
    } else if (await copyAttempt) {
      ElMessage.success(`下载链接已复制，${Math.ceil(data.expiresInSeconds / 60)} 分钟内有效`)
    } else if (requests.current(ticket)) {
      await ElMessageBox.prompt(`自动复制未成功，请手动复制；链接 ${Math.ceil(data.expiresInSeconds / 60)} 分钟内有效`, '下载链接', { inputValue: data.url, inputType: 'textarea', showCancelButton: false }).catch(() => {})
    }
  } catch (failure) {
    if (requests.current(ticket)) ElMessage.error(failure.message || '获取下载链接失败，请重试')
  } finally { if (requests.current(ticket)) busy.value = false }
}
</script>
<style scoped>.publication-download-actions{display:inline-flex;align-items:center;gap:10px;flex-wrap:wrap}.publication-download-actions .el-button+.el-button{margin-left:0}.publication-download-actions small{color:var(--el-text-color-secondary);font-size:12px}</style>
