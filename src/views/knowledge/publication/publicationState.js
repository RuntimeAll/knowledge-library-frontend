import { withoutLegacyTopics } from '../../../publication/media.js'
export const publicationStates = { PREPARING: '准备中', ON_SALE: '已发售', DELETED: '已删除' }
export const shareStates = { NOT_CREATED: '未生成', BUILDING: '生成中', READY: '可取用', FAILED: '生成失败', DISABLED: '已停用' }
export const operationStates = { PENDING: '处理中', SUCCEEDED: '已完成', FAILED: '未完成', UNCERTAIN: '待核对' }
export const checkStates = { RUNNING: '检查中', PASSED: '通过', BLOCKED: '有待补项', ERROR: '检查失败' }
export const answerStates = { UNKNOWN: '尚未说明', PROVIDED: '原资料已有答案', NOT_PROVIDED: '确实无答案' }
export function blankPublication() {
  return { title: '', postTitle: null, postBody: null, listingDescription: null, remark: null, topicKeywords: [], products: [], referenceSources: [], images: [], baiduShares: [] }
}
export function editablePublication(detail) {
  const source = detail.publication || detail
  const result = blankPublication()
  Object.keys(result).forEach(key => { if (source[key] !== undefined) result[key] = JSON.parse(JSON.stringify(source[key])) })
  const productNames = new Map((detail.relationsSummary?.items || [])
    .filter(item => item.objectType === 'PRODUCT').map(item => [String(item.objectId), item.name]))
  for (const product of result.products) product.title ||= productNames.get(String(product.productId))
  result.postBody = withoutLegacyTopics(result.postBody)
  result.topicKeywords ||= []
  return result
}
export function operationKey(action) { return `publication-${action}-${crypto.randomUUID()}` }
export function commandVersions(detail) { return { expectedRowVersion: String(detail.rowVersion), contentVersion: String(detail.contentVersion) } }
export function isUnsettled(receipt) { return ['PENDING', 'UNCERTAIN'].includes(receipt?.status) }
export function commandIsUnsettled(action, result) {
  if (action === 'check') return result?.status === 'RUNNING'
  if (action === 'reconcile') return false
  return isUnsettled(result?.sale || result)
}
export function ordered(items) { return items.map((item, index) => ({ ...item, sortOrder: index + 1 })) }
export function moveItem(items, index, offset) {
  const next = index + offset
  if (next < 0 || next >= items.length) return items
  const copy = [...items]; [copy[index], copy[next]] = [copy[next], copy[index]]
  return copy
}
export function pendingStorageKey(actor, id) { return `knowledge.publication.pending:${actor}:${id || 'new'}` }
export function readPending(storage, key) {
  try { const value = JSON.parse(storage.getItem(key)); return value?.action && value?.payload?.operationKey ? value : null } catch { return null }
}
export function savePending(storage, key, value) {
  if (value) storage.setItem(key, JSON.stringify(value))
  else storage.removeItem(key)
}

export function isCurrentPassedCheck(detail, check) { return check?.status === 'PASSED' && String(check.contentVersion) === String(detail?.contentVersion) }

export function saleConfirmation(detail, check) {
  const text = ['请确认已核对成品原件、发布图文和文件交付依据。']
  if (check.questionCount > 0) {
    text.push('请核对已关联题单。符合批准条件的关联草稿将在发售时批准，已有有效批准可复用。')
  }
  if (check.items?.some(item => item.publicationOnly === true)) {
    text.push('本次仅随成品发售的题目仍为草稿。')
  }
  if (check.notices?.some(notice => notice.code === 'QUESTION_LIST_NOT_LINKED')) {
    text.push('已核对 PDF 实际题位，题库关联待补。')
  }
  text.push(detail.deliveryMode === 'OSS_DOWNLOAD' ? '发售后生成 OSS 下载发布包。' : '发售后生成公开分享链接。')
  return text.join('')
}

export function canDownloadPublication(record) {
  return !!record?.id && record.deliveryMode === 'OSS_DOWNLOAD' && record.status === 'ON_SALE' && record.shareState === 'READY'
}
export function checkedDownload(data) {
  let url
  try { url = new URL(data?.url) } catch { throw new Error('下载链接无效，请重试') }
  if (url.protocol !== 'https:' || !Number.isInteger(data.expiresInSeconds) || data.expiresInSeconds <= 0) throw new Error('下载链接无效，请重试')
  return data
}
