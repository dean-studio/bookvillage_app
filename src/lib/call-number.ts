// 청구기호(call number): 책 등에 붙이는 라벨의 번호. 설정 call_number_scheme 으로 켠다.
// - 'lcc' : 미국 의회도서관 분류(LCC). ISBN 조회 때 Open Library 의 LC 분류를 자동으로 채우고, LCC 순서로 정렬한다.
// - 'kdc' : 한국십진분류(KDC)나 기관이 정한 방식. 직접 입력하고, 띄어쓰기마다 라벨 한 줄.
// - 그 밖(키 없음 포함) : 사용 안 함 → 청구기호 칸·라벨 메뉴가 보이지 않고, 서버도 call_number 를 건드리지 않는다.

export const CALL_NUMBER_SCHEMES = ["lcc", "kdc"] as const;
export type CallNumberScheme = (typeof CALL_NUMBER_SCHEMES)[number];

/** 저장된 설정값 → 'lcc' | 'kdc' | null(사용 안 함) */
export function callNumberScheme(value: string | null | undefined): CallNumberScheme | null {
  return (CALL_NUMBER_SCHEMES as readonly string[]).includes(value ?? "") ? (value as CallNumberScheme) : null;
}

export const CALL_NUMBER_SCHEME_LABELS: Record<CallNumberScheme, string> = {
  lcc: "LCC (미국 의회도서관 분류)",
  kdc: "KDC · 직접 정한 방식",
};

export const CALL_NUMBER_MAX = 60;

/** 입력값 정리: 앞뒤 공백 제거, 줄바꿈·연속 공백은 한 칸으로. 빈 값이면 '' */
export function normalizeCallNumber(input: string | null | undefined): string {
  return (input ?? "").replace(/\s+/g, " ").trim().slice(0, CALL_NUMBER_MAX);
}

/** LCC 'BT303.2 .B36 2006' → { cls: 'BT', num: '303.2', rest: ['.B36', '2006'] }. LCC 모양이 아니면 null.
 *  분류 글자·저자기호는 대문자로, 권차('v.2')·복본('c.2') 같은 나머지는 쓴 그대로 둔다. */
function parseLcc(cn: string): { cls: string; num: string; rest: string[] } | null {
  const s = normalizeCallNumber(cn);
  const m = s.match(/^([A-Za-z]{1,3})\s*(\d+(?:\.\d+)?)\s*(.*)$/);
  if (!m) return null;
  const rest = m[3]
    .split(" ")
    .flatMap((t) => t.split(/(?=\.[A-Za-z]\d)/)) // 'BV4509.5.H54' 처럼 붙여 쓴 저자기호도 나눈다
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => (/^\.?[A-Za-z]\d/.test(t) && !/^[vVcC]\.\d/.test(t) ? t.toUpperCase() : t));
  return { cls: m[1].toUpperCase(), num: m[2], rest };
}

/**
 * 라벨에 찍을 줄. 'BT303.2 .B36 2006' → ['BT', '303.2', '.B36', '2006'].
 * LCC 가 아니거나 모양이 다르면 띄어쓰기마다 한 줄 ('813.7 김75ㅎ v.2' → ['813.7', '김75ㅎ', 'v.2']).
 */
export function callNumberLines(cn: string | null | undefined, scheme: CallNumberScheme | null): string[] {
  const s = normalizeCallNumber(cn);
  if (!s) return [];
  if (scheme === "lcc") {
    const p = parseLcc(s);
    if (p) return [p.cls, p.num, ...p.rest];
  }
  return s.split(" ");
}

const DECIMAL = /^\d+(?:\.\d+)?$/;

/** 띄어쓰기 단위로 비교. 둘 다 숫자면 소수로(813.62 < 813.7), 아니면 글자 순(숫자는 크기 순) */
function compareTokens(a: string[], b: string[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i];
    const y = b[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (DECIMAL.test(x) && DECIMAL.test(y)) {
      const d = parseFloat(x) - parseFloat(y);
      if (d !== 0) return d;
      continue;
    }
    const c = x.localeCompare(y, "ko", { numeric: true, sensitivity: "base" });
    if (c !== 0) return c;
  }
  return 0;
}

/**
 * 청구기호 순서 비교 (서가에 꽂는 순서). 빈 청구기호는 맨 뒤.
 * LCC: 분류 글자(B < BF < BS) → 분류 번호(소수) → 저자기호는 소수처럼(.B36 < .B4) → 연도.
 */
export function compareCallNumbers(a: string | null | undefined, b: string | null | undefined, scheme: CallNumberScheme | null): number {
  const x = normalizeCallNumber(a);
  const y = normalizeCallNumber(b);
  if (!x || !y) return x ? -1 : y ? 1 : 0;
  if (scheme === "lcc") {
    const p = parseLcc(x);
    const q = parseLcc(y);
    if (p && q) {
      if (p.cls !== q.cls) return p.cls < q.cls ? -1 : 1;
      const d = parseFloat(p.num) - parseFloat(q.num);
      if (d !== 0) return d;
      // 저자기호('.B36')는 점을 떼고 글자 순으로 비교하면 소수 비교와 같다 ('B36' < 'B4')
      const strip = (t: string[]) => t.map((s) => s.replace(/^\./, "").toUpperCase());
      const pr = strip(p.rest);
      const qr = strip(q.rest);
      for (let i = 0; i < Math.max(pr.length, qr.length); i++) {
        if (pr[i] === undefined) return -1;
        if (qr[i] === undefined) return 1;
        if (pr[i] !== qr[i]) return pr[i] < qr[i] ? -1 : 1;
      }
      return 0;
    }
    if (p || q) return p ? -1 : 1; // LCC 모양인 것을 앞에
  }
  return compareTokens(x.toUpperCase().split(" "), y.toUpperCase().split(" "));
}

/** LCC 를 표준 모양으로: 'bt303.2.b36 2006' → 'BT303.2 .B36 2006'. LCC 모양이 아니면 정리만 해서 그대로 */
export function formatLcc(cn: string | null | undefined): string {
  const p = parseLcc(cn ?? "");
  if (!p) return normalizeCallNumber(cn);
  return [`${p.cls}${p.num}`, ...p.rest].join(" ");
}

/** Open Library lc_classifications 중 첫 LCC 를 표준 모양으로 ('BT303.2.B36 2006' → 'BT303.2 .B36 2006') */
export function pickLcc(list: readonly string[] | null | undefined): string {
  const first = (list ?? []).find((s) => parseLcc(s));
  return first ? formatLcc(first) : "";
}
