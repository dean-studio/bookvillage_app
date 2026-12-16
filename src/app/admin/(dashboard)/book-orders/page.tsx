"use client";

// 책 주문 — 교보문고에서 책 찾기 → 장바구니 → 구매 요청 → 요청 내역(날짜별, 수정 가능)
// 2026-12-15 대표님 요청. book_order_enabled === 'on' 인 사이트만 (메뉴도 그때만 보인다)

import { useEffect, useMemo, useState, useTransition } from "react";
import { Input } from "@/components/ui/input";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Search,
  Loader2,
  ShoppingCart,
  ExternalLink,
  Minus,
  Plus,
  Trash2,
  Check,
  Pencil,
  BookOpen,
  ClipboardList,
  X,
} from "lucide-react";
import {
  searchKyoboBooks,
  getCart,
  addToCart,
  updateItemQuantity,
  removeItem,
  submitPurchaseRequest,
  getPurchaseRequests,
  updatePurchaseRequest,
  deletePurchaseRequest,
  type KyoboSearchHit,
  type PurchaseItem,
  type PurchaseRequest,
  type PurchaseStatus,
} from "@/app/actions/book-orders";
import { kyoboDetailUrl, kyoboIsbnSearchUrl } from "@/lib/kyobo-search";
import { cn } from "@/lib/utils";

type Tab = "search" | "cart" | "requests";

const STATUS_LABEL: Record<PurchaseStatus, string> = {
  requested: "요청함",
  ordered: "주문함",
  received: "받음",
  canceled: "취소",
};
const STATUS_ORDER: PurchaseStatus[] = ["requested", "ordered", "received", "canceled"];

function won(n: number | null | undefined): string {
  return n == null ? "-" : `${n.toLocaleString("ko-KR")}원`;
}

function sumOf(items: PurchaseItem[]) {
  let kinds = 0, count = 0, sale = 0, list = 0;
  for (const it of items) {
    kinds += 1;
    count += it.quantity;
    sale += (it.sale_price ?? it.list_price ?? 0) * it.quantity;
    list += (it.list_price ?? it.sale_price ?? 0) * it.quantity;
  }
  return { kinds, count, sale, list };
}

function kstParts(iso: string) {
  const d = new Date(new Date(iso).toLocaleString("en-US", { timeZone: "Asia/Seoul" }));
  const days = ["일", "월", "화", "수", "목", "금", "토"];
  const date = `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 (${days[d.getDay()]})`;
  const h = d.getHours();
  const time = `${h < 12 ? "오전" : "오후"} ${h % 12 === 0 ? 12 : h % 12}:${String(d.getMinutes()).padStart(2, "0")}`;
  const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return { date, time, key };
}

function detailHref(pid: string | null, isbn: string | null, title: string): string {
  return kyoboDetailUrl(pid) ?? kyoboIsbnSearchUrl(isbn || title);
}

function Cover({ src, className }: { src: string | null; className?: string }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) {
    return (
      <div className={cn("flex items-center justify-center rounded-md border border-line bg-secondary text-muted-foreground", className)}>
        <BookOpen className="size-6" strokeWidth={1.5} />
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
      className={cn("rounded-md border border-line bg-card object-contain", className)}
    />
  );
}

function QtyStepper({ value, onChange, disabled }: { value: number; onChange: (n: number) => void; disabled?: boolean }) {
  return (
    <div className="flex items-center rounded-full border border-line bg-card">
      <button
        type="button"
        className="icon-btn flex size-9 items-center justify-center rounded-full hover:bg-secondary disabled:opacity-30"
        onClick={() => onChange(value - 1)}
        disabled={disabled || value <= 1}
        aria-label="한 권 빼기"
      >
        <Minus className="size-4" />
      </button>
      <span className="num w-8 text-center tabular-nums">{value}</span>
      <button
        type="button"
        className="icon-btn flex size-9 items-center justify-center rounded-full hover:bg-secondary disabled:opacity-30"
        onClick={() => onChange(value + 1)}
        disabled={disabled || value >= 99}
        aria-label="한 권 더"
      >
        <Plus className="size-4" />
      </button>
    </div>
  );
}

