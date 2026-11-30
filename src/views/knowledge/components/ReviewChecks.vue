<template>
  <ul v-if="checks.length" class="review-issues" aria-label="异常检查项">
    <li v-for="(check, index) in checks" :key="check?.code || index">
      <div class="issue-label">
        <strong>{{ labels.get(check?.code) || '检查项' }}</strong>
        <el-tag size="small" type="warning">{{ check?.passed === false ? '待处理' : '未确认' }}</el-tag>
      </div>
      <p>{{ check?.message || '该检查项未返回说明，请重新检查。' }}</p>
    </li>
  </ul>
</template>

<script setup>
defineProps({ checks: { type: Array, default: () => [] } })

const labels = new Map([
  ['CONTENT', '题干内容'],
  ['CLASSIFICATION', '分类与考点'],
  ['CHAPTER', '教材章节'],
  ['ORIGIN', '题目出处'],
  ['ANSWER', '答案完整性'],
  ['ASSETS', '配图与附件'],
  ['GRANULARITY', '小题数量']
])
</script>

<style scoped>
.review-issues { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.review-issues li { padding: 10px 12px; border: 1px solid var(--el-border-color-lighter); border-radius: 6px; overflow-wrap: anywhere; }
.issue-label { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.review-issues p { margin: 4px 0 0; color: var(--el-text-color-secondary); }
</style>
