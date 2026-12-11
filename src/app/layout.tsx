import type { Metadata, Viewport } from "next";
import { Black_Han_Sans, Geist_Mono } from "next/font/google";
import localFont from "next/font/local";
import { getPublicSettings } from "@/app/actions/settings";
import { getThemeById } from "@/lib/themes";
import { siteIconPath } from "@/lib/site-icons";
import { Analytics } from "@/components/analytics";
import "./globals.css";

const pretendard = localFont({
  src: "./fonts/PretendardVariable.woff2",
  variable: "--font-sans",
  display: "swap",
  weight: "100 900",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// 로고·큰 숫자용 굵은 글꼴 (B안). 한글은 구글이 잘게 나눈 조각 중 화면에 쓰인 글자 조각만 받는다.
const display = Black_Han_Sans({
  weight: "400",
  subsets: ["latin"],
  display: "swap",
  preload: false,
  variable: "--font-bhs",
});

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getPublicSettings();

  const apartmentName = settings.apartment_name;
  const title = settings.og_title || apartmentName || "작은도서관";
  const description = settings.og_description || "스마트 작은도서관 관리 및 독서 커뮤니티";
  const ogImage = settings.og_image_url || settings.logo_url;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  const appName = process.env.NEXT_PUBLIC_APP_NAME || "자람도서관";

  return {
    ...(appUrl ? { metadataBase: new URL(appUrl) } : {}),
    title: {
      default: title,
      template: `%s | ${title}`,
    },
    description,
    // 홈 화면 추가 시 앱 이름/아이콘
    applicationName: appName,
    appleWebApp: {
      capable: true,
      title: appName,
      statusBarStyle: "default",
    },
    icons: {
      icon: siteIconPath("icon-192.png"),
      apple: siteIconPath("apple-touch-icon.png"),
    },
    openGraph: {
      title,
      description,
      ...(ogImage ? { images: [{ url: ogImage }] } : {}),
    },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const settings = await getPublicSettings();
  const theme = getThemeById(settings.color_theme || "yellow");
  const lightVars = theme && theme.id !== "yellow" ? theme.light : {};
  const darkVars = theme && theme.id !== "yellow" ? theme.dark : {};
  const styleString =
    Object.keys(lightVars).length > 0
      ? Object.entries(lightVars)
          .map(([k, v]) => `${k}:${v}`)
          .join(";")
      : undefined;
  const darkStyleString =
    Object.keys(darkVars).length > 0
      ? Object.entries(darkVars)
          .map(([k, v]) => `${k}:${v}`)
          .join(";")
      : undefined;

  return (
    <html
      lang="ko"
      className={`${pretendard.variable} ${geistMono.variable} ${display.variable} h-full antialiased`}
      data-theme={settings.color_theme || "yellow"}
      style={styleString ? (Object.fromEntries(Object.entries(lightVars)) as React.CSSProperties) : undefined}
    >
      <head>
        {darkStyleString && <style dangerouslySetInnerHTML={{ __html: `.dark{${darkStyleString}}` }} />}
        {/* 안드로이드 "홈 화면에 추가" 설치 창 이벤트를 화면이 뜨기 전에 잡아 둔다 (components/install-prompt.tsx) */}
        <script
          dangerouslySetInnerHTML={{
            __html: `window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__bvInstallEvent=e;window.dispatchEvent(new Event("bv-installable"))});`,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col bg-background text-foreground">
        {children}
        <Analytics siteType={settings.site_type} />
      </body>
    </html>
  );
}
