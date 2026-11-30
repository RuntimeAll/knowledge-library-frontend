import test from 'node:test'
import assert from 'node:assert/strict'
import { libraryQuery, fileGroups, fileKind, libraryCommand, pendingKey, readPending, registrationPayload, relationPayload, canonicalResourceType, normalizeResourceOptions } from '../src/views/knowledge/product/libraryState.js'

test('主成品查询仅发送契约支持字段，历史和所有者字段不会带入', () => {
  const query = libraryQuery({ pageNum: 3, pageSize: 200, title: '简便运算', subject: 'MATH', kpId: '90071992547409931',
    containsRole: 'ANSWER_INLINE', historyMode: 'ANY', owner: 'other', outlineNodeId: '5', catalogStatus: 'READY' })
  assert.deepEqual(query, { pageNum: 3, pageSize: 100, title: '简便运算', subject: 'MATH', kpId: '90071992547409931', containsRole: 'ANSWER_INLINE', outlineNodeId: '5' })
})

test('主内容按明确成员角色组织，答案不会变成另一条主成品', () => {
  const main = { id: 'm', role: 'MAIN', productId: '90071992547409931', available: true }
  const answer = { id: 'a', role: 'ANSWER_INLINE', answerForId: 'm', available: true }
  const source = { id: 's', role: 'SOURCE' }
  assert.deepEqual(fileGroups([main, answer, source]), { main: [{ file: main, representative: main, answers: [answer] }], other: [source] })
  const unavailable = { ...main, available: false }
  const other = { id: 'other', role: 'ANSWER_INLINE', answerForId: 'other-main', available: true }
  const answerOnly = { id: 'answer-only', role: 'ANSWER_ONLY', answerForId: 'm', available: true }
  assert.deepEqual(fileGroups([unavailable, answerOnly, other, answer]).main,
    [{ file: unavailable, representative: answer, answers: [answerOnly] }])
  assert.equal(fileGroups([unavailable, answerOnly, other]).main[0].representative, unavailable)
  assert.equal(fileKind({ fileName: '互动课件.HTML', contentType: 'application/octet-stream' }), 'html')
  assert.equal(fileKind({ fileName: '答案.pdf', contentType: 'application/octet-stream' }), 'pdf')
})

test('配套登记保留主成品并使用精确文件ID，不要求题目答案文件版本号相同', () => {
  const work = { id: 'work-A', rowVersion: '8' }
  const files = [{ productId: '90071992547409931', role: 'MAIN', versionNo: 3 }, { productId: '90071992547409932', role: 'ANSWER_ONLY', versionNo: 7, pageCount: 5 }]
  assert.deepEqual(registrationPayload(work, files, '同题配套'), { workId: 'work-A', expectedRowVersion: '8', mainProductId: '90071992547409931',
    files: [{ productId: '90071992547409931', role: 'MAIN' }, { productId: '90071992547409932', role: 'ANSWER_ONLY', pageCount: 5 }], note: '同题配套' })
  assert.throws(() => registrationPayload(work, [files[1]], ''), /保留一份/)
  assert.throws(() => registrationPayload(work, [files[0], { ...files[1], productId: files[0].productId }], ''), /重复挂接/)
})

test('派生关联固定被参考的准确成品版本，相关链接不冒称实际派生', () => {
  const work = { id: 'new', rowVersion: '2' }, other = { id: 'original', currentVersionId: 'version-3' }
  assert.deepEqual(relationPayload(work, other, 'DERIVED', '基于上一套改编'), { workId: 'original', expectedRowVersion: '2', type: 'DERIVED', baseVersionId: 'version-3', note: '基于上一套改编' })
  assert.equal(Object.hasOwn(relationPayload(work, other, 'RELATED', ''), 'baseVersionId'), false)
  assert.throws(() => relationPayload(work, { id: 'new' }, 'RELATED', ''), /另一份/)
  assert.throws(() => relationPayload(work, { id: 'original' }, 'DERIVED', ''), /没有可引用/)
})

test('提交未知结果后在同账号同成品中恢复原操作键，输入变动才产生新操作', () => {
  const payload = { workId: 'work-A', expectedRowVersion: '3', files: [{ productId: '41', role: 'MAIN' }] }
  const first = libraryCommand(null, payload, () => 'first')
  assert.equal(libraryCommand(first, payload, () => 'unwanted').payload.operationKey, 'library-first')
  assert.equal(libraryCommand(first, { ...payload, expectedRowVersion: '4' }, () => 'new').payload.operationKey, 'library-new')
  const values = new Map(), storage = { getItem: key => values.get(key) || null }
  const key = pendingKey('admin-A', 'register', 'work-A')
  values.set(key, JSON.stringify(first))
  assert.deepEqual(readPending(storage, key), first)
  assert.equal(readPending(storage, pendingKey('admin-B', 'register', 'work-A')), null)
  assert.equal(readPending(storage, pendingKey('admin-A', 'register', 'work-B')), null)
  values.set(key, 'corrupt')
  assert.equal(readPending(storage, key), null)
})


test('主成品类型使用单树字段，旧别名只在显示/写入边界归一，保留练习细类', () => {
  assert.equal(canonicalResourceType('WORKBOOK'), 'WORKSHEET')
  assert.equal(canonicalResourceType('QUESTION_COLLECTION'), 'WORKSHEET')
  assert.equal(canonicalResourceType('LESSON_PLAN'), 'TEACHING_PLAN')
  assert.equal(canonicalResourceType('ANSWER_EXPLANATION'), 'OTHER')
  assert.equal(canonicalResourceType('SPECIAL_PRACTICE'), 'SPECIAL_PRACTICE')
  assert.deepEqual(normalizeResourceOptions([{ value: 'WORKSHEET', label: '练习', children: [{ value: 'DAILY_PRACTICE', label: '每日打卡', children: null }] }]), [{ value: 'WORKSHEET', label: '练习', children: [{ value: 'DAILY_PRACTICE', label: '每日打卡' }] }])
})
