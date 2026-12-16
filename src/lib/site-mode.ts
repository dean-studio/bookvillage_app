// 사이트 유형(모드) 판별은 이 파일 한 곳에서만 한다.
// 서버 액션·클라이언트 화면 양쪽에서 쓰도록 순수 함수만 둔다 ("use server"/"use client" 없음).
//
// 규칙
// - site_type 값은 library_settings 의 'site_type' 키. 키가 없거나 모르는 값이면 apartment 로 본다.
// - 모드 비교를 화면·액션에 직접 쓰지 말고 아래 헬퍼를 쓴다.
// - 새 설정 플래그는 "키가 없으면 지금과 같다". 켜짐 판정은 항상 === 'on' (isFlagOn).

export const SITE_TYPE_VALUES = ["apartment", "school", "village", "kindergarten", "academy", "home"] as const;

export type SiteType = (typeof SITE_TYPE_VALUES)[number];

type SiteTypeInput = string | null | undefined;

/** 저장된 site_type 값을 알려진 유형으로 바꾼다. 빈 값·모르는 값은 'apartment'. (공백·대소문자 보정 없음: 정확히 같은 값만 인정) */
export function normalizeSiteType(value: SiteTypeInput): SiteType {
  return (SITE_TYPE_VALUES as readonly string[]).includes(value ?? "") ? (value as SiteType) : "apartment";
}

export function isKindergarten(siteType: SiteTypeInput): boolean {
  return normalizeSiteType(siteType) === "kindergarten";
}

export function isAcademy(siteType: SiteTypeInput): boolean {
  return normalizeSiteType(siteType) === "academy";
}

/** 가정(가족 도서관): 로그인 화면에 가족 이름 버튼 → 비밀번호 4자리 */
export function isHome(siteType: SiteTypeInput): boolean {
  return normalizeSiteType(siteType) === "home";
}

/** 반(그룹) 단위로 회원을 나누는 유형: 유치원·학원 */
export function usesGroups(siteType: SiteTypeInput): boolean {
  return isKindergarten(siteType) || isAcademy(siteType);
}

/** 키오스크(리더기)에서 카드 없이 책 바코드만으로 반납: 유치원·학원 */
export function allowsKioskReturn(siteType: SiteTypeInput): boolean {
  return isKindergarten(siteType) || isAcademy(siteType);
}

/** 로그인한 회원(부모님 휴대폰)이 자기가 빌린 책 바코드를 찍어 직접 반납: 유치원·학원 */
export function allowsSelfReturn(siteType: SiteTypeInput): boolean {
  return isKindergarten(siteType) || isAcademy(siteType);
}

/** 대출 중인 책을 분실로 처리해 삭제: 유치원·학원 */
export function allowsLostDelete(siteType: SiteTypeInput): boolean {
  return isKindergarten(siteType) || isAcademy(siteType);
}

/** 설정 플래그 켜짐 여부. 키가 없거나 'on' 이 아니면 꺼짐. */
export function isFlagOn(settings: Record<string, string | null | undefined> | null | undefined, key: string): boolean {
  return settings?.[key] === "on";
}

type SettingsInput = Record<string, string | null | undefined> | null | undefined;

/**
 * 도서관 태블릿(키오스크 앱)에서 주민이 리더기로 반납하고 옆 도서반납함에 넣는 지점 (지점 플래그 self_return_enabled).
 * 켜지면: 태블릿 첫 화면 [대여하기]·[반납하기] 두 칸, 같은 동·호수 가족 책 반납, 도서반납함 문구, 관리자 반납 화면의 '셀프 반납된 책' 안내.
 * 2026-12-16 h2books(자람도서관)에서 시작. site_type 규칙(allowsSelfReturn)은 그대로라 다른 아파트 지점은 바뀌지 않는다.
 */
export function usesReturnBox(settings: SettingsInput): boolean {
  return isFlagOn(settings, "self_return_enabled");
}

/** 로그인한 회원이 직접 반납할 수 있는 지점: 유치원·학원(휴대폰) 또는 도서반납함 지점(태블릿) */
export function canSelfReturn(settings: SettingsInput): boolean {
  return allowsSelfReturn(settings?.site_type) || usesReturnBox(settings);
}
