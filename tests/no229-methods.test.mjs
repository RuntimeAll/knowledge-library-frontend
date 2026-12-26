import test from 'node:test'
import assert from 'node:assert/strict'
import { buildQuery } from '../src/views/knowledge/question/finder/contract.js'

const method = { subject: 'MATH', status: 'ACTIVE', reviewStatus: 'VERIFIED', methodCode: 'MATH_TEST' }
const form = { subject: 'MATH', method, text: '' }
test('an active method alone is sufficient for an exact query', () => {
  assert.deepEqual(buildQuery({}, form), { text: method.methodCode, filters: { methodCode: 'MATH_TEST', subject: 'MATH' } })
})
test('question range and original wording survive method selection', () => {
  const query = buildQuery({ kpId: '7' }, { ...form, text: '四年级 平均数' })
  assert.deepEqual(query.filters.knowledgePointIds, ['7'])
  assert.equal(query.filters.methodCode, method.methodCode)
  assert.equal(query.text, '四年级 平均数')
})
test('no pending or mismatched method can be used', () => {
  for (const change of [{ subject: 'SCIENCE' }, { status: 'DRAFT' }, { reviewStatus: 'PENDING' }, { methodCode: 'x' }]) {
    assert.throws(() => buildQuery({}, { ...form, method: { ...method, ...change } }))
  }
})
