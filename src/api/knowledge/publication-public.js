// This module intentionally does not import the authenticated request client or user store.
const segment = value => encodeURIComponent(String(value))
export const publicApiPrefix = () => import.meta.env?.DEV ? (import.meta.env.VITE_APP_BASE_API || '') : ''
export function materialLinkPath(value) {
  return typeof value === 'string' && /^\/public\/publications\/material-links\/[1-9]\d*\/[1-9]\d*\/[a-f0-9]{64}$/.test(value)
    ? value : ''
}
function sharePath(code) {
  if (!/^[a-zA-Z0-9]{32}$/.test(code || '')) throw new Error('分享地址不完整或无效')
  return `/public/publications/${segment(code)}`
}
async function publicJson(path, params, signal) {
  const query = new URLSearchParams(Object.entries(params || {}).filter(([, value]) => value != null)).toString()
  const response = await fetch(`${publicApiPrefix()}${path}${query ? `?${query}` : ''}`, { credentials: 'omit', cache: 'no-store', signal, headers: { Accept: 'application/json' } })
  const result = await response.json().catch(() => null)
  if (!response.ok || result?.code !== 200) throw Object.assign(new Error(result?.msg || '资料暂不可读取，请稍后重试'), { code: result?.data?.errorCode, status: response.status })
  return result
}
export function getPublicPublication(code, signal) {
  const link = materialLinkPath(code)
  return publicJson(link ? `${link}/view` : sharePath(code), null, signal)
}
export const getPublicMaterials = (code, params, signal) =>
  publicJson(`${materialLinkPath(code) || sharePath(code)}/materials`, params, signal)
export const getPublicRelations = (code, params, signal) => publicJson(`${sharePath(code)}/relations`, params, signal)
export function publicAssetUrl(code, assetId, version) {
  if (!/^[1-9]\d*$/.test(String(assetId)) || !/^\d+$/.test(String(version))) throw new Error('文件编号或版本无效')
  const link = materialLinkPath(code)
  return link ? `${publicApiPrefix()}${link}/assets/${segment(assetId)}`
    : `${publicApiPrefix()}${sharePath(code)}/assets/${segment(assetId)}/content?contentVersion=${segment(version)}`
}
export async function getPublicAsset(code, assetId, version, signal) {
  const response = await fetch(publicAssetUrl(code, assetId, version), { credentials: 'omit', cache: 'no-store', signal })
  if (!response.ok || response.headers.get('Content-Type')?.includes('json')) {
    const result = await response.json().catch(() => null)
    throw new Error(result?.msg || '文件暂不可读取，请重新打开资料')
  }
  return response.blob()
}
