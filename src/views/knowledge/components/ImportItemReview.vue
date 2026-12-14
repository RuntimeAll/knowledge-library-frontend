<template>
  <div class="import-item-review">
    <dl v-if="evidence?.sourceRef">
      <dt v-if="evidence.sourceRef.input">原件</dt><dd v-if="evidence.sourceRef.input">{{ evidence.sourceRef.input }}</dd>
      <dt v-if="evidence.sourceRef.locator">原件位置</dt><dd v-if="evidence.sourceRef.locator">{{ evidence.sourceRef.locator }}</dd>
      <dt v-if="evidence.sourceRef.originalNumber">原题号</dt><dd v-if="evidence.sourceRef.originalNumber">{{ evidence.sourceRef.originalNumber }}</dd>
    </dl>
    <p v-if="evidence?.missingKnowledgePointReason">提交时缺考点原因 {{ evidence.missingKnowledgePointReason }}</p>
    <p v-if="row.status === 'FAILED'">执行失败。{{ row.message }}</p>
    <p v-else-if="row.status !== 'SUCCESS'">该题位仍待处理结果。</p>
    <p v-else-if="loading">正在读取该题当前题元</p>
    <div v-else-if="failure">
      <p>{{ failure }}</p>
      <el-button link type="primary" @click="load">重新读取当前题目</el-button>
    </div>
    <template v-else-if="current">
      <p v-if="issues.length">内容已保存 · 当前待核 {{ issues.join('、') }}</p>
      <p v-else-if="current.relationshipReview">内容已保存 · 当前未发现名单中的题元缺口</p>
      <p v-else>内容已保存 · 当前响应未包含题元检查结果</p>
      <p v-if="current.relationshipReview?.missingKnowledgePointReason">
        当前缺考点原因 {{ current.relationshipReview.missingKnowledgePointReason }}
      </p>
      <relation-names v-if="current.kpIds?.length" type="kp" :ids="current.kpIds" hide-unreadable detail
        :to="canBrowseKp ? kpLink : undefined" />
    </template>
    <p v-else>已接收保存回执，当前题元待有权人员核对。</p>
    <router-link v-if="row.questionId && canRead" :to="questionLink">查看题目 #{{ row.questionId }}</router-link>
  </div>
</template>
<script setup>
import { getRecord } from '@/api/knowledge'
import { checkPermi } from '@/utils/permission'
import { createRequestGeneration } from '@/utils/request-generation'
import RelationNames from './RelationNames.vue'
import { questionIssueLabels } from './relationship-review'

const props = defineProps({ row: { type: Object, required: true }, evidence: Object })
const canRead = computed(() => checkPermi(['knowledge:question:query']))
const canBrowseKp = computed(() => checkPermi(['knowledge:kp:query']) && checkPermi(['knowledge:kp:list']))
const questionLink = computed(() => ({ path: '/knowledge/question', query: { questionId: String(props.row.questionId), view: 'maintenance' } }))
const current = ref(null), loading = ref(false), failure = ref('')
const requests = createRequestGeneration()
const issues = computed(() => questionIssueLabels(current.value?.relationshipReview))
watch(() => props.row, () => {
  requests.invalidate()
  current.value = null
  failure.value = ''
  loading.value = false
  load()
}, { immediate: true })
onBeforeUnmount(requests.invalidate)

async function load() {
  if (!canRead.value || !props.row.questionId || props.row.status !== 'SUCCESS') return
  const ticket = requests.start()
  const id = String(props.row.questionId)
  loading.value = true
  failure.value = ''
  try {
    const { data } = await getRecord('question', id)
    if (!requests.current(ticket)) return
    if (String(data?.id) !== id) {
      failure.value = '当前题号无法与批次回执对账。'
      return
    }
    current.value = data
  } catch (error) {
    if (requests.current(ticket)) failure.value = error.message || '暂时无法读取题目。'
  } finally {
    if (requests.current(ticket)) loading.value = false
  }
}

function kpLink(item) {
  return { path: '/knowledge/kp', query: { kpId: String(item.id), fromQuestionId: String(props.row.questionId) } }
}
</script>
<style scoped>
.import-item-review { padding: 12px; overflow-wrap: anywhere; }
dl { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 6px 12px; }
dt { font-weight: 600; }
dd { margin: 0; }
a { color: var(--el-color-primary); text-decoration: underline; }
</style>
