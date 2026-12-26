import request from '@/utils/request'

const route = pin => '/knowledge/question/' + pin.questionId
function params(pin) {
  const { rowVersion, contentRevisionId, contentHash, partKey, requiresPartKeys } = pin
  return { rowVersion, contentRevisionId, contentHash, partKey,
    ...(requiresPartKeys.length ? { requiresPartKeys: requiresPartKeys.join(',') } : {}) }
}
async function read(options) {
  const response = await request(options)
  if (response?.code !== 200 || response.data == null) throw new Error('核对请求未取得结果。')
  return response.data
}
// The shared serializer omits empty strings. A whole question must send an explicit partKey=.
function byScope(pin, suffix, extra = {}) {
  const query = new URLSearchParams({ ...params(pin), ...extra })
  return read({ url: route(pin) + suffix + '?' + query.toString(), method:'get' })
}
export const getSolutions = pin => byScope(pin, '/solutions')
export const getImpact = (pin, kind, pageNum) => byScope(pin, '/impact', { kind, pageNum, pageSize:20 })
export const findMethods = (subject, keyword) => read({
  url:'/knowledge/question/teaching/methods', method:'get', params:{ subject, keyword }
})
// These forms contain teacher evidence. The service checks the target version and replay identity.
const post = (url,data) => read({ url, method:'post', data, headers:{ repeatSubmit:false } })
export const saveSolution = data => post(route(data.pin) + '/solutions',data)
export const reviewSolution = (id,data) => post(route(data.pin) + '/solutions/' + id + '/review',data)

export const lookupDefinitions = (subject, keyword, review) => read({
  url: '/knowledge/question/teaching/methods', method: 'get',
  params: { subject, keyword, ...(review ? { view: 'REVIEW' } : {}) }
})
export const methodExamples = params => read({
  url: '/knowledge/question/teaching/examples', method: 'get', params
})
