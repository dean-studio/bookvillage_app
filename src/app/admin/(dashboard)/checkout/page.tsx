"use client";

import { useState, useTransition, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  ScanBarcode,
  UserSearch,
  CheckCircle2,
  User,
  X,
  Loader2,
  AlertCircle,
  Camera,
} from "lucide-react";
import { searchResidents, checkoutBook } from "@/app/actions/rentals";

// 단계 머리: 큰 번호(Black Han Sans) + 이름. 끝난 단계는 번호가 검정 동그라미로 채워진다
function StepHead({ no, done, children }: { no: number; done: boolean; children: React.ReactNode }) {
  return (
    <h2 className="flex items-center gap-3 border-b border-line pb-2.5">
      <span
        className={cn(
          "num flex size-9 shrink-0 items-center justify-center rounded-full border border-line text-xl",
          done ? "bg-primary text-primary-foreground" : "bg-card"
        )}
      >
        {no}
      </span>
      <span className="text-lg font-extrabold tracking-[-0.035em]">{children}</span>
    </h2>
  );
}

interface Resident {
  id: string;
  name: string;
  dong_ho: string;
  phone_number: string;
}

interface CheckoutResult {
  book: { title: string; barcode: string };
  user: { name: string; dong_ho: string };
  due_date: string;
}

