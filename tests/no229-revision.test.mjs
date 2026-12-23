import { test } from 'node:test'
import assert from 'node:assert/strict'
import { URL } from 'node:url'
import { readFileSync } from 'node:fs'
import { parse, compileScript, compileTemplate } from 'vue/compiler-sfc'
import { pinFor, partsOf, numberedParts, reasons, readImpact, readSolutions, failure } from '../src/views/knowledge/question/revision/contract.js'
import { saveBody, methodsFor, nextRole, reviewBody, verifyWrite, verifyAfter, allowedDecisions } from '../src/views/knowledge/question/revision/maintenance.js'

const q = { id:'9000072174', rowVersion:'3', contentRevisionId:'376', contentHash:'b'.repeat(64),
  status:'READY',questionV2:{ items:['a','b','c'].map(key => ({ key })) } }
const ready = { ...q, questionId:q.id, eligible:true }
const pin = pinFor(q,ready,'c',['b'])
const method = { methodId:'10', definitionVersion:1, name:'按实价找零', role:'MAIN', stepRef:'s1', seq:1 }
const sample = { solutionId:'1',solutionKey:'solve',solutionVersion:1, reviewStatus:'VERIFIED', strictEligible:true,
  steps:[{ key:'s1',text:'150-123=27' }], conclusion:'27 元', evidenceRef:'check:1',reviewRef:'review:1',
  methods:[method], canReview:true, gaps:[] }
const pending = { ...sample, strictEligible:false, reviewStatus:'PENDING', reviewRef:null }
const response = { pin, status:'OK', gaps:[], solutions:[sample] }
const report = { pin, status:'INCOMPLETE', kind:'PAPER', gaps:['EVIDENCE_MISSING'], pageNum:1,pageSize:20,
  hasMore:false, items:[24,25].map(position => ({position, objectId:'144', versionId:'1', slotId:'s'+position,
    viaQuestionId:q.id, reason:'未冻结采用答案', status:'UNVERIFIED'})) }
const draft = { solutionKey:'solve', expectedSolutionVersion:0, steps:'150-123=27', conclusion:'27 元', evidenceRef:'check:1',
  methods:[method],gaps:[] }

