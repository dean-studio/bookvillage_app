"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, MapPin } from "lucide-react";
import { getRecommendedBooks, logBookView } from "@/app/actions/recommendations";
import type { Book } from "@/types";
import { ArBadge } from "@/components/ar-fields";
import type { CallNumberScheme } from "@/lib/call-number";
import { SangsikQuizLink, useSangsikQuiz } from "@/components/sangsik-quiz";
import { BookCover, SubHeader } from "../../_parts/ui";
import { ShelfMap, type MapDrag, type Shelf } from "../../_parts/shelf-map";

type RecommendedBook = { id: string; title: string; author: string; cover_image: string | null };

type BookDetail = Book & { avg_rating: number | null; review_count: number };

interface BookDetailClientProps {
  book: BookDetail;
  shelves: unknown[];
  /** 설정 ar_enabled === 'on' (AR 배지 표시). 없으면 꺼짐 */
  arEnabled?: boolean;
  /** 청구기호 사용(call_number_scheme). 켜져 있고 값이 있으면 서가 위치 위에 크게 보여 준다 */
  callScheme?: CallNumberScheme | null;
  /** 설정 site_type·kiosk_mode (상식이 독서퀴즈 버튼을 보일지 판단) */
  siteType?: string;
  kioskMode?: string;
}

