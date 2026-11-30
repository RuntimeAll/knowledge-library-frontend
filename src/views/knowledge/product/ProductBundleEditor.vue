<template>
  <el-dialog v-model="open" title="配套内容归属" width="850px" append-to-body :close-on-click-modal="!saving">
    <el-alert title="题目／主内容保留在这份成品下。答案挂到对应主内容，保存后形成固定配套版本。" type="info" :closable="false" class="mb8" />
    <el-alert v-if="pending" title="上次提交结果待核对。请重试原提交，系统按原键查回。" type="warning" :closable="false" class="mb8" />
    <el-alert v-if="error" :title="error" type="error" :closable="false" class="mb8" />
    <el-form label-width="95px" :disabled="saving || !!pending">
      <el-form-item label="主成品">{{ work?.title }}</el-form-item>
      <el-form-item label="添加文件"><record-picker v-model="selectedIds" type="product" :exclude-ids="files.map(file => file.productId)" :disabled="saving || !!pending" @change="addSelected" /></el-form-item>
      <el-form-item label="配套依据"><el-input v-model="note" type="textarea" :rows="2" maxlength="1000" placeholder="说明这些文件与当前题目的配套关系" /></el-form-item>
    </el-form>
    <el-table :data="files" row-key="productId">
      <el-table-column label="文件" min-width="240"><template #default="{ row }">{{ row.fileName || row.title || '已选文件' }}</template></el-table-column>
      <el-table-column label="内容类型" width="200"><template #default="{ row }"><span v-if="row.role === 'MAIN'">题目／主内容</span><el-select v-else v-model="row.role" :disabled="saving || !!pending"><el-option v-for="role in childRoles" :key="role.value" :label="role.label" :value="role.value" /></el-select></template></el-table-column>
      <el-table-column label="操作" width="80"><template #default="{ row }"><el-button v-if="row.role !== 'MAIN'" link type="danger" :disabled="saving || !!pending" @click="remove(row)">移除</el-button></template></el-table-column>
    </el-table>
    <template #footer><el-button type="primary" :loading="saving" @click="save">{{ pending ? '重试原提交' : '保存配套' }}</el-button><el-button :disabled="saving" @click="open = false">关闭</el-button></template>
  </el-dialog>
</template>
<script setup>
import { ElMessage } from 'element-plus'
import { registerProductWork } from '@/api/knowledge/product-library'
import { isConfirmedBusinessError } from '@/utils/business-error'
import useUserStore from '@/store/modules/user'
import RecordPicker from '../components/RecordPicker.vue'
import { fileRoles, libraryCommand, pendingKey, readPending, registrationPayload } from './libraryState'
const emit = defineEmits(['saved'])
const open = ref(false), saving = ref(false), error = ref(''), work = ref(null), files = ref([]), selectedIds = ref([]), note = ref(''), pending = ref(null)
const user = useUserStore(), childRoles = fileRoles.filter(role => role.value !== 'MAIN')
const storageKey = computed(() => pendingKey(user.id, 'register', work.value?.id || ''))
let generation = 0
function show(value) {
  generation++
  saving.value = false
  work.value = { ...value }
  files.value = (value.currentVersion?.files || []).map(file => ({ ...file }))
  selectedIds.value = []
  note.value = ''
  pending.value = readPending(sessionStorage, storageKey.value)
  if (pending.value) {
    files.value = pending.value.editor?.files || pending.value.payload.files.map(file => ({ ...files.value.find(current => String(current.productId) === String(file.productId)), ...file }))
    note.value = pending.value.payload.note || ''
  }
  error.value = ''
  open.value = true
}
function addSelected(rows) {
  for (const row of rows) {
    if (files.value.some(file => String(file.productId) === String(row.id))) continue
    const role = { INLINE_ANSWER: 'ANSWER_INLINE', ANSWER_ONLY: 'ANSWER_ONLY' }[row.profile?.audienceRole] || 'ATTACHMENT'
    files.value.push({ productId: String(row.id), title: row.title, role })
  }
}
function remove(row) {
  files.value = files.value.filter(file => file !== row)
  selectedIds.value = selectedIds.value.filter(id => String(id) !== String(row.productId))
}
async function save() {
  if (saving.value) return
  const ticket = generation, key = storageKey.value
  error.value = ''
  try {
    if (!pending.value) {
      const command = { ...libraryCommand(null, registrationPayload(work.value, files.value, note.value)), editor: { files: files.value } }
      sessionStorage.setItem(key, JSON.stringify(command))
      pending.value = command
    }
    saving.value = true
    await registerProductWork(pending.value.payload)
    sessionStorage.removeItem(key)
    if (ticket !== generation) return
    pending.value = null
    ElMessage.success('配套内容已保存')
    open.value = false
    emit('saved')
  } catch (failure) {
    if (isConfirmedBusinessError(failure)) sessionStorage.removeItem(key)
    if (ticket !== generation) return
    error.value = failure.message || '保存结果待核对，请重试原提交'
    if (isConfirmedBusinessError(failure)) pending.value = null
  } finally { if (ticket === generation) saving.value = false }
}
watch(() => [user.id, user.token], () => { generation++; saving.value = false; open.value = false; work.value = null; files.value = []; pending.value = null })
onBeforeUnmount(() => { generation++ })
defineExpose({ show })
</script>
