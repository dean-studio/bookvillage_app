"use client";

import { useEffect, useState, useTransition, useCallback } from "react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Pager } from "@/components/ui/pager";
import {
  BookOpen,
  Users,
  TrendingUp,
  Clock,
  Trophy,
  Star,
  AlertTriangle,
  Loader2,
  PenLine,
  Search,
  Library,
  Sparkles,
  Candy,
  ArrowRight,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { getDashboardStats, getOverdueList } from "@/app/actions/stats";
import { getBooks, getNewBooks } from "@/app/actions/books";
import { getJellyRanking } from "@/app/actions/jelly";
function getDateRange(period: string) {
  const now = new Date();
  const end = now.toISOString().split("T")[0];
  let start: string;

  switch (period) {
    case "week": {
      const d = new Date(now);
      d.setDate(d.getDate() - d.getDay());
      start = d.toISOString().split("T")[0];
      break;
    }
    case "quarter": {
      const qMonth = Math.floor(now.getMonth() / 3) * 3;
      start = new Date(now.getFullYear(), qMonth, 1).toISOString().split("T")[0];
      break;
    }
    case "year":
      start = `${now.getFullYear()}-01-01`;
      break;
    default: // month
      start = new Date(now.getFullYear(), now.getMonth(), 1)
        .toISOString()
        .split("T")[0];
  }
  return { start, end };
}

type DashboardData = Awaited<ReturnType<typeof getDashboardStats>>;
type OverdueData = Awaited<ReturnType<typeof getOverdueList>>;

// 순위 표시: 1위만 강조색, 2~3위는 흰 동그라미, 나머지는 숫자만 (금·은·동 색은 쓰지 않는다)
function getRankBadge(rank: number) {
  if (rank === 1) return <Badge variant="brand">1위</Badge>;
  if (rank <= 3) return <Badge variant="secondary">{rank}위</Badge>;
  return <Badge variant="muted">{rank}위</Badge>;
}

const PERIOD_ITEMS = [
  { value: "week", label: "이번 주" },
  { value: "month", label: "이번 달" },
  { value: "quarter", label: "이번 분기" },
  { value: "year", label: "올해" },
];

// 숫자 카드 한 장 (눌러서 해당 목록으로 — 원래 동작)
function StatCard({
  label,
  value,
  sub,
  icon,
  danger,
  onClick,
}: {
  label: React.ReactNode;
  value: number;
  sub: React.ReactNode;
  icon: React.ReactNode;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <Card
      onClick={onClick}
      className="cursor-pointer gap-3 transition-colors hover:bg-accent active:scale-[0.99]"
    >
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <CardTitle className="text-sm leading-snug">{label}</CardTitle>
        <span className="shrink-0 text-muted-foreground">{icon}</span>
      </CardHeader>
      <CardContent>
        <div
          className={
            "num text-4xl md:text-5xl" +
            (danger && value > 0 ? " text-ink-danger" : "")
          }
        >
          {value}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{sub}</p>
      </CardContent>
    </Card>
  );
}

// 순위 표 한 장 (다독왕·인기 도서·독서록·젤리 공용 모양)
function RankCard({
  title,
  emptyText,
  isEmpty,
  heads,
  children,
}: {
  title: React.ReactNode;
  emptyText: string;
  isEmpty: boolean;
  heads: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {isEmpty ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            {emptyText}
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>{heads}</TableRow>
            </TableHeader>
            <TableBody>{children}</TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

export default function AdminDashboardPage() {
  const router = useRouter();
  const [period, setPeriod] = useState("month");
  const [stats, setStats] = useState<DashboardData>(null);
  const [overdue, setOverdue] = useState<OverdueData>([]);
  const [isPending, startTransition] = useTransition();

  // Jelly ranking
  type JellyRankItem = { user_id: string; name: string; dong_ho: string; balance: number; total_earned: number };
  const [jellyRanking, setJellyRanking] = useState<JellyRankItem[]>([]);

  // New books state
  type NewBookItem = { id: string; barcode: string; title: string; author: string; cover_image: string | null; location_group: string; location_detail: string; is_available: boolean; created_at: string; featured_until: string | null };
  const [newBooks, setNewBooks] = useState<NewBookItem[]>([]);
  const [isLoadingNewBooks, startLoadNewBooks] = useTransition();

  // Book list state
  type BookItem = { id: string; barcode: string; title: string; author: string; location_group: string; location_detail: string; is_available: boolean };
  const [bookSearch, setBookSearch] = useState("");
  const [debouncedBookSearch, setDebouncedBookSearch] = useState("");
  const [bookList, setBookList] = useState<BookItem[]>([]);
  const [bookPage, setBookPage] = useState(1);
  const [bookTotalPages, setBookTotalPages] = useState(1);
  const [bookTotalCount, setBookTotalCount] = useState(0);
  const [isLoadingBooks, startLoadBooks] = useTransition();

  useEffect(() => {
    startTransition(async () => {
      const { start, end } = getDateRange(period);
      const [statsData, overdueData] = await Promise.all([
        getDashboardStats(start, end),
        getOverdueList(),
      ]);
      setStats(statsData);
      setOverdue(overdueData);
    });
  }, [period]);

  useEffect(() => {
    startLoadNewBooks(async () => {
      const [newBooksData, jellyData] = await Promise.all([
        getNewBooks(),
        getJellyRanking(),
      ]);
      setNewBooks(newBooksData as NewBookItem[]);
      setJellyRanking(jellyData as JellyRankItem[]);
    });
  }, []);

  // Book list: debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedBookSearch(bookSearch);
      setBookPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [bookSearch]);

  const fetchBookList = useCallback(() => {
    startLoadBooks(async () => {
      const result = await getBooks({
        q: debouncedBookSearch || undefined,
        page: bookPage,
        limit: 50,
      });
      setBookList(result.books as BookItem[]);
      setBookTotalPages(result.totalPages);
      setBookTotalCount(result.totalCount);
    });
  }, [debouncedBookSearch, bookPage]);

  useEffect(() => {
    fetchBookList();
  }, [fetchBookList]);

  const periodLabel =
    period === "week"
      ? "이번 주"
      : period === "month"
        ? "이번 달"
        : period === "quarter"
          ? "이번 분기"
          : "올해";

  const oldestOverdue = overdue.reduce(
    (max, item) => Math.max(max, item.overdue_days),
    0
  );

  return (
    <div className="space-y-8">
      <div className="page-head mb-0!">
        <h1 className="page-title">대시보드</h1>
        <Select
          items={PERIOD_ITEMS}
          value={period}
          onValueChange={(v) => v && setPeriod(v)}
        >
          <SelectTrigger className="w-[140px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="week">이번 주</SelectItem>
            <SelectItem value="month">이번 달</SelectItem>
            <SelectItem value="quarter">이번 분기</SelectItem>
            <SelectItem value="year">올해</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {isPending && !stats ? (
        <div className="flex justify-center py-12">
          <Loader2 className="size-8 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <>
          {/* 챙길 일: 연체가 있을 때만 */}
          {overdue.length > 0 && (
            <div
              role="link"
              tabIndex={0}
              onClick={() => router.push("/admin/overdue")}
              onKeyDown={(e) => e.key === "Enter" && router.push("/admin/overdue")}
              className="tone-danger flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-2 rounded-[14px] px-4 py-3 md:px-5"
            >
              <AlertTriangle className="size-6 shrink-0" strokeWidth={1.75} />
              <p className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-1 font-bold">
                <span>
                  연체 <span className="num text-2xl">{overdue.length}</span>건
                </span>
                <span className="text-sm font-medium">
                  가장 오래된 연체 {oldestOverdue}일
                </span>
              </p>
              <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold">
                연체 내역
                <ArrowRight className="size-4" />
              </span>
            </div>
          )}

          {/* 통계 카드 */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
            <StatCard
              label={<>{periodLabel} 도서 대여 및 반납 현황</>}
              value={stats?.summary.total_rentals ?? 0}
              sub={<>반납 {stats?.summary.total_returns ?? 0}건</>}
              icon={<TrendingUp className="size-4" />}
              onClick={() => router.push("/admin/returns")}
            />
            <StatCard
              label="대여중 도서"
              value={stats?.summary.active_rentals ?? 0}
              sub="권 대여중"
              icon={<BookOpen className="size-4" />}
              onClick={() => router.push("/admin/rentals")}
            />
            <StatCard
              label="연체"
              value={stats?.summary.overdue_count ?? 0}
              sub="건 연체 중"
              icon={<Clock className="size-4" />}
              danger
              onClick={() => router.push("/admin/overdue")}
            />
            <StatCard
              label="신규 가입"
              value={stats?.summary.new_members ?? 0}
              sub={<>{periodLabel} 가입</>}
              icon={<Users className="size-4" />}
              onClick={() => router.push("/admin/residents")}
            />
          </div>

          {/* 연체 현황: 급한 것이 위 */}
          <section className="space-y-3">
            <h2 className="section-title flex items-center gap-2">
              <AlertTriangle className="size-5 text-ink-danger" />
              연체 현황 ({overdue.length}건)
            </h2>
            {overdue.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                현재 연체 도서가 없습니다.
              </p>
            ) : (
              <>
                {/* Desktop table */}
                <div className="sheet hidden px-4 py-1 md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>주민</TableHead>
                        <TableHead>도서명</TableHead>
                        <TableHead>반납 기한</TableHead>
                        <TableHead className="text-right">연체일</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {overdue.map((item) => (
                        <TableRow key={item.id}>
                          <TableCell>
                            <div
                              className="cursor-pointer font-semibold hover:underline"
                              onClick={() => router.push(`/admin/residents/${item.user_id}`)}
                            >
                              {item.user.name}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {item.user.dong_ho}
                            </div>
                          </TableCell>
                          <TableCell
                            className="cursor-pointer hover:underline"
                            onClick={() => router.push(`/admin/books/${item.book_id}`)}
                          >
                            {item.book.title}
                          </TableCell>
                          <TableCell className="text-muted-foreground tabular-nums">
                            {item.due_date}
                          </TableCell>
                          <TableCell className="text-right">
                            <Badge variant="destructive">
                              {item.overdue_days}일
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                {/* Mobile list */}
                <div className="sheet px-4 md:hidden">
                  {overdue.map((item) => (
                    <div key={item.id} className="list-row">
                      <div className="min-w-0">
                        <p
                          className="truncate font-semibold"
                          onClick={() => router.push(`/admin/residents/${item.user_id}`)}
                        >
                          {item.user.name}
                          <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                            {item.user.dong_ho}
                          </span>
                        </p>
                        <p
                          className="truncate text-sm text-muted-foreground"
                          onClick={() => router.push(`/admin/books/${item.book_id}`)}
                        >
                          {item.book.title}
                        </p>
                      </div>
                      <Badge variant="destructive">{item.overdue_days}일</Badge>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>

          {/* 랭킹 탭 */}
          <Tabs defaultValue="readers" className="min-w-0 gap-3">
            <div className="-mx-1 overflow-x-auto px-1 pb-1">
              <TabsList>
                <TabsTrigger value="readers" className="gap-1.5">
                  <Trophy className="size-4" />
                  다독왕
                </TabsTrigger>
                <TabsTrigger value="books" className="gap-1.5">
                  <Star className="size-4" />
                  인기 도서
                </TabsTrigger>
                <TabsTrigger value="reviewers" className="gap-1.5">
                  <PenLine className="size-4" />
                  독서록 작성자
                </TabsTrigger>
                <TabsTrigger value="jelly" className="gap-1.5">
                  <Candy className="size-4" />
                  젤리 랭킹
                </TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="readers">
              <RankCard
                title={<>{periodLabel} 다독왕 TOP 10</>}
                emptyText="해당 기간에 대출 기록이 없습니다."
                isEmpty={stats?.top_readers.length === 0}
                heads={
                  <>
                    <TableHead className="w-16">순위</TableHead>
                    <TableHead>이름</TableHead>
                    <TableHead className="hidden sm:table-cell">동/호수</TableHead>
                    <TableHead className="text-right">대출 수</TableHead>
                  </>
                }
              >
                {stats?.top_readers.map((reader, i) => (
                  <TableRow
                    key={i}
                    className="cursor-pointer"
                    onClick={() => router.push(`/admin/residents/${reader.user_id}`)}
                  >
                    <TableCell>{getRankBadge(i + 1)}</TableCell>
                    <TableCell className="font-semibold">{reader.user.name}</TableCell>
                    <TableCell className="hidden text-muted-foreground sm:table-cell">
                      {reader.user.dong_ho}
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {reader.rental_count}권
                    </TableCell>
                  </TableRow>
                ))}
              </RankCard>
            </TabsContent>

            <TabsContent value="books">
              <RankCard
                title={<>{periodLabel} 인기 도서 TOP 10</>}
                emptyText="해당 기간에 대출 기록이 없습니다."
                isEmpty={stats?.popular_books.length === 0}
                heads={
                  <>
                    <TableHead className="w-16">순위</TableHead>
                    <TableHead>도서명</TableHead>
                    <TableHead className="hidden sm:table-cell">저자</TableHead>
                    <TableHead className="text-right">대출 수</TableHead>
                  </>
                }
              >
                {stats?.popular_books.map((book, i) => (
                  <TableRow
                    key={i}
                    className="cursor-pointer"
                    onClick={() => router.push(`/admin/books/${book.book_id}`)}
                  >
                    <TableCell>{getRankBadge(i + 1)}</TableCell>
                    <TableCell className="font-semibold whitespace-normal">
                      {book.book.title}
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground sm:table-cell">
                      {book.book.author}
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {book.rental_count}회
                    </TableCell>
                  </TableRow>
                ))}
              </RankCard>
            </TabsContent>

            <TabsContent value="reviewers">
              <RankCard
                title={<>{periodLabel} 우수 독서록 작성자 TOP 10</>}
                emptyText="해당 기간에 독서록이 없습니다."
                isEmpty={stats?.top_reviewers.length === 0}
                heads={
                  <>
                    <TableHead className="w-16">순위</TableHead>
                    <TableHead>이름</TableHead>
                    <TableHead className="hidden sm:table-cell">동/호수</TableHead>
                    <TableHead className="text-right">독서록 수</TableHead>
                  </>
                }
              >
                {stats?.top_reviewers.map((reviewer, i) => (
                  <TableRow
                    key={i}
                    className="cursor-pointer"
                    onClick={() => router.push(`/admin/residents/${reviewer.user_id}`)}
                  >
                    <TableCell>{getRankBadge(i + 1)}</TableCell>
                    <TableCell className="font-semibold">{reviewer.user.name}</TableCell>
                    <TableCell className="hidden text-muted-foreground sm:table-cell">
                      {reviewer.user.dong_ho}
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {reviewer.report_count}편
                    </TableCell>
                  </TableRow>
                ))}
              </RankCard>
            </TabsContent>

            <TabsContent value="jelly">
              <RankCard
                title="젤리 랭킹 TOP 10"
                emptyText="젤리 적립 기록이 없습니다."
                isEmpty={jellyRanking.length === 0}
                heads={
                  <>
                    <TableHead className="w-16">순위</TableHead>
                    <TableHead>이름</TableHead>
                    <TableHead className="hidden sm:table-cell">동/호수</TableHead>
                    <TableHead className="text-right">잔액</TableHead>
                    <TableHead className="text-right">총 획득</TableHead>
                  </>
                }
              >
                {jellyRanking.map((item, i) => (
                  <TableRow
                    key={item.user_id}
                    className="cursor-pointer"
                    onClick={() => router.push(`/admin/residents/${item.user_id}`)}
                  >
                    <TableCell>{getRankBadge(i + 1)}</TableCell>
                    <TableCell className="font-semibold">{item.name}</TableCell>
                    <TableCell className="hidden text-muted-foreground sm:table-cell">
                      {item.dong_ho}
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {item.balance}
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground tabular-nums">
                      {item.total_earned}
                    </TableCell>
                  </TableRow>
                ))}
              </RankCard>
            </TabsContent>
          </Tabs>

          {/* 신작 도서 */}
          <section className="space-y-3">
            <h2 className="section-title flex items-center gap-2">
              <Sparkles className="size-4 fill-brand" />
              신작 도서
              {newBooks.length > 0 && (
                <span className="text-sm font-normal text-muted-foreground">
                  ({newBooks.length}권)
                </span>
              )}
            </h2>
            {isLoadingNewBooks && newBooks.length === 0 ? (
              <div className="flex justify-center py-6">
                <Loader2 className="size-6 animate-spin text-muted-foreground" />
              </div>
            ) : newBooks.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                신작 도서가 없습니다
              </p>
            ) : (
              <div className="flex gap-4 overflow-x-auto pb-2">
                {newBooks.map((b) => (
                  <div
                    key={b.id}
                    className="w-[132px] shrink-0 cursor-pointer transition-opacity hover:opacity-80"
                    onClick={() => router.push(`/admin/books/${b.id}`)}
                  >
                    {b.cover_image ? (
                      <img
                        src={b.cover_image}
                        alt={b.title}
                        className="h-[180px] w-full rounded-md border border-line bg-secondary object-cover"
                      />
                    ) : (
                      <div className="flex h-[180px] w-full items-center justify-center rounded-md border border-line bg-panel">
                        <BookOpen className="size-8 text-muted-foreground" strokeWidth={1.5} />
                      </div>
                    )}
                    <p className="mt-2 line-clamp-2 text-sm leading-tight font-semibold">{b.title}</p>
                    <p className="truncate text-xs text-muted-foreground">{b.author}</p>
                    <div className="mt-1.5 flex items-center gap-1">
                      <Badge variant={b.is_available ? "success" : "info"} className="text-[10px]">
                        {b.is_available ? "가능" : "대출 중"}
                      </Badge>
                      {b.featured_until && (
                        <Badge variant="warning" className="text-[10px]">
                          수동
                        </Badge>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 전체 도서 목록 */}
          <section className="space-y-3">
            <h2 className="section-title flex items-center gap-2">
              <Library className="size-4" />
              전체 도서 목록
              {bookTotalCount > 0 && (
                <span className="text-sm font-normal text-muted-foreground">
                  ({bookTotalCount}권)
                </span>
              )}
            </h2>
            <div className="relative">
              <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="제목 또는 저자 검색..."
                value={bookSearch}
                onChange={(e) => setBookSearch(e.target.value)}
                className="pl-10"
              />
            </div>
            {isLoadingBooks && bookList.length === 0 ? (
              <div className="flex justify-center py-8">
                <Loader2 className="size-6 animate-spin text-muted-foreground" />
              </div>
            ) : bookList.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                {debouncedBookSearch ? "검색 결과가 없습니다" : "등록된 도서가 없습니다"}
              </p>
            ) : (
              <>
                {/* Desktop table */}
                <div className="sheet hidden px-4 py-1 md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>제목</TableHead>
                        <TableHead>저자</TableHead>
                        <TableHead>서가 위치</TableHead>
                        <TableHead>바코드</TableHead>
                        <TableHead className="text-right">상태</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {bookList.map((b) => (
                        <TableRow
                          key={b.id}
                          className="cursor-pointer"
                          onClick={() => router.push(`/admin/books/${b.id}`)}
                        >
                          <TableCell className="max-w-[420px] truncate font-semibold">{b.title}</TableCell>
                          <TableCell className="max-w-[220px] truncate text-muted-foreground">{b.author}</TableCell>
                          <TableCell className="text-muted-foreground">
                            {b.location_group}{b.location_detail ? ` > ${b.location_detail}` : ""}
                          </TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground">{b.barcode}</TableCell>
                          <TableCell className="text-right">
                            <Badge variant={b.is_available ? "success" : "info"}>
                              {b.is_available ? "대출 가능" : "대출 중"}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                {/* Mobile list */}
                <div className="sheet px-4 md:hidden">
                  {bookList.map((b) => (
                    <div
                      key={b.id}
                      className="list-row cursor-pointer items-start"
                      onClick={() => router.push(`/admin/books/${b.id}`)}
                    >
                      <div className="min-w-0">
                        <p className="line-clamp-2 text-sm font-semibold">{b.title}</p>
                        <p className="truncate text-xs text-muted-foreground">{b.author}</p>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          <span className="font-mono">{b.barcode}</span>
                          {" · "}
                          {b.location_group}{b.location_detail ? ` > ${b.location_detail}` : ""}
                        </p>
                      </div>
                      <Badge variant={b.is_available ? "success" : "info"} className="text-xs">
                        {b.is_available ? "가능" : "대출 중"}
                      </Badge>
                    </div>
                  ))}
                </div>

                {/* 페이지네이션 */}
                {bookTotalPages > 1 && (
                  <Pager
                    page={bookPage}
                    totalPages={bookTotalPages}
                    onPrev={() => setBookPage((p) => Math.max(1, p - 1))}
                    onNext={() => setBookPage((p) => Math.min(bookTotalPages, p + 1))}
                    className="pt-2"
                  />
                )}
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}
