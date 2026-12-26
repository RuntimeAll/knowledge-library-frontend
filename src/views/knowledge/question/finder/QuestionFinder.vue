<template>
  <section class="finder" aria-label="口语找题">
    <header>
      <h2>口语找题</h2>
      <div>
        <el-button v-if="canAlias && !expired && !routeError" @click="aliasOpen = true">别名维护</el-button>
        <el-button @click="leave">返回题库</el-button>
      </div>
    </header>
    <el-alert v-if="expired" type="error" title="身份已变更，请重新进入题库。" :closable="false" />
    <el-alert v-else-if="routeError" type="warning" :title="routeError" :closable="false" />
    <template v-else>
      <part-reader v-if="detail" :row="detail" :query="request" :current="current" :picked="isPicked(detail)"
        @back="detail = null" @invalid="invalid = $event" @refresh="retry" @pick="save" />
      <template v-else>
        <method-trail :subject="form.subject" :can-edit="checkPermi(['knowledge:question:edit'])"
          :outline-id="route.query.outlineId" :chapter-node-id="route.query.outlineNodeId"
          :current="current" @choose="chooseMethod" />
        <form class="search" @submit.prevent="search()">
          <div class="scope">
            <enum-select v-model="form.subject" field="subject" aria-label="学科" clearable placeholder="学科" />
            <span>仅查已批准可用题</span>
            <el-tag v-if="form.method" closable @close="form.method = null">{{ form.method.name }}</el-tag>
            <span v-if="route.query.kpId">考点 #{{ route.query.kpId }}</span>
            <span v-if="route.query.outlineId">大纲 #{{ route.query.outlineId }}</span>
            <span v-if="route.query.outlineNodeId">章节 #{{ route.query.outlineNodeId }}</span>
          </div>
          <div class="box">
            <el-input v-model="form.text" aria-label="老师原话" placeholder="如 用圆规比长短，不要只问开口" clearable />
            <el-button type="primary" native-type="submit" :loading="busy">找题</el-button>
          </div>
          <details>
            <summary>补充参考题或别名范围</summary>
            <div class="reference">
              <label>参考题号<input v-model.trim="form.anchor.questionId" aria-label="参考题号"></label>
              <label>行版本<input v-model.trim="form.anchor.rowVersion" aria-label="行版本"></label>
              <label>内容修订<input v-model.trim="form.anchor.contentRevisionId" aria-label="内容修订"></label>
              <label>问键<input v-model.trim="form.anchor.partKey" aria-label="问键"></label>
              <label>别名范围<input v-model.trim="form.scopeKey" aria-label="别名范围" maxlength="160"></label>
            </div>
          </details>
        </form>
        <div v-if="picks.length" class="picked">
          <b>本页签已暂存 {{ picks.length }} 项</b> · 只保留题版引用，使用前需重新核实
          <div v-for="(item,i) in picks" :key="rowKey(item)">
            #{{ item.questionId }} · {{ item.partKey || '整题' }} · 行版 {{ item.rowVersion }}
            <span v-if="item.requiresPartKeys.length"> · 含前置 {{ item.requiresPartKeys.join('、') }}</span>
            <el-button type="primary" link @click="persist(picks.filter((_,j) => i !== j))">移除</el-button>
          </div>
        </div>
        <p v-if="notice" role="status">{{ notice }}</p>
        <p v-if="busy" role="status">正在按条件找题…</p>
        <div v-else-if="error" class="notice" role="alert">{{ error }} <el-button link type="primary" @click="retry">重试</el-button></div>
        <div v-else-if="reply" class="workspace">
          <aside data-testid="conditions">
            <h3>这次怎么找</h3>
            <p>优先只影响排序。逐项调整后重新找题。</p>
            <label v-for="c in reply.conditions" :key="c.key" class="rule">
              <span>{{ c.label }}<small>{{ c.origin }}</small></span>
              <small v-if="c.key === 'GRADE'">必须，修改请编辑原话中的年级</small>
              <select v-else :value="c.mode" :aria-label="'调整' + c.label" @change="change(c.key, $event.target.value)">
                <option value="must">必须</option><option value="exclude">排除</option>
                <option value="prefer">优先</option><option value="off">不限</option>
              </select>
            </label>
            <label class="rule">需要几道
              <input :value="reply.requested" type="number" min="1" max="30" aria-label="需要几道"
                @change="search({ ...adjust, limit: Number($event.target.value) })">
            </label>
          </aside>
          <section class="results" aria-label="找题结果" aria-live="polite">
            <div v-if="reply.clarification" class="notice">
              {{ reply.clarification }}
              <div v-if="reply.choices.length" class="choices">
                <el-button v-for="item in reply.choices" :key="item.key" @click="search({ ...adjust, aliasTarget: item.key })">
                  {{ item.label }}
                </el-button>
              </div>
            </div>
            <div v-for="(gap,i) in reply.gaps" :key="i" class="notice">{{ gap }}</div>
            <div v-if="reply.candidateSearchLimited" class="notice">候选已截断，以下仅是本次核对的范围。</div>
            <div v-if="invalid" class="notice">
              {{ invalid }} <el-button link type="primary" @click="retry">重新找题</el-button>
            </div>
            <template v-else-if="!reply.clarification">
              <div class="summary">
                <h3>符合 {{ reply.count }} 道 · 还缺 {{ reply.gap }} 道</h3>
                <small>同题多问只计一道</small>
              </div>
              <div v-if="!reply.count" class="notice">没有符合项。可先检查所求或章节，再自行调整限制。</div>
              <article v-for="row in reply.rows" :key="row.kind + rowKey(row)" :class="{ match: row.kind === 'results' }"
                :data-row="row.questionId + '-' + (row.partKey || 'whole')">
                <div class="identifier">
                  <el-tag :type="tags[row.kind]">{{ labels[row.kind] }}</el-tag>
                  #{{ row.questionId }} · {{ row.partKey || '整题' }}
                  <span v-if="row.contentRevisionId">修订 {{ row.contentRevisionId }}</span>
                  <span>{{ row.channels?.map(c => channels[c]).filter(Boolean).join(' · ') }}</span>
                </div>
                <h4>{{ row.title }}</h4>
                <p>{{ row.reason }}</p>
                <el-button v-if="row.kind === 'results'" type="primary" @click="detail = row">
                  {{ row.partKey ? '查看这一问' : '查看整题' }}
                </el-button>
              </article>
            </template>
          </section>
        </div>
        <p v-else>先说清要练什么。可补充必须满足、不要出现、最好具备的条件，以及需要几道题。查别名前先选择学科。</p>
      </template>
      <alias-maintenance v-if="canAlias" v-model="aliasOpen" :initial="form.subject || ''" :current="current" />
    </template>
  </section>
