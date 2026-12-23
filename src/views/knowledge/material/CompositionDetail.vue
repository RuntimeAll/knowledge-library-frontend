<template>
  <el-drawer v-model="open" :title="showFilePreview ? structure?.title || '题单预览' : '组合结构'" :size="showFilePreview ? 'min(1050px, 100vw)' : '85%'" append-to-body destroy-on-close>
    <div v-loading="loading" class="detail-body">
      <el-alert v-if="error" :title="error" type="error" :closable="false" class="mb8">
        <el-button link type="primary" @click="readVersion()">重试</el-button>
      </el-alert>
      <specialty-plan v-if="open && structure?.type === 'EXAM' && enableVersionList && canReadQuestion && !loading && !error"
        :key="structure.compositionId + '/' + structure.structureVersion" :structure="structure" />
      <material-preview v-if="open && structure && showFilePreview" :material-id="String(structure.compositionId)"
        :structure-version="structure.structureVersion" :title="structure.title" :slots="previewSlots" />
      <component :is="showFilePreview ? 'details' : 'section'" v-if="structure" aria-label="组合结构">
        <summary v-if="showFilePreview">组合结构</summary>
        <el-descriptions :column="2" border>
          <el-descriptions-item label="组合" :span="2">{{ structure.title }}</el-descriptions-item>
          <el-descriptions-item label="结构版本">{{ structure.structureVersion }}</el-descriptions-item>
          <el-descriptions-item label="状态">{{ compositionStatuses[structure.status] || structure.status }}</el-descriptions-item>
          <el-descriptions-item label="全部题位">{{ structure.slots.length }}</el-descriptions-item>
          <el-descriptions-item label="计分方式">{{ scoringModes[structure.scoringMode] || '—' }}</el-descriptions-item>
        </el-descriptions>

        <el-form inline class="version-query" @submit.prevent="readVersion()">
          <el-form-item label="查询结构版本">
            <el-select v-if="enableVersionList && versions.length" v-model="requestedVersion" aria-label="查询结构版本" class="version-select">
              <el-option v-for="item in versions" :key="item.structureVersion" :value="item.structureVersion"
                :label="`第 ${item.structureVersion} 版 · ${compositionStatuses[item.status] || item.status}`" />
            </el-select>
            <el-input-number v-else v-model="requestedVersion" :min="1" :precision="0" aria-label="查询结构版本" />
          </el-form-item>
          <el-form-item><el-button native-type="submit" :loading="loading" :disabled="!requestedVersion">读取</el-button></el-form-item>
        </el-form>
        <el-pagination v-if="enableVersionList && versionsTotal > versionsPageSize" :current-page="versionsPage" :page-size="versionsPageSize"
          :total="versionsTotal" layout="prev, pager, next" aria-label="结构版本分页" @current-change="changeVersionsPage" />

        <div class="composition-layout">
          <div>
            <el-button link type="primary" class="mb8" :aria-pressed="!selectedNode" @click="selectedNode = ''">全部题位</el-button>
            <el-tree :key="structure.structureVersion" :data="tree" :props="{ label: 'title' }" node-key="nodeId"
              :current-node-key="selectedNode" :expand-on-click-node="false" highlight-current default-expand-all aria-label="组合节点"
              @node-click="node => selectedNode = node.nodeId" />
          </div>
          <el-table :data="selectedSlots" row-key="slotId" empty-text="此节点没有直接题位">
            <el-table-column label="节点" min-width="140"><template #default="{ row }">{{ nodeNames[row.nodeId] || '—' }}</template></el-table-column>
            <el-table-column label="题序" prop="seq" width="70" />
            <el-table-column label="题位" prop="slotId" min-width="100" />
            <el-table-column label="题目编号" min-width="115">
              <template #default="{ row }">
                <el-button v-if="canReadQuestion" link type="primary" @click="openQuestion(row)">{{ row.questionId }}</el-button>
                <span v-else>{{ row.questionId }}</span>
              </template>
            </el-table-column>
            <el-table-column v-if="scoring" label="本卷分值" width="100">
              <template #default="{ row }">{{ row.displayScore ?? '' }}</template>
            </el-table-column>
            <el-table-column v-if="scoring" label="本卷小问分值" min-width="145">
              <template #default="{ row }">
                <div v-for="part in row.displayPartScores" :key="part.partKey">{{ part.partKey }} · {{ part.score }} 分</div>
              </template>
            </el-table-column>
          </el-table>
        </div>
      </component>
    </div>
  </el-drawer>
