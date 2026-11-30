const maxInlineImageBytes = 8 * 1024 * 1024
const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const jpeg = [0xff, 0xd8, 0xff]
const svgType = 'image/svg+xml'
const inlineTypes = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', svgType])
const svgElements = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon',
  'text', 'tspan', 'title', 'desc', 'defs', 'clippath'])
const svgNamespace = 'http://www.w3.org/2000/svg'

export function rasterImageType(bytes) {
  const startsWith = signature => bytes.length >= signature.length &&
    signature.every((byte, index) => bytes[index] === byte)
  const signature = String.fromCharCode(...bytes.slice(0, 12))
  if (startsWith(png)) return 'image/png'
  if (startsWith(jpeg)) return 'image/jpeg'
  if (/^GIF8[79]a/.test(signature)) return 'image/gif'
  if (signature.startsWith('RIFF') && signature.slice(8, 12) === 'WEBP') return 'image/webp'
  return ''
}

// The server validates QUESTION_IMAGE SVGs on upload. Keep the preview on the
// same static subset and never mount the returned document into HTML or the app DOM.
export function isStaticPreviewSvg(xml) {
  if (/<!\s*(doctype|entity)\b/i.test(xml)) return false
  const root = new DOMParser().parseFromString(xml, svgType).documentElement
  if (root.localName !== 'svg' || root.namespaceURI !== svgNamespace) return false
  return [root, ...root.querySelectorAll('*')].every(element =>
    element.namespaceURI === svgNamespace && svgElements.has(element.localName.toLowerCase()) &&
    [...element.attributes].every(attribute => {
      const name = attribute.name.toLowerCase()
      return !(/^on/.test(name) || ['src', 'style', 'href', 'xlink:href'].includes(name) ||
        /url\s*\(|expression\s*\(|javascript:|data:/i.test(attribute.value))
    }))
}

export function isInlinePreviewImage(asset) {
  if (!inlineTypes.has(asset?.contentType)) return false
  const size = Number(asset.fileSize)
  return Number.isSafeInteger(size) && size > 0 && size <= maxInlineImageBytes &&
    (asset.contentType !== svgType || asset.purpose === 'QUESTION_IMAGE')
}

export async function inlinePreviewImage(blob, asset) {
  if (!isInlinePreviewImage(asset) || blob.size !== Number(asset.fileSize)) throw new Error('题图大小或类型不受支持')
  const rasterType = rasterImageType(new Uint8Array(await blob.slice(0, 12).arrayBuffer()))
  const valid = asset.contentType === svgType
    ? !rasterType && isStaticPreviewSvg(await blob.text())
    : rasterType === asset.contentType
  if (!valid) throw new Error('题图字节与声明类型不符')
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(new Blob([blob], { type: asset.contentType }))
  })
}

export function legacyPreviewImage(preview) {
  if (!inlineTypes.has(preview?.contentType)) throw new Error('题图预览类型不受支持')
  const url = new URL(preview.url)
  if (!['https:', 'http:'].includes(url.protocol)) throw new Error('题图预览链接无效')
  return url.href
}
