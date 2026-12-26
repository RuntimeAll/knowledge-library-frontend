<template>
  <details class="trail" @toggle="closeIfHidden">
    <summary>按解法查原题</summary>
    <div class="controls">
      <el-input v-model="word" aria-label="解法名称或别名" placeholder="选好学科，输入名称、别名或编码" clearable maxlength="100" @keyup.enter="lookup" />
      <el-button :loading="busy" :disabled="!subject || !word.trim()" @click="lookup">查解法</el-button>
      <el-checkbox v-if="canEdit" v-model="includeOwn">含本人草稿</el-checkbox>
    </div>
    <p v-if="message" role="status">{{ message }}</p>
    <div v-if="choices.length" class="controls">
      <el-button v-for="m in choices" :key="m.methodCode + ':' + m.definitionVersion" :disabled="!active(m) || busy"
        :type="selected?.methodCode === m.methodCode ? 'primary' : 'default'" @click="show(m)">
        {{ m.name }} · {{ active(m) ? '第 ' + m.definitionVersion + ' 版' : '待核' }}
      </el-button>
    </div>
    <template v-if="selected">
      <p>{{ selected.appliesWhen }} {{ selected.boundaryNote }}</p>
      <p>这里仅追溯题号。选用时按当前条件重新核对。</p>
      <ul>
        <li v-for="item in rows" :key="item.solutionId">
          <strong>#{{ item.questionId }}</strong> · {{ item.partKey || '整题' }} · 修订 {{ item.contentRevisionId }}
          · 步骤 {{ item.stepRef }} · {{ item.questionStatus === 'DRAFT' ? '本人草稿，待核' : '解答已核' }}
        </li>
      </ul>
      <div class="controls">
        <el-button v-if="next" :disabled="busy" @click="show(selected, next)">继续查看</el-button>
        <el-button :disabled="busy" @click="$emit('choose', selected)">用此解法找可用题</el-button>
      </div>
    </template>
  </details>
</template>

<script setup>
import { onBeforeUnmount, ref, watch } from 'vue'
import { lookupDefinitions, methodExamples } from '@/api/knowledge/revision'
import { createRequestGeneration } from '@/utils/request-generation'

const props = defineProps({ subject: String, canEdit: Boolean, current: { type: Function, required: true } })
defineEmits(['choose'])
const word = ref(''), includeOwn = ref(false), selected = ref(null), busy = ref(false)
const choices = ref([]), rows = ref([]), next = ref(''), message = ref('')
const request = createRequestGeneration()
const active = m => m.status === 'ACTIVE' && m.reviewStatus === 'VERIFIED'
function clear() {
  request.invalidate()
  selected.value = null
  choices.value = rows.value = []
  next.value = message.value = ''
  busy.value = false
}
function closeIfHidden(event) {
  if (!event.target.open) clear()
}
watch([word, includeOwn, () => props.subject, () => props.canEdit], clear, { flush: 'sync' })
onBeforeUnmount(clear)
async function load(execute) {
  if (!props.current() || busy.value) return
  const ticket = request.start()
  busy.value = true
  message.value = ''
  try {
    const accept = await execute()
    if (request.current(ticket) && props.current()) accept()
  } catch {
    if (request.current(ticket) && props.current()) message.value = '未取得完整记录，请重新查询。'
  } finally {
    if (request.current(ticket)) busy.value = false
  }
}
function lookup() {
  if (!props.subject || !word.value.trim() || busy.value) return
  clear()
  return load(async () => {
    const result = await lookupDefinitions(props.subject, word.value.trim(), props.canEdit)
    return () => {
      if (!Array.isArray(result) || !result.every(m => m.subject === props.subject && m.methodCode)) throw Error()
      choices.value = result
      if (!result.length) message.value = '暂无匹配的解法，请换名称或编码查询。'
    }
  })
}
function show(method, after = '0') {
  if (busy.value || !active(method)) return
  if (after === '0') {
    rows.value = []
    next.value = ''
    selected.value = method
  }
  const includeOwnDraft = props.canEdit && includeOwn.value
  return load(async () => {
    const result = await methodExamples({ subject: props.subject, methodCode: method.methodCode, after, limit: 20, includeOwnDraft })
    return () => {
      if (!Array.isArray(result.items) || !result.items.every(x => x.methodCode === method.methodCode &&
        (x.questionStatus === 'READY' && x.status === 'VERIFIED' ||
         includeOwnDraft && x.questionStatus === 'DRAFT' && x.status === 'PENDING'))) throw Error()
      rows.value = result.items
      next.value = result.next
      if (!rows.value.length) message.value = '当前范围暂无已关联的题目。'
    }
  })
}
</script>

<style scoped>
.trail { margin-block: 12px; padding: 10px 14px; border-radius: 6px; background: var(--el-fill-color-light); }
.trail summary { cursor: pointer; color: var(--el-color-primary); }
.controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 10px; }
.controls .el-input { max-width: 340px; }
.controls .el-button { margin: 0; max-width: 100%; white-space: normal; height: auto; }
.trail p, .trail ul { font-size: 14px; line-height: 1.65; overflow-wrap: anywhere; }
.trail ul { padding-left: 18px; }
</style>
