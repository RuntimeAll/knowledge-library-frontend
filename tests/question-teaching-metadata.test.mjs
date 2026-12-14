import assert from 'node:assert/strict'
import test from 'node:test'
import { questionTeachingMetadata, questionVersionEvidence } from '../src/views/knowledge/components/question-teaching-metadata.js'

test('管理端展示购物场景并保留同版明确清空的解法', () => {
  const question = {
    id: '71',
    rowVersion: '3',
    methods: [{ name: '旧解法' }],
    similarityMetadata: { questionId: '71', rowVersion: '2', contextType: 'TRAVEL' },
    questionV2: { questionId: '71', rowVersion: '3', metadata: { contextType: 'SHOPPING', methods: [] } }
  }
  assert.deepEqual(questionTeachingMetadata(question).rows, [['题目场景', '购物']])
})

test('解法同名时保留数组顺序、主辅角色与缺省编码，显式章使用授权教材定位', () => {
  const question = {
    id: '101', rowVersion: '0', contentRevisionId: '90071992547409931',
    chapterNames: [{ id: '202', name: '测量', outlineId: '303' }, { id: '203', name: '推导章', outlineId: '303' }],
    questionV2: { questionId: '101', rowVersion: '0', metadata: {
      methods: [{ name: '估读', role: 'MAIN', methodCode: 'READING' }, { name: '估读', role: 'AUX' }],
      chapterRefs: [{ nodeId: '202', role: 'PRIMARY' }]
    } }
  }
  const result = questionTeachingMetadata(question)
  assert.deepEqual(result.methods, [
    { order: 1, name: '估读', role: '主解法', code: 'READING' },
    { order: 2, name: '估读', role: '辅助解法', code: undefined }
  ])
  assert.deepEqual(result.chapters, [{ nodeId: '202', name: '测量', outlineId: '303', role: '主章节' }])
})

test('内容修订不一致时避免读入其他版本的方法', () => {
  const question = {
    id: '101', rowVersion: '0', contentRevisionId: '202',
    questionV2: { questionId: '101', rowVersion: '0', contentRevisionId: '203', metadata: {
      methods: [{ name: '另一修订中的解法' }]
    } }
  }
  assert.equal(questionVersionEvidence(question).conflict, true)
  assert.deepEqual(questionTeachingMetadata(question).methods, [])
})
