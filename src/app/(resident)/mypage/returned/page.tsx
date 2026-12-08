"use client";

import { useRef, useState, useTransition } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  BookOpen,
  FileText,
  HelpCircle,
  Loader2,
  Candy,
  X,
  Sparkles,
  Camera,
} from "lucide-react";
import { getMyRentals } from "@/app/actions/rentals";
import { getQuizzesByBook, submitQuizAnswer } from "@/app/actions/quizzes";
import { createBookReport } from "@/app/actions/book-reports";
import { uploadReportImage } from "@/lib/storage";
import { BookCover, SubHeader } from "../../_parts/ui";
import { SangsikQuizChip, SangsikQuizLink, useSangsikQuizMap } from "@/components/sangsik-quiz";

const COVER = "h-[clamp(5.7rem,13vw,8rem)] w-[clamp(4rem,9vw,5.6rem)]";

type PastRental = {
  id: string;
  book: { id: string; title: string; author: string; cover_image: string | null };
  rented_at: string;
  returned_at: string;
  has_quiz: boolean;
  has_report: boolean;
};

// 노트에 쓴 독서록 사진은 최대 3장 (actions/book-reports.ts와 맞춘다)
const MAX_REPORT_IMAGES = 3;

type QuizItem = { id: string; question: string; options: string[]; is_solved: boolean };

// 감상문 작성 가이드: 탭하면 질문이 입력창에 삽입돼 글쓰기를 도와준다
const REPORT_HINTS = [
  "가장 기억에 남는 장면은?",
  "주인공에게 하고 싶은 말은?",
  "누구에게 추천하고 싶나요?",
  "새롭게 알게 된 점은?",
];

function formatShortDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("ko-KR", { month: "short", day: "numeric", timeZone: "Asia/Seoul" });
}

