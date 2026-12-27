<template>
  <el-dialog :model-value="true" :title="titles[mode]" width="min(510px,94vw)" append-to-body
    :show-close="!saving" :close-on-click-modal="false" :close-on-press-escape="!saving" @close="close">
    <el-form label-position="top" @submit.prevent="submit">
      <template v-if="upload">
        <el-alert v-if="mode === 'replace'" type="warning" :closable="false"
          title="替换后旧文件不再保留。原课件链接不变，确认后立即发布。" />
        <el-form-item label="课件文件" required>
          <input type="file" aria-label="课件文件" :accept="mode === 'replace' ? '.' + row.format.toLowerCase() : '.html,.pdf'"
            :disabled="saving" @change="pick" />
        </el-form-item>
      </template>
      <el-form-item :label="folder ? '目录名称' : '课件名称'" required>
        <el-input v-model.trim="name" :disabled="saving || mode === 'replace'" :placeholder="folder ? '例：七年级上册' : '输入课件名称'" />
      </el-form-item>
      <el-form-item :label="folder ? '上级目录' : '所在目录'">
        <el-tree-select v-model="parent" clearable check-strictly filterable default-expand-all
          :disabled="saving || mode === 'replace'" style="width:100%" placeholder="根目录" node-key="id"
          :data="available" :props="{ label:'name', value:'id' }" />
      </el-form-item>
      <el-form-item v-if="folder" label="同级顺序（数字小的排在前面）">
        <el-input-number v-model="order" :min="0" :precision="0" :disabled="saving" />
      </el-form-item>
      <el-form-item v-else-if="mode !== 'replace'" label="搜索关键词">
        <el-input v-model.trim="keywords" placeholder="用空格分隔，如 等量代换 天平" :disabled="saving" />
      </el-form-item>
      <el-form-item v-if="upload" label="封面（可选）">
        <input type="file" aria-label="封面" accept="image/png,image/jpeg" :disabled="saving" @change="cover=$event.target.files[0]" />
      </el-form-item>
      <el-progress v-if="upload && saving" :percentage="progress" />
      <el-alert v-if="error" :title="error" type="error" :closable="false" />
    </el-form>
    <template #footer>
      <el-button :disabled="saving" @click="close">取消</el-button>
      <el-button type="primary" :loading="saving" @click="submit">{{ upload ? (row ? '替换并发布' : '上传并发布') : '保存' }}</el-button>
    </template>
  </el-dialog>
</template>
<script setup>
import { computed, ref, shallowRef } from 'vue'
import { uploadCourse, updateCourse, saveFolder } from '@/api/knowledge/courseware'
import { folderTree } from './folders'
import { isCourseAdmin } from './navigation'
import useUserStore from '@/store/modules/user'

const props = defineProps({
  mode: { type: String, required: true }, folders: { type: Array, required: true },
  row: Object, current: String
})
const emit = defineEmits(['close', 'saved'])
const titles = { add: '上传课件', replace: '替换课件文件', edit: '编辑课件', folder: '编辑目录', create: '新建目录' }
const folder = ['folder', 'create'].includes(props.mode)
const upload = ['add', 'replace'].includes(props.mode)
const user = useUserStore()
const available = computed(() => folderTree(props.folders, folder ? props.row?.id : undefined))
const name = ref(props.row?.title ?? props.row?.name ?? ''), order = ref(props.row?.sortOrder ?? 0)
const parent = ref(props.row ? (folder ? props.row.parentId : props.row.folderId) || '' : props.current || '')
const keywords = ref(props.row?.keywords || ''), file = shallowRef(), cover = shallowRef()
const error = ref(''), saving = ref(false), progress = ref(0)
function close() { if (!saving.value) emit('close') }
function pick(event) {
  file.value = event.target.files[0]
  if (!name.value && file.value) name.value = file.value.name.replace(/\.(html|pdf)$/i,'')
}
async function submit() {
  if (saving.value || !isCourseAdmin(user.id)) return
  error.value = ''
  if (!name.value) { error.value = '请填写名称'; return }
  if (upload && (!file.value?.size || !/\.(pdf|html)$/i.test(file.value.name))) {
    error.value = '请选择有效的 PDF 或 HTML 文件'; return
  }
  const row = props.row
  if (props.mode === 'replace' && !file.value.name.toLowerCase().endsWith('.' + row.format.toLowerCase())) {
    error.value = '请使用与原课件格式相同的文件'; return
  }
  saving.value = true
  progress.value = 0
  try {
    if (folder) {
      await saveFolder({ id: row?.id, name: name.value, parentId: parent.value || null,
        sortOrder: order.value ?? 0, outlineNodeId: row?.outlineNodeId })
    } else {
      const fields = { workId: row?.workId, title: name.value, folderId: parent.value || '', keywords: keywords.value }
      if (upload) {
        await uploadCourse({ ...fields, expectedSha256: row?.sha256, file: file.value, cover: cover.value,
          legacyPath: row?.legacyPath, onlineUrl: row?.onlineUrl }, e => {
          if (e.total) progress.value = Math.min(99, Math.floor(e.loaded * 100 / e.total))
        })
      } else await updateCourse(fields)
    }
    emit('saved')
  } catch (e) { error.value = e.message || '保存失败，请稍后重试' }
  finally { saving.value = false }
}
</script>
<style scoped>
.el-alert{margin-bottom:14px}
input[type=file]{max-width:100%;line-height:32px}
</style>
