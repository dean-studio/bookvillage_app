"use client";

// 청구기호 라벨 인쇄 (관리 → 청구기호를 켠 사이트만 메뉴에 보인다).
// 책장·최근 등록으로 책을 불러와 서가 순서(청구기호순)로 놓고, 고른 책마다 라벨 1장.
// 라벨지는 제품마다 칸 크기·여백이 달라서 라벨지 포장에 적힌 치수(가로 칸 × 세로 줄, 라벨 크기, 위·왼쪽 여백, 간격)를 넣으면
// A4 한 장 안의 그 자리에 찍힌다. 치수는 이 브라우저에 저장된다. 화면 미리보기도 mm 단위라 인쇄와 같은 크기다.
// 인쇄 규칙은 이 화면 안의 <style> 에만 둔다(다른 인쇄 화면 영향 없음).

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import JsBarcode from "jsbarcode";
import { AlertCircle, Loader2, Printer, RotateCcw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { getShelves } from "@/app/actions/shelves";
import { getPublicSettings } from "@/app/actions/settings";
import { getBooksForCallLabels, type CallLabelBook } from "@/app/actions/books";
import { callNumberLines, type CallNumberScheme } from "@/lib/call-number";

type Sheet = {
  cols: number;
  rows: number;
  w: number;
  h: number;
  top: number;
  left: number;
  hgap: number;
  vgap: number;
  font: number;
  align: "center" | "left";
  libName: boolean;
  barcode: boolean;
  border: boolean;
};

const A4 = { w: 210, h: 297 };

function centered(s: Pick<Sheet, "cols" | "rows" | "w" | "h" | "hgap" | "vgap">) {
  const round = (n: number) => Math.max(0, Math.round(n * 10) / 10);
  return {
    left: round((A4.w - (s.cols * s.w + (s.cols - 1) * s.hgap)) / 2),
    top: round((A4.h - (s.rows * s.h + (s.rows - 1) * s.vgap)) / 2),
  };
}

const BASE = { cols: 6, rows: 7, w: 30, h: 38, hgap: 3, vgap: 3 };
const DEFAULT_SHEET: Sheet = { ...BASE, ...centered(BASE), font: 11, align: "center", libName: false, barcode: false, border: true };
const STORAGE_KEY = "callLabelSheet";

/** 숫자 칸의 허용 범위 (mm, pt, 칸 수) */
const LIMITS: Record<"cols" | "rows" | "w" | "h" | "top" | "left" | "hgap" | "vgap" | "font", [number, number]> = {
  cols: [1, 12],
  rows: [1, 30],
  w: [10, 120],
  h: [10, 150],
  top: [0, 60],
  left: [0, 60],
  hgap: [0, 30],
  vgap: [0, 30],
  font: [6, 24],
};

function clampSheet(s: Partial<Sheet>): Sheet {
  const out = { ...DEFAULT_SHEET, ...s };
  for (const [k, [lo, hi]] of Object.entries(LIMITS) as [keyof typeof LIMITS, [number, number]][]) {
    const v = Number(out[k]);
    out[k] = Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : DEFAULT_SHEET[k];
  }
  out.cols = Math.round(out.cols);
  out.rows = Math.round(out.rows);
  return out;
}

function LabelBarcode({ value }: { value: string }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!ref.current || !value) return;
    try {
      JsBarcode(ref.current, value, { format: "CODE128", width: 1, height: 28, margin: 6, marginTop: 0, marginBottom: 0, displayValue: false });
    } catch {
      // 바코드로 만들 수 없는 값 — 번호 글자만 보인다
    }
  }, [value]);
  return <svg ref={ref} className="cl-barcode" />;
}

