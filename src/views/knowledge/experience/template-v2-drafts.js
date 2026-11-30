export const V2_TEMPLATE_SCHEMA = 'kb-template/v2'

export const templateV2Types = {
  EXAM: '试卷',
  WORKBOOK: '教辅',
  TOPIC: '专项',
  DAILY_CHECKIN: '每日打卡'
}

export function newV2Definition(type = 'EXAM') {
  const profile = { type, bodyDepth: 3, requiredComponents: ['GLOBAL', 'BODY', 'PAGE_NUMBER'] }
  const components = [
    { kind: 'GLOBAL', enabled: true, config: {
      page: { paper: 'A4', orientation: 'PORTRAIT', marginMm: { top: 18, right: 18, bottom: 18, left: 18 } },
      title: { align: 'CENTER', fontSizePt: 20 }
    } },
    { kind: 'BODY', enabled: true, order: 30, config: { slot: 'sections' } },
    { kind: 'PAGE_NUMBER', enabled: true, scope: 'ALL', config: { anchor: 'BOTTOM_CENTER', format: '第{page}页', startAt: 1 } }
  ]
  const fieldSchema = []
  if (type === 'WORKBOOK') {
    profile.requiredComponents.push('COVER', 'TOC', 'ENDING')
    profile.tocRule = { maxDepth: 3 }
    components.push(
      { kind: 'COVER', enabled: true, order: 10, config: {} },
      { kind: 'TOC', enabled: true, order: 20, config: {} },
      { kind: 'ENDING', enabled: true, order: 40, config: {} }
    )
  }
  if (type === 'DAILY_CHECKIN') {
    fieldSchema.push(
      { key: 'startDate', scope: 'DOCUMENT', type: 'DATE', required: true },
      { key: 'date', scope: 'NODE', type: 'DATE', required: false, nodeLevels: ['DAY'],
        derive: { kind: 'DAY_DATE', from: 'startDate' } }
    )
  }
  return { schemaVersion: V2_TEMPLATE_SCHEMA, profile, fieldSchema, components }
}

export function editableV2Definition(source) {
  return Object.fromEntries(
    ['schemaVersion', 'profile', 'fieldSchema', 'components', 'resources']
      .filter(key => Object.hasOwn(source, key))
      .map(key => [key, source[key]])
  )
}

export function parseV2Definition(text) {
  let definition
  try { definition = JSON.parse(text) }
  catch { throw new Error('版式定义 JSON 格式不正确。') }
  if (!definition || definition.schemaVersion !== V2_TEMPLATE_SCHEMA
    || !Object.hasOwn(templateV2Types, definition.profile?.type)
    || !Array.isArray(definition.components) || !Array.isArray(definition.fieldSchema)) {
    throw new Error('版式定义须使用 v2 协议，填写用途、部件和参数。')
  }
  if (definition.resources !== undefined && (!Array.isArray(definition.resources)
    || definition.resources.some(resource => !resource?.resourceKey
      || typeof resource.assetId !== 'string' || !/^[1-9]\d{0,18}$/.test(resource.assetId)
      || !/^[a-f0-9]{64}$/.test(resource.sha256)))) {
    throw new Error('资源须有资源键、字符串资产编号与 SHA-256。')
  }
  return editableV2Definition(definition)
}

export function v2DraftPayload(form, definition, creation) {
  return {
    ...(form.id ? { id: form.id, rowVersion: form.rowVersion } : creation),
    schemaVersion: V2_TEMPLATE_SCHEMA,
    v2Definition: definition,
    assets: (definition.resources ?? []).map(({ resourceKey, assetId }) => ({ resourceKey, assetId })),
    applicability: form.applicability ?? [],
    changeNote: form.changeNote ?? ''
  }
}
