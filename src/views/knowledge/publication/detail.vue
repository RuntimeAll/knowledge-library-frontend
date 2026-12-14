<template>
  <div class="app-container publication-editor" v-loading="loading">
    <el-page-header @back="router.push('/knowledge/publication')"><template #content>{{ id ? detail?.title || '发布资料' : '新增发布资料' }}</template></el-page-header>
    <el-alert v-if="error" :title="error" type="error" :closable="false" class="mt16" />
    <el-alert v-if="pending" type="warning" :closable="false" class="mt16"><template #title>上次请求结果尚未确认：{{ pending.payload.operationKey }}</template><p>核对原请求后再执行其他操作，避免重复创建或批准。</p><el-button :disabled="busy || !canRetryPending" @click="retryPending">按原请求继续查回</el-button><el-button v-if="pending.action === 'check' && checkResult?.checkId" :disabled="busy" @click="showCheck()">刷新本次自检</el-button></el-alert>
    <template v-if="detail || !id">
      <div class="toolbar mt16">
        <el-tag :type="detail?.status === 'ON_SALE' || expeditedSale ? 'success' : 'warning'">{{ expeditedSale ? '应急出售中' : publicationStates[detail?.status || 'PREPARING'] }}</el-tag>
        <el-button v-if="canEdit" type="primary" :loading="busy" @click="save">保存资料</el-button>
        <el-button v-if="id && detail?.status === 'PREPARING'" v-hasPermi="['knowledge:publication:check']" :disabled="busy || editorBusy || !!pending || dirty || detail?.permissions?.canCheck === false" @click="runCheck">逐题自检</el-button>
        <el-button v-if="id && detail?.status === 'PREPARING'" v-hasPermi="['knowledge:publication:sale']" type="success" :disabled="busy || editorBusy || !!pending || dirty || detail?.permissions?.canSale === false || !isCurrentPassedCheck(detail, checkResult)" @click="stateAction('sale')">标为已发售</el-button>
        <el-button v-if="detail?.status === 'ON_SALE'" v-hasPermi="['knowledge:publication:retract']" :disabled="busy || !!pending || detail?.permissions?.canRetract === false" @click="stateAction('retract')">撤回准备中</el-button>
        <el-button v-if="id && detail?.status !== 'DELETED'" v-hasPermi="['knowledge:publication:remove']" type="danger" plain :disabled="busy || !!pending || detail?.permissions?.canDelete === false" @click="stateAction('delete')">删除</el-button>
        <el-button v-if="detail?.status === 'DELETED'" v-hasPermi="['knowledge:publication:restore']" type="warning" :disabled="busy || !!pending || detail?.permissions?.canRestore === false" @click="stateAction('restore')">恢复准备中</el-button>
        <el-button v-if="id" :disabled="busy || editorBusy" @click="load">重新读取</el-button>
      </div>
      <el-alert v-if="id && dirty && canEdit" title="有未保存的修改，请先保存，再运行自检或发售。" type="warning" :closable="false" class="mt16" />
      <el-alert v-if="checkResult && String(checkResult.contentVersion) !== String(detail?.contentVersion)" title="以下自检来自历史版本，当前资料需重新自检后才能发售。" type="warning" :closable="false" class="mt16" />
      <el-alert v-if="detail?.status === 'ON_SALE'" title="任何修改都需先撤回准备中，再修改、自检并重新发售。" type="info" :closable="false" class="mt16" />
      <el-alert v-if="detail?.missingItems?.some(item => item.code === 'ONLINE_PAGE_REQUIRED')" title="旧发布包不能作为在线页，请撤回后重新发售生成页面" type="warning" :closable="false" />
      <div v-if="id" class="share-line">{{ detail?.deliveryMode === 'OSS_DOWNLOAD' ? '发布包' : '分享' }}：{{ shareStates[detail?.shareState] || '未生成' }}<publication-download-actions v-if="detail?.deliveryMode === 'OSS_DOWNLOAD'" :publication="detail" :disabled="busy || !!pending" /><template v-else><el-link v-if="detail?.shareUrl" :href="detail.shareUrl" target="_blank" type="primary">打开手机发布页</el-link><el-button v-if="detail?.shareUrl" link @click="copyShare">复制链接</el-button></template></div>
      <publication-material-link v-if="canManageMaterialLink" :publication-id="id" :link="materialLink" :products="form.products" :baidu-shares="form.baiduShares"
        :can-issue="detail?.status === 'PREPARING'" :loading="materialLinkLoading" :disabled="materialLinkBlocked" :error="materialLinkError"
        @refresh="refreshMaterialLink" @issue="changeMaterialLink('materialLink')" @revoke="changeMaterialLink('revokeMaterialLink')" @open-drive="activeTab = 'drive'" @continue-review="activeTab = 'products'" />
      <el-form label-width="100px" :disabled="!canEdit" class="mt16"><el-form-item label="资料名称" required><el-input v-model="form.title" maxlength="300" /></el-form-item><el-form-item label="后台备注"><el-input v-model="form.remark" type="textarea" maxlength="500" :rows="2" /></el-form-item></el-form>
      <el-tabs v-model="activeTab" class="mt16">
        <el-tab-pane label="发布图文 / 参考来源" name="materials"><publication-materials v-model="form" :disabled="!canEdit" /></el-tab-pane>
        <el-tab-pane label="成品与完整题单" name="products"><publication-products :model-value="form.products" :focus-request="blockerFocus?.tab === 'products' ? blockerFocus : null" :disabled="!canEdit" @update:model-value="form.products = $event" @busy="editorBusy = $event" /></el-tab-pane>
        <el-tab-pane label="百度网盘文件对应" name="drive"><publication-drive v-model="form.baiduShares" :products="form.products" :focus-request="blockerFocus?.tab === 'drive' ? blockerFocus : null" :disabled="!canEdit" /></el-tab-pane>
        <el-tab-pane v-if="id" label="自检与操作结果" name="results">
          <el-form inline @submit.prevent="lookup"><el-form-item label="操作编号"><el-input v-model="lookupKey" style="width:360px" placeholder="查询确切的历史操作编号" /></el-form-item><el-form-item><el-button :disabled="busy" @click="lookup">查回结果</el-button></el-form-item></el-form>
          <publication-results :delivery-mode="detail?.deliveryMode" :check-result="checkResult" :products="form.products" :operation="operation" :sale-operation="saleOperation" @open-blocker="openBlocker" :busy="busy" :can-exception="!dirty && !pending && detail?.status === 'PREPARING' && checkPermi(['knowledge:question:granularityException']) && checkPermi(['knowledge:publication:check'])" :can-retry="detail?.permissions?.canRetryGenerate !== false && checkPermi(['knowledge:publication:shareRetry'])" :can-resume="!pending && checkPermi(['knowledge:publication:sale'])" @resume-operation="resumeOperation" :can-reconcile="detail?.permissions?.canReconcile && checkPermi(['knowledge:publication:sale'])" @refresh-check="showCheck()" @exception="quantityException" @retry-generation="retryGeneration" @reconcile="reconcile" />
          <el-empty v-if="!checkResult && !operation" description="尚未运行自检或状态操作" />
        </el-tab-pane>
      </el-tabs>
    </template>
  </div>
