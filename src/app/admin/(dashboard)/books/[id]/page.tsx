"use client";

import { useState, useEffect, useTransition, useRef } from "react";
import { useRouter, useParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ChevronLeft,
  BookOpen,
  MapPin,
  Loader2,
  History,
  Sparkles,
  Pencil,
  Camera,
  X,
  Trash2,
  AlertCircle,
} from "lucide-react";
import { getBookById, setBookFeatured, unsetBookFeatured, updateBook, deleteBook } from "@/app/actions/books";
import { getBookRentals } from "@/app/actions/rentals";
import { getPublicSettings } from "@/app/actions/settings";
import { allowsLostDelete, isFlagOn } from "@/lib/site-mode";
import { ArBadge, ArFieldsEditor } from "@/components/ar-fields";
import { EMPTY_AR, appendArFields, arValuesFromBook, AR_INTEREST_LABELS, type ArValues } from "@/lib/ar";
import { CallNumberBadge, CallNumberInput, appendCallNumber } from "@/components/call-number";
import { callNumberScheme, type CallNumberScheme } from "@/lib/call-number";
import { getShelves } from "@/app/actions/shelves";
import { uploadBookCoverImage } from "@/lib/storage";
import type { Book } from "@/types";
import { SangsikQuizChip, SangsikQuizLink } from "@/components/sangsik-quiz";
import { resolveSangsikSiteTag } from "@/lib/sangsik";

type BookDetail = Book & { avg_rating: number | null; review_count: number; featured_until?: string | null; created_by_name?: string | null };
type RentalRecord = Awaited<ReturnType<typeof getBookRentals>>[number] & { user_id?: string };

