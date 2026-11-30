<template>
  <el-dialog v-model="open" :title="dialogTitle" width="1120px" append-to-body destroy-on-close :close-on-click-modal="!saving && !sourceBusy" :close-on-press-escape="!saving && !sourceBusy" :show-close="!saving && !sourceBusy">
    <template-v2-draft-fields
      v-if="isV2 && !readonly"
      :key="v2EditorKey"
      ref="v2Fields"
      v-model:definition="form.v2Definition"
      v-model:change-note="form.changeNote"
      v-model:applicability="form.applicability"
      :task-types="taskTypes"
      :allow-preset="allowV2Preset"
      :disabled="saving"
    />
    <template-v2-definition v-else-if="form.v2Definition" :version="form" />
    <el-alert v-else-if="isV2" title="此版本暂无可编辑的 v2 定义。" type="info" :closable="false" />
    <template v-if="!isV2">
    <el-alert :title="form.status === 'PUBLISHED' ? '此版本已发布，内容保持不变。需要调整时，请复制为新草稿。' : readonly ? '当前账号可查看此草稿，修改需要模板维护权限。' : sourceMode ? '源模板保存真实原件、入口和使用规则；取源复用，不在本页执行源代码或生成 PDF。' : '保存排版规则和可配置字段；模板不绑定年级、教材或固定题单。'" type="info" :closable="false" class="mb8" />
    <el-tag class="mb8" :type="sourceMode ? 'warning' : 'info'">{{ sourceMode ? '源模板 · 取源复用' : '原生打印版式 · PDF 生成' }}</el-tag>
    <el-form label-width="110px" :disabled="readonly || saving || sourceBusy">
      <el-form-item label="修订说明"><el-input v-model="form.changeNote" type="textarea" :rows="2" maxlength="2000" /></el-form-item>
      <el-tabs v-model="activeTab">
        <el-tab-pane label="适用任务与练习" name="applicability">
          <p class="form-note">每行是一种准确的适用组合。未标注的旧版继续供原有生成入口使用，新任务按已标注的组合筛选。分类随发布版本冻结，需要调整时复制为新草稿。</p>
          <el-table :data="form.applicability" empty-text="未标注适用分类">
            <el-table-column label="资料处理类型" min-width="200"><template #default="{ row }"><el-select v-model="row.taskType"><el-option v-for="item in taskTypes" :key="item.value" :label="item.label" :value="item.value" /></el-select></template></el-table-column>
            <el-table-column label="练习类型" min-width="230"><template #default="{ row }"><el-select v-model="row.exerciseTypeCode" filterable allow-create default-first-option><el-option label="常规练习（STANDARD）" value="STANDARD" /><el-option label="无练习输出（NONE）" value="NONE" /></el-select></template></el-table-column>
            <el-table-column label="操作" width="110"><template #default="{ $index }"><el-button v-if="!readonly" link type="danger" @click="form.applicability.splice($index, 1)">移除此组合</el-button></template></el-table-column>
          </el-table>
          <el-button v-if="!readonly" class="mt8" :disabled="form.applicability.length >= 100" @click="form.applicability.push({ taskType:'PRACTICE', exerciseTypeCode:'STANDARD' })">添加适用组合</el-button>
          <p class="form-note">常规练习表示当前未细分的练习输出；题目录入可选择无练习输出。新增类型码使用大写字母、数字和下划线。20组练习可排入同一完整成品，学生版与教师版各输出一册。</p>
        </el-tab-pane>
        <el-tab-pane v-if="sourceMode" label="源模板定义" name="source">
          <p class="form-note">先在下方“源文件与使用规则”上传或登记 READY 原件，再按资源键指定入口和清单。文件内容仅供下载或纯文本阅读，本页不运行源文件。发布后定义与文件引用冻结。</p>
          <el-form-item label="入口资源键" required><el-select v-model="form.definition.source.entryResourceKey" filterable placeholder="选择真实入口原件"><el-option v-for="item in form.assets" :key="item.resourceKey" :label="item.resourceKey" :value="item.resourceKey" /></el-select></el-form-item>
          <el-form-item label="清单资源键" required><el-select v-model="form.definition.source.manifestResourceKey" filterable placeholder="选择配置或规则清单"><el-option v-for="item in form.assets" :key="item.resourceKey" :label="item.resourceKey" :value="item.resourceKey" /></el-select></el-form-item>
          <el-form-item label="说明资源键"><el-select v-model="form.definition.source.instructionResourceKey" clearable filterable placeholder="可选，选择使用说明"><el-option v-for="item in form.assets" :key="item.resourceKey" :label="item.resourceKey" :value="item.resourceKey" /></el-select></el-form-item>
          <el-form-item label="输出格式" required><el-checkbox-group v-model="form.definition.source.outputFormats"><el-checkbox v-for="format in outputFormats" :key="format" :value="format">{{ format }}</el-checkbox></el-checkbox-group></el-form-item>
        </el-tab-pane>
        <el-tab-pane v-if="!sourceMode" label="HTML 与样式" name="layout">
          <p class="form-note">文本字段使用 data-kb-field，题单使用唯一的 data-kb-slot="sections"。不支持脚本、外部地址及任意表达式。</p>
          <el-form-item label="模板 HTML"><el-input v-model="form.definition.html" type="textarea" :rows="10" class="code-input" /></el-form-item>
          <el-form-item label="打印 CSS"><el-input v-model="form.definition.css" type="textarea" :rows="8" class="code-input" /></el-form-item>
        </el-tab-pane>
        <el-tab-pane v-if="!sourceMode" label="页面与组织" name="page">
          <el-row :gutter="20">
            <el-col :span="12"><el-form-item label="纸型"><el-select v-model="form.definition.page.size"><el-option label="A4" value="A4" /><el-option label="A5" value="A5" /><el-option label="A3" value="A3" /></el-select></el-form-item></el-col>
            <el-col :span="12"><el-form-item label="方向"><el-radio-group v-model="form.definition.page.orientation"><el-radio value="portrait">纵向</el-radio><el-radio value="landscape">横向</el-radio></el-radio-group></el-form-item></el-col>
            <el-col v-for="side in margins" :key="side.key" :span="12"><el-form-item :label="side.label"><el-input-number v-model="form.definition.page[side.key]" :min="5" :max="40" /> 毫米</el-form-item></el-col>
            <el-col :span="12"><el-form-item label="字号"><el-input-number v-model="form.definition.page.fontSizePt" :min="8" :max="24" /> 磅</el-form-item></el-col>
            <el-col :span="12"><el-form-item label="行距"><el-input-number v-model="form.definition.page.lineHeight" :min="1" :max="3" :step="0.1" /></el-form-item></el-col>
            <el-col :span="12"><el-form-item label="分栏"><el-input-number v-model="form.definition.page.columns" :min="1" :max="3" /></el-form-item></el-col>
            <el-col :span="12"><el-form-item label="题目间距"><el-input-number v-model="form.definition.page.questionGapMm" :min="0" :max="30" /> 毫米</el-form-item></el-col>
            <el-col :span="12"><el-form-item label="作答留白"><el-input-number v-model="form.definition.page.answerSpaceMm" :min="0" :max="150" /> 毫米</el-form-item></el-col>
            <el-col :span="12"><el-form-item label="选项布局"><el-select v-model="form.definition.content.optionLayout"><el-option label="自动适配（4、2、1列）" value="AUTO" /><el-option label="固定列数" value="FIXED" /></el-select></el-form-item></el-col>
            <el-col v-if="form.definition.content.optionLayout !== 'AUTO'" :span="12"><el-form-item label="选项列数"><el-input-number v-model="form.definition.content.optionColumns" :min="1" :max="4" /></el-form-item></el-col>
            <el-col :span="12"><el-form-item label="图片最大宽度"><el-input-number v-model="form.definition.content.imageMaxWidthPercent" :min="10" :max="100" /> %</el-form-item></el-col>
            <el-col :span="12"><el-form-item label="题号规则"><el-select v-model="form.definition.organization.numbering"><el-option label="全文连续编号" value="CONTINUOUS" /><el-option label="每栏重新编号" value="SECTION" /></el-select></el-form-item></el-col>
          </el-row>
          <el-form-item label="换页与解析"><el-checkbox v-model="form.definition.organization.sectionPageBreak">栏目独立起页</el-checkbox><el-checkbox v-model="form.definition.organization.dayPageBreak">每天独立起页</el-checkbox><el-checkbox v-model="form.definition.content.showAnalysis">答案版显示解析</el-checkbox></el-form-item>
        </el-tab-pane>
        <el-tab-pane label="动态字段与默认值" name="fields">
          <p class="form-note">{{ sourceMode ? '字段类型支持文本、数字、开关和文本列表。保留主标题 title，字段名及默认值与源模板规则对应。' : '字段类型支持文本、数字、开关和文本列表；字段名必须与 HTML 的 data-kb-field 对应。页面填写与 Agent JSON 共用这些定义。' }}</p>
          <el-form-item label="字段定义 JSON"><el-input v-model="schemaText" type="textarea" :rows="14" class="code-input" /></el-form-item>
          <el-form-item label="默认值 JSON"><el-input v-model="defaultsText" type="textarea" :rows="8" class="code-input" /></el-form-item>
        </el-tab-pane>
        <el-tab-pane v-if="!sourceMode" label="模板固定资源" name="assets">
          <el-alert title="使用已上传的资产编号登记徽标或固定插图，HTML 中使用 data-kb-resource 引用资源键。引用会保护资产免于误删。" :closable="false" type="info" class="mb8" />
          <el-form-item label="资源 JSON"><el-input v-model="assetsText" type="textarea" :rows="12" class="code-input" placeholder='[{"resourceKey":"logo","assetId":"实际资产编号","assetRole":"TEMPLATE_IMAGE"}]' /></el-form-item>
        </el-tab-pane>
      </el-tabs>
    </el-form>
    <template-source-assets v-if="sourceMode" :key="form.id || 'new-source'" v-model="form.assets" :readonly="readonly" :disabled="saving" @busy="sourceBusy = $event" />
    <el-collapse v-if="!sourceMode" v-model="previewPanels" @change="refreshPreview"><el-collapse-item title="版式预览与动态字段试填" name="preview">
      <p class="form-note">预览展示模板和示例题插槽。正式图片、公式与 PDF 分页在生成任务中校验。</p>
      <el-button size="small" icon="Refresh" @click="refreshPreview">应用当前编辑并刷新预览</el-button>
      <el-row :gutter="20" class="mt8"><el-col :span="9"><el-form label-width="90px"><template-fields v-model="previewValues" :fields="previewFields" /></el-form></el-col><el-col :span="15"><iframe title="模板安全预览" sandbox="" :srcdoc="previewDocument" class="template-preview" /></el-col></el-row>
    </el-collapse-item></el-collapse>
    </template>
    <template #footer><el-button v-if="!readonly" v-hasPermi="['knowledge:experience:edit']" type="primary" :loading="saving" :disabled="sourceBusy" @click="save">保存草稿</el-button><el-button :disabled="saving || sourceBusy" @click="open = false">关闭</el-button></template>
  </el-dialog>
