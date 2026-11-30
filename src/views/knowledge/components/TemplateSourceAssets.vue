<template>
  <section class="source-assets">
    <h3>源文件与使用规则</h3>
    <el-alert title="上传或登记真实原件，保存模板草稿后建立引用。源文件仅下载或按纯文本阅读；HTML、脚本与交互课件不会在后台执行。" type="info" :closable="false" />
    <el-row v-if="!readonly" :gutter="12" class="mt8">
      <el-col :span="8"><el-input v-model="resourceKey" :disabled="busy || disabled" placeholder="资源键，如 template.main" maxlength="128" /></el-col>
      <el-col :span="8"><el-input v-model="assetId" :disabled="busy || disabled" placeholder="已有真实资产编号" @keyup.enter="linkAsset()" /></el-col>
      <el-col :span="8"><el-button v-hasPermi="['knowledge:asset:query']" :loading="linking" :disabled="busy || disabled || modelValue.length >= 64" @click="linkAsset()">登记已有原件</el-button></el-col>
      <el-col :span="24" class="mt8"><el-upload :show-file-list="false" :auto-upload="false" :on-change="upload" :disabled="busy || disabled || modelValue.length >= 64"><el-button v-hasPermi="['knowledge:asset:upload']" type="primary" plain :loading="uploading" :disabled="busy || disabled || modelValue.length >= 64">上传源原件并登记</el-button><template #tip><div class="form-note">先填写唯一资源键。每个版本最多64个文件；只关联 READY 资产，登记时读回 SHA-256。</div></template></el-upload></el-col>
    </el-row>
    <el-table v-loading="loading" :data="modelValue" empty-text="尚未登记源文件" class="mt8">
      <el-table-column label="资源键" prop="resourceKey" min-width="150" show-overflow-tooltip />
      <el-table-column label="原件" min-width="180"><template #default="{ row }"><div>{{ detail(row)?.originalName || '未读取文件名' }}</div><small>资产 {{ row.assetId }}</small></template></el-table-column>
      <el-table-column label="当前状态" width="120"><template #default="{ row }">{{ errors[row.assetId] ? '读取失败' : detail(row)?.status || '待读取' }}</template></el-table-column>
      <el-table-column label="保存的 SHA-256" min-width="210"><template #default="{ row }"><code>{{ row.sha256 || '未记录' }}</code><div v-if="detail(row)?.sha256 && row.sha256 && detail(row).sha256 !== row.sha256" class="hash-error">当前资产哈希与模板引用不符</div></template></el-table-column>
      <el-table-column label="操作" width="230"><template #default="{ row, $index }"><el-button v-hasPermi="['knowledge:asset:download']" link type="primary" :loading="reading === row.assetId" @click="download(row)">下载原件</el-button><el-button v-if="isText(row)" v-hasPermi="['knowledge:asset:download']" link type="primary" :disabled="!!reading" @click="readText(row)">阅读文本</el-button><el-button v-if="errors[row.assetId]" link type="primary" @click="loadDetails()">重试</el-button><el-button v-if="!readonly" link type="danger" :disabled="busy || disabled" @click="remove($index)">移除引用</el-button></template></el-table-column>
    </el-table>
    <el-dialog v-model="textOpen" :title="textTitle" width="85%" append-to-body destroy-on-close><el-alert title="以下内容按纯文本显示，不执行源代码。" type="info" :closable="false" /><pre class="source-text">{{ sourceText }}</pre><template #footer><el-button @click="textOpen = false">关闭</el-button></template></el-dialog>
  </section>
