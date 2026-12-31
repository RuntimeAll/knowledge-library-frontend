<template>
  <div class="publish-background">
    <main class="publish-phone">
      <header class="brand"><span class="brand-mark">禾</span><strong>玉米资料库</strong><span>发布台</span></header>
      <section v-if="loading" class="blank" aria-live="polite">正在读取资料…</section>
      <section v-else-if="loadError" class="blank"><h1>资料暂不可用</h1><p>{{ loadError }}</p><button @click="load">重新读取</button></section>
      <template v-else-if="publication">
        <section class="overview"><h1>{{ publication.title }}</h1><span class="status">已发售</span><p>{{ publication.products?.map(item => item.title).join(' · ') }}</p></section>
        <div class="content">
          <section v-show="tab === 'images'">
            <div class="section-head"><h2>发布图片 <small>{{ publication.images?.length || 0 }} 张</small></h2><button v-if="canBatchShare" class="primary" :disabled="preparing || !imageCount || sharing" @click="files.length === imageCount ? saveAll() : prepareImages()">{{ preparing ? `准备中 ${prepared}/${imageCount}` : sharing ? '正在打开…' : files.length === imageCount ? `保存全部 ${imageCount} 张` : `准备全部 ${imageCount} 张` }}</button></div>
            <div v-if="mediaError" class="notice" role="alert">{{ mediaError }} <button v-if="!preparing && canBatchShare" @click="prepareImages">重新准备</button></div>
            <p v-if="imageCount && !canBatchShare" class="notice">当前浏览器不支持批量存图。可逐张点击保存，或点开图片后选择「打开原图」并长按保存。</p>
            <div class="image-grid"><article v-for="(item, index) in publication.images" :key="item.assetId"><button class="image-preview" :disabled="!displayUrl(item)" :aria-label="`查看${item.caption || `第${index + 1}张图片`}`" @click="previewImage(item)"><img :src="displayUrl(item)" :alt="item.caption || `第${index + 1}张图片`" loading="lazy" decoding="async" referrerpolicy="no-referrer" @error="refreshPreview(item)" /></button><div class="image-label"><span>{{ item.caption || `图片 ${item.seq || index + 1}` }}</span><button @click="saveOne(item, index)">保存</button></div></article></div>
            <p v-if="!imageCount">这份资料尚未提供发布图片。</p><p v-if="imageError" role="alert">{{ imageError }}</p>
          </section>
          <section v-show="tab === 'text'">
            <div class="section-head"><h2>发布文案</h2></div>
            <article class="copy-card">
              <div class="copy-block"><div class="label-row"><span>标题</span><button @click="copy('TITLE', '标题')">复制标题</button></div><h3>{{ publication.postTitle || '未提供标题' }}</h3></div>
              <div class="copy-block"><div class="label-row"><span>正文</span><button @click="copy('BODY', '正文')">复制正文</button></div><p ref="bodyElement" class="post-body" :class="{ collapsed: !expanded }">{{ publication.postBody || '未提供正文' }}</p><button v-if="longBody" class="expand" @click="expanded = !expanded">{{ expanded ? '收起正文' : '展开全文' }}</button></div>
              <div class="copy-block"><div class="label-row"><span>商品上架描述</span><button @click="copy('LISTING_DESCRIPTION', '商品描述')">复制描述</button></div><p>{{ publication.listingDescription || '未提供商品描述' }}</p></div>
            </article>
            <public-topics :keywords="publication.topicKeywords || []" @copy="copyTopic" />
            <article class="drive-card"><div class="label-row"><h3>百度网盘</h3><button @click="copy('BAIDU', '网盘信息')">复制网盘信息</button></div><div v-for="(share, index) in publication.baiduShares || []" :key="index" class="drive"><p>{{ share.files?.length ? '通过百度网盘分享的文件：' + share.files.map(file => file.remoteFileName).join('、') : '' }}</p><a :href="safeDriveUrl(share.shareUrl)" target="_blank" rel="noopener noreferrer">链接：{{ share.shareUrl }}</a><p v-if="share.extractionCode">提取码：<strong>{{ share.extractionCode }}</strong></p></div><p v-if="!publication.baiduShares?.length">未提供网盘信息</p></article>
            <section class="products"><h2>成品文件</h2><button v-for="item in publication.products || []" :key="item.productId" class="product" @click="downloadProduct(item)"><span>{{ item.title }}<small>{{ item.versionLabel || item.fileName }}</small></span><span>下载 ↓</span></button></section>
            <public-relations v-if="!materialLink" :share-code="code" />
          </section>
        </div>
        <nav class="bottom-tabs" aria-label="发布资料内容"><button :class="{ active: tab === 'images' }" :aria-current="tab === 'images' ? 'page' : undefined" @click="tab = 'images'">▧ 图片</button><button :class="{ active: tab === 'text' }" :aria-current="tab === 'text' ? 'page' : undefined" @click="tab = 'text'">▤ 文案</button></nav>
      </template>
      <div v-if="message" class="toast" role="status">{{ message }}</div>
      <dialog ref="copyDialog" class="copy-dialog"><h3>请长按复制{{ manualCopy.label }}</h3><textarea readonly :value="manualCopy.text" aria-label="完整复制内容" @focus="$event.target.select()" /><button @click="closeDialog(copyDialog)">关闭</button></dialog>
      <dialog ref="imageDialog" class="image-dialog" aria-label="发布图片预览">
        <button @click="closeDialog(imageDialog)">关闭</button>
        <img v-if="preview" referrerpolicy="no-referrer" :src="imageUrls[preview.assetId] || displayUrl(preview)" :alt="preview.caption || '发布大图'" @error="refreshPreview(preview)" />
        <div v-if="preview" class="original-actions">
          <button class="primary" @click="saveOne(preview, 0)">保存这张图片</button>
          <a :href="originalImageUrl(preview)" target="_blank" rel="noopener noreferrer" @click.prevent="openOriginal(preview)" @auxclick.middle.prevent="openOriginal(preview)">打开原图</a>
        </div>
        <p v-if="preview" class="original-hint">保存无响应时，打开原图后长按，用浏览器的「保存图片」取用。</p>
      </dialog>
    </main>
  </div>
