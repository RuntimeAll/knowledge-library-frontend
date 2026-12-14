const fields = [
  'kpIds', 'primaryKpId', 'chapterRefs', 'difficulty', 'difficultyLevel', 'difficultySource',
  'difficultyCoefficient', 'methods', 'goalTypes', 'contextType'
]

export function currentQuestionProjection(question, projection) {
  if (!projection || typeof projection !== 'object') return
  if (Object.hasOwn(projection, 'questionId') && String(projection.questionId) !== String(question.id)) return
  if (Object.hasOwn(projection, 'rowVersion') && (question.rowVersion == null ||
    String(projection.rowVersion) !== String(question.rowVersion))) return
  if (projection.contentRevisionId != null && (question.contentRevisionId == null ||
    String(projection.contentRevisionId) !== String(question.contentRevisionId))) return
  return projection
}

export function questionVersionEvidence(question) {
  const projections = [question.questionV2, question.similarityMetadata, question.record]
  const conflict = projections.some(projection => projection && !currentQuestionProjection(question, projection))
  return {
    conflict,
    hasRevision: relationId(question.contentRevisionId) !== undefined,
    revisionId: relationId(question.contentRevisionId)
  }
}

export function readingMetadata(question) {
  const sources = [
    currentQuestionProjection(question, question.questionV2)?.metadata,
    currentQuestionProjection(question, question.similarityMetadata),
    currentQuestionProjection(question, question.record)?.metadata,
    question.metadata,
    question
  ]
  return Object.fromEntries(fields.flatMap(key => {
    const source = sources.find(value => value && Object.hasOwn(value, key) && value[key] !== undefined)
    return source ? [[key, source[key]]] : []
  }))
}

const contexts = { TRAVEL: '行程', EXPERIMENT: '实验', SCHOOL_FAIR: '校园义卖', SHOPPING: '购物' }
const goals = { QUANTITY_RELATION: '数量关系' }
const methodRoles = { MAIN: '主解法', AUX: '辅助解法' }
const chapterRoles = { PRIMARY: '主章节', SECONDARY: '相关章节' }
const difficultySources = {
  SOURCE_LEVEL: '沿用来源档位', SOURCE_COEFFICIENT: '按来源系数折档', AUTHOR_ESTIMATE: '编题估档', MANUAL: '人工定档'
}
const difficultyBands = { EASY: '基础', MEDIUM: '中等', HARD: '较难' }

const label = (dictionary, code) => Object.hasOwn(dictionary, code) ? dictionary[code] : undefined
const list = value => Array.isArray(value) ? value : []
const displayList = values => [...new Set(values.filter(Boolean))].join('、') || undefined
export const relationId = value => (typeof value === 'string' || Number.isSafeInteger(value)) &&
  /^[1-9][0-9]{0,18}$/.test(String(value)) ? String(value) : undefined

export function questionTeachingMetadata(question) {
  const metadata = readingMetadata(question)
  const points = list(metadata.kpIds).map(relationId).filter(Boolean)
  const primary = relationId(metadata.primaryKpId)
  const difficulty = metadata.difficultyLevel
  const hasLevel = Number.isInteger(difficulty) && difficulty >= 1 && difficulty <= 5
  const coefficient = metadata.difficultyCoefficient
  const chapterNames = new Map(list(question.chapterNames).map(entry => [relationId(entry?.id), entry]))
  const chapters = list(metadata.chapterRefs).flatMap(chapter => {
    const nodeId = relationId(chapter?.nodeId)
    if (!nodeId) return []
    const details = chapterNames.get(nodeId)
    return [{
      nodeId, outlineId: relationId(details?.outlineId), name: details?.name,
      role: label(chapterRoles, chapter.role)
    }]
  })
  const methods = list(metadata.methods).flatMap((method, index) => {
    const name = typeof method?.name === 'string' ? method.name.trim() : ''
    if (!name) return []
    return [{
      order: index + 1, name, role: label(methodRoles, method.role),
      code: typeof method.methodCode === 'string' ? method.methodCode : undefined
    }]
  })
  return {
    primary: primary && points.includes(primary) ? [primary] : [],
    points,
    chapters,
    methods,
    difficulty: hasLevel ? difficulty + ' 星' : label(difficultyBands, metadata.difficulty) || '未标注',
    rows: [
      ['考查目标', displayList(list(metadata.goalTypes).map(goal =>
        label(goals, goal) ?? (typeof goal === 'string' && /[\u3400-\u9fff]/u.test(goal) ? goal.trim() : undefined)))],
      ['题目场景', label(contexts, metadata.contextType)],
      ['定档来源', hasLevel ? label(difficultySources, metadata.difficultySource) : undefined],
      ['原始难度系数', typeof coefficient === 'number' && coefficient >= 0 && coefficient <= 1 ? coefficient : undefined]
    ].filter(([, value]) => value != null)
  }
}
