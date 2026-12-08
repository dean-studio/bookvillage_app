"use client"

import { ChevronLeft, ChevronRight } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

// 쪽 넘김: [‹ 이전]  n / m  [다음 ›]. 보일지 말지(totalPages > 1 등)는 쓰는 화면이 정한다.
function Pager({
  page,
  totalPages,
  onPrev,
  onNext,
  busy = false,
  className,
}: {
  page: number
  totalPages: number
  onPrev: () => void
  onNext: () => void
  /** 불러오는 중이면 두 버튼을 잠근다 */
  busy?: boolean
  className?: string
}) {
  return (
    <div
      data-slot="pager"
      className={cn("flex items-center justify-center gap-3", className)}
    >
      <Button
        variant="outline"
        size="sm"
        aria-label="이전 쪽"
        disabled={page <= 1 || busy}
        onClick={onPrev}
      >
        <ChevronLeft className="size-4" />
        이전
      </Button>
      <span className="min-w-14 text-center text-sm font-semibold tabular-nums">
        {page} / {totalPages}
      </span>
      <Button
        variant="outline"
        size="sm"
        aria-label="다음 쪽"
        disabled={page >= totalPages || busy}
        onClick={onNext}
      >
        다음
        <ChevronRight className="size-4" />
      </Button>
    </div>
  )
}

export { Pager }
