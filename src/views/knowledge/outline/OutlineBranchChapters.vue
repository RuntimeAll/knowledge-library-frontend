<template>
  <section v-loading="loading" class="outline-chapters" :aria-label="`${title}章节`">
    <div v-if="failed" class="outline-chapters__error" role="alert">
      <span>章节读取失败</span>
      <el-button link type="primary" @click="load">重试</el-button>
    </div>
    <el-tree
      v-else-if="!loading"
      :data="chapters"
      :props="{ label: 'title' }"
      node-key="id"
      empty-text="暂无章节"
    >
      <template #default="{ data }">
        <div class="outline-chapters__node">
          <span>{{ data.title }}</span>
          <el-button
            v-hasPermi="['knowledge:question:list']"
            link
            type="primary"
            @click.stop="$emit('browse', data.id)"
          >
            查内容
          </el-button>
        </div>
      </template>
    </el-tree>
  </section>
</template>

<script setup>
import { getRecord } from '@/api/knowledge'
import { buildChapterTree } from './chapter-tree'

const props = defineProps({
  outlineId: { type: [String, Number], required: true },
  title: { type: String, required: true }
})
defineEmits(['browse'])

const chapters = ref([])
const loading = ref(true)
const failed = ref(false)

async function load() {
  loading.value = true
  failed.value = false
  try {
    const { data } = await getRecord('outline', props.outlineId)
    chapters.value = buildChapterTree(data.nodes)
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<style scoped>
.outline-chapters {
  min-height: 42px;
  padding: 8px 16px;
  margin-inline-start: 48px;
  border-inline-start: 2px solid var(--el-border-color-light);
}
.outline-chapters__node,
.outline-chapters__error {
  display: flex;
  gap: 12px;
  align-items: center;
}
</style>
