'use server'
import { trackAction } from '@/lib/analytics/server'

import { after } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { createBookSchema, updateBookSchema, readArFields, readCallNumber } from '@/lib/validations/books'
import { AR_INTERESTS } from '@/lib/ar'
import { callNumberScheme, compareCallNumbers, type CallNumberScheme } from '@/lib/call-number'
import { getCurrentUser } from '@/app/actions/auth'
import { allowsLostDelete } from '@/lib/site-mode'
import { checkSangsikQuiz, extractIsbn13, isSangsikQuizEnabled } from '@/lib/sangsik'
import type { ActionResult } from '@/types'
import type { Book } from '@/types'

interface BookListParams {
  q?: string
  available?: boolean
  page?: number
  limit?: number
  sort?: 'recent' | 'title_asc' | 'title_desc' | 'ar_asc' | 'ar_desc' | 'call_number'
  /**
   * 청구기호를 켠 사이트(call_number_scheme)의 화면만 보낸다: 검색어가 청구기호에도 걸리고, sort 'call_number' 로 서가 순서 정렬.
   * 안 보내면 쿼리는 기존과 같다 (call_number 칸이 없는 DB 에서도 안전).
   */
  callNumber?: CallNumberScheme
  // ── 아래는 AR(ar_enabled) 화면에서만 보낸다. 지정하지 않으면 쿼리는 기존과 같다. ──
  /** AR 레벨 하한(포함) */
  arMin?: number
  /** AR 레벨 상한(포함) */
  arMax?: number
  /** AR Interest (LG/MG/MG+/UG) */
  arInterest?: string
  /** true: AR 레벨 있는 책만 */
  hasAr?: boolean
  /** true: 검색어를 띄어쓰기 단위 단어로 찾는다(영어 원서용). 기본은 기존 느슨한 글자 매칭 */
  wordSearch?: boolean
}

