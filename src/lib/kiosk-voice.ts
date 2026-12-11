// 대출한 책 제목을 소리로 읽기 — '책빌리지 키오스크' 안드로이드 앱 안에서만.
// 앱이 window.BookvillageKiosk.speak(text) 를 열어 주고(안드로이드 음성 엔진), 앱 관리자 설정
// '빌린 책 제목 읽어 주기'가 켜져 있을 때만 읽는다. 일반 브라우저·휴대폰에서는 아무 일도 하지 않는다.
// (대표님 12-11: "키오스크에서만 대출 할때 책 제목을 읽어주자")

type KioskBridge = { speak?: (text: string) => void };

const MAX_TITLES = 3;

/** 읽기 좋게: 괄호 속 부제·판 표시를 빼고 너무 길면 자른다 */
function spoken(title: string): string {
  const t = title.replace(/\s*[(\[（［][^)\]）］]*[)\]）］]/g, "").replace(/\s+/g, " ").trim() || title.trim();
  return t.length > 40 ? t.slice(0, 40) : t;
}

export function speakBorrowed(titles: string[]): void {
  if (typeof window === "undefined") return;
  const bridge = (window as unknown as { BookvillageKiosk?: KioskBridge }).BookvillageKiosk;
  const list = titles.map(spoken).filter(Boolean);
  if (!bridge?.speak || list.length === 0) return;
  const head = list.slice(0, MAX_TITLES).join(", ");
  const rest = list.length > MAX_TITLES ? ` 외 ${list.length - MAX_TITLES}권` : "";
  const text = list.length === 1 ? `${head}, 빌렸어요` : `${head}${rest}, ${list.length}권 빌렸어요`;
  try {
    bridge.speak(text);
  } catch {
    // 앱이 없거나 음성 엔진이 없으면 조용히 넘어간다
  }
}
