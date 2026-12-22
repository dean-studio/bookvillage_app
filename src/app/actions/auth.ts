'use server'
import { trackAction } from '@/lib/analytics/server'

import { createClient } from '@/lib/supabase/server'
import { createClient as createPlainClient } from '@supabase/supabase-js'
import { signUpSchema, signInSchema, adminSignInSchema, phoneToEmail, adminToEmail, pinToPassword, ALREADY_REGISTERED_MESSAGE, compactDongHo } from '@/lib/validations/auth'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import type { ActionResult } from '@/types'
import { z } from 'zod'

const adminSignUpSchema = z.object({
  username: z.string().min(1, '아이디를 입력해주세요.').max(50),
  password: z.string().min(6, '비밀번호는 6자 이상이어야 합니다.'),
  name: z.string().min(1, '이름을 입력해주세요.').max(20),
})

export async function signUp(...args: Parameters<typeof signUpRun>) {
  return trackAction('sign_up', (r) => (r.success && r.data?.fromGuest ? { from_guest: true } : {}), signUpRun(...args))
}

async function signUpRun(formData: FormData): Promise<ActionResult<{ fromGuest?: boolean }>> {
  const raw = {
    phone_number: formData.get('phone_number'),
    pin: formData.get('pin'),
    name: formData.get('name'),
    dong_ho: formData.get('dong_ho'),
  }

  const parsed = signUpSchema.safeParse(raw)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0].message }
  }

  const { phone_number, pin, name, dong_ho } = parsed.data

  // 관리자만 회원 생성 가능한 지점(QR 카드 운영 등)은 본인 가입 차단
  const { data: signupMode } = await supabaseAdmin
    .from('library_settings')
    .select('value')
    .eq('key', 'signup_mode')
    .maybeSingle()
  if (signupMode?.value === 'admin_only') {
    return { success: false, error: '회원가입은 관리자에게 문의해주세요.' }
  }

  // 0. 이미 있는 번호
  // - 회원이면 '이미 가입'으로 돌려보낸다 (화면이 로그인·관리자 안내를 띄운다).
  // - 비회원(관리자가 종이 명부로 대여해 준 분)이면 로그인 계정이 임시 비밀번호로 이미 만들어져 있어,
  //   그대로 두면 본인이 가입하려 해도 '이미 가입'으로 막히고 로그인도 못 한다.
  //   번호와 동·호수가 모두 같으면 같은 분으로 보고, 그 기록을 회원으로 바꾼다(대여 기록이 그대로 이어진다).
  const { data: samePhone } = await supabaseAdmin
    .from('profiles')
    .select('id, is_guest, dong_ho')
    .eq('phone_number', phone_number)
  if (samePhone && samePhone.length > 0) {
    const guest = samePhone.length === 1 && samePhone[0].is_guest ? samePhone[0] : null
    if (!guest || compactDongHo(guest.dong_ho) !== compactDongHo(dong_ho)) {
      return { success: false, error: ALREADY_REGISTERED_MESSAGE }
    }
    const { error: pinError } = await supabaseAdmin.auth.admin.updateUserById(guest.id, {
      email: phoneToEmail(phone_number),
      email_confirm: true,
      password: pinToPassword(pin),
    })
    if (pinError) {
      return { success: false, error: '회원가입에 실패했습니다. 관리자에게 문의해주세요.' }
    }
    const { error: profileError } = await supabaseAdmin
      .from('profiles')
      .update({ name, dong_ho, is_guest: false })
      .eq('id', guest.id)
    if (profileError) {
      return { success: false, error: '회원가입에 실패했습니다. 관리자에게 문의해주세요.' }
    }
    return { success: true, data: { fromGuest: true } }
  }

  // 1. Auth 유저 생성
  const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
    email: phoneToEmail(phone_number),
    password: pinToPassword(pin),
    email_confirm: true,
  })

  if (authError) {
    if (authError.message.includes('already registered') || authError.message.includes('already been registered')) {
      return { success: false, error: ALREADY_REGISTERED_MESSAGE }
    }
    return { success: false, error: `회원가입에 실패했습니다: ${authError.message}` }
  }

  // 2. 프로필 생성
  if (authData.user) {
    const { error: profileError } = await supabaseAdmin
      .from('profiles')
      .insert({
        id: authData.user.id,
        phone_number,
        name,
        dong_ho,
      })

    if (profileError) {
      await supabaseAdmin.auth.admin.deleteUser(authData.user.id)
      return { success: false, error: `프로필 생성 실패: ${profileError.message}` }
    }
  }

  return { success: true }
}