export async function getBooks(params: BookListParams = {}) {
  const { q, available, page = 1, limit = 20, arMin, arMax, arInterest, hasAr, wordSearch, callNumber } = params
  // 청구기호순은 청구기호를 켠 화면만. 아니면 가나다순으로 (call_number 칸을 읽지 않게)
  const sort = params.sort === 'call_number' && !callNumber ? 'title_asc' : (params.sort ?? 'recent')
  const supabase = await createClient()

  // 공통 필터 적용 함수
  type Filterable<T> = {
    or: (f: string) => T
    eq: (c: string, v: unknown) => T
    gte: (c: string, v: unknown) => T
    lte: (c: string, v: unknown) => T
    not: (c: string, op: string, v: unknown) => T
  }
  const applyFilters = <T extends Filterable<T>>(query: T): T => {
    let x = query
    if (q) {
      const terms = q.trim().split(/\s+/).filter(Boolean)
      const esc = (s: string) => s.replace(/[%_,]/g, "")
      if (wordSearch === true) {
        // 단어 단위: 각 단어가 제목 또는 저자에 들어 있는 책 (예: "magic tree" → magic 과 tree 둘 다)
        for (const term of terms) {
          const w = term.replace(/[%_,()]/g, "")
          if (!w) continue
          x = x.or(`title.ilike.%${w}%,author.ilike.%${w}%${callNumber ? `,call_number.ilike.%${w}%` : ''}`)
        }
      } else {
        for (const term of terms) {
          const loose = esc(term).split("").join("%")
          // 청구기호: 'BT303' · '.B36' 처럼 일부만 넣어도 찾는다 (괄호는 PostgREST or 구문을 깨므로 뺀다)
          const cn = callNumber ? `,call_number.ilike.%${term.replace(/[%_,()]/g, "")}%` : ''
          x = x.or(`title.ilike.%${loose}%,author.ilike.%${term}%${cn}`)
        }
      }
    }
    if (available !== undefined) x = x.eq('is_available', available)
    if (hasAr === true) x = x.not('ar_level', 'is', null)
    if (typeof arMin === 'number' && Number.isFinite(arMin)) x = x.gte('ar_level', arMin)
    if (typeof arMax === 'number' && Number.isFinite(arMax)) x = x.lte('ar_level', arMax)
    if (arInterest && (AR_INTERESTS as readonly string[]).includes(arInterest)) x = x.eq('ar_interest', arInterest)
    return x
  }

  // 가나다순/역순: 자연 정렬(전천당 1,2,3...10)을 위해 전체를 받아 JS로 정렬 후 페이지 슬라이스
  if (sort === 'title_asc' || sort === 'title_desc') {
    let base = supabase.from('books').select('*', { count: 'exact' }).eq('is_deleted', false)
    base = applyFilters(base as never) as never
    const { data, count, error } = await base.limit(2000)
    if (error) return { books: [], totalCount: 0, currentPage: page, totalPages: 0 }
    const collator = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' })
    const sorted = (data ?? []).sort((a: { title: string }, b: { title: string }) => {
      const cmp = collator.compare(a.title || '', b.title || '')
      return sort === 'title_asc' ? cmp : -cmp
    })
    const totalCount = count ?? sorted.length
    const offset = (page - 1) * limit
    return {
      books: sorted.slice(offset, offset + limit),
      totalCount,
      currentPage: page,
      totalPages: Math.ceil(totalCount / limit),
    }
  }

  // 청구기호순(서가 순서): LCC 는 글자 정렬과 달라(BS397 < BS2397) 전체를 받아 JS 로 정렬. 청구기호 없는 책은 뒤로
  if (sort === 'call_number') {
    let base = supabase.from('books').select('*', { count: 'exact' }).eq('is_deleted', false)
    base = applyFilters(base as never) as never
    const { data, count, error } = await base.limit(5000)
    if (error) return { books: [], totalCount: 0, currentPage: page, totalPages: 0 }
    const collator = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' })
    const sorted = (data ?? []).sort(
      (a: Book, b: Book) =>
        compareCallNumbers(a.call_number, b.call_number, callNumber ?? null) || collator.compare(a.title || '', b.title || '')
    )
    const totalCount = count ?? sorted.length
    const offset = (page - 1) * limit
    return {
      books: sorted.slice(offset, offset + limit),
      totalCount,
      currentPage: page,
      totalPages: Math.ceil(totalCount / limit),
    }
  }

  const offset = (page - 1) * limit

  // AR 레벨순: DB 정렬(레벨 없는 책은 뒤로) + 페이지네이션. ar 화면에서만 보내는 정렬값
  if (sort === 'ar_asc' || sort === 'ar_desc') {
    let arQuery = supabase
      .from('books')
      .select('*', { count: 'exact' })
      .eq('is_deleted', false)
      .order('ar_level', { ascending: sort === 'ar_asc', nullsFirst: false })
      .order('title', { ascending: true })
      .range(offset, offset + limit - 1)
    arQuery = applyFilters(arQuery as never) as never
    const { data, count, error } = await arQuery
    if (error) return { books: [], totalCount: 0, currentPage: page, totalPages: 0 }
    const totalCount = count ?? 0
    return {
      books: data ?? [],
      totalCount,
      currentPage: page,
      totalPages: Math.ceil(totalCount / limit),
    }
  }

  // 최신순: DB 정렬 + 페이지네이션
  let query = supabase
    .from('books')
    .select('*', { count: 'exact' })
    .eq('is_deleted', false)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1)
  query = applyFilters(query as never) as never

  const { data: books, count, error } = await query

  if (error) {
    return { books: [], totalCount: 0, currentPage: page, totalPages: 0 }
  }

  const totalCount = count ?? 0
  return {
    books: books ?? [],
    totalCount,
    currentPage: page,
    totalPages: Math.ceil(totalCount / limit),
  }
}

export async function getBookById(bookId: string) {
  const supabase = await createClient()

  const { data: book, error } = await supabase
    .from('books')
    .select('*')
    .eq('id', bookId)
    .eq('is_deleted', false)
    .single()

  if (error || !book) return null

  const { data: ratings } = await supabase
    .from('book_ratings')
    .select('avg_rating, review_count')
    .eq('book_id', bookId)
    .single()

  // 등록자 이름 조회
  let createdByName: string | null = null
  const createdById = (book as { created_by?: string | null }).created_by
  if (createdById) {
    const { data: creator } = await supabaseAdmin
      .from('profiles')
      .select('name')
      .eq('id', createdById)
      .maybeSingle()
    createdByName = (creator as { name: string } | null)?.name ?? null
  }

  return {
    ...(book as NonNullable<typeof book>),
    avg_rating: (ratings as { avg_rating: number; review_count: number } | null)?.avg_rating ?? null,
    review_count: (ratings as { avg_rating: number; review_count: number } | null)?.review_count ?? 0,
    created_by_name: createdByName,
  }
}

export async function checkBarcodeExists(barcode: string): Promise<{ exists: boolean; book?: Book }> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('books')
    .select('*')
    .eq('barcode', barcode)
    .eq('is_deleted', false)
    .single()

  return { exists: !!data, book: data as Book | undefined }
}

