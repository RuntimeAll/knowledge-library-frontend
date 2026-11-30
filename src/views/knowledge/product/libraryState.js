export const fileRoles = [
  { value: 'MAIN', label: '题目／主内容' },
  { value: 'ANSWER_INLINE', label: '解析卷' },
  { value: 'ANSWER_ONLY', label: '独立答案页' },
  { value: 'SOURCE', label: '可编辑源稿' },
  { value: 'ATTACHMENT', label: '配套附件' }
]
const queryFields = ['title', 'subject', 'resourceType', 'textbookVersion', 'grade', 'term', 'outlineId', 'outlineNodeId', 'kpId', 'containsRole']
export function canonicalResourceType(value) {
  return ({ WORKBOOK: 'WORKSHEET', QUESTION_COLLECTION: 'WORKSHEET', UNKNOWN: 'OTHER', HANDOUT: 'OTHER', ANSWER_EXPLANATION: 'OTHER', LESSON_PLAN: 'TEACHING_PLAN' })[value] || value
}
export function normalizeResourceOptions(rows = []) {
  return rows.map(row => ({ value: row.value, label: row.label, ...(row.children?.length ? { children: normalizeResourceOptions(row.children) } : {}) }))
}
export const newLibraryQuery = () => ({ pageNum: 1, pageSize: 20, title: '' })
export function libraryQuery(value) {
  return Object.fromEntries([['pageNum', value.pageNum || 1], ['pageSize', Math.min(100, value.pageSize || 20)],
    ...queryFields.filter(key => value[key] !== undefined && value[key] !== null && value[key] !== '').map(key => [key, value[key]])])
}
export const roleLabel = role => fileRoles.find(item => item.value === role)?.label || '配套内容'
export const isAnswerRole = role => ['ANSWER_INLINE', 'ANSWER_ONLY'].includes(role)
export function fileGroups(files = []) {
  const main = files.filter(file => file.role === 'MAIN').map(file => {
    const answers = files.filter(answer => isAnswerRole(answer.role) && answer.answerForId === file.id)
    const representative = (!file.available && answers.find(answer => answer.role === 'ANSWER_INLINE' && answer.available)) || file
    return { file, representative, answers: answers.filter(answer => answer.id !== representative.id) }
  })
  return { main, other: files.filter(file => !isAnswerRole(file.role) && file.role !== 'MAIN') }
}
export function fileKind(file) {
  const type = file?.contentType || '', name = file?.fileName || ''
  if (/pdf/i.test(type) || /\.pdf$/i.test(name)) return 'pdf'
  if (/html/i.test(type) || /\.html?$/i.test(name)) return 'html'
  if (/^image\//i.test(type) || /\.(png|jpe?g|webp|gif)$/i.test(name)) return 'image'
  if (/^video\//i.test(type) || /\.(mp4|webm)$/i.test(name)) return 'video'
  return 'download'
}
export function formatSize(size) {
  if (size == null) return '—'
  return size > 1048576 ? `${(size / 1048576).toFixed(2)} MB` : `${Math.ceil(size / 1024)} KB`
}
export function libraryCommand(previous, payload, makeKey = () => crypto.randomUUID()) {
  const input = JSON.stringify(payload)
  if (previous?.input === input && previous.payload?.operationKey) return previous
  return { input, payload: { ...payload, operationKey: `library-${makeKey()}` } }
}
export function pendingKey(actor, action, workId) {
  return `knowledge:product-library:${encodeURIComponent(String(actor))}:${action}:${encodeURIComponent(String(workId))}`
}
export function readPending(storage, key) {
  try { return JSON.parse(storage.getItem(key) || 'null') } catch { return null }
}
export function registrationPayload(work, files, note) {
  const main = files.filter(file => file.role === 'MAIN')
  if (main.length !== 1) throw new Error('一份成品必须保留一份题目／主内容')
  const ids = files.map(file => String(file.productId))
  if (new Set(ids).size !== ids.length) throw new Error('同一个文件不能重复挂接')
  return { workId: String(work.id), expectedRowVersion: String(work.rowVersion), mainProductId: String(main[0].productId),
    files: files.map(file => ({ productId: String(file.productId), role: file.role, ...(file.pageCount ? { pageCount: file.pageCount } : {}) })), note: note || '' }
}
export function relationPayload(work, other, type, note) {
  if (!other?.id || String(other.id) === String(work.id)) throw new Error('请选择另一份主成品')
  if (type === 'DERIVED' && !other.currentVersionId) throw new Error('所选原成品没有可引用的当前版本')
  return { workId: String(other.id), expectedRowVersion: String(work.rowVersion), type,
    ...(type === 'DERIVED' ? { baseVersionId: String(other.currentVersionId) } : {}), note: note || '' }
}
