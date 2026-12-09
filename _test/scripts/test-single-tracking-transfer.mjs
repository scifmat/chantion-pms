/**
 * 单条跟进转移（跟进列表操作列入口）集成自测。
 * 在真实数据库副本上启动独立后端（127.0.0.1:3135），所有写操作只落副本。
 * 覆盖：仅管理员、服务端推导 fromUser（忽略伪造 fromUserId）、绝不触发全量兜底、
 *       owner/version/follow_log/操作记录落库、双发站内信、参数与状态校验、管理员可作为接收人。
 * 运行：node _test/scripts/test-single-tracking-transfer.mjs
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
const TEST_DB = path.join(SERVER, 'data/chantion-single-transfer-test.db')
const BASE = 'http://127.0.0.1:3135'

const serverRequire = createRequire(path.join(SERVER, 'app.js'))
const Database = serverRequire('better-sqlite3')

let pass = 0, fail = 0
function check(name, ok, detail) {
  if (ok) { pass++; console.log('  PASS  ' + name) }
  else { fail++; console.log('  FAIL  ' + name + (detail ? '  → ' + detail : '')) }
}

async function api(method, urlPath, body, token) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  const res = await fetch(BASE + urlPath, {
    method, headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  let data = {}
  try { data = await res.json() } catch (e) { data = {} }
  return { status: res.status, data: data }
}

async function waitReady() {
  const t0 = Date.now()
  while (Date.now() - t0 < 15000) {
    try {
      const r = await fetch(BASE + '/api/projects', { signal: AbortSignal.timeout(1000) })
      if (r.ok) return
    } catch (e) { /* 继续等 */ }
    await new Promise(function (resolve) { setTimeout(resolve, 150) })
  }
  throw new Error('测试服务启动超时（检查 3135 端口是否被占用）')
}

function detailOf(no, name) {
  return {
    public: {
      status: '正在招标', region: '北京市', project_no: no, project_name: name,
      budget_yuan: '100', ceiling_yuan: '90'
    },
    buyer: { name: '单条转移测试采购单位' },
    agency: { name: '单条转移测试代理机构' },
    bidding: {
      method: '公开招标', docStart: '2027-01-01', docEnd: '2027-01-01',
      bidStart: '2027-02-01', bidEnd: '2027-02-01'
    },
    terminated: { reason: '' },
    completed: { amount_yuan: '0', winDate: '' }
  }
}

async function createProject(token, no, name) {
  return api('POST', '/api/projects', { detail: detailOf(no, name) }, token)
}

