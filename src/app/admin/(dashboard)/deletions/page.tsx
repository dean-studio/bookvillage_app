"use client";

import { useState, useEffect, useTransition } from "react";
import { Pager } from "@/components/ui/pager";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Loader2, Trash2 } from "lucide-react";
import { getBookDeletions } from "@/app/actions/books";

type DeletionItem = {
  id: string;
  book_title: string;
  book_barcode: string;
  book_author: string | null;
  deleted_at: string;
  profiles: { name: string } | null;
};

const PAGE_SIZE = 20;

export default function AdminDeletionsPage() {
  const [deletions, setDeletions] = useState<DeletionItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [isLoading, startLoading] = useTransition();

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  useEffect(() => {
    startLoading(async () => {
      const result = await getBookDeletions(currentPage, PAGE_SIZE);
      setDeletions(result.deletions as DeletionItem[]);
      setTotalCount(result.totalCount);
    });
  }, [currentPage]);

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="page-title">도서 삭제 내역</h1>
            <Badge variant="secondary">{totalCount}건</Badge>
          </div>
          <p className="page-desc flex items-center gap-1.5">
            <Trash2 className="size-4" />
            삭제된 도서 ({totalCount}건)
          </p>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : deletions.length === 0 ? (
        <div className="empty">
          <Trash2 className="size-8" strokeWidth={1.5} />
          <p className="font-semibold text-foreground">삭제 내역이 없습니다.</p>
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="sheet hidden overflow-hidden px-2 md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>도서명</TableHead>
                  <TableHead>저자</TableHead>
                  <TableHead>바코드</TableHead>
                  <TableHead>삭제자</TableHead>
                  <TableHead className="text-right">삭제일시</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {deletions.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="font-semibold">
                      {item.book_title}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {item.book_author || "-"}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {item.book_barcode}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">
                        {item.profiles?.name || "알 수 없음"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right text-sm text-muted-foreground tabular-nums">
                      {new Date(item.deleted_at).toLocaleString("ko-KR", {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Mobile cards */}
          <div className="sheet px-4 md:hidden">
            {deletions.map((item) => (
              <div key={item.id} className="list-row items-start">
                <div className="min-w-0">
                  <p className="font-semibold">{item.book_title}</p>
                  <p className="text-xs text-muted-foreground">
                    {item.book_author || "-"} · <span className="font-mono">{item.book_barcode}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                    {new Date(item.deleted_at).toLocaleString("ko-KR", {
                      dateStyle: "short",
                      timeStyle: "short",
                    })}
                  </p>
                </div>
                <Badge variant="secondary" className="shrink-0">
                  {item.profiles?.name || "알 수 없음"}
                </Badge>
              </div>
            ))}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <Pager
              page={currentPage}
              totalPages={totalPages}
              onPrev={() => setCurrentPage((p) => p - 1)}
              onNext={() => setCurrentPage((p) => p + 1)}
              className="mt-6"
            />
          )}
        </>
      )}
    </div>
  );
}