export async function signIn(...args: Parameters<typeof signInRun>) {
  return trackAction('login', { method: 'phone' }, signInRun(...args))
}

async function signInRun(formData: FormData): Promise<ActionResult> {
  const raw = {
    phone_number: formData.get('phone_number'),
    pin: formData.get('pin'),
  }

  const parsed = signInSchema.safeParse(raw)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0].message }
  }

  const { phone_number, pin } = parsed.data
  const supabase = await createClient()

  const { error } = await supabase.auth.signInWithPassword({
    email: phoneToEmail(phone_number),
    password: pinToPassword(pin),
  })

  if (error) {
    return { success: false, error: '휴대폰 번호 또는 비밀번호가 올바르지 않습니다.' }
  }

  return { success: true }
}

export type DongHoMember = { id: string; name: string }

// 동/호수 + 비밀번호 로그인.
// 같은 집에 비밀번호가 같은 회원이 여럿이면 아무나 로그인시키지 않고 이름 목록(choose)을 돌려준다.
// 화면에서 이름을 고르면 member_id 를 함께 보내 그 사람으로만 로그인한다.
// (예전에는 순서 없이 불러온 회원 중 비밀번호가 맞는 첫 사람으로 들어가, 가족끼리 서로 바뀌어 로그인됐다)
export async function signInByDongHo(...args: Parameters<typeof signInByDongHoRun>) {
  return trackAction('login', (r) => (r.success && r.data?.choose ? null : { method: 'dong_ho' }), signInByDongHoRun(...args))
}

// guestHere: 비밀번호가 맞는 사람은 없는데 이 동·호에 비회원(관리실 장부로 빌린 분)이 있다 → 화면이 '아직 비밀번호가 없어요, 회원가입' 안내
async function signInByDongHoRun(formData: FormData): Promise<ActionResult<{ choose?: DongHoMember[]; guestHere?: boolean }>> {
  const dongHo = String(formData.get('dong_ho') ?? '').trim()
  const pin = String(formData.get('pin') ?? '')
  const memberId = String(formData.get('member_id') ?? '').trim()

  if (!dongHo) {
    return { success: false, error: '동/호수를 입력해주세요.' }
  }
  if (!/^\d{4}$/.test(pin)) {
    return { success: false, error: '비밀번호는 4자리 숫자여야 합니다.' }
  }

  // 동/호수가 일치하는 주민 조회 (관리자 제외), 가입한 순서대로.
  // 관리실에서 손으로 적은 기록은 '101동1201호'처럼 붙여 쓴 것도 있어 띄어쓰기 없는 모양도 같이 찾는다
  const dongHoVariants = Array.from(new Set([dongHo, compactDongHo(dongHo)]))
  const { data: profiles } = await supabaseAdmin
    .from('profiles')
    .select('id, name, phone_number, is_guest')
    .in('dong_ho', dongHoVariants)
    .eq('role', 'resident')
    .order('created_at', { ascending: true })

  const candidates = (profiles ?? []).filter((p) => p.phone_number && (!memberId || p.id === memberId))
  if (candidates.length === 0) {
    return { success: false, error: memberId ? '이름을 다시 골라 주세요.' : '동/호수 또는 비밀번호가 올바르지 않습니다.' }
  }

  const password = pinToPassword(pin)

  // 비밀번호가 맞는 사람을 모두 찾는다. 확인은 쿠키를 건드리지 않는 임시 클라이언트로 한다.
  const matched: { member: DongHoMember; close: () => Promise<unknown>; accessToken: string; refreshToken: string }[] = []
  for (const p of candidates) {
    const probe = createPlainClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
    const { data, error } = await probe.auth.signInWithPassword({ email: phoneToEmail(p.phone_number!), password })
    if (!error && data.session) {
      matched.push({
        member: { id: p.id, name: p.name },
        close: () => probe.auth.signOut({ scope: 'local' }),
        accessToken: data.session.access_token,
        refreshToken: data.session.refresh_token,
      })
    }
  }

  if (matched.length === 0) {
    const guestHere = !memberId && candidates.some((p) => p.is_guest)
    return {
      success: false,
      error: '동/호수 또는 비밀번호가 올바르지 않습니다.',
      ...(guestHere ? { data: { guestHere: true } } : {}),
    }
  }

  if (matched.length > 1) {
    // 확인하느라 만든 세션은 닫는다 (이 세션만 — 그 사람의 다른 기기 로그인은 그대로)
    await Promise.all(matched.map((m) => m.close()))
    return { success: false, data: { choose: matched.map((m) => m.member) } }
  }

  // 한 명이면 확인할 때 받은 세션을 그대로 로그인 쿠키로 옮긴다 (로그인 요청을 한 번 더 보내지 않음)
  const supabase = await createClient()
  const { error } = await supabase.auth.setSession({
    access_token: matched[0].accessToken,
    refresh_token: matched[0].refreshToken,
  })
  if (error) {
    return { success: false, error: '로그인에 실패했습니다. 다시 시도해 주세요.' }
  }
  return { success: true }
}

