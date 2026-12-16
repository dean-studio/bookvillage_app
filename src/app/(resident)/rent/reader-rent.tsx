"use client";

// 키오스크 앱(태블릿)에서 리더기로 여러 권을 이어서 찍고 한 번에 대여하는 화면.
// 찍기 → 목록에 쌓기 → [N권 대여하기] → 한 번 더 확인 → 대여 → 결과(큰 로그아웃 버튼)
// 대여 자체는 한 권씩 selfCheckout 을 부른다(권수 제한·연체 확인을 서버가 책마다 그대로 한다).

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  BookOpen,
  Candy,
  CheckCircle2,
  Keyboard,
  Loader2,
  LogOut,
  MapPin,
  ScanBarcode,
  X,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { lookupBookByBarcode, selfCheckout } from "@/app/actions/rentals";
import { speakBorrowed } from "@/lib/kiosk-voice";
import { signOut } from "@/app/actions/auth";

const LOGIN_REQUIRED = "로그인이 필요합니다.";
/** 결과 화면에서 아무것도 안 누르면 이 시간 뒤 로그아웃(다음 사람이 이 계정으로 빌리지 않게) */
const DONE_LOGOUT_SEC = 30;

type Item = {
  id: string;
  title: string;
  author: string;
  cover_image: string | null;
  barcode: string;
  location_group: string;
  location_detail: string;
  rental_days?: number;
};

type Result = { item: Item; ok: boolean; due_date?: string; error?: string };
type Notice = { kind: "ok" | "warn" | "error"; text: string; /** 도서반납함 지점: 우리 집 책을 찍었을 때 [반납하기로 가기] */ returnBarcode?: string };
type Step = "scan" | "confirm" | "processing" | "done";

