"use client";

import { useState, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Trophy,
  Star,
  PenLine,
  Candy,
  Loader2,
  Search,
  GraduationCap,
} from "lucide-react";
import { getDashboardStats } from "@/app/actions/stats";
import { getJellyRankingByPeriod } from "@/app/actions/jelly";
import { getPublicSettings } from "@/app/actions/settings";
import { getArPointRanking, type ArRankItem } from "@/app/actions/academy";
import { isAcademy, isFlagOn } from "@/lib/site-mode";
import { getKSTDateString } from "@/lib/date";

type DashboardData = NonNullable<Awaited<ReturnType<typeof getDashboardStats>>>;
type JellyRankItem = Awaited<ReturnType<typeof getJellyRankingByPeriod>>[number];

function getDefaultRange() {
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - 30);
  return {
    start: start.toISOString().split("T")[0],
    end: end.toISOString().split("T")[0],
  };
}

/** AR 탭 전용 기간 초기값: 한국 시간 오늘과 30일 전 (다른 탭의 getDefaultRange 는 그대로 둔다) */
function getKSTDefaultRange() {
  const end = getKSTDateString();
  const [y, m, d] = end.split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 1, d - 30)).toISOString().split("T")[0];
  return { start, end };
}

/** 순위 숫자: 1~3위만 강조색 동그라미(1위 진하게, 2·3위 연하게), 나머지는 숫자만 */
function RankNum({ rank }: { rank: number }) {
  return (
    <span
      aria-label={`${rank}위`}
      className={cn(
        "num flex size-10 shrink-0 items-center justify-center rounded-full text-xl",
        rank === 1 && "border border-line bg-brand text-brand-foreground",
        (rank === 2 || rank === 3) && "border border-line bg-brand-soft text-black",
        rank > 3 && "text-muted-foreground",
      )}
    >
      {rank}
    </span>
  );
}

type RankCol = { label: string; value: string };

/** 순위표 머리줄 (태블릿 이상에서만) */
function RankHead({ name, sub, cols = [], value }: { name: string; sub: string; cols?: string[]; value: string }) {
  return (
    <div className="hidden items-center gap-4 border-b border-line px-2 pb-2 text-[0.8125rem] font-bold md:flex">
      <span className="w-10 shrink-0 text-center">순위</span>
      <span className="min-w-0 flex-1">
        {name} <span className="font-normal text-muted-foreground">· {sub}</span>
      </span>
      {cols.map((c) => (
        <span key={c} className="w-24 shrink-0 text-right">
          {c}
        </span>
      ))}
      <span className="w-28 shrink-0 text-right">{value}</span>
    </div>
  );
}

/** 순위 한 줄: 순위 숫자 · 이름(둘째 줄 보조) · 값. 줄 전체를 누르면 상세로 간다 */
function RankRow({
  rank,
  name,
  sub,
  cols = [],
  value,
  unit,
  onClick,
}: {
  rank: number;
  name: string;
  sub?: string | null;
  cols?: RankCol[];
  value: string | number;
  unit?: string;
  onClick: () => void;
}) {
  return (
    <div
      className={cn(
        "flex min-h-14 cursor-pointer items-center gap-4 border-b border-hairline px-2 py-2.5 transition-colors last:border-b-0 hover:bg-secondary active:bg-accent",
        rank === 1 && "py-3.5",
      )}
      onClick={onClick}
    >
      <RankNum rank={rank} />
      <div className="min-w-0 flex-1">
        <p className={cn("truncate font-semibold", rank === 1 && "text-lg font-extrabold tracking-[-0.03em]")}>{name}</p>
        <p className="truncate text-sm text-muted-foreground">
          {sub}
          {cols.length > 0 && <span className="md:hidden"> · {cols[0].value}</span>}
        </p>
      </div>
      {cols.map((c) => (
        <span key={c.label} className="hidden w-24 shrink-0 text-right text-sm tabular-nums md:block">
          {c.value}
        </span>
      ))}
      <span className="w-auto shrink-0 text-right md:w-28">
        <span className={cn("num", rank <= 3 ? "text-2xl" : "text-xl")}>{value}</span>
        {unit && <span className="ml-0.5 text-sm text-muted-foreground">{unit}</span>}
      </span>
    </div>
  );
}

function RankEmpty({ children, danger }: { children: React.ReactNode; danger?: boolean }) {
  return (
    <p className={cn("py-10 text-center text-sm", danger ? "font-semibold text-ink-danger" : "text-muted-foreground")}>
      {children}
    </p>
  );
}

