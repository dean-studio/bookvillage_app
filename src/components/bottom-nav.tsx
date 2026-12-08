"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ScanBarcode, BookOpen, User } from "lucide-react";
import { cn } from "@/lib/utils";
import { getMyNotificationCount } from "@/app/actions/rentals";
import { getUnreadNoticeCount } from "@/app/actions/notices";

export function BottomNav() {
  const pathname = usePathname();
  const isRentActive = pathname.startsWith("/rent");
  const isBooksActive = pathname.startsWith("/books");
  const isMypageActive = pathname.startsWith("/mypage");
  const [notifCount, setNotifCount] = useState(0);
  const [noticeCount, setNoticeCount] = useState(0);

  useEffect(() => {
    getMyNotificationCount().then(setNotifCount).catch(() => {});
    getUnreadNoticeCount().then(setNoticeCount).catch(() => {});
  }, [pathname]);

  const totalBadge = notifCount + noticeCount;

  return (
    <nav className="shrink-0 border-t border-line bg-background relative pb-[env(safe-area-inset-bottom)]">
      <style dangerouslySetInnerHTML={{ __html: `
        @keyframes scan-pulse {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.12); }
        }
        @keyframes scan-glow {
          0%, 100% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--brand) 70%, transparent); }
          50% { box-shadow: 0 0 0 7px color-mix(in srgb, var(--brand) 0%, transparent); }
        }
        .scan-icon { animation: scan-pulse 2s ease-in-out infinite; }
        .scan-btn { animation: scan-glow 2s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) { .scan-icon, .scan-btn { animation: none; } }
      `}} />
      <ul className="flex items-end">
        {/* 도서 */}
        <li className="flex-1">
          <Link
            href="/books"
            className={cn(
              "flex min-h-14 flex-col items-center justify-center gap-[0.3vh] py-[1.5vh] tracking-[-0.02em] transition-colors",
              isBooksActive
                ? "text-foreground font-extrabold"
                : "text-muted-foreground font-medium"
            )}
          >
            <BookOpen className="size-[clamp(1.4rem,3.2vw,2.2rem)]" strokeWidth={isBooksActive ? 2.25 : 1.75} />
            <span className="text-[clamp(0.8rem,1.8vw,1.1rem)]">도서</span>
          </Link>
        </li>

        {/* 대여하기 - 가운데 동그란 버튼 */}
        <li className="flex-1 flex justify-center">
          <Link
            href="/rent"
            className="flex flex-col items-center -mt-[clamp(2rem,5vw,3.5rem)] relative"
          >
            <div
              className={cn(
                "size-[clamp(4rem,9vw,5.5rem)] rounded-full flex items-center justify-center transition-all border-[1.5px] border-line outline-4 outline-background",
                isRentActive
                  ? "bg-brand text-brand-foreground scale-110 scan-btn"
                  : "bg-primary text-primary-foreground scan-btn"
              )}
            >
              <ScanBarcode className={cn(
                "size-[clamp(1.6rem,4vw,2.6rem)]",
                "scan-icon"
              )} />
            </div>
            <span
              className={cn(
                "text-[clamp(0.8rem,1.8vw,1.1rem)] mt-[0.5vh] tracking-[-0.02em] transition-colors",
                isRentActive
                  ? "text-foreground font-extrabold"
                  : "text-muted-foreground font-medium"
              )}
            >
              대여하기
            </span>
          </Link>
        </li>

        {/* 내 서재 */}
        <li className="flex-1">
          <Link
            href="/mypage"
            className={cn(
              "flex min-h-14 flex-col items-center justify-center gap-[0.3vh] py-[1.5vh] tracking-[-0.02em] transition-colors relative",
              isMypageActive
                ? "text-foreground font-extrabold"
                : "text-muted-foreground font-medium"
            )}
          >
            <div className="relative">
              <User className="size-[clamp(1.4rem,3.2vw,2.2rem)]" strokeWidth={isMypageActive ? 2.25 : 1.75} />
              {totalBadge > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[1.1rem] h-[1.1rem] flex items-center justify-center rounded-full border border-line bg-pastel-pink text-black text-[0.6rem] font-bold px-1">
                  {totalBadge > 9 ? "9+" : totalBadge}
                </span>
              )}
            </div>
            <span className="text-[clamp(0.8rem,1.8vw,1.1rem)]">내 서재</span>
          </Link>
        </li>
      </ul>
    </nav>
  );
}
