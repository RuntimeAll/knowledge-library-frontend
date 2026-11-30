import { reactive } from 'vue'
import test from 'node:test'
import assert from 'node:assert/strict'
import { blankPublication, editablePublication, pendingStorageKey, readPending, savePending, commandIsUnsettled, moveItem, isCurrentPassedCheck, canDownloadPublication, checkedDownload } from '../src/views/knowledge/publication/publicationState.js'
import { publicationInput, validatePublication } from '../src/views/knowledge/publication/publicationCommand.js'
import { mapLimited, shareImages, writeClipboardText, formatBaidu, shareCodeFromLocation, withoutLegacyTopics, currentMaterialText } from '../src/publication/media.js'
import { getPublicMaterials, publicAssetUrl } from '../src/api/knowledge/publication-public.js'
import { validateTopicKeywords, currentTopicKeyword } from '../src/publication/topics.js'

test('unknown sale retains original version and same key after storage reload', () => {
  const values = new Map(), storage = { setItem: (key, value) => values.set(key, value), getItem: key => values.get(key), removeItem: key => values.delete(key) }
  const key = pendingStorageKey('author-A', '90071992547409931')
  const pending = { action: 'sale', payload: { operationKey: 'sale-1', expectedRowVersion: '0', contentVersion: '1', checkId: '90071992547409935' } }
  savePending(storage, key, pending)
  assert.deepEqual(readPending(storage, key), pending)
  assert.equal(readPending(storage, pendingStorageKey('author-B', '90071992547409931')), null)
  assert.equal(commandIsUnsettled('sale', { sale: { status: 'UNCERTAIN' } }), true)
  assert.equal(commandIsUnsettled('sale', { sale: { status: 'SUCCEEDED' }, generation: { status: 'PENDING' } }), false)
  assert.equal(commandIsUnsettled('reconcile', { action: 'SALE', status: 'UNCERTAIN' }), false, 'confirmed reconciliation is complete even when the original sale still needs review')
})
test('editable payload keeps complete arrays and string IDs without leaking response fields', () => {
  const detail = { ...blankPublication(), id: '90071992547409931', rowVersion: '0', title: '资料', status: 'PREPARING', shareUrl: 'must-not-write', products: [{ productId: '90071992547409932', title: 'display-only', sortOrder: 1, questionListStatus: 'UNKNOWN', questions: [] }] }
  const form = editablePublication(detail); form.title = '新标题'
  assert.equal(detail.title, '资料')
  const payload = publicationInput(form)
  assert.equal(payload.products[0].productId, '90071992547409932')
  assert.equal(Object.hasOwn(payload, 'status'), false)
  assert.equal(Object.hasOwn(payload.products[0], 'title'), false)
  assert.deepEqual(payload.images, [])
  assert.doesNotThrow(() => validatePublication(payload))
})
test('drive input rejects cross-publication products and non-Baidu addresses', () => {
  const form = { ...blankPublication(), title: '资料', products: [{ productId: '12' }], baiduShares: [{ shareUrl: 'https://attacker.example/a', files: [] }] }
  assert.throws(() => validatePublication(form), /pan.baidu.com/)
  form.baiduShares = [{ shareUrl: 'https://pan.baidu.com/s/demo', files: [{ productId: '13', remoteFileName: '题卷.pdf' }] }]
  assert.throws(() => validatePublication(form), /对应本资料/)
})
test('explicit file-courseware declaration retains zero and does not trust display metadata', () => {
  const form = { ...blankPublication(), title: '互动课件', products: [{ productId: '1578', sortOrder: 1, resourceType: 'COURSEWARE', frozenQuestionCount: 0, questionListStatus: 'NOT_APPLICABLE', expectedQuestionCount: 0, note: '已核实为交互文件，不冒称题目审核', questions: [] }] }
  const payload = publicationInput(form)
  assert.equal(payload.products[0].expectedQuestionCount, 0)
  assert.equal(payload.products[0].questionListStatus, 'NOT_APPLICABLE')
  assert.equal(Object.hasOwn(payload.products[0], 'resourceType'), false)
  assert.equal(Object.hasOwn(payload.products[0], 'frozenQuestionCount'), false)
})
test('bounded image preparation preserves all ordered results despite async completion order', async () => {
  let running = 0, maximum = 0
  const results = await mapLimited([1, 2, 3, 4, 5], 2, async number => {
    running++; maximum = Math.max(maximum, running)
    await new Promise(resolve => setTimeout(resolve, 6 - number))
    running--; return number * 2
  })
  assert.deepEqual(results, [2, 4, 6, 8, 10]); assert.equal(maximum, 2)
})
test('batch share is one call with the full file list and cancellation is not success', async () => {
  const files = [{ name: '01.png' }, { name: '02.png' }], calls = []
  await shareImages({ canShare: data => data.files === files, share: async data => calls.push(data) }, files)
  assert.equal(calls.length, 1); assert.deepEqual(calls[0].files, files)
  await assert.rejects(shareImages({ canShare: () => false }, files), /不支持/)
  await assert.rejects(shareImages({ canShare: () => true, share: async () => { throw new DOMException('cancel', 'AbortError') } }, files), { name: 'AbortError' })
})
test('scoped public asset URL and share code retain precision and reject arbitrary asset IDs', () => {
  const code = 'a'.repeat(32)
  assert.equal(publicAssetUrl(code, '90071992547409931', '0'), `/public/publications/${code}/assets/90071992547409931/content?contentVersion=0`)
  assert.throws(() => publicAssetUrl(code, '../other', '1'))
  assert.equal(shareCodeFromLocation({ pathname: `/p/${code}` }, { querySelector: () => null }), code)
})
test('plain copy text preserves Baidu mappings and moving never mutates original order', () => {
  const text = formatBaidu([{ shareUrl: 'https://pan.baidu.com/s/demo', extractionCode: 'ABCD', files: [{ productId: '1', remoteFileName: 'a.pdf' }] }], [{ productId: '1', title: '学生卷' }])
  assert.equal(text, '通过百度网盘分享的文件：a.pdf\n链接：https://pan.baidu.com/s/demo\n提取码：ABCD')
  const original = ['a', 'b', 'c']; assert.deepEqual(moveItem(original, 1, -1), ['b', 'a', 'c']); assert.deepEqual(original, ['a', 'b', 'c'])
})

