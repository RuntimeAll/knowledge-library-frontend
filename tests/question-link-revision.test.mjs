import assert from 'node:assert/strict'
import test from 'node:test'
import {
  draftLinkState, linkRevisionIssue, makeLinkRevision, verifyLinkRevision
} from '../src/views/knowledge/question/question-link-revision.js'

const id = '90071992547409931'
const initialRevision = '90071992547409932'
const nextRevision = '90071992547409933'
const methods = [{ name: '估读', role: 'MAIN', methodCode: 'READING' }]
const base = {
  id, rowVersion: '0', status: 'DRAFT', contentRevisionId: initialRevision,
  questionV2: { questionId: id, rowVersion: '0', metadata: { kpIds: [], methods } },
  chapterNames: [{ id: '11', name: '推导章', outlineId: '9' }]
}

test('只允许从同版详情准备显式关系，零行版精确保留', () => {
  const draft = draftLinkState(base)
  assert.equal(draft.rowVersion, '0')
  assert.equal(draft.revisionId, initialRevision)
  assert.deepEqual(draft.metadata, { kpIds: [], primaryKpId: null, chapterRefs: [] })
  for (const change of [
    { contentRevisionId: undefined },
    { questionV2: { ...base.questionV2, questionId: '102' } },
    { questionV2: { ...base.questionV2, contentRevisionId: '203' } },
    { similarityMetadata: { questionId: id, rowVersion: '1' } }
  ]) assert.equal(draftLinkState({ ...base, ...change }), undefined)
})

test('修订信封只包含同步的关系字段与双版本，清空关系有原因', () => {
  const draft = draftLinkState(base)
  const { metadata } = draft
  assert.match(linkRevisionIssue(metadata, ' '), /原因/)
  assert.match(linkRevisionIssue({ ...metadata, primaryKpId: '9' }, '待核'), /主考点/)
  assert.match(linkRevisionIssue({ ...metadata, chapterRefs: [{ nodeId: '9', role: 'SECONDARY' }] }, '待核'), /主章节/)
  const envelope = makeLinkRevision(draft, metadata, ' 对照教材后再挂 ', 'isolated', 'operation')
  const item = envelope.request.records[0]
  assert.deepEqual(item, { clientKey: 'links:' + id, intent: 'reviseLinks', questionId: id,
    rowVersion: '0', expectedContentRevisionId: initialRevision, metadata })
  assert.equal(envelope.intake[0].missingKnowledgePointReason, '对照教材后再挂')
})

test('保存成功需要对账题号、双版本、关系及主辅解法', () => {
  const draft = draftLinkState(base)
  const links = { kpIds: ['9', '10'], primaryKpId: '9', chapterRefs: [{ nodeId: '11', role: 'PRIMARY' }] }
  const envelope = makeLinkRevision(draft, links, '', 'isolated', 'operation')
  const operation = { envelope, methods: draft.methods }
  const current = { ...base, rowVersion: '1', contentRevisionId: nextRevision,
    questionV2: { ...base.questionV2, rowVersion: '1', metadata: { ...links, methods } } }
  assert.equal(verifyLinkRevision(current, operation), true)
  assert.equal(verifyLinkRevision(base, operation), false)
  assert.equal(verifyLinkRevision({ ...current, contentRevisionId: initialRevision }, operation), false)
  assert.equal(verifyLinkRevision({ ...current, questionV2: { ...current.questionV2, metadata: { ...links, methods: [{ name: '估读', role: 'AUX' }] } } }, operation), false)
  assert.equal(verifyLinkRevision({ ...current, questionV2: { ...current.questionV2, metadata: { ...links, primaryKpId: '10', methods } } }, operation), false)
})
