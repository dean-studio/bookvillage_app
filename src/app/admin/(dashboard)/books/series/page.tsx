"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Layers, Loader2, Search, ChevronDown, ChevronRight } from "lucide-react";
import { getSeriesList, type SeriesRow } from "@/app/actions/series";
import { cn } from "@/lib/utils";

const AGE_LABELS: Record<string, string> = {
  age_0_3: "유아 0~3",
  age_4_7: "유아 4~7",
  infant_set: "유아 전집",
  elem_1_2: "초등 1~2",
  elem_3_4: "초등 3~4",
  elem_5_6: "초등 5~6",
  elem_all: "초등 전학년",
  teen: "청소년",
  adult: "성인",
  english: "영어",
};

type SortKey = "popular" | "missing" | "name";

const SORTS: { key: SortKey; label: string }[] = [
  { key: "popular", label: "인기순" },
  { key: "missing", label: "빠진 권 많은 순" },
  { key: "name", label: "이름순" },
];

// [1,2,3,5,7,8] → "1~3, 5, 7~8"
function ranges(nums: number[]): string {
  const out: string[] = [];
  for (let i = 0; i < nums.length; ) {
    let j = i;
    while (j + 1 < nums.length && nums[j + 1] === nums[j] + 1) j++;
    out.push(i === j ? `${nums[i]}` : `${nums[i]}~${nums[j]}`);
    i = j + 1;
  }
  return out.join(", ");
}