/**
 * 책 등록·ISBN 수정 뒤: 상식이 독서퀴즈가 있는지 확인해 sangsik_* 칸을 채운다.
 * 응답을 보낸 뒤(after)에 돌리므로 등록 속도·성공 여부와 무관하다. 실패는 모두 무시한다.
 * 독서퀴즈를 켜는 사이트 유형(아파트·학교·마을)에서만 부른다. 그 밖의 사이트는 아무 일도 하지 않는다.
 */
function scheduleSangsikCheck(bookId: string, rawIsbn: string | null | undefined) {
  if (!extractIsbn13(rawIsbn)) return
  try {
    after(async () => {
      try {
        const { data: siteType } = await supabaseAdmin
          .from('library_settings')
          .select('value')
          .eq('key', 'site_type')
          .maybeSingle()
        if (!isSangsikQuizEnabled(siteType?.value)) return

        // 같은 ISBN 의 다른 권에 이미 값이 있으면 그대로 따른다 (다른 판본으로 연결된 책 포함)
        const { data: sibling } = await supabaseAdmin
          .from('books')
          .select('sangsik_isbn, sangsik_quiz_count')
          .eq('isbn', rawIsbn ?? '')
          .neq('id', bookId)
          .not('sangsik_isbn', 'is', null)
          .limit(1)
          .maybeSingle()

        let values: { sangsik_isbn: string | null; sangsik_quiz_count: number | null }
        if (sibling?.sangsik_isbn) {
          values = { sangsik_isbn: sibling.sangsik_isbn, sangsik_quiz_count: sibling.sangsik_quiz_count }
        } else {
          const found = await checkSangsikQuiz(rawIsbn ?? '')
          if (found === 'error') return
          values = { sangsik_isbn: found?.isbn ?? null, sangsik_quiz_count: found?.count ?? null }
        }
        await supabaseAdmin
          .from('books')
          .update({ ...values, sangsik_checked_at: new Date().toISOString() })
          .eq('id', bookId)
      } catch {
        // 상식이 확인 실패는 책 등록과 무관
      }
    })
  } catch {
    // after 를 못 쓰는 환경이면 건너뛴다 (주기 갱신 스크립트가 채운다)
  }
}

export async function createBook(...args: Parameters<typeof createBookRun>) {
  return trackAction('book_added', {}, createBookRun(...args))
}

async function createBookRun(formData: FormData): Promise<ActionResult<Book>> {
  const user = await getCurrentUser()
  if (!user || user.role !== 'admin') {
    return { success: false, error: '권한이 없습니다.' }
  }

  const raw = {
    barcode: formData.get('barcode'),
    title: formData.get('title'),
    author: formData.get('author') || undefined,
    publisher: formData.get('publisher') || undefined,
    cover_image: formData.get('cover_image') || undefined,
    description: formData.get('description') || undefined,
    location_group: formData.get('location_group') || undefined,
    location_detail: formData.get('location_detail') || undefined,
    isbn: formData.get('isbn') || undefined,
    translators: formData.get('translators') || undefined,
    published_at: formData.get('published_at') || undefined,
    price: formData.get('price') || undefined,
    sale_price: formData.get('sale_price') || undefined,
    category: formData.get('category') || undefined,
    kakao_url: formData.get('kakao_url') || undefined,
    sale_status: formData.get('sale_status') || undefined,
    rental_days: formData.get('rental_days') ? Number(formData.get('rental_days')) : null,
    // AR 칸: 화면이 보낸 키만 들어간다 (ar_enabled가 꺼진 사이트는 안 보내므로 기존과 같음)
    ...readArFields(formData),
    // 청구기호: 마찬가지로 call_number_scheme 을 켠 사이트의 화면만 보낸다
    ...readCallNumber(formData),
  }

  const parsed = createBookSchema.safeParse(raw)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0].message }
  }

  // Check if soft-deleted book with same barcode exists → restore it
  const { data: deletedBook } = await supabaseAdmin
    .from('books')
    .select('id')
    .eq('barcode', parsed.data.barcode)
    .eq('is_deleted', true)
    .maybeSingle()

  if (deletedBook) {
    const { data, error } = await supabaseAdmin
      .from('books')
      .update({ ...parsed.data, is_deleted: false, is_available: true, created_by: user.id })
      .eq('id', deletedBook.id)
      .select()
      .single()

    if (error) {
      return { success: false, error: '도서 복원에 실패했습니다.' }
    }
    scheduleSangsikCheck(data.id, data.isbn)
    return { success: true, data }
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('books')
    .insert({ ...parsed.data, created_by: user.id })
    .select()
    .single()

  if (error) {
    if (error.code === '23505') {
      return { success: false, error: '이미 등록된 바코드입니다.' }
    }
    return { success: false, error: '도서 등록에 실패했습니다.' }
  }

  scheduleSangsikCheck(data.id, data.isbn)
  return { success: true, data }
}

