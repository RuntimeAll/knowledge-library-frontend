import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { chromium } from 'playwright'

const server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false }, logLevel: 'error' })
await server.listen()
const origin = new URL(server.resolvedUrls.local[0]).origin
const browser = await chromium.launch({ headless: true })
const context = await browser.newContext()
await context.addCookies([{ name: 'Admin-Token', value: 'isolated-product-delete-fixture', url: origin }])
const page = await context.newPage()
const archivePath = '/knowledge/product'
const hotId = '1753'
const freeId = '90071992547409931'
const conflictId = '1588'
const missingId = '1671'
const record = (id, title, rowVersion) => ({
  id, rootProductId: id, versionNo: 2, rowVersion, title,
  profile: { catalogStatus: 'DRAFT' }, questionRefs: [], referenceSources: []
})
const inventory = new Map([
  [hotId, record(hotId, '科学练习学生版', '0')],
  [freeId, record(freeId, '独立可删除成品', '90071992547409935')],
  [conflictId, record(conflictId, '有在售引用成品', '2')],
  [missingId, record(missingId, '网络失败后可核实成品', '7')]
])
const deletes = [], errors = []
let mayDelete = true
const json = (route, body) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) })
await context.route('**/dev-api/**', async route => {
  const req = route.request()
  const url = new URL(req.url()), target = url.pathname.replace('/dev-api', '')
  if (target === '/getInfo') return json(route, { code: 200, roles: ['admin'], user: { userId: 'fixture', userName: 'fixture' }, permissions:
    mayDelete ? ['*:*:*'] : ['knowledge:product:list', 'knowledge:product:query'] })
  if (target === '/getRouters') return json(route, { code: 200, data: [{ path: '/knowledge', component: 'Layout', name: 'Knowledge',
    children: [
      { path: 'product', component: 'knowledge/product/index', name: 'KnowledgeProduct', meta: { title: '成品库' } },
      { path: 'experience', component: 'knowledge/experience/index', name: 'KnowledgeExperience', meta: { title: '资料模板' } }
    ] }] })
  if (target === '/knowledge/product/list') {
    const rows = [...inventory.values()].filter(item => item.profile.catalogStatus !== 'RETIRED')
    return json(route, { code: 200, rows, total: rows.length })
  }
  if (target === '/knowledge/experiences') return json(route, { code: 200, rows: [{ id: '39', name: '关联测试模板', experienceType: 'SOURCE_TEMPLATE', status: 'ACTIVE' }], total: 1 })
  if (target === '/knowledge/experiences/39/products') {
    const rows = [inventory.get(hotId)].filter(product => product?.profile.catalogStatus === 'DRAFT')
      .map(product => ({ productId: product.id, title: product.title, source: 'MANUAL', rowVersion: '1' }))
    return json(route, { code: 200, rows, total: rows.length })
  }
  const remove = /^\/knowledge\/product\/(\d+)\/from-library$/.exec(target)
  if (remove && req.method() === 'DELETE') {
    const id = remove[1]
    deletes.push({ id, rowVersion: url.searchParams.get('rowVersion') })
    if (id === conflictId) return json(route, { code: 409, msg: '该成品关联在售发布，请先撤回' })
    if (id === hotId) {
      inventory.get(id).profile.catalogStatus = 'RETIRED'
      return json(route, { code: 200, data: { mode: 'RETIRED' } })
    }
    inventory.delete(id)
    if (id === missingId) return route.abort('failed')
    return json(route, { code: 200, data: { mode: 'DELETED' } })
  }
  const detail = /^\/knowledge\/product\/(\d+)$/.exec(target)
  if (detail && req.method() === 'GET') {
    const entry = inventory.get(detail[1])
    return json(route, entry ? { code: 200, data: entry } : { code: 404, msg: '记录不存在' })
  }
  if (target === '/knowledge/product-library/options') return json(route, { code: 200, data: { resourceTypes: [] } })
  if (target === '/knowledge/product-library/list') return json(route, { code: 200, data: { rows: [], total: 0 } })
  return json(route, { code: 200, data: [], rows: [], total: 0 })
})
const filenameDialog = tab => tab.getByRole('dialog', { name: '文件详情', exact: true })
const confirmation = tab => tab.getByRole('dialog', { name: '删除确认' })
const deleteButton = tab => filenameDialog(tab).getByRole('button', { name: '删除成品', exact: true })
async function openDelete(tab, id) {
  await deleteButton(tab).click()
  await confirmation(tab).getByText(new RegExp('#' + id + '，第 2 版')).waitFor()
}
async function openArchive(id) {
  await page.goto(`${origin}${archivePath}?productId=${id}&keep=list`)
  await filenameDialog(page).waitFor()
}

