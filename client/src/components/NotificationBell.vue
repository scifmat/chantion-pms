<template>
  <!-- 侧边栏底部通知入口：铃铛 + 未读小红点，点击弹出消息列表 -->
  <ElPopover
    v-model:visible="open"
    trigger="click"
    placement="top-start"
    :width="340"
    :show-after="0"
    popper-class="nb-popper"
  >
    <template #reference>
      <button
        class="nb-trigger"
        type="button"
        :title="notifications.unread > 0 ? ('消息通知（' + notifications.unread + ' 条未读）') : '消息通知'"
      >
        <ElBadge class="nb-badge" :value="notifications.unread" :max="99" :hidden="!notifications.unread">
          <el-icon class="nb-icon"><Bell /></el-icon>
        </ElBadge>
      </button>
    </template>

    <div class="nb-head">
      <span class="nb-title">消息通知</span>
      <span class="nb-actions">
        <button class="nb-link" :disabled="!notifications.unread" @click="onReadAll">全部已读</button>
        <button class="nb-link danger" :disabled="!notifications.items.length" @click="onClear">清空</button>
      </span>
    </div>
    <div class="nb-list">
      <div v-if="!notifications.items.length" class="nb-empty">暂无消息</div>
      <div
        v-for="n in notifications.items"
        :key="n.id"
        class="nb-item"
        :class="{ unread: !n.is_read }"
        @click="onItem(n)"
      >
        <div class="nb-item-head">
          <span class="nb-item-title">{{ n.title || '通知' }}</span>
          <span class="nb-time">{{ n.created_at }}</span>
        </div>
        <div class="nb-content">{{ n.content }}</div>
        <span v-if="!n.is_read" class="nb-item-dot" title="未读"></span>
      </div>
    </div>
  </ElPopover>
</template>

<script setup>
import { ref } from 'vue'
import { ElPopover, ElBadge } from 'element-plus'
import { Bell } from '@element-plus/icons-vue'
import {
  notifications, markAllRead, markOneRead, clearAllNotifications
} from '../store/notifications.js'
import { toastSuccess, toastError } from '../utils/toast.js'
import { confirmAction } from '../utils/confirm.js'

const open = ref(false)

async function onReadAll() {
  try {
    await markAllRead()
    toastSuccess('已全部标为已读')
  } catch (e) {
    toastError(e.message || '操作失败，请重试')
  }
}

async function onClear() {
  try {
    await confirmAction({
      title: '清空消息',
      object: '确定清空全部消息吗？',
      consequence: '清空后所有已读和未读消息都会被删除，且不可恢复。',
      confirmText: '确定清空',
      danger: true
    })
  } catch (e) { return } // 用户取消
  try {
    await clearAllNotifications()
    toastSuccess('消息已清空')
  } catch (e) {
    toastError(e.message || '清空失败，请重试')
  }
}

async function onItem(n) {
  if (n.is_read) return
  try {
    await markOneRead(n.id)
  } catch (e) {
    toastError(e.message || '标记已读失败')
  }
}
</script>

<style scoped>
/* 已整合进 SideUserBar：只保留铃铛图标，红点由 ElBadge 渲染；展开内容由下方全局 .nb-popper 样式接管 */
.nb-trigger{width:26px;height:26px;border:0;background:transparent;color:#cbd7e8;display:flex;align-items:center;justify-content:center;padding:0;cursor:pointer;border-radius:5px;flex:none}
.nb-trigger:hover{background:rgba(255,255,255,.09);color:#fff}
.nb-icon{font-size:17px;display:flex;align-items:center;justify-content:center}
</style>

<!-- ElPopover 默认 teleport 到 body，scoped 样式无法命中，必须用全局样式 -->
<style>
/* 红点描边与侧栏底色一致，避免 Badge 贴着深色卡片时发虚 */
.nb-badge .el-badge__content{height:16px;line-height:12px;padding:0 4px;font-size:10px;font-weight:600;background:#f04438;border:2px solid #243247}
.nb-popper.el-popover.el-popper{padding:0;border:1px solid #e3e7ee;border-radius:8px;box-shadow:0 8px 24px rgba(16,24,40,.16);max-width:calc(100vw - 24px)}
.nb-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border-bottom:1px solid #eef1f6;background:#f8fafc}
.nb-title{font-size:13px;font-weight:600;color:#243247}
.nb-actions{display:inline-flex;gap:10px;flex:none}
.nb-link{border:0;background:transparent;padding:0;color:#2f6fed;font:inherit;font-size:12px;cursor:pointer}
.nb-link:hover{text-decoration:underline}
.nb-link.danger{color:#c0261b}
.nb-link:disabled{color:#aab3c2;cursor:not-allowed;text-decoration:none}
.nb-list{max-height:320px;overflow:auto;background:#fff}
.nb-empty{padding:26px 12px;text-align:center;color:#8a94a6;font-size:13px}
.nb-item{position:relative;padding:10px 26px 10px 12px;border-bottom:1px solid #f0f2f6;cursor:pointer}
.nb-item:last-child{border-bottom:0}
.nb-item:hover{background:#f7f9fc}
.nb-item.unread{background:#f4f8ff}
.nb-item-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px}
.nb-item-title{font-size:12px;font-weight:600;color:#374151}
.nb-time{font-size:11px;color:#94a3b8;white-space:nowrap;flex:none}
.nb-content{font-size:12px;line-height:1.6;color:#5b6577;word-break:break-word}
.nb-item-dot{position:absolute;right:10px;top:50%;width:7px;height:7px;border-radius:50%;background:#f04438;transform:translateY(-50%)}
</style>
