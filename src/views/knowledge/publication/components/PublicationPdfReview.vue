<template>
  <el-dialog :model-value="true" title="按本版 PDF 核实题位" width="min(720px, 95vw)" append-to-body
    @update:model-value="value => { if (!value) $emit('close') }">
    <p class="pdf-file">{{ archive.name || '归档 PDF' }}（资产 {{ archive.id }}，{{ archive.size }} 字节）</p>
    <p>请逐页核对题位并填写依据。题库题单仍待关联；网盘文件须核实为此版本，并填写实测字节数及核对依据。</p>
    <el-button v-if="canPreview" link type="primary" class="mb8" @click="preview = !preview">{{ preview ? '收起预览' : '预览本版 PDF' }}</el-button>
    <pdf-preview v-if="preview" :asset-id="archive.id" inline />
    <el-form label-width="100px" @submit.prevent="apply">
      <el-form-item label="实际题位数" required>
        <el-input v-model="count" inputmode="numeric" maxlength="10" placeholder="填入实核题位数" />
      </el-form-item>
      <el-form-item label="核实依据" required>
        <el-input v-model="basis" type="textarea" :rows="3" maxlength="1000" placeholder="说明逐页核对范围和实际题位依据" />
      </el-form-item>
    </el-form>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <template #footer>
      <el-button @click="$emit('close')">取消</el-button>
      <el-button type="primary" @click="apply">保存核实内容</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { checkPermi } from '@/utils/permission'
import PdfPreview from '@/views/knowledge/components/PdfPreview.vue'
import { pdfReviewInput } from '../publicationPdfReview'

const props = defineProps({ archive: { type: Object, required: true }, product: { type: Object, required: true } })
const emit = defineEmits(['apply', 'close'])
const count = ref(String(props.product.expectedQuestionCount ?? ''))
const basis = ref(props.product.note ?? '')
const error = ref('')
const preview = ref(false)
const canPreview = computed(() => checkPermi(['knowledge:asset:download']))
watch([count, basis], () => { error.value = '' })

function apply() {
  try {
    emit('apply', pdfReviewInput(props.archive.id, count.value.trim(), basis.value))
  } catch (failure) {
    error.value = failure.message
  }
}
</script>

<style scoped>
.pdf-file { overflow-wrap: anywhere; font-weight: 600; }
.el-form { margin-top: 12px; }
</style>