</template>
<script setup>
import { ElMessage } from 'element-plus'
import { saveAs } from 'file-saver'
import { getAssetBlob, knowledgeRequest, uploadKnowledge } from '@/api/knowledge'
const props = defineProps({ modelValue:{ type:Array, default:() => [] }, readonly:Boolean, disabled:Boolean })
const emit = defineEmits(['update:modelValue', 'busy'])
const resourceKey = ref(''), assetId = ref(''), uploading = ref(false), linking = ref(false), loading = ref(false), metadata = ref({}), errors = ref({}), reading = ref('')
const textOpen = ref(false), textTitle = ref(''), sourceText = ref('')
const busy = computed(() => uploading.value || linking.value)
let generation = 0
watch(busy, value => emit('busy', value))
watch(() => props.modelValue.map(row => String(row.assetId)), loadDetails, { immediate:true })
onBeforeUnmount(() => { ++generation })
const detail = row => metadata.value[row.assetId]
async function loadDetails() {
  const ticket = ++generation
  loading.value = true
  const values = await Promise.all([...new Set(props.modelValue.map(row => String(row.assetId)))].map(async id => {
    try { return { id, value:(await knowledgeRequest(`/asset/${id}`)).data } }
    catch { return { id, error:'无法读取，请检查权限或重试' } }
  }))
  if (ticket !== generation) return
  metadata.value = Object.fromEntries(values.filter(item => item.value).map(item => [item.id, item.value]))
  errors.value = Object.fromEntries(values.filter(item => item.error).map(item => [item.id, item.error]))
  loading.value = false
}
function validateKey() {
  const key = resourceKey.value.trim()
  if (!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(key) || /^(question|output|source|template):/.test(key)) throw new Error('资源键需由字母、数字、点、下划线、冒号或短横线组成，不能使用系统保留前缀')
  if (props.modelValue.some(item => item.resourceKey === key)) throw new Error('资源键已存在，请使用不同名称')
  if (props.modelValue.length >= 64) throw new Error('每个版本最多登记64个源文件')
  return key
}
async function addAsset(id, key) {
  if (!/^[1-9][0-9]*$/.test(String(id))) throw new Error('请填写真实的资产编号')
  const asset = (await knowledgeRequest(`/asset/${id}`)).data
  if (asset?.status !== 'READY' || !/^[a-f0-9]{64}$/i.test(asset.sha256 || '')) throw new Error('只有 READY 且已记录 SHA-256 的真实原件可以登记')
  emit('update:modelValue', [...props.modelValue, { resourceKey:key, assetId:String(asset.assetId), assetRole:'TEMPLATE_SOURCE', sha256:asset.sha256 }])
  resourceKey.value = ''; assetId.value = ''
  ElMessage.success('原件已登记，请保存模板草稿完成关联')
}
async function linkAsset() {
  if (props.readonly || props.disabled || busy.value) return
  let key
  try { key = validateKey() } catch (error) { ElMessage.error(error.message); return }
  linking.value = true
  try { await addAsset(assetId.value.trim(), key) }
  catch (error) { ElMessage.error(error.message || '原件登记失败') }
  finally { linking.value = false }
}
async function upload(file) {
  if (props.readonly || props.disabled || busy.value) return
  let key
  try { key = validateKey() } catch (error) { ElMessage.error(error.message); return }
  uploading.value = true
  try { const result = await uploadKnowledge('/asset/upload', file.raw, { purpose:'IMPORT_RESOURCE' }); await addAsset(result.data.assetId, key) }
  catch (error) { ElMessage.error(error.message || '源文件上传失败') }
  finally { uploading.value = false }
}
function remove(index) { emit('update:modelValue', props.modelValue.filter((_, position) => position !== index)) }
function isText(row) { const asset = detail(row); return /^(text\/|application\/(json|xml|javascript))/.test(asset?.contentType || '') || /\.(txt|md|json|html?|css|js|mjs|py|xml|svg|yaml|yml|csv)$/i.test(asset?.originalName || '') }
async function verifiedBlob(row) {
  const asset = (await knowledgeRequest(`/asset/${row.assetId}`)).data
  if (asset?.status !== 'READY') throw new Error('原件当前不可下载')
  if (row.sha256 && row.sha256 !== asset.sha256) throw new Error('当前原件与模板保存的 SHA-256 不符，请核对后重试')
  const blob = await getAssetBlob(row.assetId)
  const bytes = await blob.arrayBuffer()
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), byte => byte.toString(16).padStart(2, '0')).join('')
  if (digest !== (row.sha256 || asset.sha256)) throw new Error('下载字节与资产 SHA-256 不符，请重试')
  return { blob, asset }
}
async function download(row) {
  if (reading.value) return
  reading.value = row.assetId
  try { const { blob, asset } = await verifiedBlob(row); saveAs(blob, asset.originalName || row.resourceKey) }
  catch (error) { ElMessage.error(error.message || '下载失败') }
  finally { reading.value = '' }
}
async function readText(row) {
  if (reading.value) return
  if (Number(detail(row)?.fileSize) > 2 * 1024 * 1024) { ElMessage.warning('文本超过2 MB，请下载原件阅读'); return }
  reading.value = row.assetId
  try {
    const { blob, asset } = await verifiedBlob(row)
    if (blob.size > 2 * 1024 * 1024) throw new Error('文本超过2 MB，请下载原件阅读')
    sourceText.value = await blob.text(); textTitle.value = `${asset.originalName || row.resourceKey} · 纯文本`; textOpen.value = true
  } catch (error) { ElMessage.error(error.message || '文本读取失败') }
  finally { reading.value = '' }
}
</script>
<style scoped>
.source-assets{margin-top:16px}.form-note{font-size:13px;color:#606266;line-height:1.8}.source-assets code{font-size:11px;overflow-wrap:anywhere}.hash-error{color:#f56c6c}.source-text{white-space:pre-wrap;overflow-wrap:anywhere;max-height:65vh;overflow:auto;font-size:13px;line-height:1.6}
</style>
