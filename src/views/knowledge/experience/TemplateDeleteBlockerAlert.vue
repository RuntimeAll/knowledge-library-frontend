<template>
  <section ref="panel" class="mb8" tabindex="-1" aria-label="模板删除结果">
    <el-alert :title="failure.message" type="error" show-icon @close="$emit('close')">
      <el-button v-if="canReadProducts && failure.showProducts" link type="primary" @click="$emit('open-products')">查看关联成品</el-button>
    </el-alert>
    <ul v-if="failure.blockers?.length" class="delete-blockers" aria-label="模板删除阻断明细">
      <li v-for="blocker in failure.blockers" :key="blocker.type">
        <strong>{{ labels[blocker.type]?.group || '其他引用' }}（{{ blocker.total }} 条）</strong>
        <ul>
          <li v-for="item in blocker.references" :key="`${item.templateVersionId}-${item.referenceId}`">
            {{ labels[blocker.type]?.reference || '引用' }} #{{ item.referenceId }}<span v-if="item.templateVersionId">，模板版本编号 #{{ item.templateVersionId }}</span>
          </li>
        </ul>
        <span v-if="blocker.total > blocker.references.length">已显示前 {{ blocker.references.length }} 条。</span>
      </li>
    </ul>
  </section>
</template>

<script setup>
defineProps({
  failure: { type: Object, required: true },
  canReadProducts: Boolean
})
defineEmits(['close', 'open-products'])

const panel = ref()
onMounted(() => panel.value?.focus())

const labels = {
  MANUAL_BINDING: { group: '手工绑定成品', reference: '成品' },
  ARCHIVE_PRODUCT: { group: '归档成品', reference: '成品' },
  RENDER_JOB: { group: '生成任务', reference: '生成任务' },
  CLIENT_SUBMISSION: { group: '制作提交', reference: '制作提交' }
}
</script>

<style scoped>
.delete-blockers {
  margin: 0;
  padding: 8px 24px;
  border: 1px solid var(--el-border-color-light);
  border-top: 0;
  border-radius: 0 0 var(--el-border-radius-base) var(--el-border-radius-base);
  overflow-wrap: anywhere;
}
.delete-blockers > li + li {
  margin-top: 6px;
}
</style>
