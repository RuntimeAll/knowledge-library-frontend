<template>
  <section v-if="canIssue || link?.active || loading || error" class="material-link" aria-label="应急发售">
    <div class="material-link__actions">
      <strong>应急发售</strong>
      <span v-if="loading" role="status">正在读取应急发售状态…</span>
      <template v-else-if="error">
        <span role="alert">{{ error }}</span>
        <el-button link type="primary" :disabled="disabled" @click="$emit('refresh')">重试读取</el-button>
      </template>
      <template v-else-if="link?.active">
        <el-tag :type="pendingReview.length ? 'warning' : 'success'">{{ pendingReview.length ? '应急出售中 · 待补题单' : '应急发售链接可取用' }}</el-tag>
        <el-link v-if="publicUrl" :href="publicUrl" :disabled="disabled" target="_blank" rel="noopener noreferrer" type="primary">打开应急发售链接</el-link>
        <el-button v-if="publicUrl" link type="primary" :disabled="disabled" @click="copyLink">复制应急发售链接</el-button>
        <span v-else>返回的应急发售链接无法打开，请重新读取。</span>
        <el-button link type="danger" :disabled="disabled || !link.operationId" @click="$emit('revoke')">撤回应急发售</el-button>
      </template>
      <el-button v-else-if="canIssue && link" type="warning" plain :disabled="disabled" @click="$emit('issue')">应急发售</el-button>
    </div>
    <div v-if="pendingReview.length" class="material-link__notice">
      <span>{{ pendingReview.map(item => item.title).join('；') }}</span>
      <el-button link type="primary" @click="$emit('continue-review')">继续补题单</el-button>
    </div>
    <div v-else-if="canIssue && !link?.active" class="material-link__notice">
      <span>核实成品原件、发布图文及逐份百度网盘对应后可应急发售；题单和独立审核随后补办。</span>
      <template v-if="missingDriveCount">
        <span class="material-link__pending">{{ missingDriveCount }} 份成品缺少已核实的网盘对应、文件编号或字节数。</span>
        <el-button link type="primary" @click="$emit('open-drive')">去补网盘对应</el-button>
      </template>
    </div>
  </section>
</template>

<script setup>
import { computed } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { writeClipboardText } from '@/publication/media'

const props = defineProps({
  publicationId: [String, Number], link: Object, canIssue: Boolean, loading: Boolean, disabled: Boolean, error: String,
  products: { type: Array, default: () => [] }, baiduShares: { type: Array, default: () => [] }
})
defineEmits(['issue', 'revoke', 'refresh', 'open-drive', 'continue-review'])

const pendingReview = computed(() => (props.link?.deferredWork || []).filter(item => item.status === 'PENDING'))
const missingDriveCount = computed(() => {
  const mapped = new Set(props.baiduShares.flatMap(share => (share.files || [])
    .filter(file => file.mappingStatus === 'VERIFIED' && file.remoteFileName?.trim() && file.verificationNote?.trim()
      && /^[1-9]\d{0,29}$/.test(String(file.remoteFileId)) && /^[1-9]\d*$/.test(String(file.remoteFileSize)))
    .map(file => String(file.productId))))
  return props.products.filter(product => !mapped.has(String(product.productId))).length
})
const publicUrl = computed(() => {
  if (typeof props.link?.url !== 'string' || !props.link.url.trim()) return null
  try {
    const url = new URL(props.link.url)
    const path = /^\/public\/publications\/material-links\/(\d+)\/(\d+)\/[a-f0-9]{64}$/.exec(url.pathname)
    const matches = path?.[1] === String(props.publicationId) && path?.[2] === String(props.link.operationId)
    return matches && ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash ? url.href : null
  } catch { return null }
})
async function copyLink() {
  const url = publicUrl.value
  if (!url || props.disabled) return
  try { await writeClipboardText(navigator.clipboard, url); ElMessage.success('应急发售链接已复制') }
  catch {
    await ElMessageBox.prompt('自动复制未成功，请手动复制。', '应急发售链接', {
      inputValue: url, inputType: 'textarea', showCancelButton: false
    }).catch(() => {})
  }
}
</script>

<style scoped>
.material-link{margin-top:16px;padding:12px 14px;border:1px solid var(--el-border-color-lighter);border-radius:4px}
.material-link__actions,.material-link__notice{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.material-link .el-button+.el-button{margin-left:0}
.material-link__notice{margin-top:6px;font-size:13px;color:var(--el-text-color-secondary)}
.material-link__pending{color:var(--el-color-warning-dark-2)}
</style>
