export const isCourseAdmin = id => String(id) === '1'

// Attach to the existing data catalogue after user info and menu retrieval.
// Never extend a user's roles or reuse the general product-edit entitlement.
export function courseMenus(routes, id) {
  return routes.map(route => {
    if (route.path !== '/knowledge' || !route.children) return route
    const children = route.children.filter(r => !['courseware', '/knowledge/courseware'].includes(r.path))
    if (isCourseAdmin(id)) {
      const after = children.findIndex(r => r.path === 'product')
      children.splice(after < 0 ? children.length : after + 1, 0, {
        name: 'KnowledgeCourseware', path: 'courseware', component: 'knowledge/courseware/index',
        meta: { title: '课件管理', icon: 'education', noCache: true }
      })
    }
    return { ...route, children }
  })
}
