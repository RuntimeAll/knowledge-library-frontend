<template>
  <section class="intake live-intake" aria-label="按题位续做">
    <header class="heading">
      <div>
        <div class="context">{{ title || '资料库' }} · {{ sourceMode ? '原件核对' : '题库' }}</div>
        <h2>按题位续做</h2>
      </div>
      <el-button @click="router.push({path: route.path})">返回{{ sourceMode ? '来源资料' : '题库' }}</el-button>
    </header>
    <form class="picker" @submit.prevent="openPaper">
      <el-input v-model.trim="paper" placeholder="原卷编号" aria-label="原卷编号" />
      <el-input v-model.trim="version" placeholder="结构版本" aria-label="结构版本" />
      <el-button native-type="submit" type="primary" :disabled="!decimal(paper) || !decimal(version)">读取卷版</el-button>
    </form>
    <p class="note">卷版用于定位。选用前另核当前题面、版本和使用资格。</p>
    <div v-if="rows.length" class="layout">
      <aside>
        <div class="rail-title"><b>原卷题位</b><span>{{ filtered.length }} / {{ rows.length }}</span></div>
        <el-input v-model="query" placeholder="输入第几题或题库编号" clearable aria-label="筛选题位" />
        <div class="rail-items">
          <button v-for="r in filtered" :key="r.slotId" type="button" class="slot"
                  :class="{current: row?.slotId === r.slotId}" :aria-pressed="row?.slotId === r.slotId" @click="go(r)">
            <span class="slot-top"><strong>第 {{ r.number }} 题位</strong>
              <span v-if="count(r)" class="done">暂存 {{ count(r) }} 项</span></span>
            <small>题库 #{{ r.questionId }}</small>
          </button>
          <p v-if="!filtered.length" class="note">没有符合条件的题位</p>
        </div>
      </aside>
      <main v-loading="busy">
        <div v-if="row" class="row-title">
          <h3>第 {{ row.number }} 题位 <span>#{{ row.questionId }}</span></h3>
          <el-button v-if="canSource && binding" link type="primary" @click="go(row, part, !sourceMode, binding)">
            {{ sourceMode ? '返回本题' : '核对原件' }}
          </el-button>
        </div>
        <p v-if="missing || mediaFailed" role="alert" class="alert">{{ missing || "原件或题图读取失败，当前题位暂不能加入。" }}
          <el-button @click="load">重试本项</el-button>
        </p>
        <template v-if="binding && scope">
          <div class="section-title">选择范围 · 当前行版 {{ binding.rowVersion }} · {{ binding.contentRevisionId ? '内容修订 ' + binding.contentRevisionId : '无内容修订，仅整题' }}</div>
          <el-radio-group :model-value="part" aria-label="选用范围" @change="v => go(row, v, sourceMode, binding)">
            <el-radio-button value="">整题</el-radio-button>
            <el-radio-button v-for="(key,i) in scope.partKeys" :key="key" :value="key">第 {{ i+1 }} 问</el-radio-button>
          </el-radio-group>
          <article class="paper">
            <html-preview v-if="scope.stemHtml" :html="scope.stemHtml" @preview-state="media.stem=$event" adaptive />
            <html-preview v-if="part" :html="scope.partHtml" @preview-state="media.part=$event" adaptive />
          </article>
          <source-files-preview v-if="sourceMode && files.length" :key="row.slotId" :asset-ids="files" @preview-state="media.source=$event" heading="原件与附件" />
          <p v-if="part" class="note">共用材料随题保留。若本问需要前问结论，请先核对原文和前置材料。</p>
          <footer>
            <small>仅在本人当前页签暂存，提交前按原题位再次核验。</small>
            <el-button type="primary" :disabled="busy || !!missing || !mediaReady || already" @click="add">
              {{ already ? '已在本次题单' : '加入本次题单' }}
            </el-button>
          </footer>
        </template>
        <p v-if="!busy && !row && !missing" class="note">请从左侧选择原卷题位。</p>
      </main>
    </div>
    <el-alert v-else-if="missing" type="warning" :closable="false" :title="missing" />
    <p v-else-if="busy" role="status">正在核对卷版…</p>
    <section v-if="rows.length" class="basket">
      <div class="row-title"><h3>本次题单 <span>暂存待核 · {{ picks.length }} 项</span></h3>
        <el-button v-if="picks.length" text @click="clear">清空本次选择</el-button></div>
      <p v-if="!picks.length" class="note">选题后可在这里回到原题位和小问。</p>
      <div v-for="(pick,i) in picks" :key="JSON.stringify(pick)" class="picked">
        <el-button link type="primary" @click="resume(pick)">{{ stale(pick) ? "版本待重选 · " : "" }}第 {{ find(pick)?.number }} 题位 · {{ pick.itemLocator.partKey || '整题' }} · #{{ pick.questionId }} · 行版 {{ pick.rowVersion }}</el-button>
        <el-button text @click="remove(i)">移除</el-button>
      </div>
      <p v-if="notice" role="status">{{ notice }}</p>
    </section>
  </section>
