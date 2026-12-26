export const categories = { CHILD: '子题', PAPER: '试卷题位', RENDER: '渲染记录', PRODUCT: '成品' }
export const labels = { VERIFIED: '已核', PENDING: '待核', CONFLICT: '冲突', REJECTED: '已驳回', WITHDRAWN: '已撤回' }
export const impacts = { AFFECTED: '受影响', UNAFFECTED: '已核无影响', UNVERIFIED: '证据不足，待核' }
export const gaps = {
  METHOD_UNPROVEN: '方法未证', CONFLICT: '答案冲突', REASON_MISSING: '理由不足',
  OUT_OF_SCOPE: '超纲', DEPENDENCY_BLOCKED: '前置小问待核', EVIDENCE_MISSING: '历史证据不足',
  LIMITED: '未查全', FORBIDDEN: '无权限查看'
}
export const text = v => typeof v === 'string' && !!v.trim()
export const id = v => typeof v === 'string' && /^[1-9][0-9]{0,18}$/.test(v)
export const version = n => Number.isSafeInteger(n) && n > 0
const key = v => text(v) && /^[a-zA-Z0-9_.-]{1,64}$/.test(v)
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b)
const safe = v => typeof v === 'string' || Number.isSafeInteger(v)
export function need(ok, reason = '响应缺少可核对的记录。') {
  if (!ok) throw Object.assign(new Error(reason), { revisionError: true })
}
export function failure(e) {
  if (e?.revisionError) return e.message
  const code = e?.businessCode ?? e?.code
  if (code === 400) return '请核对请求字段、步骤及依据。'
  if (code === 403) return '无权限查看或办理本项。'
  if (code === 409) return '题版、问键、前置或业务状态已变化，请核对并重读。'
  return '本次未能核实，请稍后重试。'
}
export function reasons(items) {
  return [...new Set(items.map(code => Object.hasOwn(gaps,code) ? gaps[code] : '其他依据待核'))].join('、')
}

export function partsOf(q) {
  const v = q.questionV2
  if (!v) return []
  need((v.questionId == null || String(v.questionId) === String(q.id))
    && (v.rowVersion == null || String(v.rowVersion) === String(q.rowVersion))
    && (v.contentRevisionId == null || String(v.contentRevisionId) === String(q.contentRevisionId)), '小问题版不符，请重读原题。')
  const items = v.items ?? []
  need(Array.isArray(items) && items.every(i => key(i?.key)) && new Set(items.map(i => i.key)).size === items.length,
    '小问键缺失或重复，无法按问核对。')
  return items
}
export function numberedParts(parts, key, required) {
  if (!key) return []
  return parts.map((item,index) => ({ item, number:index + 1 }))
    .filter(({ item }) => item.key === key || required.includes(item.key))
}
export function mayReadDraft(q, username, edit) {
  return q.status === 'DRAFT' && q.contentKind === 'EXERCISE' && text(username)
    && q.createBy === username && edit === true
}
export function pinFor(q, ready, partKey, required) {
  const questionId = String(q.id), rowVersion = String(q.rowVersion), contentRevisionId = String(q.contentRevisionId)
  need(safe(q.id) && safe(q.rowVersion) && safe(q.contentRevisionId) && id(questionId) && id(contentRevisionId)
    && /^(0|[1-9][0-9]{0,18})$/.test(rowVersion), '缺少可核实的内容修订，保留原题供查阅。')
  const contentHash = ready?.contentHash
  need(ready?.questionId === questionId && ready.rowVersion === rowVersion && ready.status === q.status
    && typeof contentHash === 'string' && /^[0-9a-f]{64}$/.test(contentHash)
    && (!q.contentHash || q.contentHash === contentHash), '题版或内容已变化，请重新读取原题。')
  const parts = partsOf(q).map(i => i.key)
  const index = partKey === '' ? 0 : parts.indexOf(partKey)
  const requiresPartKeys = parts.slice(0,index).filter(k => required.includes(k))
  need(index >= 0 && required.length === requiresPartKeys.length, '小问或前置选择不符。')
  return { questionId, rowVersion, contentRevisionId, contentHash, partKey, requiresPartKeys }
}

