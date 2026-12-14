export interface KakaoBookResult {
  title: string
  authors: string[]
  publisher: string
  thumbnail: string
  isbn: string
  contents: string
  translators: string[]
  datetime: string
  price: number
  sale_price: number
  category: string
  url: string
  status: string
}

interface KakaoBookSearchResponse {
  documents: {
    title: string
    authors: string[]
    publisher: string
    thumbnail: string
    isbn: string
    contents: string
    translators: string[]
    datetime: string
    price: number
    sale_price: number
    category: string
    url: string
    status: string
  }[]
  meta: {
    total_count: number
    pageable_count: number
    is_end: boolean
  }
}

type KakaoDoc = KakaoBookSearchResponse['documents'][number]

/** 카카오 isbn 은 "ISBN10 ISBN13" 형태. 10자리가 비면 " 9781407117294" 처럼 앞에 공백이 붙어 와서 다듬는다 */
function cleanKakaoIsbn(isbn: string | null | undefined): string {
  return String(isbn ?? '').trim().replace(/\s+/g, ' ')
}

/** 얼마나 채워진 자료인지 (지은이·출판사·표지·제목) */
function completeness(doc: KakaoDoc): number {
  return (
    (doc.authors?.some((a) => a.trim()) ? 1 : 0) +
    (doc.publisher?.trim() ? 1 : 0) +
    (doc.thumbnail?.trim() ? 1 : 0) +
    (doc.title?.trim() ? 1 : 0)
  )
}

/**
 * ISBN 조회 결과가 여러 건이면 가장 많이 채워진 자료를 고른다(같으면 카카오 순서).
 * 원서는 지은이·출판사가 빈 자료가 먼저 오는 일이 있다(예: Stick Man 9781407117294, 12-14 데모에서 발견).
 */
function pickBestDoc(docs: KakaoDoc[]): KakaoDoc {
  let best = docs[0]
  for (const doc of docs.slice(1)) {
    if (completeness(doc) > completeness(best)) best = doc
  }
  return best
}

function mapDoc(doc: KakaoDoc): KakaoBookResult {
  return {
    title: doc.title,
    authors: doc.authors,
    publisher: doc.publisher,
    thumbnail: doc.thumbnail,
    isbn: cleanKakaoIsbn(doc.isbn),
    contents: doc.contents,
    translators: doc.translators,
    datetime: doc.datetime,
    price: doc.price,
    sale_price: doc.sale_price,
    category: doc.category,
    url: doc.url,
    status: doc.status,
  }
}

// 도서명(제목)으로 검색 → 여러 결과 반환
export async function searchBooksByTitle(title: string): Promise<KakaoBookResult[]> {
  const apiKey = process.env.KAKAO_REST_API_KEY
  if (!apiKey) {
    throw new Error('KAKAO_REST_API_KEY 환경변수가 설정되지 않았습니다.')
  }

  const res = await fetch(
    `https://dapi.kakao.com/v3/search/book?query=${encodeURIComponent(title)}&target=title&size=20`,
    {
      headers: { Authorization: `KakaoAK ${apiKey}` },
      next: { revalidate: 3600 },
    }
  )

  if (!res.ok) {
    throw new Error(`카카오 API 오류: ${res.status}`)
  }

  const data: KakaoBookSearchResponse = await res.json()
  return data.documents.map(mapDoc)
}

/**
 * ISBN 으로 책 1권 찾기.
 * options.timeoutMs: 주면 그 시간 안에 응답이 없을 때 오류를 던진다(학원 일괄 등록에서만 씀).
 * 주지 않으면 예전과 똑같이 시간 제한 없이 부른다(fetch 옵션도 같음).
 */
export async function searchBookByISBN(isbn: string, options?: { timeoutMs?: number }): Promise<KakaoBookResult | null> {
  const apiKey = process.env.KAKAO_REST_API_KEY
  if (!apiKey) {
    throw new Error('KAKAO_REST_API_KEY 환경변수가 설정되지 않았습니다.')
  }

  const timeoutMs = options?.timeoutMs
  const res = await fetch(
    `https://dapi.kakao.com/v3/search/book?query=${encodeURIComponent(isbn)}&target=isbn`,
    {
      headers: { Authorization: `KakaoAK ${apiKey}` },
      next: { revalidate: 86400 },
      ...(timeoutMs && timeoutMs > 0 ? { signal: AbortSignal.timeout(timeoutMs) } : {}),
    }
  )

  if (!res.ok) {
    throw new Error(`카카오 API 오류: ${res.status}`)
  }

  const data: KakaoBookSearchResponse = await res.json()

  if (data.documents.length === 0) {
    return null
  }

  return mapDoc(pickBestDoc(data.documents))
}
