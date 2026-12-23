<template>
  <iframe
    ref="preview"
    :srcdoc="documentHtml"
    :sandbox="adaptive ? 'allow-same-origin' : ''"
    referrerpolicy="no-referrer"
    class="html-preview"
    :class="{ compact, adaptive }"
    :style="adaptive ? { height: previewHeight + 'px' } : undefined"
    @load="observePreview"
    title="题目只读预览"
  />
</template>
<script setup>
import renderMathInElement from 'katex/contrib/auto-render'
import katex from 'katex'
import katexCss from 'katex/dist/katex.min.css?inline'
import { getAssetBlob, knowledgeRequest } from '@/api/knowledge'
import { inlinePreviewImage, isInlinePreviewImage, legacyPreviewImage } from './previewImage.js'
import { questionLayoutCss, cleanPreviewAttributes, alignPreviewSubquestions } from './questionLayout'
const props = defineProps({
  html: { type: String, default: '' },
  answer: { type: Boolean, default: false },
  compact: { type: Boolean, default: false },
  adaptive: { type: Boolean, default: false },
  alignSubquestions: { type: Boolean, default: false },
  fitImageOption: { type: Boolean, default: false },
  layoutMode: { type: String, default: 'PLAIN' },
  paginationMode: { type: String, default: 'FLOW' }
})
const resolvedHtml = ref('')
const emit = defineEmits(['preview-state'])
const preview = ref(null)
const previewHeight = ref(48)
let generation = 0, observer
onBeforeUnmount(() => {
  generation++
  observer?.disconnect()
})

function observePreview() {
  observer?.disconnect()
  if (!props.adaptive) return
  const body = preview.value?.contentDocument?.body
  if (!body) return

  const resize = () => {
    const height = Math.ceil(body.getBoundingClientRect().height)
    previewHeight.value = Math.max(48, height + 2)
  }
  // The iframe remains sandboxed with scripts disabled. Same-origin access
  // only lets the parent measure the rendered, sanitized body.
  resize()
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(resize)
    observer.observe(body)
  }
}

async function boundImageUrl(id) {
  if (!/^[1-9]\d{0,18}$/.test(id || '')) throw new Error('题图编号无效')
  const assetPath = '/asset/' + id
  const { data: asset } = await knowledgeRequest(assetPath)
  if (isInlinePreviewImage(asset)) {
    let blob
    try {
      blob = await getAssetBlob(id)
    } catch {
      // Older roles may read signed previews without the separate download grant.
    }
    if (blob && !blob.type.includes('json')) return inlinePreviewImage(blob, asset)
  }
  const { data: preview } = await knowledgeRequest(assetPath + '/preview')
  return legacyPreviewImage(preview)
}

watch(() => props.html, async html => {
  const ticket = ++generation
  emit('preview-state', 'loading')
  let failed = false
  resolvedHtml.value = ''
  const template = document.createElement('template')
  template.innerHTML = html || ''
  const requests = new Map()
  await Promise.all([...template.content.querySelectorAll('img[data-asset-id],img[src^="kb-asset:"]')].map(async image => {
    const id = image.dataset.assetId || image.getAttribute('src')?.slice(9)
    if (!requests.has(id)) requests.set(id, boundImageUrl(id))
    try {
      image.setAttribute('src', await requests.get(id))
    } catch {
      failed = true
      image.removeAttribute('src')
      image.setAttribute('alt', '题图暂不可读取，请检查资产状态')
    }
  }))
  if (ticket === generation) {
    resolvedHtml.value = template.innerHTML
    emit('preview-state', failed ? 'failed' : 'ready')
  }
}, { immediate: true })
const documentHtml = computed(() => {
  const template = document.createElement('template')
  // Parse inertly; images and markup are mounted solely in the sandboxed iframe.
  template.innerHTML = resolvedHtml.value || '<p>暂无内容</p>'
  const container = template.content
  container
    .querySelectorAll('script,iframe,object,embed,form,meta,base,style,link,foreignObject,animate,animateTransform,set,video,audio,source,input,textarea,button,select')
    .forEach((node) => node.remove())
  cleanPreviewAttributes(container)
  if (props.alignSubquestions) alignPreviewSubquestions(container)
  container.querySelectorAll('[data-latex]').forEach((node) => {
    katex.render(node.dataset.latex || '', node, {
      throwOnError: false,
      displayMode: node.dataset.display === 'block'
    })
  })
  renderMathInElement(container, {
    delimiters: [
      { left: '$$', right: '$$', display: true },
      { left: '\\[', right: '\\]', display: true },
      { left: '\\(', right: '\\)', display: false },
      { left: '$', right: '$', display: false }
    ],
    throwOnError: false
  })
  const imageOnly = props.fitImageOption && !container.textContent.trim() && container.querySelectorAll('img').length === 1
  const optionHeight = props.adaptive ? '132px' : 'calc(100vh - 16px)'
  const optionCss = imageOnly
    ? 'body{padding:8px}article p,article figure{margin:0}article img{display:block;margin:0 auto;width:auto;height:auto;max-height:' + optionHeight + ';object-fit:contain}'
    : ''
  const adaptiveCss = props.adaptive
    ? 'body{padding:8px 12px;display:flow-root}article{min-width:0;display:flow-root}p{margin:.4em 0}table{display:block;width:fit-content;overflow-x:auto}img,svg{vertical-align:middle}'
    : ''
  const layoutMode = ['PLAIN', 'STRUCTURED'].includes(props.layoutMode) ? props.layoutMode : 'PLAIN'
  const paginationMode = ['FLOW', 'KEEP_TOGETHER', 'ALLOW_SPLIT'].includes(props.paginationMode) ? props.paginationMode : 'FLOW'
  return `<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="script-src 'none'; object-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'"><style>${katexCss} body{font:16px/1.7 Arial,'Microsoft YaHei',sans-serif;color:${props.answer ? '#d03030' : '#222'};padding:16px;margin:0;overflow-wrap:anywhere}img,svg{max-width:100%;height:auto}table{border-collapse:collapse;max-width:100%}td,th{border:1px solid #aaa;padding:6px}pre{white-space:pre-wrap}${questionLayoutCss}${adaptiveCss}${optionCss}</style></head><body><article data-layout-mode="${layoutMode}" data-pagination-mode="${paginationMode}">${template.innerHTML}</article></body></html>`
})
</script>
<style scoped>
.html-preview {
  width: 100%;
  min-height: 300px;
  border: 1px solid #e4e7ed;
  background: #fff;
  border-radius: 4px;
}
.html-preview.compact {
  min-height: 145px;
}
.html-preview.adaptive {
  display: block;
  box-sizing: border-box;
  min-height: 48px;
}
</style>
