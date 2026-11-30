<template>
  <el-form label-position="top" :disabled="disabled">
    <el-form-item label="修订说明">
      <el-input v-model="changeNote" type="textarea" :rows="2" maxlength="10000" show-word-limit />
    </el-form-item>
    <el-tabs v-model="mode" :before-leave="switchMode">
      <el-tab-pane label="页面与用途" name="page">
        <el-form-item label="模板用途">
          <el-select v-if="allowPreset" v-model="preset" aria-label="模板用途" @change="replacePreset">
            <el-option v-for="(name, type) in templateV2Types" :key="type" :label="name" :value="type" />
          </el-select>
          <span v-else>{{ templateV2Types[definition.profile?.type] }}</span>
        </el-form-item>
        <template v-if="pageConfig">
          <div class="page-settings">
            <el-form-item label="纸型">
              <el-select v-model="pageConfig.paper" aria-label="纸型">
                <el-option v-for="paper in paperSizes" :key="paper" :label="paper" :value="paper" />
              </el-select>
            </el-form-item>
            <el-form-item label="方向">
              <el-radio-group v-model="pageConfig.orientation">
                <el-radio value="PORTRAIT">纵向</el-radio>
                <el-radio value="LANDSCAPE">横向</el-radio>
              </el-radio-group>
            </el-form-item>
            <el-form-item v-if="globalConfig.title" label="标题字号（磅）">
              <el-input-number v-model="globalConfig.title.fontSizePt" :min="1" :max="120" />
            </el-form-item>
            <template v-if="pageConfig.marginMm">
              <el-form-item v-for="(label, key) in marginLabels" :key="key" :label="label">
                <el-input-number v-model="pageConfig.marginMm[key]" :min="0" :max="100" />
              </el-form-item>
            </template>
          </div>
        </template>
        <el-alert v-else type="warning" title="请在版式定义中补齐全局页面配置。" :closable="false" />
      </el-tab-pane>
      <el-tab-pane label="版式定义 JSON" name="definition">
        <el-form-item label="部件、参数和资源">
          <el-input v-model="jsonText" type="textarea" :rows="16" aria-label="版式定义 JSON" class="definition-json" />
        </el-form-item>
      </el-tab-pane>
      <el-tab-pane label="适用任务" name="applicability">
        <el-table :data="applicability" empty-text="未设置适用任务">
          <el-table-column label="资料处理类型" min-width="170">
            <template #default="{ row }">
              <el-select v-model="row.taskType" aria-label="资料处理类型">
                <el-option v-for="task in taskTypes" :key="task.value" :label="task.label" :value="task.value" />
              </el-select>
            </template>
          </el-table-column>
          <el-table-column label="练习类型" min-width="200">
            <template #default="{ row }">
              <el-select v-model="row.exerciseTypeCode" aria-label="练习类型" filterable allow-create default-first-option>
                <el-option label="常规练习（STANDARD）" value="STANDARD" />
                <el-option label="无练习输出（NONE）" value="NONE" />
              </el-select>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="100">
            <template #default="{ $index }">
              <el-button link type="danger" @click="applicability = applicability.filter((_, i) => i !== $index)">移除</el-button>
            </template>
          </el-table-column>
        </el-table>
        <el-button class="mt8" :disabled="applicability.length >= 100" @click="addApplicability">添加适用任务</el-button>
      </el-tab-pane>
    </el-tabs>
    <el-alert v-if="error" :title="error" type="warning" :closable="false" />
  </el-form>
</template>

<script setup>
import { newV2Definition, parseV2Definition, templateV2Types } from './template-v2-drafts'

defineProps({ disabled: Boolean, allowPreset: Boolean, taskTypes: { type: Array, required: true } })
const definition = defineModel('definition', { type: Object, required: true })
const changeNote = defineModel('changeNote', { type: String, default: '' })
const applicability = defineModel('applicability', { type: Array, default: () => [] })
const mode = ref('page')
const preset = ref(definition.value.profile?.type || 'EXAM')
const jsonText = ref('')
const error = ref('')
const paperSizes = ['A3', 'A4', 'A5', 'LETTER']
const marginLabels = { top: '上边距（毫米）', right: '右边距（毫米）', bottom: '下边距（毫米）', left: '左边距（毫米）' }
const globalConfig = computed(() => definition.value.components?.find(item => item?.kind === 'GLOBAL')?.config)
const pageConfig = computed(() => globalConfig.value?.page)

function addApplicability() {
  applicability.value = [...applicability.value, { taskType: 'PRACTICE', exerciseTypeCode: 'STANDARD' }]
}

function replacePreset(type) {
  definition.value = newV2Definition(type)
}

function readDefinition() {
  try {
    const next = parseV2Definition(mode.value === 'definition' ? jsonText.value : JSON.stringify(definition.value))
    error.value = ''
    return next
  } catch (failure) {
    error.value = failure.message
    return null
  }
}

function switchMode(next, previous) {
  if (previous === 'definition') {
    const parsed = readDefinition()
    if (!parsed) return false
    definition.value = parsed
    preset.value = parsed.profile.type
  }
  if (next === 'definition') jsonText.value = JSON.stringify(definition.value, null, 2)
  return true
}

defineExpose({ readDefinition })
</script>

<style scoped>
.page-settings {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 4px 20px;
}
.definition-json :deep(textarea) {
  font-family: ui-monospace, Consolas, monospace;
}
</style>