test('editable snapshot can clone Vue reactive arrays without mutating live detail', () => {
  const detail = reactive({ ...blankPublication(), images: [{ assetId: '90071992547409931', sortOrder: 1, caption: '原图' }] })
  const form = editablePublication(detail)
  form.images[0].caption = '新说明'
  assert.equal(detail.images[0].caption, '原图')
  assert.equal(form.images[0].assetId, '90071992547409931')
})

test('only the current publication content version may reuse a passed check', () => {
  assert.equal(isCurrentPassedCheck({ contentVersion: '5' }, { status: 'PASSED', contentVersion: '4' }), false)
  assert.equal(isCurrentPassedCheck({ contentVersion: '5' }, { status: 'PASSED', contentVersion: '5' }), true)
  assert.equal(isCurrentPassedCheck({ contentVersion: '5' }, null), false)
})

test('clipboard is invoked in the click stack before a gated text request resolves', async () => {
  let resolveText, called = false, copied
  const text = new Promise(resolve => { resolveText = resolve })
  class ClipboardItem { constructor(data) { this.data = data } }
  const result = writeClipboardText({ write: async items => { called = true; copied = await (await items[0].data['text/plain']).text() } }, text, ClipboardItem)
  assert.equal(called, true, 'a network await must not consume the WebKit user gesture')
  resolveText('完整正文\n包括折叠部分')
  await result
  assert.equal(copied, '完整正文\n包括折叠部分')
})


test('download affordance requires current sale and package readiness without exposing a cached URL', () => {
  const ready = { id: '90071992547409931', deliveryMode: 'OSS_DOWNLOAD', status: 'ON_SALE', shareState: 'READY' }
  assert.equal(canDownloadPublication(ready), true)
  for (const state of ['PREPARING', 'DELETED']) assert.equal(canDownloadPublication({ ...ready, status: state }), false)
  for (const state of ['NOT_CREATED', 'BUILDING', 'FAILED', 'DISABLED']) assert.equal(canDownloadPublication({ ...ready, shareState: state }), false)
  assert.equal(canDownloadPublication({ ...ready, deliveryMode: 'PUBLIC_PAGE' }), false)
  assert.equal(canDownloadPublication(null), false)
  assert.equal(Object.hasOwn(publicationInput({ ...blankPublication(), title: '资料', ...ready, downloadUrl: 'private-url' }), 'downloadUrl'), false)
})

test('download response rejects unsafe or expired links before browser navigation', () => {
  const valid = { url: 'https://oss.example.invalid/bundle.zip?signature=fixture', expiresInSeconds: 600, assetId: '90071992547409931' }
  assert.equal(checkedDownload(valid), valid)
  for (const url of ['javascript:alert(1)', 'data:text/html,wrong', '/not-direct-oss', 'http://oss.example.invalid/file.zip']) assert.throws(() => checkedDownload({ ...valid, url }), /下载链接无效/)
  assert.throws(() => checkedDownload({ ...valid, expiresInSeconds: 0 }), /下载链接无效/)
  assert.throws(() => checkedDownload(null), /下载链接无效/)
})


