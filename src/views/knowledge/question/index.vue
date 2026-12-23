<template>
  <div v-if="showSearch" class="knowledge-page">
    <question-finder v-if="searchAllowed" :key="route.fullPath" />
    <el-empty v-else description="当前账号无权查看此项" />
  </div>
  <div v-else-if="showLive" class="knowledge-page">
    <intake-scope v-if="liveAllowed" />
    <el-empty v-else description="当前账号无权查看此项" />
  </div>
  <div v-else class="knowledge-page">
    <el-button v-if="searchAllowed" type="primary" plain style="margin: 16px 0 0 20px" @click="openSearch">
      口语找题
    </el-button>
    <el-button v-if="liveAllowed" type="primary" plain style="margin: 16px 0 0 20px" @click="router.push({path: route.path, query: {intake:'1'}})">
      按题位续做
    </el-button>
    <el-radio-group v-model="view" class="question-views" @change="syncScope">
      <el-radio-button v-if="canMaintain" value="MAINTENANCE">全部记录</el-radio-button>
      <el-radio-button value="NORMAL">已批准</el-radio-button>
      <el-radio-button v-if="canMaintain" value="DRAFT">草稿</el-radio-button>
      <el-radio-button v-if="canMaintain" value="DELETED">已删除 / 回收站</el-radio-button>
      <el-radio-button v-if="canMaintain" value="RETIRED">历史停用</el-radio-button>
    </el-radio-group>
    <resource-list
      ref="listRef"
      type="question"
      :initial-query="routeScope"
      :default-query="viewQuery"
      :show-delete="false"
      :show-edit="!['DELETED', 'RETIRED'].includes(view)"
      :action-width="340"
      @add="importRef.show('create')"
      @edit="(row) => editorRef.show(row)"
      @detail="(row) => detailRef.show(row)"
    >
      <template #title="{ row }">
        <question-list-title :text="row.title || row.name || ''" />
      </template>
      <template #filters="{ query }">
        <el-form-item label="题元待办">
          <el-select v-model="query.relationshipIssue" clearable placeholder="全部题元状态" style="width: 168px">
            <el-option v-for="(name, issue) in questionIssues" :key="issue" :label="name" :value="issue" />
          </el-select>
        </el-form-item>
        <el-form-item label="解法编码">
          <el-input v-model.trim="query.methodCode" maxlength="64" clearable placeholder="输入稳定码"
            @update:model-value="value => { if (!value) query.methodRole = undefined }" />
        </el-form-item>
        <el-form-item v-if="query.methodCode" label="解法角色">
          <el-select v-model="query.methodRole" clearable placeholder="全部角色" style="width: 136px">
            <el-option label="主解法" value="MAIN" />
            <el-option label="辅助解法" value="AUX" />
          </el-select>
        </el-form-item>
        <el-form-item label="内容类型">
          <enum-select v-model="query.contentKind" field="contentKind" clearable style="width: 140px" />
        </el-form-item>
        <el-form-item label="创作类型">
          <enum-select
            v-model="query.creationKind"
            field="creationKind"
            clearable
            style="width: 140px"
          />
        </el-form-item>
        <el-form-item label="题干关键词">
          <el-input v-model="query.query" clearable placeholder="在题干中搜索" />
        </el-form-item>
        <el-form-item label="搜索方式">
          <el-select
            v-model="query.matchMode"
            clearable
            placeholder="包含匹配"
            style="width: 140px"
          >
            <el-option label="包含匹配" value="CONTAINS" />
            <el-option label="全文检索" value="FULLTEXT" />
          </el-select>
        </el-form-item>
        <el-form-item label="学科">
          <enum-select
            v-model="query.subject"
            field="subject"
            clearable
            style="width: 140px"
          />
        </el-form-item>
        <el-form-item label="题型">
          <enum-select
            v-model="query.questionType"
            field="questionType"
            clearable
            style="width: 140px"
          />
        </el-form-item>
        <el-form-item label="难度">
          <enum-select
            v-model="query.difficulty"
            field="difficulty"
            clearable
            style="width: 130px"
          />
        </el-form-item>
        <el-form-item label="题图">
          <el-select v-model="query.hasImage" clearable style="width: 130px">
            <el-option label="有图片" :value="true" />
            <el-option label="无图片" :value="false" />
          </el-select>
        </el-form-item>
        <el-form-item label="内容单元">
          <enum-select v-model="query.unitKind" field="unitKind" clearable style="width: 140px" />
        </el-form-item>
        <el-form-item label="呈现方式">
          <enum-select v-model="query.layoutMode" field="layoutMode" clearable style="width: 140px" />
        </el-form-item>
        <el-form-item label="按考点筛选">
          <record-picker
            :model-value="query.kpId ? [query.kpId] : []"
            type="kp"
            :multiple="false"
            @update:model-value="query.kpId = $event[0]"
          />
          <el-checkbox v-model="query.expand">含嵌套与组合</el-checkbox>
        </el-form-item>
        <el-form-item label="按来源筛选">
          <record-picker
            :model-value="query.sourceId ? [query.sourceId] : []"
            type="source"
            :multiple="false"
            @update:model-value="query.sourceId = $event[0]"
          />
        </el-form-item>
        <outline-scope-filter v-model:outline-id="query.outlineId" v-model:outline-node-id="query.outlineNodeId" />
        <el-form-item label="真题条件"><el-checkbox v-model="query.verifiedOnly">仅有效真题出处</el-checkbox></el-form-item>
        <el-form-item label="考试出处"><record-picker :model-value="query.examSourceId ? [query.examSourceId] : []" type="source" :multiple="false" :filters="{sourceKind:'EXAM'}" @update:model-value="query.examSourceId = $event[0]" /></el-form-item>
        <el-form-item label="考试用途"><enum-select v-model="query.examPurpose" field="examPurpose" clearable style="width:150px" /></el-form-item>
        <el-form-item label="考试年份"><el-input-number v-model="query.examYear" :min="1900" :max="2100" controls-position="right" style="width:140px" /></el-form-item>
        <el-form-item label="考试地区"><region-picker v-model="query.examRegionCode" /></el-form-item>
        <el-form-item v-if="query.examRegionCode"><el-checkbox v-model="query.examRegionDescendants">考试地区含下级</el-checkbox></el-form-item>
        <el-form-item label="错题条件"><el-checkbox v-model="query.wrongOnly">仅错题收录</el-checkbox></el-form-item>
        <el-form-item label="错题出处"><record-picker :model-value="query.wrongSourceId ? [query.wrongSourceId] : []" type="source" :multiple="false" @update:model-value="query.wrongSourceId = $event[0]; if ($event[0]) query.wrongOnly = true" /></el-form-item>
      </template>
      <template #toolbar="{ selection }">
        <el-col v-if="view === 'DRAFT'" :span="1.5"><el-button v-hasPermi="['knowledge:question:approve']" type="success" plain :disabled="!selection.length" @click="batchRef.show(selection)">逐题批准所选</el-button></el-col>
        <el-col v-if="view === 'DRAFT'" :span="1.5"><el-button v-hasPermi="['knowledge:question:approve']" plain @click="batchRef.show()">查回未确认审批</el-button></el-col>
        <el-col :span="1.5">
          <el-button
            v-hasPermi="['knowledge:import:execute']"
            icon="Upload"
            plain
            @click="importRef.show('create')"
          >
            导入 / 回流 HTML
          </el-button>
        </el-col>
        <el-col :span="1.5">
          <el-button
            v-hasPermi="['knowledge:question:export']"
            type="warning"
            plain
            icon="Download"
            :disabled="!selection.length"
            :loading="exporting"
            @click="download(selection)"
          >
            {{ view === 'NORMAL' ? '正式导出所选' : '导出所选以修改' }}
          </el-button>
        </el-col>
      </template>
      <template #columns>
        <el-table-column label="题元待办" min-width="170">
          <template #default="{ row }">
            <div v-for="issue in questionIssueLabels(row.relationshipReview)" :key="issue">{{ issue }}</div>
            <span v-if="!questionIssueLabels(row.relationshipReview).length">—</span>
          </template>
        </el-table-column>
        <el-table-column label="匹配依据" min-width="190"><template #default="{ row }"><div v-for="reason in row.matchReasons || []" :key="reason">{{ reason }}</div><span v-if="!row.matchReasons?.length">按当前查询范围展示</span></template></el-table-column>
        <el-table-column label="内容类型" width="110">
          <template #default="{ row }"><classification-tag field="contentKind" :value="row.contentKind" /></template>
        </el-table-column>
        <el-table-column label="学科" width="110">
          <template #default="{ row }">
            <classification-tag field="subject" :value="row.subject" />
          </template>
        </el-table-column>
        <el-table-column label="题型" width="120">
          <template #default="{ row }">
            <classification-tag field="questionType" :value="row.questionType" />
          </template>
        </el-table-column>
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            {{ label('status', row.status) }}
          </template>
        </el-table-column>
        <el-table-column label="内容单元" width="130">
          <template #default="{ row }">
            {{ label('unitKind', row.unitKind) }}<span v-if="row.unitKind === 'GROUP'"> · {{ row.itemCount }} 项</span>
          </template>
        </el-table-column>
        <el-table-column label="考点" min-width="200">
          <template #default="{ row }"><relation-names type="kp" :ids="row.kpIds" /></template>
        </el-table-column>
        <el-table-column label="创作类型" width="110">
          <template #default="{ row }">
            {{ label('creationKind', row.creationKind) }}
          </template>
        </el-table-column>
        <el-table-column label="真题身份" width="120">
          <template #default="{ row }">
            <el-tag :type="row.isRealExam ? 'success' : 'info'">
              {{ row.isRealExam ? '有效真题' : '未认定为真题' }}
            </el-tag>
          </template>
        </el-table-column>
      </template>
      <template #actions="{ row }">
        <el-button v-hasPermi="['knowledge:question:query']" link type="primary" @click="detailRef.show(row, { review: true })">检查 / 审核</el-button>
        <el-button
          v-if="!['DELETED', 'RETIRED'].includes(row.status)"
          v-hasPermi="['knowledge:import:execute']"
          link
          type="primary"
          @click="updateHtml(row)"
        >
          更新正文
        </el-button>
        <el-button
          v-if="row.status === 'READY'"
          v-hasPermi="['knowledge:import:execute']"
          link
          type="primary"
          @click="derive(row)"
        >
          上传变式
        </el-button>
      </template>
    </resource-list>
    <question-detail ref="detailRef" @changed="listRef.reload()" @loaded="row => batchRef?.recordViewed(row)" />
    <question-editor ref="editorRef" @saved="listRef.reload()" />
    <html-import-dialog ref="importRef" @completed="listRef.reload()" />
    <question-approval-batch ref="batchRef" @changed="listRef.reload()" @detail="row => detailRef.show(row, { review: true })" />
  </div>
