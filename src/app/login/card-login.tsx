"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { QrCode, Loader2, AlertCircle, Camera, X } from "lucide-react";
import { useScannerInput } from "@/hooks/use-scanner-input";
import { signInByCard } from "@/app/actions/member-cards";
import { ManualScanInput } from "@/components/manual-scan-input";
import { Button } from "@/components/ui/button";

const CAMERA_ELEMENT_ID = "card-qr-reader";

type Scanner = { stop: () => Promise<void> };

// QR 회원카드 로그인
// - 공용 태블릿: 리더기로 카드를 찍으면 바로 로그인
// - 부모님 휴대폰: [카메라로 카드 찍기] → 카드 QR을 비추면 로그인 (로그인은 휴대폰에 유지됨)
export function CardLogin({ logoUrl, apartmentName }: { logoUrl: string; apartmentName: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraBlocked, setCameraBlocked] = useState(false);
  const scannerRef = useRef<Scanner | null>(null);

  const handleScan = useCallback(async (raw: string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    const result = await signInByCard(raw);
    if (result.success) {
      router.push("/rent");
      return;
    }
    setError(result.error ?? "로그인에 실패했습니다.");
    busyRef.current = false;
    setBusy(false);
  }, [router]);

  useScannerInput(handleScan);

  const stopCamera = useCallback(() => {
    const scanner = scannerRef.current;
    scannerRef.current = null;
    if (scanner) scanner.stop().catch(() => {});
  }, []);

  // 카메라 화면이 열리면 QR 읽기 시작 (화면 요소가 그려진 뒤에 시작해야 함)
  useEffect(() => {
    if (!cameraOpen) return;
    let cancelled = false;
    let decoded = false;

    (async () => {
      try {
        const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import("html5-qrcode");
        if (cancelled) return;
        const qr = new Html5Qrcode(CAMERA_ELEMENT_ID, {
          formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
          verbose: false,
        });
        scannerRef.current = qr;
        await qr.start(
          { facingMode: "environment" },
          {
            fps: 10,
            qrbox: (vw: number, vh: number) => {
              const size = Math.floor(Math.min(vw, vh) * 0.7);
              return { width: size, height: size };
            },
          },
          (text: string) => {
            if (decoded) return;
            decoded = true;
            scannerRef.current = null;
            qr.stop()
              .catch(() => {})
              .finally(() => {
                setCameraOpen(false);
                handleScan(text);
              });
          },
          () => {}
        );
        // 시작하는 사이에 화면을 닫았으면 바로 끔
        if (cancelled) stopCamera();
      } catch {
        if (!cancelled) {
          scannerRef.current = null;
          setCameraBlocked(true);
          setCameraOpen(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [cameraOpen, handleScan, stopCamera]);

  function openCamera() {
    setError(null);
    setCameraBlocked(false);
    setCameraOpen(true);
  }

  return (
    <div className="flex h-dvh flex-col items-center justify-center gap-[4vh] px-6">
      <Link href="/" className="active:opacity-70">
        <img src={logoUrl || "/logo.png"} alt={apartmentName || "도서관"} className="max-h-20 object-contain" />
      </Link>

      <div className="rounded-[2rem] border-[1.5px] border-line bg-brand-soft p-[clamp(1.5rem,5vw,3rem)]">
        <QrCode className="size-[clamp(6rem,22vw,11rem)] text-black" strokeWidth={1.5} />
      </div>

      <div className="text-center space-y-[1vh]">
        <p className="text-[clamp(1.8rem,5.5vw,3rem)] font-extrabold tracking-[-0.045em] leading-tight">회원카드를 찍어주세요</p>
        <p className="text-[clamp(1rem,2.8vw,1.4rem)] text-muted-foreground">
          리더기에 대거나, 휴대폰 카메라로 QR을 비추면 로그인돼요
        </p>
      </div>

      <Button
        className="h-[clamp(3.5rem,7vh,4.5rem)] w-full max-w-sm rounded-full text-[clamp(1.15rem,3vw,1.5rem)] font-bold"
        onClick={openCamera}
        disabled={busy}
      >
        <Camera className="mr-2 size-[clamp(1.3rem,3vw,1.7rem)]" />
        카메라로 카드 찍기
      </Button>

      <div className="min-h-[4rem] flex items-center justify-center">
        {busy ? (
          <Loader2 className="size-10 animate-spin text-foreground" />
        ) : error ? (
          <div className="flex items-center gap-2 rounded-xl tone-danger px-5 py-3 text-[clamp(1rem,2.6vw,1.3rem)] font-semibold text-black">
            <AlertCircle className="size-6 shrink-0" />
            {error}
          </div>
        ) : cameraBlocked ? (
          <div className="flex items-center gap-2 rounded-xl tone-danger px-5 py-3 text-[clamp(0.95rem,2.4vw,1.2rem)] font-semibold text-black">
            <AlertCircle className="size-6 shrink-0" />
            카메라를 쓸 수 없어요. 브라우저 설정에서 카메라를 허용해 주세요.
          </div>
        ) : null}
      </div>

      <ManualScanInput onSubmit={handleScan} placeholder="카드 코드 직접 입력 (M…)" />

      {/* 카메라로 카드 QR 찍기 */}
      {cameraOpen && (
        <div className="fixed inset-0 z-[200] flex flex-col bg-black">
          <div className="flex items-center justify-between px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3 text-white">
            <p className="text-[clamp(1.1rem,3vw,1.4rem)] font-bold">카드의 QR 코드를 네모 안에 비춰 주세요</p>
            <button
              type="button"
              aria-label="닫기"
              className="rounded-full p-2 active:bg-white/20"
              onClick={() => setCameraOpen(false)}
            >
              <X className="size-7" />
            </button>
          </div>
          <div className="flex flex-1 items-center justify-center overflow-hidden">
            <div id={CAMERA_ELEMENT_ID} className="w-full max-w-md" />
          </div>
          <div className="px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <Button
              variant="outline"
              className="h-14 w-full text-lg font-semibold"
              onClick={() => setCameraOpen(false)}
            >
              닫기
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
