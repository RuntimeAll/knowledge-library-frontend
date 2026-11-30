<template>
  <el-descriptions v-if="archive" title="试迁归档" :column="2" border class="archive-evidence">
    <el-descriptions-item label="原成品编号">{{ archive.legacyProductId }}</el-descriptions-item>
    <el-descriptions-item label="原版本">{{ archive.legacyVersionNo ?? '—' }}</el-descriptions-item>
    <el-descriptions-item label="组合">
      <router-link v-if="archive.compositionRef && canBrowseComposition" :to="compositionLink(archive.compositionRef)" class="archive-link" @click="$emit('navigate')">
        组合 {{ archive.compositionRef.compositionId }} · 第 {{ archive.compositionRef.structureVersion }} 版
      </router-link>
      <span v-else-if="archive.compositionRef">组合 {{ archive.compositionRef.compositionId }} · 第 {{ archive.compositionRef.structureVersion }} 版</span>
      <span v-else>—</span>
    </el-descriptions-item>
    <el-descriptions-item label="模板">
      <router-link v-if="archive.templateRef && canBrowseTemplates" :to="templateLink(archive.templateRef)" class="archive-link" @click="$emit('navigate')">
        模板 {{ archive.templateRef.templateId }} · 第 {{ archive.templateRef.versionNo }} 版
      </router-link>
      <span v-else-if="archive.templateRef">模板 {{ archive.templateRef.templateId }} · 第 {{ archive.templateRef.versionNo }} 版</span>
      <span v-else>—</span>
    </el-descriptions-item>
    <el-descriptions-item v-if="archive.saleEvidence?.historicalStatus === 'ON_SALE'" label="原发售记录" :span="2">
      原库发售记录 {{ archive.saleEvidence.legacyPublicationIds?.join('、') }}
    </el-descriptions-item>
    <el-descriptions-item v-if="archive.fileSha256" label="原件 SHA-256" :span="2">
      <code>{{ archive.fileSha256 }}</code>
    </el-descriptions-item>
  </el-descriptions>
</template>

<script setup>
import { checkPermi } from '@/utils/permission'

defineEmits(['navigate'])
const props = defineProps({ snapshotJson: { type: String, default: '' } })
const archive = computed(() => {
  try { return JSON.parse(props.snapshotJson)?.v2Archive ?? null }
  catch { return null }
})
const canBrowseComposition = computed(() => checkPermi(['knowledge:material:list']) && checkPermi(['knowledge:material:query']))
const canBrowseTemplates = computed(() => checkPermi(['knowledge:experience:query']))
function compositionLink(ref) {
  return { path: '/knowledge/compositions', query: { compositionId: ref.compositionId, structureVersion: ref.structureVersion } }
}
function templateLink(ref) {
  return { path: '/knowledge/experience', query: { templateId: ref.templateId, templateVersionId: ref.templateVersionId } }
}
</script>

<style scoped>
.archive-evidence { margin-bottom: 16px; }
.archive-evidence code { overflow-wrap: anywhere; }
.archive-link { color: var(--el-color-primary); text-decoration: underline; }
</style>