</template>
<script setup name="KnowledgeQuestion">
import ResourceList from '../components/ResourceList.vue'
import QuestionListTitle from './QuestionListTitle.vue'
import RecordPicker from '../components/RecordPicker.vue'
import ClassificationTag from '../components/ClassificationTag.vue'
import EnumSelect from '../components/EnumSelect.vue'
import QuestionDetail from '../components/QuestionDetail.vue'
import QuestionEditor from '../components/QuestionEditor.vue'
import HtmlImportDialog from '../components/HtmlImportDialog.vue'
import OutlineScopeFilter from '../components/OutlineScopeFilter.vue'
import RegionPicker from '../components/RegionPicker.vue'
import RelationNames from '../components/RelationNames.vue'
import QuestionApprovalBatch from '../components/QuestionApprovalBatch.vue'
import { checkPermi } from '@/utils/permission'
import { createRequestGeneration } from '@/utils/request-generation'
import { label } from '../components/labels'
import { questionIssues, questionIssueLabels } from '../components/relationship-review'
import { relationId } from '../components/question-teaching-metadata'
import { exportQuestions, getRecord } from '@/api/knowledge'
import { ElMessage } from 'element-plus'
const listRef = ref(),
  detailRef = ref(),
  editorRef = ref(),
  importRef = ref(),
  batchRef = ref(),
  exporting = ref(false)
