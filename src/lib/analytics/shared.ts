// 이용 통계(Mixpanel, 프로젝트 'bookvillage' 4091394, 시간대 서울).
// 모든 지점(h2books·어린이집·데모·가정용·SKVIEW…)과 키오스크 앱이 한 프로젝트로 보내고, site 속성으로 나눠 본다.
// (대표님 12-11: "믹스패널 프로젝트 추가해서 책빌리지 이벤트 다 넣자 web, kiosk app, 그다음 우리가 관리하는 다른 아파트나 어린이집들도 모두")
//
// 사람을 알아볼 수 있는 것은 보내지 않는다: 이름·전화·동호수·회원 ID·PIN·책 제목·검색어·주소의 검색 조건.
// 보내는 것: 동작 이름, 성공/실패와 실패 이유(안내 문구), 지점 주소의 호스트, 운영 방식, 기기 종류, 화면 경로(ID 는 :id 로 바꿈).
// 기기 단위 익명 ID(브라우저 쿠키)만 쓰고 IP 위치 추정은 끈다.
//
// NEXT_PUBLIC_MIXPANEL_TOKEN 이 없는 배포(다른 사람이 코드를 받아 띄운 곳 등)는 아무것도 보내지 않는다.

export const MIXPANEL_TOKEN = (process.env.NEXT_PUBLIC_MIXPANEL_TOKEN ?? "").trim();

/** mixpanel-browser 가 익명 ID·등록 속성을 담는 쿠키. 서버 이벤트가 같은 기기 ID 를 쓰려고 읽는다 */
export const MIXPANEL_COOKIE = MIXPANEL_TOKEN ? `mp_${MIXPANEL_TOKEN}_mixpanel` : "";

export type AnalyticsProps = Record<string, string | number | boolean | null | undefined>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 화면 경로에서 개별 값(회원·책 ID, 서가 이름)을 지워 화면 단위로 묶는다: /admin/residents/abc-… → /admin/residents/:id */
export function normalizePath(pathname: string): string {
  const parts = (pathname || "/").split("?")[0].split("/");
  return (
    parts
      .map((seg, i) => {
        if (!seg) return seg;
        if (parts[i - 1] === "shelf") return ":shelf";
        if (UUID.test(seg) || /^\d+$/.test(seg) || /^[0-9a-z]{20,}$/i.test(seg)) return ":id";
        return seg;
      })
      .join("/") || "/"
  );
}

/** 화면 묶음: 관리자 / 키오스크 / 로그인 / 이용자 */
export function areaOf(pathname: string): string {
  if (pathname.startsWith("/admin/login") || pathname.startsWith("/admin/register")) return "admin_login";
  if (pathname.startsWith("/admin")) return "admin";
  if (pathname.startsWith("/kiosk")) return "kiosk";
  if (pathname.startsWith("/login")) return "login";
  return "resident";
}

/** 'BookvillageKiosk/0.5.5' 에서 버전만 */
export function kioskAppVersion(userAgent: string | null | undefined): string | undefined {
  const m = /BookvillageKiosk\/([\w.\-]+)/.exec(userAgent ?? "");
  return m?.[1];
}

/** 지점 호스트(예: h2books.vercel.app). 키오스크 앱의 library_host 와 같은 값 */
export function hostOf(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url.trim()).host || undefined;
  } catch {
    return undefined;
  }
}

/** 실패 이유는 화면 안내 문구 그대로(개인정보 없음). 숫자는 묶어서 같은 이유끼리 모이게 */
export function reasonOf(error: unknown): string {
  const s = typeof error === "string" ? error : error instanceof Error ? error.message : "unknown";
  return s.replace(/\d+/g, "N").slice(0, 80);
}
