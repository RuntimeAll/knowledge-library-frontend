import { test } from 'node:test'
import assert from 'node:assert/strict'
import { URL } from 'node:url'
import { readFileSync } from 'node:fs'
import { compileScript, compileTemplate, parse } from 'vue/compiler-sfc'
import {
  buildQuery, locator, normalize, pickKey, restorePicks, routeFilters, verifyDetail, verifyPick, withPick
} from '../src/views/knowledge/question/finder/contract.js'
import { aliasPayload, aliasReceipt, canMaintain } from '../src/views/knowledge/question/finder/aliases.js'
import { createRequestGeneration } from '../src/utils/request-generation.js'

const solution = (key = 'A', version = 1) => ({
  solutionKey: key, version, methods: ['比较'], methodEvidence: [
    { methodId: '17', code: 'TEST', name: '比较', role: 'MAIN', definitionVersion: 1, stepRef: 'S1' }
  ]
})
const base = {
  status: 'READY', usable: true, questionId: '9007199254740993', rowVersion: '0', contentRevisionId: '71',
  partKey: 'P2', readinessContentHash: 'a'.repeat(64), requiresPartKeys: ['P1'], solutions: [solution()]
}
const rule = (key, mode = 'must') => ({ key, mode, label: '同问讲法', origin: '原话' })
const data = (row = base) => ({ results: [row], conditions: [rule('TRANSFER')], requested: 2 })
const row = normalize(data()).rows[0]
const detail = { ...locator(row), usable: true, solutions: [solution(), solution('B')], stemHtml: '共用和前问', partHtml: '本问', assetIds: ['19'] }
const form = { text: ' 同问比长短 ', subject: 'MATH', scopeKey: '测试范围',
  anchor: { questionId: '123', rowVersion: '1', contentRevisionId: '122', partKey: 'P1' } }
const query = buildQuery({ kpId: '25', outlineId: '9', outlineNodeId: '31' }, form)
const select = overrides => verifyPick({ row, detail, query, current: () => true,
  find: async input => { assert.deepEqual(input, query); return data() },
  read: async input => { assert.deepEqual(input, locator(row)); return detail }, ...overrides })

test('保留长 ID、章节和单项约束，改口不继承旧选择', () => {
  assert.deepEqual(query.filters, { subject: 'MATH', knowledgePointIds: ['25'], outlineId: '9', chapterNodeId: '31' })
  assert.equal(query.anchor.partKey, 'P1')
  assert.equal(query.text, '同问比长短')
  const changed = buildQuery({}, form, { overrides: { SORT_THREE: 'prefer' }, limit: 3, aliasTarget: 'METHOD:9' })
  assert.equal(changed.aliasTarget, 'METHOD:9')
  assert.equal(changed.overrides.SORT_THREE, 'prefer')
  assert.equal(buildQuery({}, form).overrides, undefined)
  assert.throws(() => buildQuery({}, form, { limit: 31 }))
  assert.throws(() => buildQuery({}, { ...form, subject: '' }, { aliasTarget: 'KP:1' }))
  assert.throws(() => buildQuery({}, { ...form, anchor: { ...form.anchor, contentRevisionId: '' } }))
  assert.throws(() => routeFilters({ kpId: ['12','13'] }))
  assert.throws(() => routeFilters({ random: '1' }))
})

test('不把待核、相近、过期、失效或歧义结果算进可用数', () => {
  for (const item of [{ status: 'RETIRED' }, { usable: false }, { readinessContentHash: '' }, { contentRevisionId: undefined }])
    assert.equal(normalize(data({ ...base, ...item })).count, 0)
  const result = normalize({ ...data(), clarification: '查哪一种？', pending: [base], near: [base] })
  assert.equal(result.count, 0)
  assert.ok(result.rows.every(r => r.kind !== 'results'))
  assert.equal(normalize({ requested: 1, pending: [base] }).gap, 1)
  const partial = normalize({ ...data(), candidateSearchLimited: true, gaps: ['向量超时，保留条件与全文'] })
  assert.ok(partial.candidateSearchLimited)
  assert.match(partial.gaps[0], /向量超时/)
  assert.equal(partial.count, 1)
  assert.equal(normalize({ results: [base, { ...base, partKey: 'P3' }] }).count, 1)
})

test('同问同解不能借其他版本补证，两个独立讲法按键核对', () => {
  for (const mode of ['must','exclude']) {
    for (const key of ['PAIR','COMMON_LINE','RULER','EQUATION','TRANSFER','CHECK','METHOD_CODE','METHOD_ALIAS']) {
      const missing = normalize({ ...data({ ...base, solutions: [] }), conditions: [rule(key, mode)] })
      assert.equal(missing.rows[0].kind, 'pending')
    }
  }
  const two = solutions => normalize({ ...data({ ...base, solutions }), conditions: [rule('TWO_SOLUTIONS')] })
  assert.equal(two([solution(), solution('A', 2)]).count, 0)
  assert.equal(two([solution(), solution('B')]).count, 1)
  assert.equal(two([{ solutionKey: 'A', version: 1 }, solution('B')]).count, 0)
  assert.equal(normalize({ results: [{ ...base, solutions: [] }] }).count, 1)
})

