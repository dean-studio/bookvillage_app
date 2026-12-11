"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { QrCode, ScanBarcode, CheckCircle2, AlertCircle, Loader2, LogOut, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ManualScanInput } from "@/components/manual-scan-input";
import { useScannerInput } from "@/hooks/use-scanner-input";
import { isMemberCardCode, normalizeScanInput } from "@/lib/member-card";
import { signInByCard, kioskSignOut } from "@/app/actions/member-cards";
import { getCurrentUser } from "@/app/actions/auth";
import { selfCheckout, kioskReturn } from "@/app/actions/rentals";
import { speakBorrowed } from "@/lib/kiosk-voice";

type Borrowed = { barcode: string; title: string; due_date: string };
type Message = { type: "success" | "error"; text: string } | null;

const BYE_MS = 5000;

function formatDue(date: string) {
  return new Date(date).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", weekday: "short" });
}

// 홈 화면 리더기 대출(유치원·학원 등): 대여하기 화면 가운데에서
// 회원카드 찍기 → 책 바코드 찍기 → 자동 대출 → 일정 시간 후 자동 로그아웃
// 반납(유치원·학원 모드만, allowsKioskReturn): 대출 중인 책 바코드를 찍으면 카드 없이도 바로 반납
export function KioskPanel({
  logoutSec,
  allowReturn,
  scannerEnabled,
  onSignedOut,
}: {
  logoutSec: number;
  /** 유치원·학원 모드: 책 바코드를 찍으면 반납도 받음 */
  allowReturn: boolean;
  /** 도서 정보/검색 등 오버레이가 열려 있으면 리더기 입력을 받지 않음 */
  scannerEnabled: boolean;
  /** 자동 로그아웃 시 대여 화면 상태 초기화 */
  onSignedOut: () => void;
}) {
  const [phase, setPhase] = useState<"loading" | "idle" | "member" | "bye">("loading");
  const [memberName, setMemberName] = useState("");
  const [borrowed, setBorrowed] = useState<Borrowed[]>([]);
  const [message, setMessage] = useState<Message>(null);
  const [busy, setBusy] = useState(false);
  const [remaining, setRemaining] = useState(logoutSec);

  const busyRef = useRef(false);
  const phaseRef = useRef(phase);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);
  const borrowedRef = useRef(borrowed);
  useEffect(() => {
    borrowedRef.current = borrowed;
  }, [borrowed]);
  const messageTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const byeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  function showMessage(msg: Message, ms = 3500) {
    if (messageTimer.current) clearTimeout(messageTimer.current);
    setMessage(msg);
    if (msg) messageTimer.current = setTimeout(() => setMessage(null), ms);
  }

  // 도서 목록 등 다른 화면에서 돌아온 경우 로그인 상태 이어가기
  useEffect(() => {
    getCurrentUser().then((u) => {
      if (u && u.role === "resident") {
        setMemberName(u.name);
        setPhase("member");
        return;
      }
      setPhase("idle");
    });
  }, []);

  const finish = useCallback(
    async (list: Borrowed[]) => {
      await kioskSignOut();
      onSignedOut();
      if (byeTimer.current) clearTimeout(byeTimer.current);
      setMessage(null);
      if (list.length === 0) {
        setPhase("idle");
        setMemberName("");
        return;
      }
      setPhase("bye");
      byeTimer.current = setTimeout(() => {
        setPhase("idle");
        setMemberName("");
        setBorrowed([]);
      }, BYE_MS);
    },
    [onSignedOut]
  );

  // 자동 로그아웃 카운트다운 (회원 로그인 상태에서만)
  useEffect(() => {
    if (phase !== "member") return;
    if (remaining <= 0) {
      finish(borrowed);
      return;
    }
    const t = setTimeout(() => setRemaining((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [phase, remaining, borrowed, finish]);

  // 화면 터치·입력 시 시간 연장
  useEffect(() => {
    if (phase !== "member") return;
    const reset = () => setRemaining(logoutSec);
    window.addEventListener("pointerdown", reset);
    window.addEventListener("keydown", reset);
    return () => {
      window.removeEventListener("pointerdown", reset);
      window.removeEventListener("keydown", reset);
    };
  }, [phase, logoutSec]);

  async function handleScan(raw: string) {
    if (busyRef.current) return;
    const code = normalizeScanInput(raw);
    if (!code) return;

    busyRef.current = true;
    setBusy(true);
    try {
      if (isMemberCardCode(code)) {
        // 다른 카드가 찍히면 그 회원으로 전환
        const result = await signInByCard(code);
        if (!result.success) {
          showMessage({ type: "error", text: result.error ?? "로그인에 실패했습니다." });
          return;
        }
        if (byeTimer.current) clearTimeout(byeTimer.current);
        setMemberName(result.data?.name ?? "");
        setBorrowed([]);
        setRemaining(logoutSec);
        setPhase("member");
        showMessage(null);
        return;
      }

      // 책 바코드: 방금 빌린 책이 한 번 더 찍히면 반납되지 않게 무시
      const member = phaseRef.current === "member";
      if (member) setRemaining(logoutSec);
      if (member && borrowedRef.current.some((b) => b.barcode === code)) {
        showMessage({ type: "success", text: "이미 빌린 책이에요" });
        return;
      }
      // 대출 중인 책이면 반납, 아니면 (회원이 찍었을 때) 대출
      if (allowReturn) {
        const ret = await kioskReturn(code);
        if (!ret.success || !ret.data) {
          showMessage({ type: "error", text: ret.error ?? "반납에 실패했습니다." });
          return;
        }
        if (ret.data.status === "returned") {
          showMessage({ type: "success", text: `「${ret.data.book_title}」 반납 완료!` });
          return;
        }
      }
      if (!member) {
        showMessage({ type: "error", text: allowReturn ? "책을 빌리려면 먼저 회원카드를 찍어주세요" : "먼저 회원카드를 찍어주세요" });
        return;
      }
      const result = await selfCheckout(code);
      if (result.success && result.data) {
        const item = result.data;
        setBorrowed((prev) => [...prev, { barcode: code, title: item.book_title, due_date: item.due_date }]);
        showMessage({ type: "success", text: `「${item.book_title}」 대출 완료!` });
        speakBorrowed([item.book_title]);
      } else {
        showMessage({ type: "error", text: result.error ?? "대출에 실패했습니다." });
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  useScannerInput(handleScan, scannerEnabled);

  // 지금 몇 번째 단계인지: 1 회원카드 → 2 책 (지금 단계만 강조색)
  const stepDots = (current: 1 | 2) => (
    <div className="flex items-center gap-2" aria-hidden="true">
      {[1, 2].map((n) => (
        <span key={n} className="flex items-center gap-2">
          {n === 2 && <span className="h-px w-[clamp(1.5rem,5vw,3rem)] bg-line" />}
          <span
            className={`num flex size-[clamp(2.25rem,6vw,3rem)] items-center justify-center rounded-full border-[1.5px] border-line text-[clamp(1.2rem,3.2vw,1.6rem)] ${
              n === current ? "bg-brand text-brand-foreground" : "bg-card text-muted-foreground"
            }`}
          >
            {n}
          </span>
        </span>
      ))}
    </div>
  );

  // 결과 메시지 (대출 완료 / 오류): 화면 폭 가득, 멀리서도 색으로 구분
  const messageArea = (
    <div className="flex min-h-[clamp(3.5rem,7vh,5.5rem)] w-full max-w-2xl items-center justify-center">
      {busy ? (
        <Loader2 className="size-[clamp(2.5rem,6vw,3.5rem)] animate-spin" />
      ) : message ? (
        <div
          className={`flex w-full items-center justify-center gap-3 rounded-[14px] border-[1.5px] px-6 py-[clamp(0.9rem,2vh,1.25rem)] text-[clamp(1.2rem,3.2vw,1.75rem)] font-extrabold ${
            message.type === "success" ? "tone-ok" : "tone-danger"
          }`}
        >
          {message.type === "success" ? (
            <CheckCircle2 className="size-[clamp(1.6rem,4vw,2.25rem)] shrink-0" />
          ) : (
            <AlertCircle className="size-[clamp(1.6rem,4vw,2.25rem)] shrink-0" />
          )}
          <span className="text-center">{message.text}</span>
        </div>
      ) : null}
    </div>
  );

  // 로그인 전: 헤더·하단 메뉴 없이 카드 안내만 전체 화면으로
  if (phase !== "member") {
    return (
      <div
        className={`fixed inset-0 z-[140] flex h-dvh flex-col items-center justify-center gap-[2.5vh] px-6 ${
          phase === "bye" ? "bg-pastel-sage text-black" : "bg-background"
        }`}
      >
        {phase === "loading" && <Loader2 className="size-10 animate-spin text-muted-foreground" />}

        {phase === "idle" && (
          <>
            {stepDots(1)}
            <div className="rounded-[2rem] border-[1.5px] border-line bg-brand-soft p-[clamp(1.5rem,5vw,3rem)] text-black">
              <QrCode className="size-[clamp(6rem,22vw,12rem)]" strokeWidth={1.5} />
            </div>
            <div className="space-y-[1.2vh] text-center">
              <p className="text-[clamp(2rem,6vw,3.5rem)] font-extrabold leading-tight tracking-[-0.045em]">회원카드를 찍어주세요</p>
              <p className="text-[clamp(1.15rem,3vw,1.6rem)] font-medium">
                QR 코드를 리더기에 대면 책을 빌릴 수 있어요
              </p>
              {allowReturn && (
                <p className="sheet mx-auto inline-flex items-center gap-2 rounded-full px-5 py-2 text-[clamp(1.1rem,2.8vw,1.5rem)] font-semibold">
                  <Undo2 className="size-[clamp(1.2rem,3vw,1.6rem)] shrink-0" />
                  반납할 책은 카드 없이 바코드를 바로 찍어주세요
                </p>
              )}
            </div>
          </>
        )}

        {phase === "bye" && (
          <div className="flex flex-col items-center gap-[2.5vh] text-center">
            <span className="flex size-[clamp(6.5rem,20vw,11rem)] items-center justify-center rounded-full border-[1.5px] border-black bg-white">
              <CheckCircle2 className="size-[clamp(4rem,12vw,7rem)]" strokeWidth={1.75} />
            </span>
            <p className="text-[clamp(2.2rem,7vw,4rem)] font-extrabold leading-tight tracking-[-0.045em]">
              <span className="num mr-1 text-[1.25em]">{borrowed.length}</span>권 빌렸어요!
            </p>
            <p className="text-[clamp(1.25rem,3.2vw,1.8rem)] font-semibold">반납일을 꼭 지켜주세요. 안녕히 가세요 👋</p>
          </div>
        )}

        {phase !== "loading" && (
          <>
            {messageArea}
            <ManualScanInput onSubmit={handleScan} placeholder="카드 코드 직접 입력 (M…)" />
          </>
        )}

        <Link href="/admin/login" className={`absolute bottom-3 right-4 text-xs hover:underline ${phase === "bye" ? "text-black/50" : "text-muted-foreground/60"}`}>
          관리자
        </Link>
      </div>
    );
  }

  // 로그인 후: 대여하기 화면 가운데에 책 바코드 안내
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center gap-[1.4vh] py-[0.5vh]">
      <div className="flex w-full items-center justify-between gap-3">
        <p className="min-w-0 truncate text-[clamp(1.2rem,3.2vw,1.75rem)] font-bold">
          <span className="rounded-full border border-line bg-brand-soft px-3 py-0.5 font-extrabold text-black">{memberName}</span> 안녕하세요!
        </p>
        {stepDots(2)}
      </div>

      <div className="flex w-full flex-col items-center gap-[1.2vh] rounded-[2rem] border-[1.5px] border-line bg-brand-soft px-4 py-[clamp(1rem,2.6vh,2.5rem)] text-center text-black">
        <ScanBarcode className="size-[clamp(3.5rem,min(14vw,11vh),7.5rem)]" strokeWidth={1.5} />
        <p className="text-[clamp(1.8rem,5.5vw,3rem)] font-extrabold leading-tight tracking-[-0.045em]">빌릴 책의 바코드를 찍어주세요</p>
        {allowReturn && <p className="text-[clamp(1.05rem,2.6vw,1.4rem)] font-semibold">반납할 책을 찍으면 반납돼요</p>}
      </div>

      {messageArea}

      {borrowed.length > 0 && (
        <div className="sheet w-full px-[clamp(1rem,3vw,1.5rem)]">
          {/* 최신이 위 */}
          <ul>
            {[...borrowed].reverse().map((b, i) => (
              <li key={borrowed.length - 1 - i} className="list-row">
                <span className="num w-[1.6em] shrink-0 text-center text-[clamp(1.4rem,3.5vw,2rem)]">{borrowed.length - i}</span>
                <span className="min-w-0 flex-1 truncate text-[clamp(1.1rem,2.6vw,1.45rem)] font-bold">{b.title}</span>
                <span className="shrink-0 text-[clamp(0.95rem,2.1vw,1.15rem)] font-medium text-muted-foreground">
                  {formatDue(b.due_date)}까지
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Button
        size="lg"
        className="h-[clamp(4rem,8.5vh,5.25rem)] w-full text-[clamp(1.3rem,3.4vw,1.8rem)] font-extrabold"
        onClick={() => finish(borrowed)}
      >
        <LogOut className="mr-1 size-[clamp(1.4rem,3.2vw,1.9rem)]" />
        다 빌렸어요
      </Button>

      <p className="text-[clamp(1rem,2.3vw,1.2rem)] font-medium tabular-nums text-muted-foreground">
        {remaining}초 동안 입력이 없으면 자동으로 끝나요
      </p>

      <ManualScanInput onSubmit={handleScan} placeholder="책 바코드 직접 입력" />
    </div>
  );
}
