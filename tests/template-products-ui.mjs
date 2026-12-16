import assert from 'node:assert/strict'
import console from 'node:console'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { createServer as createNetServer } from 'node:net'
import { URL } from 'node:url'
import { createServer } from 'vite'
import { chromium } from 'playwright'

const probe = createNetServer()
await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve))
const port = probe.address().port
await new Promise(resolve => probe.close(resolve))
const server = await createServer({ server: { host: '127.0.0.1', port, strictPort: true, open: false }, logLevel: 'error' })
await server.listen()
const base = 'http://127.0.0.1:' + port
const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 960 } })
const page = await context.newPage()
await context.addCookies([{ name: 'Admin-Token', value: 'isolated-template-fixture', url: base }])
page.setDefaultTimeout(12000)

const productId = '90071992547409931'
const templateVersions = [{ id: '67', experienceId: '39', status: 'PUBLISHED', versionNo: 2 }, { id: '66', experienceId: '39', status: 'PUBLISHED', versionNo: 1 }]
const products = {
  '2570': { id: '2570', title: '三年级每日练习 · 学生版', assetId: '412', audienceRole: 'STUDENT', productVersionNo: 1, publishedInSale: true },
  [productId]: { id: productId, title: '校对后归档的练习', audienceRole: 'TEACHER', productVersionNo: 2 }
}
const current = new Map([
  ['2570', { state: 'BOUND', templateVersionId: '67', rowVersion: 0, source: 'RENDER,ARCHIVE' }],
  [productId, { state: 'EXCLUDED', templateVersionId: null, rowVersion: '4', source: 'MANUAL' }]
])
const templates = [
  { id: '39', name: '每日打卡', experienceType: 'SOURCE_TEMPLATE', status: 'ACTIVE' },
  { id: '40', name: '空模板', experienceType: 'LAYOUT', status: 'ACTIVE' },
  { id: '14', name: '整数思维练习·三栏留白', experienceType: 'LAYOUT', status: 'DISABLED' },
  { id: '41', name: '检查后新绑定模板', experienceType: 'LAYOUT', status: 'ACTIVE' },
  { id: '42', name: '阻断查询失败模板', experienceType: 'LAYOUT', status: 'ACTIVE' }
]
const pageErrors = [], requests = [], writes = []
let conflict = true
let blockerRace = false
const historicalBlockers = [
  { type: 'RENDER_JOB', total: 2, references: [
    { templateVersionId: '28', referenceId: '102' }, { templateVersionId: '28', referenceId: '108' }
  ] },
  { type: 'CLIENT_SUBMISSION', total: 2, references: [
    { templateVersionId: '28', referenceId: '120' }, { templateVersionId: '28', referenceId: '126' }
  ] }
]
const productBlockers = [
  { type: 'MANUAL_BINDING', total: 1, references: [{ templateVersionId: null, referenceId: productId }] },
  { type: 'ARCHIVE_PRODUCT', total: 6, references: ['2570', '2571', '2572', '2573', '2574']
    .map(referenceId => ({ templateVersionId: '67', referenceId })) }
]
let permissions = ['*:*:*']
page.on('pageerror', error => pageErrors.push(error.message))

