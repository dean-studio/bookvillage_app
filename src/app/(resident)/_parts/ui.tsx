"use client";

import type { ReactNode } from "react";
import { BookOpen, ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";

// 이용자 화면(묶음 A)에서만 쓰는 작은 화면 부품. 데이터·동작은 없다.

/** 하위 화면의 붙박이 머리: 뒤로 가기 + 제목 (+ 개수 뱃지 등) */
export function SubHeader({
  title,
  onBack,
  backLabel = "뒤로 가기",
  backIcon,
  children,
}: {
  title: string;
  onBack: () => void;
  backLabel?: string;
  backIcon?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="flex shrink-0 items-center gap-1 border-b border-line bg-background px-[clamp(0.5rem,2vw,1.5rem)] py-[1vh]">
      <button
        onClick={onBack}
        aria-label={backLabel}
        className="flex size-11 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-secondary active:bg-accent"
      >
        {backIcon ?? <ChevronLeft className="size-[clamp(1.5rem,3vw,1.8rem)]" />}
      </button>
      <h1 className="min-w-0 truncate text-[clamp(1.3rem,3vw,1.8rem)] font-extrabold tracking-[-0.04em]">{title}</h1>
      {children}
    </header>
  );
}

/** 책 표지: 검정 외곽선. 표지가 없으면 패널색 + 책 아이콘 */
export function BookCover({
  src,
  alt,
  className,
  iconClassName = "size-[clamp(1.5rem,3.5vw,2.2rem)]",
}: {
  src: string | null | undefined;
  alt: string;
  /** 크기 클래스(w-…, h-…) */
  className?: string;
  iconClassName?: string;
}) {
  if (src) {
    return (
      <img src={src} alt={alt} className={cn("shrink-0 rounded-md border border-line bg-secondary object-cover", className)} />
    );
  }
  return (
    <div className={cn("flex shrink-0 items-center justify-center rounded-md border border-line bg-secondary", className)}>
      <BookOpen className={cn("text-muted-foreground", iconClassName)} strokeWidth={1.5} />
    </div>
  );
}
