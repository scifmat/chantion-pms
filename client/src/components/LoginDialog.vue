<template>
  <ElDialog
    :model-value="showLogin"
    @update:model-value="showLogin = $event"
    title="登录 ChanTion-PMS"
    class="login-dialog"
    width="420px"
    :close-on-click-modal="false"
    destroy-on-close
    align-center
  >
    <template #header>
      <div class="login-head">
        <div class="login-mark">C</div>
        <div class="login-head-text">
          <b>登录 ChanTion-PMS</b>
          <span>项目管理系统</span>
        </div>
        <button type="button" class="login-close" aria-label="关闭" @click="showLogin = false">×</button>
      </div>
    </template>

    <form class="auth-form login-form" @submit.prevent="submit" novalidate>
      <div class="fld">
        <label>用户名</label>
        <input ref="userInput" v-model="username" autocomplete="username" placeholder="请输入用户名" @input="error = ''">
      </div>
      <div class="fld">
        <label>密码</label>
        <input v-model="password" type="password" autocomplete="current-password" placeholder="请输入密码" @input="error = ''" @keydown.enter.prevent="submit">
      </div>
      <div class="auth-error" v-if="error">{{ error }}</div>
      <div class="auth-hint">访客可浏览，登录后可使用编辑与管理功能。</div>
    </form>
    <template #footer>
      <button class="btn" @click="showLogin = false">取消</button>
      <button class="btn primary" style="margin-left:8px;min-width:96px" :disabled="busy" @click="submit">
        {{ busy ? '登录中…' : '登录' }}
      </button>
    </template>
  </ElDialog>
</template>

<script setup>
import { ref, nextTick, watch } from 'vue'
import { ElDialog } from 'element-plus'
import { showLogin, setSession } from '../store/auth.js'
import { login } from '../api.js'
import { toastSuccess } from '../utils/toast.js'

const username = ref('')
const password = ref('')
const error = ref('')
const busy = ref(false)
const userInput = ref(null)

watch(showLogin, function (open) {
  if (open) {
    error.value = ''
    nextTick(function () { if (userInput.value) userInput.value.focus() })
  }
})

async function submit() {
  if (busy.value) return
  error.value = ''
  if (!username.value.trim() || !password.value) {
    error.value = '请输入用户名和密码'
    return
  }
  busy.value = true
  try {
    const data = await login(username.value.trim(), password.value)
    setSession(data.token, data.user)
    showLogin.value = false
    password.value = ''
    toastSuccess('欢迎回来，' + data.user.username)
  } catch (e) {
    error.value = e.message || '登录失败，请重试'
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.login-head { display: flex; align-items: center; gap: 10px; }
.login-mark { width: 30px; height: 30px; border-radius: 8px; background: #2f6fed; color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 15px; flex: none; }
.login-head-text { display: flex; flex-direction: column; line-height: 1.25; min-width: 0; }
.login-head-text b { font-size: 15px; color: #1f2937; }
.login-head-text span { font-size: 11px; color: #8a94a6; margin-top: 2px; }
.login-close { margin-left: auto; border: 0; background: transparent; color: #94a3b8; font-size: 20px; line-height: 1; padding: 0 4px; cursor: pointer; }
.login-close:hover { color: #5b6577; }
.login-form { padding: 6px 2px 2px; }
.login-form .fld label { font-size: 12px; font-weight: 600; }
.auth-form.login-form input:not([class*="el-"]) { height: 38px; border-radius: 6px; }
.login-form :deep(.auth-hint) { background: #f7f9fc; border: 1px solid #eef1f6; border-radius: 6px; padding: 8px 10px; margin-top: 2px; }
.login-dialog :deep(.el-dialog__header) { padding: 16px 20px 12px; border-bottom: 1px solid #eef1f6; margin-right: 0; }
.login-dialog :deep(.el-dialog__body) { padding: 18px 20px 4px; }
.login-dialog :deep(.el-dialog__footer) { padding: 12px 20px 18px; border-top: 1px solid #eef1f6; }
</style>
