<template>
  <el-dialog v-model="open" title="关联成品" width="680px" append-to-body :close-on-click-modal="!saving">
    <el-alert v-if="pending" title="上次提交结果待核对。重试将使用同一提交，不会另建关联。" type="warning" :closable="false" class="mb8" />
    <el-alert v-if="error" :title="error" type="error" :closable="false" class="mb8" />
    <el-form :model="form" label-width="100px" :disabled="saving || !!pending">
      <el-form-item label="关联资料"><product-work-picker v-model="form.other" :exclude-ids="work ? [work.id] : []" :disabled="saving || !!pending" /></el-form-item>
      <el-form-item label="关联方式"><el-radio-group v-model="form.type"><el-radio value="RELATED">相关资料</el-radio><el-radio value="DERIVED">本成品由它改编</el-radio></el-radio-group></el-form-item>
      <el-form-item v-if="form.type === 'DERIVED' && form.other" label="引用版本">{{ form.other.currentVersionNo ? `基于“${form.other.title}”第 ${form.other.currentVersionNo} 版` : '引用版本已在原提交中固定' }}</el-form-item>
      <el-form-item label="关联依据"><el-input v-model="form.note" type="textarea" :rows="3" maxlength="1000" placeholder="说明参考关系或实际改编依据" /></el-form-item>
    </el-form>
    <template #footer><el-button type="primary" :loading="saving" @click="save">{{ pending ? '重试原提交' : '保存关联' }}</el-button><el-button :disabled="saving" @click="open = false">关闭</el-button></template>
  </el-dialog>
</template>
<script setup>
import { ElMessage } from 'element-plus'
import { relateProductWorks } from '@/api/knowledge/product-library'
import { isConfirmedBusinessError } from '@/utils/business-error'
import useUserStore from '@/store/modules/user'
import ProductWorkPicker from './ProductWorkPicker.vue'
import { libraryCommand, pendingKey, readPending, relationPayload } from './libraryState'
const emit = defineEmits(['saved'])
const open = ref(false), saving = ref(false), error = ref(''), work = ref(null), pending = ref(null)
const form = reactive({ other: null, type: 'RELATED', note: '' }), user = useUserStore()
const storageKey = computed(() => pendingKey(user.id, 'relation', work.value?.id || ''))
let generation = 0
function show(value) {
  generation++
  saving.value = false
  work.value = { ...value }
  Object.assign(form, { other: null, type: 'RELATED', note: '' })
  pending.value = readPending(sessionStorage, storageKey.value)
  if (pending.value) Object.assign(form, { other: pending.value.editor?.other || { id: pending.value.payload.workId, title: '上次所选资料' }, type: pending.value.payload.type, note: pending.value.payload.note || '' })
  error.value = ''
  open.value = true
}
async function save() {
  if (saving.value) return
  const ticket = generation, key = storageKey.value
  error.value = ''
  try {
    if (!pending.value) {
      const command = { ...libraryCommand(null, relationPayload(work.value, form.other, form.type, form.note)), editor: { other: form.other } }
      sessionStorage.setItem(key, JSON.stringify(command))
      pending.value = command
    }
    saving.value = true
    await relateProductWorks(work.value.id, pending.value.payload)
    sessionStorage.removeItem(key)
    if (ticket !== generation) return
    pending.value = null
    ElMessage.success('关联已保存')
    open.value = false
    emit('saved')
  } catch (failure) {
    if (isConfirmedBusinessError(failure)) sessionStorage.removeItem(key)
    if (ticket !== generation) return
    error.value = failure.message || '保存结果待核对，请重试原提交'
    if (isConfirmedBusinessError(failure)) pending.value = null
  } finally { if (ticket === generation) saving.value = false }
}
watch(() => [user.id, user.token], () => { generation++; saving.value = false; open.value = false; work.value = null; pending.value = null })
onBeforeUnmount(() => { generation++ })
defineExpose({ show })
</script>
