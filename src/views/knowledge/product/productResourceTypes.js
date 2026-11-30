import { ref, onMounted, watch } from 'vue'
import { getProductResourceTypes } from '@/api/knowledge/product-library'
import useUserStore from '@/store/modules/user'
import { canonicalResourceType, normalizeResourceOptions } from './libraryState'

const options = ref([]), loading = ref(false), error = ref('')
let session = '', pending = null, generation = 0
export function useProductResourceTypes() {
  const user = useUserStore()
  async function load(force = false) {
    const key = `${user.id}:${user.token}`
    if (session !== key) { session = key; generation++; pending = null; options.value = []; error.value = '' }
    if (!user.token) { loading.value = false; return }
    if (!force && pending) return pending
    if (!force && options.value.length) return
    const ticket = ++generation
    loading.value = true
    error.value = ''
    pending = (async () => {
      try {
        const { data } = await getProductResourceTypes()
        if (ticket === generation) options.value = normalizeResourceOptions(data?.resourceTypes || [])
      } catch (failure) { if (ticket === generation) error.value = failure.message || '分类加载失败' }
      finally { if (ticket === generation) { loading.value = false; pending = null } }
    })()
    return pending
  }
  function resourceTypeLabel(value) {
    const code = canonicalResourceType(value)
    function find(rows) { for (const row of rows) { if (row.value === code) return row.label; const child = find(row.children || []); if (child) return child } }
    return find(options.value) || (value ? '历史分类' : '未填写')
  }
  onMounted(load)
  watch(() => [user.id, user.token], () => load())
  return { options, loading, error, load, resourceTypeLabel }
}
