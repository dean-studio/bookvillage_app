"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle, BookOpen, Camera, ChevronRight, Loader2, MapPin, ScanBarcode, Volume2, VolumeX } from "lucide-react";
import { CameraScan, type CameraScanOutcome } from "@/components/camera-scan";
import { useScannerInput } from "@/hooks/use-scanner-input";
import { playScanSound } from "@/lib/scan-sound";
import { getPublicSettings } from "@/app/actions/settings";
import { callNumberScheme } from "@/lib/call-number";
import { getLocateShelves, locateBook, type LocateResult, type LocateShelf, type LocatedBook } from "@/app/actions/book-locate";
import { ShelfMap, type MapDrag } from "@/app/(resident)/_parts/shelf-map";

// 바코드만 찍으면 그 책이 어느 책장에 있는지 보여 준다.
// 책 바코드(BV…)는 그 한 권, 표지 ISBN 바코드는 같은 책 여러 권을 모두 보여 준다.

type RecentItem = { key: number; code: string; title: string; where: string };

let recentKey = 0;

function whereText(b: LocatedBook) {
  return [b.location_group || "책장 미지정", b.location_detail].filter(Boolean).join(" · ");
}

function dueText(date: string) {
  const [, m, d] = date.split("-").map(Number);
  return `${m}월 ${d}일`;
}

function Cover({ src, className }: { src: string | null; className: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" className={`shrink-0 rounded-[6px] border border-line bg-secondary object-cover ${className}`} />
  ) : (
    <div className={`flex shrink-0 items-center justify-center rounded-[6px] border border-line bg-panel ${className}`}>
      <BookOpen className="size-6 text-muted-foreground" strokeWidth={1.5} />
    </div>
  );
}

