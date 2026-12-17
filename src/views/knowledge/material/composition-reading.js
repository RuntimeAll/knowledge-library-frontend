export function sectionDisplayTitle(title) {
  return (title || '').replace(/\s*[（(]\s*续\s*[）)]\s*$/, '').trim()
}

export function displayIntegerScore(score) {
  if (typeof score === 'string' && /^\d+(?:\.0+)?$/.test(score.trim())) score = Number(score)
  return Number.isSafeInteger(score) && score >= 0 ? score : null
}

export function compositionTree(nodes) {
  const copies = new Map(nodes.map(node => [node.nodeId, { ...node, title: sectionDisplayTitle(node.title), children: [] }]))
  const roots = []
  for (const node of [...copies.values()].sort((a, b) => a.sortOrder - b.sortOrder)) {
    const parent = copies.get(node.parentId)
    if (parent) parent.children.push(node)
    else roots.push(node)
  }
  return roots
}

// For the full view, order child sections and direct slots together on their shared sequence.
export function compositionSlots(tree, slots, selectedNode) {
  if (selectedNode) return slots.filter(slot => slot.nodeId === selectedNode).sort((a, b) => a.seq - b.seq)
  const byNode = new Map()
  for (const slot of slots) {
    if (!byNode.has(slot.nodeId)) byNode.set(slot.nodeId, [])
    byNode.get(slot.nodeId).push(slot)
  }
  function inside(node) {
    const entries = [
      ...node.children.map(child => ({ order: child.sortOrder, node: child })),
      ...(byNode.get(node.nodeId) ?? []).map(slot => ({ order: slot.seq, slot }))
    ]
    return entries.sort((a, b) => a.order - b.order).flatMap(entry => entry.slot ? [entry.slot] : inside(entry.node))
  }
  return tree.flatMap(inside)
}

export function previewPositions(tree, slots, continuousNumbering = false) {
  const headings = new Map()
  function visit(node, parents) {
    const path = node.level === 'ROOT' ? parents : [...parents, node.title]
    headings.set(node.nodeId, path.join(' / '))
    node.children.forEach(child => visit(child, path))
  }
  tree.forEach(node => visit(node, []))
  return compositionSlots(tree, slots).map((slot, index) => ({
    ...slot,
    section: headings.get(slot.nodeId) || '',
    displayNumber: continuousNumbering ? index + 1 : slot.seq
  }))
}
