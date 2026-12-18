"use client";

import { useState, useEffect, useTransition, useCallback, useRef } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Pager } from "@/components/ui/pager";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ArrowLeft,
  Search,
  Loader2,
  AlertCircle,
  CheckCircle2,
  BookPlus,
  Pencil,
  Trash2,
  ChevronRight,
  Camera,
  X,
  RotateCcw,
  AlertTriangle,
} from "lucide-react";
import { getShelfBooks } from "@/app/actions/shelves";
import { createBook, updateBook, deleteBook, checkBarcodeExists, getBookRentalCount, generateBarcodes } from "@/app/actions/books";
import { getCurrentUser } from "@/app/actions/auth";
import { getPublicSettings } from "@/app/actions/settings";
import { allowsLostDelete, isFlagOn } from "@/lib/site-mode";
import { uploadBookCoverImage } from "@/lib/storage";
import { hangulToLatinKeys } from "@/lib/utils";
import { ArFieldsEditor } from "@/components/ar-fields";
import { EMPTY_AR, appendArFields, arValuesFromBook, type ArValues } from "@/lib/ar";
import { CallNumberBadge, CallNumberInput, appendCallNumber } from "@/components/call-number";
import { callNumberScheme, type CallNumberScheme } from "@/lib/call-number";

interface BookInfo {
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
}

type ShelfBook = {
  id: string;
  title: string;
  author: string;
  barcode: string;
  location_detail: string;
  location_group: string;
  cover_image: string | null;
  is_available: boolean;
  publisher: string | null;
  description: string | null;
  call_number?: string | null;
};

const PAGE_SIZE = 15;

