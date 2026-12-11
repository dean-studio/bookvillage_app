"use client";

// 이용 통계: 시작 + 화면 이동(page_view). 원칙은 lib/analytics/shared.ts 맨 위.
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { initAnalytics, trackClient } from "@/lib/analytics/client";
import { areaOf, normalizePath } from "@/lib/analytics/shared";

export function Analytics({ siteType }: { siteType?: string }) {
  const pathname = usePathname();

  useEffect(() => {
    initAnalytics(siteType);
  }, [siteType]);

  useEffect(() => {
    if (!pathname) return;
    trackClient("page_view", { path: normalizePath(pathname), area: areaOf(pathname) });
  }, [pathname]);

  return null;
}
