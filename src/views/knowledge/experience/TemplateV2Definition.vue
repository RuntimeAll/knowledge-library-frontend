<template>
  <section class="template-definition" aria-label="模板 v2 定义">
    <h4>模板 v2 定义</h4>
    <el-descriptions :column="1" border>
      <el-descriptions-item label="版本">第 {{ version.versionNo }} 版</el-descriptions-item>
      <el-descriptions-item v-if="definition.profile?.type" label="用途">
        {{ types[definition.profile.type] || definition.profile.type }}
      </el-descriptions-item>
      <el-descriptions-item v-if="definition.profile?.bodyDepth != null" label="正文展示层级">
        {{ definition.profile.bodyDepth }}
      </el-descriptions-item>
      <el-descriptions-item v-if="definition.profile?.requiredComponents?.length" label="必需部件">
        {{ definition.profile.requiredComponents.map(kind => components[kind] || kind).join('、') }}
      </el-descriptions-item>
      <el-descriptions-item v-if="sourceVersion" label="原模板版本编号">{{ sourceVersion }}</el-descriptions-item>
      <el-descriptions-item v-if="definitionHash" label="定义摘要">
        <code>{{ definitionHash }}</code>
      </el-descriptions-item>
    </el-descriptions>

    <template v-if="definition.profile && Array.isArray(definition.components)">
      <h4>版式部件</h4>
      <el-table :data="definition.components" row-key="kind" empty-text="此版本暂无部件">
        <el-table-column label="部件" width="115">
          <template #default="{ row }">{{ components[row.kind] || row.kind }}</template>
        </el-table-column>
        <el-table-column label="启用" width="75">
          <template #default="{ row }">{{ row.enabled ? '是' : '否' }}</template>
        </el-table-column>
        <el-table-column label="作用域 / 页序" min-width="120">
          <template #default="{ row }">{{ scopes[row.scope] || row.scope || row.order || '—' }}</template>
        </el-table-column>
        <el-table-column label="版式配置" min-width="250">
          <template #default="{ row }"><pre>{{ JSON.stringify(row.config, null, 2) }}</pre></template>
        </el-table-column>
      </el-table>
      <h4>可配置参数</h4>
      <el-table :data="definition.fieldSchema || []" empty-text="此版本无需填写自定义参数">
        <el-table-column label="参数" prop="key" min-width="145" />
        <el-table-column label="作用域" width="105"><template #default="{ row }">{{ scopes[row.scope] || row.scope }}</template></el-table-column>
        <el-table-column label="类型" min-width="105"><template #default="{ row }">{{ fieldTypes[row.type] || row.type }}</template></el-table-column>
        <el-table-column label="必填" width="75"><template #default="{ row }">{{ row.required ? '是' : '否' }}</template></el-table-column>
        <el-table-column label="默认值" min-width="125">
          <template #default="{ row }">{{ row.default == null ? '—' : JSON.stringify(row.default) }}</template>
        </el-table-column>
      </el-table>
    </template>
    <el-alert v-else title="此版本保留原模板及迁入依据，待补齐 v2 版式部件和参数规则。" type="info" :closable="false" />
  </section>
</template>

<script setup>
const types = { EXAM: '试卷', WORKBOOK: '教辅', TOPIC: '专项', DAILY_CHECKIN: '每日打卡' }
const components = {
  GLOBAL: '全局样式', COVER: '封面', TOC: '目录', BODY: '正文', ENDING: '尾页',
  HEADER: '页眉', FOOTER: '页脚', PAGE_NUMBER: '页码', WATERMARK: '水印'
}
const scopes = { ALL: '全篇', BODY_ONLY: '正文', FIRST_PAGE: '首页', DOCUMENT: '整份成品', NODE: '组合节点' }
const fieldTypes = { STRING: '文本', STRING_LIST: '文本列表', NUMBER: '数值', BOOLEAN: '开关', DATE: '日期' }
const props = defineProps({ version: { type: Object, required: true } })
const definition = computed(() => props.version.v2Definition)
const sourceVersion = computed(() => definition.value.originalVersionId ?? definition.value.sourceVersionId)
const definitionHash = computed(() => definition.value.definitionHash ?? definition.value.originalDefinitionHash
  ?? definition.value.sourceDefinitionHash ?? props.version.definitionHash)
</script>

<style scoped>
.template-definition {
  margin-bottom: 16px;
}
.el-alert {
  margin-top: 12px;
}
code, pre {
  overflow-wrap: anywhere;
}
pre {
  margin: 0;
  white-space: pre-wrap;
}
</style>
