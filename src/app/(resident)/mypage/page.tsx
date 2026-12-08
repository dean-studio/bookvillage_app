"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import {
  CheckCircle2,
  AlertTriangle,
  LogOut,
  Bell,
  Candy,
  ChevronRight,
  Clock,
  FileText,
  ShieldCheck,
  Megaphone,
  BookHeart,
  GraduationCap,
} from "lucide-react";
import { signOut } from "@/app/actions/auth";
import { getMyPageData } from "@/app/actions/mypage";
import { getUnreadNoticeCount } from "@/app/actions/notices";
import { getPublicSettings } from "@/app/actions/settings";
import { getMyArReading } from "@/app/actions/academy";
import { isAcademy, isFlagOn } from "@/lib/site-mode";
import { PrivacyTermsModal } from "@/components/privacy-terms-modal";
import { useQuery } from "@tanstack/react-query";
import { useIsKioskApp } from "@/lib/use-kiosk-app";

export default function MyPage() {
  const kioskApp = useIsKioskApp();
  const router = useRouter();
  const [termsOpen, setTermsOpen] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["mypage"],
    queryFn: getMyPageData,
  });

  const { data: unreadNotices = 0 } = useQuery({
    queryKey: ["unreadNoticeCount"],
    queryFn: getUnreadNoticeCount,
  });

  const { data: publicSettings } = useQuery({
    queryKey: ["publicSettings"],
    queryFn: getPublicSettings,
    staleTime: 1000 * 60 * 10,
  });

  const kakaoChannelId = publicSettings?.kakao_channel_id ?? "";

  // 학원 모드 + AR 사용일 때만 본인 AR 독서 기록을 읽는다 (아니면 서버 호출 없음, 카드 없음)
  const academyAr = isAcademy(publicSettings?.site_type) && isFlagOn(publicSettings, "ar_enabled");
  const { data: arReading } = useQuery({
    queryKey: ["myArReading"],
    queryFn: getMyArReading,
    enabled: academyAr,
    staleTime: 1000 * 60,
  });

  const userName = data?.userName ?? "";
  const dongHo = data?.dongHo ?? "";
  const activeCount = data?.activeCount ?? 0;
  const overdueCount = data?.overdueCount ?? 0;
  const pastCount = data?.pastCount ?? 0;
  const unreportedCount = data?.unreportedCount ?? 0;
  const reportCount = data?.reportCount ?? 0;
  const unreadNotif = data?.unreadNotif ?? 0;
  const notifCount = data?.notifCount ?? 0;
  const jellyBalance = data?.jellyBalance ?? 0;

  if (isLoading && !data) {
    return (
      <div className="flex flex-1 animate-pulse flex-col overflow-hidden">
        {/* Header skeleton */}
        <header className="shrink-0 border-b border-line bg-background px-[clamp(1rem,3vw,2rem)] py-[1.8vh]">
          <div className="flex items-center justify-between">
            <div className="space-y-2">
              <div className="h-[clamp(1.6rem,3.5vw,2.2rem)] w-24 rounded bg-secondary" />
              <div className="h-[clamp(1rem,2.2vw,1.3rem)] w-20 rounded bg-secondary" />
            </div>
            <div className="flex items-center gap-3">
              <div className="size-10 rounded-full bg-secondary" />
              <div className="h-10 w-20 rounded-full bg-secondary" />
            </div>
          </div>
        </header>
        {/* Menu skeleton */}
        <div className="flex-1 space-y-[1.5vh] px-[clamp(1rem,3vw,2rem)] py-[1.5vh]">
          <div className="h-[clamp(6rem,14vh,8rem)] rounded-[14px] bg-secondary" />
          {[...Array(2)].map((_, i) => (
            <div key={i} className="h-[clamp(11rem,26vh,14rem)] rounded-[14px] bg-secondary" />
          ))}
        </div>
      </div>
    );
  }

  const menuItems = [
    {
      href: "/mypage/rentals",
      icon: Clock,
      label: "대여중 도서",
      badge: activeCount > 0 ? `${activeCount}권` : undefined,
      badgeVariant: overdueCount > 0 ? "destructive" as const : "default" as const,
      sub: overdueCount > 0 ? `연체 ${overdueCount}권` : undefined,
    },
    {
      href: "/mypage/returned",
      icon: CheckCircle2,
      label: "반납완료 도서",
      badge: pastCount > 0 ? `${pastCount}권` : undefined,
      badgeVariant: "secondary" as const,
    },
    {
      href: "/mypage/returned",
      icon: FileText,
      label: "독서록 쓰기",
      badge: unreportedCount > 0 ? `${unreportedCount}권` : undefined,
      badgeVariant: "brand" as const,
    },
    {
      href: "/mypage/reports",
      icon: BookHeart,
      label: "내 독서록",
      badge: reportCount > 0 ? `${reportCount}편` : undefined,
      badgeVariant: "secondary" as const,
    },
    {
      href: "/mypage/notifications",
      icon: Bell,
      label: "알림",
      badge: unreadNotif > 0 ? `${unreadNotif}` : notifCount > 0 ? `${notifCount}` : undefined,
      badgeVariant: unreadNotif > 0 ? "destructive" as const : "secondary" as const,
    },
    {
      href: "/mypage/notices",
      icon: Megaphone,
      label: "공지사항",
      badge: unreadNotices > 0 ? `${unreadNotices}` : undefined,
      badgeVariant: "destructive" as const,
    },
    {
      href: "/mypage/jelly",
      icon: Candy,
      label: "내 젤리",
      badge: `${jellyBalance.toLocaleString()}`,
      badgeVariant: "brand" as const,
    },
  ];

  // 화면 배치: 대여중 도서는 큰 카드로, 나머지는 두 묶음(책 / 소식)으로
  const rentalItem = menuItems[0];
  const menuGroups = [menuItems.slice(1, 4), menuItems.slice(4)];
  const rowClass =
    "flex w-full items-center gap-[clamp(0.8rem,2vw,1.2rem)] border-b border-hairline px-[clamp(1rem,2.5vw,1.5rem)] py-[clamp(1rem,2.1vh,1.5rem)] text-left transition-colors last:border-b-0 hover:bg-secondary active:bg-accent";
  const rowLabel = "flex-1 text-[clamp(1.1rem,2.5vw,1.4rem)] font-semibold";
  const rowIcon = "size-[clamp(1.4rem,3vw,1.7rem)] shrink-0";
  const rowChevron = "size-[clamp(1.1rem,2.5vw,1.4rem)] shrink-0 text-muted-foreground";

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {/* Header */}
      <header className="shrink-0 border-b border-line bg-background px-[clamp(1rem,3vw,2rem)] py-[1.8vh]">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-[clamp(1.6rem,3.8vw,2.3rem)] font-extrabold leading-tight tracking-[-0.045em]">{userName}</h1>
            <p className="mt-0.5 text-[clamp(1rem,2.2vw,1.3rem)] text-muted-foreground">
              {dongHo}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {/* 알림 */}
            <button
              onClick={() => router.push("/mypage/notifications")}
              aria-label="알림"
              className="relative flex size-11 items-center justify-center rounded-full border border-line bg-card active:bg-accent"
            >
              <Bell className="size-[clamp(1.3rem,3vw,1.6rem)]" />
              {unreadNotif > 0 && (
                <span className="absolute -right-1 -top-1 flex h-[clamp(1.25rem,2.4vw,1.5rem)] min-w-[clamp(1.25rem,2.4vw,1.5rem)] items-center justify-center rounded-full border border-line bg-pastel-pink px-1 text-[clamp(0.7rem,1.4vw,0.85rem)] font-bold text-black">
                  {unreadNotif}
                </span>
              )}
            </button>
            {/* 젤리 잔액 */}
            <div className="flex h-11 items-center gap-1.5 rounded-full border border-line bg-brand-soft px-[clamp(0.8rem,1.6vw,1.1rem)] text-black">
              <Candy className="size-[clamp(1.1rem,2.3vw,1.4rem)]" />
              <span className="num text-[clamp(1.2rem,2.6vw,1.5rem)]">
                {jellyBalance.toLocaleString()}
              </span>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 space-y-[clamp(0.75rem,1.6vh,1.25rem)] overflow-y-auto px-[clamp(1rem,3vw,2rem)] py-[1.5vh]">
        {/* 연체 경고 */}
        {overdueCount > 0 && (
          <div className="tone-danger flex items-center gap-3 rounded-[14px] border-[1.5px] px-4 py-3">
            <AlertTriangle className="size-[clamp(1.4rem,3vw,1.75rem)] shrink-0" />
            <p className="text-[clamp(1.05rem,2.3vw,1.3rem)] font-bold">
              연체 도서 {overdueCount}권이 있습니다
            </p>
          </div>
        )}

        {/* AR 독서 (학원 + AR 사용 + 본인 기록이 있을 때만) */}
        {academyAr && arReading && (
          <div className="sheet space-y-3 px-4 py-3">
            <div className="flex items-center gap-2">
              <GraduationCap className="size-[clamp(1.2rem,2.5vw,1.5rem)] shrink-0" />
              <p className="text-[clamp(1.05rem,2.2vw,1.3rem)] font-bold">AR 독서</p>
              {(arReading.zpd_low !== null || arReading.zpd_high !== null) && (
                <span className="ml-auto rounded-full border border-line bg-pastel-blue px-2.5 py-0.5 text-[clamp(0.85rem,1.8vw,1.05rem)] font-semibold text-black">
                  내 레벨 {arReading.zpd_low === null ? "?" : arReading.zpd_low.toFixed(1)} ~ {arReading.zpd_high === null ? "?" : arReading.zpd_high.toFixed(1)}
                </span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2 border-t border-hairline pt-3 text-center">
              <div>
                <p className="num text-[clamp(1.5rem,3.4vw,2rem)]">{arReading.passedCount}권</p>
                <p className="mt-1 text-[clamp(0.85rem,1.7vw,1rem)] text-muted-foreground">퀴즈 통과</p>
              </div>
              <div>
                <p className="num text-[clamp(1.5rem,3.4vw,2rem)] text-ink-info">{arReading.totalPoints.toFixed(1)}</p>
                <p className="mt-1 text-[clamp(0.85rem,1.7vw,1rem)] text-muted-foreground">포인트</p>
              </div>
              <div>
                <p className="num text-[clamp(1.5rem,3.4vw,2rem)]">{arReading.totalWords.toLocaleString()}</p>
                <p className="mt-1 text-[clamp(0.85rem,1.7vw,1rem)] text-muted-foreground">읽은 단어</p>
              </div>
            </div>
          </div>
        )}

        {/* 메뉴 리스트 */}
        <nav className="space-y-[clamp(0.75rem,1.6vh,1.25rem)]">
          {/* 대여중 도서: 가장 자주 보는 것이라 크게 */}
          <button
            onClick={() => router.push(rentalItem.href)}
            className="flex w-full items-center gap-[clamp(0.9rem,2.2vw,1.4rem)] rounded-[14px] border-[1.5px] border-line bg-brand-soft px-[clamp(1.1rem,3vw,1.75rem)] py-[clamp(1.1rem,2.6vh,1.75rem)] text-left text-black transition-transform active:scale-[0.99]"
          >
            <span className="flex size-[clamp(3rem,8vw,4rem)] shrink-0 items-center justify-center rounded-full border border-line bg-card text-foreground">
              <rentalItem.icon className="size-[clamp(1.5rem,4vw,2rem)]" strokeWidth={1.75} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[clamp(1.2rem,2.8vw,1.6rem)] font-extrabold tracking-[-0.03em]">{rentalItem.label}</span>
              {rentalItem.sub && (
                <span className="mt-1 inline-flex rounded-full border border-line bg-pastel-pink px-2.5 py-0.5 text-[clamp(0.9rem,1.9vw,1.05rem)] font-bold">
                  {rentalItem.sub}
                </span>
              )}
            </span>
            <span className="flex shrink-0 items-baseline text-[clamp(1.05rem,2.3vw,1.3rem)] font-bold">
              <span className="num mr-0.5 text-[clamp(2.5rem,7vw,3.5rem)]">{activeCount}</span>권
            </span>
            <ChevronRight className="size-[clamp(1.2rem,2.5vw,1.5rem)] shrink-0" />
          </button>

          {menuGroups.map((group, gi) => (
            <div key={gi} className="sheet overflow-hidden">
              {group.map((item) => (
                <button
                  key={item.label}
                  onClick={() => router.push(item.href)}
                  className={rowClass}
                >
                  <item.icon className={rowIcon} strokeWidth={1.75} />
                  <span className={rowLabel}>{item.label}</span>
                  {item.badge && (
                    <Badge
                      variant={item.badgeVariant}
                      className="h-auto px-2.5 py-0.5 text-[clamp(0.9rem,1.8vw,1.05rem)]"
                    >
                      {item.badge}
                    </Badge>
                  )}
                  <ChevronRight className={rowChevron} />
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div className="sheet overflow-hidden">
          {/* 카카오톡 문의 (키오스크 앱에서는 열 수 없으니 숨김) */}
          {kakaoChannelId && !kioskApp && (
            <a
              href={`https://pf.kakao.com/${kakaoChannelId}/chat`}
              target="_blank"
              rel="noopener noreferrer"
              className={rowClass}
            >
              <img src="/kakao_ch.png" alt="" className={rowIcon} />
              <span className={rowLabel}>카카오톡 문의</span>
              <ChevronRight className={rowChevron} />
            </a>
          )}

          {/* 개인정보 처리방침 */}
          <button
            onClick={() => setTermsOpen(true)}
            className={rowClass}
          >
            <ShieldCheck className={rowIcon} strokeWidth={1.75} />
            <span className={rowLabel}>개인정보 처리방침</span>
            <ChevronRight className={rowChevron} />
          </button>
        </div>

        {/* 로그아웃 */}
        <div className="pb-[1vh] pt-[0.5vh]">
          <button
            onClick={async () => { await signOut(); }}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full text-muted-foreground transition-colors hover:text-foreground active:bg-secondary"
          >
            <LogOut className="size-[clamp(1.2rem,2.5vw,1.5rem)]" />
            <span className="text-[clamp(1rem,2.2vw,1.3rem)] font-medium">로그아웃</span>
          </button>
        </div>
      </main>

      <PrivacyTermsModal
        open={termsOpen}
        orgName={publicSettings?.apartment_name}
        onClose={() => setTermsOpen(false)}
      />
    </div>
  );
}
