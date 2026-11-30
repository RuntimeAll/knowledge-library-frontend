<template>
  <section class="knowledge-page outline-library" aria-labelledby="outline-title">
    <header class="outline-heading">
      <h1 id="outline-title">统一课程大纲</h1>
    </header>
    <section class="outline-branches" aria-label="课程大纲教材分支">
      <resource-list
        ref="listRef"
        type="outline"
        resource-label="教材分册"
        :resolve-keyword="resolveBranchKeyword"
        :show-selection="false"
        :default-query="{ catalogKind: 'TEXTBOOK' }"
        :action-width="168"
        @add="edit()"
        @edit="edit"
        @detail="detail"
      >
        <template #filters="{ query }">
          <el-form-item v-for="field in catalogFields" :key="field.key" :label="field.label">
            <enum-select v-model="query[field.key]" :field="field.dict || field.key" style="width: 150px" />
          </el-form-item>
          <el-form-item label="目录覆盖">
            <el-select v-model="query.coverageStatus" aria-label="目录覆盖" clearable placeholder="全部目录覆盖" style="width: 150px">
              <el-option v-for="(name, value) in coverageLabels" :key="value" :label="name" :value="value" />
            </el-select>
          </el-form-item>
        </template>
        <template v-if="canReadOutline" #expand="{ row }">
          <outline-branch-chapters
            :key="chapterRevisions[row.id] || 0"
            :outline-id="row.id"
            :title="branchTitle(row)"
            @browse="browseOutlineQuestions(row.id, $event)"
          />
        </template>
        <template #title="{ row }">
          <span class="branch-title">{{ branchTitle(row) }}</span>
        </template>
        <template #columns>
          <el-table-column label="版次" min-width="178">
            <template #default="{ row }">{{ editionLabel(row.edition) || '—' }}</template>
          </el-table-column>
          <el-table-column label="目录覆盖" min-width="180">
            <template #default="{ row }">
              <el-tag :type="coverageTypes[row.coverageStatus] || 'info'">
                {{ coverageLabels[row.coverageStatus] || '待评估' }}
              </el-tag>
              <span class="coverage-count">{{ row.nodeCount ?? '—' }} 节点</span>
              <el-button
                v-if="row.coverageStatus && row.coverageStatus !== 'COMPLETE'"
                v-hasPermi="['knowledge:outline:query']"
                link
                type="primary"
                @click="manage(row)"
              >
                查看待补
              </el-button>
            </template>
          </el-table-column>
          <el-table-column label="待挂章" width="98">
            <template #default="{ row }">
              <template v-if="row.pendingKpCount > 0 && canReadKp">
                <el-button link type="primary" @click="browseKps(row.id, true)">{{ row.pendingKpCount }} 考点</el-button>
              </template>
              <span v-else>{{ row.pendingKpCount ?? '—' }}</span>
            </template>
          </el-table-column>
          <el-table-column label="核对状态" width="110">
            <template #default="{ row }">{{ label('outlineStatus', row.status) }}</template>
          </el-table-column>
        </template>
      </resource-list>
    </section>
    <el-dialog
      v-model="open"
      :title="`${readonly ? '查看' : form.id ? '编辑' : '新增'}目录分支`"
      width="650px"
      append-to-body
      destroy-on-close
    >
      <el-form
        ref="formRef"
        :model="form"
        label-width="90px"
        :disabled="readonly || saving"
        :rules="rules"
      >
        <el-form-item label="分支名称" prop="title">
          <el-input v-model="form.title" maxlength="200" show-word-limit />
        </el-form-item>
        <el-form-item label="说明">
          <el-input v-model="form.description" type="textarea" :rows="4" />
        </el-form-item>
        <el-form-item v-for="field in catalogFields" :key="field.key" :label="field.label">
          <enum-select v-model="form[field.key]" :field="field.dict || field.key" :allow-create="field.key === 'textbookVersion'" />
        </el-form-item>
        <el-form-item label="修订 / ISBN">
          <el-input v-model="form.edition" maxlength="100" placeholder="以实际课本版权页为准，未知留空并保持待核对" />
        </el-form-item>
        <el-form-item label="核对依据">
          <el-input v-model="form.catalogSource" type="textarea" maxlength="1000" placeholder="教材目录页来源或文件编号；确认教材大纲前必须填写" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="form.remark" type="textarea" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button
          v-if="!readonly"
          type="primary"
          :loading="saving"
          @click="save"
        >
          保存
        </el-button>
        <el-button @click="open = false">关闭</el-button>
      </template>
    </el-dialog>
    <el-drawer
      v-model="treeOpen"
      :title="branchTitle(outline)"
      size="85%"
      destroy-on-close
    >
      <outline-coverage-panel
        :outline="outline"
        @browse-pending="browseKps(outline.id, true)"
        @updated="coverageUpdated"
      />
      <el-button
        v-hasPermi="['knowledge:outline:edit']"
        type="primary"
        plain
        icon="Plus"
        @click="editNode()"
      >
        新增顶层节点
      </el-button>
      <el-button icon="Refresh" @click="loadTree">刷新</el-button>
      <el-button v-hasPermi="['knowledge:question:list']" @click="browseQuestions()">按此分支查内容</el-button>
      <el-table
        class="branch-chapters"
        v-loading="treeLoading"
        :data="tree"
        row-key="id"
        highlight-current-row
        :current-row-key="route.query.nodeId"
        default-expand-all
        :tree-props="{ children: 'children' }"
        empty-text="暂无目录节点，请新增顶层节点"
      >
        <el-table-column label="目录节点" prop="title" min-width="260" />
        <el-table-column label="顺序" prop="sortOrder" width="80" />
        <el-table-column label="关联考点" min-width="260">
          <template #default="{ row }">
            <relation-names type="kp" :ids="row.kpIds" />
          </template>
        </el-table-column>
        <el-table-column label="操作" width="290">
          <template #default="{ row }">
            <el-button v-hasPermi="['knowledge:question:list']" link type="primary" @click="browseQuestions(row)">查内容</el-button>
            <el-button
              v-hasPermi="['knowledge:outline:edit']"
              link
              type="primary"
              @click="editNode(undefined, row)"
            >
              加子节点
            </el-button>
            <el-button
              v-hasPermi="['knowledge:outline:edit']"
              link
              type="primary"
              @click="editNode(row)"
            >
              编辑
            </el-button>
            <el-button
              v-hasPermi="['knowledge:outline:edit']"
              link
              type="danger"
              @click="removeNode(row)"
            >
              删除
            </el-button>
          </template>
        </el-table-column>
      </el-table>
      <template v-if="outline.catalogKind === 'TEXTBOOK' && canReadKp">
        <el-divider content-position="left">本教材挂载考点</el-divider>
        <el-button v-hasPermi="['knowledge:kp:list']" plain class="mb8" @click="browseKps()">在考点管理中查看</el-button>
        <el-table v-loading="kpLoading" :data="boundKps" empty-text="尚未挂载考点，请在考点管理中选择此教材大纲">
          <el-table-column label="考点" prop="name" min-width="160" />
          <el-table-column label="定义" prop="description" min-width="220" show-overflow-tooltip />
          <el-table-column label="教材章节位置" min-width="260">
            <template #default="{ row }"><outline-bindings :bindings="(row.outlineBindings || []).filter(binding => String(binding.outlineId) === String(outline.id))" /></template>
          </el-table-column>
        </el-table>
        <pagination v-show="kpTotal > 0" :total="kpTotal" v-model:page="kpQuery.pageNum" v-model:limit="kpQuery.pageSize" @pagination="loadKps" />
      </template>
    </el-drawer>
    <el-dialog
      v-model="nodeOpen"
      :title="node.id ? '编辑目录节点' : '新增目录节点'"
      width="700px"
      append-to-body
      destroy-on-close
    >
      <el-form
        ref="nodeRef"
        :model="node"
        label-width="100px"
        :rules="rules"
        :disabled="saving"
      >
        <el-form-item label="上级节点">
          <el-tree-select
            v-model="node.parentId"
            :data="parentOptions"
            :props="{ label: 'title', value: 'id', children: 'children' }"
            node-key="id"
            check-strictly
            clearable
            placeholder="不选则为顶层节点"
            style="width: 100%"
          />
        </el-form-item>
        <el-form-item label="节点名称" prop="title">
          <el-input v-model="node.title" maxlength="200" />
        </el-form-item>
        <el-form-item label="显示顺序">
          <el-input-number v-model="node.sortOrder" :min="0" :max="9999" />
        </el-form-item>
        <el-form-item label="关联考点">
          <record-picker v-model="node.kpIds" type="kp" :filters="{ subject: outline.subject || undefined, outlineId: outline.catalogKind === 'TEXTBOOK' ? outline.id : undefined }" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button type="primary" :loading="saving" @click="saveNode">
          保存节点
        </el-button>
        <el-button @click="nodeOpen = false">取消</el-button>
      </template>
    </el-dialog>
  </section>
