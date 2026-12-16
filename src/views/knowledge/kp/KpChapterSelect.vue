<template>
  <section class="kp-chapter-select">
    <div class="outline-title">{{ title || '大纲 #' + outlineId }}</div>
    <el-tree-select
      v-if="state === 'ready'"
      :model-value="modelValue"
      :data="tree"
      :cache-data="missingLabels"
      :props="{ label: 'title' }"
      :aria-label="'选择章节或小节，' + title"
      node-key="id"
      multiple show-checkbox check-strictly check-on-click-node filterable clearable
      :expand-on-click-node="false"
      style="width: min(100%, 440px)"
      placeholder="选择章节或小节"
      @update:model-value="$emit('update:modelValue', $event)"
    />
    <p v-if="state === 'loading'" role="status">正在读取章节…</p>
    <div v-else-if="state === 'error'" role="alert">
      章节读取失败
      <el-button link type="primary" @click="load">重试</el-button>
    </div>
    <p v-else-if="state === 'empty'" role="status">此大纲暂无章节</p>
    <p v-if="state !== 'ready' && savedLabels.length" class="chapter-info">
      已保存位置：{{ savedLabels.map(node => node.title).join('、') }}
    </p>
  </section>
</template>

<script setup>
import { getReferenceRecord } from '@/api/knowledge/reference-requests'
import { createRequestGeneration } from '@/utils/request-generation'
import { buildChapterTree } from '../outline/chapter-tree'

const props = defineProps({
  outlineId: { type: [String, Number], required: true },
  modelValue: { type: Array, required: true },
  bindings: { type: Array, default: () => [] }
})
defineEmits(['update:modelValue'])

const tree = ref([])
const outlineTitle = ref('')
const state = ref('loading')
const loadedNodeIds = ref(new Set())
const requests = createRequestGeneration()
const title = computed(() => outlineTitle.value || props.bindings[0]?.outlineTitle)
const savedLabels = computed(() => props.bindings.filter(row => row.nodeId != null)
  .map(row => ({ id: String(row.nodeId), title: row.nodeTitle || '章节 #' + row.nodeId })))

const missingLabels = computed(() => savedLabels.value.filter(row => !loadedNodeIds.value.has(row.id)))

async function load() {
  const ticket = requests.start()
  state.value = 'loading'
  try {
    const { data } = await getReferenceRecord('outline', props.outlineId)
    if (!requests.current(ticket)) return
    if (!Array.isArray(data?.nodes)) throw new Error('章节列表不可读取')
    outlineTitle.value = data.title
    const nodes = data.nodes.map(node => ({ ...node, id: String(node.id) }))
    loadedNodeIds.value = new Set(nodes.map(node => node.id))
    tree.value = buildChapterTree(nodes)
    state.value = tree.value.length ? 'ready' : 'empty'
  } catch {
    if (requests.current(ticket)) state.value = 'error'
  }
}

onMounted(load)
onBeforeUnmount(requests.invalidate)
</script>

<style scoped>
.outline-title { font-weight: 600; margin-bottom: 4px; overflow-wrap: anywhere; }
.kp-chapter-select { min-width: 0; }
.kp-chapter-select p { margin: 0; }
.chapter-info { color: var(--el-text-color-secondary); font-size: 12px; }
</style>
