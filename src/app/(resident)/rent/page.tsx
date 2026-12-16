"use client";

import { useState, useRef, useTransition, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Camera,
  CameraOff,
  X,
  BookOpen,
  MapPin,
  ScanBarcode,
  Search,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Settings,
  ArrowLeft,
  Candy,
  TrendingUp,
  Undo2,
  LogOut,
  LogIn,
  BookDown,
} from "lucide-react";
import { getReturnableRentals, lookupBookByBarcode, selfCheckout, selfReturn } from "@/app/actions/rentals";
import { speakBorrowed } from "@/lib/kiosk-voice";
import { getBooks } from "@/app/actions/books";
import { getShelves } from "@/app/actions/shelves";
import { getPopularSearches } from "@/app/actions/recommendations";
import { getPublicSettings } from "@/app/actions/settings";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { KioskPanel } from "./kiosk-panel";
import { allowsKioskReturn, allowsSelfReturn, usesReturnBox } from "@/lib/site-mode";
import { isKioskHere } from "@/lib/kiosk";
import { BookCover, SubHeader } from "../_parts/ui";
import { ShelfMap, type MapDrag, type Shelf } from "../_parts/shelf-map";
import { useIsKioskApp } from "@/lib/use-kiosk-app";
import { getCurrentUser, signOut } from "@/app/actions/auth";
import { ReaderRent } from "./reader-rent";
import { ReaderReturn } from "./reader-return";
import { SangsikQuizChip, useSangsikQuiz } from "@/components/sangsik-quiz";

const LOGIN_REQUIRED = "로그인이 필요합니다.";

type PopularSearch = { query: string; count: number };

interface BookResult {
  id: string;
  title: string;
  author: string;
  cover_image: string | null;
  barcode: string;
  is_available: boolean;
  location_group: string;
  location_detail: string;
  publisher: string;
  due_date: string | null;
  /** 바코드 조회 결과에만 있음: 지금 로그인한 회원이 빌린 책인지 */
  rented_by_me?: boolean;
  /** 바코드 조회 결과에만 있음: 이 책 대여 기간(일) */
  rental_days?: number;
  /** 제목 검색 결과에만 있음: 상식이 독서퀴즈가 있는 책 */
  sangsik_isbn?: string | null;
}

