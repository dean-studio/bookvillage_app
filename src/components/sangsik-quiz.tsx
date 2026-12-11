"use client";

// 상식이 독서퀴즈 칩·링크. 문제는 상식이 사이트에서 새 탭으로 푼다(링크만).
// 켜지는 조건: 사이트 유형이 아파트·학교·마을(lib/sangsik.ts) + 키오스크가 아님(키오스크 앱·키오스크 모드 기기에서는 바깥 링크를 보이지 않는다).
// 그 밖에는 아무것도 그리지 않으므로 다른 사이트 유형의 화면은 그대로다.

import { useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { getPublicSettings } from "@/app/actions/settings";
import { getSangsikQuizForBooks, type SangsikQuizMap } from "@/app/actions/sangsik";
import { isKioskDevice } from "@/lib/kiosk";
import { useIsKioskApp } from "@/lib/use-kiosk-app";
import { isSangsikQuizEnabled, resolveSangsikSiteTag, sangsikQuizUrl } from "@/lib/sangsik";
import { cn } from "@/lib/utils";
import { trackClient } from "@/lib/analytics/client";

const noop = () => () => {};
/** 브라우저에서만 아는 것: 키오스크 지정 기기인지 + 지금 호스트. 서버 렌더·첫 그림에서는 "" (= 꺼짐) */
const readClient = () => `${isKioskDevice() ? 1 : 0}|${window.location.host}`;
const readServer = () => "";

type KnownSettings = { site_type?: string; kiosk_mode?: string };

/**
 * 이 화면에서 상식이 독서퀴즈를 보여도 되는지와 from 꼬리표.
 * settings 를 넘기면(서버 화면에서 이미 읽은 경우) 설정을 다시 읽지 않는다.
 */
export function useSangsikQuiz(settings?: KnownSettings): { enabled: boolean; siteTag: string } {
  const kioskApp = useIsKioskApp();
  const client = useSyncExternalStore(noop, readClient, readServer);
  // 다른 이용자 화면과 같은 캐시 ["publicSettings"] 를 함께 쓴다
  const { data: fetched } = useQuery({
    queryKey: ["publicSettings"],
    queryFn: getPublicSettings,
    staleTime: 1000 * 60 * 10,
    enabled: !settings,
  });
  const s: KnownSettings | undefined = settings ?? fetched;
  if (!client || !s || kioskApp) return { enabled: false, siteTag: "" };

  const [kioskDevice, host] = [client.startsWith("1"), client.slice(2)];
  const kioskHere = s.kiosk_mode === "on" || (s.kiosk_mode === "device" && kioskDevice);
  if (kioskHere || !isSangsikQuizEnabled(s.site_type)) return { enabled: false, siteTag: "" };
  return { enabled: true, siteTag: resolveSangsikSiteTag(host) };
}

/**
 * 책 id 목록 → 독서퀴즈가 있는 책 표. 대여중·반납완료처럼 책 칸을 골라 읽는 목록용.
 * 꺼진 사이트·키오스크에서는 서버를 부르지 않고 빈 표를 돌려준다.
 */
export function useSangsikQuizMap(bookIds: string[]): { quizMap: SangsikQuizMap; siteTag: string } {
  const { enabled, siteTag } = useSangsikQuiz();
  const ids = [...new Set(bookIds)].sort();
  const { data } = useQuery({
    queryKey: ["sangsikQuiz", ids],
    queryFn: () => getSangsikQuizForBooks(ids),
    enabled: enabled && ids.length > 0,
    staleTime: 1000 * 60 * 10,
  });
  return { quizMap: enabled && data ? data : {}, siteTag };
}

/** 목록용 작은 칩 "독서퀴즈" (링크 아님) */
export function SangsikQuizChip({ className }: { className?: string }) {
  return (
    <Badge variant="pending" className={cn("h-auto", className)}>
      독서퀴즈
    </Badge>
  );
}

/** 상식이 퀴즈를 새 탭으로 여는 버튼 모양 링크 */
export function SangsikQuizLink({
  isbn,
  siteTag,
  count,
  label = "상식이 독서퀴즈 풀기",
  variant = "outline",
  className,
}: {
  isbn: string;
  siteTag: string;
  /** 문제 수. 있으면 "(N문제)" 를 붙인다 */
  count?: number | null;
  label?: string;
  variant?: "default" | "outline";
  className?: string;
}) {
  return (
    <a
      href={sangsikQuizUrl(isbn, siteTag)}
      target="_blank"
      rel="noopener"
      onClick={(e) => {
        e.stopPropagation();
        trackClient("sangsik_quiz_opened", { has_count: typeof count === "number" && count > 0 });
      }}
      className={cn(buttonVariants({ variant }), "gap-1.5", className)}
    >
      {label}
      {typeof count === "number" && count > 0 ? ` (${count}문제)` : ""}
      <ExternalLink className="size-[1em]" />
    </a>
  );
}