</template>
<script setup>
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessageBox } from 'element-plus'
import { getCompositionVersion, readPaperSource, readQuestionScope } from '@/api/knowledge/material'
import { getToken } from '@/utils/auth'
import { checkPermi } from '@/utils/permission'
import useUserStore from '@/store/modules/user'
import { createRequestGeneration } from '@/utils/request-generation'
import { decimal, rowsOf, selection, originalFiles, isSameVersion } from './intake-scope.js'
import HtmlPreview from './HtmlPreview.vue'
import SourceFilesPreview from '../source/SourceFilesPreview.vue'

const route = useRoute(), router = useRouter(), user = useUserStore()
const sourceMode = computed(() => route.path === '/knowledge/source')
const canSource = computed(() => ['source:query','source:list','asset:query'].every(x => checkPermi(['knowledge:' + x])))
const paper = ref(''), version = ref(''), title = ref(''), query = ref('')
const rows = ref([]), row = ref(null), picks = ref([]), files = ref([])
const binding = ref(null), scope = ref(null), part = ref(''), missing = ref(''), notice = ref(''), busy = ref(false)
const filtered = computed(() => rows.value.filter(r => [String(r.number),r.questionId].some(x => x.includes(query.value.trim()))))
const requests = createRequestGeneration()
const media = ref({})
const mediaFailed = computed(() => Object.values(media.value).includes('failed'))
const mediaReady = computed(() => (!scope.value?.stemHtml || media.value.stem === 'ready')
  && (!part.value || media.value.part === 'ready')
  && (!sourceMode.value || media.value.source === 'ready'))
const sessionOwner = String(user.id)
function sameUser() {
  if (user.id && String(user.id) === sessionOwner && user.token && getToken() === user.token) return true
  requests.invalidate()
  loaded = title.value = ''
  busy.value = false
  row.value = binding.value = scope.value = null
  rows.value = picks.value = files.value = []
  missing.value = '登录身份已变化，请刷新后重新核对。'
  return false
}
function stale(pick) {
  return find(pick) === row.value && !!binding.value && !isSameVersion(pick,binding.value)
}
function samePosition(p) {
  return find(p) === row.value && (p.itemLocator.partKey || '') === part.value
}
const find = pick => rows.value.find(r => r.slotId === pick?.itemLocator?.sourceSlot?.slotId && r.questionId === pick.questionId)
const count = r => picks.value.filter(p => find(p) === r).length
const already = computed(() => binding.value && picks.value.some(p => find(p) === row.value
  && (p.itemLocator.partKey || '') === part.value && isSameVersion(p,binding.value)))
