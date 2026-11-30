<template>
  <section ref="panel">
    <el-alert title="题单须与成品一致。无冻结题单的课件可明确选择无需题单；已关联题目仍须核实审核。这里维护发布关联，不改成品冻结历史。" type="info" :closable="false" class="mb8" />
    <record-picker :model-value="modelValue.map(item => item.productId)" type="product" :disabled="disabled || loading" @change="selectProducts" />
    <el-alert v-if="error" :title="error" type="error" :closable="false" class="mt10" />
    <el-collapse v-model="expanded" v-loading="loading" class="mt10">
      <el-collapse-item v-for="(product, index) in modelValue" :key="product.productId" :name="String(product.productId)" :data-product-id="String(product.productId)" :title="`${product.sortOrder}. ${product.title || `成品 ${product.productId}`} · ${product.questions.length} 个题位`">
        <div class="product-toolbar"><el-button :disabled="disabled || index === 0" @click="moveProduct(index, -1)">上移</el-button><el-button :disabled="disabled || index === modelValue.length - 1" @click="moveProduct(index, 1)">下移</el-button><el-button :disabled="disabled || loading" @click="refreshQuestions(index)">读取当前题目版本</el-button><el-checkbox :model-value="product.questionListStatus === 'VERIFIED'" :disabled="disabled || !product.questions.length" @change="value => patch(index, { questionListStatus: value ? 'VERIFIED' : 'UNKNOWN', expectedQuestionCount: value ? product.questions.length : null })">已对照原文件核实完整题单</el-checkbox></div>
        <publication-question-order-reuse :products="modelValue" :target="product" :disabled="disabled || loading" @copy="values => patch(index, values)" />
        <el-checkbox v-if="canDeclareCourseware(product) || product.questionListStatus === 'NOT_APPLICABLE'" :model-value="product.questionListStatus === 'NOT_APPLICABLE'" :disabled="disabled || loading" @change="value => patch(index, { questionListStatus: value ? 'NOT_APPLICABLE' : 'UNKNOWN', expectedQuestionCount: value ? 0 : null })">本成品为互动课件，无需题单（须填写核实依据）</el-checkbox>
        <el-input :model-value="product.note" :disabled="disabled" placeholder="题单核实依据、与文件对应关系" maxlength="1000" @update:model-value="value => patch(index, { note: value })" />
        <record-picker class="mt10" :model-value="product.questions.map(item => item.questionId)" type="question" :filters="{ purpose: 'MAINTENANCE' }" :disabled="disabled || loading || product.questionListStatus === 'NOT_APPLICABLE'" @change="rows => selectQuestions(index, rows)" />
        <el-table :data="product.questions" size="small">
          <el-table-column prop="seq" label="题序" width="55" />
          <el-table-column label="题目" min-width="160"><template #default="{ row }"><el-button link type="primary" @click="questionRef.show({ id: row.questionId })">{{ row.title || `题目 ${row.questionId}` }}</el-button><div class="version">版本 {{ row.observedQuestionVersion }}</div></template></el-table-column>
          <el-table-column label="文件内位置" width="140"><template #default="{ row, $index }"><el-input :model-value="row.itemLocator" :disabled="disabled" placeholder="页码/题号" @update:model-value="value => patchQuestion(index, $index, { itemLocator: value })" /></template></el-table-column>
          <el-table-column label="原资料答案" width="150"><template #default="{ row, $index }"><el-select :model-value="row.answerAvailability" :disabled="disabled" @update:model-value="value => patchQuestion(index, $index, { answerAvailability: value })"><el-option v-for="(name, value) in answerStates" :key="value" :value="value" :label="name" /></el-select></template></el-table-column>
          <el-table-column label="答案核对说明" min-width="170"><template #default="{ row, $index }"><el-input :model-value="row.answerEvidenceNote" :disabled="disabled" placeholder="原答案位置或核对依据" maxlength="1000" @update:model-value="value => patchQuestion(index, $index, { answerEvidenceNote: value })" /></template></el-table-column>
          <el-table-column label="顺序" width="100"><template #default="{ $index }"><el-button link :disabled="disabled || $index === 0" @click="moveQuestion(index, $index, -1)">上移</el-button><el-button link :disabled="disabled || $index === product.questions.length - 1" @click="moveQuestion(index, $index, 1)">下移</el-button></template></el-table-column>
        </el-table>
      </el-collapse-item>
    </el-collapse>
    <question-detail ref="questionRef" />
  </section>
