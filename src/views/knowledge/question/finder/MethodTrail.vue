<template>
  <details class="trail" @toggle="onToggle">
    <summary>按解法查原题</summary>
    <template v-if="opened">
      <p v-if="!subject">请先在下方选择学科。</p>
      <p v-if="chapterNodeId && !outlineId">章节缺少所属教材，请返回题库重选教材。</p>
      <div v-else class="controls">
        <span v-if="outlineId">教材大纲 #{{ outlineId }}<template v-if="chapterNodeId"> · 章节 #{{ chapterNodeId }}</template></span>
        <template v-else>
          <enum-select v-model="textbookVersion" field="textbookVersion" aria-label="解法教材版本" placeholder="教材版本" clearable />
          <enum-select v-model="grade" field="grade" aria-label="解法年级" placeholder="年级" clearable />
          <enum-select v-model="term" field="term" aria-label="解法学期" placeholder="学期" clearable />
        </template>
        <el-checkbox v-model="learned" :disabled="!canAccumulate">含此前已学解法</el-checkbox>
        <small v-if="!canAccumulate">选好教材版本和年级后可累计查询。</small>
      </div>
    </template>
    <div class="controls">
      <el-input v-model="word" aria-label="解法名称或别名" placeholder="名称、别名或编码（选定范围后可留空）" clearable maxlength="100" @keyup.enter="lookup" />
      <el-button :loading="busy" :disabled="!canLookup" @click="lookup">查解法</el-button>
      <el-checkbox v-if="canEdit" v-model="includeOwn">含本人草稿</el-checkbox>
    </div>
    <p v-if="message" role="status">{{ message }}</p>
    <p v-if="choices.length">显示 {{ choices.length }} 个解法。<span v-if="choices.length >= (scope.scope ? 100 : 20)">已到显示上限，请缩小范围。</span>教学范围只筛选解法，原题列表仅供追溯。</p>
    <div v-if="choices.length" class="controls">
      <el-button v-for="m in choices" :key="m.methodCode + ':' + m.definitionVersion" :disabled="!active(m) || busy"
        :type="selected?.methodCode === m.methodCode ? 'primary' : 'default'" @click="show(m)">
        {{ m.name }} · {{ active(m) ? '第 ' + m.definitionVersion + ' 版' : '待核' }}
      </el-button>
    </div>
    <template v-if="selected">
      <p>{{ selected.appliesWhen }} {{ selected.boundaryNote }}</p>
      <div v-if="selected.outlineBindings?.length" class="placements">
        <strong>教材位置</strong>
        <outline-bindings :bindings="selected.outlineBindings" />
      </div>
      <p v-else>教材位置待补。可追溯原题，暂不视为已学。</p>
      <p>查可用题时沿用题库范围和下方老师原话。</p>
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
import EnumSelect from '../../components/EnumSelect.vue'
import OutlineBindings from '../../components/OutlineBindings.vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { lookupDefinitions, methodExamples } from '@/api/knowledge/revision'
import { methodChoices, methodLookup, methodScope } from './contract'
import { createRequestGeneration } from '@/utils/request-generation'

const props = defineProps({ subject: String, canEdit: Boolean, outlineId: String, chapterNodeId: String, current: { type: Function, required: true } })
defineEmits(['choose'])
const word = ref(''), includeOwn = ref(false), selected = ref(null), busy = ref(false)
const choices = ref([]), rows = ref([]), next = ref(''), message = ref('')
const opened = ref(false), learned = ref(false)
const textbookVersion = ref(null), grade = ref(null), term = ref(null)
const canAccumulate = computed(() => Boolean(props.outlineId || (textbookVersion.value && grade.value)))
const scope = computed(() => methodScope({
  outlineId: props.outlineId, chapterNodeId: props.chapterNodeId,
  textbookVersion: textbookVersion.value, grade: grade.value, term: term.value, learned: learned.value
}))
const canLookup = computed(() => Boolean(props.subject && (!props.chapterNodeId || props.outlineId)
  && (word.value.trim() || Object.keys(scope.value).length)))
const request = createRequestGeneration()
const active = m => m.status === 'ACTIVE' && m.reviewStatus === 'VERIFIED'
function clear() {
  request.invalidate()
  selected.value = null
  choices.value = rows.value = []
  next.value = message.value = ''
  busy.value = false
}
function onToggle(event) {
  opened.value = event.target.open
  if (!opened.value) clear()
}
watch(canAccumulate, allowed => { if (!allowed) learned.value = false }, { flush: 'sync' })
watch([word, includeOwn, scope, () => props.subject, () => props.canEdit], clear, { flush: 'sync' })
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
  if (!canLookup.value || busy.value) return
  clear()
  return load(async () => {
    const result = await lookupDefinitions(methodLookup(props.subject, word.value.trim(), props.canEdit, scope.value))
    return () => {
      choices.value = methodChoices(result, props.subject, Boolean(scope.value.scope))
      if (!result.length) message.value = '暂无匹配的解法，请调整教学范围或名称。'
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
      if (!rows.value.length) message.value = '该解法暂无可追溯的原题。'
    }
  })
}
</script>

<style scoped>
.trail { margin-block: 12px; padding: 10px 14px; border-radius: 6px; background: var(--el-fill-color-light); }
.trail summary { cursor: pointer; color: var(--el-color-primary); }
.controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 10px; }
.controls :deep(.el-select) { max-width: 160px; }
.placements { display: grid; gap: 6px; font-size: 14px; overflow-wrap: anywhere; }
.controls .el-input { max-width: 340px; }
.controls .el-button { margin: 0; max-width: 100%; white-space: normal; height: auto; }
.trail p, .trail ul { font-size: 14px; line-height: 1.65; overflow-wrap: anywhere; }
.trail ul { padding-left: 18px; }
</style>
