<template>
  <el-drawer
    v-model="open"
    :title="`内容详情 · ${question.title || ''}`"
    size="min(960px, 100vw)"
    destroy-on-close
  >
    <div v-loading="loading" class="question-reading">
      <el-alert v-if="loadError" :title="loadError" type="error" :closable="false">
        <el-button link type="primary" @click="reload">重试</el-button>
      </el-alert>
      <section v-if="loaded" class="question-type" aria-label="题目类型">
        <div class="type-values">
          <h2>{{ question.contentKind === 'KNOWLEDGE' ? '知识类型' : '题目类型' }}</h2>
          <classification-tag v-if="question.subject" field="subject" :value="question.subject" unknown-label="学科待核" />
          <classification-tag v-if="question.questionType" field="questionType" :value="question.questionType" unknown-label="题型待核" />
          <classification-tag v-if="question.contentKind" field="contentKind" :value="question.contentKind" unknown-label="内容类型待核" />
        </div>
        <question-review-panel
          v-if="question.rowVersion != null"
          :question="question"
          :auto-check="reviewRequested"
          @changed="changed"
        />
      </section>

      <section v-if="loaded" class="reading-content" aria-label="题目内容">
        <section class="reading-section">
          <h2>{{ question.contentKind === 'KNOWLEDGE' ? '知识内容' : '题干' }}</h2>
          <question-v2-detail v-if="questionV2" :record="questionV2" />
          <html-preview v-else-if="question.stemHtml" :html="question.stemHtml"
            :layout-mode="question.layoutMode" :pagination-mode="question.paginationMode" adaptive />
          <p v-else class="reading-empty">{{ question.stemText || '暂无内容' }}</p>
        </section>

        <section v-for="region in readingRegions" :key="region.field" class="reading-section">
          <h2>{{ region.title }}</h2>
          <div v-for="part in region.parts" :key="part.key" class="reading-part">
            <h3 v-if="part.title">{{ part.title }}</h3>
            <html-preview :html="part.html" :answer="region.field === 'answerHtml'" adaptive />
          </div>
          <p v-if="!region.parts.length" class="reading-empty">{{ region.empty }}</p>
        </section>
      </section>

      <question-relationship-panel
        v-if="loaded" :question="question" :teaching="teaching"
        @changed="applyVerifiedRevision" @read="reload"
      />

      <details v-if="loaded" :key="question.id" class="related-details" @toggle="relatedOpen = $event.target.open">
        <summary>关联资料</summary>
        <div v-if="relatedOpen" class="related-content">
          <div class="detail-toolbar">
            <el-button v-hasPermi="['knowledge:question:query']" :loading="loading" @click="reload">重新读取当前题目</el-button>
            <el-button
              v-if="!question.questionV2 && !['DELETED', 'RETIRED'].includes(question.status)"
              v-hasPermi="['knowledge:question:edit']"
              type="primary"
              plain
              icon="Edit"
              @click="editorRef.show(question)"
            >
              编辑元数据
            </el-button>
            <el-button
              v-if="!question.questionV2 && !['DELETED', 'RETIRED'].includes(question.status)"
              v-hasPermi="['knowledge:import:execute']"
              icon="Upload"
              @click="importRef.show('update', question)"
            >
              上传 HTML 更新正文
            </el-button>
            <el-button
              v-if="question.status === 'READY'"
              v-hasPermi="['knowledge:import:execute']"
              icon="Plus"
              @click="importRef.show('derive', question)"
            >
              上传变式
            </el-button>
            <el-button
              v-hasPermi="['knowledge:question:export']"
              icon="Download"
              :loading="exporting"
              @click="download"
            >
              导出修改资源包
            </el-button>
          </div>

          <el-descriptions :column="1" border>
            <el-descriptions-item label="编号">
              {{ question.id }}
            </el-descriptions-item>
            <el-descriptions-item label="状态">
              {{ label('status', question.status) }}
            </el-descriptions-item>
            <el-descriptions-item label="创作类型">
              {{ label('creationKind', question.creationKind) }}
            </el-descriptions-item>
            <el-descriptions-item label="难度">
              {{ teaching.difficulty }}
            </el-descriptions-item>
            <el-descriptions-item label="呈现方式">{{ label('layoutMode', question.layoutMode) }}</el-descriptions-item>
            <el-descriptions-item label="内容单元">
              {{ label('unitKind', question.unitKind) }}<span v-if="question.unitKind === 'GROUP'"> · {{ question.itemCount }} 项（整体复用）</span>
            </el-descriptions-item>
            <el-descriptions-item label="分页方式">{{ label('paginationMode', question.paginationMode) }}</el-descriptions-item>
            <el-descriptions-item v-if="question.layoutNote" label="排版说明">{{ question.layoutNote }}</el-descriptions-item>
            <el-descriptions-item label="真题身份">
              <el-tag :type="question.isRealExam ? 'success' : 'info'">
                {{ question.isRealExam ? '当前有效真题' : '当前无有效真题证明' }}
              </el-tag>
            </el-descriptions-item>
            <el-descriptions-item v-for="[name, value] in teaching.rows" :key="name" :label="name">
              <span class="teaching-value">{{ value }}</span>
            </el-descriptions-item>
          </el-descriptions>

          <el-alert v-if="queryMatchReasons.length" :title="`本次查询命中：${queryMatchReasons.join('；')}`" type="info" :closable="false" class="detail-alert" />
          <template v-for="group in matchedGroups" :key="group.title">
            <template v-if="group.rows.length">
              <h4>{{ group.title }}</h4>
              <el-table :data="group.rows">
                <el-table-column label="实际来源" min-width="200"><template #default="{ row }"><span v-if="row.sourceTitle">{{ row.sourceTitle }}</span><relation-names v-else type="source" :ids="[row.sourceId]" /></template></el-table-column>
                <el-table-column label="原题号" prop="questionNo" width="100" />
                <el-table-column label="页码" width="120"><template #default="{ row }">{{ row.pageFrom || '—' }}{{ row.pageTo && row.pageTo !== row.pageFrom ? `～${row.pageTo}` : '' }}</template></el-table-column>
                <el-table-column label="出处核实" width="130"><template #default="{ row }">{{ label('matchStatus', row.matchStatus) }}</template></el-table-column>
                <el-table-column label="题面关系" min-width="160"><template #default="{ row }">{{ row.stemMatches === false ? '原题面关系待复核' : '按记录的实际出处追溯' }}</template></el-table-column>
              </el-table>
            </template>
          </template>

          <p v-if="question.sourceNote">来源备注：{{ question.sourceNote }}</p>
          <el-tabs v-model="tab" class="detail-tabs" @tab-change="tabChanged">
            <el-tab-pane label="实际出处与核实" name="occurrences">
              <occurrences
                ref="occurrenceRef"
                v-if="tab === 'occurrences' && question.id"
                :question-id="question.id"
                @changed="reload"
              />
            </el-tab-pane>
            <el-tab-pane label="母题与变式" name="lineage">
              <el-alert
                :title="
                  lineage.notice ||
                  '祖先出处只用于追溯，不表示当前题实际出自该来源。'
                "
                type="info"
                :closable="false"
              />
              <h4>母题</h4>
              <el-table :data="lineage.parents || []" empty-text="没有母题关系">
                <el-table-column label="母题" min-width="200">
                  <template #default="{ row }">
                    <el-button
                      link
                      type="primary"
                      @click="show({ id: row.parentQuestionId })"
                    >
                      {{ row.parentTitle || `题目 ${row.parentQuestionId}` }}
                    </el-button>
                  </template>
                </el-table-column>
                <el-table-column label="主母题" width="90">
                  <template #default="{ row }">
                    {{ row.isPrimary ? '是' : '否' }}
                  </template>
                </el-table-column>
                <el-table-column label="变式操作">
                  <template #default="{ row }">
                    {{ label('operation', row.operation) }}
                  </template>
                </el-table-column>
                <el-table-column label="改动说明" prop="changeNote" />
                <el-table-column label="保留说明" prop="preservedNote" />
              </el-table>
              <h4>派生变式</h4>
              <el-table :data="lineage.children || []" empty-text="没有派生变式">
                <el-table-column label="变式" min-width="200">
                  <template #default="{ row }">
                    <el-button
                      link
                      type="primary"
                      @click="show({ id: row.childQuestionId })"
                    >
                      {{ row.childTitle || `题目 ${row.childQuestionId}` }}
                    </el-button>
                  </template>
                </el-table-column>
                <el-table-column label="变式操作">
                  <template #default="{ row }">
                    {{ label('operation', row.operation) }}
                  </template>
                </el-table-column>
                <el-table-column label="改动说明" prop="changeNote" />
                <el-table-column label="保留说明" prop="preservedNote" />
              </el-table>
              <h4>祖先来源（仅追溯）</h4>
              <el-table
                :data="lineage.ancestorSources || []"
                empty-text="没有祖先来源"
              >
                <el-table-column label="来源" prop="sourceTitle" />
                <el-table-column label="题号" prop="questionNo" />
                <el-table-column label="核实" width="120">
                  <template #default="{ row }">
                    {{ label('matchStatus', row.matchStatus) }}
                  </template>
                </el-table-column>
              </el-table>
            </el-tab-pane>
            <el-tab-pane label="题图文件" name="assets">
              <asset-files :model-value="question.assetIds || []" />
            </el-tab-pane>
          </el-tabs>
        </div>
      </details>
    </div>
  </el-drawer>
  <question-editor ref="editorRef" @saved="changed" />
  <html-import-dialog ref="importRef" @completed="changed" />
