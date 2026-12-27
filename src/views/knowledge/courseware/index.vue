<template>
  <el-result v-if="!allowed" icon="warning" title="仅最高管理员可管理课件" />
  <section v-else class="app-container knowledge-page courses">
    <header>
      <h2>课件管理</h2>
      <el-button text icon="TopRight" @click="visit()">公开课件页</el-button>
      <el-button type="primary" icon="Upload" @click="edit('add')">上传课件</el-button>
    </header>
    <div class="workspace">
      <aside>
        <div class="heading">
          <b>课件目录</b>
          <el-button type="primary" link icon="Plus" @click="edit('create')">新建</el-button>
        </div>
        <button class="root" :class="{ active: !query.folderId }" @click="select('')">全部课件</button>
        <el-tree :data="tree" node-key="id" :props="{ label: 'name' }" highlight-current
          :current-node-key="query.folderId" default-expand-all :expand-on-click-node="false" @node-click="f => select(f.id)">
          <template #default="{ data }"><span class="tree-name" :title="data.name">{{ data.name }}</span></template>
        </el-tree>
        <el-button v-if="selected" type="primary" text icon="Edit" @click="edit('folder', selected)">编辑当前目录</el-button>
      </aside>
      <main>
        <div class="heading">
          <b>{{ selected?.name || '全部课件' }} <small>共 {{ total }} 份</small></b>
          <el-button text icon="Refresh" @click="load">刷新</el-button>
        </div>
        <form class="filters" @submit.prevent="search">
          <el-input v-model.trim="query.q" placeholder="搜索名称、关键词" clearable prefix-icon="Search" @clear="search" />
          <el-select v-model="query.format" aria-label="文件类型" @change="search">
            <el-option label="所有类型" value="" /><el-option label="互动网页" value="HTML" /><el-option label="PDF" value="PDF" />
          </el-select>
          <el-select v-model="query.isPublic" aria-label="发布状态" @change="search">
            <el-option label="全部状态" value="" /><el-option label="已发布" value="true" /><el-option label="已下架" value="false" />
          </el-select>
          <el-select v-model="query.sort" aria-label="课件排序" @change="search">
            <el-option label="最近更新" value="newest" /><el-option label="最早更新" value="oldest" />
            <el-option label="名称正序" value="name" /><el-option label="名称倒序" value="nameDesc" />
          </el-select>
          <el-button type="primary" native-type="submit">搜索</el-button>
          <el-button @click="reset">重置</el-button>
        </form>
        <el-alert v-if="error" :title="error" type="error" :closable="false">
          <el-button link @click="load">重新加载</el-button>
        </el-alert>
        <el-table v-else v-loading="loading" :data="rows" row-key="workId" empty-text="没有找到课件，请更换目录或筛选条件">
          <el-table-column label="课件名称 / 目录" min-width="225">
            <template #default="{ row }">
              <button v-if="row.isPublic" class="title" @click="visit(row)">{{ row.title }}</button>
              <strong v-else>{{ row.title }}</strong>
              <div class="muted">{{ row.path?.split('/').slice(0,-1).join(' / ') || '根目录' }}</div>
            </template>
          </el-table-column>
          <el-table-column label="格式" width="94">
            <template #default="{ row }">{{ row.format }}<div class="muted">{{ size(row.size) }}</div></template>
          </el-table-column>
          <el-table-column label="状态" width="86">
            <template #default="{ row }"><el-tag :type="row.isPublic?'success':'info'">{{ row.isPublic?'已发布':'已下架' }}</el-tag></template>
          </el-table-column>
          <el-table-column label="更新时间" width="146">
            <template #default="{ row }">{{ parseTime(row.updatedAt,'{y}-{m}-{d} {h}:{i}') }}</template>
          </el-table-column>
          <el-table-column label="操作" fixed="right" width="211">
            <template #default="{ row }">
              <el-button link type="primary" @click="edit('edit',row)">编辑</el-button>
              <el-button link type="primary" @click="edit('replace',row)">替换</el-button>
              <el-button link :disabled="!!changing" :type="row.isPublic?'danger':'primary'" @click="toggle(row)">
                {{ row.isPublic?'下架':'上架' }}
              </el-button>
              <el-dropdown trigger="click" @command="cmd=>more(cmd,row)">
                <el-button link type="primary">更多⌄</el-button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item command="open" :disabled="!row.isPublic">预览课件</el-dropdown-item>
                    <el-dropdown-item command="copy" :disabled="!row.isPublic">复制公开链接</el-dropdown-item>
                    <el-dropdown-item command="legacy" :disabled="!legacyUrl(row.legacyPath)">复制原链接</el-dropdown-item>
                    <el-dropdown-item command="id">复制成品 ID</el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </template>
          </el-table-column>
        </el-table>
        <pagination v-if="total" v-model:page="query.pageNum" v-model:limit="query.pageSize" :total="total" :page-sizes="[10,20,50,100]" @pagination="load" />
      </main>
    </div>
    <edit-panel v-if="panel" v-bind="panel" :folders="folders" :current="query.folderId" @close="panel=null" @saved="saved" />
  </section>
