<template>
  <el-form label-width="110px" :disabled="disabled">
    <el-form-item label="发布标题"><el-input :model-value="modelValue.postTitle" maxlength="300" @update:model-value="value => patch({ postTitle: value })" /></el-form-item>
    <el-form-item label="发布正文"><el-input :model-value="modelValue.postBody" type="textarea" :rows="6" @update:model-value="value => patch({ postBody: value })" /></el-form-item>
    <el-form-item label="商品上架描述"><el-input :model-value="modelValue.listingDescription" type="textarea" :rows="4" @update:model-value="value => patch({ listingDescription: value })" /></el-form-item>
  </el-form>
  <publication-topics :model-value="modelValue.topicKeywords || []" :disabled="disabled" @update:model-value="value => patch({ topicKeywords: value })" />
  <el-divider content-position="left">发布图片</el-divider>
  <el-button :disabled="disabled" @click="patch({ images: [...modelValue.images, { assetId: '', sortOrder: modelValue.images.length + 1, caption: '' }] })">添加已有图片</el-button>
  <el-table :data="modelValue.images">
    <el-table-column prop="sortOrder" label="顺序" width="60" />
    <el-table-column label="知识库图片资产编号" min-width="180"><template #default="{ row, $index }"><el-input :model-value="row.assetId" :disabled="disabled" placeholder="Agent已归档的图片assetId" @update:model-value="value => imagePatch($index, { assetId: value.trim() })" /></template></el-table-column>
    <el-table-column label="图片说明" min-width="200"><template #default="{ row, $index }"><el-input :model-value="row.caption" :disabled="disabled" maxlength="300" @update:model-value="value => imagePatch($index, { caption: value })" /></template></el-table-column>
    <el-table-column label="操作" width="170"><template #default="{ $index }"><el-button link :disabled="disabled || $index === 0" @click="patch({ images: ordered(moveItem(modelValue.images, $index, -1)) })">上移</el-button><el-button link :disabled="disabled || $index === modelValue.images.length - 1" @click="patch({ images: ordered(moveItem(modelValue.images, $index, 1)) })">下移</el-button><el-button link type="danger" :disabled="disabled" @click="patch({ images: ordered(modelValue.images.filter((_, i) => i !== $index)) })">移除</el-button></template></el-table-column>
  </el-table>
  <asset-files v-if="validAssetIds.length" :model-value="validAssetIds" class="mt16" />
  <el-divider content-position="left">补充参考来源</el-divider>
  <record-picker :model-value="modelValue.referenceSources.map(item => item.sourceId)" type="source" :disabled="disabled" @update:model-value="selectSources" />
  <el-table :data="modelValue.referenceSources"><el-table-column label="来源编号" prop="sourceId" width="120" /><el-table-column label="参考说明"><template #default="{ row, $index }"><el-input :model-value="row.note" :disabled="disabled" maxlength="1000" @update:model-value="value => patch({ referenceSources: modelValue.referenceSources.map((item, i) => i === $index ? { ...item, note: value } : item) })" /></template></el-table-column></el-table>
</template>
<script setup>
import { computed } from 'vue'
import AssetFiles from '@/views/knowledge/components/AssetFiles.vue'
import RecordPicker from '@/views/knowledge/components/RecordPicker.vue'
import PublicationTopics from './PublicationTopics.vue'
import { ordered, moveItem } from '../publicationState'
const props = defineProps({ modelValue: { type: Object, required: true }, disabled: Boolean })
const emit = defineEmits(['update:modelValue'])
const validAssetIds = computed(() => props.modelValue.images.map(item => item.assetId).filter(id => /^[1-9]\d*$/.test(String(id))))
function patch(values) { emit('update:modelValue', { ...props.modelValue, ...values }) }
function imagePatch(index, values) { patch({ images: props.modelValue.images.map((item, i) => i === index ? { ...item, ...values } : item) }) }
function selectSources(ids) { patch({ referenceSources: ids.map((id, index) => ({ ...(props.modelValue.referenceSources.find(item => String(item.sourceId) === String(id)) || { sourceId: String(id), note: null }), sortOrder: index + 1 })) }) }
</script>
<style scoped>.mt16{margin-top:16px}</style>
