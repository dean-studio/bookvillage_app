import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// 두벌식 한글 자모 → 대응 영문 키 매핑
// (바코드 리더기가 한글 IME 상태에서 입력하면 BV → ㅠㅍ 처럼 자모로 찍히는 문제 복원용)
const HANGUL_TO_QWERTY: Record<string, string> = {
  ㅂ: "q", ㅈ: "w", ㄷ: "e", ㄱ: "r", ㅅ: "t", ㅛ: "y", ㅕ: "u", ㅑ: "i", ㅐ: "o", ㅔ: "p",
  ㅁ: "a", ㄴ: "s", ㅇ: "d", ㄹ: "f", ㅎ: "g", ㅗ: "h", ㅓ: "j", ㅏ: "k", ㅣ: "l",
  ㅋ: "z", ㅌ: "x", ㅊ: "c", ㅍ: "v", ㅠ: "b", ㅜ: "n", ㅡ: "m",
  ㅃ: "Q", ㅉ: "W", ㄸ: "E", ㄲ: "R", ㅆ: "T", ㅒ: "O", ㅖ: "P",
}

// 완성형 한글(가~힣)이나 자모가 섞여 들어온 바코드 입력을 영문/숫자로 복원
export function hangulToLatinKeys(input: string): string {
  let out = ""
  for (const ch of input) {
    // 완성형 한글은 자모로 분해
    const code = ch.charCodeAt(0)
    if (code >= 0xac00 && code <= 0xd7a3) {
      const idx = code - 0xac00
      const cho = Math.floor(idx / 588)
      const jung = Math.floor((idx % 588) / 28)
      const jong = idx % 28
      const CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"
      const JUNG = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ"
      const JONG = " ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ"
      for (const jamo of [CHO[cho], JUNG[jung], JONG[jong]]) {
        if (jamo && jamo !== " ") out += HANGUL_TO_QWERTY[jamo] ?? jamo
      }
    } else if (HANGUL_TO_QWERTY[ch]) {
      out += HANGUL_TO_QWERTY[ch]
    } else {
      out += ch
    }
  }
  return out
}

const HANGUL_RE = /[\u3131-\u318E\uAC00-\uD7A3]/

// 대출·반납에서 찍은 책 바코드 정리. 리더기가 한글 입력 상태로 찍은 값(BV000068 → ㅠㅍ000068)만 영문 대문자로 되돌린다.
// 한글이 없으면 앞뒤 공백만 지운다(이미 쓰고 있는 바코드의 대소문자는 건드리지 않음). 12-30 한승희 대출 실패
export function normalizeBookBarcode(input: string): string {
  const s = input.trim()
  return HANGUL_RE.test(s) ? hangulToLatinKeys(s).toUpperCase() : s
}
