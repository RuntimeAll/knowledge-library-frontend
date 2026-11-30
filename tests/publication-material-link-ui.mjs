import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const base = 'http://127.0.0.1:5273'
const browser = await chromium.launch({ headless: true })
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base })
  await context.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort())
  await context.addCookies([{ name: 'Admin-Token', value: 'isolated-material-link', url: base }])
  const detail = {
    id: '373', rowVersion: '1', contentVersion: '1', status: 'PREPARING', shareState: 'NOT_CREATED', deliveryMode: 'PUBLIC_PAGE',
    title: '373 · 应急发售样本', postTitle: '示例', postBody: '示例', images: [{ assetId: '914', sortOrder: 1, caption: '原始宣传图' }], referenceSources: [], baiduShares: [],
    products: ['学生版', '独立答案页', '教师版'].map((title, index) => ({
      productId: String(1821 + index), title, questionListStatus: 'UNKNOWN', questions: []
    })),
    permissions: { canEdit: true, canCheck: true, canSale: true },
    latestCheck: { checkId: '31', contentVersion: '1', status: 'BLOCKED', questionCount: 0, checkedCount: 0,
      blockingCount: 2, noticeCount: 0, items: [], issues: [{ productId: '1821', code: 'QUESTION_LIST_REQUIRED', field: 'products' },
        { productId: '1821', code: 'BAIDU_MAPPING_REQUIRED', field: 'baiduShares' }] }
  }
  const operationId = '9223372036854775806'
  const url = `${base}/public/publications/material-links/373/${operationId}/${'a'.repeat(64)}`
  const requests = []
  let active = false, loseResponse = true, readOnly = false, linkReads = 0, unsafeUrl = null
  function materialLink() {
    return { url: active ? unsafeUrl || url : null, contentVersion: detail.contentVersion, operationId: active ? operationId : null, active,
      saleMode: active ? 'EXPEDITED' : null, saleStatus: active ? 'ON_SALE' : null,
      deferredWork: active && detail.status === 'PREPARING' ? [
        { code: 'QUESTION_CATALOG_REVIEW', status: 'PENDING', title: '补齐成品题单并完成题目独立审核' }
      ] : []
    }
  }
  await context.route('**/dev-api/**', route => {
    const request = route.request()
    const path = new URL(request.url()).pathname.replace('/dev-api', '')
    let body = { code: 200, data: [], rows: [], total: 0 }
    if (path === '/getInfo') body = { code: 200, user: { userId: 'fixture', userName: 'fixture' }, roles: ['fixture'],
      permissions: readOnly ? ['knowledge:publication:query'] : ['knowledge:publication:query', 'knowledge:publication:sale'] }
    if (path === '/getRouters') body = { code: 200, data: [{ path: '/knowledge', component: 'Layout', name: 'Knowledge',
      children: [{ path: 'publication', component: 'knowledge/publication/index', name: 'PublicationList', meta: { title: '发布台' } }] }] }
    if (path === '/knowledge/publications/373') body = { code: 200, data: detail }
    if (path === '/knowledge/publications/373/checks/31') body = { code: 200, data: detail.latestCheck }
    if (path === '/knowledge/publications/373/material-link' && request.method() === 'GET') {
      linkReads++
      body = { code: 200, data: materialLink() }
    }
    if (path.startsWith('/knowledge/publications/373/') && request.method() === 'POST') {
      requests.push({ path, command: request.postDataJSON() })
      if (path.endsWith('/material-link')) {
        if (!detail.baiduShares.length) return route.fulfill({ json: { code: 422, msg: '每份PDF需有已核实的百度网盘文件及同大小的对应原件', data: { code: 'MATERIAL_LINK_BLOCKED' } } })
        active = true
        if (loseResponse) { loseResponse = false; return route.abort() }
      }
      if (path.endsWith('/material-link/revoke')) active = false
      body = { code: 200, data: materialLink() }
    }
    return route.fulfill({ json: body })
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(15000)
  await page.goto(base + '/knowledge/publication/detail/373')
  const panel = page.locator('.material-link')
  const issue = panel.getByRole('button', { name: '应急发售', exact: true })
  const open = panel.getByRole('link', { name: '打开应急发售链接' })
  const revoke = panel.getByRole('button', { name: '撤回应急发售' })
  const sale = page.getByRole('button', { name: '标为已发售', exact: true })
  await issue.waitFor()
  assert.equal(await sale.isDisabled(), true)
  await issue.click()
  await page.getByText('请先核实成品原件、发布图文和每份成品的百度网盘文件对应', { exact: false }).waitFor()
  await page.getByRole('button', { name: '取消', exact: true }).click()
  assert.equal(requests.length, 0)
  await panel.getByText('3 份成品缺少已核实的网盘对应、文件编号或字节数。', { exact: true }).waitFor()
  await panel.getByRole('button', { name: '去补网盘对应' }).click()
  assert.equal(await page.getByRole('tab', { name: '百度网盘文件对应' }).getAttribute('aria-selected'), 'true')
  await issue.click()
  await page.getByRole('button', { name: '确认应急发售', exact: true }).click()
  await page.getByText('每份PDF需有已核实的百度网盘文件及同大小的对应原件', { exact: true }).first().waitFor()
  assert.equal(requests.length, 1)
  assert.equal(await open.count(), 0)
  assert.equal(active, false)
  detail.baiduShares = [{ shareUrl: 'https://pan.baidu.com/s/verified-373-fixture', extractionCode: '0000', sortOrder: 1,
    files: detail.products.map(({ productId, title }) => ({ productId, remoteFileId: `1234500${productId}`, remoteFileName: `${title}.pdf`,
      remoteFileSize: '28000', mappingStatus: 'VERIFIED', verificationNote: '隔离夹具：已核对原件和网盘文件' }))
  }]
  requests.length = 0
  await page.reload()
  await issue.click()
  await page.getByRole('button', { name: '确认应急发售', exact: true }).click()
  const pending = page.getByText('上次请求结果尚未确认', { exact: false })
  await pending.waitFor()
  const retry = page.getByRole('button', { name: '按原请求继续查回', exact: true })
  await retry.and(page.locator('button:enabled')).waitFor()
  assert.equal(requests.length, 1)
  assert.deepEqual(Object.keys(requests[0].command).sort(), ['contentVersion', 'expectedRowVersion', 'operationKey', 'reason'])
  assert.equal(requests[0].command.contentVersion, '1')
  assert.equal(requests[0].command.expectedRowVersion, '1')
  assert.equal((await page.evaluate(() => Object.values(sessionStorage).join(' '))).includes(url), false)
  await page.reload()
  await revoke.waitFor()
  assert.equal(await revoke.isDisabled(), true)
  assert.equal(await open.count(), 0)
  await retry.click()
  await pending.waitFor({ state: 'hidden' })
  await open.waitFor()
  assert.deepEqual(requests[1], requests[0])
  assert.equal(await open.getAttribute('href'), url)
  assert.equal(await sale.isDisabled(), true)
  await page.locator('.toolbar').getByText('应急出售中', { exact: true }).waitFor()
  await panel.getByText('应急出售中 · 待补题单', { exact: true }).waitFor()
  await panel.getByText('补齐成品题单并完成题目独立审核', { exact: true }).waitFor()
  await panel.getByRole('button', { name: '继续补题单' }).click()
  assert.equal(await page.getByRole('tab', { name: '成品与完整题单' }).getAttribute('aria-selected'), 'true')
  await panel.getByRole('button', { name: '复制应急发售链接' }).click()
  await page.getByText('应急发售链接已复制', { exact: true }).waitFor()
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), url)
  detail.status = 'ON_SALE'
  detail.rowVersion = '3'
  detail.contentVersion = '2'
  await page.reload()
  await open.waitFor()
  assert.equal(await issue.count(), 0)
  assert.equal(await panel.getByRole('button', { name: '继续补题单' }).count(), 0)
  await revoke.click()
  await page.getByText('撤回将停用本次应急发售链接', { exact: false }).waitFor()
  await page.getByRole('button', { name: '确认撤回应急发售', exact: true }).click()
  await open.waitFor({ state: 'hidden' })
  assert.deepEqual(requests.map(value => value.path), [
    '/knowledge/publications/373/material-link', '/knowledge/publications/373/material-link',
    '/knowledge/publications/373/material-link/revoke'
  ])
  assert.equal(requests[2].command.operationId, operationId)
  assert.equal(requests[2].command.expectedRowVersion, '3')
  assert.equal(requests[2].command.contentVersion, '2')
  assert.notEqual(requests[2].command.operationKey, requests[0].command.operationKey)
  // Never present an active gateway result as a navigable hyperlink if the target is unsafe.
  active = true
  unsafeUrl = 'javascript:alert(1)'
  await page.reload()
  await panel.getByText('返回的应急发售链接无法打开', { exact: false }).waitFor()
  assert.equal(await open.count(), 0)
  assert.equal(await panel.getByRole('button', { name: '复制应急发售链接' }).count(), 0)
  readOnly = true
  detail.permissions.canSale = false
  const previousReads = linkReads
  await page.reload()
  await page.getByRole('tab', { name: '成品与完整题单' }).waitFor()
  assert.equal(await panel.count(), 0)
  assert.equal(linkReads, previousReads)
  assert.deepEqual(errors, [])
  console.log('373 expedited sale: missing/verified Baidu, deferred review jump, same-key recovery, link copy, independent revocation, unsafe URL and query-only actor verified')
} finally {
  await browser.close()
}
