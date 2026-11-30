export const compositionSchema = 'kb-composition/v2'

export const nodeLevels = {
  SECTION: '分区',
  CHAPTER: '章',
  SUBSECTION: '节',
  KNOWLEDGE_POINT: '考点',
  TOPIC: '专项',
  DAY: '天',
  GROUP: '题组'
}

export function newComposition() {
  return {
    title: '',
    type: 'EXAM',
    scoringMode: 'NONE',
    requirements: {},
    nodes: [{ nodeId: 'root', level: 'ROOT', parentId: null, title: '', sortOrder: 1 }],
    slots: []
  }
}

export function editableComposition(structure) {
  const { title, type, scoringMode, nodes, slots, requirements = {} } = structure
  return JSON.parse(JSON.stringify({ title, type, scoringMode, nodes, slots, requirements }))
}

export function placedItems(model, parentId) {
  return [
    ...model.nodes.filter(node => node.parentId === parentId).map(node => ({ node, key: 'node:' + node.nodeId, order: node.sortOrder })),
    ...model.slots.filter(slot => slot.nodeId === parentId).map(slot => ({ slot, key: 'slot:' + slot.slotId, order: slot.seq }))
  ].sort((a, b) => a.order - b.order)
}

export function nextPosition(model, parentId) {
  return (placedItems(model, parentId).at(-1)?.order || 0) + 1
}

export function adjustPosition(model, parentId, key, direction) {
  const siblings = placedItems(model, parentId)
  const position = siblings.findIndex(item => item.key === key)
  const current = siblings[position]
  const adjacent = siblings[position + direction]
  if (current && adjacent) {
    setOrder(current, adjacent.order)
    setOrder(adjacent, current.order)
  }
}

function setOrder(item, order) {
  if (item.node) item.node.sortOrder = order
  else item.slot.seq = order
}

export function compositionTree(model) {
  const root = model.nodes.find(node => node.level === 'ROOT')
  if (!root) return []

  const children = new Map(model.nodes.map(node => [node.nodeId, []]))
  for (const node of model.nodes) {
    children.get(node.parentId)?.push({ node, order: node.sortOrder })
  }
  for (const slot of model.slots) {
    children.get(slot.nodeId)?.push({ slot, order: slot.seq })
  }
  return [branch(root)]

  function branch(node) {
    const items = children.get(node.nodeId).sort((a, b) => a.order - b.order)
    return {
      key: 'node:' + node.nodeId,
      label: node.title || '未命名节点',
      children: items.map(item => item.node ? branch(item.node)
        : { key: 'slot:' + item.slot.slotId, label: '题目 #' + item.slot.questionId })
    }
  }
}

export function withoutBlankFields(model) {
  const copy = editableComposition(model)
  for (const node of copy.nodes) {
    removeBlank(node, ['outlineNodeId', 'kpId'])
    if (node.level !== 'DAY') delete node.dayNumber
  }
  for (const slot of copy.slots) {
    removeBlank(slot, ['score'])
    if (!slot.partScores?.length) delete slot.partScores
  }
  removeBlank(copy.requirements, ['expectedSlotCount', 'expectedDayCount', 'expectedTotalScore'])
  if (!Object.keys(copy.requirements).length) delete copy.requirements
  return copy
}

function removeBlank(record, keys) {
  for (const key of keys) {
    if (record[key] == null || record[key] === '') delete record[key]
  }
}
