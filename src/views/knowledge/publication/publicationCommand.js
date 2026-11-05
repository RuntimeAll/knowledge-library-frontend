import { withoutLegacyTopics } from '../../../publication/media.js'
import { validateTopicKeywords } from '../../../publication/topics.js'
const pick = (value, keys) => Object.fromEntries(keys.map(key => [key, value[key] ?? null]))
export function publicationInput(form) {
  return {
    ...pick(form, ['title', 'postTitle', 'postBody', 'listingDescription', 'remark']),
    postBody: withoutLegacyTopics(form.postBody),
    topicKeywords: [...(form.topicKeywords || [])],
    products: form.products.map(product => ({
      ...pick(product, ['productId', 'sortOrder', 'questionListStatus', 'expectedQuestionCount', 'evidenceAssetId', 'note']),
      questions: product.questions.map(question => pick(question, ['seq', 'questionId', 'observedQuestionVersion', 'observedContentHash', 'itemLocator', 'answerAvailability', 'answerEvidenceNote']))
    })),
    referenceSources: form.referenceSources.map(item => pick(item, ['sourceId', 'sortOrder', 'note'])),
    images: form.images.map(item => pick(item, ['assetId', 'sortOrder', 'caption'])),
    baiduShares: form.baiduShares.map(share => ({ ...pick(share, ['shareUrl', 'extractionCode', 'remoteShareId', 'sortOrder']), files: share.files.map(file => pick(file, ['productId', 'remoteFileId', 'remotePath', 'remoteFileName', 'remoteFileSize', 'mappingStatus', 'verificationNote'])) }))
  }
}
export function validatePublication(form) {
  if (!form.title?.trim()) throw new Error('请填写资料名称')
  validateTopicKeywords(form.topicKeywords || [])
  if (form.images.some(item => !/^[1-9]\d*$/.test(String(item.assetId)))) throw new Error('请填写有效的图片资产编号，或移除空行')
  const products = new Set(form.products.map(item => String(item.productId)))
  for (const share of form.baiduShares) {
    let url
    try { url = new URL(share.shareUrl) } catch { throw new Error('请填写有效的百度网盘分享地址') }
    if (url.protocol !== 'https:' || url.hostname !== 'pan.baidu.com') throw new Error('网盘分享地址须为 https://pan.baidu.com/...')
    if (share.files.some(file => !products.has(String(file.productId)) || !file.remoteFileName?.trim())) throw new Error('每个网盘文件需填写文件名，并对应本资料中的成品')
    if (share.files.some(file => file.remoteFileSize != null && !/^\d+$/.test(String(file.remoteFileSize)))) throw new Error('文件字节数须为非负整数；未知请留空')
  }
}