const route = useRoute()
import { defineAsyncComponent } from 'vue'
const router = useRouter()
const QuestionFinder = defineAsyncComponent(() => import('./finder/QuestionFinder.vue'))
const showSearch = computed(() => route.query.find === '1')
const searchAllowed = computed(() => ['list', 'query'].every(op => checkPermi(['knowledge:question:' + op])))
function openSearch() {
  const query = { find: '1' }
  for (const name of ['kpId', 'outlineId', 'outlineNodeId', 'view']) {
    if (route.query[name] != null) query[name] = route.query[name]
  }
  router.push({ path: route.path, query })
}
const IntakeScope = defineAsyncComponent(() => import('../components/IntakeScope.vue'))
const showLive = computed(() => route.query.intake === '1')
const liveAllowed = computed(() => ['material:query', 'question:query'].every(x => checkPermi(['knowledge:' + x])))
const importRequests = createRequestGeneration()
watch([showLive, showSearch], importRequests.invalidate)
watch(() => route.path, path => {
  importRequests.invalidate()
  if (path !== '/knowledge/question') {
    detailRef.value?.close()
    importRef.value?.close()
  }
})
onBeforeUnmount(importRequests.invalidate)
const canMaintain = computed(() => checkPermi(['knowledge:question:query']))
const view = ref(canMaintain.value ? 'MAINTENANCE' : 'NORMAL')
const viewQuery = computed(() => ({
  purpose: view.value === 'NORMAL' ? 'NORMAL' : 'MAINTENANCE',
  excludeDeleted: view.value === 'MAINTENANCE' ? true : undefined,
  status: ['NORMAL', 'MAINTENANCE'].includes(view.value) ? undefined : view.value
}))
const routeScope = computed(() => ({
  ...viewQuery.value,
  kpId: route.query.kpId || undefined,
  outlineId: route.query.outlineId || undefined,
  outlineNodeId: route.query.outlineNodeId || undefined
}))
function syncScope() {
  if (route.path !== '/knowledge/question') return
  listRef.value?.setFilters(routeScope.value)
}
watch(() => [route.path, route.query.kpId, route.query.outlineId, route.query.outlineNodeId, route.query.view], () => {
  if (route.path === '/knowledge/question' && route.query.view === 'maintenance' && canMaintain.value) view.value = 'MAINTENANCE'
  syncScope()
})
function openRouteDetail() {
  if (showLive.value || showSearch.value) return
  if (route.path !== '/knowledge/question') return
  const batchId = typeof route.query.importBatchId === 'string' && relationId(route.query.importBatchId)
  if (batchId) {
    detailRef.value?.close()
    if (checkPermi(['knowledge:import:query'])) importRef.value?.showBatch(batchId, route.query.importItemKey)
    return
  }
  const questionId = typeof route.query.questionId === 'string' && relationId(route.query.questionId)
  if (questionId) {
    importRef.value?.close()
    detailRef.value?.show({ id: questionId })
  } else if (detailRef.value) {
    detailRef.value.close()
    importRef.value?.close()
  }
}
watch(() => [route.path, route.query.questionId, route.query.importBatchId, route.query.importItemKey], openRouteDetail)
onMounted(openRouteDetail)
async function openImport(intent, row) {
  const ticket = importRequests.start()
  const current = (await getRecord('question', row.id)).data
  if (importRequests.current(ticket) && route.path === '/knowledge/question') importRef.value.show(intent, current)
}
function updateHtml(row) { return openImport('update', row) }
function derive(row) { return openImport('derive', row) }
async function download(rows) {
  exporting.value = true
  try {
    await exportQuestions(
      { questionIds: rows.map((row) => String(row.id)), includeAnswers: true, purpose: viewQuery.value.purpose },
      '所选题目-资源包.zip'
    )
  } catch (e) {
    ElMessage.error(e.message || '导出失败')
  } finally {
    exporting.value = false
  }
}
</script>
<style scoped>
.question-views { margin: 16px 20px 0; }
:deep(.el-button:has(.question-list-title)),
:deep(.el-button:has(.question-list-title) > span) {
  max-width: 100%;
  min-width: 0;
  height: auto;
}
</style>
