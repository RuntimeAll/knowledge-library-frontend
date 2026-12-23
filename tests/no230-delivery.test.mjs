import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { parse, compileScript, compileTemplate } from 'vue/compiler-sfc'
import { decimal, explain, filePin, queryOf, receiptOf, sameFile, verifyBytes } from '../src/views/knowledge/product/delivery/delivery.js'
import { parseNumbers, readSource, checkQuestion, makePlan } from '../src/views/knowledge/product/delivery/specialty.js'

const bytes='%PDF-no230'
const sha256=createHash('sha256').update(bytes).digest('hex')
const file={id:'122',assetId:'9122',versionNo:2}
const legacy=filePin(file)
const member={productId:file.id,assetId:file.assetId,id:'M124',size:bytes.length,sha256}
const work=filePin(member,'W11','V1')
const line={seq:1,questionId:'187',questionRowVersion:'0',contentHash:sha256,partKey:'P1',requiresPartKeys:[],
  sourceSlot:{materialId:'44',structureVersion:2,slotId:'s13'},sourcePosition:13,page:1,answerPage:3,basis:'EXTERNAL_ROSTER'}
const ack={...legacy,versionNo:2,fileName:'卷.pdf',size:bytes.length,sha256,status:'PARTIAL',catalogStatus:'DRAFT',
  audienceRole:'COMBINED',items:[line],pageCount:3,gaps:['REVISION_MISSING'],download:{kind:'ASSET'}}
