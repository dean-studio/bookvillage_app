"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Megaphone } from "lucide-react";
import { getNotices, markNoticesRead, type Notice } from "@/app/actions/notices";
import { useQuery } from "@tanstack/react-query";
import { SubHeader } from "../../_parts/ui";

async function fetchNotices() {
  const notices = await getNotices();
  markNoticesRead().catch(() => {}); // 진입 시 읽음 처리
  return notices;
}

export default function MyNoticesPage() {
  const router = useRouter();
  const [openId, setOpenId] = useState<string | null>(null);

  // ?id=xxx 로 진입하면 해당 공지 자동 펼침
  useEffect(() => {
    if (typeof window !== "undefined") {
      const id = new URLSearchParams(window.location.search).get("id");
      if (id) setOpenId(id);
    }
  }, []);

  const { data: notices = [], isLoading } = useQuery<Notice[]>({
    queryKey: ["notices"],
    queryFn: fetchNotices,
  });

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <SubHeader title="공지사항" onBack={() => router.back()} />

      <main className="flex-1 space-y-[1.2vh] overflow-y-auto px-[clamp(1rem,3vw,2rem)] py-[1.5vh]">
        {isLoading ? (
          <div className="animate-pulse space-y-[1.2vh]">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="rounded-[14px] border border-panel-border p-[clamp(1rem,2vw,1.5rem)]">
                <div className="mb-2 h-5 w-2/3 rounded bg-secondary" />
                <div className="h-4 w-1/3 rounded bg-secondary" />
              </div>
            ))}
          </div>
        ) : notices.length === 0 ? (
          <div className="empty mt-[2vh] py-[7vh]">
            <Megaphone className="size-10" strokeWidth={1.5} />
            <p className="text-[clamp(1.05rem,2.5vw,1.3rem)] font-semibold text-foreground">등록된 공지사항이 없습니다</p>
          </div>
        ) : (
          notices.map((n) => {
            const isOpen = openId === n.id;
            return (
              <div key={n.id} className="sheet overflow-hidden">
                <button
                  onClick={() => setOpenId(isOpen ? null : n.id)}
                  aria-expanded={isOpen}
                  className={`flex w-full items-center gap-3 px-[clamp(1rem,2.5vw,1.5rem)] py-[clamp(0.9rem,2vh,1.3rem)] text-left transition-colors active:bg-accent ${isOpen ? "bg-secondary" : ""}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-[clamp(1.1rem,2.6vw,1.4rem)] font-bold leading-snug tracking-[-0.02em]">{n.title}</span>
                    <span className="mt-0.5 block text-[clamp(0.9rem,1.8vw,1.05rem)] text-muted-foreground">
                      {new Date(n.created_at).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })}
                    </span>
                  </span>
                  <ChevronDown className={`size-6 shrink-0 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                </button>
                {isOpen && (
                  <div className="space-y-3 border-t border-line px-[clamp(1rem,2.5vw,1.5rem)] py-[clamp(1rem,2.5vw,1.5rem)]">
                    {n.image_url && (
                      <img src={n.image_url} alt="" className="w-full rounded-lg border border-line bg-secondary object-contain" />
                    )}
                    {n.content && (
                      <p className="whitespace-pre-wrap text-[clamp(1.05rem,2.3vw,1.25rem)] leading-relaxed">
                        {n.content}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </main>
    </div>
  );
}
