<template>
  <el-drawer v-model="open" append-to-body destroy-on-close title="核对修订" size="min(900px,100vw)"
    class="question-revision" :close-on-click-modal="!saving" :close-on-press-escape="!saving" :show-close="!saving"
    @close="close" @closed="emit('close')">
    <section class="reader" data-testid="revision-review" aria-label="核对修订">
      <header class="row">
        <h2>题目 #{{ question.id }}</h2>
        <span>行版 {{ question.rowVersion }} · {{ question.contentRevisionId ? '修订 ' + question.contentRevisionId : '内容修订待核' }}</span>
        <button :disabled="saving || loading" @click="load">重新读取本问</button>
      </header>
      <div v-if="parts.length" class="row">
        <button data-part="" :aria-pressed="!part" :disabled="saving" @click="pick('')">整题</button>
        <button v-for="p in parts" :key="p.key" :data-part="p.key" :disabled="saving" :aria-pressed="part === p.key"
          @click="pick(p.key)">第 {{ p.key }} 问</button>
      </div>
      <div v-if="prior.length" class="row">
        <span>需要哪些前置小问</span>
        <label v-for="p in prior" :key="p.key"><input v-model="required" type="checkbox" :data-prereq="p.key"
          :disabled="saving" :value="p.key" @change="load">第 {{ p.key }} 问</label>
      </div>
      <details v-if="pin" class="prompt">
        <summary>查看题面和本问材料</summary>
        <template v-if="questionText">
          <h3 v-if="part">共用题干</h3>
          <question-v2-detail :record="questionText" />
          <section v-for="{ item, number } in scopedParts" :key="item.key" class="question-part">
            <h4>第 {{ number }} 小问 · {{ item.key }}</h4>
            <html-preview v-if="item.stemHtml" :html="item.stemHtml" adaptive />
            <p v-else>{{ item.stem }}</p>
            <question-v2-options :options="item.options" />
          </section>
        </template>
        <html-preview v-else-if="question.stemHtml" :html="question.stemHtml" adaptive />
        <p v-else>{{ question.stemText || '当前题面待核。' }}</p>
      </details>
      <p v-if="error" class="warning" role="alert">{{ error }}</p>
      <p v-if="notice" class="confirmed" role="status">{{ notice }}</p>
      <p v-if="loading">正在核对本问依据…</p>

      <section v-if="evidence && fresh" class="evidence" aria-label="本问证据">
        <h3>{{ part ? '第 ' + part + ' 问' : '整题' }} · 核验依据</h3>
        <p v-if="draft" class="warning">本人草稿仅保存待核解答。题目正式可用后，解答仍需独立复核。</p>
        <p v-if="evidence.status === 'EMPTY'">本问暂无解答记录。</p>
        <p v-else-if="evidence.gaps.length || evidence.status === 'INCOMPLETE'" class="warning">
          {{ reasons(evidence.gaps) || '本次未查全，待核。' }}
        </p>
        <div v-if="evidence.rows.length" class="contrast">
          <article v-for="row in evidence.rows" :key="row.solutionId" :data-solution="row.solutionId">
            <b>解答第 {{ row.solutionVersion }} 版 · {{ labels[row.reviewStatus] }}</b>
            <strong>{{ row.conclusion }}</strong>
            <ol><li v-for="s in row.steps" :key="s.key">{{ s.text }}</li></ol>
            <p v-for="m in row.methods" :key="m.seq">{{ m.role === 'MAIN' ? '主法' : '辅助' }} · {{ m.name || '方法已失效' }} · 定义第 {{ m.definitionVersion }} 版 · 步骤 {{ m.stepRef }}</p>
            <p class="note">求解依据&emsp;{{ row.evidenceRef || '待核' }}</p>
            <p v-if="row.reviewRef" class="note">复核依据&emsp;{{ row.reviewRef }}</p>
            <p :class="!draft && row.strictEligible ? 'confirmed' : 'warning'">{{ !draft && row.strictEligible ? '可按本问讲法匹配' : reasons(row.gaps) || '当前不可按讲法匹配' }}</p>
            <button v-if="canReview(row) && activeReview !== row" :disabled="saving" @click="begin(row)">
              {{ row.reviewStatus === 'VERIFIED' ? '撤回复核' : '独立复核' }}
            </button>
            <form v-if="activeReview === row && canReview(row)" @submit.prevent="review(row)">
              <label>复核决定
                <select v-model="decision" aria-label="复核决定" :disabled="saving">
                  <option v-for="o in allowedDecisions(row)" :key="o" :value="o">{{ outcomes[o] }}</option>
                </select>
              </label>
              <label>复核依据<input v-model.trim="basis" aria-label="复核依据" maxlength="160" :disabled="saving" required></label>
              <p class="note">请使用独立复核的记录，不可自审。撤回不自动沿用旧版。</p>
              <button :disabled="saving || !basis || basis === row.evidenceRef" type="submit">提交复核</button>
              <button :disabled="saving" type="button" @click="activeReview = null">取消</button>
            </form>
          </article>
        </div>
      </section>
      <section v-if="pin" class="change">
        <label><strong>改动目的</strong>
          <select v-model="purpose" aria-label="改动目的" :disabled="saving">
            <option value="correction">纠正原错</option><option value="new">换条件再练</option>
            <option value="solution">补一种讲法</option><option value="layout">只改排版</option>
          </select>
        </label>
        <span>{{ reasonsFor[purpose] }}</span>
      </section>
      <template v-if="purpose === 'solution' && pin">
        <solution-editor v-if="canEdit" :key="part" :pin="pin" :rows="evidence.rows" :subject="question.subject"
          :busy="saving" @submit="write" />
        <p v-else class="note">当前无法维护本问解答，请核对题版、资格和维护权限。</p>
      </template>

      <section v-if="pin" class="impact" aria-label="查影响">
        <h3>查影响</h3>
        <p class="note">按类别查直接引用。查询不会退回题目或替换历史文件。</p>
        <div class="row">
          <button v-for="(name,k) in categories" :key="k" :data-impact="k" :disabled="saving || loading"
            :aria-pressed="kind === k" @click="trace(k)">{{ name }}</button>
        </div>
        <div data-testid="impact-result" class="output" role="status">
          <p v-if="tracing">正在查询…</p>
          <p v-else-if="impactError" class="warning">{{ impactError }}</p>
          <p v-else-if="!impact">尚未查询，请选择一类。</p>
          <p v-else-if="impact.status === 'FORBIDDEN'">无权限查看本类记录，影响待核。</p>
          <template v-else>
            <p v-if="impact.child">子题 #{{ impact.child }} 的直接成品关联，单独核对。</p>
            <p v-if="impact.status === 'EMPTY'">本范围查无直接引用。后代需另查子题。</p>
            <p v-if="impact.status === 'INCOMPLETE' || impact.gaps.length" class="warning">{{ reasons(impact.gaps) || '历史依据不足，仍有待核项。' }}</p>
            <div v-for="(item,index) in impact.rows" :key="index" class="impact-row">
              <b>{{ categories[kind] }} #{{ item.objectId }}</b>
              <span v-if="item.versionId"> · 第 {{ item.versionId }} 版</span>
              <span v-if="item.position"> · 第 {{ item.position }} {{ kind === 'PAPER' ? '题位' : '处' }}</span>
              <span v-if="item.slotId"> · {{ item.slotId }}</span>
              <p v-if="item.locator">{{ item.locator }}</p>
              <p>{{ impacts[item.status] }} · {{ item.reason }}</p>
              <button v-if="kind === 'CHILD'" :disabled="saving" @click="trace('PRODUCT',1,item.objectId)">查子题成品</button>
            </div>
            <div v-if="impact.page > 1 || impact.more" class="row">
              <button :disabled="impact.page === 1" @click="trace(kind,impact.page - 1,impact.child)">上一页</button>
              <span>第 {{ impact.page }} 页</span>
              <button :disabled="!impact.more" @click="trace(kind,impact.page + 1,impact.child)">下一页</button>
            </div>
          </template>
        </div>
      </section>
      <footer class="exit"><el-button :disabled="saving" @click="close">返回原题</el-button></footer>
    </section>
  </el-drawer>