export default function BookLocatePage() {
  const [shelves, setShelves] = useState<LocateShelf[]>([]);
  const [callOn, setCallOn] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [result, setResult] = useState<LocateResult | null>(null);
  const [selected, setSelected] = useState(0);
  const [recent, setRecent] = useState<RecentItem[]>([]);
  const [cameraOn, setCameraOn] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [mapOpen, setMapOpen] = useState(false);
  const [mapScale, setMapScale] = useState(1);
  const [mapPos, setMapPos] = useState({ x: 0, y: 0 });
  const mapDragRef = useRef<MapDrag | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const reqRef = useRef(0);
  const soundRef = useRef(soundOn);
  useEffect(() => {
    soundRef.current = soundOn;
  }, [soundOn]);

  useEffect(() => {
    getLocateShelves().then(setShelves);
    getPublicSettings().then((s) => setCallOn(callNumberScheme(s.call_number_scheme) !== null));
    inputRef.current?.focus();
  }, []);

  async function lookup(raw: string): Promise<CameraScanOutcome> {
    const value = raw.trim();
    if (!value) return { tone: "error", message: "바코드를 찍거나 입력해주세요." };
    const id = ++reqRef.current;
    setBusy(true);
    const res = await locateBook(value);
    // 그새 다른 책을 찍었으면 이 결과는 버린다
    if (id !== reqRef.current) return { tone: "info", message: "다음 책을 찾는 중이에요" };
    setBusy(false);
    setMapOpen(false);

    if (!res.success || !res.data) {
      const message = res.error ?? "책을 찾지 못했어요.";
      setError({ code: value, message });
      setResult(null);
      if (soundRef.current) playScanSound("error");
      return { tone: "error", message };
    }

    const data = res.data;
    const first = data.books[0];
    setError(null);
    setResult(data);
    setSelected(0);
    if (soundRef.current) playScanSound("ok");
    const where =
      data.books.length > 1
        ? `${data.books.length}권 · ${[...new Set(data.books.map((b) => b.location_group || "책장 미지정"))].join(", ")}`
        : whereText(first);
    setRecent((prev) => [
      { key: ++recentKey, code: data.code, title: first.title, where },
      ...prev.filter((r) => r.code !== data.code),
    ].slice(0, 20));
    return { tone: "ok", title: first.title, message: where };
  }

  // 입력칸 밖에 커서가 있어도 리더기 입력을 받음. 카메라 사용 중에는 끔
  useScannerInput((v) => void lookup(v), !cameraOn);

  const book = result?.books[selected] ?? result?.books[0] ?? null;
  const shelfNames = new Set(shelves.filter((s) => s.type === "shelf").map((s) => s.name));
  const onMap = !!book && shelfNames.has(book.location_group);

  return (
    <div className="pb-16">
      <div className="page-head">
        <div>
          <h1 className="page-title">책 위치 찾기</h1>
          <p className="page-desc">바코드를 찍으면 그 책이 어느 책장에 있는지 바로 보여 줘요.</p>
        </div>
      </div>

      <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] xl:gap-8">
        <div className="min-w-0 space-y-5">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const value = code;
              setCode("");
              void lookup(value);
              inputRef.current?.focus();
            }}
          >
            <Input
              ref={inputRef}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="책 바코드 · ISBN 스캔 / 입력 후 Enter"
              className="h-14 min-w-0 flex-1 font-mono text-xl"
              autoComplete="off"
            />
            <Button type="submit" className="h-14 shrink-0 px-5" disabled={!code.trim()} aria-label="찾기">
              {busy ? <Loader2 className="size-5 animate-spin" /> : <ScanBarcode className="size-5" />}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-14 shrink-0 !px-4"
              onClick={() => setSoundOn((v) => !v)}
              title={soundOn ? "소리 끄기" : "소리 켜기"}
            >
              {soundOn ? <Volume2 className="size-5" /> : <VolumeX className="size-5" />}
            </Button>
          </form>

          {cameraOn ? (
            <CameraScan onScan={lookup} onClose={() => setCameraOn(false)} />
          ) : (
            <Button variant="outline" size="lg" className="w-full sm:w-auto" onClick={() => setCameraOn(true)}>
              <Camera className="size-5" />
              휴대폰 카메라로 찍기
            </Button>
          )}

          {error && (
            <div className="tone-danger flex items-center gap-3 rounded-[14px] border-[1.5px] p-4">
              <AlertTriangle className="size-8 shrink-0 text-black" />
              <p className="text-lg font-bold">{error.message}</p>
            </div>
          )}

          {result && book && (
            <section className="space-y-4">
              {/* 같은 ISBN 책이 여러 권이면 한 권씩 골라 본다 (찍은 바코드의 책이 맨 위) */}
              {result.books.length > 1 && (
                <div className="space-y-2">
                  <p className="font-bold">
                    같은 책 <Badge>{result.books.length}권</Badge>{" "}
                    <span className="text-sm font-normal text-muted-foreground">
                      ISBN <span className="font-mono">{result.code}</span>
                      {result.matchedBy === "barcode" && " · 찍은 책이 맨 위"}
                    </span>
                  </p>
                  <div className="sheet max-h-72 overflow-y-auto">
                    {result.books.map((b, i) => (
                      <button
                        key={b.id}
                        onClick={() => {
                          setSelected(i);
                          setMapOpen(false);
                        }}
                        className={`flex w-full items-center gap-3 border-b border-hairline px-3 py-2.5 text-left last:border-b-0 ${
                          i === selected ? "bg-accent font-bold" : "hover:bg-secondary"
                        }`}
                      >
                        <span className="w-28 shrink-0 font-mono text-sm">{b.barcode}</span>
                        <span className="min-w-0 flex-1 truncate">{whereText(b)}</span>
                        <Badge variant={b.is_available ? "success" : "info"} className="shrink-0">
                          {b.is_available ? "있음" : "대출 중"}
                        </Badge>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="sheet space-y-4 p-4 sm:p-6">
                <div className="flex gap-4">
                  <Cover src={book.cover_image} className="h-32 w-24" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <Badge variant={book.is_available ? "success" : "info"} className="h-auto px-3 py-1 text-sm">
                      {book.is_available ? "책장에 있어요" : "대출 중"}
                    </Badge>
                    <h2 className="text-xl font-extrabold leading-snug tracking-[-0.03em] sm:text-2xl">{book.title}</h2>
                    {book.author && <p className="text-muted-foreground">{book.author}</p>}
                    <p className="font-mono text-sm text-muted-foreground">{book.barcode}</p>
                  </div>
                </div>

                {/* 책장 이름: 멀리서도 보이게 크게 */}
                <div className="flex items-center justify-center gap-2 rounded-[14px] border-[1.5px] border-line bg-brand-soft px-4 py-5 text-black">
                  <MapPin className="size-9 shrink-0" strokeWidth={1.75} />
                  <span className="text-[clamp(1.8rem,4.5vw,3rem)] font-extrabold leading-tight tracking-[-0.04em]">
                    {book.location_group || "책장 미지정"}
                  </span>
                </div>
                {book.location_detail && (
                  <p className="text-center text-2xl font-extrabold tracking-[-0.03em]">{book.location_detail}</p>
                )}
                {callOn && book.call_number && (
                  <div className="rounded-[14px] border-[1.5px] border-line bg-white px-4 py-3 text-center text-black">
                    <p className="text-sm font-semibold text-muted-foreground">청구기호</p>
                    <p className="font-mono text-3xl font-extrabold leading-tight">{book.call_number}</p>
                  </div>
                )}

                {book.rental && (
                  <div
                    className={`${book.rental.overdue_days > 0 ? "tone-danger" : "tone-info"} rounded-[14px] p-4 text-base`}
                  >
                    <p className="font-bold">
                      지금 책장에 없어요 · {book.rental.name || "이름 없음"}
                      {book.rental.dong_ho && ` (${book.rental.dong_ho})`} 님이 빌려 갔어요
                    </p>
                    <p>
                      반납 예정 {dueText(book.rental.due_date)}
                      {book.rental.overdue_days > 0 && <b> · {book.rental.overdue_days}일 연체</b>}
                    </p>
                  </div>
                )}

                {onMap ? (
                  <ShelfMap
                    shelves={shelves}
                    locationGroup={book.location_group}
                    mapOpen={mapOpen}
                    setMapOpen={setMapOpen}
                    mapScale={mapScale}
                    setMapScale={setMapScale}
                    mapPos={mapPos}
                    setMapPos={setMapPos}
                    mapDragRef={mapDragRef}
                    overlayZ="z-[60]"
                  />
                ) : (
                  shelves.length > 0 && (
                    <p className="panel p-3 text-sm text-muted-foreground">
                      {book.location_group ? `'${book.location_group}'은(는) 책장 배치도에 없는 이름이에요.` : "책장이 정해지지 않은 책이에요."}{" "}
                      <Link href="/admin/books/move" className="font-semibold text-foreground underline underline-offset-4">
                        책장 이동
                      </Link>
                      에서 지금 꽂힌 책장으로 옮겨 두면 다음부터 배치도에 표시돼요.
                    </p>
                  )
                )}

                <Link
                  href={`/admin/books/${book.id}`}
                  className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold underline-offset-4 hover:underline"
                >
                  책 정보·대여 기록 보기
                  <ChevronRight className="size-4" />
                </Link>
              </div>
            </section>
          )}

          {!result && !error && (
            <p className="panel p-4 text-sm leading-relaxed text-muted-foreground">
              USB 리더기로 책 바코드를 찍으면 책장 이름과 배치도가 나와요. 입력칸을 누르지 않아도 리더기로 찍으면 바로
              찾아요. 책 표지의 <b className="text-foreground">ISBN 바코드</b>를 찍으면 같은 책이 여러 권일 때 모두
              보여 줘요.
            </p>
          )}
        </div>

        {/* 방금 찾은 책 */}
        <section className="min-w-0 space-y-3">
          <h2 className="section-title flex items-center gap-2">
            방금 찾은 책
            {recent.length > 0 && <Badge variant="secondary">{recent.length}</Badge>}
          </h2>
          {recent.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">아직 찾은 책이 없어요.</p>
          ) : (
            <ul className="sheet max-h-[60vh] overflow-y-auto text-sm">
              {recent.map((r) => (
                <li key={r.key} className="border-b border-hairline last:border-b-0">
                  <button
                    onClick={() => void lookup(r.code)}
                    className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-secondary"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-1 font-semibold">{r.title}</span>
                      <span className="line-clamp-1 text-muted-foreground">{r.where}</span>
                    </span>
                    <span className="shrink-0 font-mono text-xs text-muted-foreground">{r.code}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
