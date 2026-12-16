import request from '@/utils/request'
import { saveAs } from 'file-saver'
import { businessError } from '@/utils/business-error'

const path = '/knowledge/product-library'
const part = value => encodeURIComponent(String(value))
export const removeProductFromLibrary = (productId, rowVersion) => request({
  url: `/knowledge/product/${part(productId)}/from-library`,
  method: 'delete',
  params: { rowVersion }
})
export const getProductResourceTypes = () => request({ url: `${path}/options`, method: 'get' })
export const listProductWorks = params => request({ url: `${path}/list`, method: 'get', params })
export const getProductWork = id => request({ url: `${path}/${part(id)}`, method: 'get' })
export const listProductWorkVersions = (id, params) => request({ url: `${path}/${part(id)}/versions`, method: 'get', params })
export const getProductWorkVersion = (id, versionId) => request({ url: `${path}/${part(id)}/versions/${part(versionId)}`, method: 'get' })
export const registerProductWork = data => request({ url: `${path}/register`, method: 'post', data, headers: { repeatSubmit: false } })
export const relateProductWorks = (id, data) => request({ url: `${path}/${part(id)}/relations`, method: 'post', data, headers: { repeatSubmit: false } })
export const archiveProductFile = (externalKey, product) => request({ url: '/knowledge/agent/product', method: 'post', data: { externalKey, product }, headers: { repeatSubmit: false } })
export async function getProductWorkFile(id, fileId) {
  const blob = await request({ url: `${path}/${part(id)}/files/${part(fileId)}`, method: 'get', responseType: 'blob', timeout: 120000 })
  if (blob.type?.includes('json')) throw businessError(JSON.parse(await blob.text()), '文件读取失败')
  return blob
}
export async function downloadProductWorkFile(id, file) {
  const blob = await getProductWorkFile(id, file.id)
  saveAs(blob, file.fileName || '成品文件')
}
