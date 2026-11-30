/**
 * 站内消息通知接口。所有请求（含 GET）均需登录：消息属于个人数据。
 * 所有查询与更新都强制带 recipient_user_id = req.user.id，不接受前端传入的用户 ID。
 */
const express = require('express');
const { db } = require('../db');
const { requireLogin } = require('../auth');
const N = require('../notifications');

const router = express.Router();
router.use(requireLogin);

// GET /api/notifications?limit=50 —— 最近消息（未读在前）+ 未读数
router.get('/', (req, res) => {
  res.json({ ok: true, data: N.list(db, req.user.id, req.query.limit) });
});

// POST /api/notifications/read —— ids 为空 / 不传时全部已读；只动自己的行
router.post('/read', (req, res) => {
  const changed = db.transaction(function () {
    return N.markRead(db, req.user.id, (req.body || {}).ids, N.nowText());
  })();
  res.json({ ok: true, data: { changed: changed } });
});

// DELETE /api/notifications —— 清空当前用户全部消息（含未读，前端二次确认）
router.delete('/', (req, res) => {
  const deleted = db.transaction(function () {
    return N.clearAll(db, req.user.id);
  })();
  res.json({ ok: true, data: { deleted: deleted } });
});

module.exports = router;
