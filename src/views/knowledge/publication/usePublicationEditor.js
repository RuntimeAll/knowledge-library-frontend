import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import useUserStore from '@/store/modules/user'
import { checkPermi } from '@/utils/permission'
import * as api from '@/api/knowledge/publication'
import { approveGranularityException } from '@/api/knowledge/review'
import { createRequestGeneration } from '@/utils/request-generation'
import { blankPublication, editablePublication, operationKey, commandVersions, isUnsettled, commandIsUnsettled, pendingStorageKey, readPending, savePending, isCurrentPassedCheck } from './publicationState'
import { publicationInput, validatePublication } from './publicationCommand'
const commands = { create: (_, data) => api.createPublication(data), save: api.updatePublication, check: api.checkPublication, sale: api.sellPublication, retract: api.retractPublication, delete: api.deletePublication, restore: api.restorePublication, retry: api.retryPublicationShare,
  exception: (_, data) => { const { operationKey: key, ...payload } = data; return approveGranularityException({ ...payload, operationId: key }) },
  reconcile: (id, data) => { const { targetOperationId, ...payload } = data; return api.reconcilePublication(id, targetOperationId, payload) }
}
const actionNames = { sale: '标为已发售', retract: '撤回准备中', delete: '删除发布资料', restore: '恢复准备中' }
export function usePublicationEditor() {
  const route = useRoute(), router = useRouter(), user = useUserStore()
  const id = computed(() => route.params.id || ''), storageKey = computed(() => pendingStorageKey(user.id || user.name, id.value))
  const detail = ref(null), form = ref(blankPublication()), loading = ref(false), busy = ref(false), editorBusy = ref(false), error = ref(''), pending = ref(null), checkResult = ref(null), operation = ref(null), lookupKey = ref('')
  const requests = createRequestGeneration()
  let checkGeneration = 0
  const dirty = computed(() => !detail.value || JSON.stringify(publicationInput(form.value)) !== JSON.stringify(publicationInput(editablePublication(detail.value))))
  const canRetryPending = computed(() => {
    const permission = { create: 'add', save: 'edit', check: 'check', sale: 'sale', retract: 'retract', delete: 'remove', restore: 'restore', retry: 'shareRetry', reconcile: 'sale', exception: 'check' }[pending.value?.action]
    return !!permission && checkPermi([`knowledge:publication:${permission}`]) && (pending.value?.action !== 'exception' || checkPermi(['knowledge:question:granularityException']))
  })
  const canEdit = computed(() => !busy.value && !editorBusy.value && !pending.value && (!id.value ? checkPermi(['knowledge:publication:add']) : detail.value?.status === 'PREPARING' && detail.value?.permissions?.canEdit !== false && checkPermi(['knowledge:publication:edit']) && !isUnsettled(detail.value?.latestOperation?.action === 'SALE' ? detail.value.latestOperation : null)))
  watch(() => [id.value, user.id, user.name], () => { requests.invalidate(); checkGeneration++; busy.value = false; editorBusy.value = false; detail.value = null; form.value = blankPublication(); pending.value = readPending(sessionStorage, storageKey.value); checkResult.value = null; operation.value = null; load() }, { immediate: true })
  onBeforeUnmount(requests.invalidate)
  function setPending(value) { pending.value = value; savePending(sessionStorage, storageKey.value, value) }
  async function load() {
    if (!id.value) { loading.value = false; return }
    const ticket = requests.start(); loading.value = true; error.value = ''
    try { const result = await api.getPublication(id.value); if (requests.current(ticket)) { detail.value = result.data; form.value = editablePublication(result.data); operation.value = result.data.latestOperation || null; checkResult.value = null; if (result.data.latestCheck?.checkId) await showCheck(result.data.latestCheck.checkId) } }
    catch (failure) { if (requests.current(ticket)) error.value = failure.message }
    finally { if (requests.current(ticket)) loading.value = false }
  }
  async function showCheck(checkId = checkResult.value?.checkId || detail.value?.latestCheck?.checkId) {
    if (!id.value || !checkId) return
    const identity = id.value, ticket = ++checkGeneration
    try { const result = await api.getPublicationCheck(identity, checkId); if (id.value === identity && ticket === checkGeneration) { checkResult.value = result.data; if (pending.value?.action === 'check' && result.data.status !== 'RUNNING') setPending(null) } }
    catch (failure) { if (id.value === identity && ticket === checkGeneration) error.value = failure.message }
  }
  async function submit(action, payload) {
    const identity = id.value, key = storageKey.value
    busy.value = true; error.value = ''; setPending({ action, payload, publicationId: identity })
    try {
      const { data } = await commands[action](identity, payload)
      if (storageKey.value !== key) return
      if (action === 'check') checkResult.value = data
      else operation.value = data.generation || data.sale || (data.operationId ? data : operation.value)
      const newId = action === 'create' ? data.id || data.publication?.id : null
      if (action === 'create' && !newId) throw new Error('新增结果缺少资料编号，请按原请求查回')
      if (!commandIsUnsettled(action, data)) setPending(null)
      if (action === 'create') { await router.replace(`/knowledge/publication/detail/${encodeURIComponent(newId)}`) }
      else if (!pending.value) { await load(); ElMessage.success(action === 'sale' ? '发售结果已更新，请查看资料生成状态' : '操作结果已更新') }
    } catch (failure) {
      if (storageKey.value !== key) return
      error.value = failure.message || '请求结果未明，请按原请求查回'
      if (failure.details?.operation) operation.value = failure.details.operation
      if (failure.confirmed && failure.code >= 400 && failure.code < 500 && !failure.details?.retryable && !isUnsettled(failure.details?.operation)) setPending(null)
    } finally { if (storageKey.value === key) busy.value = false }
  }
  async function save() {
    try { validatePublication(form.value) } catch (failure) { error.value = failure.message; return }
    const action = id.value ? 'save' : 'create'
    await submit(action, { operationKey: operationKey(action), ...(id.value ? commandVersions(detail.value) : {}), publication: publicationInput(form.value) })
  }
  async function runCheck() { if (dirty.value) { error.value = '请先保存当前修改，再运行自检'; return } await submit('check', { operationKey: operationKey('check'), ...commandVersions(detail.value) }) }
  async function stateAction(action) {
    if (pending.value) return
    if (action === 'sale' && (dirty.value || !isCurrentPassedCheck(detail.value, checkResult.value))) { error.value = '请先保存修改并完成当前版本自检'; return }
    try {
      const { value } = await ElMessageBox.prompt(action === 'sale' ? `请确认已核对本份资料完整题单、内容和关联依据。自检通过后，系统将完成题目批准并生成${detail.value?.deliveryMode === 'OSS_DOWNLOAD' ? 'OSS下载发布包' : '公开分享链接'}。` : '请填写处理原因；原件和共享题目会保留。', actionNames[action], { inputType: 'textarea', inputValue: `${actionNames[action]}：${detail.value.title}`, inputValidator: value => !!value?.trim() || '请填写原因', confirmButtonText: action === 'sale' ? '确认核对并发售' : '确认', cancelButtonText: '取消' })
      await submit(action, { operationKey: operationKey(action), ...commandVersions(detail.value), reason: value.trim(), ...(action === 'sale' ? { checkId: checkResult.value.checkId } : {}) })
    } catch { /* user dismissed the action */ }
  }
  async function retryPending() { if (pending.value && commands[pending.value.action]) await submit(pending.value.action, pending.value.payload) }
  async function resumeOperation() {
    const receipt = operation.value
    if (pending.value || receipt?.nextAction !== 'RESUME_ORIGINAL' || !receipt.resumeCommand || receipt.resumeCommand.operationKey !== receipt.operationKey) return
    await submit('sale', JSON.parse(JSON.stringify(receipt.resumeCommand)))
  }
  async function lookup() {
    if (!lookupKey.value.trim()) return
    busy.value = true; error.value = ''
    try { const { data } = await api.getPublicationOperation(id.value, lookupKey.value.trim()); operation.value = data; if (pending.value?.payload.operationKey === data.operationKey && !isUnsettled(data)) setPending(null) }
    catch (failure) { error.value = failure.message }
    finally { busy.value = false }
  }
  async function retryGeneration() {
    const receipt = operation.value
    await submit('retry', { operationKey: receipt.operationKey, expectedRowVersion: receipt.expectedRowVersion, contentVersion: receipt.contentVersion, saleOperationId: receipt.parentOperationId })
  }
  async function reconcile(closeIfSafe = false) {
    const receipt = operation.value
    try {
      await ElMessageBox.confirm(closeIfSafe ? '仅在全部已发起批准结果查明、没有活跃执行者时结束旧操作；已批准题目保留。' : '核对这次发售已经发生的结果，不会继续批准新题。', '核对发售结果', { type: 'warning' })
      const command = { operationKey: operationKey('reconcile'), ...commandVersions(detail.value), targetOperationId: receipt.operationId, expectedOperationRowVersion: receipt.operationRowVersion, reason: closeIfSafe ? '管理员核对后结束未完成发售' : '管理员核对发售已发生结果', closeIfSafe }
      await submit('reconcile', command)
    } catch (failure) { if (failure instanceof Error) error.value = failure.message }
    finally { busy.value = false }
  }
  async function quantityException(item) {
    try {
      const { value } = await ElMessageBox.prompt('请说明原题只有一或两小题的真实边界与来源依据。此操作不直接批准题目。', `题目 ${item.questionId} 数量例外`, { inputType: 'textarea', inputValidator: value => !!value?.trim() || '请填写依据' })
      checkResult.value = null
      await submit('exception', { operationKey: operationKey('exception'), questionId: item.questionId, expectedRowVersion: item.observedRowVersion, reason: value, publicationContext: { publicationId: id.value, expectedRowVersion: detail.value.rowVersion } })
    } catch (failure) { if (failure instanceof Error) error.value = failure.message }
    finally { busy.value = false }
  }
  return { id, detail, form, loading, busy, editorBusy, error, pending, checkResult, operation, lookupKey, canEdit, canRetryPending, dirty, load, save, runCheck, stateAction, retryPending, resumeOperation, showCheck, lookup, retryGeneration, reconcile, quantityException }
}
