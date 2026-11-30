import request from '@/utils/request'

export function getPipelineEvidence(runId, artifactId) {
  return request({ url: `/knowledge/pipeline/jobs/${encodeURIComponent(runId)}/evidence/${encodeURIComponent(artifactId)}`, method: 'get', responseType: 'blob' })
}
