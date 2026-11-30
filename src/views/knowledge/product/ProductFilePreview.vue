<template>
  <p v-if="!file.available" class="preview-note">此文件暂不可取用。</p>
  <p v-else-if="!canReadFile" class="preview-note">当前账号没有预览或下载权限。</p>
  <file-inline-preview
    v-else
    :file-key="file.id"
    :file-name="file.fileName || ''"
    :content-type="file.contentType || ''"
    :load-blob="loadBlob"
  />
</template>

<script setup>
import { getProductWorkFile } from '@/api/knowledge/product-library'
import { checkPermi } from '@/utils/permission'
import FileInlinePreview from '../components/FileInlinePreview.vue'

const props = defineProps({ workId: { type: String, required: true }, file: { type: Object, required: true } })
const canReadFile = computed(() => checkPermi(['knowledge:product:query']) && checkPermi(['knowledge:asset:download']))
function loadBlob() {
  return getProductWorkFile(props.workId, props.file.id)
}
</script>

<style scoped>
.preview-note { margin: 0; padding: 16px; color: var(--el-text-color-secondary); background: var(--el-fill-color-light); }
</style>
