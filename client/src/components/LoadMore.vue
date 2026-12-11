<template>
  <div v-if="hasMore" class="load-more-bar">
    <button
      class="btn"
      type="button"
      :disabled="loading"
      @click="$emit('load-more')"
    >{{ loading ? '加载中...' : '加载更多' }}</button>
    <span class="load-more-info">已显示 {{ loaded }} / 共 {{ total }} 条</span>
  </div>
</template>

<script setup>
defineProps({
  hasMore: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
  loaded: { type: Number, default: 0 },
  total: { type: Number, default: 0 }
})
defineEmits(['load-more'])
</script>

<style scoped>
.load-more-bar{
  display:flex;
  align-items:center;
  justify-content:center;
  gap:10px;
  padding:12px 14px;
  border-top:1px solid #eef1f6;
  background:#fff;
}
/* 去边框与背景：表现成文字链接，而不是传统方框按钮 */
.load-more-bar .btn{
  height:auto;
  padding:4px 8px;
  border:none;
  background:transparent;
  color:#2f6fed;
  font-size:13px;
  box-shadow:none;
  text-decoration:none;
}
.load-more-bar .btn:hover:not(:disabled){
  background:#f0f4ff;
  border-radius:4px;
  color:#1e58d8;
}
.load-more-bar .btn:disabled{opacity:.6}
.load-more-info{font-size:12px;color:#8a94a6;white-space:nowrap}
@media (max-width:560px){
  .load-more-bar{flex-direction:column;gap:6px}
}
</style>
