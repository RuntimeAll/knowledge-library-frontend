<template>
  <article v-if="keywords.length" class="topic-card" aria-label="话题关键词">
    <h3>话题关键词</h3>
    <p class="topic-help">先在小红书单独输入 #，再输入关键词并点选候选话题。每次只复制关键词，不含 #。</p>
    <ol class="topic-list">
      <li v-for="(keyword, index) in keywords" :key="index"><span>#{{ keyword }}</span><button :aria-label="`复制关键词：${keyword}`" @click="emit('copy', { keyword, index })">复制关键词</button></li>
    </ol>
  </article>
</template>
<script setup>
defineProps({ keywords: { type: Array, default: () => [] } })
const emit = defineEmits(['copy'])
</script>
<style scoped>
.topic-card{margin-top:14px;padding:16px;border:1px solid #e0e6da;border-radius:16px;background:#fff}.topic-card h3{font-size:15px;margin:0;line-height:1.6}.topic-help{font-size:12px;color:#6a7c6e;margin:8px 0 12px}.topic-list{list-style:none;padding:0;margin:0}.topic-list li{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 0;border-top:1px solid #e7ebdf}.topic-list span{font-size:13px;overflow-wrap:anywhere;min-width:0}.topic-list button{flex-shrink:0;font:inherit;font-size:12px;color:#245e48;background:#edf2e9;border:1px solid #d3dece;border-radius:8px;padding:6px 9px;cursor:pointer}
</style>
