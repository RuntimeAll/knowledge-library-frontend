<template>
  <details class="relations" @toggle="onToggle">
    <summary>关联知识库 <span>成品 · 题目 · 来源 · 考点 · 大纲</span></summary>
    <nav aria-label="关联类型"><button v-for="(name, type) in types" :key="type" :class="{ selected: query.objectType === type }" @click="changeType(type)">{{ name }}</button></nav>
    <p v-if="error" role="alert">{{ error }} <button @click="load">重试</button></p>
    <p v-if="loading">正在读取关联…</p>
    <template v-else>
      <button v-for="item in rows" :key="item.id" class="relation-row" @click="show(item)"><span>{{ item.name || item.title || `编号 ${item.id}` }}</span><small>{{ types[item.objectType] }} ›</small></button>
      <p v-if="!rows.length && !error">暂无此类关联</p>
      <div v-if="total > query.pageSize" class="pages"><button :disabled="query.pageNum === 1" @click="page(-1)">上一页</button><span>{{ query.pageNum }} / {{ Math.ceil(total / query.pageSize) }}</span><button :disabled="query.pageNum * query.pageSize >= total" @click="page(1)">下一页</button></div>
    </template>
    <dialog ref="dialog" class="relation-dialog">
      <button class="close" @click="dialog.close()">关闭</button><h3>{{ selected?.name || selected?.title }}</h3>
      <p v-if="detailLoading">正在读取…</p><p v-if="detailError" role="alert">{{ detailError }}</p>
      <template v-if="selected">
        <p>{{ types[selected.objectType] }} · {{ selected.id }}</p>
        <dl v-if="metadata.length" class="metadata"><template v-for="item in metadata" :key="item.label"><dt>{{ item.label }}</dt><dd>{{ item.value }}</dd></template></dl>
        <iframe v-if="documentHtml" :srcdoc="documentHtml" sandbox="" referrerpolicy="no-referrer" title="知识库内容只读预览" />
        <section v-if="downloadableFiles.length"><h4>关联文件</h4><a v-for="file in downloadableFiles" :key="`${file.assetId}-${file.role}`" :href="scopedUrl(file.contentUrl)" target="_blank" rel="noopener noreferrer" class="file-link">{{ file.fileName || `文件 ${file.assetId}` }} ↗<small>{{ file.mimeType }} · {{ formatSize(file.byteSize) }}</small></a></section>
        <a v-else-if="fileUrl" :href="fileUrl" target="_blank" rel="noopener noreferrer">查看关联原文件 ↗</a>
        <section v-if="selected.nodes?.length"><h4>关联教材章节</h4><ol class="chapter-list"><li v-for="node in selected.nodes" :key="`${node.kpId}-${node.nodeId}`">{{ node.title }}</li></ol></section>
        <p v-for="issue in selected.missingItems || []" :key="issue.code">{{ issue.message }}</p>
        <div v-for="link in selected.links || []" :key="`${link.type}-${link.fromType}-${link.fromId}-${link.toType}-${link.toId}`" class="relation-link"><button @click="show(relatedTarget(link))">{{ relationLabels[link.type] || '关联' }}：{{ types[relatedTarget(link).objectType] || relatedTarget(link).objectType }} {{ relatedTarget(link).id }} ›</button></div>
      </template>
    </dialog>
  </details>
