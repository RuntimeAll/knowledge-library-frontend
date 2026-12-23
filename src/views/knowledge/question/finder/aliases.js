export function canMaintain(type, allow) {
  const target = { KP: 'kp', METHOD: 'question' }[type]
  return !!target && ['query', 'edit'].every(op => allow('knowledge:' + target + ':' + op))
}

export function aliasPayload(data, option) {
  if (!option || !data.subject || option.subject !== data.subject || typeof option.id !== 'string' || !/^[1-9]\d*$/.test(option.id))
    throw new Error('请选定同学科已有对象。')
  if (!data.word.trim() || !data.source.trim()) throw new Error('请填写别名原词和原文依据。')
  if (data.kind === 'OLD_CODE' && !data.scope.trim()) throw new Error('旧编码必须有版本和适用范围。')
  return { ...data, targetId: option.id }
}

export function aliasReceipt(reply, status, expected) {
  if (typeof reply?.id !== 'string' || !/^[1-9]\d*$/.test(reply.id)
    || (expected && expected !== reply.id) || reply.status !== status) throw new Error('未收到对应状态回执，请先核对登记结果。')
  return { id: reply.id, status: reply.status }
}
