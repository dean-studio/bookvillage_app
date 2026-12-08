"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import {
  AlertTriangle,
  Bell,
  Candy,
} from "lucide-react";
import { getMyRentals, getMyNotifications, markNotificationsRead } from "@/app/actions/rentals";
import { useQuery } from "@tanstack/react-query";
import { SubHeader } from "../../_parts/ui";

type NotificationItem = {
  id: string;
  book_title: string;
  due_date: string;
  status: "upcoming" | "due_today" | "overdue";
  days: number;
};

type PastRental = {
  id: string;
  book: { id: string; title: string; author: string; cover_image: string | null };
  has_report: boolean;
};

async function fetchNotificationsData() {
  const [notifResult, rentals] = await Promise.all([
    getMyNotifications(),
    getMyRentals(),
  ]);
  if (notifResult.unread_count > 0) {
    markNotificationsRead().catch(() => {});
  }
  return {
    notifications: notifResult.notifications as NotificationItem[],
    unreportedBooks: (rentals.past_rentals as PastRental[]).filter((r) => !r.has_report),
  };
}

export default function MyNotificationsPage() {
  const router = useRouter();

  const { data, isLoading } = useQuery({
    queryKey: ["myNotifications"],
    queryFn: fetchNotificationsData,
  });

  const notifications = data?.notifications ?? [];
  const unreportedBooks = data?.unreportedBooks ?? [];

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <SubHeader title="알림" onBack={() => router.back()} />

      <main className="flex-1 space-y-[1.2vh] overflow-y-auto px-[clamp(1rem,3vw,2rem)] py-[1.5vh]">
        {isLoading ? (
          <div className="animate-pulse space-y-[1.2vh]">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="rounded-[14px] border border-panel-border p-[clamp(0.9rem,2vw,1.25rem)]">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 space-y-2">
                    <div className="h-5 w-3/4 rounded bg-secondary" />
                    <div className="h-4 w-1/2 rounded bg-secondary" />
                  </div>
                  <div className="h-6 w-16 rounded-full bg-secondary" />
                </div>
              </div>
            ))}
          </div>
        ) : notifications.length === 0 && unreportedBooks.length === 0 ? (
          <div className="empty mt-[2vh] py-[7vh]">
            <Bell className="size-10" strokeWidth={1.5} />
            <p className="text-[clamp(1.1rem,2.5vw,1.4rem)] font-semibold text-foreground">
              알림이 없습니다
            </p>
          </div>
        ) : (
          <>
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`sheet p-[clamp(0.9rem,2vw,1.25rem)] ${
                  n.status === "overdue"
                    ? "bg-pastel-pink/30"
                    : n.status === "due_today"
                      ? "bg-pastel-yellow/50"
                      : ""
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-[clamp(1.1rem,2.5vw,1.4rem)] font-bold tracking-[-0.02em]">{n.book_title}</p>
                    <p className="mt-1 text-[clamp(1rem,2.1vw,1.2rem)] font-semibold">
                      반납 예정일: {n.due_date}
                    </p>
                  </div>
                  <Badge
                    variant={n.status === "overdue" ? "destructive" : n.status === "due_today" ? "warning" : "secondary"}
                    className="h-auto shrink-0 px-3 py-1 text-[clamp(0.9rem,1.8vw,1.1rem)] font-bold"
                  >
                    {n.status === "overdue" ? (
                      <><AlertTriangle className="mr-1 size-3.5" />{n.days}일 연체</>
                    ) : n.status === "due_today" ? "오늘 반납" : `D-${n.days}`}
                  </Badge>
                </div>
                <p className="mt-2 text-[clamp(0.95rem,1.9vw,1.1rem)] text-muted-foreground">
                  {n.status === "overdue"
                    ? "연체 중입니다. 빠른 반납 부탁드립니다."
                    : n.status === "due_today"
                      ? "오늘이 반납일입니다. 잊지 마세요!"
                      : `반납까지 ${n.days}일 남았습니다.`}
                </p>
              </div>
            ))}

            {unreportedBooks.length > 0 && (
              <>
                {notifications.length > 0 && <div className="my-1 border-t border-line" />}
                {unreportedBooks.map((rental) => (
                  <div
                    key={`report-${rental.id}`}
                    className="flex cursor-pointer items-center justify-between gap-3 rounded-[14px] border border-line bg-brand-soft p-[clamp(0.9rem,2vw,1.25rem)] text-black transition-transform active:scale-[0.99]"
                    onClick={() => router.push("/mypage/returned")}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[clamp(1.05rem,2.3vw,1.3rem)] font-bold tracking-[-0.02em]">{rental.book.title}</p>
                      <p className="mt-1 text-[clamp(0.95rem,1.9vw,1.1rem)]">
                        독서록을 써보세요! 감상을 나누고 젤리도 받아가세요
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1 rounded-full border border-line bg-card px-2.5 py-1 text-foreground">
                      <Candy className="size-[clamp(1rem,1.9vw,1.15rem)]" />
                      <span className="num text-[clamp(1rem,2vw,1.2rem)]">+10</span>
                    </div>
                  </div>
                ))}
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
