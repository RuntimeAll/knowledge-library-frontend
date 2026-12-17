<template>
  <section class="material-preview" aria-label="资料内容预览" v-loading="loadingFile">
    <p v-if="loadingFile" role="status" class="preview-message">正在读取预览</p>
    <template v-else-if="file">
      <div class="file-header">
        <span>{{ file.assetId ? '归档成品' : '生成成品' }} · {{ fileRoleLabels[file.outputKey] }} · {{ file.fileName }}</span>
      </div>
      <file-inline-preview :file-key="file.jobId ? file.jobId + '/' + file.outputKey : 'archive/' + file.assetId" :file-name="file.fileName"
        content-type="application/pdf" :load-blob="loadFile" />
    </template>
    <template v-else>
      <el-alert v-if="fileError" :title="fileError" type="warning" :closable="false">
        <el-button link @click="findFile">重试读取成品</el-button>
      </el-alert>
      <p v-if="!slots.length" class="preview-message">暂无可预览的题目。</p>
      <p v-else-if="!canReadQuestions" class="preview-message">当前账号无权查看题目正文。</p>
      <template v-else>
        <p class="preview-message">按实际题位预览。此版本暂无可查看的成品 PDF。</p>
        <article class="preview-sheet" v-loading="loadingQuestions" aria-label="按题位预览">
          <h3>{{ title }}</h3>
          <el-alert v-if="questionError" :title="questionError" type="warning" :closable="false">
            <el-button link @click="loadQuestions">重试读取题目</el-button>
          </el-alert>
          <template v-else-if="!loadingQuestions">
            <section v-for="(slot, index) in pageSlots" :key="slot.slotId" class="preview-slot">
              <h4 v-if="slot.section && slot.section !== pageSlots[index - 1]?.section">{{ slot.section }}</h4>
              <div class="preview-question">
                <span class="preview-number">{{ slot.displayNumber ?? slot.seq }}.</span>
                <html-preview v-if="questions[slot.questionId]?.stemHtml" :html="questions[slot.questionId].stemHtml"
                  :align-subquestions="['CALCULATION', 'SOLVING'].includes(questions[slot.questionId].questionType)"
                  :layout-mode="questions[slot.questionId].layoutMode || 'PLAIN'"
                  :pagination-mode="questions[slot.questionId].paginationMode || 'FLOW'" adaptive />
                <p v-else>题目 {{ slot.questionId }} 的正文暂不可读取。</p>
                <span v-if="slot.displayScore !== null" class="preview-score">{{ slot.displayScore }} 分</span>
              </div>
            </section>
          </template>
        </article>
        <el-pagination v-if="slots.length > pageSize" v-model:current-page="page" :page-size="pageSize"
          :total="slots.length" layout="prev, pager, next" aria-label="预览题位分页" />
      </template>
    </template>
  </section>
</template>

<script setup>
import { getMaterialPreviewFile } from '@/api/knowledge/material'
import { getQuestionsByIds } from '@/api/knowledge/question'
import { getRenderOutputBlob } from '@/api/knowledge/experience'
import { getAssetBlob } from '@/api/knowledge'
import useUserStore from '@/store/modules/user'
import { checkPermi } from '@/utils/permission'
import { createRequestGeneration } from '@/utils/request-generation'
import FileInlinePreview from '../components/FileInlinePreview.vue'
import { displayIntegerScore } from './composition-reading.js'

const HtmlPreview = defineAsyncComponent(() => import('../components/HtmlPreview.vue'))
const fileRoleLabels = { STUDENT: '空白卷', COMBINED: '题目与解析', INLINE_ANSWER: '解析卷' }

const props = defineProps({
  materialId: { type: String, required: true },
  structureVersion: Number,
  rowVersion: String,
  title: { type: String, required: true },
  slots: { type: Array, default: () => [] }
})
const user = useUserStore()
const authenticated = computed(() => Boolean(user.token))
const canReadFiles = computed(() => authenticated.value && (
  (checkPermi(['knowledge:render:query']) && checkPermi(['knowledge:render:download'])) ||
  (checkPermi(['knowledge:product:query']) && checkPermi(['knowledge:asset:download']))
))
const canReadQuestions = computed(() => authenticated.value && checkPermi(['knowledge:question:list'])
  && checkPermi(['knowledge:question:query']))
