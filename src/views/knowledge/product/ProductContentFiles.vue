<template>
  <section class="product-files" aria-label="成品预览">
    <template v-if="selectedFile">
      <el-select
        v-if="files.length > 4"
        :model-value="selectedFile.id"
        class="file-picker"
        aria-label="切换成品文件"
        size="small"
        filterable
        @change="selectedId = $event"
      >
        <el-option
          v-for="file in files"
          :key="file.id"
          :value="file.id"
          :label="`${roleLabel(file.role)} · ${file.fileName}`"
        />
      </el-select>
      <div v-else-if="files.length > 1" class="file-choices" role="group" aria-label="切换成品文件">
        <el-button
          v-for="file in files"
          :key="file.id"
          size="small"
          :type="selectedFile.id === file.id ? 'primary' : 'default'"
          :aria-pressed="selectedFile.id === file.id"
          :title="file.fileName"
          @click="selectedId = file.id"
        >{{ choiceLabel(file) }}</el-button>
      </div>
      <div class="file-heading">
        <strong>{{ selectedFile.fileName }}</strong>
        <div class="file-actions">
          <el-button v-hasPermi="['knowledge:asset:download']" link type="primary" :disabled="!selectedFile.available" @click="$emit('download', selectedFile)">下载</el-button>
          <el-button v-hasPermi="['knowledge:product:query']" link @click="$emit('metadata', selectedFile)">文件信息</el-button>
        </div>
      </div>
      <product-delivery :key="'delivery-' + selectedFile.id" :work-id="workId" :version-id="versionId" :file="selectedFile" />
      <product-file-preview :key="selectedFile.id" :work-id="workId" :file="selectedFile" />
    </template>
    <p v-else class="empty-preview">本版本暂无文件。</p>
  </section>
</template>

<script setup>
import ProductDelivery from './delivery/ProductDelivery.vue'
import ProductFilePreview from './ProductFilePreview.vue'
import { fileGroups, fileKind, roleLabel } from './libraryState'

const props = defineProps({ versionId: String, workId: { type: String, required: true }, files: { type: Array, default: () => [] } })
defineEmits(['download', 'metadata'])
const selectedId = ref(null)
const hasPreview = file => file?.available && fileKind(file) !== 'download'
const selectedFile = computed(() => {
  const selected = props.files.find(file => file.id === selectedId.value)
  if (selected) return selected
  const [main] = fileGroups(props.files).main
  if (!main) return props.files.find(hasPreview) || props.files[0]
  const answers = main.answers.filter(hasPreview)
  return [main.representative, ...answers].find(hasPreview) || main.file
})

function choiceLabel(file) {
  const label = roleLabel(file.role)
  return props.files.some(other => other.id !== file.id && other.role === file.role) ? file.fileName || label : label
}
</script>

<style scoped>
.product-files { min-width: 0; }
.file-picker { width: min(100%, 480px); }
.file-choices, .file-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.file-choices button { height: auto; min-height: 24px; max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
.file-choices button + button, .file-actions button + button { margin-left: 0; }
.file-heading { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 4px 16px; margin: 10px 0; }
.file-heading strong { min-width: 0; overflow-wrap: anywhere; }
.empty-preview { color: var(--el-text-color-secondary); }
</style>
