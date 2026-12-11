<template>
  <div>
    <div class="page-head">
      <div>
        <h2>项目列表</h2>
        <div class="muted">共 {{ total }} 条 · 已显示 {{ rows.length }} 条</div>
      </div>
      <div style="display:flex;gap:8px" v-if="canWrite">
        <button class="btn" @click="exportOpen = true">导出 Excel</button>
        <button class="btn primary" @click="openAdd">+ 新增项目</button>
      </div>
    </div>

    <!-- 首页普通查询：4 列等宽栅格 -->
    <div class="panel">
      <div class="query-grid">
        <div class="fld">
          <label>项目状态</label>
          <select v-model="filters.status">
            <option value="">全部</option>
            <option v-for="s in statuses" :key="s" :value="s">{{ s }}</option>
          </select>
        </div>
        <div class="fld">
          <label>项目名称</label>
          <input v-model="filters.name" placeholder="输入名称关键字">
        </div>
        <div class="fld">
          <label>监管地区</label>
          <RegionPicker v-model="filters.region" placeholder="全部（输入汉字或拼音）" />
        </div>
        <div class="fld">
          <label>中标时间</label>
          <div class="date-range">
            <DateField kind="date" v-model="filters.timeStart" />
            <span class="sep">至</span>
            <DateField kind="date" v-model="filters.timeEnd" />
          </div>
        </div>
      </div>
      <div class="query-actions">
        <span class="spacer"></span>
        <button class="btn primary" @click="load">查询</button>
        <button class="btn" @click="resetFilters">恢复</button>
        <button class="btn-link" @click="emit('go-advanced')">高级查询 →</button>
      </div>
    </div>

    <div class="panel err-box" v-if="loadError">
      读取项目列表失败：{{ loadError }}
      <button class="btn sm" style="margin-left:10px" @click="load">重试</button>
    </div>

    <!-- 表格默认 width:100% 撑满容器；项目状态列自适应（不设固定宽度），其余列按比例 -->
    <div class="panel table-wrap">
      <table>
        <colgroup>
          <col><col style="width:20%"><col style="width:17%">
          <col style="width:13%"><col style="width:13%"><col style="width:12%"><col style="width:18%">
        </colgroup>
        <thead>
          <tr>
            <th>项目状态</th><th>项目名称</th><th>监管地区</th>
            <th>项目预算（万元）</th><th>中标金额（万元）</th><th>中标时间</th><th class="col-frozen">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in rows" :key="r.row_id">
            <td v-cell-align class="status-cell"><span class="status-tag" :data-status="r.status">{{ r.status }}</span></td>
            <td v-cell-align class="cell-wrap" :title="r.project_name">
              <button class="project-name-link" @click="emit('go-detail', r.row_id)">{{ r.project_name }}</button>
            </td>
            <td v-cell-align class="cell-ellip region-cell" :title="r.region">{{ r.region || '—' }}</td>
            <td v-cell-align class="cell-ellip">{{ moneyCell(r.budget_yuan, r.budget_fen) }}</td>
            <td v-cell-align class="cell-ellip">{{ moneyCell(r.award_amount_yuan, r.award_amount_fen) }}</td>
            <td v-cell-align class="cell-ellip">{{ r.award_time || '—' }}</td>
            <td v-cell-align class="cell-ellip col-frozen">
              <div class="track-cell" v-if="canWrite">
                <el-switch
                  inline-prompt
                  active-text="已跟进"
                  inactive-text="未跟进"
                  width="72"
                  style="--el-switch-on-color: #2f6fed; --el-switch-off-color: #dcdfe6"
                  :model-value="!!r.tracking_active"
                  :loading="switchPending === r.row_id"
                  :disabled="!canWrite || switchPending !== null || (!!r.tracking_active && r.tracking_owner_id !== myId)"
                  :title="switchTitle(r)"
                  @change="toggleTracking(r)"
                />
              </div>
              <a v-if="r.notice_url" class="btn sm" :href="r.notice_url" target="_blank" rel="noopener noreferrer">公告</a>
              <button v-else class="btn sm" disabled title="当前项目未填写公告网址">公告</button>
              <template v-if="canWrite">
                <button class="btn sm" style="margin-left:5px" @click="openEdit(r)">编辑</button>
                <button
                  class="btn sm danger"
                  style="margin-left:5px"
                  :disabled="!!r.tracking_active"
                  :title="r.tracking_active ? '已跟进项目禁止删除，请先关闭跟进开关' : '移入回收站'"
                  @click="confirmDelete(r)"
                >删除</button>
              </template>
            </td>
          </tr>
          <tr v-if="!rows.length && !loading"><td colspan="7" class="empty">未查询到符合条件的项目</td></tr>
          <tr v-if="loading"><td colspan="7" class="empty">正在读取…</td></tr>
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

    <!-- 通用导出弹窗：queryType=home，默认勾选首页 7 个核心字段（后端字典下发） -->
    <ExportDialog
      v-model="exportOpen"
      query-type="home"
      filename="项目列表"
      :build-payload="buildHomeParams"
    />

    <!-- 全量录入/编辑弹窗：由 ProjectForm 负责分区、状态联动与校验 -->
    <ProjectForm
      v-if="dialogOpen"
      :mode="dialogMode"
      :project-id="editingId"
      :initial="editingProject"
      :tracked="editingTracked"
      @close="dialogOpen = false"
      @saved="onSaved"
    />

  </div>
