"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ChevronLeft, Loader2, UserRound } from "lucide-react";
import { getFamilyMembers, signInFamily, type FamilyMember } from "@/app/actions/family";

const PIN_LENGTH = 4;

// 가정 유형 로그인: 내 이름을 누르고 비밀번호 4자리를 누르면 바로 로그인
export function FamilyLogin({ logoUrl, apartmentName }: { logoUrl: string; apartmentName: string }) {
  const router = useRouter();
  const [members, setMembers] = useState<FamilyMember[] | null>(null);
  const [selected, setSelected] = useState<FamilyMember | null>(null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    getFamilyMembers().then(setMembers);
  }, []);

  function choose(member: FamilyMember) {
    setSelected(member);
    setPin("");
    setError(null);
  }

  function back() {
    setSelected(null);
    setPin("");
    setError(null);
  }

  function press(num: string) {
    if (!selected || isPending || pin.length >= PIN_LENGTH) return;
    const next = pin + num;
    setPin(next);
    setError(null);
    if (next.length === PIN_LENGTH) {
      startTransition(async () => {
        const result = await signInFamily(selected.id, next);
        if (result.success) {
          router.push("/rent");
          return;
        }
        setError(result.error ?? "로그인에 실패했어요.");
        setPin("");
      });
    }
  }

  const numpadBtnClass =
    "h-[8.5vh] min-h-16 text-[clamp(1.6rem,4.5vw,2.8rem)] font-semibold transition-transform duration-75 active:scale-90 active:brightness-90";

  return (
    <div className="flex h-dvh flex-col bg-background">
      <div className="flex w-full max-w-lg mx-auto flex-col items-center flex-1 px-6 py-[3vh] gap-[3vh]">
        <Link href="/" className="flex-shrink-0 active:opacity-70">
          <img src={logoUrl || "/logo.png"} alt={apartmentName || "도서관"} className="max-h-20 object-contain" />
        </Link>

        {!selected ? (
          <>
            <p className="text-[clamp(1.6rem,4vw,2.4rem)] font-extrabold tracking-[-0.045em] text-center">누가 책을 빌릴까요?</p>
            {members === null ? (
              <Loader2 className="size-8 animate-spin text-muted-foreground" />
            ) : members.length === 0 ? (
              <p className="text-center text-[clamp(1rem,2.5vw,1.3rem)] text-muted-foreground leading-relaxed">
                아직 등록된 가족이 없어요.
                <br />
                관리자 화면 → 회원 목록 → 회원 추가에서 가족을 등록해 주세요.
              </p>
            ) : (
              <div className="grid w-full grid-cols-2 gap-[clamp(0.6rem,2vw,1rem)]">
                {members.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => choose(m)}
                    className="flex flex-col items-center gap-2 rounded-2xl border border-line bg-card p-[clamp(1rem,3vw,1.5rem)] transition-[transform,background-color] active:scale-95 hover:bg-accent"
                  >
                    <span className="flex items-center justify-center rounded-full border border-line bg-brand-soft size-[clamp(3.5rem,12vw,5rem)]">
                      <UserRound className="size-[clamp(2rem,7vw,3rem)] text-black" strokeWidth={1.75} />
                    </span>
                    <span className="text-[clamp(1.3rem,3.5vw,1.8rem)] font-bold break-all">{m.name}</span>
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          <>
            <div className="text-center space-y-1">
              <p className="text-[clamp(1.6rem,4vw,2.4rem)] font-extrabold tracking-[-0.045em]">{selected.name}</p>
              <p className="text-[clamp(1rem,2.5vw,1.3rem)] text-muted-foreground">비밀번호 4자리를 눌러 주세요</p>
            </div>

            <div className="flex flex-1 flex-col items-center justify-center gap-[2vh]">
              <div className="flex gap-[clamp(1.5rem,4vw,2.5rem)] justify-center">
                {Array.from({ length: PIN_LENGTH }).map((_, i) => (
                  <div
                    key={i}
                    className="w-[clamp(1.5rem,4vw,2.5rem)] h-[clamp(1.5rem,4vw,2.5rem)] rounded-full border-2 border-foreground transition-colors"
                    style={{ backgroundColor: i < pin.length ? "var(--foreground)" : "transparent" }}
                  />
                ))}
              </div>
              <div className="min-h-[3.5rem] flex items-center">
                {isPending ? (
                  <Loader2 className="size-7 animate-spin text-muted-foreground" />
                ) : error ? (
                  <p className="rounded-lg tone-danger px-4 py-2 text-[clamp(1rem,2.5vw,1.3rem)] text-black">{error}</p>
                ) : null}
              </div>
            </div>

            <div className="w-full max-w-md flex-shrink-0 pb-[1vh]">
              <div className="grid grid-cols-3 gap-[clamp(0.4rem,1.2vw,0.6rem)]">
                {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((num) => (
                  <Button key={num} variant="outline" className={numpadBtnClass} onClick={() => press(num)} disabled={isPending}>
                    {num}
                  </Button>
                ))}
                <Button variant="ghost" className={`${numpadBtnClass} !text-[clamp(1.1rem,2.8vw,1.6rem)]`} onClick={back} disabled={isPending}>
                  <ChevronLeft className="size-6" />
                  이름
                </Button>
                <Button variant="outline" className={numpadBtnClass} onClick={() => press("0")} disabled={isPending}>
                  0
                </Button>
                <Button
                  variant="ghost"
                  className={`${numpadBtnClass} !text-[clamp(1.1rem,2.8vw,1.6rem)]`}
                  onClick={() => setPin((p) => p.slice(0, -1))}
                  disabled={isPending || pin.length === 0}
                >
                  지우기
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