const LABEL_CSS = `
.cl-page { position: relative; width: 210mm; height: 297mm; background: #fff; box-sizing: border-box; overflow: hidden; }
.cl-page + .cl-page { margin-top: 6mm; }
.cl-label {
  position: absolute; box-sizing: border-box; overflow: hidden; background: #fff; color: #000;
  display: flex; flex-direction: column; justify-content: center; gap: 0.6mm; padding: 1.2mm 1.5mm;
  break-inside: avoid; page-break-inside: avoid;
}
.cl-label.cl-border { border: 0.25mm solid #9ca3af; }
.cl-label.cl-blank { border: 0.25mm dashed #d1d5db; }
.cl-lib { font-size: 6.5pt; font-weight: 600; line-height: 1.1; border-bottom: 0.2mm solid #000; padding-bottom: 0.6mm; margin-bottom: 0.4mm; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cl-lines { display: flex; flex-direction: column; font-weight: 800; line-height: 1.12; letter-spacing: -0.01em; }
.cl-lines span { white-space: nowrap; overflow: hidden; text-overflow: clip; }
.cl-code { display: flex; flex-direction: column; align-items: center; gap: 0.2mm; margin-top: 0.6mm; }
.cl-code svg { width: 100%; height: 6mm; }
.cl-code span { font-size: 5.5pt; font-family: ui-monospace, monospace; line-height: 1; }
@media print {
  @page { size: A4; margin: 0; }
  .call-labels-root > *, .call-labels-root > * > * { margin-top: 0 !important; margin-bottom: 0 !important; margin-block: 0 !important; }
  .cl-page { break-after: page; page-break-after: always; margin: 0 !important; }
  .cl-page:last-child { break-after: auto; page-break-after: auto; }
  .cl-label.cl-blank { visibility: hidden; }
}
`;

function NumField({
  label,
  unit,
  value,
  onChange,
  step = 0.5,
}: {
  label: string;
  unit: string;
  value: number;
  onChange: (n: number) => void;
  step?: number;
}) {
  return (
    <div>
      <label className="field-label">{label}</label>
      <div className="flex items-center gap-1">
        <Input
          type="number"
          inputMode="decimal"
          step={step}
          className="h-10 w-20 tabular-nums"
          value={Number.isFinite(value) ? value : ""}
          onChange={(e) => onChange(e.target.value === "" ? NaN : Number(e.target.value))}
        />
        <span className="text-xs text-muted-foreground">{unit}</span>
      </div>
    </div>
  );
}

