const definitions = [
  { code: 'QUESTION_LIST_REQUIRED', tab: 'products', title: '完整题单待核实', action: '查看题单' },
  { code: 'BAIDU_MAPPING_REQUIRED', tab: 'drive', title: '网盘文件待核实', action: '查看网盘对应' }
]
const byCode = new Map(definitions.map(group => [group.code, group]))

export function publicationBlockers(issues, products) {
  const groups = new Map(definitions.map(group => [group.code, { ...group, rows: [] }]))
  const productById = new Map(products.map(product => [String(product.productId), product]))
  const otherIssues = []
  for (const issue of issues) {
    const definition = byCode.get(issue.code)
    if (!definition || issue.productId == null) {
      otherIssues.push(issue)
      continue
    }
    const productId = String(issue.productId)
    const product = productById.get(productId)
    groups.get(definition.code).rows.push({
      productId,
      title: product?.title || `成品 ${productId}`,
      present: Boolean(product)
    })
  }
  return { groups: [...groups.values()].filter(group => group.rows.length), otherIssues }
}