export default function RentPage() {
  const router = useRouter();
  const [scanning, setScanning] = useState(false);
  const [barcode, setBarcode] = useState("");
  const [book, setBook] = useState<BookResult | null>(null);
  const [error, setError] = useState("");
  const [isLoading, startTransition] = useTransition();
  const scannerRef = useRef<unknown>(null);
  const [shelves, setShelves] = useState<Shelf[]>([]);
  const [mapOpen, setMapOpen] = useState(false);
  const [mapScale, setMapScale] = useState(1);
  const [mapPos, setMapPos] = useState({ x: 0, y: 0 });
  const mapDragRef = useRef<MapDrag | null>(null);
  const [checkoutStep, setCheckoutStep] = useState<"idle" | "guide" | "processing" | "done" | "error">("idle");
  const [checkoutResult, setCheckoutResult] = useState<{ book_title: string; due_date: string } | null>(null);
  const [checkoutError, setCheckoutError] = useState("");
  // 휴대폰 반납 (유치원·학원)
  const [returnStep, setReturnStep] = useState<"idle" | "processing" | "done" | "error">("idle");
  const [returnMessage, setReturnMessage] = useState("");
  const [cameraBlocked, setCameraBlocked] = useState(false);
  const [scanToast, setScanToast] = useState("");
  const [rollingIdx, setRollingIdx] = useState(0);
  const [readerMode, setReaderMode] = useState(false);
  const readerInputRef = useRef<HTMLInputElement>(null);

  // 제목 검색으로 대여
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<BookResult[]>([]);
  const [isSearching, startSearch] = useTransition();
  const [searchError, setSearchError] = useState("");
  // 중복 도서(동일 제목 여러 권) 선택 시 바코드 유형 확인
  const [dupConfirm, setDupConfirm] = useState<BookResult | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  // 최근 검색어 (디바이스 localStorage)
  const [recentSearches, setRecentSearches] = useState<string[]>([]);

  const RECENT_KEY = "rent_recent_searches";
  useEffect(() => {
    try {
      const raw = localStorage.getItem(RECENT_KEY);
      if (raw) setRecentSearches(JSON.parse(raw));
    } catch {}
  }, []);

  function addRecentSearch(q: string) {
    const term = q.trim();
    if (!term) return;
    setRecentSearches((prev) => {
      const next = [term, ...prev.filter((t) => t !== term)].slice(0, 12);
      try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch {}
      return next;
    });
  }

  function removeRecentSearch(term: string) {
    setRecentSearches((prev) => {
      const next = prev.filter((t) => t !== term);
      try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch {}
      return next;
    });
  }

  function clearRecentSearches() {
    setRecentSearches([]);
    try { localStorage.removeItem(RECENT_KEY); } catch {}
  }

  const RESVER_READER_ENABLED = false; // 리더기 스캔 버튼 숨김 플래그

  const scanBusyRef = useRef(false); // 조회 중 중복 스캔 방지
  const scanClosedRef = useRef(false); // 스캔 화면을 사용자가 닫았는지

  const { data: popularSearches = [] } = useQuery<PopularSearch[]>({
    queryKey: ["popularSearches"],
    queryFn: () => getPopularSearches() as Promise<PopularSearch[]>,
  });

  const { data: publicSettings } = useQuery({
    queryKey: ["publicSettings"],
    queryFn: () => getPublicSettings(),
  });

  useEffect(() => {
    getShelves().then((data) => setShelves(data as unknown as Shelf[]));
  }, []);

  // 홈 화면 리더기 대출 모드 (관리 → 로그인·대출 방식)
  const kioskMode = isKioskHere(publicSettings?.kiosk_mode);
  // 유치원·학원: 로그인한 회원이 자기가 빌린 책을 휴대폰으로 찍어 반납
  const selfReturnAllowed = allowsSelfReturn(publicSettings?.site_type);
  const kioskLogoutSec = Math.min(Math.max(parseInt(publicSettings?.kiosk_logout_sec || "30", 10) || 30, 10), 300);

  // 키오스크 앱(태블릿 전용 앱) 안: 카메라 대신 리더기로 여러 권 이어서 찍기 + 큰 로그아웃 버튼.
  // 회원카드 키오스크 모드(KioskPanel)일 때는 그쪽 화면을 그대로 쓴다.
  const kioskApp = useIsKioskApp() && !kioskMode;
  // 제목 검색 결과에 '독서퀴즈' 칩 (켜진 사이트·키오스크 아닐 때만)
  const sangsik = useSangsikQuiz();
  const { data: loggedIn } = useQuery({
    queryKey: ["rentLoggedIn"],
    queryFn: async () => Boolean(await getCurrentUser()),
    enabled: kioskApp,
  });
  const [readerRent, setReaderRent] = useState<{ first: string | null } | null>(null);

  // 도서반납함 지점(self_return_enabled) 태블릿: 첫 화면에 [대여하기]·[반납하기] 두 칸, 리더기로 반납 후 도서반납함에 넣기
  const returnBox = kioskApp && usesReturnBox(publicSettings);
  const { data: returnables, refetch: refetchReturnables } = useQuery({
    queryKey: ["returnables"],
    queryFn: () => getReturnableRentals(),
    enabled: returnBox && !!loggedIn,
    // 회원이 바뀌는 기기라 이전 사람 목록을 들고 있지 않는다
    gcTime: 0,
    staleTime: 0,
  });
  const [readerReturn, setReaderReturn] = useState<{ first: string | null } | null>(null);
  const [returnHint, setReturnHint] = useState("");
  const returnablesRef = useRef<string[]>([]);
  useEffect(() => {
    returnablesRef.current = (returnables ?? []).map((r) => r.barcode);
  }, [returnables]);
  useEffect(() => {
    if (!returnHint) return;
    const t = setTimeout(() => setReturnHint(""), 3000);
    return () => clearTimeout(t);
  }, [returnHint]);
  function openReturn() {
    if (!loggedIn) {
      router.push("/login");
      return;
    }
    if (returnables && returnables.length === 0) {
      setReturnHint("지금 빌린 책이 없어요");
      return;
    }
    setReaderReturn({ first: null });
  }

  // 첫 화면에서 리더기로 바로 찍어도 연속 대여 화면이 열리게 (입력칸에 커서가 없을 때만)
  const mainIdle =
    kioskApp && !!publicSettings && !readerRent && !readerReturn && !scanning && !searchOpen && !book && !dupConfirm && checkoutStep === "idle";
  useEffect(() => {
    if (!mainIdle) return;
    let buf = "";
    let last = 0;
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return;
      // 리더기는 글자를 아주 빠르게 보낸다. 사이가 길면 사람이 누른 것이니 새로 센다
      if (e.timeStamp - last > 120) buf = "";
      last = e.timeStamp;
      if (e.key === "Enter") {
        if (buf.length >= 4) {
          // 도서반납함 지점: 우리 집이 빌린 책을 찍으면 반납 화면으로, 아니면 대여 화면으로
          if (returnBox && returnablesRef.current.includes(buf)) setReaderReturn({ first: buf });
          else setReaderRent({ first: buf });
        }
        buf = "";
      } else if (e.key.length === 1) {
        buf += e.key;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mainIdle, returnBox]);

  // 키오스크 자동 로그아웃 시 열려 있던 화면 정리
  const handleKioskSignedOut = useCallback(() => {
    scanClosedRef.current = true;
    const scanner = scannerRef.current as { stop: () => Promise<void> } | null;
    if (scanner) scanner.stop().then(() => { scannerRef.current = null; }).catch(() => {});
    setScanning(false);
    setBook(null);
    setBarcode("");
    setError("");
    setMapOpen(false);
    setSearchOpen(false);
    setDupConfirm(null);
    setCheckoutStep("idle");
  }, []);

  // 인기 검색어 롤링
  useEffect(() => {
    if (popularSearches.length <= 1) return;
    const timer = setInterval(() => {
      setRollingIdx((i) => (i + 1) % popularSearches.length);
    }, 2500);
    return () => clearInterval(timer);
  }, [popularSearches.length]);

  // 리더기 모드 진입 시 input 자동 포커스
  useEffect(() => {
    if (readerMode) {
      setBarcode("");
      setError("");
      setTimeout(() => readerInputRef.current?.focus(), 50);
    }
  }, [readerMode]);

  // 제목 검색 화면 열릴 때 input 포커스 (모바일 키보드 올림)
  useEffect(() => {
    if (searchOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 100);
    }
  }, [searchOpen]);

  function handleLookup(barcodeValue?: string) {
    const code = barcodeValue || barcode.trim();
    if (!code) return;
    setError("");
    setBook(null);
    startTransition(async () => {
      const result = await lookupBookByBarcode(code);
      if (!result.success) {
        if (result.error === LOGIN_REQUIRED) {
          router.push("/login");
          return;
        }
        setError(result.error);
        return;
      }
      setBook(result.data as BookResult);
    });
  }

  // 제목으로 검색
  function handleTitleSearch(queryOverride?: string) {
    const q = (queryOverride ?? searchQuery).trim();
    if (!q) return;
    if (queryOverride !== undefined) setSearchQuery(q);
    setSearchError("");
    startSearch(async () => {
      const result = await getBooks({ q, limit: 30 });
      setSearchResults((result.books || []) as unknown as BookResult[]);
      if (!result.books || result.books.length === 0) {
        setSearchError("검색 결과가 없습니다.");
      } else {
        addRecentSearch(q);
      }
    });
  }

  // 검색 결과에서 도서 선택
  function selectSearchedBook(b: BookResult) {
    // 같은 제목의 책이 2권 이상이면 → 바코드 유형(ISBN/자체 BV) 확인 경고
    const sameTitle = searchResults.filter((r) => r.title === b.title);
    if (sameTitle.length > 1) {
      setDupConfirm(b);
      return;
    }
    goToBook(b);
  }

  function goToBook(b: BookResult) {
    setDupConfirm(null);
    setSearchOpen(false);
    setSearchResults([]);
    setSearchQuery("");
    setError("");
    setBook(b);
  }

  async function startScanning() {
    scanClosedRef.current = false;
    scanBusyRef.current = false;
    setScanning(true);
    setError("");
    setBook(null);
    setCameraBlocked(false);
    try {
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import("html5-qrcode");
      const html5QrCode = new Html5Qrcode("rent-barcode-reader", {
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
        {
          fps: 10,
          // 풀스크린 뷰파인더에서는 고정 250×100이 상대적으로 너무 작아져 스캔 영역이 어긋남.
          // 뷰파인더 크기에 비례한 넓은 가로 박스로 계산 (바코드는 가로로 긺).
          qrbox: (vw: number, vh: number) => {
            const width = Math.floor(Math.min(vw * 0.9, 500));
            const height = Math.floor(Math.min(vh * 0.5, Math.max(width * 0.45, 120)));
            return { width, height };
          },
        },
        (decodedText: string) => {
          // 조회 중이면 중복 스캔 무시
          if (scanBusyRef.current) return;
          scanBusyRef.current = true;
          // admin 등록과 동일: 디코드되면 즉시 카메라 정지 후 조회 (반응 지연 제거)
          html5QrCode.stop().then(async () => {
            scannerRef.current = null;
            try {
              const result = await lookupBookByBarcode(decodedText);
              if (result.success) {
                // 도서 찾음 → 도서 정보 표시
                setScanning(false);
                setBarcode(decodedText);
                setError("");
                setBook(result.data as BookResult);
              } else if (result.error === LOGIN_REQUIRED) {
                // 로그인 안 한 상태: '등록되지 않은 도서'로 보이지 않게 로그인 화면으로
                stopScanning();
                router.push("/login");
              } else {
                // 미등록 도서 → 토스트 안내 후 스캔 재개
                setScanToast("등록되지 않은 도서입니다");
                setTimeout(() => setScanToast(""), 1800);
                if (!scanClosedRef.current) startScanning();
              }
            } catch {
              if (!scanClosedRef.current) startScanning();
            }
          }).catch(() => { scanBusyRef.current = false; });
        },
        () => {}
      );
    } catch {
      setCameraBlocked(true);
    }
  }

  function stopScanning() {
    scanClosedRef.current = true;
    const scanner = scannerRef.current as { stop: () => Promise<void> } | null;
    if (scanner) {
      scanner.stop().then(() => {
        scannerRef.current = null;
      });
    }
    scanBusyRef.current = false;
    setScanning(false);
  }

  function handleReset() {
    setBook(null);
    setBarcode("");
    setError("");
    setMapOpen(false);
  }

  function openCheckoutPage() {
    setCheckoutStep("guide");
    setCheckoutResult(null);
    setCheckoutError("");
  }

  async function handleSelfReturn() {
    if (!book) return;
    setReturnStep("processing");
    const result = await selfReturn(book.barcode);
    if (result.success && result.data) {
      setReturnMessage(result.data.book_title);
      setReturnStep("done");
    } else {
      setReturnMessage(result.error ?? "반납에 실패했습니다.");
      setReturnStep("error");
    }
  }

  async function handleSelfCheckout() {
    if (!book) return;
    setCheckoutStep("processing");
    const result = await selfCheckout(book.barcode);
    if (result.success && result.data) {
      setCheckoutResult(result.data);
      setCheckoutStep("done");
      speakBorrowed([result.data.book_title]);
    } else {
      setCheckoutError(result.error ?? "대출에 실패했습니다.");
      setCheckoutStep("error");
    }
  }

  const closeSearch = () => { setSearchOpen(false); setSearchResults([]); setSearchQuery(""); setSearchError(""); };

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {/* 헤더 */}
      <header className="shrink-0 border-b border-line bg-background px-[clamp(1rem,3vw,2rem)] py-[1.5vh]">
        <div className="flex items-center gap-[clamp(0.6rem,1.5vw,0.9rem)]">
          {publicSettings?.logo_url ? (
            <img
              src={publicSettings.logo_url}
              alt="로고"
              className="size-[clamp(2.25rem,5vw,3rem)] shrink-0 rounded-lg object-contain"
            />
          ) : (
            <div className="flex size-[clamp(2.25rem,5vw,3rem)] shrink-0 items-center justify-center rounded-full border border-line bg-brand-soft text-black">
              <BookOpen className="size-[clamp(1.2rem,3vw,1.8rem)]" />
            </div>
          )}
          <div className="min-w-0">
            {publicSettings?.apartment_name && (
              <p className="truncate text-[clamp(0.8rem,1.6vw,0.95rem)] font-medium leading-tight text-muted-foreground">
                {publicSettings.apartment_name}
              </p>
            )}
            <h1 className="text-[clamp(1.4rem,3.5vw,2rem)] font-extrabold leading-tight tracking-[-0.045em]">대여하기</h1>
          </div>
          {/* 키오스크 앱: 위쪽에 큰 로그아웃(로그인 전이면 로그인) */}
          {kioskApp && loggedIn !== undefined && (
            <Button
              variant="outline"
              className="ml-auto h-[clamp(3.2rem,7vh,4rem)] px-[clamp(1.2rem,3vw,1.8rem)] text-[clamp(1.1rem,2.6vw,1.45rem)] font-extrabold"
              onClick={() => (loggedIn ? void signOut() : router.push("/login"))}
            >
              {loggedIn ? (
                <LogOut className="size-[clamp(1.2rem,2.6vw,1.5rem)] mr-2" />
              ) : (
                <LogIn className="size-[clamp(1.2rem,2.6vw,1.5rem)] mr-2" />
              )}
              {loggedIn ? "로그아웃" : "로그인"}
            </Button>
          )}
        </div>
      </header>

      {/* 바코드 스캔 풀스크린 페이지 */}
      {scanning && (
        <div className="fixed inset-0 z-[150] flex h-dvh flex-col bg-black">
          {cameraBlocked ? (
            /* 카메라 권한 거부 가이드 */
            <div className="flex flex-1 flex-col bg-background">
              <SubHeader
                title="카메라 접근"
                onBack={() => { stopScanning(); setCameraBlocked(false); }}
                backIcon={<ArrowLeft className="size-6" />}
              />
              <div className="flex flex-1 flex-col items-center justify-center gap-[clamp(1rem,2.5vh,1.5rem)] overflow-y-auto px-6 py-6">
                <div className="flex size-[clamp(5.5rem,16vw,8rem)] items-center justify-center rounded-[2rem] border-[1.5px] border-line bg-pastel-pink text-black">
                  <CameraOff className="size-[clamp(2.75rem,8vw,4rem)]" strokeWidth={1.75} />
                </div>
                <h2 className="text-center text-[clamp(1.4rem,3.2vw,2rem)] font-extrabold tracking-[-0.04em]">
                  카메라 접근이 차단되었습니다
                </h2>
                <p className="text-center text-[clamp(1rem,2.2vw,1.3rem)] leading-relaxed text-muted-foreground">
                  바코드를 스캔하려면 카메라 권한이 필요합니다.
                </p>

                <div className="panel w-full max-w-sm space-y-3 p-[clamp(1rem,2.5vw,1.5rem)]">
                  <p className="flex items-center gap-2 text-[clamp(1rem,2.2vw,1.2rem)] font-bold">
                    <Settings className="size-5" />
                    카메라 권한 허용 방법
                  </p>
                  <ol className="list-decimal space-y-2 pl-5 text-[clamp(0.95rem,2vw,1.1rem)]">
                    <li>브라우저 <strong>주소창 왼쪽</strong>의 자물쇠/설정 아이콘을 터치</li>
                    <li><strong>카메라</strong> 항목을 찾아 <strong>허용</strong>으로 변경</li>
                    <li>페이지를 <strong>새로고침</strong> 후 다시 시도</li>
                  </ol>
                </div>

                <div className="mt-2 w-full max-w-sm space-y-3">
                  <Button
                    className="h-[clamp(3.5rem,7vh,4.5rem)] w-full text-[clamp(1.1rem,2.5vw,1.4rem)] font-bold"
                    onClick={() => { setCameraBlocked(false); startScanning(); }}
                  >
                    다시 시도
                  </Button>
                  <Button
                    variant="outline"
                    className="h-[clamp(3.25rem,6.5vh,4rem)] w-full text-[clamp(1rem,2.2vw,1.3rem)] font-semibold"
                    onClick={() => { stopScanning(); setCameraBlocked(false); }}
                  >
                    바코드 직접 입력하기
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            /* 카메라 스캔 화면 */
            <>
              {/* 상단 바 */}
              <div className="z-10 flex shrink-0 items-center justify-between bg-black px-2 py-2">
                <button onClick={() => { stopScanning(); }} className="flex size-11 items-center justify-center rounded-full hover:bg-white/10" aria-label="뒤로 가기">
                  <ArrowLeft className="size-6 text-white" />
                </button>
                <span className="text-[clamp(1.1rem,2.5vw,1.3rem)] font-bold text-white">바코드 스캔</span>
                <div className="size-11" />
              </div>

              {/* 카메라 영역 - 화면 전체 */}
              <div className="relative flex-1">
                <div
                  id="rent-barcode-reader"
                  className="absolute inset-0 h-full w-full"
                />
                {/* 가이드 오버레이 */}
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-end px-4 pb-6">
                  <p className="rounded-full bg-black/70 px-5 py-2.5 text-center text-[clamp(1.05rem,2.3vw,1.35rem)] font-semibold text-white">
                    책 뒷면의 바코드를 카메라에 비춰주세요
                  </p>
                </div>
                {/* 미등록 도서 토스트 */}
                {scanToast && (
                  <div className="pointer-events-none absolute left-4 right-4 top-5 z-20 flex justify-center">
                    <div className="tone-danger flex items-center gap-2 rounded-[14px] border-[1.5px] px-5 py-3 text-center text-[clamp(1.05rem,2.3vw,1.3rem)] font-bold">
                      <AlertCircle className="size-6 shrink-0" />
                      {scanToast}
                    </div>
                  </div>
                )}
              </div>

              {/* 하단 수동 입력 */}
              <div className="shrink-0 bg-black px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                <div className="flex gap-2">
                  <Input
                    placeholder="바코드 번호 직접 입력"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") { stopScanning(); handleLookup(); } }}
                    className="h-[clamp(3rem,6vh,4rem)] border-white/40 bg-white/10 !text-[clamp(1rem,2.2vw,1.4rem)] text-white placeholder:text-white/60"
                  />
                  <Button
                    variant="brand"
                    onClick={() => { stopScanning(); handleLookup(); }}
                    disabled={!barcode.trim() || isLoading}
                    className="h-[clamp(3rem,6vh,4rem)] px-[clamp(1rem,3vw,1.5rem)]"
                  >
                    {isLoading ? (
                      <Loader2 className="size-[clamp(1.2rem,2.5vw,1.5rem)] animate-spin" />
                    ) : (
                      <ScanBarcode className="size-[clamp(1.2rem,2.5vw,1.5rem)]" />
                    )}
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      <main className={`flex-1 overflow-y-auto px-[clamp(1rem,3vw,2rem)] py-[1.5vh] ${book ? "space-y-[clamp(1rem,2vh,1.5rem)]" : "flex flex-col"}`}>
        {/* 메인 - 스캔 버튼 또는 도서 결과 */}
        {!book ? (
          <div className="flex flex-1 flex-col">
            {/* 인기 검색어 롤링 - 항상 공간 확보 */}
            <div className="panel mb-[1.5vh] flex items-center gap-[clamp(0.5rem,1.2vw,0.8rem)] px-[clamp(0.9rem,2vw,1.2rem)] py-[clamp(0.5rem,1vh,0.8rem)]">
              <TrendingUp className="size-[clamp(1rem,2.2vw,1.3rem)] shrink-0" />
              <span className="shrink-0 text-[clamp(0.9rem,1.8vw,1.05rem)] font-semibold text-muted-foreground">인기검색</span>
              <div className="relative h-[clamp(1.5rem,3vw,1.8rem)] flex-1 overflow-hidden">
                {popularSearches.length === 0 ? (
                  <span className="absolute left-0 top-0 text-[clamp(1rem,2.2vw,1.3rem)] leading-[clamp(1.5rem,3vw,1.8rem)] text-muted-foreground">
                    불러오는 중...
                  </span>
                ) : (
                  popularSearches.map((item, i) => (
                    <span
                      key={item.query}
                      className="absolute left-0 top-0 whitespace-nowrap text-[clamp(1rem,2.2vw,1.3rem)] font-bold leading-[clamp(1.5rem,3vw,1.8rem)] transition-all duration-500 ease-in-out"
                      style={{
                        opacity: i === rollingIdx ? 1 : 0,
                        transform: i === rollingIdx ? "translateY(0)" : i < rollingIdx ? "translateY(-100%)" : "translateY(100%)",
                      }}
                    >
                      <span className="num mr-1.5">{i + 1}.</span>
                      {item.query}
                    </span>
                  ))
                )}
              </div>
            </div>

            {!publicSettings ? (
              <div className="flex flex-1 items-center justify-center">
                <Loader2 className="size-8 animate-spin text-muted-foreground" />
              </div>
            ) : kioskMode ? (
              <KioskPanel
                logoutSec={kioskLogoutSec}
                allowReturn={allowsKioskReturn(publicSettings?.site_type)}
                scannerEnabled={!scanning && !searchOpen && !book && !dupConfirm && checkoutStep === "idle"}
                onSignedOut={handleKioskSignedOut}
              />
            ) : readerMode ? (
              /* 리더기 모드: input */
              <div className="flex flex-1 flex-col items-center justify-center gap-[2vh]">
                <div className="sheet w-full max-w-md space-y-[2vh] rounded-2xl p-[clamp(1.2rem,4vw,2rem)]">
                  <div className="flex flex-col items-center gap-[1.2vh]">
                    <div className="flex size-[clamp(5rem,16vw,7rem)] items-center justify-center rounded-[1.75rem] border-[1.5px] border-line bg-brand-soft text-black">
                      <ScanBarcode className="size-[clamp(2.75rem,9vw,4rem)]" strokeWidth={1.75} />
                    </div>
                    <p className="text-center text-[clamp(1.2rem,3vw,1.6rem)] font-extrabold tracking-[-0.03em]">
                      리더기로 바코드를 스캔하세요
                    </p>
                  </div>
                  <Input
                    ref={readerInputRef}
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") handleLookup(); }}
                    placeholder="바코드 스캔 / 입력"
                    className="h-[clamp(3.5rem,9vh,5rem)] text-center !text-[clamp(1.4rem,4vw,2rem)]"
                    inputMode="numeric"
                    autoFocus
                  />
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      className="h-[clamp(3.5rem,7vh,4rem)] flex-1 text-[clamp(1.1rem,2.5vw,1.4rem)] font-semibold"
                      onClick={() => { setReaderMode(false); setBarcode(""); }}
                    >
                      취소
                    </Button>
                    <Button
                      className="h-[clamp(3.5rem,7vh,4rem)] flex-1 text-[clamp(1.1rem,2.5vw,1.4rem)] font-bold"
                      onClick={() => handleLookup()}
                      disabled={!barcode.trim() || isLoading}
                    >
                      조회
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              /* 스캔 방식 선택: 큰 타일(카메라) 하나 + 아래 작은 타일(드문 길) */
              <div
                className={`mx-auto flex w-full flex-1 flex-col items-stretch justify-center gap-[clamp(0.75rem,1.8vh,1.25rem)] ${
                  returnBox ? "max-w-6xl" : "max-w-xl"
                }`}
              >
                {/* 도서반납함 지점 태블릿: [대여하기]·[반납하기] 같은 크기로 나란히 (세로 화면은 위아래) */}
                {kioskApp && returnBox ? (
                  <div className="grid min-h-[clamp(13rem,34vh,24rem)] flex-[4] grid-cols-1 gap-[clamp(0.75rem,1.8vw,1.25rem)] sm:grid-cols-2">
                    <button
                      onClick={() => setReaderRent({ first: null })}
                      className="flex cursor-pointer flex-col items-center justify-center gap-[1.6vh] rounded-[2rem] border-[1.5px] border-line bg-brand-soft p-6 text-black transition-transform active:scale-[0.98]"
                    >
                      <span className="flex size-[clamp(5.5rem,14vw,9rem)] items-center justify-center rounded-full border-[1.5px] border-line bg-card">
                        <ScanBarcode className="size-[clamp(2.8rem,7vw,4.5rem)]" strokeWidth={1.75} />
                      </span>
                      <span className="text-[clamp(1.9rem,4.4vw,2.75rem)] font-extrabold leading-tight tracking-[-0.045em]">대여하기</span>
                      <span className="text-center text-[clamp(1.05rem,2vw,1.3rem)] font-medium">
                        리더기로 책 바코드를 찍어 주세요
                        <br />
                        여러 권 한 번에
                      </span>
                    </button>
                    <button
                      onClick={openReturn}
                      className={`relative flex cursor-pointer flex-col items-center justify-center gap-[1.6vh] rounded-[2rem] border-[1.5px] border-line bg-pastel-sage/45 p-6 text-black transition-transform active:scale-[0.98] ${
                        loggedIn && returnables && returnables.length === 0 ? "opacity-55" : ""
                      }`}
                    >
                      {!!returnables?.length && (
                        <span className="absolute top-[clamp(0.8rem,2vh,1.2rem)] right-[clamp(0.8rem,2vw,1.2rem)] rounded-full border-[1.5px] border-line bg-card px-3 py-1 text-[clamp(0.95rem,1.8vw,1.15rem)] font-extrabold">
                          빌린 책 <span className="num">{returnables.length}</span>권
                        </span>
                      )}
                      <span className="flex size-[clamp(5.5rem,14vw,9rem)] items-center justify-center rounded-full border-[1.5px] border-line bg-card">
                        <BookDown className="size-[clamp(2.8rem,7vw,4.5rem)]" strokeWidth={1.75} />
                      </span>
                      <span className="text-[clamp(1.9rem,4.4vw,2.75rem)] font-extrabold leading-tight tracking-[-0.045em]">반납하기</span>
                      <span className="text-center text-[clamp(1.05rem,2vw,1.3rem)] font-medium">
                        {returnHint || (loggedIn && returnables && returnables.length === 0) ? (
                          (returnHint || "지금 빌린 책이 없어요")
                        ) : (
                          <>
                            다 읽은 책 바코드를 찍고
                            <br />옆 도서반납함에 넣어 주세요
                          </>
                        )}
                      </span>
                    </button>
                  </div>
                ) : kioskApp ? (
                  <button
                    onClick={() => setReaderRent({ first: null })}
                    className="flex min-h-[clamp(13rem,34vh,24rem)] flex-[4] cursor-pointer flex-col items-center justify-center gap-[1.6vh] rounded-[2rem] border-[1.5px] border-line bg-brand-soft p-6 text-black transition-transform active:scale-[0.98]"
                  >
                    <span className="flex size-[clamp(6.5rem,24vw,10.5rem)] items-center justify-center rounded-full border-[1.5px] border-line bg-card">
                      <ScanBarcode className="size-[clamp(3.25rem,12vw,5.25rem)]" strokeWidth={1.75} />
                    </span>
                    <span className="text-[clamp(1.9rem,6vw,2.75rem)] font-extrabold leading-tight tracking-[-0.045em]">
                      리더기 스캔
                    </span>
                    <span className="text-center text-[clamp(1.05rem,2.6vw,1.3rem)] font-medium">
                      리더기로 책 바코드를 찍어 주세요 · 여러 권 한 번에
                    </span>
                  </button>
                ) : (
                /* 카메라 스캔 */
                <button
                  onClick={startScanning}
                  className="flex min-h-[clamp(13rem,34vh,24rem)] flex-[4] cursor-pointer flex-col items-center justify-center gap-[1.6vh] rounded-[2rem] border-[1.5px] border-line bg-brand-soft p-6 text-black transition-transform active:scale-[0.98]"
                >
                  <span className="flex size-[clamp(6.5rem,24vw,10.5rem)] items-center justify-center rounded-full border-[1.5px] border-line bg-card">
                    <Camera className="size-[clamp(3.25rem,12vw,5.25rem)]" strokeWidth={1.75} />
                  </span>
                  <span className="text-[clamp(1.9rem,6vw,2.75rem)] font-extrabold leading-tight tracking-[-0.045em]">
                    카메라 스캔
                  </span>
                  <span className="text-center text-[clamp(1.05rem,2.6vw,1.3rem)] font-medium">
                    휴대폰 카메라로 바코드 스캔
                  </span>
                </button>
                )}
                {/* 리더기 스캔 (현재 숨김) */}
                {RESVER_READER_ENABLED && (
                  <button
                    onClick={() => setReaderMode(true)}
                    className="sheet flex min-h-[clamp(5.5rem,13vh,8rem)] flex-1 cursor-pointer items-center gap-[clamp(1rem,3vw,1.5rem)] rounded-2xl px-[clamp(1.1rem,3.5vw,1.75rem)] py-4 text-left transition-transform active:scale-[0.98] active:bg-accent"
                  >
                    <span className="flex size-[clamp(3.5rem,11vw,4.75rem)] shrink-0 items-center justify-center rounded-full border border-line bg-brand-soft text-black">
                      <ScanBarcode className="size-[clamp(1.75rem,5.5vw,2.5rem)]" strokeWidth={1.75} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[clamp(1.35rem,4.2vw,1.9rem)] font-extrabold leading-tight tracking-[-0.04em]">
                        리더기 스캔
                      </span>
                      <span className="block text-[clamp(1rem,2.5vw,1.2rem)] text-muted-foreground">
                        바코드 리더기로 스캔
                      </span>
                    </span>
                    <ChevronRight className="size-6 shrink-0" />
                  </button>
                )}
                {/* 제목으로 검색해서 대여 */}
                <button
                  onClick={() => { setSearchOpen(true); setSearchError(""); setSearchResults([]); setSearchQuery(""); }}
                  className="sheet flex min-h-[clamp(5.5rem,13vh,8rem)] flex-1 cursor-pointer items-center gap-[clamp(1rem,3vw,1.5rem)] rounded-2xl px-[clamp(1.1rem,3.5vw,1.75rem)] py-4 text-left transition-transform active:scale-[0.98] active:bg-accent"
                >
                  <span className="flex size-[clamp(3.5rem,11vw,4.75rem)] shrink-0 items-center justify-center rounded-full border border-line bg-pastel-blue text-black">
                    <Search className="size-[clamp(1.75rem,5.5vw,2.5rem)]" strokeWidth={1.75} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[clamp(1.35rem,4.2vw,1.9rem)] font-extrabold leading-tight tracking-[-0.04em]">
                      제목으로 검색
                    </span>
                    <span className="block text-[clamp(1rem,2.5vw,1.2rem)] text-muted-foreground">
                      도서명으로 찾아서 대여
                    </span>
                  </span>
                  <ChevronRight className="size-6 shrink-0" />
                </button>
              </div>
            )}
          </div>
        ) : null}

        {/* 에러 메시지 */}
        {error && !book && (
          <div className="tone-danger mt-[1.5vh] flex items-center gap-3 rounded-[14px] border-[1.5px] p-[clamp(0.9rem,2vw,1.2rem)] text-[clamp(1.05rem,2.3vw,1.3rem)] font-bold">
            <AlertCircle className="size-[clamp(1.5rem,3vw,2rem)] shrink-0" />
            {error}
          </div>
        )}
        </main>

      {/* 키오스크 앱: 리더기로 여러 권 대여 */}
      {readerRent && (
        <ReaderRent
          firstBarcode={readerRent.first}
          selfReturnAllowed={selfReturnAllowed}
          returnBox={returnBox}
          returnableBarcodes={returnables?.map((r) => r.barcode) ?? []}
          onGoReturn={(code) => {
            setReaderRent(null);
            setReaderReturn({ first: code });
          }}
          onClose={() => {
            setReaderRent(null);
            if (returnBox) void refetchReturnables();
          }}
        />
      )}

      {/* 도서반납함 지점 태블릿: 리더기로 반납 */}
      {readerReturn && (
        <ReaderReturn
          firstBarcode={readerReturn.first}
          onClose={() => {
            setReaderReturn(null);
            void refetchReturnables();
          }}
          onBorrowMore={() => {
            setReaderReturn(null);
            void refetchReturnables();
            setReaderRent({ first: null });
          }}
        />
      )}

      {/* 제목 검색 풀스크린 */}
      {searchOpen && (
        <div className="fixed inset-0 z-[150] flex h-dvh flex-col bg-background">
          <header className="flex shrink-0 items-center justify-between border-b border-line py-[1vh] pl-4 pr-2">
            <span className="text-[clamp(1.3rem,3vw,1.8rem)] font-extrabold tracking-[-0.04em]">제목으로 검색</span>
            <button onClick={closeSearch} className="flex size-11 items-center justify-center rounded-full hover:bg-secondary active:bg-accent" aria-label="닫기">
              <X className="size-7" />
            </button>
          </header>

          <div className="flex shrink-0 gap-2 border-b border-hairline p-[clamp(1rem,3vw,1.5rem)]">
            <Input
              ref={searchInputRef}
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") handleTitleSearch(); }}
              placeholder="도서 제목을 입력하세요"
              className="h-[clamp(3.5rem,8vh,4.5rem)] min-w-0 flex-1 !text-[clamp(1.2rem,3.5vw,1.8rem)]"
            />
            <Button
              className="h-[clamp(3.5rem,8vh,4.5rem)] shrink-0 px-[clamp(1rem,3vw,1.75rem)] text-[clamp(1.1rem,2.8vw,1.5rem)] font-bold"
              onClick={() => handleTitleSearch()}
              disabled={!searchQuery.trim() || isSearching}
            >
              {isSearching ? <Loader2 className="size-5 animate-spin" /> : <Search className="size-5" />}
              검색
            </Button>
          </div>

          <div className="flex-1 overflow-y-auto px-[clamp(1rem,3vw,1.5rem)] py-[1.5vh]">
            {/* 최근 검색어 chip (검색 결과가 없을 때) */}
            {searchResults.length === 0 && !searchError && recentSearches.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[clamp(1rem,2.2vw,1.2rem)] font-bold">최근 검색어</span>
                  <button onClick={clearRecentSearches} className="min-h-11 px-1 text-[clamp(0.9rem,2vw,1.05rem)] text-muted-foreground underline underline-offset-4 active:opacity-60">
                    전체 삭제
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {recentSearches.map((term) => (
                    <span
                      key={term}
                      className="chip min-h-11 gap-1 py-0 pl-4 pr-1 active:bg-accent"
                    >
                      <button
                        onClick={() => handleTitleSearch(term)}
                        className="min-h-11 text-[clamp(1rem,2.4vw,1.25rem)] font-semibold"
                      >
                        {term}
                      </button>
                      <button
                        onClick={() => removeRecentSearch(term)}
                        className="flex size-9 items-center justify-center rounded-full hover:bg-secondary active:opacity-60"
                        aria-label="삭제"
                      >
                        <X className="size-[clamp(1rem,2vw,1.15rem)] text-muted-foreground" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}
            {searchError && (
              <div className="empty py-[6vh]">
                <Search className="size-9" strokeWidth={1.5} />
                <p className="text-[clamp(1.05rem,2.5vw,1.3rem)] font-semibold text-foreground">{searchError}</p>
              </div>
            )}
            {searchResults.map((b) => {
              const isSelf = b.barcode?.toUpperCase().startsWith("BV");
              return (
                <button
                  key={b.id}
                  onClick={() => selectSearchedBook(b)}
                  className="flex w-full items-center gap-[clamp(0.8rem,2vw,1.2rem)] border-b border-hairline py-3 text-left transition-colors active:bg-accent"
                >
                  <BookCover
                    src={b.cover_image}
                    alt=""
                    className="h-[clamp(5.4rem,13vw,7.5rem)] w-[clamp(3.8rem,9vw,5.25rem)]"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-[clamp(1.1rem,2.6vw,1.4rem)] font-bold leading-snug">{b.title}</p>
                    <p className="truncate text-[clamp(0.95rem,2vw,1.15rem)] text-muted-foreground">{b.author}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <Badge variant={b.is_available ? "success" : "info"} className="h-auto px-2.5 py-0.5 text-[clamp(0.85rem,1.8vw,1rem)]">
                        {b.is_available ? "대출 가능" : "대출 중"}
                      </Badge>
                      <Badge variant="secondary" className="font-mono text-[0.75rem]">
                        {isSelf ? `자체 ${b.barcode}` : `ISBN ${b.barcode}`}
                      </Badge>
                      {sangsik.enabled && b.sangsik_isbn && (
                        <SangsikQuizChip className="px-2.5 py-0.5 text-[clamp(0.85rem,1.8vw,1rem)]" />
                      )}
                    </div>
                  </div>
                  <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 중복 도서: 바코드 유형 확인 경고 */}
      {dupConfirm && (
        <div className="fixed inset-0 z-[160] flex items-center justify-center overflow-y-auto bg-black/45 p-4">
          <div className="sheet my-auto flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-2xl">
            <div className="space-y-4 overflow-y-auto p-[clamp(1.25rem,4vw,1.75rem)]">
              <div className="flex items-center gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full border border-line bg-pastel-yellow text-black">
                  <AlertCircle className="size-6" />
                </span>
                <h2 className="text-[clamp(1.2rem,3vw,1.6rem)] font-extrabold leading-snug tracking-[-0.03em]">같은 제목의 도서가 여러 권 있어요</h2>
              </div>
              <p className="text-[clamp(1rem,2.4vw,1.25rem)] leading-relaxed text-muted-foreground">
                대여하려는 실제 책의 바코드가 아래와 일치하는지 <b className="text-foreground">반드시 확인</b>하세요.
                책에 붙은 바코드가 <b className="text-foreground">자체 바코드(BV)</b>인지 <b className="text-foreground">ISBN</b>인지 다를 수 있습니다.
              </p>
              <div className="panel space-y-1 p-4">
                <p className="text-[clamp(1.05rem,2.6vw,1.4rem)] font-bold">{dupConfirm.title}</p>
                <p className="font-mono text-[clamp(1rem,2.3vw,1.25rem)] font-semibold">
                  {dupConfirm.barcode?.toUpperCase().startsWith("BV")
                    ? `자체 바코드: ${dupConfirm.barcode}`
                    : `ISBN: ${dupConfirm.barcode}`}
                </p>
                <p className="text-[clamp(0.95rem,2vw,1.1rem)] text-muted-foreground">
                  위치: {dupConfirm.location_group}{dupConfirm.location_detail ? ` > ${dupConfirm.location_detail}` : ""}
                </p>
              </div>
            </div>
            {/* 하단 고정 버튼 (스크롤과 무관하게 항상 보임) */}
            <div className="flex shrink-0 gap-3 border-t border-line bg-secondary p-4">
              <Button variant="outline" className="h-14 flex-1 text-[clamp(1rem,2.4vw,1.3rem)] font-semibold" onClick={() => setDupConfirm(null)}>
                취소
              </Button>
              <Button className="h-14 flex-1 text-[clamp(1rem,2.4vw,1.3rem)] font-bold" onClick={() => goToBook(dupConfirm)}>
                이 책이 맞아요
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* 로딩 모달 */}
      {isLoading && !scanning && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/45">
          <div className="sheet flex flex-col items-center gap-4 rounded-2xl px-10 py-8">
            <Loader2 className="size-[clamp(2.5rem,6vw,3.5rem)] animate-spin" />
            <p className="text-[clamp(1.05rem,2.2vw,1.3rem)] font-bold">도서 조회 중...</p>
          </div>
        </div>
      )}

      {/* 도서 정보 결과 - 풀스크린 페이지 */}
      {book && (
        <div className="fixed inset-0 z-[150] flex h-dvh flex-col bg-background">
          {/* 상단 헤더 */}
          <header className="flex shrink-0 items-center border-b border-line bg-background px-[clamp(1rem,3vw,2rem)] py-[1.5vh]">
            <h1 className="truncate text-[clamp(1.3rem,3vw,1.8rem)] font-extrabold tracking-[-0.04em]">
              도서 정보
            </h1>
          </header>

          <div className="flex-1 space-y-[clamp(1rem,2.2vh,1.5rem)] overflow-y-auto px-[clamp(1rem,3vw,2rem)] py-[2vh]">
            {/* 상태 띠: 빌릴 수 있는지 한눈에 */}
            <div
              className={`flex items-center gap-3 rounded-[14px] border-[1.5px] px-[clamp(1rem,3vw,1.5rem)] py-[clamp(0.8rem,1.8vh,1.1rem)] ${
                book.is_available ? "tone-ok" : "tone-info"
              }`}
            >
              {book.is_available ? (
                <CheckCircle2 className="size-[clamp(1.75rem,4.5vw,2.5rem)] shrink-0" strokeWidth={1.75} />
              ) : (
                <BookOpen className="size-[clamp(1.75rem,4.5vw,2.5rem)] shrink-0" strokeWidth={1.75} />
              )}
              <div className="min-w-0">
                <p className="text-[clamp(1.35rem,3.6vw,2rem)] font-extrabold leading-tight tracking-[-0.04em]">
                  {book.is_available ? "대출 가능" : "대출 중"}
                </p>
                {!book.is_available && book.due_date && (
                  <p className="text-[clamp(1rem,2.2vw,1.25rem)] font-medium">
                    반납 예정: {new Date(book.due_date).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })}
                  </p>
                )}
                {!book.is_available && book.rented_by_me && selfReturnAllowed && (
                  <p className="text-[clamp(1.05rem,2.3vw,1.3rem)] font-bold">내가 빌린 책이에요</p>
                )}
              </div>
            </div>

            {/* 커버 + 기본 정보 */}
            <div className="flex gap-[clamp(1rem,2.5vw,1.5rem)]">
              <BookCover
                src={book.cover_image}
                alt={book.title}
                className="h-[clamp(8.5rem,30vw,14rem)] w-[clamp(6rem,21vw,10rem)]"
                iconClassName="size-[clamp(2rem,5vw,3rem)]"
              />
              <div className="flex min-w-0 flex-col gap-[0.6vh]">
                <p className="text-[clamp(1.35rem,3.4vw,2.1rem)] font-extrabold leading-tight tracking-[-0.04em]">
                  {book.title}
                </p>
                <p className="text-[clamp(1.05rem,2.3vw,1.4rem)] text-muted-foreground">
                  {book.author}
                </p>
                {book.publisher && (
                  <p className="text-[clamp(0.95rem,1.9vw,1.15rem)] text-muted-foreground">
                    {book.publisher}
                  </p>
                )}
              </div>
            </div>

            {/* 서가 위치 */}
            <section>
              <h2 className="section-title flex items-center gap-2 text-[clamp(1.1rem,2.4vw,1.5rem)]">
                <MapPin className="size-[clamp(1.1rem,2.5vw,1.5rem)]" />
                서가 위치
              </h2>
              <div className="mt-3 rounded-[14px] border border-line bg-brand-soft px-4 py-[clamp(0.7rem,1.6vh,1rem)] text-center text-black">
                {/* 세부 위치가 있으면 그것을 크게, 없으면 책장 이름을 크게 */}
                <p className={book.location_detail ? "text-[clamp(1.05rem,2.3vw,1.4rem)] font-semibold" : "text-[clamp(1.6rem,4.2vw,2.5rem)] font-extrabold leading-tight tracking-[-0.04em]"}>
                  {book.location_group}
                </p>
                <p className="text-[clamp(1.6rem,4.2vw,2.5rem)] font-extrabold leading-tight tracking-[-0.04em]">
                  {book.location_detail}
                </p>
              </div>

              {/* SVG 미니 서가 맵 + 확대 보기 */}
              <ShelfMap
                shelves={shelves}
                locationGroup={book.location_group}
                mapOpen={mapOpen}
                setMapOpen={setMapOpen}
                mapScale={mapScale}
                setMapScale={setMapScale}
                mapPos={mapPos}
                setMapPos={setMapPos}
                mapDragRef={mapDragRef}
                overlayZ="z-[100]"
              />
            </section>

            <div className="h-2" />
          </div>

          {/* 하단 고정 버튼 */}
          <div className="shrink-0 space-y-2 border-t border-line bg-background px-[clamp(1rem,3vw,2rem)] py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {book.is_available && (
              <Button
                className="h-[clamp(4.25rem,8.5vh,5.25rem)] w-full text-[clamp(1.4rem,3.2vw,1.9rem)] font-extrabold"
                onClick={openCheckoutPage}
              >
                <BookOpen className="mr-2 size-[clamp(1.4rem,3vw,1.9rem)]" />
                이 책 대여하기
              </Button>
            )}
            {!book.is_available && book.rented_by_me && selfReturnAllowed && (
              <Button
                className="h-[clamp(4.25rem,8.5vh,5.25rem)] w-full text-[clamp(1.4rem,3.2vw,1.9rem)] font-extrabold"
                onClick={handleSelfReturn}
                disabled={returnStep === "processing"}
              >
                <Undo2 className="mr-2 size-[clamp(1.4rem,3vw,1.9rem)]" />
                이 책 반납하기
              </Button>
            )}
            <Button
              variant="outline"
              className="h-[clamp(3.5rem,7vh,4.5rem)] w-full text-[clamp(1.1rem,2.5vw,1.4rem)] font-bold"
              onClick={handleReset}
            >
              <ArrowLeft className="mr-1 size-[clamp(1.2rem,2.5vw,1.5rem)]" />
              뒤로 가기
            </Button>
          </div>
        </div>
      )}

      {/* 대여 풀스크린 페이지 */}
      {checkoutStep !== "idle" && (
        <div
          className={`fixed inset-0 z-[200] flex h-dvh flex-col ${
            checkoutStep === "done" ? "bg-pastel-sage text-black" : checkoutStep === "error" ? "bg-pastel-pink text-black" : "bg-background"
          }`}
        >
          {checkoutStep === "guide" && (
            <div className="flex min-h-0 flex-1 flex-col">
              {/* 상단: 제목 + 닫기 */}
              <div className="flex shrink-0 items-center justify-between border-b border-line py-[1vh] pl-[clamp(1rem,3vw,2rem)] pr-2">
                <h2 className="text-[clamp(1.3rem,3vw,1.8rem)] font-extrabold tracking-[-0.04em]">
                  대여 주의사항
                </h2>
                <button
                  onClick={() => setCheckoutStep("idle")}
                  className="flex size-11 items-center justify-center rounded-full hover:bg-secondary active:bg-accent"
                  aria-label="닫기"
                >
                  <X className="size-[clamp(1.6rem,3.5vw,2rem)]" />
                </button>
              </div>

              <div className="flex min-h-0 flex-1 flex-col items-center justify-start gap-[clamp(0.9rem,2vh,1.5rem)] overflow-y-auto px-[clamp(1rem,3vw,2rem)] py-[clamp(1rem,2vh,1.5rem)]">
                {/* 스캔한 도서 정보 - 크게 강조 */}
                {book && (
                  <div className="sheet flex w-full max-w-xl items-center gap-[clamp(0.9rem,2.5vw,1.4rem)] p-[clamp(0.9rem,2.5vw,1.4rem)]">
                    <BookCover
                      src={book.cover_image}
                      alt={book.title}
                      className="h-[clamp(6.5rem,21vw,10rem)] w-[clamp(4.5rem,15vw,7rem)]"
                      iconClassName="size-[clamp(2rem,5vw,3rem)]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-3 text-[clamp(1.3rem,3.5vw,2rem)] font-extrabold leading-tight tracking-[-0.04em]">
                        {book.title}
                      </p>
                      <p className="mt-1 text-[clamp(1rem,2.4vw,1.4rem)] text-muted-foreground">
                        {book.author}
                      </p>
                      {book.location_detail && (
                        <div className="mt-2 flex items-center gap-1">
                          <MapPin className="size-[clamp(1rem,2.2vw,1.3rem)] shrink-0" />
                          <span className="text-[clamp(1rem,2.2vw,1.25rem)] font-bold">
                            {book.location_detail}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div className="panel w-full max-w-xl p-[clamp(1rem,3vw,1.75rem)]">
                  <ul className="space-y-[clamp(0.6rem,1.3vh,0.9rem)] text-[clamp(1.05rem,2.3vw,1.3rem)] leading-snug">
                    <li className="flex gap-3">
                      <span className="num w-[1.1em] shrink-0 text-[1.25em]">1</span>
                      <span>대여 기간은 <strong>{book?.rental_days ?? 14}일</strong>이며, 기한 내 반납해 주세요.</span>
                    </li>
                    <li className="flex gap-3">
                      <span className="num w-[1.1em] shrink-0 text-[1.25em]">2</span>
                      <span>연체 시 추가 대출이 <strong>제한</strong>됩니다.</span>
                    </li>
                    <li className="flex gap-3">
                      <span className="num w-[1.1em] shrink-0 text-[1.25em]">3</span>
                      <span>책이 훼손되지 않도록 <strong>소중히</strong> 다뤄 주세요.</span>
                    </li>
                    <li className="flex gap-3">
                      <span className="num w-[1.1em] shrink-0 text-[1.25em]">4</span>
                      <span>분실 시 <strong>동일 도서로 변상</strong>해야 합니다.</span>
                    </li>
                    <li className="flex gap-3">
                      <span className="num w-[1.1em] shrink-0 text-[1.25em]">5</span>
                      {selfReturnAllowed ? (
                        <span>반납할 때는 책 바코드를 찍고 <strong>[이 책 반납하기]</strong>를 눌러 주세요.</span>
                      ) : usesReturnBox(publicSettings) ? (
                        <span>반납은 도서관 태블릿의 <strong>[반납하기]</strong>에서 찍고 도서반납함에 넣어 주세요. 그냥 넣으셔도 관리자가 처리해요.</span>
                      ) : (
                        <span>반납은 사서에게 직접 하시거나, 반납함에 넣어 주세요.</span>
                      )}
                    </li>
                  </ul>
                </div>

                <div className="tone-brand flex w-full max-w-xl items-center justify-center gap-2 rounded-full px-5 py-3">
                  <Candy className="size-[clamp(1.2rem,2.8vw,1.5rem)] shrink-0" />
                  <span className="text-center text-[clamp(1rem,2.3vw,1.3rem)] font-bold">
                    반납 완료 시 젤리 10개가 지급돼요!
                  </span>
                </div>

                <p className="text-center text-[clamp(1.05rem,2.3vw,1.3rem)] font-semibold">
                  위 주의사항에 동의하고 대여하시겠습니까?
                </p>
              </div>

              {/* 하단 버튼 (항상 고정 노출) */}
              <div className="flex shrink-0 gap-3 border-t border-line bg-background px-[clamp(1rem,3vw,2rem)] py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                <Button
                  variant="outline"
                  className="h-[clamp(4rem,8vh,5rem)] flex-1 text-[clamp(1.15rem,2.6vw,1.5rem)] font-bold"
                  onClick={() => setCheckoutStep("idle")}
                >
                  취소
                </Button>
                <Button
                  className="h-[clamp(4rem,8vh,5rem)] flex-[2] text-[clamp(1.3rem,3vw,1.8rem)] font-extrabold"
                  onClick={handleSelfCheckout}
                >
                  대여하기
                </Button>
              </div>
            </div>
          )}

          {checkoutStep === "processing" && (
            <div className="flex flex-1 flex-col items-center justify-center gap-6">
              <Loader2 className="size-[clamp(3rem,8vw,5rem)] animate-spin" />
              <p className="text-[clamp(1.3rem,3vw,1.7rem)] font-bold">
                대여 처리 중...
              </p>
            </div>
          )}

          {checkoutStep === "done" && checkoutResult && (
            <div className="flex flex-1 flex-col items-center justify-center gap-[clamp(1.25rem,3vh,2.25rem)] px-[clamp(1.5rem,4vw,2.5rem)]">
              <span className="flex size-[clamp(6rem,20vw,9rem)] items-center justify-center rounded-full border-[1.5px] border-black bg-white">
                <CheckCircle2 className="size-[clamp(3.5rem,12vw,5.5rem)]" strokeWidth={1.75} />
              </span>
              <div className="flex flex-col items-center gap-[clamp(0.5rem,1.2vh,1rem)] text-center">
                <h2 className="text-[clamp(2.2rem,7vw,3.5rem)] font-extrabold leading-tight tracking-[-0.045em]">
                  대여 완료!
                </h2>
                <p className="text-[clamp(1.25rem,3vw,1.7rem)] font-bold">
                  {checkoutResult.book_title}
                </p>
                <p className="rounded-full border border-black bg-white px-5 py-2 text-[clamp(1.1rem,2.5vw,1.4rem)]">
                  반납 예정일: <strong>{checkoutResult.due_date}</strong>
                </p>
                <div className="mt-1 flex items-center gap-2 rounded-full border border-black bg-pastel-yellow px-5 py-2">
                  <Candy className="size-[clamp(1.2rem,2.8vw,1.5rem)]" />
                  <span className="text-[clamp(1.05rem,2.4vw,1.35rem)] font-bold">
                    반납하면 젤리 10개 지급!
                  </span>
                </div>
              </div>
              {kioskApp && (
                <Button
                  className="mt-2 h-[clamp(4.5rem,11vh,6rem)] w-full max-w-md border-black bg-black text-[clamp(1.5rem,4vw,2.2rem)] font-extrabold text-white hover:bg-black/85"
                  onClick={() => void signOut()}
                >
                  <LogOut className="size-[clamp(1.6rem,4vw,2.2rem)] mr-3" />
                  로그아웃
                </Button>
              )}
              <Button
                className={
                  kioskApp
                    ? "mt-2 h-[clamp(3.5rem,7vh,4.5rem)] w-full max-w-md border-black bg-white text-[clamp(1.1rem,2.5vw,1.4rem)] font-bold text-black hover:bg-white/80"
                    : "mt-2 h-[clamp(4rem,8vh,5rem)] w-full max-w-sm border-black bg-black text-[clamp(1.25rem,2.8vw,1.6rem)] font-extrabold text-white hover:bg-black/85"
                }
                onClick={() => { handleReset(); setCheckoutStep("idle"); router.push("/rent"); }}
              >
                {kioskApp ? "더 빌리기" : "홈으로 이동"}
              </Button>
            </div>
          )}

          {checkoutStep === "error" && (
            <div className="flex flex-1 flex-col items-center justify-center gap-[clamp(1.25rem,3vh,2.25rem)] px-[clamp(1.5rem,4vw,2.5rem)]">
              <span className="flex size-[clamp(6rem,20vw,9rem)] items-center justify-center rounded-full border-[1.5px] border-black bg-white">
                <AlertCircle className="size-[clamp(3.5rem,12vw,5.5rem)]" strokeWidth={1.75} />
              </span>
              <div className="space-y-[clamp(0.5rem,1.2vh,1rem)] text-center">
                <h2 className="text-[clamp(2.2rem,7vw,3.5rem)] font-extrabold leading-tight tracking-[-0.045em]">
                  대여 실패
                </h2>
                <p className="text-[clamp(1.2rem,2.8vw,1.6rem)] font-bold leading-snug">
                  {checkoutError}
                </p>
              </div>
              <Button
                variant="outline"
                className="h-[clamp(4rem,8vh,5rem)] w-full max-w-sm border-black bg-white text-[clamp(1.25rem,2.8vw,1.6rem)] font-extrabold text-black hover:bg-white/80"
                onClick={() => setCheckoutStep("idle")}
              >
                돌아가기
              </Button>
            </div>
          )}
        </div>
      )}

      {/* 휴대폰 반납 결과 (유치원·학원) */}
      {returnStep !== "idle" && (
        <div
          className={`fixed inset-0 z-[200] flex h-dvh flex-col ${
            returnStep === "done" ? "bg-pastel-sage text-black" : returnStep === "error" ? "bg-pastel-pink text-black" : "bg-background"
          }`}
        >
          {returnStep === "processing" && (
            <div className="flex flex-1 flex-col items-center justify-center gap-6">
              <Loader2 className="size-[clamp(3rem,8vw,5rem)] animate-spin" />
              <p className="text-[clamp(1.3rem,3vw,1.7rem)] font-bold">
                반납 처리 중...
              </p>
            </div>
          )}

          {returnStep === "done" && (
            <div className="flex flex-1 flex-col items-center justify-center gap-[clamp(1.25rem,3vh,2.25rem)] px-[clamp(1.5rem,4vw,2.5rem)]">
              <span className="flex size-[clamp(6rem,20vw,9rem)] items-center justify-center rounded-full border-[1.5px] border-black bg-white">
                <CheckCircle2 className="size-[clamp(3.5rem,12vw,5.5rem)]" strokeWidth={1.75} />
              </span>
              <div className="space-y-[clamp(0.5rem,1.2vh,1rem)] text-center">
                <h2 className="text-[clamp(2.2rem,7vw,3.5rem)] font-extrabold leading-tight tracking-[-0.045em]">
                  반납 완료!
                </h2>
                <p className="text-[clamp(1.25rem,3vw,1.7rem)] font-bold">
                  {returnMessage}
                </p>
                <p className="text-[clamp(1.05rem,2.3vw,1.3rem)]">
                  책은 원래 있던 책장이나 반납함에 꽂아 주세요.
                </p>
              </div>
              <Button
                className="mt-2 h-[clamp(4rem,8vh,5rem)] w-full max-w-sm border-black bg-black text-[clamp(1.25rem,2.8vw,1.6rem)] font-extrabold text-white hover:bg-black/85"
                onClick={() => { handleReset(); setReturnStep("idle"); }}
              >
                확인
              </Button>
            </div>
          )}

          {returnStep === "error" && (
            <div className="flex flex-1 flex-col items-center justify-center gap-[clamp(1.25rem,3vh,2.25rem)] px-[clamp(1.5rem,4vw,2.5rem)]">
              <span className="flex size-[clamp(6rem,20vw,9rem)] items-center justify-center rounded-full border-[1.5px] border-black bg-white">
                <AlertCircle className="size-[clamp(3.5rem,12vw,5.5rem)]" strokeWidth={1.75} />
              </span>
              <div className="space-y-[clamp(0.5rem,1.2vh,1rem)] text-center">
                <h2 className="text-[clamp(2.2rem,7vw,3.5rem)] font-extrabold leading-tight tracking-[-0.045em]">
                  반납 실패
                </h2>
                <p className="text-[clamp(1.2rem,2.8vw,1.6rem)] font-bold leading-snug">
                  {returnMessage}
                </p>
              </div>
              <Button
                variant="outline"
                className="h-[clamp(4rem,8vh,5rem)] w-full max-w-sm border-black bg-white text-[clamp(1.25rem,2.8vw,1.6rem)] font-extrabold text-black hover:bg-white/80"
                onClick={() => setReturnStep("idle")}
              >
                돌아가기
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