export default function AdminCheckoutPage() {
  const [memberSearch, setMemberSearch] = useState("");
  const [searchResults, setSearchResults] = useState<Resident[]>([]);
  const [selectedMember, setSelectedMember] = useState<Resident | null>(null);
  const [bookBarcode, setBookBarcode] = useState("");
  const [checkoutResult, setCheckoutResult] = useState<CheckoutResult | null>(null);
  const [error, setError] = useState("");
  const [isSearching, startSearching] = useTransition();
  const [isCheckingOut, startCheckout] = useTransition();

  // Scanner state
  const [scanning, setScanning] = useState(false);
  const scannerRef = useRef<unknown>(null);

  const handleMemberSearch = () => {
    if (!memberSearch.trim()) return;
    setError("");
    startSearching(async () => {
      const result = await searchResidents(memberSearch.trim());
      if (!result.success) {
        setError(result.error);
        return;
      }
      setSearchResults(result.data);
    });
  };

  const handleCheckout = (barcodeValue?: string) => {
    const code = barcodeValue || bookBarcode.trim();
    if (!selectedMember || !code) return;
    setError("");
    startCheckout(async () => {
      const formData = new FormData();
      formData.set("user_id", selectedMember.id);
      formData.set("barcode", code);

      const result = await checkoutBook(formData);
      if (!result.success) {
        setError(result.error || "대출 처리에 실패했습니다.");
        return;
      }
      if (result.data) {
        setCheckoutResult({
          book: result.data.book,
          user: result.data.user,
          due_date: result.data.due_date,
        });
      }
    });
  };

  const handleReset = () => {
    setMemberSearch("");
    setSearchResults([]);
    setSelectedMember(null);
    setBookBarcode("");
    setCheckoutResult(null);
    setError("");
  };

  // --- Scanner ---
  async function startScanning() {
    setScanning(true);
    setError("");
    try {
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import("html5-qrcode");
      const html5QrCode = new Html5Qrcode("checkout-barcode-reader", {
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
            setBookBarcode(decodedText);
            handleCheckout(decodedText);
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

  if (checkoutResult) {
    return (
      <div className="max-w-3xl">
        <div className="page-head">
          <h1 className="page-title">대출 처리</h1>
        </div>
        <div className="tone-ok rounded-[14px] border-[1.5px] p-5 md:p-7">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="size-9 shrink-0" strokeWidth={1.75} />
            <p className="text-xl font-extrabold tracking-[-0.035em] md:text-2xl">
              대출이 완료되었습니다!
            </p>
          </div>
          <div className="mt-4 rounded-[10px] border border-line bg-card px-4">
            <div className="list-row">
              <span className="shrink-0 text-sm text-muted-foreground">대출자</span>
              <p className="min-w-0 text-right">
                <span className="font-bold">{checkoutResult.user.name}</span>{" "}
                <span className="text-sm text-muted-foreground">
                  ({checkoutResult.user.dong_ho})
                </span>
              </p>
            </div>
            <div className="list-row">
              <span className="shrink-0 text-sm text-muted-foreground">도서</span>
              <p className="min-w-0 text-right font-bold">
                &laquo;{checkoutResult.book.title}&raquo;
              </p>
            </div>
            <div className="list-row">
              <span className="shrink-0 text-sm text-muted-foreground">반납 기한:</span>
              <span className="num text-2xl">
                {new Date(checkoutResult.due_date).toLocaleDateString("ko-KR")}
              </span>
            </div>
          </div>
          <Button size="lg" onClick={handleReset} className="mt-5 w-full">
            다음 대출 처리
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="page-head">
        <h1 className="page-title">대출 처리</h1>
      </div>

      {error && (
        <div className="tone-danger mb-5 flex items-center gap-3 rounded-[14px] border-[1.5px] p-4 text-lg font-bold">
          <AlertCircle className="size-7 shrink-0" strokeWidth={1.75} />
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2 lg:gap-8">
        {/* Step 1: 주민 선택 */}
        <section className="space-y-4">
          <StepHead no={1} done={!!selectedMember}>
            주민 선택
          </StepHead>
          {selectedMember ? (
            <div className="flex items-center justify-between gap-3 rounded-[14px] border-[1.5px] border-line bg-accent p-4 text-accent-foreground">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex size-12 shrink-0 items-center justify-center rounded-full border border-line bg-card text-card-foreground">
                  <User className="size-6" strokeWidth={1.75} />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xl font-extrabold tracking-[-0.03em]">
                    {selectedMember.name}
                  </p>
                  <p className="truncate text-sm">
                    {selectedMember.dong_ho} · {selectedMember.phone_number}
                  </p>
                </div>
              </div>
              <Button
                variant="outline"
                size="icon"
                className="icon-btn size-11 shrink-0"
                onClick={() => setSelectedMember(null)}
              >
                <X className="size-5" />
              </Button>
            </div>
          ) : (
            <>
              <div className="flex gap-2">
                <div className="relative min-w-0 flex-1">
                  <UserSearch className="absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder="이름 또는 동호수로 검색"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    onKeyDown={(e) =>
                      e.key === "Enter" && handleMemberSearch()
                    }
                    className="h-14 pl-11 text-lg!"
                    autoFocus
                  />
                </div>
                <Button
                  variant="outline"
                  onClick={handleMemberSearch}
                  disabled={isSearching}
                  className="h-14 shrink-0 px-5 text-base"
                >
                  {isSearching ? (
                    <Loader2 className="size-5 animate-spin" />
                  ) : (
                    "검색"
                  )}
                </Button>
              </div>

              {searchResults.length > 0 && (
                <div className="sheet px-4">
                  {searchResults.map((m) => (
                    <div
                      key={m.id}
                      className="list-row cursor-pointer"
                      onClick={() => {
                        setSelectedMember(m);
                        setSearchResults([]);
                      }}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex size-10 shrink-0 items-center justify-center rounded-full border border-line bg-brand-soft text-black">
                          <User className="size-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{m.name}</p>
                          <p className="truncate text-sm text-muted-foreground">{m.dong_ho}</p>
                        </div>
                      </div>
                      <Button size="sm" variant="outline" className="shrink-0">
                        선택
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </section>

        {/* Step 2: 도서 스캔 */}
        <section className={cn("space-y-4", !selectedMember && "opacity-50")}>
          <StepHead no={2} done={!!bookBarcode}>
            도서 스캔
          </StepHead>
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
                id="checkout-barcode-reader"
                className="w-full overflow-hidden rounded-[14px] border border-line bg-black"
                style={{ minHeight: 280 }}
              />
              <p className="text-center text-sm text-muted-foreground">
                책 뒷면의 바코드를 카메라에 비춰주세요
              </p>
            </div>
          ) : (
            <>
              {/* Mobile: scan button */}
              <button
                onClick={startScanning}
                disabled={!selectedMember}
                className="flex w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[14px] border border-line bg-brand-soft text-black transition-colors hover:brightness-95 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 md:hidden"
                style={{ minHeight: 120 }}
              >
                <Camera className="size-8" strokeWidth={1.75} />
                <span className="text-base font-bold">바코드 스캔</span>
                <span className="text-xs">ISBN 또는 자체 바코드</span>
              </button>

              <div className="flex items-center gap-2 md:hidden">
                <div className="h-px flex-1 bg-border" />
                <span className="text-xs text-muted-foreground">또는 수동 입력</span>
                <div className="h-px flex-1 bg-border" />
              </div>

              <div className="flex gap-2">
                <Input
                  placeholder="ISBN 또는 자체 바코드를 스캔하세요"
                  value={bookBarcode}
                  onChange={(e) => setBookBarcode(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleCheckout()}
                  disabled={!selectedMember}
                  className="h-14 min-w-0 font-mono text-lg! placeholder:font-sans"
                />
                {/* Desktop: scan button */}
                <Button
                  variant="outline"
                  disabled={!selectedMember}
                  onClick={startScanning}
                  className="icon-btn hidden size-14 shrink-0 md:flex"
                >
                  <ScanBarcode className="size-6" strokeWidth={1.75} />
                </Button>
              </div>
            </>
          )}
        </section>
      </div>

      {/* 대출 처리 버튼 */}
      <Button
        size="lg"
        className="mt-8 h-14 w-full text-lg"
        disabled={!selectedMember || !bookBarcode.trim() || isCheckingOut}
        onClick={() => handleCheckout()}
      >
        {isCheckingOut ? (
          <Loader2 className="mr-2 size-5 animate-spin" />
        ) : (
          <CheckCircle2 className="mr-2 size-5" />
        )}
        대출 처리
      </Button>
    </div>
  );
}