export default function AdminBookOrdersPage() {
  const [tab, setTab] = useState<Tab>("search");

  // 검색
  const [keyword, setKeyword] = useState("");
  const [lastKeyword, setLastKeyword] = useState("");
  const [results, setResults] = useState<KyoboSearchHit[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [searched, setSearched] = useState(false);
  const [addingPid, setAddingPid] = useState<string | null>(null);
  const [toast, setToast] = useState("");

  // 장바구니
  const [cart, setCart] = useState<PurchaseItem[]>([]);
  const [cartLoading, setCartLoading] = useState(true);
  const [memo, setMemo] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isSubmitting, startSubmit] = useTransition();
  const [busyItem, setBusyItem] = useState<string | null>(null);

  // 요청 내역
  const [requests, setRequests] = useState<PurchaseRequest[]>([]);
  const [reqLoading, setReqLoading] = useState(true);
  const [editId, setEditId] = useState<string | null>(null);
  const [editMemo, setEditMemo] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<PurchaseRequest | null>(null);
  const [isDeleting, startDelete] = useTransition();

  function loadCart() {
    setCartLoading(true);
    getCart().then((c) => {
      setCart(c);
      setCartLoading(false);
    });
  }
  function loadRequests() {
    setReqLoading(true);
    getPurchaseRequests().then((r) => {
      setRequests(r);
      setReqLoading(false);
    });
  }

  // 첫 불러오기 (로딩 표시는 처음부터 켜져 있다)
  useEffect(() => {
    getCart().then((c) => {
      setCart(c);
      setCartLoading(false);
    });
    getPurchaseRequests().then((r) => {
      setRequests(r);
      setReqLoading(false);
    });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  const cartSum = useMemo(() => sumOf(cart), [cart]);
  const cartCountByPid = useMemo(() => {
    const m: Record<string, number> = {};
    for (const it of cart) if (it.kyobo_pid) m[it.kyobo_pid] = (m[it.kyobo_pid] ?? 0) + it.quantity;
    return m;
  }, [cart]);

  async function runSearch(nextPage = 1) {
    const q = (nextPage === 1 ? keyword : lastKeyword).trim();
    if (!q) return;
    setSearching(true);
    setSearchError("");
    const r = await searchKyoboBooks(q, nextPage);
    setSearching(false);
    setSearched(true);
    if (!r.success || !r.data) {
      setSearchError(r.error ?? "검색에 실패했습니다.");
      if (nextPage === 1) setResults([]);
      setHasMore(false);
      return;
    }
    const { books, hasMore: more } = r.data;
    setLastKeyword(q);
    setPage(nextPage);
    setHasMore(more);
    setResults((prev) => {
      if (nextPage === 1) return books;
      const seen = new Set(prev.map((b) => b.pid));
      return [...prev, ...books.filter((b) => !seen.has(b.pid))];
    });
  }

  async function handleAdd(b: KyoboSearchHit) {
    setAddingPid(b.pid);
    const r = await addToCart(b);
    setAddingPid(null);
    if (!r.success) {
      setToast(r.error ?? "담지 못했습니다.");
      return;
    }
    setToast(`장바구니에 담았어요 · ${b.title}`);
    loadCart();
  }

  async function changeQty(item: PurchaseItem, q: number, after: () => void) {
    const next = Math.min(99, Math.max(1, q));
    if (next === item.quantity) return;
    setBusyItem(item.id);
    await updateItemQuantity(item.id, next);
    setBusyItem(null);
    after();
  }

  async function dropItem(item: PurchaseItem, after: () => void) {
    setBusyItem(item.id);
    await removeItem(item.id);
    setBusyItem(null);
    after();
  }

  function handleSubmit() {
    startSubmit(async () => {
      const r = await submitPurchaseRequest(memo);
      setConfirmOpen(false);
      if (!r.success) {
        setToast(r.error ?? "구매 요청을 보내지 못했습니다.");
        return;
      }
      setMemo("");
      setToast("구매 요청을 보냈어요");
      loadCart();
      loadRequests();
      setResults((prev) => prev.map((b) => ({ ...b, inCart: 0 })));
      setTab("requests");
    });
  }

  async function setStatus(req: PurchaseRequest, status: PurchaseStatus) {
    if (req.status === status) return;
    setRequests((prev) => prev.map((r) => (r.id === req.id ? { ...r, status } : r)));
    const r = await updatePurchaseRequest(req.id, { status });
    if (!r.success) {
      setToast(r.error ?? "저장하지 못했습니다.");
      loadRequests();
    }
  }

  async function saveMemo(req: PurchaseRequest) {
    await updatePurchaseRequest(req.id, { memo: editMemo });
    setRequests((prev) => prev.map((r) => (r.id === req.id ? { ...r, memo: editMemo.trim() } : r)));
  }

  function handleDelete() {
    if (!deleteTarget) return;
    startDelete(async () => {
      await deletePurchaseRequest(deleteTarget.id);
      setDeleteTarget(null);
      setEditId(null);
      loadRequests();
    });
  }

  // 요청 내역: 날짜별 묶음 (최신 먼저)
  const groups = useMemo(() => {
    const out: { key: string; date: string; items: PurchaseRequest[] }[] = [];
    for (const r of requests) {
      const p = kstParts(r.created_at);
      const last = out[out.length - 1];
      if (last && last.key === p.key) last.items.push(r);
      else out.push({ key: p.key, date: p.date, items: [r] });
    }
    return out;
  }, [requests]);

  const openCount = requests.filter((r) => r.status === "requested" || r.status === "ordered").length;

  return (
    <div>
      <div className="page-head">
        <h1 className="page-title">책 주문</h1>
      </div>

      {/* 탭 */}
      <div className="mb-5 flex flex-wrap gap-2" role="tablist">
        {(
          [
            { id: "search", label: "책 찾기", icon: Search, badge: 0 },
            { id: "cart", label: "장바구니", icon: ShoppingCart, badge: cartSum.count },
            { id: "requests", label: "요청 내역", icon: ClipboardList, badge: openCount },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn("chip min-h-11 gap-1.5 px-4 text-base", tab === t.id && "chip-on")}
          >
            <t.icon className="size-4" />
            {t.label}
            {t.badge > 0 && <span className="num tabular-nums opacity-80">{t.badge}</span>}
          </button>
        ))}
      </div>

      {/* ───────── 책 찾기 ───────── */}
      {tab === "search" && (
        <div className="space-y-5">
          <form
            className="panel flex gap-2 p-4"
            onSubmit={(e) => {
              e.preventDefault();
              runSearch(1);
            }}
          >
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="책 제목, 저자, 출판사, ISBN"
              className="min-w-0 flex-1"
              autoFocus
            />
            <Button type="submit" disabled={searching || !keyword.trim()}>
              {searching && page === 1 ? <Loader2 className="mr-1 size-4 animate-spin" /> : <Search className="mr-1 size-4" />}
              검색
            </Button>
          </form>
          <p className="-mt-2 text-xs text-muted-foreground">
            교보문고 검색 결과예요. 가격·배송 안내는 검색한 때의 교보 기준이고, 실제 주문 금액은 달라질 수 있어요.
          </p>

          {searchError && <p className="text-sm font-semibold text-ink-danger">{searchError}</p>}

          {searched && !searching && results.length === 0 && !searchError && (
            <p className="py-10 text-center text-muted-foreground">검색 결과가 없어요. 다른 낱말로 찾아보세요.</p>
          )}

          {results.length > 0 && (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {results.map((b) => {
                const available = b.stock === "available";
                const inCart = cartCountByPid[b.pid] ?? 0;
                return (
                  <li key={b.pid} className="panel flex gap-3 p-3">
                    <Cover src={b.coverUrl} className="h-32 w-22 shrink-0" />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <p className="line-clamp-2 font-bold leading-snug">{b.title}</p>
                      <p className="mt-0.5 truncate text-sm text-muted-foreground">{b.author || "저자 정보 없음"}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {[b.publisher, b.pubDate, b.category !== "국내도서" ? b.category : null].filter(Boolean).join(" · ")}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                        {b.salePrice != null && <span className="font-bold tabular-nums">{won(b.salePrice)}</span>}
                        {b.listPrice != null && b.salePrice != null && b.listPrice > b.salePrice && (
                          <s className="text-xs text-muted-foreground tabular-nums">{won(b.listPrice)}</s>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1.5 text-xs">
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 font-semibold",
                            available ? "border-transparent bg-pastel-sage text-black" : "border-line bg-secondary text-muted-foreground"
                          )}
                        >
                          {available ? `재고 있음 · ${b.stockLabel}` : b.stockLabel}
                        </span>
                        {b.owned > 0 && (
                          <span className="rounded-full border border-transparent bg-pastel-yellow px-2 py-0.5 font-semibold text-black">
                            우리 도서관에 {b.owned}권 있음
                          </span>
                        )}
                      </div>
                      <div className="mt-auto flex flex-wrap gap-2 pt-2">
                        <a
                          href={detailHref(b.pid, b.isbn, b.title)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
                        >
                          <ExternalLink className="mr-1 size-3.5" />
                          자세히 보기
                        </a>
                        <Button size="sm" onClick={() => handleAdd(b)} disabled={!available || addingPid === b.pid}>
                          {addingPid === b.pid ? (
                            <Loader2 className="mr-1 size-3.5 animate-spin" />
                          ) : (
                            <ShoppingCart className="mr-1 size-3.5" />
                          )}
                          {inCart > 0 ? `담기 (${inCart}권 담김)` : "장바구니 담기"}
                        </Button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {hasMore && results.length > 0 && (
            <div className="flex justify-center">
              <Button variant="outline" onClick={() => runSearch(page + 1)} disabled={searching}>
                {searching ? <Loader2 className="mr-1 size-4 animate-spin" /> : null}
                더 보기
              </Button>
            </div>
          )}
        </div>
      )}

      {/* ───────── 장바구니 ───────── */}
      {tab === "cart" && (
        <div className="space-y-5">
          {cartLoading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="size-6 animate-spin text-muted-foreground" />
            </div>
          ) : cart.length === 0 ? (
            <div className="panel flex flex-col items-center gap-3 py-12 text-center">
              <ShoppingCart className="size-8 text-muted-foreground" strokeWidth={1.5} />
              <p className="font-semibold">장바구니가 비어 있어요</p>
              <Button variant="outline" onClick={() => setTab("search")}>
                <Search className="mr-1 size-4" />책 찾으러 가기
              </Button>
            </div>
          ) : (
            <>
              <ul className="panel divide-y divide-hairline p-0">
                {cart.map((it) => (
                  <li key={it.id} className="flex flex-wrap items-center gap-3 p-3">
                    <Cover src={it.cover_url} className="h-20 w-14 shrink-0" />
                    <div className="min-w-0 flex-1 basis-48">
                      <a
                        href={detailHref(it.kyobo_pid, it.isbn, it.title)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="line-clamp-2 font-bold leading-snug hover:underline"
                      >
                        {it.title}
                      </a>
                      <p className="truncate text-sm text-muted-foreground">
                        {[it.author, it.publisher].filter(Boolean).join(" · ")}
                      </p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {won(it.sale_price)} {it.stock_label ? `· ${it.stock_label}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <QtyStepper value={it.quantity} disabled={busyItem === it.id} onChange={(q) => changeQty(it, q, loadCart)} />
                      <span className="w-24 text-right font-bold tabular-nums">
                        {won((it.sale_price ?? it.list_price ?? 0) * it.quantity)}
                      </span>
                      <button
                        type="button"
                        onClick={() => dropItem(it, loadCart)}
                        disabled={busyItem === it.id}
                        className="icon-btn flex size-9 items-center justify-center rounded-full hover:bg-pastel-pink hover:text-black"
                        title="빼기"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="panel space-y-4 p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-muted-foreground">
                    {cartSum.kinds}종 · {cartSum.count}권
                  </span>
                  <span className="text-right">
                    <span className="text-sm text-muted-foreground">교보 판매가 합계 </span>
                    <b className="text-xl tabular-nums">{won(cartSum.sale)}</b>
                    {cartSum.list > cartSum.sale && (
                      <span className="block text-xs text-muted-foreground tabular-nums">정가 합계 {won(cartSum.list)}</span>
                    )}
                  </span>
                </div>
                <div>
                  <label className="field-label text-xs!" htmlFor="order-memo">
                    요청 메모 (선택)
                  </label>
                  <textarea
                    id="order-memo"
                    value={memo}
                    onChange={(e) => setMemo(e.target.value)}
                    rows={2}
                    maxLength={1000}
                    placeholder="예: 12월 예산 30만 원 안에서, 어린이 서가용"
                    className="w-full rounded-md border border-input bg-card px-3 py-2 text-base"
                  />
                </div>
                <Button size="lg" className="w-full" onClick={() => setConfirmOpen(true)}>
                  <Check className="mr-1 size-5" />
                  구매 요청하기
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {/* ───────── 요청 내역 ───────── */}
      {tab === "requests" && (
        <div className="space-y-6">
          {reqLoading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="size-6 animate-spin text-muted-foreground" />
            </div>
          ) : requests.length === 0 ? (
            <p className="py-10 text-center text-muted-foreground">아직 보낸 구매 요청이 없어요.</p>
          ) : (
            groups.map((g) => (
              <section key={g.key} className="space-y-3">
                <h2 className="section-title">{g.date}</h2>
                {g.items.map((req) => {
                  const s = sumOf(req.items);
                  const editing = editId === req.id;
                  const { time } = kstParts(req.created_at);
                  return (
                    <article key={req.id} className={cn("panel space-y-3 p-4", req.status === "canceled" && "opacity-60")}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-bold">
                            {time} 요청{req.requester ? ` · ${req.requester}` : ""}
                          </p>
                          <p className="text-sm text-muted-foreground tabular-nums">
                            {s.kinds}종 · {s.count}권 · 판매가 합계 {won(s.sale)}
                            {s.list > s.sale ? ` (정가 ${won(s.list)})` : ""}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {STATUS_ORDER.map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => setStatus(req, st)}
                              className={cn("chip min-h-9 px-3 text-sm", req.status === st && "chip-on")}
                              aria-pressed={req.status === st}
                            >
                              {STATUS_LABEL[st]}
                            </button>
                          ))}
                        </div>
                      </div>

                      <ul className="divide-y divide-hairline rounded-md border border-line">
                        {req.items.length === 0 && <li className="p-3 text-sm text-muted-foreground">책이 없어요.</li>}
                        {req.items.map((it) => (
                          <li key={it.id} className="flex flex-wrap items-center gap-3 p-2.5">
                            <Cover src={it.cover_url} className="h-14 w-10 shrink-0" />
                            <div className="min-w-0 flex-1 basis-40">
                              <a
                                href={detailHref(it.kyobo_pid, it.isbn, it.title)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="line-clamp-1 font-semibold hover:underline"
                              >
                                {it.title}
                              </a>
                              <p className="truncate text-xs text-muted-foreground">
                                {[it.author, it.publisher, it.isbn].filter(Boolean).join(" · ")}
                              </p>
                            </div>
                            {editing ? (
                              <div className="flex items-center gap-2">
                                <QtyStepper
                                  value={it.quantity}
                                  disabled={busyItem === it.id}
                                  onChange={(q) => changeQty(it, q, loadRequests)}
                                />
                                <button
                                  type="button"
                                  onClick={() => dropItem(it, loadRequests)}
                                  disabled={busyItem === it.id}
                                  className="icon-btn flex size-9 items-center justify-center rounded-full hover:bg-pastel-pink hover:text-black"
                                  title="이 책 빼기"
                                >
                                  <X className="size-4" />
                                </button>
                              </div>
                            ) : (
                              <span className="text-sm tabular-nums">
                                {it.quantity}권 · {won((it.sale_price ?? it.list_price ?? 0) * it.quantity)}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>

                      {editing ? (
                        <div className="space-y-2">
                          <label className="field-label text-xs!" htmlFor={`memo-${req.id}`}>
                            요청 메모
                          </label>
                          <textarea
                            id={`memo-${req.id}`}
                            value={editMemo}
                            onChange={(e) => setEditMemo(e.target.value)}
                            rows={2}
                            maxLength={1000}
                            className="w-full rounded-md border border-input bg-card px-3 py-2 text-base"
                          />
                          <div className="flex flex-wrap justify-between gap-2">
                            <Button variant="destructive" size="sm" onClick={() => setDeleteTarget(req)}>
                              <Trash2 className="mr-1 size-3.5" />
                              요청 삭제
                            </Button>
                            <Button
                              size="sm"
                              onClick={async () => {
                                await saveMemo(req);
                                setEditId(null);
                              }}
                            >
                              <Check className="mr-1 size-3.5" />
                              수정 끝
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <p className="min-w-0 flex-1 whitespace-pre-wrap text-sm text-muted-foreground">
                            {req.memo || ""}
                          </p>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setEditId(req.id);
                              setEditMemo(req.memo);
                            }}
                          >
                            <Pencil className="mr-1 size-3.5" />
                            수정
                          </Button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </section>
            ))
          )}
        </div>
      )}

      {/* 알림 */}
      {toast && (
        <div className="fixed inset-x-0 bottom-6 z-50 flex justify-center px-4" role="status">
          <div className="max-w-md truncate rounded-full border border-line bg-foreground px-4 py-2 text-sm font-semibold text-background shadow-lg">
            {toast}
          </div>
        </div>
      )}

      {/* 구매 요청 확인 */}
      <Dialog open={confirmOpen} onOpenChange={(o) => !isSubmitting && setConfirmOpen(o)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-xl">구매 요청</DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground">
            {cartSum.kinds}종 {cartSum.count}권 (판매가 합계 {won(cartSum.sale)})을 구매 요청할까요?
          </p>
          <div className="flex gap-3">
            <Button variant="outline" className="h-11 flex-1" onClick={() => setConfirmOpen(false)} disabled={isSubmitting}>
              취소
            </Button>
            <Button className="h-11 flex-1" onClick={handleSubmit} disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="mr-1 size-4 animate-spin" /> : <Check className="mr-1 size-4" />}
              요청하기
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* 요청 삭제 확인 */}
      <Dialog open={!!deleteTarget} onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-xl">요청 삭제</DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground">
            이 구매 요청과 안에 든 책 {deleteTarget?.items.length ?? 0}종을 지울까요? 되돌릴 수 없어요.
          </p>
          <div className="flex gap-3">
            <Button variant="outline" className="h-11 flex-1" onClick={() => setDeleteTarget(null)} disabled={isDeleting}>
              취소
            </Button>
            <Button variant="destructive" className="h-11 flex-1" onClick={handleDelete} disabled={isDeleting}>
              {isDeleting ? <Loader2 className="mr-1 size-4 animate-spin" /> : <Trash2 className="mr-1 size-4" />}
              삭제
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
