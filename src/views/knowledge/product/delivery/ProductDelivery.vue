<template>
  <section v-if="view" data-testid="delivery-review" class="audit">
    <el-button type="primary" plain :aria-expanded="expanded" :disabled="busy" @click="toggle">
      {{ expanded ? '收起题位' : '核对本版题位' }}
    </el-button>
    <template v-if="expanded">
      <el-button link type="primary" :disabled="busy" @click="load">重读本版</el-button>
      <span v-if="busy" role="status"> 正在核对…</span>
      <p v-if="error" class="warn" role="alert">{{ error }}</p>
      <div v-if="result" data-testid="delivery-receipt" class="body">
        <strong>成品 #{{ result.productId }} · 文件第 {{ result.versionNo }} 版 · 资产 #{{ result.assetId }}</strong>
        <p>{{ result.fileName || '文件名未提供' }} · {{ role }} · {{ status }}</p>
        <p v-if="!ordinary">{{ layout }} · {{ source }}</p>
        <p v-if="result.template?.experienceId && result.template.templateVersionId && can('experience:query')">
          模板 #{{ result.template.experienceId }} · 版本记录 #{{ result.template.templateVersionId }} · {{ templateKind }}
        </p>
        <p v-if="result.gaps.length" class="warn">{{ alertText }}</p>
        <p v-if="!result.items.length && !result.blocked && !result.gaps.includes('ROSTER_MISSING')">
          {{ result.status==='UNRECORDED' ? '未登记题单' : '没有可核对的题位' }}
        </p>
        <template v-if="result.items.length">
          <h4 v-if="ordinary">
            共 {{ result.items.length }} 个题位 · 已绑定 {{ result.items.length - unbound }} · 待绑定 {{ unbound }}
          </h4>
          <h4 v-else>{{ result.items.length }} 道 · 按文件题序</h4>
          <p v-if="ordinary">按文件题序显示制作时的关联。能否选用请核对题库当前版本与审核状态。</p>
          <article v-for="row in result.items" :key="row.seq" :data-original="row.sourcePosition" :data-seq="row.seq">
            <div><b>第 {{ row.seq }} 题</b><br>{{ row.basis==='FROZEN' ? '冻结题单' : '仅外部题单' }}</div>
            <div>
              <template v-if="row.sourceSlot">
                卷 #{{ row.sourceSlot.materialId }} · 结构第 {{ row.sourceSlot.structureVersion }} 版
                <br>{{ row.sourcePosition ? '原第 '+row.sourcePosition+' 题' : '原题号待核' }}
                <details><summary>题位</summary>{{ row.sourceSlot.slotId }}</details>
              </template>
              <template v-else-if="ordinary">
                题位 {{ row.slotKey }}
                <details><summary>录题标识</summary>{{ row.clientKey }}</details>
              </template>
              <span v-else>原题位待核</span>
            </div>
            <div v-if="row.bindingStatus==='UNBOUND'" class="warn">待绑定题号</div>
            <div v-else>
              题 #{{ row.questionId }} · {{ row.partKey || '整题' }}
              <div v-if="row.requiresPartKeys?.length">前置 {{ row.requiresPartKeys.join('、') }}</div>
              <div>行版 {{ row.questionRowVersion ?? '待核' }} · {{ row.contentRevisionId ? '修订 '+row.contentRevisionId : '修订号未登记' }}</div>
              <details v-if="ordinary"><summary>审核摘要</summary>{{ row.contentHash }}</details>
              <router-link v-if="locator(row)" :to="locator(row)" target="_blank" rel="noopener">核对当前题位</router-link>
            </div>
            <div>题页 {{ row.page ?? '待核' }}<template v-if="!ordinary || row.answerPage"><br>答案页 {{ row.answerPage ?? '待核' }}</template></div>
          </article>
        </template>
        <p v-if="result.sha256" class="digest">SHA-256 {{ result.sha256 }}</p>
        <el-button v-if="can('asset:download') && result.downloadable" type="primary"
          :disabled="busy" @click="download">核验后取回</el-button>
        <p v-else class="warn">缺少取件权限或文件依据，无法核验后取回。</p>
        <p v-if="notice" class="notice" role="status">{{ notice }}</p>
      </div>
    </template>
  </section>
</template>
<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { saveAs } from 'file-saver'
import { useRoute } from 'vue-router'
import { getAssetBlob } from '@/api/knowledge'
import { readDelivery } from '@/api/knowledge/delivery'
import { getProductWorkFile } from '@/api/knowledge/product-library'
import { checkPermi } from '@/utils/permission'
import { createRequestGeneration } from '@/utils/request-generation'
import useUserStore from '@/store/modules/user'
import { gaps, filePin, queryOf, receiptOf, sameFile, verifyBytes, explain } from './delivery'