const storage = computed(() => JSON.stringify(['intake-v1',user.id,route.query.paper,route.query.edition]))
let loaded = ''
function openPaper() {
  if (decimal(paper.value) && decimal(version.value)) {
    const target = { path: route.path, query: { intake:'1', paper:paper.value, edition:version.value } }
    if (router.resolve(target).fullPath === route.fullPath) load()
    else router.push(target)
  }
}
function go(r, key='', original=sourceMode.value, expected=null) {
  const query = { intake:'1', paper:r.materialId, edition:String(r.structureVersion), slot:r.slotId }
  if (key) query.part = key
  if (expected) {
    query.v = expected.rowVersion
    query.hash = expected.contentHash
    if (expected.contentRevisionId) query.rev = expected.contentRevisionId
  }
  const target = {path:original ? '/knowledge/source':'/knowledge/question', query}
  if (router.resolve(target).fullPath === route.fullPath) load()
  else router.replace(target)
}
function resume(pick) {
  const r = find(pick)
  if (r) go(r, pick.itemLocator.partKey, sourceMode.value, pick)
}
function restore() {
  try {
    const raw = JSON.parse(sessionStorage.getItem(storage.value) || '[]')
    picks.value = raw.filter(p => {
      const r = find(p)
      return r && p.itemLocator.sourceSlot.materialId === r.materialId
        && p.itemLocator.sourceSlot.structureVersion === r.structureVersion
        && decimal(p.rowVersion,0) && /^[a-f0-9]{64}$/.test(p.contentHash)
        && (p.itemLocator.partKey == null || (decimal(p.contentRevisionId) && /^[\w.-]{1,64}$/.test(p.itemLocator.partKey)))
    })
  } catch { picks.value = [] }
}
function save(next) {
  if (!sameUser()) return
  try {
    sessionStorage.setItem(storage.value,JSON.stringify(next))
    picks.value = next
    notice.value = ''
  } catch { notice.value = '页签存储不可用，本次变动未保存。' }
}
function add() {
  if (!sameUser() || busy.value || missing.value || !mediaReady.value || !binding.value || already.value) return
  if (picks.value.some(samePosition)) {
    notice.value = '此位置已有不同版本，请先核对并移除旧项。'
    return
  }
  save([...picks.value,binding.value])
}
function remove(i) { save(picks.value.filter((_,index) => index !== i)) }
async function clear() {
  const owner = storage.value
  try { await ElMessageBox.confirm('只移除此卷在当前页签的选择，保留原卷。','清空本次题单') }
  catch { return }
  if (storage.value === owner) save([])
}

