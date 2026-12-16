<template>
  <el-button v-if="removable && canDelete" type="danger" plain size="small" :loading="busy" @click="remove">
    删除成品
  </el-button>
</template>

<script setup>
import { ElMessage, ElMessageBox } from 'element-plus'
import { getRecord } from '@/api/knowledge'
import { removeProductFromLibrary } from '@/api/knowledge/product-library'
import { isConfirmedBusinessError } from '@/utils/business-error'
import { checkPermi } from '@/utils/permission'
import useUserStore from '@/store/modules/user'

const props = defineProps({ product: { type: Object, required: true } })
const emit = defineEmits(['deleted', 'busy'])
const user = useUserStore()
const canDelete = computed(() => checkPermi(['knowledge:product:remove']))
const busy = ref(false)
let mounted = true
onBeforeUnmount(() => { mounted = false })

function integerText(value, pattern) {
  if (typeof value === 'number' && !Number.isSafeInteger(value)) return ''
  const text = String(value ?? '')
  return pattern.test(text) ? text : ''
}

const productId = computed(() => integerText(props.product.id, /^[1-9]\d{0,18}$/))
const rowVersion = computed(() => integerText(props.product.rowVersion, /^(0|[1-9]\d{0,18})$/))
const removable = computed(() => productId.value && rowVersion.value && props.product.profile?.catalogStatus !== 'RETIRED')

async function readOutcome(id) {
  try {
    const { data } = await getRecord('product', id)
    return data?.profile?.catalogStatus === 'RETIRED' ? 'RETIRED' : null
  } catch (error) {
    return error.businessCode === 404 ? 'DELETED' : null
  }
}

async function remove() {
  if (busy.value || !canDelete.value || !removable.value) return
  const id = productId.value
  const version = rowVersion.value
  const { title, versionNo } = props.product
  const { id: userId, token } = user
  const current = () => mounted && productId.value === id && user.id === userId && user.token === token
  const caption = `“${title}”（成品 #${id}${versionNo ? `，第 ${versionNo} 版` : ''}）`

  busy.value = true
  emit('busy', true)
  try {
    const confirmed = await ElMessageBox.confirm(
      `确认删除${caption}？有历史引用的成品会移出成品库，题库中的题目会保留。`,
      '删除确认',
      { type: 'warning', confirmButtonText: '删除成品', cancelButtonText: '取消', closeOnClickModal: false }
    ).then(() => true, () => false)
    if (!confirmed || !current() || rowVersion.value !== version || !canDelete.value) return

    let mode
    try {
      const { data } = await removeProductFromLibrary(id, version)
      mode = data?.mode
    } catch (failure) {
      if (isConfirmedBusinessError(failure) && failure.businessCode !== 404) return
    }
    if (!current()) return
    if (mode !== 'DELETED' && mode !== 'RETIRED') mode = await readOutcome(id)
    if (!current()) return
    if (!mode) {
      ElMessage.warning('删除结果待确认，请刷新后查看该成品。')
      return
    }
    ElMessage.success(mode === 'RETIRED' ? '已移出成品库，冻结记录保留' : '成品已删除')
    emit('deleted', id)
  } finally {
    if (mounted) {
      busy.value = false
      emit('busy', false)
    }
  }
}
</script>
