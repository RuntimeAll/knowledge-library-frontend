import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'
import { createSSRApp, defineComponent, h, inject, provide } from 'vue'
import { renderToString } from 'vue/server-renderer'

const tableRows = Symbol('table rows')
let server
before(async () => {
  process.env.VITE_APP_BASE_API = '/dev-api'
  process.env.VITE_APP_BACKEND_URL = 'http://127.0.0.1:28086'
  server = await createServer({
    logLevel: 'error',
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, ws: false, hmr: false, watch: null },
    plugins: [{
      name: 'v2-fixture-isolation',
      enforce: 'pre',
      resolveId(id, importer) {
        if (id === './MaterialPreview.vue' && importer?.endsWith('CompositionDetail.vue')) return '\0fixture-material-preview'
        if (id === './HtmlPreview.vue' && importer?.includes('QuestionV2')) return '\0fixture-html-preview'
        if (id === '@/utils/request' || id.endsWith('/src/utils/request') || id.endsWith('/src/utils/request.js')) return '\0fixture-request'
      },
      load(id) {
        if (id === '\0fixture-material-preview') return 'export default {render() { return null }}'
        if (id === '\0fixture-html-preview') {
          return "import {h} from 'vue'; export default {props:['html'],render(){return h('figure',this.html)}}"
        }
        if (id === '\0fixture-request') return 'export default request => request'
      }
    }]
  })
})
after(async () => { if (server) await server.close() })

// Server render the actual displays with slot fixtures for Element Plus controls.
async function display(component, props, openWith) {
  const view = openWith ? {
    ...component,
    setup(input, context) {
      return component.setup(input, {
        ...context,
        expose(instance) {
          instance.show(openWith)
          context.expose(instance)
        }
      })
    }
  } : component
  const app = createSSRApp({ render: () => h(view, props) })
  const slot = (_, { slots }) => h('div', slots.default?.())
  for (const name of ['el-drawer', 'el-form', 'el-form-item', 'el-button', 'el-descriptions', 'el-descriptions-item']) {
    app.component(name, slot)
  }
  for (const name of ['el-select', 'el-option', 'el-input-number', 'el-pagination']) app.component(name, () => h('input'))
  app.directive('loading', { getSSRProps: () => ({}) })
  app.component('el-alert', (_, { attrs }) => h('p', attrs.title))
  app.component('el-tree', (_, { attrs }) => h('p', attrs.data.map(node => node.title).join('、')))
  app.component('el-table', defineComponent({
    props: ['data'],
    setup(table, { slots }) {
      provide(tableRows, () => table.data)
      return () => h('div', slots.default?.())
    }
  }))
  app.component('el-table-column', defineComponent({
    props: ['label', 'prop'],
    setup(column, { slots }) {
      const rows = inject(tableRows)
      return () => h('div', [
        h('strong', column.label),
        ...rows().map(row => h('div', slots.default?.({ row }) ?? String(row[column.prop] ?? '')))
      ])
    }
  }))
  return renderToString(app)
}

test('题元按一个共用题干、两道小问和 A/B/C 的顺序组织图文', async () => {
  const { default: view } = await server.ssrLoadModule('/src/views/knowledge/components/QuestionV2Detail.vue')
  const html = await display(view, { record: {
    schemaVersion: 'kb-question-records/v2',
    stem: '河水看起来很清澈',
    normalizedStemText: '河水看起来很清澈',
    metadata: { methods: [{ name: '比较观察', role: 'MAIN' }], goalTypes: ['生物识别'] },
    items: [
      {
        key: 'q29-1', stem: '最有可能是该微生物的是',
        options: ['A', 'B', 'C'].map((key, index) => ({ key, html: `<img src="kb-asset:${101 + index}">` }))
      },
      { key: 'q29-2', stem: '请结合观察结果说明理由' }
    ]
  } })
  const order = ['共用题干', '第 1 小问 · q29-1', 'kb-asset:101', 'kb-asset:102', 'kb-asset:103', '第 2 小问 · q29-2']
  for (let index = 0; index < order.length; index++) {
    assert.ok(html.indexOf(order[index]) > (index ? html.indexOf(order[index - 1]) : -1), order[index])
  }
  assert.doesNotMatch(html, /结构版本|检索与去重文本|比较观察|生物识别/)
  assert.doesNotMatch(html, /原卷分值|3 分|\[object Object\]/)
})

