<template>
  <div class="link-revision">
    <el-alert v-if="notice" :title="notice" :type="noticeType" :closable="false" show-icon />
    <div v-if="pending && canWrite" class="actions">
      <span>提交标识 {{ pending.envelope.request.idempotencyKey }}</span>
      <el-button :loading="busy" @click="sendPending">
        {{ pending.batchId ? '重新核对读回' : '按原提交查回' }}
      </el-button>
    </div>
    <template v-else-if="!editing">
      <div v-if="canWrite && question.status === 'DRAFT' && draft && !rejected" class="actions">
        <el-button type="primary" plain @click="begin">修订草稿考点与章节</el-button>
      </div>
      <p v-else-if="!notice" class="muted">{{ blockedReason }}</p>
    </template>
    <el-form v-else :model="form" label-position="top" :disabled="busy || rejected || !canWrite">
      <el-form-item label="考点">
        <record-picker :model-value="form.kpIds" type="kp" :filters="{ subject: question.subject }" @update:model-value="setPoints" />
      </el-form-item>
      <el-form-item v-if="form.kpIds.length" label="主考点">
        <el-select v-model="form.primaryKpId" aria-label="主考点" clearable :value-on-clear="null" placeholder="待核实">
          <el-option v-for="point in points" :key="point.id" :label="point.name" :value="point.id" />
        </el-select>
      </el-form-item>
      <el-form-item v-else label="缺少考点的原因">
        <el-input v-model="reason" type="textarea" :rows="2" maxlength="2000" />
      </el-form-item>
      <el-form-item label="显式章节">
        <ul v-if="form.chapterRefs.length" class="selected-chapters">
          <li v-for="chapter in form.chapterRefs" :key="chapter.nodeId">
            <span>{{ chapterNames[chapter.nodeId] || ('章节 #' + chapter.nodeId) }}</span>
            <el-select v-model="chapter.role" :aria-label="'章节角色 ' + chapter.nodeId">
              <el-option label="主章节" value="PRIMARY" />
              <el-option label="相关章节" value="SECONDARY" />
            </el-select>
            <el-button link type="danger" :aria-label="'移除章节 ' + chapter.nodeId" @click="removeChapter(chapter.nodeId)">移除</el-button>
          </li>
        </ul>
        <span v-else class="muted">尚未指定章节</span>
      </el-form-item>
      <outline-scope-filter
        v-if="canBrowseOutlines"
        v-model:outline-id="outlineId" v-model:outline-node-id="nodeId"
        :outline-filters="{ subject: question.subject, status: 'CONFIRMED' }"
      />
      <div class="actions">
        <el-button v-if="canBrowseOutlines" :disabled="!nodeId || form.chapterRefs.some(chapter => chapter.nodeId === String(nodeId))"
          @click="addChapter">加入显式章节</el-button>
        <el-button type="primary" :loading="busy" :disabled="rejected || sameLinks(base.metadata, form)" @click="startSave">保存考点与显式章节</el-button>
        <el-button :disabled="busy" @click="editing = false">关闭修订表单</el-button>
      </div>
    </el-form>
    <router-link v-if="batchLink" class="receipt-link" :to="batchLink">查看批次题位</router-link>
    <el-button v-if="rejected" class="reload-link" link type="primary" @click="reloadAfterRejection">重新读取题目</el-button>
  </div>
</template>

<script setup>
import { ElMessageBox } from 'element-plus'
import { getImportByKey, getRecord } from '@/api/knowledge'
import { getReferenceRecord } from '@/api/knowledge/reference-requests'
import { getQuestionIntakeOrigin, submitQuestionLinkRevision } from '@/api/knowledge/question'
import useUserStore from '@/store/modules/user'
import { checkPermi } from '@/utils/permission'
import { isConfirmedBusinessError } from '@/utils/business-error'
import { createRequestGeneration } from '@/utils/request-generation'
import RecordPicker from '../components/RecordPicker.vue'
import OutlineScopeFilter from '../components/OutlineScopeFilter.vue'
import { relationId } from '../components/question-teaching-metadata'
import { draftLinkState, linkRevisionIssue, makeLinkRevision, sameLinks, verifyLinkRevision } from './question-link-revision'

const props = defineProps({ question: { type: Object, required: true } })
const emit = defineEmits(['changed', 'read'])
const user = useUserStore()
const canWrite = computed(() => String(user.id) === '1' &&
  checkPermi(['knowledge:question:edit']) && checkPermi(['knowledge:import:execute']) &&
  checkPermi(['knowledge:import:query']))
