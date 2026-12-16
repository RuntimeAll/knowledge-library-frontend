import assert from 'node:assert/strict'
import test from 'node:test'
import { templateProductBindingPayload, templateProductId, templateProductRelationError, templateProductSourceLabels } from '../src/views/knowledge/experience/template-products-state.js'

test('成品和模板版本的大编号全程为字符串', () => {
  const id = '90071992547409931'
  assert.equal(templateProductId(' ' + id + ' '), id)
  assert.equal(templateProductId('0'), null)
  assert.equal(templateProductId('1e3'), null)
  assert.equal(templateProductId('30/2'), null)
  assert.deepEqual(templateProductBindingPayload('BOUND', '90071992547409932', id), {
    state: 'BOUND',
    rowVersion: '90071992547409932',
    templateVersionId: id
  })
})

test('目录级、旧关系及排除状态只传各自支持的字段', () => {
  assert.deepEqual(templateProductBindingPayload('BOUND', 0, ''), { state: 'BOUND', rowVersion: 0 })
  assert.deepEqual(templateProductBindingPayload('EXCLUDED', '4', '81'), { state: 'EXCLUDED', rowVersion: '4' })
  assert.throws(() => templateProductBindingPayload('BOUND', undefined, '81'), /重新读取/)
  assert.throws(() => templateProductBindingPayload('BOUND', Number.MAX_SAFE_INTEGER + 1, '81'), /重新读取/)
  assert.throws(() => templateProductBindingPayload('BOUND', 0, 'x'), /版本编号无效/)
  assert.throws(() => templateProductBindingPayload('DELETE', 0, '81'), /绑定操作无效/)
})

test('保留多组真实关联依据，并给冲突提供下一步', () => {
  assert.deepEqual(templateProductSourceLabels('RENDER, ARCHIVE,RENDER'), ['模板生成', '成品归档'])
  assert.deepEqual(templateProductSourceLabels(null), [])
  assert.match(templateProductRelationError({ businessCode: 409, message: '关联版本已发生变化' }), /请重新读取/)
})
