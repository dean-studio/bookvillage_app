"use client";

import { useState, useEffect, useTransition } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Pager } from "@/components/ui/pager";
import { Badge } from "@/components/ui/badge";
import { FileText, Loader2, Search, Star } from "lucide-react";
import { getAllBookReports } from "@/app/actions/book-reports";
import { ReportImages } from "@/components/report-images";

type ReportRow = Awaited<ReturnType<typeof getAllBookReports>>["rows"][number];

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default function AdminReportsPage() {
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const [isLoading, startTransition] = useTransition();

  function fetchData(opts?: { page?: number; q?: string }) {
    const p = opts?.page ?? page;
    const q = opts?.q ?? query;
    startTransition(async () => {
      const data = await getAllBookReports({ query: q || undefined, page: p, pageSize: 20 });
      setRows(data.rows);
      setTotalCount(data.totalCount);
      setTotalPages(data.totalPages);
      setPage(data.page);
    });
  }

  useEffect(() => {
    fetchData({ page: 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleSearch() {
    fetchData({ page: 1, q: query });
  }

  function goPage(p: number) {
    if (p < 1 || p > totalPages) return;
    fetchData({ page: p });
  }

  return (
    <div>
      <div className="page-head">
        <div className="flex items-center gap-3">
          <h1 className="page-title">독서록</h1>
          <Badge variant="secondary">{totalCount}건</Badge>
        </div>
      </div>

      <div className="max-w-5xl space-y-6">
        {/* 검색 */}
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="도서명, 저자, 작성자 이름, 동호수 검색"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearch()}
              className="pl-10"
            />
          </div>
          <Button onClick={handleSearch} disabled={isLoading} className="shrink-0">
            {isLoading ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
            검색
          </Button>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="size-6 animate-spin text-muted-foreground" />
          </div>
        ) : rows.length === 0 ? (
          <div className="empty">
            <FileText className="size-8" strokeWidth={1.5} />
            <p className="font-semibold text-foreground">
              {query ? "검색 결과가 없습니다." : "작성된 독서록이 없습니다."}
            </p>
          </div>
        ) : (
          <>
            <div className="sheet px-4 sm:px-5">
              {rows.map((r) => (
                <article key={r.id} className="space-y-2 border-b border-hairline py-4 last:border-b-0">
                  <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                    <div className="min-w-0">
                      <p className="truncate text-[1.05rem] font-bold tracking-[-0.02em]">{r.book_title}</p>
                      {r.book_author && (
                        <p className="truncate text-sm text-muted-foreground">{r.book_author}</p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5" aria-label={`별점 ${r.rating}점`}>
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                          key={i}
                          className={`size-4 ${i < r.rating ? "fill-brand" : "text-panel-border"}`}
                        />
                      ))}
                    </div>
                  </div>
                  <ReportImages urls={r.image_urls} />
                  {r.review && <p className="text-sm leading-relaxed whitespace-pre-wrap">{r.review}</p>}
                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">{r.user_name} <span className="font-normal text-muted-foreground">· {r.user_dong_ho}</span></span>
                    <span className="shrink-0 tabular-nums">{formatDate(r.created_at)}</span>
                  </div>
                </article>
              ))}
            </div>

            {/* 페이지네이션 */}
            {totalPages > 1 && (
              <Pager
                page={page}
                totalPages={totalPages}
                onPrev={() => goPage(page - 1)}
                onNext={() => goPage(page + 1)}
                busy={isLoading}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}
