// '책빌리지 키오스크' 안드로이드 앱(태블릿 전용 키오스크 앱) 안에서 열렸는지.
// 앱은 모든 요청에 두 가지 표시를 붙인다:
// - User-Agent 끝: "BookvillageKiosk/<버전>"
// - 쿠키: bv_kiosk=1
// (첫 주소의 ?kiosk=1 은 화면을 옮기면 사라지니 판정에는 쓰지 않는다)
//
// 관리 화면의 '키오스크 모드'(회원카드 리더기 대기, lib/kiosk.ts)와는 다른 것이다.
// 이건 '어느 기계에서 열었나'이고, 그건 '도서관이 어떤 대출 방식을 쓰나'이다.
//
// 서버 화면·클라이언트 화면 양쪽에서 import 하므로 "use client" 를 두지 않는다.
// 화면 코드에서는 lib/use-kiosk-app.ts 의 useIsKioskApp() 을 쓴다.

export const KIOSK_APP_UA = "BookvillageKiosk/";
export const KIOSK_APP_COOKIE = "bv_kiosk";

/** 서버: 요청의 User-Agent 와 쿠키 값으로 판정 */
export function isKioskAppRequest(userAgent: string | null | undefined, cookieValue: string | null | undefined): boolean {
  return (userAgent ?? "").includes(KIOSK_APP_UA) || cookieValue === "1";
}

/** 브라우저: 지금 이 화면이 키오스크 앱 안인지 */
export function isKioskApp(): boolean {
  if (typeof navigator === "undefined" || typeof document === "undefined") return false;
  const cookie = document.cookie.split("; ").find((c) => c.startsWith(`${KIOSK_APP_COOKIE}=`));
  return isKioskAppRequest(navigator.userAgent, cookie?.slice(KIOSK_APP_COOKIE.length + 1));
}