const json = (route, payload) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(payload) })
await context.route('**/dev-api/**', async route => {
  const req = route.request(), url = new URL(req.url()), path = url.pathname.replace('/dev-api', '')
  requests.push({ path, method: req.method(), params: Object.fromEntries(url.searchParams) })
  if (path === '/getInfo') return json(route, { code: 200, user: { userId: 'fixture', userName: 'fixture', nickName: '模板维护员' }, roles: ['admin'], permissions })
  if (path === '/getRouters') return json(route, { code: 200, data: [{ path: '/knowledge', component: 'Layout', name: 'Knowledge', meta: { title: '知识库管理' }, children: [
    { path: 'experience', component: 'knowledge/experience/index', name: 'KnowledgeExperience', meta: { title: '资料模板' } },
    { path: 'product', component: 'knowledge/product/index', name: 'KnowledgeProduct', meta: { title: '成品库' } }
  ] }] })
  if (path.startsWith('/system/dict/data/type/')) {
    const choices = {
      kb_experience_status: { ACTIVE: '启用' }, kb_experience_version_status: { PUBLISHED: '已发布' },
      kb_audience_role: { STUDENT: '学生版', TEACHER: '教师版' }
    }
    const items = Object.entries(choices[path.split('/').at(-1)] || {}).map(([dictValue, dictLabel]) => ({ dictValue, dictLabel }))
    return json(route, { code: 200, data: items })
  }
  if (path === '/knowledge/experiences') return json(route, { code: 200, rows: templates, total: templates.length })
  if (path.endsWith('/delete-blockers')) {
    const experienceId = path.split('/').at(-2)
    if (experienceId === '39') return json(route, { code: 404, msg: '找不到预检接口' })
    if (experienceId === '42') return json(route, { code: 503, msg: '服务暂不可用' })
    const blockers = experienceId === '14' ? historicalBlockers
      : experienceId === '41' && blockerRace ? productBlockers : []
    return json(route, { code: 200, data: { experienceId, blocked: blockers.length > 0, blockers } })
  }
  if (/^\/knowledge\/experiences\/\d+$/.test(path) && req.method() === 'DELETE') {
    if (path.endsWith('/39')) return json(route, { code: 409, msg: '模板存在关联成品，无法删除' })
    if (path.endsWith('/41')) {
      blockerRace = true
      return json(route, { code: 409, msg: '模板仍有关联成品，请先核对绑定' })
    }
    templates.splice(templates.findIndex(t => t.id === '40'), 1)
    return json(route, { code: 200 })
  }
  if (path === '/knowledge/experiences/39/versions') return json(route, { code: 200, rows: templateVersions, total: templateVersions.length })
  if (path === '/knowledge/experiences/40/versions') return json(route, { code: 200, rows: [], total: 0 })
  if (path === '/knowledge/experiences/40/products') return json(route, { code: 200, rows: [], total: 0 })
  if (path === '/knowledge/experiences/39/products') {
    const filter = url.searchParams.get('templateVersionId'), keyword = url.searchParams.get('keyword')
    if (keyword === '拒绝查询') return json(route, { code: 403, msg: '当前权限无法查看关联成品' })
    const records = [...current].filter(([id, row]) => row.state === 'BOUND' && (!filter || row.templateVersionId === filter)
      && (!keyword || products[id].title.includes(keyword) || id === keyword))
      .map(([id, row]) => ({ ...products[id], ...row, productId: id,
        versionNo: templateVersions.find(version => version.id === row.templateVersionId)?.versionNo }))
    const isPagination = !keyword && !filter && records.length === 1 && records[0].productId === '2570' && writes.length === 0
    return json(route, { code: 200, rows: records, total: isPagination ? 21 : records.length })
  }
  if (path.startsWith('/knowledge/experiences/39/products/')) {
    const id = path.split('/').at(-1)
    if (req.method() === 'PUT') {
      const body = req.postDataJSON()
      writes.push({ id, body })
      const saved = current.get(id)
      if (id === productId && body.templateVersionId === '67' && conflict) {
        conflict = false
        current.set(id, { ...saved, rowVersion: '6' })
        return json(route, { code: 409, msg: '另一位管理员已修改关联' })
      }
      assert.equal(String(body.rowVersion), String(saved.rowVersion))
      const next = { state: body.state, rowVersion: String(BigInt(saved.rowVersion) + 1n),
        templateVersionId: body.templateVersionId || null, source: 'MANUAL' }
      current.set(id, next)
      return json(route, { code: 200, data: next })
    }
    return json(route, { code: 200, data: current.get(id) || { state: 'UNLINKED', rowVersion: 0, templateVersionId: null } })
  }
  if (/^\/knowledge\/product\/\d+$/.test(path)) return json(route, { code: 200, data: products[path.split('/').at(-1)] })
  if (path === '/knowledge/asset/412') return json(route, { code: 200, data: { assetId: '412', contentType: 'text/html', originalName: 'preview.html' } })
  if (path === '/knowledge/asset/412/content') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<p>此为初始成品内容</p>' })
  return json(route, { code: 200, rows: [], total: 0, data: [] })
})

function rowWith(parent, text) {
  return parent.getByRole('row').filter({ hasText: text })
}
async function chooseVersion(loc, text) {
  await loc.locator('.el-select__wrapper').click()
  await page.getByRole('option').filter({ hasText: text }).click()
}
async function closeDrawer(drawer) {
  await drawer.press('Escape')
  await drawer.waitFor({ state: 'hidden' })
}