export default function MyReturnedPage() {
  const router = useRouter();
  const { data: rentals = [], isLoading, refetch } = useQuery({
    queryKey: ["myReturned"],
    queryFn: async () => {
      const data = await getMyRentals();
      return data.past_rentals as PastRental[];
    },
  });

  // 상식이 독서퀴즈가 있는 책 (켜진 사이트·키오스크 아닐 때만 조회, 아니면 빈 표)
  const { quizMap, siteTag } = useSangsikQuizMap(rentals.map((r) => r.book.id));

  // Quiz
  const [quizBookId, setQuizBookId] = useState<string | null>(null);
  const [quizzes, setQuizzes] = useState<QuizItem[]>([]);
  const [currentQuizIdx, setCurrentQuizIdx] = useState(0);
  const [quizAnswer, setQuizAnswer] = useState<number | null>(null);
  const [quizResult, setQuizResult] = useState<{ is_correct: boolean; correct_answer: number } | null>(null);
  const [isQuizLoading, startQuizTransition] = useTransition();

  // Report (전용 풀스크린 에디터)
  const [reportTarget, setReportTarget] = useState<PastRental | null>(null);
  const [reportText, setReportText] = useState("");
  const [reportRating, setReportRating] = useState(0);
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportSuccess, setReportSuccess] = useState<string | null>(null);
  const [isReportLoading, startReportTransition] = useTransition();
  const [reportImages, setReportImages] = useState<string[]>([]);
  const [uploadingCount, setUploadingCount] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function openQuiz(bookId: string) {
    setQuizBookId(bookId);
    setQuizAnswer(null);
    setQuizResult(null);
    setCurrentQuizIdx(0);
    startQuizTransition(async () => {
      const data = await getQuizzesByBook(bookId);
      setQuizzes(data as QuizItem[]);
    });
  }

  function handleQuizSubmit(quizId: string, selectedAnswer: number) {
    setQuizAnswer(selectedAnswer);
    startQuizTransition(async () => {
      const formData = new FormData();
      formData.set("quiz_id", quizId);
      formData.set("selected_answer", String(selectedAnswer));
      const result = await submitQuizAnswer(formData);
      if (result.success && result.data) setQuizResult(result.data);
      else setQuizResult({ is_correct: false, correct_answer: -1 });
    });
  }

  function openReport(rental: PastRental) {
    setReportTarget(rental);
    setReportText("");
    setReportRating(0);
    setReportImages([]);
    setReportError(null);
  }

  // 노트 사진: 고르는 즉시 올리고, 올라간 주소만 들고 있다가 등록할 때 같이 보낸다
  async function handleImageSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;
    const room = MAX_REPORT_IMAGES - reportImages.length - uploadingCount;
    const picked = files.slice(0, Math.max(0, room));
    if (picked.length < files.length) {
      setReportError(`사진은 ${MAX_REPORT_IMAGES}장까지 올릴 수 있어요.`);
    } else {
      setReportError(null);
    }
    if (picked.length === 0) return;
    setUploadingCount((c) => c + picked.length);
    await Promise.all(
      picked.map(async (file) => {
        const url = await uploadReportImage(file);
        setUploadingCount((c) => c - 1);
        if (url) setReportImages((prev) => [...prev, url].slice(0, MAX_REPORT_IMAGES));
        else setReportError("사진을 올리지 못했어요. 다시 시도해 주세요.");
      })
    );
  }

  function removeImage(url: string) {
    setReportImages((prev) => prev.filter((u) => u !== url));
  }

  function closeReport() {
    setReportTarget(null);
  }

  function insertHint(hint: string) {
    setReportText((prev) => {
      if (prev.includes(hint)) return prev;
      const sep = prev.trim().length === 0 ? "" : "\n\n";
      return `${prev}${sep}${hint}\n`;
    });
  }

  function handleReportSubmit() {
    if (!reportTarget) return;
    if (!reportValid) return;
    setReportError(null);
    const bookId = reportTarget.book.id;
    startReportTransition(async () => {
      const formData = new FormData();
      formData.set("book_id", bookId);
      formData.set("rating", String(reportRating));
      formData.set("review", reportText);
      formData.set("image_urls", JSON.stringify(reportImages));
      const result = await createBookReport(formData);
      if (result.success) {
        setReportSuccess(bookId);
        setReportTarget(null);
        setTimeout(() => setReportSuccess(null), 3000);
        refetch();
      } else {
        setReportError(result.error ?? "독서록 작성에 실패했습니다.");
      }
    });
  }

  const currentQuiz = quizzes[currentQuizIdx];
  const hasImages = reportImages.length > 0;
  const reportValid =
    reportRating > 0 && (hasImages || reportText.trim().length >= 10) && uploadingCount === 0;

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <SubHeader title="반납완료 도서" onBack={() => router.back()}>
        <Badge variant="secondary" className="ml-2 h-auto px-2.5 py-0.5 text-[clamp(0.9rem,1.8vw,1.05rem)]">
          {rentals.length}권
        </Badge>
      </SubHeader>

      <main className="flex-1 space-y-[1.2vh] overflow-y-auto px-[clamp(1rem,3vw,2rem)] py-[1.5vh]">
        {isLoading && rentals.length === 0 ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="size-8 animate-spin text-muted-foreground" />
          </div>
        ) : rentals.length === 0 ? (
          <div className="empty mt-[2vh] py-[7vh]">
            <BookOpen className="size-10" strokeWidth={1.5} />
            <p className="text-[clamp(1.1rem,2.5vw,1.4rem)] font-semibold text-foreground">
              반납 이력이 없습니다
            </p>
          </div>
        ) : (
          <>
            {reportSuccess && (
              <div className="tone-ok flex items-center gap-3 rounded-[14px] border-[1.5px] px-4 py-3">
                <Candy className="size-[clamp(1.4rem,3vw,1.75rem)] shrink-0" />
                <p className="text-[clamp(1.05rem,2.2vw,1.25rem)] font-semibold">
                  독서록 작성 완료! <span className="font-extrabold">+10 젤리</span> 획득!
                </p>
              </div>
            )}
            {rentals.some((r) => !r.has_report) && !reportSuccess && (
              <div className="flex items-center gap-2.5 rounded-[14px] border border-line bg-brand-soft px-4 py-3 text-black">
                <Candy className="size-[clamp(1.2rem,2.5vw,1.5rem)] shrink-0" />
                <p className="text-[clamp(0.95rem,2vw,1.15rem)]">
                  독서록을 쓰면 <span className="font-extrabold">+10 젤리</span>를 받을 수 있어요!
                </p>
              </div>
            )}
            {rentals.map((rental) => (
              <div key={rental.id} className="sheet space-y-[1.2vh] p-[clamp(0.9rem,2vw,1.25rem)]">
                <div
                  className="flex cursor-pointer gap-[clamp(0.8rem,2vw,1.2rem)]"
                  onClick={() => router.push(`/books/${rental.book.id}`)}
                >
                  <BookCover src={rental.book.cover_image} alt={rental.book.title} className={COVER} />
                  <div className="flex min-w-0 flex-1 flex-col gap-[0.4vh]">
                    <p className="line-clamp-2 text-[clamp(1.1rem,2.4vw,1.4rem)] font-bold leading-snug tracking-[-0.02em]">{rental.book.title}</p>
                    <p className="truncate text-[clamp(0.95rem,2vw,1.15rem)] text-muted-foreground">{rental.book.author}</p>
                    <div className="mt-auto flex items-center gap-2">
                      <Badge variant="success" className="h-auto px-2.5 py-0.5 text-[clamp(0.85rem,1.7vw,1rem)]">반납 완료</Badge>
                      {quizMap[rental.book.id] && (
                        <SangsikQuizChip className="px-2.5 py-0.5 text-[clamp(0.85rem,1.7vw,1rem)]" />
                      )}
                      <span className="text-[clamp(0.9rem,1.8vw,1rem)] text-muted-foreground">{formatShortDate(rental.returned_at)}</span>
                    </div>
                  </div>
                </div>
                <div className="flex gap-2">
                  {rental.has_quiz && (
                    <Button variant="outline" className="h-[clamp(3rem,6vh,3.6rem)] flex-1 gap-1.5 text-[clamp(1rem,2.1vw,1.2rem)] font-semibold" onClick={() => openQuiz(rental.book.id)}>
                      <HelpCircle className="size-[clamp(1.1rem,2.2vw,1.3rem)]" />
                      퀴즈 풀기
                    </Button>
                  )}
                  <Button
                    variant={rental.has_report ? "outline" : "default"}
                    className="h-[clamp(3rem,6vh,3.6rem)] flex-1 gap-1.5 text-[clamp(1rem,2.1vw,1.2rem)] font-semibold"
                    onClick={() => openReport(rental)}
                    disabled={rental.has_report}
                  >
                    <FileText className="size-[clamp(1.1rem,2.2vw,1.3rem)]" />
                    {rental.has_report ? "작성 완료" : "독서록 쓰기"}
                  </Button>
                </div>
                {/* 상식이 독서퀴즈 (새 탭) */}
                {quizMap[rental.book.id] && (
                  <SangsikQuizLink
                    isbn={quizMap[rental.book.id].isbn}
                    siteTag={siteTag}
                    className="h-[clamp(3rem,6vh,3.6rem)] w-full text-[clamp(1rem,2.1vw,1.2rem)] font-semibold"
                  />
                )}
              </div>
            ))}
          </>
        )}
      </main>

      {/* 독서록 작성 전용 풀스크린 에디터 */}
      {reportTarget && (
        <div className="fixed inset-0 z-[150] flex flex-col bg-background">
          <SubHeader
            title="독서록 쓰기"
            onBack={closeReport}
            backLabel="닫기"
            backIcon={<X className="size-[clamp(1.5rem,3vw,1.8rem)]" />}
          >
            <span className="tone-brand ml-auto mr-2 inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-[clamp(0.9rem,1.8vw,1.05rem)] font-bold">
              <Candy className="size-[clamp(1rem,2vw,1.2rem)]" />
              +10 젤리
            </span>
          </SubHeader>

          <div className="flex flex-1 flex-col gap-[1.4vh] overflow-hidden px-[clamp(1rem,3vw,2rem)] py-[1.5vh]">
            {/* 도서 정보 */}
            <div className="flex shrink-0 items-center gap-[clamp(0.7rem,1.8vw,1.1rem)]">
              <BookCover
                src={reportTarget.book.cover_image}
                alt={reportTarget.book.title}
                className="h-[clamp(4.3rem,10vw,6.3rem)] w-[clamp(3rem,7vw,4.5rem)]"
                iconClassName="size-[clamp(1.3rem,3vw,1.8rem)]"
              />
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-[clamp(1.15rem,2.5vw,1.45rem)] font-extrabold leading-tight tracking-[-0.03em]">{reportTarget.book.title}</p>
                <p className="truncate text-[clamp(0.95rem,2vw,1.15rem)] text-muted-foreground">{reportTarget.book.author}</p>
              </div>
            </div>

            {/* 별점 */}
            <div className="shrink-0">
              <label className="field-label text-[clamp(0.95rem,2vw,1.15rem)]">이 책, 별점을 준다면?</label>
              <div className="flex gap-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setReportRating(star)}
                    className={`h-[clamp(3rem,6.5vh,3.8rem)] flex-1 rounded-2xl border border-line text-[clamp(1.5rem,3.4vw,2.1rem)] leading-none transition-colors ${
                      reportRating >= star
                        ? "bg-brand text-brand-foreground"
                        : "bg-card text-muted-foreground"
                    }`}
                    aria-label={`${star}점`}
                  >
                    {reportRating >= star ? "★" : "☆"}
                  </button>
                ))}
              </div>
            </div>

            {/* 노트 사진 (키보드가 어려운 아이는 노트에 쓰고 사진으로) */}
            <div className="shrink-0">
              <label className="field-label mb-0 text-[clamp(0.95rem,2vw,1.15rem)]">
                노트에 썼다면 사진으로 올려요
                <span className="ml-1.5 text-[clamp(0.85rem,1.7vw,1rem)] font-normal text-muted-foreground">
                  최대 {MAX_REPORT_IMAGES}장
                </span>
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={handleImageSelect}
              />
              <div className="flex gap-2 overflow-x-auto pr-2 pt-2.5">
                {reportImages.map((url, i) => (
                  <div key={url} className="relative shrink-0">
                    <img
                      src={url}
                      alt={`독서록 사진 ${i + 1}`}
                      className="size-[clamp(4.5rem,11vh,6.5rem)] rounded-xl border border-line object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => removeImage(url)}
                      className="absolute -right-1.5 -top-1.5 flex size-8 items-center justify-center rounded-full border border-line bg-primary text-primary-foreground"
                      aria-label={`사진 ${i + 1} 빼기`}
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                ))}
                {Array.from({ length: uploadingCount }).map((_, i) => (
                  <div
                    key={`uploading-${i}`}
                    className="flex size-[clamp(4.5rem,11vh,6.5rem)] shrink-0 items-center justify-center rounded-xl border border-panel-border bg-secondary"
                  >
                    <Loader2 className="size-6 animate-spin text-muted-foreground" />
                  </div>
                ))}
                {reportImages.length + uploadingCount < MAX_REPORT_IMAGES && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex size-[clamp(4.5rem,11vh,6.5rem)] shrink-0 flex-col items-center justify-center gap-1 rounded-xl border-[1.5px] border-dashed border-line bg-card active:bg-accent"
                  >
                    <Camera className="size-[clamp(1.5rem,3vw,1.9rem)]" strokeWidth={1.75} />
                    <span className="text-[clamp(0.8rem,1.6vw,0.95rem)] font-semibold">사진 올리기</span>
                  </button>
                )}
              </div>
            </div>

            {/* 작성 가이드 힌트 */}
            <div className="shrink-0">
              <p className="mb-1.5 flex items-center gap-1 text-[clamp(0.9rem,1.8vw,1.05rem)] text-muted-foreground">
                <Sparkles className="size-[clamp(1rem,2vw,1.2rem)] text-foreground" />
                무엇을 쓸지 막막하다면, 눌러서 시작해보세요
              </p>
              <div className="flex flex-wrap gap-2">
                {REPORT_HINTS.map((hint) => (
                  <button
                    key={hint}
                    type="button"
                    onClick={() => insertHint(hint)}
                    className="chip text-[clamp(0.9rem,1.8vw,1.05rem)] active:bg-accent"
                  >
                    {hint}
                  </button>
                ))}
              </div>
            </div>

            {/* 감상문 (남는 공간 전부 차지) */}
            <div className="flex min-h-0 flex-1 flex-col">
              <textarea
                placeholder={
                  hasImages
                    ? "사진을 올렸다면 글은 안 써도 돼요. 더 하고 싶은 말이 있으면 적어주세요."
                    : "이 책을 읽고 느낀 점을 자유롭게 적어주세요. (10자 이상, 노트 사진을 올리면 안 써도 돼요)"
                }
                value={reportText}
                onChange={(e) => setReportText(e.target.value)}
                maxLength={2000}
                className="min-h-0 w-full flex-1 resize-none rounded-lg border border-input bg-card px-4 py-3 text-[clamp(1.05rem,2.2vw,1.3rem)] leading-relaxed outline-none placeholder:text-muted-foreground focus-visible:ring-[3px] focus-visible:ring-brand"
              />
              <div className="mt-1 flex items-center justify-between">
                <span className={`text-[clamp(0.85rem,1.7vw,1rem)] ${hasImages || reportText.trim().length >= 10 ? "text-muted-foreground" : "font-semibold text-foreground"}`}>
                  {hasImages
                    ? `사진 ${reportImages.length}장 · 글 ${reportText.length}자`
                    : reportText.trim().length < 10
                      ? `최소 10자 (현재 ${reportText.trim().length}자) 또는 사진`
                      : `${reportText.length}자`}
                </span>
                <span className="text-[clamp(0.85rem,1.7vw,1rem)] tabular-nums text-muted-foreground">{reportText.length}/2000</span>
              </div>
            </div>

            {reportError && (
              <div className="tone-danger shrink-0 rounded-lg px-3 py-2">
                <p className="text-[clamp(0.95rem,1.9vw,1.1rem)] font-semibold">{reportError}</p>
              </div>
            )}
          </div>

          {/* 하단 고정 등록 버튼 */}
          <div className="shrink-0 border-t border-line bg-background px-[clamp(1rem,3vw,2rem)] py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <Button
              className="h-[clamp(3.5rem,7vh,4.25rem)] w-full gap-2 text-[clamp(1.15rem,2.5vw,1.45rem)] font-bold"
              disabled={!reportValid || isReportLoading}
              onClick={handleReportSubmit}
            >
              {isReportLoading ? <Loader2 className="size-5 animate-spin" /> : <Candy className="size-5" />}
              등록하고 젤리 받기
            </Button>
          </div>
        </div>
      )}

      {/* Quiz Modal */}
      <Dialog open={!!quizBookId} onOpenChange={(open) => { if (!open) { setQuizBookId(null); setQuizzes([]); setQuizAnswer(null); setQuizResult(null); } }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[clamp(1.2rem,3vw,1.6rem)]">독서 퀴즈</DialogTitle>
          </DialogHeader>
          <div className="mt-2 space-y-4">
            {isQuizLoading && quizzes.length === 0 ? (
              <div className="flex justify-center py-8"><Loader2 className="size-6 animate-spin" /></div>
            ) : quizzes.length === 0 ? (
              <p className="py-8 text-center text-[clamp(1rem,2.2vw,1.3rem)] text-muted-foreground">등록된 퀴즈가 없습니다</p>
            ) : currentQuiz ? (
              <>
                {quizzes.length > 1 && <p className="num text-[clamp(1rem,2vw,1.2rem)] text-muted-foreground">{currentQuizIdx + 1} / {quizzes.length}</p>}
                <p className="text-[clamp(1.1rem,2.4vw,1.4rem)] font-bold leading-snug">{currentQuiz.question}</p>
                {currentQuiz.is_solved ? (
                  <p className="panel px-4 py-4 text-center text-[clamp(1rem,2.2vw,1.3rem)] text-muted-foreground">이미 풀었던 퀴즈입니다</p>
                ) : (
                  <div className="space-y-2">
                    {currentQuiz.options.map((option, i) => {
                      // 정답 = 세이지, 고른 오답 = 분홍, 고르는 중 = 연한 강조색
                      const state = quizAnswer === null ? "idle" : quizResult ? (i === quizResult.correct_answer ? "correct" : quizAnswer === i ? "wrong" : "idle") : quizAnswer === i ? "picked" : "idle";
                      return (
                        <Button
                          key={i}
                          variant="outline"
                          className={`h-auto min-h-[clamp(3.25rem,6.5vh,4rem)] w-full justify-start whitespace-normal rounded-2xl px-4 py-2 text-left text-[clamp(1.05rem,2.2vw,1.3rem)] disabled:opacity-100 ${
                            state === "correct"
                              ? "bg-pastel-sage font-bold text-black"
                              : state === "wrong"
                                ? "bg-pastel-pink font-bold text-black"
                                : state === "picked"
                                  ? "bg-accent text-accent-foreground"
                                  : quizAnswer !== null
                                    ? "text-muted-foreground"
                                    : ""
                          }`}
                          onClick={() => handleQuizSubmit(currentQuiz.id, i)}
                          disabled={quizAnswer !== null}
                        >
                          {i + 1}. {option}
                        </Button>
                      );
                    })}
                  </div>
                )}
                {quizResult && (
                  <p className={`rounded-[14px] py-3 text-center text-[clamp(1.1rem,2.4vw,1.4rem)] font-extrabold ${quizResult.is_correct ? "tone-ok" : "tone-danger"}`}>
                    {quizResult.is_correct ? "정답입니다!" : "오답입니다."}
                  </p>
                )}
                {quizzes.length > 1 && (quizResult || currentQuiz.is_solved) && currentQuizIdx < quizzes.length - 1 && (
                  <Button className="h-[clamp(3rem,6vh,3.6rem)] w-full text-[clamp(1.05rem,2.2vw,1.3rem)] font-semibold" onClick={() => { setCurrentQuizIdx((i) => i + 1); setQuizAnswer(null); setQuizResult(null); }}>
                    다음 문제
                  </Button>
                )}
              </>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