const props=defineProps({ file:{ type:Object, required:true }, workId:String, versionId:String })
const route=useRoute(), user=useUserStore(), requests=createRequestGeneration()
const result=ref(null), error=ref(''), expanded=ref(false), busy=ref(false), notice=ref('')
const can=k=>checkPermi(['knowledge:'+k])
const view=computed(()=>can('product:query'))
const ordinary=computed(()=>Boolean(result.value.items[0]?.bindingStatus))
const unbound=computed(()=>result.value.items.filter(row=>row.bindingStatus==='UNBOUND').length)
const role=computed(()=>({ COMBINED:'合卷',STUDENT:'学生卷',INLINE_ANSWER:'解析卷',ANSWER_ONLY:'答案卷' })[result.value.audienceRole] || '文件角色待核')
const status=computed(()=>result.value.catalogStatus==='DRAFT'?'草稿，未作为正式交付':result.value.catalogStatus || '状态待核')
const layout=computed(()=>result.value.answerLayout==='RED_APPENDIX'?'另页红答':'答案位置待核')
const source=computed(()=>({ SHOW:'有来源',HIDE:'无来源' })[result.value.sourceVisibility] || '来源显隐待核')
const templateKind=computed(()=>({ EXTERNAL_ROSTER:'外部制作依据',MANUAL:'仅管理关联',FROZEN:'已冻结' })[result.value.template?.binding] || '制作依据待核')
const alertText=computed(()=>[...new Set(result.value.gaps.map(k=>Object.hasOwn(gaps,k)?gaps[k]:'另有依据待核'))].join('、'))
function locator(row) {
  if (!row.sourceSlot || !row.contentHash || row.questionRowVersion==null || (row.partKey && !row.contentRevisionId)
    || !['question:list','question:query','material:query'].every(can)) return null
  const slot=row.sourceSlot
  return {path:'/knowledge/question',query:{intake:'1',paper:slot.materialId,edition:slot.structureVersion,slot:slot.slotId,
    part:row.partKey || undefined,v:row.questionRowVersion,hash:row.contentHash,rev:row.contentRevisionId || undefined}}
}
const identity=computed(()=>JSON.stringify([route.fullPath,user.id,user.name,user.permissions,props.workId,props.versionId,
  props.file.id,props.file.productId,props.file.versionNo,props.file.assetId,props.file.sha256,props.file.size]))
function reset() {
  requests.invalidate()
  expanded.value=busy.value=false
  error.value=notice.value=''
  result.value=null
}
watch(identity,reset,{flush:'sync'})
onBeforeUnmount(reset)
function toggle() {
  if (expanded.value) reset()
  else { expanded.value=true; load() }
}
async function inspect(pin,priorHash) {
  const data=await readDelivery(pin.productId,queryOf(pin,priorHash))
  return receiptOf(data,pin)
}
async function load() {
  if (busy.value || !view.value) return
  const ticket=requests.start()
  busy.value=true
  result.value=null
  error.value=notice.value=''
  try {
    const data=await inspect(filePin(props.file,props.workId,props.versionId))
    if (!requests.current(ticket)) return
    if (!can('question:query')) {
      data.items=[]
      if (!data.blocked) data.gaps=[...data.gaps,'QUESTION_FORBIDDEN']
      data.blocked=true
    } else if (!can('material:query')) {
      data.items=data.items.map(r=>({...r,sourceSlot:null,sourcePosition:null}))
    }
    result.value=data
  } catch (e) {
    if (requests.current(ticket)) error.value=explain(e)
  } finally { if (requests.current(ticket)) busy.value=false }
}
async function download() {
  if (busy.value || !view.value || !can('asset:download') || !result.value?.downloadable) return
  const ticket=requests.start(), previous=result.value
  busy.value=true
  error.value=notice.value=''
  try {
    const pin=filePin(props.file,props.workId,props.versionId)
    const next=await inspect(pin,previous.sha256)
    if (!requests.current(ticket)) return
    sameFile(next,previous)
    const file=pin.workId ? await getProductWorkFile(pin.workId,pin.memberId) : await getAssetBlob(pin.assetId)
    if (!requests.current(ticket)) return
    await verifyBytes(file,next)
    if (!requests.current(ticket) || !can('asset:download')) return
    saveAs(file,next.fileName)
    notice.value='已核对本版字节数与摘要，已请求浏览器保存文件。'
  } catch (e) {
    if (!requests.current(ticket)) return
    result.value=null
    error.value=explain(e)
  } finally { if (requests.current(ticket)) busy.value=false }
}
</script>
<style scoped>
.audit { color:#263e51; margin:10px 0; font-size:14px; line-height:1.55; overflow-wrap:anywhere; min-width:0 }
.body { border:1px solid #dbe5ed; background:#f8fbfd; margin:12px 0; padding:14px; border-radius:8px }
p,h4 { margin:8px 0 }
.warn { color:#94461c }
.notice,a,summary { color:#126458 }
summary { cursor:pointer }
article { display:grid; grid-template-columns:1fr 1.5fr 1.8fr 1fr; gap:8px; padding:12px 0; border-top:1px solid #dae4ee }
article div { min-width:0 }
.digest { font-size:12px; color:#4b6174 }
@media(max-width:640px) { article { grid-template-columns:1fr 1.4fr } }
</style>
