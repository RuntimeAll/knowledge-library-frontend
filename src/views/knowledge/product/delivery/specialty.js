import { decimal, need } from './delivery.js'

const text=s=>typeof s==='string' && !!s.trim()
export function parseNumbers(raw,rows) {
  const parts=raw.trim().split(/[\s,，、]+/)
  const values=parts.map(Number)
  need(parts.every((v,i)=>/^[1-9]\d*$/.test(v) && rows.some(r=>r.number===values[i]))
    && new Set(values).size===values.length,'请输入卷内原题号，以空格或逗号分开，不要重复。')
  return rows.filter(r=>values.includes(r.number)).map(r=>r.slotId)
}
export function readSource(rows,data) {
  const first=rows[0]
  need(first && data?.subject==='MATH' && data.authenticityStatus!=='REJECTED'
    && data.compositionId===first.materialId && data.structureVersion===first.structureVersion
    && decimal(data.sourceId) && text(data.sourceTitle) && Array.isArray(data.positions)
    && data.positions.length===rows.length,'无法核对数学原卷、来源或结构版。')
  const map=new Map(data.positions.map(p=>[p.slotId,p]))
  need(map.size===rows.length,'原卷题位重复，请核对结构。')
  return { sourceId:String(data.sourceId), title:data.sourceTitle, sourceVersion:data.sourceVersion,
    rows:rows.map(row=>{
      const p=map.get(row.slotId)
      need(p?.number===row.number && String(p.questionId)===row.questionId && decimal(p.questionVersion,true),
        '原第 '+row.number+' 题的题位或版本已变化。')
      return {...row,rowVersion:String(p.questionVersion),status:p.occurrenceStatus,mode:p.mode}
    }) }
}
export function checkQuestion(row,q,ready) {
  need(row.mode==='SAME_SOURCE' && ['UNVERIFIED','VERIFIED'].includes(row.status),'同卷出处待核。')
  need(q && decimal(q.id) && String(q.id)===row.questionId && String(q.rowVersion)===row.rowVersion
    && ready?.questionId===row.questionId && ready.rowVersion===row.rowVersion && q.status===ready.status
    && /^[a-f0-9]{64}$/.test(q.contentHash) && q.contentHash===ready.contentHash,'题版或摘要已变化，请重新读取原卷。')
  need(q.subject==='MATH' && ['READY','DRAFT'].includes(q.status) && (q.status==='DRAFT' || ready.eligible===true)
    && Array.isArray(ready.checks) && ready.checks.every(c=>c.passed===true ||
      (c.passed===false && ['CHAPTER','KNOWLEDGE_POINT','SOURCE'].includes(c.code))),'当前状态或必要依据不符。')
  need(text(q.stemHtml) && text(q.answerHtml),'缺少完整题面或答案。')
  need(!q.hasImage && !q.assetIds?.length && !/<(?:img|table|svg|canvas)\b/i.test(q.stemHtml+q.answerHtml),
    '含图表，当前打卡制作端无法完整排印，请先核图。')
  return {...row,stem:q.stemHtml,answer:q.answerHtml,contentHash:q.contentHash,draft:q.status==='DRAFT'}
}
export function makePlan(rows,sourceId) {
  need(rows.length && decimal(sourceId),'请先核对卷版、来源和选择。')
  const paper=rows[0].materialId+'@'+rows[0].structureVersion
  need(rows.every((r,i)=>paper===r.materialId+'@'+r.structureVersion && r.number>(rows[i-1]?.number||0)
    && decimal(r.questionId) && decimal(r.rowVersion,true) && /^[a-f0-9]{64}$/.test(r.contentHash))
    && new Set(rows.map(r=>r.slotId)).size===rows.length && new Set(rows.map(r=>r.questionId)).size===rows.length,
  '题位、题序或题版未核实。')
  return [{ paper,sourceId,include:rows.map(r=>r.number),
    expected:Object.fromEntries(rows.map(r=>[r.number,[r.questionId,r.rowVersion,r.contentHash]])) }]
}
