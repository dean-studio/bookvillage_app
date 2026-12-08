"use client";

import { useState, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Loader2, Search, X, Pencil } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { getActiveRentals, updateGuestRental } from "@/app/actions/rentals";

type ActiveRental = Awaited<ReturnType<typeof getActiveRentals>>[number];

function formatDongHo(raw: string): string {
  const m = raw.trim().match(/^(\d+)\s*-\s*(\d+)$/);
  if (m) return `${m[1]}동 ${m[2]}호`;
  return raw.trim();
}

function getDDayBadge(dDay: number) {
  if (dDay < 0) {
    return <Badge variant="destructive">{Math.abs(dDay)}일 연체</Badge>;
  }
  if (dDay === 0) {
    return <Badge variant="destructive">오늘 마감</Badge>;
  }
  if (dDay <= 3) {
    return <Badge variant="warning">D-{dDay}</Badge>;
  }
  return <Badge variant="outline">D-{dDay}</Badge>;
}

export default function AdminRentalsPage() {
  const router = useRouter();
  const [rentals, setRentals] = useState<ActiveRental[]>([]);
  const [isLoading, startTransition] = useTransition();
  const [loaded, setLoaded] = useState(false);

  // 기본값: 전체보기 (날짜 필터 없음)
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [query, setQuery] = useState("");

  function fetchData(opts?: { start?: string; end?: string; q?: string }) {
    startTransition(async () => {
      const data = await getActiveRentals({
        startDate: (opts?.start ?? startDate) || undefined,
        endDate: (opts?.end ?? endDate) || undefined,
        query: (opts?.q ?? query) || undefined,
      });
      setRentals(data);
      setLoaded(true);
    });
  }

  useEffect(() => {
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function showAll() {
    setStartDate("");
    setEndDate("");
    fetchData({ start: "", end: "" });
  }

  // 게스트 대출 수정
  const [editTarget, setEditTarget] = useState<ActiveRental | null>(null);
  const [editName, setEditName] = useState("");
  const [editDongHo, setEditDongHo] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editRentedAt, setEditRentedAt] = useState("");
  const [editError, setEditError] = useState("");
  const [isSaving, startSaving] = useTransition();

  function openEdit(r: ActiveRental) {
    setEditTarget(r);
    setEditName(r.user.name);
    setEditDongHo(r.user.dong_ho);
    setEditPhone(r.user.phone_number ?? "");
    setEditRentedAt((r.rented_at ?? "").slice(0, 10));
    setEditError("");
  }

  function handleSaveEdit() {
    if (!editTarget) return;
    setEditError("");
    startSaving(async () => {
      const fd = new FormData();
      fd.set("rental_id", editTarget.id);
      fd.set("name", editName.trim());
      fd.set("dong_ho", formatDongHo(editDongHo));
      fd.set("phone_number", editPhone.replace(/\D/g, ""));
      fd.set("rented_at", editRentedAt);
      const res = await updateGuestRental(fd);
      if (!res.success) {
        setEditError(res.error || "수정에 실패했습니다.");
        return;
      }
      setEditTarget(null);
      fetchData();
    });
  }

  const overdueCount = rentals.filter((r) => r.d_day < 0).length;
  const soonCount = rentals.filter((r) => r.d_day >= 0 && r.d_day <= 3).length;

  const guestBadge = (
    <Badge variant="warning" className="px-1.5 py-0 text-[0.65rem]">게스트</Badge>
  );

  return (
    <div>
      <div className="page-head">
        <h1 className="page-title">대여중 도서</h1>
      </div>

      <div className="space-y-5">
        {/* 요약 숫자 */}
        {loaded && (
          <div className="sheet grid grid-cols-3 divide-x divide-hairline py-4">
            <div className="px-4 md:px-6">
              <p className="text-xs font-semibold md:text-sm">현재 대출 중</p>
              <p className="mt-2 flex items-baseline gap-1">
                <span className="num text-3xl md:text-4xl">{rentals.length}</span>
                <span className="text-sm text-muted-foreground">건</span>
              </p>
            </div>
            <div className="px-4 md:px-6">
              <p className="text-xs font-semibold md:text-sm">연체</p>
              <p className="mt-2 flex items-baseline gap-1">
                <span className={"num text-3xl md:text-4xl" + (overdueCount > 0 ? " text-ink-danger" : "")}>{overdueCount}</span>
                <span className="text-sm text-muted-foreground">건</span>
              </p>
            </div>
            <div className="px-4 md:px-6">
              <p className="text-xs font-semibold md:text-sm">반납 임박 (D-3)</p>
              <p className="mt-2 flex items-baseline gap-1">
                <span className="num text-3xl md:text-4xl">{soonCount}</span>
                <span className="text-sm text-muted-foreground">건</span>
              </p>
            </div>
          </div>
        )}

        {/* 찾기: 검색 + 기간 */}
        <div className="panel space-y-3 p-4">
          <div className="relative">
            <Search className="absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="대여자 이름 / 동호수 / 도서명 / 바코드 검색"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") fetchData(); }}
              className="h-12 pr-11 pl-11"
            />
            {query && (
              <button onClick={() => { setQuery(""); fetchData({ q: "" }); }} className="icon-btn absolute top-1/2 right-1 flex size-10 -translate-y-1/2 items-center justify-center rounded-full hover:bg-secondary">
                <X className="size-4 text-muted-foreground" />
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 items-end gap-x-3 gap-y-2 sm:flex sm:flex-wrap">
            <div className="min-w-0">
              <label className="field-label text-xs!">대출일 시작</label>
              <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full sm:w-44" />
            </div>
            <div className="min-w-0">
              <label className="field-label text-xs!">대출일 종료</label>
              <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-full sm:w-44" />
            </div>
            <div className="col-span-2 flex gap-2">
              <Button onClick={() => fetchData()}>조회</Button>
              <Button variant="ghost" onClick={showAll}>전체 보기</Button>
            </div>
          </div>
        </div>

        <section className="space-y-3">
          <h2 className="section-title">
            현재 대출 중
            {loaded && (
              <span className="ml-1.5 text-sm font-normal text-muted-foreground">
                ({rentals.length}건)
              </span>
            )}
          </h2>
          {isLoading && !loaded ? (
            <div className="flex justify-center py-8">
              <Loader2 className="size-6 animate-spin text-muted-foreground" />
            </div>
          ) : rentals.length === 0 ? (
            <div className="empty">
              <p>현재 대출 중인 도서가 없습니다.</p>
            </div>
          ) : (
            <>
              {/* Desktop table */}
              <div className="sheet hidden px-4 py-1 md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>도서명</TableHead>
                      <TableHead>대출자</TableHead>
                      <TableHead>대출일</TableHead>
                      <TableHead>반납예정일</TableHead>
                      <TableHead className="text-right">D-Day</TableHead>
                      <TableHead className="text-right">수정</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rentals.map((r) => (
                      <TableRow
                        key={r.id}
                        className={"cursor-pointer" + (r.d_day < 0 ? " bg-pastel-pink/25" : "")}
                        onClick={() => router.push(`/admin/books/${r.book.id}`)}
                      >
                        <TableCell className="max-w-[340px]">
                          <div className="truncate font-semibold">{r.book.title}</div>
                          <div className="font-mono text-xs text-muted-foreground">{r.book.barcode}</div>
                        </TableCell>
                        <TableCell>
                          <span className="inline-flex items-center gap-1.5">
                            {r.user.name}
                            {r.user.is_guest && guestBadge}
                          </span>
                          <div className="text-xs text-muted-foreground">{r.user.dong_ho}</div>
                        </TableCell>
                        <TableCell className="text-muted-foreground tabular-nums">
                          {new Date(r.rented_at).toLocaleDateString("ko-KR")}
                        </TableCell>
                        <TableCell className="text-muted-foreground tabular-nums">
                          {new Date(r.due_date).toLocaleDateString("ko-KR")}
                        </TableCell>
                        <TableCell className="text-right">
                          {getDDayBadge(r.d_day)}
                        </TableCell>
                        <TableCell className="text-right">
                          {r.user.is_guest ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={(e) => {
                                e.stopPropagation();
                                openEdit(r);
                              }}
                            >
                              <Pencil className="mr-1 size-3.5" />
                              수정
                            </Button>
                          ) : (
                            <span className="text-xs text-muted-foreground">-</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {/* Mobile list */}
              <div className="sheet px-4 md:hidden">
                {rentals.map((r) => (
                  <div
                    key={r.id}
                    className="cursor-pointer space-y-1.5 border-b border-hairline py-3.5 last:border-0"
                    onClick={() => router.push(`/admin/books/${r.book.id}`)}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="line-clamp-2 font-semibold">{r.book.title}</p>
                        <p className="font-mono text-xs text-muted-foreground">{r.book.barcode}</p>
                      </div>
                      {getDDayBadge(r.d_day)}
                    </div>
                    <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
                      <span className="inline-flex min-w-0 items-center gap-1.5">
                        <span className="truncate">{r.user.name} · {r.user.dong_ho}</span>
                        {r.user.is_guest && guestBadge}
                      </span>
                      <span className="shrink-0 tabular-nums">~{new Date(r.due_date).toLocaleDateString("ko-KR")}</span>
                    </div>
                    {r.user.is_guest && (
                      <div className="pt-1">
                        <Button
                          size="sm"
                          variant="outline"
                          className="w-full"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEdit(r);
                          }}
                        >
                          <Pencil className="mr-1 size-3.5" />
                          대출 정보 수정
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      </div>

      {/* 게스트 대출 수정 다이얼로그 */}
      <Dialog open={!!editTarget} onOpenChange={(open) => !open && setEditTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="size-4" />
              비회원 대출 정보 수정
            </DialogTitle>
          </DialogHeader>
          {editTarget && (
            <div className="space-y-4">
              <div className="panel p-3 text-sm">
                <p className="font-semibold">{editTarget.book.title}</p>
                <p className="font-mono text-xs text-muted-foreground">{editTarget.book.barcode}</p>
              </div>
              {editError && (
                <div className="tone-danger flex items-center gap-2 rounded-[14px] p-3 text-sm font-semibold">
                  <X className="size-4 shrink-0" />
                  {editError}
                </div>
              )}
              <div className="grid grid-cols-1 gap-3">
                <div>
                  <label className="field-label">동/호수</label>
                  <Input
                    placeholder="예: 101-211"
                    value={editDongHo}
                    onChange={(e) => setEditDongHo(e.target.value)}
                    onBlur={() => setEditDongHo((v) => formatDongHo(v))}
                    className="h-11"
                  />
                </div>
                <div>
                  <label className="field-label">이름</label>
                  <Input value={editName} onChange={(e) => setEditName(e.target.value)} className="h-11" />
                </div>
                <div>
                  <label className="field-label">전화번호</label>
                  <Input
                    inputMode="numeric"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value.replace(/\D/g, "").slice(0, 11))}
                    className="h-11 font-mono"
                  />
                </div>
                <div>
                  <label className="field-label">대출일</label>
                  <Input type="date" value={editRentedAt} onChange={(e) => setEditRentedAt(e.target.value)} className="h-11" />
                  <p className="mt-1.5 text-xs text-muted-foreground">대출일 변경 시 반납예정일이 자동으로 다시 계산됩니다.</p>
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditTarget(null)} disabled={isSaving}>
              취소
            </Button>
            <Button onClick={handleSaveEdit} disabled={isSaving}>
              {isSaving ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
              저장
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