</template>
<script setup>
import { ref, reactive, computed, watch, onBeforeUnmount } from 'vue'
import { getPublicRelations, publicApiPrefix } from '@/api/knowledge/publication-public'
const props = defineProps({ shareCode: { type: String, required: true } })
const types = { PRODUCT: '成品', QUESTION: '题目', SOURCE: '来源', KP: '考点', OUTLINE: '大纲' }
const relationLabels = { PRODUCT_QUESTION: '成品题单', PRODUCT_REFERENCE: '参考来源', QUESTION_SOURCE: '实际出处', FROZEN_LINEAGE: '母题来源', QUESTION_KP: '题目考点', PRODUCT_DECLARED_KP: '声明考点', KP_OUTLINE: '教材大纲', OUTLINE_NODE: '教材章节' }
const query = reactive({ objectType: 'PRODUCT', pageNum: 1, pageSize: 10 })
const rows = ref([]), total = ref(0), loading = ref(false), error = ref(''), selected = ref(null), detailLoading = ref(false), detailError = ref(''), dialog = ref(null)
let controller, detailController
watch(() => props.shareCode, () => { controller?.abort(); detailController?.abort(); rows.value = []; selected.value = null; total.value = 0; dialog.value?.close() })
onBeforeUnmount(() => { controller?.abort(); detailController?.abort() })
function onToggle(event) { if (event.target.open && !rows.value.length) load() }
function changeType(type) { query.objectType = type; query.pageNum = 1; load() }
function page(offset) { query.pageNum += offset; load() }
async function load() {
  controller?.abort(); const request = controller = new AbortController(); loading.value = true; error.value = ''
  try { const result = await getPublicRelations(props.shareCode, query, request.signal); if (controller === request) { rows.value = result.rows || []; total.value = Number(result.total || 0) } }
  catch (failure) { if (controller === request && failure.name !== 'AbortError') { error.value = failure.message; rows.value = [] } }
  finally { if (controller === request) loading.value = false }
}
async function show(item) {
  detailController?.abort(); const request = detailController = new AbortController(); selected.value = null; detailLoading.value = true; detailError.value = ''; dialog.value.showModal()
  try { const result = await getPublicRelations(props.shareCode, { objectType: item.objectType, objectId: item.id, pageNum: 1, pageSize: 1 }, request.signal); if (detailController === request) selected.value = result.rows?.[0] || null }
  catch (failure) { if (detailController === request && failure.name !== 'AbortError') detailError.value = failure.message }
  finally { if (detailController === request) detailLoading.value = false }
}
function relatedTarget(link) { return link.toType === selected.value?.objectType && String(link.toId) === String(selected.value?.id) ? { id: link.fromId, objectType: link.fromType } : { id: link.toId, objectType: link.toType } }
function scopedUrl(value) { return value?.startsWith(`/public/publications/${props.shareCode}/assets/`) ? publicApiPrefix() + value : undefined }
const downloadableFiles = computed(() => (selected.value?.files || []).filter(file => scopedUrl(file.contentUrl)))
const fileUrl = computed(() => scopedUrl(selected.value?.contentUrl))
const metadata = computed(() => Object.entries({ subject: '学科', sourceKind: '来源类型', questionType: '题型', textbookVersion: '教材版本', grade: '年级', term: '学期', edition: '版次' }).filter(([key]) => selected.value?.[key]).map(([key, label]) => ({ label, value: ({ MATH: '数学', SCIENCE: '科学' })[selected.value[key]] || selected.value[key] })))
function formatSize(value) { const bytes = Number(value); return Number.isFinite(bytes) && bytes > 0 ? bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB` : '' }
const documentHtml = computed(() => {
  const item = selected.value
  if (!item) return ''
  const html = item.stemHtml || item.contentHtml || item.questionHtml || ''
  if (!html && !item.answerHtml) return ''
  const container = document.createElement('div'); container.innerHTML = `${html}${item.answerHtml ? `<hr><div class="answer">${item.answerHtml}</div>` : ''}`
  container.querySelectorAll('script,iframe,object,embed,form,meta,base,style,link,input,button,textarea,video,audio,svg').forEach(node => node.remove())
  const allowed = `/public/publications/${props.shareCode}/assets/`
  container.querySelectorAll('*').forEach(node => {
    for (const attribute of [...node.attributes]) if (/^on/i.test(attribute.name) || ['style', 'srcset', 'href'].includes(attribute.name)) node.removeAttribute(attribute.name)
    if (node.hasAttribute('src')) { const src = node.getAttribute('src'); if (src.startsWith(allowed)) node.setAttribute('src', publicApiPrefix() + src); else node.removeAttribute('src') }
  })
  return `<html><head><meta charset="UTF-8"><style>body{font:15px/1.7 sans-serif;color:#183d34;overflow-wrap:anywhere}img{max-width:100%}table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:4px}.answer{color:#c63832}</style></head><body>${container.innerHTML}</body></html>`
})
</script>
<style scoped>
.relations{margin-top:20px;border-top:1px solid #dbe3d8;padding-top:18px}.relations summary{font-weight:600;cursor:pointer}.relations summary span{display:block;font-size:12px;font-weight:400;color:#708278;margin-top:8px}nav{display:flex;gap:5px;margin:18px 0}button{font:inherit;color:inherit;background:#fff;border:1px solid #dbe3d8;border-radius:8px;padding:8px;cursor:pointer}nav button{flex:1;font-size:13px}.selected{background:#e4ede2}.relation-row{display:flex;width:100%;justify-content:space-between;text-align:left;margin-bottom:8px;gap:10px;line-height:1.5}.relation-row small{white-space:nowrap}.pages{display:flex;align-items:center;justify-content:space-between}.relation-dialog{color:#183d34;border:1px solid #dbe3d8;border-radius:16px;width:min(90vw,600px);max-height:85vh;padding:20px}.relation-dialog::backdrop{background:#142b2266}.relation-dialog iframe{width:100%;min-height:320px;border:0}.close{float:right}.metadata{display:grid;grid-template-columns:auto 1fr;gap:6px 12px;font-size:12px}.metadata dt{color:#708278}.metadata dd{margin:0}.file-link{display:block;border:1px solid #dbe3d8;border-radius:8px;padding:10px;color:#245e48;margin-bottom:8px}.file-link small{display:block;color:#708278;margin-top:4px}.chapter-list{padding-left:24px;font-size:13px;line-height:1.9}.relation-link{margin:8px 0}
</style>
