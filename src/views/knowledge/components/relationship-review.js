export const questionIssues = {
  MISSING_KP: '无考点',
  MISSING_PRIMARY: '主考点待核',
  MISSING_CONTENT_REVISION: '缺少内容修订号',
  NEEDS_REVIEW: '题元待核'
}

export const chapterIssues = {
  MISSING: '缺少教材章节',
  CONFLICT: '章节关系异常',
  NEEDS_REVIEW: '教材章节待核'
}

export function questionIssueLabels(review) {
  if (!review) return []
  return [
    review.missingKp && questionIssues.MISSING_KP,
    review.missingPrimary && questionIssues.MISSING_PRIMARY,
    review.missingContentRevision && questionIssues.MISSING_CONTENT_REVISION
  ].filter(Boolean)
}

export function chapterIssueLabels(review) {
  if (!review) return []
  return [
    review.missingChapter && chapterIssues.MISSING,
    review.chapterConflict && chapterIssues.CONFLICT
  ].filter(Boolean)
}

const chapterReasons = {
  MISSING_CHAPTER: '该教材缺少已核实章节',
  INVALID_TEXTBOOK: '教材未确认或学科不符',
  INVALID_CHAPTER_TEXTBOOK: '章节所在教材未确认或学科不符',
  MISSING_TEXTBOOK_BACKLINK: '已挂章节，考点缺少教材归属'
}

export function chapterIssueLabel(code) {
  return Object.hasOwn(chapterReasons, code) ? chapterReasons[code] : '教材章节关系待核'
}
