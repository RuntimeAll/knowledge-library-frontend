<template>
  <el-form-item v-for="field in fields" :key="field.key" :label="field.title">
    <enum-select :model-value="query[field.key]" :field="field.key" clearable style="width:140px" @update:model-value="$emit('change', field.key, $event)" />
  </el-form-item>
  <el-form-item label="成品分类"><product-resource-type-select :model-value="query.resourceType" clearable @update:model-value="$emit('change', 'resourceType', $event)" /></el-form-item>
  <el-form-item label="教材大纲"><record-picker :model-value="query.outlineId ? [query.outlineId] : []" type="outline" :multiple="false" :filters="{ catalogKind: 'TEXTBOOK', subject: query.subject }" @update:model-value="$emit('change', 'outlineId', $event[0])" /></el-form-item>
  <el-form-item label="考点"><record-picker :model-value="query.kpId ? [query.kpId] : []" type="kp" :multiple="false" :filters="{ subject: query.subject }" @update:model-value="$emit('change', 'kpId', $event[0])" /></el-form-item>
</template>
<script setup>
import EnumSelect from '../components/EnumSelect.vue'
import RecordPicker from '../components/RecordPicker.vue'
import ProductResourceTypeSelect from './ProductResourceTypeSelect.vue'
defineProps({ query: { type: Object, required: true } })
defineEmits(['change'])
const fields = [{ key: 'subject', title: '学科' },
  { key: 'textbookVersion', title: '教材版本' }, { key: 'grade', title: '教材年级' }, { key: 'term', title: '教材学期' }]
</script>
