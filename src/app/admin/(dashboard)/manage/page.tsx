"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  HelpCircle,
  Bell,
  Plus,
  CheckCircle2,
  Loader2,
  AlertCircle,
  Search,
  ShieldCheck,
  UserCheck,
  UserX,
  Trash2,
  Settings,
  Candy,
  Building2,
  Globe,
  ChevronRight,
  LayoutGrid,
  QrCode,
  GraduationCap,
  TabletSmartphone,
  Hash,
} from "lucide-react";
import { getBooks, getBookDeletions } from "@/app/actions/books";
import { createQuiz } from "@/app/actions/quizzes";
import { getOverdueList } from "@/app/actions/stats";
import { getPendingAdmins, approveAdmin, rejectAdmin } from "@/app/actions/auth";

type BookItem = { id: string; title: string; author: string; barcode: string };
type OverdueItem = Awaited<ReturnType<typeof getOverdueList>>[number];
type PendingAdmin = { id: string; name: string; created_at: string };
type DeletionItem = { id: string; book_title: string; book_barcode: string; book_author: string | null; deleted_at: string; profiles: { name: string } | null };

const settingsMenu = [
  { href: "/admin/manage/site-type", icon: LayoutGrid, label: "사이트 유형", desc: "아파트, 학교, 마을, 유치원, 학원 선택" },
  { href: "/admin/manage/access", icon: QrCode, label: "로그인·대출 방식", desc: "QR 회원카드, 회원 가입, 홈 화면 리더기" },
  { href: "/admin/manage/kiosk", icon: TabletSmartphone, label: "키오스크 연결", desc: "태블릿 키오스크 앱 연결 QR, 도서관 주소" },
  { href: "/admin/manage/site", icon: Building2, label: "사이트 기본정보", desc: "이름, 로고, 테마 설정" },
  { href: "/admin/manage/og", icon: Globe, label: "OG 메타데이터", desc: "공유 시 표시 제목/설명/이미지" },
  { href: "/admin/manage/library", icon: Settings, label: "도서관 설정", desc: "대출 권수, 기간, 신작 기준" },
  { href: "/admin/manage/jelly", icon: Candy, label: "젤리 포인트 설정", desc: "활동별 젤리 지급량" },
  { href: "/admin/manage/ar", icon: GraduationCap, label: "원서·AR 레벨", desc: "AR 레벨 정보 사용, 원서 ISBN 보충 조회" },
  { href: "/admin/manage/call-number", icon: Hash, label: "청구기호", desc: "LCC·KDC 청구기호 칸, 청구기호 라벨 인쇄" },
];

// 화면에서 묶어 보여 주는 순서: 처음 한 번 정하는 것 → 운영하면서 고치는 것
const settingsGroups = [
  { title: "우리 도서관", hrefs: ["/admin/manage/site-type", "/admin/manage/site", "/admin/manage/og", "/admin/manage/call-number"] },
  { title: "대출 규칙", hrefs: ["/admin/manage/access", "/admin/manage/kiosk", "/admin/manage/library", "/admin/manage/jelly", "/admin/manage/ar"] },
].map((g) => ({ title: g.title, items: settingsMenu.filter((m) => g.hrefs.includes(m.href)) }));