test('模板 v2 展示实际版式和参数，试迁的源模板标记为待补齐', async () => {
  const { default: view } = await server.ssrLoadModule('/src/views/knowledge/experience/TemplateV2Definition.vue')
  const html = await display(view, { version: {
    versionNo: 2,
    v2Definition: {
      profile: { type: 'EXAM', requiredComponents: ['GLOBAL'], bodyDepth: 1 },
      components: [{ kind: 'GLOBAL', enabled: true, config: { title: { align: 'CENTER' } } }],
      fieldSchema: [{ key: 'subtitle', scope: 'DOCUMENT', type: 'STRING', required: false }]
    }
  } })
  for (const text of ['第 2 版', '试卷', '全局样式', 'CENTER', 'subtitle']) assert.ok(html.includes(text), text)
  const migratedHtml = await display(view, { version: { versionNo: 1, v2Definition: { originalVersionId: '92' } } })
  assert.match(migratedHtml, /待补齐 v2 版式部件和参数规则/)
  assert.doesNotMatch(migratedHtml, /<h4>版式部件/)

  const { publishExperienceVersion } = await server.ssrLoadModule('/src/api/knowledge/experience.js')
  const hash = 'e'.repeat(64)
  assert.deepEqual(publishExperienceVersion('92', '3').data, { rowVersion: '3' })
  assert.deepEqual(publishExperienceVersion('92', '3', hash).data, { rowVersion: '3', expectedDefinitionHash: hash })
})

test('组合不同题位保留同一道题，显示已知分项、零分和准确历史版地址', async () => {
  const { default: view } = await server.ssrLoadModule('/src/views/knowledge/material/CompositionDetail.vue')
  const questionId = '90071992547409931'
  const html = await display(view, {}, {
    compositionId: '5001', structureVersion: 2, status: 'DRAFT', title: '对照题组', scoringMode: 'PER_SLOT',
    nodes: [{ nodeId: 'root', title: '试卷', sortOrder: 1 }],
    slots: [
      { slotId: 'slot-b', nodeId: 'root', seq: 2, questionId, score: 0 },
      { slotId: 'slot-a', nodeId: 'root', seq: 1, questionId, partScores: [{ partKey: 'q29-2', score: 3 }] }
    ]
  })
  assert.ok(html.indexOf('slot-a') > -1 && html.indexOf('slot-a') < html.indexOf('slot-b'))
  assert.equal(html.match(new RegExp(questionId, 'g')).length, 2)
  assert.match(html, /q29-2 · 3 分/)
  assert.match(html, /<div>0<\/div>/)
  assert.match(html, /本卷分值/)
  assert.doesNotMatch(html, /原卷分值/)

  const { getCompositionVersion } = await server.ssrLoadModule('/src/api/knowledge/material.js')
  assert.deepEqual(getCompositionVersion('5001', 1), { url: '/knowledge/material/5001/versions/1', method: 'get' })
})

test('卷库沿真实树序汇总题位，试卷预览连续显示题号', async () => {
  const { compositionTree, compositionSlots, previewPositions } = await server.ssrLoadModule('/src/views/knowledge/material/composition-reading.js')
  const tree = compositionTree([
    { nodeId: 'section-two', parentId: 'root', sortOrder: 3 },
    { nodeId: 'root', sortOrder: 1 },
    { nodeId: 'section-one', parentId: 'root', sortOrder: 1 }
  ])
  const slots = [
    { slotId: 'slot-three', nodeId: 'section-two', seq: 1, questionId: '7' },
    { slotId: 'slot-two', nodeId: 'root', seq: 2, questionId: '7' },
    { slotId: 'slot-one', nodeId: 'section-one', seq: 1, questionId: '8' }
  ]
  assert.deepEqual(compositionSlots(tree, slots, '').map(slot => slot.slotId), ['slot-one', 'slot-two', 'slot-three'])
  assert.deepEqual(compositionSlots(tree, slots, 'root').map(slot => slot.slotId), ['slot-two'])
  assert.deepEqual(previewPositions(tree, slots, true).map(slot => [slot.displayNumber, slot.seq]),
    [[1, 1], [2, 2], [3, 1]])
  assert.deepEqual(previewPositions(tree, slots).map(slot => slot.displayNumber), [1, 2, 1])
  const { listCompositions, listCompositionVersions } = await server.ssrLoadModule('/src/api/knowledge/material.js')
  const params = { pageNum: 2, pageSize: 10, title: '温州', status: 'DRAFT' }
  assert.deepEqual(listCompositions(params), { url: '/knowledge/material/compositions', method: 'get', params })
  const versionParams = { pageNum: 1, pageSize: 20 }
  assert.deepEqual(listCompositionVersions('90071992547409931', versionParams), { url: '/knowledge/material/90071992547409931/versions', method: 'get', params: versionParams })
})

test('组合阅读去除续页标记，仅显示有效整数分值', async () => {
  const { sectionDisplayTitle, displayIntegerScore } = await server.ssrLoadModule('/src/views/knowledge/material/composition-reading.js')
  assert.equal(sectionDisplayTitle('四、填空题（续）'), '四、填空题')
  assert.equal(sectionDisplayTitle('四、填空题 (续)'), '四、填空题')
  for (const missing of [null, undefined, '', ' ', '3.8', 3.8, -1, '无']) {
    assert.equal(displayIntegerScore(missing), null)
  }
  assert.equal(displayIntegerScore(0), 0)
  assert.equal(displayIntegerScore('3.00'), 3)
})
