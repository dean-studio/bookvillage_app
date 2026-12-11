// 서버 액션에서 보내는 이용 통계. 대출·반납·로그인처럼 결과가 중요한 일은 서버에서 보낸다
// (브라우저 광고 차단기에 막히지 않고, 실제로 DB 에 반영된 것만 센다). 원칙은 ./shared.ts 맨 위.
import { after } from "next/server";
import { cookies, headers } from "next/headers";
import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  MIXPANEL_COOKIE,
  MIXPANEL_TOKEN,
  hostOf,
  kioskAppVersion,
  reasonOf,
  type AnalyticsProps,
} from "./shared";

type Ctx = {
  distinct_id: string;
  device_id?: string;
  user_id?: string;
  site?: string;
  site_type?: string;
  platform: string;
  kiosk_app_version?: string;
};

// 운영 방식은 지점마다 거의 바뀌지 않으니 서버 인스턴스마다 한 번만 읽는다(쿠키에 없을 때만)
let siteTypeCache: { value: string; at: number } | null = null;
async function siteType(): Promise<string> {
  if (siteTypeCache && Date.now() - siteTypeCache.at < 10 * 60_000) return siteTypeCache.value;
  const { data } = await supabaseAdmin.from("library_settings").select("value").eq("key", "site_type").maybeSingle();
  const value = (data?.value as string | undefined) || "apartment";
  siteTypeCache = { value, at: Date.now() };
  return value;
}

async function context(): Promise<Ctx> {
  const [h, c] = await Promise.all([headers(), cookies()]);
  let stored: Record<string, unknown> = {};
  const raw = MIXPANEL_COOKIE ? c.get(MIXPANEL_COOKIE)?.value : undefined;
  if (raw) {
    try {
      stored = JSON.parse(decodeURIComponent(raw));
    } catch {
      stored = {};
    }
  }
  const ua = h.get("user-agent");
  const kv = kioskAppVersion(ua);
  const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
  return {
    distinct_id: str(stored.distinct_id) ?? `$server:${crypto.randomUUID()}`,
    device_id: str(stored.$device_id),
    user_id: str(stored.$user_id),
    site: hostOf(process.env.NEXT_PUBLIC_APP_URL) ?? h.get("host") ?? undefined,
    site_type: str(stored.site_type) ?? (await siteType().catch(() => undefined)),
    platform: kv || c.get("bv_kiosk")?.value === "1" ? "kiosk_app" : "web",
    kiosk_app_version: kv,
  };
}

async function send(event: string, props: AnalyticsProps, ctx: Ctx) {
  const properties: Record<string, unknown> = {
    token: MIXPANEL_TOKEN,
    time: Date.now(),
    $insert_id: crypto.randomUUID().replace(/-/g, ""),
    distinct_id: ctx.distinct_id,
    $device_id: ctx.device_id,
    $user_id: ctx.user_id,
    site: ctx.site,
    site_type: ctx.site_type,
    platform: ctx.platform,
    kiosk_app_version: ctx.kiosk_app_version,
    source: "server",
  };
  for (const [k, v] of Object.entries(props)) if (v !== undefined) properties[k] = v;
  for (const k of Object.keys(properties)) if (properties[k] === undefined) delete properties[k];
  // ip=0: 서버(Vercel) IP 로 위치를 추정하지 않게
  await fetch("https://api.mixpanel.com/track?ip=0", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "text/plain" },
    body: JSON.stringify([{ event, properties }]),
    signal: AbortSignal.timeout(5000),
  });
}

/** 응답을 보낸 뒤에 이벤트 하나를 보낸다. 실패해도 화면·동작에는 영향이 없다 */
export async function track(event: string, props: AnalyticsProps = {}): Promise<void> {
  if (!MIXPANEL_TOKEN) return;
  try {
    const ctx = await context();
    after(() => send(event, props, ctx).catch(() => {}));
  } catch {
    // 통계는 덤이다
  }
}

function isRedirect(e: unknown): boolean {
  const d = (e as { digest?: unknown } | null)?.digest;
  return typeof d === "string" && d.startsWith("NEXT_REDIRECT");
}

/**
 * 서버 액션 결과를 보고 이벤트를 남긴다.
 * - { success: false, error } → `${event}_failed` (reason = 안내 문구)
 * - 그 밖(성공, 값 없음, redirect) → event
 * props 를 함수로 주면 결과를 보고 속성을 정한다. null 을 돌려주면 남기지 않는다.
 */
export async function trackAction<T>(
  event: string,
  props: AnalyticsProps | ((result: T) => AnalyticsProps | null),
  run: Promise<T>,
): Promise<T> {
  let result: T;
  try {
    result = await run;
  } catch (e) {
    if (isRedirect(e)) await track(event, typeof props === "function" ? {} : props);
    throw e;
  }
  const r = result as unknown as { success?: unknown; error?: unknown } | null;
  if (r && typeof r === "object" && r.success === false) {
    await track(`${event}_failed`, { ...(typeof props === "function" ? {} : props), reason: reasonOf(r.error) });
  } else {
    const p = typeof props === "function" ? props(result) : props;
    if (p) await track(event, p);
  }
  return result;
}
