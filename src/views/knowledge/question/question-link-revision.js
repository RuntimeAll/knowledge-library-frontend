import { currentQuestionProjection, questionVersionEvidence, relationId } from '../components/question-teaching-metadata.js'

const rowVersion = value => (typeof value === 'string' || Number.isSafeInteger(value)) &&
  /^[0-9]{1,19}$/.test(String(value)) ? String(value) : undefined

export function draftLinkState(question) {
  const record = currentQuestionProjection(question, question.questionV2)
  const evidence = questionVersionEvidence(question)
  const metadata = record?.metadata
  const version = rowVersion(question.rowVersion)
  const id = relationId(question.id)
  if (!id || version === undefined || !evidence.hasRevision || evidence.conflict ||
    question.relationshipReview?.missingContentRevision || !metadata ||
    String(record.questionId) !== id || rowVersion(record.rowVersion) !== version) return
  return {
    id,
    rowVersion: version,
    revisionId: evidence.revisionId,
    metadata: {
      kpIds: (metadata.kpIds ?? question.kpIds ?? []).map(relationId),
      primaryKpId: relationId(metadata.primaryKpId) ?? null,
      chapterRefs: (metadata.chapterRefs ?? []).map(chapter => ({ nodeId: relationId(chapter.nodeId), role: chapter.role }))
    },
    methods: methodSignature(metadata.methods)
  }
}

function methodSignature(methods) {
  return JSON.stringify((methods || []).map(({ name, role, methodCode }) => [name, role, methodCode]))
}

export function makeLinkRevision(base, metadata, reason, origin, key) {
  const clientKey = 'links:' + base.id
  return {
    schemaVersion: 'question-intake/v2',
    request: {
      schemaVersion: 'kb-question-records/v2', origin, idempotencyKey: key,
      records: [{
        clientKey, intent: 'reviseLinks', questionId: base.id, rowVersion: base.rowVersion,
        expectedContentRevisionId: base.revisionId, metadata
      }]
    },
    intake: [{ clientKey, ...(metadata.kpIds.length ? {} : { missingKnowledgePointReason: reason.trim() }) }]
  }
}

export function linkRevisionIssue(metadata, reason) {
  const { kpIds, primaryKpId, chapterRefs } = metadata
  if (!kpIds.every(relationId)) return '有考点编号无法核实，请重新读取题目。'
  if (!kpIds.length && !reason.trim()) return '请说明缺少考点的原因。'
  if (primaryKpId && !kpIds.includes(primaryKpId)) return '主考点须属于所选考点。'
  if (chapterRefs.some(chapter => !relationId(chapter.nodeId) || !['PRIMARY', 'SECONDARY'].includes(chapter.role)))
    return '请核实全部章节编号和角色。'
  if (new Set(chapterRefs.map(chapter => chapter.nodeId)).size !== chapterRefs.length)
    return '同一个章节只能选择一次。'
  if (chapterRefs.length && chapterRefs.filter(chapter => chapter.role === 'PRIMARY').length !== 1)
    return '存在显式章节时，须指定一个主章节。'
  return ''
}

export function sameLinks(first, second) {
  const canonical = ({ kpIds, primaryKpId, chapterRefs }) => JSON.stringify([
    [...kpIds].sort(), primaryKpId, chapterRefs.map(({ nodeId, role }) => [nodeId, role].join(':')).sort()
  ])
  return canonical(first) === canonical(second)
}

export function verifyLinkRevision(question, operation) {
  const next = draftLinkState(question)
  const record = operation.envelope.request.records[0]
  return !!next && next.id === record.questionId && question.status === 'DRAFT' &&
    BigInt(next.rowVersion) > BigInt(record.rowVersion) && next.revisionId !== record.expectedContentRevisionId &&
    sameLinks(next.metadata, record.metadata) && next.methods === operation.methods
}
