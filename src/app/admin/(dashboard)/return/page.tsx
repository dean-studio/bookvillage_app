"use client";

import { useState, useTransition, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  MapPin,
  CheckCircle2,
  Loader2,
  ArrowRight,
  AlertCircle,
  Camera,
  X,
  Search,
  ScanBarcode,
} from "lucide-react";
import { returnBook, getActiveRentals } from "@/app/actions/rentals";
import { ReturnArPass } from "../academy/ar-pass";
import { getPublicSettings } from "@/app/actions/settings";
import { usesReturnBox } from "@/lib/site-mode";
import { ReaderReturn } from "@/app/(resident)/rent/reader-return";

interface ReturnResult {
  book: { title: string; barcode: string };
  user: { name: string };
  location_group: string;
  location_detail: string;
  was_overdue: boolean;
  overdue_days: number;
  /** 도서반납함 지점: 주민이 이미 셀프 반납한 책 (반납 처리는 하지 않고 꽂을 곳만 안내) */
  self_returned?: { returned_at: string; by_name: string | null };
}

export default function AdminReturnPage() {
  const [barcode, setBarcode] = useState("");
  const [result, setResult] = useState<ReturnResult | null>(null);
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  // 도서반납함 지점: 리더기로 여러 권 이어서 반납(꽂을 책장 표시·음성). 대표님 12-17: "나같은 관리자도 이제 반납할때 리더기로 편하게"
  const [returnBox, setReturnBox] = useState(false);
  const [readerOpen, setReaderOpen] = useState(false);
  useEffect(() => {
    getPublicSettings().then((s) => setReturnBox(usesReturnBox(s)));
  }, []);

  // Scanner state
  const [scanning, setScanning] = useState(false);
  const scannerRef = useRef<unknown>(null);

  // 제목 검색 반납 state
  type ActiveRental = Awaited<ReturnType<typeof getActiveRentals>>[number];
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<ActiveRental[]>([]);
  const [isSearching, startSearch] = useTransition();
  const [searched, setSearched] = useState(false);

  const handleSearch = () => {
    const q = searchQuery.trim();
    if (!q) return;
    setError("");
    startSearch(async () => {
      const data = await getActiveRentals({ query: q });
      setSearchResults(data);
      setSearched(true);
    });
  };

  const handleReturn = (barcodeValue?: string) => {
    const code = barcodeValue || barcode.trim();
    if (!code) return;
    setError("");
    startTransition(async () => {
      const formData = new FormData();
      formData.set("barcode", code);

      const res = await returnBook(formData);
      if (!res.success) {
        setError(res.error || "반납 처리에 실패했습니다.");
        return;
      }
      if (res.data) {
        setResult(res.data);
        setBarcode(code);
      }
    });
  };

  const handleReset = () => {
    setBarcode("");
    setResult(null);
    setError("");
    setSearchQuery("");
    setSearchResults([]);
    setSearched(false);
  };

  // --- Scanner ---
  async function startScanning() {
    setScanning(true);
    setError("");
    setResult(null);
    try {
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import("html5-qrcode");
      const html5QrCode = new Html5Qrcode("return-barcode-reader", {
        formatsToSupport: [
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.EAN_8,
          Html5QrcodeSupportedFormats.CODE_128,
          Html5QrcodeSupportedFormats.CODE_39,
        ],
        verbose: false,
      });
      scannerRef.current = html5QrCode;

      await html5QrCode.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 250, height: 100 } },
        (decodedText: string) => {
          html5QrCode.stop().then(() => {
            scannerRef.current = null;
            setScanning(false);
            handleReturn(decodedText);
          });
        },
        () => {}
      );
    } catch {
      setError("카메라를 사용할 수 없습니다. 수동 입력을 이용해주세요.");
      setScanning(false);
    }
  }

  function stopScanning() {
    const scanner = scannerRef.current as { stop: () => Promise<void> } | null;
    if (scanner) {
      scanner.stop().then(() => { scannerRef.current = null; });
    }
    setScanning(false);
  }

  return (
    <div>
      <div className="page-head flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">반납 처리</h1>
        {returnBox && (
          <Button className="h-12 px-5 text-base font-bold" onClick={() => setReaderOpen(true)}>
            <ScanBarcode className="mr-2 size-5" />
            리더기로 이어서 반납
          </Button>
        )}
      </div>

      {readerOpen && <ReaderReturn mode="admin" firstBarcode={null} onClose={() => setReaderOpen(false)} />}

      {error && (
        <div className="tone-danger mb-5 flex items-center gap-3 rounded-[14px] border-[1.5px] p-4 text-lg font-bold">
          <AlertCircle className="size-7 shrink-0" strokeWidth={1.75} />
          {error}
        </div>
      )}

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        {/* 바코드 스캔 */}
        {!result && (
          <section className="space-y-4">
            <h2 className="section-title">도서 바코드 스캔</h2>
            {scanning ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="font-semibold">바코드 스캔 중...</p>
                  <Button variant="outline" size="sm" onClick={stopScanning}>
                    <X className="mr-1 size-4" />
                    취소
                  </Button>
                </div>
                <div
                  id="return-barcode-reader"
                  className="w-full overflow-hidden rounded-[14px] border border-line bg-black"
                  style={{ minHeight: 280 }}
                />
                <p className="text-center text-sm text-muted-foreground">
                  책 뒷면의 바코드를 카메라에 비춰주세요
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                {/* 리더기·수동 입력: 데스크톱에서는 맨 위, 휴대폰에서는 카메라 아래 */}
                <div className="order-3 flex gap-2 md:order-1">
                  <Input
                    placeholder="ISBN 또는 자체 바코드를 입력하세요"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleReturn()}
                    autoFocus
                    className="h-14 min-w-0 font-mono text-lg! placeholder:font-sans"
                  />
                  <Button
                    className="h-14 shrink-0 px-6 text-base"
                    disabled={!barcode.trim() || isPending}
                    onClick={() => handleReturn()}
                  >
                    {isPending ? (
                      <Loader2 className="mr-2 size-5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="mr-2 size-5" />
                    )}
                    반납
                  </Button>
                </div>

                <div className="order-2 flex items-center gap-2 md:hidden">
                  <div className="h-px flex-1 bg-border" />
                  <span className="text-xs text-muted-foreground">또는 수동 입력</span>
                  <div className="h-px flex-1 bg-border" />
                </div>

                {/* Mobile: large scan button */}
                <button
                  onClick={startScanning}
                  className="order-1 flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-[14px] border border-line bg-brand-soft text-black transition-colors hover:brightness-95 active:scale-[0.99] md:hidden"
                  style={{ minHeight: 160 }}
                >
                  <Camera className="size-10" strokeWidth={1.75} />
                  <span className="text-lg font-bold">바코드 스캔으로 반납</span>
                  <span className="text-xs">ISBN 또는 자체 바코드를 스캔하세요</span>
                </button>

                {/* Desktop: scan button */}
                <button
                  onClick={startScanning}
                  className="order-3 hidden w-full cursor-pointer items-center gap-4 rounded-[14px] border border-line bg-card px-5 py-4 text-left transition-colors hover:bg-accent md:flex"
                >
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-full border border-line bg-brand-soft text-black">
                    <Camera className="size-6" strokeWidth={1.75} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-base font-bold">카메라로 바코드 스캔</span>
                    <span className="block text-sm text-muted-foreground">
                      클릭하여 카메라를 열고 바코드를 스캔하세요
                    </span>
                  </span>
                </button>
              </div>
            )}
          </section>
        )}

        {/* 제목으로 검색해서 반납 */}
        {!result && !scanning && (
          <section className="space-y-4">
            <h2 className="section-title">제목으로 검색해서 반납</h2>
            <div className="flex gap-2">
              <div className="relative min-w-0 flex-1">
                <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="도서명 또는 대여자 이름으로 검색"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                  className="h-12 pl-10"
                />
              </div>
              <Button
                variant="outline"
                className="h-12 shrink-0 px-5"
                disabled={!searchQuery.trim() || isSearching}
                onClick={handleSearch}
              >
                {isSearching ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Search className="mr-2 size-4" />}
                검색
              </Button>
            </div>

            {searched && searchResults.length === 0 && !isSearching && (
              <p className="py-6 text-center text-sm text-muted-foreground">
                대여 중인 도서 중 검색 결과가 없습니다.
              </p>
            )}

            {searchResults.length > 0 && (
              <div className="sheet px-4">
                {searchResults.map((r) => (
                  <div key={r.id} className="list-row">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{r.book.title}</p>
                      <p className="truncate text-sm text-muted-foreground">
                        {r.user.name} · {r.user.dong_ho} · <span className="font-mono">{r.book.barcode}</span>
                      </p>
                    </div>
                    <Button
                      size="sm"
                      className="shrink-0"
                      disabled={isPending}
                      onClick={() => handleReturn(r.book.barcode)}
                    >
                      {isPending ? <Loader2 className="mr-1 size-4 animate-spin" /> : <CheckCircle2 className="mr-1 size-4" />}
                      반납
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* 반납 완료 + 서가 위치 안내 (inline) */}
        {result && (
          <div className="space-y-4 lg:col-span-2 lg:max-w-3xl">
            <div className="tone-ok rounded-[14px] border-[1.5px] p-5 md:p-6">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="size-9 shrink-0" strokeWidth={1.75} />
                <p className="text-xl font-extrabold tracking-[-0.035em] md:text-2xl">
                  {result.self_returned ? "셀프 반납된 책이에요" : "반납이 완료되었습니다!"}
                </p>
              </div>
              <p className="mt-3 text-lg font-bold">
                &laquo;{result.book.title}&raquo; - {result.user.name}
              </p>
              {result.self_returned && (
                <p className="mt-1 text-base">
                  {new Date(result.self_returned.returned_at).toLocaleString("ko-KR", {
                    timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit",
                  })}{" "}
                  주민이 태블릿에서 반납했어요
                  {result.self_returned.by_name ? ` (${result.self_returned.by_name} 님이 대신)` : ""}. 책장에 꽂아 주세요.
                </p>
              )}
              {result.was_overdue && (
                <Badge variant="destructive" className="mt-2">
                  {result.overdue_days}일 연체
                </Badge>
              )}
            </div>

            {/* 서가 위치 안내 (inline, always visible) */}
            <div className="sheet space-y-3 p-5">
              <div className="flex items-center gap-2 font-bold">
                <MapPin className="size-5" />
                서가 위치 안내
              </div>
              <p className="text-sm text-muted-foreground">이 책을 아래 위치에 꽂아주세요</p>
              <div className="flex flex-wrap items-stretch justify-center gap-3 py-1">
                <div className="panel flex min-w-0 flex-col justify-center px-5 py-3">
                  <p className="text-xs text-muted-foreground">서가 그룹</p>
                  <p className="text-xl font-bold">{result.location_group}</p>
                </div>
                <ArrowRight className="size-6 shrink-0 self-center text-muted-foreground" />
                <div className="flex min-w-0 flex-col justify-center rounded-[14px] border-[1.5px] border-line bg-brand-soft px-6 py-3 text-black">
                  <p className="text-xs">상세 위치</p>
                  <p className="text-3xl font-extrabold tracking-[-0.03em]">{result.location_detail}</p>
                </div>
              </div>
            </div>

            {/* 학원 + AR 사용일 때만 그려짐 (아니면 null) */}
            <ReturnArPass barcode={result.book.barcode} />

            <Button size="lg" className="h-14 w-full text-base" onClick={() => { handleReset(); startScanning(); }}>
              다음 반납 처리 (카메라 열기)
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
