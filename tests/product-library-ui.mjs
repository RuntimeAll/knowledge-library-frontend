import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createServer as createNetServer } from 'node:net'
import { createServer } from 'vite'
import { chromium } from 'playwright'

// All HTTP data is synthetic. This exercises actual Vue components without database or OSS writes.
const probe = createNetServer()
await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve))
const port = probe.address().port
await new Promise(resolve => probe.close(resolve))
const server = await createServer({ server: { host: '127.0.0.1', port, strictPort: true, open: false }, logLevel: 'error' })
await server.listen()
const base = `http://127.0.0.1:${port}`, browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1600, height: 1100 } })
await context.addCookies([{ name: 'Admin-Token', value: 'isolated-library-fixture', url: base }])
const page = await context.newPage(), errors = [], listQueries = [], registers = [], relations = [], fileRequests = []
page.setDefaultTimeout(15000)
page.on('pageerror', error => errors.push(error.message))
const id = 'work-A', mainId = '90071992547409931', answerId = '90071992547409932'
const files = [
  { id: 'member-M', productId: mainId, role: 'MAIN', answerForId: null, fileName: '简便运算学生版.html', contentType: 'text/html', size: 200, available: true, pageCount: 5 },
  { id: 'member-A', productId: answerId, role: 'ANSWER_ONLY', answerForId: 'member-M', fileName: '简便运算教师版.html', contentType: 'text/html', size: 300, available: true, pageCount: 5 }
]
const detail = { id, title: '四上简便运算', subject: 'MATH', resourceType: 'SPECIAL_PRACTICE', rowVersion: '3', currentVersion: { id: 'version-A3', workId: id, versionNo: 3, status: 'READY', files }, related: [] }
const formerVersion = { ...detail.currentVersion, id: 'version-A2', versionNo: 2, status: 'READY', files: [
  { ...files[0], id: 'member-Old', fileName: '上一版学生版.html' }
] }
const summary = { id, title: detail.title, subject: detail.subject, resourceType: detail.resourceType, currentVersionId: 'version-A3', currentVersionNo: 3, mainProductId: mainId, contentTypes: ['MAIN', 'ANSWER_ONLY'], relatedCount: 0, updatedAt: 1794096000000 }
const other = { ...summary, id: 'work-B', title: '同考点基础练习', currentVersionId: 'version-B7', currentVersionNo: 7, mainProductId: '71' }
let detailReads = 0, optionReads = 0
const typeOptions = [{ value: 'WORKSHEET', label: '练习', children: [{ value: 'SPECIAL_PRACTICE', label: '专项练习', children: null }, { value: 'DAILY_PRACTICE', label: '每日打卡', children: null }, { value: 'VARIANT_PRACTICE', label: '举一反三', children: null }] }, { value: 'OTHER', label: '其他', children: null }]
const json = (route, body) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) })
await context.route('**/dev-api/**', async route => {
  const req = route.request(), url = new URL(req.url()), target = url.pathname.replace('/dev-api', '')
  if (target === '/getInfo') return json(route, { code: 200, user: { userId: 'fixture-admin', userName: 'admin' }, roles: ['admin'], permissions: ['*:*:*'] })
  if (target === '/getRouters') return json(route, { code: 200, data: [{ path: '/knowledge', component: 'Layout', name: 'Knowledge', meta: { title: '知识库' }, children: [{ path: 'product', component: 'knowledge/product/index', name: 'ProductList', meta: { title: '成品库' } }] }] })
  if (target === '/knowledge/product-library/options') { optionReads++; return json(route, { code: 200, data: { resourceTypes: typeOptions } }) }
  if (target === '/knowledge/product-library/list') {
    listQueries.push(Object.fromEntries(url.searchParams))
    return json(route, { code: 200, data: { rows: [summary, other], total: 41, pageNum: Number(url.searchParams.get('pageNum')), pageSize: 20 } })
  }
  if (target === '/knowledge/product-library/register') {
    registers.push(req.postDataJSON())
    if (registers.length === 1) return route.abort('failed')
    return json(route, { code: 200, data: detail })
  }
  if (target === `/knowledge/product-library/${id}/relations`) {
    relations.push(req.postDataJSON())
    if (relations.length === 1) return route.abort('failed')
    return json(route, { code: 200, data: detail })
  }
  if (target.startsWith(`/knowledge/product-library/${id}/files/`)) {
    fileRequests.push({ path: target, authorization: req.headers().authorization })
    const previews = { 'member-M': '简便运算学生版', 'member-A': '简便运算教师版', 'member-Old': '上一版学生版' }
    const heading = previews[target.split('/').at(-1)]
    assert.ok(heading, 'preview routes must use the exact file member ID')
    return route.fulfill({ contentType: 'application/octet-stream', body: `<h1>${heading}</h1><script>parent.libraryPreviewEscaped=true</script>` })
  }
  if (target === `/knowledge/product-library/${id}/versions`) return json(route, { code: 200, data: { total: 1, rows: [{ versionId: formerVersion.id, versionNo: formerVersion.versionNo, workId: id }] } })
  if (target === `/knowledge/product-library/${id}/versions/${formerVersion.id}`) return json(route, { code: 200, data: formerVersion })
  if (target === `/knowledge/product-library/${id}`) { detailReads++; return json(route, { code: 200, data: detail }) }
  if (target === '/system/dict/data/type/kb_subject') return json(route, { code: 200, data: [{ dictValue: 'MATH', dictLabel: '数学' }] })
  if (target === '/system/dict/data/type/kb_resource_type') return json(route, { code: 200, data: [{ dictValue: 'EXERCISE', dictLabel: '练习资料' }] })
  if (target === '/knowledge/outline/options') return json(route, { code: 200, data: { grades: [], terms: [], textbookVersions: [] } })
  return json(route, { code: 200, data: [], rows: [], total: 0 })
})
const output = path.resolve('../.runtime/work/product-library-20261107/admin-ui'); await mkdir(output, { recursive: true })
try {
  await page.goto(`${base}/knowledge/product`)
  await page.getByRole('button', { name: detail.title, exact: true }).waitFor()
  assert.equal(listQueries.length, 1, 'initial entry performs one main-product page request')
  assert.equal(detailReads, 0, 'list must not load one detail per row')
  assert.equal(fileRequests.length, 0, 'list must not fetch product files')
  assert.equal(listQueries[0].pageSize, '20')
  assert.equal(listQueries[0].historyMode, undefined)
  await page.locator('tbody').first().getByText('专项练习', { exact: true }).first().waitFor()
  assert.equal(optionReads, 1, 'main list and selector share one server taxonomy request')
  await page.locator('.el-form-item').filter({ hasText: '成品分类' }).locator('.el-select__wrapper').click()
  await page.locator('.el-select-dropdown:visible').getByText('练习', { exact: true }).click()
  const searched = page.waitForResponse(response => response.url().includes('/product-library/list?') && new URL(response.url()).searchParams.get('resourceType') === 'WORKSHEET')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await searched
  assert.equal(listQueries.at(-1).resourceType, 'WORKSHEET', 'parent category uses the same resourceType field')
  assert.equal(listQueries.at(-1).exerciseType, undefined)
  assert.equal(await page.getByText('简便运算教师版.html', { exact: true }).count(), 0, 'answer is not another main list row')
  await page.locator('.el-pager li').filter({ hasText: /^2$/ }).click()
  await page.waitForFunction(() => globalThis.document.querySelector('.el-pager li.is-active')?.textContent === '2')
  assert.equal(listQueries.at(-1).pageNum, '2')
  await page.getByRole('button', { name: detail.title, exact: true }).click()
  const workDialog = page.getByRole('dialog', { name: detail.title, exact: true })
  const preview = workDialog.getByRole('region', { name: '成品预览', exact: true })
  const content = preview.frameLocator('iframe')
  await content.getByRole('heading', { name: '简便运算学生版', exact: true }).waitFor()
  assert.equal(await preview.locator('iframe').getAttribute('sandbox'), '')
  assert.deepEqual(fileRequests.map(item => item.path.split('/').at(-1)), ['member-M'])
  assert.equal(fileRequests[0].authorization, 'Bearer isolated-library-fixture')
  assert.equal(await page.evaluate(() => globalThis.libraryPreviewEscaped), undefined)
  await page.screenshot({ path: path.join(output, 'main-current-and-answers.png'), fullPage: true, animations: 'disabled' })
  await preview.getByRole('button', { name: '独立答案页', exact: true }).click()
  await content.getByRole('heading', { name: '简便运算教师版', exact: true }).waitFor()
  await workDialog.getByRole('button', { name: '历史版本', exact: true }).click()
  await workDialog.getByRole('button', { name: '查看此版', exact: true }).click()
  await content.getByRole('heading', { name: '上一版学生版', exact: true }).waitFor()
  assert.equal(await preview.getByRole('button', { name: '独立答案页', exact: true }).count(), 0)
  await workDialog.getByRole('button', { name: '返回当前版', exact: true }).click()
  await content.getByRole('heading', { name: '简便运算学生版', exact: true }).waitFor()
  assert.deepEqual(fileRequests.map(item => item.path.split('/').at(-1)), ['member-M', 'member-A', 'member-Old', 'member-M'])

  await workDialog.getByRole('button', { name: '配套内容归属', exact: true }).click()
  let bundle = page.getByRole('dialog', { name: '配套内容归属', exact: true })
  await bundle.getByPlaceholder('说明这些文件与当前题目的配套关系').fill('同题学生版与红色答案版')
  await bundle.getByRole('button', { name: '保存配套', exact: true }).click()
  await bundle.getByRole('button', { name: '重试原提交', exact: true }).waitFor()
  await bundle.getByRole('button', { name: '关闭', exact: true }).click()
  await workDialog.getByRole('button', { name: '配套内容归属', exact: true }).click()
  bundle = page.getByRole('dialog', { name: '配套内容归属', exact: true })
  assert.equal(await bundle.getByPlaceholder('说明这些文件与当前题目的配套关系').inputValue(), '同题学生版与红色答案版')
  assert.equal(await bundle.getByPlaceholder('说明这些文件与当前题目的配套关系').isDisabled(), true)
  await bundle.getByRole('button', { name: '重试原提交', exact: true }).click()
  await bundle.waitFor({ state: 'hidden' })
  assert.deepEqual(registers[0], registers[1])
  assert.equal(registers[0].mainProductId, mainId)
  assert.deepEqual(registers[0].files.map(file => [file.productId, file.role]), [[mainId, 'MAIN'], [answerId, 'ANSWER_ONLY']])

  await workDialog.getByRole('button', { name: '挂接关联成品', exact: true }).click()
  let relation = page.getByRole('dialog', { name: '关联成品', exact: true })
  await relation.getByRole('button', { name: '选择主成品', exact: true }).click()
  const picker = page.getByRole('dialog', { name: '选择主成品', exact: true })
  await picker.getByRole('row').filter({ hasText: other.title }).getByRole('button', { name: '选择', exact: true }).click()
  await relation.getByText('本成品由它改编', { exact: true }).click()
  await relation.getByPlaceholder('说明参考关系或实际改编依据').fill('同一考点，基于基础练习改编')
  await relation.getByRole('button', { name: '保存关联', exact: true }).click()
  await relation.getByRole('button', { name: '重试原提交', exact: true }).waitFor()
  await relation.getByRole('button', { name: '关闭', exact: true }).click()
  await workDialog.getByRole('button', { name: '挂接关联成品', exact: true }).click()
  relation = page.getByRole('dialog', { name: '关联成品', exact: true })
  await relation.getByText('基于“同考点基础练习”第 7 版', { exact: true }).waitFor()
  await relation.getByRole('button', { name: '重试原提交', exact: true }).click()
  await relation.waitFor({ state: 'hidden' })
  assert.deepEqual(relations[0], relations[1])
  assert.equal(relations[0].baseVersionId, 'version-B7')
  assert.equal(relations[0].type, 'DERIVED')
  await workDialog.getByRole('button', { name: '关闭', exact: true }).click()
  await page.getByRole('button', { name: '归档主成品', exact: true }).click()
  const archive = page.getByRole('dialog', { name: '归档成品文件', exact: true })
  const archiveType = archive.locator('.el-form-item').filter({ hasText: '成品分类' })
  await archiveType.locator('.el-select__wrapper').click()
  const tree = page.locator('.el-select-dropdown:visible')
  await tree.locator('.el-tree-node__content').filter({ hasText: '练习' }).first().locator('.el-tree-node__expand-icon').click()
  await tree.getByText('每日打卡', { exact: true }).click()
  assert.match(await archiveType.textContent(), /每日打卡/)
  assert.equal(optionReads, 1, 'archive uses the same product-only options, without the global legacy dictionary')
  assert.deepEqual(errors, [])
  await writeFile(path.join(output, 'result.json'), JSON.stringify({ status: 'PASS', fixtureOnly: true, serverPagination: true, mainAndAnswerDisplay: true, protectedSandboxPreview: true, exactHistoricalPreview: true, stableRegisterRetry: true, stableRelationRetry: true, classificationTree: true, taxonomySharedAcrossFiltersAndArchive: true, errors }, null, 2))
  console.log('PASS: main/current/answers, pagination, protected preview, stable retry, shared classification tree in filters and archive')
} finally { await browser.close(); await server.close() }
