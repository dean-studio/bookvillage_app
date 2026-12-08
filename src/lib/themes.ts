export type ThemeId = "white" | "yellow" | "blue" | "green" | "rose" | "purple" | "orange"

export interface ThemePreset {
  id: ThemeId
  label: string
  /** Preview color for the selector UI */
  preview: string
  light: Record<string, string>
  dark: Record<string, string>
}

/*
 * B안 디자인에서 색 테마가 맡는 일: "강조색" 하나.
 * 바탕(미색)·글자·외곽선(검정)·버튼(검정)·파스텔 상태 색은 어느 테마에서나 같고,
 * 테마는 --brand(진한 강조: 점·선택 표시·초점 테두리·가운데 스캔 버튼·그래프 첫 색)와
 * --brand-soft(연한 강조: 고른 메뉴·hover 물들임)만 바꾼다.
 * 기본값("yellow")은 globals.css 의 :root 에 있어서 여기서는 비워 둔다.
 * 자세한 규칙: design/APP_DESIGN_GUIDE.md
 */
function lightVars(brand: string, soft: string, on: string): Record<string, string> {
  return {
    "--brand": brand,
    "--brand-soft": soft,
    "--brand-foreground": on,
    "--accent": soft,
    "--accent-foreground": "#000000",
    "--chart-1": brand,
    "--sidebar-accent": soft,
    "--sidebar-accent-foreground": "#000000",
  }
}

// 어두운 화면: 강조색은 그대로, 연한 물들임은 쓰지 않는다(globals.css .dark 의 회색 hover 유지)
function darkVars(brand: string, soft: string, on: string): Record<string, string> {
  return {
    "--brand": brand,
    "--brand-soft": soft,
    "--brand-foreground": on,
    "--chart-1": brand,
  }
}

export const THEMES: ThemePreset[] = [
  {
    id: "white",
    label: "화이트",
    preview: "#111111",
    light: lightVars("#111111", "#e9ebe6", "#ffffff"),
    // 어두운 화면에서 검정 강조색은 보이지 않으므로 미색으로 뒤집는다
    dark: darkVars("#f4f4f0", "#e9ebe6", "#000000"),
  },
  {
    id: "yellow",
    label: "옐로우",
    preview: "#ffd84d",
    light: {},
    dark: {},
  },
  {
    id: "blue",
    label: "블루",
    preview: "#6fb7d6",
    light: lightVars("#6fb7d6", "#cfe4ec", "#000000"),
    dark: darkVars("#6fb7d6", "#cfe4ec", "#000000"),
  },
  {
    id: "green",
    label: "그린",
    preview: "#31e992",
    light: lightVars("#31e992", "#cdf3df", "#000000"),
    dark: darkVars("#31e992", "#cdf3df", "#000000"),
  },
  {
    id: "rose",
    label: "로즈",
    preview: "#ff8fa3",
    light: lightVars("#ff8fa3", "#fbd5d5", "#000000"),
    dark: darkVars("#ff8fa3", "#fbd5d5", "#000000"),
  },
  {
    id: "purple",
    label: "퍼플",
    preview: "#c79bea",
    light: lightVars("#c79bea", "#eedcf5", "#000000"),
    dark: darkVars("#c79bea", "#eedcf5", "#000000"),
  },
  {
    id: "orange",
    label: "오렌지",
    preview: "#ffa24d",
    light: lightVars("#ffa24d", "#ffe0bf", "#000000"),
    dark: darkVars("#ffa24d", "#ffe0bf", "#000000"),
  },
]

export function getThemeById(id: string): ThemePreset | undefined {
  return THEMES.find((t) => t.id === id)
}

/** Generate inline CSS style string for theme overrides */
export function getThemeStyleString(themeId: string): string {
  const theme = getThemeById(themeId)
  if (!theme || theme.id === "yellow") return ""

  const lightVars = Object.entries(theme.light)
    .map(([k, v]) => `${k}:${v}`)
    .join(";")

  const darkVars = Object.entries(theme.dark)
    .map(([k, v]) => `${k}:${v}`)
    .join(";")

  if (!lightVars && !darkVars) return ""

  return `<style>:root{${lightVars}}.dark{${darkVars}}</style>`
}
