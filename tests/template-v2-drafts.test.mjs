import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  newV2Definition, parseV2Definition, templateV2Types, V2_TEMPLATE_SCHEMA, v2DraftPayload
} from '../src/views/knowledge/experience/template-v2-drafts.js'

test('each new template starts with its own valid profile and mandatory components', () => {
  for (const type of Object.keys(templateV2Types)) {
    const definition = parseV2Definition(JSON.stringify(newV2Definition(type)))
    assert.equal(definition.profile.type, type)
    assert(definition.profile.requiredComponents.every(kind => definition.components.some(item => item.kind === kind && item.enabled)))
    assert.equal(new Set(definition.components.map(item => item.order).filter(Boolean)).size,
      definition.components.filter(item => item.order).length)
    if (type === 'WORKBOOK') assert.equal(definition.profile.tocRule.maxDepth, 3)
    if (type === 'DAILY_CHECKIN') assert.equal(definition.fieldSchema[1].derive.from, 'startDate')
  }
})

test('copy payload does not send the previous definition metadata or stringify asset IDs from numbers', () => {
  const assetId = '90071992547409931'
  const definition = parseV2Definition(JSON.stringify({
    ...newV2Definition(), status: 'PUBLISHED', templateId: '26', versionNo: 4, definitionHash: 'a'.repeat(64),
    resources: [{ resourceKey: 'logo', assetId, sha256: '1'.repeat(64) }]
  }))
  const creation = { expectedVersionNo: 6, idempotencyKey: 'stable-draft-key' }
  const payload = v2DraftPayload({ changeNote: '复制' }, definition, creation)
  assert.equal(payload.schemaVersion, V2_TEMPLATE_SCHEMA)
  assert.equal(payload.expectedVersionNo, 6)
  assert.equal(payload.idempotencyKey, 'stable-draft-key')
  assert.equal(payload.v2Definition.versionNo, undefined)
  assert.equal(payload.v2Definition.definitionHash, undefined)
  assert.equal(payload.v2Definition.status, undefined)
  assert.deepEqual(payload.assets, [{ resourceKey: 'logo', assetId }])
  const updatePayload = v2DraftPayload({ id: assetId, rowVersion: '7' }, definition, creation)
  assert.equal(updatePayload.id, assetId)
  assert.equal(updatePayload.rowVersion, '7')
  assert.equal(updatePayload.idempotencyKey, undefined)
  assert.equal(updatePayload.expectedVersionNo, undefined)
})

test('malformed documents and numeric asset IDs are rejected', () => {
  assert.throws(() => parseV2Definition('{'), /JSON 格式/)
  assert.throws(() => parseV2Definition('{"schemaVersion":"kb-template/v2"}'), /填写用途/)
  assert.throws(() => parseV2Definition(JSON.stringify({
    ...newV2Definition(), resources: [{ resourceKey: 'logo', assetId: 12, sha256: '1'.repeat(64) }]
  })), /字符串资产编号/)
})
