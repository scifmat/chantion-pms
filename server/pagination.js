/**
 * 列表分页底座（统一 limit / offset）。
 *
 * 设计边界：
 *   - 这里只负责「是否分页 + 分页参数解析 + COUNT/SELECT 组装 + 响应元信息」；
 *     WHERE 条件仍由 queryBuilder.js / 各路由自行决定，导出口径不受影响。
 *   - 只有请求显式带 limit 或 offset 才启用分页；旧调用方（含现有测试）不传参数时仍返回全量数组。
 *   - 响应保持兼容：data 仍是数组，total / hasMore / limit / offset 放在顶层。
 *   - 所有值走 ? 占位符，from / select / order 只由服务端常量拼装，绝不接收用户输入。
 */
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 500;

function normalize(value, fallback, min, max, clampHigh) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < min) return fallback;
  return clampHigh ? Math.min(max, n) : n;
}

/** 无 limit/offset 时返回 null（调用方走旧全量逻辑）；否则返回规范化分页参数。 */
function parsePaging(query) {
  const q = query || {};
  if (q.limit === undefined && q.offset === undefined) return null;
  return {
    // 非法值（含 0 / 负数）回落到 20；超大值收敛到上限，避免一次拉爆内存
    limit: normalize(q.limit, DEFAULT_LIMIT, 1, MAX_LIMIT, true),
    offset: normalize(q.offset, 0, 0, Number.MAX_SAFE_INTEGER, false)
  };
}

/** 同一份 WHERE/args 分别查 COUNT 与本页数据，保证 total 与 list 口径一致。 */
function selectPage(db, spec) {
  const whereSql = spec.where && spec.where.length ? ' WHERE ' + spec.where.join(' AND ') : '';
  const args = spec.args || [];
  const from = spec.from;
  const total = db.prepare('SELECT COUNT(*) AS c FROM ' + from + whereSql).get(...args).c;
  let sql = 'SELECT ' + spec.select + ' FROM ' + from + whereSql;
  if (spec.order) sql += ' ' + spec.order;
  sql += ' LIMIT ? OFFSET ?';
  const rows = db.prepare(sql).all(...args, spec.paging.limit, spec.paging.offset);
  return { rows, total };
}

function hasMore(paging, rowCount, total) {
  return paging.offset + rowCount < total;
}

function respondPaged(res, rows, total, paging, extra) {
  return res.json(Object.assign({
    ok: true,
    data: rows,
    total: total,
    hasMore: hasMore(paging, rows.length, total),
    limit: paging.limit,
    offset: paging.offset
  }, extra || {}));
}

module.exports = { DEFAULT_LIMIT, MAX_LIMIT, parsePaging, selectPage, hasMore, respondPaged };
