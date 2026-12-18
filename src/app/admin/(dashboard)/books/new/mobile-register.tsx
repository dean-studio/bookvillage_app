"use client";

import { useState, useEffect, useRef, useTransition, useCallback } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Camera,
  Loader2,
  AlertCircle,
  CheckCircle2,
  BookPlus,
  X,
  RotateCcw,
  AlertTriangle,
  Pencil,
  Trash2,
  Flashlight,
  FlashlightOff,
  Copy,
  BookOpen,
  FileEdit,
  Check,
  ChevronRight,
} from "lucide-react";
import { getShelves } from "@/app/actions/shelves";
import { createBook, checkBarcodeExists, deleteBook } from "@/app/actions/books";
import { uploadBookCoverImage } from "@/lib/storage";
import { ArFieldsEditor, useArEnabled } from "@/components/ar-fields";
import { EMPTY_AR, appendArFields, type ArValues } from "@/lib/ar";
import { CallNumberInput, appendCallNumber, useCallNumberScheme } from "@/components/call-number";

type BookInfo = {
  title: string;
  author: string;
  publisher: string;
  cover_image: string;
  isbn: string;
  description: string;
  translators?: string;
  published_at?: string;
  price?: number;
  sale_price?: number;
  category?: string;
  kakao_url?: string;
  sale_status?: string;
  /** 청구기호. LCC 사이트면 ISBN 조회가 Open Library 의 LC 분류로 채워 준다 */
  call_number?: string;
};

type ShelfOption = {
  id: string;
  name: string;
  type: "shelf" | "label";
  color?: string;
};

type PendingBook = {
  barcode: string;
  title: string;
  author: string;
  cover_image: string;
  data: BookInfo;
};

type RegisteredBook = {
  id: string;
  title: string;
  author: string;
  cover_image: string;
  barcode: string;
  shelf: string;
};

