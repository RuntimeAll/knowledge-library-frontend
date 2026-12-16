<template>
  <div class="knowledge-page">
    <resource-list
      ref="listRef"
      type="kp"
      :initial-query="routeScope"
      @add="edit()"
      @edit="edit"
      @detail="detail"
    >
      <template #filters="{ query }">
        <el-form-item label="章节待办">
          <el-select v-model="query.chapterIssue" clearable placeholder="全部章节状态" style="width: 170px">
            <el-option v-for="(name, issue) in chapterIssues" :key="issue" :label="name" :value="issue" />
          </el-select>
        </el-form-item>
        <el-form-item label="学科">
          <enum-select v-model="query.subject" field="subject" clearable style="width: 140px" />
        </el-form-item>
        <outline-scope-filter
          :outline-id="query.outlineId"
          :outline-node-id="query.outlineNodeId"
          @update:outline-id="setFilterOutline(query, $event)"
          @update:outline-node-id="setFilterChapter(query, $event)"
        />
        <el-form-item v-if="query.outlineId">
          <el-checkbox
            :model-value="query.missingChapter === true"
            @change="toggleMissingChapter"
          >
            只看待挂章
          </el-checkbox>
        </el-form-item>
        <el-form-item label="父考点">
          <record-picker :model-value="parentIds(query.parentId)" type="kp" :multiple="false"
            :filters="{ subject: query.subject || undefined }" @update:model-value="query.parentId = $event[0]" />
          <el-checkbox :model-value="String(query.parentId) === '0'" @change="query.parentId = $event ? 0 : undefined">只看顶级</el-checkbox>
        </el-form-item>
      </template>
      <template #columns>
        <el-table-column label="章节待办" min-width="168">
          <template #default="{ row }">
            <div v-for="issue in chapterIssueLabels(row.chapterReview)" :key="issue">{{ issue }}</div>
            <span v-if="!chapterIssueLabels(row.chapterReview).length">—</span>
          </template>
        </el-table-column>
        <el-table-column label="学科" width="100">
          <template #default="{ row }"><classification-tag field="subject" :value="row.subject" /></template>
        </el-table-column>
        <el-table-column label="层级" width="100">
          <template #default="{ row }">{{ depthLabel(row.depth) }}</template>
        </el-table-column>
        <el-table-column label="所属顶级考点" prop="rootName" min-width="160" show-overflow-tooltip />
        <el-table-column
          label="定义"
          prop="description"
          min-width="260"
          show-overflow-tooltip
        />
        <el-table-column label="挂载教材与章节" min-width="280">
          <template #default="{ row }"><outline-bindings :bindings="row.outlineBindings" /></template>
        </el-table-column>
      </template>
    </resource-list>
    <el-dialog
      v-model="open"
      :title="`${readonly ? '查看' : form.id ? '编辑' : '新增'}考点`"
      width="min(800px, calc(100vw - 20px))"
      append-to-body
      destroy-on-close
    >
      <p v-if="form.id && chapterIssueLabels(form.chapterReview).length" class="kp-review-notice" role="status">
        {{ chapterIssueLabels(form.chapterReview).join('、') }}
      </p>
      <ul v-if="form.chapterReview?.issues?.length" class="chapter-issues">
        <li v-for="(issue, index) in form.chapterReview.issues"
          :key="[issue.code, issue.outlineId, issue.nodeId, index].join(':')">
          <span>{{ chapterIssueLabel(issue.code) }}</span>
          <router-link v-if="canBrowseOutline && relationId(issue.outlineId)"
            :to="{ path: '/knowledge/outline', query: { outlineId: issue.outlineId, nodeId: issue.nodeId || undefined } }">
            {{ issue.nodeId ? '核对章节 #' + issue.nodeId : '核对教材 #' + issue.outlineId }}
          </router-link>
        </li>
      </ul>
      <dl v-if="readonly" class="kp-readonly">
        <dt>正式名称</dt><dd>{{ form.name }}</dd>
        <dt>定义</dt><dd>{{ form.description || '未记录定义' }}</dd>
        <dt>学科</dt><dd><classification-tag field="subject" :value="form.subject" unknown-label="学科待核" /></dd>
        <dt>父考点</dt>
        <dd v-if="parentIds(form.parentId).length"><relation-names type="kp" :ids="parentIds(form.parentId)" detail /></dd>
        <dd v-else>顶级考点</dd>
        <dt>当前层级</dt><dd>{{ depthLabel(form.depth) }}<template v-if="form.rootName"> · {{ form.rootName }}</template></dd>
        <dt>教材与章节</dt>
        <dd>
          <outline-bindings v-if="form.outlineBindings?.length" :bindings="form.outlineBindings" />
          <relation-names v-else-if="form.outlineIds.length" type="outline" :ids="form.outlineIds" detail />
          <span v-else>尚未挂载教材大纲</span>
        </dd>
        <template v-if="form.remark"><dt>备注</dt><dd>{{ form.remark }}</dd></template>
      </dl>
      <el-form
        v-else
        ref="formRef"
        :model="form"
        label-width="100px"
        :disabled="saving"
        :rules="rules"
      >
        <el-form-item label="正式名称" prop="name">
          <el-input v-model="form.name" maxlength="200" show-word-limit />
        </el-form-item>
        <el-form-item label="定义">
          <el-input
            v-model="form.description"
            type="textarea"
            :rows="4"
            placeholder="说明该考点的知识内涵和边界"
          />
        </el-form-item>
        <el-form-item label="学科" prop="subject">
          <enum-select v-model="form.subject" field="subject" />
        </el-form-item>
        <el-form-item label="父考点">
          <record-picker :model-value="parentIds(form.parentId)" type="kp" :multiple="false"
            :exclude-ids="form.id ? [form.id] : []" :filters="{ subject: form.subject || undefined }"
            @update:model-value="form.parentId = $event[0] || 0" />
          <div class="form-hint">不选父考点即为顶级。每个考点只能有一个父考点，层级由系统计算。</div>
        </el-form-item>
        <el-form-item v-if="form.id" label="当前层级">
          <span>{{ depthLabel(form.depth) }} · 所属顶级考点：{{ form.rootName || '—' }}</span>
          <div class="form-hint">这里显示已保存的层级；修改父考点后，保存时同步更新。</div>
        </el-form-item>
        <el-form-item label="教材大纲" prop="outlineIds">
          <record-picker v-model="form.outlineIds" type="outline"
            :disabled="!form.subject" :before-remove="confirmOutlineRemoval" :known-records="knownOutlines"
            :filters="{ catalogKind: 'TEXTBOOK', subject: form.subject || undefined }" />
          <div class="form-hint">选择同学科教材，再选择该大纲下的章节或小节。</div>
        </el-form-item>
        <el-form-item v-if="!readonly && form.outlineIds?.length" label="章节位置">
          <div class="chapter-selectors">
            <kp-chapter-select
              v-for="outlineId in form.outlineIds"
              :key="String(outlineId)"
              :outline-id="outlineId"
              :bindings="savedOutlineBindings.get(String(outlineId))"
              :model-value="selectedChapters(outlineId)"
              @update:model-value="chapterSelections.set(String(outlineId), $event)"
            />
          </div>
          <div class="form-hint">可同时挂载多处。取消旧位置并选择新位置后，点击保存。分册暂缺章节时可先留空。</div>
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="form.remark" type="textarea" />
        </el-form-item>
      </el-form>
      <el-alert v-if="!readonly"
        title="嵌套考点是直接子级；组合只表达知识联系，不改变层级。不能关联自身、形成循环，或为一个子考点设置多个父级。"
        type="info"
        :closable="false"
        class="mb8"
      />
      <el-descriptions :column="1" border>
        <el-descriptions-item label="嵌套考点">
          <record-picker
            v-if="!readonly"
            v-model="form.nestedIds"
            type="kp"
            :exclude-ids="form.id ? [form.id] : []"
            :filters="{ subject: form.subject || undefined }"
          />
          <relation-names v-else type="kp" :ids="form.nestedIds" detail />
        </el-descriptions-item>
        <el-descriptions-item label="组合考点">
          <record-picker
            v-if="!readonly"
            v-model="form.componentIds"
            type="kp"
            :exclude-ids="form.id ? [form.id] : []"
            :filters="{ subject: form.subject || undefined }"
          />
          <relation-names v-else type="kp" :ids="form.componentIds" detail />
        </el-descriptions-item>
      </el-descriptions>
      <template #footer>
        <el-button v-if="readonly && returnQuestionId" v-hasPermi="['knowledge:question:query']"
          link type="primary" @click="returnToQuestion">返回原题</el-button>
        <el-button v-if="readonly && form.id && chapterIssueLabels(form.chapterReview).length"
          v-hasPermi="['knowledge:kp:edit']" link type="primary" @click="readonly = false">核对教材归属</el-button>
        <el-button v-if="readonly && form.id" v-hasPermi="['knowledge:question:list']" link type="primary" @click="browseQuestions">查看相关题目</el-button>
        <el-button
          v-if="!readonly"
          type="primary"
          :loading="saving"
          @click="save"
        >
          保存
        </el-button>
        <el-button @click="open = false">
          {{ readonly ? '关闭' : '取消' }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>
<script setup>
import ResourceList from '../components/ResourceList.vue'
import RecordPicker from '../components/RecordPicker.vue'
import RelationNames from '../components/RelationNames.vue'
import ClassificationTag from '../components/ClassificationTag.vue'
import EnumSelect from '../components/EnumSelect.vue'
import OutlineBindings from '../components/OutlineBindings.vue'
import OutlineScopeFilter from '../components/OutlineScopeFilter.vue'
import { getRecord, saveRecord } from '@/api/knowledge'
import KpChapterSelect from './KpChapterSelect.vue'
import { buildChapterBindingPatch, chapterNodeIds, groupOutlineBindings } from './chapter-bindings'
import { ElMessage, ElMessageBox } from 'element-plus'
import { createRequestGeneration } from '@/utils/request-generation'
import { checkPermi } from '@/utils/permission'
import { chapterIssues, chapterIssueLabel, chapterIssueLabels } from '../components/relationship-review'
import { relationId } from '../components/question-teaching-metadata'

defineOptions({ name: 'KnowledgeKp' })

const listRef = ref(),
  formRef = ref(),
  open = ref(false),
  readonly = ref(false),
  saving = ref(false),
  form = ref({})
const chapterSelections = ref(new Map())
const savedOutlineBindings = computed(() => groupOutlineBindings(form.value.outlineBindings))
const knownOutlines = computed(() => Array.from(savedOutlineBindings.value, ([id, [binding]]) => ({
  id, title: binding.outlineTitle
})).filter(record => record.title))
const rules = {
  name: [{ required: true, message: '请填写考点正式名称', trigger: 'blur' }],
  subject: [{ required: true, message: '请选择学科', trigger: 'change' }],
  outlineIds: [{ type: 'array', required: true, min: 1, message: '请至少挂载一份教材大纲', trigger: 'change' }]
}
const route = useRoute(), router = useRouter()
const returnQuestionId = computed(() => readonly.value && String(form.value.id) === route.query.kpId &&
  typeof route.query.fromQuestionId === 'string' ? relationId(route.query.fromQuestionId) : undefined)
const canBrowseOutline = computed(() => checkPermi(['knowledge:outline:query']) && checkPermi(['knowledge:outline:list']))
const detailRequests = createRequestGeneration()
onBeforeUnmount(detailRequests.invalidate)
const routeScope = computed(() => {
  const outlineId = route.query.outlineId || undefined
  const outlineNodeId = route.query.outlineNodeId || undefined
  return {
    outlineId,
    outlineNodeId,
    missingChapter: outlineId && !outlineNodeId && route.query.missingChapter === 'true' ? true : undefined
  }
})
function setFilterOutline(query, id) {
  query.outlineId = id
  if (!id) query.missingChapter = undefined
}
function setFilterChapter(query, id) {
  query.outlineNodeId = id
  if (id) query.missingChapter = undefined
}
function toggleMissingChapter(checked) {
  const filters = { missingChapter: checked ? true : undefined }
  if (checked) filters.outlineNodeId = undefined
  listRef.value?.setFilters(filters)
}
function parentIds(id) {
  return /^[1-9]\d*$/.test(String(id ?? '')) ? [id] : []
}
function depthLabel(depth) {
  return Number(depth) === 1 ? '顶级' : Number(depth) > 1 ? `第 ${depth} 级` : '待计算'
}
function syncScope() {
  if (route.path !== '/knowledge/kp') {
    detailRequests.invalidate()
    open.value = false
    return
  }
  listRef.value?.setFilters(routeScope.value)
}
watch(() => [route.path, route.query.outlineId, route.query.outlineNodeId, route.query.missingChapter], syncScope)
function openRouteKp() {
  if (route.path !== '/knowledge/kp' || typeof route.query.kpId !== 'string') return
  const id = relationId(route.query.kpId)
  if (id) detail({ id })
}
watch(() => [route.path, route.query.kpId], openRouteKp)
onMounted(openRouteKp)
async function edit(row, view = false) {
  const ticket = detailRequests.start()
  let data
  try {
    data = row?.id
      ? (await getRecord('kp', row.id)).data
      : { name: '', subject: '', parentId: 0, outlineIds: [], nestedIds: [], componentIds: [] }
  } catch {
    return
  }
  if (!detailRequests.current(ticket)) return
  readonly.value = view
  form.value = data
  if (String(form.value.parentId) === '0') form.value.parentId = 0
  form.value.outlineIds ||= []
  chapterSelections.value = new Map()
  form.value.nestedIds ||= []
  form.value.componentIds ||= []
  open.value = true
}
function detail(row) {
  return edit(row, true)
}
function returnToQuestion() {
  router.push({ path: '/knowledge/question', query: { questionId: returnQuestionId.value, view: 'maintenance' } })
}
function browseQuestions() {
  open.value = false
  router.push({ path: '/knowledge/question', query: { kpId: form.value.id, view: 'maintenance' } })
}
function selectedChapters(outlineId) {
  const key = String(outlineId)
  return chapterSelections.value.get(key) ?? chapterNodeIds(savedOutlineBindings.value.get(key))
}
async function confirmOutlineRemoval(outlineId) {
  const key = String(outlineId)
  if (!chapterNodeIds(savedOutlineBindings.value.get(key)).length && !selectedChapters(key).length) return true
  return ElMessageBox.confirm('保存后将一并移除此大纲的章节位置。', '移除教材大纲', {
    confirmButtonText: '移除',
    cancelButtonText: '取消',
    type: 'warning'
  }).then(() => true, () => false)
}
async function save() {
  if (saving.value) return
  saving.value = true
  try {
    if (!(await formRef.value.validate().catch(() => false))) return
    const { id, rowVersion, name, description, subject, parentId, outlineIds, nestedIds, componentIds, remark } = form.value
    const chapterBindings = buildChapterBindingPatch(outlineIds, savedOutlineBindings.value, chapterSelections.value)
    await saveRecord('kp', {
      id, rowVersion, name, description, subject, parentId, outlineIds, nestedIds, componentIds, remark,
      ...(chapterBindings.length ? { chapterBindings } : {})
    })
    ElMessage.success('考点保存成功')
    open.value = false
    listRef.value.reload()
  } finally {
    saving.value = false
  }
}
</script>
<style scoped>
.chapter-selectors { display: grid; gap: 12px; width: 100%; }
.kp-readonly { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 10px 14px; margin: 14px 0; font-size: 14px; line-height: 1.6; color: var(--el-text-color-primary); }
.kp-readonly dt { font-weight: 600; }
.kp-readonly dd { margin: 0; overflow-wrap: anywhere; white-space: pre-wrap; }
.kp-readonly :deep(.binding-detail) { color: var(--el-text-color-regular); font-size: 14px; }
.kp-review-notice { padding: 8px 12px; margin: 0; border-inline-start: 3px solid var(--el-color-warning); background: var(--el-fill-color-light); color: var(--el-text-color-primary); }
.chapter-issues { display: grid; gap: 6px; padding-inline-start: 20px; overflow-wrap: anywhere; }
.chapter-issues a { margin-inline-start: 8px; color: var(--el-color-primary-dark-2); text-decoration: underline; text-underline-offset: 3px; }
@media (max-width: 460px) {
  .kp-readonly { grid-template-columns: minmax(0, 1fr); gap: 4px; }
  .kp-readonly dd { margin-bottom: 6px; }
}
.form-hint { width: 100%; font-size: 12px; line-height: 1.6; color: #909399; margin-top: 4px; }
</style>
