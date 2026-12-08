"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  BookOpen,
  AlertTriangle,
  X,
  Loader2,
} from "lucide-react";
import { getMyRentals, cancelMyRental } from "@/app/actions/rentals";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BookCover, SubHeader } from "../../_parts/ui";
import { SangsikQuizChip, SangsikQuizLink, useSangsikQuizMap } from "@/components/sangsik-quiz";

// 표지 크기 (대여중·반납완료·독서록 목록 공통 비율)
const COVER = "h-[clamp(5.7rem,13vw,8rem)] w-[clamp(4rem,9vw,5.6rem)]";

type ActiveRental = {
  id: string;
  book: { id: string; title: string; author: string; cover_image: string | null };
  rented_at: string;
  due_date: string;
  is_overdue: boolean;
  remaining_days: number;
};

function formatShortDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("ko-KR", { month: "short", day: "numeric", timeZone: "Asia/Seoul" });
}

function kstDateStr(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" });
}

// 대여 당일이면 취소 가능
function isCancelable(rentedAt: string): boolean {
  return kstDateStr(rentedAt) === new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" });
}

export default function MyRentalsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [confirmTarget, setConfirmTarget] = useState<ActiveRental | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [isPending, startTransition] = useTransition();

  const { data: rentals = [], isLoading } = useQuery({
    queryKey: ["myRentals"],
    queryFn: async () => {
      const data = await getMyRentals();
      return data.active_rentals as ActiveRental[];
    },
  });

  const overdueCount = rentals.filter((r) => r.is_overdue).length;
  // 상식이 독서퀴즈가 있는 책 (켜진 사이트·키오스크 아닐 때만 조회, 아니면 빈 표)
  const { quizMap, siteTag } = useSangsikQuizMap(rentals.map((r) => r.book.id));

  const handleCancel = () => {
    if (!confirmTarget) return;
    setErrorMsg("");
    startTransition(async () => {
      const res = await cancelMyRental(confirmTarget.id);
      if (res.success) {
        setConfirmTarget(null);
        await queryClient.invalidateQueries({ queryKey: ["myRentals"] });
        await queryClient.invalidateQueries({ queryKey: ["mypage"] });
      } else {
        setErrorMsg(res.error ?? "대여 취소에 실패했습니다.");
      }
    });
  };

  if (isLoading) {
    return (
      <div className="flex flex-1 flex-col overflow-hidden">
        <SubHeader title="대여중 도서" onBack={() => router.back()} />
        <main className="flex-1 animate-pulse space-y-[1.2vh] overflow-y-auto px-[clamp(1rem,3vw,2rem)] py-[1.5vh]">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="rounded-[14px] border border-panel-border p-[clamp(0.9rem,2vw,1.25rem)]">
              <div className="flex gap-[clamp(0.8rem,2vw,1.2rem)]">
                <div className={`${COVER} shrink-0 rounded-md bg-secondary`} />
                <div className="flex-1 space-y-2">
                  <div className="h-5 w-3/4 rounded bg-secondary" />
                  <div className="h-4 w-1/2 rounded bg-secondary" />
                  <div className="h-3 w-1/3 rounded bg-secondary" />
                  <div className="h-6 w-16 rounded-full bg-secondary" />
                </div>
              </div>
            </div>
          ))}
        </main>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <SubHeader title="대여중 도서" onBack={() => router.back()}>
        <Badge variant="secondary" className="ml-2 h-auto px-2.5 py-0.5 text-[clamp(0.9rem,1.8vw,1.05rem)]">
          {rentals.length}권
        </Badge>
      </SubHeader>

      <main className="flex-1 space-y-[1.2vh] overflow-y-auto px-[clamp(1rem,3vw,2rem)] py-[1.5vh]">
        {rentals.length === 0 ? (
          <div className="empty mt-[2vh] py-[7vh]">
            <BookOpen className="size-10" strokeWidth={1.5} />
            <p className="text-[clamp(1.1rem,2.5vw,1.4rem)] font-semibold text-foreground">
              대출 중인 도서가 없습니다
            </p>
          </div>
        ) : (
          <>
            {overdueCount > 0 && (
              <div className="tone-danger flex items-center gap-3 rounded-[14px] border-[1.5px] px-4 py-3">
                <AlertTriangle className="size-[clamp(1.4rem,3vw,1.75rem)] shrink-0" />
                <p className="text-[clamp(1.05rem,2.2vw,1.25rem)] font-bold">
                  연체 도서 {overdueCount}권이 있습니다. 빠른 반납 부탁드립니다.
                </p>
              </div>
            )}
            {rentals.map((rental) => (
              <div
                key={rental.id}
                className="sheet cursor-pointer overflow-hidden transition-transform active:scale-[0.99]"
                onClick={() => router.push(`/books/${rental.book.id}`)}
              >
                <div className="flex gap-[clamp(0.8rem,2vw,1.2rem)] p-[clamp(0.9rem,2vw,1.25rem)]">
                  <BookCover src={rental.book.cover_image} alt={rental.book.title} className={COVER} />
                  <div className="flex min-w-0 flex-1 flex-col gap-[0.4vh]">
                    <p className="line-clamp-2 text-[clamp(1.1rem,2.4vw,1.4rem)] font-bold leading-snug tracking-[-0.02em]">{rental.book.title}</p>
                    <p className="truncate text-[clamp(0.95rem,2vw,1.15rem)] text-muted-foreground">{rental.book.author}</p>
                    {quizMap[rental.book.id] && (
                      <SangsikQuizChip className="px-2.5 py-0.5 text-[clamp(0.85rem,1.7vw,1rem)]" />
                    )}
                    <p className="mt-auto text-[clamp(0.9rem,1.8vw,1rem)] text-muted-foreground">
                      대출일: {formatShortDate(rental.rented_at)}
                    </p>
                  </div>
                </div>
                {/* 반납일: 이 화면에서 가장 중요한 정보라 따로 한 줄 */}
                <div
                  className={`flex items-center justify-between gap-2 border-t border-line px-[clamp(0.9rem,2vw,1.25rem)] py-[clamp(0.6rem,1.3vh,0.9rem)] ${
                    rental.is_overdue ? "bg-pastel-pink text-black" : rental.remaining_days <= 3 ? "bg-pastel-yellow text-black" : "bg-secondary"
                  }`}
                >
                  <span className="text-[clamp(1.1rem,2.5vw,1.4rem)] font-extrabold tracking-[-0.02em]">
                    {formatShortDate(rental.due_date)} 까지
                  </span>
                  <Badge variant="secondary" className="h-auto px-3 py-0.5 text-[clamp(0.95rem,2vw,1.15rem)] font-bold">
                    {rental.is_overdue ? (
                      <><AlertTriangle className="mr-1 size-3" />{Math.abs(rental.remaining_days)}일 연체</>
                    ) : rental.remaining_days === 0 ? "오늘 반납" : `D-${rental.remaining_days}`}
                  </Badge>
                </div>
                {/* 상식이 독서퀴즈 (새 탭) */}
                {quizMap[rental.book.id] && (
                  <div className="border-t border-hairline p-[clamp(0.6rem,1.4vw,0.9rem)]">
                    <SangsikQuizLink
                      isbn={quizMap[rental.book.id].isbn}
                      siteTag={siteTag}
                      className="h-[clamp(2.9rem,5.5vh,3.5rem)] w-full text-[clamp(1rem,2.1vw,1.2rem)] font-semibold"
                    />
                  </div>
                )}
                {/* 대여 당일이면 취소 버튼 */}
                {isCancelable(rental.rented_at) && (
                  <div className="border-t border-hairline p-[clamp(0.6rem,1.4vw,0.9rem)]">
                    <Button
                      variant="destructive"
                      onClick={(e) => { e.stopPropagation(); setErrorMsg(""); setConfirmTarget(rental); }}
                      className="h-[clamp(2.9rem,5.5vh,3.5rem)] w-full text-[clamp(1rem,2.1vw,1.2rem)] font-semibold"
                    >
                      <X className="size-[clamp(1rem,2.2vw,1.3rem)]" />
                      대여 취소
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </>
        )}
      </main>

      {/* 대여 취소 확인 다이얼로그 */}
      {confirmTarget && (
        <div
          className="fixed inset-0 z-[160] flex items-end justify-center bg-black/45 p-4 sm:items-center"
          onClick={(e) => { if (e.target === e.currentTarget && !isPending) setConfirmTarget(null); }}
        >
          <div className="sheet w-full max-w-md space-y-[clamp(0.8rem,2vh,1.2rem)] rounded-2xl p-[clamp(1.2rem,4vw,2rem)]">
            <div className="flex items-start gap-3">
              <div className="flex size-12 shrink-0 items-center justify-center rounded-full border border-line bg-pastel-pink text-black">
                <AlertTriangle className="size-6" />
              </div>
              <div className="min-w-0">
                <h2 className="text-[clamp(1.25rem,3vw,1.6rem)] font-extrabold tracking-[-0.03em]">대여를 취소할까요?</h2>
                <p className="mt-1 line-clamp-2 text-[clamp(1rem,2.1vw,1.2rem)] font-semibold">
                  「{confirmTarget.book.title}」
                </p>
              </div>
            </div>
            <p className="text-[clamp(0.95rem,2vw,1.1rem)] leading-relaxed text-muted-foreground">
              대여 기록이 삭제되고 대출 시 받은 젤리는 회수됩니다. 이 작업은 되돌릴 수 없습니다.
            </p>
            {errorMsg && (
              <p className="tone-danger rounded-lg px-3 py-2 text-[clamp(0.95rem,2vw,1.1rem)] font-bold">{errorMsg}</p>
            )}
            <div className="flex gap-2 pt-1">
              <Button
                variant="outline"
                className="h-[clamp(3.25rem,6.5vh,3.8rem)] flex-1 text-[clamp(1.05rem,2.2vw,1.3rem)] font-semibold"
                disabled={isPending}
                onClick={() => setConfirmTarget(null)}
              >
                닫기
              </Button>
              <Button
                variant="destructive"
                className="h-[clamp(3.25rem,6.5vh,3.8rem)] flex-1 text-[clamp(1.05rem,2.2vw,1.3rem)] font-bold"
                disabled={isPending}
                onClick={handleCancel}
              >
                {isPending ? <Loader2 className="size-5 animate-spin" /> : "대여 취소"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
