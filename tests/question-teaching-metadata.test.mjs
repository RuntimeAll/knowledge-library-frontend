import assert from 'node:assert/strict'
import test from 'node:test'
import { questionTeachingMetadata } from '../src/views/knowledge/components/question-teaching-metadata.js'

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
