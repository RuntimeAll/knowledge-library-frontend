export function buildChapterTree(nodes = []) {
  const rows = (nodes || []).map(node => ({ ...node, children: [] }))
  const byId = new Map(rows.map(node => [String(node.id), node]))
  const roots = []
  for (const node of rows) {
    const parent = byId.get(String(node.parentId))
    if (parent && parent !== node) parent.children.push(node)
    else roots.push(node)
  }

  function sortSiblings(siblings) {
    siblings.sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
    siblings.forEach(node => sortSiblings(node.children))
  }
  sortSiblings(roots)
  return roots
}
