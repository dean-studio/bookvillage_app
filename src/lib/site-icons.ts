// 지점별 홈 화면 아이콘. NEXT_PUBLIC_ICON_SET 이 있으면 public/icons/<set>/ 의 파일을 쓰고,
// 없으면 원래 파일(public/icon-192.png 등, 1호점 h2books 로고)을 쓴다.
// 지금 있는 세트: bookvillage(데모·가정용), kids(유치원)
export function siteIconPath(file: "icon-192.png" | "icon-512.png" | "apple-touch-icon.png"): string {
  const set = process.env.NEXT_PUBLIC_ICON_SET
  return set && /^[a-z0-9-]+$/.test(set) ? `/icons/${set}/${file}` : `/${file}`
}
