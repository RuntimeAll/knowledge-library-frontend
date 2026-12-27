import request from '@/utils/request'
const resource = '/knowledge/courseware'
export const listCourses = (params, signal) => request({ url: resource + '/list', method: 'get', params, signal })
export const updateCourse = data => request({ url: resource + '/update', method: 'post', data })
export const saveFolder = data => request({ url: resource + '/folder', method: 'post', data })
export function uploadCourse(fields, onUploadProgress) {
  const data = new FormData()
  for (const [key, value] of Object.entries(fields)) {
    if (value != null && value !== '') data.append(key, value)
  }
  return request({ url: resource + '/upload', method: 'post', data,
    headers: { 'Content-Type': 'multipart/form-data', repeatSubmit: false },
    timeout: 180000, onUploadProgress })
}