</template>
<script setup>
defineOptions({ name: 'PublicationDetail' })
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { checkPermi } from '@/utils/permission'
import { usePublicationEditor } from './usePublicationEditor'
import { publicationStates, shareStates, isCurrentPassedCheck } from './publicationState'
import PublicationProducts from './components/PublicationProducts.vue'
import PublicationMaterials from './components/PublicationMaterials.vue'
import PublicationDrive from './components/PublicationDrive.vue'
import PublicationResults from './components/PublicationResults.vue'
import PublicationDownloadActions from './components/PublicationDownloadActions.vue'
import PublicationMaterialLink from './components/PublicationMaterialLink.vue'
const router = useRouter(), activeTab = ref('materials'), blockerFocus = ref(null)
const { id, detail, form, loading, busy, editorBusy, error, pending, checkResult, operation, saleOperation, lookupKey, canEdit, canRetryPending, dirty, materialLink, materialLinkLoading, materialLinkError, materialLinkBlocked, canManageMaterialLink, refreshMaterialLink, changeMaterialLink, load, save, runCheck, stateAction, retryPending, resumeOperation, showCheck, lookup, retryGeneration, reconcile, quantityException } = usePublicationEditor()
const expeditedSale = computed(() => detail.value?.status === 'PREPARING' && materialLink.value?.active && materialLink.value.saleMode === 'EXPEDITED' && materialLink.value.saleStatus === 'ON_SALE')
watch(checkResult, value => { if (value) activeTab.value = 'results' })
watch(id, () => { blockerFocus.value = null })
function openBlocker(target) {
  blockerFocus.value = target
  activeTab.value = target.tab
}
async function copyShare() {
  try { await navigator.clipboard.writeText(detail.value.shareUrl); ElMessage.success('分享链接已复制') }
  catch { await ElMessageBox.prompt('请复制分享链接', '分享链接', { inputValue: detail.value.shareUrl, inputType: 'textarea', showCancelButton: false }).catch(() => {}) }
}
</script>
<style scoped>.publication-editor{max-width:1440px}.mt16{margin-top:16px}.toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.toolbar .el-button+.el-button{margin-left:0}.share-line{display:flex;align-items:center;gap:14px;margin-top:16px;font-size:14px}</style>
