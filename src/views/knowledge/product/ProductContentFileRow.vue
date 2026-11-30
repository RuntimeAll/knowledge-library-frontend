<template>
  <div class="file-row">
    <div class="file-info"><strong>{{ roleLabel(file.role) }}</strong><span>{{ file.fileName }}</span><small>{{ formatSize(file.size) }}{{ file.pageCount ? ` · ${file.pageCount} 页` : '' }}</small></div>
    <div class="file-actions">
      <el-button v-if="fileKind(file) !== 'download'" v-hasPermi="['knowledge:asset:download']" link type="primary" :disabled="!file.available" @click="$emit('preview', file)">预览</el-button>
      <el-button v-hasPermi="['knowledge:asset:download']" link type="primary" :disabled="!file.available" @click="$emit('download', file)">下载</el-button>
      <el-button v-hasPermi="['knowledge:product:query']" link @click="$emit('metadata', file)">文件信息</el-button>
    </div>
  </div>
</template>
<script setup>
import { fileKind, formatSize, roleLabel } from './libraryState'
defineProps({ file: { type: Object, required: true } })
defineEmits(['preview', 'download', 'metadata'])
</script>
<style scoped>.file-row{display:flex;justify-content:space-between;gap:20px;padding:14px 0;border-bottom:1px solid #ebeef5}.file-info{display:flex;flex-direction:column;gap:6px;min-width:0}.file-info span{overflow-wrap:anywhere}.file-info small{color:#909399}.file-actions{display:flex;flex-shrink:0;align-items:center}@media(max-width:700px){.file-row{flex-direction:column;gap:8px}.file-actions{justify-content:flex-end}}</style>