// 가입 화면 휴대폰 단계: 이 번호로 가입한 회원이 있는지.
// 가입하려는 사람은 로그인 전이라 profiles 를 읽을 권한이 없어(RLS: authenticated 만) 예전에는 늘 '없음'이 나왔고,
// 비밀번호까지 두 번 정한 맨 끝에서야 '이미 가입'을 알게 됐다 → 서버 권한으로 확인한다.
// 비회원 기록은 가입하면서 회원으로 바뀌므로(signUp) 여기서는 막지 않는다.
export async function checkPhoneExists(phoneNumber: string): Promise<boolean> {
  if (!/^01[016789]\d{7,8}$/.test(phoneNumber)) return false
  const { data } = await supabaseAdmin
    .from('profiles')
    .select('id')
    .eq('phone_number', phoneNumber)
    .eq('is_guest', false)
    .limit(1)

  return (data?.length ?? 0) > 0
}

export async function adminSignIn(...args: Parameters<typeof adminSignInRun>) {
  return trackAction('admin_login', {}, adminSignInRun(...args))
}

async function adminSignInRun(formData: FormData): Promise<ActionResult> {
  const raw = {
    username: formData.get('username'),
    password: formData.get('password'),
  }

  const parsed = adminSignInSchema.safeParse(raw)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0].message }
  }

  const { username, password } = parsed.data
  const supabase = await createClient()

  const { error } = await supabase.auth.signInWithPassword({
    email: adminToEmail(username),
    password,
  })

  if (error) {
    return { success: false, error: '아이디 또는 비밀번호가 올바르지 않습니다.' }
  }

  // 관리자 role + 승인 상태 확인
  const { data: { user } } = await supabase.auth.getUser()
  if (user) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role, admin_status')
      .eq('id', user.id)
      .single()

    if (profile?.role !== 'admin') {
      await supabase.auth.signOut()
      return { success: false, error: '관리자 권한이 없습니다.' }
    }

    if (profile.admin_status === 'pending') {
      await supabase.auth.signOut()
      return { success: false, error: '관리자 승인 대기 중입니다. 기존 관리자의 승인이 필요합니다.' }
    }

    if (profile.admin_status !== 'approved') {
      await supabase.auth.signOut()
      return { success: false, error: '관리자 계정이 승인되지 않았습니다.' }
    }
  }

  return { success: true }
}

export async function adminSignUp(...args: Parameters<typeof adminSignUpRun>) {
  return trackAction('admin_sign_up', {}, adminSignUpRun(...args))
}

async function adminSignUpRun(formData: FormData): Promise<ActionResult> {
  const raw = {
    username: formData.get('username'),
    password: formData.get('password'),
    name: formData.get('name'),
  }

  const parsed = adminSignUpSchema.safeParse(raw)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0].message }
  }

  const { username, password, name } = parsed.data

  // 1. Auth 유저 생성
  const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
    email: adminToEmail(username),
    password,
    email_confirm: true,
  })

  if (authError) {
    if (authError.message.includes('already been registered')) {
      return { success: false, error: '이미 사용 중인 아이디입니다.' }
    }
    return { success: false, error: `계정 생성에 실패했습니다: ${authError.message}` }
  }

  // 2. 프로필 직접 생성 (admin + pending)
  if (authData.user) {
    const { error: profileError } = await supabaseAdmin
      .from('profiles')
      .insert({
        id: authData.user.id,
        phone_number: `admin_${username}`,
        name,
        dong_ho: '관리자',
        role: 'admin',
        admin_status: 'pending',
      })

    if (profileError) {
      await supabaseAdmin.auth.admin.deleteUser(authData.user.id)
      return { success: false, error: `프로필 생성 실패: ${profileError.message}` }
    }
  }

  return { success: true }
}

