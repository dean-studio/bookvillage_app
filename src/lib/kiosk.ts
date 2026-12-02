// 홈 화면 리더기 대출(키오스크) 판정은 이 파일에서만 한다.
//
// library_settings 'kiosk_mode' 값
// - "on": 이 도서관 주소를 여는 모든 기기가 키오스크 (유치원·해솔처럼 기존 지점)
// - "device": 관리자가 "이 기기를 키오스크로 지정"한 기기만 키오스크. 부모님 휴대폰 등 나머지 기기는 각자 로그인해 쓴다
// - 그 밖(없음·"off"): 키오스크 안 씀
//
// 기기 지정은 그 기기 브라우저의 localStorage 에 저장한다 (서버는 모름).
// 서버 액션·클라이언트 화면 양쪽에서 import 하므로 "use client"/"use server" 를 두지 않는다.

export const KIOSK_DEVICE_KEY = "bv_kiosk_device";

type KioskModeInput = string | null | undefined;

/** 이 지점이 키오스크를 쓰는지 (모든 기기 또는 지정 기기). 서버에서 카드 없는 반납 허용 판단에 쓴다 */
export function kioskEnabledOnSite(kioskMode: KioskModeInput): boolean {
  return kioskMode === "on" || kioskMode === "device";
}

/** 이 브라우저가 키오스크 기기로 지정되어 있는지 (브라우저에서만 의미 있음) */
export function isKioskDevice(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(KIOSK_DEVICE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setKioskDevice(on: boolean): void {
  try {
    if (on) localStorage.setItem(KIOSK_DEVICE_KEY, "1");
    else localStorage.removeItem(KIOSK_DEVICE_KEY);
  } catch {
    /* 저장소를 못 쓰는 브라우저 */
  }
}

/** 지금 이 기기에서 키오스크 화면을 띄울지 (브라우저에서 호출) */
export function isKioskHere(kioskMode: KioskModeInput): boolean {
  return kioskMode === "on" || (kioskMode === "device" && isKioskDevice());
}
