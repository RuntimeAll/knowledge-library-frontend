<template>
  <section v-if="outline.catalogKind === 'TEXTBOOK'" class="coverage-panel" aria-label="目录覆盖与待补">
    <div class="coverage-panel__summary">
      <h3>目录覆盖</h3>
      <el-tag :type="coverageTypes[outline.coverageStatus] || 'info'">
        {{ coverageLabels[outline.coverageStatus] || '待评估' }}
      </el-tag>
      <span>已录 {{ outline.nodeCount ?? '—' }} 个节点</span>
      <el-button
        v-if="outline.pendingKpCount > 0"
        v-hasPermi="['knowledge:kp:list']"
        link
        type="primary"
        @click="$emit('browse-pending')"
      >
        待挂章 {{ outline.pendingKpCount }} 个考点
      </el-button>
      <el-button
        v-if="outline.coverageVersion != null"
        v-hasPermi="['knowledge:outline:edit']"
        link
        type="primary"
        @click="edit"
      >
        更新覆盖说明
      </el-button>
    </div>
    <dl class="coverage-panel__evidence">
      <div><dt>待补 / 覆盖依据</dt><dd>{{ outline.coverageNote || '尚无覆盖说明' }}</dd></div>
      <div v-if="outline.catalogSource"><dt>教材核对依据</dt><dd>{{ outline.catalogSource }}</dd></div>
    </dl>
    <p v-if="outline.coverageStatus !== 'COMPLETE'" class="coverage-panel__hint">
      缺章节时，考点可先挂分册。补章并核对后再挂到具体章节，相关题目可先保留草稿。
    </p>
  </section>
  <el-dialog v-model="open" title="更新目录覆盖" width="min(580px, 94vw)" append-to-body destroy-on-close>
    <el-form label-position="top" @submit.prevent="save">
      <el-form-item label="覆盖状态">
        <el-select v-model="form.coverageStatus" style="width: 100%">
          <el-option
            v-for="state in editableStates"
            :key="state"
            :value="state"
            :label="coverageLabels[state]"
            :disabled="state === 'COMPLETE' && !canConfirmFull || state === 'PARTIAL' && !outline.nodeCount"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="待补 / 覆盖依据">
        <el-input
          v-model="form.coverageNote"
          type="textarea"
          :rows="4"
          maxlength="1000"
          show-word-limit
          placeholder="记录已录范围、还缺哪些章，或全册目录的核对证据"
        />
      </el-form-item>
      <p class="coverage-panel__hint">部分录入请填写已录范围。全册已核对还需要教材和全册目录核对依据。</p>
      <el-alert
        v-if="conflict"
        class="coverage-panel__hint"
        title="目录已有更新。请保留本次输入，关闭并刷新分册后再提交。"
        type="warning"
        :closable="false"
      />
    </el-form>
    <template #footer>
      <el-button :disabled="saving" @click="open = false">取消</el-button>
      <el-button type="primary" :loading="saving" :disabled="saveDisabled" @click="save">保存覆盖说明</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { knowledgeRequest } from '@/api/knowledge'
import { ElMessage } from 'element-plus'
import { coverageLabels, coverageTypes } from './coverage'

const props = defineProps({ outline: { type: Object, required: true } })
const emit = defineEmits(['browse-pending', 'updated'])
const editableStates = ['UNASSESSED', 'PARTIAL', 'COMPLETE']
const open = ref(false)
const saving = ref(false)
const conflict = ref(false)
const form = ref({ coverageStatus: 'UNASSESSED', coverageNote: '' })
const canConfirmFull = computed(() => props.outline.nodeCount > 0
  && props.outline.status === 'CONFIRMED' && props.outline.catalogSource?.trim())
const saveDisabled = computed(() => conflict.value
  || (form.value.coverageStatus !== 'UNASSESSED' && !form.value.coverageNote.trim()))

watch(() => props.outline.id, () => { open.value = false })

function edit() {
  const { id, rowVersion, coverageVersion, coverageStatus, coverageNote } = props.outline
  form.value = {
    id, rowVersion, coverageVersion,
    coverageStatus: editableStates.includes(coverageStatus) ? coverageStatus : 'UNASSESSED',
    coverageNote: coverageNote || ''
  }
  conflict.value = false
  open.value = true
}

async function save() {
  if (saving.value || saveDisabled.value || !form.value.id) return
  saving.value = true
  try {
    const { data } = await knowledgeRequest('/outline/coverage', 'put', form.value)
    ElMessage.success('目录覆盖已保存')
    open.value = false
    emit('updated', data)
  } catch (error) {
    if (error.businessCode === 409) conflict.value = true
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.coverage-panel {
  margin-bottom: 16px;
  padding: 12px 16px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 6px;
}
.coverage-panel__summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}
.coverage-panel__summary h3 { margin: 0; font-size: 15px; }
.coverage-panel__evidence { margin: 8px 0 0; }
.coverage-panel__evidence div + div { margin-top: 8px; }
.coverage-panel__evidence dt { font-weight: 600; }
.coverage-panel__evidence dd { margin: 2px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.coverage-panel__hint { margin: 8px 0 0; color: var(--el-text-color-secondary); }
</style>
