import { checkResponse, id, need, solution, text, version } from './contract.js'

const reference = value => text(value) && value.trim().length <= 512 && !value.trim().startsWith('/')
  && !value.includes('://') && !value.includes('..') && /^[\p{L}0-9_.:#/@-]+$/u.test(value.trim())
const equal = (x,y) => JSON.stringify(x) === JSON.stringify(y)
const proof = methods => methods.map(m => [m.methodId,m.definitionVersion,m.role,m.stepRef])
const ordered = methods => methods.every((m,i) => m.seq === i + 1)
const lines = steps => steps.map(s => [s.key,s.text])
export const outcomes = { VERIFIED:'核实通过', CONFLICT:'有冲突', REJECTED:'驳回', WITHDRAWN:'撤回复核' }
export const nextRole = methods => methods.some(m => m.role === 'MAIN') ? 'AUX' : 'MAIN'
export function methodsFor(raw,subject) {
  need(Array.isArray(raw))
  return raw.filter(m => m?.subject === subject && id(m.methodId) && version(m.definitionVersion) && text(m.name)
    && m.status === 'ACTIVE' && m.reviewStatus === 'VERIFIED')
}
export function allowedDecisions(row) {
  if (row?.canReview !== true) return []
  if (row.reviewStatus === 'VERIFIED') return ['WITHDRAWN']
  if (row.reviewStatus !== 'PENDING') return []
  const ready = !row.gaps.length && row.methods.some(m => m.role === 'MAIN')
  return ready ? ['VERIFIED','CONFLICT','REJECTED'] : ['CONFLICT','REJECTED']
}
export function saveBody(pin, draft, rows) {
  const original = rows.find(r => r.solutionKey === draft.solutionKey)
  need((original?.solutionVersion ?? 0) === draft.expectedSolutionVersion, '当前讲法版本已变化，请重新核对。')
  const steps = draft.steps.split('\n').map(s => s.trim()).filter(Boolean)
    .map((value, index) => ({ key:'s' + (index + 1),text:value }))
  need(steps.length && steps.length <= 64 && text(draft.conclusion), '请填写结论和 1 至 64 个步骤。')
  need(reference(draft.evidenceRef), '请使用求解回执编号，不能填写路径、网址或带空格的说明。')
  const methods = draft.methods.map(({methodId,definitionVersion,role,stepRef}) => ({methodId,definitionVersion,role,stepRef}))
  need(methods.every(m => id(m.methodId) && version(m.definitionVersion) && ['MAIN','AUX'].includes(m.role)
    && steps.some(step => step.key === m.stepRef)), '请重新检查已有方法绑定的步骤。')
  need(methods.length <= 32 && new Set(methods.map(m => m.methodId + '/' + m.stepRef)).size === methods.length,
    '每步不可重复关联同一方法，整份解答最多关联 32 项。')
  return { pin, solutionKey:draft.solutionKey, expectedSolutionVersion:draft.expectedSolutionVersion,
    steps, conclusion:draft.conclusion.trim(), evidenceRef:draft.evidenceRef.trim(), methods, gaps:[...draft.gaps] }
}
export function reviewBody(pin,row,decision,reviewRef) {
  need(allowedDecisions(row).includes(decision) && reference(reviewRef) && reviewRef.trim() !== row.evidenceRef,
    '请核对复核权限、解答状态和独立复核依据。')
  return { pin, solutionKey:row.solutionKey, expectedSolutionVersion:row.solutionVersion,
    decision,reviewRef:reviewRef.trim() }
}
export function verifyWrite(data,request,original) {
  checkResponse(data,request.pin)
  need(['OK','INCOMPLETE'].includes(data.status) && typeof data.reused === 'boolean')
  const result = data.solution
  need(Array.isArray(result?.methods) && Array.isArray(result.gaps) && typeof result.strictEligible === 'boolean')
  need((data.status === 'OK') === result.strictEligible && equal(data.gaps,result.gaps))
  const row = solution(result)
  const previous = original || request
  need(row.solutionKey === request.solutionKey && row.solutionVersion === request.expectedSolutionVersion + (original ? 0 : 1)
    && ordered(row.methods) && result.strictEligible === row.strictEligible
    && (original ? row.reviewStatus === request.decision
      : (row.reviewStatus === 'PENDING' ? !row.reviewRef : data.reused && text(row.reviewRef))
        && request.gaps.every(g => result.gaps.includes(g)))
    && (!original || (original.solutionId === row.solutionId && row.reviewRef === request.reviewRef))
    && row.evidenceRef === previous.evidenceRef && row.conclusion === previous.conclusion
    && equal(lines(row.steps),lines(previous.steps)) && equal(proof(row.methods),proof(previous.methods)),
  '保存回执与原请求不符，请重新读取本问。')
  return row
}
export function verifyAfter(rows, receipt) {
  const row = rows.find(r => r.solutionId === receipt.solutionId)
  need(row && row.solutionKey === receipt.solutionKey && row.solutionVersion === receipt.solutionVersion
    && ordered(row.methods) && row.strictEligible === receipt.strictEligible && receipt.gaps.every(g => row.gaps.includes(g))
    && row.reviewStatus === receipt.reviewStatus && row.conclusion === receipt.conclusion
    && row.evidenceRef === receipt.evidenceRef && (row.reviewRef ?? null) === (receipt.reviewRef ?? null)
    && equal(lines(row.steps),lines(receipt.steps)) && equal(proof(row.methods),proof(receipt.methods)),
  '本问重读与回执不符，状态尚未确认。')
}