</template>

<script setup>
import { defineAsyncComponent } from 'vue'
import { getCompositionVersion, listCompositionVersions } from '@/api/knowledge/material'
import { createRequestGeneration } from '@/utils/request-generation'
import { compositionStatuses, scoringModes } from '../compositions/labels.js'
import { compositionTree, compositionSlots, displayIntegerScore, previewPositions, sectionDisplayTitle } from './composition-reading.js'
import MaterialPreview from './MaterialPreview.vue'

const SpecialtyPlan = defineAsyncComponent(() => import('../product/delivery/SpecialtyPlan.vue'))
const props = defineProps({ enableVersionList: Boolean, canReadQuestion: Boolean, showFilePreview: Boolean })
const open = ref(false)
const structure = ref(null)
const ownId = ref()
const selectedNode = ref('')
const versions = ref([])
const versionsPage = ref(1)
const versionsTotal = ref(0)
const versionsPageSize = 20
const requestedVersion = ref(null)
const loading = ref(false)
const error = ref('')
const requests = createRequestGeneration()
const scoring = computed(() => structure.value?.scoringMode === 'PER_SLOT')
const tree = computed(() => compositionTree(structure.value?.nodes ?? []))
const nodeNames = computed(() => Object.fromEntries((structure.value?.nodes ?? []).map(node => [node.nodeId, sectionDisplayTitle(node.title)])))
const selectedSlots = computed(() => compositionSlots(tree.value, structure.value?.slots ?? [], selectedNode.value)
  .map(slot => ({
    ...slot,
    displayScore: displayIntegerScore(slot.score),
    displayPartScores: (slot.partScores || [])
      .map(part => ({ partKey: part.partKey, score: displayIntegerScore(part.score) }))
      .filter(part => part.score !== null)
  })))
const previewSlots = computed(() => previewPositions(
  tree.value, structure.value?.slots ?? [], structure.value?.type === 'EXAM'
))

watch(open, visible => { if (!visible) requests.invalidate() })
onBeforeUnmount(requests.invalidate)

function selectStructure(value) {
  structure.value = value
  selectedNode.value = ''
  requestedVersion.value = value.structureVersion
}

function show(value) {
  requests.invalidate()
  ownId.value = value.compositionId
  selectStructure(value)
  error.value = ''
  loading.value = false
  open.value = true
}

function showById(id, version) {
  ownId.value = String(id)
  requestedVersion.value = version
  structure.value = null
  versions.value = []
  versionsPage.value = 1
  versionsTotal.value = 0
  open.value = true
  return readVersion()
}

function changeVersionsPage(page) {
  versionsPage.value = page
  return readVersion({ refreshChoices: true, readStructure: false })
}

async function readVersion({ refreshChoices = false, readStructure = true } = {}) {
  const ticket = requests.start()
  loading.value = true
  error.value = ''
  try {
    if (props.enableVersionList && (refreshChoices || !versions.value.length)) {
      const { data, total } = await listCompositionVersions(ownId.value, { pageNum: versionsPage.value, pageSize: versionsPageSize })
      if (!requests.current(ticket)) return
      versions.value = data
      versionsTotal.value = total
    }
    if (!readStructure) return
    const version = requestedVersion.value ?? versions.value[0]?.structureVersion
    if (!Number.isSafeInteger(version) || version < 1) throw new Error('该组合没有可读取的结构版本')
    const { data } = await getCompositionVersion(ownId.value, version)
    if (requests.current(ticket)) selectStructure(data)
  } catch (failure) {
    if (requests.current(ticket)) error.value = failure.message || '暂时无法读取该组合版本'
  } finally {
    if (requests.current(ticket)) loading.value = false
  }
}

function close() {
  requests.invalidate()
  open.value = false
  structure.value = null
}

function openQuestion(row) {
  close()
  router.push({ path: '/knowledge/question', query: { questionId: row.questionId } })
}

const router = props.enableVersionList ? useRouter() : null
defineExpose({ show, showById, close })
</script>

<style scoped>
.detail-body { min-height: 160px; }
summary { cursor: pointer; margin-bottom: 12px; }
.version-query { margin-top: 16px; }
.version-select { width: 165px; }
.composition-layout {
  display: grid;
  grid-template-columns: minmax(160px, 1fr) minmax(0, 3fr);
  gap: 16px;
  margin-top: 12px;
}
@media (max-width: 760px) {
  .composition-layout { grid-template-columns: minmax(0, 1fr); }
}
</style>
