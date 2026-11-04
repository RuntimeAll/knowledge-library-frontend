<template>
  <section>
    <el-alert title="网盘由Agent上传。每个网盘文件需对应本资料的实际成品版本；同名文件不能作为核实依据。" type="info" :closable="false" class="mb8" />
    <el-button :disabled="disabled" @click="addShare">添加网盘分享</el-button>
    <el-card v-for="(share, index) in modelValue" :key="index" class="share-card" shadow="never">
      <template #header><div class="header"><strong>网盘分享 {{ index + 1 }}</strong><el-button link type="danger" :disabled="disabled" @click="publish(modelValue.filter((_, i) => i !== index))">移除分享</el-button></div></template>
      <el-form label-width="100px" :disabled="disabled">
        <el-form-item label="分享地址"><el-input :model-value="share.shareUrl" placeholder="https://pan.baidu.com/s/..." maxlength="2048" @update:model-value="value => patch(index, { shareUrl: value.trim() })" /></el-form-item>
        <el-form-item label="提取码"><el-input :model-value="share.extractionCode" maxlength="32" @update:model-value="value => patch(index, { extractionCode: value || null })" /></el-form-item>
        <el-form-item label="远端分享ID"><el-input :model-value="share.remoteShareId" placeholder="未知可留空" maxlength="128" @update:model-value="value => patch(index, { remoteShareId: value || null })" /></el-form-item>
      </el-form>
      <el-button :disabled="disabled || !products.length" @click="addFile(index)">添加对应文件</el-button>
      <div v-for="(file, fileIndex) in share.files" :key="fileIndex" class="file">
        <el-form label-width="100px" :disabled="disabled">
          <el-form-item label="对应成品"><el-select :model-value="file.productId" placeholder="选择本资料成品" @update:model-value="value => filePatch(index, fileIndex, { productId: value })"><el-option v-for="product in products" :key="product.productId" :value="product.productId" :label="product.title || `成品 ${product.productId}`" /></el-select></el-form-item>
          <el-form-item label="网盘文件名"><el-input :model-value="file.remoteFileName" maxlength="500" @update:model-value="value => filePatch(index, fileIndex, { remoteFileName: value })" /></el-form-item>
          <el-form-item label="远端路径"><el-input :model-value="file.remotePath" placeholder="未知可留空" maxlength="2048" @update:model-value="value => filePatch(index, fileIndex, { remotePath: value || null })" /></el-form-item>
          <el-form-item label="远端文件ID"><el-input :model-value="file.remoteFileId" placeholder="未知可留空" maxlength="128" @update:model-value="value => filePatch(index, fileIndex, { remoteFileId: value || null })" /></el-form-item>
          <el-form-item label="文件字节数"><el-input :model-value="file.remoteFileSize" placeholder="实际核实值，未知可留空" @update:model-value="value => filePatch(index, fileIndex, { remoteFileSize: value.trim() || null })" /></el-form-item>
          <el-form-item label="核实依据"><el-input :model-value="file.verificationNote" type="textarea" :rows="2" maxlength="1000" placeholder="填写上传回执或文件核对依据" @update:model-value="value => filePatch(index, fileIndex, { verificationNote: value })" /></el-form-item>
          <el-form-item label="对应关系"><el-checkbox :model-value="file.mappingStatus === 'VERIFIED'" @change="value => filePatch(index, fileIndex, { mappingStatus: value ? 'VERIFIED' : 'PENDING' })">已核实为该成品文件</el-checkbox></el-form-item>
        </el-form>
        <el-button link type="danger" :disabled="disabled" @click="patch(index, { files: share.files.filter((_, i) => i !== fileIndex) })">移除此文件对应</el-button>
      </div>
    </el-card>
  </section>
</template>
<script setup>
import { ordered } from '../publicationState'
const props = defineProps({ modelValue: { type: Array, required: true }, products: { type: Array, required: true }, disabled: Boolean })
const emit = defineEmits(['update:modelValue'])
function publish(items) { emit('update:modelValue', ordered(items)) }
function patch(index, values) { publish(props.modelValue.map((item, i) => i === index ? { ...item, ...values } : item)) }
function filePatch(index, position, values) { patch(index, { files: props.modelValue[index].files.map((item, i) => i === position ? { ...item, ...values } : item) }) }
function addShare() { publish([...props.modelValue, { shareUrl: '', extractionCode: null, remoteShareId: null, sortOrder: props.modelValue.length + 1, files: [] }]) }
function addFile(index) { patch(index, { files: [...props.modelValue[index].files, { productId: '', remoteFileId: null, remotePath: null, remoteFileName: '', remoteFileSize: null, mappingStatus: 'PENDING', verificationNote: null }] }) }
</script>
<style scoped>.share-card{margin-top:15px}.header{display:flex;align-items:center;justify-content:space-between}.file{margin-top:15px;padding:16px;background:#f8f9fb;border:1px solid #e4e7ed;border-radius:6px}</style>
