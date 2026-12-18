'use server'
import { trackAction } from '@/lib/analytics/server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { getCurrentUser } from './auth'
import type { ActionResult } from '@/types'

export async function getLibrarySettings() {
  const supabase = await createClient()
  const { data } = await supabase
    .from('library_settings')
    .select('key, value, description')

  const settings: Record<string, string> = {}
  for (const row of data ?? []) {
    settings[row.key] = row.value
  }
  return settings
}

// 인증 불필요 - 로그인 페이지, OG 메타데이터 등에서 사용
export async function getPublicSettings() {
  const { data } = await supabaseAdmin
    .from('library_settings')
    .select('key, value')
    .in('key', ['apartment_name', 'logo_url', 'og_title', 'og_description', 'og_image_url', 'site_type', 'color_theme', 'kakao_channel_id', 'login_method', 'signup_mode', 'kiosk_mode', 'kiosk_logout_sec', 'ar_enabled', 'isbn_fallback', 'barcode_logo_url', 'book_order_enabled', 'self_return_enabled', 'call_number_scheme'])

  const settings: Record<string, string> = {}
  for (const row of data ?? []) {
    if (row.value) settings[row.key] = row.value
  }
  return settings
}

/** 청구기호 칸(books.call_number)이 이 DB 에 있는지 (마이그레이션 00038). 관리자 '청구기호' 설정 화면에서만 부른다 */
export async function hasCallNumberColumn(): Promise<boolean> {
  const user = await getCurrentUser()
  if (!user || user.role !== 'admin') return false
  const { error } = await supabaseAdmin.from('books').select('call_number').limit(1)
  return !error
}

export async function updateLibrarySetting(...args: Parameters<typeof updateLibrarySettingRun>) {
  return trackAction('setting_changed', { key: args[0] }, updateLibrarySettingRun(...args))
}

async function updateLibrarySettingRun(key: string, value: string): Promise<ActionResult> {
  const user = await getCurrentUser()
  if (!user || user.role !== 'admin') {
    return { success: false, error: '관리자 권한이 필요합니다.' }
  }

  const supabase = await createClient()

  // upsert로 변경 (키가 없을 수도 있음)
  const { error } = await supabase
    .from('library_settings')
    .upsert(
      { key, value, updated_at: new Date().toISOString() },
      { onConflict: 'key' }
    )

  if (error) {
    return { success: false, error: '설정 저장에 실패했습니다.' }
  }

  // 홈·메타데이터가 정적 생성되므로 설정 변경 즉시 반영
  revalidatePath('/', 'layout')
  return { success: true }
}

export async function uploadLogo(...args: Parameters<typeof uploadLogoRun>) {
  return trackAction('logo_uploaded', {}, uploadLogoRun(...args))
}

async function uploadLogoRun(formData: FormData): Promise<ActionResult & { url?: string }> {
  const user = await getCurrentUser()
  if (!user || user.role !== 'admin') {
    return { success: false, error: '관리자 권한이 필요합니다.' }
  }

  const file = formData.get('file') as File
  if (!file || file.size === 0) {
    return { success: false, error: '파일을 선택해주세요.' }
  }

  if (file.size > 2 * 1024 * 1024) {
    return { success: false, error: '파일 크기는 2MB 이하여야 합니다.' }
  }

  const ext = file.name.split('.').pop() || 'png'
  const filePath = `logo/logo.${ext}`

  // 기존 로고 삭제 후 업로드
  await supabaseAdmin.storage.from('images').remove([filePath])

  const { error } = await supabaseAdmin.storage
    .from('images')
    .upload(filePath, file, { cacheControl: '3600', upsert: true })

  if (error) {
    return { success: false, error: '로고 업로드에 실패했습니다.' }
  }

  const { data } = supabaseAdmin.storage.from('images').getPublicUrl(filePath)
  const logoUrl = data.publicUrl

  // library_settings에 저장
  await supabaseAdmin
    .from('library_settings')
    .upsert({ key: 'logo_url', value: logoUrl, updated_at: new Date().toISOString() }, { onConflict: 'key' })

  revalidatePath('/', 'layout')
  return { success: true, url: logoUrl }
}

export async function uploadOgImage(...args: Parameters<typeof uploadOgImageRun>) {
  return trackAction('og_image_uploaded', {}, uploadOgImageRun(...args))
}

