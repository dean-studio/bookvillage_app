'use server'
// 책 주문(구매 요청) — 2026-12-15 대표님: "도서 제목 도서 커버 작가 재고유무 자세히보기 장바구니 담기 … 장바구니 목록 …
//  구매요청하기 하면 요청한 내역과 날짜별 정리 수정기능도 넣어서 … 일단 h2books 에만"
// 관리자가 교보문고 검색 결과에서 책을 장바구니에 담고 '구매 요청'을 보내면 딘웍스가 요청 내역을 보고 대신 주문한다.
// library_settings 'book_order_enabled' = 'on' 인 사이트에서만 동작한다 (다른 사이트는 테이블이 없을 수 있음).
import { trackAction } from '@/lib/analytics/server'

import { supabaseAdmin } from '@/lib/supabase/admin'
import { getCurrentUser } from './auth'
import { isFlagOn } from '@/lib/site-mode'
import { kyoboSearchUrl, kyoboResultCount, parseKyoboSearch, KYOBO_PAGE_SIZE, type KyoboBook } from '@/lib/kyobo-search'
import type { ActionResult } from '@/types'

export type PurchaseStatus = 'requested' | 'ordered' | 'received' | 'canceled'
const STATUSES: PurchaseStatus[] = ['requested', 'ordered', 'received', 'canceled']

export type PurchaseItem = {
  id: string
  request_id: string | null
  kyobo_pid: string | null
  isbn: string | null
  title: string
  author: string
  publisher: string | null
  cover_url: string | null
  list_price: number | null
  sale_price: number | null
  stock_label: string | null
  quantity: number
  created_at: string
}

export type PurchaseRequest = {
  id: string
  status: PurchaseStatus
  memo: string
  created_at: string
  updated_at: string
  requester: string | null
  items: PurchaseItem[]
}

export type KyoboSearchHit = KyoboBook & { owned: number; inCart: number }

const ITEM_COLS =
  'id, request_id, kyobo_pid, isbn, title, author, publisher, cover_url, list_price, sale_price, stock_label, quantity, created_at'

async function requireOrderAdmin() {
  const user = await getCurrentUser()
  if (!user || user.role !== 'admin' || user.admin_status !== 'approved') return null
  const { data } = await supabaseAdmin
    .from('library_settings')
    .select('key, value')
    .eq('key', 'book_order_enabled')
    .maybeSingle()
  const settings = data ? { [data.key]: data.value } : {}
  if (!isFlagOn(settings, 'book_order_enabled')) return null
  return user
}

const NO_ACCESS = { success: false as const, error: '권한이 없거나 책 주문을 쓰지 않는 도서관입니다.' }

function clampQty(n: number): number {
  return Math.min(99, Math.max(1, Math.round(Number(n) || 1)))
}

// ---------------- 교보 검색 ----------------

export async function searchKyoboBooks(
  keyword: string,
  page = 1
): Promise<ActionResult<{ books: KyoboSearchHit[]; hasMore: boolean }>> {
  if (!(await requireOrderAdmin())) return NO_ACCESS
  const q = keyword.trim().slice(0, 100)
  if (!q) return { success: false, error: '검색어를 입력해주세요.' }
  const p = Math.min(50, Math.max(1, Math.floor(page)))

  let html: string
  try {
    const res = await fetch(kyoboSearchUrl(q, p), {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; BookvillageBot/1.0; +https://bookv.kr)',
        Accept: 'text/html',
        'Accept-Language': 'ko-KR,ko;q=0.9',
      },
      // 같은 검색어·쪽은 30분 동안 다시 부르지 않는다 (교보에 요청을 적게)
      next: { revalidate: 1800 },
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) return { success: false, error: `교보문고 검색에 실패했습니다. (HTTP ${res.status})` }
    html = await res.text()
  } catch {
    return { success: false, error: '교보문고 검색에 실패했습니다. 잠시 뒤 다시 해 주세요.' }
  }

  const books = parseKyoboSearch(html)
  const rawCount = kyoboResultCount(html)
  if (rawCount > 0 && books.length === 0 && p === 1) {
    // 결과 칸은 있는데 책을 하나도 못 읽음 → 교보 화면 구조가 바뀐 것일 수 있다
    return { success: false, error: '교보 검색 결과를 읽지 못했어요. (교보 화면이 바뀌었을 수 있어요)' }
  }

  // 우리 도서관에 이미 있는 책 (ISBN 13자리로 찾음; books.isbn 은 '10자리 13자리' 꼴도 있다)
  const isbns = [...new Set(books.map((b) => b.isbn).filter((x): x is string => !!x))]
  const owned: Record<string, number> = {}
  if (isbns.length > 0) {
    const { data } = await supabaseAdmin
      .from('books')
      .select('isbn')
      .eq('is_deleted', false)
      .or(isbns.map((i) => `isbn.ilike.%${i}%`).join(','))
    for (const row of (data ?? []) as { isbn: string }[]) {
      for (const i of isbns) if (row.isbn?.includes(i)) owned[i] = (owned[i] ?? 0) + 1
    }
  }

  // 장바구니에 이미 담긴 책
  const pids = books.map((b) => b.pid)
  const inCart: Record<string, number> = {}
  if (pids.length > 0) {
    const { data } = await supabaseAdmin
      .from('book_purchase_items')
      .select('kyobo_pid, quantity')
      .is('request_id', null)
      .in('kyobo_pid', pids)
    for (const row of data ?? []) if (row.kyobo_pid) inCart[row.kyobo_pid] = (inCart[row.kyobo_pid] ?? 0) + row.quantity
  }

  return {
    success: true,
    data: {
      books: books.map((b) => ({ ...b, owned: b.isbn ? owned[b.isbn] ?? 0 : 0, inCart: inCart[b.pid] ?? 0 })),
      hasMore: rawCount >= KYOBO_PAGE_SIZE,
    },
  }
}

