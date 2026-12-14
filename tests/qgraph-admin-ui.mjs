import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createServer } from 'vite'
import { chromium } from 'playwright'

const port = 45240
const base = 'http://127.0.0.1:' + port
const reportDir = process.env.QGRAPH_ADMIN_EVIDENCE
process.env.VITE_APP_BACKEND_URL = 'http://127.0.0.1:45244'
const id = '90071992547409931', oldId = '90071992547409932', readyId = '90071992547409933'
const kpId = '301', outlineId = '401', nodeId = '501'
const revision = '90071992547409999', nextRevision = '90071992547410015'
const methodName = '根据测量数据的数量关系代入具体数值并结合刻度与测量单位反复检查结果是否符合题意'
const kpName = '测量误差与多次独立读数的比较以及刻度尺分度值和估读位数之间的关系'
const methods = [{ name: methodName, role: 'MAIN', methodCode: 'SUBSTITUTION' }, { name: methodName, role: 'AUX' }]
const issues = (missingKp, missingPrimary, missingContentRevision) => ({
  missingKp, missingPrimary, missingContentRevision,
  needsReview: missingKp || missingPrimary || missingContentRevision
})
const drafts = {
  [id]: { title: '待补考点科学题｜比较多次测量的长标题浏览与题元对账样例', status: 'DRAFT', details: issues(true, false, false), metadata: { kpIds: [], methods } },
  [oldId]: { title: '旧版待核草稿', status: 'DRAFT', details: issues(false, true, true), metadata: { kpIds: [kpId], methods } },
  [readyId]: { title: '已批准科学题', status: 'READY', details: issues(false, false, false), metadata: { kpIds: [kpId], primaryKpId: kpId, methods } }
}
const kp = { id: kpId, name: kpName, description: '比较多次独立测量的读数并说明仪器分度值与估读误差的关系。', subject: 'SCIENCE', depth: 1, outlineBindings: [], outlineIds: [],
  chapterReview: { missingChapter: true, chapterConflict: true, issues: [{ code: 'MISSING_TEXTBOOK_BACKLINK', outlineId, nodeId }] } }
const outline = { id: outlineId, title: '七上科学试测册', catalogKind: 'TEXTBOOK', subject: 'SCIENCE', status: 'CONFIRMED',
  nodes: [{ id: nodeId, title: '测量与估读', parentId: null, kpIds: [] }] }
const routes = [{ path: '/knowledge', component: 'Layout', name: 'Knowledge', meta: { title: '知识库管理' },
  children: [['question', 'KnowledgeQuestion', '题库'], ['kp', 'KnowledgeKp', '考点'], ['outline', 'KnowledgeOutline', '教材大纲']]
    .map(([path, name, title]) => ({ path, component: 'knowledge/' + path + '/index', name, meta: { title } })) }]
const actions = [], writes = [], reads = []
let trusted = true, postResponse = 'conflict', saved = false
let batch
function question(questionId) {
  const row = drafts[questionId]
  const isSaved = questionId === id && saved
  const metadata = isSaved ? {
    kpIds: [kpId], primaryKpId: kpId, chapterRefs: [{ nodeId, role: 'PRIMARY' }], methods
  } : row.metadata
  const rowVersion = isSaved ? '1' : '0'
  return {
    id: questionId, title: row.title, rowVersion, status: row.status, subject: 'SCIENCE',
    contentKind: 'EXERCISE', questionType: 'CALCULATION', unitKind: 'SINGLE',
    layoutMode: 'PLAIN', paginationMode: 'FLOW',
    kpIds: metadata.kpIds, relationshipReview: isSaved ? issues(false, false, false) : row.details,
    ...(questionId === oldId ? {} : { contentRevisionId: isSaved ? nextRevision : revision }),
    questionV2: { questionId, rowVersion, metadata, stem: '用刻度尺读出物体长度。' },
    chapterNames: isSaved ? [{ id: nodeId, outlineId, name: '测量与估读' }] : []
  }
}