</template>
<script setup>
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getToken } from '@/utils/auth'
import useUserStore from '@/store/modules/user'
import { checkPermi } from '@/utils/permission'
import { createRequestGeneration } from '@/utils/request-generation'
import { findQuestions } from '@/api/knowledge/finder'
import MethodTrail from './MethodTrail.vue'
import EnumSelect from '../../components/EnumSelect.vue'
import { canMaintain } from './aliases'
import { buildQuery, normalize, pickKey, restorePicks, routeFilters, rowKey, withPick } from './contract'
const PartReader = defineAsyncComponent(() => import('./PartReader.vue'))
const AliasMaintenance = defineAsyncComponent(() => import('./AliasMaintenance.vue'))
const labels = { results: '符合', pending: '待核', near: '相近参考' }
const tags = { results: 'success', pending: 'warning', near: 'info' }
const channels = { STRUCTURED: '条件', VECTOR: '向量', FULLTEXT: '全文' }
const route = useRoute(), router = useRouter(), user = useUserStore()
const owner = String(user.id), initialPath = route.fullPath
const form = reactive({ method: null, text: '', subject: '', scopeKey: '', anchor: { questionId: '', rowVersion: '', contentRevisionId: '', partKey: '' } })
const expired = ref(false), routeError = ref(''), aliasOpen = ref(false)
const detail = ref(null), request = ref(null), reply = ref(null), adjust = ref({}), busy = ref(false)
const error = ref(''), invalid = ref(''), notice = ref(''), picks = ref([])
const requests = createRequestGeneration()
const canAlias = computed(() => ['KP', 'METHOD'].some(k => canMaintain(k, permission => checkPermi([permission]))))
let stored, mounted = true
function current() {
  if (!mounted || route.fullPath !== initialPath || expired.value) return false
  if (user.id && String(user.id) === owner && user.token && getToken() === user.token) return true
  expired.value = true
  reset()
  picks.value = []
  return false
}
watch(() => [user.id, user.token], current)
onMounted(() => {
  window.addEventListener('focus', current)
  if (!current()) return
  try { stored = pickKey(owner, routeFilters(route.query)) }
  catch (e) { routeError.value = e.message; return }
  try { picks.value = restorePicks(JSON.parse(sessionStorage.getItem(stored) || '[]')) }
  catch { notice.value = '当前页签的暂存记录未能恢复。' }
})
onBeforeUnmount(() => {
  mounted = false
  window.removeEventListener('focus', current)
  requests.invalidate()
})
function leave() {
  const query = { ...route.query }
  delete query.find
  router.push({ path: '/knowledge/question', query: routeError.value ? {} : query })
}
function reset() {
  requests.invalidate()
  busy.value = false
  detail.value = request.value = reply.value = null
  invalid.value = error.value = ''
  adjust.value = {}
}
watch(form, reset, { flush: 'sync' })
async function search(adjustment = {}) {
  if (!current()) return
  reset()
  const ticket = requests.start()
  adjust.value = adjustment
  busy.value = true
  try {
    const input = buildQuery(route.query, form, adjustment)
    const result = await findQuestions(input)
    if (!requests.current(ticket) || !current()) return
    reply.value = normalize(result)
    request.value = input
  } catch (e) {
    if (requests.current(ticket) && current()) error.value = e.message || '检索失败，请重试。'
  } finally {
    if (requests.current(ticket)) busy.value = false
  }
}
watch(() => form.subject, () => { form.method = null }, { flush: 'sync' })
function chooseMethod(method) {
  if (!current() || form.subject !== method.subject) return
  form.method = method
  search()
}
function retry() { search(adjust.value) }
function change(key, mode) {
  search({ ...adjust.value, overrides: { ...adjust.value.overrides, [key]: mode } })
}
function isPicked(row) {
  return picks.value.some(item => rowKey(item) === rowKey(row) && item.rowVersion === row.rowVersion && item.contentHash === row.readinessContentHash)
}
function persist(next) {
  if (!current()) return false
  try {
    sessionStorage.setItem(stored, JSON.stringify(next))
    picks.value = next
    notice.value = ''
    return true
  } catch {
    notice.value = '页签存储不可用，未更改暂存题单。'
    return false
  }
}
function save(item) {
  if (!current()) return
  try { persist(withPick(picks.value, item)) }
  catch (e) { notice.value = e.message }
  detail.value = null
}
</script>
<style scoped>
.finder { max-width: 1180px; margin: 0 auto; padding: 20px; color: #24394f; font-size: 14px; line-height: 1.45; overflow-wrap: anywhere; }
.finder header,.box,.scope,.rule,.summary,.identifier,.choices { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.scope { justify-content: flex-start; color: #53677c; font-size: 13px; }
.scope :deep(.el-select) { max-width: 130px; }
.reference { display: grid; grid-template-columns: repeat(auto-fit,minmax(120px,1fr)); gap: 10px; padding-top: 10px; }
.reference input { max-width: 100%; display: block; margin-top: 6px; }
summary { cursor: pointer; color: #265782; }
h2,h3,h4,p { margin: 0; }
h2 { font-size: 21px; }
h3,h4 { font-size: 16px; }
h4 { margin: 7px 0 4px; }
p { margin: 6px 0; color: #51667b; line-height: 1.55; }
header,.search,.summary,.notice,.picked { margin-bottom: 14px; }
aside,article,.search { padding: 17px; border-radius: 8px; background: #fff; border: 1px solid #dde6ef; }
.search { background: #f5f9fd; }
.box { margin: 11px 0; flex-wrap: nowrap; }
.box .el-input { flex: 1; min-width: 0; }
.box :deep(.el-input__wrapper),.box button { min-height: 40px; }
.choices,.identifier { justify-content: flex-start; }
.choices button { margin: 10px 0 0; max-width: 100%; white-space: normal; height: auto; }
select,input { color: #244263; background: white; border: 1px solid #bccbda; border-radius: 5px; padding: 6px 8px; }
.workspace { display: grid; grid-template-columns: minmax(238px, 28%) minmax(0, 1fr); gap: 20px; align-items: start; }
.desc,.identifier,small,.summary span { font-size: 13px; color: #53677c; }
.rule { margin-top: 12px; border-top: 1px solid #e8edf3; padding-top: 12px; }
.rule small { display: block; margin-top: 3px; }
.rule select,.rule input { width: 80px; }
aside .desc,.chooser,article button { margin-top: 10px; }
.results article { margin-bottom: 10px; }
.match { border-color: #acd8c7; background: #f7fcfa; }
.identifier > span:not(.el-tag):last-child { color: #176f54; }
.notice,.picked { color: #80440f; background: #fff6e6; padding: 12px; border-radius: 6px; }
.picked { background: #eaf5ff; color: #214e77; }
@media (max-width: 760px) {
  .finder { padding: 10px; }
  .workspace { grid-template-columns: minmax(0, 1fr); gap: 14px; }
  aside,.search,article { padding: 12px; }
  .rule { padding-top: 6px; margin-top: 6px; }
  .rule small { display: inline-block; margin-left: 8px; }
  .choices { gap: 7px; }
}
</style>