</template>
<script setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { listCourses, updateCourse } from '@/api/knowledge/courseware'
import useUserStore from '@/store/modules/user'
import { folderTree, legacyUrl, teacherUrl } from './folders'
import { isCourseAdmin } from './navigation'
import EditPanel from './EditPanel.vue'

defineOptions({ name: 'KnowledgeCourseware' })
const user = useUserStore()
const allowed = computed(() => !!user.token && isCourseAdmin(user.id))
const defaults = () => ({ q:'', sort:'newest', pageNum:1, pageSize:10, folderId:'', isPublic:'', format:'' })
const query = reactive(defaults())
const rows = ref([]), folders = ref([]), total = ref(0), loading = ref(false), error = ref('')
const tree = computed(() => folderTree(folders.value))
const selected = computed(() => folders.value.find(f => f.id === query.folderId))
const panel = ref(null), changing = ref('')
let request
async function load() {
  if (!allowed.value) return
  request?.abort()
  const current = request = new AbortController()
  loading.value = true
  error.value = ''
  try {
    const { data } = await listCourses(Object.fromEntries(Object.entries(query).filter(([,v]) => v !== '')), current.signal)
    if (current.signal.aborted) return
    folders.value = data.folders
    if (query.folderId && !selected.value) return select('')
    if (!data.rows.length && query.pageNum > 1) return search()
    rows.value = data.rows
    total.value = Number(data.total)
  } catch (e) {
    if (!current.signal.aborted) { error.value = e.message || '无法加载课件'; rows.value = []; total.value = 0 }
  } finally { if (!current.signal.aborted) loading.value = false }
}
function search() { query.pageNum = 1; load() }
function select(id) { query.folderId = id; search() }
function reset() { Object.assign(query,defaults()); load() }
function size(n) { return n < 1048576 ? Math.ceil(n/1024)+' KB' : (n/1048576).toFixed(1)+' MB' }
function edit(mode, row) { panel.value = { mode, row } }
function saved() {
  const added = panel.value?.mode === 'add'
  panel.value = null
  ElMessage.success('已保存')
  if (added) reset()
  else load()
}
function visit(row) { window.open(teacherUrl(row?.workId), '_blank', 'noopener,noreferrer') }
async function more(cmd,row) {
  if (cmd === 'open') return visit(row)
  const value = cmd === 'legacy' ? legacyUrl(row.legacyPath) : cmd === 'id' ? row.workId : teacherUrl(row.workId)
  try { await navigator.clipboard.writeText(value); ElMessage.success('已复制') }
  catch { await ElMessageBox.alert(value, '请手动复制').catch(()=>{}) }
}
async function toggle(row) {
  if (changing.value) return
  changing.value = row.workId
  try {
    const label = row.isPublic ? '下架' : '上架'
    await ElMessageBox.confirm(row.isPublic ? '公开课件页、iPad 和原链接将停止提供此课件。' : '上架后所有人都可打开这份课件。',label+'「'+row.title+'」？',{confirmButtonText:'确认'+label,cancelButtonText:'取消'})
    if (!allowed.value) return
    await updateCourse({ workId: row.workId, isPublic: !row.isPublic })
    ElMessage.success('已'+label)
    load()
  } catch (e) { if (e instanceof Error) ElMessage.error(e.message) }
  finally { changing.value = '' }
}
watch([() => user.id, () => user.token], () => {
  request?.abort()
  rows.value = []; folders.value = []; total.value = 0; panel.value = null
  reset()
}, { immediate:true })
onBeforeUnmount(() => request?.abort())
</script>
<style scoped>
header,.heading,.filters {display:flex;align-items:center;gap:10px}
header {margin-bottom:20px}
h2 {margin:0 auto 0 0;color:#233c4c;font-size:22px}
.workspace {display:grid;grid-template-columns:210px minmax(0,1fr);gap:18px;align-items:start}
aside,main {padding:12px 16px 20px;border:1px solid #e4e9ee;border-radius:8px;background:white;min-width:0}
.heading {justify-content:space-between;min-height:40px;color:#233c4c;margin-bottom:10px}
.heading small,.muted {font-weight:400;font-size:12px;color:#6b7988;line-height:20px}
.filters {flex-wrap:wrap;margin-bottom:18px}
.filters .el-input {flex:1;min-width:170px}
.filters .el-select {width:115px}
.filters button,.filters .el-button {margin:0}
.root,.title {border:0;background:transparent;cursor:pointer;font:inherit;text-align:left}
.root {width:100%;padding:8px 10px;margin-bottom:5px;color:#324357}
.root:hover,.root.active {color:#176cba;background:#edf6ff;border-radius:5px}
.title {color:#176cba;font-weight:600;padding:0}
.title:hover {text-decoration:underline}
.tree-name {overflow:hidden;text-overflow:ellipsis}
.el-tree :deep(.el-tree-node__content) {height:34px}
.el-dropdown {margin-left:12px;vertical-align:middle}
@media(max-width:1120px){.workspace{grid-template-columns:175px minmax(0,1fr);gap:10px}aside,main{padding:10px}}
@media(max-width:760px){.workspace{grid-template-columns:1fr}aside{max-height:210px;overflow:auto}header{gap:0;flex-wrap:wrap}}
</style>
