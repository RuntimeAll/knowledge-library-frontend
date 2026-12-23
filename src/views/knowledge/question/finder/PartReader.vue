<template>
  <section class="part-view" aria-label="复核题目">
    <el-button link type="primary" @click="$emit('back')">返回列表</el-button>
    <h3>#{{ row.questionId }} · {{ row.partKey || '整题' }}</h3>
    <p>行版 {{ row.rowVersion }} · {{ row.contentRevisionId ? '内容修订 ' + row.contentRevisionId : '旧题整题' }}</p>
    <p v-if="busy" role="status">正在核对题版和材料…</p>
    <el-alert v-if="failure" type="warning" :title="failure" :closable="false" />
    <template v-if="detail && !failure">
      <div class="columns">
        <section>
          <h4>{{ row.partKey ? '共用材料与当前小问' : '整题题面' }}</h4>
          <p v-if="detail.requiresPartKeys?.length">含前置材料 {{ detail.requiresPartKeys.join('、') }}，不另计题数。</p>
          <html-preview v-if="detail.stemHtml" :html="detail.stemHtml" adaptive @preview-state="v => media.stem = v" />
          <html-preview v-if="row.partKey" :html="detail.partHtml" adaptive @preview-state="v => media.part = v" />
          <p v-if="detail.assetIds.length">随题资源 {{ detail.assetIds.join('、') }}</p>
        </section>
        <section class="proof">
          <h4>{{ row.partKey ? '同问讲法证据' : '整题讲法证据' }}</h4>
          <p>{{ row.reason }}</p>
          <p v-if="!detail.solutions?.length">未返回已核讲法。没有指定讲法时，可按题意核对。</p>
          <section v-for="s in detail.solutions" :key="s.solutionKey">
            <strong>解答 {{ s.solutionKey }} · 第 {{ s.version }} 版</strong>
            <p v-for="(m,i) in s.methodEvidence" :key="i">
              {{ m.role === 'MAIN' ? '主法' : '辅法' }} · {{ m.name }} · 定义第 {{ m.definitionVersion }} 版
              <span v-if="m.stepRef"> · {{ m.stepRef }}</span>
            </p>
          </section>
        </section>
      </div>
      <p v-if="failed" role="alert">题图未能完整读取，暂不能选用。</p>
      <p v-else-if="!ready">正在读取材料…</p>
      <p v-else>选用时将重新验证原条件和版本，仅暂存于本账号的当前页签。</p>
      <el-button type="primary" :disabled="!ready || picked || busy" :loading="busy" @click="pick">
        {{ picked ? '已暂存' : row.partKey ? '选用这一问' : '选用整题' }}
      </el-button>
    </template>
    <el-button v-if="failure || failed" class="retry" @click="$emit('refresh')">重新找题</el-button>
  </section>
</template>
<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { findQuestions, findDetail } from '@/api/knowledge/finder'
import { checkPermi } from '@/utils/permission'
import HtmlPreview from '../../components/HtmlPreview.vue'
import { locator, verifyDetail, verifyPick } from './contract'
const props = defineProps({
  row: { type: Object, required: true }, query: { type: Object, required: true },
  current: { type: Function, required: true }, picked: Boolean
})
const emit = defineEmits(['back', 'pick', 'refresh', 'invalid'])
let live = true
const current = () => live && props.current()
onBeforeUnmount(() => { live = false })
const detail = ref(null), failure = ref(''), busy = ref(false), media = reactive({})
const failed = computed(() => Object.values(media).includes('failed'))
const ready = computed(() => detail.value && !failed.value && (!detail.value.stemHtml || media.stem === 'ready')
  && (!props.row.partKey || media.part === 'ready'))
function block(error) {
  if (!current()) return
  failure.value = error.message || '本次核验未完成，请重查。'
  emit('invalid', failure.value)
}
onMounted(async () => {
  if (!current()) return
  busy.value = true
  try {
    const data = await findDetail(locator(props.row))
    if (!current()) return
    const checked = verifyDetail(props.row, data)
    if (checked.assetIds.length && !checkPermi(['knowledge:asset:query'])) throw new Error('当前账号无权读取所需题图。')
    detail.value = checked
  } catch (e) { block(e) }
  finally { if (current()) busy.value = false }
})
async function pick() {
  if (!current() || busy.value || !ready.value || props.picked || failure.value) return
  busy.value = true
  try {
    const item = await verifyPick({ row: props.row, detail: detail.value, query: props.query,
      find: findQuestions, read: findDetail, current })
    if (current() && ready.value) emit('pick', item)
  } catch (e) { block(e) }
  finally { if (current()) busy.value = false }
}
</script>
<style scoped>
.part-view { padding: 18px; background: white; border: 1px solid #dfe7ef; border-radius: 8px; overflow-wrap: anywhere; }
h3 { margin: 12px 0 5px; }
p { color: #53677c; margin: 6px 0 12px; line-height: 1.6; }
.columns { display: grid; grid-template-columns: minmax(0,3fr) minmax(0,2fr); gap: 20px; align-items: start; margin: 14px 0; }
h4 { margin: 4px 0 10px; color: #164b78; }
.proof { padding: 16px; background: #f3f7fc; border-radius: 6px; }
.retry { margin-top: 12px; }
@media (max-width: 760px) { .columns { grid-template-columns: minmax(0,1fr); } .part-view { padding: 12px; } }
</style>
