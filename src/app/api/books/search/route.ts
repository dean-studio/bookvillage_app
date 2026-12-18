import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { searchBookByISBN, searchBooksByTitle } from '@/lib/kakao'
import { searchOpenLibraryByISBN } from '@/lib/openlibrary'
import { callNumberScheme } from '@/lib/call-number'

export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 })
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  if (profile?.role !== 'admin') {
    return NextResponse.json({ error: '권한이 없습니다.' }, { status: 403 })
  }

  // 도서명(제목) 검색 → 여러 결과 목록 반환
  const title = request.nextUrl.searchParams.get('title')
  if (title) {
    try {
      const books = await searchBooksByTitle(title)
      return NextResponse.json({
        results: books.map((book) => ({
          title: book.title,
          author: book.authors.join(', '),
          publisher: book.publisher,
          cover_image: book.thumbnail,
          isbn: book.isbn,
          description: book.contents,
          translators: book.translators.join(', '),
          published_at: book.datetime ? book.datetime.slice(0, 10) : '',
          price: book.price,
          sale_price: book.sale_price,
          category: book.category,
          kakao_url: book.url,
          sale_status: book.status,
        })),
      })
    } catch {
      return NextResponse.json(
        { error: '카카오 API 연동 중 오류가 발생했습니다.' },
        { status: 500 }
      )
    }
  }

  const isbn = request.nextUrl.searchParams.get('isbn')
  if (!isbn) {
    return NextResponse.json({ error: 'ISBN 또는 도서명을 입력해주세요.' }, { status: 400 })
  }

  try {
    // 설정은 카카오 조회와 같이 읽는다 (원서 보충 조회·청구기호 LCC)
    const [book, { data: settingRows }] = await Promise.all([
      searchBookByISBN(isbn),
      supabase.from('library_settings').select('key, value').in('key', ['isbn_fallback', 'call_number_scheme']),
    ])
    const setting = (key: string) => settingRows?.find((r) => r.key === key)?.value
    // 청구기호 LCC: Open Library 의 LC 분류를 call_number 로 같이 준다. 다른 사이트는 call_number 키 자체가 없다(기존 응답 그대로)
    const lcc = callNumberScheme(setting('call_number_scheme')) === 'lcc'

    if (!book) {
      // 원서 보충 조회: 설정 isbn_fallback === 'openlibrary'(또는 LCC)일 때만. 꺼져 있거나 실패하면 기존 404 그대로
      if (setting('isbn_fallback') === 'openlibrary' || lcc) {
        const ol = await searchOpenLibraryByISBN(isbn)
        if (ol) {
          return NextResponse.json({
            title: ol.title,
            author: ol.author,
            publisher: ol.publisher,
            cover_image: ol.cover_image,
            isbn: ol.isbn,
            description: '',
            translators: '',
            published_at: ol.published_at,
            price: 0,
            sale_price: 0,
            category: '',
            kakao_url: '',
            sale_status: '',
            ...(lcc ? { call_number: ol.call_number } : {}),
          })
        }
      }
      return NextResponse.json({ error: '도서 정보를 찾을 수 없습니다.' }, { status: 404 })
    }

    let author = book.authors.join(', ')
    let callNumber: string | undefined
    if (lcc) {
      const ol = await searchOpenLibraryByISBN(book.isbn.split(' ').pop() || isbn)
      callNumber = ol?.call_number ?? ''
      // 원서인데 카카오가 저자를 한글 음역(리처드 보캄)으로 주면 Open Library 의 영문 저자(Richard Bauckham)로 바꾼다.
      // 영문 도서관에서 'Bauckham' 으로 찾을 수 있게.
      if (ol?.author && /[가-힣]/.test(author) && !/[가-힣]/.test(book.title)) author = ol.author
    }

    return NextResponse.json({
      title: book.title,
      author,
      publisher: book.publisher,
      cover_image: book.thumbnail,
      isbn: book.isbn,
      description: book.contents,
      translators: book.translators.join(', '),
      published_at: book.datetime ? book.datetime.slice(0, 10) : '',
      price: book.price,
      sale_price: book.sale_price,
      category: book.category,
      kakao_url: book.url,
      sale_status: book.status,
      ...(callNumber !== undefined ? { call_number: callNumber } : {}),
    })
  } catch {
    return NextResponse.json(
      { error: '카카오 API 연동 중 오류가 발생했습니다.' },
      { status: 500 }
    )
  }
}
