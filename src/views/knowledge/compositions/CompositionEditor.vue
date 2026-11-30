<template>
  <el-dialog
    v-model="open"
    :title="source ? '修订卷' : '新增卷'"
    width="min(1040px, 96vw)"
    :close-on-click-modal="false"
    :close-on-press-escape="!saving"
    :show-close="!saving"
    append-to-body
    @closed="clear"
  >
    <el-skeleton v-if="loading" animated :rows="5" />
    <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon class="mb8" />
    <template v-if="form && !loading">
      <el-form label-position="top" :disabled="saving" @submit.prevent="save">
        <div class="metadata">
          <el-form-item label="名称" required>
            <el-input v-model.trim="form.title" maxlength="300" @change="syncInitialRootTitle" />
          </el-form-item>
          <el-form-item label="类型" required>
            <el-select v-model="form.type" aria-label="卷类型"
              :disabled="hasDays || !!form.requirements.expectedDayCount">
              <el-option v-for="(label, code) in compositionTypes" :key="code" :label="label" :value="code" />
            </el-select>
          </el-form-item>
          <el-form-item label="计分方式" required>
            <el-select v-model="form.scoringMode" aria-label="计分方式" :disabled="hasScores">
              <el-option v-for="(label, code) in scoringModes" :key="code" :label="label" :value="code" />
            </el-select>
          </el-form-item>
        </div>
        <el-collapse>
          <el-collapse-item name="requirements" title="题量和分数目标">
            <div class="metadata">
              <el-form-item label="目标题位数">
                <el-input-number v-model="form.requirements.expectedSlotCount" :min="1" :max="500" :precision="0" />
              </el-form-item>
              <el-form-item v-if="form.type === 'DAILY_CHECKIN'" label="目标打卡天数">
                <el-input-number v-model="form.requirements.expectedDayCount" :min="1" :max="500" :precision="0" />
              </el-form-item>
              <el-form-item v-if="form.scoringMode === 'PER_SLOT'" label="目标总分">
                <el-input-number v-model="form.requirements.expectedTotalScore" :min="0" :precision="2" />
              </el-form-item>
            </div>
          </el-collapse-item>
        </el-collapse>
        <div class="edit-grid">
          <section aria-label="卷结构">
            <el-tree
              :key="treeVersion"
              :data="treeData"
              :current-node-key="selection"
              node-key="key"
              default-expand-all
              highlight-current
              :expand-on-click-node="false"
              @current-change="selectItem"
            />
          </section>
          <section class="inspector" aria-label="节点或题位设置">
            <div class="node-actions">
              <el-button v-if="selectedNode" :disabled="form.nodes.length >= 500" @click="addNode">添加子节点</el-button>
              <el-button v-if="selectedNode" :disabled="form.slots.length >= 500" @click="addSlot">添加题位</el-button>
              <template v-if="selectedSlot || selectedNode?.parentId">
                <el-button :disabled="!canMove(-1)" @click="moveItem(-1)">上移</el-button>
                <el-button :disabled="!canMove(1)" @click="moveItem(1)">下移</el-button>
                <el-button v-if="canRemoveEntry" type="danger" plain @click="removeEntry">移除</el-button>
              </template>
            </div>
            <el-form-item v-if="selectedNode?.level === 'ROOT'" label="根节点名称">
              <el-input v-model.trim="selectedNode.title" maxlength="300" />
            </el-form-item>
            <template v-else-if="selectedNode">
              <el-form-item label="节点名称" required>
                <el-input v-model.trim="selectedNode.title" maxlength="300" />
              </el-form-item>
              <div class="metadata">
                <el-form-item label="节点类型" required>
                  <el-select v-model="selectedNode.level" aria-label="节点类型" @change="setNodeLevel">
                    <el-option v-for="(label, code) in visibleLevels" :key="code" :label="label" :value="code" />
                  </el-select>
                </el-form-item>
                <el-form-item v-if="selectedNode.level === 'DAY'" label="第几天" required>
                  <el-input-number v-model="selectedNode.dayNumber" :min="1" :max="500" :precision="0" />
                </el-form-item>
              </div>
              <el-form-item label="关联考点">
                <record-picker type="kp" :multiple="false" :model-value="selectedNode.kpId ? [selectedNode.kpId] : []"
                  @update:model-value="selectedNode.kpId = String($event[0] || '')" />
              </el-form-item>
              <el-form-item label="大纲节点编号">
                <el-input v-model.trim="selectedNode.outlineNodeId" inputmode="numeric" maxlength="19" />
              </el-form-item>
            </template>
            <template v-else-if="selectedSlot">
              <el-form-item label="题目" required>
                <record-picker :key="selectedSlot.slotId" type="question" :multiple="false"
                  :model-value="selectedSlot.questionId ? [selectedSlot.questionId] : []"
                  @update:model-value="setQuestion" />
              </el-form-item>
              <template v-if="form.scoringMode === 'PER_SLOT'">
                <el-form-item label="整题分数">
                  <el-input-number v-model="selectedSlot.score" :min="0" :precision="2" />
                </el-form-item>
                <el-form-item label="小问分数">
                  <div class="part-scores">
                    <div v-for="(part, index) in selectedSlot.partScores" :key="index" class="part-row">
                      <el-input v-model.trim="part.partKey" maxlength="128" placeholder="小问键" aria-label="小问键" />
                      <el-input-number v-model="part.score" :min="0" :precision="2" aria-label="小问分数" />
                      <el-button link type="danger" @click="selectedSlot.partScores.splice(index, 1)">移除小问分数</el-button>
                    </div>
                    <el-button :disabled="!selectedSlot.questionId || selectedSlot.partScores?.length >= 100"
                      @click="addPartScore">添加小问分数</el-button>
                  </div>
                </el-form-item>
              </template>
            </template>
          </section>
        </div>
      </el-form>
    </template>
    <template #footer>
      <el-button :disabled="saving" @click="open = false">关闭</el-button>
      <el-button v-if="loadingFailed" type="primary" @click="load(source)">重新读取</el-button>
      <el-button v-else-if="form" type="primary" :disabled="loading" :loading="saving" @click="save">保存草稿</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { getCompositionVersion, submitComposition } from '@/api/knowledge/material'
