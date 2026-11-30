import assert from 'node:assert/strict'
import test from 'node:test'
import { publicationBlockers } from '../src/views/knowledge/publication/publicationBlockers.js'

const products = [
  { productId: '1821', title: '学生版' },
  { productId: '1822', title: '独立答案页' },
  { productId: '1823', title: '教师版' }
]

test('373 shows two actionable groups, each containing the three affected editions', () => {
  const issues = products.flatMap(({ productId }) => [
    { productId, code: 'QUESTION_LIST_REQUIRED' },
    { productId, code: 'BAIDU_MAPPING_REQUIRED' }
  ])
  const { groups, otherIssues } = publicationBlockers(issues, products)
  assert.deepEqual(groups.map(group => group.tab), ['products', 'drive'])
  for (const group of groups) {
    assert.deepEqual(group.rows, products.map(product => ({ ...product, present: true })))
  }
  assert.deepEqual(otherIssues, [])
})

test('old and unrelated check issues remain visible without a misleading jump', () => {
  const legacy = { code: 'QUESTION_LIST_REQUIRED', message: '缺题单' }
  const unrelated = { code: 'INVALID_REFERENCE', message: '请核对资产' }
  const previousProduct = { code: 'BAIDU_MAPPING_REQUIRED', productId: '90071992547409930' }
  const { groups, otherIssues } = publicationBlockers([legacy, unrelated, previousProduct], products)
  assert.deepEqual(otherIssues, [legacy, unrelated])
  assert.deepEqual(groups[0].rows, [{ productId: previousProduct.productId, title: `成品 ${previousProduct.productId}`, present: false }])
})
