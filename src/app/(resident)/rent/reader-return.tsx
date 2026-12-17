"use client";

// 도서반납함 지점(self_return_enabled)의 태블릿(키오스크 앱)에서 리더기로 책을 찍어 반납하는 화면.
// 찍기(찍는 대로 바로 반납, 오른쪽 '우리 집이 빌린 책' 목록에 ✓ + 꽂힐 책장) → 완료(도서반납함 투입구에 넣기 안내, 자동 로그아웃)
// 반납 자체는 한 권씩 selfReturn 을 부른다(누가 빌린 책이든 반납, 다른 집 이름은 가려서 보여 줌).
// 찍을 때마다 꽂힐 책장을 목록에 보여 주고 "제목, 책장"을 읽어 준다.
// mode="admin": 관리자 '반납' 화면에서 같은 화면으로 이어서 반납(returnBook). 이름을 가리지 않고, 셀프 반납된 책도 책장을 알려 준다.
// 2026-12-16 대표님: "주민이 셀프 반납할수있게 … 반납하고 옆에 반납통에 넣게". 기획 booksil docs/plans/h2books_셀프반납_기획.md
// 2026-12-17 대표님: "모든 책 다 반납처리되는거지 ?? 내가 빌린거 아니여도 … 책장 도 보이게 해주고 보이스로 말하게 해주자",
//   "나같은 관리자도 이제 반납할때 리더기로 편하게 할려구"

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, BookDown, BookOpen, Candy, CheckCircle2, Keyboard, Loader2, LogOut, MapPin, ScanBarcode, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getReturnableRentals, returnBook, selfReturn, type ReturnableRental } from "@/app/actions/rentals";
import { speakReturned } from "@/lib/kiosk-voice";
import { signOut } from "@/app/actions/auth";

const LOGIN_REQUIRED = "로그인이 필요합니다.";
/** 완료 화면에서 아무것도 안 누르면 이 시간 뒤 로그아웃(다음 사람이 이 계정으로 쓰지 않게) */
const DONE_LOGOUT_SEC = 15;
/** 빌린 책을 다 찍으면 이 시간 뒤 완료 화면으로 */
const ALL_DONE_DELAY_MS = 1500;

type Returned = {
  barcode: string;
  title: string;
  /** 내가 빌린 책이면 null, 아니면 빌린 사람 이름(다른 집은 가린 이름) */
  borrower: string | null;
  kind: "mine" | "family" | "other";
  overdue: boolean;
  jelly: number;
  /** 꽂힐 책장 */
  location: string | null;
  /** 관리자: 주민이 이미 셀프 반납해 둔 책(처리는 안 하고 책장만 안내) */
  already?: boolean;
};

type ReturnOutcome = { ok: true; item: Returned } | { ok: false; error: string; loginRequired?: boolean };

