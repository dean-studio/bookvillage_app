import Link from "next/link";
import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { getPublicSettings } from "@/app/actions/settings";
import { KioskDeviceRedirect } from "@/components/kiosk-device-redirect";
import { KIOSK_APP_COOKIE, isKioskAppRequest } from "@/lib/kiosk-app";

export default async function Home() {
  const settings = await getPublicSettings();
  // 홈 화면 리더기 모드: 대여하기 화면에서 카드 찍기 → 책 찍기
  if (settings.kiosk_mode === "on") redirect("/rent");
  const kioskByDevice = settings.kiosk_mode === "device";
  const allowSignup = settings.signup_mode !== "admin_only";
  const name = settings.apartment_name || "작은도서관";
  const logoUrl = settings.logo_url || "/logo.png";
  // 키오스크 앱(태블릿)에서는 카카오톡 문의를 열 수 없으니 숨긴다
  const kioskApp = isKioskAppRequest((await headers()).get("user-agent"), (await cookies()).get(KIOSK_APP_COOKIE)?.value);
  const kakaoChannelId = kioskApp ? null : settings.kakao_channel_id;

  return (
    <div className="flex h-dvh flex-col bg-background">
      {kioskByDevice && <KioskDeviceRedirect />}
      {kakaoChannelId && (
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

      <div className="flex flex-1 flex-col items-center justify-center px-6">
        <div className="flex w-full max-w-sm flex-col items-center">
          {/* 로고 */}
          <div className="mb-[3vh] flex flex-col items-center gap-[2vh]">
            <img
              src={logoUrl}
              alt={name}
              className="size-[clamp(8rem,32vw,13rem)] object-contain"
            />
            <p className="text-center text-[clamp(1.05rem,2.8vw,1.35rem)] font-light tracking-[-0.035em] text-foreground">
              우리 동네 작은도서관
            </p>
          </div>

          {/* 버튼 2개 */}
          <div className="flex w-full flex-col gap-[2vh]">
            <Link
              href="/login"
              className="flex h-[8vh] min-h-16 items-center justify-center rounded-full bg-primary text-[clamp(1.3rem,3.5vw,1.8rem)] font-bold tracking-[-0.03em] text-primary-foreground transition-transform hover:bg-primary/85 active:scale-95"
            >
              로그인
            </Link>
            {allowSignup && (
              <Link
                href="/login?signup=1"
                className="flex h-[8vh] min-h-16 items-center justify-center rounded-full border-[1.5px] border-line bg-card text-[clamp(1.3rem,3.5vw,1.8rem)] font-bold tracking-[-0.03em] text-foreground transition-transform hover:bg-accent active:scale-95"
              >
                회원가입
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