const fileRequests = createRequestGeneration()
const questionRequests = createRequestGeneration()
const file = ref(null)
const loadingFile = ref(false)
const fileError = ref('')
const questions = shallowRef({})
const loadingQuestions = ref(false)
const questionError = ref('')
const page = ref(1)
const pageSize = 6
const pageSlots = computed(() => props.slots
  .slice((page.value - 1) * pageSize, page.value * pageSize)
  .map(slot => ({ ...slot, displayScore: displayIntegerScore(slot.score) })))
const pageQuestionIds = computed(() => pageSlots.value.map(slot => String(slot.questionId)).join(','))
const lookingAtQuestions = computed(() => !file.value && !loadingFile.value && canReadQuestions.value)

async function findFile() {
  const ticket = fileRequests.start()
  fileError.value = ''
  if (!canReadFiles.value || (props.structureVersion == null && props.rowVersion == null)) {
    file.value = null
    loadingFile.value = false
    return
  }
  loadingFile.value = true
  file.value = null
  try {
    const params = props.structureVersion != null ? { structureVersion: props.structureVersion } : { rowVersion: props.rowVersion }
    const { data } = await getMaterialPreviewFile(props.materialId, params)
    if (fileRequests.current(ticket)) file.value = (data?.jobId || data?.assetId) && data.outputKey && data.fileName ? data : null
  } catch {
    if (fileRequests.current(ticket)) fileError.value = '暂时无法读取成品文件。'
  } finally {
    if (fileRequests.current(ticket)) loadingFile.value = false
  }
}

function loadFile() {
  const selected = file.value
  return selected.jobId ? getRenderOutputBlob(selected.jobId, selected.outputKey) : getAssetBlob(selected.assetId)
}

async function loadQuestions() {
  const ticket = questionRequests.start()
  questions.value = {}
  questionError.value = ''
  loadingQuestions.value = lookingAtQuestions.value && Boolean(pageQuestionIds.value)
  if (!loadingQuestions.value) return
  try {
    const result = await getQuestionsByIds(pageQuestionIds.value.split(','))
    if (questionRequests.current(ticket)) questions.value = Object.fromEntries(result.map(item => [item.id, item]))
  } catch {
    if (questionRequests.current(ticket)) questionError.value = '暂时无法读取题目正文。'
  } finally {
    if (questionRequests.current(ticket)) loadingQuestions.value = false
  }
}

watch([() => user.token, canReadFiles, () => props.materialId, () => props.structureVersion, () => props.rowVersion], () => {
  page.value = 1
  findFile()
}, { immediate: true })
watch([() => user.token, lookingAtQuestions, pageQuestionIds], loadQuestions, { immediate: true })
onBeforeUnmount(() => { fileRequests.invalidate(); questionRequests.invalidate() })
</script>

<style scoped>
.material-preview { min-width: 0; margin-bottom: 16px; }
.file-header { margin-bottom: 10px; color: var(--el-text-color-secondary); overflow-wrap: anywhere; }
.preview-message { color: var(--el-text-color-secondary); margin: 0 0 12px; }
.preview-sheet { max-width: 780px; margin: 0 auto 12px; padding: clamp(12px, 3vw, 28px); border: 1px solid var(--el-border-color-light); border-radius: 8px; }
.preview-sheet h3 { text-align: center; margin: 0 0 18px; overflow-wrap: anywhere; }
.preview-slot h4 { margin: 14px 0 4px; }
.preview-slot + .preview-slot { margin-top: 8px; }
.preview-question { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; column-gap: 4px; align-items: baseline; }
.preview-question > p { margin: 8px 0; color: var(--el-text-color-secondary); overflow-wrap: anywhere; }
.preview-number, .preview-score { align-self: start; margin-top: 9px; }
.preview-score { color: var(--el-text-color-secondary); font-variant-numeric: tabular-nums; }
</style>
