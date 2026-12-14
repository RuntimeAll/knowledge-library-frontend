<template>
  <section>
    <el-card v-if="checkResult" shadow="never" class="mb12">
      <template #header><div class="head"><strong>逐题自检 · {{ checkStates[checkResult.status] }}</strong><el-button :disabled="busy" @click="$emit('refresh-check')">刷新结果</el-button></div></template>
      <p v-if="checkResult.questionCount > 0">已检查 {{ checkResult.checkedCount || 0 }} / {{ checkResult.questionCount }} 道关联题库题目。</p>
      <p v-else-if="needsList">请核实成品的题目范围，保存后重新自检。</p>
      <p v-else-if="['PASSED', 'BLOCKED'].includes(checkResult.status)">本次没有关联题库题目。</p>
      <p>阻断 {{ checkResult.blockingCount }} 项，提示 {{ checkResult.noticeCount }} 项。</p>
      <el-alert v-if="checkResult.failureMessage" :title="checkResult.failureMessage" type="error" :closable="false" />
      <el-alert v-for="group in blockers.groups" :key="group.code" type="warning" :closable="false" class="mb12">
        <template #title><strong>{{ group.title }} · {{ group.rows.length }} 份成品</strong></template>
        <ul class="blocker-list">
          <li v-for="(row, index) in group.rows" :key="`${row.productId}:${index}`">
            <span>{{ row.title }} <small>（ID {{ row.productId }}）</small></span>
            <el-button v-if="row.present" :disabled="busy" link type="primary" @click="$emit('open-blocker', { tab: group.tab, productId: row.productId })">{{ group.action }}</el-button>
          </li>
        </ul>
      </el-alert>
      <el-alert v-for="(issue, index) in blockers.otherIssues" :key="index" :title="issue.message" type="warning" :closable="false" class="mb12" />
      <el-alert v-if="productNotices.length" title="成品待补项" type="info" :closable="false" class="mb12">
        <ul class="blocker-list">
          <li v-for="(notice, index) in productNotices" :key="index">
            <strong v-if="notice.productId != null">{{ notice.title }} <small>（ID {{ notice.productId }}）</small></strong>
            <div>{{ notice.message }}</div>
            <el-button v-if="notice.present" :disabled="busy" link type="primary" @click="$emit('open-blocker', { tab: 'products', productId: notice.productId })">查看成品核实</el-button>
          </li>
        </ul>
      </el-alert>
      <el-table v-if="checkResult.items?.length" :data="checkResult.items" size="small" role="region" aria-label="逐题自检明细">
        <el-table-column label="题目" width="100"><template #default="{ row }"><el-button link type="primary" @click="questionRef.show({ id: row.questionId })">{{ row.questionId }}</el-button></template></el-table-column>
        <el-table-column label="检查项" min-width="260">
          <template #default="{ row }">
            <div v-if="row.publicationOnly">{{ questionResultLabels.PUBLICATION_ONLY }}</div>
            <div v-for="(item, index) in row.checks || []" :key="index">
              <el-tag size="small" :type="checkDisplay(item).type">{{ checkDisplay(item).label }}</el-tag>
              {{ item.message }}
            </div>
            <p v-for="(issue, index) in row.issues || []" :key="index" class="issue">{{ issue.message }}</p>
          </template>
        </el-table-column>
        <el-table-column label="答案" width="140"><template #default="{ row }">{{ answerStates[row.answerAvailability] }}<br>{{ row.answerPresent ? '题目已录答案' : '题目无答案' }}</template></el-table-column>
        <el-table-column label="操作" width="130"><template #default="{ row }"><el-button v-if="canException" link type="primary" :disabled="busy" @click="$emit('exception', row)">数量例外核实</el-button></template></el-table-column>
      </el-table>
    </el-card>
    <el-card v-if="operation" shadow="never">
      <template #header><div class="head"><strong>操作结果 · {{ operationStates[operation.status] || operation.status }}</strong><el-tag>{{ actionLabels[operation.action] || operation.action }}</el-tag></div></template>
      <p>操作编号：<code>{{ operation.operationKey }}</code></p><p v-if="operation.errorMessage && operation.status !== 'SUCCEEDED'" class="issue">{{ operation.errorMessage }}</p>
      <p v-if="operation.nextAction === 'POLL_ORIGINAL'">结果尚未完成，请按原编号查回。</p><p v-if="operation.nextAction === 'RESUME_ORIGINAL'">请原发起人按原请求继续；其他管理员只能核对已发生结果。</p><p v-if="operation.nextAction === 'RECONCILE_ORIGINAL'">此操作由其他管理员发起；可核对已发生结果，不会继续批准新题。</p>
      <template v-if="questionOperation?.result?.questionResults?.length">
        <p v-if="questionOperation !== operation">发售操作编号：<code>{{ questionOperation.operationKey }}</code></p>
        <el-table :data="questionOperation.result.questionResults" size="small" role="region" aria-label="逐题发售结果">
          <el-table-column label="题目" prop="questionId" />
          <el-table-column label="结果" min-width="200">
            <template #default="{ row }">{{ questionResultLabels[row.mode] || '结果类型未知' }}</template>
          </el-table-column>
          <el-table-column label="题目版本" prop="afterRowVersion" />
          <el-table-column label="批准回执" show-overflow-tooltip>
            <template #default="{ row }">{{ row.approvalOperationId || '—' }}</template>
          </el-table-column>
        </el-table>
      </template>
      <el-button v-if="canResume && operation.nextAction === 'RESUME_ORIGINAL' && operation.resumeCommand" :disabled="busy" class="mt12" type="primary" @click="$emit('resume-operation')">继续原发售</el-button>
      <div class="head mt12"><el-button v-if="operation.action === 'GENERATE_LINK' && operation.status !== 'SUCCEEDED' && canRetry" :disabled="busy" @click="$emit('retry-generation')">{{ props.deliveryMode === 'OSS_DOWNLOAD' ? '重试生成发布包' : '重试生成链接' }}</el-button><template v-if="operation.action === 'SALE' && ['PENDING', 'UNCERTAIN'].includes(operation.status) && canReconcile"><el-button :disabled="busy" @click="$emit('reconcile', false)">核对已发生结果</el-button><el-button type="warning" plain :disabled="busy" @click="$emit('reconcile', true)">核对并安全结束</el-button></template></div>
    </el-card>
    <question-detail ref="questionRef" />
  </section>