export function BookDetailClient({ book, shelves: rawShelves, arEnabled = false, callScheme = null, siteType, kioskMode }: BookDetailClientProps) {
  const router = useRouter();
  // 상식이 독서퀴즈: 켜진 사이트(아파트·학교·마을)이고 키오스크가 아니며 이 책에 퀴즈가 있을 때만
  const sangsik = useSangsikQuiz({ site_type: siteType, kiosk_mode: kioskMode });
  const shelves = rawShelves as Shelf[];
  const [mapOpen, setMapOpen] = useState(false);
  const [mapScale, setMapScale] = useState(1);
  const [mapPos, setMapPos] = useState({ x: 0, y: 0 });
  const mapDragRef = useRef<MapDrag | null>(null);
  const [recommended, setRecommended] = useState<RecommendedBook[]>([]);

  // Log book view + fetch recommendations
  useEffect(() => {
    logBookView(book.id).catch(() => {});
    getRecommendedBooks(book.id).then((data) => setRecommended(data as RecommendedBook[])).catch(() => {});
  }, [book.id]);

  return (
    <div className="fixed inset-0 z-[150] flex h-dvh flex-col bg-background">
      {/* 상단 헤더 */}
      <SubHeader title="도서 상세" onBack={() => router.back()} />

      {/* 스크롤 본문 */}
      <main className="flex-1 space-y-[clamp(1.25rem,3vh,2rem)] overflow-y-auto px-[clamp(1rem,3vw,2rem)] py-[2vh]">
        {/* 머리 묶음: 표지 + 상태·제목·지은이 */}
        <div className="flex gap-[clamp(1rem,2.5vw,1.75rem)]">
          <BookCover
            src={book.cover_image}
            alt={book.title}
            className="h-[clamp(10rem,36vw,17rem)] w-[clamp(7rem,25vw,12rem)]"
            iconClassName="size-[clamp(2.5rem,7vw,4rem)]"
          />
          <div className="flex min-w-0 flex-1 flex-col gap-[clamp(0.35rem,0.8vh,0.6rem)]">
            <Badge
              variant={book.is_available ? "success" : "info"}
              className="h-auto px-3 py-1 text-[clamp(0.95rem,2vw,1.2rem)]"
            >
              {book.is_available ? "대출 가능" : "대출 중"}
            </Badge>
            <h2 className="text-[clamp(1.4rem,3.5vw,2.2rem)] font-extrabold leading-tight tracking-[-0.04em]">
              {book.title}
            </h2>
            <p className="text-[clamp(1.05rem,2.5vw,1.6rem)] text-muted-foreground">
              {book.author}
            </p>
            {book.publisher && (
              <p className="text-[clamp(0.95rem,2.2vw,1.4rem)] text-muted-foreground">
                출판사: {book.publisher}
              </p>
            )}
            {arEnabled && <ArBadge book={book} className="text-[clamp(0.85rem,1.9vw,1.15rem)]" />}
            {book.avg_rating !== null && (
              <p className="text-[clamp(1rem,2.2vw,1.4rem)]">
                {"★".repeat(Math.round(book.avg_rating))}{" "}
                <span className="text-muted-foreground">
                  {book.avg_rating.toFixed(1)} ({book.review_count}개 리뷰)
                </span>
              </p>
            )}
          </div>
        </div>

        {sangsik.enabled && book.sangsik_isbn && (
          <SangsikQuizLink
            isbn={book.sangsik_isbn}
            siteTag={sangsik.siteTag}
            count={book.sangsik_quiz_count}
            label="상식이 독서퀴즈 풀기"
            variant="default"
            className="h-[clamp(3.5rem,7vh,4.5rem)] w-full text-[clamp(1.1rem,2.5vw,1.4rem)] font-bold"
          />
        )}

        {/* 서가 위치 - 항상 표시 */}
        <section>
          <h3 className="section-title flex items-center gap-2 text-[clamp(1.1rem,2.4vw,1.5rem)]">
            <MapPin className="size-[clamp(1.1rem,2.5vw,1.5rem)]" />
            서가 위치
          </h3>
          {/* 청구기호: 서가에 청구기호 순서로 꽂혀 있으니 이 번호로 찾는다 */}
          {callScheme && book.call_number && (
            <div className="mt-3 rounded-[14px] border-[1.5px] border-line bg-white px-4 py-[clamp(0.7rem,1.8vh,1.2rem)] text-center text-black">
              <p className="text-[clamp(0.85rem,1.8vw,1rem)] font-semibold text-muted-foreground">청구기호</p>
              <p className="font-mono text-[clamp(1.5rem,4.2vw,2.4rem)] font-extrabold leading-tight tracking-[-0.02em]">
                {book.call_number}
              </p>
            </div>
          )}
          {/* 도서 위치 - 크게 강조 */}
          {book.location_group && (
            <div className="mt-3 flex items-center justify-center gap-2 rounded-[14px] border-[1.5px] border-line bg-brand-soft px-4 py-[clamp(0.9rem,2.2vh,1.5rem)] text-black">
              <MapPin className="size-[clamp(1.6rem,4vw,2.4rem)] shrink-0" strokeWidth={1.75} />
              <span className="text-[clamp(1.8rem,5vw,3rem)] font-extrabold leading-tight tracking-[-0.04em]">
                {book.location_group}
              </span>
            </div>
          )}
          {book.location_detail && (
            <p className="mt-2 text-center text-[clamp(1.4rem,4vw,2.4rem)] font-extrabold tracking-[-0.03em]">
              {book.location_detail}
            </p>
          )}

          {/* SVG 미니 서가 맵 + 확대 보기 */}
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
            overlayZ="z-[200]"
          />
        </section>

        {/* 설명 (서가 위치 아래) */}
        {book.description && (
          <section>
            <h3 className="section-title text-[clamp(1.1rem,2.4vw,1.5rem)]">책 소개</h3>
            <p className="mt-3 text-[clamp(1rem,2.1vw,1.3rem)] leading-relaxed text-muted-foreground">
              {book.description}
            </p>
          </section>
        )}

        {/* 추천 도서 */}
        {recommended.length > 0 && (
          <section>
            <h3 className="section-title text-[clamp(1.1rem,2.4vw,1.5rem)]">이 책을 본 사람이 본 도서</h3>
            <div className="mt-3 flex gap-[clamp(0.6rem,1.5vw,1rem)] overflow-x-auto pb-2">
              {recommended.map((rb) => (
                <div
                  key={rb.id}
                  className="w-[clamp(7rem,18vw,10rem)] shrink-0 cursor-pointer transition-transform active:scale-95"
                  onClick={() => router.push(`/books/${rb.id}`)}
                >
                  <BookCover
                    src={rb.cover_image}
                    alt={rb.title}
                    className="h-[clamp(9.5rem,25vw,14rem)] w-full"
                  />
                  <p className="mt-1.5 line-clamp-2 text-[clamp(0.9rem,1.8vw,1.05rem)] font-semibold leading-tight">{rb.title}</p>
                  <p className="truncate text-[clamp(0.8rem,1.6vw,0.95rem)] text-muted-foreground">{rb.author}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 하단 여백 (뒤로가기 버튼 영역 확보) */}
        <div className="h-2" />
      </main>

      {/* 하단 뒤로가기 버튼 */}
      <div className="shrink-0 border-t border-line bg-background px-[clamp(1rem,3vw,2rem)] py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <Button
          variant="outline"
          className="h-[clamp(3.5rem,7vh,4.5rem)] w-full text-[clamp(1.1rem,2.5vw,1.4rem)] font-bold"
          onClick={() => router.back()}
        >
          <ArrowLeft className="mr-1 size-[clamp(1.2rem,2.5vw,1.5rem)]" />
          뒤로 가기
        </Button>
      </div>
    </div>
  );
}
