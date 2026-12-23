import { compositionSlots, compositionTree } from '../material/composition-reading.js'

export function decimal(value, minimum = 1) {
  if (typeof value === 'number' && !Number.isSafeInteger(value)) return false
  return ['string','number'].includes(typeof value) && /^(0|[1-9]\d{0,18})$/.test(String(value))
    && BigInt(value) >= minimum && BigInt(value) <= 9223372036854775807n
}
function requireValue(ok) {
  if (!ok) throw new Error('无法确认指定的卷版、题位或小问')
}
export function rowsOf(data, id, version) {
  requireValue(data?.schemaVersion === 'kb-composition/v2' && data.type === 'EXAM'
    && String(data.compositionId) === id && String(data.structureVersion) === version
    && Array.isArray(data.nodes) && Array.isArray(data.slots) && data.slots.length <= 500)
  const tree = compositionTree(data.nodes)
  requireValue(tree.length === 1)
  const rows = compositionSlots(tree, data.slots)
  requireValue(rows.length === data.slots.length && new Set(rows.map(item => item.slotId)).size === rows.length)
  return rows.map(({ slotId, questionId }, index) => {
    requireValue(typeof slotId === 'string' && slotId.trim() && decimal(questionId))
    return { slotId, questionId: String(questionId), number: index + 1, materialId: id, structureVersion: Number(version) }
  })
}

export function selection(row, part, data) {
  requireValue(data && String(data.compositionId) === row.materialId && data.structureVersion === row.structureVersion
    && data.number === row.number && data.slotId === row.slotId && String(data.questionId) === row.questionId)
  if (data.usable !== true || data.eligible !== true || data.scope === 'POSITION_ONLY') return null
  requireValue(Array.isArray(data.missing) && !data.missing.length && decimal(data.rowVersion, 0)
    && /^[a-f0-9]{64}$/.test(data.contentHash) && typeof data.stemHtml === 'string'
    && (data.contentRevisionId == null || decimal(data.contentRevisionId))
    && (data.partKey ?? '') === part && data.scope === (part ? 'CURRENT_PART' : 'CURRENT_QUESTION'))
  const keys = data.partKeys || []
  requireValue(Array.isArray(keys) && keys.every(k => typeof k === 'string' && /^[\w.-]{1,64}$/.test(k))
    && new Set(keys).size === keys.length)
  if (part) requireValue(keys.includes(part) && decimal(data.contentRevisionId) && data.partHtml?.trim())
  else requireValue(data.stemHtml.trim())
  const {materialId, structureVersion, slotId} = row
  return {
    questionId: row.questionId, rowVersion: String(data.rowVersion), contentHash: data.contentHash,
    ...(data.contentRevisionId == null ? {} : {contentRevisionId: String(data.contentRevisionId)}),
    itemLocator: { sourceSlot: { materialId, structureVersion, slotId }, ...(part ? {partKey: part} : {}) }
  }
}

export function isSameVersion(a, b) {
  return ['questionId','rowVersion','contentRevisionId','contentHash'].every(k => a?.[k] === b?.[k])
}

export function originalFiles(data, row, binding) {
  requireValue(String(data?.compositionId) === row.materialId && data.structureVersion === row.structureVersion
    && Array.isArray(data.originalAssetIds) && data.originalAssetIds.length && data.originalAssetIds.every(id => decimal(id)))
  const positions = data.positions.filter(p => p.slotId === row.slotId)
  const position = positions[0]
  requireValue(positions.length === 1 && position.number === row.number && String(position.questionId) === row.questionId
    && String(position.questionVersion) === binding.rowVersion)
  return data.originalAssetIds
}