import RecordPicker from '../components/RecordPicker.vue'
import { compositionTypes, scoringModes } from './labels'
import {
  adjustPosition, compositionSchema, compositionTree, editableComposition, newComposition, nodeLevels,
  nextPosition, placedItems, withoutBlankFields
} from './editing'

const emit = defineEmits(['saved', 'stale'])
const open = ref(false)
const loading = ref(false)
const loadingFailed = ref(false)
const saving = ref(false)
const form = ref()
const source = shallowRef()
const selection = ref('')
const treeVersion = ref(0)
const error = ref('')
let lastAttempt
let loadGeneration = 0

const treeData = computed(() => form.value ? compositionTree(form.value) : [])
const selectedNode = computed(() => form.value?.nodes.find(node => 'node:' + node.nodeId === selection.value))
const selectedSlot = computed(() => form.value?.slots.find(slot => 'slot:' + slot.slotId === selection.value))
const parentId = computed(() => selectedNode.value?.parentId || selectedSlot.value?.nodeId)
const siblings = computed(() => parentId.value ? placedItems(form.value, parentId.value) : [])
const canRemoveEntry = computed(() => selectedSlot.value || (selectedNode.value?.parentId
  && !placedItems(form.value, selectedNode.value.nodeId).length))
const hasDays = computed(() => form.value.nodes.some(node => node.level === 'DAY'))
const hasScores = computed(() => form.value.requirements.expectedTotalScore != null
  || form.value.slots.some(slot => slot.score != null || slot.partScores?.length))
const visibleLevels = computed(() => Object.fromEntries(Object.entries(nodeLevels)
  .filter(([key]) => key !== 'DAY' || form.value.type === 'DAILY_CHECKIN')))

function show(row) {
  source.value = row
  open.value = true
  if (row) load(row)
  else {
    form.value = newComposition()
    selection.value = 'node:root'
  }
}

async function load(row) {
  const generation = ++loadGeneration
  loading.value = true
  loadingFailed.value = false
  error.value = ''
  try {
    const response = await getCompositionVersion(row.id, row.structureVersion)
    if (generation !== loadGeneration) return
    form.value = editableComposition(response.data)
    selection.value = 'node:' + form.value.nodes.find(node => node.level === 'ROOT').nodeId
  } catch (failure) {
    if (generation !== loadGeneration) return
    loadingFailed.value = true
    error.value = failure.message || '卷结构读取失败'
  } finally {
    if (generation === loadGeneration) loading.value = false
  }
}

function clear() {
  ++loadGeneration
  loading.value = false
  loadingFailed.value = false
  form.value = undefined
  source.value = undefined
  selection.value = ''
  error.value = ''
  lastAttempt = undefined
}

function selectItem(item) {
  selection.value = item?.key || selection.value
}

function selectNew(key) {
  selection.value = key
  treeVersion.value++
}

function syncInitialRootTitle() {
  const root = form.value.nodes.find(node => node.level === 'ROOT')
  if (!source.value && !root.title) root.title = form.value.title
}

