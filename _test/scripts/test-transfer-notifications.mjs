/**
 * 跟进转移 + 站内消息通知集成自测（第 19 步）。
 * 在真实数据库副本上启动独立后端（127.0.0.1:3105），所有写操作只落副本。
 * 覆盖：迁移 015、删除拦截 409、管理员权限、事务回滚、批量转移、双发通知、
 *       通知已读/清空与跨用户隔离、用户删除级联清理。
 * 运行：node _test/scripts/test-transfer-notifications.mjs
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
const TEST_DB = path.join(SERVER, 'data/chantion-transfer-test.db')
const BASE = 'http://127.0.0.1:3105'

const serverRequire = createRequire(path.join(SERVER, 'app.js'))
const Database = serverRequire('better-sqlite3')

let pass = 0, fail = 0
function check(name, ok, detail) {
  if (ok) { pass++; console.log('  PASS  ' + name) }
  else { fail++; console.log('  FAIL  ' + name + (detail ? '  → ' + detail : '')) }
}

async function api(method, urlPath, body, token) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers['Authorization'] = 'Bearer ' + token
  const res = await fetch(BASE + urlPath, {
    method, headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  let data = {}
  try { data = await res.json() } catch (e) { data = {} }
  return { status: res.status, data }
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
  throw new Error('测试服务启动超时（检查 3105 端口是否被占用）')
}

function detailOf(no, name) {
  return {
    public: {
      status: '正在招标', region: '北京市', project_no: no, project_name: name,
      budget_yuan: '100', ceiling_yuan: '90'
    },
    buyer: { name: '转移测试采购单位' },
    agency: { name: '转移测试代理机构' },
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
    env: Object.assign({}, process.env, { DB_PATH: TEST_DB, PORT: '3105', HOST: '127.0.0.1' }),
    stdio: ['ignore', 'pipe', 'pipe']
  })
  let stderr = ''
  child.stderr.on('data', function (buf) { stderr += buf.toString() })

  try {
    await waitReady()

    console.log('\n[A] 迁移 015 与操作类型')
    const probe = new Database(TEST_DB, { readonly: true })
    const table = probe.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='notifications'").get()
    const cols = probe.prepare('PRAGMA table_info(notifications)').all().map(function (c) { return c.name })
    const indexes = probe.prepare("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='notifications'").all().map(function (r) { return r.name })
    probe.close()
    check('notifications 表已建立', !!table)
    check('通知表关键字段齐全', ['recipient_user_id', 'sender_user_id', 'content', 'is_read', 'related_tracking_ids', 'created_at']
      .every(function (k) { return cols.indexOf(k) >= 0 }), cols.join(','))
    check('通知表索引幂等建立', indexes.indexOf('idx_notif_recipient_read') >= 0 && indexes.indexOf('idx_notif_recipient_created') >= 0, indexes.join(','))

    console.log('\n[B] 用户与跟进准备')
    const adminLogin = await api('POST', '/api/auth/login', {
      username: process.env.ADMIN_USER || 'admin', password: process.env.ADMIN_PASSWORD || 'admin123'
    })
    check('管理员登录成功', adminLogin.status === 200, JSON.stringify(adminLogin.data))
    const adminToken = adminLogin.data.data.token
    const adminId = adminLogin.data.data.user.id

    const from = await api('POST', '/api/users', { username: 'tf_from', password: 'pass123', role: 'user' }, adminToken)
    const to = await api('POST', '/api/users', { username: 'tf_to', password: 'pass123', role: 'user' }, adminToken)
    const other = await api('POST', '/api/users', { username: 'tf_other', password: 'pass123', role: 'user' }, adminToken)
    check('创建三个测试用户', from.status === 201 && to.status === 201 && other.status === 201,
      JSON.stringify([from.data, to.data, other.data]))
    const fromId = from.data.data.id, toId = to.data.data.id, otherId = other.data.data.id

    const lf = await api('POST', '/api/auth/login', { username: 'tf_from', password: 'pass123' })
    const lt = await api('POST', '/api/auth/login', { username: 'tf_to', password: 'pass123' })
    const lo = await api('POST', '/api/auth/login', { username: 'tf_other', password: 'pass123' })
    const tokenFrom = lf.data.data.token, tokenTo = lt.data.data.token, tokenOther = lo.data.data.token

    const tag = Date.now()
    const p1 = await createProject(adminToken, 'TF-' + tag + '-1', '转移测试项目一')
    const p2 = await createProject(adminToken, 'TF-' + tag + '-2', '转移测试项目二')
    const p3 = await createProject(adminToken, 'TF-' + tag + '-3', '他人跟进项目')
    check('创建三个测试项目', p1.status === 201 && p2.status === 201 && p3.status === 201)

    const c1 = await api('POST', '/api/trackings/project/' + p1.data.data.row_id + '/claim', undefined, tokenFrom)
    const c2 = await api('POST', '/api/trackings/project/' + p2.data.data.row_id + '/claim', undefined, tokenFrom)
    const c3 = await api('POST', '/api/trackings/project/' + p3.data.data.row_id + '/claim', undefined, tokenOther)
    check('两名用户各认领跟进', c1.status === 201 && c2.status === 201 && c3.status === 201,
      JSON.stringify([c1.data, c2.data, c3.data]))
    const t1 = c1.data.data.id, t2 = c2.data.data.id, t3 = c3.data.data.id
    const v1 = c1.data.data.version, v2 = c2.data.data.version

    console.log('\n[C] 删除用户拦截 409')
    const delBlocked = await api('DELETE', '/api/users/' + fromId, undefined, adminToken)
    check('有 2 个有效跟进时删除被拦 409', delBlocked.status === 409 &&
      delBlocked.data.message === '该用户下还有 2 个跟进项目，请先转移' &&
      delBlocked.data.tracking_count === 2, JSON.stringify(delBlocked.data))
    const still = await api('GET', '/api/users', undefined, adminToken)
    check('拦截后用户仍存在', still.status === 200 && still.data.data.some(function (u) { return u.id === fromId }))

    console.log('\n[D] 权限控制')
    const asUser = await api('POST', '/api/trackings/transfer', {
      fromUserId: fromId, toUserId: toId, trackingIds: [t1]
    }, tokenTo)
    check('普通用户转移被拦 403', asUser.status === 403, JSON.stringify(asUser.data))
    const asGuest = await api('POST', '/api/trackings/transfer', {
      fromUserId: fromId, toUserId: toId, trackingIds: [t1]
    })
    check('访客转移被拦 401', asGuest.status === 401, JSON.stringify(asGuest.data))
    check('访客拉取通知被拦 401', (await api('GET', '/api/notifications')).status === 401)

    console.log('\n[E] 事务回滚：混入他人跟进')
    const before = new Database(TEST_DB, { readonly: true })
    const notifBefore = before.prepare('SELECT COUNT(*) n FROM notifications').get().n
    const logBefore = before.prepare("SELECT COUNT(*) n FROM operation_logs WHERE op_type='跟进转移'").get().n
    before.close()
    const bad = await api('POST', '/api/trackings/transfer', {
      fromUserId: fromId, toUserId: toId, trackingIds: [t1, t3]
    }, adminToken)
    check('混入他人跟进时整体失败', bad.status === 400 && /不属于/.test(bad.data.message || ''), JSON.stringify(bad.data))
    const after = new Database(TEST_DB, { readonly: true })
    const ownerAfter = after.prepare('SELECT owner_user_id, version FROM bid_trackings WHERE id = ?').get(t1)
    const notifAfter = after.prepare('SELECT COUNT(*) n FROM notifications').get().n
    const logAfter = after.prepare("SELECT COUNT(*) n FROM operation_logs WHERE op_type='跟进转移'").get().n
    after.close()
    check('回滚后 owner / version 未变', ownerAfter.owner_user_id === fromId && ownerAfter.version === v1, JSON.stringify(ownerAfter))
    check('回滚后未发任何消息', notifAfter === notifBefore, notifAfter + ' vs ' + notifBefore)
    check('回滚后未写操作日志', logAfter === logBefore, logAfter + ' vs ' + logBefore)

    console.log('\n[F] 批量转移与双发通知')
    const ok = await api('POST', '/api/trackings/transfer', {
      fromUserId: fromId, toUserId: toId, trackingIds: [t1, t2]
    }, adminToken)
    check('管理员批量转移成功', ok.status === 200 && ok.data.data.transferred === 2 &&
      ok.data.data.notification_ids.length === 2, JSON.stringify(ok.data))

    const db2 = new Database(TEST_DB, { readonly: true })
    const rows = db2.prepare('SELECT id, owner_user_id, owner_username, version, follow_log FROM bid_trackings WHERE id IN (?, ?) ORDER BY id').all(t1, t2)
    const logs = db2.prepare("SELECT id, source_key FROM operation_logs WHERE op_type='跟进转移' ORDER BY id").all()
    db2.close()
    check('owner 已更新为新负责人', rows.length === 2 && rows.every(function (r) {
      return r.owner_user_id === toId && r.owner_username === 'tf_to'
    }), JSON.stringify(rows))
    check('version 各 +1（防编辑覆盖）', rows[0].version === v1 + 1 && rows[1].version === v2 + 1, JSON.stringify(rows.map(function (r) { return r.version })))
    check('follow_log 留下转交记录', rows.every(function (r) {
      const arr = JSON.parse(r.follow_log || '[]')
      return arr.some(function (x) { return /转移给「tf_to」/.test(x.text || '') })
    }), JSON.stringify(rows.map(function (r) { return r.follow_log })))
    check('两条跟进转移操作日志已写', logs.length === logBefore + 2 && logs.slice(-2).every(function (l) { return !!l.source_key }), JSON.stringify(logs))

    const fromNotif = await api('GET', '/api/notifications', undefined, tokenFrom)
    const toNotif = await api('GET', '/api/notifications', undefined, tokenTo)
    check('原负责人收到 1 条未读通知', fromNotif.status === 200 && fromNotif.data.data.unread_count === 1 &&
      fromNotif.data.data.items[0].content === '您的 2 个跟进项目已被管理员转移给 tf_to', JSON.stringify(fromNotif.data))
    check('新负责人收到 1 条未读通知', toNotif.status === 200 && toNotif.data.data.unread_count === 1 &&
      toNotif.data.data.items[0].content === '管理员已将 tf_from 的 2 个跟进项目转移给您，请及时跟进', JSON.stringify(toNotif.data))
    check('消息携带关联跟进 ID 与数量', fromNotif.data.data.items[0].related_tracking_ids.length === 2 &&
      fromNotif.data.data.items[0].project_count === 2 && fromNotif.data.data.items[0].sender_name === 'admin',
      JSON.stringify(fromNotif.data.data.items[0]))
    const fromNotifId = fromNotif.data.data.items[0].id
    const toNotifId = toNotif.data.data.items[0].id

    console.log('\n[G] 通知已读 / 清空与隔离')
    const cross = await api('POST', '/api/notifications/read', { ids: [toNotifId] }, tokenFrom)
    check('不能标记他人的消息已读', cross.status === 200 && cross.data.data.changed === 0, JSON.stringify(cross.data))
    check('他人消息仍未读', (await api('GET', '/api/notifications', undefined, tokenTo)).data.data.unread_count === 1)
    const readAll = await api('POST', '/api/notifications/read', {}, tokenFrom)
    check('一键已读只作用于自己', readAll.status === 200 && readAll.data.data.changed === 1, JSON.stringify(readAll.data))
    const fromRead = await api('GET', '/api/notifications', undefined, tokenFrom)
    check('已读后消息仍保留在列表中', fromRead.data.data.unread_count === 0 &&
      fromRead.data.data.items.some(function (x) { return x.id === fromNotifId && x.is_read === true }),
      JSON.stringify(fromRead.data))
    const cleared = await api('DELETE', '/api/notifications', undefined, tokenFrom)
    check('清空当前用户消息成功', cleared.status === 200 && cleared.data.data.deleted >= 1, JSON.stringify(cleared.data))
    check('清空不影响他人消息', (await api('GET', '/api/notifications', undefined, tokenTo)).data.data.items.length === 1)

    console.log('\n[H] 转移后删除用户与级联清理')
    const delOk = await api('DELETE', '/api/users/' + fromId, undefined, adminToken)
    check('转移完成后原用户可删除', delOk.status === 200, JSON.stringify(delOk.data))
    const db3 = new Database(TEST_DB, { readonly: true })
    const cascade = db3.prepare('SELECT COUNT(*) n FROM notifications WHERE recipient_user_id = ?').get(fromId).n
    db3.close()
    check('用户删除后其站内信级联清理', cascade === 0, String(cascade))

    console.log('\n[I] 迁移幂等复查')
    const db4 = new Database(TEST_DB, { readonly: true })
    const tblCount = db4.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='table' AND name='notifications'").get().n
    db4.close()
    check('服务启动后通知表仍只有一张', tblCount === 1, String(tblCount))
    const opTypes = await api('GET', '/api/operation-logs/types', undefined, adminToken)
    check('操作记录下拉含「跟进转移」', opTypes.status === 200 && opTypes.data.data.indexOf('跟进转移') >= 0,
      JSON.stringify(opTypes.data.data))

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
