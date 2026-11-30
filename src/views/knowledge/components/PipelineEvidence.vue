<template>
  <section v-if="remote && evidence.length" class="pipeline-evidence">
    <h4>本任务原始页图</h4>
    <el-button v-for="item in evidence" :key="item.artifactId" :loading="loading === item.artifactId" @click="preview(item)">查看页图 {{ item.artifactId }}</el-button>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <el-image v-if="url" :src="url" :preview-src-list="[url]" fit="contain" style="max-width:100%;max-height:480px" />
  </section>
</template>
<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { getPipelineEvidence } from '@/api/knowledge/pipeline'
import { createRequestGeneration } from '@/utils/request-generation'
const props = defineProps({ runId: { type: String, required: true }, evidence: { type: Array, default: () => [] } })
const remote = computed(() => /^run-[a-f0-9]{16}-[a-f0-9]{32}$/.test(props.runId))
const url = ref(''), error = ref(''), loading = ref(''), requests = createRequestGeneration()
function clear() { requests.invalidate(); if (url.value) URL.revokeObjectURL(url.value); url.value = ''; error.value = ''; loading.value = '' }
watch(() => [props.runId, props.evidence], clear)
onBeforeUnmount(clear)
async function preview(item) {
  const ticket = requests.start(); loading.value = item.artifactId; error.value = ''
  try {
    const blob = await getPipelineEvidence(props.runId, item.artifactId)
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].map(n => n.toString(16).padStart(2, '0')).join('')
    if (!requests.current(ticket)) return
    if (hash !== item.sha256 || blob.size !== item.byteSize) throw new Error('hash')
    if (url.value) URL.revokeObjectURL(url.value)
    url.value = URL.createObjectURL(blob)
  } catch { if (requests.current(ticket)) error.value = '页图未能读取或哈希不匹配，请核对原始输入。' }
  finally { if (requests.current(ticket)) loading.value = '' }
}
</script>
