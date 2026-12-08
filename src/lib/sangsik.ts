// 상식이(wordplay.co.kr) 독서퀴즈 연결.
// 책빌리지는 퀴즈가 있는지(books.sangsik_isbn·sangsik_quiz_count)만 저장하고, 문제는 상식이 사이트에서 새 탭으로 푼다(링크만, iframe 없음).
// 서버 액션·클라이언트 화면 양쪽에서 import 하므로 "use server"/"use client" 를 두지 않는다.
// 화면에서는 components/sangsik-quiz.tsx 의 useSangsikQuiz() 로 켜짐 여부·주소를 얻는다(키오스크에서는 꺼짐).

import { normalizeSiteType } from "@/lib/site-mode";

const QUIZ_BASE = "https://wordplay.co.kr/quiz/";
// 포트 5002 필수. /books/info 는 조회수를 기록하므로 쓰지 않는다.
const CHECK_BASE = "https://api.wordplay.co.kr:5002/api/v0/quiz/book_quiz/";
const FROM_PREFIX = "bookvillage:";
const FROM_MAX = 40;
const CHECK_TIMEOUT_MS = 3000;
/** 초당 5건 이하 */
const CHECK_GAP_MS = 220;

/**
 * 상식이 독서퀴즈를 보여 줄 사이트 유형인지.
 * 한국 책을 빌려주는 도서관(아파트·학교·마을)만 켠다.
 * 유치원(키오스크·QR 카드라 바깥 사이트로 나가면 곤란)·학원(영어 원서)·가정은 끈다.
 */
export function isSangsikQuizEnabled(siteType: string | null | undefined): boolean {
  switch (normalizeSiteType(siteType)) {
    case "apartment":
    case "school":
    case "village":
      return true;
    default:
      return false;
  }
}

/**
 * 사이트 주소(또는 호스트)에서 from 꼬리표에 넣을 사이트 이름을 만든다. 호스트 첫 마디.
 * 예) https://h2books.vercel.app → "h2books", bookvillage-dev.vercel.app:443 → "bookvillage-dev"
 * 소문자·숫자·`_:.-` 만 남기고 "bookvillage:" 를 합쳐 40자 이내로 자른다. 알 수 없으면 "".
 */
export function sangsikSiteTag(hostOrUrl: string | null | undefined): string {
  let host = (hostOrUrl ?? "").trim().toLowerCase();
  if (!host) return "";
  host = host.replace(/^[a-z][a-z0-9+.-]*:\/\//, "").split(/[/?#]/)[0].replace(/:\d+$/, "");
  const first = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ? host : host.split(".")[0];
  return first.replace(/[^a-z0-9_:.-]/g, "").slice(0, FROM_MAX - FROM_PREFIX.length);
}

/**
 * 이 사이트의 꼬리표. 사이트 주소 env(NEXT_PUBLIC_APP_URL)가 있으면 그것, 없거나 로컬 주소면 넘겨받은 요청 호스트.
 */
export function resolveSangsikSiteTag(requestHost?: string | null): string {
  const fromEnv = sangsikSiteTag(process.env.NEXT_PUBLIC_APP_URL);
  if (fromEnv && fromEnv !== "localhost" && !/^\d{1,3}(\.\d{1,3}){3}$/.test(fromEnv)) return fromEnv;
  return sangsikSiteTag(requestHost) || fromEnv;
}

/** 퀴즈 풀러 가는 주소. https://wordplay.co.kr/quiz/{isbn}?from=bookvillage:{siteTag} */
export function sangsikQuizUrl(isbn: string, siteTag: string): string {
  const tag = (siteTag ?? "").toLowerCase().replace(/[^a-z0-9_:.-]/g, "");
  const from = (tag ? `${FROM_PREFIX}${tag}` : FROM_PREFIX.slice(0, -1)).slice(0, FROM_MAX);
  return `${QUIZ_BASE}${encodeURIComponent(isbn)}?from=${from}`;
}

/**
 * books.isbn 값에서 ISBN-13 을 꺼낸다.
 * 카카오 조회로 등록한 책은 "ISBN10 ISBN13"(예: "8955478933 9788955478938") 꼴이고, 하이픈이 섞여 있을 수 있다.
 * ISBN-13 이 없고 ISBN-10 만 있으면 978 을 붙여 바꾼다. 없으면 null.
 */
export function extractIsbn13(raw: string | null | undefined): string | null {
  const tokens = (raw ?? "").replace(/-/g, "").split(/[^0-9Xx]+/).filter(Boolean);
  const isbn13 = tokens.find((t) => /^97[89]\d{10}$/.test(t));
  if (isbn13) return isbn13;
  const isbn10 = tokens.find((t) => /^\d{9}[\dXx]$/.test(t));
  if (!isbn10) return null;
  const body = `978${isbn10.slice(0, 9)}`;
  const sum = [...body].reduce((acc, ch, i) => acc + Number(ch) * (i % 2 === 0 ? 1 : 3), 0);
  return `${body}${(10 - (sum % 10)) % 10}`;
}

export type SangsikQuizInfo = { isbn: string; count: number };

let lastCheckAt = 0;
/** 호출 사이를 띄워 초당 5건 이하로 맞춘다 (같은 서버 인스턴스 안에서) */
async function waitForSlot(): Promise<void> {
  const now = Date.now();
  const at = Math.max(now, lastCheckAt + CHECK_GAP_MS);
  lastCheckAt = at;
  if (at > now) await new Promise((resolve) => setTimeout(resolve, at - now));
}

/**
 * 서버 전용: 이 ISBN 에 상식이 독서퀴즈가 있는지 확인한다. (화면에서 책마다 부르지 않는다)
 * - 200 이고 questionCount > 0 → { isbn, count }
 * - 404(없는 책)·403(내린 책)·문제 0개 → null
 * - 네트워크 오류·시간 초과(3초)·그 밖의 응답 → 'error' (저장된 값을 바꾸지 말 것)
 */
export async function checkSangsikQuiz(isbn: string): Promise<SangsikQuizInfo | null | "error"> {
  const isbn13 = extractIsbn13(isbn);
  if (!isbn13) return null;
  try {
    await waitForSlot();
    const res = await fetch(`${CHECK_BASE}${isbn13}`, {
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
      cache: "no-store",
      headers: { accept: "application/json" },
    });
    if (res.status === 404 || res.status === 403) return null;
    if (res.status !== 200) return "error";
    const body = (await res.json()) as { book?: { isbn?: unknown }; questionCount?: unknown };
    const count = Number(body?.questionCount);
    if (!Number.isFinite(count)) return "error";
    if (count <= 0) return null;
    const found = typeof body.book?.isbn === "string" && /^97[89]\d{10}$/.test(body.book.isbn) ? body.book.isbn : isbn13;
    return { isbn: found, count: Math.floor(count) };
  } catch {
    return "error";
  }
}
