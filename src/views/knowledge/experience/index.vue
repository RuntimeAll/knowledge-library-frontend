<template>
  <div class="app-container">
    <el-alert title="资料模板分为原生打印版式和源模板。原生版式用于生成 PDF；源模板保存真实原件与规则，发布后取源复用。" type="info" :closable="false" class="mb8" />
    <el-tabs v-model="activeTab" @tab-change="changeTab">
      <el-tab-pane label="资料模板" name="templates">
        <el-form v-show="showSearch" inline @submit.prevent="search">
          <el-form-item label="模板名称"><el-input v-model="query.name" clearable placeholder="请输入名称" @keyup.enter="search" /></el-form-item>
          <el-form-item label="状态"><enum-select v-model="query.status" field="experienceStatus" clearable style="width:150px" /></el-form-item>
          <el-form-item><el-button type="primary" icon="Search" @click="search">搜索</el-button><el-button icon="Refresh" @click="reset">重置</el-button></el-form-item>
        </el-form>
        <el-row :gutter="10" class="mb8"><el-col :span="1.5"><el-button v-hasPermi="['knowledge:experience:add']" type="primary" plain icon="Plus" @click="edit()">新增资料模板</el-button></el-col><el-col :span="1.5"><el-button v-hasPermi="['knowledge:render:add']" type="success" plain @click="generateRef.show()">选择模板生成</el-button></el-col><right-toolbar v-model:showSearch="showSearch" @queryTable="load" /></el-row>
        <template-delete-blocker-alert v-if="directoryError" :failure="directoryError" :can-read-products="canReadProducts"
          @close="directoryError = null" @open-products="productDrawerRef?.show(directoryError.row)" />
        <el-table v-loading="loading" :data="rows" row-key="id" empty-text="暂无模板，请新增资料模板并发布模板版本">
          <el-table-column label="编号" prop="id" width="85" />
          <el-table-column label="模板名称" prop="name" min-width="180"><template #default="{ row }"><el-button link type="primary" @click="showVersions(row)">{{ row.name }}</el-button></template></el-table-column>
          <el-table-column label="模板类型" width="150"><template #default="{ row }">{{ templateTypeLabel(row.experienceType) }}</template></el-table-column>
          <el-table-column label="使用说明" prop="description" min-width="250" show-overflow-tooltip />
          <el-table-column label="状态" width="100"><template #default="{ row }">{{ label('experienceStatus', row.status) }}</template></el-table-column>
          <el-table-column label="更新时间" width="170"><template #default="{ row }">{{ row.updateTime || row.createTime || '—' }}</template></el-table-column>
          <el-table-column label="操作" width="350" fixed="right">
            <template #default="{ row }">
              <el-button v-if="canReadProducts" link type="primary" @click="productDrawerRef?.show(row)">关联成品</el-button>
              <el-button v-hasPermi="['knowledge:experience:query']" link type="primary" @click="showVersions(row)">版本与预览</el-button>
              <el-button v-hasPermi="['knowledge:experience:edit']" link type="primary" @click="edit(row)">编辑目录</el-button>
              <el-button v-hasPermi="['knowledge:experience:remove']" link type="danger" :loading="directoryRemoving === row.id" :disabled="!!directoryRemoving" @click="remove(row)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>
        <pagination v-show="total > 0" :total="total" v-model:page="query.pageNum" v-model:limit="query.pageSize" @pagination="load" />
      </el-tab-pane>
      <el-tab-pane v-if="checkPermi(['knowledge:render:query'])" label="生成任务" name="jobs">
        <el-form inline @submit.prevent="searchJobs"><el-form-item label="任务状态"><enum-select v-model="jobQuery.status" field="renderStatus" clearable style="width:180px" /></el-form-item><el-button type="primary" icon="Search" @click="searchJobs">搜索</el-button><el-button icon="Refresh" @click="loadJobs">刷新</el-button></el-form>
        <el-table v-loading="jobsLoading" :data="jobs" empty-text="暂无生成任务">
          <el-table-column label="任务编号" prop="id" width="110" /><el-table-column label="提交编号" prop="idempotencyKey" min-width="260" show-overflow-tooltip /><el-table-column label="模板版本编号" prop="templateVersionId" width="125" />
          <el-table-column label="状态" width="110"><template #default="{ row }">{{ label('renderStatus', row.status) }}</template></el-table-column><el-table-column label="创建时间" prop="createTime" width="170" /><el-table-column label="失败原因" prop="errorMessage" min-width="200" show-overflow-tooltip /><el-table-column label="操作" width="150"><template #default="{ row }"><el-button link type="primary" @click="jobRef.show(row.id)">查看任务与成品</el-button></template></el-table-column>
        </el-table>
        <pagination v-show="jobsTotal > 0" :total="jobsTotal" v-model:page="jobQuery.pageNum" v-model:limit="jobQuery.pageSize" @pagination="loadJobs" />
      </el-tab-pane>
    </el-tabs>

    <el-dialog v-model="editOpen" :title="form.id ? '编辑资料模板' : '新增资料模板'" width="660px" append-to-body :close-on-click-modal="!saving">
      <el-form ref="formRef" :model="form" :rules="rules" label-width="100px" :disabled="saving">
        <el-form-item label="稳定编码" prop="code"><el-input v-model="form.code" maxlength="64" :disabled="!!form.id" placeholder="如 daily-practice" /></el-form-item>
        <el-form-item label="模板名称" prop="name"><el-input v-model="form.name" maxlength="200" show-word-limit /></el-form-item>
        <el-form-item label="模板类型" prop="experienceType"><el-select v-model="form.experienceType"><el-option label="原生打印版式" value="LAYOUT" /><el-option label="源模板（取源复用）" value="SOURCE_TEMPLATE" /></el-select></el-form-item>
        <el-form-item label="状态" prop="status"><enum-select v-model="form.status" field="experienceStatus" /></el-form-item>
        <el-form-item label="适用场景"><el-input v-model="form.description" type="textarea" :rows="3" maxlength="5000" /></el-form-item>
        <el-form-item label="使用经验"><el-input v-model="form.usageNotes" type="textarea" :rows="4" maxlength="10000" placeholder="说明这个版式适用于什么任务，怎样调整效果更好" /></el-form-item>
        <el-form-item label="备注"><el-input v-model="form.remark" type="textarea" :rows="2" maxlength="500" /></el-form-item>
      </el-form>
      <template #footer><el-button type="primary" :loading="saving" @click="save">保存</el-button><el-button :disabled="saving" @click="editOpen = false">取消</el-button></template>
    </el-dialog>

    <el-drawer v-model="versionsOpen" :title="`${experience.name || '资料模板'} · 版本管理`" size="min(1100px, 100vw)" append-to-body destroy-on-close>
      <div v-if="versionsOpen && !previewInitializing" ref="previewAnchor">
        <template-version-artifacts :experience="experience" :version="previewVersion" :allow-other-version="!previewExact" @select-job="showSampleJob" @show-version="showPreviewVersionDetails" />
      </div>
      <p v-else class="mb8" role="status">正在读取模板版本</p>
      <el-descriptions :column="1" border class="mb8"><el-descriptions-item label="模板类型">{{ templateTypeLabel(experience.experienceType) }}</el-descriptions-item><el-descriptions-item label="适用场景">{{ experience.description || '未填写' }}</el-descriptions-item><el-descriptions-item label="使用经验"><span class="preserve-lines">{{ experience.usageNotes || '未填写' }}</span></el-descriptions-item></el-descriptions>
      <el-row :gutter="10" class="mb8">
        <el-col :span="1.5">
          <el-button v-hasPermi="['knowledge:experience:edit']" type="primary" plain icon="Plus" @click="newDraft()">新增草稿</el-button>
          <el-button v-if="experience.experienceType === 'LAYOUT'" v-hasPermi="['knowledge:experience:edit']" link @click="newDraft(false)">新增旧版草稿</el-button>
        </el-col>
        <el-col :span="1.5">
          <enum-select v-model="versionQuery.status" field="experienceVersionStatus" clearable style="width:170px" @update:model-value="searchVersions" />
        </el-col>
        <el-col :span="1.5"><el-button icon="Refresh" @click="loadVersions">刷新</el-button></el-col>
      </el-row>
      <el-table v-loading="versionsLoading" :data="versions" empty-text="暂无版本，请先新增草稿">
        <el-table-column label="版本" width="95"><template #default="{ row }">第 {{ row.versionNo }} 版</template></el-table-column><el-table-column label="状态" width="120"><template #default="{ row }">{{ label('experienceVersionStatus', row.status) }}</template></el-table-column><el-table-column label="修订说明" prop="changeNote" min-width="220" show-overflow-tooltip /><el-table-column label="发布时间" prop="publishTime" width="170" />
        <el-table-column label="操作" width="425" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="versionEditorRef.show(experience.id, row, false, experience.experienceType)">
              {{ versionAction(row) }}
            </el-button>
            <el-button link type="primary" @click="showPreview(row)">预览成品</el-button>
            <el-button
              v-if="row.schemaVersion !== V2_TEMPLATE_SCHEMA || row.status === 'PUBLISHED'"
              v-hasPermi="['knowledge:experience:edit']"
              link type="primary"
              @click="versionEditorRef.show(experience.id, row, true, experience.experienceType)"
            >复制草稿</el-button>
            <el-button
              v-if="row.status === 'DRAFT'"
              v-hasPermi="['knowledge:experience:publish']"
              link type="success"
              :loading="publishing === row.id"
              :disabled="removing === row.id"
              @click="publish(row)"
            >发布</el-button>
            <el-button
              v-if="row.status === 'DRAFT'"
              v-hasPermi="['knowledge:experience:remove']"
              link type="danger"
              :loading="removing === row.id"
              :disabled="publishing === row.id"
              @click="removeDraft(row)"
            >删除草稿</el-button>
            <el-button
              v-if="row.status === 'PUBLISHED' && experience.status === 'ACTIVE' && experience.experienceType === 'LAYOUT' && (row.schemaVersion == null || row.schemaVersion === 'kb-layout-template/v1')"
              v-hasPermi="['knowledge:render:add']"
              link type="primary"
              @click="generateRef.show({ templateVersionId: row.id })"
            >生成成品</el-button>
          </template>
        </el-table-column>
      </el-table>
      <pagination v-show="versionsTotal > 0" :total="versionsTotal" v-model:page="versionQuery.pageNum" v-model:limit="versionQuery.pageSize" @pagination="loadVersions" />
    </el-drawer>
    <template-product-drawer v-if="canReadProducts" ref="productDrawerRef" />
    <template-version-editor ref="versionEditorRef" @saved="refreshChangedVersion" />
    <generate-dialog ref="generateRef" @created="onCreated" />
    <render-job-detail ref="jobRef" @copy="copyJob" @changed="loadJobs" />
  </div>
