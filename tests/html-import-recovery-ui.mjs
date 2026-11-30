import assert from 'node:assert/strict'
import { stat } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { chromium } from 'playwright'

const port = process.env.KB_IMPORT_FIXTURE_PORT || '5273'
assert.match(port, /^\d{4,5}$/)
const base = 'http://127.0.0.1:' + port
const fixtureDist = process.env.KB_IMPORT_FIXTURE_DIST ? resolve(process.env.KB_IMPORT_FIXTURE_DIST) : null
const key = 'isolated:批次/A B'
const file = { name: 'fixture.html', mimeType: 'text/html', buffer: Buffer.from(
  '<!doctype html><meta name="kb-schema" content="kb-question-html/v1"><article data-client-key="import-fixture" data-intent="create">'
  + '<script type="application/json" data-kb-metadata>{"title":"隔离导入样例","questionType":"CALCULATION","subject":"MATH","unitKind":"GROUP"}</script>'
  + '<section data-part="stem"><div data-kb-role="group"><p data-item-key="1">1+1</p><p data-item-key="2">1+2</p><p data-item-key="3">1+3</p></div></section></article>') }
const picture = { name: 'one.png', mimeType: 'image/png', buffer: Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jU3sAAAAASUVORK5CYII=', 'base64') }
const browser = await chromium.launch({ headless: true })
const restored = (status = 'SUCCESS', extra = {}) => ({ code: 200, data: {
  batchId: '9223372036854775806', idempotencyKey: key, status, inputReady: status !== 'RECEIVING',
  successCount: status === 'SUCCESS' ? 1 : 0, failureCount: 0, items: [], ...extra
} })
const missing = { code: 404, msg: '导入批次不存在或无权读取' }
try {
  for (const scenario of ['ordinary', 'processing', 'missing', 'late-receipt', 'receiving', 'lookup-failure', 'no-query']) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 960 } })
    await context.addCookies([{ name: 'Admin-Token', value: 'isolated-import-fixture', url: base }])
    await context.route('**/*', async route => {
      const url = new URL(route.request().url())
      if (url.origin !== base) return route.abort()
      if (!fixtureDist) return route.continue()
      const relative = ['/knowledge/question', '/', '/login'].includes(url.pathname) ? 'index.html' : url.pathname.slice(1)
      const file = resolve(fixtureDist, relative)
      if (file.startsWith(fixtureDist + sep) && (await stat(file).catch(() => null))?.isFile()) return route.fulfill({ path: file })
      return route.fulfill({ status: 404, body: 'Missing offline fixture asset' })
    })
    const calls = [], uploads = [], errors = []
    let reads = 0
    await context.route('**/dev-api/**', async route => {
      const request = route.request(), url = new URL(request.url())
      const endpoint = url.pathname.slice('/dev-api'.length)
      let body = { code: 200, data: [], rows: [], total: 0 }
      if (endpoint === '/getInfo') body = { code: 200, user: { userId: 'fixture', userName: 'fixture' }, roles: ['fixture'],
        permissions: ['knowledge:import:execute', ...(scenario === 'no-query' ? [] : ['knowledge:import:query'])] }
      if (endpoint === '/getRouters') body = { code: 200, data: [{ path: '/knowledge', component: 'Layout', name: 'Knowledge',
        children: [{ path: 'question', component: 'knowledge/question/index', name: 'QuestionList', meta: { title: '题库' } }] }] }
      if (endpoint === '/knowledge/import/schema') body = { code: 200, data: { instanceId: 'isolated' } }
      if (endpoint === '/knowledge/import/html') {
        calls.push('POST')
        const multi = await new Response(request.postDataBuffer(), { headers: { 'content-type': request.headers()['content-type'] } }).formData()
        uploads.push({ key: multi.get('idempotencyKey'), file: Buffer.from(await multi.get('file').arrayBuffer()),
          resources: await Promise.all(multi.getAll('resources').map(async part => Buffer.from(await part.arrayBuffer()))) })
        if (scenario === 'ordinary' || uploads.length > 1) body = restored()
        else return route.abort()
      }
      if (endpoint === '/knowledge/import/by-key') {
        calls.push('GET:' + url.searchParams.get('idempotencyKey'))
        reads++
        if (scenario === 'processing') body = restored('PROCESSING', { leaseUntil: '2099-01-01T00:00:00Z' })
        else if (scenario === 'receiving') body = restored('RECEIVING', { leaseUntil: reads === 1 ? '2099-01-01T00:00:00Z' : '2020-01-01T00:00:00Z' })
        else if (scenario === 'late-receipt' && reads > 1) body = restored()
        else if (scenario === 'lookup-failure') {
          if (reads === 1) return route.fulfill({ status: 404, contentType: 'text/plain', body: 'Not found' })
          if (reads === 2) body = { code: 403, msg: '无权读取' }
          else if (reads === 3) body = restored('SUCCESS', { idempotencyKey: '不同的提交标识' })
          else body = { code: 503, msg: '查询服务暂不可用' }
        } else body = missing
      }
      if (endpoint === '/knowledge/import/9223372036854775806') {
        calls.push('GET-BATCH')
        body = restored()
      }
      return route.fulfill({ json: body })
    })
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    page.setDefaultTimeout(12000)
    await page.goto(base + '/knowledge/question')
    await page.getByRole('button', { name: '导入 / 回流 HTML', exact: true }).click()
    const modal = page.getByRole('dialog', { name: '上传 HTML 新建题目 / 导出回流', exact: true })
    const submit = modal.getByRole('button', { name: '上传并导入', exact: true })
    const retry = modal.getByRole('button', { name: '按原请求重试上传', exact: true })
    const lookup = modal.getByRole('button', { name: '按提交标识查回', exact: true })
    const receipt = modal.getByText(/批次编号：9223372036854775806/)
    const originalKey = modal.locator('.el-form-item').filter({ hasText: '提交标识' }).getByRole('textbox')
    await modal.locator('input[type=file]').nth(0).setInputFiles(file)
    await modal.locator('input[type=file]').nth(1).setInputFiles(picture)
    await modal.getByText('本地内容元数据（1 条）', { exact: true }).waitFor()
    await originalKey.fill(key)
    await submit.click()

    const byKey = 'GET:' + key
    let expected = ['POST', byKey]
    if (scenario === 'ordinary') {
      await receipt.waitFor()
      expected = ['POST']
    } else if (scenario === 'processing') {
      await receipt.waitFor()
      assert.equal(await retry.count(), 0)
      assert.ok(await submit.isDisabled())
      assert.ok(await modal.getByRole('button', { name: '恢复未完成题目' }).isDisabled())
      await modal.getByRole('button', { name: '刷新结果', exact: true }).click()
      await modal.getByText(/成功 1，失败 0/).waitFor()
      expected.push('GET-BATCH')
    } else if (scenario === 'missing' || scenario === 'late-receipt' || scenario === 'receiving') {
      if (scenario === 'receiving') {
        await receipt.waitFor()
        assert.equal(await retry.count(), 0)
        await lookup.click()
        expected.push(byKey)
      }
      await retry.waitFor()
      assert.deepEqual(calls, expected, scenario)
      assert.equal(await originalKey.inputValue(), key)
      assert.ok(await originalKey.isDisabled())
      await retry.click()
      await modal.getByText(/成功 1，失败 0/).waitFor()
      expected.push(byKey)
      if (scenario !== 'late-receipt') expected.push('POST')
    } else if (scenario === 'lookup-failure') {
      await modal.getByText('暂时无法确认导入结果，请先查回原批次。').waitFor()
      assert.equal(await retry.count(), 0)
      await lookup.click()
      await modal.getByText('原批次暂未查回：无权读取').waitFor()
      assert.equal(await retry.count(), 0)
      await lookup.click()
      await modal.getByText('原批次暂未查回：未收到与原提交标识一致的批次回执').waitFor()
      assert.equal(await retry.count(), 0)
      await lookup.click()
      await modal.getByText('原批次暂未查回：查询服务暂不可用').waitFor()
      assert.equal(await retry.count(), 0)
      expected.push(byKey, byKey, byKey)
    } else {
      await modal.getByText('当前账号没有导入查询权限，无法确认原批次，请联系管理员。').waitFor()
      assert.equal(await retry.count(), 0)
      assert.ok(await lookup.isDisabled())
      expected = ['POST']
    }
    assert.deepEqual(calls, expected, scenario)
    assert.ok(uploads.length >= 1)
    for (const upload of uploads) assert.deepEqual(upload, { key, file: file.buffer, resources: [picture.buffer] })
    assert.deepEqual(errors, [])
    await context.close()
  }
  console.log('HTML import: 7 browser scenarios verified; by-key first, original file/key/asset preserved, no blind POST')
} finally {
  await browser.close()
}
