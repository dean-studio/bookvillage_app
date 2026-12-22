import { z } from 'zod'

export const signUpSchema = z.object({
  phone_number: z
    .string()
    .regex(/^01[016789]\d{7,8}$/, '유효하지 않은 휴대폰 번호 형식입니다.'),
  pin: z
    .string()
    .regex(/^\d{4}$/, '비밀번호는 4자리 숫자여야 합니다.'),
  name: z
    .string()
    .min(1, '이름을 입력해주세요.')
    .max(20, '이름은 20자 이내여야 합니다.'),
  dong_ho: z
    .string()
    .min(1, '동호수를 입력해주세요.')
    .max(20, '동호수는 20자 이내여야 합니다.'),
})

export const signInSchema = z.object({
  phone_number: z
    .string()
    .regex(/^01[016789]\d{7,8}$/, '유효하지 않은 휴대폰 번호 형식입니다.'),
  pin: z
    .string()
    .regex(/^\d{4}$/, '비밀번호는 4자리 숫자여야 합니다.'),
})

export const adminSignInSchema = z.object({
  username: z
    .string()
    .min(1, '아이디를 입력해주세요.')
    .max(50),
  password: z
    .string()
    .min(4, '비밀번호를 입력해주세요.'),
})

// 회원가입 서버 액션이 돌려주는 '이미 가입' 문구. 가입 화면은 이 문구로 알아보고 로그인 안내 화면을 띄운다.
export const ALREADY_REGISTERED_MESSAGE = '이미 가입된 휴대폰 번호입니다.'

// 동·호수 비교용: 띄어쓰기만 다른 값('101동 1201호' / '101동1201호')을 같게 본다
export function compactDongHo(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, '')
}

export function phoneToEmail(phone: string): string {
  return `${phone}@bookvillage.local`
}

export function adminToEmail(username: string): string {
  return `${username}@admin.bookvillage.local`
}

// Supabase Auth 최소 비밀번호 6자 요구 → 4자리 PIN을 패딩
export function pinToPassword(pin: string): string {
  return `bv${pin}!!`
}
