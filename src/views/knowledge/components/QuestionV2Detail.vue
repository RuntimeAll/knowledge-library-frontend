<template>
  <section aria-label="题元 v2">
    <h3 v-if="record.items?.length">共用题干</h3>
    <html-preview v-if="record.stemHtml" :html="record.stemHtml" adaptive />
    <p v-else>{{ record.stem }}</p>
    <question-v2-options :options="record.options" />

    <section v-for="(item, index) in record.items || []" :key="item.key" class="question-part">
      <h4>第 {{ index + 1 }} 小问 · {{ item.key }}</h4>
      <html-preview v-if="item.stemHtml" :html="item.stemHtml" adaptive />
      <p v-else>{{ item.stem }}</p>
      <question-v2-options :options="item.options" />
    </section>
  </section>
</template>

<script setup>
import HtmlPreview from './HtmlPreview.vue'
import QuestionV2Options from './QuestionV2Options.vue'

defineProps({ record: { type: Object, required: true } })
</script>

<style scoped>
.question-part {
  min-width: 0;
  border-top: 1px solid var(--el-border-color-lighter);
  margin-top: 16px;
}
p {
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
</style>