</template>
<script setup>
import { getRecord, knowledgeRequest, exportQuestions } from '@/api/knowledge'
import { label } from './labels'
import { currentQuestionProjection, questionTeachingMetadata } from './question-teaching-metadata'
import HtmlPreview from './HtmlPreview.vue'
import ClassificationTag from './ClassificationTag.vue'
import RelationNames from './RelationNames.vue'
import QuestionRelationshipPanel from '../question/QuestionRelationshipPanel.vue'
import Occurrences from './Occurrences.vue'
import AssetFiles from './AssetFiles.vue'
import QuestionEditor from './QuestionEditor.vue'
import QuestionV2Detail from './QuestionV2Detail.vue'
import HtmlImportDialog from './HtmlImportDialog.vue'
import QuestionReviewPanel from './QuestionReviewPanel.vue'
import { createRequestGeneration } from '@/utils/request-generation'
import { ElMessage } from 'element-plus'
const emit = defineEmits(['changed', 'loaded'])
const open = ref(false),
  loading = ref(false),
  loaded = ref(false),
  loadError = ref(''),
  question = ref({}),
  tab = ref('occurrences'),
  relatedOpen = ref(false),
  lineage = ref({}),
  editorRef = ref(),
  importRef = ref(),
  exporting = ref(false)
