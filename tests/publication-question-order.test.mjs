import assert from 'node:assert/strict'
import test from 'node:test'
import { makeQuestionOrderDraft, questionOrderSources } from '../src/views/knowledge/publication/questionOrderReuse.js'

const waitingProduct = productId => ({ productId, questionListStatus: 'UNKNOWN', questions: [] })
const student = {
  productId: '1821',
  questionListStatus: 'VERIFIED',
  expectedQuestionCount: 180,
  evidenceAssetId: '8001',
  questions: Array.from({ length: 180 }, (_, i) => ({
    seq: i + 1,
    questionId: String(9000 + i),
    observedQuestionVersion: '0',
    observedContentHash: String(i).padStart(64, '0'),
    itemLocator: `page-${Math.floor(i / 6) + 1}`,
    answerAvailability: 'NOT_PROVIDED',
    answerEvidenceNote: '学生版文件里的证据'
  }))
}

test('same-batch versions can reuse the complete order without copying file evidence or verification', () => {
  const teacher = waitingProduct('1823')
  const answers = waitingProduct('1822')
  assert.deepEqual(questionOrderSources([student, teacher, answers], answers), [student])

  for (const target of [teacher, answers]) {
    const draft = makeQuestionOrderDraft(target, student)
    assert.deepEqual(draft.questions.map(item => item.questionId), student.questions.map(item => item.questionId))
    assert.deepEqual(draft.questions.map(item => item.seq), student.questions.map(item => item.seq))
    assert.equal(draft.questionListStatus, 'UNKNOWN')
    assert.equal(draft.expectedQuestionCount, null)
    assert.equal(draft.evidenceAssetId, null)
    assert.ok(draft.questions.every((item, i) => item.itemLocator === null && item.answerAvailability === 'UNKNOWN'
      && item.answerEvidenceNote === null && item.observedContentHash === student.questions[i].observedContentHash
      && item.observedQuestionVersion === '0'))
  }
  assert.equal(student.questions[0].answerAvailability, 'NOT_PROVIDED')
})

test('reuse does not replace existing work or accept an incomplete or inapplicable list', () => {
  const target = waitingProduct('1823')
  assert.equal(makeQuestionOrderDraft({ ...target, questions: [student.questions[0]] }, student), null)
  assert.equal(makeQuestionOrderDraft({ ...target, questionListStatus: 'NOT_APPLICABLE' }, student), null)
  assert.equal(makeQuestionOrderDraft(waitingProduct(student.productId), student), null)
  assert.equal(makeQuestionOrderDraft(target, { ...student, questionListStatus: 'UNKNOWN' }), null)
  assert.equal(makeQuestionOrderDraft(target, { ...student, expectedQuestionCount: 179 }), null)
  assert.equal(makeQuestionOrderDraft(target, { ...student, questions: [...student.questions].reverse() }), null)
  assert.equal(makeQuestionOrderDraft(target, { ...student, questions: [{ ...student.questions[0], observedContentHash: '' }], expectedQuestionCount: 1 }), null)
})
