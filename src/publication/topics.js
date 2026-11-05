// These bounds protect the publication input; they are not platform topic limits.
export const topicKeywordLimits = Object.freeze({ count: 20, length: 80 })

export function validateTopicKeywords(keywords = []) {
  if (!Array.isArray(keywords)) throw new Error('话题关键词须为独立列表')
  if (keywords.length > topicKeywordLimits.count) throw new Error(`话题关键词最多保存 ${topicKeywordLimits.count} 条`)
  const seen = new Set()
  for (const keyword of keywords) {
    if (typeof keyword !== 'string' || !keyword.trim()) throw new Error('请填写话题关键词，或移除空行')
    if (keyword !== keyword.trim()) throw new Error('请去掉话题关键词首尾空白')
    if (keyword.length > topicKeywordLimits.length) throw new Error(`每条话题关键词最多 ${topicKeywordLimits.length} 个字符`)
    if (/[#＃\r\n\u0085\u2028\u2029]/u.test(keyword)) throw new Error('话题关键词只填文字，不含 # 或换行')
    if (seen.has(keyword)) throw new Error('话题关键词不能重复')
    seen.add(keyword)
  }
}

export function currentTopicKeyword(publication, version, index, keyword) {
  if (String(publication.contentVersion) !== String(version) || publication.topicKeywords?.[index] !== keyword) throw new Error('资料已更新，请重新读取后复制话题关键词')
  validateTopicKeywords([keyword])
  return keyword
}
