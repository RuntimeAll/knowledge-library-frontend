export function folderTree(folders, exclude) {
  const entries = new Map(folders.map(f => [f.id, { ...f, children: [] }]))
  const roots = []
  for (const f of entries.values()) {
    if (f.id === exclude) continue
    const parent = entries.get(f.parentId)
    if (parent) parent.children.push(f)
    else roots.push(f)
  }
  const sort = (arr) => {
    arr.sort((a,b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name,'zh-CN',{numeric:true}))
    arr.forEach(f => sort(f.children))
    return arr
  }
  return sort(roots)
}
export function teacherUrl(id) {
  const url = new URL(import.meta.env.DEV ? 'http://127.0.0.1:4196/courseware' : 'https://task.jpjia.cn/beike/courseware')
  if (id) url.searchParams.set('id', id)
  return url.href
}
export function legacyUrl(path) {
  if (!path || path.split('/').some(p => !p || p === '..' || p === '.')) return ''
  return 'https://www.jpjia.cn/simple/' + path.split('/').map(encodeURIComponent).join('/')
}
