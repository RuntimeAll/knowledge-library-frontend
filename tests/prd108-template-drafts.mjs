import assert from 'node:assert/strict'
import { V2_TEMPLATE_SCHEMA } from '../src/views/knowledge/experience/template-v2-drafts.js'

export async function checkTemplateDraftEditor(page, site, token) {
  assert.equal(site, 'http://127.0.0.1:5273')
  const templateId = '26'
  const versionsPath = `/dev-api/knowledge/experiences/${templateId}/versions`
  const versionPath = '/dev-api/knowledge/experience-versions/'
  const response = await page.request.get(site + versionsPath, { headers: { Authorization: 'Bearer ' + token } })
  const original = await response.json()
  assert.equal(original.code, 200)
  assert(original.rows.some(row => row.status === 'PUBLISHED'), '需要真实的已发布模板历史')
  const highestOriginal = original.rows[0].versionNo
  const staged = new Map()
  const writeCalls = []
  const errors = []
  const path = '**/dev-api/knowledge/**'
  const fulfill = (route, payload) => route.fulfill({ json: { code: 200, ...payload } })

  async function mockVersionWrites(route) {
    const request = route.request()
    const url = new URL(request.url())
    const method = request.method()
    try {
      if (url.pathname === versionsPath && method === 'GET') {
        const status = url.searchParams.get('status')
        const pageSize = Number(url.searchParams.get('pageSize') || 10)
        const versions = [...staged.values(), ...original.rows].sort((a, b) => b.versionNo - a.versionNo)
          .filter(row => !status || status === row.status)
        return await fulfill(route, { rows: versions.slice(0, pageSize), total: versions.length })
      }
      if (url.pathname === versionsPath && method === 'POST') {
        const body = request.postDataJSON()
        const latest = Math.max(highestOriginal, ...[...staged.values()].map(row => row.versionNo))
        assert.equal(body.expectedVersionNo, latest)
        assert.match(body.idempotencyKey, /^[a-f0-9-]{36}$/)
        assert.equal(body.schemaVersion, V2_TEMPLATE_SCHEMA)
        assert(!Object.hasOwn(body.v2Definition, 'definitionHash'))
        const id = (90071992547413000n + BigInt(latest + 1)).toString()
        const value = { ...body, id, experienceId: templateId, versionNo: latest + 1, rowVersion: '0', status: 'DRAFT',
          definitionHash: 'a'.repeat(64) }
        staged.set(id, value)
        writeCalls.push({ action: '新增', id, body })
        return await fulfill(route, { data: value })
      }
      if (url.pathname.startsWith(versionPath)) {
        const [id, action] = url.pathname.slice(versionPath.length).split('/')
        const current = staged.get(id)
        if (!current) {
          if (method === 'GET') return await route.fallback()
          throw new Error('模板回归尝试写入真实版本：' + id)
        }
        if (method === 'GET') return await fulfill(route, { data: current })
        assert.equal(current.status, 'DRAFT')
        if (method === 'DELETE') {
          staged.delete(id)
          writeCalls.push({ action: '删除', id })
          return await fulfill(route, {})
        }
        const body = request.postDataJSON()
        assert.equal(body.rowVersion, current.rowVersion)
        if (method === 'PUT') {
          assert.equal(body.id, current.id)
          assert.equal(body.schemaVersion, V2_TEMPLATE_SCHEMA)
          assert(!Object.hasOwn(body, 'expectedVersionNo'))
          const value = { ...current, ...body, rowVersion: '1', definitionHash: 'b'.repeat(64) }
          staged.set(id, value)
          writeCalls.push({ action: '编辑', id, body })
          return await fulfill(route, { data: value })
        }
        assert.equal(action, 'publish')
        assert.equal(body.expectedDefinitionHash, current.definitionHash)
        const value = { ...current, status: 'PUBLISHED', rowVersion: '2' }
        staged.set(id, value)
        writeCalls.push({ action: '发布', id, body })
        return await fulfill(route, { data: value })
      }
      assert.equal(method, 'GET', '模板浏览器回归只允许受控的模拟写入')
      return await route.fallback()
    } catch (error) {
      errors.push(error.message)
      return await route.fulfill({ json: { code: 500, msg: '模板回归请求未通过断言' } })
    }
  }

  await page.route(path, mockVersionWrites)
  try {
    await page.goto(site + '/knowledge/experience?templateId=' + templateId, { waitUntil: 'domcontentloaded' })
    const drawer = page.getByRole('dialog', { name: /版本管理/ })
    const row = versionNo => drawer.getByRole('row').filter({ hasText: `第 ${versionNo} 版` })
    await row(highestOriginal).waitFor({ state: 'visible' })
    await drawer.getByRole('button', { name: '新增草稿', exact: true }).click()
    const creator = page.getByRole('dialog', { name: '新增模板版本', exact: true })
    await creator.getByRole('button', { name: '保存草稿', exact: true }).click()
    const first = row(highestOriginal + 1)
    await first.getByRole('button', { name: '编辑草稿', exact: true }).click()
    const editor = page.getByRole('dialog', { name: '编辑模板草稿', exact: true })
    await editor.getByRole('tab', { name: '版式定义 JSON', exact: true }).click()
    const definitionInput = editor.getByRole('textbox', { name: '版式定义 JSON', exact: true })
    const definition = JSON.parse(await definitionInput.inputValue())
    definition.components.find(component => component.kind === 'GLOBAL').config.page.orientation = 'LANDSCAPE'
    await definitionInput.fill(JSON.stringify(definition, null, 2))
    await editor.getByRole('button', { name: '保存草稿', exact: true }).click()
    await editor.waitFor({ state: 'hidden' })
    await first.getByRole('button', { name: '发布', exact: true }).click()
    await page.getByRole('dialog', { name: '发布模板', exact: true })
      .getByRole('button', { name: '确定', exact: true }).click()
    await first.getByRole('button', { name: '查看 v2 定义', exact: true }).waitFor({ state: 'visible' })
    assert.equal(await first.getByRole('button', { name: '删除草稿', exact: true }).count(), 0)
    await first.getByRole('button', { name: '复制草稿', exact: true }).click()
    await creator.getByRole('tab', { name: '版式定义 JSON', exact: true }).click()
    const copied = JSON.parse(await creator.getByRole('textbox', { name: '版式定义 JSON', exact: true }).inputValue())
    assert.deepEqual(copied, definition)
    await creator.getByRole('button', { name: '保存草稿', exact: true }).click()
    const second = row(highestOriginal + 2)
    await second.getByRole('button', { name: '删除草稿', exact: true }).click()
    await page.getByRole('dialog', { name: '删除草稿', exact: true })
      .getByRole('button', { name: '确定', exact: true }).click()
    await second.waitFor({ state: 'hidden' })
    assert.equal(writeCalls[1].body.v2Definition.components[0].config.page.orientation, 'LANDSCAPE')
    assert.notEqual(writeCalls[0].body.idempotencyKey, writeCalls[3].body.idempotencyKey)
    assert.deepEqual(writeCalls.map(call => call.action), ['新增', '编辑', '发布', '新增', '删除'])
    assert.deepEqual(errors, [])
    return { page: '资料模板草稿 CRUD', templateId, realPublishedVersionNo: highestOriginal, simulatedWrites: writeCalls.length }
  } finally {
    await page.unroute(path, mockVersionWrites)
  }
}
