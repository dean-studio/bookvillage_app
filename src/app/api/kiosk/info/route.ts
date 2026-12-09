import { NextResponse } from 'next/server'
import { getPublicSettings } from '@/app/actions/settings'

/**
 * GET /api/kiosk/info
 *
 * '책빌리지 키오스크' 앱이 도서관에 연결하기 전에 부른다:
 * 이 주소가 책빌리지 도서관이 맞는지, 도서관 이름이 무엇인지.
 * 이름은 로그인 화면 제목에 이미 나오는 공개 정보만 준다.
 */
export const dynamic = 'force-dynamic'

export async function GET() {
  let name = ''
  try {
    const settings = await getPublicSettings()
    // 공백만 저장된 사이트(유치원)가 있어 trim 한 뒤 비면 다음 후보로
    name = [settings.apartment_name, settings.og_title].map((v) => (v ?? '').trim()).find(Boolean) ?? ''
  } catch {
    // 이름을 못 읽어도 책빌리지 도서관이라는 것은 알려 준다
  }
  return NextResponse.json(
    { app: 'bookvillage', name: name || (process.env.NEXT_PUBLIC_APP_NAME ?? '').trim() },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
