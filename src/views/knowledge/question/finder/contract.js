const id = value => typeof value === 'string' && /^[1-9]\d*$/.test(value)
const key = value => typeof value === 'string' && /^[\w.-]{1,64}$/.test(value)
const part = value => value ?? ''
const digest = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const text = value => typeof value === 'string' && value.trim().length > 0
function requireData(ok, message = '数据不完整，请重新找题。') {
  if (!ok) throw new Error(message)
}
export function routeFilters(route) {
  const filters = {}
  const known = ['find', 'kpId', 'outlineId', 'outlineNodeId', 'view']
  requireData(Object.keys(route).every(k => known.includes(k)), '链接含本次查题不支持的条件。请返回题库确认范围。')
  for (const field of ['kpId', 'outlineId', 'outlineNodeId']) {
    if (route[field] != null) requireData(id(route[field]), '原考点或章节无效，请返回题库确认。')
  }
  if (route.kpId) filters.knowledgePointIds = [route.kpId]
  if (route.outlineId) filters.outlineId = route.outlineId
  if (route.outlineNodeId) filters.chapterNodeId = route.outlineNodeId
  return filters
}
// The directory has its own curriculum scope. Never pass it on as a question filter.
export function methodScope({ outlineId, chapterNodeId, textbookVersion, grade, term, learned }) {
  const fields = outlineId ? { outlineId, chapterNodeId } : { textbookVersion, grade, term }
  const filters = Object.fromEntries(Object.entries(fields).filter(([, value]) => value))
  if (Object.keys(filters).length) filters.scope = learned ? 'LEARNED' : 'EXACT'
  return filters
}
export function methodLookup(subject, keyword, canEdit, filters) {
  // Scoped listings contain verified placements only. REVIEW is supported for keyword lookups alone.
  return { ...filters, subject, ...(keyword ? { keyword } : {}), ...(canEdit && !filters.scope ? { view: 'REVIEW' } : {}) }
}
export function methodChoices(result, subject, scoped) {
  requireData(Array.isArray(result))
  for (const method of result) {
    requireData(method?.subject === subject && text(method.methodCode))
    const placements = method.outlineBindings ?? []
    requireData(Array.isArray(placements) && placements.every(p =>
      p?.subject === subject && id(p.outlineId) && id(p.nodeId)))
    if (scoped) requireData(placements.length && method.status === 'ACTIVE' && method.reviewStatus === 'VERIFIED')
  }
  return result
}
export function buildQuery(route, form, adjustment = {}) {
  const filters = routeFilters(route)
  const body = { text: form.text.trim(), filters }
  if (form.method) {
    requireData(form.subject && form.method.subject === form.subject && form.method.status === 'ACTIVE'
      && form.method.reviewStatus === 'VERIFIED' && /^[A-Z][A-Z0-9_]{0,63}$/.test(form.method.methodCode), '解法或学科已变化，请重选。')
    filters.methodCode = form.method.methodCode
    if (!body.text) body.text = filters.methodCode
  }
  requireData(body.text, '请先输入老师原话。')
  if (form.subject) filters.subject = form.subject
  if (form.scopeKey?.trim()) body.scopeKey = form.scopeKey.trim()
  if (form.anchor && Object.values(form.anchor).some(Boolean)) {
    const { questionId, rowVersion, contentRevisionId, partKey } = form.anchor
    requireData(id(questionId) && version(rowVersion) && (!contentRevisionId || id(contentRevisionId))
      && (!partKey || (key(partKey) && id(contentRevisionId))), '请核对参考题号、行版本和小问对应的修订号。')
    body.anchor = { questionId, rowVersion }
    if (contentRevisionId) body.anchor.contentRevisionId = contentRevisionId
    if (partKey) body.anchor.partKey = partKey
  }
  if (adjustment.limit != null) {
    requireData(Number.isInteger(adjustment.limit) && adjustment.limit >= 1 && adjustment.limit <= 30, '每次找 1 至 30 道题。')
    body.limit = adjustment.limit
  }
  if (adjustment.aliasTarget) {
    requireData(filters.subject && /^(KP|METHOD):[1-9]\d*$/.test(adjustment.aliasTarget), '请先选定学科，再核对别名对象。')
    body.aliasTarget = adjustment.aliasTarget
  }
  if (adjustment.overrides) body.overrides = { ...adjustment.overrides }
  return body
}

const version = value => typeof value === 'string' && /^(0|[1-9]\d*)$/.test(value)
function dependencies(row) {
  const deps = row.requiresPartKeys ?? []
  requireData(Array.isArray(deps) && deps.every(key) && new Set(deps).size === deps.length
    && !deps.includes(row.partKey) && (!deps.length || row.partKey), '前置小问无法核实。')
  return deps
}
export function locator(row) {
  requireData(id(row.questionId) && version(row.rowVersion) && digest(row.readinessContentHash)
    && (row.contentRevisionId == null || id(row.contentRevisionId))
    && (!part(row.partKey) || (key(row.partKey) && id(row.contentRevisionId))), '待核对当前题版和小问。')
  return {
    questionId: row.questionId, rowVersion: row.rowVersion, contentHash: row.readinessContentHash,
    ...(row.contentRevisionId ? { contentRevisionId: row.contentRevisionId } : {}),
    ...(row.partKey ? { partKey: row.partKey } : {}), requiresPartKeys: dependencies(row)
  }
}

