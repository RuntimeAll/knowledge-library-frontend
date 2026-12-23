<template>
  <section v-if="canPlan" class="planner" data-testid="specialty-plan">
    <el-button type="primary" plain :aria-expanded="shown" @click="toggle">{{ shown ? '收起选题' : '按卷选题' }}</el-button>
    <div v-if="shown" class="content">
      <b>计算打卡 · 卷 #{{ structure.compositionId }} · 结构第 {{ structure.structureVersion }} 版</b>
      <p>模板 #40 · 版本记录 #70 · 自用合卷，制作端核准后另页红答。</p>
      <p v-if="problem" role="alert" class="warn">{{ problem }}</p>
      <button v-if="!source && !busy" @click="start">重读本版</button>
      <div v-if="source">
        <p>来源 #{{ source.sourceId }} · {{ source.title }}</p>
        <form class="line" @submit.prevent="byNumber">
          <input v-model="numbers" aria-label="按原题号" placeholder="按原题号，如 11,13,17" :disabled="busy">
          <button :disabled="busy || !numbers.trim()">按号选择</button>
          <button type="button" :disabled="busy || !first.length" @click="change(first)">恢复初选</button>
          <button type="button" :disabled="busy" @click="change([])">清空</button>
        </form>
        <div class="line" aria-label="原题位">
          <label v-for="row in rows" :key="row.slotId" :title="row.slotId">
            <input type="checkbox" :checked="picks.includes(row.slotId)" :data-number="row.number" :disabled="busy"
              @change="choose(row,$event.target.checked)">原 {{ row.number }}
          </label>
        </div>
        <div class="line">
          <b>已选 {{ picks.length }} 道</b>
          <button v-for="name in ['有来源','无来源']" :key="name" :aria-pressed="mode===name" @click="mode=name">{{ name }}</button>
        </div>
        <template v-if="selected.length">
          <p v-if="selected.some(r=>r.draft)" class="warn">含草稿，仅供经授权的自用制作。导出不会更改审核状态。</p>
          <section class="sheets">
            <div data-testid="preview-questions">
              <h4 data-testid="preview-title">第 1 天{{ mode==='有来源' ? ' · '+source.title : '' }}</h4>
              <div v-for="(row,index) in selected" :key="row.slotId" class="pair" :data-original="row.number" :data-seq="index+1">
                <b>{{ index+1 }}.</b>
                <div><small>原第 {{ row.number }} 题 · #{{ row.questionId }}</small><html-preview :html="row.stem" adaptive /></div>
              </div>
            </div>
            <div data-testid="preview-answers">
              <h4>第 1 天 · 另页红答</h4>
              <div v-for="(row,index) in selected" :key="row.slotId" class="pair" :data-original="row.number" :data-seq="index+1">
                <b>{{ index+1 }}.</b><html-preview :html="row.answer" answer adaptive />
              </div>
            </div>
          </section>
        </template>
        <p>按原序导出整题，保留所有小问。两版共用题答顺序，仅标题中的来源不同。</p>
        <button class="primary" :disabled="busy || !selected.length || !!problem" @click="exportPlan">导出选题计划</button>
        <p v-if="notice" role="status" class="notice">{{ notice }}</p>
      </div>
      <p v-if="busy" role="status">正在核对原卷与题目…</p>
    </div>
  </section>
</template>
<script setup>
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { saveAs } from 'file-saver'
import { useRoute } from 'vue-router'
import { getRecord } from '@/api/knowledge'
import { readPaperSource } from '@/api/knowledge/material'
import { getQuestionReadiness } from '@/api/knowledge/review'
import { checkPermi } from '@/utils/permission'
import { createRequestGeneration } from '@/utils/request-generation'
import useUserStore from '@/store/modules/user'
import { rowsOf } from '../../components/intake-scope'
import HtmlPreview from '../../components/HtmlPreview.vue'
import { need, explain } from './delivery'
import { parseNumbers, readSource, checkQuestion, makePlan } from './specialty'

const props=defineProps({structure:{type:Object,required:true}})
const route=useRoute(), user=useUserStore(), requests=createRequestGeneration()
const canPlan=computed(()=>['material:query','question:query','source:query'].every(k=>checkPermi(['knowledge:'+k])))
const shown=ref(false), problem=ref(''), notice=ref(''), busy=ref(false), source=ref(null)
const numbers=ref(''), mode=ref('有来源'), rows=ref([]), picks=ref([]), selected=ref([]), first=ref([])
const identity=computed(()=>JSON.stringify([route.fullPath,user.id,user.name,user.permissions,
  props.structure.compositionId,props.structure.structureVersion]))