</template>
<script setup>
import { ref, computed } from 'vue'
import QuestionDetail from '@/views/knowledge/components/QuestionDetail.vue'
import { checkStates, operationStates, answerStates } from '../publicationState'
import { publicationBlockers } from '../publicationBlockers'
const props = defineProps({ deliveryMode: String, checkResult: Object, products: { type: Array, default: () => [] }, operation: Object, saleOperation: Object, busy: Boolean, canException: Boolean, canRetry: Boolean, canReconcile: Boolean, canResume: Boolean })
defineEmits(['open-blocker', 'refresh-check', 'exception', 'retry-generation', 'reconcile', 'resume-operation'])
const questionRef = ref(null)
const blockers = computed(() => publicationBlockers(props.checkResult?.issues || [], props.products))
const productNotices = computed(() => {
  const productsById = new Map(props.products.map(product => [String(product.productId), product]))
  return (props.checkResult?.notices || []).map(notice => {
    const productId = notice.productId == null ? null : String(notice.productId)
    const product = productsById.get(productId)
    return { ...notice, productId, title: product?.title || `成品 ${productId}`, present: Boolean(product) }
  })
})
const needsList = computed(() => !Number(props.checkResult?.questionCount)
  && blockers.value.groups.some(group => group.code === 'QUESTION_LIST_REQUIRED'))
const questionOperation = computed(() => {
  const { operation, saleOperation } = props
  if (operation?.result?.questionResults?.length) return operation
  if (operation?.action === 'GENERATE_LINK' && operation.parentOperationId != null
      && saleOperation?.operationId != null && String(operation.parentOperationId) === String(saleOperation.operationId)) {
    return saleOperation
  }
  return null
})
const questionResultLabels = {
  REUSED: '复用有效批准',
  APPROVED: '本次批准',
  PUBLICATION_ONLY: '随成品发售，题目仍为草稿'
}
const checkStatusDisplay = {
  PASS: { type: 'success', label: '通过' },
  NOTICE: { type: 'info', label: '提示' },
  BLOCKED: { type: 'danger', label: '待处理' }
}
function checkDisplay(item) {
  return checkStatusDisplay[item.status] || (item.passed ? checkStatusDisplay.PASS : checkStatusDisplay.BLOCKED)
}
const actionLabels = computed(() => ({ SALE: '发售', GENERATE_LINK: props.deliveryMode === 'OSS_DOWNLOAD' ? '生成发布包' : '生成分享链接', RETRACT: '撤回', DELETE: '删除', RESTORE: '恢复' }))
</script>
<style scoped>.head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}.issue{color:#b64b35}.mb12{margin-bottom:12px}.mt12{margin-top:12px}code{overflow-wrap:anywhere}.blocker-list{padding-inline-start:18px;margin:4px 0}.blocker-list li{margin:4px 0}.blocker-list .el-button{margin-inline-start:10px}</style>
