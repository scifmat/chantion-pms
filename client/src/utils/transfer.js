// 跟进转移的公共逻辑：目标负责人候选过滤 + 成功后的全局刷新。
// 批量转移弹窗（用户管理）与单条转移弹窗（项目跟进）共用，避免两处刷新口径漂移。
import { bumpDataVersion } from '../store/dataVersion.js'
import { fetchNotifications } from '../store/notifications.js'

/** 候选 = 除当前负责人外的所有用户（含管理员）。 */
export function transferCandidates(users, excludeUserId) {
  return (users || []).filter(function (u) {
    return !excludeUserId || Number(u.id) !== Number(excludeUserId)
  })
}

/** 转移成功后：跟进列表等常驻页面静默刷新，站内信红点/列表立即更新。 */
export async function finishTransfer() {
  bumpDataVersion()
  await fetchNotifications()
}
