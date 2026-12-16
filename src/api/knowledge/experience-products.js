import request from '@/utils/request'

const directory = id => '/knowledge/experiences/' + encodeURIComponent(String(id)) + '/products'
const member = (id, productId) => directory(id) + '/' + encodeURIComponent(String(productId))

export const listExperienceProducts = (id, params) =>
  request({ url: directory(id), method: 'get', params })

export const getExperienceProductBinding = (id, productId) =>
  request({ url: member(id, productId), method: 'get' })

export const saveExperienceProductBinding = (id, productId, data) =>
  request({ url: member(id, productId), method: 'put', data })