function addNode() {
  const parentId = selectedNode.value.nodeId
  const nodeId = crypto.randomUUID()
  const isDay = form.value.type === 'DAILY_CHECKIN' && selectedNode.value.level === 'ROOT'
  const node = { nodeId, parentId, level: isDay ? 'DAY' : 'SECTION', sortOrder: nextPosition(form.value, parentId),
    title: isDay ? '第 ' + nextDay() + ' 天' : '新节点' }
  if (isDay) node.dayNumber = nextDay()
  form.value.nodes.push(node)
  selectNew('node:' + nodeId)
}

function nextDay() {
  const occupied = new Set(form.value.nodes.filter(node => node.level === 'DAY').map(node => node.dayNumber))
  let number = 1
  while (occupied.has(number)) number++
  return number
}

function setNodeLevel(level) {
  if (level === 'DAY') selectedNode.value.dayNumber = nextDay()
  else delete selectedNode.value.dayNumber
}

function addSlot() {
  const nodeId = selectedNode.value.nodeId
  const slotId = crypto.randomUUID()
  form.value.slots.push({ slotId, nodeId, seq: nextPosition(form.value, nodeId), questionId: '' })
  selectNew('slot:' + slotId)
}

function setQuestion(ids) {
  const id = String(ids[0] || '')
  if (id !== selectedSlot.value.questionId) delete selectedSlot.value.partScores
  selectedSlot.value.questionId = id
}

function addPartScore() {
  selectedSlot.value.partScores ||= []
  selectedSlot.value.partScores.push({ partKey: '', score: undefined })
}

function canMove(direction) {
  const index = siblings.value.findIndex(item => item.key === selection.value)
  return index >= 0 && index + direction >= 0 && index + direction < siblings.value.length
}

function moveItem(direction) {
  if (canMove(direction)) adjustPosition(form.value, parentId.value, selection.value, direction)
}

function removeEntry() {
  const parent = parentId.value
  if (!canRemoveEntry.value) return
  if (selectedSlot.value) form.value.slots = form.value.slots.filter(slot => slot !== selectedSlot.value)
  else form.value.nodes = form.value.nodes.filter(node => node !== selectedNode.value)
  selectNew('node:' + parent)
}

function invalidDraft() {
  if (!form.value.title.trim()) return '请填写卷名称'
  if (form.value.nodes.some(node => !node.title.trim())) return '请填写每个节点的名称'
  if (form.value.slots.some(slot => !slot.questionId)) return '请给每个题位选题，或移除空题位'
  if (form.value.slots.some(slot => slot.partScores?.some(part => !part.partKey || part.score == null))) {
    return '请填写每个小问的键和分数'
  }
  return ''
}

async function save() {
  if (saving.value) return
  if (form.value.title.trim()) syncInitialRootTitle()
  error.value = invalidDraft()
  if (error.value) return
  const payload = { schemaVersion: compositionSchema, operation: source.value ? 'UPDATE' : 'CREATE',
    ...withoutBlankFields(form.value) }
  if (source.value) Object.assign(payload, {
    compositionId: String(source.value.id), expectedStructureVersion: source.value.structureVersion
  })
  const signature = JSON.stringify(payload)
  if (lastAttempt?.signature !== signature) lastAttempt = { signature, key: crypto.randomUUID() }
  const generation = loadGeneration
  saving.value = true
  try {
    const response = await submitComposition({ ...payload, idempotencyKey: lastAttempt.key })
    if (generation === loadGeneration) {
      emit('saved', response.data)
      open.value = false
    }
  } catch (failure) {
    if (generation === loadGeneration) {
      error.value = failure.message || '卷草稿保存失败'
      if (failure.businessCode === 409) emit('stale')
    }
  } finally {
    saving.value = false
  }
}

onBeforeUnmount(() => { ++loadGeneration })
function close() {
  open.value = false
  clear()
}

defineExpose({ show, close })
</script>

<style scoped>
.metadata { display: grid; grid-template-columns: 2fr 1fr 1fr; gap: 12px; }
.edit-grid { display: grid; grid-template-columns: minmax(190px, 36%) 1fr; gap: 14px; margin-top: 16px; }
.edit-grid > section { padding: 12px; border: 1px solid var(--el-border-color-light); border-radius: 6px; min-width: 0; }
.node-actions, .part-row { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
.node-actions :deep(.el-button + .el-button) { margin-left: 0; }
.part-row :deep(.el-input) { width: 130px; }
.inspector .metadata { grid-template-columns: 1fr 1fr; }
@media (max-width: 650px) {
  .metadata, .edit-grid { grid-template-columns: 1fr; }
}
</style>
