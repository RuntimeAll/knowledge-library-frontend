import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { chromium } from 'playwright'

const port = Number(process.env.PUBLICATION_373_PORT || 5273)
const base = `http://127.0.0.1:${port}`
const server = process.argv.includes('--reuse-isolated') ? null : await createServer({ server: { host: '127.0.0.1', port, strictPort: true, open: false }, logLevel: 'error' })
await server?.listen()
let browser
try {
  browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await context.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort())
  await context.addCookies([{ name: 'Admin-Token', value: 'isolated-373', url: base }])
  const products = ['学生版', '独立答案页', '教师版'].map((title, index) => ({
    productId: String(1821 + index), title, sortOrder: index + 1,
    questions: [], questionListStatus: 'UNKNOWN', evidenceAssetId: null, expectedQuestionCount: null
  }))
  const issues = products.flatMap(({ productId }) => [
    { productId, code: 'QUESTION_LIST_REQUIRED', field: 'products' },
    { productId, code: 'BAIDU_MAPPING_REQUIRED', field: 'baiduShares' }
  ])
  const detail = {
    id: '373', rowVersion: '1', contentVersion: '1', status: 'PREPARING', shareState: 'NOT_CREATED',
    title: '373 发售准备（隔离样本）', postTitle: '示例', postBody: '示例', images: [], referenceSources: [], baiduShares: [],
    permissions: { canEdit: true, canCheck: true, canSale: true },
    products, latestCheck: {
      checkId: '31', contentVersion: '1', status: 'BLOCKED', questionCount: 0, checkedCount: 0,
      blockingCount: 6, noticeCount: 0, items: [], issues
    }
  }
  const commands = []
  await context.route('**/dev-api/**', route => {
    const p = new URL(route.request().url()).pathname.replace('/dev-api', '')
    let body = { code: 200, data: [], rows: [], total: 0 }
    if (p === '/getInfo') body = { code: 200, user: { userId: 'fixture', userName: 'fixture' }, roles: ['admin'], permissions: ['*:*:*'] }
    if (p === '/getRouters') body = { code: 200, data: [{ path: '/knowledge', component: 'Layout', name: 'Knowledge', children: [{ path: 'publication', component: 'knowledge/publication/index', name: 'PublicationList', meta: { title: '发布台' } }] }] }
    if (p === '/knowledge/publications/373') body = { code: 200, data: detail }
    if (p === '/knowledge/publications/373/checks/31') body = { code: 200, data: detail.latestCheck }
    if (route.request().method() !== 'GET') commands.push(p)
    return route.fulfill({ json: body })
  })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(base + '/knowledge/publication/detail/373')
  await page.getByRole('tab', { name: '自检与操作结果' }).click()
  await page.getByText('请核实成品的题目范围，保存后重新自检。', { exact: false }).waitFor()
  await page.getByText('完整题单待核实 · 3 份成品', { exact: true }).waitFor()
  await page.getByText('网盘文件待核实 · 3 份成品', { exact: true }).waitFor()
  assert.equal(await page.getByRole('button', { name: '标为已发售' }).isDisabled(), true)
  if (process.env.PUBLICATION_373_SCREENSHOT) await page.screenshot({ path: process.env.PUBLICATION_373_SCREENSHOT, fullPage: true })
  const teachers = page.locator('li').filter({ hasText: 'ID 1823' })
  await teachers.getByRole('button', { name: '查看题单' }).click()
  await page.locator('[data-product-id="1823"]').getByText('已对照原文件核实完整题单').waitFor()
  await page.getByRole('tab', { name: '自检与操作结果' }).click()
  await teachers.getByRole('button', { name: '查看网盘对应' }).click()
  await page.getByText('请核对：教师版（ID 1823）', { exact: true }).waitFor()
  assert.deepEqual(commands, [], 'navigating from blockers must not write anything')
  assert.deepEqual(errors, [])

  products[0] = {
    ...products[0], questionListStatus: 'VERIFIED', expectedQuestionCount: 1, evidenceAssetId: '91',
    questions: [{ seq: 1, questionId: '9001', title: '样例计算', observedQuestionVersion: '0', observedContentHash: 'a'.repeat(64),
      itemLocator: '学生版第 1 页', answerAvailability: 'NOT_PROVIDED', answerEvidenceNote: '学生卷不印答案' }]
  }
  detail.latestCheck = null
  await page.reload()
  await page.getByRole('tab', { name: '成品与完整题单' }).click()
  const teacher = page.locator('[data-product-id="1823"]')
  await teacher.getByText('教师版 · 题库题单待关联', { exact: false }).click()
  await teacher.getByRole('button', { name: '从同批成品带入题序' }).click()
  await page.getByRole('menuitem', { name: '学生版 · 1 个题位', exact: true }).click()
  await teacher.getByRole('button', { name: '样例计算' }).waitFor()
  assert.equal(await teacher.getByRole('checkbox', { name: '已对照原文件核实完整题单' }).isChecked(), false)
  assert.equal(await teacher.getByPlaceholder('页码/题号').inputValue(), '')
  assert.equal(await teacher.getByPlaceholder('原答案位置或核对依据').inputValue(), '')
  assert.deepEqual(commands, [], 'carrying a question order before save is only a draft')
  assert.deepEqual(errors, [])
  console.log('373: six blockers, both jumps, sale still gated, and draft question order verified in browser')
} finally {
  await browser?.close()
  await server?.close()
}
