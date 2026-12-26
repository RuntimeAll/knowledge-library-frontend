import test from 'node:test'
import assert from 'node:assert/strict'
import { buildQuery, methodChoices, methodLookup, methodScope } from '../src/views/knowledge/question/finder/contract.js'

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

test('解法目录省略空范围，教材年级与学期支持单独和累计查询', () => {
  assert.deepEqual(methodScope({}), {})
  assert.deepEqual(methodScope({ grade: 'G4', term: null }), { grade: 'G4', scope: 'EXACT' })
  assert.deepEqual(methodScope({ term: 'FIRST' }), { term: 'FIRST', scope: 'EXACT' })
  const filters = { grade: 'G4', term: 'SECOND', textbookVersion: '人教版' }
  assert.deepEqual(methodScope({ ...filters, learned: true }), { ...filters, scope: 'LEARNED' })
})
test('路由上的教材和章节优先，目录范围不覆盖题库找题条件', () => {
  const route = { outlineId: '9007199254740993', outlineNodeId: '9007199254740994' }
  const ids = { outlineId: route.outlineId, chapterNodeId: route.outlineNodeId }
  assert.deepEqual(methodScope({ ...ids, grade: 'G4', learned: true }), { ...ids, scope: 'LEARNED' })
  const filters = buildQuery(route, { ...form, method: { ...method, scope: 'LEARNED', grade: 'G4' } }).filters
  assert.deepEqual(filters, { ...ids, methodCode: method.methodCode, subject: 'MATH' })
})
test('无范围可追溯待补解法，有范围不接收待补、待核、跨科或丢失精度的位置', () => {
  const place = { subject: 'MATH', outlineId: '9007199254740993', nodeId: '6' }
  const found = { ...method, outlineBindings: [place, { ...place, nodeId: '7' }] }
  assert.deepEqual(methodChoices([method], 'MATH', false), [method])
  assert.deepEqual(methodChoices([found], 'MATH', true), [found])
  for (const item of [method, { ...found, status: 'DRAFT' }, { ...found, reviewStatus: 'PENDING' },
    { ...found, outlineBindings: [{ ...place, subject: 'SCIENCE' }] },
    { ...found, outlineBindings: [{ ...place, outlineId: 7 }] }]) {
    assert.throws(() => methodChoices([item], 'MATH', true))
  }
})

test('编辑账号在教学范围内只查已核解法，不附带审核模式或空关键词', () => {
  const filters = methodScope({ grade: 'G4' })
  assert.deepEqual(methodLookup('MATH', '', true, filters), { subject: 'MATH', grade: 'G4', scope: 'EXACT' })
  assert.deepEqual(methodLookup('MATH', '消元', true, {}), { subject: 'MATH', keyword: '消元', view: 'REVIEW' })
  assert.deepEqual(methodLookup('MATH', '消元', false, {}), { subject: 'MATH', keyword: '消元' })
})
