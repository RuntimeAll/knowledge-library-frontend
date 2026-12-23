<template>
  <details data-testid="solution-editor" class="editor">
    <summary>补一种讲法</summary>
    <form @submit.prevent="submit">
      <fieldset :disabled="busy">
        <label>解答路径
          <select v-model="selected" aria-label="解答路径" @change="reset">
            <option value="">新增独立路径</option>
            <option v-for="row in rows" :key="row.solutionId" :value="row.solutionKey">
              改写第 {{ row.solutionVersion }} 版 · {{ row.conclusion.slice(0,36) }}
            </option>
          </select>
        </label>
        <p>同一思路改写请选择原路径。每行一个步骤，保存后须由另一位有权限的老师复核。</p>
        <label>步骤<textarea v-model="draft.steps" aria-label="步骤" rows="4" maxlength="4000" required @input="clearBindings" /></label>
        <label>结论<input v-model="draft.conclusion" aria-label="结论" maxlength="600" required></label>
        <label>求解依据<input v-model="draft.evidenceRef" aria-label="求解依据" placeholder="可核验的求解回执引用" maxlength="160" required></label>
        <details class="flags">
          <summary>本次仍有疑问{{ draft.gaps.length ? '（' + draft.gaps.length + ' 项）' : '' }}</summary>
          <label v-for="key in flags" :key="key">
            <input v-model="draft.gaps" type="checkbox" :value="key"> {{ gaps[key] }}
          </label>
        </details>
        <p>方法可稍后关联。缺主法时只能保存待核，不参与指定讲法匹配。</p>
        <div v-if="subject" class="controls">
          <input v-model.trim="keyword" aria-label="查方法" placeholder="查本学科已核方法" maxlength="64"
            @input="resetSearch" @keydown.enter.prevent="lookup">
          <button type="button" :disabled="searching || !keyword" @click="lookup">{{ searching ? '查询中' : '查询方法' }}</button>
        </div>
        <p v-if="lookupNote" role="status">{{ lookupNote }}</p>
        <div v-if="options.length" class="controls">
          <select v-model="method" aria-label="现有方法">
            <option v-for="m in options" :key="m.methodId" :value="m.methodId">{{ m.name }} · 定义第 {{ m.definitionVersion }} 版</option>
          </select>
          <select v-model="role" aria-label="方法角色"><option value="MAIN">主法</option><option value="AUX">辅助方法</option></select>
          <select v-model="step" aria-label="方法步骤">
            <option v-for="n in stepCount" :key="n" :value="'s' + n">第 {{ n }} 步</option>
          </select>
          <button type="button" :disabled="!stepCount || !method" @click="attach">关联方法</button>
        </div>
        <div v-for="(m,i) in draft.methods" :key="m.methodId + m.stepRef" class="controls">
          <span>{{ m.name }} · 第 {{ m.definitionVersion }} 版 · {{ m.role === 'MAIN' ? '主法' : '辅助' }} · 第 {{ m.stepRef.slice(1) }} 步</span>
          <button type="button" @click="remove(i)">移除</button>
        </div>
        <p v-if="error" role="alert">{{ error }}</p>
        <button type="submit" class="primary" :disabled="searching || !stepCount || !draft.conclusion.trim() || !draft.evidenceRef.trim()">保存待核</button>
      </fieldset>
    </form>
  </details>
</template>

