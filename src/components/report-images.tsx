"use client";

// 독서록에 올린 노트 사진: 작은 사진으로 보여 주고, 누르면 원본을 새 탭에서 연다
export function ReportImages({ urls, className = "" }: { urls: string[]; className?: string }) {
  if (!urls || urls.length === 0) return null;
  return (
    <div className={`flex gap-2 overflow-x-auto ${className}`}>
      {urls.map((url, i) => (
        <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="shrink-0">
          <img
            src={url}
            alt={`독서록 사진 ${i + 1}`}
            loading="lazy"
            className="h-40 w-32 rounded-lg border border-line object-cover sm:h-48 sm:w-36"
          />
        </a>
      ))}
    </div>
  );
}