test('回显只用原选解答，核问键、摘要、前置材料与方法定义', () => {
  const selected = verifyDetail(row, detail)
  assert.deepEqual(selected.solutions, [solution()])
  const changed = solution()
  changed.methodEvidence[0].definitionVersion++
  for (const item of [{ solutions: [changed] }, { solutions: [solution('B')] }, { solutions: [solution('A', 2)] },
    { partKey: 'P3' }, { requiresPartKeys: [] }, { contentHash: 'b'.repeat(64) }, { usable: false },
    { rowVersion: '1' }, { contentRevisionId: null }, { partHtml: '' }, { stemHtml: '' }])
    assert.throws(() => verifyDetail(row, { ...detail, ...item }))
  const whole = { ...row, partKey: '', contentRevisionId: null, requiresPartKeys: [] }
  const older = { ...locator(whole), solutions: [solution()], usable: true, stemHtml: '整题' }
  assert.equal(verifyDetail(whole, older).stemHtml, '整题')
  assert.throws(() => verifyDetail({ ...row, kind: 'pending' }, detail))
})

test('重查后选用，失效或只剩相似题时不再串读详情；超时和拒绝原样上报', async () => {
  assert.deepEqual(await select(), locator(base))
  let reads = 0
  const read = () => { reads++; return detail }
  for (const result of [{ near: [base] }, data({ ...base, usable: false }), data({ ...base, rowVersion: '2' })])
    await assert.rejects(select({ find: () => result, read }))
  assert.equal(reads, 0)
  await assert.rejects(select({ find: () => Promise.reject(new Error('请求超时')) }), /请求超时/)
  await assert.rejects(select({ read: () => Promise.reject(new Error('未授权')) }), /未授权/)
  await assert.rejects(select({ read: () => ({ ...detail, assetIds: ['99'] }) }), /材料/)
})

test('切换账户或查询后，迟到的二次读回不能加入', async () => {
  const requests = createRequestGeneration()
  const id = requests.start()
  const current = () => requests.current(id)
  let read = false
  await assert.rejects(select({ current, find: () => { requests.start(); return data() }, read: () => { read = true } }))
  assert.equal(read, false)
  const next = requests.start()
  await assert.rejects(select({ current: () => requests.current(next), read: () => { requests.invalidate(); return detail } }))
})

test('页签暂存按账号与教材隔离，只存身份，不存题面、原话和答案', () => {
  assert.notEqual(pickKey('4', {}), pickKey('5', {}))
  assert.notEqual(pickKey('4', {}), pickKey('4', { outlineId: '9' }))
  const item = locator(row)
  assert.deepEqual(restorePicks([null, { ...item, answerHtml: '不要存', text: '不保存原话' }, { contentHash: 'bad' }]), [item])
  assert.equal(withPick([item], item).length, 1)
  assert.throws(() => withPick([item], { ...item, rowVersion: '99' }))
  assert.equal(withPick([item], { ...item, partKey: 'P3' }).length, 2)
})

test('分开核维护权限、原文和旧码范围，只有对应状态回执可显示成功', () => {
  const auth = p => ['knowledge:kp:query','knowledge:kp:edit'].includes(p)
  assert.equal(canMaintain('KP', auth), true)
  assert.equal(canMaintain('METHOD', auth), false)
  const draft = { word: 'A-1', kind: 'OLD_CODE', subject: 'MATH', type: 'KP', source: '原版教材', scope: '旧册' }
  const target = { id: '16', subject: 'MATH' }
  assert.equal(aliasPayload(draft, target).targetId, '16')
  assert.throws(() => aliasPayload({ ...draft, scope: '' }, target))
  assert.throws(() => aliasPayload({ ...draft, source: '' }, target))
  assert.throws(() => aliasPayload(draft, { ...target, subject: 'SCIENCE' }))
  assert.throws(() => aliasReceipt({ id: '7', status: 'VERIFIED' }, 'PENDING'))
  assert.throws(() => aliasReceipt({ id: '7', status: 'RETIRED' }, 'RETIRED', '8'))
  assert.equal(aliasReceipt({ id: '7', status: 'RETIRED' }, 'RETIRED', '7').status, 'RETIRED')
})

test('真实组件编译与入口隔离', () => {
  for (const file of ['index', 'finder/QuestionFinder', 'finder/PartReader', 'finder/AliasMaintenance']) {
    const src = readFileSync(new URL('../src/views/knowledge/question/' + file + '.vue', import.meta.url), 'utf8')
    if (file !== 'index') assert.doesNotMatch(src, /@\/dev|72151|72164/)
    const { descriptor, errors } = parse(src)
    assert.deepEqual(errors, [])
    const script = compileScript(descriptor, { id: 'live' })
    const template = compileTemplate({ source: descriptor.template.content, id: 'live', filename: file,
      compilerOptions: { bindingMetadata: script.bindings } })
    assert.deepEqual(template.errors, [])
  }
})
