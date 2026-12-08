"use client";

import { useState, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Pager } from "@/components/ui/pager";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Loader2, Search, X, BookMarked, Users, BookCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { getRentalsByPeriod } from "@/app/actions/rentals";

type Row = Awaited<ReturnType<typeof getRentalsByPeriod>>["rows"][number];
type Status = "all" | "active" | "returned";

const PAGE_SIZE = 20;

function todayKST(): string {
  return new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Seoul" })).toISOString().slice(0, 10);
}

// n개월 전 날짜 (YYYY-MM-DD, KST)
function monthsAgoKST(months: number): string {
  const d = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Seoul" }));
  d.setMonth(d.getMonth() - months);
  return d.toISOString().slice(0, 10);
}

function fmt(dateStr: string | null): string {
  if (!dateStr) return "-";
  return new Date(dateStr).toLocaleDateString("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "2-digit",
    month: "short",
    day: "numeric",
  });
}

export default function RentalsByPeriodPage() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [activeCount, setActiveCount] = useState(0);
  const [returnedCount, setReturnedCount] = useState(0);
  const [uniqueUsers, setUniqueUsers] = useState(0);
  const [page, setPage] = useState(1);
  const [loaded, setLoaded] = useState(false);
  const [isLoading, startTransition] = useTransition();

  // 기본: 최근 3개월
  const [startDate, setStartDate] = useState(monthsAgoKST(3));
  const [endDate, setEndDate] = useState(todayKST());
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<Status>("all");

  function load(
    p = 1,
    opts?: { start?: string; end?: string; q?: string; st?: Status }
  ) {
    startTransition(async () => {
      const result = await getRentalsByPeriod({
        startDate: (opts?.start ?? startDate) || undefined,
        endDate: (opts?.end ?? endDate) || undefined,
        query: (opts?.q ?? query) || undefined,
        status: opts?.st ?? status,
        page: p,
        pageSize: PAGE_SIZE,
      });
      setRows(result.rows);
      setTotalCount(result.totalCount);
      setTotalPages(Math.max(1, result.totalPages));
      setActiveCount(result.activeCount);
      setReturnedCount(result.returnedCount);
      setUniqueUsers(result.uniqueUsers);
      setPage(result.page);
      setLoaded(true);
    });
  }

  useEffect(() => {
    load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function applyStatus(st: Status) {
    setStatus(st);
    load(1, { st });
  }

  function setPreset(months: number) {
    const s = monthsAgoKST(months);
    const e = todayKST();
    setStartDate(s);
    setEndDate(e);
    load(1, { start: s, end: e });
  }

  const statusTabs: { key: Status; label: string; count?: number }[] = [
    { key: "all", label: "전체", count: activeCount + returnedCount },
    { key: "active", label: "대여중", count: activeCount },
    { key: "returned", label: "반납완료", count: returnedCount },
  ];

  const guestBadge = (
    <Badge variant="warning" className="px-1.5 py-0 text-[0.65rem]">게스트</Badge>
  );
  const statusBadge = (r: Row) =>
    r.returned_at ? (
      <Badge variant="success" className="shrink-0">반납완료</Badge>
    ) : (
      <Badge variant="info" className="shrink-0">대여중</Badge>
    );

  return (
    <div>
      <div className="page-head">
        <h1 className="page-title">기간별 대여 도서</h1>
      </div>

      <div className="space-y-5">
        {/* 기간 고르기 + 검색 */}
        <div className="panel space-y-3 p-4">
          <div className="grid grid-cols-2 items-end gap-x-3 gap-y-2 sm:flex sm:flex-wrap">
            <div className="min-w-0">
              <label className="field-label text-xs!">대출일 시작</label>
              <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full sm:w-44" />
            </div>
            <div className="min-w-0">
              <label className="field-label text-xs!">대출일 종료</label>
              <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-full sm:w-44" />
            </div>
            <Button className="col-span-2 sm:col-span-1" onClick={() => load(1)}>조회</Button>
            <div className="col-span-2 flex flex-wrap gap-2 sm:w-full lg:ml-auto lg:w-auto">
              <button className="chip shrink-0" onClick={() => setPreset(1)}>최근 1개월</button>
              <button className="chip shrink-0" onClick={() => setPreset(3)}>최근 3개월</button>
              <button className="chip shrink-0" onClick={() => setPreset(6)}>최근 6개월</button>
              <button className="chip shrink-0" onClick={() => setPreset(12)}>최근 1년</button>
            </div>
          </div>
          <div className="relative">
            <Search className="absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="도서명 / 바코드 / 대여자 이름 / 동호수 검색"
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
        </div>

        {/* 요약 통계 */}
        <div className="sheet grid grid-cols-3 divide-x divide-hairline py-4">
          <div className="px-3 md:px-6">
            <p className="flex items-center gap-1.5 text-xs font-semibold md:text-sm">
              <BookMarked className="hidden size-4 sm:block" />
              대여 권수
            </p>
            <p className="num mt-2 text-3xl md:text-4xl">{loaded ? activeCount + returnedCount : "-"}</p>
          </div>
          <div className="px-3 md:px-6">
            <p className="flex items-center gap-1.5 text-xs font-semibold md:text-sm">
              <Users className="hidden size-4 sm:block" />
              이용자 수
            </p>
            <p className="num mt-2 text-3xl md:text-4xl">{loaded ? uniqueUsers : "-"}</p>
          </div>
          <div className="px-3 md:px-6">
            <p className="flex items-center gap-1.5 text-xs font-semibold md:text-sm">
              <BookCheck className="hidden size-4 sm:block" />
              반납 권수
            </p>
            <p className="num mt-2 text-3xl md:text-4xl">{loaded ? returnedCount : "-"}</p>
          </div>
        </div>

        <section className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b border-line pb-2.5">
            <h2 className="text-lg font-extrabold tracking-[-0.035em]">
              대여 내역
              {loaded && (
                <span className="ml-1.5 text-sm font-normal tracking-normal text-muted-foreground">
                  ({totalCount}건)
                </span>
              )}
            </h2>
            {/* 상태 탭 */}
            <div className="flex gap-2 overflow-x-auto">
              {statusTabs.map((t) => (
                <button
                  key={t.key}
                  className={cn("chip shrink-0", status === t.key && "chip-on")}
                  onClick={() => applyStatus(t.key)}
                >
                  {t.label}
                  {loaded && <span className="tabular-nums opacity-80">{t.count}</span>}
                </button>
              ))}
            </div>
          </div>

          {isLoading && !loaded ? (
            <div className="flex justify-center py-8">
              <Loader2 className="size-6 animate-spin text-muted-foreground" />
            </div>
          ) : rows.length === 0 ? (
            <div className="empty">
              <p>해당 기간에 대여된 도서가 없습니다.</p>
            </div>
          ) : (
            <>
              {/* Desktop */}
              <div className="sheet hidden px-4 py-1 md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>도서명</TableHead>
                      <TableHead>대여자</TableHead>
                      <TableHead>대출일</TableHead>
                      <TableHead>반납예정</TableHead>
                      <TableHead>반납일</TableHead>
                      <TableHead className="text-right">상태</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((r) => (
                      <TableRow
                        key={r.id}
                        className="cursor-pointer"
                        onClick={() => router.push(`/admin/books/${r.book_id}`)}
                      >
                        <TableCell className="max-w-[340px]">
                          <div className="truncate font-semibold">{r.book_title}</div>
                          <div className="font-mono text-xs text-muted-foreground">{r.book_barcode}</div>
                        </TableCell>
                        <TableCell>
                          <span className="inline-flex items-center gap-1.5">
                            {r.borrower_name}
                            {r.is_guest && guestBadge}
                          </span>
                          <div className="text-xs text-muted-foreground">{r.borrower_dong_ho}</div>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground tabular-nums">{fmt(r.rented_at)}</TableCell>
                        <TableCell className="text-sm text-muted-foreground tabular-nums">{fmt(r.due_date)}</TableCell>
                        <TableCell className="text-sm text-muted-foreground tabular-nums">{fmt(r.returned_at)}</TableCell>
                        <TableCell className="text-right">{statusBadge(r)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile */}
              <div className="sheet px-4 md:hidden">
                {rows.map((r) => (
                  <div
                    key={r.id}
                    className="cursor-pointer space-y-1.5 border-b border-hairline py-3.5 last:border-0"
                    onClick={() => router.push(`/admin/books/${r.book_id}`)}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{r.book_title}</p>
                        <p className="font-mono text-xs text-muted-foreground">{r.book_barcode}</p>
                      </div>
                      {statusBadge(r)}
                    </div>
                    <div className="space-y-0.5 text-sm text-muted-foreground">
                      <p className="flex items-center gap-1.5">
                        <span className="truncate">{r.borrower_name} · {r.borrower_dong_ho}</span>
                        {r.is_guest && guestBadge}
                      </p>
                      <p>대출 {fmt(r.rented_at)} · 예정 {fmt(r.due_date)}{r.returned_at ? ` · 반납 ${fmt(r.returned_at)}` : ""}</p>
                    </div>
                  </div>
                ))}
              </div>

              {/* 페이지네이션 */}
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
        </section>
      </div>
    </div>
  );
}
