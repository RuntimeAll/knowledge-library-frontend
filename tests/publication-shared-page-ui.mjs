import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { basename, resolve } from 'node:path'
import { chromium } from 'playwright'

const dist = resolve(process.argv[2] || '../.runtime/shared-public-page/publication-web')
const shell = await readFile(resolve(dist, 'publication.html'), 'utf8')
const assets = new Map(await Promise.all([...shell.matchAll(/["'](\/publication-static\/assets\/[^"']+\.(js|css))["']/g)].map(async ([, path, ext]) => [
  path, { body: await readFile(resolve(dist, 'assets', basename(path))), contentType: ext === 'js' ? 'text/javascript' : 'text/css' }
])))
assert.equal(assets.size, 2)

const origin = 'https://publication-fixture.invalid'
const shareCode = 'a'.repeat(32)
const materialLink = '/public/publications/material-links/373/47/' + 'b'.repeat(64)
const ordinaryPath = '/public/publications/' + shareCode
const body = '同一份定稿的发布正文。'
const driveUrl = 'https://pan.baidu.com/s/example'
const baidu = '通过百度网盘分享的文件：成品.pdf\n链接：' + driveUrl + '\n提取码：demo'
const image = { assetId: '810', seq: 1, caption: '发布封面', mimeType: 'image/png' }
const pdf = { assetId: '811', productId: '825', fileName: '成品.pdf', title: '正式成品' }
const imageBytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jU3sAAAAASUVORK5CYII=', 'base64')
const pdfBytes = Buffer.from('%PDF-1.4\nOffline publication UI fixture\n%%EOF\n')
const browser = await chromium.launch({ headless: true })
try {
  const snapshots = []
  for (const scenario of ['ordinary', 'material-link', 'malformed']) {
    const ordinary = scenario === 'ordinary'
    const malformed = scenario === 'malformed'
    const entry = ordinary ? '/p/' + shareCode : malformed ? materialLink.slice(0, -1) + 'B' : materialLink
    const routeRoot = ordinary ? ordinaryPath : materialLink
    const infoPath = ordinary ? routeRoot : routeRoot + '/view'
    const assetPath = item => routeRoot + '/assets/' + item.assetId + (ordinary ? '/content?contentVersion=2' : '')
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { globalThis.copiedText = text } } })
    })
    const calls = [], missed = [], errors = []
    await context.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url())
      const { pathname, search } = url
      if (url.origin === origin && request.method() === 'GET') {
        if (pathname === entry && request.isNavigationRequest()) return route.fulfill({ contentType: 'text/html', body: shell })
        if (assets.has(pathname)) return route.fulfill(assets.get(pathname))
        const target = pathname + search
        calls.push(target)
        const reply = data => route.fulfill({ json: { code: 200, data } })
        if (!malformed && pathname === infoPath) return reply({
          shareCode: ordinary ? shareCode : null, contentVersion: '2', status: 'ON_SALE',
          title: '隔离发布样例', postTitle: '实际标题', postBody: body, listingDescription: '成品上架描述',
          images: [image], products: [pdf], topicKeywords: ['练习'],
          baiduShares: [{ shareUrl: driveUrl, extractionCode: 'demo', files: [{ remoteFileName: pdf.fileName }] }]
        })
        if (!malformed && pathname === routeRoot + '/materials') {
          const texts = { TITLE: '实际标题', BODY: body, LISTING_DESCRIPTION: '成品上架描述', BAIDU: baidu }
          const text = texts[url.searchParams.get('kind')]
          if (text) return reply({ contentVersion: '2', text })
        }
        if (!malformed && target === assetPath(image)) return route.fulfill({ contentType: 'image/png', body: imageBytes })
        if (!malformed && target === assetPath(pdf)) return route.fulfill({ contentType: 'application/pdf', body: pdfBytes })
        if (ordinary && pathname === routeRoot + '/relations') return route.fulfill({ json: { code: 200, total: 1, rows: [{ id: '825', name: '成品关系样例', objectType: 'PRODUCT' }] } })
      }
      missed.push(url.pathname)
      return route.abort()
    })
    try {
      const page = await context.newPage()
      page.on('pageerror', error => errors.push(error.message))
      page.setDefaultTimeout(8000)
      const response = await page.goto(origin + entry)
      assert.equal(await response.text(), shell)
      if (malformed) {
        await page.getByText('分享地址不完整或无效', { exact: true }).waitFor()
        assert.deepEqual(calls, [])
      } else {
        await page.getByRole('heading', { name: '隔离发布样例' }).waitFor()
        assert.equal(await page.title(), '玉米资料库 · 发布台')
        assert.equal(await page.locator('.brand strong').textContent(), '玉米资料库')
        assert.equal(await page.locator('.overview .status').textContent(), '已发售')
        const cover = page.getByRole('img', { name: image.caption })
        await page.waitForFunction(() => globalThis.document.querySelector('.image-preview img')?.naturalWidth === 1)
        const coverBox = await cover.boundingBox()
        assert.ok(coverBox.width > 50)
        await page.getByRole('button', { name: '查看发布封面' }).click()
        const preview = page.getByRole('dialog', { name: '发布图片预览' })
        assert.equal(await preview.getByRole('link', { name: '打开原图' }).getAttribute('href'), assetPath(image))
        await preview.getByRole('button', { name: '关闭' }).click()
        const [imageDownload] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '保存', exact: true }).click()])
        assert.equal(imageDownload.suggestedFilename(), '01-发布图片.png')
        assert.deepEqual(await readFile(await imageDownload.path()), imageBytes)

        await page.getByRole('button', { name: /文案$/ }).click()
        await page.getByRole('heading', { name: '发布文案', exact: true }).waitFor()
        assert.equal(await page.locator('.post-body').textContent(), body)
        assert.equal(await page.getByRole('link', { name: /^链接：/ }).getAttribute('href'), driveUrl)
        for (const [button, text] of [['复制标题', '实际标题'], ['复制正文', body], ['复制描述', '成品上架描述'], ['复制网盘信息', baidu]]) {
          await page.getByRole('button', { name: button, exact: true }).click()
          await page.waitForFunction(value => globalThis.copiedText === value, text)
        }
        const product = page.getByRole('button', { name: /正式成品/ })
        const [download] = await Promise.all([page.waitForEvent('download'), product.click()])
        assert.equal(download.suggestedFilename(), pdf.fileName)
        assert.deepEqual(await readFile(await download.path()), pdfBytes)
        snapshots.push({
          image: coverBox,
          brand: await page.locator('.brand').innerText(),
          overview: await page.locator('.overview').innerText(),
          cards: await page.locator('.copy-card, .drive-card, .products, .bottom-tabs').allTextContents()
        })
        const relations = page.locator('summary').filter({ hasText: '关联知识库' })
        if (ordinary) {
          await relations.click()
          await page.getByText('成品关系样例', { exact: true }).waitFor()
          assert.equal(calls.filter(call => call.startsWith(ordinaryPath + '/relations?')).length, 1)
        } else {
          assert.equal(await relations.count(), 0)
          assert.equal(calls.some(call => call.includes('/relations')), false)
        }
        assert.ok(calls.includes(infoPath))
        assert.ok(calls.includes(assetPath(image)))
        assert.ok(calls.includes(assetPath(pdf)))
      }
      assert.deepEqual(missed, [])
      assert.deepEqual(errors, [])
      console.log('Shared production publication UI:', scenario, 'passed')
    } finally {
      await context.close()
    }
  }
  assert.deepEqual(snapshots[0], snapshots[1])
} finally {
  await browser.close()
}