</template>

<script setup>
import { ref, reactive, onMounted, computed, watch } from 'vue'
import { ElSwitch } from 'element-plus'
import { getProjectsPage, getProject, deleteProject, claimTracking, releaseTracking } from '../api.js'
import { usePagination } from '../composables/usePagination.js'
import { fenToWan } from '../utils/money.js'
import { opts } from '../utils/options.js'
import { toastSuccess, toastError } from '../utils/toast.js'
import { confirmAction } from '../utils/confirm.js'
import { canWrite, auth } from '../store/auth.js'
import { bumpDataVersion } from '../store/dataVersion.js'
import ProjectForm from '../components/ProjectForm.vue'
import DateField from '../components/form/DateField.vue'
import RegionPicker from '../components/form/RegionPicker.vue'
import ExportDialog from '../components/ExportDialog.vue'
import LoadMore from '../components/LoadMore.vue'

const props = defineProps({
  // 详情页编辑保存后由 App.vue +1：只重新拉数据，绝不动 filters
  refreshToken: { type: Number, default: 0 }
})
const emit = defineEmits(['go-advanced', 'go-detail'])

const exportOpen = ref(false)

// 下拉选项统一取自业务配置（监管地区改由全国行政区划级联组件提供）
const statuses = computed(function () { return opts('status') })

const {
  rows, loading, error: loadError, hasMore, loadingMore, total,
  load: pagerLoad, loadMore
} = usePagination(getProjectsPage)
const switchPending = ref(null)   // 单-flight：同一时刻只允许一个认领/关闭请求
const myId = computed(function () { return auth.user ? auth.user.id : 0 })

function switchTitle(r) {
  if (!canWrite.value) return '登录后认领项目跟进'
  if (switchPending.value === r.row_id) return '正在提交，请稍候…'
  if (r.tracking_active && r.tracking_owner_id !== myId.value) {
    return '由「' + (r.tracking_owner || '其他用户') + '」跟进，仅负责人可关闭'
  }
  return r.tracking_active ? '点击关闭跟进（关闭后项目可删除）' : '点击认领该项目跟进'
}

/** 完全受控：成功响应前不改 r.tracking_active，慢网络下也不会误反转或狂点。 */
async function toggleTracking(r) {
  if (switchPending.value !== null) return
  if (!canWrite.value) return
  if (r.tracking_active && r.tracking_owner_id !== myId.value) {
    toastError('只有跟进负责人可以关闭跟进')
    return
  }
  if (r.tracking_active) {
    try {
      await confirmAction({
        title: '关闭跟进',
        object: '确定关闭「' + r.project_name + '」的跟进吗？',
        consequence: '关闭后其他成员可重新认领，该项目也将允许删除；复盘历史会保留。',
        confirmText: '关闭跟进',
        danger: true
      })
    } catch (e) { return }
  }
  switchPending.value = r.row_id
  try {
    if (r.tracking_active) await releaseTracking(r.row_id)
    else await claimTracking(r.row_id)
    // 通知常驻的跟踪页静默重拉，避免首页认领/关闭后切过去看到旧数据
    bumpDataVersion()
    await load()   // 以服务端结果为准刷新，filters 原样保留
    toastSuccess(r.tracking_active ? '已关闭跟进' : '认领成功，你已成为跟进负责人')
  } catch (e) {
    toastError(e.message || '操作失败，请重试')
  } finally {
    switchPending.value = null
  }
}

