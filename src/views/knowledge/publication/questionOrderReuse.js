const isCourseware = product => product?.resourceType === 'COURSEWARE'
const hasId = value => value != null && String(value).length > 0

function canFill(product) {
  return hasId(product?.productId) && !isCourseware(product)
    && product.questionListStatus === 'UNKNOWN'
    && (product.frozenQuestionCount == null || product.frozenQuestionCount === 0)
    && product.expectedQuestionCount == null && product.evidenceAssetId == null
    && Array.isArray(product.questions) && product.questions.length === 0
}

function hasVerifiedOrder(product) {
  return hasId(product?.productId) && !isCourseware(product)
    && product.questionListStatus === 'VERIFIED'
    && Array.isArray(product.questions) && product.questions.length > 0
    && Number(product.expectedQuestionCount) === product.questions.length
    && product.questions.every((question, index) => Number(question?.seq) === index + 1
      && hasId(question.questionId) && hasId(question.observedQuestionVersion)
      && /^[0-9a-f]{64}$/i.test(question.observedContentHash))
}

function canCopy(target, source) {
  return canFill(target) && hasVerifiedOrder(source)
    && String(target.productId) !== String(source.productId)
}

export function questionOrderSources(products, target) {
  return canFill(target) ? products.filter(source => canCopy(target, source)) : []
}

export function makeQuestionOrderDraft(target, source) {
  if (!canCopy(target, source)) return null
  return {
    questionListStatus: 'UNKNOWN',
    expectedQuestionCount: null,
    evidenceAssetId: null,
    questions: source.questions.map(({ seq, questionId, title, observedQuestionVersion, observedContentHash }) => ({
      seq: Number(seq),
      questionId: String(questionId),
      title,
      observedQuestionVersion: String(observedQuestionVersion),
      observedContentHash,
      itemLocator: null,
      answerAvailability: 'UNKNOWN',
      answerEvidenceNote: null
    }))
  }
}
