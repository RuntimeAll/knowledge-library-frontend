export function canReviewPdf(product) {
  return product?.questionListStatus === 'UNKNOWN'
    && Array.isArray(product.questions) && product.questions.length === 0
    && (product.frozenQuestionCount == null || product.frozenQuestionCount === 0)
}

export function hasPdfReviewInput(product) {
  return product?.questionListStatus === 'UNKNOWN' && Array.isArray(product.questions) && product.questions.length === 0
    && (product.expectedQuestionCount != null || product.evidenceAssetId != null)
}

export function pdfArchiveId(record, product) {
  if (!canReviewPdf(product) || String(record?.id) !== String(product.productId)
    || !Array.isArray(record.questionRefs) || record.questionRefs.length) {
    throw new Error('请核对本版成品的冻结题单；已有冻结题单时请沿用原题单。')
  }
  const assetId = String(record.assetId)
  if (!/^[1-9]\d*$/.test(assetId)) throw new Error('本版成品缺少可用的归档 PDF。')
  if (product.evidenceAssetId != null && String(product.evidenceAssetId) !== assetId) {
    throw new Error('已填写的证据资产与本版 PDF 不一致，请先核对已登记的证据。')
  }
  return assetId
}

export function archivedPdf(asset, assetId) {
  if (String(asset?.assetId) !== assetId || asset.contentType !== 'application/pdf' || asset.status !== 'READY'
    || !/^[1-9]\d*$/.test(String(asset.fileSize)) || !/^[a-f0-9]{64}$/i.test(asset.sha256)) {
    throw new Error('该成品版本须有可用且具备完整校验信息的归档 PDF，才能按 PDF 登记。')
  }
  return { id: assetId, name: asset.originalName, size: String(asset.fileSize) }
}

export function pdfReviewInput(assetId, count, basis) {
  const note = basis.trim()
  if (!/^[1-9]\d*$/.test(String(count)) || Number(count) > 2147483647) {
    throw new Error('请输入实际核对的正整数题位数（最多 2147483647）。')
  }
  if (!note || note.length > 1000) throw new Error('请填写逐页核对依据（1–1000 字）。')
  return { expectedQuestionCount: Number(count), evidenceAssetId: String(assetId), note }
}
