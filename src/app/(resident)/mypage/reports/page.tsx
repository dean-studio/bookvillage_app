"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Loader2, BookHeart } from "lucide-react";
import { getMyBookReports } from "@/app/actions/book-reports";
import { ReportImages } from "@/components/report-images";
import { BookCover, SubHeader } from "../../_parts/ui";

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("ko-KR", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "Asia/Seoul",
  });
}

export default function MyReportsPage() {
  const router = useRouter();
  const { data: reports = [], isLoading } = useQuery({
    queryKey: ["myBookReports"],
    queryFn: getMyBookReports,
  });

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <SubHeader title="내 독서록" onBack={() => router.back()}>
        <Badge variant="secondary" className="ml-2 h-auto px-2.5 py-0.5 text-[clamp(0.9rem,1.8vw,1.05rem)]">
          {reports.length}편
        </Badge>
      </SubHeader>

      <main className="flex-1 space-y-[1.2vh] overflow-y-auto px-[clamp(1rem,3vw,2rem)] py-[1.5vh]">
        {isLoading && reports.length === 0 ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="size-8 animate-spin text-muted-foreground" />
          </div>
        ) : reports.length === 0 ? (
          <div className="empty mt-[2vh] gap-3 py-[7vh]">
            <BookHeart className="size-10" strokeWidth={1.5} />
            <p className="text-[clamp(1.1rem,2.5vw,1.4rem)] font-semibold text-foreground">
              아직 작성한 독서록이 없어요
            </p>
            <button
              onClick={() => router.push("/mypage/returned")}
              className="min-h-11 text-[clamp(1rem,2.1vw,1.2rem)] font-semibold text-foreground underline underline-offset-4"
            >
              반납한 책에 독서록 쓰러 가기
            </button>
          </div>
        ) : (
          reports.map((report) => (
            <div key={report.id} className="sheet overflow-hidden">
              <div
                className="flex cursor-pointer gap-[clamp(0.8rem,2vw,1.2rem)] p-[clamp(0.9rem,2vw,1.25rem)]"
                onClick={() => router.push(`/books/${report.book_id}`)}
              >
                <BookCover
                  src={report.book_cover_image}
                  alt={report.book_title}
                  className="h-[clamp(5.7rem,13vw,8rem)] w-[clamp(4rem,9vw,5.6rem)]"
                />
                <div className="flex min-w-0 flex-1 flex-col gap-[0.5vh]">
                  <p className="line-clamp-2 text-[clamp(1.1rem,2.4vw,1.4rem)] font-bold leading-snug tracking-[-0.02em]">
                    {report.book_title}
                  </p>
                  <div className="flex items-center gap-0.5 text-[clamp(1.15rem,2.5vw,1.5rem)] leading-none">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <span key={star} className={report.rating >= star ? "" : "text-muted-foreground/40"}>
                        {report.rating >= star ? "★" : "☆"}
                      </span>
                    ))}
                  </div>
                  <span className="mt-auto text-[clamp(0.9rem,1.8vw,1rem)] text-muted-foreground">
                    {formatDate(report.created_at)}
                  </span>
                </div>
              </div>
              <div className="space-y-2.5 border-t border-hairline p-[clamp(0.9rem,2vw,1.25rem)]">
                <ReportImages urls={report.image_urls} />
                {report.review && (
                  <p className="whitespace-pre-wrap text-[clamp(1.05rem,2.1vw,1.25rem)] leading-relaxed">
                    {report.review}
                  </p>
                )}
              </div>
            </div>
          ))
        )}
      </main>
    </div>
  );
}