const wa={...ack,...work,download:{kind:'WORK_MEMBER'}}
const rows=[11,13,17,18,19].map(number=>({slotId:'s'+number,questionId:String(100+number),number,materialId:'44',structureVersion:2}))
const orig={compositionId:'44',structureVersion:2,sourceId:'484',subject:'MATH',sourceTitle:'原卷',positions:rows.map(row=>({
  ...row,questionVersion:'0',occurrenceStatus:'UNVERIFIED',mode:'SAME_SOURCE'
}))}
function verified(row) {
  const q={id:row.questionId,rowVersion:'0',subject:'MATH',status:'DRAFT',stemHtml:'题'+row.number,answerHtml:'答'+row.number,contentHash:sha256}
  const ready={questionId:q.id,rowVersion:'0',status:'DRAFT',checks:[{code:'CHAPTER',passed:false}],eligible:false,contentHash:sha256}
  return {q,ready}
}
const current=readSource(rows,orig).rows
const selected=current.map(r=>{const {q,ready}=verified(r);return checkQuestion(r,q,ready)})
test('旧件绑定精确文件版与资产，作品绑定三元组和摘要',()=>{
  assert.deepEqual(queryOf(legacy),{versionNo:2,assetId:'9122'})
  assert.deepEqual(queryOf(work),{workId:'W11',versionId:'V1',memberId:'M124',sha256})
  assert.equal(queryOf(legacy,sha256).sha256,sha256)
  assert.throws(()=>filePin(member,'W11'))
  assert.throws(()=>filePin({...file,versionNo:0}))
})
test('不接受已丢失精度的 ID',()=>{
  assert.equal(decimal(9007199254740992),false)
  assert.equal(decimal('9223372036854775807'),true)
  assert.equal(decimal('9223372036854775808'),false)
})
test('作品成员、摘要或原件不同不得回退到旧件入口',()=>{
  for (const key of ['versionId','workId','memberId','productId','assetId','sha256']) {
    assert.throws(()=>receiptOf({...wa,[key]:key==='sha256'?'1'.repeat(64):'8'},work))
  }
  assert.throws(()=>receiptOf(wa,legacy))
  assert.equal(receiptOf({...wa,download:ack.download},work).downloadable,false)
  assert.equal(receiptOf(wa,work).downloadable,true)
})
test('旧版不得改用最新版或同名文件',()=>{
  for (const key of ['versionNo','productId','assetId']) assert.throws(()=>receiptOf({...ack,[key]:9},legacy))
  const active=receiptOf(ack,legacy)
  sameFile(active,active)
  for(const key of ['versionNo','sha256','size','fileName']) assert.throws(()=>sameFile({...active,[key]:'other'},active))
})
test('同一题号的不同题位按实际次序保留',()=>{
  const other={...line,seq:2,sourcePosition:17,sourceSlot:{...line.sourceSlot,slotId:'s17'}}
  const result=receiptOf({...ack,items:[line,other]},legacy)
  assert.deepEqual(result.items.map(r=>r.sourcePosition),[13,17])
  assert.equal(result.audienceRole,'COMBINED')
  assert.equal(result.catalogStatus,'DRAFT')
})
test('题序缺口、越界页码和未知证据不予展示',()=>{
  for(const change of [{seq:2},{answerPage:4},{basis:'MANUAL'},{requiresPartKeys:['*']},{questionRowVersion:'-1'}]) {
    assert.throws(()=>receiptOf({...ack,items:[{...line,...change}]},legacy))
  }
  assert.throws(()=>receiptOf({...ack,status:'UNRECORDED'},legacy))
})
test('旧件未登记与权限不足分开处理',()=>{
  const old=receiptOf({...ack,status:'UNRECORDED',items:[],gaps:['ROSTER_MISSING']},legacy)
  assert.equal(old.downloadable,true)
  const masked=receiptOf({...ack,gaps:['QUESTION_FORBIDDEN','DOWNLOAD_FORBIDDEN']},legacy)
  assert.deepEqual(masked.items,[])
  assert.equal(masked.downloadable,false)
  assert.equal(receiptOf({...ack,sha256:null},legacy).downloadable,false)
})
test('核验字节数、格式和摘要后才保存',async()=>{
  await verifyBytes(new Blob([bytes]),ack)
  for (const bad of [new Blob([bytes+'!']),new Blob(['%PDF-no231']),new Blob(['<html>xxxx']),new Blob([bytes],{type:'text/html'})]) {
    await assert.rejects(verifyBytes(bad,ack))
  }
})
test('权限、过期和网络错误不泄露服务原文',()=>{
  assert.match(explain({businessCode:403}),/权限/)
  assert.match(explain({businessCode:409}),/版本/)
  assert.doesNotMatch(explain(new Error('secret')),/secret/)
})
test('按原号升序选择并排除错号和重复号',()=>{
  assert.deepEqual(parseNumbers('19、11 13',rows),['s11','s13','s19'])
  for (const text of ['11 11','0','-13','11,21','11 ,','#13']) assert.throws(()=>parseNumbers(text,rows))
})
test('来源结构版或原序错位就停',()=>{
  for (const change of [{structureVersion:3},{subject:'SCIENCE'},{sourceId:''},{authenticityStatus:'REJECTED'},
    {positions:orig.positions.map(p=>({...p,number:p.number+1}))}]) assert.throws(()=>readSource(rows,{...orig,...change}))
})
test('五变四后题目及红答同序，导出仅含制作端需要的指纹',()=>{
  const reduced=selected.slice(1)
  assert.deepEqual(makePlan(selected,'484')[0].include,[11,13,17,18,19])
  const data=makePlan(reduced,'484')
  assert.deepEqual(data,[{paper:'44@2',sourceId:'484',include:[13,17,18,19],
    expected:Object.fromEntries(reduced.map(r=>[r.number,[r.questionId,'0',sha256]]))}])
  assert.deepEqual(reduced.map(r=>[r.stem.slice(1),r.answer.slice(1)]),[13,17,18,19].map(n=>[String(n),String(n)]))
  assert.doesNotMatch(JSON.stringify(data),/题|答|stem|answer/)
})
test('同卷同题两位保留题位，但不导出无法按出处核准的计划',()=>{
  const same={...selected[1],questionId:selected[0].questionId}
  assert.throws(()=>makePlan([selected[0],same],'484'))
  assert.throws(()=>makePlan(selected.slice().reverse(),'484'))
})
test('缺答案、图表、改版、跨学科或出版必要缺项中止',()=>{
  const row=current[0], {q,ready}=verified(row)
  for(const change of [{id:'512'},{answerHtml:''},{hasImage:true},{stemHtml:'<table>'},{subject:'SCIENCE'},{rowVersion:'3'}]) {
    assert.throws(()=>checkQuestion(row,{...q,...change},ready))
  }
  for(const change of [{checks:[{code:'ANSWER',passed:false}]},{contentHash:'4'.repeat(64)},{rowVersion:'2'}]) {
    assert.throws(()=>checkQuestion(row,q,{...ready,...change}))
  }
  assert.throws(()=>checkQuestion({...row,mode:'VERSION_SLOT'},q,ready))
})
for (const component of ['product/delivery/ProductDelivery','product/delivery/SpecialtyPlan','product/ProductContentFiles',
  'product/ProductLibraryDetail','product/LegacyProductFiles','material/CompositionDetail']) {
  test('后台组件可编译 '+component,()=>{
    const filename=component+'.vue'
    const source=readFileSync(new URL('../src/views/knowledge/'+filename,import.meta.url),'utf8')
    const {descriptor,errors}=parse(source,{filename})
    assert.deepEqual(errors,[])
    compileScript(descriptor,{id:'check'})
    assert.deepEqual(compileTemplate({source:descriptor.template.content,filename,id:'check'}).errors,[])
  })
}
