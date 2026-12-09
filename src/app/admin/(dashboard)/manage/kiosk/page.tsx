"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Check, Copy, ExternalLink } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { QrCodeSvg } from "@/components/qr-code";
import { getLibrarySettings } from "@/app/actions/settings";
import { KIOSK_PLAY_URL, buildKioskSetupUrl, isKioskReachable, kioskLibraryOrigin } from "@/lib/kiosk-setup";
import { cn } from "@/lib/utils";
import { LoadingBlock, ManageHead } from "../_parts";

const STEPS = [
  {
    title: "태블릿에 앱 설치",
    desc: "구글 플레이에서 '책빌리지 키오스크'를 찾아 설치해요.",
  },
  {
    title: "앱에서 'QR 로 연결' 누르기",
    desc: "앱을 처음 열면 나오는 '도서관 연결' 화면에 있어요.",
  },
  {
    title: "이 화면의 QR 찍기",
    desc: "태블릿 카메라로 찍으면 우리 도서관 이름이 나와요. 맞으면 '다음'을 눌러요.",
  },
];

export default function KioskConnectPage() {
  const [origin, setOrigin] = useState("");
  const [name, setName] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    getLibrarySettings().then((s) => {
      setName([s.apartment_name, s.og_title].map((v) => (v ?? "").trim()).find(Boolean) ?? "");
      setOrigin(kioskLibraryOrigin(window.location.origin));
      setLoaded(true);
    });
  }, []);

  const reachable = origin ? isKioskReachable(origin) : false;
  const qrValue = origin ? buildKioskSetupUrl(origin, name) : "";
  // 태블릿에 손으로 칠 때는 https:// 를 빼고 쳐도 된다(앱이 붙여 준다)
  const typed = origin.replace(/^https?:\/\//, "");

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(origin);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // 복사가 막힌 브라우저에서는 화면의 주소를 보고 직접 친다
    }
  }

  return (
    <div>
      <ManageHead
        title="키오스크 연결"
        desc="태블릿을 셀프 대출대로 쓰는 '책빌리지 키오스크' 앱을 우리 도서관에 연결해요."
      />

      {!loaded ? (
        <LoadingBlock />
      ) : (
        <div className="grid max-w-6xl items-start gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
          <Card>
            <CardHeader>
              <CardTitle>연결 QR</CardTitle>
              <CardDescription>키오스크 앱의 &lsquo;QR 로 연결&rsquo;에서 이 QR 을 찍어요.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="sheet mx-auto w-full max-w-[22rem] bg-white p-4">
                <QrCodeSvg value={qrValue} className="aspect-square w-full" />
              </div>
              <div className="text-center">
                {name && <p className="text-lg font-extrabold tracking-[-0.03em]">{name}</p>}
                <p className="text-sm text-muted-foreground">
                  휴대폰 카메라로 찍으면 도서관 첫 화면이 열려요. 연결은 키오스크 앱에서만 돼요.
                </p>
              </div>
              {!reachable && (
                <p role="status" className="flex items-start gap-1.5 text-sm font-semibold text-ink-danger">
                  <AlertCircle className="mt-0.5 size-4 shrink-0" />
                  지금 주소는 내 컴퓨터에서만 열리는 주소라 태블릿에서 연결할 수 없어요. 실제 도서관 주소(https://…)로
                  들어와서 다시 열어 주세요.
                </p>
              )}
            </CardContent>
          </Card>

          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>연결하는 순서</CardTitle>
              </CardHeader>
              <CardContent>
                <ol>
                  {STEPS.map((step, i) => (
                    <li
                      key={step.title}
                      className="flex items-start gap-4 border-b border-hairline py-4 first:pt-0 last:border-b-0 last:pb-0"
                    >
                      <span className="num flex size-11 shrink-0 items-center justify-center rounded-full border border-line bg-brand-soft text-xl">
                        {i + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-[1.05rem] font-bold tracking-[-0.02em]">{step.title}</p>
                        <p className="mt-0.5 text-sm text-muted-foreground">{step.desc}</p>
                        {i === 0 && (
                          <a
                            href={KIOSK_PLAY_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={cn(buttonVariants({ variant: "outline" }), "mt-3 gap-1.5")}
                          >
                            <ExternalLink className="size-4" />
                            구글 플레이에서 보기
                          </a>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              </CardContent>
            </Card>

            <Card variant="panel">
              <CardHeader>
                <CardTitle>QR 을 찍기 어려울 때</CardTitle>
                <CardDescription>
                  앱의 &lsquo;도서관 주소&rsquo; 칸에 아래 주소를 그대로 쳐도 연결돼요.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="sheet break-all px-4 py-3 text-2xl font-extrabold tracking-[-0.02em] sm:text-3xl">
                  {typed}
                </p>
                <Button variant="outline" onClick={copyAddress}>
                  {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                  {copied ? "복사했어요" : "주소 복사"}
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
