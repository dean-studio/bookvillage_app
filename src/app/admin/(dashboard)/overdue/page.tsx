"use client";

import { useState, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AlertTriangle, Loader2, Send } from "lucide-react";
import { getOverdueList } from "@/app/actions/stats";
import { sendOverdueNotification } from "@/app/actions/rentals";

type OverdueItem = {
  id: string;
  user_id: string;
  book_id: string;
  book: { title: string; barcode: string };
  user: { name: string; dong_ho: string; phone_number: string };
  is_guest: boolean;
  rented_at: string;
  due_date: string;
  overdue_days: number;
  notified_7day: boolean;
  notified_30day: boolean;
};

// 대출일: DB 시각 문자열을 날짜만(한국 시간) 보이게. 날짜로 읽히지 않으면 원래 값 그대로
function rentedDate(v: string): string {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" });
}

export default function OverduePage() {
  const router = useRouter();
  const [items, setItems] = useState<OverdueItem[]>([]);
  const [isLoading, startTransition] = useTransition();
  const [sendingId, setSendingId] = useState<string | null>(null);

  function fetchData() {
    startTransition(async () => {
      const data = await getOverdueList();
      setItems(data as OverdueItem[]);
    });
  }

  useEffect(() => {
    fetchData();
  }, []);

  async function handleSendNotification(rentalId: string, type: '7day' | '30day') {
    setSendingId(`${rentalId}-${type}`);
    const result = await sendOverdueNotification(rentalId, type);
    setSendingId(null);
    if (result.success) {
      fetchData();
    } else {
      alert(result.error);
    }
  }

  const oldest = items.reduce((max, item) => Math.max(max, item.overdue_days), 0);

  // 알림 보내기 (7일·30일) — 표와 휴대폰 목록이 같이 쓴다
  const notifyButtons = (item: OverdueItem, long: boolean) => (
    <>
      {item.notified_7day ? (
        <Badge variant="success" className="text-[10px]">{long ? "7일 알림 ✓" : "7일 ✓"}</Badge>
      ) : item.overdue_days >= 7 ? (
        <Button
          size="sm"
          variant="outline"
          className="px-3!"
          disabled={sendingId === `${item.id}-7day`}
          onClick={() => handleSendNotification(item.id, '7day')}
        >
          {sendingId === `${item.id}-7day` ? <Loader2 className="size-3 animate-spin" /> : <><Send className="mr-1 size-3" />{long ? "7일 알림" : "7일"}</>}
        </Button>
      ) : null}
      {item.notified_30day ? (
        <Badge variant="success" className="text-[10px]">{long ? "30일 알림 ✓" : "30일 ✓"}</Badge>
      ) : item.overdue_days >= 30 ? (
        <Button
          size="sm"
          variant="outline"
          className="px-3!"
          disabled={sendingId === `${item.id}-30day`}
          onClick={() => handleSendNotification(item.id, '30day')}
        >
          {sendingId === `${item.id}-30day` ? <Loader2 className="size-3 animate-spin" /> : <><Send className="mr-1 size-3" />{long ? "30일 알림" : "30일"}</>}
        </Button>
      ) : null}
    </>
  );

  return (
    <div>
      <div className="page-head">
        <div className="flex items-center gap-3">
          <h1 className="page-title">연체 내역</h1>
          {items.length > 0 && (
            <Badge variant="destructive">{items.length}건</Badge>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : items.length === 0 ? (
        <div className="empty">
          <p>연체 도서가 없습니다</p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* 요약: 몇 건, 가장 오래된 연체 */}
          <div className="tone-danger flex flex-wrap items-center gap-x-8 gap-y-2 rounded-[14px] px-5 py-4">
            <AlertTriangle className="size-7 shrink-0" strokeWidth={1.75} />
            <p className="flex items-baseline gap-2 font-bold">
              연체 도서 목록
              <span className="num text-3xl">{items.length}</span>건
            </p>
            <p className="flex items-baseline gap-2 font-bold">
              가장 오래된 연체
              <span className="num text-3xl">{oldest}</span>일
            </p>
          </div>

          {/* Desktop */}
          <div className="sheet hidden px-4 py-1 md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>도서</TableHead>
                  <TableHead>대출자</TableHead>
                  <TableHead>연락처</TableHead>
                  <TableHead>대출일</TableHead>
                  <TableHead>반납 예정일</TableHead>
                  <TableHead>연체일수</TableHead>
                  <TableHead>알림</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => (
                  <TableRow key={item.id} className={item.overdue_days >= 30 ? "bg-pastel-pink/25" : undefined}>
                    <TableCell
                      className="max-w-[260px] cursor-pointer"
                      onClick={() => router.push(`/admin/books/${item.book_id}`)}
                    >
                      <div className="truncate font-semibold hover:underline">{item.book.title}</div>
                      <div className="font-mono text-xs text-muted-foreground">{item.book.barcode}</div>
                    </TableCell>
                    <TableCell
                      className="cursor-pointer"
                      onClick={() => router.push(`/admin/residents/${item.user_id}`)}
                    >
                      <span className="inline-flex items-center gap-1.5 font-semibold hover:underline">
                        {item.user.name}
                        {item.is_guest && (
                          <Badge variant="warning" className="px-1.5 py-0 text-[0.65rem]">게스트</Badge>
                        )}
                      </span>
                      <div className="text-xs text-muted-foreground">{item.user.dong_ho}</div>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground tabular-nums">
                      {item.user.phone_number}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground tabular-nums">
                      {rentedDate(item.rented_at)}
                    </TableCell>
                    <TableCell className="text-xs font-semibold text-ink-danger tabular-nums">
                      {item.due_date}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={item.overdue_days >= 30 ? "destructive" : "warning"}
                      >
                        {item.overdue_days}일
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        {notifyButtons(item, false)}
                        {!item.notified_7day && !item.notified_30day && item.overdue_days < 7 && (
                          <span className="text-xs text-muted-foreground">-</span>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Mobile */}
          <div className="sheet px-4 md:hidden">
            {items.map((item) => (
              <div key={item.id} className="space-y-2 border-b border-hairline py-3.5 last:border-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{item.book.title}</p>
                    <p className="font-mono text-xs text-muted-foreground">{item.book.barcode}</p>
                  </div>
                  <Badge
                    variant={item.overdue_days >= 30 ? "destructive" : "warning"}
                    className="shrink-0"
                  >
                    {item.overdue_days}일 연체
                  </Badge>
                </div>
                <div className="space-y-0.5 text-sm text-muted-foreground">
                  <p>대출자: <span className="cursor-pointer font-semibold text-foreground underline underline-offset-4" onClick={() => router.push(`/admin/residents/${item.user_id}`)}>{item.user.name}</span> ({item.user.dong_ho}){item.is_guest && <Badge variant="warning" className="ml-1 px-1 py-0 text-[0.6rem]">게스트</Badge>}</p>
                  <p>연락처: {item.user.phone_number}</p>
                  <p>반납 예정: <span className="font-semibold text-ink-danger">{item.due_date}</span></p>
                </div>
                <div className="flex flex-wrap gap-2 pt-1 empty:hidden">
                  {notifyButtons(item, true)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
