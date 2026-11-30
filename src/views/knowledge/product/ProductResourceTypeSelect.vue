<template>
  <div class="product-type-select">
    <el-tree-select :model-value="canonicalResourceType(modelValue)" :data="options" node-key="value" check-strictly :clearable="clearable" :disabled="disabled || loading || !!error" :render-after-expand="false" placeholder="请选择成品分类" style="width:100%;min-width:160px" @update:model-value="$emit('update:modelValue', $event)" />
    <el-button v-if="error" link type="danger" @click="load(true)">分类加载失败，重试</el-button>
  </div>
</template>
<script setup>
import { canonicalResourceType } from './libraryState'
import { useProductResourceTypes } from './productResourceTypes'
defineProps({ modelValue: String, clearable: Boolean, disabled: Boolean })
defineEmits(['update:modelValue'])
const { options, loading, error, load } = useProductResourceTypes()
</script>
