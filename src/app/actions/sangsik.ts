'use server'

import { createClient } from '@/lib/supabase/server'

export type SangsikQuizMap = Record<string, { isbn: string; count: number | null }>

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * 책 id 목록 중 상식이 독서퀴즈가 있는 책만 { 책 id: { isbn, count } } 로 돌려준다.
 * 대여중·반납완료 목록처럼 책 칸을 골라 읽는 화면에서, 독서퀴즈가 켜진 사이트일 때만 부른다
 * (기존 대출 조회 쿼리는 건드리지 않는다). 칸이 아직 없는 DB 에서는 빈 결과.
 */
export async function getSangsikQuizForBooks(bookIds: string[]): Promise<SangsikQuizMap> {
  const ids = [...new Set((Array.isArray(bookIds) ? bookIds : []).filter((id) => typeof id === 'string' && UUID_RE.test(id)))].slice(0, 100)
  if (ids.length === 0) return {}

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('books')
    .select('id, sangsik_isbn, sangsik_quiz_count')
    .in('id', ids)
    .not('sangsik_isbn', 'is', null)
  if (error || !data) return {}

  const map: SangsikQuizMap = {}
  for (const row of data) {
    if (row.sangsik_isbn) map[row.id] = { isbn: row.sangsik_isbn, count: row.sangsik_quiz_count }
  }
  return map
}
