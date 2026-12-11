/**
 * 统一「加载更多」分页回归自测。
 * 运行：node _test/scripts/test-pagination.mjs
 * 覆盖 6 个列表接口的 limit/offset、total/hasMore、旧契约兼容、过滤计数一致、导出隔离。
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')
const SERVER = path.join(ROOT, 'server')
const REAL_DB = path.join(SERVER, 'data/chantion.db')
const TEST_DB = path.join(SERVER, 'data/chantion-pagination-test.db')
const BASE = 'http://127.0.0.1:3140'
const require = createRequire(path.join(SERVER, 'app.js'))
const Database = require('better-sqlite3')
const ExcelJS = require('exceljs')

let pass = 0, fail = 0
function check(name, ok, detail) {
  if (ok) { pass++; console.log('  PASS  ' + name) }
  else { fail++; console.log('  FAIL  ' + name + (detail ? '  →  ' + detail : '')) }
}
async function waitReady() {
  const t0 = Date.now()
  while (Date.now() - t0 < 15000) {
    try { if ((await fetch(BASE + '/api/projects')).ok) return } catch (e) {}
    await new Promise(r => setTimeout(r, 150))
  }
  throw new Error('后端启动超时')
}
async function api(urlPath, options = {}) {
  const res = await fetch(BASE + urlPath, options)
  const json = await res.json().catch(function () { return {} })
  if (!res.ok) throw new Error(urlPath + ' status=' + res.status + ' ' + JSON.stringify(json))
  return json
}
function ids(rows) { return rows.map(function (r) { return r.row_id || r.id }).join(',') }
function overlap(a, b) {
  const set = new Set(a.map(function (r) { return r.row_id || r.id }))
  return b.filter(function (r) { return set.has(r.row_id || r.id) }).length
}

async function main() {
  ;[TEST_DB, TEST_DB + '-wal', TEST_DB + '-shm'].forEach(f => { try { fs.unlinkSync(f) } catch (e) {} })
  const src = new Database(REAL_DB, { readonly: true })
  await src.backup(TEST_DB)
  src.close()

  const child = spawn(process.execPath, [path.join(SERVER, 'app.js')], {
    cwd: SERVER,
    env: Object.assign({}, process.env, { DB_PATH: TEST_DB, PORT: '3140', HOST: '127.0.0.1' }),
    stdio: ['ignore', 'pipe', 'pipe']
  })
  try {
    await waitReady()
    const login = await api('/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'admin123' })
    })
    const auth = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + login.data.token }
    const ro = new Database(TEST_DB, { readonly: true })
    const count = function (sql) { return ro.prepare(sql).get().c }

    const specs = [
      { name: 'projects', path: '/api/projects', sql: 'SELECT COUNT(*) c FROM projects WHERE deleted = 0' },
      { name: 'advanced', path: '/api/projects/advanced', sql: 'SELECT COUNT(*) c FROM projects WHERE deleted = 0' },
      { name: 'archives', path: '/api/archives?type=buyer', sql: 'SELECT COUNT(*) c FROM buyers WHERE deleted = 0' },
      { name: 'operation-logs', path: '/api/operation-logs', sql: 'SELECT COUNT(*) c FROM operation_logs' },
      { name: 'recycle', path: '/api/recycle?type=project', sql: 'SELECT COUNT(*) c FROM projects WHERE deleted = 1' },
      {
        name: 'trackings', path: '/api/trackings',
        sql: 'SELECT COUNT(*) c FROM bid_trackings bt JOIN projects p ON p.row_id = bt.project_id WHERE bt.is_tracking = 1 AND p.deleted = 0'
      }
    ]

    console.log('=== 1. 旧契约：不传分页参数仍返回全量数组 ===')
    for (const s of specs) {
      const body = await api(s.path, { headers: auth })
      check(s.name + ' 旧响应 data 为数组', Array.isArray(body.data), typeof body.data)
    }

    console.log('=== 2. 分页响应：20 条 / total / hasMore / 无重叠 ===')
    for (const s of specs) {
      const expected = count(s.sql)
      const sep = s.path.includes('?') ? '&' : '?'
      const p1 = await api(s.path + sep + 'limit=20&offset=0', { headers: auth })
      const p2 = await api(s.path + sep + 'limit=20&offset=20', { headers: auth })
      check(s.name + ' 首页不超过 20 条', p1.data.length <= 20, '实际 ' + p1.data.length)
      check(s.name + ' total 与数据库一致', p1.total === expected, p1.total + ' / ' + expected)
      check(s.name + ' hasMore 与总数一致', p1.hasMore === (expected > 20),
        String(p1.hasMore) + ' / total=' + expected)
      check(s.name + ' 两页无重叠', overlap(p1.data, p2.data) === 0, '重叠 ' + overlap(p1.data, p2.data))
      const lastOffset = Math.max(0, expected - 5)
      const last = await api(s.path + sep + 'limit=20&offset=' + lastOffset, { headers: auth })
      check(s.name + ' 末页 hasMore=false', last.hasMore === false, String(last.hasMore))
    }

    console.log('=== 3. 过滤条件与 COUNT 同口径 ===')
    const status = ro.prepare('SELECT status FROM projects WHERE deleted = 0 LIMIT 1').get().status
    const filtered = await api('/api/projects/advanced?status=' + encodeURIComponent(status) + '&limit=20&offset=0')
    const expectedFiltered = count("SELECT COUNT(*) c FROM projects WHERE deleted = 0 AND status = '" + status.replace(/'/g, "''") + "'")
    check('高级查询 status 过滤 total 一致', filtered.total === expectedFiltered, filtered.total + ' / ' + expectedFiltered)
    const logs = await api('/api/operation-logs?type=' + encodeURIComponent('编辑项目') + '&limit=20&offset=0', { headers: auth })
    const expectedLogs = count("SELECT COUNT(*) c FROM operation_logs WHERE op_type LIKE '%编辑项目%'")
    check('操作记录 type 过滤 total 一致', logs.total === expectedLogs, logs.total + ' / ' + expectedLogs)

    console.log('=== 4. 非法分页参数归一化 ===')
    const norm = await api('/api/projects?limit=0&offset=-9')
    check('limit=0 归一为 20', norm.limit === 20, String(norm.limit))
    check('offset=-9 归一为 0', norm.offset === 0, String(norm.offset))
    const capped = await api('/api/projects?limit=99999&offset=0')
    check('limit 上限 500', capped.limit === 500, String(capped.limit))

    console.log('=== 5. 导出隔离：分页参数不影响全量导出 ===')
    const matched = count('SELECT COUNT(*) c FROM projects WHERE deleted = 0')
    async function exportRows(payload) {
      const r = await fetch(BASE + '/api/export/excel', {
        method: 'POST', headers: auth, body: JSON.stringify(payload)
      })
      if (!r.ok) throw new Error('导出失败 ' + r.status)
      const wb = new ExcelJS.Workbook()
      await wb.xlsx.load(Buffer.from(await r.arrayBuffer()))
      return wb.worksheets[0].rowCount - 1
    }
    const basePayload = { queryType: 'advanced', conditions: {}, fields: ['project_no'], filename: '分页回归' }
    const fullRows = await exportRows(basePayload)
    check('导出仍是全量（匹配数等于行数）', fullRows === matched, fullRows + ' / ' + matched)
    const polluted = await exportRows(Object.assign({}, basePayload, {
      limit: 1, offset: 0, conditions: { limit: 1, offset: 0 }
    }))
    check('顶层/conditions 分页参数不污染导出', polluted === fullRows, polluted + ' / ' + fullRows)

    console.log('=== 6. 前端导出条件构造不含分页参数 ===')
    const listSrc = fs.readFileSync(path.join(ROOT, 'client/src/views/ProjectList.vue'), 'utf8')
    const advSrc = fs.readFileSync(path.join(ROOT, 'client/src/views/AdvancedQuery.vue'), 'utf8')
    const exportSrc = fs.readFileSync(path.join(ROOT, 'client/src/components/ExportDialog.vue'), 'utf8')
    const homeParams = (listSrc.match(/function buildHomeParams\(\)[\s\S]*?\n\}/) || [''])[0]
    const advParams = (advSrc.match(/function buildAdvancedParams\(\)[\s\S]*?\n\}/) || [''])[0]
    check('buildHomeParams 不含 limit/offset', homeParams.length > 0 && !/limit|offset/.test(homeParams))
    check('buildAdvancedParams 不含 limit/offset', advParams.length > 0 && !/limit|offset/.test(advParams))
    check('ExportDialog 仍以 conditions 传递条件', exportSrc.indexOf('conditions: base || {}') >= 0)
    ro.close()
  } finally {
    child.kill()
  }
  console.log('\n分页自测：' + pass + ' 通过，' + fail + ' 失败')
  if (fail) process.exitCode = 1
}

main().catch(function (e) { console.error(e); process.exitCode = 1 })