async function routeApi(route) {
  const request = route.request(), url = new URL(request.url()), path = url.pathname.replace(/^\/dev-api/, '')
  const params = Object.fromEntries(url.searchParams)
  reads.push({ method: request.method(), path, params })
  const json = data => route.fulfill({ json: { code: 200, ...data } })
  const rows = (entries, total = entries.length) => json({ rows: entries, total })
  if (path === '/getInfo') return json({
    user: { userId: trusted ? '1' : '3', userName: 'isolated-ui', nickName: '隔离页面夹具' },
    roles: [trusted ? 'admin' : 'teacher'],
    permissions: trusted ? ['*:*:*'] : ['knowledge:question:list', 'knowledge:question:query', 'knowledge:question:edit',
      'knowledge:import:execute', 'knowledge:import:query', 'knowledge:kp:list', 'knowledge:kp:query']
  })
  if (path === '/getRouters') return json({ data: routes })
  if (path.startsWith('/system/dict/data/type/')) {
    const labels = { 'kb_question_status': { DRAFT: '草稿', READY: '已批准' }, kb_subject: { SCIENCE: '科学' },
      kb_content_kind: { EXERCISE: '练习题' }, kb_question_type: { CALCULATION: '计算题' },
      kb_import_status: { SUCCESS: '导入成功', PARTIAL: '部分成功' }, kb_import_item_status: { SUCCESS: '成功', FAILED: '失败' } }
    return json({ data: Object.entries(labels[path.split('/').at(-1)] || {}).map(([dictValue, dictLabel]) => ({ dictValue, dictLabel })) })
  }
  if (path === '/knowledge/question/list') {
    let selected = Object.keys(drafts).map(question)
    if (params.status) selected = selected.filter(q => q.status === params.status)
    if (params.purpose === 'NORMAL') selected = selected.filter(q => q.status === 'READY')
    if (params.relationshipIssue) {
      const flag = { MISSING_KP: 'missingKp', MISSING_PRIMARY: 'missingPrimary', NEEDS_REVIEW: 'needsReview', MISSING_CONTENT_REVISION: 'missingContentRevision' }[params.relationshipIssue]
      selected = selected.filter(q => q.relationshipReview[flag])
    }
    if (params.methodCode) selected = selected.filter(q => q.questionV2.metadata.methods.some(m => m.methodCode === params.methodCode && (!params.methodRole || m.role === params.methodRole)))
    if (params.kpId) selected = selected.filter(q => q.kpIds.includes(params.kpId))
    return rows(selected, params.relationshipIssue === 'MISSING_KP' && selected.length ? 11 : selected.length)
  }
  if (path === '/knowledge/kp/list') return rows([kp])
  if (path === '/knowledge/kp/names') return json({ data: [{ id: kpId, name: kp.name }] })
  if (path === '/knowledge/kp/' + kpId) return json({ data: kp })
  if (path === '/knowledge/outline/list') return rows([outline])
  if (path === '/knowledge/outline/options') return json({ data: { grades: [], terms: [], textbookVersions: [] } })
  if (path === '/knowledge/outline/' + outlineId) return json({ data: outline })
  if (path === '/knowledge/question/' + id + '/occurrences') return json({ data: [] })
  if (/^\/knowledge\/question\/\d+$/.test(path)) return json({ data: question(path.split('/').at(-1)) })
  if (path === '/knowledge/import/schema') return json({ data: { instanceId: 'isolated-qgraph-instance' } })
  if (path === '/knowledge/import/intake') {
    const envelope = request.postDataJSON()
    writes.push(envelope)
    if (postResponse === 'conflict') return json({ code: 409, msg: '草稿版本已变化' })
    if (postResponse === 'forbidden') return json({ code: 403, msg: '系统管理员身份校验拒绝' })
    const { request: { idempotencyKey, records } } = envelope
    const item = records[0]
    batch = { batchId: '601', idempotencyKey, status: 'SUCCESS', successCount: 1, failureCount: 0,
      items: [{ clientKey: item.clientKey, questionId: item.questionId, status: 'SUCCESS', intent: item.intent }] }
    saved = true
    if (postResponse === 'disconnect') return route.abort('connectionreset')
    return json({ data: { batch, intake: envelope.intake } })
  }
  if (path === '/knowledge/import/by-key') return batch?.idempotencyKey === params.idempotencyKey
    ? json({ data: batch })
    : json({ code: 404, msg: '导入批次不存在或无权读取' })
  if (path === '/knowledge/import/intake/601') return json({ data: { batch, intake: [] } })
  if (path === '/knowledge/import/intake/602') return json({ data: {
    batch: { batchId: '602', status: 'PARTIAL', successCount: 1, failureCount: 1, items: [
      { clientKey: 'paper:q03', questionId: oldId, status: 'SUCCESS', intent: 'create' },
      { clientKey: 'paper:q04', status: 'FAILED', intent: 'create', message: '夹具缺失原图' }
    ] },
    intake: [{ clientKey: 'paper:q03', sourceRef: { input: '合成样卷.pdf', locator: '第 2 页', originalNumber: '3' } }]
  } })
  return json({ data: [], rows: [], total: 0 })
}

