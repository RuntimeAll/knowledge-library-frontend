<template>
  <span class="question-list-title">
    <template v-for="(part, index) in parts" :key="index">
      <span v-if="part.formula !== undefined" v-title-math="part.formula" class="question-title-formula"></span>
      <template v-else>{{ part.text }}</template>
    </template>
  </span>
</template>

<script setup>
import { computed } from 'vue'
import katex from 'katex'
import 'katex/dist/katex.min.css'

const props = defineProps({ text: { type: String, default: '' } })
const math = /\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]|\$\$([\s\S]*?)\$\$|(?<!\\)\$([^\r\n$]+?)(?<!\\)\$/g
const incomplete = /\\(?:\(|\[)|(?<!\\)\$\$/

const parts = computed(() => {
  const title = props.text
  const tokens = []
  let offset = 0
  for (const match of title.matchAll(math)) {
    if (match.index > offset) tokens.push({ text: title.slice(offset, match.index) })
    tokens.push({ formula: match.slice(1).find(value => value !== undefined) })
    offset = match.index + match[0].length
  }
  const tail = title.slice(offset)
  const cut = tail.search(incomplete)
  if (cut >= 0) tokens.push({ text: tail.slice(0, cut) + '…' })
  else if (tail) tokens.push({ text: tail })
  return tokens
})

const vTitleMath = (element, { value }) => {
  try {
    katex.render(value, element, { displayMode: false, trust: false })
  } catch (error) {
    if (!(error instanceof katex.ParseError)) throw error
    element.textContent = '…'
  }
}
</script>

<style scoped>
.question-list-title {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  max-width: 100%;
  overflow: hidden;
  overflow-wrap: anywhere;
  text-align: left;
  white-space: normal;
  line-height: 1.5;
}
.question-title-formula :deep(.katex) { font-size: 1em; }
</style>