</template>
<script setup>
import { ref, onBeforeUnmount, watch, nextTick } from 'vue'
import PublicationQuestionOrderReuse from './PublicationQuestionOrderReuse.vue'
import RecordPicker from '@/views/knowledge/components/RecordPicker.vue'
import QuestionDetail from '@/views/knowledge/components/QuestionDetail.vue'
import { getRecord } from '@/api/knowledge'
import { getQuestionReadiness } from '@/api/knowledge/review'
import { getQuestionsByIds } from '@/api/knowledge/question'
import { mapLimited } from '@/publication/media'
import { answerStates, moveItem, ordered } from '../publicationState'
const props = defineProps({ modelValue: { type: Array, required: true }, disabled: Boolean, focusRequest: Object })
const emit = defineEmits(['update:modelValue', 'busy'])
const loading = ref(false), error = ref(''), questionRef = ref(null)
const panel = ref(null), expanded = ref([])
watch(() => props.focusRequest, async focus => {
  const id = focus?.productId
  if (!id || !props.modelValue.some(product => String(product.productId) === id)) return
  if (!expanded.value.includes(id)) expanded.value = [...expanded.value, id]
  await nextTick()
  const row = [...(panel.value?.querySelectorAll('[data-product-id]') || [])].find(item => item.dataset.productId === id)
  row?.scrollIntoView({ block: 'nearest' })
}, { flush: 'post' })
let generation = 0
onBeforeUnmount(() => { generation++ })
function patch(index, values) { emit('update:modelValue', props.modelValue.map((item, position) => position === index ? { ...item, ...values } : item)) }
function patchQuestion(index, position, values) { patch(index, { questions: props.modelValue[index].questions.map((item, i) => i === position ? { ...item, ...values } : item) }) }
function canDeclareCourseware(product) { return product.resourceType === 'COURSEWARE' && product.frozenQuestionCount === 0 && product.questions.length === 0 }
async function busy(action) {
  const ticket = ++generation; loading.value = true; error.value = ''; emit('busy', true)
  try { await action(ticket) } catch (failure) { if (ticket === generation) error.value = failure.message }
  finally { if (ticket === generation) { loading.value = false; emit('busy', false) } }
}
async function hydrateQuestions(refs) {
  const questions = await getQuestionsByIds(refs.map(item => item.questionId || item.id))
  const byId = new Map(questions.map(item => [String(item.id), item]))
  return mapLimited(refs, 3, async (item, index) => {
    const id = String(item.questionId || item.id), current = byId.get(id)
    if (!current) throw new Error(`题目 ${id} 不存在或当前无权读取`)
    const { data } = await getQuestionReadiness(id)
    return { seq: index + 1, questionId: id, title: current.title, observedQuestionVersion: String(data.rowVersion), observedContentHash: data.contentHash, itemLocator: item.itemLocator || null, answerAvailability: item.answerAvailability || 'UNKNOWN', answerEvidenceNote: item.answerEvidenceNote || null }
  })
}
function selectProducts(rows) {
  busy(async ticket => {
    const products = await mapLimited(rows, 2, async (row, index) => {
      const previous = props.modelValue.find(item => String(item.productId) === String(row.id))
      if (previous) return { ...previous, sortOrder: index + 1 }
      const { data } = await getRecord('product', row.id)
      return { productId: String(row.id), title: data.title, resourceType: data.profile?.resourceType, frozenQuestionCount: (data.questionRefs || []).length, sortOrder: index + 1, questionListStatus: 'UNKNOWN', expectedQuestionCount: null, evidenceAssetId: null, note: null, questions: await hydrateQuestions(data.questionRefs || []) }
    })
    if (ticket === generation) emit('update:modelValue', products)
  })
}
function selectQuestions(index, rows) { busy(async ticket => { const old = props.modelValue[index].questions; const result = await hydrateQuestions(rows.map(row => old.find(item => String(item.questionId) === String(row.id)) || row)); if (ticket === generation) patch(index, { questions: result, questionListStatus: 'UNKNOWN', expectedQuestionCount: null }) }) }
function refreshQuestions(index) { busy(async ticket => { const { data } = await getRecord('product', props.modelValue[index].productId); const result = await hydrateQuestions(props.modelValue[index].questions); if (ticket === generation) patch(index, { resourceType: data.profile?.resourceType, frozenQuestionCount: (data.questionRefs || []).length, questions: result, questionListStatus: 'UNKNOWN', expectedQuestionCount: null }) }) }
function moveProduct(index, offset) { emit('update:modelValue', ordered(moveItem(props.modelValue, index, offset))) }
function moveQuestion(index, position, offset) { patch(index, { questions: moveItem(props.modelValue[index].questions, position, offset).map((item, i) => ({ ...item, seq: i + 1 })), questionListStatus: 'UNKNOWN', expectedQuestionCount: null }) }
</script>
<style scoped>.product-toolbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px}.version{font-size:11px;color:#909399}.mt10{margin-top:10px}</style>
