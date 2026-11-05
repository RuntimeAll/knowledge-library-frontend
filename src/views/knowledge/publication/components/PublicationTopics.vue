<template>
  <section class="publication-topics" aria-label="独立话题关键词">
    <el-divider content-position="left">话题关键词</el-divider>
    <p class="help">每条只填关键词，不含 #；正文不会附加话题。手机发布时，先单独输入 #，再输入关键词并点选小红书候选话题。</p>
    <div v-for="(keyword, index) in modelValue" :key="index" class="topic-row">
      <span class="topic-order">{{ index + 1 }}</span>
      <el-input :model-value="keyword" :disabled="disabled" :maxlength="topicKeywordLimits.length" :aria-label="`话题关键词 ${index + 1}`" placeholder="例如：科学课件" @update:model-value="value => replace(index, value)" @change="value => replace(index, value.trim())"><template #prepend>#</template></el-input>
      <el-button link :disabled="disabled || index === 0" :aria-label="`上移第${index + 1}条话题`" @click="emit('update:modelValue', moveItem(modelValue, index, -1))">上移</el-button>
      <el-button link :disabled="disabled || index === modelValue.length - 1" :aria-label="`下移第${index + 1}条话题`" @click="emit('update:modelValue', moveItem(modelValue, index, 1))">下移</el-button>
      <el-button link type="danger" :disabled="disabled" :aria-label="`移除第${index + 1}条话题`" @click="emit('update:modelValue', modelValue.filter((_, item) => item !== index))">移除</el-button>
    </div>
    <el-alert v-if="error" :title="error" type="warning" :closable="false" class="topic-error" />
    <el-button :disabled="disabled || modelValue.length >= topicKeywordLimits.count" @click="emit('update:modelValue', [...modelValue, ''])">添加话题关键词</el-button>
    <span class="topic-count">{{ modelValue.length }} / {{ topicKeywordLimits.count }}</span>
  </section>
</template>
<script setup>
import { computed } from 'vue'
import { moveItem } from '../publicationState'
import { topicKeywordLimits, validateTopicKeywords } from '@/publication/topics'
const props = defineProps({ modelValue: { type: Array, default: () => [] }, disabled: Boolean })
const emit = defineEmits(['update:modelValue'])
const error = computed(() => { try { validateTopicKeywords(props.modelValue); return '' } catch (failure) { return failure.message } })
function replace(index, value) { emit('update:modelValue', props.modelValue.map((keyword, item) => item === index ? value : keyword)) }
</script>
<style scoped>
.help{color:var(--el-text-color-regular);font-size:13px;line-height:1.7}.topic-row{display:flex;align-items:center;gap:10px;margin:10px 0}.topic-row .el-input{max-width:500px}.topic-row .el-button+.el-button{margin-left:0}.topic-order{width:20px;color:var(--el-text-color-secondary);flex-shrink:0}.topic-count{margin-left:12px;color:var(--el-text-color-secondary);font-size:12px}.topic-error{margin-bottom:12px}@media(max-width:600px){.topic-row{flex-wrap:wrap}.topic-row .el-input{flex:1;min-width:180px}}
</style>
