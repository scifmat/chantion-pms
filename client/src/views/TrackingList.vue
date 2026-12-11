<template>
  <div>
    <div class="page-head">
      <div>
        <h2>项目跟进</h2>
        <div class="muted">共 {{ total }} 条 · 已显示 {{ rows.length }} 条 · 数据按当前登录人视角统计</div>
      </div>
      <div class="muted">{{ roleLabel }}</div>
    </div>

    <!-- 顶部个人看板 -->
    <div class="stat-grid">
      <div class="stat-card todo">
        <span class="stat-label">待办提醒</span>
        <b class="stat-num">{{ summary.pending }}</b>
        <span class="stat-note">7 天内截止 / 待复盘</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">进行中</span>
        <b class="stat-num">{{ summary.following }}</b>
        <span class="stat-note">我负责的跟进中项目</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">本月已结束</span>
        <b class="stat-num">{{ summary.ended_month }}</b>
        <span class="stat-note">中标 {{ summary.won_month }} / 落标 {{ summary.lost_month }}</span>
      </div>
    </div>

    <div class="panel">
      <div class="query-grid">
        <div class="fld">
          <label>跟进状态</label>
          <select v-model="filters.stage">
            <option value="">全部</option>
            <option v-for="s in stageOptions" :key="s" :value="s">{{ s }}</option>
          </select>
        </div>
        <div class="fld">
          <label>内部动态</label>
          <select v-model="filters.internal">
            <option value="">全部</option>
            <option v-for="s in internalOptions" :key="s" :value="s">{{ s }}</option>
          </select>
        </div>
        <div class="fld">
          <label>项目状态</label>
          <select v-model="filters.status">
            <option value="">全部</option>
            <option v-for="s in statuses" :key="s" :value="s">{{ s }}</option>
          </select>
        </div>
        <div class="fld">
          <label>负责人</label>
          <select v-model="filters.owner">
            <option value="">全部</option>
            <option value="mine">我负责的</option>
            <option value="other">其他人的</option>
          </select>
        </div>
      </div>
      <div class="query-grid" style="margin-top:8px">
        <div class="fld">
          <label>项目编号 / 名称 / 负责人</label>
          <input v-model="filters.keyword" placeholder="输入关键字">
        </div>
        <div class="fld"></div>
        <div class="fld"></div>
        <div class="fld"></div>
      </div>
      <!-- 按钮单独一行并右对齐，与首页项目列表排版一致 -->
      <div class="query-actions">
        <span class="spacer"></span>
        <button class="btn primary" @click="load">查询</button>
        <button class="btn" @click="reset">恢复</button>
      </div>
    </div>

    <div class="panel err-box" v-if="loadError">
      读取跟进数据失败：{{ loadError }}
      <button class="btn sm" style="margin-left:10px" @click="load">重试</button>
    </div>

    <div class="panel table-wrap">
      <table>
        <colgroup>
          <col style="width:17%"><col style="width:11%"><col style="width:10%">
          <col style="width:13%"><col style="width:10%"><col style="width:12%">
          <col style="width:10%"><col style="width:17%">
        </colgroup>
        <thead>
          <tr>
            <th>项目名称</th><th>项目状态</th><th>跟进状态</th><th>内部动态</th>
            <th>跟进负责人</th><th>投标截止时间</th><th>预算（万元）</th><th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in rows" :key="r.id">
            <td v-cell-align class="cell-wrap" :title="r.project_name">
              <button class="project-name-link" @click="emit('go-detail', r.project_id)">{{ r.project_name }}</button>
              <div class="sub-no">{{ r.project_no }}</div>
            </td>
            <td v-cell-align><span class="status-tag" :data-status="r.status">{{ r.status }}</span></td>
            <td v-cell-align><span class="pill" :class="{ ended: r.follow_stage === '已结束' }">{{ r.follow_stage }}</span></td>
            <td v-cell-align>
              <span class="pill">{{ r.internal_status }}</span>
              <span v-if="needsReview(r.internal_status)" class="review-badge" :class="{ done: !!r.review_reason }">
                {{ r.review_reason ? '已复盘' : '待复盘' }}
              </span>
            </td>
            <td v-cell-align class="cell-ellip">{{ r.owner_username || '—' }}</td>
            <td v-cell-align class="cell-ellip">
              {{ r.bid_end || '—' }}
              <div v-for="w in r.warnings" :key="w" class="warn-text">{{ w }}</div>
            </td>
            <td v-cell-align class="cell-ellip">{{ fenToWan(r.budget_yuan, r.budget_fen) }}</td>
            <td v-cell-align>
              <button class="btn sm" :disabled="!r.can_edit" title="查看时间线 / 按节点复盘补录" @click="openTimeline(r)">跟进详情</button>
              <button v-if="isAdmin" class="btn sm" style="margin-left:6px" title="转移跟进负责人" @click="openTransfer(r)">转移跟进</button>
            </td>
          </tr>
          <tr v-if="!rows.length && !loading"><td colspan="8" class="empty">暂无数据：请到「项目列表」打开跟进开关认领项目</td></tr>
          <tr v-if="loading"><td colspan="8" class="empty">正在读取…</td></tr>
        </tbody>
      </table>
      <LoadMore
        :has-more="hasMore"
        :loading="loadingMore"
        :loaded="rows.length"
        :total="total"
        @load-more="loadMore"
      />
    </div>

    <TrackingTimelineDialog v-if="timelineRow" :row="timelineRow" @close="timelineRow = null" />
    <TransferTrackingDialog
      v-if="isAdmin"
      v-model:visible="transferOpen"
      :row="transferRow"
      :users="users"
    />
  </div>
