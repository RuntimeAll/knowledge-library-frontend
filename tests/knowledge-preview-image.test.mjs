import assert from 'node:assert/strict'
import test from 'node:test'
import {
  inlinePreviewImage, isInlinePreviewImage, isStaticPreviewSvg, legacyPreviewImage, rasterImageType
} from '../src/views/knowledge/components/previewImage.js'

test('依据实际图像字节识别本机 octet-stream 题图', () => {
  const header = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)
  assert.equal(rasterImageType(header), 'image/png')
  assert.equal(rasterImageType(Uint8Array.of(0xff, 0xd8, 0xff)), 'image/jpeg')
  assert.equal(rasterImageType(Buffer.from('GIF89a')), 'image/gif')
  assert.equal(rasterImageType(Buffer.from('RIFF0000WEBP')), 'image/webp')
  assert.equal(rasterImageType(header.slice(0, 4)), '')
  assert.equal(rasterImageType(Buffer.from('<html>业务异常</html>')), '')
})

test('限制源图大小、元数据类型和 SVG 用途，拒绝伪装成题图的文本', async () => {
  assert.ok(isInlinePreviewImage({ contentType: 'image/png', fileSize: '1234' }))
  assert.ok(!isInlinePreviewImage({ contentType: 'image/png', fileSize: '8388609' }))
  assert.ok(!isInlinePreviewImage({ contentType: 'application/pdf', fileSize: '1234' }))
  assert.ok(!isInlinePreviewImage({ contentType: 'image/svg+xml', fileSize: '1234', purpose: 'PRODUCT_ORIGINAL' }))
  const payload = new Blob(['{"code":403}'], { type: 'application/octet-stream' })
  await assert.rejects(inlinePreviewImage(payload, { contentType: 'image/png', fileSize: String(payload.size) }), /声明类型/)
  await assert.rejects(inlinePreviewImage(payload, { contentType: 'image/png', fileSize: '0' }), /大小或类型/)
  assert.equal(isStaticPreviewSvg('<!DOCTYPE svg [<!ENTITY risky SYSTEM "urn:blocked">]><svg/>'), false)
})

test('签名预览只允许 http(s) 图片 URL', () => {
  assert.equal(legacyPreviewImage({ url: 'https://oss.example/a.png?sign=1', contentType: 'image/png' }),
    'https://oss.example/a.png?sign=1')
  assert.throws(() => legacyPreviewImage({ url: 'data:text/html,foreign', contentType: 'image/png' }))
  assert.throws(() => legacyPreviewImage({ url: 'https://oss.example/a.pdf', contentType: 'application/pdf' }))
})