// ---------------- 장바구니 ----------------

export async function getCart(): Promise<PurchaseItem[]> {
  if (!(await requireOrderAdmin())) return []
  const { data } = await supabaseAdmin
    .from('book_purchase_items')
    .select(ITEM_COLS)
    .is('request_id', null)
    .order('created_at', { ascending: true })
  return (data ?? []) as PurchaseItem[]
}

export async function addToCart(...args: Parameters<typeof addToCartRun>) {
  return trackAction('book_order_cart_added', {}, addToCartRun(...args))
}

async function addToCartRun(book: KyoboBook): Promise<ActionResult<{ quantity: number }>> {
  const user = await requireOrderAdmin()
  if (!user) return NO_ACCESS
  if (!book?.pid || !/^S\d{6,15}$/.test(book.pid) || !book.title) {
    return { success: false, error: '책 정보가 올바르지 않습니다.' }
  }
  if (book.stock !== 'available') return { success: false, error: `지금은 살 수 없는 책입니다. (${book.stockLabel})` }

  // 같은 책이 이미 담겨 있으면 수량만 1 늘린다
  const { data: existing } = await supabaseAdmin
    .from('book_purchase_items')
    .select('id, quantity')
    .is('request_id', null)
    .eq('kyobo_pid', book.pid)
    .limit(1)
    .maybeSingle()
  if (existing) {
    const quantity = clampQty(existing.quantity + 1)
    const { error } = await supabaseAdmin.from('book_purchase_items').update({ quantity }).eq('id', existing.id)
    if (error) return { success: false, error: '장바구니에 담지 못했습니다.' }
    return { success: true, data: { quantity } }
  }

  const { error } = await supabaseAdmin.from('book_purchase_items').insert({
    kyobo_pid: book.pid,
    isbn: book.isbn,
    title: String(book.title).slice(0, 500),
    author: String(book.author ?? '').slice(0, 300),
    publisher: book.publisher ? String(book.publisher).slice(0, 200) : null,
    cover_url: book.coverUrl,
    list_price: book.listPrice,
    sale_price: book.salePrice,
    stock_label: book.stockLabel ? String(book.stockLabel).slice(0, 60) : null,
    quantity: 1,
    added_by: user.id,
  })
  if (error) return { success: false, error: '장바구니에 담지 못했습니다.' }
  return { success: true, data: { quantity: 1 } }
}

/** 장바구니·요청 안의 책 수량 바꾸기 */
export async function updateItemQuantity(itemId: string, quantity: number): Promise<ActionResult> {
  if (!(await requireOrderAdmin())) return NO_ACCESS
  const { error } = await supabaseAdmin
    .from('book_purchase_items')
    .update({ quantity: clampQty(quantity) })
    .eq('id', itemId)
  if (error) return { success: false, error: '수량을 바꾸지 못했습니다.' }
  await touchRequestOf(itemId)
  return { success: true }
}