export function MobileRegister() {
  const [scanning, setScanning] = useState(false);
  const [bookInfo, setBookInfo] = useState<BookInfo | null>(null);
  const [shelves, setShelves] = useState<ShelfOption[]>([]);
  const [selectedShelf, setSelectedShelf] = useState("");
  const [locationDetail, setLocationDetail] = useState("");
  const [barcode, setBarcode] = useState("");
  const [manualBarcode, setManualBarcode] = useState("");
  const [error, setError] = useState("");
  const [searching, setSearching] = useState(false);
  const [isRegistering, startRegister] = useTransition();
  const scannerRef = useRef<unknown>(null);

  const [rentalDays, setRentalDays] = useState("");
  // AR 칸: 설정 ar_enabled === 'on' 일 때만 보이고 서버로 보낸다
  const arEnabled = useArEnabled();
  const [arValues, setArValues] = useState<ArValues>(EMPTY_AR);
  // 청구기호: 설정 call_number_scheme 이 켜졌을 때만 보이고 서버로 보낸다 (값은 bookInfo.call_number)
  const callScheme = useCallNumberScheme();

  // Hybrid barcode state
  const [duplicateDetected, setDuplicateDetected] = useState(false);
  const [duplicateBookTitle, setDuplicateBookTitle] = useState("");
  const [customBarcode, setCustomBarcode] = useState("");

  // Manual entry mode (ISBN 없는 도서)
  const [manualEntryMode, setManualEntryMode] = useState(false);

  // Register mode: 'batch' | 'single' | 'duplicate'
  const [registerMode, setRegisterMode] = useState<"batch" | "single" | "duplicate">("batch");

  // Image upload
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Pending books (scanned, not yet registered)
  const [pendingBooks, setPendingBooks] = useState<PendingBook[]>([]);
  const [scanSearching, setScanSearching] = useState(false);
  const [batchRegistering, setBatchRegistering] = useState(false);

  // Registered books history
  const [registeredBooks, setRegisteredBooks] = useState<RegisteredBook[]>([]);

  // Scan callback ref
  const onScanRef = useRef<(text: string) => void>(() => {});

  // Selected pending book for detail popup
  const [selectedPending, setSelectedPending] = useState<PendingBook | null>(null);

  // Torch
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);

  // Toast message
  const [toast, setToast] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(null);
  function showToast(msg: string) {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = setTimeout(() => setToast(""), 2000);
  }

  const loadShelves = useCallback(async () => {
    const data = await getShelves();
    setShelves(
      (data as unknown as ShelfOption[]).filter((s) => s.type === "shelf")
    );
  }, []);

  useEffect(() => {
    loadShelves();
  }, [loadShelves]);

  // Handle browser back button: return to start screen instead of navigating away
  useEffect(() => {
    if (bookInfo || scanning) {
      window.history.pushState({ mobileRegister: true }, "");
      const handlePopState = () => {
        if (scanning) {
          stopScanning();
        }
        resetAll();
      };
      window.addEventListener("popstate", handlePopState);
      return () => window.removeEventListener("popstate", handlePopState);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!bookInfo, scanning]);

  async function searchByBarcode(isbn: string, forceMode?: "single" | "duplicate") {
    const mode = forceMode || registerMode;
    setSearching(true);
    setError("");
    setArValues(EMPTY_AR);
    setDuplicateDetected(false);
    setDuplicateBookTitle("");
    setCustomBarcode("");
    try {
      // In duplicate mode, always set duplicate detected
      if (mode === "duplicate") {
        const existing = await checkBarcodeExists(isbn);
        setDuplicateDetected(true);
        setDuplicateBookTitle(existing.book?.title || "");
      } else {
        // In single mode, check for duplicate
        const existing = await checkBarcodeExists(isbn);
        if (existing.exists && existing.book) {
          setDuplicateDetected(true);
          setDuplicateBookTitle(existing.book.title);
        }
      }

      const res = await fetch(`/api/books/search?isbn=${encodeURIComponent(isbn)}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "도서 정보를 찾을 수 없습니다.");
        setBookInfo(null);
        setBarcode(isbn);
      } else {
        setBookInfo(data);
        setBarcode(isbn);
      }
    } catch {
      setError("검색 중 오류가 발생했습니다.");
    } finally {
      setSearching(false);
    }
  }

  async function initScanner() {
    try {
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import("html5-qrcode");
      // ISBN(EAN-13)·자체 바코드만 인식하도록 포맷 제한 → 부가기호(add-on) 붙은
      // 한국 도서 바코드 인식 실패 방지 + 인식 속도 향상
      const html5QrCode = new Html5Qrcode("barcode-reader", {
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
            setTorchOn(false);
            onScanRef.current(decodedText);
          });
        },
        () => {}
      );

      // Check torch support
      try {
        const caps = html5QrCode.getRunningTrackCameraCapabilities() as unknown as { torchFeature?: { isSupported: () => boolean } };
        setTorchSupported(!!caps?.torchFeature?.isSupported());
      } catch {
        setTorchSupported(true);
      }
    } catch {
      setError("카메라를 사용할 수 없습니다. 수동 입력을 이용해주세요.");
      setScanning(false);
    }
  }

  async function toggleTorch() {
    const scanner = scannerRef.current as { getRunningTrackSettings: () => MediaTrackSettings; applyVideoConstraints: (c: MediaTrackConstraints) => Promise<void> } | null;
    if (!scanner) return;
    try {
      const newTorchState = !torchOn;
      await scanner.applyVideoConstraints({
        // @ts-expect-error torch is not in standard types
        advanced: [{ torch: newTorchState }],
      });
      setTorchOn(newTorchState);
    } catch {
      showToast("이 기기에서는 라이트를 지원하지 않습니다");
      setTorchSupported(false);
    }
  }

  async function startScanning(mode: "batch" | "single" | "duplicate" = "batch") {
    setRegisterMode(mode);
    // 연속 등록 재진입 시 이전 대기/완료 목록 초기화
    if (mode === "batch") {
      setPendingBooks([]);
      setRegisteredBooks([]);
    }
    setScanning(true);
    setError("");
    setBookInfo(null);
    setArValues(EMPTY_AR);
    setDuplicateDetected(false);
    setScanSearching(false);
    await initScanner();
  }

  // Single/duplicate scan: scan one barcode → show form
  async function handleSingleScan(isbn: string) {
    setScanSearching(true);
    try {
      const res = await fetch(`/api/books/search?isbn=${encodeURIComponent(isbn)}`);
      const data = await res.json();

      setScanSearching(false);
      setScanning(false);

      if (!res.ok || !data.title) {
        setError(data.error || "도서 정보를 찾을 수 없습니다.");
        setBarcode(isbn);
        return;
      }

      setBookInfo(data);
      setBarcode(isbn);

      if (registerMode === "duplicate") {
        const existing = await checkBarcodeExists(isbn);
        setDuplicateDetected(true);
        setDuplicateBookTitle(existing.book?.title || "");
      } else {
        const existing = await checkBarcodeExists(isbn);
        if (existing.exists && existing.book) {
          setDuplicateDetected(true);
          setDuplicateBookTitle(existing.book.title);
        }
      }
    } catch {
      setScanSearching(false);
      setScanning(false);
      setError("처리 중 오류가 발생했습니다.");
    }
  }

  async function handleScanAndCollect(isbn: string) {
    // Skip if already in pending or registered
    const inPending = pendingBooks.find((b) => b.barcode === isbn);
    const inRegistered = registeredBooks.find((b) => b.barcode === isbn);
    if (inPending || inRegistered) {
      showToast(`"${inPending?.title || inRegistered?.title}" 이미 등록된 도서입니다`);
      await initScanner();
      return;
    }

    setScanSearching(true);
    try {
      // Check duplicate in DB → toast and continue scanning
      const existing = await checkBarcodeExists(isbn);
      if (existing.exists) {
        setScanSearching(false);
        showToast(`"${existing.book?.title || isbn}" 이미 등록된 도서입니다.\n단일 도서 등록을 이용해주세요.`);
        await initScanner();
        return;
      }

      // Search Kakao API
      const res = await fetch(`/api/books/search?isbn=${encodeURIComponent(isbn)}`);
      const data = await res.json();
      if (!res.ok || !data.title) {
        // 도서 정보를 못 찾아도 스캔 화면을 유지하고 토스트만 표시
        setScanSearching(false);
        showToast(`"${isbn}" 도서 정보를 찾을 수 없습니다.\n단일 도서 등록에서 수동으로 입력해주세요.`);
        await initScanner();
        return;
      }

      // Add to pending
      setPendingBooks((prev) =>
        [
          ...prev,
          {
            barcode: isbn,
            title: data.title,
            author: data.author || "",
            cover_image: data.cover_image || "",
            data: data,
          },
        ].slice(0, 20)
      );

      setScanSearching(false);
      await initScanner();
    } catch {
      setScanSearching(false);
      setScanning(false);
      setError("처리 중 오류가 발생했습니다.");
    }
  }

  onScanRef.current = registerMode === "batch" ? handleScanAndCollect : handleSingleScan;

  async function handleBatchRegister() {
    if (pendingBooks.length === 0) return;

    // Stop scanner if running
    const scanner = scannerRef.current as { stop: () => Promise<void> } | null;
    if (scanner) {
      try { await scanner.stop(); } catch { /* ignore */ }
      scannerRef.current = null;
    }

    setBatchRegistering(true);
    const results: RegisteredBook[] = [];
    const errors: string[] = [];

    for (const book of pendingBooks) {
      const formData = new FormData();
      formData.set("barcode", book.barcode);
      formData.set("title", book.data.title);
      formData.set("author", book.data.author);
      formData.set("publisher", book.data.publisher);
      formData.set("cover_image", book.data.cover_image);
      formData.set("description", book.data.description);
      formData.set("isbn", book.data.isbn || book.barcode);
      formData.set("translators", book.data.translators || "");
      formData.set("published_at", book.data.published_at || "");
      formData.set("price", String(book.data.price || 0));
      formData.set("sale_price", String(book.data.sale_price || 0));
      formData.set("category", book.data.category || "");
      formData.set("kakao_url", book.data.kakao_url || "");
      formData.set("sale_status", book.data.sale_status || "");
      formData.set("location_group", selectedShelf);
      formData.set("location_detail", locationDetail);
      appendCallNumber(formData, callScheme, book.data.call_number ?? "");

      const result = await createBook(formData);
      if (result.success && result.data) {
        results.push({
          id: result.data.id,
          title: book.title,
          author: book.author,
          cover_image: book.cover_image,
          barcode: book.barcode,
          shelf: selectedShelf,
        });
      } else {
        errors.push(`${book.title}: ${result.error || "등록 실패"}`);
      }
    }

    setRegisteredBooks((prev) => [...results, ...prev].slice(0, 20));
    setPendingBooks([]);
    setBatchRegistering(false);

    if (errors.length > 0) {
      setError(`${results.length}권 등록 완료, ${errors.length}권 실패`);
    } else {
      setError("");
    }

    // Exit scanning → go back to start screen
    setScanning(false);
    setTorchOn(false);
  }

  function stopScanning() {
    const scanner = scannerRef.current as { stop: () => Promise<void> } | null;
    if (scanner) {
      scanner.stop().then(() => {
        scannerRef.current = null;
      });
    }
    setScanning(false);
    setTorchOn(false);
  }

  function handleManualSearch() {
    if (!manualBarcode.trim()) return;
    searchByBarcode(manualBarcode.trim());
  }

  function handleRegister() {
    if (!bookInfo || !selectedShelf) return;
    if (!bookInfo.title.trim()) {
      setError("도서명을 입력해주세요.");
      return;
    }
    const finalBarcode = manualEntryMode ? customBarcode.trim() : (duplicateDetected ? customBarcode.trim() : barcode);
    if ((manualEntryMode || duplicateDetected) && !finalBarcode) return;

    startRegister(async () => {
      const formData = new FormData();
      formData.set("barcode", finalBarcode);
      formData.set("title", bookInfo.title);
      formData.set("author", bookInfo.author);
      formData.set("publisher", bookInfo.publisher);
      formData.set("cover_image", bookInfo.cover_image);
      formData.set("description", bookInfo.description);
      formData.set("isbn", bookInfo.isbn || "");
      formData.set("translators", bookInfo.translators || "");
      formData.set("published_at", bookInfo.published_at || "");
      formData.set("price", String(bookInfo.price || 0));
      formData.set("sale_price", String(bookInfo.sale_price || 0));
      formData.set("category", bookInfo.category || "");
      formData.set("kakao_url", bookInfo.kakao_url || "");
      formData.set("sale_status", bookInfo.sale_status || "");
      formData.set("location_group", selectedShelf);
      formData.set("location_detail", locationDetail);
      if (rentalDays.trim()) formData.set("rental_days", rentalDays.trim());
      if (arEnabled) appendArFields(formData, arValues);
      appendCallNumber(formData, callScheme, bookInfo.call_number ?? "");

      const result = await createBook(formData);
      if (result.success && result.data) {
        setRegisteredBooks((prev) => [
          {
            id: result.data!.id,
            title: bookInfo.title,
            author: bookInfo.author,
            cover_image: bookInfo.cover_image,
            barcode: finalBarcode,
            shelf: selectedShelf,
          },
          ...prev,
        ]);
        resetForNext();
      } else {
        setError(result.error || "도서 등록에 실패했습니다.");
      }
    });
  }

  function startManualEntry() {
    setManualEntryMode(true);
    setBookInfo({
      title: "",
      author: "",
      publisher: "",
      cover_image: "",
      isbn: "",
      description: "",
    });
    setBarcode("");
    setCustomBarcode("");
    setError("");
    setDuplicateDetected(false);
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !bookInfo) return;
    setIsUploading(true);
    try {
      const url = await uploadBookCoverImage(file);
      if (url) {
        setBookInfo({ ...bookInfo, cover_image: url });
      } else {
        setError("이미지 업로드에 실패했습니다.");
      }
    } catch {
      setError("이미지 업로드 중 오류가 발생했습니다.");
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function resetForNext() {
    setBookInfo(null);
    setBarcode("");
    setManualBarcode("");
    setError("");
    setDuplicateDetected(false);
    setDuplicateBookTitle("");
    setCustomBarcode("");
    setRentalDays("");
    setArValues(EMPTY_AR);
    setManualEntryMode(false);
  }

  function resetAll() {
    resetForNext();
    setRegisterMode("batch");
    setSelectedShelf("");
    setLocationDetail("");
  }

  // 서재 고르기 타일: 책장의 지정 색(사용자 데이터)을 파스텔 면으로, 고른 것은 진하게 + 굵은 외곽선
  const shelfPicker =
    shelves.filter((s) => s.type !== "label").length === 0 ? (
      <p className="py-2 text-sm text-muted-foreground">
        등록된 서재가 없습니다. 먼저 서재를 만들어주세요.
      </p>
    ) : (
      <div className="grid grid-cols-3 gap-2">
        {shelves
          .filter((s) => s.type !== "label")
          .map((shelf) => {
            const active = selectedShelf === shelf.name;
            const color = shelf.color || "#3b82f6";
            return (
              <button
                key={shelf.id}
                type="button"
                onClick={() => setSelectedShelf(shelf.name)}
                aria-pressed={active}
                className={`relative min-h-14 rounded-[14px] border border-line px-2 py-1.5 text-center text-sm leading-tight break-all text-black transition-colors ${
                  active ? "border-2 font-extrabold" : "font-semibold"
                }`}
                style={{
                  backgroundColor: active
                    ? `color-mix(in srgb, ${color} 62%, #fff)`
                    : `color-mix(in srgb, ${color} 20%, #fff)`,
                }}
              >
                {active && (
                  <span className="absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full bg-black text-white">
                    <Check className="size-3.5" strokeWidth={3} />
                  </span>
                )}
                {shelf.name}
              </button>
            );
          })}
      </div>
    );

  // Scanning view
  if (scanning) {
    return (
      <div className="fixed inset-0 z-[150] flex flex-col bg-black">
        <div className="z-10 flex items-center justify-between bg-black px-4 py-3">
          <h2 className="text-lg font-extrabold tracking-[-0.03em] text-white">
            {registerMode === "batch" ? "바코드 스캔" : registerMode === "duplicate" ? "중복 도서 스캔" : "단일 도서 스캔"}
            {registerMode === "batch" && (pendingBooks.length > 0 || registeredBooks.length > 0) && (
              <span className="ml-2 text-sm font-normal text-white/70">
                {pendingBooks.length > 0 && `${pendingBooks.length}권 대기`}
                {pendingBooks.length > 0 && registeredBooks.length > 0 && " / "}
                {registeredBooks.length > 0 && `${registeredBooks.length}권 완료`}
              </span>
            )}
          </h2>
          <div className="flex items-center gap-1">
            {torchSupported && (
              <Button
                variant="ghost"
                size="sm"
                className={
                  torchOn
                    ? "bg-brand text-brand-foreground hover:bg-brand hover:text-brand-foreground"
                    : "text-white hover:bg-white/15 hover:text-white"
                }
                onClick={toggleTorch}
              >
                {torchOn ? <FlashlightOff className="size-5" /> : <Flashlight className="size-5" />}
              </Button>
            )}
            <Button variant="ghost" size="sm" className="text-white hover:bg-white/15 hover:text-white" onClick={stopScanning}>
              <X className="size-5" />
              취소
            </Button>
          </div>
        </div>

        {/* Loading overlay */}
        {(scanSearching || batchRegistering) && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/45">
            <div className="flex flex-col items-center gap-2 rounded-[14px] bg-black px-6 py-4">
              <Loader2 className="size-8 animate-spin text-white" />
              <p className="text-sm text-white">
                {batchRegistering ? `일괄 등록 중...` : "검색 중..."}
              </p>
            </div>
          </div>
        )}

        {/* Toast */}
        {toast && (
          <div className="absolute left-4 right-4 top-16 z-30 flex justify-center">
            <div className="tone-warn max-w-xs rounded-[14px] px-4 py-2.5 text-center text-sm font-semibold">
              {toast.split("\n").map((line, i) => (
                <span key={i}>{i > 0 && <br />}{line}</span>
              ))}
            </div>
          </div>
        )}

        <div
          id="barcode-reader"
          className="flex-1 w-full overflow-hidden"
        />

        {/* Bottom area */}
        <div className="z-10 space-y-2 bg-black px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {registerMode === "batch" ? (
            <>
              {/* Pending books thumbnails */}
              {pendingBooks.length > 0 && (
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {pendingBooks.map((book) => (
                    <button
                      key={book.barcode}
                      onClick={() => setSelectedPending(book)}
                      className="icon-btn aspect-[3/4] w-12 shrink-0 overflow-hidden rounded-md border-2 border-brand"
                    >
                      {book.cover_image ? (
                        <img src={book.cover_image} alt={book.title} className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-white/10">
                          <BookPlus className="size-4 text-white/60" />
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              )}

              {/* Batch register button */}
              {pendingBooks.length > 0 && (
                <Button
                  variant="brand"
                  onClick={handleBatchRegister}
                  className="h-14 w-full text-lg font-bold"
                  disabled={batchRegistering || scanSearching}
                >
                  {batchRegistering ? (
                    <><Loader2 className="size-4 animate-spin" />등록 중...</>
                  ) : (
                    <>일괄 등록하기 ({pendingBooks.length}권)</>
                  )}
                </Button>
              )}

              {/* Previously registered (small, dimmed) */}
              {registeredBooks.length > 0 && (
                <div className="flex gap-1.5 overflow-x-auto pb-1 opacity-60">
                  {registeredBooks.map((book) => (
                    <div key={book.id} className="aspect-[3/4] w-10 shrink-0 overflow-hidden rounded-md border border-pastel-sage">
                      {book.cover_image ? (
                        <img src={book.cover_image} alt={book.title} className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-white/10">
                          <CheckCircle2 className="size-3 text-pastel-sage" />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {pendingBooks.length === 0 && registeredBooks.length === 0 && (
                <p className="py-2 text-center text-base font-semibold text-white">
                  책 뒷면의 바코드를 카메라에 비춰주세요
                </p>
              )}
            </>
          ) : (
            <p className="py-2 text-center text-base font-semibold text-white">
              {registerMode === "duplicate"
                ? "이미 등록된 도서의 바코드를 스캔하세요"
                : "등록할 도서의 바코드를 스캔하세요"}
            </p>
          )}
        </div>

        {/* Pending book detail popup */}
        {selectedPending && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/45" onClick={() => setSelectedPending(null)}>
            <div className="sheet mx-4 w-full max-w-xs space-y-4 rounded-2xl p-5" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-start gap-3">
                {selectedPending.cover_image ? (
                  <img src={selectedPending.cover_image} alt="" className="h-[5.5rem] w-16 shrink-0 rounded-md border border-line bg-secondary object-cover" />
                ) : (
                  <div className="flex h-[5.5rem] w-16 shrink-0 items-center justify-center rounded-md border border-line bg-panel">
                    <BookPlus className="size-6 text-muted-foreground" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="font-bold leading-tight">{selectedPending.title}</p>
                  {selectedPending.author && <p className="mt-1 text-xs text-muted-foreground">{selectedPending.author}</p>}
                  <p className="mt-1 text-xs text-muted-foreground">바코드: {selectedPending.barcode}</p>
                  {selectedPending.data.publisher && <p className="text-xs text-muted-foreground">출판사: {selectedPending.data.publisher}</p>}
                </div>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="destructive"
                  className="h-11 flex-1"
                  onClick={() => {
                    setPendingBooks((prev) => prev.filter((b) => b.barcode !== selectedPending.barcode));
                    setSelectedPending(null);
                  }}
                >
                  <Trash2 className="size-4" />
                  제거
                </Button>
                <Button
                  variant="outline"
                  className="h-11 flex-1"
                  onClick={() => setSelectedPending(null)}
                >
                  닫기
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Book info + registration form (fallback for duplicate/error)
  if (bookInfo) {
    return (
      <div className="flex flex-col gap-5 pb-8">
        <div className="page-head !mb-0">
          <h2 className="page-title">도서 정보</h2>
          <Button variant="outline" size="sm" onClick={resetAll}>
            <RotateCcw className="size-4" />
            처음으로
          </Button>
        </div>

        {/* Manual entry barcode input */}
        {manualEntryMode && (
          <div className="tone-info space-y-3 rounded-[14px] p-4">
            <div className="flex items-start gap-2">
              <BookPlus className="mt-0.5 size-5 shrink-0" />
              <div className="space-y-1">
                <p className="text-sm font-bold">
                  수동 등록 모드
                </p>
                <p className="text-xs">
                  ISBN이 없는 도서입니다. 자체 바코드를 붙이고 번호를 입력해주세요.
                </p>
              </div>
            </div>
            <div>
              <label className="field-label text-black">자체 바코드 *</label>
              <Input
                placeholder="자체 바코드 번호 입력"
                value={customBarcode}
                onChange={(e) => setCustomBarcode(e.target.value)}
                className="h-12"
              />
            </div>
          </div>
        )}

        {/* Duplicate detection warning */}
        {duplicateDetected && (
          <div className="tone-warn space-y-2 rounded-[14px] px-4 py-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="size-4 shrink-0" />
              <p className="text-sm">
                <strong>{duplicateBookTitle || "이 바코드"}</strong> 이미 등록됨 — 자체 바코드를 입력하세요
              </p>
            </div>
            <Input
              placeholder="자체 바코드 번호 입력"
              value={customBarcode}
              onChange={(e) => setCustomBarcode(e.target.value)}
              className="h-12"
            />
          </div>
        )}

        {error && (
          <div className="tone-danger flex items-center gap-2 rounded-[14px] p-3 text-sm font-semibold">
            <AlertCircle className="size-4 shrink-0" />
            {error}
          </div>
        )}

        {/* 핵심: 표지 + 도서명·저자·출판사 */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleImageUpload}
        />
        <div className="sheet flex gap-4 p-4">
          <div className="flex shrink-0 flex-col items-center gap-2">
            {bookInfo.cover_image ? (
              <div className="relative">
                <img
                  src={bookInfo.cover_image}
                  alt={bookInfo.title}
                  className="h-32 w-24 rounded-md border border-line bg-secondary object-cover"
                />
                <button
                  type="button"
                  className="icon-btn absolute -right-2 -top-2 flex size-7 items-center justify-center rounded-full border border-line bg-card"
                  onClick={() => setBookInfo({ ...bookInfo, cover_image: "" })}
                >
                  <X className="size-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                className="icon-btn flex h-32 w-24 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-panel-border bg-panel transition-colors hover:border-line"
              >
                {isUploading ? (
                  <Loader2 className="size-5 animate-spin text-muted-foreground" />
                ) : (
                  <>
                    <Camera className="size-5 text-muted-foreground" />
                    <span className="text-[10px] text-muted-foreground">표지 추가</span>
                  </>
                )}
              </button>
            )}
            {bookInfo.cover_image && (
              <Button
                variant="ghost"
                size="sm"
                className="icon-btn h-8 px-2 text-xs"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
              >
                {isUploading ? <Loader2 className="size-3 animate-spin" /> : <Camera className="size-3" />}
                표지 변경
              </Button>
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-2.5">
            <div>
              <label className="field-label">도서명</label>
              <Input value={bookInfo.title} onChange={(e) => setBookInfo({ ...bookInfo, title: e.target.value })} className="h-11 font-semibold" />
            </div>
            <div>
              <label className="field-label">저자</label>
              <Input value={bookInfo.author} onChange={(e) => setBookInfo({ ...bookInfo, author: e.target.value })} className="h-11" />
            </div>
            <div>
              <label className="field-label">출판사</label>
              <Input value={bookInfo.publisher} onChange={(e) => setBookInfo({ ...bookInfo, publisher: e.target.value })} className="h-11" />
            </div>
          </div>
        </div>

        {/* 어디에 꽂나 */}
        <section className="space-y-3">
          <h3 className="section-title">서재 선택</h3>
          {shelfPicker}
          <div>
            <label className="field-label">위치 상세 (선택)</label>
            <Input
              placeholder="예: A-3, 상단 2번째"
              value={locationDetail}
              onChange={(e) => setLocationDetail(e.target.value)}
              className="h-12"
            />
          </div>
          <div>
            <label className="field-label">개별 대여 기간 (선택)</label>
            <div className="flex items-center gap-2">
              <Input
                type="number"
                min={1}
                max={90}
                placeholder="기본값 사용"
                value={rentalDays}
                onChange={(e) => setRentalDays(e.target.value)}
                className="h-12 w-36"
              />
              <span className="text-sm text-muted-foreground">일</span>
            </div>
          </div>
        </section>

        {/* 부가 정보 */}
        <section className="space-y-3">
          <h3 className="section-title">상세 정보</h3>
          {callScheme && (
            <CallNumberInput
              value={bookInfo.call_number ?? ""}
              onChange={(v) => setBookInfo({ ...bookInfo, call_number: v })}
              scheme={callScheme}
              inputClassName="h-11"
            />
          )}
          {!manualEntryMode && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="field-label">ISBN</label>
                <Input value={bookInfo.isbn || ""} onChange={(e) => setBookInfo({ ...bookInfo, isbn: e.target.value })} className="h-11 font-mono text-xs" />
              </div>
              <div>
                <label className="field-label">바코드</label>
                <Input value={barcode} disabled className="h-11 font-mono text-xs" />
              </div>
            </div>
          )}
          <div>
            <label className="field-label">번역자</label>
            <Input value={bookInfo.translators || ""} onChange={(e) => setBookInfo({ ...bookInfo, translators: e.target.value })} className="h-11" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="field-label">출판일</label>
              <Input value={bookInfo.published_at || ""} onChange={(e) => setBookInfo({ ...bookInfo, published_at: e.target.value })} className="h-11" placeholder="YYYY-MM-DD" />
            </div>
            <div>
              <label className="field-label">카테고리</label>
              <Input value={bookInfo.category || ""} onChange={(e) => setBookInfo({ ...bookInfo, category: e.target.value })} className="h-11 text-xs" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="field-label">정가</label>
              <Input type="number" value={bookInfo.price || 0} onChange={(e) => setBookInfo({ ...bookInfo, price: Number(e.target.value) })} className="h-11" />
            </div>
            <div>
              <label className="field-label">판매가</label>
              <Input type="number" value={bookInfo.sale_price || 0} onChange={(e) => setBookInfo({ ...bookInfo, sale_price: Number(e.target.value) })} className="h-11" />
            </div>
          </div>
          <div>
            <label className="field-label">소개</label>
            <textarea
              value={bookInfo.description}
              onChange={(e) => setBookInfo({ ...bookInfo, description: e.target.value })}
              className="min-h-[80px] w-full resize-y rounded-lg border border-input bg-card px-3 py-2 text-base outline-none focus-visible:ring-[3px] focus-visible:ring-brand"
              rows={3}
            />
          </div>

          {arEnabled && (
            <ArFieldsEditor value={arValues} onChange={setArValues} title={bookInfo.title} />
          )}
        </section>

        {/* Spacer for floating button + registered bar */}
        <div className={registeredBooks.length > 0 ? "h-36" : "h-20"} />

        {/* Registered books bar */}
        {registeredBooks.length > 0 && (
          <div className="fixed bottom-[5.25rem] left-0 right-0 z-30 border-t border-line bg-background px-4">
            <RegisteredBooksBar
              books={registeredBooks}
              onDelete={(id) => setRegisteredBooks((prev) => prev.filter((b) => b.id !== id))}
            />
          </div>
        )}

        {/* Floating register button */}
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-background p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button
            size="lg"
            className="h-14 w-full text-lg font-bold"
            onClick={handleRegister}
            disabled={isRegistering || !selectedShelf || ((duplicateDetected || manualEntryMode) && !customBarcode.trim()) || !bookInfo?.title.trim()}
          >
            {isRegistering ? (
              <Loader2 className="size-5 animate-spin" />
            ) : (
              <BookPlus className="size-5" />
            )}
            {duplicateDetected ? "자체 바코드로 등록" : manualEntryMode ? "수동 등록" : "도서 등록"}
          </Button>
        </div>
      </div>
    );
  }

  // Default: Start screen
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6 pb-8">
      <div className="page-head !mb-0">
        <h1 className="page-title">도서 등록</h1>
        {selectedShelf && (
          <span className="tone-brand max-w-[55%] truncate rounded-full px-3 py-1 text-sm font-bold">
            {selectedShelf}
          </span>
        )}
      </div>

      {/* Step 1: 서재 선택 */}
      <section className="w-full space-y-3">
        <h2 className="flex items-center gap-3">
          <span className="num text-4xl">1</span>
          <label className="text-lg font-extrabold tracking-[-0.035em]">서재 선택 *</label>
        </h2>
        {shelfPicker}
        <div>
          <label className="field-label">위치 상세 (선택)</label>
          <Input
            placeholder="예: A-3, 상단 2번째"
            value={locationDetail}
            onChange={(e) => setLocationDetail(e.target.value)}
            className="h-12"
          />
        </div>
      </section>

      {/* Step 2: 스캔/입력 (서재 선택 후 활성화) */}
      <section className="w-full space-y-3">
        <h2 className="flex items-center gap-3">
          <span className={`num text-4xl ${selectedShelf ? "" : "text-muted-foreground/50"}`}>2</span>
          <span className={`text-lg font-extrabold tracking-[-0.035em] ${selectedShelf ? "" : "text-muted-foreground"}`}>
            도서 등록
          </span>
        </h2>
        {!selectedShelf ? (
          <div className="empty py-12">
            <Camera className="size-10" strokeWidth={1.5} />
            <span className="text-sm">
              서재를 선택하면 도서를 등록할 수 있습니다
            </span>
          </div>
        ) : (
          <>
            {error && (
              <div className="space-y-3">
                <div className="tone-danger flex items-center gap-2 rounded-[14px] p-3 text-sm font-semibold">
                  <AlertCircle className="size-4 shrink-0" />
                  {error}
                </div>
                {barcode && (
                  <button
                    onClick={() => {
                      setManualEntryMode(true);
                      setBookInfo({
                        title: "",
                        author: "",
                        publisher: "",
                        cover_image: "",
                        isbn: barcode,
                        description: "",
                      });
                      setCustomBarcode(barcode);
                      setError("");
                      setDuplicateDetected(false);
                    }}
                    className="sheet flex w-full cursor-pointer items-center justify-center gap-2 py-4 transition-colors hover:bg-accent active:bg-accent"
                  >
                    <Pencil className="size-5" />
                    <span className="text-sm font-bold">
                      이 바코드로 수동 입력하기
                    </span>
                  </button>
                )}
              </div>
            )}

            {searching && (
              <div className="flex flex-col items-center gap-3 py-12">
                <Loader2 className="size-8 animate-spin text-muted-foreground" />
                <p className="text-sm text-muted-foreground">도서 정보 검색 중...</p>
              </div>
            )}

            {!searching && (
              <>
                {/* 연속 등록 (배치) — 이 화면의 주인공 */}
                <button
                  onClick={() => startScanning("batch")}
                  className="flex w-full cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-[1.5px] border-line bg-brand-soft text-black transition-transform active:scale-[0.98]"
                  style={{ minHeight: 180 }}
                >
                  <span className="flex size-16 items-center justify-center rounded-full border border-line bg-card">
                    <Camera className="size-8" strokeWidth={1.75} />
                  </span>
                  <span className="text-xl font-extrabold tracking-[-0.035em]">
                    연속 등록 (바코드 스캔)
                  </span>
                  <span className="text-xs">
                    여러 권을 스캔하고 일괄 등록합니다
                  </span>
                </button>

                {/* 단일 등록 + 중복 등록 */}
                <div className="grid w-full grid-cols-2 gap-3">
                  <button
                    onClick={() => startScanning("single")}
                    className="sheet flex cursor-pointer flex-col items-center justify-center gap-2 !px-2 py-5 transition-colors hover:bg-secondary active:bg-accent"
                  >
                    <BookOpen className="size-8" strokeWidth={1.75} />
                    <span className="text-sm font-bold">단일 도서 등록</span>
                    <span className="px-1 text-center text-[11px] leading-tight text-muted-foreground">
                      1권씩 상세 정보 확인 후 등록
                    </span>
                  </button>
                  <button
                    onClick={() => startScanning("duplicate")}
                    className="sheet flex cursor-pointer flex-col items-center justify-center gap-2 !px-2 py-5 transition-colors hover:bg-secondary active:bg-accent"
                  >
                    <Copy className="size-8" strokeWidth={1.75} />
                    <span className="text-sm font-bold">중복 도서 등록</span>
                    <span className="px-1 text-center text-[11px] leading-tight text-muted-foreground">
                      같은 책을 자체 바코드로 추가
                    </span>
                  </button>
                </div>

                <div className="flex w-full items-center gap-2 pt-1">
                  <div className="h-px flex-1 bg-line" />
                  <span className="text-xs font-semibold text-muted-foreground">또는</span>
                  <div className="h-px flex-1 bg-line" />
                </div>

                {/* ISBN 직접 입력 */}
                <div className="w-full">
                  <label className="field-label">ISBN 직접 입력</label>
                  <div className="flex gap-2">
                    <Input
                      placeholder="ISBN 번호 입력"
                      value={manualBarcode}
                      onChange={(e) => setManualBarcode(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleManualSearch()}
                      className="h-12 min-w-0 flex-1"
                      inputMode="numeric"
                    />
                    <Button
                      variant="outline"
                      className="h-12 shrink-0 px-6"
                      onClick={handleManualSearch}
                      disabled={!manualBarcode.trim()}
                    >
                      검색
                    </Button>
                  </div>
                </div>

                {/* 바코드 없는 책: 전집·기증 도서 */}
                <div className="sheet w-full px-4">
                  {selectedShelf && (
                    <Link
                      href={`/admin/books/shelf/${encodeURIComponent(selectedShelf)}/manual`}
                      className="list-row cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5 font-bold">
                        <FileEdit className="size-5" />
                        자체 등록 (전용 페이지)
                      </span>
                      <ChevronRight className="size-4 text-muted-foreground" />
                    </Link>
                  )}
                  <button onClick={startManualEntry} className="list-row w-full cursor-pointer !px-0 text-left">
                    <span className="flex items-center gap-2.5 font-bold">
                      <Pencil className="size-5" />
                      ISBN 없이 수동 입력
                    </span>
                    <ChevronRight className="size-4 text-muted-foreground" />
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </section>

      {registeredBooks.length > 0 && (
        <RegisteredBooksBar
          books={registeredBooks}
          onDelete={(id) => setRegisteredBooks((prev) => prev.filter((b) => b.id !== id))}
        />
      )}
    </div>
  );
}

function RegisteredBooksBar({
  books,
  onDelete,
}: {
  books: RegisteredBook[];
  onDelete: (id: string) => void;
}) {
  const [selectedBook, setSelectedBook] = useState<RegisteredBook | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  async function handleDelete(book: RegisteredBook) {
    setIsDeleting(true);
    const result = await deleteBook(book.id);
    setIsDeleting(false);
    if (result.success) {
      onDelete(book.id);
      setSelectedBook(null);
    }
  }

  return (
    <>
      <div className="mx-auto w-full max-w-md pt-2">
        <div className="mb-2 flex items-center gap-2">
          <CheckCircle2 className="size-4 text-ink-ok" />
          <span className="text-sm font-bold">
            등록 완료 ({books.length}권)
          </span>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-2">
          {books.map((book) => (
            <button
              key={book.id}
              onClick={() => setSelectedBook(book)}
              className="icon-btn h-16 w-12 shrink-0 overflow-hidden rounded-[5px] border border-line bg-panel"
            >
              {book.cover_image ? (
                <img src={book.cover_image} alt={book.title} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center">
                  <BookPlus className="size-4 text-muted-foreground" />
                </div>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Detail popup */}
      {selectedBook && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45" onClick={() => setSelectedBook(null)}>
          <div className="sheet mx-4 w-full max-w-xs space-y-4 rounded-2xl p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start gap-3">
              {selectedBook.cover_image ? (
                <img src={selectedBook.cover_image} alt="" className="h-[5.5rem] w-16 shrink-0 rounded-md border border-line bg-secondary object-cover" />
              ) : (
                <div className="flex h-[5.5rem] w-16 shrink-0 items-center justify-center rounded-md border border-line bg-panel">
                  <BookPlus className="size-6 text-muted-foreground" />
                </div>
              )}
              <div className="min-w-0">
                <p className="font-bold leading-tight">{selectedBook.title}</p>
                {selectedBook.author && <p className="mt-1 text-xs text-muted-foreground">{selectedBook.author}</p>}
                <p className="mt-1 text-xs text-muted-foreground">바코드: {selectedBook.barcode}</p>
                <p className="text-xs text-muted-foreground">서재: {selectedBook.shelf}</p>
              </div>
            </div>
            <div className="flex gap-2">
              <Button
                variant="destructive"
                className="h-11 flex-1"
                onClick={() => handleDelete(selectedBook)}
                disabled={isDeleting}
              >
                {isDeleting ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                삭제
              </Button>
              <Button
                variant="outline"
                className="h-11 flex-1"
                onClick={() => setSelectedBook(null)}
              >
                닫기
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
