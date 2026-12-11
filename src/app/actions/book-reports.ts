'use server'
import { trackAction } from '@/lib/analytics/server'

import { createClient } from '@/lib/supabase/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { getCurrentUser } from '@/app/actions/auth'
import { awardJellyForReport } from '@/app/actions/jelly'
import type { ActionResult, BookReport } from '@/types'
import { z } from 'zod'

// 관리자: 전체 독서록 조회 (검색/페이지네이션)
export async function getAllBookReports(params?: {
  query?: string
  page?: number
  pageSize?: number
}) {
  const user = await getCurrentUser()
  if (!user || user.role !== 'admin') return { rows: [], totalCount: 0, page: 1, totalPages: 0 }

  const page = params?.page ?? 1
  const pageSize = params?.pageSize ?? 20
  const kw = params?.query?.trim()

  // 검색: 도서명/저자 또는 작성자 이름/동호수에서 매칭 id 수집
  let matchBookIds: string[] | null = null
  let matchUserIds: string[] | null = null
  if (kw) {
    const [{ data: mb }, { data: mp }] = await Promise.all([
      supabaseAdmin.from('books').select('id').or(`title.ilike.%${kw}%,author.ilike.%${kw}%`),
      supabaseAdmin.from('profiles').select('id').or(`name.ilike.%${kw}%,dong_ho.ilike.%${kw}%`),
    ])
    matchBookIds = (mb ?? []).map((b) => b.id)
    matchUserIds = (mp ?? []).map((p) => p.id)
  }

  let base = supabaseAdmin
    .from('book_reports')
    .select('id, book_id, user_id, rating, review, image_urls, created_at', { count: 'exact' })

  if (kw) {
    const ors: string[] = []
    if (matchBookIds && matchBookIds.length) ors.push(`book_id.in.(${matchBookIds.join(',')})`)
    if (matchUserIds && matchUserIds.length) ors.push(`user_id.in.(${matchUserIds.join(',')})`)
    if (ors.length === 0) return { rows: [], totalCount: 0, page, totalPages: 0 }
    base = base.or(ors.join(','))
  }

  const from = (page - 1) * pageSize
  const { data, count } = await base
    .order('created_at', { ascending: false })
    .range(from, from + pageSize - 1)

  if (!data || data.length === 0) {
    return { rows: [], totalCount: count ?? 0, page, totalPages: Math.ceil((count ?? 0) / pageSize) }
  }

  const bookIds = [...new Set(data.map((r) => r.book_id))]
  const userIds = [...new Set(data.map((r) => r.user_id))]
  const [{ data: books }, { data: profiles }] = await Promise.all([
    supabaseAdmin.from('books').select('id, title, author').in('id', bookIds),
    supabaseAdmin.from('profiles').select('id, name, dong_ho').in('id', userIds),
  ])
  const bookMap = Object.fromEntries((books ?? []).map((b) => [b.id, b]))
  const profileMap = Object.fromEntries((profiles ?? []).map((p) => [p.id, p]))

  const rows = data.map((r) => ({
    id: r.id,
    book_id: r.book_id,
    book_title: bookMap[r.book_id]?.title ?? '알 수 없음',
    book_author: bookMap[r.book_id]?.author ?? '',
    user_name: profileMap[r.user_id]?.name ?? '알 수 없음',
    user_dong_ho: profileMap[r.user_id]?.dong_ho ?? '',
    rating: r.rating as number,
    review: r.review as string,
    image_urls: (r.image_urls ?? []) as string[],
    created_at: r.created_at as string,
  }))

  return { rows, totalCount: count ?? 0, page, totalPages: Math.ceil((count ?? 0) / pageSize) }
}

const MAX_REPORT_IMAGES = 3 // 화면(mypage/returned)의 MAX_REPORT_IMAGES와 맞춘다

// 독서록 사진은 우리 저장소(images 버킷 reports/ 폴더)에 올린 것만 받는다.
// env 값 끝에 / 나 줄바꿈이 붙어 있을 수 있어서 문자열 앞부분이 아니라 호스트·경로로 비교한다.
function isOurReportImage(url: string): boolean {
  try {
    const u = new URL(url)
    const ours = new URL((process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').trim())
    return (
      u.protocol === 'https:' &&
      u.host === ours.host &&
      /^\/storage\/v1\/object\/public\/images\/reports\/[\w-]+\.jpg$/.test(u.pathname) &&
      !u.search
    )
  } catch {
    return false
  }
}

function parseImageUrls(raw: FormDataEntryValue | null): string[] | null {
  if (raw === null || raw === '') return []
  try {
    const arr = JSON.parse(String(raw))
    if (!Array.isArray(arr)) return null
    const urls = arr.filter((u): u is string => typeof u === 'string')
    if (urls.length !== arr.length || urls.length > MAX_REPORT_IMAGES) return null
    if (!urls.every(isOurReportImage)) return null
    return urls
  } catch {
    return null
  }
}

// 사진을 올렸으면 글은 안 써도 되고, 사진이 없으면 10자 이상 써야 한다
const createReportSchema = z
  .object({
    book_id: z.string().uuid(),
    rating: z.coerce.number().int().min(1, '평점은 1~5 사이여야 합니다.').max(5),
    review: z.string().max(2000, '독서록은 2000자 이내여야 합니다.'),
    image_urls: z.array(z.string()).max(MAX_REPORT_IMAGES),
  })
  .refine((d) => d.image_urls.length > 0 || d.review.trim().length >= 10, {
    message: '독서록은 10자 이상 쓰거나 사진을 올려주세요.',
  })

const updateReportSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5).optional(),
  review: z.string().min(10).max(2000).optional(),
})

