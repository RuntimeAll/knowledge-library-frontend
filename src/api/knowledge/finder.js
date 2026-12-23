import request from '@/utils/request'

const base = '/knowledge/question/find'
async function send(config) {
  const response = await request(config)
  if (response?.code !== 200 || response.data == null) throw new Error('找题服务未返回可核对的数据。')
  return response.data
}

// These POSTs are reads. A second identical query is required immediately before picking.
// Do not store the teacher's search in the shared write-deduplication cache.
const read = (suffix, data) => send({ url: base + suffix, method: 'post', data, headers: { repeatSubmit: false } })
export const findQuestions = data => read('', data)
export const findDetail = data => read('/detail', data)
export const aliasOptions = params => send({ url: base + '/options', method: 'get', params })
export const addAlias = data => send({ url: base + '/alias', method: 'post', data })
export const retireAlias = (type, id) => {
  if (!['KP', 'METHOD'].includes(type) || !/^[1-9]\d*$/.test(id)) throw new Error('无法核对待撤回的别名。')
  return send({ url: base + '/alias/' + type + '/' + id + '/retire', method: 'post' })
}