export async function updateBook(...args: Parameters<typeof updateBookRun>) {
  return trackAction('book_updated', {}, updateBookRun(...args))
}

async function updateBookRun(bookId: string, formData: FormData): Promise<ActionResult<Book>> {
  const user = await getCurrentUser()
  if (!user || user.role !== 'admin') {
    return { success: false, error: '권한이 없습니다.' }
  }

  const raw: Record<string, unknown> = {}
  for (const key of ['title', 'author', 'publisher', 'cover_image', 'description', 'location_group', 'location_detail']) {
    const val = formData.get(key)
    if (val !== null && val !== '') raw[key] = val
  }
  // cover_image는 빈 문자열(삭제)도 허용
  if (formData.has('cover_image')) {
    raw['cover_image'] = formData.get('cover_image') || ''
  }
  // AR 칸·청구기호: 넘어온 키만 반영 (빈 값 = 지우기). 안 보내면 기존과 같은 update 쿼리
  Object.assign(raw, readArFields(formData), readCallNumber(formData))

  const parsed = updateBookSchema.safeParse(raw)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0].message }
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('books')
    .update(parsed.data)
    .eq('id', bookId)
    .select()
    .single()

  if (error) {
    return { success: false, error: '도서 수정에 실패했습니다.' }
  }

  // ISBN 을 고친 경우에만 독서퀴즈 연결을 다시 확인한다
  if (typeof parsed.data.isbn === 'string') scheduleSangsikCheck(data.id, data.isbn)
  return { success: true, data }
}

const SELF_BARCODE_PREFIX = 'BV'
const SELF_BARCODE_PAD = 6

export async function generateBarcodes(...args: Parameters<typeof generateBarcodesRun>) {
  return trackAction('barcodes_generated', { count: args[0] }, generateBarcodesRun(...args))
}

async function generateBarcodesRun(
  count: number
): Promise<ActionResult<{ codes: string[] }>> {
  const user = await getCurrentUser()
  if (!user || user.role !== 'admin') {
    return { success: false, error: '권한이 없습니다.' }
  }

  const n = Math.min(Math.max(Math.floor(count) || 0, 1), 1000)
  const supabase = await createClient()

  // 기존 자체 바코드(BV...) 중 최대 일련번호 조회 (소프트삭제 포함 — 충돌 방지)
  const { data } = await supabase
    .from('books')
    .select('barcode')
    .like('barcode', `${SELF_BARCODE_PREFIX}%`)

  let maxNum = 0
  for (const row of data ?? []) {
    const m = String(row.barcode).match(
      new RegExp(`^${SELF_BARCODE_PREFIX}(\\d+)$`)
    )
    if (m) {
      const num = parseInt(m[1], 10)
      if (num > maxNum) maxNum = num
    }
  }

  const codes: string[] = []
  for (let i = 1; i <= n; i++) {
    codes.push(
      `${SELF_BARCODE_PREFIX}${String(maxNum + i).padStart(SELF_BARCODE_PAD, '0')}`
    )
  }

  return { success: true, data: { codes } }
}

export async function updateBooksLocation(...args: Parameters<typeof updateBooksLocationRun>) {
  return trackAction('books_location_updated', {}, updateBooksLocationRun(...args))
}

async function updateBooksLocationRun(
  bookIds: string[],
  locationGroup: string,
  locationDetail: string
): Promise<ActionResult<{ count: number }>> {
  const user = await getCurrentUser()
  if (!user || user.role !== 'admin') {
    return { success: false, error: '권한이 없습니다.' }
  }

  if (!bookIds || bookIds.length === 0) {
    return { success: false, error: '선택된 도서가 없습니다.' }
  }
  if (!locationGroup.trim()) {
    return { success: false, error: '서가 위치를 선택해주세요.' }
  }

  const supabase = await createClient()
  const { error, count } = await supabase
    .from('books')
    .update(
      {
        location_group: locationGroup.trim(),
        location_detail: locationDetail.trim(),
      },
      { count: 'exact' }
    )
    .in('id', bookIds)

  if (error) {
    return { success: false, error: '서가 위치 일괄 수정에 실패했습니다.' }
  }

  return { success: true, data: { count: count ?? bookIds.length } }
}

