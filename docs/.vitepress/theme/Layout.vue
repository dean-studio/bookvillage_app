<script setup lang="ts">
import DefaultTheme from 'vitepress/theme'
const { Layout } = DefaultTheme
</script>

<template>
  <Layout>
    <template #layout-top>
      <div class="moved-bar">
        <span><span class="long">책빌리지 </span>안내는 <strong>bookv.kr</strong> 로 옮겼어요<span class="long">. 이 문서는 예전 자료라 요금·설치 방법이 지금과 다를 수 있어요</span></span>
        <a href="https://bookv.kr">bookv.kr 에서 보기 →</a>
      </div>
    </template>
  </Layout>
</template>

<style>
/* 기본 테마의 고정 메뉴가 이 높이만큼 내려간다 */
:root {
  --vp-layout-top-height: 40px;
}
.moved-bar {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 40;
  height: var(--vp-layout-top-height);
  overflow: hidden;
  white-space: nowrap;
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 4px 14px;
  padding: 0 16px;
  background: #1d2740;
  color: #fffdf7;
  font-size: 14px;
  line-height: 1.5;
  text-align: center;
}
.moved-bar a {
  color: #31e992;
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 3px;
  white-space: nowrap;
}
@media (max-width: 720px) {
  .moved-bar {
    gap: 10px;
    font-size: 13px;
  }
  .moved-bar .long {
    display: none;
  }
}
</style>
