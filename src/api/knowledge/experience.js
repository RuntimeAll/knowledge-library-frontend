import request from '@/utils/request'

const api = (url, method = 'get', data, params) => request({ url: `/knowledge${url}`, method, data, params })
export const listExperiences = params => api('/experiences', 'get', undefined, params)
export const getExperience = id => api(`/experiences/${id}`)
export const saveExperience = data => api('/experiences', data.id ? 'put' : 'post', data)
export const getExperienceDeleteBlockers = id => api(`/experiences/${id}/delete-blockers`)
export const removeExperience = id => api(`/experiences/${id}`, 'delete')
export const listExperienceVersions = (id, params) => api(`/experiences/${id}/versions`, 'get', undefined, params)
export const getExperienceVersion = id => api(`/experience-versions/${id}`)
export const getTemplateArchivedSample = (id, templateVersionId) => api(
  `/experiences/${id}/archived-sample`, 'get', undefined, { templateVersionId }
)
export const getTemplateOptions = params => api('/experience-versions/options', 'get', undefined, params)
export const saveExperienceVersion = (experienceId, data) => {
  if (data.id) return api(`/experience-versions/${data.id}`, 'put', data)
  if (data.idempotencyKey) {
    return request({ url: `/knowledge/experiences/${experienceId}/versions`, method: 'post', data, headers: { repeatSubmit: false } })
  }
  return api(`/experiences/${experienceId}/versions`, 'post', data)
}
export const removeExperienceVersion = id => api(`/experience-versions/${id}`, 'delete')
export const publishExperienceVersion = (id, rowVersion, expectedDefinitionHash) => api(
  `/experience-versions/${id}/publish`, 'post',
  expectedDefinitionHash === undefined ? { rowVersion } : { rowVersion, expectedDefinitionHash }
)
export const validateRender = data => request({ url: '/knowledge/render/validate', method: 'post', data, headers: { repeatSubmit: false } })
export const createRenderJob = data => request({ url: '/knowledge/render/jobs', method: 'post', data, timeout: 120000, headers: { repeatSubmit: false } })
export const listRenderJobs = params => api('/render/jobs', 'get', undefined, params)
export const getRenderJob = id => api(`/render/jobs/${id}`)
export const retryRenderJob = id => request({ url: `/knowledge/render/jobs/${id}/retry`, method: 'post', headers: { repeatSubmit: false } })
export const getRenderOutputBlob = (id, outputKey, kind = 'pdf') => request({ url: `/knowledge/render/jobs/${id}/outputs/${encodeURIComponent(outputKey)}`, method: 'get', params: { kind }, responseType: 'blob', timeout: 120000 })