export async function getBookDeletions(page = 1, limit = 20) {
  const supabase = await createClient()
  const offset = (page - 1) * limit

  const { data, count, error } = await supabase
    .from('book_deletions')
    .select('*, profiles:deleted_by(name)', { count: 'exact' })
    .order('deleted_at', { ascending: false })
    .range(offset, offset + limit - 1)

  if (error) return { deletions: [], totalCount: 0 }

  return {
    deletions: (data ?? []) as (typeof data extends (infer T)[] | null ? T & { profiles: { name: string } | null } : never)[],
    totalCount: count ?? 0,
  }
}

export async function getBookRentalCount(bookId: string): Promise<{ total: number; active: number }> {
  const supabase = await createClient()
  const { count: total } = await supabase
    .from('rentals')
    .select('id', { count: 'exact', head: true })
    .eq('book_id', bookId)

  const { count: active } = await supabase
    .from('rentals')
    .select('id', { count: 'exact', head: true })
    .eq('book_id', bookId)
    .is('returned_at', null)

  return { total: total ?? 0, active: active ?? 0 }
}

// lost: 대출 중인 책을 분실로 보고 대출을 끝낸 뒤 삭제 (반납 절차 없이, 유치원·학원 모드만 = allowsLostDelete)
export async function deleteBook(...args: Parameters<typeof deleteBookRun>) {
  return trackAction('book_deleted', {}, deleteBookRun(...args))
}

async function deleteBookRun(bookId: string, options?: { lost?: boolean }): Promise<ActionResult> {
  const user = await getCurrentUser()
  if (!user || user.role !== 'admin') {
    return { success: false, error: '권한이 없습니다.' }
  }

  // 현재 대출 중인지 확인
  const { data: activeRental } = await supabaseAdmin
    .from('rentals')
    .select('id')
    .eq('book_id', bookId)
    .is('returned_at', null)
    .limit(1)
    .maybeSingle()

  if (activeRental) {
    const { data: siteType } = await supabaseAdmin
      .from('library_settings')
      .select('value')
      .eq('key', 'site_type')
      .maybeSingle()
    if (!options?.lost || !allowsLostDelete(siteType?.value)) {
      return { success: false, error: '현재 대출 중인 도서는 삭제할 수 없습니다.' }
    }
    const { error: returnError } = await supabaseAdmin
      .from('rentals')
      .update({ returned_at: new Date().toISOString(), returned_by: user.id })
      .eq('id', activeRental.id)
    if (returnError) {
      return { success: false, error: '대출 기록 정리에 실패했습니다.' }
    }
  }

  // Fetch book info for deletion log
  const { data: book } = await supabaseAdmin
    .from('books')
    .select('id, title, barcode, author')
    .eq('id', bookId)
    .single()

  // soft delete
  const { error } = await supabaseAdmin
    .from('books')
    .update({ is_deleted: true })
    .eq('id', bookId)

  if (error) {
    return { success: false, error: '도서 삭제에 실패했습니다.' }
  }

  // Log deletion
  if (book) {
    await supabaseAdmin.from('book_deletions').insert({
      book_id: book.id,
      book_title: book.title,
      book_barcode: book.barcode,
      book_author: book.author,
      deleted_by: user.id,
      ...(activeRental ? { reason: '분실 (대출 중 삭제)' } : {}),
    })
  }

  return { success: true }
}

// 신작 도서 목록 (등록일 기준 + 수동 featured_until)
export async function getNewBooks(limit = 20) {
  const { data: setting } = await supabaseAdmin
    .from('library_settings')
    .select('value')
    .eq('key', 'new_book_days')
    .single()

  const newBookDays = setting ? parseInt(setting.value, 10) || 30 : 30
  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() - newBookDays)
  const cutoffStr = cutoff.toISOString().split('T')[0]
  const today = new Date().toISOString().split('T')[0]

  const { data } = await supabaseAdmin
    .from('books')
    .select('id, barcode, title, author, cover_image, location_group, location_detail, is_available, created_at, featured_until')
    .eq('is_deleted', false)
    .or(`created_at.gte.${cutoffStr},featured_until.gte.${today}`)
    .order('created_at', { ascending: false })
    .limit(limit)

  return data ?? []
}