export default function SeriesPage() {
  const [list, setList] = useState<SeriesRow[] | null>(null);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortKey>("popular");
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [openKey, setOpenKey] = useState<string | null>(null);

  useEffect(() => {
    getSeriesList().then(setList);
  }, []);

  // 인기 순위는 정렬·검색과 상관없이 대출 많은 순으로 고정
  const rankOf = useMemo(() => new Map((list ?? []).map((s, i) => [s.key, i + 1])), [list]);

  const shown = useMemo(() => {
    if (!list) return [];
    const q = search.replace(/\s+/g, "").toLowerCase();
    let rows = list.filter(
      (s) =>
        (!onlyMissing || s.missing.length > 0) &&
        (!q || `${s.name}${s.publisher ?? ""}${s.shelves.join("")}`.replace(/\s+/g, "").toLowerCase().includes(q))
    );
    if (sort === "missing") rows = [...rows].sort((a, b) => b.missing.length - a.missing.length || b.loans - a.loans);
    if (sort === "name") rows = [...rows].sort((a, b) => a.name.localeCompare(b.name, "ko"));
    return rows;
  }, [list, search, sort, onlyMissing]);

  const missingCount = list?.filter((s) => s.missing.length > 0).length ?? 0;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1 className="page-title">시리즈 목록</h1>
          <p className="page-desc max-w-3xl">
            지금 있는 책으로 시리즈별 마지막 권과 빠진 권을 보여줘요. 인기는 지금까지 대출된 횟수예요.
            시리즈 이름이 없는 책은 제목 뒤 번호로 묶어서 가끔 다른 책이 섞일 수 있어요.
          </p>
        </div>
      </div>

      {/* 요약 숫자 */}
      {list && (
        <div className="mb-5 grid grid-cols-3 gap-2 sm:max-w-2xl sm:gap-3">
          <div className="sheet px-3 py-3 sm:px-4">
            <p className="text-xs font-semibold text-muted-foreground">시리즈</p>
            <p className="mt-1.5">
              <span className="num text-3xl">{list.length}</span>
              <span className="ml-0.5 text-sm">개</span>
            </p>
          </div>
          <div className="sheet px-3 py-3 sm:px-4">
            <p className="text-xs font-semibold text-muted-foreground">책</p>
            <p className="mt-1.5">
              <span className="num text-3xl">{list.reduce((n, s) => n + s.books.length, 0).toLocaleString()}</span>
              <span className="ml-0.5 text-sm">권</span>
            </p>
          </div>
          <div className="sheet px-3 py-3 sm:px-4">
            <p className="text-xs font-semibold text-muted-foreground">빠진 권 있는 시리즈</p>
            <p className="mt-1.5">
              <span className="num text-3xl">{missingCount}</span>
              <span className="ml-0.5 text-sm">개</span>
            </p>
          </div>
        </div>
      )}

      {/* 찾기 줄 */}
      <div className="mb-4 space-y-3">
        <div className="relative max-w-2xl">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="시리즈, 출판사, 책장 검색"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-12 pl-11 text-base"
          />
        </div>
        <div className="-mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-1">
          {SORTS.map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => setSort(s.key)}
              className={cn("chip shrink-0", sort === s.key && "chip-on")}
            >
              {s.label}
            </button>
          ))}
          <label className="ml-1 flex shrink-0 cursor-pointer items-center gap-1.5 text-sm font-semibold">
            <input
              type="checkbox"
              checked={onlyMissing}
              onChange={(e) => setOnlyMissing(e.target.checked)}
              className="size-4 !min-h-0 accent-black"
            />
            빠진 권 있는 것만
          </label>
        </div>
      </div>

      {!list ? (
        <div className="flex justify-center py-10">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      ) : shown.length === 0 ? (
        <div className="empty">
          <Layers className="size-8" strokeWidth={1.5} />
          <p className="font-semibold text-foreground">{search ? "검색 결과가 없습니다." : "시리즈가 없어요."}</p>
        </div>
      ) : (
        <div className="sheet overflow-hidden">
          <div className="hidden grid-cols-[3rem_1fr_6rem_6rem_12rem_7rem] gap-3 border-b border-line px-4 py-3 text-[0.8125rem] font-bold md:grid">
            <span className="text-center">인기</span>
            <span>시리즈</span>
            <span className="text-center">마지막 권</span>
            <span className="text-center">가진 책</span>
            <span>빠진 권</span>
            <span className="text-right">대출</span>
          </div>
          {shown.map((s) => {
            const open = openKey === s.key;
            const last = s.volumes[s.volumes.length - 1];
            const rank = rankOf.get(s.key);
            return (
              <div key={s.key} className="border-b border-hairline last:border-b-0">
                <button
                  type="button"
                  onClick={() => setOpenKey(open ? null : s.key)}
                  className={cn(
                    "grid w-full grid-cols-[2.5rem_1fr] items-center gap-x-3 gap-y-1 !px-4 py-3 text-left hover:bg-secondary md:grid-cols-[3rem_1fr_6rem_6rem_12rem_7rem]",
                    open && "bg-accent hover:bg-accent"
                  )}
                >
                  <span className="row-span-2 flex justify-center md:row-span-1">
                    <span
                      className={cn(
                        "num flex size-8 items-center justify-center rounded-full text-base",
                        rank != null && rank <= 3
                          ? "border border-line bg-brand text-brand-foreground"
                          : "text-muted-foreground"
                      )}
                    >
                      {rank}
                    </span>
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-1 font-semibold">
                      {open ? <ChevronDown className="size-4 shrink-0" /> : <ChevronRight className="size-4 shrink-0" />}
                      <span className="truncate">{s.name}</span>
                    </span>
                    <span className="block truncate text-sm font-normal text-muted-foreground">
                      {[s.publisher, s.age_group ? AGE_LABELS[s.age_group] ?? s.age_group : null, s.shelves.slice(0, 2).join(", ")]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  {/* 모바일: 한 줄 요약 */}
                  <span className="col-start-2 flex flex-wrap gap-x-3 gap-y-1 text-sm font-normal md:hidden">
                    <span>
                      {last ? `${last}권까지` : "번호 없음"} · {s.books.length}권
                    </span>
                    <MissingText s={s} />
                    <span className="text-muted-foreground">
                      대출 {s.loans}회{s.rented > 0 && ` · 지금 ${s.rented}권`}
                    </span>
                  </span>
                  <span className="hidden text-center tabular-nums md:block">{last ? `${last}권` : "-"}</span>
                  <span className="hidden text-center tabular-nums md:block">
                    {s.books.length}권
                    {s.duplicates.length > 0 && (
                      <span className="block text-xs font-normal text-muted-foreground">2부: {ranges(s.duplicates)}</span>
                    )}
                  </span>
                  <span className="hidden text-sm font-normal md:block">
                    <MissingText s={s} />
                  </span>
                  <span className="hidden text-right text-sm tabular-nums md:block">
                    <span className="font-semibold">{s.loans}회</span>
                    <span className="block text-xs font-normal text-muted-foreground">
                      {s.borrowers}명{s.rented > 0 && ` · 지금 ${s.rented}권`}
                    </span>
                  </span>
                </button>
                {open && (
                  <div className="border-t border-hairline bg-secondary px-4 py-2 md:pl-[4.75rem]">
                    <p className="py-1 text-sm text-muted-foreground">
                      가진 권: {s.volumes.length > 0 ? ranges(s.volumes) : "번호 없음"}
                    </p>
                    <ul>
                      {s.books.map((b) => (
                        <li
                          key={b.id}
                          className="flex items-center gap-3 border-t border-hairline py-2.5 text-sm"
                        >
                          <span className="w-10 shrink-0 text-center tabular-nums text-muted-foreground">
                            {b.volume ?? "-"}
                          </span>
                          <Link
                            href={`/admin/books/${b.id}`}
                            className="min-w-0 flex-1 truncate underline-offset-4 hover:underline"
                          >
                            {b.title}
                          </Link>
                          <span className="hidden shrink-0 text-muted-foreground sm:block">
                            {b.shelf}
                            {b.detail && ` ${b.detail}`}
                          </span>
                          {b.rented && (
                            <Badge variant="info" className="shrink-0">
                              대출 중
                            </Badge>
                          )}
                          <span className="w-12 shrink-0 text-right tabular-nums text-muted-foreground">
                            {b.loans}회
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function MissingText({ s }: { s: SeriesRow }) {
  if (s.missing.length === 0) return <span className="text-muted-foreground">빠진 권 없음</span>;
  return (
    <span className={cn(s.missing.length <= 5 ? "font-semibold text-ink-warn" : "text-muted-foreground")}>
      {s.missing.length}권 빠짐
      {s.missing.length <= 10 ? ` (${ranges(s.missing)})` : " (일부만 보유)"}
    </span>
  );
}
