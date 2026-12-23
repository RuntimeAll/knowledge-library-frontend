import request from '@/utils/request'

export const getMaterialCandidates = (id, params) => request({
  url: `/knowledge/material/${encodeURIComponent(id)}/candidates`, method: 'get', params
})
export const validateMaterial = id => request({ url: `/knowledge/material/${encodeURIComponent(id)}/validate`, method: 'get' })
export const getMaterialComparison = (id, params) => request({
  url: `/knowledge/material/${encodeURIComponent(id)}/comparison`, method: 'get', params
})

export const getCompositionVersion = (id, structureVersion) => request({
  url: `/knowledge/material/${encodeURIComponent(id)}/versions/${encodeURIComponent(structureVersion)}`,
  method: 'get'
})

export const listCompositions = params => request({ url: '/knowledge/material/compositions', method: 'get', params })
export const listCompositionVersions = (id, params) => request({
  url: `/knowledge/material/${encodeURIComponent(id)}/versions`, method: 'get', params
})

export const getMaterialPreviewFile = (id, params) => request({
  url: `/knowledge/material/${encodeURIComponent(id)}/preview`, method: 'get', params
})

export const submitComposition = data => request({
  url: '/knowledge/material/composition-operations', method: 'post', data
})

export const deleteCompositionDraft = (id, expectedStructureVersion) => request({
  url: `/knowledge/material/compositions/${encodeURIComponent(id)}`, method: 'delete', params: { expectedStructureVersion }
})

// Current question content is verified separately from the position on an old exam.
export const readQuestionScope = (id, version, params) => request({
  url: `/knowledge/material/${encodeURIComponent(id)}/versions/${encodeURIComponent(version)}/question-scope`,
  method: 'get', params
})
export const readPaperSource = (id, version) => request({
  url: `/knowledge/material/${encodeURIComponent(id)}/versions/${encodeURIComponent(version)}/origin`,
  method: 'get'
})