export default function ShelfBooksPage() {
  const params = useParams();
  const shelfName = decodeURIComponent(params.shelfName as string);

  const [books, setBooks] = useState<ShelfBook[]>([]);
  const [isLoading, startTransition] = useTransition();

  // Search / pagination
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);

  // Book registration
  const [barcode, setBarcode] = useState("");
  const [bookInfo, setBookInfo] = useState<BookInfo | null>(null);
  const [locationDetail, setLocationDetail] = useState("");
  const [regError, setRegError] = useState("");
  const [regSuccess, setRegSuccess] = useState(false);
  const [isSearchingBook, startSearchBook] = useTransition();
  const [isRegistering, startRegister] = useTransition();

  const [rentalDays, setRentalDays] = useState("");

  // Hybrid barcode
  const [duplicateDetected, setDuplicateDetected] = useState(false);
  const [customBarcode, setCustomBarcode] = useState("");
  // 자체 바코드 자동 검색 결과: null(미확인) | 'available' | 'taken' | 'checking'
  const [barcodeCheck, setBarcodeCheck] = useState<"idle" | "checking" | "available" | "taken">("idle");
  const [barcodeCheckTitle, setBarcodeCheckTitle] = useState("");

  // 등록 확인 다이얼로그
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmBarcode, setConfirmBarcode] = useState("");

  // 로그인 사서 이름
  const [adminName, setAdminName] = useState("");
  useEffect(() => {
    getCurrentUser().then((u) => { if (u?.name) setAdminName(u.name); });
  }, []);

  // 유치원·학원 모드: 대출 중인 책도 분실로 처리해 삭제 가능
  const [lostDeleteAllowed, setLostDeleteAllowed] = useState(false);
  // AR 칸: 설정 ar_enabled === 'on' 일 때만 보이고 서버로 보낸다 (같은 설정 조회를 같이 씀)
  const [arEnabled, setArEnabled] = useState(false);
  // 청구기호: 설정 call_number_scheme 이 켜졌을 때만 보이고 서버로 보낸다 (새 책은 bookInfo.call_number)
  const [callScheme, setCallScheme] = useState<CallNumberScheme | null>(null);
  useEffect(() => {
    getPublicSettings().then((s) => {
      setLostDeleteAllowed(allowsLostDelete(s.site_type));
      setArEnabled(isFlagOn(s, "ar_enabled"));
      setCallScheme(callNumberScheme(s.call_number_scheme));
    });
  }, []);

  const [arValues, setArValues] = useState<ArValues>(EMPTY_AR);

  // Manual entry mode (ISBN 없는 도서)
  const [manualEntryMode, setManualEntryMode] = useState(false);

  // 자체 바코드 입력 시 디바운스로 중복 자동 검색 (수동/중복 모드)
  useEffect(() => {
    if (!manualEntryMode && !duplicateDetected) return;
    const raw = customBarcode.trim();
    if (!raw) { setBarcodeCheck("idle"); setBarcodeCheckTitle(""); return; }
    setBarcodeCheck("checking");
    const t = setTimeout(async () => {
      const code = normalizeSelfBarcode(raw);
      const existing = await checkBarcodeExists(code);
      if (existing.exists) {
        setBarcodeCheck("taken");
        setBarcodeCheckTitle(existing.book?.title || "");
      } else {
        setBarcodeCheck("available");
        setBarcodeCheckTitle("");
      }
    }, 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customBarcode, manualEntryMode, duplicateDetected]);

  // Image upload
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 도서명으로 카카오 검색
  const [titleQuery, setTitleQuery] = useState("");
  const [titleResults, setTitleResults] = useState<BookInfo[]>([]);
  const [titleSearchOpen, setTitleSearchOpen] = useState(false);
  const [isTitleSearching, startTitleSearch] = useTransition();
  const [titleSearchError, setTitleSearchError] = useState("");

  // Mobile scanner
  const [scanning, setScanning] = useState(false);
  const [mobileSearching, setMobileSearching] = useState(false);
  const scannerRef = useRef<unknown>(null);

  // Edit dialog
  const [editBook, setEditBook] = useState<ShelfBook | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editAuthor, setEditAuthor] = useState("");
  const [editLocation, setEditLocation] = useState("");
  const [editCallNumber, setEditCallNumber] = useState("");
  const [editCoverImage, setEditCoverImage] = useState("");
  const [editError, setEditError] = useState("");
  const [isSaving, startSave] = useTransition();
  const [isEditUploading, setIsEditUploading] = useState(false);
  const editFileInputRef = useRef<HTMLInputElement>(null);

  // Delete
  const [deleteTarget, setDeleteTarget] = useState<ShelfBook | null>(null);
  const [deleteRentalInfo, setDeleteRentalInfo] = useState<{ total: number; active: number } | null>(null);
  const [isDeleting, startDelete] = useTransition();
  const [isCheckingDelete, startCheckDelete] = useTransition();

  const loadBooks = useCallback(() => {
    startTransition(async () => {
      const data = await getShelfBooks(shelfName);
      setBooks(data as ShelfBook[]);
    });
  }, [shelfName]);

  useEffect(() => {
    loadBooks();
  }, [loadBooks]);

  // Filtered + paginated
  const filtered = books.filter((b) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return b.title.toLowerCase().includes(q) || b.author.toLowerCase().includes(q);
  });
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery]);

  // --- Shared book search by ISBN ---
  async function searchByBarcode(isbn: string) {
    setRegError("");
    setRegSuccess(false);
    setDuplicateDetected(false);
    setCustomBarcode("");
    setArValues(EMPTY_AR);
    try {
      // Step 1: Check if barcode already exists
      const existing = await checkBarcodeExists(isbn);
      if (existing.exists && existing.book) {
        setDuplicateDetected(true);
        setBookInfo({
          title: existing.book.title,
          author: existing.book.author || "",
          publisher: existing.book.publisher || "",
          cover_image: existing.book.cover_image || "",
          isbn: isbn,
          description: existing.book.description || "",
          call_number: existing.book.call_number ?? "",
        });
        // 같은 책 복본: 기존 책의 AR 정보를 그대로 채워 둔다 (AR 사용 중일 때만 화면·전송에 쓰임)
        setArValues(arValuesFromBook(existing.book));
        setBarcode(isbn);
        return;
      }

      // Step 2: Search via Kakao API
      const res = await fetch(`/api/books/search?isbn=${encodeURIComponent(isbn)}`);
      const data = await res.json();
      if (!res.ok) {
        setRegError(data.error || "도서 정보를 찾을 수 없습니다.");
        setBarcode(isbn);
        return;
      }
      setBookInfo(data);
      setBarcode(isbn);
    } catch {
      setRegError("도서 검색 중 오류가 발생했습니다.");
    }
  }

  // --- Desktop book search ---
  function handleBookSearch() {
    if (!barcode.trim()) return;
    setRegError("");
    setRegSuccess(false);
    startSearchBook(async () => {
      await searchByBarcode(barcode.trim());
    });
  }

  // --- Mobile scanner ---
  async function startScanning() {
    setScanning(true);
    setRegError("");
    setBookInfo(null);
    setArValues(EMPTY_AR);
    setRegSuccess(false);

    try {
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import("html5-qrcode");
      const html5QrCode = new Html5Qrcode("shelf-barcode-reader", {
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
            setMobileSearching(true);
            searchByBarcode(decodedText).finally(() => setMobileSearching(false));
          });
        },
        () => {}
      );
    } catch {
      setRegError("카메라를 사용할 수 없습니다. 수동 입력을 이용해주세요.");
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

  function handleMobileManualSearch() {
    if (!barcode.trim()) return;
    setMobileSearching(true);
    searchByBarcode(barcode.trim()).finally(() => setMobileSearching(false));
  }

  // --- Register ---
  // 1단계: 검증 + 최종 바코드 확정 → 확인 다이얼로그 열기
  function handleRegister() {
    if (!bookInfo) return;
    if (!bookInfo.title.trim()) {
      setRegError("도서명을 입력해주세요.");
      return;
    }
    setRegError("");
    startRegister(async () => {
      // 자체 바코드 입력값이 있으면 정규화(50 → BV000050), 없으면 자동 발급
      const rawCustom = (manualEntryMode || duplicateDetected) ? customBarcode.trim() : barcode.trim();
      let finalBarcode = rawCustom ? normalizeSelfBarcode(rawCustom) : "";
      if (!finalBarcode) {
        const gen = await generateBarcodes(1);
        if (gen.success && gen.data?.codes[0]) {
          finalBarcode = gen.data.codes[0];
        } else {
          setRegError("바코드 자동 생성에 실패했습니다.");
          return;
        }
      }
      // 중복 확인
      const existing = await checkBarcodeExists(finalBarcode);
      if (existing.exists) {
        setRegError(`이미 사용 중인 바코드입니다: ${finalBarcode} (${existing.book?.title || ""})`);
        return;
      }
      setConfirmBarcode(finalBarcode);
      setConfirmOpen(true);
    });
  }

  // 2단계: 확인 후 실제 등록
  function doRegister() {
    if (!bookInfo) return;
    const finalBarcode = confirmBarcode;
    setConfirmOpen(false);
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
      formData.set("location_group", shelfName);
      formData.set("location_detail", locationDetail.trim());
      if (rentalDays.trim()) formData.set("rental_days", rentalDays.trim());
      if (arEnabled) appendArFields(formData, arValues);
      appendCallNumber(formData, callScheme, bookInfo.call_number ?? "");

      const result = await createBook(formData);
      if (!result.success) {
        setRegError(result.error || "도서 등록에 실패했습니다.");
        return;
      }
      setRegSuccess(true);
      setBarcode("");
      setBookInfo(null);
      setArValues(EMPTY_AR);
      setLocationDetail("");
      setRentalDays("");
      setDuplicateDetected(false);
      setCustomBarcode("");
      setBarcodeCheck("idle");
      setBarcodeCheckTitle("");
      setConfirmBarcode("");
      loadBooks();
      setTimeout(() => setRegSuccess(false), 2000);
    });
  }

  function startManualEntry() {
    setManualEntryMode(true);
    setArValues(EMPTY_AR);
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
    setRegError("");
    setDuplicateDetected(false);
  }

  // 입력값을 자체 바코드 형식(BV000050)으로 정규화. 숫자만 입력하면 BV+6자리
  function normalizeSelfBarcode(input: string): string {
    // 리더기가 한글 IME 상태로 찍은 경우(BV→ㅠㅍ) 영문으로 복원
    const s = hangulToLatinKeys(input).trim();
    if (!s) return "";
    // 8자리 넘는 숫자는 책에 인쇄된 ISBN·EAN 바코드 → 그대로 쓴다.
    // (예전엔 'BV9788…' 로 바뀌어 저장돼 그 책 바코드를 찍어도 찾지 못했다. 12-17 h2books 7권)
    if (/^\d{8,}$/.test(s)) return s;
    if (/^\d+$/.test(s)) {
      return `BV${s.padStart(6, "0")}`;
    }
    // BV50, bv50 등 → BV000050
    const m = s.match(/^BV0*(\d+)$/i);
    if (m) return `BV${m[1].padStart(6, "0")}`;
    return s.toUpperCase();
  }

  // 자체 바코드 입력값으로 중복 여부 자동 검색
  async function checkSelfBarcode(rawValue: string) {
    const code = normalizeSelfBarcode(rawValue);
    if (!code) {
      setBarcodeCheck("idle");
      setBarcodeCheckTitle("");
      return;
    }
    setBarcodeCheck("checking");
    const existing = await checkBarcodeExists(code);
    if (existing.exists) {
      setBarcodeCheck("taken");
      setBarcodeCheckTitle(existing.book?.title || "");
    } else {
      setBarcodeCheck("available");
      setBarcodeCheckTitle("");
    }
  }

  async function uploadCoverFile(file: File) {
    if (!bookInfo) return;
    setIsUploading(true);
    try {
      const url = await uploadBookCoverImage(file);
      if (url) {
        setBookInfo((prev) => (prev ? { ...prev, cover_image: url } : prev));
      } else {
        setRegError("이미지 업로드에 실패했습니다.");
      }
    } catch {
      setRegError("이미지 업로드 중 오류가 발생했습니다.");
    } finally {
      setIsUploading(false);
    }
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    await uploadCoverFile(file);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  // 표지 영역에 클립보드 이미지 붙여넣기(Cmd/Ctrl+V)
  async function handleCoverPaste(e: React.ClipboardEvent) {
    const item = Array.from(e.clipboardData.items).find((it) => it.type.startsWith("image/"));
    if (!item) return;
    e.preventDefault();
    const file = item.getAsFile();
    if (file) await uploadCoverFile(file);
  }

  // 도서명으로 카카오 검색
  function handleTitleSearch() {
    const q = titleQuery.trim();
    if (!q) return;
    setTitleSearchError("");
    startTitleSearch(async () => {
      try {
        const res = await fetch(`/api/books/search?title=${encodeURIComponent(q)}`);
        const data = await res.json();
        if (!res.ok) {
          setTitleSearchError(data.error || "검색에 실패했습니다.");
          return;
        }
        setTitleResults((data.results || []) as BookInfo[]);
        if (!data.results || data.results.length === 0) {
          setTitleSearchError("검색 결과가 없습니다.");
        }
      } catch {
        setTitleSearchError("검색 중 오류가 발생했습니다.");
      }
    });
  }

  // 검색 결과 선택 → 폼에 채우기 (바코드는 등록 시 자동 발급)
  function selectSearchResult(book: BookInfo) {
    setManualEntryMode(true);
    setArValues(EMPTY_AR);
    setDuplicateDetected(false);
    setBarcode("");
    setCustomBarcode("");
    setBookInfo(book);
    setTitleSearchOpen(false);
    setTitleResults([]);
    setTitleQuery("");
    setRegError("");
  }

  function resetRegistration() {
    setBookInfo(null);
    setArValues(EMPTY_AR);
    setBarcode("");
    setLocationDetail("");
    setRentalDays("");
    setRegError("");
    setRegSuccess(false);
    setDuplicateDetected(false);
    setCustomBarcode("");
    setManualEntryMode(false);
  }

  // --- Edit ---
  function openEdit(book: ShelfBook) {
    setEditBook(book);
    setEditTitle(book.title);
    setEditAuthor(book.author);
    setEditLocation(book.location_detail);
    setEditCallNumber(book.call_number ?? "");
    setEditCoverImage(book.cover_image || "");
    setEditError("");
    setIsEditUploading(false);
  }

  async function handleEditImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsEditUploading(true);
    try {
      const url = await uploadBookCoverImage(file);
      if (url) {
        setEditCoverImage(url);
      } else {
        setEditError("이미지 업로드에 실패했습니다.");
      }
    } catch {
      setEditError("이미지 업로드 중 오류가 발생했습니다.");
    } finally {
      setIsEditUploading(false);
      if (editFileInputRef.current) editFileInputRef.current.value = "";
    }
  }

  function handleEditSave() {
    if (!editBook || !editTitle.trim() || !editAuthor.trim()) return;
    startSave(async () => {
      const formData = new FormData();
      formData.set("title", editTitle.trim());
      formData.set("author", editAuthor.trim());
      formData.set("location_detail", editLocation.trim());
      formData.set("cover_image", editCoverImage);
      appendCallNumber(formData, callScheme, editCallNumber);
      const result = await updateBook(editBook.id, formData);
      if (!result.success) {
        setEditError(result.error || "수정에 실패했습니다.");
        return;
      }
      setEditBook(null);
      loadBooks();
    });
  }

  // --- Delete ---
  function openDeleteConfirm(book: ShelfBook) {
    setDeleteTarget(book);
    setDeleteRentalInfo(null);
    startCheckDelete(async () => {
      const info = await getBookRentalCount(book.id);
      setDeleteRentalInfo(info);
    });
  }

  function handleDelete(lost = false) {
    if (!deleteTarget) return;
    startDelete(async () => {
      const result = await deleteBook(deleteTarget.id, { lost });
      if (result.success) {
        setDeleteTarget(null);
        setDeleteRentalInfo(null);
        loadBooks();
      } else {
        setRegError(result.error || "삭제에 실패했습니다.");
        setDeleteTarget(null);
        setDeleteRentalInfo(null);
      }
    });
  }

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleImageUpload}
      />
      {/* Header */}
      <Link href="/admin/books/new" className="mb-2 inline-block">
        <Button variant="ghost" size="sm" className="-ml-3">
          <ArrowLeft className="size-4" />
          서재 관리
        </Button>
      </Link>
      <div className="page-head !mb-0">
        <h1 className="page-title min-w-0 truncate">{shelfName}</h1>
        <p className="flex shrink-0 items-baseline gap-1">
          <span className="num text-4xl">{books.length}</span>
          <span className="text-sm font-semibold">권</span>
        </p>
      </div>

      {/* ===== Mobile registration ===== */}
      <div className="md:hidden">
        {scanning ? (
          <div className="sheet">
            <div className="space-y-3 p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-extrabold tracking-[-0.035em]">바코드 스캔</h2>
                <Button variant="ghost" size="sm" onClick={stopScanning}>
                  <X className="size-4" />
                  취소
                </Button>
              </div>
              <div
                id="shelf-barcode-reader"
                className="w-full rounded-lg overflow-hidden bg-black"
                style={{ minHeight: 280 }}
              />
              <p className="text-center text-base font-semibold">
                책 뒷면의 바코드를 카메라에 비춰주세요
              </p>
            </div>
          </div>
        ) : mobileSearching ? (
          <div className="panel flex flex-col items-center gap-3 p-8">
            <Loader2 className="size-8 animate-spin text-muted-foreground" />
            <p className="text-sm text-muted-foreground">도서 정보 검색 중...</p>
          </div>
        ) : bookInfo ? (
          <>
          <div className="sheet">
            <div className="space-y-4 p-4">
              <div className="flex items-center justify-between border-b border-line pb-2">
                <h2 className="text-lg font-extrabold tracking-[-0.035em]">도서 정보</h2>
                <Button variant="outline" size="sm" onClick={resetRegistration}>
                  <RotateCcw className="size-4" />
                  처음으로
                </Button>
              </div>

              {regError && (
                <div className="tone-danger flex items-center gap-2 rounded-[14px] p-3 text-sm font-semibold">
                  <AlertCircle className="size-4 shrink-0" />
                  {regError}
                </div>
              )}
              {regSuccess && (
                <div className="tone-ok flex items-center gap-2 rounded-[14px] p-3 text-sm font-semibold">
                  <CheckCircle2 className="size-4 shrink-0" />
                  등록 완료!
                </div>
              )}

              {manualEntryMode && (
                <div className="tone-info space-y-3 rounded-[14px] p-4">
                  <div className="flex items-start gap-2">
                    <BookPlus className="mt-0.5 size-5 shrink-0" />
                    <div className="space-y-1">
                      <p className="text-sm font-bold">
                        수동 등록 모드
                      </p>
                      <p className="text-xs">
                        숫자만 입력하면 자동으로 BV 형식이 됩니다 (예: 50 → BV000050). 비워두면 자동 발급됩니다.
                      </p>
                    </div>
                  </div>
                  <div>
                    <label className="field-label">자체 바코드</label>
                    <Input
                      placeholder="예: 50 (숫자만 입력)"
                      value={customBarcode}
                      onChange={(e) => { setCustomBarcode(e.target.value); setBarcodeCheck("idle"); }}
                      onBlur={() => {
                        const normalized = normalizeSelfBarcode(customBarcode);
                        if (normalized) {
                          setCustomBarcode(normalized);
                          checkSelfBarcode(normalized);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          const normalized = normalizeSelfBarcode(customBarcode);
                          if (normalized) {
                            setCustomBarcode(normalized);
                            checkSelfBarcode(normalized);
                          }
                        }
                      }}
                      className="h-12"
                    />
                    {customBarcode.trim() && (
                      <div className="flex items-center gap-2 text-sm">
                        <span className="text-muted-foreground">최종: <b className="font-mono text-foreground">{normalizeSelfBarcode(customBarcode)}</b></span>
                        {barcodeCheck === "checking" && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
                        {barcodeCheck === "available" && <span className="font-semibold text-ink-ok">✓ 사용 가능</span>}
                        {barcodeCheck === "taken" && <span className="font-semibold text-ink-danger">✗ 이미 사용 중{barcodeCheckTitle ? ` (${barcodeCheckTitle})` : ""}</span>}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {duplicateDetected && (
                <div className="tone-warn space-y-3 rounded-[14px] p-4">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 size-5 shrink-0" />
                    <div className="space-y-1">
                      <p className="text-sm font-bold">
                        이미 등록된 도서입니다
                      </p>
                      <p className="text-xs">
                        복본(같은 책 2권 이상)인 경우 자체 바코드 스티커를 붙이고 입력해주세요.
                      </p>
                    </div>
                  </div>
                  <div>
                    <label className="field-label">자체 바코드</label>
                    <Input
                      placeholder="자체 바코드 번호 입력"
                      value={customBarcode}
                      onChange={(e) => setCustomBarcode(e.target.value)}
                      className="h-12"
                    />
                  </div>
                </div>
              )}

              {/* Cover image */}
              <div
                className="flex flex-col items-center gap-2 outline-none"
                tabIndex={0}
                onPaste={handleCoverPaste}
                title="이미지를 복사한 뒤 여기를 클릭하고 Cmd/Ctrl+V 로 붙여넣기"
              >
                {bookInfo.cover_image ? (
                  <div className="relative">
                    <img src={bookInfo.cover_image} alt={bookInfo.title} className="h-32 w-24 rounded-md border border-line bg-secondary object-cover" />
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
                <span className="text-[10px] text-muted-foreground text-center">클릭 후 붙여넣기(⌘V) 가능</span>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="field-label">도서명</label>
                  <Input value={bookInfo.title} onChange={(e) => setBookInfo({ ...bookInfo, title: e.target.value })} className="h-10" />
                </div>
                <div>
                  <label className="field-label">저자</label>
                  <Input value={bookInfo.author} onChange={(e) => setBookInfo({ ...bookInfo, author: e.target.value })} className="h-10" />
                </div>
                <div>
                  <label className="field-label">출판사</label>
                  <Input value={bookInfo.publisher} onChange={(e) => setBookInfo({ ...bookInfo, publisher: e.target.value })} className="h-10" />
                </div>
                {!manualEntryMode && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="field-label">ISBN</label>
                      <Input value={bookInfo.isbn || ""} onChange={(e) => setBookInfo({ ...bookInfo, isbn: e.target.value })} className="h-10 font-mono text-xs" />
                    </div>
                    <div>
                      <label className="field-label">바코드</label>
                      <Input value={barcode} disabled className="h-10 font-mono text-xs" />
                    </div>
                  </div>
                )}
                <div>
                  <label className="field-label">번역자</label>
                  <Input value={bookInfo.translators || ""} onChange={(e) => setBookInfo({ ...bookInfo, translators: e.target.value })} className="h-10" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="field-label">출판일</label>
                    <Input value={bookInfo.published_at || ""} onChange={(e) => setBookInfo({ ...bookInfo, published_at: e.target.value })} className="h-10" placeholder="YYYY-MM-DD" />
                  </div>
                  <div>
                    <label className="field-label">카테고리</label>
                    <Input value={bookInfo.category || ""} onChange={(e) => setBookInfo({ ...bookInfo, category: e.target.value })} className="h-10 text-xs" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="field-label">정가</label>
                    <Input type="number" value={bookInfo.price || 0} onChange={(e) => setBookInfo({ ...bookInfo, price: Number(e.target.value) })} className="h-10" />
                  </div>
                  <div>
                    <label className="field-label">판매가</label>
                    <Input type="number" value={bookInfo.sale_price || 0} onChange={(e) => setBookInfo({ ...bookInfo, sale_price: Number(e.target.value) })} className="h-10" />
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
                {callScheme && (
                  <CallNumberInput
                    value={bookInfo.call_number ?? ""}
                    onChange={(v) => setBookInfo({ ...bookInfo, call_number: v })}
                    scheme={callScheme}
                    inputClassName="h-11"
                  />
                )}
                {arEnabled && (
                  <ArFieldsEditor value={arValues} onChange={setArValues} title={bookInfo.title} />
                )}
              </div>

              <hr className="rule" />

              <div>
                <label className="field-label">상세 위치</label>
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
                    className="h-12 w-32"
                  />
                  <span className="text-sm text-muted-foreground">일</span>
                </div>
              </div>

            </div>
          </div>

          {/* Floating register button */}
          <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-background p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <Button
              size="lg"
              className="h-14 w-full text-lg font-bold"
              onClick={handleRegister}
              disabled={isRegistering || !bookInfo?.title.trim()}
            >
              {isRegistering ? (
                <Loader2 className="size-5 animate-spin" />
              ) : (
                <BookPlus className="size-5" />
              )}
              {duplicateDetected ? "자체 바코드로 등록" : manualEntryMode ? "수동 등록" : "도서 등록"}
            </Button>
          </div>
          {/* Spacer for floating button */}
          <div className="h-20" />
          </>
        ) : (
          <div>
            <div className="space-y-3">
              {regError && (
                <div className="space-y-3">
                  <div className="tone-danger flex items-center gap-2 rounded-[14px] p-3 text-sm font-semibold">
                    <AlertCircle className="size-4 shrink-0" />
                    {regError}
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
                        setRegError("");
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
              {regSuccess && (
                <div className="tone-ok flex items-center gap-2 rounded-[14px] p-3 text-sm font-semibold">
                  <CheckCircle2 className="size-4 shrink-0" />
                  등록 완료!
                </div>
              )}

              <button
                onClick={startScanning}
                className="flex w-full cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-[1.5px] border-line bg-brand-soft text-black transition-transform active:scale-[0.98]"
                style={{ minHeight: 160 }}
              >
                <span className="flex size-14 items-center justify-center rounded-full border border-line bg-card">
                  <Camera className="size-7" strokeWidth={1.75} />
                </span>
                <span className="text-xl font-extrabold tracking-[-0.035em]">바코드 스캔으로 등록</span>
                <span className="text-xs">터치하여 카메라 열기</span>
              </button>

              <div className="flex items-center gap-2 pt-1">
                <div className="h-px flex-1 bg-line" />
                <span className="text-xs font-semibold text-muted-foreground">또는</span>
                <div className="h-px flex-1 bg-line" />
              </div>

              <div>
                <label className="field-label">ISBN 직접 입력</label>
                <div className="flex gap-2">
                  <Input
                    placeholder="ISBN 번호 입력"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleMobileManualSearch()}
                    className="h-12 min-w-0 flex-1"
                    inputMode="numeric"
                  />
                  <Button variant="outline" className="h-12 shrink-0 px-6" onClick={handleMobileManualSearch} disabled={!barcode.trim()}>
                    검색
                  </Button>
                </div>
              </div>

              <div className="sheet px-4">
                <Link
                  href={`/admin/books/shelf/${encodeURIComponent(shelfName)}/manual`}
                  className="list-row cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 font-bold">
                    <Pencil className="size-5" />
                    자체 등록 (전용 페이지)
                  </span>
                  <ChevronRight className="size-4 text-muted-foreground" />
                </Link>
                <button onClick={startManualEntry} className="list-row w-full cursor-pointer !px-0 text-left">
                  <span className="flex items-center gap-2.5 font-bold">
                    <Pencil className="size-5" />
                    ISBN 없이 수동 입력
                  </span>
                  <ChevronRight className="size-4 text-muted-foreground" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ===== Desktop registration ===== */}
      <section className="sheet hidden p-5 md:block">
        <h2 className="section-title mb-4">도서 등록</h2>
        <div>
          {regSuccess && (
            <div className="tone-ok flex items-center gap-2 rounded-[14px] p-3 text-sm font-semibold mb-3">
              <CheckCircle2 className="size-4 shrink-0" />
              등록 완료!
            </div>
          )}
          {regError && (
            <div className="space-y-2 mb-3">
              <div className="tone-danger flex items-center gap-2 rounded-[14px] p-3 text-sm font-semibold">
                <AlertCircle className="size-4 shrink-0" />
                {regError}
              </div>
              {barcode && !bookInfo && (
                <Button
                  variant="outline"
                  size="sm"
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
                    setRegError("");
                    setDuplicateDetected(false);
                  }}
                >
                  <Pencil className="size-4" />
                  이 바코드로 수동 입력하기
                </Button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-end gap-2">
            <div className="max-w-md flex-1">
              <label className="field-label">바코드/ISBN</label>
              <div className="flex gap-1.5">
                <Input
                  placeholder="바코드 입력"
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleBookSearch()}
                  className="h-12 font-mono text-lg"
                />
                <Button
                  className="h-12 shrink-0"
                  onClick={handleBookSearch}
                  disabled={isSearchingBook || !barcode.trim()}
                >
                  {isSearchingBook ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
                </Button>
              </div>
            </div>
            <Button variant="outline" className="h-12" onClick={() => { setTitleSearchOpen(true); setTitleSearchError(""); setTitleResults([]); setTitleQuery(""); }}>
              <Search className="size-4" />
              도서명으로 검색
            </Button>
            <Link href={`/admin/books/shelf/${encodeURIComponent(shelfName)}/manual`}>
              <Button variant="outline" className="h-12">
                <Pencil className="size-4" />
                자체 등록 (전용 페이지)
              </Button>
            </Link>
          </div>

          {manualEntryMode && (
            <div className="tone-info mt-3 flex items-start gap-2 rounded-[14px] p-3">
              <BookPlus className="mt-0.5 size-4 shrink-0" />
              <p className="text-xs">
                수동 등록 모드: ISBN이 없는 도서입니다. 자체 바코드를 붙이고 번호를 입력해주세요.
              </p>
            </div>
          )}

          {duplicateDetected && bookInfo && (
            <div className="tone-warn mt-3 flex items-start gap-2 rounded-[14px] p-3">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <p className="text-xs">
                이미 등록된 도서입니다: &laquo;{bookInfo.title}&raquo;. 복본인 경우 자체 바코드 스티커를 붙이고 입력해주세요.
              </p>
            </div>
          )}

          {bookInfo && (
            <div className="mt-5 space-y-4 border-t border-line pt-5">
              <div className="flex gap-4">
                <div className="shrink-0 flex flex-col items-center gap-1">
                  {bookInfo.cover_image ? (
                    <div className="relative">
                      <img src={bookInfo.cover_image} alt={bookInfo.title} className="h-28 w-20 rounded-md border border-line bg-secondary object-cover" />
                      <button
                        type="button"
                        className="icon-btn absolute -right-2 -top-2 flex size-6 items-center justify-center rounded-full border border-line bg-card"
                        onClick={() => setBookInfo({ ...bookInfo, cover_image: "" })}
                      >
                        <X className="size-3" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isUploading}
                      className="icon-btn flex h-28 w-20 flex-col items-center justify-center gap-0.5 rounded-md border border-dashed border-panel-border bg-panel transition-colors hover:border-line"
                    >
                      {isUploading ? (
                        <Loader2 className="size-4 animate-spin text-muted-foreground" />
                      ) : (
                        <>
                          <Camera className="size-4 text-muted-foreground" />
                          <span className="text-[9px] text-muted-foreground">표지</span>
                        </>
                      )}
                    </button>
                  )}
                  {bookInfo.cover_image && (
                    <button
                      type="button"
                      className="icon-btn text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isUploading}
                    >
                      변경
                    </button>
                  )}
                </div>
                <div className="grid flex-1 grid-cols-2 gap-x-4 gap-y-3 xl:grid-cols-4">
                  <div className="col-span-2">
                    <label className="field-label">도서명</label>
                    <Input value={bookInfo.title} onChange={(e) => setBookInfo({ ...bookInfo, title: e.target.value })} className="h-10" />
                  </div>
                  <div>
                    <label className="field-label">저자</label>
                    <Input value={bookInfo.author} onChange={(e) => setBookInfo({ ...bookInfo, author: e.target.value })} className="h-10" />
                  </div>
                  <div>
                    <label className="field-label">출판사</label>
                    <Input value={bookInfo.publisher} onChange={(e) => setBookInfo({ ...bookInfo, publisher: e.target.value })} className="h-10" />
                  </div>
                  {!manualEntryMode && (
                    <div>
                      <label className="field-label">ISBN</label>
                      <Input value={bookInfo.isbn || ""} onChange={(e) => setBookInfo({ ...bookInfo, isbn: e.target.value })} className="h-10 font-mono text-sm" />
                    </div>
                  )}
                  <div>
                    <label className="field-label">번역자</label>
                    <Input value={bookInfo.translators || ""} onChange={(e) => setBookInfo({ ...bookInfo, translators: e.target.value })} className="h-10" />
                  </div>
                  <div>
                    <label className="field-label">출판일</label>
                    <Input value={bookInfo.published_at || ""} onChange={(e) => setBookInfo({ ...bookInfo, published_at: e.target.value })} className="h-10" placeholder="YYYY-MM-DD" />
                  </div>
                  <div>
                    <label className="field-label">카테고리</label>
                    <Input value={bookInfo.category || ""} onChange={(e) => setBookInfo({ ...bookInfo, category: e.target.value })} className="h-10 text-sm" />
                  </div>
                  <div>
                    <label className="field-label">정가</label>
                    <Input type="number" value={bookInfo.price || 0} onChange={(e) => setBookInfo({ ...bookInfo, price: Number(e.target.value) })} className="h-10" />
                  </div>
                  <div>
                    <label className="field-label">판매가</label>
                    <Input type="number" value={bookInfo.sale_price || 0} onChange={(e) => setBookInfo({ ...bookInfo, sale_price: Number(e.target.value) })} className="h-10" />
                  </div>
                  <div className="col-span-2 xl:col-span-4">
                    <label className="field-label">소개</label>
                    <textarea
                      value={bookInfo.description}
                      onChange={(e) => setBookInfo({ ...bookInfo, description: e.target.value })}
                      className="min-h-[60px] w-full resize-y rounded-lg border border-input bg-card px-3 py-2 text-base outline-none focus-visible:ring-[3px] focus-visible:ring-brand"
                      rows={2}
                    />
                  </div>
                  {callScheme && (
                    <div className="col-span-2 xl:col-span-4">
                      <CallNumberInput
                        value={bookInfo.call_number ?? ""}
                        onChange={(v) => setBookInfo({ ...bookInfo, call_number: v })}
                        scheme={callScheme}
                      />
                    </div>
                  )}
                  {arEnabled && (
                    <div className="col-span-2 xl:col-span-4">
                      <ArFieldsEditor value={arValues} onChange={setArValues} title={bookInfo.title} inputClassName="h-10" />
                    </div>
                  )}
                  <div className="col-span-2 xl:col-span-4">
                    <hr className="rule my-1" />
                  </div>
                  {manualEntryMode && (
                    <div>
                      <label className="field-label">자체 바코드</label>
                      <Input
                        placeholder="예: 20 → BV000020"
                        value={customBarcode}
                        onChange={(e) => setCustomBarcode(e.target.value)}
                        onBlur={() => { const n = normalizeSelfBarcode(customBarcode); if (n) setCustomBarcode(n); }}
                        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); const n = normalizeSelfBarcode(customBarcode); if (n) setCustomBarcode(n); } }}
                        className="h-10"
                      />
                      {customBarcode.trim() && (
                        <p className="text-[11px] mt-0.5 flex items-center gap-1">
                          <span className="text-muted-foreground">→ <b className="font-mono text-foreground">{normalizeSelfBarcode(customBarcode)}</b></span>
                          {barcodeCheck === "checking" && <Loader2 className="size-3 animate-spin text-muted-foreground" />}
                          {barcodeCheck === "available" && <span className="font-semibold text-ink-ok">✓ 사용가능</span>}
                          {barcodeCheck === "taken" && <span className="font-semibold text-ink-danger">✗ 사용중</span>}
                        </p>
                      )}
                    </div>
                  )}
                  {duplicateDetected && (
                    <div>
                      <label className="field-label">자체 바코드</label>
                      <Input
                        placeholder="예: 20 → BV000020"
                        value={customBarcode}
                        onChange={(e) => setCustomBarcode(e.target.value)}
                        onBlur={() => { const n = normalizeSelfBarcode(customBarcode); if (n) setCustomBarcode(n); }}
                        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); const n = normalizeSelfBarcode(customBarcode); if (n) setCustomBarcode(n); } }}
                        className="h-10"
                      />
                      {customBarcode.trim() && (
                        <p className="text-[11px] mt-0.5 flex items-center gap-1">
                          <span className="text-muted-foreground">→ <b className="font-mono text-foreground">{normalizeSelfBarcode(customBarcode)}</b></span>
                          {barcodeCheck === "checking" && <Loader2 className="size-3 animate-spin text-muted-foreground" />}
                          {barcodeCheck === "available" && <span className="font-semibold text-ink-ok">✓ 사용가능</span>}
                          {barcodeCheck === "taken" && <span className="font-semibold text-ink-danger">✗ 사용중</span>}
                        </p>
                      )}
                    </div>
                  )}
                  <div>
                    <label className="field-label">상세 위치</label>
                    <Input placeholder="예: A-3" value={locationDetail} onChange={(e) => setLocationDetail(e.target.value)} className="h-10" />
                  </div>
                  <div>
                    <label className="field-label">대여 기간</label>
                    <div className="flex items-center gap-1">
                      <Input type="number" min={1} max={90} placeholder="기본값" value={rentalDays} onChange={(e) => setRentalDays(e.target.value)} className="h-10 w-24" />
                      <span className="text-xs text-muted-foreground">일</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={resetRegistration}>취소</Button>
                <Button onClick={handleRegister} disabled={isRegistering || !bookInfo?.title.trim()}>
                  {isRegistering ? <Loader2 className="size-4 animate-spin" /> : <BookPlus className="size-4" />}
                  {duplicateDetected ? "복본 등록" : manualEntryMode ? "수동 등록" : "등록"}
                </Button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ===== Book list ===== */}
      <section>
        <div className="mb-3 flex items-end justify-between gap-3 border-b border-line pb-2">
          <h2 className="text-lg font-extrabold tracking-[-0.035em]">도서 목록</h2>
          <div className="relative w-52 md:w-80">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="제목 또는 저자 검색..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-10 pl-10"
            />
          </div>
        </div>
        <div>
          {isLoading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="empty">
              <BookPlus className="size-8" strokeWidth={1.5} />
              <p className="font-semibold text-foreground">
                {searchQuery ? "검색 결과가 없습니다." : "등록된 도서가 없습니다."}
              </p>
            </div>
          ) : (
            <>
              {/* Desktop table */}
              <div className="sheet hidden overflow-hidden md:block">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line">
                      <th className="p-3 text-left text-[0.8125rem] font-bold w-[3.75rem]"></th>
                      <th className="p-3 text-left text-[0.8125rem] font-bold">제목</th>
                      <th className="p-3 text-left text-[0.8125rem] font-bold w-32">저자</th>
                      <th className="p-3 text-left text-[0.8125rem] font-bold w-32">바코드</th>
                      <th className="p-3 text-left text-[0.8125rem] font-bold w-20">위치</th>
                      <th className="p-3 text-left text-[0.8125rem] font-bold w-20">상태</th>
                      <th className="p-3 text-left text-[0.8125rem] font-bold w-20">액션</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginated.map((book) => (
                      <tr
                        key={book.id}
                        className="cursor-pointer border-b border-hairline last:border-0 hover:bg-secondary"
                        onClick={() => openEdit(book)}
                      >
                        <td className="p-3">
                          {book.cover_image ? (
                            <img src={book.cover_image} alt="" className="h-12 w-9 max-w-none rounded-[5px] border border-line bg-secondary object-cover" />
                          ) : (
                            <div className="h-12 w-9 max-w-none rounded-[5px] border border-line bg-panel" />
                          )}
                        </td>
                        <td className="max-w-[280px] truncate p-3 font-semibold">
                          {book.title}
                          {callScheme && book.call_number && <CallNumberBadge value={book.call_number} className="ml-2 align-middle" />}
                        </td>
                        <td className="p-3 text-muted-foreground truncate">{book.author}</td>
                        <td className="p-3 text-muted-foreground font-mono text-xs">{book.barcode}</td>
                        <td className="p-3">
                          {book.location_detail ? <Badge variant="secondary">{book.location_detail}</Badge> : <span className="text-muted-foreground">-</span>}
                        </td>
                        <td className="p-3">
                          <Badge variant={book.is_available ? "success" : "info"}>
                            {book.is_available ? "비치" : "대출중"}
                          </Badge>
                        </td>
                        <td className="p-3">
                          <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
                            <Button variant="ghost" size="icon" className="icon-btn size-10" onClick={() => openEdit(book)}>
                              <Pencil className="size-4" />
                            </Button>
                            <Button variant="ghost" size="icon" className="icon-btn size-10" onClick={() => openDeleteConfirm(book)}>
                              <Trash2 className="size-4 text-ink-danger" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile card list */}
              <div className="sheet overflow-hidden md:hidden">
                {paginated.map((book) => (
                  <div
                    key={book.id}
                    className="flex cursor-pointer items-center gap-3 border-b border-hairline p-3 last:border-b-0 active:bg-accent"
                    onClick={() => openEdit(book)}
                  >
                    {book.cover_image ? (
                      <img src={book.cover_image} alt="" className="h-16 w-12 shrink-0 rounded-[5px] border border-line bg-secondary object-cover" />
                    ) : (
                      <div className="h-16 w-12 shrink-0 rounded-[5px] border border-line bg-panel" />
                    )}
                    <div className="flex-1 min-w-0 space-y-1">
                      <p className="line-clamp-2 font-semibold leading-tight">{book.title}</p>
                      <p className="text-xs text-muted-foreground truncate">{book.author}</p>
                      <div className="flex items-center gap-1.5">
                        {callScheme && book.call_number && <CallNumberBadge value={book.call_number} />}
                        <Badge variant="secondary">{book.location_detail}</Badge>
                        <Badge variant={book.is_available ? "success" : "info"}>
                          {book.is_available ? "비치" : "대출중"}
                        </Badge>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col" onClick={(e) => e.stopPropagation()}>
                      <Button variant="ghost" size="icon" className="icon-btn size-10" onClick={() => openEdit(book)}>
                        <Pencil className="size-4" />
                      </Button>
                      <Button variant="ghost" size="icon" className="icon-btn size-10" onClick={() => openDeleteConfirm(book)}>
                        <Trash2 className="size-4 text-ink-danger" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <Pager
                  page={currentPage}
                  totalPages={totalPages}
                  onPrev={() => setCurrentPage((p) => p - 1)}
                  onNext={() => setCurrentPage((p) => p + 1)}
                  className="mt-4"
                />
              )}
            </>
          )}
        </div>
      </section>

      {/* Edit dialog */}
      <Dialog open={!!editBook} onOpenChange={(open) => { if (!open) setEditBook(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl">도서 편집</DialogTitle>
          </DialogHeader>
          {editBook && (
            <div className="space-y-5 mt-2">
              {editError && (
                <div className="tone-danger flex items-center gap-2 rounded-[14px] p-3 text-sm font-semibold">
                  <AlertCircle className="size-5 shrink-0" />
                  {editError}
                </div>
              )}
              <input
                ref={editFileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleEditImageUpload}
              />
              <div className="flex gap-4 items-start">
                <div className="shrink-0 flex flex-col items-center gap-2">
                  {editCoverImage ? (
                    <div className="relative">
                      <img src={editCoverImage} alt="" className="h-28 w-20 rounded-md border border-line bg-secondary object-cover" />
                      <button
                        type="button"
                        className="icon-btn absolute -right-2 -top-2 flex size-7 items-center justify-center rounded-full border border-line bg-card"
                        onClick={() => setEditCoverImage("")}
                      >
                        <X className="size-4" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => editFileInputRef.current?.click()}
                      disabled={isEditUploading}
                      className="icon-btn flex h-28 w-20 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-panel-border bg-panel transition-colors hover:border-line"
                    >
                      {isEditUploading ? (
                        <Loader2 className="size-5 animate-spin text-muted-foreground" />
                      ) : (
                        <>
                          <Camera className="size-6 text-muted-foreground" />
                          <span className="text-xs text-muted-foreground">표지 추가</span>
                        </>
                      )}
                    </button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 px-3 text-sm"
                    onClick={() => editFileInputRef.current?.click()}
                    disabled={isEditUploading}
                  >
                    {isEditUploading ? <Loader2 className="size-4 animate-spin" /> : <Camera className="size-4" />}
                    {editCoverImage ? "표지 변경" : "표지 업로드"}
                  </Button>
                </div>
                <div className="text-base text-muted-foreground space-y-1.5 pt-1">
                  <p>바코드: <span className="font-mono">{editBook.barcode}</span></p>
                  <p>서재: {shelfName}</p>
                </div>
              </div>
              <div>
                <label className="field-label">제목</label>
                <Input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} className="h-12 text-base" />
              </div>
              <div>
                <label className="field-label">저자</label>
                <Input value={editAuthor} onChange={(e) => setEditAuthor(e.target.value)} className="h-12 text-base" />
              </div>
              <div>
                <label className="field-label">상세 위치</label>
                <Input value={editLocation} onChange={(e) => setEditLocation(e.target.value)} className="h-12 text-base" />
              </div>
              {callScheme && (
                <CallNumberInput value={editCallNumber} onChange={setEditCallNumber} scheme={callScheme} inputClassName="h-12 text-base" />
              )}
              <Button className="w-full h-14 text-lg" onClick={handleEditSave} disabled={isSaving || !editTitle.trim()}>
                {isSaving ? <Loader2 className="size-5 animate-spin" /> : <CheckCircle2 className="size-5" />}
                저장
              </Button>
              <Button
                variant="destructive"
                className="w-full h-14 text-lg"
                onClick={() => { openDeleteConfirm(editBook); setEditBook(null); }}
              >
                <Trash2 className="size-5" />
                삭제
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <Dialog open={!!deleteTarget} onOpenChange={(open) => { if (!open) { setDeleteTarget(null); setDeleteRentalInfo(null); } }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-xl">도서 삭제</DialogTitle>
          </DialogHeader>
          {deleteTarget && (
            <div className="space-y-5 mt-2">
              {isCheckingDelete ? (
                <div className="flex items-center justify-center py-6">
                  <Loader2 className="size-5 animate-spin text-muted-foreground" />
                </div>
              ) : deleteRentalInfo?.active ? (
                <>
                  <div className="tone-danger flex items-start gap-2 rounded-[14px] p-4">
                    <AlertCircle className="mt-0.5 size-5 shrink-0" />
                    {lostDeleteAllowed ? (
                      <p className="text-base">
                        &quot;{deleteTarget.title}&quot;은(는) 지금 대출 중이에요.
                        <br />
                        잃어버린 책이면 반납하지 않고 분실로 처리해 삭제할 수 있어요.
                      </p>
                    ) : (
                      <p className="text-base">
                        현재 대출 중인 도서는 삭제할 수 없습니다.
                      </p>
                    )}
                  </div>
                  {lostDeleteAllowed ? (
                    <div className="flex gap-3">
                      <Button variant="outline" className="flex-1 h-14 text-lg" onClick={() => { setDeleteTarget(null); setDeleteRentalInfo(null); }}>취소</Button>
                      <Button variant="destructive" className="flex-1 h-14 text-lg" onClick={() => handleDelete(true)} disabled={isDeleting}>
                        {isDeleting ? <Loader2 className="size-5 animate-spin" /> : <Trash2 className="size-5" />}
                        분실 처리 후 삭제
                      </Button>
                    </div>
                  ) : (
                    <Button variant="outline" className="w-full h-14 text-lg" onClick={() => { setDeleteTarget(null); setDeleteRentalInfo(null); }}>닫기</Button>
                  )}
                </>
              ) : (
                <>
                  <p className="text-lg text-muted-foreground">
                    &quot;{deleteTarget.title}&quot;을(를) 정말 삭제하시겠습니까?
                  </p>
                  {deleteRentalInfo && deleteRentalInfo.total > 0 && (
                    <div className="tone-warn flex items-start gap-2 rounded-[14px] p-4">
                      <AlertTriangle className="mt-0.5 size-5 shrink-0" />
                      <p className="text-base">
                        이 도서는 총 {deleteRentalInfo.total}건의 대여 기록이 있습니다.
                      </p>
                    </div>
                  )}
                  <div className="flex gap-3">
                    <Button variant="outline" className="flex-1 h-14 text-lg" onClick={() => { setDeleteTarget(null); setDeleteRentalInfo(null); }}>취소</Button>
                    <Button variant="destructive" className="flex-1 h-14 text-lg" onClick={() => handleDelete()} disabled={isDeleting}>
                      {isDeleting ? <Loader2 className="size-5 animate-spin" /> : <Trash2 className="size-5" />}
                      삭제
                    </Button>
                  </div>
                </>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* 도서명으로 검색 */}
      <Dialog open={titleSearchOpen} onOpenChange={setTitleSearchOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-xl">도서명으로 검색</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="flex gap-2">
              <Input
                autoFocus
                placeholder="도서명을 입력하세요"
                value={titleQuery}
                onChange={(e) => setTitleQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleTitleSearch()}
              />
              <Button onClick={handleTitleSearch} disabled={isTitleSearching || !titleQuery.trim()}>
                {isTitleSearching ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
              </Button>
            </div>
            {titleSearchError && (
              <p className="text-sm text-ink-danger">{titleSearchError}</p>
            )}
            <div className="max-h-[50vh] overflow-y-auto space-y-2">
              {titleResults.map((book, i) => (
                <button
                  key={`${book.isbn}-${i}`}
                  type="button"
                  onClick={() => selectSearchResult(book)}
                  className="icon-btn flex w-full gap-3 rounded-[14px] border border-line bg-card p-2 text-left transition-colors hover:bg-secondary active:bg-accent"
                >
                  {book.cover_image ? (
                    <img src={book.cover_image} alt="" className="h-16 w-12 shrink-0 rounded-[5px] border border-line bg-secondary object-cover" />
                  ) : (
                    <div className="flex h-16 w-12 shrink-0 items-center justify-center rounded-[5px] border border-line bg-panel">
                      <BookPlus className="size-4 text-muted-foreground" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium line-clamp-2">{book.title}</p>
                    <p className="text-xs text-muted-foreground truncate">{book.author}</p>
                    <p className="text-xs text-muted-foreground truncate">{book.publisher}</p>
                  </div>
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              선택하면 도서 정보가 채워지고, 등록 시 자체 바코드(BV…)가 자동 발급됩니다.
            </p>
          </div>
        </DialogContent>
      </Dialog>

      {/* 등록 확인 다이얼로그 */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl">도서를 등록할까요?</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="panel divide-y divide-panel-border">
              <div className="flex justify-between items-center px-4 py-3">
                <span className="text-sm text-muted-foreground">담당 사서</span>
                <span className="text-base font-bold">{adminName || "-"}</span>
              </div>
              <div className="flex justify-between items-center px-4 py-3 gap-3">
                <span className="text-sm text-muted-foreground shrink-0">도서명</span>
                <span className="text-base font-bold text-right line-clamp-2">{bookInfo?.title}</span>
              </div>
              <div className="flex justify-between items-center px-4 py-3">
                <span className="text-sm text-muted-foreground">자체 바코드</span>
                <span className="text-base font-bold font-mono">{confirmBarcode}</span>
              </div>
              <div className="flex justify-between items-center px-4 py-3">
                <span className="text-sm text-muted-foreground">서재 위치</span>
                <span className="text-base font-bold">{shelfName}</span>
              </div>
            </div>
            <div className="flex gap-3">
              <Button variant="outline" className="flex-1 h-12" onClick={() => setConfirmOpen(false)} disabled={isRegistering}>
                취소
              </Button>
              <Button className="flex-1 h-12 font-semibold" onClick={doRegister} disabled={isRegistering}>
                {isRegistering ? <Loader2 className="size-4 animate-spin" /> : null}
                등록하기
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
