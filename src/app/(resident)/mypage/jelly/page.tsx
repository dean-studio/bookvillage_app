"use client";

import { useRouter } from "next/navigation";
import { Candy } from "lucide-react";
import { getMyJelly, getMyJellyHistory } from "@/app/actions/jelly";
import { useQuery } from "@tanstack/react-query";
import { SubHeader } from "../../_parts/ui";

type JellyHistoryItem = {
  id: string;
  amount: number;
  reason: string;
  description: string | null;
  book_title: string | null;
  created_at: string;
};

function jellyReasonLabel(reason: string): string {
  switch (reason) {
    case "checkout": return "도서 대출";
    case "checkout_cancel": return "대여 취소";
    case "return": return "도서 반납";
    case "report": return "독서록 작성";
    case "quiz": return "퀴즈 정답";
    case "admin_give": return "관리자 지급";
    case "admin_deduct": return "관리자 차감";
    default: return reason;
  }
}

async function fetchJellyData() {
  const [jelly, hist] = await Promise.all([getMyJelly(), getMyJellyHistory()]);
  return {
    balance: jelly.balance,
    totalEarned: jelly.total_earned,
    history: hist as JellyHistoryItem[],
  };
}

export default function MyJellyPage() {
  const router = useRouter();

  const { data, isLoading } = useQuery({
    queryKey: ["myJelly"],
    queryFn: fetchJellyData,
  });

  const balance = data?.balance ?? 0;
  const totalEarned = data?.totalEarned ?? 0;
  const history = data?.history ?? [];

  if (isLoading) {
    return (
      <div className="flex flex-1 flex-col overflow-hidden">
        <SubHeader title="내 젤리" onBack={() => router.back()} />
        <main className="flex-1 animate-pulse space-y-[1.5vh] overflow-y-auto px-[clamp(1rem,3vw,2rem)] py-[1.5vh]">
          <div className="h-[clamp(7rem,16vh,9rem)] rounded-[14px] bg-secondary" />
          <div className="h-16 rounded-[14px] bg-secondary" />
          {[...Array(3)].map((_, i) => (
            <div key={i} className="flex items-center justify-between border-b border-hairline py-3">
              <div className="flex-1 space-y-2">
                <div className="h-5 w-24 rounded bg-secondary" />
                <div className="h-3 w-32 rounded bg-secondary" />
              </div>
              <div className="h-6 w-10 rounded bg-secondary" />
            </div>
          ))}
        </main>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <SubHeader title="내 젤리" onBack={() => router.back()} />

      <main className="flex-1 space-y-[clamp(1rem,2vh,1.5rem)] overflow-y-auto px-[clamp(1rem,3vw,2rem)] py-[1.5vh]">
        {/* 보유 젤리: 이 화면의 주인공 */}
        <div className="rounded-[14px] border-[1.5px] border-line bg-brand-soft p-[clamp(1.1rem,2.5vw,1.75rem)] text-black">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[clamp(1rem,2.1vw,1.2rem)] font-semibold">보유 젤리</p>
              <p className="num mt-2 text-[clamp(3rem,8vw,4.5rem)]">
                {balance.toLocaleString()}
              </p>
            </div>
            <span className="flex size-[clamp(4rem,10vw,5.5rem)] shrink-0 items-center justify-center rounded-full border-[1.5px] border-line bg-card text-foreground">
              <Candy className="size-[clamp(2.2rem,5.5vw,3rem)]" strokeWidth={1.75} />
            </span>
          </div>
          <p className="mt-3 border-t border-black/20 pt-2 text-[clamp(0.9rem,1.8vw,1.05rem)]">
            총 획득: {totalEarned.toLocaleString()} 젤리
          </p>
        </div>

        <div className="panel p-[clamp(0.9rem,1.8vw,1.2rem)]">
          <p className="mb-1.5 text-[clamp(1rem,2.1vw,1.15rem)] font-bold">젤리 획득 방법</p>
          <div className="space-y-1.5 text-[clamp(0.9rem,1.8vw,1.05rem)] text-muted-foreground">
            <p>도서 대출 +5 / 반납 +5 / 독서록 작성 +10 / 퀴즈 정답 +3</p>
          </div>
        </div>

        <section>
          <p className="section-title text-[clamp(1.1rem,2.4vw,1.4rem)]">이력</p>
          {history.length === 0 ? (
            <p className="py-12 text-center text-[clamp(1rem,2.2vw,1.3rem)] text-muted-foreground">
              젤리 이력이 없습니다
            </p>
          ) : (
            <ul>
              {history.map((h) => (
                <li key={h.id} className="flex items-center justify-between gap-3 border-b border-hairline py-[clamp(0.75rem,1.6vh,1.1rem)]">
                  <div className="min-w-0">
                    <p className="text-[clamp(1.05rem,2.3vw,1.3rem)] font-bold">
                      {jellyReasonLabel(h.reason)}
                    </p>
                    {h.book_title && (
                      <p className="truncate text-[clamp(0.9rem,1.9vw,1.05rem)] text-muted-foreground">{h.book_title}</p>
                    )}
                    {h.description && (
                      <p className="truncate text-[clamp(0.9rem,1.9vw,1.05rem)] text-muted-foreground">{h.description}</p>
                    )}
                    <p className="mt-0.5 text-[clamp(0.85rem,1.7vw,0.95rem)] text-muted-foreground">
                      {new Date(h.created_at).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "short", day: "numeric", hour: "numeric", minute: "numeric" })}
                    </p>
                  </div>
                  <span className={`num ml-1 shrink-0 text-[clamp(1.5rem,3.4vw,2rem)] ${h.amount > 0 ? "text-foreground" : "text-ink-danger"}`}>
                    {h.amount > 0 ? "+" : ""}{h.amount}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