// 수동 신작 지정 (featured_until 설정)
export async function setBookFeatured(...args: Parameters<typeof setBookFeaturedRun>) {
  return trackAction('book_featured', {}, setBookFeaturedRun(...args))
}

async function setBookFeaturedRun(bookId: string): Promise<ActionResult> {
  const user = await getCurrentUser()
  if (!user || user.role !== 'admin') return { success: false, error: '권한이 없습니다.' }

  const { data: setting } = await supabaseAdmin
    .from('library_settings')
    .select('value')
    .eq('key', 'featured_duration_days')
    .single()

  const durationDays = setting ? parseInt(setting.value, 10) || 14 : 14
  const until = new Date()
  until.setDate(until.getDate() + durationDays)
  const untilStr = until.toISOString().split('T')[0]

  const { error } = await supabaseAdmin
    .from('books')
    .update({ featured_until: untilStr })
    .eq('id', bookId)

  if (error) return { success: false, error: '신작 지정에 실패했습니다.' }
  return { success: true }
}

// 수동 신작 해제
export async function unsetBookFeatured(bookId: string): Promise<ActionResult> {
  const user = await getCurrentUser()
  if (!user || user.role !== 'admin') return { success: false, error: '권한이 없습니다.' }

  const { error } = await supabaseAdmin
    .from('books')
    .update({ featured_until: null })
    .eq('id', bookId)

  if (error) return { success: false, error: '신작 해제에 실패했습니다.' }
  return { success: true }
}

// ── 청구기호 라벨 인쇄 (관리 → 청구기호를 켠 사이트) ──

export type CallLabelBook = {
  id: string
  title: string
  author: string
  barcode: string
  call_number: string | null
  location_group: string
}

/**
 * 청구기호 라벨로 찍을 책. 책장·최근 등록 기간·청구기호 있는 책만으로 고르고, 서가 순서(청구기호순 → 제목)로 돌려준다.
 * 정렬한 뒤 앞 3,000권까지만 (넘으면 truncated).
 */
export async function getBooksForCallLabels(params: {
  shelf?: string
  sinceDays?: number
  onlyWithCallNumber?: boolean
}): Promise<ActionResult<{ books: CallLabelBook[]; truncated: boolean; scheme: CallNumberScheme }>> {
  const user = await getCurrentUser()
  if (!user || user.role !== 'admin') return { success: false, error: '권한이 없습니다.' }

  const { data: setting } = await supabaseAdmin
    .from('library_settings')
    .select('value')
    .eq('key', 'call_number_scheme')
    .maybeSingle()
  const scheme = callNumberScheme(setting?.value)
  if (!scheme) return { success: false, error: '청구기호를 켜지 않았습니다. 관리 → 청구기호에서 분류 방식을 골라 주세요.' }

  const MAX = 3000
  const PAGE = 1000
  const shelf = typeof params?.shelf === 'string' && params.shelf.trim() ? params.shelf.trim() : undefined
  const days = typeof params?.sinceDays === 'number' && params.sinceDays > 0 ? Math.min(params.sinceDays, 3650) : undefined
  // 'N일 이내' = 한국 시간 오늘 0시에서 N-1일 전 0시 이후. 1 = 오늘 등록한 책
  const KST = 9 * 3600000
  const todayStart = Math.floor((Date.now() + KST) / 86400000) * 86400000 - KST
  const since = days ? new Date(todayStart - (days - 1) * 86400000).toISOString() : undefined

  // 정렬은 전체를 받은 뒤에 한다 (먼저 자르면 청구기호 있는 책이 무작위로 빠진다). 안전 상한 20,000권
  const books: CallLabelBook[] = []
  for (let from = 0; from < 20000; from += PAGE) {
    let q = supabaseAdmin
      .from('books')
      .select('id, title, author, barcode, call_number, location_group')
      .eq('is_deleted', false)
    if (shelf) q = q.eq('location_group', shelf)
    if (since) q = q.gte('created_at', since)
    if (params?.onlyWithCallNumber) q = q.not('call_number', 'is', null).neq('call_number', '')
    const { data, error } = await q.order('id').range(from, from + PAGE - 1)
    if (error) return { success: false, error: '책 목록을 불러오지 못했습니다.' }
    books.push(...((data ?? []) as CallLabelBook[]))
    if (!data || data.length < PAGE) break
  }

  const collator = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' })
  books.sort((a, b) => compareCallNumbers(a.call_number, b.call_number, scheme) || collator.compare(a.title || '', b.title || ''))
  return { success: true, data: { books: books.slice(0, MAX), truncated: books.length > MAX, scheme } }
}
