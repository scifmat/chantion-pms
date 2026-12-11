import { ref } from 'vue'

/**
 * 统一「加载更多」分页状态。
 *
 * 竞态防护：每一次请求（重置查询 / 加载更多 / 静默刷新）都领取一个自增 seq。
 * 只有 seq 仍等于当前值的响应才允许写入 rows / page / hasMore；
 * 后发出的快请求会让先发出的慢请求自动作废，后者回来时直接丢弃。
 */
export function usePagination(fetchPage, options = {}) {
  const pageSize = ref(options.pageSize || 20)
  const rows = ref([])
  const page = ref(1)
  const total = ref(0)
  const hasMore = ref(false)
  const loading = ref(false)
  const loadingMore = ref(false)
  const error = ref('')

  let seq = 0
  let busyReset = false
  let activeQuery = {}

  function report(message) {
    error.value = message
    if (typeof options.onError === 'function') options.onError(message)
  }

  /** 重置到第 1 页并覆盖数据；silent=true 用于 dataVersion 静默刷新，不闪整行 loading。 */
  async function load(query = {}, opts = {}) {
    const id = ++seq
    activeQuery = query || {}
    busyReset = true
    loadingMore.value = false
    loading.value = opts.silent === true ? false : true
    error.value = ''
    page.value = 1
    try {
      const result = await fetchPage(Object.assign({}, activeQuery, {
        limit: pageSize.value, offset: 0
      }))
      if (id !== seq) return false
      rows.value = Array.isArray(result.list) ? result.list : []
      total.value = Number(result.total) || 0
      hasMore.value = !!result.hasMore
      return true
    } catch (e) {
      if (id !== seq) return false
      report((e && e.message) || '加载失败')
      return false
    } finally {
      if (id === seq) {
        loading.value = false
        busyReset = false
      }
    }
  }

  /** 追加下一批；loadingMore + busyReset 双保险防止重复/竞态点击。 */
  async function loadMore() {
    if (loadingMore.value || busyReset || !hasMore.value) return false
    const nextPage = page.value + 1
    const id = ++seq
    loadingMore.value = true
    error.value = ''
    try {
      const result = await fetchPage(Object.assign({}, activeQuery, {
        limit: pageSize.value, offset: (nextPage - 1) * pageSize.value
      }))
      if (id !== seq) return false
      const list = Array.isArray(result.list) ? result.list : []
      rows.value = rows.value.concat(list)
      page.value = nextPage
      total.value = Number(result.total) || total.value
      hasMore.value = !!result.hasMore
      return true
    } catch (e) {
      if (id !== seq) return false
      report((e && e.message) || '加载更多失败')
      return false
    } finally {
      if (id === seq) loadingMore.value = false
    }
  }

  /** 账号 / 权限切换：丢弃旧查询、旧数据与全部分页状态。 */
  function resetState() {
    seq += 1
    busyReset = false
    activeQuery = {}
    rows.value = []
    page.value = 1
    total.value = 0
    hasMore.value = false
    loading.value = false
    loadingMore.value = false
    error.value = ''
  }

  return {
    rows, page, pageSize, total, hasMore, loading, loadingMore, error,
    load, loadMore, resetState
  }
}