</template>
<script setup>
import ResourceList from '../components/ResourceList.vue'
import OutlineBranchChapters from './OutlineBranchChapters.vue'
import OutlineCoveragePanel from './OutlineCoveragePanel.vue'
import { coverageLabels, coverageTypes } from './coverage'
import { buildChapterTree } from './chapter-tree'
import { checkPermi } from '@/utils/permission'
import RecordPicker from '../components/RecordPicker.vue'
import RelationNames from '../components/RelationNames.vue'
import EnumSelect from '../components/EnumSelect.vue'
import OutlineBindings from '../components/OutlineBindings.vue'
import { dictionaries, label, loadOutlineOptions, optionLists, optionStates } from '../components/labels'
import { getRecord, saveRecord, knowledgeRequest, listRecords } from '@/api/knowledge'
import { ElMessage, ElMessageBox } from 'element-plus'

defineOptions({ name: 'KnowledgeOutline' })

const catalogFields = [
  { key: 'subject', label: '科目' },
  { key: 'textbookVersion', label: '教材版本' },
  { key: 'grade', label: '年级' },
  { key: 'term', label: '学期' },
  { key: 'status', dict: 'outlineStatus', label: '核对状态' }
]
const canReadOutline = computed(() => checkPermi(['knowledge:outline:query']))
const canReadKp = computed(() => checkPermi(['knowledge:kp:list']))
const chapterRevisions = reactive({})
const volumeNames = { FIRST: '上册', SECOND: '下册' }