export function checkResponse(data, pin) {
  const p = data?.pin
  need(p && ['questionId','rowVersion','contentRevisionId','contentHash'].every(k => p[k] === pin[k])
    && (p.partKey ?? '') === pin.partKey && same(p.requiresPartKeys ?? [],pin.requiresPartKeys),
  '返回题版、小问或前置与本次不符，已停用该结果。')
  need(['OK','INCOMPLETE','EMPTY','FORBIDDEN'].includes(data.status))
  need(Array.isArray(data.gaps ?? []) && (data.gaps ?? []).every(text))
}
export function solution(row) {
  need(id(row?.solutionId) && text(row.solutionKey) && version(row.solutionVersion) && Object.hasOwn(labels,row.reviewStatus))
  need(Array.isArray(row.steps) && row.steps.length && row.steps.every(step => text(step?.key) && text(step.text))
    && new Set(row.steps.map(s => s.key)).size === row.steps.length && text(row.conclusion) && (row.evidenceRef == null || text(row.evidenceRef)))
  const methods = row.methods ?? [], missing = row.gaps ?? []
  need(Array.isArray(missing) && missing.every(text) && Array.isArray(methods))
  need(methods.every(m => id(m?.methodId) && version(m.definitionVersion) && ['MAIN','AUX'].includes(m.role)
    && text(m.stepRef)), '方法定义或对应步骤无法核实。')
  const warnings = [...missing]
  if (!methods.some(m => m.role === 'MAIN') || methods.some(m => !text(m.name) || !row.steps.some(s => s.key === m.stepRef))) warnings.push('METHOD_UNPROVEN')
  if (!text(row.evidenceRef) || (row.reviewStatus === 'VERIFIED' && !text(row.reviewRef))) warnings.push('EVIDENCE_MISSING')
  const verified = row.reviewStatus === 'VERIFIED' && !warnings.length
    && methods.some(m => m.role === 'MAIN')
  return { ...row, methods, gaps: [...new Set(warnings)], strictEligible: row.strictEligible === true && verified,
    canReview: row.canReview === true }
}
export function readSolutions(data, pin) {
  checkResponse(data,pin)
  if (data.status === 'FORBIDDEN') return { status:'FORBIDDEN', gaps:[], rows:[], canEdit:false }
  const list = data.solutions ?? []
  need(Array.isArray(list) && !(data.status === 'EMPTY' && list.length) && !(data.status === 'OK' && !list.length))
  const rows = list.map(solution)
  need(['solutionKey','solutionId'].every(k => new Set(rows.map(r => r[k])).size === rows.length), '解答路径或版本重复，请重查本问。')
  const hard = (data.gaps ?? []).some(g => ['CONFLICT','DEPENDENCY_BLOCKED','LIMITED'].includes(g))
  if (hard) for (const r of rows) {
    r.strictEligible = false
    r.gaps = [...new Set([...r.gaps,...data.gaps])]
  }
  return { status:data.status, gaps:data.gaps ?? [], rows, canEdit: data.canEdit === true }
}
export function readImpact(data, pin, kind, page) {
  checkResponse(data,pin)
  need(Object.hasOwn(categories,kind) && data.kind === kind)
  if (data.status === 'FORBIDDEN') return { status:'FORBIDDEN', rows:[], gaps:[], page:1, more:false }
  const rows = data.items ?? []
  need(data.pageNum === page && data.pageSize === 20 && typeof data.hasMore === 'boolean' && Array.isArray(rows)
    && rows.length <= data.pageSize && !(data.status === 'EMPTY' && (rows.length || data.hasMore))
    && !(data.status === 'OK' && !rows.length), '影响范围或页码不符。')
  need(rows.every(row => id(row?.objectId) && (row.viaQuestionId == null || row.viaQuestionId === pin.questionId)
    && Object.hasOwn(impacts,row.status) && text(row.reason) && (row.position == null || version(row.position))))
  return { status:data.status, rows, gaps:data.gaps ?? [], page, more:data.hasMore }
}