</template>
<script setup>
import { ElMessage, ElMessageBox } from 'element-plus'
import { checkPermi } from '@/utils/permission'
import { listExperiences, getExperience, saveExperience, getExperienceDeleteBlockers, removeExperience, listExperienceVersions, getExperienceVersion, publishExperienceVersion, removeExperienceVersion, listRenderJobs } from '@/api/knowledge/experience'
import EnumSelect from '../components/EnumSelect.vue'
import TemplateVersionEditor from '../components/TemplateVersionEditor.vue'
import GenerateDialog from '../components/GenerateDialog.vue'
import RenderJobDetail from '../components/RenderJobDetail.vue'
import TemplateVersionArtifacts from './TemplateVersionArtifacts.vue'
import TemplateProductDrawer from './TemplateProductDrawer.vue'
import TemplateDeleteBlockerAlert from './TemplateDeleteBlockerAlert.vue'
import { V2_TEMPLATE_SCHEMA } from './template-v2-drafts'
import { label } from '../components/labels'

defineOptions({ name: 'KnowledgeExperience' })
const route = useRoute()
const activeTab = ref('templates'), showSearch = ref(true), loading = ref(false), rows = ref([]), total = ref(0)
const query = reactive({ name:'', status:undefined, pageNum:1, pageSize:10 })
const formRef = ref(), form = ref({}), editOpen = ref(false), saving = ref(false), experience = ref({})
const versionsOpen = ref(false), versionsLoading = ref(false), versions = ref([]), versionsTotal = ref(0), publishing = ref(null), removing = ref(null), versionEditorRef = ref()
const versionQuery = reactive({ status:undefined, pageNum:1, pageSize:10 })
const previewVersion = shallowRef(null), previewExact = ref(false), previewInitializing = ref(false), previewAnchor = ref()
const generateRef = ref(), jobRef = ref(), jobsLoading = ref(false), jobs = ref([]), jobsTotal = ref(0), jobQuery = reactive({ status:undefined, pageNum:1, pageSize:10 })
const canEdit = computed(() => checkPermi(['knowledge:experience:edit']))
const productDrawerRef = ref(), directoryError = shallowRef(null), directoryRemoving = ref(null)
const canReadProducts = computed(() => checkPermi(['knowledge:experience:query']) && checkPermi(['knowledge:product:query']))
const rules = { code:[{ required:true, message:'请填写稳定编码', trigger:'blur' }], name:[{ required:true, message:'请填写模板名称', trigger:'blur' }], status:[{ required:true, message:'请选择状态', trigger:'change' }], experienceType:[{ required:true, message:'请选择模板类型', trigger:'change' }] }
const templateTypeLabel = type => ({ LAYOUT:'原生打印版式', SOURCE_TEMPLATE:'源模板（取源复用）' }[type] || label('experienceType', type))
let listGeneration = 0, drawerGeneration = 0, versionGeneration = 0, jobGeneration = 0
async function load() {
  const ticket = ++listGeneration; loading.value = true
  try { const response = await listExperiences(query); if (ticket === listGeneration) { rows.value = response.rows || []; total.value = Number(response.total || 0) } }
  finally { if (ticket === listGeneration) loading.value = false }
}
function search() { query.pageNum = 1; load() }
function reset() { Object.assign(query, { name:'', status:undefined, pageNum:1 }); load() }
async function edit(row) { form.value = row?.id ? (await getExperience(row.id)).data : { code:'', name:'', experienceType:'LAYOUT', status:'ACTIVE', description:'', usageNotes:'', remark:'' }; editOpen.value = true; nextTick(() => formRef.value?.clearValidate()) }
async function save() {
  if (!(await formRef.value.validate().catch(() => false))) return
  saving.value = true
  try { await saveExperience(form.value); editOpen.value = false; ElMessage.success('资料模板已保存，请在版本管理中维护版本'); await load() }
  finally { saving.value = false }
}
async function inspectDeleteBlockers(id) {
  try {
    const { data } = await getExperienceDeleteBlockers(id)
    if (String(data?.experienceId) === String(id) && typeof data?.blocked === 'boolean' && Array.isArray(data?.blockers)) {
      return data
    }
    throw new Error('未能核对模板引用，请刷新后重试')
  } catch (error) {
    if (error.businessCode === 404 || error.response?.status === 404) return null
    throw error
  }
}
function showDeleteBlockers(row, check) {
  if (!check?.blocked) return false
  directoryError.value = { message: `无法删除「${row.name}」`, blockers: check.blockers }
  return true
}
async function remove(row) {
  if (directoryRemoving.value) return
  directoryRemoving.value = row.id
  directoryError.value = null
  try {
    let check
    try {
      check = await inspectDeleteBlockers(row.id)
    } catch {
      directoryError.value = { message: `未能核对「${row.name}」的删除条件，请刷新后重试` }
      return
    }
    if (showDeleteBlockers(row, check)) return
    try {
      await ElMessageBox.confirm('确认删除资料模板「' + row.name + '」？已有成品绑定或被任务引用的模板无法删除。', '删除确认', { type:'warning' })
    } catch {
      return
    }
    try {
      await removeExperience(row.id)
    } catch (error) {
      if (error.businessCode === 409 || error.response?.status === 409) {
        const latest = await inspectDeleteBlockers(row.id).catch(() => null)
        if (showDeleteBlockers(row, latest)) return
      }
      const message = error.message || '模板删除结果暂未确认，请刷新核对'
      const showProducts = /关联成品|绑定成品/.test(message)
      directoryError.value = { row, message, showProducts }
      return
    }
    ElMessage.success('资料模板已删除')
    await load()
    if (!rows.value.length && query.pageNum > 1) {
      query.pageNum = Math.max(1, Math.ceil(total.value / query.pageSize))
      await load()
    }
  } finally {
    directoryRemoving.value = null
  }
}
async function showVersions(row, exactVersionId) {
  const ticket = ++drawerGeneration
  const response = await getExperience(row.id)
  if (ticket !== drawerGeneration) return
  ++versionGeneration
  experience.value = response.data
  versions.value = []
  versionsTotal.value = 0
  versionQuery.pageNum = 1
  versionQuery.status = undefined
  previewVersion.value = null
  previewExact.value = Boolean(exactVersionId)
  previewInitializing.value = true
  versionsOpen.value = true
  try {
    await loadVersions()
    if (ticket !== drawerGeneration || !versionsOpen.value) return
    if (exactVersionId) {
      const match = versions.value.find(version => String(version.id) === String(exactVersionId))
      const exact = match || (await getExperienceVersion(exactVersionId)).data
      if (ticket !== drawerGeneration || !versionsOpen.value) return
      if (String(exact?.experienceId) === String(row.id)) previewVersion.value = exact
      return
    }
    previewVersion.value = versions.value.find(version => version.status === 'PUBLISHED') || versions.value[0]
    if (previewVersion.value?.status !== 'PUBLISHED' && versionsTotal.value > versions.value.length) {
      const { rows } = await listExperienceVersions(row.id, { status: 'PUBLISHED', pageNum: 1, pageSize: 1 })
      if (ticket === drawerGeneration && versionsOpen.value && rows?.length) previewVersion.value = rows[0]
    }
  } finally {
    if (ticket === drawerGeneration) previewInitializing.value = false
  }
}
async function showPreview(row) {
  previewVersion.value = row
  previewExact.value = true
  await nextTick()
  previewAnchor.value?.scrollIntoView({ block: 'start' })
}
function showPreviewVersionDetails(versionId) {
  if (!versionId) return
  versionEditorRef.value?.show(experience.value.id, { id: versionId }, false, experience.value.experienceType, true)
}
function showSampleJob(id, options) {
  jobRef.value.show(id, options)
}
function searchVersions() { versionQuery.pageNum = 1; loadVersions() }
async function loadVersions() {
  if (!experience.value.id) return
  const ticket = ++versionGeneration; versionsLoading.value = true
  try {
    const response = await listExperienceVersions(experience.value.id, versionQuery)
    if (ticket !== versionGeneration) return
    versions.value = response.rows || []
    versionsTotal.value = Number(response.total || 0)
    if (!versions.value.length && versionQuery.pageNum > 1) {
      versionQuery.pageNum = Math.max(1, Math.ceil(versionsTotal.value / versionQuery.pageSize))
      return await loadVersions()
    }
    return versions.value
  }
  finally { if (ticket === versionGeneration) versionsLoading.value = false }
}
function newDraft(preferV2 = true) {
  versionEditorRef.value?.show(experience.value.id, undefined, false, experience.value.experienceType, false, preferV2)
}