function branchTitle(row) {
  if (row.catalogKind === 'MATERIAL_COVERAGE') return row.title
  const textbook = dictionaries.textbookVersion?.[row.textbookVersion]
    || (optionStates.textbookVersion === 'ready' ? row.textbookVersion : '')
  const grade = dictionaries.grade?.[row.grade]
  const subject = dictionaries.subject?.[row.subject]
  return [textbook, grade, volumeNames[row.term], subject].filter(Boolean).join('') || '教材目录'
}

function resolveBranchKeyword(keyword) {
  const title = keyword.trim()
  for (const textbook of optionLists.textbookVersion || []) {
    if (!title.startsWith(textbook.label)) continue
    for (const grade of optionLists.grade || []) {
      const volume = textbook.label + grade.label
      if (!title.startsWith(volume)) continue
      const termAndSubject = title.slice(volume.length)
      const term = Object.keys(volumeNames).find(key => termAndSubject.startsWith(volumeNames[key]))
      const subject = term && (optionLists.subject || []).find(option => option.label === termAndSubject.slice(volumeNames[term].length))
      if (subject) return { textbookVersion: textbook.value, grade: grade.value, term, subject: subject.value }
    }
  }
  return { title }
}

function editionLabel(edition) {
  const value = (edition || '').trim()
  const revision = value.match(/^(?:[0-9]{4}年(?:[0-9]{1,2}月)?)?第[0-9一二三四五六七八九十]+版/)
  if (revision) return revision[0]
  const isbn = value.match(/ISBN\s*([0-9Xx-]+)/i)
  if (isbn) return 'ISBN ' + isbn[1]
  const year = value.match(/^([0-9]{4})(?:年?版)?$/) || value.match(/（([0-9]{4})）$/)
  if (year) return year[1] + '版'
  const electronic = value.match(/^教育部审定([0-9]{4}).*电子版/)
  return electronic ? electronic[1] + '电子版' : ''
}

const listRef = ref(),
  formRef = ref(),
  nodeRef = ref(),
  open = ref(false),
  readonly = ref(false),
  saving = ref(false),
  form = ref({}),
  treeOpen = ref(false),
  treeLoading = ref(false),
  outline = ref({}),
  nodeOpen = ref(false),
  node = ref({})