const dialogOpen = ref(false)
const dialogMode = ref('add')
const editingId = ref(null)
const editingProject = ref(null)
const editingTracked = ref(false)

const emptyFilters = () => ({ status: '', name: '', region: '', timeStart: '', timeEnd: '' })
const filters = reactive(emptyFilters())

// 金额展示与高级查询共用同一份换算（整数分 -> 万元两位，防坑 K-1）
function moneyCell(yuan, fen) {
  return fenToWan(yuan, fen)
}

// 统一走屏幕正上方居中的全局 Toast（成功绿勾 / 失败红警，3 秒渐隐）
function showToast(msg, type = '') {
  if (type === 'info' || type === 'error') toastError(msg)
  else toastSuccess(msg)
}

// 首页查询参数组装 —— 列表查询与导出共用同一份，保证「所见即所得」。
// 返回 filters 的纯对象快照；空值由 getProjectsPage 与后端 buildHomeWhere 各自按同样规则忽略。
function buildHomeParams() {
  return {
    status: filters.status,
    name: filters.name,
    region: filters.region,
    timeStart: filters.timeStart,
    timeEnd: filters.timeEnd
  }
}

// 查询 / 恢复 / 增删改后的刷新统一走这里：pagerLoad 会重置到第 1 页并覆盖旧数据。
// buildHomeParams 不含分页参数，导出弹窗复用同一份条件，保证全量导出。
async function load() { await pagerLoad(buildHomeParams()) }
onMounted(load)

// 详情页编辑保存后由 App.vue 通知：只 load() 刷新数据，查询条件 filters 原样保留
watch(function () { return props.refreshToken }, function () { load() })

// 恢复：清空全部条件并重新拉全量
function resetFilters() {
  Object.assign(filters, emptyFilters())
  load()
}

function openAdd() {
  dialogMode.value = 'add'
  editingId.value = null
  editingProject.value = null
  editingTracked.value = false
  dialogOpen.value = true
}

// 编辑：先取单条完整数据（含 detail 与 version），再打开同一个弹窗回填
async function openEdit(row) {
  try {
    const data = await getProject(row.row_id)
    dialogMode.value = 'edit'
    editingId.value = row.row_id
    editingProject.value = data
    editingTracked.value = !!row.tracking_active
    dialogOpen.value = true
  } catch (e) {
    showToast(e.message, 'info')
  }
}

// 保存成功后重新加载列表，不动 filters —— 查询条件原样保留。
// 新增项目把服务端返回的新 row_id 置顶，和「编辑后立即看到该项目」的体验保持一致
// （同一秒内编辑过的项目 version 更高，纯按 updated_at/version 排序时新项目可能排第二）。
async function onSaved(newRowId) {
  dialogOpen.value = false
  await load()
  if (newRowId) {
    const idx = rows.value.findIndex(function (r) { return r.row_id === newRowId })
    if (idx > 0) rows.value.unshift(rows.value.splice(idx, 1)[0])
  }
  showToast('保存成功')
}

// 软删除：统一二次确认后才调用；服务端在同一事务内写操作记录
async function confirmDelete(r) {
  try {
    await confirmAction({
      title: '删除项目',
      object: '确定要移入回收站：「' + r.project_name + '」（' + r.project_no + '）吗？',
      consequence: '删除后将不再出现在列表中，您可以在回收站恢复。',
      confirmText: '移入回收站',
      danger: true
    })
  } catch (e) { return }
  try {
    await deleteProject(r.row_id, r.version)
    toastSuccess('项目「' + r.project_name + '」已移入回收站')
    load()   // 只刷新列表，不动 filters，查询条件原样保留
  } catch (e) {
    toastError(e.message || '删除失败，请重试')
  }
}
</script>

<style scoped>
.track-cell { display: inline-flex; align-items: center; margin-right: 6px; vertical-align: middle; }
.track-cell :deep(.el-switch) { vertical-align: middle; }
.track-cell :deep(.el-switch__label) { white-space: nowrap; font-size: 12px; }
</style>