watch([identity,()=>props.structure],close,{flush:'sync'})
onBeforeUnmount(close)
function close() {
  requests.invalidate()
  numbers.value=notice.value=problem.value=''
  first.value=rows.value=picks.value=selected.value=[]
  source.value=null
  shown.value=busy.value=false
  mode.value='有来源'
}
function toggle() {
  if (shown.value) close()
  else { shown.value=true; start() }
}
async function origin() {
  const s=props.structure
  const entries=rowsOf(s,String(s.compositionId),String(s.structureVersion))
  need(entries.length>0 && (s.requirements?.expectedSlotCount ?? entries.length)===entries.length,'所选卷版没有可用题位。')
  const counts=new Map()
  for(const row of entries) {
    if (counts.has(row.questionId)) need(false,'原第 '+counts.get(row.questionId)+'、'+row.number+' 题同题多位，原题位已保留，当前制作端无法核对唯一出处。')
    counts.set(row.questionId,row.number)
  }
  const reply=await readPaperSource(s.compositionId,s.structureVersion)
  return readSource(entries,reply.data)
}
async function start() {
  if (!canPlan.value || busy.value) return
  busy.value=true
  problem.value=notice.value=''
  const ticket=requests.start()
  try {
    const data=await origin()
    if (!requests.current(ticket)) return
    rows.value=data.rows
    source.value=data
  } catch(e) {
    if (requests.current(ticket)) problem.value='原卷读取失败。'+explain(e)
  } finally { if (requests.current(ticket)) busy.value=false }
}
function byNumber() {
  try { change(parseNumbers(numbers.value,rows.value),true) }
  catch(e) { problem.value=explain(e); selected.value=[]; notice.value='' }
}
function choose(row,checked) {
  const ids=picks.value.filter(id=>id!==row.slotId)
  if (checked) ids.push(row.slotId)
  change(ids)
}
async function change(ids,remember=false,exporting=false) {
  if (busy.value || !canPlan.value || !source.value) return
  const ticket=requests.start(), current=()=>requests.current(ticket)
  const previous=selected.value
  picks.value=rows.value.filter(row=>ids.includes(row.slotId)).map(row=>row.slotId)
  const wanted=rows.value.filter(row=>picks.value.includes(row.slotId))
  problem.value=notice.value=''
  selected.value=[]
  if (!wanted.length) return
  busy.value=true
  let row
  try {
    if (exporting) {
      const latest=await origin()
      if (!current()) return
      need(JSON.stringify(latest)===JSON.stringify(source.value),'来源或题版变化，请重新读取原卷。')
    }
    const result=[]
    for(row of wanted) {
      const old=previous.find(r=>r.slotId===row.slotId)
      if (!exporting && old) { result.push(old); continue }
      const [question,ready]=await Promise.all([getRecord('question',row.questionId),getQuestionReadiness(row.questionId)])
      if (!current()) return
      const updated=checkQuestion(row,question.data,ready.data)
      if (exporting) need(old && old.contentHash===updated.contentHash,'内容已变化，请重新核对。')
      result.push(updated)
    }
    const plan=makePlan(result,source.value.sourceId)
    selected.value=result
    if (remember || !first.value.length) first.value=picks.value.slice()
    if (exporting) {
      const name='plan-'+plan[0].paper+'.json'
      saveAs(new Blob([JSON.stringify(plan,null,2)],{type:'application/json;charset=utf-8'}),name)
      notice.value='已请求浏览器保存 '+name+'。交制作端使用模板版本记录 #70 复核与生成两份 PDF。'
    }
  } catch(e) {
    if (current()) problem.value=(row?'原第 '+row.number+' 题 · ':'')+explain(e)
  } finally { if (current()) busy.value=false }
}
function exportPlan() {
  if (!selected.value.length || problem.value) return
  change(picks.value,false,true)
}
</script>
<style scoped>
.planner { min-width:0; line-height:1.6; margin-bottom:12px; color:#263e51; font-size:14px; overflow-wrap:anywhere }
.content { margin-top:10px; border:1px solid #dce5ed; border-radius:8px; padding:14px }
.line { display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin:12px 0 }
.line label { cursor:pointer; padding:4px }
.content button,.line input[type=text],.line input:not([type]) { border:1px solid #afc3d1; background:#fff; border-radius:5px; padding:6px 10px; color:#29495a; font:inherit; min-width:0; max-width:100%; box-sizing:border-box }
.content button { cursor:pointer }
.content button:disabled { opacity:.5; cursor:not-allowed }
.content button.primary,.content button[aria-pressed=true] { color:white; border-color:#166554; background:#166554 }
.warn { color:#94461c }
.notice { color:#126458 }
.sheets { display:grid; grid-template-columns:1fr 1fr; gap:12px }
.sheets>div { min-width:0; padding:10px; border:1px solid #dce5ed; border-radius:6px }
h4 { text-align:center; margin:6px 0 16px }
.pair { display:grid; grid-template-columns:26px minmax(0,1fr); margin-bottom:8px }
small { color:#57708a }
@media(max-width:680px) { .sheets { grid-template-columns:1fr } }
</style>
