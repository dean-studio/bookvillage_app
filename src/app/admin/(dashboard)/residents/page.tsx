"use client";

import { useState, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Loader2, Search, UserPlus, QrCode, ChevronRight } from "lucide-react";
import { getAllResidents } from "@/app/actions/rentals";
import { isFamilyMemberCode, isMemberCardCode } from "@/lib/member-card";

type Resident = Awaited<ReturnType<typeof getAllResidents>>[number];

function maskPhone(phone: string): string {
  if (phone.length === 11) {
    return phone.slice(0, 3) + "****" + phone.slice(7);
  }
  if (phone.length >= 7) {
    return phone.slice(0, 3) + "****" + phone.slice(-4);
  }
  return "***";
}

// 카드 회원은 phone_number가 카드 코드 → 보호자 연락처(선택)를 표시
function contactOf(r: Resident): string {
  if (isMemberCardCode(r.phone_number)) return r.contact_phone ? maskPhone(r.contact_phone) : "-";
  if (isFamilyMemberCode(r.phone_number)) return "-";
  return maskPhone(r.phone_number);
}

export default function AdminResidentsPage() {
  const router = useRouter();
  const [residents, setResidents] = useState<Resident[]>([]);
  const [isLoading, startTransition] = useTransition();
  const [search, setSearch] = useState("");

  useEffect(() => {
    startTransition(async () => {
      const data = await getAllResidents();
      setResidents(data);
    });
  }, []);

  const filtered = search.trim()
    ? residents.filter(
        (r) =>
          r.name.includes(search) ||
          r.dong_ho.includes(search) ||
          r.phone_number.includes(search) ||
          (r.contact_phone ?? "").includes(search)
      )
    : residents;

  return (
    <div>
      <div className="page-head">
        <div className="flex items-center gap-3">
          <h1 className="page-title">회원 목록</h1>
          <Badge variant="secondary">{residents.length}명</Badge>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => router.push("/admin/residents/cards")}>
            <QrCode className="mr-1 size-4" />
            카드 인쇄
          </Button>
          <Button onClick={() => router.push("/admin/residents/new")}>
            <UserPlus className="mr-1 size-4" />
            회원 추가
          </Button>
        </div>
      </div>

      <div className="space-y-4">
        {/* 검색 */}
        <div className="relative">
          <Search className="absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="이름, 소속, 연락처 검색"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-12 pl-11"
          />
        </div>

        {isLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="size-8 animate-spin text-muted-foreground" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="empty">
            <p>{search ? "검색 결과가 없습니다." : "등록된 회원이 없습니다."}</p>
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="sheet hidden px-4 py-1 md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>이름</TableHead>
                    <TableHead>소속</TableHead>
                    <TableHead>연락처</TableHead>
                    <TableHead className="text-right">가입일</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((r) => (
                    <TableRow
                      key={r.id}
                      className="cursor-pointer"
                      onClick={() => router.push(`/admin/residents/${r.id}`)}
                    >
                      <TableCell className="font-semibold">
                        {r.name}
                        {isMemberCardCode(r.phone_number) && (
                          <Badge variant="outline" className="ml-2 align-middle">QR</Badge>
                        )}
                      </TableCell>
                      <TableCell>{r.dong_ho}</TableCell>
                      <TableCell className="font-mono text-muted-foreground">
                        {contactOf(r)}
                      </TableCell>
                      <TableCell className="text-right text-muted-foreground tabular-nums">
                        {new Date(r.created_at).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {/* Mobile list */}
            <div className="sheet px-4 md:hidden">
              {filtered.map((r) => (
                <div
                  key={r.id}
                  className="list-row cursor-pointer"
                  onClick={() => router.push(`/admin/residents/${r.id}`)}
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold">
                      {r.name}
                      {isMemberCardCode(r.phone_number) && (
                        <Badge variant="outline" className="ml-2 align-middle">QR</Badge>
                      )}
                    </p>
                    <p className="truncate text-sm text-muted-foreground">
                      {r.dong_ho} · {contactOf(r)}
                    </p>
                  </div>
                  <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                    {new Date(r.created_at).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "short", day: "numeric" })}
                    <ChevronRight className="size-4" />
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