export function ReaderRent({
  firstBarcode,
  selfReturnAllowed,
  returnBox = false,
  returnableBarcodes = [],
  onGoReturn,
  onClose,
}: {
  /** 첫 화면에서 이미 찍은 바코드(있으면 열자마자 목록에 넣는다) */
  firstBarcode: string | null;
  selfReturnAllowed: boolean;
  /** 도서반납함 지점(self_return_enabled): 반납 안내 문구, 우리 집 책을 찍으면 반납 화면으로 안내 */
  returnBox?: boolean;
  /** 지금 반납할 수 있는 책(내 책 + 같은 동·호수 가족 책) 바코드 */
  returnableBarcodes?: string[];
  onGoReturn?: (barcode: string) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("scan");
  const [items, setItems] = useState<Item[]>([]);
  const [code, setCode] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [looking, setLooking] = useState(false);
  const [typing, setTyping] = useState(false); // 화면 키보드로 번호 직접 입력
  const [leaveAsk, setLeaveAsk] = useState(false);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState<Result[]>([]);
  const [countdown, setCountdown] = useState(DONE_LOGOUT_SEC);

  const inputRef = useRef<HTMLInputElement>(null);
  const itemsRef = useRef<Item[]>([]);
  // 첫 화면에서 찍고 들어온 바코드는 처음부터 대기열에 넣어 둔다
  const queueRef = useRef<string[]>(firstBarcode ? [firstBarcode.trim()] : []);
  const runningRef = useRef(false);
  const stepRef = useRef<Step>("scan");
  const leaveAskRef = useRef(false);
  const returnableRef = useRef<string[]>(returnableBarcodes);
  useEffect(() => {
    returnableRef.current = returnableBarcodes;
  }, [returnableBarcodes]);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  useEffect(() => {
    stepRef.current = step;
    leaveAskRef.current = leaveAsk;
  }, [step, leaveAsk]);

  const focusInput = useCallback(() => {
    if (stepRef.current !== "scan" || leaveAskRef.current) return;
    inputRef.current?.focus();
  }, []);

  // 찍은 순서대로 하나씩 조회한다(리더기로 빠르게 여러 번 찍어도 빠짐없이)
  const drain = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    setLooking(true);
    while (queueRef.current.length > 0) {
      const barcode = queueRef.current.shift()!;
      if (itemsRef.current.some((b) => b.barcode === barcode)) {
        setNotice({ kind: "warn", text: "이미 목록에 있는 책이에요" });
        continue;
      }
      try {
        const r = await lookupBookByBarcode(barcode);
        if (!r.success) {
          if (r.error === LOGIN_REQUIRED) {
            router.push("/login");
            break;
          }
          setNotice({ kind: "error", text: r.error });
          continue;
        }
        // rented_by_me·rental_days 는 서버 버전에 따라 없을 수 있다
        const b: typeof r.data & { rented_by_me?: boolean; rental_days?: number } = r.data;
        if (!b.is_available && returnBox && (b.rented_by_me === true || returnableRef.current.includes(barcode))) {
          setNotice({ kind: "warn", text: `우리 집이 빌린 책이에요 · ${b.title}`, returnBarcode: barcode });
          continue;
        }
        if (!b.is_available) {
          setNotice({
            kind: "warn",
            // rented_by_me 가 없는 버전(서버)에서는 누가 빌렸는지 말하지 않는다
            text:
              b.rented_by_me === true
                ? `이미 내가 빌린 책이에요 · ${b.title}`
                : b.rented_by_me === false
                  ? `지금 다른 분이 빌려 간 책이에요 · ${b.title}`
                  : `지금 대출 중인 책이에요 · ${b.title}`,
          });
          continue;
        }
        const item: Item = {
          id: b.id,
          title: b.title,
          author: b.author,
          cover_image: b.cover_image,
          barcode: b.barcode,
          location_group: b.location_group,
          location_detail: b.location_detail,
          rental_days: b.rental_days,
        };
        itemsRef.current = [...itemsRef.current, item];
        setItems(itemsRef.current);
        setNotice({ kind: "ok", text: `담았어요 · ${b.title}` });
        // 찍는 순간 제목을 읽는다(대표님 12-11: "찍었을때 안나오고 대여 결정화면에서 소리 나오는데")
        speakBorrowed([b.title]);
      } catch {
        setNotice({ kind: "error", text: "책을 찾지 못했어요. 다시 찍어 주세요." });
      }
    }
    runningRef.current = false;
    setLooking(false);
  }, [router, returnBox]);

  const push = useCallback(
    (raw: string) => {
      const barcode = raw.trim();
      if (!barcode) return;
      queueRef.current.push(barcode);
      void drain();
    },
    [drain],
  );

  // 열리자마자 대기열(첫 화면에서 찍은 바코드)을 처리한다. 대기열은 한 번 꺼내면 비므로 두 번 돌아도 한 번만 담긴다
  useEffect(() => {
    const t = setTimeout(() => void drain(), 0);
    return () => clearTimeout(t);
  }, [drain]);

  // 찍기 단계에서는 늘 입력칸에 커서를 둔다(다른 곳을 눌러도 리더기 입력이 빠지지 않게)
  useEffect(() => {
    if (step === "scan" && !leaveAsk) {
      const t = setTimeout(focusInput, 50);
      return () => clearTimeout(t);
    }
  }, [step, leaveAsk, typing, focusInput]);

  // 결과 화면: 30초 뒤 자동 로그아웃
  useEffect(() => {
    if (step !== "done") return;
    const timer = setInterval(() => setCountdown((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, [step]);
  useEffect(() => {
    if (step === "done" && countdown === 0) void signOut();
  }, [step, countdown]);

  function submitCode() {
    push(code);
    setCode("");
  }

  function remove(barcode: string) {
    itemsRef.current = itemsRef.current.filter((b) => b.barcode !== barcode);
    setItems(itemsRef.current);
    setNotice(null);
  }

  async function checkoutAll() {
    setStep("processing");
    setProgress(0);
    const out: Result[] = [];
    for (const item of itemsRef.current) {
      try {
        const r = await selfCheckout(item.barcode);
        if (r.success && r.data) out.push({ item, ok: true, due_date: r.data.due_date });
        else out.push({ item, ok: false, error: r.error ?? "대여하지 못했어요" });
      } catch {
        out.push({ item, ok: false, error: "대여하지 못했어요" });
      }
      setProgress(out.length);
    }
    setResults(out);
    setCountdown(DONE_LOGOUT_SEC);
    setStep("done");
  }

  function borrowMore() {
    itemsRef.current = [];
    setItems([]);
    setResults([]);
    setNotice(null);
    setStep("scan");
  }

  function close() {
    if (itemsRef.current.length > 0 && step === "scan") {
      setLeaveAsk(true);
      return;
    }
    onClose();
  }

  const okCount = results.filter((r) => r.ok).length;
  const bigBtn = "h-[clamp(3.8rem,9vh,5rem)] text-[clamp(1.2rem,3vw,1.7rem)] font-extrabold";

  return (
    <div className="fixed inset-0 z-[150] bg-background flex flex-col h-dvh">
      {/* ── 찍기 ─────────────────────────────────────── */}
      {step === "scan" && (
        <>
          <header className="shrink-0 border-b border-line bg-background px-[clamp(1rem,3vw,2rem)] py-3 flex items-center gap-3">
            <span className="flex size-[clamp(2.4rem,5vw,3rem)] shrink-0 items-center justify-center rounded-full border border-line bg-brand-soft text-black">
              <ScanBarcode className="size-[clamp(1.3rem,2.8vw,1.7rem)]" strokeWidth={1.75} />
            </span>
            <h1 className="flex-1 text-[clamp(1.4rem,3.4vw,2rem)] font-extrabold tracking-[-0.045em]">리더기로 대여하기</h1>
            <Button
              variant="outline"
              className="h-[clamp(3rem,6.5vh,3.8rem)] px-[clamp(1.1rem,2.6vw,1.6rem)] text-[clamp(1.05rem,2.4vw,1.35rem)] font-bold"
              onClick={close}
            >
              <X className="size-[clamp(1.2rem,2.6vw,1.5rem)] mr-1.5" />
              그만하기
            </Button>
          </header>

          <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-[clamp(1rem,2.5vw,2rem)] px-[clamp(1rem,3vw,2rem)] py-[2vh]">
            {/* 왼쪽(세로 화면은 위): 찍는 곳 */}
            <div className="lg:w-[42%] shrink-0 flex flex-col gap-[1.5vh]">
              <div
                className="rounded-[2rem] border-[1.5px] border-line bg-brand-soft p-[clamp(1rem,3vw,1.8rem)] flex flex-col items-center gap-[1.2vh] text-center text-black"
                onClick={focusInput}
              >
                <span className="flex size-[clamp(5rem,12vw,7rem)] items-center justify-center rounded-full border-[1.5px] border-line bg-card">
                  <ScanBarcode className="size-[clamp(2.6rem,6vw,3.6rem)]" strokeWidth={1.75} />
                </span>
                <p className="text-[clamp(1.4rem,3.4vw,2rem)] font-extrabold leading-tight tracking-[-0.045em]">
                  책 뒷면 바코드를 리더기로 찍어 주세요
                </p>
                <p className="text-[clamp(1rem,2.3vw,1.3rem)] font-medium">여러 권을 이어서 찍을 수 있어요</p>
                <Input
                  ref={inputRef}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      submitCode();
                    }
                  }}
                  onBlur={() => setTimeout(focusInput, 150)}
                  // 리더기는 키보드처럼 글자를 보낸다. 화면 키보드는 '번호로 입력'을 눌렀을 때만 띄운다
                  inputMode={typing ? "numeric" : "none"}
                  autoComplete="off"
                  placeholder={typing ? "바코드 번호를 입력하고 확인" : "리더기 대기 중"}
                  className="h-[clamp(3.2rem,7vh,4.2rem)] text-center !text-[clamp(1.2rem,3vw,1.7rem)] bg-card mt-[0.5vh]"
                />
                <div className="flex items-center gap-2 min-h-[2rem]">
                  {looking && <Loader2 className="size-5 animate-spin" />}
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 text-[clamp(0.95rem,2.1vw,1.15rem)] font-medium underline underline-offset-4 active:opacity-60"
                    onClick={() => setTyping((t) => !t)}
                  >
                    <Keyboard className="size-[1.1em]" />
                    {typing ? "리더기로 찍기" : "번호로 입력"}
                  </button>
                  {typing && (
                    <Button className="h-9 px-4 text-base" onClick={submitCode} disabled={!code.trim()}>
                      확인
                    </Button>
                  )}
                </div>
              </div>

              {notice && (
                <div
                  className={`flex items-center gap-2 rounded-[14px] px-4 py-3 text-[clamp(1rem,2.4vw,1.35rem)] font-bold ${
                    notice.kind === "ok" ? "tone-ok" : notice.kind === "warn" ? "tone-warn" : "tone-danger"
                  }`}
                >
                  {notice.kind === "ok" ? (
                    <CheckCircle2 className="size-[1.3em] shrink-0" />
                  ) : (
                    <AlertCircle className="size-[1.3em] shrink-0" />
                  )}
                  <span className="line-clamp-2 flex-1">{notice.text}</span>
                  {notice.returnBarcode && onGoReturn && (
                    <Button
                      className="h-11 shrink-0 px-4 text-[clamp(0.95rem,2.1vw,1.15rem)] font-bold"
                      onClick={() => onGoReturn(notice.returnBarcode!)}
                    >
                      반납하기로 가기
                    </Button>
                  )}
                </div>
              )}
            </div>

            {/* 오른쪽(세로 화면은 아래): 담은 책 */}
            <div className="sheet flex-1 min-h-0 flex flex-col overflow-hidden rounded-2xl">
              <div className="shrink-0 flex items-center justify-between px-4 py-3 border-b border-line">
                <span className="text-[clamp(1.1rem,2.6vw,1.5rem)] font-extrabold tracking-[-0.03em]">
                  담은 책 <span className="num">{items.length}</span>권
                </span>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto">
                {items.length === 0 ? (
                  <p className="h-full flex items-center justify-center text-center text-[clamp(1rem,2.4vw,1.3rem)] text-muted-foreground py-10">
                    찍은 책이 여기에 쌓여요
                  </p>
                ) : (
                  items.map((b, i) => (
                    <div key={b.barcode} className="flex items-center gap-3 border-b border-hairline px-4 py-3 last:border-b-0">
                      <span className="num w-7 shrink-0 text-center text-[clamp(1.1rem,2.4vw,1.35rem)]">{i + 1}</span>
                      <Cover src={b.cover_image} className="w-12 h-16" />
                      <div className="min-w-0 flex-1">
                        <p className="text-[clamp(1.05rem,2.5vw,1.4rem)] font-bold line-clamp-2">{b.title}</p>
                        <p className="text-[clamp(0.9rem,2vw,1.1rem)] text-muted-foreground truncate">
                          {b.author}
                          {b.location_detail ? ` · ${b.location_detail}` : ""}
                        </p>
                      </div>
                      <Button
                        variant="outline"
                        onClick={() => remove(b.barcode)}
                        className="h-11 shrink-0 px-4 text-[clamp(0.95rem,2.1vw,1.15rem)]"
                        aria-label={`${b.title} 빼기`}
                      >
                        <X className="size-5" />
                        빼기
                      </Button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="shrink-0 border-t border-line bg-background px-[clamp(1rem,3vw,2rem)] py-3">
            <Button className={`w-full ${bigBtn}`} disabled={items.length === 0 || looking} onClick={() => setStep("confirm")}>
              <BookOpen className="size-[clamp(1.3rem,3vw,1.8rem)] mr-3" />
              {items.length > 0 ? `${items.length}권 대여하기` : "책을 먼저 찍어 주세요"}
            </Button>
          </div>
        </>
      )}

      {/* ── 한 번 더 확인 ─────────────────────────────── */}
      {step === "confirm" && (
        <div className="flex flex-1 min-h-0 flex-col bg-background px-[clamp(1.5rem,4vw,2.5rem)] py-[clamp(1rem,2vh,1.5rem)]">
          <h2 className="shrink-0 text-center text-[clamp(1.7rem,4.4vw,2.6rem)] font-extrabold tracking-[-0.045em] py-[1.5vh]">
            이 <span className="num">{items.length}</span>권을 대여할까요?
          </h2>
          <div className="sheet flex-1 min-h-0 overflow-y-auto w-full max-w-2xl mx-auto rounded-2xl">
            {items.map((b) => (
              <div key={b.barcode} className="flex items-center gap-3 border-b border-hairline px-4 py-3 last:border-b-0">
                <Cover src={b.cover_image} className="w-12 h-16" />
                <div className="min-w-0 flex-1">
                  <p className="text-[clamp(1.1rem,2.6vw,1.45rem)] font-bold line-clamp-2">{b.title}</p>
                  {b.location_detail && (
                    <p className="flex items-center gap-1 text-[clamp(0.9rem,2vw,1.1rem)] font-semibold">
                      <MapPin className="size-4" />
                      {b.location_detail}
                    </p>
                  )}
                </div>
                {b.rental_days != null && (
                  <span className="shrink-0 text-[clamp(0.95rem,2.1vw,1.15rem)] text-muted-foreground">{b.rental_days}일</span>
                )}
              </div>
            ))}
          </div>
          <ul className="panel shrink-0 w-full max-w-2xl mx-auto mt-3 rounded-2xl p-4 space-y-1 text-[clamp(0.95rem,2.2vw,1.2rem)]">
            <li>· 기한 안에 반납해 주세요. 연체하면 추가 대출이 제한돼요.</li>
            <li>· 책을 잃어버리면 같은 책으로 변상해야 해요.</li>
            <li>
              ·{" "}
              {selfReturnAllowed
                ? "반납할 때는 책 바코드를 찍고 [이 책 반납하기]를 눌러 주세요."
                : returnBox
                  ? "반납할 때는 첫 화면의 [반납하기]에서 책을 찍고 도서반납함에 넣어 주세요."
                  : "반납은 사서에게 직접 하시거나 반납함에 넣어 주세요."}
            </li>
          </ul>
          <div className="shrink-0 w-full max-w-2xl mx-auto flex gap-3 pt-4">
            <Button variant="outline" className={`flex-1 ${bigBtn}`} onClick={() => setStep("scan")}>
              다시 고르기
            </Button>
            <Button className={`flex-1 ${bigBtn}`} onClick={checkoutAll}>
              네, 대여할게요
            </Button>
          </div>
        </div>
      )}

      {/* ── 처리 중 ───────────────────────────────────── */}
      {step === "processing" && (
        <div className="flex flex-1 flex-col items-center justify-center gap-6 bg-background">
          <Loader2 className="size-[clamp(3rem,8vw,5rem)] animate-spin" />
          <p className="text-[clamp(1.3rem,3.2vw,1.8rem)] font-bold">
            대여하는 중… ({progress}/{items.length})
          </p>
        </div>
      )}

      {/* ── 결과: 성공은 세이지, 다 실패면 분홍 화면 가득 ───── */}
      {step === "done" && (
        <div
          className={`flex flex-1 min-h-0 flex-col px-[clamp(1.5rem,4vw,2.5rem)] py-[clamp(1rem,2vh,1.5rem)] text-black ${
            okCount > 0 ? "bg-pastel-sage" : "bg-pastel-pink"
          }`}
        >
          <div className="shrink-0 flex flex-col items-center gap-2 py-[1.5vh]">
            <span className="flex size-[clamp(4.5rem,11vw,6.5rem)] items-center justify-center rounded-full border-[1.5px] border-black bg-white">
              {okCount > 0 ? (
                <CheckCircle2 className="size-[clamp(2.6rem,6.5vw,3.8rem)]" strokeWidth={1.75} />
              ) : (
                <AlertCircle className="size-[clamp(2.6rem,6.5vw,3.8rem)]" strokeWidth={1.75} />
              )}
            </span>
            <h2 className="text-center text-[clamp(1.9rem,5vw,2.9rem)] font-extrabold tracking-[-0.045em]">
              {okCount === results.length
                ? `${okCount}권 대여 완료!`
                : okCount > 0
                  ? `${results.length}권 중 ${okCount}권 대여했어요`
                  : "대여하지 못했어요"}
            </h2>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto w-full max-w-2xl mx-auto rounded-2xl border border-black bg-white">
            {results.map((r) => (
              <div key={r.item.barcode} className="flex items-center gap-3 border-b border-hairline px-4 py-3 last:border-b-0">
                {r.ok ? (
                  <CheckCircle2 className="size-7 shrink-0" />
                ) : (
                  <XCircle className="size-7 shrink-0 text-ink-danger" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-[clamp(1.05rem,2.5vw,1.4rem)] font-bold line-clamp-2">{r.item.title}</p>
                  <p className={`text-[clamp(0.95rem,2.2vw,1.2rem)] ${r.ok ? "" : "font-semibold text-ink-danger"}`}>
                    {r.ok ? (
                      <>
                        반납 예정일 <strong>{r.due_date}</strong>
                      </>
                    ) : (
                      r.error
                    )}
                  </p>
                </div>
              </div>
            ))}
          </div>
          {okCount > 0 && (
            <div className="shrink-0 mx-auto mt-3 flex items-center gap-2 rounded-full border border-black bg-pastel-yellow px-5 py-2">
              <Candy className="size-[clamp(1.2rem,2.8vw,1.5rem)]" />
              <span className="text-[clamp(1rem,2.3vw,1.3rem)] font-bold">반납하면 젤리 10개 지급!</span>
            </div>
          )}
          <div className="shrink-0 w-full max-w-2xl mx-auto pt-4 space-y-3">
            <Button
              className="w-full h-[clamp(4.5rem,11vh,6rem)] border-black bg-black text-[clamp(1.5rem,4vw,2.2rem)] font-extrabold text-white hover:bg-black/85"
              onClick={() => void signOut()}
            >
              <LogOut className="size-[clamp(1.6rem,4vw,2.2rem)] mr-3" />
              로그아웃
            </Button>
            <p className="text-center text-[clamp(0.95rem,2.2vw,1.2rem)] font-medium">
              {countdown}초 뒤에 자동으로 로그아웃돼요
            </p>
            <Button
              variant="outline"
              className={`w-full ${bigBtn} border-black bg-white text-black hover:bg-white/80`}
              onClick={borrowMore}
            >
              더 빌리기
            </Button>
          </div>
        </div>
      )}

      {/* 담은 책이 있는데 그만하기를 누르면 */}
      {leaveAsk && (
        <div className="fixed inset-0 z-[160] bg-black/45 flex items-center justify-center p-4">
          <div className="sheet rounded-2xl w-full max-w-md p-6 space-y-5">
            <p className="text-[clamp(1.2rem,3vw,1.6rem)] font-extrabold tracking-[-0.03em]">담은 {items.length}권을 비우고 나갈까요?</p>
            <p className="text-[clamp(1rem,2.4vw,1.25rem)] text-muted-foreground">아직 대여하지 않았어요.</p>
            <div className="flex gap-3">
              <Button variant="outline" className="flex-1 h-14 text-[clamp(1rem,2.4vw,1.3rem)] font-bold" onClick={() => setLeaveAsk(false)}>
                계속 고르기
              </Button>
              <Button className="flex-1 h-14 text-[clamp(1rem,2.4vw,1.3rem)] font-bold" onClick={onClose}>
                비우고 나가기
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Cover({ src, className }: { src: string | null; className: string }) {
  return src ? (
    <img src={src} alt="" className={`${className} object-cover rounded border border-line shrink-0 bg-muted`} />
  ) : (
    <div className={`${className} rounded border border-line shrink-0 bg-muted flex items-center justify-center`}>
      <BookOpen className="size-5 text-muted-foreground/40" />
    </div>
  );
}
