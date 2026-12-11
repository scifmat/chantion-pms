/**
 * usePagination 竞态防护单测：后发出的请求必须覆盖先发出的慢请求。
 * 运行：node _test/scripts/test-pagination-race.mjs
 */
import { usePagination } from '../../client/src/composables/usePagination.js'

let pass = 0, fail = 0
function check(name, ok, detail) {
  if (ok) { pass++; console.log('  PASS  ' + name) }
  else { fail++; console.log('  FAIL  ' + name + (detail ? '  →  ' + detail : '')) }
}
const wait = ms => new Promise(r => setTimeout(r, ms))

async function main() {
  console.log('=== 1. 连续查询：慢的旧请求不得覆盖快的新请求 ===')
  const calls = []
  const pager = usePagination(async function (q) {
    calls.push(q)
    await wait(q.tag === 'A' ? 80 : 10)
    return {
      list: q.tag === 'A' ? ['A1', 'A2'] : ['B1', 'B2'],
      total: 2,
      hasMore: false
    }
  })
  const slow = pager.load({ tag: 'A' })
  const fast = pager.load({ tag: 'B' })
  await Promise.all([slow, fast])
  check('两次查询都发出', calls.length === 2, String(calls.length))
  check('最终数据来自后发出的 B', pager.rows.value.join(',') === 'B1,B2', pager.rows.value.join(','))
  check('页码回到 1', pager.page.value === 1, String(pager.page.value))
  check('loading 已复位', pager.loading.value === false, String(pager.loading.value))

  console.log('=== 2. 加载更多被新查询打断：旧追加不得写入 ===')
  const pager2 = usePagination(async function (q) {
    if (q.tag === 'reset') {
      return { list: ['R1', 'R2'], total: 100, hasMore: true }
    }
    if (q.tag === 'more') {
      await wait(80)
      return { list: ['M3', 'M4'], total: 100, hasMore: true }
    }
    await wait(10)
    return { list: ['N1', 'N2'], total: 2, hasMore: false }
  })
  await pager2.load({ tag: 'reset' })
  const more = pager2.loadMore()
  const reset = pager2.load({ tag: 'new' })
  await Promise.all([more, reset])
  check('被打断的加载更多未追加', pager2.rows.value.join(',') === 'N1,N2', pager2.rows.value.join(','))
  check('loadingMore 已复位', pager2.loadingMore.value === false, String(pager2.loadingMore.value))
  check('hasMore 以新查询为准', pager2.hasMore.value === false, String(pager2.hasMore.value))

  console.log('=== 3. 重复点击加载更多只发一次 ===')
  let moreCalls = 0
  let loaded = false
  const pager3 = usePagination(async function () {
    moreCalls++
    if (!loaded) {
      loaded = true
      await wait(10)
      return { list: ['X1', 'X2'], total: 3, hasMore: true }
    }
    await wait(30)
    return { list: ['X3'], total: 3, hasMore: false }
  })
  await pager3.load({})
  const again1 = pager3.loadMore()
  const again2 = pager3.loadMore()
  await Promise.all([again1, again2])
  check('并发 loadMore 只发一次请求', moreCalls === 2, '总请求=' + moreCalls + '（1 次 load + 1 次 loadMore）')
  check('追加后行数正确', pager3.rows.value.length === 3, String(pager3.rows.value.length))
  check('末页后 hasMore=false', pager3.hasMore.value === false, String(pager3.hasMore.value))

  console.log('\n分页竞态单测：' + pass + ' 通过，' + fail + ' 失败')
  if (fail) process.exitCode = 1
}

main().catch(function (e) { console.error(e); process.exitCode = 1 })