export function rowKey(row) {
  return [row.questionId, row.contentRevisionId, row.partKey].join('/')
}
function proof(row) {
  const solutions = row.solutions ?? []
  requireData(Array.isArray(solutions))
  return solutions.map(s => {
    requireData(text(s.solutionKey) && id(String(s.version)) && Array.isArray(s.methodEvidence)
      && s.methodEvidence.length > 0, '同问解法证据待核。')
    return [s.solutionKey, String(s.version), s.methodEvidence.map(m => {
      requireData(id(m.methodId) && text(m.name) && ['MAIN', 'AUX'].includes(m.role)
        && id(String(m.definitionVersion)), '解法角色或定义版本待核。')
      return [m.methodId, String(m.definitionVersion), m.role, m.stepRef, m.code, m.name]
    })]
  })
}
const methodRules = new Set(['PAIR', 'COMMON_LINE', 'RULER', 'EQUATION', 'TRANSFER', 'CHECK', 'TWO_SOLUTIONS', 'METHOD_CODE', 'METHOD_ALIAS'])
function needProof(conditions, row) {
  const methods = proof(row)
  const hard = conditions.filter(c => methodRules.has(c.key) && ['must', 'exclude'].includes(c.mode))
  if (!hard.length) return
  requireData(methods.length, '指定讲法缺少本问的完整证据。')
  const keys = new Set(methods.map(([name]) => name))
  requireData(keys.size === methods.length, '同一讲法存在重复或冲突版本。')
  if (hard.some(c => c.key === 'TWO_SOLUTIONS' && c.mode === 'must'))
    requireData(keys.size >= 2, '未找到两份不同的同问解答。')
}

export function normalize(data) {
  const fields = ['results', 'pending', 'near', 'conditions', 'choices', 'gaps']
  requireData(data && fields.every(k => data[k] == null || Array.isArray(data[k])))
  const reply = { ...data }
  for (const field of fields) reply[field] = [...(data[field] || [])]
  requireData(reply.conditions.every(c => text(c.key) && text(c.label) && ['must', 'prefer', 'exclude', 'off'].includes(c.mode)))
  const rows = []
  const ids = new Set()
  for (const group of ['results', 'pending', 'near']) {
    for (const row of reply[group]) {
      if (row?.status !== 'READY' || !id(row.questionId)) continue
      let kind = group
      let reason = row.reason
      if (kind === 'results') {
        try {
          requireData(!reply.clarification && row.usable === true, '使用资格待核。')
          locator(row)
          needProof(reply.conditions, row)
          ids.add(row.questionId)
        } catch (e) {
          kind = 'pending'
          reason = e.message
        }
      }
      rows.push({ ...row, kind, reason })
    }
  }
  const requested = reply.requested ?? 1
  requireData(Number.isInteger(requested) && requested >= 1 && requested <= 30)
  return { ...reply, rows, requested, count: ids.size, gap: Math.max(0, requested - ids.size) }
}

function coversSelected(selected, detail) {
  const offered = detail.solutions ?? []
  if (!Array.isArray(offered)) return false
  return proof(selected).every(entry => {
    const matches = offered.filter(s => s.solutionKey === entry[0] && String(s.version) === entry[1])
    return matches.length === 1 && same(entry, proof({ solutions: matches })[0])
  })
}
export function verifyDetail(row, detail) {
  const request = locator(row)
  requireData(row.kind === 'results' && row.status === 'READY' && row.usable === true && detail?.usable === true
    && detail.questionId === request.questionId && detail.rowVersion === request.rowVersion
    && part(detail.contentRevisionId) === part(request.contentRevisionId) && detail.contentHash === request.contentHash
    && part(detail.partKey) === part(request.partKey) && same(dependencies(detail), request.requiresPartKeys)
    && coversSelected(row, detail), '当前题版、小问或解法已变化，请重新找题。')
  requireData((!request.partKey || text(detail.partHtml)) && (request.partKey || text(detail.stemHtml))
    && (!request.requiresPartKeys.length || text(detail.stemHtml)), '缺少必要的题面或前置材料。')
  const assets = detail.assetIds ?? []
  requireData(Array.isArray(assets) && assets.every(id), '题图编号待核。')
  return { ...detail, assetIds: assets, solutions: row.solutions || [] }
}

export async function verifyPick({ row, detail, query, find, read, current }) {
  const valid = () => requireData(current(), '身份或条件已变化，请重新查题。')
  valid()
  const fresh = normalize(await find(query))
  valid()
  const match = fresh.rows.find(item => item.kind === 'results' && rowKey(item) === rowKey(row))
  requireData(match && same(locator(row), locator(match)) && same(proof(row), proof(match)), '本问已不在当前符合项中，请重新找题。')
  const check = verifyDetail(match, await read(locator(match)))
  valid()
  requireData(same(check.assetIds, detail.assetIds) && check.stemHtml === detail.stemHtml
    && check.partHtml === detail.partHtml, '题面或材料已变化，请重新核对。')
  return locator(match)
}

export function restorePicks(value) {
  if (!Array.isArray(value)) return []
  return value.flatMap(p => {
    try { return [locator({ ...p, readinessContentHash: p.contentHash })] }
    catch { return [] }
  })
}
export function pickKey(owner, filters) {
  requireData(id(owner))
  return 'knowledge:finder:1:' + owner + ':' + JSON.stringify(filters)
}
export function withPick(picks, next) {
  const old = picks.find(p => p.questionId === next.questionId && part(p.partKey) === part(next.partKey))
  requireData(!old || same(old, next), '已暂存另一题版或前置范围，请先移除旧项。')
  return old ? picks : [...picks, next]
}
