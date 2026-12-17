"use client";

import { useState, useEffect, useTransition } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Pager } from "@/components/ui/pager";
import { Input } from "@/components/ui/input";
import {
  Loader2,
  AlertTriangle,
  Search,
  X,
} from "lucide-react";
import { getReturnedRentals } from "@/app/actions/rentals";
import { getPublicSettings } from "@/app/actions/settings";
import { usesReturnBox } from "@/lib/site-mode";

type ReturnedItem = {
  id: string;
  book_title: string;
  book_barcode: string;
  borrower_name: string;
  borrower_dong_ho: string;
  returned_at: string | null;
  due_date: string;
  was_overdue: boolean;
  overdue_days: number;
  returned_by_name: string | null;
  /** 도서반납함 지점: 주민이 태블릿에서 직접 반납 */
  is_self?: boolean;
  /** 빌린 사람 말고 다른 주민(가족·이웃)이 대신 셀프 반납 */
  by_family?: boolean;
};

const PAGE_SIZE = 20;

function formatDate(dateStr: string | null): string {
  if (!dateStr) return "-";
  return new Date(dateStr).toLocaleDateString("ko-KR", {
    timeZone: "Asia/Seoul", month: "short", day: "numeric", hour: "numeric", minute: "numeric",
  });
}
function formatShortDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "short", day: "numeric" });
}

export default function AdminReturnsPage() {
  const [items, setItems] = useState<ReturnedItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [isLoading, startTransition] = useTransition();
  const [loaded, setLoaded] = useState(false);

  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [query, setQuery] = useState("");
  // 도서반납함 지점(self_return_enabled)에서만 '셀프 반납만 보기'
  const [returnBox, setReturnBox] = useState(false);
  const [selfOnly, setSelfOnly] = useState(false);

  function load(p = 1, opts?: { start?: string; end?: string; q?: string; self?: boolean }) {
    startTransition(async () => {
      const result = await getReturnedRentals({
        startDate: (opts?.start ?? startDate) || undefined,
        endDate: (opts?.end ?? endDate) || undefined,
        query: (opts?.q ?? query) || undefined,
        selfOnly: opts?.self ?? selfOnly,
        page: p,
        pageSize: PAGE_SIZE,
      });
      setItems(result.rows as ReturnedItem[]);
      setTotalCount(result.totalCount);
      setTotalPages(Math.max(1, result.totalPages));
      setPage(result.page);
      setLoaded(true);
    });
  }

  useEffect(() => {
    load(1);
    getPublicSettings().then((s) => setReturnBox(usesReturnBox(s)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function resetFilter() {
    setStartDate(""); setEndDate(""); setQuery(""); setSelfOnly(false);
    load(1, { start: "", end: "", q: "", self: false });
  }

  // 셀프 반납이면 처리자 칸에 '셀프' (다른 사람이 대신 했으면 '셀프 · 반납한 사람 이름')
  const processedBy = (item: ReturnedItem) =>
    item.is_self ? (
      <span className="inline-flex items-center gap-1.5">
        <Badge variant="secondary" className="text-xs">셀프</Badge>
        {item.by_family && <span>{item.returned_by_name}</span>}
      </span>
    ) : (
      (item.returned_by_name ?? "-")
    );

  const statusBadge = (item: ReturnedItem) =>
    item.was_overdue ? (
      <Badge variant="destructive" className="shrink-0 text-xs">
        <AlertTriangle className="mr-1 size-3" />
        {item.overdue_days}일 연체
      </Badge>
    ) : (
      <Badge variant="success" className="shrink-0 text-xs">정상</Badge>
    );

  return (
    <div>
      <div className="page-head">
        <div className="flex items-center gap-3">
          <h1 className="page-title">반납 내역</h1>
          {loaded && <Badge variant="secondary">{totalCount}건</Badge>}
        </div>
      </div>

      <div className="space-y-4">
        {/* 찾기: 검색 + 기간 */}
        <div className="panel space-y-3 p-4">
          <div className="relative">
            <Search className="absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="대여자 이름 / 동호수 / 도서명 / 바코드 검색"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") load(1); }}
              className="h-12 pr-11 pl-11"
            />
            {query && (
              <button onClick={() => { setQuery(""); load(1, { q: "" }); }} className="icon-btn absolute top-1/2 right-1 flex size-10 -translate-y-1/2 items-center justify-center rounded-full hover:bg-secondary">
                <X className="size-4 text-muted-foreground" />
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 items-end gap-x-3 gap-y-2 sm:flex sm:flex-wrap">
            <div className="min-w-0">
              <label className="field-label text-xs!">반납일 시작</label>
              <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full sm:w-44" />
            </div>
            <div className="min-w-0">
              <label className="field-label text-xs!">반납일 종료</label>
              <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-full sm:w-44" />
            </div>
            <div className="col-span-2 flex gap-2">
              <Button onClick={() => load(1)}>조회</Button>
              <Button variant="ghost" onClick={resetFilter}>전체 보기</Button>
              {returnBox && (
                <Button
                  variant={selfOnly ? "default" : "outline"}
                  onClick={() => { const next = !selfOnly; setSelfOnly(next); load(1, { self: next }); }}
                >
                  셀프 반납만 보기
                </Button>
              )}
            </div>
          </div>
        </div>

        {isLoading && !loaded ? (
          <div className="flex justify-center py-8"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
        ) : items.length === 0 ? (
          <div className="empty"><p>반납 내역이 없습니다.</p></div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="sheet hidden overflow-x-auto px-4 py-1 md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line">
                    <th className="text-left text-[0.8125rem] font-bold">도서명</th>
                    <th className="w-36 text-left text-[0.8125rem] font-bold">대출자</th>
                    <th className="w-48 text-left text-[0.8125rem] font-bold">반납 일시</th>
                    <th className="w-28 text-left text-[0.8125rem] font-bold">반납기한</th>
                    <th className="w-32 text-left text-[0.8125rem] font-bold">처리자</th>
                    <th className="w-28 text-right text-[0.8125rem] font-bold">상태</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id} className="border-b border-hairline last:border-0 hover:bg-secondary/70">
                      <td className="max-w-[320px]">
                        <div className="truncate font-semibold">{item.book_title}</div>
                        <div className="font-mono text-xs text-muted-foreground">{item.book_barcode}</div>
                      </td>
                      <td>
                        <div>{item.borrower_name}</div>
                        <div className="text-xs text-muted-foreground">{item.borrower_dong_ho}</div>
                      </td>
                      <td className="whitespace-nowrap text-muted-foreground tabular-nums">{formatDate(item.returned_at)}</td>
                      <td className="text-muted-foreground tabular-nums">{formatShortDate(item.due_date)}</td>
                      <td className="whitespace-nowrap text-muted-foreground">{processedBy(item)}</td>
                      <td className="text-right">{statusBadge(item)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile list */}
            <div className="sheet px-4 md:hidden">
              {items.map((item) => (
                <div key={item.id} className="border-b border-hairline py-3 last:border-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{item.book_title}</p>
                      <p className="text-sm text-muted-foreground">{item.borrower_name} ({item.borrower_dong_ho})</p>
                    </div>
                    {statusBadge(item)}
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-sm text-muted-foreground">
                    <span>반납: {formatDate(item.returned_at)}</span>
                    {item.returned_by_name && <span>처리: {processedBy(item)}</span>}
                  </div>
                </div>
              ))}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <Pager
                page={page}
                totalPages={totalPages}
                onPrev={() => load(page - 1)}
                onNext={() => load(page + 1)}
                busy={isLoading} className="pt-2"
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}