const route = useRoute(), router = useRouter()
const boundKps = ref([]), kpTotal = ref(0), kpLoading = ref(false)
const kpQuery = reactive({ pageNum: 1, pageSize: 10 })
function syncRoute() {
  if (route.path !== '/knowledge/outline') {
    treeOpen.value = false
    nodeOpen.value = false
    open.value = false
    return
  }
  if (/^\d+$/.test(String(route.query.outlineId || ''))) manage({ id: route.query.outlineId })
}
watch(() => [route.path, route.query.outlineId, route.query.nodeId], syncRoute)
onMounted(syncRoute)
function browseQuestions(node) {
  treeOpen.value = false
  browseOutlineQuestions(outline.value.id, node?.id)
}
function browseOutlineQuestions(outlineId, outlineNodeId) {
  router.push({ path: '/knowledge/question', query: { outlineId, outlineNodeId, view: 'maintenance' } })
}
function browseKps(outlineId = outline.value.id, pending = false) {
  treeOpen.value = false
  router.push({ path: '/knowledge/kp', query: { outlineId, missingChapter: pending ? 'true' : undefined } })
}
function coverageUpdated(data) {
  if (String(outline.value.id) === String(data.id)) outline.value = data
  listRef.value.reload()
}
async function loadKps() {
  if (outline.value.catalogKind !== 'TEXTBOOK' || !canReadKp.value) return
  kpLoading.value = true
  try {
    const result = await listRecords('kp', { ...kpQuery, outlineId: outline.value.id })
    boundKps.value = result.rows || []
    kpTotal.value = Number(result.total || 0)
  } finally { kpLoading.value = false }
}
const rules = {
  title: [{ required: true, message: '请填写名称', trigger: 'blur' }]
}
async function edit(row, view = false) {
  readonly.value = view
  form.value = row?.id
    ? (await getRecord('outline', row.id)).data
    : { title: '', catalogKind: 'TEXTBOOK', textbookVersion: 'ZHEJIAO', grade: 'G7', term: 'FIRST', status: 'DRAFT' }
  open.value = true
}
function detail(row) {
  return manage(row)
}
async function save() {
  if (!(await formRef.value.validate().catch(() => false))) return
  saving.value = true
  try {
    const { id, rowVersion, title, description, catalogKind, subject, textbookVersion,
      grade, term, edition, catalogSource, status, remark } = form.value
    await saveRecord('outline', {
      id, rowVersion, title, description, catalogKind, subject, textbookVersion,
      grade, term, edition, catalogSource, status, remark
    })
    await loadOutlineOptions(true)
    ElMessage.success('目录分支已保存')
    open.value = false
    listRef.value.reload()
  } finally {
    saving.value = false
  }
}
async function manage(row) {
  outline.value = { ...row }
  kpQuery.pageNum = 1
  boundKps.value = []
  kpTotal.value = 0
  treeOpen.value = true
  await loadTree()
}
async function loadTree() {
  treeLoading.value = true
  try {
    outline.value = (await getRecord('outline', outline.value.id)).data
    await loadKps()
  } finally {
    treeLoading.value = false
  }
}
const tree = computed(() => buildChapterTree(outline.value.nodes))
const parentOptions = computed(() => {
  const filter = (nodes) =>
    nodes
      .filter((item) => String(item.id) !== String(node.value.id))
      .map((item) => ({ ...item, children: filter(item.children) }))
  return filter(tree.value)
})
function editNode(row, parent) {
  node.value = row
    ? { ...row, children: undefined, kpIds: [...(row.kpIds || [])] }
    : {
        outlineId: outline.value.id,
        parentId: parent?.id || null,
        title: '',
        sortOrder: 0,
        kpIds: []
      }
  nodeOpen.value = true
}
async function saveNode() {
  if (!(await nodeRef.value.validate().catch(() => false))) return
  saving.value = true
  try {
    await knowledgeRequest('/outline/node', node.value.id ? 'put' : 'post', {
      ...node.value,
      outlineId: outline.value.id,
      parentId: node.value.parentId || null
    })
    ElMessage.success('目录节点保存成功')
    nodeOpen.value = false
    invalidateBranchChapters()
    await Promise.all([loadTree(), listRef.value.reload()])
  } finally {
    saving.value = false
  }
}
async function removeNode(row) {
  try {
    await ElMessageBox.confirm(
      `确认删除节点“${row.title}”？存在子节点时需先处理子节点。`,
      '删除节点',
      { type: 'warning' }
    )
  } catch {
    return
  }
  await knowledgeRequest(`/outline/node/${row.id}`, 'delete')
  ElMessage.success('节点删除成功')
  invalidateBranchChapters()
  await Promise.all([loadTree(), listRef.value.reload()])
}
function invalidateBranchChapters() {
  const id = outline.value.id
  chapterRevisions[id] = (chapterRevisions[id] || 0) + 1
}
</script>
<style scoped>
.outline-heading {
  margin: 20px 20px 0;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--el-border-color-light);
}
.outline-heading h1 {
  margin: 0;
  font-size: 23px;
  color: var(--el-text-color-primary);
}
.branch-title {
  display: block;
  white-space: normal;
  text-align: left;
  line-height: 1.5;
}
.coverage-count {
  margin-inline-start: 8px;
  color: var(--el-text-color-secondary);
}
.branch-chapters {
  margin-top: 16px;
}
</style>
