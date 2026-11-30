// 站内消息状态：原生 reactive 单例（与 auth/dataVersion 同风格，不引入 Pinia）。
// 只负责拉取与本地缓存，不直接弹 Toast；错误由调用方决定是否提示。
import { reactive, computed } from 'vue'
import {
  getNotifications, markNotificationsRead, clearNotifications
} from '../api.js'

export const notifications = reactive({
  items: [],
  unread: 0,
  loading: false,
  lastFetchedAt: 0
})

export const hasUnread = computed(function () { return notifications.unread > 0 })

let inFlight = null

/** 拉取最近消息（未读在前）+ 未读数。轮询失败静默，不打断用户操作。 */
export function fetchNotifications(options = {}) {
  if (inFlight) return inFlight
  notifications.loading = true
  inFlight = getNotifications({}, { silent401: options.silent401 !== false })
    .then(function (data) {
      notifications.items = (data && data.items) || []
      notifications.unread = (data && data.unread_count) || 0
      notifications.lastFetchedAt = Date.now()
      return data
    })
    .catch(function () { return null })
    .finally(function () {
      notifications.loading = false
      inFlight = null
    })
  return inFlight
}

/** ids 为空表示全部已读；成功后立即刷新列表，已读消息仍留在下拉中直到清空。 */
export async function markAllRead() {
  await markNotificationsRead([])
  await fetchNotifications()
}

export async function markOneRead(id) {
  await markNotificationsRead([id])
  await fetchNotifications()
}

export async function clearAllNotifications() {
  await clearNotifications()
  await fetchNotifications()
}

/** 退出登录 / 账号切换时清空本地消息状态，避免看到上一人的消息。 */
export function resetNotifications() {
  notifications.items = []
  notifications.unread = 0
  notifications.loading = false
  notifications.lastFetchedAt = 0
  inFlight = null
}