export default function AdminManagePage() {
  const router = useRouter();

  // Quiz creation state
  const [quizDialogOpen, setQuizDialogOpen] = useState(false);
  const [bookSearch, setBookSearch] = useState("");
  const [bookResults, setBookResults] = useState<BookItem[]>([]);
  const [selectedBook, setSelectedBook] = useState<BookItem | null>(null);
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", "", "", ""]);
  const [answer, setAnswer] = useState("");
  const [quizError, setQuizError] = useState("");
  const [quizSuccess, setQuizSuccess] = useState(false);

  // Overdue state
  const [overdueList, setOverdueList] = useState<OverdueItem[]>([]);
  const [overdueLoaded, setOverdueLoaded] = useState(false);

  // Admin approval state
  const [pendingAdmins, setPendingAdmins] = useState<PendingAdmin[]>([]);
  const [adminsLoaded, setAdminsLoaded] = useState(false);

  // Deletion log state
  const [deletions, setDeletions] = useState<DeletionItem[]>([]);
  const [deletionsLoaded, setDeletionsLoaded] = useState(false);
  const [isLoadingDeletions, startLoadDeletions] = useTransition();

  const [isSearchingBooks, startSearchBooks] = useTransition();
  const [isCreatingQuiz, startCreateQuiz] = useTransition();
  const [isLoadingOverdue, startLoadOverdue] = useTransition();
  const [isLoadingAdmins, startLoadAdmins] = useTransition();
  const [isProcessingAdmin, startProcessAdmin] = useTransition();

  const handleBookSearch = () => {
    if (!bookSearch.trim()) return;
    startSearchBooks(async () => {
      const result = await getBooks({ q: bookSearch.trim(), limit: 5 });
      setBookResults(
        result.books.map((b) => ({
          id: b.id,
          title: b.title,
          author: b.author,
          barcode: b.barcode,
        }))
      );
    });
  };

  const handleCreateQuiz = () => {
    if (!selectedBook || !question.trim() || options.some((o) => !o.trim()) || !answer) {
      setQuizError("모든 항목을 입력해주세요.");
      return;
    }
    setQuizError("");
    startCreateQuiz(async () => {
      const formData = new FormData();
      formData.set("book_id", selectedBook.id);
      formData.set("question", question.trim());
      options.forEach((o) => formData.append("options", o.trim()));
      formData.set("answer", answer);

      const result = await createQuiz(formData);
      if (!result.success) {
        setQuizError(result.error || "퀴즈 등록에 실패했습니다.");
        return;
      }
      setQuizSuccess(true);
      setTimeout(() => {
        resetQuizForm();
        setQuizDialogOpen(false);
      }, 1500);
    });
  };

  const resetQuizForm = () => {
    setSelectedBook(null);
    setBookSearch("");
    setBookResults([]);
    setQuestion("");
    setOptions(["", "", "", ""]);
    setAnswer("");
    setQuizError("");
    setQuizSuccess(false);
  };

  const handleLoadOverdue = () => {
    startLoadOverdue(async () => {
      const data = await getOverdueList();
      setOverdueList(data);
      setOverdueLoaded(true);
    });
  };

  const handleLoadAdmins = () => {
    startLoadAdmins(async () => {
      const data = await getPendingAdmins();
      setPendingAdmins(data as PendingAdmin[]);
      setAdminsLoaded(true);
    });
  };

  const handleApproveAdmin = (adminId: string) => {
    startProcessAdmin(async () => {
      const result = await approveAdmin(adminId);
      if (result.success) {
        setPendingAdmins((prev) => prev.filter((a) => a.id !== adminId));
      }
    });
  };

  const handleRejectAdmin = (adminId: string) => {
    startProcessAdmin(async () => {
      const result = await rejectAdmin(adminId);
      if (result.success) {
        setPendingAdmins((prev) => prev.filter((a) => a.id !== adminId));
      }
    });
  };

  const handleLoadDeletions = () => {
    startLoadDeletions(async () => {
      const result = await getBookDeletions();
      setDeletions(result.deletions as DeletionItem[]);
      setDeletionsLoaded(true);
    });
  };

  return (
    <div>
      <div className="page-head">
        <h1 className="page-title">관리</h1>
      </div>

      <div className="space-y-10">
        {/* 설정 길잡이: 무엇을 어디서 바꾸는지 */}
        <div className="grid gap-x-8 gap-y-8 xl:grid-cols-2">
          {settingsGroups.map((group) => (
            <section key={group.title}>
              <h2 className="section-title">{group.title}</h2>
              <div>
                {group.items.map((item) => (
                  <div
                    key={item.href}
                    role="button"
                    tabIndex={0}
                    className="icon-btn group flex min-h-[4.5rem] cursor-pointer items-center gap-4 border-b border-hairline px-1 py-3 transition-colors hover:bg-accent active:bg-accent"
                    onClick={() => router.push(item.href)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") router.push(item.href);
                    }}
                  >
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-full border border-line bg-brand-soft">
                      <item.icon className="size-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[1.05rem] font-bold tracking-[-0.02em]">{item.label}</p>
                      <p className="text-sm text-muted-foreground">{item.desc}</p>
                    </div>
                    <ChevronRight className="size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>

        <section>
          <h2 className="section-title">바로 확인하기</h2>
          <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
            {/* 퀴즈 관리 */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <HelpCircle className="size-5" />
                  독서 퀴즈 관리
                </CardTitle>
                <CardDescription>도서별 독서 퀴즈를 등록하고 관리합니다.</CardDescription>
              </CardHeader>
              <CardContent>
                <Dialog
                  open={quizDialogOpen}
                  onOpenChange={(open) => {
                    setQuizDialogOpen(open);
                    if (!open) resetQuizForm();
                  }}
                >
                  <DialogTrigger className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-line bg-card font-semibold whitespace-nowrap transition-colors hover:bg-accent">
                    <Plus className="size-4" />
                    퀴즈 등록하기
                  </DialogTrigger>
                  <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
                    <DialogHeader>
                      <DialogTitle>독서 퀴즈 등록</DialogTitle>
                    </DialogHeader>

                    {quizSuccess ? (
                      <div className="space-y-3 py-8 text-center">
                        <CheckCircle2 className="mx-auto size-12 text-ink-ok" strokeWidth={1.75} />
                        <p className="font-semibold">퀴즈가 등록되었습니다!</p>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {quizError && (
                          <div className="tone-danger flex items-center gap-2 rounded-[14px] p-3 text-sm font-semibold">
                            <AlertCircle className="size-4 shrink-0" />
                            {quizError}
                          </div>
                        )}

                        <div>
                          <label className="field-label">도서 선택</label>
                          {selectedBook ? (
                            <div className="panel flex items-center justify-between gap-2 p-3">
                              <div className="min-w-0">
                                <p className="truncate text-sm font-semibold">{selectedBook.title}</p>
                                <p className="text-xs text-muted-foreground">{selectedBook.author}</p>
                              </div>
                              <Button variant="outline" size="sm" onClick={() => setSelectedBook(null)}>
                                변경
                              </Button>
                            </div>
                          ) : (
                            <>
                              <div className="flex gap-2">
                                <Input
                                  placeholder="도서명 검색"
                                  value={bookSearch}
                                  onChange={(e) => setBookSearch(e.target.value)}
                                  onKeyDown={(e) => e.key === "Enter" && handleBookSearch()}
                                />
                                <Button variant="outline" onClick={handleBookSearch} disabled={isSearchingBooks} className="shrink-0">
                                  {isSearchingBooks ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
                                </Button>
                              </div>
                              {bookResults.length > 0 && (
                                <div className="sheet mt-2 max-h-40 overflow-y-auto rounded-lg">
                                  {bookResults.map((b) => (
                                    <button
                                      key={b.id}
                                      className="w-full border-b border-hairline text-left text-sm last:border-b-0 hover:bg-accent"
                                      onClick={() => {
                                        setSelectedBook(b);
                                        setBookResults([]);
                                      }}
                                    >
                                      <span className="font-semibold">{b.title}</span>
                                      <span className="text-muted-foreground"> · {b.author}</span>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </>
                          )}
                        </div>

                        <div>
                          <label className="field-label">질문</label>
                          <Input
                            placeholder="독서 퀴즈 질문을 입력하세요"
                            value={question}
                            onChange={(e) => setQuestion(e.target.value)}
                          />
                        </div>

                        <div>
                          <label className="field-label">선택지 (4개)</label>
                          <div className="space-y-2">
                            {options.map((opt, i) => (
                              <div key={i} className="flex items-center gap-2">
                                <span className="num w-5 shrink-0 text-center text-lg">{i + 1}</span>
                                <Input
                                  placeholder={`${i + 1}번 선택지`}
                                  value={opt}
                                  onChange={(e) => {
                                    const newOpts = [...options];
                                    newOpts[i] = e.target.value;
                                    setOptions(newOpts);
                                  }}
                                />
                              </div>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label className="field-label">정답</label>
                          <Select value={answer} onValueChange={(v) => v && setAnswer(v)}>
                            <SelectTrigger>
                              <SelectValue placeholder="정답 선택" />
                            </SelectTrigger>
                            <SelectContent>
                              {options.map((opt, i) => (
                                <SelectItem key={i} value={String(i)} disabled={!opt.trim()}>
                                  {i + 1}번: {opt || "(미입력)"}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <Button className="w-full" size="lg" onClick={handleCreateQuiz} disabled={isCreatingQuiz}>
                          {isCreatingQuiz ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                          퀴즈 등록
                        </Button>
                      </div>
                    )}
                  </DialogContent>
                </Dialog>
              </CardContent>
            </Card>

            {/* 관리자 승인 관리 */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ShieldCheck className="size-5" />
                  관리자 승인 관리
                  {adminsLoaded && pendingAdmins.length > 0 && (
                    <Badge variant="pending">{pendingAdmins.length}</Badge>
                  )}
                </CardTitle>
                <CardDescription>관리자 가입 신청을 승인하거나 거절합니다.</CardDescription>
              </CardHeader>
              <CardContent>
                {!adminsLoaded ? (
                  <Button variant="outline" className="w-full" onClick={handleLoadAdmins} disabled={isLoadingAdmins}>
                    {isLoadingAdmins ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
                    승인 대기 목록 보기
                  </Button>
                ) : pendingAdmins.length === 0 ? (
                  <p className="py-4 text-center text-sm text-muted-foreground">
                    승인 대기 중인 관리자가 없습니다.
                  </p>
                ) : (
                  <div>
                    {pendingAdmins.map((admin) => (
                      <div key={admin.id} className="list-row flex-wrap">
                        <div className="min-w-0">
                          <p className="font-semibold">{admin.name}</p>
                          <p className="text-sm text-muted-foreground">
                            신청일 {new Date(admin.created_at).toLocaleDateString("ko-KR")}
                          </p>
                        </div>
                        <div className="flex shrink-0 gap-2">
                          <Button size="sm" variant="default" onClick={() => handleApproveAdmin(admin.id)} disabled={isProcessingAdmin}>
                            <UserCheck className="size-4" />
                            승인
                          </Button>
                          <Button size="sm" variant="destructive" onClick={() => handleRejectAdmin(admin.id)} disabled={isProcessingAdmin}>
                            <UserX className="size-4" />
                            거절
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* 연체 알림 관리 */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Bell className="size-5" />
                  연체 알림 관리
                  {overdueLoaded && overdueList.length > 0 && (
                    <Badge variant="destructive">{overdueList.length}건</Badge>
                  )}
                </CardTitle>
                <CardDescription>연체 도서 현황 확인 및 알림톡 발송을 관리합니다.</CardDescription>
              </CardHeader>
              <CardContent>
                {!overdueLoaded ? (
                  <Button variant="outline" className="w-full" onClick={handleLoadOverdue} disabled={isLoadingOverdue}>
                    {isLoadingOverdue ? <Loader2 className="size-4 animate-spin" /> : <Bell className="size-4" />}
                    연체 현황 보기
                  </Button>
                ) : overdueList.length === 0 ? (
                  <p className="py-4 text-center text-sm text-muted-foreground">
                    현재 연체 도서가 없습니다.
                  </p>
                ) : (
                  <>
                    <div className="hidden md:block">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>주민</TableHead>
                            <TableHead>도서명</TableHead>
                            <TableHead className="text-right">알림</TableHead>
                            <TableHead className="text-right">연체일</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {overdueList.map((item) => (
                            <TableRow key={item.id}>
                              <TableCell>
                                <div className="font-semibold">{item.user.name}</div>
                                <div className="text-xs text-muted-foreground">{item.user.dong_ho}</div>
                              </TableCell>
                              <TableCell className="text-sm">{item.book.title}</TableCell>
                              <TableCell className="space-x-1 text-right">
                                {item.notified_7day && <Badge variant="secondary">7일</Badge>}
                                {item.notified_30day && <Badge variant="secondary">30일</Badge>}
                                {!item.notified_7day && !item.notified_30day && (
                                  <span className="text-xs text-muted-foreground">미발송</span>
                                )}
                              </TableCell>
                              <TableCell className="text-right">
                                <Badge variant="destructive">{item.overdue_days}일</Badge>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                    <div className="md:hidden">
                      {overdueList.map((item) => (
                        <div key={item.id} className="list-row">
                          <div className="min-w-0">
                            <p className="font-semibold">
                              {item.user.name}
                              <span className="ml-1.5 text-xs font-normal text-muted-foreground">{item.user.dong_ho}</span>
                            </p>
                            <p className="truncate text-sm text-muted-foreground">{item.book.title}</p>
                            <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                              알림
                              {item.notified_7day && <Badge variant="secondary">7일</Badge>}
                              {item.notified_30day && <Badge variant="secondary">30일</Badge>}
                              {!item.notified_7day && !item.notified_30day && <span>미발송</span>}
                            </p>
                          </div>
                          <Badge variant="destructive">{item.overdue_days}일</Badge>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>

            {/* 도서 삭제 내역 */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Trash2 className="size-5" />
                  도서 삭제 내역
                  {deletionsLoaded && deletions.length > 0 && (
                    <Badge variant="secondary">{deletions.length}건</Badge>
                  )}
                </CardTitle>
                <CardDescription>삭제된 도서 기록을 확인합니다.</CardDescription>
              </CardHeader>
              <CardContent>
                {!deletionsLoaded ? (
                  <Button variant="outline" className="w-full" onClick={handleLoadDeletions} disabled={isLoadingDeletions}>
                    {isLoadingDeletions ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                    삭제 내역 보기
                  </Button>
                ) : deletions.length === 0 ? (
                  <p className="py-4 text-center text-sm text-muted-foreground">
                    삭제 내역이 없습니다.
                  </p>
                ) : (
                  <>
                    <div className="hidden md:block">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>도서명</TableHead>
                            <TableHead>저자</TableHead>
                            <TableHead>바코드</TableHead>
                            <TableHead>삭제자</TableHead>
                            <TableHead className="text-right">삭제일</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {deletions.map((item) => (
                            <TableRow key={item.id}>
                              <TableCell className="font-semibold">{item.book_title}</TableCell>
                              <TableCell className="text-muted-foreground">{item.book_author || "-"}</TableCell>
                              <TableCell className="font-mono text-xs">{item.book_barcode}</TableCell>
                              <TableCell>
                                <Badge variant="secondary">{item.profiles?.name || "알 수 없음"}</Badge>
                              </TableCell>
                              <TableCell className="text-right text-sm text-muted-foreground tabular-nums">
                                {new Date(item.deleted_at).toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" })}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                    <div className="md:hidden">
                      {deletions.map((item) => (
                        <div key={item.id} className="list-row items-start">
                          <div className="min-w-0">
                            <p className="font-semibold">{item.book_title}</p>
                            <p className="text-xs text-muted-foreground">{item.book_author || "-"} · {item.book_barcode}</p>
                            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                              {new Date(item.deleted_at).toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" })}
                            </p>
                          </div>
                          <Badge variant="secondary">{item.profiles?.name || "알 수 없음"}</Badge>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        </section>
      </div>
    </div>
  );
}
