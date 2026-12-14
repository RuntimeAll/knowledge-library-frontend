<template>
  <section class="question-relationships" aria-label="解法、考点和版本">
    <h2>解法、考点和版本</h2>
    <p v-if="issues.length" class="review-notice" role="status">{{ issues.join('、') }}</p>
    <p v-if="question.relationshipReview?.missingKnowledgePointReason" class="muted">
      缺考点原因 {{ question.relationshipReview.missingKnowledgePointReason }}
    </p>
    <dl>
      <dt>题目编号</dt><dd>{{ question.id }}</dd>
      <dt>行版本</dt><dd>{{ question.rowVersion ?? '待核' }}</dd>
      <dt>内容修订号</dt><dd>{{ evidence.revisionId || '未返回，待核' }}</dd>
      <dt>解题方法</dt>
      <dd>
        <ol v-if="teaching.methods.length" class="methods">
          <li v-for="method in teaching.methods" :key="method.order">
            <div class="method">
              <span class="method-name">{{ method.name }}</span>
              <span class="muted">{{ method.role || '角色待核' }}</span>
              <code v-if="method.code">{{ method.code }}</code><span v-else class="muted">未标编码</span>
            </div>
          </li>
        </ol>
        <span v-else class="muted">暂无已记录的解法</span>
      </dd>
      <dt>主考点</dt>
      <dd v-if="!teaching.primary.length" class="muted">待核实</dd>
      <dd v-else><relation-names type="kp" :ids="teaching.primary" hide-unreadable detail :to="canBrowseKp ? kpLink : undefined" /></dd>
      <dt>考点</dt>
      <dd><relation-names type="kp" :ids="teaching.points" hide-unreadable detail :to="canBrowseKp ? kpLink : undefined" /></dd>
      <dt>显式教材章节</dt>
      <dd>
        <ul v-if="teaching.chapters.length" class="chapter-links">
          <li v-for="chapter in teaching.chapters" :key="chapter.nodeId">
            <span>{{ chapter.name || ('章节 #' + chapter.nodeId) }}</span>
            <span class="muted">{{ chapter.role || '角色待核' }}</span>
            <router-link v-if="canBrowseOutline && chapter.outlineId"
              :to="{ path: '/knowledge/outline', query: { outlineId: chapter.outlineId, nodeId: chapter.nodeId } }"
              :aria-label="`查看教材章节 ${chapter.name || chapter.nodeId}`">查看章节</router-link>
          </li>
        </ul>
        <span v-else class="muted">未设置显式章节</span>
      </dd>
    </dl>
    <question-link-revision :key="question.id" :question="question" @changed="$emit('changed', $event)" @read="$emit('read')" />
  </section>
</template>
<script setup>
import { checkPermi } from '@/utils/permission'
import RelationNames from '../components/RelationNames.vue'
import { questionVersionEvidence } from '../components/question-teaching-metadata'
import { questionIssueLabels } from '../components/relationship-review'
import QuestionLinkRevision from './QuestionLinkRevision.vue'

const props = defineProps({ question: { type: Object, required: true }, teaching: { type: Object, required: true } })
defineEmits(['changed', 'read'])
const evidence = computed(() => questionVersionEvidence(props.question))
const canBrowseKp = computed(() => checkPermi(['knowledge:kp:query']) && checkPermi(['knowledge:kp:list']))
const canBrowseOutline = computed(() => checkPermi(['knowledge:outline:query']) && checkPermi(['knowledge:outline:list']))
const issues = computed(() => {
  const labels = questionIssueLabels(props.question.relationshipReview)
  if (evidence.value.conflict) labels.push('题元版本不一致，待复核')
  return labels
})

function kpLink(item) {
  return { path: '/knowledge/kp', query: { kpId: String(item.id), fromQuestionId: String(props.question.id) } }
}
</script>
<style scoped>
.question-relationships { padding-top: 16px; min-width: 0; font-size: 14px; line-height: 1.6; }
h2 { margin: 0 0 10px; font-size: 16px; }
dl { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 10px 14px; margin: 14px 0 0; }
dt { font-weight: 600; }
dd { margin: 0; overflow-wrap: anywhere; }
.methods { margin: 0; padding-inline-start: 20px; }
.method, .chapter-links li { display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 10px; min-width: 0; }
.method-name { color: var(--el-text-color-primary); min-width: 0; }
.chapter-links { margin: 0; padding: 0; list-style: none; }
.methods li + li, .chapter-links li + li { margin-top: 6px; }
.muted { color: var(--el-text-color-regular); }
.review-notice { padding: 8px 12px; margin: 0; border-inline-start: 3px solid var(--el-color-warning); background: var(--el-fill-color-light); }
.chapter-links a { color: var(--el-color-primary-dark-2); text-decoration: underline; text-underline-offset: 3px; }
@media (max-width: 460px) {
  dl { grid-template-columns: minmax(0, 1fr); gap: 5px; }
  dd { margin-bottom: 5px; }
}
</style>
