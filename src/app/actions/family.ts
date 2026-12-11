'use server'
import { trackAction } from '@/lib/analytics/server'

// 가정(site_type === 'home') 전용: 가족 이름을 눌러 비밀번호 4자리로 로그인, 관리자가 이름만으로 가족 회원을 만든다.
// 다른 유형에서는 모두 빈 결과·실패를 돌려준다 (로그인 화면에 이름이 보이면 안 되므로).

import { randomInt } from 'crypto'
import { createClient } from '@/lib/supabase/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { phoneToEmail, pinToPassword } from '@/lib/validations/auth'
import { FAMILY_MEMBER_PREFIX, MEMBER_CARD_PREFIX } from '@/lib/member-card'
import { isHome } from '@/lib/site-mode'
import { getCurrentUser } from './auth'
import type { ActionResult } from '@/types'

const NOT_HOME = '가정 유형에서만 쓸 수 있습니다.'

async function isHomeSite(): Promise<boolean> {
  const { data } = await supabaseAdmin
    .from('library_settings')
    .select('value')
    .eq('key', 'site_type')
    .maybeSingle()
  return isHome(data?.value)
}

export type FamilyMember = { id: string; name: string }

// 로그인 화면용 가족 목록 (이름만). QR 카드 회원(M…)은 PIN이 없으므로 뺀다.
export async function getFamilyMembers(): Promise<FamilyMember[]> {
  if (!(await isHomeSite())) return []

  const { data } = await supabaseAdmin
    .from('profiles')
    .select('id, name, phone_number')
    .eq('role', 'resident')
    .eq('is_guest', false)
    .order('created_at', { ascending: true })

  return (data ?? [])
    .filter((p) => p.phone_number && !p.phone_number.startsWith(MEMBER_CARD_PREFIX))
    .map((p) => ({ id: p.id, name: p.name }))
}

export async function signInFamily(...args: Parameters<typeof signInFamilyRun>) {
  return trackAction('login', { method: 'family' }, signInFamilyRun(...args))
}

async function signInFamilyRun(memberId: string, pin: string): Promise<ActionResult> {
  if (!/^\d{4}$/.test(pin)) return { success: false, error: '비밀번호는 4자리 숫자예요.' }
  if (!(await isHomeSite())) return { success: false, error: NOT_HOME }

  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('phone_number, role, is_guest')
    .eq('id', memberId)
    .maybeSingle()
  if (!profile || profile.role !== 'resident' || profile.is_guest || !profile.phone_number) {
    return { success: false, error: '가족을 다시 골라 주세요.' }
  }

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword({
    email: phoneToEmail(profile.phone_number),
    password: pinToPassword(pin),
  })
  if (error) return { success: false, error: '비밀번호가 맞지 않아요.' }
  return { success: true }
}

function generateFamilyCode(): string {
  return FAMILY_MEMBER_PREFIX + String(randomInt(0, 10_000_000_000)).padStart(10, '0')
}

// 관리자: 가족 회원 만들기 (이름 + 비밀번호 4자리, 휴대폰 번호 없음)
export async function createFamilyMember(...args: Parameters<typeof createFamilyMemberRun>) {
  return trackAction('member_created', { kind: 'family' }, createFamilyMemberRun(...args))
}

async function createFamilyMemberRun(input: { name: string; pin: string }): Promise<ActionResult<{ id: string }>> {
  const user = await getCurrentUser()
  if (!user || user.role !== 'admin' || user.admin_status !== 'approved') {
    return { success: false, error: '권한이 없습니다.' }
  }
  if (!(await isHomeSite())) return { success: false, error: NOT_HOME }

  const name = input.name.trim()
  if (!name || name.length > 20) return { success: false, error: '이름은 1~20자로 입력해주세요.' }
  if (!/^\d{4}$/.test(input.pin)) return { success: false, error: '비밀번호는 숫자 4자리여야 합니다.' }

  let created: { id: string; code: string } | null = null
  for (let attempt = 0; attempt < 5 && !created; attempt++) {
    const code = generateFamilyCode()
    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email: phoneToEmail(code),
      password: pinToPassword(input.pin),
      email_confirm: true,
    })
    if (!error && data.user) created = { id: data.user.id, code }
    else if (error && !error.message.includes('already')) {
      return { success: false, error: `회원 생성 실패: ${error.message}` }
    }
  }
  if (!created) return { success: false, error: '회원 생성에 실패했습니다.' }

  const { error } = await supabaseAdmin
    .from('profiles')
    .insert({ id: created.id, phone_number: created.code, name, dong_ho: '가족' })
  if (error) {
    await supabaseAdmin.auth.admin.deleteUser(created.id)
    return { success: false, error: `회원 생성 실패: ${error.message}` }
  }

  return { success: true, data: { id: created.id } }
}
