<template>
  <!-- 项目跟进列表内的单条转移：只选目标负责人，不做勾选列表 -->
  <ElDialog
    :model-value="visible"
    title="转移跟进"
    width="420px"
    :close-on-click-modal="false"
    append-to-body
    align-center
    @update:model-value="function (v) { emit('update:visible', v) }"
  >
    <div class="tt-body">
      <div class="tt-meta">
        <span class="tt-label">项目</span>
        <b :title="row && row.project_name">{{ row && row.project_name }}</b>
        <span class="tt-no">{{ row && row.project_no }}</span>
      </div>
      <div class="tt-meta">
        <span class="tt-label">当前负责人</span>
        <b>{{ (row && row.owner_username) || '—' }}</b>
      </div>

      <div class="fld">
        <label>目标负责人 <span style="color:#d92d20">*</span></label>
        <select v-model="targetId" :disabled="saving || !candidates.length">
          <option value="">请选择接收人</option>
          <option v-for="u in candidates" :key="u.id" :value="u.id">
            {{ u.username }}（{{ u.role === 'admin' ? '管理' : '用户' }}）
          </option>
        </select>
        <div v-if="!candidates.length" class="tt-empty err">没有其他可接收的用户，无法转移</div>
      </div>

      <div class="tt-hint">确认后，原负责人与新负责人都会收到站内消息。</div>
      <div v-if="submitError" class="tt-empty err">{{ submitError }}</div>
    </div>

    <template #footer>
      <button class="btn" :disabled="saving" @click="emit('update:visible', false)">取消</button>
      <button class="btn primary" style="margin-left:8px" :disabled="saving || !targetId || !candidates.length" @click="submit">
        {{ saving ? '转移中…' : '确认转移' }}
      </button>
    </template>
  </ElDialog>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { ElDialog } from 'element-plus'
import { transferTracking } from '../../api.js'
import { toastSuccess, toastError } from '../../utils/toast.js'
import { transferCandidates, finishTransfer } from '../../utils/transfer.js'

const props = defineProps({
  visible: { type: Boolean, default: false },
  row: { type: Object, default: null },
  users: { type: Array, default: function () { return [] } }
})
const emit = defineEmits(['update:visible', 'done'])

const targetId = ref('')
const saving = ref(false)
const submitError = ref('')

// 默认排除当前负责人，管理员在内的其他用户都在候选里
const candidates = computed(function () {
  return transferCandidates(props.users, props.row && props.row.owner_user_id)
})

watch(function () { return props.visible }, function (on) {
  if (on) {
    targetId.value = ''
    submitError.value = ''
  }
})

async function submit() {
  if (saving.value || !targetId.value || !candidates.value.length || !props.row) return
  saving.value = true
  submitError.value = ''
  try {
    await transferTracking(props.row.id, targetId.value)
    const target = candidates.value.find(function (u) { return Number(u.id) === Number(targetId.value) })
    toastSuccess('已将「' + props.row.project_name + '」转移给 ' + (target ? target.username : '新负责人'))
    await finishTransfer()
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
.tt-meta{display:flex;align-items:baseline;gap:8px;font-size:13px;color:#374151;min-width:0}
.tt-meta b{font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tt-label{color:#8a94a6;font-size:12px;flex:none}
.tt-no{font-size:11px;color:#94a3b8;flex:none}
.tt-hint{font-size:12px;color:#8a94a6;line-height:1.6}
.tt-empty{padding:8px 4px;font-size:12px}
.tt-empty.err{color:#c0261b}
</style>
