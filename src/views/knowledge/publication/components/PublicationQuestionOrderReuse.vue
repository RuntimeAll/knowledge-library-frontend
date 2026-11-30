<template>
  <div v-if="sources.length && !disabled" class="reuse-order">
    <el-dropdown trigger="click" @command="copyOrder">
      <el-button size="small">从同批成品带入题序</el-button>
      <template #dropdown>
        <el-dropdown-menu>
          <el-dropdown-item v-for="source in sources" :key="source.productId" :command="String(source.productId)">
            {{ source.title || `成品 ${source.productId}` }} · {{ source.questions.length }} 个题位
          </el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>
    <span>只带入题目和顺序；仍需对照这份文件核实题单。</span>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { makeQuestionOrderDraft, questionOrderSources } from '../questionOrderReuse'

const props = defineProps({
  products: { type: Array, required: true },
  target: { type: Object, required: true },
  disabled: Boolean
})
const emit = defineEmits(['copy'])
const sources = computed(() => questionOrderSources(props.products, props.target))

function copyOrder(id) {
  if (props.disabled) return
  const source = sources.value.find(product => String(product.productId) === id)
  const draft = makeQuestionOrderDraft(props.target, source)
  if (draft) emit('copy', draft)
}
</script>

<style scoped>
.reuse-order { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; font-size: 13px; color: var(--el-text-color-regular); }
</style>
