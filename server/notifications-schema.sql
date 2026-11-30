-- 第 19 步：站内消息通知（notifications）
-- 单一定义源，由 migrate.js 的 015 幂等执行，CREATE TABLE IF NOT EXISTS。
-- 接收人绑定 users.id，用户删除时其站内信随 ON DELETE CASCADE 清理；
-- 发送人只留 ID + 名称快照（不建外键），发送人账号被删后历史消息仍可读。
-- related_tracking_ids / related_project_ids 以 JSON 数组存放，供将来消息跳转定位。

CREATE TABLE IF NOT EXISTS notifications (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  recipient_user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sender_user_id        INTEGER NOT NULL DEFAULT 0,
  sender_name           TEXT    NOT NULL DEFAULT '系统',
  type                  TEXT    NOT NULL DEFAULT 'tracking_transfer',
  title                 TEXT    NOT NULL DEFAULT '',
  content               TEXT    NOT NULL,
  is_read               INTEGER NOT NULL DEFAULT 0,
  read_at               TEXT    NOT NULL DEFAULT '',
  related_tracking_ids  TEXT    NOT NULL DEFAULT '[]',
  related_project_ids   TEXT    NOT NULL DEFAULT '[]',
  project_count         INTEGER NOT NULL DEFAULT 0,
  created_at            TEXT    NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notif_recipient_read
  ON notifications(recipient_user_id, is_read, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_notif_recipient_created
  ON notifications(recipient_user_id, created_at DESC, id DESC);
