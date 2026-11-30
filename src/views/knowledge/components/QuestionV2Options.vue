<template>
  <ol v-if="options?.length" class="option-grid" aria-label="选项">
    <li v-for="option in options" :key="option.key">
      <strong>{{ option.key }}</strong>
      <html-preview v-if="option.html" :html="option.html" adaptive fit-image-option />
      <span v-else>{{ option.text }}</span>
    </li>
  </ol>
</template>

<script setup>
import HtmlPreview from './HtmlPreview.vue'

defineProps({ options: { type: Array, default: () => [] } })
</script>

<style scoped>
.option-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 150px), 1fr));
  gap: 12px;
  padding: 0;
  list-style: none;
}

li {
  min-width: 0;
  overflow-wrap: anywhere;
}

strong {
  display: block;
  margin-bottom: 4px;
}
</style>