export default function CallLabelsPage() {
  const [shelves, setShelves] = useState<{ name: string; count: number }[]>([]);
  const [libName, setLibName] = useState("");
  const [shelf, setShelf] = useState("");
  const [sinceDays, setSinceDays] = useState("0");
  const [onlyWith, setOnlyWith] = useState(true);
  const [books, setBooks] = useState<CallLabelBook[] | null>(null);
  const [scheme, setScheme] = useState<CallNumberScheme | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState("");
  const [skip, setSkip] = useState("0");
  const [error, setError] = useState("");
  const [isLoading, startLoading] = useTransition();
  // 입력 중에는 빈 칸·범위 밖 값도 그대로 두고(draft), 그릴 때만 범위 안으로 맞춘다
  const [draft, setDraft] = useState<Sheet>(DEFAULT_SHEET);
  const sheet = useMemo(() => clampSheet(draft), [draft]);

  // 저장해 둔 라벨지 치수는 불러온 뒤에만 다시 저장한다 (처음 그릴 때의 기본값이 저장값을 덮지 않게)
  const restored = useRef(false);
  useEffect(() => {
    getShelves()
      .then((list) => setShelves(list.filter((s) => s.type === "shelf").map((s) => ({ name: s.name, count: s.book_count }))))
      .catch(() => {});
    getPublicSettings()
      .then((s) => {
        setLibName(s.apartment_name || "");
        try {
          const saved = localStorage.getItem(STORAGE_KEY);
          if (saved) setDraft(clampSheet(JSON.parse(saved)));
        } catch {
          // 저장된 치수가 깨졌으면 기본값
        }
      })
      .catch(() => {})
      .finally(() => {
        restored.current = true;
      });
  }, []);

  useEffect(() => {
    if (!restored.current) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sheet));
    } catch {
      // 저장 못 해도 인쇄는 된다
    }
  }, [sheet]);

  const set = <K extends keyof Sheet>(key: K) => (v: Sheet[K]) => setDraft((p) => ({ ...p, [key]: v }));

  function load() {
    setError("");
    startLoading(async () => {
      const res = await getBooksForCallLabels({
        shelf: shelf || undefined,
        sinceDays: Number(sinceDays) || undefined,
        onlyWithCallNumber: onlyWith,
      });
      if (!res.success || !res.data) {
        setError(res.error || "책 목록을 불러오지 못했습니다.");
        setBooks(null);
        return;
      }
      setBooks(res.data.books);
      setScheme(res.data.scheme);
      setTruncated(res.data.truncated);
      setExcluded(new Set());
      setFilter("");
    });
  }

  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!books || !q) return books ?? [];
    return books.filter((b) =>
      [b.title, b.author, b.barcode, b.call_number ?? ""].some((v) => v.toLowerCase().includes(q))
    );
  }, [books, filter]);

  const chosen = useMemo(() => (books ?? []).filter((b) => !excluded.has(b.id)), [books, excluded]);
  const perPage = sheet.cols * sheet.rows;
  const skipCount = Math.min(Math.max(parseInt(skip, 10) || 0, 0), perPage - 1);
  const slots: (CallLabelBook | null)[] = [...Array.from({ length: skipCount }, () => null), ...chosen];
  const pages: (CallLabelBook | null)[][] = [];
  for (let i = 0; i < slots.length; i += perPage) pages.push(slots.slice(i, i + perPage));

  const overflowW = sheet.left + sheet.cols * sheet.w + (sheet.cols - 1) * sheet.hgap > A4.w + 0.01;
  const overflowH = sheet.top + sheet.rows * sheet.h + (sheet.rows - 1) * sheet.vgap > A4.h + 0.01;

  function toggle(id: string) {
    setExcluded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function setVisible(on: boolean) {
    setExcluded((prev) => {
      const next = new Set(prev);
      for (const b of visible) {
        if (on) next.delete(b.id);
        else next.add(b.id);
      }
      return next;
    });
  }

  const selectCls =
    "h-10 min-w-40 rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:ring-[3px] focus-visible:ring-brand";

  return (
    <div className="call-labels-root space-y-6">
      <style>{LABEL_CSS}</style>

      <div className="page-head !mb-0 print:hidden">
        <div>
          <h1 className="page-title">청구기호 라벨</h1>
          <p className="page-desc">책등에 붙이는 청구기호 라벨을 서가 순서대로 인쇄합니다</p>
        </div>
        {chosen.length > 0 && (
          <Button onClick={() => window.print()} disabled={overflowW || overflowH}>
            <Printer className="size-4" />
            {chosen.length}장 인쇄
          </Button>
        )}
      </div>

      {/* 1. 책 고르기 */}
      <div className="panel space-y-4 p-4 print:hidden">
        <h2 className="font-bold">1. 책 고르기</h2>
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <div>
            <label className="field-label">책장</label>
            <select className={selectCls} value={shelf} onChange={(e) => setShelf(e.target.value)}>
              <option value="">전체 책장</option>
              {shelves.map((s) => (
                <option key={s.name} value={s.name}>
                  {s.name} ({s.count}권)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="field-label">등록한 때</label>
            <select className={selectCls} value={sinceDays} onChange={(e) => setSinceDays(e.target.value)}>
              <option value="0">전체</option>
              <option value="1">오늘</option>
              <option value="7">최근 7일</option>
              <option value="30">최근 30일</option>
            </select>
          </div>
          <label className="flex h-10 items-center gap-2 text-sm font-medium">
            <input type="checkbox" className="size-4" checked={onlyWith} onChange={(e) => setOnlyWith(e.target.checked)} />
            청구기호 있는 책만
          </label>
          <Button variant={books ? "outline" : "default"} onClick={load} disabled={isLoading}>
            {isLoading ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
            불러오기
          </Button>
        </div>

        {error && (
          <p className="flex items-center gap-1.5 text-sm font-semibold text-ink-danger">
            <AlertCircle className="size-4" />
            {error}
          </p>
        )}

        {books && (
          <div className="space-y-2 border-t border-panel-border pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm">
                <span className="num text-xl">{books.length}</span>권 중 <b>{chosen.length}</b>권 인쇄
                <span className="text-muted-foreground">{truncated && " (3,000권까지만 불러왔습니다. 책장이나 기간을 좁혀 주세요)"}</span>
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Input className="h-9 w-48" placeholder="목록에서 찾기" value={filter} onChange={(e) => setFilter(e.target.value)} />
                <button type="button" className="chip" onClick={() => setVisible(true)}>
                  {filter ? "찾은 책 모두 선택" : "모두 선택"}
                </button>
                <button type="button" className="chip" onClick={() => setVisible(false)}>
                  {filter ? "찾은 책 모두 빼기" : "모두 빼기"}
                </button>
              </div>
            </div>
            {books.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">
                조건에 맞는 책이 없습니다.{onlyWith && " 청구기호가 입력된 책만 나옵니다."}
              </p>
            ) : (
              <div className="max-h-80 overflow-y-auto rounded-lg border border-line bg-card">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-secondary">
                    <tr className="text-left text-xs">
                      <th className="w-10 p-2" />
                      <th className="p-2">청구기호</th>
                      <th className="p-2">제목</th>
                      <th className="p-2">바코드</th>
                      <th className="p-2">책장</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((b) => (
                      <tr
                        key={b.id}
                        className={cn("cursor-pointer border-t border-hairline hover:bg-secondary", excluded.has(b.id) && "opacity-45")}
                        onClick={() => toggle(b.id)}
                      >
                        <td className="p-2">
                          <input type="checkbox" className="size-4" checked={!excluded.has(b.id)} readOnly tabIndex={-1} />
                        </td>
                        <td className="p-2 font-mono font-semibold">{b.call_number || <span className="text-muted-foreground">없음</span>}</td>
                        <td className="max-w-[22rem] truncate p-2">
                          <Link href={`/admin/books/${b.id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">
                            {b.title}
                          </Link>
                        </td>
                        <td className="p-2 font-mono text-xs text-muted-foreground">{b.barcode}</td>
                        <td className="p-2 text-xs text-muted-foreground">{b.location_group}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-xs text-muted-foreground">줄을 누르면 인쇄에서 빼거나 다시 넣습니다. 청구기호를 고치려면 제목을 눌러 책 화면에서 수정하세요.</p>
          </div>
        )}
      </div>

      {/* 2. 라벨지 치수 */}
      <div className="panel space-y-4 p-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold">2. 라벨지 치수</h2>
          <button type="button" className="chip" onClick={() => setDraft(DEFAULT_SHEET)}>
            <RotateCcw className="size-3.5" />
            기본값
          </button>
        </div>
        <p className="text-sm text-muted-foreground">
          A4 라벨지 포장에 적힌 치수를 넣으세요. 처음 한 번은 보통 종이에 인쇄해 라벨지와 겹쳐 보고 맞추면 좋습니다. 넣은 치수는 이 컴퓨터에 저장됩니다.
        </p>
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <NumField label="가로 칸 수" unit="칸" step={1} value={draft.cols} onChange={set("cols")} />
          <NumField label="세로 줄 수" unit="줄" step={1} value={draft.rows} onChange={set("rows")} />
          <NumField label="라벨 가로" unit="mm" value={draft.w} onChange={set("w")} />
          <NumField label="라벨 세로" unit="mm" value={draft.h} onChange={set("h")} />
          <NumField label="칸 사이(가로)" unit="mm" value={draft.hgap} onChange={set("hgap")} />
          <NumField label="줄 사이(세로)" unit="mm" value={draft.vgap} onChange={set("vgap")} />
          <NumField label="위 여백" unit="mm" value={draft.top} onChange={set("top")} />
          <NumField label="왼쪽 여백" unit="mm" value={draft.left} onChange={set("left")} />
          <button type="button" className="chip h-10" onClick={() => setDraft((p) => ({ ...p, ...centered(clampSheet(p)) }))}>
            여백을 가운데로
          </button>
        </div>
        {(overflowW || overflowH) && (
          <p className="flex items-center gap-1.5 text-sm font-semibold text-ink-danger">
            <AlertCircle className="size-4" />
            라벨이 A4(210×297mm) 밖으로 나갑니다. {overflowW && "가로 칸 수·라벨 가로·왼쪽 여백을 줄여 주세요. "}
            {overflowH && "세로 줄 수·라벨 세로·위 여백을 줄여 주세요."}
          </p>
        )}

        <div className="flex flex-wrap items-end gap-x-4 gap-y-3 border-t border-panel-border pt-3">
          <NumField label="글자 크기" unit="pt" value={draft.font} onChange={set("font")} />
          <div>
            <label className="field-label">줄 맞춤</label>
            <div className="flex gap-1.5">
              {(
                [
                  ["center", "가운데"],
                  ["left", "왼쪽"],
                ] as const
              ).map(([v, label]) => (
                <button key={v} type="button" aria-pressed={draft.align === v} className={cn("chip h-10", draft.align === v && "chip-on")} onClick={() => set("align")(v)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <label className="flex h-10 items-center gap-2 text-sm font-medium">
            <input type="checkbox" className="size-4" checked={draft.libName} onChange={(e) => set("libName")(e.target.checked)} />
            맨 위에 도서관 이름{libName ? ` (${libName})` : ""}
          </label>
          <label className="flex h-10 items-center gap-2 text-sm font-medium">
            <input type="checkbox" className="size-4" checked={draft.barcode} onChange={(e) => set("barcode")(e.target.checked)} />
            아래에 바코드
          </label>
          <label className="flex h-10 items-center gap-2 text-sm font-medium">
            <input type="checkbox" className="size-4" checked={draft.border} onChange={(e) => set("border")(e.target.checked)} />
            테두리선 (보통 종이에 찍어 자를 때)
          </label>
          <NumField label="앞에서 비울 칸" unit="칸" step={1} value={Number(skip)} onChange={(n) => setSkip(String(Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0))} />
        </div>
      </div>

      {/* 3. 미리보기 = 인쇄 */}
      {chosen.length > 0 && (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground print:hidden">
            미리보기 {pages.length}쪽 · 한 장에 {perPage}칸. 실제 크기로 보입니다. 인쇄 창에서 배율은 &lsquo;100%(실제 크기)&rsquo;, 여백은 &lsquo;없음&rsquo;으로 하세요.
          </p>
          <div className="overflow-x-auto rounded-[14px] border border-panel-border bg-secondary p-4 print:overflow-visible print:rounded-none print:border-0 print:bg-transparent print:p-0">
            {pages.map((page, pi) => (
              <div key={pi} className="cl-page">
                {page.map((b, i) => {
                  const r = Math.floor(i / sheet.cols);
                  const c = i % sheet.cols;
                  const style = {
                    left: `${sheet.left + c * (sheet.w + sheet.hgap)}mm`,
                    top: `${sheet.top + r * (sheet.h + sheet.vgap)}mm`,
                    width: `${sheet.w}mm`,
                    height: `${sheet.h}mm`,
                    textAlign: sheet.align,
                  } as const;
                  if (!b) return <div key={`blank-${i}`} className="cl-label cl-blank" style={style} />;
                  const lines = callNumberLines(b.call_number, scheme);
                  return (
                    <div key={b.id} className={cn("cl-label", sheet.border && "cl-border")} style={style}>
                      {sheet.libName && libName && <div className="cl-lib">{libName}</div>}
                      <div className="cl-lines" style={{ fontSize: `${sheet.font}pt` }}>
                        {lines.length > 0 ? lines.map((line, li) => <span key={li}>{line}</span>) : <span>&nbsp;</span>}
                      </div>
                      {sheet.barcode && (
                        <div className="cl-code">
                          <LabelBarcode value={b.barcode} />
                          <span>{b.barcode}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