function versionAction(row) {
  if (row.status === 'DRAFT' && canEdit.value) {
    return experience.value.experienceType === 'SOURCE_TEMPLATE' ? '编辑源模板' : '编辑草稿'
  }
  if (row.schemaVersion === V2_TEMPLATE_SCHEMA) return '查看 v2 定义'
  return experience.value.experienceType === 'SOURCE_TEMPLATE' ? '查看与取源' : '查看版式'
}

async function refreshChangedVersion(changed) {
  if (!changed) return
  const owner = experience.value.id
  if (String(changed.experienceId) !== String(owner)) return
  if (String(previewVersion.value?.id) === String(changed.id)) previewVersion.value = changed
  versionQuery.status = undefined
  versionQuery.pageNum = 1
  await loadVersions()
}

async function publish(row) {
  if (publishing.value || removing.value === row.id) return
  try { await ElMessageBox.confirm(`发布第 ${row.versionNo} 版后，模板定义、配置字段、资源与适用分类将冻结。确认发布？`, '发布模板', { type:'warning' }) }
  catch { return }
  if (publishing.value || removing.value === row.id) return
  publishing.value = row.id
  try {
    let expectedDefinitionHash
    if (row.schemaVersion === V2_TEMPLATE_SCHEMA) {
      expectedDefinitionHash = row.definitionHash || (await getExperienceVersion(row.id)).data.definitionHash
      if (!expectedDefinitionHash) {
        ElMessage.error('无法读取待发布模板的定义摘要，请重新加载版本')
        return
      }
    }
    const response = await publishExperienceVersion(row.id, row.rowVersion, expectedDefinitionHash)
    ElMessage.success('模板版本已发布')
    await refreshChangedVersion(response.data)
  }
  finally { publishing.value = null }
}

