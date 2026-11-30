/**
 * 站内消息通知的纯数据层（第 19 步）。
 * 与 users.js / operation.js 同风格：不 require ./db，所有函数第一个参数都是外部传入的 db，
 * 避免 db -> migrate -> notifications -> db 的循环依赖。写入函数必须由调用方放进事务。
 */
const TYPE_TRANSFER = 'tracking_transfer';

function nowText() {
  return new Date().toLocaleString('sv-SE', { timeZone: process.env.TZ || 'Asia/Shanghai', hour12: false });
}
function text(v) { return String(v == null ? '' : v).trim(); }

function jsonArray(v) {
  if (!Array.isArray(v)) return '[]';
  const ids = v.map(function (x) { return Number(x); }).filter(function (x) {
    return Number.isInteger(x) && x > 0;
  });
  return JSON.stringify(ids);
}
function parseIds(raw) {
  try {
    const v = JSON.parse(raw || '[]');
    return Array.isArray(v) ? v : [];
  } catch (e) { return []; }
}

/** 事务内调用：写一条站内信，返回新消息 id。 */
function create(db, o) {
  const recipient = Number(o && o.recipient_user_id);
  const content = text(o && o.content);
  if (!Number.isInteger(recipient) || recipient <= 0 || !content) return 0;
  const r = db.prepare(
    'INSERT INTO notifications (recipient_user_id, sender_user_id, sender_name, type, title, content, ' +
    'is_read, read_at, related_tracking_ids, related_project_ids, project_count, created_at) ' +
    'VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)'
  ).run(
    recipient,
    Number(o.sender_user_id) || 0,
    text(o.sender_name) || '系统',
    text(o.type) || TYPE_TRANSFER,
    text(o.title),
    content,
    '',
    jsonArray(o.related_tracking_ids),
    jsonArray(o.related_project_ids),
    Number(o.project_count) || 0,
    text(o.created_at) || nowText()
  );
  return Number(r.lastInsertRowid);
}

/**
 * 跟进转交双发通知：原负责人 + 新负责人各一条。
 * 文案严格按业务需求，发送人显示管理员（sender_name 快照）。
 */
function notifyTransfer(db, payload) {
  const p = payload || {};
  const from = p.fromUser || {};
  const to = p.toUser || {};
  const actor = p.actor || {};
  const n = Number(p.count) || 0;
  const now = text(p.now) || nowText();
  const base = {
    sender_user_id: Number(actor.id) || 0,
    sender_name: text(actor.username) || '管理员',
    type: TYPE_TRANSFER,
    title: '跟进项目转交',
    related_tracking_ids: p.trackingIds || [],
    related_project_ids: p.projectIds || [],
    project_count: n,
    created_at: now
  };
  const fromId = create(db, Object.assign({}, base, {
    recipient_user_id: from.id,
    content: '您的 ' + n + ' 个跟进项目已被管理员转移给 ' + text(to.username)
  }));
  const toId = create(db, Object.assign({}, base, {
    recipient_user_id: to.id,
    content: '管理员已将 ' + text(from.username) + ' 的 ' + n + ' 个跟进项目转移给您，请及时跟进'
  }));
  return [fromId, toId];
}

/** 当前用户的未读数（轻量接口也可单独调用）。 */
function unreadCount(db, userId) {
  return db.prepare('SELECT COUNT(*) AS n FROM notifications WHERE recipient_user_id = ? AND is_read = 0')
    .get(Number(userId)).n;
}

/** 最近 N 条消息（未读在前），并把 JSON 关联 ID 解析为数组返回。 */
function list(db, userId, limit) {
  const uid = Number(userId);
  const n = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const rows = db.prepare(
    'SELECT id, sender_user_id, sender_name, type, title, content, is_read, read_at, ' +
    'related_tracking_ids, related_project_ids, project_count, created_at ' +
    'FROM notifications WHERE recipient_user_id = ? ' +
    'ORDER BY is_read ASC, created_at DESC, id DESC LIMIT ?'
  ).all(uid, n);
  return {
    unread_count: unreadCount(db, uid),
    items: rows.map(function (r) {
      return {
        id: r.id,
        sender_user_id: r.sender_user_id,
        sender_name: r.sender_name,
        type: r.type,
        title: r.title,
        content: r.content,
        is_read: !!r.is_read,
        read_at: r.read_at || '',
        related_tracking_ids: parseIds(r.related_tracking_ids),
        related_project_ids: parseIds(r.related_project_ids),
        project_count: Number(r.project_count) || 0,
        created_at: r.created_at
      };
    })
  };
}

/** 标记已读：ids 为空数组或不传时，把当前用户全部未读标为已读。只动自己的行。 */
function markRead(db, userId, ids, now) {
  const uid = Number(userId);
  const at = text(now) || nowText();
  const list = Array.isArray(ids) ? ids.map(Number).filter(function (x) {
    return Number.isInteger(x) && x > 0;
  }) : [];
  if (!list.length) {
    return db.prepare(
      "UPDATE notifications SET is_read = 1, read_at = ? WHERE recipient_user_id = ? AND is_read = 0"
    ).run(at, uid).changes;
  }
  const ph = list.map(function () { return '?'; }).join(',');
  // 注意：better-sqlite3 的 run 必须绑定语句实例，不能用 .apply(null, ...)
  return db.prepare(
    'UPDATE notifications SET is_read = 1, read_at = ? WHERE recipient_user_id = ? AND is_read = 0 AND id IN (' + ph + ')'
  ).run(...[at, uid].concat(list)).changes;
}

/** 清空当前用户全部消息（含未读），调用方负责二次确认。 */
function clearAll(db, userId) {
  return db.prepare('DELETE FROM notifications WHERE recipient_user_id = ?').run(Number(userId)).changes;
}

module.exports = {
  TYPE_TRANSFER, nowText, create, notifyTransfer, unreadCount, list, markRead, clearAll
};
