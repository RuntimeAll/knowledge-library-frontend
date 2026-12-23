import request from '@/utils/request'

export async function readDelivery(productId,params) {
  const result=await request({url:'/knowledge/product/'+encodeURIComponent(productId)+'/delivery',method:'get',params})
  if (result?.code!==200 || !result.data) throw new Error('缺少成品回执')
  return result.data
}
