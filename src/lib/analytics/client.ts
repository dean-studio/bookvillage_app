"use client";
// 브라우저에서 보내는 이용 통계(화면 이동, 화면에서만 일어나는 일). 원칙은 ./shared.ts 맨 위.
// mixpanel-browser 는 화면이 뜬 뒤 따로 받아 온다(첫 화면을 느리게 하지 않게). 그 전에 생긴 이벤트는 모아 뒀다가 보낸다.
import type { Mixpanel } from "mixpanel-browser";
import { MIXPANEL_TOKEN, hostOf, kioskAppVersion, type AnalyticsProps } from "./shared";
import { isKioskApp } from "@/lib/kiosk-app";

let mp: Mixpanel | null = null;
let loading = false;
const queue: Array<[string, AnalyticsProps]> = [];

type KioskBridge = { analyticsId?: () => string };

export function initAnalytics(siteType: string | undefined): void {
  if (!MIXPANEL_TOKEN || typeof window === "undefined" || mp || loading) return;
  loading = true;
  import("mixpanel-browser")
    .then(({ default: mixpanel }) => {
      mixpanel.init(MIXPANEL_TOKEN, {
        api_host: "https://api-js.mixpanel.com",
        persistence: "cookie",
        // vercel.app 같은 공용 도메인에는 상위 도메인 쿠키를 둘 수 없다 → 지점 주소에만
        cross_subdomain_cookie: false,
        secure_cookie: true,
        ip: false,
        track_pageview: false,
        autocapture: false,
        // 주소 전체(검색어·전화번호가 들어갈 수 있음)는 보내지 않는다. 경로는 page_view 의 path 로 따로 보낸다
        property_blacklist: ["$current_url", "$referrer", "$initial_referrer"],
        record_sessions_percent: 0,
      });
      const kiosk = isKioskApp();
      mixpanel.register({
        site: hostOf(window.location.origin),
        site_type: siteType || "apartment",
        platform: kiosk ? "kiosk_app" : "web",
        kiosk_app_version: kioskAppVersion(navigator.userAgent),
        display_mode: window.matchMedia?.("(display-mode: standalone)").matches ? "installed" : "browser",
      });
      // 키오스크 앱 안이면 앱이 쓰는 기기 ID 로 묶는다 → 앱 이벤트(잠금·화면 어둡게…)와 웹 이벤트(대출…)를 한 기기로 본다
      try {
        const id = (window as unknown as { BookvillageKiosk?: KioskBridge }).BookvillageKiosk?.analyticsId?.();
        if (id && mixpanel.get_distinct_id() !== id) mixpanel.identify(id);
      } catch {
        // 옛 앱(0.5.4 이하)은 analyticsId 가 없다
      }
      mp = mixpanel;
      for (const [e, p] of queue.splice(0)) mixpanel.track(e, p);
    })
    .catch(() => {
      loading = false;
    });
}

export function trackClient(event: string, props: AnalyticsProps = {}): void {
  if (!MIXPANEL_TOKEN || typeof window === "undefined") return;
  const p: AnalyticsProps = { ...props, source: "web" };
  if (mp) {
    try {
      mp.track(event, p);
    } catch {
      // 통계는 덤이다
    }
  } else if (queue.length < 50) {
    queue.push([event, p]);
  }
}
