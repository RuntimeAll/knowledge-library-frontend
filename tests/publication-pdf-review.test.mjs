import assert from 'node:assert/strict'
import test from 'node:test'
import { archivedPdf, canReviewPdf, hasPdfReviewInput, pdfArchiveId, pdfReviewInput } from '../src/views/knowledge/publication/publicationPdfReview.js'
import { publicationInput } from '../src/views/knowledge/publication/publicationCommand.js'
import { blankPublication, editablePublication, saleConfirmation } from '../src/views/knowledge/publication/publicationState.js'
import { questionOrderSources } from '../src/views/knowledge/publication/questionOrderReuse.js'

const product = { productId: '90071992547409932', questionListStatus: 'UNKNOWN', sortOrder: 1, questions: [] }
const record = { id: product.productId, assetId: '90071992547409933', questionRefs: [] }
const asset = { assetId: record.assetId, status: 'READY', contentType: 'application/pdf',
  fileSize: '12345', sha256: 'a'.repeat(64), originalName: '原卷.pdf' }

test('uses the exact archived asset and requires explicit PDF count and basis', () => {
  const assetId = pdfArchiveId(record, product)
  assert.deepEqual(archivedPdf(asset, assetId), { id: assetId, name: '原卷.pdf', size: '12345' })
  for (const count of ['', '0', '-1', '1.1', '1e2', '2147483648']) {
    assert.throws(() => pdfReviewInput(assetId, count, '逐页计数'), /正整数题位数/)
  }
  assert.throws(() => pdfReviewInput(assetId, '1', '  '), /逐页核对依据/)
  const input = pdfReviewInput(assetId, '17', ' 第1至6页，共17道题 ')
  const form = { ...blankPublication(), products: [{ ...product, ...input }] }
  assert.deepEqual(publicationInput(form).products, [{
    ...product, expectedQuestionCount: 17, evidenceAssetId: assetId, note: '第1至6页，共17道题'
  }])
  assert.deepEqual(publicationInput(form).baiduShares, [])
})

test('rejects a different version, frozen or linked lists, wrong evidence and unavailable or invalid assets', () => {
  assert.throws(() => pdfArchiveId({ ...record, id: '3' }, product))
  assert.throws(() => pdfArchiveId({ ...record, questionRefs: null }, product))
  assert.throws(() => pdfArchiveId({ ...record, questionRefs: [{ questionId: '18' }] }, product))
  assert.throws(() => pdfArchiveId(record, { ...product, evidenceAssetId: '22' }), /证据资产/)
  for (const override of [{ frozenQuestionCount: 1 }, { questions: [{ questionId: '2' }] },
    { questionListStatus: 'NOT_APPLICABLE' }, { questionListStatus: 'VERIFIED' }]) {
    assert.equal(canReviewPdf({ ...product, ...override }), false)
    assert.throws(() => pdfArchiveId(record, { ...product, ...override }))
  }
  for (const override of [{ assetId: '22' }, { contentType: 'text/html' }, { status: 'FAILED' },
    { sha256: 'fake' }, { fileSize: '0' }]) {
    assert.throws(() => archivedPdf({ ...asset, ...override }, asset.assetId), /归档 PDF/)
  }
})

test('keeps PDF count or evidence out of automatic question-order reuse', () => {
  const source = { productId: '12', questionListStatus: 'VERIFIED', expectedQuestionCount: 1,
    questions: [{ seq: 1, questionId: '34', observedQuestionVersion: '0', observedContentHash: asset.sha256 }] }
  assert.deepEqual(questionOrderSources([source], product), [source])
  for (const override of [{ expectedQuestionCount: 1 }, { evidenceAssetId: asset.assetId }]) {
    const draft = { ...product, ...override }
    assert.equal(hasPdfReviewInput(draft), true)
    assert.deepEqual(questionOrderSources([source], draft), [])
  }
})

test('renders sale confirmation from real check outcomes and detail resolves version names without changing input', () => {
  const detail = { ...blankPublication(), products: [product], deliveryMode: 'PUBLIC_PAGE',
    relationsSummary: { items: [{ objectType: 'PRODUCT', objectId: product.productId, name: '学生卷' }] } }
  assert.equal(editablePublication(detail).products[0].title, '学生卷')
  assert.equal(Object.hasOwn(publicationInput(editablePublication(detail)).products[0], 'title'), false)
  const notice = { code: 'QUESTION_LIST_NOT_LINKED' }
  const pdfOnly = saleConfirmation(detail, { questionCount: 0, notices: [notice] })
  assert.match(pdfOnly, /已核对 PDF 实际题位，题库关联待补/)
  assert.doesNotMatch(pdfOnly, /批准|完整题单/)
  const linked = saleConfirmation({ deliveryMode: 'OSS_DOWNLOAD' }, {
    questionCount: 3, items: [{ publicationOnly: true }], notices: [notice]
  })
  assert.match(linked, /仍为草稿/)
  assert.match(linked, /已有有效批准可复用/)
  assert.match(linked, /OSS 下载发布包/)
  assert.doesNotMatch(saleConfirmation(detail, { questionCount: 0 }), /批准|PDF 实际题位/)
})
