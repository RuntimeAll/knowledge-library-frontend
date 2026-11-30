export function shareCodeFromLocation(location, document) {
  return location.pathname.match(/^\/p\/([a-zA-Z0-9]{32})\/?$/)?.[1] || document.querySelector('meta[name="publication-code"]')?.content || ''
}
export async function mapLimited(items, limit, mapper, progress = () => {}) {
  const output = new Array(items.length)
  let cursor = 0, finished = 0
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++
      output[index] = await mapper(items[index], index)
      progress(++finished, items.length)
    }
  }))
  return output
}
export function imageFilename(image, index) {
  const extension = image.mimeType === 'image/jpeg' ? 'jpg' : image.mimeType === 'image/webp' ? 'webp' : 'png'
  return `${String(image.seq || index + 1).padStart(2, '0')}-发布图片.${extension}`
}
export function canShareImages(navigator, files) { return files.length > 0 && !!navigator.canShare?.({ files }) }
export async function shareImages(navigator, files) {
  if (!canShareImages(navigator, files)) throw new Error('当前浏览器不支持一次分享这些图片，请换用系统浏览器或单张保存')
  await navigator.share({ files })
}
// Invoke write during the click gesture; WebKit can resolve ClipboardItem data later.
export function writeClipboardText(clipboard, text, ClipboardItemType = globalThis.ClipboardItem) {
  if (clipboard?.write && ClipboardItemType) {
    const payload = Promise.resolve(text).then(value => new Blob([value], { type: 'text/plain' }))
    // A browser can reject the gesture before consuming the promised clipboard data.
    payload.catch(() => {})
    return clipboard.write([new ClipboardItemType({ 'text/plain': payload })])
  }
  return Promise.resolve(text).then(value => {
    if (!clipboard?.writeText) throw new Error('当前环境不支持直接复制')
    return clipboard.writeText(value)
  })
}
export function downloadBlob(blob, filename, document = window.document) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a'); link.href = url; link.download = filename
  document.body.append(link); link.click(); link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
export function withoutLegacyTopics(value) {
  if (typeof value !== 'string') return value
  const footer = '#七年级科学 #科学课件 #课堂互动 #反应时间 #制动距离 #初中科学 #教学资源 #玉米训练营'
  const trimmed = value.trimEnd()
  if (trimmed === footer) return ''
  return trimmed.endsWith(`\n${footer}`) ? trimmed.slice(0, -footer.length).trimEnd() : value
}
export function currentMaterialText(material, contentVersion, kind) {
  if (!material || String(material.contentVersion) !== String(contentVersion)) throw new Error('资料已更新，请重新读取后复制')
  return kind === 'BODY' ? withoutLegacyTopics(material.text) : material.text
}
export function formatBaidu(shares) {
  return shares.map(share => {
    const name = (share.files || []).map(file => file.remoteFileName).filter(Boolean).join('、')
    return [name ? `通过百度网盘分享的文件：${name}` : '', `链接：${share.shareUrl}`, share.extractionCode?.trim() ? `提取码：${share.extractionCode}` : ''].filter(Boolean).join('\n')
  }).join('\n\n')
}