</template>
<script setup>
import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue'
import { getPublicPublication, getPublicMaterials, getPublicAsset, materialLinkPath, publicAssetUrl } from '@/api/knowledge/publication-public'
import { shareCodeFromLocation, mapLimited, imageFilename, shareImages, writeClipboardText, downloadBlob, withoutLegacyTopics, currentMaterialText } from '@/publication/media'
import PublicRelations from './PublicRelations.vue'
import PublicTopics from './PublicTopics.vue'
import { currentTopicKeyword } from '@/publication/topics'
const props = defineProps({ shareCode: { type: String, default: '' } })
const materialLink = materialLinkPath(window.location.pathname)
const code = computed(() => props.shareCode || materialLink || shareCodeFromLocation(window.location, document))
const publication = ref(null), loading = ref(true), loadError = ref(''), tab = ref('images'), expanded = ref(false), longBody = ref(false), bodyElement = ref(null)
const files = ref([]), imageUrls = ref({}), imageFiles = ref({}), prepared = ref(0), preparing = ref(false), sharing = ref(false), mediaError = ref(''), imageError = ref(''), message = ref(''), copyDialog = ref(null), imageDialog = ref(null), preview = ref(null), manualCopy = ref({})
const canBatchShare = computed(() => typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && (!files.value.length || navigator.canShare({ files: files.value })))
const imageCount = computed(() => publication.value?.images?.length || 0)
let controller, mediaController, messageTimer, observer, previewRefresh
const previewAttempts = new Set(), singleRequests = new Map()
watch(code, load, { immediate: true })
watch(tab, async value => { if (value === 'text') { await nextTick(); measureBody() } })
onBeforeUnmount(() => { controller?.abort(); mediaController?.abort(); clearTimeout(messageTimer); observer?.disconnect(); clearImages() })
function toast(text) { message.value = text; clearTimeout(messageTimer); messageTimer = setTimeout(() => { message.value = '' }, 5000) }
async function load() {
  controller?.abort(); mediaController?.abort(); clearImages(); previewAttempts.clear(); previewRefresh = null
  preview.value = null; closeDialog(imageDialog.value); closeDialog(copyDialog.value)
  publication.value = null; loadError.value = ''; loading.value = true; expanded.value = false; imageError.value = ''
  const request = controller = new AbortController()
  try {
    const result = await getPublicPublication(code.value, request.signal)
    if (controller !== request) return
    publication.value = { ...result.data, postBody: withoutLegacyTopics(result.data.postBody) }
    loading.value = false
    await nextTick()
    if (controller !== request || request.signal.aborted) return
    measureBody()
    observer?.disconnect()
    if (typeof ResizeObserver === 'function' && bodyElement.value) {
      observer = new ResizeObserver(measureBody)
      observer.observe(bodyElement.value)
    }
  } catch (failure) { if (controller === request && failure.name !== 'AbortError') loadError.value = failure.message }
  finally { if (controller === request) loading.value = false }
}
function measureBody() {
  const element = bodyElement.value
  if (element && element.clientWidth) longBody.value = element.scrollHeight > parseFloat(getComputedStyle(element).lineHeight) * 4 + 2
}
function displayUrl(item) {
  const current = publication.value?.images?.find(image => image.assetId === item.assetId) || item
  if (!current.previewUrl) return originalImageUrl(current)
  const value = current.previewUrl
  if (!value) return undefined
  try {
    const url = new URL(value, window.location.origin)
    return url.protocol === 'https:' || (url.protocol === 'http:' && url.origin === window.location.origin) ? url.href : undefined
  } catch { return undefined }
}
function originalImageUrl(item) {
  try { return publicAssetUrl(code.value, item.assetId, publication.value?.contentVersion) }
  catch { return undefined }
}
async function refreshPreview(item) {
  if (!item.previewUrl || previewAttempts.has(item.assetId)) { imageError.value = '有图片暂不可读取，请重新打开资料'; return }
  previewAttempts.add(item.assetId)
  const request = controller, version = publication.value?.contentVersion
  try {
    const refreshed = previewRefresh ||= getPublicPublication(code.value, request?.signal)
    const { data } = await refreshed
    if (controller !== request) return
    if (String(data.contentVersion) !== String(version)) throw new Error('资料已更新，请重新读取后取图')
    const next = data.images?.find(image => image.assetId === item.assetId)
    if (!next?.previewUrl) throw new Error('图片暂不可读取，请重新打开资料')
    publication.value = { ...publication.value, images: publication.value.images.map(image => image.assetId === item.assetId ? { ...image, previewUrl: next.previewUrl, previewExpiresInSeconds: next.previewExpiresInSeconds } : image) }
  } catch (failure) { if (controller === request && failure.name !== 'AbortError') imageError.value = failure.message }
}
function clearImages() { singleRequests.forEach(request => request.abort()); singleRequests.clear(); Object.values(imageUrls.value).forEach(url => URL.revokeObjectURL(url)); imageUrls.value = {}; imageFiles.value = {}; files.value = [] }
function safeDriveUrl(value) { try { const url = new URL(value); return url.protocol === 'https:' && url.hostname === 'pan.baidu.com' ? url.href : undefined } catch { return undefined } }
async function prepareImages() {
  if (!canBatchShare.value) return
  mediaController?.abort(); const request = mediaController = new AbortController(); const share = code.value; const version = publication.value?.contentVersion
  clearImages(); mediaError.value = ''; prepared.value = 0; preparing.value = true
  try {
    const { data } = await getPublicMaterials(share, { kind: 'IMAGES', scope: 'ALL' }, request.signal)
    if (String(data.contentVersion) !== String(version)) throw new Error('资料已更新，请重新读取后取图')
    const images = data.images || []
    if (images.reduce((sum, item) => sum + Number(item.byteSize || 0), 0) > 100 * 1024 * 1024) throw new Error('图片过大，暂无法一起保存。可以单张保存，或请管理员调整图片。')
    let bytes = 0
    const result = await mapLimited(images, 3, async (item, index) => {
      const blob = await getPublicAsset(share, item.assetId, version, request.signal)
      if (!blob.type.startsWith('image/')) throw new Error(`第${index + 1}张不是有效图片`)
      bytes += blob.size
      if (bytes > 100 * 1024 * 1024) throw new Error('图片过大，暂无法一起保存。可以单张保存，或请管理员调整图片。')
      const file = new File([blob], imageFilename(item, index), { type: blob.type })
      if (mediaController === request) { imageUrls.value[item.assetId] = URL.createObjectURL(blob); imageFiles.value[item.assetId] = file }
      return file
    }, count => { if (mediaController === request) prepared.value = count })
    if (mediaController === request) files.value = result
  } catch (failure) { if (mediaController === request && failure.name !== 'AbortError') mediaError.value = failure.message }
  finally { if (mediaController === request) preparing.value = false }
}
async function saveAll() {
  sharing.value = true
  try { await shareImages(navigator, files.value); toast('已交给系统处理，请在相册中核对全部图片') }
  catch (failure) { if (failure.name !== 'AbortError') mediaError.value = failure.message }
  finally { sharing.value = false }
}
async function saveOne(item, index) {
  const version = publication.value?.contentVersion, share = code.value
  singleRequests.get(item.assetId)?.abort()
  const request = new AbortController(); singleRequests.set(item.assetId, request)
  try {
    const file = imageFiles.value[item.assetId]
    if (file && typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) { await shareImages(navigator, [file]); toast('已交给系统处理，请在相册中核对图片'); return }
    const blob = await getPublicAsset(share, item.assetId, version, request.signal)
    if (singleRequests.get(item.assetId) !== request || request.signal.aborted) return
    if (!blob.type.startsWith('image/')) throw new Error('图片暂不可读取')
    downloadBlob(blob, imageFilename(item, index)); toast('已请求保存图片，请在系统下载或相册中查看')
  } catch (failure) { if (failure.name !== 'AbortError') toast(failure.message) }
  finally { if (singleRequests.get(item.assetId) === request) singleRequests.delete(item.assetId) }
}
function showDialog(dialog) {
  if (!dialog || dialog.open || dialog.hasAttribute('open')) return
  if (typeof dialog.showModal === 'function') dialog.showModal()
  else { dialog.setAttribute('open', ''); dialog.scrollIntoView({ block: 'center' }) }
}
function closeDialog(dialog) {
  if (typeof dialog?.close === 'function') dialog.close()
  else dialog?.removeAttribute('open')
}
function previewImage(item) { preview.value = item; showDialog(imageDialog.value) }
async function openOriginal(item) {
  // A same-origin anchor navigation would include the management cookie.
  const tab = window.open('about:blank', '_blank')
  if (!tab) return toast('请允许打开新窗口，或使用「保存这张图片」')
  tab.opener = null
  try {
    const url = originalImageUrl(item)
    if (!url) throw new Error('图片地址无效')
    const response = await fetch(url, { credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal: controller.signal })
    const type = response.headers.get('Content-Type') || ''
    if (!response.ok || !type.startsWith('image/')) throw new Error('图片暂不可读取')
    const blob = new Blob([await response.arrayBuffer()], { type })
    if (tab.closed) return
    const image = tab.document.createElement('img')
    image.alt = item.caption || '发布原图'
    image.style.maxWidth = '100%'
    image.src = tab.URL.createObjectURL(blob)
    tab.document.title = image.alt
    tab.document.body.replaceChildren(image)
  } catch (failure) {
    if (!tab.closed) tab.close()
    if (failure.name !== 'AbortError') toast(failure.message)
  }
}
async function copy(kind, label) {
  const request = controller, share = code.value, version = publication.value?.contentVersion
  try {
    const text = getPublicMaterials(share, { kind }, request?.signal).then(({ data }) => {
      if (controller !== request || request.signal.aborted || code.value !== share) throw new DOMException('资料已切换', 'AbortError')
      return currentMaterialText(data, version, kind)
    })
    try { await writeClipboardText(navigator.clipboard, text); toast(label + '已复制') }
    catch { manualCopy.value = { label, text: await text }; showDialog(copyDialog.value) }
  } catch (failure) { if (failure.name !== 'AbortError') toast(failure.message) }
}
async function copyTopic({ keyword, index }) {
  const request = controller, share = code.value, version = publication.value?.contentVersion
  try {
    const text = getPublicPublication(share, request?.signal).then(({ data }) => {
      if (controller !== request || code.value !== share) throw new Error('资料已切换，请重新选择话题关键词')
      return currentTopicKeyword(data, version, index, keyword)
    })
    try { await writeClipboardText(navigator.clipboard, text); toast('关键词已复制，请在小红书点选候选话题') }
    catch { manualCopy.value = { label: '话题关键词（不含 #）', text: await text }; showDialog(copyDialog.value) }
  } catch (failure) { if (failure.name !== 'AbortError') toast(failure.message) }
}
async function downloadProduct(item) {
  try { const blob = await getPublicAsset(code.value, item.assetId, publication.value.contentVersion); downloadBlob(blob, item.fileName || `${item.title}.pdf`); toast('已请求下载成品文件') }
  catch (failure) { toast(failure.message) }
}
</script>
<style scoped>
.publish-background{min-height:100vh;background:#e9eee8;color:#193d34;font:14px/1.6 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;padding:32px 0}.publish-phone{max-width:460px;min-height:calc(100vh - 64px);margin:auto;background:#f8f9f3;border-radius:28px;overflow:hidden}.brand{display:flex;align-items:center;padding:15px 20px;border-bottom:1px solid #e1e6dc;gap:10px}.brand>span:last-child{margin-left:auto;color:#7b877e;font-size:13px}.brand strong{font-size:17px}.brand-mark{font-size:24px;border-radius:12px 12px 12px 3px;background:#235a49;color:white;width:31px;text-align:center}.overview{position:relative;padding:17px 20px;border-bottom:1px solid #e1e6dc;margin-bottom:3px}.overview h1{font-size:17px;line-height:1.5;margin:0 65px 5px 0}.overview p{margin:0;font-size:11px;color:#7b877e}.status{position:absolute;right:20px;top:19px;font-size:11px;border-radius:20px;padding:2px 8px;background:#e5eee1}.content{padding:12px 20px 100px}h2{font-size:17px;margin:0}h2 small{font-size:12px;color:#829180;font-weight:400}h3{font-size:15px;margin:0;line-height:1.6}button{font:inherit;color:inherit;background:#fff;border:1px solid #d3dece;padding:8px 12px;border-radius:9px;cursor:pointer}button:disabled{opacity:.55;cursor:default}.primary{background:#235a49;color:#fff;border-color:#235a49}.section-head{display:flex;align-items:center;justify-content:space-between;margin:9px 0 16px;gap:8px}.section-head button{font-size:12px}.image-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px 10px}.image-preview{padding:0;width:100%;aspect-ratio:0.71;overflow:hidden;background:#fff}.image-preview img{display:block;width:100%;height:100%;object-fit:contain}.image-label{display:flex;justify-content:space-between;align-items:center;gap:3px;font-size:10px;margin-top:5px}.image-label span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.image-label button{font-size:11px;padding:4px 5px;flex-shrink:0;background:#edf2e9}.copy-card{border:1px solid #e0e6da;border-radius:16px;background:white;padding:0 16px}.copy-block{padding:14px 0}.copy-block+.copy-block{border-top:1px solid #e7ebdf}.label-row{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}.label-row>span{font-size:12px;color:#889785}.label-row button{padding:0;border:0;background:none;font-size:12px;color:#245e48}.copy-block p{white-space:pre-wrap;font-size:13px;line-height:1.65;margin:0}.post-body.collapsed{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:4;overflow:hidden}.expand{border:0;background:none;padding:6px 0 0;font-size:12px;color:#597d5a}.drive-card{background:#e8eee2;border:1px solid #d7e1ce;border-radius:16px;padding:16px;margin-top:14px}.drive{font-size:12px}.drive+.drive{border-top:1px solid #d7e1ce;margin-top:10px;padding-top:10px}.drive p{margin:8px 0}.drive a{display:block;color:#416c4c;background:#f5f7ef;padding:8px;border-radius:5px;overflow-wrap:anywhere}.products{margin-top:22px}.product{width:100%;display:flex;justify-content:space-between;text-align:left;margin-top:10px;font-size:12px;gap:15px}.product small{display:block;font-size:11px;color:#7b877e}.product>span:last-child{flex-shrink:0}.bottom-tabs{position:fixed;bottom:0;left:50%;transform:translateX(-50%);box-sizing:border-box;width:min(460px,100%);display:flex;gap:10px;border-top:1px solid #e1e6dc;background:#fafbf7;padding:12px 20px max(12px,env(safe-area-inset-bottom))}.bottom-tabs button{flex:1;font-weight:600}.bottom-tabs .active{background:#235a49;color:white}.blank{padding:60px 25px;text-align:center}.blank h1{font-size:20px}.toast{position:fixed;bottom:100px;left:50%;transform:translateX(-50%);z-index:100;background:#1d382ee8;color:#fff;border-radius:12px;padding:12px 18px;width:max-content;max-width:80%;font-size:13px}.notice{background:#fff4df;padding:10px;border-radius:10px;font-size:12px;margin-bottom:12px}.notice button{font-size:12px}.copy-dialog,.image-dialog{box-sizing:border-box;color:#193d34;border:1px solid #d7e1ce;border-radius:14px;width:min(90vw,480px);max-height:90vh;padding:18px}.copy-dialog::backdrop,.image-dialog::backdrop{background:#152c2870}.copy-dialog textarea{width:100%;box-sizing:border-box;min-height:240px;font:14px/1.5 sans-serif;margin:15px 0}.image-dialog img{display:block;width:100%;margin:10px 0}.image-dialog:not([open]),.copy-dialog:not([open]){display:none}.original-actions{display:flex;align-items:center;flex-wrap:wrap;gap:12px}.original-actions a{color:#235a49;padding:8px 4px}.original-hint{color:#576b5f;font-size:12px;margin-bottom:0}@media(max-width:500px){.publish-background{padding:0}.publish-phone{border-radius:0;min-height:100vh}.content{padding:12px 16px 100px}.brand,.overview{padding-left:16px;padding-right:16px}}@media(min-width:501px){.bottom-tabs{border-radius:16px 16px 0 0}}
</style>