async function uploadOgImageRun(formData: FormData): Promise<ActionResult & { url?: string }> {
  const user = await getCurrentUser()
  if (!user || user.role !== 'admin') {
    return { success: false, error: '관리자 권한이 필요합니다.' }
  }

  const file = formData.get('file') as File
  if (!file || file.size === 0) {
    return { success: false, error: '파일을 선택해주세요.' }
  }

  if (file.size > 2 * 1024 * 1024) {
    return { success: false, error: '파일 크기는 2MB 이하여야 합니다.' }
  }

  const ext = file.name.split('.').pop() || 'png'
  const filePath = `og/og-image.${ext}`

  await supabaseAdmin.storage.from('images').remove([filePath])

  const { error } = await supabaseAdmin.storage
    .from('images')
    .upload(filePath, file, { cacheControl: '3600', upsert: true })

  if (error) {
    return { success: false, error: 'OG 이미지 업로드에 실패했습니다.' }
  }

  const { data } = supabaseAdmin.storage.from('images').getPublicUrl(filePath)
  const imageUrl = data.publicUrl

  await supabaseAdmin
    .from('library_settings')
    .upsert({ key: 'og_image_url', value: imageUrl, updated_at: new Date().toISOString() }, { onConflict: 'key' })

  revalidatePath('/', 'layout')
  return { success: true, url: imageUrl }
}

// 자체 바코드 라벨 위에 찍을 로고. 사이트 로고(logo_url)와 따로 둔다.
// barcode_logo_url 값: 비어 있으면 사이트 로고를 쓰고, "none" 이면 로고 없이 바코드만 인쇄한다.
export async function uploadBarcodeLogo(...args: Parameters<typeof uploadBarcodeLogoRun>) {
  return trackAction('barcode_logo_uploaded', {}, uploadBarcodeLogoRun(...args))
}

async function uploadBarcodeLogoRun(formData: FormData): Promise<ActionResult & { url?: string }> {
  const user = await getCurrentUser()
  if (!user || user.role !== 'admin') {
    return { success: false, error: '관리자 권한이 필요합니다.' }
  }

  const file = formData.get('file') as File
  if (!file || file.size === 0) {
    return { success: false, error: '파일을 선택해주세요.' }
  }
  if (!file.type.startsWith('image/')) {
    return { success: false, error: '이미지 파일만 올릴 수 있습니다.' }
  }
  if (file.size > 1024 * 1024) {
    return { success: false, error: '파일 크기는 1MB 이하여야 합니다.' }
  }

  // 같은 경로에 덮어쓰면 브라우저·CDN 캐시에 옛 로고가 남으므로 올릴 때마다 새 파일 이름을 쓰고, 예전 파일은 지운다
  const ext = (file.name.split('.').pop() || 'png').toLowerCase()
  const filePath = `barcode-logo/label-${Date.now()}.${ext}`

  const { data: old } = await supabaseAdmin.storage.from('images').list('barcode-logo')

  const { error } = await supabaseAdmin.storage
    .from('images')
    .upload(filePath, file, { cacheControl: '3600', upsert: true })
  if (error) {
    return { success: false, error: '로고 업로드에 실패했습니다.' }
  }

  const { data } = supabaseAdmin.storage.from('images').getPublicUrl(filePath)
  const url = data.publicUrl

  const { error: saveError } = await supabaseAdmin
    .from('library_settings')
    .upsert({ key: 'barcode_logo_url', value: url, updated_at: new Date().toISOString() }, { onConflict: 'key' })
  if (saveError) {
    return { success: false, error: '로고 설정 저장에 실패했습니다.' }
  }

  if (old?.length) {
    await supabaseAdmin.storage.from('images').remove(old.map((f) => `barcode-logo/${f.name}`))
  }
  return { success: true, url }
}

// mode: "site" = 사이트 로고 쓰기(올린 라벨 로고 지움), "none" = 로고 없이 인쇄
export async function setBarcodeLogoMode(mode: 'site' | 'none'): Promise<ActionResult> {
  const user = await getCurrentUser()
  if (!user || user.role !== 'admin') {
    return { success: false, error: '관리자 권한이 필요합니다.' }
  }

  const { error } = await supabaseAdmin
    .from('library_settings')
    .upsert(
      { key: 'barcode_logo_url', value: mode === 'none' ? 'none' : '', updated_at: new Date().toISOString() },
      { onConflict: 'key' }
    )
  if (error) {
    return { success: false, error: '설정 저장에 실패했습니다.' }
  }

  const { data: old } = await supabaseAdmin.storage.from('images').list('barcode-logo')
  if (old?.length) {
    await supabaseAdmin.storage.from('images').remove(old.map((f) => `barcode-logo/${f.name}`))
  }
  return { success: true }
}
