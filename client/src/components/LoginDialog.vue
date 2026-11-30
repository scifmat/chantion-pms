<template>
  <ElDialog
    :model-value="showLogin"
    @update:model-value="showLogin = $event"
    :title="'登录 ' + systemName"
    class="login-dialog"
    width="420px"
    :close-on-click-modal="false"
    destroy-on-close
    align-center
  >
    <template #header>
      <div class="login-head">
        <img :src="displayLogo" alt="系统 Logo" class="login-logo" @error="logoFailed = true">
        <div class="login-head-text">
          <b>登录 {{ systemName }}</b>
          <span>招投标项目管理系统</span>
        </div>
        <button type="button" class="login-close" aria-label="关闭" @click="showLogin = false">×</button>
      </div>
    </template>

    <form class="auth-form login-form" @submit.prevent="submit" novalidate>
      <div class="fld">
        <label>用户名</label>
        <div class="input-wrap">
          <input ref="userInput" v-model="username" autocomplete="username" placeholder="请输入用户名" @input="error = ''">
          <div class="input-tools">
            <button v-if="username" type="button" class="input-tool" title="清空用户名" @click="username = ''">×</button>
          </div>
        </div>
      </div>
      <div class="fld">
        <label>密码</label>
        <div class="input-wrap">
          <input
            v-model="password"
            :type="showPassword ? 'text' : 'password'"
            autocomplete="current-password"
            placeholder="请输入密码"
            @input="error = ''"
            @keydown.enter.prevent="submit"
          >
          <div class="input-tools">
            <button v-if="password" type="button" class="input-tool" title="清空密码" @click="password = ''">×</button>
            <button type="button" class="input-tool" :title="showPassword ? '隐藏密码' : '显示密码'" @click="showPassword = !showPassword">
              <svg v-if="showPassword" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 4.2A10.8 10.8 0 0 1 12 4c5 0 9 4.5 9 8 0 1.3-.4 2.6-1.1 3.7M6.2 6.2C4.2 7.6 3 9.8 3 12c0 3.5 4 8 9 8 1.2 0 2.4-.3 3.4-.8" />
              </svg>
              <svg v-else viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            </button>
          </div>
        </div>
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
import { ref, computed, nextTick, watch } from 'vue'
import { ElDialog } from 'element-plus'
import { showLogin, setSession } from '../store/auth.js'
import { systemName, customLogoUrl } from '../store/system.js'
import logoUrl from '../assets/logo.svg'
import { login } from '../api.js'
import { toastSuccess } from '../utils/toast.js'

const username = ref('')
const password = ref('')
const error = ref('')
const busy = ref(false)
const showPassword = ref(false)
const userInput = ref(null)
const logoFailed = ref(false)
const displayLogo = computed(function () {
  return !logoFailed.value && customLogoUrl.value ? customLogoUrl.value : logoUrl
})

watch(showLogin, function (open) {
  if (open) {
    error.value = ''
    showPassword.value = false
    nextTick(function () { if (userInput.value) userInput.value.focus() })
  }
})
watch(customLogoUrl, function () { logoFailed.value = false })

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
.login-logo { width: 30px; height: 30px; object-fit: contain; flex: none; }
.login-head-text { display: flex; flex-direction: column; line-height: 1.25; min-width: 0; }
.login-head-text b { font-size: 15px; color: #1f2937; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.login-head-text span { font-size: 11px; color: #8a94a6; margin-top: 2px; }
.login-close { margin-left: auto; border: 0; background: transparent; color: #94a3b8; font-size: 20px; line-height: 1; padding: 0 4px; cursor: pointer; }
.login-close:hover { color: #5b6577; }
.login-form { padding: 6px 2px 2px; }
.login-form .fld label { font-size: 12px; font-weight: 600; }
.input-wrap { position: relative; }
.auth-form.login-form input:not([class*="el-"]) { height: 38px; border-radius: 6px; padding-right: 68px; }
.input-tools { position: absolute; right: 6px; top: 50%; transform: translateY(-50%); display: flex; align-items: center; gap: 2px; }
.input-tool { width: 24px; height: 24px; display: flex; align-items: center; justify-content: center; border: 0; background: transparent; color: #94a3b8; font-size: 16px; line-height: 1; padding: 0; border-radius: 4px; cursor: pointer; }
.input-tool:hover { color: #2f6fed; background: #eef4ff; }
.login-form :deep(.auth-hint) { background: #f7f9fc; border: 1px solid #eef1f6; border-radius: 6px; padding: 8px 10px; margin-top: 2px; }
.login-dialog :deep(.el-dialog__header) { padding: 16px 20px 12px; border-bottom: 1px solid #eef1f6; margin-right: 0; }
.login-dialog :deep(.el-dialog__headerbtn) { display: none; }
.login-dialog :deep(.el-dialog__body) { padding: 18px 20px 4px; }
.login-dialog :deep(.el-dialog__footer) { padding: 12px 20px 18px; border-top: 1px solid #eef1f6; }
</style>