</template>

<script setup>
import { ref, computed, watch, onBeforeUnmount, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import useUserStore from '@/store/modules/user'
import { checkPermi } from '@/utils/permission'
import { createRequestGeneration } from '@/utils/request-generation'
import { getRecord } from '@/api/knowledge'
import { getQuestionReadiness } from '@/api/knowledge/review'
import { getSolutions, getImpact, saveSolution, reviewSolution } from '@/api/knowledge/revision'
import { categories, labels, impacts, failure, need, reasons, partsOf, numberedParts, pinFor, mayReadDraft, readSolutions, readImpact } from './contract'
import { allowedDecisions, reviewBody, verifyWrite, verifyAfter, outcomes } from './maintenance'
import SolutionEditor from './SolutionEditor.vue'
import QuestionV2Options from '../../components/QuestionV2Options.vue'
import QuestionV2Detail from '../../components/QuestionV2Detail.vue'
import HtmlPreview from '../../components/HtmlPreview.vue'

const props = defineProps({ question:{ type:Object, required:true } })
const emit = defineEmits(['close'])
const route = useRoute(), user = useUserStore()
const open = ref(true), part = ref(''), required = ref([]), purpose = ref('correction')
const pin = ref(null), parts = ref([]), evidence = ref(null), fresh = ref(false), loading = ref(false)
const kind = ref(''), impact = ref(null), impactError = ref(''), tracing = ref(false)
const error = ref(''), notice = ref(''), saving = ref(false), activeReview = ref(null), basis = ref(''), decision = ref('')
const access = name => checkPermi(['knowledge:question:' + name])
const requests = createRequestGeneration(), downstream = createRequestGeneration()
const identity = () => [route.fullPath, user.id,user.name, user.permissions?.join(','), props.question.id,
  props.question.rowVersion,props.question.contentRevisionId,props.question.contentHash,props.question.status,props.question.createBy]
const initial = JSON.stringify(identity())
const current = () => open.value && access('query') && JSON.stringify(identity()) === initial
const available = computed(() => fresh.value && current() && !loading.value && !saving.value)
const prior = computed(() => part.value ? parts.value.slice(0,parts.value.findIndex(p => p.key === part.value)) : [])
const questionText = computed(() => props.question.questionV2 && ({ ...props.question.questionV2,
  items: part.value ? [] : parts.value }))
const scopedParts = computed(() => numberedParts(parts.value,part.value,required.value))
const canEdit = computed(() => access('edit') && evidence.value?.canEdit && fresh.value)
const draft = computed(() => props.question.status === 'DRAFT')
const canReview = row => !draft.value && access('approve') && fresh.value && allowedDecisions(row).length > 0
const reasonsFor = {
  correction:'修订原题，保留题号。核对原件和本问依据，修订后重新查重、验算、复核。',
  new:'换条件或目标时另立新题。先核母题版本和问键，再走出题器。',
  solution:'只补本问解答。独立路径另计，原思路改写增加版本。保存后由他人复核。',
  layout:'请在原成品或模板中调整，保留旧文件和题目版本。'
}
function resetImpact() {
  downstream.invalidate()
  kind.value = impactError.value = ''
  impact.value = null
  tracing.value = false
}
function close() {
  open.value = false
  requests.invalidate()
  resetImpact()
}
watch(identity,close)
onBeforeUnmount(close)
onMounted(() => load())
function pick(key) {
  if (saving.value || !current()) return
  part.value = key
  required.value = [...(parts.value.find(p => p.key === key)?.requiresPartKeys || [])]
  load()
}
async function load() {
  if (!current() || saving.value) return
  const ticket = requests.start()
  loading.value = true
  fresh.value = false
  activeReview.value = pin.value = evidence.value = null
  error.value = notice.value = ''
  resetImpact()
  try {
    const q = props.question
    parts.value = partsOf(q)
    const ready = (await getQuestionReadiness(q.id)).data
    if (!requests.current(ticket) || !current()) return
    const checked = pinFor(q,ready,part.value,required.value)
    pin.value = checked
    const ownDraft = mayReadDraft(q,user.name,access('edit'))
    if (ownDraft && !part.value && (q.unitKind === 'GROUP' || parts.value.length)) {
      error.value = '题组草稿请先选择要核对的小问。'
      return
    }
    if (!ownDraft && (ready.eligible !== true || ready.status !== 'READY')) {
      error.value = '当前题版暂无正式使用资格。仅可查询已有引用。'
      return
    }
    const data = await getSolutions(checked)
    if (!requests.current(ticket) || !current()) return
    const result = readSolutions(data,checked)
    evidence.value = result
    fresh.value = result.status !== 'FORBIDDEN'
    if (!fresh.value) error.value = '无权限查看本问解答。'
  } catch (e) {
    if (requests.current(ticket) && current()) {
      error.value = failure(e)
      if (e?.code === 403 || e?.revisionError) pin.value = null
    }
  } finally { if (requests.current(ticket)) loading.value = false }
}
async function trace(category, page = 1, child = '') {
  if (!pin.value || !current() || saving.value || loading.value) return
  const ticket = downstream.start()
  const ok = () => downstream.current(ticket) && current()
  kind.value = category
  impact.value = null
  tracing.value = true
  impactError.value = ''
  try {
    let focus = pin.value
    if (child) {
      const q = (await getRecord('question', child, { includeRecord:true })).data
      if (!ok()) return
      need(String(q?.id) === child, '子题标识不一致，请重新查询。')
      const ready = (await getQuestionReadiness(child)).data
      if (!ok()) return
      focus = pinFor(q,ready,'',[])
    }
    const data = await getImpact(focus,category,page)
    if (!ok()) return
    impact.value = { ...readImpact(data,focus,category,page), child }
  } catch (e) {
    if (!ok()) return
    impactError.value = failure(e)
    if (!child && e?.code === 409) { fresh.value = false; error.value = failure(e) }
  } finally { if (ok()) tracing.value = false }
}
function begin(row) {
  if (!canReview(row) || !available.value) return
  activeReview.value = row
  decision.value = allowedDecisions(row)[0]
  basis.value = ''
  error.value = notice.value = ''
}
function review(row) {
  if (activeReview.value?.solutionId !== row.solutionId || !available.value || !canReview(row)) return
  try { write(reviewBody(pin.value,row,decision.value,basis.value),row) }
  catch (e) { error.value = failure(e) }
}
async function write(body, original) {
  if (!available.value || (original ? !canReview(original) : !canEdit.value) || pin.value !== body.pin) return
  const ticket = requests.start(), ok = () => requests.current(ticket) && current()
  saving.value = true
  notice.value = error.value = ''
  resetImpact()
  try {
    const result = original ? await reviewSolution(original.solutionId,body) : await saveSolution(body)
    if (!ok()) return
    const receipt = verifyWrite(result,body,original)
    const data = await getSolutions(body.pin)
    if (!ok()) return
    const back = readSolutions(data,body.pin)
    verifyAfter(back.rows,receipt)
    evidence.value = back
    activeReview.value = null
    purpose.value = 'correction'
    notice.value = (result.reused ? '已复用原回执' : original ? '复核已提交' : '已保存待核') + '，已重读本问第 ' + receipt.solutionVersion + ' 版解答。'
  } catch (e) {
    if (!ok()) return
    fresh.value = false
    activeReview.value = evidence.value = null
    error.value = e?.confirmed && [400,403,409].includes(e.code)
      ? '操作未获通过。' + failure(e)
      : '操作结果待确认。请先重新读取本问，核对原回执，不要重复提交。'
  } finally { if (ok()) saving.value = false }
}
</script>

<style scoped>
.question-part p { white-space:pre-wrap; overflow-wrap:anywhere }
.reader { --brand: #126458; --edge: #dce4eb; color: #293d50; font-size: 15px; line-height: 1.65; overflow-wrap: anywhere }
.row, label, .change { display:flex; align-items:center; flex-wrap:wrap; gap:10px }
h2, h3 { margin:0; color:#15304a; font-size:21px }
h3 { font-size:16px; margin-right:auto }
p { margin:6px 0 12px }
select, input, button { box-sizing:border-box; min-width:0; color:#243f59; background:#fff; font:inherit; font-size:14px; border:1px solid #bdcad6; padding:7px 11px; border-radius:6px; max-width:100%; cursor:pointer }
button[aria-pressed=true] { color:white; background:var(--brand); border-color:var(--brand) }
input[type="checkbox"] { width:16px; height:16px }
button:disabled { opacity:.5; cursor:default }
label { font-size:14px }
.evidence { margin-top:16px; border:1px solid var(--edge); padding:15px 18px; border-radius:8px }
.ok, .problem { font-weight:600; margin:9px 0 }
.ok, .confirmed { color:var(--brand) }
.problem, .warning { color:#a5451a }
.contrast { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px }
.contrast > article { background:#f3f7fa; padding:12px; border-radius:6px; font-size:14px }
.contrast strong { display:block; font-size:17px; color:#1b415d; margin:3px 0 }
.note { font-size:14px; color:#526779; margin:8px 0 }
.change { padding:19px 0; border-bottom:1px solid var(--edge); font-size:14px }
.change span { flex:1 1 290px }
.impact { margin-top:16px }
.output { margin-top:10px; background:#f5f8fb; border-radius:5px; padding:10px 13px; font-size:14px }
.output ul { padding-left:20px; margin:6px 0 }
.exit { text-align:right; margin-top:16px }
.row { margin-bottom:10px }
header span { margin-right:auto }
label { gap:6px }
summary { color:#155f80; cursor:pointer }
article ol { padding-left:20px }
article p, .impact-row p { margin:4px 0 }
.impact-row { padding:10px 0 }
.impact-row + .impact-row { border-top:1px solid var(--edge) }
form label { margin-bottom:6px }
form button { margin:0 6px 6px 0 }
.prompt { margin:14px 0 }
@media(max-width:560px) {
  .contrast { grid-template-columns:1fr }
  .evidence { padding:12px }
  .row { gap:7px }
  button { padding:6px 9px }
  }
</style>
<style>
.question-revision .el-drawer__header { margin-bottom:0; padding-bottom:14px; border-bottom:1px solid #dce4eb; color:#15304a }
.question-revision .el-drawer__title { font-weight:600 }
</style>