async function newPage(browser, viewport) {
  const context = await browser.newContext({ viewport })
  await context.addCookies([{ name: 'Admin-Token', value: 'synthetic-playwright-auth', url: base }])
  await context.route('**/*', (route) => {
    if (!route.request().url().startsWith(base + '/')) return route.abort()
    if (route.request().url().startsWith(base + '/dev-api/')) return routeApi(route)
    return route.continue()
  })
  const page = await context.newPage()
  page.setDefaultTimeout(9000)
  page.on('pageerror', error => actions.push({ browserError: error.message }))
  return page
}

const listCalls = path => reads.filter(read => read.path === '/knowledge/' + path + '/list')
async function select(page, parent, field, option) {
  await parent.locator('.el-form-item').filter({ hasText: field }).locator('.el-select__wrapper').first().click()
  await page.getByRole('option', { name: option, exact: true }).click()
}
async function noOverflow(locator) {
  assert.equal(await locator.evaluate(el => el.scrollWidth <= el.clientWidth + 2), true)
}

async function assertReadable(locator, wrap = false) {
  await locator.waitFor()
  const measured = await locator.evaluate(el => {
    const style = el.ownerDocument.defaultView.getComputedStyle(el)
    const range = el.ownerDocument.createRange()
    range.selectNodeContents(el)
    const rects = [...range.getClientRects()]
    const color = value => value.match(/\d+(?:\.\d+)?/g).map(Number)
    const luminance = value => color(value).slice(0, 3).reduce((sum, channel, index) => {
      const normalized = channel / 255
      const linear = normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4
      return sum + linear * [0.2126, 0.7152, 0.0722][index]
    }, 0)
    let background = 'rgb(255, 255, 255)'
    for (let current = el; current; current = current.parentElement) {
      const candidate = current.ownerDocument.defaultView.getComputedStyle(current).backgroundColor
      const parts = color(candidate)
      if (parts.length === 3 || parts[3] === 1) { background = candidate; break }
    }
    const colors = [luminance(style.color), luminance(background)].sort((a, b) => b - a)
    return { font: parseFloat(style.fontSize), contrast: (colors[0] + 0.05) / (colors[1] + 0.05),
      lines: rects.length, width: el.getBoundingClientRect().width }
  })
  assert.ok(measured.font >= 14 && measured.width > 40)
  assert.ok(measured.contrast >= 4.5, '详情正文与有效背景的对比度须至少为 4.5')
  if (wrap) assert.ok(measured.lines > 1, '长文本需换行且可读')
}

async function fillRevision(page, panel) {
  await panel.getByRole('button', { name: '修订草稿考点与章节' }).click()
  await panel.getByRole('button', { name: '选择考点', exact: true }).click()
  const pick = page.getByRole('dialog', { name: '选择考点' })
  await pick.getByRole('row').filter({ hasText: kpName }).getByRole('button', { name: '选择', exact: true }).click()
  await pick.getByRole('button', { name: '完成选择' }).click()
  await select(page, panel, '主考点', kpName)
  await panel.getByRole('button', { name: '更换大纲' }).click()
  const pickOutline = page.getByRole('dialog', { name: '选择大纲' })
  await pickOutline.getByRole('row').filter({ hasText: outline.title }).getByRole('button', { name: '选择', exact: true }).click()
  await panel.locator('.el-form-item').filter({ has: page.getByText('章节', { exact: true }) }).locator('.el-select__wrapper').click()
  await page.getByText('测量与估读', { exact: true }).last().click()
  await panel.getByRole('button', { name: '加入显式章节' }).click()
  await panel.getByRole('button', { name: '保存考点与显式章节' }).click()
}

async function openFixtureBatch(page) {
  await page.goto(base + '/knowledge/question?importBatchId=602&importItemKey=paper%3Aq03')
  const batchView = page.getByRole('dialog', { name: '上传 HTML 新建题目 / 导出回流' })
  await batchView.getByText('当前待核', { exact: false }).waitFor()
  await batchView.getByText('第 2 页', { exact: true }).waitFor()
  await batchView.getByText('paper:q04', { exact: true }).waitFor()
  assert.equal(await batchView.getByText('夹具缺失原图', { exact: true }).count(), 1)
  await batchView.getByRole('link', { name: '查看题目 #' + oldId }).click()
  await page.getByRole('region', { name: '解法、考点和版本' }).getByText('未返回，待核', { exact: true }).waitFor()
  actions.push('从统一录题批次按 clientKey 展开，第 2 页第 3 题保留待核，第 4 题失败，返回题目详情')
}