try {
  await page.goto(base + '/knowledge/experience')
  await rowWith(page, '每日打卡').getByRole('button', { name: '关联成品', exact: true }).click()
  const drawer = page.getByRole('dialog', { name: '每日打卡 · 关联成品', exact: true })
  const original = rowWith(drawer, '三年级每日练习')
  await original.getByText('模板生成').waitFor()
  await original.getByText('成品归档').waitFor()
  await original.getByText('在售', { exact: true }).waitFor()
  if (process.env.TEMPLATE_UI_EVIDENCE) {
    await mkdir(process.env.TEMPLATE_UI_EVIDENCE, { recursive: true })
    await page.screenshot({ path: path.join(process.env.TEMPLATE_UI_EVIDENCE, 'template-products-fixture.png') })
  }
  assert.match(await original.getByRole('link').getAttribute('href'), /\/knowledge\/product\?productId=2570$/)
  const pageTwo = page.waitForResponse(response => new URL(response.url()).searchParams.get('pageNum') === '2')
  await drawer.getByRole('button', { name: /next page|下一页/i }).click()
  await pageTwo
  const versionInput = drawer.locator('.el-form-item').filter({ hasText: '模板版本' })
  await Promise.all([
    page.waitForResponse(response => new URL(response.url()).searchParams.get('templateVersionId') === '67', { timeout: 18000 }),
    chooseVersion(versionInput, '第 2 版')
  ])
  const filter = drawer.getByPlaceholder('名称或成品编号')
  await filter.fill('拒绝查询')
  await drawer.getByRole('button', { name: '搜索', exact: true }).click()
  await drawer.getByText('当前权限无法查看关联成品', { exact: true }).waitFor()
  await filter.fill('')
  await drawer.getByRole('button', { name: '重新读取', exact: true }).click()
  await original.getByRole('button', { name: '预览', exact: true }).click()
  const preview = page.getByRole('dialog', { name: /三年级每日练习.*成品预览/ })
  await preview.frameLocator('iframe').getByText('此为初始成品内容', { exact: true }).waitFor()
  await preview.locator('.el-dialog__headerbtn').click()

  await drawer.getByRole('button', { name: '绑定成品', exact: true }).click()
  let editor = page.getByRole('dialog', { name: '绑定成品', exact: true })
  assert.equal(await editor.getByRole('button', { name: '保存绑定', exact: true }).isDisabled(), true)
  await editor.getByPlaceholder(/输入正式成品编号/).fill(productId)
  await editor.getByRole('button', { name: '核对成品', exact: true }).click()
  await editor.getByText('此前已解绑', { exact: true }).waitFor()
  const versionField = dialog => dialog.locator('.el-form-item').filter({ hasText: '绑定到模板版本' })
  await chooseVersion(versionField(editor), '第 1 版')
  await editor.getByRole('button', { name: '保存绑定', exact: true }).click()
  await editor.waitFor({ state: 'hidden' })
  assert.deepEqual(writes[0], { id: productId, body: { state: 'BOUND', rowVersion: '4', templateVersionId: '66' } })

  await chooseVersion(versionInput, '第 1 版')
  const manual = rowWith(drawer, '校对后归档的练习')
  await manual.getByText('手工绑定').waitFor()
  await manual.getByRole('button', { name: '修改绑定', exact: true }).click()
  editor = page.getByRole('dialog', { name: '修改成品绑定', exact: true })
  await editor.locator('.candidate-title').waitFor()
  await chooseVersion(versionField(editor), '第 2 版')
  await editor.getByRole('button', { name: '保存绑定', exact: true }).click()
  await editor.getByText('另一位管理员已修改关联。请重新读取后再操作', { exact: true }).waitFor()
  assert.equal(await editor.getByRole('button', { name: '保存绑定', exact: true }).isDisabled(), true)
  await editor.getByRole('button', { name: '重新核对', exact: true }).click()
  await editor.locator('.candidate-title').waitFor()
  await chooseVersion(versionField(editor), '第 2 版')
  await editor.getByRole('button', { name: '保存绑定', exact: true }).click()
  await editor.waitFor({ state: 'hidden' })
  assert.deepEqual(writes[2], { id: productId, body: { state: 'BOUND', rowVersion: '6', templateVersionId: '67' } })

  await chooseVersion(versionInput, '第 2 版')
  await manual.getByRole('button', { name: '解绑', exact: true }).click()
  await page.getByRole('button', { name: '确认解绑', exact: true }).click()
  await manual.waitFor({ state: 'hidden' })
  assert.deepEqual(writes[3], { id: productId, body: { state: 'EXCLUDED', rowVersion: '7' } })
  await closeDrawer(drawer)

  await rowWith(page, '每日打卡').getByRole('button', { name: '删除', exact: true }).click()
  await page.getByRole('dialog', { name: '删除确认', exact: true }).getByRole('button', { name: /确定|确认/ }).click()
  await page.locator('.app-container .el-alert').filter({ hasText: '模板存在关联成品，无法删除' }).getByRole('button', { name: '查看关联成品', exact: true }).click()
  await drawer.waitFor()
  await closeDrawer(drawer)

  await rowWith(page, '空模板').getByRole('button', { name: '关联成品', exact: true }).click()
  const empty = page.getByRole('dialog', { name: '空模板 · 关联成品', exact: true })
  await empty.getByText('还没有关联成品', { exact: true }).waitFor()
  await empty.getByRole('button', { name: '绑定成品', exact: true }).waitFor()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForFunction(() => {
    const drawer = globalThis.document.querySelector('[aria-label="空模板 · 关联成品"]')
    const rect = drawer?.getBoundingClientRect()
    return rect && rect.width > 200 && rect.left >= -1 && rect.right <= globalThis.window.innerWidth + 1
  })
  await page.setViewportSize({ width: 1440, height: 960 })
  await closeDrawer(empty)
  await rowWith(page, '空模板').getByRole('button', { name: '删除', exact: true }).click()
  await page.getByRole('dialog', { name: '删除确认', exact: true }).getByRole('button', { name: /确定|确认/ }).click()
  await rowWith(page, '空模板').waitFor({ state: 'hidden' })

  await rowWith(page, '整数思维练习·三栏留白').getByRole('button', { name: '删除', exact: true }).click()
  const blockerDetails = page.getByRole('list', { name: '模板删除阻断明细', exact: true })
  await blockerDetails.getByText('生成任务（2 条）').waitFor()
  await blockerDetails.getByText('制作提交（2 条）').waitFor()
  await blockerDetails.getByText('生成任务 #102，模板版本编号 #28').waitFor()
  await blockerDetails.getByText('制作提交 #126，模板版本编号 #28').waitFor()
  assert.ok(!requests.some(r => r.method === 'DELETE' && r.path === '/knowledge/experiences/14'))
  assert.equal(await page.getByRole('button', { name: '查看关联成品', exact: true }).count(), 0)
  assert.equal(await page.getByRole('dialog', { name: '删除确认', exact: true }).count(), 0)
  if (process.env.TEMPLATE_UI_EVIDENCE) {
    await page.getByRole('region', { name: '模板删除结果', exact: true })
      .screenshot({ path: path.join(process.env.TEMPLATE_UI_EVIDENCE, 'template-delete-blockers-fixture.png') })
  }

  await rowWith(page, '检查后新绑定模板').getByRole('button', { name: '删除', exact: true }).click()
  await page.getByRole('dialog', { name: '删除确认', exact: true }).getByRole('button', { name: /确定|确认/ }).click()
  await blockerDetails.getByText('手工绑定成品（1 条）').waitFor()
  await blockerDetails.getByText(`成品 #${productId}`, { exact: true }).waitFor()
  await blockerDetails.getByText('归档成品（6 条）').waitFor()
  await blockerDetails.getByText('已显示前 5 条。').waitFor()
  assert.equal(requests.filter(r => r.method === 'GET' && r.path.endsWith('/41/delete-blockers')).length, 2)
  assert.equal(requests.filter(r => r.method === 'DELETE' && r.path.endsWith('/41')).length, 1)

  await rowWith(page, '阻断查询失败模板').getByRole('button', { name: '删除', exact: true }).click()
  await page.getByText('未能核对「阻断查询失败模板」的删除条件，请刷新后重试').waitFor()
  assert.ok(!requests.some(r => r.method === 'DELETE' && r.path === '/knowledge/experiences/42'))
  assert.equal(await blockerDetails.count(), 0)

  permissions = ['knowledge:experience:query', 'knowledge:product:query']
  await page.reload()
  await rowWith(page, '每日打卡').getByRole('button', { name: '关联成品', exact: true }).click()
  await drawer.getByText('模板生成').waitFor()
  assert.equal(await drawer.getByRole('button', { name: '绑定成品', exact: true }).count(), 0)
  assert.equal(await drawer.getByRole('button', { name: '解绑', exact: true }).count(), 0)
  assert.deepEqual(pageErrors, [])
  assert.ok(requests.filter(r => r.path === '/knowledge/experiences/39/products').every(r => Number(r.params.pageSize) <= 100))
  console.log('模板关联浏览器通过: 列表分页、版本筛选、拒绝查询、预览、重新绑定、冲突、解绑、历史阻断与明细、删除竞争后刷新、查询失败、旧接口兼容、空模板删除、窄屏、只读权限')
} catch (error) {
  console.error('recent fixture requests:', requests.slice(-12))
  console.error('page errors:', pageErrors)
  console.error('dialog labels:', await page.locator('[role=dialog]').evaluateAll(elements => elements.map(e => [e.getAttribute('aria-label'), e.getAttribute('aria-labelledby'), e.getAttribute('aria-hidden')])))
  console.error('recent page text:', (await page.locator('body').innerText()).slice(-1800))
  throw error
} finally {
  await browser.close()
  await server.close()
}
