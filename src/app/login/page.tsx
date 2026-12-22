"use client";

import { useState, useTransition, useEffect, type PointerEvent as ReactPointerEvent, type MouseEvent as ReactMouseEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { signIn, signInByDongHo, signUp, checkPhoneExists, type DongHoMember } from "@/app/actions/auth";
import { ALREADY_REGISTERED_MESSAGE } from "@/lib/validations/auth";
import { trackClient } from "@/lib/analytics/client";
import { getPublicSettings } from "@/app/actions/settings";
import { PrivacyTermsModal } from "@/components/privacy-terms-modal";
import { CardLogin } from "./card-login";
import { FamilyLogin } from "./family-login";
import { isHome, normalizeSiteType, type SiteType } from "@/lib/site-mode";
import { isKioskHere } from "@/lib/kiosk";
import { useIsKioskApp } from "@/lib/use-kiosk-app";
import { Loader2, ChevronLeft, Check, ShieldCheck, BellRing, Gift, Lock, UserPlus } from "lucide-react";

const PIN_LENGTH = 4;

// 로그인·가입 입력 흐름 (사이트 유형과 다름: 유치원·학원은 마을 흐름을 쓰고 라벨만 '반')
type LoginFlow = "apartment" | "school" | "village";

function toLoginFlow(siteType: SiteType): { flow: LoginFlow; villageLabel: string | null } {
  switch (siteType) {
    case "apartment": return { flow: "apartment", villageLabel: null };
    case "school": return { flow: "school", villageLabel: null };
    case "village": return { flow: "village", villageLabel: null };
    case "kindergarten":
    case "academy":
      return { flow: "village", villageLabel: "반" };
    default: return { flow: "apartment", villageLabel: null };
  }
}

// l-who: 같은 집에 비밀번호가 같은 가족이 여럿일 때 "누구세요?" 이름 고르기
type LoginStep = "l-dong" | "l-ho" | "pin" | "l-who";
// s-already: 이미 가입된 번호 → 로그인하러 가기·관리자 안내 (진행 단계 목록에는 없음)
type SignupStep = "s-terms" | "s-name" | "s-phone" | "s-dong" | "s-ho" | "s-pin" | "s-pin-confirm" | "s-confirm" | "s-already";
type Step = LoginStep | SignupStep;

const SIGNUP_STEPS_MAP: Record<LoginFlow, SignupStep[]> = {
  apartment: ["s-terms", "s-name", "s-phone", "s-dong", "s-ho", "s-pin", "s-pin-confirm", "s-confirm"],
  school: ["s-terms", "s-name", "s-phone", "s-dong", "s-ho", "s-pin", "s-pin-confirm", "s-confirm"],
  village: ["s-terms", "s-name", "s-phone", "s-dong", "s-pin", "s-pin-confirm", "s-confirm"],
};

export default function LoginPage() {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [step, setStep] = useState<Step>("l-dong");

  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [firstPin, setFirstPin] = useState(""); // 회원가입 PIN 1차 입력값 (재입력 검증용)
  const [name, setName] = useState("");
  const [dong, setDong] = useState("");
  const [ho, setHo] = useState("");
  const [whoChoices, setWhoChoices] = useState<DongHoMember[]>([]);
  // 로그인 비밀번호를 연달아 틀린 횟수: 2번부터 "관리자에게 말씀해 주세요" 안내
  const [loginFails, setLoginFails] = useState(0);
  // 로그인 실패 + 이 동·호에 비회원(관리실 장부로 빌린 분)이 있음 → "아직 비밀번호가 없어요, 회원가입" 안내
  const [guestHint, setGuestHint] = useState(false);

  const [siteType, setSiteType] = useState<LoginFlow>("apartment");
  const [apartmentName, setApartmentName] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [kakaoChannelId, setKakaoChannelId] = useState("");
  const [allowSignup, setAllowSignup] = useState(true);
  // 키오스크 앱(태블릿): 카카오톡 문의는 열 수 없으니 숨기고, 회원가입 버튼을 크게 보인다
  const kioskApp = useIsKioskApp();
  // 유치원·학원 유형은 마을(텍스트 1칸) 입력 흐름을 쓰고 라벨만 '반'
  const [villageLabel, setVillageLabel] = useState("지번");
  const [loginMethod, setLoginMethod] = useState("pin");
  // 가정 유형: 가족 이름 버튼 → 비밀번호 4자리 (FamilyLogin)
  const [homeSite, setHomeSite] = useState(false);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [logoReady, setLogoReady] = useState(false);

  const [agreedTerms, setAgreedTerms] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const signupSteps = SIGNUP_STEPS_MAP[siteType] ?? SIGNUP_STEPS_MAP.apartment;

  useEffect(() => {
    getPublicSettings().then((settings) => {
      if (settings.apartment_name) setApartmentName(settings.apartment_name);
      if (settings.logo_url) setLogoUrl(settings.logo_url);
      const { flow, villageLabel: label } = toLoginFlow(normalizeSiteType(settings.site_type));
      setSiteType(flow);
      setHomeSite(isHome(settings.site_type));
      if (label) setVillageLabel(label);
      if (settings.login_method) setLoginMethod(settings.login_method);
      if (settings.signup_mode === "admin_only") {
        setAllowSignup(false);
        resetToLogin();
      }
      // 홈 화면 리더기 모드에서는 대여하기 화면에서 카드로 로그인
      if (isKioskHere(settings.kiosk_mode)) router.replace("/rent");
      if (settings.kakao_channel_id) setKakaoChannelId(settings.kakao_channel_id);
      setSettingsLoaded(true);
      if (!settings.logo_url) setLogoReady(true);
    });
  }, [router]);

  // ?signup=1 로 진입하면 회원가입 모드로 시작
  useEffect(() => {
    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("signup") === "1") {
      startSignup();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function getSignupStepIndex(s: Step): number {
    return signupSteps.indexOf(s as SignupStep);
  }

  const isVillageAddress = siteType === "village" && (step === "s-dong" || step === "l-dong");
  const isTextInput = step === "s-name" || isVillageAddress;

  const isNumpadStep =
    !isTextInput && (
      step === "pin" ||
      step === "l-dong" || step === "l-ho" ||
      step === "s-phone" || step === "s-pin" || step === "s-pin-confirm" ||
      step === "s-dong" || step === "s-ho"
    );

  function handleNumberClick(num: string) {
    if (isPending) return;
    if (step === "s-phone" && phone.length < 11) {
      setPhone((prev) => prev + num);
    } else if ((step === "pin" || step === "s-pin" || step === "s-pin-confirm") && pin.length < PIN_LENGTH) {
      const newPin = pin + num;
      setPin(newPin);
      if (newPin.length === PIN_LENGTH) {
        if (step === "pin") {
          handleLogin(newPin);
        } else if (step === "s-pin") {
          // 1차 입력 완료 → 재입력 단계로
          setFirstPin(newPin);
          setPin("");
          setError(null);
          setStep("s-pin-confirm");
        } else {
          // 재입력(s-pin-confirm) 완료 → 일치 검증
          if (newPin === firstPin) {
            setError(null);
            setStep("s-confirm");
          } else {
            // 불일치: 1차 입력부터 다시
            setError("비밀번호가 일치하지 않습니다. 다시 설정해주세요.");
            setPin("");
            setFirstPin("");
            setStep("s-pin");
          }
        }
      }
    } else if ((step === "s-dong" || step === "l-dong") && dong.length < 4) {
      setDong((prev) => prev + num);
    } else if ((step === "s-ho" || step === "l-ho") && ho.length < 5) {
      setHo((prev) => prev + num);
    }
  }

  function handleDelete() {
    if (isPending) return;
    if (step === "s-phone") {
      setPhone((prev) => prev.slice(0, -1));
    } else if (step === "pin" || step === "s-pin" || step === "s-pin-confirm") {
      setPin((prev) => prev.slice(0, -1));
    } else if (step === "s-dong" || step === "l-dong") {
      setDong((prev) => prev.slice(0, -1));
    } else if (step === "s-ho" || step === "l-ho") {
      setHo((prev) => prev.slice(0, -1));
    }
  }

  function handleNext() {
    setError(null);
    setGuestHint(false);
    if (step === "s-terms") {
      if (agreedTerms) setStep("s-name");
      else setError("개인정보 수집·이용에 동의해주세요.");
    } else if (step === "l-dong") {
      if (!dong.trim()) {
        setError(getDongLabel() + "을(를) 입력해주세요.");
        return;
      }
      setStep(siteType === "village" ? "pin" : "l-ho");
    } else if (step === "l-ho") {
      if (ho.trim()) setStep("pin");
      else setError(getHoLabel() + "을(를) 입력해주세요.");
    } else if (step === "s-name") {
      if (name.trim()) setStep("s-phone");
      else setError("이름을 입력해주세요.");
    } else if (step === "s-phone") {
      if (phone.length >= 10) {
        startTransition(async () => {
          const exists = await checkPhoneExists(phone);
          if (exists) {
            showAlreadyMember("phone");
          } else {
            setStep("s-dong");
          }
        });
      } else {
        setError("휴대폰 번호를 입력해주세요.");
      }
    } else if (step === "s-dong") {
      if (!dong.trim()) {
        setError(getDongLabel() + "을(를) 입력해주세요.");
        return;
      }
      if (siteType === "village") {
        setStep("s-pin");
      } else {
        setStep("s-ho");
      }
    } else if (step === "s-ho") {
      if (ho.trim()) setStep("s-pin");
      else setError(getHoLabel() + "을(를) 입력해주세요.");
    }
  }

  function handleBack() {
    setError(null);
    setGuestHint(false);
    if (mode === "login") {
      setPin("");
      if (step === "l-who") {
        setWhoChoices([]);
        setStep("pin");
      } else if (step === "pin") {
        setStep(siteType === "village" ? "l-dong" : "l-ho");
      } else if (step === "l-ho") {
        setStep("l-dong");
      }
    } else {
      if (step === "s-already") {
        // 이미 가입 안내 → 다른 번호로 가입
        setPhone("");
        setStep("s-phone");
      } else if (step === "s-confirm") {
        // 확인 → PIN 재설정부터 다시
        setPin("");
        setFirstPin("");
        setStep("s-pin");
      } else if (step === "s-pin-confirm") {
        // 재입력 → 1차 입력으로
        setPin("");
        setFirstPin("");
        setStep("s-pin");
      } else {
        setPin("");
        setFirstPin("");
        const idx = getSignupStepIndex(step);
        if (idx > 0) {
          setStep(signupSteps[idx - 1]);
        } else {
          // 회원가입 첫 단계에서 이전 → 홈으로 이동
          router.push("/");
        }
      }
    }
  }

  function resetToLogin() {
    setMode("login");
    setStep("l-dong");
    setLoginFails(0);
    setGuestHint(false);
    setPhone("");
    setPin("");
    setFirstPin("");
    setName("");
    setDong("");
    setHo("");
    setAgreedTerms(false);
    setError(null);
  }

  function startSignup() {
    setMode("signup");
    setStep("s-terms");
    setLoginFails(0);
    setGuestHint(false);
    setPhone("");
    setPin("");
    setFirstPin("");
    setName("");
    setDong("");
    setHo("");
    setAgreedTerms(false);
    setError(null);
  }

  async function handleLogin(fullPin: string, memberId?: string) {
    setError(null);
    setGuestHint(false);
    const formData = new FormData();
    formData.set("dong_ho", formatDongHo());
    formData.set("pin", fullPin);
    if (memberId) formData.set("member_id", memberId);

    startTransition(async () => {
      const result = await signInByDongHo(formData);
      if (result.success) {
        router.push("/rent");
      } else if (result.data?.choose?.length) {
        // 같은 비밀번호를 쓰는 가족이 여럿 → 이름을 골라 다시 로그인 (입력한 비밀번호는 그대로 둔다)
        setWhoChoices(result.data.choose);
        setStep("l-who");
      } else {
        setError(result.error ?? "로그인에 실패했습니다.");
        setLoginFails((n) => n + 1);
        if (result.data?.guestHere) {
          setGuestHint(true);
          trackClient("login_guest_hint");
        }
        setPin("");
      }
    });
  }

  // 관리실 장부로 빌린 분(비회원) → 회원가입. 로그인에 넣은 동·호수는 그대로 두어 가입 때 다시 안 쳐도 되게.
  // 번호·동·호수가 장부와 같으면 가입하면서 그 기록이 회원으로 바뀐다(actions/auth.ts signUp)
  function startSignupFromGuest() {
    setMode("signup");
    setStep("s-terms");
    setPhone("");
    setPin("");
    setFirstPin("");
    setName("");
    setAgreedTerms(false);
    setLoginFails(0);
    setGuestHint(false);
    setError(null);
    trackClient("signup_from_guest_hint");
  }

  // 이미 가입된 번호: 안내 단계로. at = 휴대폰 단계에서 알았는지, 가입하기를 누르고서야 알았는지
  function showAlreadyMember(at: "phone" | "confirm") {
    setError(null);
    setPin("");
    setFirstPin("");
    setStep("s-already");
    trackClient("signup_already_member", { at });
  }

  // 이미 가입 안내 → 로그인. 가입하며 넣은 동·호수가 있으면 그대로 두고 비밀번호 단계로 바로 간다
  function goLoginFromAlready() {
    const hasAddress = !!dong.trim() && (siteType === "village" || !!ho.trim());
    setMode("login");
    setStep(hasAddress ? "pin" : "l-dong");
    setPhone("");
    setPin("");
    setFirstPin("");
    setName("");
    setAgreedTerms(false);
    setLoginFails(0);
    setError(null);
    if (!hasAddress) {
      setDong("");
      setHo("");
    }
  }

  function formatDongHo(): string {
    switch (siteType) {
      case "apartment": return `${dong}동 ${ho}호`;
      case "school": return `${dong}학년 ${ho}반`;
      case "village": return dong;
      default: return dong;
    }
  }

  async function handleSignUp(fullPin: string) {
    setError(null);
    if (fullPin.length !== PIN_LENGTH) {
      // 비밀번호가 비어 있으면 가입하기를 아무리 눌러도 안 된다 → 비밀번호 설정 단계로 돌려보낸다
      setPin("");
      setFirstPin("");
      setStep("s-pin");
      setError("비밀번호 4자리를 다시 설정해 주세요.");
      return;
    }
    const dongHo = formatDongHo();
    const formData = new FormData();
    formData.set("phone_number", phone);
    formData.set("pin", fullPin);
    formData.set("name", name);
    formData.set("dong_ho", dongHo);

    startTransition(async () => {
      const result = await signUp(formData);
      if (result.success) {
        // 방금 가입한 사람으로 바로 로그인 (동·호로 하면 같은 비밀번호 가족과 헷갈릴 수 있어 휴대폰 번호로)
        const loginData = new FormData();
        loginData.set("phone_number", phone);
        loginData.set("pin", fullPin);
        const loginResult = await signIn(loginData);
        if (loginResult.success) {
          router.push("/rent");
        } else {
          setError("가입 완료! 로그인해 주세요.");
          resetToLogin();
        }
      } else if (result.error === ALREADY_REGISTERED_MESSAGE) {
        showAlreadyMember("confirm");
      } else {
        // 입력한 비밀번호는 지우지 않는다: 예전에는 여기서 지우고 확인 화면에 그대로 둬서,
        // 가입하기를 다시 누르면 빈 비밀번호가 가 '4자리 숫자여야' 오류만 되풀이됐다(12-16 h2books)
        setError(result.error ?? "회원가입에 실패했습니다.");
      }
    });
  }

  function formatPhone(value: string, masked = false) {
    if (value.length <= 3) return value;
    if (value.length <= 7) return `${value.slice(0, 3)}-${value.slice(3)}`;
    const last = value.slice(7);
    const maskedLast = masked ? "●".repeat(last.length) : last;
    return `${value.slice(0, 3)}-${value.slice(3, 7)}-${maskedLast}`;
  }

  function getDongLabel(): string {
    switch (siteType) {
      case "apartment": return "동";
      case "school": return "학년";
      case "village": return villageLabel;
      default: return villageLabel;
    }
  }

  function getHoLabel(): string {
    switch (siteType) {
      case "apartment": return "호수";
      case "school": return "반";
      default: return "";
    }
  }

  function getTitle(): string {
    switch (step) {
      case "pin": return "비밀번호 4자리를 입력하세요";
      case "l-who": return "누구세요?";
      case "l-dong":
      case "s-dong":
        switch (siteType) {
          case "apartment": return "동을 입력하세요";
          case "school": return "학년을 입력하세요";
          case "village": return `${villageLabel}을 입력하세요`;
          default: return `${villageLabel}을 입력하세요`;
        }
      case "l-ho":
      case "s-ho":
        return siteType === "school" ? "반을 입력하세요" : "호수를 입력하세요";
      case "s-terms": return "약관에 동의해주세요";
      case "s-name": return "이름을 입력하세요";
      case "s-phone": return "휴대폰 번호를 입력하세요";
      case "s-pin": return "비밀번호 4자리를 설정하세요";
      case "s-pin-confirm": return "비밀번호를 한 번 더 입력하세요";
      case "s-confirm": return "입력한 정보를 확인해주세요";
      case "s-already": return "이미 가입된 번호예요";
      default: return "";
    }
  }

  const hasNextButton =
    step === "l-dong" || step === "l-ho" ||
    step === "s-phone" || step === "s-dong" || step === "s-ho";

  function isNextDisabled(): boolean {
    switch (step) {
      case "s-phone": return phone.length < 10;
      case "s-name": return !name.trim();
      case "l-dong":
      case "s-dong": return !dong.trim();
      case "l-ho":
      case "s-ho": return !ho.trim();
      default: return false;
    }
  }

  function getNumpadDisplay(): string {
    switch (step) {
      case "s-phone": return formatPhone(phone) || "\u00A0";
      case "l-dong":
      case "s-dong":
        if (siteType === "apartment") return dong ? `${dong}동` : "___동";
        if (siteType === "school") return dong ? `${dong}학년` : "___학년";
        return "";
      case "l-ho":
      case "s-ho":
        if (siteType === "school") return ho ? `${ho}반` : "___반";
        return ho ? `${ho}호` : "___호";
      default: return "";
    }
  }

  const signupIdx = getSignupStepIndex(step);
  const showProgress = mode === "signup" && signupIdx >= 0 && step !== "s-confirm";
  const isPinStep = step === "pin" || step === "s-pin" || step === "s-pin-confirm";
  const isPinConfirmStep = step === "s-pin-confirm";
  const isConfirmStep = step === "s-confirm";

  // 키오스크 앱(태블릿 가로) + 숫자판 단계: 왼쪽에 큰 숫자판, 오른쪽에 입력값·회원가입
  const kioskWide = kioskApp && isNumpadStep;
  // 누를 때 줄어드는 효과(scale)는 키오스크에서 뺀다: 버튼 가장자리를 누르면 손을 뗄 때
  // 손가락이 줄어든 버튼 밖에 있게 돼 눌림이 취소되곤 했다
  const numpadBtnClass = kioskWide
    ? "h-full min-h-0 rounded-2xl touch-none active:bg-muted active:brightness-90"
    : "h-[8.5vh] min-h-16 rounded-2xl transition-transform duration-75 active:scale-90 active:brightness-90";
  // 키오스크 앱 + 회원가입의 숫자판 없는 단계(약관·이름·가입 확인): 왼쪽 제목, 오른쪽 내용을 크게 2등분
  const kioskSplit = kioskApp && !isNumpadStep && (mode === "signup" || step === "l-who");
  const ks = (normal: string, kiosk: string) => (kioskSplit ? kiosk : normal);
  const stepBtn = ks("h-[8vh] min-h-16 text-[clamp(1.3rem,3vw,1.8rem)]", "h-[11vh] min-h-16 text-[clamp(1.6rem,4vh,2.2rem)]");
  const numpadNumText = kioskWide ? "text-[clamp(2.4rem,8vh,4.6rem)]" : "text-[clamp(1.6rem,4.5vw,2.8rem)]";
  const numpadWordText = kioskWide ? "text-[clamp(1.5rem,4.6vh,2.5rem)]" : "text-[clamp(1.2rem,3vw,1.8rem)]";
  // 키오스크 숫자판은 손가락이 닿는 순간 누른 것으로 친다. 태블릿에서 누르는 동안 손가락이 조금만
  // 밀려도 브라우저가 화면 끌기로 보고 탭을 취소(pointercancel)해 숫자가 안 들어가곤 했다
  // (12-08 실기기 기록: 30여 번 중 3번). 버튼은 touch-none 으로 끌기 판단을 끄고, 숫자·삭제는
  // pointerdown, 다음·이전은 그 버튼에서 손을 뗄 때(pointerup) 처리한다. 다음·이전은 같은 자리의
  // 같은 버튼이라 down 에서 단계를 바꾸면 뒤따르는 click 이 바뀐 버튼을 누르게 되기 때문이다.
  // 키보드(Enter·Space)로 누르면 click 만 오므로(detail 0) 그때만 click 으로 처리한다.
  // 휴대폰 화면(키오스크가 아닐 때)은 그대로 click.
  const numpadPress = (fn: () => void, on: "down" | "up" = "down") =>
    kioskWide
      ? {
          onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
            if (e.button !== 0) return;
            if (on === "down") fn();
            else e.currentTarget.dataset.pressed = "1";
          },
          onPointerUp: (e: ReactPointerEvent<HTMLButtonElement>) => {
            if (on !== "up" || e.currentTarget.dataset.pressed !== "1") return;
            delete e.currentTarget.dataset.pressed;
            fn();
          },
          onPointerCancel: (e: ReactPointerEvent<HTMLButtonElement>) => {
            delete e.currentTarget.dataset.pressed;
          },
          onClick: (e: ReactMouseEvent<HTMLButtonElement>) => {
            if (e.detail === 0) fn();
          },
        }
      : { onClick: fn };

  if (settingsLoaded && homeSite && loginMethod !== "qr") {
    return <FamilyLogin logoUrl={logoUrl} apartmentName={apartmentName} />;
  }

  if (settingsLoaded && loginMethod === "qr") {
    return <CardLogin logoUrl={logoUrl} apartmentName={apartmentName} />;
  }

  return (
    <div className={`flex h-dvh flex-col transition-colors duration-300 ${isPinConfirmStep ? "bg-pastel-blue/25" : ""}`}>
      {kioskApp && settingsLoaded && (mode === "signup" || (allowSignup && !kioskWide && step !== "l-who")) && (
        <div className={`flex items-center gap-3 px-[clamp(1rem,3vw,2rem)] pt-3 flex-shrink-0 ${mode === "signup" ? "justify-start" : "justify-end"}`}>
          {mode === "signup" ? (
            <Button
              variant="outline"
              className="h-[clamp(3rem,6.5vh,3.8rem)] px-[clamp(1rem,2.5vw,1.5rem)] text-[clamp(1.05rem,2.4vw,1.35rem)] font-bold"
              onClick={resetToLogin}
            >
              <ChevronLeft className="size-[clamp(1.2rem,2.6vw,1.5rem)] mr-1" />
              로그인으로
            </Button>
          ) : (
            <>
              <span className="text-[clamp(1rem,2.3vw,1.3rem)] text-muted-foreground">처음 오셨나요?</span>
              <Button
                variant="outline"
                className="h-[clamp(3.2rem,7vh,4rem)] px-[clamp(1.2rem,3vw,1.8rem)] text-[clamp(1.1rem,2.6vw,1.45rem)] font-extrabold"
                onClick={startSignup}
              >
                <UserPlus className="size-[clamp(1.2rem,2.6vw,1.5rem)] mr-2" />
                회원가입
              </Button>
            </>
          )}
        </div>
      )}
      {kakaoChannelId && settingsLoaded && !kioskApp && (
        <a
          href={`https://pf.kakao.com/${kakaoChannelId}/chat`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-center gap-2 bg-[#FEE500] py-2 text-[clamp(0.8rem,1.8vw,0.95rem)] font-semibold text-[#191919] border-b border-line hover:brightness-95 active:brightness-90 transition-all flex-shrink-0"
        >
          <img src="/kakao_ch.png" alt="" className="size-[clamp(1rem,2.2vw,1.2rem)]" />
          카카오톡 문의
        </a>
      )}
      <div
        className={
          kioskWide
            ? "flex w-full flex-row-reverse items-stretch flex-1 min-h-0 gap-[3vw] px-[clamp(1rem,2.5vw,2rem)] py-[2.5vh]"
            : kioskSplit
              ? "flex w-full flex-row items-stretch flex-1 min-h-0 gap-[4vw] px-[clamp(1.5rem,4vw,3rem)] py-[3vh]"
              : "flex w-full max-w-lg mx-auto flex-col items-center flex-1 px-6 py-[3vh]"
        }
      >
       {/* 키오스크 가로: 오른쪽 칸 (아니면 contents 라 원래 배치 그대로) */}
       <div className={kioskWide ? "relative flex-1 min-w-0 flex flex-col items-center justify-center gap-[3vh]" : "contents"}>
        {kioskWide && ((mode === "signup" && (hasNextButton || step === "s-pin-confirm")) || (mode === "login" && (step === "l-ho" || step === "pin"))) && (
          <Button
            variant="outline"
            className="absolute left-0 top-0 h-[clamp(3rem,7vh,4rem)] px-[clamp(1rem,2.4vw,1.5rem)] text-[clamp(1.1rem,2.8vh,1.45rem)] font-bold"
            onClick={handleBack}
            disabled={isPending}
          >
            <ChevronLeft className="size-[clamp(1.2rem,3vh,1.6rem)] mr-1" />
            이전
          </Button>
        )}
        {/* 상단 영역: 헤더 + 안내 + 입력 표시 */}
        <div className={ks("flex flex-col items-center gap-[2vh] flex-shrink-0", "w-[40%] flex-shrink-0 flex flex-col items-center justify-center gap-[3vh]")}>
          {/* 로고 + 아파트명: 로딩 중 스피너, 완료 후 fadeIn */}
          {!settingsLoaded ? (
            <div className="min-h-[4rem] flex items-center justify-center">
              <Loader2 className="size-6 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <Link href="/" className={`flex flex-col items-center transition-opacity duration-500 active:opacity-70 ${logoReady ? "opacity-100" : "opacity-0"}`}>
              <img
                src={logoUrl || "/logo.png"}
                alt={apartmentName || "도서관"}
                className={ks("max-h-20 object-contain", "max-h-28 object-contain")}
                onLoad={() => setLogoReady(true)}
                onError={() => setLogoReady(true)}
              />
            </Link>
          )}

          {showProgress && (
            <div className={ks("w-full max-w-sm space-y-2", "w-full max-w-md space-y-2")}>
              <p className="text-[clamp(1.2rem,3vw,1.8rem)] text-muted-foreground text-center">
                {signupIdx + 1} / {signupSteps.length}
              </p>
              <div className="w-full h-3.5 rounded-full border border-line bg-card overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${isPinConfirmStep ? "bg-pastel-blue" : "bg-brand"}`}
                  style={{ width: `${((signupIdx + 1) / signupSteps.length) * 100}%` }}
                />
              </div>
            </div>
          )}

          {isPinConfirmStep && (
            <div className="flex items-center gap-2 rounded-full tone-info px-[clamp(1rem,3vw,1.4rem)] py-[clamp(0.4rem,1vh,0.6rem)] -mb-[1vh]">
              <Check className="size-[clamp(1.1rem,2.5vw,1.4rem)] text-black" strokeWidth={3} />
              <span className="text-[clamp(0.95rem,2.3vw,1.2rem)] font-bold text-black">비밀번호 확인</span>
            </div>
          )}

          <p className={`${ks("text-[clamp(1.6rem,4vw,2.4rem)]", "text-[clamp(2.2rem,6vh,3.4rem)]")} font-extrabold tracking-[-0.045em] text-center`}>{getTitle()}</p>

          {error && !isConfirmStep && (
            <div className="w-full max-w-sm rounded-lg tone-danger px-4 py-3 text-center">
              <p className="text-[clamp(1rem,2.5vw,1.4rem)] text-black">{error}</p>
              {mode === "login" && guestHint ? (
                <>
                  <p className="mt-1.5 text-[clamp(0.95rem,2.3vw,1.25rem)] font-semibold text-black leading-snug">
                    관리실 장부에 적고 빌리셨다면 아직 비밀번호가 없어요. 회원가입에서 비밀번호를 만들면 빌린 기록이 그대로 이어져요.
                  </p>
                  {allowSignup && (
                    <Button
                      className="mt-2.5 h-[clamp(2.8rem,6vh,3.4rem)] w-full text-[clamp(1.05rem,2.5vw,1.3rem)] font-bold"
                      onClick={startSignupFromGuest}
                    >
                      <UserPlus className="size-[clamp(1.1rem,2.4vw,1.4rem)] mr-2" />
                      회원가입하고 비밀번호 만들기
                    </Button>
                  )}
                </>
              ) : (
                mode === "login" && loginFails >= 2 && (
                  <p className="mt-1.5 text-[clamp(0.95rem,2.3vw,1.25rem)] font-semibold text-black">
                    비밀번호가 기억나지 않으면 도서관 관리자에게 말씀해 주세요. 새 비밀번호로 바꿔 드려요.
                  </p>
                )
              )}
            </div>
          )}

          {isPending && !isConfirmStep && (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="size-6 animate-spin" />
              <span className="text-[clamp(1rem,2.5vw,1.4rem)]">처리 중...</span>
            </div>
          )}
        </div>

        {/* 중간 영역: 값 표시 (flex-1로 남은 공간 차지) */}
        <div className={ks("flex flex-1 items-center justify-center w-full", "flex flex-1 min-w-0 items-center justify-center")}>
          {/* 텍스트 입력 (이름 + village 지번) */}
          {isTextInput && (
            <div className={ks("w-full max-w-sm space-y-[3vh]", "w-full max-w-2xl space-y-[3.5vh]")}>
              {step === "s-name" ? (
                <Input
                  placeholder="예: 홍길동"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleNext()}
                  // 키오스크: 입력칸만 두 배로(글자 자리 표시는 그대로)
                  className={ks(
                    "h-[10vh] !text-[clamp(2.5rem,7vw,4.5rem)] text-center leading-[10vh] placeholder:!text-[clamp(2.2rem,6vw,3.8rem)] placeholder:leading-[10vh]",
                    "h-[20vh] rounded-3xl border-[1.5px] !text-[clamp(3rem,8vh,5.5rem)] text-center leading-[20vh] placeholder:!text-[clamp(2.2rem,6vw,3.8rem)] placeholder:leading-[20vh]",
                  )}
                  autoFocus
                />
              ) : (
                <Input
                  placeholder="예: 300-3"
                  value={dong}
                  onChange={(e) => setDong(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleNext()}
                  className="h-[10vh] !text-[clamp(2.5rem,7vw,4.5rem)] text-center leading-[10vh] placeholder:!text-[clamp(2.2rem,6vw,3.8rem)] placeholder:leading-[10vh]"
                  autoFocus
                />
              )}
              <div className="flex gap-3">
                <Button
                  variant="outline"
                  className={`${stepBtn} flex-1`}
                  onClick={handleBack}
                >
                  <ChevronLeft className="size-6 mr-1" />
                  이전
                </Button>
                <Button
                  className={`${stepBtn} font-semibold flex-1`}
                  onClick={handleNext}
                  disabled={step === "s-name" ? !name.trim() : !dong.trim()}
                >
                  다음
                </Button>
              </div>
            </div>
          )}

          {/* 숫자 표시 (전화번호, 동, 호) */}
          {isNumpadStep && !isPinStep && (() => {
            const display = getNumpadDisplay();
            const len = display.replace(/\s/g, "").length;
            const sizeClass = len > 10
              ? "text-[clamp(1.6rem,4.5vw,2.8rem)] tracking-wider"
              : len > 6
              ? "text-[clamp(2rem,6vw,3.5rem)] tracking-wider"
              : "text-[clamp(2.5rem,8vw,5rem)] tracking-widest";
            return (
              <p className={`font-mono whitespace-nowrap transition-all duration-150 ${sizeClass}`}>
                {display}
              </p>
            );
          })()}

          {/* PIN 표시 */}
          {isPinStep && (
            <div className="flex gap-[clamp(1.5rem,4vw,2.5rem)] justify-center">
              {Array.from({ length: PIN_LENGTH }).map((_, i) => (
                <div
                  key={i}
                  className={`w-[clamp(1.5rem,4vw,2.5rem)] h-[clamp(1.5rem,4vw,2.5rem)] rounded-full border-2 transition-colors ${
                    isPinConfirmStep ? "border-line" : "border-line"
                  }`}
                  style={{
                    backgroundColor:
                      i < pin.length
                        ? isPinConfirmStep
                          ? "var(--pastel-blue)"
                          : "var(--foreground)"
                        : "transparent",
                  }}
                />
              ))}
            </div>
          )}

          {/* 누구세요? (같은 비밀번호 가족 여럿) */}
          {step === "l-who" && (
            <div className={ks("w-full max-w-sm space-y-[2.5vh]", "w-full max-w-2xl space-y-[3vh]")}>
              <p className={`${ks("text-[clamp(1rem,2.5vw,1.3rem)]", "text-[clamp(1.2rem,3vh,1.6rem)]")} text-muted-foreground text-center`}>
                같은 비밀번호를 쓰는 가족이 있어요. 내 이름을 눌러 주세요.
              </p>
              <div className="grid gap-3">
                {whoChoices.map((m) => (
                  <Button
                    key={m.id}
                    variant="outline"
                    className={`${stepBtn} font-extrabold bg-card`}
                    onClick={() => handleLogin(pin, m.id)}
                    disabled={isPending}
                  >
                    {m.name}
                  </Button>
                ))}
              </div>
              <Button variant="outline" className={`${stepBtn} w-full`} onClick={handleBack} disabled={isPending}>
                <ChevronLeft className="size-6 mr-1" />
                비밀번호 다시 입력
              </Button>
            </div>
          )}

          {/* 이미 가입된 번호: 로그인하러 가기 · 관리자 안내 */}
          {step === "s-already" && (
            <div className={ks("w-full max-w-sm space-y-[3vh]", "w-full max-w-2xl space-y-[3.5vh]")}>
              <div className="rounded-[14px] border border-line bg-card p-[clamp(1.2rem,3vw,1.8rem)] space-y-[clamp(0.8rem,1.8vh,1.2rem)] text-center">
                <p className={`${ks("text-[clamp(1.3rem,3.4vw,1.8rem)]", "text-[clamp(1.6rem,4.2vh,2.4rem)]")} font-bold font-mono tracking-wider`}>
                  {formatPhone(phone, true)}
                </p>
                <p className={`${ks("text-[clamp(1.05rem,2.6vw,1.35rem)]", "text-[clamp(1.3rem,3.3vh,1.8rem)]")} leading-snug`}>
                  이 번호로 이미 가입되어 있어요.<br />가입한 비밀번호로 로그인해 주세요.
                </p>
              </div>
              <div className="rounded-lg tone-info px-4 py-3 text-center">
                <p className={`${ks("text-[clamp(1rem,2.5vw,1.3rem)]", "text-[clamp(1.2rem,3vh,1.6rem)]")} font-semibold text-black leading-snug`}>
                  비밀번호가 기억나지 않으면 도서관 관리자에게 말씀해 주세요. 새 비밀번호로 바꿔 드려요.
                </p>
              </div>
              <div className="flex gap-3">
                <Button variant="outline" className={`${stepBtn} flex-1`} onClick={handleBack}>
                  다른 번호로 가입
                </Button>
                <Button className={`${stepBtn} font-semibold flex-1`} onClick={goLoginFromAlready}>
                  로그인하러 가기
                </Button>
              </div>
            </div>
          )}

          {/* 가입 확인 */}
          {isConfirmStep && (
            <div className={ks("w-full max-w-sm space-y-[3vh]", "w-full max-w-2xl space-y-[3.5vh]")}>
              <div className="rounded-[14px] border border-line bg-card p-[clamp(1.2rem,3vw,1.8rem)] space-y-[clamp(1rem,2vh,1.5rem)]">
                {[
                  { label: "이름", value: name },
                  { label: "휴대폰", value: formatPhone(phone) },
                  { label: siteType === "village" ? villageLabel : (siteType === "school" ? "학년/반" : "동/호"), value: formatDongHo() },
                  { label: "비밀번호", value: "●".repeat(PIN_LENGTH) },
                ].map((item) => (
                  <div key={item.label} className="flex justify-between items-center">
                    <span className={`${ks("text-[clamp(1rem,2.5vw,1.3rem)]", "text-[clamp(1.2rem,3vh,1.6rem)]")} text-muted-foreground`}>{item.label}</span>
                    <span className={`${ks("text-[clamp(1.1rem,2.8vw,1.5rem)]", "text-[clamp(1.4rem,3.6vh,2rem)]")} font-semibold`}>{item.value}</span>
                  </div>
                ))}
              </div>

              {error && (
                <div className="rounded-lg tone-danger px-4 py-3 text-center">
                  <p className="text-[clamp(1rem,2.5vw,1.4rem)] text-black">{error}</p>
                </div>
              )}

              {isPending && (
                <div className="flex items-center justify-center gap-2 text-muted-foreground">
                  <Loader2 className="size-6 animate-spin" />
                  <span className="text-[clamp(1rem,2.5vw,1.4rem)]">가입 처리 중...</span>
                </div>
              )}

              <div className="flex gap-3">
                <Button
                  variant="outline"
                  className={`${stepBtn} flex-1`}
                  onClick={handleBack}
                  disabled={isPending}
                >
                  <ChevronLeft className="size-6 mr-1" />
                  수정
                </Button>
                <Button
                  className={`${stepBtn} font-semibold flex-1`}
                  onClick={() => handleSignUp(pin)}
                  disabled={isPending}
                >
                  가입하기
                </Button>
              </div>
            </div>
          )}

          {/* 약관 동의 (회원가입 첫 단계) */}
          {step === "s-terms" && (
            <div className={ks("w-full max-w-sm space-y-[2.5vh]", "w-full max-w-2xl space-y-[3vh]")}>
              {/* 환영 헤더 */}
              <div className="flex flex-col items-center gap-[1vh]">
                <div className="flex items-center justify-center rounded-full border border-line bg-brand-soft" style={{ width: "clamp(4rem,14vw,5.5rem)", height: "clamp(4rem,14vw,5.5rem)" }}>
                  <ShieldCheck className="size-[clamp(2rem,7vw,3rem)] text-black" strokeWidth={1.75} />
                </div>
                <p className="text-[clamp(1rem,2.5vw,1.35rem)] text-muted-foreground text-center leading-snug">
                  가입 전, 개인정보 이용 안내를<br />확인해 주세요
                </p>
              </div>

              {/* 개인정보 이용 목적 요약 */}
              <div className="rounded-[14px] border border-line bg-card p-[clamp(1.1rem,3vw,1.6rem)] space-y-[clamp(0.9rem,2vh,1.3rem)]">
                {[
                  { icon: BellRing, title: "대여·연체 안내", desc: "반납일과 연체 알림을 보내드려요" },
                  { icon: Gift, title: "이벤트 참여", desc: "포인트 적립·경품 이벤트에 활용해요" },
                  { icon: Lock, title: "안전한 보관", desc: "동·호수·연락처는 도서관 운영에만 사용해요" },
                ].map((it) => (
                  <div key={it.title} className="flex items-start gap-[clamp(0.7rem,2vw,1rem)]">
                    <div className="flex-shrink-0 flex items-center justify-center rounded-lg border border-line bg-brand-soft" style={{ width: "clamp(2.4rem,6.5vw,3rem)", height: "clamp(2.4rem,6.5vw,3rem)" }}>
                      <it.icon className="size-[clamp(1.3rem,3.5vw,1.7rem)] text-black" strokeWidth={1.75} />
                    </div>
                    <div className="min-w-0">
                      <p className={`${ks("text-[clamp(1.05rem,2.6vw,1.35rem)]", "text-[clamp(1.3rem,3.2vh,1.8rem)]")} font-semibold leading-tight`}>{it.title}</p>
                      <p className={`${ks("text-[clamp(0.9rem,2.2vw,1.15rem)]", "text-[clamp(1.05rem,2.6vh,1.4rem)]")} text-muted-foreground leading-snug mt-0.5`}>{it.desc}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div
                className="flex items-center gap-3 w-full rounded-[14px] border-[1.5px] bg-card p-[clamp(1.1rem,2.5vw,1.5rem)] transition-colors"
                style={{ borderColor: agreedTerms ? "var(--primary)" : undefined }}
              >
                <button
                  type="button"
                  onClick={() => setAgreedTerms((v) => !v)}
                  className="flex items-center gap-3 flex-1 min-w-0 text-left rounded-lg active:bg-accent transition-colors"
                >
                  <span
                    className={`flex-shrink-0 flex items-center justify-center rounded-md border-2 transition-colors ${
                      agreedTerms ? "bg-primary border-primary text-primary-foreground" : "border-line bg-card"
                    }`}
                    style={kioskSplit ? { width: "clamp(2rem,5vh,2.8rem)", height: "clamp(2rem,5vh,2.8rem)" } : { width: "clamp(1.6rem,4.5vw,2.1rem)", height: "clamp(1.6rem,4.5vw,2.1rem)" }}
                  >
                    {agreedTerms && <Check className={ks("size-[clamp(1.1rem,3vw,1.5rem)]", "size-[clamp(1.4rem,3.6vh,2rem)]")} strokeWidth={3} />}
                  </span>
                  <span className={`${ks("text-[clamp(1.05rem,2.6vw,1.35rem)]", "text-[clamp(1.3rem,3.4vh,1.9rem)]")} leading-snug flex-1`}>
                    <span className="font-semibold">[필수]</span> 개인정보 수집·이용에 동의합니다
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setTermsOpen(true)}
                  className={`flex-shrink-0 underline text-muted-foreground ${ks("text-[clamp(0.85rem,2vw,1.05rem)]", "px-2 py-3 text-[clamp(1.05rem,2.6vh,1.35rem)]")}`}
                >
                  전문
                </button>
              </div>

              {error && (
                <div className="rounded-lg tone-danger px-4 py-3 text-center">
                  <p className="text-[clamp(1rem,2.5vw,1.4rem)] text-black">{error}</p>
                </div>
              )}

              <div className="flex gap-3">
                <Button
                  variant="outline"
                  className={`${stepBtn} flex-1`}
                  onClick={handleBack}
                >
                  <ChevronLeft className="size-6 mr-1" />
                  이전
                </Button>
                <Button
                  className={`${stepBtn} font-semibold flex-1`}
                  onClick={handleNext}
                  disabled={!agreedTerms}
                >
                  다음
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* 키오스크 가로: 회원가입 버튼을 오른쪽 칸에 크게 */}
        {kioskWide && mode === "login" && allowSignup && settingsLoaded && !guestHint && (
          <div className="w-full max-w-md flex flex-col items-center gap-2 pt-[2vh] border-t border-hairline">
            <span className="text-[clamp(1rem,2.4vh,1.4rem)] font-medium text-muted-foreground">처음 오셨나요?</span>
            <Button
              variant="outline"
              className="w-1/2 h-[clamp(2.75rem,5.5vh,3.25rem)] border-[1.5px] border-line bg-brand-soft text-[clamp(1.05rem,2.3vh,1.3rem)] font-extrabold tracking-[-0.03em] text-black hover:bg-brand-soft hover:brightness-95"
              onClick={startSignup}
            >
              <UserPlus className="size-[clamp(1.1rem,2.4vh,1.4rem)] mr-2" />
              회원가입
            </Button>
          </div>
        )}
       </div>

        {/* 하단 영역: 숫자패드 (화면 하단 고정) */}
        {isNumpadStep && (
          <div className={kioskWide ? "w-[56%] flex-shrink-0 flex flex-col min-h-0" : "w-full max-w-md flex-shrink-0 pb-[1vh]"}>
            {/* 이전 버튼: 회원가입 입력 단계 + 로그인 호수/비번 단계 (키오스크 가로는 오른쪽 칸 왼쪽 위) */}
            {!kioskWide && ((mode === "signup" && (hasNextButton || step === "s-pin-confirm")) || (mode === "login" && (step === "l-ho" || step === "pin"))) && (
              <button
                onClick={handleBack}
                className="flex items-center gap-1 text-[clamp(1rem,2.2vw,1.3rem)] text-muted-foreground mb-[0.5vh] px-1 active:text-foreground transition-colors"
              >
                <ChevronLeft className="size-[clamp(1rem,2.2vw,1.3rem)]" />
                이전
              </button>
            )}
            <div className={`grid grid-cols-3 ${kioskWide ? "flex-1 min-h-0 grid-rows-4 gap-[clamp(0.5rem,1.4vh,0.9rem)]" : "gap-[clamp(0.4rem,1.2vw,0.6rem)]"}`}>
              {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((num) => (
                <Button
                  key={num}
                  variant="outline"
                  className={`${numpadBtnClass} ${numpadNumText} font-semibold`}
                  {...numpadPress(() => handleNumberClick(num))}
                  disabled={isPending}
                >
                  {num}
                </Button>
              ))}
              <Button
                variant="ghost"
                className={`${numpadBtnClass} ${numpadWordText}`}
                {...numpadPress(handleDelete)}
                disabled={isPending}
              >
                삭제
              </Button>
              <Button
                variant="outline"
                className={`${numpadBtnClass} ${numpadNumText} font-semibold`}
                {...numpadPress(() => handleNumberClick("0"))}
                disabled={isPending}
              >
                0
              </Button>
              {hasNextButton ? (
                <Button
                  className={`${numpadBtnClass} ${numpadWordText} font-semibold`}
                  {...numpadPress(handleNext, "up")}
                  disabled={isNextDisabled() || isPending}
                >
                  다음
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  className={`${numpadBtnClass} ${numpadWordText}`}
                  {...numpadPress(handleBack, "up")}
                  disabled={isPending}
                >
                  이전
                </Button>
              )}
            </div>
          </div>
        )}

        {/* 회원가입 → 로그인 전환 링크 */}
        {!kioskApp && mode === "signup" && step === "s-name" && (
          <Button
            variant="link"
            className="text-[clamp(1rem,2.5vw,1.4rem)] flex-shrink-0 py-[1vh]"
            onClick={resetToLogin}
          >
            이미 회원이신가요? 로그인
          </Button>
        )}


      </div>

      {/* 개인정보 수집·이용 약관 전문 */}
      <PrivacyTermsModal
        open={termsOpen}
        orgName={apartmentName}
        onClose={() => setTermsOpen(false)}
        onAgree={() => { setAgreedTerms(true); setTermsOpen(false); }}
      />
    </div>
  );
}