</template>
<script setup>
import { ElMessage } from 'element-plus'
import { getExperienceVersion, listExperienceVersions, saveExperienceVersion } from '@/api/knowledge/experience'
import { checkPermi } from '@/utils/permission'
import TemplateFields from './TemplateFields.vue'
import TemplateSourceAssets from './TemplateSourceAssets.vue'
import TemplateV2Definition from '../experience/TemplateV2Definition.vue'
import TemplateV2DraftFields from '../experience/TemplateV2DraftFields.vue'
import { editableV2Definition, newV2Definition, V2_TEMPLATE_SCHEMA, v2DraftPayload } from '../experience/template-v2-drafts'
import { createRequestGeneration } from '@/utils/request-generation'
import { defaultTemplate, templatePreview } from './templateDefinition'
const emit = defineEmits(['saved'])
const open = ref(false), readonly = ref(false), saving = ref(false), activeTab = ref('layout'), form = ref(defaultTemplate())
const schemaText = ref('[]'), defaultsText = ref('{}'), assetsText = ref('[]'), previewPanels = ref([]), previewValues = ref({}), previewFields = ref([]), previewDefinition = ref({})
const taskTypes = [{ value:'VARIANT', label:'举一反三' }, { value:'PRACTICE', label:'专项练习' }, { value:'INTAKE', label:'题目录入' }, { value:'ERROR_COLLECTION', label:'错题收集' }, { value:'GRADING', label:'作业批改' }, { value:'COURSEWARE', label:'互动课件' }, { value:'KNOWLEDGE', label:'知识默写' }, { value:'LESSON_PLAN', label:'教学设计' }, { value:'ADHOC', label:'临时任务' }]
const outputFormats = ['PDF', 'HTML', 'JSON', 'PNG', 'JPG', 'DOCX', 'TXT']
const sourceMode = computed(() => form.value.schemaVersion === 'kb-source-template/v1')
const isV2 = computed(() => form.value.schemaVersion === V2_TEMPLATE_SCHEMA)
const v2Fields = ref()
const v2EditorKey = ref(0)
const allowV2Preset = ref(false)
const dialogTitle = computed(() => {
  if (readonly.value) {
    if (isV2.value) return '查看模板 v2 定义'
    return form.value.status === 'DRAFT' ? '查看模板草稿' : '查看已冻结模板版本'
  }
  return form.value.id ? '编辑模板草稿' : '新增模板版本'
})
const versionRequests = createRequestGeneration()
watch(open, visible => { if (!visible) versionRequests.invalidate() })
onBeforeUnmount(versionRequests.invalidate)
const sourceBusy = ref(false)
const margins = [{ key:'marginTopMm', label:'上边距' }, { key:'marginRightMm', label:'右边距' }, { key:'marginBottomMm', label:'下边距' }, { key:'marginLeftMm', label:'左边距' }]
let experienceId
let v2Creation
const previewDocument = computed(() => templatePreview(previewDefinition.value, previewValues.value))
async function show(id, version, copy = false, experienceType = 'LAYOUT', forceReadonly = false, preferV2 = false) {
  const ticket = versionRequests.start()
  const initial = defaultTemplate()
  if (experienceType === 'SOURCE_TEMPLATE') {
    initial.schemaVersion = 'kb-source-template/v1'
    initial.definition = { source: { entryResourceKey: '', manifestResourceKey: '', outputFormats: [] } }
    initial.applicability = [{ taskType: 'PRACTICE', exerciseTypeCode: 'STANDARD' }]
  } else if (preferV2) {
    initial.schemaVersion = V2_TEMPLATE_SCHEMA
    initial.v2Definition = newV2Definition()
  }
  const current = version?.id ? (await getExperienceVersion(version.id)).data : initial
  if (!versionRequests.current(ticket)) return
  if (version?.id && String(current.experienceId) !== String(id)) throw new Error('该版本不属于所选模板')
  const next = structuredClone(current)
  const editingV2 = current.schemaVersion === V2_TEMPLATE_SCHEMA
  const validDefinition = !editingV2 || current.v2Definition?.schemaVersion === V2_TEMPLATE_SCHEMA
  if (copy && !validDefinition) {
    ElMessage.error('该版本缺少可复用的 v2 版式定义。')
    return
  }
  if (copy) {
    delete next.id
    delete next.rowVersion
    delete next.versionNo
    next.changeNote = `基于第 ${current.versionNo} 版调整`
    next.status = 'DRAFT'
  }
  const readOnly = forceReadonly || !validDefinition || !checkPermi(['knowledge:experience:edit'])
    || (!!next.id && next.status !== 'DRAFT')
  let creation
  if (editingV2 && !readOnly) {
    next.v2Definition = editableV2Definition(next.v2Definition)
    if (!next.id) {
      const latest = await listExperienceVersions(id, { pageNum: 1, pageSize: 1 })
      if (!versionRequests.current(ticket)) return
      creation = { expectedVersionNo: latest.rows[0]?.versionNo ?? 0, idempotencyKey: globalThis.crypto.randomUUID() }
    }
  }
  experienceId = id
  v2Creation = creation
  form.value = next
  v2EditorKey.value = ticket
  allowV2Preset.value = editingV2 && !version?.id
  sourceBusy.value = false
  readonly.value = readOnly
  if (isV2.value) {
    open.value = true
    return
  }
  if (copy) delete form.value.v2Definition
  form.value.applicability ??= []
  if (!sourceMode.value) form.value.definition.content.optionLayout ??= 'FIXED'
  form.value.assets ??= []
  activeTab.value = sourceMode.value ? 'source' : readonly.value ? 'page' : 'layout'
  previewPanels.value = []
  schemaText.value = JSON.stringify(form.value.fieldSchema || [], null, 2)
  defaultsText.value = JSON.stringify(form.value.defaultValues || {}, null, 2)
  assetsText.value = JSON.stringify(form.value.assets || [], null, 2)
  if (!sourceMode.value) refreshPreview()
  open.value = true
}
function parseEditor() {
  const fieldSchema = JSON.parse(schemaText.value), defaultValues = JSON.parse(defaultsText.value), assets = sourceMode.value ? form.value.assets : JSON.parse(assetsText.value)
  if (!Array.isArray(fieldSchema) || !Array.isArray(assets) || !defaultValues || Array.isArray(defaultValues) || typeof defaultValues !== 'object') throw new Error('字段和资源应为 JSON 数组，默认值应为 JSON 对象')
  if (sourceMode.value) validateSource(assets)
  return { fieldSchema, defaultValues, assets }
}
function validateSource(assets) {
  const source = form.value.definition.source
  if (!form.value.applicability.length) throw new Error('源模板至少填写一种适用组合')
  if (!source.entryResourceKey || !source.manifestResourceKey || !source.outputFormats?.length) throw new Error('请选择入口、清单和至少一种输出格式')
  const keys = new Set(assets.map(item => item.resourceKey))
  if ([source.entryResourceKey, source.manifestResourceKey, source.instructionResourceKey].filter(Boolean).some(key => !keys.has(key))) throw new Error('定义中的资源键必须关联已登记的真实原件')
  if (assets.some(item => !item.assetId || !item.resourceKey || item.assetRole !== 'TEMPLATE_SOURCE' || !/^[a-f0-9]{64}$/i.test(item.sha256 || ''))) throw new Error('每个源文件需包含真实资产编号、资源键和 SHA-256')
  if (keys.size !== assets.length) throw new Error('源文件资源键不能重复')
}
function refreshPreview() {
  if (sourceMode.value) return
  try {
    const { fieldSchema, defaultValues } = parseEditor()
    previewFields.value = fieldSchema
    previewValues.value = { ...Object.fromEntries(fieldSchema.filter(f => f.defaultValue !== undefined).map(f => [f.key, f.defaultValue])), ...defaultValues }
    previewDefinition.value = JSON.parse(JSON.stringify(form.value.definition))
  } catch (error) { ElMessage.error(`无法预览：${error.message}`) }
}
async function save() {
  if (readonly.value || saving.value || sourceBusy.value) return
  let payload
  try {
    if (isV2.value) {
      const definition = v2Fields.value?.readDefinition()
      if (!definition) return
      payload = v2DraftPayload(form.value, definition, v2Creation)
    } else {
      payload = legacyPayload()
    }
  } catch (error) { ElMessage.error(error.message); return }
  saving.value = true
  try {
    const response = await saveExperienceVersion(experienceId, payload)
    ElMessage.success('模板草稿已保存')
    open.value = false
    emit('saved', response.data)
  } finally { saving.value = false }
}
function legacyPayload() {
  const { id, rowVersion, applicability, definition, changeNote } = form.value
  const source = sourceMode.value ? { ...definition.source } : null
  if (source && !source.instructionResourceKey) delete source.instructionResourceKey
  return {
    ...(id ? { id, rowVersion } : {}),
    schemaVersion: sourceMode.value ? 'kb-source-template/v1' : 'kb-layout-template/v1',
    ...parseEditor(),
    applicability,
    definition: sourceMode.value ? { source } : definition,
    changeNote
  }
}
defineExpose({ show })
</script>
<style scoped>
.form-note{font-size:13px;color:#606266;line-height:1.8}.code-input :deep(textarea){font-family:Consolas,monospace;font-size:13px}.template-preview{border:1px solid #dcdfe6;width:100%;height:520px;background:#f5f7fa}
</style>