export async function getBookReports(bookId: string) {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('book_reports')
    .select('id, rating, review, created_at, profiles!book_reports_user_id_fkey(name, dong_ho)')
    .eq('book_id', bookId)
    .order('created_at', { ascending: false })

  if (error) return { reports: [], avg_rating: null, total_count: 0 }

  const reports = data ?? []
  const total_count = reports.length
  const avg_rating =
    total_count > 0
      ? Math.round((reports.reduce((sum, r) => sum + r.rating, 0) / total_count) * 10) / 10
      : null

  return {
    reports: reports.map((r) => ({
      id: r.id,
      user: r.profiles as { name: string; dong_ho: string },
      rating: r.rating,
      review: r.review,
      created_at: r.created_at,
    })),
    avg_rating,
    total_count,
  }
}

export async function getMyBookReports() {
  const user = await getCurrentUser()
  if (!user) return []

  const supabase = await createClient()

  const { data } = await supabase
    .from('book_reports')
    .select('id, book_id, review, rating, image_urls, created_at, books!book_reports_book_id_fkey(title, cover_image)')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })

  if (!data) return []

  return data.map((r) => {
    const book = r.books as { title: string; cover_image: string | null }
    return {
      id: r.id,
      book_id: r.book_id,
      book_title: book.title,
      book_cover_image: book.cover_image,
      review: r.review,
      rating: r.rating,
      image_urls: r.image_urls ?? [],
      created_at: r.created_at,
    }
  })
}

export async function createBookReport(...args: Parameters<typeof createBookReportRun>) {
  return trackAction('book_report_created', {}, createBookReportRun(...args))
}

async function createBookReportRun(formData: FormData): Promise<ActionResult<BookReport>> {
  const user = await getCurrentUser()
  if (!user) {
    return { success: false, error: '로그인이 필요합니다.' }
  }

  const imageUrls = parseImageUrls(formData.get('image_urls'))
  if (imageUrls === null) {
    return { success: false, error: '사진 정보가 올바르지 않습니다. 사진을 다시 올려주세요.' }
  }

  const raw = {
    book_id: formData.get('book_id'),
    rating: formData.get('rating'),
    review: formData.get('review') ?? '',
    image_urls: imageUrls,
  }

  const parsed = createReportSchema.safeParse(raw)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0].message }
  }

  const { book_id, rating, review, image_urls } = parsed.data
  const supabase = await createClient()

  // 반납 이력 확인
  const { data: returnedRental } = await supabase
    .from('rentals')
    .select('id')
    .eq('book_id', book_id)
    .eq('user_id', user.id)
    .not('returned_at', 'is', null)
    .limit(1)
    .single()

  if (!returnedRental) {
    return { success: false, error: '해당 도서를 반납한 이력이 없습니다.' }
  }

  const { data, error } = await supabase
    .from('book_reports')
    .insert({ book_id, user_id: user.id, rating, review: review.trim(), image_urls })
    .select()
    .single()

  if (error) {
    if (error.code === '23505') {
      return { success: false, error: '이미 독서록을 작성하셨습니다.' }
    }
    return { success: false, error: '독서록 작성에 실패했습니다.' }
  }

  // 젤리 지급 (독서록 작성)
  const { data: bookData } = await supabase.from('books').select('title').eq('id', book_id).single()
  awardJellyForReport(user.id, bookData?.title ?? '', book_id).catch(() => {})

  return { success: true, data }
}

export async function updateBookReport(...args: Parameters<typeof updateBookReportRun>) {
  return trackAction('book_report_updated', {}, updateBookReportRun(...args))
}

async function updateBookReportRun(
  reportId: string,
  formData: FormData
): Promise<ActionResult<BookReport>> {
  const user = await getCurrentUser()
  if (!user) {
    return { success: false, error: '로그인이 필요합니다.' }
  }

  const raw: Record<string, unknown> = {}
  const rating = formData.get('rating')
  const review = formData.get('review')
  if (rating) raw.rating = rating
  if (review) raw.review = review

  const parsed = updateReportSchema.safeParse(raw)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0].message }
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('book_reports')
    .update(parsed.data)
    .eq('id', reportId)
    .eq('user_id', user.id)
    .select()
    .single()

  if (error) {
    return { success: false, error: '독서록 수정에 실패했습니다.' }
  }

  return { success: true, data }
}

export async function deleteBookReport(...args: Parameters<typeof deleteBookReportRun>) {
  return trackAction('book_report_deleted', {}, deleteBookReportRun(...args))
}

async function deleteBookReportRun(reportId: string): Promise<ActionResult> {
  const user = await getCurrentUser()
  if (!user) {
    return { success: false, error: '로그인이 필요합니다.' }
  }

  const supabase = await createClient()

  // RLS가 본인 또는 관리자만 삭제 허용
  const { error } = await supabase
    .from('book_reports')
    .delete()
    .eq('id', reportId)

  if (error) {
    return { success: false, error: '독서록 삭제에 실패했습니다.' }
  }

  return { success: true }
}