async function run(browser) {
  const page = await newPage(browser, { width: 1360, height: 960 })
  await page.goto(base + '/knowledge/question')
  await page.getByRole('button', { name: drafts[id].title, exact: true }).waitFor()
  assert.equal(listCalls('question').length, 1)
  await select(page, page, '题元待办', '无考点')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await page.getByText('共 11 条', { exact: true }).waitFor()
  assert.equal(listCalls('question').at(-1).params.relationshipIssue, 'MISSING_KP')
  await Promise.all([
    page.waitForResponse(response => response.url().includes('pageNum=2')),
    page.locator('.el-pagination').getByText('2', { exact: true }).click()
  ])
  assert.equal(listCalls('question').at(-1).params.pageNum, '2')
  await select(page, page, '题元待办', '缺少内容修订号')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await page.getByRole('button', { name: '旧版待核草稿', exact: true }).waitFor()
  assert.equal(listCalls('question').at(-1).params.pageNum, '1')

  await page.getByPlaceholder('输入稳定码').fill('SUBSTITUTION')
  await select(page, page, '解法角色', '辅助解法')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await page.getByText('暂无记录，请新增或调整搜索条件', { exact: true }).waitFor()
  assert.equal(listCalls('question').at(-1).params.methodRole, 'AUX')
  await select(page, page, '解法角色', '主解法')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await page.getByRole('button', { name: '旧版待核草稿', exact: true }).waitFor()
  actions.push('服务端筛选提交真实分页参数，按同条解法码和角色查询，搜索复位页码')

  await page.goto(base + '/knowledge/question?questionId=' + id)
  const panel = page.getByRole('region', { name: '解法、考点和版本' })
  await panel.getByText(revision, { exact: true }).waitFor()
  assert.equal(await panel.getByText(methodName, { exact: true }).count(), 2)
  await panel.getByText('未标编码', { exact: true }).waitFor()
  await fillRevision(page, panel)
  await page.getByRole('button', { name: '返回核对', exact: true }).click()
  assert.equal(writes.length, 0)
  await panel.getByRole('button', { name: '保存考点与显式章节' }).click()
  await page.getByRole('button', { name: '保存修订', exact: true }).click()
  await panel.getByText('草稿版本已变化', { exact: true }).waitFor()
  assert.equal(writes.length, 1)
  assert.equal(writes[0].request.records[0].expectedContentRevisionId, revision)
  assert.deepEqual(writes[0].request.records[0].metadata, { kpIds: [kpId], primaryKpId: kpId, chapterRefs: [{ nodeId, role: 'PRIMARY' }] })
  await panel.getByRole('button', { name: '重新读取题目' }).click()
  postResponse = 'forbidden'
  await fillRevision(page, panel)
  await page.getByRole('button', { name: '保存修订', exact: true }).click()
  await panel.getByText('系统管理员身份校验拒绝', { exact: true }).waitFor()
  await panel.getByRole('button', { name: '重新读取题目' }).click()
  postResponse = 'disconnect'
  await fillRevision(page, panel)
  await page.getByRole('button', { name: '保存修订', exact: true }).click()
  await panel.getByRole('button', { name: '按原提交查回' }).waitFor()
  assert.equal(saved, true)
  postResponse = 'success'
  await page.reload()
  await panel.getByRole('button', { name: '按原提交查回' }).click()
  await panel.getByText('批次 601 已保存并核对读回。', { exact: true }).waitFor()
  assert.equal(writes.length, 3, '找回已保存原批次后无需再次提交')
  const lookup = reads.findLast(entry => entry.path === '/knowledge/import/by-key')
  assert.equal(lookup.params.idempotencyKey, writes.at(-1).request.idempotencyKey)
  await panel.getByText(nextRevision, { exact: true }).waitFor()
  await page.locator('.question-type').getByText('计算题', { exact: true }).waitFor()
  await page.locator('.question-type').getByText('练习题', { exact: true }).waitFor()
  assert.equal(await page.locator('.question-type').getByText('历史值（当前未启用）').count(), 0)
  const pointName = panel.getByText(kpName, { exact: true }).first()
  const pointAction = panel.getByRole('link', { name: '继续处理考点 ' + kpName, exact: true }).first()
  await assertReadable(pointName)
  await pointAction.hover()
  const nameRect = await pointName.boundingBox(), actionRect = await pointAction.boundingBox()
  assert.ok(nameRect.x + nameRect.width <= actionRect.x || nameRect.y + nameRect.height <= actionRect.y)
  assert.equal(await pointAction.evaluate(el => el.ownerDocument.defaultView.getComputedStyle(el).cursor), 'pointer')
  if (reportDir) await page.screenshot({ path: join(reportDir, 'desktop-1360.png') })
  await pointAction.click()
  const kpDialog = page.getByRole('dialog', { name: '查看考点' })
  await kpDialog.getByRole('link', { name: '核对章节 #' + nodeId }).waitFor()
  await kpDialog.getByRole('button', { name: '返回原题' }).click()
  await panel.getByText(nextRevision, { exact: true }).waitFor()
  await panel.getByRole('link', { name: '查看教材章节 测量与估读' }).click()
  await page.getByText('测量与估读', { exact: true }).first().waitFor()
  actions.push('草稿双版本、主辅同名、拒绝、取消、丢响应重开按同键、正例读回及题到考点和教材连通')
  await openFixtureBatch(page)

  await page.goto(base + '/knowledge/kp?outlineId=' + outlineId + '&missingChapter=true')
  await page.getByRole('button', { name: kp.name, exact: true }).waitFor()
  assert.equal(listCalls('kp').at(-1).params.missingChapter, 'true')
  await select(page, page, '章节待办', '章节关系异常')
  await Promise.all([
    page.waitForResponse(response => response.url().includes('chapterIssue=CONFLICT')),
    page.getByRole('button', { name: '搜索', exact: true }).click()
  ])
  await page.getByRole('button', { name: kp.name, exact: true }).click()
  await kpDialog.getByRole('link', { name: '核对章节 #' + nodeId }).click()
  await page.getByText('测量与估读', { exact: true }).first().waitFor()

  await page.goto(base + '/knowledge/question?questionId=' + readyId)
  await panel.getByText('当前题目状态不允许直接修订关联。', { exact: true }).waitFor()
  await page.goto(base + '/knowledge/question?questionId=' + oldId)
  await panel.getByText('当前题目缺少可核对的同版题元，待人工核实。', { exact: true }).waitFor()
  assert.equal(await panel.getByRole('button', { name: '修订草稿考点与章节' }).count(), 0)
  actions.push('原按教材待挂章及新异常筛选，定位异常节点；已批准和缺内容指针均无修订入口')

  trusted = false
  const narrow = await newPage(browser, { width: 390, height: 844 })
  await narrow.goto(base + '/knowledge/question?questionId=' + id)
  const compact = narrow.getByRole('region', { name: '解法、考点和版本' })
  await compact.getByText('当前账号无权修订公题关联。', { exact: true }).waitFor()
  assert.equal(await compact.getByRole('button', { name: '修订草稿考点与章节' }).count(), 0)
  await noOverflow(narrow.locator('html'))
  await noOverflow(compact)
  await assertReadable(compact.getByText(methodName, { exact: true }).first(), true)
  await assertReadable(compact.getByText(kpName, { exact: true }).first(), true)
  await narrow.waitForFunction(() => globalThis.document.querySelector('.question-reading').getBoundingClientRect().right <= globalThis.innerWidth)
  await compact.evaluate(el => el.scrollIntoView({ block: 'start' }))
  if (reportDir) await narrow.screenshot({ path: join(reportDir, 'narrow-question-390.png') })
  await compact.getByRole('link', { name: '继续处理考点 ' + kpName, exact: true }).first().click()
  const narrowKp = narrow.getByRole('dialog', { name: '查看考点' })
  await narrowKp.getByText('章节关系异常', { exact: false }).first().waitFor()
  await noOverflow(narrowKp)
  await assertReadable(narrowKp.getByText(kp.description, { exact: true }))
  assert.equal(await narrowKp.locator('input[disabled]').count(), 0)
  if (reportDir) await narrow.screenshot({ path: join(reportDir, 'narrow-390.png') })
  actions.push('390 像素实点窄屏题目和考点详情，无横向溢出；非系统管理员即使有菜单编辑权限也无入口')
  assert.equal(actions.filter(action => action.browserError).length, 0)
}

const server = await createServer({ server: { host: '127.0.0.1', port, strictPort: true, open: false }, logLevel: 'error' })
await server.listen()
let browser
try {
  if (reportDir) await mkdir(reportDir, { recursive: true })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  await run(browser)
  console.log(JSON.stringify({ actions, count: actions.length, reads: reads.length, postAttempts: writes.length }, null, 2))
  if (reportDir) await writeFile(join(reportDir, 'browser-result.json'), JSON.stringify({ actions, reads, postAttempts: writes.length }, null, 2))
} catch (error) {
  if (reportDir) {
    const lastPage = browser?.contexts().at(-1)?.pages().at(-1)
    await lastPage?.screenshot({ path: join(reportDir, 'failed.png') }).catch(() => {})
    await writeFile(join(reportDir, 'browser-failure.json'), JSON.stringify({ error: error.message, actions, reads }, null, 2))
  }
  throw error
} finally {
  await browser?.close()
  await server.close()
}
