const sourceLabels = {
  MANUAL: '手工绑定',
  RENDER: '模板生成',
  CLIENT: '客户端制作',
  ARCHIVE: '成品归档'
}

export function templateProductId(value) {
  const id = String(value ?? '').trim()
  return /^[1-9]\d{0,18}$/.test(id) ? id : null
}

export function templateProductSourceLabels(value) {
  return [...new Set(String(value || '').split(',').map(source => source.trim()).filter(Boolean))]
    .map(source => sourceLabels[source] || source)
}

export function templateProductBindingPayload(state, rowVersion, templateVersionId) {
  if (!['BOUND', 'EXCLUDED'].includes(state)) throw new TypeError('绑定操作无效')
  if ((typeof rowVersion !== 'string' && !Number.isSafeInteger(rowVersion))
    || !/^(0|[1-9]\d{0,18})$/.test(String(rowVersion))) throw new TypeError('请重新读取关联后再操作')
  const payload = { state, rowVersion }
  if (state === 'BOUND' && templateVersionId) {
    payload.templateVersionId = templateProductId(templateVersionId)
    if (!payload.templateVersionId) throw new TypeError('模板版本编号无效')
  }
  return payload
}

export function templateProductRelationError(error, fallback) {
  if (error?.businessCode === 409) return (error.message || '关联已变化') + '。请重新读取后再操作'
  return error?.message || fallback
}