async function load() {
  const ticket = requests.start(), current = () => requests.current(ticket) && sameUser()
  const q = route.query
  busy.value = false
  binding.value = scope.value = row.value = null
  missing.value = notice.value = ''
  files.value = []
  media.value = {}
  if (loaded !== storage.value) {
    loaded = ''
    picks.value = rows.value = []
    title.value = query.value = ''
  }
  if (!sameUser() || q.intake !== '1') return
  if (Object.entries(q).some(([k,v]) => !['intake','paper','edition','slot','part','v','rev','hash'].includes(k)
      || typeof v !== 'string' || !v.trim()) || ((!q.slot || !q.paper || !q.edition) && (q.part || q.v || q.rev || q.hash))) {
    missing.value = '题位参数缺失或无法识别，未改选整题。'
    return
  }
  if (!q.paper && !q.edition && !q.slot && !q.part) return
  paper.value = q.paper
  version.value = q.edition
  if (!decimal(q.paper) || !decimal(q.edition) || (sourceMode.value && !canSource.value)) {
    missing.value = '请核对原卷编号、版本及当前账号权限。'
    return
  }
  busy.value = true
  try {
    if (!loaded) {
      const {data} = await getCompositionVersion(q.paper, q.edition)
      if (!current()) return
      rows.value = rowsOf(data,q.paper,q.edition)
      title.value = data.title
      loaded = storage.value
      restore()
    }
    if (!rows.value.length) { missing.value = '本版没有题位。'; return }
    if (q.slot == null && q.part == null) return
    const r = rows.value.find(item => item.slotId === q.slot)
    if (!r || (q.part != null && (typeof q.part !== 'string' || !/^[\w.-]{1,64}$/.test(q.part)))) {
      missing.value = '本卷未找到指定题位或小问，请重新核对。'
      return
    }
    row.value = r
    part.value = q.part || ''
    const expected = q.v != null || q.rev != null || q.hash != null
    const params = { slotId:r.slotId,questionId:r.questionId }
    if (expected) {
      if (!decimal(q.v,0) || typeof q.hash !== 'string' || !/^[a-f0-9]{64}$/.test(q.hash)
        || (q.rev != null && !decimal(q.rev))) throw Error()
      Object.assign(params,{rowVersion:q.v,contentHash:q.hash,contentRevisionId:q.rev})
    }
    if (q.part) params.partKey = q.part
    const {data} = await readQuestionScope(q.paper,q.edition,params)
    if (!current()) return
    const value = selection(r,part.value,data)
    if (!value || (expected && !isSameVersion(value,{questionId:r.questionId,rowVersion:q.v,contentRevisionId:q.rev,contentHash:q.hash}))) {
      missing.value = '已定位题位。题版、使用资格或小问待核，未改选其他题。'
      return
    }
    scope.value = data
    binding.value = value
    if (sourceMode.value) {
      try {
        const origin = await readPaperSource(q.paper,q.edition)
        if (current()) files.value = originalFiles(origin.data,r,value)
      } catch {
        if (current()) missing.value = '原件或出处不能唯一核对，请补齐后重试本项。'
      }
    }
  } catch {
    if (current()) missing.value = '无法读取指定版本，请核对权限、题位及服务状态。'
  } finally {
    if (current()) busy.value = false
  }
}
watch(() => [route.fullPath,user.id,user.token],load,{immediate:true})
window.addEventListener('focus',sameUser)
document.addEventListener('visibilitychange',sameUser)
onBeforeUnmount(() => {
  requests.invalidate()
  window.removeEventListener('focus',sameUser)
  document.removeEventListener('visibilitychange',sameUser)
})
</script>
<style scoped>
.intake { max-width: 1160px; margin: 0 auto; padding: 24px; color: var(--el-text-color-primary); font-size: 14px; line-height: 1.65; }
.heading, .controls, .row-title, footer, .rail-title, .slot-top, .picked, .alert { display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; }
h2,h3,p { margin:0; }
h2 { font-size:24px; margin-top:4px; display:flex; gap:14px; align-items:center; }
h3 { font-size:18px; }
.context, small, .note, .empty, h3 span, .paper label, .pages label, .facts span { font-size:13px; font-weight:400; color:var(--el-text-color-secondary); }
h3 span { margin-left:10px; }
.layout { display:grid; grid-template-columns: 280px minmax(0,1fr); gap:18px; margin:18px 0; }
aside, main, .basket { background:var(--el-bg-color); border:1px solid var(--el-border-color-light); border-radius:9px; min-width:0; padding:20px; }
.rail-title { margin-bottom:12px; }
.slot { display:block; padding:14px; border:1px solid var(--el-border-color-lighter); border-radius:7px; width:100%; text-align:left; cursor:pointer; background:var(--el-bg-color); color:inherit; line-height:1.8; font-size:14px; margin-top:10px; }
.slot-top span {font-size:12px; color:var(--el-text-color-secondary);}
.slot strong { font-size:15px; }
.slot:hover, .slot.current { border-color: var(--el-color-primary); }
.slot.current { background:var(--el-color-primary-light-9); }
.slot.current strong {color:var(--el-color-primary-dark-2);}
.slot small { display:block; }
.note, .nodata { margin-top:18px; }
main { padding:24px 26px; }
.section-title { margin:16px 0 8px; font-size:13px; color:var(--el-text-color-regular); }
.paper,.pages article { background:var(--el-fill-color-lighter); margin:18px 0; padding:16px 20px; border-radius:6px; }
article p { font-size:16px; line-height:1.85; margin:5px 0; }
.focus { color:var(--el-color-primary-dark-2); font-weight:600; }
.questions { margin-top:10px; border-top:1px solid var(--el-border-color-light); padding-top:5px; }
.facts>div { display:flex; gap:12px; margin:6px 0; }
.facts span { width:90px; flex-shrink:0; }
.facts strong { font-weight:400; }
footer { margin-top:18px; padding-top:16px; border-top:1px solid var(--el-border-color-lighter); }
.alert { padding:14px; margin-top:14px; background:var(--el-color-warning-light-9); border-radius:6px; }
.issue,.slot .issue { color:#a85a0c; }
.done,.slot .done { color:#187658; }
.message { margin-top:12px; }
.picked { padding:7px 0; }
@media(max-width: 860px){
 .intake {padding:12px;} .layout { grid-template-columns:1fr; gap:12px; }
 .rail-items { display:flex; gap:8px; flex-wrap:wrap; } .slot { flex:1 0 132px; padding:10px; }
 aside, main, .basket { padding:14px; } .facts span {width:76px;}
}
.picker { display:flex; gap:12px; margin-top:18px; flex-wrap:wrap; }
.picker .el-input { max-width:180px; }
.rail-items { max-height:560px; overflow:auto; }
.layout { align-items:start; }
main { min-height:220px; }
.paper { overflow:auto; }
</style>