function shelf(group: string | null | undefined, detail: string | null | undefined): string | null {
  const parts = [group, detail].map((v) => (v ?? "").trim()).filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

async function returnOne(barcode: string, mode: "resident" | "admin", list: ReturnableRental[]): Promise<ReturnOutcome> {
  if (mode === "admin") {
    const fd = new FormData();
    fd.set("barcode", barcode);
    const r = await returnBook(fd);
    if (!r.success || !r.data) return { ok: false, error: r.error ?? "반납하지 못했어요. 다시 찍어 주세요." };
    const d = r.data;
    return {
      ok: true,
      item: {
        barcode,
        title: d.book.title,
        borrower: d.user.name,
        kind: "other",
        overdue: d.was_overdue,
        jelly: 0,
        location: shelf(d.location_group, d.location_detail),
        already: !!d.self_returned,
      },
    };
  }
  const r = await selfReturn(barcode);
  if (!r.success || !r.data) {
    return {
      ok: false,
      error: r.error ?? "반납하지 못했어요. 도서반납함에 넣어 주시면 관리자가 처리해요.",
      loginRequired: r.error === LOGIN_REQUIRED,
    };
  }
  const d = r.data;
  const row = list.find((x) => x.barcode === barcode);
  return {
    ok: true,
    item: {
      barcode,
      title: d.book_title,
      borrower: d.family || d.other ? (d.borrower_name ?? row?.family_name ?? null) : null,
      kind: d.family ? "family" : d.other ? "other" : "mine",
      overdue: d.was_overdue,
      jelly: d.jelly,
      location: d.location ?? row?.location ?? null,
    },
  };
}
type Notice = { kind: "ok" | "warn" | "error"; text: string };

export function ReaderReturn({
  firstBarcode,
  onClose,
  onBorrowMore,
  mode = "resident",
}: {
  /** 첫 화면에서 이미 찍은 바코드(우리 집 책일 때) */
  firstBarcode: string | null;
  onClose: () => void;
  /** 완료 화면 [이어서 대여하기] */
  onBorrowMore?: () => void;
  /** admin: 관리자 반납 화면에서 여는 이어서 반납(완료 화면·자동 로그아웃 없음) */
  mode?: "resident" | "admin";
}) {
  const isAdmin = mode === "admin";
  const router = useRouter();
  const [step, setStep] = useState<"scan" | "done">("scan");
  const [list, setList] = useState<ReturnableRental[] | null>(null);
  const [returned, setReturned] = useState<Returned[]>([]);
  const [code, setCode] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const [typing, setTyping] = useState(false);
  const [countdown, setCountdown] = useState(DONE_LOGOUT_SEC);

  const inputRef = useRef<HTMLInputElement>(null);
  const queueRef = useRef<string[]>(firstBarcode ? [firstBarcode.trim()] : []);
  const runningRef = useRef(false);
  const returnedRef = useRef<Returned[]>([]);
  const listRef = useRef<ReturnableRental[]>([]);
  const stepRef = useRef<"scan" | "done">("scan");

  useEffect(() => {
    stepRef.current = step;
  }, [step]);

  const focusInput = useCallback(() => {
    if (stepRef.current !== "scan") return;
    inputRef.current?.focus();
  }, []);

  const finish = useCallback(() => {
    setCountdown(DONE_LOGOUT_SEC);
    setStep("done");
  }, []);

  // 찍은 순서대로 한 권씩 반납한다(리더기로 빠르게 여러 번 찍어도 빠짐없이)
  const drain = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    setBusy(true);
    while (queueRef.current.length > 0) {
      const barcode = queueRef.current.shift()!;
      if (returnedRef.current.some((r) => r.barcode === barcode)) {
        setNotice({ kind: "warn", text: "이미 반납 처리한 책이에요" });
        continue;
      }
      try {
        const r = await returnOne(barcode, mode, listRef.current);
        if (!r.ok) {
          if (r.loginRequired) {
            router.push("/login");
            break;
          }
          setNotice({ kind: "error", text: r.error });
          continue;
        }
        const item = r.item;
        returnedRef.current = [...returnedRef.current, item];
        setReturned(returnedRef.current);
        setNotice({
          kind: item.already ? "warn" : "ok",
          text: `${item.already ? "셀프 반납된 책" : "반납했어요"} · ${item.title}${item.location ? ` → ${item.location}` : ""}`,
        });
        speakReturned(item.title, item.location, { browserFallback: isAdmin });
      } catch {
        setNotice({ kind: "error", text: "반납하지 못했어요. 다시 찍어 주세요." });
      }
    }
    runningRef.current = false;
    setBusy(false);
    // 목록의 책을 다 찍었으면 잠깐 뒤 완료 화면으로(버튼을 안 누르고 가도 투입구 안내를 보게)
    const all = listRef.current;
    if (!isAdmin && all.length > 0 && all.every((x) => returnedRef.current.some((r) => r.barcode === x.barcode))) {
      setTimeout(() => {
        if (stepRef.current === "scan" && !runningRef.current) finish();
      }, ALL_DONE_DELAY_MS);
    }
  }, [router, finish, mode, isAdmin]);

  const push = useCallback(
    (raw: string) => {
      const barcode = raw.trim();
      if (!barcode) return;
      queueRef.current.push(barcode);
      void drain();
    },
    [drain],
  );

  // 열리면 반납할 수 있는 책 목록을 불러오고, 첫 화면에서 찍고 들어온 바코드를 처리한다
  useEffect(() => {
    let alive = true;
    (isAdmin ? Promise.resolve([] as ReturnableRental[]) : getReturnableRentals())
      .then((rows) => {
        if (!alive) return;
        listRef.current = rows;
        setList(rows);
      })
      .catch(() => alive && setList([]))
      .finally(() => alive && void drain());
    return () => {
      alive = false;
    };
  }, [drain, isAdmin]);

  // 찍기 단계에서는 늘 입력칸에 커서를 둔다
  useEffect(() => {
    if (step !== "scan") return;
    const t = setTimeout(focusInput, 50);
    return () => clearTimeout(t);
  }, [step, typing, focusInput]);

  // 완료 화면: 자동 로그아웃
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

  // 한 권이라도 반납했으면 닫아도 완료 화면(투입구 안내)을 거친다
  function close() {
    if (!isAdmin && returnedRef.current.length > 0) finish();
    else onClose();
  }

  const count = returned.length;
  const isReturned = (barcode: string) => returned.some((r) => r.barcode === barcode);
  const remaining = (list ?? []).filter((x) => !isReturned(x.barcode));
  const myJelly = returned.filter((r) => r.kind === "mine").reduce((s, r) => s + r.jelly, 0);
  const othersCount = returned.filter((r) => r.kind !== "mine").length;
  const hasFamily = (list ?? []).some((x) => x.family_name);
  // 목록에 없던 책(다른 집 책·목록을 불러온 뒤 빌린 책·관리자 반납)은 최근 것부터 따로 보여 준다
  const extra = returned.filter((r) => !(list ?? []).some((b) => b.barcode === r.barcode)).reverse();
  const returnedOf = (barcode: string) => returned.find((r) => r.barcode === barcode);
  const bigBtn = "h-[clamp(3.8rem,9vh,5rem)] text-[clamp(1.2rem,3vw,1.7rem)] font-extrabold";

  return (
    <div className="fixed inset-0 z-[150] flex h-dvh flex-col bg-background">
      <style>{RETURN_BOX_CSS}</style>

      {/* ── 찍기 ─────────────────────────────────────── */}
      {step === "scan" && (
        <>
          <header className="flex shrink-0 items-center gap-3 border-b border-line bg-background px-[clamp(1rem,3vw,2rem)] py-3">
            <span className="flex size-[clamp(2.4rem,5vw,3rem)] shrink-0 items-center justify-center rounded-full border border-line bg-pastel-sage/60 text-black">
              <BookDown className="size-[clamp(1.3rem,2.8vw,1.7rem)]" strokeWidth={1.75} />
            </span>
            <h1 className="flex-1 text-[clamp(1.4rem,3.4vw,2rem)] font-extrabold tracking-[-0.045em]">{isAdmin ? "리더기로 이어서 반납" : "리더기로 반납하기"}</h1>
            <Button
              variant="outline"
              className="h-[clamp(3rem,6.5vh,3.8rem)] px-[clamp(1.1rem,2.6vw,1.6rem)] text-[clamp(1.05rem,2.4vw,1.35rem)] font-bold"
              onClick={close}
            >
              <X className="mr-1.5 size-[clamp(1.2rem,2.6vw,1.5rem)]" />
              닫기
            </Button>
          </header>

          <div className="flex min-h-0 flex-1 flex-col gap-[clamp(1rem,2.5vw,2rem)] px-[clamp(1rem,3vw,2rem)] py-[2vh] lg:flex-row">
            {/* 왼쪽(세로 화면은 위): 찍는 곳 */}
            <div className="flex shrink-0 flex-col gap-[1.5vh] lg:w-[44%]">
              <div
                className="flex flex-col items-center gap-[1.2vh] rounded-[2rem] border-[1.5px] border-line bg-pastel-sage/45 p-[clamp(1rem,3vw,1.8rem)] text-center text-black"
                onClick={focusInput}
              >
                <span className="flex size-[clamp(5rem,12vw,7rem)] items-center justify-center rounded-full border-[1.5px] border-line bg-card">
                  <ScanBarcode className="size-[clamp(2.6rem,6vw,3.6rem)]" strokeWidth={1.75} />
                </span>
                <p className="text-[clamp(1.4rem,3.4vw,2rem)] font-extrabold leading-tight tracking-[-0.045em]">
                  반납할 책 바코드를
                  <br />
                  리더기로 찍어 주세요
                </p>
                <p className="text-[clamp(1rem,2.3vw,1.3rem)] font-medium">찍은 책은 바로 반납돼요 · 여러 권 이어서</p>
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
                  inputMode={typing ? "numeric" : "none"}
                  autoComplete="off"
                  placeholder={typing ? "바코드 번호를 입력하고 확인" : "리더기 대기 중"}
                  className="mt-[0.5vh] h-[clamp(3.2rem,7vh,4.2rem)] bg-card text-center !text-[clamp(1.2rem,3vw,1.7rem)]"
                />
                <div className="flex min-h-[2rem] items-center gap-2">
                  {busy && <Loader2 className="size-5 animate-spin" />}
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
                  <span className="line-clamp-3">{notice.text}</span>
                </div>
              )}
            </div>

            {/* 오른쪽(세로 화면은 아래): 빌린 책 목록 + 찍은 책(꽂을 책장) */}
            <div className="sheet flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl">
              <div className="flex shrink-0 items-baseline justify-between gap-3 border-b border-line px-4 py-3">
                <span className="text-[clamp(1.1rem,2.6vw,1.5rem)] font-extrabold tracking-[-0.03em]">
                  {isAdmin ? (
                    <>
                      찍은 책 <span className="num">{count}</span>권
                    </>
                  ) : (
                    <>
                      {hasFamily ? "우리 집이 빌린 책" : "내가 빌린 책"} <span className="num">{list?.length ?? 0}</span>권
                    </>
                  )}
                </span>
                <span className="text-[clamp(0.9rem,2vw,1.1rem)] text-muted-foreground">
                  {isAdmin ? "📍 꽂을 책장을 알려 드려요" : "다른 집 책도 찍으면 반납돼요"}
                </span>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">
                {list === null ? (
                  <div className="flex h-full items-center justify-center py-10">
                    <Loader2 className="size-7 animate-spin text-muted-foreground" />
                  </div>
                ) : list.length === 0 && returned.length === 0 ? (
                  <p className="flex h-full items-center justify-center px-4 py-10 text-center text-[clamp(1rem,2.4vw,1.3rem)] text-muted-foreground">
                    {isAdmin ? "책 바코드를 찍으면 여기에 쌓여요" : "빌린 책이 없어요 · 다른 집 책도 찍으면 반납돼요"}
                  </p>
                ) : (
                  <>
                    {/* 목록에 없던 책(다른 집 책·관리자 반납 등): 최근 것이 맨 위 */}
                    {extra.map((r) => (
                      <div key={r.barcode} className="flex items-center gap-3 border-b border-hairline bg-pastel-sage/30 px-4 py-3 last:border-b-0">
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-[clamp(1.05rem,2.5vw,1.4rem)] font-bold">{r.title}</p>
                          <p className="truncate text-[clamp(0.9rem,2vw,1.1rem)] text-muted-foreground">
                            {r.borrower ? `${r.borrower} 님이 빌린 책` : "내가 빌린 책"}
                            {r.already ? " · 이미 셀프 반납됨" : r.overdue ? " · 반납일 지남" : ""}
                          </p>
                        </div>
                        <ShelfBadge location={r.location} />
                      </div>
                    ))}
                    {list.map((b) => {
                      const done = returnedOf(b.barcode);
                      return (
                        <div
                          key={b.rental_id}
                          className={`flex items-center gap-3 border-b border-hairline px-4 py-3 last:border-b-0 ${done ? "bg-pastel-sage/30" : ""}`}
                        >
                          <Cover src={b.cover_image} className="h-16 w-12" />
                          <div className="min-w-0 flex-1">
                            <p className="line-clamp-2 text-[clamp(1.05rem,2.5vw,1.4rem)] font-bold">{b.title}</p>
                            <p
                              className={`truncate text-[clamp(0.9rem,2vw,1.1rem)] ${
                                b.overdue && !done ? "font-semibold text-ink-danger" : "text-muted-foreground"
                              }`}
                            >
                              {done ? (
                                <span className="inline-flex items-center gap-1 font-bold text-black">
                                  <CheckCircle2 className="size-[1.05em]" />
                                  반납 완료
                                </span>
                              ) : (
                                <>
                                  {b.family_name ? `${b.family_name} · ` : ""}
                                  {b.overdue ? "반납일 지남 · " : ""}
                                  {shortDate(b.due_date)}까지
                                </>
                              )}
                            </p>
                          </div>
                          {done ? (
                            <ShelfBadge location={done.location ?? b.location} />
                          ) : (
                            <span className="shrink-0 rounded-full border border-hairline px-3 py-1.5 text-[clamp(0.95rem,2.1vw,1.15rem)] text-muted-foreground">
                              아직
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="shrink-0 border-t border-line bg-background px-[clamp(1rem,3vw,2rem)] py-3">
            <Button className={`w-full ${bigBtn}`} disabled={isAdmin ? busy : count === 0 || busy} onClick={isAdmin ? onClose : finish}>
              <CheckCircle2 className="mr-3 size-[clamp(1.3rem,3vw,1.8rem)]" />
              {isAdmin
                ? count > 0
                  ? `다 했어요 (${count}권)`
                  : "닫기"
                : count > 0
                  ? `다 찍었어요 (${count}권 반납)`
                  : "책을 먼저 찍어 주세요"}
            </Button>
          </div>
        </>
      )}

      {/* ── 완료: 도서반납함 투입구에 넣기 ─────────────────── */}
      {step === "done" && (
        <div className="flex min-h-0 flex-1 flex-col px-[clamp(1.5rem,4vw,2.5rem)] py-[clamp(1rem,2vh,1.5rem)]">
          <div className="grid min-h-0 flex-1 items-center gap-[clamp(1rem,3vw,2.5rem)] lg:grid-cols-2">
            <div className="flex min-h-0 flex-col gap-[1.6vh]">
              <span className="flex size-[clamp(4rem,9vw,5.5rem)] items-center justify-center rounded-full border-[1.5px] border-line bg-pastel-sage text-black">
                <CheckCircle2 className="size-[clamp(2.3rem,5.5vw,3.2rem)]" strokeWidth={1.75} />
              </span>
              <h2 className="text-[clamp(2rem,5.4vw,3.2rem)] font-extrabold leading-tight tracking-[-0.05em]">
                <span className="num">{count}</span>권 반납했어요
              </h2>
              <ul className="max-h-[26vh] overflow-y-auto">
                {returned.map((r) => (
                  <li
                    key={r.barcode}
                    className="border-b border-dashed border-hairline py-1.5 text-[clamp(1.05rem,2.5vw,1.4rem)] font-bold last:border-b-0"
                  >
                    {r.title}
                    {r.borrower && (
                      <span className="ml-2 text-[0.8em] font-medium text-muted-foreground">({r.borrower})</span>
                    )}
                    {r.location && (
                      <span className="ml-2 text-[0.8em] font-semibold text-muted-foreground">📍 {r.location}</span>
                    )}
                  </li>
                ))}
              </ul>
              {(myJelly > 0 || othersCount > 0) && (
                <div className="flex w-fit items-center gap-2 rounded-full border border-black bg-pastel-yellow px-4 py-1.5 text-black">
                  <Candy className="size-[clamp(1.1rem,2.6vw,1.4rem)]" />
                  <span className="text-[clamp(0.95rem,2.2vw,1.2rem)] font-bold">
                    {myJelly > 0 ? `젤리 ${myJelly}개를 받았어요` : ""}
                    {myJelly > 0 && othersCount > 0 ? " · " : ""}
                    {othersCount > 0 ? "다른 사람 책 젤리는 빌린 사람에게 들어가요" : ""}
                  </span>
                </div>
              )}
              {remaining.length > 0 && (
                <p className="text-[clamp(0.95rem,2.2vw,1.2rem)] text-muted-foreground">
                  아직 빌린 책:{" "}
                  {remaining
                    .slice(0, 3)
                    .map((b) => `${b.title} (${shortDate(b.due_date)}까지)`)
                    .join(", ")}
                  {remaining.length > 3 ? ` 외 ${remaining.length - 3}권` : ""}
                </p>
              )}
            </div>

            <div className="flex h-full max-h-[62vh] flex-col items-center justify-center gap-[1.5vh] rounded-[2rem] border-[1.5px] border-line bg-pastel-sage/45 p-4 text-black">
              <ReturnBoxArt />
              <p className="text-center text-[clamp(1.4rem,3.6vw,2.1rem)] font-extrabold leading-snug tracking-[-0.04em]">
                책을 옆 도서반납함
                <br />
                투입구에 넣어 주세요
              </p>
            </div>
          </div>

          <div className="mx-auto flex w-full max-w-4xl shrink-0 flex-col gap-2 pt-4">
            <div className="flex gap-3">
              <Button variant="outline" className={`flex-1 ${bigBtn} border-black bg-white text-black hover:bg-white/80`} onClick={() => (onBorrowMore ?? onClose)()}>
                <BookOpen className="mr-3 size-[clamp(1.3rem,3vw,1.8rem)]" />
                이어서 대여하기
              </Button>
              <Button className={`flex-1 ${bigBtn} border-black bg-black text-white hover:bg-black/85`} onClick={() => void signOut()}>
                <LogOut className="mr-3 size-[clamp(1.3rem,3vw,1.8rem)]" />
                로그아웃
              </Button>
            </div>
            <p className="text-center text-[clamp(0.95rem,2.2vw,1.2rem)] font-medium">{countdown}초 뒤에 자동으로 로그아웃돼요</p>
          </div>
        </div>
      )}
    </div>
  );
}

function shortDate(d: string): string {
  const [, m, day] = d.split("-");
  return m && day ? `${Number(m)}월 ${Number(day)}일` : d;
}

function Cover({ src, className }: { src: string | null; className: string }) {
  return src ? (
    <img src={src} alt="" className={`${className} shrink-0 rounded border border-line bg-muted object-cover`} />
  ) : (
    <div className={`${className} flex shrink-0 items-center justify-center rounded border border-line bg-muted`}>
      <BookOpen className="size-5 text-muted-foreground/40" />
    </div>
  );
}

// 도서반납함 그림(자람도서관 실물: 위 '↓ 도서 투입구' 칸이 열리는 함). 투입구가 열리고 책이 들어간 뒤 ✓ (4.5초 반복)
function ReturnBoxArt() {
  return (
    <svg
      className="rb-box h-[clamp(12rem,40vh,22rem)] w-auto"
      viewBox="0 -4 220 326"
      fill="none"
      stroke="#111"
      strokeWidth="2.5"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <defs>
        <clipPath id="rb-into-slot">
          <rect x="0" y="-40" width="220" height="202" />
        </clipPath>
      </defs>
      <path d="M30 82 L190 78 L194 96 L26 96 Z" fill="#2b2e34" />
      <rect x="30" y="96" width="160" height="222" rx="3" fill="#2b2e34" />
      <rect x="40" y="104" width="140" height="58" rx="2" fill="#0e0f11" />
      <g clipPath="url(#rb-into-slot)">
        <g transform="translate(92 14)">
          <g className="rb-book">
            <path d="M6 4 H38 a2 2 0 0 1 2 2 V46 H6 Z" fill="#fff" />
            <rect x="0" y="0" width="36" height="46" rx="3" fill="#ffd36b" />
            <path d="M0 3 a3 3 0 0 1 3 -3 H9 V46 H0 Z" fill="#f2a93b" />
            <rect x="14" y="8" width="17" height="10" rx="1.5" fill="#fff" strokeWidth="1.4" />
          </g>
        </g>
      </g>
      <g className="rb-flap">
        <rect x="40" y="104" width="140" height="58" rx="2" fill="#dcdad3" />
        <rect x="50" y="112" width="74" height="15" rx="1.5" fill="#f2874a" strokeWidth="1.5" />
        <text x="87" y="123.5" textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#111" stroke="none">
          ↓ 도서 투입구
        </text>
      </g>
      <rect className="rb-glow" x="35" y="99" width="150" height="68" rx="6" stroke="#3fbf73" strokeWidth="4" />
      <g className="rb-arrow">
        <path d="M110 66v8" />
        <path d="m104 70 6 6 6-6" />
      </g>
      <rect x="50" y="170" width="120" height="40" rx="2" fill="#a9c8f5" strokeWidth="1.8" />
      <text x="110" y="192" textAnchor="middle" fontSize="15" fontWeight="900" fill="#111" stroke="none">
        도서반납함
      </text>
      <rect x="40" y="218" width="140" height="92" rx="2" fill="#dcdad3" />
      <rect x="94" y="288" width="32" height="7" rx="1.5" fill="#555" strokeWidth="1.5" />
      <circle cx="166" cy="248" r="2.6" fill="#999" strokeWidth="1.2" />
      <g className="rb-ok">
        <circle cx="186" cy="104" r="15" fill="#8fd3a8" />
        <path d="m179 104 5 5 9-10" strokeWidth="3" />
      </g>
    </svg>
  );
}

const RETURN_BOX_CSS = `
.rb-box .rb-book { animation: rb-book 4.5s ease-in-out infinite; }
.rb-box .rb-flap { transform-box: fill-box; transform-origin: 50% 100%; animation: rb-flap 4.5s ease-in-out infinite; }
.rb-box .rb-glow { opacity: 0; animation: rb-glow 4.5s ease-in-out infinite; }
.rb-box .rb-ok { opacity: 0; transform-box: fill-box; transform-origin: center; animation: rb-ok 4.5s ease-out infinite; }
.rb-box .rb-arrow { animation: rb-arrow 4.5s ease-in-out infinite; }
@keyframes rb-book {
  0% { transform: translateY(-14px); opacity: 0; }
  8%, 32% { transform: translateY(0); opacity: 1; }
  60% { transform: translateY(124px); opacity: 1; }
  62%, 100% { transform: translateY(124px); opacity: 0; }
}
@keyframes rb-flap { 0%, 24% { transform: scaleY(1); } 34%, 60% { transform: scaleY(0.62); } 70%, 100% { transform: scaleY(1); } }
@keyframes rb-glow { 0%, 70% { opacity: 0; } 76%, 90% { opacity: 1; } 100% { opacity: 0; } }
@keyframes rb-ok {
  0%, 72% { opacity: 0; transform: scale(0.4); }
  78% { opacity: 1; transform: scale(1.15); }
  82%, 92% { opacity: 1; transform: scale(1); }
  100% { opacity: 0; transform: scale(1); }
}
@keyframes rb-arrow { 0%, 26% { opacity: 1; } 32%, 92% { opacity: 0; } 100% { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .rb-box * { animation: none !important; opacity: 1; } .rb-box .rb-glow, .rb-box .rb-ok { opacity: 0; } }
`;

/** 꽂을 책장 배지 (반납한 책 줄 오른쪽) */
function ShelfBadge({ location }: { location: string | null }) {
  if (!location) {
    return (
      <span className="flex shrink-0 items-center gap-1 rounded-full border-[1.5px] border-line bg-pastel-sage px-3 py-1.5 text-[clamp(0.95rem,2.1vw,1.15rem)] font-extrabold text-black">
        <CheckCircle2 className="size-[1.1em]" />
        반납 완료
      </span>
    );
  }
  return (
    <span className="flex max-w-[45%] shrink-0 items-center gap-1.5 rounded-[12px] border-[1.5px] border-line bg-brand-soft px-3 py-2 text-[clamp(1.05rem,2.5vw,1.45rem)] font-extrabold tracking-[-0.03em] text-black">
      <MapPin className="size-[1.05em] shrink-0" />
      <span className="truncate">{location}</span>
    </span>
  );
}