<script setup>
import { computed, ref, onBeforeUnmount } from 'vue'
import { findMethods } from '@/api/knowledge/revision'
import { createRequestGeneration } from '@/utils/request-generation'
import { failure, gaps } from './contract'
import { methodsFor, saveBody, nextRole } from './maintenance'
const props = defineProps({ rows:{type:Array,required:true}, pin:{type:Object,required:true}, subject:String, busy:Boolean })
const emit = defineEmits(['submit'])
const flags = ['CONFLICT','REASON_MISSING','OUT_OF_SCOPE','DEPENDENCY_BLOCKED','EVIDENCE_MISSING']
const selected = ref(''), draft = ref(null), error = ref('')
const options = ref([]), method = ref(''), role = ref('MAIN'), keyword = ref(''), step = ref('s1')
const lookupNote = ref(''), searching = ref(false), search = createRequestGeneration()
const stepCount = computed(() => draft.value.steps.split('\n').filter(s => s.trim()).length)
onBeforeUnmount(search.invalidate)
function resetSearch() {
  search.invalidate()
  searching.value = false
  method.value = lookupNote.value = ''
  options.value = []
}
function reset() {
  const previous = props.rows.find(r => r.solutionKey === selected.value)
  resetSearch()
  error.value = keyword.value = ''
  role.value = 'MAIN'
  step.value = 's1'
  draft.value = {
    solutionKey: previous?.solutionKey || 'web_' + globalThis.crypto.randomUUID().replaceAll('-',''),
    expectedSolutionVersion:previous?.solutionVersion || 0,
    steps:previous?.steps.map(s => s.text).join('\n') || '', conclusion:previous?.conclusion || '',
    evidenceRef:'', methods:[], gaps:previous?.gaps.filter(v => flags.includes(v)) ?? []
  }
}
reset()
function clearBindings() {
  if (draft.value.methods.length) {
    draft.value.methods = []
    role.value = nextRole(draft.value.methods)
    error.value = ''
    lookupNote.value = '步骤已变，请重新关联相应方法。'
  }
  step.value = 's1'
}
async function lookup() {
  if (searching.value || !keyword.value) return
  resetSearch()
  const ticket = search.start()
  searching.value = true
  try {
    const response = await findMethods(props.subject, keyword.value)
    if (!search.current(ticket)) return
    options.value = methodsFor(response,props.subject)
    method.value = options.value[0]?.methodId || ''
    if (!method.value) lookupNote.value = '没有符合的已核方法，可先保存待核。'
  } catch (e) {
    if (search.current(ticket)) lookupNote.value = failure(e)
  } finally { if (search.current(ticket)) searching.value = false }
}
function remove(index) {
  draft.value.methods.splice(index,1)
  role.value = nextRole(draft.value.methods)
  error.value = ''
}
function attach() {
  const entry = options.value.find(m => m.methodId === method.value)
  if (!entry || !stepCount.value) return
  if (draft.value.methods.some(m => m.methodId === method.value && m.stepRef === step.value)) {
    error.value = '本步骤已经关联该方法。'
    return
  }
  draft.value.methods.push({ ...entry, role:role.value, stepRef:step.value })
  role.value = nextRole(draft.value.methods)
  lookupNote.value = error.value = ''
}
function submit() {
  if (props.busy || searching.value) return
  try {
    const body = saveBody(props.pin,draft.value,props.rows)
    error.value = ''
    emit('submit',body)
  } catch (e) { error.value = failure(e) }
}
</script>

<style scoped>
.editor { padding:14px 0; border-bottom:1px solid #dce4eb; font-size:14px }
summary { cursor:pointer; font-weight:600; color:#155f80 }
fieldset { min-width:0; margin:12px 0 0; border:none; padding:0 }
label { display:grid; align-items:center; grid-template-columns:80px minmax(0,1fr); margin-bottom:10px }
select,input,textarea,button { font:inherit; box-sizing:border-box; max-width:100%; min-width:0; border-radius:5px; background:#fff; color:#243f59; border:1px solid #b9cbd8; padding:6px 9px }
button { cursor:pointer }
button:disabled { opacity:.55; cursor:default }
textarea { resize:vertical }
.primary { color:white; background:#126458; border-color:#126458; margin-top:12px }
.flags label { display:inline-flex; margin:8px 12px 0 0; gap:6px }
.controls { display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin-top:10px }
.controls input { flex:auto }
[role="alert"] { color:#a5451a }
</style>
