import DefaultTheme from 'vitepress/theme'
import Layout from './Layout.vue'

// 모든 페이지 맨 위에 '안내는 bookv.kr 로 옮겼어요' 띠를 단다 (2026-12-09)
export default {
  extends: DefaultTheme,
  Layout,
}