export default function AdminRankingsPage() {
  const router = useRouter();
  const defaults = getDefaultRange();
  const [startDate, setStartDate] = useState(defaults.start);
  const [endDate, setEndDate] = useState(defaults.end);
  const [stats, setStats] = useState<DashboardData | null>(null);
  const [jellyRanking, setJellyRanking] = useState<JellyRankItem[]>([]);
  const [isPending, startTransition] = useTransition();

  // 학원 모드 + AR 사용(ar_enabled === 'on')일 때만 "AR 포인트" 탭. 아니면 기존 4개 탭 그대로
  const [arTab, setArTab] = useState(false);
  // AR 탭 기간: 처음엔 한국 시간 기준 최근 30일, "조회"를 누르면 위 기간 입력값을 따른다
  const [period, setPeriod] = useState(getKSTDefaultRange);
  const [arGroup, setArGroup] = useState("");
  const [arRanking, setArRanking] = useState<ArRankItem[]>([]);
  const [arClasses, setArClasses] = useState<string[]>([]);
  const [arError, setArError] = useState("");
  const [isArPending, startArTransition] = useTransition();

  useEffect(() => {
    let alive = true;
    getPublicSettings()
      .then((s) => {
        if (alive) setArTab(isAcademy(s.site_type) && isFlagOn(s, "ar_enabled"));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!arTab) return;
    startArTransition(async () => {
      const res = await getArPointRanking({ startDate: period.start, endDate: period.end, group: arGroup || undefined });
      if (res.success && res.data) {
        setArRanking(res.data.items);
        setArClasses(res.data.classes);
        setArError("");
      } else {
        setArRanking([]);
        setArError(res.error || "AR 포인트 랭킹을 불러오지 못했습니다.");
      }
    });
  }, [arTab, period, arGroup]);

  function fetchData(start: string, end: string) {
    startTransition(async () => {
      const [statsData, jellyData] = await Promise.all([
        getDashboardStats(start, end),
        getJellyRankingByPeriod(start, end),
      ]);
      if (statsData) setStats(statsData);
      setJellyRanking(jellyData);
    });
  }

  useEffect(() => {
    fetchData(startDate, endDate);
  }, []);

  function handleSearch() {
    if (!startDate || !endDate) return;
    searchPeriod(startDate, endDate);
  }

  // 조회·빠른 기간 버튼: 기존 탭 조회 + AR 탭 기간도 같이 맞춘다 (처음 열 때는 AR 탭만 한국 시간 초기값)
  function searchPeriod(start: string, end: string) {
    setPeriod((p) => (p.start === start && p.end === end ? p : { start, end }));
    fetchData(start, end);
  }

  const periodLabel = `${startDate} ~ ${endDate}`;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1 className="page-title">랭킹</h1>
          <p className="page-desc tabular-nums">{periodLabel}</p>
        </div>
      </div>

      <div className="max-w-5xl space-y-6">
        {/* Date Range Filter */}
        <div className="panel space-y-3 p-4">
          <div className="flex flex-wrap gap-2">
            {[
              { label: "최근 1주", days: 7 },
              { label: "최근 1개월", days: 30 },
              { label: "최근 3개월", days: 90 },
              { label: "최근 6개월", days: 180 },
              { label: "올해", days: -1 },
            ].map(({ label, days }) => (
              <button
                key={label}
                type="button"
                className="chip shrink-0 hover:bg-accent"
                onClick={() => {
                  const end = new Date();
                  let start: Date;
                  if (days === -1) {
                    start = new Date(end.getFullYear(), 0, 1);
                  } else {
                    start = new Date();
                    start.setDate(start.getDate() - days);
                  }
                  const s = start.toISOString().split("T")[0];
                  const e = end.toISOString().split("T")[0];
                  setStartDate(s);
                  setEndDate(e);
                  searchPeriod(s, e);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="grid flex-1 grid-cols-2 gap-3">
              <div className="min-w-0">
                <label className="field-label">시작일</label>
                <Input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div className="min-w-0">
                <label className="field-label">종료일</label>
                <Input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </div>
            <Button onClick={handleSearch} disabled={isPending} className="w-full sm:w-auto">
              {isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Search className="size-4" />
              )}
              조회
            </Button>
          </div>
        </div>

        {isPending && !stats ? (
          <div className="flex justify-center py-12">
            <Loader2 className="size-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <Tabs defaultValue="readers" className="gap-4">
            <div>
              <TabsList className="!h-12 w-full sm:w-fit">
                <TabsTrigger value="readers" className="!px-1 sm:!px-5">
                  <Trophy className="hidden size-4 min-[420px]:block" />
                  <span className="hidden sm:inline">다독왕</span>
                  <span className="sm:hidden">다독</span>
                </TabsTrigger>
                <TabsTrigger value="books" className="!px-1 sm:!px-5">
                  <Star className="hidden size-4 min-[420px]:block" />
                  <span className="hidden sm:inline">인기 도서</span>
                  <span className="sm:hidden">인기</span>
                </TabsTrigger>
                <TabsTrigger value="reviewers" className="!px-1 sm:!px-5">
                  <PenLine className="hidden size-4 min-[420px]:block" />
                  <span className="hidden sm:inline">독서록</span>
                  <span className="sm:hidden">독서록</span>
                </TabsTrigger>
                <TabsTrigger value="jelly" className="!px-1 sm:!px-5">
                  <Candy className="hidden size-4 min-[420px]:block" />
                  <span className="hidden sm:inline">젤리</span>
                  <span className="sm:hidden">젤리</span>
                </TabsTrigger>
                {arTab && (
                  <TabsTrigger value="ar" className="!px-1 sm:!px-5">
                    <GraduationCap className="hidden size-4 min-[420px]:block" />
                    <span className="hidden sm:inline">AR 포인트</span>
                    <span className="sm:hidden">AR</span>
                  </TabsTrigger>
                )}
              </TabsList>
            </div>

            {/* 다독왕 */}
            <TabsContent value="readers" className="sheet p-3 sm:p-5">
              {!stats || stats.top_readers.length === 0 ? (
                <RankEmpty>해당 기간에 대출 기록이 없습니다.</RankEmpty>
              ) : (
                <>
                  <RankHead name="이름" sub="동/호수" value="대출 수" />
                  {stats.top_readers.map((reader, i) => (
                    <RankRow
                      key={reader.user_id}
                      rank={i + 1}
                      name={reader.user.name}
                      sub={reader.user.dong_ho}
                      value={reader.rental_count}
                      unit="권"
                      onClick={() => router.push(`/admin/residents/${reader.user_id}`)}
                    />
                  ))}
                </>
              )}
            </TabsContent>

            {/* 인기 도서 */}
            <TabsContent value="books" className="sheet p-3 sm:p-5">
              {!stats || stats.popular_books.length === 0 ? (
                <RankEmpty>해당 기간에 대출 기록이 없습니다.</RankEmpty>
              ) : (
                <>
                  <RankHead name="도서명" sub="저자" value="대출 수" />
                  {stats.popular_books.map((book, i) => (
                    <RankRow
                      key={book.book_id}
                      rank={i + 1}
                      name={book.book.title}
                      sub={book.book.author}
                      value={book.rental_count}
                      unit="회"
                      onClick={() => router.push(`/admin/books/${book.book_id}`)}
                    />
                  ))}
                </>
              )}
            </TabsContent>

            {/* 독서록 작성자 */}
            <TabsContent value="reviewers" className="sheet p-3 sm:p-5">
              {!stats || stats.top_reviewers.length === 0 ? (
                <RankEmpty>해당 기간에 독서록이 없습니다.</RankEmpty>
              ) : (
                <>
                  <RankHead name="이름" sub="동/호수" value="독서록 수" />
                  {stats.top_reviewers.map((reviewer, i) => (
                    <RankRow
                      key={reviewer.user_id}
                      rank={i + 1}
                      name={reviewer.user.name}
                      sub={reviewer.user.dong_ho}
                      value={reviewer.report_count}
                      unit="편"
                      onClick={() => router.push(`/admin/residents/${reviewer.user_id}`)}
                    />
                  ))}
                </>
              )}
            </TabsContent>

            {/* 젤리 랭킹 */}
            <TabsContent value="jelly" className="sheet p-3 sm:p-5">
              {jellyRanking.length === 0 ? (
                <RankEmpty>해당 기간에 젤리 적립 기록이 없습니다.</RankEmpty>
              ) : (
                <>
                  <RankHead name="이름" sub="동/호수" value="획득 젤리" />
                  {jellyRanking.map((item, i) => (
                    <RankRow
                      key={item.user_id}
                      rank={i + 1}
                      name={item.name}
                      sub={item.dong_ho}
                      value={item.earned}
                      unit="젤리"
                      onClick={() => router.push(`/admin/residents/${item.user_id}`)}
                    />
                  ))}
                </>
              )}
            </TabsContent>

            {/* AR 포인트 (학원 + AR 사용일 때만) */}
            {arTab && (
              <TabsContent value="ar" className="sheet space-y-4 p-3 sm:p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="text-sm font-semibold" htmlFor="ar-group">반</label>
                  <select
                    id="ar-group"
                    className="h-10 rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:ring-[3px] focus-visible:ring-brand"
                    value={arGroup}
                    onChange={(e) => setArGroup(e.target.value)}
                  >
                    <option value="">전체</option>
                    {arClasses.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  {isArPending && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
                  <span className="text-xs text-muted-foreground">선생님이 AR 퀴즈 통과를 체크한 날 기준 ({period.start} ~ {period.end}, 한국 시간 기준) · 퇴원생 제외</span>
                </div>
                {arError ? (
                  <RankEmpty danger>{arError}</RankEmpty>
                ) : arRanking.length === 0 ? (
                  <RankEmpty>{isArPending ? "불러오는 중..." : "해당 기간에 AR 퀴즈 통과 기록이 없습니다."}</RankEmpty>
                ) : (
                  <div>
                    <RankHead name="이름" sub="반" cols={["통과 권수", "단어 수"]} value="포인트" />
                    {arRanking.map((item, i) => (
                      <RankRow
                        key={item.user_id}
                        rank={i + 1}
                        name={item.name}
                        sub={item.group}
                        cols={[
                          { label: "통과 권수", value: `${item.passed}권` },
                          { label: "단어 수", value: item.words.toLocaleString() },
                        ]}
                        value={item.points.toFixed(1)}
                        unit="pt"
                        onClick={() => router.push(`/admin/residents/${item.user_id}`)}
                      />
                    ))}
                  </div>
                )}
              </TabsContent>
            )}
          </Tabs>
        )}
      </div>
    </div>
  );
}
