<template>
  <dict-tag
    v-if="matched"
    :options="options"
    :value="value"
    :show-value="false"
  />
  <span v-else>{{ text }}</span>
</template>
<script setup>
import { loadDictionary, optionLists, optionStates, label } from './labels'
const props = defineProps({ field: String, value: [String, Number], unknownLabel: String })
watch(() => props.field, loadDictionary, { immediate: true })
const options = computed(() => optionLists[props.field] || [])
const text = computed(() => props.unknownLabel && optionStates[props.field] === 'ready'
  ? props.unknownLabel : label(props.field, props.value))
const matched = computed(() =>
  options.value.some((item) => String(item.value) === String(props.value))
)
</script>
