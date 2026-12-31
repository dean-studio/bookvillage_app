'use server'
import { trackAction } from '@/lib/analytics/server'

import { supabaseAdmin } from '@/lib/supabase/admin'
import { normalizeBookBarcode } from '@/lib/utils'
import { getKSTDateString } from '@/lib/date'
import { getCurrentUser } from './auth'
import type { ActionResult } from '@/types'

// 관리자 '책 위치 찾기': 바코드를 찍으면 그 책이 어느 책장에 있는지(+ 대출 중이면 누가 언제까지) 보여 준다

async function requireAdmin() {
  const user = await getCurrentUser()
  return !!user && user.role === 'admin' && user.admin_status === 'approved'
}

export type LocateShelf = {
  id: string
  name: string
  position_x: number
  position_y: number
  width: number
  height: number
  color: string
  type: 'shelf' | 'label'
  font_size: number
  font_bold: boolean
}

// 배치도 그리기용 책장·글씨 칸
export async function getLocateShelves(): Promise<LocateShelf[]> {
  if (!(await requireAdmin())) return []
  const { data } = await supabaseAdmin
    .from('shelves')
    .select('id, name, position_x, position_y, width, height, color, type, font_size, font_bold')
  return (data ?? []) as LocateShelf[]
}

export type LocatedBook = {
  id: string
  title: string
  author: string
  cover_image: string | null
  barcode: string
  location_group: string
  location_detail: string
  call_number: string | null
  is_available: boolean
  /** 대출 중이면 빌린 사람과 반납 예정일 */
  rental: { name: string; dong_ho: string; due_date: string; overdue_days: number } | null
}

export type LocateResult = {
  /** barcode: 책 바코드로 찾음 · isbn: 표지 ISBN 으로 찾음(같은 책이 여러 권일 수 있음) */
  matchedBy: 'barcode' | 'isbn'
  code: string
  books: LocatedBook[]
}

type BookRow = {
  id: string
  title: string
  author: string
  cover_image: string | null
  barcode: string
  location_group: string
  location_detail: string
  is_available: boolean
  call_number?: string | null
}

export async function locateBook(...args: Parameters<typeof locateBookRun>) {
  return trackAction(
    'book_located',
    (r: ActionResult<LocateResult>) => (r.success && r.data ? { matched_by: r.data.matchedBy, count: r.data.books.length } : {}),
    locateBookRun(...args)
  )
}

async function locateBookRun(rawCode: string): Promise<ActionResult<LocateResult>> {
  if (!(await requireAdmin())) return { success: false, error: '권한이 없습니다.' }

  // 리더기가 한글 입력 상태로 찍은 값(ㅠㅍ000068)은 BV000068 로 되돌린다
  const code = normalizeBookBarcode(rawCode)
  if (!code) return { success: false, error: '바코드를 찍거나 입력해주세요.' }

  // call_number 칸은 지점에 따라 아직 없을 수 있어 '*' 로 읽는다(없는 칸을 콕 집으면 조회가 실패함)
  const codes = [...new Set([code, code.toUpperCase()])]
  const { data: byBarcode } = await supabaseAdmin
    .from('books')
    .select('*')
    .in('barcode', codes)
    .eq('is_deleted', false)
    .limit(5)

  let matchedBy: LocateResult['matchedBy'] = 'barcode'
  let rows = (byBarcode ?? []) as BookRow[]

  // ISBN 처럼 생긴 값이면 같은 ISBN 책(복본)도 모두 보여 준다. 찍은 바코드와 같은 책이 맨 위.
  // (ISBN 을 그대로 바코드로 쓰는 지점·첫 권만 ISBN 이고 복본은 BV 바코드인 지점이 있다)
  const digits = code.replace(/[-\s]/g, '')
  if (/^(\d{9}[\dXx]|\d{13})$/.test(digits)) {
    const { data: byIsbn } = await supabaseAdmin
      .from('books')
      .select('*')
      .ilike('isbn', `%${digits}%`)
      .eq('is_deleted', false)
      .order('barcode')
      .limit(50)
    const extra = ((byIsbn ?? []) as BookRow[]).filter((b) => !rows.some((r) => r.id === b.id))
    if (rows.length === 0) matchedBy = 'isbn'
    rows = [...rows, ...extra]
  }

  if (rows.length === 0) {
    const { data: deleted } = await supabaseAdmin
      .from('books')
      .select('id')
      .in('barcode', codes)
      .eq('is_deleted', true)
      .limit(1)
    if (deleted && deleted.length > 0) return { success: false, error: `폐기·삭제된 책이에요: ${code}` }
    return { success: false, error: `등록되지 않은 바코드예요: ${code}` }
  }

  // 대출 중인 책은 빌린 사람과 반납 예정일
  const rentedIds = rows.filter((b) => !b.is_available).map((b) => b.id)
  const rentals = new Map<string, LocatedBook['rental']>()
  if (rentedIds.length > 0) {
    const today = getKSTDateString()
    const { data } = await supabaseAdmin
      .from('rentals')
      .select('book_id, due_date, user:profiles!rentals_user_id_fkey(name, dong_ho)')
      .in('book_id', rentedIds)
      .is('returned_at', null)
    for (const r of data ?? []) {
      const user = r.user as unknown as { name: string | null; dong_ho: string | null } | null
      const overdue = r.due_date < today ? Math.round((Date.parse(today) - Date.parse(r.due_date)) / 86_400_000) : 0
      rentals.set(r.book_id, {
        name: user?.name ?? '',
        dong_ho: user?.dong_ho ?? '',
        due_date: r.due_date,
        overdue_days: overdue,
      })
    }
  }

  return {
    success: true,
    data: {
      matchedBy,
      code,
      books: rows.map((b) => ({
        id: b.id,
        title: b.title,
        author: b.author,
        cover_image: b.cover_image,
        barcode: b.barcode,
        location_group: b.location_group,
        location_detail: b.location_detail,
        call_number: b.call_number ?? null,
        is_available: b.is_available,
        rental: rentals.get(b.id) ?? null,
      })),
    },
  }
}