export default function AdminBookDetailPage() {
  const router = useRouter();
  const params = useParams();
  const bookId = params.id as string;

  const [book, setBook] = useState<BookDetail | null>(null);
  const [rentals, setRentals] = useState<RentalRecord[]>([]);
  const [isLoading, startTransition] = useTransition();
  const [isFeaturing, startFeaturing] = useTransition();

  // 수정 다이얼로그
  const [editOpen, setEditOpen] = useState(false);
  const [ef, setEf] = useState({ title: "", author: "", publisher: "", location_group: "", location_detail: "", description: "", cover_image: "" });
  const [shelfNames, setShelfNames] = useState<string[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [editError, setEditError] = useState("");
  const [isSaving, startSave] = useTransition();
  const editFileRef = useRef<HTMLInputElement>(null);

  // 삭제 다이얼로그 (유치원·학원 모드: 대출 중인 책도 분실로 처리해 삭제)
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [isDeleting, startDelete] = useTransition();
  const [lostDeleteAllowed, setLostDeleteAllowed] = useState(false);

  // AR 정보: 설정 ar_enabled === 'on' 일 때만 보이고, 수정 시 서버로 보낸다
  const [arEnabled, setArEnabled] = useState(false);
  const [arValues, setArValues] = useState<ArValues>(EMPTY_AR);
  // 청구기호: 설정 call_number_scheme 이 켜졌을 때만 보이고, 수정 시 서버로 보낸다
  const [callScheme, setCallScheme] = useState<CallNumberScheme | null>(null);
  const [callNumber, setCallNumber] = useState("");

  function loadBook() {
    startTransition(async () => {
      const [bookData, rentalData] = await Promise.all([
        getBookById(bookId),
        getBookRentals(bookId),
      ]);
      if (bookData) setBook(bookData as BookDetail);
      setRentals(rentalData);
    });
  }

  useEffect(() => {
    loadBook();
    getShelves().then((data) => {
      setShelfNames((data as { name: string; type: string }[]).filter((s) => s.type !== "label").map((s) => s.name));
    });
    getPublicSettings().then((s) => {
      setLostDeleteAllowed(allowsLostDelete(s.site_type));
      setArEnabled(isFlagOn(s, "ar_enabled"));
      setCallScheme(callNumberScheme(s.call_number_scheme));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookId]);

  function openEdit() {
    if (!book) return;
    setEf({
      title: book.title || "",
      author: book.author || "",
      publisher: book.publisher || "",
      location_group: book.location_group || "",
      location_detail: book.location_detail || "",
      description: book.description || "",
      cover_image: book.cover_image || "",
    });
    setArValues(arValuesFromBook(book));
    setCallNumber(book.call_number ?? "");
    setEditError("");
    setEditOpen(true);
  }

  async function handleEditUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    try {
      const url = await uploadBookCoverImage(file);
      if (url) setEf((p) => ({ ...p, cover_image: url }));
      else setEditError("이미지 업로드에 실패했습니다.");
    } finally {
      setIsUploading(false);
      if (editFileRef.current) editFileRef.current.value = "";
    }
  }

  function handleSaveEdit() {
    if (!ef.title.trim()) { setEditError("도서명을 입력해주세요."); return; }
    setEditError("");
    startSave(async () => {
      const fd = new FormData();
      fd.set("title", ef.title);
      fd.set("author", ef.author);
      fd.set("publisher", ef.publisher);
      fd.set("location_group", ef.location_group);
      fd.set("location_detail", ef.location_detail);
      fd.set("description", ef.description);
      fd.set("cover_image", ef.cover_image);
      if (arEnabled) appendArFields(fd, arValues);
      appendCallNumber(fd, callScheme, callNumber);
      const result = await updateBook(bookId, fd);
      if (!result.success) { setEditError(result.error || "수정에 실패했습니다."); return; }
      setEditOpen(false);
      loadBook();
    });
  }

  function handleDelete(lost = false) {
    setDeleteError("");
    startDelete(async () => {
      const result = await deleteBook(bookId, { lost });
      if (!result.success) { setDeleteError(result.error || "삭제에 실패했습니다."); return; }
      setDeleteOpen(false);
      router.replace("/admin/books");
    });
  }

  if (isLoading && !book) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!book) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" onClick={() => router.back()}>
          <ChevronLeft className="size-4" />
          뒤로
        </Button>
        <div className="empty">
          <BookOpen className="size-8" strokeWidth={1.5} />
          <p className="font-semibold text-foreground">도서를 찾을 수 없습니다.</p>
        </div>
      </div>
    );
  }

  const isFeatured =
    !!book.featured_until &&
    new Date(book.featured_until) >= new Date(new Date().toISOString().split("T")[0]);
  const hasAr =
    arEnabled &&
    (book.ar_level != null ||
      book.ar_points != null ||
      book.ar_quiz_no != null ||
      book.ar_interest ||
      book.word_count != null ||
      book.lexile);

  return (
    <div className="mx-auto max-w-5xl">
      {/* 상단 네비 */}
      <Button variant="ghost" className="mb-2 -ml-3" onClick={() => router.back()}>
        <ChevronLeft className="size-4" />
        뒤로
      </Button>
      <div className="page-head">
        <h1 className="page-title">도서 정보</h1>
        <Button variant="outline" size="sm" onClick={openEdit}>
          <Pencil className="size-4" />
          정보 수정
        </Button>
      </div>

      {/* 머리 묶음: 표지 + 제목 + 상태 + 주요 행동 */}
      <div className="sheet flex flex-col gap-5 p-5 sm:flex-row sm:gap-6 sm:p-6">
        {book.cover_image ? (
          <img
            src={book.cover_image}
            alt={book.title}
            className="h-40 w-28 shrink-0 rounded-md border border-line bg-secondary object-cover sm:h-52 sm:w-36"
          />
        ) : (
          <div className="flex h-40 w-28 shrink-0 items-center justify-center rounded-md border border-line bg-panel sm:h-52 sm:w-36">
            <BookOpen className="size-8 text-muted-foreground" strokeWidth={1.5} />
          </div>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={book.is_available ? "success" : "info"}>
              {book.is_available ? "대출 가능" : "대출 중"}
            </Badge>
            {isFeatured && (
              <Badge variant="brand">
                <Sparkles className="size-3" />
                신작 지정 (~
                {new Date(book.featured_until!).toLocaleDateString("ko-KR", {
                  month: "short",
                  day: "numeric",
                })}
                )
              </Badge>
            )}
          </div>
          <h2 className="mt-2 text-2xl font-extrabold leading-snug tracking-[-0.04em] sm:text-[1.75rem]">
            {book.title}
          </h2>
          <p className="mt-1 text-muted-foreground">{book.author}</p>
          {book.publisher && (
            <p className="text-sm text-muted-foreground">출판사: {book.publisher}</p>
          )}
          {book.avg_rating !== null && (
            <p className="mt-1 text-sm">
              {"★".repeat(Math.round(book.avg_rating))}{" "}
              <span className="text-muted-foreground">
                {book.avg_rating.toFixed(1)} ({book.review_count}개 리뷰)
              </span>
            </p>
          )}

          <div className="mt-4 flex items-center gap-2 rounded-[14px] border border-panel-border bg-panel px-4 py-3">
            <MapPin className="size-5 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">서가 위치</p>
              <p className="font-bold">
                {book.location_group}
                {book.location_detail ? ` > ${book.location_detail}` : ""}
              </p>
            </div>
            {callScheme && book.call_number && (
              <div className="ml-auto min-w-0 text-right">
                <p className="text-xs text-muted-foreground">청구기호</p>
                <CallNumberBadge value={book.call_number} className="text-sm" />
              </div>
            )}
          </div>

          {/* 신작 지정 */}
          <div className="mt-4 flex flex-wrap items-center gap-2 sm:mt-auto sm:pt-4">
            {isFeatured ? (
              <Button
                size="sm"
                variant="outline"
                disabled={isFeaturing}
                onClick={() => {
                  startFeaturing(async () => {
                    const result = await unsetBookFeatured(bookId);
                    if (result.success) setBook((prev) => (prev ? { ...prev, featured_until: null } : prev));
                  });
                }}
              >
                {isFeaturing ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
                신작 지정 해제
              </Button>
            ) : (
              <Button
                size="sm"
                variant="outline"
                disabled={isFeaturing}
                onClick={() => {
                  startFeaturing(async () => {
                    const result = await setBookFeatured(bookId);
                    if (result.success) {
                      const until = new Date();
                      until.setDate(until.getDate() + 14);
                      setBook((prev) =>
                        prev ? { ...prev, featured_until: until.toISOString().split("T")[0] } : prev
                      );
                    }
                  });
                }}
              >
                {isFeaturing ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
                신작 지정
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        {/* 대출 이력 */}
        <section className="min-w-0">
          <h2 className="section-title flex items-center gap-2">
            <History className="size-5" />
            대출 이력
            <span className="text-sm font-normal text-muted-foreground">({rentals.length}건)</span>
          </h2>
          {rentals.length === 0 ? (
            <p className="py-10 text-center text-muted-foreground">대출 이력이 없습니다.</p>
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>대출자</TableHead>
                      <TableHead>동/호수</TableHead>
                      <TableHead>대출일</TableHead>
                      <TableHead>반납예정일</TableHead>
                      <TableHead className="text-right">반납일</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rentals.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell
                          className="cursor-pointer font-semibold underline-offset-4 hover:underline"
                          onClick={() => r.user_id && router.push(`/admin/residents/${r.user_id}`)}
                        >
                          {r.user.name} ({r.user.dong_ho})
                        </TableCell>
                        <TableCell className="text-muted-foreground">{r.user.dong_ho}</TableCell>
                        <TableCell className="tabular-nums text-muted-foreground">
                          {new Date(r.rented_at).toLocaleDateString("ko-KR")}
                        </TableCell>
                        <TableCell className="tabular-nums text-muted-foreground">
                          {new Date(r.due_date).toLocaleDateString("ko-KR")}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {r.returned_at ? (
                            new Date(r.returned_at).toLocaleDateString("ko-KR")
                          ) : (
                            <Badge variant="info">대출 중</Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {/* Mobile cards */}
              <div className="md:hidden">
                {rentals.map((r) => (
                  <div key={r.id} className="list-row">
                    <div className="min-w-0">
                      <span
                        className="cursor-pointer font-semibold underline-offset-4 hover:underline"
                        onClick={() => r.user_id && router.push(`/admin/residents/${r.user_id}`)}
                      >
                        {r.user.name} ({r.user.dong_ho})
                      </span>
                      <p className="text-xs tabular-nums text-muted-foreground">
                        {r.user.dong_ho} · {new Date(r.rented_at).toLocaleDateString("ko-KR")} ~{" "}
                        {new Date(r.due_date).toLocaleDateString("ko-KR")}
                      </p>
                    </div>
                    {r.returned_at ? (
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                        반납: {new Date(r.returned_at).toLocaleDateString("ko-KR")}
                      </span>
                    ) : (
                      <Badge variant="info" className="shrink-0">
                        대출 중
                      </Badge>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </section>

        {/* 부가 정보 */}
        <aside className="min-w-0 space-y-8">
          <section>
            <h2 className="section-title">상세 정보</h2>
            <div>
              <div className="list-row">
                <span className="text-sm text-muted-foreground">바코드</span>
                <span className="font-mono text-sm">{book.barcode}</span>
              </div>
              {callScheme && (
                <div className="list-row">
                  <span className="text-sm text-muted-foreground">청구기호</span>
                  <span className="font-mono text-sm">{book.call_number || "없음"}</span>
                </div>
              )}
              {book.isbn && (
                <div className="list-row">
                  <span className="text-sm text-muted-foreground">ISBN</span>
                  <span className="font-mono text-sm">{book.isbn}</span>
                </div>
              )}
              {book.sangsik_isbn && (
                <div className="list-row">
                  <span className="text-sm text-muted-foreground">상식이 독서퀴즈</span>
                  <span className="flex items-center gap-2 text-sm tabular-nums">
                    <SangsikQuizChip />
                    {book.sangsik_quiz_count ? `${book.sangsik_quiz_count}문제` : "있음"}
                  </span>
                </div>
              )}
              {book.sangsik_isbn && (
                <div className="pt-3">
                  <SangsikQuizLink
                    isbn={book.sangsik_isbn}
                    siteTag={resolveSangsikSiteTag(typeof window === "undefined" ? "" : window.location.host)}
                    count={book.sangsik_quiz_count}
                    className="w-full"
                  />
                </div>
              )}
              {book.created_at && (
                <div className="list-row">
                  <span className="text-sm text-muted-foreground">등록일</span>
                  <span className="text-sm tabular-nums">
                    {new Date(book.created_at).toLocaleDateString("ko-KR")}
                  </span>
                </div>
              )}
              {book.created_by_name && (
                <div className="list-row">
                  <span className="text-sm text-muted-foreground">등록자</span>
                  <span className="text-sm font-semibold">{book.created_by_name}</span>
                </div>
              )}
            </div>
          </section>

          {hasAr && (
            <section>
              <h2 className="section-title">AR 정보</h2>
              <div className="space-y-1.5 pt-3">
                <ArBadge book={book} />
                {(book.ar_interest || book.word_count != null || book.lexile) && (
                  <p className="text-xs text-muted-foreground">
                    {[
                      book.ar_interest
                        ? `Interest ${AR_INTEREST_LABELS[book.ar_interest] ?? book.ar_interest}`
                        : null,
                      book.word_count != null ? `${Number(book.word_count).toLocaleString()} words` : null,
                      book.lexile ? `Lexile ${book.lexile}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
              </div>
            </section>
          )}

          {book.description && (
            <section>
              <h2 className="section-title">설명</h2>
              <p className="pt-3 text-sm leading-relaxed">{book.description}</p>
            </section>
          )}

          {/* 관리: 삭제는 주요 행동과 떨어뜨려 맨 아래 */}
          <section>
            <h2 className="section-title">관리</h2>
            <div className="pt-3">
              <Button
                variant="destructive"
                size="sm"
                onClick={() => {
                  setDeleteError("");
                  setDeleteOpen(true);
                }}
              >
                <Trash2 className="size-4" />
                삭제
              </Button>
            </div>
          </section>
        </aside>
      </div>

      {/* 도서 삭제 다이얼로그 */}
      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-xl">도서 삭제</DialogTitle>
          </DialogHeader>
          {(() => {
            const rented = rentals.some((r) => !r.returned_at);
            const cancel = (
              <Button variant="outline" className="h-12 flex-1" onClick={() => setDeleteOpen(false)} disabled={isDeleting}>
                {rented && !lostDeleteAllowed ? "닫기" : "취소"}
              </Button>
            );
            return (
              <div className="mt-2 space-y-4">
                {rented ? (
                  <div className="tone-danger flex items-start gap-2 rounded-[14px] p-4">
                    <AlertCircle className="mt-0.5 size-5 shrink-0" />
                    <p className="text-base">
                      {lostDeleteAllowed ? (
                        <>
                          &quot;{book.title}&quot;은(는) 지금 대출 중이에요.
                          <br />
                          잃어버린 책이면 반납하지 않고 분실로 처리해 삭제할 수 있어요.
                        </>
                      ) : (
                        "현재 대출 중인 도서는 삭제할 수 없습니다."
                      )}
                    </p>
                  </div>
                ) : (
                  <p className="text-lg text-muted-foreground">&quot;{book.title}&quot;을(를) 정말 삭제하시겠습니까?</p>
                )}
                {deleteError && <p className="text-sm text-ink-danger">{deleteError}</p>}
                <div className="flex gap-3">
                  {cancel}
                  {(!rented || lostDeleteAllowed) && (
                    <Button variant="destructive" className="h-12 flex-1" onClick={() => handleDelete(rented)} disabled={isDeleting}>
                      {isDeleting ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                      {rented ? "분실 처리 후 삭제" : "삭제"}
                    </Button>
                  )}
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* 도서 정보 수정 다이얼로그 */}
      <input ref={editFileRef} type="file" accept="image/*" className="hidden" onChange={handleEditUpload} />
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-xl">도서 정보 수정</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="flex gap-4">
              {/* 표지 */}
              <div className="flex shrink-0 flex-col items-center gap-2">
                {ef.cover_image ? (
                  <div className="relative">
                    <img src={ef.cover_image} alt="" className="h-32 w-24 rounded-md border border-line bg-secondary object-cover" />
                    <button
                      type="button"
                      className="icon-btn absolute -right-2 -top-2 flex size-7 items-center justify-center rounded-full border border-line bg-card"
                      onClick={() => setEf((p) => ({ ...p, cover_image: "" }))}
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => editFileRef.current?.click()}
                    disabled={isUploading}
                    className="icon-btn flex h-32 w-24 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-panel-border bg-panel transition-colors hover:border-line"
                  >
                    {isUploading ? (
                      <Loader2 className="size-5 animate-spin text-muted-foreground" />
                    ) : (
                      <>
                        <Camera className="size-5 text-muted-foreground" />
                        <span className="text-[10px] text-muted-foreground">표지</span>
                      </>
                    )}
                  </button>
                )}
                {ef.cover_image && (
                  <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => editFileRef.current?.click()} disabled={isUploading}>
                    변경
                  </Button>
                )}
              </div>
              {/* 기본 정보 */}
              <div className="min-w-0 flex-1 space-y-2.5">
                <div>
                  <label className="field-label">도서명 *</label>
                  <Input value={ef.title} onChange={(e) => setEf((p) => ({ ...p, title: e.target.value }))} className="h-10" />
                </div>
                <div>
                  <label className="field-label">저자</label>
                  <Input value={ef.author} onChange={(e) => setEf((p) => ({ ...p, author: e.target.value }))} className="h-10" />
                </div>
                <div>
                  <label className="field-label">출판사</label>
                  <Input value={ef.publisher} onChange={(e) => setEf((p) => ({ ...p, publisher: e.target.value }))} className="h-10" />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="field-label">서가</label>
                <select
                  value={ef.location_group}
                  onChange={(e) => setEf((p) => ({ ...p, location_group: e.target.value }))}
                  className="h-10 w-full rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:ring-[3px] focus-visible:ring-brand"
                >
                  <option value="">선택 안 함</option>
                  {shelfNames.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                  {ef.location_group && !shelfNames.includes(ef.location_group) && (
                    <option value={ef.location_group}>{ef.location_group}</option>
                  )}
                </select>
              </div>
              <div>
                <label className="field-label">상세 위치</label>
                <Input value={ef.location_detail} onChange={(e) => setEf((p) => ({ ...p, location_detail: e.target.value }))} className="h-10" placeholder="예: A-3" />
              </div>
            </div>

            <div>
              <label className="field-label">설명</label>
              <textarea
                value={ef.description}
                onChange={(e) => setEf((p) => ({ ...p, description: e.target.value }))}
                className="min-h-24 w-full rounded-lg border border-input bg-card px-3 py-2 text-base outline-none focus-visible:ring-[3px] focus-visible:ring-brand"
              />
            </div>

            {callScheme && <CallNumberInput value={callNumber} onChange={setCallNumber} scheme={callScheme} />}

            {arEnabled && <ArFieldsEditor value={arValues} onChange={setArValues} title={ef.title} />}

            {editError && <p className="text-sm text-ink-danger">{editError}</p>}

            <div className="flex gap-3">
              <Button variant="outline" className="h-11 flex-1" onClick={() => setEditOpen(false)} disabled={isSaving}>
                취소
              </Button>
              <Button className="h-11 flex-1 font-semibold" onClick={handleSaveEdit} disabled={isSaving || !ef.title.trim()}>
                {isSaving ? <Loader2 className="size-4 animate-spin" /> : null}저장
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
