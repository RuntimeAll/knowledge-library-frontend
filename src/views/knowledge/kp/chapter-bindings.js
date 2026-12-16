export function groupOutlineBindings(bindings = []) {
  const groups = new Map()
  for (const binding of bindings || []) {
    const key = String(binding.outlineId)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(binding)
  }
  return groups
}

export function chapterNodeIds(bindings = []) {
  return [...new Set(bindings.filter(row => row.nodeId != null).map(row => String(row.nodeId)))]
}

export function buildChapterBindingPatch(outlineIds, originalBindings, selections) {
  const activeOutlineIds = new Set(outlineIds.map(String))
  const editedOutlineIds = new Set([...originalBindings.keys(), ...selections.keys()])
  const patches = []
  for (const outlineId of editedOutlineIds) {
    const original = chapterNodeIds(originalBindings.get(outlineId))
    const next = activeOutlineIds.has(outlineId) ? selections.get(outlineId) ?? original : []
    if (next.length !== original.length || next.some(nodeId => !original.includes(nodeId))) {
      patches.push({ outlineId, nodeIds: next })
    }
  }
  return patches
}