const occurrenceRef = ref()
const reviewRequested = ref(false)
const queryMatchReasons = ref([])
const queryOccurrences = ref(null)
const detailRequests = createRequestGeneration(), lineageRequests = createRequestGeneration()
watch(open, visible => { if (!visible) { detailRequests.invalidate(); lineageRequests.invalidate() } })
onBeforeUnmount(() => { detailRequests.invalidate(); lineageRequests.invalidate() })
const matchedGroups = computed(() => {
  const context = queryOccurrences.value || question.value
  const prefix = queryOccurrences.value ? '本次查询命中' : '当前'
  return [{ title:`${prefix}的有效真题出处`,rows:context.matchedExamOccurrences || [] }, {title:`${prefix}的错题收录出处`,rows:context.matchedWrongOccurrences || []}]
})
const teaching = computed(() => questionTeachingMetadata(question.value))
const questionV2 = computed(() => currentQuestionProjection(question.value, question.value.questionV2))
const readingRegions = computed(() => {
  const { contentKind } = question.value
  const record = questionV2.value
  const answerTitle = contentKind === 'KNOWLEDGE' ? '知识说明' : '答案'
  return [
    { field: 'analysisHtml', title: '解析', empty: '暂无解析' },
    { field: 'answerHtml', title: answerTitle, empty: '暂无' + answerTitle }
  ].map(region => {
    const parts = []
    if (record?.[region.field]) {
      parts.push({ key: 'question', html: record[region.field] })
    }
    for (const [index, item] of (record?.items || []).entries()) {
      if (item[region.field]) {
        parts.push({ key: 'item:' + item.key, title: '第 ' + (index + 1) + ' 小问', html: item[region.field] })
      }
    }
    if (!parts.length && question.value[region.field]) {
      parts.push({ key: 'question', html: question.value[region.field] })
    }
    return { ...region, parts }
  })
})
async function show(row, { review = false } = {}) {
  reviewRequested.value = review
  lineageRequests.invalidate()
  queryMatchReasons.value = row.matchReasons || []
  queryOccurrences.value = Array.isArray(row.matchedExamOccurrences) || Array.isArray(row.matchedWrongOccurrences) ? { matchedExamOccurrences:row.matchedExamOccurrences || [],matchedWrongOccurrences:row.matchedWrongOccurrences || [] } : null
  question.value = { id: row.id }
  loaded.value = false
  loadError.value = ''
  lineage.value = {}
  tab.value = 'occurrences'
  relatedOpen.value = false
  open.value = true
  await reload()
}
async function reload() {
  const ticket = detailRequests.start(), id = question.value.id
  loading.value = true
  loadError.value = ''
  try {
    const current = (await getRecord('question', id, { includeRecord: true })).data
    if (!detailRequests.current(ticket)) return
    question.value = current
    loaded.value = true
    emit('loaded', current)
    if (tab.value === 'lineage') await tabChanged('lineage')
  } catch (failure) {
    if (detailRequests.current(ticket)) loadError.value = failure.message || '读取题目失败'
  } finally {
    if (detailRequests.current(ticket)) loading.value = false
  }
}
async function tabChanged(name) {
  const ticket = lineageRequests.start(), id = question.value.id
  if (name !== 'lineage') return
  const result = (await knowledgeRequest(`/question/${id}/lineage`)).data
  if (lineageRequests.current(ticket) && String(question.value.id) === String(id)) lineage.value = result
}
async function changed() {
  queryMatchReasons.value = []
  queryOccurrences.value = null
  if (open.value) {
    await reload()
    await occurrenceRef.value?.reload()
  }
  emit('changed', question.value)
}
function applyVerifiedRevision(current) {
  question.value = current
  queryMatchReasons.value = []
  queryOccurrences.value = null
  emit('loaded', current)
  emit('changed', current)
}
async function download() {
  exporting.value = true
  try {
    await exportQuestions(
      { questionIds: [question.value.id], includeAnswers: true, purpose: 'MAINTENANCE' },
      `${question.value.title}-资源包.zip`
    )
  } catch (e) {
    ElMessage.error(e.message || '导出失败')
  } finally {
    exporting.value = false
  }
}
defineExpose({ show, close: () => { open.value = false } })
</script>
<style scoped>
.teaching-value {
  overflow-wrap: anywhere;
}
.question-reading {
  min-width: 0;
}
.question-type {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.type-values {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
}
.question-type h2,
.reading-section h2 {
  color: var(--el-text-color-primary);
  font-size: 16px;
  margin: 0;
}
.reading-section {
  padding-top: 18px;
  min-width: 0;
}
.reading-section h2 {
  margin-bottom: 8px;
}
.reading-part + .reading-part {
  margin-top: 8px;
}
.reading-part h3 {
  font-size: 14px;
  margin: 8px 0 4px;
}
.reading-empty {
  color: var(--el-text-color-regular);
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.related-details {
  margin-top: 18px;
  border-top: 1px solid var(--el-border-color-lighter);
}
.related-details summary {
  color: var(--el-text-color-secondary);
  cursor: pointer;
  padding: 10px 0;
}
.related-content {
  min-width: 0;
}
.detail-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 14px;
}
.detail-toolbar :deep(.el-button) {
  margin: 0;
}
.detail-alert,
.detail-tabs {
  margin-top: 12px;
}
h4 {
  color: var(--el-text-color-primary);
}
</style>
