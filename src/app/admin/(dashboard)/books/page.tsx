"use client";

import { useState, useEffect, useTransition, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Pager } from "@/components/ui/pager";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Search, Loader2, Library, Check, MapPin, X, BookOpen } from "lucide-react";
import { getBooks, updateBooksLocation } from "@/app/actions/books";
import { getShelves } from "@/app/actions/shelves";
import { SangsikQuizChip } from "@/components/sangsik-quiz";

type BookItem = {
  id: string;
  barcode: string;
  title: string;
  author: string;
  cover_image: string | null;
  location_group: string;
  location_detail: string;
  is_available: boolean;
  sangsik_isbn?: string | null;
};

type ShelfOption = { id: string; name: string; type: string };

export default function AdminBooksPage() {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [books, setBooks] = useState<BookItem[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [isLoading, startTransition] = useTransition();

  // 일괄 선택 / 서가 위치 수정
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [shelves, setShelves] = useState<ShelfOption[]>([]);
  const [editOpen, setEditOpen] = useState(false);
  const [editGroup, setEditGroup] = useState("");
  const [editDetail, setEditDetail] = useState("");
  const [editError, setEditError] = useState("");
  const [isSaving, startSave] = useTransition();

  useEffect(() => {
    getShelves().then((data) => {
      setShelves(
        (data as ShelfOption[]).filter((s) => s.type !== "label")
      );
    });
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchBooks = useCallback(() => {
    startTransition(async () => {
      const result = await getBooks({
        q: debouncedSearch || undefined,
        page,
        limit: 50,
      });
      setBooks(result.books as BookItem[]);
      setTotalPages(result.totalPages);
      setTotalCount(result.totalCount);
    });
  }, [debouncedSearch, page]);

  useEffect(() => {
    fetchBooks();
    setSelectedIds(new Set());
  }, [fetchBooks]);

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const allSelected = books.length > 0 && books.every((b) => selectedIds.has(b.id));
  function toggleSelectAll() {
    setSelectedIds((prev) => {
      if (books.every((b) => prev.has(b.id))) {
        const next = new Set(prev);
        books.forEach((b) => next.delete(b.id));
        return next;
      }
      const next = new Set(prev);
      books.forEach((b) => next.add(b.id));
      return next;
    });
  }

  function openEditDialog() {
    setEditGroup("");
    setEditDetail("");
    setEditError("");
    setEditOpen(true);
  }

  function handleBulkUpdate() {
    setEditError("");
    if (!editGroup) {
      setEditError("서가 위치를 선택해주세요.");
      return;
    }
    startSave(async () => {
      const result = await updateBooksLocation(
        Array.from(selectedIds),
        editGroup,
        editDetail
      );
      if (result.success) {
        setEditOpen(false);
        setSelectedIds(new Set());
        fetchBooks();
      } else {
        setEditError(result.error ?? "수정에 실패했습니다.");
      }
    });
  }

  const selectedCount = selectedIds.size;

  return (
    <div>
      <div className="page-head">
        <div className="flex items-center gap-3">
          <h1 className="page-title">전체 도서 목록</h1>
          {totalCount > 0 && (
            <Badge variant="secondary" className="tabular-nums">
              {totalCount}권
            </Badge>
          )}
        </div>
      </div>

      {/* 찾기 줄 */}
      <div className="relative mb-4 max-w-2xl">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="제목 또는 저자 검색..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-12 pl-11"
        />
      </div>

      {/* 선택 액션 바 */}
      {selectedCount > 0 && (
        <div className="panel sticky top-2 z-20 mb-4 flex items-center justify-between gap-3 border-line bg-accent px-3 py-2 text-accent-foreground">
          <div className="flex min-w-0 items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="icon-btn size-10 shrink-0"
              onClick={() => setSelectedIds(new Set())}
            >
              <X className="size-5" />
            </Button>
            <span className="font-bold">{selectedCount}권 선택됨</span>
          </div>
          <Button size="sm" onClick={openEditDialog}>
            <MapPin className="size-4" />
            서가 위치 수정
          </Button>
        </div>
      )}

      {isLoading && books.length === 0 ? (
        <div className="flex justify-center py-10">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      ) : books.length === 0 ? (
        <div className="empty">
          <Library className="size-8" strokeWidth={1.5} />
          <p className="font-semibold text-foreground">
            {debouncedSearch ? "검색 결과가 없습니다" : "등록된 도서가 없습니다"}
          </p>
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="sheet hidden px-2 pb-1 md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">
                    <button
                      onClick={toggleSelectAll}
                      className={`icon-btn flex size-5 items-center justify-center rounded border border-line transition-colors ${
                        allSelected ? "bg-primary text-primary-foreground" : "bg-card"
                      }`}
                      aria-label="전체 선택"
                    >
                      {allSelected && <Check className="size-3.5" strokeWidth={3} />}
                    </button>
                  </TableHead>
                  <TableHead className="w-14">표지</TableHead>
                  <TableHead>제목</TableHead>
                  <TableHead>저자</TableHead>
                  <TableHead>서가 위치</TableHead>
                  <TableHead>바코드</TableHead>
                  <TableHead className="text-right">상태</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {books.map((b) => {
                  const checked = selectedIds.has(b.id);
                  return (
                    <TableRow
                      key={b.id}
                      data-state={checked ? "selected" : undefined}
                      className="cursor-pointer"
                      onClick={() => router.push(`/admin/books/${b.id}`)}
                    >
                      <TableCell
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSelect(b.id);
                        }}
                      >
                        <button
                          className={`icon-btn flex size-5 items-center justify-center rounded border border-line transition-colors ${
                            checked ? "bg-primary text-primary-foreground" : "bg-card"
                          }`}
                          aria-label="선택"
                        >
                          {checked && <Check className="size-3.5" strokeWidth={3} />}
                        </button>
                      </TableCell>
                      <TableCell>
                        {b.cover_image ? (
                          <img
                            src={b.cover_image}
                            alt=""
                            className="h-14 w-10 rounded-[5px] border border-line bg-secondary object-cover"
                          />
                        ) : (
                          <div className="flex h-14 w-10 items-center justify-center rounded-[5px] border border-line bg-panel">
                            <BookOpen className="size-4 text-muted-foreground" />
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="max-w-[26rem] whitespace-normal font-semibold">
                        {b.title}
                      </TableCell>
                      <TableCell className="max-w-[14rem] whitespace-normal text-muted-foreground">
                        {b.author}
                      </TableCell>
                      <TableCell>
                        {b.location_group}
                        {b.location_detail ? ` > ${b.location_detail}` : ""}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {b.barcode}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {b.sangsik_isbn && <SangsikQuizChip />}
                          <Badge variant={b.is_available ? "success" : "info"}>
                            {b.is_available ? "대출 가능" : "대출 중"}
                          </Badge>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {/* Mobile cards */}
          <div className="sheet overflow-hidden md:hidden">
            {books.map((b) => {
              const checked = selectedIds.has(b.id);
              return (
                <div
                  key={b.id}
                  className={`flex cursor-pointer items-center gap-3 border-b border-hairline px-3 py-3 last:border-b-0 active:bg-accent ${
                    checked ? "bg-accent" : ""
                  }`}
                  onClick={() => router.push(`/admin/books/${b.id}`)}
                >
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSelect(b.id);
                    }}
                    className="icon-btn -m-2 flex size-11 shrink-0 items-center justify-center"
                    aria-label="선택"
                  >
                    <span
                      className={`flex size-6 items-center justify-center rounded border border-line transition-colors ${
                        checked ? "bg-primary text-primary-foreground" : "bg-card"
                      }`}
                    >
                      {checked && <Check className="size-4" strokeWidth={3} />}
                    </span>
                  </button>
                  {b.cover_image ? (
                    <img
                      src={b.cover_image}
                      alt=""
                      className="h-16 w-12 shrink-0 rounded-[5px] border border-line bg-secondary object-cover"
                    />
                  ) : (
                    <div className="flex h-16 w-12 shrink-0 items-center justify-center rounded-[5px] border border-line bg-panel">
                      <BookOpen className="size-5 text-muted-foreground" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="line-clamp-2 font-semibold leading-snug">{b.title}</p>
                      <div className="flex shrink-0 items-center gap-1">
                        {b.sangsik_isbn && <SangsikQuizChip />}
                        <Badge variant={b.is_available ? "success" : "info"}>
                          {b.is_available ? "가능" : "대출 중"}
                        </Badge>
                      </div>
                    </div>
                    <p className="mt-0.5 truncate text-sm text-muted-foreground">{b.author}</p>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className="truncate text-sm">
                        {b.location_group}
                        {b.location_detail ? ` > ${b.location_detail}` : ""}
                      </span>
                      <span className="shrink-0 font-mono text-xs text-muted-foreground">
                        {b.barcode}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 페이지네이션 */}
          {totalPages > 1 && (
            <Pager
              page={page}
              totalPages={totalPages}
              onPrev={() => setPage((p) => Math.max(1, p - 1))}
              onNext={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="pt-5"
            />
          )}
        </>
      )}

      {/* 서가 위치 일괄 수정 다이얼로그 */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>서가 위치 일괄 수정</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <p className="text-sm text-muted-foreground">
              선택한 <span className="font-semibold text-foreground">{selectedCount}권</span>의 서가 위치를 변경합니다.
            </p>
            <div>
              <label className="field-label">서가 *</label>
              <Select value={editGroup} onValueChange={(v) => setEditGroup(v ?? "")}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="서가를 선택하세요" />
                </SelectTrigger>
                <SelectContent>
                  {shelves.length === 0 ? (
                    <div className="px-2 py-1.5 text-sm text-muted-foreground">
                      등록된 서가가 없습니다
                    </div>
                  ) : (
                    shelves.map((s) => (
                      <SelectItem key={s.id} value={s.name}>
                        {s.name}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="field-label">상세 위치 (선택)</label>
              <Input
                placeholder="예: 2번째 칸, 상단 등"
                value={editDetail}
                onChange={(e) => setEditDetail(e.target.value)}
              />
            </div>
            {editError && <p className="text-sm text-ink-danger">{editError}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpen(false)} disabled={isSaving}>
              취소
            </Button>
            <Button onClick={handleBulkUpdate} disabled={isSaving}>
              {isSaving ? <Loader2 className="size-4 animate-spin" /> : null}
              {selectedCount}권 수정
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
