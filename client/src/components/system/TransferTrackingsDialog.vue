<template>
  <!-- 用户管理内的批量转移弹窗：源用户固定，目标用户可选（含管理员），勾选要转移的有效跟进 -->
  <ElDialog
    :model-value="visible"
    title="转移跟进"
    width="600px"
    :close-on-click-modal="false"
    append-to-body
    align-center
    @update:model-value="function (v) { emit('update:visible', v) }"
  >
    <div class="tt-body">
      <div class="tt-meta">
        原负责人：<b>{{ fromUser && fromUser.username }}</b>
        <span class="tt-muted">共 {{ items.length }} 个有效跟进</span>
      </div>

      <div class="fld">
        <label>目标负责人 <span style="color:#d92d20">*</span></label>
        <select v-model="targetId" :disabled="saving">
          <option value="">请选择接收人</option>
          <option v-for="u in candidates" :key="u.id" :value="u.id">
            {{ u.username }}（{{ u.role === 'admin' ? '管理' : '用户' }}）
          </option>
        </select>
      </div>

      <div class="tt-list-head">
        <span>选择要转移的跟进项目</span>
        <button class="btn-link" type="button" :disabled="saving" @click="toggleAll">
          {{ selected.length === items.length ? '取消全选' : '全选' }}
        </button>
      </div>
      <div class="tt-list">
        <div v-if="loading" class="tt-empty">正在读取跟进列表…</div>
        <div v-else-if="loadError" class="tt-empty err">{{ loadError }}</div>
        <div v-else-if="!items.length" class="tt-empty">该用户当前没有有效跟进项目</div>
        <label v-for="t in items" :key="t.id" class="tt-row">
          <input type="checkbox" :value="t.id" v-model="selected" :disabled="saving">
          <span class="tt-row-main">
            <span class="tt-name">{{ t.project_name }}</span>
            <span class="tt-no">{{ t.project_no }}</span>
          </span>
          <span class="tt-stage">{{ t.follow_stage }} / {{ t.internal_status }}</span>
        </label>
      </div>

      <div class="tt-hint">转移后双方都会收到站内消息；原负责人的编辑弹窗若未保存，将收到版本冲突提示。</div>
      <div v-if="submitError" class="tt-empty err">{{ submitError }}</div>
    </div>

    <template #footer>
      <button class="btn" :disabled="saving" @click="emit('update:visible', false)">取消</button>
      <button class="btn primary" style="margin-left:8px" :disabled="saving || !targetId || !selected.length" @click="submit">
        {{ saving ? '转移中…' : ('确认转移 ' + selected.length + ' 项') }}
      </button>
    </template>
  </ElDialog>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { ElDialog } from 'element-plus'
import { getUserTrackings, transferTrackings } from '../../api.js'
import { toastSuccess, toastError } from '../../utils/toast.js'
import { bumpDataVersion } from '../../store/dataVersion.js'
import { fetchNotifications } from '../../store/notifications.js'

const props = defineProps({
  visible: { type: Boolean, default: false },
  fromUser: { type: Object, default: null },
  users: { type: Array, default: function () { return [] } }
})
const emit = defineEmits(['update:visible', 'done'])

const items = ref([])
const selected = ref([])
const targetId = ref('')
const loading = ref(false)
const saving = ref(false)
const loadError = ref('')
const submitError = ref('')

const candidates = computed(function () {
  return (props.users || []).filter(function (u) {
    return !props.fromUser || Number(u.id) !== Number(props.fromUser.id)
  })
})

watch(function () { return props.visible }, function (on) {
  if (on) load()
})

async function load() {
  if (!props.fromUser) return
  loading.value = true
  loadError.value = ''
  submitError.value = ''
  targetId.value = ''
  items.value = []
  selected.value = []
  try {
    const data = await getUserTrackings(props.fromUser.id)
    items.value = (data && data.items) || []
    selected.value = items.value.map(function (t) { return t.id })
  } catch (e) {
    loadError.value = e.message || '读取跟进列表失败'
  } finally {
    loading.value = false
  }
}

function toggleAll() {
  selected.value = selected.value.length === items.value.length
    ? []
    : items.value.map(function (t) { return t.id })
}

async function submit() {
  if (saving.value || !targetId.value || !selected.value.length) return
  saving.value = true
  submitError.value = ''
  try {
    const r = await transferTrackings({
      fromUserId: props.fromUser.id,
      toUserId: targetId.value,
      trackingIds: selected.value.slice()
    })
    toastSuccess('已转移 ' + (r && r.transferred ? r.transferred : selected.value.length) + ' 个跟进项目')
    // 不走 60 秒轮询：跟进列表静默刷新 + 当前账号通知红点/列表立即更新
    bumpDataVersion()
    await fetchNotifications()
    emit('update:visible', false)
    emit('done')
  } catch (e) {
    submitError.value = e.message || '转移失败，请重试'
    toastError(submitError.value)
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.tt-body{display:flex;flex-direction:column;gap:10px}
.tt-meta{font-size:13px;color:#374151}
.tt-muted{margin-left:10px;color:#8a94a6;font-size:12px}
.tt-list-head{display:flex;justify-content:space-between;align-items:center;font-size:12px;color:#5b6577;border-top:1px solid #eef1f6;padding-top:8px}
.tt-list{max-height:240px;overflow:auto;border:1px solid #e6eaf1;border-radius:5px;background:#fcfdff}
.tt-row{display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid #f0f2f6;cursor:pointer;font-size:13px}
.tt-row:last-child{border-bottom:0}
.tt-row:hover{background:#f2f6fd}
.tt-row input{width:auto;flex:none}
.tt-row-main{flex:1;min-width:0;display:flex;flex-direction:column}
.tt-name{color:#243247;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tt-no{font-size:11px;color:#94a3b8}
.tt-stage{font-size:11px;color:#5b6577;white-space:nowrap;flex:none}
.tt-empty{padding:18px 10px;text-align:center;color:#8a94a6;font-size:13px}
.tt-empty.err{color:#c0261b}
.tt-hint{font-size:12px;color:#8a94a6;line-height:1.6}
</style>