</template>

<script setup>
import { ref, reactive, watch } from 'vue'
import { getTrackingsPage, getTrackingSummary, getUsers } from '../api.js'
import { usePagination } from '../composables/usePagination.js'
import { dataVersion } from '../store/dataVersion.js'
import { roleLabel, auth, isAdmin } from '../store/auth.js'
import { opts } from '../utils/options.js'
import { fenToWan } from '../utils/money.js'
import { TRACK_STAGES, TRACK_INTERNAL, needsReview } from '../utils/tracking.js'
import { toastError } from '../utils/toast.js'
import TrackingTimelineDialog from '../components/tracking/TrackingTimelineDialog.vue'
import TransferTrackingDialog from '../components/tracking/TransferTrackingDialog.vue'
import LoadMore from '../components/LoadMore.vue'

const emit = defineEmits(['go-detail'])
const props = defineProps({ active: { type: Boolean, default: false } })

const statuses = opts('status')
const stageOptions = TRACK_STAGES
const internalOptions = Object.values(TRACK_INTERNAL)

const emptyFilters = () => ({ stage: '', internal: '', status: '', owner: '', keyword: '' })
const filters = reactive(emptyFilters())
const summary = ref({ pending: 0, following: 0, ended_month: 0, won_month: 0, lost_month: 0 })
// 顶部统计与底部列表用 Promise.all 同步返回，避免看板数字和表格行高低错位。
// fetchPage 在首次查询、加载更多、静默刷新时都会被复用，口径一致。
const {
  rows, loading, error: loadError, hasMore, loadingMore, total,
  load: pagerLoad, loadMore, resetState
} = usePagination(async function (params) {
  const [page, sum] = await Promise.all([
    getTrackingsPage(params),
    getTrackingSummary()
  ])
  summary.value = sum
  return page
}, { onError: function (msg) { toastError(msg || '读取跟进数据失败') } })
const loaded = ref(false)
const timelineRow = ref(null)
const users = ref([])
const transferOpen = ref(false)
const transferRow = ref(null)

async function load(silent) { await pagerLoad(filters, { silent: !!silent }) }
function reset() { Object.assign(filters, emptyFilters()); load() }

function openTimeline(r) { timelineRow.value = Object.assign({}, r) }

// 管理员首次点击「转移」时懒加载用户列表（getUsers 仅管理员可调用），后续复用缓存
async function openTransfer(r) {
  transferRow.value = Object.assign({}, r)
  transferOpen.value = true
  if (users.value.length) return
  try {
    users.value = await getUsers()
  } catch (e) {
    toastError(e.message || '读取用户列表失败')
  }
}

// 组件常驻：首次进入加载；任何跟进写操作（含首页认领）后面板自动刷新
watch(function () { return props.active }, function (on) {
  if (on && !loaded.value) { loaded.value = true; load() }
}, { immediate: true })
// 数据变更后静默重置回前 20 条，不保持深度加载
watch(dataVersion, function () { if (props.active && loaded.value) load(true) })

// 账号切换（退出后换人登录）：立即丢弃上一人的数据并重新拉取，不依赖 F5
watch([
  function () { return auth.user ? auth.user.id : 0 },
  function () { return auth.token || '' }
], function () {
  loaded.value = false
  resetState()
  summary.value = { pending: 0, following: 0, ended_month: 0, won_month: 0, lost_month: 0 }
  Object.assign(filters, emptyFilters())
  timelineRow.value = null
  transferOpen.value = false
  transferRow.value = null
  users.value = []
  if (props.active) load()
})
</script>

<style scoped>
.stat-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 14px; }
.stat-card { background: #fff; border: 1px solid #e3e7ee; border-radius: 8px; padding: 14px 18px; display: flex; flex-direction: column; gap: 4px; box-shadow: 0 1px 2px rgba(16,24,40,.04); }
.stat-card.todo { border-color: #f3c6bf; background: #fff8f7; }
.stat-label { font-size: 13px; color: #5b6577; }
.stat-num { font-size: 26px; line-height: 1.2; color: #1f2937; }
.stat-card.todo .stat-num { color: #c0261b; }
.stat-note { font-size: 12px; color: #94a3b8; }
.sub-no { font-size: 11px; color: #94a3b8; margin-top: 2px; }
.pill.ended { background: #e8f7ee; color: #137a4b; }
.review-badge { margin-left: 4px; padding: 1px 6px; border-radius: 9px; font-size: 11px; background: #fdecea; color: #c0261b; white-space: nowrap; }
.review-badge.done { background: #eaf2ff; color: #2f6fed; }
.warn-text { font-size: 11px; color: #c0261b; margin-top: 2px; }
</style>