test('Picks the actual part in original order, never deduces previous parts',()=>{
  assert.deepEqual(pinFor(q,ready,'c',[]).requiresPartKeys,[])
  assert.deepEqual(pinFor(q,ready,'c',['b','a']).requiresPartKeys,['a','b'])
  assert.throws(()=>pinFor(q,ready,'c',['c']))
  assert.throws(()=>pinFor(q,ready,'a',['b']))
  assert.throws(()=>pinFor(q,ready,'root',[]))
  assert.throws(()=>pinFor(q,ready,'',['b']))
  assert.throws(()=>partsOf({...q,questionV2:{...q.questionV2,contentRevisionId:'400'}}))
  assert.throws(()=>partsOf({...q,questionV2:{items:[{key:'a'},{key:'a'}]}}))
  assert.throws(()=>pinFor({...q,contentRevisionId:null},ready,'',[]))
  assert.throws(()=>pinFor(q,{...ready,rowVersion:'4'},'b',[]))
  assert.throws(()=>pinFor(q,{...ready,contentHash:'c'.repeat(64)},'b',[]))
})
test('Original ordinals stay with their exact keys after a prerequisite is selected',()=>{
  const parts=partsOf(q)
  const selected=(key,required)=>numberedParts(parts,key,required).map(row=>[row.number,row.item.key])
  assert.deepEqual(selected('c',['b']),[[2,'b'],[3,'c']])
  assert.deepEqual(selected('c',[]),[[3,'c']])
  assert.deepEqual(selected('b',[]),[[2,'b']])
  assert.deepEqual(selected('',[]),[])
  assert.deepEqual(numberedParts([{key:'P3'},{key:'P1'}],'P1',[])[0].number,2)
})
test('Rejects stale or cross-part readbacks for solution and impact',()=>{
  for (const diff of [{questionId:'55'},{rowVersion:'2'},{contentHash:'c'.repeat(64)},{contentRevisionId:'1'},
    {partKey:'a'},{requiresPartKeys:[]}]){
    const changed = {...pin,...diff}
    assert.throws(()=>readSolutions({...response,pin:changed},pin))
    assert.throws(()=>readImpact({...report,pin:changed},pin,'PAPER',1))
  }
  assert.match(failure({code:409}),/变化/)
  assert.match(failure({code:403}),/权限/)
  assert.doesNotMatch(failure(new Error('private')),/private/)
})
test('Only active same-question main proof counts, stale names remain readable',()=>{
  assert.ok(readSolutions(response,pin).rows[0].strictEligible)
  for (const patch of [{ reviewStatus:'WITHDRAWN' }, {methods:[]}, {methods:[{...method,name:null}]},
    {methods:[{...method,stepRef:'other'}]}, {methods:[{...method,role:'AUX'}]},
    {reviewRef:null},{evidenceRef:null},{gaps:['CONFLICT']}]){
    const row=readSolutions({...response,solutions:[{...sample,...patch}]},pin).rows[0]
    assert.equal(row.strictEligible,false)
  }
  assert.throws(()=>readSolutions({...response, solutions:[sample,{...sample,solutionId:'2'}]},pin))
  assert.ok(!readSolutions({...response, gaps:['DEPENDENCY_BLOCKED']},pin).rows[0].strictEligible)
  assert.match(reasons(['UNKNOWN']),/待核/)
})
test('Only explicit successful reads produce a count; denial drops all object details',()=>{
  const empty=readSolutions({pin,status:'EMPTY',canEdit:true},pin)
  assert.equal(empty.canEdit,true)
  const denied=readSolutions({...response,status:'FORBIDDEN',canEdit:true},pin)
  assert.equal(denied.canEdit,false)
  assert.deepEqual(denied.rows,[])
  const restricted=readImpact({...report,status:'FORBIDDEN'},pin,'PAPER',1)
  assert.equal(restricted.status,'FORBIDDEN')
  assert.deepEqual(restricted.rows,[])
  assert.equal(readImpact({...report,status:'EMPTY',items:[]},pin,'PAPER',1).rows.length,0)
  assert.throws(()=>readImpact({...report,status:'EMPTY'},pin,'PAPER',1))
})
test('Preserves repeated slots; wrong page, scope and indirect ownership rejected',()=>{
  assert.deepEqual(readImpact(report,pin,'PAPER',1).rows.map(i=>i.position),[24,25])
  assert.throws(()=>readImpact(report,pin,'PAPER',2))
  assert.throws(()=>readImpact(report,pin,'RENDER',1))
  assert.throws(()=>readImpact({...report,items:[{...report.items[1],viaQuestionId:'88'}]},pin,'PAPER',1))
})
test('Default to the main method after editing steps or removing the last main link',()=>{
  assert.equal(nextRole([method]),'AUX')
  assert.equal(nextRole([]),'MAIN')
  assert.equal(nextRole([{...method,role:'AUX'}]),'MAIN')
  assert.equal(nextRole([method,{...method,role:'AUX'}]),'AUX')
})
test('Saving may omit methods, stale or duplicate links cannot be submitted',()=>{
  assert.equal(saveBody(pin,{...draft,methods:[]},[]).methods.length,0)
  assert.throws(()=>saveBody(pin,draft,[sample]))
  assert.throws(()=>saveBody(pin,{...draft,methods:[method,method]},[]))
  assert.throws(()=>saveBody(pin,{...draft,methods:[{...method,stepRef:'s2'}]},[]))
  assert.throws(()=>saveBody(pin,{...draft,evidenceRef:'/private/some-file'},[]))
  const active={...method,status:'ACTIVE',reviewStatus:'VERIFIED',subject:'MATH'}
  assert.deepEqual(methodsFor([active,{...active,status:'DISABLED'},{...active,reviewStatus:'PENDING'},
    {...active,subject:'SCIENCE'}],'MATH'),[active])
})
test('Only independent, current, complete rows may be verified',()=>{
  assert.deepEqual(allowedDecisions({...pending,canReview:false}),[])
  assert.deepEqual(allowedDecisions(sample),['WITHDRAWN'])
  for (const blocked of [{gaps:['CONFLICT']},{gaps:['METHOD_UNPROVEN']},{methods:[]},{canReview:false}]) {
    assert.throws(()=>reviewBody(pin,{...pending,...blocked},'VERIFIED','review:2'))
  }
  assert.throws(()=>reviewBody(pin,pending,'VERIFIED','check:1'))
  assert.throws(()=>reviewBody(pin,pending,'WITHDRAWN','review:2'))
  const body=reviewBody(pin,pending,'VERIFIED','review:1')
  const receipt=verifyWrite({pin,status:'OK',gaps:[],solution:sample,reused:false},body,pending)
  assert.equal(receipt.reviewStatus,'VERIFIED')
  assert.throws(()=>verifyWrite({pin,status:'OK',gaps:[],solution:{...sample,solutionId:'8'},reused:false},body,pending))
})
test('Receipt and second read both match exact row and steps',()=>{
  const body=saveBody(pin,draft,[])
  const saved={pin,status:'INCOMPLETE',gaps:[],solution:pending,reused:false}
  verifyAfter([pending],verifyWrite(saved,body))
  assert.equal(verifyWrite({...saved,reused:true},body).solutionId,pending.solutionId)
  for (const change of [{solutionKey:'other'},{solutionVersion:2},{reviewStatus:'VERIFIED'},
    {conclusion:'wrong'},{methods:[{...method,definitionVersion:2}]},{steps:[{key:'s1',text:'other'}]}]){
    assert.throws(()=>verifyWrite({...saved,solution:{...pending,...change}},body))
    assert.throws(()=>verifyAfter([{...pending,...change}],pending))
  }
})
test('Verify submitted gaps, declaration of eligibility, ordered links and reviewed replays',()=>{
  const body=saveBody(pin,draft,[])
  const saved={pin,status:'INCOMPLETE',gaps:[],solution:pending,reused:false}
  const uncertain={...body,gaps:['CONFLICT']}
  assert.throws(()=>verifyWrite(saved,uncertain))
  assert.throws(()=>verifyWrite({...saved,status:'OK'},body))
  assert.throws(()=>verifyWrite({...saved,solution:{...pending,gaps:['CONFLICT']}},uncertain))
  const receipt=verifyWrite({...saved,gaps:['CONFLICT'],solution:{...pending,gaps:['CONFLICT']}},uncertain)
  assert.throws(()=>verifyAfter([pending],receipt))
  for (const change of [{strictEligible:true},{reviewRef:'unsolicited'},{methods:[{...method,seq:2}]}]){
    assert.throws(()=>verifyWrite({...saved,solution:{...pending,...change}},body))
    assert.throws(()=>verifyAfter([{...pending,...change}],pending))
  }
  assert.throws(()=>verifyWrite({...saved,solution:sample},body))
  verifyAfter([sample],verifyWrite({...saved,status:'OK',solution:sample,reused:true},body))
})
test('Both scoped requests send the empty key for the whole question',async()=>{
  const api=readFileSync(new URL('../src/api/knowledge/revision.js',import.meta.url),'utf8')
    .replace("import request from '@/utils/request'","const request = data => ({ code:200, data })")
  const {getSolutions,getImpact}=await import('data:text/javascript;charset=utf-8,' + encodeURIComponent(api))
  const whole=pinFor(q,ready,'',[])
  for(const call of [await getSolutions(whole), await getImpact(whole,'PAPER',1)]) {
    assert.equal(call.params,undefined)
    const params=new URL(call.url,'https://offline.invalid').searchParams
    assert.deepEqual(params.getAll('partKey'),[''])
    assert.equal(params.has('requiresPartKeys'),false)
  }
  const scoped=new URL((await getSolutions(pin)).url,'https://offline.invalid').searchParams
  assert.equal(scoped.get('partKey'),'c')
  assert.equal(scoped.get('requiresPartKeys'),'b')
})
test('Review entry and lazy components compile against the original application',()=>{
  for (const file of ['components/QuestionReviewPanel.vue','question/revision/QuestionRevision.vue','question/revision/SolutionEditor.vue']) {
    const src=readFileSync(new URL('../src/views/knowledge/'+file,import.meta.url),'utf8')
    const {descriptor,errors}=parse(src)
    assert.deepEqual(errors,[])
    const script=compileScript(descriptor,{id:'live'})
    const result=compileTemplate({source:descriptor.template.content,id:'live',filename:file,
      compilerOptions:{bindingMetadata:script.bindings}})
    assert.deepEqual(result.errors,[])
  }
})
