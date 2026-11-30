<template>
  <section>
    <el-card v-if="checkResult" shadow="never" class="mb12">
      <template #header><div class="head"><strong>逐题自检 · {{ checkStates[checkResult.status] }}</strong><el-button :disabled="busy" @click="$emit('refresh-check')">刷新结果</el-button></div></template>
      <p v-if="needsList">还没开始逐题检查。请补齐对应成品的题单，保存后重新自检。</p>
      <p v-else>已检查 {{ checkResult.checkedCount || 0 }} / {{ checkResult.questionCount }} 道题。</p>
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
      <el-table v-if="checkResult.items?.length" :data="checkResult.items" size="small">
        <el-table-column label="题目" width="100"><template #default="{ row }"><el-button link type="primary" @click="questionRef.show({ id: row.questionId })">{{ row.questionId }}</el-button></template></el-table-column>
        <el-table-column label="检查项" min-width="260"><template #default="{ row }"><div v-for="(item, index) in row.checks || []" :key="index"><el-tag size="small" :type="item.status === 'PASS' || item.passed ? 'success' : item.status === 'NOTICE' ? 'info' : 'danger'">{{ item.status === 'PASS' || item.passed ? '通过' : item.status === 'NOTICE' ? '提示' : '待处理' }}</el-tag> {{ item.message }}</div><p v-for="(issue, index) in row.issues || []" :key="index" class="issue">{{ issue.message }}</p></template></el-table-column>
        <el-table-column label="答案" width="140"><template #default="{ row }">{{ answerStates[row.answerAvailability] }}<br>{{ row.answerPresent ? '题目已录答案' : '题目无答案' }}</template></el-table-column>
        <el-table-column label="操作" width="130"><template #default="{ row }"><el-button v-if="canException" link type="primary" :disabled="busy" @click="$emit('exception', row)">数量例外核实</el-button></template></el-table-column>
      </el-table>
    </el-card>
    <el-card v-if="operation" shadow="never">
      <template #header><div class="head"><strong>操作结果 · {{ operationStates[operation.status] || operation.status }}</strong><el-tag>{{ actionLabels[operation.action] || operation.action }}</el-tag></div></template>
      <p>操作编号：<code>{{ operation.operationKey }}</code></p><p v-if="operation.errorMessage && operation.status !== 'SUCCEEDED'" class="issue">{{ operation.errorMessage }}</p>
      <p v-if="operation.nextAction === 'POLL_ORIGINAL'">结果尚未完成，请按原编号查回。</p><p v-if="operation.nextAction === 'RESUME_ORIGINAL'">请原发起人按原请求继续；其他管理员只能核对已发生结果。</p><p v-if="operation.nextAction === 'RECONCILE_ORIGINAL'">此操作由其他管理员发起；可核对已发生结果，不会继续批准新题。</p>
      <el-table v-if="operation.result?.questionResults?.length" :data="operation.result.questionResults" size="small"><el-table-column label="题目" prop="questionId" /><el-table-column label="结果"><template #default="{ row }">{{ row.mode === 'REUSED' ? '复用有效批准' : '本次批准' }}</template></el-table-column><el-table-column label="批准后版本" prop="afterRowVersion" /><el-table-column label="批准回执" prop="approvalOperationId" show-overflow-tooltip /></el-table>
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
const props = defineProps({ deliveryMode: String, checkResult: Object, products: { type: Array, default: () => [] }, operation: Object, busy: Boolean, canException: Boolean, canRetry: Boolean, canReconcile: Boolean, canResume: Boolean })
defineEmits(['open-blocker', 'refresh-check', 'exception', 'retry-generation', 'reconcile', 'resume-operation'])
const questionRef = ref(null)
const blockers = computed(() => publicationBlockers(props.checkResult?.issues || [], props.products))
const needsList = computed(() => !Number(props.checkResult?.questionCount)
  && blockers.value.groups.some(group => group.code === 'QUESTION_LIST_REQUIRED'))
const actionLabels = computed(() => ({ SALE: '发售', GENERATE_LINK: props.deliveryMode === 'OSS_DOWNLOAD' ? '生成发布包' : '生成分享链接', RETRACT: '撤回', DELETE: '删除', RESTORE: '恢复' }))
</script>
<style scoped>.head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}.issue{color:#b64b35}.mb12{margin-bottom:12px}.mt12{margin-top:12px}code{overflow-wrap:anywhere}.blocker-list{padding-inline-start:18px;margin:4px 0}.blocker-list li{margin:4px 0}.blocker-list .el-button{margin-inline-start:10px}</style>
