import test from 'node:test'
import assert from 'node:assert/strict'
import { filePin, receiptOf } from '../src/views/knowledge/product/delivery/delivery.js'

import { mayReadDraft } from '../src/views/knowledge/question/revision/contract.js'

const pin=filePin({id:'2764',assetId:'901',versionNo:1})
const sha='f'.repeat(64)
const ordinary=(count,bound)=>({
  ...pin, pageCount:10, catalogStatus:'DRAFT', status:'PARTIAL', audienceRole:'STUDENT',
  template:{binding:'UNKNOWN'}, rosterSha256:sha,
  gaps:['OFFICIAL_ROSTER_NOT_FROZEN','TEMPLATE_MISSING',...(bound<count?['QUESTION_UNBOUND']:[])],
  items:Array.from({length:count},(_,n)=>({
    seq:n+1,slotKey:'slot'+n,clientKey:'record:'+n,page:Math.floor(n/5)+1,basis:'EXTERNAL_ROSTER',
    ...n<bound?{bindingStatus:'BOUND',questionRowVersion:'0',questionId:String(n+1),contentHash:sha,contentRevisionId:'101'}
      :{bindingStatus:'UNBOUND',questionId:null,questionRowVersion:null,contentRevisionId:null,contentHash:null}
  }))
})

test('普通 PDF 无原卷或模板也能逐位查回，保留未绑定位置',()=>{
  for (const [n,k] of [[24,5],[32,32],[38,38],[47,47],[5,0]]) {
    const doc=ordinary(n,k)
    const ack=receiptOf(doc,pin)
    assert.equal(ack.status,'PARTIAL')
    assert.deepEqual(ack.items,doc.items)
    assert.equal(ack.items.filter(r=>r.bindingStatus==='BOUND').length,k)
    assert.equal(ack.items.filter(r=>r.bindingStatus==='UNBOUND').length,n-k)
    assert.equal(ack.downloadable,false)
  }
})
test('不凭空推断版本、题号或原卷，不允许假冻结',()=>{
  const doc=ordinary(2,1)
  for (const conflict of [{status:'COMPLETE'},{gaps:[]},{rosterSha256:null},{pageCount:null}]) {
    assert.throws(()=>receiptOf({...doc,...conflict},pin))
  }
  for (const [i,conflict] of [[1,{questionId:'1'}],[1,{contentHash:sha}],[1,{bindingStatus:null}],
    [1,{slotKey:'slot0'}],[1,{page:11}],[1,{basis:'FROZEN'}],[1,{sourcePosition:1}],
    [0,{contentHash:null}],[0,{clientKey:''}],[0,{questionRowVersion:null}],[0,{questionId:null}]]) {
    const source=ordinary(2,1)
    Object.assign(source.items[i],conflict)
    assert.throws(()=>receiptOf(source,pin))
  }
})
test('题位权限不足时不显示题号和客户端标识',()=>{
  const doc=ordinary(2,1)
  doc.gaps.push('QUESTION_FORBIDDEN')
  doc.rosterSha256=null
  assert.deepEqual(receiptOf(doc,pin).items,[])
})

test('本人练习草稿须另具编辑权限，题版与问键仍按正常流程核对',()=>{
  const q={status:'DRAFT',createBy:'creator',contentKind:'EXERCISE'}
  assert.equal(mayReadDraft(q,'creator',true),true)
  for (const [row,name,edit] of [[q,'creator',false],[q,'other',true],
    [{...q,createBy:null},null,true],[{...q,status:'READY'},'creator',true],
    [{...q,status:'DELETED'},'creator',true],[{...q,contentKind:'KNOWLEDGE'},'creator',true]]) {
    assert.equal(mayReadDraft(row,name,edit),false)
  }
})
