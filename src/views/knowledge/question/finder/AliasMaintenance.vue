<template>
  <el-dialog v-model="open" title="别名维护" width="min(560px,94vw)" append-to-body :before-close="close" @closed="clear">
    <div class="alias">
      <p>查询不会新增别名。只向已核考点或解法登记用语，核实后才参与查题。</p>
      <div class="pair">
        <label>学科<enum-select v-model="subject" field="subject" :disabled="saving" @update:model-value="clearOptions" /></label>
        <label>对应对象
          <select v-model="type" aria-label="对应对象" :disabled="saving" @change="clearOptions">
            <option value="KP">考点</option><option value="METHOD">解法</option>
          </select>
        </label>
      </div>
      <p v-if="!can(type)">当前没有对应的查询和维护权限，仅可查看此前的登记结果。</p>
      <template v-else>
        <form class="row" @submit.prevent="lookup">
          <el-input v-model="word" aria-label="查找已有对象" maxlength="40" placeholder="输入名称或编码" :disabled="saving" @input="clearOptions" />
          <el-button :loading="loading" :disabled="saving || !word.trim() || !subject" native-type="submit">查找对象</el-button>
        </form>
        <form v-if="options.length" @submit.prevent="submit">
          <fieldset :disabled="saving">
            <label>核对指向
              <select v-model="targetId" aria-label="核对指向">
                <option value="">请选择已有{{ type === 'KP' ? '考点' : '解法' }}</option>
                <option v-for="opt in options" :key="opt.id" :value="opt.id">{{ opt.name }} · {{ opt.code || '#' + opt.id }}</option>
              </select>
            </label>
            <div class="pair">
              <label>别名原词<input v-model.trim="draft.word" aria-label="别名原词" maxlength="255"></label>
              <label>类型<select v-model="draft.kind" aria-label="别名类型">
                <option v-for="(name,value) in kinds" :key="value" :value="value">{{ name }}</option>
              </select></label>
            </div>
            <label>适用范围<input v-model.trim="draft.scope" aria-label="适用范围" maxlength="160" placeholder="旧编码必须注明版本和范围"></label>
            <label>原文依据<input v-model.trim="draft.source" aria-label="原文依据" placeholder="出现该用语的原句或出处"></label>
            <el-button type="primary" native-type="submit" :loading="saving">确认关联</el-button>
          </fieldset>
        </form>
      </template>
      <p v-if="message" role="alert">{{ message }}</p>
      <article v-for="record in records" :key="record.type + record.id">
        {{ record.word }} → {{ record.name }} · {{ record.status === 'PENDING' ? '待核实' : '已撤回' }}
        <el-button v-if="record.status === 'PENDING' && can(record.type)" link type="primary" :disabled="saving" @click="retire(record)">撤回</el-button>
      </article>
      <p>仅列出本页本次登记的记录。退出后不再展示，登记状态以服务回执为准。</p>
    </div>
    <template #footer><el-button :disabled="saving" @click="close()">关闭维护</el-button></template>
  </el-dialog>
</template>
<script setup>
import { onBeforeUnmount, ref, watch } from 'vue'
import { checkPermi } from '@/utils/permission'
import { createRequestGeneration } from '@/utils/request-generation'
import { aliasOptions, addAlias, retireAlias } from '@/api/knowledge/finder'
import EnumSelect from '../../components/EnumSelect.vue'
import { aliasPayload, aliasReceipt, canMaintain } from './aliases'
const props = defineProps({ initial: { type: String, default: '' }, current: { type: Function, required: true } })
const open = defineModel({ type: Boolean })
const kinds = { SPOKEN: '老师口语', TEXTBOOK: '教材术语', OLD_NAME: '旧称', OLD_CODE: '旧编码' }
const type = ref('KP'), subject = ref(''), word = ref(''), targetId = ref('')
const options = ref([]), records = ref([]), message = ref(''), loading = ref(false), saving = ref(false)
const blank = () => ({ kind: 'SPOKEN', word: '', scope: '', source: '' })
const draft = ref(blank())
const requests = createRequestGeneration()
const can = kind => canMaintain(kind, permission => checkPermi([permission]))
watch(open, value => { if (value) subject.value = props.initial || '' })
onBeforeUnmount(requests.invalidate)
function clearOptions() {
  requests.invalidate()
  loading.value = false
  options.value = []
  targetId.value = message.value = ''
}
function clear() {
  clearOptions()
  word.value = ''
  draft.value = blank()
}
function close(done) {
  if (saving.value) return
  if (done) done()
  else open.value = false
}
async function lookup() {
  if (!can(type.value) || !subject.value || !word.value.trim() || !props.current() || saving.value || loading.value) return
  clearOptions()
  const ticket = requests.start()
  loading.value = true
  try {
    const rows = await aliasOptions({ type: type.value, subject: subject.value, word: word.value.trim() })
    if (!requests.current(ticket) || !props.current() || !can(type.value)) return
    if (!Array.isArray(rows) || rows.length > 20 || rows.some(r => r.subject !== subject.value || !r.name
      || typeof r.id !== 'string' || !/^[1-9]\d*$/.test(r.id))) throw new Error('对象与学科无法核对，请重查。')
    options.value = rows
    if (!rows.length) message.value = '没有找到已核对象，请换用标准名称或编码。'
  } catch (e) {
    if (requests.current(ticket)) message.value = e.message
  } finally {
    if (requests.current(ticket)) loading.value = false
  }
}
async function submit() {
  if (saving.value || !props.current() || !can(type.value)) return
  const item = options.value.find(row => row.id === targetId.value)
  try {
    const data = aliasPayload({ type: type.value, subject: subject.value, ...draft.value }, item)
    saving.value = true
    const receipt = aliasReceipt(await addAlias(data), 'PENDING')
    if (!props.current() || !can(type.value)) return
    if (!records.value.some(r => r.type === data.type && r.id === receipt.id))
      records.value.unshift({ ...receipt, type: data.type, name: item.name, word: data.word })
    draft.value = blank()
    message.value = '登记为待核实，未批准。'
  } catch (e) { message.value = e.message }
  finally { saving.value = false }
}
async function retire(record) {
  if (saving.value || !props.current() || !can(record.type) || record.status !== 'PENDING') return
  saving.value = true
  try {
    const reply = aliasReceipt(await retireAlias(record.type, record.id), 'RETIRED', record.id)
    if (!props.current()) return
    record.status = reply.status
    message.value = '已撤回本条登记。'
  } catch (e) { message.value = e.message }
  finally { saving.value = false }
}
</script>
<style scoped>
.alias { color: #283e54; line-height: 1.65; overflow-wrap: anywhere; }
.alias p { margin: 0 0 14px; font-size: 13px; color: #53677c; }
.alias form,.alias article { margin: 14px 0; }
fieldset,label { display: grid; min-width: 0; gap: 6px; }
fieldset { border: none; padding: 0; margin: 0; gap: 12px; }
.row,.pair { display: grid; grid-template-columns: minmax(0,1fr) auto; gap: 12px; }
.pair { grid-template-columns: 3fr 2fr; }
input,select { width: 100%; min-width: 0; height: 32px; border: 1px solid #becbd8; border-radius: 5px; padding: 4px 8px; background: white; color: inherit; }
</style>
