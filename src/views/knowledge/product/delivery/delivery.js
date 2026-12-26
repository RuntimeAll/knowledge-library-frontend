const pos = x => Number.isSafeInteger(x) && x > 0
const str = x => typeof x === 'string' && !!x.trim()
const part = k => str(k) && /^[A-Za-z0-9_.-]{1,64}$/.test(k)
const hash = s => str(s) && /^[a-f0-9]{64}$/.test(s)
export function decimal(x,zero=false) {
  return (typeof x==='string' || Number.isSafeInteger(x)) && /^(0|[1-9]\d{0,18})$/.test(String(x))
    && BigInt(x) <= 9223372036854775807n && (zero || String(x)!=='0')
}
export function need(ok,message='回执与这份文件不符，请重读原件。') {
  if (!ok) throw Object.assign(new Error(message),{delivery:true})
}
export function explain(err) {
  if (err?.delivery) return err.message
  const code = err?.businessCode ?? err?.code
  if (code === 403) return '权限不足，未改用其他入口。'
  if (code === 409) return '版本或摘要不符，请重查原件。'
  return '读取未完成，请核对权限与版本后重试。'
}
export const gaps = {
  ROSTER_MISSING:'未登记题单', OFFICIAL_ROSTER_NOT_FROZEN:'未正式冻结题单', REVISION_MISSING:'部分修订号未登记',
  QUESTION_FORBIDDEN:'无权查看题位', TEMPLATE_FORBIDDEN:'无权查看模板', MATERIAL_FORBIDDEN:'无权查看原卷',
  ASSET_FORBIDDEN:'无权查看原件信息', DOWNLOAD_FORBIDDEN:'无权取件', MANUAL_BINDING_ONLY:'模板仅管理关联',
  QUESTION_UNBOUND:'部分题位待绑定', TEMPLATE_MISSING:'未登记模板', PAGES_MISSING:'部分页码未登记',
  TEMPLATE_AMBIGUOUS:'模板关联待核', TEMPLATE_VERSION_MISSING:'模板版本未登记', FILE_UNAVAILABLE:'原件待核',
  EVIDENCE_INVALID:'制作依据无效', SNAPSHOT_INVALID:'本版记录无效', SEPARATE_EXTERNAL_ROSTER:'另有外部题单',
  LAYOUT_UNKNOWN:'排印方式待核', SOURCE_SLOT_MISSING:'原题位未登记', PAGE_MISSING:'页码未登记'
}
export function filePin(file,workId,versionId) {
  const work = workId != null || versionId != null || file?.productId != null
  const productId = work ? file?.productId : file?.id
  need(decimal(productId) && decimal(file?.assetId),'缺少成品或原件编号。')
  const pin={productId:String(productId),assetId:String(file.assetId)}
  if (work) {
    need([workId,versionId,file.id].every(str),'作品版本或成员未明确。')
    Object.assign(pin,{workId,versionId,memberId:file.id})
    if (file.sha256 != null) {
      need(hash(file.sha256),'文件摘要无效。')
      pin.sha256=file.sha256
    }
    if (file.size != null) { need(pos(file.size)); pin.size=file.size }
  } else {
    need(pos(file.versionNo),'文件版次未明确。')
    pin.versionNo=file.versionNo
  }
  return pin
}
export function queryOf(pin,priorHash) {
  const {workId,versionId,memberId,versionNo,assetId}=pin
  const query=workId ? {workId,versionId,memberId} : {versionNo,assetId}
  if (priorHash || pin.sha256) query.sha256=priorHash || pin.sha256
  return query
}
function ordinaryRows(rows,raw,missing) {
  if (!rows.some(r=>r?.bindingStatus!=null || r?.clientKey!=null)) return
  need(raw.status==='PARTIAL' && missing.includes('OFFICIAL_ROSTER_NOT_FROZEN') && hash(raw.rosterSha256)
    && pos(raw.pageCount) && new Set(rows.map(r=>r?.slotKey)).size===rows.length,'外部题单或版次有冲突，请核对原件。')
  for (const r of rows) {
    need(r?.basis==='EXTERNAL_ROSTER' && str(r.slotKey) && str(r.clientKey) && !r.sourceSlot && !r.sourcePosition
      && !r.partKey && !r.requiresPartKeys?.length,'题位标识或出处有冲突，请重读本版。')
    if (r.bindingStatus==='UNBOUND') {
      need(missing.includes('QUESTION_UNBOUND') && r.questionId==null && r.questionRowVersion==null
        && r.contentRevisionId==null && r.contentHash==null,'未绑定题位含有题目依据，请核对原件。')
    } else {
      need(r.bindingStatus==='BOUND' && decimal(r.questionRowVersion,true) && hash(r.contentHash),
        '题目行版或摘要不完整，请核对原件。')
    }
  }
}
function validRow(r,index) {
  need(r?.seq===index+1 && (r.bindingStatus==='UNBOUND' || decimal(r.questionId)) && (r.questionRowVersion==null || decimal(r.questionRowVersion,true))
    && (r.contentRevisionId==null || decimal(r.contentRevisionId)) && (r.contentHash==null || hash(r.contentHash))
    && (!r.sourceSlot || (decimal(r.sourceSlot.materialId) && pos(r.sourceSlot.structureVersion) && str(r.sourceSlot.slotId)))
    && (!r.partKey || part(r.partKey)) && [r.sourcePosition,r.page,r.answerPage].every(n=>n==null || pos(n))
    && Array.isArray(r.requiresPartKeys ?? []) && (r.requiresPartKeys ?? []).every(part)
    && ['FROZEN','EXTERNAL_ROSTER'].includes(r.basis),'题位、次序或依据不完整，请核对原件。')
}
export function receiptOf(raw,pin) {
  need(raw && raw.productId===pin.productId && raw.assetId===pin.assetId && pos(raw.versionNo)
    && ['COMPLETE','PARTIAL','UNRECORDED'].includes(raw.status) && (raw.sha256==null || hash(raw.sha256))
    && (raw.size==null || pos(raw.size)))
  if (pin.workId) {
    need(['workId','versionId','memberId'].every(k=>raw[k]===pin[k]),'作品、版本或成员不一致。')
  } else {
    need(raw.versionNo===pin.versionNo && !raw.workId && !raw.memberId && !raw.versionId)
  }
  if (pin.sha256 && raw.sha256) need(pin.sha256===raw.sha256,'摘要不符，请核对所选文件。')
  if (pin.size && raw.size) need(pin.size===raw.size,'文件大小不符。')
  const missing=raw.gaps ?? []
  const items=raw.items ?? []
  need(Array.isArray(missing) && missing.every(str) && Array.isArray(items))
  const blocked=missing.includes('QUESTION_FORBIDDEN')
  const rows=blocked ? [] : items
  need(!(raw.status==='UNRECORDED' && rows.length) && (raw.status!=='COMPLETE' || rows.length>0))
  ordinaryRows(rows,raw,missing)
  rows.forEach((r,index)=>{
    validRow(r,index)
    if (raw.pageCount!=null) need(pos(raw.pageCount) && [r.page,r.answerPage].every(n=>!n || n<=raw.pageCount))
  })
  const kind=raw.download?.kind
  const downloadable=kind===(pin.workId ? 'WORK_MEMBER' : 'ASSET') && hash(raw.sha256)
    && pos(raw.size) && str(raw.fileName) && !missing.some(g=>['DOWNLOAD_FORBIDDEN','ASSET_FORBIDDEN'].includes(g))
  return { ...raw, downloadable, gaps:missing, items:rows, blocked }
}
export function sameFile(next,original) {
  need(next.downloadable && original.downloadable && next.download.kind===original.download.kind
    && ['productId','versionNo','assetId','workId','versionId','memberId','sha256','size','fileName']
      .every(k=>next[k]===original[k]),'取件依据已变，请重读本版。')
}
export async function verifyBytes(blob,record) {
  need(blob?.size===record.size && !/json|html/i.test(blob.type),'文件大小或格式不符，未保存。')
  const body=await blob.arrayBuffer()
  if (/\.pdf$/i.test(record.fileName)) {
    need(new TextDecoder().decode(body.slice(0,5))==='%PDF-','原件不是有效 PDF，未保存。')
  }
  need(globalThis.crypto?.subtle,'当前环境无法核验文件摘要，未保存。')
  const bytes=new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',body))
  need([...bytes].map(v=>v.toString(16).padStart(2,'0')).join('')===record.sha256,'摘要不符，未保存。')
}
