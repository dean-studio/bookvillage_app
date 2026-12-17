// 대출하려고 찍은 책 제목을 소리로 읽기 — '책빌리지 키오스크' 안드로이드 앱 안에서만.
// 리더기 대여는 찍어서 담는 순간, 회원카드 키오스크는 찍어서 빌리는 순간, 일반 대여는 대여가 끝났을 때 읽는다.
// 앱이 window.BookvillageKiosk.speak(text) 를 열어 주고(안드로이드 음성 엔진), 앱 관리자 설정
// '빌린 책 제목 읽어 주기'가 켜져 있을 때만 읽는다. 일반 브라우저·휴대폰에서는 아무 일도 하지 않는다.
// (대표님 12-11: "키오스크에서만 대출 할때 책 제목을 읽어주자", "그냥 책 제목만 말해주자")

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
  // 제목만 읽는다(대표님 12-11: "그냥 책 제목만 말해주자"). 여러 권이면 앞 3권까지 이어서
  const text = list.slice(0, MAX_TITLES).join(", ");
  try {
    bridge.speak(text);
  } catch {
    // 앱이 없거나 음성 엔진이 없으면 조용히 넘어간다
  }
}

/**
 * 반납한 책: 제목과 꽂힐 책장을 읽는다 — "흔한남매, 초등1-2".
 * 키오스크 앱이면 앱 음성 엔진, 아니면 browserFallback 일 때만 브라우저 음성(관리자 PC 반납용).
 * (대표님 12-17: "반납 목록에 어디 위치에 넣어야하는지 책장 도 보이게 해주고 보이스로 말하게 해주자")
 */
export function speakReturned(title: string, location: string | null, opts: { browserFallback?: boolean } = {}): void {
  if (typeof window === "undefined") return;
  const text = [spoken(title), (location ?? "").replace(/·/g, " ").trim()].filter(Boolean).join(", ");
  if (!text) return;
  const bridge = (window as unknown as { BookvillageKiosk?: KioskBridge }).BookvillageKiosk;
  try {
    if (bridge?.speak) {
      bridge.speak(text);
      return;
    }
    if (opts.browserFallback && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "ko-KR";
      window.speechSynthesis.speak(u);
    }
  } catch {
    // 음성 엔진이 없으면 조용히 넘어간다
  }
}