async function removeDraft(row) {
  if (removing.value || publishing.value === row.id || row.status !== 'DRAFT') return
  const owner = experience.value.id
  try { await ElMessageBox.confirm(`删除第 ${row.versionNo} 版草稿？`, '删除草稿', { type: 'warning' }) }
  catch { return }
  if (removing.value || publishing.value === row.id || experience.value.id !== owner) return
  removing.value = row.id
  try {
    await removeExperienceVersion(row.id)
    ElMessage.success('模板草稿已删除')
    if (experience.value.id !== owner) return
    const previewRemoved = String(previewVersion.value?.id) === String(row.id)
    if (previewRemoved) {
      previewVersion.value = null
      previewExact.value = false
    }
    const page = await loadVersions()
    if (experience.value.id !== owner) return
    if (page && previewRemoved) previewVersion.value = page.find(version => version.status === 'PUBLISHED') || page[0]
  }
  finally { removing.value = null }
}

function changeTab(tab) { if (tab === 'jobs') loadJobs() }
function searchJobs() { jobQuery.pageNum = 1; loadJobs() }
async function loadJobs() {
  if (!checkPermi(['knowledge:render:query'])) return
  const ticket = ++jobGeneration; jobsLoading.value = true
  try { const response = await listRenderJobs(jobQuery); if (ticket === jobGeneration) { jobs.value = response.rows || []; jobsTotal.value = Number(response.total || 0) } }
  finally { if (ticket === jobGeneration) jobsLoading.value = false }
}
function onCreated() { if (activeTab.value === 'jobs') loadJobs() }
function copyJob(job) { generateRef.value.show({ request:job.configSnapshot, previousOutputs:job.outputs }) }
async function openRouteTemplate() {
  if (route.path !== '/knowledge/experience' || !/^[1-9]\d*$/.test(String(route.query.templateId ?? ''))) return
  const { templateId, templateVersionId } = route.query
  try {
    const exactVersionId = /^[1-9]\d*$/.test(String(templateVersionId ?? '')) ? templateVersionId : undefined
    await showVersions({ id: templateId }, exactVersionId)
  } catch (failure) { ElMessage.error(failure.message || '模板版本读取失败') }
}
watch(() => [route.query.templateId, route.query.templateVersionId], openRouteTemplate)
onMounted(() => {
  load()
  openRouteTemplate()
})
</script>
<style scoped>.preserve-lines{white-space:pre-wrap}</style>