const canBrowseOutlines = computed(() => checkPermi(['knowledge:outline:list']) && checkPermi(['knowledge:outline:query']))
const draft = computed(() => draftLinkState(props.question))
const blockedReason = computed(() => {
  if (props.question.status !== 'DRAFT') return '当前题目状态不允许直接修订关联。'
  if (!draft.value) return '当前题目缺少可核对的同版题元，待人工核实。'
  return '当前账号无权修订公题关联。'
})
const key = computed(() => `knowledge:pending-link-revision:${user.id}:${props.question.id}`)
const busy = ref(false), editing = ref(false), rejected = ref(false)
const pending = shallowRef(null), base = shallowRef(null), form = ref(null)
const notice = ref(''), noticeType = ref('warning'), reason = ref(''), confirmedBatch = ref(null)
const batchLink = computed(() => {
  const batch = confirmedBatch.value
  if (!batch || !checkPermi(['knowledge:import:query'])) return
  return { path: '/knowledge/question', query: { importBatchId: batch.id, importItemKey: batch.clientKey } }
})
const outlineId = ref(), nodeId = ref(), points = ref([])
const chapterNames = computed(() => Object.fromEntries((props.question.chapterNames || []).map(({ id, name }) => [String(id), name])))
const requests = createRequestGeneration(), pointRequests = createRequestGeneration()

watch(key, storageKey => {
  requests.invalidate()
  confirmedBatch.value = null
  editing.value = false
  busy.value = false
  rejected.value = false
  try {
    pending.value = JSON.parse(sessionStorage.getItem(storageKey) || 'null')
  } catch {
    pending.value = null
  }
  tell(pending.value ? '有一笔关联修订待核，请查回原提交。' : '')
}, { immediate: true })
onBeforeUnmount(() => { requests.invalidate(); pointRequests.invalidate() })

function tell(text, type = 'warning') {
  notice.value = text
  noticeType.value = type
}

function begin() {
  if (!canWrite.value || !draft.value || pending.value || rejected.value) return
  confirmedBatch.value = null
  base.value = draft.value
  const { kpIds, primaryKpId, chapterRefs } = base.value.metadata
  form.value = { kpIds: [...kpIds], primaryKpId, chapterRefs: chapterRefs.map(chapter => ({ ...chapter })) }
  reason.value = props.question.relationshipReview?.missingKnowledgePointReason || ''
  outlineId.value = undefined
  nodeId.value = undefined
  tell('')
  editing.value = true
}

function setPoints(ids) {
  const next = [...new Set(ids.map(relationId).filter(Boolean))]
  form.value.kpIds = next
  if (!next.includes(form.value.primaryKpId)) form.value.primaryKpId = null
}

watch(() => form.value?.kpIds, async ids => {
  const ticket = pointRequests.start()
  points.value = (ids || []).map(id => ({ id, name: '考点 #' + id }))
  const results = await Promise.all(points.value.map(async point => {
    try {
      const { data } = await getReferenceRecord('kp', point.id)
      return { ...point, name: data.name || point.name }
    } catch {
      return point
    }
  }))
  if (pointRequests.current(ticket)) points.value = results
})

function addChapter() {
  const id = relationId(nodeId.value)
  if (!id || form.value.chapterRefs.some(chapter => chapter.nodeId === id)) return
  form.value.chapterRefs.push({ nodeId: id, role: form.value.chapterRefs.length ? 'SECONDARY' : 'PRIMARY' })
}
function removeChapter(id) {
  form.value.chapterRefs = form.value.chapterRefs.filter(chapter => chapter.nodeId !== id)
}
function persist(storageKey, operation) {
  if (operation) sessionStorage.setItem(storageKey, JSON.stringify(operation))
  else sessionStorage.removeItem(storageKey)
}
function clearPending(storageKey) {
  persist(storageKey, null)
  if (storageKey === key.value) pending.value = null
}

async function startSave() {
  if (busy.value || pending.value || rejected.value || !canWrite.value || !draft.value || props.question.status !== 'DRAFT') return
  if (base.value.rowVersion !== draft.value.rowVersion || base.value.revisionId !== draft.value.revisionId) {
    rejected.value = true
    return tell('题目版本已变化，请重新读取后核对。', 'error')
  }
  const issue = linkRevisionIssue(form.value, reason.value)
  if (issue) return tell(issue, 'error')
  if (sameLinks(base.value.metadata, form.value)) return
  const storageKey = key.value
  const ticket = requests.start()
  busy.value = true
  try {
    try {
      await ElMessageBox.confirm('将按已核对的行版本和内容修订保存当前考点集合、主考点与显式章节。', '确认修订草稿', {
        confirmButtonText: '保存修订', cancelButtonText: '返回核对', type: 'warning'
      })
    } catch {
      return
    }
    if (!requests.current(ticket) || !canWrite.value) return
    const { data } = await getQuestionIntakeOrigin()
    if (!requests.current(ticket) || !canWrite.value) return
    if (!data?.instanceId) return tell('无法核对目标库实例，请稍后重试。', 'error')
    const envelope = makeLinkRevision(base.value, form.value, reason.value, data.instanceId, 'qgraph-admin:' + crypto.randomUUID())
    const operation = { envelope, methods: base.value.methods }
    persist(storageKey, operation)
    pending.value = operation
    await processPending(operation, storageKey, ticket)
  } catch (error) {
    if (requests.current(ticket)) tell(error.message || '无法准备修订，请稍后重试。', 'error')
  } finally {
    if (requests.current(ticket)) busy.value = false
  }
}