test('only the reported topic footer is omitted from editable and outbound copy', () => {
  const footer = '#七年级科学 #科学课件 #课堂互动 #反应时间 #制动距离 #初中科学 #教学资源 #玉米训练营'
  const body = `完整正文\n\n${footer}\n`
  assert.equal(withoutLegacyTopics(body), '完整正文')
  assert.equal(withoutLegacyTopics('说明中有 #反应时间，末尾 #自选话题'), '说明中有 #反应时间，末尾 #自选话题')
  const detail = { ...blankPublication(), title: '课件', postBody: body }
  assert.equal(editablePublication(detail).postBody, '完整正文')
  assert.equal(detail.postBody, body, 'existing evidence is never mutated')
  assert.equal(publicationInput(detail).postBody, '完整正文')
})
test('Baidu plain text handles multiple actual files and absent codes without invented names', () => {
  const shares = [{ shareUrl: 'https://pan.baidu.com/s/first', extractionCode: '', files: [{ remoteFileName: '学生卷.pdf' }, { remoteFileName: '答案卷.pdf' }] }, { shareUrl: 'https://pan.baidu.com/s/second', files: [] }]
  assert.equal(formatBaidu(shares), '通过百度网盘分享的文件：学生卷.pdf、答案卷.pdf\n链接：https://pan.baidu.com/s/first\n\n链接：https://pan.baidu.com/s/second')
})

test('topic settings preserve independent order, explicit clearing and old-record compatibility', () => {
  const body = '真实课堂正文，不附加话题。'
  const detail = { ...blankPublication(), title: '课件', postBody: body, topicKeywords: ['科学课件', '课堂互动'] }
  const form = editablePublication(detail)
  form.topicKeywords = moveItem(form.topicKeywords, 1, -1)
  const input = publicationInput(form)
  assert.deepEqual(input.topicKeywords, ['课堂互动', '科学课件'])
  assert.deepEqual(detail.topicKeywords, ['科学课件', '课堂互动'])
  assert.equal(input.postBody, body)
  assert.deepEqual(publicationInput({ ...form, topicKeywords: [] }).topicKeywords, [])
  const legacy = { ...detail }; delete legacy.topicKeywords
  assert.deepEqual(editablePublication(legacy).topicKeywords, [])
  assert.deepEqual(editablePublication({ ...legacy, topicKeywords: null }).topicKeywords, [])
  assert.deepEqual(editablePublication({ ...legacy, postBody: '#自选话题' }).topicKeywords, [], 'old body text is not parsed into settings')
})

test('topic input rejects invalid rows without treating internal limits as platform rules', () => {
  for (const keywords of [[''], ['  '], ['#科学'], ['＃科学'], ['科学\n课件'], ['科学\u2028课件'], ['科学\u0085课件'], [' 科学'], ['科学 '], ['科学', '科学'], ['a'.repeat(81)], Array.from({ length: 21 }, (_, index) => `话题${index}`)]) {
    assert.throws(() => validatePublication({ ...blankPublication(), title: '课件', topicKeywords: keywords }), /话题关键词/)
  }
  assert.doesNotThrow(() => validateTopicKeywords(['科学课件', 'Classroom tools', 'classroom tools']))
})

test('a topic copy requires the current public version and exact selected row, and returns only its keyword', () => {
  const record = { contentVersion: '90071992547409931', topicKeywords: ['科学课件', '课堂互动'] }
  assert.equal(currentTopicKeyword(record, '90071992547409931', 1, '课堂互动'), '课堂互动')
  assert.throws(() => currentTopicKeyword(record, '90071992547409932', 1, '课堂互动'), /资料已更新/)
  assert.throws(() => currentTopicKeyword({ ...record, topicKeywords: ['课堂互动', '科学课件'] }, record.contentVersion, 1, '课堂互动'), /资料已更新/)
  assert.throws(() => currentTopicKeyword({ ...record, topicKeywords: [] }, record.contentVersion, 0, '科学课件'), /资料已更新/)
})

test('copy reads the same version and never copies another published text version', () => {
  assert.equal(currentMaterialText({ contentVersion: '7', text: '未折叠的完整正文' }, '7', 'BODY'), '未折叠的完整正文')
  assert.throws(() => currentMaterialText({ contentVersion: '8', text: '已更新的正文' }, '7', 'BODY'), /资料已更新/)
})

test('materials keep their query string in older WebViews without URLSearchParams.size', async () => {
  const size = Object.getOwnPropertyDescriptor(URLSearchParams.prototype, 'size')
  const originalFetch = globalThis.fetch
  try {
    delete URLSearchParams.prototype.size
    globalThis.fetch = async url => {
      assert.equal(url, '/public/publications/' + 'a'.repeat(32) + '/materials?kind=BODY')
      return { ok: true, json: async () => ({ code: 200, data: { contentVersion: '7', text: '正文' } }) }
    }
    assert.equal((await getPublicMaterials('a'.repeat(32), { kind: 'BODY' })).data.text, '正文')
  } finally {
    if (size) Object.defineProperty(URLSearchParams.prototype, 'size', size)
    globalThis.fetch = originalFetch
  }
})
