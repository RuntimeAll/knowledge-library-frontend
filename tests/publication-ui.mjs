import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { createServer as createNetServer } from 'node:net'
import { createServer } from 'vite'
import { chromium } from 'playwright'

// Synthetic HTTP fixtures exercise the real Vue pages; never call database or OSS.
const reuseIsolated = process.argv.includes('--reuse-isolated')
let port = 5273
if (!reuseIsolated && !process.argv.includes('--isolated')) {
  const probe = createNetServer()
  await new Promise((resolve, reject) => probe.once('error', reject).listen(0, '127.0.0.1', resolve))
  port = probe.address().port
  await new Promise(resolve => probe.close(resolve))
}
const server = reuseIsolated ? null : await createServer({ server: { host: '127.0.0.1', port, strictPort: true, open: false }, logLevel: 'error' })
await server?.listen()
const base = 'http://127.0.0.1:' + port
const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
await context.addCookies([{ name: 'Admin-Token', value: 'isolated-publication-ui', url: base }])
await context.addInitScript(() => {
  globalThis.sharedFiles = []; globalThis.copiedText = []
  Object.defineProperty(navigator, 'canShare', { configurable: true, value: ({ files }) => files.length > 0 })
  Object.defineProperty(navigator, 'share', { value: async ({ files }) => { globalThis.sharedFiles.push(files.map(file => ({ name: file.name, size: file.size, type: file.type }))) } })
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async text => globalThis.copiedText.push(text) } })
})
const page = await context.newPage()
page.setDefaultTimeout(15000)
const reportDir = path.resolve(process.env.PUBLICATION_UI_REPORT_DIR || '../.runtime/work/prd-012/frontend-ui')
await mkdir(reportDir, { recursive: true })
const errors = [], requests = [], commands = [], previewRequests = []
page.on('pageerror', error => errors.push(error.message))
const shareCode = 'a'.repeat(32), id = '90071992547409931'
const legacyTopics = '#七年级科学 #科学课件 #课堂互动 #反应时间 #制动距离 #初中科学 #教学资源 #玉米训练营'
const baiduText = '通过百度网盘分享的文件：学生卷.pdf\n链接：https://pan.baidu.com/s/example\n提取码：ABCD'
const body = '期中复习，从容易出错的基础题练起。\n\n按知识点整理常见易错题，原题搭配同类练习，哪里薄弱就练哪里。\n学生卷配红色答案，做完方便核对。\n\n学生卷 28 页 + 答案卷 28 页，两份 A4 可打印 PDF。配图为部分试读页，可以先看看。完整文案的最后一句。'
const images = Array.from({ length: 9 }, (_, index) => ({ assetId: String(810 + index), seq: index + 1, caption: `学生卷 · 第 ${index + 1} 页`, mimeType: 'image/png', byteSize: '68', contentUrl: `/public/publications/${shareCode}/assets/${810 + index}/content?contentVersion=7` }))
const withPreviews = generation => images.map(image => ({ ...image, previewUrl: `https://oss.example.invalid/previews/${image.assetId}.webp?x-oss-process=image/resize,w_720/quality,q_75/format,webp&signature=fixture-${generation}`, previewExpiresInSeconds: 600 }))
const imageBytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jH1sAAAAASUVORK5CYII=', 'base64')
const adminPreviewAsset = { assetId: '890', originalName: 'admin-preview.png', contentType: 'image/png', fileSize: imageBytes.length }
const adminAssetPath = `/knowledge/asset/${adminPreviewAsset.assetId}`
let adminPreviewSigns = 0
const publicData = { shareCode, contentVersion: '7', title: '七年级数学 · 期中易错基础练习', status: 'ON_SALE', postTitle: '七上数学｜期中易错基础练习', postBody: `${body}\n\n${legacyTopics}`, topicKeywords: ['科学课件', '课堂互动'], listingDescription: '适合浙教版七年级上册数学期中复习。两份可打印 PDF。', images, products: [{ productId: '701', title: '期中练习学生卷', assetId: '880', versionLabel: '第 1 版', fileName: '学生卷.pdf' }], baiduShares: [{ shareUrl: 'https://pan.baidu.com/s/example', extractionCode: 'ABCD', files: [{ productId: '701', remoteFileName: '学生卷.pdf' }] }] }
let publicReads = 0, previewFailure = null
let publicAvailable = true, permissions = ['*:*:*'], saves = 0, creates = 0, saleCalls = 0, downloadCalls = 0, downloadFailure = false
let detail = { id, rowVersion: '3', contentVersion: '2', status: 'PREPARING', shareState: 'NOT_CREATED', title: '界面验证发布资料', postTitle: '发布标题', postBody: '原正文', listingDescription: '上架说明', remark: null, images: [], products: [], referenceSources: [], baiduShares: [], latestCheck: null, permissions: { canEdit: true, canCheck: true, canSale: true, canReconcile: true } }
let check = null
const json = (route, data) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) })
await context.route('https://oss.example.invalid/**', async route => {
  assert.equal(route.request().headers().authorization, undefined, 'OSS navigation must never carry the admin bearer token')
  const url = new URL(route.request().url())
  if (url.pathname === '/admin-preview.png') {
    assert.equal(route.request().headers().referer, undefined, 'admin image preview must not disclose the management URL')
    if (url.searchParams.get('signature') === 'admin-2') return route.fulfill({ status: 403, body: 'expired preview' })
    return route.fulfill({ contentType: 'image/png', headers: { 'Content-Disposition': 'attachment; filename="admin-preview.png"' }, body: imageBytes })
  }
  if (url.pathname.startsWith('/previews/')) {
    assert.equal(route.request().headers().referer, undefined, 'preview request must not disclose the publication share URL')
    assert.match(url.searchParams.get('x-oss-process'), /resize.*quality.*format,webp/)
    previewRequests.push({ path: url.pathname, signature: url.searchParams.get('signature') })
    if (previewFailure === 'persistent' || previewFailure === url.searchParams.get('signature')) return route.fulfill({ status: 403, body: 'expired preview' })
    return route.fulfill({ contentType: 'image/png', body: imageBytes })
  }
  return route.fulfill({ contentType: 'application/zip', headers: { 'Content-Disposition': 'attachment; filename="publication.zip"' }, body: Buffer.from('synthetic-zip-fixture') })
})
await context.route('**/dev-api/**', async route => {
  const request = route.request(), url = new URL(request.url()), pathname = url.pathname.replace('/dev-api', ''), method = request.method()
  requests.push({ path: pathname, method, params: Object.fromEntries(url.searchParams), authorization: request.headers().authorization, cookie: request.headers().cookie })
  if (pathname.startsWith('/public/publications')) {
    assert.equal(request.headers().authorization, undefined)
    assert.equal(request.headers().cookie, undefined)
    if (!publicAvailable) return json(route, { code: 404, msg: '该分享资料不可用' })
    if (pathname.endsWith('/materials')) return json(route, { code: 200, data: url.searchParams.get('kind') === 'IMAGES' ? { kind: 'IMAGES', contentVersion: '7', images, total: 9 } : { contentVersion: publicData.contentVersion, text: url.searchParams.get('kind') === 'BODY' ? `${body}\n\n${legacyTopics}` : url.searchParams.get('kind') === 'BAIDU' ? baiduText : '完整复制内容' } })
    if (pathname.includes('/assets/')) return route.fulfill({ contentType: 'image/png', body: imageBytes })
    if (pathname.endsWith('/relations')) {
      const type = url.searchParams.get('objectType'), objectId = url.searchParams.get('objectId')
      const row = { id: objectId || (type === 'PRODUCT' ? '701' : '601'), name: `${type === 'PRODUCT' ? '关联学生卷' : '关联计算题'}`, objectType: type, stemHtml: type === 'QUESTION' ? '<p>3 + 4 =</p><script>globalThis.parent.invalid = true</script>' : null, answerHtml: type === 'QUESTION' ? '<p>7</p>' : null, links: [{ type: 'PRODUCT_QUESTION', fromType: 'PRODUCT', fromId: '701', toType: 'QUESTION', toId: '601' }] }
      row.files = type === 'PRODUCT' ? [{ assetId: '880', fileName: '学生卷.pdf', mimeType: 'application/pdf', byteSize: '2048', role: 'PRODUCT', contentUrl: null }] : []
      row.nodes = type === 'OUTLINE' ? [{ kpId: '801', outlineId: '901', nodeId: '902', parentId: null, title: '第一章 有理数', sortOrder: 1 }] : []
      row.textbookVersion = type === 'OUTLINE' ? '浙教版' : null
      return json(route, { code: 200, rows: [row], total: objectId ? 1 : 21 })
    }
    publicReads++
    return json(route, { code: 200, data: { ...publicData, images: withPreviews(publicReads) } })
  }
  if (pathname === '/getInfo') return json(route, { code: 200, user: { userId: 'ui-actor', userName: 'ui-actor' }, roles: ['admin'], permissions })
  if (pathname === '/getRouters') return json(route, { code: 200, data: [{ path: '/knowledge', component: 'Layout', name: 'Knowledge', meta: { title: '知识库' }, children: [{ path: 'publication', component: 'knowledge/publication/index', name: 'PublicationList', meta: { title: '发布管理' } }] }] })
  if (pathname.startsWith('/system/dict/data/type/')) return json(route, { code: 200, data: [] })
  if (pathname === '/knowledge/outline/options') return json(route, { code: 200, data: { grades: [], terms: [], textbookVersions: [] } })
  if (pathname === adminAssetPath) return json(route, { code: 200, data: adminPreviewAsset })
  if (pathname === `${adminAssetPath}/preview`) {
    assert.equal(request.headers().authorization, 'Bearer isolated-publication-ui')
    return json(route, { code: 200, data: { url: `https://oss.example.invalid/admin-preview.png?signature=admin-${++adminPreviewSigns}`, contentType: 'image/png', expiresInSeconds: 600 } })
  }
  if (pathname === '/knowledge/publications' && method === 'GET') return json(route, { code: 200, rows: [{ ...detail, title: `${detail.title} · 第${url.searchParams.get('pageNum')}页` }], total: 45 })
  if (pathname === '/knowledge/publications' && method === 'POST') {
    const command = request.postDataJSON(); commands.push({ action: 'create', command }); creates++
    if (creates === 1) return json(route, { code: 503, msg: '创建结果待核对' })
    detail = { ...detail, ...command.publication }
    return json(route, { code: 200, data: detail })
  }
  if (pathname === `/knowledge/publications/${id}/download`) {
    downloadCalls++
    if (downloadFailure) return json(route, { code: 409, msg: '关联依据已变化，请重新发售' })
    return json(route, { code: 200, data: { url: `https://oss.example.invalid/bundle.zip?signature=fixture-${downloadCalls}`, expiresInSeconds: 600, fileName: 'publication.zip', assetId: '850', sha256: 'a'.repeat(64) } })
  }
  if (pathname === `/knowledge/publications/${id}` && method === 'PUT') {
    const command = request.postDataJSON(); commands.push({ action: 'save', command }); saves++
    detail = { ...detail, ...command.publication, rowVersion: '4', contentVersion: '3', latestCheck: null }
    return json(route, { code: 200, data: detail })
  }
  if (pathname === `/knowledge/publications/${id}`) return json(route, { code: 200, data: detail })
  if (pathname.endsWith('/checks') && method === 'POST') {
    const command = request.postDataJSON(); commands.push({ action: 'check', command })
    check = { checkId: '61', publicationId: id, contentVersion: detail.contentVersion, status: 'PASSED', questionCount: 1, checkedCount: 1, blockingCount: 0, noticeCount: 1, issues: [], items: [{ questionId: '601', observedRowVersion: '9', answerAvailability: 'NOT_PROVIDED', answerPresent: false, checks: [{ code: 'A01', status: 'NOTICE', message: '原资料确实无答案，可正常发售' }] }] }
    detail.latestCheck = check
    return json(route, { code: 200, data: check })
  }
  if (pathname.endsWith('/checks/61')) return json(route, { code: 200, data: check })
  if (pathname.endsWith('/sale')) {
    const command = request.postDataJSON(); commands.push({ action: 'sale', command }); saleCalls++
    if (saleCalls <= 2) {
      detail.latestOperation = { operationId: '70', action: 'SALE', operationKey: command.operationKey, status: 'UNCERTAIN', nextAction: 'RESUME_ORIGINAL', resumeCommand: command }
      return json(route, { code: 503, msg: '批准回执待确认', data: { retryable: true } })
    }
    const generation = { operationId: '71', action: 'GENERATE_LINK', operationKey: 'generated-original-key', expectedRowVersion: '4', contentVersion: '3', parentOperationId: '70', status: 'FAILED', errorMessage: '生成失败，可按原版本重试' }
    detail = { ...detail, status: 'ON_SALE', rowVersion: '5', shareState: 'FAILED', latestOperation: generation }
    return json(route, { code: 200, data: { sale: { operationId: '70', action: 'SALE', status: 'SUCCEEDED' }, generation } })
  }
  if (pathname.endsWith('/share/retry')) {
    const command = request.postDataJSON(); commands.push({ action: 'retry', command })
    detail = { ...detail, shareState: 'READY', shareUrl: `https://example.invalid/p/${shareCode}`, latestOperation: { ...detail.latestOperation, status: 'SUCCEEDED' } }
    return json(route, { code: 200, data: detail.latestOperation })
  }
  if (/\/(retract|delete|restore)$/.test(pathname)) {
    const action = pathname.split('/').at(-1), command = request.postDataJSON(); commands.push({ action, command })
    detail = { ...detail, status: action === 'delete' ? 'DELETED' : 'PREPARING', rowVersion: String(BigInt(detail.rowVersion) + 1n), latestCheck: null, shareState: 'DISABLED', shareUrl: null, latestOperation: { action: action.toUpperCase(), operationKey: command.operationKey, status: 'SUCCEEDED' } }
    return json(route, { code: 200, data: detail.latestOperation })
  }
  return json(route, { code: 200, data: [], rows: [], total: 0 })
})
try {
  await page.goto(`${base}/p/${shareCode}`)
  await page.getByRole('button', { name: '准备全部 9 张', exact: true }).waitFor()
  await page.locator('.image-grid img').first().waitFor()
  await page.waitForFunction(() => [...globalThis.document.querySelectorAll('.image-grid img')].some(image => image.complete && image.naturalWidth > 0))
  assert.equal(requests.filter(item => item.path.includes('/assets/') && item.path.endsWith('/content')).length, 0, 'rendering previews must not transfer any original images')
  assert.equal(requests.filter(item => item.path.endsWith('/materials') && item.params.kind === 'IMAGES').length, 0, 'original preparation is user initiated')
  assert.ok(previewRequests.length > 0)
  assert.equal(await page.locator('.image-grid img').first().getAttribute('crossorigin'), null, 'native image display requires no OSS CORS')
  assert.equal(requests.filter(item => item.path === '/getInfo').length, 0, 'anonymous page never consults login even with an admin cookie')
  assert.equal(await page.getByRole('button', { name: '标为已发售' }).count(), 0)
  await page.getByRole('button', { name: '准备全部 9 张', exact: true }).click()
  await page.getByRole('button', { name: '保存全部 9 张', exact: true }).waitFor()
  assert.equal(requests.filter(item => item.path.includes('/assets/') && item.path.endsWith('/content')).length, 9)
  assert.equal(await page.evaluate(() => globalThis.sharedFiles.length), 0, 'async original preparation must not consume the later share gesture')
  await page.getByRole('button', { name: '保存全部 9 张', exact: true }).click()
  assert.equal(await page.evaluate(() => globalThis.sharedFiles.length), 1)
  assert.equal(await page.evaluate(() => globalThis.sharedFiles[0].length), 9)
  await page.screenshot({ path: path.join(reportDir, 'public-images.png'), fullPage: true })
  await page.getByRole('button', { name: '▤ 文案', exact: true }).click()
  assert.equal(await page.locator('.products .product').count(), 1, 'already archived product download is retained')
  assert.match(await page.locator('.products').textContent(), /期中练习学生卷/)
  await page.getByRole('button', { name: '展开全文', exact: true }).waitFor()
  assert.equal(await page.locator('.post-body').evaluate(element => globalThis.getComputedStyle(element).webkitLineClamp), '4')
  await page.getByRole('button', { name: '复制正文', exact: true }).click()
  await page.waitForFunction(() => globalThis.copiedText.length === 1)
  assert.equal(await page.evaluate(() => globalThis.copiedText[0]), body, 'copy contains full hidden body')
  await page.getByRole('button', { name: '展开全文', exact: true }).click()
  assert.equal(await page.locator('.post-body').evaluate(element => globalThis.getComputedStyle(element).webkitLineClamp), 'none')
  await page.getByRole('button', { name: '收起正文', exact: true }).click()
  assert.equal(await page.locator('.post-body').textContent(), body)
  assert.equal(await page.getByText('通过百度网盘分享的文件：学生卷.pdf', { exact: true }).count(), 1)
  await page.getByRole('button', { name: '复制网盘信息', exact: true }).click()
  await page.waitForFunction(() => globalThis.copiedText.length === 2)
  assert.equal(await page.evaluate(() => globalThis.copiedText[1]), baiduText)
  await page.evaluate(() => { globalThis.copiedText.pop() })
  assert.deepEqual(await page.locator('.topic-list li>span').allTextContents(), ['#科学课件', '#课堂互动'])
  const readsBeforeTopics = publicReads
  await page.getByRole('button', { name: '复制关键词：科学课件', exact: true }).click()
  await page.waitForFunction(() => globalThis.copiedText.length === 2)
  assert.equal(await page.evaluate(() => globalThis.copiedText.at(-1)), '科学课件')
  await page.getByRole('button', { name: '复制关键词：课堂互动', exact: true }).click()
  await page.waitForFunction(() => globalThis.copiedText.length === 3)
  assert.equal(await page.evaluate(() => globalThis.copiedText.at(-1)), '课堂互动')
  assert.equal(publicReads, readsBeforeTopics + 2, 'every topic copy rechecks the current public record')
  assert.equal(await page.locator('.post-body').textContent(), body, 'topic copy never appends keywords to the body')
  publicData.contentVersion = '8'
  await page.getByRole('button', { name: '复制正文', exact: true }).click()
  await page.getByText('资料已更新，请重新读取后复制', { exact: true }).waitFor()
  assert.equal(await page.evaluate(() => globalThis.copiedText.length), 3, 'a stale page cannot copy another version of the body')
  await page.getByRole('button', { name: '复制关键词：科学课件', exact: true }).click()
  await page.getByText('资料已更新，请重新读取后复制话题关键词', { exact: true }).waitFor()
  assert.equal(await page.evaluate(() => globalThis.copiedText.length), 3, 'stale topics may not be copied')
  publicData.contentVersion = '7'
  publicData.topicKeywords = ['课堂互动', '科学课件']
  await page.getByRole('button', { name: '复制关键词：科学课件', exact: true }).click()
  await page.waitForFunction(() => globalThis.document.querySelector('.toast')?.textContent.includes('资料已更新'))
  assert.equal(await page.evaluate(() => globalThis.copiedText.length), 3, 'a changed topic row is rejected even at the same version')
  publicData.topicKeywords = ['科学课件', '课堂互动']
  await page.evaluate(() => { globalThis.copiedText.splice(1) })
  await page.locator('.toast').waitFor({ state: 'hidden' })
  await page.screenshot({ path: path.join(reportDir, 'public-copy.png'), fullPage: true })
  await page.locator('summary').click()
  await page.getByRole('button', { name: '下一页', exact: true }).click()
  await page.waitForFunction(() => globalThis.document.querySelector('.pages')?.textContent.includes('2 / 3'))
  await page.getByRole('button', { name: '题目', exact: true }).click()
  await page.getByRole('button', { name: /关联计算题/ }).click()
  await page.getByRole('button', { name: '成品题单：成品 701 ›', exact: true }).click()
  await page.getByRole('heading', { name: '关联学生卷', exact: true }).waitFor()
  assert.equal(await page.getByRole('link', { name: /学生卷.pdf/ }).count(), 0, 'relations do not restore the disabled product download')
  await page.getByRole('button', { name: '关闭', exact: true }).click()
  await page.getByRole('button', { name: '大纲', exact: true }).click()
  await page.getByRole('button', { name: /关联计算题/ }).click()
  await page.getByText('第一章 有理数', { exact: true }).waitFor()
  await page.getByText('浙教版', { exact: true }).waitFor()
  const relationRequests = requests.filter(item => item.path.endsWith('/relations'))
  assert.deepEqual(relationRequests.slice(0, 3).map(item => [item.params.objectType, item.params.pageNum]), [['PRODUCT', '1'], ['PRODUCT', '2'], ['QUESTION', '1']])
  const originalsBeforeRefresh = requests.filter(item => item.path.includes('/assets/') && item.path.endsWith('/content')).length
  const readsBeforeRefresh = publicReads
  previewFailure = `fixture-${publicReads + 1}`
  const expired = await context.newPage()
  await expired.goto(`${base}/p/${shareCode}`)
  await expired.waitForFunction(() => [...globalThis.document.querySelectorAll('.image-grid img')].some(image => image.complete && image.naturalWidth > 0))
  assert.equal(publicReads, readsBeforeRefresh + 2, 'expired previews share one controlled refresh of the same publication version')
  assert.equal(requests.filter(item => item.path.includes('/assets/') && item.path.endsWith('/content')).length, originalsBeforeRefresh)
  await expired.close()
  const readsBeforeFailure = publicReads
  previewFailure = 'persistent'
  const unavailablePreview = await context.newPage()
  await unavailablePreview.goto(`${base}/p/${shareCode}`)
  await unavailablePreview.getByText('有图片暂不可读取，请重新打开资料', { exact: true }).waitFor()
  assert.equal(publicReads, readsBeforeFailure + 2, 'repeated image failures may not create a refresh loop')
  assert.equal(requests.filter(item => item.path.includes('/assets/') && item.path.endsWith('/content')).length, originalsBeforeRefresh, 'a failed compressed preview does not fall back to full originals')
  await unavailablePreview.close()
  previewFailure = null
  const fallback = await context.newPage()
  await fallback.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined })
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: undefined })
    Object.defineProperty(globalThis, 'ResizeObserver', { configurable: true, value: undefined })
    Object.defineProperty(globalThis.HTMLDialogElement.prototype, 'showModal', { configurable: true, value: undefined })
  })
  await fallback.goto(`${base}/p/${shareCode}`)
  await fallback.getByText('当前浏览器不支持批量存图。可逐张点击保存，或点开图片后选择「打开原图」并长按保存。', { exact: true }).waitFor()
  assert.equal(await fallback.getByRole('button', { name: '准备全部 9 张', exact: true }).count(), 0)
  await fallback.locator('.image-preview').first().click()
  await fallback.locator('.image-dialog[open]').waitFor()
  const original = fallback.getByRole('link', { name: '打开原图', exact: true })
  const originalPath = '/dev-api' + images[0].contentUrl
  assert.equal(await original.getAttribute('href'), originalPath)
  assert.match(await original.getAttribute('rel'), /noreferrer/)
  const originalResponse = context.waitForEvent('response', response => response.url() === base + originalPath)
  const originalTab = fallback.waitForEvent('popup')
  await original.click()
  const [originalBytes, originalPage] = await Promise.all([originalResponse, originalTab])
  assert.equal(originalBytes.headers()['content-type'], 'image/png')
  await originalBytes.finished()
  const shownImage = originalPage.getByRole('img')
  await shownImage.waitFor({ timeout: 15000 })
  assert.equal(await shownImage.evaluate(el => el.decode().then(() => el.naturalWidth)), 1)
  assert.equal(await originalPage.evaluate(() => globalThis.opener), null)
  assert.deepEqual(Buffer.from(await shownImage.evaluate(async el => Array.from(new Uint8Array(await (await globalThis.fetch(el.src)).arrayBuffer())))), imageBytes)
  assert.deepEqual(await originalBytes.body(), imageBytes, 'native original image keeps the archived bytes')
  await originalPage.close()
  await fallback.locator('.image-dialog').getByRole('button', { name: '关闭', exact: true }).click()
  const [saved] = await Promise.all([fallback.waitForEvent('download'), fallback.locator('.image-label').first().getByRole('button', { name: '保存', exact: true }).click()])
  assert.match(saved.suggestedFilename(), /发布图片\.png$/)
  await fallback.getByRole('button', { name: '▤ 文案', exact: true }).click()
  await fallback.getByRole('button', { name: '复制关键词：科学课件', exact: true }).click()
  await fallback.locator('.copy-dialog[open]').waitFor()
  assert.equal(await fallback.locator('.copy-dialog textarea').inputValue(), '科学课件', 'manual topic copy also excludes the #')
  await fallback.locator('.copy-dialog').getByRole('button', { name: '关闭', exact: true }).click()
  await fallback.getByRole('button', { name: '复制网盘信息', exact: true }).click()
  await fallback.locator('.copy-dialog[open]').waitFor()
  assert.equal(await fallback.locator('.copy-dialog textarea').inputValue(), baiduText)
  await fallback.close()
  const keywords = publicData.topicKeywords
  delete publicData.topicKeywords
  const legacyPublic = await context.newPage()
  await legacyPublic.goto(`${base}/p/${shareCode}`)
  await legacyPublic.getByRole('button', { name: '▤ 文案', exact: true }).click()
  assert.equal(await legacyPublic.locator('.topic-card').count(), 0, 'legacy public pages without keywords do not render an empty card')
  await legacyPublic.close()
  publicData.topicKeywords = keywords
  await page.locator('.relation-dialog[open]').getByRole('button', { name: '关闭', exact: true }).click()
  publicAvailable = false
  await page.getByRole('button', { name: '复制关键词：科学课件', exact: true }).click()
  await page.getByText('该分享资料不可用', { exact: true }).waitFor()
  assert.equal(await page.evaluate(() => globalThis.copiedText.length), 1, 'unavailable public records cannot reuse displayed topic text')
  await page.getByRole('button', { name: '复制正文', exact: true }).click()
  await page.getByText('该分享资料不可用', { exact: true }).waitFor()
  assert.equal(await page.evaluate(() => globalThis.copiedText.length), 1, 'revoked material cannot reuse displayed text')
  await page.reload()
  await page.getByRole('heading', { name: '资料暂不可用' }).waitFor()
  assert.equal(await page.locator('.bottom-tabs').count(), 0)

  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto(`${base}/knowledge/publication`)
  await page.getByRole('button', { name: /界面验证发布资料 · 第1页/ }).waitFor()
  await page.locator('.btn-next').click()
  await page.getByRole('button', { name: /界面验证发布资料 · 第2页/ }).waitFor()
  await page.getByPlaceholder('搜索发布资料').fill('期中')
  await page.getByRole('button', { name: '查询', exact: true }).click()
  await page.getByRole('button', { name: /界面验证发布资料 · 第1页/ }).waitFor()
  assert.deepEqual(requests.filter(item => item.path === '/knowledge/publications' && item.method === 'GET').map(item => item.params.pageNum), ['1', '2', '1'])
  await page.getByRole('button', { name: '新增发布资料', exact: true }).click()
  const nameField = page.locator('.publication-editor .el-form-item').filter({ hasText: '资料名称' }).getByRole('textbox')
  await nameField.fill('新建发布资料')
  assert.equal(await page.locator('.topic-row').count(), 0, 'an old record has an empty topic list')
  for (const [index, keyword] of ['科学课件', '课堂互动', '反应时间'].entries()) {
    await page.getByRole('button', { name: '添加话题关键词', exact: true }).click()
    await page.getByRole('textbox', { name: `话题关键词 ${index + 1}`, exact: true }).fill(keyword)
  }
  await page.getByRole('button', { name: '上移第3条话题', exact: true }).click()
  await page.getByRole('button', { name: '移除第1条话题', exact: true }).click()
  await page.getByRole('textbox', { name: '话题关键词 1', exact: true }).fill('刹车实验')
  await page.getByRole('button', { name: '保存资料', exact: true }).click()
  await page.getByRole('button', { name: '按原请求继续查回', exact: true }).waitFor()
  await page.reload()
  await page.getByRole('button', { name: '按原请求继续查回', exact: true }).click()
  await page.waitForURL(`**/knowledge/publication/detail/${id}`)
  assert.deepEqual(commands.filter(item => item.action === 'create').map(item => item.command), [commands.find(item => item.action === 'create').command, commands.find(item => item.action === 'create').command])
  assert.deepEqual(commands.find(item => item.action === 'create').command.publication.topicKeywords, ['刹车实验', '课堂互动'])
  assert.equal(commands.find(item => item.action === 'create').command.publication.postBody, null, 'topic settings are separate from body text')
  assert.equal(await page.getByRole('textbox', { name: '话题关键词 1', exact: true }).inputValue(), '刹车实验', 'saved topic order is read back into the editor')
  await page.screenshot({ path: path.join(reportDir, 'admin-topics.png'), fullPage: true, animations: 'disabled' })
  await page.getByRole('button', { name: '逐题自检', exact: true }).waitFor()
  await nameField.fill('修改后资料')
  await page.getByRole('textbox', { name: '话题关键词 2', exact: true }).fill('刹车实验')
  await page.getByRole('button', { name: '保存资料', exact: true }).click()
  await page.getByText('话题关键词不能重复', { exact: true }).first().waitFor()
  assert.equal(saves, 0, 'invalid topic rows never send a write')
  await page.getByRole('button', { name: '移除第2条话题', exact: true }).click()
  await page.getByRole('button', { name: '移除第1条话题', exact: true }).click()
  assert.equal(await page.getByRole('button', { name: '逐题自检', exact: true }).isDisabled(), true)
  await page.getByRole('button', { name: '保存资料', exact: true }).click()
  await page.waitForFunction(() => ![...globalThis.document.querySelectorAll('button')].find(button => button.textContent.trim() === '逐题自检')?.disabled)
  assert.equal(saves, 1)
  assert.equal(commands.find(item => item.action === 'save').command.expectedRowVersion, '3')
  assert.deepEqual(commands.find(item => item.action === 'save').command.publication.topicKeywords, [], 'removing all rows sends explicit clearing')
  await page.getByRole('button', { name: '逐题自检', exact: true }).click()
  await page.getByText('原资料确实无答案，可正常发售', { exact: false }).waitFor()
  await page.getByRole('button', { name: '标为已发售', exact: true }).click()
  await page.getByPlaceholder('填写本次核对依据').fill('逐页比对题单和原件，并确认发布图文及交付映射。')
  await page.getByRole('button', { name: '确认核对并发售', exact: true }).click()
  await page.getByRole('button', { name: '按原请求继续查回', exact: true }).click()
  await page.waitForFunction(() => ![...globalThis.document.querySelectorAll('button')].find(button => button.textContent.trim() === '按原请求继续查回')?.disabled)
  await page.evaluate(() => { for (const key of Object.keys(globalThis.sessionStorage)) if (key.startsWith('knowledge.publication.pending:')) globalThis.sessionStorage.removeItem(key) })
  await page.reload()
  await page.getByRole('button', { name: '继续原发售', exact: true }).click()
  await page.getByRole('button', { name: '撤回准备中', exact: true }).waitFor()
  const sales = commands.filter(item => item.action === 'sale')
  assert.equal(sales.length, 3)
  assert.deepEqual(sales[0].command, sales[1].command)
  assert.deepEqual(sales[0].command, sales[2].command)
  await page.getByRole('button', { name: '重试生成链接', exact: true }).click()
  await page.getByRole('link', { name: '打开手机发布页', exact: true }).waitFor()
  assert.deepEqual(commands.find(item => item.action === 'retry').command, { operationKey: 'generated-original-key', expectedRowVersion: '4', contentVersion: '3', saleOperationId: '70' })
  assert.equal(await page.getByRole('button', { name: '保存资料', exact: true }).count(), 0)
  await page.screenshot({ path: path.join(reportDir, 'admin-result.png'), fullPage: true })
  for (const [action, button, expected] of [['retract', '撤回准备中', '保存资料'], ['delete', '删除', '恢复准备中'], ['restore', '恢复准备中', '保存资料']]) {
    await page.getByRole('button', { name: button, exact: true }).click()
    await page.getByRole('button', { name: '确认', exact: true }).click()
    await page.getByRole('button', { name: expected, exact: true }).waitFor()
    const command = commands.find(item => item.action === action).command
    assert.ok(command.reason.length > 0)
    assert.equal(command.contentVersion, '3')
  }
  detail = { ...detail, deliveryMode: 'OSS_DOWNLOAD', status: 'ON_SALE', shareState: 'READY', shareUrl: null, latestCheck: null, latestOperation: null }
  await page.goto(`${base}/knowledge/publication`)
  await page.getByRole('button', { name: '新增发布资料', exact: true }).waitFor()
  await page.getByRole('button', { name: '管理', exact: true }).waitFor()
  await page.getByRole('button', { name: '下载发布包', exact: true }).waitFor()
  assert.equal(downloadCalls, 0, 'list rendering must not issue or cache a signed URL')
  assert.equal(await page.getByRole('button', { name: '复制分享链接', exact: true }).count(), 0)
  const copiedBefore = await page.evaluate(() => globalThis.copiedText.length)
  await page.getByRole('button', { name: '复制下载链接', exact: true }).click()
  await page.waitForFunction(count => globalThis.copiedText.length === count, copiedBefore + 1)
  await page.getByRole('button', { name: '复制下载链接', exact: true }).click()
  await page.waitForFunction(count => globalThis.copiedText.length === count, copiedBefore + 2)
  assert.equal(downloadCalls, 2, 'each user action obtains a new signature')
  const copies = await page.evaluate(() => globalThis.copiedText.slice(-2))
  assert.notEqual(copies[0], copies[1])
  const downloadEvent = page.waitForEvent('download')
  await page.getByRole('button', { name: '下载发布包', exact: true }).click()
  const downloaded = await downloadEvent
  assert.equal(downloaded.suggestedFilename(), 'publication.zip')
  assert.equal(downloadCalls, 3)
  assert.equal(await page.evaluate(() => [...Object.values(localStorage), ...Object.values(sessionStorage)].some(value => value.includes('oss.example.invalid'))), false)
  await page.screenshot({ path: path.join(reportDir, 'admin-oss-list.png'), fullPage: true, animations: 'disabled' })
  await page.getByRole('button', { name: '管理', exact: true }).click()
  await page.waitForURL(`**/knowledge/publication/detail/${id}`)
  await page.locator('.publication-editor .share-line').waitFor()
  await page.locator('.publication-editor').getByRole('button', { name: '复制下载链接', exact: true }).waitFor()
  assert.equal(await page.getByRole('link', { name: '打开手机发布页', exact: true }).count(), 0)
  await page.getByText('链接 10 分钟有效', { exact: true }).waitFor()
  await page.screenshot({ path: path.join(reportDir, 'admin-oss-detail.png'), fullPage: true, animations: 'disabled' })
  downloadFailure = true
  await page.getByRole('button', { name: '复制下载链接', exact: true }).click()
  await page.getByText('关联依据已变化，请重新发售', { exact: true }).first().waitFor()
  assert.equal(await page.evaluate(() => globalThis.copiedText.length), copiedBefore + 2, 'failed signing must not reuse an earlier URL')
  downloadFailure = false
  await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error('copy denied') } })
  await page.getByRole('button', { name: '复制下载链接', exact: true }).click()
  await page.getByRole('dialog', { name: '下载链接' }).waitFor()
  assert.match(await page.getByRole('dialog', { name: '下载链接' }).getByRole('textbox').inputValue(), /fixture-5$/)
  await page.getByRole('dialog', { name: '下载链接' }).getByRole('button', { name: '确定', exact: true }).click()
  detail = { ...detail, shareState: 'FAILED', latestOperation: { action: 'GENERATE_LINK', operationKey: 'download-generation', status: 'FAILED', errorMessage: '生成发布包失败' } }
  await page.reload()
  await page.getByRole('tab', { name: '自检与操作结果', exact: true }).click()
  await page.getByRole('button', { name: '重试生成发布包', exact: true }).waitFor()
  assert.equal(await page.getByRole('button', { name: '下载发布包', exact: true }).count(), 0)
  detail = { ...detail, status: 'PREPARING', shareState: 'DISABLED', latestOperation: null, topicKeywords: ['科学课件'], images: [{ assetId: adminPreviewAsset.assetId, sortOrder: 1 }] }
  permissions = ['knowledge:publication:list', 'knowledge:publication:query', 'knowledge:asset:query']
  await page.reload()
  await page.locator('.share-line').waitFor()
  assert.equal(await page.getByRole('button', { name: '撤回准备中', exact: true }).count(), 0)
  assert.equal(await page.getByRole('button', { name: '删除', exact: true }).count(), 0)
  assert.equal(await page.getByRole('button', { name: '添加话题关键词', exact: true }).isDisabled(), true)
  assert.equal(await page.getByRole('textbox', { name: '话题关键词 1', exact: true }).isDisabled(), true)
  await page.getByRole('tab', { name: '发布图文 / 参考来源', exact: true }).click()
  const assetRow = page.getByRole('row').filter({ hasText: adminPreviewAsset.originalName })
  const openPreview = assetRow.getByRole('button', { name: '预览', exact: true })
  await openPreview.waitFor()
  assert.equal(adminPreviewSigns, 0, 'the admin asset table does not sign previews before a user opens one')
  const originalPreview = page.getByRole('dialog', { name: '原件预览', exact: true })
  const image = originalPreview.getByRole('img', { name: adminPreviewAsset.originalName, exact: true })
  await openPreview.click()
  await image.waitFor()
  assert.equal(await image.evaluate(element => element.decode().then(() => element.naturalWidth)), 1, 'attachment headers do not prevent the preview image from decoding')
  await originalPreview.locator('.el-loading-mask').waitFor({ state: 'hidden' })
  assert.equal(await originalPreview.getByRole('button', { name: '下载原件', exact: true }).count(), 0, 'query permission does not grant download')
  const closePreview = originalPreview.getByRole('button', { name: '关闭', exact: true })
  await closePreview.click()
  await originalPreview.waitFor({ state: 'hidden' })

  await openPreview.click()
  await originalPreview.getByText(/图片预览加载失败/).waitFor()
  await originalPreview.getByRole('button', { name: '重试预览', exact: true }).click()
  await image.waitFor()
  assert.equal(await image.evaluate(element => element.decode().then(() => element.naturalWidth)), 1)
  assert.equal(adminPreviewSigns, 3, 'retry obtains a fresh preview URL')
  assert.equal(requests.filter(item => item.path === `${adminAssetPath}/content`).length, 0, 'image preview uses its query endpoint, not the privileged content endpoint')
  await closePreview.click()
  assert.deepEqual(errors, [])
  console.log('后台原件预览回归通过：仅查询权限可看图、附件响应可解码、预览失败后可用新签名重试。')
  console.log('发布台页面回归通过：匿名请求不携带管理身份、OSS压缩预览首屏零原图预取、过期预览单次重签、原图准备后9张一次File[]系统分享、既有成品下载保留、长文折叠和完整复制、话题独立增删改排序/重放保存读回/显式清空/重复校验/只读权限、逐项只复制关键词且每次重读公开版本、版本及条目变更或失效阻止复制、话题手动复制降级不含#、旧记录空列表、关系分页及反向回溯、失效链接收口、后台服务端分页/查询回首页、503创建同键跨刷新恢复、保存版本与脏表单自检阻止、答案非必填提示、发售原键及服务端原命令跨设备恢复、撤回删除恢复、生成原键原版本重试、只读权限隐藏动作、OSS模式CRUD入口、按次签名/下载/手动复制降级/错误不复用旧地址/生成失败门禁。以上使用隔离HTTP夹具，未代表小红书原生话题绑定、真实手机相册或后端联调验收。')
} catch (error) {
  console.error({ url: page.url(), text: (await page.textContent('body')).slice(0, 5000), requests: requests.slice(-15), errors })
  throw error
} finally { await context.close(); await browser.close(); await server?.close() }