/** 장바구니·요청에서 책 빼기. 요청의 마지막 책이면 요청은 남겨 둔다 (요청 삭제는 따로) */
export async function removeItem(itemId: string): Promise<ActionResult> {
  if (!(await requireOrderAdmin())) return NO_ACCESS
  await touchRequestOf(itemId)
  const { error } = await supabaseAdmin.from('book_purchase_items').delete().eq('id', itemId)
  if (error) return { success: false, error: '빼지 못했습니다.' }
  return { success: true }
}

async function touchRequestOf(itemId: string) {
  const { data } = await supabaseAdmin.from('book_purchase_items').select('request_id').eq('id', itemId).maybeSingle()
  if (data?.request_id) {
    await supabaseAdmin
      .from('book_purchase_requests')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', data.request_id)
  }
}

// ---------------- 구매 요청 ----------------

export async function submitPurchaseRequest(...args: Parameters<typeof submitPurchaseRequestRun>) {
  return trackAction('book_order_requested', {}, submitPurchaseRequestRun(...args))
}

async function submitPurchaseRequestRun(memo: string): Promise<ActionResult<{ id: string }>> {
  const user = await requireOrderAdmin()
  if (!user) return NO_ACCESS
  const { data: cart } = await supabaseAdmin.from('book_purchase_items').select('id').is('request_id', null)
  const ids = (cart ?? []).map((c) => c.id)
  if (ids.length === 0) return { success: false, error: '장바구니가 비어 있습니다.' }

  const { data: req, error } = await supabaseAdmin
    .from('book_purchase_requests')
    .insert({ memo: memo.trim().slice(0, 1000), requested_by: user.id })
    .select('id')
    .single()
  if (error || !req) return { success: false, error: '구매 요청을 만들지 못했습니다.' }

  const { error: moveErr } = await supabaseAdmin
    .from('book_purchase_items')
    .update({ request_id: req.id })
    .in('id', ids)
    .is('request_id', null)
  if (moveErr) {
    await supabaseAdmin.from('book_purchase_requests').delete().eq('id', req.id)
    return { success: false, error: '구매 요청을 만들지 못했습니다.' }
  }
  return { success: true, data: { id: req.id } }
}

export async function getPurchaseRequests(): Promise<PurchaseRequest[]> {
  if (!(await requireOrderAdmin())) return []
  const { data } = await supabaseAdmin
    .from('book_purchase_requests')
    .select(`id, status, memo, created_at, updated_at, requester:profiles(name), items:book_purchase_items(${ITEM_COLS})`)
    .order('created_at', { ascending: false })
    .limit(300)
  return (data ?? []).map((r) => {
    const row = r as unknown as Omit<PurchaseRequest, 'requester'> & { requester: { name: string } | null }
    return {
      ...row,
      status: (STATUSES as string[]).includes(row.status) ? row.status : 'requested',
      requester: row.requester?.name ?? null,
      items: [...(row.items ?? [])].sort((a, b) => (a.created_at < b.created_at ? -1 : 1)),
    }
  })
}

export async function updatePurchaseRequest(
  id: string,
  patch: { memo?: string; status?: PurchaseStatus }
): Promise<ActionResult> {
  if (!(await requireOrderAdmin())) return NO_ACCESS
  const update: { memo?: string; status?: string; updated_at: string } = { updated_at: new Date().toISOString() }
  if (typeof patch.memo === 'string') update.memo = patch.memo.trim().slice(0, 1000)
  if (patch.status) {
    if (!STATUSES.includes(patch.status)) return { success: false, error: '상태 값이 올바르지 않습니다.' }
    update.status = patch.status
  }
  const { error } = await supabaseAdmin.from('book_purchase_requests').update(update).eq('id', id)
  if (error) return { success: false, error: '저장하지 못했습니다.' }
  return { success: true }
}

/** 요청을 지운다 (안의 책도 같이 지워짐) */
export async function deletePurchaseRequest(...args: Parameters<typeof deletePurchaseRequestRun>) {
  return trackAction('book_order_request_deleted', {}, deletePurchaseRequestRun(...args))
}

async function deletePurchaseRequestRun(id: string): Promise<ActionResult> {
  if (!(await requireOrderAdmin())) return NO_ACCESS
  const { error } = await supabaseAdmin.from('book_purchase_requests').delete().eq('id', id)
  if (error) return { success: false, error: '삭제하지 못했습니다.' }
  return { success: true }
}
