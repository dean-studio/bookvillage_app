// '책빌리지 키오스크' 안드로이드 앱을 이 도서관에 연결하는 QR.
//
// QR 내용은 이 도서관 주소에 꼬리표를 붙인 평범한 주소다:
//   https://<도서관 주소>/?kiosk_setup=1&name=<도서관 이름>
// - 키오스크 앱의 'QR 로 연결'은 kiosk_setup=1 을 보고 연결용 QR 임을 알아보고, 주소(https://호스트/)와 이름을 읽는다.
// - 일반 휴대폰 카메라로 찍으면 그냥 이 도서관 첫 화면이 열린다(꼬리표는 무시된다).
//
// 앱은 연결하기 전에 /api/kiosk/info 로 주소가 실제 책빌리지 도서관인지 확인한다(없는 옛 배포는 /api/health).

export const KIOSK_SETUP_PARAM = "kiosk_setup";
export const KIOSK_PLAY_URL = "https://play.google.com/store/apps/details?id=kr.dean.bookvillage.kiosk";

/** 키오스크가 열 수 있는 주소인지: https 이고 내 컴퓨터(localhost) 주소가 아니어야 한다 */
export function isKioskReachable(origin: string): boolean {
  try {
    const u = new URL(origin);
    return u.protocol === "https:" && !/^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(u.host);
  } catch {
    return false;
  }
}

/** 이 도서관 주소: 설정(NEXT_PUBLIC_APP_URL)이 실제 주소면 그것, 없거나 로컬 주소면 지금 열려 있는 주소 */
export function kioskLibraryOrigin(currentOrigin: string): string {
  const fromEnv = process.env.NEXT_PUBLIC_APP_URL;
  if (fromEnv && isKioskReachable(fromEnv)) return new URL(fromEnv).origin;
  return currentOrigin;
}

/** 연결 QR 에 담는 주소 */
export function buildKioskSetupUrl(origin: string, libraryName?: string): string {
  const u = new URL("/", origin);
  u.searchParams.set(KIOSK_SETUP_PARAM, "1");
  const name = (libraryName ?? "").trim().slice(0, 40);
  if (name) u.searchParams.set("name", name);
  return u.toString();
}