try {
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(`${origin}/knowledge/experience`)
  await page.getByRole('row').filter({ hasText: '关联测试模板' }).getByRole('button', { name: '关联成品' }).click()
  const drawer = page.getByRole('dialog', { name: /关联测试模板/ })
  const [popup] = await Promise.all([
    page.waitForEvent('popup'),
    drawer.getByRole('link', { name: '科学练习学生版' }).click()
  ])
  await openDelete(popup, hotId)
  await confirmation(popup).getByRole('button', { name: '取消' }).click()
  await confirmation(popup).waitFor({ state: 'hidden' })
  assert.equal(deletes.length, 0)
  await openDelete(popup, hotId)
  await confirmation(popup).getByRole('button', { name: '删除成品' }).click()
  await filenameDialog(popup).waitFor({ state: 'hidden' })
  await popup.waitForURL(url => !url.searchParams.has('productId'))
  await popup.getByText('已移出成品库，冻结记录保留', { exact: true }).waitFor()
  assert.deepEqual(deletes[0], { id: hotId, rowVersion: '0' })
  await popup.close()
  await page.bringToFront()
  // Dispatch on the visible parent as headless context does not always change tab visibility.
  await page.evaluate(() => globalThis.document.dispatchEvent(new globalThis.Event('visibilitychange')))
  await drawer.getByText('还没有关联成品', { exact: true }).waitFor()
  assert.equal(await drawer.getByRole('link', { name: '科学练习学生版' }).count(), 0)

  await openArchive(freeId)
  await openDelete(page, freeId)
  await confirmation(page).getByRole('button', { name: '删除成品' }).click()
  await filenameDialog(page).waitFor({ state: 'hidden' })
  await page.waitForURL(url => !url.searchParams.has('productId') && url.searchParams.get('keep') === 'list')
  assert.deepEqual(deletes[1], { id: freeId, rowVersion: '90071992547409935' })
  await page.getByRole('row').filter({ hasText: '有在售引用成品' }).waitFor()
  assert.equal(await page.getByRole('row').filter({ hasText: '独立可删除成品' }).count(), 0)

  await openArchive(conflictId)
  await openDelete(page, conflictId)
  await confirmation(page).getByRole('button', { name: '删除成品' }).click()
  await page.getByText('该成品关联在售发布，请先撤回', { exact: true }).waitFor()
  assert.equal(await filenameDialog(page).isVisible(), true)
  assert.equal(new URL(page.url()).searchParams.get('productId'), conflictId)

  await openArchive(missingId)
  await openDelete(page, missingId)
  await confirmation(page).getByRole('button', { name: '删除成品' }).click()
  await filenameDialog(page).waitFor({ state: 'hidden' })
  await page.getByText('成品已删除', { exact: true }).waitFor()

  await openArchive(hotId)
  assert.equal(await deleteButton(page).count(), 0)
  mayDelete = false
  await openArchive(conflictId)
  assert.equal(await deleteButton(page).count(), 0)
  assert.deepEqual(deletes.map(action => action.id), [hotId, freeId, conflictId, missingId])
  assert.deepEqual(errors, [])
  console.log('PASS: template deep link, cancel, retirement, physical delete, safe IDs, list refresh, conflict, unknown result, permissions')
} finally {
  await browser.close()
  await server.close()
}