async function sendPending() {
  if (busy.value || !pending.value || !canWrite.value) return
  const ticket = requests.start()
  busy.value = true
  try {
    await processPending(pending.value, key.value, ticket, true)
  } finally {
    if (requests.current(ticket)) busy.value = false
  }
}

async function findOriginalBatch(idempotencyKey) {
  try {
    const { data } = await getImportByKey(idempotencyKey)
    if (data?.idempotencyKey !== idempotencyKey || !relationId(data.batchId))
      throw new Error('查询结果无法与原提交对账。')
    return data
  } catch (error) {
    if (isConfirmedBusinessError(error) && error.businessCode === 404 &&
      error.message === '导入批次不存在或无权读取') return null
    throw new Error(error.message || '原批次暂不能查询。', { cause: error })
  }
}

async function processPending(operation, storageKey, ticket, recover = false) {
  const active = () => requests.current(ticket) && storageKey === key.value && canWrite.value
  try {
    const { idempotencyKey, records } = operation.envelope.request
    const item = records[0]
    if (!operation.batchId) {
      let batch = recover ? await findOriginalBatch(idempotencyKey) : null
      if (!active()) return
      if (!batch || ['RECEIVING', 'PROCESSING'].includes(batch.status)) {
        const { data } = await submitQuestionLinkRevision(operation.envelope)
        batch = data?.batch
      }
      const result = batch?.items?.find(row => row.clientKey === item.clientKey)
      const batchId = relationId(batch?.batchId)
      if (!batchId || batch.idempotencyKey !== idempotencyKey)
        throw new Error('批次回执与本次提交无法对账，请按原提交查回。')
      if (active() && ['FAILED', 'SUCCESS'].includes(result?.status)) {
        confirmedBatch.value = { id: batchId, clientKey: item.clientKey }
      }
      if (result?.status === 'FAILED') {
        clearPending(storageKey)
        if (active()) reject(result.message || '服务端拒绝了本次关联修订。', batchId)
        return
      }
      if (result?.status !== 'SUCCESS' || String(result.questionId) !== item.questionId)
        throw new Error('原批次尚未确认逐题结果，请稍后按原提交查回。')
      operation = { ...operation, batchId }
      persist(storageKey, operation)
      if (!active()) return
      pending.value = operation
    }
    if (active()) confirmedBatch.value = { id: operation.batchId, clientKey: item.clientKey }
    const { data: current } = await getRecord('question', item.questionId, { includeRecord: true })
    if (!active()) return
    if (!verifyLinkRevision(current, operation)) {
      tell(`批次 ${operation.batchId} 已保存，当前题目版本、关联或方法仍待核。`)
      return
    }
    clearPending(storageKey)
    editing.value = false
    tell(`批次 ${operation.batchId} 已保存并核对读回。`, 'success')
    emit('changed', current)
  } catch (error) {
    const code = error.businessCode
    if (!operation.batchId && isConfirmedBusinessError(error) && code >= 400 && code < 500) {
      clearPending(storageKey)
      if (active()) reject(error.message)
    } else if (active()) {
      tell((operation.batchId ? '已保存，读回待核。' : '修订结果待核。') + ' ' + (error.message || '请稍后查回。'))
    }
  }
}

function reject(message, batchId) {
  rejected.value = true
  editing.value = false
  tell((batchId ? `批次 ${batchId}。 ` : '') + message, 'error')
}
function reloadAfterRejection() {
  rejected.value = false
  tell('')
  emit('read')
}
</script>

<style scoped>
.link-revision { margin-top: 12px; }
.link-revision form { margin-top: 12px; }
.link-revision :deep(.el-select) { max-width: 100%; width: 210px; }
.muted { font-size: 13px; color: var(--el-text-color-secondary); }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 10px; }
.actions :deep(.el-button) { margin: 0; max-width: 100%; white-space: normal; height: auto; min-height: 32px; }
.actions span { overflow-wrap: anywhere; }
.selected-chapters { display: grid; gap: 6px; width: 100%; padding: 0; margin: 0; }
.selected-chapters li { display: flex; flex-wrap: wrap; gap: 6px 12px; align-items: center; }
.receipt-link { display: inline-block; color: var(--el-color-primary); text-decoration: underline; margin-top: 8px; }
.reload-link { margin-top: 8px; }
</style>