async function main() {
  [TEST_DB, TEST_DB + '-wal', TEST_DB + '-shm'].forEach(function (f) {
    try { fs.unlinkSync(f) } catch (e) { /* 文件不存在则忽略 */ }
  })
  const src = new Database(REAL_DB, { readonly: true })
  await src.backup(TEST_DB)
  src.close()

  const child = spawn(process.execPath, [path.join(SERVER, 'app.js')], {
    cwd: SERVER,
    env: Object.assign({}, process.env, { DB_PATH: TEST_DB, PORT: '3135', HOST: '127.0.0.1' }),
    stdio: ['ignore', 'pipe', 'pipe']
  })
  let stderr = ''
  child.stderr.on('data', function (buf) { stderr += buf.toString() })

  try {
    await waitReady()

    console.log('\n[A] 准备用户与跟进')
    const adminLogin = await api('POST', '/api/auth/login', {
      username: process.env.ADMIN_USER || 'admin', password: process.env.ADMIN_PASSWORD || 'admin123'
    })
    check('管理员登录成功', adminLogin.status === 200, JSON.stringify(adminLogin.data))
    const adminToken = adminLogin.data.data.token
    const adminId = adminLogin.data.data.user.id
    const adminName = adminLogin.data.data.user.username
    const adminNotifBefore = (await api('GET', '/api/notifications', undefined, adminToken)).data.data.unread_count

    const tag = Date.now().toString(36)
    const fromName = 'stf_' + tag, toName = 'stt_' + tag, otherName = 'sto_' + tag
    const from = await api('POST', '/api/users', { username: fromName, password: 'pass123', role: 'user' }, adminToken)
    const to = await api('POST', '/api/users', { username: toName, password: 'pass123', role: 'user' }, adminToken)
    const other = await api('POST', '/api/users', { username: otherName, password: 'pass123', role: 'user' }, adminToken)
    check('创建三个测试用户', from.status === 201 && to.status === 201 && other.status === 201,
      JSON.stringify([from.data, to.data, other.data]))
    const fromId = from.data.data.id, toId = to.data.data.id, otherId = other.data.data.id

    async function login(name) {
      const r = await api('POST', '/api/auth/login', { username: name, password: 'pass123' })
      return r.data.data.token
    }
    const tokenFrom = await login(fromName)
    const tokenOther = await login(otherName)

    const p1 = await createProject(adminToken, 'ST-' + tag + '-1', '单条转移项目一')
    const p2 = await createProject(adminToken, 'ST-' + tag + '-2', '单条转移项目二')
    const p3 = await createProject(adminToken, 'ST-' + tag + '-3', '他人跟进项目')
    const p4 = await createProject(adminToken, 'ST-' + tag + '-4', '已关闭跟进项目')
    check('创建四个测试项目', [p1, p2, p3, p4].every(function (r) { return r.status === 201 }))

    const c1 = await api('POST', '/api/trackings/project/' + p1.data.data.row_id + '/claim', undefined, tokenFrom)
    const c2 = await api('POST', '/api/trackings/project/' + p2.data.data.row_id + '/claim', undefined, tokenFrom)
    const c3 = await api('POST', '/api/trackings/project/' + p3.data.data.row_id + '/claim', undefined, tokenOther)
    const c4 = await api('POST', '/api/trackings/project/' + p4.data.data.row_id + '/claim', undefined, tokenFrom)
    check('认领跟进成功', [c1, c2, c3, c4].every(function (r) { return r.status === 201 }),
      JSON.stringify([c1.data, c2.data, c3.data, c4.data]))
    const t1 = c1.data.data.id, t2 = c2.data.data.id, t3 = c3.data.data.id, t4 = c4.data.data.id
    const v1 = c1.data.data.version, v2 = c2.data.data.version

    const released = await api('POST', '/api/trackings/project/' + p4.data.data.row_id + '/release', undefined, tokenFrom)
    check('第四条跟进已关闭', released.status === 200, JSON.stringify(released.data))

    const probe0 = new Database(TEST_DB, { readonly: true })
    const notifBaseline = probe0.prepare('SELECT COUNT(*) n FROM notifications').get().n
    const logBaseline = probe0.prepare("SELECT COUNT(*) n FROM operation_logs WHERE op_type='跟进转移'").get().n
    probe0.close()

    console.log('\n[B] 权限与参数校验（均不得产生任何写入）')
    const asUser = await api('POST', '/api/trackings/' + t1 + '/transfer', { toUserId: toId }, tokenOther)
    check('普通用户转移被拦 403', asUser.status === 403, JSON.stringify(asUser.data))
    const asGuest = await api('POST', '/api/trackings/' + t1 + '/transfer', { toUserId: toId })
    check('访客转移被拦 401', asGuest.status === 401, JSON.stringify(asGuest.data))
    check('非法 id 返回 400', (await api('POST', '/api/trackings/abc/transfer', { toUserId: toId }, adminToken)).status === 400)
    check('不存在的 id 返回 404', (await api('POST', '/api/trackings/999999/transfer', { toUserId: toId }, adminToken)).status === 404)
    check('缺少目标负责人返回 400', (await api('POST', '/api/trackings/' + t1 + '/transfer', {}, adminToken)).status === 400)
    check('目标用户不存在返回 404', (await api('POST', '/api/trackings/' + t1 + '/transfer', { toUserId: 999999 }, adminToken)).status === 404)
    check('转移给自己返回 400', (await api('POST', '/api/trackings/' + t1 + '/transfer', { toUserId: fromId }, adminToken)).status === 400)
    check('已关闭的跟进返回 404', (await api('POST', '/api/trackings/' + t4 + '/transfer', { toUserId: toId }, adminToken)).status === 404)

    const clean = new Database(TEST_DB, { readonly: true })
    const untouched = clean.prepare('SELECT owner_user_id, version FROM bid_trackings WHERE id = ?').get(t1)
    const notifBefore = clean.prepare('SELECT COUNT(*) n FROM notifications').get().n
    const logBefore = clean.prepare("SELECT COUNT(*) n FROM operation_logs WHERE op_type='跟进转移'").get().n
    clean.close()
    check('校验失败后 owner / version 未变', untouched.owner_user_id === fromId && untouched.version === v1, JSON.stringify(untouched))
    check('校验失败后未发消息', notifBefore === notifBaseline, notifBefore + ' vs ' + notifBaseline)
    check('校验失败后未写操作日志', logBefore === logBaseline, logBefore + ' vs ' + logBaseline)

    console.log('\n[C] 单条转移成功（并伪造 fromUserId 验证服务端推导）')
    const ok = await api('POST', '/api/trackings/' + t1 + '/transfer', {
      toUserId: toId, fromUserId: otherId, trackingIds: [t1, t2, t3]
    }, adminToken)
    check('管理员单条转移成功', ok.status === 200 && ok.data.data.transferred === 1 &&
      ok.data.data.notification_ids.length === 2, JSON.stringify(ok.data))

    const db2 = new Database(TEST_DB, { readonly: true })
    const r1 = db2.prepare('SELECT owner_user_id, owner_username, version, follow_log FROM bid_trackings WHERE id = ?').get(t1)
    const r2 = db2.prepare('SELECT owner_user_id, version FROM bid_trackings WHERE id = ?').get(t2)
    const r3 = db2.prepare('SELECT owner_user_id, version FROM bid_trackings WHERE id = ?').get(t3)
    const logs = db2.prepare("SELECT id, source_key FROM operation_logs WHERE op_type='跟进转移'").all()
    db2.close()
    check('owner 已更新为新负责人', r1.owner_user_id === toId && r1.owner_username === toName, JSON.stringify(r1))
    check('version 仅 +1', r1.version === v1 + 1, String(r1.version))
    check('follow_log 追加转移记录', JSON.parse(r1.follow_log || '[]').some(function (x) {
      return (x.text || '').indexOf('转移给「' + toName + '」') >= 0
    }), r1.follow_log)
    check('伪造的 fromUserId 未被采信：原负责人名下第二条跟进未被转移', r2.owner_user_id === fromId && r2.version === v2, JSON.stringify(r2))
    check('伪造的 trackingIds 未被采信：他人跟进未被转移', r3.owner_user_id === otherId, JSON.stringify(r3))
    check('仅写一条跟进转移操作日志', logs.length === logBaseline + 1 && !!logs[logs.length - 1].source_key, JSON.stringify(logs))

    const fromNotif = await api('GET', '/api/notifications', undefined, await login(fromName))
    const toNotif = await api('GET', '/api/notifications', undefined, await login(toName))
    const otherNotif = await api('GET', '/api/notifications', undefined, tokenOther)
    check('原负责人收到 1 条通知', fromNotif.data.data.unread_count === 1 &&
      fromNotif.data.data.items[0].content === '您的 1 个跟进项目已被管理员转移给 ' + toName, JSON.stringify(fromNotif.data))
    check('新负责人收到 1 条通知', toNotif.data.data.unread_count === 1 &&
      toNotif.data.data.items[0].content === '管理员已将 ' + fromName + ' 的 1 个跟进项目转移给您，请及时跟进', JSON.stringify(toNotif.data))
    check('通知携带单个关联跟进与数量', fromNotif.data.data.items[0].related_tracking_ids.length === 1 &&
      fromNotif.data.data.items[0].related_tracking_ids[0] === t1 &&
      fromNotif.data.data.items[0].project_count === 1 &&
      fromNotif.data.data.items[0].sender_name === adminName, JSON.stringify(fromNotif.data.data.items[0]))
    check('无关用户未收到通知', otherNotif.data.data.unread_count === 0, JSON.stringify(otherNotif.data))

    console.log('\n[D] 管理员可作为接收人')
    const toAdmin = await api('POST', '/api/trackings/' + t2 + '/transfer', { toUserId: adminId }, adminToken)
    check('转移给管理员成功', toAdmin.status === 200 && toAdmin.data.data.transferred === 1, JSON.stringify(toAdmin.data))
    const db3 = new Database(TEST_DB, { readonly: true })
    const r2After = db3.prepare('SELECT owner_user_id, owner_username FROM bid_trackings WHERE id = ?').get(t2)
    db3.close()
    check('负责人已变为管理员', r2After.owner_user_id === adminId && r2After.owner_username === adminName, JSON.stringify(r2After))
    const adminNotif = await api('GET', '/api/notifications', undefined, adminToken)
    check('管理员收到通知', adminNotif.data.data.unread_count === adminNotifBefore + 1 &&
      /转移给您/.test(adminNotif.data.data.items[0].content || ''), JSON.stringify(adminNotif.data))

    console.log('\n[E] 前端静态检查（入口权限 / 轻量弹窗 / 刷新链路）')
    const readSrc = function (rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8') }
    const listSrc = readSrc('client/src/views/TrackingList.vue')
    const dialogSrc = readSrc('client/src/components/tracking/TransferTrackingDialog.vue')
    const helperSrc = readSrc('client/src/utils/transfer.js')
    check('跟进列表转移按钮仅管理员可见', listSrc.indexOf('v-if="isAdmin"') >= 0 &&
      listSrc.indexOf('@click="openTransfer(r)"') >= 0 && listSrc.indexOf('TransferTrackingDialog') >= 0)
    check('弹窗为 420px 轻量设计', dialogSrc.indexOf('width="420px"') >= 0 &&
      dialogSrc.indexOf('v-for="u in candidates"') >= 0 && dialogSrc.indexOf('checkbox') < 0)
    check('候选为空时确认按钮禁用', dialogSrc.indexOf(':disabled="saving || !targetId || !candidates.length"') >= 0)
    check('成功后走公共刷新链路', dialogSrc.indexOf('await finishTransfer()') >= 0 &&
      helperSrc.indexOf('bumpDataVersion()') >= 0 && helperSrc.indexOf('await fetchNotifications()') >= 0)

    if (stderr) console.log('\n[服务端 stderr 摘要]\n' + stderr.slice(-1500))
    console.log('\n合计：' + pass + ' PASS / ' + fail + ' FAIL')
  } finally {
    child.kill('SIGTERM')
  }
  if (fail > 0) process.exitCode = 1
}

main().catch(function (e) {
  console.error(e)
  process.exitCode = 1
})