export async function getPendingAdmins() {
  const user = await getCurrentUser()
  if (!user || user.role !== 'admin' || user.admin_status !== 'approved') {
    return []
  }

  const supabase = await createClient()
  const { data } = await supabase
    .from('profiles')
    .select('id, name, created_at')
    .eq('role', 'admin')
    .eq('admin_status', 'pending')
    .order('created_at', { ascending: true })

  return data ?? []
}

export async function approveAdmin(...args: Parameters<typeof approveAdminRun>) {
  return trackAction('admin_approved', {}, approveAdminRun(...args))
}

async function approveAdminRun(adminId: string): Promise<ActionResult> {
  const user = await getCurrentUser()
  if (!user || user.role !== 'admin' || user.admin_status !== 'approved') {
    return { success: false, error: '권한이 없습니다.' }
  }

  const { error } = await supabaseAdmin
    .from('profiles')
    .update({ admin_status: 'approved' })
    .eq('id', adminId)
    .eq('role', 'admin')
    .eq('admin_status', 'pending')

  if (error) {
    return { success: false, error: '승인 처리에 실패했습니다.' }
  }

  return { success: true }
}

export async function rejectAdmin(...args: Parameters<typeof rejectAdminRun>) {
  return trackAction('admin_rejected', {}, rejectAdminRun(...args))
}

async function rejectAdminRun(adminId: string): Promise<ActionResult> {
  const user = await getCurrentUser()
  if (!user || user.role !== 'admin' || user.admin_status !== 'approved') {
    return { success: false, error: '권한이 없습니다.' }
  }

  // Auth 계정 삭제 (Service Role)
  const { error: authError } = await supabaseAdmin.auth.admin.deleteUser(adminId)
  if (authError) {
    return { success: false, error: '계정 삭제에 실패했습니다.' }
  }

  return { success: true }
}

// 관리자: 주민 PIN(비밀번호) 재설정
export async function adminResetResidentPin(...args: Parameters<typeof adminResetResidentPinRun>) {
  return trackAction('member_pin_reset', {}, adminResetResidentPinRun(...args))
}

async function adminResetResidentPinRun(userId: string, newPin: string): Promise<ActionResult> {
  const user = await getCurrentUser()
  if (!user || user.role !== 'admin' || user.admin_status !== 'approved') {
    return { success: false, error: '권한이 없습니다.' }
  }

  if (!/^\d{4}$/.test(newPin)) {
    return { success: false, error: 'PIN은 숫자 4자리여야 합니다.' }
  }

  // 대상이 주민인지 확인
  const { data: target } = await supabaseAdmin
    .from('profiles')
    .select('id, role')
    .eq('id', userId)
    .single()

  if (!target) {
    return { success: false, error: '존재하지 않는 사용자입니다.' }
  }
  if (target.role === 'admin') {
    return { success: false, error: '관리자 계정은 이 기능으로 재설정할 수 없습니다.' }
  }

  // Supabase Auth 비밀번호 갱신 (Service Role)
  const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, {
    password: pinToPassword(newPin),
  })

  if (error) {
    return { success: false, error: 'PIN 재설정에 실패했습니다.' }
  }

  return { success: true }
}

export async function signOut(...args: Parameters<typeof signOutRun>) {
  return trackAction('logout', { method: 'button' }, signOutRun(...args))
}

async function signOutRun(): Promise<void> {
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect('/login')
}

export async function adminSignOut(...args: Parameters<typeof adminSignOutRun>) {
  return trackAction('admin_logout', {}, adminSignOutRun(...args))
}

async function adminSignOutRun(): Promise<void> {
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect('/admin/login')
}

export async function getCurrentUser() {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single()

  return profile
}
